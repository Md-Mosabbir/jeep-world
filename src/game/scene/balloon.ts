/**
 * Md's hot-air balloon: it drifts above the road with a banner
 * under it, his Instagram on one side and his LinkedIn on the other. Like the boards it comes round again along the endless
 * road, so one balloon is enough: it hangs at the spot nearest the jeep.
 */
import { BoxGeometry, CylinderGeometry, Group, LatheGeometry, Mesh, Vector2, type BufferGeometry, type Material, type Node } from 'three/webgpu';
import { attribute } from 'three/tsl';
import { Builder, at } from './builder';
import { defaultMaterial, type ShadingContext } from './foliage';
import { linear } from './palette';

/** One hangs this often along the road, the first at FIRST (m). */
export const BALLOON_SPACING = 900;
export const BALLOON_FIRST = 150;
/** Its basket's rim over the road, and at least this far over a hill beside it (m). */
const HEIGHT = 18;
const OVER_HILL = 13;
const BANNER = { width: 11, height: 5.5, y: -6.2 };

/** Half widths of the bag from its mouth to its crown. */
const BAG: readonly (readonly [number, number])[] = [[1.3, 0], [2.2, 1.4], [4.1, 4.2], [5.7, 7.2], [6.4, 10], [6.1, 12.6], [4.8, 14.8], [2.8, 16.1], [0, 16.6]];

function balloonGeometry(): BufferGeometry {
  const b = new Builder();
  const gores = 20;
  const colours = [0xff6f59, 0xfff1d6, 0xffc145, 0xfff1d6];
  const line = BAG.map(([r, y]) => new Vector2(r, y));
  for (let i = 0; i < gores; i++)
    b.add(new LatheGeometry(line, 2, (i / gores) * Math.PI * 2, (Math.PI * 2) / gores), at(0, 0, 0), linear(colours[i % 4]!));
  b.add(new CylinderGeometry(6.52, 6.52, 0.9, 40, 1, true), at(0, 10, 0), linear(0x5b3a78));
  const rope = linear(0x7a5238);
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.add(new CylinderGeometry(0.05, 0.05, 2.6, 5), at(x * 0.95, -1.1, z * 0.95, z * -0.1, 0, x * 0.1), rope);
  b.add(new BoxGeometry(2, 1.4, 2), at(0, -3, 0), linear(0xc98d4f), { top: linear(0x6e4a2f) });
  for (const y of [-2.35, -3.65]) b.add(new BoxGeometry(2.2, 0.2, 2.2), at(0, y, 0), rope);
  b.add(new CylinderGeometry(0.34, 0.22, 0.5, 10), at(0, -0.9, 0), linear(0xffd27a), { glow: 1 });
  // The banner's ropes and its two poles.
  for (const y of [BANNER.y + BANNER.height / 2 + 0.1, BANNER.y - BANNER.height / 2 - 0.1])
    b.add(new CylinderGeometry(0.12, 0.12, BANNER.width + 0.8, 8), at(0, y - 1, 0, 0, 0, Math.PI / 2), rope);
  for (const x of [-1, 1]) b.add(new CylinderGeometry(0.04, 0.04, 3.2, 5), at(x * 2.6, -4.1, 0, 0, 0, x * 1.15), rope);
  return b.build();
}

interface Poster {
  geometry(width: number, height: number): BufferGeometry;
  material: Material;
}

export class Balloon {
  readonly root = new Group();
  private readonly bag: Mesh;
  private clock = 0;
  /** Metres from the jeep. */
  distance = Infinity;
  /** Which poster looks down the road at whoever comes: they take turns. */
  facing: 0 | 1 = 0;

  constructor(
    private readonly world: { roadX(z: number): number; height(x: number, z: number): number },
    group: Group,
    shading: ShadingContext,
    shadows: boolean,
    posters: readonly [Poster, Poster],
  ) {
    this.bag = new Mesh(balloonGeometry(), defaultMaterial(shading, {
      colorNode: attribute('color', 'vec3') as unknown as Node<'vec3'>,
      glowNode: attribute('glow', 'float') as unknown as Node<'float'>,
    }));
    this.bag.castShadow = shadows;
    this.root.add(this.bag);
    // One picture each way, so it reads from in front and from behind.
    for (const [i, yaw] of [0, Math.PI].entries()) {
      const poster = posters[i]!;
      const face = new Mesh(poster.geometry(BANNER.width, BANNER.height), poster.material);
      face.position.set(0, BANNER.y - 1, yaw ? -0.05 : 0.05);
      face.rotation.y = yaw;
      this.root.add(face);
    }
    group.add(this.root);
  }

  /** Every frame: hangs over the road's side near the jeep, swaying in the wind. */
  update(dt: number, x: number, z: number): void {
    this.clock += dt;
    const n = Math.round((z - BALLOON_FIRST) / BALLOON_SPACING);
    const bz = BALLOON_FIRST + n * BALLOON_SPACING;
    const side = n % 2 ? -1 : 1;
    const t = this.clock;
    const px = this.world.roadX(bz) + side * (12 + 4 * Math.sin(t * 0.05));
    const pz = bz + 9 * Math.sin(t * 0.037);
    this.root.position.set(px, Math.max(this.world.height(this.world.roadX(bz), bz) + HEIGHT, this.world.height(px, pz) + OVER_HILL) + 1.6 * Math.sin(t * 0.32), pz);
    this.facing = n % 2 ? 1 : 0;
    // The banner looks down the road, to whoever comes along it.
    this.root.rotation.set(0.02 * Math.sin(t * 0.5), (this.facing ? 0 : Math.PI) + 0.22 * Math.sin(t * 0.11) + side * 0.3, 0.025 * Math.sin(t * 0.43));
    this.distance = Math.hypot(px - x, pz - z);
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const m of this.root.children as Mesh[]) m.geometry.dispose();
    (this.bag.material as Material).dispose();
  }
}
