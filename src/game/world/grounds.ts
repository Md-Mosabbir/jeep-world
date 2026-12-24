/**
 * The ground each structure stands on. Every kind has its own, laid by hand:
 * a raked garden, a stepped terrace, a ring of basalt, a frozen pond. They lie
 * a little over the levelled land, with a sloping side the jeep drives up.
 */
import { BufferAttribute, BufferGeometry } from 'three/webgpu';
import type { V3 } from '../physics/math';
import { hash2 } from '../scene/hash';
import { linear } from '../scene/palette';
import type { Skin } from '../scene/skins';
import type { Blueprint, Part } from './blueprint';
import { DEEP, SAND, SAND_DARK, STONE, WOOD, block, hide, post } from './masonry';

const TAU = Math.PI * 2;
type P = readonly [x: number, z: number];
type Shades = readonly number[];
const seen = { solid: false } as const;

/** Flat stones of any outline, collected into one shape with their own colours. */
class Stones {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  private n = 0;
  /** A stone lying at `y`, `thick` high. Its corners go round either way. */
  lay(corners: readonly P[], y: number, thick: number, colour: number, light = 1): this {
    const area = corners.reduce((sum, [x, z], i) => {
      const [x1, z1] = corners[(i + 1) % corners.length]!;
      return sum + z * x1 - x * z1;
    }, 0);
    const c = area > 0 ? corners : [...corners].reverse();
    const k = light * (0.9 + 0.2 * hash2(this.n++, 3, 811));
    const rgb = linear(colour).map(v => v * k);
    const face = (...pts: V3[]) => {
      for (const p of pts) this.pos.push(...p), this.col.push(...rgb);
    };
    const top = y + thick;
    for (let i = 1; i + 1 < c.length; i++) face([c[0]![0], top, c[0]![1]], [c[i]![0], top, c[i]![1]], [c[i + 1]![0], top, c[i + 1]![1]]);
    c.forEach(([x0, z0], i) => {
      const [x1, z1] = c[(i + 1) % c.length]!;
      face([x0, y, z0], [x1, y, z1], [x1, top, z1]);
      face([x0, y, z0], [x1, top, z1], [x0, top, z0]);
    });
    return this;
  }
  part(skin: Skin = 'plain', more: Partial<Part> = {}): Part {
    const [pos, col] = [new Float32Array(this.pos), new Float32Array(this.col)];
    const made = () => {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(pos.slice(), 3));
      g.setAttribute('color', new BufferAttribute(col.slice(), 3));
      return g;
    };
    return { at: [0, 0, 0], colour: 0xffffff, skin, ...more, made, solid: false } as Part;
  }
}

const pick = (shades: Shades, a: number, b: number) => shades[Math.floor(hash2(a, b, 517) * shades.length)]!;
/** A round bed `h` high, with a side that slopes into the land. */
const bed = (r: number, h: number, colour: number, skin: Skin, sides = 32, more: Partial<Part> = {}): Part =>
  ({ at: [0, h / 2 - DEEP / 2, 0], colour, skin, ...more, drum: { bottom: r + 1.4 + DEEP * 2, top: r, height: h + DEEP, sides } }) as Part;
/** A square one; low enough at its edge to drive over. */
const slab = (w: number, h: number, d: number, colour: number, skin: Skin, more: Partial<Part> = {}): Part =>
  block(0, h / 2 - DEEP / 2, 0, w, h + DEEP, d, colour, { skin, ...more });

