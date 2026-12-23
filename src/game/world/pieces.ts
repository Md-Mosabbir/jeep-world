/**
 * The pieces villages and stunt parks are laid out from: houses in six styles
 * for each kind of land, and what stands between them.
 */
import type { Paint } from '../scene/town';
import type { Blueprint } from './blueprint';
import { DEEP, RED, SOUTH, STONE, STONE_DARK, WOOD, YELLOW, SAND_DARK, block, hide, house, post, ramp } from './masonry';

/** [paint, floors, cells long]. No two of a village's houses are alike. */
type Style = readonly [Paint, number, number];
const row = (steep: boolean, styles: readonly Style[], seed: number): Blueprint[] =>
  styles.map(([paint, floors, long], i) => house(0, 0, 0, { paint, steep, floors, long }, seed + i));

const meadow = row(true, [
  [{ plaster: 0xf3e6cf, red: 0xd2553a }, 1, 3],
  [{ plaster: 0xf0d9ae, red: 0x3f7f8c, wood: 0x8a5a3c }, 2, 2],
  [{ plaster: 0xe8efe0, red: 0x5a7d3f, wood: 0x7a4f36 }, 1, 2],
  [{ plaster: 0xf6d2c0, red: 0x9c4038 }, 2, 3],
  [{ plaster: 0xdfe6ea, red: 0x4a5f8a, wood: 0x6b4a3a }, 3, 2],
  [{ plaster: 0xf5e0a0, red: 0xc77a2c }, 1, 2],
], 1);
const desert = row(false, [
  [{ plaster: 0xf0d59c, stone: SAND_DARK, green: 0xd98a4a, boards: 0xc99a62 }, 1, 3],
  [{ plaster: 0xf7e7c4, stone: SAND_DARK, green: 0x3f9c9a, boards: 0xb98a58 }, 2, 2],
  [{ plaster: 0xe8b88a, stone: 0xb07a48, green: 0xb8442c, boards: 0xa87848 }, 1, 2],
  [{ plaster: 0xfaf0dc, stone: SAND_DARK, green: 0x3a6fa8, boards: 0xc99a62 }, 2, 3],
  [{ plaster: 0xe6cfa0, stone: 0xa88050, green: 0x7a8f4a, boards: 0xb98a58 }, 3, 2],
  [{ plaster: 0xf2c9a0, stone: SAND_DARK, green: 0xe0a83a, boards: 0x9c7048 }, 1, 2],
], 21);
const snow = row(true, [
  [{ plaster: 0xdfe6f2, red: 0xf4f8ff, wood: 0x7a4f3a, boards: 0x9c5f45 }, 1, 3],
  [{ plaster: 0xcfdcee, red: 0xe6eefb, wood: 0x5d4a52, boards: 0x7c5a5e }, 2, 2],
  [{ plaster: 0xc98a72, red: 0xf4f8ff, wood: 0x6b3f34, boards: 0x8f5548 }, 1, 2],
  [{ plaster: 0xe9e2d2, red: 0xeaf2ff, wood: 0x4f5f7a, boards: 0x66789a }, 2, 3],
  [{ plaster: 0xb8cbe0, red: 0xf4f8ff, wood: 0x44506b, boards: 0x5c6a88 }, 3, 2],
  [{ plaster: 0xd8c2b0, red: 0xe6eefb, wood: 0x7a4f3a, boards: 0x9c5f45 }, 1, 2],
], 41);

export const MEADOW_HOUSES = ['meadowHouse1', 'meadowHouse2', 'meadowHouse3', 'meadowHouse4', 'meadowHouse5', 'meadowHouse6'] as const;
export const DESERT_HOUSES = ['desertHouse1', 'desertHouse2', 'desertHouse3', 'desertHouse4', 'desertHouse5', 'desertHouse6'] as const;
export const SNOW_HOUSES = ['snowHouse1', 'snowHouse2', 'snowHouse3', 'snowHouse4', 'snowHouse5', 'snowHouse6'] as const;
type HouseKind = (typeof MEADOW_HOUSES)[number] | (typeof DESERT_HOUSES)[number] | (typeof SNOW_HOUSES)[number];
const named = (names: readonly HouseKind[], parts: Blueprint[]) => Object.fromEntries(names.map((n, i) => [n, parts[i]!]));
const HOUSES = { ...named(MEADOW_HOUSES, meadow), ...named(DESERT_HOUSES, desert), ...named(SNOW_HOUSES, snow) } as Record<HouseKind, Blueprint>;

const kicker = (colour: number): Blueprint => [ramp(0, -5, 7, 10, 3.4, colour)];
const quarter = (colour: number): Blueprint => [ramp(0, -4, 5, 8, 4.6, colour)];

