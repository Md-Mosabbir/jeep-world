/**
 * The soft dark patch a jeep has under it, darkest at the tyres. It holds the
 * jeep to the ground in flat light, and is the only shadow where there is no
 * shadow map (Low). The idea is from Too Close (MIT-0,
 * src/views/car/carsView.ts); ours darkens towards the world's shadow colour
 * instead of black. One see-through square, no texture.
 */
import { Mesh, MeshBasicNodeMaterial, MultiplyBlending, PlaneGeometry, type Node } from 'three/webgpu';
import { Fn, abs, color, float, max, mix, positionLocal, renderGroup, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { SUSPENSION_DROOP, SUSPENSION_REST, WHEELS, WHEEL_RADIUS, WHEEL_REST_Y } from '../vehicle/shape';
import { LIGHT, type ShadingContext } from './foliage';

const WIDTH = 3.2;
const LENGTH = 4.4;
/** Over the ground, so hills between the wheels don't cut it (m). */
const LIFT = 0.06;
const HANGING = SUSPENSION_REST + SUSPENSION_DROOP - 0.01;

export class ContactShadow {
  readonly mesh: Mesh;
  private readonly strength = uniform(1).setGroup(renderGroup);
  private readonly material = new MeshBasicNodeMaterial({ transparent: true, premultipliedAlpha: true, blending: MultiplyBlending, depthWrite: false });

  constructor(shading: ShadingContext) {
    const shadow = shading.shadowColor ?? (color(LIGHT.shadowColor) as unknown as Node<'vec3'>);
    this.material.fog = false;
    this.material.outputNode = Fn(() => {
      const p = positionLocal.xz;
      // Under the body: a rounded square, soft at its edge.
      const out = max(abs(p).sub(vec2(0.62, 1.15)), 0).length();
      const dark = float(1).sub(smoothstep(0, 0.85, out)).mul(0.36).toVar();
      for (const [x, z] of WHEELS) dark.assign(max(dark, smoothstep(0.62, 0.12, p.sub(vec2(x, z)).length()).mul(0.9)));
      const k = dark.mul(this.strength).mul(shading.fogFactor.oneMinus());
      return vec4(mix(vec3(1, 1, 1), shadow, k), 1);
    })() as unknown as Node<'vec4'>;
    this.mesh = new Mesh(new PlaneGeometry(WIDTH, LENGTH).rotateX(-Math.PI / 2), this.material);
    this.mesh.renderOrder = 2;
  }

  /** Lies at the tyres' feet; gone when they hang in the air. */
  rest(suspension: ArrayLike<number>): void {
    let down = 0;
    let length = 0;
    for (let i = 0; i < 4; i++) {
      const l = suspension[i] ?? SUSPENSION_REST;
      length += l / 4;
      if (l < HANGING) down += 0.25;
    }
    this.strength.value += (down - this.strength.value) * 0.35;
    this.mesh.visible = this.strength.value > 0.02;
    this.mesh.position.y = WHEEL_REST_Y + SUSPENSION_REST - length - WHEEL_RADIUS + LIFT;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
