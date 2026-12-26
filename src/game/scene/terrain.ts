/**
 * The world's shape as plain functions of (x, z): ground height, the winding
 * dirt road, ground colour and where props may grow. No Three.js here, so the
 * terrain chunks, the props, the grass, the jeep's physics and the unit tests
 * all read the same numbers.
 *
 * Coordinates: metres, y up. The road runs along +z forever, weaving in x.
 */

import { Catapults } from '../world/catapults';
import { STRUCTURES, type StructureSpec } from '../world/structures';
import { SPECS, strongest, weigh, type Biome, type Weights, mixGrass } from '../world/biomes';
import { air, cutGround, doorway, nearOpening, type Cave } from '../world/caves';
import { PAD_REACH, STRUCTURE_CELL, Sites } from '../world/sites';
import { underCastle } from '../world/castle/layout';
import { isCastle } from '../world/structures';
import { remember, rememberNumber } from '../world/memo';
import { hash2 } from './hash';

export { hash2 };

// ---------------------------------------------------------------- noise

/** Small seeded PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;
const GRAD = [
  [1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1],
] as const;

/** 2D simplex noise (Gustavson's public-domain algorithm), seeded. Range about [-1, 1]. */
export class Simplex2 {
  private readonly perm = new Uint8Array(512);
  constructor(seed: number) {
    const r = rng(seed);
    const p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [p[i], p[j]] = [p[j]!, p[i]!];
    }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255]!;
  }

  noise(xin: number, yin: number): number {
    const perm = this.perm;
    const s = (xin + yin) * F2;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const t = (i + j) * G2;
    const x0 = xin - (i - t);
    const y0 = yin - (j - t);
    const i1 = x0 > y0 ? 1 : 0;
    const j1 = x0 > y0 ? 0 : 1;
    const x1 = x0 - i1 + G2;
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1 + 2 * G2;
    const y2 = y0 - 1 + 2 * G2;
    const ii = i & 255;
    const jj = j & 255;
    let n = 0;
    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 > 0) {
      const g = GRAD[perm[ii + perm[jj]!]! & 7]!;
      t0 *= t0;
      n += t0 * t0 * (g[0] * x0 + g[1] * y0);
    }
    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 > 0) {
      const g = GRAD[perm[ii + i1 + perm[jj + j1]!]! & 7]!;
      t1 *= t1;
      n += t1 * t1 * (g[0] * x1 + g[1] * y1);
    }
    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 > 0) {
      const g = GRAD[perm[ii + 1 + perm[jj + 1]!]! & 7]!;
      t2 *= t2;
      n += t2 * t2 * (g[0] * x2 + g[1] * y2);
    }
    return 70 * n;
  }

  /** Fractal sum of `octaves` layers, each `finer` than the last and at `gain` its amplitude. Roughly [-1, 1]. */
  fbm(x: number, y: number, octaves: number, gain = 0.5, finer = 2): number {
    let sum = 0;
    let amp = 1;
    let norm = 0;
    let f = 1;
    for (let o = 0; o < octaves; o++) {
      sum += amp * this.noise(x * f, y * f);
      norm += amp;
      amp *= gain;
      f *= finer;
    }
    return sum / norm;
  }
}

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------- the world

/** Half width of the packed-dirt road, and where the verge blends back into the hills. */
export const ROAD_HALF_WIDTH = 3.2;
export const ROAD_BLEND = 11;

export type Ground = 'grass' | 'dry' | 'dirt' | 'rock' | 'water' | 'sand' | 'snow' | 'clay' | 'moss' | 'cave' | 'paved';
const BARE: readonly Ground[] = ['dirt', 'rock', 'water', 'cave', 'paved'];
/** Grass of some kind grows on all open ground, in every biome. */
export const isGrassy = (g: Ground) => !BARE.includes(g);

/** A round lake: centre, shore radius, surface height and depth at the centre. */
export interface Lake {
  x: number;
  z: number;
  r: number;
  level: number;
  depth: number;
}

