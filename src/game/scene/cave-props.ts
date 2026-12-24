/**
 * What stands in a cave: boulders round its mouths, stones, mushrooms, bales,
 * roots and a mine's timber, built as two meshes a cave (bare rock, painted
 * things); a lake or lava; what pours from the roof; and what drifts in the air.
 */
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, CylinderGeometry, Euler, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh,
  LatheGeometry, Matrix4, Mesh, MeshBasicNodeMaterial, OctahedronGeometry, Quaternion, SphereGeometry, TubeGeometry, Vector2, Vector3, Vector4, type Group, type Node, type Texture,
} from 'three/webgpu';
import { Fn, attribute, cos, float, fract, length, mix, positionLocal, positionWorld, renderGroup, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LAYERS } from '../physics/layers';
import { RAPIER } from '../physics/rapier';
import { CAVE_LOOKS } from '../world/cave-looks';
import { TRAITS, bouncersOf, draftOf, fallOf, framesOf, poolOf, rootsOf, stonesOf, ventsOf } from '../world/cave-traits';
import { JUMP, noise3, type Cave } from '../world/caves';
import { linear } from './palette';

type F = Node<'float'>;
type V3 = Node<'vec3'>;

/** Plain shapes, each moved into place, with a colour and a glow for every corner. */
class Heap {
  readonly parts: BufferGeometry[] = [];

  add(g: BufferGeometry, at: Matrix4, tint: number, shine = 0): void {
    const flat = (g.index ? g.toNonIndexed() : g).applyMatrix4(at);
    flat.deleteAttribute('uv');
    const n = flat.getAttribute('position').count;
    const [r, gr, b] = linear(tint);
    const c = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) c.set([r, gr, b], k * 3);
    flat.setAttribute('tint', new BufferAttribute(c, 3));
    flat.setAttribute('shine', new BufferAttribute(new Float32Array(n).fill(shine), 1));
    flat.setAttribute('open', new BufferAttribute(new Float32Array(n).fill(0.9), 1));
    this.parts.push(flat);
  }

  merge(): BufferGeometry | null {
    if (!this.parts.length) return null;
    const g = mergeGeometries(this.parts);
    for (const p of this.parts) p.dispose();
    return g;
  }
}

const at = (x: number, y: number, z: number, yaw = 0, size: number | [number, number, number] = 1, pitch = 0, roll = 0) =>
  new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(pitch, yaw, roll, 'YXZ')), Array.isArray(size) ? new Vector3(...size) : new Vector3(size, size, size));

