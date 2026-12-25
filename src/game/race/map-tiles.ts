/** Pictures of the land from above, in square tiles, made when first looked at. */
import { linearToSrgb } from '../scene/palette';
import { mixColour, mixLake, type Weights } from '../world/biomes';

export const TILE_PX = 96;
/** The land is measured every this many pixels and drawn smooth in between. */
const STEP_PX = 3;
const N = TILE_PX / STEP_PX;
const KEEP = 400;
const HOUSE = '#3a2f2a';

export interface MapWorld {
  biomes(x: number, z: number): Weights;
  surface(x: number, z: number): number;
  water(x: number, z: number): { d: number } | null;
  roadX(z: number): number;
  sites: { structuresNear(x: number, z: number, room: number): readonly { x: number; z: number; radius: number }[] };
}

export class MapTiles {
  private readonly tiles = new Map<string, HTMLCanvasElement>();

  constructor(private readonly world: MapWorld) {}

  /** The tile covering [i, i+1) x [j, j+1) tile widths, or null when it isn't made yet and `make` is false. */
  get(i: number, j: number, mpp: number, make: boolean): HTMLCanvasElement | null {
    const key = `${mpp},${i},${j}`;
    let t = this.tiles.get(key);
    if (!t && make) {
      t = this.draw(i, j, mpp);
      this.tiles.set(key, t);
      if (this.tiles.size > KEEP) this.tiles.delete(this.tiles.keys().next().value!);
    }
    return t ?? null;
  }

  private draw(i: number, j: number, mpp: number): HTMLCanvasElement {
    const { world } = this;
    const size = TILE_PX * mpp;
    const small = document.createElement('canvas');
    small.width = small.height = N;
    const g = small.getContext('2d')!;
    const image = g.createImageData(N, N);
    const step = STEP_PX * mpp;
    for (let py = 0; py < N; py++) {
      const z = (j + 1) * size - (py + 0.5) * step;
      let before = world.surface((i + 1) * size + 0.5 * step, z);
      for (let px = 0; px < N; px++) {
        const x = (i + 1) * size - (px + 0.5) * step;
        const h = world.surface(x, z);
        // Hills lit from the side.
        const light = 1 + Math.max(-0.3, Math.min(0.3, ((h - before) / step) * 1.1));
        before = h;
        const w = world.water(x, z);
        const c = (w && w.d < 1 ? mixLake(world.biomes(x, z), 1).map(v => linearToSrgb(v) * 255) : mixColour(world.biomes(x, z), 'floor').map(v => linearToSrgb(v) * 255 * light));
        const k = (py * N + px) * 4;
        image.data.set([c[0]!, c[1]!, c[2]!, 255], k);
      }
    }
    g.putImageData(image, 0, 0);
    const out = document.createElement('canvas');
    out.width = out.height = TILE_PX;
    const o = out.getContext('2d')!;
    o.drawImage(small, 0, 0, TILE_PX, TILE_PX);
    o.fillStyle = HOUSE;
    for (const s of world.sites.structuresNear((i + 0.5) * size, (j + 0.5) * size, size * 0.75)) {
      const r = Math.max(2.5, (s.radius * 0.7) / mpp);
      o.fillRect(((i + 1) * size - s.x) / mpp - r, ((j + 1) * size - s.z) / mpp - r, r * 2, r * 2);
    }
    return out;
  }
}
