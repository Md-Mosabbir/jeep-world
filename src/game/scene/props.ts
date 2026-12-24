/**
 * What grows on a chunk. Trees, bushes and flowers are Bruno Simon's from
 * folio-2025 (see foliage.ts): oak, birch and cherry trees with his trunks and
 * leaf balls, his bushes, his white flowers in clusters. Each biome's own
 * plants and rocks are downloaded models (see models.ts and world/plants.ts).
 *
 * Every kind lives in a fixed pool of instance slots; a chunk borrows slots
 * when the "props" job scatters its props and gives them back when the chunk
 * is dropped, so streaming never creates or frees GPU buffers.
 */
import type { Group, Node } from "three/webgpu";
import { CHUNK_SIZE, type Chunk } from "./chunks";
import { FOLIO_TREES } from "./folio-data";
import {
  FolioFoliage,
  TREE_KINDS,
  type ShadingContext,
  type TreeKind,
} from "./foliage";
import { Kit, planKit, type KitKind } from "./kit";
import { SPECS } from "../world/biomes";
import { planFlora } from "../world/flora";
import { PLANTS, type PlantKind, type PlantSpec } from "../world/plants";
import type { InstancePool, PoolView } from "./instance-pool";
import type { Models } from "./models";
import { blueprintSolids } from "../world/blueprint";
import type { Solid } from "../physics/physics-world";
import { hash2, type World } from "./terrain";

export type PropKind = TreeKind | "bush" | "flowers" | KitKind;

export interface PropsOptions {
  /** Makes a thing solid; returns how to take it away. */
  addSolid?: (s: Solid) => () => void;
  /** Chunks that can hold props at once (sizes the pools). */
  maxChunks: number;
  /** Density multiplier (quality). */
  density: number;
  /** Whether trees, bushes and rocks cast shadows. */
  shadows: boolean;
  /** Light direction, fog and ground colour for Bruno's shading. */
  shading: ShadingContext;
  /** The downloaded plants and rocks. */
  models: Models | null;
  /** 0 by day, 1 at night (lamps and embers glow). */
  night: Node<"float">;
}

/** Leaf balls per tree kind, from his models. */
const LEAVES_PER_TREE = Math.max(
  ...TREE_KINDS.map((k) => FOLIO_TREES[k].leaves.length),
);

type Owned = [{ release(slot: number): void }, number];

export class Props {
  readonly foliage: FolioFoliage;
  /** Basalt, fences, lamps, camps, windmills and the rest (kit.ts). */
  readonly kit: Kit;
  private readonly owned = new Map<string, Owned[]>();
  private readonly solids = new Map<string, (() => void)[]>();
  /** Instances placed but not shown because a pool was full. */
  overflow = 0;

  constructor(
    private readonly world: World,
    group: Group,
    private readonly opts: PropsOptions,
  ) {
    // Per-chunk budgets; pools are sized for every chunk that can be loaded.
    const per = (n: number) =>
      Math.ceil(n * opts.maxChunks * opts.density) + 16;
    const trees = { oak: per(8), birch: per(7), cherry: per(6) };
    this.foliage = new FolioFoliage(group, {
      ctx: opts.shading,
      shadows: opts.shadows,
      trunkCapacity: trees,
      leafCapacity: {
        oak: trees.oak * LEAVES_PER_TREE,
        birch: trees.birch * LEAVES_PER_TREE,
        cherry: trees.cherry * LEAVES_PER_TREE,
        bush: per(20),
      },
      flowerCapacity: per(48),
    });

    this.kit = new Kit(group, {
      ctx: opts.shading,
      wind: this.foliage.wind,
      night: opts.night,
      maxChunks: opts.maxChunks,
      density: opts.density,
      shadows: opts.shadows,
      models: opts.models,
    });
    this.pools = [...this.foliage.pools(), ...Object.values(this.kit.pools)];
  }

  /** Total instances in use, per kind. */
  counts(): Record<PropKind, number> {
    const f = this.foliage;
    return {
      oak: f.trunks.oak.used,
      birch: f.trunks.birch.used,
      cherry: f.trunks.cherry.used,
      bush: f.leaves.bush.used,
      flowers: f.flowers.used,
      ...this.kit.counts(),
    };
  }

  private slot(owned: Owned[], pool: InstancePool): number {
    const s = pool.alloc();
    if (s < 0) {
      this.overflow++;
      return -1;
    }
    owned.push([pool, s]);
    return s;
  }

