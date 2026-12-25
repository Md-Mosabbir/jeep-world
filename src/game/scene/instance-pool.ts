/**
 * One kind of plant, rock or thing, many times over in one draw call. Things
 * keep a slot for as long as their chunk is there. What the graphics card gets
 * is only the part worth drawing: what the camera can see, what stands where
 * the sun's shadow map looks, and what the minimap shows.
 */
import { DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, Vector3, BufferGeometry, type InstancedMesh, type Node, type PerspectiveCamera } from 'three/webgpu';
import { risen } from './rise';
import { still } from './still';
import { attribute } from 'three/tsl';

/** How far from the jeep the shadow map and the minimap show things (m), with some to spare. */
const SHADOW_ACROSS = 60;
const SHADOW_REACH = 75;
const MAP_REACH = 132;
/** Things are looked over again when the camera has gone this far (m) or turned this much. The view tested is wider by more. */
const MOVED = 3;
const TURNED = Math.cos((3 * Math.PI) / 180);
const WIDER = 1.16;
/** One is always there to draw; a spare one has no size. */
const LEAST = 1;

/** For the material of a pool's mesh: where one thing stands, and its size. */
export const placeNode = () => risen(attribute<'vec4'>('place', 'vec4') as unknown as Node<'vec4'>);
/** Its angle, the height of the ground under it, and the number of its kind (kind-table.ts). */
export const moreNode = () => attribute<'vec3'>('more', 'vec3') as unknown as Node<'vec3'>;

/** What to draw for: the camera, the jeep and the sun. */
export class PoolView {
  /** Camera position, and its right, up and back directions. */
  private readonly at = new Float64Array(3);
  private readonly axes = new Float64Array(9);
  private readonly jeep = new Float64Array(3);
  private readonly sun = new Float64Array(3);
  private tanX = 1;
  private tanY = 1;
  private lenX = 1;
  private lenY = 1;
  /** Goes up whenever everything needs another look. */
  version = 0;

  /** `smallest`: things under this share of their distance across are left out. */
  constructor(public smallest: number) {}

  /** Every frame. Cheap unless the camera has moved or turned enough. */
  update(camera: PerspectiveCamera, jeep: { x: number; y: number; z: number }, sun: { x: number; y: number; z: number }): void {
    const e = camera.matrixWorld.elements;
    const { at, axes } = this;
    const tanY = Math.tan((camera.fov * Math.PI) / 360) * WIDER;
    const tanX = tanY * camera.aspect;
    const same =
      this.version > 0 && tanX === this.tanX && tanY === this.tanY &&
      Math.hypot(e[12]! - at[0]!, e[13]! - at[1]!, e[14]! - at[2]!) < MOVED &&
      Math.hypot(jeep.x - this.jeep[0]!, jeep.z - this.jeep[2]!) < MOVED &&
      e[8]! * axes[6]! + e[9]! * axes[7]! + e[10]! * axes[8]! > TURNED &&
      e[0]! * axes[0]! + e[1]! * axes[1]! + e[2]! * axes[2]! > TURNED &&
      sun.x * this.sun[0]! + sun.y * this.sun[1]! + sun.z * this.sun[2]! > TURNED;
    if (same) return;
    at.set([e[12]!, e[13]!, e[14]!]);
    axes.set([e[0]!, e[1]!, e[2]!, e[4]!, e[5]!, e[6]!, e[8]!, e[9]!, e[10]!]);
    this.jeep.set([jeep.x, jeep.y, jeep.z]);
    this.sun.set([sun.x, sun.y, sun.z]);
    this.tanX = tanX;
    this.tanY = tanY;
    this.lenX = Math.hypot(1, tanX);
    this.lenY = Math.hypot(1, tanY);
    this.version++;
  }

  /** Whether the camera could see a ball of radius r, now or before the next look. */
  sees(x: number, y: number, z: number, r: number): boolean {
    const { at, axes: a } = this;
    const dx = x - at[0]!;
    const dy = y - at[1]!;
    const dz = z - at[2]!;
    const far = Math.hypot(dx, dy, dz);
    if (r < far * this.smallest) return false;
    const ahead = -(dx * a[6]! + dy * a[7]! + dz * a[8]!);
    const room = r + MOVED;
    if (ahead < -room) return false;
    const side = Math.abs(dx * a[0]! + dy * a[1]! + dz * a[2]!);
    if (side - ahead * this.tanX > room * this.lenX) return false;
    const up = Math.abs(dx * a[3]! + dy * a[4]! + dz * a[5]!);
    return up - ahead * this.tanY <= room * this.lenY;
  }

