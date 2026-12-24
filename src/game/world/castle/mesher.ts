/**
 * Draws the castle's shapes into one mesh. What keeps it from looking like
 * plain blocks: every edge is cut at a slant whose corners keep the normals of
 * their two faces, so it shades as if rounded and the material can find it and
 * lighten it; and every point knows what it is made of, where it is on that
 * surface in metres (for stones, tiles and planks) and how far it is above its
 * own foot (for the shade down there).
 */
import { BufferAttribute, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute, Sphere, Vector3 } from 'three/webgpu';
import type { V3 } from '../../physics/math';
import { linear } from '../../scene/palette';

/** What a surface is made of; the material draws each its own way. */
export const STUFF = { plain: 0, stone: 1, tiles: 2, wood: 3, glow: 4, cloth: 5, moat: 6, leaf: 7, paving: 8, fire: 9, lamp: 10 } as const;
export type Stuff = keyof typeof STUFF;

export interface Finish {
  colour: number;
  stuff?: Stuff;
  /** Width of the slanted edges (m). */
  bevel?: number;
  /** Colour and stuff of what faces up. */
  top?: { colour: number; stuff: Stuff };
  /** Height of its foot; the shade is worked out from there. */
  foot?: number;
  /** Which sides are left out because nobody sees them: x-, x+, y-, y+, z-, z+. */
  skip?: string;
  /** Turned about the upright through its middle, and tilted (radians). */
  yaw?: number;
  tilt?: number;
  /** Bends the block: where each of its points really goes. */
  warp?: (p: V3) => V3;
}

export type Ring = readonly [radius: number, y: number, finish?: Finish];

const SIDES = ['x-', 'x+', 'y-', 'y+', 'z-', 'z+'] as const;

/** Numbers for the graphics card, in a list that grows: far quicker than turning a plain array into one at the end. */
class Floats {
  a = new Float32Array(1 << 14);
  n = 0;
  room(more: number): void {
    if (this.n + more <= this.a.length) return;
    const next = new Float32Array(this.a.length * 2);
    next.set(this.a.subarray(0, this.n));
    this.a = next;
  }
}

/** Numbers a point takes: place, normal, colour, look, part. */
const STRIDE = 14;

export class Mesher {
  /** Everything about one point after the other. */
  private readonly points = new Floats();
  private idx = new Uint32Array(1 << 14);
  private count = 0;
  /** The frame shapes are drawn in: origin and turn about the upright. */
  private o: V3 = [0, 0, 0];
  private c = 1;
  private s = 0;
  private readonly colours = new Map<number, readonly [number, number, number]>();
  /** Which moving part the next shapes belong to. */
  current = 0;

  /** With `fine` false edges stay sharp and the small things are left out (seen from afar). */
  constructor(readonly fine: boolean, private readonly mirror: 1 | -1) {}

  get triangles(): number {
    return this.count / 3;
  }

  /** Draws in another frame: moved, and turned about the upright. */
  in(x: number, y: number, z: number, yaw: number, draw: () => void): void {
    const { o, c, s } = this;
    this.o = [o[0] + x * c + z * s, o[1] + y, o[2] + z * c - x * s];
    const [cy, sy] = [Math.cos(yaw), Math.sin(yaw)];
    [this.c, this.s] = [c * cy - s * sy, s * cy + c * sy];
    draw();
    [this.o, this.c, this.s] = [o, c, s];
  }

  private point(p: V3, n: V3, f: Finish, u: number, v: number, height: number): number {
    const { points, o, c, s, mirror } = this;
    points.room(STRIDE);
    const { a, n: at } = points;
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    let rgb = this.colours.get(f.colour);
    if (!rgb) this.colours.set(f.colour, (rgb = linear(f.colour)));
    a[at] = (o[0] + p[0] * c + p[2] * s) * mirror;
    a[at + 1] = o[1] + p[1];
    a[at + 2] = o[2] + p[2] * c - p[0] * s;
    a[at + 3] = ((n[0] * c + n[2] * s) / l) * mirror;
    a[at + 4] = n[1] / l;
    a[at + 5] = (n[2] * c - n[0] * s) / l;
    a[at + 6] = rgb[0];
    a[at + 7] = rgb[1];
    a[at + 8] = rgb[2];
    a[at + 9] = u;
    a[at + 10] = v;
    a[at + 11] = STUFF[f.stuff ?? 'plain'];
    a[at + 12] = height;
    a[at + 13] = this.current;
    points.n += STRIDE;
    return at / STRIDE;
  }

