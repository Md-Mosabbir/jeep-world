import type { World } from '../scene/terrain';
import type { DriveInput } from './drive-input';
import type { Vehicle } from './vehicle';

/**
 * Drives along the road by itself: steers at a point on the road ahead
 * (pure pursuit) and slows down for bends. Hands control back as soon as
 * the person drives.
 */
export class Autopilot {
  cruise = 12;
  /** Cruise speed while the boost is held. */
  boostCruise = 22;

  constructor(private readonly world: World) {}

  input(v: Vehicle, boost = false): DriveInput {
    const w = this.world;
    const look = 9 + Math.abs(v.speed) * 0.7;
    const tz = v.z + look;
    const tx = w.roadX(tz);
    const want = Math.atan2(tx - v.x, tz - v.z);
    let diff = want - v.heading;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    // How much the road bends over the next stretch.
    const bend = Math.abs(
      Math.atan(w.roadSlope(v.z + 40)) - Math.atan(w.roadSlope(v.z)),
    );
    const target =
      (boost ? this.boostCruise : this.cruise) *
      (1 - Math.min(0.5, bend * 1.6));
    const throttle = Math.max(-1, Math.min(1, (target - v.speed) * 0.5));
    return {
      throttle,
      steer: Math.max(-1, Math.min(1, diff * 2.4)),
      brake: false,
      boost,
    };
  }
}
