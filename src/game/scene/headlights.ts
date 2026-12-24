/**
 * The light the jeep's headlamps throw on whatever stands in front of it. It
 * is a little maths in the shared shading (foliage.ts) and not a real light,
 * so it adds no shadow pass and costs the same with one lamp or two.
 */
import { Vector3, type Node, type Quaternion } from 'three/webgpu';
import { exp, positionWorld, renderGroup, smoothstep, uniform, vec3 } from 'three/tsl';
import type { JeepDetails } from '../vehicle/details';

/** Where the lamps sit in the vehicle's frame (z ahead). */
const LAMPS = new Vector3(0, -0.13, 1.35);
const _q = new Vector3();

export class Headlights {
  private readonly at = uniform(new Vector3()).setGroup(renderGroup);
  private readonly ahead = uniform(new Vector3(0, 0, 1)).setGroup(renderGroup);
  private readonly side = uniform(new Vector3(1, 0, 0)).setGroup(renderGroup);
  private readonly up = uniform(new Vector3(0, 1, 0)).setGroup(renderGroup);
  /** The small lamps' glow on the ground close by: where, and its colour. */
  private readonly spillAt = uniform(new Vector3()).setGroup(renderGroup);
  private readonly spill = uniform(new Vector3()).setGroup(renderGroup);
  private readonly power = uniform(0).setGroup(renderGroup);

  /** Light added to a surface, before its own colour. */
  readonly node: Node<'vec3'>;

  constructor() {
    const v = positionWorld.sub(this.at);
    const far = v.dot(this.ahead);
    // Two pools side by side that run together further out.
    const x = v.dot(this.side).abs().sub(0.42).sub(far.mul(0.06)).div(far.mul(0.17).max(0).add(0.45));
    const y = v.dot(this.up).add(far.mul(0.05)).div(far.mul(0.11).max(0).add(0.55));
    const beam = exp(x.mul(x).add(y.mul(y)).negate())
      .mul(smoothstep(0, 1.4, far))
      .mul(smoothstep(4, 40, far).oneMinus());
    const off = positionWorld.sub(this.spillAt);
    const glow = exp(off.dot(off).mul(-0.42));
    this.node = vec3(1, 0.8, 0.5).mul(beam).mul(this.power).add(this.spill.mul(glow)) as unknown as Node<'vec3'>;
  }

  /** By day the headlamps light nothing, and the small ones only a little. */
  aim(x: number, y: number, z: number, q: Quaternion, d: JeepDetails, dark: number): void {
    this.at.value.copy(LAMPS).applyQuaternion(q).add(_q.set(x, y, z));
    this.ahead.value.set(0, 0, 1).applyQuaternion(q);
    this.side.value.set(1, 0, 0).applyQuaternion(q);
    this.up.value.set(0, 1, 0).applyQuaternion(q);
    this.power.value = 3.4 * d.head * dark;

    // Red for braking, amber on the side it turns to, white for backing up; between them where several burn.
    const sum = d.brake + d.left + d.right + d.reverse;
    const by = sum > 0.01 ? 1 / sum : 0;
    this.spillAt.value
      .set((d.left - d.right) * 1.3 * by, -0.7, (-1.9 * (d.brake + d.reverse) - 0.6 * (d.left + d.right)) * by)
      .applyQuaternion(q)
      .add(_q.set(x, y, z));
    const amber = d.left + d.right;
    this.spill.value
      .set(1.5 * d.brake + 1.3 * amber + 0.9 * d.reverse, 0.12 * d.brake + 0.55 * amber + 0.9 * d.reverse, 0.08 * d.brake + 0.85 * d.reverse)
      .multiplyScalar(0.35 + 0.65 * dark);
  }
}
