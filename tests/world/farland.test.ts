import { Group, type Mesh } from 'three/webgpu';
import { float, vec3 } from 'three/tsl';
import { describe, expect, it } from 'vitest';
import { FarLand, SMALLEST, buildTile, wantedTiles } from '../../src/game/scene/farland';
import { World } from '../../src/game/scene/terrain';

const world = new World(1337);
const shading = { lightDir: vec3(0, 1, 0), fogFactor: float(0), fogColor: vec3(1), bounceColor: vec3(0) } as never;

describe('the far land', () => {
  it('covers every spot in reach exactly once, finer nearby', () => {
    const tiles = wantedTiles(130, -770, 1200);
    for (let k = 0; k < 400; k++) {
      const a = k * 2.4;
      const d = (k / 400) * 1190;
      const [x, z] = [130 + Math.sin(a) * d, -770 + Math.cos(a) * d];
      const over = tiles.filter(t => x >= t.x && x < t.x + t.size && z >= t.z && z < t.z + t.size);
      expect(over.length).toBe(1);
      if (d < 60) expect(over[0]!.size).toBe(SMALLEST);
    }
    expect(tiles.length).toBeLessThan(90);
  });

  it('follows the real ground, a little under it', () => {
    const steps = buildTile(world, { x: 512, z: 1024, size: 256 });
    let s = steps.next();
    while (!s.done) s = steps.next();
    const p = s.value.getAttribute('position');
    for (let i = 0; i < 25 * 25; i += 37) {
      const want = world.lakeLevel(p.getX(i), p.getZ(i)) ?? world.surface(p.getX(i), p.getZ(i));
      expect(p.getY(i)).toBeCloseTo(want - 1.5, 3);
    }
  });

  it('never leaves a gap or shows two tiles in one place while it changes', () => {
    const group = new Group();
    const far = new FarLand(world, group, shading, 600);
    far.focus(0, 0);
    far.build(Infinity);
    const seen = (x: number, z: number) =>
      (group.children as Mesh[]).filter(m => {
        if (!m.visible) return false;
        m.geometry.computeBoundingBox();
        const { min, max } = m.geometry.boundingBox!;
        return x > min.x && x < max.x && z > min.z && z < max.z;
      }).length;
    far.focus(300, 700);
    while (far.pending) {
      far.build(0);
      if (far.pending % 7 === 0) for (const [x, z] of [[10, 10], [150, 300], [-90, 420]] as const) expect(seen(x, z)).toBe(1);
    }
    for (const [x, z] of [[310, 710], [500, 900], [10, 300]] as const) expect(seen(x, z)).toBe(1);
    far.dispose();
    expect(group.children.length).toBe(0);
  });
});
