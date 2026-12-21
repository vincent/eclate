/**
 * Computes `explode` vectors from each part's `assembly` (axis, order, parent) and its bounding box.
 * Pure and deterministic: same input, same output. No node or three.js imports.
 *
 * Parts are solved deepest first (highest `order`). A part slides along its axis until its box
 * clears the swept volume (rest box + exploded box) of every part solved before it, plus a gap.
 * So parts removed earlier end up further out, and nothing crosses another part while the
 * explode slider moves. Everything is axis-aligned boxes: concave parts count as their full box.
 */
import type { Vec3 } from './types.js';

export interface Box { min: Vec3; max: Vec3 }
export interface SolverPart {
  id: string;
  mesh: string;
  group?: string;
  assembly?: { axis: Vec3; order: number; parent?: string };
}
export interface SolverDiagnostic { severity: 'error' | 'warning'; code: string; message: string }
export interface SolveInput {
  parts: SolverPart[];
  /** mesh node name -> world box at rest */
  boxes: Map<string, Box>;
  /** gap between parts, as a fraction of the model's bounding-box diagonal. Default 0.08 */
  gapFactor?: number;
}
export interface SolveResult {
  /** part id -> explode vector. Parts that could not be solved are absent. */
  explode: Map<string, Vec3>;
  diagnostics: SolverDiagnostic[];
}

const EPS = 1e-9;
const round3 = (v: number): number => (Math.round(v * 1000) / 1000) + 0; // + 0 turns -0 into 0
const shift = (b: Box, v: Vec3): Box => ({
  min: [b.min[0] + v[0], b.min[1] + v[1], b.min[2] + v[2]],
  max: [b.max[0] + v[0], b.max[1] + v[1], b.max[2] + v[2]],
});
const hull = (a: Box, b: Box): Box => ({
  min: [Math.min(a.min[0], b.min[0]), Math.min(a.min[1], b.min[1]), Math.min(a.min[2], b.min[2])],
  max: [Math.max(a.max[0], b.max[0]), Math.max(a.max[1], b.max[1]), Math.max(a.max[2], b.max[2])],
});

/**
 * Open interval (lo, hi) of travel distances d for which `b` moved by d*axis overlaps `o`
 * (inflated by `gap`), or null if it never does.
 */
export function sweepInterval(b: Box, axis: Vec3, o: Box, gap: number): [number, number] | null {
  let lo = -Infinity, hi = Infinity;
  for (let i = 0; i < 3; i++) {
    const a = axis[i];
    const omin = o.min[i] - gap, omax = o.max[i] + gap;
    if (Math.abs(a) < EPS) {
      if (!(b.min[i] < omax && b.max[i] > omin)) return null;
      continue;
    }
    const t1 = (omin - b.max[i]) / a, t2 = (omax - b.min[i]) / a;
    lo = Math.max(lo, Math.min(t1, t2));
    hi = Math.min(hi, Math.max(t1, t2));
  }
  return lo < hi ? [lo, hi] : null;
}

/** Smallest d >= from that is free of every obstacle. */
function firstFree(b: Box, axis: Vec3, obstacles: Box[], gap: number, from: number): number {
  const spans = obstacles.map((o) => sweepInterval(b, axis, o, gap)).filter((s): s is [number, number] => s !== null);
  let d = from;
  for (let moved = true; moved; ) {
    moved = false;
    for (const [lo, hi] of spans) {
      if (d > lo + EPS && d < hi - EPS) { d = hi; moved = true; }
    }
  }
  return d;
}

