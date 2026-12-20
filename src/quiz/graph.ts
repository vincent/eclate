import type { QuizMachine } from './model';

export function neighbors(qm: QuizMachine, id: string): string[] {
  return [...new Set((qm.adj.get(id) ?? []).map((e) => e.other))];
}

export function siblings(qm: QuizMachine, id: string): string[] {
  const g = qm.partById.get(id)?.group;
  if (g === undefined) return [];
  return qm.parts.filter((p) => p.id !== id && p.group === g).map((p) => p.id);
}

/** BFS hop counts from `id` over the undirected graph. Unreachable parts are absent. */
export function distances(qm: QuizMachine, id: string): Map<string, number> {
  const d = new Map<string, number>([[id, 0]]);
  const q = [id];
  for (let i = 0; i < q.length; i++) {
    const cur = q[i]!;
    for (const e of qm.adj.get(cur) ?? []) {
      if (!d.has(e.other)) { d.set(e.other, d.get(cur)! + 1); q.push(e.other); }
    }
  }
  return d;
}