/** One lake may sit in each LAKE_CELL x LAKE_CELL square of the world. */
export const LAKE_CELL = 170;
/** The largest a lake gets (m), and the share of squares that have one. */
const LAKE_MOST = 32;
const LAKE_SHARE = 1;
const DRY_SHARE = 0.09;
/** The basin blends back into the hills by this many radii from the centre. */
const LAKE_REACH = 1.8;

/** Hay is cut in strips this far apart, counted from the road (m). */
export const MOWN_EVERY = 15;

/**
 * Layers of noise in the hills, each half as wide as the one before. Bruno's six reach
 * down to bumps 9 m wide, about one a second at speed; four stop at 39 m, so there is
 * time to take off, spin and land.
 */
const HILL_LAYERS = 4;

/**
 * One seeded world. Everything is a pure function of the seed and (x, z),
 * so chunks built in any order, at any time, line up exactly.
 */
export class World {
  readonly seed: number;
  private readonly n1: Simplex2;
  private readonly n2: Simplex2;
  private readonly n3: Simplex2;

  private readonly lakes = new Map<number, Lake | null>();
  private readonly wantedLakes = new Map<number, Lake | null>();
  /** Structures and caves. */
  readonly sites: Sites;
  /** The pads that throw you. */
  readonly catapults: Catapults;

  constructor(seed = 1337) {
    this.seed = seed;
    this.n1 = new Simplex2(seed);
    this.n2 = new Simplex2(seed + 101);
    this.n3 = new Simplex2(seed + 202);
    // Asked many times for the same places, and slow to work out.
    const roadX = rememberNumber(4096, z => this.roadAt(z));
    const roadHeight = rememberNumber(4096, z => this.bedAt(z));
    this.roadX = z => roadX(z, 0);
    this.roadHeight = z => roadHeight(z, 0);
    this.biomes = remember(4096, (x, z) => this.biomesAt(x, z));
    this.surface = rememberNumber(8192, (x, z) => this.surfaceAt(x, z));
    this.height = rememberNumber(8192, (x, z) => this.heightAt(x, z));
    this.sites = new Sites(this);
    this.catapults = new Catapults(this);
  }

  /** x of the road's centre line at depth z. Two slow sines and a little noise: it weaves but never loops. */
  readonly roadX: (z: number) => number;
  private roadAt(z: number): number {
    return 46 * Math.sin(z / 230) + 21 * Math.sin(z / 97 + 1.3) + 9 * this.n3.noise(z / 160, 7.7);
  }

  /** Heading of the road at z, as d(roadX)/dz. */
  roadSlope(z: number): number {
    return (this.roadX(z + 1) - this.roadX(z - 1)) / 2;
  }

  /**
   * The hills before the road is cut in, after Bruno Simon's infinite-world
   * (Workers/Terrain.js): layers of noise, then the square of it, so most land
   * lies in calm valleys and a few places rise into mountains.
   * Ours: lower near the road, and some knolls and bumps to jump off.
   */
  hills(x: number, z: number, layers = HILL_LAYERS): number {
    const n = this.n1.fbm(x * 0.003, z * 0.003, layers, 0.45, 2.05);
    const wild = 0.4 + 0.6 * smooth(25, 260, Math.abs(x - this.roadX(z)));
    const knolls = this.n3.fbm(x / 140 + 7.7, z / 140 - 2.3, 2, 0.4) * 8;
    return Math.sign(n) * n * n * 180 * wild + knolls + this.n3.noise(x / 35, z / 35) * 0.5;
  }

  /** Road bed height at depth z: the hills along the centre line, broad shapes only and smoothed, so the road rolls gently. */
  readonly roadHeight: (z: number) => number;
  private bedAt(z: number): number {
    let sum = 0;
    for (let k = -2; k <= 2; k++) {
      const zz = z + k * 15;
      sum += this.hills(this.roadX(zz), zz, 3);
    }
    return sum / 5;
  }

