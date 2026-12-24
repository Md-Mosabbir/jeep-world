/**
 * Shows the castles round the jeep. The nearest one is drawn in full, drawn up
 * over many frames as the jeep comes nearer; the others, and that one until it
 * is ready, stand as plain ones with the same outline, seen from far beyond the
 * built ground. One draw call for a castle and one for all its moving parts.
 */
import { BufferGeometry, Mesh, Vector3, Vector4, type Group, type Node, type PerspectiveCamera, type Texture } from 'three/webgpu';
import { attribute, float, fract, renderGroup, step, uniform } from 'three/tsl';
import type { CastleTraps } from '../effects/castle-traps';
import { castleSteps, buildCastle } from '../world/castle/build';
import { planCastle, type CastlePlan } from '../world/castle/plan';
import { trapShapes, trapSteps } from '../world/castle/trap-shapes';
import { trapState } from '../world/castle/traps';
import { STRUCTURE_CELL, type Sites, type Structure } from '../world/sites';
import { isCastle } from '../world/structures';
import { castleMaterial, type PartUniforms } from './castle-material';
import { MAIN_VIEW_LAYER, MAP_LAYER, type ShadingContext } from './foliage';

/** Castles are seen from this far (m), drawn in full within FULL, and forgotten beyond FAR + 60. */
const FAR = 480;
const FULL = 230;
/** Moving parts are shown within this (m). */
const MOVING = 170;
/** Time a frame may spend on drawing one up (ms). */
const BUDGET = 1.6;
/** Room for moving parts; no castle has more. */
const PARTS = 40;

interface Seen {
  site: Structure;
  plan: CastlePlan;
  far: Mesh;
}

export interface CastlesOptions {
  sites: Sites;
  seed: number;
  group: Group;
  shading: ShadingContext;
  night: Node<'float'>;
  perlin: Texture;
  time: Node<'float'>;
  shadows: boolean;
  traps: CastleTraps;
}

export class Castles {
  private readonly seen = new Map<string, Seen>();
  /** Squares still to be looked into, nearest first. */
  private queue: [number, number][] = [];
  private i = Number.NaN;
  private j = Number.NaN;
  private readonly full: Mesh;
  private readonly moving: Mesh;
  private near: Seen | null = null;
  /** Drawing up the full castle, and before that any plain ones. */
  private work: Generator<void, void> | null = null;
  private plain: Generator<void, void> | null = null;
  private first: number[] = [];
  private readonly parts: PartUniforms = { place: [], turn: [], warn: [] };
  private readonly jeep = uniform(new Vector4()).setGroup(renderGroup);
  private readonly snow = uniform(0).setGroup(renderGroup);
  private readonly hot = uniform(0).setGroup(renderGroup);
  private readonly screen = new Vector3();
  private readonly materials;

  constructor(private readonly o: CastlesOptions) {
    for (let k = 0; k < PARTS; k++) {
      this.parts.place.push(new Vector4(0, -500, 0, 1));
      this.parts.turn.push(new Vector4(0, 0, 0, 1));
      this.parts.warn.push(new Vector4());
    }
    const same = { shading: o.shading, night: o.night, perlin: o.perlin, time: o.time, jeep: this.jeep as unknown as Node<'vec4'> };
    const told = attribute<'float'>('part', 'float');
    this.materials = {
      still: castleMaterial({ ...same, snow: fract(told).sub(0.1).div(0.8).clamp(0, 1) as unknown as Node<'float'>, hot: step(float(1.5), told) as unknown as Node<'float'> }, null),
      moving: castleMaterial({ ...same, snow: this.snow as unknown as Node<'float'>, hot: this.hot as unknown as Node<'float'> }, this.parts),
    };
    this.full = this.mesh(this.materials.still);
    this.moving = this.mesh(this.materials.moving);
    // A stand-in with every attribute, so the shaders are made at the start and not on the road.
    const plan = planCastle({ kind: 'castle', x: 0, z: 0 }, 1);
    this.full.geometry = buildCastle(plan, false).geometry();
    this.moving.geometry = trapShapes(plan).mesher.geometry();
    for (const m of [this.full, this.moving]) {
      m.position.y = -5000;
      m.frustumCulled = false;
      m.visible = true;
    }
  }

  private mesh(material: Mesh['material']): Mesh {
    const m = new Mesh(new BufferGeometry(), material);
    m.castShadow = this.o.shadows;
    m.receiveShadow = true;
    m.layers.set(MAIN_VIEW_LAYER);
    this.o.group.add(m);
    return m;
  }

  /** For the stats and the tests. */
  get counts(): { castles: number; full: boolean; triangles: number } {
    const size = (m: Mesh) => (m.geometry.index?.count ?? 0) / 3;
    return { castles: this.seen.size, full: !!this.near && !this.work, triangles: this.near ? size(this.full) + size(this.moving) : 0 };
  }

  /** The seen castle nearest to a place. */
  nearest(x: number, z: number): Seen | null {
    let best: Seen | null = null;
    let least = Infinity;
    for (const s of this.seen.values()) {
      const d = Math.hypot(s.site.x - x, s.site.z - z);
      if (d < least) (least = d), (best = s);
    }
    return best;
  }

