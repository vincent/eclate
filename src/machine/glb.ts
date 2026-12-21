/** Minimal .glb reader: extracts node names from the JSON chunk. No three.js needed. */
export interface GlbNodes {
  /** every node name */
  all: string[];
  /** names of nodes that carry a mesh (what the engine can actually move) */
  meshNodes: string[];
  /** mesh nodes with their local translation (parent transforms are ignored) */
  details: Array<{ name: string; translation: [number, number, number] }>;
}

function readGlbJson(buf: Uint8Array): any {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (buf.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a .glb file (bad magic)');
  const jsonLen = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== 0x4e4f534a) throw new Error('first .glb chunk is not JSON');
  if (20 + jsonLen > buf.byteLength) throw new Error('truncated .glb');
  return JSON.parse(new TextDecoder().decode(buf.subarray(20, 20 + jsonLen)));
}

export function readGlbNodes(buf: Uint8Array): GlbNodes {
  const json = readGlbJson(buf);
  const nodes: Array<{ name?: string; mesh?: number; translation?: [number, number, number] }> = json.nodes ?? [];
  const all = nodes.flatMap((n) => (n.name ? [n.name] : []));
  const meshNodes = nodes.flatMap((n) => (n.name && n.mesh !== undefined ? [n.name] : []));
  const details = nodes.flatMap((n) =>
    n.name && n.mesh !== undefined ? [{ name: n.name, translation: n.translation ?? ([0, 0, 0] as [number, number, number]) }] : [],
  );
  return { all, meshNodes, details };
}

export interface Aabb { min: [number, number, number]; max: [number, number, number] }

type Mat = number[]; // 4x4 column-major, as in glTF
const IDENT: Mat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function mul(a: Mat, b: Mat): Mat {
  const o = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}

function localMatrix(n: { matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }): Mat {
  if (n.matrix?.length === 16) return n.matrix;
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale ?? [1, 1, 1];
  const [tx, ty, tz] = n.translation ?? [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

/**
 * World-space axis-aligned box of every named node: the union of the boxes of all mesh primitives
 * in its subtree, from the POSITION accessor min/max (mandatory in glTF) under the node's world
 * matrix. Nodes without any geometry are omitted. For duplicate names the first one wins.
 */
export function readGlbBoxes(buf: Uint8Array): Map<string, Aabb> {
  const json = readGlbJson(buf);
  const nodes: any[] = json.nodes ?? [];
  const meshes: any[] = json.meshes ?? [];
  const accessors: any[] = json.accessors ?? [];
  const isChild = new Set<number>(nodes.flatMap((n) => n.children ?? []));
  const roots = (json.scenes?.[json.scene ?? 0]?.nodes as number[] | undefined) ?? nodes.map((_, i) => i).filter((i) => !isChild.has(i));
  const out = new Map<string, Aabb>();
  const seen = new Set<number>();

  const meshBox = (mi: number, m: Mat, into: Aabb | null): Aabb | null => {
    for (const prim of meshes[mi]?.primitives ?? []) {
      const acc = accessors[prim.attributes?.POSITION];
      if (!acc?.min || !acc?.max) continue;
      for (let c = 0; c < 8; c++) {
        const p = [c & 1 ? acc.max[0] : acc.min[0], c & 2 ? acc.max[1] : acc.min[1], c & 4 ? acc.max[2] : acc.min[2]];
        const w = [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]) as [number, number, number];
        into = into ?? { min: [...w], max: [...w] };
        for (let i = 0; i < 3; i++) { into.min[i] = Math.min(into.min[i], w[i]); into.max[i] = Math.max(into.max[i], w[i]); }
      }
    }
    return into;
  };
  const merge = (a: Aabb | null, b: Aabb | null): Aabb | null => {
    if (!a || !b) return a ?? b;
    for (let i = 0; i < 3; i++) { a.min[i] = Math.min(a.min[i], b.min[i]); a.max[i] = Math.max(a.max[i], b.max[i]); }
    return a;
  };
  const walk = (i: number, parent: Mat): Aabb | null => {
    if (seen.has(i) || !nodes[i]) return null; // guards against malformed cyclic hierarchies
    seen.add(i);
    const n = nodes[i];
    const world = mul(parent, localMatrix(n));
    let box = n.mesh !== undefined ? meshBox(n.mesh, world, null) : null;
    for (const c of n.children ?? []) box = merge(box, walk(c, world));
    if (n.name && box && !out.has(n.name)) out.set(n.name, { min: [...box.min], max: [...box.max] });
    return box;
  };
  for (const r of roots) walk(r, IDENT);
  return out;
}