  /** Signed distance from the road's centre line (approximate: measured along x, corrected for the road's slant). */
  roadDistance(x: number, z: number): number {
    const s = this.roadSlope(z);
    return (x - this.roadX(z)) / Math.sqrt(1 + s * s);
  }

  /** 0 on the road bed, 1 out in the hills. */
  roadBlend(x: number, z: number): number {
    return smooth(ROAD_HALF_WIDTH, ROAD_BLEND, Math.abs(this.roadDistance(x, z)));
  }

  /** How much of each biome there is here. The start of the road is always meadow. */
  readonly biomes: (x: number, z: number) => Readonly<Weights>;
  private biomesAt(x: number, z: number): Weights {
    const home = smooth(420, 160, Math.hypot(x, z));
    const wx = x + 45 * this.n1.noise(x / 210, z / 210);
    const wz = z + 45 * this.n1.noise(x / 210 - 40, z / 210 + 40);
    const warm = this.n2.noise(wx / 1500 + 91.3, wz / 1500 - 17.9);
    const wet = this.n3.noise(wx / 1500 - 33.1, wz / 1500 + 60.2);
    return weigh(warm * (1 - home), wet * (1 - home));
  }

  biome(x: number, z: number): Biome {
    return strongest(this.biomes(x, z));
  }

  /** What the biome adds to the hills: dunes, mesas, peaks. Nothing near the road. */
  private relief(x: number, z: number): number {
    const far = smooth(14, 55, Math.abs(this.roadDistance(x, z)));
    if (far === 0) return 0;
    const w = this.biomes(x, z);
    let h = 0;
    if (w.desert > 0.02) {
      const ridge = 1 - Math.abs(this.n3.noise(x / 95 + 5, z / 55));
      h += w.desert * ridge * ridge * 7;
    }
    if (w.badlands > 0.02) {
      const m = this.n1.fbm(x / 150 - 8, z / 150 + 3, 2);
      h += w.badlands * (13 * smooth(0.02, 0.12, m) + 11 * smooth(0.34, 0.42, m));
    }
    if (w.snow > 0.02) {
      const ridge = 1 - Math.abs(this.n2.noise(x / 260 + 3, z / 260 - 9));
      h += w.snow * ridge ** 3 * 38;
    }
    if (w.jade > 0.02) {
      // Flat-topped islands of land, one step over the other.
      const m = this.n2.fbm(x / 120 + 4, z / 120 + 11, 2);
      h += w.jade * (9 * smooth(0.08, 0.17, m) + 10 * smooth(0.3, 0.37, m));
    }
    if (w.cinder > 0.02) {
      const m = 0.5 + 0.5 * this.n3.fbm(x / 110 - 6, z / 110 + 2, 2);
      const step = m * 6;
      h += w.cinder * (Math.floor(step) + smooth(0.75, 1, step - Math.floor(step))) * 2.4;
    }
    if (w.cloudsea > 0.02) h += w.cloudsea * 6 * (0.5 + 0.5 * this.n2.noise(x / 45, z / 45)) ** 2;
    if (w.ember > 0.02) {
      const ridge = 1 - Math.abs(this.n1.noise(x / 120 + 9, z / 120));
      h += w.ember * ridge ** 3 * 14;
    }
    if (w.hollow > 0.02) h += w.hollow * 5 * smooth(0.1, 0.5, this.n1.noise(x / 80 + 2, z / 80 - 5));
    h += this.rough(x, z, w);
    return h * far;
  }

  /**
   * Bumps to hop over, in a few patches and only where the land would have them: broken
   * rock, cooled lava, wind-blown sand and snow. The green land rolls without them.
   */
  private rough(x: number, z: number, w: Readonly<Weights>): number {
    const wild = w.badlands + w.cinder + w.ember + 0.8 * (w.desert + w.snow);
    if (wild < 0.02) return 0;
    const patch = smooth(0.6, 0.72, this.n3.noise(x / 170 + 21.4, z / 170 - 6.8));
    return patch === 0 ? 0 : wild * patch * 1.9 * this.n2.noise(x / 13 - 3.1, z / 13 + 8.6);
  }

