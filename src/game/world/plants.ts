/**
 * What grows and stands in the biomes: a downloaded model each (see
 * scene/models.ts), recoloured for where it lives. The thick ones are solid.
 * Bruno's trees, bushes and white flowers are apart, in scene/foliage.ts.
 */
import type { ModelName } from '../scene/models';
import type { Blueprint } from './blueprint';
import { GROWTHS } from './growths';

export interface PlantSpec {
  model?: ModelName;
  /** Built here instead, from blocks (see growths.ts). Its `glow` parts shine. */
  shape?: Blueprint;
  /** Another colour, and how far to go towards it (0..1). Light and dark parts stay so. */
  tint?: readonly [colour: number, amount: number];
  /** Shines this much: a little by day, fully at night. */
  glow?: number;
  /** Light that shines from under its cap, by day too: the colour, and how much. */
  gills?: readonly [colour: number, amount: number];
  /** Small ones that grow round its foot. */
  company?: 'toadstools' | 'boletes' | 'inkCaps' | 'emberCaps' | 'paleCaps';
  /** Snow on its upper side. */
  snowy?: boolean;
  /** How much the wind moves it. */
  sway?: number;
  /** What you bump into, in its own metres. */
  solid?: Blueprint;
  /** Only when it stands at least this big (1 is its usual size): small ones the jeep mows down. */
  solidFrom?: number;
  /** How deep it stands in the ground, in its own metres: for models whose foot isn't level. */
  sink?: number;
  /** Size next to the model's own. */
  size?: number;
  shadows?: boolean;
  /** The most that stand on one 64 m chunk, on average over a whole view of its biome. */
  perChunk: number;
}

const trunk = (radius: number, height: number, top = radius * 0.7, x = 0, z = 0): Blueprint => [
  { at: [x, height / 2 - 0.3, z], colour: 0, drum: { bottom: radius, top, height, sides: 7 } },
];

/** The big mushroom is a group of three. */
const STALKS: Blueprint = [[-0.2, 0], [0.025, 0.18], [0.16, -0.09]].map(([x, z]) => ({
  at: [x!, 0.38, z!],
  colour: 0,
  drum: { bottom: 0.04, top: 0.04, height: 0.8, sides: 6 },
}));

/** The smaller mushrooms grow in threes too: [x, z, thickness] of each stalk, all as high as `height`. */
const stalks = (height: number, ...at: [number, number, number][]): Blueprint =>
  at.map(([x, z, radius]) => ({ at: [x, height / 2 - 0.1, z], colour: 0, drum: { bottom: radius, top: radius, height, sides: 6 } }));
/** A rock, wide at the ground and round towards its top. */
const rock = (radius: number, top: number, height: number): Blueprint => [
  { at: [0, height / 2 - 0.1, 0], colour: 0, drum: { bottom: radius, top, height: height + 0.2, sides: 9 } },
];

/** A mushroom as tall as a tree, one metre high before its size: its stalk, and the cap you can land on. */
const giant = (stalk: number, cap: number, from: number): Blueprint => [
  { at: [0, from / 2 - 0.05, 0], colour: 0, drum: { bottom: stalk, top: stalk * 0.8, height: from + 0.1, sides: 7 } },
  { at: [0, (from + 0.96) / 2, 0], colour: 0, drum: { bottom: cap, top: cap * 0.6, height: 0.96 - from, sides: 9 } },
];
const AGARIC = giant(0.115, 0.36, 0.64);
const PARASOL = giant(0.11, 0.42, 0.82);
const BOLETE = giant(0.22, 0.39, 0.62);
const BELL = giant(0.05, 0.22, 0.54);
const SUNHAT = giant(0.04, 0.26, 0.76);
/** Two thin stalks. */
const PAIR: Blueprint = [[-0.065, -0.035], [0.14, 0.125]].map(([x, z]) => ({ at: [x!, 0.38, z!], colour: 0, drum: { bottom: 0.035, top: 0.035, height: 0.8, sides: 6 } }));

