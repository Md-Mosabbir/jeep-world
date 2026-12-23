/**
 * Structures: built things found anywhere in the world. Each stands on ground
 * levelled for it (see sites.ts). Local +z is the front.
 */
import type { Biome } from './biomes';
import type { Blueprint, Part } from './blueprint';

const STONE = 0xb3a898;
const STONE_DARK = 0x8f867a;
const SAND = 0xe3b873;
const SAND_DARK = 0xc99a55;
const WOOD = 0x9a6b45;
const RED = 0xd8352a;
const YELLOW = 0xffc32e;
const ICE = 0xa9def2;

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

const castle = (wall: number, dark: number, roof: number): Blueprint => {
  const r = 15;
  const parts: Part[] = [];
  for (const [x, z] of [[-r, -r], [r, -r], [-r, r], [r, r]] as const) {
    parts.push(post(x, z, 10, 3, 2.7, wall));
    parts.push(post(x, z, 1.2, 3.4, 3.4, dark, 8, 10));
    parts.push(post(x, z, 4, 3.6, 0.05, roof, 8, 11.2));
  }
  for (const s of [-1, 1]) {
    parts.push(block(s * r, 2.5, 0, 1.6, 8, 2 * r - 4, wall));
    // Front and back walls leave a gate wide enough for a drift.
    for (const side of [-1, 1]) parts.push(block(side * 9, 2.5, s * r, 7, 8, 1.6, wall));
    parts.push(block(0, 7.4, s * r, 12, 2, 1.8, dark));
    for (let k = -2; k <= 2; k++) parts.push(block(k * 2.4, 8.9, s * r, 1.2, 1, 1.8, wall));
    for (let k = -4; k <= 4; k++) parts.push(block(s * r, 7, k * 2.6, 1.8, 1, 1.2, wall));
  }
  parts.push(ramp(0, -3.5, 5, 7, 2.2, WOOD));
  return parts;
};

const house = (x: number, z: number, yaw: number, wall: number, roof: number): Part[] => {
  const turned = (px: number, pz: number): [number, number] => [
    x + px * Math.cos(yaw) + pz * Math.sin(yaw),
    z + pz * Math.cos(yaw) - px * Math.sin(yaw),
  ];
  const [dx, dz] = turned(0, 2.55);
  const [wx, wz] = turned(1.6, 2.55);
  return [
    block(x, 1, z, 5.4, 4.6, 5, wall, { turn: [0, yaw, 0] }),
    // Four sides make a hipped roof; turned 45 degrees to line up with the walls.
    { at: [x, 4.6, z], turn: [0, yaw + Math.PI / 4, 0], colour: roof, drum: { bottom: 4.6, top: 0.6, height: 2.8, sides: 4 } },
    block(dx, 0.9, dz, 1.2, 2.2, 0.12, 0x6e4a2f, { turn: [0, yaw, 0], solid: false }),
    block(wx, 1.8, wz, 0.9, 0.9, 0.12, 0xffd27a, { turn: [0, yaw, 0], solid: false, glow: 1 }),
  ];
};

const village = (walls: readonly number[], roofs: readonly number[]): Blueprint => {
  const parts: Part[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.5;
    parts.push(...house(Math.sin(a) * 15, Math.cos(a) * 15, a + Math.PI, walls[i % walls.length]!, roofs[i % roofs.length]!));
  }
  parts.push(post(0, 0, 1.1, 1.6, 1.6, STONE, 10), post(-1.2, 0, 3, 0.12, 0.12, WOOD), post(1.2, 0, 3, 0.12, 0.12, WOOD));
  parts.push(post(0, 0, 1, 2, 0.1, 0xc8553d, 4, 3));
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
  ...Array.from({ length: 11 }, (_, i): Part => {
    // One gap in the ring is the way in.
    const a = ((i + 1) / 12) * Math.PI * 2;
    const h = 6 + 4 * Math.abs(Math.sin(i * 2.4));
    return post(Math.sin(a) * 15, Math.cos(a) * 15, h, 1.9, 0.1, ICE, 5, 0, { glow: 0.2 });
  }),
  { at: [0, 1.2, -4], colour: 0xf3f8ff, drum: { bottom: 4.6, top: 3.4, height: 3.4, sides: 12 } },
  { at: [0, 3.7, -4], colour: 0xf3f8ff, drum: { bottom: 3.4, top: 0.9, height: 1.8, sides: 12 } },
  block(0, 0.6, 0.6, 2.2, 2.8, 1.8, 0xd6ebf7),
];

