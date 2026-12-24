/**
 * Brings a cave to life as the jeep comes near: builds its rock a little each
 * frame, nearest first, gives it to the physics close to the jeep, grows its
 * crystals and works out their light. Nothing is kept of caves far behind.
 */
import { BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type Group, type Texture } from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LAYERS } from '../physics/layers';
import type { PhysicsWorld } from '../physics/physics-world';
import { RAPIER } from '../physics/rapier';
import { CAVE_LOOKS, crystalsOf, type Crystal } from '../world/cave-looks';
import { BLOCK, blocksOf, shapeBlock, type Block, type BlockShape } from '../world/cave-shape';
import { CAVE_BOUND, air, doorway, type Cave } from '../world/caves';
import { CaveColours, crystalMaterial, rockMaterial, rockPicture } from './cave-material';
import type { ShadingContext } from './foliage';
import { linear } from './palette';
import type { World } from './terrain';

/** A cave is built from this far (m) and dropped further off. */
const LOAD = CAVE_BOUND + 170;
const DROP = LOAD + 60;
/** Rock is solid this near the jeep (m); nearer than CLOSE it may not wait. */
const SOLID = 34;
const CLOSE = 13;
/** A crystal lights the rock this far (m). */
const SHINES = 17;
const GOLD = 0xffc23d;
const MOST = 110;

interface Piece {
  block: Block;
  /** Null once built and found empty. */
  shape: BlockShape | null;
  built: boolean;
  mesh: Mesh | null;
  solid: RAPIER.Collider[];
}

export class CaveField {
  /** The cave that is loaded. */
  cave: Cave | null = null;
  /** 0..1: how far the jeep is from daylight, and the light on it there. */
  under = 0;
  readonly light = new Vector3();
  readonly colours = new CaveColours();
  readonly crystalMesh: InstancedMesh;
  private readonly rock: ReturnType<typeof rockMaterial>;
  private readonly picture = rockPicture();
  private pieces: Piece[] = [];
  private crystals: Crystal[] = [];
  private glows: { x: number; y: number; z: number; c: readonly [number, number, number]; s: number }[] = [];
  private work: { piece: Piece; steps: Generator<void, BlockShape | null> } | null = null;
  private posts: RAPIER.Collider[] = [];
  /** A tiny piece of rock that is always there, so its shader is ready before the first cave. */
  private readonly seed: Mesh;

  constructor(
    private readonly world: World,
    private readonly physics: Pick<PhysicsWorld, 'rapier'>,
    private readonly group: Group,
    ctx: ShadingContext,
    perlin: Texture,
    private readonly layer: number,
  ) {
    this.rock = rockMaterial(ctx, this.colours, this.picture, perlin);
    this.colours.wear(CAVE_LOOKS.meadow);
    this.crystalMesh = new InstancedMesh(crystalShape(), crystalMaterial(ctx, this.colours), MOST);
    this.crystalMesh.geometry.setAttribute('tint', new InstancedBufferAttribute(new Float32Array(MOST * 3), 3));
    this.crystalMesh.count = 2;
    this.crystalMesh.frustumCulled = false;
    this.crystalMesh.visible = false;
    this.seed = this.meshOf({ points: new Float32Array(9), normals: new Float32Array(9), open: new Float32Array(3), floor: new Uint32Array([0, 1, 2]), walls: new Uint32Array() });
    this.seed.visible = false;
    for (const m of [this.crystalMesh, this.seed]) {
      m.layers.set(layer);
      group.add(m);
    }
  }

  get meshes(): Mesh[] {
    return [this.seed, this.crystalMesh];
  }

  get pending(): number {
    return this.pieces.reduce((n, p) => n + (p.built ? 0 : 1), 0);
  }

  /** Every frame: loads, builds for up to `ms`, and wakes what is close. */
  update(x: number, y: number, z: number, ms: number): void {
    if (this.cave && Math.hypot(this.cave.x - x, this.cave.z - z) > DROP) this.drop();
    const near = this.world.sites.cavesNear(x, z, LOAD).sort((a, b) => edge(a, x, z) - edge(b, x, z))[0];
    if (near && near !== this.cave && (!this.cave || edge(near, x, z) < edge(this.cave, x, z) - 25)) this.load(near);
    const c = this.cave;
    if (!c) {
      this.under = 0;
      return;
    }
    this.build(ms, x, y, z);
    this.wake(x, y, z);
    this.feel(c, x, y, z);
  }

