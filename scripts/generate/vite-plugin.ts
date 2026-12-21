/**
 * Dev-server only (apply: 'serve'): HTTP API the "Generate machine" dialog talks to.
 *   GET  /__generate/status           -> { ok, claude, blender, problems, busy, job: {jobId,id,startedAt,finished}|null }
 *   POST /__generate/jobs             -> { jobId }   body: { id, variant?, url?, files: [{ name, dataBase64 }] }
 *   GET  /__generate/jobs/:id/events  -> text/event-stream of GenEvent
 *   POST /__generate/jobs/:id/cancel
 * It spawns a process that can write files, so every request must come from this dev server's own page.
 */
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { activeJob, lastJob, preflight, safeFileName, startJob, validateId, validateUrl, validateVariant, type Job, type Source } from './runner.js';

export const MAX_FILES = 10;
export const MAX_JOBS_KEPT = 5;
export const MAX_BYTES = 50 * 1024 * 1024;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

const dropDir = (dir: string) => rmSync(dir, { recursive: true, force: true });

/** Returns a rejection reason, or undefined if the request may proceed. */
export function guardRequest(headers: IncomingHttpHeaders): string | undefined {
  if (headers['x-partlab'] !== '1') return 'missing X-Partlab header';
  const host = String(headers.host ?? '').replace(/:\d+$/, '');
  if (!LOCAL_HOSTS.has(host)) return `host not allowed: ${host}`;
  if (headers.origin) {
    try { if (!LOCAL_HOSTS.has(new URL(String(headers.origin)).hostname)) return `origin not allowed: ${headers.origin}`; }
    catch { return 'bad origin'; }
  }
  return undefined;
}

export function isLocalBind(host: string | boolean | undefined): boolean {
  return host === undefined || host === false || (typeof host === 'string' && LOCAL_HOSTS.has(host));
}

function json(res: ServerResponse, code: number, body: unknown): void {
  res.statusCode = code;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage, limit: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('request too large'), { code: 'TOO_BIG' })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** Validates a POST /jobs body, writes uploads to a scratch dir and returns the job request. */
export function stageRequest(body: any): { id: string; variant?: string; sources: Source[]; scratchDir: string } {
  const id = validateId(body?.id);
  const variant = validateVariant(body?.variant);
  const files: any[] = Array.isArray(body?.files) ? body.files : [];
  if (files.length > MAX_FILES) throw new Error(`at most ${MAX_FILES} files`);
  const sources: Source[] = [];
  const scratchDir = mkdtempSync(join(tmpdir(), 'partlab-gen-'));
  try {
    let total = 0;
    const used = new Set<string>();
    for (const f of files) {
      const base = safeFileName(f?.name);
      let name = base;
      for (let k = 2; used.has(name); k++) name = `${k}_${base}`;
      used.add(name);
      if (typeof f?.dataBase64 !== 'string') throw new Error(`file ${name}: missing data`);
      const data = Buffer.from(f.dataBase64, 'base64');
      total += data.length;
      if (total > MAX_BYTES) throw new Error('uploads exceed 50 MB');
      const path = join(scratchDir, name);
      writeFileSync(path, data);
      sources.push({ kind: 'file', path });
    }
    if (body?.url) sources.push({ kind: 'url', url: validateUrl(body.url) });
    if (!sources.length) throw new Error('give at least one file or a URL');
  } catch (e) {
    dropDir(scratchDir);
    throw e;
  }
  return { id, variant, sources, scratchDir };
}

export function generatePlugin(): Plugin {
  const jobs = new Map<string, Job>();
  return {
    name: 'partlab-generate',
    apply: 'serve',
    configureServer(server) {
      if (!isLocalBind(server.config.server.host)) {
        server.config.logger.warn('[partlab] generate API disabled: dev server is exposed beyond localhost');
        return;
      }
      const root = server.config.root;
      server.middlewares.use('/__generate', async (req, res) => {
        const bad = guardRequest(req.headers);
        if (bad) return json(res, 403, { error: bad });
        const path = (req.url ?? '/').split('?')[0];
        try {
          if (req.method === 'GET' && path === '/status') {
            const j = lastJob();
            return json(res, 200, { ...preflight(), busy: !!activeJob(), job: j ? { jobId: j.jobId, id: j.req.id, startedAt: j.startedAt, finished: j.finished } : null });
          }
          if (req.method === 'POST' && path === '/jobs') {
            const body = JSON.parse((await readBody(req, MAX_BYTES * 1.4 + 1e6)) || '{}');
            const staged = stageRequest(body);
            let job: Job;
            try { job = startJob(staged, { root }); }
            catch (e) { dropDir(staged.scratchDir); throw e; }
            jobs.set(job.jobId, job);
            while (jobs.size > MAX_JOBS_KEPT) jobs.delete(jobs.keys().next().value!);
            void job.done.then(() => dropDir(staged.scratchDir));
            return json(res, 200, { jobId: job.jobId });
          }
          const m = /^\/jobs\/([\w-]+)\/(events|cancel)$/.exec(path);
          const job = m ? jobs.get(m[1]) : undefined;
          if (m && !job) return json(res, 404, { error: 'unknown job' });
          if (job && m![2] === 'cancel' && req.method === 'POST') { job.cancel(); return json(res, 200, { ok: true }); }
          if (job && m![2] === 'events' && req.method === 'GET') {
            res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
            const unsub = job.subscribe((e) => {
              res.write(`data: ${JSON.stringify(e)}\n\n`);
              if (e.type === 'done') res.end();
            });
            req.on('close', unsub);
            return;
          }
          json(res, 404, { error: 'not found' });
        } catch (e) {
          const err = e as Error & { code?: string };
          json(res, err.code === 'BUSY' ? 409 : err.code === 'TOO_BIG' ? 413 : 400, { error: err.message });
        }
      });
    },
  };
}
