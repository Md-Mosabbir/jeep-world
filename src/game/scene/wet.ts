/**
 * What rain does to a surface: it darkens, and shines like a thin film of
 * water over the paint. No textures and no extra passes, just a little maths per pixel.
 */
import type { Node } from 'three/webgpu';
import { cameraPosition, luminance, mix, positionWorld, reflect, smoothstep, vec3 } from 'three/tsl';
import type { DayCycle } from './daycycle';

type V3 = Node<'vec3'>;
type Num = Node<'float'>;

export interface WetLook {
  /** 0 dry, 1 soaked. */
  amount: Num;
  cycle: DayCycle;
}

/** The sky and the sun mirrored in water lying on a surface, over the lit colour `lit`. */
export function sheen(lit: V3, normal: V3, amount: Num, cycle: DayCycle, still: number, glint?: (facing: Num) => Num): V3 {
  const seen = positionWorld.sub(cameraPosition).normalize();
  const back = reflect(seen, normal);
  const sky = mix(cycle.horizon, cycle.skyTop, smoothstep(0, 0.7, back.y)) as unknown as V3;
  // Water mirrors most when you look along it.
  const edge = seen.dot(normal).abs().oneMinus().clamp(0, 1).pow(3);
  const facing = back.dot(cycle.lightDir).max(0) as unknown as Num;
  const sun = glint ? glint(facing) : facing.pow(120).mul(1.6);
  const strength = edge.mul(0.75).add(still).mul(amount).mul(smoothstep(-0.25, 0.15, back.y));
  return mix(lit, sky, strength).add(cycle.light.mul(sun).mul(amount)) as unknown as V3;
}

/**
 * The jeep's coat, to go over its lit colour (see `finish` in defaultMaterial).
 * After Too Close (MIT-0, src/views/car/carSkin.ts): lacquer mirrors a little
 * of the sky face on and much more along its edges, and each side takes some
 * colour from the air it faces, warm towards the sun and cool away from it.
 * Rain lays the same shine over everything, a shade deeper.
 * `lacquer` is 1 on paint and glass, 0 on rubber, steel and lamps.
 */
export function jeepCoat({ amount, cycle }: WetLook, lacquer: Num): (lit: V3, normal: V3) => V3 {
  return (lit, normal) => {
    const hue = (c: V3) => c.div(luminance(c).max(0.05)) as unknown as V3;
    const sunward = smoothstep(-0.7, 0.7, normal.dot(cycle.lightDir));
    const air = mix(hue(cycle.skyTop as unknown as V3), hue(cycle.horizon as unknown as V3), sunward);
    const sided = lit.mul(mix(vec3(1, 1, 1), air, lacquer.mul(0.45)));
    // The shaded side keeps its colour: light thrown back up from the ground.
    const lifted = sided.mul(sunward.oneMinus().mul(lacquer).mul(0.55).add(1));
    const deeper = lifted.mul(amount.mul(0.2).oneMinus()) as unknown as V3;
    return sheen(deeper, normal, amount.mul(0.6).max(lacquer.mul(0.85)) as unknown as Num, cycle, 0.08, facing =>
      // Broad and mild on lacquer: a sharp one would flash over a whole flat side at once.
      mix(facing.pow(120).mul(1.6), facing.pow(22).mul(0.4), lacquer) as unknown as Num);
  };
}
