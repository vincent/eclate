import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { MAX_FILES, stageRequest } from '../../scripts/generate/stage';
import { generatePlugin, guardRequest, isLocalBind } from '../../scripts/generate/vite-plugin';

const REPO = resolve(__dirname, '../..');
const H = { 'x-eclate': '1', host: 'localhost:5173' };

describe('guardRequest', () => {
  it('needs the custom header', () => {
    expect(guardRequest({ host: 'localhost:5173' })).toMatch(/X-Eclate/);
    expect(guardRequest(H)).toBeUndefined();
  });
  it('rejects foreign hosts (DNS rebinding) and origins (CSRF)', () => {
    expect(guardRequest({ ...H, host: 'evil.example' })).toMatch(/host/);
    expect(guardRequest({ ...H, origin: 'http://evil.example' })).toMatch(/origin/);
    expect(guardRequest({ ...H, origin: 'http://localhost:5173' })).toBeUndefined();
    expect(guardRequest({ ...H, host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173' })).toBeUndefined();
  });
  it('only local binds are allowed', () => {
    expect(isLocalBind(undefined)).toBe(true);
    expect(isLocalBind('localhost')).toBe(true);
    expect(isLocalBind('127.0.0.1')).toBe(true);
    expect(isLocalBind(true)).toBe(false);
    expect(isLocalBind('0.0.0.0')).toBe(false);
  });
});

describe('stageRequest', () => {
  const b64 = (s: string) => Buffer.from(s).toString('base64');
  const staged: string[] = [];
  afterAll(() => staged.forEach((d) => rmSync(d, { recursive: true, force: true })));
  it('writes sanitised files into a scratch dir and appends the url', () => {
    const r = stageRequest({ id: 'a-b', variant: 'EU', url: 'https://example.com/x', files: [{ name: '../../x y.pdf', dataBase64: b64('%PDF') }, { name: 'x y.pdf', dataBase64: b64('2') }] });
    staged.push(r.scratchDir);
    expect(readdirSync(r.scratchDir).sort()).toEqual(['2_x_y.pdf', 'x_y.pdf']);
    expect(r.sources).toHaveLength(3);
    expect(r.sources.at(-1)).toEqual({ kind: 'url', url: 'https://example.com/x' });
  });
  it('rejects bad input and leaves no scratch dir behind', () => {
    const before = readdirSync(tmpdir()).filter((n) => n.startsWith('eclate-gen-')).length;
    const bad: unknown[] = [
      { id: 'Bad', url: 'https://e.com' },
      { id: 'ok', files: [{ name: 'evil.sh', dataBase64: b64('x') }] },
      { id: 'ok', files: [{ name: 'a.pdf' }] },
      { id: 'ok', url: 'file:///etc/passwd' },
      { id: 'ok' },
      { id: 'ok', files: Array.from({ length: MAX_FILES + 1 }, () => ({ name: 'a.pdf', dataBase64: b64('x') })) },
    ];
    for (const b of bad) expect(() => stageRequest(b)).toThrow();
    expect(readdirSync(tmpdir()).filter((n) => n.startsWith('eclate-gen-')).length).toBe(before);
  });
});

describe('HTTP API (mock vite server, fake claude)', () => {
  let http: Server, base: string, root: string;
  const FAKE_ENV = { CLAUDE_BIN: join(__dirname, 'fake-claude.mjs'), FAKE_SRC: join(REPO, 'machines/drain-pump'), ECLATE_SKIP_BLENDER_CHECK: '1' };
  const saved = { ...process.env };
  const hdr = { 'x-eclate': '1', 'content-type': 'application/json' };

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), 'eclate-test-'));
    Object.assign(process.env, FAKE_ENV, { FAKE_MODE: 'ok' });
    let handler: any;
    const plugin: any = generatePlugin();
    plugin.configureServer({ config: { server: {}, root, logger: { warn() {} } }, middlewares: { use: (_p: string, fn: unknown) => (handler = fn) } });
    http = createServer((req, res) => { req.url = req.url!.replace(/^\/__generate/, '') || '/'; handler(req, res); });
    await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
    base = `http://localhost:${(http.address() as AddressInfo).port}/__generate`;
  });
  afterAll(() => { http.close(); rmSync(root, { recursive: true, force: true }); process.env = saved; });

  const post = (path: string, body: unknown, headers: Record<string, string> = hdr) => fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) });
  const readEvents = async (jobId: string) => {
    const res = await fetch(`${base}/jobs/${jobId}/events`, { headers: hdr });
    const text = await res.text();
    return text.split('\n\n').filter(Boolean).map((l) => JSON.parse(l.replace(/^data: /, '')));
  };

  it('rejects requests without the header', async () => {
    expect((await fetch(base + '/status')).status).toBe(403);
    expect((await post('/jobs', { id: 'zz', url: 'https://e.com' }, { 'content-type': 'application/json' })).status).toBe(403);
  });
  it('status reports the fake claude', async () => {
    const s = await (await fetch(base + '/status', { headers: hdr })).json();
    expect(s).toMatchObject({ ok: true, busy: false, job: null });
  });
  it('400 on invalid body', async () => {
    const r = await post('/jobs', { id: 'Nope', url: 'https://e.com' });
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(/kebab/);
  });
  it('runs a job end to end over SSE and writes the machine into root', async () => {
    const scratch = () => readdirSync(tmpdir()).filter((n) => n.startsWith('eclate-gen-'));
    const before = new Set(scratch()); // other processes (a real generation) may own some
    const r = await post('/jobs', { id: 'http-one', url: 'https://example.com/m', files: [{ name: 'm.pdf', dataBase64: Buffer.from('%PDF').toString('base64') }] });
    expect(r.status).toBe(200);
    const { jobId } = await r.json();
    const events = await readEvents(jobId);
    expect(events[0]).toMatchObject({ type: 'start', id: 'http-one' });
    expect(events.at(-1)).toMatchObject({ type: 'done', status: 'ok' });
    // a reloaded page learns about the finished job from /status and can replay it
    const s = await (await fetch(base + '/status', { headers: hdr })).json();
    expect(s).toMatchObject({ busy: false, job: { jobId, id: 'http-one', finished: true, startedAt: events[0].startedAt } });
    expect((await readEvents(jobId)).length).toBe(events.length);
    expect(existsSync(join(root, 'machines/http-one/machine.json'))).toBe(true);
    await vi.waitFor(() => expect(scratch().filter((n) => !before.has(n))).toEqual([])); // our upload dir is removed
  });
  it('409 while busy, cancel works, 404 for unknown job', async () => {
    process.env.FAKE_MODE = 'slow';
    const { jobId } = await (await post('/jobs', { id: 'http-slow', url: 'https://example.com/m' })).json();
    expect((await post('/jobs', { id: 'http-two', url: 'https://example.com/m' })).status).toBe(409);
    const s = await (await fetch(base + '/status', { headers: hdr })).json();
    expect(s).toMatchObject({ busy: true, job: { jobId, id: 'http-slow', finished: false } });
    expect((await post('/jobs/nope/cancel', {})).status).toBe(404);
    expect((await post(`/jobs/${jobId}/cancel`, {})).status).toBe(200);
    expect((await readEvents(jobId)).at(-1)).toMatchObject({ type: 'done', status: 'cancelled' });
  });
});
