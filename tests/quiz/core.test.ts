import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Machine } from '../../src/machine/types';
import sample from '../../machines/drain-pump/machine.json';
import { toQuizMachine, type Question } from '../../src/quiz/model';
import { mulberry32 } from '../../src/quiz/rng';
import { distances, neighbors } from '../../src/quiz/graph';
import { buildPool } from '../../src/quiz/generators';
import { buildSession } from '../../src/quiz/session';
import { grade } from '../../src/quiz/grade';
import { scoreAnswer } from '../../src/quiz/scoring';
import { emptyProgress, updatePart, weight } from '../../src/quiz/srs';
import { loadProgress, saveProgress, storageKey, type StorageLike } from '../../src/quiz/storage';
import { initialState, reduce } from '../../src/quiz/controller';

const machine = sample as unknown as Machine;
const qm = toQuizMachine(machine);
const NOW = 1_700_000_000_000;
const g = (q: Question, a: string) => grade(qm, q, a);

function checkQuestion(q: Question, m = qm) {
  expect(q.options).toContain(q.answer);
  expect(new Set(q.options).size).toBe(q.options.length);
  expect(new Set(q.options.map((o) => m.partById.get(o)!.name)).size).toBe(q.options.length);
  expect(q.options.length).toBeGreaterThanOrEqual(2);
  for (const o of q.options) expect(m.partById.has(o)).toBe(true);
}

describe('graph / rng', () => {
  it('is undirected and BFS works', () => {
    expect(neighbors(qm, 'pump-motor')).toContain('control-board'); // board->motor stored forward only
    expect(distances(qm, 'pressure-tube').get('control-board')).toBe(2);
  });
  it('rng is deterministic', () => {
    expect([mulberry32(1)(), mulberry32(1)()]).toEqual([mulberry32(1)(), mulberry32(1)()]);
  });
});

describe('pool', () => {
  const pool = buildPool(qm, 7);
  it('uses authored first and covers every part', () => {
    const authored = pool.filter((q) => q.source === 'authored');
    expect(authored.length).toBe(8);
    expect(pool.slice(0, 8).every((q) => q.source === 'authored')).toBe(true);
    for (const p of qm.parts) expect(pool.some((q) => q.partId === p.id)).toBe(true);
    for (const id of ['pump-motor', 'pump-housing', 'sump-hose', 'pressure-tube']) {
      expect(pool.some((q) => q.source === 'generated' && q.kind === 'identify-part' && q.partId === id)).toBe(true);
    }
  });
  it('never emits symptom questions and every question is well formed', () => {
    for (const q of pool) { checkQuestion(q); expect((q.kind as string)).not.toBe('symptom-suspects'); }
  });
  it('connects-to distractors are never neighbours of the subject', () => {
    for (const q of pool.filter((x) => x.kind === 'connects-to')) {
      const nb = new Set(neighbors(qm, q.partId));
      expect(q.options.filter((o) => o !== q.answer).some((o) => nb.has(o) || o === q.partId)).toBe(false);
    }
  });
  it('is deterministic per seed', () => {
    expect(buildPool(qm, 7)).toEqual(pool);
  });
});

describe('machines fuzz', () => {
  const dir = join(__dirname, '../../machines');
  const ids = readdirSync(dir).filter((d) => statSync(join(dir, d)).isDirectory());
  it.each(ids)('%s: 200 seeds produce valid questions', (id) => {
    const m = toQuizMachine(JSON.parse(readFileSync(join(dir, id, 'machine.json'), 'utf8')) as Machine);
    for (let seed = 0; seed < 200; seed++) {
      const pool = buildPool(m, seed);
      for (const q of pool) checkQuestion(q, m);
      const s = buildSession(pool, emptyProgress(), seed, NOW);
      expect(new Set(s.map((q) => q.id)).size).toBe(s.length);
    }
  });
});

describe('session / srs', () => {
  const pool = buildPool(qm, 1);
  it('same inputs -> same session', () => {
    expect(buildSession(pool, emptyProgress(), 3, NOW).map((q) => q.id)).toEqual(buildSession(pool, emptyProgress(), 3, NOW).map((q) => q.id));
  });
  it('no back-to-back same part when avoidable', () => {
    for (let seed = 0; seed < 50; seed++) {
      const s = buildSession(pool, emptyProgress(), seed, NOW);
      expect(s.filter((q, i) => i > 0 && q.partId === s[i - 1]!.partId).length).toBeLessThanOrEqual(1);
    }
  });
  it('wrong raises weight, 3 correct lowers it, due gets a bonus', () => {
    let p = updatePart(emptyProgress(), 'impeller', true, NOW);
    const afterOne = weight(p.parts.impeller, NOW);
    p = updatePart(p, 'impeller', false, NOW);
    expect(weight(p.parts.impeller, NOW)).toBeGreaterThan(afterOne);
    for (let i = 0; i < 3; i++) p = updatePart(p, 'impeller', true, NOW);
    expect(weight(p.parts.impeller, NOW)).toBeLessThan(afterOne);
    expect(weight(p.parts.impeller, NOW + 8 * 86_400_000)).toBe(2);
  });
  it('weak parts show up more', () => {
    let p = emptyProgress();
    for (const part of qm.parts) for (let i = 0; i < 3; i++) p = updatePart(p, part.id, true, NOW);
    p = updatePart(p, 'impeller', false, NOW);
    let hits = 0;
    for (let seed = 0; seed < 100; seed++) hits += buildSession(pool, p, seed, NOW, { n: 3 }).filter((q) => q.partId === 'impeller').length;
    expect(hits).toBeGreaterThan(100);
  });
  it('onlyParts restricts the session', () => {
    const s = buildSession(pool, emptyProgress(), 1, NOW, { onlyParts: new Set(['impeller']) });
    expect(s.length).toBeGreaterThan(0);
    expect(s.every((q) => q.partId === 'impeller')).toBe(true);
  });
});

