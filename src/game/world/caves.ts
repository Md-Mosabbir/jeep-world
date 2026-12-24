/**
 * Cave systems under the land. A way cut into the ground leads down to a mouth;
 * behind it a tunnel forks: one way ends on a ledge high over a great hall,
 * the other goes round and down to its floor. From there a passage drops to a
 * deeper room, a ramp aims at a hole in the roof, and a long tunnel climbs out
 * at a second mouth.
 *
 * Only the ways in are cut into the ground's heights. All else is one shape in
 * three dimensions, `air`: how far a point is from the rock, more than 0 in
 * the open. What is drawn, what is solid and where the camera may go all come
 * from it.
 */
import { hash2 } from '../scene/hash';
import { POOL, TRAITS } from './cave-traits';
import type { Biome } from './biomes';

export const CAVE_CELL = 440;
/** Nothing of a cave is further from its middle than this (m). */
export const CAVE_BOUND = 172;
const SHARE = 0.92;
const TRIES = 200;
/** Where the second mouth may lie in the cave's plan: along, across and which way it looks out (rad). */
const SECOND = [[205, 20, 0], [196, 32, 0.6], [212, 6, -0.4], [180, 40, 1.1], [188, 14, 0.3], [165, 46, 1.5], [214, 30, 0.2]] as const;
/** A tunnel is an arch: its radius, and how high over the floor its middle is. */
const ARCH = 5.9;
const ARCH_UP = 1.9;
const TUNNEL_TALL = ARCH + ARCH_UP;
/** The way cut down to a mouth: its length, half its floor, and how far out its sides reach (m). */
const CUT = { long: 46, half: 6.6, side: 10.5 };
/** Rock over a mouth and over everything else (m). */
const LINTEL = 1.1;
const COVER = 1.6;
const STEEP = 0.27;
/** How far the opened ground reaches out from a mouth, in, and to the sides (m). */
const DOOR = { out: 5, in: 5.5, side: 11.5 };
export const HOLE = 8.5;
const HOLE_RIM = 2.6;
/** The ground made by the cave goes on this much past the opened ground, a touch lower. */
export const APRON = 4;
export const APRON_LOW = 0.07;

export interface CaveLand {
  seed: number;
  surface(x: number, z: number): number;
  roadDistance(x: number, z: number): number;
  biome(x: number, z: number): Biome;
  nearLake(x: number, z: number, room: number): boolean;
}

type P3 = readonly [x: number, y: number, z: number];

/** A mouth: the middle of its sill, and the way in. */
export interface Mouth {
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
  /** The ground where the way down to it starts. */
  top: number;
}

interface Room {
  x: number;
  z: number;
  /** Its floor, and its radii along the cave, across and up. */
  floor: number;
  along: number;
  across: number;
  up: number;
}

export interface Cave {
  /** Its middle, and the way it runs. */
  x: number;
  z: number;
  dx: number;
  dz: number;
  seed: number;
  biome: Biome;
  mouths: readonly [Mouth, Mouth];
  /** Pieces of tunnel floor, end to end. */
  parts: readonly { a: P3; b: P3 }[];
  hall: Room;
  deep: Room;
  hole: { x: number; z: number; ground: number };
  /** The jump up to the hole: where it starts, and the way it goes. */
  jump: { x: number; z: number; dx: number; dz: number };
  /** Which side of its plan the ways round lie. */
  side: 1 | -1;
  /** A hollow in the hall's floor for a lake (m deep), or none. */
  basin: number;
  /** From the lowest floor to the highest ground over it. */
  low: number;
  high: number;
}

export const JUMP = { long: 21, half: 4.6, high: 7.6, curve: 1.3 };

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);

// ------------------------------------------------------------------ planning

export function planCave(land: CaveLand, i: number, j: number): Cave | null {
  const steps = planSteps(land, i, j);
  let s = steps.next();
  while (!s.done) s = steps.next();
  return s.value;
}

/** The same, a few tries at a time. */
export function* planSteps(land: CaveLand, i: number, j: number): Generator<void, Cave | null> {
  if (hash2(i, j, land.seed + 9100) > SHARE) return null;
  for (let n = 0; n < TRIES; n++) {
    if (n % 4 === 3) yield;
    const c = tryCave(land, i, j, k => hash2(i, j, land.seed + 9110 + n * 20 + k));
    if (c) return c;
  }
  return null;
}

