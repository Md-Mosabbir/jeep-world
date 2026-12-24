/**
 * The castle's body: every block, ramp and tower that is both seen and hit.
 * Local metres, +z is the front, y = 0 the ground it stands on. The castle
 * stands on a foundation, so its floor is FLOOR above the moat.
 *
 *             north: a sloping wall top that ends in a jump
 *        slim ┌──────────────────────────┐ low bastion (treasure inside)
 *             │ up   ┌──────┐            │
 *        ramp │      │ keep │ alley ramp │
 *             │ lift └─  ───┘            │  breach
 *             │        yard              │
 *         big └──────── gate ────────────┘ ruined tower
 *                     bridge
 *                  approach ramp
 */
import type { Solid } from '../../physics/physics-world';
import { axisAngle, rotate, type V3 } from '../../physics/math';
import type { Structure } from '../sites';
import type { CastlePlan } from './plan';

export const FLOOR = 2.4;
/** Top of the walls, and the roof of the keep. */
export const WALK = FLOOR + 7;
export const ROOF = FLOOR + 12.5;
/** Outer and inner face of the walls, from the middle. */
export const OUT = 26;
export const IN = 20;
/** The two ramps up from the yard: across, and from where to where along z. */
export const RAMP = { x0: 14.5, x1: IN, from: 13, to: -11 };
/** The bridge turns about its inner end and reaches to the far bank. */
export const BRIDGE = { hinge: 28.8, length: 7.5, half: 4 };
export const LIFT = { x: -11.7, z: -6.5, half: 2.55 };
/** Everything goes this far into the ground. */
const DEEP = 2;

type Look = 'stone' | 'base' | 'trim' | 'wood';
/** x from, to; y from, to; z from, to. */
export type Bounds = readonly [number, number, number, number, number, number];
export interface Block {
  b: Bounds;
  look: Look;
  /** Where its foot is, for the shade at the bottom, when it isn't the block's own. */
  foot?: number;
  /** Its top is floor to drive on. */
  paved?: boolean;
  /** Hit but not drawn: what is drawn there is finer. */
  unseen?: boolean;
}
/** Rises from `from` to `to` along x or z, with straight sides down to `down`. */
export interface Slope {
  axis: 'x' | 'z';
  from: readonly [at: number, y: number];
  to: readonly [at: number, y: number];
  across: readonly [number, number];
  down: number;
  look: Look;
}
export interface Drum {
  x: number;
  z: number;
  r: number;
  y0: number;
  y1: number;
}

const block = (look: Look, b: Bounds, more: Partial<Block> = {}): Block => ({ look, b, ...more });

const TUNNEL = 4.4;
const VAULT = 5.2;
const HALL = 8.5;
const F = FLOOR;