describe('grade / scoring / controller', () => {
  const q = buildPool(qm, 1)[0]!;
  it('grades and explains', () => {
    expect(g(q, q.answer).correct).toBe(true);
    const wrong = q.options.find((o) => o !== q.answer)!;
    expect(g(q, wrong).correct).toBe(false);
    expect(g(q, wrong).explanation.length).toBeGreaterThan(0);
  });
  it('scoring: streak bonus capped, hint penalty, wrong resets', () => {
    expect(scoreAnswer({ correct: true, streak: 0, hints: 0 }).points).toBe(10);
    expect(scoreAnswer({ correct: true, streak: 99, hints: 0 }).points).toBe(20);
    expect(scoreAnswer({ correct: true, streak: 0, hints: 2 }).points).toBe(4);
    expect(scoreAnswer({ correct: false, streak: 3, hints: 0 })).toEqual({ points: 0, streak: 0 });
  });
  it('reducer runs a full session, first try only', () => {
    const qs = buildSession(buildPool(qm, 1), emptyProgress(), 1, NOW, { n: 2 });
    let s = reduce(initialState, { type: 'start', questions: qs }, g);
    expect(s.phase).toBe('asking');
    s = reduce(s, { type: 'answer', answer: qs[0]!.answer }, g);
    const again = reduce(s, { type: 'answer', answer: 'nope' }, g);
    expect(again).toBe(s);
    s = reduce(s, { type: 'next' }, g);
    s = reduce(s, { type: 'skip' }, g);
    s = reduce(s, { type: 'next' }, g);
    expect(s.phase).toBe('summary');
    if (s.phase === 'summary') { expect(s.summary.correct).toBe(1); expect(s.summary.missedParts).toEqual([qs[1]!.partId]); }
  });
  it('hint removes a wrong option but keeps >= 2', () => {
    const four = buildPool(qm, 1).find((x) => x.options.length >= 3)!;
    let s = reduce(initialState, { type: 'start', questions: [four] }, g);
    for (let i = 0; i < 5; i++) s = reduce(s, { type: 'hint' }, g);
    if (s.phase === 'asking') { expect(four.options.length - s.eliminated.length).toBe(2); expect(s.eliminated).not.toContain(four.answer); }
  });
});

describe('storage', () => {
  const mem = (): StorageLike & { d: Map<string, string> } => {
    const d = new Map<string, string>();
    return { d, getItem: (k) => d.get(k) ?? null, setItem: (k, v) => void d.set(k, v), removeItem: (k) => void d.delete(k) };
  };
  const ids = new Set(qm.parts.map((p) => p.id));
  it('round-trips and drops unknown parts', () => {
    const b = mem();
    let p = updatePart(emptyProgress(), 'impeller', false, NOW);
    p = updatePart(p, 'ghost', true, NOW);
    saveProgress('drain-pump', p, b);
    const l = loadProgress('drain-pump', ids, b);
    expect(l.parts.impeller).toEqual(p.parts.impeller);
    expect(l.parts.ghost).toBeUndefined();
  });
  it('moves progress saved under the old project name, once', () => {
    const b = mem();
    const p = updatePart(emptyProgress(), 'impeller', false, NOW);
    b.setItem('partlab:v1:progress:drain-pump', JSON.stringify(p));
    expect(loadProgress('drain-pump', ids, b).parts.impeller).toEqual(p.parts.impeller);
    expect([...b.d.keys()]).toEqual([storageKey('drain-pump')]);
  });
  it('survives corrupt, old-schema and throwing storage', () => {
    const b = mem();
    b.setItem(storageKey('x'), '{not json'); expect(loadProgress('x', ids, b)).toEqual(emptyProgress());
    b.setItem(storageKey('x'), JSON.stringify({ schema: 0 })); expect(loadProgress('x', ids, b)).toEqual(emptyProgress());
    const bad: StorageLike = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); }, removeItem() { throw new Error('no'); } };
    expect(loadProgress('x', ids, bad)).toEqual(emptyProgress());
    expect(() => saveProgress('x', emptyProgress(), bad)).not.toThrow();
  });
});

describe('boundaries', () => {
  const files = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? files(join(d, f)) : [join(d, f)]));
  const all = files(join(__dirname, '../../src/quiz')).filter((f) => f.endsWith('.ts'));
  it('only model.ts imports machine/types', () => {
    for (const f of all) {
      const imports = /from ['"][^'"]*machine\/types['"]/.test(readFileSync(f, 'utf8'));
      expect(imports, f).toBe(f.endsWith('/model.ts'));
    }
  });
  it('core (outside ui/) has no three/DOM/Math.random', () => {
    for (const f of all.filter((x) => !x.includes('/ui/'))) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/from ['"]three|\bdocument\.|\bwindow\.|Math\.random/);
    }
  });
});
