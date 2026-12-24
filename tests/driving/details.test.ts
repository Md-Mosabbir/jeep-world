import { describe, expect, it } from 'vitest';
import { BLINK, JeepDetails, SIGN, Signaller, type JeepNow } from '../../src/game/vehicle/details';
import { toDrive } from '../../src/game/input/controls';
import { restingPad } from '../../src/game/input/touchpad';
import { COAT, jeepBody } from '../../src/game/scene/jeepbody';

const DT = 1 / 60;
const now = (o: Partial<JeepNow> = {}): JeepNow => ({ x: 0, z: 0, heading: 0, signs: 0, dark: 0, rain: 0, ...o });
const run = (d: JeepDetails, seconds: number, o: Partial<JeepNow> = {}) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) d.step(DT, now(o));
};
const driver = { steer: 0, horn: false, braking: false, boosting: false, upright: true, falling: false };
const signs = (s: Signaller, seconds: number, o: Partial<typeof driver>) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) s.step(DT, { ...driver, ...o });
  return s.signs;
};

describe('what the driver does, as signs', () => {
  it('indicates in a turn, but not for a small correction', () => {
    const s = new Signaller();
    expect(signs(s, 0.05, { steer: 1 })).toBe(0);
    expect(signs(s, 0.2, { steer: 1 })).toBe(SIGN.left);
    expect(signs(s, 0.2, { steer: 0.1 })).toBe(0);
    expect(signs(s, 0.2, { steer: -1 })).toBe(SIGN.right);
  });

  it('puts the hazard lights on when it lies on its roof, not while it falls', () => {
    const s = new Signaller();
    expect(signs(s, 1, { upright: false, falling: true })).toBe(0);
    expect(signs(s, 1, { upright: false })).toBe(SIGN.left | SIGN.right);
  });

  it('sounds the horn for as long as it is held, and a tap long enough to hear', () => {
    const s = new Signaller();
    expect(signs(s, DT, { horn: true })).toBe(SIGN.horn);
    expect(signs(s, 0.1, {})).toBe(SIGN.horn);
    expect(signs(s, 0.2, {})).toBe(0);
    expect(signs(s, 2, { horn: true })).toBe(SIGN.horn);
    expect(signs(s, DT, {})).toBe(0);
  });

  it('has a key and a touch button', () => {
    expect(toDrive(new Set(['horn']), restingPad()).horn).toBe(true);
    expect(toDrive(new Set(), { ...restingPad(), horn: true }).horn).toBe(true);
    expect(toDrive(new Set(), restingPad()).horn).toBe(false);
  });
});

describe('the jeep\'s own details', () => {
  it('blinks on one side, and finishes its last blink', () => {
    const d = new JeepDetails();
    run(d, BLINK * 0.5, { signs: SIGN.left });
    expect(d.left).toBeGreaterThan(0.9);
    expect(d.right).toBe(0);
    run(d, BLINK * 0.4);
    expect(d.left).toBeGreaterThan(0.9);
    run(d, BLINK);
    expect(d.left).toBeLessThan(0.05);
    const { clicks } = d;
    run(d, 3);
    expect(d.clicks).toBe(clicks);
  });

  it('ticks in time while it blinks, and swaps sides at once', () => {
    const d = new JeepDetails();
    run(d, BLINK * 6.5, { signs: SIGN.right });
    expect(d.clicks).toBe(7);
    run(d, 0.1, { signs: SIGN.left });
    expect(d.left).toBeGreaterThan(0.8);
    expect(d.right).toBeLessThan(0.2);
  });

  it('lights the reversing lamps when it backs up and the headlamps in the dark', () => {
    const d = new JeepDetails();
    for (let i = 0; i < 60; i++) d.step(DT, now({ z: -i * 0.05, dark: 1 }));
    expect(d.reverse).toBeGreaterThan(0.9);
    expect(d.head).toBeGreaterThan(0.8);
    run(d, 2, { z: -3 });
    expect(d.reverse).toBeLessThan(0.05);
    expect(d.head).toBeLessThan(0.05);
  });

  it('wipes in the rain and rests at the end of a stroke', () => {
    const d = new JeepDetails();
    let most = 0;
    for (let i = 0; i < 120; i++) {
      d.step(DT, now({ rain: 1 }));
      most = Math.max(most, d.wiper);
    }
    expect(most).toBeGreaterThan(0.95);
    run(d, 3);
    expect(d.wiper).toBe(0);
  });

  it('bends the aerial back when it pulls away, and lets it settle', () => {
    const d = new JeepDetails();
    let [z, v, least] = [0, 0, 0];
    for (let i = 0; i < 60; i++) {
      v += 12 * DT;
      z += v * DT;
      d.step(DT, now({ z }));
      least = Math.min(least, d.whip.along);
    }
    expect(least).toBeLessThan(-0.05);
    run(d, 5, { z });
    expect(Math.abs(d.whip.along)).toBeLessThan(0.01);
    // Being put somewhere else is not a push.
    d.step(DT, now({ z: z + 5000 }));
    run(d, 0.2, { z: z + 5000 });
    expect(Math.abs(d.whip.along)).toBeLessThan(0.01);
  });

  it('has the left lamps on the left', () => {
    // The nose is +x and up is +y, so left is -z.
    const g = jeepBody(null);
    const [p, coat] = [g.getAttribute('position'), g.getAttribute('coat')];
    let found = 0;
    for (let i = 0; i < p.count; i++) {
      if (coat.getX(i) === COAT.blinkLeft) expect(p.getZ(i)).toBeLessThan(0);
      else if (coat.getX(i) === COAT.blinkRight) expect(p.getZ(i)).toBeGreaterThan(0);
      else continue;
      found++;
    }
    expect(found).toBeGreaterThan(100);
  });
});
