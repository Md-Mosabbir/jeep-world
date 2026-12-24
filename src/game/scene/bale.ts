/**
 * A round hay bale lying along x. After Too Close (MIT-0,
 * src/views/land/farm.ts): it sags flat where it lies, and its ends show the
 * windings as rings that step in and out. Ours is smooth and in flat yellows,
 * with two bands of twine and a few loose wisps.
 */
import { BufferAttribute, BufferGeometry, ConeGeometry } from 'three/webgpu';
import { Builder, at } from './builder';
import { hash2 } from './hash';
import { linear } from './palette';

export const BALE = { radius: 0.95, width: 1.3 } as const;
const SIDES = 20;
const HAY = linear(0xf0c65a);
const HAY_DEEP = linear(0xe0ae48);
const HAY_PALE = linear(0xffe9a6);
const TWINE = linear(0xd39a3c);

type RGB = readonly [number, number, number];
/** Along the bale from one end's middle, over its side, to the other's: x, radius (as a share), colour up to the next. */
const PROFILE: readonly (readonly [x: number, r: number, colour: RGB])[] = (() => {
  const h = BALE.width / 2;
  const end: [number, number, RGB][] = [[-h + 0.05, 0, HAY_PALE], [-h - 0.01, 0.28, HAY_DEEP], [-h + 0.05, 0.4, HAY_PALE], [-h - 0.01, 0.68, HAY_DEEP], [-h + 0.05, 0.8, HAY_PALE], [-h, 0.94, HAY]];
  const side: [number, number, RGB][] = [[-h + 0.1, 1, HAY], [-0.3, 0.985, TWINE], [-0.25, 1, HAY], [0.25, 0.985, TWINE], [0.3, 1, HAY], [h - 0.1, 1, HAY]];
  // The far end is the near one the other way round; a colour belongs to the stretch after its point.
  const back = end.map(([x, r], i): [number, number, RGB] => [-x, r, i ? end[i - 1]![2] : HAY_PALE]).reverse();
  return [...end, ...side, ...back];
})();

function roll(): BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const spot = (x: number, share: number, i: number) => {
    const a = (i / SIDES) * Math.PI * 2;
    const down = Math.max(0, -Math.sin(a));
    const r = BALE.radius * share * (1 - 0.14 * down ** 5) * (1 + 0.012 * Math.sin(a * 3 + 1));
    return [x, BALE.radius * 0.86 + Math.sin(a) * r, Math.cos(a) * r] as const;
  };
  for (let k = 0; k + 1 < PROFILE.length; k++) {
    const [x0, r0, colour] = PROFILE[k]!;
    const [x1, r1] = PROFILE[k + 1]!;
    for (let i = 0; i < SIDES; i++) {
      const [a, b, c, d] = [spot(x0, r0, i), spot(x1, r1, i), spot(x1, r1, i + 1), spot(x0, r0, i + 1)];
      const tris = [...(r1 ? [a, b, c] : []), ...(r0 ? [a, c, d] : [])];
      for (const p of tris) pos.push(...p), col.push(...colour);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  return g;
}

export function baleGeometry(): BufferGeometry {
  const b = new Builder();
  b.add(roll(), at(0, 0, 0), null);
  for (let i = 0; i < 9; i++) {
    const h = (k: number) => hash2(i, k, 771);
    const a = -0.4 + h(1) * (Math.PI + 0.8);
    const out = BALE.radius + 0.06;
    b.add(new ConeGeometry(0.045, 0.34, 4), at((h(2) - 0.5) * 1.2, BALE.radius * 0.86 + Math.sin(a) * out, Math.cos(a) * out, Math.PI / 2 - a + (h(3) - 0.5) * 1.6, 0, (h(4) - 0.5) * 1.8), h(5) < 0.5 ? HAY_PALE : HAY);
  }
  return b.build();
}
