/**
 * Where structures stand and caves run. The world is cut into large squares
 * and each may hold one of each, picked by the seed, so the same place always
 * has the same things and the search never ends.
 */
import { hash2 } from '../scene/hash';
import type { Biome } from './biomes';
import type { Placed } from './layouts';
import { STRUCTURES, isCastle, structuresOf, type StructureKind, type StructureSpec } from './structures';

export const STRUCTURE_CELL = 210;
export const CAVE_CELL = 330;
/** A levelled pad blends back into the hills by this many radii. */
export const PAD_REACH = 1.7;
export const CAVE = {
  /** Half the width of the tunnel floor, and of the ground it changes. */
  half: 7,
  reach: 10.5,
  length: 140,
  depth: 9.5,
  /** Share of the length each way down takes. */
  slope: 0.32,
  headroom: 7,
};
/** Paths: how far the road may be from a place's edge, half their width, and how far they wind (m). */
export const WAY = { reach: 70, half: 1.9, bend: 2.2 } as const;
/** Spots tried in each square before leaving it empty. */
const TRIES = 8;
/** A castle is tried for this often. */
const CASTLE_TRIES = 6;
/** Castles keep this far from the edge of their square (m). */
const CASTLE_ROOM = 48;
const CAVE_BOUND = CAVE.length / 2 + CAVE.reach + 14;

export interface Structure {
  kind: StructureKind;
  x: number;
  z: number;
  yaw: number;
  level: number;
  /** Its own floor over the levelled ground (0 for most). */
  floor: number;
  radius: number;
  /** 1 is the size it is drawn at. */
  scale: number;
  /** Where its path meets the road, or null when the road is too far off or water lies between. */
  way: readonly [x: number, z: number] | null;
}

export interface Cave {
  /** Middle, and the direction it runs. */
  x: number;
  z: number;
  dx: number;
  dz: number;
  /** How far it winds from side to side. */
  bend: number;
  /** The ground's height along it, evenly spaced from one mouth to the other. */
  ground: number[];
}

/** What the land is like before any site is cut into it. */
export interface Land {
  seed: number;
  surface(x: number, z: number): number;
  roadX(z: number): number;
  roadDistance(x: number, z: number): number;
  biome(x: number, z: number): Biome;
  nearLake(x: number, z: number, room: number): boolean;
  inLake(x: number, z: number): boolean;
}

export class Sites {
  private readonly structures = new Map<string, Structure | null>();
  private readonly wanted = new Map<string, Structure | null>();
  private readonly castles = new Map<string, Structure | null>();
  private readonly caves = new Map<string, Cave | null>();

  constructor(private readonly land: Land) {}

  caveIn(i: number, j: number): Cave | null {
    return cached(this.caves, i, j, () => this.planCave(i, j));
  }

  structureIn(i: number, j: number): Structure | null {
    return cached(this.structures, i, j, () => this.planStructure(i, j));
  }

  structuresNear(x: number, z: number, room: number): Structure[] {
    return around(x, z, room, STRUCTURE_CELL, (i, j) => this.structureIn(i, j));
  }

  cavesNear(x: number, z: number, room = CAVE_BOUND): Cave[] {
    return around(x, z, room, CAVE_CELL, (i, j) => this.caveIn(i, j)).filter(
      c => Math.hypot(c.x - x, c.z - z) < room,
    );
  }

  private planCave(i: number, j: number): Cave | null {
    if (hash2(i, j, this.land.seed + 9100) > 0.9) return null;
    return firstOf(TRIES * 3, n => this.tryCave(i, j, k => hash2(i, j, this.land.seed + 9100 + n * 40 + k)));
  }

