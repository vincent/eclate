import type { Question, QuizMachine } from '../model';
import { mulberry32, type Rng } from '../rng';
import { authoredQuestions } from './authored';
import { fillQuestions } from './fill';

/**
 * Diagnose hook (reserved, v1 returns nothing). Later: turn authored `symptom-suspects`
 * challenges (ranked suspects) into questions, using graph.ts distances for plausible
 * non-suspect distractors. Add the new PlayableKind to model.ts and handle it in grade.ts.
 */
export function diagnoseQuestions(_qm: QuizMachine, _rng: Rng): Question[] {
  return [];
}

/** Authored questions first, then generated ones for gaps. Deterministic per seed. */
export function buildPool(qm: QuizMachine, seed: number): Question[] {
  const rng = mulberry32(seed);
  const authored = authoredQuestions(qm, rng);
  const seen = new Set<string>();
  const pool: Question[] = [];
  for (const q of [...authored, ...fillQuestions(qm, authored, rng), ...diagnoseQuestions(qm, rng)]) {
    const key = q.source === 'authored' ? q.id : `${q.kind}|${q.partId}|${q.answer}`;
    if (seen.has(key)) continue;
    seen.add(key);
    pool.push(q);
  }
  return pool;
}
