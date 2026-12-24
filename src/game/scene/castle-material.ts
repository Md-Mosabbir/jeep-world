/**
 * How a castle is painted: Bruno Simon's shading (foliage.ts) over stones,
 * tiles and planks worked out in the shader from where a point is on its
 * surface. No pictures are loaded. Everything the eye reads as hand-painted is
 * here: each stone its own shade, lighter at its top edge; seams that come and
 * go; edges that catch the light; dark, cool feet; moss, and snow.
 */
import { DoubleSide, type MeshLambertNodeMaterial, type Node, type Texture, type Vector4 } from 'three/webgpu';
import {
  Fn, If, attribute, cameraPosition, cross, float, floor, fract, fwidth, int, max, min, mix, modelWorldMatrix, normalLocal, positionLocal, positionWorld, screenSize, screenUV, select, sin, smoothstep, step,
  texture, uniformArray, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { STUFF, type Stuff } from '../world/castle/mesher';
import { defaultMaterial, type ShadingContext } from './foliage';

type F = Node<'float'>;
type V2 = Node<'vec2'>;
type C3 = Node<'vec3'>;
type C4 = Node<'vec4'>;

export interface CastleLook {
  shading: ShadingContext;
  /** 0 by day, 1 at night. */
  night: F;
  perlin: Texture;
  time: F;
  /** Snow on what faces up. */
  snow: F;
  /** 1 when the moat is lava. */
  hot: F;
  /** The jeep on the screen (0..1 across and down), how far it is, and how open the hole in front of it is. */
  jeep: C4;
}

/** Places of the moving parts: position and stretch, turn, and warning. */
export interface PartUniforms {
  place: Vector4[];
  turn: Vector4[];
  warn: Vector4[];
}

export function castleMaterial(o: CastleLook, parts: PartUniforms | null): MeshLambertNodeMaterial {
  const look = attribute<'vec4'>('look', 'vec4') as unknown as C4;
  const own = attribute<'vec3'>('color', 'vec3') as unknown as C3;
  const index = parts ? int(attribute<'float'>('part', 'float') as unknown as F) : null;
  const places = parts ? uniformArray<'vec4'>(parts.place, 'vec4') : null;
  const turns = parts ? uniformArray<'vec4'>(parts.turn, 'vec4') : null;
  const warns = parts ? uniformArray<'vec4'>(parts.warn, 'vec4') : null;
  const warn = (warns ? varying((warns.element(index!) as unknown as C4).x as unknown as F) : float(0)) as unknown as F;

  const stuff = look.z;
  const is = (s: Stuff) => stuff.sub(STUFF[s]).abs().lessThan(0.5);
  const hash = (p: V2) => fract(sin(p.dot(vec2(127.1, 311.7))).mul(43758.5453)) as unknown as F;
  const noise = (p: V2) => texture(o.perlin, p).r as unknown as F;
  const flat = varying(normalLocal as unknown as C3);
  /** 1 on the slanted edges, where the normals of two faces meet. */
  const edge = smoothstep(0.985, 0.8, flat.length());
  const height = look.w;

  /** Rows of things, every other row shifted: how far inside its own cell a point is, and the cell. */
  const cells = Fn(([p, size]: [V2, V2]) => {
    const row = floor(p.y.div(size.y));
    // Stones in one row are longer than in the next.
    const long = size.x.mul(hash(vec2(row, 7) as unknown as V2).mul(0.5).add(0.8));
    const x = p.x.div(long).add(row.mul(0.5)).add(hash(vec2(row, 3) as unknown as V2).mul(0.35));
    return vec4(fract(x).mul(long), fract(p.y.div(size.y)).mul(size.y), floor(x), row);
  }) as unknown as (p: V2, size: V2) => C4;

  // Fire: tongues that climb, and how much a point of it faces the eye.
  const lick = noise(vec2(look.x.mul(0.21).add(positionWorld.x.add(positionWorld.z).mul(0.05)), look.y.mul(0.1).sub(o.time.mul(3.2))) as unknown as V2);
  const core = modelWorldMatrix.mul(vec4(flat, 0)).xyz.normalize().dot(cameraPosition.sub(positionWorld).normalize()).abs();

  const colour = Fn(() => {
    const c = vec3(own).toVar();
    const p = look.xy as unknown as V2;
    const patch = noise(p.mul(0.045) as unknown as V2).toVar();
    const px = max(fwidth(p.x), fwidth(p.y)).toVar();
    // Too small to see, patterns fade out rather than flicker.
    const near = smoothstep(0.32, 0.07, px).toVar();

    If(is('stone').or(is('paving')), () => {
      const paved = is('paving');
      const size = select(paved, vec2(1.5, 1.05), vec2(1.45, 0.62)) as unknown as V2;
      const long = size.x.mul(hash(vec2(floor(p.y.div(size.y)), 7) as unknown as V2).mul(0.5).add(0.8));
      const q = cells(p, size);
      const id = hash(q.zw as unknown as V2);
      const seam = min(min(q.x, long.sub(q.x)), min(q.y, size.y.sub(q.y)));
      // Seams come and go in patches: a wall drawn all over looks like wallpaper.
      const drawn = smoothstep(0.32, 0.62, patch.add(id.mul(0.22))).mul(near);
      const line = smoothstep(px.add(0.075), 0.02, seam).mul(drawn);
      c.mulAssign(mix(float(1), id.mul(0.24).add(0.88), near.mul(0.85)));
      // A stone here and there is warmer or cooler.
      c.assign(mix(c, c.mul(vec3(1.1, 0.95, 0.86)), step(0.83, id).mul(near).mul(0.8)));
      c.assign(mix(c, c.mul(vec3(0.86, 0.92, 1.1)), step(id, 0.13).mul(near).mul(0.7)));
      // Lit along its top, dark along its bottom.
      const lift = smoothstep(size.y.mul(0.72), size.y.mul(0.93), q.y).mul(0.16).sub(smoothstep(size.y.mul(0.3), 0.05, q.y).mul(0.12));
      c.mulAssign(select(paved, float(1), lift.mul(drawn).add(1)) as unknown as F);
      c.mulAssign(line.mul(select(paved, 0.24, 0.36) as unknown as F).oneMinus());
      // Large soft stains.
      c.mulAssign(noise(p.mul(0.013) as unknown as V2).mul(0.24).add(0.88));
    });
    If(is('tiles'), () => {
      const size = vec2(0.62, 0.52);
      const row = floor(p.y.div(size.y));
      const x = p.x.div(size.x).add(row.mul(0.5));
      const id = hash(vec2(floor(x), row) as unknown as V2);
      const across = fract(x).sub(0.5).abs().mul(2);
      const down = fract(p.y.div(size.y));
      // Round-ended tiles: the next row shows between them.
      const end = across.mul(across).mul(0.42);
      const shadow = smoothstep(0.0, 0.2, down.sub(end)).oneMinus();
      c.mulAssign(mix(float(1), id.mul(0.34).add(0.83).mul(shadow.mul(0.42).oneMinus()).mul(down.mul(0.2).add(0.92)), near));
      c.mulAssign(patch.mul(0.3).add(0.86));
    });
    If(is('wood'), () => {
      const plank = floor(p.x.div(0.42));
      const grain = noise(vec2(p.x.mul(0.9), p.y.mul(0.06).add(plank.mul(0.37))) as unknown as V2);
      c.mulAssign(mix(float(1), grain.mul(0.4).add(0.8).mul(hash(vec2(plank, 1) as unknown as V2).mul(0.2).add(0.9)), near));
    });
    If(is('cloth'), () => {
      // Folds.
      c.mulAssign(sin(p.x.mul(13).add(p.y.mul(2))).mul(0.08).add(1));
      c.mulAssign(p.y.mul(0.16).oneMinus());
    });
    If(is('leaf'), () => c.mulAssign(p.y.mul(0.13).add(1)));
    If(is('moat'), () => {
      const t = o.time.mul(0.35);
      const xz = positionWorld.xz;
      const a = noise(xz.mul(0.05).add(vec2(t, t.mul(0.6))) as unknown as V2);
      const b = noise(xz.mul(0.083).sub(vec2(t.mul(0.7), t.mul(0.2))) as unknown as V2);
      const ripple = a.sub(b).abs();
      // White lines on water, dark crust on lava.
      const water = mix(c.mul(0.72), c.mul(1.25), a).add(smoothstep(0.045, 0.015, ripple).mul(0.2));
      const lava = mix(vec3(1, 0.3, 0.02), vec3(0.3, 0.02, 0.02), smoothstep(0.015, 0.13, ripple));
      c.assign(mix(water, lava, o.hot));
    });
    const built = is('stone').or(is('plain')).or(is('wood')).or(is('tiles')).or(is('paving'));
    If(built, () => {
      // Edges catch the light, broken here and there.
      c.mulAssign(edge.mul(noise(p.mul(0.21) as unknown as V2).mul(0.5).add(0.12)).mul(near.mul(0.5).add(0.5)).add(1));
      // Dark and cool at the foot, a little warmer and lighter high up.
      const shade = smoothstep(-0.2, 2.8, height);
      c.mulAssign(mix(vec3(0.5, 0.42, 0.6), vec3(1), shade));
      c.mulAssign(smoothstep(2, 22, height).mul(vec3(0.1, 0.07, 0.02)).add(1));
      const up = varying(normalLocal.y);
      const spots = noise(positionLocal.xz.mul(0.07) as unknown as V2).add(noise(p.mul(0.19) as unknown as V2).mul(0.4));
      const moss = max(smoothstep(0.45, 0.9, up).mul(smoothstep(0.78, 0.95, spots)).mul(select(is('paving'), 0.55, 0.75) as unknown as F), smoothstep(1.7, 0.1, height).mul(smoothstep(0.66, 0.92, spots)).mul(0.6));
      c.assign(mix(c, vec3(0.17, 0.27, 0.06).mul(patch.mul(0.7).add(0.65)), select(is('stone').or(is('paving')), moss.mul(o.snow.oneMinus()), 0) as unknown as F));
      const lies = smoothstep(0.35, 0.75, up.add(patch.sub(0.5).mul(0.3))).mul(o.snow);
      c.assign(mix(c, vec3(0.88, 0.93, 1), lies.mul(select(is('paving'), 0.55, 1) as unknown as F)));
    });
    If(is('lamp'), () => c.assign(mix(c.mul(0.35), c, warn)));
    // Hot in the middle, red at the rim.
    If(is('fire'), () => c.assign(mix(vec3(0.95, 0.12, 0.01), vec3(1, 0.62, 0.07), smoothstep(0.5, 0.95, core.add(lick.sub(0.5).mul(1.1))))));
    return c;
  })().toVar();

  const glow = select(
    is('glow'), o.night.mul(0.35).add(0.62),
    select(is('fire'), 1, select(is('lamp'), warn.mul(0.7), select(is('moat'), o.hot.mul(0.7), 0))),
  ) as unknown as F;

  // A round hole opens in what stands between the camera and the jeep, as in Bruno's trees.
  const alpha = Fn(() => {
    const d = screenUV.sub(o.jeep.xy);
    const away = vec2(d.x.mul(screenSize.x.div(screenSize.y)), d.y).length();
    const speck = fract(sin(floor(screenUV.mul(screenSize).div(2)).dot(vec2(12.9898, 78.233))).mul(43758.5453));
    const before = step(cameraPosition.distance(positionWorld), o.jeep.z.sub(2.1));
    const hole = smoothstep(0.2, 0.13, away).mul(before).mul(o.jeep.w);
    // Leaves are round with a point.
    const cut = is('leaf').and(look.x.abs().greaterThan(look.y.oneMinus().mul(look.y.add(1)).mul(look.y.mul(-0.22).add(0.6))));
    // Ragged flames: their rim is eaten away.
    const burnt = select(is('fire'), step(core.add(lick.sub(0.5).mul(1.5)), 0.4), 0);
    return select(hole.greaterThan(speck.mul(0.9).add(0.05)).or(burnt.greaterThan(0.5)).or(cut), 0, 1);
  })() as unknown as F;

  const m = defaultMaterial(o.shading, { colorNode: colour as unknown as C3, glowNode: glow, glowGain: 1.35, lightBounce: false, alphaNode: alpha, side: DoubleSide });
  m.positionNode = Fn(() => {
    const p = vec3(positionLocal).toVar();
    if (places && turns) {
      const place = places.element(index!) as unknown as C4;
      const q = turns.element(index!) as unknown as C4;
      const turned = (v: C3) => {
        const t = cross(q.xyz, v).mul(2);
        return v.add(t.mul(q.w)).add(cross(q.xyz, t));
      };
      p.z.mulAssign(place.w);
      p.assign(turned(p as unknown as C3).add(place.xyz));
      normalLocal.assign(turned(normalLocal as unknown as C3));
    }
    // Cloth waves, more the further it is from its rail.
    const loose = select(is('cloth'), smoothstep(0, 3, height).mul(0.34), select(is('leaf'), 0.035, 0)) as unknown as F;
    const wave = sin(p.x.mul(1.1).add(p.z.mul(1.1)).add(p.y.mul(1.4)).add(o.time.mul(22))).add(sin(p.x.mul(0.6).sub(o.time.mul(13)).add(p.y.mul(0.8))).mul(0.6));
    p.addAssign(normalLocal.mul(wave.mul(loose)));
    // Flames swell and sway.
    const flick = sin(o.time.mul(95).add(look.y.mul(3)).add(p.x)).mul(0.6).add(sin(o.time.mul(61).sub(look.y.mul(4.7)).add(p.z.mul(2))).mul(0.5));
    p.addAssign(normalLocal.mul(flick.mul(select(is('fire'), 0.1, 0) as unknown as F)));
    return p;
  })() as unknown as C3;
  return m;
}
