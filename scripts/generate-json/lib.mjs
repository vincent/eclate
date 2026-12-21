// Zero-dependency GLB writer. Copied next to generated geometry scripts, which import it as './lib.mjs'.
// Y-up, metres. A part is one named glTF node with its own material; its origin is at `pos`.
import { writeFileSync } from 'node:fs';

const num = (v, what) => { if (!Number.isFinite(v)) throw new Error(`${what} must be a finite number`); return v; };
const vec = (v, what) => { if (!Array.isArray(v) || v.length !== 3) throw new Error(`${what} must be [x, y, z]`); return v.map((x) => num(x, what)); };

/** Mesh data: { positions: number[], normals: number[], indices: number[] }, local to the part origin. */
function empty() { return { positions: [], normals: [], indices: [] }; }
function push(m, p, n) { m.positions.push(...p); m.normals.push(...n); return m.positions.length / 3 - 1; }

// rotate a local y-up vector so that +y maps onto the requested axis
function orient(axis, v) {
  if (axis === 'x') return [v[1], -v[0], v[2]];
  if (axis === 'z') return [v[0], -v[2], v[1]];
  return v;
}

export function box({ size, at = [0, 0, 0] }) {
  const [w, h, d] = vec(size, 'box.size');
  const [cx, cy, cz] = vec(at, 'box.at');
  const m = empty();
  const faces = [
    [[1, 0, 0], [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]]],
    [[-1, 0, 0], [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1]]],
    [[0, 1, 0], [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]]],
    [[0, -1, 0], [[-1, -1, 1], [-1, -1, -1], [1, -1, -1], [1, -1, 1]]],
    [[0, 0, 1], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]],
    [[0, 0, -1], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]],
  ];
  for (const [n, vs] of faces) {
    const b = vs.map((v) => push(m, [cx + (v[0] * w) / 2, cy + (v[1] * h) / 2, cz + (v[2] * d) / 2], n));
    m.indices.push(b[0], b[1], b[2], b[0], b[2], b[3]);
  }
  return m;
}

/** Cylinder or truncated cone along `axis` ('x' | 'y' | 'z'). radiusTop 0 gives a cone. */
export function cylinder({ radius, radiusTop = radius, height, axis = 'y', at = [0, 0, 0], segments = 24 }) {
  const rb = num(radius ?? radiusTop, 'cylinder.radius'), rt = num(radiusTop, 'cylinder.radiusTop'), h = num(height, 'cylinder.height');
  const [cx, cy, cz] = vec(at, 'cylinder.at');
  const seg = Math.max(3, Math.min(64, Math.floor(segments)));
  const m = empty();
  const slope = (rb - rt) / h;
  const place = (p, n) => {
    const q = orient(axis, p), o = orient(axis, n);
    return push(m, [q[0] + cx, q[1] + cy, q[2] + cz], o);
  };
  const ring = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const nl = Math.hypot(1, slope), n = [c / nl, slope / nl, s / nl];
    ring.push([place([rb * c, -h / 2, rb * s], n), place([rt * c, h / 2, rt * s], n)]);
  }
  for (let i = 0; i < seg; i++) {
    const [b0, t0] = ring[i], [b1, t1] = ring[i + 1];
    m.indices.push(b0, t0, t1, b0, t1, b1);
  }
  for (const [y, r, ny] of [[-h / 2, rb, -1], [h / 2, rt, 1]]) {
    if (r <= 0) continue;
    const centre = place([0, y, 0], [0, ny, 0]);
    const rim = [];
    for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; rim.push(place([r * Math.cos(a), y, r * Math.sin(a)], [0, ny, 0])); }
    for (let i = 0; i < seg; i++) m.indices.push(...(ny > 0 ? [centre, rim[i + 1], rim[i]] : [centre, rim[i], rim[i + 1]]));
  }
  return m;
}

export const cone = ({ radius, height, axis, at, segments }) => cylinder({ radius, radiusTop: 0, height, axis, at, segments });

