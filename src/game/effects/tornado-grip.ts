/**
 * What the tornado does to the jeep: it drags it in, carries it round and up
 * the funnel, and throws it far away. Nothing breaks. The ride round before
 * the throw is after Too Close (MIT-0, src/car/drive.ts, liftSeconds).
 *
 * It comes down on the road, a long way on or a long way back, so a throw is
 * bad luck or good luck but never leaves anyone stuck in a lake.
 */
import { GRAVITY, type PhysicsWorld } from '../physics/physics-world';
import type { V3 } from '../physics/math';
import { leanShare, windAt, type Moment } from '../world/tornado';

/** Seconds it carries the jeep, and how long it then leaves it alone. */
const RIDE = 2.6;
const MERCY = 9;
/** Boosting this long breaks out of it. */
const BREAK_OUT = 0.9;
const CLIMB = 11;
const ROUND = 23;
const CORE = 11;
/** How far it throws (m), and how fast upwards. */
const THROW = [70, 105] as const;
const KICK = 13;

export interface Flyer {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly airborne: boolean;
  readonly boosting: boolean;
  readonly forwardX: number;
  readonly forwardZ: number;
  readonly motion: V3;
  /** Changes its speed and its spin. */
  shove(by: V3, spin?: V3): void;
}
export interface GripLand {
  height(x: number, z: number): number;
  roadX(z: number): number;
}
export type GripEvent = 'taken' | 'thrown' | 'escaped';

export class TornadoGrip {
  /** Off while the autopilot drives, and before a race starts. */
  on = true;
  /** 0..1: how hard it pulls right now. */
  near = 0;
  held = false;
  private ride = 0;
  private fight = 0;
  private mercy = 0;
  private moment: Moment | null = null;
  private readonly stop: () => void;

  constructor(
    physics: Pick<PhysicsWorld, 'eachStep'>,
    private readonly jeep: Flyer,
    private readonly land: GripLand,
    private readonly tell: (e: GripEvent) => void = () => {},
    private readonly random: () => number = Math.random,
  ) {
    this.stop = physics.eachStep(dt => this.step(dt));
  }

  /** Every frame, before the jeep moves: where the tornado is now. */
  follow(m: Moment | null): void {
    this.moment = m;
  }

  private step(dt: number): void {
    const { jeep, moment: m } = this;
    this.mercy = Math.max(0, this.mercy - dt);
    this.near = 0;
    if (!m || !this.on || m.strength < 0.3) {
      this.held = false;
      return;
    }
    const up = jeep.y - this.land.height(jeep.x, jeep.z);
    if (this.held) return this.carry(m, up, dt);
    if (this.mercy > 0) return;
    const wind = windAt(m, jeep.x, jeep.z, { up, airborne: jeep.airborne, boosting: jeep.boosting });
    this.near = wind.near;
    if (wind.taken) {
      this.held = true;
      this.ride = this.fight = 0;
      this.tell('taken');
    } else if (wind.near > 0) {
      // In the sky it tips the jeep over, too.
      const tip = jeep.airborne ? wind.near * 2.2 * dt : 0;
      jeep.shove([wind.ax * dt, wind.ay * dt, wind.az * dt], [tip * jeep.forwardX, -wind.near * dt, tip * jeep.forwardZ]);
    }
  }

  private carry(m: Moment, up: number, dt: number): void {
    const { jeep } = this;
    this.near = 1;
    this.ride += dt;
    if (jeep.boosting) this.fight += dt;
    const share = leanShare(up);
    const ox = jeep.x - (m.x + m.leanX * share);
    const oz = jeep.z - (m.z + m.leanZ * share);
    const far = Math.hypot(ox, oz) || 1;
    const [rx, rz] = [ox / far, oz / far];
    // Round the way the funnel turns, in to its core, and up.
    const goal: V3 = [m.vx + rz * ROUND + rx * (CORE - far) * 2.4, CLIMB, m.vz - rx * ROUND + rz * (CORE - far) * 2.4];
    const v = jeep.motion;
    const k = Math.min(1, dt * 7);
    jeep.shove([(goal[0] - v[0]) * k, (goal[1] - v[1]) * k + GRAVITY * dt, (goal[2] - v[2]) * k], [rx * 3.2 * dt, -2.4 * dt, rz * 3.2 * dt]);
    if (this.fight > BREAK_OUT) return this.release([jeep.forwardX * 24, 9, jeep.forwardZ * 24], 'escaped');
    if (this.ride > RIDE) this.release(this.throwTo(m, v, up), 'thrown');
  }

  /** The speed that lands it on the road, on the side it is already flying to. */
  private throwTo(m: Moment, v: V3, up: number): V3 {
    const { jeep } = this;
    const side = v[2] < 0 ? -1 : 1;
    // Further when it follows behind, so it is not over the jeep again as it lands.
    const reach = THROW[0] + (THROW[1] - THROW[0]) * this.random() + (m.vz * side > 0 ? 30 : 0);
    const z = jeep.z + side * reach;
    const x = this.land.roadX(z);
    const drop = jeep.y - this.land.height(x, z);
    const seconds = (KICK + Math.sqrt(Math.max(0, KICK * KICK + 2 * GRAVITY * Math.max(drop, up * 0.2)))) / GRAVITY;
    return [(x - jeep.x) / seconds, KICK, (z - jeep.z) / seconds];
  }

  private release(to: V3, how: GripEvent): void {
    const v = this.jeep.motion;
    this.jeep.shove([to[0] - v[0], to[1] - v[1], to[2] - v[2]], [0, 1.5, 0]);
    this.held = false;
    this.mercy = MERCY;
    this.tell(how);
  }

  dispose(): void {
    this.stop();
  }
}