const temple = (stone: number, dark: number, glow = 0): Blueprint => [
  block(0, 0, 0, 20, 3, 14, dark, { top: stone }),
  ramp(0, -15, 8, 8, 1.5, stone),
  ramp(0, 15, 8, 8, 1.5, stone, true),
  ...[-8, -4.6, 4.6, 8].flatMap(x => [-5, 5].map(z => post(x, z, x === 8 && z === 5 ? 3 : 7, 0.8, 0.65, stone, 8, 1.5))),
  block(-6.3, 9, 0, 6, 1, 12, dark),
  block(6.3, 9, -3, 6, 1, 6, dark),
  ...(glow ? [-1, 1].map(s => post(s * 6.3, 0, 1.6, 0.7, 0.05, 0x8ef6d8, 5, 1.5, { glow })) : []),
];

const mushroomRing: Blueprint = Array.from({ length: 7 }, (_, i) => {
  const a = (i / 7) * Math.PI * 2;
  const x = Math.sin(a) * 15;
  const z = Math.cos(a) * 15;
  const h = 6 + 5 * Math.abs(Math.sin(i * 1.9));
  const cap = i % 2 ? 0x4f6fd0 : 0xb0469a;
  return [
    post(x, z, h, 1, 0.7, 0xe9dcc3),
    post(x, z, 0.8, 3.8, 4.4, 0xf0b6d8, 12, h - 0.2, { glow: 0.5 }),
    post(x, z, 2.2, 4.4, 1.2, cap, 12, h + 0.6, { glow: 0.3 }),
  ];
}).flat();

export interface StructureSpec {
  parts: Blueprint;
  /** Ground levelled for it (m from its middle). */
  radius: number;
  biomes: readonly Biome[];
}

export const STRUCTURES = {
  castle: { parts: castle(STONE, STONE_DARK, 0xc8553d), radius: 20, biomes: ['meadow', 'badlands'] },
  snowCastle: { parts: castle(0xc4d3e6, 0x8fa3c2, 0x3f6fb0), radius: 20, biomes: ['snow'] },
  village: { parts: village([0xf1e7d4, 0xe9cfa5], [0xc8553d, 0x4c7a8f]), radius: 20, biomes: ['meadow'] },
  desertVillage: { parts: village([SAND, 0xf2dcae], [SAND_DARK, 0xb85c3c]), radius: 20, biomes: ['desert'] },
  pyramid: { parts: pyramid, radius: 26, biomes: ['desert'] },
  arch: { parts: arch(0xd9774a, 0xa8452f), radius: 17, biomes: ['badlands', 'desert'] },
  stuntPark: { parts: stuntPark, radius: 21, biomes: ['meadow', 'desert', 'badlands', 'snow', 'glowwood'] },
  iceFort: { parts: iceFort, radius: 18, biomes: ['snow'] },
  temple: { parts: temple(0xd9d2c4, STONE_DARK), radius: 16, biomes: ['meadow', 'badlands'] },
  glowTemple: { parts: temple(0x7f9f9a, 0x47386b, 1), radius: 16, biomes: ['glowwood'] },
  mushroomRing: { parts: mushroomRing, radius: 20, biomes: ['glowwood'] },
} as const satisfies Record<string, StructureSpec>;

export type StructureKind = keyof typeof STRUCTURES;
export const STRUCTURE_KINDS = Object.keys(STRUCTURES) as StructureKind[];

export function structuresOf(b: Biome): StructureKind[] {
  return STRUCTURE_KINDS.filter(k => (STRUCTURES[k].biomes as readonly Biome[]).includes(b));
}

