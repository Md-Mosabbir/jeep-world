/**
 * Terrain chunks streamed around the jeep. The world is cut into 64 m
 * squares; the ones within `radius` chunks of the jeep should exist. Missing
 * ones wait in a build queue, nearest first, and the "terrain" job builds a
 * few per run (heights, normals and colours on the CPU, then one upload).
 * Chunks that fall behind are dropped at once and their GPU buffers freed.
 *
 * Around the jeep the ground is drawn with the very squares its wheels roll on
 * (physics/physics-world.ts), further off with the coarser ones of the quality
 * level. A strip hangs down from every edge, so no gap shows between the two.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Mesh,
  type Group,
  type Material,
} from "three/webgpu";
import { still } from "./still";
import { mixColour, mixLake, mixWater } from "../world/biomes";
import { GROUND_SQUARE } from "../physics/physics-world";
import { CAVE_BOUND, doorway } from "../world/caves";
import { CAVE_LOOKS } from "../world/cave-looks";
import { linear, mixRgb } from "./palette";
import { LAKE_CELL, isGrassy, type Lake, type World } from "./terrain";

export const CHUNK_SIZE = 64;
/** Squares per chunk side that match the ground of the physics. */
export const NEAR_SEGMENTS = CHUNK_SIZE / GROUND_SQUARE;
/** How far the strips at the edges hang down (m). */
const SKIRT = 3;

export interface Chunk {
  cx: number;
  cz: number;
  key: string;
  mesh: Mesh | null;
  /** Set by the props job once trees and rocks stand on this chunk. */
  propsPlaced: boolean;
  /** Set by the landmarks job once turbines, ramps and cameras stand on this chunk. */
  landmarksPlaced: boolean;
  /** How much snow the seasons job has laid on this chunk so far (0..1). */
  snow: number;
}

export const chunkKey = (cx: number, cz: number) => `${cx},${cz}`;

/** Builds one chunk's geometry: (segments + 1)^2 vertices, shared edges line up with the neighbours exactly. */
export function buildChunkGeometry(
  world: World,
  cx: number,
  cz: number,
  segments: number,
  skirt = false,
): BufferGeometry {
  const steps = chunkSteps(world, cx, cz, segments, skirt);
  let s = steps.next();
  while (!s.done) s = steps.next();
  return s.value;
}

