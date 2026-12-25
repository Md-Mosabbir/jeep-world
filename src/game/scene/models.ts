/**
 * The downloaded plants, mushrooms, crystals and rocks (credits in
 * THIRD_PARTY_NOTICES.md), packed by tools/plants/build.mjs: plants.bin holds
 * the shapes, plants.webp the textures, one square a layer.
 */
import { soften } from './soften';
import { BufferAttribute, BufferGeometry, DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three/webgpu';

import { readTown, type Town } from './town';

export const MODELS = [
  'poppy', 'lily', 'spire', 'violet', 'clover', 'reed', 'wisp', 'fern', 'agave', 'aloe',
  'toadstool', 'bolete', 'inkCap', 'deceiver',
  'agaric', 'parasol', 'bolus', 'bell', 'sunhat', 'deceivers',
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

/** The ones that come with hard edges: their curves are made smooth up to this many degrees, and what is left is rounded off. */
const SOFTER: Partial<Record<ModelName, number>> = {
  crystalFan: 40, crystalRose: 40, crystalShards: 40, columns: 50, columnsWide: 50, cactus: 65, pillar: 70,
  rock1: 82, rock2: 82, rock3: 82, sandstone1: 82, sandstone2: 82, sandstone3: 82,
};

function softer(g: BufferGeometry, smooth: number): BufferGeometry {
  const apart = g.toNonIndexed();
  const pos = [...apart.getAttribute('position').array];
  const s = soften({ pos, col: pos }, { smooth });
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(new Float32Array(s.pos), 3));
  out.setAttribute('normal', new BufferAttribute(new Float32Array(s.normal), 3));
  for (const [name, items] of [['uv', 2], ['layer', 1]] as const) {
    const old = apart.getAttribute(name).array;
    out.setAttribute(name, new BufferAttribute(new Float32Array(s.from.flatMap(f => [...old.slice(f * items, (f + 1) * items)])), items));
  }
  out.setIndex(s.from.map((_, i) => i));
  return out;
}

/** The mushrooms that stand as tall as trees: their outline has to be round from close by too. */
const GIANTS: ReadonlySet<ModelName> = new Set(['deceiver', 'deceivers', 'agaric', 'parasol', 'bolus', 'bell', 'sunhat']);

/**
 * Every triangle becomes four, the new corners lifted onto the curve that the
 * normals beside them describe (Phong tessellation).
 */
function fuller(g: BufferGeometry): BufferGeometry {
  const lists = { position: 3, normal: 3, uv: 2, layer: 1 } as const;
  const names = Object.keys(lists) as (keyof typeof lists)[];
  const out = Object.fromEntries(names.map(n => [n, [...g.getAttribute(n).array]])) as Record<keyof typeof lists, number[]>;
  const count = g.getAttribute('position').count;
  const three = (list: number[], i: number) => [list[i * 3]!, list[i * 3 + 1]!, list[i * 3 + 2]!] as const;
  // Corners in one place bend alike, whatever seam of the picture runs through them, so no gap opens.
  const place = (i: number) => three(out.position, i).map(v => Math.round(v * 2000)).join();
  const bend = new Map<string, number[]>();
  for (let i = 0; i < count; i++) {
    const sum = bend.get(place(i)) ?? [0, 0, 0];
    three(out.normal, i).forEach((v, k) => (sum[k]! += v));
    bend.set(place(i), sum);
  }
  for (const n of bend.values()) {
    const l = Math.hypot(...n) || 1;
    n.forEach((v, k) => (n[k] = v / l));
  }
  const middles = new Map<string, number>();
  const middle = (a: number, b: number): number => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    const known = middles.get(key);
    if (known !== undefined) return known;
    const at = out.layer.length;
    const [p, q] = [three(out.position, a), three(out.position, b)];
    const mid = p.map((v, k) => (v + q[k]!) / 2);
    const lift = [0, 0, 0];
    for (const [i, from] of [[a, p], [b, q]] as const) {
      const n = bend.get(place(i))!;
      const off = n.reduce((sum, v, k) => sum + v * (mid[k]! - from[k]!), 0);
      n.forEach((v, k) => (lift[k]! -= (v * off) / 2));
    }
    const normal = three(out.normal, a).map((v, k) => v + three(out.normal, b)[k]!);
    const l = Math.hypot(...normal) || 1;
    out.position.push(...mid.map((v, k) => v + 0.7 * lift[k]!));
    out.normal.push(...normal.map(v => v / l));
    out.uv.push((out.uv[a * 2]! + out.uv[b * 2]!) / 2, (out.uv[a * 2 + 1]! + out.uv[b * 2 + 1]!) / 2);
    out.layer.push(out.layer[a]!);
    middles.set(key, at);
    return at;
  };
  const index: number[] = [];
  for (let i = 0; i < g.index!.count; i += 3) {
    const [a, b, c] = [g.index!.getX(i), g.index!.getX(i + 1), g.index!.getX(i + 2)];
    const [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)];
    index.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  const f = new BufferGeometry();
  for (const n of names) f.setAttribute(n, new BufferAttribute(new Float32Array(out[n]), lists[n]));
  f.setIndex(index);
  return f;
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
    // Made ready when it is first asked for: most of the world's plants are nowhere near.
    let ready: BufferGeometry | null = null;
    Object.defineProperty(out, name, {
      enumerable: true,
      get: () => {
        if (ready) return ready;
        ready = name in SOFTER ? softer(g, SOFTER[name]!) : GIANTS.has(name) ? fuller(g) : g;
        ready.computeBoundingSphere();
        return ready;
      },
    });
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
