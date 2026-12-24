/**
 * What the tornado does to the jeep: it drags it in, and past a line round it
 * neither brakes nor boost help. It carries it round and up to the top of the
 * funnel and throws it hundreds of metres. Nothing breaks. The ride round before
 * the throw is after Too Close (MIT-0, src/car/drive.ts, liftSeconds).
 *
 * It comes down on the road (or, far from it, a good way nearer to it), a long way on or a long way back, so a throw is
 * bad luck or good luck but never leaves anyone stuck in a lake.
 */
import { GRAVITY, type PhysicsWorld } from '../physics/physics-world';
import type { V3 } from '../physics/math';
import { HEIGHT, leanShare, radiusAt, windAt, type Moment } from '../world/tornado';

/** Seconds it carries the jeep at the most, and how long it then leaves it alone. */
const RIDE = 7;
const MERCY = 11;
/** Up the funnel (m/s), and round it: from the first speed to the last, but never so quick that you can't look. */
const CLIMB = 9.5;
const ROUND = [24, 46] as const;
const WHIRL = 2.7;
/** It lets go this far up the funnel. */
const TOP = HEIGHT * 0.88;
/** How far it throws (m), and how fast upwards. */
const THROW = [260, 390] as const;
/** How far to the side a throw can go (m). */
const ASIDE = 220;
const KICK = 25;
/** The fastest it hits the ground (m/s). */
const SOFT = 16;
/** From this low the air catches it (m), and slows it to this (m/s). It hangs there this much longer (s). */
const CUSHION = 22;
const RUN = 30;
const HANGS = 0.8;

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
  /** The water over a place, if any: nobody is thrown into a lake. */
  water?(x: number, z: number): { depth: number } | null;
}
export type GripEvent = 'taken' | 'thrown';

export class TornadoGrip {
  /** Off while the autopilot drives, and before a race starts. */
  on = true;
  /** 0..1: how hard it pulls right now. */
  near = 0;
  held = false;
  /** Thrown, and not down yet. */
  flung = false;
  /** The way it tumbles then. */
  private tumble: readonly [number, number] = [1, 0];
  private ride = 0;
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
    if (this.flung) this.fall(dt);
    this.mercy = Math.max(0, this.mercy - dt);
    this.near = 0;
    if (this.flung && (!jeep.airborne || this.mercy === 0)) this.flung = false;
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
      this.ride = 0;
      this.tell('taken');
    } else if (wind.doom > 0) this.drag(m, wind.doom, dt);
    else if (wind.near > 0) {
      // In the sky it tips the jeep over, too.
      const tip = jeep.airborne ? wind.near * 2.2 * dt : 0;
      jeep.shove([wind.ax * dt, wind.ay * dt, wind.az * dt], [tip * jeep.forwardX, -wind.near * dt, tip * jeep.forwardZ]);
    }
  }

  /** Thrown: it tumbles through the sky, and near the ground the air catches it, so it lands running. */
  private fall(dt: number): void {
    const { jeep, tumble } = this;
    const up = jeep.y - this.land.height(jeep.x, jeep.z);
    const [vx, down, vz] = jeep.motion;
    const low = down < 0 && up < CUSHION;
    const cushion = low && down < -SOFT ? Math.min(1, dt * 9) * (-SOFT - down) : 0;
    const slow = low && Math.hypot(vx, vz) > RUN ? -dt * 1.6 : 0;
    const roll = up > 30 ? 9 * dt : 0;
    jeep.shove([vx * slow, cushion, vz * slow], [tumble[0] * roll, 0, tumble[1] * roll]);
  }

  /** Over the line: whatever the driver does, it slides, lifts off and goes in. */
  private drag(m: Moment, doom: number, dt: number): void {
    const { jeep } = this;
    const [ox, oz] = [jeep.x - m.x, jeep.z - m.z];
    const far = Math.hypot(ox, oz) || 1;
    const [rx, rz] = [ox / far, oz / far];
    const [inwards, round] = [13 + 20 * doom, 10 + 16 * doom];
    const v = jeep.motion;
    const k = Math.min(1, dt * (5 + 9 * doom));
    // Off its wheels, so the tyres have nothing to hold on to.
    const lift = (2.5 + 6 * doom - v[1]) * k + GRAVITY * dt;
    jeep.shove(
      [(m.vx - rx * inwards + rz * round - v[0]) * k, lift, (m.vz - rz * inwards - rx * round - v[2]) * k],
      [(rx * 2 + jeep.forwardX) * doom * 3 * dt, -3 * dt, (rz * 2 + jeep.forwardZ) * doom * 3 * dt],
    );
  }

  private carry(m: Moment, up: number, dt: number): void {
    const { jeep } = this;
    this.near = 1;
    this.ride += dt;
    const share = leanShare(up);
    const ox = jeep.x - (m.x + m.leanX * share);
    const oz = jeep.z - (m.z + m.leanZ * share);
    const far = Math.hypot(ox, oz) || 1;
    const [rx, rz] = [ox / far, oz / far];
    // Round the way the funnel turns, just outside it, up and ever faster.
    const round = Math.min(ROUND[0] + (ROUND[1] - ROUND[0]) * Math.min(1, up / TOP), WHIRL * Math.max(far, 9));
    const out = Math.max(-24, Math.min(24, (radiusAt(up) + 3.5 - far) * 3));
    const goal: V3 = [m.vx + rz * round + rx * out, CLIMB, m.vz - rx * round + rz * out];
    const v = jeep.motion;
    const k = Math.min(1, dt * 11);
    jeep.shove([(goal[0] - v[0]) * k, (goal[1] - v[1]) * k + GRAVITY * dt, (goal[2] - v[2]) * k], [(rx * 7 + jeep.forwardX * 5) * dt, -6 * dt, (rz * 7 + jeep.forwardZ * 5) * dt]);
    if (up > TOP || this.ride > RIDE) this.release(this.throwTo(v, up));
  }

  /** The speed that lands it on the road, on the side it is already flying to. */
  private throwTo(v: V3, up: number): V3 {
    const { jeep } = this;
    const side = v[2] < 0 ? -1 : 1;
    const reach = THROW[0] + (THROW[1] - THROW[0]) * this.random();
    const z = jeep.z + side * reach;
    const road = this.land.roadX(z);
    let x = jeep.x + Math.max(-ASIDE, Math.min(ASIDE, road - jeep.x));
    for (let n = 0; n < 20 && x !== road && (this.land.water?.(x, z)?.depth ?? 0) > 0; n++) x += Math.max(-25, Math.min(25, road - x));
    const drop = jeep.y - this.land.height(x, z);
    const seconds = (KICK + Math.sqrt(Math.max(0, KICK * KICK + 2 * GRAVITY * Math.max(drop, up * 0.2)))) / GRAVITY + HANGS;
    return [(x - jeep.x) / seconds, KICK, (z - jeep.z) / seconds];
  }

  private release(to: V3): void {
    const v = this.jeep.motion;
    const a = this.random() * Math.PI * 2;
    this.tumble = [Math.cos(a), Math.sin(a)];
    this.jeep.shove([to[0] - v[0], to[1] - v[1], to[2] - v[2]], [this.tumble[0] * 5, 2.5, this.tumble[1] * 5]);
    this.held = false;
    this.flung = true;
    this.mercy = MERCY;
    this.tell('thrown');
  }

  dispose(): void {
    this.stop();
  }
}
