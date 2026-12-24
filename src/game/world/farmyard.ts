/**
 * What stands in a farmyard: a red barn, silos, a grain bin, a washing line and
 * stacked bales. Sizes and outlines after Too Close (MIT-0,
 * src/views/land/farm.ts), made smaller, thicker and in flat bright colours.
 * Local +z is the front.
 */
import { ExtrudeGeometry, Shape } from 'three/webgpu';
import { BALE, baleGeometry } from '../scene/bale';
import type { V3 } from '../physics/math';
import type { Blueprint, Part } from './blueprint';
import { DEEP, WOOD, block, hide, post } from './masonry';

const BARN_RED = 0xcf3b30;
const BARN_DEEP = 0xa82a26;
const CREAM = 0xfbf1dc;
const SLATE = 0x56647f;
const TIN = 0xb9cbd8;
const LIT = 0xffd27a;
const seen = { solid: false } as const;

/** Half its width and length, and the roof's corners: eave, knee, ridge. */
const BARN = { half: 4, long: 6, eave: 3.6, knee: [2.6, 5.5], ridge: 6.9 } as const;

/** A beam in the plane of a wall that faces ±z, from one point to another. */
const beam = (a: readonly [number, number], b: readonly [number, number], z: number, thick: number, colour: number, deep = 0.16): Part =>
  block((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z, Math.hypot(b[0] - a[0], b[1] - a[1]), thick, deep, colour, { ...seen, turn: [0, 0, Math.atan2(b[1] - a[1], b[0] - a[0])] });

/** A door leaf: a deeper red panel in a cream frame, with a cross. */
const leaf = (x: number, y: number, w: number, h: number, z: number): Part[] => {
  const [l, r, b, t] = [x - w / 2, x + w / 2, y - h / 2, y + h / 2];
  const face = z + Math.sign(z) * 0.06;
  return [
    block(x, y, z, w, h, 0.12, BARN_DEEP, { ...seen, skin: 'planks' }),
    beam([l, b], [r, b], face, 0.18, CREAM), beam([l, t], [r, t], face, 0.18, CREAM),
    beam([l, b], [l, t], face, 0.18, CREAM), beam([r, b], [r, t], face, 0.18, CREAM),
    beam([l, b], [r, t], face, 0.15, CREAM, 0.13), beam([l, t], [r, b], face, 0.15, CREAM, 0.12),
  ];
};

const { half, long, eave, knee: [kx, ky], ridge } = BARN;

function barnBody() {
  const s = new Shape();
  s.moveTo(-half, -DEEP);
  for (const [x, y] of [[half, -DEEP], [half, eave], [kx, ky], [0, ridge], [-kx, ky], [-half, eave]] as const) s.lineTo(x, y);
  s.closePath();
  return new ExtrudeGeometry(s, { depth: long * 2, bevelEnabled: false }).translate(0, 0, -long);
}

/** One slope of the roof, a slab from (x0, y0) up to (x1, y1). */
const slope = (x0: number, y0: number, x1: number, y1: number): Part[] => [1, -1].map(s => beam([s * x0, y0], [s * x1, y1], 0, 0.26, SLATE, long * 2 + 1.1)).map(p => ({ ...p, skin: 'tiles' as const }));

export const barn: Blueprint = [
  { at: [0, 0, 0], colour: BARN_RED, skin: 'planks', made: barnBody, solid: false },
  ...slope(half + 0.45, eave - 0.42, kx - 0.06, ky + 0.16),
  ...slope(kx + 0.1, ky + 0.08, -0.06, ridge + 0.17),
  // Cream boards up the corners and along the gables.
  ...[-1, 1].flatMap(end => [
    ...[-1, 1].flatMap(s => [
      block(s * half, eave / 2 - DEEP / 2, end * long, 0.3, eave + DEEP, 0.3, CREAM, seen),
      beam([s * half, eave - 0.05], [s * kx, ky - 0.1], end * (long + 0.05), 0.26, CREAM),
      beam([s * kx, ky - 0.1], [0, ridge - 0.12], end * (long + 0.05), 0.26, CREAM),
    ]),
    ...leaf(-0.92, 1.5, 1.7, 2.9, end * (long + 0.06)),
    ...leaf(0.92, 1.5, 1.7, 2.9, end * (long + 0.06)),
    ...leaf(0, 4.75, 1.35, 1.35, end * (long + 0.06)),
  ]),
  // Windows down each side, warm at night.
  ...[-1, 1].flatMap(s => [-3.6, 0, 3.6].flatMap(z => [
    block(s * half, 2.1, z, 0.22, 1.2, 1.2, CREAM, seen),
    block(s * (half + 0.03), 2.1, z, 0.24, 0.8, 0.8, LIT, { ...seen, glow: 0.7 }),
    block(s * (half + 0.05), 2.1, z, 0.26, 0.1, 0.9, CREAM, seen),
  ])),
  // The vent on the ridge.
  block(0, ridge + 0.5, 0, 1.1, 1, 1.1, CREAM, seen),
  { at: [0, ridge + 1.35, 0], turn: [0, Math.PI / 4, 0], colour: SLATE, solid: false, drum: { bottom: 1.05, top: 0.06, height: 0.8, sides: 4 } },
  { at: [0, ridge + 1.85, 0], colour: 0xffc32e, solid: false, ball: [0.16, 0.16, 0.16] },
  // What you hit: the walls and the roof over them.
  hide(block(0, eave / 2 - DEEP / 2, 0, half * 2, eave + DEEP, long * 2, BARN_RED)),
  hide(block(0, (eave + ky) / 2, 0, (half + kx), ky - eave, long * 2 + 0.8, BARN_RED)),
  hide(block(0, (ky + ridge) / 2, 0, kx, ridge - ky, long * 2 + 0.8, BARN_RED)),
];

const hoops = (radius: number, from: number, to: number, n: number, colour: number): Part[] =>
  Array.from({ length: n }, (_, i) => post(0, 0, 0.2, radius, radius, colour, 14, from + ((to - from) * i) / (n - 1), seen));

export const silo: Blueprint = [
  post(0, 0, 0.5, 2.05, 2, 0xb3a898, 14, 0, seen),
  post(0, 0, 9.4, 1.75, 1.75, CREAM, 14, 0, { skin: 'stone' }),
  ...hoops(1.83, 1.4, 8.9, 5, TIN),
  { at: [0, 9.4, 0], colour: BARN_RED, skin: 'tin', ball: [1.88, 1.35, 1.88], fine: true },
  { at: [0, 10.8, 0], colour: CREAM, solid: false, ball: [0.26, 0.26, 0.26] },
  // The chute down its side.
  block(0, 4.6, 1.78, 0.75, 9, 0.5, BARN_RED, seen),
];

export const grainBin: Blueprint = [
  post(0, 0, 0.35, 2.6, 2.5, 0xb3a898, 14, 0, seen),
  post(0, 0, 3.7, 2.2, 2.2, TIN, 14, 0, { skin: 'tin' }),
  ...hoops(2.27, 1.1, 3.4, 3, 0x93aabd),
  post(0, 0, 1.35, 2.5, 0.4, SLATE, 14, 3.7, { skin: 'tin' }),
  post(0, 0, 0.35, 0.45, 0.38, CREAM, 14, 5, seen),
  block(0, 1.3, 2.2, 1, 1.9, 0.2, SLATE, seen),
];

/** Washing on a line, in every colour. */
export const washing: Blueprint = [
  ...[-2.6, 2.6].flatMap(x => [post(x, 0, 2.3, 0.11, 0.09, WOOD), block(x, 2.2, 0, 0.12, 0.12, 1, WOOD, seen)]),
  block(0, 2.16, 0, 5.2, 0.05, 0.05, CREAM, seen),
  ...[0x3f8fd6, 0xffc32e, 0xfbf7ef, 0xe2589c, 0x3c9d45].map((colour, i): Part =>
    block(-1.9 + i * 0.95, 1.62 + (i % 2) * 0.12, 0, 0.72, 1.05 - (i % 2) * 0.25, 0.07, colour, { ...seen, turn: [0.12 * (i % 2 ? 1 : -1), 0, 0] })),
];

const bale = (x: number, y: number, z: number, yaw = 0): Part[] => [
  { at: [x, y, z], turn: [0, yaw, 0], colour: 0, made: baleGeometry, solid: false },
  hide({ at: [x, y + BALE.radius * 0.86, z], turn: [0, yaw, Math.PI / 2] as V3, colour: 0xe3b44c, drum: { bottom: BALE.radius * 0.95, top: BALE.radius * 0.95, height: BALE.width, sides: 12 } }),
];

/** Two bales with a third on top. */
export const baleStack: Blueprint = [...bale(0, -0.03, -0.95), ...bale(0.08, -0.03, 0.95), ...bale(-0.05, 1.52, 0)];
