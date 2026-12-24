/**
 * A structure is a list of parts: plain blocks, which are also what you hit,
 * and pieces of the town kit, which are only looked at.
 */
import { BoxGeometry, CylinderGeometry, type BufferGeometry } from 'three/webgpu';
import { axisAngle, mul, rotate, type Quat, type V3 } from '../physics/math';
import type { Solid } from '../physics/physics-world';
import { Builder, at, bevelledBox } from '../scene/builder';
import { linear } from '../scene/palette';
import { TOWN_SOLIDS } from './solids';
import { painted, type Paint, type Town, type TownPiece } from '../scene/town';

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
  /** Stands in for kit pieces when you hit it; only seen if the kit is missing. */
  hidden?: boolean;
}
/** A piece of the town kit, `scale` metres to the cell. `at` is the middle of its floor. */
export interface KitPart {
  piece: TownPiece;
  at: V3;
  /** Turned about the upright (radians). */
  yaw?: number;
  scale: number | V3;
  paint?: Paint;
  spin?: number;
}
export type Part =
  | (Common & { box: V3 })
  /** A round or many-sided block, narrower or wider at the top: towers, roofs, pyramids, spikes. */
  | (Common & { drum: { bottom: number; top: number; height: number; sides: number } });

export type Blueprint = readonly (Part | KitPart)[];

export function blueprintGeometry(parts: Blueprint, town: Town | null = null): BufferGeometry {
  const b = new Builder();
  for (const p of parts) {
    if ('piece' in p) {
      const s = typeof p.scale === 'number' ? ([p.scale, p.scale, p.scale] as const) : p.scale;
      if (town) b.add(painted(town[p.piece], p.paint ?? {}), at(...p.at, 0, p.yaw ?? 0, 0, ...s), null, { spin: p.spin ?? 0 });
      continue;
    }
    if (p.hidden && town) continue;
    // Blocks big enough to see it on have their edges cut.
    if ('box' in p && !p.glow && Math.min(...p.box) >= 0.5) {
      const cut = Math.min(0.28, Math.max(0.06, Math.min(...p.box) * 0.09));
      b.add(bevelledBox(...p.box, cut, linear(p.colour), linear(p.top ?? p.colour)), at(...p.at, ...(p.turn ?? [0, 0, 0])), null);
      continue;
    }
    const g =
      'box' in p
        ? new BoxGeometry(...p.box)
        : new CylinderGeometry(p.drum.top, p.drum.bottom, p.drum.height, p.drum.sides);
    b.add(g, at(...p.at, ...(p.turn ?? [0, 0, 0])), linear(p.colour), {
      ...(p.top === undefined ? {} : { top: linear(p.top) }),
      glow: p.glow ?? 0,
    });
  }
  return b.build(true);
}

const turnOf = ([x, y, z]: V3): Quat =>
  mul(mul(axisAngle([1, 0, 0], x), axisAngle([0, 1, 0], y)), axisAngle([0, 0, 1], z));

/** How high a part reaches, and how far from the middle at its foot. For upright parts. */
export const topOf = (p: Part) => p.at[1] + ('box' in p ? p.box[1] : p.drum.height) / 2;
export const footOf = (parts: Blueprint) =>
  parts.reduce((far, p) => ('piece' in p ? far : Math.max(far, Math.hypot(p.at[0], p.at[2]) + ('box' in p ? Math.hypot(p.box[0], p.box[2]) / 2 : p.drum.bottom))), 0);

/** The town pieces that are solid by themselves, as plain parts. */
const pieceParts = (p: KitPart): Part[] => {
  const k = typeof p.scale === 'number' ? p.scale : p.scale[1];
  const yaw = p.yaw ?? 0;
  return (TOWN_SOLIDS[p.piece] ?? []).map(s => {
    const o = rotate(axisAngle([0, 1, 0], yaw), s.at);
    const at: V3 = [p.at[0] + o[0] * k, p.at[1] + o[1] * k, p.at[2] + o[2] * k];
    return 'box' in s
      ? { ...s, at, turn: [0, yaw, 0], box: s.box.map(v => v * k) as V3 }
      : { ...s, at, drum: { ...s.drum, bottom: s.drum.bottom * k, top: s.drum.top * k, height: s.drum.height * k } };
  });
};

/** The collision shapes of a structure standing at `where`, turned by `yaw`, at `scale`. */
export function blueprintSolids(parts: Blueprint, where: V3, yaw: number, scale = 1): Solid[] {
  const face = axisAngle([0, 1, 0], yaw);
  return parts
    .flatMap(p => ('piece' in p ? pieceParts(p) : p.solid === false ? [] : [p]))
    .map((p): Solid => {
      const o = rotate(face, p.at);
      const place: V3 = [where[0] + o[0] * scale, where[1] + o[1] * scale, where[2] + o[2] * scale];
      const turn = mul(face, turnOf(p.turn ?? [0, 0, 0]));
      if ('box' in p) return { kind: 'box', at: place, half: p.box.map(v => (v / 2) * scale) as V3, turn };
      const { bottom, top, height, sides } = p.drum;
      if (bottom === top && sides > 5) return { kind: 'post', at: place, radius: top * scale, half: (height / 2) * scale, turn };
      const points: number[] = [];
      for (const [r, y] of [[bottom, -height / 2], [top, height / 2]] as const)
        for (let i = 0; i < sides; i++) {
          const a = (i / sides) * Math.PI * 2;
          points.push(Math.sin(a) * r * scale, y * scale, Math.cos(a) * r * scale);
        }
      return { kind: 'hull', at: place, points: new Float32Array(points), turn };
    });
}
