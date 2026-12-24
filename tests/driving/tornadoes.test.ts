import { Group, Texture } from 'three/webgpu';
import { float, vec3 } from 'three/tsl';
import { describe, expect, it } from 'vitest';
import { Tornado } from '../../src/game/effects/tornado';
import type { V3 } from '../../src/game/physics/math';
import type { ShadingContext } from '../../src/game/scene/foliage';
import { World } from '../../src/game/scene/terrain';

const world = new World(1337);

function set(few = false) {
  const jeep = { x: 0, y: 0, z: 0, airborne: false, boosting: false, forwardX: 0, forwardZ: 1, travelHeading: 0, motion: [0, 0, 0] as V3, shove() {} };
  const t = new Tornado(world, { eachStep: () => () => {} }, jeep, new Group(), {} as ShadingContext, new Texture(), vec3(0) as never, float(0) as never, few ? 0.5 : 1, () => {});
  let now = 40000;
  t.clock = () => now;
  const go = (seconds: number, speed: number, each: () => void = () => {}) => {
    for (let s = 0; s < seconds; s += 0.25) {
      now += 0.25;
      jeep.z += speed * 0.25;
      jeep.x = world.roadX(jeep.z) + 300;
      jeep.y = world.height(jeep.x, jeep.z);
      t.step(0.25, true);
      each();
    }
  };
  return { t, jeep, go };
}
const shown = (t: Tornado) => t.meshes.filter(m => m.visible).length;

describe('several tornadoes at once', () => {
  it.each([[false, 3], [true, 2]])('shows a few, each growing and fading (weak phone: %s)', (few, most) => {
    const { t, go } = set(few);
    let several = 0;
    let steps = 0;
    let last = new Map<number, number>();
    go(900, 20, () => {
      const columns = (t as unknown as { columns: { track: object | null; strength: number }[] }).columns;
      expect(columns).toHaveLength(most);
      const now = new Map(columns.map((c, i) => [i, c.strength]));
      for (const [i, s] of now) expect(Math.abs(s - (last.get(i) ?? 0))).toBeLessThan(0.3);
      last = now;
      if (columns.filter(c => c.strength > 0.5).length > 1) several++;
      steps++;
      if (t.moment) expect(shown(t)).toBeGreaterThan(0);
      else expect(shown(t)).toBe(0);
    });
    expect(several / steps).toBeGreaterThan(0.4);
  }, 40000);

  it('stays with the one that holds the jeep, and warns now and then only', () => {
    const { t, go } = set();
    const said: string[] = [];
    t.say = s => said.push(s);
    go(600, 20);
    expect(said.length).toBeGreaterThan(1);
    expect(said.length).toBeLessThan(15);
    while (!t.moment) go(1, 0);
    t.grip.held = true;
    const { x, z } = t.moment;
    go(2, 90);
    expect(Math.hypot(t.moment!.x - x, t.moment!.z - z)).toBeLessThan(60);
  }, 40000);
});
