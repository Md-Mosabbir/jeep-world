import { beforeAll, describe, expect, it } from 'vitest';
import { PhysicsWorld } from '../../src/game/physics/physics-world';
import { loadRapier } from '../../src/game/physics/rapier';
import { World } from '../../src/game/scene/terrain';
import { Vehicle } from '../../src/game/vehicle';
import { blueprintSolids, type Blueprint } from '../../src/game/world/blueprint';
import { PLANTS, PLANT_KINDS, type PlantSpec } from '../../src/game/world/plants';
import { KIT_SOLIDS, TREE_SOLIDS } from '../../src/game/world/solids';

beforeAll(loadRapier);

const flat: World = Object.assign(new World(1), { height: () => 0, roadX: () => 0, roadSlope: () => 0 });

/** Drives at `speed` at a thing `off` metres to the side of the nose, and says how it went. */
function driveAt(parts: Blueprint, { speed = 14, off = 0, scale = 1, sink = 0, yaw = 0 } = {}) {
  const v = new Vehicle(flat);
  v.placeOnRoad(0);
  const gas = () => ({ throttle: v.speed < speed ? 1 : 0, steer: 0 });
  for (let i = 0; i < 300; i++) v.update(1 / 60, gas());
  const at = v.z + 8;
  const [rest, heading] = [v.y, v.heading];
  for (const s of blueprintSolids(parts, [v.x + off, -sink, at], yaw, scale)) v.physics.addSolid(s);
  let [rise, upright] = [0, 1];
  for (let i = 0; i < 150; i++) {
    v.update(1 / 60, gas());
    rise = Math.max(rise, v.y - rest);
    upright = Math.min(upright, v.upright);
  }
  const out = { past: v.z - at, side: v.x, speed: Math.hypot(v.motion[0], v.motion[2]), turn: Math.abs(v.heading - heading), rise, upright, flips: v.flips };
  v.dispose();
  return out;
}

const spec = (kind: keyof typeof PLANTS): PlantSpec => PLANTS[kind];
const PLANTED_TREES = ['cactus', 'paleTree', 'pine', 'pineTall', 'twistedTree', 'deadPine', 'pillar', 'bigMushroom', 'twinCaps', 'moonBell', 'giantAgaric', 'giantBolete', 'blushParasol', 'crimsonAgaric', 'crimsonParasol', 'emberBell', 'ghostHat', 'ghostBell'] as const;
const NEW_SOFT = ['petalPoppies', 'whiteIris', 'blushClover', 'tealFerns', 'jadeReeds', 'sunSpires', 'voidLilies', 'violetWisps', 'crimsonFerns', 'fireLilies', 'ashGrass', 'lavaLilies', 'greyAloes', 'cloudHeap', 'goldLilies', 'pearlViolets', 'sunReeds', 'ghostLilies', 'ashFerns', 'mourningViolets', 'wheat', 'fieldPoppies', 'cornflowers'] as const;
const SOFT = ['poppies', 'lilies', 'violets', 'daisies', 'clover', 'reeds', 'ferns', 'nightLilies', 'agaves', 'aloes', 'strawGrass', 'desertBloom', 'frostFerns', 'snowdrops', 'frozenReeds', 'torchLilies', 'redAgaves', 'emberGrass', 'glowLilies', 'deepFerns', 'nightViolets', ...NEW_SOFT] as const;

describe('what stops the jeep', () => {
  it.each(Object.entries(TREE_SOLIDS))('%s: a jeep driven at its trunk stops there and stays on its wheels', (_, solid) => {
    for (const speed of [6, 24]) {
      const r = driveAt(solid, { speed, sink: 0.15 });
      expect(r.past).toBeLessThan(0);
      expect(r.rise).toBeLessThan(0.3);
      expect(r.upright).toBeGreaterThan(0.9);
    }
  });

  it.each(PLANTED_TREES)('%s: the same', (kind) => {
    const { solid, size = 1, sink = 0 } = spec(kind);
    const r = driveAt(solid!, { speed: 14, scale: size, sink });
    expect(r.past).toBeLessThan(0);
    expect(r.rise).toBeLessThan(0.3);
  });

  it('soft plants have nothing to bump into, and every other plant has', () => {
    for (const kind of PLANT_KINDS) expect(!spec(kind).solid, kind).toBe((SOFT as readonly string[]).includes(kind));
  });

  it('big rocks, fences, hay and lamps stop it too', () => {
    const { solid, sink } = spec('rock1');
    expect(driveAt(solid!, { scale: 2, sink: sink! * 2 }).past).toBeLessThan(0);
    for (const kind of ['fence', 'hay', 'lamp', 'camp', 'bench'] as const) expect(driveAt(KIT_SOLIDS[kind]!, { yaw: kind === 'fence' ? Math.PI / 2 : 0 }).past, kind).toBeLessThan(0);
  });
});

