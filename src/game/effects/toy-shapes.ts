/** What the footballs, the bowling pins and the bowling ball look like. */
import { BufferAttribute, BufferGeometry, IcosahedronGeometry, LatheGeometry, SphereGeometry, Vector2, Vector3 } from 'three/webgpu';
import { linear } from '../scene/palette';

type RGB = readonly [number, number, number];
const c = (hex: number) => linear(hex) as RGB;

function made(pos: number[], normal: number[], colour: number[], glow = 0): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(colour), 3));
  g.setAttribute('glow', new BufferAttribute(new Float32Array(pos.length / 3).fill(glow), 1));
  return g;
}

/** A leather football of radius 1: each corner of an icosahedron is a dark patch, each side a pale one. */
export function footballGeometry(): BufferGeometry {
  const n = 9;
  const ico = new IcosahedronGeometry(1, 0).getAttribute('position');
  const [pos, col]: [number[], number[]] = [[], []];
  const [dark, seam] = [c(0x3b2f63), c(0x8d7fae)];
  const pale = [c(0xfff6e6), c(0xf6e8d6)];
  const corner = (i: number) => new Vector3().fromBufferAttribute(ico, i);
  for (let f = 0; f < 20; f++) {
    const [A, B, C] = [corner(f * 3), corner(f * 3 + 1), corner(f * 3 + 2)];
    const at = (i: number, j: number) => new Vector3().addScaledVector(A, 1 - (i + j) / n).addScaledVector(B, i / n).addScaledVector(C, j / n);
    const tri = (...ps: Vector3[]) => {
      const mid = new Vector3().add(ps[0]!).add(ps[1]!).add(ps[2]!).divideScalar(3);
      // Shares of the three corners, from the lattice.
      const near = [A, B, C].map(v => mid.distanceTo(v) / A.distanceTo(B));
      const share = Math.max(...shares(mid, A, B, C));
      const edge = Math.min(...shares(mid, A, B, C));
      const rgb = share > 2 / 3 ? dark : edge < 0.06 && Math.min(...near) > 0.3 ? seam : pale[f % 2]!;
      for (const p of ps) {
        const u = p.clone().normalize();
        pos.push(u.x, u.y, u.z);
        col.push(...rgb);
      }
    };
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n - i; j++) {
        tri(at(i, j), at(i + 1, j), at(i, j + 1));
        if (i + j < n - 1) tri(at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
      }
  }
  return made(pos, [...pos], col);
}

/** How much of each corner is in a point of the triangle. */
function shares(p: Vector3, a: Vector3, b: Vector3, d: Vector3): [number, number, number] {
  const area = (x: Vector3, y: Vector3, z: Vector3) => new Vector3().subVectors(y, x).cross(new Vector3().subVectors(z, x)).length();
  const all = area(a, b, d);
  return [area(p, b, d) / all, area(p, a, d) / all, area(p, a, b) / all];
}

/** Half widths of a pin from its foot to its top, as shares of its height. */
const PIN: readonly (readonly [number, number])[] = [
  [0, 0], [0.13, 0], [0.15, 0.03], [0.165, 0.14], [0.168, 0.27], [0.15, 0.4], [0.115, 0.52], [0.082, 0.62], [0.073, 0.68], [0.08, 0.76], [0.095, 0.85], [0.092, 0.92], [0.06, 0.98], [0, 1],
];

/** A pin `height` tall, foot at the origin. */
export function pinGeometry(height: number): BufferGeometry {
  // The band's edges are lines of their own, so its colour stops sharply.
  const line: [number, number][] = [];
  for (const [i, [w, y]] of PIN.entries()) {
    const next = PIN[i + 1];
    line.push([w, y]);
    if (next) for (const cut of [0.6, 0.645, 0.67, 0.715]) if (cut > y && cut < next[1]) line.push([w + ((next[0] - w) * (cut - y)) / (next[1] - y), cut]);
  }
  const g = new LatheGeometry(line.map(([w, y]) => new Vector2(w * height, y * height)), 16).toNonIndexed();
  const p = g.getAttribute('position');
  const [cream, foot, red] = [c(0xfff8ea), c(0xe8d8cf), c(0xe2473f)];
  const col: number[] = [];
  for (let t = 0; t < p.count; t += 3) {
    const y = (p.getY(t) + p.getY(t + 1) + p.getY(t + 2)) / 3 / height;
    const rgb = (y > 0.6 && y < 0.645) || (y > 0.67 && y < 0.715) ? red : y < 0.03 ? foot : cream;
    for (let k = 0; k < 3; k++) col.push(...rgb);
  }
  return made([...p.array], [...g.getAttribute('normal').array], col, 0.12);
}

/** A bowling ball of radius 1, with its three holes. */
export function bowlingBallGeometry(): BufferGeometry {
  const g = new SphereGeometry(1, 40, 28).toNonIndexed();
  const p = g.getAttribute('position');
  const holes = [[-0.2, 0.93], [0.2, 0.93], [0, 0.62]].map(([x, z]) => new Vector3(x, z!, z! < 0.9 ? 0.78 : 0.3).normalize());
  const [ball, swirl, hole] = [c(0x2f5fd0), c(0x5b8df0), c(0x14122a)];
  const col: number[] = [];
  const m = new Vector3();
  for (let t = 0; t < p.count; t += 3) {
    m.set(0, 0, 0);
    for (let k = 0; k < 3; k++) m.add(new Vector3().fromBufferAttribute(p, t + k));
    m.normalize();
    const rgb = holes.some(h => h.dot(m) > 0.988) ? hole : Math.sin(m.x * 4 + Math.sin(m.y * 5 + m.z * 3) * 1.6) > 0.55 ? swirl : ball;
    for (let k = 0; k < 3; k++) col.push(...rgb);
  }
  return made([...p.array], [...g.getAttribute('normal').array], col);
}