const ringStone = (r0: number, r1: number, a0: number, a1: number): P[] => {
  const n = Math.max(1, Math.round(((a1 - a0) * r1) / 1.6));
  const arc = (r: number, back = false) => Array.from({ length: n + 1 }, (_, i): P => {
    const a = a0 + ((a1 - a0) * (back ? n - i : i)) / n;
    return [Math.sin(a) * r, Math.cos(a) * r];
  });
  return [...arc(r1), ...arc(r0, true)];
};
/** One ring of stones from r0 to r1. */
function ring(s: Stones, r0: number, r1: number, count: number, y: number, thick: number, shades: Shades, { gap = 0.07, from = 0, skip }: { gap?: number; from?: number; skip?: (i: number, a: number) => boolean } = {}): void {
  for (let i = 0; i < count; i++) {
    const g = gap / ((r0 + r1) / 2);
    const [a0, a1] = [from + (i / count) * TAU + g, from + ((i + 1) / count) * TAU - g];
    if (!skip?.(i, (a0 + a1) / 2)) s.lay(ringStone(r0 + gap, r1 - gap, a0, a1), y, thick, pick(shades, i, Math.round(r0 * 10)));
  }
}
const poly = (x: number, z: number, r: number, sides: number, turn = 0, rough = 0): P[] =>
  Array.from({ length: sides }, (_, i) => {
    const a = turn + (i / sides) * TAU;
    const k = r * (1 - rough * hash2(Math.round(x * 9) + i, Math.round(z * 9), 91));
    return [x + Math.sin(a) * k, z + Math.cos(a) * k];
  });
/** Broken flat stones that fit into each other, out to `r`. */
function crazy(s: Stones, r: number, size: number, y: number, thick: number, shades: Shades, gap = 0.09, keep: (x: number, z: number) => boolean = () => true): void {
  const n = Math.ceil(r / size);
  const corner = (i: number, j: number): P => [(i + (hash2(i, j, 61) - 0.5) * 0.62) * size, (j + (hash2(i, j, 62) - 0.5) * 0.62) * size];
  for (let i = -n; i < n; i++)
    for (let j = -n; j < n; j++) {
      const c = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)];
      const [mx, mz] = [c.reduce((t, p) => t + p[0], 0) / 4, c.reduce((t, p) => t + p[1], 0) / 4];
      if (c.some(p => Math.hypot(...p) > r) || !keep(mx, mz)) continue;
      const inner = c.map(([x, z]): P => {
        const d = Math.hypot(mx - x, mz - z);
        return [x + ((mx - x) / d) * gap * 1.4, z + ((mz - z) / d) * gap * 1.4];
      });
      s.lay(inner, y, thick + hash2(i, j, 63) * 0.05, pick(shades, i, j));
    }
}

/** Desert town: a mosaic star of coloured tiles in rings of sandstone. */
export const mosaic = (r: number, h: number): Blueprint => {
  const s = new Stones();
  ring(s, r - 1.3, r, 44, h, 0.07, [0xc98d4f, 0xb87b40, 0xd69d5e]);
  ring(s, r - 2.3, r - 1.3, 52, h, 0.05, [0x2f8f96, 0xf2d9a6]);
  for (let k = 0, q = r - 2.3; q > 8.4; k++, q -= 2.02) ring(s, q - 2.02, q, Math.round(q * 1.9), h, 0.05, [0xecca94, 0xe0bb80, 0xf3dbab], { from: k * 0.2 });
  const [q0, q1] = [4.2, 7.6];
  for (let i = 0; i < 16; i++) {
    const at = (a: number, d: number): P => [Math.sin((a / 16) * TAU) * d, Math.cos((a / 16) * TAU) * d];
    s.lay([at(i, q0), at(i + 0.46, q1), at(i, q1 + 0.6), at(i - 0.46, q1)], h, 0.06, i % 2 ? 0x2f8f96 : 0xd0562f);
  }
  ring(s, 2.9, 3.9, 16, h, 0.06, [0xf7e6bf, 0x2f8f96]);
  ring(s, 0.4, 2.8, 12, h, 0.05, [0xecca94, 0xd8a868]);
  return [bed(r, h, 0xc08a50, 'earth'), s.part()];
};

/** Snow town: grey flags swept clear, with banks of snow round the edge and a frozen middle. */
export const sweptYard = (r: number, h: number): Blueprint => {
  const s = new Stones();
  crazy(s, r - 1.2, 1.7, h, 0.05, [0x9fb0ca, 0x8c9dba, 0xb4c3d8, 0x7f90ae]);
  return [
    bed(r, h, 0xd7e3f2, 'plain'),
    s.part('plain'),
    ...Array.from({ length: 22 }, (_, i): Part => {
      const a = (i / 22) * TAU + 0.1;
      const k = 0.7 + 0.7 * hash2(i, 5, 33);
      return { at: [Math.sin(a) * (r - 0.3), h, Math.cos(a) * (r - 0.3)], turn: [0, a, 0], colour: 0xf6faff, solid: false, ball: [1.9 * k, 0.42 * k, 1.1 * k] };
    }),
  ];
};

