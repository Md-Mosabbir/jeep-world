import { describe, expect, it } from 'vitest';
import { GATE, MAX_POINTS, clearSpot, distance, gridSpot, inGate, isClear, planCourse, rank, type Point } from '../../src/game/race/course';
import { raceTime } from '../../src/game/race/race-time';
import { BOOST, BoostMeter } from '../../src/game/abilities/boost';
import { World } from '../../src/game/scene/terrain';
import { hash2 } from '../../src/game/scene/hash';

const world = new World(1337);
const seeded = (seed: number) => {
  let n = 0;
  return () => hash2(n++, 0, seed);
};
const road = (z: number): Point => [world.roadX(z), z];

describe('race courses', () => {
  it('puts random checkpoints on clear ground between start and finish, in order', () => {
    const seen = new Set<string>();
    for (let k = 0; k < 6; k++) {
      const course = planCourse(world, road(100), road(2100), seeded(k));
      expect(course.length).toBeGreaterThan(5);
      expect(course.length).toBeLessThanOrEqual(MAX_POINTS);
      seen.add(JSON.stringify(course[2]));
      for (let i = 1; i < course.length; i++) {
        expect(isClear(world, ...course[i]!) || course[i]![0] === world.roadX(course[i]![1])).toBe(true);
        expect(distance(course[i - 1]!, course[i]!)).toBeGreaterThan(GATE.radius * 2);
      }
    }
    expect(seen.size).toBe(6);
  });

  it('always has one checkpoint, so a short race can’t be flown either', () => {
    expect(planCourse(world, road(0), road(150), seeded(1))).toHaveLength(3);
  });

  it('counts a gate only near the ground', () => {
    const p = clearSpot(world, road(500));
    const y = world.height(...p);
    expect(inGate(world, p, p[0], y + 1, p[1])).toBe(true);
    expect(inGate(world, p, p[0], y + 20, p[1])).toBe(false);
    expect(inGate(world, p, p[0] + GATE.radius + 1, y + 1, p[1])).toBe(false);
  });

  it('gives each runner their own place on the grid', () => {
    const course = planCourse(world, road(100), road(900), seeded(3));
    const spots = Array.from({ length: 8 }, (_, i) => gridSpot(world, course, i, 8).at);
    for (const s of spots) expect(distance(s, course[0]!)).toBeLessThan(16);
    expect(new Set(spots.map(String)).size).toBeGreaterThan(4);
  });

  it('ranks finishers by time, then the others by gates and distance', () => {
    const r = (code: string, passed: number, ms: number | null, left: number) => ({ code, passed, ms, left });
    const order = rank([r('a', 2, null, 10), r('b', 5, 9000, 0), r('c', 3, null, 90), r('d', 3, null, 20), r('e', 5, 8000, 0)]);
    expect(order.map(o => o.code).join('')).toBe('ebdca');
    expect(raceTime(83456)).toBe('1:23.4');
  });

  it('burns air boost faster in a race, and stays free on the ground', () => {
    const empty = (burn: number) => {
      const m = new BoostMeter();
      m.burn = burn;
      let t = 0;
      while (m.step(1 / 120, true, true, false) && t < 20) t += 1 / 120;
      return t;
    };
    expect(empty(2.2)).toBeLessThan(empty(1) / 2);
    const m = new BoostMeter();
    m.burn = 2.2;
    for (let i = 0; i < 2000; i++) expect(m.step(1 / 120, true, false, false)).toBe(true);
    expect(BOOST.use * 2.2).toBeGreaterThan(BOOST.refillAir);
  });
});
