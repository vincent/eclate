import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHost, syncWorkspace } from '../../scripts/generate/host';

const REPO = resolve(__dirname, '../..');
let dir: string;
let root: string;
const TMPDIR = process.env.TMPDIR;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'eclate-host-'));
  root = join(dir, 'ws');
  process.env.TMPDIR = dir; // upload dirs stay here: plugin.test.ts counts those in the shared tmpdir
});
afterEach(() => {
  if (TMPDIR === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = TMPDIR;
  rmSync(dir, { recursive: true, force: true });
});

function host(extra: NodeJS.ProcessEnv = {}) {
  const out: any[] = [];
  const h = createHost(root, (m) => out.push(m), {
    ...process.env,
    CLAUDE_BIN: join(__dirname, 'fake-claude.mjs'), FAKE_SRC: join(REPO, 'machines/drain-pump'), ECLATE_SKIP_BLENDER_CHECK: '1', ...extra,
  });
  let n = 0;
  const call = (method: string, params?: object) => {
    const rpc = ++n;
    h.handle(JSON.stringify({ rpc, method, params }));
    return out.find((m) => m.rpc === rpc);
  };
  const done = () => new Promise<any>((ok) => {
    const poll = () => { const e = out.find((m) => m.event?.type === 'done'); e ? ok(e) : setTimeout(poll, 20); };
    poll();
  });
  return { h, out, call, done };
}

const body = { id: 'new-pump', url: 'https://example.com/manual' };

describe('syncWorkspace', () => {
  it('renames claude/ to .claude, replaces app files and keeps generated machines', () => {
    const template = join(dir, 'template');
    mkdirSync(join(template, 'claude/skills'), { recursive: true });
    writeFileSync(join(template, 'claude/skills/SKILL.md'), 'v1');
    writeFileSync(join(template, 'package.json'), '{}');
    syncWorkspace(template, root);
    writeFileSync(join(root, 'machines/mine'), 'x');
    writeFileSync(join(template, 'claude/skills/SKILL.md'), 'v2');
    syncWorkspace(template, root);
    expect(readFileSync(join(root, '.claude/skills/SKILL.md'), 'utf8')).toBe('v2');
    expect(existsSync(join(root, 'claude'))).toBe(false);
    expect(existsSync(join(root, 'package.json'))).toBe(true);
    expect(existsSync(join(root, 'machines/mine'))).toBe(true);
  });
});

describe('host', () => {
  beforeEach(() => mkdirSync(join(root, 'machines'), { recursive: true }));

  it('runs a job, streams its events and lists the new machine', async () => {
    const { call, done, out } = host();
    expect(call('list').result).toEqual([]);
    const { jobId } = call('start', { body, reserved: [] }).result;
    call('subscribe', { jobId, sub: 's1' });
    const end = await done();
    expect(end).toMatchObject({ sub: 's1', event: { status: 'ok' } });
    expect(out.some((m) => m.event?.type === 'step')).toBe(true);
    expect(call('list').result.map((m: any) => m.id)).toEqual(['new-pump']);
    expect(call('status').result).toMatchObject({ ok: true, busy: false, job: { jobId, finished: true } });
  });

  it('refuses the id of a built-in machine, unknown jobs and unknown methods', () => {
    const { call } = host();
    expect(call('start', { body, reserved: ['new-pump'] }).error).toMatch(/already exists/);
    expect(call('cancel', { jobId: 'nope' }).error).toBe('unknown job');
    expect(call('toString').error).toMatch(/unknown method/);
  });

  it('close() cancels the running job', async () => {
    const { h, call } = host();
    call('start', { body: { ...body, id: 'slow-pump' }, reserved: [] });
    expect(call('status').result.busy).toBe(true);
    await h.close();
    expect(call('status').result.busy).toBe(false);
  });
});