  /** Whether its shadow can fall where the shadow map looks. */
  shades(x: number, y: number, z: number, r: number): boolean {
    const dx = x - this.jeep[0]!;
    const dy = y - this.jeep[1]!;
    const dz = z - this.jeep[2]!;
    if (Math.hypot(dx, dz) > SHADOW_REACH + r) return false;
    const [sx, sy, sz] = this.sun as unknown as [number, number, number];
    const t = dx * sx + dy * sy + dz * sz;
    return Math.hypot(dx - t * sx, dy - t * sy, dz - t * sz) < SHADOW_ACROSS + r;
  }

  onMap(x: number, z: number, r: number): boolean {
    return Math.hypot(x - this.jeep[0]!, z - this.jeep[2]!) < MAP_REACH + r;
  }
}

export class InstancePool {
  readonly mesh: Mesh;
  geometry: InstancedBufferGeometry;
  /** What the graphics card gets: place and size, then angle, ground height and kind. */
  private readonly inst: InstancedBufferAttribute;
  private readonly extra: InstancedBufferAttribute;
  /** The same for every slot. */
  private readonly places: Float32Array;
  private readonly more: Float32Array;
  private readonly picked: Uint32Array;
  private free: number[] = [];
  private high = 0;
  private dirty = false;
  private seen = -1;
  private reach = 1;
  private shadowCount = 0;
  private mainCount = 0;
  /** Instances the minimap draws: the first ones in the buffer. */
  mapCount = 0;
  /** Off when there is nothing to draw it with. */
  enabled = true;
  /** Has its shape. Things can be put down before that; they show once it is there. */
  dressed = false;
  /** Kept out of the picture for now. */
  held = false;
  /** Whether the minimap shows this kind. */
  mapped = true;

  constructor(
    shape: BufferGeometry | null,
    readonly capacity: number,
    kind = 0,
  ) {
    const room = Math.max(LEAST, capacity);
    this.places = new Float32Array(room * 4);
    this.more = new Float32Array(room * 2);
    this.picked = new Uint32Array(room);
    this.inst = new InstancedBufferAttribute(new Float32Array(room * 4), 4);
    this.extra = new InstancedBufferAttribute(new Float32Array(room * 3), 3);
    for (let i = 0; i < room; i++) this.extra.array[i * 3 + 2] = kind;
    this.inst.setUsage(DynamicDrawUsage);
    this.extra.setUsage(DynamicDrawUsage);
    this.geometry = this.wear(shape ?? new BufferGeometry());
    this.mesh = still(new Mesh(this.geometry));
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.onBeforeShadow = () => void (this.geometry.instanceCount = Math.max(LEAST, this.shadowCount));
    this.mesh.onAfterShadow = () => void (this.geometry.instanceCount = Math.max(LEAST, this.mainCount));
    if (shape) this.dress(shape);
    else this.mesh.visible = false;
  }

  /** Gives it its shape. */
  dress(shape: BufferGeometry): void {
    if (shape.getAttribute('position')) shape.computeBoundingSphere();
    const ball = shape.boundingSphere;
    this.reach = ball ? ball.center.length() + ball.radius : 1;
    this.geometry = this.wear(shape);
    this.mesh.geometry = this.geometry;
    this.dressed = true;
    this.dirty = true;
  }

  /** Something stands here that can't be seen for want of a shape. */
  get wanted(): boolean {
    return !this.dressed && this.enabled && this.used > 0;
  }

  /**
   * A shape with this pool's places on it. They are read from the geometry, and
   * its parts are always in the same order, so that pools with the same material
   * also share its shader.
   */
  wear(shape: BufferGeometry): InstancedBufferGeometry {
    const g = new InstancedBufferGeometry();
    for (const name of Object.keys(shape.attributes).sort()) g.setAttribute(name, shape.getAttribute(name));
    if (shape.index) g.setIndex(shape.index);
    g.setAttribute('place', this.inst);
    g.setAttribute('more', this.extra);
    g.instanceCount = LEAST;
    return g;
  }

