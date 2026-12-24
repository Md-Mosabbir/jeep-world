/**
 * The Rapier world: gravity, the ground around the jeep and any solid things
 * standing on it. The ground is cut into tiles made just before the jeep
 * reaches them, so the world can go on for ever. The heights of the next tiles
 * are worked out two lines a step, so crossing into them never holds up a frame.
 */
import { LAYERS } from './layers';
import { RAPIER } from './rapier';
import { SolidField, type Solid } from './solid-field';

export type { Solid };

export const STEP = 1 / 120;
export const GRAVITY = 11;
/** Ground tiles: metres a side, and grid squares a side. */
const TILE = 32;
const CELLS = 24;
/** A side of a ground square. The ground drawn near the jeep has the same squares, cut the same way (scene/chunks.ts). */
export const GROUND_SQUARE = TILE / CELLS;

export interface GroundShape {
  height(x: number, z: number): number;
}

export class PhysicsWorld {
  readonly rapier: RAPIER.World;
  /** Trees, rocks, walls and the rest that stands still. */
  readonly solids: SolidField;
  private readonly movers = new Set<(dt: number) => void>();
  private readonly tiles = new Map<string, RAPIER.Collider>();
  /** Heights worked out ahead, a line at a time, for tiles not made yet. */
  private readonly ahead = new Map<string, { heights: Float32Array; lines: number }>();
  /** Where the jeep was last, and which way it was going. */
  private x = 0;
  private z = 0;
  private dx = 0;
  private dz = 0;
  private tx = Number.NaN;
  private tz = Number.NaN;

  constructor(private readonly ground: GroundShape) {
    this.rapier = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
    this.rapier.timestep = STEP;
    this.solids = new SolidField(this.rapier);
  }

  /** Makes sure there is ground around (x, z), and drops what is far behind. */
  focus(x: number, z: number): void {
    // Rounded, so the four tiles round the nearest corner always include the jeep's own.
    const moved = Math.hypot(x - this.x, z - this.z);
    if (moved > 1e-3) (this.dx = (x - this.x) / moved), (this.dz = (z - this.z) / moved);
    this.x = x;
    this.z = z;
    this.solids.focus(x, z);
    const tx = Math.round(x / TILE);
    const tz = Math.round(z / TILE);
    if (tx === this.tx && tz === this.tz) return this.prepare(x / TILE + this.dx, z / TILE + this.dz);
    this.tx = tx;
    this.tz = tz;
    for (let j = tz - 1; j <= tz; j++)
      for (let i = tx - 1; i <= tx; i++) {
        const key = `${i},${j}`;
        if (!this.tiles.has(key)) this.tiles.set(key, this.makeTile(i, j));
      }
    for (const [key, tile] of this.tiles) {
      const [i, j] = key.split(',').map(Number) as [number, number];
      if (Math.abs(i + 0.5 - tx) < 2 && Math.abs(j + 0.5 - tz) < 2) continue;
      this.rapier.removeCollider(tile, false);
      this.tiles.delete(key);
    }
    for (const key of this.ahead.keys()) {
      const [i, j] = key.split(',').map(Number) as [number, number];
      if (this.tiles.has(key) || Math.abs(i + 0.5 - tx) > 2 || Math.abs(j + 0.5 - tz) > 2) this.ahead.delete(key);
    }
  }

  /** Two more lines of heights for the tile round the four nearest to (x, z), in tiles, that isn't ready. */
  private prepare(x: number, z: number): void {
    let best: [number, number] | null = null;
    let least = Infinity;
    for (let j = this.tz - 2; j <= this.tz + 1; j++)
      for (let i = this.tx - 2; i <= this.tx + 1; i++) {
        const key = `${i},${j}`;
        const away = Math.hypot(i + 0.5 - x, j + 0.5 - z);
        if (away >= least || this.tiles.has(key) || this.ahead.get(key)?.lines === CELLS + 1) continue;
        least = away;
        best = [i, j];
      }
    if (best) this.measure(...best, 2);
  }

  /** Works out up to `most` more lines of a tile's heights. */
  private measure(i: number, j: number, most: number): Float32Array {
    const n = CELLS + 1;
    const key = `${i},${j}`;
    const t = this.ahead.get(key) ?? { heights: new Float32Array(n * n), lines: 0 };
    this.ahead.set(key, t);
    // Rapier reads one line along z for each step along x.
    for (const end = Math.min(n, t.lines + most); t.lines < end; t.lines++)
      for (let b = 0; b < n; b++)
        t.heights[t.lines * n + b] = this.ground.height((i + t.lines / CELLS) * TILE, (j + b / CELLS) * TILE);
    return t.heights;
  }

  get tileCount(): number {
    return this.tiles.size;
  }

  private makeTile(i: number, j: number): RAPIER.Collider {
    const heights = this.measure(i, j, Infinity);
    this.ahead.delete(`${i},${j}`);
    return this.rapier.createCollider(
      RAPIER.ColliderDesc.heightfield(CELLS, CELLS, heights, { x: TILE, y: 1, z: TILE })
        .setTranslation((i + 0.5) * TILE, 0, (j + 0.5) * TILE)
        .setFriction(0.6)
        .setCollisionGroups(LAYERS.ground),
    );
  }

  /** Adds a solid thing; call the returned function to take it away. */
  addSolid(s: Solid): () => void {
    return this.solids.add(s);
  }

  /** Called before every step, for things that move by themselves. Returns how to stop it. */
  eachStep(fn: (dt: number) => void): () => void {
    this.movers.add(fn);
    return () => void this.movers.delete(fn);
  }

  /** Moves everything on by STEP seconds. */
  step(): void {
    for (const fn of this.movers) fn(STEP);
    this.rapier.step();
  }

  /** Whether two colliders met in the last step. */
  touching(a: RAPIER.Collider, b: RAPIER.Collider): boolean {
    let hit = false;
    this.rapier.contactPair(a, b, m => void (hit ||= m.numContacts() > 0));
    return hit;
  }

  dispose(): void {
    this.tiles.clear();
    this.rapier.free();
  }
}
