/**
 * What rain does to a surface: it darkens, and shines like a thin film of
 * water over the paint. On the jeep the water beads into drops on top and runs
 * down the sides. No textures and no extra passes, just a little maths per pixel.
 */
import type { Node, UniformNode } from 'three/webgpu';
import { Fn, cameraPosition, floor, fract, hash, mix, normalLocal, positionLocal, positionWorld, reflect, sin, smoothstep, step, vec2, vec3 } from 'three/tsl';
import type { DayCycle } from './daycycle';

type V3 = Node<'vec3'>;
type Num = Node<'float'>;

export interface WetLook {
  /** 0 dry, 1 soaked. */
  amount: Num;
  /** Seconds, for the running drops. */
  time: UniformNode<'float', number>;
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

/** One layer of drops on a flat patch: how far (x, y) the surface tips, and where there is a drop. */
const drops = (p: Node<'vec2'>, cells: number, run: Num, seed: number) => {
  const q = p.mul(cells);
  const column = floor(q.x);
  const moved = vec2(q.x, q.y.add(run.mul(hash(column.add(seed)).mul(0.8).add(0.5))));
  const cell = floor(moved);
  const id = cell.x.mul(57).add(cell.y.mul(131)).add(seed + 4000);
  const middle = vec2(hash(id), hash(id.add(17))).mul(0.5).add(0.25);
  const off = fract(moved).sub(middle);
  const size = hash(id.add(31)).mul(0.24).add(0.12);
  const there = smoothstep(size, size.mul(0.7), off.length()).mul(step(0.35, hash(id.add(43))));
  // Each drop catches the light on its upper left.
  const glint = smoothstep(0.42, 0.2, off.div(size).add(vec2(0.35, -0.35)).length()).mul(there);
  return { tip: off.div(size).mul(there), there, glint };
};

/** The jeep's wet coat, to go over its lit colour (see `finish` in defaultMaterial). */
export function wetCoat({ amount, time, cycle }: WetLook): (lit: V3, normal: V3) => V3 {
  return (lit, normal) =>
    Fn(() => {
      const p = positionLocal;
      const up = smoothstep(0.55, 0.8, normalLocal.y.abs());
      // Beads sit still on top; on the sides they run down.
      const top = drops(p.xz as unknown as Node<'vec2'>, 8, time.mul(0), 3);
      const wall = vec2(p.x.add(p.z), p.y.mul(0.45));
      const wobble = vec2(wall.x.add(sin(wall.y.mul(20)).mul(0.012)), wall.y);
      const side = drops(wobble as unknown as Node<'vec2'>, 8, time.mul(1.2), 90);
      const there = mix(side.there, top.there, up).mul(smoothstep(0.15, 0.6, amount));
      const tip = mix(side.tip, top.tip, up).mul(there);
      const glint = mix(side.glint, top.glint, up).mul(amount);
      const n = vec3(normal).add(vec3(tip.x, tip.y.mul(-0.6), tip.y).mul(0.55)).normalize();
      // Wet paint is deeper; a drop is a little lighter at its rim.
      const deep = lit.mul(amount.mul(0.38).oneMinus()).mul(there.mul(0.5).add(1));
      return sheen(deep as unknown as V3, n as unknown as V3, amount, cycle, 0.2).add(cycle.light.mul(glint).mul(0.55));
    })() as unknown as V3;
}