  private tryCave(i: number, j: number, h: (k: number) => number): Cave | null {
    const spot = this.spot(i, j, CAVE_CELL, 44 + 55 * h(1), h);
    const a = spot.along + (h(4) - 0.5) * 0.9;
    const cave: Cave = {
      x: spot.x, z: spot.z, dx: Math.sin(a), dz: Math.cos(a), bend: (h(5) - 0.5) * 18, ground: [],
    };
    const n = 17;
    for (let k = 0; k < n; k++) {
      const [x, z] = cavePoint(cave, k / (n - 1));
      if (Math.abs(this.land.roadDistance(x, z)) < 24 || this.land.nearLake(x, z, 11)) return null;
      cave.ground.push(this.land.surface(x, z));
    }
    // Too steep a hill would leave the roof hanging in the air.
    for (let k = 1; k < n; k++) if (Math.abs(cave.ground[k]! - cave.ground[k - 1]!) > 4) return null;
    return cave;
  }

  private planStructure(i: number, j: number): Structure | null {
    const castle = this.castleIn(i, j);
    if (castle) return castle;
    if (hash2(i, j, this.land.seed + 9500) > 0.85) return null;
    // Castles come first; the others keep off their ground.
    const castles = [-1, 0, 1].flatMap(a => [-1, 0, 1].flatMap(b => this.castleIn(i + a, j + b) ?? []));
    return firstOf(TRIES, n => {
      const s = this.tryStructure(i, j, k => hash2(i, j, this.land.seed + 9500 + n * 40 + k));
      if (!s || isCastle(s.kind)) return null;
      return castles.some(c => Math.hypot(c.x - s.x, c.z - s.z) < Math.max(c.radius * PAD_REACH + s.radius, c.radius + s.radius * PAD_REACH)) ? null : s;
    });
  }

  /** The castle of a square, if one fits there. Of two that would share ground, the one further along gives way. */
  private castleIn(i: number, j: number): Structure | null {
    return cached(this.castles, i, j, () => {
      const c = this.wouldBeCastle(i, j);
      if (!c) return null;
      const before = [[-1, -1], [0, -1], [1, -1], [-1, 0]].flatMap(([a, b]) => this.wouldBeCastle(i + a!, j + b!) ?? []);
      return before.some(o => Math.hypot(o.x - c.x, o.z - c.z) < c.radius * (1 + PAD_REACH)) ? null : c;
    });
  }

  private wouldBeCastle(i: number, j: number): Structure | null {
    return cached(this.wanted, i, j, () => {
      if (hash2(i, j, this.land.seed + 9500) > 0.85) return null;
      return firstOf(CASTLE_TRIES, n => {
        const s = this.tryStructure(i, j, k => hash2(i, j, this.land.seed + 9500 + n * 40 + k));
        return s && isCastle(s.kind) ? s : null;
      });
    });
  }

  private tryStructure(i: number, j: number, h: (k: number) => number): Structure | null {
    const { land } = this;
    const near = 26 + 30 * h(1);
    let spot = this.spot(i, j, STRUCTURE_CELL, near, h);
    // Stunt parks and bowling alleys fit anywhere, so they take a smaller share.
    const own = structuresOf(land.biome(spot.x, spot.z)).filter(k => k !== 'stuntPark' && k !== 'bowling');
    const kinds: StructureKind[] = [...own, ...own, ...own, 'stuntPark', 'bowling'];
    const kind = kinds[Math.floor(h(6) * kinds.length)]!;
    const { radius: drawn, sizes = [1, 1], floor = 0 }: StructureSpec = STRUCTURES[kind];
    const scale = sizes[0] + (sizes[1] - sizes[0]) * h(9);
    const radius = drawn * scale;
    spot = this.spot(i, j, STRUCTURE_CELL, near + radius * PAD_REACH, h);
    if (isCastle(kind)) spot = this.keepIn(spot, i, j);
    const { x, z } = spot;
    const room = radius * PAD_REACH;
    if (Math.abs(land.roadDistance(x, z)) < room + 13 || land.nearLake(x, z, room)) return null;
    if (this.cavesNear(x, z, CAVE_BOUND + room).some(c => nearCave(c, x, z) < room + CAVE.reach)) return null;
    // Level with the middle of the ground it covers; not on a mountainside.
    const hs = Array.from({ length: 8 }, (_, k) => {
      const a = (k / 8) * Math.PI * 2;
      return land.surface(x + Math.sin(a) * radius, z + Math.cos(a) * radius);
    });
    const lo = Math.min(...hs);
    const hi = Math.max(...hs);
    if (hi - lo > radius * 0.75) return null;
    if (!structuresOf(land.biome(x, z)).includes(kind)) return null;
    // A castle's gate faces the road.
    const turn = isCastle(kind) ? (x > land.roadX(z) ? -1 : 1) : Math.floor(h(7) * 4);
    return { kind, x, z, yaw: spot.along + turn * (Math.PI / 2), level: (lo + hi) / 2, floor: floor * scale, radius, scale, way: this.wayTo(x, z, radius) };
  }

