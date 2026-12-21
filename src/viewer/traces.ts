import * as THREE from 'three';
import type { Machine, Vec3 } from '../machine/types';

/**
 * Line segments from each part's assembled position to its fully exploded position, as flat
 * [x0,y0,z0, x1,y1,z1, ...] (two points per part). Pure; `centers` and `explode` are index-aligned.
 */
export function traceSegments(centers: Vec3[], explode: Vec3[]): Float32Array {
  const out = new Float32Array(centers.length * 6);
  centers.forEach((c, i) => {
    const e = explode[i];
    out.set([c[0], c[1], c[2], c[0] + e[0], c[1] + e[1], c[2] + e[2]], i * 6);
  });
  return out;
}

/** Thin guide lines showing where each part goes when exploded. Hidden by default; static. */
export class Traces {
  readonly object: THREE.LineSegments;

  /** Call while the model is still assembled: the line starts are the parts' current centres. */
  constructor(machine: Machine, nodes: Map<string, THREE.Object3D>) {
    const parts = machine.parts.filter((p) => nodes.has(p.id));
    const box = new THREE.Box3();
    const centers = parts.map((p) => {
      const n = nodes.get(p.id)!;
      n.updateWorldMatrix(true, true);
      return box.setFromObject(n).getCenter(new THREE.Vector3()).toArray() as Vec3;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(traceSegments(centers, parts.map((p) => p.explode)), 3));
    this.object = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x9fb4cc, transparent: true, opacity: 0.55, depthTest: false }));
    this.object.renderOrder = 9;
    this.object.frustumCulled = false;
    this.object.visible = false;
  }

  dispose(): void {
    this.object.geometry.dispose();
    (this.object.material as THREE.Material).dispose();
  }
}
