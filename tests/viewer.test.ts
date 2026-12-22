import { describe, it, expect } from 'vitest';
import { partPosition, Tween, clamp01, spring } from '../src/viewer/explode';
import { isClick } from '../src/viewer/selection';
import { Store } from '../src/viewer/store';
import { validateMachine } from '../src/machine/validate';
import type { Machine } from '../src/machine/types';
import { buildPlaceholder } from '../src/viewer/placeholder';
import sample from '../machines/drain-pump/machine.json';

const machine = sample as unknown as Machine;

describe('explode', () => {
  it('interpolates, extrapolating past the ends', () => {
    expect(partPosition([1, 1, 1], [2, 0, -2], 0)).toEqual([1, 1, 1]);
    expect(partPosition([1, 1, 1], [2, 0, -2], 1)).toEqual([3, 1, -1]);
    expect(partPosition([0, 0, 0], [2, 0, 0], 1.5)).toEqual([3, 0, 0]);
    expect(clamp01(-1)).toBe(0);
    expect(clamp01(5)).toBe(1);
  });
  it('spring overshoots and settles', () => {
    expect(spring(0)).toBe(0);
    expect(spring(1)).toBe(1);
    expect(spring(0.35)).toBeGreaterThan(1.05);
    expect(spring(0.999)).toBeCloseTo(1, 2);
    const t = new Tween(1); t.start(0, 100, spring);
    t.step(35); expect(t.value).toBeLessThan(0); expect(t.target).toBe(0);
    t.step(100); expect(t.value).toBe(0); expect(t.active).toBe(false);
  });
  it('tween hits exact endpoints', () => {
    const t = new Tween(0); t.start(1, 100);
    t.step(50); expect(t.value).toBeGreaterThan(0); expect(t.value).toBeLessThan(1);
    t.step(100); expect(t.value).toBe(1); expect(t.active).toBe(false);
    t.start(0, 100); t.step(200); expect(t.value).toBe(0);
  });
});

describe('selection', () => {
  it('distinguishes click from drag', () => {
    expect(isClick(2, 2, false)).toBe(true);
    expect(isClick(20, 0, false)).toBe(false);
    expect(isClick(8, 0, true)).toBe(true);
  });
});

describe('store', () => {
  it('emits only on change', () => {
    const s = new Store(); let n = 0; s.on(() => n++);
    s.set('explode', 0.5); s.set('explode', 0.5); expect(n).toBe(1);
  });
});

describe('real schema', () => {
  it('sample machine has no errors', () => expect(validateMachine(machine).filter((i) => i.severity === 'error')).toEqual([]));
  it('reports dangling refs', () => {
    const bad = { ...machine, connections: [{ ...machine.connections[0], from: 'nope' }] };
    expect(validateMachine(bad).some((i) => i.code === 'DANGLING_REF')).toBe(true);
  });
});

describe('placeholder', () => {
  it('has one named node per part', () => {
    const g = buildPlaceholder(machine);
    for (const p of machine.parts) expect(g.getObjectByName(p.mesh)).toBeTruthy();
    expect(g.children).toHaveLength(machine.parts.length);
  });
});

describe('traces', () => {
  it('builds one rest->exploded segment per part', async () => {
    const { traceSegments } = await import('../src/viewer/traces');
    const s = traceSegments([[1, 2, 3], [0, 0, 0]], [[0.5, 0, -1], [0, 0.25, 0]]);
    expect(Array.from(s)).toEqual([1, 2, 3, 1.5, 2, 2, 0, 0, 0, 0, 0.25, 0]);
    expect(traceSegments([], [])).toHaveLength(0);
  });
});
