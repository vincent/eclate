import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { validateMachine, type Issue } from '../src/machine/validate.js';
import { readGlbNodes } from '../src/machine/glb.js';

const args = process.argv.slice(2);
const strict = args.includes('--strict');
const root = resolve(args.find((a) => !a.startsWith('--')) ?? 'machines');

const files = readdirSync(root, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(root, d.name, 'machine.json')))
  .map((d) => join(root, d.name, 'machine.json'));

let errors = 0, warnings = 0;
for (const file of files) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  let glb;
  const glbPath = typeof data.model === 'string' ? resolve(dirname(file), data.model) : '';
  if (glbPath && existsSync(glbPath)) glb = readGlbNodes(readFileSync(glbPath));
  const issues: Issue[] = validateMachine(data, { glb });
  if (glbPath && !glb) issues.push({ severity: 'error', code: 'GLB_MISSING', message: `model file not found: ${data.model}` });
  console.log(`${file}: ${issues.length ? '' : 'ok'}`);
  for (const i of issues) {
    console.log(`  ${i.severity.toUpperCase()} ${i.code} ${i.message}${i.path ? ` (${i.path})` : ''}`);
    i.severity === 'error' ? errors++ : warnings++;
  }
}
if (!files.length) (console.error(`no machines found in ${root}`), process.exit(1));
console.log(`${files.length} machine(s), ${errors} error(s), ${warnings} warning(s)`);
process.exit(errors || (strict && warnings) ? 1 : 0);
