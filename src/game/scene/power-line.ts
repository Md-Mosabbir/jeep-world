/**
 * Power poles beside the road through the hayfields, with wires hanging
 * between them. The idea and the pole's outline are from Too Close (MIT-0,
 * src/views/land/farm.ts and propsView.ts), thicker and with coloured caps.
 *
 * One draw for the poles and one for the wires: a wire is a single hanging
 * shape a metre long, stretched and slanted from one pole to the next.
 */
import { BoxGeometry, BufferGeometry, CylinderGeometry, InstancedMesh, Matrix4, Vector3, type Group } from 'three/webgpu';
import { attribute } from 'three/tsl';
import type { Solid } from '../physics/physics-world';
import { Builder, at } from './builder';
import { boardsIn } from './boards';
import { unevenness, type Taken } from './footing';
import { defaultMaterial, type ShadingContext } from './foliage';
import { linear } from './palette';
import type { World } from './terrain';

/** Metres of road between poles, how far they stand from it, and how many are up each way. */
export const POLE_SPAN = 34;
const OFFSET = 13;
const EACH_WAY = 9;
const COUNT = EACH_WAY * 2 + 1;
/** Where the wires hang: across the pole, and up. */
const HOOKS = [[-1.25, 8.42], [0, 9.05], [1.25, 8.42]] as const;
const SAG = 1.1;

export interface PoleSpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** Pole number n along the road, or null where none stands (no hayfield, water, a farm, a board, a bank). */
export function poleSpot(world: World, n: number): PoleSpot | null {
  const z = n * POLE_SPAN;
  const slope = world.roadSlope(z);
  const x = world.roadX(z) - OFFSET * Math.sqrt(1 + slope * slope);
  if (world.biome(x, z) !== 'hayfield' || !world.canGrow(x, z)) return null;
  const lake = world.water(x, z);
  if (lake && lake.d < 1.2) return null;
  if (world.sites.structuresNear(x, z, 45).some(s => Math.hypot(s.x - x, s.z - z) < s.radius + 3)) return null;
  if (boardsIn(world, z - 8, z + 8).some(b => Math.hypot(b.x - x, b.z - z) < b.room + 2)) return null;
  const { drop, rise } = unevenness(world, x, z, 0.8);
  if (drop + rise > 1.5) return null;
  return { x, y: world.height(x, z), z, yaw: Math.atan(slope) };
}

/** The room the poles between two places along the road take. */
export function polesIn(world: World, z0: number, z1: number): Taken[] {
  const out: Taken[] = [];
  for (let n = Math.ceil(z0 / POLE_SPAN); n * POLE_SPAN < z1; n++) {
    const p = poleSpot(world, n);
    if (p) out.push({ x: p.x, z: p.z, room: 1.4 });
  }
  return out;
}

function poleGeometry(): BufferGeometry {
  const b = new Builder();
  const wood = linear(0x7d5a42);
  const dark = linear(0x5b4030);
  b.add(new CylinderGeometry(0.17, 0.24, 10.4, 12), at(0, 4, 0), wood, { top: linear(0xe3c48f) });
  b.add(new BoxGeometry(3, 0.24, 0.22), at(0, 8.1, 0), dark);
  for (const s of [-1, 1]) b.add(new BoxGeometry(1.15, 0.12, 0.12), at(s * 0.55, 7.75, 0, 0, 0, s * 0.7), dark);
  for (const [x, y] of HOOKS) b.add(new CylinderGeometry(0.09, 0.13, 0.28, 10), at(x, y - 0.1, 0), linear(0x3fb0a8));
  b.add(new CylinderGeometry(0.3, 0.3, 0.95, 14), at(0.42, 6.7, 0), linear(0x9fb4c4));
  return b.build(true);
}

/** Along z from 0 to 1, hanging by SAG in the middle. Flat ribbons crossed, so it shows from every side. */
function wireGeometry(): BufferGeometry {
  const b = new Builder();
  const n = 8;
  const drop = (t: number) => -4 * SAG * t * (1 - t);
  for (let i = 0; i < n; i++) {
    const [t0, t1] = [i / n, (i + 1) / n];
    // A slanted bar from one point of the curve to the next.
    const shear = new Matrix4().set(1, 0, 0, 0, 0, 1, (drop(t1) - drop(t0)) * n, (drop(t0) + drop(t1)) / 2, 0, 0, 1, (t0 + t1) / 2, 0, 0, 0, 1);
    b.add(new BoxGeometry(0.05, 0.05, 1 / n), shear, linear(0x2b2a33));
  }
  return b.build();
}

const _m = new Matrix4();
const _a = new Vector3();
const _b = new Vector3();

export class PowerLine {
  private readonly poles: InstancedMesh;
  private readonly wires: InstancedMesh;
  private readonly material;
  private middle = NaN;
  private readonly solids = new Map<number, () => void>();

  constructor(
    private readonly world: World,
    group: Group,
    shading: ShadingContext,
    shadows: boolean,
    private readonly addSolid: (s: Solid) => () => void,
  ) {
    this.material = defaultMaterial(shading, { colorNode: attribute<'vec3'>('color', 'vec3') });
    this.poles = new InstancedMesh(poleGeometry(), this.material, COUNT);
    this.wires = new InstancedMesh(wireGeometry(), this.material, COUNT * HOOKS.length);
    this.poles.castShadow = shadows;
    for (const m of [this.poles, this.wires]) {
      // They follow the jeep, always around it.
      m.frustumCulled = false;
      m.receiveShadow = true;
      m.count = 0;
      group.add(m);
    }
  }

  /** Puts up the poles around the jeep; only when it has passed one. */
  update(z: number): void {
    const middle = Math.round(z / POLE_SPAN);
    if (middle === this.middle) return;
    this.middle = middle;
    let poles = 0;
    let wires = 0;
    let last: PoleSpot | null = null;
    const standing = new Set<number>();
    for (let n = middle - EACH_WAY; n <= middle + EACH_WAY; n++) {
      const p = poleSpot(this.world, n);
      if (p) {
        standing.add(n);
        this.poles.setMatrixAt(poles++, _m.makeRotationY(p.yaw).setPosition(p.x, p.y, p.z));
        if (!this.solids.has(n))
          this.solids.set(n, this.addSolid({ kind: 'post', at: [p.x, p.y + 4, p.z], radius: 0.22, half: 5, turn: [0, 0, 0, 1] }));
        if (last)
          for (const [hx, hy] of HOOKS) {
            _a.set(last.x + Math.cos(last.yaw) * hx, last.y + hy, last.z - Math.sin(last.yaw) * hx);
            _b.set(p.x + Math.cos(p.yaw) * hx, p.y + hy, p.z - Math.sin(p.yaw) * hx).sub(_a);
            const flat = Math.hypot(_b.x, _b.z) || 1;
            this.wires.setMatrixAt(wires++, _m.set(_b.z / flat, 0, _b.x, _a.x, 0, 1, _b.y, _a.y, -_b.x / flat, 0, _b.z, _a.z, 0, 0, 0, 1));
          }
      }
      last = p;
    }
    for (const [n, remove] of this.solids)
      if (!standing.has(n)) {
        remove();
        this.solids.delete(n);
      }
    this.poles.count = poles;
    this.wires.count = wires;
    this.poles.visible = poles > 0;
    this.wires.visible = wires > 0;
    this.poles.instanceMatrix.needsUpdate = true;
    this.wires.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const remove of this.solids.values()) remove();
    this.solids.clear();
    for (const m of [this.poles, this.wires]) {
      m.removeFromParent();
      m.geometry.dispose();
      m.dispose();
    }
    this.material.dispose();
  }
}