function tryCave(land: CaveLand, i: number, j: number, h: (k: number) => number): Cave | null {
  const x = (i + 0.36 + 0.28 * h(1)) * CAVE_CELL;
  const z = (j + 0.36 + 0.28 * h(2)) * CAVE_CELL;
  const turn = h(3) * Math.PI * 2;
  const [dx, dz] = [Math.sin(turn), Math.cos(turn)];
  const side = h(4) < 0.5 ? -1 : 1;
  /** From the cave's own plan (along, across) to the land. */
  const at = (u: number, v: number): [number, number] => {
    const [a, b] = [u - 102, v * side];
    return [x + dx * a + dz * b, z + dz * a - dx * b];
  };
  const mouthA = mouthAt(land, at(0, 0), dx, dz);
  if (!mouthA) return null;
  let mouthB: Mouth | null = null;
  let second: (typeof SECOND)[number] = SECOND[0];
  for (second of SECOND) {
    const [c, s] = [Math.cos(second[2]), Math.sin(second[2]) * side];
    if ((mouthB = mouthAt(land, at(second[0], second[1]), -dx * c - dz * s, -dz * c + dx * s))) break;
  }
  if (!mouthB) return null;

  // The hall lies as high as the land over it allows.
  const lowest = (u: number, v: number, along: number, across: number, r: number) => {
    let low = land.surface(...at(u, v));
    for (let k = 0; k < 12; k++) low = Math.min(low, land.surface(...at(u + along * r * Math.sin((k * Math.PI) / 6), v + across * r * Math.cos((k * Math.PI) / 6))));
    return low;
  };
  const roof = lowest(90, 0, 34, 30, 0.62);
  const floor = Math.min(roof - 19 - COVER, mouthA.y - 11, mouthB.y - 6);
  if (mouthA.y - floor > 23 || mouthB.y - floor > 21) return null;
  const [hx, hz] = at(90, 0);
  const hall: Room = { x: hx, z: hz, floor, along: 35, across: 31, up: 17 };
  // The deepest room goes as far down as the land over it asks for.
  const bottom = Math.min(floor - 9, lowest(172, -38, 20, 19, 0.8) - 14 - COVER);
  const [ex, ez] = at(172, -38);
  const deep: Room = { x: ex, z: ez, floor: bottom, along: 20, across: 19, up: 12 };
  const [ox, oz] = at(101, -13);
  const hole = { x: ox, z: oz, ground: land.surface(ox, oz) };
  if (hole.ground - floor > 40 || Math.abs(land.roadDistance(ox, oz)) < HOLE + 18 || land.nearLake(ox, oz, HOLE + 9)) return null;
  for (let k = 0; k < 6; k++) if (Math.abs(land.surface(ox + Math.sin(k) * 9, oz + Math.cos(k) * 9) - hole.ground) > 4.5) return null;

  const parts: { a: P3; b: P3 }[] = [];
  const path = (...stops: readonly (readonly [u: number, v: number, y: number])[]) => {
    const line = curve(stops);
    for (let k = 1; k < line.length; k++) {
      const [a, b] = [line[k - 1]!, line[k]!];
      const [ax, az] = at(a[0], a[1]);
      const [cx, cz] = at(b[0], b[1]);
      parts.push({ a: [ax, a[2], az], b: [cx, b[2], cz] });
    }
  };
  const [ya, yb] = [mouthA.y, mouthB.y];
  const ledge = floor + 7.5;
  const fork = ya + (ledge - ya) * 0.55;
  path([-9, 0, ya], [2, 0, ya], [28, 5, fork], [60, 1, ledge]);
  path([28, 5, fork], [48, 30, fork + (floor - fork) * 0.32], [80, 43, fork + (floor - fork) * 0.72], [104, 24, floor], [100, 12, floor]);
  path([104, -8, floor], [128, -24, floor + (bottom - floor) * 0.4], [150, -34, floor + (bottom - floor) * 0.88], [168, -38, bottom]);
  const [bu, bv] = second;
  const [bc, bs] = [Math.cos(second[2]), Math.sin(second[2])];
  path([110, 8, floor], [134, 18, floor + (yb - floor) * 0.22], [bu - bc * 32, bv - bs * 32, floor + (yb - floor) * 0.58], [bu - bc * 2, bv - bs * 2, yb], [bu + bc * 9, bv + bs * 9, yb]);
  for (const { a, b } of parts) {
    const run = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (Math.abs(b[1] - a[1]) > run * STEEP) return null;
  }
  // Rock over every tunnel, but for the ends that stick out of the mouths.
  for (const { b } of parts) {
    if ([mouthA, mouthB].some(m => (b[0] - m.x) * m.dx + (b[2] - m.z) * m.dz < 3)) continue;
    for (const [ex2, ez2] of [[0, 0], [dz * 4, -dx * 4], [-dz * 4, dx * 4]] as const) if (land.surface(b[0] + ex2, b[2] + ez2) - b[1] < TUNNEL_TALL + LINTEL) return null;
  }
  const [jx, jz] = at(63, -13);
  const biome = land.biome(hx, hz);
  return {
    x, z, dx, dz, seed: Math.floor(h(5) * 1e6), biome, side, basin: TRAITS[biome].pool ? POOL.depth : 0, mouths: [mouthA, mouthB], parts, hall, deep, hole,
    jump: { x: jx, z: jz, dx, dz }, low: deep.floor, high: Math.max(hole.ground, mouthA.top, mouthB.top, ya + 14, yb + 14) + 5,
  };
}

