/**
 * A structure is a list of parts: plain blocks, which are also what you hit,
 * and pieces of the town kit, which are only looked at.
 */
import { BoxGeometry, CylinderGeometry, IcosahedronGeometry, BufferAttribute, BufferGeometry } from 'three/webgpu';
import { axisAngle, mul, rotate, type Quat, type V3 } from '../physics/math';
import type { Solid } from '../physics/physics-world';
import { Builder, at } from '../scene/builder';
import { hash2 } from '../scene/hash';
import type { Skin } from '../scene/skins';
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
  /** The top is laid with stones of these colours (drums only; see plaza in masonry.ts). */
  cobbles?: readonly number[];
  /** What it is painted as (see skins.ts). */
  skin?: Skin;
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
  | (Common & { drum: { bottom: number; top: number; height: number; sides: number } })
  /** A ball, squashed to these half sizes: domes, clouds, boulders. `fine` for big ones you look at closely. */
  | (Common & { ball: V3; fine?: boolean })
  /** A shape of its own, only looked at: put hidden parts where it is solid. It keeps its colours if it has any. */
  | (Common & { made: () => BufferGeometry; solid: false });

type SolidPart = Exclude<Part, { made: unknown }>;

export type Blueprint = readonly (Part | KitPart)[];

export function blueprintGeometry(parts: Blueprint, town: Town | null = null): BufferGeometry {
  const steps = blueprintSteps(parts, town);
  let s = steps.next();
  while (!s.done) s = steps.next();
  return s.value;
}

/** The same a part at a time, for when there is no time to do it at once. */
export function* blueprintSteps(parts: Blueprint, town: Town | null = null): Generator<void, BufferGeometry> {
  const b = new Builder();
  for (const [i, p] of parts.entries()) {
    if (i) yield;
    if ('piece' in p) {
      const s = typeof p.scale === 'number' ? ([p.scale, p.scale, p.scale] as const) : p.scale;
      if (town) b.add(painted(town[p.piece], p.paint ?? {}), at(...p.at, 0, p.yaw ?? 0, 0, ...s), null, { spin: p.spin ?? 0 });
      continue;
    }
    if (p.hidden && town) continue;
    if (p.cobbles && 'drum' in p) b.add(cobbleStones(p.drum.top, p.drum.bottom, p.drum.height, p.cobbles), at(...p.at), null, { skin: 'plain' });
    if ('made' in p) {
      const g = p.made();
      b.add(g, at(...p.at, ...(p.turn ?? [0, 0, 0])), g.hasAttribute('color') ? null : linear(p.colour), { glow: p.glow ?? 0, ...(p.skin ? { skin: p.skin } : {}) });
      continue;
    }
    const g =
      'ball' in p
        ? new IcosahedronGeometry(1, p.fine ? 4 : 2).scale(...p.ball)
        : 'box' in p
        ? new BoxGeometry(...p.box)
        : new CylinderGeometry(p.drum.top, p.drum.bottom, p.drum.height, p.drum.sides < 9 ? p.drum.sides : p.drum.sides < 20 ? p.drum.sides * 2 : p.drum.sides);
    b.add(g, at(...p.at, ...(p.turn ?? [0, 0, 0])), linear(p.colour), {
      ...(p.top === undefined ? {} : { top: linear(p.top) }),
      glow: p.glow ?? 0,
      skin: p.glow ? 'plain' : (p.skin ?? 'plain'),
      ...('ball' in p ? { round: Math.max(p.ball[0], p.ball[2]) } : 'drum' in p && p.drum.sides > 5 ? { round: Math.max(p.drum.top, p.drum.bottom) } : {}),
    });
  }
  return b.build(true);
}

