/**
 * What grows and stands in the biomes: a downloaded model each (see
 * scene/models.ts), recoloured for where it lives. The thick ones are solid.
 * Bruno's trees, bushes and white flowers are apart, in scene/foliage.ts.
 */
import type { ModelName } from '../scene/models';
import type { Blueprint } from './blueprint';

export interface PlantSpec {
  model: ModelName;
  /** Another colour, and how far to go towards it (0..1). Light and dark parts stay so. */
  tint?: readonly [colour: number, amount: number];
  /** Shines this much: a little by day, fully at night. */
  glow?: number;
  /** Snow on its upper side. */
  snowy?: boolean;
  /** How much the wind moves it. */
  sway?: number;
  /** What you bump into, in its own metres. */
  solid?: Blueprint;
  /** Size next to the model's own. */
  size?: number;
  shadows?: boolean;
  /** The most that stand on one 64 m chunk, on average over a whole view of its biome. */
  perChunk: number;
}

const trunk = (radius: number, height: number, top = radius * 0.7): Blueprint => [
  { at: [0, height / 2 - 0.3, 0], colour: 0, drum: { bottom: radius, top, height, sides: 7 } },
];

/** The big mushroom is a group of three. */
const STALKS: Blueprint = [[-0.2, 0], [0.025, 0.18], [0.16, -0.09]].map(([x, z]) => ({
  at: [x!, 0.38, z!],
  colour: 0,
  drum: { bottom: 0.04, top: 0.03, height: 0.8, sides: 6 },
}));

