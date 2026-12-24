/**
 * Bruno Simon's grass from folio-2025 (World/Grass.js, MIT, see
 * THIRD_PARTY_NOTICES.md), on our hills.
 *
 * His, as written: one mesh of single-triangle blades on a jittered grid that
 * wraps around a moving centre in the vertex shader, so the field follows the
 * view without touching its vertex buffer; blade size from his formula
 * (bigger when the field is bigger); height = random x his perlin texture x
 * how much grass the ground has; each blade turned to face the camera; his
 * wind bends the tip; his shading with the blade base fully in shadow and the
 * tip lit, which is what gives the field its look.
 *
 * Ours: his ground is flat and its "terrain data" is a painted texture. Our
 * ground is endless hills, so the "grass" job bakes a ground map around the
 * view instead: 320 x 320 cells of 0.5 m holding height, grass amount and a
 * key saying which 160 m square the cell was baked for. The map wraps like the
 * blades do, so moving on only re-bakes the strip of ground that came into
 * range, read from the drawn chunks. Ground on its way out is blanked at once. A blade is hidden until the four cells its height is filtered from
 * are baked (the job was starved, or the jeep outran it).
 * Blades shrink away towards the edge of the field because our camera looks
 * at the horizon, where his looks down.
 *
 * The scene has two of these, a thick one near the jeep and a wide one of
 * fewer, broader blades from there out (GrassRings). Their middle is on a
 * leash: it stays put until the jeep has gone LEASH metres from it, so turning,
 * rolling or dancing on the spot never moves the edge of the grass.
 */
import type { GrassMask } from "./grass-mask";
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  Mesh,
  type PerspectiveCamera,
  RGBAFormat,
  RepeatWrapping,
  Sphere,
  Vector2,
  Vector3,
  type Group,
  type Node,
  type Texture,
  type UniformNode,
} from "three/webgpu";
import {
  Fn,
  If,
  abs,
  atan,
  attribute,
  cameraPosition,
  color,
  distance,
  min,
  float,
  floor,
  mix,
  mod,
  renderGroup,
  rotateUV,
  smoothstep,
  step,
  texture,
  uniform,
  varying,
  varyingProperty,
  vec2,
  vec3,
  vertexIndex,
} from "three/tsl";
import { defaultMaterial, type ShadingContext, type Wind } from "./foliage";
import { GRASS_TALLEST } from "../world/biomes";
import { hash2, isGrassy, type World } from "./terrain";
import { frost, leafAutumn } from "./snow";

/** His Terrain.js grass colour, and the dirt end of his terrain gradient. */
export const BRUNO_GRASS = "#b8b62e";
export const BRUNO_DIRT = "#ffa94e";

/** A blade further out than where the round fade reaches this is never drawn (his threshold hides it at 0.5). */
export const GRASS_SHOW_MIN = 0.45;
/** Metres of slack in the view test, for camera tilt, hills and leaning blades. */
export const GRASS_VIEW_SLACK = 6;

/** Ground map: MAP x MAP cells of CELL metres, wrapping every SPAN = 160 m (room for the wide field). */
export const GRASS_MAP = 320;
export const GRASS_CELL = 0.5;
const MAP = GRASS_MAP;
const CELL = GRASS_CELL;
const HALF = MAP / 2;
/** Metres the jeep can go before the grass follows. */
export const LEASH = 12;
/**
 * How far the filtered key may sit from the cell's key and still count as
 * baked. A stale neighbour off by one key with weight w shifts it by w and
 * the height by w times the gap, so 0.01 keeps any lift under a few cm per m.
 */
export const GRASS_KEY_TOLERANCE = 0.01;
/** The key of a cell that isn't baked. It matches no square. */
const NONE = DataUtils.toHalfFloat(255);
/** Blocks baked per unit of `layout(count)`. */
const BATCH = 64;

