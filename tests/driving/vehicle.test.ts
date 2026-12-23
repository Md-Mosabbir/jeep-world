import { beforeAll, describe, expect, it } from 'vitest';
import { loadRapier } from '../../src/game/physics/rapier';
import { rampSolid } from '../../src/game/scene/road';
import { World } from '../../src/game/scene/terrain';
import { Autopilot, SUSPENSION_REST, Vehicle, type DriveInput } from '../../src/game/vehicle';

const DT = 1 / 60;
const idle: DriveInput = { throttle: 0, steer: 0 };
const world = new World(1337);
/** Flat, empty ground for the tests about handling. */
const wrap = (a: number) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
let lastPitch = 0;
const flat: World = Object.assign(new World(1), { height: () => 0, roadX: () => 0, roadSlope: () => 0 });

const make = (w = flat) => {
  const v = new Vehicle(w);
  v.placeOnRoad(0);
  v.airControl = true;
  return v;
};
const run = (v: Vehicle, seconds: number, input: Partial<DriveInput> = {}, each?: () => void) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    v.update(DT, { ...idle, ...input });
    each?.();
  }
};
/** High in the air, a moment after leaving the ground. */
const up = (h = 60) => {
  const v = make();
  v.lift(h);
  run(v, 0.1);
  return v;
};

beforeAll(loadRapier);

describe('on the ground', () => {
  it('settles on its springs and stays put', () => {
    const v = make(world);
    const [x, z] = [v.x, v.z];
    run(v, 3);
    expect(v.contact.every(Boolean)).toBe(true);
    for (const s of v.suspension) expect(Math.abs(s - SUSPENSION_REST)).toBeLessThan(0.06);
    expect(v.upright).toBeGreaterThan(0.95);
    expect(Math.hypot(v.x - x, v.z - z)).toBeLessThan(0.5);
  });

  it('keeps the autopilot on the road with almost no air time', () => {
    const v = make(world);
    v.airControl = false;
    const p = new Autopilot(world);
    let air = 0;
    let worst = 0;
    for (let i = 0; i < 60 * 60; i++) {
      v.update(DT, p.input(v));
      if (v.airborne) air += DT;
      if (i > 120) worst = Math.max(worst, Math.abs(world.roadDistance(v.x, v.z)));
    }
    expect(v.odometer).toBeGreaterThan(400);
    expect(air).toBeLessThan(1);
    expect(worst).toBeLessThan(2.5);
    expect(v.flips).toBe(0);
  });

  it('jumps off a ramp and lands on its wheels', () => {
    const v = make();
    v.physics.addSolid(rampSolid(0, 0, 40, 0));
    let air = 0;
    let shortest = 9;
    run(v, 6, { throttle: 1, boost: true }, () => {
      air = Math.max(air, v.airTime);
      if (v.sinceLanding < 0.3) shortest = Math.min(shortest, ...v.suspension);
    });
    expect(air).toBeGreaterThan(0.4);
    expect(shortest).toBeLessThan(SUSPENSION_REST - 0.08);
    expect(v.upright).toBeGreaterThan(0.95);
  });

  it('turns itself back over from its roof and its side', () => {
    for (const roll of [Math.PI, Math.PI / 2, -Math.PI / 2]) {
      const v = make();
      v.lift(1, roll);
      run(v, 5);
      expect(v.upright).toBeGreaterThan(0.95);
      expect(v.airborne).toBe(false);
    }
  });

  it('jumps once per press', () => {
    const v = make();
    run(v, 1);
    run(v, 0.2, { jump: true });
    expect(v.airborne).toBe(true);
    run(v, 3, { jump: true });
    expect(v.airborne).toBe(false);
  });
});

