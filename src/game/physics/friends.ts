/**
 * Friends' jeeps as things to bump into. Where a friend is comes over the
 * line a moment late, so each one is a body as heavy as a jeep that is pulled
 * along to where it should be: it can shove and be shoved, and then finds its
 * way back. Both players feel the same knock, each on their own screen.
 */
import { LAYERS } from './layers';
import type { Quat, V3 } from './math';
import { RAPIER } from './rapier';
import type { PhysicsWorld } from './physics-world';

/** What is known of a friend now. */
export interface Followed {
  x: number;
  y: number;
  z: number;
  quaternion: Quat;
}

/** How hard it is pulled along: towards the right speed, and back to the right place (1/s). */
const HOLD = 13;
const BACK = 9;
/** Moved this far at once is a jump to another place (m). */
const JUMP = 9;
/** Not solid until this far off, so nobody appears inside another or gets shot off the starting line. */
const CLEAR = 4.3;
const FASTEST = 62;
/** Seconds it is drawn where it was shoved to. */
const SHOVED = 0.8;

interface Ghost {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  goal: V3;
  turn: Quat;
  velocity: V3;
  solid: boolean;
  shoved: number;
  /** How fast it and the jeep moved apart or together before the last step. */
  apart: number;
}

export interface Bump {
  x: number;
  y: number;
  z: number;
  /** How fast they came together (m/s). */
  speed: number;
}

export class FriendBodies {
  private readonly ghosts = new Map<string, Ghost>();
  private readonly stop: () => void;
  private cool = 0;
  private last: V3 = [0, 0, 0];
  private wasTouching = false;
  /** Called when the jeep and a friend's come together. */
  onBump: (b: Bump) => void = () => {};

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly jeep: { readonly motion: V3; readonly x: number; readonly y: number; readonly z: number; readonly shells: readonly RAPIER.Collider[] },
    private readonly mass: number,
  ) {
    this.stop = physics.eachStep(dt => this.step(dt));
  }

  /** Every frame: where each friend is shown now. */
  follow(friends: ReadonlyMap<string, Followed>, dt: number): void {
    for (const code of [...this.ghosts.keys()]) if (!friends.has(code)) this.remove(code);
    const { x, y, z } = this.jeep;
    const jumped = Math.hypot(x - this.last[0], z - this.last[2]) > JUMP;
    this.last = [x, y, z];
    this.cool -= dt;
    for (const [code, f] of friends) {
      const goal: V3 = [f.x, f.y, f.z];
      const g = this.ghosts.get(code) ?? this.make(code, goal, f.quaternion);
      const step: V3 = [goal[0] - g.goal[0], goal[1] - g.goal[1], goal[2] - g.goal[2]];
      const moved = Math.hypot(...step);
      g.turn = f.quaternion;
      g.goal = goal;
      if (moved > JUMP) this.put(g);
      else if (dt > 0) {
        // Its speed eased over a few frames: poses come in steps.
        const k = 1 - Math.exp(-dt * 18);
        const most = Math.min(1, FASTEST / Math.max(1e-6, moved / dt));
        g.velocity = g.velocity.map((v, i) => v + ((step[i]! / dt) * most - v) * k) as V3;
      }
      if (jumped) g.solid = false;
      const far = Math.hypot(goal[0] - x, goal[1] - y, goal[2] - z);
      if (!g.solid && far > CLEAR) g.solid = true;
      if (g.collider.isEnabled() !== g.solid) g.collider.setEnabled(g.solid);
      g.shoved = Math.max(0, g.shoved - dt / SHOVED);
    }
  }

  /** How far a friend's jeep is shoved from where the line says it is, to draw it there. */
  offset(code: string): V3 | null {
    const g = this.ghosts.get(code);
    if (!g || g.shoved === 0) return null;
    const at = g.body.translation();
    return [(at.x - g.goal[0]) * g.shoved, (at.y - g.goal[1]) * g.shoved, (at.z - g.goal[2]) * g.shoved];
  }

  private make(code: string, at: V3, q: Quat): Ghost {
    const r = this.physics.rapier;
    const body = r.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setGravityScale(0).setCanSleep(false).setCcdEnabled(true));
    const collider = r.createCollider(
      RAPIER.ColliderDesc.roundCuboid(0.62, 0.35, 1.1, 0.32)
        .setTranslation(0, 0.2, 0)
        .setMass(this.mass)
        .setFriction(0.1)
        .setRestitution(0.15)
        .setCollisionGroups(LAYERS.friend),
      body,
    );
    collider.setEnabled(false);
    const g: Ghost = { body, collider, goal: at, turn: q, velocity: [0, 0, 0], solid: false, shoved: 0, apart: 0 };
    this.put(g);
    this.ghosts.set(code, g);
    return g;
  }

  private put(g: Ghost): void {
    const [x, y, z] = g.goal;
    g.body.setTranslation({ x, y, z }, true);
    g.body.setRotation({ x: g.turn[0], y: g.turn[1], z: g.turn[2], w: g.turn[3] }, true);
    g.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    g.velocity = [0, 0, 0];
    g.solid = false;
  }

  private step(dt: number): void {
    const hold = 1 - Math.exp(-HOLD * dt);
    let touching = false;
    for (const g of this.ghosts.values()) {
      const at = g.body.translation();
      const v = g.body.linvel();
      const m = this.jeep.motion;
      const speed = g.apart;
      g.apart = Math.hypot(m[0] - v.x, m[1] - v.y, m[2] - v.z);
      const pull = (goal: number, now: number, own: number, is: number) => is + (own + (goal - now) * BACK - is) * hold;
      g.body.setLinvel({ x: pull(g.goal[0], at.x, g.velocity[0], v.x), y: pull(g.goal[1], at.y, g.velocity[1], v.y), z: pull(g.goal[2], at.z, g.velocity[2], v.z) }, true);
      // Turned the short way to how it should sit.
      const q = g.body.rotation();
      const [a, b, c, d] = g.turn;
      const w = d * q.w + a * q.x + b * q.y + c * q.z;
      const s = w < 0 ? -2 * 14 : 2 * 14;
      g.body.setAngvel({
        x: s * (-d * q.x + a * q.w - b * q.z + c * q.y),
        y: s * (-d * q.y + a * q.z + b * q.w - c * q.x),
        z: s * (-d * q.z - a * q.y + b * q.x + c * q.w),
      }, true);
      if (!g.solid || !this.jeep.shells.some(s => this.physics.touching(s, g.collider))) continue;
      touching = true;
      g.shoved = 1;
      if (this.cool > 0 || this.wasTouching) continue;
      if (speed < 2) continue;
      this.cool = 0.25;
      this.onBump({ x: (at.x + this.jeep.x) / 2, y: (at.y + this.jeep.y) / 2, z: (at.z + this.jeep.z) / 2, speed });
    }
    this.wasTouching = touching;
  }

  private remove(code: string): void {
    const g = this.ghosts.get(code);
    if (g) this.physics.rapier.removeRigidBody(g.body);
    this.ghosts.delete(code);
  }

  dispose(): void {
    this.stop();
    for (const code of [...this.ghosts.keys()]) this.remove(code);
  }
}
