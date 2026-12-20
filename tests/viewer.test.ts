import { describe, it, expect } from 'vitest';
import { partPosition, Tween, clamp01 } from '../src/viewer/explode';
import { isClick } from '../src/viewer/selection';
import { Store } from '../src/viewer/store';
import { validateMachine, type Machine } from '../src/schema';
import { buildPlaceholder } from '../src/viewer/placeholder';
import demo from '../public/machines/demo/machine.json';

const machine = demo as Machine;

describe('explode', () => {
  it('interpolates and clamps', () => {
    expect(partPosition([1, 1, 1], [2, 0, -2], 0)).toEqual([1, 1, 1]);
    expect(partPosition([1, 1, 1], [2, 0, -2], 1)).toEqual([3, 1, -1]);
    expect(partPosition([0, 0, 0], [2, 0, 0], 5)).toEqual([2, 0, 0]);
    expect(clamp01(-1)).toBe(0);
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

describe('schema stub', () => {
  it('demo is valid', () => expect(validateMachine(machine)).toEqual([]));
  it('reports bad refs', () => {
    const bad = { ...machine, connections: [{ from: 'x', to: 'frame' }] };
    expect(validateMachine(bad)).toHaveLength(1);
  });
});

describe('placeholder', () => {
  it('has one named node per part', () => {
    const g = buildPlaceholder(machine);
    for (const p of machine.parts) expect(g.getObjectByName(p.mesh)).toBeTruthy();
    expect(g.children).toHaveLength(machine.parts.length);
  });
});
