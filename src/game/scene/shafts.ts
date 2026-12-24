/**
 * Shafts of light that stand in the world: soft slanting sheets between the
 * trees of a wood, and wide ones under the cloud of a tornado. They all run
 * along the sun's rays, so they never spread out from the sun; only the
 * distance makes them fan. Each turns round its own length to face the camera,
 * after threejs-volumetric-beam (MIT, Trent Sterling); the look is ours.
 */
import { AddEquation, BufferGeometry, CustomBlending, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, Mesh, MeshBasicNodeMaterial, OneFactor, Vector3, ZeroFactor, type Group, type Node, type Texture } from 'three/webgpu';
import { Fn, cameraPosition, cross, instancedBufferAttribute, mix, positionGeometry, positionWorld, renderGroup, smoothstep, texture, uniform, vec2, vec4 } from 'three/tsl';
import { hash2 } from './hash';
import type { DayCycle } from './daycycle';

type V4 = Node<'vec4'>;
export interface ShaftTree {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly scale: number;
}
interface Storm {
  x: number;
  z: number;
  amount: number;
}

/** One tree in so many has light beside it, only this deep in a wood, only this near (m). */
const ONE_IN = 3;
const WOOD = 0.5;
const NEAR = 105;
/** The trees are gone through again when the jeep has come this far (m). */
const AGAIN = 10;
const STORM = 7;

/** One pool of sheets, and how near and far they show (m). */
class Sheets {
  readonly mesh: Mesh;
  readonly amount = uniform(0).setGroup(renderGroup);
  readonly tint = uniform(new Vector3(1, 1, 1)).setGroup(renderGroup);
  readonly along = uniform(new Vector3(0, 1, 0)).setGroup(renderGroup);
  readonly clock = uniform(0).setGroup(renderGroup);
  private readonly a: InstancedBufferAttribute;
  private readonly b: InstancedBufferAttribute;
  used = 0;

  constructor(readonly most: number, perlin: Texture, [n0, n1, f1, f0]: readonly [number, number, number, number]) {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    this.b = new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    // Foot and seed; half width, length, strength.
    const a = instancedBufferAttribute(this.a, 'vec4') as unknown as V4;
    const b = instancedBufferAttribute(this.b, 'vec4') as unknown as V4;
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
    m.fog = false;
    // Added like light, but it leaves the alpha alone: that is where the sky is open (rays.ts).
    m.blending = CustomBlending;
    m.blendEquation = AddEquation;
    m.blendSrc = m.blendDst = OneFactor;
    m.blendSrcAlpha = ZeroFactor;
    m.blendDstAlpha = OneFactor;
    const L = this.along;
    const toEye = cameraPosition.sub(a.xyz.add(L.mul(b.y.mul(0.5)))).normalize();
    m.positionNode = Fn(() => {
      const right = cross(toEye, L).normalize();
      // Wider at the foot.
      const wide = b.x.mul(mix(1.25, 0.8, positionGeometry.y));
      return a.xyz.add(right.mul(positionGeometry.x.mul(wide))).add(L.mul(positionGeometry.y.mul(b.y)));
    })() as unknown as Node<'vec3'>;
    m.outputNode = Fn(() => {
      const [x, y] = [positionGeometry.x, positionGeometry.y];
      const soft = x.mul(x).oneMinus().max(0).pow(2);
      // Two painted tones that drift: leaves move in the light, dust hangs in it.
      const n = texture(perlin, vec2(x.mul(0.18).add(a.w), this.clock.mul(0.006).add(a.w).add(y.mul(0.05)))).r;
      const streak = mix(0.5, 1, smoothstep(0.42, 0.56, n));
      const ends = smoothstep(0, 0.3, y).mul(smoothstep(1, 0.7, y));
      const d = positionWorld.sub(cameraPosition).length();
      const range = smoothstep(n0, n1, d).mul(smoothstep(f0, f1, d));
      const way = toEye.dot(L);
      // Not there seen along its length; brighter looking into the light.
      const seen = smoothstep(0.96, 0.75, way.abs()).mul(mix(0.55, 1, way.negate().max(0)));
      return vec4(this.tint.mul(soft).mul(streak).mul(ends).mul(range).mul(seen).mul(b.z).mul(this.amount), 0);
    })() as unknown as V4;
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.layers.set(1);
    this.mesh.count = most;
    this.mesh.visible = false;
  }

  begin(): void {
    this.used = 0;
  }
  put(x: number, y: number, z: number, seed: number, half: number, long: number, strength: number): void {
    if (this.used >= this.most) return;
    this.a.setXYZW(this.used, x, y, z, seed);
    this.b.setXYZW(this.used++, half, long, strength, 0);
  }
  end(): void {
    this.mesh.count = Math.max(1, this.used);
    this.a.needsUpdate = this.b.needsUpdate = true;
  }
  show(amount: number, time: number): void {
    this.amount.value = amount;
    this.clock.value = time;
    this.mesh.visible = this.used > 0 && amount > 0.01;
  }
  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
  }
}

