import type { Question } from './model';
import { mulberry32 } from './rng';
import { weight, type Progress } from './srs';

export interface SessionOptions { n?: number; onlyParts?: ReadonlySet<string> }

/**
 * Pick `n` questions weighted by SRS weakness (authored preferred), cap repeats of one
 * part, order by difficulty, and avoid asking about the same part back-to-back. Pure.
 */
export function buildSession(pool: readonly Question[], progress: Progress, seed: number, now: number, opts: SessionOptions = {}): Question[] {
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const n = opts.n ?? 10;
  const left = pool.filter((q) => !opts.onlyParts || opts.onlyParts.has(q.partId));
  const chosen: Question[] = [];
  const perPart = new Map<string, number>();
  while (chosen.length < n && left.length) {
    const ws = left.map((q) => weight(progress.parts[q.partId], now) * (q.source === 'authored' ? 1.5 : 1) * Math.pow(0.25, perPart.get(q.partId) ?? 0));
    let r = rng() * ws.reduce((a, b) => a + b, 0);
    let i = 0;
    while (i < ws.length - 1 && (r -= ws[i]!) > 0) i++;
    const [q] = left.splice(i, 1);
    chosen.push(q!);
    perPart.set(q!.partId, (perPart.get(q!.partId) ?? 0) + 1);
  }
  chosen.sort((a, b) => a.difficulty - b.difficulty); // stable
  for (let i = 1; i < chosen.length; i++) {
    if (chosen[i]!.partId !== chosen[i - 1]!.partId) continue;
    const j = chosen.findIndex((q, k) => k > i && q.partId !== chosen[i - 1]!.partId);
    if (j > i) [chosen[i], chosen[j]] = [chosen[j]!, chosen[i]!];
  }
  return chosen;
}