export interface GrassOptions {
  /** Where something stands on ground of its own and nothing grows. */
  cleared?: (x: number, z: number) => boolean;
  /** Blades per side of the field (his `subdivisions`, 280). */
  subdivisions: number;
  /** Field width in metres (his `size`). At most MAP x cell - 4. */
  size: number;
  /** Ours: metres to a cell of the ground map (GRASS_CELL). Bigger reaches further. */
  cell?: number;
  /** Ours: the field size to take the blades' size from (his formula), and how much broader to make them. */
  bladeFor?: number;
  broad?: number;
  /** Ours: leaves out the middle, up to this far from the centre. */
  inner?: number;
  /** Uniform for the width on show, shared with the floor shading. Made here when not given. */
  fieldSize?: UniformNode<"float", number>;
  /** Ours: the drawn ground. Without it, heights come from the world's own formula, which is much slower. */
  ground?: DrawnGround;
  shading: ShadingContext;
  wind: Wind;
  perlin: Texture;
  /** Field centre uniform, shared with the floor shading. Made here when not given. */
  center?: UniformNode<"vec2", Vector2>;
  /** Bruno's wheel tracks: 0..1 for how much the ground at (x, z) was driven over. */
  tracks?: (xz: Node<"vec2">) => Node<"float">;
  /** What the grass must not come up through: the jeep. */
  mask?: GrassMask;
}

/**
 * 1 inside the grass field, fading to 0 over its last few metres (ours). The
 * blades shrink by it and the floor shades by it, so where the blades end the
 * floor under them turns from his shade colour to lit grass.
 */
export function grassFieldFade(
  xz: Node<"vec2">,
  center: Node<"vec2">,
  size: number | Node<"float">,
): Node<"float"> {
  if (typeof size !== "number") {
    const sz = size as unknown as ReturnType<typeof float>;
    return smoothstep(
      sz.mul(0.5).sub(1),
      sz.mul(0.5).sub(9).max(sz.mul(0.3)),
      distance(xz, center),
    ) as unknown as Node<"float">;
  }
  const fadeIn = size / 2 - 1;
  const fadeOut = Math.max(size / 2 - 9, size * 0.3);
  return smoothstep(
    fadeIn,
    fadeOut,
    distance(xz, center),
  ) as unknown as Node<"float">;
}

/** Which 160 m square a cell belongs to, folded to 0..15 (stored with the cell). */
export const grassKey = (cx: number, cz: number) =>
  (Math.floor(cx / MAP) & 3) + 4 * (Math.floor(cz / MAP) & 3);

const wrapBlock = (i: number) => ((i % HALF) + HALF) % HALF;

/** The ground as it is drawn, for the grass to stand on. */
export interface DrawnGround {
  /** Up component of the normal at a spot, or null while there is no ground. */
  normalY(x: number, z: number): number | null;
  height(x: number, z: number): number;
  /** Goes up when new ground is there. */
  readonly built?: number;
}

export class Grass {
  readonly mesh: Mesh;
  /** Width of the field, in metres. */
  readonly size: number;
  /** Width of the field, for the floor's shading under it. */
  readonly fieldSize: UniformNode<"float", number>;
  /** Metres to a cell, to the whole map, and to a block of 2 x 2 cells: four heights, one look. */
  private readonly cell: number;
  private readonly span: number;
  private readonly block: number;
  /** Field centre (x, z). Uniform in the render group: refreshed every render. */
  readonly center: UniformNode<"vec2", Vector2>;
  /** The camera's forward direction on the ground, and tan of half its horizontal field of view. */
  private readonly viewFwd = uniform(new Vector2(0, 1)).setGroup(renderGroup);
  private readonly viewTan = uniform(1).setGroup(renderGroup);
  get blades(): number {
    return (this.mesh.geometry.getAttribute("position").count / 3) | 0;
  }
  private readonly map: DataTexture;
  /** Half floats: R = whole metres of height, G = grass, B = rest of the height, A = key. */
  readonly data: Uint16Array;
  /** The blades' colour on each cell, and their height (as a share of GRASS_TALLEST) in alpha. */
  private readonly looks = new Uint8Array(MAP * MAP * 4);
  private readonly lookMap: DataTexture;
  /** The block of 2 x 2 cells (1 m) each part of the map holds, or NaN. The map is filled a block at a time. */
  private readonly heldX = new Float64Array(HALF * HALF).fill(Number.NaN);
  private readonly heldZ = new Float64Array(HALF * HALF).fill(Number.NaN);
  /** Blocks waiting to be baked, nearest first. */
  private queue: [number, number][] = [];
  /** Blocks whose ground wasn't there when their turn came, and how much ground there was then. */
  private waiting: [number, number][] = [];
  private seen = 0;
  private wx0 = Number.NaN;
  private wz0 = Number.NaN;
  private uploadPending = false;
  private readonly half: number;
  private readonly ground: DrawnGround;
  private readonly cleared: (x: number, z: number) => boolean;