/** Pyramid: two broad steps of big sandstone blocks, and a way of slabs up to its door. */
export const terrace = (half: number, h: number): Blueprint => {
  const s = new Stones();
  const size = 3.1;
  const n = Math.round((half * 2) / size);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const edge = Math.min(i, j, n - 1 - i, n - 1 - j);
      if (edge > 1) continue;
      const [x, z] = [-half + (i + 0.5) * size, -half + (j + 0.5) * size];
      const d = size / 2 - 0.06;
      s.lay([[x - d, z - d], [x + d, z - d], [x + d, z + d], [x - d, z + d]], h, edge ? 0.12 : 0.05, pick([0xe9c587, 0xdcb271, 0xf2d49c], i, j), (i + j) % 2 ? 0.93 : 1.04);
    }
  return [slab(half * 2, h, half * 2, SAND_DARK, 'stone', { top: SAND }), slab(half * 2 + 2.4, h * 0.5, half * 2 + 2.4, 0xb98a4c, 'stone'), s.part('rock')];
};

/** Stone arch: worn shelves of layered rock, one on the other. */
export const shelves = (r: number, h: number): Blueprint => {
  const s = new Stones();
  s.lay(poly(0, 0, r, 17, 0.2, 0.12), 0, h * 0.45, 0x9c4a30);
  s.lay(poly(0.8, -0.6, r - 1.6, 15, 0.9, 0.14), 0, h * 0.75, 0xc06240);
  s.lay(poly(-0.6, 0.4, r - 3.6, 13, 0.4, 0.14), 0, h, 0xdb8455);
  return [
    s.part('rock'), hide(bed(r - 1.6, h, 0xc06240, 'rock')),
    ...[[0.7, 1.3], [2.3, 0.9], [3.6, 1.5], [5.2, 1.1]].map(([a, k]): Part => ({ at: [Math.sin(a!) * (r - 1.2), h * 0.7, Math.cos(a!) * (r - 1.2)], turn: [a!, a!, 0.3], colour: 0xb45a3a, skin: 'rock', ball: [k!, k! * 0.8, k! * 1.2], solid: false })),
  ];
};

/** Stunt park: a dark pad with a race kerb of red and white, and a big target in the middle. */
export const stuntPad = (r: number, h: number): Blueprint => {
  const s = new Stones();
  ring(s, r - 1.1, r, 48, h, 0.08, [0xf5efe2], { gap: 0.03, skip: i => i % 2 === 0 });
  ring(s, r - 1.1, r, 48, h, 0.08, [0xd8352a], { gap: 0.03, skip: i => i % 2 === 1 });
  for (const s2 of [-1, 1]) for (let i = 0; i < 4; i++) {
    // Arrows along both sides: this way.
    const z = -9 + i * 5.4;
    s.lay([[s2 * 14.6 - 1.1, z], [s2 * 14.6, z + 1.2], [s2 * 14.6 + 1.1, z], [s2 * 14.6 + 1.1, z + 0.9], [s2 * 14.6, z + 2.1], [s2 * 14.6 - 1.1, z + 0.9]], h, 0.03, 0xffc32e);
  }
  const line = new Stones();
  ring(line, 5.6, 6.1, 20, h, 0.03, [0xf5efe2], { gap: 0.12 });
  const tyres = Array.from({ length: 5 }, (_, i): Part[] => {
    const a = 0.45 + i * (TAU / 5);
    return [0, 1].map((k): Part => ({ at: [Math.sin(a) * (r - 2.3), h + 0.22 + k * 0.42, Math.cos(a) * (r - 2.3)], colour: k ? 0xf5efe2 : 0x33303c, solid: false, drum: { bottom: 0.72, top: 0.72, height: 0.4, sides: 14 } }));
  }).flat();
  return [bed(r, h, 0x5d5468, 'earth'), s.part(), line.part(), ...tyres];
};

