/**
 * Castle traps you can hit. Where everything is comes from the clock
 * (world/castle/traps.ts); this gives the jeep something to touch. Only the
 * castle beside the jeep has bodies in the physics world, and only for what
 * carries or blocks: the bridge, the gate, the lift and the stone blocks. The
 * rest just throws the jeep when it meets it.
 *
 * Fair by rule: a block or gate that comes down on a jeep lets go of it and
 * pushes it out to the nearer side, so nothing is ever squeezed or shut in.
 */
import { axisAngle, clamp, mul, rotate, type Quat, type V3 } from '../physics/math';
import { RAPIER } from '../physics/rapier';
import type { Vehicle } from '../vehicle';
import type { Structure } from '../world/sites';
import { BRIDGE, FLOOR, LIFT, toLocal, toWorld } from '../world/castle/layout';
import type { CastlePlan } from '../world/castle/plan';
import { BALL, HAMMER, SPIKES, STOMPER, trapState, type Trap, type TrapKind, type TrapState } from '../world/castle/traps';

/** Bodies are there while the jeep is this near the castle's middle (m), and go a little further out. */
const NEAR = 75;
const GONE = 85;
/** Seconds before the same trap can hit again. */
const REST = 0.75;
/** A jeep's half length and half height, for what it meets. */
const LONG = 1.5;
const TALL = 0.85;
/** Seconds between two finds of the treasure. */
const FOUND_AGAIN = 25;

export type Standing = Pick<Structure, 'x' | 'z' | 'level' | 'yaw'>;
export interface TrapHit {
  kind: TrapKind | 'treasure';
  at: V3;
}

interface Body {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  /** From a part's place to the middle of its box, before turning. */
  middle: V3;
}
interface Held {
  plan: CastlePlan;
  place: Standing;
  bodies: (Body | null)[];
  rest: number[];
}

/** The solid box of the kinds that have one: half sizes and middle. */
const BOXES: Partial<Record<TrapKind, { half: V3; middle: V3 }>> = {
  drawbridge: { half: [BRIDGE.half, 0.25, BRIDGE.length / 2], middle: [0, -0.25, BRIDGE.length / 2] },
  portcullis: { half: [3.95, 2.8, 0.2], middle: [0, 2.8, 0] },
  stomper: { half: [STOMPER.half, STOMPER.height / 2, STOMPER.half], middle: [0, STOMPER.height / 2, 0] },
  // As deep as it goes up, so nothing can ever get under it.
  lift: { half: [LIFT.half, 6.6, LIFT.half], middle: [0, -6.6, 0] },
};

const mirrored = ([x, y, z, w]: Quat, m: number): Quat => (m > 0 ? [x, y, z, w] : [x, -y, -z, w]);

export class CastleTraps {
  private held: Held | null = null;
  private found = -Infinity;

  constructor(
    private readonly vehicle: Vehicle,
    private readonly onHit: (h: TrapHit) => void,
  ) {}

  /** Bodies in the physics world right now. */
  get bodies(): number {
    return this.held?.bodies.filter(Boolean).length ?? 0;
  }

  /**
   * Every frame, before the jeep moves. `time` is the clock everyone shares,
   * `dt` how much of it the world will live through this frame.
   */
  step(time: number, dt: number, castle: { plan: CastlePlan; place: Standing } | null): void {
    const v = this.vehicle;
    const far = castle ? Math.hypot(v.x - castle.place.x, v.z - castle.place.z) : Infinity;
    if (this.held && (!castle || castle.plan !== this.held.plan || far > GONE)) this.release();
    if (!castle) return;
    if (!this.held && far < NEAR) this.hold(castle.plan, castle.place, time);
    const { held } = this;
    if (!held) return;
    const { plan, place } = held;
    const jeep = toLocal(place, plan.mirror, [v.x, v.y, v.z]);
    plan.traps.forEach((trap, i) => {
      held.rest[i] = Math.max(0, held.rest[i]! - dt);
      const state = trapState(trap, time);
      const b = held.bodies[i];
      if (b) this.move(b, held, state, dt, this.under(trap, state, jeep));
      if (held.rest[i] === 0 && Math.hypot(jeep[0] - trap.at[0], jeep[2] - trap.at[2]) < 34) {
        const push = this.meets(trap, state, jeep, time);
        if (push) {
          held.rest[i] = REST;
          this.shove(held, push);
          this.onHit({ kind: trap.kind, at: toWorld(place, plan.mirror, jeep) });
        }
      }
    });
    // The hoard behind the hidden way.
    if (time - this.found > FOUND_AGAIN && jeep[0] > 18 && jeep[0] < 25 && jeep[2] > -25 && jeep[2] < -13 && jeep[1] > FLOOR && jeep[1] < FLOOR + 4) {
      this.found = time;
      v.boost.level = 1;
      this.onHit({ kind: 'treasure', at: toWorld(place, plan.mirror, [22.7, FLOOR + 1.5, -22.6]) });
    }
  }

