import { describe, expect, it } from 'vitest';
import { World } from '../../src/game/scene/terrain';
import { blueprintSolids } from '../../src/game/world/blueprint';
import { PIECES } from '../../src/game/world/pieces';
import { STRUCTURES, type StructureSpec } from '../../src/game/world/structures';
import { piecesOf, type Structure } from '../../src/game/world/sites';

const world = new World(1337);
const found: Structure[] = [];
for (let i = -12; i < 12; i++)
  for (let j = 0; j < 60; j++) {
    const s = world.sites.structureIn(i, j);
    if (s) found.push(s);
  }
const villages = found.filter(s => (STRUCTURES[s.kind] as StructureSpec).floor);
const houses = (s: Structure) => piecesOf(s, 1337).filter(p => /House/.test(p.kind));

describe('villages', () => {
  it('are never the same twice', () => {
    expect(villages.length).toBeGreaterThan(20);
    const plans = villages.map(s => houses(s).map(p => `${p.kind} ${Math.round(p.x - s.x)} ${Math.round(p.z - s.z)}`).join());
    expect(new Set(plans).size).toBe(villages.length);
    expect(new Set(villages.map(s => houses(s).length)).size).toBeGreaterThan(2);
  });

  it('have at least three houses, on level ground and not in each other', () => {
    for (const s of villages) {
      const list = houses(s);
      expect(list.length).toBeGreaterThanOrEqual(3);
      list.forEach((a, i) => {
        expect(Math.hypot(a.x - s.x, a.z - s.z)).toBeLessThan(s.radius - 3);
        for (const b of list.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(8);
      });
    }
  });

  it('are the same for everyone in the same world', () => {
    expect(piecesOf(villages[0]!, 1337)).toEqual(piecesOf(villages[0]!, 1337));
  });

  it('have solid houses', () => {
    expect(blueprintSolids(PIECES.meadowHouse1, [0, 0, 0], 0).length).toBeGreaterThan(1);
  });
});

describe('stunt parks', () => {
  it('stay on their level ground and vary', () => {
    const parks = found.filter(s => s.kind === 'stuntPark');
    for (const s of parks) for (const p of piecesOf(s, 1337)) expect(Math.hypot(p.x - s.x, p.z - s.z)).toBeLessThan(s.radius);
    expect(new Set(parks.map(s => piecesOf(s, 1337).map(p => p.kind).join())).size).toBeGreaterThan(3);
  });
});
