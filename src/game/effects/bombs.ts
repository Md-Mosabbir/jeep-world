/**
 * Crates of TNT and their friends: a jeep that touches one or lands on it
 * lights it. A crate is knocked flying first, sets off its neighbours, and
 * throws the jeep. None of them is a rigid body: a waiting one is only a place
 * to compare with the jeep's, so hundreds cost next to nothing.
 */
import { InstancedMesh, Matrix4, Quaternion, Euler, Vector3, type Group, type Node } from 'three/webgpu';
import { attribute } from 'three/tsl';
import { defaultMaterial, type ShadingContext } from '../scene/foliage';
import { lookAtMesh, type PoolView } from '../scene/instance-pool';
import { BOMBS, BOMB_KINDS, bombKey, bombsNear, type Bomb, type BombCells, type BombKind, type BombLand } from '../world/bombs';
import type { Explosions } from './explosions';

/** Bombs are found this far round the jeep, again each time it has gone STEP metres. */
const REACH = 130;
const STEP = 20;
/** Seconds until a spent one stands again, and how far the jeep must be. */
const RETURNS = 45;
const AWAY = 60;
/** The jeep from its middle: across, along, down and up (m). */
const JEEP = { across: 0.85, along: 1.6, down: 0.85, up: 0.8 };
const MOST = 72;

/** A jeep that can set one off. */
export interface Toucher {
  x: number;
  y: number;
  z: number;
  heading: number;
  velocity: readonly [number, number, number];
}
export interface Blast {
  kind: BombKind;
  x: number;
  y: number;
  z: number;
}

interface Live {
  bomb: Bomb;
  key: string;
  at: [number, number, number];
  ground: number;
  /** Seconds to the blast once lit. */
  fuse: number | null;
  velocity: [number, number, number];
  spin: number;
}
/** A shell on its way up, to burst into stars. */
interface Shell {
  x: number;
  y: number;
  z: number;
  in: number;
}

const STARS = [[0xff5d8f, 0xffb3c8], [0xffd166, 0xfff2b0], [0x6ee7b7, 0xc8ffe8], [0x8ab8ff, 0xe0ecff], [0xc792ea, 0xf3d9ff]];
const SPLINTERS: Record<BombKind, readonly number[]> = {
  tnt: [0xd8352a, 0x8e1f1f, 0xfbf0d8],
  barrel: [0xe8622a, 0x2a2024, 0xffc32e],
  mine: [0x2a2024, 0xffc32e],
  fireworks: [0x2f6fb0, 0xff5d8f, 0xffd166],
};

const _m = new Matrix4();
const _q = new Quaternion();
const _e = new Euler();
const _p = new Vector3();
const _s = new Vector3();

export class Bombs {
  readonly meshes: Record<BombKind, InstancedMesh>;
  private live: Live[] = [];
  private readonly spent = new Map<string, number>();
  private shells: Shell[] = [];
  private readonly cells: BombCells = new Map();
  private clock = 0;
  private x = Number.NaN;
  private z = Number.NaN;
  private dirty = true;

  constructor(
    private readonly land: BombLand & { height(x: number, z: number): number },
    group: Group,
    shading: ShadingContext,
    shadows: boolean,
    geometry: (kind: BombKind) => InstancedMesh['geometry'],
    private readonly explosions: Pick<Explosions, 'fire' | 'sparks'>,
    private readonly onBlast: (b: Blast) => void,
  ) {
    const material = defaultMaterial(shading, {
      colorNode: attribute('color', 'vec3') as unknown as Node<'vec3'>,
      glowNode: attribute('glow', 'float') as unknown as Node<'float'>,
      lightBounce: false,
    });
    this.meshes = Object.fromEntries(
      BOMB_KINDS.map(kind => {
        const m = new InstancedMesh(geometry(kind), material, MOST);
        m.count = 2;
        m.frustumCulled = false;
        m.castShadow = shadows;
        m.receiveShadow = true;
        m.layers.set(1);
        group.add(m);
        return [kind, m];
      }),
    ) as unknown as Record<BombKind, InstancedMesh>;
  }

