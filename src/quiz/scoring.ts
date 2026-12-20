export const BASE = 10;
export const STREAK_STEP = 2;
export const STREAK_CAP = 5;
export const HINT_COST = 3;

export interface ScoreInput { correct: boolean; streak: number; hints: number }

/** First-try scoring: base + capped streak bonus - hint penalty (floor 0). Wrong = 0, streak resets. */
export function scoreAnswer({ correct, streak, hints }: ScoreInput): { points: number; streak: number } {
  if (!correct) return { points: 0, streak: 0 };
  const points = Math.max(0, BASE + Math.min(streak, STREAK_CAP) * STREAK_STEP - hints * HINT_COST);
  return { points, streak: streak + 1 };
}

export interface Result { questionId: string; partId: string; correct: boolean; skipped: boolean; points: number }

export function summarize(results: readonly Result[]) {
  const correct = results.filter((r) => r.correct).length;
  const missed = [...new Set(results.filter((r) => !r.correct).map((r) => r.partId))];
  return {
    total: results.length,
    correct,
    accuracy: results.length ? correct / results.length : 0,
    score: results.reduce((a, r) => a + r.points, 0),
    missedParts: missed,
  };
}
