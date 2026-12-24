import { beforeAll, describe, expect, it } from 'vitest';
import { TornadoGrip, type GripEvent } from '../../src/game/effects/tornado-grip';
import { loadRapier } from '../../src/game/physics/rapier';
import { Vehicle, type DriveInput } from '../../src/game/vehicle';
import { World } from '../../src/game/scene/terrain';
import { DOOM, LIFE, PULL, WARNING, momentOf, tornadoesNear, strengthAt, trackOf, windAt, type Moment } from '../../src/game/world/tornado';

const world = new World(1337);
const idle: DriveInput = { throttle: 0, steer: 0 };
const still = (x: number, z: number, strength = 1): Moment => ({ x, z, vx: 0, vz: 0, leanX: 0, leanZ: 0, strength });
const ground = { up: 0, airborne: false, boosting: false };

beforeAll(loadRapier);

describe('the path of the tornado', () => {
  it('is the same for everyone and moves smoothly', () => {
    const track = trackOf(1337, 0, 5, true)!;
    expect(trackOf(1337, 0, 5, true)).toEqual(track);
    let last = momentOf(track, world, track.start);
    for (let t = 0.1; t < LIFE; t += 0.1) {
      const m = momentOf(track, world, track.start + t);
      expect(Math.hypot(m.x - last.x, m.z - last.z)).toBeLessThan(3.2);
      expect(Math.abs(m.x - world.roadX(m.z))).toBeLessThan(48);
      last = m;
    }
  });

  it('warns before it is grown, and goes quietly', () => {
    const track = trackOf(1, 0, 0, true)!;
    expect(strengthAt(track, track.start - 1)).toBe(0);
    expect(strengthAt(track, track.start + WARNING / 2)).toBeCloseTo(0.5);
    expect(strengthAt(track, track.start + WARNING + 1)).toBe(1);
    expect(strengthAt(track, track.start + LIFE)).toBe(0);
    expect(windAt(still(0, 0, 0.5), 5, 0, ground).near).toBe(0);
  });

  /** Shares of the time with one within so many metres, and how many are in sight on average. */
  const about = (off: number, near: number, race = false) => {
    let close = 0, all = 0, n = 0;
    for (let k = 0; k < 40; k++)
      for (let t = 0; t < 450; t += 9) {
        const z = k * 2500;
        const seen = tornadoesNear(1337, world, k * 9100 + t, world.roadX(z) + off, z, race);
        all += seen.length;
        if ((seen[0]?.distance ?? Infinity) < near) close++;
        n++;
      }
    return { close: close / n, sight: all / n };
  };

  it.each([0, 300, 600, 1500, 4000])('has some in sight %i m from the road, but leaves you in peace most of the time', off => {
    const { close, sight } = about(off, PULL);
    expect(sight).toBeGreaterThan(1.3);
    expect(close).toBeGreaterThan(0.01);
    expect(close).toBeLessThan(0.2);
  });

  it('comes much more often to a race', () => {
    expect(about(0, 260, true).close).toBeGreaterThan(about(0, 260).close * 1.6);
  });

  it('gives the nearest first', () => {
    const seen = tornadoesNear(1337, world, 5000, world.roadX(450), 450, true).map(s => s.distance);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
  });
});

describe('its wind', () => {
  it('pulls in and round, harder in the sky, and boost holds against it', () => {
    const at = DOOM + 12;
    const w = windAt(still(0, 0), at, 0, ground);
    expect(w.ax).toBeLessThan(0);
    expect(w.az).toBeLessThan(0);
    expect(windAt(still(0, 0), at, 0, { ...ground, airborne: true }).ax).toBeLessThan(w.ax * 1.4);
    expect(windAt(still(0, 0), at, 0, { ...ground, boosting: true }).ax).toBeGreaterThan(w.ax * 0.5);
    expect(windAt(still(0, 0), PULL + 1, 0, ground).near).toBe(0);
  });

  const meet = (input: Partial<DriveInput>, off: number, seconds = 20, z = 300) => {
    const v = new Vehicle(world);
    v.placeOnRoad(z);
    const heard: GripEvent[] = [];
    const grip = new TornadoGrip(v.physics, v, world, e => heard.push(e), () => 0.5);
    for (let i = 0; i < 40; i++) v.update(1 / 60, idle);
    const from = [v.x, v.z];
    const m = still(v.x - v.forwardX * off, v.z - v.forwardZ * off);
    let top = 0;
    let quickest = 0;
    let down: [number, number] | null = null;
    for (let i = 0; i < seconds * 60; i++) {
      grip.follow(m);
      v.update(1 / 60, { ...idle, ...input });
      top = Math.max(top, v.y - world.height(v.x, v.z));
      quickest = Math.max(quickest, Math.hypot(...v.motion));
      if (!down && !grip.flung && heard.includes('thrown')) down = [v.x, v.z];
    }
    return { v, heard, top, quickest, down, far: Math.hypot(v.x - from[0]!, v.z - from[1]!) };
  };

  it.each([300, 1500, 2600])('takes a jeep up over its top and throws it hundreds of metres, onto the road (%i m)', z => {
    const { v, heard, top, quickest, down, far } = meet({}, 10, 20, z);
    expect(heard).toEqual(['taken', 'thrown']);
    expect(top).toBeGreaterThan(50);
    expect(far).toBeGreaterThan(200);
    expect(quickest).toBeLessThan(95);
    // Where it comes down; with nobody at the wheel it then rolls on.
    expect(Math.abs(down![0] - world.roadX(down![1]))).toBeLessThan(30);
    expect(Math.hypot(v.x - down![0], v.z - down![1])).toBeLessThan(140);
    expect(v.y - world.height(v.x, v.z)).toBeLessThan(3);
  });

  it('takes one that stands on its brakes or boosts away, once it is over the line', () => {
    expect(meet({ brake: true }, DOOM - 6, 10).heard).toContain('taken');
    expect(meet({ throttle: 1, boost: true }, DOOM - 6, 10).heard).toContain('taken');
  });

  it('lets a boosting jeep drive away from further off', () => {
    const { heard, far } = meet({ throttle: 1, boost: true }, DOOM + 14, 5);
    expect(heard).toEqual([]);
    expect(far).toBeGreaterThan(60);
  });
});
