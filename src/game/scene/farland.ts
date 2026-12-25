/**
 * The land beyond the detailed chunks, as in Bruno Simon's infinite-world
 * (State/Chunks.js, see THIRD_PARTY_NOTICES.md): big square tiles that split
 * in four, and again, the nearer they are. Every tile has the same number of
 * vertices, so far mountains cost little. A tile gives way only once all that
 * replaces it is there.
 *
 * Ours: tiles are built a few rows at a time, so the "terrain" job can stop
 * whenever its turn is over. They are drawn only where no detailed chunk is.
 */
import { BufferAttribute, BufferGeometry, Mesh, Vector3, type Group, type Node } from 'three/webgpu';
import { still } from './still';
import { attribute, float, max, mix, normalWorld, positionWorld, renderGroup, step, uniform, vec3 } from 'three/tsl';
import { mixColour, mixLake } from '../world/biomes';
import { defaultMaterial, type ShadingContext } from './foliage';
import { linear } from './palette';
import { ROAD_HALF_WIDTH, type World } from './terrain';

const BIGGEST = 2048;
export const SMALLEST = 128;
/** His splitRatioPerSize: a tile splits when the jeep is nearer than this many times its size. */
const SPLIT = 1.3;
const SEGMENTS = 24;
/** The far land lies this much lower, so it never shows through the detailed chunks at the seam. */
const SINK = 1.5;

export interface TileSpot {
  x: number;
  z: number;
  size: number;
}

/** The tiles wanted round (x, z): they cover all within `reach` once, smaller ones nearer. */
export function wantedTiles(x: number, z: number, reach: number): TileSpot[] {
  const out: TileSpot[] = [];
  const visit = (t: TileSpot): void => {
    const dx = Math.max(0, t.x - x, x - t.x - t.size);
    const dz = Math.max(0, t.z - z, z - t.z - t.size);
    if (Math.hypot(dx, dz) > reach) return;
    const half = t.size / 2;
    if (t.size > SMALLEST && Math.hypot(t.x + half - x, t.z + half - z) < t.size * SPLIT)
      for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) visit({ x: t.x + i * half, z: t.z + j * half, size: half });
    else out.push(t);
  };
  const a = (v: number) => Math.floor(v / BIGGEST);
  for (let j = a(z - reach); j <= a(z + reach); j++) for (let i = a(x - reach); i <= a(x + reach); i++) visit({ x: i * BIGGEST, z: j * BIGGEST, size: BIGGEST });
  return out;
}

const LAKE = linear(0x5bc2b9);

