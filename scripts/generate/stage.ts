/** Turns an untrusted "generate" request into a JobRequest. Shared by the dev-server plugin and the desktop host. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { safeFileName, validateId, validateUrl, validateVariant, type Source } from './runner.js';

export const MAX_FILES = 10;
export const MAX_BYTES = 50 * 1024 * 1024;

export const dropDir = (dir: string): void => rmSync(dir, { recursive: true, force: true });

/** Validates a POST /jobs body, writes uploads to a scratch dir and returns the job request. */
export function stageRequest(body: any, reserved: ReadonlySet<string> = new Set()): { id: string; variant?: string; sources: Source[]; scratchDir: string } {
  const id = validateId(body?.id);
  if (reserved.has(id)) throw new Error(`machines/${id} already exists; pick another id`);
  const variant = validateVariant(body?.variant);
  const files: any[] = Array.isArray(body?.files) ? body.files : [];
  if (files.length > MAX_FILES) throw new Error(`at most ${MAX_FILES} files`);
  const sources: Source[] = [];
  const scratchDir = mkdtempSync(join(tmpdir(), 'eclate-gen-'));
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
