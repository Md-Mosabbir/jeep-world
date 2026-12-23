import { describe, expect, it } from 'vitest';
import { DataUtils, Group, MeshBasicMaterial, Vector2 } from 'three/webgpu';
import { float, uniform, vec3 } from 'three/tsl';
import { Wind, perlinTexture } from '../../src/game/scene/foliage';
import { GRASS_CELL, GRASS_MAP, Grass, GrassRings, LEASH, grassKey } from '../../src/game/scene/grass';
import { ChunkField } from '../../src/game/scene/chunks';
import { World, isGrassy } from '../../src/game/scene/terrain';
import { BIOMES } from '../../src/game/world/biomes';

const shading = { lightDir: vec3(0, 1, 0), fogFactor: float(0), fogColor: vec3(1, 1, 1), bounceColor: vec3(0, 0, 0) };

function makeGrass() {
  const world = new World(1337);
  const perlin = perlinTexture();
  const grass = new Grass(world, new Group(), { size: 40, subdivisions: 60, shading, wind: new Wind(perlin), perlin });
  return { world, grass };
}

const texel = (i: number, j: number) => {
  const w = (n: number) => ((n % GRASS_MAP) + GRASS_MAP) % GRASS_MAP;
  return w(j) * GRASS_MAP + w(i);
};

