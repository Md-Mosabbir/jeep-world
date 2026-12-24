/**
 * Structures: built things found anywhere in the world. Each stands on ground
 * levelled for it (see sites.ts). Local +z is the front. Some are one piece,
 * some are laid out anew at every place from smaller ones (layouts.ts).
 */
import type { Paint } from '../scene/town';
import type { Biome } from './biomes';
import type { Blueprint, KitPart, Part } from './blueprint';
import { boardwalk, churchyard, cloudCourt, columns, crackedBed, crossing, farmyard, frozenPond, lilyPads, litCourt, mosaic, mossMound, rakedGarden, shelves, splinters, stuntPad, sweptYard, templeCourt, terrace } from './grounds';
import type { BombKind } from './bombs';
import { farmLayout, stuntLayout, villageLayout, type Layout } from './layouts';
import { clad, lifted, CELL, DEEP, EAST, NORTH, SAND, SAND_DARK, SOUTH, STONE, STONE_DARK, WEST, WOOD, YELLOW, block, hide, plaza, post, ramp } from './masonry';
import { DESERT_HOUSES, MEADOW_HOUSES, SNOW_HOUSES } from './pieces';
import type { PlantKind } from './plants';
import { bowlingAlley } from './alley';
import { ALLEY } from './toys';
import { brokenBridge, chapel, emberGate, gateGarden, podVillage, skyGate, voidSpires } from './wonders';

/** Smooth sides, shallow enough to drive to the top and jump off. */
const pyramid: Blueprint = [
  { at: [0, 4.25, 0], turn: [0, Math.PI / 4, 0], colour: SAND, drum: { bottom: 26, top: 4, height: 11.5, sides: 4 } },
  block(0, 10.6, 0, 5, 1.2, 5, YELLOW, { glow: 0.3, solid: false }),
  ...[-1, 1].flatMap(s => [post(s * 21, 0, 7, 1, 0.6, SAND_DARK, 4), post(s * 21, 0, 1, 0.85, 0.05, YELLOW, 4, 7)]),
];

const arch = (stone: number, dark: number): Blueprint => {
  const parts: Part[] = [];
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = (i / (n - 1)) * Math.PI;
    const y = Math.sin(a) * 12;
    parts.push(block(Math.cos(a) * 11, y, 0, 5.4 - 1.6 * Math.sin(a), 5.6, 5.5 - 1.2 * Math.sin(a), i % 2 ? stone : dark, { turn: [0, 0, a] }));
  }
  return [...parts, ramp(0, -15, 6, 10, 2.6, stone)];
};

const iceFort: Blueprint = [
  { at: [0, 1.2, -4], colour: 0xf3f8ff, drum: { bottom: 4.6, top: 3.4, height: 3.4, sides: 12 } },
  { at: [0, 3.7, -4], colour: 0xf3f8ff, drum: { bottom: 3.4, top: 0.9, height: 1.8, sides: 12 } },
  block(0, 0.6, 0.6, 2.2, 2.8, 1.8, 0xd6ebf7),
];

const temple = (stone: number, dark: number, glow = 0): Blueprint => {
  const paint: Paint = { plaster: stone, stone: dark, wood: stone, boards: dark };
  const column = (x: number, z: number, height: number): (Part | KitPart)[] => [
    { piece: 'pillar-stone', at: [x, 1.5, z], scale: [9, height, 9], paint },
    hide(post(x, z, height, 0.8, 0.65, stone, 8, 1.5)),
  ];
  const beam = (x: number, z: number, w: number, d: number): (Part | KitPart)[] => [
    { piece: 'wall-block', at: [x, 8.5, z], scale: [w, 1.1, d], paint },
    hide(block(x, 9.05, z, w, 1.1, d, dark)),
  ];
  return [
    block(0, 0, 0, 20, 3, 14, dark, { top: stone }),
    ramp(0, -15, 8, 8, 1.5, stone),
    ramp(0, 15, 8, 8, 1.5, stone, true),
    ...[-8, -4.6, 4.6, 8].flatMap(x => [-5, 5].flatMap(z => column(x, z, x === 8 && z === 5 ? 3 : 7))),
    ...beam(-6.3, 0, 6, 12.4),
    ...beam(6.3, -3, 6, 6.4),
    // What is left of the back rooms.
    ...[-1, 1].map((s): KitPart => ({ piece: 'wall-broken', at: [s * 9.2, 1.5, 0], yaw: s > 0 ? EAST : WEST, scale: [1, 5, 5], paint })),
    ...(glow ? [-1, 1].map(s => post(s * 6.3, 0, 1.6, 0.7, 0.05, 0x8ef6d8, 5, 1.5, { glow })) : []),
  ];
};

