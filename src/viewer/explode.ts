import type { Vec3 } from '../machine/types';

export const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));

/** Position of a part at explode factor t. Writes into `out`. t is not clamped, so a spring can overshoot. */
export function partPosition(rest: Vec3, vec: Vec3, t: number, out: Vec3 = [0, 0, 0]): Vec3 {
  out[0] = rest[0] + vec[0] * t;
  out[1] = rest[1] + vec[1] * t;
  out[2] = rest[2] + vec[2] * t;
  return out;
}

export const easeInOut = (x: number): number => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);

/** Damped spring from 0 to 1: starts at rest, overshoots by about 9 %, settles at x = 1. */
export const spring = (x: number): number =>
  x >= 1 ? 1 : 1 - Math.exp(-7 * x) * (Math.cos(9 * x) + (7 / 9) * Math.sin(9 * x));

/** Tweens a scalar toward a target; call step(dtMs) each frame. */
export class Tween {
  value: number;
  private from = 0;
  private to = 0;
  private elapsed = 0;
  private duration = 0;
  private ease = easeInOut;
  active = false;
  constructor(initial = 0) { this.value = initial; }
  get target(): number { return this.to; }
  start(to: number, durationMs = 600, ease = easeInOut): void {
    this.from = this.value; this.to = to; this.elapsed = 0; this.duration = durationMs; this.ease = ease; this.active = true;
  }
  cancel(): void { this.active = false; }
  step(dtMs: number): boolean {
    if (!this.active) return false;
    this.elapsed += dtMs;
    const x = this.duration <= 0 ? 1 : Math.min(1, this.elapsed / this.duration);
    this.value = x >= 1 ? this.to : this.from + (this.to - this.from) * this.ease(x);
    if (x >= 1) this.active = false;
    return true;
  }
}
