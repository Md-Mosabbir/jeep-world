/** The built things of the far lands (see structures.ts for how they are placed). */
import type { Blueprint, Part } from './blueprint';
import { ball } from './growths';
import { block, post, ramp } from './masonry';

const TAU = Math.PI * 2;
const round = <T>(n: number, r: number, from: number, make: (x: number, z: number, a: number, i: number) => T[]) =>
  Array.from({ length: n }, (_, i) => {
    const a = from + (i / n) * TAU;
    return make(Math.sin(a) * r, Math.cos(a) * r, a, i);
  }).flat();

/** White domes with horns and round windows, as if they had grown there. */
const pod = (x: number, z: number, r: number, face: number): Part[] => {
  const cream = 0xf1ecdc;
  const on = (a: number, y: number, out = 1): [number, number] => {
    const flat = r * Math.sqrt(Math.max(0, 1 - ((y - r * 0.55) / r) ** 2)) * out;
    return [x + Math.sin(a) * flat, z + Math.cos(a) * flat];
  };
  const eye = (a: number, y: number, s: number): Part[] => {
    const [ex, ez] = on(a, y, 0.985);
    return [
      { at: [ex, y, ez], turn: [Math.PI / 2, 0, -a], colour: 0xc9c2ae, solid: false, drum: { bottom: s * 1.28, top: s * 1.28, height: 0.34, sides: 14 } },
      { at: [ex, y, ez], turn: [Math.PI / 2, 0, -a], colour: 0x9fe8ff, glow: 0.55, solid: false, drum: { bottom: s, top: s, height: 0.42, sides: 14 } },
    ];
  };
  const [dx, dz] = on(face, 1, 0.99);
  return [
    { at: [x, r * 0.55, z], colour: cream, ball: [r, r, r], fine: true },
    post(x, z, 0.5, r * 1.02, r * 0.95, 0xb8ae96, 18),
    // The way in: an arch, dark inside.
    { at: [dx, 1.15, dz], turn: [0, face, 0], colour: 0xd8d0ba, solid: false, ball: [1.35, 1.75, 0.6] },
    { at: [dx + Math.sin(face) * 0.3, 1, dz + Math.cos(face) * 0.3], turn: [0, face, 0], colour: 0x4a5a78, solid: false, ball: [0.95, 1.4, 0.45] },
    ...eye(face + 1, r * 0.95, r * 0.17),
    ...eye(face - 1, r * 0.95, r * 0.17),
    ...eye(face + 2.6, r * 0.8, r * 0.2),
    // Horns on top.
    ...[-1, 1, 0].map((s, i): Part => ({
      at: [x + s * r * 0.42, r * (i === 2 ? 1.75 : 1.55), z], turn: [0, 0, -s * 0.5], colour: 0xddd5bf, solid: false,
      drum: { bottom: r * 0.13, top: 0.05, height: r * (i === 2 ? 0.75 : 0.6), sides: 9 },
    })),
  ];
};
export const podVillage: Blueprint = [...pod(-8, -5, 4.6, 0.7), ...pod(8.5, -4, 3.8, -0.9), ...pod(1.5, 10, 3.2, Math.PI), ...pod(-9.5, 8.5, 2.6, 2.2)];

/** A vermilion gate you can drive through, in a garden with a pond of flat stones. */
export const gateGarden: Blueprint = [
  ...[-1, 1].flatMap(s => [
    post(s * 4.4, 0, 8.6, 0.55, 0.46, 0xd8402c, 12, 0, { turn: [0, 0, s * 0.035] }),
    post(s * 4.45, 0, 0.7, 0.85, 0.72, 0x3a3238, 12, 0, { skin: 'rock' }),
    block(s * 4.2, 6.9, 0, 0.5, 0.9, 1.1, 0xb8321f, { solid: false }),
  ]),
  block(0, 6.9, 0, 10.6, 0.62, 0.62, 0xd8402c),
  block(0, 7.75, 0, 0.8, 1.1, 0.4, 0xf0c95a, { solid: false }),
  block(0, 8.65, 0, 11.6, 0.6, 0.8, 0xd8402c),
  // The top beam curves up at its ends.
  block(0, 9.2, 0, 7.4, 0.55, 1.15, 0x3a3238),
  ...[-1, 1].map(s => block(s * 5.1, 9.42, 0, 3.4, 0.55, 1.1, 0x3a3238, { turn: [0, 0, s * 0.16] })),
  ...round(7, 9.5, 0.3, (x, z, _a, i) => [post(x, z, 0.16, 1.1 + (i % 3) * 0.2, 1 + (i % 3) * 0.2, 0xa7a3ad, 7, 0, { solid: false })]),
];