/** Bowling: a pier of planks round the lane, with a striped carpet up to it. */
export const boardwalk = (halfW: number, halfL: number): Blueprint => {
  const h = 0.16;
  const s = new Stones();
  for (let i = 0; i < 6; i++) s.lay([[-3, -halfL + 0.3 + i * 0.6], [3, -halfL + 0.3 + i * 0.6], [3, -halfL + 0.86 + i * 0.6], [-3, -halfL + 0.86 + i * 0.6]], h, 0.03, i % 2 ? 0xe2473f : 0xfff3dc);
  return [
    slab(halfW * 2, h, halfL * 2, 0xb9804e, 'planks'), s.part(),
    ...[-1, 1].flatMap(x => Array.from({ length: 7 }, (_, i) => post(x * (halfW - 0.35), -halfL + 0.8 + i * ((halfL * 2 - 1.6) / 6), 0.75, 0.22, 0.18, 0x5b3a78, 10, 0, { top: 0xffd27a }))),
  ];
};

/** Ice fort: a frozen pond, scratched and blue, with snow blown up round it. */
export const frozenPond = (r: number, h: number): Blueprint => {
  const s = new Stones();
  s.lay(poly(0, 0, r - 1.4, 26, 0, 0.09), 0, h + 0.03, 0xa9dcf2);
  return [
    bed(r, h, 0xf2f8ff, 'plain'), s.part('ice'),
    ...Array.from({ length: 13 }, (_, i): Part => {
      const a = (i / 13) * TAU;
      const k = 0.8 + 0.9 * hash2(i, 8, 34);
      return { at: [Math.sin(a) * (r - 2), h, Math.cos(a) * (r - 2)], turn: [0, a + 0.3, 0], colour: 0xffffff, solid: false, ball: [2.4 * k, 0.5 * k, 1.2 * k] };
    }),
  ];
};

