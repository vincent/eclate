import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Machine } from '../machine/types';
import type { LoadedModel } from './loadModel';
import { Store } from './store';
import { clamp01, partPosition, spring, Tween } from './explode';
import { Selection } from './selection';
import { Connections } from './connections';
import { Traces } from './traces';
import { applyBlueprint, resolution } from './blueprint';

export class Viewer {
  readonly store = new Store();
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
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
  private readonly viewDir = new THREE.Vector3(3.5, 2.5, 4.5).normalize();
  /** Box corners of every part, assembled and exploded: what the home view must show. */
  private readonly extent: THREE.Vector3[] = [];
  /** Until the user moves the camera, resizing re-frames the model. */
  private framed = true;
  private ro: ResizeObserver;
  private renderListeners = new Set<() => void>();
  private readonly duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1;

  constructor(private canvas: HTMLCanvasElement, readonly machine: Machine, private model: LoadedModel) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); // the sheet grid shows through
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.add(model.root);

    for (const p of machine.parts) {
      const corners = this.corners(p.id);
      this.extent.push(...corners, ...corners.map((c) => c.clone().add(this.tmp.fromArray(p.explode))));
    }
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.addEventListener('start', () => { this.framed = false; });
    this.controls.addEventListener('change', this.invalidate);

    const styles = applyBlueprint(model.root);
    this.connections = new Connections(machine, model.nodes, this.store);
    this.scene.add(this.connections.object);
    this.traces = new Traces(machine, model.nodes);
    this.scene.add(this.traces.object);
    this.selection = new Selection(canvas, this.camera, model.root, this.store, this.invalidate, styles);

    this.store.on((s, k) => {
      if (k === 'explode') this.applyExplode(s.explode);
      if (k === 'showLines') { this.connections.object.visible = s.showLines; this.invalidate(); }
      if (k === 'showTraces') { this.traces.object.visible = s.showTraces; this.invalidate(); }
      if (k === 'quiz') this.invalidate();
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
    this.explodeTween.start(target, 600 * this.duration);
    this.invalidate();
  }
  /** Direct (slider) set; cancels any running tween. */
  setExplode(t: number): void {
    this.explodeTween.cancel();
    this.store.set('explode', t);
    this.applyExplode(t); // a cancelled overshoot leaves parts off the value the store already holds
  }

  /** Entrance of a newly loaded machine: springs to `target` from half a step more exploded, or from assembled. */
  arrive(target: number): void {
    if (this.duration === 0) { this.setExplode(target); return; }
    this.setExplode(target > 0.5 ? 0 : target + 0.5);
    this.explodeTween.value = this.store.state.explode;
    this.explodeTween.start(target, 900, spring);
  }

  /** Where the explode factor is heading; the current value when nothing is animating. */
  get explodeTarget(): number { return this.explodeTween.active ? this.explodeTween.target : this.store.state.explode; }
  get moving(): boolean { return this.explodeTween.active; }

  focusPart(id: string): void {
    const n = this.model.nodes.get(id);
    if (!n) return;
    this.focusFrom.copy(this.controls.target);
    this.focusTo.copy(new THREE.Box3().setFromObject(n).getCenter(this.tmp));
    this.focusTween.value = 0; this.focusTween.start(1, 400 * this.duration);
    this.invalidate();
  }

  /** Called after each rendered frame, for DOM overlays that follow the model. */
  onRender(l: () => void): void { this.renderListeners.add(l); this.invalidate(); }

  /** Quiz feedback: briefly tint a part green/red. */
  flashPart(id: string, kind: 'ok' | 'bad'): void { this.selection.flash(id, kind); }

  resetView(): void {
    this.framed = true;
    this.focusTween.cancel();
    this.frame();
  }

  /** Put the whole exploded model in view, leaving room on both sides for the part names. */
  private frame(): void {
    const w = (this.canvas.parentElement ?? this.canvas).clientWidth || 1;
    const tanY = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const fitY = tanY * 0.86;
    const fitX = tanY * this.camera.aspect * (w < 600 ? 0.95 : Math.max(0.5, 1 - 300 / w));
    const right = new THREE.Vector3().crossVectors(this.camera.up, this.viewDir).normalize();
    const up = new THREE.Vector3().crossVectors(this.viewDir, right);
    // centre on what is seen, not on the 3D bounds
    const center = new THREE.Box3().setFromPoints(this.extent).getCenter(new THREE.Vector3());
    for (const axis of [right, up]) {
      const at = this.extent.map((c) => this.tmp.copy(c).sub(center).dot(axis));
      center.addScaledVector(axis, (Math.min(...at) + Math.max(...at)) / 2);
    }
    let distance = 0;
    for (const corner of this.extent) {
      const c = this.tmp.copy(corner).sub(center);
      distance = Math.max(distance, c.dot(this.viewDir) + Math.max(Math.abs(c.dot(right)) / fitX, Math.abs(c.dot(up)) / fitY));
    }
    this.camera.position.copy(center).addScaledVector(this.viewDir, distance);
    this.controls.target.copy(center);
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

  /** Horizontal screen span of the model as currently drawn, in client pixels. */
  screenSpan(): { min: number; max: number } {
    const r = this.canvas.getBoundingClientRect();
    const xs = this.machine.parts.flatMap((p) => this.corners(p.id)).map((c) => r.left + ((c.project(this.camera).x + 1) / 2) * r.width);
    return { min: Math.min(...xs), max: Math.max(...xs) };
  }

  private corners(id: string): THREE.Vector3[] {
    const { min, max } = new THREE.Box3().setFromObject(this.model.nodes.get(id)!);
    return Array.from({ length: 8 }, (_, i) => new THREE.Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z));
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
    this.renderer.getDrawingBufferSize(resolution.value);
    if (this.framed) this.frame();
    this.invalidate();
  }

  private loop = (): void => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = now - this.last; this.last = now;
    // dt is capped so that a slow first frame (shader compile) does not skip the animation
    if (this.explodeTween.step(Math.min(dt, 50))) {
      this.store.set('explode', clamp01(this.explodeTween.value)); // the UI stays in 0..1
      this.applyExplode(this.explodeTween.value); // the parts may overshoot
    }
    if (this.focusTween.step(dt)) {
      this.controls.target.lerpVectors(this.focusFrom, this.focusTo, this.focusTween.value);
      this.controls.update();
    }
    if (!this.dirty) return;
    this.dirty = false;
    this.renderer.render(this.scene, this.camera);
    for (const l of this.renderListeners) l();
  };

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.selection.dispose();
    this.controls.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh && !(o as THREE.LineSegments).isLineSegments) return;
      m.geometry.dispose();
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose();
    });
    this.connections.object.geometry.dispose();
    this.traces.dispose();
    this.renderer.dispose();
  }
}