/** Needles of black rock in a ring round a tower of lilac stone. */
export const voidSpires: Blueprint = [
  ...round(6, 14, 0.5, (x, z, a, i) => {
    const h = 9 + ((i * 7) % 5) * 2.2;
    return [
      post(x, z, h, 1.7, 1.15, 0x2a1d38, 6, 0, { turn: [0, a, 0] }),
      post(x, z, 0.25, 1.52, 1.52, 0xc77dff, 6, h * 0.55, { glow: 0.9, solid: false }),
      { at: [x, h + 2, z], colour: 0xe58bff, glow: 1, solid: false, drum: { bottom: 0.7, top: 0.02, height: 1.1, sides: 4 } } as Part,
      { at: [x, h + 0.9, z], colour: 0xe58bff, glow: 1, solid: false, drum: { bottom: 0.02, top: 0.7, height: 1.1, sides: 4 } } as Part,
    ];
  }),
  ...[0, 1, 2].flatMap(f => {
    const w = 5.4 - f * 0.9;
    const y = f * 5;
    return [
      block(0, y + 2.4 - (f ? 0 : 0.75), 0, w, 4.8 + (f ? 0 : 1.5), w, f % 2 ? 0xc4a6c6 : 0xb48ab6, { skin: 'stone' }),
      block(0, y + 4.95, 0, w + 1.2, 0.55, w + 1.2, 0xd9c2da),
      ...[0, 1, 2, 3].map(k => block(Math.sin((k * Math.PI) / 2) * (w / 2), y + 2.6, Math.cos((k * Math.PI) / 2) * (w / 2), 0.9, 1.8, 0.9, 0xffeed0, { glow: 0.9, solid: false })),
    ];
  }),
  { at: [0, 17, 0], turn: [0, Math.PI / 4, 0], colour: 0x7d5a94, skin: 'tiles', drum: { bottom: 3.4, top: 0.1, height: 4, sides: 4 } },
];

/** A broken frame of black glass with something still burning in it. Jump through. */
export const emberGate: Blueprint = [
  ...[-1, 1].flatMap(s => [block(s * 5, 4, 0, 1.8, 11, 1.8, 0x2a1b33), block(s * 5, 9.2, 0, 2.3, 0.9, 2.3, 0x4a2c50)]),
  block(-2.2, 9.9, 0, 5.6, 1.8, 1.8, 0x2a1b33),
  block(4.2, 10.1, 0.1, 1.6, 1.2, 1.7, 0x35213f, { turn: [0.1, 0, 0.3] }),
  block(0, 5.2, 0, 8.2, 7.6, 0.16, 0xb45cff, { glow: 0.8, solid: false }),
  ramp(0, -13, 7, 9, 2.4, 0x5a2a33),
  ramp(0, 13, 7, 9, 2.4, 0x5a2a33, true),
  ...[[7.5, 3, 0.4], [-7.6, -2.5, 1.1], [-6.8, 4.2, 0.2], [6.6, -4.4, 0.8]].map(([x, z, t]) => block(x!, 0.4, z!, 1.7, 1.4, 1.6, 0x35213f, { turn: [t! * 0.4, t!, 0.2] })),
  ...round(5, 11.5, 0.9, (x, z) => [post(x, z, 1.5, 0.7, 0.9, 0x5a2a33, 6), ball(x, 1.75, z, 0.72, 0xff9a3c, { squash: 0.7, glow: 1, solid: false })]),
];