/** Builds a tile, stopping after each row of the ground so the work can be spread out. */
export function* buildTile(world: World, { x, z, size }: TileSpot): Generator<void, BufferGeometry> {
  const n = SEGMENTS + 1;
  const gap = size / SEGMENTS;
  const m = n + 2;
  const h = new Float32Array(m * m);
  for (let j = 0; j < m; j++) {
    for (let i = 0; i < m; i++) h[j * m + i] = world.surface(x + (i - 1) * gap, z + (j - 1) * gap);
    yield;
  }
  // The ground, then a skirt round the edge that hides the cracks between tiles of different sizes.
  const total = n * n + SEGMENTS * 4;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const col = new Float32Array(total * 3);
  const snow = new Float32Array(total);
  const v = new Vector3();
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const px = x + i * gap;
      const pz = z + j * gap;
      const at = (dj: number, di: number) => h[(j + 1 + dj) * m + i + 1 + di]!;
      v.set((at(0, -1) - at(0, 1)) / (2 * gap), 1, (at(-1, 0) - at(1, 0)) / (2 * gap)).normalize();
      const w = world.biomes(px, pz);
      const lake = world.lakeLevel(px, pz);
      const road = Math.abs(world.roadDistance(px, pz)) < Math.max(ROAD_HALF_WIDTH, gap / 2);
      const c = lake !== null ? mixLake(w, 1) : road && size <= 256 ? mixColour(w, 'road') : mixColour(w, v.y < 0.7 ? 'rock' : 'floor');
      if (lake !== null) v.set(0, 1, 0);
      pos.set([px, (lake ?? at(0, 0)) - SINK, pz], k * 3);
      v.toArray(nor, k * 3);
      col.set(c, k * 3);
      snow[k] = lake === null ? w.snow : 0;
    }
    yield;
  }
  const idx: number[] = [];
  for (let j = 0; j < SEGMENTS; j++)
    for (let i = 0; i < SEGMENTS; i++) {
      const a = j * n + i;
      idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
  const rim: number[] = [];
  for (let i = 0; i < SEGMENTS; i++) rim.push(i);
  for (let j = 0; j < SEGMENTS; j++) rim.push(j * n + SEGMENTS);
  for (let i = SEGMENTS; i > 0; i--) rim.push(SEGMENTS * n + i);
  for (let j = SEGMENTS; j > 0; j--) rim.push(j * n);
  rim.forEach((a, k) => {
    const b = n * n + k;
    for (const list of [pos, nor, col]) list.copyWithin(b * 3, a * 3, a * 3 + 3);
    pos[b * 3 + 1]! -= size / 16;
    snow[b] = snow[a]!;
    const next = (k + 1) % rim.length;
    idx.push(a, rim[next]!, b, rim[next]!, n * n + next, b);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  g.setAttribute('color', new BufferAttribute(col, 3));
  g.setAttribute('snow', new BufferAttribute(snow, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

interface Tile extends TileSpot {
  mesh: Mesh | null;
  wanted: boolean;
}

const overlap = (a: TileSpot, b: TileSpot) => a.x < b.x + b.size && b.x < a.x + a.size && a.z < b.z + b.size && b.z < a.z + a.size;

export class FarLand {
  private readonly tiles = new Map<string, Tile>();
  private queue: Tile[] = [];
  private work: { tile: Tile; steps: Generator<void, BufferGeometry> } | null = null;
  private at = '';
  /** Middle and radius of the circle the detailed chunks fill. */
  private readonly hole = uniform(new Vector3()).setGroup(renderGroup);
  private readonly season = uniform(0).setGroup(renderGroup);
  private readonly material: ReturnType<typeof defaultMaterial>;

  constructor(
    private readonly world: World,
    private readonly group: Group,
    shading: ShadingContext,
    public reach: number,
  ) {
    const white = max(attribute('snow', 'float'), this.season).mul(normalWorld.y.smoothstep(0.6, 0.86)).mul(0.9);
    this.material = defaultMaterial(shading, {
      colorNode: mix(attribute('color', 'vec3'), vec3(0.9, 0.93, 0.98), white) as unknown as Node<'vec3'>,
      lightBounce: false,
      alphaNode: step(this.hole.z, positionWorld.xz.sub(this.hole.xy).length()).mul(float(1)) as unknown as Node<'float'>,
    });
  }

  get pending(): number {
    return this.queue.length + (this.work ? 1 : 0);
  }

  get shown(): number {
    let n = 0;
    for (const t of this.tiles.values()) if (t.mesh?.visible) n++;
    return n;
  }

  /** Every frame: where the detailed chunks end, and the season's snow. */
  update(x: number, z: number, detail: number, snow: number): void {
    this.hole.value.set(x, z, detail);
    this.season.value = snow;
  }

  /** Every frame; works out what is wanted when the jeep has gone half a small tile further. */
  focus(x: number, z: number): void {
    const at = `${Math.round(x / 64)},${Math.round(z / 64)},${this.reach}`;
    if (at === this.at) return;
    this.at = at;
    for (const t of this.tiles.values()) t.wanted = false;
    for (const spot of wantedTiles(x, z, this.reach)) {
      const key = `${spot.x},${spot.z},${spot.size}`;
      const t = this.tiles.get(key) ?? { ...spot, mesh: null, wanted: true };
      t.wanted = true;
      this.tiles.set(key, t);
    }
    if (this.work && !this.work.tile.wanted) this.work = null;
    const away = (t: Tile) => Math.hypot(t.x + t.size / 2 - x, t.z + t.size / 2 - z);
    this.queue = [...this.tiles.values()].filter(t => t.wanted && !t.mesh && t !== this.work?.tile).sort((a, b) => away(a) - away(b));
    this.settle();
  }

  /** Builds for up to `ms`, a row at a time. */
  build(ms: number): void {
    const end = performance.now() + ms;
    do {
      if (!this.work) {
        const tile = this.queue.shift();
        if (!tile) return;
        this.work = { tile, steps: buildTile(this.world, tile) };
      }
      const { tile, steps } = this.work;
      const step = steps.next();
      if (!step.done) continue;
      this.work = null;
      const mesh = (tile.mesh = still(new Mesh(step.value, this.material)));
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      this.settle();
    } while (performance.now() < end);
  }

  /** Old tiles stay until all that replaces them is built, and hide it till then. */
  private settle(): void {
    const all = [...this.tiles.entries()];
    const old = all.filter(([, t]) => !t.wanted);
    for (const [key, t] of old)
      if (!t.mesh || all.every(([, u]) => !u.wanted || u.mesh || !overlap(t, u))) {
        this.drop(t);
        this.tiles.delete(key);
      }
    const left = old.filter(([key]) => this.tiles.has(key));
    for (const t of this.tiles.values()) if (t.mesh) t.mesh.visible = !t.wanted || !left.some(([, u]) => overlap(t, u));
  }

  private drop(t: Tile): void {
    if (!t.mesh) return;
    this.group.remove(t.mesh);
    t.mesh.geometry.dispose();
    // As with the chunks: the renderer keeps state for a mesh until it says it is gone.
    t.mesh.dispatchEvent({ type: 'dispose' } as never);
    t.mesh = null;
  }

  dispose(): void {
    for (const t of this.tiles.values()) this.drop(t);
    this.tiles.clear();
    this.queue = [];
    this.work = null;
    this.material.dispose();
  }
}
