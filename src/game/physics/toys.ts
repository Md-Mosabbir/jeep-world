/**
 * Balls and pins, as Rapier bodies while the jeep is near. Balls roll on the
 * land itself rather than on the ground tiles, which only reach a little way
 * from the jeep, so a good kick can send one over the hills.
 */
import { LAYERS } from './layers';
import type { Quat, V3 } from './math';
import { GRAVITY, type PhysicsWorld } from './physics-world';
import { RAPIER } from './rapier';

export interface BallSpec {
  radius: number;
  mass: number;
  /** Bounce on the ground, and drag through the air. */
  bounce: number;
  drag: number;
}
export interface BallLand {
  height(x: number, z: number): number;
  waterLevel(x: number, z: number): number;
}

/** Position, velocity and spin, nine numbers: what friends tell each other of a ball. */
export type BallState = readonly number[];

const MAX_SPEED = 55;
const MAX_SPIN = 14;

export class Ball {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  /** Seconds since it last moved. */
  still = 0;

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly land: BallLand,
    readonly spec: BallSpec,
    at: V3,
  ) {
    const r = physics.rapier;
    this.body = r.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...at).setGravityScale(0).setCanSleep(false).setCcdEnabled(true));
    this.collider = r.createCollider(
      RAPIER.ColliderDesc.ball(spec.radius).setMass(spec.mass).setFriction(0.35).setRestitution(0.6).setCollisionGroups(LAYERS.ball),
      this.body,
    );
  }

  get at(): V3 {
    const t = this.body.translation();
    return [t.x, t.y, t.z];
  }

  get turn(): Quat {
    const q = this.body.rotation();
    return [q.x, q.y, q.z, q.w];
  }

  get state(): BallState {
    const v = this.body.linvel();
    const w = this.body.angvel();
    return [...this.at, v.x, v.y, v.z, w.x, w.y, w.z];
  }

  set state([x, y, z, vx, vy, vz, wx, wy, wz]: BallState) {
    this.body.setTranslation({ x: x!, y: y!, z: z! }, true);
    this.body.setLinvel({ x: vx!, y: vy!, z: vz! }, true);
    this.body.setAngvel({ x: wx!, y: wy!, z: wz! }, true);
    this.still = 0;
  }

  /** One physics step: falling, floating, and the ground under it. */
  step(dt: number): void {
    const { radius, bounce, drag } = this.spec;
    const p = this.body.translation();
    const now = this.body.linvel();
    let v: V3 = [now.x, now.y, now.z];
    const slow = Math.hypot(...v) < 0.08;
    this.still = slow ? this.still + dt : 0;
    if (this.still > 0.5) {
      this.body.setLinvel({ x: 0, y: 0, z: 0 }, false);
      this.body.setAngvel({ x: 0, y: 0, z: 0 }, false);
      return;
    }
    v[1] -= GRAVITY * dt;
    // Air holds back a fast ball more.
    v = v.map(c => c * (1 - drag * dt)) as V3;
    const water = this.land.waterLevel(p.x, p.z);
    const under = water - (p.y - radius);
    if (under > 0) {
      const share = Math.min(1, under / radius);
      v[1] += GRAVITY * 2.2 * share * dt;
      v = v.map((c, i) => c * (1 - (i === 1 ? 2.5 : 0.9) * share * dt)) as V3;
    }
    const e = 0.6;
    const h = this.land.height(p.x, p.z);
    if (p.y - radius < h + 0.6) {
      const n0: V3 = [this.land.height(p.x - e, p.z) - this.land.height(p.x + e, p.z), 2 * e, this.land.height(p.x, p.z - e) - this.land.height(p.x, p.z + e)];
      const len = Math.hypot(...n0);
      const n = n0.map(c => c / len) as V3;
      const gap = (p.y - h) * n[1] - radius;
      if (gap <= 0) {
        const into = v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
        if (into < 0) {
          const back = -into * (1 + (into < -1.2 ? bounce : 0));
          v = v.map((c, i) => c + n[i]! * back) as V3;
        }
        this.body.setTranslation({ x: p.x - n[0] * gap, y: p.y - n[1] * gap, z: p.z - n[2] * gap }, true);
        // It rolls: spin and speed settle on each other, with a little lost to the grass.
        const rolled = 1 - (0.32 + (Math.hypot(...v) < 0.7 ? 1.6 : 0)) * dt;
        v = v.map(c => c * rolled) as V3;
        const w = this.body.angvel();
        const want: V3 = [(n[1] * v[2] - n[2] * v[1]) / radius, (n[2] * v[0] - n[0] * v[2]) / radius, (n[0] * v[1] - n[1] * v[0]) / radius];
        const k = Math.min(1, 9 * dt);
        this.body.setAngvel({ x: w.x + (want[0] - w.x) * k, y: w.y * (1 - k * 0.2) + want[1] * k * 0.2, z: w.z + (want[2] - w.z) * k }, true);
      }
    }
    const s = Math.hypot(...v);
    if (s > MAX_SPEED) v = v.map(c => (c * MAX_SPEED) / s) as V3;
    const w = this.body.angvel();
    const spin = Math.hypot(w.x, w.y, w.z);
    if (spin > MAX_SPIN) this.body.setAngvel({ x: (w.x * MAX_SPIN) / spin, y: (w.y * MAX_SPIN) / spin, z: (w.z * MAX_SPIN) / spin }, true);
    this.body.setLinvel({ x: v[0], y: v[1], z: v[2] }, true);
  }

  dispose(): void {
    this.physics.rapier.removeRigidBody(this.body);
  }
}

