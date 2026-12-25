/**
 * Things to play with: big footballs lying about the land, and the pins and
 * ball of the bowling alleys. Only where they start is worked out here, from
 * the seed, so friends find the same ones (see physics/toys.ts for how they move).
 */
import { hash2 } from '../scene/hash';
import type { Structure } from './sites';

export const FOOTBALL_RADIUS = 1.65;
const CELL = 150;

export interface ToyLand {
  seed: number;
  roadX(z: number): number;
  canGrow(x: number, z: number): boolean;
  normalY(x: number, z: number, e?: number): number;
  waterLevel(x: number, z: number): number;
  sites: { structuresNear(x: number, z: number, room: number): readonly Structure[] };
}

export interface Football {
  /** The same for everyone in this world. */
  id: string;
  x: number;
  z: number;
}

/** The football of one square of land, if it has one. More of them lie near the road. */
export function footballIn(land: ToyLand, i: number, j: number): Football | null {
  const h = (k: number) => hash2(i, j, land.seed + 31000 + k);
  const z0 = (j + 0.5) * CELL;
  const beside = Math.abs(land.roadX(z0) - (i + 0.5) * CELL) < CELL / 2;
  if (h(0) > (beside ? 0.8 : 0.45)) return null;
  for (let k = 0; k < 5; k++) {
    const z = (j + 0.1 + 0.8 * h(k * 3 + 1)) * CELL;
    const x = beside ? land.roadX(z) + (h(k * 3 + 2) < 0.5 ? -1 : 1) * (9 + 16 * h(k * 3 + 3)) : (i + 0.1 + 0.8 * h(k * 3 + 2)) * CELL;
    if (!land.canGrow(x, z) || land.normalY(x, z, 2) < 0.95 || land.waterLevel(x, z) > -Infinity) continue;
    return { id: `${i},${j}`, x, z };
  }
  return null;
}

export function footballsNear(land: ToyLand, x: number, z: number, room: number): Football[] {
  const out: Football[] = [];
  for (let j = Math.floor((z - room) / CELL); j <= Math.floor((z + room) / CELL); j++)
    for (let i = Math.floor((x - room) / CELL); i <= Math.floor((x + room) / CELL); i++) {
      const b = footballIn(land, i, j);
      if (b && Math.hypot(b.x - x, b.z - z) < room) out.push(b);
    }
  return out;
}

/** The bowling alley, in its own frame: it runs along z, the jeep comes from -z. */
export const ALLEY = {
  length: 40,
  half: 4.2,
  /** Height of the boards over the ground. */
  floor: 0.16,
  /** Ten pins: the head one is here, the rows go back from it. */
  head: 11,
  row: 1.35,
  across: 1.55,
  ball: { z: -9, radius: 1.1 },
  pin: { height: 2.5, radius: 0.42 },
} as const;

/** Where the ten pins stand, in the alley's frame. */
export const PIN_SPOTS: readonly (readonly [number, number])[] = Array.from({ length: 4 }, (_, row) =>
  Array.from({ length: row + 1 }, (_, i) => [(i - row / 2) * ALLEY.across, ALLEY.head + row * ALLEY.row] as const),
).flat();

/** What to call out when this many pins are down. */
export const callOf = (down: number): string =>
  down === 10 ? 'STRIKE!' : down === 0 ? 'Gutter ball!' : down === 1 ? '1 pin down' : `${down} pins down`;
