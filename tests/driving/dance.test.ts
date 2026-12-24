import { beforeAll, describe, expect, it } from 'vitest';
import type { Moves } from '../../src/game/abilities/dance';
import { defaultBindings, readBindings } from '../../src/game/input/bindings';
import { toDrive } from '../../src/game/input/controls';
import { loadRapier } from '../../src/game/physics/rapier';
import { World } from '../../src/game/scene/terrain';
import { Vehicle } from '../../src/game/vehicle';

const flat: World = Object.assign(new World(1), { height: () => 0, roadX: () => 0, roadSlope: () => 0 });
const pad = { throttle: 0, steer: 0, pitch: 0, active: false, boost: false, drift: false, jump: false, horn: false, dance: false };

const standing = () => {
  const v = new Vehicle(flat);
  v.placeOnRoad(0);
  v.airControl = true;
  hold(v, 1);
  return v;
};
const hold = (v: Vehicle, seconds: number, dance: Moves = {}, throttle = 0, each?: () => void) => {
  for (let i = 0; i < seconds * 60; i++) {
    v.update(1 / 60, { throttle, steer: 0, dance });
    each?.();
  }
};

beforeAll(loadRapier);

describe('dancing', () => {
  it('leans the way that is held, stays there, and comes back', () => {
    const v = standing();
    const y = v.y;
    const lean = (m: Moves) => {
      hold(v, 1.5, m);
      const at = [v.pitch, v.roll];
      hold(v, 1.5);
      expect(Math.abs(v.pitch) + Math.abs(v.roll)).toBeLessThan(0.04);
      return at as [number, number];
    };
    const [forward, back, left, right] = [lean({ forward: true }), lean({ back: true }), lean({ left: true }), lean({ right: true })];
    // Pitch is positive with the nose up.
    expect(forward[0]).toBeLessThan(-0.2);
    expect(back[0]).toBeGreaterThan(0.2);
    expect(Math.abs(left[1])).toBeGreaterThan(0.2);
    expect(Math.sign(left[1])).toBe(-Math.sign(right[1]));
    expect(Math.abs(v.y - y)).toBeLessThan(0.04);
    expect(Math.hypot(v.x, v.z)).toBeLessThan(1.5);
  });

  it('stands tall with two opposite keys, and hops when they are tapped', () => {
    const v = standing();
    const y = v.y;
    hold(v, 2, { left: true, right: true });
    expect(v.y - y).toBeGreaterThan(0.35);
    expect(v.upright).toBeGreaterThan(0.99);
    hold(v, 2);
    let top = 0;
    let off = false;
    hold(v, 0.25, { left: true, right: true }, 0, () => ((top = Math.max(top, v.y - y)), (off ||= v.airborne)));
    hold(v, 0.6, {}, 0, () => ((top = Math.max(top, v.y - y)), (off ||= v.airborne)));
    expect(off).toBe(true);
    expect(top).toBeGreaterThan(0.5);
  });

  it('survives a wild dance, standing and driving, on its wheels', () => {
    for (const throttle of [0, 1]) {
      const v = standing();
      for (let i = 0; i < 80; i++) {
        const k = (i * 7) % 11;
        hold(v, 0.15, { forward: k % 2 === 0, back: k % 3 === 0, left: k % 5 === 0, right: k > 6 }, throttle);
        expect(v.upright).toBeGreaterThan(0.6);
        expect(v.y).toBeLessThan(4);
      }
      hold(v, 2);
      expect(v.upright).toBeGreaterThan(0.99);
      expect(v.flips).toBe(0);
    }
  });

  it('is on the arrows, also for keys saved when the arrows drove', () => {
    const old = { forward: ['KeyW', 'ArrowUp'], left: ['ArrowLeft'], right: ['KeyD', 'ArrowRight'] };
    const b = readBindings(JSON.stringify(old));
    expect(b.forward).toEqual(['KeyW']);
    expect(b.danceForward).toEqual(['ArrowUp']);
    expect(b.left).toEqual(['ArrowLeft']);
    expect(b.danceLeft).toEqual([]);
    expect(defaultBindings().danceRight).toEqual(['ArrowRight']);
    // Once dancing has its own keys, whatever was chosen stays.
    const own = { ...defaultBindings(), forward: ['ArrowUp'], danceForward: ['KeyT'] };
    expect(readBindings(JSON.stringify(own))).toEqual(own);
  });

  it('on a touch screen the stick leans while Dance is held, and does not drive', () => {
    const d = toDrive(new Set(), { ...pad, dance: true, active: true, roll: 0, pitch: 0.9, throttle: 0.9, steer: -1 });
    expect(d).toMatchObject({ throttle: 0, steer: 0, dance: { forward: true, back: false, left: false, right: true } });
  });
});