  constructor(
    private readonly world: World,
    group: Group,
    opts: GrassOptions,
  ) {
    this.cleared = opts.cleared ?? (() => false);
    this.ground = opts.ground ?? { normalY: (x, z) => world.normalY(x, z, 0.8), height: (x, z) => world.height(x, z) };
    this.center = opts.center ?? uniform(new Vector2()).setGroup(renderGroup);
    this.cell = opts.cell ?? CELL;
    this.span = MAP * this.cell;
    this.block = this.cell * 2;
    this.size = Math.min(opts.size, this.span - 4);
    this.half = this.size / 2 + this.block;
    this.fieldSize = opts.fieldSize ?? uniform(this.size).setGroup(renderGroup);

    this.data = new Uint16Array(MAP * MAP * 4);
    this.map = new DataTexture(this.data, MAP, MAP, RGBAFormat, HalfFloatType);
    this.map.wrapS = RepeatWrapping;
    this.map.wrapT = RepeatWrapping;
    this.map.minFilter = LinearFilter;
    this.map.magFilter = LinearFilter;
    this.map.generateMipmaps = false;
    // Key 255 matches nothing, so nothing shows before the first bake.
    for (let i = 0; i < MAP * MAP; i++) this.data[i * 4 + 3] = NONE;
    this.map.needsUpdate = true;

    this.lookMap = new DataTexture(this.looks, MAP, MAP);
    this.lookMap.wrapS = RepeatWrapping;
    this.lookMap.wrapT = RepeatWrapping;
    this.lookMap.needsUpdate = true;

    this.mesh = this.field(this.size, opts.subdivisions, opts);
    group.add(this.mesh);
  }

