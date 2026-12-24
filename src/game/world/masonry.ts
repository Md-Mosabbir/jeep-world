/** The shapes structures and pieces are built from. Local +z is the front. */
import { hash2 } from '../scene/hash';
import type { Paint, TownPiece } from '../scene/town';
import type { Skin } from '../scene/skins';
import type { Blueprint, KitPart, Part } from './blueprint';

export const STONE = 0xb3a898;
export const STONE_DARK = 0x8f867a;
export const SAND = 0xe3b873;
export const SAND_DARK = 0xc99a55;
export const WOOD = 0x9a6b45;
export const RED = 0xd8352a;
export const YELLOW = 0xffc32e;

/** Everything goes this far into the ground, so nothing floats. */
export const DEEP = 1.5;

/** The same parts, those that don't say otherwise painted as `skin`. */
export const clad = (skin: Skin, parts: Blueprint): Blueprint => parts.map(p => ('piece' in p || p.skin ? p : { ...p, skin }));
/** The same parts, higher up. */
export const lifted = (up: number, parts: Blueprint): Blueprint => parts.map(p => ({ ...p, at: [p.at[0], p.at[1] + up, p.at[2]] }));

export const post = (x: number, z: number, height: number, bottom: number, top: number, colour: number, sides = 8, y = 0, more: Partial<Part> = {}): Part =>
  ({ at: [x, y + height / 2 - (y ? 0 : DEEP / 2), z], colour, ...more, drum: { bottom, top, height: height + (y ? 0 : DEEP), sides } }) as Part;
export const block = (x: number, y: number, z: number, w: number, h: number, d: number, colour: number, more: Partial<Part> = {}): Part =>
  ({ at: [x, y, z], box: [w, h, d], colour, ...more }) as Part;
/** A ramp up along +z (or -z when `back`), `run` long and `rise` high, starting at z. */
export function ramp(x: number, z: number, width: number, run: number, rise: number, colour: number, back = false): Part {
  const dir = back ? -1 : 1;
  const angle = Math.atan2(rise, run);
  const long = Math.hypot(run, rise);
  const thick = 0.4;
  return block(x, rise / 2 - (thick / 2) * Math.cos(angle), z + (dir * run) / 2, width, thick, long, colour, { turn: [-dir * angle, 0, 0] });
}

/**
 * A round town square, raised like a low plinth: a sloping kerb of big stones
 * and cobbles laid in rings. The jeep drives up it anywhere.
 */
export const plaza = (radius: number, height: number, stones: readonly number[], joint: number): Part => ({
  at: [0, height / 2 - DEEP / 2, 0],
  colour: joint,
  drum: { bottom: radius + 1.4 + DEEP * 2, top: radius, height: height + DEEP, sides: 40 },
  cobbles: stones,
});

/** One cell of the town kit, in metres. */
export const CELL = 3;
/** Which way a wall faces: the kit's own stand on the +x side. */
export const EAST = 0;
export const NORTH = Math.PI / 2;
export const WEST = Math.PI;
export const SOUTH = -Math.PI / 2;
export const hide = (p: Part): Part => ({ ...p, hidden: true });

export interface HouseStyle {
  paint: Paint;
  steep: boolean;
  floors: number;
  /** Cells along the ridge; it is always two across. */
  long: number;
}

/** A house with its door towards local +z after turning by a quarter-free `yaw`. */
export function house(x: number, z: number, yaw: number, { paint, steep, floors, long }: HouseStyle, seed: number): (Part | KitPart)[] {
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
    block(x, -0.6, z, 2 * CELL - 0.1, 1.3, long * CELL - 0.1, STONE_DARK, { turn: [0, yaw, 0], solid: false, skin: 'stone' }),
  );
  return out;
}