export const BLOCKS: readonly Block[] = [
  // What it stands on.
  block('base', [-26.6, 26.6, -DEEP, F, -26.6, 26.6], { paved: true, foot: 0 }),
  block('base', [-12, 12, -DEEP, F, 26, 28.7], { paved: true, foot: 0 }),
  block('base', [-6.4, 6.4, -DEEP, F, 36.5, 41], { paved: true, foot: 0 }),
  // West wall, and the corner the west ramp comes up to.
  block('stone', [-OUT, -IN, F, WALK, -11, 20], { paved: true }),
  block('stone', [-OUT, -14.5, F, WALK, -OUT, -11], { paved: true }),
  block('stone', [-14.5, -9, F, WALK, -20, -9.4], { paved: true }),
  // North wall: solid in the west, the hidden passage in the east.
  block('stone', [-14.5, 1, F, WALK, -OUT, -20], { paved: true }),
  block('stone', [1, 10, F + TUNNEL, WALK, -OUT, -20], { foot: F }),
  block('stone', [4, 10, WALK, ROOF, -OUT, -20], { foot: F, paved: true }),
  block('stone', [10, 15.5, F + TUNNEL, F + VAULT, -OUT, -20], { foot: F }),
  block('stone', [1, 15.5, F, F + TUNNEL, -OUT, -25]),
  block('stone', [1, 2, F, F + TUNNEL, -21, -20]),
  block('stone', [7, 15.5, F, F + TUNNEL, -21, -20]),
  // North-east bastion, with the treasure room in it.
  block('stone', [10, OUT, F + VAULT, WALK, -OUT, -20], { foot: F, paved: true }),
  block('stone', [14.5, OUT, F + VAULT, WALK, -20, -11], { foot: F, paved: true }),
  block('stone', [25, OUT, F, F + VAULT, -OUT, -11]),
  block('stone', [15.5, 25, F, F + VAULT, -OUT, -25]),
  block('stone', [14.5, 15.5, F, F + VAULT, -21, -18]),
  block('stone', [14.5, 15.5, F, F + VAULT, -13.4, -11]),
  block('stone', [14.5, 15.5, F + 4.2, F + VAULT, -18, -13.4], { foot: F }),
  block('stone', [15.5, 25, F, F + VAULT, -12.5, -11]),
  // East wall, broken in the middle.
  block('stone', [IN, OUT, F, WALK, -11, 1.5], { paved: true }),
  block('stone', [IN, OUT, F, F + 2.4, 1.5, 8.5], { paved: true }),
  block('stone', [IN, OUT, F, WALK, 8.5, 20], { paved: true }),
  // South wall with the gatehouse.
  block('stone', [-OUT, -4, F, WALK, 20, OUT], { paved: true }),
  block('stone', [4, OUT, F, WALK, 20, OUT], { paved: true }),
  block('stone', [-4, 4, F + 5.8, WALK, 20, OUT], { foot: F, paved: true }),
  block('stone', [-9, -4, F, WALK, OUT, 28.7]),
  block('stone', [4, 9, F, WALK, OUT, 28.7]),
  block('stone', [-4, 4, F + 5.8, WALK, OUT, 28.7], { foot: F }),
  block('stone', [-8, 8, WALK, WALK + 3.6, 26.1, 28.7], { foot: F }),
  // The keep.
  block('stone', [-9, -3.6, F, F + HALL, -3.3, -2]),
  block('stone', [3.6, 9, F, F + HALL, -3.3, -2]),
  block('stone', [-3.6, 3.6, F + 5.2, F + HALL, -3.3, -2], { foot: F }),
  block('stone', [-9, -7.7, F, F + HALL, -20, -3.3]),
  block('stone', [7.7, 9, F, F + HALL, -20, -3.3]),
  block('stone', [-9, 9, F + HALL, ROOF, -20, -2], { foot: F, paved: true }),
  // What stands about in the yard and the hall.
  block('wood', [5.4, 12.6, F, F + 3.2, 17.2, 20], { unseen: true }),
  block('wood', [-12.6, -5.4, F, F + 3.2, 17.2, 20], { unseen: true }),
  block('wood', [-11, -10, F, F + 4, 6.5, 7.5], { unseen: true }),
  block('stone', [9.4, 11.8, F, F + 1.1, 3.8, 6.2], { unseen: true }),
  block('trim', [-1.4, 1.4, F, F + 2, -20, -18.4], { unseen: true }),
  // Edges of the wall tops: high outside, a kerb inside.
  ...edges(),
];