/** A lump of rock: a ball pushed in and out. `flat` cuts its top level. */
function boulder(seed: number, flat = false): BufferGeometry {
  const g = new IcosahedronGeometry(1, 4);
  const p = g.getAttribute('position');
  const v = new Vector3();
  for (let k = 0; k < p.count; k++) {
    v.fromBufferAttribute(p, k);
    const n = noise3(v.x * 1.3 + seed, v.y * 1.3, v.z * 1.3);
    v.multiplyScalar(0.72 + 0.5 * n);
    if (flat) v.y = Math.min(v.y, 0.32) - 0.32;
    p.setXYZ(k, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export interface Built {
  rock: BufferGeometry | null;
  painted: BufferGeometry | null;
  solids: RAPIER.ColliderDesc[];
}

/** Everything that stands still in it, a few things at a time. */
export function* buildProps(c: Cave): Generator<void, Built> {
  const rock = new Heap();
  const painted = new Heap();
  const solids: RAPIER.ColliderDesc[] = [];
  const trait = TRAITS[c.biome];
  const look = CAVE_LOOKS[c.biome];
  // Boulders piled in an arch round each mouth, so it reads as a cave from afar.
  for (const [i, m] of c.mouths.entries()) {
    const yaw = Math.atan2(m.dx, m.dz);
    for (let k = 0; k <= 13; k++) {
      const a = -0.3 + (k / 13) * (Math.PI + 0.6);
      const s = 1.5 + 1.1 * noise3(k * 3.7 + i * 50, c.seed % 97, 1);
      const r = 7.3 + s * 0.45;
      const [side, up] = [Math.cos(a) * r, 1.9 + Math.sin(a) * r * 0.93];
      const out = -0.2 - 1.1 * noise3(k * 9.1, i, 4);
      rock.add(boulder(k + i * 20), at(m.x + m.dz * side + m.dx * out, m.y + up, m.z - m.dx * side + m.dz * out, yaw + k * 1.7, [s, s * 0.9, s * 1.15], k * 0.7, k), 0xffffff);
      yield;
    }
  }
  // Planks up the jump.
  const jump = Math.atan2(c.jump.dx, c.jump.dz);
  for (let k = 0; k < 18; k++) {
    const s = 1.6 + k * 1.1;
    const rise = (a: number) => JUMP.high * (a / JUMP.long) ** JUMP.curve;
    const lean = -Math.atan((rise(s + 0.5) - rise(s - 0.5)) / 1);
    const n = noise3(k * 7.7, 3, 6);
    painted.add(new BoxGeometry(8.2 + n * 0.9, 0.16, 0.94), at(c.jump.x + c.jump.dx * s, c.hall.floor + rise(s) + 0.03, c.jump.z + c.jump.dz * s, jump + (n - 0.5) * 0.05, 1, lean), [0xc98d55, 0xb87a45, 0xd69e66][k % 3]!);
  }
  const pool = poolOf(c);
  if (pool)
    for (let k = 0; k < 22; k++) {
      const a = (k + 0.7 * noise3(k * 5.3, 2, 1)) / 22 * Math.PI * 2;
      const s = 0.35 + 0.75 * noise3(k * 3.1, 7, c.seed % 50) ** 2;
      const r = pool.size * (0.99 + 0.07 * noise3(k * 2.7, 1, 8));
      rock.add(boulder(k + 60), at(pool.x + Math.sin(a) * r, pool.y + 0.25, pool.z + Math.cos(a) * r, a * 3, [s * 1.2, s * 0.75, s]), 0xffffff);
      yield;
    }
  const floats = !!trait.floating;
  for (const [k, s] of stonesOf(c).entries()) {
    yield;
    rock.add(boulder(k * 7 + 3, true), at(s.x, s.y, s.z, k * 2.1, [s.size * 1.12, floats ? s.size * 1.1 : 2.4, s.size * 1.12]), 0xffffff);
    const half = floats ? 0.6 : 1;
    solids.push(RAPIER.ColliderDesc.cylinder(half, s.size * 0.92).setTranslation(s.x, s.y - half, s.z).setFriction(0.6).setCollisionGroups(LAYERS.caveFloor));
  }
  for (const v of ventsOf(c))
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2;
      rock.add(boulder(k + 40), at(v.x + Math.sin(a) * v.size * 0.95, v.y + 0.05, v.z + Math.cos(a) * v.size * 0.95, a, [0.7, 0.45, 0.7]), 0xffffff);
      yield;
    }
  const soft = bouncersOf(c);
  for (const [k, b] of soft.entries()) {
    yield;
    if (trait.bounce!.kind === 'mushroom') mushroom(painted, b.x, b.y, b.z, b.size, look.crystals[k % 2]!, k);
    else bale(painted, b.x, b.y, b.z, b.size, k * 1.3);
  }
  if (trait.bounce?.kind === 'mushroom')
    // Small ones round the great ones' feet.
    for (const [k, b] of soft.entries()) {
      yield;
      for (let i = 0; i < 4; i++) {
        const a = k + i * 1.7;
        const r = b.size * 1.25 + noise3(k, i, 9) * 1.2;
        mushroom(painted, b.x + Math.sin(a) * r, b.y - 0.1, b.z + Math.cos(a) * r, 0.35 + 0.35 * noise3(i, k, 2), look.crystals[(k + i + 1) % 2]!, i);
      }
    }
  for (const { line, r } of rootsOf(c)) {
    yield;
    const curve = new CatmullRomCurve3(line.map(p => new Vector3(...p)));
    const g = new TubeGeometry(curve, 40, r, 9);
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    // Gnarled: long ridges that wind along it.
    for (let k = 0; k < p.count; k++) {
      const ring = Math.floor(k / 10);
      const swell = r * (0.34 * Math.sin((k % 10) * 2.1 + ring * 0.35) + 0.4 * noise3(ring * 0.4, k % 9, r) - 0.1) * (0.6 + ring / 60);
      p.setXYZ(k, p.getX(k) + n.getX(k) * swell, p.getY(k) + n.getY(k) * swell, p.getZ(k) + n.getZ(k) * swell);
    }
    g.computeVertexNormals();
    solids.push(RAPIER.ColliderDesc.trimesh(new Float32Array(p.array), new Uint32Array(g.index!.array)).setFriction(0.2).setCollisionGroups(LAYERS.solid));
    painted.add(g, new Matrix4(), 0x9a6b45);
  }
  for (const f of framesOf(c)) {
    yield;
    const [ax, az] = [Math.cos(f.yaw), -Math.sin(f.yaw)];
    for (const s of [-1, 1]) {
      painted.add(new BoxGeometry(0.55, 6, 0.6), at(f.x + ax * 4.55 * s, f.y + 2.8, f.z + az * 4.55 * s, f.yaw, 1, 0, 0.05 * s), 0xb0713c);
      painted.add(new BoxGeometry(0.35, 2.3, 0.4), at(f.x + ax * 3.8 * s, f.y + 4.9, f.z + az * 3.8 * s, f.yaw, 1, 0, -0.78 * s), 0x8f5930);
      solids.push(RAPIER.ColliderDesc.cylinder(3, 0.35).setTranslation(f.x + ax * 4.55 * s, f.y + 3, f.z + az * 4.55 * s).setFriction(0.1).setCollisionGroups(LAYERS.solid));
    }
    painted.add(new BoxGeometry(10.4, 0.6, 0.7), at(f.x, f.y + 5.9, f.z, f.yaw), 0xc4814a);
    painted.add(new CylinderGeometry(0.2, 0.26, 0.5, 6), at(f.x + ax * 1.8, f.y + 5.2, f.z + az * 1.8), 0xffc45a, 1.5);
    painted.add(new CylinderGeometry(0.05, 0.3, 0.16, 6), at(f.x + ax * 1.8, f.y + 5.52, f.z + az * 1.8), 0x4a3440);
  }
  yield;
  const bare = rock.merge();
  yield;
  return { rock: bare, painted: painted.merge(), solids };
}

function mushroom(h: Heap, x: number, y: number, z: number, r: number, tint: number, k: number): void {
  const cap = [[0, 0.62], [0.35, 0.58], [0.68, 0.42], [0.92, 0.14], [1, -0.06], [0.93, -0.16], [0.5, -0.06], [0.2, 0]].map(([a, b]) => new Vector2(a, b)).reverse();
  const tall = 0.62;
  h.add(new CylinderGeometry(0.2, 0.32, tall + 0.4, 10, 3), at(x, y + (tall / 2 - 0.1) * r, z, k, r), 0xf2e2d8, 0.25);
  h.add(new LatheGeometry(cap, 22), at(x, y + tall * r, z, k, r), tint, 0.55);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4 + k;
    const far = i ? 0.42 + 0.22 * (i % 2) : 0.05;
    const up = 0.6 - far * far * 0.72;
    h.add(new SphereGeometry(1, 8, 5), at(x + Math.sin(a) * far * r, y + (tall + up) * r, z + Math.cos(a) * far * r, a, [0.13 * r, 0.05 * r, 0.13 * r], far * 0.8), 0xffffff, 0.8);
  }
}

function bale(h: Heap, x: number, y: number, z: number, r: number, yaw: number): void {
  const s = r * 0.62;
  const lie = (ox: number, up: number, size: number, turn: number) => {
    const g = new CylinderGeometry(1, 1, 1.9, 18, 5);
    const p = g.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      // Bound by two cords, ragged between.
      const b = 1 + 0.06 * noise3(p.getX(k) * 4, p.getY(k) * 5, p.getZ(k) * 4 + ox) - (Math.abs(Math.abs(p.getY(k)) - 0.38) < 0.02 ? 0.07 : 0);
      p.setXYZ(k, p.getX(k) * b, p.getY(k), p.getZ(k) * b);
    }
    g.computeVertexNormals();
    const [cx, cz] = [x + Math.cos(yaw) * ox * s, z - Math.sin(yaw) * ox * s];
    h.add(g, at(cx, y + up * s, cz, yaw + turn, size * s, Math.PI / 2), 0xf0bf52, 0.05);
    for (const e of [-0.38, 0.38]) h.add(new CylinderGeometry(1.005, 1.005, 0.07, 18, 1, true), at(cx + Math.sin(yaw + turn) * e * size * s, y + up * s, cz + Math.cos(yaw + turn) * e * size * s, yaw + turn, size * s, Math.PI / 2), 0xa8553a);
  };
  lie(-1, 0.92, 1, 0);
  lie(1, 0.92, 1, 0.06);
  lie(0, 2.5, 0.92, -0.05);
}

