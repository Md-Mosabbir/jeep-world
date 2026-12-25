/**
 * The catapult pads at work: a jeep that stands on one winds it up. The plate
 * sinks, the lamps go on one after the other and the arc shows in the air;
 * then it throws. Drive off in time and nothing happens. The way through the
 * air is the driver's, with boost and rolls; close to the ground the air
 * catches the jeep, so it lands running.
 */
import { Color, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial, Quaternion, Vector3, type Group, type Node, type Texture } from 'three/webgpu';
import { attribute } from 'three/tsl';
import type { V3 } from '../physics/math';
import { GRAVITY, type PhysicsWorld } from '../physics/physics-world';
import { RAPIER } from '../physics/rapier';
import { defaultMaterial, type ShadingContext } from '../scene/foliage';
import { lookAtMesh, type PoolView } from '../scene/instance-pool';
import { linear } from '../scene/palette';
import { skinned } from '../scene/skins';
import { PADS, PAD_SIZES, type Catapults as Places, type Pad, type PadSize } from '../world/catapults';
import { LAMPS, PAD_COLOURS, UNDER, arcMark, landRing, mastOf, padBase, padLamp, padPlate } from './catapult-shapes';

/** Pads are shown this near (m), solid this near, and looked for again each time the jeep has gone STEP. */
const SEEN = 420;
const SOLID = 60;
const STEP = 25;
const MOST = 10;
/** Marks along the arc, and how much of it they show. */
const MARKS = 26;
const SHOWS = 0.94;
/** It runs down this much faster than it winds up. */
const DOWN = 2.2;
/** Seconds the plate takes to go back after a throw, and until it winds up again. */
const REST = 1.6;
/** Close to the ground (m) it slows to this, down and along (m/s). */
const CUSHION = 24;
const SOFT = 15;
const RUN = 32;

export interface PadLand {
  height(x: number, z: number): number;
  catapults: Pick<Places, 'near'>;
}
export interface PadJeep {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly airborne: boolean;
  readonly motion: V3;
  shove(by: V3, spin?: V3): void;
  readonly spinning: V3;
}

interface Live {
  pad: Pad;
  /** 0..1: how far wound up. */
  load: number;
  /** Seconds since it threw. */
  since: number;
  /** Steps are taken many times a frame; whether the jeep stands on it is asked in each. */
  plate: RAPIER.RigidBody | null;
  ramp: RAPIER.Collider[];
}

export interface Launch {
  size: PadSize;
  own: boolean;
  x: number;
  y: number;
  z: number;
}

const _m = new Matrix4();
const _q = new Quaternion();
const _p = new Vector3();
const _s = new Vector3();
const _c = new Color();
const UP = new Vector3(0, 1, 0);
const AHEAD = new Vector3(0, 0, 1);
const key = (p: Pad) => `${p.x},${p.z}`;

/** Whether something at (x, y, z) stands on it. */
export function standsOn(pad: Pad, x: number, y: number, z: number): boolean {
  const { plate, tall } = PADS[pad.size];
  const up = y - pad.y;
  return Math.hypot(x - pad.x, z - pad.z) < plate * 0.92 && up > 0 && up < tall + 1.5;
}

export class CatapultField {
  readonly meshes: readonly Mesh[];
  /** 0..1: how far the pad under the jeep is wound up. */
  load = 0;
  /** Throws so far, and how loud the last one is here (0..1). */
  throws = 0;
  throwLevel = 0;
  /** Off before a race starts, and while the autopilot drives. */
  on = true;
  private live: Live[] = [];
  private flying = false;
  private x = Number.NaN;
  private z = Number.NaN;
  private readonly base: Record<PadSize, InstancedMesh>;
  private readonly plate: Record<PadSize, InstancedMesh>;
  private readonly lamps: InstancedMesh;
  private readonly marks: InstancedMesh;
  private readonly ring: Mesh;
  private readonly stop: () => void;