function mouthAt(land: CaveLand, [x, z]: [number, number], dx: number, dz: number): Mouth | null {
  const point = (along: number, across: number): [number, number] => [x + dx * along + dz * across, z + dz * along - dx * across];
  // Two looks at the land first: most places are too steep, and those say so.
  const top = land.surface(...point(-CUT.long, 0));
  if (Math.abs(top - land.surface(...point(5, 0)) + TUNNEL_TALL + LINTEL) > 0.31 * CUT.long + 3) return null;
  for (const out of [0, -CUT.long / 2, -CUT.long]) {
    const p = point(out, 0);
    if (Math.abs(land.roadDistance(...p)) < CUT.side + 13 || land.nearLake(...p, CUT.side + 5)) return null;
  }
  let over = Infinity;
  for (const a of [1, 5, 9]) for (const s of [-5, 0, 5]) over = Math.min(over, land.surface(...point(a, s)));
  const y = over - TUNNEL_TALL - LINTEL;
  const slope = (top - y) / CUT.long;
  return Math.abs(slope) > 0.31 ? null : { x, y, z, dx, dz, top };
}

/** A smooth line through the stops, in steps of a few metres. */
function curve(stops: readonly (readonly [number, number, number])[]): [number, number, number][] {
  const out: [number, number, number][] = [];
  const get = (k: number) => stops[Math.min(stops.length - 1, Math.max(0, k))]!;
  for (let k = 0; k < stops.length - 1; k++) {
    const [p0, p1, p2, p3] = [get(k - 1), get(k), get(k + 1), get(k + 2)];
    const n = Math.max(2, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 6));
    for (let s = k ? 1 : 0; s <= n; s++) {
      const t = s / n;
      const mix = (d: 0 | 1) =>
        0.5 * (2 * p1[d] + (p2[d] - p0[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t * t + (3 * p1[d] - p0[d] - 3 * p2[d] + p3[d]) * t * t * t);
      // Heights go straight from stop to stop, eased, so no floor dips on the way.
      out.push([mix(0), mix(1), p1[2] + (p2[2] - p1[2]) * t]);
    }
  }
  return out;
}

// ---------------------------------------------------------- the ground above

const inMouth = (m: Mouth, x: number, z: number) => {
  const [ox, oz] = [x - m.x, z - m.z];
  return { along: ox * m.dx + oz * m.dz, across: ox * m.dz - oz * m.dx };
};

/** The ground's height `h` with the ways down to the mouths cut in. */
export function cutGround(c: Cave, x: number, z: number, h: number): number {
  for (const m of c.mouths) {
    const { along, across } = inMouth(m, x, z);
    if (along < -CUT.long || along > 1.2 || Math.abs(across) > CUT.side + 3) continue;
    // Its sides lean back more towards the top end.
    const t = (along + CUT.long) / CUT.long;
    const cut = smooth(CUT.side + 3 * (1 - t), CUT.half, Math.abs(across)) * smooth(1.2, 0, along);
    const floor = m.top + (m.y - m.top) * smooth(0, 1, Math.min(1, t * 0.93 + 0.07)) - 0.02;
    // On a slope it also fills what falls away before the mouth.
    if (cut > 0) h += (floor - h) * cut;
  }
  return h;
}

/** How far (x, z) is outside where the ground is opened: less than 0 where the cave's own ground takes over. */
export function doorway(c: Cave, x: number, z: number): number {
  let d = Math.hypot(x - c.hole.x, z - c.hole.z) - HOLE - HOLE_RIM;
  for (const m of c.mouths) {
    const { along, across } = inMouth(m, x, z);
    d = Math.min(d, Math.max(-DOOR.out - along, along - DOOR.in, Math.abs(across) - DOOR.side));
  }
  return d;
}

/** Whether a way in is within `more` metres: nothing grows or stands here. */
export function nearOpening(c: Cave, x: number, z: number, more: number): boolean {
  if (Math.hypot(x - c.hole.x, z - c.hole.z) < HOLE + HOLE_RIM + more) return true;
  return c.mouths.some(m => {
    const { along, across } = inMouth(m, x, z);
    return along > -CUT.long - more && along < DOOR.in + more && Math.abs(across) < CUT.side + more;
  });
}

// -------------------------------------------------------------- the open air

/** One lump of noise, 0..1, the same for everyone. */
function lattice(x: number, y: number, z: number): number {
  let n = (Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x9e3779b1)) | 0;
  n = Math.imul(n ^ (n >>> 15), 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  return ((n ^ (n >>> 16)) >>> 0) / 0xffffffff;
}
export function noise3(x: number, y: number, z: number): number {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const ease = (t: number) => t * t * (3 - 2 * t);
  const [u, v, w] = [ease(x - i), ease(y - j), ease(z - k)];
  const line = (b: number, c: number) => {
    const a = lattice(i, j + b, k + c);
    return a + (lattice(i + 1, j + b, k + c) - a) * u;
  };
  const [a, b] = [line(0, 0), line(0, 1)];
  const p = a + (line(1, 0) - a) * v;
  return p + (b + (line(1, 1) - b) * v - p) * w;
}

/** Boulders pushed together: 0 in the seams between them, up to 1 on their backs. */
function boulders(x: number, y: number, z: number): number {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  let first = 9;
  let second = 9;
  for (let a = -1; a <= 1; a++)
    for (let b = -1; b <= 1; b++)
      for (let c = -1; c <= 1; c++) {
        const q = lattice(i + a, j + b, k + c);
        const ex = i + a + 0.15 + 0.7 * q - x;
        const ey = j + b + 0.15 + 0.7 * ((q * 57.31) % 1) - y;
        const ez = k + c + 0.15 + 0.7 * ((q * 913.7) % 1) - z;
        const d = ex * ex + ey * ey + ez * ez;
        if (d < first) (second = first), (first = d);
        else if (d < second) second = d;
      }
  return Math.min(1, (Math.sqrt(second) - Math.sqrt(first)) * 1.8);
}

/** How the rock of a biome's caves is shaped: how far it stands out, its layers and the size of its boulders. */
interface Rock {
  out: number;
  layers: number;
  size: number;
}
const ROCKS: Partial<Record<Biome, Rock>> = {
  badlands: { out: 0.9, layers: 1.1, size: 5 },
  desert: { out: 0.5, layers: 1.2, size: 9 },
  snow: { out: 1.5, layers: 0, size: 4.5 },
};
const ROCK: Rock = { out: 1.6, layers: 0.25, size: 4.4 };

function relief(c: Cave, x: number, y: number, z: number): number {
  const r = ROCKS[c.biome] ?? ROCK;
  const far = r.out * boulders(x / r.size, y / (r.size * 0.8), z / r.size) + 0.5 * noise3(x / 2.3, y / 2.3, z / 2.3);
  return r.layers ? far + r.layers * (0.5 + 0.5 * Math.sin((y + 2.5 * noise3(x / 11, y / 11, z / 11)) * 2.2)) : far;
}

/** How high the floor climbs the walls: half-pipes in the sand. */
const BANKS: Partial<Record<Biome, number>> = { desert: 6, snow: 3.4 };

/** From the cave's own plan (along, across) to the land. */
export function planAt(c: Pick<Cave, 'x' | 'z' | 'dx' | 'dz' | 'side'>, u: number, v: number): [number, number] {
  const [a, b] = [u - 102, v * c.side];
  return [c.x + c.dx * a + c.dz * b, c.z + c.dz * a - c.dx * b];
}

const roomAir = (c: Cave, r: Room, x: number, y: number, z: number): [walls: number, floor: number] => {
  const [ox, oz] = [x - r.x, z - r.z];
  const u = (ox * c.dx + oz * c.dz) / r.along;
  const v = (ox * c.dz - oz * c.dx) / r.across;
  const w = (y - r.floor - 2) / r.up;
  const far = Math.sqrt(u * u + v * v + w * w);
  // Gently dished, rising to the walls.
  let floor = r.floor + (BANKS[c.biome] ?? 2.2) * smooth(0.6, 1.05, Math.hypot(u, v));
  if (c.basin && r === c.hall) {
    const [px, pz] = planAt(c, POOL.u, POOL.v);
    floor -= c.basin * smooth(POOL.radius, POOL.radius * 0.6, Math.hypot(x - px, z - pz));
  }
  return [(1 - far) * r.up * 1.25, y - floor];
};

/** How far (x, y, z) is from the cave's rock: more than 0 in the open, near enough true close to it. */
export function air(c: Cave, x: number, y: number, z: number, parts = c.parts): number {
  let walls = -99;
  let d = -99;
  let blended = -99;
  /** The floor nearest under the point. */
  let under = -Infinity;
  const add = (w: number, f: number) => {
    walls = Math.max(walls, w);
    const own = smin(w, f, 0.9);
    blended = d < -90 ? own : smax(blended, own, 1.6);
    d = Math.max(d, own);
  };
  for (const { a, b } of parts) {
    const [ex, ez] = [b[0] - a[0], b[2] - a[2]];
    const t = Math.min(1, Math.max(0, ((x - a[0]) * ex + (z - a[2]) * ez) / (ex * ex + ez * ez)));
    const side = Math.hypot(x - a[0] - ex * t, z - a[2] - ez * t);
    if (side > ARCH + 8) continue;
    const up = y - a[1] - (b[1] - a[1]) * t;
    if (side < ARCH + 2 && up > -1.5) under = Math.max(under, y - up);
    add(ARCH - Math.hypot(side, up - ARCH_UP), up);
  }
  for (const r of [c.hall, c.deep]) add(...roomAir(c, r, x, y, z));
  const shaft = HOLE - Math.hypot(x - c.hole.x, z - c.hole.z);
  if (shaft > -8) add(Math.min(shaft, y - c.hall.floor - 9, c.high + 6 - y), 99);
  if (d > -3 && walls < 4) {
    // The rock stands out from the walls and the roof, and leaves the floor to the wheels.
    if (under === -Infinity) under = (Math.hypot(x - c.deep.x, z - c.deep.z) < Math.hypot(x - c.hall.x, z - c.hall.z) ? c.deep : c.hall).floor;
    const clear = smooth(-0.2, 3.2, y - under);
    // Walls run into each other softly; floors stay where they are.
    d += (blended - d) * smooth(1.5, 4, y - under);
    if (clear > 0 && d >= walls - 1.5) d -= relief(c, x, y, z) * clear;
  }
  const top = jumpTop(c, x, z);
  if (top > -Infinity) d = Math.min(d, y - top);
  return d;
}

/** The height of the jump's back at (x, z), or far below where it isn't. */
function jumpTop(c: Cave, x: number, z: number): number {
  const { jump, hall } = c;
  const [ox, oz] = [x - jump.x, z - jump.z];
  const along = ox * jump.dx + oz * jump.dz;
  const aside = Math.max(0, Math.abs(ox * jump.dz - oz * jump.dx) - JUMP.half);
  if (along < 0 || along > JUMP.long + 3 || aside > 7) return -Infinity;
  // Its sides and its back fall away in rough steps.
  const rough = aside > 0 || along > JUMP.long ? 1.3 * noise3(x / 1.9, z / 1.9, 5) : 0;
  return hall.floor + JUMP.high * Math.min(1, along / JUMP.long) ** JUMP.curve - aside * 1.35 - Math.max(0, along - JUMP.long) * 3 - rough;
}

/** The parts of the tunnels that may matter within `room` metres of a spot. */
/** How far a point is from everything open, the cave and the sky over its openings. `ground` is the cut ground's height there. */
export const open = (c: Cave, x: number, y: number, z: number, ground: number, parts?: Cave['parts']) =>
  Math.max(air(c, x, y, z, parts), y - ground);

export const partsNear = (c: Cave, x: number, z: number, room: number) =>
  c.parts.filter(({ a, b }) => Math.hypot((a[0] + b[0]) / 2 - x, (a[2] + b[2]) / 2 - z) < room + ARCH + 13);