const FALLS = {
  water: [0x3fb8e8, 0xeafcff, 0],
  sand: [0xe09a4c, 0xffe0a0, 0],
  lava: [0xff4a10, 0xffe070, 1],
  straw: [0xc89038, 0xffe488, 0],
} as const;
const POOLS = { water: [0x1a6fb4, 0x5fe0dc, 0xf2ffff], lava: [0xe8380c, 0xffa01e, 0xfff0a0] } as const;
const MOTES = 150;

/** What moves: the pool, the fall and the motes. One of each, dressed anew for every cave. */
export class CaveFlow {
  readonly pool: Mesh;
  readonly fall: Mesh;
  readonly motes: InstancedMesh;
  readonly vents: InstancedMesh;
  private readonly time = uniform(0).setGroup(renderGroup);
  private readonly tones = [0, 1, 2].map(() => uniform(new Vector3()).setGroup(renderGroup));
  private readonly hot = uniform(0).setGroup(renderGroup);
  private readonly pour = [0, 1].map(() => uniform(new Vector3()).setGroup(renderGroup));
  private readonly pourHot = uniform(0).setGroup(renderGroup);
  private readonly dust = uniform(new Vector3()).setGroup(renderGroup);
  private readonly heart = uniform(new Vector3()).setGroup(renderGroup);
  /** How far they drift out, how high, how fast they rise, and how much they turn. */
  private readonly drift = uniform(new Vector4()).setGroup(renderGroup);

