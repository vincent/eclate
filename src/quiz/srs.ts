/** Leitner-lite spaced repetition, tracked per part id. Pure; `now` is injected (ms epoch). */
export type Box = 0 | 1 | 2 | 3;
export interface PartProgress { box: Box; seen: number; wrong: number; due: number }
export interface HistoryEntry { at: number; score: number; correct: number; total: number }
export interface Progress {
  schema: 1;
  parts: Record<string, PartProgress>;
  best: number;
  history: HistoryEntry[];
}

export const INTERVAL_DAYS: Record<Box, number> = { 0: 0, 1: 1, 2: 3, 3: 7 };
export const BOX_WEIGHT: Record<Box, number> = { 0: 8, 1: 4, 2: 2, 3: 1 };
export const UNSEEN_WEIGHT = 6;
const DAY = 86_400_000;

export const emptyProgress = (): Progress => ({ schema: 1, parts: {}, best: 0, history: [] });

/** Selection weight for a part: higher = ask sooner/more often. */
export function weight(pp: PartProgress | undefined, now: number): number {
  if (!pp) return UNSEEN_WEIGHT;
  return BOX_WEIGHT[pp.box] * (pp.due <= now ? 2 : 1);
}

export function updatePart(progress: Progress, partId: string, correct: boolean, now: number): Progress {
  const prev = progress.parts[partId] ?? { box: 0 as Box, seen: 0, wrong: 0, due: 0 };
  const box: Box = correct ? (Math.min(3, prev.box + 1) as Box) : 0;
  const next: PartProgress = { box, seen: prev.seen + 1, wrong: prev.wrong + (correct ? 0 : 1), due: now + INTERVAL_DAYS[box] * DAY };
  return { ...progress, parts: { ...progress.parts, [partId]: next } };
}

export function recordSession(progress: Progress, entry: HistoryEntry): Progress {
  return { ...progress, best: Math.max(progress.best, entry.score), history: [...progress.history, entry].slice(-20) };
}
