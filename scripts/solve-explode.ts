/**
 * Usage: npm run solve-explode -- machines/<id>/machine.json [--dry-run] [--gap 0.08]
 * Computes each part's `explode` from its `assembly` (axis, order) and the model's bounding boxes,
 * and rewrites machine.json in place (re-serialised with 2-space indent). --dry-run only prints.
 * Parts without `assembly` keep their explode. Exit 1 on solver errors.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { readGlbBoxes } from '../src/machine/glb.js';
import { solveExplode } from '../src/machine/explode-solver.js';

/** Applies solver output to machine data in place. Returns [partId, old, new] for each change. */
export function applySolution(data: any, explode: Map<string, number[]>): Array<[string, number[], number[]]> {
  const changes: Array<[string, number[], number[]]> = [];
  for (const p of data.parts) {
    const next = explode.get(p.id);
    if (!next) continue;
    if (next.some((v, i) => v !== p.explode[i])) changes.push([p.id, p.explode, next]);
    p.explode = next;
  }
  return changes;
}

export function solveMachineFile(file: string, opts: { dryRun?: boolean; gapFactor?: number } = {}) {
  const abs = resolve(file);
  const data = JSON.parse(readFileSync(abs, 'utf8'));
  const boxes = readGlbBoxes(readFileSync(resolve(dirname(abs), data.model)));
  const res = solveExplode({ parts: data.parts, boxes, gapFactor: opts.gapFactor });
  const changes = applySolution(data, res.explode);
  const failed = res.diagnostics.some((d) => d.severity === 'error');
  if (!opts.dryRun && !failed) writeFileSync(abs, JSON.stringify(data, null, 2) + '\n');
  return { changes, diagnostics: res.diagnostics, failed, data };
}

if (process.argv[1]?.endsWith('solve-explode.ts')) {
  const args = process.argv.slice(2);
  const gapAt = args.indexOf('--gap');
  const file = args.find((a, i) => !a.startsWith('--') && (gapAt < 0 || i !== gapAt + 1));
  if (!file) (console.error('usage: solve-explode <machine.json> [--dry-run] [--gap 0.08]'), process.exit(2));
  const gapFactor = gapAt >= 0 ? Number(args[gapAt + 1]) : undefined;
  if (gapFactor !== undefined && !(gapFactor >= 0)) (console.error('--gap must be a number >= 0'), process.exit(2));
  const dryRun = args.includes('--dry-run');
  const { changes, diagnostics, failed } = solveMachineFile(file!, { dryRun, gapFactor });
  for (const [id, a, b] of changes) console.log(`${id}: [${a.join(', ')}] -> [${b.join(', ')}]`);
  for (const d of diagnostics) console.log(`${d.severity.toUpperCase()} ${d.code} ${d.message}`);
  console.log(failed ? 'not written: solver errors' : `${changes.length} part(s) changed${dryRun ? ' (dry run, nothing written)' : ''}`);
  process.exit(failed ? 1 : 0);
}
