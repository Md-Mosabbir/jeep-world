/**
 * The lake surface. After Bruno Simon's folio-2025 (MIT), World/WaterSurface.js
 * and Floor.js: the colour of the water comes from the lake floor (dirt at the
 * shore, turquoise, then deep blue, by depth; see chunks.ts), and the surface
 * on top is mostly clear, with white lines of ripples that roll towards the
 * shore and a white rim where water meets land. His ripple formula is
 * (depth + time * 0.5) * 10 mod 1, pushed down near the shore and broken up
 * with perlin noise; ours follows it. His blurred see-through and ice are left out.
 *
 * Ours on top: looking down you see the floor and looking along it the sky,
 * the lines break into dashes, thin bright strokes wander over the deep, the
 * sun glitters, and rings spread from the jeep. The hard-cut moving noise is
 * the way of Roystan Ross's toon water (public domain). The depth is stored in
 * the mesh, so none of it needs a second look at the scene.
 */
import { DoubleSide, MeshBasicNodeMaterial, Vector4, type Node, type Texture } from 'three/webgpu';
import { abs, attribute, cameraPosition, float, fract, mix, positionWorld, reflect, renderGroup, sin, smoothstep, step, texture, uniformArray, vec2, vec3, vec4, Fn } from 'three/tsl';
import type { DayCycle } from './daycycle';

export interface WaterOptions {
  cycle: DayCycle;
  perlin: Texture;
  /** Wind time from the foliage, so ripples move with the leaves. */
  time: Node<'float'>;
  fogFactor: Node<'float'>;
  fogColor: Node<'vec3'>;
  /** Strokes on the deep and glitter; false on Low. */
  fine: boolean;
  rings: Rings;
}

const RINGS = 5;
/** How long a ring lives (s), how fast it widens (m/s), and how often a moving jeep makes one (s). */
const RING_LIFE = 2.4;
const RING_SPEED = 2.6;
const RING_EVERY = 0.42;

/** Rings that spread from where the jeep breaks the surface. */
export class Rings {
  /** x, z, radius, strength. */
  private readonly at = Array.from({ length: RINGS }, () => new Vector4(0, 0, 0, 0));
  private readonly ages = new Float32Array(RINGS).fill(RING_LIFE);
  readonly nodes = uniformArray(this.at, 'vec4').setGroup(renderGroup);
  private next = 0;
  private since = 0;

  /** `inWater`: the jeep stands in a lake with its body above it. */
  update(dt: number, x: number, z: number, speed: number, inWater: boolean): void {
    this.since += dt;
    if (inWater && speed > 0.8 && this.since > RING_EVERY) {
      this.since = 0;
      this.at[this.next]!.set(x, z, 0, Math.min(1, speed / 6));
      this.ages[this.next] = 0;
      this.next = (this.next + 1) % RINGS;
    }
    for (let i = 0; i < RINGS; i++) {
      const age = (this.ages[i] = Math.min(RING_LIFE, this.ages[i]! + dt));
      this.at[i]!.z = 1 + age * RING_SPEED;
      if (age >= RING_LIFE) this.at[i]!.w = 0;
    }
  }

  /** 0..1: how much of a ring is at `xz`; thinner and broken as it ages. */
  foam(xz: Node<'vec2'>, noise: Node<'float'>): Node<'float'> {
    const out = float(0).toVar();
    for (let i = 0; i < RINGS; i++) {
      const r = this.nodes.element(i) as unknown as Node<'vec4'>;
      const fresh = float(1).sub(r.z.sub(1).div(RING_LIFE * RING_SPEED)).clamp(0, 1);
      const off = abs(xz.sub(r.xy).length().sub(r.z).add(noise.sub(0.5).mul(1.1)));
      out.assign(out.max(step(off, fresh.mul(0.2)).mul(step(0.01, r.w)).mul(fresh.mul(0.7).add(0.3))));
    }
    return out as unknown as Node<'float'>;
  }
}