/** The same, stopping after every row, so the work can be spread over frames. */
function* chunkSteps(
  world: World,
  cx: number,
  cz: number,
  segments: number,
  skirt = false,
): Generator<void, BufferGeometry> {
  const n = segments + 1;
  const all = n * n + (skirt ? 4 * n : 0);
  const step = CHUNK_SIZE / segments;
  const x0 = cx * CHUNK_SIZE;
  const z0 = cz * CHUNK_SIZE;
  // Heights with a one-vertex border, for normals by central differences.
  const m = n + 2;
  const h = new Float32Array(m * m);
  for (let j = 0; j < m; j++) {
    for (let i = 0; i < m; i++)
      h[j * m + i] = world.height(x0 + (i - 1) * step, z0 + (j - 1) * step);
    yield;
  }
  // Lakes reaching into this chunk (usually none).
  const lakes: Lake[] = [];
  const lc0x = Math.floor((x0 - 160) / LAKE_CELL);
  const lc1x = Math.floor((x0 + CHUNK_SIZE + 160) / LAKE_CELL);
  const lc0z = Math.floor((z0 - 160) / LAKE_CELL);
  const lc1z = Math.floor((z0 + CHUNK_SIZE + 160) / LAKE_CELL);
  for (let j = lc0z; j <= lc1z; j++) {
    for (let i = lc0x; i <= lc1x; i++) {
      const l = world.lakeIn(i, j);
      if (!l) continue;
      const nx = Math.max(x0, Math.min(x0 + CHUNK_SIZE, l.x));
      const nz = Math.max(z0, Math.min(z0 + CHUNK_SIZE, l.z));
      if ((nx - l.x) ** 2 + (nz - l.z) ** 2 < (l.r * 1.3) ** 2) lakes.push(l);
    }
  }
  /** Water depth at each vertex (level - ground), and which lake's level, when lakes is not empty. */
  const wdepth = lakes.length ? new Float32Array(n * n).fill(-99) : null;
  const wlevel = lakes.length ? new Float32Array(n * n) : null;
  const pos = new Float32Array(all * 3);
  const nor = new Float32Array(all * 3);
  const col = new Float32Array(all * 3);
  // How deep in shade the floor under the blades is, 0..1 (his terrain data's green channel). His shade
  // leans purple, which suits the meadow's grass; paler lands get only a touch of it.
  const grs = new Float32Array(all);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const x = x0 + i * step;
      const z = z0 + j * step;
      const y = h[(j + 1) * m + (i + 1)]!;
      pos[k * 3] = x;
      pos[k * 3 + 1] = y;
      pos[k * 3 + 2] = z;
      const dx = (h[(j + 1) * m + (i + 2)]! - h[(j + 1) * m + i]!) / (2 * step);
      const dz = (h[(j + 2) * m + (i + 1)]! - h[j * m + (i + 1)]!) / (2 * step);
      const len = Math.sqrt(dx * dx + 1 + dz * dz);
      nor[k * 3] = -dx / len;
      nor[k * 3 + 1] = 1 / len;
      nor[k * 3 + 2] = -dz / len;
      const kind = world.ground(x, z, 1 / len);
      const mt = world.mottle(x, z);
      if (wdepth && wlevel) {
        let best: Lake | null = null;
        let bd = Infinity;
        for (const l of lakes) {
          const dd = ((x - l.x) ** 2 + (z - l.z) ** 2) / (l.r * l.r);
          if (dd < bd) {
            bd = dd;
            best = l;
          }
        }
        if (best) {
          // Only inside the lake's basin; ground lower than the lake elsewhere
          // (down the hill from it) stays dry.
          const inside = world.water(x, z);
          wdepth[k] =
            inside && inside.lake === best && inside.d < 1.05
              ? best.level - y
              : Math.min(-0.3, best.level - y);
          wlevel[k] = best.level;
        }
      }
      let c: [number, number, number];
      if (kind === "water") {
        const b = Math.min(1, Math.max(0, (wdepth?.[k] ?? 0) / 3.6));
        const w = world.biomes(x, z);
        const shallow = mixLake(w, 0);
        c =
          b < 0.3
            ? mixRgb(mixColour(w, "road"), shallow, b / 0.3)
            : mixRgb(shallow, mixLake(w, 1), Math.min(1, (b - 0.3) / 0.6));
      } else if (kind === "dirt") c = mixColour(world.biomes(x, z), "road");
      else if (kind === "cave") {
        // The floor of the cave comes out to meet the grass.
        const [a, b] = CAVE_LOOKS[world.biome(x, z)].floor;
        c = mixRgb(linear(a), linear(b), mt);
      }
      else {
        const w = world.biomes(x, z);
        // Badlands rock shows its layers.
        const layer = mt * (1 - w.badlands) + (Math.floor(y / 2.2) % 2 === 0 ? 0 : 1) * w.badlands;
        c =
          kind === "rock"
            ? mixRgb(mixColour(w, "rock"), mixColour(w, "rockDark"), layer)
            : mixColour(w, "floor");
      }
      grs[k] = isGrassy(kind) ? 0.22 + 0.78 * world.biomes(x, z).meadow : 0;
      col[k * 3] = c[0];
      col[k * 3 + 1] = c[1];
      col[k * 3 + 2] = c[2];
    }
    yield;
  }
  const idx = new Uint16Array((segments * segments + (skirt ? 4 * segments : 0)) * 6);
  let o = 0;
  // Where a cave opens, its own rock takes over.
  const doors = world.sites.cavesNear(x0 + CHUNK_SIZE / 2, z0 + CHUNK_SIZE / 2, CAVE_BOUND + CHUNK_SIZE);
  for (let j = 0; j < segments; j++) {
    for (let i = 0; i < segments; i++) {
      if (doors.some(d => doorway(d, x0 + (i + 0.5) * step, z0 + (j + 0.5) * step) < 0)) continue;
      const a = j * n + i;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      if (leansBack(segments, i, j)) {
        idx.set([a, c, b, b, c, d], o);
      } else {
        idx.set([a, c, d, a, d, b], o);
      }
      o += 6;
    }
  }
  if (skirt) {
    // The corners along each side again, further down, going round so that each strip faces outwards.
    const last = segments;
    const sides = [
      (k: number) => k,
      (k: number) => k * n + last,
      (k: number) => last * n + (last - k),
      (k: number) => (last - k) * n,
    ];
    sides.forEach((corner, s) => {
      const from = n * n + s * n;
      for (let k = 0; k < n; k++) {
        const a = corner(k);
        const low = from + k;
        for (const list of [pos, nor, col]) list.copyWithin(low * 3, a * 3, a * 3 + 3);
        pos[low * 3 + 1]! -= SKIRT;
        grs[low] = grs[a]!;
        if (k === last) continue;
        const b = corner(k + 1);
        idx.set([a, b, low, b, low + 1, low], o);
        o += 6;
      }
    });
  }
  const g = new BufferGeometry();
  g.userData.segments = segments;
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("normal", new BufferAttribute(nor, 3));
  g.setAttribute("color", new BufferAttribute(col, 3));
  g.setAttribute("grass", new BufferAttribute(grs, 1));
  // Snow cover, 0..1 per vertex, written later by the seasons job (see snow.ts).
  g.setAttribute("snow", new BufferAttribute(new Float32Array(all), 1));
  g.setIndex(new BufferAttribute(o < idx.length ? idx.slice(0, o) : idx, 1));
  g.computeBoundingSphere();
  g.userData.water =
    wdepth && wlevel ? buildWaterGeometry(pos, wdepth, wlevel, segments, (x, z) => mixWater(world.biomes(x, z))) : null;
  return g;
}

