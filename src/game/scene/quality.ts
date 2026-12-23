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
  /** Grass blades per 8 m tile. */
  /** Bruno's grass field: width in metres and blades per side. */
  grassSize: number;
  grassSubdivisions: number;
  /** Ours: the same grass reaching much further (width in metres, blades per side). Bench runs keep grassSize. */
  grassReach: number;
  grassReachSubdivisions: number;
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
  low: { name: 'low', pixelRatio: 0.75, msaa: 0, radius: 3, segments: 18, grassSize: 44, grassSubdivisions: 150, grassReach: 96, grassReachSubdivisions: 290, density: 0.6, smallest: 0.005, shadowMap: 0, fog: 420 },
  medium: { name: 'medium', pixelRatio: 1, msaa: 0, radius: 4, segments: 24, grassSize: 52, grassSubdivisions: 190, grassReach: 124, grassReachSubdivisions: 460, density: 0.85, smallest: 0.0035, shadowMap: 1024, fog: 800 },
  high: { name: 'high', pixelRatio: 1, msaa: 4, radius: 5, segments: 28, grassSize: 60, grassSubdivisions: 280, grassReach: 156, grassReachSubdivisions: 680, density: 1, smallest: 0.002, shadowMap: 2048, fog: 1200 },
};

export const QUALITY_ORDER: readonly QualityName[] = ['low', 'medium', 'high'];

export function isQualityName(s: string | null): s is QualityName {
  return s === 'low' || s === 'medium' || s === 'high';
}