  /** One of his trees: trunk plus its leaf balls, turned by `yaw` and scaled by `scale`. */
  private tree(
    owned: Owned[],
    kind: TreeKind,
    x: number,
    z: number,
    scale: number,
    yaw: number,
  ): void {
    const f = this.foliage;
    const y = this.world.height(x, z) - 0.15;
    const leaves = FOLIO_TREES[kind].leaves;
    // Check room first so a tree never shows without its leaves.
    if (
      f.trunks[kind].used >= f.trunks[kind].capacity ||
      f.leaves[kind].used + leaves.length > f.leaves[kind].capacity
    ) {
      this.overflow++;
      return;
    }
    const s = this.slot(owned, f.trunks[kind]);
    f.trunks[kind].set(s, x, y, z, scale, yaw, y);
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    let i = 0;
    for (const [lx, ly, lz, ls] of leaves) {
      const slot = this.slot(owned, f.leaves[kind]);
      // Same rotation as the trunk shader (yaw about y).
      const wx = x + (lx * c + lz * sn) * scale;
      const wz = z + (lz * c - lx * sn) * scale;
      const roll =
        hash2(Math.round(x * 10) + i, Math.round(z * 10), 911) * Math.PI * 2;
      f.leaves[kind].set(slot, wx, y + ly * scale, wz, ls * scale, roll, y);
      i++;
    }
  }

  /** Scatters the props of one chunk (deterministic per chunk), the work of one "props" job step. */
  place(c: Chunk): void {
    if (c.propsPlaced) return;
    const w = this.world;
    const f = this.foliage;
    const owned: Owned[] = [];
    const solids: (() => void)[] = [];
    const cell = 8;
    const cells = CHUNK_SIZE / cell;
    const d = this.opts.density;
    const x0 = c.cx * CHUNK_SIZE;
    const z0 = c.cz * CHUNK_SIZE;
    for (let j = 0; j < cells; j++) {
      for (let i = 0; i < cells; i++) {
        const gx = c.cx * cells + i;
        const gz = c.cz * cells + j;
        const h = (k: number) => hash2(gx, gz, w.seed + k * 7919);
        const biome = SPECS[w.biome(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell)];
        const g = biome.green * d;
        // The biome's own plants: at most one on each square.
        if (biome.plants.length) {
          const x = x0 + (i + 0.15 + 0.7 * h(31)) * cell;
          const z = z0 + (j + 0.15 + 0.7 * h(32)) * cell;
          let r = h(33);
          for (const [kind, chance] of biome.plants) {
            if (r < chance * d) {
              if (w.canGrow(x, z) && w.normalY(x, z, 1.5) > 0.8)
                this.plant(owned, solids, kind, x, z, 0.75 + 0.7 * h(34), h(35) * 6.283);
              break;
            }
            r -= chance * d;
          }
        }
        // Tree: in forests, now and then alone in the open.
        {
          const x = x0 + (i + 0.15 + 0.7 * h(1)) * cell;
          const z = z0 + (j + 0.15 + 0.7 * h(2)) * cell;
          if (w.canGrow(x, z)) {
            const fo = w.forest(x, z);
            const ny = w.normalY(x, z, 1.5);
            const p = fo > 0.52 ? 0.45 + (fo - 0.52) * 1.6 : 0.04;
            if (h(3) < p * g && ny > 0.8) {
              const r = h(4);
              const kind: TreeKind =
                r < 0.4 ? "oak" : r < 0.75 ? "birch" : "cherry";
              this.tree(owned, kind, x, z, 0.8 + 0.35 * h(5), h(6) * 6.283);
            }
          }
        }
        // Bush: his foliage ball, half sunk into the ground.
        {
          const x = x0 + (i + h(8)) * cell;
          const z = z0 + (j + h(9)) * cell;
          if (
            w.canGrow(x, z) &&
            h(10) < (0.2 + w.forest(x, z) * 0.25) * g &&
            w.normalY(x, z) > 0.78
          ) {
            const scale = 0.75 + 0.35 * h(11);
            const y = w.height(x, z);
            const s = this.slot(owned, f.leaves.bush);
            if (s >= 0)
              f.leaves.bush.set(
                s,
                x,
                y + 0.35 * scale,
                z,
                scale,
                h(12) * 6.283,
                y,
              );
          }
        }
        // Rock: more on steep ground, a few anywhere (none on the road).
        {
          const x = x0 + (i + h(14)) * cell;
          const z = z0 + (j + h(15)) * cell;
          const ny = w.normalY(x, z, 1.5);
          const p = ny < 0.86 ? 0.45 : 0.09;
          if (
            Math.abs(w.roadDistance(x, z)) > 4.2 &&
            !w.caveAt(x, z) &&
            !w.inCastle(x, z, 78) &&
            h(16) < p * d
          ) {
            const big = h(17) > 0.85;
            const scale = big ? 1.6 + 1.4 * h(18) : 0.35 + 0.8 * h(18);
            const kind = biome.rocks[Math.floor(h(21) * biome.rocks.length)]!;
            this.plant(owned, solids, kind, x, z, scale, h(19) * 6.283, 0.15);
          }
        }
        // Flowers: his clusters of 3 to 10 within 1.5 m, on open grass.
        {
          const cx = x0 + (i + h(22)) * cell;
          const cz = z0 + (j + h(23)) * cell;
          if (
            h(24) < 0.12 * g &&
            w.canGrow(cx, cz) &&
            w.ground(cx, cz, w.normalY(cx, cz)) === "grass"
          ) {
            const n = 3 + Math.floor(h(25) * 8);
            for (let k = 0; k < n; k++) {
              const q = (m: number) =>
                hash2(gx * 13 + k, gz * 17 + m, w.seed + 4241);
              const x = cx + (q(1) - 0.5) * 3;
              const z = cz + (q(2) - 0.5) * 3;
              if (Math.abs(w.roadDistance(x, z)) < 3.2)
                continue;
              const y = w.height(x, z);
              const s = this.slot(owned, f.flowers);
              if (s >= 0)
                f.flowers.set(
                  s,
                  x,
                  y + 0.25,
                  z,
                  0.6 + 0.4 * q(3),
                  q(4) * 6.283,
                  y,
                );
            }
          }
        }
      }
    }
    for (const p of planFlora(w, c.cx, c.cz, CHUNK_SIZE, d)) this.plant(owned, solids, p.kind, p.x, p.z, p.scale, p.yaw);
    // The kit: landmarks, things along the road, small things on the grass.
    for (const p of planKit(w, c.cx, c.cz, CHUNK_SIZE, d)) {
      if (p.kind in PLANTS) {
        this.plant(owned, solids, p.kind as PlantKind, p.x, p.z, p.scale, p.yaw, p.sink);
        continue;
      }
      const pool = this.kit.pools[p.kind];
      const s = this.slot(owned, pool);
      if (s < 0) continue;
      const y = w.height(p.x, p.z);
      pool.set(s, p.x, y - p.sink * p.scale, p.z, p.scale, p.yaw, y);
    }
    this.owned.set(c.key, owned);
    this.solids.set(c.key, solids);
    c.propsPlaced = true;
  }

