/** The colours of each biome's caves, and where their crystals stand. */
import { hash2 } from '../scene/hash';
import type { Biome } from './biomes';
import { air, type Cave } from './caves';

export interface CaveLook {
  /** Two shades of rock and two of floor. */
  rock: readonly [number, number];
  floor: readonly [number, number];
  /** The dim light everywhere, and what the far end fades into. */
  dim: number;
  haze: number;
  crystals: readonly [number, number];
  /** 0..1: how clearly the rock shows its layers. */
  bands: number;
}

export const CAVE_LOOKS: Record<Biome, CaveLook> = {
  meadow: { rock: [0x5a5a8c, 0x8a86b4], floor: [0x6f7f6a, 0x9cab74], dim: 0x6f86c8, haze: 0x3c5a9c, crystals: [0x4fe3ff, 0xffb04a], bands: 0.15 },
  desert: { rock: [0xc9633c, 0xf2a765], floor: [0xe9a35a, 0xffd694], dim: 0xc98aa8, haze: 0xd98a6a, crystals: [0xffd27a, 0xff7a5a], bands: 0.8 },
  snow: { rock: [0x3e8bda, 0xb5e6ff], floor: [0xcfeaff, 0xffffff], dim: 0x7fa8f5, haze: 0x6fb0f5, crystals: [0x7fe8ff, 0x8f9cff], bands: 0 },
  badlands: { rock: [0x9c4433, 0xe5905a], floor: [0xc07a4c, 0xe8ac74], dim: 0x9b6ca8, haze: 0x9a5a5a, crystals: [0xffb45c, 0xff6a4a], bands: 1 },
  glowwood: { rock: [0x4f45a4, 0x8272d8], floor: [0x2f7f88, 0x57c79a], dim: 0x8c84f0, haze: 0x43379c, crystals: [0x3dffd0, 0xff5ad0], bands: 0 },
  blossom: { rock: [0x8a5a86, 0xcf94b4], floor: [0xb98aa0, 0xf0bccb], dim: 0xb48ad0, haze: 0xa874b4, crystals: [0xff9ad0, 0xffe08a], bands: 0.1 },
  jade: { rock: [0x2f6460, 0x6e9f8c], floor: [0x5d8f5a, 0x9ed65c], dim: 0x5fa6b8, haze: 0x3a8a92, crystals: [0x5dffc0, 0x4ad8ff], bands: 0.25 },
  hollow: { rock: [0x332c44, 0x57496a], floor: [0x453b58, 0x6a5b7c], dim: 0x3f3868, haze: 0x231d3c, crystals: [0xa06aff, 0x6affb0], bands: 0.1 },
  ember: { rock: [0x5c4876, 0x9a7cae], floor: [0x68547e, 0xa088b4], dim: 0xa070ae, haze: 0x7a2f3e, crystals: [0xff6a1c, 0xffd04a], bands: 0 },
  cinder: { rock: [0x5a5468, 0x968ca0], floor: [0x55505e, 0x8d8490], dim: 0x6a6488, haze: 0x4a4460, crystals: [0xff8a3c, 0xffd9a0], bands: 0.3 },
  cloudsea: { rock: [0x6a86c0, 0xb4c8ee], floor: [0x9fb4dc, 0xdfeaff], dim: 0x9ab4f0, haze: 0x8aa8ec, crystals: [0xaef0ff, 0xffc0f0], bands: 0.1 },
  hushwood: { rock: [0x3f4a52, 0x6f7f78], floor: [0x4e6248, 0x86985c], dim: 0x5c7ca0, haze: 0x35536c, crystals: [0x8affb4, 0xffe07a], bands: 0.1 },
  hayfield: { rock: [0x8a6248, 0xc99a66], floor: [0xb98f50, 0xe8c878], dim: 0xa88aa0, haze: 0x8a6a70, crystals: [0xffd860, 0xff9a4a], bands: 0.45 },
};

export interface Crystal {
  x: number;
  y: number;
  z: number;
  /** The way it grows. */
  up: readonly [number, number, number];
  size: number;
  /** Which of the two colours; 2 is the great one in the deepest room. */
  kind: 0 | 1 | 2;
}

/** From (x, y, z) along a direction until it meets rock, or null if it is too far. */
function hit(c: Cave, x: number, y: number, z: number, dx: number, dy: number, dz: number, most: number): [number, number, number] | null {
  let t = 0;
  while (t < most) {
    const d = air(c, x + dx * t, y + dy * t, z + dz * t);
    if (d < 0.15) return t > 0.5 ? [x + dx * t, y + dy * t, z + dz * t] : null;
    t += Math.max(0.15, d * 0.7);
  }
  return null;
}

function away(c: Cave, x: number, y: number, z: number): [number, number, number] {
  const e = 0.6;
  const g = [air(c, x + e, y, z) - air(c, x - e, y, z), air(c, x, y + e, z) - air(c, x, y - e, z), air(c, x, y, z + e) - air(c, x, y, z - e)];
  const n = Math.hypot(g[0]!, g[1]!, g[2]!) || 1;
  return [g[0]! / n, g[1]! / n, g[2]! / n];
}

/** Along the tunnels' feet, round both rooms and here and there on the roof. One at a time, to be spread over frames. */
export function* crystalsOf(c: Cave): Generator<void, Crystal[]> {
  const out: Crystal[] = [];
  const h = (k: number, n: number) => hash2(k, n, c.seed);
  const grow = (k: number, from: readonly [number, number, number], way: number, tilt: number, size: number, most: number) => {
    const flat = Math.cos(tilt);
    const p = hit(c, ...from, Math.sin(way) * flat, Math.sin(tilt), Math.cos(way) * flat, most);
    // The big ones leave the ways through free.
    if (!p || (size >= 0.9 && c.parts.some(q => Math.hypot(q.a[0] - p[0], q.a[2] - p[2]) < 5.6 && Math.abs(q.a[1] - p[1]) < 5))) return;
    const n = away(c, ...p);
    // They lean up rather than straight out of the wall.
    const lift = tilt < 0.6 ? 0.7 : 0;
    const l = Math.hypot(n[0], n[1] + lift, n[2]) || 1;
    out.push({ x: p[0], y: p[1], z: p[2], up: [n[0] / l, (n[1] + lift) / l, n[2] / l], size, kind: h(k, 5) < 0.68 ? 0 : 1 });
  };
  for (const [k, { a, b }] of c.parts.entries()) {
    if (h(k, 1) > 0.62) continue;
    yield;
    const way = Math.atan2(b[0] - a[0], b[2] - a[2]) + (h(k, 2) < 0.5 ? 1 : -1) * Math.PI * 0.5;
    const inside = c.mouths.every(m => (a[0] - m.x) * m.dx + (a[2] - m.z) * m.dz > 7);
    if (inside) grow(k, [a[0], a[1] + 1.1, a[2]], way, -0.08, 0.55 + 0.6 * h(k, 3), 9);
  }
  for (const [room, r] of [c.hall, c.deep].entries()) {
    const n = room ? 9 : 15;
    for (let i = 0; i < n; i++) {
      const k = 200 + room * 50 + i;
      grow(k, [r.x, r.floor + 3 + 2 * h(k, 4), r.z], ((i + 0.6 * h(k, 1)) / n) * Math.PI * 2, i % 3 === 2 ? 0.55 : -0.04, 0.9 + 1.3 * h(k, 3), 45);
      yield;
    }
  }
  out.push({ x: c.deep.x, y: c.deep.floor, z: c.deep.z, up: [0, 1, 0], size: 3, kind: 2 });
  return out;
}
