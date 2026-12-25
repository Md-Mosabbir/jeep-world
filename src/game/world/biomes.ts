/**
 * Biomes: what the land looks like and what stands on it, picked by two slow
 * noises (warm or cold, wet or dry). Neighbouring biomes blend, so the hills
 * and colours change over a stretch and not on a line. The road's own height
 * never changes with the biome, so it stays drivable everywhere.
 */
import { linear } from '../scene/palette';
import type { TreeKind } from '../scene/foliage';
import type { PlantKind } from './plants';

export const BIOMES = [
  'meadow', 'desert', 'snow', 'badlands', 'glowwood',
  'blossom', 'jade', 'hollow', 'ember', 'cinder', 'cloudsea', 'hushwood', 'hayfield',
] as const;
export type Biome = (typeof BIOMES)[number];
type RGB = [number, number, number];

export interface BiomeSpec {
  name: string;
  /** Where it sits: x is warmth, y is wetness, both about -1..1. */
  climate: readonly [number, number];
  floor: RGB;
  rock: RGB;
  rockDark: RGB;
  /** The packed earth of its road and shores; Bruno's orange dirt unless it has its own. */
  road?: RGB;
  /** The bed of its lakes, where it is shallow and where it is deep. */
  water?: readonly [RGB, RGB];
  /** Its water's own light (0..1), and whether it is lava (0 or 1). */
  shine?: readonly [glow: number, lava: 0 | 1];
  /** Its own air, over the time of day's. */
  air?: Air;
  /** Its grass: two colours that grow in patches, and its height on short, medium and tall ground. 1 is Bruno's. */
  grass: { colour: RGB; patch: RGB; height: readonly [number, number, number] };
  /** What its open ground is called (see Ground in terrain.ts). */
  ground: 'grass' | 'sand' | 'snow' | 'clay' | 'moss';
  /** Snow lying all year, 0..1. */
  snow: number;
  /** Share of the meadow's bushes and white flowers (Bruno's) that grow here. */
  green: number;
  /** Its woods: which trees, and how thick next to the meadow's. */
  trees: { share: number; kinds: readonly TreeKind[] };
  /** Its own trees and big things, and the chance of each on an 8 m square. */
  plants: readonly (readonly [PlantKind, number])[];
  /** Its small plants, how common each is, and whether it grows only in woods or only in the open. */
  flora: readonly (readonly [PlantKind, number, ('woods' | 'open')?])[];
  /** How thick the small plants stand (0..1). */
  bloom: number;
  /** Its loose stones. */
  rocks: readonly PlantKind[];
}

/** Sky and fog colours of a place, how strongly they show (0..1), and how much of night it always has (0..1). */
export interface Air {
  skyTop: RGB;
  horizon: RGB;
  fog: RGB;
  fogB: RGB;
  amount: number;
  dark?: number;
}

const hex = (h: number) => linear(h) as RGB;

const air = (skyTop: number, horizon: number, fog: number, fogB: number, amount: number, dark = 0): Air =>
  ({ skyTop: hex(skyTop), horizon: hex(horizon), fog: hex(fog), fogB: hex(fogB), amount, dark });
const DIRT = hex(0xffa94e);
const LAKE = [hex(0x5bc2b9), hex(0x13375f)] as const;
const BRUNOS = ['oak', 'oak', 'birch', 'birch', 'cherry'] as const;
const NONE = { share: 0, kinds: BRUNOS } as const;

