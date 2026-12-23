import { describe, expect, it } from 'vitest';
import { Group, Vector3 } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { Leaves } from '../../src/game/effects/leaves';

const v = () => uniform(new Vector3(0, 1, 0)) as never;
const land = { height: () => 2, waterLevel: () => -Infinity, biome: () => 'meadow' as const, forest: () => 1, roadX: () => 0 };
const calm = { x: 1, z: 0, strength: 0.25 };
const jeep = { x: 0, y: 2.8, z: 0, velocity: [0, 0, 0] as const };
const make = () => {
  const l = new Leaves(land, new Group(), { lightDir: v(), fogColor: v(), bounceColor: v(), fogFactor: uniform(0) as never }, 200);
  for (let i = 0; i < 20; i++) l.step(1 / 60, jeep, calm, 0);
  return l;
};
const heights = (l: Leaves) => Array.from({ length: 200 }, (_, i) => (l.mesh.material, (l as unknown as { place: { getY(i: number): number } }).place.getY(i)));

describe('leaves', () => {
  it('lie still on the ground when nothing happens', () => {
    const l = make();
    expect(l.moving).toBe(0);
    for (const y of heights(l)) expect(y).toBeCloseTo(2.05, 5);
  });

  it('fly from a blast and settle again', () => {
    const l = make();
    l.blow(0, 0, 40);
    for (let i = 0; i < 12; i++) l.step(1 / 60, jeep, calm, 0);
    expect(Math.max(...heights(l))).toBeGreaterThan(2.6);
    for (let i = 0; i < 1200; i++) l.step(1 / 60, jeep, calm, 0);
    expect(l.moving).toBe(0);
  });

  it('are carried by a gale, less so when wet', () => {
    const count = (wet: number) => {
      const l = make();
      let n = 0;
      for (let i = 0; i < 200; i++) l.step(1 / 60, jeep, { ...calm, strength: 1.1 }, wet), (n += l.moving);
      return n;
    };
    const dry = count(0);
    expect(dry).toBeGreaterThan(500);
    expect(count(1)).toBeLessThan(dry / 2);
  });
});
