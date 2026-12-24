/**
 * The jeep: one Rapier rigid body on Rapier's raycast suspension (the same
 * controller as the game_port jeep). The tyres are ours, so drifting can feel
 * right: each step they cancel some of the sideways slide and turn the nose.
 *
 * Frame: z forward, y up. Heading 0 faces +z and grows to the left, towards +x.
 */
import type { World } from '../scene/terrain';
import { AIR, TurnCounter, airSpin, isTurning, type AirSticks } from '../abilities/air-control';
import { BoostMeter } from '../abilities/boost';
import { Dance } from '../abilities/dance';
import { Dodge } from '../abilities/dodge';
import { Drift } from '../abilities/drift';
import { add, axisAngle, blend, clamp, clamp1, cross, dot, flatten, length, mul, normalize, rotate, type Quat, type V3 } from '../physics/math';
import { LAYERS } from '../physics/layers';
import { GRAVITY, PhysicsWorld, STEP } from '../physics/physics-world';
import { RAPIER } from '../physics/rapier';
import type { DriveInput } from './drive-input';
import { MOUNT_Y, SUSPENSION_BUMP, SUSPENSION_DROOP, SUSPENSION_REST, WHEELBASE, WHEELS, WHEEL_RADIUS, WHEEL_REST_Y } from './shape';

export const MASS = 10;
/** Centre of mass, low so it sits firmly on its wheels. */
const MASS_Y = -0.3;
/** Turning inertia per kilogram: pitch, yaw, roll. */
const INERTIA: V3 = [0.9, 0.9, 0.42];
const STIFFNESS = 24;
/** Extra spring length that holds the jeep's own weight at rest. */
const PRELOAD = GRAVITY / 4 / STIFFNESS;

/** Damping as a spring stretches, and less of it while a dance pump pushes. */
const RELAX = 3;
const RELAX_DANCING = 0.8;

const ENGINE = 9;
const BRAKE = 16;
const MAX_SPEED = 24;
const MAX_REVERSE = 8;
export const MAX_BOOST_SPEED = 40;
const MAX_AIR_SPEED = 55;
const BOOST_GROUND = 17;
/** More than gravity, so the jeep can fly with its nose up. */
export const BOOST_AIR = 22;
const MAX_STEER = 0.55;
/** How firmly the tyres stop a sideways slide (per second). */
const GRIP = 16;
/** How quickly the nose follows the steering (per second): gripping, and in a full slide. */
const TURN_GRIP = 14;
const TURN_SLIDE = 5;
/** With wheels down, the pull towards the slope under them, and its damping. */
const HUG = 55;
const HUG_DAMP = 6;
const JUMP_SPEED = 6;
/** The fastest blasts can throw it upwards (m/s). */
const MAX_BLAST_UP = 19;
/** Lying on its side or roof this long, it flips itself back (s). */
const FLIP_DELAY = 1.3;
const FLIP_KICK = 5.5;

/** After hitting something upright the tyres hold this share as firmly for a moment (s), so it slips off a trunk. */
const LOOSE = 0.2;
const LOOSE_FOR = 0.25;
/** The most such a hit lifts it (m/s) and spins it (rad/s). */
const HIT_LIFT = 1.5;
const HIT_SPIN = 2.5;

const UP: V3 = [0, 1, 0];
const v3 = (v: { x: number; y: number; z: number }): V3 => [v.x, v.y, v.z];
const xyz = (v: V3) => ({ x: v[0], y: v[1], z: v[2] });

/** Where the sticks point. On a phone the pitch stick counts, and the pedals when it is let go. */
const aimOf = (i: DriveInput) => ({
  ahead: Math.abs(i.pitch ?? 0) > 0.3 ? i.pitch! : i.throttle,
  left: clamp1(i.steer + (i.roll ?? 0)),
});

export interface Pose {
  position: V3;
  quaternion: Quat;
}

