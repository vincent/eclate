/**
 * Document -> machine folder, via a text-only `claude -p` call and our own checks.
 * claude decides how the machine is built and comes apart; deterministic code writes the model,
 * computes explode distances and validates. On problems the exact messages go back to claude.
 */
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readGlbBoxes, readGlbNodes } from '../../src/machine/glb.js';
import { solveExplode } from '../../src/machine/explode-solver.js';
import { validateMachine, type Issue } from '../../src/machine/validate.js';
import { buildPrompt, buildRetryPrompt } from './prompt.js';
import { parseReply, replyText } from './parse.js';
import { runGeometry, type SandboxOptions } from './sandbox.js';

export const MIN_PARTS = 8;
export const MAX_PARTS = 15;

export interface GenerateOptions {
  /** repo root: machines/<id> and machines/_drafts/<id> are created under it */
  root: string;
  id: string;
  docText: string;
  maxIter?: number;
  claudeBin?: string;
  claudeTimeoutMs?: number;
  sandbox?: SandboxOptions;
  log?: (line: string) => void;
}
export interface Attempt { n: number; problems: string[]; reply: string }
export interface GenerateResult { ok: boolean; iterations: number; dir: string; problems: string[]; attempts: Attempt[] }

const line = (i: Issue) => `${i.code}: ${i.message}${i.path ? ` (${i.path})` : ''}`;

/** The checks that are specific to generated machines (the schema validator does not know them). */
export function generatorChecks(m: any): string[] {
  const out: string[] = [];
  if (!Array.isArray(m?.parts)) return out;
  if (m.parts.length < MIN_PARTS || m.parts.length > MAX_PARTS) out.push(`PART_COUNT: ${m.parts.length} parts; the machine must have ${MIN_PARTS} to ${MAX_PARTS}`);
  for (const p of m.parts) if (p && !p.assembly) out.push(`ASSEMBLY_MISSING: part "${p.id}" has no "assembly"`);
  const challenges: any[] = Array.isArray(m.challenges) ? m.challenges : [];
  const groups = new Set<string>(m.parts.flatMap((p: any) => (typeof p?.group === 'string' && p.group ? [p.group] : [])));
  const groupOf = new Map<string, string>(m.parts.map((p: any) => [p?.id, p?.group]));
  for (const g of [...groups].sort()) {
    const has = (kind: string, key: string) => challenges.some((c) => c?.kind === kind && groupOf.get(c[key]) === g);
    if (!has('identify-part', 'target')) out.push(`GROUP_NO_IDENTIFY: group "${g}" has no identify-part challenge whose target is in it`);
    if (!has('which-part-does', 'answer')) out.push(`GROUP_NO_WHICH_PART_DOES: group "${g}" has no which-part-does challenge whose answer is in it`);
  }
  return out;
}

interface Evaluation { problems: string[]; machine?: any; glb?: Buffer; geometry?: string }

/** Everything we can check about one claude reply. Empty `problems` = clean (no errors, no warnings). */
export async function evaluateReply(reply: string, id: string, sandbox: SandboxOptions): Promise<Evaluation> {
  const parsed = parseReply(reply);
  if (!parsed.ok) return { problems: [`FORMAT: ${parsed.error}`] };
  const machine: any = parsed.machine;
  // mechanical fields we own
  machine.id = id; machine.model = 'model.glb'; machine.$schema = '../../schema/machine.schema.json';
  const geo = await runGeometry(parsed.geometry, sandbox);
  if (!geo.ok || !geo.glb) return { problems: [`GEOMETRY_SCRIPT: ${geo.log}`], machine, geometry: parsed.geometry };
  const glbNodes = readGlbNodes(geo.glb);
  const base = { machine, glb: geo.glb, geometry: parsed.geometry };

  // before solving, explode is allowed to be wrong: the solver rewrites it
  const pre = validateMachine(machine, { glb: glbNodes }).filter((i) => i.code !== 'ZERO_EXPLODE' && i.code !== 'EXPLODE_NOT_ALONG_AXIS');
  const problems = [...pre.map(line), ...generatorChecks(machine)];
  if (problems.length) return { problems, ...base };

  const solved = solveExplode({ parts: machine.parts, boxes: readGlbBoxes(geo.glb) });
  const solverProblems = solved.diagnostics.filter((d) => d.severity === 'error' || d.code === 'PARENT_NOT_SOLVED').map((d) => `SOLVER_${d.code}: ${d.message}`);
  if (solverProblems.length) return { problems: solverProblems, ...base };
  for (const p of machine.parts) p.explode = solved.explode.get(p.id) ?? p.explode;
  const post = validateMachine(machine, { glb: glbNodes });
  return { problems: post.map(line), ...base };
}

