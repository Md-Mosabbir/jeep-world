/** Builds one low-poly mesh out of simple painted parts. */
import { BufferAttribute, BufferGeometry, Euler, Matrix4, Quaternion, Vector3 } from "three/webgpu";

type RGB = readonly [number, number, number];

interface PartOpts {
  /** Colour of faces pointing up (|normal.y| > 0.7), e.g. a lighter cut end or a mossy top. */
  top?: RGB;
  glow?: number;
  spin?: number;
  /** A number per part (e.g. which flower head), for a colour picked in the shader. 0 = keep its colour. */
  tag?: number;
  /** Shaded as a smooth curve, by the shape's own normals, not facet by facet. */
  round?: boolean;
}

/**
 * Collects triangles from three's primitives, each placed by a matrix and
 * painted one colour, into one non-indexed geometry: flat normals, or smooth for round parts.
 */
export class Builder {
  private pos: number[] = [];
  private col: number[] = [];
  private glow: number[] = [];
  private spin: number[] = [];
  private tag: number[] = [];
  private normal: number[] = [];
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly c = new Vector3();
  private readonly n = new Vector3();

  /** With `colour` null the shape's own colours are kept. */
  add(g: BufferGeometry, m: Matrix4, colour: RGB | null, o: PartOpts = {}): this {
    const geo = g.index ? g.toNonIndexed() : g;
    geo.applyMatrix4(m);
    const p = geo.getAttribute("position");
    const curve = o.round ? geo.getAttribute("normal") : null;
    const own = colour ? null : geo.getAttribute("color");
    for (let i = 0; i < p.count; i += 3) {
      this.a.fromBufferAttribute(p, i);
      this.b.fromBufferAttribute(p, i + 1);
      this.c.fromBufferAttribute(p, i + 2);
      this.n
        .subVectors(this.c, this.b)
        .cross(this.b.clone().sub(this.a).negate())
        .normalize();
      const rgb = o.top && Math.abs(this.n.y) > 0.7 ? o.top : colour;
      for (const [k, v] of [this.a, this.b, this.c].entries()) {
        this.pos.push(v.x, v.y, v.z);
        if (curve) this.normal.push(curve.getX(i + k), curve.getY(i + k), curve.getZ(i + k));
        else this.normal.push(this.n.x, this.n.y, this.n.z);
        if (rgb) this.col.push(rgb[0], rgb[1], rgb[2]);
        else this.col.push(own!.getX(i + k), own!.getY(i + k), own!.getZ(i + k));
        this.glow.push(o.glow ?? 0);
        this.spin.push(o.spin ?? 0);
        this.tag.push(o.tag ?? 0);
      }
    }
    if (geo !== g) geo.dispose();
    g.dispose();
    return this;
  }

  private shade(): void {
    const { pos, col } = this;
    let top = 0;
    for (let i = 1; i < pos.length; i += 3) top = Math.max(top, pos[i]!);
    const foot = Math.min(2.6, top * 0.4) || 1;
    for (let t = 0; t < pos.length; t += 9) {
      // Up component of the triangle's normal, times its size.
      const e = (k: number) => pos[t + k]! - pos[t + (k % 3)]!;
      const up = e(5) * e(6) - e(3) * e(8);
      const size = Math.hypot(e(4) * e(8) - e(5) * e(7), up, e(3) * e(7) - e(4) * e(6)) || 1;
      const under = up / size < -0.6 ? 0.78 : 1;
      for (let v = 0; v < 3; v++) {
        if (this.glow[t / 3 + v]) continue;
        const y = pos[t + v * 3 + 1]!;
        const low = Math.min(1, Math.max(0, y / foot));
        const high = top > 6 ? Math.min(1, Math.max(0, y / top)) : 1;
        const k = (0.66 + 0.34 * low * (2 - low)) * (0.92 + 0.12 * high) * under;
        col[t + v * 3]! *= k;
        col[t + v * 3 + 1]! *= k * (0.96 + 0.04 * low);
        col[t + v * 3 + 2]! *= Math.min(1.05, k * (1.12 - 0.12 * low));
      }
    }
  }

