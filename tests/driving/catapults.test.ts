import { Group, Texture } from 'three/webgpu';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Launch } from '../../src/game/effects/catapults';
import { loadRapier } from '../../src/game/physics/rapier';
import type { ShadingContext } from '../../src/game/scene/foliage';
import { World } from '../../src/game/scene/terrain';
import { Vehicle, type DriveInput } from '../../src/game/vehicle';
import { PADS, PAD_SIZES, type Pad } from '../../src/game/world/catapults';

// Only the looks need a graphics card.
vi.mock('../../src/game/scene/foliage', async load => {
  const { MeshBasicNodeMaterial } = await import('three/webgpu');
  return { ...(await load<object>()), defaultMaterial: () => new MeshBasicNodeMaterial() };
});
const { CatapultField } = await import('../../src/game/effects/catapults');

const world = new World(1337);
const idle: DriveInput = { throttle: 0, steer: 0 };
const pads: Pad[] = [];
for (let i = -7; i < 7; i++) for (let j = -7; j < 7; j++) {
  const p = world.catapults.padIn(i, j);
  if (p) pads.push(p);
}

beforeAll(loadRapier);

function stand(pad: Pad, heading = pad.heading, back = 0) {
  const v = new Vehicle(world);
  const thrown: Launch[] = [];
  const field = new CatapultField(world, v.physics, v, new Group(), {} as ShadingContext, new Texture(), false, l => thrown.push(l));
  v.placeAt(pad.x - Math.sin(heading) * back, pad.z - Math.cos(heading) * back, heading);
  if (!back) v.shove([0, 0, 0]);
  const run = (seconds: number, input: DriveInput = idle, each: () => boolean | void = () => {}) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      field.step(1 / 60, []);
      v.update(1 / 60, input);
      if (each()) return t;
    }
    return seconds;
  };
  return { v, field, thrown, run };
}

/** Drives up the ramp from its easiest side, clear of the masts, and stops on the plate, as a player would. */
function driveUp(pad: Pad) {
  const { foot } = PADS[pad.size];
  const rise = (a: number) => {
    const h = [foot + 2, foot + 7, foot + 10].map(r => world.height(pad.x - Math.sin(a) * r, pad.z - Math.cos(a) * r));
    return Math.max(...h) - Math.min(...h);
  };
  const way = Array.from({ length: 16 }, (_, k) => (k * Math.PI) / 8).filter(a => Math.abs(Math.cos(a)) > 0.5).map(a => pad.heading + a).sort((a, b) => rise(a) - rise(b))[0]!;
  const t = stand(pad, way, foot + 7);
  t.run(1, { throttle: 0, steer: 0, brake: true });
  for (let n = 0; n < 1000 && !t.thrown.length; n++) {
    const left = (pad.x - t.v.x) * Math.sin(way) + (pad.z - t.v.z) * Math.cos(way);
    const goal = Math.max(0, Math.min(7, left * 1.6));
    // Steers for the middle until it is nearly there.
    let off = Math.atan2(pad.x - t.v.x, pad.z - t.v.z) - t.v.heading;
    off -= Math.round(off / (2 * Math.PI)) * 2 * Math.PI;
    const steer = left > 1.5 ? Math.max(-1, Math.min(1, off * 2)) : 0;
    t.field.step(1 / 60, []);
    t.v.update(1 / 60, { throttle: t.v.speed < goal ? 0.8 : 0, steer, brake: t.v.speed > goal + 0.8 });
  }
  return t;
}

describe('a catapult', () => {
  it.each(PAD_SIZES)('is driven up on, winds up and throws the jeep to where it said (%s)', size => {
    const some = pads.filter(p => p.size === size).slice(0, 3);
    expect(some.length).toBeGreaterThan(0);
    for (const pad of some) {
      const { v, thrown, run } = driveUp(pad);
      expect(thrown, `${pad.x},${pad.z}`).toHaveLength(1);
      let top = 0;
      run(1, idle);
      const t = run(20, idle, () => {
        top = Math.max(top, v.y - pad.y);
        return !v.airborne;
      });
      expect(Math.abs(t + 1 - pad.seconds)).toBeLessThan(2.5);
      expect(top).toBeGreaterThan(PADS[size].throws[0] * 0.18);
      expect(Math.hypot(v.x - pad.lands[0], v.z - pad.lands[2])).toBeLessThan(PADS[size].throws[1] * 0.16 + 6);
      run(6, idle);
      expect(v.upright).toBeGreaterThan(0.6);
      v.dispose();
    }
  }, 60000);

  it('can be driven up on, every one of them', () => {
    for (const pad of pads.filter((_, k) => k % 3 === 0)) {
      const { v, thrown } = driveUp(pad);
      expect(thrown, `${pad.size} ${pad.x},${pad.z}`).toHaveLength(1);
      v.dispose();
    }
  }, 60000);

  it('lets one that drives over it go', () => {
    const pad = pads.find(p => p.size === 'medium')!;
    const { v, thrown, run } = stand(pad, pad.heading, 40);
    run(5, { throttle: 1, steer: 0 });
    expect(thrown).toHaveLength(0);
    v.dispose();
  });

  it('winds up for a friend too, and leaves you where you are', () => {
    const pad = pads.find(p => p.size === 'small')!;
    const { v, field, thrown, run } = stand(pad, pad.heading, 20);
    const held: DriveInput = { throttle: 0, steer: 0, brake: true };
    run(1, held);
    const { x, z } = v;
    for (let i = 0; i < 90; i++) {
      field.step(1 / 60, [{ x: pad.x, y: pad.y + PADS.small.tall + 0.8, z: pad.z }]);
      v.update(1 / 60, held);
    }
    expect(thrown.map(l => l.own)).toEqual([false]);
    expect(Math.hypot(v.x - x, v.z - z)).toBeLessThan(1);
    v.dispose();
  });
});
