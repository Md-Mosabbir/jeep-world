/**
 * Things that blow up, and where they stand: crates of TNT like the ones in
 * Bruno Simon's folio-2025, fuel barrels, jump mines and boxes of fireworks.
 * The seed picks the places, so friends find the same ones.
 */
import { hash2 } from '../scene/hash';
import { bombsUnder } from './cave-traits';
import { CAVE_BOUND, type Cave } from './caves';
import { STRUCTURES, type StructureSpec } from './structures';
import { piecesOf, type Structure } from './sites';

export const BOMB_KINDS = ['tnt', 'barrel', 'mine', 'fireworks'] as const;
export type BombKind = (typeof BOMB_KINDS)[number];

export interface BombSpec {
  /** Half its width, and its height (m). */
  half: number;
  height: number;
  /** Seconds from the hit to the blast. */
  fuse: number;
  /** Size of the ball of fire, and how far the blast reaches (m). */
  fire: number;
  reach: number;
  /** Speed it gives a jeep right on top of it (m/s), and how much of that is straight up. */
  push: number;
  lift: number;
  /** Whether a jeep sends it flying before it goes off. */
  loose: boolean;
}

/** The TNT has his numbers. */
export const BOMBS: Record<BombKind, BombSpec> = {
  tnt: { half: 0.5, height: 1, fuse: 0.4, fire: 5, reach: 6, push: 8, lift: 0.8, loose: true },
  barrel: { half: 0.42, height: 1.15, fuse: 0.25, fire: 7.5, reach: 9, push: 10, lift: 0.7, loose: true },
  mine: { half: 0.75, height: 0.35, fuse: 0.05, fire: 3, reach: 3.5, push: 15, lift: 1, loose: false },
  fireworks: { half: 0.5, height: 1.1, fuse: 0.5, fire: 1.6, reach: 3, push: 3.5, lift: 0.9, loose: true },
};

export interface Bomb {
  kind: BombKind;
  x: number;
  /** Its foot over the ground (crates in a pile). */
  up: number;
  z: number;
  yaw: number;
  /** The floor it stands on, where that isn't the land. */
  y?: number;
}

/** What placing them needs to know of the land. */
export interface BombLand {
  seed: number;
  roadX(z: number): number;
  roadDistance(x: number, z: number): number;
  canGrow(x: number, z: number): boolean;
  normalY(x: number, z: number): number;
  waterLevel(x: number, z: number): number;
  sites: { structuresNear(x: number, z: number, room: number): readonly Structure[]; cavesNear?(x: number, z: number, room: number): Cave[] };
}

export const BOMB_CELL = 44;
/** How far from the middle of the road wheels run (m). */
const LANE = 2.2;
const SHOULDER = 6.5;

/** A few of a kind standing together: [across, along, up] in steps of its own width. */
const PILES: Record<BombKind, readonly (readonly (readonly [number, number, number])[])[]> = {
  tnt: [
    [[0, 0, 0]],
    [[-0.55, 0, 0], [0.55, 0.1, 0], [0, 0, 1]],
    [[-1.1, 0, 0], [0, 0.1, 0], [1.1, 0, 0], [-0.55, 0, 1], [0.55, 0.05, 1], [0, 0, 2]],
    [[-3, 0, 0], [-1, 0.5, 0], [1, 0, 0], [3, 0.4, 0]],
  ],
  barrel: [
    [[0, 0, 0]],
    [[-0.6, 0, 0], [0.6, 0.2, 0], [0.1, 1.1, 0]],
    [[0, 0, 0], [0, 6, 0], [0.5, 12, 0]],
  ],
  mine: [[[0, 0, 0]], [[0, 0, 0], [0, 9, 0]]],
  fireworks: [[[0, 0, 0]], [[-0.7, 0, 0], [0.7, 0.2, 0]]],
};