/** A market by the road. */
export const MARKET: Blueprint = [
  { piece: 'stall-red', at: [-1.3, 0, 0], yaw: SOUTH, scale: 2.2 },
  { piece: 'stall-green', at: [1.3, 0, 0], yaw: SOUTH, scale: 2.2 },
  { piece: 'cart-high', at: [3.6, 0, 0.4], yaw: 0.5, scale: 2 },
];

/** A tower mill; its sails turn about the kit's WINDMILL_HUB. */
export const WINDMILL: Blueprint = [
  ...[0, 1].flatMap(f =>
    [EAST, NORTH, WEST, SOUTH].map((yaw, i): KitPart => ({
      piece: f ? 'wall-wood-window-shutters' : i === 3 ? 'wall-door' : 'wall',
      at: [0, f * CELL, 0],
      yaw,
      scale: CELL,
      paint: { plaster: 0xf3e6cf },
    })),
  ),
  { piece: 'roof-high-point', at: [0, 2 * CELL, 0], scale: CELL },
  { piece: 'windmill', at: [0, 6.1, 1.75], yaw: SOUTH, scale: 2, spin: 1 },
];

/** Plants of a kind in a ring, tall and short, with a gap at the front. */
const ring = (kind: PlantKind, n: number, scale: (i: number) => number): Planted[] =>
  Array.from({ length: n }, (_, i) => {
    const a = ((i + 1) / (n + 1)) * Math.PI * 2;
    return { kind, x: Math.sin(a) * 15, z: Math.cos(a) * 15, scale: scale(i), yaw: a * 5 };
  });

export interface Planted {
  kind: PlantKind;
  x: number;
  z: number;
  scale: number;
  yaw: number;
}

export interface StructureSpec {
  parts: Blueprint;
  /** Smaller pieces, set out differently at each place. */
  layout?: Layout;
  /** It may stand this much smaller or bigger than drawn. */
  sizes?: readonly [number, number];
  /** Big plants and crystals that belong to it. */
  plants?: readonly Planted[];
  /** Big things from the kit that move, like the windmill: they are drawn and hit as they are along the road. */
  kit?: readonly { kind: 'windmill' | 'windPump'; x: number; z: number; scale: number; yaw: number }[];
  /** Explosives that may stand in it: what, and where. */
  bombs?: readonly (readonly [BombKind, number, number])[];
  /** Height of its own floor over that ground: what stands in it stands on this (m). */
  floor?: number;
  /** No grass grows this far across and along from its middle (m). */
  bare?: readonly [number, number];
  /** Ground levelled for it (m from its middle). */
  radius: number;
  biomes: readonly Biome[];
}

const FURNITURE = {
  lantern: 'lamp',
  stalls: ['stallRed', 'stallGreen'],
  carts: ['cart', 'cartHigh'],
  clutter: ['barrels', 'woodpile', 'hayBales', 'well'],
} as const;

/** How high the villages' squares are over the land. */
const RAISED = 0.55;
/** A structure on ground of its own (grounds.ts), `h` over the land. */
const on = (h: number, ground: (h: number) => Blueprint, parts: Blueprint = []) => ({ parts: [...ground(h), ...lifted(h, parts)], floor: h });

