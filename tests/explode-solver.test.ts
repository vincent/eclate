import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readGlbBoxes, readGlbNodes } from '../src/machine/glb.js';
import { solveExplode, sweepInterval, type Box, type SolverPart } from '../src/machine/explode-solver.js';
import { validateMachine } from '../src/machine/validate.js';
import { applySolution } from '../scripts/solve-explode.js';
import { box as libBox, buildGlb, part as libPart } from '../scripts/generate-json/lib.mjs';
import type { Machine, Vec3 } from '../src/machine/types.js';

const B = (min: Vec3, max: Vec3): Box => ({ min, max });
const part = (id: string, order: number, axis: Vec3, extra: Partial<SolverPart> = {}): SolverPart => ({ id, mesh: id, assembly: { axis, order }, ...extra });
const moved = (b: Box, v: Vec3): Box => B(b.min.map((x, i) => x + v[i]) as Vec3, b.max.map((x, i) => x + v[i]) as Vec3);
const overlap = (a: Box, b: Box) => [0, 1, 2].every((i) => a.min[i] < b.max[i] - 1e-9 && a.max[i] > b.min[i] + 1e-9);

// three plates stacked along y, cover on top
const stack = () => ({
  boxes: new Map<string, Box>([
    ['base', B([-1, 0, -1], [1, 1, 1])],
    ['mid', B([-1, 1, -1], [1, 2, 1])],
    ['cover', B([-1, 2, -1], [1, 3, 1])],
  ]),
  parts: [part('cover', 0, [0, 1, 0]), part('mid', 1, [0, 1, 0]), part('base', 2, [0, 1, 0])],
});

describe('sweepInterval', () => {
  it('returns the overlapping travel range, null when the path misses', () => {
    expect(sweepInterval(B([0, 0, 0], [1, 1, 1]), [0, 1, 0], B([0, 2, 0], [1, 3, 1]), 0)).toEqual([1, 3]);
    expect(sweepInterval(B([0, 0, 0], [1, 1, 1]), [0, 1, 0], B([5, 2, 0], [6, 3, 1]), 0)).toBeNull();
    expect(sweepInterval(B([0, 0, 0], [1, 1, 1]), [0, -1, 0], B([0, 2, 0], [1, 3, 1]), 0)![1]).toBeLessThan(0);
  });
});

describe('solveExplode', () => {
  it('explodes a stack in removal order without overlap', () => {
    const { parts, boxes } = stack();
    const r = solveExplode({ parts, boxes });
    expect(r.diagnostics).toEqual([]);
    const d = (id: string) => r.explode.get(id)![1];
    expect(d('cover')).toBeGreaterThan(d('mid'));
    expect(d('mid')).toBeGreaterThan(d('base'));
    expect(d('base')).toBeGreaterThan(0);
    // final boxes are disjoint, and so are the swept volumes (nothing crosses while sliding)
    const ids = ['cover', 'mid', 'base'];
    for (const a of ids) for (const b of ids) {
      if (a >= b) continue;
      const ha = boxes.get(a)!, hb = boxes.get(b)!;
      expect(overlap(moved(ha, r.explode.get(a)!), moved(hb, r.explode.get(b)!))).toBe(false);
    }
  });

  it('gap scales with model size', () => {
    const { parts, boxes } = stack();
    const small = solveExplode({ parts, boxes, gapFactor: 0.02 }).explode.get('base')![1];
    const big = solveExplode({ parts, boxes, gapFactor: 0.2 }).explode.get('base')![1];
    expect(big).toBeGreaterThan(small);
  });

  it('clears parts that are still assembled in the way', () => {
    // a pin sits inside the housing's footprint but removal is along +x: it must pass the whole housing
    const boxes = new Map<string, Box>([['housing', B([0, 0, 0], [2, 1, 1])], ['pin', B([-1, 0.4, 0.4], [0, 0.6, 0.6])]]);
    const r = solveExplode({ parts: [part('pin', 0, [1, 0, 0]), part('housing', 1, [0, 1, 0])], boxes });
    const pin = moved(boxes.get('pin')!, r.explode.get('pin')!), housing = moved(boxes.get('housing')!, r.explode.get('housing')!);
    expect(overlap(pin, housing)).toBe(false);
  });

  it('does not let a shallow part end between a deep part rest and exploded positions', () => {
    // deep part goes +x far; shallow part goes +y and sits above its swept path
    const boxes = new Map<string, Box>([['deep', B([0, 0, 0], [1, 1, 1])], ['shallow', B([0, 1, 0], [1, 2, 1])], ['wall', B([2, 0, 0], [3, 3, 1])]]);
    const r = solveExplode({ parts: [part('shallow', 0, [0, 1, 0]), part('deep', 1, [1, 0, 0]), part('wall', 2, [0, 0, 1])], boxes });
    const hull = (id: string) => {
      const b = boxes.get(id)!, e = moved(b, r.explode.get(id)!);
      return B(b.min.map((x, i) => Math.min(x, e.min[i])) as Vec3, b.max.map((x, i) => Math.max(x, e.max[i])) as Vec3);
    };
    expect(overlap(hull('shallow'), hull('deep'))).toBe(false);
  });

  it('spaces parts of a group evenly', () => {
    const boxes = new Map<string, Box>();
    const parts: SolverPart[] = [];
    // four discs of different thickness, side by side in z so only the group rule spaces them
    [0.2, 0.5, 0.3, 0.2].forEach((t, i) => {
      boxes.set(`p${i}`, B([i * 3, 0, 0], [i * 3 + 1, t, 1]));
      parts.push(part(`p${i}`, i, [0, 1, 0], { group: 'g' }));
    });
    const r = solveExplode({ parts, boxes });
    const ds = parts.map((p) => r.explode.get(p.id)![1]).sort((a, b) => a - b);
    const steps = ds.slice(1).map((v, i) => v - ds[i]);
    for (const s of steps) expect(s).toBeCloseTo(steps[0], 2);
  });

  it('a child rides along with its parent', () => {
    const boxes = new Map<string, Box>([['cover', B([0, 1, 0], [4, 2, 4])], ['screw', B([1, 2, 1], [1.5, 2.5, 1.5])], ['base', B([0, 0, 0], [4, 1, 4])]]);
    const r = solveExplode({
      parts: [part('screw', 0, [0, 1, 0], { assembly: { axis: [0, 1, 0], order: 0, parent: 'cover' } }), part('cover', 1, [0, 1, 0]), part('base', 2, [0, 1, 0])],
      boxes,
    });
    expect(r.diagnostics).toEqual([]);
    expect(r.explode.get('screw')![1]).toBeGreaterThan(r.explode.get('cover')![1]);
  });

  it('reports a parent cycle as an error and solves nothing', () => {
    const { boxes } = stack();
    const r = solveExplode({
      parts: [
        { id: 'cover', mesh: 'cover', assembly: { axis: [0, 1, 0], order: 0, parent: 'mid' } },
        { id: 'mid', mesh: 'mid', assembly: { axis: [0, 1, 0], order: 1, parent: 'cover' } },
      ],
      boxes,
    });
    expect(r.diagnostics.some((d) => d.severity === 'error' && d.code === 'CYCLE')).toBe(true);
    expect(r.explode.size).toBe(0);
  });

  it('reports missing geometry and skips parts without assembly', () => {
    const { boxes } = stack();
    const r = solveExplode({ parts: [part('ghost', 0, [0, 1, 0]), { id: 'cover', mesh: 'cover' }], boxes });
    expect(r.diagnostics.map((d) => d.code).sort()).toEqual(['NO_ASSEMBLY', 'NO_BOX']);
    expect(r.explode.size).toBe(0);
  });

  it('is deterministic and independent of input order', () => {
    const { parts, boxes } = stack();
    const a = solveExplode({ parts, boxes });
    const b = solveExplode({ parts: [...parts].reverse(), boxes: new Map([...boxes].reverse()) });
    expect([...a.explode].sort()).toEqual([...b.explode].sort());
    expect(solveExplode({ parts, boxes })).toEqual(a);
  });
});