const OTHERS = {
  lamp: [{ piece: 'lantern', at: [0, 0, 0], scale: 2.4 }],
  stallRed: [{ piece: 'stall-red', at: [0, 0, 0], yaw: SOUTH, scale: 2.4 }],
  stallGreen: [{ piece: 'stall-green', at: [0, 0, 0], yaw: SOUTH, scale: 2.4 }],
  bigStall: [
    { piece: 'stall-red', at: [-1.4, 0, 0], yaw: SOUTH, scale: 2.4 },
    { piece: 'stall-green', at: [1.4, 0, 0], yaw: SOUTH, scale: 2.4 },
    { piece: 'stall-green', at: [-1.4, 0, -2.6], yaw: -SOUTH, scale: 2.4 },
    { piece: 'stall-red', at: [1.4, 0, -2.6], yaw: -SOUTH, scale: 2.4 },
  ],
  cart: [{ piece: 'cart', at: [0, 0, 0], scale: 2.4 }],
  cartHigh: [{ piece: 'cart-high', at: [0, 0, 0], scale: 2.4 }],
  fountain: [{ piece: 'fountain-round-detail', at: [0, 0, 0], scale: 2.2 }, hide(post(0, 0, 1, 2.2, 2.2, STONE, 10))],
  well: [
    post(0, 0, 0.9, 1, 0.95, STONE, 10),
    post(0, 0, 0.04, 0.72, 0.72, 0x2f5f7a, 10, 0.9, { solid: false }),
    ...[-0.85, 0.85].map(x => block(x, 1.4, 0, 0.14, 2.4, 0.14, WOOD, { solid: false })),
    { at: [0, 2.75, 0], turn: [0, Math.PI / 4, 0], colour: 0xb8553d, solid: false, drum: { bottom: 1.55, top: 0.1, height: 0.8, sides: 4 } },
  ],
  campfire: [
    ...Array.from({ length: 7 }, (_, i) => post(Math.sin((i / 7) * 6.283) * 1.2, Math.cos((i / 7) * 6.283) * 1.2, 0.3, 0.32, 0.22, STONE_DARK, 6, 0, { solid: false })),
    ...[0, 1, 2].map(i => block(0, 0.3, 0, 0.22, 0.22, 1.7, WOOD, { turn: [0.2, (i * Math.PI) / 3, 0], solid: false })),
    post(0, 0, 1.3, 0.55, 0.02, 0xff8a2c, 6, 0.3, { glow: 1, solid: false }),
    post(0.1, 0.1, 0.8, 0.35, 0.02, 0xffd257, 6, 0.3, { glow: 1, solid: false }),
  ],
  barrels: [[-0.5, 0], [0.5, 0.2], [0, 0.95]].flatMap(([x, z]) => [
    post(x!, z!, 1.1, 0.42, 0.42, WOOD, 10, 0, { top: 0xc9a06a, solid: false }),
    post(x!, z!, 0.12, 0.45, 0.45, 0x4a4a50, 10, 0.5, { solid: false }),
  ]),
  woodpile: [[-0.7, 0.3], [0, 0.3], [0.7, 0.3], [-0.35, 0.88], [0.35, 0.88], [0, 1.46]].map(([x, y]) => ({
    at: [x!, y!, 0] as [number, number, number], turn: [Math.PI / 2, 0, 0] as [number, number, number], colour: 0x8a5f3e, top: 0xe3c48f, solid: false,
    drum: { bottom: 0.33, top: 0.33, height: 2.2, sides: 8 },
  })),
  hayBales: [block(-0.7, 0.45, 0, 1.3, 0.9, 0.9, 0xe0b552, { solid: false }), block(0.75, 0.45, 0.1, 1.3, 0.9, 0.9, 0xe8c266, { turn: [0, 0.2, 0], solid: false }), block(0, 1.3, 0, 1.3, 0.8, 0.9, 0xe0b552, { turn: [0, -0.15, 0], solid: false })],
  kickerYellow: kicker(YELLOW),
  kickerRed: kicker(RED),
  quarterYellow: quarter(YELLOW),
  quarterRed: quarter(RED),
  jumpTable: [block(0, 2.4 / 2 - DEEP / 2, 0, 7, 2.4 + DEEP, 5, WOOD)],
  stuntFlag: [post(0, 0, 6, 0.12, 0.12, 0xf7f3ea), block(0.8, 5.4, 0, 1.5, 0.9, 0.08, RED, { solid: false })],
} as const satisfies Record<string, Blueprint>;

export type PieceKind = HouseKind | keyof typeof OTHERS;
export const PIECES: Record<PieceKind, Blueprint> = { ...HOUSES, ...OTHERS };
export const PIECE_KINDS = Object.keys(PIECES) as PieceKind[];
