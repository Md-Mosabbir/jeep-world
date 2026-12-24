/**
 * Level footing for things that can't lean with the hill: how uneven the ground
 * under them is, a flatter spot near by when it is too uneven, and how deep to
 * set them so that no side hangs in the air.
 */
import type { KitKind, Placement } from './kit';
import { APRONS } from '../world/grounds';
import type { World } from './terrain';

/** For each kind: how far it reaches from its middle, and the most the ground under it may rise and fall (m). */
const FOOT: Partial<Record<KitKind, readonly [reach: number, uneven: number]>> = {
  log: [1.3, 0.7],
  stump: [0.5, 1],
  hay: [1, 0.5],
  windPump: [2.6, 1],
  camp: [3, 0.8],
  stones: [4.2, 1.4],
  windmill: [2, 1],
  bench: [1, 0.5],
  bricks: [1.7, 0.7],
  crates: [1.5, 0.7],
  cones: [3.4, 0.7],
  outhouse: [0.8, 0.5],
  lanterns: [3, 1.2],
  stand: [3, 0.9],
  basalt: [1.8, 2],
  basaltWide: [2.5, 2.5],
  turbine: [1.6, 1.6],
  lighthouse: [3, 2],
};

/** A circle that something big already stands on. */
export interface Taken {
  x: number;
  z: number;
  room: number;
}

export const takenBy = (places: readonly Placement[]): Taken[] =>
  places.flatMap((p) => (FOOT[p.kind] ? [{ x: p.x, z: p.z, room: FOOT[p.kind]![0] * p.scale }] : []));

/** Whether a thing `reach` wide from its middle would stand in one of them. */
export const isTaken = (taken: readonly Taken[], x: number, z: number, reach: number) =>
  taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.room + reach);

/** How far the ground lies under and over the middle of a circle, at most. */
export function unevenness(world: World, x: number, z: number, reach: number): { drop: number; rise: number } {
  const mid = world.height(x, z);
  let drop = 0;
  let rise = 0;
  // Round its edge, and round half way in.
  for (let k = 0; k < 12; k++) {
    const edge = k < 8;
    const a = edge ? (k * Math.PI) / 4 : (k * Math.PI) / 2;
    const r = edge ? reach : reach / 2;
    const h = world.height(x + Math.sin(a) * r, z + Math.cos(a) * r) - mid;
    drop = Math.max(drop, -h);
    rise = Math.max(rise, h);
  }
  return { drop, rise };
}

/**
 * The same thing on good footing: deeper in the ground, or a few metres away
 * where that is flatter. Null when there is no such spot in its square.
 */
export function settle(world: World, p: Placement, size: number): Placement | null {
  const foot = FOOT[p.kind];
  if (!foot) return p;
  const reach = foot[0] * p.scale;
  const fits = (x: number, z: number) => {
    const { drop, rise } = unevenness(world, x, z, reach);
    if (drop + rise > foot[1] * p.scale) return null;
    // What brings its own floor lies on the highest ground under it, and the floor reaches down to the rest.
    return { ...p, x, z, sink: p.kind in APRONS ? -rise / p.scale : p.sink + drop / p.scale };
  };
  const here = fits(p.x, p.z);
  if (here) return here;
  const away = Math.abs(world.roadDistance(p.x, p.z));
  for (const r of [3, 6, 10, 15, 21])
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      const x = p.x + Math.sin(a) * r;
      const z = p.z + Math.cos(a) * r;
      // In the same square, no nearer to the road, and still on ground where things may stand.
      if (Math.floor(x / size) !== Math.floor(p.x / size) || Math.floor(z / size) !== Math.floor(p.z / size)) continue;
      if (Math.abs(world.roadDistance(x, z)) < away - 1 || !world.canGrow(x, z)) continue;
      const there = fits(x, z);
      if (there) return there;
    }
  return null;
}
