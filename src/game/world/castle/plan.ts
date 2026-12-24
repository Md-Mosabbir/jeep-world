/**
 * Which castle stands at a place: its colours, its tower heights, which side
 * the ramps are on and which traps it has. All from the seed of the place, so
 * it is the same castle each time and for everyone.
 */
import { hash2 } from '../../scene/hash';
import type { Structure } from '../sites';
import { trapsOf, type Trap } from './traps';

export interface CastleColours {
  stone: number;
  /** Lighter stone: ledges, corners, frames. */
  trim: number;
  /** Darker stone: foundations and what is in shade. */
  base: number;
  paving: number;
  roof: number;
  wood: number;
  cloth: number;
  cloth2: number;
  window: number;
  leaf: number;
  moat: number;
  /** The moat shines (lava). */
  hot: boolean;
  /** Snow on everything that faces up, 0..1. */
  snow: number;
}

export interface CastlePlan {
  /** -1: everything is the other way round (x changes sides). */
  mirror: 1 | -1;
  colours: CastleColours;
  /** How far the towers stand above the castle's floor (m), without their roofs. */
  heights: { keep: number; bigCorner: number; ruin: number; slim: number; gate: readonly [number, number] };
  traps: readonly Trap[];
  /** Numbers 0..1 for the small things, always the same: rand(k). */
  rand: (k: number) => number;
}

const ROOFS = [0xd9573a, 0x3d8299, 0x7d57a6, 0xc9466a, 0x3f8f78] as const;
const CLOTHS = [[0xd8352a, 0xffc94d], [0x2f6fb0, 0xf6efe0], [0x7a3fa0, 0xffc94d], [0x2f8f6a, 0xf6efe0]] as const;

const WARM: CastleColours = {
  stone: 0xd2b896, trim: 0xf0dcb8, base: 0xa4876f, paving: 0xc2a684, roof: ROOFS[0], wood: 0x9a6238, cloth: 0xd8352a, cloth2: 0xffc94d,
  window: 0xffc35a, leaf: 0x6f9a3c, moat: 0x3fa9a6, hot: false, snow: 0,
};
const SNOWY: Partial<CastleColours> = { stone: 0xa9b9d6, trim: 0xdde7f7, base: 0x7787ab, paving: 0xb4c3dc, wood: 0x7a5a58, leaf: 0x7fa08c, moat: 0x9fd6ea, snow: 0.95 };
const DARK: Partial<CastleColours> = { stone: 0x6d5566, trim: 0xa08290, base: 0x45384e, paving: 0x7b6270, roof: 0x4a3a5e, wood: 0x6b4438, cloth: 0xd8352a, cloth2: 0xffa034, window: 0xff8a34, leaf: 0x7a5a3c, moat: 0xff6a1c, hot: true };

export function planCastle(s: Pick<Structure, 'kind' | 'x' | 'z'>, seed: number): CastlePlan {
  const rand = (k: number) => hash2(Math.round(s.x) * 7 + k, Math.round(s.z), seed + 15100);
  const [cloth, cloth2] = CLOTHS[Math.floor(rand(2) * CLOTHS.length)]!;
  const own = { ...WARM, roof: ROOFS[Math.floor(rand(1) * ROOFS.length)]!, cloth, cloth2 };
  // One in five of the green country's is a dark fortress.
  const colours = s.kind === 'snowCastle' ? { ...own, ...SNOWY } : rand(3) < 0.2 ? { ...own, ...DARK } : own;
  return {
    mirror: rand(4) < 0.5 ? 1 : -1,
    colours,
    heights: { keep: 26 + 5 * rand(5), bigCorner: 16 + 5 * rand(6), ruin: 10 + 3 * rand(7), slim: 17 + 5 * rand(8), gate: [12.5 + 2.5 * rand(9), 12.5 + 2.5 * rand(10)] },
    traps: trapsOf(rand),
    rand,
  };
}