  /** One field of blades: `size` metres wide, `n` blades a side. */
  private field(size: number, n: number, opts: GrassOptions): Mesh {
    const bladeFor = opts.bladeFor ?? size;
    const SPAN = this.span;
    const CELL = this.cell;
    // --- his setGeometry: a jittered grid, three vertices per blade, all at the blade's centre.
    const frag = size / n;
    const position = new Float32Array(n * n * 3 * 2);
    const heightRandomness = new Float32Array(n * n * 3);
    let k = 0;
    for (let iX = 0; iX < n; iX++) {
      const fx = (iX / n - 0.5) * size + frag * 0.5;
      for (let iZ = 0; iZ < n; iZ++) {
        const fz = (iZ / n - 0.5) * size + frag * 0.5;
        // He uses Math.random(); a hash keeps the field the same on every load.
        const px = fx + (hash2(iX, iZ, 11) - 0.5) * frag;
        const pz = fz + (hash2(iX, iZ, 12) - 0.5) * frag;
        position.set([px, pz, px, pz, px, pz], k * 6);
        heightRandomness.set(
          [
            // Now and then a blade stands well above the rest (ours).
            hash2(iX, iZ, 13) + (hash2(iX, iZ, 16) > 0.94 ? 0.7 : 0),
            hash2(iX, iZ, 14),
            hash2(iX, iZ, 15),
          ],
          k * 3,
        );
        k++;
      }
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(position, 2));
    geo.setAttribute(
      "heightRandomness",
      new BufferAttribute(heightRandomness, 1),
    );
    // The position attribute is 2D, so three cannot work out bounds itself. The field moves; it is never culled.
    geo.boundingSphere = new Sphere(new Vector3(), 1e6);
    geo.boundingBox = new Box3(
      new Vector3(-1e6, -1e6, -1e6),
      new Vector3(1e6, 1e6, 1e6),
    );

    // --- his setMaterial
    // Blade size from his formula, always for the near field's size, so the
    // wide field keeps the same blades (his formula would make them huge).
    const surfaceOverflow = Math.max(0, bladeFor * bladeFor - 2000) / 2000;
    const bladeWidth = 0.1 * (1 + surfaceOverflow * 0.5) * (opts.broad ?? 1);
    const bladeHeight = 0.6 * (1 + surfaceOverflow * 0.5);
    const bladeHeightRandomness = 0.6;
    const sizeU = float(size);

    const vertexLoopIndex = varying(vertexIndex.toFloat().mod(3));
    const tipness = varying(step(vertexLoopIndex, 0.5));
    const grassAmount = varying(float(0));
    const bladeColor = varyingProperty("vec3", "vBladeColor");

    const mat = defaultMaterial(opts.shading, {
      // Ours: straw-coloured in autumn, white under snow (both from the seasons job).
      colorNode: mix(
        mix(bladeColor, color("#c99a3a"), leafAutumn.mul(0.55)),
        vec3(0.9, 0.93, 0.98),
        frost.mul(0.9),
      ) as unknown as Node<"vec3">,
      normalNode: vec3(0, 1, 0) as unknown as Node<"vec3">,
      lightBounce: false,
      shadowNode: tipness
        .oneMinus()
        .mul(grassAmount) as unknown as Node<"float">,
    });

    const map = this.map;
    const lookMap = this.lookMap;
    const center = this.center;
    const viewFwd = this.viewFwd;
    const viewTan = this.viewTan;
    mat.positionNode = Fn(() => {
      // Wrap around the centre (his).
      const p = attribute("position", "vec2");
      const halfSize = sizeU.mul(0.5);
      const lx = mod(p.x.sub(center.x).add(halfSize), sizeU).sub(halfSize);
      const lz = mod(p.y.sub(center.y).add(halfSize), sizeU).sub(halfSize);
      const xz = vec2(lx, lz).add(center).toVar();

      // Ours: skip the work for blades that cannot show. Nearly half the
      // square is past the round fade (those blades were already hidden by
      // the threshold at the end), and about a third is behind the camera or
      // off the sides. Those collapse to one point before any texture read,
      // so nothing on screen changes. The side test is loose on purpose
      // (camera tilt, hills under the camera, blades leaning in).
      const fade = grassFieldFade(xz, center, size).toVar();
      // Ours: the wide ring starts where the near one thins out.
      if (opts.inner) fade.mulAssign(smoothstep(opts.inner - 9, opts.inner - 1, distance(xz, center)));
      const rel = xz.sub(vec2(cameraPosition.x, cameraPosition.z));
      const ahead = rel.dot(viewFwd);
      const side = abs(rel.x.mul(viewFwd.y).sub(rel.y.mul(viewFwd.x)));
      const shows = fade
        .greaterThan(GRASS_SHOW_MIN)
        .and(ahead.greaterThan(-GRASS_VIEW_SLACK))
        .and(side.lessThan(ahead.add(GRASS_VIEW_SLACK).mul(viewTan).mul(1.15).add(1)));
      const out = vec3(xz.x, -10000, xz.y).toVar();
      grassAmount.assign(0);
      If(shows, () => {

      // Our ground map: height, grass amount, and whether the cell is baked for this square.
      const ground = texture(map, xz.div(SPAN)).toVar();
      // The height above is filtered from the 2 x 2 cells around the blade, so
      // all four must be baked for this square. A neighbour still holding a
      // cell from another square (160 m away, at another height) would pull the
      // blade up into the sky until the job reached it.
      // Inside one 160 m square all four cells share one key, so the filtered
      // key we already read equals it only when all four are baked (an
      // unbaked cell holds 255, a stale one another key). Only blades on the
      // square's last row or column, where two keys meet, read the four cells
      // one by one. That is 1 texture read a blade instead of 5.
      const base = floor(xz.div(CELL).sub(0.5));
      const keyOf = (c: Node<"vec2">) =>
        mod(floor(c.x.div(MAP)), 4).add(mod(floor(c.y.div(MAP)), 4).mul(4));
      const valid = step(abs(ground.a.sub(keyOf(base))), GRASS_KEY_TOLERANCE).toVar();
      const local = mod(base, MAP);
      If(local.x.greaterThan(MAP - 1.5).or(local.y.greaterThan(MAP - 1.5)), () => {
        const bakedHere = (dx: number, dz: number) => {
          const c = base.add(vec2(dx, dz));
          const stored = texture(map, c.add(0.5).div(MAP)).a;
          return step(abs(stored.sub(keyOf(c))), 0.5);
        };
        valid.assign(
          bakedHere(0, 0)
            .mul(bakedHere(1, 0))
            .mul(bakedHere(0, 1))
            .mul(bakedHere(1, 1)),
        );
      });
      const grass = ground.g
        .mul(valid)
        .mul(fade)
        .toVar();
      const looks = texture(lookMap, xz.div(SPAN)).toVar();
      // Ours: here and there a patch in a second colour, a little warmer and lighter,
      // so a wide field is not one flat sheet. Read far off the height's own place, or tall would mean light.
      const patch = smoothstep(0.52, 0.72, texture(opts.perlin, xz.mul(0.0173).add(0.31)).r);
      bladeColor.assign(looks.rgb.mul(mix(vec3(1, 1, 1), vec3(1.3, 1.16, 0.86), patch)));
      // Tall stands bow down between the camera and the jeep, so they never hide it.
      const away = distance(vec3(xz.x, ground.r.add(ground.b), xz.y), cameraPosition);
      const tall = min(looks.a.mul(GRASS_TALLEST), smoothstep(6, 13, away).mul(GRASS_TALLEST).add(0.9));
      // His terrainNode: the grass lies down where the wheels went.
      if (opts.tracks) grass.mulAssign(opts.tracks(xz).oneMinus());
      grassAmount.assign(grass);
      const worldPosition = vec3(
        xz.x,
        ground.r.add(ground.b).sub(0.04),
        xz.y,
      ).toVar();

      // Height (his).
      const heightVariation = texture(opts.perlin, xz.mul(0.0321)).r.add(0.5);
      const free = float(bladeHeight)
        .mul(
          attribute("heightRandomness", "float")
            .mul(bladeHeightRandomness)
            .add(1 - bladeHeightRandomness),
        )
        .mul(heightVariation)
        .mul(grass)
        .mul(tall) as unknown as Node<"float">;
      const height = (
        opts.mask ? opts.mask.limit(worldPosition as unknown as Node<"vec3">, free) : free
      ).toVar();

      // Shape (his): tip (0, 1), left (1, 0), right (-1, 0), picked by vertex index.
      const shapeX = vertexLoopIndex
        .mul(float(5).sub(vertexLoopIndex.mul(3)))
        .mul(0.5);
      const shape = vec3(
        shapeX.mul(bladeWidth).mul(grass).mul(tall.mul(0.3).add(0.7)),
        tipness.mul(height),
        0,
      );
      const vertexPosition = worldPosition.add(shape).toVar();

      // Face the camera (his).
      const angleToCamera = atan(
        worldPosition.z.sub(cameraPosition.z),
        worldPosition.x.sub(cameraPosition.x),
      ).add(-Math.PI * 0.5);
      vertexPosition.xz.assign(
        rotateUV(vertexPosition.xz, angleToCamera, worldPosition.xz),
      );

      // Wind (his).
      const wind = opts.wind
        .offset(worldPosition.xz)
        .mul(tipness)
        .mul(height)
        .mul(2);
      vertexPosition.x.addAssign(wind.x);
      vertexPosition.z.addAssign(wind.y);

      // Hide blades with too little grass (his threshold), by moving them under the hill.
      vertexPosition.y.addAssign(step(grass.sub(0.4), 0.1).mul(-1000));
      out.assign(vertexPosition);
      });
      return out;
    })();

    const mesh = new Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    // Main view only: the minimap is drawn from 300 m up.
    mesh.layers.set(1);
    return mesh;
  }


