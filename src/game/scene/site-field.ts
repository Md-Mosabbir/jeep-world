/**
 * Stands structures on their pads and puts roofs on caves, as the ground under
 * their middles is built, and takes them away with it. Both are solid.
 */
import { BufferAttribute, BufferGeometry, Mesh, type Group, type Node } from 'three/webgpu';
import { attribute } from 'three/tsl';
import type { Solid } from '../physics/physics-world';
import { mixColour } from '../world/biomes';
import { axisAngle, rotate } from '../physics/math';
import { blueprintSolids } from '../world/blueprint';
import { CAVE, CAVE_CELL, ROOF, STRUCTURE_CELL, caveFloor, cavePoint, piecesOf, type Cave } from '../world/sites';
import { KIT_SOLIDS } from '../world/solids';
import { PLANTS, type PlantKind, type PlantSpec } from '../world/plants';
import { PIECES } from '../world/pieces';
import { STRUCTURES, isCastle, type StructureSpec } from '../world/structures';
import { castleSolids } from '../world/castle/layout';
import { planCastle } from '../world/castle/plan';
import { CHUNK_SIZE, type Chunk } from './chunks';
import { defaultMaterial, type ShadingContext } from './foliage';
import type { InstancePool } from './instance-pool';
import { hash2 } from './hash';
import type { Kit } from './kit';
import { linear } from './palette';
import type { World } from './terrain';

const ALONG = 26;
const ACROSS = 10;
/** The roof reaches into the ground on both sides. */
const WIDE = CAVE.reach + 2.5;

export interface RoofShape {
  points: Float32Array;
  colours: Float32Array;
  index: Uint32Array;
}

/** A cave's roof: land on top, lumpy rock underneath, closed at both ends. */
export function roofShape(world: World, cave: Cave): RoofShape {
  const row = ACROSS + 1;
  const count = (ALONG + 1) * row;
  const points = new Float32Array(count * 2 * 3);
  const colours = new Float32Array(count * 2 * 3);
  const under = linear(0x4a3a5c);
  for (let i = 0; i <= ALONG; i++) {
    const t = ROOF[0] + ((ROOF[1] - ROOF[0]) * i) / ALONG;
    for (let j = 0; j <= ACROSS; j++) {
      const [x, z] = cavePoint(cave, t, (j / ACROSS - 0.5) * 2 * WIDE);
      const k = i * row + j;
      const low = caveFloor(cave, t) + CAVE.headroom + 0.9 * hash2(Math.round(x * 8), Math.round(z * 8), 5);
      const high = Math.max(world.surface(x, z) + 0.15, low + 1);
      points.set([x, high, z], k * 3);
      points.set([x, low, z], (count + k) * 3);
      colours.set(mixColour(world.biomes(x, z), 'floor'), k * 3);
      colours.set(under, (count + k) * 3);
    }
  }
  const index: number[] = [];
  const quad = (a: number, b: number, c: number, d: number) => index.push(a, b, c, a, c, d);
  for (let i = 0; i < ALONG; i++)
    for (let j = 0; j < ACROSS; j++) {
      const a = i * row + j;
      quad(a, a + 1, a + row + 1, a + row);
      quad(count + a, count + a + row, count + a + row + 1, count + a + 1);
    }
  for (let j = 0; j < ACROSS; j++) {
    const end = ALONG * row + j;
    quad(j, count + j, count + j + 1, j + 1);
    quad(end, end + 1, count + end + 1, count + end);
  }
  return { points, colours, index: new Uint32Array(index) };
}

interface Owned {
  slots: [InstancePool, number][];
  solids: (() => void)[];
  roofs: Mesh[];
}

export class SiteField {
  private readonly owned = new Map<string, Owned>();
  private readonly roofMaterial: ReturnType<typeof defaultMaterial>;

  constructor(
    private readonly world: World,
    private readonly kit: Kit,
    private readonly group: Group,
    shading: ShadingContext,
    private readonly shadows: boolean,
    private readonly addSolid: (s: Solid) => () => void,
  ) {
    this.roofMaterial = defaultMaterial(shading, {
      colorNode: attribute('color', 'vec3') as unknown as Node<'vec3'>,
      lightBounce: false,
    });
  }

