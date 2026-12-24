/**
 * How a village is laid out. The seed of the place picks everything: how many
 * houses, whether they stand round a square, along a street or anyhow, which
 * ones, what is in the middle and what lies about. So no two are the same,
 * though they are built from the same few pieces.
 */
import type { PieceKind } from './pieces';

export interface Placed {
  kind: PieceKind;
  x: number;
  z: number;
  yaw: number;
  scale: number;
}
/** Numbers 0..1, always the same for the same place: rand(k). */
export type Rand = (k: number) => number;
export type Layout = (rand: Rand) => Placed[];

const TAU = Math.PI * 2;
/** Houses keep this far from the middle of the levelled ground, and from each other. */
const EDGE = 16;
const HOUSE = 5.4;

/** `houses`: which stand here. `trees`: what may grow in the middle. */
export function villageLayout(houses: readonly PieceKind[], props: { lantern: PieceKind; stalls: readonly PieceKind[]; carts: readonly PieceKind[]; middles: readonly PieceKind[]; clutter: readonly PieceKind[] }): Layout {
  return rand => {
    const out: Placed[] = [];
    let k = 0;
    const r = () => rand(k++);
    const pick = <T>(from: readonly T[]) => from[Math.floor(r() * from.length)]!;
    const clear = (x: number, z: number, room: number) => Math.hypot(x, z) + room < EDGE + 5.5 && out.every(o => Math.hypot(o.x - x, o.z - z) > room + roomOf(o));
    const put = (kind: PieceKind, x: number, z: number, yaw: number, scale = 1) => {
      if (!clear(x, z, isHouse(kind) ? HOUSE * scale : 1.6)) return false;
      out.push({ kind, x, z, yaw, scale });
      return true;
    };
    const lean = () => (r() - 0.5) * 0.35;
    const size = () => 0.86 + r() * 0.26;
    const plan = r();
    // The same houses in another order each time, so neighbours differ.
    const first = Math.floor(r() * houses.length);
    const next = (i: number) => houses[(first + i * (1 + (houses.length > 3 && plan < 0.5 ? 2 : 0))) % houses.length]!;
    const street = plan > 0.42 && plan < 0.75;

    if (!street && plan <= 0.42) {
      // Round a square, with a gap or two.
      const n = 5 + Math.floor(r() * 3);
      const from = r() * TAU;
      const gap = Math.floor(r() * n);
      for (let i = 0; i < n; i++) {
        if (i === gap && n > 5) continue;
        const a = from + ((i + (r() - 0.5) * 0.25) / n) * TAU;
        const d = 14.4 + r() * 1.6;
        put(next(i), Math.sin(a) * d, Math.cos(a) * d, a + Math.PI + lean(), size());
      }
    } else if (street) {
      // Both sides of a street through the middle, wide enough for a jeep.
      const wide = 7.6 + r() * 2;
      for (const side of [-1, 1])
        for (let i = 0; i < 3; i++) {
          if (r() < 0.14) continue;
          const z = (i - 1) * 11 + (r() - 0.5) * 1.5;
          const x = side * (wide + r() * 1.5);
          put(next(i + (side > 0 ? 3 : 0)), x, z, side > 0 ? -Math.PI / 2 + lean() * 0.5 : Math.PI / 2 + lean() * 0.5, size() * 0.95);
        }
    }
    // The rest grew up anyhow: all of them, or what the plan left short.
    const most = plan >= 0.75 ? 5 + Math.floor(r() * 2) : 4;
    for (let t = 0; t < 60 && out.length < most; t++) {
      const a = r() * TAU;
      const d = 7 + r() * 9;
      put(next(out.length), Math.sin(a) * d, Math.cos(a) * d, Math.round(r() * 4) * (Math.PI / 2) + lean(), size() * 0.95);
    }
    if (!street || r() < 0.3) put(pick(props.middles), street ? 0 : (r() - 0.5) * 4, street ? 0 : (r() - 0.5) * 4, r() * TAU, 0.9 + r() * 0.3);
    const about = (kind: PieceKind, far: number, tries = 6) => {
      for (let t = 0; t < tries; t++) {
        const a = r() * TAU;
        const d = 4.5 + r() * far;
        if (put(kind, Math.sin(a) * d, Math.cos(a) * d, a + Math.PI + lean(), 0.9 + r() * 0.2)) return;
      }
    };
    for (let i = 2 + Math.floor(r() * 3); i > 0; i--) about(props.lantern, 10);
    for (let i = Math.floor(r() * 4); i > 0; i--) about(pick(props.stalls), 8);
    for (let i = Math.floor(r() * 3); i > 0; i--) about(pick(props.carts), 11);
    for (let i = 1 + Math.floor(r() * 4); i > 0; i--) about(pick(props.clutter), 12);
    return out;
  };
}