  /** Whether a lake lies within `room` metres. */
  nearLake(x: number, z: number, room: number): boolean {
    const r = LAKE_MOST * LAKE_REACH + room;
    for (let j = Math.floor((z - r) / LAKE_CELL); j <= Math.floor((z + r) / LAKE_CELL); j++)
      for (let i = Math.floor((x - r) / LAKE_CELL); i <= Math.floor((x + r) / LAKE_CELL); i++) {
        const l = this.lakeIn(i, j);
        if (l && Math.hypot(l.x - x, l.z - z) < l.r * LAKE_REACH + room) return true;
      }
    return false;
  }

  /** Whether water stands here (or its wet shore). */
  inLake(x: number, z: number): boolean {
    const [ci, cj] = [Math.floor(x / LAKE_CELL), Math.floor(z / LAKE_CELL)];
    for (let j = cj - 1; j <= cj + 1; j++)
      for (let i = ci - 1; i <= ci + 1; i++) {
        const l = this.lakeIn(i, j);
        if (l && this.lakeDistance(l, x, z) < 1.15) return true;
      }
    return false;
  }

  /** Ground height in metres, with structures' level ground and the caves cut in. */
  readonly height: (x: number, z: number) => number;
  private heightAt(x: number, z: number): number {
    let h = this.catapults.levelled(x, z, this.surface(x, z));
    for (const s of this.sites.structuresNear(x, z, 45)) {
      const d = Math.hypot(x - s.x, z - s.z) / s.radius;
      if (d < PAD_REACH) h += (s.level - h) * smooth(PAD_REACH, 1, d);
    }
    for (const c of this.sites.cavesNear(x, z)) h = cutGround(c, x, z, h);
    return h;
  }

  /** How high the raised floor of a village stands over the ground here; 0 outside. */
  floor(x: number, z: number): number {
    for (const s of this.sites.structuresNear(x, z, 45)) if (s.floor && Math.hypot(x - s.x, z - s.z) < s.radius) return s.floor;
    return 0;
  }

  /** Whether a village square or a bowling lane covers the ground here, so no grass grows through it. */
  private built(x: number, z: number): boolean {
    return this.sites.structuresNear(x, z, 45).some(s => {
      const lane = (STRUCTURES[s.kind] as StructureSpec).bare;
      const [dx, dz] = [x - s.x, z - s.z];
      if (!lane) return s.floor > 0 && Math.hypot(dx, dz) < s.radius;
      const [c, n] = [Math.cos(s.yaw), Math.sin(s.yaw)];
      return Math.abs(dx * c - dz * n) < lane[0] * s.scale && Math.abs(dx * n + dz * c) < lane[1] * s.scale;
    });
  }

  /** Whether a cave's way in, or the hole in its roof, is within `more` metres. */
  opensNear(x: number, z: number, more: number): boolean {
    return this.sites.cavesNear(x, z).some(c => nearOpening(c, x, z, more));
  }

  /** The cave whose own ground takes over here, if any. */
  doorAt(x: number, z: number): Cave | null {
    return this.sites.cavesNear(x, z).find(c => doorway(c, x, z) < 0) ?? null;
  }

  /** The cave a point under the ground is in, if any. */
  caveAt(x: number, y: number, z: number): Cave | null {
    const h = this.height(x, z);
    return this.sites.cavesNear(x, z).find(c => y > c.low - 4 && (doorway(c, x, z) < 0 ? y < h + 4 : y < h - 1.5) && air(c, x, y, z) > -1.6) ?? null;
  }

