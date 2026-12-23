import { beforeAll, describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Vector3 } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { Bombs, type Blast, type Toucher } from '../../src/game/effects/bombs';
import { SlowMotion } from '../../src/game/effects/slow-motion';
import { loadRapier } from '../../src/game/physics/rapier';
import { World } from '../../src/game/scene/terrain';
import { Vehicle } from '../../src/game/vehicle';
import { BOMBS, BOMB_KINDS, bombsNear, type Bomb } from '../../src/game/world/bombs';

beforeAll(loadRapier);
const world = new World(1337);
const v = () => uniform(new Vector3(0, 1, 0)) as never;
const all = [...Array(12)].flatMap((_, i) => bombsNear(world, world.roadX(i * 300), i * 300, 150));

const setUp = () => {
  const blasts: Blast[] = [];
  const fires: number[] = [];
  const bombs = new Bombs(
    world, new Group(), { lightDir: v(), fogColor: v(), bounceColor: v(), fogFactor: uniform(0) as never }, false, () => new BoxGeometry(),
    { fire: (_x, _y, _z, _g, size) => void fires.push(size), sparks: () => {} },
    b => void blasts.push(b),
  );
  const run = (jeep: Toucher, seconds: number, friends: Toucher[] = []) => {
    for (let t = 0; t < seconds; t += 1 / 60) bombs.step(1 / 60, jeep, friends);
  };
  return { bombs, blasts, fires, run };
};
const at = (b: Bomb, dx = 0, dy = 0.9): Toucher => ({ x: b.x + dx, y: world.height(b.x, b.z) + b.up + dy, z: b.z, heading: 0, velocity: [0, 0, 0] });
const single = all.find(b => b.kind === 'tnt' && all.every(o => o === b || Math.hypot(o.x - b.x, o.z - b.z) > 12))!;

describe('bombs', () => {
  it('has every kind, same place each time, the big ones clear of the lane', () => {
    expect(new Set(all.map(b => b.kind)).size).toBe(BOMB_KINDS.length);
    expect(bombsNear(world, 0, 0, 150)).toEqual(bombsNear(world, 0, 0, 150));
    for (const b of all) if (b.kind !== 'mine') expect(Math.abs(world.roadDistance(b.x, b.z))).toBeGreaterThan(4);
  });

  it('leaves a jeep that drives past alone', () => {
    const t = setUp();
    t.run(at(single, 3), 2);
    expect(t.blasts).toHaveLength(0);
  });

  it('goes off once, after its fuse, when touched or landed on', () => {
    for (const dy of [0.9, 1.7]) {
      const t = setUp();
      t.run(at(single, 0, dy), BOMBS.tnt.fuse - 0.1);
      expect(t.blasts).toHaveLength(0);
      t.run(at(single, 0, dy), 3);
      expect(t.blasts.map(b => b.kind)).toEqual(['tnt']);
      expect(t.fires).toEqual([BOMBS.tnt.fire]);
    }
  });

  it('is not missed by a fast jeep on a slow machine', () => {
    const t = setUp();
    t.bombs.step(0, at(single, 100), []);
    t.bombs.step(0.1, { ...at(single), z: single.z + 3.4, velocity: [0, 0, 55] }, []);
    t.run(at(single, 40), 1);
    expect(t.blasts).toHaveLength(1);
  });

  it('goes off for a friend too', () => {
    const t = setUp();
    t.run(at(single, 30), 1, [at(single)]);
    expect(t.blasts).toHaveLength(1);
  });

  it('sets off the rest of the pile', () => {
    const top = all.find(b => b.kind === 'tnt' && b.up > 1.5)!;
    const t = setUp();
    t.run(at(top), 2);
    expect(t.blasts.length).toBeGreaterThanOrEqual(6);
  });

  it('stands again later, once the jeep is away', () => {
    const t = setUp();
    t.run(at(single, 40), 0.1);
    const n = t.bombs.count;
    t.run(at(single), 1);
    t.run(at(single, 100), 50);
    t.run(at(single, 200), 0.1);
    t.run(at(single, 90), 0.1);
    t.run(at(single), 1);
    expect(n).toBeGreaterThan(0);
    expect(t.blasts).toHaveLength(2);
  });
});

describe('blasts', () => {
  it('throw a near jeep up and away, and spare a far one', () => {
    const j = new Vehicle(world);
    j.placeOnRoad(0);
    for (let i = 0; i < 60; i++) j.update(1 / 60, { throttle: 0, steer: 0 });
    expect(j.blast([j.x + 40, j.y, j.z], 6, 8, 0.8)).toBe(0);
    const { x, y } = j;
    expect(j.blast([j.x - 1, j.y - 0.5, j.z], 6, 8, 0.8)).toBeGreaterThan(3);
    for (let i = 0; i < 25; i++) j.update(1 / 60, { throttle: 0, steer: 0 });
    expect(j.y).toBeGreaterThan(y + 1.2);
    expect(j.x).toBeGreaterThan(x + 0.5);
    for (let i = 0; i < 20; i++) j.blast([j.x, j.y, j.z], 6, 8, 0.8);
    for (let i = 0; i < 400; i++) j.update(1 / 60, { throttle: 0, steer: 0 });
    expect(j.airborne).toBe(false);
    expect(j.upright).toBeGreaterThan(0.7);
    j.dispose();
  });
});

describe('slow motion', () => {
  it('drops to a quarter speed, holds, and runs back up', () => {
    const s = new SlowMotion();
    expect(s.step(0.1)).toBeCloseTo(0.1);
    s.start();
    for (let i = 0; i < 10; i++) s.step(0.05);
    expect(s.pace).toBeCloseTo(0.25);
    for (let i = 0; i < 120; i++) s.step(0.05);
    expect(s.pace).toBe(1);
  });

  it('never happens in a race', () => {
    const s = new SlowMotion();
    s.start();
    s.step(0.2);
    s.allowed = false;
    expect(s.step(0.1)).toBeCloseTo(0.1);
    s.start();
    expect(s.step(0.1)).toBeCloseTo(0.1);
  });
});