  constructor(group: Group, perlin: Texture, dim: V3, layer: number) {
    this.pool = new Mesh(new CircleGeometry(1, 48).rotateX(-Math.PI / 2), this.liquid(perlin, dim));
    const tube = new CylinderGeometry(1, 1.25, 1, 20, 1, true).translate(0, -0.5, 0);
    this.fall = new Mesh(tube, this.pouring(perlin, dim));
    this.motes = new InstancedMesh(new OctahedronGeometry(0.06, 0), this.drifting(), MOTES);
    const seed = new Float32Array(MOTES * 4).map(() => Math.random());
    this.motes.geometry.setAttribute('seed', new InstancedBufferAttribute(seed, 4));
    const one = new Matrix4();
    for (let k = 0; k < MOTES; k++) this.motes.setMatrixAt(k, one);
    const glow = new MeshBasicNodeMaterial();
    glow.fog = false;
    this.vents = new InstancedMesh(new CircleGeometry(1, 20).rotateX(-Math.PI / 2), glow, 6);
    this.vents.setColorAt(0, new Color(1, 1, 1));
    for (const m of [this.pool, this.fall, this.motes, this.vents]) {
      m.frustumCulled = m === this.pool || m === this.fall;
      m.visible = false;
      m.layers.set(layer);
      group.add(m);
    }
  }