  place(c: Chunk): void {
    if (this.owned.has(c.key)) return;
    const own: Owned = { slots: [], solids: [], roofs: [] };
    this.owned.set(c.key, own);
    const mid = CHUNK_SIZE / 2;
    const x = c.cx * CHUNK_SIZE + mid;
    const z = c.cz * CHUNK_SIZE + mid;
    const mine = (p: { x: number; z: number }) =>
      Math.floor(p.x / CHUNK_SIZE) === c.cx && Math.floor(p.z / CHUNK_SIZE) === c.cz;
    for (const s of this.world.sites.structuresNear(x, z, STRUCTURE_CELL / 2)) {
      if (!mine(s)) continue;
      const { parts }: StructureSpec = STRUCTURES[s.kind];
      if (parts.length && !this.stand(own, s.kind, s.x, s.level, s.z, s.scale, s.yaw)) continue;
      for (const part of blueprintSolids(parts, [s.x, s.level, s.z], s.yaw, s.scale)) own.solids.push(this.addSolid(part));
      if (isCastle(s.kind)) for (const part of castleSolids(planCastle(s, this.world.seed), s)) own.solids.push(this.addSolid(part));
      for (const p of piecesOf(s, this.world.seed)) {
        if (!this.stand(own, p.kind, p.x, s.level + s.floor, p.z, p.scale, p.yaw)) continue;
        for (const part of blueprintSolids(PIECES[p.kind], [p.x, s.level + s.floor, p.z], p.yaw, p.scale)) own.solids.push(this.addSolid(part));
      }
      for (const p of (STRUCTURES[s.kind] as StructureSpec).kit ?? []) {
        const [dx, , dz] = rotate(axisAngle([0, 1, 0], s.yaw), [p.x, 0, p.z]);
        if (!this.stand(own, p.kind, s.x + dx, s.level + s.floor, s.z + dz, p.scale, s.yaw + p.yaw)) continue;
        for (const part of blueprintSolids(KIT_SOLIDS[p.kind]!, [s.x + dx, s.level + s.floor, s.z + dz], s.yaw + p.yaw, p.scale)) own.solids.push(this.addSolid(part));
      }
      for (const p of (STRUCTURES[s.kind] as StructureSpec).plants ?? []) {
        const [dx, , dz] = rotate(axisAngle([0, 1, 0], s.yaw), [p.x, 0, p.z]);
        this.grow(own, p.kind, s.x + dx, s.level + s.floor, s.z + dz, p.scale, p.yaw);
      }
    }
    for (const cave of this.world.sites.cavesNear(x, z, CAVE_CELL / 2)) if (mine(cave)) this.roof(own, cave);
  }

  private stand(own: Owned, kind: keyof Kit['pools'], x: number, y: number, z: number, scale: number, yaw: number): boolean {
    const pool = this.kit.pools[kind];
    const slot = pool.alloc();
    // No room to show it: then it isn't there to bump into either.
    if (slot < 0) return false;
    pool.set(slot, x, y, z, scale, yaw, y);
    own.slots.push([pool, slot]);
    return true;
  }

  /** A plant or crystal, as solid as it is anywhere else. */
  private grow(own: Owned, kind: PlantKind, x: number, y: number, z: number, scale: number, yaw: number): void {
    const { solid, size = 1 }: PlantSpec = PLANTS[kind];
    if (!this.stand(own, kind, x, y, z, scale, yaw) || !solid) return;
    for (const part of blueprintSolids(solid, [x, y, z], yaw, scale * size)) own.solids.push(this.addSolid(part));
  }

  private roof(own: Owned, cave: Cave): void {
    const r = roofShape(this.world, cave);
    own.solids.push(this.addSolid({ kind: 'mesh', at: [0, 0, 0], points: r.points, index: r.index }));
    const smooth = new BufferGeometry();
    smooth.setAttribute('position', new BufferAttribute(r.points, 3));
    smooth.setAttribute('color', new BufferAttribute(r.colours, 3));
    smooth.setIndex(new BufferAttribute(r.index, 1));
    smooth.computeVertexNormals();
    const g = smooth.toNonIndexed();
    smooth.dispose();
    const mesh = new Mesh(g, this.roofMaterial);
    mesh.castShadow = this.shadows;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    own.roofs.push(mesh);
    // Crystals down both walls, big ones at the mouths so they show from afar.
    for (let k = 0; k < 22; k++) {
      const t = 0.04 + (0.92 * k) / 21;
      const mouth = k < 2 || k > 19;
      const [x, z] = cavePoint(cave, t, (k % 2 ? 1 : -1) * (mouth ? CAVE.reach + 1 : CAVE.half));
      this.grow(own, k % 3 ? 'crystals' : 'roseCrystals', x, this.world.height(x, z), z, mouth ? 2 : 0.8 + 0.7 * hash2(k, Math.round(cave.x), 3), k * 1.7);
    }
  }

  release(c: Chunk): void {
    const own = this.owned.get(c.key);
    if (!own) return;
    this.drop(own);
    this.owned.delete(c.key);
  }

  private drop(own: Owned): void {
    for (const [pool, slot] of own.slots) pool.release(slot);
    for (const remove of own.solids) remove();
    for (const m of own.roofs) {
      m.removeFromParent();
      m.geometry.dispose();
    }
  }

  dispose(): void {
    for (const own of this.owned.values())
      for (const m of own.roofs) {
        m.removeFromParent();
        m.geometry.dispose();
      }
    this.owned.clear();
    this.roofMaterial.dispose();
  }
}
