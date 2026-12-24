/**
 * Pieces of Kenney's Fantasy Town Kit (credits in THIRD_PARTY_NOTICES.md),
 * packed by tools/plants/build.mjs. Each fits a cell one unit wide and high;
 * walls stand on the cell's +x side.
 */
import { SKINS, type Skin } from './skins';
import { BufferAttribute, BufferGeometry, Color } from 'three/webgpu';

export const TOWN_PIECES = [
  'wall', 'wall-door', 'wall-window-shutters', 'wall-window-glass', 'wall-window-round', 'wall-detail-cross',
  'wall-block', 'wall-broken', 'wall-window-stone', 'wall-wood', 'wall-wood-window-shutters', 'wall-wood-window-glass',
  'wall-wood-detail-cross', 'wall-wood-door', 'roof', 'roof-high', 'roof-left', 'roof-right',
  'roof-high-left', 'roof-high-right', 'roof-high-window', 'roof-high-point', 'roof-point', 'chimney',
  'chimney-top', 'pillar-stone', 'stall-red', 'stall-green', 'cart', 'cart-high',
  'banner-red', 'banner-green', 'windmill', 'lantern', 'fountain-round-detail', 'hedge-large',
] as const;
export type TownPiece = (typeof TOWN_PIECES)[number];
export type Town = Record<TownPiece, BufferGeometry>;

/** What the kit's colours are for, so a biome can have its own. */
const ROLES = {
  plaster: 0xa0a8c9,
  stone: 0x4f5260,
  wood: 0xc58262,
  boards: 0x9a5942,
  green: 0x51b985,
  red: 0xc3495c,
} as const;
export type Paint = Partial<Record<keyof typeof ROLES, number>>;

export function readTown(file: ArrayBuffer): Town {
  const headed = new Uint32Array(file, 0, 1)[0]!;
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, headed))) as Record<TownPiece, { at: number; count: number }>;
  const out = {} as Town;
  const c = new Color();
  for (const name of TOWN_PIECES) {
    const { at, count } = header[name];
    const start = 4 + headed + at;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(new Int16Array(file, start, count * 3), v => v / 8192), 3));
    const bytes = new Uint8Array(file, start + count * 6, count * 3);
    const colour = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) c.setRGB(bytes[i * 3]! / 255, bytes[i * 3 + 1]! / 255, bytes[i * 3 + 2]! / 255, 'srgb').toArray(colour, i * 3);
    g.setAttribute('color', new BufferAttribute(colour, 3));
    out[name] = g;
  }
  return out;
}

const SKIN_OF: Record<keyof typeof ROLES, Skin> = { plaster: 'plaster', stone: 'stone', wood: 'plain', boards: 'planks', green: 'tiles', red: 'tiles' };

const roles = Object.entries(ROLES).map(([role, hex]) => ({ role: role as keyof Paint, is: new Color(hex), hsl: new Color(hex).getHSL({ h: 0, s: 0, l: 0 }) }));

/** A copy of the piece in the biome's colours; lighter and darker shades of a colour stay so. */
export function painted(piece: BufferGeometry, paint: Paint): BufferGeometry {
  const g = piece.clone();
  const colours = g.getAttribute('color');
  const skins = new Float32Array(colours.count);
  const c = new Color();
  const hsl = { h: 0, s: 0, l: 0 };
  for (let i = 0; i < colours.count; i++) {
    c.fromBufferAttribute(colours, i).getHSL(hsl);
    let best = roles[0]!;
    let off = Infinity;
    for (const r of roles) {
      const turn = Math.abs(hsl.h - r.hsl.h);
      const d = 3 * Math.min(turn, 1 - turn) + Math.abs(hsl.s - r.hsl.s) + Math.abs(hsl.l - r.hsl.l);
      if (d < off) (off = d), (best = r);
    }
    skins[i] = SKINS[off > 0.8 ? 'plain' : SKIN_OF[best.role]];
    const to = paint[best.role];
    if (to === undefined || off > 0.8) continue;
    c.set(to).multiplyScalar(Math.min(1.5, (hsl.l + 0.05) / (best.hsl.l + 0.05)));
    colours.setXYZ(i, Math.min(1, c.r), Math.min(1, c.g), Math.min(1, c.b));
  }
  g.setAttribute('skin', new BufferAttribute(skins, 1));
  return g;
}
