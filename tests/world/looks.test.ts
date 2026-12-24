import { describe, expect, it } from 'vitest';
import { baleGeometry } from '../../src/game/scene/bale';
import { COAT, jeepBody } from '../../src/game/scene/jeepbody';
import { ContactShadow } from '../../src/game/scene/contact-shadow';
import { polesIn, poleSpot } from '../../src/game/scene/power-line';
import { World } from '../../src/game/scene/terrain';
import { SUSPENSION_DROOP, SUSPENSION_REST } from '../../src/game/vehicle/shape';
import { float } from 'three/tsl';

const world = new World(1337);

describe('hay bales', () => {
  it('are light to draw and lie on the ground', () => {
    const g = baleGeometry();
    g.computeBoundingBox();
    expect(g.getAttribute('position').count / 3).toBeLessThan(2500);
    expect(Math.abs(g.boundingBox!.min.y)).toBeLessThan(0.1);
  });

  it('are not inside out', () => {
    const g = baleGeometry();
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i++) if (Math.abs(n.getX(i)) > 0.9 && Math.abs(p.getX(i)) > 0.6) expect(n.getX(i) * p.getX(i)).toBeGreaterThan(0);
  });
});

describe('the power line', () => {
  it('stands only in hayfields, off the road, the same every time', () => {
    const spots = Array.from({ length: 500 }, (_, i) => poleSpot(world, i - 250)).filter(s => s !== null);
    expect(spots.length).toBeGreaterThan(8);
    for (const s of spots) {
      expect(world.biome(s.x, s.z)).toBe('hayfield');
      expect(Math.abs(world.roadDistance(s.x, s.z))).toBeGreaterThan(8);
      expect(polesIn(world, s.z - 1, s.z + 1)).toHaveLength(1);
    }
  });
});

describe('the shadow under the jeep', () => {
  it('is there on the ground and gone in the air', () => {
    const c = new ContactShadow({ fogFactor: float(0) } as never);
    for (let i = 0; i < 60; i++) c.rest([0.28, 0.28, 0.28, 0.28]);
    expect(c.mesh.visible).toBe(true);
    for (let i = 0; i < 60; i++) c.rest(Array(4).fill(SUSPENSION_REST + SUSPENSION_DROOP));
    expect(c.mesh.visible).toBe(false);
  });
});

describe('the jeep', () => {
  it('has lacquer on its paint and lamps that know they are tail lamps', () => {
    const coat = new Set(Array.from(jeepBody(null).getAttribute('coat').array));
    expect([...coat].sort()).toEqual([...Object.values(COAT)].sort());
  });
});
