/**
 * Builds machines/drain-pump/model.glb: one scaled unit-cube per part, no third-party assets.
 * Placeholder geometry; swap for a real Blender export keeping the node names.
 */
import { writeFileSync } from 'node:fs';

type Box = { name: string; pos: [number, number, number]; size: [number, number, number] };
const BOXES: Box[] = [
  { name: 'PumpMotor', pos: [0, 0, 0], size: [0.14, 0.12, 0.12] },
  { name: 'Impeller', pos: [-0.12, 0, 0], size: [0.03, 0.08, 0.08] },
  { name: 'PumpHousing', pos: [-0.2, 0, 0], size: [0.1, 0.14, 0.14] },
  { name: 'DebrisFilter', pos: [-0.34, 0, 0], size: [0.08, 0.06, 0.06] },
  { name: 'SumpHose', pos: [-0.2, 0.17, 0], size: [0.04, 0.2, 0.04] },
  { name: 'DrainHose', pos: [-0.2, -0.17, 0], size: [0.04, 0.2, 0.04] },
  { name: 'ControlBoard', pos: [0, 0.35, 0], size: [0.2, 0.04, 0.14] },
  { name: 'PressureSwitch', pos: [0.3, 0.35, 0], size: [0.07, 0.07, 0.07] },
  { name: 'PressureTube', pos: [0.3, 0.2, 0], size: [0.02, 0.2, 0.02] },
];

// unit cube: 6 faces x 4 verts
const faces: Array<[number[], number[][]]> = [
  [[1, 0, 0], [[.5, -.5, -.5], [.5, .5, -.5], [.5, .5, .5], [.5, -.5, .5]]],
  [[-1, 0, 0], [[-.5, -.5, .5], [-.5, .5, .5], [-.5, .5, -.5], [-.5, -.5, -.5]]],
  [[0, 1, 0], [[-.5, .5, -.5], [-.5, .5, .5], [.5, .5, .5], [.5, .5, -.5]]],
  [[0, -1, 0], [[-.5, -.5, .5], [-.5, -.5, -.5], [.5, -.5, -.5], [.5, -.5, .5]]],
  [[0, 0, 1], [[-.5, -.5, .5], [.5, -.5, .5], [.5, .5, .5], [-.5, .5, .5]]],
  [[0, 0, -1], [[.5, -.5, -.5], [-.5, -.5, -.5], [-.5, .5, -.5], [.5, .5, -.5]]],
];
const pos: number[] = [], nor: number[] = [], idx: number[] = [];
faces.forEach(([n, vs], f) => {
  vs.forEach((v) => (pos.push(...v), nor.push(...n)));
  const b = f * 4;
  idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
});
const posBuf = Buffer.from(new Float32Array(pos).buffer);
const norBuf = Buffer.from(new Float32Array(nor).buffer);
const idxBuf = Buffer.from(new Uint16Array(idx).buffer);
const bin = Buffer.concat([posBuf, norBuf, idxBuf]);
const bin4 = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);

const gltf = {
  asset: { version: '2.0', generator: 'partlab build-sample-glb' },
  scene: 0,
  scenes: [{ nodes: BOXES.map((_, i) => i) }],
  nodes: BOXES.map((b) => ({ name: b.name, mesh: 0, translation: b.pos, scale: b.size })),
  meshes: [{ name: 'UnitBox', primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
  materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.6, 0.65, 0.7, 1], metallicFactor: 0.2, roughnessFactor: 0.7 } }],
  accessors: [
    { bufferView: 0, componentType: 5126, count: 24, type: 'VEC3', min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] },
    { bufferView: 1, componentType: 5126, count: 24, type: 'VEC3' },
    { bufferView: 2, componentType: 5123, count: 36, type: 'SCALAR' },
  ],
  bufferViews: [
    { buffer: 0, byteOffset: 0, byteLength: posBuf.length, target: 34962 },
    { buffer: 0, byteOffset: posBuf.length, byteLength: norBuf.length, target: 34962 },
    { buffer: 0, byteOffset: posBuf.length + norBuf.length, byteLength: idxBuf.length, target: 34963 },
  ],
  buffers: [{ byteLength: bin4.length }],
};
let json = Buffer.from(JSON.stringify(gltf));
json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
const total = 12 + 8 + json.length + 8 + bin4.length;
const head = Buffer.alloc(12);
head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(total, 8);
const ch = (len: number, type: number) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
const out = process.argv[2] ?? 'machines/drain-pump/model.glb';
writeFileSync(out, Buffer.concat([head, ch(json.length, 0x4e4f534a), json, ch(bin4.length, 0x004e4942), bin4]));
console.log(`wrote ${out} (${total} bytes, ${BOXES.length} nodes)`);
