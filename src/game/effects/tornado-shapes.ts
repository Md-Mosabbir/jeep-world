/**
 * What flies round in the tornado. The idea is from Too Close (MIT-0,
 * src/views/land/debris.ts): a few things with a name and air between them,
 * so each can be read. The shapes are ours, big, smooth and in flat colours.
 */
import { BoxGeometry, CylinderGeometry, IcosahedronGeometry, type BufferGeometry } from 'three/webgpu';
import { baleGeometry } from '../scene/bale';
import { Builder, at } from '../scene/builder';
import { linear } from '../scene/palette';

const RED = linear(0xd8452f);
const RED_DEEP = linear(0xb23424);
const CREAM = linear(0xfff0d2);
const WOOD = linear(0xc98d52);
const WOOD_DEEP = linear(0x8a5a35);
const TIN = linear(0xb9cbd6);
const TIN_DEEP = linear(0x8fa7b6);
const LEAF = linear(0x7fae3c);
const LEAF_DEEP = linear(0x5f8f34);

const box = (x: number, y: number, z: number) => new BoxGeometry(x, y, z);

function boards(): BufferGeometry {
  const b = new Builder();
  b.add(box(0.5, 0.14, 3.4), at(-0.3, 0, 0, 0, 0.05), RED).add(box(0.5, 0.14, 2.7), at(0.28, 0.02, 0.3, 0, -0.04), RED_DEEP);
  return b.add(box(1.4, 0.16, 0.28), at(0, 0.12, 0.5), CREAM).build();
}
function door(): BufferGeometry {
  const b = new Builder();
  b.add(box(2.6, 0.18, 3.2), at(0, 0, 0), RED);
  for (const s of [-1, 1]) b.add(box(0.28, 0.3, 3.3), at(s * 1.2, 0, 0), CREAM).add(box(2.6, 0.3, 0.28), at(0, 0, s * 1.5), CREAM);
  return b.add(box(0.26, 0.28, 3.8), at(0, 0, 0, 0, 0.66), CREAM).build();
}
function tin(): BufferGeometry {
  const b = new Builder();
  // A torn roof sheet, bent up at one end.
  for (let i = 0; i < 4; i++) b.add(box(2, 0.1, 0.9), at(0, 0.09 * i * i, i * 0.82 - 1.2, -0.21 * i), i % 2 ? TIN_DEEP : TIN);
  return b.build();
}
function bough(): BufferGeometry {
  const b = new Builder();
  b.add(new CylinderGeometry(0.12, 0.22, 3.4, 7), at(0, 0, 0, Math.PI / 2), WOOD_DEEP).add(new CylinderGeometry(0.07, 0.12, 1.3, 6), at(0.45, 0.25, 0.3, 1.1, 0, -0.8), WOOD_DEEP);
  for (const [x, y, z, r] of [[0, 0.1, 1.6, 0.85], [0.95, 0.6, 0.7, 0.65], [-0.5, 0.35, 1, 0.6]] as const) b.add(new IcosahedronGeometry(r, 1), at(x, y, z), r > 0.8 ? LEAF : LEAF_DEEP);
  return b.build();
}
function fence(): BufferGeometry {
  const b = new Builder();
  for (const z of [-1.1, 1.1]) b.add(box(0.26, 1.9, 0.26), at(0, 0, z), WOOD_DEEP);
  for (const y of [-0.3, 0.45]) b.add(box(0.14, 0.3, 3), at(0.18, y, 0, y * 0.12), WOOD);
  return b.build();
}
function crate(): BufferGeometry {
  const b = new Builder();
  b.add(box(1.3, 1.3, 1.3), at(0, 0, 0), WOOD);
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.add(box(0.22, 1.44, 0.22), at(x * 0.62, 0, z * 0.62), WOOD_DEEP);
  for (const y of [-1, 1]) for (const s of [-1, 1]) b.add(box(1.44, 0.22, 0.2), at(0, y * 0.62, s * 0.62), WOOD_DEEP);
  return b.build();
}
const bale = () => baleGeometry().translate(0, -0.8, 0).scale(1.3, 1.3, 1.3);

/** Each kind: how many go round, how big, and its shape. */
export const LOOT: readonly { count: number; size: number; shape: () => BufferGeometry }[] = [
  { count: 9, size: 1.25, shape: boards },
  { count: 3, size: 1.35, shape: door },
  { count: 6, size: 1.3, shape: tin },
  { count: 6, size: 1.35, shape: bough },
  { count: 5, size: 1.25, shape: fence },
  { count: 5, size: 1.2, shape: crate },
  { count: 6, size: 1.25, shape: bale },
];