describe('how a hit feels', () => {
  it('slides off a trunk that it only clips', () => {
    for (const speed of [6, 14, 24]) {
      const r = driveAt(TREE_SOLIDS.oak, { speed, off: 0.9 });
      expect(r.past).toBeGreaterThan(3);
      expect(r.speed).toBeGreaterThan(speed * 0.9);
      expect(r.rise).toBeLessThan(0.3);
      expect(r.flips).toBe(0);
    }
  });

  it('scrapes along a wall instead of sticking to it', () => {
    const wall: Blueprint = [{ at: [0, 0.5, 0], colour: 0, box: [0.3, 3, 60] }];
    const r = driveAt(wall, { speed: 24, off: 1.5, yaw: -0.4 });
    expect(r.turn).toBeCloseTo(0.4, 1);
    expect(r.speed).toBeGreaterThan(20);
    expect(r.rise).toBeLessThan(0.1);
  });

  it('never gets its wheels up on a fence', () => {
    const row: Blueprint = Array.from({ length: 20 }, (_, i) => ({ at: [0, 0.35, (i - 10) * 2.5], colour: 0, box: [0.16, 1.5, 2.66] }));
    const v = new Vehicle(flat);
    v.placeOnRoad(0);
    for (const s of blueprintSolids(row, [0.84, 0, v.z], 0)) v.physics.addSolid(s);
    // Set down right over it: the wheels find the ground, not the rail.
    v.lift(0.8);
    let onTop = 0;
    for (let i = 0; i < 300; i++) {
      v.update(1 / 60, { throttle: 1, steer: 0 });
      if (v.y > 1.6 && v.contact.some(Boolean)) onTop++;
    }
    expect(onTop).toBe(0);
    expect(v.upright).toBeGreaterThan(0.95);
    v.dispose();
  });

  it('rolls over logs and stumps', () => {
    for (const kind of ['log', 'stump'] as const)
      for (const speed of [4, 10, 24]) {
        const r = driveAt(KIT_SOLIDS[kind]!, { speed, sink: 0.08 });
        expect(r.past, `${kind} at ${speed}`).toBeGreaterThan(1);
        expect(r.rise).toBeLessThan(0.4);
      }
  });

  it('is never thrown over by a rock, however fast', () => {
    const { solid, sink } = spec('rock1');
    for (const scale of [0.8, 1.1, 2])
      for (const off of [0, 0.8]) {
        const r = driveAt(solid!, { speed: 24, scale, off, sink: sink! * scale });
        expect(r.upright, `${scale} ${off}`).toBeGreaterThan(0.8);
        expect(r.flips).toBe(0);
      }
  });

  it('gets down by itself when it is hung up on a pillar', () => {
    const v = new Vehicle(flat);
    v.placeOnRoad(0);
    v.physics.addSolid({ kind: 'post', at: [0, 1, v.z], radius: 0.5, half: 1 });
    v.lift(2.6);
    for (let i = 0; i < 900; i++) v.update(1 / 60, { throttle: 0, steer: 0 });
    expect(v.contact.every(Boolean)).toBe(true);
    expect(v.y).toBeLessThan(1.2);
    v.dispose();
  });
});

describe('the solid things Rapier has', () => {
  it('are only those near the jeep, and none once they are taken away', () => {
    const physics = new PhysicsWorld(flat);
    physics.focus(0, 0);
    const bare = physics.rapier.colliders.len();
    const remove = Array.from({ length: 100 }, (_, i) => physics.addSolid({ kind: 'post', at: [8, 1, i * 10], radius: 0.2, half: 1 }));
    expect(physics.solids.count).toBe(100);
    expect(physics.solids.live).toBeLessThan(10);
    expect(physics.rapier.colliders.len()).toBe(bare + physics.solids.live);
    for (let z = 0; z <= 500; z += 5) physics.focus(0, z);
    expect(physics.solids.live).toBeGreaterThan(5);
    expect(physics.solids.live).toBeLessThan(15);
    const ground = physics.rapier.colliders.len() - physics.solids.live;
    for (const r of remove) r();
    expect([physics.solids.count, physics.solids.live]).toEqual([0, 0]);
    expect(physics.rapier.colliders.len()).toBe(ground);
    physics.dispose();
  });
});
