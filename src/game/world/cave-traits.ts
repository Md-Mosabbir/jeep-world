/**
 * What makes each biome's cave its own: a lake or lava in the hall, things to
 * bounce on, a wind up through the roof, a mine full of TNT. Only where things
 * stand and what they do; the look is in scene/cave-props.ts and the push in
 * effects/cave-powers.ts.
 */
import { hash2 } from '../scene/hash';
import type { Biome } from './biomes';
import type { Bomb, BombKind } from './bombs';
import { HOLE, air, planAt, type Cave } from './caves';

export interface Trait {
  /** One line for the driver when the great crystal is found. */
  name: string;
  /** What lies in the hall's basin. */
  pool?: 'water' | 'lava';
  /** Stirs the jeep round in the pool. */
  whirl?: boolean;
  /** What pours from the roof. */
  falls?: 'water' | 'sand' | 'lava' | 'straw';
  /** Things that throw the jeep up, and how fast (m/s). */
  bounce?: { kind: 'mushroom' | 'bale'; up: number };
  /** Share of the tyres' grip left on the floor of the rooms. */
  grip?: number;
  /** Share of its weight left. */
  weight?: number;
  /** A wind up through the hole in the roof. */
  draft?: boolean;
  /** Holes that blow by the clock. */
  vents?: boolean;
  /** Wooden frames in the tunnels and crates of TNT. */
  mine?: boolean;
  /** Its crystals sleep until a horn wakes them. */
  asleep?: boolean;
  /** Stones that hang in the air. */
  floating?: boolean;
  roots?: boolean;
  /** The jump to the sky throws further. */
  skyRamp?: boolean;
  /** What drifts in the air: colour, and how fast it rises (m/s). */
  motes: readonly [colour: number, rise: number];
}

export const TRAITS: Record<Biome, Trait> = {
  meadow: { name: 'the lake under the meadow', pool: 'water', falls: 'water', skyRamp: true, motes: [0xfff2b0, 0.15] },
  desert: { name: 'the sand falls', falls: 'sand', motes: [0xffd9a0, -0.5] },
  snow: { name: 'the frozen hall', grip: 0.025, motes: [0xffffff, -0.6] },
  badlands: { name: 'the dynamite mine', mine: true, motes: [0xffb070, -0.15] },
  glowwood: { name: 'the mushroom hall', bounce: { kind: 'mushroom', up: 14.5 }, motes: [0x7dffe0, 0.35] },
  blossom: { name: 'the petal wind', draft: true, motes: [0xffb8d8, 7] },
  jade: { name: 'the river cave', pool: 'water', whirl: true, falls: 'water', motes: [0xb0ffd8, 0.1] },
  hollow: { name: 'the sleeping dark', asleep: true, motes: [0x8a7aff, 0.12] },
  ember: { name: 'the lava steps', pool: 'lava', falls: 'lava', motes: [0xff9a3c, 1.3] },
  cinder: { name: 'the ash vents', vents: true, motes: [0xb8b0c0, -0.4] },
  cloudsea: { name: 'the floating stones', weight: 0.4, floating: true, motes: [0xe6f4ff, 0.5] },
  hushwood: { name: 'the singing roots', roots: true, motes: [0xc8ff9a, 0.2] },
  hayfield: { name: 'the hay cellar', bounce: { kind: 'bale', up: 10.5 }, falls: 'straw', motes: [0xffe08a, -0.35] },
};

/** The hall's basin, in the cave's plan: clear of the jump and of the ways in and out. */
export const POOL = { u: 78, v: 14.5, radius: 12, depth: 1.5, below: 0.3 };

export interface Spot {
  x: number;
  y: number;
  z: number;
  size: number;
}

/** The floor under a point in the open. */
export function floorUnder(c: Cave, x: number, y: number, z: number): number {
  for (let k = 0; k < 60; k++) {
    const d = air(c, x, y, z);
    if (d < 0.04) break;
    y -= Math.max(0.03, d * 0.8);
  }
  return y;
}

const onFloor = (c: Cave, u: number, v: number, size: number): Spot => {
  const [x, z] = planAt(c, u, v);
  return { x, y: floorUnder(c, x, c.hall.floor + 5, z), z, size };
};

export function poolOf(c: Cave): Spot | null {
  if (!TRAITS[c.biome].pool) return null;
  const [x, z] = planAt(c, POOL.u, POOL.v);
  return { x, y: c.hall.floor - POOL.below, z, size: POOL.radius };
}

/** Where something pours from the roof: into the pool, or onto the floor beside it. */
export function fallOf(c: Cave): Spot | null {
  if (!TRAITS[c.biome].falls) return null;
  const pool = !!TRAITS[c.biome].pool;
  const [x, z] = planAt(c, pool ? 80 : 86, pool ? 20 : 17);
  let y = c.hall.floor + 3;
  while (y < c.hall.floor + 30 && air(c, x, y, z) > 0.3) y += 0.5;
  return { x, y: y + 6, z, size: pool ? 1.9 : 1.6 };
}

export function bouncersOf(c: Cave): Spot[] {
  if (!TRAITS[c.biome].bounce) return [];
  return ([[69, 1.5, 2.6], [87, -1, 2.2], [73, -22.5, 2.4], [96, -26, 2.1], [121, -2, 2.4], [74, 19, 2.8]] as const).map(([u, v, r]) => onFloor(c, u, v, r));
}

export function ventsOf(c: Cave): Spot[] {
  if (!TRAITS[c.biome].vents) return [];
  return ([[72, 4], [88, 2], [78, 18], [119, -3], [94, -24]] as const).map(([u, v]) => onFloor(c, u, v, 2));
}