  /** The land itself, before structures and caves. */
  readonly surface: (x: number, z: number) => number;
  private surfaceAt(x: number, z: number): number {
    let h = this.hills(x, z) + this.relief(x, z);
    // Lakes: a round basin, blended back into the hills around it.
    const cx = Math.floor(x / LAKE_CELL);
    const cz = Math.floor(z / LAKE_CELL);
    for (let j = cz - 1; j <= cz + 1; j++) {
      for (let i = cx - 1; i <= cx + 1; i++) {
        const lake = this.lakeIn(i, j);
        if (!lake) continue;
        const d = this.lakeDistance(lake, x, z);
        if (d >= LAKE_REACH) continue;
        const basin = d < 1 ? lake.level - lake.depth * (1 - d * d) : lake.level + 2.2 * (d - 1);
        const w = smooth(LAKE_REACH, 1, d);
        h = h + (basin - h) * w;
        // On a slope the land below the lake can sit under its level; raise a
        // low bank there so the water never stands outside its basin.
        if (d >= 1) {
          const bank = lake.level + 0.5 * (d - 1);
          if (h < bank) h = h + (bank - h) * w;
        }
      }
    }
    // The road last, so it stays level even where a lake comes close.
    const b = this.roadBlend(x, z);
    if (b < 1) h = this.roadHeight(z) * (1 - b) + h * b - 0.05 * (1 - b);
    return h;
  }

  /** The lake whose cell is (i, j), if that cell has one. Lakes stay well clear of the road. */
  lakeIn(i: number, j: number): Lake | null {
    const key = i * 100003 + j;
    const hit = this.lakes.get(key);
    if (hit !== undefined) return hit;
    let lake = this.wouldBeLake(i, j);
    // Of two whose shores would meet, the one further along gives way.
    for (let b = j - 2; lake && b <= j; b++)
      for (let a = i - 2; a <= i + 2 && (b < j || a < i); a++) {
        const o = this.wouldBeLake(a, b);
        if (lake && o && Math.hypot(o.x - lake.x, o.z - lake.z) < (o.r + lake.r) * 1.5 + 6) lake = null;
      }
    if (this.lakes.size > 4096) this.lakes.clear();
    this.lakes.set(key, lake);
    return lake;
  }

  /** Some squares of the world stay without lakes, so that castles find the room they need. */
  private leftDry(x: number, z: number, r: number): boolean {
    const room = r * LAKE_REACH + 40;
    for (let j = Math.floor((z - room) / STRUCTURE_CELL); j <= Math.floor((z + room) / STRUCTURE_CELL); j++)
      for (let i = Math.floor((x - room) / STRUCTURE_CELL); i <= Math.floor((x + room) / STRUCTURE_CELL); i++) if (hash2(i, j, this.seed + 9499) < DRY_SHARE) return true;
    return false;
  }