export class Shafts {
  /** `?norays` in the address turns them off, to compare. */
  on = !new URLSearchParams(globalThis.location?.search ?? '').has('norays');
  private readonly wood: Sheets;
  private readonly storm: Sheets;
  private x = Number.NaN;
  private z = Number.NaN;
  private known = -1;
  private elevation = 0;

  constructor(
    private readonly land: { height(x: number, z: number): number; forest(x: number, z: number): number },
    private readonly trees: ReadonlySet<ShaftTree>,
    group: Group,
    perlin: Texture,
    /** Trees with light beside them at once. */
    private readonly most: number,
  ) {
    this.wood = new Sheets(most * 3, perlin, [13, 26, 75, NEAR]);
    this.storm = new Sheets(STORM, perlin, [25, 50, 330, 460]);
    group.add(...this.meshes);
  }

  get meshes(): Mesh[] {
    return [this.wood.mesh, this.storm.mesh];
  }

  /** How many stand about now. */
  get count(): number {
    return this.wood.used;
  }

  step(time: number, cycle: DayCycle, x: number, z: number, storm: Storm | null): void {
    const L = cycle.lightDir.value;
    const light = cycle.light.value;
    const stormy = storm?.amount ?? 0;
    const el = cycle.state.elevation;
    // Best with a low sun; by day fainter, by night none.
    const sunny = cycle.state.sunDisc * (1 - cycle.state.night * 0.6) * (1 - 0.9 * Math.min(1, cycle.overcast * 1.4)) * (1 - stormy);
    this.wood.along.value.copy(L);
    this.wood.tint.value.set(light.x * 1.08, light.y * 0.98, light.z * 0.8);
    const moved = !(Math.hypot(x - this.x, z - this.z) < AGAIN) || this.known !== this.trees.size || Math.abs(el - this.elevation) > 3;
    if (this.on && sunny > 0.01 && moved) this.plant(x, z, L);
    this.wood.show(this.on ? sunny * (el > 45 ? 0.75 : 1) : 0, time);

    if (this.on && storm && stormy > 0.02) {
      // Through holes in the cloud: steeper than a low sun, or they would be endless.
      const s = this.storm.along.value.set(L.x, Math.max(L.y, 1.3 * Math.hypot(L.x, L.z)), L.z).normalize();
      this.storm.tint.value.set(1.25, 0.66, 0.5);
      this.storm.begin();
      for (let i = 0; i < STORM; i++) {
        const h = (n: number) => hash2(i * 13 + n, 5, 91);
        const a = ((i + h(0) * 0.8) / STORM) * Math.PI * 2 - time * 0.008;
        const r = 95 + 120 * h(1);
        const [fx, fz] = [storm.x + Math.cos(a) * r, storm.z + Math.sin(a) * r];
        const y = this.land.height(fx, fz) - 2;
        this.storm.put(fx, y, fz, h(2) * 9, 7 + 9 * h(3), 96 / s.y, 0.2 + 0.14 * h(4));
      }
      this.storm.end();
    }
    this.storm.show(this.on ? stormy * (1 - 0.7 * cycle.state.night) : 0, time);
  }

  private plant(x: number, z: number, L: Vector3): void {
    this.x = x;
    this.z = z;
    this.known = this.trees.size;
    this.elevation = (Math.asin(L.y) * 180) / Math.PI;
    const pick: [number, ShaftTree][] = [];
    for (const t of this.trees) {
      const far = Math.hypot(t.x - x, t.z - z);
      if (far > NEAR + 10 || hash2(Math.round(t.x * 7), Math.round(t.z * 7), 3) * ONE_IN > 1) continue;
      if (this.land.forest(t.x, t.z) < WOOD) continue;
      pick.push([far, t]);
    }
    pick.sort((p, q) => p[0] - q[0]);
    this.wood.begin();
    // Across the light, on the ground: the sheets of one tree stand side by side.
    const flat = Math.hypot(L.x, L.z) || 1;
    const [ax, az] = [L.z / flat, -L.x / flat];
    for (const [, t] of pick.slice(0, this.most)) {
      const h = (n: number) => hash2(Math.round(t.x * 7) + n * 17, Math.round(t.z * 7), 11);
      const top = 6.2 * t.scale;
      const long = Math.min(13.5, top / Math.max(L.y, 0.35));
      const count = 2 + (h(0) < 0.5 ? 1 : 0);
      for (let k = 0; k < count; k++) {
        const off = (k - (count - 1) / 2) * (1.3 + 1.3 * h(1 + k)) + h(5) - 0.5;
        // The foot lies where a ray through the crown's edge comes down.
        const back = (long * 0.82 * flat);
        const fx = t.x - (L.x / flat) * back + ax * off;
        const fz = t.z - (L.z / flat) * back + az * off;
        const y = this.land.height(fx, fz) - 0.5;
        this.wood.put(fx, y, fz, h(6 + k) * 9, 0.28 + 0.75 * h(9 + k) ** 2, long * 1.1, 0.26 + 0.24 * h(12 + k));
      }
    }
    this.wood.end();
  }

  dispose(): void {
    this.wood.dispose();
    this.storm.dispose();
  }
}
