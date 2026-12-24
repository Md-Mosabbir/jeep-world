/**
 * Smooth movement for a jeep whose poses arrive in steps. It is drawn a
 * little in the past, between two poses that are both known.
 */
import type { Quat, V3 } from '../physics/math';
import { SUSPENSION_REST, WHEEL_RADIUS } from '../vehicle/shape';
import { SIGN } from '../vehicle/details';
import type { Pose } from './protocol';

/** How far behind the newest pose it is drawn (ms): two sends, and some for a bumpy line. */
export const DELAY_MS = 140;
/** Poses this far apart are a jump to another place, not a drive. */
const JUMP_M = 40;

export interface Shown {
  x: number;
  y: number;
  z: number;
  quaternion: Quat;
  steerAngle: number;
  wheelSpin: number;
  suspension: readonly number[];
  boosting: boolean;
  /** Horn, indicators and brakes: see SIGN in vehicle/details.ts. */
  signs: number;
}

export class Motion {
  private poses: Pose[] = [];
  /** The smallest (arrival - sender's clock) seen: the line's best delay. */
  private offset = Infinity;
  private last = Number.NaN;
  private readonly rest = [0, 1, 2, 3].map(() => SUSPENSION_REST);
  readonly shown: Shown = {
    x: 0, y: 0, z: 0, quaternion: [0, 0, 0, 1], steerAngle: 0, wheelSpin: 0, suspension: this.rest, boosting: false, signs: 0,
  };

  get known(): boolean {
    return this.poses.length > 0;
  }

  /** The newest place received. */
  get place(): V3 | null {
    const p = this.poses.at(-1);
    return p ? [p[1]!, p[2]!, p[3]!] : null;
  }

  add(p: Pose, now: number): void {
    const newest = this.poses.at(-1);
    if (newest && p[0]! <= newest[0]!) return;
    this.offset = Math.min(this.offset, now - p[0]!);
    if (newest && Math.hypot(p[1]! - newest[1]!, p[3]! - newest[3]!) > JUMP_M) this.poses = [];
    this.poses.push(p);
    if (this.poses.length > 30) this.poses.shift();
  }

  /** Moves `shown` to where the jeep was DELAY_MS ago. */
  update(now: number): Shown {
    const s = this.shown;
    if (!this.known) return s;
    const t = now - this.offset - DELAY_MS;
    while (this.poses.length > 2 && this.poses[1]![0]! <= t) this.poses.shift();
    const a = this.poses[0]!;
    const b = this.poses[1] ?? a;
    const span = b[0]! - a[0]!;
    const f = span > 0 ? Math.min(1, Math.max(0, (t - a[0]!) / span)) : 1;
    const mix = (i: number) => a[i]! + (b[i]! - a[i]!) * f;
    s.x = mix(1);
    s.y = mix(2);
    s.z = mix(3);
    // The short way round, then back to unit length: enough between poses this close.
    const sign = a[4]! * b[4]! + a[5]! * b[5]! + a[6]! * b[6]! + a[7]! * b[7]! < 0 ? -1 : 1;
    const q = [4, 5, 6, 7].map(i => a[i]! + (b[i]! * sign - a[i]!) * f);
    const len = Math.hypot(...q) || 1;
    s.quaternion = q.map(v => v / len) as unknown as Quat;
    s.steerAngle = mix(8);
    const dt = Number.isNaN(this.last) ? 0 : Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    s.wheelSpin += (mix(9) / WHEEL_RADIUS) * dt;
    s.signs = b[10]! & 31;
    s.boosting = (s.signs & SIGN.boost) > 0;
    // Kept to what a spring can do, whatever was sent.
    s.suspension = [11, 12, 13, 14].map(i => Math.min(1, Math.max(0, mix(i))));
    return s;
  }
}
