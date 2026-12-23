/**
 * Generator process of the desktop app. The tinyjs backend (desktop/src/backend/main.ts) cannot run
 * node code, so it spawns this under node and talks JSON lines:
 *   in   { rpc, method: 'status' | 'start' | 'subscribe' | 'cancel' | 'list', params }
 *   out  { rpc, result } | { rpc, error }     and, after 'subscribe',  { sub, event: GenEvent }
 * Usage: node eclate-host.mjs <workspace> <template>   (bundled by scripts/build-desktop.ts)
 */
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { listMachines } from '../machines-index.js';
import { activeJob, lastJob, preflight, startJob, type Job } from './runner.js';
import { dropDir, stageRequest } from './stage.js';

/**
 * Writes the app's copy of the skill and tools into the workspace claude runs in. Files of the
 * template are replaced; machines and build scripts generated earlier are left alone.
 * The template holds `claude/` because a dot-folder may not survive app bundling.
 */
export function syncWorkspace(template: string, root: string): void {
  mkdirSync(join(root, 'machines'), { recursive: true });
  rmSync(join(root, '.claude'), { recursive: true, force: true });
  cpSync(template, root, { recursive: true, filter: (src) => src !== join(template, 'claude') });
  cpSync(join(template, 'claude'), join(root, '.claude'), { recursive: true });
}

export function createHost(root: string, send: (message: object) => void, env: NodeJS.ProcessEnv = process.env) {
  const jobEnv = { ...env, ECLATE_ROOT: root }; // inherited down to `npm run check-machine`
  let job: Job | undefined;
  let unsubscribe = () => {};

  const methods: Record<string, (params: any) => unknown> = {
    status() {
      const j = lastJob();
      return { ...preflight(jobEnv), busy: !!activeJob(), job: j ? { jobId: j.jobId, id: j.req.id, startedAt: j.startedAt, finished: j.finished } : null };
    },
    list: () => listMachines(join(root, 'machines')),
    /** params: { body: the dialog's form, reserved: ids of the machines built into the app } */
    start({ body, reserved }) {
      const staged = stageRequest(body, new Set(reserved));
      try { job = startJob(staged, { root, env: jobEnv }); }
      catch (e) { dropDir(staged.scratchDir); throw e; }
      void job.done.then(() => dropDir(staged.scratchDir));
      return { jobId: job.jobId };
    },
    /** One window, one watcher: a new subscription (e.g. after a reload) replaces the previous one. */
    subscribe({ jobId, sub }) {
      if (job?.jobId !== jobId) throw new Error('unknown job');
      unsubscribe();
      unsubscribe = job!.subscribe((event) => send({ sub, event }));
      return {};
    },
    cancel({ jobId }) {
      if (job?.jobId !== jobId) throw new Error('unknown job');
      job!.cancel();
      return {};
    },
  };

  return {
    handle(line: string): void {
      let msg: any;
      try { msg = JSON.parse(line); } catch { return; }
      const { rpc, method, params } = msg ?? {};
      try {
        if (!Object.hasOwn(methods, method)) throw new Error(`unknown method: ${method}`);
        send({ rpc, result: methods[method](params ?? {}) });
      } catch (e) {
        send({ rpc, error: (e as Error).message });
      }
    },
    /** Cancels a running generation and waits for claude to exit. */
    async close(): Promise<void> {
      const running = activeJob();
      running?.cancel();
      await running?.done;
    },
  };
}

if (/(eclate-host\.mjs|host\.ts)$/.test(process.argv[1] ?? '')) {
  const [root, template] = process.argv.slice(2);
  if (!root || !template) (console.error('usage: eclate-host <workspace> <template>'), process.exit(2));
  syncWorkspace(template!, root!);
  process.stdout.on('error', () => {}); // the app is gone: stdin's end does the cleanup
  const host = createHost(root!, (m) => process.stdout.write(`${JSON.stringify(m)}\n`));
  const quit = () => void host.close().then(() => process.exit(0));
  createInterface({ input: process.stdin }).on('line', host.handle).on('close', quit); // stdin ends when the app quits
  process.on('SIGINT', quit).on('SIGTERM', quit);
}
