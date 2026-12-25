/** Where a race runs: safe places, random checkpoints on the way, the start grid, and who is ahead. */
export type Point = readonly [x: number, z: number];

export interface Race {
  id: string;
  /** Start, checkpoints in order, finish. */
  points: Point[];
  /** Friend codes, in their places on the grid. */
  runners: string[];
}

export const GATE = {
  /** Driving within this many metres of a point passes it... */
  radius: 14,
  /** ...but only this close to the ground, so nobody can fly over the whole course. */
  height: 8,
};
/** Metres between checkpoints, about. */
const SPACING = 320;
export const MAX_POINTS = 14;
/** The shortest race worth driving. */
export const MIN_LENGTH = 120;
/** In a race, boost in the air burns this many times faster. */
export const RACE_AIR_BURN = 2.2;

/** What the course needs to know of the world. */
export interface Land {
  height(x: number, z: number): number;
  normalY(x: number, z: number, e?: number): number;
  roadX(z: number): number;
  water(x: number, z: number): { d: number } | null;
  opensNear(x: number, z: number, more: number): boolean;
  sites: { structuresNear(x: number, z: number, room: number): readonly { x: number; z: number; radius: number }[] };
}

export const newRaceId = () => Math.random().toString(36).slice(2);

/** Whether a jeep can stand here: dry, not steep, not in a cave or a building. */
export function isClear(w: Land, x: number, z: number): boolean {
  const lake = w.water(x, z);
  if (lake && lake.d < 1.15) return false;
  if (w.normalY(x, z, 2) < 0.88 || w.opensNear(x, z, 3)) return false;
  return !w.sites.structuresNear(x, z, 45).some(s => Math.hypot(x - s.x, z - s.z) < s.radius + 3);
}

/** The nearest clear place to a point, or the road level with it when there is none about. */
export function clearSpot(w: Land, [x, z]: Point): Point {
  for (let r = 0; r <= 180; r += 5) {
    const n = r === 0 ? 1 : Math.ceil(r / 2);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const at: Point = [x + Math.sin(a) * r, z + Math.cos(a) * r];
      if (isClear(w, ...at)) return at;
    }
  }
  return [w.roadX(z), z];
}

export const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** The heading from one point to another (0 is +z, growing towards +x). */
export const headingTo = (a: Point, b: Point) => Math.atan2(b[0] - a[0], b[1] - a[1]);

/** A course from a to b, with random checkpoints that swing from side to side of the straight line. */
export function planCourse(w: Land, a: Point, b: Point, random: () => number = Math.random): Point[] {
  const from = clearSpot(w, a);
  const to = clearSpot(w, b);
  const length = distance(from, to);
  const n = Math.min(MAX_POINTS - 2, Math.max(1, Math.round(length / SPACING)));
  const gap = length / (n + 1);
  const dx = (to[0] - from[0]) / length;
  const dz = (to[1] - from[1]) / length;
  const points: Point[] = [from];
  let side = random() < 0.5 ? -1 : 1;
  for (let k = 1; k <= n; k++) {
    const along = (k + (random() - 0.5) * 0.4) * gap;
    const off = side * (0.12 + 0.28 * random()) * gap;
    side = -side;
    points.push(clearSpot(w, [from[0] + dx * along + dz * off, from[1] + dz * along - dx * off]));
  }
  return [...points, to];
}

/** Where runner `i` of `n` waits for "go": in a row across the start, facing the first checkpoint. */
export function gridSpot(w: Land, points: readonly Point[], i: number, n: number): { at: Point; heading: number } {
  const [a, b] = [points[0]!, points[1]!];
  const h = headingTo(a, b);
  const off = (i - (n - 1) / 2) * 4;
  const at: Point = [a[0] + Math.cos(h) * off, a[1] - Math.sin(h) * off];
  return { at: isClear(w, ...at) ? at : a, heading: h };
}

/** Whether a jeep at (x, y, z) is in the gate at `p`. */
export const inGate = (w: Land, p: Point, x: number, y: number, z: number) =>
  Math.hypot(x - p[0], z - p[1]) < GATE.radius && y - w.height(x, z) < GATE.height;

export interface Standing {
  code: string;
  /** Points passed, the start included. */
  passed: number;
  /** Finish time, or null while still driving. */
  ms: number | null;
  /** Metres to the next point. */
  left: number;
}

/** First to last: finishers by time, then by points passed, then by who is nearest the next one. */
export const rank = (list: readonly Standing[]): Standing[] =>
  [...list].sort((a, b) => {
    if (a.ms !== null || b.ms !== null) return (a.ms ?? Infinity) - (b.ms ?? Infinity);
    return b.passed - a.passed || a.left - b.left;
  });
