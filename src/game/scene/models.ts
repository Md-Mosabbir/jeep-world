/**
 * The downloaded plants, mushrooms, crystals and rocks (credits in
 * THIRD_PARTY_NOTICES.md), packed by tools/plants/build.mjs: plants.bin holds
 * the shapes, plants.webp the textures, one square a layer.
 */
import { BufferAttribute, BufferGeometry, DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three/webgpu';

import { readTown, type Town } from './town';

export const MODELS = [
  'poppy', 'lily', 'spire', 'violet', 'clover', 'reed', 'wisp', 'fern', 'agave', 'aloe',
  'toadstool', 'bolete', 'inkCap', 'deceiver',
  'crystalFan', 'crystalRose', 'crystalShards', 'columns', 'columnsWide',
  'cactus', 'deadTree', 'deadPine', 'pine', 'pineTall', 'twistedTree',
  'rock1', 'rock2', 'rock3', 'sandstone1', 'sandstone2', 'sandstone3', 'pillar',
] as const;
export type ModelName = (typeof MODELS)[number];

export interface Models {
  shapes: Record<ModelName, BufferGeometry>;
  /** Null where there is no browser to read the picture (tests). */
  texture: DataArrayTexture | null;
  town: Town | null;
}

interface Entry {
  vertices: number;
  indices: number;
  size: number;
  uvSize: number;
  /** Where its lists start: positions, uvs, normals, layers, indices. */
  at: [number, number, number, number, number];
}

const scaled = (from: Int16Array | Int8Array, k: number) => Float32Array.from(from, v => v * k);

export function readShapes(file: ArrayBuffer): Record<ModelName, BufferGeometry> {
  const headed = new Uint32Array(file, 0, 1)[0]!;
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, headed))) as Record<ModelName, Entry>;
  const body = 4 + headed;
  const out = {} as Record<ModelName, BufferGeometry>;
  for (const name of MODELS) {
    const { vertices: n, indices, size, uvSize, at } = header[name];
    const g = new BufferGeometry();
    const add = (as: string, list: Float32Array, items: number) => g.setAttribute(as, new BufferAttribute(list, items));
    add('position', scaled(new Int16Array(file, body + at[0], n * 3), size / 32767), 3);
    add('uv', scaled(new Int16Array(file, body + at[1], n * 2), uvSize / 32767), 2);
    add('normal', scaled(new Int8Array(file, body + at[2], n * 3), 1 / 127), 3);
    add('layer', Float32Array.from(new Uint8Array(file, body + at[3], n)), 1);
    g.setIndex(new BufferAttribute(new Uint16Array(file, body + at[4], indices).slice(), 1));
    g.computeBoundingSphere();
    out[name] = g;
  }
  return out;
}

/** The picture has the colours on its left half and how solid each pixel is on its right half. */
async function readTexture(file: ArrayBuffer): Promise<DataArrayTexture> {
  const picture = await createImageBitmap(new Blob([file], { type: 'image/webp' }), { colorSpaceConversion: 'none' });
  const side = picture.width / 2;
  const layers = picture.height / side;
  const canvas = document.createElement('canvas');
  canvas.width = picture.width;
  canvas.height = picture.height;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(picture, 0, 0);
  picture.close();
  const colours = g.getImageData(0, 0, side, canvas.height).data;
  const solid = g.getImageData(side, 0, side, canvas.height).data;
  const data = new Uint8Array(colours);
  for (let i = 3; i < data.length; i += 4) data[i] = solid[i - 3]!;

  const t = new DataArrayTexture(data, side, side, layers);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Null when a file is missing: the world then goes without these plants. */
export async function readModels(shapes: ArrayBuffer | null, picture: ArrayBuffer | null, town: ArrayBuffer | null): Promise<Models | null> {
  if (!shapes) return null;
  try {
    return {
      shapes: readShapes(shapes),
      town: town && readTown(town),
      texture: picture && typeof document !== 'undefined' ? await readTexture(picture) : null,
    };
  } catch (err) {
    console.warn('[game] the plants could not be read', err);
    return null;
  }
}