  /** How many stand around the jeep. */
  get count(): number {
    return this.live.length;
  }

  /** Every frame, with the world's own time. */
  step(dt: number, jeep: Toucher, friends: Iterable<Toucher>): void {
    this.clock += dt;
    if (!(Math.hypot(jeep.x - this.x, jeep.z - this.z) < STEP)) this.gather(jeep.x, jeep.z);
    const all = [jeep, ...friends];
    for (const b of this.live) {
      if (b.fuse === null) for (const j of all) if (touches(j, b, dt)) this.light(b, j);
    }
    // Those lit before: moving, then going off. A blast may light more, for the next frames.
    for (const b of [...this.live]) if (b.fuse !== null) this.burn(b, dt);
    for (const s of this.shells) {
      s.in -= dt;
      if (s.in > 0) continue;
      this.explosions.sparks(s.x, s.y, s.z, 46, {
        colours: STARS[Math.floor(Math.random() * STARS.length)]!, speed: 17, up: 0, life: 1.7, size: 0.32, gravity: 3.5, drag: 1.7, glow: 3,
      });
    }
    this.shells = this.shells.filter(s => s.in > 0);
    if (this.dirty) this.draw();
  }

  private gather(x: number, z: number): void {
    this.x = x;
    this.z = z;
    for (const [key, when] of this.spent) if (this.clock - when > RETURNS * 4) this.spent.delete(key);
    const lit = this.live.filter(b => b.fuse !== null);
    const known = new Map(this.live.map(b => [b.key, b]));
    this.live = lit;
    for (const bomb of bombsNear(this.land, x, z, REACH, this.cells)) {
      const key = bombKey(bomb);
      const old = known.get(key);
      if (old) {
        if (old.fuse === null) this.live.push(old);
        continue;
      }
      const gone = this.spent.get(key);
      if (gone !== undefined && (this.clock - gone < RETURNS || Math.hypot(bomb.x - x, bomb.z - z) < AWAY)) continue;
      this.spent.delete(key);
      const ground = bomb.y ?? this.land.height(bomb.x, bomb.z);
      this.live.push({ bomb, key, at: [bomb.x, ground + bomb.up, bomb.z], ground, fuse: null, velocity: [0, 0, 0], spin: 0 });
    }
    this.dirty = true;
  }

  private light(b: Live, by: Toucher): void {
    const spec = BOMBS[b.bomb.kind];
    if (b.fuse !== null) return;
    b.fuse = spec.fuse;
    if (!spec.loose) return;
    const [vx, vy, vz] = by.velocity;
    const dx = b.at[0] - by.x;
    const dz = b.at[2] - by.z;
    const d = Math.hypot(dx, dz) || 1;
    const hit = Math.hypot(vx, vz);
    b.velocity = [vx * 0.75 + (dx / d) * 2.5, 2.5 + hit * 0.18 + Math.max(0, -vy) * 0.1, vz * 0.75 + (dz / d) * 2.5];
    b.spin = 3 + hit * 0.3;
  }

  private burn(b: Live, dt: number): void {
    const { at, velocity: v } = b;
    b.fuse! -= dt;
    if (v[0] || v[1] || v[2]) {
      v[1] -= 9.8 * dt;
      for (let i = 0; i < 3; i++) at[i]! += v[i]! * dt;
      b.ground = b.bomb.y ?? this.land.height(at[0], at[2]);
      if (at[1] < b.ground) {
        at[1] = b.ground;
        v[1] = Math.abs(v[1]) * 0.35;
        v[0] *= 0.7;
        v[2] *= 0.7;
      }
      this.dirty = true;
    }
    if (b.fuse! <= 0) this.explode(b);
  }

