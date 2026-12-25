/**
 * Catapult pads: stand on one and it winds up, then throws you a long way in
 * a high arc. The seed picks where they stand and which way they throw, always
 * at a clear place to land, so friends find the same ones.
 */
import { hash2 } from '../scene/hash';
import { CAVE_BOUND, nearOpening, type Cave } from './caves';
import type { Structure } from './sites';

/** The world's gravity (physics-world.ts), which every arc is worked out with. */
const FALL = 11;

export const PAD_SIZES = ['small', 'medium', 'large'] as const;
export type PadSize = (typeof PAD_SIZES)[number];

export interface PadSpec {
  /** Half the width of the plate, and how far out the ramp round it reaches (m). */
  plate: number;
  foot: number;
  /** Height of the plate over the ground (m), and how far it sinks as it winds up. */
  tall: number;
  sinks: number;
  /** Seconds to wind up. */
  load: number;
  /** How far it throws (m), and how steeply (the climb for each metre along). */
  throws: readonly [number, number];
  steep: number;
}

export const PADS: Record<PadSize, PadSpec> = {
  small: { plate: 2.5, foot: 4.4, tall: 0.62, sinks: 0.3, load: 0.9, throws: [95, 130], steep: 1.05 },
  medium: { plate: 3.4, foot: 5.9, tall: 0.78, sinks: 0.4, load: 1.4, throws: [200, 260], steep: 1 },
  large: { plate: 4.6, foot: 7.8, tall: 0.98, sinks: 0.52, load: 2.2, throws: [370, 460], steep: 0.95 },
};

export interface Pad {
  size: PadSize;
  x: number;
  /** The ground it stands on. */
  y: number;
  z: number;
  /** The way it throws: 0 is +z, and it grows towards +x. */
  heading: number;
  /** The speed it gives (m/s), and where that comes down. */
  speed: readonly [number, number, number];
  lands: readonly [number, number, number];
  seconds: number;
}

/** What placing them needs to know of the land. */
export interface PadLand {
  seed: number;
  surface(x: number, z: number): number;
  roadDistance(x: number, z: number): number;
  nearLake(x: number, z: number, room: number): boolean;
  sites: {
    structuresNear(x: number, z: number, room: number): readonly Structure[];
    cavesNear(x: number, z: number, room?: number): Cave[];
  };
}

export const PAD_CELL = 210;
/** Share of the squares that try for one. */
const SHARE = 0.85;
const TRIES = 36;
/** Most the ground may rise and fall, for each metre it is wide: under one, before it is levelled, and where it throws you. */
const UNEVEN = 0.5;
const LANDING = 0.55;
/** The levelled ground reaches this far past its foot (m), and blends into the hills by so many times that. */
const FLAT = 0.8;
const BLEND = 1.9;
/** It keeps this far from the road (m), but often in sight of it. */
const ROAD = 13;

const opens = (land: PadLand, x: number, z: number, room: number) => land.sites.cavesNear(x, z, CAVE_BOUND + room).some(c => nearOpening(c, x, z, room));

const sizeOf = (h: number): PadSize => (h < 0.34 ? 'small' : h < 0.66 ? 'medium' : 'large');

/** The ground's height for something `reach` wide, or null where it is too uneven. */
function level(land: PadLand, x: number, z: number, reach: number, uneven: number): number | null {
  const mid = land.surface(x, z);
  let top = mid;
  let low = mid;
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const h = land.surface(x + Math.sin(a) * reach, z + Math.cos(a) * reach);
    top = Math.max(top, h);
    low = Math.min(low, h);
  }
  return top - low < reach * uneven ? (top + low) / 2 : null;
}

/** Whether there is an easy way up to it, from two sides at least. */
function reached(land: PadLand, x: number, z: number, y: number, foot: number): boolean {
  let ways = 0;
  for (let k = 0; k < 8 && ways < 2; k++) {
    const a = (k * Math.PI) / 4;
    const off = (r: number) => Math.abs(land.surface(x + Math.sin(a) * r, z + Math.cos(a) * r) - y);
    if (off(foot * 1.6) < foot * 0.2 && off(foot + 11) < 2.6) ways++;
  }
  return ways > 1;
}

/** The arc that comes down `far` metres off, `drop` metres lower. */
export function arc(far: number, drop: number, steep: number): { along: number; up: number; seconds: number } {
  const seconds = Math.sqrt((2 * (far * steep + drop)) / FALL);
  return { along: far / seconds, up: (far * steep) / seconds, seconds };
}

