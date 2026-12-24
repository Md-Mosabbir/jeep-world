/**
 * How a cave's rock looks. Its stones, cracks and grain come from one small
 * picture made in code that also holds which way each spot leans, laid on from
 * three sides, so flat faces catch the light like carved ones. The light is
 * worked out when the rock is built and kept in its corners: daylight from the
 * openings, the crystals' glow, and how closed in a place is.
 */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshBasicNodeMaterial, RGBAFormat, RepeatWrapping, Vector3, type Node, type Texture } from 'three/webgpu';
import { Fn, abs, attribute, cameraPosition, distance, exp, float, fract, luminance, max, mix, normalWorld, positionWorld, renderGroup, sin, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { CaveLook } from '../world/cave-looks';
import type { ShadingContext } from './foliage';
import { linear } from './palette';

const SIDE = 256;
const STONES = 5;

/** Red and green: which way it leans. Blue: how high it stands. Alpha: a shade of its own for each stone. */
export function rockPicture(): DataTexture {
  const rand = (x: number, y: number, k: number) => {
    const n = Math.sin((x * 127.1 + y * 311.7 + k * 74.7) % 6283) * 43758.5453;
    return n - Math.floor(n);
  };
  const wrap = (v: number, n: number) => ((v % n) + n) % n;
  /** Soft noise that repeats after `n` cells. */
  const soft = (u: number, v: number, n: number, k: number) => {
    const [x, y] = [u * n, v * n];
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const e = (t: number) => t * t * (3 - 2 * t);
    const [a, b] = [e(x - i), e(y - j)];
    const at = (p: number, q: number) => rand(wrap(i + p, n), wrap(j + q, n), k);
    return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b;
  };
  const high = new Float32Array(SIDE * SIDE);
  const own = new Float32Array(SIDE * SIDE);
  for (let y = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++) {
      const [u, v] = [x / SIDE, y / SIDE];
      // The seams wander a little.
      const px = u * STONES + 0.5 * (soft(u, v, 8, 1) - 0.5);
      const py = v * STONES + 0.5 * (soft(u, v, 8, 2) - 0.5);
      let [first, second, id] = [9, 9, 0];
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) {
          const [i, j] = [Math.floor(px) + a, Math.floor(py) + b];
          const [ci, cj] = [wrap(i, STONES), wrap(j, STONES)];
          const d = Math.hypot(i + 0.12 + 0.76 * rand(ci, cj, 3) - px, j + 0.12 + 0.76 * rand(ci, cj, 4) - py);
          if (d < first) (second = first), (first = d), (id = rand(ci, cj, 5));
          else if (d < second) second = d;
        }
      const seam = Math.min(1, (second - first) * 4.5);
      const round = 1 - (1 - seam) ** 3;
      // A few chips and scratches across each stone.
      const chip = Math.abs(soft(u, v, 14, 6 + Math.floor(id * 4)) - 0.5) < 0.045 ? 0.12 : 0;
      high[y * SIDE + x] = round * (0.62 + 0.38 * id) + 0.2 * soft(u, v, 18, 7) + 0.1 * soft(u, v, 48, 8) - chip * round;
      own[y * SIDE + x] = id;
    }
  const data = new Uint8Array(SIDE * SIDE * 4);
  for (let y = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++) {
      const at = (i: number, j: number) => high[wrap(y + j, SIDE) * SIDE + wrap(x + i, SIDE)]!;
      const k = (y * SIDE + x) * 4;
      const lean = (d: number) => Math.round(Math.min(1, Math.max(0, 0.5 - d * 2.6)) * 255);
      data[k] = lean(at(1, 0) - at(-1, 0));
      data[k + 1] = lean(at(0, 1) - at(0, -1));
      data[k + 2] = Math.round(Math.min(1, high[y * SIDE + x]! / 1.3) * 255);
      data[k + 3] = Math.round(own[y * SIDE + x]! * 255);
    }
  const t = new DataTexture(data, SIDE, SIDE, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

type F = Node<'float'>;
type V2 = Node<'vec2'>;
type V3 = Node<'vec3'>;
const colourOf = () => uniform(new Vector3()).setGroup(renderGroup);

/** The colours of the cave on show. All its materials share them, so one shader serves every biome. */
export class CaveColours {
  readonly rockA = colourOf();
  readonly rockB = colourOf();
  readonly floorA = colourOf();
  readonly floorB = colourOf();
  readonly dim = colourOf();
  readonly haze = colourOf();
  readonly bands = uniform(0).setGroup(renderGroup);

  wear(l: CaveLook): void {
    this.rockA.value.set(...linear(l.rock[0]));
    this.rockB.value.set(...linear(l.rock[1]));
    this.floorA.value.set(...linear(l.floor[0]));
    this.floorB.value.set(...linear(l.floor[1]));
    this.dim.value.set(...linear(l.dim));
    this.haze.value.set(...linear(l.haze));
    this.bands.value = l.bands;
  }
}

/** Haze inside, where no daylight reaches, and the world's own fog over it. */
function fogged(c: V3, colours: CaveColours, ctx: ShadingContext, day: F): V3 {
  const far = distance(positionWorld, cameraPosition);
  const inside = float(1).sub(exp(max(0, far.sub(12)).mul(-0.013))).mul(day.oneMinus().clamp(0, 1)).mul(0.85);
  return mix(mix(c, colours.haze, inside), ctx.fogColor, ctx.fogFactor) as unknown as V3;
}

export function rockMaterial(ctx: ShadingContext, colours: CaveColours, picture: Texture, perlin: Texture): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.fog = false;
  m.outputNode = Fn(() => {
    const p = positionWorld;
    const n = normalWorld.normalize().toVar();
    const w = abs(n).pow(4).toVar();
    w.divAssign(w.x.add(w.y).add(w.z));
    const lay = (uv: unknown) => texture(picture, (uv as V2).mul(0.105) as unknown as V2);
    const [tx, ty, tz] = [lay(p.zy).toVar(), lay(p.xz).toVar(), lay(vec2(p.x, p.y).add(0.37)).toVar()];
    const all = tx.mul(w.x).add(ty.mul(w.y)).add(tz.mul(w.z)).toVar();
    const tip = (t: typeof tx) => t.xy.sub(0.5).mul(2);
    const [lx, ly, lz] = [tip(tx), tip(ty), tip(tz)];
    const flat = smoothstep(0.72, 0.93, n.y).toVar();
    const lean = vec3(0, lx.y, lx.x).mul(w.x).add(vec3(ly.x, 0, ly.y).mul(w.y)).add(vec3(lz.x, lz.y, 0).mul(w.z));
    const b = n.add(lean.mul(mix(1.15, 0.45, flat))).normalize().toVar();
    const high = all.z.toVar();
    const wide = texture(perlin, vec2(p.x.add(p.y.mul(0.7)), p.z.sub(p.y.mul(0.6))).mul(0.017) as unknown as V2).r;

    // Rock: every stone has its own shade; in layered lands bands run through it.
    const line = p.y.add(wide.mul(5)).div(2.1);
    const band = smoothstep(0.15, 0.3, abs(fract(line).sub(0.5)).mul(2)).mul(fract(sin(line.floor().mul(12.99)).mul(4375.5)));
    const shade = mix(all.w.mul(0.7).add(wide.mul(0.5)).sub(0.05), band, colours.bands.mul(0.75)).clamp(0, 1);
    const rock = mix(colours.rockA, colours.rockB, shade).toVar();
    rock.mulAssign(mix(0.42, 1.12, smoothstep(0.12, 0.62, high)));
    // Dust, moss or snow lies where the rock is level.
    const floor = mix(colours.floorA, colours.floorB, wide.mul(0.8).add(high.mul(0.45)).sub(0.1).clamp(0, 1)).mul(mix(0.78, 1.06, smoothstep(0.1, 0.5, high)));
    const lies = smoothstep(0.5, 0.78, b.y.add(wide.sub(0.5).mul(0.3)));
    const base = mix(rock, floor, max(flat, lies.mul(0.85))).toVar();

    const sun = attribute('sun', 'vec3') as unknown as V3;
    const glow = attribute('glow', 'vec3') as unknown as V3;
    const clear = attribute('open', 'float') as unknown as F;
    const day = sun.length().toVar();
    const shut = mix(0.3, 1, smoothstep(0.05, 0.85, clear)).toVar();
    const facing = b.dot(sun.div(day.max(0.001))).mul(0.62).add(0.38).max(0.08);
    const light = colours.dim.mul(b.y.mul(0.3).add(0.62)).mul(day.mul(0.7).oneMinus().max(0.2)).mul(shut).toVar();
    // The bumps catch the crystals' light from the side.
    light.addAssign(glow.mul(high.mul(0.75).add(b.dot(n).pow(3).mul(0.5))).mul(shut.mul(0.5).add(0.5)));
    light.addAssign(vec3(ctx.lightColor as unknown as V3).mul(day).mul(facing).mul(0.95));
    const lit = base.mul(light).toVar();
    if (ctx.headlight) lit.addAssign(mix(base, vec3(luminance(base)), 0.35).mul(ctx.headlight).mul(b.dot(cameraPosition.sub(p).normalize()).max(0).mul(0.7).add(0.45)));
    return vec4(fogged(lit as unknown as V3, colours, ctx, day), 1);
  })() as unknown as Node<'vec4'>;
  return m;
}

/** Crystals shine by themselves, brighter at the edges and the tips. */
export function crystalMaterial(ctx: ShadingContext, colours: CaveColours): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.fog = false;
  m.outputNode = Fn(() => {
    const own = attribute('tint', 'vec3') as unknown as V3;
    const up = attribute('up', 'float') as unknown as F;
    const n = normalWorld.normalize();
    const eye = cameraPosition.sub(positionWorld).normalize();
    const edge = n.dot(eye).abs().oneMinus().pow(2);
    const face = n.dot(vec3(0.42, 0.8, -0.3)).mul(0.35).add(0.75);
    const c = own.mul(face).mul(up.mul(0.75).add(0.45)).add(mix(own, vec3(1), 0.55).mul(edge.mul(0.65).add(up.pow(4).mul(0.3))));
    return vec4(fogged(c as unknown as V3, colours, ctx, float(0) as unknown as F), 1);
  })() as unknown as Node<'vec4'>;
  return m;
}
