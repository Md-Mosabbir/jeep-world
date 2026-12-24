/**
 * What you bump into, for everything that isn't made of plain blocks already:
 * the trees, the kit's things (scene/kit.ts) and the town's pieces. Each shape
 * is as drawn, in the thing's own metres. Trunks only, never the leaves; null
 * is for what the jeep goes through.
 */
import type { TreeKind } from '../scene/foliage';
import type { KIT_KINDS } from '../scene/kit';
import type { TownPiece } from '../scene/town';
import type { Blueprint, Part } from './blueprint';
import { APRONS, apronSolid, type Aproned } from './grounds';
import { MARKET } from './structures';

const box = (x: number, y: number, z: number, w: number, h: number, d: number, turn?: [number, number, number]): Part => ({
  at: [x, y, z],
  colour: 0,
  box: [w, h, d],
  ...(turn ? { turn } : {}),
});
/** An upright round thing from `low` to `high`. */
const pole = (x: number, z: number, radius: number, low: number, high: number, top = radius): Part => ({
  at: [x, (low + high) / 2, z],
  colour: 0,
  drum: { bottom: radius, top, height: high - low, sides: 10 },
});

/** Bruno's trees, up to where they branch. */
export const TREE_SOLIDS: Record<TreeKind, Blueprint> = {
  oak: [pole(0, -0.04, 0.15, -0.5, 2.6)],
  birch: [pole(0, 0.01, 0.13, -0.5, 3.2)],
  cherry: [pole(0.05, -0.05, 0.17, -0.5, 2.3)],
  blossom: [pole(0.05, -0.05, 0.17, -0.5, 2.3)],
  gilded: [pole(0, 0.01, 0.13, -0.5, 3.2)],
  pale: [pole(0, -0.04, 0.15, -0.5, 2.6)],
  jade: [pole(0, 0, 0.22, -0.5, 9)],
  jadeTwin: [pole(0, 0, 0.24, -0.5, 7)],
};

export const KIT_SOLIDS: Record<(typeof KIT_KINDS)[number], Blueprint | null> = {
  fence: [box(0, 0.35, 0, 0.16, 1.5, 2.66)],
  log: [{ at: [0, 0.22, 0], turn: [0, 0, Math.PI / 2], colour: 0, drum: { bottom: 0.3, top: 0.3, height: 2.6, sides: 8 } }],
  stump: [pole(0, 0, 0.44, -0.4, 0.55)],
  hay: [{ at: [0, 0.82, 0], turn: [0, 0, Math.PI / 2], colour: 0, drum: { bottom: 0.9, top: 0.9, height: 1.3, sides: 12 } }],
  windPump: [pole(0, 0, 1.1, -0.5, 9.4, 0.2), pole(2.3, 0.5, 1.05, -0.4, 0.7)],
  // The tent and the crate; the firewood and the ring of stones are low.
  camp: [{ at: [0, 0.62, 0], turn: [Math.PI / 2, Math.PI, 0], colour: 0, drum: { bottom: 1.3, top: 1.3, height: 2.6, sides: 3 } }, box(2, 0.3, 1.6, 0.7, 0.6, 0.7, [0, 0.4, 0])],
  lamp: [pole(0, 0, 0.1, -0.5, 3.3)],
  stones: [
    box(-0.9, 1.2, 0, 0.8, 3.4, 0.6),
    box(0.9, 1.1, 0, 0.8, 3.2, 0.6),
    box(0, 3, 0, 2.9, 0.6, 0.7),
    box(1.45, 0.5, 3.73, 0.7, 2.2, 0.5, [-0.09, -1.2, 0.05]),
    box(-3.2, 0.54, 2.39, 0.7, 2.28, 0.5, [-0.08, -2.5, 0.08]),
    box(-3.16, 0.82, -2.45, 0.7, 2.84, 0.5, [0.06, -3.8, -0.11]),
    box(-3.4, 0.15, -2.2, 2.2, 0.55, 0.6, [0, 0.7, 0.05]),
  ],
  windmill: [box(0, 2.4, 0, 3, 7.2, 3), { at: [0, 7.5, 0], turn: [0, Math.PI / 4, 0], colour: 0, drum: { bottom: 2.1, top: 0.1, height: 3, sides: 4 } }],
  bench: [box(0, 0.2, -0.05, 2, 0.64, 0.5), box(0, 0.7, -0.29, 2, 0.6, 0.12)],
  bricks: [box(-0.4, 0.4, 0, 2.7, 1.3, 0.24)],
  crates: [
    box(0, 0.4, 0, 0.8, 0.8, 0.8, [0, 0.1, 0]),
    box(0.86, 0.4, 0.1, 0.8, 0.8, 0.8, [0, -0.15, 0]),
    box(0.4, 1.2, 0.05, 0.8, 0.8, 0.8, [0, 0.4, 0]),
    box(-1.1, 0.35, 0.9, 0.8, 0.8, 0.8, [0, 0.9, 0.4]),
  ],
  cones: null,
  outhouse: [box(0, 0.9, 0, 1.2, 2.6, 1.2)],
  lanterns: [pole(-3, 0, 0.09, -0.4, 3.3), pole(3, 0, 0.09, -0.4, 3.3)],
  stand: MARKET,
  turbine: [pole(0, 0, 0.95, -0.5, 24, 0.5)],
  // The ring of rocks at its foot, the tower, the lantern room.
  lighthouse: [pole(0, 0, 3.1, -1, 1.1, 2.5), pole(0, 0, 1.75, 1, 12, 1.2), pole(0, 0, 1.1, 12, 15)],
  /** A wedge of its own: rampSolid in scene/road.ts. */
  ramp: null,
  gantry: [pole(-5.8, 0, 0.22, -3, 6.4), pole(5.8, 0, 0.22, -3, 6.4), box(0, 6.1, 0, 12, 0.4, 0.4)],
};

// And the floors some of them bring along.
for (const kind of Object.keys(APRONS) as Aproned[]) KIT_SOLIDS[kind] = [...KIT_SOLIDS[kind]!, apronSolid(kind)];

/** One of Md's boards by the road (scene/boards.ts): two posts and the panel. */
export const BOARD_SOLIDS: Blueprint = [
  box(-2.2, 0.7, -0.36, 0.32, 8.6, 0.32),
  box(2.2, 0.7, -0.36, 0.32, 8.6, 0.32),
  box(0, 3.6, -0.13, 6.5, 3.5, 0.24),
];

/** Pieces of the town kit that stand by themselves, one cell to the metre. Walls and roofs have blocks behind them. */
export const TOWN_SOLIDS: Partial<Record<TownPiece, readonly Part[]>> = {
  'stall-red': [pole(0, -0.48, 0.05, -0.2, 1.2), pole(0, 0.46, 0.05, -0.2, 1.2)],
  'stall-green': [pole(0, -0.48, 0.05, -0.2, 1.2), pole(0, 0.46, 0.05, -0.2, 1.2)],
  cart: [box(0, 0.17, 0.05, 0.74, 0.74, 1.2)],
  'cart-high': [box(0, 0.25, 0.05, 0.74, 0.9, 1.2)],
  lantern: [pole(0, 0, 0.06, -0.3, 1.5)],
};