  /** The nearest spot of road, if a path from a place gets there over dry land. */
  private wayTo(x: number, z: number, radius: number): readonly [number, number] | null {
    const { land } = this;
    let best: readonly [number, number] | null = null;
    let least = radius + WAY.reach;
    for (let d = -60; d <= 60; d += 6) {
      const far = Math.hypot(land.roadX(z + d) - x, d);
      if (far < least) (least = far), (best = [land.roadX(z + d), z + d]);
    }
    if (!best) return null;
    for (let t = 0.1; t < 1; t += 0.1) if (land.inLake(x + (best[0] - x) * t, z + (best[1] - z) * t)) return null;
    return best;
  }

  /** Whether a path from a structure to the road runs here, `more` metres wider than it is. */
  onWay(x: number, z: number, more = 0): boolean {
    if (Math.abs(this.land.roadDistance(x, z)) > WAY.reach + 60) return false;
    return this.structuresNear(x, z, WAY.reach + 50).some(s => {
      if (!s.way) return false;
      const [ex, ez] = [s.way[0] - s.x, s.way[1] - s.z];
      const long = Math.hypot(ex, ez);
      const [px, pz] = [x - s.x, z - s.z];
      const t = (px * ex + pz * ez) / (long * long);
      if (t < 0 || t > 1) return false;
      // It winds a little, and is widest at both ends.
      const side = (px * ez - pz * ex) / long - Math.sin(t * Math.PI * 2) * WAY.bend;
      return Math.abs(side) < WAY.half + more + 1.2 * (2 * t - 1) ** 4;
    });
  }

  /** Castles stay well inside their square: their ground is wider than anyone looks for in the next one. */
  private keepIn<T extends { x: number; z: number; along: number }>(spot: T, i: number, j: number): T {
    const inside = (v: number, k: number) => Math.min((k + 1) * STRUCTURE_CELL - CASTLE_ROOM, Math.max(k * STRUCTURE_CELL + CASTLE_ROOM, v));
    const z = inside(spot.z, j);
    const road = this.land.roadX(z);
    // On the side of the road with more room.
    const x = road >= i * STRUCTURE_CELL && road < (i + 1) * STRUCTURE_CELL ? 2 * (i + 0.5) * STRUCTURE_CELL - road : spot.x;
    return { ...spot, x: inside(x, i), z, along: Math.atan((this.land.roadX(z + 1) - this.land.roadX(z - 1)) / 2) };
  }

  /** Beside the road in squares the road crosses, so a drive passes plenty; anywhere in the others. */
  private spot(i: number, j: number, cell: number, off: number, h: (k: number) => number) {
    const { land } = this;
    const z = (j + 0.2 + 0.6 * h(2)) * cell;
    const road = land.roadX(z);
    const along = Math.atan((land.roadX(z + 1) - land.roadX(z - 1)) / 2);
    if (road >= i * cell && road < (i + 1) * cell) {
      const x = road + (h(3) < 0.5 ? -1 : 1) * off;
      // Kept in its own square, so neighbours can find it.
      return { x: Math.min((i + 1) * cell - 1, Math.max(i * cell, x)), z, along };
    }
    return { x: (i + 0.2 + 0.6 * h(3)) * cell, z, along: h(8) * Math.PI * 2 };
  }
}

