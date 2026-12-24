/** Builds one low-poly mesh out of simple painted parts. */
import { soften, type Soup } from "./soften";
import { BufferAttribute, BufferGeometry, Euler, Matrix4, Quaternion, Vector3 } from "three/webgpu";

type RGB = readonly [number, number, number];

interface PartOpts {
  /** Colour of faces pointing up (|normal.y| > 0.7), e.g. a lighter cut end or a mossy top. */
  top?: RGB;
  glow?: number;
  spin?: number;
  /** A number per part (e.g. which flower head), for a colour picked in the shader. 0 = keep its colour. */
  tag?: number;
}

/**
 * Collects triangles from three's primitives, each placed by a matrix and
 * painted one colour, into one non-indexed geometry, with its curves smooth and its
 * edges rounded (see soften.ts).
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
    const own = colour ? null : geo.getAttribute("color");
    const soup: Soup = { pos: [], col: [] };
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
        soup.pos.push(v.x, v.y, v.z);
        if (rgb) soup.col.push(rgb[0], rgb[1], rgb[2]);
        else soup.col.push(own!.getX(i + k), own!.getY(i + k), own!.getZ(i + k));
      }
    }
    const { pos, col, normal } = soften(soup);
    for (const v of pos) this.pos.push(v);
    for (const v of col) this.col.push(v);
    for (const v of normal) this.normal.push(v);
    for (let i = 0; i < pos.length; i += 3) {
      this.glow.push(o.glow ?? 0);
      this.spin.push(o.spin ?? 0);
      this.tag.push(o.tag ?? 0);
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
