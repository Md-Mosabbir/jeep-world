/**
 * Where the small plants grow: thick over all open ground, in drifts of one
 * kind, from sprouts to giants. Each biome has its own (see biomes.ts).
 */
import { hash2, isGrassy, type World } from '../scene/terrain';
import { SPECS } from './biomes';
import type { PlantKind } from './plants';

export interface Sprout {
  kind: PlantKind;
  x: number;
  z: number;
  scale: number;
  yaw: number;
}

/** One place to try in every square of this many metres. */
const STEP = 4.6;
/** A drift is about this wide. */
const DRIFT = 19;
/** How often a plant in a drift is the drift's own kind. */
const LOYAL = 0.75;

/** From 0.55 to 1.6, small ones being the most common; one in thirty is a giant, up to 2.6. */
export function sproutSize(r: number, rare: number): number {
  return rare > 0.967 ? 1.8 + 0.8 * r : 0.55 + 1.05 * r * r;
}

function choose(kinds: readonly (readonly [PlantKind, number])[], r: number): PlantKind {
  let left = r * kinds.reduce((n, [, share]) => n + share, 0);
  for (const [kind, share] of kinds) if ((left -= share) <= 0) return kind;
  return kinds[0]![0];
}

export function planFlora(world: World, cx: number, cz: number, size: number, density: number): Sprout[] {
  const out: Sprout[] = [];
  const x0 = cx * size;
  const z0 = cz * size;
  for (let j = Math.floor(z0 / STEP); j <= (z0 + size) / STEP; j++)
    for (let i = Math.floor(x0 / STEP); i <= (x0 + size) / STEP; i++) {
      const r = (k: number) => hash2(i, j, world.seed + 12011 + k * 577);
      const x = (i + r(1)) * STEP;
      const z = (j + r(2)) * STEP;
      // Each square's plant belongs to the one chunk it stands on.
      if (x < x0 || x >= x0 + size || z < z0 || z >= z0 + size) continue;
      const { flora, bloom } = SPECS[world.biome(x, z)];
      if (r(3) > bloom * density) continue;
      if (!world.canGrow(x, z) || !isGrassy(world.ground(x, z, world.normalY(x, z, 1.5)))) continue;
      const woods = world.forest(x, z) > 0.55;
      const kinds = flora.filter(([, , where]) => !where || (where === 'woods') === woods).map(([kind, share]) => [kind, share] as const);
      if (!kinds.length) continue;
      // The drift's number, with a ragged edge.
      const di = Math.floor((x + (r(4) - 0.5) * 7) / DRIFT);
      const dj = Math.floor((z + (r(5) - 0.5) * 7) / DRIFT);
      const kind = choose(kinds, r(6) < LOYAL ? hash2(di, dj, world.seed + 12907) : r(7));
      out.push({ kind, x, z, scale: sproutSize(r(8), r(9)), yaw: r(10) * Math.PI * 2 });
    }
  return out;
}
