import { Group } from 'three/webgpu';
import { beforeAll, describe, expect, it } from 'vitest';
import { Toys } from '../../src/game/effects/toys';
import { loadRapier } from '../../src/game/physics/rapier';
import { FriendBodies, type Bump, type Followed } from '../../src/game/physics/friends';
import { Ball, kick } from '../../src/game/physics/toys';
import { World } from '../../src/game/scene/terrain';
import { shading } from '../world/furnish';
import { Vehicle, type DriveInput } from '../../src/game/vehicle';
import { MASS } from '../../src/game/vehicle/vehicle';
import type { Structure } from '../../src/game/world/sites';
import { blueprintSolids } from '../../src/game/world/blueprint';
import { STRUCTURES } from '../../src/game/world/structures';
import { footballsNear } from '../../src/game/world/toys';

const DT = 1 / 60;
const land = new World(1337);
const flat: World = Object.assign(new World(1), { height: () => 0, roadX: () => 0, roadSlope: () => 0, waterLevel: () => -Infinity });
const gas: DriveInput = { throttle: 1, steer: 0 };
const park: DriveInput = { throttle: 0, steer: 0, brake: true };

beforeAll(loadRapier);

describe('footballs', () => {
  it('lie about near the road, the same ones for everyone, never in a lake', () => {
    const all = new Map<string, { x: number; z: number }>();
    for (let z = 0; z < 6000; z += 100) for (const b of footballsNear(land, land.roadX(z), z, 120)) all.set(b.id, b);
    expect(all.size).toBeGreaterThan(20);
    for (const b of all.values()) expect(land.waterLevel(b.x, b.z)).toBe(-Infinity);
    expect(footballsNear(new World(1337), 0, 300, 200)).toEqual(footballsNear(land, 0, 300, 200));
  });

  it('drops, bounces, rolls and comes to rest on the ground', () => {
    const v = new Vehicle(flat);
    const ball = new Ball(v.physics, flat, { radius: 1.5, mass: 1.7, bounce: 0.6, drag: 0.03 }, [20, 8, 0]);
    const stop = v.physics.eachStep(dt => ball.step(dt));
    ball.state = [20, 8, 0, 6, 0, 0, 0, 0, 0];
    let low = 99;
    let bounced = 0;
    for (let i = 0; i < 60 * 40; i++) {
      v.update(DT, park);
      low = Math.min(low, ball.at[1]);
      if (i > 90) bounced = Math.max(bounced, ball.at[1]);
    }
    expect(low).toBeGreaterThan(1.4);
    expect(bounced).toBeGreaterThan(2.5);
    expect(ball.at[0]).toBeGreaterThan(30);
    expect(ball.still).toBeGreaterThan(0.5);
    stop();
  });

  it('is hit harder by a faster car, and goes where the car was heading', () => {
    const at = (speed: number) => kick({ at: [0, 0, 0], velocity: [0, 0, speed], nose: [0, 0, 1] }, { at: [0, 1, 3], velocity: [0, 0, 0] });
    expect(at(20)[2]).toBeGreaterThan(at(8)[2]);
    expect(at(20)[2]).toBeGreaterThan(8);
    expect(Math.abs(at(20)[0])).toBeLessThan(1e-9);
  });
});

/** An empty flat world with one alley in it, straight ahead of the jeep. */
function playground(alley: boolean) {
  const site = { kind: 'bowling', x: 0, z: 40, yaw: 0, level: 0, floor: 0, radius: 22, scale: 1 } as Structure;
  const w: World = Object.assign(new World(1), {
    height: () => 0, roadX: () => 0, roadSlope: () => 0, waterLevel: () => -Infinity, canGrow: () => false,
    sites: { structuresNear: () => (alley ? [site] : []) },
  });
  const v = new Vehicle(w);
  v.placeAt(0, 0, 0);
  if (alley) for (const s of blueprintSolids(STRUCTURES.bowling.parts, [0, 0, 40], 0)) v.physics.addSolid(s);
  const hits: number[] = [];
  const toys = new Toys(w, v.physics, v, new Group(), shading, false, { sparks() {} }, level => hits.push(level));
  const said: string[] = [];
  toys.say = t => said.push(t);
  const run = (seconds: number, input: DriveInput) => {
    for (let i = 0; i < seconds * 60; i++) (v.update(DT, input), toys.update(DT));
  };
  return { v, toys, said, hits, run };
}

describe('bowling', () => {
  it('ten pins stand until the ball comes, are counted, and are set up again', () => {
    const { v, toys, said, hits, run } = playground(true);
    run(1.5, park);
    expect(toys.state.alley).toMatchObject({ phase: 'ready', down: 0 });
    // Into the ball, then off the gas.
    while (v.z < 29) run(DT, gas);
    run(9.5, park);
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(/STRIKE|pins down/);
    expect(hits.length).toBeGreaterThan(0);
    v.placeAt(0, 5, 0);
    run(5, park);
    expect(toys.state.alley).toMatchObject({ phase: 'ready', down: 0 });
    toys.dispose();
  });
});

describe('friends’ jeeps', () => {
  const scene = (friend: Followed) => {
    const v = new Vehicle(flat);
    v.placeAt(0, 0, 0);
    const bodies = new FriendBodies(v.physics, v, MASS);
    const bumps: Bump[] = [];
    bodies.onBump = b => bumps.push(b);
    const friends = new Map([['AAAAAAA', friend]]);
    const run = (seconds: number, input: DriveInput, each?: () => void) => {
      for (let i = 0; i < seconds * 60; i++) (each?.(), bodies.follow(friends, DT), v.update(DT, input));
    };
    return { v, bodies, bumps, run };
  };
  const still = (z: number): Followed => ({ x: 0, y: 0.76, z, quaternion: [0, 0, 0, 1] });

  it('a jeep driven into one is stopped by it, and it is shoved', () => {
    const { v, bodies, bumps, run } = scene(still(18));
    let shoved = 0;
    run(4, gas, () => (shoved = Math.max(shoved, bodies.offset('AAAAAAA')?.[2] ?? 0)));
    expect(v.z).toBeLessThan(18);
    expect(bumps.length).toBeGreaterThan(0);
    expect(shoved).toBeGreaterThan(0.2);
    expect(v.upright).toBeGreaterThan(0.9);
  });

  it('one that drives into a parked jeep pushes it along', () => {
    const f = still(-14);
    const { v, bumps, run } = scene(f);
    run(2, park, () => (f.z += 14 * DT));
    expect(bumps.length).toBeGreaterThan(0);
    expect(v.z).toBeGreaterThan(3);
    expect(v.y).toBeLessThan(2.5);
  });

  it('is not solid while the two stand in one place, nor right after a jump', () => {
    const { v, run } = scene(still(0.5));
    run(1, park);
    expect(Math.hypot(v.x, v.z)).toBeLessThan(0.1);
    const other = scene(still(30));
    other.run(0.5, park);
    other.v.placeAt(0, 29.5, 0);
    other.run(1, park);
    expect(other.v.z).toBeCloseTo(29.5, 0);
  });
});