  get meshes(): Mesh[] {
    return [this.pool, this.fall, this.motes, this.vents];
  }

  wear(c: Cave | null): void {
    for (const m of this.meshes) m.visible = false;
    if (!c) return;
    const t = TRAITS[c.biome];
    const pool = poolOf(c);
    if (pool) {
      this.pool.visible = true;
      this.pool.position.set(pool.x, pool.y, pool.z);
      this.pool.scale.setScalar(pool.size * 1.06);
      POOLS[t.pool!].forEach((v, k) => this.tones[k]!.value.set(...linear(v)));
      this.hot.value = t.pool === 'lava' ? 1 : 0;
    }
    const fall = fallOf(c);
    if (fall) {
      const [a, b, hot] = FALLS[t.falls!];
      this.fall.visible = true;
      this.fall.position.set(fall.x, fall.y, fall.z);
      this.fall.scale.set(fall.size, fall.y - c.hall.floor + 0.6, fall.size);
      this.pour[0]!.value.set(...linear(a));
      this.pour[1]!.value.set(...linear(b));
      this.pourHot.value = hot;
    }
    const wind = t.draft ? draftOf(c) : null;
    this.motes.visible = true;
    this.dust.value.set(...linear(t.motes[0]));
    this.heart.value.set(wind?.x ?? c.hall.x, c.hall.floor + 0.3, wind?.z ?? c.hall.z);
    this.drift.value.set(wind ? wind.radius : 27, wind ? wind.to - wind.from : 14, t.motes[1], wind ? 1 : 0);
    const vents = ventsOf(c);
    const m = new Matrix4();
    this.vents.visible = vents.length > 0;
    for (let k = 0; k < 6; k++) {
      const v = vents[k];
      this.vents.setMatrixAt(k, v ? m.makeScale(v.size * 0.8, 1, v.size * 0.8).setPosition(v.x, v.y + 0.12, v.z) : m.makeScale(0, 0, 0));
    }
    this.vents.instanceMatrix.needsUpdate = true;
  }

  step(dt: number, heat: (k: number) => number): void {
    this.time.value += dt;
    if (!this.vents.visible) return;
    const c = new Color();
    for (let k = 0; k < 6; k++) {
      const h = heat(k);
      this.vents.setColorAt(k, c.setRGB(0.1 + 1.5 * h, 0.04 + 0.5 * h * h, 0.05 + 0.12 * h * h));
    }
    this.vents.instanceColor!.needsUpdate = true;
  }

