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
}

/**
 * Collects triangles from three's primitives, each placed by a matrix and
 * painted one colour, into one non-indexed geometry with flat normals.
 */
export class Builder {
  private pos: number[] = [];
  private col: number[] = [];
  private glow: number[] = [];
  private spin: number[] = [];
  private tag: number[] = [];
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

  get triangles(): number {
    return this.pos.length / 9;
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute(
      "position",
      new BufferAttribute(new Float32Array(this.pos), 3),
    );
    g.setAttribute("color", new BufferAttribute(new Float32Array(this.col), 3));
    g.setAttribute("glow", new BufferAttribute(new Float32Array(this.glow), 1));
    g.setAttribute("spin", new BufferAttribute(new Float32Array(this.spin), 1));
    g.setAttribute("tag", new BufferAttribute(new Float32Array(this.tag), 1));
    g.computeVertexNormals();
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
