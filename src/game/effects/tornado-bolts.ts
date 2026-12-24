/**
 * Lightning of the tornado: long bolts that run round its cloud, crawl down the
 * funnel and hit the ground, and embers that circle up it. The core of a bolt
 * is brighter than white, so the bloom gives it its glow; a soft edge of its
 * own keeps it glowing where the bloom rests.
 *
 * All bolts are one mesh. A bolt is worked out once, when it strikes.
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, Mesh, MeshBasicNodeMaterial, PlaneGeometry, SpriteNodeMaterial, type Node } from 'three/webgpu';
import { Fn, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cos, cross, float, instancedBufferAttribute, modelWorldMatrix, positionGeometry, sin, smoothstep, varying, vec2, vec3, vec4 } from 'three/tsl';
import { DOOM, HEIGHT, leanShare, radiusAt, type Moment } from '../world/tornado';
import { bend, type Whirl } from './tornado-smoke';

type F = Node<'float'>;
type P = [number, number, number];
const TAU = Math.PI * 2;
/** Bolts at once, points along one, and its two branches. */
const BOLTS = 6;
const MAIN = 18;
const BRANCH = 6;
const EACH = MAIN + 2 * BRANCH;
/** Seconds a bolt shows, and the least between two that light up the sky. */
const LIFE = 0.42;
const REST = 0.7;

/** How high the cloud hangs this far from its middle (m): see CLOUDS in tornado-smoke.ts. */
const ceiling = (r: number) => (r < 90 ? 43 + 29 * Math.sqrt(Math.max(0, r - 15) / 77) : 84);

export class TornadoBolts {
  readonly meshes: readonly Mesh[];
  /** 0..1: how much the last bolt lights the cloud and the land. */
  flash = 0;
  private readonly wait = Array.from({ length: BOLTS }, (_, i) => 0.4 + i * 0.35);
  private readonly age = new Float32Array(BOLTS).fill(LIFE);
  private readonly place: BufferAttribute;
  private readonly next: BufferAttribute;
  private readonly lit: BufferAttribute;
  private rest = 0;
  private readonly bolts: Mesh;

