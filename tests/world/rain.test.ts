import { Group } from 'three/webgpu';
import { vec2, vec3 } from 'three/tsl';
import { describe, expect, it } from 'vitest';
import { World } from '../../src/game/scene/terrain';
import { WeatherClock } from '../../src/game/scene/weather';
import { RainLines } from '../../src/game/scene/weatherfx';

const world = new World(1337);
const make = () => {
  const rain = new RainLines(world, new Group(), vec3(1), vec2(1, 0) as never);
  const clock = new WeatherClock();
  clock.set('rain', true);
  return { rain, state: clock.advance(0) };
};
const drops = (r: RainLines) => (r as unknown as { drops: { array: Float32Array } }).drops.array;

describe('the rain', () => {
  it('goes on falling when its job gets no turn', () => {
    const { rain, state } = make();
    rain.apply(state, 1 / 60);
    expect(rain.active).toBe(true);
    // Not shown until the drops are round the jeep.
    expect(rain.mesh.visible).toBe(false);
    rain.place(0, 0);
    let before = rain.localTime.value;
    for (let i = 0; i < 10; i++) {
      rain.apply(state, 1 / 60);
      expect(rain.mesh.visible).toBe(true);
      expect(rain.localTime.value).toBeGreaterThan(before);
      before = rain.localTime.value;
    }
  });

  it('stays round the jeep and on the ground, for a few look-ups a run', () => {
    const { rain } = make();
    for (let z = 0; z < 60; z++) {
      rain.place(world.roadX(z), z);
      if (z) expect(rain.lookups).toBeLessThan(200);
    }
    const a = drops(rain);
    for (let i = 0; i < a.length; i += 4 * 97) {
      const [x, y, z] = [a[i]!, a[i + 1]!, a[i + 2]!];
      expect(Math.abs(x - world.roadX(59))).toBeLessThan(28);
      expect(Math.abs(z - 59)).toBeLessThan(28);
      expect(Math.abs(y - Math.max(world.height(x, z), world.waterLevel(x, z)))).toBeLessThan(5);
    }
  });
});