/**
 * Which way a square is cut into two triangles. The physics always cuts from +x
 * to +z, so near ground does too; coarse squares take turns, so that the
 * low-poly facets do not all lean one way.
 */
const leansBack = (segments: number, i: number, j: number) => segments === NEAR_SEGMENTS || (i + j) % 2 === 0;

/**
 * The lake surface over one chunk: the chunk's own grid at the lake's level,
 * only the squares that have water under at least one corner. Each vertex
 * carries the water depth under it; the shader drops what lies over dry
 * ground, so the shore follows the terrain's own triangles.
 */
function buildWaterGeometry(
  ground: Float32Array,
  depth: Float32Array,
  level: Float32Array,
  segments: number,
  look: (x: number, z: number) => ReturnType<typeof mixWater>,
): BufferGeometry | null {
  const n = segments + 1;
  const keep: number[] = [];
  for (let j = 0; j < segments; j++) {
    for (let i = 0; i < segments; i++) {
      const a = j * n + i;
      if (
        depth[a]! > 0 ||
        depth[a + 1]! > 0 ||
        depth[a + n]! > 0 ||
        depth[a + n + 1]! > 0
      )
        keep.push(a);
    }
  }
  if (keep.length === 0) return null;
  const pos = new Float32Array(n * n * 3);
  for (let k = 0; k < n * n; k++) {
    pos[k * 3] = ground[k * 3]!;
    pos[k * 3 + 1] = depth[k]! > -50 ? level[k]! : ground[k * 3 + 1]!;
    pos[k * 3 + 2] = ground[k * 3 + 2]!;
  }
  const tint = new Float32Array(n * n * 3);
  const shine = new Float32Array(n * n * 2);
  for (const a of keep)
    for (const k of [a, a + 1, a + n, a + n + 1]) {
      const l = look(pos[k * 3]!, pos[k * 3 + 2]!);
      tint.set(l.tint, k * 3);
      shine.set([l.glow, l.lava], k * 2);
    }
  const idx = new Uint16Array(keep.length * 6);
  keep.forEach((a, o) =>
    idx.set([a, a + n, a + 1, a + 1, a + n, a + n + 1], o * 6),
  );
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute(
    "depth",
    new BufferAttribute(
      depth.map((d) => Math.max(d, -1.5)),
      1,
    ),
  );
  g.setIndex(new BufferAttribute(idx, 1));
  g.setAttribute("tint", new BufferAttribute(tint, 3));
  g.setAttribute("shine", new BufferAttribute(shine, 2));
  g.computeBoundingSphere();
  return g;
}

