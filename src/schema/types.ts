// STUB: replaced by Plan 1's schema. Viewer imports only via ./index.ts.
export type Vec3 = [number, number, number];
export interface Part {
  id: string;
  name: string;
  summary: string;
  howItWorks: string;
  /** glTF node name */
  mesh: string;
  /** offset in parent-space model units at explode=1 */
  explode: Vec3;
  connections: string[];
}
export interface Connection { from: string; to: string; kind?: string; label?: string }
export interface Machine {
  id: string;
  name: string;
  /** url to .glb, or "procedural:<id>" */
  model: string;
  parts: Part[];
  connections: Connection[];
}
