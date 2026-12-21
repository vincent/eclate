/**
 * Dev only. Usage: npm run generate:json -- <doc.txt|md|pdf> --id <slug> [--max-iter 3] [--dry-run] [--unsafe-no-netns]
 * Turns a source document into machines/<id>/{machine.json,model.glb} with a text-only `claude -p`
 * call (CLAUDE_BIN overrides the executable). Needs the claude CLI; never imported by src/.
 * On failure the last attempt is kept in machines/_drafts/<id>/ and the exit code is 1.
 */
import { existsSync, readFileSync } from 'node:fs';
import { extname, relative, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { generate } from './generate-json/pipeline.js';
import { buildPrompt } from './generate-json/prompt.js';
import { REPO_ROOT, validateId } from './generate/runner.js';

const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const valueIdx = new Set(['--id', '--max-iter'].map((k) => args.indexOf(k) + 1).filter((i) => i > 0));
const file = args.find((a, i) => !a.startsWith('--') && !valueIdx.has(i));
const usage = 'usage: npm run generate:json -- <doc.txt|md|pdf> --id <slug> [--max-iter 3] [--dry-run] [--unsafe-no-netns]';
function fail(msg: string, code = 2): never { console.error(msg); process.exit(code); }

if (!file || !opt('--id')) fail(usage);
let id: string;
try { id = validateId(opt('--id')); } catch (e) { fail(`error: ${(e as Error).message}`); }
const maxIter = opt('--max-iter') === undefined ? 3 : Number(opt('--max-iter'));
if (!Number.isInteger(maxIter) || maxIter < 1 || maxIter > 10) fail('error: --max-iter must be an integer from 1 to 10');
const path = resolve(file!);
if (!existsSync(path)) fail(`error: no such file: ${file}`);

function readDoc(p: string): string {
  const ext = extname(p).toLowerCase();
  if (ext === '.pdf') {
    const r = spawnSync('pdftotext', ['-layout', p, '-'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.error || r.status !== 0) return fail('error: could not read the PDF; is pdftotext installed?');
    return r.stdout;
  }
  if (!['.txt', '.md', '.markdown', ''].includes(ext)) return fail(`error: unsupported file type ${ext} (use .txt, .md or .pdf)`);
  return readFileSync(p, 'utf8');
}
const docText = readDoc(path);
if (!docText.trim()) fail('error: the document is empty');

if (args.includes('--dry-run')) {
  process.stdout.write(buildPrompt({ docText, id }));
  process.exit(0);
}

const res = await generate({ root: REPO_ROOT, id, docText, maxIter, sandbox: { unsafeNoNetns: args.includes('--unsafe-no-netns') }, log: (l) => console.log(l) }).catch((e: Error) => fail(`error: ${e.message}`));
const dir = relative(REPO_ROOT, res.dir);
if (res.ok) {
  console.log(`\nOK after ${res.iterations} iteration(s): ${dir}/\nOpen: npm run dev, then /?machine=${id}`);
  process.exit(0);
}
console.log(`\nFAILED after ${res.iterations} iteration(s). Last attempt kept in ${dir}/ (see report.txt). Problems:`);
for (const p of res.problems) console.log(`  ${p}`);
process.exit(1);
