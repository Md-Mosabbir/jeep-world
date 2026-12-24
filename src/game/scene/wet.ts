/**
 * What rain does to a surface: it darkens, and shines like a thin film of
 * water over the paint. No textures and no extra passes, just a little maths per pixel.
 */
import type { Node } from 'three/webgpu';
import { cameraPosition, mix, positionWorld, reflect, smoothstep } from 'three/tsl';
import type { DayCycle } from './daycycle';

type V3 = Node<'vec3'>;
type Num = Node<'float'>;

export interface WetLook {
  /** 0 dry, 1 soaked. */
  amount: Num;
  cycle: DayCycle;
}

/** The sky and the sun mirrored in water lying on a surface, over the lit colour `lit`. */
export function sheen(lit: V3, normal: V3, amount: Num, cycle: DayCycle, still: number): V3 {
  const seen = positionWorld.sub(cameraPosition).normalize();
  const back = reflect(seen, normal);
  const sky = mix(cycle.horizon, cycle.skyTop, smoothstep(0, 0.7, back.y)) as unknown as V3;
  // Water mirrors most when you look along it.
  const edge = seen.dot(normal).abs().oneMinus().clamp(0, 1).pow(3);
  const sun = back.dot(cycle.lightDir).max(0).pow(120).mul(1.6);
  const strength = edge.mul(0.75).add(still).mul(amount).mul(smoothstep(-0.25, 0.15, back.y));
  return mix(lit, sky, strength).add(cycle.light.mul(sun).mul(amount)) as unknown as V3;
}

/** The jeep's wet coat, to go over its lit colour (see `finish` in defaultMaterial): a shade deeper, with a soft shine. */
export function wetCoat({ amount, cycle }: WetLook): (lit: V3, normal: V3) => V3 {
  return (lit, normal) => sheen(lit.mul(amount.mul(0.2).oneMinus()) as unknown as V3, normal, amount.mul(0.6) as unknown as Num, cycle, 0.08);
}