  private hold(plan: CastlePlan, place: Standing, time: number): void {
    const { rapier } = this.vehicle.physics;
    const held: Held = { plan, place, rest: plan.traps.map(() => 0), bodies: [] };
    held.bodies = plan.traps.map(trap => {
      const box = BOXES[trap.kind];
      if (!box) return null;
      const [at, turn] = this.target(held, trapState(trap, time), box.middle);
      const body = rapier.createRigidBody(
        RAPIER.RigidBodyDesc.kinematicVelocityBased().setTranslation(...at).setRotation({ x: turn[0], y: turn[1], z: turn[2], w: turn[3] }),
      );
      return { body, collider: rapier.createCollider(RAPIER.ColliderDesc.cuboid(...box.half).setFriction(0.6), body), middle: box.middle };
    });
    this.held = held;
  }

  private release(): void {
    for (const b of this.held?.bodies ?? []) if (b) this.vehicle.physics.rapier.removeRigidBody(b.body);
    this.held = null;
  }

  private target({ plan, place }: Held, state: TrapState, middle: V3): [V3, Quat] {
    const { at, turn } = state.parts[0]!;
    const o = rotate(turn, middle);
    return [
      toWorld(place, plan.mirror, [at[0] + o[0], at[1] + o[1], at[2] + o[2]]),
      mul(axisAngle([0, 1, 0], place.yaw), mirrored(turn, plan.mirror)),
    ];
  }

  /** Sends a body to where the clock wants it, at the speed that gets it there by the end of the frame. */
  private move(b: Body, held: Held, state: TrapState, dt: number, letGo: boolean): void {
    if (b.collider.isEnabled() === letGo) b.collider.setEnabled(!letGo);
    const [at, turn] = this.target(held, state, b.middle);
    const p = b.body.translation();
    const gap = Math.hypot(at[0] - p.x, at[1] - p.y, at[2] - p.z);
    // No time passes, or it is far behind (the page was asleep): put it there.
    if (dt < 1e-4 || gap > 3) {
      b.body.setTranslation({ x: at[0], y: at[1], z: at[2] }, false);
      b.body.setRotation({ x: turn[0], y: turn[1], z: turn[2], w: turn[3] }, false);
      b.body.setLinvel({ x: 0, y: 0, z: 0 }, false);
      b.body.setAngvel({ x: 0, y: 0, z: 0 }, false);
      return;
    }
    b.body.setLinvel({ x: (at[0] - p.x) / dt, y: (at[1] - p.y) / dt, z: (at[2] - p.z) / dt }, true);
    const q = b.body.rotation();
    const d = mul(turn, [-q.x, -q.y, -q.z, q.w]);
    const s = (d[3] < 0 ? -2 : 2) / dt;
    b.body.setAngvel({ x: d[0] * s, y: d[1] * s, z: d[2] * s }, true);
  }

  /** Whether the jeep is in the way of something heavy coming down, which then lets it be. */
  private under(trap: Trap, state: TrapState, [x, y, z]: V3): boolean {
    const [ax, ay, az] = state.parts[0]!.at;
    if (trap.kind === 'portcullis') return Math.abs(x - ax) < 4.5 && Math.abs(z - az) < LONG + 0.5 && y + TALL > ay - 0.4 && y < ay + 5;
    if (trap.kind === 'stomper') return Math.abs(x - ax) < STOMPER.half + LONG && Math.abs(z - az) < STOMPER.half + LONG && y + TALL > ay - 0.6 && y < ay + 2.4 && ay > FLOOR + 0.05;
    if (trap.kind === 'drawbridge') return state.strikes && z > az + 3 && z < az + BRIDGE.length + LONG && Math.abs(x) < BRIDGE.half + LONG && y < bridgeTop(state, z);
    return false;
  }