export const PLANTS = {
  // --- Meadow
  poppies: { model: 'poppy', size: 1.7, sway: 1, perChunk: 14 },
  lilies: { model: 'lily', size: 1.6, sway: 1, perChunk: 14 },
  violets: { model: 'violet', size: 3.2, sway: 0.4, perChunk: 14 },
  daisies: { model: 'poppy', size: 1.4, tint: [0xfff3d6, 0.85], sway: 1, perChunk: 12 },
  clover: { model: 'clover', size: 2, sway: 1, perChunk: 14 },
  reeds: { model: 'reed', size: 1.5, tint: [0xc9c23a, 0.45], sway: 1, perChunk: 14 },
  ferns: { model: 'fern', size: 2.2, sway: 0.6, perChunk: 14 },
  toadstools: { model: 'toadstool', size: 2.2, perChunk: 14, solidFrom: 1.7, solid: stalks(0.6, [-0.1, -0.25, 0.07], [-0.1, 0.26, 0.07], [0.2, 0.05, 0.07]) },
  boletes: { model: 'bolete', size: 2.2, perChunk: 10, solidFrom: 1.7, solid: stalks(0.5, [-0.12, -0.12, 0.09], [0.21, 0.05, 0.1], [-0.11, 0.19, 0.06]) },
  giantAgaric: { model: 'agaric', size: 4.6, company: 'toadstools', shadows: true, perChunk: 1, solid: AGARIC },
  giantBolete: { model: 'bolus', size: 3.4, company: 'boletes', shadows: true, perChunk: 1, solid: BOLETE },
  nightLilies: { model: 'spire', size: 1.4, tint: [0x7fe9ff, 0.8], glow: 1, sway: 1.1, perChunk: 8 },
  // --- Desert
  cactus: { model: 'cactus', shadows: true, perChunk: 6, solid: trunk(0.42, 3.5, 0.42, -0.1, 0.2) },
  paleTree: { model: 'deadTree', tint: [0xe0c39a, 0.6], shadows: true, perChunk: 3, solid: trunk(0.2, 2.3, 0.2, 0.13, 0.16) },
  agaves: { model: 'agave', size: 1.3, tint: [0xa9d08a, 0.45], sway: 0.2, perChunk: 14 },
  aloes: { model: 'aloe', size: 1.6, tint: [0x7fa98a, 0.6], sway: 0.15, perChunk: 14 },
  strawGrass: { model: 'wisp', size: 1.6, sway: 1, perChunk: 20 },
  desertBloom: { model: 'poppy', size: 1.4, tint: [0xff4fa0, 0.6], sway: 0.7, perChunk: 14 },
  // --- Snowfield
  pine: { model: 'pine', tint: [0x2f6b52, 0.55], snowy: true, shadows: true, perChunk: 7, solid: trunk(0.23, 5, 0.23, 0.03, -0.12) },
  pineTall: { model: 'pineTall', tint: [0x2a5f55, 0.6], snowy: true, shadows: true, perChunk: 5, solid: trunk(0.26, 6, 0.26, 0, -0.06) },
  iceCrystals: { model: 'crystalRose', tint: [0xa9e6ff, 0.6], glow: 0.35, size: 3, shadows: true, perChunk: 2, solid: trunk(0.34, 1.1, 0.42) },
  frostFerns: { model: 'fern', size: 2.2, tint: [0x9fd8e8, 0.8], sway: 0.5, perChunk: 20 },
  snowdrops: { model: 'spire', size: 1.2, tint: [0xf4f7ff, 0.85], sway: 0.8, perChunk: 20 },
  frozenReeds: { model: 'reed', size: 1.3, tint: [0xbfd9ee, 0.75], sway: 0.8, perChunk: 20 },
  // --- Badlands
  pillar: { model: 'pillar', tint: [0xc4552f, 0.55], shadows: true, perChunk: 3, sink: 1.1, solid: trunk(1.4, 6.8, 1.4) },
  twistedTree: { model: 'twistedTree', tint: [0xe0521f, 0.35], shadows: true, perChunk: 1.6, solid: [...trunk(0.48, 1.4, 0.48, 0.15, 0), { at: [0.7, 1.75, -0.28], colour: 0, drum: { bottom: 0.38, top: 0.38, height: 1.3, sides: 7 } }] },
  deadPine: { model: 'deadPine', tint: [0x6e4634, 0.5], shadows: true, perChunk: 3.5, solid: trunk(0.35, 5, 0.35, 0, -0.03) },
  torchLilies: { model: 'spire', size: 1.5, tint: [0xff6a1f, 0.7], sway: 0.9, perChunk: 20 },
  redAgaves: { model: 'agave', size: 1.3, tint: [0xc2543a, 0.6], sway: 0.2, perChunk: 14 },
  emberGrass: { model: 'wisp', size: 1.7, tint: [0xd2512a, 0.6], sway: 1, perChunk: 20 },
  // --- Glow Wood
  bigMushroom: { model: 'deceiver', tint: [0xd46bd0, 0.45], glow: 0.35, gills: [0xff9df2, 0.8], company: 'inkCaps', size: 6.5, shadows: true, perChunk: 5, solid: STALKS },
  twinCaps: { model: 'deceivers', tint: [0x7a7bff, 0.5], glow: 0.3, gills: [0x8fe0ff, 0.8], company: 'inkCaps', size: 5.5, shadows: true, perChunk: 2, solid: PAIR },
  moonBell: { model: 'bell', tint: [0x7fe0d0, 0.35], gills: [0x7dffe0, 0.9], company: 'inkCaps', size: 6, shadows: true, perChunk: 2, solid: BELL },
  crystals: { model: 'crystalFan', tint: [0x7de8ff, 0.55], glow: 0.9, size: 1.8, perChunk: 3, solid: trunk(0.32, 0.95, 0.32) },
  roseCrystals: { model: 'crystalShards', tint: [0xc08bff, 0.75], glow: 0.9, size: 2.2, perChunk: 3, solid: trunk(0.23, 0.9, 0.23) },
  inkCaps: { model: 'inkCap', size: 1.9, tint: [0x6ff0d0, 0.7], glow: 0.7, perChunk: 26, solidFrom: 1.7, solid: stalks(0.8, [-0.1, -0.2, 0.05], [0.22, 0.08, 0.05], [-0.14, 0.22, 0.05]) },
  glowLilies: { model: 'spire', size: 1.6, tint: [0x66f0ff, 0.8], glow: 0.9, sway: 1.2, perChunk: 16 },
  deepFerns: { model: 'fern', size: 2.6, tint: [0x3f9fc0, 0.7], sway: 0.6, perChunk: 20 },
  nightViolets: { model: 'violet', size: 3.4, tint: [0xff7be0, 0.5], glow: 0.5, sway: 0.4, perChunk: 14 },
  // --- Blossom Hills
  stoneLantern: { shape: GROWTHS.stoneLantern, solid: GROWTHS.stoneLantern, glow: 1, shadows: true, perChunk: 2 },
  blushParasol: { model: 'parasol', tint: [0xff9cc8, 0.45], size: 5, shadows: true, perChunk: 1.5, solid: PARASOL },
  petalPoppies: { model: 'poppy', size: 1.6, tint: [0xff8fc4, 0.75], sway: 1, perChunk: 20 },
  whiteIris: { model: 'lily', size: 1.6, tint: [0xfff4fa, 0.8], sway: 1, perChunk: 18 },
  blushClover: { model: 'clover', size: 2.2, tint: [0xd6e86a, 0.6], sway: 1, perChunk: 14 },
  // --- Jade Isles
  rockStack: { shape: GROWTHS.rockStack, solid: GROWTHS.rockStack, shadows: true, perChunk: 4 },
  tealFerns: { model: 'fern', size: 2.4, tint: [0x2f9fb0, 0.8], sway: 0.6, perChunk: 20 },
  jadeReeds: { model: 'reed', size: 1.6, tint: [0x57c8a0, 0.7], sway: 1, perChunk: 20 },
  sunSpires: { model: 'spire', size: 1.5, tint: [0xffe25a, 0.8], sway: 0.9, perChunk: 14 },
  // --- Hollow Isles
  voidCoral: { shape: GROWTHS.voidCoral, solid: GROWTHS.voidCoral, glow: 1, shadows: true, perChunk: 7 },
  monolith: { shape: GROWTHS.monolith, solid: GROWTHS.monolith, glow: 1, shadows: true, perChunk: 1.5 },
  voidLilies: { model: 'spire', size: 1.6, tint: [0xd68bff, 0.85], glow: 0.9, sway: 1, perChunk: 20 },
  violetWisps: { model: 'wisp', size: 1.7, tint: [0x9a6cc0, 0.75], sway: 1, perChunk: 20 },
  voidShards: { model: 'crystalShards', size: 1.4, tint: [0xe58bff, 0.8], glow: 1, perChunk: 10, solidFrom: 1.4, solid: trunk(0.23, 0.9, 0.23) },
  // --- Ember Thicket
  crimsonAgaric: { model: 'agaric', gills: [0xffa040, 0.85], company: 'emberCaps', size: 7.5, shadows: true, perChunk: 3.5, solid: AGARIC },
  crimsonParasol: { model: 'parasol', gills: [0xff8a30, 0.55], company: 'emberCaps', size: 8.5, shadows: true, perChunk: 3, solid: PARASOL },
  emberBell: { model: 'bell', tint: [0xff9a4a, 0.45], gills: [0xffd060, 1], company: 'emberCaps', size: 6.5, shadows: true, perChunk: 2, solid: BELL },
  crimsonFerns: { model: 'fern', size: 2.5, tint: [0xd0203c, 0.85], sway: 0.6, perChunk: 20 },
  emberCaps: { model: 'inkCap', size: 2, tint: [0xff8a3c, 0.8], glow: 0.8, perChunk: 28, solidFrom: 1.7, solid: stalks(0.8, [-0.1, -0.2, 0.05], [0.22, 0.08, 0.05], [-0.14, 0.22, 0.05]) },
  fireLilies: { model: 'spire', size: 1.6, tint: [0xffb02e, 0.8], glow: 0.7, sway: 0.9, perChunk: 14 },
  // --- Cinder Organ
  organPipes: { shape: GROWTHS.organPipes, solid: GROWTHS.organPipes, glow: 1, shadows: true, perChunk: 7 },
  ashGrass: { model: 'wisp', size: 1.7, tint: [0xb8b0ac, 0.8], sway: 1, perChunk: 20 },
  lavaLilies: { model: 'spire', size: 1.5, tint: [0xff5a1f, 0.85], glow: 0.8, sway: 0.8, perChunk: 14 },
  greyAloes: { model: 'aloe', size: 1.7, tint: [0x7f7a88, 0.75], sway: 0.15, perChunk: 14 },
  // --- Gilded Cloudsea
  cloudHeap: { shape: GROWTHS.cloudHeap, glow: 1, shadows: true, perChunk: 7 },
  goldLilies: { model: 'lily', size: 1.7, tint: [0xffc21f, 0.8], sway: 1, perChunk: 18 },
  pearlViolets: { model: 'violet', size: 3.3, tint: [0xffe6f2, 0.75], sway: 0.4, perChunk: 18 },
  sunReeds: { model: 'reed', size: 1.6, tint: [0xffd24a, 0.7], sway: 1, perChunk: 18 },
  // --- Hushwood
  ghostLilies: { model: 'spire', size: 1.6, tint: [0xe8f4ff, 0.9], glow: 0.7, sway: 1.1, perChunk: 14 },
  ashFerns: { model: 'fern', size: 2.5, tint: [0xa8b0a0, 0.85], sway: 0.6, perChunk: 20 },
  paleCaps: { model: 'toadstool', size: 2.3, tint: [0xe6e2d8, 0.8], perChunk: 24, solidFrom: 1.7, solid: stalks(0.6, [-0.1, -0.25, 0.07], [-0.1, 0.26, 0.07], [0.2, 0.05, 0.07]) },
  ghostHat: { model: 'sunhat', gills: [0xd8f0ff, 0.6], company: 'paleCaps', size: 7.5, shadows: true, perChunk: 3, solid: SUNHAT },
  ghostBell: { model: 'bell', gills: [0xd8f0ff, 0.6], company: 'paleCaps', size: 5.5, shadows: true, perChunk: 2, solid: BELL },
  mourningViolets: { model: 'violet', size: 3.3, tint: [0x8a86b8, 0.7], sway: 0.4, perChunk: 14 },
  // --- Golden Hayfield
  wheat: { model: 'reed', size: 1.7, tint: [0xffd052, 0.8], sway: 1.2, perChunk: 24 },
  fieldPoppies: { model: 'poppy', size: 1.9, tint: [0xff3b24, 0.6], sway: 1, perChunk: 18 },
  cornflowers: { model: 'violet', size: 3.4, tint: [0x4f7dff, 0.75], sway: 0.6, perChunk: 14 },
  // --- Stones
  tanRock1: { model: 'sandstone1', tint: [0xb39a72, 0.6], shadows: true, perChunk: 5, sink: 0.3, solid: rock(0.95, 0.5, 1.3) },
  tanRock2: { model: 'sandstone2', tint: [0xb39a72, 0.6], shadows: true, perChunk: 5, sink: 0.15, solid: rock(0.92, 0.6, 1.15) },
  tanRock3: { model: 'sandstone3', tint: [0xb39a72, 0.6], shadows: true, perChunk: 5, sink: 0.3, solid: rock(0.95, 0.6, 1.25) },
  emberRock1: { model: 'rock1', tint: [0x8a3434, 0.75], shadows: true, perChunk: 5, sink: 0.3, solid: rock(0.95, 0.5, 1.3) },
  emberRock2: { model: 'rock2', tint: [0x8a3434, 0.75], shadows: true, perChunk: 5, sink: 0.15, solid: rock(0.92, 0.6, 1.15) },
  darkRock1: { model: 'rock1', tint: [0x5a5662, 0.85], shadows: true, perChunk: 5, sink: 0.3, solid: rock(0.95, 0.5, 1.3) },
  darkRock2: { model: 'rock2', tint: [0x5a5662, 0.85], shadows: true, perChunk: 5, sink: 0.15, solid: rock(0.92, 0.6, 1.15) },
  creamRock1: { model: 'sandstone1', tint: [0xfff0cc, 0.6], shadows: true, perChunk: 5, sink: 0.3, solid: rock(0.95, 0.5, 1.3) },
  creamRock2: { model: 'sandstone2', tint: [0xfff0cc, 0.6], shadows: true, perChunk: 5, sink: 0.15, solid: rock(0.92, 0.6, 1.15) },
  paleStone1: { model: 'sandstone1', tint: [0xdcd8a0, 0.7], shadows: true, perChunk: 5, sink: 0.3, solid: rock(0.95, 0.5, 1.3) },
  paleStone2: { model: 'sandstone2', tint: [0xdcd8a0, 0.7], shadows: true, perChunk: 5, sink: 0.15, solid: rock(0.92, 0.6, 1.15) },
  rock1: { model: 'rock1', shadows: true, perChunk: 5, sink: 0.3, solid: rock(0.95, 0.5, 1.3) },
  rock2: { model: 'rock2', shadows: true, perChunk: 5, sink: 0.15, solid: rock(0.92, 0.6, 1.15) },
  rock3: { model: 'rock3', shadows: true, perChunk: 5, sink: 0.3, solid: rock(0.95, 0.6, 1.25) },
  sandstone1: { model: 'sandstone1', shadows: true, perChunk: 5, sink: 0.3, solid: rock(0.95, 0.5, 1.3) },
  sandstone2: { model: 'sandstone2', shadows: true, perChunk: 5, sink: 0.15, solid: rock(0.92, 0.6, 1.15) },
  sandstone3: { model: 'sandstone3', shadows: true, perChunk: 5, sink: 0.3, solid: rock(0.95, 0.6, 1.25) },
  redRock1: { model: 'sandstone1', tint: [0xc4552f, 0.55], shadows: true, perChunk: 5, sink: 0.3, solid: rock(0.95, 0.5, 1.3) },
  redRock2: { model: 'sandstone2', tint: [0xc4552f, 0.55], shadows: true, perChunk: 5, sink: 0.15, solid: rock(0.92, 0.6, 1.15) },
  redRock3: { model: 'sandstone3', tint: [0xc4552f, 0.55], shadows: true, perChunk: 5, sink: 0.3, solid: rock(0.95, 0.6, 1.25) },
  snowRock1: { model: 'rock1', tint: [0x8f9bb0, 0.8], snowy: true, shadows: true, perChunk: 5, sink: 0.3, solid: rock(0.95, 0.5, 1.3) },
  snowRock2: { model: 'rock2', tint: [0x8f9bb0, 0.8], snowy: true, shadows: true, perChunk: 5, sink: 0.15, solid: rock(0.92, 0.6, 1.15) },
  snowRock3: { model: 'rock3', tint: [0x8f9bb0, 0.8], snowy: true, shadows: true, perChunk: 5, sink: 0.3, solid: rock(0.95, 0.6, 1.25) },
  basalt: { model: 'columns', tint: [0x6a707e, 0.95], size: 6, shadows: true, perChunk: 0.6, solid: trunk(0.28, 0.9, 0.2) },
  basaltWide: { model: 'columnsWide', tint: [0x6a707e, 0.95], size: 4.5, shadows: true, perChunk: 0.6, solid: trunk(0.5, 0.9, 0.42) },
} satisfies Record<string, PlantSpec>;

export type PlantKind = keyof typeof PLANTS;
export const PLANT_KINDS = Object.keys(PLANTS) as PlantKind[];
