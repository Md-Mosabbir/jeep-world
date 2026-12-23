/** Biome plants and stones. The thick ones are solid. */
import type { Blueprint, Part } from './blueprint';

const drum = (
  y: number, height: number, bottom: number, top: number, colour: number, more: Partial<Part> & { x?: number; z?: number; sides?: number } = {},
): Part => {
  const { x = 0, z = 0, sides = 7, ...rest } = more;
  return { at: [x, y + height / 2, z], colour, ...rest, drum: { bottom, top, height, sides } } as Part;
};

const CACTUS = 0x4f8a4b;
const BARK = 0x7a5a45;
const NEEDLE = 0x2f6b52;
const SNOW = 0xf3f8ff;

export const PLANTS = {
  cactus: [
    drum(-0.3, 3.6, 0.34, 0.28, CACTUS),
    { at: [0.55, 1.5, 0], box: [0.8, 0.26, 0.26], colour: CACTUS, solid: false },
    drum(1.4, 1.2, 0.2, 0.17, CACTUS, { x: 0.9, solid: false }),
    { at: [-0.5, 2, 0], box: [0.7, 0.24, 0.24], colour: CACTUS, solid: false },
    drum(1.9, 0.9, 0.18, 0.15, CACTUS, { x: -0.8, solid: false }),
    drum(3.25, 0.18, 0.16, 0.05, 0xff6f91, { solid: false }),
  ],
  deadTree: [
    drum(-0.3, 2.8, 0.26, 0.14, BARK),
    { at: [0.5, 2.5, 0], turn: [0, 0, -0.9], box: [0.14, 1.5, 0.14], colour: BARK, solid: false },
    { at: [-0.45, 2.2, 0.1], turn: [0.2, 0, 0.8], box: [0.12, 1.3, 0.12], colour: BARK, solid: false },
    { at: [0.05, 3, -0.3], turn: [-0.5, 0, 0], box: [0.11, 1.3, 0.11], colour: BARK, solid: false },
  ],
  pine: [
    drum(-0.3, 1.8, 0.28, 0.22, BARK),
    drum(1.1, 2.1, 1.7, 0.5, NEEDLE, { solid: false }),
    drum(2.5, 1.8, 1.3, 0.35, NEEDLE, { solid: false }),
    drum(3.7, 1.9, 0.95, 0.02, NEEDLE, { solid: false }),
    drum(2.55, 0.5, 1.02, 0.62, SNOW, { solid: false }),
    drum(3.8, 0.45, 0.88, 0.6, SNOW, { solid: false }),
    drum(4.85, 0.8, 0.44, 0.02, SNOW, { solid: false }),
  ],
  iceSpike: [
    drum(-1, 6, 1, 0.05, 0x9fdcf5, { sides: 5, glow: 0.15 }),
    drum(-1, 3.6, 0.7, 0.05, 0xc3ecfb, { x: 1.1, z: 0.4, sides: 5, glow: 0.15 }),
    drum(-1, 2.8, 0.6, 0.05, 0xb1e3f8, { x: -0.7, z: 0.9, sides: 5, glow: 0.15 }),
  ],
  hoodoo: [
    drum(-1, 3, 1.5, 1.05, 0xa8452f),
    drum(2, 1.4, 1.05, 0.9, 0xe08b52),
    drum(3.4, 1.8, 0.9, 0.7, 0xb9502f),
    drum(5.2, 0.9, 1.3, 1.1, 0x8e3b2c),
  ],
  crystal: [
    drum(-0.5, 2.6, 0.42, 0.04, 0x7de8ff, { sides: 5, glow: 1, solid: false }),
    drum(-0.5, 1.8, 0.3, 0.04, 0xc08bff, { x: 0.5, z: 0.2, sides: 5, glow: 1, solid: false }),
    drum(-0.5, 1.5, 0.28, 0.04, 0x7de8ff, { x: -0.4, z: 0.35, sides: 5, glow: 1, solid: false }),
  ],
  bigMushroom: [
    drum(-0.4, 4.6, 0.5, 0.36, 0xe9dcc3),
    drum(3.9, 0.5, 2, 2.3, 0xf0b6d8, { sides: 10, glow: 0.35 }),
    drum(4.4, 1.3, 2.3, 0.7, 0xb0469a, { sides: 10, glow: 0.25 }),
  ],
} satisfies Record<string, Blueprint>;

export type PlantKind = keyof typeof PLANTS;
