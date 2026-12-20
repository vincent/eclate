import * as THREE from 'three';
import type { Machine } from '../machine/types';

/** Deterministic placeholder model: one named box per part, laid out on a ring. */
export function buildPlaceholder(machine: Machine): THREE.Group {
  const root = new THREE.Group();
  const n = machine.parts.length;
  machine.parts.forEach((p, i) => {
    const hue = (i / Math.max(n, 1));
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.5 + 0.1 * (i % 3), 0.6),
      new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(hue, 0.55, 0.55) }),
    );
    mesh.name = p.mesh;
    const a = (i / n) * Math.PI * 2;
    mesh.position.set(Math.cos(a) * 0.9, 0, Math.sin(a) * 0.9);
    root.add(mesh);
  });
  return root;
}