function edges(): Block[] {
  const T = 0.7;
  const high = 1.25;
  const low = 0.5;
  const out: Block[] = [];
  const edge = (b: Bounds) => out.push(block('trim', b, { unseen: true }));
  const y = [WALK, WALK + high] as const;
  const k = [WALK, WALK + low] as const;
  edge([-OUT, -OUT + T, ...y, -OUT, OUT]);
  edge([OUT - T, OUT, ...y, -OUT, 1.5]);
  edge([OUT - T, OUT, ...y, 8.5, OUT]);
  edge([-OUT, -8, ...y, OUT - T, OUT]);
  edge([8, OUT, ...y, OUT - T, OUT]);
  edge([-OUT, -14, ...y, -OUT, -OUT + T]);
  edge([10.6, OUT, ...y, -OUT, -OUT + T]);
  // The sloping one, in steps.
  for (let i = 0; i < 4; i++) {
    const at = WALK + ((i + 0.5) / 4) * (ROOF - WALK);
    edge([-14 + i * 4.5, -9.5 + i * 4.5, at - 1.5, at + high + 0.4, -OUT, -OUT + T]);
  }
  edge([4, 10, ROOF, ROOF + high, -OUT, -OUT + T]);
  edge([-IN - 0.4, -IN, ...k, -11, IN]);
  edge([IN, IN + 0.4, ...k, -11, 1.5]);
  edge([IN, IN + 0.4, ...k, 8.5, IN]);
  edge([-IN, IN, ...k, IN, IN + 0.4]);
  edge([-14.5, -9, ...k, -9.8, -9.4]);
  edge([14.5, 14.9, ...k, -20, -11]);
  edge([10.6, 14.5, ...k, -20.4, -20]);
  // The keep's roof: open to the lift in the west, to the slope in the north and, broken, to the east.
  edge([-9, 9, ROOF, ROOF + high, -2.7, -2]);
  edge([-9, -8.3, ROOF, ROOF + high, -20, -9.4]);
  edge([-9, 4, ROOF, ROOF + high, -20, -19.4]);
  edge([8.3, 9, ROOF, ROOF + high, -20, -12.5]);
  edge([8.3, 9, ROOF, ROOF + high, -6, -2]);
  return out;
}

export const SLOPES: readonly Slope[] = [
  { axis: 'z', from: [55, F - 3.36], to: [41, F], across: [-5, 5], down: -4.5, look: 'base' },
  { axis: 'z', from: [RAMP.from, F], to: [RAMP.to, WALK], across: [-RAMP.x1, -RAMP.x0], down: F - 0.5, look: 'stone' },
  { axis: 'z', from: [RAMP.from, F], to: [RAMP.to, WALK], across: [RAMP.x0, RAMP.x1], down: F - 0.5, look: 'stone' },
  { axis: 'x', from: [-14, WALK], to: [4, ROOF], across: [-OUT, -20], down: WALK - 0.5, look: 'stone' },
  // The jump, over the bastion and the moat.
  { axis: 'x', from: [6.3, ROOF], to: [10, ROOF + 1.15], across: [-25.2, -20.2], down: ROOF - 0.5, look: 'wood' },
  // Fallen stones, to drive up on from the moat's side of the breach.
  { axis: 'x', from: [32.5, 0], to: [OUT, F + 2.4], across: [2, 8], down: -1, look: 'base' },
];

export const TOWERS = {
  slim: { x: -26.8, z: -26.8, r: 3.3 },
  bigCorner: { x: -27, z: 27, r: 4.6 },
  ruin: { x: 27, z: 27, r: 4.4 },
  bastion: { x: 26.4, z: -26.4, r: 4.4 },
  gateLeft: { x: -9.6, z: 28.9, r: 3.3 },
  gateRight: { x: 9.6, z: 28.9, r: 3.3 },
  keep: { x: -4.2, z: -14.6, r: 4.1 },
  outerLeft: { x: -7.6, z: 38.7, r: 1.9 },
  outerRight: { x: 7.6, z: 38.7, r: 1.9 },
} as const;
export type TowerName = keyof typeof TOWERS;

/** The towers of one castle, from their foot to the top of their stonework. */
export function towersOf(p: CastlePlan): Record<TowerName, Drum> {
  const h = p.heights;
  const drum = (name: TowerName, y1: number, y0 = -DEEP): Drum => ({ ...TOWERS[name], y0, y1 });
  return {
    slim: drum('slim', F + h.slim),
    bigCorner: drum('bigCorner', F + h.bigCorner),
    ruin: drum('ruin', F + h.ruin),
    bastion: drum('bastion', WALK + 0.2),
    gateLeft: drum('gateLeft', F + h.gate[0]),
    gateRight: drum('gateRight', F + h.gate[1]),
    keep: drum('keep', F + h.keep, ROOF),
    outerLeft: drum('outerLeft', F + 4),
    outerRight: drum('outerRight', F + 4),
  };
}