export function solveExplode(input: SolveInput): SolveResult {
  const diagnostics: SolverDiagnostic[] = [];
  const err = (code: string, message: string) => diagnostics.push({ severity: 'error', code, message });
  const warn = (code: string, message: string) => diagnostics.push({ severity: 'warning', code, message });

  const byId = new Map(input.parts.map((p) => [p.id, p]));
  const parts: SolverPart[] = [];
  for (const p of input.parts) {
    if (!p.assembly) { warn('NO_ASSEMBLY', `part "${p.id}" has no assembly; its explode vector is left as is`); continue; }
    if (!input.boxes.has(p.mesh)) { err('NO_BOX', `part "${p.id}": mesh "${p.mesh}" has no geometry in the model`); continue; }
    const len = Math.hypot(...p.assembly.axis);
    if (Math.abs(len - 1) > 1e-3) { err('BAD_AXIS', `part "${p.id}": assembly.axis is not a unit vector`); continue; }
    parts.push(p);
  }

  // parent cycles
  for (const p of parts) {
    const seen = new Set([p.id]);
    for (let cur = byId.get(p.assembly!.parent ?? ''); cur; cur = byId.get(cur.assembly?.parent ?? '')) {
      if (seen.has(cur.id)) { err('CYCLE', `assembly.parent cycle through "${p.id}"`); break; }
      seen.add(cur.id);
    }
  }
  if (diagnostics.some((d) => d.code === 'CYCLE')) return { explode: new Map(), diagnostics };

  const sorted = [...parts].sort((a, b) =>
    b.assembly!.order - a.assembly!.order || (a.group ?? '').localeCompare(b.group ?? '') || a.id.localeCompare(b.id));

  const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const b of parts.map((p) => input.boxes.get(p.mesh)!)) {
    for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], b.min[i]); hi[i] = Math.max(hi[i], b.max[i]); }
  }
  const size = parts.length ? Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) : 0;
  const gap = size * (input.gapFactor ?? 0.08);

  // clusters: same group, parallel axes, no parent. Their distances get even spacing.
  const clusterPrev = new Map<string, string | null>(); // id -> previous member (processing order)
  const clusters: string[][] = [];
  const free = sorted.filter((p) => p.group && !p.assembly!.parent);
  for (const p of free) {
    const home = clusters.find((c) => {
      const q = byId.get(c[0])!;
      return q.group === p.group && dot(q.assembly!.axis, p.assembly!.axis) >= 0.999;
    });
    if (home) { clusterPrev.set(p.id, home[home.length - 1]); home.push(p.id); } else { clusterPrev.set(p.id, null); clusters.push([p.id]); }
  }

  const run = (pitch: Map<string, number>) => {
    const vec = new Map<string, Vec3>();
    const dist = new Map<string, number>();
    const hulls = new Map<string, Box>();
    for (const p of sorted) {
      const a = p.assembly!;
      const box = input.boxes.get(p.mesh)!;
      let base: Vec3 = [0, 0, 0];
      const ancestors = new Set<string>();
      if (a.parent) {
        if (!byId.has(a.parent)) err('PARENT_UNKNOWN', `part "${p.id}": parent "${a.parent}" does not exist`);
        else if (vec.has(a.parent)) {
          base = vec.get(a.parent)!;
          for (let c = byId.get(a.parent); c; c = byId.get(c.assembly?.parent ?? '')) ancestors.add(c.id);
        } else warn('PARENT_NOT_SOLVED', `part "${p.id}": parent "${a.parent}" has a lower order, so it is solved later; parent ignored`);
      }
      const start = shift(box, base);
      const obstacles = [...hulls].filter(([id]) => !ancestors.has(id)).map(([, h]) => h);
      const prev = clusterPrev.get(p.id);
      const floor = prev ? dist.get(prev)! + (pitch.get(p.id) ?? gap) : gap;
      const d = firstFree(start, a.axis, obstacles, gap, Math.max(gap, floor));
      const v: Vec3 = [base[0] + a.axis[0] * d, base[1] + a.axis[1] * d, base[2] + a.axis[2] * d];
      vec.set(p.id, v);
      dist.set(p.id, d);
      hulls.set(p.id, hull(box, shift(box, v)));
    }
    return { vec, dist };
  };

  const first = run(new Map());
  const pitch = new Map<string, number>();
  for (const c of clusters) {
    if (c.length < 3) { for (const id of c) pitch.set(id, gap); continue; }
    const ds = c.map((id) => first.dist.get(id)!).sort((x, y) => x - y);
    let step = gap;
    for (let i = 1; i < ds.length; i++) step = Math.max(step, ds[i] - ds[i - 1]);
    for (const id of c) pitch.set(id, step);
  }
  const final = clusters.some((c) => c.length >= 3) ? run(pitch) : first;
  // run() may have reported the same diagnostics twice
  const uniq = [...new Map(diagnostics.map((d) => [`${d.code}|${d.message}`, d])).values()];

  const explode = new Map<string, Vec3>();
  for (const p of sorted) { const v = final.vec.get(p.id)!; explode.set(p.id, [round3(v[0]), round3(v[1]), round3(v[2])]); }
  return { explode, diagnostics: uniq };
}

function dot(a: Vec3, b: Vec3): number { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
