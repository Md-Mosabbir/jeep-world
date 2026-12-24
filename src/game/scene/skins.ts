/**
 * Painted skins for what is built: stone blocks, planks, plaster, roof tiles,
 * rock, tin, ice, earth. Worked out in the shader from where a point lies on
 * its own surface, in metres; no pictures are loaded. The way the stones,
 * tiles and planks are drawn is the castle's (castle-material.ts).
 */
import type { Node, Texture } from 'three/webgpu';
import { Fn, If, abs, float, floor, fract, fwidth, max, min, mix, sin, smoothstep, step, texture, vec2, vec3 } from 'three/tsl';

export const SKINS = {
  /** Soft brush marks only. */
  plain: 0,
  stone: 1,
  planks: 2,
  plaster: 3,
  tiles: 4,
  rock: 5,
  tin: 6,
  ice: 7,
  earth: 8,
  marble: 9,
  raked: 10,
} as const;
export type Skin = keyof typeof SKINS;

type F = Node<'float'>;
type V2 = Node<'vec2'>;
type C3 = Node<'vec3'>;

/** `own` with its skin painted over it. `look` holds where the point is on its surface (m) and which skin. */
export function skinned(own: C3, look: C3, perlin: Texture): C3 {
  const skin = look.z;
  const is = (s: Skin) => abs(skin.sub(SKINS[s])).lessThan(0.5);
  const hash = (p: V2) => fract(sin(p.dot(vec2(127.1, 311.7))).mul(43758.5453)) as unknown as F;
  const noise = (p: V2) => texture(perlin, p).r as unknown as F;
  return Fn(() => {
    const c = vec3(own).toVar();
    const p = look.xy as unknown as V2;
    const px = max(fwidth(p.x), fwidth(p.y)).toVar();
    // Too small to see, patterns fade out rather than flicker.
    const near = smoothstep(0.3, 0.06, px).toVar();
    const patch = noise(p.mul(0.045) as unknown as V2).toVar();
    // Broad brush strokes over everything, a little warmer where lighter.
    const stroke = noise(vec2(p.x.mul(0.05).add(p.y.mul(0.02)), p.y.mul(0.13)) as unknown as V2);
    c.mulAssign(mix(vec3(0.86, 0.85, 0.92), vec3(1.12, 1.1, 1.04), stroke));

    /** Blocks in rows, every other row shifted: how near the seam, how high in the block, and its own number. */
    const blocks = (long: number, tall: number) => {
      const row = floor(p.y.div(tall));
      const wide = float(long).mul(hash(vec2(row, 7) as unknown as V2).mul(0.5).add(0.8));
      const x = p.x.div(wide).add(row.mul(0.5)).add(hash(vec2(row, 3) as unknown as V2).mul(0.35));
      const [qx, qy] = [fract(x).mul(wide), fract(p.y.div(tall)).mul(tall)];
      return { seam: min(min(qx, wide.sub(qx)), min(qy, float(tall).sub(qy))), up: qy.div(tall), id: hash(vec2(floor(x), row) as unknown as V2) };
    };

    If(is('stone'), () => {
      const { seam, up, id } = blocks(1.35, 0.68);
      const drawn = smoothstep(0.25, 0.5, patch.add(id.mul(0.25))).mul(0.75).add(0.25).mul(near);
      c.mulAssign(mix(float(1), id.mul(0.3).add(0.85), near.mul(0.7).add(0.3)));
      c.assign(mix(c, c.mul(vec3(1.12, 0.95, 0.84)), step(0.82, id).mul(near)));
      c.assign(mix(c, c.mul(vec3(0.84, 0.92, 1.12)), step(id, 0.15).mul(near)));
      c.mulAssign(smoothstep(0.7, 0.95, up).mul(0.16).sub(smoothstep(0.3, 0.05, up).mul(0.13)).mul(drawn).add(1));
      c.mulAssign(smoothstep(px.add(0.07), 0.015, seam).mul(drawn).mul(0.42).oneMinus());
    });
    If(is('planks'), () => {
      const plank = floor(p.x.div(0.36));
      const id = hash(vec2(plank, 1) as unknown as V2);
      const across = fract(p.x.div(0.36));
      const grain = noise(vec2(p.x.mul(1.1), p.y.mul(0.07).add(id.mul(5))) as unknown as V2);
      c.mulAssign(mix(float(1), grain.mul(0.5).add(0.76).mul(id.mul(0.24).add(0.88)), near));
      const gap = min(across, across.oneMinus()).mul(0.36);
      c.mulAssign(smoothstep(px.add(0.035), 0.008, gap).mul(near).mul(0.42).oneMinus());
      // Boards end here and there.
      const end = fract(p.y.div(2.6).add(id)).mul(2.6);
      c.mulAssign(smoothstep(px.add(0.035), 0.008, min(end, float(2.6).sub(end))).mul(near).mul(0.35).oneMinus());
    });
    If(is('plaster'), () => {
      c.mulAssign(patch.mul(0.22).add(0.89));
      // It has come off in places, down to the bricks.
      const worn = noise(p.mul(0.075) as unknown as V2).add(noise(p.mul(0.23) as unknown as V2).sub(0.5).mul(0.35)).toVar();
      const off = smoothstep(0.7, 0.715, worn).mul(near);
      const { seam, id } = blocks(0.56, 0.25);
      const brick = c.mul(vec3(0.82, 0.55, 0.42)).mul(id.mul(0.35).add(0.82)).mul(smoothstep(px.add(0.035), 0.01, seam).mul(0.35).oneMinus());
      c.assign(mix(c, brick, off));
      // A lit lip round the hole.
      c.mulAssign(smoothstep(0.665, 0.7, worn).mul(smoothstep(0.715, 0.7, worn)).mul(near).mul(0.14).add(1));
    });
    If(is('tiles'), () => {
      const row = floor(p.y.div(0.5));
      const x = p.x.div(0.56).add(row.mul(0.5));
      const id = hash(vec2(floor(x), row) as unknown as V2);
      const across = abs(fract(x).sub(0.5)).mul(2);
      const down = fract(p.y.div(0.5)).oneMinus();
      const shadow = smoothstep(0, 0.22, down.oneMinus().sub(across.mul(across).mul(0.42))).oneMinus();
      c.mulAssign(mix(float(1), id.mul(0.34).add(0.84).mul(shadow.mul(0.42).oneMinus()), near));
    });
    If(is('rock'), () => {
      // Layers that wander, and cracks across them.
      const bend = noise(p.mul(0.035) as unknown as V2).mul(3);
      const layer = p.y.add(bend).div(0.75);
      const id = hash(vec2(floor(layer), 11) as unknown as V2);
      c.mulAssign(id.mul(0.26).add(0.87));
      c.mulAssign(smoothstep(0.14, 0, fract(layer)).mul(0.22).mul(near).oneMinus());
      const crack = abs(noise(p.mul(0.09) as unknown as V2).sub(noise(p.mul(0.061).add(0.4) as unknown as V2)));
      c.mulAssign(smoothstep(0.02, 0.006, crack).mul(near).mul(0.4).oneMinus());
    });
    If(is('tin'), () => {
      const rib = sin(p.x.mul(15));
      c.mulAssign(rib.mul(0.09).mul(near).add(1));
      const sheet = fract(p.y.div(1.7)).mul(1.7);
      c.mulAssign(smoothstep(px.add(0.05), 0.01, sheet).mul(near).mul(0.3).oneMinus());
      // Streaks where rain runs down.
      c.mulAssign(noise(vec2(p.x.mul(0.35), p.y.mul(0.015)) as unknown as V2).mul(0.3).add(0.85));
    });
    If(is('ice'), () => {
      const a = noise(p.mul(0.05) as unknown as V2);
      c.mulAssign(mix(vec3(0.72, 0.88, 1.02), vec3(1.1, 1.08, 1.04), smoothstep(0.35, 0.65, a)));
      const crack = abs(a.sub(noise(p.mul(0.083).add(0.3) as unknown as V2)));
      c.assign(mix(c, vec3(1, 1, 1), smoothstep(0.018, 0.005, crack).mul(near).mul(0.7)));
    });
    If(is('earth'), () => {
      c.mulAssign(patch.mul(0.5).add(0.76));
      // Pebbles trodden in.
      const cell = floor(p.div(0.55));
      const id = hash(cell as unknown as V2);
      const middle = vec2(hash(cell.add(3.7) as unknown as V2), hash(cell.add(9.1) as unknown as V2)).mul(0.5).add(0.25);
      const stone = smoothstep(id.mul(0.16).add(0.1), id.mul(0.16).add(0.03), fract(p.div(0.55)).sub(middle).length()).mul(step(0.62, id)).mul(near);
      c.assign(mix(c, c.mul(id.mul(0.9).add(0.55)), stone));
    });
    If(is('marble'), () => {
      const { seam, id } = blocks(2.3, 1.5);
      c.mulAssign(id.mul(0.1).add(0.95));
      const vein = abs(noise(p.mul(0.06).add(id) as unknown as V2).sub(noise(p.mul(0.1).add(id.mul(2)) as unknown as V2)));
      c.assign(mix(c, c.mul(vec3(0.74, 0.78, 0.9)), smoothstep(0.035, 0, vein).mul(near).mul(0.7)));
      c.mulAssign(smoothstep(px.add(0.04), 0.01, seam).mul(near).mul(0.25).oneMinus());
    });
    If(is('raked'), () => {
      // Lines drawn with a rake, bending round.
      const bend = noise(p.mul(0.02) as unknown as V2).mul(7);
      c.mulAssign(sin(p.x.add(bend).mul(11)).mul(0.11).mul(near).add(1));
    });
    return c;
  })() as unknown as C3;
}
