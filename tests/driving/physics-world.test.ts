import { beforeAll, expect, it } from 'vitest';
import { PhysicsWorld, STEP } from '../../src/game/physics/physics-world';
import { loadRapier } from '../../src/game/physics/rapier';
import { World } from '../../src/game/scene/terrain';

beforeAll(loadRapier);

it('works out the ground ahead bit by bit, never a whole tile in one step', () => {
  const world = new World(1337);
  let asked = 0;
  const physics = new PhysicsWorld({ height: (x, z) => (asked++, world.height(x, z)) });
  physics.focus(0, 0);
  let worst = 0;
  // Ten seconds straight on at 55 m/s, the top speed in the air.
  for (let i = 1; i < 10 / STEP; i++) {
    asked = 0;
    physics.focus(i * STEP * 12, i * STEP * 53);
    worst = Math.max(worst, asked);
    expect(physics.tileCount).toBeLessThanOrEqual(9);
  }
  // A tile is 625 heights; most of each was ready.
  expect(worst).toBeLessThan(320);
  physics.dispose();
});
