/**
 * A structure is a list of plain parts. The picture and the collision shapes
 * are both made from the same list, so what you see is what you hit.
 */
import { BoxGeometry, CylinderGeometry, type BufferGeometry } from 'three/webgpu';
import { axisAngle, mul, rotate, type Quat, type V3 } from '../physics/math';
import type { Solid } from '../physics/physics-world';
import { Builder, at } from '../scene/builder';
import { linear } from '../scene/palette';

interface Common {
  /** Centre of the part. */
  at: V3;
  /** Turned about x, then y, then z (radians). */
  turn?: V3;
  colour: number;
  /** Colour of the faces that point up. */
  top?: number;
  /** Shines (more at night). */
  glow?: number;
  /** False for things you can drive through. */
  solid?: boolean;
}
export type Part =
  | (Common & { box: V3 })
  /** A round or many-sided block, narrower or wider at the top: towers, roofs, pyramids, spikes. */
  | (Common & { drum: { bottom: number; top: number; height: number; sides: number } });

export type Blueprint = readonly Part[];

export function blueprintGeometry(parts: Blueprint): BufferGeometry {
  const b = new Builder();
  for (const p of parts) {
    const g =
      'box' in p
        ? new BoxGeometry(...p.box)
        : new CylinderGeometry(p.drum.top, p.drum.bottom, p.drum.height, p.drum.sides);
    b.add(g, at(...p.at, ...(p.turn ?? [0, 0, 0])), linear(p.colour), {
      ...(p.top === undefined ? {} : { top: linear(p.top) }),
      glow: p.glow ?? 0,
    });
  }
  return b.build();
}

const turnOf = ([x, y, z]: V3): Quat =>
  mul(mul(axisAngle([1, 0, 0], x), axisAngle([0, 1, 0], y)), axisAngle([0, 0, 1], z));

/** The collision shapes of a structure standing at `where`, turned by `yaw`, at `scale`. */
export function blueprintSolids(parts: Blueprint, where: V3, yaw: number, scale = 1): Solid[] {
  const face = axisAngle([0, 1, 0], yaw);
  return parts
    .filter(p => p.solid !== false)
    .map((p): Solid => {
      const o = rotate(face, p.at);
      const place: V3 = [where[0] + o[0] * scale, where[1] + o[1] * scale, where[2] + o[2] * scale];
      const turn = mul(face, turnOf(p.turn ?? [0, 0, 0]));
      if ('box' in p) return { kind: 'box', at: place, half: p.box.map(v => (v / 2) * scale) as V3, turn };
      const { bottom, top, height, sides } = p.drum;
      const points: number[] = [];
      for (const [r, y] of [[bottom, -height / 2], [top, height / 2]] as const)
        for (let i = 0; i < sides; i++) {
          const a = (i / sides) * Math.PI * 2;
          points.push(Math.sin(a) * r * scale, y * scale, Math.cos(a) * r * scale);
        }
      return { kind: 'hull', at: place, points: new Float32Array(points), turn };
    });
}
