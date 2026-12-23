/**
 * Biomes: what the land looks like and what stands on it, picked by two slow
 * noises (warm or cold, wet or dry). Neighbouring biomes blend, so the hills
 * and colours change over a stretch and not on a line. The road's own height
 * never changes with the biome, so it stays drivable everywhere.
 */
import { linear } from '../scene/palette';
import type { PlantKind } from './plants';

export const BIOMES = ['meadow', 'desert', 'snow', 'badlands', 'glowwood'] as const;
export type Biome = (typeof BIOMES)[number];
type RGB = [number, number, number];

export interface BiomeSpec {
  name: string;
  /** Where it sits: x is warmth, y is wetness, both about -1..1. */
  climate: readonly [number, number];
  floor: RGB;
  rock: RGB;
  rockDark: RGB;
  /** Its grass: two colours that grow in patches, and its height on short and on tall ground. 1 is Bruno's. */
  grass: { colour: RGB; patch: RGB; height: readonly [number, number] };
  /** What its open ground is called (see Ground in terrain.ts). */
  ground: 'grass' | 'sand' | 'snow' | 'clay' | 'moss';
  /** Snow lying all year, 0..1. */
  snow: number;
  /** Share of the meadow's trees, bushes and white flowers (Bruno's) that grow here. */
  green: number;
  /** Its own trees and big things, and the chance of each on an 8 m square. */
  plants: readonly (readonly [PlantKind, number])[];
  /** Its small plants, how common each is, and whether it grows only in woods or only in the open. */
  flora: readonly (readonly [PlantKind, number, ('woods' | 'open')?])[];
  /** How thick the small plants stand (0..1). */
  bloom: number;
  /** Its loose stones. */
  rocks: readonly PlantKind[];
}

const hex = (h: number) => linear(h) as RGB;

export const SPECS: Record<Biome, BiomeSpec> = {
  meadow: {
    name: 'Meadow',
    climate: [0, 0.05],
    floor: hex(0xb8b62e),
    rock: hex(0xa1978c),
    rockDark: hex(0x7c736a),
    grass: { colour: hex(0xb8b62e), patch: hex(0xb8b62e), height: [0.5, 1.9] },
    ground: 'grass',
    snow: 0,
    green: 1,
    plants: [],
    flora: [
      ['poppies', 3, 'open'], ['lilies', 2, 'open'], ['daisies', 3, 'open'], ['violets', 2, 'open'], ['reeds', 2, 'open'],
      ['clover', 2], ['nightLilies', 1], ['ferns', 4, 'woods'], ['toadstools', 3, 'woods'], ['boletes', 2, 'woods'],
    ],
    bloom: 0.26,
    rocks: ['rock1', 'rock2', 'rock3'],
  },
  desert: {
    name: 'Desert',
    climate: [0.62, -0.3],
    floor: hex(0xf2cf85),
    rock: hex(0xd9a35f),
    rockDark: hex(0xb97f48),
    grass: { colour: hex(0xe3bf5a), patch: hex(0xa9ad4c), height: [0.45, 1.7] },
    ground: 'sand',
    snow: 0,
    green: 0,
    plants: [['cactus', 0.07], ['paleTree', 0.02]],
    flora: [['strawGrass', 4], ['agaves', 2], ['aloes', 2], ['desertBloom', 2]],
    bloom: 0.2,
    rocks: ['sandstone1', 'sandstone2', 'sandstone3'],
  },
  snow: {
    name: 'Snowfield',
    climate: [-0.6, 0.15],
    floor: hex(0xe9f0f7),
    rock: hex(0x8f9bb0),
    rockDark: hex(0x67738a),
    grass: { colour: hex(0xdceaf0), patch: hex(0x9cc7bd), height: [0.4, 1.4] },
    ground: 'snow',
    snow: 1,
    green: 0,
    plants: [['pine', 0.09], ['pineTall', 0.06], ['iceCrystals', 0.02]],
    flora: [['snowdrops', 3], ['frostFerns', 3], ['frozenReeds', 3]],
    bloom: 0.22,
    rocks: ['snowRock1', 'snowRock2', 'snowRock3'],
  },
  badlands: {
    name: 'Badlands',
    climate: [0.2, -0.62],
    floor: hex(0xd97a45),
    rock: hex(0xc95f38),
    rockDark: hex(0x8e3b2c),
    grass: { colour: hex(0xe2963f), patch: hex(0xb8442c), height: [0.4, 1.6] },
    ground: 'clay',
    snow: 0,
    green: 0,
    plants: [['pillar', 0.035], ['deadPine', 0.04], ['twistedTree', 0.018]],
    flora: [['emberGrass', 4], ['torchLilies', 3], ['redAgaves', 2]],
    bloom: 0.22,
    rocks: ['redRock1', 'redRock2', 'redRock3'],
  },
  glowwood: {
    name: 'Glow Wood',
    climate: [0.05, 0.66],
    floor: hex(0x3f7f72),
    rock: hex(0x6b5b8c),
    rockDark: hex(0x47386b),
    grass: { colour: hex(0x3fb08f), patch: hex(0x8f63d6), height: [0.7, 2.2] },
    ground: 'moss',
    snow: 0,
    green: 0.12,
    plants: [['bigMushroom', 0.065], ['crystals', 0.03], ['roseCrystals', 0.03]],
    flora: [['deepFerns', 4], ['inkCaps', 3], ['glowLilies', 2], ['nightViolets', 2]],
    bloom: 0.26,
    rocks: ['rock1', 'rock2', 'rock3'],
  },
};

export type Weights = Record<Biome, number>;

/** How strongly each biome counts at a climate; they add up to 1. */
export function weigh(warm: number, wet: number): Weights {
  const out = {} as Weights;
  let sum = 0;
  for (const b of BIOMES) {
    const [cw, ch] = SPECS[b].climate;
    out[b] = Math.exp(-((warm - cw) ** 2 + (wet - ch) ** 2) * 32);
    sum += out[b];
  }
  for (const b of BIOMES) out[b] /= sum || 1;
  return out;
}

export function strongest(w: Weights): Biome {
  let best: Biome = 'meadow';
  for (const b of BIOMES) if (w[b] > w[best]) best = b;
  return best;
}

/** A colour of each biome, mixed by weight. */
export function mixColour(w: Weights, key: 'floor' | 'rock' | 'rockDark'): RGB {
  const out: RGB = [0, 0, 0];
  for (const b of BIOMES) {
    if (w[b] < 0.01) continue;
    const c = SPECS[b][key];
    for (let i = 0; i < 3; i++) out[i]! += c[i]! * w[b];
  }
  return out;
}

/** The tallest any grass gets. */
export const GRASS_TALLEST = Math.max(...BIOMES.map(b => SPECS[b].grass.height[1]));

/** The grass at a climate: `patch` (0..1) of the way to its second colour, `tall` (0..1) of the way to its full height. */
export function mixGrass(w: Weights, patch: number, tall: number): { colour: RGB; height: number } {
  const colour: RGB = [0, 0, 0];
  let height = 0;
  for (const b of BIOMES) {
    if (w[b] < 0.01) continue;
    const g = SPECS[b].grass;
    for (let i = 0; i < 3; i++) colour[i]! += (g.colour[i]! + (g.patch[i]! - g.colour[i]!) * patch) * w[b];
    height += (g.height[0] + (g.height[1] - g.height[0]) * tall) * w[b];
  }
  return { colour, height };
}