/** The bombs of one square of land. */
export function bombsIn(land: BombLand, i: number, j: number): Bomb[] {
  const h = (k: number) => hash2(i, j, land.seed + 12000 + k);
  if (h(0) > 0.52) return [];
  const x0 = i * BOMB_CELL;
  let z = (j + 0.15 + 0.7 * h(1)) * BOMB_CELL;
  let x = x0 + (0.15 + 0.7 * h(2)) * BOMB_CELL;
  const road = land.roadX(z);
  const beside = road >= x0 && road < x0 + BOMB_CELL;
  const r = h(3);
  const kind: BombKind = r < 0.45 ? 'tnt' : r < 0.68 ? 'barrel' : r < 0.86 ? 'mine' : 'fireworks';
  // By the road where there is one: mines in the lane, the rest on its shoulder.
  if (beside) x = road + (h(4) < 0.5 ? -1 : 1) * (kind === 'mine' ? LANE * h(5) : SHOULDER + 2.5 * h(5));
  const piles = PILES[kind];
  return pile(land, kind, piles[Math.floor(h(6) * piles.length)]!, x, z, beside ? 0 : h(7) * Math.PI * 2, beside && kind === 'mine');
}

function pile(land: BombLand, kind: BombKind, shape: (typeof PILES)[BombKind][number], x: number, z: number, yaw: number, onRoad: boolean): Bomb[] {
  const size = BOMBS[kind].half * 2;
  const out: Bomb[] = [];
  for (const [across, along, up] of shape) {
    let bx = x + (Math.cos(yaw) * across + Math.sin(yaw) * along) * size;
    const bz = z + (Math.cos(yaw) * along - Math.sin(yaw) * across) * size;
    if (onRoad) bx += land.roadX(bz) - land.roadX(z);
    // All or none, so nothing hangs in the air.
    if (!onRoad && (!land.canGrow(bx, bz) || land.normalY(bx, bz) < 0.88)) return [];
    if (land.waterLevel(bx, bz) > -Infinity) return [];
    out.push({ kind, x: bx, z: bz, up: up * BOMBS[kind].height, yaw: yaw + (hash2(Math.round(bx * 10), Math.round(bz * 10), 9) - 0.5) * 0.5 });
  }
  return out;
}

/** The ones that stand among a structure's buildings. */
export function bombsAt(s: Structure, seed: number): Bomb[] {
  const spots = (STRUCTURES[s.kind] as StructureSpec).bombs ?? [];
  const pieces = spots.length ? piecesOf(s, seed) : [];
  return spots.flatMap(([kind, x, z], k) => {
    if (hash2(Math.round(s.x), Math.round(s.z), seed + 12100 + k) > 0.7) return [];
    const [c, n] = [Math.cos(s.yaw), Math.sin(s.yaw)];
    const at = { x: s.x + x * c + z * n, z: s.z + z * c - x * n };
    // Not inside a house.
    if (pieces.some(p => Math.hypot(p.x - at.x, p.z - at.z) < (/House|kicker/.test(p.kind) ? 6 : 2.6))) return [];
    return { kind, ...at, up: s.floor, yaw: s.yaw + k };
  });
}

/** Squares already worked out. */
export type BombCells = Map<string, Bomb[]>;

/** Every bomb within `room` of a place, square by square. */
export function bombsNear(land: BombLand, x: number, z: number, room: number, cells: BombCells = new Map()): Bomb[] {
  if (cells.size > 400) cells.clear();
  const inCell = (i: number, j: number): Bomb[] => {
    const key = `${i},${j}`;
    let found = cells.get(key);
    if (!found) cells.set(key, (found = bombsIn(land, i, j)));
    return found;
  };
  const out: Bomb[] = [];
  const cell = (v: number) => Math.floor(v / BOMB_CELL);
  for (let j = cell(z - room); j <= cell(z + room); j++)
    for (let i = cell(x - room); i <= cell(x + room); i++) out.push(...inCell(i, j));
  for (const s of land.sites.structuresNear(x, z, room)) out.push(...bombsAt(s, land.seed));
  for (const c of land.sites.cavesNear?.(x, z, room + CAVE_BOUND) ?? []) {
    const key = `cave ${c.x},${c.z}`;
    let found = cells.get(key);
    if (!found) cells.set(key, (found = bombsUnder(c)));
    out.push(...found);
  }
  return out.filter(b => Math.hypot(b.x - x, b.z - z) < room);
}

/** A name that stays the same, to remember which have gone off. */
export const bombKey = (b: Bomb) => `${Math.round(b.x * 10)},${Math.round(b.z * 10)},${b.up}`;