  /** A triangle that faces the way of its corners' normals. */
  private tri(a: number, b: number, c: number): void {
    const p = this.points.a;
    const [i, j, k] = [a * STRIDE, b * STRIDE, c * STRIDE];
    const [ex, ey, ez] = [p[j]! - p[i]!, p[j + 1]! - p[i + 1]!, p[j + 2]! - p[i + 2]!];
    const [gx, gy, gz] = [p[k]! - p[i]!, p[k + 1]! - p[i + 1]!, p[k + 2]! - p[i + 2]!];
    const side =
      (ey * gz - ez * gy) * (p[i + 3]! + p[j + 3]! + p[k + 3]!) +
      (ez * gx - ex * gz) * (p[i + 4]! + p[j + 4]! + p[k + 4]!) +
      (ex * gy - ey * gx) * (p[i + 5]! + p[j + 5]! + p[k + 5]!);
    if (this.count + 3 > this.idx.length) {
      const next = new Uint32Array(this.idx.length * 2);
      next.set(this.idx);
      this.idx = next;
    }
    this.idx[this.count++] = a;
    this.idx[this.count++] = side >= 0 ? b : c;
    this.idx[this.count++] = side >= 0 ? c : b;
  }

  private quad(a: number, b: number, c: number, d: number): void {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }

  /** A block from corner to corner. */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, f: Finish): void {
    const half: V3 = [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2];
    const mid: V3 = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    const bevel = this.fine ? Math.min(f.bevel ?? 0.12, half[0] * 0.7, half[1] * 0.7, half[2] * 0.7) : 0;
    const foot = f.foot ?? y0;
    const [cy, sy, ct, st] = [Math.cos(f.yaw ?? 0), Math.sin(f.yaw ?? 0), Math.cos(f.tilt ?? 0), Math.sin(f.tilt ?? 0)];
    // Tilted about its own x, then turned.
    const turn = ([x, y, z]: V3): V3 => {
      const [ty, tz] = [y * ct - z * st, y * st + z * ct];
      return [x * cy + tz * sy, ty, tz * cy - x * sy];
    };
    // A side that is left out keeps its full size, so nothing gapes there.
    const cut = [0, 1, 2].map(i => [f.skip?.includes(SIDES[i * 2]!) ? 0 : bevel, f.skip?.includes(SIDES[i * 2 + 1]!) ? 0 : bevel] as const);
    // Three points at each corner, one for each face that meets there.
    const at: number[][] = [];
    // Where the top is made of something else, its slanted edges stay what the sides are.
    const lip: number[] = [];
    for (let k = 0; k < 8; k++) {
      const sign = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1] as const;
      at.push(
        [0, 1, 2].map(axis => {
          const q = [0, 1, 2].map(i => sign[i]! * (half[i]! - (i === axis ? 0 : cut[i]![sign[i]! > 0 ? 1 : 0]!))) as V3;
          const n: V3 = [0, 0, 0];
          n[axis] = sign[axis]!;
          const r = turn(q);
          const p: V3 = [mid[0] + r[0], mid[1] + r[1], mid[2] + r[2]];
          const u = axis === 0 ? p[2] : p[0];
          const v = axis === 1 ? p[2] : p[1];
          // What faces up lies in the open, unless it is the foot itself.
          const [to, way] = f.warp ? [f.warp(p), bent(f.warp, p, axis, sign[axis]!)] : [p, turn(n)];
          if (axis !== 1 || sign[1] < 0) return this.point(to, way, f, u, v, p[1] - foot);
          if (!f.top) return this.point(to, way, f, u, v, 9);
          if (bevel > 0) lip[k] = this.point(to, way, f, u, p[1], 9);
          return this.point(to, way, { ...f, ...f.top }, u, v, 9);
        }),
      );
    }
    for (let axis = 0; axis < 3; axis++) {
      const [b, c] = [1 << ((axis + 1) % 3), 1 << ((axis + 2) % 3)];
      for (const s of [0, 1 << axis])
        if (!f.skip?.includes(SIDES[axis * 2 + (s ? 1 : 0)]!)) this.quad(at[s]![axis]!, at[s | b]![axis]!, at[s | b | c]![axis]!, at[s | c]![axis]!);
    }
    if (bevel === 0) return;
    lip.forEach((p, k) => (at[k]![1] = p));
    for (let axis = 0; axis < 3; axis++) {
      const [i, j] = [(axis + 1) % 3, (axis + 2) % 3];
      const long = 1 << axis;
      for (const s of [0, 1 << i, 1 << j, (1 << i) | (1 << j)]) {
        if (f.skip?.includes(SIDES[i * 2 + (s & (1 << i) ? 1 : 0)]!) || f.skip?.includes(SIDES[j * 2 + (s & (1 << j) ? 1 : 0)]!)) continue;
        this.quad(at[s]![i]!, at[s]![j]!, at[s | long]![j]!, at[s | long]![i]!);
      }
    }
    at.forEach((k, i) => {
      if (![0, 1, 2].some(axis => f.skip?.includes(SIDES[axis * 2 + (i & (1 << axis) ? 1 : 0)]!))) this.tri(k[0]!, k[1]!, k[2]!);
    });
  }

  /** A face between any four corners, given in order round it, with the way it faces: one for all, or one for each corner to look round. */
  face(p: readonly [V3, V3, V3, V3], ways: V3 | readonly [V3, V3, V3, V3], f: Finish, uv?: (p: V3) => [number, number], height?: (p: V3) => number): void {
    const each = (Array.isArray(ways[0]) ? ways : [ways, ways, ways, ways]) as readonly [V3, V3, V3, V3];
    const n = each[0];
    const side = Math.abs(n[0]) > Math.abs(n[2]);
    const flat = (q: V3): [number, number] => (n[1] > 0.6 ? [q[0], q[2]] : [side ? q[2] : q[0], q[1]]);
    const [a, b, c, d] = p.map((q, i) => this.point(q, each[i]!, f, ...(uv ?? flat)(q), height ? height(q) : n[1] > 0.6 ? 9 : q[1] - (f.foot ?? 0))) as [number, number, number, number];
    this.quad(a, b, c, d);
  }

  /**
   * A round tower, roof or bowl: rings from the bottom up. Gentle bends are
   * smooth, sharp ones get a slanted edge like the blocks have.
   */
  lathe(x: number, z: number, outline: readonly Ring[], finish: Finish, sides = 20, wobble?: (i: number, y: number) => number): void {
    const n = this.fine ? sides : Math.max(8, Math.round(sides / 2));
    const { rings, slants } = this.fine && finish.stuff !== 'tiles' ? eased(outline, finish.bevel ?? 0.12) : { rings: outline, slants: new Set<number>() };
    const foot = finish.foot ?? rings[0]![1];
    const widest = Math.max(...rings.map(r => r[0]));
    const slope = (k: number): [number, number] => {
      const [a, b] = [rings[k]!, rings[k + 1]!];
      const [dr, dy] = [b[0] - a[0], b[1] - a[1]];
      const l = Math.hypot(dr, dy) || 1;
      return [dy / l, -dr / l];
    };
    // How far along the outline each ring is, for tiles that follow a roof's slope.
    const along = [0];
    for (let k = 1; k < rings.length; k++) along.push(along[k - 1]! + Math.hypot(rings[k]![0] - rings[k - 1]![0], rings[k]![1] - rings[k - 1]![1]));
    for (let k = 0; k + 1 < rings.length; k++) {
      const f = rings[k]![2] ?? finish;
      const own = slope(k);
      const meet = (o: number): [number, number] => {
        if (o < 0 || o + 1 >= rings.length) return own;
        // Beside a slanted edge a side keeps its own way; the edge goes from one to the other.
        if (slants.has(k)) return slope(o);
        if (slants.has(o)) return own;
        const next = slope(o);
        return own[0] * next[0] + own[1] * next[1] > 0.55 ? [own[0] + next[0], own[1] + next[1]] : own;
      };
      const ends = [meet(k - 1), meet(k + 1)] as const;
      const rows = [0, 1].map(e => {
        const [r, y] = rings[k + e]!;
        const [out, up] = ends[e]!;
        return Array.from({ length: n + 1 }, (_, i) => {
          const a = (i / n) * Math.PI * 2;
          const w = r + (wobble ? wobble(i % n, y) : 0);
          const v = f.stuff === 'tiles' ? along[k + e]! : y;
          const level = Math.abs(own[1]) > 0.9 && f.stuff !== 'tiles';
          const p: V3 = [x + Math.sin(a) * w, y, z + Math.cos(a) * w];
          return this.point(p, [Math.sin(a) * out, up, Math.cos(a) * out], f, level ? p[0] : (i / n) * Math.PI * 2 * widest, level ? p[2] : v, up > 0.7 && f.stuff !== 'tiles' ? 9 : y - foot);
        });
      });
      for (let i = 0; i < n; i++) {
        if (rings[k]![0] > 0) this.tri(rows[0]![i]!, rows[0]![i + 1]!, rows[1]![i + 1]!);
        if (rings[k + 1]![0] > 0) this.tri(rows[0]![i]!, rows[1]![i + 1]!, rows[1]![i]!);
      }
    }
  }

  /** A round disc facing up, to close a tower or lay a floor. */
  disc(x: number, y: number, z: number, r: number, f: Finish): void {
    this.lathe(x, z, [[r, y], [0, y + 0.001]], f, 20);
  }

  /** Cloth hanging from its top edge, along local x, facing +z. It waves from the top down. */
  cloth(x0: number, x1: number, top: number, bottom: number, z: number, f: Finish, band?: number, tail = 0.5): void {
    const [nx, ny] = this.fine ? [4, 8] : [1, 1];
    for (const face of [1, -1])
      for (let j = 0; j < ny; j++) {
        const c = band !== undefined && (j === 1 || j === ny - 2) ? { ...f, colour: band } : f;
        const row = [j, j + 1].map(r =>
          Array.from({ length: nx + 1 }, (_, i) => {
            const across = i / nx;
            const y = top + ((bottom + (r === ny ? tail * Math.abs(across - 0.5) * 2 : 0)) - top) * (r / ny);
            return this.point([x0 + (x1 - x0) * across, y, z + face * 0.015], [0, 0, face], c, across, r / ny, top - y);
          }),
        );
        for (let i = 0; i < nx; i++) this.quad(row[0]![i]!, row[0]![i + 1]!, row[1]![i + 1]!, row[1]![i]!);
      }
  }

  /** One leaf of ivy; the material cuts it round. Its normal leans out from the wall and up, so a patch shades as one soft lump. */
  leaf(p: V3, n: V3, size: number, turn: number, f: Finish): void {
    const side: V3 = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [n[2], 0, -n[0]];
    const up: V3 = [0, 1, 0];
    const [c, s] = [Math.cos(turn) * size, Math.sin(turn) * size];
    const corner = (a: number, b: number): V3 => {
      const [h, v] = [a * c - b * s, a * s + b * c];
      return [p[0] + side[0] * h + up[0] * v + n[0] * b * size * 0.5, p[1] + v + n[1] * b * size * 0.5, p[2] + side[2] * h + n[2] * b * size * 0.5];
    };
    const shade: V3 = [n[0] + side[0] * c * 0.5, n[1] + 0.45 + s * 0.4, n[2] + side[2] * c * 0.5];
    const ids = ([[-0.62, -1], [0.62, -1], [0.62, 1], [-0.62, 1]] as const).map(([a, b]) => this.point(corner(a, b), shade, f, a, b, 9));
    // Seen from outside whichever way it was turned.
    this.quad(ids[0]!, ids[1]!, ids[2]!, ids[3]!);
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    const all = new InterleavedBuffer(this.points.a.slice(0, this.points.n), STRIDE);
    for (const [name, size, at] of [['position', 3, 0], ['normal', 3, 3], ['color', 3, 6], ['look', 4, 9], ['part', 1, 13]] as const)
      g.setAttribute(name, new InterleavedBufferAttribute(all, size, at) as unknown as BufferAttribute);
    g.setIndex(new BufferAttribute(this.idx.slice(0, this.count), 1));
    // Near enough, and quicker than looking at every point.
    g.boundingSphere = new Sphere(new Vector3(0, 0, 2), 90);
    return g;
  }
}