  /** Every frame, after the camera moved: what the blade culling needs. */
  view(camera: PerspectiveCamera): void {
    const e = camera.matrixWorld.elements;
    // Camera looks down its -z axis.
    const fx = -e[8]!;
    const fz = -e[10]!;
    const len = Math.hypot(fx, fz);
    if (len > 1e-3) this.viewFwd.value.set(fx / len, fz / len);
    else this.viewFwd.value.set(0, 0);
    const tanY = Math.tan(((camera.fov / 2) * Math.PI) / 180);
    // Looking straight down there is no forward on the ground: keep every blade.
    this.viewTan.value = len > 1e-3 ? (tanY * camera.aspect) / len : 1e6;
  }

  /** Every frame: move the field and queue the ground that came into range. */
  focusOn(x: number, z: number): void {
    const { block: BLOCK } = this;
    this.center.value.set(x, z);
    const x0 = Math.floor((x - this.half) / BLOCK);
    const z0 = Math.floor((z - this.half) / BLOCK);
    if (x0 === this.wx0 && z0 === this.wz0) return;
    const w = Math.ceil((2 * this.half) / BLOCK) + 1;
    const inside = (i: number, j: number) => i >= x0 && i < x0 + w && j >= z0 && j < z0 + w;
    const fresh = !(Math.abs(x0 - this.wx0) < w && Math.abs(z0 - this.wz0) < w);
    this.queue = fresh ? [] : this.queue.filter(([i, j]) => inside(i, j));
    this.waiting = fresh ? [] : this.waiting.filter(([i, j]) => inside(i, j));
    if (fresh) for (let b = 0; b < HALF * HALF; b++) if (!inside(this.heldX[b]!, this.heldZ[b]!)) this.forget(b);
    const added: [number, number][] = [];
    for (let j = z0; j < z0 + w; j++) {
      // Only the strips that entered the window need a look.
      const rowNew = fresh || j < this.wz0 || j >= this.wz0 + w;
      for (let i = x0; i < x0 + w; i++) {
        if (!rowNew && i >= this.wx0 && i < this.wx0 + w) continue;
        const b = wrapBlock(j) * HALF + wrapBlock(i);
        if (this.heldX[b] === i && this.heldZ[b] === j) continue;
        this.forget(b);
        added.push([i, j]);
      }
    }
    this.wx0 = x0;
    this.wz0 = z0;
    if (!added.length) return;
    const cx = x / BLOCK;
    const cz = z / BLOCK;
    const away = ([i, j]: [number, number]) => (i - cx) ** 2 + (j - cz) ** 2;
    added.sort((a, b) => away(a) - away(b));
    // New strips lie at the edge, so after what already waits they are still about nearest first.
    this.queue = this.queue.concat(added);
  }