describe('drift', () => {
  /** Up to speed, then 0.6 s of hard left. Returns the slide angle, the speed kept and how far the nose turned. */
  const corner = (drift: boolean) => {
    const v = make();
    run(v, 4, { throttle: 1 });
    const speed = v.speed;
    let last = v.heading;
    let turned = 0;
    let slide = 0;
    let [x, z] = [v.x, v.z];
    let path = 0;
    run(v, 0.6, { throttle: 1, steer: 1, drift }, () => {
      const travel = Math.atan2(v.x - x, v.z - z);
      path = Math.hypot(v.x - x, v.z - z) * 60;
      turned += wrap(v.heading - last);
      last = v.heading;
      slide = Math.max(slide, Math.abs(wrap(v.heading - travel)));
      [x, z] = [v.x, v.z];
    });
    return { v, slide, turned, kept: path / speed };
  };

  it('slides sideways, turns the nose further and keeps most of the speed', () => {
    const grip = corner(false);
    const drift = corner(true);
    expect(drift.slide).toBeGreaterThan(0.4);
    expect(grip.slide).toBeLessThan(0.25);
    expect(Math.abs(drift.turned)).toBeGreaterThan(Math.abs(grip.turned) * 1.1);
    expect(drift.kept).toBeGreaterThan(0.75);
  });

  it('grips again after letting go, without rolling over', () => {
    const { v } = corner(true);
    run(v, 1.5, { throttle: 1 });
    expect(v.lateral).toBeLessThan(2);
    expect(v.upright).toBeGreaterThan(0.95);
    expect(v.airborne).toBe(false);
  });
});

describe('in the air', () => {
  it('rolls left and right alike, and carries on after letting go', () => {
    const roll = (dir: number) => {
      const v = up();
      run(v, 0.2, { roll: dir });
      return v;
    };
    const [left, right] = [roll(1), roll(-1)];
    expect(left.roll).toBeCloseTo(-right.roll, 1);
    expect(Math.abs(left.roll)).toBeGreaterThan(0.2);
    const spin = left.spin;
    run(left, 0.3);
    expect(left.spin).toBeGreaterThan(spin * 0.5);
  });

  it('turns all the way over on every axis, with no limit', () => {
    for (const input of [{ roll: 1 }, { roll: -1 }, { throttle: 1 }, { throttle: -1 }, { steer: 1 }, { drift: true, steer: 1 }, { combo: true, boost: true, steer: -1 }]) {
      const v = up(100);
      run(v, 2.5, input);
      expect(v.airborne).toBe(true);
      expect(v.barrelRolls).toBeGreaterThanOrEqual(1);
    }
  });

  it('S lifts the nose, W drops it, left turns it left', () => {
    const [s, w, a] = [up(), up(), up()];
    run(s, 0.3, { throttle: -1 });
    run(w, 0.3, { throttle: 1 });
    run(a, 0.3, { steer: 1 });
    expect(s.pitch).toBeGreaterThan(0.3);
    expect(w.pitch).toBeLessThan(-0.3);
    expect(a.heading).toBeGreaterThan(0.2);
  });

  it('flies on boost for much longer than the old 1.6 s limit', () => {
    const v = up(5);
    const from = v.y;
    let boosted = 0;
    // Hold the nose up at about 50 degrees, as a player would.
    for (let i = 0; i < 4 * 60; i++) {
      const rate = v.pitch - (i ? lastPitch : v.pitch);
      lastPitch = v.pitch;
      v.update(DT, { ...idle, boost: true, throttle: -((0.9 - v.pitch) * 2 - rate * 40) });
      if (v.boosting) boosted += DT;
    }
    expect(boosted).toBeGreaterThan(3.5);
    expect(v.y).toBeGreaterThan(from + 10);
  });

  it('a jump nobody steers lands on its wheels', () => {
    const v = make();
    v.lift(8, 0.6);
    run(v, 4);
    expect(v.upright).toBeGreaterThan(0.95);
    expect(v.flips).toBe(0);
  });
});

it('drives a long way with a steady number of ground tiles', () => {
  const v = make(world);
  const pilot = new Autopilot(world);
  for (let i = 0; i < 40 * 60; i++) v.update(DT, pilot.input(v));
  expect(v.odometer).toBeGreaterThan(300);
  expect(v.physics.tileCount).toBeLessThanOrEqual(9);
  expect(v.y).toBeGreaterThan(world.height(v.x, v.z) - 0.5);
});
