import { describe, expect, it } from 'vitest';
import { CHUNK_SIZE } from '../../src/game/scene/chunks';
import { MODELS, readShapes } from '../../src/game/scene/models';
import { ROAD_HALF_WIDTH, World } from '../../src/game/scene/terrain';
import { BIOMES, SPECS, type Biome } from '../../src/game/world/biomes';
import { planFlora } from '../../src/game/world/flora';
import { PLANTS, PLANT_KINDS, type PlantSpec } from '../../src/game/world/plants';
import { plantFile } from './plant-file';

const world = new World(1337);
const along = (chunks: number) =>
  Array.from({ length: chunks }, (_, cz) => planFlora(world, Math.floor(world.roadX(cz * CHUNK_SIZE) / CHUNK_SIZE), cz, CHUNK_SIZE, 1));

const STONES = /rock|stone|basalt/i;

describe('downloaded plants', () => {
  it('reads every model, standing on the ground, light enough to draw by the hundred', () => {
    const shapes = readShapes(plantFile());
    for (const name of MODELS) {
      const g = shapes[name];
      const { count } = g.getAttribute('position');
      expect(g.index!.count / 3, name).toBeGreaterThan(90);
      expect(Math.max(...g.index!.array), name).toBeLessThan(count);
      g.computeBoundingBox();
      expect(Math.abs(g.boundingBox!.min.y), name).toBeLessThan(0.15 * g.boundingBox!.max.y);
      expect(Array.from(g.getAttribute('position').array).every(Number.isFinite), name).toBe(true);
    }
  });

  it('gives each biome plants of its own', () => {
    const owner = new Map<string, Biome>();
    for (const b of BIOMES) {
      expect(SPECS[b].flora.length).toBeGreaterThanOrEqual(3);
      for (const [kind] of [...SPECS[b].flora, ...SPECS[b].plants]) {
        // Stones may be shared.
        if (!STONES.test(kind)) expect(owner.has(kind), kind).toBe(false);
        owner.set(kind, b);
      }
    }
    // Every kind there is grows somewhere, but for the stones, which biomes may share.
    for (const kind of PLANT_KINDS) if (!STONES.test(kind)) expect(owner.has(kind), kind).toBe(true);
  });
});

describe('where small plants grow', () => {
  it('is the same every time, on the right chunk and off the road', () => {
    expect(planFlora(world, 0, 3, CHUNK_SIZE, 1)).toEqual(planFlora(world, 0, 3, CHUNK_SIZE, 1));
    for (const [cz, list] of along(30).entries())
      for (const p of list) {
        expect(Math.floor(p.z / CHUNK_SIZE)).toBe(cz);
        expect(Math.abs(world.roadDistance(p.x, p.z))).toBeGreaterThan(ROAD_HALF_WIDTH + 2);
        expect(SPECS[world.biome(p.x, p.z)].flora.some(([kind]) => kind === p.kind)).toBe(true);
      }
  });

  it('has sprouts and giants, and plenty of both', () => {
    const all = along(60).flat();
    expect(all.length / 60).toBeGreaterThan(12);
    const sizes = all.map(p => p.scale).sort((a, b) => a - b);
    expect(sizes[Math.floor(sizes.length * 0.1)]).toBeLessThan(0.62);
    expect(sizes[Math.floor(sizes.length * 0.98)]).toBeGreaterThan(1.6);
  });

  it('stays within what a phone or laptop can draw', () => {
    const shapes = readShapes(plantFile());
    const cost = along(60).map(list => list.reduce((n, p) => n + shapes[(PLANTS[p.kind] as PlantSpec).model!].index!.count / 3, 0));
    expect(cost.reduce((a, b) => a + b, 0) / cost.length).toBeLessThan(14000);
  });
});