describe('readGlbBoxes', () => {
  it('reads drain-pump: translation and scale applied', () => {
    const boxes = readGlbBoxes(readFileSync('machines/drain-pump/model.glb'));
    expect(boxes.size).toBe(9);
    const m = boxes.get('PumpMotor')!;
    expect(m.min).toEqual([-0.07, -0.06, -0.06].map((v) => expect.closeTo(v, 5)));
    expect(m.max).toEqual([0.07, 0.06, 0.06].map((v) => expect.closeTo(v, 5)));
  });

  it('applies the parent node transform and unions child meshes', () => {
    // hand-built glb: group node translated by 10, holding two child mesh nodes
    const glb = buildGlb([libPart('A', [1, 0, 0], [libBox({ size: [2, 2, 2] })])]);
    const jsonLen = glb.readUInt32LE(12);
    const json = JSON.parse(glb.subarray(20, 20 + jsonLen).toString());
    json.nodes = [{ name: 'Group', translation: [10, 0, 0], children: [1, 2] }, { name: 'A', mesh: 0, translation: [1, 0, 0] }, { name: 'B', mesh: 0, translation: [5, 0, 0] }];
    json.scenes = [{ nodes: [0] }];
    let js = Buffer.from(JSON.stringify(json));
    js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
    const rest = glb.subarray(20 + jsonLen);
    const head = Buffer.from(glb.subarray(0, 20));
    head.writeUInt32LE(12 + 8 + js.length + rest.length, 8); head.writeUInt32LE(js.length, 12);
    const boxes = readGlbBoxes(Buffer.concat([head, js, rest]));
    expect(boxes.get('A')!.min[0]).toBeCloseTo(10, 5);
    expect(boxes.get('A')!.max[0]).toBeCloseTo(12, 5);
    expect(boxes.get('Group')!.min[0]).toBeCloseTo(10, 5);
    expect(boxes.get('Group')!.max[0]).toBeCloseTo(16, 5);
  });
});

describe('drain-pump with assembly', () => {
  it('solved copy still validates with no issues', () => {
    const m: Machine = JSON.parse(readFileSync('machines/drain-pump/machine.json', 'utf8'));
    const axes: Record<string, Vec3> = { 'pump-motor': [1, 0, 0], impeller: [0, 0, 1], 'pump-housing': [0, 0, -1], 'debris-filter': [-1, 0, 0], 'sump-hose': [0, 1, 0], 'drain-hose': [0, -1, 0], 'control-board': [0, 1, 0], 'pressure-switch': [1, 0, 0], 'pressure-tube': [0, 0, 1] };
    m.parts.forEach((p, i) => (p.assembly = { axis: axes[p.id], order: i }));
    const glbBuf = readFileSync('machines/drain-pump/model.glb');
    const res = solveExplode({ parts: m.parts, boxes: readGlbBoxes(glbBuf) });
    expect(res.diagnostics).toEqual([]);
    expect(applySolution(m, res.explode).length).toBeGreaterThan(0);
    expect(validateMachine(m, { glb: readGlbNodes(glbBuf) })).toEqual([]);
  });
});