export class ChunkField {
  readonly chunks = new Map<string, Chunk>();
  /** Chunks waiting for a mesh, nearest to the focus first. */
  private queue: Chunk[] = [];
  /** The chunk being built, a few rows a run. */
  private work: { chunk: Chunk; steps: Generator<void, BufferGeometry> } | null = null;
  private fx = Number.NaN;
  private fz = Number.NaN;
  /** Chunks built so far and dropped so far, for the soak log. */
  built = 0;
  dropped = 0;
  /** Called when a chunk is dropped, so the props on it can be freed too. */
  onDrop: ((c: Chunk) => void) | null = null;
  /** Called when a chunk's mesh is built, so the snow on it can match the season from the start. */
  onBuild: ((c: Chunk) => void) | null = null;
  /** Called when a chunk that was there already is drawn finer or coarser. */
  onSwap: ((c: Chunk) => void) | null = null;
  /** Lake surfaces, drawn as a child of the chunk that holds them. */
  private water: Material | null = null;
  get waterMaterial(): Material | null {
    return this.water;
  }
  set waterMaterial(m: Material | null) {
    this.water = m;
    if (!m) return;
    // A lake of no size that is always there. Without it, three throws the water's shaders away
    // with the last lake in sight and makes them again, in the middle of a frame, for the next.
    const n = 4;
    const always = still(new Mesh(buildWaterGeometry(new Float32Array(n * 3), new Float32Array(n).fill(1), new Float32Array(n), 1, () => ({ tint: [0, 0, 0], glow: 0, lava: 0 }))!, m));
    always.frustumCulled = false;
    always.renderOrder = 1;
    this.group.add(always);
  }
  /** Extra load for the scheduler demo: build each chunk's geometry this many
   * more times and throw the copies away. Real work, same result. */
  extraBuilds = 0;

  constructor(
    private readonly world: World,
    private readonly group: Group,
    private readonly material: Material,
    public radius: number,
    public segments: number,
    /** Squares per side for the chunk under the jeep and those round it. */
    private readonly near = segments,
  ) {
    this.maxRadius = radius;
  }

  /** The radius the field was built for; setRadius() can only go down to here or below. */
  readonly maxRadius: number;

  /** Changes the view distance; takes effect on the next focus(). */
  setRadius(r: number): void {
    this.radius = Math.max(1, Math.min(this.maxRadius, Math.round(r)));
    this.fx = this.fz = Number.NaN;
  }

