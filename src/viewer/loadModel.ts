import * as THREE from 'three';
import type { Machine } from '../machine/types';
import { buildPlaceholder } from './placeholder';

export interface LoadedModel {
  root: THREE.Object3D;
  /** partId -> node */
  nodes: Map<string, THREE.Object3D>;
  rest: Map<string, THREE.Vector3>;
  missing: string[];
}

export async function loadModel(machine: Machine, baseUrl: string): Promise<LoadedModel> {
  let root: THREE.Object3D;
  if (machine.model.startsWith('procedural:')) {
    root = buildPlaceholder(machine);
  } else {
    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
    const gltf = await new GLTFLoader().loadAsync(new URL(machine.model, baseUrl).href);
    root = gltf.scene;
  }
  const nodes = new Map<string, THREE.Object3D>();
  const rest = new Map<string, THREE.Vector3>();
  const missing: string[] = [];
  for (const p of machine.parts) {
    const node = root.getObjectByName(p.mesh);
    if (!node) { missing.push(p.mesh); continue; }
    nodes.set(p.id, node);
    rest.set(p.id, node.position.clone());
    // clone materials so highlighting never leaks across parts
    node.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone();
      m.userData.partId = p.id;
    });
  }
  if (missing.length) {
    const have: string[] = [];
    root.traverse((o) => { if (o.name) have.push(o.name); });
    throw new Error(`Model is missing nodes for parts: ${missing.join(', ')}\nNodes found: ${have.join(', ')}`);
  }
  return { root, nodes, rest, missing };
}
