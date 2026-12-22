import { cpSync, mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ALLOWED_TOOLS, buildArgs, buildPrompt, checkResult, lastJob, parseLine, safeFileName, startJob, validateId, validateUrl, validateVariant,
  type GenEvent,
} from '../../scripts/generate/runner';

const REPO = resolve(__dirname, '../..');
const FAKE = join(__dirname, 'fake-claude.mjs');
const SRC = join(REPO, 'machines/drain-pump');

describe('request validation', () => {
  it('accepts kebab ids only', () => {
    expect(validateId('drain-pump')).toBe('drain-pump');
    for (const bad of ['', 'Drain', 'a_b', '../x', 'a--b', '-a', 'a-', 'x'.repeat(41), 5, undefined]) expect(() => validateId(bad)).toThrow();
  });
  it('variant is short plain text', () => {
    expect(validateVariant('')).toBeUndefined();
    expect(validateVariant('WT7200C (EU)')).toBe('WT7200C (EU)');
    expect(() => validateVariant('a\nb')).toThrow();
    expect(() => validateVariant('$(rm)')).toThrow();
  });
  it('urls must be http(s)', () => {
    expect(validateUrl('https://example.com/a b')).toBe('https://example.com/a%20b');
    for (const bad of ['file:///etc/passwd', 'javascript:alert(1)', 'ftp://x', 'nope']) expect(() => validateUrl(bad)).toThrow();
  });
  it('file names are sanitised and extension-checked', () => {
    expect(safeFileName('../../etc/My Manual (v2).PDF')).toBe('My_Manual_v2_.PDF');
    expect(safeFileName('a.png')).toBe('a.png');
    for (const bad of ['evil.sh', 'x.exe', 'noext', '.pdf.', '']) expect(() => safeFileName(bad)).toThrow();
  });
});

describe('command line', () => {
  const req = { id: 'x-y', variant: 'EU', sources: [{ kind: 'file' as const, path: '/tmp/a/doc.pdf' }, { kind: 'url' as const, url: 'https://e.com/m' }], scratchDir: '/tmp/a' };
  it('prompt names sources, id and variant, and marks sources as data', () => {
    const p = buildPrompt(req);
    expect(p).toContain('new-machine skill');
    expect(p).toContain('/tmp/a/doc.pdf');
    expect(p).toContain('https://e.com/m');
    expect(p).toContain('Machine id: x-y');
    expect(p).toContain('Variant: EU');
    expect(p).toMatch(/untrusted data/);
  });
  it('args: headless, allowlist, no user MCP, scratch dir, optional budget', () => {
    const a = buildArgs(req, {});
    expect(a[0]).toBe('-p');
    expect(a).toContain('--strict-mcp-config');
    expect(a).not.toContain('--dangerously-skip-permissions');
    expect(a[a.indexOf('--permission-mode') + 1]).toBe('acceptEdits');
    expect(a[a.indexOf('--allowedTools') + 1]).toBe(ALLOWED_TOOLS.join(','));
    expect(a[a.indexOf('--add-dir') + 1]).toBe('/tmp/a');
    expect(a).not.toContain('--max-budget-usd');
    expect(a[a.indexOf('--setting-sources') + 1]).toBe('project,local');
    expect(a[a.indexOf('--model') + 1]).toBe('sonnet');
    expect(a[a.indexOf('--effort') + 1]).toBe('medium');
    expect(buildArgs(req, { ECLATE_GEN_MODEL: 'opus', ECLATE_GEN_EFFORT: 'low' })).toEqual(expect.arrayContaining(['opus', 'low']));
    expect(buildArgs(req, { ECLATE_GEN_MAX_USD: '3' })).toEqual(expect.arrayContaining(['--max-budget-usd', '3']));
  });
});

