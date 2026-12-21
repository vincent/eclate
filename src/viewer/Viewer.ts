import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Machine } from '../machine/types';
import type { LoadedModel } from './loadModel';
import { Store } from './store';
import { partPosition, Tween } from './explode';
import { Selection } from './selection';
import { Connections } from './connections';
import { Traces } from './traces';

export class Viewer {
  readonly store = new Store();
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  readonly controls: OrbitControls;
  readonly connections: Connections;
  readonly traces: Traces;
  private selection: Selection;
  private explodeTween = new Tween(0);
  private focusTween = new Tween(0);
  private focusFrom = new THREE.Vector3();
  private focusTo = new THREE.Vector3();
  private dirty = true;
  private raf = 0;
  private last = performance.now();
  private tmp = new THREE.Vector3();
  private home = { pos: new THREE.Vector3(3.5, 2.5, 4.5), target: new THREE.Vector3() };
  private ro: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement, readonly machine: Machine, private model: LoadedModel) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.background = new THREE.Color(0x1b1f27);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.2));
    const dir = new THREE.DirectionalLight(0xffffff, 2);
    dir.position.set(3, 5, 4);
    this.scene.add(dir, model.root);

    this.camera.position.copy(this.home.pos);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.addEventListener('change', this.invalidate);

    this.connections = new Connections(machine, model.nodes, this.store);
    this.scene.add(this.connections.object);
    this.traces = new Traces(machine, model.nodes);
    this.scene.add(this.traces.object);
    this.selection = new Selection(canvas, this.camera, model.root, this.store, this.invalidate);

    this.store.on((s, k) => {
      if (k === 'explode') this.applyExplode(s.explode);
      if (k === 'showLines') { this.connections.object.visible = s.showLines; this.invalidate(); }
      if (k === 'showTraces') { this.traces.object.visible = s.showTraces; this.invalidate(); }
      if (k === 'selectedId') { this.connections.recolor(); this.invalidate(); }
    });

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas.parentElement ?? canvas);
    this.resize();
    this.loop();
  }

  readonly invalidate = (): void => { this.dirty = true; };

  /** Animate explode factor to target (0 or 1). */
  explodeTo(target: number): void {
    this.explodeTween.value = this.store.state.explode;
    this.explodeTween.start(target, 600);
    this.invalidate();
  }
  /** Direct (slider) set; cancels any running tween. */
  setExplode(t: number): void { this.explodeTween.cancel(); this.store.set('explode', t); }

  focusPart(id: string): void {
    const n = this.model.nodes.get(id);
    if (!n) return;
    this.focusFrom.copy(this.controls.target);
    this.focusTo.copy(new THREE.Box3().setFromObject(n).getCenter(this.tmp));
    this.focusTween.value = 0; this.focusTween.start(1, 400);
    this.invalidate();
  }

  /** Quiz feedback: briefly tint a part green/red. */
  flashPart(id: string, kind: 'ok' | 'bad'): void { this.selection.flash(id, kind); }

  resetView(): void {
    this.camera.position.copy(this.home.pos);
    this.controls.target.copy(this.home.target);
    this.controls.update();
    this.invalidate();
  }

  /** Part world-space center (for tests / debug hook). */
  partCenter(id: string): THREE.Vector3 {
    return new THREE.Box3().setFromObject(this.model.nodes.get(id)!).getCenter(new THREE.Vector3());
  }
  partScreen(id: string): { x: number; y: number } {
    const v = this.partCenter(id).project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }

  private applyExplode(t: number): void {
    for (const p of this.machine.parts) {
      const rest = this.model.rest.get(p.id)!;
      const out = partPosition([rest.x, rest.y, rest.z], p.explode, t);
      this.model.nodes.get(p.id)!.position.set(out[0], out[1], out[2]);
    }
    this.connections.update();
    this.invalidate();
  }

  private resize(): void {
    const el = this.canvas.parentElement ?? this.canvas;
    const w = el.clientWidth || 1, h = el.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.invalidate();
  }

  private loop = (): void => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = now - this.last; this.last = now;
    if (this.explodeTween.step(dt)) this.store.set('explode', this.explodeTween.value);
    if (this.focusTween.step(dt)) {
      this.controls.target.lerpVectors(this.focusFrom, this.focusTo, this.focusTween.value);
      this.controls.update();
    }
    if (!this.dirty) return;
    this.dirty = false;
    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.selection.dispose();
    this.controls.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose();
    });
    this.connections.object.geometry.dispose();
    this.traces.dispose();
    this.renderer.dispose();
  }
}
