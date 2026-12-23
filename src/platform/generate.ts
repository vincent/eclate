/**
 * How the "Generate machine" dialog reaches the generator: the dev server's /__generate API
 * (scripts/generate/vite-plugin.ts), or the desktop app's host process (scripts/generate/host.ts).
 * Wire types mirror GenEvent in scripts/generate/runner.ts.
 */
import { builtInIds, machinesChanged } from './machines';
import { callHost, DESKTOP, onHost } from './tiny';

export type Issue = { severity: 'error' | 'warning'; code: string; message: string };
export type GenEvent =
  | { type: 'start'; jobId: string; id: string }
  | { type: 'step'; label: string }
  | { type: 'text'; text: string }
  | { type: 'log'; text: string }
  | { type: 'result'; text: string; costUsd?: number; isError: boolean; stats?: { durationMs?: number } }
  | { type: 'done'; status: 'ok' | 'invalid' | 'failed' | 'cancelled' | 'timeout'; issues: Issue[]; files: string[]; exitCode: number | null; message: string };

export type JobInfo = { jobId: string; id: string; startedAt: number; finished: boolean };
export type Status = { ok: boolean; problems: string[]; busy: boolean; job: JobInfo | null };
export type StartBody = { id: string; variant?: string; url?: string; files: { name: string; dataBase64: string }[] };

export interface GenerateApi {
  status(): Promise<Status>;
  /** Returns the job id. */
  start(body: StartBody): Promise<string>;
  /** Replays the job's events, then streams them. Settles when the stream ends; rejects if it is lost. */
  events(jobId: string, on: (e: GenEvent) => void): Promise<void>;
  cancel(jobId: string): Promise<void>;
}

const API = '/__generate';
const HEADERS = { 'X-Eclate': '1' };

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(`${API}${path}`, { ...init, headers: { ...HEADERS, ...init.headers } });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `HTTP ${res.status}`);
  return res;
}

/** Reads an SSE response body and calls `on` for each event. */
async function readEvents(res: Response, on: (e: GenEvent) => void): Promise<void> {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buf += value;
    let i: number;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, i);
      buf = buf.slice(i + 2);
      if (chunk.startsWith('data: ')) on(JSON.parse(chunk.slice(6)));
    }
  }
}

const devServer: GenerateApi = {
  status: async () => (await request('/status')).json(),
  start: async (body) => (await (await request('/jobs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json()).jobId,
  events: async (jobId, on) => readEvents(await request(`/jobs/${jobId}/events`), on),
  cancel: async (jobId) => void (await request(`/jobs/${jobId}/cancel`, { method: 'POST' })),
};

const desktopHost: GenerateApi = {
  status: () => callHost('status'),
  start: async (body) => (await callHost('start', { body, reserved: builtInIds })).jobId,
  events: (jobId, on) => new Promise((resolve, reject) => {
    const sub = `${Date.now()}-${Math.random()}`;
    const off = onHost((m) => {
      if (m.closed) { off(); return reject(new Error('the generator process stopped')); }
      if (m.sub !== sub) return;
      const event = m.event as GenEvent;
      if (event.type === 'done') {
        off();
        if (event.status === 'ok') machinesChanged();
      }
      on(event);
      if (event.type === 'done') resolve();
    });
    callHost('subscribe', { jobId, sub }).catch((e) => { off(); reject(e); });
  }),
  cancel: async (jobId) => void (await callHost('cancel', { jobId })),
};

export const generateApi: GenerateApi = DESKTOP ? desktopHost : devServer;