  /**
   * Called every frame with the jeep's position (cheap): works out which
   * chunks should exist, queues the missing ones and drops the far ones.
   */
  focus(x: number, z: number): void {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    if (cx === this.fx && cz === this.fz) return;
    this.fx = cx;
    this.fz = cz;
    const r = this.radius;
    for (let j = -r; j <= r; j++) {
      for (let i = -r; i <= r; i++) {
        if (i * i + j * j > (r + 0.5) * (r + 0.5)) continue;
        const key = chunkKey(cx + i, cz + j);
        if (!this.chunks.has(key)) {
          const c: Chunk = {
            cx: cx + i,
            cz: cz + j,
            key,
            mesh: null,
            propsPlaced: false,
            landmarksPlaced: false,
            snow: 0,
          };
          this.chunks.set(key, c);
          this.queue.push(c);
        }
      }
    }
    // Keep one ring of slack so driving along a chunk edge does not thrash.
    const keep = (r + 1.5) * (r + 1.5);
    for (const c of [...this.chunks.values()]) {
      const di = c.cx - cx;
      const dj = c.cz - cz;
      if (di * di + dj * dj > keep) this.drop(c);
    }
    this.queue = this.queue.filter(
      (c) => this.chunks.get(c.key) === c && !c.mesh,
    );
    if (this.near !== this.segments)
      for (const c of this.chunks.values())
        if (c.mesh && c !== this.work?.chunk && c.mesh.geometry.userData.segments !== this.wanted(c)) this.queue.push(c);
    if (this.work && this.chunks.get(this.work.chunk.key) !== this.work.chunk) this.work = null;
    this.queue.sort((a, b) => this.dist2(a) - this.dist2(b));
  }

  /** Squares per side a chunk should have now. A fine one stays fine for one chunk more, so driving to and fro builds nothing. */
  private wanted(c: Chunk): number {
    const away = Math.max(Math.abs(c.cx - this.fx), Math.abs(c.cz - this.fz));
    const fine = c.mesh?.geometry.userData.segments === this.near;
    return away <= (fine ? 2 : 1) ? this.near : this.segments;
  }

  private dist2(c: Chunk): number {
    return (c.cx - this.fx) ** 2 + (c.cz - this.fz) ** 2;
  }

  private drop(c: Chunk): void {
    this.chunks.delete(c.key);
    if (c.mesh) this.discard(c.mesh);
    c.mesh = null;
    this.onDrop?.(c);
    this.dropped++;
  }

  private discard(mesh: Mesh): void {
    this.group.remove(mesh);
    mesh.geometry.dispose();
    for (const child of [...mesh.children]) {
      const wm = child as Mesh;
      wm.geometry.dispose();
      wm.dispatchEvent({ type: "dispose" });
      mesh.remove(wm);
    }
    // The renderer keeps per-object state (uniform buffers, bindings) for
    // every pass that drew this mesh until the object itself says it is
    // disposed. Without this the GPU buffer count grows with every chunk.
    mesh.dispatchEvent({ type: "dispose" });
  }

  get pending(): number {
    return this.queue.length + (this.work ? 1 : 0);
  }

  /** Built chunks that hold some lake. */
  get lakesInView(): number {
    let n = 0;
    for (const c of this.chunks.values())
      if (c.mesh && c.mesh.children.length > 0) n++;
    return n;
  }

  /**
   * Builds queued chunks, nearest first, until `count` are built or `maxMs` has passed. Returns how many.
   * One it has no time to finish goes on in the next call.
   */
  build(count: number, maxMs = Infinity): number {
    const t0 = performance.now();
    let done = 0;
    while (done < count && this.pending > 0) {
      if (!this.work) {
        const next = this.queue.shift()!;
        const segments = this.wanted(next);
        if (this.chunks.get(next.key) !== next || next.mesh?.geometry.userData.segments === segments) continue;
        this.work = { chunk: next, steps: chunkSteps(this.world, next.cx, next.cz, segments, this.near !== this.segments) };
      }
      const { chunk: c, steps } = this.work;
      let s = steps.next();
      while (!s.done && performance.now() - t0 < maxMs) s = steps.next();
      if (!s.done) break;
      this.work = null;
      const g = s.value;
      for (let k = 0; k < this.extraBuilds; k++) {
        const copy = buildChunkGeometry(this.world, c.cx, c.cz, this.segments);
        (copy.userData.water as BufferGeometry | null)?.dispose();
        copy.dispose();
      }
      const mesh = still(new Mesh(g, this.material));
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      const wg = g.userData.water as BufferGeometry | null;
      if (wg && this.waterMaterial) {
        const water = still(new Mesh(wg, this.waterMaterial));
        water.matrixAutoUpdate = false;
        water.renderOrder = 1;
        mesh.add(water);
      } else wg?.dispose();
      delete g.userData.water;
      const old = c.mesh;
      c.mesh = mesh;
      if (old) {
        this.discard(old);
        this.onSwap?.(c);
      } else this.onBuild?.(c);
      this.group.add(mesh);
      this.built++;
      done++;
      if (performance.now() - t0 > maxMs) break;
    }
    return done;
  }