export const PLANTS = {
  // --- Meadow
  poppies: { model: 'poppy', size: 1.7, sway: 1, perChunk: 14 },
  lilies: { model: 'lily', size: 1.6, sway: 1, perChunk: 14 },
  violets: { model: 'violet', size: 3.2, sway: 0.4, perChunk: 14 },
  daisies: { model: 'poppy', size: 1.4, tint: [0xfff3d6, 0.85], sway: 1, perChunk: 12 },
  clover: { model: 'clover', size: 2, sway: 1, perChunk: 14 },
  reeds: { model: 'reed', size: 1.5, tint: [0xc9c23a, 0.45], sway: 1, perChunk: 14 },
  ferns: { model: 'fern', size: 2.2, sway: 0.6, perChunk: 14 },
  toadstools: { model: 'toadstool', size: 2.2, perChunk: 12 },
  boletes: { model: 'bolete', size: 2.2, perChunk: 8 },
  nightLilies: { model: 'spire', size: 1.4, tint: [0x7fe9ff, 0.8], glow: 1, sway: 1.1, perChunk: 8 },
  // --- Desert
  cactus: { model: 'cactus', shadows: true, perChunk: 6, solid: trunk(0.45, 3.5) },
  paleTree: { model: 'deadTree', tint: [0xe0c39a, 0.6], shadows: true, perChunk: 3, solid: trunk(0.28, 3) },
  agaves: { model: 'agave', size: 1.3, tint: [0xa9d08a, 0.45], sway: 0.2, perChunk: 14 },
  aloes: { model: 'aloe', size: 1.6, tint: [0x7fa98a, 0.6], sway: 0.15, perChunk: 14 },
  strawGrass: { model: 'wisp', size: 1.6, sway: 1, perChunk: 20 },
  desertBloom: { model: 'poppy', size: 1.4, tint: [0xff4fa0, 0.6], sway: 0.7, perChunk: 14 },
  // --- Snowfield
  pine: { model: 'pine', tint: [0x2f6b52, 0.55], snowy: true, shadows: true, perChunk: 7, solid: trunk(0.32, 5) },
  pineTall: { model: 'pineTall', tint: [0x2a5f55, 0.6], snowy: true, shadows: true, perChunk: 5, solid: trunk(0.36, 6) },
  iceCrystals: { model: 'crystalRose', tint: [0xa9e6ff, 0.6], glow: 0.35, size: 3, shadows: true, perChunk: 2, solid: trunk(0.55, 1.1) },
  frostFerns: { model: 'fern', size: 2.2, tint: [0x9fd8e8, 0.8], sway: 0.5, perChunk: 20 },
  snowdrops: { model: 'spire', size: 1.2, tint: [0xf4f7ff, 0.85], sway: 0.8, perChunk: 20 },
  frozenReeds: { model: 'reed', size: 1.3, tint: [0xbfd9ee, 0.75], sway: 0.8, perChunk: 20 },
  // --- Badlands
  pillar: { model: 'pillar', tint: [0xc4552f, 0.55], shadows: true, perChunk: 3, solid: trunk(1.25, 6, 0.9) },
  twistedTree: { model: 'twistedTree', tint: [0xe0521f, 0.35], shadows: true, perChunk: 1.6, solid: trunk(0.55, 4) },
  deadPine: { model: 'deadPine', tint: [0x6e4634, 0.5], shadows: true, perChunk: 3.5, solid: trunk(0.32, 5) },
  torchLilies: { model: 'spire', size: 1.5, tint: [0xff6a1f, 0.7], sway: 0.9, perChunk: 20 },
  redAgaves: { model: 'agave', size: 1.3, tint: [0xc2543a, 0.6], sway: 0.2, perChunk: 14 },
  emberGrass: { model: 'wisp', size: 1.7, tint: [0xd2512a, 0.6], sway: 1, perChunk: 20 },
  // --- Glow Wood
  bigMushroom: { model: 'deceiver', tint: [0xd46bd0, 0.45], glow: 0.35, size: 6.5, shadows: true, perChunk: 5, solid: STALKS },
  crystals: { model: 'crystalFan', tint: [0x7de8ff, 0.55], glow: 0.9, size: 1.8, perChunk: 3, solid: trunk(0.5, 1) },
  roseCrystals: { model: 'crystalShards', tint: [0xc08bff, 0.75], glow: 0.9, size: 2.2, perChunk: 3, solid: trunk(0.5, 1) },
  inkCaps: { model: 'inkCap', size: 1.9, tint: [0x6ff0d0, 0.7], glow: 0.7, perChunk: 20 },
  glowLilies: { model: 'spire', size: 1.6, tint: [0x66f0ff, 0.8], glow: 0.9, sway: 1.2, perChunk: 16 },
  deepFerns: { model: 'fern', size: 2.6, tint: [0x3f9fc0, 0.7], sway: 0.6, perChunk: 20 },
  nightViolets: { model: 'violet', size: 3.4, tint: [0xff7be0, 0.5], glow: 0.5, sway: 0.4, perChunk: 14 },
  // --- Stones
  rock1: { model: 'rock1', shadows: true, perChunk: 5 },
  rock2: { model: 'rock2', shadows: true, perChunk: 5 },
  rock3: { model: 'rock3', shadows: true, perChunk: 5 },
  sandstone1: { model: 'sandstone1', shadows: true, perChunk: 5 },
  sandstone2: { model: 'sandstone2', shadows: true, perChunk: 5 },
  sandstone3: { model: 'sandstone3', shadows: true, perChunk: 5 },
  redRock1: { model: 'sandstone1', tint: [0xc4552f, 0.55], shadows: true, perChunk: 5 },
  redRock2: { model: 'sandstone2', tint: [0xc4552f, 0.55], shadows: true, perChunk: 5 },
  redRock3: { model: 'sandstone3', tint: [0xc4552f, 0.55], shadows: true, perChunk: 5 },
  snowRock1: { model: 'rock1', tint: [0x8f9bb0, 0.8], snowy: true, shadows: true, perChunk: 5 },
  snowRock2: { model: 'rock2', tint: [0x8f9bb0, 0.8], snowy: true, shadows: true, perChunk: 5 },
  snowRock3: { model: 'rock3', tint: [0x8f9bb0, 0.8], snowy: true, shadows: true, perChunk: 5 },
  basalt: { model: 'columns', tint: [0x6a707e, 0.95], size: 6, shadows: true, perChunk: 0.6, solid: trunk(0.28, 0.9, 0.2) },
  basaltWide: { model: 'columnsWide', tint: [0x6a707e, 0.95], size: 4.5, shadows: true, perChunk: 0.6, solid: trunk(0.42, 0.9, 0.35) },
} satisfies Record<string, PlantSpec>;

export type PlantKind = keyof typeof PLANTS;
export const PLANT_KINDS = Object.keys(PLANTS) as PlantKind[];
