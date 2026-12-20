import type { Question, QuizMachine } from '../model';
import { shuffle, type Rng } from '../rng';

export function authoredQuestions(qm: QuizMachine, rng: Rng): Question[] {
  const out: Question[] = [];
  for (const c of qm.challenges) {
    if (c.kind === 'identify-part') {
      out.push({ id: c.id, kind: c.kind, source: 'authored', partId: c.target, prompt: c.prompt, options: shuffle(rng, c.choices), answer: c.target, explanation: c.explanation, difficulty: c.difficulty });
    } else if (c.kind === 'which-part-does') {
      out.push({ id: c.id, kind: c.kind, source: 'authored', partId: c.answer, prompt: c.prompt, options: shuffle(rng, [c.answer, ...c.distractors]), answer: c.answer, explanation: c.explanation, difficulty: c.difficulty });
    }
    // symptom-suspects: reserved, ignored in v1
  }
  return out;
}
