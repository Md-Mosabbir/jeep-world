/**
 * Fallen leaves, after Bruno Simon's folio-2025 (Leaves.js; MIT): the jeep
 * stirs them up, gusts carry them and blasts throw them. His run on the
 * graphics card, all of them, every frame. Here a leaf at rest is left alone:
 * only the ones in the air are moved, so a quiet field costs almost nothing.
 *
 * They live in a square that follows the jeep. One that falls off an edge
 * comes back at the opposite one, in the colours of the land there.
 */
import { DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, Mesh, PlaneGeometry, Vector2, type Group, type Node } from 'three/webgpu';
import { Fn, cos, distance, instancedBufferAttribute, normalLocal, positionLocal, renderGroup, sin, smoothstep, uniform, vec3 } from 'three/tsl';

import { defaultMaterial, type ShadingContext } from '../scene/foliage';
import { linear } from '../scene/palette';
import type { Biome } from '../world/biomes';

const SPAN = 76;
const HALF = SPAN / 2;
/** New places found in one turn, and the share of resting leaves a gust can wake in one. */
const MOVES = 50;
const TURNS = 8;
const DRAG = 1.7;
const FALL = 2.4;

/** What lies on the ground in each biome, and how much of it. */
const LITTER: Record<Biome, { share: number; colours: readonly number[] }> = {
  meadow: { share: 1, colours: [0xc9572e, 0xe8892f, 0xe0b23a, 0x9c4a2a, 0xa3a03a] },
  glowwood: { share: 1, colours: [0x3fb08f, 0x8f63d6, 0x6fe0c8, 0xc77fe0] },
  badlands: { share: 0.55, colours: [0xb8442c, 0xe2963f, 0x7a3326] },
  desert: { share: 0.2, colours: [0xc9a259, 0xa98a4a] },
  snow: { share: 0.12, colours: [0x7a5a48, 0x9c7b5e] },
  // Petals, spores, embers and ash.
  blossom: { share: 1, colours: [0xffc7de, 0xf29aca, 0xffe9f2, 0xee86b6] },
  jade: { share: 0.35, colours: [0x45b0a2, 0x8fd16a, 0x2f7fa8] },
  hollow: { share: 0.3, colours: [0xc77dff, 0x826582, 0xe6d3e8] },
  ember: { share: 0.8, colours: [0xf3974c, 0xc2303a, 0x5a1212, 0xffc04a] },
  cinder: { share: 0.7, colours: [0xb9b2b0, 0x7a7478, 0xf2842c] },
  cloudsea: { share: 0.7, colours: [0xffe08a, 0xfff3c9, 0xf6b6d0] },
  hayfield: { share: 0.8, colours: [0xffd65a, 0xe8b23a, 0xfff0b0] },
  hushwood: { share: 0.8, colours: [0xb9b9b0, 0x878d76, 0xd9d9d0] },
};

export interface LeafLand {
  height(x: number, z: number): number;
  waterLevel(x: number, z: number): number;
  biome(x: number, z: number): Biome;
  forest(x: number, z: number): number;
  roadX(z: number): number;
}
export interface LeafMover {
  x: number;
  y: number;
  z: number;
  velocity: readonly [number, number, number];
}
export interface Gale {
  x: number;
  z: number;
  /** 0.25 calm to 1.1 storm. */
  strength: number;
}

export class Leaves {
  readonly mesh: Mesh;
  /** Where each is and its size; colour and turn; height over the ground. */
  private readonly place: InstancedBufferAttribute;
  private readonly look: InstancedBufferAttribute;
  private readonly lift: InstancedBufferAttribute;
  private readonly speed: Float32Array;
  private readonly awake: Uint8Array;
  private readonly centre = uniform(new Vector2()).setGroup(renderGroup);
  private turn = 0;
  private clock = 0;
  private blasts: { x: number; z: number; reach: number }[] = [];
  /** Leaves moved in the last turn. */
  moving = 0;

