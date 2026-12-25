/**
 * The dust at the tornado's foot and the storm cloud it hangs from, drawn the
 * way Bruno Simon draws his funnel: thin sheets round one middle, noise
 * stretched along the spin, flat tones and torn, hard edges. Nothing is a ball
 * and nothing is see-through, so it stays cheap.
 *
 * - The skirts of dust are torn like the beam of his altar (folio-2025,
 *   Areas/AltarArea.js; MIT): noise plus height, cut off above a line.
 * - The swirl on the ground is after the floor of three.js's
 *   webgpu_tsl_vfx_tornado example (MIT).
 * - The cloud comes down round the funnel in steps, and its rim is torn, as in
 *   Too Close (MIT-0, src/views/storm/atmosphere.ts).
 */
import { BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Mesh, MeshBasicNodeMaterial, Vector3, type Node, type Texture } from 'three/webgpu';
import { Fn, atan, attribute, cameraPosition, cos, float, log, max, mix, positionGeometry, positionWorld, renderGroup, sin, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { linear } from '../scene/palette';
import { HEIGHT, type Moment } from '../world/tornado';

const TAU = Math.PI * 2;
type F = Node<'float'>;
type V3 = Node<'vec3'>;
type V4 = Node<'vec4'>;
const col = (hex: number) => vec3(...linear(hex));

/** What the tornado and all its sheets share. */
export interface Whirl {
  time: F;
  /** 0..1: how far grown. */
  shown: F;
  lean: V3;
  streak: V3;
  flash: F;
  perlin: Texture;
  fogColor: V3;
  fogFactor: F;
}

/** Where the funnel's middle has swayed and leaned to at `y` (0 foot, 1 top): the cloud hangs on it. */
export const bend = (w: Whirl, y: F) => {
  const sway = vec2(sin(y.mul(5).sub(w.time.mul(1.3))), cos(y.mul(4).sub(w.time.mul(1.1)))).mul(y.mul(3.2));
  return w.lean.xz.mul(y.pow(1.4)).add(sway) as unknown as Node<'vec2'>;
};

/** A hard cut one pixel or so wide. */
export const cut = (edge: number, x: F): F => {
  const w = x.fwidth().clamp(0.006, 0.06);
  return smoothstep(float(edge).sub(w), float(edge).add(w), x) as unknown as F;
};

/** Three sheets of dust: radius at the foot and the top, height, noise round it, spin, seed, tone. */
const SKIRTS = [
  [25, 34, 23, 4, 0.085, 0.2, 0.92],
  [30, 45, 14.5, 5, 0.065, 0.6, 1.06],
  [36, 57, 8, 6, 0.05, 0.9, 1.18],
] as const;
/** The sheets of cloud: radii, heights, how it rises, streaks along and across, spin, seed. */
const CLOUDS = [
  [15, 92, 43, 72, 0.5, 1.7, 0.6, 0.03, 0.7],
  [30, 165, 68, 88, 0.6, 1.5, 0.55, 0.018, 0.1],
  [20, 285, 84, 106, 0.7, 1.3, 0.5, 0.01, 0.4],
] as const;
/** Columns round the dust, and the radii the land is measured at. */
const COLUMNS = 48;
/** Frames between two looks at the ground its skirts lie on. */
const DRAPE_EVERY = 4;
const RINGS = [24, 32, 42, 56, 74] as const;

interface Sheet {
  rows: number;
  columns: number;
  /** x, y, z and any number of further values for column angle a and row v (0..1). */
  at: (a: number, v: number) => { p: readonly [number, number, number]; r: number };
  one: readonly [number, number, number, number];
  two: (v: number) => readonly [number, number, number, number];
}

/** Sheets round one middle in one geometry, so they are one draw. */
function sheets(list: readonly Sheet[]): BufferGeometry & { radii: Float32Array; columns: Uint16Array } {
  const pos: number[] = [];
  const one: number[] = [];
  const two: number[] = [];
  const radii: number[] = [];
  const cols: number[] = [];
  const index: number[] = [];
  for (const s of list) {
    const first = pos.length / 3;
    for (let j = 0; j <= s.rows; j++)
      for (let i = 0; i <= s.columns; i++) {
        const { p, r } = s.at((i / s.columns) * TAU, j / s.rows);
        pos.push(...p);
        one.push(...s.one);
        two.push(...s.two(j / s.rows));
        radii.push(r);
        cols.push(i % s.columns);
      }
    for (let j = 0; j < s.rows; j++)
      for (let i = 0; i < s.columns; i++) {
        const k = first + j * (s.columns + 1) + i;
        index.push(k, k + 1, k + s.columns + 1, k + 1, k + s.columns + 2, k + s.columns + 1);
      }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('one', new BufferAttribute(new Float32Array(one), 4));
  g.setAttribute('two', new BufferAttribute(new Float32Array(two), 4));
  g.setIndex(index);
  return Object.assign(g, { radii: new Float32Array(radii), columns: new Uint16Array(cols) });
}

export class TornadoSmoke {
  readonly meshes: readonly Mesh[];
  /** How far out its cloud reaches, 0..1. */
  readonly spread = uniform(1).setGroup(renderGroup);
  readonly dust = uniform(new Color(0xffffff)).setGroup(renderGroup);
  private readonly jeep = uniform(new Vector3()).setGroup(renderGroup);
  private readonly draped: { land: BufferAttribute; radii: Float32Array; columns: Uint16Array }[] = [];
  private readonly heights = new Float32Array(COLUMNS * RINGS.length);

  /** Its `dust` goes with the nearest tornado; every one of them has a `cloud`. */
  constructor(private readonly w: Whirl, part: 'dust' | 'cloud', few: boolean) {
    const p = (x: F, y: F) => texture(w.perlin, vec2(x, y)).r as unknown as F;
    this.meshes = part === 'cloud' ? [this.cloud(p, few)] : [this.skirts(p, few), this.sleeve(p), this.swirl(p)];
    for (const m of this.meshes) {
      m.frustumCulled = false;
      m.layers.set(1);
    }
  }

  private material(): MeshBasicNodeMaterial {
    const m = new MeshBasicNodeMaterial({ side: DoubleSide });
    m.fog = false;
    return m;
  }

  /** Lets it lie on the land: a height for every point, measured each frame. */
  private drape(g: ReturnType<typeof sheets>): F {
    const land = new BufferAttribute(new Float32Array(g.radii.length), 1);
    land.setUsage(DynamicDrawUsage);
    g.setAttribute('land', land);
    this.draped.push({ land, radii: g.radii, columns: g.columns });
    return attribute('land', 'float') as unknown as F;
  }

  /** 0..1: torn open near the camera, and between it and the jeep, so you always see where you drive. */
  private opened(): F {
    const eye = cameraPosition;
    const way = this.jeep.sub(eye);
    const along = positionWorld.sub(eye).dot(way).div(max(way.dot(way), 0.01)).clamp(0, 1);
    const off = positionWorld.sub(eye.add(way.mul(along))).length();
    return max(smoothstep(26, 8, positionWorld.sub(eye).length()).mul(0.6), smoothstep(9, 3, off)) as unknown as F;
  }

  private skirts(p: (x: F, y: F) => F, few: boolean): Mesh {
    const { time: t } = this.w;
    const g = sheets(
      SKIRTS.slice(0, few ? 2 : 3).map(([r0, r1, tall, round, spin, seed, tone]) => ({
        rows: 6, columns: COLUMNS, one: [round, spin, seed, tone], two: v => [r0, r1, tall, v],
        at: a => ({ p: [Math.cos(a), 0, Math.sin(a)], r: r0 }),
      })),
    );
    const land = this.drape(g);
    const one = attribute('one', 'vec4') as unknown as V4;
    const two = attribute('two', 'vec4') as unknown as V4;
    const m = this.material();
    m.positionNode = Fn(() => {
      const v = two.w;
      const a = atan(positionGeometry.z, positionGeometry.x);
      const r = two.x.add(two.y.sub(two.x).mul(v.pow(1.6))).add(sin(a.mul(5).add(t.mul(one.y).mul(20)).add(v.mul(3))).mul(1.3));
      return vec3(positionGeometry.x.mul(r), land.sub(1.2).add(v.mul(two.z.add(1.2))), positionGeometry.z.mul(r));
    })() as unknown as V3;
    m.outputNode = Fn(() => {
      const a = atan(positionGeometry.z, positionGeometry.x).div(TAU);
      const [round, spin, seed, tone] = [one.x.round(), one.y, one.z, one.w];
      const v = two.w;
      const n = p(a.mul(round).add(v.mul(1.3)).add(t.mul(spin)).add(seed) as unknown as F, v.mul(0.42).sub(t.mul(0.1)).add(seed) as unknown as F).mul(0.68)
        .add(p(a.mul(round).mul(3).add(v.mul(3.2)).add(t.mul(spin).mul(2.4)).add(seed) as unknown as F, v.mul(1.1).sub(t.mul(0.22)).add(seed) as unknown as F).mul(0.32));
      const e = n.mul(0.95).add(v.mul(0.7)).add(this.opened().mul(0.75)).toVar();
      const [mid, dark] = [cut(0.566, e as unknown as F).toVar(), cut(0.726, e as unknown as F).toVar()];
      e.greaterThan(mix(0.1, 0.82, this.w.shown)).discard();
      const c = this.dust.mul(tone).toVar();
      c.assign(mix(c.mul(mix(1, 0.68, mid)), this.dust.mul(tone).mul(0.42), dark));
      c.addAssign(this.w.streak.mul(v).mul(0.22));
      return vec4(mix(c, this.w.fogColor, this.w.fogFactor.mul(0.8)), 1);
    })() as unknown as V4;
    return new Mesh(g, m);
  }

  /** Dust drawn up round the lower half of the funnel. */
  private sleeve(p: (x: F, y: F) => F): Mesh {
    const g = sheets([{ rows: 14, columns: COLUMNS, one: [0, 0, 0, 0], two: v => [v, 0, 0, 0], at: (a, v) => ({ p: [Math.cos(a), v * 0.5, Math.sin(a)], r: 0 }) }]);
    const t = this.w.time.mul(0.15);
    const m = this.material();
    m.positionNode = Fn(() => {
      const y = positionGeometry.y;
      const a = atan(positionGeometry.z, positionGeometry.x);
      const r = y.sub(0.4).mul(1.7).pow(2).mul(0.95).add(0.22).add(sin(y.sub(t.mul(2)).mul(20).add(a.mul(2))).mul(0.045)).mul(38 * 1.16);
      const off = bend(this.w, y as unknown as F);
      return vec3(positionGeometry.x.mul(r).add(off.x), y.mul(HEIGHT), positionGeometry.z.mul(r).add(off.y));
    })() as unknown as V3;
    m.outputNode = Fn(() => {
      const a = atan(positionGeometry.z, positionGeometry.x).div(TAU);
      const v = positionGeometry.y;
      const n = p(a.mul(3).add(v.mul(3)).add(t.mul(2.7)) as unknown as F, v.mul(0.9).sub(t.mul(1.1)) as unknown as F).mul(0.6)
        .add(p(a.mul(8).add(v.mul(8)).add(t.mul(5.6)) as unknown as F, v.mul(2).sub(t.mul(1.4)) as unknown as F).mul(0.4));
      const e = n.sub(v.mul(0.5)).sub(0.46).sub(this.opened().mul(0.5)).sub(this.w.shown.oneMinus()).toVar();
      const light = cut(0.055, e as unknown as F).toVar();
      e.lessThan(0).discard();
      return vec4(mix(mix(this.dust.mul(0.5), this.dust, light), this.w.fogColor, this.w.fogFactor.mul(0.8)), 1);
    })() as unknown as V4;
    return new Mesh(g, m);
  }

  /** Dust drawn in over the ground from all round. */
  private swirl(p: (x: F, y: F) => F): Mesh {
    const [r0, r1] = [RINGS[0], RINGS[RINGS.length - 1]!];
    const g = sheets([{ rows: 6, columns: COLUMNS, one: [0, 0, 0, 0], two: () => [0, 0, 0, 0], at: (a, v) => {
      const r = r0 + (r1 - r0) * v;
      return { p: [Math.cos(a) * r, 0.38, Math.sin(a) * r], r };
    } }]);
    const land = this.drape(g);
    const { time: t } = this.w;
    const m = this.material();
    m.positionNode = positionGeometry.add(vec3(0, land, 0)) as unknown as V3;
    m.outputNode = Fn(() => {
      const a = atan(positionGeometry.z, positionGeometry.x).div(TAU);
      const r = positionGeometry.xz.length();
      const l = log(r.div(r0));
      const s = r.sub(r0).div(r1 - r0).clamp(0, 1);
      const n = p(a.mul(3).sub(l.mul(1.6)).add(t.mul(0.06)) as unknown as F, l.mul(0.9).add(t.mul(0.1)) as unknown as F).mul(0.6)
        .add(p(a.mul(7).sub(l.mul(3.4)).add(t.mul(0.13)) as unknown as F, l.mul(2.2).add(t.mul(0.2)) as unknown as F).mul(0.4));
      // It does not hang down cliffs or climb walls.
      const steep = smoothstep(9, 20, land.abs());
      n.sub(s.pow(1.5).mul(0.32)).sub(0.44).sub(steep).sub(this.w.shown.oneMinus()).lessThan(0).discard();
      // The light of the funnel lies on it.
      const c = this.dust.mul(1.05).add(this.w.streak.mul(s.oneMinus().pow(2)).mul(0.5));
      return vec4(mix(c, this.w.fogColor, this.w.fogFactor.mul(0.8)), 1);
    })() as unknown as V4;
    return new Mesh(g, m);
  }

  private cloud(p: (x: F, y: F) => F, few: boolean): Mesh {
    const { time: t, shown, streak, flash } = this.w;
    const g = sheets(
      CLOUDS.filter((_, i) => !few || i !== 1).map(([r0, r1, y0, y1, rise, along, across, spin, seed]) => ({
        rows: 12, columns: 64, one: [along, across, spin, seed],
        two: v => [(r0 * (r1 / r0) ** v - r0) / (r1 - r0), 0, 0, 0],
        at: (a, v) => {
          // Rows closer together near the middle, where it curves.
          const r = r0 * (r1 / r0) ** v;
          return { p: [Math.cos(a) * r, y0 + (y1 - y0) * ((r - r0) / (r1 - r0)) ** rise, Math.sin(a) * r], r };
        },
      })),
    );
    const one = attribute('one', 'vec4') as unknown as V4;
    const s = (attribute('two', 'vec4') as unknown as V4).x;
    const m = this.material();
    m.positionNode = Fn(() => {
      const a = atan(positionGeometry.z, positionGeometry.x);
      const wave = sin(a.mul(3).add(log(positionGeometry.xz.length()).mul(5)).add(t.mul(one.z).mul(8))).mul(3);
      const off = bend(this.w, positionGeometry.y.div(HEIGHT).min(1) as unknown as F);
      return positionGeometry.add(vec3(off.x, wave, off.y));
    })() as unknown as V3;
    m.outputNode = Fn(() => {
      const [along, across, spin, seed] = [one.x, one.y, one.z, one.w];
      const a = atan(positionGeometry.z, positionGeometry.x).div(TAU);
      const r = positionGeometry.xz.length();
      // A log spiral: the streaks keep their shape at every radius.
      const l = log(r.div(30));
      const n1 = p(a.mul(2).sub(l.mul(along)).add(t.mul(spin)).add(seed) as unknown as F, l.mul(across).add(t.mul(spin).mul(0.6)).add(seed) as unknown as F);
      const n2 = p(a.mul(6).sub(l.mul(along).mul(3)).add(t.mul(spin).mul(2.1)).add(seed) as unknown as F, l.mul(across).mul(2.6).add(t.mul(spin).mul(1.7)) as unknown as F);
      const n = n1.mul(0.65).add(n2.mul(0.35)).toVar();
      const rag = p(a.mul(2).sub(l.mul(0.8)).add(t.mul(spin)) as unknown as F, seed.add(t.mul(0.004)) as unknown as F);
      const rim = n.mul(0.45).add(rag.mul(0.55)).sub(smoothstep(0.4, 1, s.div(this.spread)).mul(0.62)).sub(0.12).sub(shown.oneMinus()).sub(this.opened()).toVar();
      const [low, mid, glow] = [cut(0.447, n as unknown as F).toVar(), cut(0.557, n as unknown as F).toVar(), cut(0.507, n as unknown as F).toVar()];
      rim.lessThan(0).discard();
      const c = mix(col(0x20163f), col(0x3a2a6b), low).toVar();
      c.assign(mix(c, col(0x5b479b), mid));
      // Its torn lip catches a little light; far off that would only sparkle.
      const near = smoothstep(260, 160, positionWorld.sub(cameraPosition).length());
      c.assign(mix(c, col(0x8d78c9), smoothstep(0.03, 0.022, rim).mul(smoothstep(0.3, 0.5, s.div(this.spread))).mul(near)));
      // The funnel lights the streaks round it, and lightning the sheets from inside.
      c.addAssign(streak.mul(smoothstep(58, 16, r)).mul(glow).mul(0.75));
      c.addAssign(vec3(0.24, 0.2, 0.52).mul(flash).mul(mid.mul(0.75).add(low.mul(0.25))));
      return vec4(mix(c, this.w.fogColor, this.w.fogFactor.mul(0.75)), 1);
    })() as unknown as V4;
    return new Mesh(g, m);
  }

  private frame = 0;

  /** Every frame it is about. `foot`: the height its meshes stand at. */
  place(m: Moment, foot: number, jeep: { x: number; y: number; z: number }, height: (x: number, z: number) => number): void {
    this.jeep.value.set(jeep.x, jeep.y, jeep.z);
    for (const mesh of this.meshes) mesh.position.set(m.x, foot, m.z);
    // The ground under it hardly changes in a few frames, and asking for its height is the dear part.
    if (!this.draped.length || this.frame++ % DRAPE_EVERY) return;
    for (let i = 0; i < COLUMNS; i++) {
      const a = (i / COLUMNS) * TAU;
      RINGS.forEach((r, k) => (this.heights[k * COLUMNS + i] = height(m.x + Math.cos(a) * r, m.z + Math.sin(a) * r) - foot));
    }
    for (const { land, radii, columns } of this.draped) {
      for (let i = 0; i < radii.length; i++) land.setX(i, this.heightAt(columns[i]!, radii[i]!));
      land.needsUpdate = true;
    }
  }

  private heightAt(column: number, r: number): number {
    let k = 0;
    while (k < RINGS.length - 2 && r > RINGS[k + 1]!) k++;
    const f = Math.min(1, Math.max(0, (r - RINGS[k]!) / (RINGS[k + 1]! - RINGS[k]!)));
    return this.heights[k * COLUMNS + column]! * (1 - f) + this.heights[(k + 1) * COLUMNS + column]! * f;
  }
}
