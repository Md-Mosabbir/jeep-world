/**
 * Structures: built things found anywhere in the world. Each stands on ground
 * levelled for it (see sites.ts). Local +z is the front.
 */
import type { Biome } from './biomes';
import type { V3 } from '../physics/math';
import { hash2 } from '../scene/hash';
import type { Paint, TownPiece } from '../scene/town';
import type { Blueprint, KitPart, Part } from './blueprint';
import type { PlantKind } from './plants';

const STONE = 0xb3a898;
const STONE_DARK = 0x8f867a;
const SAND = 0xe3b873;
const SAND_DARK = 0xc99a55;
const WOOD = 0x9a6b45;
const RED = 0xd8352a;
const YELLOW = 0xffc32e;

/** Everything goes this far into the ground, so nothing floats. */
const DEEP = 1.5;

const post = (x: number, z: number, height: number, bottom: number, top: number, colour: number, sides = 8, y = 0, more: Partial<Part> = {}): Part =>
  ({ at: [x, y + height / 2 - (y ? 0 : DEEP / 2), z], colour, ...more, drum: { bottom, top, height: height + (y ? 0 : DEEP), sides } }) as Part;
const block = (x: number, y: number, z: number, w: number, h: number, d: number, colour: number, more: Partial<Part> = {}): Part =>
  ({ at: [x, y, z], box: [w, h, d], colour, ...more }) as Part;
/** A ramp up along +z (or -z when `back`), `run` long and `rise` high, starting at z. */
function ramp(x: number, z: number, width: number, run: number, rise: number, colour: number, back = false): Part {
  const dir = back ? -1 : 1;
  const angle = Math.atan2(rise, run);
  const long = Math.hypot(run, rise);
  const thick = 0.4;
  return block(x, rise / 2 - (thick / 2) * Math.cos(angle), z + (dir * run) / 2, width, thick, long, colour, { turn: [-dir * angle, 0, 0] });
}

/** One cell of the town kit, in metres. */
const CELL = 3;
/** Which way a wall faces: the kit's own stand on the +x side. */
const EAST = 0;
const NORTH = Math.PI / 2;
const WEST = Math.PI;
const SOUTH = -Math.PI / 2;
const hide = (p: Part): Part => ({ ...p, hidden: true });

interface HouseStyle {
  paint: Paint;
  steep: boolean;
  floors: number;
  /** Cells along the ridge; it is always two across. */
  long: number;
}

/** A house with its door towards local +z after turning by a quarter-free `yaw`. */
function house(x: number, z: number, yaw: number, { paint, steep, floors, long }: HouseStyle, seed: number): (Part | KitPart)[] {
  const out: (Part | KitPart)[] = [];
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const put = (piece: TownPiece, cx: number, y: number, cz: number, turn: number) =>
    out.push({ piece, at: [x + (cx * cos + cz * sin) * CELL, y * CELL, z + (cz * cos - cx * sin) * CELL], yaw: yaw + turn, scale: CELL, paint });
  const pick = (k: number, from: readonly TownPiece[]) => from[Math.floor(hash2(seed, k, 77) * from.length)]!;
  const low = ['wall', 'wall-window-shutters', 'wall-window-round', 'wall-detail-cross', 'wall-window-glass'] as const;
  const high = ['wall-wood-window-shutters', 'wall-wood-detail-cross', 'wall-wood-window-glass', 'wall-wood'] as const;
  const mid = (long - 1) / 2;
  let k = 0;
  for (let f = 0; f < floors; f++) {
    const walls = f ? high : low;
    for (let i = 0; i < long; i++) {
      put(pick(k++, walls), 0.5, f, i - mid, EAST);
      put(pick(k++, walls), -0.5, f, i - mid, WEST);
    }
    for (const cx of [-0.5, 0.5]) {
      put(!f && cx > 0 ? 'wall-door' : pick(k++, walls), cx, f, mid, SOUTH);
      put(pick(k++, walls), cx, f, -mid, NORTH);
    }
  }
  // Two slopes that meet at a ridge along z. The kit's `left` and `right` pieces close the ends.
  const r = steep ? 'roof-high' : 'roof';
  for (let i = 0; i < long; i++) {
    const first = i === 0;
    const last = i === long - 1;
    const slope = (side: 'left' | 'right') => (steep ? (`roof-high-${side}` as const) : (`roof-${side}` as const));
    put(last ? slope('left') : first ? slope('right') : r, -0.5, floors, i - mid, EAST);
    put(last ? slope('right') : first ? slope('left') : steep && hash2(seed, i, 5) < 0.5 ? 'roof-high-window' : r, 0.5, floors, i - mid, WEST);
  }
  put('chimney', 0, floors + (steep ? 0.35 : 0), -mid + 0.1, EAST);
  put('chimney-top', 0, floors + (steep ? 1.35 : 1), -mid + 0.1, EAST);
  // Warm light behind the windows, and what you bump into.
  out.push(
    block(x, floors * CELL * 0.5, z, 2 * CELL - 0.75, floors * CELL - 0.4, long * CELL - 0.75, 0xffd27a, { turn: [0, yaw, 0], glow: 0.7, solid: false }),
    hide(block(x, (floors * CELL - DEEP) / 2, z, 2 * CELL, floors * CELL + DEEP, long * CELL, 0xf1e7d4, { turn: [0, yaw, 0] })),
    hide(block(x, (floors + 0.35) * CELL, z, CELL, 0.7 * CELL, long * CELL, 0xc8553d, { turn: [0, yaw, 0] })),
    block(x, -0.6, z, 2 * CELL - 0.1, 1.3, long * CELL - 0.1, STONE_DARK, { turn: [0, yaw, 0], solid: false }),
  );
  return out;
}

