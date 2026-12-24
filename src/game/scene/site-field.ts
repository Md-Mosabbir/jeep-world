/**
 * Stands structures on their pads as the ground under their middles is built,
 * and takes them away with it. They are solid.
 */
import type { Solid } from '../physics/physics-world';
import { axisAngle, rotate } from '../physics/math';
import { blueprintSolids } from '../world/blueprint';
import { STRUCTURE_CELL, piecesOf } from '../world/sites';
import { KIT_SOLIDS } from '../world/solids';
import { PLANTS, type PlantKind, type PlantSpec } from '../world/plants';
import { PIECES } from '../world/pieces';
import { STRUCTURES, isCastle, type StructureSpec } from '../world/structures';
import { castleSolids } from '../world/castle/layout';
import { planCastle } from '../world/castle/plan';
import { CHUNK_SIZE, type Chunk } from './chunks';
import type { InstancePool } from './instance-pool';
import type { Kit } from './kit';
import type { World } from './terrain';

interface Owned {
  slots: [InstancePool, number][];
  solids: (() => void)[];
}

export class SiteField {
  private readonly owned = new Map<string, Owned>();

  constructor(
    private readonly world: World,
    private readonly kit: Kit,
    private readonly addSolid: (s: Solid) => () => void,
  ) {
  }

  place(c: Chunk): void {
    if (this.owned.has(c.key)) return;
    const own: Owned = { slots: [], solids: [] };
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

  release(c: Chunk): void {
    const own = this.owned.get(c.key);
    if (!own) return;
    this.drop(own);
    this.owned.delete(c.key);
  }

  private drop(own: Owned): void {
    for (const [pool, slot] of own.slots) pool.release(slot);
    for (const remove of own.solids) remove();
  }

  dispose(): void {
    this.owned.clear();
  }
}