describe("Bruno Simon's grass on our hills", () => {
  it('lays out his field: three vertices per blade', () => {
    const { grass } = makeGrass();
    expect(grass.blades).toBe(60 * 60);
    expect(grass.mesh.geometry.getAttribute('position').count).toBe(60 * 60 * 3);
  });

  it('bakes the ground map around the view and only the new strip when it moves', () => {
    const { world, grass } = makeGrass();
    grass.focusOn(100, -250);
    expect(grass.pending).toBeGreaterThan(0);
    grass.layout(Infinity);
    expect(grass.pending).toBe(0);

    // A cell near the centre holds the height (whole metres + rest) and its square's key.
    const i = Math.floor(103 / GRASS_CELL);
    const j = Math.floor(-247 / GRASS_CELL);
    const t = texel(i, j);
    const h = DataUtils.fromHalfFloat(grass.data[t * 4]!) + DataUtils.fromHalfFloat(grass.data[t * 4 + 2]!);
    expect(h).toBeCloseTo(world.height((i + 0.5) * GRASS_CELL, (j + 0.5) * GRASS_CELL), 2);
    expect(DataUtils.fromHalfFloat(grass.data[t * 4 + 3]!)).toBe(grassKey(i, j));

    // Moving 3 m forward queues only about a 6-cell strip, not the whole map.
    grass.focusOn(100, -247);
    const strip = grass.pending;
    expect(strip).toBeGreaterThan(0);
    expect(strip).toBeLessThan(6);
    grass.layout(Infinity);
  });

  it('grows on open ground in every biome, in its own colour', () => {
    const { world } = makeGrass();
    const seen = new Map<string, string>();
    for (let z = 0; z < 20000; z += 100) {
      const x = world.roadX(z) + 30;
      const w = world.biomes(x, z);
      const b = world.biome(x, z);
      if (w[b] < 0.95 || !isGrassy(world.ground(x, z, 1))) continue;
      seen.set(b, world.grass(x, z).colour.map(c => c.toFixed(1)).join());
    }
    expect([...seen.keys()].sort()).toEqual([...BIOMES].sort());
    expect(new Set(seen.values()).size).toBe(BIOMES.length);
  });

  it('is short in some places and tall in others, in every biome', () => {
    const { world } = makeGrass();
    const heights = new Map<string, number[]>();
    for (let z = 0; z < 20000; z += 40) {
      const x = world.roadX(z) + 30;
      const b = world.biome(x, z);
      if (world.biomes(x, z)[b] > 0.95) heights.set(b, [...(heights.get(b) ?? []), world.grass(x, z).height]);
    }
    expect(heights.size).toBe(BIOMES.length);
    for (const [b, h] of heights) expect(Math.max(...h) / Math.min(...h), b).toBeGreaterThan(2.5);
  });

  it('leaves no grass from the old place after a jump', () => {
    const { grass } = makeGrass();
    grass.focusOn(0, 0);
    grass.layout(Infinity);
    // 640 m on, where the keys repeat.
    grass.focusOn(30, 640);
    const none = DataUtils.toHalfFloat(255);
    for (let t = 0; t < GRASS_MAP * GRASS_MAP; t++) if (grass.data[t * 4 + 3] !== none) throw new Error(`cell ${t} is stale`);
  });

  it('never passes off old ground as new when it is outrun', () => {
    const { world, grass } = makeGrass();
    grass.focusOn(0, 0);
    grass.layout(Infinity);
    // Flying 640 m, where the keys repeat, in small steps and with no turn for the job.
    for (let z = 0; z <= 640; z += 8) grass.focusOn(0, z);
    const check = () => {
      let shown = 0;
      for (let j = 1250; j < 1310; j++)
        for (let i = -30; i < 30; i++) {
          const t = texel(i, j) * 4;
          if (DataUtils.fromHalfFloat(grass.data[t + 3]!) !== grassKey(i, j)) continue;
          shown++;
          const h = DataUtils.fromHalfFloat(grass.data[t]!) + DataUtils.fromHalfFloat(grass.data[t + 2]!);
          expect(h).toBeCloseTo(world.height((i + 0.5) * GRASS_CELL, (j + 0.5) * GRASS_CELL), 1);
        }
      return shown;
    };
    expect(check()).toBe(0);
    grass.layout(Infinity);
    expect(check()).toBe(3600);
  });

  it('stands on the drawn ground, and waits where there is none', () => {
    const world = new World(1337);
    const field = new ChunkField(world, new Group(), new MeshBasicMaterial(), 1, 24);
    const perlin = perlinTexture();
    const grass = new Grass(world, new Group(), { size: 40, subdivisions: 10, shading, wind: new Wind(perlin), perlin, ground: field });
    grass.focusOn(32, 32);
    grass.layout(Infinity);
    expect(grass.pending).toBeGreaterThan(0);
    field.focus(32, 32);
    field.build(Infinity);
    grass.layout(Infinity);
    expect(grass.pending).toBe(0);
    // The formula at every corner of the mesh, and between two corners in between.
    const s = 64 / 24;
    expect(field.height(5 * s + 1e-4, 7 * s + 1e-4)).toBeCloseTo(world.height(5 * s, 7 * s), 2);
    for (const j of [6, 7]) expect(field.height(5.5 * s, j * s + 1e-6)).toBeCloseTo((world.height(5 * s, j * s) + world.height(6 * s, j * s)) / 2, 2);
  });

  it('keys tell the 64 m squares apart, also below zero', () => {
    expect(grassKey(0, 0)).toBe(0);
    expect(grassKey(-1, 0)).toBe(3);
    expect(grassKey(GRASS_MAP, 0)).toBe(1);
    expect(grassKey(0, -1)).toBe(12);
    expect(grassKey(5, 5)).not.toBe(grassKey(5 + GRASS_MAP, 5));
  });
});

describe('the leash', () => {
  it('keeps the grass where it is until the jeep has gone far enough, then follows', () => {
    const p = perlinTexture();
    const center = uniform(new Vector2());
    const world = new World(1337);
    const rings = new GrassRings(world, new Group(), { near: 40, nearBlades: 20, far: 80, farBlades: 20, bladeFor: 40 } as never, { shading, wind: new Wind(p), perlin: p, center });
    rings.follow(100, 50);
    rings.layout();
    // Rolling, turning and driving about on the spot moves nothing.
    for (const [dx, dz] of [[3, 0], [-6, 5], [0, -10], [8, 8]] as const) {
      rings.follow(100 + dx, 50 + dz);
      expect(center.value.toArray()).toEqual([100, 50]);
      expect(rings.ready).toBe(false);
    }
    rings.follow(100 + LEASH + 5, 50);
    expect(center.value.x).toBeCloseTo(105);
    expect(rings.ready).toBe(true);
    rings.dispose();
  });
});