/** Which way a side of a bent block faces: at right angles to how its two other directions run there. */
function bent(warp: (p: V3) => V3, p: V3, axis: number, sign: number): V3 {
  const along = (i: number): V3 => {
    const e = 0.01;
    const [a, b] = [[...p] as V3, [...p] as V3];
    a[i]! -= e;
    b[i]! += e;
    const [wa, wb] = [warp(a), warp(b)];
    return [wb[0] - wa[0], wb[1] - wa[1], wb[2] - wa[2]];
  };
  const [u, v] = [along((axis + 1) % 3), along((axis + 2) % 3)];
  return [(u[1] * v[2] - u[2] * v[1]) * sign, (u[2] * v[0] - u[0] * v[2]) * sign, (u[0] * v[1] - u[1] * v[0]) * sign];
}

/** An outline with its sharp corners cut at a slant, and which of its pieces are those slants. */
function eased(outline: readonly Ring[], bevel: number): { rings: readonly Ring[]; slants: Set<number> } {
  const rings: Ring[] = [];
  const slants = new Set<number>();
  outline.forEach((b, k) => {
    const [a, c] = [outline[k - 1], outline[k + 1]];
    if (!a || !c || b[0] <= 0) return void rings.push(b);
    const [la, lc] = [Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1])];
    const straight = ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / (la * lc || 1);
    const w = Math.min(bevel, la * 0.35, lc * 0.35);
    if (straight > 0.55 || w < 0.01) return void rings.push(b);
    const { 2: before } = a;
    rings.push([b[0] + ((a[0] - b[0]) / la) * w, b[1] + ((a[1] - b[1]) / la) * w, b[2] ?? before]);
    slants.add(rings.length - 1);
    rings.push([b[0] + ((c[0] - b[0]) / lc) * w, b[1] + ((c[1] - b[1]) / lc) * w, b[2]]);
  });
  return { rings, slants };
}