  constructor(
    private readonly land: LeafLand,
    group: Group,
    shading: ShadingContext,
    readonly count: number,
  ) {
    const make = (size: number) => {
      const a = new InstancedBufferAttribute(new Float32Array(count * size), size);
      a.setUsage(DynamicDrawUsage);
      return a;
    };
    this.place = make(4);
    this.look = make(4);
    this.lift = make(1);
    this.speed = new Float32Array(count * 3);
    this.awake = new Uint8Array(count);
    // Far outside the square, so each finds a place in its first turns.
    for (let i = 0; i < count; i++) this.place.setXYZW(i, Math.random() * SPAN, 0, -1e6 + Math.random() * SPAN, 0);

    const shape = new PlaneGeometry(1, 0.62);
    // His slanted leaf.
    const p = shape.getAttribute('position');
    for (let i = 0; i < 4; i++) p.setX(i, p.getX(i) + (i < 2 ? 0.17 : -0.17));
    shape.rotateX(-Math.PI / 2);

    const place = instancedBufferAttribute(this.place, 'vec4') as unknown as Node<'vec4'>;
    const look = instancedBufferAttribute(this.look, 'vec4') as unknown as Node<'vec4'>;
    const lift = instancedBufferAttribute(this.lift, 'float') as unknown as Node<'float'>;
    const m = defaultMaterial(shading, { colorNode: look.xyz as unknown as Node<'vec3'>, lightBounce: false, side: DoubleSide });
    m.positionNode = Fn(() => {
      // They turn over as they fly, his way: by where they are. At rest they lie a little askew.
      const free = lift.clamp(0, 1);
      const a = sin(place.x.mul(2.4).add(look.w)).mul(free.mul(1.6).add(0.22));
      const b = sin(place.z.mul(2.1).add(look.w)).mul(free.mul(1.6).add(0.22));
      const spin = (v: Node<'vec3'>) => {
        const q = vec3(v.x.mul(cos(a)).sub(v.y.mul(sin(a))), v.x.mul(sin(a)).add(v.y.mul(cos(a))), v.z).toVar();
        q.assign(vec3(q.x, q.y.mul(cos(b)).sub(q.z.mul(sin(b))), q.y.mul(sin(b)).add(q.z.mul(cos(b)))));
        return vec3(q.x.mul(cos(look.w)).add(q.z.mul(sin(look.w))), q.y, q.z.mul(cos(look.w)).sub(q.x.mul(sin(look.w))));
      };
      normalLocal.assign(spin(vec3(0, 1, 0) as unknown as Node<'vec3'>));
      // Full size only well inside the square, so none pops up at its edge.
      const near = smoothstep(HALF, HALF - 9, distance(place.xz, this.centre));
      return spin(vec3(positionLocal) as unknown as Node<'vec3'>).mul(place.w).mul(near).add(place.xyz);
    })() as unknown as Node<'vec3'>;
    this.mesh = new Mesh(shape, m);
    this.mesh.count = count;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.layers.set(1);
    group.add(this.mesh);
  }

  /** A blast: every leaf within `reach` flies. */
  blow(x: number, z: number, reach: number): void {
    this.blasts.push({ x, z, reach });
  }

  /** The "leaves" job: `dt` since its last turn. */
  step(dt: number, jeep: LeafMover, wind: Gale, wet: number): void {
    this.clock += dt;
    this.turn = (this.turn + 1) % TURNS;
    this.centre.value.set(jeep.x, jeep.z);
    const at = this.place.array as Float32Array;
    const v = this.speed;
    const [jx, , jz] = jeep.velocity;
    const pace = Math.hypot(jx, jz);
    let moves = MOVES;
    let placed = false;
    this.moving = 0;
    for (let i = 0; i < this.count; i++) {
      const k = i * 3;
      const p = i * 4;
      if (Math.abs(at[p]! - jeep.x) > HALF || Math.abs(at[p + 2]! - jeep.z) > HALF) {
        if (moves-- > 0) {
          this.settle(i, jeep.x, jeep.z);
          placed = true;
        }
        continue;
      }
      if (at[p + 3] === 0) continue;
      const dx = at[p]! - jeep.x;
      const dz = at[p + 2]! - jeep.z;
      const near = Math.hypot(dx, dz);
      if (near < 2.4 && pace > 2.5 && Math.abs(at[p + 1]! - jeep.y) < 2) {
        // Out of the way, and along with it.
        const f = Math.min(1, dt * 9) * (1 - near / 2.6);
        const side = (3 + pace * 0.22) / (near || 1);
        v[k] = v[k]! + (dx * side + jx * 0.4) * f;
        v[k + 1] = v[k + 1]! + (2.5 + pace * 0.16) * f;
        v[k + 2] = v[k + 2]! + (dz * side + jz * 0.4) * f;
        this.awake[i] = 1;
      }
      for (const b of this.blasts) {
        const bx = at[p]! - b.x;
        const bz = at[p + 2]! - b.z;
        const d = Math.hypot(bx, bz);
        if (d > b.reach) continue;
        const f = (12 * (1 - (0.7 * d) / b.reach)) / (d || 1);
        v[k] = v[k]! + bx * f;
        v[k + 1] = v[k + 1]! + 7 * (1 - d / b.reach) + 1;
        v[k + 2] = v[k + 2]! + bz * f;
        this.awake[i] = 1;
      }
      if (!this.awake[i] && i % TURNS !== this.turn) continue;
      // Gusts pass over in waves; wet leaves stick.
      const wave = Math.sin(at[p]! * 0.11 + this.clock * 1.3) * Math.sin(at[p + 2]! * 0.09 - this.clock * 0.9);
      const gust = Math.max(0, wind.strength - 0.62 + wave * 0.45) * (1 - wet * 0.8);
      if (!this.awake[i]) {
        if (gust < 0.12 || (i * 7 + this.turn) % 5) continue;
        this.awake[i] = 1;
      }
      this.fly(i, dt, wind, gust);
      this.moving++;
    }
    this.blasts.length = 0;
    if (placed) this.look.needsUpdate = true;
    if (placed || this.moving) this.place.needsUpdate = this.lift.needsUpdate = true;
  }

