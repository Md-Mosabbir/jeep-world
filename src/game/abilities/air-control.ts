/**
 * Turning in the air. The sticks push on the spin rather than setting it, so
 * the jeep winds up, carries on spinning after you let go, and has to be
 * caught before it lands. Nothing limits the angle.
 */
import { clamp1, type V3 } from '../physics/math';

export const AIR = {
  /** Push on each axis (rad/s²): pitch, yaw, roll. */
  push: [12.5, 9, 20] as V3,
  /** How fast a free spin dies down on each axis (per second); holding the stick turns this off. */
  drag: [1.6, 1.6, 1.3] as V3,
  /** Fastest spin (rad/s). */
  top: 6.5,
  /** Spinning faster than this counts as a spin, for the boost refill (rad/s). */
  spinning: 2.5,
};

/** -1..1 for each: nose down, turn towards +x, roll the same way. */
export interface AirSticks {
  pitch: number;
  yaw: number;
  roll: number;
}

export const isTurning = (s: AirSticks) => Math.abs(s.pitch) + Math.abs(s.yaw) + Math.abs(s.roll) > 0.05;

/** The spin (pitch, yaw, roll in the jeep's own frame, rad/s) after `dt`. */
export function airSpin(spin: V3, sticks: AirSticks, dt: number): V3 {
  const want = [clamp1(sticks.pitch), clamp1(sticks.yaw), clamp1(sticks.roll)];
  const next = spin.map((w, i) => {
    const s = want[i]!;
    return (w + s * AIR.push[i]! * dt) * Math.exp(-AIR.drag[i]! * (1 - Math.abs(s)) * dt);
  }) as V3;
  const speed = Math.hypot(...next);
  return speed > AIR.top ? (next.map(w => (w * AIR.top) / speed) as V3) : next;
}

/** Counts full turns about each axis during one jump. */
export class TurnCounter {
  private turned: V3 = [0, 0, 0];
  private counted = [0, 0, 0];

  reset(): void {
    this.turned = [0, 0, 0];
    this.counted = [0, 0, 0];
  }

  /** Returns how many full turns finished in this step. */
  step(spin: V3, dt: number): number {
    let done = 0;
    for (let i = 0; i < 3; i++) {
      this.turned[i]! += spin[i]! * dt;
      const full = Math.floor(Math.abs(this.turned[i]!) / (2 * Math.PI) + 0.04);
      if (full > this.counted[i]!) {
        done += full - this.counted[i]!;
        this.counted[i] = full;
      }
    }
    return done;
  }
}