export class Vehicle {
  x = 0;
  y = 0;
  z = 0;
  quaternion: Quat = [0, 0, 0, 1];
  heading = 0;
  pitch = 0;
  roll = 0;
  /** The body's up against the world's: 1 upright, -1 on its roof. */
  upright = 1;
  /** Speed along the nose (m/s, negative in reverse). */
  speed = 0;
  steerAngle = 0;
  wheelSpin = 0;
  readonly suspension = WHEELS.map(() => SUSPENSION_REST);
  readonly contact = WHEELS.map(() => true);
  odometer = 0;
  boosting = false;
  braking = false;
  /** No wheel on the ground. */
  airborne = false;
  airTime = 0;
  sinceLanding = Infinity;
  /** Sideways pull or slide, for skid marks and tyre sound. */
  lateral = 0;
  /** Times it has flipped itself back over. */
  flips = 0;
  /** Full turns done in the air, about any axis, and how many jumps with turns landed cleanly. */
  barrelRolls = 0;
  perfectRolls = 0;
  /** Off for the autopilot: jumps then level out by themselves. */
  airControl = false;
  readonly boost = new BoostMeter();
  readonly drift = new Drift();
  readonly dance = new Dance();
  readonly dodge = new Dodge();
  readonly physics: PhysicsWorld;
  /** Knows where the jeep may be under the ground. */
  caves: { holds(x: number, y: number, z: number): boolean } | null = null;
  /** In a cave: the ground overhead doesn't hold it. */
  under = false;
  /** Share of the tyres' grip the floor leaves (ice), and share of its weight it feels. */
  footing = 1;
  weight = 1;

  private readonly body: RAPIER.RigidBody;
  /** What touches the ground, and what touches the things on it (see physics/layers.ts). */
  private readonly hull: RAPIER.Collider;
  private readonly bumper: RAPIER.Collider;
  private readonly wheels: RAPIER.DynamicRayCastVehicleController;
  private readonly turns = new TurnCounter();
  private velocity: V3 = [0, 0, 0];
  private before: Pose = { position: [0, 0, 0], quaternion: [0, 0, 0, 1] };
  private after: Pose = this.before;
  private acc = 0;
  /** A shell touches something, and how long since it hit something upright. */
  private touching = false;
  private sinceHit = Infinity;
  private lying = 0;
  private righting = 0;
  private jumpHeld = false;
  private hornHeld = false;
  /** The driver turned the jeep during this jump, so it no longer levels itself. */
  private steered = false;
  private turnsThisJump = 0;
  /** Throttle held since take-off doesn't tip the nose until let go. */
  private latched = false;

