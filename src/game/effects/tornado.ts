/**
 * The tornado. The funnel is Bruno Simon's (folio-2025, VisualTornado.js and
 * Tornado.js; MIT): a twisted, open cylinder whose skin is two scrolling
 * noises, glowing streaks with dark ones cut hard into them, under a storm sky
 * of his colours. Round it, after Too Close (MIT-0): it leans the way it will
 * turn (src/storm/path.ts), farm things go round in it
 * (src/views/land/debris.ts), and a line of broken strokes on the ground shows
 * where it takes you (src/views/storm/ring.ts). Its dust and the storm cloud it
 * hangs from are in tornado-smoke.ts. Streaks in the colours of the land are ours.
 *
 * Several can be about at once. Each has its funnel and its cloud; the dust, the
 * lightning, the flying things and the ring go with the nearest one only.
 *
 * With no tornado about, nothing here is drawn or worked out.
 */
import { BoxGeometry, Color, CylinderGeometry, DoubleSide, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial, Quaternion, Euler, Vector3, type Vector4, type Group, type Node, type Texture } from 'three/webgpu';
import { Fn, PI, atan, attribute, cos, max, mix, positionLocal, renderGroup, sin, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';

import { defaultMaterial, type ShadingContext } from '../scene/foliage';
import { hash2 } from '../scene/hash';
import { linear } from '../scene/palette';
import type { PhysicsWorld } from '../physics/physics-world';
import { BIOMES, type Biome } from '../world/biomes';
import { DOOM, GRAB, HEIGHT, LIFE, PACE, PULL, leanShare, momentOf, tornadoesNear, radiusAt, type Moment, type Track } from '../world/tornado';
import { TornadoGrip, type Flyer, type GripEvent } from './tornado-grip';
import { TornadoBolts } from './tornado-bolts';
import { TornadoSmoke, bend, type Whirl } from './tornado-smoke';
import { LOOT } from './tornado-shapes';

/** Its streaks in each land. The meadow's red is his. */
const STREAKS: Record<Biome, number> = {
  meadow: 0xff544d, glowwood: 0x35ffc4, badlands: 0xff7a2e, desert: 0xffb03a, snow: 0x7fd4ff, blossom: 0xff6fb5, jade: 0x3dffa0,
  hollow: 0xb06bff, ember: 0xff3d22, cinder: 0xff6a1f, cloudsea: 0xffd45c, hayfield: 0xffc22e, hushwood: 0xcfd8ff,
};
const GLOW = 2.1;
const STROKES = 30;
/** The storm sky is full this near (m), and gone this far. */
const SKY = [130, 400] as const;
/** Heard, pointed at and warned of from this near (m): the ones further off only stand there. */
const HEARD = 450;
/** Seconds between two warnings, at the least. */
const QUIET = 40;
/** Its cloud covers the sky this near (m); from this far it is only a cap, so the day stays bright. */
const CLOUD = { near: 170, far: 430, cap: 0.36 } as const;
/** Dust, ring and flying things are drawn from this near (m). */
const DETAIL = 700;
/** Another has to be this much nearer to take over from the nearest one (m). */
const NEARER = 40;

export interface TornadoLand {
  readonly seed: number;
  height(x: number, z: number): number;
  roadX(z: number): number;
  biomes(x: number, z: number): Record<Biome, number>;
}

/** For the arrow on the screen. */
export interface TornadoView {
  metres: number;
  /** Clockwise from straight ahead (radians). */
  bearing: number;
  /** 0..1: how hard it pulls. */
  near: number;
  growing: boolean;
  /** Too late: neither brakes nor boost help. */
  doomed: boolean;
}

/** One of the tornadoes about: its funnel, its cloud and how much of it shows. */
class Column {
  track: Track | null = null;
  moment: Moment | null = null;
  distance = Infinity;
  strength = 0;
  readonly shown = uniform(0).setGroup(renderGroup);
  readonly streak = uniform(new Color(0xff544d)).setGroup(renderGroup);
  readonly lean = uniform(new Vector3()).setGroup(renderGroup);
  readonly flash = uniform(0).setGroup(renderGroup);
}
interface Drawn {
  funnel: Mesh;
  cloud: TornadoSmoke;
  meshes: readonly Mesh[];
}
const same = (a: Track, b: Track) => a.start === b.start && a.middle === b.middle && a.aside === b.aside;

const _m = new Matrix4();
const _q = new Quaternion();
const _e = new Euler();
const _p = new Vector3();
const _s = new Vector3();
const _c = new Color();

const skewed = (at: Node<'vec2'>, across: number, along: number) => vec2(at.x.sub(at.y).mul(across), at.y.mul(along)) as unknown as Node<'vec2'>;

export class Tornado {
  readonly meshes: readonly Mesh[];
  private readonly detail: readonly Mesh[];
  readonly grip: TornadoGrip;
  /** Seconds, the same for everyone. */
  clock: () => number = () => Date.now() / 1000;
  /** In a race there are many more along the road. */
  race = false;
  /** Called with words to show the player. */
  say: (text: string) => void = () => {};
  /** The nearest one now. */
  moment: Moment | null = null;
  distance = Infinity;
  /** How much of the storm is over the jeep, 0..1. */
  storm = 0;
  private readonly columns: Column[];
  private readonly drawn: Drawn[];
  private nearest: Column | null = null;
  private called: Track | null = null;
  private strength = 0;
  private spin = 0;
  private told: Track | null = null;
  private quiet = 0;
  private readonly time = uniform(0).setGroup(renderGroup);
  private readonly shown = uniform(0).setGroup(renderGroup);
  private readonly streak = uniform(new Color(0xff544d)).setGroup(renderGroup);
  private readonly lean = uniform(new Vector3()).setGroup(renderGroup);
  private readonly heat = uniform(1).setGroup(renderGroup);
  /** Lightning lights the cloud from inside, 0..1. */
  readonly flash = uniform(0).setGroup(renderGroup);
  private readonly smoke: TornadoSmoke;
  readonly bolts: TornadoBolts;
  private readonly strokes: InstancedMesh;
  private readonly loot: InstancedMesh[];

  constructor(
    private readonly land: TornadoLand,
    physics: Pick<PhysicsWorld, 'eachStep'>,
    private readonly jeep: Flyer & { readonly travelHeading: number },
    group: Group,
    shading: ShadingContext,
    perlin: Texture,
    fogColor: Node<'vec3'>,
    fogFactor: Node<'float'>,
    /** Share of the flying things that are drawn; below 1 the cloud and dust have fewer sheets, too. */
    plenty: number,
    onGrip: (e: GripEvent) => void,
  ) {
    this.grip = new TornadoGrip(physics, jeep, land, onGrip);
    const few = plenty < 1;
    const shared = { time: this.time, perlin, fogColor, fogFactor };
    this.columns = Array.from({ length: few ? 2 : 3 }, () => new Column());
    this.drawn = this.columns.map(({ shown, lean, streak, flash }) => {
      const own = { ...shared, shown, lean, streak, flash } as unknown as Whirl;
      const funnel = this.makeFunnel(own, perlin, fogColor, fogFactor);
      const cloud = new TornadoSmoke(own, 'cloud', few);
      return { funnel, cloud, meshes: [funnel, ...cloud.meshes] };
    });
    const whirl = { ...shared, shown: this.shown, lean: this.lean, streak: this.streak, flash: this.flash } as unknown as Whirl;
    this.smoke = new TornadoSmoke(whirl, 'dust', few);
    this.bolts = new TornadoBolts(whirl, few);
    const line = new MeshBasicNodeMaterial();
    line.fog = false;
    line.colorNode = this.streak.mul(this.heat) as unknown as Node<'vec3'>;
    this.strokes = this.many(new BoxGeometry(0.8, 0.1, 1), line, STROKES);
    const material = defaultMaterial(shading, { colorNode: attribute('color', 'vec3') as unknown as Node<'vec3'>, lightBounce: false });
    this.loot = LOOT.map(({ count, shape }) => this.many(shape(), material, Math.max(1, Math.round(count * plenty))));
    this.detail = [...this.smoke.meshes, ...this.bolts.meshes, this.strokes, ...this.loot];
    this.meshes = [...this.detail, ...this.drawn.flatMap(d => d.meshes)];
    for (const m of this.meshes) {
      m.frustumCulled = false;
      m.visible = false;
      group.add(m);
    }
    for (const m of [this.strokes, ...this.drawn.map(d => d.funnel)]) m.layers.set(1);
  }

  private many(g: ConstructorParameters<typeof InstancedMesh>[0], material: ConstructorParameters<typeof InstancedMesh>[1], count: number): InstancedMesh {
    return new InstancedMesh(g, material, count);
  }

  private makeFunnel(whirl: Whirl, perlin: Texture, fogColor: Node<'vec3'>, fogFactor: Node<'float'>): Mesh {
    const shape = new CylinderGeometry(1, 1, 1, 48, 28, true).translate(0, 0.5, 0);
    const m = new MeshBasicNodeMaterial({ transparent: true, side: DoubleSide, depthWrite: true });
    m.fog = false;
    // His clock runs at 0.15.
    const t = this.time.mul(0.15);
    m.positionNode = Fn(() => {
      const y = positionLocal.y;
      const a = atan(positionLocal.z, positionLocal.x);
      const r = y.sub(0.4).mul(1.7).pow(2).mul(0.95).add(0.22);
      // His ripples run up it.
      r.addAssign(sin(y.sub(t.mul(2)).mul(20).add(a.mul(2))).mul(0.045));
      const wide = r.mul(38);
      // It leans, and sways a little on the way up.
      const off = bend(whirl, y as unknown as Node<'float'>);
      return vec3(cos(a).mul(wide).add(off.x), y.mul(HEIGHT), sin(a).mul(wide).add(off.y));
    })() as unknown as Node<'vec3'>;
    m.outputNode = Fn(() => {
      const n = (speed: number, across: number, along: number, off: number) =>
        texture(perlin, skewed(uv().sub(t.mul(speed)).add(off) as unknown as Node<'vec2'>, across, along)).r.remap(0.45, 0.7);
      // Thick in the middle of its height, gone at both ends, and all of it gone as it fades.
      const y = uv().y.oneMinus().pow(1.35).oneMinus();
      const body = cos(y.mul(2).add(1).mul(PI)).add(whirl.shown.mul(4).sub(4)).toVar();
      // Never closed all over: his streaks show on the thick part too.
      const light = smoothstep(0, 0.4, n(1.1, 4, 0.5, 0).mul(n(0.7, 10, 2, 0)).add(body.min(0.42)));
      const dark = step(0.2, n(0.88, 3, 0.4, 0.5).mul(n(0.66, 8, 2, 0.5)).add(body.min(0.15)));
      const alpha = max(light, dark).toVar();
      alpha.lessThan(0.02).discard();
      // A landmark: the haze never takes all of it.
      const haze = fogFactor.mul(0.8);
      const glow = mix(whirl.streak.mul(GLOW), fogColor, haze.mul(0.45));
      const deep = mix(whirl.streak.mul(0.05).add(vec3(0.012, 0.008, 0.03)), fogColor, haze);
      return vec4(mix(glow, deep, dark), alpha);
    })() as unknown as Node<'vec4'>;
    const mesh = new Mesh(shape, m);
    mesh.renderOrder = 5;
    return mesh;
  }

  /** Calls one up now, this far off, on its way to the jeep: for a first look, films and tests. */
  summon(metres = 230): void {
    const now = this.clock();
    const side = Math.cos(this.jeep.travelHeading) < 0 ? -1 : 1;
    const way = side > 0 ? -1 : 1;
    this.called = { start: now, middle: this.jeep.z + side * metres + (way * PACE * LIFE) / 2, aside: 0, way, weave: [0, 0] };
  }

  /** What the arrow shows, or null with none near enough to mind. */
  get view(): TornadoView | null {
    const m = this.moment;
    if (!m || this.strength < 0.02 || (this.distance > HEARD && !this.grip.held)) return null;
    const { x, z, travelHeading } = this.jeep;
    return { metres: Math.max(0, this.distance - DOOM), bearing: travelHeading - Math.atan2(m.x - x, m.z - z), near: this.grip.near, doomed: this.grip.held || (this.distance < DOOM && this.grip.near > 0), growing: m.strength < 0.9 && this.strength < 0.9 };
  }

  /** Where it is to the right (1) or left (-1), for the ear. */
  get pan(): number {
    const v = this.view;
    return v ? Math.sin(v.bearing) * Math.min(1, v.metres / 25) : 0;
  }

  /** How loud it is here, 0..1. */
  get level(): number {
    return this.moment ? (this.strength / (1 + Math.max(0, this.distance - GRAB) / 70)) * Math.min(1, Math.max(0, (HEARD + 100 - this.distance) / 200)) : 0;
  }

  /** Every frame, before the jeep moves. */
  step(dt: number, driving: boolean): void {
    const { jeep, land } = this;
    const now = this.clock();
    if (this.called && now > this.called.start + LIFE) this.called = null;
    const about = tornadoesNear(land.seed, land, now, jeep.x, jeep.z, this.race).map(f => f.track);
    if (this.called) about.unshift(this.called);
    this.settle(about.slice(0, this.columns.length), now, dt);
    this.choose(dt);
    const near = this.nearest;
    this.moment = near?.moment ?? null;
    this.distance = near?.distance ?? Infinity;
    const far = this.distance;
    this.grip.on = driving && this.grips;
    this.grip.follow(this.moment && { ...this.moment, strength: Math.min(near!.strength, this.moment.strength) });
    const [full, none] = SKY;
    this.storm = this.moment ? this.strength * (1 - Math.min(1, Math.max(0, (far - full) / (none - full)))) : 0;
    this.quiet -= dt;
    if (near?.track && far < HEARD && near.strength > 0.05 && !(this.told && same(near.track, this.told))) {
      this.told = near.track;
      if (driving && this.quiet <= 0) this.say('Tornado coming. Stay out of its ring');
      this.quiet = QUIET;
    }
    this.time.value += dt;
    this.spin += dt;
    this.columns.forEach((c, i) => {
      for (const mesh of this.drawn[i]!.meshes) mesh.visible = !!c.moment;
      if (c.moment) this.drawColumn(c, this.drawn[i]!, dt);
    });
    const close = !!this.moment && far < DETAIL;
    for (const mesh of this.detail) mesh.visible = close;
    if (this.moment && close) this.drawDetail(this.moment, near!, dt);
  }
  /** Off before a race starts. */
  grips = true;

  /** Gives each tornado about a column and keeps it there until it has faded. */
  private settle(about: readonly Track[], now: number, dt: number): void {
    const { columns, jeep, land } = this;
    const held = this.grip.held ? this.nearest?.track : null;
    const wanted = held && !about.some(t => same(t, held)) ? [held, ...about.slice(0, -1)] : about;
    for (const t of wanted) {
      if (columns.some(c => c.track && same(c.track, t))) continue;
      const free = columns.find(c => !c.track);
      if (free) free.track = t;
    }
    for (const c of columns) {
      if (!c.track) continue;
      const { track } = c;
      const m = momentOf(track, land, now);
      const goal = wanted.some(t => same(t, track)) ? m.strength : 0;
      // Never there from one frame to the next, even when you drive up to one that has long been going.
      c.strength += Math.max(-dt, Math.min(dt * 0.6, goal - c.strength));
      c.moment = m;
      c.distance = Math.hypot(m.x - jeep.x, m.z - jeep.z);
      if (goal === 0 && c.strength <= 0.001) {
        c.strength = 0;
        c.track = c.moment = null;
        c.distance = Infinity;
      }
    }
  }

  /** Which one pulls, sounds and has the dust. The one that holds the jeep keeps it. */
  private choose(dt: number): void {
    const { nearest: old } = this;
    if (!(this.grip.held && old?.moment)) {
      let best: Column | null = old?.moment ? old : null;
      for (const c of this.columns) if (c.moment && c !== best && c.distance < (best ? best.distance - NEARER : Infinity)) best = c;
      if (best !== old) this.strength = 0;
      this.nearest = best;
    }
    // Its dust rises anew when another one takes over.
    const goal = this.nearest?.strength ?? 0;
    this.strength += Math.max(-dt, Math.min(dt * 0.9, goal - this.strength));
  }

  private drawColumn(c: Column, { funnel, cloud }: Drawn, dt: number): void {
    const { land } = this;
    const m = c.moment!;
    const foot = land.height(m.x, m.z) - 1.5;
    c.shown.value = c.strength;
    c.lean.value.set(m.leanX, 0, m.leanZ);
    c.flash.value = c === this.nearest ? this.flash.value : 0;
    funnel.position.set(m.x, foot, m.z);
    const open = Math.min(1, Math.max(0, (CLOUD.far - c.distance) / (CLOUD.far - CLOUD.near)));
    cloud.spread.value = CLOUD.cap + (1 - CLOUD.cap) * open;
    cloud.place(m, foot, this.jeep, (x, z) => land.height(x, z));
    const here = land.biomes(m.x, m.z);
    _c.setRGB(0, 0, 0);
    for (const b of BIOMES) if (here[b] > 0.01) {
      const [r, g, bl] = linear(STREAKS[b]);
      _c.r += r * here[b];
      _c.g += g * here[b];
      _c.b += bl * here[b];
    }
    c.streak.value.lerp(_c, Math.min(1, dt * 0.8 + (c.strength < 0.05 ? 1 : 0)));
  }

  private drawDetail(m: Moment, near: Column, dt: number): void {
    const { land } = this;
    const ground = land.height(m.x, m.z);
    this.shown.value = this.strength;
    this.lean.value.copy(near.lean.value);
    this.streak.value.copy(near.streak.value);
    // It burns up as you come to it, so the last metres are read off the ground.
    const close = Math.max(0, 1 - Math.max(0, this.distance - DOOM) / (PULL - DOOM));
    this.heat.value = 1.1 + 2.4 * close * close;
    this.placeLoot(m, ground);
    this.smoke.place(m, ground - 1.5, this.jeep, (x, z) => land.height(x, z));
    this.bolts.step(dt, m, ground - 1.5, (x, z) => land.height(x, z));
    this.placeStrokes(m);
  }

  /** The colour of the dust at its foot: pale smoke with some of the land in it, in the light there is. */
  setDust([r, g, b]: readonly number[], light: { x: number; y: number; z: number }): void {
    const lit = (c: number, smoke: number, l: number) => (smoke * 0.76 + c * 0.24) * Math.min(1.2, 0.35 + 0.6 * l);
    this.smoke.dust.value.setRGB(lit(r!, 0.98, light.x), lit(g!, 0.72, light.y), lit(b!, 0.7, light.z));
  }

  /** For the sky: from its top to the eye, how far over the eye the clouds are, and its clock. */
  overhead(eye: Vector3, into: Vector4): void {
    const m = this.moment;
    if (m) into.set(eye.x - m.x - m.leanX, 150 - Math.min(110, Math.max(-40, eye.y - this.land.height(m.x, m.z) + 1.5)), eye.z - m.z - m.leanZ, this.time.value);
  }

  private placeLoot(m: Moment, ground: number): void {
    LOOT.forEach(({ size }, k) => {
      const mesh = this.loot[k]!;
      for (let i = 0; i < mesh.count; i++) {
        const h = (n: number) => hash2(i * 5 + n, k * 31, 77);
        // Up through the funnel, thrown out at the top, and picked up at the foot again.
        const rise = (h(0) + this.spin * (0.028 + 0.03 * h(1))) % 1;
        const up = 2 + rise * HEIGHT * 0.86;
        const r = radiusAt(up) * (1.04 + 0.3 * h(2)) + 1.5;
        // Quicker where it is narrow, and the way his streaks turn.
        const a = h(3) * 6.283 - this.spin * (0.75 + 0.35 * h(1)) - rise * 9;
        const share = leanShare(up);
        const big = size * (0.8 + 0.5 * h(4)) * Math.min(1, rise * 9, (1 - rise) * 7) * strengthOf(this.strength);
        _p.set(m.x + m.leanX * share + Math.cos(a) * r, ground + up, m.z + m.leanZ * share + Math.sin(a) * r);
        _q.setFromEuler(_e.set(this.spin * (1.1 + h(1)) + h(3) * 6, -a, this.spin * (0.7 + h(2))));
        mesh.setMatrixAt(i, _m.compose(_p, _q, _s.setScalar(Math.max(0.001, big))));
      }
      mesh.instanceMatrix.needsUpdate = true;
    });
  }

  private frame = 0;
  private readonly under = new Float32Array(STROKES * 2);

  private placeStrokes(m: Moment): void {
    const { strokes, land } = this;
    // Only drawn where you could read them.
    strokes.visible = this.distance < 320;
    if (!strokes.visible) return;
    // The line nobody comes back over.
    const r = DOOM;
    const long = ((2 * Math.PI * r) / STROKES) * 0.62;
    const grown = strengthOf(this.strength);
    const ask = this.frame++ % 4 === 0;
    for (let i = 0; i < STROKES; i++) {
      const a = (i / STROKES) * Math.PI * 2 - this.spin * 0.34;
      const half = long / 2 / r;
      const [x0, z0] = [m.x + Math.cos(a - half) * r, m.z + Math.sin(a - half) * r];
      const [x1, z1] = [m.x + Math.cos(a + half) * r, m.z + Math.sin(a + half) * r];
      // As with its dust: the ground is asked for every few frames only.
      if (ask) (this.under[i * 2] = land.height(x0, z0)), (this.under[i * 2 + 1] = land.height(x1, z1));
      const [y0, y1] = [this.under[i * 2]!, this.under[i * 2 + 1]!];
      _p.set((x0 + x1) / 2, (y0 + y1) / 2 + 0.3, (z0 + z1) / 2);
      _m.lookAt(_s.set(x1, y1, z1), new Vector3(x0, y0, z0), UP);
      _q.setFromRotationMatrix(_m);
      strokes.setMatrixAt(i, _m.compose(_p, _q, _s.set(grown, grown, Math.hypot(x1 - x0, y1 - y0, z1 - z0) * grown + 0.001)));
    }
    strokes.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.grip.dispose();
    for (const m of this.meshes) {
      m.removeFromParent();
      m.geometry.dispose();
      (m.material as { dispose(): void }).dispose();
      if (m instanceof InstancedMesh) m.dispose();
    }
  }
}

const UP = new Vector3(0, 1, 0);
/** What is round the funnel grows in once the funnel shows. */
const strengthOf = (s: number) => Math.max(0.001, Math.min(1, (s - 0.25) / 0.6));