  constructor(
    private readonly land: PadLand,
    private readonly physics: Pick<PhysicsWorld, 'eachStep' | 'rapier'>,
    private readonly jeep: PadJeep,
    group: Group,
    shading: ShadingContext,
    perlin: Texture,
    shadows: boolean,
    private readonly onThrow: (l: Launch) => void,
  ) {
    const painted = defaultMaterial(shading, {
      colorNode: skinned(attribute('color', 'vec3') as unknown as Node<'vec3'>, attribute('look', 'vec3') as unknown as Node<'vec3'>, perlin),
      glowNode: attribute('glow', 'float') as unknown as Node<'float'>,
    });
    const light = () => {
      const m = new MeshBasicNodeMaterial();
      m.fog = false;
      return m;
    };
    const many = (shape: (s: PadSize) => InstancedMesh['geometry']) =>
      Object.fromEntries(PAD_SIZES.map(s => [s, new InstancedMesh(shape(s), painted, MOST)])) as unknown as Record<PadSize, InstancedMesh>;
    this.base = many(padBase);
    this.plate = many(padPlate);
    this.lamps = new InstancedMesh(padLamp(), light(), MOST * LAMPS);
    this.marks = new InstancedMesh(arcMark(), light(), MARKS);
    this.lamps.setColorAt(0, _c.set(1, 1, 1));
    this.marks.setColorAt(0, _c);
    const ring = light();
    this.ring = new Mesh(landRing(), ring);
    const solid = [...Object.values(this.base), ...Object.values(this.plate)];
    for (const m of solid) {
      m.castShadow = shadows;
      m.receiveShadow = true;
    }
    this.meshes = [...solid, this.lamps, this.marks, this.ring];
    for (const m of this.meshes) {
      m.frustumCulled = false;
      m.visible = false;
      m.layers.set(1);
      group.add(m);
    }
    this.stop = physics.eachStep(dt => this.fly(dt));
  }

  /** Every frame, before the jeep moves. `friends` wind them up too, for the eye. */
  step(dt: number, friends: Iterable<{ x: number; y: number; z: number }>): void {
    const { jeep } = this;
    if (!(Math.hypot(jeep.x - this.x, jeep.z - this.z) < STEP)) this.gather();
    const others = [...friends];
    this.load = 0;
    for (const l of this.live) {
      const spec = PADS[l.pad.size];
      l.since += dt;
      this.wake(l);
      const mine = this.on && standsOn(l.pad, jeep.x, jeep.y, jeep.z);
      const theirs = others.some(o => standsOn(l.pad, o.x, o.y, o.z));
      if (l.since < REST) l.load = Math.max(0, 1 - l.since * 3);
      else l.load = Math.min(1, Math.max(0, l.load + (mine || theirs ? dt : -dt * DOWN) / spec.load));
      if (mine && l.since >= REST) this.load = l.load;
      if (l.load >= 1 && l.since >= REST) this.release(l, mine);
      this.sink(l, dt);
    }
    this.draw();
  }

