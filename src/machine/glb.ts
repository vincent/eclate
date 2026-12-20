/** Minimal .glb reader: extracts node names from the JSON chunk. No three.js needed. */
export interface GlbNodes {
  /** every node name */
  all: string[];
  /** names of nodes that carry a mesh (what the engine can actually move) */
  meshNodes: string[];
  /** mesh nodes with their local translation (parent transforms are ignored) */
  details: Array<{ name: string; translation: [number, number, number] }>;
}

export function readGlbNodes(buf: Uint8Array): GlbNodes {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (buf.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a .glb file (bad magic)');
  const jsonLen = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== 0x4e4f534a) throw new Error('first .glb chunk is not JSON');
  if (20 + jsonLen > buf.byteLength) throw new Error('truncated .glb');
  const json = JSON.parse(new TextDecoder().decode(buf.subarray(20, 20 + jsonLen)));
  const nodes: Array<{ name?: string; mesh?: number; translation?: [number, number, number] }> = json.nodes ?? [];
  const all = nodes.flatMap((n) => (n.name ? [n.name] : []));
  const meshNodes = nodes.flatMap((n) => (n.name && n.mesh !== undefined ? [n.name] : []));
  const details = nodes.flatMap((n) =>
    n.name && n.mesh !== undefined ? [{ name: n.name, translation: n.translation ?? ([0, 0, 0] as [number, number, number]) }] : [],
  );
  return { all, meshNodes, details };
}