/** The bank round the moat: how far out from its inner edge, and how high. */
export const BANK = [[0, -1], [4, 1.7], [5.2, 1.7], [10, -1]] as const;
/** The bank's inner edge, all the way round: point and the way out. */
export function bankPath(corner = 4): { x: number; z: number; nx: number; nz: number }[] {
  const mid = 24.5;
  const r = 9;
  const out: { x: number; z: number; nx: number; nz: number }[] = [];
  for (let q = 0; q < 4; q++)
    for (let i = 0; i <= corner; i++) {
      const a = (q + i / corner) * (Math.PI / 2);
      const [nx, nz] = [Math.sin(a), Math.cos(a)];
      const sx = q < 2 ? 1 : -1;
      const sz = q === 0 || q === 3 ? 1 : -1;
      out.push({ x: sx * mid + nx * r, z: sz * mid + nz * r, nx, nz });
    }
  return out;
}

/** Whether the castle, its moat or its way in (kept clear as far as `way`) covers this ground. */
export function underCastle(s: Pick<Structure, 'x' | 'z' | 'yaw'>, x: number, z: number, way = 53): boolean {
  const [c, n] = [Math.cos(s.yaw), Math.sin(s.yaw)];
  const [ox, oz] = [x - s.x, z - s.z];
  const [lx, lz] = [Math.abs(ox * c - oz * n), oz * c + ox * n];
  return Math.hypot(Math.max(0, lx - 24.5), Math.max(0, Math.abs(lz) - 24.5)) < 15 || (lx < 5.8 && lz > 0 && lz < way);
}

/** The corners of a slope: eight points, the low end first. */
export function slopeCorners(s: Slope): V3[] {
  const [a, b] = s.across;
  const point = (at: number, y: number, c: number): V3 => (s.axis === 'x' ? [at, y, c] : [c, y, at]);
  return [
    point(s.from[0], s.down, a), point(s.from[0], s.down, b), point(s.from[0], s.from[1], a), point(s.from[0], s.from[1], b),
    point(s.to[0], s.down, a), point(s.to[0], s.down, b), point(s.to[0], s.to[1], a), point(s.to[0], s.to[1], b),
  ];
}

/** Where a point of the castle's own frame is in the world. */
export function toWorld(s: Pick<Structure, 'x' | 'z' | 'level' | 'yaw'>, mirror: number, [x, y, z]: V3): V3 {
  const [ox, , oz] = rotate(axisAngle([0, 1, 0], s.yaw), [x * mirror, 0, z]);
  return [s.x + ox, s.level + y, s.z + oz];
}

/** And the way back. */
export function toLocal(s: Pick<Structure, 'x' | 'z' | 'level' | 'yaw'>, mirror: number, [x, y, z]: V3): V3 {
  const [ox, , oz] = rotate(axisAngle([0, 1, 0], -s.yaw), [x - s.x, 0, z - s.z]);
  return [ox * mirror, y - s.level, oz];
}

/** Everything of the castle that stands still and is hit. */
export function castleSolids(p: CastlePlan, s: Pick<Structure, 'x' | 'z' | 'level' | 'yaw'>): Solid[] {
  const turn = axisAngle([0, 1, 0], s.yaw);
  const m = p.mirror;
  const at: V3 = [s.x, s.level, s.z];
  const hull = (points: readonly V3[]): Solid => ({ kind: 'hull', at, turn, points: new Float32Array(points.flatMap(([x, y, z]) => [x * m, y, z])) });
  const out: Solid[] = BLOCKS.map(({ b: [x0, x1, y0, y1, z0, z1] }) => ({
    kind: 'box', at: toWorld(s, m, [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]), half: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], turn,
  }));
  for (const slope of SLOPES) out.push(hull(slopeCorners(slope)));
  for (const { x, z, r, y0, y1 } of Object.values(towersOf(p)))
    out.push(hull(Array.from({ length: 24 }, (_, i): V3 => [x + Math.sin((i >> 1) * (Math.PI / 6)) * r, i % 2 ? y1 : y0, z + Math.cos((i >> 1) * (Math.PI / 6)) * r])));
  const path = bankPath();
  path.forEach((a, i) => {
    const b = path[(i + 1) % path.length]!;
    out.push(hull([a, b].flatMap(o => BANK.map(([d, y]): V3 => [o.x + o.nx * d, y, o.z + o.nz * d]))));
  });
  return out;
}
