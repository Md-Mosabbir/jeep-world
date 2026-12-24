/** What the moving parts look like. Each is drawn about its own origin; the clock puts it in its place (traps.ts). */
import type { V3 } from '../../physics/math';
import { BRIDGE, FLOOR, LIFT, OUT, RAMP, ROOF, WALK } from './layout';
import { Mesher, type Finish } from './mesher';
import type { CastlePlan } from './plan';
import { BALL, HAMMER, SPIKES, STOMPER, TRAP_PARTS, type Trap } from './traps';

const IRON: Finish = { colour: 0x4b4450, bevel: 0.05, foot: -99 };
const STEEL: Finish = { colour: 0xb9bccb, bevel: 0.04, foot: -99 };
const RED: Finish = { colour: 0xd8352a, bevel: 0.05, foot: -99 };
const GOLD: Finish = { colour: 0xffc53d, bevel: 0.05, foot: -99 };
const LAMP: Finish = { colour: 0xff3a1c, stuff: 'lamp', foot: -99 };
const DARK: Finish = { colour: 0x2c2238, foot: -99, bevel: 0 };

export interface TrapShapes {
  mesher: Mesher;
  first: number[];
  count: number;
}

/**
 * All traps of a castle in one mesh. Part 0 is what stands still but belongs
 * to a trap (frames, lamps); then two numbers for each trap's own parts follow.
 * `lamps` says which trap each part belongs to, so its lamp knows when to glow.
 */
