/**
 * Runs a generated geometry script in a throwaway directory with no network, no file access outside
 * that directory, no child processes, a stripped environment and a timeout. Linux only.
 */
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const LIB = join(dirname(fileURLToPath(import.meta.url)), 'lib.mjs');
const MAX_OUT = 16000;

export const netnsAvailable = (): boolean => process.platform === 'linux' && spawnSync('unshare', ['-rn', 'true'], { timeout: 5000 }).status === 0;

export interface SandboxResult { ok: boolean; glb?: Buffer; log: string }
export interface SandboxOptions { timeoutMs?: number; unsafeNoNetns?: boolean }

export async function runGeometry(script: string, opts: SandboxOptions = {}): Promise<SandboxResult> {
  const useNetns = netnsAvailable();
  if (!useNetns && !opts.unsafeNoNetns) {
    return { ok: false, log: 'sandbox unavailable: `unshare -rn` does not work here. Pass --unsafe-no-netns to run generated code without network isolation.' };
  }
  const dir = mkdtempSync(join(tmpdir(), 'partlab-geo-'));
  try {
    writeFileSync(join(dir, 'geometry.mjs'), script);
    copyFileSync(LIB, join(dir, 'lib.mjs'));
    const out = join(dir, 'model.glb');
    const node = ['--permission', `--allow-fs-read=${dir}`, `--allow-fs-write=${dir}`, join(dir, 'geometry.mjs'), out];
    const [cmd, args] = useNetns ? ['unshare', ['-rn', process.execPath, ...node]] : [process.execPath, node];
    const log = await new Promise<string>((resolve) => {
      const child = spawn(cmd, args, { cwd: dir, env: { PATH: process.env.PATH ?? '' }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
      let buf = '';
      const take = (d: Buffer) => { if (buf.length < MAX_OUT) buf += d.toString('utf8').slice(0, MAX_OUT - buf.length); };
      child.stdout.on('data', take); child.stderr.on('data', take);
      let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; try { process.kill(-child.pid!, 'SIGKILL'); } catch { /* gone */ } }, opts.timeoutMs ?? 20000);
      child.on('error', (e) => { clearTimeout(timer); resolve(`could not start: ${e.message}`); });
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve(timedOut ? `${buf}\nscript killed after ${(opts.timeoutMs ?? 20000) / 1000}s timeout` : code === 0 ? buf : `${buf}\nscript exited with code ${code}`);
      });
    });
    if (!existsSync(out)) return { ok: false, log: log.trim() || 'script did not write the output file' };
    const glb = readFileSync(out);
    if (glb.length < 20 || glb.readUInt32LE(0) !== 0x46546c67) return { ok: false, log: 'script wrote a file that is not a .glb' };
    return /killed after|exited with code|could not start/.test(log) ? { ok: false, log: log.trim() } : { ok: true, glb, log: log.trim() };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