  /** How far from (x, z) the built ground reaches on every side. */
  reach(x: number, z: number): number {
    const r = this.radius + 1;
    let least = Infinity;
    for (let j = -r; j <= r; j++)
      for (let i = -r; i <= r; i++) {
        const cx = this.fx + i;
        const cz = this.fz + j;
        if (this.chunks.get(chunkKey(cx, cz))?.mesh) continue;
        const dx = Math.max(0, cx * CHUNK_SIZE - x, x - (cx + 1) * CHUNK_SIZE);
        const dz = Math.max(0, cz * CHUNK_SIZE - z, z - (cz + 1) * CHUNK_SIZE);
        least = Math.min(least, dx * dx + dz * dz);
      }
    return Math.sqrt(least);
  }

  /** Up component of the drawn ground's normal at the nearest corner, or null where no chunk is built. */
  normalY(x: number, z: number): number | null {
    const g = this.geometryAt(x, z);
    if (!g) return null;
    const segments = g.userData.segments as number;
    const i = Math.round((x / CHUNK_SIZE - Math.floor(x / CHUNK_SIZE)) * segments);
    const j = Math.round((z / CHUNK_SIZE - Math.floor(z / CHUNK_SIZE)) * segments);
    return g.getAttribute("normal").array[(j * (segments + 1) + i) * 3 + 1]!;
  }

  /** Height of the drawn ground, on its own triangles. Only where a chunk is built. */
  height(x: number, z: number): number {
    const g = this.geometryAt(x, z);
    if (!g) return this.world.height(x, z);
    const segments = g.userData.segments as number;
    const n = segments + 1;
    const u = (x / CHUNK_SIZE - Math.floor(x / CHUNK_SIZE)) * segments;
    const v = (z / CHUNK_SIZE - Math.floor(z / CHUNK_SIZE)) * segments;
    const i = Math.min(segments - 1, Math.floor(u));
    const j = Math.min(segments - 1, Math.floor(v));
    const p = g.getAttribute("position").array;
    const at = (di: number, dj: number) => p[((j + dj) * n + i + di) * 3 + 1]!;
    const [fu, fv] = [u - i, v - j];
    const [a, b, c, d] = [at(0, 0), at(1, 0), at(0, 1), at(1, 1)];
    if (leansBack(segments, i, j))
      return fu + fv < 1 ? a + (b - a) * fu + (c - a) * fv : d + (c - d) * (1 - fu) + (b - d) * (1 - fv);
    return fu < fv ? a + (c - a) * fv + (d - c) * fu : a + (b - a) * fu + (d - b) * fv;
  }

  /** The last answer: neighbouring spots mostly ask for the same chunk. */
  private last: { cx: number; cz: number; now: number; geometry: BufferGeometry | undefined } = { cx: 0, cz: 0, now: -1, geometry: undefined };

  private geometryAt(x: number, z: number): BufferGeometry | undefined {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const l = this.last;
    const now = this.built + this.dropped;
    if (l.cx !== cx || l.cz !== cz || l.now !== now) this.last = { cx, cz, now, geometry: this.chunks.get(chunkKey(cx, cz))?.mesh?.geometry };
    return this.last.geometry;
  }

  /** Whether the chunk under (x, z) has a mesh yet. */
  hasGround(x: number, z: number): boolean {
    return !!this.chunks.get(
      chunkKey(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)),
    )?.mesh;
  }

  dispose(): void {
    for (const c of [...this.chunks.values()]) this.drop(c);
    this.queue = [];
  }
}