  /** Whether the jeep may be under the ground here. Makes sure that there is rock under it if so. */
  holds(x: number, y: number, z: number): boolean {
    const c = this.world.caveAt(x, y, z);
    if (!c) return false;
    if (c !== this.cave) this.load(c);
    for (const p of this.pieces) {
      if (reach(p.block, x, y, z) > 4) continue;
      if (!p.built) this.finish(p);
      this.solidify(p);
    }
    return true;
  }

  /** From the jeep towards a wanted camera spot, as far as there is open air. Returns 0..1. */
  sight(from: Vector3, to: Vector3): number {
    const c = this.cave;
    if (!c) return 1;
    const far = from.distanceTo(to);
    let t = 0.4;
    while (t < far) {
      const k = t / far;
      const [x, y, z] = [from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k, from.z + (to.z - from.z) * k];
      let d = air(c, x, y, z);
      if (d < 1 && doorway(c, x, z) < 6) d = Math.max(d, y - this.world.height(x, z));
      if (d < 0.55) return Math.max(0.12, (t - 0.25) / far);
      t += Math.max(0.2, (d - 0.4) * 0.7);
    }
    return 1;
  }

  private load(c: Cave): void {
    this.drop();
    this.cave = c;
    const look = CAVE_LOOKS[c.biome];
    this.colours.wear(look);
    this.pieces = blocksOf(c).map(block => ({ block, shape: null, built: false, mesh: null, solid: [] }));
    this.crystals = crystalsOf(c).slice(-MOST);
    const tints = [look.crystals[0], look.crystals[1], GOLD].map(v => linear(v));
    this.glows = this.crystals.map(k => ({ x: k.x + k.up[0] * k.size * 1.4, y: k.y + k.up[1] * k.size * 1.4, z: k.z + k.up[2] * k.size * 1.4, c: tints[k.kind]!, s: 5 * k.size + (k.kind === 2 ? 22 : 4) }));
    const m = new Matrix4();
    const q = new Quaternion();
    const spin = new Quaternion();
    const UP = new Vector3(0, 1, 0);
    const tint = this.crystalMesh.geometry.getAttribute('tint') as InstancedBufferAttribute;
    this.crystals.forEach((k, i) => {
      q.setFromUnitVectors(UP, new Vector3(...k.up)).multiply(spin.setFromAxisAngle(UP, i * 2.4));
      this.crystalMesh.setMatrixAt(i, m.compose(new Vector3(k.x - k.up[0] * 0.3, k.y - k.up[1] * 0.3, k.z - k.up[2] * 0.3), q, new Vector3().setScalar(k.size)));
      tint.setXYZ(i, ...(tints[k.kind]! as [number, number, number]));
    });
    this.crystalMesh.count = Math.max(2, this.crystals.length);
    this.crystalMesh.instanceMatrix.needsUpdate = true;
    tint.needsUpdate = true;
    this.crystalMesh.visible = true;
    // The big ones on the floor stop the jeep.
    for (const k of this.crystals) {
      if (k.up[1] < 0.75 || k.size < 1) continue;
      const tall = k.size * 1.3;
      this.posts.push(this.physics.rapier.createCollider(RAPIER.ColliderDesc.cylinder(tall, k.size * 0.42).setTranslation(k.x, k.y + tall, k.z).setFriction(0.1).setCollisionGroups(LAYERS.solid)));
    }
  }

  private drop(): void {
    for (const p of this.pieces) {
      this.soften(p);
      if (p.mesh) {
        p.mesh.removeFromParent();
        p.mesh.geometry.dispose();
      }
    }
    for (const c of this.posts) this.physics.rapier.removeCollider(c, false);
    this.posts = [];
    this.pieces = [];
    this.work = null;
    this.cave = null;
    this.crystalMesh.visible = false;
  }