  private fly(i: number, dt: number, wind: Gale, gust: number): void {
    const at = this.place.array as Float32Array;
    const v = this.speed;
    const k = i * 3;
    const p = i * 4;
    const hold = Math.exp(-DRAG * dt);
    v[k] = (v[k]! + wind.x * gust * 9 * dt) * hold;
    v[k + 1] = (v[k + 1]! + (gust * 3.4 - FALL) * dt) * hold;
    v[k + 2] = (v[k + 2]! + wind.z * gust * 9 * dt) * hold;
    at[p] = at[p]! + v[k]! * dt;
    at[p + 1] = at[p + 1]! + v[k + 1]! * dt;
    at[p + 2] = at[p + 2]! + v[k + 2]! * dt;
    const floor = this.floor(at[p]!, at[p + 2]!);
    const up = at[p + 1]! - floor;
    if (up <= 0) {
      at[p + 1] = floor;
      v[k + 1] = 0;
      v[k] = v[k]! * 0.8;
      v[k + 2] = v[k + 2]! * 0.8;
      if (Math.hypot(v[k]!, v[k + 2]!) < 0.25) this.awake[i] = 0;
    }
    this.lift.setX(i, Math.max(0, up));
  }

  private floor(x: number, z: number): number {
    return Math.max(this.land.height(x, z), this.land.waterLevel(x, z)) + 0.05;
  }

  /** Finds a leaf a new place, on the side it fell off. */
  private settle(i: number, cx: number, cz: number): void {
    const at = this.place.array as Float32Array;
    const p = i * 4;
    const wrap = (v: number, c: number) => {
      const far = Math.abs(v - c) > SPAN;
      return far ? c + (Math.random() - 0.5) * SPAN : v - c > HALF ? v - SPAN : v - c < -HALF ? v + SPAN : v;
    };
    const z = wrap(at[p + 2]!, cz);
    let x = wrap(at[p]!, cx);
    // Many lie on and beside the road, where you see them.
    const road = this.land.roadX(z);
    const onRoad = Math.random() < 0.45 && Math.abs(road - cx) < HALF - 9;
    if (onRoad) x = road + (Math.random() + Math.random() - 1) * 8;
    const { share, colours } = LITTER[this.land.biome(x, z)];
    const there = Math.random() < share * (onRoad ? 1 : Math.min(1, this.land.forest(x, z) * 1.5));
    const colour = linear(colours[Math.floor(Math.random() * colours.length)]!);
    this.place.setXYZW(i, x, this.floor(x, z), z, there ? 0.22 + Math.random() * 0.2 : 0);
    this.look.setXYZW(i, ...colour, Math.random() * Math.PI * 2);
    this.lift.setX(i, 0);
    this.speed.fill(0, i * 3, i * 3 + 3);
    this.awake[i] = 0;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as { dispose(): void }).dispose();
  }
}