  /** The push (m/s, in the castle's frame) a trap gives a jeep that meets it now. */
  private meets(trap: Trap, state: TrapState, [x, y, z]: V3, time: number): V3 | null {
    const [ax, ay, az] = state.parts[0]!.at;
    const dx = x - ax;
    const dz = z - az;
    const out = (v: number) => (v < 0 ? -1 : 1);
    if (trap.kind === 'drawbridge') return this.under(trap, state, [x, y, z]) && y > 1 ? [0, 1.5, 6] : null;
    if (!state.strikes) return null;
    switch (trap.kind) {
      case 'portcullis':
        return this.under(trap, state, [x, y, z]) ? [0, 1.5, out(dz) * 7] : null;
      case 'spikes':
        return Math.abs(dx) < SPIKES.x + 0.7 && Math.abs(dz) < SPIKES.z + 1.2 && y - FLOOR < 1.5 ? [dx * 0.6, 7.5, dz * 0.9] : null;
      case 'boulder': {
        const d = Math.hypot(dx, dz);
        return d < BALL + 1.25 && Math.abs(y - ay) < BALL + TALL ? [(dx / (d || 1)) * 5, 3.2, 7 + (dz / (d || 1)) * 3] : null;
      }
      case 'hammer': {
        const [hx, hy] = rotate(state.parts[0]!.turn, [0, -HAMMER, 0]);
        const later = rotate(trapState(trap, time + 0.03).parts[0]!.turn, [0, -HAMMER, 0]);
        return Math.abs(dx - hx) < 1.35 + 0.9 && Math.abs(dz) < 0.8 + LONG && Math.abs(y - ay - hy) < 0.8 + TALL ? [out(later[0] - hx) * 9, 3.5, 0] : null;
      }
      case 'stomper':
        return this.under(trap, state, [x, y, z]) || (Math.abs(dx) < STOMPER.half + 1 && Math.abs(dz) < STOMPER.half + LONG && y + TALL > ay && y < ay + 2.4) ? [-out(trap.at[0]) * 7, 2, out(dz) * 3] : null;
      case 'flame':
        // Out of the fire, the way the jeep was going, and faster.
        return Math.abs(x - trap.at[0]) < 3.6 && Math.abs(z - trap.at[2]) < 1.8 && y - FLOOR < 2.6 ? [0, 3, this.goingOut(z - trap.at[2]) * 8] : null;
      case 'lift':
        return null;
    }
  }

  private goingOut(side: number): number {
    const { plan, place } = this.held!;
    const [vx, , vz] = this.vehicle.motion;
    const ahead = toLocal(place, plan.mirror, [place.x + vx, place.level, place.z + vz])[2];
    return Math.abs(ahead) > 1 ? Math.sign(ahead) : side < 0 ? -1 : 1;
  }

  /** Gives the jeep a push by way of its own blast: whatever it did, it now goes that way at least that fast. */
  private shove({ plan, place }: Held, push: V3): void {
    const v = this.vehicle;
    const yaw = axisAngle([0, 1, 0], place.yaw);
    const want = rotate(yaw, [push[0] * plan.mirror, push[1], push[2]]);
    const has = v.motion;
    // Only what is missing, so a jeep already flying off isn't thrown further.
    const flat = Math.hypot(want[0], want[2]);
    const along = flat > 0.1 ? (has[0] * want[0] + has[2] * want[2]) / flat : 0;
    const give = flat > 0.1 ? clamp(flat - along, 0, 28) : 0;
    const up = clamp(want[1] - has[1], 0, 14);
    const total = Math.hypot(give, up);
    if (total < 0.2) return;
    const [dx, dz] = flat > 0.1 ? [want[0] / flat, want[2] / flat] : [0, 0];
    v.blast([v.x - dx, v.y, v.z - dz], 1000, total, up / total);
  }

  dispose(): void {
    this.release();
  }
}

/** How high the bridge's top is over a place, on its way down. */
function bridgeTop(state: TrapState, z: number): number {
  const { at, turn } = state.parts[0]!;
  const nose = rotate(turn, [0, 0, 1]);
  return at[1] + (nose[1] / Math.max(0.2, nose[2])) * (z - at[2]);
}