  /** Every frame, before the jeep moves. `time` is the clock everyone shares (s). */
  step(time: number, dt: number, x: number, z: number): void {
    const until = performance.now() + BUDGET;
    if (!this.plain) this.look(x, z);
    while (this.plain && performance.now() < until) if (this.plain.next().done) this.plain = null;
    const near = this.nearest(x, z);
    const d = near ? Math.hypot(near.site.x - x, near.site.z - z) : Infinity;
    if (this.near && (this.near !== near || d > FULL + 40)) this.leave();
    if (near && !this.near && d < FULL) this.approach(near);
    while (this.work && performance.now() < until) if (this.work.next().done) this.work = null;
    this.o.traps.step(time, dt, near && d < FULL ? { plan: near.plan, place: near.site } : null);
    if (this.moving.visible && this.near) this.pose(time);
    if (this.near && !this.work) this.moving.visible = d < MOVING;
  }

  /** After the camera is placed: where the hole in front of the jeep opens (never in films). */
  see(camera: PerspectiveCamera, x: number, y: number, z: number, open = true): void {
    if (!this.near) return;
    const p = this.screen.set(x, y + 0.5, z);
    const far = camera.position.distanceTo(p);
    const { x: cx, z: cz } = this.near.site;
    p.project(camera);
    this.jeep.value.set(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5, far, open && Math.hypot(x - cx, z - cz) < 58 ? 1 : 0);
  }

  /** Does all there is to do at once, for a jump to somewhere else. */
  finish(x: number, z: number): void {
    do {
      this.look(x, z);
      while (this.plain && !this.plain.next().done);
      this.plain = null;
    } while (this.queue.length);
    this.step(Date.now() / 1000, 0, x, z);
    while (this.work && !this.work.next().done);
    this.work = null;
  }

  /** Looks into one more square round the jeep. */
  private look(x: number, z: number): void {
    const [i, j] = [Math.floor(x / STRUCTURE_CELL), Math.floor(z / STRUCTURE_CELL)];
    if (i !== this.i || j !== this.j) {
      [this.i, this.j] = [i, j];
      this.queue = [];
      const r = Math.ceil(FAR / STRUCTURE_CELL);
      for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) this.queue.push([i + a, j + b]);
      this.queue.sort((p, q) => Math.hypot(p[0] - i, p[1] - j) - Math.hypot(q[0] - i, q[1] - j));
      for (const [key, s] of this.seen) if (Math.hypot(s.site.x - x, s.site.z - z) > FAR + STRUCTURE_CELL) this.forget(key, s);
    }
    const next = this.queue.shift();
    if (!next) return;
    const site = this.o.sites.structureIn(...next);
    const key = next.join();
    if (site && isCastle(site.kind) && !this.seen.has(key)) this.plain = this.raise(key, site);
  }

  /** A plain castle for the distance. */
  private *raise(key: string, site: Structure): Generator<void, void> {
    const plan = planCastle(site, this.o.seed);
    const steps = castleSteps(plan, false);
    let step = steps.next();
    while (!step.done) {
      yield;
      step = steps.next();
    }
    const far = this.mesh(this.materials.still);
    far.geometry = step.value.geometry();
    stand(far, site);
    this.show(far, true);
    this.seen.set(key, { site, plan, far });
  }

  /** The plain castle: seen by everything, or only by the minimap once the full one stands there. */
  private show(far: Mesh, whole: boolean): void {
    far.layers.set(whole ? 0 : MAP_LAYER);
  }

  private approach(s: Seen): void {
    this.near = s;
    this.work = this.drawUp(s);
  }

  private *drawUp(s: Seen): Generator<void, void> {
    const steps = castleSteps(s.plan, true);
    let step = steps.next();
    while (!step.done) {
      yield;
      step = steps.next();
    }
    yield;
    const still = step.value.geometry();
    yield;
    const { mesher, first } = yield* trapSteps(s.plan);
    yield;
    const moving = mesher.geometry();
    this.first = first;
    this.snow.value = s.plan.colours.snow;
    this.hot.value = s.plan.colours.hot ? 1 : 0;
    this.put(this.moving, moving, s.site);
    this.pose(Date.now() / 1000);
    yield;
    this.put(this.full, still, s.site);
    this.show(s.far, false);
  }

  private put(m: Mesh, g: BufferGeometry, site: Structure): void {
    m.geometry.dispose();
    m.geometry = g;
    stand(m, site);
    m.visible = true;
    // Its parts swing and rise, so it is always drawn while near.
    m.frustumCulled = m === this.full;
  }

  private leave(): void {
    if (this.near) this.show(this.near.far, true);
    this.near = null;
    this.work = null;
    this.full.visible = this.moving.visible = false;
  }

  private pose(time: number): void {
    const { plan } = this.near!;
    const { place, turn, warn } = this.parts;
    const m = plan.mirror;
    plan.traps.forEach((trap, i) => {
      const at = this.first[i];
      if (at === undefined) return;
      const s = trapState(trap, time);
      place[at]!.set(0, 0, 0, 1);
      turn[at]!.set(0, 0, 0, 1);
      warn[at]!.x = s.warn;
      s.parts.forEach((p, k) => {
        const n = at + 1 + k;
        place[n]!.set(p.at[0] * m, p.at[1], p.at[2], p.stretch);
        turn[n]!.set(p.turn[0], p.turn[1] * m, p.turn[2] * m, p.turn[3]);
        warn[n]!.x = s.warn;
      });
    });
  }

  private forget(key: string, s: Seen): void {
    if (this.near === s) this.leave();
    s.far.removeFromParent();
    s.far.geometry.dispose();
    this.seen.delete(key);
  }

  dispose(): void {
    for (const [key, s] of [...this.seen]) this.forget(key, s);
    for (const m of [this.full, this.moving]) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    this.materials.still.dispose();
    this.materials.moving.dispose();
    this.o.traps.dispose();
  }
}

function stand(m: Mesh, s: Structure): void {
  m.position.set(s.x, s.level, s.z);
  m.rotation.y = s.yaw;
  m.updateMatrixWorld();
}