function callClaude(bin: string, prompt: string, timeoutMs: number, cwd: string, log: (s: string) => void): Promise<{ ok: boolean; text: string; error?: string }> {
  return new Promise((resolve) => {
    const args = ['-p', '--output-format', 'json', '--strict-mcp-config', '--no-session-persistence', '--tools', ''];
    const child = spawn(bin, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => { out += d; });
    child.stderr.setEncoding('utf8').on('data', (d: string) => { err = (err + d).slice(-2000); });
    const timer = setTimeout(() => { child.kill('SIGKILL'); resolve({ ok: false, text: '', error: `claude timed out after ${Math.round(timeoutMs / 1000)}s` }); }, timeoutMs);
    child.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, text: '', error: `could not start "${bin}": ${e.message}` }); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) return resolve({ ok: false, text: '', error: `claude exited with code ${code}: ${err.trim() || out.slice(0, 300)}` });
      const r = replyText(out);
      if (r.isError) return resolve({ ok: false, text: '', error: `claude reported an error: ${r.text.slice(0, 300)}` });
      log(`claude replied (${r.text.length} chars)`);
      resolve({ ok: true, text: r.text });
    });
    child.stdin.on('error', () => { /* process died early; close handler reports it */ });
    child.stdin.end(prompt);
  });
}

export async function generate(opts: GenerateOptions): Promise<GenerateResult> {
  const log = opts.log ?? (() => {});
  const maxIter = Math.max(1, opts.maxIter ?? 3);
  const finalDir = join(opts.root, 'machines', opts.id);
  const draftDir = join(opts.root, 'machines', '_drafts', opts.id);
  if (existsSync(finalDir)) throw new Error(`machines/${opts.id} already exists; pick another id`);

  const scratch = mkdtempSync(join(tmpdir(), 'partlab-genjson-'));
  const base = buildPrompt({ docText: opts.docText, id: opts.id });
  const attempts: Attempt[] = [];
  let prompt = base;
  let last: Evaluation = { problems: [] };
  let lastReply = '';
  try {
    for (let n = 1; n <= maxIter; n++) {
      log(`iteration ${n}/${maxIter}: asking claude`);
      const r = await callClaude(opts.claudeBin ?? process.env.CLAUDE_BIN ?? 'claude', prompt, opts.claudeTimeoutMs ?? 10 * 60000, scratch, log);
      if (!r.ok) {
        // a failed call is not something validator messages can fix
        attempts.push({ n, problems: [r.error!], reply: '' });
        last = { problems: [r.error!] };
        break;
      }
      lastReply = r.text;
      last = await evaluateReply(r.text, opts.id, opts.sandbox ?? {});
      attempts.push({ n, problems: last.problems, reply: r.text });
      log(last.problems.length ? `iteration ${n}: ${last.problems.length} problem(s)` : `iteration ${n}: clean`);
      for (const p of last.problems) log(`  ${p}`);
      if (!last.problems.length) break;
      prompt = buildRetryPrompt(base, r.text, last.problems);
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }

  const ok = last.problems.length === 0 && !!last.machine && !!last.glb;
  const dir = ok ? finalDir : draftDir;
  const stage = mkdtempSync(join(tmpdir(), 'partlab-genjson-out-'));
  try {
    if (last.machine) writeFileSync(join(stage, 'machine.json'), JSON.stringify(last.machine, null, 2) + '\n');
    else if (lastReply) writeFileSync(join(stage, 'reply.txt'), lastReply);
    if (last.glb) writeFileSync(join(stage, 'model.glb'), last.glb);
    if (!ok) {
      if (last.geometry) writeFileSync(join(stage, 'geometry.mjs'), last.geometry);
      const report = attempts.map((a) => `iteration ${a.n}: ${a.problems.length ? '\n  ' + a.problems.join('\n  ') : 'clean'}`).join('\n');
      writeFileSync(join(stage, 'report.txt'), `${report}\n`);
    }
    if (!ok) rmSync(dir, { recursive: true, force: true });
    mkdirSync(join(dir, '..'), { recursive: true });
    cpSync(stage, dir, { recursive: true, errorOnExist: true });
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
  return { ok, iterations: attempts.length, dir, problems: last.problems, attempts };
}
