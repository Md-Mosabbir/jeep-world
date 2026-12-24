/**
 * Structures: built things found anywhere in the world. Each stands on ground
 * levelled for it (see sites.ts). Local +z is the front. Some are one piece,
 * some are laid out anew at every place from smaller ones (layouts.ts).
 */
import type { V3 } from '../physics/math';
import type { Paint, TownPiece } from '../scene/town';
import type { Biome } from './biomes';
import type { Blueprint, KitPart, Part } from './blueprint';
import type { BombKind } from './bombs';
import { stuntLayout, villageLayout, type Layout } from './layouts';
import { CELL, DEEP, EAST, NORTH, SAND, SAND_DARK, SOUTH, STONE, STONE_DARK, WEST, WOOD, YELLOW, block, hide, plaza, post, ramp } from './masonry';
import { DESERT_HOUSES, MEADOW_HOUSES, SNOW_HOUSES } from './pieces';
import type { PlantKind } from './plants';
import { bowlingAlley } from './alley';
import { ALLEY } from './toys';
import { brokenBridge, chapel, emberGate, gateGarden, podVillage, skyGate, voidSpires } from './wonders';

const castle = (paint: Paint): Blueprint => {
  const parts: (Part | KitPart)[] = [];
  const add = (piece: TownPiece, x: number, y: number, z: number, yaw = 0, scale: number | V3 = CELL) => parts.push({ piece, at: [x, y, z], yaw, scale, paint });
  const r = 15;
  const floors = 4;
  for (const [x, z] of [[-r, -r], [r, -r], [-r, r], [r, r]] as const) {
    for (let f = 0; f < floors; f++)
      for (const s of [-0.5, 0.5])
        for (const [i, yaw] of [EAST, NORTH, WEST, SOUTH].entries()) {
          const u = [CELL / 2, s * CELL] as const;
          const [px, pz] = i % 2 ? [u[1], i === 1 ? -u[0] : u[0]] : [i ? -u[0] : u[0], u[1]];
          add(f % 2 ? 'wall-window-stone' : 'wall', x + px, f * CELL, z + pz, yaw);
        }
    add('roof-high-point', x, floors * CELL, z, 0, [2.2 * CELL, 5.5, 2.2 * CELL]);
    parts.push(hide(block(x, (floors * CELL - DEEP) / 2, z, 2 * CELL, floors * CELL + DEEP, 2 * CELL, STONE)), hide({ at: [x, floors * CELL + 2.2, z], turn: [0, Math.PI / 4, 0], colour: 0xc8553d, drum: { bottom: 4.4, top: 0.3, height: 4.4, sides: 4 } }));
    parts.push(block(x, floors * CELL * 0.5, z, 5.2, floors * CELL - 0.4, 5.2, 0xffd27a, { glow: 0.7, solid: false }));
  }
  const curtain = (x: number, z: number, i: number) => {
    for (const y of [0, 1]) add('wall-block', x, y * CELL, z);
    parts.push(block(x, -0.7, z, CELL - 0.1, 1.5, CELL - 0.1, STONE_DARK, { solid: false }));
    if (i % 2) add('wall-block', x, 2 * CELL, z, 0, [CELL, 1.1, CELL]);
  };
  for (const s of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const t = (i - 3.5) * CELL;
      curtain(s * r, t, i);
      // Front and back leave a gate wide enough for a drift.
      if (i < 2 || i > 5) curtain(t, s * r, i);
      else add('wall-block', t, 2 * CELL, s * r, 0, [CELL, 1.5, CELL]);
    }
    parts.push(hide(block(s * r, CELL - DEEP / 2, 0, CELL, 2 * CELL + DEEP, 8 * CELL, STONE)), hide(block(0, 2 * CELL + 0.75, s * r, 4 * CELL, 1.5, CELL, STONE_DARK)));
    for (const side of [-1, 1]) {
      parts.push(hide(block(side * 9, CELL - DEEP / 2, s * r, 2 * CELL, 2 * CELL + DEEP, CELL, STONE)));
      add(side > 0 ? 'banner-red' : 'banner-green', side * 7.5, 0.4, s * (r + 0.35), s > 0 ? SOUTH : NORTH, [CELL, 5.5, CELL * 1.6]);
    }
  }
  add('stall-red', 9.5, 0, -6, WEST, 2.4);
  add('cart-high', -9.5, 0, 5, 0.5, 2.4);
  add('cart', 9.5, 0, 6, 2.2, 2.4);
  parts.push(ramp(0, -3.5, 5, 7, 2.2, WOOD));
  return parts;
};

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
const paved = (stones: readonly number[], joint: number) => ({ parts: [plaza(20.5, RAISED, stones, joint)], floor: RAISED });

