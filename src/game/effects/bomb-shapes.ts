/** What the bombs look like, built from boxes and drums. Their feet are at y = 0. */
import { BoxGeometry, CylinderGeometry, type BufferGeometry } from 'three/webgpu';
import { Builder, at } from '../scene/builder';
import { linear } from '../scene/palette';
import type { BombKind } from '../world/bombs';

type RGB = readonly [number, number, number];
const c = (hex: number) => linear(hex) as RGB;
const RED = c(0xd8352a);
const DARK = c(0x2a2024);
const YELLOW = c(0xffc32e);
const CREAM = c(0xfbf0d8);

/** T, N, T in strokes on a face looking to +z: [x, y, width, height, lean]. */
const LETTERS = [-0.24, 0, 0.24].flatMap((x, i): [number, number, number, number, number][] =>
  i === 1
    ? [[x - 0.075, 0, 0.045, 0.24, 0], [x + 0.075, 0, 0.045, 0.24, 0], [x, 0, 0.045, 0.27, 0.55]]
    : [[x, 0.1, 0.19, 0.045, 0], [x, -0.02, 0.05, 0.2, 0]],
);

function crate(b: Builder, body: RGB, trim: RGB): void {
  b.add(new BoxGeometry(0.92, 0.92, 0.92), at(0, 0.5, 0), body);
  for (const y of [0.05, 0.95]) for (const s of [-1, 1]) {
    b.add(new BoxGeometry(1, 0.1, 0.1), at(0, y, s * 0.45), trim);
    b.add(new BoxGeometry(0.1, 0.1, 0.8), at(s * 0.45, y, 0), trim);
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.add(new BoxGeometry(0.1, 0.8, 0.1), at(x * 0.45, 0.5, z * 0.45), trim);
}

const SHAPES: Record<BombKind, (b: Builder) => void> = {
  tnt(b) {
    crate(b, RED, c(0x8e1f1f));
    for (let f = 0; f < 4; f++) {
      const a = (f * Math.PI) / 2;
      const [s, k] = [Math.sin(a), Math.cos(a)];
      const face = (x: number, y: number, out: number, lean: number): Parameters<typeof at> => [x * k + out * s, 0.5 + y, out * k - x * s, 0, a, lean];
      b.add(new BoxGeometry(0.82, 0.36, 0.02), at(...face(0, 0, 0.465, 0)), CREAM);
      for (const [x, y, w, h, lean] of LETTERS) b.add(new BoxGeometry(w, h, 0.02), at(...face(x, y, 0.48, lean)), DARK);
    }
    b.add(new CylinderGeometry(0.025, 0.025, 0.3, 9), at(0.1, 1.05, 0, 0, 0, -0.5), CREAM);
    b.add(new BoxGeometry(0.08, 0.08, 0.08), at(0.17, 1.2, 0), YELLOW, { glow: 1 });
  },
  barrel(b) {
    b.add(new CylinderGeometry(0.4, 0.4, 1.1, 26), at(0, 0.57, 0), c(0xe8622a), { top: DARK });
    for (const y of [0.05, 0.4, 0.75, 1.1]) b.add(new CylinderGeometry(0.43, 0.43, 0.06, 26), at(0, y, 0), DARK);
    b.add(new CylinderGeometry(0.415, 0.415, 0.24, 26), at(0, 0.575, 0), YELLOW);
    b.add(new CylinderGeometry(0.07, 0.07, 0.08, 14), at(0.2, 1.17, 0), YELLOW);
  },
  mine(b) {
    b.add(new CylinderGeometry(0.62, 0.75, 0.16, 26), at(0, 0.08, 0), DARK, { top: c(0x4a4048) });
    b.add(new CylinderGeometry(0.5, 0.5, 0.05, 26), at(0, 0.18, 0), YELLOW);
    b.add(new CylinderGeometry(0.24, 0.32, 0.16, 22), at(0, 0.26, 0), RED, { glow: 1 });
  },
  fireworks(b) {
    crate(b, c(0x2f6fb0), c(0x1d3f78));
    [0xff5d8f, 0xffd166, 0x6ee7b7, 0xc792ea].forEach((hex, i) => {
      const x = i % 2 ? 0.2 : -0.2;
      const z = i < 2 ? 0.2 : -0.2;
      b.add(new CylinderGeometry(0.1, 0.1, 0.45, 14), at(x, 1.05, z), c(hex));
      b.add(new CylinderGeometry(0.005, 0.15, 0.2, 14), at(x, 1.36, z), CREAM);
    });
  },
};

export function bombGeometry(kind: BombKind): BufferGeometry {
  const b = new Builder();
  SHAPES[kind](b);
  return b.build();
}