/** Old temple: eight-sided, in pale slabs with a dark band, and grass in the gaps. */
export const templeCourt = (r: number, h: number): Blueprint => {
  const s = new Stones();
  const eight = (d: number, i: number, t: number): P => {
    const at = (k: number): P => [Math.sin((k / 8) * TAU + TAU / 16) * d, Math.cos((k / 8) * TAU + TAU / 16) * d];
    const [a, b] = [at(i), at(i + 1)];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  for (let q = r, k = 0; q > 9; q -= 2, k++)
    for (let i = 0; i < 8; i++) {
      const n = Math.max(2, Math.round(q / 3.2));
      for (let j = 0; j < n; j++) {
        // Two have sunk away.
        if (hash2(i * 7 + j, k, 44) < 0.06) continue;
        const g = 0.02;
        s.lay([eight(q - 0.08, i, j / n + g), eight(q - 0.08, i, (j + 1) / n - g), eight(q - 1.92, i, (j + 1) / n - g), eight(q - 1.92, i, j / n + g)], h, 0.06 + 0.05 * hash2(i, j + k, 45), k === 1 ? 0x8f867a : pick([0xddd5c5, 0xcfc6b5, 0xe8e1d2], i * 9 + j, k));
      }
    }
  return [bed(r + 0.4, h, 0x8a9a4e, 'earth', 8, { turn: [0, TAU / 16, 0] }), s.part('rock')];
};

/** Glowing temple: black slabs over a light that shines through every joint. */
export const litCourt = (r: number, h: number): Blueprint => {
  const s = new Stones();
  for (let q = r - 0.3, k = 0; q > 3; q -= 2.4, k++) ring(s, q - 2.4, q, Math.max(5, Math.round(q * 1.15)), h, 0.1, [0x3b2f5c, 0x47386b, 0x32274f], { gap: 0.17, from: k * 0.3 });
  return [
    bed(r, h - 0.05, 0x2a2144, 'rock', 24), s.part('rock'),
    { at: [0, h - 0.02, 0], colour: 0x6df5d6, glow: 0.85, solid: false, drum: { bottom: r - 0.5, top: r - 0.5, height: 0.1, sides: 24 } },
  ];
};

/** Mushroom ring: a mossy mound with round steps that wind to its middle, and lights between. */
export const mossMound = (r: number, h: number): Blueprint => {
  const s = new Stones();
  for (let i = 0; i < 26; i++) {
    const t = i / 26;
    const [a, d] = [t * TAU * 1.75, r - 1.2 - t * (r - 2.5)];
    s.lay(poly(Math.sin(a) * d, Math.cos(a) * d, 0.95 - t * 0.25, 9, i, 0.15), h, 0.12, pick([0x8f7fb8, 0xa593cc, 0x7a6ba3], i, 1));
  }
  return [
    bed(r, h, 0x2f8f7a, 'earth', 30), s.part('rock'),
    { at: [0, h - 0.4, 0], colour: 0x3aa588, skin: 'earth', fine: true, ball: [4.6, 0.95, 4.6] },
    ...Array.from({ length: 16 }, (_, i): Part => {
      const [a, d] = [i * 2.4, 3.5 + Math.sqrt(i / 16) * (r - 5)];
      return { at: [Math.sin(a) * d, h + 0.08, Math.cos(a) * d], colour: i % 3 ? 0x8ef6d8 : 0xff9be0, glow: 0.9, solid: false, ball: [0.2, 0.14, 0.2] };
    }),
  ];
};

/** Pod village: a smooth round pad under each pod, like lily leaves, joined by steps. */
export const lilyPads = (r: number, h: number, pods: readonly (readonly [x: number, z: number, r: number])[]): Blueprint => {
  const s = new Stones();
  pods.forEach(([x, z, big], i) => {
    s.lay(poly(x, z, big + 1.7, 26), h, 0.1, 0xe9dfc6).lay(poly(x, z, big + 1.15, 26), h, 0.16, i % 2 ? 0x74c9a4 : 0x5fb795);
    // Steps from each to the middle.
    const far = Math.hypot(x, z);
    for (let d = far - big - 2.5; d > 2.6; d -= 1.7) s.lay(poly((x / far) * d + Math.sin(d) * 0.35, (z / far) * d, 0.68, 12), h, 0.1, 0xf4ecd8);
  });
  s.lay(poly(0, 0, 2.2, 20), h, 0.1, 0xe9dfc6).lay(poly(0, 0, 1.6, 20), h, 0.15, 0x5fb795);
  return [bed(r, h, 0xa8d8a0, 'earth', 36), s.part()];
};

/** Gate garden: raked gravel in a wooden frame, moss islands, and a straight way of slabs through the gate. */
export const rakedGarden = (r: number, h: number): Blueprint => {
  const s = new Stones();
  for (let z = -r + 1.3, i = 0; z < r - 1.2; z += 2.05, i++) {
    const wide = 2.1 + 0.35 * hash2(i, 2, 71);
    s.lay([[-wide, z + 0.06], [wide, z + 0.06], [wide, z + 1.95], [-wide, z + 1.95]], h, 0.09, pick([0x8d8a98, 0x9c99a6, 0x7f7c8b], i, 3));
  }
  const edge = new Stones();
  ring(edge, r - 0.5, r, 30, h - 0.05, 0.24, [0x7a4a3a, 0x6b3f33], { gap: 0.02, skip: (_i, a) => Math.abs(Math.sin(a)) * r < 3 });
  return [
    bed(r, h, 0xefe3da, 'raked', 36), s.part('rock'), edge.part('planks'),
    ...[[-9.5, 5, 2.6], [9, -6.5, 3], [10, 7, 2], [-8.5, -8, 2.2]].map(([x, z, k]): Part => ({ at: [x!, h - 0.15, z!], turn: [0, x!, 0], colour: 0x6d9a4a, skin: 'earth', solid: false, ball: [k!, 0.5, k! * 0.7] })),
  ];
};

/** Void: splinters of black glass, drifting apart over violet light. */
export const splinters = (r: number, h: number): Blueprint => {
  const s = new Stones();
  crazy(s, r - 0.2, 3.3, h, 0.12, [0x241733, 0x31214a, 0x1b1128, 0x3b2a58], 0.16);
  return [
    bed(r, h - 0.05, 0x1d1229, 'rock', 11), s.part('rock'),
    { at: [0, h - 0.02, 0], colour: 0xa84dff, glow: 0.8, solid: false, drum: { bottom: r - 1.6, top: r - 1.6, height: 0.1, sides: 11 } },
  ];
};

/** Ember gate: the tops of six-sided basalt columns, some still hot. */
export const columns = (r: number, h: number): Blueprint => {
  const s = new Stones();
  const hot: Part[] = [];
  const size = 1.45;
  for (let i = -9; i <= 9; i++)
    for (let j = -8; j <= 8; j++) {
      const [x, z] = [(i + (j & 1) / 2) * size * Math.sqrt(3), j * size * 1.5];
      const d = Math.hypot(x, z);
      if (d > r - 0.4) continue;
      // Flat on the way through the gate.
      const q = hash2(i, j, 81);
      if (q < 0.07 && Math.abs(x) > 4.4) {
        hot.push({ at: [x, h, z], turn: [0, 0, 0], colour: 0xff7a26, glow: 1, solid: false, drum: { bottom: size, top: size - 0.12, height: 0.08, sides: 6 } });
        continue;
      }
      s.lay(poly(x, z, size - 0.07, 6), h - 0.3, 0.36 + (Math.abs(x) > 4.4 ? 0.22 * q : 0.03), pick([0x4a2833, 0x5a313b, 0x3d2130], i, j));
    }
  return [bed(r, h - 0.05, 0x7a2f26, 'rock', 20), s.part('rock'), ...hot];
};

/** Sky gate: white marble with a gold sun set in it, lying on cloud. */
export const cloudCourt = (r: number, h: number): Blueprint => {
  const s = new Stones();
  ring(s, r - 1.1, r - 0.5, 36, h, 0.06, [0xe8b84a], { gap: 0.02 });
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    const at = (b: number, d: number): P => [Math.sin(a + b) * d, Math.cos(a + b) * d];
    s.lay([at(0, r - 1.6), at(0.055, 12), at(-0.055, 12)], h, 0.04, i % 2 ? 0xe8b84a : 0xf3d488);
  }
  return [
    bed(r, h, 0xfff6ea, 'marble', 36), s.part(),
    ...Array.from({ length: 15 }, (_, i): Part => {
      const a = (i / 15) * TAU;
      const k = 1.7 + hash2(i, 9, 35) * 1.2;
      return { at: [Math.sin(a) * (r + 0.7), h * 0.1, Math.cos(a) * (r + 0.7)], colour: i % 2 ? 0xffffff : 0xffeef2, solid: false, ball: [k, 0.42, k] };
    }),
  ];
};