export const SPECS: Record<Biome, BiomeSpec> = {
  meadow: {
    name: 'Meadow',
    climate: [0, 0.05],
    floor: hex(0xb8b62e),
    rock: hex(0xa1978c),
    rockDark: hex(0x7c736a),
    grass: { colour: hex(0xb8b62e), patch: hex(0xb8b62e), height: [0.8, 1.8, 4] },
    ground: 'grass',
    snow: 0,
    green: 1,
    trees: { share: 1, kinds: BRUNOS },
    plants: [['giantAgaric', 0.007], ['giantBolete', 0.007]],
    flora: [
      ['poppies', 3, 'open'], ['lilies', 2, 'open'], ['daisies', 3, 'open'], ['violets', 2, 'open'], ['reeds', 2, 'open'],
      ['clover', 2], ['nightLilies', 1], ['ferns', 4, 'woods'], ['toadstools', 3, 'woods'], ['boletes', 2, 'woods'],
    ],
    bloom: 0.26,
    rocks: ['rock1', 'rock2', 'rock3'],
  },
  desert: {
    name: 'Desert',
    climate: [0.5, -0.2],
    floor: hex(0xf2cf85),
    rock: hex(0xd9a35f),
    rockDark: hex(0xb97f48),
    water: [hex(0x6ff0dc), hex(0x0f8fb0)],
    grass: { colour: hex(0xe3bf5a), patch: hex(0xa9ad4c), height: [0.7, 1.5, 3.2] },
    ground: 'sand',
    snow: 0,
    green: 0,
    trees: NONE,
    plants: [['cactus', 0.07], ['paleTree', 0.02]],
    flora: [['strawGrass', 4], ['agaves', 2], ['aloes', 2], ['desertBloom', 2]],
    bloom: 0.2,
    rocks: ['sandstone1', 'sandstone2', 'sandstone3'],
  },
  snow: {
    name: 'Snowfield',
    climate: [-0.58, 0.12],
    floor: hex(0xe9f0f7),
    rock: hex(0x8f9bb0),
    rockDark: hex(0x67738a),
    water: [hex(0x63cdf5), hex(0x1c63c0)],
    grass: { colour: hex(0xdceaf0), patch: hex(0x9cc7bd), height: [0.65, 1.4, 2.9] },
    ground: 'snow',
    snow: 1,
    green: 0,
    trees: NONE,
    plants: [['pine', 0.09], ['pineTall', 0.06], ['iceCrystals', 0.02]],
    flora: [['snowdrops', 3], ['frostFerns', 3], ['frozenReeds', 3]],
    bloom: 0.22,
    rocks: ['snowRock1', 'snowRock2', 'snowRock3'],
  },
  badlands: {
    name: 'Badlands',
    climate: [0.22, -0.5],
    floor: hex(0xd97a45),
    rock: hex(0xc95f38),
    rockDark: hex(0x8e3b2c),
    water: [hex(0xd8f06a), hex(0x2f9c6a)],
    shine: [0.18, 0],
    grass: { colour: hex(0xe2963f), patch: hex(0xb8442c), height: [0.7, 1.5, 3.4] },
    ground: 'clay',
    snow: 0,
    green: 0,
    trees: NONE,
    plants: [['pillar', 0.035], ['deadPine', 0.04], ['twistedTree', 0.018]],
    flora: [['emberGrass', 4], ['torchLilies', 3], ['redAgaves', 2]],
    bloom: 0.22,
    rocks: ['redRock1', 'redRock2', 'redRock3'],
  },
  glowwood: {
    name: 'Glow Wood',
    climate: [0.02, 0.62],
    floor: hex(0x3f7f72),
    rock: hex(0x6b5b8c),
    rockDark: hex(0x47386b),
    water: [hex(0x3df5d0), hex(0x5a2bd6)],
    shine: [0.55, 0],
    grass: { colour: hex(0x3fb08f), patch: hex(0x8f63d6), height: [0.95, 2, 4.2] },
    ground: 'moss',
    snow: 0,
    green: 0.12,
    trees: { share: 0.12, kinds: BRUNOS },
    plants: [['bigMushroom', 0.05], ['twinCaps', 0.018], ['moonBell', 0.022], ['crystals', 0.03], ['roseCrystals', 0.03]],
    flora: [['deepFerns', 4], ['inkCaps', 3], ['glowLilies', 2], ['nightViolets', 2]],
    bloom: 0.26,
    rocks: ['rock1', 'rock2', 'rock3'],
  },
  // --- The far lands. Their moods come from the worlds people dream of: cherry hills,
  // --- a green-skied planet, the void past the end, a burning underworld, a land over the clouds.
  blossom: {
    name: 'Blossom Hills',
    climate: [0.27, 0.3],
    floor: hex(0xe7a9c6),
    rock: hex(0xa7a3ad),
    rockDark: hex(0x6b6472),
    water: [hex(0xffb3dc), hex(0xb45ad0)],
    shine: [0.12, 0],
    road: hex(0xf0cfa6),
    air: air(0x7ba4ff, 0xffe3ee, 0xffc4e4, 0xa9b8ff, 0.7),
    grass: { colour: hex(0xf29aca), patch: hex(0xb6db61), height: [0.75, 1.6, 3.2] },
    ground: 'moss',
    snow: 0,
    green: 0,
    trees: { share: 1.5, kinds: ['blossom'] },
    plants: [['stoneLantern', 0.018], ['blushParasol', 0.012]],
    flora: [['petalPoppies', 4], ['whiteIris', 3], ['blushClover', 2]],
    bloom: 0.26,
    rocks: ['rock1', 'rock2', 'rock3'],
  },
  jade: {
    name: 'Jade Isles',
    climate: [-0.27, 0.36],
    floor: hex(0x3e8f9a),
    rock: hex(0xa8926f),
    rockDark: hex(0x6e6450),
    water: [hex(0x8dffb0), hex(0x0f9d78)],
    shine: [0.2, 0],
    road: hex(0xd8c08e),
    air: air(0x5fc46a, 0xe2f6b4, 0xa8e89a, 0x4fb58a, 0.92),
    grass: { colour: hex(0x2f86ad), patch: hex(0x4fb8b0), height: [0.8, 1.7, 3.4] },
    ground: 'moss',
    snow: 0,
    green: 0,
    trees: { share: 0.55, kinds: ['jade', 'jade', 'jadeTwin'] },
    plants: [['rockStack', 0.045]],
    flora: [['tealFerns', 3], ['jadeReeds', 3], ['sunSpires', 2]],
    bloom: 0.2,
    rocks: ['tanRock1', 'tanRock2', 'tanRock3'],
  },
  hollow: {
    name: 'Hollow Isles',
    climate: [-0.42, -0.3],
    floor: hex(0xdcdf9e),
    rock: hex(0xcfc98f),
    rockDark: hex(0x7d7760),
    water: [hex(0xd46bff), hex(0x3a0a78)],
    shine: [0.6, 0],
    road: hex(0xf4f3c8),
    air: air(0x05030c, 0x4a2f63, 0x3a2a4c, 0x1a1030, 0.97, 0.85),
    grass: { colour: hex(0xa27aa4), patch: hex(0xd8d58c), height: [0.65, 1.4, 3] },
    ground: 'sand',
    snow: 0,
    green: 0,
    trees: NONE,
    plants: [['voidCoral', 0.075], ['monolith', 0.012]],
    flora: [['voidLilies', 3], ['violetWisps', 4], ['voidShards', 1]],
    bloom: 0.2,
    rocks: ['paleStone1', 'paleStone2'],
  },
  ember: {
    name: 'Ember Thicket',
    climate: [0.56, 0.14],
    floor: hex(0x7c2626),
    rock: hex(0x8a3434),
    rockDark: hex(0x3a2229),
    water: [hex(0xffd24a), hex(0xf0481a)],
    shine: [1, 1],
    road: hex(0xb8644a),
    air: air(0x5a1420, 0xc2503a, 0x8a2020, 0x4a0c1c, 0.9, 0.35),
    grass: { colour: hex(0xb01238), patch: hex(0xe0522a), height: [0.8, 1.8, 3.8] },
    ground: 'clay',
    snow: 0,
    green: 0,
    trees: NONE,
    plants: [['crimsonAgaric', 0.04], ['crimsonParasol', 0.032], ['emberBell', 0.02], ['basaltWide', 0.01]],
    flora: [['crimsonFerns', 4], ['emberCaps', 3], ['fireLilies', 2]],
    bloom: 0.26,
    rocks: ['emberRock1', 'emberRock2'],
  },
  cinder: {
    name: 'Cinder Organ',
    climate: [-0.1, -0.36],
    floor: hex(0x5a5860),
    rock: hex(0x6a6670),
    rockDark: hex(0x2f2c34),
    water: [hex(0xff9a3c), hex(0xd8381a)],
    shine: [1, 1],
    road: hex(0xa8a0a0),
    air: air(0x6c6478, 0xd9a08a, 0x8a7f90, 0xb06a5a, 0.8),
    grass: { colour: hex(0x9a9490), patch: hex(0xc8703c), height: [0.65, 1.4, 2.9] },
    ground: 'clay',
    snow: 0,
    green: 0,
    trees: NONE,
    plants: [['organPipes', 0.08], ['basalt', 0.03], ['basaltWide', 0.03]],
    flora: [['ashGrass', 4], ['lavaLilies', 2], ['greyAloes', 2]],
    bloom: 0.2,
    rocks: ['darkRock1', 'darkRock2'],
  },
  cloudsea: {
    name: 'Gilded Cloudsea',
    climate: [0.46, 0.5],
    floor: hex(0xf6d873),
    rock: hex(0xfff0cc),
    rockDark: hex(0xe0ab62),
    water: [hex(0xf3e4ff), hex(0x8f9dff)],
    shine: [0.2, 0],
    road: hex(0xfff6de),
    air: air(0xf2a9c4, 0xfff0c2, 0xffe2b0, 0xf6b6d0, 0.88),
    grass: { colour: hex(0xffdd7c), patch: hex(0xfff0c0), height: [0.75, 1.6, 3.2] },
    ground: 'sand',
    snow: 0,
    green: 0,
    trees: { share: 0.7, kinds: ['gilded'] },
    plants: [['cloudHeap', 0.075]],
    flora: [['goldLilies', 3], ['pearlViolets', 3], ['sunReeds', 3]],
    bloom: 0.26,
    rocks: ['creamRock1', 'creamRock2'],
  },
  hushwood: {
    name: 'Hushwood',
    climate: [-0.4, 0.6],
    floor: hex(0x7c857c),
    rock: hex(0xa9a9a4),
    rockDark: hex(0x62645a),
    water: [hex(0x7fd6c8), hex(0x2a4d6e)],
    shine: [0.1, 0],
    road: hex(0xcfc7b6),
    air: air(0x9aa6b0, 0xdfe4de, 0xc4cec8, 0x9aa4b4, 0.85),
    grass: { colour: hex(0x8a9682), patch: hex(0xb8bca0), height: [0.95, 2, 4] },
    ground: 'moss',
    snow: 0,
    green: 0,
    trees: { share: 1.7, kinds: ['pale'] },
    plants: [['ghostHat', 0.035], ['ghostBell', 0.02]],
    flora: [['ghostLilies', 2], ['ashFerns', 4], ['paleCaps', 3, 'woods'], ['mourningViolets', 2]],
    bloom: 0.26,
    rocks: ['rock1', 'rock2', 'rock3'],
  },
  hayfield: {
    name: 'Golden Hayfield',
    climate: [0.21, -0.12],
    floor: hex(0xecc344),
    rock: hex(0xb39b7c),
    rockDark: hex(0x8a765e),
    air: air(0x4aa3e0, 0xffe3a6, 0xffd98f, 0xf2b45c, 0.45),
    grass: { colour: hex(0xffe03a), patch: hex(0xf7b928), height: [1.1, 2.3, 4] },
    ground: 'grass',
    snow: 0,
    green: 0.1,
    trees: { share: 0.12, kinds: BRUNOS },
    plants: [],
    flora: [['wheat', 6], ['fieldPoppies', 3], ['cornflowers', 2]],
    bloom: 0.3,
    rocks: ['tanRock1', 'tanRock2'],
  },
};