export function waterMaterial(o: WaterOptions): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
  m.fog = false;
  m.outputNode = Fn(() => {
    const depth = attribute<'float'>('depth', 'float');
    depth.lessThan(0).discard();
    const b = depth.div(3.6).clamp(0, 1);
    const xz = positionWorld.xz;
    const n = texture(o.perlin, xz.mul(0.035).add(o.time.mul(0.01))).r;
    const fineNoise = texture(o.perlin, xz.mul(0.16).add(vec2(o.time.mul(-0.03), o.time.mul(0.02)))).r;
    // His ripples: bands by depth moving towards the shore, lowered near the shore.
    const bands = fract(b.add(o.time.mul(0.06)).mul(10));
    const ripple = bands.add(n.sub(0.5).mul(0.9)).sub(float(1).sub(b.mul(1.3).sub(0.3)).mul(0.35));
    // Broken into dashes, more of them the further out.
    const lines = step(0.8, ripple).mul(smoothstep(1, 0.55, b)).mul(step(mix(0.3, 0.52, b), fineNoise));
    // His shore line: a white rim in the shallowest water; ours breathes.
    const swell = sin(o.time.mul(1.6).add(n.mul(9))).mul(0.012).add(0.045);
    const rim = smoothstep(swell.add(0.012), swell, b.add(fineNoise.sub(0.5).mul(0.02)));
    const foam = lines.max(rim).max(o.rings.foam(xz as unknown as Node<'vec2'>, fineNoise as unknown as Node<'float'>)).toVar();

    // Straight down you see the floor, along the surface the sky.
    const seen = positionWorld.sub(cameraPosition).normalize();
    const along = abs(seen.y).oneMinus().clamp(0, 1);
    const sky = mix(o.cycle.skyTop, o.cycle.horizon, along.pow(8).mul(0.55));
    const light = o.cycle.light.div(1.2).clamp(0, 1.4);
    // Each land's own water: some of it shines by itself, and some is lava.
    const tint = attribute<'vec3'>('tint', 'vec3');
    const shine = attribute<'vec2'>('shine', 'vec2');
    const [glow, lava] = [shine.x, shine.y];
    const white = vec3(1, 1, 1).mul(mix(vec3(1, 1, 1), light, 0.5));
    const froth = mix(white, mix(tint.mul(1.35).add(0.12), vec3(1.5, 0.95, 0.3), lava), glow.mul(0.75));
    const body = mix(sky, mix(tint.mul(1.05), sky, b.mul(0.25)), glow.mul(0.6).add(0.3));
    const col = mix(body, froth, foam).toVar();
    const alpha = mix(along.pow(4).mul(0.42).add(b.mul(0.14)).add(0.06).add(glow.mul(0.3)), float(0.92), foam).toVar();
    // Lava carries plates of dark crust that drift, with fire in the cracks between.
    const drift = texture(o.perlin, xz.mul(0.055).add(vec2(o.time.mul(0.012), o.time.mul(-0.009)))).r;
    const crack = abs(drift.sub(n));
    const crust = smoothstep(0.035, 0.075, crack).mul(smoothstep(0.04, 0.14, b)).mul(lava).mul(0.88).mul(foam.oneMinus());
    col.assign(mix(col, mix(vec3(1.5, 0.42, 0.05), vec3(1.6, 0.95, 0.25), smoothstep(0.03, 0, crack)), lava.mul(foam.oneMinus())));
    col.assign(mix(col, vec3(0.13, 0.035, 0.05), crust));
    alpha.assign(alpha.max(lava.mul(0.93)));

    if (o.fine) {
      // Thin strokes where two drifting noises are equal: a loose net of light over the deep.
      const other = texture(o.perlin, xz.mul(0.13).add(vec2(o.time.mul(0.025), o.time.mul(-0.018))).add(0.37)).r;
      const net = smoothstep(0.022, 0.012, abs(fineNoise.sub(other))).mul(smoothstep(0.18, 0.45, b)).mul(glow.mul(0.4).add(0.32)).mul(lava.oneMinus());
      col.assign(mix(col, mix(vec3(1, 1, 1).mul(light), froth, glow), net));
      alpha.assign(alpha.max(net));
      // Glitter towards the sun.
      // Two layers turned against each other, so its even grid doesn't show.
      const turned = vec2(xz.x.mul(0.74).sub(xz.y.mul(0.53)), xz.x.mul(0.53).add(xz.y.mul(0.74)));
      const spark = texture(o.perlin, xz.mul(0.47).add(vec2(o.time.mul(0.09), o.time.mul(0.07)))).r
        .add(texture(o.perlin, turned.mul(0.71).add(o.time.mul(-0.06))).r)
        .mul(0.5);
      const sunward = reflect(seen, vec3(0, 1, 0)).dot(o.cycle.lightDir).max(0).pow(6);
      const glint = step(mix(0.84, 0.66, sunward), spark).mul(o.cycle.sunDisc).mul(smoothstep(0.05, 0.15, b)).mul(lava.oneMinus());
      col.assign(mix(col, o.cycle.light.mul(1.5), glint));
      alpha.assign(alpha.max(glint.mul(0.95)));
    }
    return vec4(mix(col, o.fogColor, o.fogFactor), alpha.mul(o.fogFactor.oneMinus().mul(0.7).add(0.3)));
  })() as unknown as Node<'vec4'>;
  return m;
}
