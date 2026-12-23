import { describe, expect, it } from 'vitest';
import { AIR, TurnCounter, airSpin } from '../../src/game/abilities/air-control';
import { BoostMeter } from '../../src/game/abilities/boost';
import { Drift } from '../../src/game/abilities/drift';
import { defaultBindings, keyName, readBindings, rebind } from '../../src/game/input/bindings';
import type { V3 } from '../../src/game/physics/math';

const DT = 1 / 120;

describe('boost meter', () => {
  const refill = (air: boolean, spin: boolean) => {
    const m = new BoostMeter();
    m.level = 0.1;
    for (let i = 0; i < 120; i++) m.step(DT, false, air, spin);
    return m.level;
  };

  it('refills over time, faster in the air and faster still while spinning', () => {
    expect(refill(false, false)).toBeGreaterThan(0.1);
    expect(refill(true, false)).toBeGreaterThan(refill(false, false));
    expect(refill(true, true)).toBeGreaterThan(refill(true, false));
  });

  it('empties in about three seconds, then comes back', () => {
    const m = new BoostMeter();
    let on = 0;
    while (m.step(DT, true, false, false)) on += DT;
    expect(on).toBeGreaterThan(2.7);
    expect(on).toBeLessThan(3.3);
    for (let i = 0; i < 240; i++) m.step(DT, false, false, false);
    expect(m.step(DT, true, false, false)).toBe(true);
  });
});

describe('drift', () => {
  it('lets go of the road fast and grips again slowly', () => {
    const d = new Drift();
    for (let i = 0; i < 25; i++) d.step(DT, true);
    expect(d.amount).toBe(1);
    expect(d.grip).toBeCloseTo(0.1);
    for (let i = 0; i < 25; i++) d.step(DT, false);
    expect(d.amount).toBeGreaterThan(0.5);
  });
});

describe('air control', () => {
  it('winds up, keeps spinning after letting go, and never passes the top spin', () => {
    let w: V3 = [0, 0, 0];
    w = airSpin(w, { pitch: 0, yaw: 0, roll: 1 }, DT);
    expect(w[2]).toBeLessThan(0.5);
    for (let i = 0; i < 120; i++) w = airSpin(w, { pitch: 1, yaw: 0, roll: 1 }, DT);
    expect(Math.hypot(...w)).toBeLessThanOrEqual(AIR.top + 1e-6);
    const before = w[2];
    for (let i = 0; i < 24; i++) w = airSpin(w, { pitch: 0, yaw: 0, roll: 0 }, DT);
    expect(w[2]).toBeGreaterThan(before * 0.6);
  });

  it('counts full turns either way', () => {
    for (const dir of [1, -1]) {
      const t = new TurnCounter();
      let n = 0;
      for (let i = 0; i < 480; i++) n += t.step([0, 0, dir * Math.PI], DT);
      expect(n).toBe(2);
    }
  });
});

describe('key bindings', () => {
  it('moves a key from one action to another, and leaves the menu key alone', () => {
    const b = rebind(defaultBindings(), 'jump', 'Space');
    expect(b.jump).toEqual(['Space']);
    expect(b.drift).toEqual([]);
    expect(rebind(b, 'jump', 'Escape')).toEqual(b);
  });

  it('keeps the defaults when what was saved is broken', () => {
    expect(readBindings('{nope')).toEqual(defaultBindings());
    expect(readBindings('{"jump":["KeyJ"],"boost":7}')).toEqual({ ...defaultBindings(), jump: ['KeyJ'] });
    expect(keyName('KeyW')).toBe('W');
    expect(keyName('ShiftLeft')).toBe('Left Shift');
  });
});
