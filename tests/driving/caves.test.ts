import { Group, Texture } from 'three/webgpu';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { V3 } from '../../src/game/physics/math';
import { loadRapier } from '../../src/game/physics/rapier';
import type { ShadingContext } from '../../src/game/scene/foliage';
import { World } from '../../src/game/scene/terrain';
import { Vehicle } from '../../src/game/vehicle';
import type { Biome } from '../../src/game/world/biomes';
import { bombsNear } from '../../src/game/world/bombs';
import { air, doorway, planAt, type Cave } from '../../src/game/world/caves';

// Only the looks need a graphics card.
vi.mock('../../src/game/scene/cave-material', async load => {
  const { MeshBasicNodeMaterial } = await import('three/webgpu');
  return { ...(await load<object>()), rockMaterial: () => new MeshBasicNodeMaterial(), crystalMaterial: () => new MeshBasicNodeMaterial() };
});
const { CavePowers } = await import('../../src/game/effects/cave-powers');
const { CaveField } = await import('../../src/game/scene/cave-field');

const world = new World(1337);
const caves: Cave[] = [];
for (let i = -5; i < 5; i++) for (let j = -5; j < 5; j++) {
  const c = world.sites.caveIn(i, j);
  if (c) caves.push(c);
}

const MISSED: string[] = [];

beforeAll(loadRapier);

type Spot = readonly [number, number, number];

/** The ends of the tunnel pieces, joined into its four ways. */
function ways(c: Cave): Spot[][] {
  const out: Spot[][] = [];
  for (const { a, b } of c.parts) {
    const last = out.at(-1)?.at(-1);
    if (last && Math.hypot(last[0] - a[0], last[2] - a[2]) < 0.01) out.at(-1)!.push(b);
    else out.push([a, b]);
  }
  return out;
}

function enter(c: Cave) {
  const v = new Vehicle(world);
  const field = new CaveField(world, v.physics, new Group(), {} as ShadingContext, new Texture(), 1);
  v.caves = field;
  const m = c.mouths[0];
  v.placeAt(m.x - m.dx * 40, m.z - m.dz * 40, Math.atan2(m.dx, m.dz));
  /** Follows the spots; returns how many it reached. */
  const drive = (spots: readonly Spot[], fast = 11): number => {
    let k = 0;
    for (let i = 0; i < 60 * 60 && k < spots.length; i++) {
      const [tx, , tz] = spots[k]!;
      if (Math.hypot(tx - v.x, tz - v.z) < 4) {
        k++;
        continue;
      }
      let d = Math.atan2(tx - v.x, tz - v.z) - v.heading;
      d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
      field.update(v.x, v.y, v.z, 0);
      v.update(1 / 60, { throttle: v.speed < fast ? 1 : 0, steer: Math.max(-1, Math.min(1, d * 2)), brake: v.speed > fast + 3 });
      // Never in the rock, and never put back on top of the land.
      if (v.under) expect(air(c, v.x, v.y, v.z), `in rock at ${v.x},${v.y},${v.z}`).toBeGreaterThan(-1.2);
    }
    return k;
  };
  return { v, field, drive };
}