  constructor(whirl: Whirl, few: boolean, private readonly random: () => number = Math.random) {
    const n = BOLTS * EACH * 2;
    const g = new BufferGeometry();
    this.place = new BufferAttribute(new Float32Array(n * 3), 3).setUsage(DynamicDrawUsage) as BufferAttribute;
    this.next = new BufferAttribute(new Float32Array(n * 3), 3).setUsage(DynamicDrawUsage) as BufferAttribute;
    this.lit = new BufferAttribute(new Float32Array(n), 1).setUsage(DynamicDrawUsage) as BufferAttribute;
    const edge = new Float32Array(n * 2);
    const index: number[] = [];
    for (let b = 0; b < BOLTS; b++) {
      let k = b * EACH;
      for (const [points, wide] of [[MAIN, 1], [BRANCH, 0.55], [BRANCH, 0.55]] as const) {
        for (let i = 0; i < points; i++, k++) {
          // Thinner to its end.
          const w = wide * (1 - 0.6 * (i / (points - 1)));
          edge.set([-1, w, 1, w], k * 4);
          if (i < points - 1) index.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
        }
      }
    }
    g.setAttribute('position', this.place);
    g.setAttribute('direction', this.next);
    g.setAttribute('lit', this.lit);
    g.setAttribute('edge', new BufferAttribute(edge, 2));
    g.setIndex(index);
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending });
    m.fog = false;
    const e = attribute('edge', 'vec2') as unknown as Node<'vec2'>;
    m.vertexNode = Fn(() => {
      const at = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz.toVar();
      const away = at.sub(cameraPosition).toVar();
      const across = cross(attribute('direction', 'vec3') as unknown as Node<'vec3'>, away.normalize()).normalize();
      // Never thinner than a few pixels from afar.
      const half = away.length().mul(0.011).max(2).min(6).mul(e.y);
      return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(at.add(across.mul(half).mul(e.x)), 1)));
    })() as unknown as Node<'vec4'>;
    const x = (varying(e.x) as unknown as F).abs();
    const core = smoothstep(0.2, 0.07, x);
    const halo = x.oneMinus().max(0).pow(2.6);
    m.colorNode = vec3(5, 4.6, 7).mul(core).add(vec3(0.6, 0.36, 1.6).mul(halo)).mul(varying(attribute('lit', 'float') as unknown as F)) as unknown as Node<'vec3'>;
    this.bolts = new Mesh(g, m);
    this.meshes = [this.bolts, this.embers(whirl, few ? 50 : 130), this.shine(whirl)];
    for (const mesh of this.meshes) {
      mesh.frustumCulled = false;
      mesh.renderOrder = 6;
      mesh.layers.set(1);
    }
  }

  /** Glowing bits that circle up the funnel. The GPU moves them. */
  private embers(w: Whirl, count: number): Mesh {
    const seeds = new Float32Array(count * 4).map(() => Math.random());
    const h = instancedBufferAttribute(new InstancedBufferAttribute(seeds, 4), 'vec4') as unknown as Node<'vec4'>;
    const m = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
    m.fog = false;
    const rise = h.x.add(w.time.mul(h.y.mul(0.07).add(0.06))).fract();
    const y = rise.mul(0.95);
    const r = y.sub(0.4).mul(1.7).pow(2).mul(0.95).add(0.22).mul(38).mul(h.z.mul(0.5).add(1.04)).add(h.w.mul(5));
    const a = h.w.mul(TAU).sub(w.time.mul(h.y.mul(0.7).add(1.1))).sub(rise.mul(9));
    const off = bend(w, y as unknown as F);
    m.positionNode = vec3(cos(a).mul(r).add(off.x), y.mul(HEIGHT).add(1), sin(a).mul(r).add(off.y)) as unknown as Node<'vec3'>;
    const twinkle = sin(w.time.mul(7).add(h.x.mul(60))).mul(0.35).add(0.75);
    m.scaleNode = h.z.mul(0.9).add(0.5).mul(rise.mul(10).min(1)).mul(rise.oneMinus().mul(6).min(1)).mul(w.shown) as unknown as F;
    const d = positionGeometry.xy.length().mul(2);
    m.colorNode = w.streak.add(vec3(0.25, 0.16, 0.1)).mul(smoothstep(0.38, 0.2, d).mul(3.4).add(d.oneMinus().max(0).pow(2).mul(0.7))).mul(twinkle) as unknown as Node<'vec3'>;
    const mesh = new Mesh(new PlaneGeometry(1.5, 1.5), m);
    mesh.count = count;
    return mesh;
  }

  /** The light of the funnel in the air round it: one soft sheet that faces the camera. */
  private shine(w: Whirl): Mesh {
    const m = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
    m.fog = false;
    m.positionNode = vec3(w.lean.x.mul(0.35), HEIGHT * 0.55, w.lean.z.mul(0.35)) as unknown as Node<'vec3'>;
    const d = positionGeometry.xy.div(vec2(62, 52)).length();
    const pulse = sin(w.time.mul(2.3)).mul(0.08).add(0.4);
    m.colorNode = w.streak.mul(d.oneMinus().max(0).pow(2)).mul(pulse.add(w.flash.mul(0.35))).mul(w.shown) as unknown as Node<'vec3'>;
    return new Mesh(new PlaneGeometry(124, 104), m);
  }

  /** Every frame it is about. `foot`: the height its meshes stand at. */
  step(dt: number, m: Moment, foot: number, height: (x: number, z: number) => number): void {
    for (const mesh of this.meshes) mesh.position.set(m.x, foot, m.z);
    this.rest = Math.max(0, this.rest - dt);
    this.flash = Math.max(0, this.flash - dt * 3);
    for (let b = 0; b < BOLTS; b++) {
      this.age[b]! += dt;
      this.wait[b]! -= dt;
      if (this.wait[b]! <= 0 && m.strength > 0.5) {
        this.strike(b, m, foot, height);
        this.age[b] = 0;
        this.wait[b] = 0.7 + this.random() * 1.9;
      }
      const t = this.age[b]! / LIFE;
      // It strikes, dims, strikes again more weakly and is gone.
      const lit = t >= 1 ? 0 : Math.max(1 - t * 2.6, 0.75 * (1 - Math.abs(t - 0.5) * 4), 0) * m.strength;
      for (let i = b * EACH * 2; i < (b + 1) * EACH * 2; i++) this.lit.setX(i, lit);
    }
    this.lit.needsUpdate = true;
  }

  private strike(b: number, m: Moment, foot: number, height: (x: number, z: number) => number): void {
    const { random } = this;
    const on = (r: number, a: number, y: number): P => {
      const share = leanShare(y);
      return [Math.cos(a) * r + m.leanX * share, y, Math.sin(a) * r + m.leanZ * share];
    };
    const a = random() * TAU;
    const kind = random();
    let path: (t: number) => P;
    let rough = 5;
    let down = false;
    if (kind < 0.4) {
      // Round the cloud, just under it.
      const [r0, r1, turn] = [34 + random() * 26, 60 + random() * 70, (0.7 + random() * 0.9) * (random() < 0.5 ? -1 : 1)];
      path = t => {
        const r = r0 + (r1 - r0) * t;
        return on(r, a + turn * t, ceiling(r) - 5);
      };
    } else if (kind < 0.68) {
      // Down the outside of the funnel.
      rough = 2.6;
      path = t => {
        const y = HEIGHT * (0.92 - 0.72 * t);
        return on(radiusAt(y) + 3.5, a - t * 2.6, y);
      };
    } else {
      // Out of the cloud into the ground.
      down = true;
      const r0 = 36 + random() * 40;
      const [r1, a1] = [DOOM * 0.75 + random() * 60, a + (random() - 0.5) * 0.9];
      const top = on(r0, a, ceiling(r0));
      const end: P = [Math.cos(a1) * r1, 0, Math.sin(a1) * r1];
      end[1] = height(m.x + end[0], m.z + end[2]) - foot;
      path = t => [top[0] + (end[0] - top[0]) * t, top[1] + (end[1] - top[1]) * t, top[2] + (end[2] - top[2]) * t];
    }
    const main = this.jagged(MAIN, path, rough);
    const at = b * EACH;
    this.write(at, main);
    for (let k = 0; k < 2; k++) {
      const from = main[4 + Math.floor(random() * (MAIN - 8))]!;
      const out: P = [(random() - 0.5) * 34, down ? -10 - random() * 14 : -random() * 16, (random() - 0.5) * 34];
      this.write(at + MAIN + k * BRANCH, this.jagged(BRANCH, t => [from[0] + out[0] * t, from[1] + out[1] * t, from[2] + out[2] * t], 2.4));
    }
    this.place.needsUpdate = this.next.needsUpdate = true;
    // The sky lights up now and then, never in a flicker.
    if (this.rest === 0) {
      this.flash = down ? 1 : 0.7;
      this.rest = REST;
    }
  }

  /** Points along a path, each knocked off it but the first and last. */
  private jagged(count: number, path: (t: number) => P, by: number): P[] {
    return Array.from({ length: count }, (_, i) => {
      const p = path(i / (count - 1));
      const k = i === 0 || i === count - 1 ? 0 : by * 2;
      return [p[0] + (this.random() - 0.5) * k, p[1] + (this.random() - 0.5) * k * 0.6, p[2] + (this.random() - 0.5) * k];
    });
  }

  private write(at: number, points: P[]): void {
    points.forEach((p, i) => {
      const [q, o] = [points[Math.min(i + 1, points.length - 1)]!, points[Math.max(0, i - 1)]!];
      for (let s = 0; s < 2; s++) {
        const k = (at + i) * 2 + s;
        this.place.setXYZ(k, ...p);
        this.next.setXYZ(k, q[0] - o[0], q[1] - o[1], q[2] - o[2]);
      }
    });
  }
}
