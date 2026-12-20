import type { Machine } from './types';

/** Stub validator; returns a list of problems (empty = ok). */
export function validateMachine(m: Machine): string[] {
  const errs: string[] = [];
  const ids = new Set<string>();
  for (const p of m.parts) {
    if (ids.has(p.id)) errs.push(`duplicate part id "${p.id}"`);
    ids.add(p.id);
  }
  const meshes = new Set<string>();
  for (const p of m.parts) {
    if (meshes.has(p.mesh)) errs.push(`duplicate mesh "${p.mesh}"`);
    meshes.add(p.mesh);
    for (const c of p.connections) if (!ids.has(c)) errs.push(`part "${p.id}" connects to unknown "${c}"`);
  }
  for (const c of m.connections) {
    if (!ids.has(c.from)) errs.push(`connection from unknown "${c.from}"`);
    if (!ids.has(c.to)) errs.push(`connection to unknown "${c.to}"`);
  }
  return errs;
}