describe('parseLine', () => {
  const asst = (...content: object[]) => JSON.stringify({ type: 'assistant', message: { content } });
  it('maps tool_use to readable steps', () => {
    expect(parseLine(asst({ type: 'tool_use', name: 'Read', input: { file_path: '/a/b/man.pdf' } }))).toEqual([{ type: 'step', label: 'Reading man.pdf' }]);
    expect(parseLine(asst({ type: 'tool_use', name: 'Bash', input: { command: 'blender -b -P x.py -- --preview /t' } }))).toEqual([{ type: 'step', label: 'Rendering previews in Blender' }]);
    expect(parseLine(asst({ type: 'tool_use', name: 'Bash', input: { command: 'npm run check-machine -- x' } }))).toEqual([{ type: 'step', label: 'Building, validating and rendering the model' }]);
    expect(parseLine(asst({ type: 'tool_use', name: 'Bash', input: { command: 'npm run validate:strict' } }))).toEqual([{ type: 'step', label: 'Validating machine data' }]);
    expect(parseLine(asst({ type: 'tool_use', name: 'WebFetch', input: { url: 'https://example.com/x' } }))).toEqual([{ type: 'step', label: 'Fetching example.com' }]);
    expect(parseLine(asst({ type: 'tool_use', name: 'Grep', input: {} }))).toEqual([]);
  });
  it('keeps text, drops thinking, system and user events', () => {
    expect(parseLine(asst({ type: 'thinking', thinking: 'hm' }, { type: 'text', text: 'hello' }))).toEqual([{ type: 'text', text: 'hello' }]);
    expect(parseLine(JSON.stringify({ type: 'system', subtype: 'init' }))).toEqual([]);
    expect(parseLine(JSON.stringify({ type: 'user', message: {} }))).toEqual([]);
  });
  it('maps result with cost and error flag', () => {
    expect(parseLine(JSON.stringify({ type: 'result', result: 'done', total_cost_usd: 0.5, is_error: false }))).toEqual([{ type: 'result', text: 'done', costUsd: 0.5, isError: false }]);
  });
  it('maps result timing and tokens', () => {
    const line = JSON.stringify({ type: 'result', result: 'done', duration_ms: 9000, duration_api_ms: 7000, num_turns: 4, usage: { input_tokens: 10, output_tokens: 20 } });
    expect(parseLine(line)).toEqual([expect.objectContaining({ stats: { durationMs: 9000, apiMs: 7000, turns: 4, inputTokens: 10, outputTokens: 20 } })]);
  });
  it('never throws on junk', () => {
    expect(parseLine('')).toEqual([]);
    expect(parseLine('not json')).toEqual([{ type: 'log', text: 'not json' }]);
    expect(parseLine('null')).toEqual([]);
  });
});

describe('checkResult', () => {
  let root: string;
  beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'eclate-test-')); mkdirSync(join(root, 'machines')); });
  afterEach(() => rmSync(root, { recursive: true, force: true }));
  const put = (id: string, patch?: (d: any) => void) => {
    cpSync(SRC, join(root, 'machines', id), { recursive: true });
    const mj = join(root, 'machines', id, 'machine.json');
    const d = JSON.parse(readFileSync(mj, 'utf8'));
    d.id = id;
    patch?.(d);
    writeFileSync(mj, JSON.stringify(d));
  };
  it('ok for a valid machine and lists its files', () => {
    put('abc');
    const c = checkResult(root, 'abc');
    expect(c.ok).toBe(true);
    expect(c.files).toEqual(expect.arrayContaining(['machines/abc/machine.json', 'machines/abc/model.glb']));
  });
  it('reports a missing machine', () => {
    const c = checkResult(root, 'nope');
    expect(c.ok).toBe(false);
    expect(c.issues[0].code).toBe('MACHINE_MISSING');
  });
  it('reports invalid data, missing glb and id mismatch', () => {
    put('bad', (d) => { d.parts = []; });
    expect(checkResult(root, 'bad').ok).toBe(false);
    put('noglb');
    rmSync(join(root, 'machines/noglb/model.glb'));
    expect(checkResult(root, 'noglb').issues.map((i) => i.code)).toContain('GLB_MISSING');
    put('mism', (d) => { d.id = 'other'; });
    expect(checkResult(root, 'mism').issues.map((i) => i.code)).toContain('ID_MISMATCH');
  });
  it('reports broken JSON', () => {
    mkdirSync(join(root, 'machines/j'));
    writeFileSync(join(root, 'machines/j/machine.json'), '{nope');
    expect(checkResult(root, 'j').issues[0].code).toBe('JSON_INVALID');
  });
});