const village = (paints: readonly Paint[], steep: boolean): Blueprint => {
  const parts: (Part | KitPart)[] = [];
  const paint = paints[0]!;
  const n = 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.5;
    parts.push(...house(Math.sin(a) * 15.5, Math.cos(a) * 15.5, a + Math.PI, { paint: paints[i % paints.length]!, steep, floors: 1 + (i % 2), long: 2 + (i % 3 === 0 ? 1 : 0) }, i + 1));
    const b = a + Math.PI / n;
    if (i % 2) parts.push({ piece: 'lantern', at: [Math.sin(b) * 11, 0, Math.cos(b) * 11], scale: 2.4, paint });
    if (i === 0 || i === 4) parts.push({ piece: i ? 'stall-green' : 'stall-red', at: [Math.sin(b) * 12.5, 0, Math.cos(b) * 12.5], yaw: b + Math.PI, scale: 2.4, paint });
    if (i === 2) parts.push({ piece: 'cart-high', at: [Math.sin(b) * 13, 0, Math.cos(b) * 13], yaw: b + 0.7, scale: 2.4, paint });
  }
  // The fountain in the square.
  parts.push({ piece: 'fountain-round-detail', at: [0, 0, 0], scale: 2.2, paint }, hide(post(0, 0, 1, 2.2, 2.2, STONE, 10)));
  return parts;
};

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

/** Kickers both ways, with a table to clear and a tall quarter pipe at each end. */
const stuntPark: Blueprint = [
  ramp(0, -17, 7, 10, 3.4, YELLOW),
  ramp(0, 17, 7, 10, 3.4, RED, true),
  block(0, 0.7, 0, 7, 3.4, 5, WOOD),
  ...[-1, 1].flatMap(s => [
    ramp(s * 11, s * -4, 5, 8, 4.6, s > 0 ? RED : YELLOW, s < 0),
    post(s * 6, -20, 6, 0.12, 0.12, 0xf7f3ea),
    block(s * 6 + 0.8, 5.4, -20, 1.5, 0.9, 0.08, s > 0 ? RED : YELLOW, { solid: false }),
  ]),
];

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
  /** Big plants and crystals that belong to it. */
  plants?: readonly Planted[];
  /** Ground levelled for it (m from its middle). */
  radius: number;
  biomes: readonly Biome[];
}

export const STRUCTURES = {
  castle: { parts: castle({ plaster: 0xcfc4b2, stone: STONE_DARK, red: 0xc8553d }), radius: 21, biomes: ['meadow', 'badlands'] },
  snowCastle: { parts: castle({ plaster: 0xc4d3e6, stone: 0x7c92b5, wood: 0x8fa3c2, boards: 0x6f86ad, red: 0x3f6fb0, green: 0xf0f6ff }), radius: 21, biomes: ['snow'] },
  village: { parts: village([{ plaster: 0xf3e6cf, red: 0xd2553a }, { plaster: 0xf0d9ae, red: 0x3f7f8c, wood: 0x8a5a3c }], true), radius: 21, biomes: ['meadow'] },
  desertVillage: { parts: village([{ plaster: 0xf0d59c, stone: SAND_DARK, green: 0xd98a4a, boards: 0xc99a62 }, { plaster: 0xf7e7c4, stone: SAND_DARK, green: 0x3f9c9a, boards: 0xb98a58 }], false), radius: 21, biomes: ['desert'] },
  snowVillage: { parts: village([{ plaster: 0xdfe6f2, red: 0xf4f8ff, wood: 0x7a4f3a, boards: 0x9c5f45 }, { plaster: 0xcfdcee, red: 0xe6eefb, wood: 0x5d4a52, boards: 0x7c5a5e }], true), radius: 21, biomes: ['snow'] },
  pyramid: { parts: pyramid, radius: 26, biomes: ['desert'] },
  arch: { parts: arch(0xd9774a, 0xa8452f), radius: 17, biomes: ['badlands', 'desert'] },
  stuntPark: { parts: stuntPark, radius: 21, biomes: ['meadow', 'desert', 'badlands', 'snow', 'glowwood'] },
  iceFort: { parts: iceFort, plants: ring('iceCrystals', 9, i => 1.5 + 0.9 * Math.abs(Math.sin(i * 2.4))), radius: 18, biomes: ['snow'] },
  temple: { parts: temple(0xd9d2c4, STONE_DARK), radius: 16, biomes: ['meadow', 'badlands'] },
  glowTemple: { parts: temple(0x7f9f9a, 0x47386b, 1), radius: 16, biomes: ['glowwood'] },
  mushroomRing: { parts: [], plants: ring('bigMushroom', 8, i => 0.9 + 0.8 * Math.abs(Math.sin(i * 1.9))), radius: 20, biomes: ['glowwood'] },
} as const satisfies Record<string, StructureSpec>;

export type StructureKind = keyof typeof STRUCTURES;
export const STRUCTURE_KINDS = Object.keys(STRUCTURES) as StructureKind[];

export function structuresOf(b: Biome): StructureKind[] {
  return STRUCTURE_KINDS.filter(k => (STRUCTURES[k].biomes as readonly Biome[]).includes(b));
}

