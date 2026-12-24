import { beforeAll, describe, expect, it } from 'vitest';
import { loadRapier } from '../../src/game/physics/rapier';
import { CHUNK_SIZE, buildChunkGeometry } from '../../src/game/scene/chunks';
import { World } from '../../src/game/scene/terrain';
import { Vehicle } from '../../src/game/vehicle';
import { BIOMES, type Biome } from '../../src/game/world/biomes';
import { castleSolids } from '../../src/game/world/castle/layout';
import { planCastle } from '../../src/game/world/castle/plan';
import { STRUCTURE_CELL, type Structure } from '../../src/game/world/sites';
import { STRUCTURE_KINDS } from '../../src/game/world/structures';

beforeAll(loadRapier);

const world = new World(1337);
const structures: Structure[] = [];
for (let i = -12; i < 12; i++)
  for (let j = 0; j < 60; j++) {
    const s = world.sites.structureIn(i, j);
    if (s) structures.push(s);
  }

describe('biomes', () => {
  it('starts in the meadow and passes every biome along the road', () => {
    expect(world.biome(world.roadX(0), 0)).toBe('meadow');
    const seen = new Map<Biome, number>();
    for (let z = 0; z < 20000; z += 50) {
      const b = world.biome(world.roadX(z), z);
      seen.set(b, (seen.get(b) ?? 0) + 1);
    }
    for (const b of BIOMES) expect(seen.get(b) ?? 0, b).toBeGreaterThan(8);
  });

  it('never moves the road, whatever the biome', () => {
    for (let z = 0; z < 12000; z += 70)
      expect(world.height(world.roadX(z), z)).toBeCloseTo(world.roadHeight(z) - 0.05, 5);
  });
});

describe('structures', () => {
  it('finds every kind, each on level ground clear of the road', () => {
    expect(new Set(structures.map(s => s.kind)).size).toBe(STRUCTURE_KINDS.length);
    for (const s of structures) {
      expect(Math.abs(world.roadDistance(s.x, s.z))).toBeGreaterThan(s.radius + 10);
      for (let a = 0; a < 6; a++)
        expect(world.height(s.x + Math.sin(a) * s.radius * 0.8, s.z + Math.cos(a) * s.radius * 0.8)).toBeCloseTo(s.level, 3);
    }
  });

  it('is solid: a jeep driven at a castle wall stops', () => {
    const flat: World = Object.assign(new World(1), { height: () => 0, roadX: () => 0, roadSlope: () => 0 });
    const v = new Vehicle(flat);
    v.placeOnRoad(0);
    // Its bank and moat lie 9 m before its wall, which stands at x = 12..20, z = 34..26 of its own ground.
    const site = { x: -16, z: 66, level: 0, yaw: Math.PI };
    for (const s of castleSolids(planCastle({ kind: 'castle', ...site }, 1), site)) v.physics.addSolid(s);
    for (let i = 0; i < 300; i++) v.update(1 / 60, { throttle: 1, steer: 0 });
    expect(v.z).toBeLessThan(40);
    expect(v.z).toBeGreaterThan(28);
  });
});

it('lines up at chunk edges and builds fast enough to stream', () => {
  const t0 = performance.now();
  for (let k = 0; k < 20; k++) buildChunkGeometry(world, k % 5, 30 + Math.floor(k / 5), 24);
  expect((performance.now() - t0) / 20).toBeLessThan(40);
  const [a, b] = [buildChunkGeometry(world, 0, 30, 8), buildChunkGeometry(world, 1, 30, 8)];
  const [pa, pb] = [a.getAttribute('position'), b.getAttribute('position')];
  for (let j = 0; j < 9; j++) expect(pa.getY(j * 9 + 8)).toBeCloseTo(pb.getY(j * 9), 4);
  expect(CHUNK_SIZE).toBe(64);
});