  /**
   * Blanks a block that is to hold another place. Keys repeat every 640 m, so
   * left alone, old ground could pass for new and hold grass up in the sky.
   */
  private forget(b: number): void {
    if (Number.isNaN(this.heldX[b]!)) return;
    this.heldX[b] = this.heldZ[b] = Number.NaN;
    const t = Math.floor(b / HALF) * 2 * MAP + (b % HALF) * 2;
    for (const c of [t, t + 1, t + MAP, t + MAP + 1]) this.data[c * 4 + 3] = NONE;
    this.uploadPending = true;
  }

  /** Batches of ground waiting to be baked. */
  get pending(): number {
    return Math.ceil((this.queue.length + this.waiting.length) / BATCH);
  }

  /** Whether a run would get anything done now. */
  get ready(): boolean {
    return this.queue.length > 0 || (this.waiting.length > 0 && this.ground.built !== this.seen);
  }

  /** The "grass" job: bakes up to `count` batches of ground, nearest first, for at most about `ms`. */
  layout(count: number, ms = Infinity): number {
    if (this.ground.built !== this.seen) {
      this.seen = this.ground.built ?? 0;
      this.queue = this.waiting.concat(this.queue);
      this.waiting = [];
    }
    const most = Math.min(this.queue.length, count * BATCH);
    const end = performance.now() + ms;
    let n = 0;
    let done = 0;
    for (; n < most; n++) {
      if (n % 32 === 31 && performance.now() > end) break;
      const [i, j] = this.queue[n]!;
      // No ground there yet: nothing for the grass to stand on.
      if (this.bake(i, j)) done++;
      else this.waiting.push(this.queue[n]!);
    }
    this.queue.splice(0, n);
    if (done > 0) this.uploadPending = true;
    return Math.ceil(done / BATCH);
  }

  /** Measures one block: four heights, and what grows in the middle. False when its ground isn't there. */
  private bake(i: number, j: number): boolean {
    const x = (i + 0.5) * this.block;
    const z = (j + 0.5) * this.block;
    const { world, data: d, looks, cell: CELL } = this;
    const up = this.ground.normalY(x, z);
    if (up === null) return false;
    const grass = DataUtils.toHalfFloat(isGrassy(world.ground(x, z, up)) && !this.cleared(x, z) ? 1 : 0);
    const look = world.grass(x, z);
    const key = DataUtils.toHalfFloat(grassKey(i * 2, j * 2));
    for (let dj = 0; dj < 2; dj++) {
      for (let di = 0; di < 2; di++) {
        const t = (wrapBlock(j) * 2 + dj) * MAP + wrapBlock(i) * 2 + di;
        const h = this.ground.height((i * 2 + di + 0.5) * CELL, (j * 2 + dj + 0.5) * CELL);
        const whole = Math.floor(h);
        d[t * 4] = DataUtils.toHalfFloat(whole);
        d[t * 4 + 1] = grass;
        d[t * 4 + 2] = DataUtils.toHalfFloat(h - whole);
        d[t * 4 + 3] = key;
        for (let c = 0; c < 3; c++) looks[t * 4 + c] = look.colour[c]! * 255;
        looks[t * 4 + 3] = (look.height / GRASS_TALLEST) * 255;
      }
    }
    const b = wrapBlock(j) * HALF + wrapBlock(i);
    this.heldX[b] = i;
    this.heldZ[b] = j;
    return true;
  }

