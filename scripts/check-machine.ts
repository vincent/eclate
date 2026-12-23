/**
 * Usage: npm run check-machine -- <id> [--preview <dir>]
 * The whole check of a new machine in one command: build scripts/build-<id>.py, solve `explode`,
 * validate this machine alone (warnings fail), then render it (default .gen-logs/preview/<id>/).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { checkResult, REPO_ROOT, validateId } from './generate/runner.js';
import { solveMachineFile } from './solve-explode.js';

export interface Run { ok: boolean; output: string }
export interface CheckOptions { root?: string; preview?: string; blender?: (args: string[], cwd: string) => Run }

function runBlender(args: string[], cwd: string): Run {
  const r = spawnSync('blender', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { ok: !r.error && r.status === 0, output: r.error ? r.error.message : `${r.stdout}${r.stderr}` };
}

const tail = (s: string) => s.trim().split('\n').slice(-30);

export function checkMachine(id: string, opts: CheckOptions = {}): { ok: boolean; lines: string[] } {
  validateId(id);
  const root = opts.root ?? REPO_ROOT;
  const blender = opts.blender ?? runBlender;
  const lines: string[] = [];
  const fail = (...more: string[]) => ({ ok: false, lines: [...lines, ...more] });
  const script = join('scripts', `build-${id}.py`);
  if (!existsSync(join(root, script))) return fail(`ERROR ${script} not found`);
  // --python-exit-code: without it blender exits 0 even when the script raises
  const build = ['-b', '--factory-startup', '--python-exit-code', '1', '-P', script];

  const built = blender(build, root);
  if (!built.ok) return fail('ERROR build failed:', ...tail(built.output));
  lines.push(...built.output.split('\n').filter((l) => l.startsWith('PART ')));

  const json = join(root, 'machines', id, 'machine.json');
  if (existsSync(json)) {
    try {
      for (const d of solveMachineFile(json).diagnostics) lines.push(`${d.severity.toUpperCase()} ${d.code} ${d.message}`);
    } catch (e) {
      lines.push(`ERROR solve-explode: ${(e as Error).message}`); // checkResult below names the cause
    }
  }
  const { issues } = checkResult(root, id);
  for (const i of issues) lines.push(`${i.severity.toUpperCase()} ${i.code} ${i.message}`);
  if (issues.length) return fail('not rendered: fix the issues above');

  const dir = resolve(root, opts.preview ?? join('.gen-logs', 'preview', id));
  const images = ['assembled.png', 'exploded.png'].map((f) => join(dir, f));
  for (const f of images) rmSync(f, { force: true }); // never report a stale render
  const rendered = blender([...build, '--', '--preview', dir], root);
  if (!rendered.ok) return fail('ERROR preview failed:', ...tail(rendered.output));
  const missing = images.filter((f) => !existsSync(f));
  if (missing.length) return fail(`ERROR no preview at ${missing.join(', ')}: does the script call preview()?`);
  return { ok: true, lines: [...lines, 'valid, 0 warnings', ...images.map((f) => `preview: ${f}`)] };
}

// .mjs: the bundled copy in the desktop app's workspace
if (/check-machine\.(ts|mjs)$/.test(process.argv[1] ?? '')) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--preview');
  const id = args.find((a, i) => !a.startsWith('--') && (at < 0 || i !== at + 1));
  if (!id) (console.error('usage: npm run check-machine -- <id> [--preview <dir>]'), process.exit(2));
  const { ok, lines } = checkMachine(id!, { preview: at >= 0 ? args[at + 1] : undefined });
  console.log(lines.join('\n'));
  process.exit(ok ? 0 : 1);
}
