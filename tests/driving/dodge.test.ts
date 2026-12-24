import { beforeAll, describe, expect, it } from 'vitest';
import { DODGE } from '../../src/game/abilities/dodge';
import { loadRapier } from '../../src/game/physics/rapier';
import { World } from '../../src/game/scene/terrain';
import { Vehicle, type DriveInput } from '../../src/game/vehicle';

const idle: DriveInput = { throttle: 0, steer: 0 };
const flat: World = Object.assign(new World(1), { height: () => 0, roadX: () => 0, roadSlope: () => 0 });

/** A jeep driving at `speed`, jumping, then pressing jump again with the sticks at `sticks`. */
function flip(sticks: Partial<DriveInput>, speed = 15, after: Partial<DriveInput> = sticks, wait = 0.2) {
  const v = new Vehicle(flat);
  v.placeOnRoad(0);
  v.airControl = true;
  const run = (s: number, i: Partial<DriveInput>, each?: () => void) => {
    for (let k = 0; k < Math.round(s * 60); k++) {
      v.update(1 / 60, { ...idle, ...i });
      each?.();
    }
  };
  run(0.3, {});
  for (let k = 0; k < 600 && v.speed < speed; k++) run(1 / 60, { throttle: 1 });
  run(0.05, { ...sticks, jump: true });
  run(wait, sticks);
  const before = [...v.motion];
  run(1 / 60, { ...sticks, jump: true });
  const kicked = [...v.motion];
  let low = 1;
  let high = 0;
  let air = 0;
  run(0.6, after, () => {
    low = Math.min(low, v.upright);
    high = Math.max(high, v.y);
  });
  const mid = { upright: v.upright, pitch: v.pitch };
  for (let k = 0; k < 180 && v.airborne; k++, air++) run(1 / 60, {});
  run(0.8, {});
  return { v, before, kicked, low, high, mid, run };
}

beforeAll(loadRapier);

describe('the second jump', () => {
  it('flips forward for speed, right round and back onto the wheels', () => {
    const f = flip({ throttle: 1 });
    expect(f.kicked[2]! - f.before[2]!).toBeGreaterThan(7);
    expect(f.low).toBeLessThan(-0.8);
    expect(f.v.upright).toBeGreaterThan(0.95);
    expect(f.v.airborne).toBe(false);
    expect(Math.cos(f.v.heading)).toBeGreaterThan(0.9);
  });

  it('flips to each side, back and slantwise', () => {
    const left = flip({ steer: 1 });
    expect(left.kicked[0]! - left.before[0]!).toBeGreaterThan(7);
    expect(left.low).toBeLessThan(-0.8);
    expect(left.v.upright).toBeGreaterThan(0.95);
    expect(flip({ steer: -1 }).kicked[0]).toBeLessThan(-7);
    const back = flip({ throttle: -1 }, 0);
    expect(back.kicked[2]! - back.before[2]!).toBeLessThan(-7);
    expect(back.low).toBeLessThan(-0.8);
    const slant = flip({ throttle: 1, steer: 1 });
    expect(slant.kicked[0]! - slant.before[0]!).toBeGreaterThan(4);
    expect(slant.kicked[2]! - slant.before[2]!).toBeGreaterThan(3.5);
  });

  it('is cancelled by pulling the other way, keeping the speed', () => {
    const f = flip({ throttle: 1 }, 15, { throttle: -1 });
    expect(f.low).toBeGreaterThan(0.3);
    expect(f.kicked[2]! - f.before[2]!).toBeGreaterThan(7);
  });

  it('is a plain hop with nothing held', () => {
    const f = flip({});
    expect(f.kicked[1]! - f.before[1]!).toBeGreaterThan(DODGE.hop - 0.6);
    expect(f.low).toBeGreaterThan(0.95);
    expect(f.high).toBeGreaterThan(2.4);
  });

  it('works once a jump, soon after it, and again after landing', () => {
    const f = flip({ throttle: 1 });
    expect(f.v.dodge.count).toBe(1);
    f.run(0.05, { jump: true });
    f.run(0.1, {});
    f.run(0.05, { jump: true });
    f.run(0.05, {});
    f.run(0.05, { jump: true });
    expect(f.v.dodge.count).toBe(2);
    f.run(3, {});
    f.v.lift(80);
    f.run(0.1, {});
    f.v.dodge.jumped();
    f.run(1.6, {});
    f.run(0.05, { jump: true });
    expect(f.v.dodge.count).toBe(2);
  });
});