  private plant(owned: Owned[], solids: (() => void)[], kind: PlantKind, x: number, z: number, scale: number, yaw: number, sink = 0): void {
    const pool = this.kit.pools[kind];
    const s = this.slot(owned, pool);
    if (s < 0) return;
    const y = this.world.height(x, z);
    pool.set(s, x, y - sink * scale, z, scale, yaw, y);
    const { solid, size = 1 }: PlantSpec = PLANTS[kind];
    if (solid && this.opts.addSolid)
      for (const part of blueprintSolids(solid, [x, y, z], yaw, scale * size)) solids.push(this.opts.addSolid(part));
  }

  /** Gives a dropped chunk's slots back. */
  release(c: Chunk): void {
    const owned = this.owned.get(c.key);
    if (!owned) return;
    for (const [pool, slot] of owned) pool.release(slot);
    for (const remove of this.solids.get(c.key) ?? []) remove();
    this.solids.delete(c.key);
    this.owned.delete(c.key);
  }

  /** Every pool: his plants, then the kit's. */
  private readonly pools: InstancePool[];

  /** Every frame, after the camera moved: draws only what can be seen. */
  look(view: PoolView): void {
    for (const p of this.pools) p.look(view);
  }

  /** Around the minimap's drawing: it shows everything near, also behind the camera. */
  forMap(on: boolean): void {
    for (const p of this.pools) p.forMap(on && p.mapped);
    if (on) this.foliage.syncMap();
  }

  dispose(): void {
    this.foliage.dispose();
    this.kit.dispose();
    this.owned.clear();
  }
}