  private explode(b: Live): void {
    const { kind } = b.bomb;
    const spec = BOMBS[kind];
    const [x, y, z] = b.at;
    this.live = this.live.filter(o => o !== b);
    this.spent.set(b.key, this.clock);
    this.dirty = true;
    this.explosions.fire(x, y + spec.height / 2, z, b.ground, spec.fire);
    this.explosions.sparks(x, y + 0.5, z, 16, { colours: SPLINTERS[kind], speed: 13, up: 0.45, life: 1.4, size: 0.24, gravity: 14, drag: 0.7, glow: 1 });
    if (kind === 'fireworks')
      for (let k = 0; k < 5; k++)
        this.shells.push({ x: x + (Math.random() - 0.5) * 16, y: y + 11 + Math.random() * 9, z: z + (Math.random() - 0.5) * 16, in: 0.35 + k * 0.28 });
    // One sets off the next, a moment later.
    for (const o of this.live) {
      const d = Math.hypot(o.at[0] - x, o.at[1] - y, o.at[2] - z);
      if (d > spec.reach) continue;
      const wait = 0.06 + d * 0.035;
      if (o.fuse === null && BOMBS[o.bomb.kind].loose) {
        const k = (4 * (1 - d / spec.reach)) / (d || 1);
        o.velocity = [(o.at[0] - x) * k, 3, (o.at[2] - z) * k];
        o.spin = 5;
      }
      o.fuse = Math.min(o.fuse ?? Infinity, wait);
    }
    this.onBlast({ kind, x, y, z });
  }

  /** Every frame, after the camera moved: leaves out what is behind it. */
  look(view: PoolView): void {
    for (const kind of BOMB_KINDS) lookAtMesh(this.meshes[kind], view, 1);
  }

  private draw(): void {
    this.dirty = false;
    const n = Object.fromEntries(BOMB_KINDS.map(k => [k, 0])) as Record<BombKind, number>;
    for (const b of this.live) {
      const { kind, yaw } = b.bomb;
      if (n[kind] >= MOST) continue;
      const turned = b.fuse === null ? 0 : b.spin * (BOMBS[kind].fuse - b.fuse);
      _q.setFromEuler(_e.set(turned, yaw, turned * 0.6));
      this.meshes[kind].setMatrixAt(n[kind]++, _m.compose(_p.set(...b.at), _q, _s.setScalar(1)));
    }
    for (const kind of BOMB_KINDS) {
      const m = this.meshes[kind];
      // Always two at least, the spare ones without size: three makes new shaders going from one to more.
      for (let i = n[kind]; i < 2; i++) m.setMatrixAt(i, _m.makeScale(0, 0, 0));
      m.count = Math.max(2, n[kind]);
      m.visible = n[kind] > 0;
      m.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const kind of BOMB_KINDS) {
      const m = this.meshes[kind];
      m.removeFromParent();
      m.geometry.dispose();
      m.dispose();
    }
    (this.meshes.tnt.material as { dispose(): void }).dispose();
  }
}

/** Whether the jeep's box meets the bomb, now or on the way here since the last frame. */
function touches(j: Toucher, b: Live, dt: number): boolean {
  const spec = BOMBS[b.bomb.kind];
  const dx = b.at[0] - j.x;
  const dz = b.at[2] - j.z;
  const [vx, vy, vz] = j.velocity;
  const back = Math.hypot(vx, vz) * dt;
  if (Math.abs(dx) > 4 + back || Math.abs(dz) > 4 + back) return false;
  const s = Math.sin(j.heading);
  const c = Math.cos(j.heading);
  const n = Math.max(1, Math.ceil(back / 1.2));
  for (let k = 0; k < n; k++) {
    const t = (k / n) * dt;
    const ox = dx + vx * t;
    const oz = dz + vz * t;
    const dy = b.at[1] - (j.y - vy * t);
    if (
      Math.abs(ox * c - oz * s) < JEEP.across + spec.half &&
      Math.abs(ox * s + oz * c) < JEEP.along + spec.half &&
      dy < JEEP.up && dy + spec.height > -JEEP.down
    ) return true;
  }
  return false;
}