  alloc(): number {
    if (this.free.length > 0) return this.free.pop()!;
    if (this.high >= this.capacity) return -1;
    return this.high++;
  }

  set(slot: number, x: number, y: number, z: number, scale: number, angle: number, groundY: number): void {
    this.places.set([x, y, z, scale], slot * 4);
    this.more.set([angle, groundY], slot * 2);
    this.dirty = true;
  }

  release(slot: number): void {
    this.places[slot * 4 + 3] = 0;
    this.free.push(slot);
    this.dirty = true;
  }

  get used(): number {
    return this.high - this.free.length;
  }

  /** Instances the main view draws. */
  get drawn(): number {
    return this.mainCount;
  }

  /** Every frame: picks again what to draw if the view or the things have changed. */
  look(view: PoolView): void {
    if (!this.dressed || (!this.dirty && view.version === this.seen)) return;
    this.dirty = false;
    this.seen = view.version;
    const { places: p, more, picked } = this;
    const casts = this.mesh.castShadow;
    let shadow = 0;
    let main = 0;
    let map = 0;
    // First what casts a shadow, then what is only seen, then what only the minimap shows: each pass draws from the start.
    for (let i = 0; i < this.high; i++) {
      const s = p[i * 4 + 3]!;
      picked[i] = 0;
      if (s === 0) continue;
      const x = p[i * 4]!;
      const y = p[i * 4 + 1]!;
      const z = p[i * 4 + 2]!;
      const r = this.reach * s;
      if (casts && view.shades(x, y, z, r)) (picked[i] = 1), shadow++;
      else if (view.sees(x, y, z, r)) (picked[i] = 2), main++;
      else if (this.mapped && view.onMap(x, z, r)) (picked[i] = 3), map++;
    }
    const next = [0, 0, shadow, shadow + main];
    const a = this.inst.array as Float32Array;
    const b = this.extra.array as Float32Array;
    for (let i = 0; i < this.high; i++) {
      const kind = picked[i]!;
      if (!kind) continue;
      const k = next[kind]!++;
      for (let c = 0; c < 4; c++) a[k * 4 + c] = p[i * 4 + c]!;
      b[k * 3] = more[i * 2]!;
      b[k * 3 + 1] = more[i * 2 + 1]!;
    }
    this.shadowCount = shadow;
    this.mainCount = shadow + main;
    this.mapCount = shadow + main + map;
    const total = Math.max(LEAST, this.mapCount);
    for (let k = this.mapCount; k < total; k++) a[k * 4 + 3] = 0;
    for (const attr of [this.inst, this.extra]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, total * attr.itemSize);
      attr.needsUpdate = true;
    }
    this.forMap(false);
  }

  /** Switches between what the minimap draws (true) and the main view. */
  forMap(on: boolean): void {
    const n = on ? (this.mapped ? this.mapCount : 0) : this.mainCount;
    this.geometry.instanceCount = Math.max(LEAST, n);
    this.mesh.visible = this.enabled && this.dressed && !this.held && n > 0;
  }
}

const _m = new Matrix4();
const _v = new Vector3();

/**
 * For the few things with an InstancedMesh of their own: takes a mesh out of the picture while none
 * of what is in it can be seen, nor its shadow. By its layer, as `visible` is its owner's.
 */
export function lookAtMesh(m: InstancedMesh, view: PoolView, layer: number): void {
  if (!m.visible) return;
  if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
  const ball = m.geometry.boundingSphere!;
  let seen = false;
  for (let i = 0; i < m.count && !seen; i++) {
    m.getMatrixAt(i, _m);
    const size = _m.getMaxScaleOnAxis();
    if (size === 0) continue;
    const { x, y, z } = _v.copy(ball.center).applyMatrix4(_m);
    const r = ball.radius * size;
    seen = view.sees(x, y, z, r) || (m.castShadow && view.shades(x, y, z, r));
  }
  if (seen) m.layers.set(layer);
  else m.layers.disableAll();
}