/** Farm: earth trodden flat, cart ruts, planks before the barn's doors, straw about, and a paddock fence with ways in. */
export const farmyard = (r: number, h: number): Blueprint => {
  const s = new Stones();
  for (const x of [-1.05, 1.05])
    for (let z = -r + 7; z < r - 1; z += 2.3) s.lay([[x - 0.3, z], [x + 0.3, z], [x + 0.3 + Math.sin(z) * 0.08, z + 2.2], [x - 0.3 + Math.sin(z) * 0.08, z + 2.2]], h - 0.02, 0.03, 0xa66a35);
  const straw = new Stones();
  for (let i = 0; i < 90; i++) {
    const [a, d] = [hash2(i, 1, 92) * TAU, Math.sqrt(hash2(i, 2, 92)) * (r - 3)];
    const [x, z, t] = [Math.sin(a) * d, Math.cos(a) * d, hash2(i, 3, 92) * TAU];
    const [dx, dz] = [Math.sin(t) * 0.45, Math.cos(t) * 0.45];
    straw.lay([[x - dx - dz * 0.12, z - dz + dx * 0.12], [x + dx - dz * 0.12, z + dz + dx * 0.12], [x + dx + dz * 0.12, z + dz - dx * 0.12], [x - dx + dz * 0.12, z - dz - dx * 0.12]], h, 0.03, i % 2 ? 0xf6d873 : 0xe9bd4e);
  }
  const posts = 40;
  const fence = Array.from({ length: posts }, (_, i): Part[] => {
    const a = (i / posts) * TAU;
    // Open before the yard and behind the mill, and at both sides.
    const open = (b: number) => Math.min(Math.abs(Math.sin(b)), Math.abs(Math.cos(b))) < 0.24;
    if (open(a)) return [];
    const [x, z] = [Math.sin(a) * (r - 0.4), Math.cos(a) * (r - 0.4)];
    const next = ((i + 1) / posts) * TAU;
    const long = 2 * (r - 0.4) * Math.sin(Math.PI / posts);
    const mid = (a + next) / 2;
    const rail = (y: number) => block(Math.sin(mid) * (r - 0.4), y, Math.cos(mid) * (r - 0.4), long, 0.16, 0.1, 0xf7efe0, { solid: false, turn: [0, mid, 0] });
    return [post(x, z, 1.25, 0.13, 0.11, 0xf7efe0, 8), ...(open(next) ? [] : [rail(0.55), rail(1)])];
  }).flat();
  return [bed(r, h, 0xc98a4a, 'earth', 40), s.part(), straw.part(), ...fence];
};