/** A hall without walls, red columns under a green roof, up among the clouds. */
export const skyGate: Blueprint = [
  post(0, 0, 0.9, 11.5, 10.2, 0xfff0cc, 24, 0, { top: 0xfff8e6, skin: 'marble' }),
  ...[-6.4, -3.6, 3.6, 6.4].flatMap(x => [-4, 4].flatMap(z => [post(x, z, 6.4, 0.55, 0.48, 0xc23c30, 12, 0.9, { skin: 'planks' }), post(x, z, 0.4, 0.8, 0.8, 0xe8b84a, 12, 0.9, { solid: false }), post(x, z, 0.35, 0.75, 0.75, 0xe8b84a, 12, 6.9, { solid: false })])),
  block(0, 7.6, 0, 15.6, 0.7, 10.4, 0xe8b84a),
  { at: [0, 8.85, 0], turn: [0, Math.PI / 4, 0], colour: 0x2f7d70, skin: 'tiles', drum: { bottom: 12.6, top: 6.6, height: 1.8, sides: 4 } },
  { at: [0, 10.9, 0], turn: [0, Math.PI / 4, 0], colour: 0x3a9484, skin: 'tiles', drum: { bottom: 7, top: 1.4, height: 2.6, sides: 4 } },
  ball(0, 12.9, 0, 0.9, 0xffc93c, { glow: 0.5, solid: false }),
  ...round(9, 14.5, 0, (x, z, _a, i) => [ball(x, 0.5, z, 2 + (i % 3) * 0.5, 0xfffaf0, { squash: 0.6, glow: 0.1, solid: false }), ball(x * 1.12, 0.3, z * 1.12, 1.3, 0xffeedd, { squash: 0.6, glow: 0.1, solid: false })]),
];

/** Half a bridge of dark stone: up one side, over the gap and down the other. */
export const brokenBridge: Blueprint = [
  ramp(0, -19, 7, 13, 4.2, 0x4c4956),
  ramp(0, 19, 7, 13, 4.2, 0x4c4956, true),
  ...[-1, 1].flatMap(s => [
    block(0, 1.55, s * 5.2, 7, 6.1, 2.2, 0x5b5864, { top: 0x7a7684 }),
    ...[-1, 1].flatMap(k => [block(k * 3.7, 5, s * 5.2, 0.9, 2.2, 2.4, 0x3d3a46), ball(k * 3.7, 6.5, s * 5.2, 0.5, 0xff8a34, { glow: 1, solid: false })]),
  ]),
  ball(0, -0.05, 0, 3.6, 0xff6a24, { squash: 0.12, glow: 1, solid: false }),
  ...[[-2.4, 1.2], [2.1, -1.4], [0.3, 1.9]].map(([x, z], i) => block(x!, 0.3, z!, 1.2, 1, 1.1, 0x3d3a46, { turn: [0.2 * i, i, 0.3] })),
];

/** The shell of a little church: gables, empty windows, no roof. The jeep fits through its door. */
export const chapel: Blueprint = (() => {
  const pale = 0xc9c6bc;
  const dark = 0x8d8c86;
  const lit = 0xe8f4ff;
  const out: Part[] = [block(0, -0.5, 0, 12.4, 1.3, 18.4, dark, { top: 0x9a998f, solid: false })];
  for (const s of [-1, 1]) {
    // Long walls: piers with tall gaps between them, lower towards the front.
    for (let i = 0; i < 4; i++) {
      const h = 7.2 - (i === 3 ? 3 : 0) - (i === 2 && s > 0 ? 2.2 : 0);
      out.push(block(s * 5.6, h / 2 - 0.6, -7 + i * 4.6, 1.1, h + 1.2, 2.5, pale));
      out.push(block(s * 6.35, h * 0.32, -7 + i * 4.6, 0.8, h * 0.75, 1.1, dark));
      if (i < 2) out.push(block(s * 5.6, 6.6, -4.7 + i * 4.6, 1, 1.2, 2.3, pale), block(s * 5.6, 0.6, -4.7 + i * 4.6, 1, 1.6, 2.3, pale));
    }
    // Back and front walls, with a gable each.
    out.push(block(s * 3.7, 3.2, -8.8, 3.4, 8, 1.1, pale), block(s * 4.2, 3.2, 8.8, 2.6, 8, 1.1, pale));
    out.push(block(s * 1.7, 8.6, -8.8, 4.2, 1.1, 1.1, dark, { turn: [0, 0, -s * 0.85] }));
  }
  out.push(block(0, 7.4, 8.8, 7.2, 1.3, 1.15, pale), block(0, 1.1, -8.8, 4.2, 3.4, 1, pale));
  // A round window still holds its glass.
  out.push({ at: [0, 5.6, -8.8], turn: [Math.PI / 2, 0, 0], colour: dark, solid: false, drum: { bottom: 2.1, top: 2.1, height: 0.9, sides: 16 } });
  out.push({ at: [0, 5.6, -8.8], turn: [Math.PI / 2, 0, 0], colour: lit, glow: 0.7, solid: false, drum: { bottom: 1.6, top: 1.6, height: 1.05, sides: 16 } });
  return out;
})();