  /** Sets the grass that already stands on a square of ground (from its corner, `side` metres wide) at its height now. */
  restand(x: number, z: number, side: number): void {
    const { block, cell, data: d } = this;
    for (let j = Math.max(this.wz0, Math.floor(z / block)); j * block < z + side; j++) {
      if (j >= this.wz0 + HALF) break;
      for (let i = Math.max(this.wx0, Math.floor(x / block)); i * block < x + side; i++) {
        if (i >= this.wx0 + HALF) break;
        const b = wrapBlock(j) * HALF + wrapBlock(i);
        if (this.heldX[b] !== i || this.heldZ[b] !== j) continue;
        for (let k = 0; k < 4; k++) {
          const [di, dj] = [k & 1, k >> 1];
          const h = this.ground.height((i * 2 + di + 0.5) * cell, (j * 2 + dj + 0.5) * cell);
          const t = (wrapBlock(j) * 2 + dj) * MAP + wrapBlock(i) * 2 + di;
          d[t * 4] = DataUtils.toHalfFloat(Math.floor(h));
          d[t * 4 + 2] = DataUtils.toHalfFloat(h - Math.floor(h));
        }
        this.uploadPending = true;
      }
    }
  }

  /** Uploads the ground map if any cell changed. */
  flush(): void {
    if (!this.uploadPending) return;
    this.map.needsUpdate = true;
    this.lookMap.needsUpdate = true;
    this.uploadPending = false;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as { dispose(): void }).dispose();
    this.map.dispose();
    this.lookMap.dispose();
  }
}

export interface RingSizes {
  /** Widths of the two fields (m), and blades along a side of each. */
  near: number;
  nearBlades: number;
  far: number;
  farBlades: number;
}

/** The two fields of grass as one, on their leash. */
export class GrassRings {
  private readonly near: Grass;
  private readonly far: Grass;
  private x = Number.NaN;
  private z = Number.NaN;

  constructor(world: World, group: Group, sizes: RingSizes, opts: Omit<GrassOptions, "size" | "subdivisions" | "cell" | "inner" | "broad">) {
    this.near = new Grass(world, group, { ...opts, size: sizes.near, subdivisions: sizes.nearBlades, fieldSize: undefined });
    this.far = new Grass(world, group, {
      ...opts,
      size: sizes.far,
      subdivisions: sizes.farBlades,
      cell: 0.8,
      inner: sizes.near / 2,
      broad: 1.9,
    });
  }

  /** Every frame. The middle only moves when the jeep pulls it along. */
  follow(x: number, z: number): void {
    const dx = x - this.x;
    const dz = z - this.z;
    const d = Math.hypot(dx, dz);
    if (d <= LEASH) return;
    const k = Number.isNaN(d) ? 0 : LEASH / d;
    this.x = k ? x - dx * k : x;
    this.z = k ? z - dz * k : z;
    this.near.focusOn(this.x, this.z);
    this.far.focusOn(this.x, this.z);
    // At once, so grass never stands at the height of ground it has left.
    this.flush();
  }

  view(camera: PerspectiveCamera): void {
    this.near.view(camera);
    this.far.view(camera);
  }

  get ready(): boolean {
    return this.near.ready || this.far.ready;
  }

  get pending(): number {
    return this.near.pending + this.far.pending;
  }

  /** The "grass" job: for at most about `ms`, the near field first. */
  layout(ms = Infinity): void {
    const end = performance.now() + ms;
    this.near.layout(Infinity, ms);
    const left = end - performance.now();
    if (left > 0) this.far.layout(Infinity, left);
    this.flush();
  }

  /** The ground on this square is drawn differently now. */
  restand(x: number, z: number, side: number): void {
    this.near.restand(x, z, side);
    this.far.restand(x, z, side);
    this.flush();
  }

  flush(): void {
    this.near.flush();
    this.far.flush();
  }

  dispose(): void {
    this.near.dispose();
    this.far.dispose();
  }
}