  constructor(private readonly world: World) {
    this.physics = new PhysicsWorld(world);
    const r = this.physics.rapier;
    this.body = r.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCanSleep(false).setCcdEnabled(true));
    this.body.setAdditionalMassProperties(
      MASS,
      { x: 0, y: MASS_Y, z: 0 },
      xyz(INERTIA.map(i => i * MASS) as V3),
      { x: 0, y: 0, z: 0, w: 1 },
      true,
    );
    this.hull = r.createCollider(
      RAPIER.ColliderDesc.roundCuboid(0.62, 0.55, 1.3, 0.12).setTranslation(0, 0.2, 0).setDensity(0).setFriction(0.5).setCollisionGroups(LAYERS.hull),
      this.body,
    );
    // As wide as the wheels, so a wheel never ends up inside a wall, with round corners that slip past trunks.
    this.bumper = r.createCollider(
      RAPIER.ColliderDesc.roundCuboid(0.62, 0.35, 1.1, 0.32)
        .setTranslation(0, 0.2, 0)
        .setDensity(0)
        .setFriction(0.15)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitution(0.1)
        .setCollisionGroups(LAYERS.bumper),
      this.body,
    );
    this.wheels = r.createVehicleController(this.body);
    WHEELS.forEach(([wx, wz], i) => {
      this.wheels.addWheel({ x: wx, y: MOUNT_Y, z: wz }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, SUSPENSION_REST + PRELOAD, WHEEL_RADIUS);
      this.wheels.setWheelSuspensionStiffness(i, STIFFNESS);
      this.wheels.setWheelSuspensionCompression(i, 2.4);
      this.wheels.setWheelSuspensionRelaxation(i, RELAX);
      this.wheels.setWheelMaxSuspensionTravel(i, SUSPENSION_BUMP + PRELOAD);
      this.wheels.setWheelMaxSuspensionForce(i, 1e5);
      // Our own tyres do the gripping (see drive()).
      this.wheels.setWheelFrictionSlip(i, 0);
    });
  }

  // ---- placing

  /** Puts the jeep on the road at depth z, facing along it, resting on its springs. */
  placeOnRoad(z: number): void {
    this.placeAt(this.world.roadX(z), z, Math.atan(this.world.roadSlope(z)));
  }

  /** Puts the jeep on the ground at (x, z), standing still. */
  placeAt(x: number, z: number, heading: number): void {
    const e = 1;
    const h = (dx: number, dz: number) => this.world.height(x + dx, z + dz);
    const n = normalize([h(-e, 0) - h(e, 0), 2 * e, h(0, -e) - h(0, e)]);
    const axis = cross(UP, n);
    const tilt = length(axis) > 1e-6 ? axisAngle(normalize(axis), Math.acos(clamp1(n[1]))) : ([0, 0, 0, 1] as Quat);
    const at = add([x, h(0, 0), z], n, WHEEL_RADIUS - WHEEL_REST_Y);
    this.setPose({ position: at, quaternion: mul(tilt, axisAngle(UP, heading)) });
  }

  /** Moves the jeep without touching anything else, and stops it. */
  setPose(p: Pose): void {
    const [x, y, z, w] = p.quaternion;
    this.body.setTranslation(xyz(p.position), true);
    this.body.setRotation({ x, y, z, w }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.physics.focus(p.position[0], p.position[2]);
    this.velocity = [0, 0, 0];
    this.speed = this.airTime = this.lying = this.righting = 0;
    this.airborne = this.touching = false;
    this.sinceHit = Infinity;
    this.dance.stop();
    this.dodge.reset();
    this.before = this.after = p;
    this.show(0);
  }

  /** Lifts the jeep by h metres, turned by `roll` about its nose (for tests). */
  lift(h: number, roll = 0): void {
    const v = this.velocity;
    this.setPose({
      position: add(this.after.position, UP, h),
      quaternion: mul(this.after.quaternion, axisAngle([0, 0, 1], roll)),
    });
    this.body.setLinvel(xyz(v), true);
  }

  // ---- reading

  get forwardX(): number {
    return Math.sin(this.heading);
  }

  get forwardZ(): number {
    return Math.cos(this.heading);
  }

  get verticalSpeed(): number {
    return this.velocity[1];
  }

  /** How fast it spins, about any axis (rad/s). */
  get spin(): number {
    return length(v3(this.body.angvel()));
  }

  /** What of it bumps into balls and other jeeps. */
  get shells(): readonly RAPIER.Collider[] {
    return [this.bumper];
  }

  /** Its speed over the world (m/s). */
  get motion(): V3 {
    return this.velocity;
  }
  /** How it turns (rad/s, in the world's axes). */
  get spinning(): V3 {
    return v3(this.body.angvel());
  }

  /**
   * A blast at `from` throws it: away from there, and up by the share `lift`.
   * Returns the speed it was given; 0 when it is out of reach.
   */
  blast(from: V3, reach: number, push: number, lift: number): number {
    const at = v3(this.body.translation());
    const out: V3 = [at[0] - from[0], 0, at[2] - from[2]];
    const far = length(out);
    const share = clamp((reach - far) / (reach - 1), 0, 1) * clamp(1.5 - Math.abs(at[1] - from[1]) / reach, 0, 1);
    if (share === 0) return 0;
    const flat = far > 0.05 ? normalize(out) : ([0, 0, 0] as V3);
    const v = add(add(v3(this.body.linvel()), UP, push * share * lift), flat, push * share * Math.sqrt(1 - lift * lift));
    // Several at once add up, but never into orbit.
    v[1] = Math.min(v[1], MAX_BLAST_UP);
    this.body.setLinvel(xyz(v), true);
    // It tips away from the fire.
    this.body.setAngvel(xyz(add(v3(this.body.angvel()), cross(UP, flat), 1.6 * share)), true);
    return push * share;
  }

  /** Changes its speed (m/s) and its spin (rad/s) at once: the tornado's wind. */
  shove(by: V3, spin?: V3): void {
    this.body.setLinvel(xyz(add(v3(this.body.linvel()), by)), true);
    if (spin) this.body.setAngvel(xyz(add(v3(this.body.angvel()), spin)), true);
  }

  /** World x, z of a point in the jeep's frame, on the ground plane. */
  toWorld(across: number, forward: number): [number, number] {
    const s = this.forwardX;
    const c = this.forwardZ;
    return [this.x + forward * s + across * c, this.z + forward * c - across * s];
  }

  /** Which way the jeep travels, for the camera: its path in the air or a slide, else its nose. */
  get travelHeading(): number {
    const [vx, , vz] = this.velocity;
    if (Math.hypot(vx, vz) < 4 || (!this.airborne && this.speed < 0)) return this.heading;
    const path = Math.atan2(vx, vz);
    if (this.airborne) return path;
    let d = path - this.heading;
    d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
    return this.heading + d * 0.6 * this.drift.amount;
  }

  // ---- moving

  /** Advances by dt seconds in fixed steps, then shows the pose in between the last two. */
  update(dt: number, input: DriveInput): void {
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= STEP) {
      this.before = this.after;
      this.step(input);
      this.acc -= STEP;
    }
    this.show(this.acc / STEP);
  }

  private step(input: DriveInput): void {
    const dt = STEP;
    const t = v3(this.body.translation());
    this.physics.focus(t[0], t[2]);
    const under = this.caves?.holds(t[0], t[1], t[2]) ?? false;
    if (under !== this.under) {
      this.under = under;
      this.hull.setCollisionGroups(under ? LAYERS.hullUnder : LAYERS.hull);
    }
    if (this.body.gravityScale() !== this.weight) this.body.setGravityScale(this.weight, true);
    if (input.horn && !this.hornHeld) this.dance.hop();
    this.hornHeld = !!input.horn;
    this.dance.step(dt, input.dance);
    this.dance.lift.forEach((l, i) => {
      this.wheels.setWheelSuspensionRestLength(i, SUSPENSION_REST + PRELOAD + l);
      this.wheels.setWheelSuspensionRelaxation(i, this.dance.pushing(i) ? RELAX_DANCING : RELAX);
    });
    this.wheels.updateVehicle(dt, undefined, this.under ? LAYERS.wheelsUnder : LAYERS.wheels);
    let down = 0;
    for (let i = 0; i < WHEELS.length; i++) {
      this.contact[i] = this.wheels.wheelIsInContact(i);
      if (this.contact[i]) down++;
      const longest = SUSPENSION_REST + SUSPENSION_DROOP + Math.max(0, this.dance.lift[i]!);
      this.suspension[i] = this.contact[i]
        ? clamp(this.wheels.wheelSuspensionLength(i) ?? SUSPENSION_REST, 0.02, longest)
        : longest;
    }
    const wasUp = this.airborne;
    this.airborne = down === 0;
    this.sinceLanding += dt;
    const { rotation } = this.pose();
    const [side, up, nose] = [rotate(rotation, [1, 0, 0]), rotate(rotation, UP), rotate(rotation, [0, 0, 1])];

    if (!this.airborne) {
      if (wasUp) this.land(up[1]);
      this.latched = input.throttle > 0.3;
    } else this.airTime += dt;
    this.dodge.step(dt, down >= 3);

    const spinning = this.airborne && this.spin > AIR.spinning;
    // On the ground boost needs the wheels rolling forward; in the air it only needs the button.
    this.boosting = this.boost.step(dt, !!input.boost && (this.airborne || input.throttle >= 0), this.airborne, spinning);
    this.drift.step(dt, !!input.drift);

    const { touching } = this;
    if (down > 0) this.drive(input, up, down, dt);
    else this.fly(input, side, up, nose, touching, dt);
    this.jump(input, up, nose, down > 0 || touching);
    this.selfRight(up, down, touching, input.throttle, dt);

    const before = { lift: this.body.linvel().y, spin: this.spin };
    this.physics.step();
    this.feel(before);
    this.velocity = v3(this.body.linvel());
    this.keepInWorld();
    this.after = { position: v3(this.body.translation()), quaternion: this.pose().rotation };
    this.speed = dot(this.velocity, rotate(this.after.quaternion, [0, 0, 1]));
    this.odometer += Math.hypot(this.velocity[0], this.velocity[2]) * dt;
    this.wheelSpin += ((this.airborne && this.boosting ? MAX_BOOST_SPEED : this.speed) * dt) / WHEEL_RADIUS;
  }

  /** On the wheels: engine, brakes, steering, grip and drift. */
  private drive(input: DriveInput, up: V3, down: number, dt: number): void {
    const hold = down / 4;
    const n = this.groundNormal(up);
    const nose = normalize(flatten(rotate(this.pose().rotation, [0, 0, 1]), n));
    const side = cross(n, nose);
    let v = v3(this.body.linvel());
    const along = dot(v, nose);
    const across = dot(v, side);
    const throttle = clamp1(input.throttle);

    const wantsBrake = !!input.brake || (throttle < 0 && along > 0.5) || (throttle > 0 && along < -0.5);
    this.braking = wantsBrake && Math.abs(along) > 4;
    let a = 0;
    if (wantsBrake) a = -Math.sign(along) * Math.min(BRAKE * (0.25 + 0.75 * this.footing), Math.abs(along) / dt);
    else if (this.boosting) a = BOOST_GROUND;
    else if (throttle !== 0) a = throttle * ENGINE * (0.55 + 0.45 * this.footing);
    else if (Math.abs(along) < 2.5 && n[1] > 0.9) {
      // Left alone at a crawl, it stays put instead of rolling down the hill.
      a = -along / Math.max(dt, 0.25) + GRAVITY * nose[1];
    }
    a -= 0.12 * along;
    // Over the top speed it eases down rather than snapping.
    const top = this.boosting ? MAX_BOOST_SPEED : MAX_SPEED;
    if (along > top) a = Math.min(a, -4);
    else if (along + a * dt > top) a = (top - along) / dt;
    if (along + a * dt < -MAX_REVERSE) a = Math.max(a, 4);
    v = add(v, nose, a * hold * dt);

    // The tyres cancel the sideways slide; in a drift they let most of it through.
    const loose = this.sinceHit < LOOSE_FOR ? LOOSE : 1;
    const cut = across * (1 - Math.exp(-GRIP * this.drift.grip * loose * hold * this.footing * dt));
    v = add(v, side, -cut);
    this.body.setLinvel(xyz(v), true);

    // Steering: less lock at speed, more in a slide. The tyres set how fast the nose turns.
    const lock = MAX_STEER / (1 + Math.abs(along) / 11);
    this.steerAngle += (clamp1(input.steer) * lock - this.steerAngle) * Math.min(1, dt * 8);
    // In a slide the nose keeps turning with the whole speed, not just the part along it.
    const pace = along + (Math.sign(along || 1) * Math.hypot(along, across) - along) * this.drift.amount;
    const turn = ((pace * Math.tan(this.steerAngle)) / WHEELBASE) * this.drift.steer;
    this.lateral = Math.max(Math.abs(turn * along) * (1 - this.drift.amount), Math.abs(across) * 3);
    let w = v3(this.body.angvel());
    const yaw = dot(w, n);
    const follow = TURN_GRIP + (TURN_SLIDE - TURN_GRIP) * this.drift.amount;
    const yawNext = yaw + (turn - yaw) * Math.min(1, follow * loose * hold * dt);
    // Hold the body to the slope, so steep banks are climbed and not flipped over.
    // Dancing, it is held to the lean of its springs instead.
    const [ahead, left] = this.dance.lean;
    const pull = cross(up, normalize(add(add(n, nose, ahead), side, left)));
    const tip = flatten(w, n);
    w = add(add(tip, pull, HUG * hold * dt), tip, -HUG_DAMP * hold * dt);
    // Lean out of the turn a little.
    w = add(w, nose, clamp(turn * along, -14, 14) * 0.5 * hold * dt);
    this.body.setAngvel(xyz(add(w, n, yawNext)), true);
  }

  /** In the air: the sticks turn it, and boost pushes along the nose. */
  private fly(input: DriveInput, side: V3, up: V3, nose: V3, touching: boolean, dt: number): void {
    this.lateral = 0;
    this.braking = false;
    if (this.latched && input.throttle < 0.3) this.latched = false;
    if (touching || this.righting > 0) return;
    const steer = clamp1(input.steer);
    const rolling = !!(input.drift || input.combo);
    const sticks: AirSticks = this.airControl
      ? {
          pitch: this.dodge.locked ? 0 : clamp1(input.pitch ?? (this.latched ? 0 : input.throttle)),
          yaw: rolling ? 0 : steer,
          // Rolling left drops the left (+x) side: a negative turn about the nose.
          roll: -clamp1((input.roll ?? 0) + (rolling ? steer : 0)),
        }
      : { pitch: 0, yaw: 0, roll: 0 };
    if (isTurning(sticks)) this.steered = true;
    let w = v3(this.body.angvel());
    const own: V3 = [dot(w, side), dot(w, up), dot(w, nose)];
    const spin = this.dodge.flipping ? this.dodge.turn(own, aimOf(input).ahead, dt) : airSpin(own, sticks, dt);
    w = add(add(add([0, 0, 0], side, spin[0]), up, spin[1]), nose, spin[2]);
    // A plain jump, with no steering, comes down on its wheels.
    if (!this.steered && !this.dodge.flipping) {
      // A flip is caught as it comes round, so it lands on its wheels too.
      const [pull, hold] = this.dodge.locked ? (up[1] > -0.2 ? [45, 12] : [0, 0]) : [7, 1.5];
      w = add(add(w, cross(up, UP), pull * dt), w, -hold * dt);
    }
    this.body.setAngvel(xyz(w), true);
    const done = this.turns.step(spin, dt);
    this.barrelRolls += done;
    this.turnsThisJump += done;

    const v0 = v3(this.body.linvel());
    const climb = this.dodge.float(v0[1], dt);
    if (climb !== v0[1]) this.body.setLinvel({ x: v0[0], y: climb, z: v0[2] }, true);

    if (this.boosting) {
      const before = v3(this.body.linvel());
      let v = add(before, nose, BOOST_AIR * dt);
      const s = length(v);
      // Thrown faster than that, boost steers but adds nothing.
      const most = Math.max(MAX_AIR_SPEED, length(before));
      if (s > most) v = v.map(c => (c * most) / s) as V3;
      this.body.setLinvel(xyz(v), true);
    }
  }

  private land(upright: number): void {
    if (this.turnsThisJump > 0 && upright > 0.9) this.perfectRolls++;
    if (this.airTime > 0.25) this.sinceLanding = 0;
    this.airTime = 0;
    this.turnsThisJump = 0;
    this.steered = false;
    this.turns.reset();
  }

  private jump(input: DriveInput, up: V3, nose: V3, canPush: boolean): void {
    const pressed = !!input.jump && !this.jumpHeld;
    this.jumpHeld = !!input.jump;
    if (!pressed) return;
    if (!canPush) return this.jumpAgain(input, up, nose);
    if (up[1] < 0.4) return this.flip(up);
    this.dodge.jumped();
    this.body.setLinvel(xyz(add(v3(this.body.linvel()), up, JUMP_SPEED)), true);
  }

  /** In the air: a second hop, or a flip the way the sticks point. */
  private jumpAgain(input: DriveInput, up: V3, nose: V3): void {
    if (!this.dodge.ready || this.righting > 0) return;
    const flat = normalize(Math.abs(nose[1]) < 0.95 ? [nose[0], 0, nose[2]] : [this.forwardX, 0, this.forwardZ]);
    const left = cross(UP, flat);
    const before = v3(this.body.linvel());
    const kick = this.dodge.use(aimOf(input), dot(before, flat));
    let v = add(add(add(before, up, kick.up), flat, kick.ahead), left, kick.left);
    // It never goes past what boost can reach.
    const top = Math.max(MAX_BOOST_SPEED, length(before));
    if (length(v) > top) v = v.map(c => (c * top) / length(v)) as V3;
    this.body.setLinvel(xyz(v), true);
    // Whatever is held now belongs to the flip.
    this.latched = true;
    this.steered = false;
  }

  /** Stuck on its side or roof, or hung up on a fence: after a moment it hops and turns itself over. */
  private selfRight(up: V3, wheelsDown: number, touching: boolean, throttle: number, dt: number): void {
    const hungUp = wheelsDown < 3 && throttle !== 0 && length(this.velocity) < 1;
    // Rocking to and fro lifts it off for a step or two, so that only counts down.
    if (touching && (up[1] < 0.4 || !wheelsDown || hungUp)) this.lying += dt;
    else this.lying = Math.max(0, this.lying - (wheelsDown > 2 && up[1] > 0.4 ? FLIP_DELAY : dt));
    if (this.lying > FLIP_DELAY) this.flip(up, throttle < 0 ? -1 : 1);
    if (this.righting <= 0) return;
    this.righting -= dt;
    let axis = cross(up, UP);
    // Flat on its roof there is no short way round, so roll about the nose.
    if (up[1] < 0 && length(axis) < 0.3) axis = rotate(this.pose().rotation, [0, 0, 1]);
    const w = v3(this.body.angvel());
    this.body.setAngvel(xyz(add(add(w, axis, 45 * dt), w, -6 * dt)), true);
    if (up[1] > 0.95) this.righting = 0;
  }

  private flip(up: V3, way = 1): void {
    const v = v3(this.body.linvel());
    // Upright but hung up on something: hop forward off it, or it would land there again.
    const off = up[1] < 0.4 ? 0 : 3 * way;
    this.body.setLinvel({ x: v[0] * 0.3 + Math.sin(this.heading) * off, y: Math.max(v[1], 0) + FLIP_KICK, z: v[2] * 0.3 + Math.cos(this.heading) * off }, true);
    this.lying = 0;
    this.righting = 1.4;
    if (up[1] < 0.4) this.flips++;
  }

  /** Never lost: under the ground or with broken numbers, it goes back on top. */
  private keepInWorld(): void {
    const p = v3(this.body.translation());
    if (!Number.isFinite(p[0] + p[1] + p[2])) this.placeOnRoad(Number.isFinite(this.z) ? this.z : 0);
    else if (!this.under && p[1] < this.world.height(p[0], p[2]) - 1.5) this.placeAt(p[0], p[2], this.heading);
  }

  /** What the shells touched in the last step. A trunk or a rock stops the jeep, but never throws it into the air. */
  private feel(before: { lift: number; spin: number }): void {
    const { rapier } = this.physics;
    this.touching = false;
    let hit = false;
    for (const shell of [this.hull, this.bumper])
      rapier.contactPairsWith(shell, other => {
        rapier.contactPair(shell, other, m => {
          if (m.numContacts() === 0) return;
          this.touching = true;
          if (shell === this.bumper && Math.abs(m.normal().y) < 0.8) hit = true;
        });
      });
    this.sinceHit = hit ? 0 : this.sinceHit + STEP;
    if (!hit) return;
    const v = v3(this.body.linvel());
    const lift = Math.max(before.lift, HIT_LIFT);
    if (v[1] > lift) this.body.setLinvel({ x: v[0], y: lift, z: v[2] }, true);
    const w = v3(this.body.angvel());
    const spin = Math.max(before.spin, HIT_SPIN);
    if (length(w) > spin) this.body.setAngvel(xyz(w.map(c => (c * spin) / length(w)) as V3), true);
  }

  private groundNormal(fallback: V3): V3 {
    let n: V3 = [0, 0, 0];
    for (let i = 0; i < WHEELS.length; i++) {
      const c = this.contact[i] ? this.wheels.wheelContactNormal(i) : null;
      if (c) n = add(n, v3(c));
    }
    return length(n) > 0.1 ? normalize(n) : fallback;
  }

  private pose(): { rotation: Quat } {
    const q = this.body.rotation();
    return { rotation: [q.x, q.y, q.z, q.w] };
  }

  /** The pose everything else reads: `t` of the way between the last two steps. */
  private show(t: number): void {
    const { before: a, after: b } = this;
    [this.x, this.y, this.z] = a.position.map((v, i) => v + (b.position[i]! - v) * t) as V3;
    this.quaternion = blend(a.quaternion, b.quaternion, t);
    const nose = rotate(this.quaternion, [0, 0, 1]);
    const side = rotate(this.quaternion, [1, 0, 0]);
    const up = rotate(this.quaternion, UP);
    if (Math.abs(nose[1]) < 0.995) this.heading = Math.atan2(nose[0], nose[2]);
    this.pitch = Math.asin(clamp1(nose[1]));
    this.roll = -Math.atan2(side[1], up[1]);
    this.upright = up[1];
  }

  dispose(): void {
    this.physics.rapier.removeVehicleController(this.wheels);
    this.physics.dispose();
  }
}