/** Seconds from one blow of a vent to its next, and how long it warns and blows. */
export const VENT = { every: 5.5, warns: 1.4, blows: 0.9 };
/** 0..1 how near the `k`th is to blowing; more than 1 while it does. */
export function ventAt(k: number, clock: number): number {
  const t = (((clock + k * 1.7) % VENT.every) + VENT.every) % VENT.every;
  if (t < VENT.blows) return 1.5;
  return Math.max(0, 1 - (VENT.every - t) / VENT.warns);
}

/** Flat stones: steps over the lava, or a stair in the air towards the hole. `size` is their radius. */
export function stonesOf(c: Cave): Spot[] {
  const t = TRAITS[c.biome];
  const f = c.hall.floor;
  const put = (list: readonly (readonly [number, number, number, number])[]) =>
    list.map(([u, v, y, size]) => {
      const [x, z] = planAt(c, u, v);
      return { x, y: f + y, z, size };
    });
  if (t.pool === 'lava') return put([[69, 11, 0.45, 2.1], [73.5, 14.5, 0.6, 2], [78, 12, 0.5, 2.2], [82.5, 15, 0.65, 2], [86.5, 18, 0.5, 2.1]]);
  if (t.floating) return put([[72, 14, 2.2, 3.4], [84, 19, 4.6, 3.2], [95, 12, 7.2, 3.1], [108, 2, 9.8, 3], [73, -23, 6, 2.6], [117, -8, 5, 2.4]]);
  return [];
}

/** Lines of points for the great roots, from the roof to the floor. */
export function rootsOf(c: Cave): { line: [number, number, number][]; r: number }[] {
  if (!TRAITS[c.biome].roots) return [];
  return ([[70, 22, 84, 14, 1.1], [116, 13, 108, 5.5, 0.9], [71, -25, 86, -23, 1.2], [117, -14, 121, 2, 0.85], [92, 27, 74, 8, 0.8]] as const).map(([u0, v0, u1, v1, r], k) => {
    const line: [number, number, number][] = [];
    for (let i = 0; i <= 8; i++) {
      const s = i / 8;
      const bend = Math.sin(s * Math.PI) * (k % 2 ? 3 : -3);
      const [x, z] = planAt(c, u0 + (u1 - u0) * s + bend * 0.5, v0 + (v1 - v0) * s + bend);
      line.push([x, c.hall.floor - 3.2 + 20 * (1 - s) ** 1.25 + Math.sin(s * 7 + k) * 0.5, z]);
    }
    return { line, r };
  });
}

/** The timber frames of a mine: the floor under each, and the way the tunnel runs. */
export function framesOf(c: Cave): (Spot & { yaw: number })[] {
  if (!TRAITS[c.biome].mine) return [];
  return c.parts.flatMap(({ a, b }, k) => {
    const deepIn = c.mouths.every(m => (a[0] - m.x) * m.dx + (a[2] - m.z) * m.dz > 5);
    const inRoom = [c.hall, c.deep].some(r => Math.hypot(a[0] - r.x, a[2] - r.z) < r.along + 1);
    return k % 3 === 0 && deepIn && !inRoom ? [{ x: a[0], y: a[1], z: a[2], size: 1, yaw: Math.atan2(b[0] - a[0], b[2] - a[2]) }] : [];
  });
}

const PILE: readonly (readonly [number, number, number])[] = [[-1.05, 0, 0], [0, 0, 0.1], [1.05, 0, 0], [-0.52, 1, 0], [0.52, 1, 0.05], [0, 2, 0]];

/** Crates and barrels in the hall and the deepest room of a mine. */
export function bombsUnder(c: Cave): Bomb[] {
  if (!TRAITS[c.biome].mine) return [];
  const out: Bomb[] = [];
  const spots: readonly (readonly [number, number, BombKind, boolean])[] = [
    [72, 6, 'tnt', true], [80, 14, 'barrel', false], [83, 15.5, 'barrel', false], [76, 20, 'tnt', true], [90, 3, 'tnt', false], [92, 4, 'tnt', false],
    [73, -23, 'tnt', true], [95, -25, 'barrel', false], [97, -25, 'barrel', false], [120, -3, 'tnt', true], [114, 14, 'barrel', false], [88, 22, 'fireworks', false],
  ];
  spots.forEach(([u, v, kind, pile], k) => {
    const at = onFloor(c, u, v, 1);
    const yaw = hash2(k, 3, c.seed) * Math.PI;
    for (const [side, up, on] of pile ? PILE : ([[0, 0, 0]] as const))
      out.push({ kind, x: at.x + Math.cos(yaw) * side + Math.sin(yaw) * on, z: at.z - Math.sin(yaw) * side + Math.cos(yaw) * on, up, yaw, y: at.y });
  });
  return out;
}

/**
 * The wind up through the hole: its middle, its foot and its top. In most caves
 * it starts over the jump, so that whoever flies into it is carried out; where
 * it is the cave's own thing it reaches down to the floor.
 */
export function draftOf(c: Cave): { x: number; z: number; from: number; to: number; radius: number } {
  const whole = !!TRAITS[c.biome].draft;
  return { x: c.hole.x, z: c.hole.z, from: c.hall.floor + (whole ? -1 : 6.5), to: c.hole.ground + 7, radius: HOLE * (whole ? 0.62 : 1.15) };
}

/** Whether (x, y, z) is on the floor of one of the rooms. */
export function inRoom(c: Cave, x: number, y: number, z: number): boolean {
  return [c.hall, c.deep].some(r => {
    const [ox, oz] = [x - r.x, z - r.z];
    return Math.abs(y - r.floor) < 6 && Math.hypot((ox * c.dx + oz * c.dz) / r.along, (ox * c.dz - oz * c.dx) / r.across) < 0.9;
  });
}
