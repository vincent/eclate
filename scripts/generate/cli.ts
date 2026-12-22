/**
 * Usage: npm run generate -- <file-or-url>... --id <kebab-id> [--variant "<text>"]
 * Runs the local claude CLI with the new-machine skill and prints progress. Exit 0 only if the
 * machine was generated and validates. See docs/authoring.md ("Generating from a source").
 */
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { safeFileName, startJob, validateUrl, type GenEvent, type Job, type Source } from './runner.js';

const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const inputs = args.filter((a, i) => !a.startsWith('--') && !['--id', '--variant'].includes(args[i - 1] ?? ''));
const id = opt('--id');
if (!id || !inputs.length) (console.error('usage: npm run generate -- <file-or-url>... --id <kebab-id> [--variant "<text>"]'), process.exit(2));

const scratchDir = mkdtempSync(join(tmpdir(), 'eclate-gen-'));
const cleanup = () => rmSync(scratchDir, { recursive: true, force: true });
let job: Job;
try {
  const sources: Source[] = inputs.map((s, i) => {
    if (/^https?:\/\//i.test(s)) return { kind: 'url', url: validateUrl(s) };
    const abs = resolve(s);
    if (!existsSync(abs)) throw new Error(`no such file: ${s}`);
    const dest = join(scratchDir, `${i}_${safeFileName(abs)}`);
    copyFileSync(abs, dest);
    return { kind: 'file', path: dest };
  });
  job = startJob({ id: id!, variant: opt('--variant'), sources, scratchDir });
} catch (e) {
  cleanup();
  console.error(`error: ${(e as Error).message}`);
  process.exit(2);
}

process.on('SIGINT', () => job.cancel());
const print = (e: GenEvent) => {
  if (e.type === 'step') console.log(`-> ${e.label}`);
  else if (e.type === 'text') console.log(`   ${e.text.trim().replace(/\n/g, '\n   ')}`);
  else if (e.type === 'log') console.error(e.text);
  else if (e.type === 'result') {
    console.log(`\n${e.text}\n${e.costUsd !== undefined ? `cost: $${e.costUsd.toFixed(2)}` : ''}`);
    const s = e.stats;
    const sec = (ms?: number) => (ms === undefined ? '?' : `${(ms / 1000).toFixed(0)}s`);
    if (s) console.log(`time: ${sec(s.durationMs)} (API ${sec(s.apiMs)}), turns: ${s.turns ?? '?'}, tokens in/cache read/cache write/out: ${[s.inputTokens, s.cacheReadTokens, s.cacheWriteTokens, s.outputTokens].map((n) => n ?? '?').join('/')}`);
  }
};
job.subscribe(print);
const done = await job.done;
cleanup();
console.log(`\n${done.status.toUpperCase()}: ${done.message}`);
for (const i of done.issues) console.log(`  ${i.severity.toUpperCase()} ${i.code} ${i.message}`);
if (done.files.length) console.log(`files:\n  ${done.files.join('\n  ')}`);
process.exit(done.status === 'ok' ? 0 : 1);