export const STRUCTURES = {
  // Too big and too varied for a list of parts: drawn and made solid by world/castle.
  castle: { parts: [], bombs: [['tnt', 15, 47], ['barrel', -14, 48]], radius: 50, biomes: ['meadow', 'badlands'] },
  snowCastle: { parts: [], bombs: [['tnt', 15, 47], ['barrel', -14, 48]], radius: 50, biomes: ['snow'] },
  village: { ...on(RAISED, h => [plaza(20.5, h, [0xb9ae9f, 0xa89d90, 0xc7bba8, 0x9a8f86], 0x7a6f68), ...crossing(20.5, h)]), layout: villageLayout(MEADOW_HOUSES, { ...FURNITURE, middles: ['fountain', 'fountain', 'well', 'bigStall'] }), bombs: [['tnt', 5.5, 3], ['fireworks', -5, -4]], radius: 21, biomes: ['meadow', 'blossom', 'hushwood', 'cloudsea'] },
  desertVillage: { ...on(RAISED, h => mosaic(20.5, h)), layout: villageLayout(DESERT_HOUSES, { ...FURNITURE, middles: ['well', 'fountain', 'bigStall'] }), bombs: [['barrel', 5.5, 3], ['tnt', -5, -4]], radius: 21, biomes: ['desert', 'badlands', 'cinder'] },
  snowVillage: { ...on(RAISED, h => sweptYard(20.5, h)), layout: villageLayout(SNOW_HOUSES, { ...FURNITURE, middles: ['campfire', 'campfire', 'well', 'fountain'] }), bombs: [['fireworks', 5.5, 3], ['barrel', -5, -4]], radius: 21, biomes: ['snow'] },
  pyramid: { ...on(0.5, h => terrace(21.7, h), clad('stone', pyramid)), bare: [23.4, 23.4], sizes: [0.6, 1], radius: 26, biomes: ['desert'] },
  arch: { ...on(0.6, h => shelves(16.6, h), clad('rock', arch(0xd9774a, 0xa8452f))), sizes: [0.7, 1.1], radius: 17, biomes: ['badlands', 'desert'] },
  stuntPark: { ...on(0.16, h => stuntPad(20.5, h)), layout: stuntLayout, bombs: [['tnt', 17, 6], ['mine', -17, 6], ['fireworks', 17, -8], ['barrel', -17, -8]], radius: 21, biomes: ['meadow', 'desert', 'badlands', 'snow', 'glowwood', 'blossom', 'jade', 'hollow', 'ember', 'cinder', 'cloudsea', 'hushwood', 'hayfield'] },
  bowling: { parts: [...boardwalk(ALLEY.half + 3, ALLEY.length / 2 + 4.6), ...bowlingAlley], bare: [ALLEY.half + 3.4, ALLEY.length / 2 + 5], radius: 22, biomes: ['meadow', 'desert', 'badlands', 'snow', 'glowwood', 'blossom', 'jade', 'hollow', 'ember', 'cinder', 'cloudsea', 'hushwood', 'hayfield'] },
  iceFort: { ...on(0.3, h => frozenPond(16.7, h), clad('ice', iceFort)), plants: ring('iceCrystals', 9, i => 1.5 + 0.9 * Math.abs(Math.sin(i * 2.4))), radius: 18, biomes: ['snow'] },
  temple: { ...on(0.4, h => templeCourt(15.3, h), clad('stone', temple(0xd9d2c4, STONE_DARK))), sizes: [0.8, 1.1], radius: 16, biomes: ['meadow', 'badlands'] },
  glowTemple: { ...on(0.4, h => litCourt(14.8, h), clad('stone', temple(0x7f9f9a, 0x47386b, 1))), sizes: [0.8, 1.1], radius: 16, biomes: ['glowwood'] },
  mushroomRing: { ...on(0.35, h => mossMound(18.7, h)), plants: ring('bigMushroom', 8, i => 0.9 + 0.8 * Math.abs(Math.sin(i * 1.9))).map((p, i) => (i % 2 ? { ...p, kind: i % 4 === 1 ? 'twinCaps' : 'moonBell' } : p)), radius: 20, biomes: ['glowwood'] },
  podVillage: { ...on(0.3, h => lilyPads(16.7, h, [[-8, -5, 4.6], [8.5, -4, 3.8], [1.5, 10, 3.2], [-9.5, 8.5, 2.6]]), clad('plaster', podVillage)), radius: 18, biomes: ['jade'] },
  gateGarden: { ...on(0.35, h => rakedGarden(16.7, h), clad('planks', gateGarden)), plants: ring('stoneLantern', 6, () => 1.1), radius: 18, biomes: ['blossom'] },
  voidSpires: { ...on(0.45, h => splinters(17.7, h), clad('rock', voidSpires)), plants: ring('voidShards', 7, i => 1.6 + (i % 3) * 0.7), radius: 19, biomes: ['hollow'] },
  emberGate: { ...on(0.4, h => columns(16.7, h), clad('rock', emberGate)), sizes: [0.9, 1.3], bombs: [['tnt', 9, 8], ['barrel', -9, -8]], radius: 18, biomes: ['ember'] },
  skyGate: { ...on(0.5, h => cloudCourt(16.7, h), skyGate), sizes: [0.9, 1.1], radius: 18, biomes: ['cloudsea'] },
  farm: { ...on(0.12, h => farmyard(24.7, h)), layout: farmLayout(MEADOW_HOUSES), kit: [{ kind: 'windmill', x: 0, z: -9, scale: 1.7, yaw: 0 }, { kind: 'windPump', x: 0, z: -19, scale: 1, yaw: 0 }], bombs: [['barrel', 0, 10]], radius: 26, biomes: ['hayfield'] },
  brokenBridge: { ...on(0.35, h => crackedBed(19.7, h), clad('stone', brokenBridge)), radius: 21, biomes: ['cinder'] },
  chapel: { ...on(0.3, h => churchyard(14.7, h), clad('stone', chapel)), sizes: [0.95, 1.2], plants: ring('mourningViolets', 9, i => 1 + (i % 3) * 0.5), radius: 16, biomes: ['hushwood'] },
} as const satisfies Record<string, StructureSpec>;

export type StructureKind = keyof typeof STRUCTURES;
export const STRUCTURE_KINDS = Object.keys(STRUCTURES) as StructureKind[];

export const isCastle = (k: StructureKind) => k === 'castle' || k === 'snowCastle';

export function structuresOf(b: Biome): StructureKind[] {
  return STRUCTURE_KINDS.filter(k => (STRUCTURES[k].biomes as readonly Biome[]).includes(b));
}