  get triangles(): number {
    return this.pos.length / 9;
  }

  /**
   * `shade`: darker and cooler at the foot, lighter towards the top, and dark
   * underneath, painted into the colours. It costs nothing to draw and ties a
   * building to the ground.
   */
  build(shade = false): BufferGeometry {
    if (shade) this.shade();
    const g = new BufferGeometry();
    g.setAttribute(
      "position",
      new BufferAttribute(new Float32Array(this.pos), 3),
    );
    g.setAttribute("color", new BufferAttribute(new Float32Array(this.col), 3));
    g.setAttribute("glow", new BufferAttribute(new Float32Array(this.glow), 1));
    g.setAttribute("spin", new BufferAttribute(new Float32Array(this.spin), 1));
    g.setAttribute("tag", new BufferAttribute(new Float32Array(this.tag), 1));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(this.normal), 3));
    g.computeBoundingSphere();
    return g;
  }
}

/**
 * A box with its edges cut off, `cut` metres wide. The cut edges on top are
 * lighter: they catch the sun the way worn stone does.
 */
export function bevelledBox(w: number, h: number, d: number, cut: number, colour: RGB, top: RGB = colour): BufferGeometry {
  const half = [w / 2, h / 2, d / 2] as const;
  const pos: number[] = [];
  const col: number[] = [];
  const worn = (c: RGB, k: number): RGB => [c[0] + (1 - c[0]) * k, c[1] + (0.89 - c[1]) * k, c[2] + (0.76 - c[2]) * k];
  const face = (points: [number, number, number][], out: readonly [number, number, number]) => {
    const [a, b, c] = points as [[number, number, number], [number, number, number], [number, number, number]];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
    const facing = (u[1] * v[2] - u[2] * v[1]) * out[0] + (u[2] * v[0] - u[0] * v[2]) * out[1] + (u[0] * v[1] - u[1] * v[0]) * out[2];
    const order = facing > 0 ? points : [...points].reverse();
    const flat = Math.abs(out[0]) + Math.abs(out[1]) + Math.abs(out[2]) === 1;
    const rgb = out[1] > 0 ? (flat ? top : worn(top, 0.22)) : flat ? colour : worn(colour, 0.08);
    for (let i = 1; i + 1 < order.length; i++) for (const p of [order[0]!, order[i]!, order[i + 1]!]) pos.push(...p), col.push(...rgb);
  };
  const near = (s: number, axis: 0 | 1 | 2) => s * (half[axis] - cut);
  for (const axis of [0, 1, 2] as const) {
    const [b, c] = [((axis + 1) % 3) as 0 | 1 | 2, ((axis + 2) % 3) as 0 | 1 | 2];
    const at3 = (on: number, x: number, y: number) => {
      const p: [number, number, number] = [0, 0, 0];
      p[axis] = on;
      p[b] = x;
      p[c] = y;
      return p;
    };
    const dir = (x: number, y: number, z: number) => at3(x, y, z) as readonly [number, number, number];
    for (const s of [-1, 1]) {
      face([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => at3(s * half[axis], near(x!, b), near(y!, c))), dir(s, 0, 0));
      // The four edges that run along this axis.
      for (const q of [-1, 1])
        face([at3(near(-1, axis), s * half[b], near(q, c)), at3(near(1, axis), s * half[b], near(q, c)), at3(near(1, axis), near(s, b), q * half[c]), at3(near(-1, axis), near(s, b), q * half[c])], dir(0, s, q));
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1])
    face([[x * half[0], near(y, 1), near(z, 2)], [near(x, 0), y * half[1], near(z, 2)], [near(x, 0), near(y, 1), z * half[2]]], [x, y, z]);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  return g;
}

const _q = new Quaternion();
const _e = new Euler();
/** A placement matrix: position, rotation (x, y, z in radians), scale. */
export function at(
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = sx,
  sz = sx,
): Matrix4 {
  return new Matrix4().compose(
    new Vector3(x, y, z),
    _q.setFromEuler(_e.set(rx, ry, rz)),
    new Vector3(sx, sy, sz),
  );
}
