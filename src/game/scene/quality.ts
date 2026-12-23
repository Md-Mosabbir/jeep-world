/**
 * Quality tiers, picked under Graphics in the menu (../graphics.ts). All but
 * the pixel ratio is fixed when the world is built, so a change builds it again.
 */
export type QualityName = 'low' | 'medium' | 'high';

export interface Quality {
  name: QualityName;
  /** Cap on devicePixelRatio. Below 1 renders fewer pixels and lets the browser scale up. */
  pixelRatio: number;
  /** MSAA samples for the main scene target. */
  msaa: 0 | 4;
  /** Chunks kept around the jeep, in chunk widths (64 m). */
  radius: number;
  /** Grid squares per chunk side. */
  segments: number;
  /** The two rings of grass (m across, blades along a side), and the field size the blades' own size comes from. */
  grass: { near: number; nearBlades: number; far: number; farBlades: number; bladeFor: number };
  /** Fallen leaves around the jeep. */
  leaves: number;
  /** Multiplier on trees, bushes, rocks and flowers. */
  density: number;
  /** Plants and things narrower than this share of their distance are left out: about 2 to 4 pixels. */
  smallest: number;
  /** Sun shadow map size, 0 = no shadow map. */
  shadowMap: number;
  /** Where the fog hides everything on a clear day (m). */
  fog: number;
}

export const QUALITY: Record<QualityName, Quality> = {
  low: { name: 'low', pixelRatio: 0.75, msaa: 0, radius: 3, segments: 18, leaves: 350, grass: { near: 64, nearBlades: 190, far: 170, farBlades: 220, bladeFor: 44 }, density: 0.6, smallest: 0.005, shadowMap: 0, fog: 420 },
  medium: { name: 'medium', pixelRatio: 1, msaa: 0, radius: 4, segments: 24, leaves: 800, grass: { near: 92, nearBlades: 340, far: 244, farBlades: 380, bladeFor: 52 }, density: 0.85, smallest: 0.0035, shadowMap: 1024, fog: 800 },
  high: { name: 'high', pixelRatio: 1, msaa: 4, radius: 5, segments: 28, leaves: 1400, grass: { near: 124, nearBlades: 540, far: 250, farBlades: 480, bladeFor: 60 }, density: 1, smallest: 0.002, shadowMap: 2048, fog: 1200 },
};

export const QUALITY_ORDER: readonly QualityName[] = ['low', 'medium', 'high'];

export function isQualityName(s: string | null): s is QualityName {
  return s === 'low' || s === 'medium' || s === 'high';
}