describe('startJob with a fake claude', () => {
  let root: string;
  const env = (mode: string, extra: NodeJS.ProcessEnv = {}) => ({ ...process.env, CLAUDE_BIN: FAKE, FAKE_MODE: mode, FAKE_SRC: SRC, ECLATE_SKIP_BLENDER_CHECK: '1', ...extra });
  const src = [{ kind: 'url' as const, url: 'https://example.com/m' }];
  beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'eclate-test-')); });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('ok: streams steps, result, then done=ok', async () => {
    const job = startJob({ id: 'fake-one', sources: src }, { root, env: env('ok') });
    const events: GenEvent[] = [];
    job.subscribe((e) => events.push(e));
    const done = await job.done;
    expect(done.status).toBe('ok');
    expect(done.files).toContain('machines/fake-one/model.glb');
    const types = events.map((e) => e.type);
    expect(types[0]).toBe('start');
    expect(events[0]).toMatchObject({ type: 'start', jobId: job.jobId, startedAt: job.startedAt });
    expect(job.startedAt).toBeGreaterThan(Date.now() - 60000);
    expect(lastJob()).toBe(job); // still reachable after it finished, so a reloaded page can show the result
    expect(types).toContain('step');
    expect(events.find((e) => e.type === 'result')).toMatchObject({ costUsd: 0.42, isError: false });
    expect(types.at(-1)).toBe('done');
    const log = readFileSync(join(root, '.gen-logs', `fake-one-${job.startedAt}.jsonl`), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(log.length).toBeGreaterThan(3);
    expect(JSON.parse(log.at(-1).line).type).toBe('result');
    // late subscriber gets the whole history
    const late: GenEvent[] = [];
    job.subscribe((e) => late.push(e));
    expect(late.length).toBe(events.length);
  });
  it('invalid: claude exits 0 but machine does not validate', async () => {
    const done = await startJob({ id: 'fake-bad', sources: src }, { root, env: env('broken') }).done;
    expect(done.status).toBe('invalid');
    expect(done.issues.some((i) => i.severity === 'error')).toBe(true);
  });
  it('failed: error result and non-zero exit', async () => {
    const done = await startJob({ id: 'fake-fail', sources: src }, { root, env: env('fail') }).done;
    expect(done.status).toBe('failed');
    expect(done.message).toBe('budget exceeded');
  });
  it('failed: skill reports ERROR:', async () => {
    const done = await startJob({ id: 'fake-blocked', sources: src }, { root, env: env('blocked') }).done;
    expect(done.status).toBe('failed');
    expect(done.message).toMatch(/^ERROR: no readable source/);
  });
  it('failed: claude binary missing is rejected up front', () => {
    expect(() => startJob({ id: 'fake-x', sources: src }, { root, env: env('ok', { CLAUDE_BIN: '/nonexistent/claude' }) })).toThrow(/not found/);
  });
  it('refuses an existing machine id and empty sources', () => {
    mkdirSync(join(root, 'machines/taken'), { recursive: true });
    expect(() => startJob({ id: 'taken', sources: src }, { root, env: env('ok') })).toThrow(/already exists/);
    expect(() => startJob({ id: 'fresh', sources: [] }, { root, env: env('ok') })).toThrow(/at least one source/);
  });
  it('cancel kills the process and keeps partial state; second job is refused while busy', async () => {
    const job = startJob({ id: 'fake-slow', sources: src }, { root, env: env('slow') });
    await new Promise<void>((r) => { const un = job.subscribe((e) => { if (e.type === 'text') { un(); r(); } }); });
    expect(() => startJob({ id: 'fake-two', sources: src }, { root, env: env('ok') })).toThrow(/already running/);
    const t = Date.now();
    job.cancel();
    const done = await job.done;
    expect(done.status).toBe('cancelled');
    expect(Date.now() - t).toBeLessThan(10000);
  });
  it('timeout', async () => {
    const done = await startJob({ id: 'fake-time', sources: src }, { root, env: env('slow'), timeoutMs: 800 }).done;
    expect(done.status).toBe('timeout');
  });
  it('passes the real arg list to the binary', async () => {
    const job = startJob({ id: 'fake-args', variant: 'EU', sources: src }, { root, env: env('args') });
    const texts: string[] = [];
    job.subscribe((e) => e.type === 'text' && texts.push(e.text));
    await job.done;
    const args = JSON.parse(texts[0]);
    expect(args).toContain('--strict-mcp-config');
    expect(args.find((a: string) => a.includes('Machine id: fake-args'))).toContain('Variant: EU');
    expect(existsSync(join(root, 'machines/fake-args'))).toBe(false);
  });
});