export type Weights = Record<Biome, number>;

const CLIMATES = Float64Array.from(BIOMES.flatMap(b => SPECS[b].climate));
const scratch = new Float64Array(BIOMES.length);
/** All the names from the start, in one order, so that every answer has the same shape: far quicker to read. */
const NOWHERE = Object.fromEntries(BIOMES.map(b => [b, 0])) as Weights;

/** How strongly each biome counts at a climate; they add up to 1. */
export function weigh(warm: number, wet: number): Weights {
  let sum = 0;
  for (let i = 0; i < scratch.length; i++) {
    const a = warm - CLIMATES[i * 2]!;
    const b = wet - CLIMATES[i * 2 + 1]!;
    sum += scratch[i] = Math.exp(-(a * a + b * b) * 60);
  }
  const out = { ...NOWHERE };
  for (let i = 0; i < scratch.length; i++) out[BIOMES[i]!] = scratch[i]! / (sum || 1);
  return out;
}

export function strongest(w: Weights): Biome {
  let best: Biome = 'meadow';
  for (const b of BIOMES) if (w[b] > w[best]) best = b;
  return best;
}

function mix(w: Weights, of: (s: BiomeSpec) => RGB): RGB {
  const out: RGB = [0, 0, 0];
  for (const b of BIOMES) {
    if (w[b] < 0.01) continue;
    const c = of(SPECS[b]);
    for (let i = 0; i < 3; i++) out[i]! += c[i]! * w[b];
  }
  return out;
}