  private wouldBeLake(i: number, j: number): Lake | null {
    const key = i * 100003 + j;
    const hit = this.wantedLakes.get(key);
    if (hit !== undefined) return hit;
    let lake: Lake | null = null;
    if (hash2(i, j, this.seed + 71) < LAKE_SHARE) {
      // Many ponds, a few broad lakes.
      let r = 10 + (LAKE_MOST - 10) * hash2(i, j, this.seed + 72) ** 1.3;
      let x = (i + 0.2 + 0.6 * hash2(i, j, this.seed + 73)) * LAKE_CELL;
      const z = (j + 0.2 + 0.6 * hash2(i, j, this.seed + 74)) * LAKE_CELL;
      // In the cells the road runs through, the lake moves next to the road,
      // just clear of it, so the drive passes one every few hundred metres.
      const road = this.roadX(z);
      let beside = false;
      if (road >= i * LAKE_CELL && road < (i + 1) * LAKE_CELL) {
        // On the lower side, so it can be seen from the road and not hidden behind a rise.
        // Where the road bends, that side may be too close: then the other side, then further out, then as a smaller pond.
        for (const size of [r, r * 0.65, 8]) {
          const reach = size * 1.14 + ROAD_BLEND + 6;
          const clear = (cx: number) => {
            for (let k = -4; k <= 4; k++) {
              const zz = z + (k / 4) * reach;
              if (Math.hypot(cx - this.roadX(zz), zz - z) < reach + ROAD_HALF_WIDTH) return false;
            }
            return true;
          };
          const off = reach + 2 + 10 * hash2(i, j, this.seed + 77);
          const low = this.hills(road - off, z) < this.hills(road + off, z) ? -1 : 1;
          const spot = [road + low * off, road - low * off, road + low * off * 1.6, road - low * off * 1.6].find(clear);
          if (spot === undefined) continue;
          [x, r, beside] = [spot, size, true];
          break;
        }
      }
      if (!this.leftDry(x, z, r) && (beside || Math.abs(this.roadDistance(x, z)) > r * LAKE_REACH + 10)) {
        // The surface sits just under the lowest point of the rim, so the water never spills over it.
        let rim = Infinity;
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          const rx = x + Math.cos(a) * r * 1.3;
          const rz = z + Math.sin(a) * r * 1.3;
          const b = this.roadBlend(rx, rz);
          rim = Math.min(rim, this.roadHeight(rz) * (1 - b) + this.hills(rx, rz) * b);
        }
        lake = { x, z, r, level: rim - 0.4, depth: (1.4 + 2 * hash2(i, j, this.seed + 75)) * (0.55 + (0.45 * r) / LAKE_MOST) };
      }
    }
    if (this.wantedLakes.size > 4096) this.wantedLakes.clear();
    this.wantedLakes.set(key, lake);
    return lake;
  }

  /** Distance from a lake's centre in shore radii, with a wobbly shore. */
  private lakeDistance(lake: Lake, x: number, z: number): number {
    const dx = x - lake.x;
    const dz = z - lake.z;
    const wobble = 1 + 0.14 * this.n3.noise(x / 22 + 3.1, z / 22 - 8.4);
    return Math.sqrt(dx * dx + dz * dz) / (lake.r * wobble);
  }

  /** The lake surface height here, or -Infinity on dry land. */
  waterLevel(x: number, z: number): number {
    const w = this.water(x, z);
    return w && w.depth > 0 ? w.lake.level : -Infinity;
  }

  /** The level of the lake over (x, z), or null; cheaper than water(), for land seen from afar. */
  lakeLevel(x: number, z: number): number | null {
    const [ci, cj] = [Math.floor(x / LAKE_CELL), Math.floor(z / LAKE_CELL)];
    for (let j = cj - 1; j <= cj + 1; j++)
      for (let i = ci - 1; i <= ci + 1; i++) {
        const l = this.lakeIn(i, j);
        // Its wobbly shore never reaches past 1.14 radii.
        if (l && Math.hypot(l.x - x, l.z - z) < l.r * 1.14 && this.lakeDistance(l, x, z) < 1) return l.level;
      }
    return null;
  }

  water(x: number, z: number): { lake: Lake; depth: number; d: number } | null {
    const cx = Math.floor(x / LAKE_CELL);
    const cz = Math.floor(z / LAKE_CELL);
    let best: { lake: Lake; depth: number; d: number } | null = null;
    for (let j = cz - 1; j <= cz + 1; j++) {
      for (let i = cx - 1; i <= cx + 1; i++) {
        const lake = this.lakeIn(i, j);
        if (!lake) continue;
        const d = this.lakeDistance(lake, x, z);
        if (d >= LAKE_REACH) continue;
        if (!best || d < best.d) best = { lake, depth: 0, d };
      }
    }
    if (best) best.depth = best.lake.level - this.height(x, z);
    return best;
  }

  /** Ground kind at a point, given the up component of its normal (1 = flat). */
  ground(x: number, z: number, normalY: number): Ground {
    const w = this.water(x, z);
    if (w && w.d < 1) return 'water';
    // A bare shore around the water, in his orange dirt.
    if (w && w.d < 1.12) return 'dirt';
    if (this.opensNear(x, z, -1)) return 'cave';
    if (this.built(x, z)) return 'paved';
    if (this.catapults.covers(x, z, 0.6)) return 'dirt';
    const d = Math.abs(this.roadDistance(x, z));
    if (d < ROAD_HALF_WIDTH + 0.6 + this.n3.noise(x / 3, z / 3) * 0.5) return 'dirt';
    if (normalY < 0.7 + this.n3.noise(x / 9, z / 9) * 0.04) return 'rock';
    if (this.inCastle(x, z) || this.sites.onWay(x, z, this.n3.noise(x / 3, z / 3) * 0.4)) return 'dirt';
    const land = SPECS[this.biome(x, z)].ground;
    if (land !== 'grass') return land;
    if (this.n2.noise(x / 150, z / 150) + this.n3.noise(x / 31, z / 31) * 0.25 > 0.35) return 'dry';
    return 'grass';
  }

  /** What the grass looks like here. */
  grass(x: number, z: number): { colour: [number, number, number]; height: number } {
    const n = this.n1.noise(x / 13 + 7, z / 13) + 0.5 * this.n2.noise(x / 4, z / 4);
    // Stands of really tall grass, a belt of medium grass around them and short lawns between, ragged at the edges.
    const stand = this.n2.noise(x / 46 - 21, z / 46 + 9) + 0.35 * this.n3.noise(x / 9, z / 9);
    // Beside the road it stays low, so you can see where you are going.
    const verge = smooth(5, 15, Math.abs(this.roadDistance(x, z)));
    const w = this.biomes(x, z);
    const g = mixGrass(w, smooth(0, 0.55, n), smooth(-0.45, -0.1, stand) * (0.35 + 0.65 * verge) + smooth(0.28, 0.5, stand) * verge);
    if (w.hayfield > 0.02) g.height *= 1 - 0.72 * w.hayfield * this.mown(x, z);
    return g;
  }

  /** 0..1: where the hay is cut. Long strips that follow the road, in some fields and not in others, and farmyards. */
  mown(x: number, z: number): number {
    if (this.sites.structuresNear(x, z, 45).some(s => s.kind === 'farm' && Math.hypot(x - s.x, z - s.z) < s.radius)) return 1;
    const field = smooth(-0.05, 0.1, this.n3.noise(x / 85 + 13, z / 85));
    const strip = Math.abs((((this.roadDistance(x, z) / MOWN_EVERY) % 1) + 1) % 1 - 0.5) * 2;
    return field * smooth(0.42, 0.58, strip);
  }

  /** 0..1 mottling for the grass colour. */
  mottle(x: number, z: number): number {
    return 0.5 + 0.5 * this.n1.noise(x / 40, z / 40) * 0.7 + 0.15 * this.n3.noise(x / 7, z / 7);
  }

  /** 0..1: how wooded this spot is. Trees grow where it is above about 0.5. */
  forest(x: number, z: number): number {
    return 0.5 + 0.5 * this.n2.fbm(x / 220 + 50, z / 220 - 50, 2, 0.5);
  }

  /** Whether props may stand here: off the road, its verge, and steep rock. */
  canGrow(x: number, z: number): boolean {
    if (Math.abs(this.roadDistance(x, z)) <= ROAD_HALF_WIDTH + 2.5) return false;
    const w = this.water(x, z);
    if (w && w.d <= 1.2) return false;
    if (this.sites.structuresNear(x, z, 45).some(s => Math.hypot(x - s.x, z - s.z) < s.radius + 3)) return false;
    if (this.inCastle(x, z, 78) || this.sites.onWay(x, z, 1.5) || this.catapults.covers(x, z, 3)) return false;
    return !this.opensNear(x, z, 2);
  }

  /** Whether a castle, its moat or its way in (as far out as `way`) stands here. */
  inCastle(x: number, z: number, way?: number): boolean {
    return this.sites.structuresNear(x, z, 45).some(s => isCastle(s.kind) && underCastle(s, x, z, way));
  }

  /** Up component of the surface normal, by central differences. */
  normalY(x: number, z: number, e = 1): number {
    const dx = (this.height(x + e, z) - this.height(x - e, z)) / (2 * e);
    const dz = (this.height(x, z + e) - this.height(x, z - e)) / (2 * e);
    return 1 / Math.sqrt(1 + dx * dx + dz * dz);
  }
}
