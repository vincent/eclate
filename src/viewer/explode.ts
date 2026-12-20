import type { Vec3 } from '../machine/types';

export const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));

/** Position of a part at explode factor t. Writes into `out`. */
export function partPosition(rest: Vec3, vec: Vec3, t: number, out: Vec3 = [0, 0, 0]): Vec3 {
  const k = clamp01(t);
  out[0] = rest[0] + vec[0] * k;
  out[1] = rest[1] + vec[1] * k;
  out[2] = rest[2] + vec[2] * k;
  return out;
}

export const easeInOut = (x: number): number => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);

/** Tweens a scalar toward a target; call step(dtMs) each frame. */
export class Tween {
  value: number;
  private from = 0;
  private to = 0;
  private elapsed = 0;
  private duration = 0;
  active = false;
  constructor(initial = 0) { this.value = initial; }
  start(to: number, durationMs = 600): void {
    this.from = this.value; this.to = to; this.elapsed = 0; this.duration = durationMs; this.active = true;
  }
  cancel(): void { this.active = false; }
  step(dtMs: number): boolean {
    if (!this.active) return false;
    this.elapsed += dtMs;
    const x = this.duration <= 0 ? 1 : Math.min(1, this.elapsed / this.duration);
    this.value = x >= 1 ? this.to : this.from + (this.to - this.from) * easeInOut(x);
    if (x >= 1) this.active = false;
    return true;
  }
}
