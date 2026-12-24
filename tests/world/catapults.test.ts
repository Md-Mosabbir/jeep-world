import { describe, expect, it } from 'vitest';
import { World } from '../../src/game/scene/terrain';
import { PADS, PAD_CELL, PAD_SIZES, type Pad } from '../../src/game/world/catapults';

const world = new World(1337);
const N = 9;
const pads: Pad[] = [];
for (let i = -N; i < N; i++) for (let j = -N; j < N; j++) {
  const p = world.catapults.padIn(i, j);
  if (p) pads.push(p);
}

describe('where the catapults stand', () => {
  it('has them all over the land, in every size, the same for everyone', () => {
    const share = pads.length / (4 * N * N);
    expect(share).toBeGreaterThan(0.4);
    for (const size of PAD_SIZES) expect(pads.filter(p => p.size === size).length).toBeGreaterThan(pads.length * 0.08);
    const other = new World(1337);
    expect(other.catapults.padIn(Math.floor(pads[3]!.x / PAD_CELL), Math.floor(pads[3]!.z / PAD_CELL))).toEqual(pads[3]);
  });

  it('keeps them off the road, the water and what is built', () => {
    for (const p of pads) {
      expect(Math.abs(world.roadDistance(p.x, p.z))).toBeGreaterThan(10);
      expect(world.water(p.x, p.z)?.d ?? 9).toBeGreaterThan(1);
      expect(world.canGrow(p.x, p.z)).toBe(false);
      expect(Math.abs(world.height(p.x, p.z) - p.y)).toBeLessThan(0.02);
    }
  });

  it('throws at dry, open ground, further the bigger it is', () => {
    for (const p of pads) {
      const [x, , z] = p.lands;
      expect(world.water(x, z)?.d ?? 9).toBeGreaterThan(1);
      const far = Math.hypot(x - p.x, z - p.z);
      expect(far).toBeGreaterThanOrEqual(PADS[p.size].throws[0] - 1e-6);
      expect(far).toBeLessThanOrEqual(PADS[p.size].throws[1] + 1e-6);
      expect(Math.hypot(...p.speed)).toBeLessThan(85);
    }
  });
});