/**
 * The extra a car gives a ball besides the plain bump, as in Rocket League:
 * straight through the ball's middle, flattened a little, and less along the
 * nose so that corners of the car can aim. (Shape and shares after RocketSim, MIT.)
 */
export function kick(car: { at: V3; velocity: V3; nose: V3 }, ball: { at: V3; velocity: V3 }): V3 {
  let hit: V3 = [ball.at[0] - car.at[0], (ball.at[1] - car.at[1]) * 0.35, ball.at[2] - car.at[2]];
  const unit = (v: V3): V3 => {
    const l = Math.hypot(...v) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  hit = unit(hit);
  const along = (hit[0] * car.nose[0] + hit[1] * car.nose[1] + hit[2] * car.nose[2]) * 0.35;
  hit = unit([hit[0] - car.nose[0] * along, hit[1] - car.nose[1] * along, hit[2] - car.nose[2] * along]);
  const speed = Math.min(46, Math.hypot(car.velocity[0] - ball.velocity[0], car.velocity[1] - ball.velocity[1], car.velocity[2] - ball.velocity[2]));
  const share = speed < 5 ? 0.65 : speed < 23 ? 0.65 - ((speed - 5) / 18) * 0.1 : 0.55 - ((speed - 23) / 23) * 0.25;
  return [hit[0] * speed * share, hit[1] * speed * share, hit[2] * speed * share];
}

/** A bowling pin: narrow at the neck, heavy at the foot, so it wobbles before it goes. */
export class Pin {
  readonly body: RAPIER.RigidBody;

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly foot: V3,
    height: number,
    radius: number,
    mass: number,
  ) {
    const r = physics.rapier;
    this.body = r.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(foot[0], foot[1] + 0.01, foot[2]).setLinearDamping(0.15).setAngularDamping(0.6).setCcdEnabled(true).setSleeping(true),
    );
    const part = (desc: RAPIER.ColliderDesc, y: number, share: number) =>
      r.createCollider(desc.setTranslation(0, y, 0).setMass(mass * share).setFriction(0.5).setRestitution(0.35).setCollisionGroups(LAYERS.pin), this.body);
    part(RAPIER.ColliderDesc.cylinder(height * 0.3, radius), height * 0.3, 0.8);
    part(RAPIER.ColliderDesc.capsule(height * 0.12, radius * 0.55), height * 0.78, 0.2);
  }

  /** Its foot, and how it is turned. */
  get pose(): { at: V3; turn: Quat } {
    const t = this.body.translation();
    const q = this.body.rotation();
    return { at: [t.x, t.y, t.z], turn: [q.x, q.y, q.z, q.w] };
  }

  get down(): boolean {
    const { at, turn: [x, , z] } = this.pose;
    return 1 - 2 * (x * x + z * z) < 0.6 || at[1] < this.foot[1] - 0.5;
  }

  dispose(): void {
    this.physics.rapier.removeRigidBody(this.body);
  }
}