function tryPad(land: PadLand, i: number, j: number, size: PadSize, h: (k: number) => number): Pad | null {
  const spec = PADS[size];
  const x = (i + 0.1 + 0.8 * h(1)) * PAD_CELL;
  const z = (j + 0.1 + 0.8 * h(2)) * PAD_CELL;
  if (Math.abs(land.roadDistance(x, z)) < ROAD + spec.foot || land.nearLake(x, z, spec.foot + 5)) return null;
  // The ground first: that is the cheapest to ask, and says no the most.
  const y = level(land, x, z, spec.foot, UNEVEN);
  if (y === null || !reached(land, x, z, y, spec.foot)) return null;
  if (land.sites.structuresNear(x, z, 130).some(s => Math.hypot(s.x - x, s.z - z) < s.radius * 1.7 + spec.foot + 6)) return null;
  if (opens(land, x, z, spec.foot * 2 + 2)) return null;
  const far = spec.throws[0] + (spec.throws[1] - spec.throws[0]) * h(3);
  const start = y + spec.tall;
  for (let k = 0; k < 6; k++) {
    const heading = (h(4) + k / 6) * Math.PI * 2;
    const [dx, dz] = [Math.sin(heading), Math.cos(heading)];
    const [lx, lz] = [x + dx * far, z + dz * far];
    if (land.nearLake(lx, lz, 16) || opens(land, lx, lz, 16)) continue;
    if (level(land, lx, lz, 9, LANDING) === null) continue;
    if (land.sites.structuresNear(lx, lz, 130).some(s => Math.hypot(s.x - lx, s.z - lz) < s.radius + 18)) continue;
    const ground = land.surface(lx, lz);
    const { along, up, seconds } = arc(far, start - ground, spec.steep);
    if (!(up > 0)) continue;
    // Over every hill on the way.
    let clear = true;
    for (let s = 1; s < 16 && clear; s++) {
      const t = (seconds * s) / 16;
      const over = start + up * t - (FALL / 2) * t * t - land.surface(x + dx * along * t, z + dz * along * t);
      clear = over > Math.min(6, s * 2, (16 - s) * 1.2);
    }
    if (clear) return { size, x, y, z, heading, speed: [dx * along, up, dz * along], lands: [lx, ground, lz], seconds };
  }
  return null;
}

/** The pads of a world, worked out square by square and kept. */
export class Catapults {
  private readonly cells = new Map<number, Pad | null>();

  constructor(private readonly land: PadLand) {}

  padIn(i: number, j: number): Pad | null {
    const key = (i + 0x8000) * 0x10000 + j;
    let pad = this.cells.get(key);
    if (pad === undefined) {
      if (this.cells.size > 600) this.cells.clear();
      this.cells.set(key, (pad = this.plan(i, j)));
    }
    return pad;
  }

  private plan(i: number, j: number): Pad | null {
    const { land } = this;
    if (hash2(i, j, land.seed + 15000) > SHARE) return null;
    // The biggest need the most room: where one finds none, a smaller one may stand.
    const first = PAD_SIZES.indexOf(sizeOf(hash2(i, j, land.seed + 15001)));
    for (let n = 0; n < TRIES; n++) {
      const size = PAD_SIZES[Math.max(0, first - Math.floor((3 * n) / TRIES))]!;
      const pad = tryPad(land, i, j, size, k => hash2(i, j, land.seed + 15010 + n * 20 + k));
      if (pad) return pad;
    }
    return null;
  }

  near(x: number, z: number, room: number): Pad[] {
    const out: Pad[] = [];
    const cell = (v: number) => Math.floor(v / PAD_CELL);
    for (let j = cell(z - room); j <= cell(z + room); j++)
      for (let i = cell(x - room); i <= cell(x + room); i++) {
        const p = this.padIn(i, j);
        if (p && Math.hypot(p.x - x, p.z - z) < room) out.push(p);
      }
    return out;
  }

  /** The ground's height `h` at a place, levelled where one stands. Each keeps well inside its square, so one look will do. */
  levelled(x: number, z: number, h: number): number {
    const p = this.padIn(Math.floor(x / PAD_CELL), Math.floor(z / PAD_CELL));
    if (!p) return h;
    const flat = PADS[p.size].foot + FLAT;
    const [dx, dz] = [x - p.x, z - p.z];
    const far = dx * dx + dz * dz;
    if (far > (flat * BLEND) ** 2) return h;
    const t = Math.min(1, Math.max(0, (flat * BLEND - Math.sqrt(far)) / (flat * (BLEND - 1))));
    return h + (p.y - h) * t * t * (3 - 2 * t);
  }

  /** Whether one covers the ground here, with `more` metres round it. */
  covers(x: number, z: number, more = 0): boolean {
    return this.near(x, z, PADS.large.foot + more).some(p => Math.hypot(p.x - x, p.z - z) < PADS[p.size].foot + more);
  }
}