  private build(ms: number, x: number, y: number, z: number): void {
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      if (!this.work) {
        let best: Piece | null = null;
        let least = Infinity;
        for (const p of this.pieces) {
          if (p.built) continue;
          const d = reach(p.block, x, y, z);
          if (d < least) (least = d), (best = p);
        }
        if (!best) return;
        this.work = { piece: best, steps: this.stepsOf(best) };
      }
      const { piece, steps } = this.work;
      let s = steps.next();
      while (!s.done && performance.now() - t0 < ms) s = steps.next();
      if (!s.done) return;
      this.work = null;
      this.settle(piece, s.value);
    }
  }

  private stepsOf(p: Piece) {
    return shapeBlock(this.cave!, (x, z) => this.world.height(x, z), p.block);
  }

  private finish(p: Piece): void {
    const steps = this.work?.piece === p ? this.work.steps : this.stepsOf(p);
    let s = steps.next();
    while (!s.done) s = steps.next();
    if (this.work?.piece === p) this.work = null;
    this.settle(p, s.value);
  }

  private settle(p: Piece, shape: BlockShape | null): void {
    p.built = true;
    p.shape = shape;
    if (!shape) return;
    p.mesh = this.meshOf(shape);
    p.mesh.layers.set(this.layer);
    this.group.add(p.mesh);
  }

  private meshOf(s: BlockShape): Mesh {
    const g = new BufferGeometry();
    const n = s.points.length / 3;
    const sun = new Float32Array(n * 3);
    const glow = new Float32Array(n * 3);
    const mid = (a: number) => (Math.min(...every(s.points, a)) + Math.max(...every(s.points, a))) / 2;
    const [mx, my, mz] = n ? [mid(0), mid(1), mid(2)] : [0, 0, 0];
    const near = this.glows.filter(l => Math.hypot(l.x - mx, l.y - my, l.z - mz) < SHINES + BLOCK * 0.87);
    const out = new Vector3();
    for (let k = 0; k < n; k++) {
      const [x, y, z] = [s.points[k * 3]!, s.points[k * 3 + 1]!, s.points[k * 3 + 2]!];
      const [nx, ny, nz] = [s.normals[k * 3]!, s.normals[k * 3 + 1]!, s.normals[k * 3 + 2]!];
      if (this.cave) sunAt(this.cave, x, y, z, out).toArray(sun, k * 3);
      for (const l of near) {
        const [ox, oy, oz] = [l.x - x, l.y - y, l.z - z];
        const d2 = ox * ox + oy * oy + oz * oz;
        if (d2 > SHINES * SHINES) continue;
        const d = Math.sqrt(d2) || 1;
        const v = (l.s * (0.4 + 0.6 * Math.max(0, (ox * nx + oy * ny + oz * nz) / d)) * (1 - d / SHINES)) / (4 + d2);
        for (let a = 0; a < 3; a++) glow[k * 3 + a]! += l.c[a]! * v;
      }
    }
    g.setAttribute('position', new BufferAttribute(s.points, 3));
    g.setAttribute('normal', new BufferAttribute(s.normals, 3));
    g.setAttribute('open', new BufferAttribute(s.open, 1));
    g.setAttribute('sun', new BufferAttribute(sun, 3));
    g.setAttribute('glow', new BufferAttribute(glow, 3));
    const index = new Uint32Array(s.floor.length + s.walls.length);
    index.set(s.floor);
    index.set(s.walls, s.floor.length);
    g.setIndex(new BufferAttribute(index, 1));
    g.computeBoundingSphere();
    const mesh = new Mesh(g, this.rock);
    mesh.matrixAutoUpdate = false;
    return mesh;
  }

  /** One more piece a frame made solid, or all that are close. */
  private wake(x: number, y: number, z: number): void {
    let one = true;
    for (const p of this.pieces) {
      const d = reach(p.block, x, y, z);
      if (d > SOLID * 1.3) this.soften(p);
      else if (d < CLOSE || (d < SOLID && one)) {
        if (!p.built && d < CLOSE) this.finish(p);
        if (p.built && this.solidify(p)) one = false;
      }
    }
  }

  private solidify(p: Piece): boolean {
    const { shape: s } = p;
    if (!s || p.solid.length) return false;
    const add = (index: Uint32Array, layer: number, friction: number) => {
      if (!index.length) return;
      const desc = RAPIER.ColliderDesc.trimesh(s.points, index, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES);
      p.solid.push(this.physics.rapier.createCollider(desc.setFriction(friction).setCollisionGroups(layer)));
    };
    add(s.floor, LAYERS.caveFloor, 0.6);
    add(s.walls, LAYERS.solid, 0.3);
    return true;
  }

  private soften(p: Piece): void {
    for (const c of p.solid) this.physics.rapier.removeCollider(c, false);
    p.solid = [];
  }

  /** The light where the jeep is. */
  private feel(c: Cave, x: number, y: number, z: number): void {
    const inside = this.world.caveAt(x, y, z) === c;
    const day = inside ? Math.min(1, sunAt(c, x, y + 0.5, z, new Vector3()).length()) : 1;
    this.under += (1 - day - this.under) * 0.12;
    if (this.under < 0.002) this.under = 0;
    const { dim } = this.colours;
    this.light.copy(dim.value).multiplyScalar(0.75);
    for (const l of this.glows) {
      const d = Math.hypot(l.x - x, l.y - y, l.z - z);
      if (d < SHINES) this.light.addScaledVector(new Vector3(...l.c), (0.75 * l.s * (1 - d / SHINES)) / (4 + d * d));
    }
  }

  dispose(): void {
    this.drop();
    this.seed.geometry.dispose();
    this.crystalMesh.geometry.dispose();
    (this.crystalMesh.material as { dispose(): void }).dispose();
    this.crystalMesh.dispose();
    this.rock.dispose();
    this.picture.dispose();
  }
}

