import * as THREE from 'three';
import type { Store } from './store';

export const DRAG_THRESHOLD_MOUSE = 5;
export const DRAG_THRESHOLD_TOUCH = 10;
/** Pure helper: was this pointer gesture a tap/click rather than a drag? */
export function isClick(dx: number, dy: number, touch: boolean): boolean {
  return Math.hypot(dx, dy) <= (touch ? DRAG_THRESHOLD_TOUCH : DRAG_THRESHOLD_MOUSE);
}

const HOVER = new THREE.Color(0x335577);
const SELECT = new THREE.Color(0x3377bb);
const NONE = new THREE.Color(0x000000);
const FLASH = { ok: new THREE.Color(0x22aa55), bad: new THREE.Color(0xcc3333) };
export const FLASH_MS = 600;

export class Selection {
  private ray = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private down: { x: number; y: number } | null = null;
  private meshes: THREE.Mesh[] = [];
  private byPart = new Map<string, THREE.Mesh[]>();
  private flashes = new Map<string, 'ok' | 'bad'>();
  private timers = new Set<ReturnType<typeof setTimeout>>();

  constructor(
    private canvas: HTMLCanvasElement,
    private camera: THREE.Camera,
    root: THREE.Object3D,
    private store: Store,
    private invalidate: () => void,
  ) {
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.userData.partId) return;
      this.meshes.push(m);
      const id = m.userData.partId as string;
      (this.byPart.get(id) ?? this.byPart.set(id, []).get(id)!).push(m);
    });
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerleave', this.onLeave);
    store.on((_s, k) => { if (k === 'selectedId' || k === 'hoveredId') this.refresh(); });
  }

  /** Temporarily tint a part green (ok) or red (bad). */
  flash(id: string, kind: 'ok' | 'bad'): void {
    if (!this.byPart.has(id)) return;
    this.flashes.set(id, kind);
    this.refresh();
    const t = setTimeout(() => { this.timers.delete(t); this.flashes.delete(id); this.refresh(); }, FLASH_MS);
    this.timers.add(t);
  }

  dispose(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerleave', this.onLeave);
  }

  pick(clientX: number, clientY: number): string | null {
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.camera);
    const hit = this.ray.intersectObjects(this.meshes, false)[0];
    return hit ? (hit.object.userData.partId as string) : null;
  }

  private onDown = (e: PointerEvent) => { this.down = { x: e.clientX, y: e.clientY }; };
  private onUp = (e: PointerEvent) => {
    if (!this.down) return;
    const ok = isClick(e.clientX - this.down.x, e.clientY - this.down.y, e.pointerType !== 'mouse');
    this.down = null;
    if (ok) this.store.set('selectedId', this.pick(e.clientX, e.clientY));
  };
  private onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.buttons) return; // hover is mouse-only
    this.store.set('hoveredId', this.pick(e.clientX, e.clientY));
  };
  private onLeave = () => this.store.set('hoveredId', null);

  private refresh(): void {
    const { selectedId, hoveredId } = this.store.state;
    for (const [id, ms] of this.byPart) {
      const f = this.flashes.get(id);
      const c = f ? FLASH[f] : id === selectedId ? SELECT : id === hoveredId ? HOVER : NONE;
      const dim = selectedId !== null && id !== selectedId;
      for (const m of ms) for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        const s = mat as THREE.MeshStandardMaterial;
        if (!s.emissive) continue;
        s.emissive.copy(c);
        s.transparent = dim; s.opacity = dim ? 0.45 : 1;
        s.needsUpdate = true;
      }
    }
    this.invalidate();
  }
}