  private liquid(perlin: Texture, dim: V3): MeshBasicNodeMaterial {
    const m = new MeshBasicNodeMaterial();
    m.fog = false;
    m.outputNode = Fn(() => {
      const p = positionWorld.xz;
      const t = this.time;
      const edge = length(uv().sub(0.5)).mul(2);
      const slow = mix(float(0.035), float(0.012), this.hot);
      const a = texture(perlin, p.mul(0.045).add(vec2(t.mul(slow), t.mul(slow).mul(-0.6)))).r;
      const b = texture(perlin, p.mul(0.085).add(vec2(t.mul(slow).mul(-1.1), t.mul(slow).mul(0.7))).add(a.mul(0.12))).r;
      const n = a.mul(0.5).add(b.mul(0.5)).toVar();
      const shore = smoothstep(0.62, 0.98, edge.add(n.sub(0.5).mul(0.25)));
      // Water: deep to shallow, with thin bright lines that wander and a rim at the shore.
      const lines = smoothstep(0.016, 0.004, n.sub(0.5).abs()).mul(0.7).add(smoothstep(0.012, 0.0, n.sub(0.62).abs()).mul(0.4));
      const rim = smoothstep(0.88, 0.94, edge.add(n.sub(0.5).mul(0.2)));
      const water = mix(this.tones[0]!, this.tones[1]!, shore).mul(dim.mul(0.5).add(0.55)).add(this.tones[2]!.mul(lines.mul(0.45).add(rim.mul(0.5))));
      // Lava: dark crust in plates, white-hot in the cracks.
      const crack = smoothstep(0.1, 0.0, n.sub(0.52).abs());
      const crust = mix(this.tones[0]!.mul(0.42), this.tones[0]!, smoothstep(0.3, 0.5, n));
      const lava = mix(crust, this.tones[1]!, crack).add(this.tones[2]!.mul(crack.pow(3).mul(0.75))).add(this.tones[1]!.mul(rim).mul(0.7));
      return vec4(mix(water, lava, this.hot) as unknown as V3, 1);
    })() as unknown as Node<'vec4'>;
    return m;
  }

  private pouring(perlin: Texture, dim: V3): MeshBasicNodeMaterial {
    const m = new MeshBasicNodeMaterial();
    m.fog = false;
    m.side = 2;
    m.outputNode = Fn(() => {
      const t = this.time;
      const u = uv();
      const down = u.y.oneMinus();
      const run = (across: number, along: number, fast: number) => texture(perlin, vec2(u.x.mul(across), u.y.mul(along).add(t.mul(fast)))).r;
      const s = run(2, 0.22, 0.42).mul(0.6).add(run(5, 0.4, 0.66).mul(0.4)).toVar();
      // It comes apart into strands on the way down.
      s.lessThan(down.mul(0.13).add(0.33)).discard();
      const c = mix(this.pour[0]!, this.pour[1]!, smoothstep(0.42, 0.62, s).add(smoothstep(0.85, 1, down).mul(0.5)).clamp(0, 1));
      return vec4(c.mul(mix(dim.mul(0.5).add(0.6), vec3(1.25), this.pourHot)) as unknown as V3, 1);
    })() as unknown as Node<'vec4'>;
    return m;
  }

  private drifting(): MeshBasicNodeMaterial {
    const m = new MeshBasicNodeMaterial();
    m.fog = false;
    const seed = attribute('seed', 'vec4') as unknown as Node<'vec4'>;
    const { drift, time } = this;
    const up = fract(seed.x.add(time.mul(drift.z).div(drift.y).mul(seed.w.mul(0.6).add(0.7)))) as unknown as F;
    const turn = seed.y.mul(Math.PI * 2).add(time.mul(mix(float(0.03), float(1.9), drift.w)));
    const far = seed.z.sqrt().mul(drift.x);
    const wave = sin(time.mul(0.7).add(seed.w.mul(20))).mul(0.5);
    const ends = smoothstep(0, 0.08, up).mul(smoothstep(1, 0.9, up));
    const spin = time.mul(2).add(seed.w.mul(30));
    const p = positionLocal;
    const turned = vec3(p.x.mul(cos(spin)).sub(p.y.mul(sin(spin))), p.x.mul(sin(spin)).add(p.y.mul(cos(spin))), p.z);
    m.positionNode = turned.mul(ends).mul(seed.w.mul(0.9).add(0.6)).mul(drift.w.mul(1.6).add(1)).add(this.heart).add(vec3(sin(turn).mul(far).add(wave), up.mul(drift.y), cos(turn).mul(far).add(wave))) as unknown as V3;
    m.colorNode = this.dust.mul(1.15) as unknown as V3;
    return m;
  }

  dispose(): void {
    for (const m of this.meshes) {
      m.removeFromParent();
      m.geometry.dispose();
      (m.material as { dispose(): void }).dispose();
    }
    this.motes.dispose();
    this.vents.dispose();
  }
}
