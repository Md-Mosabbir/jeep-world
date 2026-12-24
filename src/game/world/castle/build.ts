/**
 * The look of a castle: its body from layout.ts, and everything that makes it
 * worth looking at. Done in small steps so a whole castle can be drawn over
 * many frames; `fine` false gives the plain one that stands in for it far away,
 * with the same outline.
 */
import type { V3 } from '../../physics/math';
import { BLOCKS, BANK, FLOOR, OUT, RAMP, ROOF, SLOPES, TOWERS, WALK, bankPath, slopeCorners, towersOf, type Drum } from './layout';
import { Mesher, type Finish, type Ring } from './mesher';
import type { CastlePlan } from './plan';

const F = FLOOR;
const TAU = Math.PI * 2;
/** Ways a wall can face. */
const SOUTH = 0;
const EAST = Math.PI / 2;
const NORTH = Math.PI;
const WEST = -Math.PI / 2;

export function buildCastle(plan: CastlePlan, fine: boolean): Mesher {
  const steps = castleSteps(plan, fine);
  let s = steps.next();
  while (!s.done) s = steps.next();
  return s.value;
}

export function* castleSteps(plan: CastlePlan, fine: boolean): Generator<void, Mesher> {
  const m = new Mesher(fine, plan.mirror);
  const c = plan.colours;
  // Told to the material by way of the part number: snow, and whether the moat is lava.
  m.current = 0.1 + c.snow * 0.8 + (c.hot ? 2 : 0);
  let k = 1000;
  const r = () => plan.rand(k++);
  const between = (a: number, b: number) => a + (b - a) * r();
  const pick = <T>(from: readonly T[]) => from[Math.floor(r() * from.length)]!;
  const shade = (colour: number, by: number) => {
    const part = (s: number) => Math.min(255, Math.max(0, Math.round(((colour >> s) & 255) * by)));
    return (part(16) << 16) | (part(8) << 8) | part(0);
  };

  const stone: Finish = { colour: c.stone, stuff: 'stone', top: { colour: c.paving, stuff: 'paving' } };
  const base: Finish = { colour: c.base, stuff: 'stone', top: { colour: c.paving, stuff: 'paving' } };
  const trim: Finish = { colour: c.trim, stuff: 'plain' };
  const wood: Finish = { colour: c.wood, stuff: 'wood', bevel: 0.06 };
  const darkWood: Finish = { ...wood, colour: shade(c.wood, 0.68) };
  const iron: Finish = { colour: 0x4b4450, bevel: 0.04 };
  const gold: Finish = { colour: 0xffc53d, bevel: 0.05 };
  const lit: Finish = { colour: c.window, stuff: 'glow' };
  const dark: Finish = { colour: 0x2c2238, bevel: 0 };
  const looks = { stone, base, trim: { ...stone, colour: c.trim }, wood };

  // ---- small things, each drawn at the origin of a wall that faces +z

  /** One stone of an arch or ring from angle a to b (0 is -x, a quarter turn is up). */
  const wedge = (a: number, b: number, half: number, rise: number, spring: number, thick: number, out: number, f: Finish) => {
    const long = half + thick / 2;
    m.box(a * long, b * long, 0, thick, -0.1, out, {
      ...f, foot: -9, bevel: Math.min(0.08, thick * 0.22), skip: 'z-',
      warp: ([x, y, z]) => [-Math.cos(x / long) * (half + y), spring + Math.sin(x / long) * (rise + y), z],
    });
  };
  /** A round arch of cut stones, `half` wide inside, standing out by `deep`. */
  const arch = (half: number, spring: number, thick: number, deep: number, f: Finish, n = 9, rise = half) => {
    if (!fine) n = 5;
    const gap = fine ? 0.012 : 0;
    for (let i = 0; i < n; i++)
      wedge((i / n + gap) * Math.PI, ((i + 1) / n - gap) * Math.PI, half, rise, spring, thick, deep + (i === (n - 1) / 2 ? 0.16 : (i % 2) * 0.05), { ...f, colour: shade(f.colour, 0.94 + 0.1 * r()) });
  };
  /** The glowing or dark pane of an arched opening. */
  const pane = (half: number, h: number, z: number, f: Finish) => {
    const n = fine ? 8 : 3;
    m.face([[-half, 0, z], [half, 0, z], [half, h, z], [-half, h, z]], [0, 0, 1], f);
    for (let i = 0; i < n; i++) {
      const [a, b] = [(i / n) * Math.PI, ((i + 1) / n) * Math.PI];
      m.face([[0, h, z], [-Math.cos(a) * half, h + Math.sin(a) * half, z], [-Math.cos(b) * half, h + Math.sin(b) * half, z], [0, h, z]], [0, 0, 1], f);
    }
  };
  /** A window with frame, sill and bars. `h` up to where the arch starts. */
  const window = (half: number, h: number, on = true) => {
    pane(half, h, 0.03, on ? lit : dark);
    if (!fine) return;
    const j: Finish = { ...trim, foot: -9, bevel: 0.05, skip: 'z-' };
    for (const s of [-1, 1])
      for (let i = 0; i < 3; i++) {
        const w = i % 2 ? 0.3 : 0.2;
        const [x0, x1] = s < 0 ? [-half - w, -half] : [half, half + w];
        m.box(x0, x1, (i / 3) * h, ((i + 1) / 3) * h, -0.05, 0.2, { ...j, colour: shade(c.trim, 0.93 + 0.1 * r()) });
      }
    arch(half, h, 0.26, 0.2, trim, 5);
    m.box(-half - 0.4, half + 0.4, -0.24, 0, -0.05, 0.38, { ...j, bevel: 0.08 });
    m.box(-0.045, 0.045, 0, h + half * 0.95, 0.02, 0.1, { ...darkWood, skip: 'z-' });
    m.box(-half, half, h * 0.5 - 0.045, h * 0.5 + 0.045, 0.02, 0.1, { ...darkWood, skip: 'z-' });
  };
  const slit = (h = 1.5) => {
    m.face([[-0.13, 0, 0.03], [0.13, 0, 0.03], [0.13, h, 0.03], [-0.13, h, 0.03]], [0, 0, 1], dark);
    if (!fine) return;
    const j: Finish = { ...trim, foot: -9, bevel: 0.05, skip: 'z-' };
    for (const s of [-1, 1]) m.box(s < 0 ? -0.42 : 0.13, s < 0 ? -0.13 : 0.42, -0.1, h + 0.1, -0.05, 0.14, j);
    m.box(-0.5, 0.5, h + 0.02, h + 0.34, -0.05, 0.2, j);
    m.box(-0.5, 0.5, -0.34, -0.06, -0.05, 0.2, j);
  };
  /** Stones that stand out from a wall here and there, some lighter, some darker. */
  const studs = (x0: number, x1: number, y0: number, y1: number, count: number, foot = y0) => {
    if (!fine) return;
    for (let i = 0; i < count; i++) {
      const [w, h] = [between(0.6, 1.5), pick([0.5, 0.5, 0.62])];
      const [x, y] = [between(x0 + w / 2, x1 - w / 2), y0 + Math.floor(r() * ((y1 - y0) / 0.62)) * 0.62];
      m.box(x - w / 2, x + w / 2, y + 0.05, y + h, -0.1, between(0.05, 0.14), { ...stone, stuff: 'plain', top: { colour: c.trim, stuff: 'plain' }, colour: shade(c.stone, pick([0.84, 0.93, 1.06, 1.14])), bevel: 0.055, foot, skip: 'z-' });
    }
  };
  /** Long and short stones up a corner; the corner is at x = 0, z = 0 and the wall lies to -x and -z. */
  const corner = (y0: number, y1: number, foot = y0) => {
    if (!fine) return;
    const n = Math.round((y1 - y0) / 0.72);
    const h = (y1 - y0) / n;
    for (let i = 0; i < n; i++) {
      const [a, b] = i % 2 ? [1.25, 0.7] : [0.7, 1.25];
      m.box(-a, 0.09, y0 + i * h + 0.03, y0 + (i + 1) * h - 0.03, -b, 0.09, { ...trim, colour: shade(c.trim, 0.9 + 0.12 * r()), bevel: 0.08, foot, skip: 'x-z-' });
    }
  };
  /** Ivy that starts at a point of the wall and spreads down (or up from the ground) in a ragged patch. */
  const ivy = (x: number, y: number, w: number, h: number, count: number, up = false) => {
    if (!fine) return;
    for (let i = 0; i < count; i++) {
      const t = r() ** 0.8;
      const wide = w * (1 - 0.75 * t) * (0.7 + 0.3 * Math.sin(t * 9 + x));
      m.leaf([x + (r() - 0.5) * wide + Math.sin(t * 5 + y) * 0.35, up ? y + t * h : y - t * h, 0.1 + 0.16 * r()], [0, 0, 1], between(0.2, 0.34), r() * TAU, { colour: shade(c.leaf, pick([0.72, 0.88, 1, 1.18])), stuff: 'leaf' });
    }
  };
  const banner = (x0: number, x1: number, top: number, bottom: number, z = 0.35, colour = c.cloth) => {
    m.cloth(x0, x1, top, bottom, z, { colour, stuff: 'cloth' }, c.cloth2, 0.7);
    if (fine) m.box(x0 - 0.2, x1 + 0.2, top - 0.08, top + 0.08, z - 0.12, z + 0.1, { ...darkWood, foot: -9 });
  };
  const torch = () => {
    if (!fine) return;
    m.box(-0.07, 0.07, -0.5, 0.25, 0.2, 0.34, { ...darkWood, foot: -9, tilt: 0.25 });
    m.lathe(0, 0.36, [[0.1, 0.12], [0.2, 0.34], [0.2, 0.4]], { ...iron, foot: -9 }, 8);
    m.lathe(0, 0.36, [[0.13, 0.36], [0.2, 0.55], [0.12, 0.85], [0, 1.25]], { colour: 0xffa034, stuff: 'fire', foot: 0.36 }, 8);
  };

  /**
   * The edge of a wall top along local x, from -long/2 to long/2, wall below at
   * z < 0: brackets, a ledge, a low wall and battlements, some worn away.
   */
  const battlements = (long: number, y: number, worn = 0.06, foot = y - 7) => {
    const cap = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, f: Finish) => m.box(x0, x1, y0, y1, z0, z1, f);
    const light: Finish = { ...trim, bevel: 0.09, foot: -9 };
    if (fine) {
      const n = Math.max(1, Math.round(long / 1.2));
      // Brackets are in the shade of the ledge they carry.
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n - 0.5) * long;
        cap(x - 0.2, x + 0.2, y - 1.2, y - 0.42, -0.1, 0.26, { ...trim, colour: shade(c.trim, 0.82), bevel: 0.07, foot: y - 2.6, skip: 'z-y+' });
        cap(x - 0.2, x + 0.2, y - 0.86, y - 0.42, 0.2, 0.52, { ...trim, colour: shade(c.trim, 0.86), bevel: 0.07, foot: y - 2.4, skip: 'z-y+' });
      }
      cap(-long / 2, long / 2, y - 0.44, y - 0.06, -0.2, 0.66, light);
    }
    cap(-long / 2, long / 2, y - 0.08, y + 0.72, -0.66, 0.5, { ...stone, skip: 'y-x-x+', foot: Math.min(foot, y - 3), top: { colour: c.trim, stuff: 'plain' } });
    const n = Math.max(1, Math.round(long / 2.3));
    const step = long / n;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5 - n / 2) * step;
      const w = step * 0.3;
      if (r() < worn) {
        cap(x - w * 0.7, x + w * 0.5, y + 0.7, y + 0.7 + between(0.2, 0.6), -0.5, 0.4, { ...stone, foot: -9, bevel: 0.14, yaw: between(-0.2, 0.2) });
        continue;
      }
      const lean = between(-0.025, 0.025);
      cap(x - w, x + w, y + 0.7, y + 1.62, -0.62, 0.46, { ...stone, colour: shade(c.stone, 0.95 + 0.1 * r()), foot: -9, bevel: 0.16, skip: 'y-', yaw: lean });
      cap(x - w - 0.1, x + w + 0.1, y + 1.58, y + 1.86, -0.74, 0.58, { ...light, bevel: 0.13, yaw: lean, colour: shade(c.trim, 0.95 + 0.08 * r()) });
    }
  };
  const kerb = (long: number, y: number) => {
    const n = fine ? Math.max(1, Math.round(long / 1.6)) : 1;
    for (let i = 0; i < n; i++) {
      const [a, b] = [(i / n - 0.5) * long, ((i + 1) / n - 0.5) * long];
      m.box(a + 0.02, b - 0.02, y - 0.1, y + 0.48 + 0.06 * r(), -0.42, 0.06, { ...trim, colour: shade(c.trim, 0.88 + 0.14 * r()), foot: -9, bevel: 0.13, skip: 'y-' });
    }
  };

  // ---- towers

  /** Bottom to top: a sloping foot, ledges, a crown that leans out, battlements. */
  const tower = (d: Drum, foot: number, look: { crown?: number; ledges?: number; worn?: number }) => {
    const { x, z, r: R, y0, y1 } = d;
    const crown = look.crown ?? 1.16;
    const top = y1 - 1.5;
    const rings: Ring[] = [[R * 1.2, y0], [R * 1.18, foot + 0.4], [R * 1.05, foot + 2.4], [R * 1.02, foot + 2.5]];
    const ledge: Finish = { ...trim, foot: -9 };
    const n = look.ledges ?? Math.max(1, Math.round((top - foot) / 6));
    for (let i = 1; i <= n; i++) {
      const y = foot + 2.5 + ((top - foot - 2.5) * i) / (n + 1);
      const at = R * (1.02 - (0.06 * i) / (n + 1));
      rings.push([at, y, ledge], [at + 0.16, y + 0.1, ledge], [at + 0.16, y + 0.36, ledge], [at - 0.01, y + 0.5]);
    }
    rings.push([R * 0.96, top - 1.1], [R * crown, top + 0.05, ledge], [R * crown + 0.12, top + 0.15, ledge], [R * crown + 0.12, top + 0.45, ledge], [R * crown, top + 0.55], [R * crown, y1 + 0.3, ledge], [R * crown - 0.6, y1 + 0.3], [R * crown - 0.6, y1 - 0.2]);
    m.lathe(x, z, rings, { ...stone, foot }, 26, fine ? (i, y) => 0.05 * Math.sin(i * 7.3 + y * 5.1 + x) : undefined);
    m.disc(x, y1 - 0.2, z, R * crown - 0.5, { ...stone, colour: c.paving, stuff: 'paving' });
    if (fine) {
      const brackets = Math.round((TAU * R) / 1.05);
      for (let i = 0; i < brackets; i++)
        m.in(x, 0, z, (i / brackets) * TAU, () => m.box(-0.19, 0.19, top - 1, top + 0.05, R * 0.9, R * crown + 0.02, { ...trim, colour: shade(c.trim, 0.82), bevel: 0.07, skip: 'z-y+', foot: top - 2.4 }));
    }
    const teeth = Math.max(6, Math.round((TAU * R * crown) / 2.2));
    for (let i = 0; i < teeth; i++) {
      if (r() < (look.worn ?? 0)) continue;
      const w = ((TAU * R * crown) / teeth) * 0.29;
      m.in(x, 0, z, ((i + 0.5) / teeth) * TAU, () => {
        const [a, b] = [R * crown - 0.72, R * crown + 0.08];
        m.box(-w, w, y1 + 0.26, y1 + 1.15, a, b, { ...stone, colour: shade(c.stone, 0.95 + 0.1 * r()), foot: -9, bevel: 0.16, skip: 'y-' });
        m.box(-w - 0.09, w + 0.09, y1 + 1.1, y1 + 1.36, a - 0.1, b + 0.1, { ...trim, foot: -9, bevel: 0.13 });
      });
    }
  };
  /** A pointed roof whose foot sweeps out, in rows of tiles, each lying over the one below. */
  const roof = (x: number, z: number, y: number, R: number, high: number, sides = 26) => {
    const rows = fine ? 11 : 4;
    const tiles: Finish = { colour: c.roof, stuff: 'tiles', foot: -99 };
    const at = (t: number) => R * ((1 - t) ** 1.25 * 0.86 + 0.14 * (1 - t) ** 5);
    m.lathe(x, z, [[R * 0.7, y + 0.35], [at(0) + 0.1, y - 0.06]], { colour: shade(c.wood, 0.6), foot: y - 0.6 }, sides);
    const rings: Ring[] = [];
    for (let i = 0; i < rows; i++) {
      const own = { ...tiles, colour: shade(c.roof, 0.92 + 0.16 * r()) };
      const lip = fine ? 0.11 : 0;
      rings.push([at(i / rows) + lip, y + (i / rows) * high - lip * 0.6, own], [at((i + 1) / rows) + 0.015, y + ((i + 1) / rows) * high, own]);
    }
    m.lathe(x, z, rings, tiles, sides);
    m.lathe(x, z, [[0.26, y + high - 0.75], [0.2, y + high - 0.1], [0.07, y + high + 0.1], [0.05, y + high + 0.7], [0.24, y + high + 0.92], [0.24, y + high + 1.06], [0.05, y + high + 1.25], [0, y + high + 2.3]], { ...gold, foot: -99 }, 8);
  };
  /** A flag on a pole, blowing along local +x. */
  const flag = (x: number, y: number, z: number, high: number, yaw: number, colour: number) =>
    m.in(x, y, z, yaw, () => {
      m.lathe(0, 0, [[0.09, 0], [0.06, high], [0.14, high + 0.05], [0, high + 0.25]], { ...darkWood, foot: -9 }, 6);
      m.cloth(0.06, 2.6, high - 0.1, high - 1.5, 0, { colour, stuff: 'cloth' }, undefined, 0);
    });
  const around = (d: Drum, angle: number, y: number, draw: () => void, share = 1) => m.in(d.x + Math.sin(angle) * d.r * share, y, d.z + Math.cos(angle) * d.r * share, angle, draw);

  // ---- the body

  for (const [i, { b, look, foot, paved, unseen }] of BLOCKS.entries()) {
    if (unseen) continue;
    const f = looks[look];
    m.box(...b, { ...f, colour: shade(f.colour, 0.97 + 0.06 * plan.rand(i)), bevel: paved ? 0.03 : 0.13, foot: foot ?? b[2], top: paved || look === 'base' ? { colour: c.paving, stuff: 'paving' } : { colour: c.stone, stuff: 'stone' } });
  }
  yield;
  for (const s of SLOPES) {
    const q = slopeCorners(s);
    const f = { ...looks[s.look], foot: s.from[1] - 0.2 };
    const way = Math.sign(s.to[0] - s.from[0]);
    const [low, high] = [Math.min(s.from[0], s.to[0]), Math.max(s.from[0], s.to[0])];
    const slant = (at: number, y: number) => {
      const top = s.from[1] + ((at - s.from[0]) / (s.to[0] - s.from[0])) * (s.to[1] - s.from[1]);
      return top - (s.to[1] - y) * ((top - s.down) / (s.to[1] - s.down));
    };
    // A block whose top is pulled down along its length.
    m.box(...(s.axis === 'x' ? [low, high, s.down, s.to[1], ...s.across] as const : [...s.across, s.down, s.to[1], low, high] as const), {
      ...f, bevel: 0.16, skip: s.axis === 'x' ? 'x-x+y-' : 'z-z+y-', warp: ([x, y, z]) => [x, slant(s.axis === 'x' ? x : z, y), z],
      top: s.look === 'wood' ? { colour: c.cloth2, stuff: 'wood' } : { colour: c.paving, stuff: 'paving' },
    });
    m.face([q[4]!, q[5]!, q[7]!, q[6]!], s.axis === 'x' ? [way, 0, 0] : [0, 0, way], f);
  }
  // The moat, and the bank that holds it.
  const path = bankPath(fine ? 8 : 4);
  const earth: Finish[] = [{ ...base, foot: -0.5 }, { colour: c.paving, stuff: 'paving' }, { colour: shade(c.leaf, 0.95), stuff: 'plain', foot: -3 }];
  // Its ridges are rounded over: each corner of the bank faces between its two sides.
  const facing = (o: (typeof path)[number], j: number): V3 => {
    const n = [j - 1, j].filter(k => k >= 0 && k < 3).reduce(([x, y], k) => {
      const [rise, run] = [BANK[k + 1]![1] - BANK[k]![1], BANK[k + 1]![0] - BANK[k]![0]];
      const l = Math.hypot(rise, run);
      return [x - rise / l, y + run / l] as const;
    }, [0, 0] as readonly [number, number]);
    return [o.nx * n[0], n[1], o.nz * n[0]];
  };
  path.forEach((a, i) => {
    const b = path[(i + 1) % path.length]!;
    const at = (o: typeof a, d: number, y: number): V3 => [o.x + o.nx * d, y, o.z + o.nz * d];
    for (let j = 0; j < 3; j++) {
      const [[d0, y0], [d1, y1]] = [BANK[j]!, BANK[j + 1]!];
      m.face([at(a, d0, y0), at(b, d0, y0), at(b, d1, y1), at(a, d1, y1)], [facing(a, j), facing(b, j), facing(b, j + 1), facing(a, j + 1)], earth[j]!, p => [Math.atan2(p[0], p[2]) * 40, Math.hypot(p[0], p[2])], () => (j === 1 ? 9 : 3));
    }
    // Seen from beyond the built ground, it stands on a hill of its own rather than on air.
    if (!fine) m.face([at(a, 10, -1), at(b, 10, -1), at(b, 44, -48), at(a, 44, -48)], [[a.nx, 0.72, a.nz], [b.nx, 0.72, b.nz], [b.nx, 0.72, b.nz], [a.nx, 0.72, a.nz]], earth[2]!, undefined, () => 3);
    m.face([[0, 0.55, 0], at(a, 2.7, 0.55), at(b, 2.7, 0.55), [0, 0.55, 0]], [0, 1, 0], { colour: c.moat, stuff: 'moat' });
  });
  yield;

  // ---- towers and roofs

  const t = towersOf(plan);
  tower(t.bigCorner, 0, {});
  roof(t.bigCorner.x, t.bigCorner.z, t.bigCorner.y1 + 0.5, t.bigCorner.r * 1.0, 8.5);
  yield;
  tower(t.slim, 0, { crown: 1.22 });
  yield;
  roof(t.slim.x, t.slim.z, t.slim.y1 + 0.5, t.slim.r * 1.08, 7.5);
  yield;
  tower(t.ruin, 0, { worn: 0.45, ledges: 1 });
  yield;
  tower(t.bastion, 0, { worn: 0.1, ledges: 0, crown: 1.1 });
  yield;
  for (const d of [t.gateLeft, t.gateRight]) {
    tower(d, 0, { ledges: 2 });
    roof(d.x, d.z, d.y1 + 0.5, d.r * 1.1, 6.6);
    yield;
  }
  yield;
  tower(t.keep, ROOF, { crown: 1.2 });
  yield;
  roof(t.keep.x, t.keep.z, t.keep.y1 + 0.5, t.keep.r * 1.08, 9.5);
  yield;
  for (const d of [t.outerLeft, t.outerRight]) tower(d, 0, { ledges: 0, crown: 1.25 });
  flag(t.keep.x, t.keep.y1 + 11.6, t.keep.z, 3.6, 0.5, c.cloth);
  flag(t.bigCorner.x, t.bigCorner.y1 + 10.6, t.bigCorner.z, 2.8, 0.4, c.cloth2);
  flag(t.ruin.x, t.ruin.y1, t.ruin.z, 5.5, 0.6, c.cloth);
  flag(t.bastion.x, t.bastion.y1, t.bastion.z, 3, 0.5, c.cloth2);
  // Windows wind up the towers with the stairs inside.
  for (const [d, from, turn] of [[t.bigCorner, F + 3, -0.6], [t.slim, F + 3, 3.3], [t.keep, ROOF + 2.2, 0.35], [t.gateLeft, F + 2.4, -0.15], [t.gateRight, F + 2.4, 0.15], [t.ruin, F + 3, 0.7]] as const) {
    const n = Math.floor((d.y1 - 3.6 - from) / 2.7);
    for (let i = 0; i <= n; i++) {
      const y = from + i * 2.7;
      around(d, turn + i * 0.75 * (d === t.gateLeft || d === t.gateRight ? 0 : 1), y, () => (d === t.ruin || (i === 0 && d !== t.keep) ? slit(1.3) : window(0.42, 0.95)), 1.0);
      if (d === t.keep || d === t.bigCorner) around(d, turn + 2.2 + i * 0.75, y + 0.6, () => window(0.38, 0.85, r() < 0.8), 1.0);
    }
    yield;
  }
  yield;

  // ---- wall tops: [middle x, middle z, way out, length, height, worn]

  const tops: readonly (readonly [number, number, number, number, number, number])[] = [
    [-OUT, 0.2, WEST, 46, WALK, 0.05],
    [OUT, -10.7, EAST, 24.4, WALK, 0.08],
    [OUT, 15.8, EAST, 14.2, WALK, 0.35],
    [-18, OUT, SOUTH, 12.4, WALK, 0.05],
    [18, OUT, SOUTH, 12.4, WALK, 0.25],
    [-19, -OUT, NORTH, 10, WALK, 0],
    [17, -OUT, NORTH, 13, WALK, 0.05],
    ...[0, 1, 2, 3].map(i => [-11.75 + i * 4.5, -OUT, NORTH, 4.5, WALK + ((i + 0.5) / 4) * (ROOF - WALK) + 0.4, 0] as const),
    [7, -OUT, NORTH, 6, ROOF, 0],
    [0, 28.7, SOUTH, 14, WALK + 3.6, 0],
    [0, -2, SOUTH, 16.4, ROOF, 0],
    [-9, -14.7, WEST, 10.6, ROOF, 0],
    [9, -16.2, EAST, 7.4, ROOF, 0.3],
    [9, -4, EAST, 3.6, ROOF, 0.3],
  ];
  for (const [x, z, yaw, long, y, worn] of tops) {
    m.in(x, 0, z, yaw, () => battlements(long, y, worn, F));
    yield;
  }
  yield;
  if (fine) {
    m.in(-9 + 6.5, 0, -20, NORTH, () => kerb(13, ROOF));
    m.in(-IN(), 0, 4.5, EAST, () => kerb(31, WALK));
    m.in(IN(), 0, -4.8, WEST, () => kerb(12.4, WALK));
    m.in(IN(), 0, 14.2, WEST, () => kerb(11.4, WALK));
    m.in(0, 0, IN(), NORTH, () => kerb(40, WALK));
    m.in(-11.75, 0, -9.4, SOUTH, () => kerb(5.5, WALK));
    m.in(14.5, 0, -15.5, WEST, () => kerb(9, WALK));
    m.in(12.5, 0, -20, SOUTH, () => kerb(4, WALK));
    m.in(0, 0, 26.1, NORTH, () => kerb(16, WALK + 3.6));
  }
  yield;

  // ---- outer walls: stones, corners, windows, banners, buttresses, ivy

  const wall = (x: number, z: number, yaw: number, long: number, draw: () => void) =>
    m.in(x, 0, z, yaw, () => {
      studs(-long / 2, long / 2, F + 0.3, WALK - 1.3, Math.round(long * 0.95), F);
      // A ledge where the wall meets its foundation.
      m.box(-long / 2, long / 2, F - 0.12, F + 0.24, -0.1, 0.72, { ...trim, foot: -9, bevel: 0.12 });
      draw();
    });
  const buttress = (x: number) => {
    m.box(x - 0.9, x + 0.9, -1, F + 2.6, -0.1, 1.35, { ...stone, foot: 0, bevel: 0.16 });
    m.box(x - 1.02, x + 1.02, F + 2.5, F + 2.85, -0.1, 1.5, { ...trim, foot: -9, bevel: 0.13 });
    m.box(x - 0.7, x + 0.7, F + 2.8, WALK - 1.5, -0.1, 0.85, { ...stone, foot: F - 2, bevel: 0.14 });
    if (fine) m.box(x - 0.82, x + 0.82, WALK - 1.55, WALK - 1.2, -0.1, 0.98, { ...trim, foot: -9, bevel: 0.12 });
  };
  wall(-OUT, 0, WEST, 44, () => {
    for (const x of [-14, -5, 5, 14]) buttress(x);
    for (const x of [-9.5, 0, 9.5]) m.in(x, F + 3.4, 0, 0, () => slit());
    ivy(-9, WALK - 0.6, 7, 6.5, 260);
    ivy(10, F, 6, 5, 170, true);
    banner(-1.1, 1.1, WALK - 1.7, F + 0.4, 0.4, c.cloth2);
  });
  yield;
  wall(OUT, -10, EAST, 23, () => {
    for (const x of [-6, 4]) buttress(x);
    m.in(-1, F + 3.4, 0, 0, () => slit());
    ivy(8, WALK - 0.6, 5, 7, 200);
  });
  yield;
  wall(0, -OUT, NORTH, 44, () => {
    for (const x of [-15, -7, 3, 11]) buttress(x);
    for (const x of [-11, -2, 7]) m.in(x, F + 3.4, 0, 0, () => window(0.5, 1.2));
    ivy(6.8, ROOF - 3, 7, 9, 260);
    ivy(-13, F, 5, 6, 160, true);
  });
  yield;
  wall(-18.5, OUT, SOUTH, 13, () => {
    m.in(-0.5, F + 3.2, 0, 0, () => window(0.5, 1.2));
    banner(2.6, 4.6, WALK - 1.4, F + 0.7);
    ivy(-4, WALK - 0.4, 5, 6.5, 200);
  });
  yield;
  wall(18.5, OUT, SOUTH, 13, () => {
    m.in(0.5, F + 3.2, 0, 0, () => window(0.5, 1.2));
    banner(-4.6, -2.6, WALK - 1.4, F + 0.7);
    ivy(4, F, 6, 6, 220, true);
  });
  yield;

  // ---- the gatehouse

  m.in(0, 0, 28.7, SOUTH, () => {
    // Three arches, one in the other, round the way in.
    for (const [i, [half, deep]] of ([[4, 0.12], [4.5, 0.32], [5.05, 0.14]] as const).entries())
      arch(half, F + 2.4, 0.55, deep, { ...trim, colour: shade(i === 1 ? c.trim : c.stone, 1.03) }, 13, half * 0.85);
    // Stones that fill the square top of the way in to the arch.
    for (const s of [-1, 1]) {
      const n = fine ? 7 : 3;
      for (let i = 0; i < n; i++) {
        const [a, b] = [(i / n) * (Math.PI / 2), ((i + 1) / n) * (Math.PI / 2)];
        const p = (q: number): V3 => [s * Math.cos(q) * 4.05, F + 2.4 + Math.sin(q) * 3.45, 0.02];
        for (const z of [0.02, -8.72]) m.face([p(a), p(b), [p(b)[0], F + 5.9, z], [p(a)[0], F + 5.9, z]].map(v => [v[0], v[1], z]) as [V3, V3, V3, V3], [0, 0, z > 0 ? 1 : -1], { ...stone, foot: F });
        m.face([p(a), p(b), [...p(b).slice(0, 2), -8.72] as V3, [...p(a).slice(0, 2), -8.72] as V3], [a, b, b, a].map((q): V3 => [-s * Math.cos(q), -Math.sin(q), 0]) as [V3, V3, V3, V3], { ...stone, colour: c.base, foot: F });
      }
      for (let i = 0; i < 4 && fine; i++) m.box(s * 4.35 - (i % 2 ? 0.5 : 0.35), s * 4.35 + (i % 2 ? 0.5 : 0.35), F + i * 0.6 + 0.02, F + (i + 1) * 0.6 - 0.02, -0.1, 0.34, { ...trim, colour: shade(c.trim, 0.9 + 0.12 * r()), foot: F - 1 });
      m.in(s * 5.55, F + 2.7, 0.1, 0, torch);
    }
    // The castle's arms over the gate, and a row of windows.
    m.in(0, WALK + 0.55, 0, 0, () => {
      shield(1.25, 0.2);
      for (const x of [-4.6, -2.7, 2.7, 4.6]) m.in(x, 0.1, 0, 0, () => window(0.42, 1.1));
    });
    m.box(-6.4, 6.4, WALK - 0.5, WALK - 0.12, -0.1, 0.4, { ...trim, foot: -9, bevel: 0.12 });
    ivy(-5.4, WALK + 3, 2.6, 4.5, 110);
  });
  /** A swelling shield with a rounded gold rim. */
  function shield(size: number, z: number) {
    const side: [number, number][] = [[0, 1.62], [0.45, 1.66], [0.86, 1.78], [0.9, 1.3], [0.84, 0.8], [0.64, 0.33], [0.34, -0.02], [0, -0.26]];
    const rim = [...side, ...side.slice(1, -1).reverse().map(([x, y]) => [-x, y] as [number, number])];
    // Rings from the wall outwards and in to the middle: how large, how far out, and which way they face (outwards, forwards).
    const rows = [[1.16, 0, 1, 0], [1.16, 0.08, 1, 0.6], [1.06, 0.2, 0, 1], [0.95, 0.12, -0.5, 1], [0.95, 0.12, 0.6, 1], [0.5, 0.26, 0.3, 1], [0, 0.3, 0, 1]] as const;
    const at = ([x, y]: [number, number], [k, out]: (typeof rows)[number]): V3 => [x * size * k, ((y - 0.8) * k + 0.8) * size * 0.9, z + out];
    const way = ([x, y]: [number, number], [, , o, f]: (typeof rows)[number]): V3 => {
      const l = Math.hypot(x, y - 0.8);
      return [(x / l) * o, ((y - 0.8) / l) * o, f];
    };
    rim.forEach((a, i) => {
      const b = rim[(i + 1) % rim.length]!;
      const quarter = ((a[0] + b[0]) * (a[1] + b[1] - 1.6)) > 0;
      rows.slice(0, -1).forEach((r0, k) => {
        if (k === 3) return;
        const r1 = rows[k + 1]!;
        m.face([at(a, r0), at(b, r0), at(b, r1), at(a, r1)], [way(a, r0), way(b, r0), way(b, r1), way(a, r1)], k < 3 ? { ...gold, foot: -9 } : { colour: quarter ? c.cloth : shade(c.cloth, 0.72), foot: -9 });
      });
    });
  }
  yield;

  // ---- the keep

  m.in(0, 0, -2, SOUTH, () => {
    studs(-8.8, 8.8, F + 0.3, ROOF - 1.3, 26, F);
    for (const [half, deep] of [[3.6, 0.14], [4.05, 0.32]] as const) arch(half, F + 2.1, 0.5, deep, { ...trim, colour: shade(half < 4 ? c.stone : c.trim, 1.04) }, 11, half * 0.82);
    for (const s of [-1, 1]) {
      for (let i = 0; i < (fine ? 5 : 2); i++) {
        const n = fine ? 5 : 2;
        const p = (q: number): V3 => [s * Math.cos(q) * 3.65, F + 2.1 + Math.sin(q) * 3.05, 0.02];
        const [a, b] = [p((i / n) * (Math.PI / 2)), p(((i + 1) / n) * (Math.PI / 2))];
        m.face([a, b, [b[0], F + 5.3, 0.02], [a[0], F + 5.3, 0.02]], [0, 0, 1], { ...stone, foot: F });
      }
      // Corner posts with little hanging turrets above.
      m.box(s * 8.6 - 0.95, s * 8.6 + 0.95, F, ROOF - 4.6, -1.2, 0.75, { ...stone, foot: F, bevel: 0.18 });
      m.in(s * 5.9, 0, 0, 0, () => banner(-1, 1, ROOF - 5.4, F + 1.4, 0.45));
      m.in(s * 4.7, F + 2.6, 0.05, 0, torch);
      turret(s * 9.1, -0.1);
    }
    // A big round window over the door.
    m.in(0, F + 8.3, 0, 0, () => {
      const n = fine ? 12 : 8;
      for (let i = 0; i < n; i++) {
        const [a, b] = [(i / n) * TAU, ((i + 1) / n) * TAU];
        const p = (q: number, d: number, z: number): V3 => [Math.sin(q) * d, Math.cos(q) * d, z];
        m.face([[0, 0, 0.05], p(a, 1.45, 0.05), p(b, 1.45, 0.05), [0, 0, 0.05]], [0, 0, 1], { ...lit, colour: i % 2 ? c.window : shade(c.cloth, 1.25) });
        wedge(a + 0.02, b - 0.02, 1.42, 1.42, 0, 0.53, 0.32, { ...trim, colour: shade(c.trim, i % 2 ? 1.02 : 0.93) });
        if (fine) m.box(-0.05, 0.05, 0.1, 1.45, 0, 0.14, { ...trim, foot: -9, bevel: 0.04, skip: 'z-y+', warp: ([x, y, z]) => [x * Math.cos(a) + y * Math.sin(a), y * Math.cos(a) - x * Math.sin(a), z] });
      }
    });
  });
  function turret(x: number, z: number) {
    const y = ROOF - 4.6;
    m.lathe(x, z, [[0.25, y - 1.6, { ...trim, foot: y - 3 }], [1.25, y + 0.3, { ...trim, foot: -9 }], [1.45, y + 0.4, { ...trim, foot: -9 }], [1.45, y + 0.7], [1.32, y + 0.8], [1.3, ROOF + 1.9, { ...trim, foot: -9 }], [1.5, ROOF + 2, { ...trim, foot: -9 }], [1.5, ROOF + 2.3]], { ...stone, foot: y }, 14);
    roof(x, z, ROOF + 2.3, 1.75, 3.9, 14);
    for (const a of [-0.6, 0.6]) m.in(x + Math.sin(a) * 1.32, ROOF - 1.2, z + Math.cos(a) * 1.32, a, () => window(0.26, 0.7));
  }
  yield;
  m.in(9, 0, -11, EAST, () => {
    studs(-8.8, 6, F + 0.3, ROOF - 1.3, 22, F);
    for (const x of [-6, -2, 2]) {
      m.in(x, F + 3, 0, 0, () => window(0.7, 2.6));
      if (fine) m.box(x + 1.55, x + 2.45, F, F + 6.6, -0.1, 0.55, { ...stone, foot: F });
    }
    ivy(-5, ROOF - 1, 5, 7, 200);
  });
  yield;
  m.in(-9, 0, -11, WEST, () => studs(-8.8, 8.8, WALK + 0.3, ROOF - 1.4, 10, F));
  // Corners of the walls and the keep: x, z, which way they point, from and to.
  for (const [x, z, yaw, y0, y1] of [
    [-9, -20, NORTH, WALK, ROOF - 1.4], [9, -11, 0, F, F], [-14.5, -9.4, 0, F, WALK], [10, -20, 0, F, WALK - 0.1], [10, -OUT, EAST, WALK, ROOF - 1.4],
    [OUT, 1.5, 0, F, WALK - 1.3], [IN(), 1.5, WEST, F, WALK - 0.4], [IN(), 8.5, NORTH, F, WALK - 0.4], [OUT, 8.5, EAST, F, WALK - 1.3], [-RAMP.x0, RAMP.from - 24, 0, F, WALK - 0.2], [RAMP.x0, -11, WEST, F, WALK - 0.2],
  ] as const) if (y1 > y0) m.in(x, 0, z, yaw, () => corner(y0, y1, F));
  yield;

  // ---- the broken wall, and stones that fell from it

  for (const [z, s] of [[1.5, 1], [8.5, -1]] as const)
    for (let i = 0; i < (fine ? 9 : 3); i++) {
      const y = F + 2.4 + i * 0.52;
      const out = Math.max(0.15, 1.5 - i * 0.17 + between(-0.35, 0.35));
      for (const x of [21.2, 23.1, 24.9]) m.box(x - 0.95, x + 0.95, y, y + 0.5, s > 0 ? z - 0.2 : z - out * r() - 0.2, s > 0 ? z + out * r() + 0.2 : z + 0.2, { ...stone, stuff: 'plain', colour: shade(c.stone, 0.85 + 0.25 * r()), foot: F, bevel: 0.09 });
    }
  if (fine)
    for (let i = 0; i < 46; i++) {
      const [x, z] = i < 14 ? [between(20.5, 25.6), pick([between(1.8, 2.6), between(7.4, 8.2)])] : [between(27, 34), pick([between(-1.6, 1.9), between(8.1, 11.5)])];
      const s = between(0.35, 0.95);
      const y = i < 14 ? F + 2.4 : Math.max(0.2, (1 - (x - 26) / 7) * 2.2);
      m.box(x - s * 0.7, x + s * 0.7, y - s * 0.4, y + s * 0.4, z - s * 0.5, z + s * 0.5, { ...stone, stuff: 'plain', colour: shade(c.stone, pick([0.82, 0.95, 1.1])), top: { colour: c.trim, stuff: 'plain' }, foot: y - 1.4, yaw: r() * 3, tilt: between(-0.3, 0.3), bevel: s * 0.2 });
    }
  // The ruined tower: what is left of a floor inside, open to the sky.
  if (fine)
    for (let i = 0; i < 5; i++) around(t.ruin, i * 1.3, 0, () => m.box(-0.18, 0.18, t.ruin.y1 + 0.3, t.ruin.y1 + between(1, 2.6), -0.9, -0.5, { ...darkWood, foot: -9, tilt: between(-0.4, 0.2) }), 0.95);
  yield;

  // ---- in the yard

  for (const s of [-1, 1])
    m.in(s * 9, F, 20, NORTH, () => {
      // An open shed against the wall.
      for (const x of [-3.5, 0, 3.5]) m.box(x - 0.14, x + 0.14, 0, 2.6, 2.4, 2.7, darkWood);
      m.box(-3.7, 3.7, 2.5, 2.75, 2.35, 2.75, darkWood);
      const n = fine ? 5 : 1;
      for (let i = 0; i < n; i++) {
        const [a, b] = [i / n, (i + 1) / n];
        const at = (q: number, x: number, up: number): V3 => [x, 4.3 - 1.6 * q + up, 3.3 * q];
        m.face([at(a, -4, 0), at(a, 4, 0), at(b, 4, 0.1), at(b, -4, 0.1)], [0, 1, 0.5], { colour: shade(c.roof, 0.9 + 0.16 * r()), stuff: 'tiles', foot: -9 }, p => [p[0], p[2]], () => 9);
        m.face([at(b, -4, 0.1), at(b, 4, 0.1), at(b, 4, 0), at(b, -4, 0)], [0, 0, 1], { colour: shade(c.roof, 0.6), foot: -9 });
      }
      if (!fine) return;
      if (s > 0) {
        for (const x of [-2.6, -1.5, 1.2]) barrel(x, 1.3);
        for (const [x, y, z] of [[2.4, 0, 1], [2.9, 0, 2], [2.5, 0.95, 1.4]] as const) crate(x, y, z);
      } else {
        for (let i = 0; i < 6; i++) m.box(-3 + (i % 3) * 1.25, -1.9 + (i % 3) * 1.25, i < 3 ? 0 : 0.8, i < 3 ? 0.78 : 1.55, 0.6, 1.7, { colour: shade(0xe6bd55, 0.92 + 0.15 * r()), stuff: 'wood', bevel: 0.16 });
        barrel(2.6, 1.4);
      }
    });
  function barrel(x: number, z: number, y = 0) {
    const hoop: Finish = { ...iron, foot: -9 };
    m.lathe(x, z, [[0.34, y], [0.42, y + 0.25, hoop], [0.44, y + 0.36], [0.46, y + 0.55], [0.44, y + 0.74, hoop], [0.42, y + 0.85], [0.34, y + 1.1], [0.3, y + 1.1], [0, y + 1.04]], { ...wood, foot: y }, 12);
  }
  function crate(x: number, y: number, z: number) {
    m.box(x - 0.42, x + 0.42, y, y + 0.84, z - 0.42, z + 0.42, { ...wood, yaw: r(), colour: shade(c.wood, 1.2) });
  }
  // A well with a little roof.
  m.lathe(10.6, 5, [[1.25, F], [1.2, F + 0.9, trim], [1.32, F + 0.95, trim], [1.32, F + 1.15, trim], [0.9, F + 1.15], [0.88, F + 0.5]], stone, 14);
  m.disc(10.6, F + 0.6, 5, 0.9, { colour: c.moat, stuff: 'moat' });
  if (fine) {
    for (const s of [-1, 1]) m.box(10.6 + s * 1.05 - 0.1, 10.6 + s * 1.05 + 0.1, F + 1, F + 3.2, 4.9, 5.1, darkWood);
    m.box(9.4, 11.8, F + 2.5, F + 2.68, 4.9, 5.1, wood);
    roof(10.6, 5, F + 3.1, 1.75, 1.5, 12);
  }
  // A tree by the west ramp.
  m.lathe(-10.5, 7, [[0.75, F], [0.42, F + 0.7], [0.34, F + 2.6], [0.24, F + 4.4]], { ...darkWood, foot: F - 1 }, 9);
  if (c.snow === 0 || !fine)
    for (const [x, y, z, R] of [[-10.5, 5.4, 7, 2], [-11.7, 4.5, 7.9, 1.4], [-9.3, 4.6, 6.1, 1.5]] as const)
      for (let i = 0; i < (fine ? 170 : 40); i++) {
        const [a, up] = [r() * TAU, r() * 2 - 1];
        const flat = Math.sqrt(1 - up * up);
        const n: V3 = [Math.sin(a) * flat, up, Math.cos(a) * flat];
        const d = R * (0.8 + 0.25 * r());
        m.leaf([x + n[0] * d, F + y + n[1] * d * 0.85, z + n[2] * d], n, fine ? between(0.3, 0.46) : 1, r() * TAU, { colour: shade(c.leaf, 0.8 + 0.45 * r()), stuff: 'leaf' });
      }
  yield;

  // ---- inside the keep, the hidden way and the treasure

  if (fine) {
    m.face([[-1.8, F + 0.03, -2.2], [1.8, F + 0.03, -2.2], [1.8, F + 0.03, -18], [-1.8, F + 0.03, -18]], [0, 1, 0], { colour: c.cloth }, undefined, () => 9);
    for (const s of [-1, 1]) m.face([[s * 1.8, F + 0.035, -2.2], [s * 1.55, F + 0.035, -2.2], [s * 1.55, F + 0.035, -18], [s * 1.8, F + 0.035, -18]], [0, 1, 0], { colour: c.cloth2 }, undefined, () => 9);
    m.in(0, F, -19.9, SOUTH, () => {
      m.box(-1.8, 1.8, 0, 0.35, 0, 2.2, { ...trim, foot: -1 });
      m.box(-0.95, 0.95, 0.35, 1.2, 0.3, 1.4, { ...gold, bevel: 0.1 });
      m.box(-0.95, 0.95, 1.2, 3.4, 0.1, 0.5, { ...gold, bevel: 0.14 });
      m.box(-0.7, 0.7, 1.35, 3, 0.48, 0.56, { colour: c.cloth });
      // Two hangings, the same to look at. One hides the way on.
      for (const x of [-4.5, 4.5]) {
        banner(x - 2.7, x + 2.7, 5.1, 0.05, 0.12);
        m.in(x, 0, 0, 0, () => m.in(-3.1, 2.6, 0, 0, torch));
      }
      for (const x of [-4.5, 0, 4.5]) m.in(x, 5.9, 0, 0, () => window(0.6, 1));
    });
    for (const s of [-1, 1])
      for (const z of [-5.2, -14.6]) {
        m.lathe(s * 6.9, z, [[0.75, F], [0.7, F + 0.5, trim], [0.5, F + 0.65], [0.45, F + 6.6, trim], [0.85, F + 7.4, trim], [0.85, F + 8.5]], { ...stone, foot: F }, 12);
        m.in(s * 6.4, F + 3, z, s > 0 ? WEST : EAST, torch);
      }
    for (const z of [-6, -14])
      m.in(0, F + 6.2, z, 0, () => {
        m.lathe(0, 0, [[1.3, 0, iron], [1.4, 0.1, iron], [1.3, 0.2, iron], [1.2, 0.1, iron], [1.3, 0]], iron, 14);
        for (let i = 0; i < 8; i++) m.in(Math.sin((i / 8) * TAU) * 1.3, 0.15, Math.cos((i / 8) * TAU) * 1.3, 0, () => m.lathe(0, 0, [[0.09, 0], [0.09, 0.3, lit], [0.13, 0.42, lit], [0, 0.75, lit]], { ...trim, foot: -9 }, 6));
        m.box(-0.04, 0.04, 0, 2.3, -0.04, 0.04, iron);
      });
    yield;
    // Torches down the hidden way, and at its end the hoard.
    for (const x of [4.5, 9.5, 14]) m.in(x, F + 2.3, -25, SOUTH, torch);
    for (const [x, z, yaw] of [[24.9, -16, WEST], [20, -24.9, SOUTH], [24.9, -22, WEST]] as const) m.in(x, F + 2.6, z, yaw, torch);
    m.lathe(22.7, -22.6, [[2, F], [1.75, F + 0.35], [1.2, F + 0.9], [0.55, F + 1.35], [0, F + 1.5]], { ...gold, foot: F - 1.2 }, 18, (i, y) => 0.22 * Math.sin(i * 2.4 + y * 9));
    for (let i = 0; i < 40; i++) {
      const [a, d] = [r() * TAU, between(1.6, 2.7)];
      m.box(22.4 + Math.sin(a) * d - 0.13, 22.4 + Math.sin(a) * d + 0.13, F, F + 0.07, -22.3 + Math.cos(a) * d - 0.13, -22.3 + Math.cos(a) * d + 0.13, { ...gold, foot: F - 9, yaw: r() * 3, bevel: 0.03, skip: 'y-' });
    }
    for (const [x, z, yaw] of [[23.6, -18.9, WEST], [18.6, -24, SOUTH]] as const)
      m.in(x, F, z, yaw, () => {
        m.box(-0.75, 0.75, 0, 0.75, -0.5, 0.5, { ...wood, colour: shade(c.wood, 1.15) });
        for (const s of [-0.62, 0, 0.62]) m.box(s - 0.07, s + 0.07, -0.01, 0.78, -0.53, 0.53, gold);
        m.box(-0.62, 0.62, 0.6, 0.92, -0.36, 0.38, { ...gold, bevel: 0.14 });
        m.box(-0.78, 0.78, 0.8, 1.5, -0.75, -0.55, { ...wood, tilt: -0.35 });
      });
    for (const [x, z, h, colour] of [[24.2, -24.3, 1.7, 0x6fe3ff], [23.9, -13.4, 1.4, 0xff7ad9], [16.4, -24.2, 1.2, 0x8dffb0]] as const)
      m.lathe(x, z, [[0.24, F], [0.34, F + h * 0.35], [0.36, F + h * 0.6], [0.24, F + h * 0.85], [0, F + h]], { colour, stuff: 'glow' }, 12);
    yield;
    // Ivy hangs over the other way out.
    m.in(14.5, F, -15.7, WEST, () => {
      m.cloth(-2.35, 2.35, 4.25, 0.3, 0.05, { colour: shade(c.leaf, 0.62), stuff: 'cloth' }, undefined, 0.9);
      for (let i = 0; i < 300; i++) {
        const y = 4.5 * (1 - r() ** 1.3);
        m.leaf([between(-2.7, 2.7), y, 0.2 + 0.2 * r()], [0, 0, 1], between(0.24, 0.4), r() * TAU, { colour: shade(c.leaf, pick([0.75, 0.9, 1.05, 1.2])), stuff: 'leaf' });
      }
    });
  }
  yield;

  // ---- the way up to the bridge

  for (const s of [-1, 1]) {
    if (fine)
      for (let i = 0; i < 7; i++) {
        const z = 42.4 + i * 1.75;
        const y = F - ((z - 41) / 14) * 3.36;
        m.box(s * 4.75 - 0.32, s * 4.75 + 0.32, y - 0.6, y + 0.55, z - 0.32, z + 0.32, { ...trim, colour: shade(c.trim, 0.86 + 0.16 * r()), bevel: 0.16, foot: y - 1, skip: 'y-' });
      }
    const d = s < 0 ? TOWERS.outerLeft : TOWERS.outerRight;
    // Fires on the two outer towers show the way from afar.
    m.lathe(d.x, d.z, [[0.5, F + 4], [1.1, F + 4.9], [1.15, F + 5.1], [0.9, F + 5.1]], { ...iron, foot: F }, 10);
    m.lathe(d.x, d.z, [[0.75, F + 4.9], [1.02, F + 5.3], [1.05, F + 5.8], [0.85, F + 6.4], [0.6, F + 7], [0.34, F + 7.6], [0, F + 8.3]], { colour: 0xffa034, stuff: 'fire', foot: F + 4.9 }, 14);
    m.in(d.x, F, d.z + d.r * 1.02, SOUTH, () => banner(-0.7, 0.7, 2.6, -0.6, 0.3, c.cloth2));
  }
  return m;
}

const IN = () => RAMP.x1;