  private gather(): void {
    const { x, z } = this.jeep;
    this.x = x;
    this.z = z;
    const near = this.land.catapults.near(x, z, SEEN).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).slice(0, MOST);
    const old = new Map(this.live.map(l => [key(l.pad), l]));
    this.live = near.map(pad => {
      const l = old.get(key(pad));
      old.delete(key(pad));
      return l ?? { pad, load: 0, since: REST, plate: null, ramp: [] };
    });
    for (const l of old.values()) this.rest(l);
  }

  /** Solid only close to the jeep. */
  private wake(l: Live): void {
    const far = Math.hypot(l.pad.x - this.jeep.x, l.pad.z - this.jeep.z);
    if (l.plate && far > SOLID * 1.4) this.rest(l);
    if (l.plate || far > SOLID) return;
    const { rapier } = this.physics;
    const { plate, foot, tall } = PADS[l.pad.size];
    const { x, y, z, heading } = l.pad;
    // The ramp: a ring of wide steps would jolt, so one smooth cone with a hole for the plate.
    const points: number[] = [];
    const index: number[] = [];
    const n = 32;
    const deep = foot * UNDER;
    const slope = (foot - plate - 0.5) / tall;
    for (let i = 0; i < n; i++) {
      const [s, c] = [Math.sin((i / n) * Math.PI * 2), Math.cos((i / n) * Math.PI * 2)];
      for (const [r, h] of [[plate - 0.05, tall], [plate + 0.5, tall], [foot + deep * slope, -deep]] as const) points.push(x + s * r, y + h, z + c * r);
      const [a, b] = [i * 3, ((i + 1) % n) * 3];
      index.push(a, a + 1, b + 1, a, b + 1, b, a + 1, a + 2, b + 2, a + 1, b + 2, b + 1);
    }
    l.ramp.push(rapier.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(points), new Uint32Array(index)).setFriction(0.6)));
    const mast = mastOf(l.pad.size);
    for (const s of [-1, 1]) {
      const [mx, mz] = [s * mast.side, -Math.sin(mast.lean) * mast.tall * 0.4];
      const [hs, hc] = [Math.sin(heading), Math.cos(heading)];
      l.ramp.push(rapier.createCollider(RAPIER.ColliderDesc.cylinder(mast.tall / 2, 0.2).setTranslation(x + mx * hc + mz * hs, y + mast.tall / 2, z - mx * hs + mz * hc).setFriction(0.1)));
    }
    l.plate = rapier.createRigidBody(RAPIER.RigidBodyDesc.kinematicVelocityBased().setTranslation(x, y + this.top(l) - 0.3, z));
    rapier.createCollider(RAPIER.ColliderDesc.cylinder(0.3, plate).setFriction(0.8), l.plate);
  }

  private rest(l: Live): void {
    for (const c of l.ramp) this.physics.rapier.removeCollider(c, false);
    if (l.plate) this.physics.rapier.removeRigidBody(l.plate);
    l.ramp = [];
    l.plate = null;
  }

  /** The plate's height over the ground: it goes down fast at first, then strains. */
  private top({ pad, load }: Live): number {
    const { tall, sinks } = PADS[pad.size];
    return tall - sinks * (1 - (1 - load) ** 2);
  }

  private sink(l: Live, dt: number): void {
    if (!l.plate) return;
    const y = l.pad.y + this.top(l) - 0.3;
    const gap = y - l.plate.translation().y;
    // Coming up it stays under the jeep that it has just thrown.
    l.plate.setLinvel({ x: 0, y: dt > 1e-4 ? Math.max(-3, Math.min(2, gap / dt)) : 0, z: 0 }, true);
  }

  private release(l: Live, own: boolean): void {
    const { pad } = l;
    l.since = 0;
    const { jeep } = this;
    if (own) {
      const [vx, vy, vz] = jeep.motion;
      const [wx, wy, wz] = jeep.spinning;
      jeep.shove([pad.speed[0] - vx, pad.speed[1] - vy, pad.speed[2] - vz], [-wx, -wy, -wz]);
      this.flying = true;
      this.load = 0;
    }
    this.throws++;
    this.throwLevel = 1 / (1 + (Math.hypot(jeep.x - pad.x, jeep.z - pad.z) / 45) ** 2);
    this.onThrow({ size: pad.size, own, x: pad.x, y: pad.y + PADS[pad.size].tall, z: pad.z });
  }

  /** In the air after a throw: near the ground it is caught. */
  private fly(dt: number): void {
    if (!this.flying) return;
    const { jeep } = this;
    const [vx, vy, vz] = jeep.motion;
    const up = jeep.y - this.land.height(jeep.x, jeep.z);
    if (vy < 0 && !jeep.airborne) {
      this.flying = false;
      return;
    }
    if (vy > 0 || up > CUSHION) return;
    const slow = Math.hypot(vx, vz) > RUN ? -dt * 1.8 : 0;
    jeep.shove([vx * slow, vy < -SOFT ? Math.min(1, dt * 9) * (-SOFT - vy) : 0, vz * slow]);
  }

  /** Every frame, after the camera moved: leaves out what is behind it. */
  look(view: PoolView): void {
    for (const size of PAD_SIZES) for (const m of [this.base[size], this.plate[size]]) lookAtMesh(m, view, 1);
    lookAtMesh(this.lamps, view, 1);
  }

  private draw(): void {
    const n: Record<PadSize, number> = { small: 0, medium: 0, large: 0 };
    let lamp = 0;
    let shown: Live | null = null;
    for (const l of this.live) {
      const { pad } = l;
      const { plate, tall } = PADS[pad.size];
      const i = n[pad.size]++;
      _q.setFromAxisAngle(UP, pad.heading);
      this.base[pad.size].setMatrixAt(i, _m.compose(_p.set(pad.x, pad.y, pad.z), _q, _s.setScalar(1)));
      // Just thrown, the plate shoots up out of its pit and settles.
      const kick = l.since < REST ? 0.9 * Math.exp(-l.since * 4) * Math.cos(l.since * 13) : 0;
      this.plate[pad.size].setMatrixAt(i, _m.compose(_p.set(pad.x, pad.y + this.top(l) + Math.max(-0.12, kick), pad.z), _q, _s));
      const [r, g, b] = linear(PAD_COLOURS[pad.size]);
      const size = 0.75 + plate * 0.14;
      for (let k = 0; k < LAMPS; k++) {
        // From the back round both sides to the front.
        const from = Math.abs(k - (LAMPS - 1) / 2) / ((LAMPS - 1) / 2);
        const lit = l.since < 0.35 || (1 - from) * 0.9 < l.load - 0.04;
        const a = pad.heading + Math.PI + ((k + 0.5) / LAMPS - 0.5) * Math.PI * 1.86;
        this.lamps.setMatrixAt(lamp, _m.compose(_p.set(pad.x + Math.sin(a) * (plate + 0.75), pad.y + tall - 0.1, pad.z + Math.cos(a) * (plate + 0.75)), _q, _s.setScalar(size)));
        const glow = lit ? 2.6 : 0.16;
        this.lamps.setColorAt(lamp++, _c.setRGB(r * glow + (lit ? 0.35 : 0.02), g * glow + (lit ? 0.35 : 0.02), b * glow + (lit ? 0.35 : 0.03)));
        _s.setScalar(1);
      }
      if (l.load > 0.02 && l.since >= REST && standsOn(pad, this.jeep.x, this.jeep.y, this.jeep.z)) shown = l;
    }
    for (const size of PAD_SIZES)
      for (const m of [this.base[size], this.plate[size]]) {
        // Two at least: three makes new shaders going from one to more.
        for (let i = n[size]; i < 2; i++) m.setMatrixAt(i, _m.makeScale(0, 0, 0));
        m.count = Math.max(2, n[size]);
        m.visible = n[size] > 0;
        m.instanceMatrix.needsUpdate = true;
      }
    this.lamps.count = Math.max(2, lamp);
    this.lamps.visible = lamp > 0;
    this.lamps.instanceMatrix.needsUpdate = true;
    if (this.lamps.instanceColor) this.lamps.instanceColor.needsUpdate = true;
    this.drawArc(shown);
  }

  /** The way it will throw, drawn out into the sky as it winds up. */
  private drawArc(l: Live | null): void {
    this.marks.visible = this.ring.visible = !!l;
    if (!l) return;
    const { pad, load } = l;
    const { tall, plate } = PADS[pad.size];
    const [vx, vy, vz] = pad.speed;
    const [r, g, b] = linear(PAD_COLOURS[pad.size]);
    for (let i = 0; i < MARKS; i++) {
      const share = (i + 1) / MARKS;
      const t = pad.seconds * SHOWS * share;
      const out = Math.min(1, Math.max(0, (load * 1.25 - share) * 6));
      _p.set(pad.x + vx * t, pad.y + tall + vy * t - (GRAVITY / 2) * t * t, pad.z + vz * t);
      _q.setFromUnitVectors(AHEAD, _s.set(vx, vy - GRAVITY * t, vz).normalize());
      // Bigger further off, so the far end is read too.
      this.marks.setMatrixAt(i, _m.compose(_p, _q, _s.setScalar(out * (0.6 + plate * 0.1) * (1 + t * 0.85) + 1e-4)));
      const glow = 1.5 + 1.2 * Math.max(0, Math.sin((load * 3 - share) * 9));
      this.marks.setColorAt(i, _c.setRGB(r * glow + 0.2, g * glow + 0.2, b * glow + 0.2));
    }
    this.marks.instanceMatrix.needsUpdate = true;
    if (this.marks.instanceColor) this.marks.instanceColor.needsUpdate = true;
    this.ring.position.set(pad.lands[0], pad.lands[1] + 1.2, pad.lands[2]);
    this.ring.scale.setScalar((6 + plate * 2.4) * (1.5 - 0.5 * load));
    ((this.ring.material as MeshBasicNodeMaterial).color as Color).setRGB(r * 2.2, g * 2.2, b * 2.2);
  }

  dispose(): void {
    this.stop();
    for (const l of this.live) this.rest(l);
    for (const m of this.meshes) {
      m.removeFromParent();
      m.geometry.dispose();
      (m.material as { dispose(): void }).dispose();
      if (m instanceof InstancedMesh) m.dispose();
    }
  }
}