/** Stones in rings on a round top, each its own shade and a little askew, with the joints left open; and a kerb down its side. */
function cobbleStones(top: number, bottom: number, height: number, colours: readonly number[]): BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const y = height / 2;
  let n = 0;
  const h = (k: number) => hash2(n, k, 4177);
  const stone = (corners: V3[], rgb: readonly number[]) => {
    const [a, b, c, d] = corners as [V3, V3, V3, V3];
    for (const p of [a, b, c, a, c, d]) pos.push(...p), col.push(...rgb.map(v => v));
  };
  const rings = Math.floor(top / 0.95);
  const wide = top / rings;
  for (let r = 0; r < rings; r++) {
    const [r0, r1] = [r * wide + 0.05, (r + 1) * wide - 0.05];
    const kerb = r === rings - 1;
    const count = Math.max(5, Math.round((TAU * (r + 0.5) * wide) / (kerb ? 1.9 : 1.25)));
    const gap = 0.06 / Math.max(0.5, (r + 0.5) * wide);
    const from = h(1) * TAU;
    for (let i = 0; i < count; i++, n++) {
      const [a0, a1] = [from + (i / count) * TAU + gap, from + ((i + 1) / count) * TAU - gap];
      const base = linear(colours[Math.floor(h(2) * colours.length)]!);
      const k = (kerb ? 1.12 : 0.86 + 0.26 * h(3));
      const lift = y + 0.03 + 0.05 * h(4);
      const at2 = (rad: number, a: number): V3 => [Math.sin(a) * rad, lift, Math.cos(a) * rad];
      stone([at2(r0, a0), at2(r1, a0 + (h(5) - 0.5) * gap), at2(r1, a1), at2(r0, a1)], base.map(v => v * k));
      if (!kerb) continue;
      // Its outer face runs down the slope.
      const out = top + ((bottom - top) * 0.62) / 2;
      const low = y - height * 0.31;
      stone([at2(r1 + 0.02, a0), [Math.sin(a0) * out, low, Math.cos(a0) * out], [Math.sin(a1) * out, low, Math.cos(a1) * out], at2(r1 + 0.02, a1)], base.map(v => v * 0.9));
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  return g;
}
const TAU = Math.PI * 2;

const turnOf = ([x, y, z]: V3): Quat =>
  mul(mul(axisAngle([1, 0, 0], x), axisAngle([0, 1, 0], y)), axisAngle([0, 0, 1], z));

/** How high a part reaches, and how far from the middle at its foot. For upright parts. */
export const topOf = (p: Part) => p.at[1] + ('made' in p ? 0 : 'ball' in p ? p.ball[1] : ('box' in p ? p.box[1] : p.drum.height) / 2);
export const footOf = (parts: Blueprint) =>
  parts.reduce((far, p) => ('piece' in p || 'made' in p ? far : Math.max(far, Math.hypot(p.at[0], p.at[2]) + ('ball' in p ? Math.max(p.ball[0], p.ball[2]) : 'box' in p ? Math.hypot(p.box[0], p.box[2]) / 2 : p.drum.bottom))), 0);

/** The town pieces that are solid by themselves, as plain parts. */
const pieceParts = (p: KitPart): Part[] => {
  const k = typeof p.scale === 'number' ? p.scale : p.scale[1];
  const yaw = p.yaw ?? 0;
  return (TOWN_SOLIDS[p.piece] ?? []).map(s => {
    const o = rotate(axisAngle([0, 1, 0], yaw), s.at);
    const at: V3 = [p.at[0] + o[0] * k, p.at[1] + o[1] * k, p.at[2] + o[2] * k];
    if ('made' in s) return { ...s, at };
    if ('ball' in s) return { ...s, at, ball: s.ball.map(v => v * k) as V3 };
    return 'box' in s
      ? { ...s, at, turn: [0, yaw, 0], box: s.box.map(v => v * k) as V3 }
      : { ...s, at, drum: { ...s.drum, bottom: s.drum.bottom * k, top: s.drum.top * k, height: s.drum.height * k } };
  });
};

/** The collision shapes of a structure standing at `where`, turned by `yaw`, at `scale`. */
export function blueprintSolids(parts: Blueprint, where: V3, yaw: number, scale = 1): Solid[] {
  const face = axisAngle([0, 1, 0], yaw);
  return parts
    .flatMap(p => ('piece' in p ? pieceParts(p) : [p]).filter((q): q is SolidPart => q.solid !== false && !('made' in q)))
    .map((p): Solid => {
      const o = rotate(face, p.at);
      const place: V3 = [where[0] + o[0] * scale, where[1] + o[1] * scale, where[2] + o[2] * scale];
      const turn = mul(face, turnOf(p.turn ?? [0, 0, 0]));
      if ('box' in p) return { kind: 'box', at: place, half: p.box.map(v => (v / 2) * scale) as V3, turn };
      if ('ball' in p) {
        const g = new IcosahedronGeometry(1, 1).scale(...(p.ball.map(v => v * scale) as V3));
        const points = new Float32Array(g.getAttribute('position').array);
        g.dispose();
        return { kind: 'hull', at: place, points, turn };
      }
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
