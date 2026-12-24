/**
 * The big growths of the far lands, built from plain blocks and balls: fungus
 * trees, void coral, basalt organs, heaps of cloud. They stand among the
 * downloaded plants (plants.ts) and are drawn and hit the same way.
 */
import type { Blueprint, Part } from './blueprint';
import { block, post } from './masonry';

const ball = (x: number, y: number, z: number, r: number, colour: number, more: { squash?: number; glow?: number; solid?: boolean; fine?: boolean } = {}): Part => {
  const { squash = 1, ...rest } = more;
  return { at: [x, y, z], colour, ball: [r, r * squash, r], ...rest };
};
export { ball };

/** A thick stem, a wide cap that hangs over it, and lumps of light on the cap. */
const emberFungus: Blueprint = [
  post(0, 0, 3.4, 0.75, 0.5, 0x6d2c3a, 7),
  post(0.12, 0, 3.4, 0.5, 0.42, 0x7d3340, 7, 3.3),
  { at: [0.15, 6.4, 0], turn: [0.05, 0, 0.06], colour: 0x9c1420, solid: false, drum: { bottom: 2.9, top: 2.1, height: 1.5, sides: 8 } },
  { at: [0.2, 7.5, 0], turn: [0.05, 0.3, 0.06], colour: 0xb81d28, solid: false, drum: { bottom: 2.1, top: 0.9, height: 1.1, sides: 8 } },
  // The skirt of the cap hangs in rags.
  ...[0, 1, 2, 3, 4].map(i => {
    const a = i * 1.257 + 0.4;
    return block(0.15 + Math.sin(a) * 2.45, 5.2 - (i % 2) * 0.35, Math.cos(a) * 2.45, 0.9, 1.3 + (i % 3) * 0.5, 0.22, 0x7a0d1c, { turn: [0, a, 0], solid: false });
  }),
  ...[[1.7, 6.9, 1.2, 0.42], [-1.4, 6.7, 1.5, 0.36], [0.4, 5.5, 1.1, 0.4], [-1.2, 5.4, -0.9, 0.34], [1.3, 7.5, -0.9, 0.34]].map(([x, y, z, r]) => ball(x!, y!, z!, r!, 0xffa552, { glow: 1, solid: false })),
];

/** Branching stems that turn only at right angles, a pale bloom on every tip. */
const voidCoral: Blueprint = (() => {
  const out: Part[] = [];
  const stem = (x: number, y: number, z: number, h: number) => out.push(block(x, y + h / 2, z, 0.62, h, 0.62, 0x6f4a72, { solid: x === 0 && z === 0 }));
  const arm = (x: number, y: number, z: number, dx: number, dz: number) =>
    out.push(block(x + (dx * 1.3) / 2, y, z + (dz * 1.3) / 2, dx ? 1.6 : 0.56, 0.56, dz ? 1.6 : 0.56, 0x7d5680, { solid: false }));
  const bloom = (x: number, y: number, z: number) => {
    out.push(ball(x, y + 0.35, z, 0.62, 0xf0dcf2, { glow: 0.45, solid: false }));
    out.push(ball(x, y + 0.45, z, 0.3, 0xc77dff, { glow: 1, solid: false }));
  };
  stem(0, -1, 0, 6.2);
  arm(0, 2.6, 0, 1, 0), stem(1.4, 2.4, 0, 3.6), bloom(1.4, 6, 0);
  arm(0, 3.9, 0, -1, 0), stem(-1.4, 3.7, 0, 4.2), arm(-1.4, 6, 0, 0, 1), stem(-1.4, 5.8, 1.4, 2.6), bloom(-1.4, 7.9, 0), bloom(-1.4, 8.4, 1.4);
  arm(0, 4.9, 0, 0, -1), stem(0, 4.7, -1.4, 4.4), bloom(0, 9.1, -1.4);
  arm(1.4, 4.4, 0, 0, 1), stem(1.4, 4.2, 1.4, 2), bloom(1.4, 6.2, 1.4);
  return out;
})();

