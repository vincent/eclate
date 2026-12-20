import type { Question, QuizMachine } from '../model';
import { shuffle, type Rng } from '../rng';
import { rankDistractors } from './distractors';

const MIN_OPTIONS = 3;

function leaks(summary: string, name: string): boolean {
  return summary.toLowerCase().includes(name.toLowerCase());
}

/** Questions built from the graph. identify/which only for parts with no authored coverage. */
export function fillQuestions(qm: QuizMachine, authored: Question[], rng: Rng): Question[] {
  const covered = new Set(authored.map((q) => q.partId));
  const out: Question[] = [];
  const mk = (partId: string, answer: string, exclude: Set<string>, n: number) => {
    const opts = [answer, ...rankDistractors(qm, partId, exclude, rng, n)];
    return opts.length >= MIN_OPTIONS ? shuffle(rng, opts) : null;
  };

  for (const p of qm.parts) {
    if (!covered.has(p.id)) {
      const options = mk(p.id, p.id, new Set(), 3);
      if (options) {
        out.push({ id: `gen:identify-part:${p.id}`, kind: 'identify-part', source: 'generated', partId: p.id, prompt: 'Which part is highlighted?', options, answer: p.id, explanation: p.summary, difficulty: 1 });
        if (!leaks(p.summary, p.name)) {
          out.push({ id: `gen:which-part-does:${p.id}`, kind: 'which-part-does', source: 'generated', partId: p.id, prompt: `Which part is this? ${p.summary}`, options, answer: p.id, explanation: p.summary, difficulty: 2 });
        }
      }
    }
    // connects-to: one per connection, asked from this part's side
    for (const e of qm.adj.get(p.id) ?? []) {
      const nbs = new Set((qm.adj.get(p.id) ?? []).map((x) => x.other));
      const options = mk(p.id, e.other, new Set([p.id, ...nbs]), 3);
      if (!options) continue;
      const other = qm.partById.get(e.other)!;
      out.push({
        id: `gen:connects-to:${e.conn.id}:${p.id}`, kind: 'connects-to', source: 'generated', partId: p.id,
        prompt: `“${e.conn.label}” — which part does the ${p.name} share this link with?`,
        options, answer: e.other,
        explanation: `${p.name} ↔ ${other.name}: ${e.conn.label} (${e.conn.type}).`,
        difficulty: 2,
      });
    }
  }
  return out;
}
