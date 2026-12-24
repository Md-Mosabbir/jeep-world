/**
 * Rounds off a shape: smooth shading over its curves, and every hard edge cut
 * and blended from one side to the other. It is Blender's "shade smooth" with
 * a bevel and weighted normals, done once as a thing is built. Big faces stay
 * flat; only the edges catch the light.
 */
export interface Soup {
  /** Triangles: nine numbers each, in world size. */
  pos: number[];
  /** A colour for each corner. */
  col: number[];
}
export interface Softened extends Soup {
  normal: number[];
  /** Which corner of the shape as it was each new one comes from. */
  from: number[];
}

type V = readonly [number, number, number];

/** Sides that meet at less than this many degrees turn into each other smoothly: a drum of seven sides or more is round. */
const SMOOTH = 52.5;
/** Width of a cut edge: this share of the shortest edge beside it, up to MOST metres, and none at all under LEAST. */
const SHARE = 0.17;
const MOST = 0.3;
const LEAST = 0.006;
/** How much lighter a cut edge is, as worn stone and wood are. */
const WORN = 0.1;

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const size = (a: V) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V): V => {
  const l = size(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** One corner of the shape as one smooth side sees it. */
interface Side {
  at: V;
  normal: V;
  colour: V;
  from: number;
}

export function soften({ pos, col }: Soup, { bevel = true, smooth = SMOOTH } = {}): Softened {
  const crease = Math.cos((smooth * Math.PI) / 180);
  const count = pos.length / 9;
  // Corners in the same place are one corner.
  const ids = new Map<string, number>();
  const points: V[] = [];
  const corner = new Int32Array(count * 3);
  for (let i = 0; i < count * 3; i++) {
    const p: V = [pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!];
    const key = `${Math.round(p[0] * 5000)},${Math.round(p[1] * 5000)},${Math.round(p[2] * 5000)}`;
    let id = ids.get(key);
    if (id === undefined) ids.set(key, (id = points.push(p) - 1));
    corner[i] = id;
  }
  // Each triangle's normal, as long as twice its area.
  const area: V[] = [];
  const flat: V[] = [];
  const real: boolean[] = [];
  for (let t = 0; t < count; t++) {
    const [a, b, c] = [points[corner[t * 3]!]!, points[corner[t * 3 + 1]!]!, points[corner[t * 3 + 2]!]!];
    const n = cross(sub(b, a), sub(c, a));
    area.push(n);
    flat.push(unit(n));
    real.push(size(n) > 1e-9 && corner[t * 3] !== corner[t * 3 + 1] && corner[t * 3 + 1] !== corner[t * 3 + 2] && corner[t * 3] !== corner[t * 3 + 2]);
  }
  // Who is on the other side of each edge. An edge with no one, or a crowd, stays as it is.
  const edges = new Map<string, number[]>();
  const edgeKey = (from: number, to: number) => `${from}>${to}`;
  for (let t = 0; t < count; t++)
    if (real[t])
      for (let k = 0; k < 3; k++) {
        const key = edgeKey(corner[t * 3 + k]!, corner[t * 3 + ((k + 1) % 3)]!);
        const list = edges.get(key);
        if (list) list.push(t * 3 + k);
        else edges.set(key, [t * 3 + k]);
      }
  /** The half edge on the other side of half edge h (which starts at corner h), or -1. */
  const across = (h: number): number => {
    const [from, to] = [corner[h]!, corner[next(h)]!];
    const back = edges.get(edgeKey(to, from));
    return back?.length === 1 && edges.get(edgeKey(from, to))!.length === 1 ? back[0]! : -1;
  };
  const other = new Int32Array(count * 3).fill(-1);
  const hard = new Uint8Array(count * 3);
  for (let h = 0; h < count * 3; h++) {
    if (!real[tri(h)]) continue;
    const o = (other[h] = across(h));
    if (o >= 0 && dot(flat[tri(h)]!, flat[tri(o)]!) < crease) hard[h] = 1;
  }
  // How wide each corner may be cut: never past the middle of what is around it.
  const width = new Float64Array(points.length).fill(bevel ? MOST : 0);
  for (let h = 0; bevel && h < count * 3; h++) {
    const t = tri(h);
    if (!real[t]) continue;
    const [a, b] = [corner[h]!, corner[next(h)]!];
    const long = size(sub(points[a]!, points[b]!));
    if (hard[h]) for (const p of [a, b]) width[p] = Math.min(width[p]!, long * SHARE);
    // The triangle must not fold over.
    const tall = size(area[t]!) / long;
    const top = corner[prev(h)]!;
    width[top] = Math.min(width[top]!, tall * 0.3);
  }
  for (let i = 0; i < width.length; i++) if (width[i]! < LEAST) width[i] = 0;

  const sides: (Side | null)[] = Array.from({ length: count * 3 }, () => null);
  /** Goes round a corner from triangle to triangle, over soft edges only, and settles how it looks from there. */
  const settle = (h: number): Side => {
    // Back to the first triangle of the fan, then along it.
    let first = h;
    for (let guard = 0; guard < 200; guard++) {
      // The edge that comes into this corner; past it lies the triangle before.
      const o = other[prev(first)]!;
      if (o < 0 || hard[prev(first)]) break;
      if (o === h) {
        first = h;
        break;
      }
      first = o;
    }
    const fan = [first];
    let closed = false;
    for (let guard = 0; guard < 200; guard++) {
      const last = fan[fan.length - 1]!;
      const o = other[last]!;
      if (o < 0 || hard[last]) break;
      const step = next(o);
      if (step === first) {
        closed = true;
        break;
      }
      fan.push(step);
    }
    const p = points[corner[h]!]!;
    const sum = [0, 0, 0];
    for (const f of fan) for (let i = 0; i < 3; i++) sum[i]! += area[tri(f)]![i]!;
    const normal = unit(sum as unknown as V);
    let at = p;
    const cut = width[corner[h]!]!;
    if (!closed && cut > 0) {
      // In from its two outer edges: by `cut` from a hard one, not at all from an open one.
      const [start, end] = [prev(first), fan[fan.length - 1]!];
      const [one, two] = [hard[start] ? cut : 0, hard[end] ? cut : 0];
      if (one || two) {
        const e1 = unit(sub(points[corner[start]!]!, p));
        const e2 = unit(sub(points[corner[next(end)]!]!, p));
        let turn = 0;
        for (const f of fan) {
          const u = unit(sub(points[corner[next(f)]!]!, p));
          const v = unit(sub(points[corner[prev(f)]!]!, p));
          turn += Math.acos(Math.max(-1, Math.min(1, dot(u, v))));
        }
        const s = Math.sin(turn);
        if (Math.abs(s) > 0.2) at = [0, 1, 2].map(i => p[i]! + (e1[i]! * two + e2[i]! * one) / s) as unknown as V;
        else if (turn > 2) {
          // A straight run: square to it, inside the side.
          const inward = unit(cross(normal, sub(e2, e1)));
          const way = dot(inward, sub(middle(tri(first)), p)) < 0 ? -1 : 1;
          const by = (Math.max(one, two) * way);
          at = [0, 1, 2].map(i => p[i]! + inward[i]! * by) as unknown as V;
        }
      }
    }
    for (const f of fan) sides[f] = { at, normal, colour: [col[f * 3]!, col[f * 3 + 1]!, col[f * 3 + 2]!], from: f };
    return sides[h]!;
  };
  const middle = (t: number): V => [0, 1, 2].map(i => (points[corner[t * 3]!]![i]! + points[corner[t * 3 + 1]!]![i]! + points[corner[t * 3 + 2]!]![i]!) / 3) as unknown as V;
  const side = (h: number): Side => sides[h] ?? settle(h);

  const out: Softened = { pos: [], col: [], normal: [], from: [] };
  const put = (list: readonly Side[], worn: boolean) => {
    const n = cross(sub(list[1]!.at, list[0]!.at), sub(list[2]!.at, list[0]!.at));
    if (size(n) < 1e-10) return;
    for (const s of list) {
      out.pos.push(...s.at);
      out.normal.push(...s.normal);
      out.from.push(s.from);
      const lift = worn ? WORN * Math.max(0.3, s.normal[1]) : 0;
      out.col.push(s.colour[0] + (1 - s.colour[0]) * lift, s.colour[1] + (0.89 - s.colour[1]) * lift, s.colour[2] + (0.76 - s.colour[2]) * lift);
    }
  };
  for (let t = 0; t < count; t++) if (real[t]) put([side(t * 3), side(t * 3 + 1), side(t * 3 + 2)], false);
  if (!bevel) return out;
  // The cut edges.
  for (let h = 0; h < count * 3; h++) {
    const o = other[h]!;
    if (!hard[h] || h > o) continue;
    if (!width[corner[h]!]! && !width[corner[next(h)]!]!) continue;
    const [a, b, c, d] = [side(h), side(next(h)), side(o), side(next(o))];
    // a-b runs along this side, c-d back along the other.
    put([b, a, d], true);
    put([b, d, c], true);
  }
  // Where three or more meet, the corner itself.
  const seen = new Uint8Array(points.length);
  for (let h = 0; h < count * 3; h++) {
    const p = corner[h]!;
    if (seen[p] || !hard[h] || !width[p]) continue;
    const round: Side[] = [];
    let at = h;
    let whole = false;
    for (let guard = 0; guard < 200; guard++) {
      if (hard[at]) round.push(side(at));
      const o = other[at]!;
      if (o < 0) break;
      at = next(o);
      if (at === h) {
        whole = true;
        break;
      }
    }
    seen[p] = 1;
    if (!whole || round.length < 3) continue;
    for (let i = 1; i + 1 < round.length; i++) {
      const list = [round[0]!, round[i]!, round[i + 1]!];
      const n = cross(sub(list[1]!.at, list[0]!.at), sub(list[2]!.at, list[0]!.at));
      const mean: V = [0, 1, 2].map(k => list[0]!.normal[k]! + list[1]!.normal[k]! + list[2]!.normal[k]!) as unknown as V;
      put(dot(n, mean) < 0 ? [list[0]!, list[2]!, list[1]!] : list, true);
    }
  }
  return out;
}

const tri = (h: number) => Math.floor(h / 3);
const next = (h: number) => (h % 3 === 2 ? h - 2 : h + 1);
const prev = (h: number) => (h % 3 === 0 ? h + 2 : h - 1);
