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
import {
  FolioFoliage,
  TREE_KINDS,
  TREES,
  type ShadingContext,
  type TreeKind,
} from "./foliage";
import { KIT_KINDS, Kit, planKit, planLandmarks, type KitKind } from "./kit";
import { boardsIn } from "./boards";
import { polesIn } from "./power-line";
import { isTaken, takenBy } from "./footing";
import { SPECS } from "../world/biomes";
import { planFlora } from "../world/flora";
import { PLANTS, type PlantKind, type PlantSpec } from "../world/plants";
import type { InstancePool, PoolView } from "./instance-pool";
import type { Models } from "./models";
import { blueprintSolids, footOf, topOf, type Blueprint } from "../world/blueprint";
import { KIT_SOLIDS, TREE_SOLIDS } from "../world/solids";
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
  /** Shapes are made later, while the game runs (Kit.dress). */
  later?: boolean;
  /** 0 by day, 1 at night (lamps and embers glow). */
  night: Node<"float">;
}

/** Leaf balls per tree kind, from his models. */
const LEAVES_PER_TREE = Math.max(
  ...TREE_KINDS.map((k) => TREES[k].leaves.length),
);

/** A loose thing lower than this over the ground stops nothing: the wheels roll over it. */
const LOW = 0.45;

type Owned = [{ release(slot: number): void }, number];

