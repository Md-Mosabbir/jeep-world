import { describe, expect, it } from 'vitest';
import { World } from '../../src/game/scene/terrain';
import { blueprintGeometry } from '../../src/game/world/blueprint';
import { mixWater, SPECS } from '../../src/game/world/biomes';
import { APRONS } from '../../src/game/world/grounds';
import { STRUCTURES, STRUCTURE_KINDS, isCastle, type StructureSpec } from '../../src/game/world/structures';
import type { Structure } from '../../src/game/world/sites';

const world = new World(1337);
const found: Structure[] = [];
for (let i = -6; i < 6; i++) for (let j = -40; j < 40; j++) {
  const s = world.sites.structureIn(i, j);
  if (s) found.push(s);
}

describe('the ground each thing stands on', () => {
  it('is there for every structure, and no two have the same', () => {
    const seen = new Map<string, string>();
    for (const kind of STRUCTURE_KINDS) {
      if (isCastle(kind)) continue; // They build their own.
      const { parts }: StructureSpec = STRUCTURES[kind];
      expect(parts.length, kind).toBeGreaterThan(1);
      const base = JSON.stringify(parts.slice(0, 2).map(p => ({ ...p, made: undefined }))) + blueprintGeometry(parts.slice(0, 2)).getAttribute('position').count;
      expect(seen.get(base), kind).toBeUndefined();
      seen.set(base, kind);
    }
  });

  it('is there for what stands beside the road too', () => {
    for (const [kind, parts] of Object.entries(APRONS)) expect(blueprintGeometry(parts).getAttribute('position').count, kind).toBeGreaterThan(30);
  });
});

describe('paths', () => {
  const led = found.filter(s => s.way);
  it('lead from the places near the road to the road, over dry land', () => {
    expect(led.length).toBeGreaterThan(20);
    for (const s of led) {
      expect(Math.abs(world.roadDistance(...s.way!))).toBeLessThan(0.01);
      for (let t = 0; t <= 1; t += 0.1) expect(world.inLake(s.x + (s.way![0] - s.x) * t, s.z + (s.way![1] - s.z) * t)).toBe(false);
    }
  });
  it('are bare ground', () => {
    const on = led.filter(s => {
      const long = Math.hypot(s.way![0] - s.x, s.way![1] - s.z);
      const t = (s.radius + 4) / long;
      return t < 0.9 && world.sites.onWay(s.x + (s.way![0] - s.x) * t, s.z + (s.way![1] - s.z) * t, 2);
    });
    expect(on.length).toBeGreaterThan(5);
  });
});

describe('water', () => {
  it('is never far away, and no two lakes meet', () => {
    const lakes: NonNullable<ReturnType<World['lakeIn']>>[] = [];
    for (let i = -6; i < 6; i++) for (let j = -20; j < 20; j++) {
      const l = world.lakeIn(i, j);
      if (l) lakes.push(l);
    }
    expect(lakes.length / (12 * 20)).toBeGreaterThan(0.6);
    lakes.forEach((a, i) => lakes.slice(i + 1).forEach(b => expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan((a.r + b.r) * 1.3)));
    for (const l of lakes) expect(world.lakeLevel(l.x, l.z)).toBe(l.level);
  });
  it('has its own colour in the strange lands', () => {
    const strange = ['glowwood', 'blossom', 'jade', 'hollow', 'cloudsea', 'hushwood', 'ember', 'cinder'] as const;
    expect(new Set(strange.map(b => SPECS[b].water?.join())).size).toBe(strange.length);
    expect(mixWater(world.biomes(112, -5354)).lava).toBeGreaterThan(0.8);
  });
});