const edge = (c: Cave, x: number, z: number) => Math.hypot(c.x - x, c.z - z);

function* every(a: Float32Array, from: number): Generator<number> {
  for (let k = from; k < a.length; k += 3) yield a[k]!;
}

/** How far a point is from a block. */
const reach = (b: Block, x: number, y: number, z: number) =>
  Math.hypot(Math.max(b.x - x, 0, x - b.x - BLOCK), Math.max(b.y - y, 0, y - b.y - BLOCK), Math.max(b.z - z, 0, z - b.z - BLOCK));

/** The way daylight comes from, as long as it is strong (0..1). */
export function sunAt(c: Cave, x: number, y: number, z: number, out: Vector3): Vector3 {
  out.set(0, 0, 0);
  for (const m of c.mouths) {
    const along = (x - m.x) * m.dx + (z - m.z) * m.dz;
    const far = Math.hypot(x - m.x, z - m.z);
    if (far > 60 || y > m.y + 60) continue;
    const s = along < 0 || y > m.y + 9 ? 1 : Math.exp(-far / 11);
    out.x -= m.dx * s * 0.55;
    out.z -= m.dz * s * 0.55;
    out.y += s * 0.83;
  }
  const side = Math.hypot(x - c.hole.x, z - c.hole.z);
  const up = y - c.hall.floor;
  if (up > -3 && side < 42) {
    const s = up > 17.5 && side < 16 ? 1 : 0.95 * Math.exp(-((Math.max(0, side - 5) / 8) ** 2)) + 0.3 * Math.exp(-side / 20);
    out.x += ((c.hole.x - x) / Math.max(side, 6)) * s * 0.35;
    out.z += ((c.hole.z - z) / Math.max(side, 6)) * s * 0.35;
    out.y += s * 0.92;
  }
  const l = out.length();
  return l > 1 ? out.divideScalar(l) : out;
}

/** A bunch of six-sided crystals, standing on y 0, about 3 tall. */
function crystalShape(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const one = (x: number, z: number, r: number, tall: number, lean: number, way: number) => {
    const body = new CylinderGeometry(r, r * 0.72, tall, 6, 1, true).translate(0, tall / 2, 0);
    const tip = new ConeGeometry(r, r * 2, 6, 1, true).translate(0, tall + r, 0);
    for (const g of [body, tip]) parts.push(g.toNonIndexed().rotateX(lean).rotateY(way).translate(x, 0, z));
  };
  one(0, 0, 0.36, 2.1, 0.05, 0.4);
  one(0.42, 0.1, 0.24, 1.25, 0.38, 1.4);
  one(-0.34, 0.22, 0.27, 1.45, 0.34, -1.2);
  one(0.05, -0.42, 0.2, 0.95, 0.5, 3);
  one(-0.2, 0.5, 0.15, 0.7, 0.62, -0.2);
  const g = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  const y = g.getAttribute('position');
  g.setAttribute('up', new BufferAttribute(new Float32Array(y.count).map((_, k) => Math.min(1, Math.max(0, y.getY(k) / 2.8))), 1));
  return g;
}
