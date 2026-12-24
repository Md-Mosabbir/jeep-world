/**
 * Solid things that stand still. Hundreds stand on the land in view, but only
 * the ones around the jeep are given to Rapier, so the rest cost nothing.
 */
import { LAYERS } from './layers';
import type { Quat, V3 } from './math';
import { RAPIER } from './rapier';

export type Solid =
  | { kind: 'box'; at: V3; half: V3; turn?: Quat }
  /** An upright round thing: a trunk, a post, a tower. */
  | { kind: 'post'; at: V3; radius: number; half: number; turn?: Quat }
  | { kind: 'hull'; at: V3; points: Float32Array; turn?: Quat }
  | { kind: 'mesh'; at: V3; points: Float32Array; index: Uint32Array };

/** Metres a side of the squares they are sorted into, and how many squares around the jeep's own are live. */
const CELL = 16;
const AROUND = 3;
/** The biggest thing that still goes by the square its middle is in. */
const BIG = 24;

interface Entry {
  solid: Solid;
  collider: RAPIER.Collider | null;
}

export class SolidField {
  private readonly cells = new Map<string, Set<Entry>>();
  private readonly big = new Set<Entry>();
  private cx = Number.NaN;
  private cz = Number.NaN;

  constructor(private readonly rapier: RAPIER.World) {}

  /** Adds a solid thing; call the returned function to take it away. */
  add(solid: Solid): () => void {
    const e: Entry = { solid, collider: null };
    if (reach(solid) > BIG) {
      this.big.add(e);
      this.wake(e);
      return () => void (this.big.delete(e) && this.rest(e));
    }
    const cx = Math.floor(solid.at[0] / CELL);
    const cz = Math.floor(solid.at[2] / CELL);
    const key = `${cx},${cz}`;
    const cell = this.cells.get(key) ?? new Set();
    this.cells.set(key, cell.add(e));
    if (this.near(cx, cz)) this.wake(e);
    return () => {
      if (!cell.delete(e)) return;
      if (!cell.size && this.cells.get(key) === cell) this.cells.delete(key);
      this.rest(e);
    };
  }

  /** Every step: wakes what comes near (x, z) and rests what is left behind. */
  focus(x: number, z: number): void {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    if (cx === this.cx && cz === this.cz) return;
    const before = [this.cx, this.cz] as const;
    this.cx = cx;
    this.cz = cz;
    if (!Number.isNaN(before[0]))
      this.around(...before, (i, j, cell) => {
        if (!this.near(i, j)) for (const e of cell) this.rest(e);
      });
    this.around(cx, cz, (_i, _j, cell) => {
      for (const e of cell) this.wake(e);
    });
  }

  /** Things known, and how many of them Rapier has now. */
  get count(): number {
    let n = this.big.size;
    for (const c of this.cells.values()) n += c.size;
    return n;
  }

  get live(): number {
    let n = this.big.size;
    if (!Number.isNaN(this.cx)) this.around(this.cx, this.cz, (_i, _j, cell) => void (n += cell.size));
    return n;
  }

  private near(i: number, j: number): boolean {
    return Math.abs(i - this.cx) <= AROUND && Math.abs(j - this.cz) <= AROUND;
  }

  private around(cx: number, cz: number, each: (i: number, j: number, cell: Set<Entry>) => void): void {
    for (let j = cz - AROUND; j <= cz + AROUND; j++)
      for (let i = cx - AROUND; i <= cx + AROUND; i++) {
        const cell = this.cells.get(`${i},${j}`);
        if (cell) each(i, j, cell);
      }
  }

  private wake(e: Entry): void {
    if (e.collider) return;
    const desc = shape(e.solid);
    if (desc) e.collider = this.rapier.createCollider(desc.setCollisionGroups(isThin(e.solid) ? LAYERS.thin : LAYERS.solid));
  }

  private rest(e: Entry): void {
    if (e.collider) this.rapier.removeCollider(e.collider, false);
    e.collider = null;
  }
}

function shape(s: Solid): RAPIER.ColliderDesc | null {
  const desc =
    s.kind === 'box'
      ? RAPIER.ColliderDesc.cuboid(...s.half)
      : s.kind === 'post'
        ? RAPIER.ColliderDesc.cylinder(s.half, s.radius)
        : s.kind === 'hull'
          ? RAPIER.ColliderDesc.convexHull(s.points)
          : RAPIER.ColliderDesc.trimesh(s.points, s.index);
  if (!desc) return null;
  desc.setTranslation(...s.at).setFriction(0.5);
  if (s.kind !== 'mesh' && s.turn) desc.setRotation({ x: s.turn[0], y: s.turn[1], z: s.turn[2], w: s.turn[3] });
  return desc;
}

/** Less than this from its middle to its side, a wheel can't stand on it (m). */
const THIN = 0.15;
function isThin(s: Solid): boolean {
  if (s.kind !== 'box' && s.kind !== 'post') return false;
  // Only what stands upright: a plank that lies or leans can be driven over.
  if (s.turn && Math.abs(s.turn[0]) + Math.abs(s.turn[2]) > 0.01) return false;
  return (s.kind === 'post' ? s.radius : Math.min(s.half[0], s.half[2])) < THIN;
}

/** How far it reaches from its middle, in any direction. */
function reach(s: Solid): number {
  if (s.kind === 'box') return Math.hypot(...s.half);
  if (s.kind === 'post') return Math.hypot(s.radius, s.half);
  if (s.kind === 'mesh') return Infinity;
  let far = 0;
  for (let i = 0; i < s.points.length; i += 3) far = Math.max(far, Math.hypot(s.points[i]!, s.points[i + 1]!, s.points[i + 2]!));
  return far;
}
