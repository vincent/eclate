/**
 * Schema adapter. The ONLY quiz file that imports machine/types: everything else
 * works on QuizMachine / Question, so schema changes stay local to this file.
 */
import type { Machine } from '../machine/types';

export type Kind = 'identify-part' | 'which-part-does' | 'connects-to' | 'symptom-suspects';
/** Kinds that can be asked in v1. */
export type PlayableKind = Exclude<Kind, 'symptom-suspects'>;

export interface QPart { id: string; name: string; summary: string; group?: string }
export interface QConn { id: string; from: string; to: string; type: string; label: string }
export interface Edge { other: string; conn: QConn }

export type AuthoredChallenge =
  | { id: string; kind: 'identify-part'; difficulty: number; prompt: string; explanation?: string; target: string; choices: string[] }
  | { id: string; kind: 'which-part-does'; difficulty: number; prompt: string; explanation?: string; answer: string; distractors: string[] }
  | { id: string; kind: 'symptom-suspects'; difficulty: number; explanation?: string; symptom: string; suspects: string[] };

export interface QuizMachine {
  id: string;
  name: string;
  parts: QPart[];
  partById: Map<string, QPart>;
  conns: QConn[];
  /** Undirected adjacency (direction is ignored for quiz purposes). */
  adj: Map<string, Edge[]>;
  challenges: AuthoredChallenge[];
  /** Authored challenges dropped as malformed. */
  warnings: string[];
}

export interface Question {
  id: string;
  kind: PlayableKind;
  source: 'authored' | 'generated';
  /** The part this question is about; SRS progress is tracked per part. */
  partId: string;
  prompt: string;
  /** Part ids, already shuffled. */
  options: string[];
  /** Part id. */
  answer: string;
  explanation?: string;
  difficulty: number;
}

/** An answer is the chosen part id (from options, or a click in 3D). */
export type Answer = string;

export interface GradeResult { correct: boolean; correctPartId: string; explanation: string }

export function toQuizMachine(m: Machine): QuizMachine {
  const parts: QPart[] = m.parts.map((p) => ({ id: p.id, name: p.name, summary: p.summary, group: p.group }));
  const partById = new Map(parts.map((p) => [p.id, p]));
  const conns: QConn[] = m.connections.map((c) => ({ id: c.id, from: c.from, to: c.to, type: c.type, label: c.label }));
  const adj = new Map<string, Edge[]>(parts.map((p) => [p.id, []]));
  for (const c of conns) {
    adj.get(c.from)?.push({ other: c.to, conn: c });
    adj.get(c.to)?.push({ other: c.from, conn: c });
  }
  const warnings: string[] = [];
  const challenges: AuthoredChallenge[] = [];
  const known = (ids: string[]) => ids.every((i) => partById.has(i));
  for (const c of m.challenges) {
    if (c.kind === 'identify-part') {
      if (!c.choices.includes(c.target) || !known([c.target, ...c.choices])) { warnings.push(`${c.id}: bad choices/target`); continue; }
      challenges.push({ id: c.id, kind: c.kind, difficulty: c.difficulty, prompt: c.prompt, explanation: c.explanation, target: c.target, choices: [...c.choices] });
    } else if (c.kind === 'which-part-does') {
      if (c.distractors.includes(c.answer) || !known([c.answer, ...c.distractors])) { warnings.push(`${c.id}: bad answer/distractors`); continue; }
      challenges.push({ id: c.id, kind: c.kind, difficulty: c.difficulty, prompt: c.prompt, explanation: c.explanation, answer: c.answer, distractors: [...c.distractors] });
    } else {
      challenges.push({ id: c.id, kind: c.kind, difficulty: c.difficulty, explanation: c.explanation, symptom: c.symptom, suspects: [...c.suspects] });
    }
  }
  return { id: m.id, name: m.name, parts, partById, conns, adj, challenges, warnings };
}