const isKit = (k: KitKind): k is (typeof KIT_KINDS)[number] => (KIT_KINDS as readonly string[]).includes(k);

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
    const trees = Object.fromEntries(
      TREE_KINDS.map((k) => [k, per({ oak: 8, birch: 7, cherry: 6, blossom: 12, gilded: 7, pale: 13, jade: 5, jadeTwin: 4 }[k])]),
    ) as Record<TreeKind, number>;
    this.foliage = new FolioFoliage(group, {
      ctx: opts.shading,
      shadows: opts.shadows,
      trunkCapacity: trees,
      leafCapacity: {
        ...(Object.fromEntries(TREE_KINDS.map((k) => [k, trees[k] * Math.min(LEAVES_PER_TREE, TREES[k].leaves.length)])) as Record<TreeKind, number>),
        bush: per(20),
      },
      flowerCapacity: per(48),
    });

    this.kit = new Kit(group, {
      ctx: opts.shading,
      wind: this.foliage.wind,
      perlin: this.foliage.perlin,
      // Not at low quality: it is a few more reads per pixel.
      painted: opts.shadows,
      night: opts.night,
      maxChunks: opts.maxChunks,
      density: opts.density,
      shadows: opts.shadows,
      models: opts.models,
      ...(opts.later ? { later: true } : {}),
    });
    this.pools = [...this.foliage.pools(), ...Object.values(this.kit.pools)];
  }

  /** Total instances in use, per kind. */
  counts(): Record<PropKind, number> {
    const f = this.foliage;
    return {
      ...(Object.fromEntries(TREE_KINDS.map((k) => [k, f.trunks[k].used])) as Record<TreeKind, number>),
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
    solids: (() => void)[],
    kind: TreeKind,
    x: number,
    z: number,
    scale: number,
    yaw: number,
  ): void {
    const f = this.foliage;
    const y = this.world.height(x, z) - 0.15;
    const leaves: readonly (readonly [number, number, number, number])[] = TREES[kind].leaves;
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
    this.block(solids, TREE_SOLIDS[kind], x, y, z, yaw, scale);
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
    if (this.work?.chunk === c) this.finish();
    if (c.propsPlaced) return;
    const steps = this.steps(c);
    while (!steps.next().done);
  }

  /** The chunk being planted, a few squares at a time. */
  private work: { chunk: Chunk; steps: Generator<void, void> } | null = null;

  private finish(): void {
    const { work } = this;
    this.work = null;
    while (work && !work.steps.next().done);
  }

  /** Plants for up to `ms`: first what it had begun, then whatever `next` says. What it has no time to finish goes on in the next call. */
  plantFor(ms: number, next: () => Chunk | undefined): void {
    const t0 = performance.now();
    do {
      if (!this.work) {
        const chunk = next();
        if (!chunk) return;
        this.work = { chunk, steps: this.steps(chunk) };
      }
      if (this.work.steps.next().done) this.work = null;
    } while (performance.now() - t0 < ms);
  }

  private *steps(c: Chunk): Generator<void, void> {
    const w = this.world;
    const f = this.foliage;
    const owned: Owned[] = [];
    const solids: (() => void)[] = [];
    // From the start, so that a chunk dropped half planted gives everything back.
    this.owned.set(c.key, owned);
    this.solids.set(c.key, solids);
    const cell = 8;
    const cells = CHUNK_SIZE / cell;
    const d = this.opts.density;
    const x0 = c.cx * CHUNK_SIZE;
    const z0 = c.cz * CHUNK_SIZE;
    // Nothing grows through what is built here.
    const built = planKit(w, c.cx, c.cz, CHUNK_SIZE, d);
    yield;
    const taken = [
      ...takenBy(built),
      ...takenBy(planLandmarks(w, c.cx, c.cz, CHUNK_SIZE)),
      ...boardsIn(w, z0 - 8, z0 + CHUNK_SIZE + 8),
      ...polesIn(w, z0 - 8, z0 + CHUNK_SIZE + 8),
    ];
    for (let j = 0; j < cells; j++) {
      for (let i = 0; i < cells; i++) {
        if (i % 2 === 0) yield;
        const gx = c.cx * cells + i;
        const gz = c.cz * cells + j;
        const h = (k: number) => hash2(gx, gz, w.seed + k * 7919);
        const biome = SPECS[w.biome(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell)];
        const g = biome.green * d;
        const { kinds: trees, share: wooded } = biome.trees;
        // The biome's own plants: at most one on each square.
        if (biome.plants.length) {
          const x = x0 + (i + 0.15 + 0.7 * h(31)) * cell;
          const z = z0 + (j + 0.15 + 0.7 * h(32)) * cell;
          let r = h(33);
          for (const [kind, chance] of biome.plants) {
            if (r < chance * d) {
              if (w.canGrow(x, z) && !isTaken(taken, x, z, 1) && w.normalY(x, z, 1.5) > 0.8) {
                const scale = 0.75 + 0.7 * h(34);
                this.plant(owned, solids, kind, x, z, scale, h(35) * 6.283);
                const { company, size = 1 }: PlantSpec = PLANTS[kind];
                for (let k = 0; company && k < 2 + 3 * h(36); k++) {
                  const a = (k + h(37)) * 1.9;
                  const r = size * scale * (0.2 + 0.09 * (k % 3));
                  const [cx, cz] = [x + Math.sin(a) * r, z + Math.cos(a) * r];
                  if (w.canGrow(cx, cz) && Math.abs(w.roadDistance(cx, cz)) > 4.2) this.plant(owned, solids, company, cx, cz, 0.6 + 0.35 * ((k * 0.37 + h(38)) % 1), a * 3);
                }
              }
              break;
            }
            r -= chance * d;
          }
        }
        // Tree: in forests, now and then alone in the open.
        {
          const x = x0 + (i + 0.15 + 0.7 * h(1)) * cell;
          const z = z0 + (j + 0.15 + 0.7 * h(2)) * cell;
          if (w.canGrow(x, z) && !isTaken(taken, x, z, 0.5)) {
            const fo = w.forest(x, z);
            const ny = w.normalY(x, z, 1.5);
            const p = fo > 0.52 ? 0.45 + (fo - 0.52) * 1.6 : 0.04 + 0.2 * (wooded > 1 ? 1 : 0);
            if (h(3) < p * wooded * d && ny > 0.8) {
              const kind = trees[Math.min(trees.length - 1, Math.floor(h(4) * trees.length))]!;
              this.tree(owned, solids, kind, x, z, 0.8 + 0.35 * h(5), h(6) * 6.283);
            }
          }
        }
        // Bush: his foliage ball, half sunk into the ground.
        {
          const x = x0 + (i + h(8)) * cell;
          const z = z0 + (j + h(9)) * cell;
          if (
            w.canGrow(x, z) &&
            !isTaken(taken, x, z, 0.5) &&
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
          if (h(16) < p * d) {
            const big = h(17) > 0.85;
            const scale = big ? 1.6 + 1.4 * h(18) : 0.35 + 0.8 * h(18);
            // No part of it on the road, in a lake, or inside what is built.
            if (Math.abs(w.roadDistance(x, z)) > 4.2 + scale && w.canGrow(x, z) && !isTaken(taken, x, z, scale)) {
              const kind = biome.rocks[Math.floor(h(21) * biome.rocks.length)]!;
              this.plant(owned, solids, kind, x, z, scale, h(19) * 6.283);
            }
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
    yield;
    const flora = planFlora(w, c.cx, c.cz, CHUNK_SIZE, d);
    for (const [n, p] of flora.entries()) {
      if (n % 24 === 0) yield;
      if (!isTaken(taken, p.x, p.z, 0)) this.plant(owned, solids, p.kind, p.x, p.z, p.scale, p.yaw);
    }
    yield;
    // The kit: landmarks, things along the road, small things on the grass.
    for (const p of built) {
      if (p.kind in PLANTS) {
        this.plant(owned, solids, p.kind as PlantKind, p.x, p.z, p.scale, p.yaw, p.sink);
        continue;
      }
      const pool = this.kit.pools[p.kind];
      const s = this.slot(owned, pool);
      if (s < 0) continue;
      const y = w.height(p.x, p.z);
      pool.set(s, p.x, y - p.sink * p.scale, p.z, p.scale, p.yaw, y);
      const solid = isKit(p.kind) ? KIT_SOLIDS[p.kind] : null;
      if (solid) this.block(solids, solid, p.x, y - p.sink * p.scale, p.z, p.yaw, p.scale);
    }
    c.propsPlaced = true;
  }

  private plant(owned: Owned[], solids: (() => void)[], kind: PlantKind, x: number, z: number, scale: number, yaw: number, sink?: number): void {
    const pool = this.kit.pools[kind];
    const s = this.slot(owned, pool);
    if (s < 0) return;
    const { solid, solidFrom = 0, size = 1, sink: deep = 0 }: PlantSpec = PLANTS[kind];
    const y = this.world.height(x, z);
    let foot = y - (sink ?? deep * size) * scale;
    if (solid && sink === undefined) {
      // On a slope its lower side would hang in the air.
      const up = this.world.normalY(x, z);
      foot -= Math.min(footOf(solid) * Math.sqrt(1 / (up * up) - 1), 0.5) * size * scale;
    }
    pool.set(s, x, foot, z, scale, yaw, y);
    if (!solid || (!this.opts.models && !(PLANTS[kind] as PlantSpec).shape) || scale < solidFrom) return;
    const tall = solid.filter((p) => !("piece" in p) && foot + topOf(p) * size * scale > y + LOW);
    this.block(solids, tall, x, foot, z, yaw, scale * size);
  }

  private block(solids: (() => void)[], parts: Blueprint, x: number, y: number, z: number, yaw: number, scale: number): void {
    const { addSolid } = this.opts;
    if (addSolid) for (const part of blueprintSolids(parts, [x, y, z], yaw, scale)) solids.push(addSolid(part));
  }

  /** Gives a dropped chunk's slots back. */
  release(c: Chunk): void {
    if (this.work?.chunk === c) this.work = null;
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

  /** Keeps everything out of the picture, or lets it in. */
  hold(on: boolean): void {
    for (const p of this.pools) {
      p.held = on;
      p.forMap(false);
    }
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