/** A black needle of rock with a stone of light that hangs over it. */
const monolith: Blueprint = [
  post(0, 0, 19, 2.6, 1.9, 0x2a1d38, 6),
  post(0.9, 0.9, 11, 1.5, 0.9, 0x35264a, 5),
  post(-1.2, 0.5, 7, 1.4, 0.8, 0x241830, 5),
  ...[3, 8.5, 14].map(y => post(0, 0, 0.28, 2.7 - y * 0.035, 2.7 - y * 0.035, 0xc77dff, 6, y, { glow: 0.9, solid: false })),
  { at: [0, 22.3, 0], colour: 0xe58bff, glow: 1, solid: false, drum: { bottom: 1.1, top: 0.02, height: 1.7, sides: 4 } },
  { at: [0, 20.6, 0], colour: 0xe58bff, glow: 1, solid: false, drum: { bottom: 0.02, top: 1.1, height: 1.7, sides: 4 } },
];

/** Six-sided columns packed like the pipes of an organ, light at the broken tops, embers in the cracks. */
const organPipes: Blueprint = (
  [[0, 0, 7.6], [1.35, 0.2, 5.4], [-1.3, 0.35, 6.2], [0.65, 1.25, 4], [-0.7, 1.35, 2.7], [0.6, -1.2, 5], [-0.75, -1.15, 3.4], [2, 1.35, 1.9], [-2, -0.8, 1.6]] as const
).map(([x, z, h], i): Part => post(x, z, h, 0.8, 0.76, [0x5b5864, 0x6b6774, 0x4c4956][i % 3]!, 6, 0, { top: 0x9a94a2 })).concat([
  ball(0.6, 0.1, 0.3, 1.5, 0xff7a2a, { squash: 0.35, glow: 1, solid: false }),
  ball(-1.6, 0.05, 1.2, 0.7, 0xffb04a, { squash: 0.35, glow: 1, solid: false }),
]);

/** Cloud that has come down and settled. The jeep goes through it. */
const cloudHeap: Blueprint = (
  [[0, 1.1, 0, 2.1], [1.9, 0.7, 0.4, 1.5], [-1.9, 0.75, -0.2, 1.6], [0.7, 0.6, 1.5, 1.2], [-0.8, 0.6, -1.4, 1.3], [0.4, 2.3, -0.2, 1.2], [3.1, 0.35, 0.1, 0.8]] as const
).map(([x, y, z, r], i): Part => ball(x, y, z, r, i % 2 ? 0xfffaf0 : 0xffeedd, { squash: 0.72, glow: 0.12, solid: false }));

/** Weathered slabs, balanced one on the other. */
const rockStack: Blueprint = (
  [[0, 2.4, 2.1, 1.9, 0], [0.15, 2.2, 1.75, 1.6, 2.3], [-0.2, 1.4, 2.3, 2.1, 4.4], [0.1, 2.6, 1.5, 1.2, 5.7], [0.25, 1.2, 1.95, 1.6, 8.2]] as const
).map(([x, h, b, t, y], i): Part => post(x, -x, h, b, t, [0xb39a72, 0xa08a66, 0xc4ab80][i % 3]!, 7, y, { top: 0x8fd16a, turn: [0, i * 0.8, 0.03 * (i % 2 ? 1 : -1)] }));

/** A garden lantern of grey stone, lit from inside. */
const stoneLantern: Blueprint = [
  post(0, 0, 0.35, 0.75, 0.6, 0x8d8a96, 6),
  post(0, 0, 1.4, 0.3, 0.24, 0xa7a3ad, 6, 0.35),
  post(0, 0, 0.25, 0.4, 0.62, 0x9a97a3, 6, 1.75),
  block(0, 2.3, 0, 0.62, 0.6, 0.62, 0xffe0a0, { glow: 1, solid: false }),
  ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => block(x! * 0.34, 2.3, z! * 0.34, 0.14, 0.62, 0.14, 0x8d8a96, { solid: false })),
  post(0, 0, 0.55, 0.98, 0.2, 0x7d7a88, 6, 2.6),
  ball(0, 3.25, 0, 0.17, 0x9a97a3, { solid: false }),
];

export const GROWTHS = { emberFungus, voidCoral, monolith, organPipes, cloudHeap, rockStack, stoneLantern } satisfies Record<string, Blueprint>;