export function sphere({ radius, at = [0, 0, 0], segments = 16 }) {
  const r = num(radius, 'sphere.radius');
  const [cx, cy, cz] = vec(at, 'sphere.at');
  const seg = Math.max(4, Math.min(48, Math.floor(segments)));
  const m = empty();
  for (let i = 0; i <= seg; i++) {
    const t = (i / seg) * Math.PI;
    for (let j = 0; j <= seg * 2; j++) {
      const a = (j / (seg * 2)) * Math.PI * 2;
      const n = [Math.sin(t) * Math.cos(a), Math.cos(t), Math.sin(t) * Math.sin(a)];
      push(m, [cx + r * n[0], cy + r * n[1], cz + r * n[2]], n);
    }
  }
  const row = seg * 2 + 1;
  for (let i = 0; i < seg; i++) for (let j = 0; j < seg * 2; j++) {
    const a = i * row + j, b = a + row;
    m.indices.push(a, a + 1, b + 1, a, b + 1, b);
  }
  return m;
}

/** One named node. `prims` are box/cylinder/cone/sphere results; `pos` is the node's position. */
export function part(name, pos, prims, { color = [0.6, 0.65, 0.7] } = {}) {
  if (typeof name !== 'string' || !name) throw new Error('part name must be a non-empty string');
  const all = empty();
  for (const p of prims) {
    const base = all.positions.length / 3;
    all.positions.push(...p.positions); all.normals.push(...p.normals);
    all.indices.push(...p.indices.map((i) => i + base));
  }
  if (!all.indices.length) throw new Error(`part ${name} has no geometry`);
  return { name, pos: vec(pos, 'part.pos'), color, ...all };
}

export function buildGlb(parts) {
  const names = new Set();
  for (const p of parts) { if (names.has(p.name)) throw new Error(`duplicate part name ${p.name}`); names.add(p.name); }
  const chunks = [], views = [], accessors = [];
  let offset = 0;
  const add = (buf, target) => { views.push({ buffer: 0, byteOffset: offset, byteLength: buf.length, target }); chunks.push(buf); offset += buf.length; return views.length - 1; };
  const meshes = parts.map((p) => {
    const pos = new Float32Array(p.positions);
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], pos[i + k]); max[k] = Math.max(max[k], pos[i + k]); }
    const a0 = accessors.push({ bufferView: add(Buffer.from(pos.buffer), 34962), componentType: 5126, count: pos.length / 3, type: 'VEC3', min, max }) - 1;
    const a1 = accessors.push({ bufferView: add(Buffer.from(new Float32Array(p.normals).buffer), 34962), componentType: 5126, count: pos.length / 3, type: 'VEC3' }) - 1;
    const idx = new Uint32Array(p.indices);
    const a2 = accessors.push({ bufferView: add(Buffer.from(idx.buffer), 34963), componentType: 5125, count: idx.length, type: 'SCALAR' }) - 1;
    return { name: p.name, primitives: [{ attributes: { POSITION: a0, NORMAL: a1 }, indices: a2, material: 0 }] };
  });
  meshes.forEach((m, i) => { m.primitives[0].material = i; });
  const gltf = {
    asset: { version: '2.0', generator: 'partlab generate-json' },
    scene: 0,
    scenes: [{ nodes: parts.map((_, i) => i) }],
    nodes: parts.map((p, i) => ({ name: p.name, mesh: i, translation: p.pos })),
    meshes,
    materials: parts.map((p) => ({ pbrMetallicRoughness: { baseColorFactor: [...p.color, 1], metallicFactor: 0.2, roughnessFactor: 0.7 } })),
    accessors, bufferViews: views, buffers: [{ byteLength: offset }],
  };
  let json = Buffer.from(JSON.stringify(gltf));
  json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(chunks);
  const total = 12 + 8 + json.length + 8 + bin.length;
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(total, 8);
  const ch = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
  return Buffer.concat([head, ch(json.length, 0x4e4f534a), json, ch(bin.length, 0x004e4942), bin]);
}

export function writeGlb(path, parts) {
  writeFileSync(path, buildGlb(parts));
}
