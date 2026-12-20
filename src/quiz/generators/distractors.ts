import type { QuizMachine } from '../model';
import { distances, neighbors, siblings } from '../graph';
import { shuffle, type Rng } from '../rng';

/**
 * Plausible wrong options for `target`: neighbours, then same-group siblings, then
 * parts two hops away, then anything else. Unique by id and by name; never in `exclude`.
 */
export function rankDistractors(qm: QuizMachine, target: string, exclude: ReadonlySet<string>, rng: Rng, n: number): string[] {
  const dist = distances(qm, target);
  const nb = new Set(neighbors(qm, target));
  const sib = new Set(siblings(qm, target));
  const tier = (id: string): number => (nb.has(id) ? 0 : sib.has(id) ? 1 : dist.get(id) === 2 ? 2 : 3);
  const cands = qm.parts.filter((p) => p.id !== target && !exclude.has(p.id));
  const ordered = [0, 1, 2, 3].flatMap((t) => shuffle(rng, cands.filter((p) => tier(p.id) === t)));
  const names = new Set([qm.partById.get(target)?.name]);
  const out: string[] = [];
  for (const p of ordered) {
    if (names.has(p.name)) continue;
    names.add(p.name);
    out.push(p.id);
    if (out.length === n) break;
  }
  return out;
}
