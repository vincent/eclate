import type { Answer, GradeResult, Question, QuizMachine } from './model';

export function grade(qm: QuizMachine, q: Question, answer: Answer): GradeResult {
  const correctPartId = q.answer;
  const part = qm.partById.get(correctPartId);
  const explanation = q.explanation ?? (part ? `${part.name}: ${part.summary}` : '');
  switch (q.kind) {
    case 'identify-part':
    case 'which-part-does':
    case 'connects-to':
      return { correct: answer === q.answer, correctPartId, explanation };
    default: {
      const never: never = q.kind;
      throw new Error(`unhandled question kind ${String(never)}`);
    }
  }
}