/** Broken bridge: a bed of cracked crust, with the fire that broke it running under the gap. */
export const crackedBed = (r: number, h: number): Blueprint => {
  const s = new Stones();
  crazy(s, r - 0.4, 2.7, h, 0.14, [0x4c4956, 0x3f3c49, 0x5b5864], 0.12, (x, z) => Math.abs(z - Math.sin(x * 0.3) * 0.7) > 2.5);
  return [
    bed(r, h - 0.06, 0x35313d, 'rock', 13), s.part('rock'),
    block(0, h - 0.03, 0, (r - 1.4) * 2, 0.08, 4.6, 0xff6a24, { glow: 1, solid: false }),
  ];
};

/** Chapel: a churchyard with a way of worn flags and a low wall that has fallen in places. */
export const churchyard = (r: number, h: number): Blueprint => {
  const s = new Stones();
  for (let z = -r + 1.5, i = 0; z < r - 1; z += 1.5, i++)
    for (let k = -2; k < 2; k++) if (hash2(i, k, 53) > 0.1) s.lay([[k * 1.5 + 0.06, z + 0.06], [k * 1.5 + 1.44, z + 0.06], [k * 1.5 + 1.44, z + 1.44], [k * 1.5 + 0.06, z + 1.44]], h, 0.05 + 0.05 * hash2(k, i, 54), pick([0xa9a79c, 0x97958b, 0xbab8ad], i, k));
  const wall = Array.from({ length: 26 }, (_, i): Part[] => {
    const a = ((i + 0.5) / 26) * TAU;
    const tall = 0.45 + 0.75 * hash2(i, 6, 55);
    if (Math.abs(Math.sin(a)) * r < 3.6 || hash2(i, 7, 55) < 0.2) return [];
    return [block(Math.sin(a) * (r - 0.6), h + tall / 2 - 0.1, Math.cos(a) * (r - 0.6), (TAU * (r - 0.6)) / 26 + 0.05, tall + 0.2, 0.55, 0xa3a198, { turn: [0, a, 0], skin: 'stone', top: 0x8fa06a })];
  }).flat();
  return [bed(r, h, 0x7f8a72, 'earth', 28), s.part('rock'), ...wall];
};

/** Meadow village: cobbles as before, with a cross of pale flags that meets at the well. */
export const crossing = (r: number, h: number): Blueprint => {
  const s = new Stones();
  for (const turn of [0, 1])
    for (let d = 3.4, i = 0; d < r - 1.4; d += 1.32, i++)
      for (const side of [-1, 1]) for (const k of [-1, 0]) {
        const [a0, a1, b0, b1] = [side * (d + 0.05), side * (d + 1.27), k * 1.25 + 0.05, k * 1.25 + 1.2];
        const c: P[] = [[b0, a0], [b1, a0], [b1, a1], [b0, a1]];
        s.lay(turn ? c.map(([x, z]): P => [z, x]) : c, h + 0.02, 0.09, pick([0xe6dcc6, 0xd8cdb6, 0xf0e8d6], i, side + k * 3 + turn));
      }
  ring(s, 2.5, 3.3, 14, h + 0.02, 0.09, [0xc2694a, 0xb35c40]);
  return [s.part('rock')];
};

