import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TOWN_PIECES, painted, readTown } from '../../src/game/scene/town';
import { blueprintGeometry, blueprintSolids } from '../../src/game/world/blueprint';
import { PIECES, PIECE_KINDS } from '../../src/game/world/pieces';
import { MARKET, STRUCTURES, isCastle, STRUCTURE_KINDS, WINDMILL, type StructureSpec } from '../../src/game/world/structures';
import { buildCastle } from '../../src/game/world/castle/build';
import { castleSolids } from '../../src/game/world/castle/layout';
import { planCastle } from '../../src/game/world/castle/plan';

const b = readFileSync(new URL('../../src/game/scene/assets/town.bin', import.meta.url));
const town = readTown(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);

describe('the town kit', () => {
  it('reads every piece, about one cell in size', () => {
    for (const name of TOWN_PIECES) {
      town[name].computeBoundingBox();
      const { min, max } = town[name].boundingBox!;
      expect(max.y - min.y, name).toBeGreaterThan(0.2);
      expect(Math.max(max.x, max.z), name).toBeLessThan(1.7);
    }
  });

  it('repaints a piece without touching the kit', () => {
    const before = Array.from(town.wall.getAttribute('color').array);
    const red = painted(town.wall, { plaster: 0xff0000 }).getAttribute('color');
    expect(Array.from({ length: red.count }, (_, i) => i).some(i => red.getX(i) > 0.5 && red.getY(i) < 0.05)).toBe(true);
    expect(Array.from(town.wall.getAttribute('color').array)).toEqual(before);
  });

  it('builds everything on its level ground, with something to bump into', () => {
    for (const kind of STRUCTURE_KINDS) {
      const { parts, radius, plants, layout }: StructureSpec = STRUCTURES[kind];
      if (layout) continue;
      if (isCastle(kind)) {
        const plan = planCastle({ kind, x: 0, z: 0 }, 1);
        expect(castleSolids(plan, { x: 0, z: 0, level: 0, yaw: 0 }).length, kind).toBeGreaterThan(3);
        const p = buildCastle(plan, false).geometry().getAttribute('position');
        for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) expect(Math.max(Math.abs(p.getX(i)), Math.abs(p.getZ(i))), kind).toBeLessThan(radius + 3);
        continue;
      }
      expect(blueprintSolids(parts, [0, 0, 0], 0).length + (plants?.length ?? 0), kind).toBeGreaterThan(3);
      const p = blueprintGeometry(parts, town).getAttribute('position');
      for (let i = 0; i < p.count; i++) expect(Math.max(Math.abs(p.getX(i)), Math.abs(p.getZ(i))), kind).toBeLessThan(radius + 3);
      expect(p.count / 3, kind).toBeLessThan(20000);
    }
    for (const kind of PIECE_KINDS) expect(blueprintGeometry(PIECES[kind], town).getAttribute('position').count, kind).toBeGreaterThan(30);
    for (const b of [MARKET, WINDMILL]) expect(blueprintGeometry(b, town).getAttribute('position').count).toBeGreaterThan(300);
  });
});