describe('caves', () => {
  it('has them all over the land, the same for everyone', () => {
    expect(caves.length).toBeGreaterThan(18);
    expect(new Set(caves.map(c => c.biome)).size).toBeGreaterThan(7);
    expect(new World(1337).sites.cavesNear(caves[0]!.x, caves[0]!.z)[0]).toEqual(caves[0]);
  });

  it('keeps its openings off the road, the water and what is built', () => {
    for (const c of caves) {
      for (const m of c.mouths) {
        expect(Math.abs(world.roadDistance(m.x, m.z))).toBeGreaterThan(20);
        expect(world.water(m.x, m.z)?.d ?? 9).toBeGreaterThan(1);
        expect(world.canGrow(m.x, m.z)).toBe(false);
      }
      for (const s of world.sites.structuresNear(c.hole.x, c.hole.z, 60)) expect(doorway(c, s.x, s.z)).toBeGreaterThan(s.radius);
    }
  });

  it('has rock overhead everywhere but at its openings', () => {
    for (const c of caves)
      for (const { a, b } of c.parts)
        for (const p of [a, b]) {
          if (doorway(c, p[0], p[2]) < 2 || c.mouths.some(m => (p[0] - m.x) * m.dx + (p[2] - m.z) * m.dz < 6)) continue;
          expect(air(c, p[0], world.height(p[0], p[2]) - 0.3, p[2])).toBeLessThan(0);
        }
  });

  it.each([0, 1, 2, 3])('is driven down round the side, through the hall and out at the other mouth (%i)', n => {
    const c = caves[Math.floor((n * caves.length) / 4)]!;
    const { v, field, drive } = enter(c);
    const [front, side, , back] = ways(c) as [Spot[], Spot[], Spot[], Spot[]];
    const fork = front.findIndex(p => Math.hypot(p[0] - side[0]![0], p[2] - side[0]![2]) < 0.1);
    const down = [...front.slice(0, fork + 1), ...side.slice(1)];
    expect(drive(down)).toBe(down.length);
    expect(v.under).toBe(true);
    expect(Math.abs(v.y - c.hall.floor)).toBeLessThan(3);
    const m = c.mouths[1];
    const out = [...back, [m.x - m.dx * 40, m.y, m.z - m.dz * 40] as const];
    expect(drive(out)).toBe(out.length);
    expect(v.under).toBe(false);
    expect(Math.abs(v.y - world.height(v.x, v.z))).toBeLessThan(2.5);
    field.dispose();
    v.dispose();
  }, 60000);

  it('drops you off the ledge into the hall, and lets you go down to the deepest room', () => {
    const c = caves[2]!;
    const { v, field, drive } = enter(c);
    const [front, , deep] = ways(c) as [Spot[], Spot[], Spot[]];
    expect(drive(front, 14)).toBe(front.length);
    for (let i = 0; i < 180; i++) {
      field.update(v.x, v.y, v.z, 0);
      v.update(1 / 60, { throttle: 0, steer: 0, brake: true });
    }
    expect(Math.abs(v.y - c.hall.floor)).toBeLessThan(5);
    expect(drive(deep)).toBeGreaterThan(deep.length - 2);
    expect(v.y).toBeLessThan(c.hall.floor - 5);
    field.dispose();
    v.dispose();
  }, 60000);

  it('can be fallen into through the hole in its roof', () => {
    const c = caves[1]!;
    const v = new Vehicle(world);
    const field = new CaveField(world, v.physics, new Group(), {} as ShadingContext, new Texture(), 1);
    v.caves = field;
    v.setPose({ position: [c.hole.x, c.hole.ground + 8, c.hole.z], quaternion: [0, 0, 0, 1] });
    for (let i = 0; i < 360; i++) {
      field.update(v.x, v.y, v.z, 0);
      v.update(1 / 60, { throttle: 0, steer: 0 });
    }
    expect(v.under).toBe(true);
    expect(Math.abs(v.y - c.hall.floor)).toBeLessThan(5);
    field.dispose();
    v.dispose();
  }, 30000);

  /** Puts the jeep on the hall's floor at a spot of the plan and lets time pass. */
  function inHall(c: Cave, u: number, v: number, seconds: number, up = 1.5, velocity: V3 = [0, 0, 0]) {
    const j = new Vehicle(world);
    const field = new CaveField(world, j.physics, new Group(), {} as ShadingContext, new Texture(), 1);
    j.caves = field;
    const powers = new CavePowers(field, j.physics, j, { sparks: () => {} });
    const [x, z] = planAt(c, u, v);
    j.setPose({ position: [x, c.hall.floor + up, z], quaternion: [0, 0, 0, 1] });
    j.shove(velocity);
    let high = -Infinity;
    let slowest = Infinity;
    for (let i = 0; i < seconds * 60; i++) {
      field.update(j.x, j.y, j.z, 0);
      powers.step(1 / 60, i / 60, i === 10);
      j.update(1 / 60, { throttle: 0, steer: 0 });
      high = Math.max(high, j.y);
      slowest = Math.min(slowest, Math.hypot(j.motion[0], j.motion[2]));
    }
    const end = { j, field, powers, high: high - c.hall.floor, slowest };
    powers.dispose();
    field.dispose();
    j.dispose();
    return end;
  }
  const of = (b: Biome): Cave => {
    for (let r = 0; r < 40; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
      const c = world.sites.caveIn(i, j);
      if (c?.biome === b) return c;
    }
    throw new Error(`no cave in ${b}`);
  };

  it.each(['glowwood', 'hayfield'] as const)('throws the jeep up from what is soft in %s', b => {
    const { high, powers } = inHall(of(b), 69, 1.5, 2.5, 5);
    expect(powers.bounces).toBeGreaterThan(0);
    expect(high).toBeGreaterThan(b === 'glowwood' ? 8 : 6);
  }, 30000);

  it('makes the jeep hop on lava, and carries it on the steps', () => {
    expect(inHall(of('ember'), 72, 24, 2, 1).powers.bounces).toBeGreaterThan(0);
    expect(inHall(of('ember'), 78, 12, 2, 2).powers.bounces).toBe(0);
  }, 30000);

  it('lets it slide on ice', () => {
    const glide = (b: Biome) => inHall(of(b), 90, 4, 1.2, 0.95, [9, 0, 0]).slowest;
    expect(glide('snow')).toBeGreaterThan(4.5);
    expect(glide('badlands')).toBeLessThan(3);
  }, 30000);

  it('is blown out of the roof with the petals', () => {
    const c = of('blossom');
    const { high } = inHall(c, 101, -13, 7);
    expect(high).toBeGreaterThan(c.hole.ground - c.hall.floor + 3);
  }, 30000);

  it('gives endless boost at the great crystal, and remembers it', () => {
    const c = of('meadow');
    const j = new Vehicle(world);
    const field = new CaveField(world, j.physics, new Group(), {} as ShadingContext, new Texture(), 1);
    j.caves = field;
    const powers = new CavePowers(field, j.physics, j, { sparks: () => {} });
    let told = '';
    powers.tell = t => (told = t);
    j.setPose({ position: [c.deep.x + 3.5, c.deep.floor + 1.5, c.deep.z], quaternion: [0, 0, 0, 1] });
    field.update(j.x, j.y, j.z, 0);
    j.update(1 / 60, { throttle: 0, steer: 0 });
    powers.step(1 / 60, 0, false);
    powers.step(1 / 60, 0, false);
    expect(powers.gifts).toBe(1);
    expect(j.boost.gift).toBeGreaterThan(40);
    expect(powers.found.has('meadow')).toBe(true);
    expect(told).toContain('of 13');
    powers.dispose();
    field.dispose();
    j.dispose();
  }, 30000);

  it('fills the mine with TNT, on its floor and out of the way', () => {
    const c = of('badlands');
    const crates = bombsNear(world, c.hall.x, c.hall.z, 60).filter(b => b.y !== undefined);
    expect(crates.length).toBeGreaterThan(25);
    for (const b of crates) expect(Math.abs(b.y! - c.hall.floor)).toBeLessThan(4);
  });

  it('throws the jeep up the jump and out through the roof, onto the land', () => {
    let out = 0;
    const tried = caves.slice(0, 10);
    for (const c of tried) {
      const v = new Vehicle(world);
      const field = new CaveField(world, v.physics, new Group(), {} as ShadingContext, new Texture(), 1);
      v.caves = field;
      const powers = new CavePowers(field, v.physics, v, { sparks: () => {} });
      const [x, z] = planAt(c, 65, -13);
      const h = Math.atan2(c.jump.dx, c.jump.dz) / 2;
      v.setPose({ position: [x, c.hall.floor + 2.2, z], quaternion: [0, Math.sin(h), 0, Math.cos(h)] });
      let gone = false;
      for (let i = 0; i < 480; i++) {
        field.update(v.x, v.y, v.z, 0);
        powers.step(1 / 60, i / 60, false);
        // Boost up the ramp, and then hands off.
        v.update(1 / 60, { throttle: i > 30 && !gone ? 1 : 0, steer: 0, boost: i > 30 && !v.airborne && !gone });
        gone ||= !v.under && v.y > c.hole.ground;
      }
      if (gone && !v.under) out++;
      else MISSED.push(`${c.biome} ${gone ? 'fell back in' : 'never out'} (${(v.y - c.hall.floor).toFixed(0)} of ${(c.hole.ground - c.hall.floor).toFixed(0)}, ${Math.hypot(v.x - c.hole.x, v.z - c.hole.z).toFixed(0)} m off)`);
      powers.dispose();
      field.dispose();
      v.dispose();
    }
    expect(out, MISSED.join(', ')).toBeGreaterThanOrEqual(tried.length - 1);
  }, 60000);
});
