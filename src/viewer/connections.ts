import * as THREE from 'three';
import type { Machine } from '../machine/types';
import type { Store } from './store';

const BASE = new THREE.Color(0xb7cbee);
const HI = new THREE.Color(0xf5c84c);

export class Connections {
  readonly object: THREE.LineSegments;
  readonly count: number;
  private pos: Float32Array;
  private col: Float32Array;
  private box = new THREE.Box3();
  private c = new THREE.Vector3();
  private pairs: [string, string][];

  constructor(machine: Machine, private nodes: Map<string, THREE.Object3D>, private store: Store) {
    this.pairs = machine.connections.filter((c) => nodes.has(c.from) && nodes.has(c.to)).map((c) => [c.from, c.to]);
    this.count = this.pairs.length;
    this.pos = new Float32Array(this.count * 6);
    this.col = new Float32Array(this.count * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.object = new THREE.LineSegments(g, new THREE.LineDashedMaterial({ dashSize: 0.07, gapSize: 0.05, vertexColors: true, depthTest: false, transparent: true }));
    this.object.renderOrder = 10;
    this.object.frustumCulled = false;
    this.object.visible = false;
    this.update();
    this.recolor();
  }

  /** Recompute endpoints from current part world positions. */
  update(): void {
    this.pairs.forEach(([a, b], i) => {
      this.center(a).toArray(this.pos, i * 6);
      this.center(b).toArray(this.pos, i * 6 + 3);
    });
    this.object.geometry.attributes.position.needsUpdate = true;
    this.object.geometry.computeBoundingSphere();
    this.object.computeLineDistances();
  }

  recolor(): void {
    const sel = this.store.state.selectedId;
    this.pairs.forEach(([a, b], i) => {
      const c = sel && (a === sel || b === sel) ? HI : BASE;
      c.toArray(this.col, i * 6); c.toArray(this.col, i * 6 + 3);
    });
    this.object.geometry.attributes.color.needsUpdate = true;
  }

  private center(id: string): THREE.Vector3 {
    const n = this.nodes.get(id)!;
    n.updateWorldMatrix(true, true);
    return this.box.setFromObject(n).getCenter(this.c);
  }
}
