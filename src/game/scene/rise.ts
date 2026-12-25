/**
 * At the start the world comes up around the jeep: a ring opens from where it
 * stands, plants and buildings grow out of the ground as the ring reaches them,
 * and the mist draws back with it. By then the jeep can already drive. The idea
 * is that of the reveal in Bruno Simon's folio-2025.
 */
import type { Node } from 'three/webgpu';
import { renderGroup, uniform, vec4 } from 'three/tsl';
import { Vector3 } from 'three/webgpu';

/** Things grow over this many metres behind the edge. */
const SOFT = 16;
/** Where the jeep is, and how far the ring reaches. Far beyond everything once the world is up. */
const OPEN = 1e6;
const ring = uniform(new Vector3(0, 0, OPEN)).setGroup(renderGroup);

/** A thing's place, with its size as it is right now. */
export function risen(place: Node<'vec4'>): Node<'vec4'> {
  const t = ring.z.sub(place.xz.sub(ring.xy).length()).div(SOFT).clamp(0, 1);
  // A little too big for a moment, then right.
  return vec4(place.xyz, place.w.mul(t.mul(t.mul(-1.6).add(2.6)))) as unknown as Node<'vec4'>;
}

export class Rise {
  /** Shut until `open()`. */
  private shut = true;
  private plants = 0;
  mist: number;
  up = false;

  constructor(
    /** How thick the mist is at the very start: how far one can see (m). */
    private readonly from: number,
  ) {
    this.mist = from;
    ring.value.set(0, 0, 0);
  }

  open(): void {
    this.shut = false;
  }

  /**
   * Every frame. `planted`: how far from the jeep everything stands already;
   * `land`: how far there is ground; `all`: how far one sees in the end.
   */
  step(dt: number, x: number, z: number, planted: number, land: number, all: number): void {
    if (this.up) return;
    if (!this.shut) this.plants = Math.max(this.plants, Math.min(planted, this.plants + (26 + this.plants) * dt));
    this.mist = Math.max(this.mist, Math.min(Math.max(land, this.from), this.mist + (10 + this.mist * 0.8) * dt));
    if (this.mist >= all) this.mist = all;
    this.up = this.mist >= all && this.plants >= all;
    ring.value.set(x, z, this.up ? OPEN : this.plants);
  }

  /** Everything is there at once. */
  finish(all: number): void {
    this.mist = all;
    this.up = true;
    ring.value.z = OPEN;
  }
}
