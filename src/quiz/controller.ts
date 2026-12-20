import type { Answer, GradeResult, Question } from './model';
import { scoreAnswer, summarize, type Result } from './scoring';

export interface Run {
  questions: Question[];
  index: number;
  results: Result[];
  streak: number;
  score: number;
  /** Hints used on the current question; each eliminates one wrong option. */
  hints: number;
  eliminated: string[];
}
export type QuizState =
  | { phase: 'idle' }
  | ({ phase: 'asking' } & Run)
  | ({ phase: 'answered'; answer: Answer | null; grade: GradeResult; points: number } & Run)
  | { phase: 'summary'; results: Result[]; score: number; summary: ReturnType<typeof summarize> };

export type QuizEvent =
  | { type: 'start'; questions: Question[] }
  | { type: 'answer'; answer: Answer }
  | { type: 'skip' }
  | { type: 'hint' }
  | { type: 'next' }
  | { type: 'quit' };

export const initialState: QuizState = { phase: 'idle' };
export const current = (s: Run): Question => s.questions[s.index]!;

/** Pure reducer. `grade` is injected so the reducer needs no machine. */
export function reduce(state: QuizState, ev: QuizEvent, grade: (q: Question, a: Answer) => GradeResult): QuizState {
  switch (ev.type) {
    case 'start':
      if (!ev.questions.length) return state;
      return { phase: 'asking', questions: ev.questions, index: 0, results: [], streak: 0, score: 0, hints: 0, eliminated: [] };
    case 'quit':
      return initialState;
    case 'hint': {
      if (state.phase !== 'asking') return state;
      const q = current(state);
      const wrong = q.options.filter((o) => o !== q.answer && !state.eliminated.includes(o));
      if (wrong.length < 2) return state; // always leave >= 2 options
      return { ...state, hints: state.hints + 1, eliminated: [...state.eliminated, wrong[0]!] };
    }
    case 'answer':
    case 'skip': {
      if (state.phase !== 'asking') return state; // first try only
      const q = current(state);
      const answer = ev.type === 'answer' ? ev.answer : null;
      const g = answer === null ? { correct: false, correctPartId: q.answer, explanation: grade(q, q.answer).explanation } : grade(q, answer);
      const sc = scoreAnswer({ correct: g.correct, streak: state.streak, hints: state.hints });
      const result: Result = { questionId: q.id, partId: q.partId, correct: g.correct, skipped: answer === null, points: sc.points };
      return { ...state, phase: 'answered', answer, grade: g, points: sc.points, results: [...state.results, result], streak: sc.streak, score: state.score + sc.points };
    }
    case 'next': {
      if (state.phase !== 'answered') return state;
      if (state.index + 1 >= state.questions.length) {
        return { phase: 'summary', results: state.results, score: state.score, summary: summarize(state.results) };
      }
      const { questions, index, results, streak, score } = state;
      return { phase: 'asking', questions, index: index + 1, results, streak, score, hints: 0, eliminated: [] };
    }
  }
}
