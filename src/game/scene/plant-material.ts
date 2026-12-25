/**
 * Bruno's shading (foliage.ts) for the downloaded plants: their own textures,
 * recoloured by kind, under his light, purple shadows, wind and our fog.
 */
import { DoubleSide, type MeshLambertNodeMaterial, type Node } from 'three/webgpu';
import { Fn, If, attribute, faceDirection, fract, int, luminance, mix, normalGeometry, normalLocal, normalWorld, positionLocal, sin, step, texture, uv, varying, vec3 } from 'three/tsl';
import type { PlantSpec } from '../world/plants';
import { defaultMaterial } from './foliage';
import { moreNode, placeNode } from './instance-pool';
import type { KindTable } from './kind-table';
import { yaw, type KitOptions } from './kit';
import { linear } from './palette';

const SNOW = vec3(0.92, 0.95, 1);

/** A plant's row in the table: its tint, the light under its cap, and how big, windblown, bright and snowy it is. */
export const plantCells = ({ tint = [0, 0], gills = [0, 0], size = 1, sway = 0, glow = 0, snowy }: PlantSpec): [number, number, number, number][] => [
  [...linear(tint[0]), tint[1]],
  [...linear(gills[0]), gills[1]],
  [size, sway, glow, snowy ? 1 : 0],
];

/** One material for every downloaded plant; `kinds` holds what differs. */
export function plantMaterial(o: KitOptions, kinds: KindTable): MeshLambertNodeMaterial {
  const inst = placeNode();
  const extra = moreNode();
  const map = o.models?.texture;
  const tint = varying(kinds.read(0, extra.z));
  const gills = varying(kinds.read(1, extra.z));
  const ways = kinds.read(2, extra.z);
  const [size, sway] = [ways.x, ways.y];
  const sways = varying(step(0.0001, sway) as unknown as Node<'float'>);

  let colour: Node<'vec3'> = vec3(1, 1, 1) as unknown as Node<'vec3'>;
  let solid: Node<'float'> | null = null;
  if (map) {
    const texel = texture(map, uv()).depth(int(attribute<'float'>('layer', 'float').add(0.5)));
    colour = texel.rgb as unknown as Node<'vec3'>;
    solid = texel.a as unknown as Node<'float'>;
  }
  // Its own colour, as light or dark as the picture is there.
  const light = luminance(colour).sqrt().mul(1.7).clamp(0.12, 1.5);
  colour = mix(colour, tint.rgb.mul(light), tint.a) as unknown as Node<'vec3'>;
  // No two are quite the same shade.
  const shade = fract(sin(inst.x.mul(12.9898).add(inst.z.mul(78.233))).mul(43758.5453));
  colour = colour.mul(shade.mul(0.3).add(0.85)) as unknown as Node<'vec3'>;
  colour = mix(colour, SNOW, normalWorld.y.smoothstep(0.25, 0.7).mul(0.9).mul(varying(ways.w))) as unknown as Node<'vec3'>;

  // The shape's own normal, turned with it. Petals and leaves face mostly up, as the grass
  // does, so they stay bright from every side. (defaultMaterial turns back faces round itself.)
  const own = varying(yaw(normalGeometry as unknown as Node<'vec3'>, extra.x));
  const facing = mix(own.normalize(), mix(vec3(0, 1, 0), own, 0.35).normalize().mul(faceDirection), sways);

  // Lit from under the cap: what faces down in the upper half, and a breath of it on the stalk.
  const under = own.normalize().y.smoothstep(-0.1, -0.75).mul(positionLocal.y.smoothstep(0.35, 0.55));
  const lit = under.max(positionLocal.y.smoothstep(0.05, 0.6).mul(own.normalize().y.abs().oneMinus()).mul(positionLocal.y.smoothstep(0.75, 0.5)).mul(0.25));
  const shine = varying(lit as unknown as Node<'float'>).mul(gills.a);
  colour = mix(colour, gills.rgb, shine) as unknown as Node<'vec3'>;
  const glow = o.night.mul(0.75).add(0.25).mul(varying(ways.z)).max(shine.mul(o.night.mul(0.4).add(0.6)));

  const m = defaultMaterial(o.ctx, {
    colorNode: colour,
    normalNode: facing as unknown as Node<'vec3'>,
    groundY: extra.y,
    side: DoubleSide,
    ...(solid ? { alphaNode: step(0.4, solid) as unknown as Node<'float'> } : {}),
    glowNode: glow as unknown as Node<'float'>,
    glowGain: 1.7,
  });
  // The shadow has the leaves' outline too, not that of the cards they are drawn on.
  if (solid) m.maskNode = solid.greaterThan(0.4);
  m.positionNode = Fn(() => {
    normalLocal.assign(yaw(normalLocal as unknown as Node<'vec3'>, extra.x));
    const p = vec3(positionLocal).mul(size);
    const world = inst.xyz.add(yaw(p as unknown as Node<'vec3'>, extra.x).mul(inst.w)).toVar();
    If(sway.greaterThan(0), () => {
      const wind = o.wind.offset(world.xz);
      world.addAssign(vec3(wind.x, 0, wind.y).mul(p.y.mul(inst.w).clamp(0, 1.3).mul(sway)));
    });
    return world;
  })();
  m.receivedShadowPositionNode = positionLocal.add(o.ctx.lightDir.mul(0.25).mul(step(0.0001, sway)));
  return m;
}