export const STRUCTURES = {
  castle: { parts: castle({ plaster: 0xcfc4b2, stone: STONE_DARK, red: 0xc8553d }), bombs: [['tnt', 5, 9], ['barrel', -6, -8]], radius: 21, biomes: ['meadow', 'badlands'] },
  snowCastle: { parts: castle({ plaster: 0xc4d3e6, stone: 0x7c92b5, wood: 0x8fa3c2, boards: 0x6f86ad, red: 0x3f6fb0, green: 0xf0f6ff }), bombs: [['tnt', 5, 9], ['barrel', -6, -8]], radius: 21, biomes: ['snow'] },
  village: { ...paved([0xb9ae9f, 0xa89d90, 0xc7bba8, 0x9a8f86], 0x7a6f68), layout: villageLayout(MEADOW_HOUSES, { ...FURNITURE, middles: ['fountain', 'fountain', 'well', 'bigStall'] }), bombs: [['tnt', 5.5, 3], ['fireworks', -5, -4]], radius: 21, biomes: ['meadow', 'blossom', 'hushwood', 'cloudsea'] },
  desertVillage: { ...paved([0xe8c48e, 0xdcb478, 0xf0d3a2, 0xcfa46a], 0xb0824e), layout: villageLayout(DESERT_HOUSES, { ...FURNITURE, middles: ['well', 'fountain', 'bigStall'] }), bombs: [['barrel', 5.5, 3], ['tnt', -5, -4]], radius: 21, biomes: ['desert', 'badlands', 'cinder'] },
  snowVillage: { ...paved([0xa9b6cc, 0x98a6be, 0xbcc8da, 0x8b98b2], 0x66738e), layout: villageLayout(SNOW_HOUSES, { ...FURNITURE, middles: ['campfire', 'campfire', 'well', 'fountain'] }), bombs: [['fireworks', 5.5, 3], ['barrel', -5, -4]], radius: 21, biomes: ['snow'] },
  pyramid: { parts: pyramid, sizes: [0.6, 1], radius: 26, biomes: ['desert'] },
  arch: { parts: arch(0xd9774a, 0xa8452f), sizes: [0.7, 1.1], radius: 17, biomes: ['badlands', 'desert'] },
  stuntPark: { parts: [], layout: stuntLayout, bombs: [['tnt', 17, 6], ['mine', -17, 6], ['fireworks', 17, -8], ['barrel', -17, -8]], radius: 21, biomes: ['meadow', 'desert', 'badlands', 'snow', 'glowwood', 'blossom', 'jade', 'hollow', 'ember', 'cinder', 'cloudsea', 'hushwood'] },
  bowling: { parts: bowlingAlley, bare: [ALLEY.half + 1.2, ALLEY.length / 2 + 3], radius: 22, biomes: ['meadow', 'desert', 'badlands', 'snow', 'glowwood', 'blossom', 'jade', 'hollow', 'ember', 'cinder', 'cloudsea', 'hushwood'] },
  iceFort: { parts: iceFort, plants: ring('iceCrystals', 9, i => 1.5 + 0.9 * Math.abs(Math.sin(i * 2.4))), radius: 18, biomes: ['snow'] },
  temple: { parts: temple(0xd9d2c4, STONE_DARK), sizes: [0.8, 1.1], radius: 16, biomes: ['meadow', 'badlands'] },
  glowTemple: { parts: temple(0x7f9f9a, 0x47386b, 1), sizes: [0.8, 1.1], radius: 16, biomes: ['glowwood'] },
  mushroomRing: { parts: [], plants: ring('bigMushroom', 8, i => 0.9 + 0.8 * Math.abs(Math.sin(i * 1.9))), radius: 20, biomes: ['glowwood'] },
  podVillage: { parts: podVillage, radius: 18, biomes: ['jade'] },
  gateGarden: { parts: gateGarden, plants: ring('stoneLantern', 6, () => 1.1), radius: 18, biomes: ['blossom'] },
  voidSpires: { parts: voidSpires, plants: ring('voidShards', 7, i => 1.6 + (i % 3) * 0.7), radius: 19, biomes: ['hollow'] },
  emberGate: { parts: emberGate, sizes: [0.9, 1.3], bombs: [['tnt', 9, 8], ['barrel', -9, -8]], radius: 18, biomes: ['ember'] },
  skyGate: { parts: skyGate, sizes: [0.9, 1.1], radius: 18, biomes: ['cloudsea'] },
  brokenBridge: { parts: brokenBridge, radius: 21, biomes: ['cinder'] },
  chapel: { parts: chapel, sizes: [0.95, 1.2], plants: ring('mourningViolets', 9, i => 1 + (i % 3) * 0.5), radius: 16, biomes: ['hushwood'] },
} as const satisfies Record<string, StructureSpec>;

export type StructureKind = keyof typeof STRUCTURES;
export const STRUCTURE_KINDS = Object.keys(STRUCTURES) as StructureKind[];

export function structuresOf(b: Biome): StructureKind[] {
  return STRUCTURE_KINDS.filter(k => (STRUCTURES[k].biomes as readonly Biome[]).includes(b));
}

