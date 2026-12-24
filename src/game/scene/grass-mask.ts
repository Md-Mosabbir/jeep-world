/**
 * Keeps grass out of things that stand or drive in it: inside the footprint of
 * a car, a crate or a player the blades lie down, with a soft edge round it, so
 * none comes up through the body. The footprint turns with the thing, and the
 * blades stand up again under it when it leaves the ground.
 *
 * The wheel tracks (tracks.ts) are two strips that fade towards their sides,
 * so on their own they leave tall grass in the middle and at the nose.
 */
import { Box3, Matrix4, Mesh, Vector3, Vector4, type Node, type Object3D } from "three/webgpu";
import { max, min, renderGroup, smoothstep, uniformArray, vec2 } from "three/tsl";

export interface GrassMaskEntry {
  /** How far the bare patch reaches past the body (m). */
  margin?: number;
  /** Size of the body in its own space, when all its meshes are not a good measure of it. */
  box?: Box3;
}

const _box = new Box3();
const _m = new Matrix4();
const _x = new Vector3();
const _y = new Vector3();
const _z = new Vector3();
const _p = new Vector3();

/** The box round an object's meshes, in the object's own space. */
export function localBox(object: Object3D): Box3 {
  object.updateWorldMatrix(true, true);
  const inverse = new Matrix4().copy(object.matrixWorld).invert();
  const all = new Box3();
  object.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    all.union(_box.copy(o.geometry.boundingBox!).applyMatrix4(_m.multiplyMatrices(inverse, o.matrixWorld)));
  });
  return all;
}

export class GrassMask {
  private readonly things: { object: Object3D; box: Box3; margin: number }[] = [];
  /** Middle (x, z), and the way its x axis points on the ground. */
  private readonly place: Vector4[];
  /** Half its length along x and along z, the height of its underside, and 1 when in use. */
  private readonly size: Vector4[];
  /** How its underside slopes along world x and z. */
  private readonly slope: Vector4[];
  private readonly nodes;

  /** `most`: how many things at once. Each costs a little on every blade. */
  constructor(readonly most = 2) {
    const row = () => Array.from({ length: most }, () => new Vector4());
    [this.place, this.size, this.slope] = [row(), row(), row()];
    this.nodes = [this.place, this.size, this.slope].map((v) => uniformArray<"vec4">(v, "vec4").setGroup(renderGroup));
  }

  /** Keeps grass out of this object from now on. */
  add(object: Object3D, o: GrassMaskEntry = {}): this {
    if (this.things.length >= this.most) throw new Error(`GrassMask: room for ${this.most} things only`);
    this.things.push({ object, box: o.box ?? localBox(object), margin: o.margin ?? 0.08 });
    this.update();
    return this;
  }

  remove(object: Object3D): void {
    const i = this.things.findIndex((t) => t.object === object);
    if (i >= 0) this.things.splice(i, 1);
    this.update();
  }

  /** Every frame, once the things have moved. */
  update(): void {
    for (let i = 0; i < this.most; i++) {
      const t = this.things[i];
      if (!t || !t.object.visible) {
        this.size[i]!.w = 0;
        continue;
      }
      const { box } = t;
      t.object.updateWorldMatrix(true, false);
      const m = t.object.matrixWorld;
      m.extractBasis(_x, _y, _z);
      const [sx, sz] = [_x.length(), _z.length()];
      // Its heading on the ground, from the axis that lies flatter.
      const flat = Math.hypot(_x.x, _x.z) / sx >= Math.hypot(_z.x, _z.z) / sz;
      const [ax, az] = flat ? [_x.x, _x.z] : [_z.z, -_z.x];
      const len = Math.hypot(ax, az) || 1;
      box.getCenter(_p).setY(box.min.y).applyMatrix4(m);
      this.place[i]!.set(_p.x, _p.z, ax / len, az / len);
      _y.normalize();
      // On its wheels its underside is a slope; on its side or roof, take its lowest point.
      const upright = _y.y > 0.5;
      const under = upright ? _p.y : _box.copy(box).applyMatrix4(m).min.y;
      this.slope[i]!.set(upright ? -_y.x / _y.y : 0, upright ? -_y.z / _y.y : 0, 0, 0);
      const half = (a: number, b: number, s: number) => ((b - a) / 2) * s + t.margin;
      this.size[i]!.set(half(box.min.x, box.max.x, sx), half(box.min.z, box.max.z, sz), under, 1);
    }
  }

  /** How high a blade may be whose foot is here (world space) and that would be `height` high. */
  limit(foot: Node<"vec3">, height: Node<"float">): Node<"float"> {
    let out = height;
    for (let i = 0; i < this.most; i++) {
      const [place, size, slope] = this.nodes.map((n) => n.element(i) as unknown as Node<"vec4">) as [
        Node<"vec4">,
        Node<"vec4">,
        Node<"vec4">,
      ];
      const d = foot.xz.sub(place.xy);
      const own = vec2(d.dot(place.zw), d.dot(vec2(place.w.negate(), place.z)));
      const outside = max(own.abs().sub(size.xy), 0).length();
      const stands = max(smoothstep(0, 0.45, outside), size.w.oneMinus());
      const room = size.z.add(d.dot(slope.xy)).sub(foot.y).max(0);
      out = max(out.mul(stands), min(out, room)) as unknown as Node<"float">;
    }
    return out;
  }
}
