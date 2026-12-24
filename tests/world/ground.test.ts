import { beforeAll, describe, expect, it } from 'vitest';
import { PhysicsWorld, type Solid } from '../../src/game/physics/physics-world';
import { loadRapier, RAPIER } from '../../src/game/physics/rapier';
import { CHUNK_SIZE, NEAR_SEGMENTS } from '../../src/game/scene/chunks';
import { APRONS } from '../../src/game/world/grounds';
import { unevenness } from '../../src/game/scene/footing';
import { planKit } from '../../src/game/scene/kit';
import { QUALITY } from '../../src/game/scene/quality';
import { World } from '../../src/game/scene/terrain';
import { chunkAt, fieldOf, furnish } from './furnish';

beforeAll(loadRapier);

const world = new World(1337);

describe('the ground', () => {
  it.each(Object.values(QUALITY))('is drawn where the wheels find it, within a centimetre, at $name quality', ({ segments }) => {
    const physics = new PhysicsWorld(world);
    const field = fieldOf(world, 1, segments, NEAR_SEGMENTS);
    let worst = 0;
    for (const [z, side] of [[0, 0], [1000, 90], [5200, 0], [9000, -250], [12000, 40]] as const) {
      const x = world.roadX(z) + side;
      field.focus(x, z);
      field.build(Infinity);
      physics.focus(x, z);
      physics.rapier.step();
      for (let k = 0; k < 200; k++) {
        const [px, pz] = [x + Math.sin(k * 2.4) * k * 0.075, z + Math.cos(k * 2.4) * k * 0.075];
        const hit = physics.rapier.castRay(new RAPIER.Ray({ x: px, y: 500, z: pz }, { x: 0, y: -1, z: 0 }), 1000, true)!;
        worst = Math.max(worst, Math.abs(500 - hit.timeOfImpact - field.height(px, pz)));
      }
    }
    expect(worst).toBeLessThan(0.01);
    field.dispose();
    physics.dispose();
  });

  it('is drawn finer as the jeep comes near, without ever taking a chunk away', () => {
    const field = fieldOf(world, 3, 18, NEAR_SEGMENTS);
    const swapped: string[] = [];
    field.onSwap = (c) => swapped.push(c.key);
    field.focus(0, 0);
    field.build(Infinity);
    const squares = (key: string) => field.chunks.get(key)?.mesh?.geometry.userData.segments;
    expect([squares('0,0'), squares('0,1'), squares('0,3')]).toEqual([NEAR_SEGMENTS, NEAR_SEGMENTS, 18]);
    field.focus(0, CHUNK_SIZE * 2 + 5);
    expect(field.chunks.get('0,3')!.mesh).not.toBeNull();
    field.build(Infinity);
    expect(squares('0,3')).toBe(NEAR_SEGMENTS);
    expect(swapped).toContain('0,3');
    // The one it left behind is still fine: turning round builds nothing.
    expect(squares('0,0')).toBe(NEAR_SEGMENTS);
    field.dispose();
  });
});

describe('what stands on it', () => {
  it('takes its solid parts along when its chunk is dropped', async () => {
    const solids = new Set<Solid>();
    const all = await furnish(world, (s) => (solids.add(s), () => void solids.delete(s)));
    const chunks = Array.from({ length: 24 }, (_, k) => chunkAt((k % 4) - 2, Math.floor(k / 4)));
    for (const c of chunks) all.place(c);
    expect(solids.size).toBeGreaterThan(100);
    for (const c of chunks) all.release(c);
    expect(solids.size).toBe(0);
  });

  it('never leaves a wide thing hanging over a slope', () => {
    for (let cz = 0; cz < 120; cz++)
      for (let cx = -2; cx <= 2; cx++)
        for (const p of planKit(world, cx, cz, CHUNK_SIZE, 1)) {
          if (!['hay', 'camp', 'stand', 'crates', 'bricks', 'bench'].includes(p.kind)) continue;
          expect(unevenness(world, p.x, p.z, p.scale).drop, p.kind).toBeLessThanOrEqual((p.sink + (p.kind in APRONS ? 1.2 : 0)) * p.scale + 0.05);
        }
  });
});