const isHouse = (k: PieceKind) => /House/.test(k);
const roomOf = (o: Placed) => (isHouse(o.kind) ? HOUSE * o.scale : 1.6);

/** Ramps and boxes for tricks: run at them along z. */
export const stuntLayout: Layout = rand => {
  let k = 0;
  const r = () => rand(k++);
  const out: Placed[] = [];
  const put = (kind: PieceKind, x: number, z: number, yaw = 0, scale = 1) => out.push({ kind, x, z, yaw, scale });
  const plan = Math.floor(r() * 4);
  const colour = r() < 0.5;
  const ramp: PieceKind = colour ? 'kickerYellow' : 'kickerRed';
  const other: PieceKind = colour ? 'kickerRed' : 'kickerYellow';
  if (plan === 0) {
    // A table to clear, from both ends.
    put(ramp, 0, -12);
    put(other, 0, 12, Math.PI);
    put('jumpTable', 0, 0);
  } else if (plan === 1) {
    // A gap to leap, with a landing.
    const gap = 8 + r() * 5;
    put(ramp, 0, -gap / 2 - 5, 0, 1.1);
    put(other, 0, gap / 2 + 5, Math.PI, 1.1);
  } else if (plan === 2) {
    // Three jumps across, each its own height.
    for (const i of [-1, 0, 1]) put(i ? ramp : other, i * 10, (r() - 0.5) * 12, i === 0 ? Math.PI : 0, 0.75 + r() * 0.4);
  } else {
    // Four ways into the middle: whoever comes from the other side meets you in the air.
    for (let i = 0; i < 4; i++) put(i % 2 ? ramp : other, Math.sin((i * Math.PI) / 2) * 11, Math.cos((i * Math.PI) / 2) * 11, (i * Math.PI) / 2 + Math.PI, 0.9);
  }
  for (const s of [-1, 1]) if (plan !== 2 && plan !== 3) {
    if (r() < 0.75) put(s > 0 ? 'quarterRed' : 'quarterYellow', s * 11, s * -(3 + r() * 4), s > 0 ? 0 : Math.PI, 0.85 + r() * 0.3);
  }
  for (const s of [-1, 1]) put('stuntFlag', s * (15 + r() * 2), (r() - 0.5) * 20, r() * TAU);
  return out;
};

/**
 * A farm: the barn with its silos on one side, the farmhouse across the yard,
 * the mill behind (structures.ts), bales stacked by the barn, and the way in
 * left open. Everything stands within 0.8 of the radius, where the ground is level.
 */
export const farmLayout =
  (houses: readonly PieceKind[]): Layout =>
  rand => {
    const side = rand(0) < 0.5 ? -1 : 1;
    const lean = (k: number) => (rand(k) - 0.5) * 0.3;
    const out: Placed[] = [
      { kind: 'barn', x: side * 14, z: -2, yaw: -side * (Math.PI / 2), scale: 1 },
      { kind: 'silo', x: side * 9.5, z: -12.5, yaw: lean(1), scale: 1 },
      { kind: 'silo', x: side * 14, z: -13.5, yaw: lean(2), scale: 0.84 },
      { kind: houses[Math.floor(rand(3) * houses.length)]!, x: -side * 15, z: -3, yaw: side * (Math.PI / 2) + lean(4), scale: 1 },
      { kind: rand(5) < 0.5 ? 'cartHigh' : 'cart', x: side * 5, z: 8, yaw: rand(6) * TAU, scale: 1 },
      { kind: 'well', x: -side * 7, z: 5, yaw: 0, scale: 1 },
      { kind: 'woodpile', x: -side * 15, z: 8.5, yaw: lean(7), scale: 1 },
      { kind: 'washing', x: -side * 11.5, z: -13, yaw: -side * 0.5 + lean(8), scale: 1 },
    ];
    if (rand(9) < 0.6) out.push({ kind: 'grainBin', x: side * 16, z: 9, yaw: -side * (Math.PI / 2), scale: 1 });
    // One tidy row of stacks.
    const n = 2 + Math.floor(rand(10) * 2);
    for (let i = 0; i < n; i++) out.push({ kind: 'hayBales', x: side * (6.5 + i * 1.5), z: 15.5, yaw: 0, scale: 1 });
    return out;
  };