/** Roadside things: small aprons of their own, lying at their feet. They reach deep, for slopes. */
const pad = (r: number, colour: number, skin: Skin, sides = 20, h = 0.12): Part => ({ at: [0, h / 2 - DEEP / 2, 0], colour, skin, solid: false, drum: { bottom: r + DEEP * 1.2, top: r, height: h + DEEP, sides } });
export const APRONS = {
  windmill: (() => {
    const s = new Stones();
    ring(s, 2.55, 3.4, 18, 0.12, 0.12, [0xb9ae9f, 0xa89d90, 0xcabfae]);
    ring(s, 1.6, 2.5, 13, 0.12, 0.1, [0xd8cdb6, 0xc7bba8]);
    return [pad(3.4, 0x8a7a68, 'earth'), s.part()];
  })(),
  windPump: [...Array.from({ length: 9 }, (_, i) => block(-1.6 + i * 0.6, -0.55, 0.1, 0.55, 1.35, 3.8, i % 2 ? WOOD : 0xa9764c, { ...seen, skin: 'planks' }))],
  lighthouse: (() => {
    const s = new Stones();
    s.lay(poly(0, 0, 5, 11, 0, 0.18), -2.4, 2.6, 0x77808f).lay(poly(0.3, 0.2, 4, 10, 0.5, 0.12), -2.4, 2.9, 0x929cab);
    return [s.part('rock')];
  })(),
  turbine: [pad(2.3, 0xd5dbe0, 'plain', 8, 0.2), pad(2.55, 0xffc32e, 'plain', 8, 0.1)],
  stones: (() => {
    const s = new Stones();
    for (let i = 0; i < 12; i++) s.lay(poly(Math.sin((i / 12) * TAU) * 2.1, Math.cos((i / 12) * TAU) * 2.1, 0.62, 7, i, 0.2), 0.06, 0.1, pick([0x9aa08a, 0x868c78], i, 2));
    s.lay(poly(0, 0, 1.15, 9, 0, 0.1), 0.06, 0.12, 0xaab09a);
    return [pad(4.4, 0x7f8f4c, 'earth', 24, 0.08), s.part('rock')];
  })(),
  camp: (() => {
    const s = new Stones();
    for (let i = 0; i < 22; i++) s.lay(poly(Math.sin((i / 22) * TAU) * 3.6, Math.cos((i / 22) * TAU) * 3.6, 0.36, 6, i, 0.3), 0, 0.26, pick([0xa89d90, 0x8f867a, 0xc0b5a6], i, 4));
    return [{ ...pad(3.7, 0xb98250, 'earth', 24, 0.08), at: [0, 0.04 - DEEP / 2, 1.5] }, s.part('rock', { at: [0, 0, 1.5] })];
  })(),
  outhouse: [...Array.from({ length: 5 }, (_, i) => block(0, -0.6, -1 + i * 0.62, 2, 1.38, 0.56, i % 2 ? 0x9a6b45 : 0xb07c50, { ...seen, skin: 'planks' }))],
  bench: (() => {
    const s = new Stones();
    crazy(s, 2.2, 0.75, 0.04, 0.07, [STONE, 0xc7bba8, 0x9a8f86], 0.04);
    return [pad(1.75, 0x8a7a55, 'earth', 16, 0.05), s.part()];
  })(),
  stand: (() => {
    const s = new Stones();
    for (let i = -4; i < 6; i++) for (let j = -2; j < 3; j++) s.lay([[i * 1.02, j * 1.02], [i * 1.02 + 0.98, j * 1.02], [i * 1.02 + 0.98, j * 1.02 + 0.98], [i * 1.02, j * 1.02 + 0.98]], -1.2, 1.3, (i + j) & 1 ? 0xf5ead2 : 0xd98a6a);
    return [s.part()];
  })(),
  lanterns: [pad(3, 0xd9c7a4, 'raked', 24, 0.07)],
} satisfies Record<string, Blueprint>;
export type Aproned = keyof typeof APRONS;
/** How wide each apron is where the jeep drives on it (m); the sides slope down from there. */
export const APRON_REACH: Record<Aproned, number> = { windmill: 3.4, windPump: 2.2, lighthouse: 4, turbine: 2.5, stones: 4.4, camp: 3.7, outhouse: 1.4, bench: 1.8, stand: 4.4, lanterns: 3 };
export const apronSolid = (kind: Aproned): Part => ({ at: [0, 0.05 - DEEP / 2, kind === 'camp' ? 1.5 : 0], colour: 0, drum: { bottom: APRON_REACH[kind] + DEEP * 1.2, top: APRON_REACH[kind], height: DEEP + 0.1, sides: 14 } });
