import { BoxGeometry, CylinderGeometry, IcosahedronGeometry, type BufferGeometry } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { soften } from '../../src/game/scene/soften';

type V = [number, number, number];
const run = (g: BufferGeometry) => {
  const pos = [...(g.index ? g.toNonIndexed() : g).getAttribute('position').array];
  return soften({ pos, col: pos.map(() => 0.5) });
};
const each = ({ pos, normal }: { pos: number[]; normal: number[] }, fn: (p: V[], n: V[]) => void) => {
  for (let i = 0; i < pos.length; i += 9) {
    const three = (a: number[]) => [0, 3, 6].map(k => a.slice(i + k, i + k + 3) as V);
    fn(three(pos), three(normal));
  }
};
const facing = ([a, b, c]: V[]): V => {
  const [u, v] = [b!.map((x, i) => x - a![i]!), c!.map((x, i) => x - a![i]!)];
  return [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
};
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Six times the space inside: right only when it is closed and every triangle faces out. */
const inside = (s: { pos: number[]; normal: number[] }) => {
  let sum = 0;
  each(s, p => (sum += dot(p[0]!, facing(p))));
  return sum / 6;
};

describe('softened shapes', () => {
  it('a box keeps its size and its flat faces, with its edges cut and blended', () => {
    const s = run(new BoxGeometry(2, 3, 4));
    expect(s.pos.length / 9).toBe(12 + 24 + 8);
    expect(Math.max(...s.pos)).toBeCloseTo(2, 5);
    expect(inside(s)).toBeLessThan(24);
    expect(inside(s)).toBeGreaterThan(21);
    let blended = 0;
    each(s, (p, n) => {
      for (const v of n) expect(dot(v, facing(p))).toBeGreaterThan(0);
      // Every normal is one of the six sides'; a cut edge runs from one to another.
      for (const v of n) expect(Math.max(...v.map(Math.abs))).toBeCloseTo(1, 5);
      if (dot(n[0]!, n[1]!) < 0.5 || dot(n[1]!, n[2]!) < 0.5) blended++;
    });
    expect(blended).toBe(32);
  });

  it('a drum is round, with its rims cut', () => {
    const s = run(new CylinderGeometry(1, 1.2, 3, 10));
    each(s, (p, n) => n.forEach(v => expect(dot(v, facing(p))).toBeGreaterThan(0)));
    const full = 10 * Math.sin((2 * Math.PI) / 10) * 0.5 * 3 * ((1 + 1.2 + 1.44) / 3);
    expect(inside(s) / full).toBeGreaterThan(0.95);
    expect(inside(s) / full).toBeLessThan(1);
  });

  it('a ball only gets smooth normals', () => {
    const g = new IcosahedronGeometry(1, 2);
    const s = run(g);
    expect(s.pos.length).toBe(g.getAttribute('position').array.length);
    each(s, (p, n) => n.forEach((v, i) => expect(dot(v, p[i]!)).toBeGreaterThan(0.99)));
  });
});