/** A colour of each biome, mixed by weight. */
export const mixColour = (w: Weights, key: 'floor' | 'rock' | 'rockDark' | 'road'): RGB => mix(w, s => s[key] ?? DIRT);
/** The lake bed's colour: 0 shallow, 1 deep. */
export const mixLake = (w: Weights, deep: 0 | 1): RGB => mix(w, s => (s.water ?? LAKE)[deep]);

/** The colour, own light and heat of its water, mixed by weight. */
export function mixWater(w: Weights): { tint: RGB; glow: number; lava: number } {
  const [glow, lava] = mix(w, s => [...(s.shine ?? [0, 0]), 0] as RGB);
  return { tint: mixLake(w, 0), glow, lava };
}

/** The air at a place: every colour already times its strength, so the caller only mixes once. */
export function mixAir(w: Weights): Air {
  const show = (key: 'skyTop' | 'horizon' | 'fog' | 'fogB') => mix(w, s => (s.air ? (s.air[key].map(v => v * s.air!.amount) as RGB) : [0, 0, 0]));
  let amount = 0;
  let dark = 0;
  for (const b of BIOMES) {
    amount += w[b] * (SPECS[b].air?.amount ?? 0);
    dark += w[b] * (SPECS[b].air?.dark ?? 0);
  }
  return { skyTop: show('skyTop'), horizon: show('horizon'), fog: show('fog'), fogB: show('fogB'), amount, dark };
}

/** The tallest any grass gets. */
export const GRASS_TALLEST = Math.max(...BIOMES.map(b => SPECS[b].grass.height[2]));

/** The grass at a climate: `patch` (0..1) of the way to its second colour, `tall` 0 for short, 1 for medium, 2 for tall. */
export function mixGrass(w: Weights, patch: number, tall: number): { colour: RGB; height: number } {
  const colour: RGB = [0, 0, 0];
  let height = 0;
  for (const b of BIOMES) {
    if (w[b] < 0.01) continue;
    const g = SPECS[b].grass;
    for (let i = 0; i < 3; i++) colour[i]! += (g.colour[i]! + (g.patch[i]! - g.colour[i]!) * patch) * w[b];
    const [low, mid, high] = g.height;
    height += (tall < 1 ? low + (mid - low) * tall : mid + (high - mid) * (tall - 1)) * w[b];
  }
  return { colour, height };
}