/** The pieces a structure is laid out from, each in its place in the world. */
export function piecesOf(s: Structure, seed: number): Placed[] {
  const [c, n] = [Math.cos(s.yaw), Math.sin(s.yaw)];
  const spec: StructureSpec = STRUCTURES[s.kind];
  return (spec.layout?.(k => hash2(Math.round(s.x) * 3 + k, Math.round(s.z), seed + 9700)) ?? []).map(p => ({
    ...p, x: s.x + p.x * c + p.z * n, z: s.z + p.z * c - p.x * n, yaw: p.yaw + s.yaw,
  }));
}

function firstOf<T>(tries: number, make: (n: number) => T | null): T | null {
  for (let n = 0; n < tries; n++) {
    const v = make(n);
    if (v) return v;
  }
  return null;
}

function cached<T>(map: Map<string, T | null>, i: number, j: number, make: () => T | null): T | null {
  const key = `${i},${j}`;
  let v = map.get(key);
  if (v === undefined) {
    if (map.size > 2048) map.clear();
    v = make();
    map.set(key, v);
  }
  return v;
}

function around<T>(x: number, z: number, room: number, cell: number, get: (i: number, j: number) => T | null): T[] {
  const out: T[] = [];
  for (let j = Math.floor((z - room) / cell); j <= Math.floor((z + room) / cell); j++)
    for (let i = Math.floor((x - room) / cell); i <= Math.floor((x + room) / cell); i++) {
      const v = get(i, j);
      if (v) out.push(v);
    }
  return out;
}

// ---------------------------------------------------------------- cave shape

/** The middle of the tunnel floor, t = 0 at one mouth and 1 at the other. */
export function cavePoint(c: Cave, t: number, side = 0): [number, number] {
  const along = (t - 0.5) * CAVE.length;
  const across = c.bend * Math.sin(t * Math.PI * 2) + side;
  return [c.x + c.dx * along + c.dz * across, c.z + c.dz * along - c.dx * across];
}

/** Where (x, z) is in a cave's own terms: how far along (0..1 between the mouths) and how far to the side. */
export function caveCoords(c: Cave, x: number, z: number): { t: number; side: number } {
  const ox = x - c.x;
  const oz = z - c.z;
  const t = (ox * c.dx + oz * c.dz) / CAVE.length + 0.5;
  return { t, side: ox * c.dz - oz * c.dx - c.bend * Math.sin(t * Math.PI * 2) };
}

const nearCave = (c: Cave, x: number, z: number) => {
  let d = Infinity;
  for (let k = 0; k <= 8; k++) {
    const [cx, cz] = cavePoint(c, k / 8);
    d = Math.min(d, Math.hypot(cx - x, cz - z));
  }
  return d - CAVE.length / 16;
};

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Height of the tunnel floor at t. */
export function caveFloor(c: Cave, t: number): number {
  const n = c.ground.length - 1;
  const at = Math.min(n - 1e-6, Math.max(0, t * n));
  const k = Math.floor(at);
  const ground = c.ground[k]! + (c.ground[k + 1]! - c.ground[k]!) * (at - k);
  return ground - CAVE.depth * smooth(0, CAVE.slope, t) * smooth(1, 1 - CAVE.slope, t);
}

/** The roof covers this part of the length. */
export const ROOF = [CAVE.slope * 0.92, 1 - CAVE.slope * 0.92] as const;

/** 0 outside, 1 on the tunnel floor. */
export function caveCut(t: number, side: number): number {
  if (t <= 0 || t >= 1) return 0;
  return smooth(CAVE.reach, CAVE.half, Math.abs(side)) * smooth(0, 0.03, t) * smooth(1, 0.97, t);
}
