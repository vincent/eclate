/**
 * Usage: npm run scaffold -- machines/<id>/model.glb [--id <slug>] [--name "Display name"]
 * Writes machines/<id>/machine.json next to the glb: one part per mesh node, TODO text,
 * radial explode guess from the model centroid, empty connections/challenges.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { readGlbNodes } from '../src/machine/glb.js';

export const slugify = (s: string) =>
  s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export function buildSkeleton(glb: ReturnType<typeof readGlbNodes>, id: string, name: string, modelFile: string) {
  const n = glb.details.length || 1;
  const c = glb.details.reduce((a, d) => a.map((v, i) => v + d.translation[i] / n), [0, 0, 0]);
  const used = new Set<string>();
  const parts = glb.details.map((d) => {
    let pid = slugify(d.name) || 'part';
    for (let k = 2; used.has(pid); k++) pid = `${slugify(d.name)}-${k}`;
    used.add(pid);
    const v = d.translation.map((x, i) => x - c[i]);
    const len = Math.hypot(...v);
    const explode = len < 1e-6 ? [0, 0.3, 0] : v.map((x) => Math.round((x / len) * 0.3 * 1000) / 1000);
    return {
      id: pid,
      name: d.name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' '),
      summary: 'TODO: what is it? (1-2 sentences)',
      howItWorks: 'TODO: how does it work?',
      mesh: d.name,
      explode,
    };
  });
  return { $schema: '../../schema/machine.schema.json', schemaVersion: 1, id, name, lang: 'en', model: modelFile, parts, connections: [], challenges: [] };
}

if (process.argv[1]?.endsWith('scaffold-machine.ts')) {
  const args = process.argv.slice(2);
  const opt = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const glbPath = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
  if (!glbPath) (console.error('usage: scaffold <path/to/model.glb> [--id slug] [--name "Name"]'), process.exit(2));
  const abs = resolve(glbPath);
  const out = join(dirname(abs), 'machine.json');
  if (existsSync(out)) (console.error(`${out} already exists; refusing to overwrite`), process.exit(1));
  const id = opt('--id') ?? slugify(basename(dirname(abs)));
  const skeleton = buildSkeleton(readGlbNodes(readFileSync(abs)), id, opt('--name') ?? id, basename(abs));
  writeFileSync(out, JSON.stringify(skeleton, null, 2) + '\n');
  console.log(`wrote ${out} with ${skeleton.parts.length} parts. Next: fill TODOs, add connections + challenges, run npm run validate.`);
}