export function trapShapes(plan: CastlePlan): TrapShapes {
  const steps = trapSteps(plan);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

/** The same a little at a time. */
export function* trapSteps(plan: CastlePlan): Generator<void, TrapShapes> {
  const m = new Mesher(true, plan.mirror);
  const wood: Finish = { colour: plan.colours.wood, stuff: 'wood', bevel: 0.06, foot: -99 };
  const beam: Finish = { ...wood, colour: 0x6b4430 };
  const trim: Finish = { colour: plan.colours.trim, bevel: 0.1, foot: -99 };
  const stone: Finish = { colour: plan.colours.stone, bevel: 0.16, foot: -99 };
  const first: number[] = [];
  let next = 0;

  const draw: Record<string, () => void> = {
    deck: () => {
      const n = 10;
      for (let i = 0; i < n; i++) m.box(-BRIDGE.half + 0.03 * (i % 3), BRIDGE.half - 0.03 * ((i + 1) % 3), -0.34, 0, (i / n) * BRIDGE.length + 0.02, ((i + 1) / n) * BRIDGE.length - 0.02, { ...wood, bevel: 0.07 });
      for (const x of [-3.6, 0, 3.6]) m.box(x - 0.16, x + 0.16, -0.56, -0.3, 0, BRIDGE.length, beam);
      for (const z of [0.8, 4, 7]) m.box(-4.06, 4.06, -0.05, 0.035, z - 0.13, z + 0.13, IRON);
    },
    // One metre of chain pattern, stretched to reach.
    chain: () => {
      for (let i = 0; i < 16; i++) {
        const w = i % 2 ? 0.13 : 0.05;
        m.box(-w, w, i % 2 ? -0.05 : -0.13, i % 2 ? 0.05 : 0.13, i / 16 - 0.008, (i + 1) / 16 + 0.008, { ...IRON, bevel: 0 });
      }
    },
    grid: () => {
      for (let i = 0; i < 9; i++) {
        const x = (i - 4) * 0.92;
        m.box(x - 0.11, x + 0.11, 0.45, 5.6, -0.11, 0.11, IRON);
        m.lathe(x, 0, [[0, 0], [0.16, 0.46]], STEEL, 8);
      }
      for (let j = 0; j < 5; j++) m.box(-3.95, 3.95, 0.75 + j * 1.05, 0.95 + j * 1.05, -0.17, 0.17, j % 2 ? { ...IRON, colour: 0x5d5462 } : IRON);
    },
    spikes: () => {
      for (let i = 0; i < 8; i++)
        for (let j = 0; j < 6; j++) m.lathe((i - 3.5) * 0.82, (j - 2.5) * 0.76, [[0.17, 0], [0.15, 0.25, IRON], [0, 1.25, STEEL]], IRON, 9);
    },
    ball: () => {
      const rings = Array.from({ length: 13 }, (_, i) => {
        const a = (i / 12 - 0.5) * Math.PI;
        return [Math.cos(a) * BALL, Math.sin(a) * BALL] as const;
      });
      m.lathe(0, 0, rings, { colour: plan.colours.base, stuff: 'stone', foot: -99 }, 20, (i, y) => (Math.abs(y) > BALL * 0.98 ? 0 : 0.09 * Math.sin(i * 5.1 + y * 6)));
      for (let i = 0; i < 9; i++) m.in(0, 0, 0, i * 0.7, () => m.box(-0.28, 0.28, (i % 3) * 0.55 - 0.8, (i % 3) * 0.55 - 0.35, BALL * 0.8, BALL * 1.02, { ...trim, bevel: 0.1 }));
    },
    hammer: () => {
      m.box(-0.14, 0.14, -HAMMER + 0.6, 0.3, -0.14, 0.14, beam);
      for (const y of [-1.2, -3.2, -5]) m.box(-0.19, 0.19, y, y + 0.22, -0.19, 0.19, IRON);
      // The head: a barrel of iron-bound wood with steel faces.
      m.box(-1.15, 1.15, -HAMMER - 0.72, -HAMMER + 0.72, -0.72, 0.72, { ...wood, colour: 0x7d4a34, bevel: 0.3 });
      for (const s of [-1, 1]) {
        m.box(s * 1.2 - 0.22, s * 1.2 + 0.22, -HAMMER - 0.82, -HAMMER + 0.82, -0.82, 0.82, { ...STEEL, bevel: 0.26 });
        m.box(s * 0.55 - 0.09, s * 0.55 + 0.09, -HAMMER - 0.77, -HAMMER + 0.77, -0.77, 0.77, IRON);
      }
      m.box(-0.32, 0.32, -0.32, 0.32, -0.4, 0.4, GOLD);
    },
    stomper: () => {
      const { half: h, height } = STOMPER;
      m.box(-h, h, 0.35, height, -h, h, { ...stone, stuff: 'stone', bevel: 0.32 });
      m.box(-h - 0.12, h + 0.12, 0, 0.45, -h - 0.12, h + 0.12, { ...IRON, bevel: 0.14 });
      m.box(-h - 0.08, h + 0.08, height - 0.4, height, -h - 0.08, h + 0.08, { ...trim, bevel: 0.14 });
      m.box(-0.35, 0.35, height, height + 6.5, -0.35, 0.35, beam);
      // A grumpy face, so you know what it wants.
      for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2])
        m.in(0, 0, 0, yaw, () => {
          for (const s of [-1, 1]) {
            m.box(s * 0.65 - 0.3, s * 0.65 + 0.3, 1.25, 1.55, h - 0.02, h + 0.05, DARK);
            m.box(s * 0.65 - 0.14, s * 0.65 + 0.14, 1.28, 1.5, h, h + 0.08, LAMP);
            m.box(s * 0.65 - 0.42, s * 0.65 + 0.42, 1.58, 1.8, h - 0.05, h + 0.2, trim);
          }
          m.box(-0.75, 0.75, 0.72, 0.92, h - 0.02, h + 0.05, DARK);
        });
    },
    fire: () => m.in(0, 0, 0, 0, () => {
      // Along +z, one metre long before it is stretched.
      const ring = (z: number, r: number): V3[] => Array.from({ length: 17 }, (_, i) => [Math.sin((i / 16) * Math.PI * 2) * r, Math.cos((i / 16) * Math.PI * 2) * r, z]);
      const rows = [[0, 0.14], [0.08, 0.26], [0.2, 0.44], [0.35, 0.58], [0.5, 0.68], [0.65, 0.72], [0.8, 0.66], [0.92, 0.44], [1, 0.05]] as const;
      for (let k = 0; k + 1 < rows.length; k++) {
        const [[z0, r0], [z1, r1]] = [rows[k]!, rows[k + 1]!];
        const [a, b] = [ring(z0, r0), ring(z1, r1)];
        for (let i = 0; i < 16; i++) m.face([a[i]!, a[i + 1]!, b[i + 1]!, b[i]!], [a, a, b, b].map((q, k) => (k === 1 || k === 2 ? q[i + 1]! : q[i]!)).map(([x, y]): V3 => [x, y + 0.001, 0]) as [V3, V3, V3, V3], { colour: 0xffa034, stuff: 'fire' }, p => [(i / 16) * 1.6, p[2] * 3.6], p => p[2]);
      }
    }),
    lift: () => {
      const h = LIFT.half;
      for (let i = 0; i < 6; i++) m.box(-h, h, -0.3, 0, -h + (i / 6) * 2 * h + 0.02, -h + ((i + 1) / 6) * 2 * h - 0.02, wood);
      for (const s of [-1, 1]) m.box(s * h - (s > 0 ? 0.22 : 0), s * h + (s > 0 ? 0 : 0.22), -0.32, 0.02, -h, h, { ...GOLD });
      // The screw that pushes it up, buried when it is down.
      m.lathe(0, 0, Array.from({ length: 33 }, (_, i) => [i % 2 ? 1.05 : 0.86, -13.2 + i * 0.4] as const), { ...STEEL, colour: 0x8f8794 }, 14);
      m.box(-1.8, 1.8, -0.75, -0.28, -1.8, 1.8, { ...IRON, bevel: 0.12 });
    },
  };

  // What stands still by each trap. Drawn as that trap's first part's neighbour, in the castle's own frame.
  const lampPost = (x: number, y: number, z: number) => {
    m.lathe(x, z, [[0.2, y], [0.1, y + 0.2], [0.08, y + 1.5], [0.22, y + 1.6], [0.22, y + 1.7]], IRON, 8);
    m.lathe(x, z, [[0.13, y + 1.7], [0.22, y + 1.8], [0.26, y + 1.94], [0.24, y + 2.08], [0.15, y + 2.21], [0, y + 2.28]], LAMP, 14);
  };
  const lamp = (x: number, y: number, z: number, r = 0.22) => {
    m.lathe(x, z, [[r * 0.4, y - r], [r * 0.86, y - r * 0.5], [r, y], [r * 0.86, y + r * 0.5], [r * 0.5, y + r * 0.86], [0, y + r]], LAMP, 14);
    m.lathe(x, z, [[r * 0.9, y - r * 1.4], [r * 0.9, y - r]], IRON, 8);
  };
  const fixtures = (t: Trap) => {
    const [x, y, z] = t.at;
    switch (t.kind) {
      case 'drawbridge':
        for (const s of [-1, 1]) lampPost(s * 5, FLOOR, 37.3);
        break;
      case 'portcullis':
        for (const s of [-1, 1]) {
          lamp(s * 3.7, y + 3.4, z + 5.6);
          lamp(s * 3.7, y + 3.4, z - 3.9);
          m.box(s * 4 - 0.2, s * 4 + 0.2, y, y + 5.8, z - 0.35, z + 0.35, trim);
        }
        break;
      case 'spikes': {
        const { x: w, z: d } = SPIKES;
        m.box(x - w, x + w, y - 0.1, y + 0.025, z - d, z + d, { ...IRON, colour: 0x5d5462 });
        for (const s of [-1, 1]) {
          m.box(x - w - 0.25, x + w + 0.25, y - 0.1, y + 0.05, z + s * (d + 0.12) - 0.14, z + s * (d + 0.12) + 0.14, trim);
          m.box(x + s * (w + 0.12) - 0.14, x + s * (w + 0.12) + 0.14, y - 0.1, y + 0.05, z - d, z + d, trim);
          for (const q of [-1, 1]) lampPost(x + s * (w + 0.7), y, z + q * (d + 0.3));
        }
        for (let i = 0; i < 8; i++) for (let j = 0; j < 6; j++) m.disc(x + (i - 3.5) * 0.82, y + 0.028, z + (j - 2.5) * 0.76, 0.24, DARK);
        break;
      }
      case 'boulder': {
        const top = WALK + 6.2;
        for (const s of [-1, 1]) {
          m.box(x + s * 2.85 - 0.16, x + s * 2.85 + 0.16, WALK, top, z - 0.2, z + 0.2, beam);
          lamp(x + s * 2.85, top - 1.6, z + 0.45, 0.26);
        }
        m.box(x - 3.3, x + 3.3, top - 0.1, top + 0.3, z - 0.24, z + 0.24, beam);
        // The hopper it comes out of.
        m.lathe(x, z, [[1.6, top + 0.1], [2.75, top + 0.3], [2.85, top + 2.8], [3.05, top + 2.9], [3.05, top + 3.2], [2.6, top + 3.2], [0, top + 3.1]], wood, 12);
        m.lathe(x, z, [[2.92, top + 1], [2.98, top + 1.05], [2.98, top + 1.3], [2.92, top + 1.35]], IRON, 12);
        // And the hole it goes down.
        for (const s of [-1, 1]) {
          m.disc(x + s * 1.2, FLOOR + 0.03, RAMP.from + 2.2, 1.35, DARK);
          m.lathe(x + s * 1.2, RAMP.from + 2.2, [[1.55, FLOOR], [1.55, FLOOR + 0.05], [1.33, FLOOR + 0.05], [1.33, FLOOR]], trim, 14);
        }
        break;
      }
      case 'hammer': {
        const yard = Math.sign(x) * (RAMP.x0 - 0.5);
        const wall = Math.sign(x) * (RAMP.x1 + 0.55);
        m.box(yard - 0.24, yard + 0.24, FLOOR, y + 0.6, z - 0.24, z + 0.24, beam);
        m.box(wall - 0.24, wall + 0.24, WALK, y + 0.6, z - 0.24, z + 0.24, beam);
        m.box(Math.min(yard, wall) - 0.5, Math.max(yard, wall) + 0.5, y + 0.36, y + 0.8, z - 0.3, z + 0.3, beam);
        for (const px of [yard, wall]) m.box(px - 0.4, px + 0.4, y + 0.3, y + 0.86, z - 0.38, z + 0.38, { ...RED, bevel: 0.1 });
        lamp(yard, y - 2.4, z + 0.5);
        // The slot in the wall the head swings into.
        const inner = Math.sign(x) * RAMP.x1;
        const low = y - HAMMER - 0.9;
        const high = Math.min(WALK, y - 2.3);
        if (high > low + 0.6) m.box(Math.min(inner, inner - Math.sign(x) * 0.04), Math.max(inner, inner - Math.sign(x) * 0.04), low, high, z - 1.1, z + 1.1, { ...DARK, colour: 0x4a3a44 });
        if (high > low + 0.6) for (const q of [-1, 1]) m.box(inner - 0.12, inner + 0.12, low, high, z + q * 1.25 - 0.17, z + q * 1.25 + 0.17, trim);
        break;
      }
      case 'stomper': {
        m.box(x - 2, x + 2, y + 0.005, y + 0.04, z - 2, z + 2, { ...RED, bevel: 0 });
        m.box(x - 1.72, x + 1.72, y + 0.01, y + 0.05, z - 1.72, z + 1.72, { ...IRON, colour: 0x5d5462, bevel: 0 });
        break;
      }
      case 'flame':
        for (const s of [-1, 1]) {
          // A dragon's head on each side of the door.
          const at = x + s * 4.1;
          m.box(at - 0.55, at + 0.55, y, y + 0.6, z - 0.55, z + 0.55, { ...stone, stuff: 'stone' });
          m.box(at - 0.42, at + 0.42, y + 0.6, y + 1.65, z - 0.42, z + 0.42, { ...IRON, bevel: 0.18 });
          m.lathe(at, z, [[0.3, y + 1.6], [0.2, y + 1.9], [0, y + 2.3]], GOLD, 10);
          m.box(Math.min(at, at - s * 0.75), Math.max(at, at - s * 0.75), y + 0.8, y + 0.98, z - 0.28, z + 0.28, { ...IRON, bevel: 0.05 });
          m.box(Math.min(at, at - s * 0.8), Math.max(at, at - s * 0.8), y + 1.25, y + 1.5, z - 0.3, z + 0.3, { ...IRON, bevel: 0.08 });
          for (const q of [-1, 1]) m.box(at - s * 0.35 - 0.1, at - s * 0.35 + 0.1, y + 1.48, y + 1.66, z + q * 0.2 - 0.08, z + q * 0.2 + 0.08, LAMP);
        }
        break;
      case 'lift': {
        const h = LIFT.half + 0.18;
        for (const [a, b] of [[-1, -1], [1, -1], [-1, 1]] as const) {
          m.box(x + a * h - 0.13, x + a * h + 0.13, FLOOR, ROOF + 3.2, z + b * h - 0.13, z + b * h + 0.13, beam);
          m.lathe(x + a * h, z + b * h, [[0.2, ROOF + 3.2], [0.22, ROOF + 3.4], [0, ROOF + 3.8]], GOLD, 10);
        }
        lamp(x + h, FLOOR + 3, z + h);
        m.box(x + h - 0.13, x + h + 0.13, FLOOR, FLOOR + 2.7, z + h - 0.13, z + h + 0.13, beam);
        break;
      }
    }
  };

  for (const t of plan.traps) {
    first.push(next);
    m.current = next++;
    fixtures(t);
    for (const part of TRAP_PARTS[t.kind]) {
      m.current = next++;
      draw[part]!();
      yield;
    }
  }
  return { mesher: m, first, count: next };
}

/** Everything that moves stays inside this ball round the middle of the castle. */
export const TRAP_REACH = OUT * 2;
