/**
 * "Hill road": an endless hilly world with a jeep on a winding dirt road.
 * Everything that changes as the jeep moves is a scheduler job:
 *
 *   terrain  CPU  builds the 64 m ground chunks coming into range (nearest first)
 *   props    CPU  scatters trees, bushes, rocks, flowers and the kit (basalt, fences, lamps...) on new chunks
 *   grass    CPU  lays out the grass tiles around the jeep
 *   tracks   GPU  draws where the wheels went, so the grass lies down there (Bruno's)
 *   dust     CPU  moves the dust puffs behind the wheels and, at night, the fireflies
 *   leaves   CPU  moves the fallen leaves that are in the air
 *   sky      GPU  repaints the sky panorama (drifting clouds, day and night colours)
 *   minimap  GPU  draws the top-down map in the corner
 *   bloom    GPU  blurs the brightest parts of last frame into a glow
 *   draw     GPU  (mandatory) draws the frame and the final composite
 *
 * The CPU jobs only have work some of the time, so they use the core's
 * `hasWork`: with nothing to do they wait in BLOCKED like a process waiting
 * on I/O, and do not age. A starved job shows: chunks pop in late, trees
 * appear after the ground, clouds and the minimap freeze, dust hangs.
 */
import { backendName, gpuIdle, renderPass, type Layer, type SceneJob } from "./stage";
import {
  DirectionalLight,
  Group,
  HalfFloatType,
  HemisphereLight,
  MathUtils,
  NeutralToneMapping,
  OrthographicCamera,
  PCFShadowMap,
  PerspectiveCamera,
  RenderTarget,
  Scene,
  Vector2,
  Vector3,
  WebGPURenderer,
  type Node,
} from "three/webgpu";
import { heedStill } from "./still";
import {
  attribute,
  color,
  fog,
  max,
  mix,
  normalWorld,
  positionWorld,
  renderGroup,
  smoothstep,
  texture,
  uniform,
  vec3,
} from "three/tsl";
import { ChunkField, CHUNK_SIZE, NEAR_SEGMENTS, type Chunk } from "./chunks";
import { createBloom } from "./bloom";
import { createComposite } from "./composite";
import { createLoad } from "./load";
import { DayCycle, type TimeName } from "./daycycle";
import { Dust } from "./dust";
import { Fireflies } from "./fireflies";
import { GrassRings, grassFieldFade } from "./grass";
import { Gates } from "./gates";
import { Headlights } from "./headlights";
import { JeepDetails, SIGN, Signaller } from "../vehicle/details";
import { JeepModel } from "./jeep";
import { OtherJeeps } from "./other-jeeps";
import { PALETTE, linear } from "./palette";
import {
  JOB_COLORS,
  JOB_COST_HINTS,
  JOB_PRIORITIES,
  type JobName,
} from "./plan";
import { Props } from "./props";
import { Landmarks } from "./landmarks";
import { FarLand } from "./farland";
import { PoolView } from "./instance-pool";
import { CavePowers } from "../effects/cave-powers";
import { CaveField } from "./cave-field";
import { SiteField } from "./site-field";
import { Castles } from "./castles";
import { Decals, markKind } from "./decals";
import { SnowCover } from "./snow";
import { SeasonClock, SEASON_LENGTH, type SeasonName } from "./seasons";
import { RAMP_STEP, rampLift, rampZ, SPEED_LIMIT_KMH } from "./road";
import {
  MAIN_VIEW_LAYER,
  MAP_LAYER,
  defaultMaterial,
  perlinTexture,
  type ShadingContext,
} from "./foliage";
import { QUALITY, type Quality } from "./quality";
import { readModels } from "./models";
import { file } from "./files";
import type { Object3D } from "three/webgpu";
import { Rise } from "./rise";
import { Loading, nextFrame } from "../loading";
import { createSky } from "./sky";
import { GrassMask } from "./grass-mask";
import { Track, Tracks } from "./tracks";
import { Boost } from "./boost";
import { BOARDS, Boards, type NearBoard } from "./boards";
import { decodePng } from "./png";
import { World } from "./terrain";
import { Rings, waterMaterial } from "./water";
import { onApron } from "./kit";
import { PowerLine } from "./power-line";
import { Autopilot, Vehicle, WHEELS, type DriveInput } from "../vehicle";
import { WeatherClock, remapClamp, weatherLabel, type WeatherName } from "./weather";
import { Fog } from "./fog";
import { Lightnings, RainLines } from "./weatherfx";

export {
  JOB_COLORS,
  JOB_COST_HINTS,
  JOB_PRIORITIES,
  JOB_NAMES,
  JOB_LABELS,
  JOB_KIND,
  JOB_EFFECTS,
  BURSTY,
  type JobName,
} from "./plan";
export {
  QUALITY,
  QUALITY_ORDER,
  isQualityName,
  type Quality,
  type QualityName,
} from "./quality";
import { gpuInfo, type GpuInfo } from "./gpuinfo";
export type { GpuInfo } from "./gpuinfo";
export type { DriveInput } from "../vehicle";
export { TIMES, DAY_LENGTH, type TimeName } from "./daycycle";

export { HEAVY_JOBS, type HeavyJob } from "./plan";
export { BOARDS, type NearBoard } from "./boards";
export { WEATHER_NAMES, type WeatherName } from "./weather";
export { SEASON_NAMES, type SeasonName } from "./seasons";
import { type HeavyJob } from "./plan";
import { SlowMotion } from "../effects/slow-motion";
import { Explosions } from "../effects/explosions";
import { Bombs, type Blast } from "../effects/bombs";
import { CastleTraps } from "../effects/castle-traps";
import { trapSparks } from "../effects/trap-sparks";
import { bombGeometry } from "../effects/bomb-shapes";
import { Leaves } from "../effects/leaves";
import { WindLines } from "../effects/wind-lines";
import { mixAir, mixColour } from "../world/biomes";
import { BOMBS } from "../world/bombs";
import { CatapultField } from "../effects/catapults";
import { Tornado } from "../effects/tornado";
import { Toys } from "../effects/toys";
import { FriendBodies } from "../physics/friends";
import { MASS } from "../vehicle/vehicle";
import { Balloon } from "./balloon";
import { LocalWeather } from "../world/climate";
import { sheen, type WetLook } from "./wet";
import type { SoundState } from "../audio/jeep-sound";
import { AirScore, type AirView } from "./airscore";
import type { Orbit } from "../input/look";
import { RAPIER, loadRapier } from "../physics/rapier";

/** Frames the minimap has waited for its turn at which it starts to grey out, and is fully grey. */
export const STALE_FROM_FRAMES = 12;
export const STALE_FULL_FRAMES = 90;

export interface DemoOptions {
  /** Use three's WebGL 2 backend even if WebGPU is there. Default false. */
  forceWebGL?: boolean;
  /** Quality tier. Default "medium". */
  quality?: Quality;
  /** The screen's devicePixelRatio. Pass it in a worker, which has none. */
  devicePixelRatio?: number;
  /** Starting pressure. Default 1. */
  pressure?: number;
  /** World seed. Default 1337. */
  seed?: number;
  /** Start with the jeep driving itself. Default true. */
  autopilot?: boolean;
  /** Where along the road the jeep starts (m). Default 0. */
  startZ?: number;
  /** Or where on the map. */
  start?: { x: number; z: number; heading: number };
  /** Hears how far the loading is, and can stop it. */
  loading?: Loading;
  /** Time of day to start at: a name or 0..1. Default "day". */
  time?: TimeName | number;
  /** False: the time of day stays where it starts. Default true. */
  dayCycle?: boolean;
  /** Weather to start with ("auto" follows its own script). Default "auto". */
  weather?: WeatherName;
  /** Seconds into the weather script to start at. Default 0 (clear). */
  weatherStart?: number;
  /** Season to start in and hold ("auto" runs the year). Default auto, from mid summer. */
  season?: SeasonName;
  /** Camera angle around the jeep in degrees (0 behind, 90 on its right). Default: the chase camera. */
  view?: number;
}

export interface WorldInfo {
  chunks: number;
  chunksBuilt: number;
  chunksDropped: number;
  chunksPending: number;
  props: number;
  propsOverflow: number;
  grassPending: number;
  speed: number;
  odometer: number;
  autopilot: boolean;
  /** Bruno's boost is on (Shift held, driving forward). */
  boosting: boolean;
  jeepModel: boolean;
  /** day, dusk, night or dawn. */
  timeOfDay: string;
  /** 0..1 through the day. */
  dayProgress: number;
  /** clear, cloudy, rain, storm or snow, and what picked it ("auto" or a weather). */
  weather: string;
  weatherMode: WeatherName;
  /** Seconds into the weather's own script. */
  weatherTime: number;
  /** How much rain (0..1), his lightning odds per second, strikes so far, drops looked up last run. */
  rain: number;
  lightning: number;
  strikes: number;
  rainLookups: number;
  lakesInView: number;
  /** Md's board the jeep is driving past, if any (its link goes on the page). */
  nearBoard: NearBoard | null;
  /** Season on screen, what picked it, and snow on the ground near the jeep (0..1). */
  season: string;
  seasonMode: SeasonName;
  snow: number;
  /** Landmarks built, and the last speed camera reading (km/h, over the limit). */
  landmarks: number;
  cameraKmh: number | null;
  cameraOver: boolean;
  /** Seconds ago the camera read the jeep, and gantries passed while the job was starved. */
  cameraAgo: number | null;
  camerasMissed: number;
  speedLimit: number;
  /** Mud on the jeep (0..1) and marks laid. */
  dirt: number;
  marks: number;
  /** The photo: idle, waiting (frames so far), or the size of the last one. */
  photo: "idle" | "waiting";
  photoWaited: number;
  photoSize: [number, number] | null;
}

/** Places the camera for a frame; `dt` is the time since the last one (s). */
export type Director = (camera: PerspectiveCamera, dt: number) => void;

export interface Demo {
  renderer: WebGPURenderer;
  /** The graphics chip the browser drew with, and whether it is a software renderer. */
  readonly gpu: GpuInfo;
  /** Pixels in the canvas's drawing buffer right now. */
  readonly drawPixels: number;
  /** 'WebGPU' or 'WebGL 2'. */
  readonly backend: string;
  /** Register these, in this order, with the Scheduler. */
  jobs: SceneJob[];
  /** True once the whole world around the jeep is up. Before that one can drive already, but things are still growing in. */
  readonly settled: boolean;
  /** Moves the world on by one frame. Call before the jobs. */
  advance(): void;
  /** Seconds on the scene's clock. */
  now(): number;
  camera: PerspectiveCamera;
  targets: { scene: RenderTarget; sky: RenderTarget; minimap: RenderTarget };
  resize(width: number, height: number): void;
  readonly quality: Quality;
  /** Changes the pixel ratio and the view distance at once. */
  setQuality(q: Quality): void;
  /** Dynamic resolution: a share (0.5 to 1) of the quality's pixel ratio. */
  setRenderScale(s: number): void;
  readonly renderScale: number;
  /** Simulation: extra full-screen GPU passes in the draw job, standing in for a heavier game. */
  setGpuLoad(passes: number): void;
  readonly gpuLoad: number;
  /** Keys or touch: throttle and steer in -1..1. Used while the autopilot is off. */
  setInput(input: DriveInput): void;
  /** The air-time score: this jump, the last one and the best. */
  readonly air: AirView;
  /** Big blasts slow the world down for a moment. */
  readonly slowMotion: SlowMotion;
  setAutopilot(on: boolean): void;
  /** Turns the chase camera round the jeep; zeros put it behind. */
  setLook(o: Orbit): void;
  /** The land, for maps and for planning races. */
  readonly world: World;
  /** Paints the player's jeep. */
  setPaint(hex: string): void;
  /** Friends' jeeps. */
  readonly others: OtherJeeps;
  /** Footballs and bowling. */
  readonly toys: Toys;
  /** The tornado around now, if any. */
  readonly tornado: Tornado;
  /** The pads that throw you. */
  readonly catapults: CatapultField;
  readonly caves: CaveField;
  readonly cavePowers: CavePowers;
  /** The race's next checkpoints. */
  readonly gates: Gates;
  /** Puts the jeep down anywhere, with the land there built at once. */
  teleport(x: number, z: number, heading: number): void;
  /** Puts the jeep back on the road, level with where it is. */
  backToRoad(): void;
  readonly autopilot: boolean;
  /** Hands the camera to someone else, for films: called every frame to place it, and the minimap goes. Null gives it back. */
  setDirector(d: Director | null): void;
  /** Camera angle around the jeep in degrees, or null for the chase camera. */
  setView(deg: number | null): void;
  /** Jumps to a time of day; with running false the clock stops there. */
  setTimeOfDay(t: TimeName | number, running?: boolean): void;
  /** Picks a weather, or "auto" to follow its own script again. Eases over a few seconds. */
  setWeather(w: WeatherName): void;
  /** Picks a season, or "auto" to run the year again. */
  setSeason(s: SeasonName): void;
  /**
   * Asks for a photo: a large still of the view, without the minimap. The
   * "photo" job takes it when the scheduler gets to it (lowest priority, a long job).
   */
  takePhoto(): Promise<Blob>;
  /** Makes one job do its real work N times over (1 = normal). */
  setLoad(job: HeavyJob, times: number): void;
  readonly loads: Readonly<Record<HeavyJob, number>>;
  /** While held, every frame moves the world by exactly 1/60 s (for stepping one frame at a time). */
  setHeld(on: boolean): void;
  /**
   * Hands the scene a sound player: the "audio" job feeds it every turn it
   * gets, while active() says sound is on (off during bench runs).
   */
  setSound(play: ((s: SoundState, dt: number) => void) | null, active?: () => boolean): void;
  /** What the jeep tells its friends: horn, indicators and so on (SIGN in vehicle/details.ts). */
  readonly signs: number;
  /** The jeep itself: where it is, its boost meter, its physics. */
  readonly vehicle: Vehicle;
  /** For tests and screenshots. */
  readonly debug: {
    /** Steps the car by n 1/60 s frames (the autopilot drives, boost as given) and snaps the camera to it. */
    advance(n: number, boost?: boolean): void;
    nextRamp(z: number): number | null;
    /** Sets off a blast anywhere, as if a bomb stood there. */
    blast(b: Blast): void;
    /** Fire and sparks. */
    readonly explosions: Explosions;
    /** The physics library, to add bodies of one's own to the jeep's world. */
    readonly rapier: typeof RAPIER;
  };
  info(): WorldInfo;
  dispose(): void;
}

const FOV = 55;
/** How far one can see through the mist when the game starts (m). The ground is built this far before that. */
const MIST = 70;
/** Half the width of the ground the minimap shows (m). */
const MAP_HALF = 90;
/**
 * And of its picture, which has north at the top. The composite pass turns it with the jeep and
 * slides it along every frame, so the map moves smoothly though it is drawn only now and then.
 */
const MAP_TAKEN = 126;
const MAP_SIZE = 360;
/** Drawn anew when the jeep has gone this far (m), or when it is this old (s); sooner with friends on it. */
const MAP_MOVED = 22;
const MAP_OLD = 1.2;
const MAP_OLD_TOGETHER = 0.12;

function staleAmount(frames: number): number {
  if (Number.isNaN(frames)) return 0;
  const t = Math.min(
    1,
    Math.max(
      0,
      (frames - STALE_FROM_FRAMES) / (STALE_FULL_FRAMES - STALE_FROM_FRAMES),
    ),
  );
  return t * (2 - t);
}

/** A job whose work is CPU only (plus the buffer upload it causes at draw time). */
class CpuLayer implements Layer {
  constructor(private readonly work: (timeSec: number) => void) {}
  render(_r: WebGPURenderer, timeSec: number): void {
    this.work(timeSec);
  }
}

/** A job that draws its own passes. */
class GpuLayer implements Layer {
  constructor(
    private readonly draw: (r: WebGPURenderer, timeSec: number) => void,
    private readonly compileFn: (r: WebGPURenderer) => Promise<void> = async () => {},
  ) {}
  compile(r: WebGPURenderer): Promise<void> {
    return this.compileFn(r);
  }
  render(r: WebGPURenderer, timeSec: number): void {
    this.draw(r, timeSec);
  }
}

/**
 * Builds the shaders of what is visible in `scene` right now, a little in each
 * frame. Frames can be drawn meanwhile. `among`: the scene whose lights fall on
 * it, when it is only a part of one.
 */
async function compileInto(
  r: WebGPURenderer,
  scene: Parameters<WebGPURenderer["compileAsync"]>[0],
  cam: Parameters<WebGPURenderer["compileAsync"]>[1],
  target: RenderTarget | null,
  among: Scene | null = null,
  told: (share: number) => void = () => {},
) {
  const prev = r.getRenderTarget();
  r.setRenderTarget(target);
  // Everything it needs to know is noted down before its first pause.
  const work = r.compileAsync(scene, cam, among, (e) => told(e.loaded / e.total));
  r.setRenderTarget(prev);
  try {
    await work;
  } finally {
    // three leaves its last target behind.
    r.setRenderTarget(prev);
  }
}

export async function createDemo(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  opts: DemoOptions = {},
): Promise<Demo> {
  const loading = opts.loading ?? new Loading();
  let part = 0;
  /** Between two parts of the scene: the browser's turn. */
  const beat = () => loading.beat("parts", ++part / 22);
  const jeepData = file("jeep");
  const models = Promise.all([file("plants"), file("skins"), file("town")]).then(([shapes, picture, town]) => readModels(shapes, picture, town));
  const boardPixels = file("boards").then((b) => (b ? decodePng(b) : null)).catch(() => null);

  const renderer = new WebGPURenderer({
    canvas,
    antialias: false,
    alpha: false,
      forceWebGL: opts.forceWebGL ?? false,
    powerPreference: "high-performance",
  });
  await renderer.init();
  await beat();
  heedStill(renderer);
  const gpu = gpuInfo(renderer.backend);
  let quality = opts.quality ?? QUALITY.medium;
  const dpr = opts.devicePixelRatio ?? (globalThis.devicePixelRatio || 1);
  renderer.setPixelRatio(Math.min(dpr, quality.pixelRatio));
  let renderScale = 1;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = quality.shadowMap > 0;
  renderer.shadowMap.type = PCFShadowMap;

  await loadRapier();
  await beat();
  const world = new World(opts.seed ?? 1337);
  const vehicle = new Vehicle(world);
  if (opts.start) vehicle.placeAt(opts.start.x, opts.start.z, opts.start.heading);
  else vehicle.placeOnRoad(opts.startZ ?? 0);
  await beat();
  const pilot = new Autopilot(world);
  let autopilot = opts.autopilot ?? true;
  let manual: DriveInput = { throttle: 0, steer: 0 };
  // Ours: points for air time, kept only while you drive (not the autopilot or a bench).
  const BEST_KEY = "frameslice-air-best";
  const readBest = (): number => {
    try {
      return Number(globalThis.localStorage?.getItem(BEST_KEY)) || 0;
    } catch {
      return 0;
    }
  };
  const airScore = new AirScore(readBest());

  // --- Scene ---------------------------------------------------------------
  const scene = new Scene();
  const cycle = new DayCycle();
  if (opts.time !== undefined) cycle.setTime(opts.time);
  cycle.running = opts.dayCycle ?? true;
  const fogColor = cycle.fogColor;
  // renderGroup: refreshed on every render() call. A plain uniform sits in the
  // object group, which three only refreshes when the object itself changes, so
  // static meshes (the ground chunks) kept the camera position from their first frame.
  const camPos = uniform(new Vector3()).setGroup(renderGroup);
  const haze = new Fog(cycle, quality.fog, camPos);
  const fogFactor = haze.factor;
  scene.fogNode = fog(haze.color, haze.factor);

  const hemi = new HemisphereLight(PALETTE.hemiSky, PALETTE.hemiGround, 1.25);
  scene.add(hemi);
  const sun = new DirectionalLight(PALETTE.sun, 3.6);
  sun.castShadow = quality.shadowMap > 0;
  if (sun.castShadow) {
    sun.shadow.mapSize.set(quality.shadowMap, quality.shadowMap);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -42;
    sc.right = sc.top = 42;
    sc.near = 1;
    sc.far = 320;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.05;
    // Fixed, so the shadow is the same whichever camera asks for it first.
    sc.layers.set(0);
    sc.layers.enable(MAIN_VIEW_LAYER);
  }
  scene.add(sun, sun.target);

  // Bruno's shading needs our sun direction, our fog and a ground colour for the bounce light.
  const groundTint = uniform(new Vector3(...linear(PALETTE.grassDark))).setGroup(renderGroup);
  const headlights = new Headlights();
  const shading: ShadingContext = {
    lightDir: cycle.lightDir,
    fogFactor,
    fogColor: haze.color,
    bounceColor: groundTint,
    lightColor: cycle.light,
    shadowColor: cycle.shadow,
    headlight: headlights.node,
  };
  const ground = new Group();
  // Bruno's floor (folio-2025 Floor.js): his shading, with the ground under the grass in shade.
  // Ours: only inside the grass field, so the hills beyond it read as lit grass.
  const grassCenter = uniform(new Vector2()).setGroup(renderGroup);
  const grassWidth = uniform(quality.grass.far).setGroup(renderGroup);
  // Bruno's wheel tracks (Tracks.js): one ribbon per wheel, drawn by the "tracks" job.
  const tracks = new Tracks();
  const wheelTracks = WHEELS.map(() => tracks.add(new Track(0.5)));
  const worldXZ = positionWorld.xz as unknown as Node<"vec2">;
  // His terrainNode: grass amount x (1 - tracks), so the floor goes from grass to dirt where the wheels went.
  const floorGrass = attribute("grass", "float").mul(
    tracks.node(worldXZ).oneMinus(),
  );
  // Ours: rain darkens the ground, the dirt road more than the grass (wet earth).
  const wet = uniform(0).setGroup(renderGroup);
  /** The jeep gets wet and dries faster than the ground. */
  const soaked = uniform(0).setGroup(renderGroup);
  const jeepWet: WetLook = { amount: soaked, cycle };
  const perlin = perlinTexture(64);
  // Puddles gather in patches on bare, level ground.
  const puddles = texture(perlin, worldXZ.mul(0.021)).r
    .add(texture(perlin, worldXZ.mul(0.09)).r.mul(0.35))
    .smoothstep(0.7, 0.78)
    .mul(smoothstep(0.9, 0.98, normalWorld.y))
    .mul(smoothstep(0.35, 0.8, wet));
  const floorMix = floorGrass.add(attribute("grass", "float").oneMinus());
  // Ours: snow laid per vertex by the seasons job (snow.ts), thinner in the wheel tracks.
  const floorSnow = attribute("snow", "float").mul(
    tracks.node(worldXZ).mul(0.6).oneMinus(),
  );
  const terrainMat = defaultMaterial(shading, {
    colorNode: mix(
      mix(color(0xffa94e), attribute("color", "vec3"), floorMix).mul(
        wet.mul(mix(0.42, 0.18, floorMix.clamp(0, 1))).oneMinus(),
      ).mul(puddles.mul(0.6).oneMinus()),
      vec3(0.9, 0.93, 0.98),
      floorSnow,
    ) as unknown as Node<"vec3">,
    lightBounce: false,
    // Wet earth shines a little, puddles like glass; rings where drops land would cost more than they show.
    finish: (lit, normal) => {
      const bare = floorGrass.mul(0.75).oneMinus().mul(floorSnow.oneMinus());
      const flat = mix(normal, vec3(0, 1, 0), puddles).normalize();
      return sheen(lit, flat as unknown as Node<"vec3">, bare.mul(max(wet.mul(0.14), puddles)) as unknown as Node<"float">, cycle, 0.24);
    },
    // Darkest under the thick grass near by, lighter where the blades stand further apart.
    shadowNode: floorGrass.mul(
      grassFieldFade(worldXZ, grassCenter, grassWidth).mul(0.45)
        .add(smoothstep(quality.grass.near * 0.5, quality.grass.near * 0.15, worldXZ.distance(grassCenter)).mul(0.4)),
    ) as unknown as Node<"float">,
  });
  scene.add(ground);
  await beat();
  const field = new ChunkField(
    world,
    ground,
    terrainMat,
    quality.radius,
    quality.segments,
    NEAR_SEGMENTS,
  );

  // Mountains far away, in tiles that get coarser with distance.
  const farLand = new FarLand(world, ground, shading, quality.fog);

  const propsGroup = new Group();
  scene.add(propsGroup);
  const maxChunks = Math.ceil(Math.PI * (quality.radius + 1.6) ** 2) + 6;
  const plants = await models;
  await beat();
  const props = new Props(world, propsGroup, {
    models: plants,
    later: true,
    maxChunks,
    density: quality.density,
    shadows: quality.shadowMap > 0,
    shading,
    night: cycle.night,
    addSolid: (s) => vehicle.physics.addSolid(s),
  });
  await beat();
  const landmarks = new Landmarks(world, props.kit, propsGroup, cycle.night, (s) =>
    vehicle.physics.addSolid(s),
  );
  const sites = new SiteField(world, props.kit, (s) =>
    vehicle.physics.addSolid(s),
  );
  const poolView = new PoolView(quality.smallest);
  field.onDrop = (c) => {
    sites.release(c);
    props.release(c);
    landmarks.release(c);
  };
  /** How high the built ramps stand over the ground. */
  const lift = (x: number, z: number) =>
    rampLift(world, x, z, (i) => landmarks.liveRamps.has(i));
  const decals = new Decals(propsGroup);
  const snowCover = new SnowCover(world);
  field.onBuild = (c) => snowCover.born(c, seasons.state.snow);
  const posters = await boardPixels;
  await beat();
  const boards = new Boards(
    world,
    propsGroup,
    shading,
    cycle.night,
    posters,
    quality.shadowMap > 0,
    (s) => vehicle.physics.addSolid(s),
  );
  await beat();
  const powerLine = new PowerLine(world, propsGroup, shading, quality.shadowMap > 0, (s) => vehicle.physics.addSolid(s));
  /** Rings the jeep makes in lakes. */
  const rings = new Rings();
  const water = waterMaterial({
    fine: quality.name !== "low",
    rings,
    cycle,
    perlin: props.foliage.perlin,
    time: props.foliage.wind.localTime,
    fogFactor,
    fogColor: haze.color,
  });
  field.waterMaterial = water;

  await beat();
  // Our jeep, and the friend's that is closest.
  const grassMask = new GrassMask(2);
  const grass = new GrassRings(world, scene as unknown as Group, quality.grass, {
    bladeFor: quality.grass.bladeFor,
    fieldSize: grassWidth,
    ground: field,
    cleared: (x, z) => onApron(world, x, z, CHUNK_SIZE, quality.density),
    shading,
    wind: props.foliage.wind,
    perlin: props.foliage.perlin,
    center: grassCenter,
    tracks: (xz) => tracks.node(xz),
    mask: grassMask,
  });
  field.onSwap = (c) => {
    snowCover.born(c, c.snow);
    grass.restand(c.cx * CHUNK_SIZE, c.cz * CHUNK_SIZE, CHUNK_SIZE);
  };
  await beat();
  const dust = new Dust(scene as unknown as Group);
  const fireflies = new Fireflies(
    world,
    scene as unknown as Group,
    cycle.night,
    quality.radius >= 3 ? 140 : 90,
  );
  // Its own lamps light what is around it, not itself.
  // Under the ground the jeep is lit by what the cave is lit by.
  const underLight = uniform(new Vector3()).setGroup(renderGroup);
  const underness = uniform(0).setGroup(renderGroup);
  const jeepShading: ShadingContext = {
    ...shading,
    lightColor: mix(cycle.light, underLight, underness) as unknown as Node<"vec3">,
    shadowColor: mix(cycle.shadow, underLight.mul(0.45), underness) as unknown as Node<"vec3">,
  };
  const jeepFile = await jeepData;
  await beat();
  const jeep = new JeepModel(jeepFile, { ...jeepShading, headlight: undefined }, jeepWet);
  scene.add(jeep.root);
  grassMask.add(jeep.body);
  let masked: JeepModel | null = null;
  const details = new JeepDetails();
  const signaller = new Signaller();
  /** What every jeep's lamps and wipers go by. */
  const air = { dark: 0, rain: 0 };
  await beat();
  const others = new OtherJeeps(scene, jeepFile, jeepShading, jeepWet);
  const gates = new Gates(scene, world);
  const boost = new Boost(scene as unknown as Group);
  const _boostTarget = new Vector3();

  await beat();
  const sky = createSky(cycle, haze.color, props.foliage.perlin);
  scene.add(sky.dome);

  // The weather, on its own clock (see weather.ts and weatherfx.ts).
  const weather = new WeatherClock(opts.weatherStart ?? 0);
  if (opts.weather && opts.weather !== "auto") weather.set(opts.weather, true);
  const SEASON_START: Record<Exclude<SeasonName, "auto">, number> = {
    spring: 0.125,
    summer: 0.375,
    autumn: 0.625,
    winter: 0.875,
  };
  const seasons = new SeasonClock(
    opts.season && opts.season !== "auto"
      ? SEASON_START[opts.season] * SEASON_LENGTH
      : undefined,
  );
  if (opts.season) seasons.set(opts.season);
  seasons.advance(0, 0);
  const rain = new RainLines(
    world,
    scene as unknown as Group,
    mix(cycle.horizon, vec3(0.85, 0.9, 1), 0.4) as unknown as Node<"vec3">,
    props.foliage.wind.direction as unknown as Node<"vec2">,
  );
  const local = new LocalWeather();
  const lightnings = new Lightnings(world, scene as unknown as Group);

  // --- Bruno's explosives, slow motion, leaves and wind (see src/game/effects) ---
  await beat();
  const slowMotion = new SlowMotion();
  const effects = scene as unknown as Group;
  const explosions = new Explosions(effects, props.foliage.perlin, haze.color, fogFactor);
  const leaves = new Leaves(
    {
      height: (x, z) => field.height(x, z) + world.floor(x, z),
      waterLevel: (x, z) => world.waterLevel(x, z),
      biome: (x, z) => world.biome(x, z),
      forest: (x, z) => world.forest(x, z),
      roadX: (z) => world.roadX(z),
    },
    effects,
    shading,
    quality.leaves,
  );
  await beat();
  const windLines = new WindLines(world, effects, cycle.light);
  /** Blasts so far, how loud the last was, and how far the camera is knocked over (rad) and how fast. */
  let blasts = 0;
  let blastLevel = 0;
  let camRoll = 0;
  let camRollSpeed = 0;
  const onBlast = (b: Blast) => {
    const { reach, push, lift: up } = BOMBS[b.kind];
    const given = vehicle.blast([b.x, b.y, b.z], reach, push, up);
    // His: a hard push starts the slow motion.
    if (given > 3) slowMotion.start();
    leaves.blow(b.x, b.z, reach * 1.6);
    const far = Math.hypot(b.x - vehicle.x, b.y - vehicle.y, b.z - vehicle.z);
    blasts++;
    blastLevel = 1 / (1 + (far / 22) ** 2);
    camRollSpeed += remapClamp(far, 2, 15, 1, 0) * 1.4 * (Math.random() < 0.5 ? -1 : 1);
  };
  await beat();
  const bombs = new Bombs(world, effects, shading, quality.shadowMap > 0, bombGeometry, explosions, onBlast);
  const castles = new Castles({
    sites: world.sites, seed: world.seed, group: propsGroup, shading, night: cycle.night, perlin: props.foliage.perlin, time: props.foliage.wind.localTime,
    shadows: quality.shadowMap > 0,
    traps: new CastleTraps(vehicle, (hit) => trapSparks(explosions, hit)),
  });

  await beat();
  let knocks = 0;
  let knockLevel = 0;
  let knockHollow = false;
  const knock = (level: number, hollow: boolean) => {
    knocks++;
    knockLevel = level;
    knockHollow = hollow;
  };
  const toys = new Toys(world, vehicle.physics, vehicle, effects, shading, quality.shadowMap > 0, explosions, knock);
  await beat();
  const tornado = new Tornado(
    world, vehicle.physics, vehicle, effects, shading, props.foliage.perlin, haze.color, fogFactor, quality.name === "low" ? 0.5 : 1,
    (e) => {
      camRollSpeed += (e === "taken" ? 0.7 : 1.1) * (Math.random() < 0.5 ? -1 : 1);
      leaves.blow(vehicle.x, vehicle.z, 26);
    },
  );
  await beat();
  const caves = new CaveField(world, vehicle.physics, effects, shading, props.foliage.perlin, MAIN_VIEW_LAYER);
  vehicle.caves = caves;
  const cavePowers = new CavePowers(caves, vehicle.physics, vehicle, explosions);
  await beat();
  const catapults = new CatapultField(world, vehicle.physics, vehicle, effects, shading, props.foliage.perlin, quality.shadowMap > 0, ({ size, own, x, y, z }) => {
    const big = { small: 0.5, medium: 0.75, large: 1 }[size];
    explosions.sparks(x, y + 0.3, z, Math.round(26 * big) + 10, { colours: [0xfff0d2, 0xffd27a, 0xd8cbdc], speed: 9 + 9 * big, up: 0.5, life: 0.9, size: 0.2, gravity: 10, drag: 1.4, glow: 1.6 });
    leaves.blow(x, z, 10 + 14 * big);
    if (own) camRollSpeed += big * 0.9 * (Math.random() < 0.5 ? -1 : 1);
  });
  const friendBodies = new FriendBodies(vehicle.physics, vehicle, MASS);
  friendBodies.onBump = ({ x, y, z, speed }) => {
    const hard = Math.min(1, speed / 25);
    explosions.sparks(x, y + 0.2, z, Math.round(6 + 20 * hard), { colours: [0xffd27a, 0xfff2cf, 0xff9a4d], speed: 5 + 8 * hard, up: 0.4, life: 0.6, size: 0.12, gravity: 12, drag: 1, glow: 3 });
    camRollSpeed += hard * 0.5 * (Math.random() < 0.5 ? -1 : 1);
    knock(0.4 + 0.6 * hard, false);
  };
  await beat();
  const balloon = new Balloon(world, effects, shading, quality.shadowMap > 0, [boards.poster("instagram"), boards.poster("linkedin")]);

  // --- Cameras -------------------------------------------------------------
  const camera = new PerspectiveCamera(FOV, 1, 0.3, 4000);
  camera.layers.enable(1);
  const look = new Vector3();
  const mapCam = new OrthographicCamera(
    -MAP_TAKEN,
    MAP_TAKEN,
    MAP_TAKEN,
    -MAP_TAKEN,
    1,
    600,
  );
  // The minimap leaves out grass, flowers and trunks and draws each leaf
  // cluster as a flat disc (foliage.ts, MAP_LAYER).
  mapCam.layers.enable(MAP_LAYER);

  /** 0..1: in the tornado's hands or thrown by it. The camera stands back and shakes. */
  let wild = 0;
  let viewAngle = opts.view ?? null;
  /**
   * The chase camera's heading, eased. It follows where the jeep travels (in
   * the air, its flight), never its roll or tilt, so a roll spins the jeep in
   * front of a level camera that stays the same distance away.
   */
  let camHeading = Number.NaN;
  const orbit: Orbit = { yaw: 0, pitch: 0 };
  /** The orbit on show, easing towards the one asked for. */
  const view: Orbit = { yaw: 0, pitch: 0 };
  let director: Director | null = null;
  /** In a cave: how much of the way back the camera has room for. */
  let caveBack = 1;
  const _eye = new Vector3();
  const placeCamera = (dt: number) => {
    if (director) {
      camera.up.set(0, 1, 0);
      director(camera, dt);
      camera.updateProjectionMatrix();
      composite.mapRect.value.z = 0;
      camPos.value.copy(camera.position);
      sky.dome.position.copy(camera.position);
      return;
    }
    const chase = viewAngle === null;
    const want = chase ? vehicle.travelHeading : vehicle.heading;
    if (Number.isNaN(camHeading) || dt <= 0) camHeading = want;
    else {
      let d = want - camHeading;
      d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
      camHeading += d * (1 - Math.exp(-dt * 5));
    }
    const fx = Math.sin(camHeading);
    const fz = Math.cos(camHeading);
    // A fixed angle around the jeep (for looking at the car), else the chase camera.
    const ease = dt <= 0 ? 1 : 1 - Math.exp(-dt * 14);
    view.yaw += (orbit.yaw - view.yaw) * ease;
    view.pitch += (orbit.pitch - view.pitch) * ease;
    const a = chase ? view.yaw : (viewAngle! * Math.PI) / 180;
    const { grip } = tornado;
    wild += ((grip.held || grip.flung ? 1 : 0) - wild) * (1 - Math.exp(-Math.max(0, dt) * 2.2));
    const back = chase ? (8.5 + 5.5 * wild) * Math.cos(view.pitch) : 5.2;
    const bx = fx * Math.cos(a) - fz * Math.sin(a);
    const bz = fz * Math.cos(a) + fx * Math.sin(a);
    const cx = vehicle.x;
    const cy = vehicle.y;
    const cz = vehicle.z;
    const wantX = cx - bx * back;
    const wantZ = cz - bz * back;
    let wantY = cy + (chase ? 3.4 + 8.5 * Math.sin(view.pitch) : 1.5);
    wantY = Math.max(wantY, world.height(wantX, wantZ) + 1.6);
    // Up over any rise in between, so it never hides the jeep.
    for (const f of [0.35, 0.6, 0.85]) {
      const rise = world.height(cx - bx * back * f, cz - bz * back * f) + 0.5 - cy;
      wantY = Math.max(wantY, cy + 0.6 + (rise - 0.6) / f);
    }
    const p = camera.position;
    if (vehicle.under) {
      // In a cave: as far back as the rock lets it, the same way round.
      _eye.set(cx, cy + 1.2, cz);
      look.set(wantX, Math.min(wantY < cy ? wantY : cy + (chase ? 3 + 8.5 * Math.sin(view.pitch) : 1.5), cy + 8), wantZ);
      const free = caves.sight(_eye, look);
      caveBack += (free - caveBack) * (dt <= 0 || free < caveBack ? 1 : 1 - Math.exp(-dt * 3));
      look.lerpVectors(_eye, look, caveBack);
      p.x = look.x;
      p.z = look.z;
      p.y += (look.y - p.y) * (dt <= 0 ? 1 : 1 - Math.exp(-dt * 9));
      const ahead = 4 * Math.max(0, Math.cos(view.yaw)) * Math.cos(view.pitch);
      look.set(cx + fx * ahead, cy + 0.9, cz + fz * ahead);
      camera.lookAt(look);
      camPos.value.copy(p);
      sky.dome.position.copy(p);
      return;
    }
    caveBack = 1;
    if (chase) {
      // Behind the jeep at a set distance; only the height eases, so kicks and landings don't jolt it.
      p.x = wantX;
      p.z = wantZ;
      p.y = dt <= 0 ? wantY : p.y + (wantY - p.y) * (1 - Math.exp(-dt * 6));
      const tilt = 8.5 * Math.sin(view.pitch);
      p.y = Math.min(cy + 6 + Math.max(0, tilt), Math.max(cy + 1.4 + Math.min(0, tilt), p.y));
    } else {
      const k = dt <= 0 ? 1 : 1 - Math.exp(-dt * 4.5);
      p.x += (wantX - p.x) * k;
      p.z += (wantZ - p.z) * k;
      p.y += (wantY - p.y) * k;
    }
    p.y = Math.max(p.y, world.height(p.x, p.z) + 1.2);
    // Looking around, the jeep stays in the middle.
    const ahead = 4 * Math.max(0, Math.cos(view.yaw)) * Math.cos(view.pitch);
    if (chase) look.set(cx + fx * ahead, cy + 0.8, cz + fz * ahead);
    else look.set(cx, cy + 0.35, cz);
    camera.lookAt(look);
    // The storm shakes it, harder the nearer it is.
    const shake = grip.held ? 1 : grip.near * grip.near * 0.7;
    if (chase && shake > 0.01 && dt > 0) camRollSpeed += (Math.random() - 0.5) * shake * 26 * Math.min(dt, 0.03);
    // His camera rolls when a blast goes off near it, and swings back.
    camRollSpeed += (-90 * camRoll - 7 * camRollSpeed) * Math.min(dt, 0.03);
    camRoll += camRollSpeed * Math.min(dt, 0.03);
    if (Math.abs(camRoll) > 1e-4) camera.rotateZ(camRoll);
    camPos.value.copy(p);
    sky.dome.position.copy(p);
  };

  // --- Frame state, advanced once per batch ---------------------------------
  let lastT = Number.NaN;
  /** How long the last frame took (s). */
  let frameDt = 0;
  /** The minimap draws the whole world a second time, so it keeps its picture for as long as that will do. */
  let mapAge = Infinity;
  /** Frames for which a new one has been wanted. */
  let mapLate = 0;
  const mapWanted = () =>
    mapAge > (others.followed.size ? MAP_OLD_TOGETHER : MAP_OLD) ||
    Math.hypot(vehicle.x - mapCam.position.x, vehicle.z - mapCam.position.z) > MAP_MOVED;
  /** Set while the page is paused: each stepped frame then moves the world by one 60 Hz frame. */
  let held = false;
  const _jeepScreen = new Vector3();
  const _ahead = new Vector3();
  const beforeBatch = (t: number) => {
    const real = held
      ? 1 / 60
      : Number.isNaN(lastT)
        ? 0
        : Math.min(0.1, Math.max(0, t - lastT));
    lastT = t;
    frameDt = real;
    mapAge += real;
    // Slow motion slows everything but the camera.
    const dt = slowMotion.step(real);
    friendBodies.follow(others.followed, dt);
    vehicle.airControl = !autopilot;
    // They run on everybody's clock, so one may be here already. It takes no one before the world is up.
    tornado.step(dt, !autopilot && !vehicle.under && rise.up);
    caves.update(vehicle.x, vehicle.y, vehicle.z, quality.name === "low" ? 2 : 3);
    underness.value = caves.under;
    underLight.value.copy(caves.light);
    catapults.on = !autopilot && tornado.grips && !tornado.grip.held;
    catapults.step(dt, others.touching());
    castles.step(Date.now() / 1000, dt, vehicle.x, vehicle.z);
    const driver = autopilot ? pilot.input(vehicle) : manual;
    cavePowers.step(dt, Date.now() / 1000, !!driver.horn);
    vehicle.update(dt, driver);
    signaller.step(real, {
      steer: driver.steer,
      horn: !!driver.horn,
      braking: vehicle.braking,
      boosting: vehicle.boosting,
      upright: vehicle.upright > 0.35,
      falling: Math.abs(vehicle.verticalSpeed) > 1.5,
    });
    const bestBefore = airScore.view.best;
    airScore.update(
      dt,
      {
        airborne: vehicle.airborne,
        airTime: vehicle.airTime,
        rolls: vehicle.barrelRolls,
        perfects: vehicle.perfectRolls,
        flips: vehicle.flips,
        upright: vehicle.upright,
        height: Math.max(0, vehicle.y - world.height(vehicle.x, vehicle.z)),
      },
      !autopilot,
    );
    if (airScore.view.best > bestBefore) {
      try {
        globalThis.localStorage?.setItem(BEST_KEY, String(airScore.view.best));
      } catch {
        /* private mode: the best lasts this visit */
      }
    }
    // The weather moves every frame (cheap), so rain and lightning never hang in the air.
    // Only keeping the drops around the jeep is a job.
    const here = world.biomes(vehicle.x, vehicle.z);
    const w = local.at(weather.advance(dt), here, dt);
    // The ground lights things from below in its own colour.
    groundTint.value.set(...mixColour(here, "floor")).multiplyScalar(0.8);
    cycle.place = mixAir(here);
    rain.apply(w, dt);
    lightnings.step(
      dt,
      Math.max(w.lightning, 0.75 * tornado.storm),
      vehicle.x,
      vehicle.z,
      vehicle.forwardX,
      vehicle.forwardZ,
      vehicle.speed,
      1 + 1.9 * tornado.storm,
    );
    bombs.step(
      dt,
      { x: vehicle.x, y: vehicle.y, z: vehicle.z, heading: vehicle.heading, velocity: vehicle.motion },
      others.touching(),
    );
    toys.update(dt);
    balloon.update(dt, vehicle.x, vehicle.z);
    explosions.step(dt);
    // The year moves every frame (cheap); the snow and leaves follow in the seasons job.
    {
      const sky = weather.state;
      seasons.advance(dt, sky.snow, sky.rain + Math.max(0, sky.temperature) / 30);
    }
    landmarks.fade(dt);
    for (const p of photoWanted) p.frames++;
    // Ours: clouds grey the sky, a charged storm sky a little more.
    cycle.overcast =
      remapClamp(w.clouds, 0.1, 1, 0, 0.8) +
      0.2 * remapClamp(w.lightning, 0, 0.9, 0, 1);
    cycle.flash = Math.max(lightnings.flash, 0.4 * tornado.storm * tornado.bolts.flash);
    cycle.storm = tornado.storm;
    composite.glow.value = 0.22 + 0.4 * tornado.storm;
    tornado.flash.value = Math.max(lightnings.flash, tornado.bolts.flash);
    if (tornado.moment) {
      tornado.setDust(mixColour(world.biomes(tornado.moment.x, tornado.moment.z), "floor"), cycle.light.value);
      tornado.overhead(camera.position, sky.over.value);
    }
    // His Wind.js: the wind's strength follows the weather.
    props.foliage.wind.strength.value = remapClamp(w.wind, 0, 1, 0.25, 1.1) + 0.9 * tornado.storm;
    const blow = props.foliage.wind.direction.value;
    windLines.step(dt, vehicle.x + vehicle.forwardX * 8, vehicle.z + vehicle.forwardZ * 8, Math.max(0, w.wind, tornado.storm), blow.x, blow.y);
    // Ours: the ground gets wet in the rain and dries more slowly.
    const rainy = Math.min(1, w.rain * 1.4);
    const wetGoal = rainy * (w.snow > 0.3 ? 0.25 : 1);
    wet.value +=
      (wetGoal - wet.value) * Math.min(1, dt / (wetGoal > wet.value ? 6 : 35));
    // The jeep is soaked within seconds, also by driving through a lake.
    const lake = world.water(vehicle.x, vehicle.z);
    const splashed = !vehicle.under && !!lake && lake.depth > 0 && vehicle.y < world.waterLevel(vehicle.x, vehicle.z) + 0.6;
    rings.update(dt, vehicle.x, vehicle.z, vehicle.speed, splashed && vehicle.y > world.waterLevel(vehicle.x, vehicle.z) - 0.6);
    const soak = Math.max(vehicle.under ? 0 : wetGoal, splashed ? 1 : 0);
    soaked.value += (soak - soaked.value) * Math.min(1, dt / (soak > soaked.value ? 3 : 14));
    cycle.advance(dt);
    if (!rise.up) {
      rise.step(real, vehicle.x, vehicle.z, props.kit.wanted ? 0 : planted(), landReach(), quality.fog);
      haze.reach = rise.mist;
    }
    haze.update();
    sun.color.copy(cycle.lightColor);
    sun.intensity =
      3.6 *
      Math.min(1.5, cycle.state.intensity / 1.2) *
      (1 - 0.35 * cycle.state.night);
    hemi.color.copy(cycle.hemiColor);
    // The jeep keeps its own colours all day: only the light's brightness reaches it.
    const lc = sun.color;
    const hc = hemi.color;
    jeep.setLightTint(
      lc.r * sun.intensity + hc.r * hemi.intensity,
      lc.g * sun.intensity + hc.g * hemi.intensity,
      lc.b * sun.intensity + hc.b * hemi.intensity,
    );
    const { night } = cycle.state;
    air.dark = Math.max(remapClamp(night, 0.3, 0.65, 0, 1), 0.8 * tornado.storm, caves.under);
    air.rain = w.rain * (1 - caves.under);
    details.step(dt, { x: vehicle.x, z: vehicle.z, heading: vehicle.heading, signs: signaller.signs, ...air });
    jeep.show(details);
    jeep.sync(vehicle);
    headlights.aim(vehicle.x, vehicle.y, vehicle.z, jeep.root.quaternion, details, air.dark);
    others.update(real, air, camera.position, jeep.lightTint, (code) => friendBodies.offset(code));
    const friend = others.nearest(vehicle.x, vehicle.z);
    if (friend !== masked) {
      if (masked) grassMask.remove(masked.body);
      if (friend) grassMask.add(friend.body);
      masked = friend;
    }
    grassMask.update();
    gates.update(t);
    // Wheel samples every frame (his VisualVehicle update); the picture is redrawn by the job.
    for (let i = 0; i < WHEELS.length; i++) {
      const [wx, wz] = vehicle.toWorld(WHEELS[i]![0], WHEELS[i]![1]);
      wheelTracks[i]!.update(t, wx, wz, vehicle.contact[i]! && !vehicle.under);
    }
    tracks.focusPoint.set(vehicle.x, vehicle.z);
    placeCamera(real);
    if (!mapReady) composite.mapRect.value.z = 0;
    // Bruno's boost ribbons from the back corners, and his speed lines (VisualVehicle and View update).
    const ribbonAlpha = vehicle.boosting ? 1 : 0;
    // Each ribbon leaves from a back corner of the body, at tail-light height. The point is
    // taken through the model's own transform, so it stays on the corner when the jeep
    // pitches, rolls into a bend or bounces (only the heading and pitch were followed before,
    // and the ribbons slid off the corners in bends).
    jeep.root.updateMatrixWorld();
    for (const [trail, side] of [
      [boost.left, -0.58],
      [boost.right, 0.58],
    ] as const) {
      trail.position.set(side, -0.22, -1.34);
      jeep.root.localToWorld(trail.position);
      trail.alpha = ribbonAlpha;
      trail.update(held ? 1 / 60 : dt);
    }
    boost.speedLines.strength = vehicle.boosting && vehicle.speed > 20 ? 1 : 0;
    _boostTarget.set(vehicle.x, vehicle.y, vehicle.z);
    boost.speedLines.update(held ? 1 / 60 : dt, t, _boostTarget, camera);
    field.focus(vehicle.x, vehicle.z);
    farLand.focus(vehicle.x, vehicle.z);
    farLand.update(vehicle.x, vehicle.z, field.reach(vehicle.x, vehicle.z), seasons.state.snow);
    boards.update(vehicle.x, vehicle.z);
    powerLine.update(vehicle.z);
    grass.follow(vehicle.x, vehicle.z);
    camera.updateMatrixWorld();
    grass.view(camera);
    poolView.update(camera, vehicle, cycle.lightDir.value);
    props.look(poolView);
    bombs.look(poolView);
    catapults.look(poolView);
    castles.see(camera, vehicle.x, vehicle.y, vehicle.z, !director);
    sun.target.position.set(vehicle.x, vehicle.y, vehicle.z);
    const ld = cycle.lightDir.value;
    sun.position.set(
      vehicle.x + ld.x * 150,
      vehicle.y + ld.y * 150,
      vehicle.z + ld.z * 150,
    );
    sky.clock.value = t;
    // Wind time, and where the jeep sits on screen for the see-through leaves.
    _jeepScreen.set(vehicle.x, vehicle.y + 0.8, vehicle.z);
    const jeepDist = camera.position.distanceTo(_jeepScreen);
    _jeepScreen.project(camera);
    props.foliage.update(
      dt,
      _jeepScreen.x * 0.5 + 0.5,
      0.5 - _jeepScreen.y * 0.5,
      jeepDist,
    );
    mapLate = mapWanted() ? mapLate + 1 : 0;
    composite.mapStale.value = staleAmount(mapLate);
    composite.turnMap(MAP_HALF / MAP_TAKEN, vehicle.forwardX, vehicle.forwardZ, (vehicle.x - mapCam.position.x) / MAP_TAKEN, (vehicle.z - mapCam.position.z) / MAP_TAKEN);
  };

  await beat();
  const startedAt = performance.now();
  const now = () => (performance.now() - startedAt) / 1000;
  const renderLayers = (some: readonly Layer[]) => {
    beforeBatch(now());
    for (const l of some) l.render(renderer, now());
  };

  // --- Targets and passes --------------------------------------------------
  const sceneRT = new RenderTarget(1, 1, {
    type: HalfFloatType,
    samples: quality.msaa,
    depthBuffer: true,
  });
  const mapRT = new RenderTarget(MAP_SIZE, MAP_SIZE, {
    depthBuffer: true,
    samples: 0,
  });
  const bloom = createBloom(sceneRT.texture);
  const composite = createComposite({
    scene: sceneRT.texture,
    bloom: bloom.texture,
    minimap: mapRT.texture,
  });
  const load = createLoad();

  // --- Jobs ------------------------------------------------------------------
  let lastDust = Number.NaN;
  let lastLandmarks = Number.NaN;
  let lastDecals = Number.NaN;
  let lastSeasons = Number.NaN;
  let lastLeaves = Number.NaN;
  const since = (t: number, last: number) =>
    slowMotion.pace * (held || Number.isNaN(last) ? 1 / 60 : Math.min(0.1, Math.max(0, t - last)));
  const muddy = () => {
    const water = world.water(vehicle.x, vehicle.z);
    return (
      !vehicle.airborne && !vehicle.under && (wet.value > 0.3 || (!!water && water.depth > -0.3))
    );
  };
  const rearWheels: [number, number][] = [
    [-0.65, -1.25],
    [0.65, -1.25],
  ];
  // The photo: wanted (with how many frames it has waited) until the job takes it.
  let photoWanted: {
    resolve: (b: Blob) => void;
    reject: (e: unknown) => void;
    frames: number;
  }[] = [];
  let photoSize: [number, number] | null = null;
  const takeShot = (r: WebGPURenderer) => {
    if (photoWanted.length === 0) return;
    const want = photoWanted;
    photoWanted = [];
    const ratio = Math.min(
      3,
      Math.sqrt(4e6 / Math.max(1, cssW * cssH)),
      3840 / Math.max(1, cssW),
    );
    const keep = renderer.getPixelRatio();
    try {
      renderer.setPixelRatio(Math.max(keep, ratio));
      applySize(cssW, cssH);
      composite.mapRect.value.z = 0;
      renderPass(r, scene, camera, sceneRT, true, fogColor.getHex(), 1);
      bloom.render(r, 1);
      renderPass(r, composite.quad, composite.quad.camera, null, true, 0, 1);
      const src = canvas as unknown as OffscreenCanvas;
      const out = new OffscreenCanvas(src.width, src.height);
      out.getContext("2d")!.drawImage(src, 0, 0);
      photoSize = [src.width, src.height];
      out.convertToBlob({ type: "image/jpeg", quality: 0.92 }).then(
        (b) => want.forEach((p) => p.resolve(b)),
        (e) => want.forEach((p) => p.reject(e)),
      );
    } catch (e) {
      want.forEach((p) => p.reject(e));
    } finally {
      renderer.setPixelRatio(keep);
      applySize(cssW, cssH);
    }
  };
  const loads: Record<HeavyJob, number> = {
    terrain: 1,
    grass: 1,
    dust: 1,
    sky: 1,
    minimap: 1,
    bloom: 1,
    weather: 1,
  };
  const wheelDust: [number, number, number][] = [
    [0, 0, 0],
    [0, 0, 0],
  ];
  let sound: ((s: SoundState, dt: number) => void) | null = null;
  let soundActive: () => boolean = () => false;
  let lastSound = Number.NaN;
  const away = (c: Chunk) => Math.hypot((c.cx + 0.5) * CHUNK_SIZE - vehicle.x, (c.cz + 0.5) * CHUNK_SIZE - vehicle.z);
  /** The bare chunk nearest the jeep. */
  const nearestBare = (): Chunk | undefined => {
    let best: Chunk | undefined;
    for (const c of field.chunks.values()) if (c.mesh && !c.propsPlaced && (!best || away(c) < away(best))) best = c;
    return best;
  };
  /** The nearest chunk without its buildings. While the world comes up they wait for the plants, so that both arrive from near to far. */
  const nearestUnbuilt = (): Chunk | undefined => {
    let best: Chunk | undefined;
    for (const c of field.chunks.values()) if (c.mesh && !c.landmarksPlaced && (rise.up || c.propsPlaced || away(c) < CHUNK_SIZE) && (!best || away(c) < away(best))) best = c;
    return best;
  };
  /** While one drives, new land is always being made at the edge. From here on out it doesn't count as missing. */
  const edge = (): number => (field.radius - 1) * CHUNK_SIZE;
  /** How far from the jeep everything that should be there is there. */
  const planted = (): number => {
    let least = Infinity;
    for (const c of field.chunks.values()) if (!c.mesh || !c.propsPlaced || !c.landmarksPlaced) least = Math.min(least, away(c) - CHUNK_SIZE * 0.7);
    return least >= edge() ? Infinity : Math.max(0, least);
  };
  const landReach = (): number => {
    const near = field.pending ? field.reach(vehicle.x, vehicle.z) : Infinity;
    if (near < edge()) return near;
    return farLand.pending ? field.radius * CHUNK_SIZE : Infinity;
  };
  const rise = new Rise(MIST);
  /** The minimap's shaders are there. */
  let mapReady = false;
  /** Plants every bare chunk this near the jeep, at once. */
  const plantAll = (within: number): void => {
    for (const c of field.chunks.values()) if (c.mesh && !c.propsPlaced && away(c) < within) props.place(c);
  };
  const layers: Record<JobName | "draw", Layer> = {
    // Near ground first; then a few rows of the far land.
    terrain: new CpuLayer(() => {
      const ms = rise.up ? 3 : 8;
      const bare = field.pending > 0;
      if (bare) field.build(Infinity, ms);
      if (!bare || (!rise.up && field.reach(vehicle.x, vehicle.z) >= edge())) farLand.build(ms);
    }),
    props: new CpuLayer(() => {
      // While the world comes up it gets more, most of all where frames are slow anyway.
      const ms = rise.up ? Math.min(5, Math.max(2, frameDt * 120)) : Math.min(10, Math.max(5, frameDt * 200));
      if (props.kit.wanted) return props.kit.dress(ms);
      // Longer when frames are long anyway, as with the grass, and when much is waiting.
      let waiting = 0;
      for (const c of field.chunks.values()) if (c.mesh && !c.propsPlaced) waiting++;
      // Nothing to plant: shapes for what may come, so none has to be made in a hurry.
      if (!waiting) return props.kit.dress(2);
      props.plantFor(ms * (rise.up && waiting > 8 ? 2 : 1), nearestBare);
    }),
    grass: new CpuLayer(() => {
      // More at a time when frames are long anyway, so a slow machine catches up too.
      grass.layout(Math.min(6, Math.max(2.5, frameDt * 120)));
    }),
    dust: new CpuLayer((t) => {
      const dt = since(t, lastDust);
      lastDust = t;
      for (let i = 0; i < 2; i++) {
        const [x, z] = vehicle.toWorld(i === 0 ? -0.65 : 0.65, -1.25);
        const p = wheelDust[i]!;
        p[0] = x;
        p[1] = (vehicle.under ? vehicle.y - 0.9 : world.height(x, z)) + 0.25;
        p[2] = z;
      }
      // No dust in the air; a burst as the wheels come down after a jump.
      dust.emit(
        wheelDust,
        vehicle.airborne
          ? 0
          : vehicle.sinceLanding < 0.25
            ? Math.max(Math.abs(vehicle.speed), 60)
            : vehicle.speed,
        dt,
      );
      // Heavy setting: the same simulation in more, smaller steps.
      const n = loads.dust;
      for (let k = 0; k < n; k++) {
        dust.step(dt / n);
        if (cycle.night.value > 0.3)
          fireflies.step(
            dt / n,
            vehicle.x + vehicle.forwardX * 18,
            vehicle.z + vehicle.forwardZ * 18,
          );
      }
    }),
    // The drops loop in a square a little ahead of the jeep, where the camera looks.
    weather: new CpuLayer(() =>
      rain.place(
        vehicle.x + vehicle.forwardX * 20,
        vehicle.z + vehicle.forwardZ * 20,
        loads.weather,
      ),
    ),
    landmarks: new CpuLayer((t) => {
      const dt = since(t, lastLandmarks);
      lastLandmarks = t;
      for (let n = 0; n < 2; n++) {
        const c = nearestUnbuilt();
        if (!c) break;
        landmarks.place(c);
        sites.place(c);
      }
      landmarks.update(
        dt,
        t,
        vehicle.x,
        vehicle.z,
        vehicle.speed,
        cycle.night.value,
      );
    }),
    decals: new CpuLayer((t) => {
      const dt = since(t, lastDecals);
      lastDecals = t;
      const mud = muddy();
      const kind = markKind({
        lateral: vehicle.lateral,
        braking: vehicle.braking,
        sinceLanding: vehicle.sinceLanding,
        speed: vehicle.speed,
        muddy: mud,
      });
      decals.time.value = t;
      for (let i = 0; i < 2; i++) {
        const [x, z] = vehicle.toWorld(rearWheels[i]![0], rearWheels[i]![1]);
        decals.wheel(
          i,
          x,
          world.height(x, z) + lift(x, z),
          z,
          vehicle.airborne || vehicle.under ? null : kind,
          t,
        );
      }
      decals.flush();
      decals.soil(mud && Math.abs(vehicle.speed) > 2, vehicle.speed, dt);
      jeep.dirt.value = decals.dirt;
      dust.mud.value = mud ? 1 : 0;
    }),
    leaves: new CpuLayer((t) => {
      const dt = since(t, lastLeaves);
      lastLeaves = t;
      const { direction, strength } = props.foliage.wind;
      leaves.step(
        dt,
        { x: vehicle.x, y: vehicle.y, z: vehicle.z, velocity: vehicle.motion },
        { x: direction.value.x, z: direction.value.y, strength: strength.value },
        wet.value,
      );
    }),
    seasons: new CpuLayer((t) => {
      const dt = since(t, lastSeasons);
      lastSeasons = t;
      const s = seasons.state;
      snowCover.run(
        field.chunks.values(),
        s.snow,
        s.autumn,
        vehicle.x,
        vehicle.z,
        dt,
      );
    }),
    audio: new CpuLayer((t) => {
      const dt =
        held || Number.isNaN(lastSound)
          ? 1 / 60
          : Math.min(0.1, Math.max(0, t - lastSound));
      lastSound = t;
      if (!sound) return;
      sound({
        speed: vehicle.speed,
        boosting: vehicle.boosting,
        braking: vehicle.braking,
        airborne: vehicle.airborne,
        lateral: vehicle.lateral,
        contacts: vehicle.contact.reduce((n, c) => n + (c ? 1 : 0), 0),
        vy: vehicle.verticalSpeed,
        flips: vehicle.flips,
        rolls: vehicle.barrelRolls,
        perfects: vehicle.perfectRolls,
        tier: airScore.view.phase === "air" ? airScore.view.tier : -1,
        scored: airScore.view.scored,
        wiped: !!airScore.view.result?.wiped,
        muddy: muddy(),
        horn: (signaller.signs & SIGN.horn) > 0,
        friendHorn: others.horn(camera.position, camera.getWorldDirection(_ahead)),
        clicks: details.clicks,
        rain: local.state.rain,
        strikes: lightnings.strikes,
        blasts,
        blastLevel,
        knocks,
        knockLevel,
        knockHollow,
        pace: slowMotion.pace,
        weather: weatherLabel(local.state),
        snow: seasons.state.snow,
        winding: catapults.load,
        throws: catapults.throws,
        throwLevel: catapults.throwLevel,
        under: caves.under,
        chimes: cavePowers.chimes,
        chimePitch: cavePowers.pitch,
        bounces: cavePowers.bounces + cavePowers.blows,
        gifts: cavePowers.gifts,
        tornado: tornado.level,
        tornadoPan: tornado.pan,
      }, dt);
    }),
    photo: new GpuLayer((r) => takeShot(r)),
    tracks: new GpuLayer(
      (r) => tracks.render(r),
      (r) => tracks.compile(r),
    ),
    sky: new GpuLayer(
      (r) => {
        for (let i = 0; i < loads.sky; i++)
          renderPass(r, sky.quad, sky.quad.camera, sky.target);
      },
      (r) => compileInto(r, sky.quad, sky.quad.camera, sky.target),
    ),
    minimap: new GpuLayer(
      (r) => {
        mapAge = 0;
        mapCam.position.set(vehicle.x, vehicle.y + 300, vehicle.z);
        mapCam.up.set(0, 0, 1);
        mapCam.lookAt(vehicle.x, vehicle.y, vehicle.z);
        props.foliage.seeThrough.value = 0;
        props.forMap(true);
        // The arrow stands for it: the jeep will have moved on while this picture is shown.
        jeep.root.visible = false;
        // three redraws the sun's shadow map once per camera per frame; the
        // minimap reuses the main view's instead of paying for its own.
        const shadowWas = sun.shadow.autoUpdate;
        sun.shadow.autoUpdate = false;
        for (let i = 0; i < loads.minimap; i++)
          renderPass(r, scene, mapCam, mapRT, true, fogColor.getHex(), 1);
        sun.shadow.autoUpdate = shadowWas;
        props.foliage.seeThrough.value = 1;
        props.forMap(false);
        jeep.root.visible = true;
      },
      (r) => compileInto(r, scene, mapCam, mapRT),
    ),
    bloom: new GpuLayer(
      (r) => bloom.render(r, loads.bloom),
      (r) => bloom.compile(r),
    ),
    draw: new GpuLayer(
      (r, t) => {
        load.render(r, t);
        renderPass(r, scene, camera, sceneRT, true, fogColor.getHex(), 1);
        renderPass(r, composite.quad, composite.quad.camera, null, true, 0, 1);
      },
      async (r) => {
        await compileInto(r, scene, camera, sceneRT);
        await compileInto(r, composite.quad, composite.quad.camera, null);
      },
    ),
  };

  const hasWork: Partial<Record<JobName, () => boolean>> = {
    terrain: () => field.pending > 0 || farLand.pending > 0,
    props: () => {
      if (props.kit.wanted || (rise.up && props.kit.undressed > 0)) return true;
      for (const c of field.chunks.values())
        if (c.mesh && !c.propsPlaced) return true;
      return false;
    },
    grass: () => grass.ready,
    minimap: () => mapReady && mapWanted(),
    dust: () =>
      dust.busy || Math.abs(vehicle.speed) > 2.5 || cycle.night.value > 0.3,
    // Waits like a process on I/O while the jeep stands still: nothing new to draw.
    tracks: () => tracks.draws === 0 || Math.abs(vehicle.speed) > 0.05,
    landmarks: () => {
      if (nearestUnbuilt()) return true;
      return (
        landmarks.beamsWanted(vehicle.x, vehicle.z, cycle.night.value) ||
        landmarks.cameraNear(vehicle.z)
      );
    },
    decals: () => {
      const mud = muddy();
      return (
        decals.dirt > 0.002 ||
        mud ||
        markKind({
          lateral: vehicle.lateral,
          braking: vehicle.braking,
          sinceLanding: vehicle.sinceLanding,
          speed: vehicle.speed,
          muddy: mud,
        }) !== null
      );
    },
    seasons: () =>
      snowCover.pending(
        field.chunks.values(),
        seasons.state.snow,
        seasons.state.autumn,
      ),
    photo: () => photoWanted.length > 0,
    // Waits like a blocked process while sound is off, muted or not yet unlocked.
    audio: () => sound !== null && soundActive(),
    // Waits while the sky is clear: no drops to move, no strikes to start.
    weather: () => rain.active,
  };
  const optional: JobName[] = [
    "terrain",
    "props",
    "grass",
    "tracks",
    "dust",
    "sky",
    "minimap",
    "bloom",
    "weather",
    "landmarks",
    "decals",
    "leaves",
    "seasons",
    "photo",
    "audio",
  ];
  const jobs: SceneJob[] = optional.map((name) => ({
    name,
    priority: JOB_PRIORITIES[name],
    costHintMs: JOB_COST_HINTS[name],
    color: JOB_COLORS[name],
    layer: layers[name],
    ...(hasWork[name] ? { hasWork: hasWork[name] } : {}),
  }));
  jobs.push({
    name: "draw",
    mandatory: true,
    costHintMs: JOB_COST_HINTS.draw,
    color: JOB_COLORS.draw,
    layer: layers.draw,
  });
  const all: Layer[] = [...optional.map((n) => layers[n]), layers.draw];

  // --- Size ------------------------------------------------------------------
  const size = new Vector2();
  let cssW = 1;
  let cssH = 1;
  const applySize = (width: number, height: number) => {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    cssW = w;
    cssH = h;
    renderer.setSize(w, h, false);
    renderer.getDrawingBufferSize(size);
    sceneRT.setSize(size.x, size.y);
    bloom.resize(size.x, size.y);
    load.resize(size.x, size.y);
    composite.resize(w, h);
    const aspect = w / h;
    camera.aspect = aspect;
    // Tall phone screens: widen the vertical view so the road ahead still shows.
    const halfTan = Math.tan(MathUtils.degToRad(FOV / 2));
    camera.fov =
      aspect < 1.2
        ? Math.min(
            78,
            MathUtils.radToDeg(2 * Math.atan((halfTan * 1.2) / aspect)),
          )
        : FOV;
    camera.updateProjectionMatrix();
  };

  const cw = "clientWidth" in canvas ? canvas.clientWidth : 0;
  const ch = "clientHeight" in canvas ? canvas.clientHeight : 0;
  applySize(cw || canvas.width || 1, ch || canvas.height || 1);

  // --- First picture: the ground near the jeep, the jeep, the sky ----------
  props.hold(true);
  beforeBatch(0);
  await loading.beat("land", 0.1);
  const ahead = () => field.reach(vehicle.x, vehicle.z);
  while (field.pending && ahead() < MIST) {
    field.build(1, 20);
    await loading.beat("land", 0.1 + 0.7 * Math.min(1, ahead() / MIST));
  }
  snowCover.settle(field.chunks.values(), seasons.state.snow, seasons.state.autumn, vehicle.x, vehicle.z);
  grass.layout(60);
  await loading.beat("land", 0.95);
  // Weather, storms, blasts and caves: their shaders are made later, while one drives.
  const later: Object3D[] = [rain.mesh, boost.speedLines.mesh, ...lightnings.meshes, ...explosions.meshes, ...Object.values(bombs.meshes), ...Object.values(toys.meshes), windLines.mesh, ...tornado.meshes, ...catapults.meshes, ...caves.meshes];
  const shownNow = later.map((m) => m.visible);
  for (const m of later) m.visible = false;
  const first = [layers.tracks, layers.sky, layers.bloom];
  // A layer that fails here is compiled by its first drawing instead.
  const near = compileInto(renderer, scene, camera, sceneRT, null, (share) => loading.tell("paint", share * 0.85)).catch(() => {});
  later.forEach((m, i) => (m.visible = shownNow[i]!));
  await near;
  await compileInto(renderer, composite.quad, composite.quad.camera, null).catch(() => {});
  for (const [i, l] of first.entries()) {
    await l.compile?.(renderer).catch(() => {});
    await loading.beat("paint", 0.88 + i * 0.04);
  }
  for (const l of [...first, layers.draw]) {
    renderLayers([l]);
    await loading.beat("paint", 0.98);
  }
  await gpuIdle(renderer);
  lastT = Number.NaN;

  /** Everything else, while the jeep drives already. */
  let gone = false;
  const until = async (ready: () => boolean) => {
    while (!gone && !ready()) await nextFrame();
  };
  const settle = async () => {
    // What stands near by is planted out of sight, and its shaders are made. Then it may grow.
    await until(() => !props.kit.wanted && planted() > 30);
    if (gone) return;
    props.hold(false);
    const plantsReady = compileInto(renderer, propsGroup, camera, sceneRT, scene);
    props.hold(true);
    await plantsReady.catch(() => {});
    if (gone) return;
    props.hold(false);
    rise.open();
    await until(() => rise.up);
    if (gone) return;
    props.forMap(true);
    const mapShaders = compileInto(renderer, scene, mapCam, mapRT);
    props.forMap(false);
    await mapShaders.catch(() => {});
    if (gone) return;
    mapReady = true;
    composite.resize(cssW, cssH);
    for (const m of later) {
      if (gone) return;
      const was = m.visible;
      m.visible = true;
      const work = compileInto(renderer, m, camera, sceneRT, scene);
      m.visible = was;
      await work.catch(() => {});
      await nextFrame();
    }
    await load.compile(renderer).catch(() => {});
  };
  void settle();

  return {
    renderer,
    backend: backendName(renderer),
    jobs,
    get settled() {
      return rise.up;
    },
    now,
    advance: () => beforeBatch(now()),
    camera,
    gpu,
    get drawPixels() {
      return canvas.width * canvas.height;
    },
    targets: { scene: sceneRT, sky: sky.target, minimap: mapRT },
    resize(width, height) {
      applySize(width, height);
      renderLayers([layers.bloom, layers.minimap, layers.draw]);
    },
    get quality() {
      return quality;
    },
    setQuality(q) {
      quality = q;
      renderer.setPixelRatio(Math.min(dpr, q.pixelRatio) * renderScale);
      // The view distance can shrink live; the prop pools were sized for the starting tier.
      field.setRadius(Math.min(q.radius, field.maxRadius));
      farLand.reach = q.fog;
      if (rise.up) haze.reach = q.fog;
      applySize(cssW, cssH);
    },
    setRenderScale(sc) {
      const next = Math.max(0.5, Math.min(1, sc));
      if (next === renderScale) return;
      renderScale = next;
      renderer.setPixelRatio(Math.min(dpr, quality.pixelRatio) * renderScale);
      applySize(cssW, cssH);
    },
    get renderScale() {
      return renderScale;
    },
    setGpuLoad(n) {
      load.passes = n;
    },
    get gpuLoad() {
      return load.passes;
    },
    setInput(input) {
      manual = input;
    },
    slowMotion,
    setAutopilot(on) {
      autopilot = on;
    },
    setLook(o) {
      // Whole turns make no difference, so a reset takes the short way back.
      if (o.yaw === 0) view.yaw -= Math.round(view.yaw / (2 * Math.PI)) * 2 * Math.PI;
      orbit.yaw = o.yaw;
      orbit.pitch = o.pitch;
    },
    world,
    setPaint: (hex) => jeep.setPaint(hex),
    others,
    toys,
    tornado,
    catapults,
    caves,
    cavePowers,
    gates,
    teleport(x, z, heading) {
      const far = Math.hypot(x - vehicle.x, z - vehicle.z) > 60;
      vehicle.placeAt(x, z, heading);
      if (far) {
        field.focus(x, z);
        field.build(Infinity);
        // The plants and grass close by too; the rest follows over the next frames.
        plantAll(110);
        grass.follow(x, z);
        grass.layout(160);
        castles.finish(x, z);
      }
      placeCamera(0);
    },
    backToRoad() {
      vehicle.placeOnRoad(vehicle.z);
    },
    get signs() {
      return signaller.signs;
    },
    get air() {
      return airScore.view;
    },
    setDirector(d) {
      director = d;
      camera.fov = FOV;
      applySize(cssW, cssH);
      placeCamera(0);
    },
    setView(deg) {
      viewAngle = deg;
    },
    setSound(play, active) {
      sound = play;
      soundActive = active ?? (() => play !== null);
    },
    vehicle,
    debug: {
      advance(n, boost = false) {
        for (let i = 0; i < n; i++) vehicle.update(1 / 60, pilot.input(vehicle, boost));
        placeCamera(0);
      },
      nextRamp(z) {
        for (let i = Math.floor(z / RAMP_STEP); i < Math.floor(z / RAMP_STEP) + 8; i++) {
          const r = rampZ(world, i);
          if (r !== null && r > z) return r;
        }
        return null;
      },
      blast(b) {
        explosions.fire(b.x, b.y, b.z, world.height(b.x, b.z), BOMBS[b.kind].fire);
        onBlast(b);
      },
      explosions,
      rapier: RAPIER,
    },
    get autopilot() {
      return autopilot;
    },
    setTimeOfDay(t, running) {
      cycle.setTime(t);
      if (running !== undefined) cycle.running = running;
    },
    setWeather(w) {
      weather.set(w);
    },
    setSeason(sn) {
      seasons.set(sn);
    },
    takePhoto() {
      return new Promise<Blob>((resolve, reject) =>
        photoWanted.push({ resolve, reject, frames: 0 }),
      );
    },
    setLoad(job, times) {
      const n = Math.max(1, Math.min(64, Math.round(times)));
      loads[job] = n;
      if (job === "terrain") field.extraBuilds = n - 1;
    },
    get loads() {
      return loads;
    },
    setHeld(on) {
      held = on;
      if (!on) lastT = Number.NaN;
    },
    info() {
      const counts = props.counts();
      return {
        chunks: field.chunks.size,
        chunksBuilt: field.built,
        chunksDropped: field.dropped,
        chunksPending: field.pending,
        props: Object.values(counts).reduce((a, b) => a + b, 0),
        propsOverflow: props.overflow,
        grassPending: grass.pending,
        speed: vehicle.speed,
        odometer: vehicle.odometer,
        autopilot,
        boosting: vehicle.boosting,
        jeepModel: jeep.fromFile,
        timeOfDay: cycle.label,
        dayProgress: cycle.progress,
        weather: weatherLabel(local.state),
        weatherMode: weather.mode,
        weatherTime: weather.time,
        rain: local.state.rain,
        lightning: local.state.lightning,
        strikes: lightnings.strikes,
        rainLookups: rain.lookups,
        lakesInView: field.lakesInView,
        farTiles: farLand.shown,
        nearBoard: boards.nearest() ?? (balloon.distance < 60 ? { ...BOARDS.find((b) => b.id === (balloon.facing ? "linkedin" : "instagram"))!, distance: balloon.distance } : null),
        season: seasons.state.name,
        seasonMode: seasons.mode,
        snow: seasons.state.snow,
        landmarks: landmarks.built,
        cameraKmh: landmarks.reading ? landmarks.reading.kmh : null,
        cameraOver: landmarks.reading?.over ?? false,
        cameraAgo: landmarks.reading
          ? Math.max(0, lastT - landmarks.reading.at)
          : null,
        camerasMissed: landmarks.missed,
        speedLimit: SPEED_LIMIT_KMH,
        dirt: decals.dirt,
        marks: decals.laid,
        photo: photoWanted.length > 0 ? "waiting" : "idle",
        photoWaited: photoWanted[0]?.frames ?? 0,
        photoSize,
      };
    },
    dispose() {
      gone = true;
      field.dispose();
      farLand.dispose();
      props.dispose();
      boards.dispose();
      powerLine.dispose();
      landmarks.dispose();
      sites.dispose();
      castles.dispose();
      decals.dispose();
      grass.dispose();
      tracks.dispose();
      dust.dispose();
      fireflies.dispose();
      rain.dispose();
      lightnings.dispose();
      bombs.dispose();
      toys.dispose();
      tornado.dispose();
      catapults.dispose();
      cavePowers.dispose();
      caves.dispose();
      friendBodies.dispose();
      balloon.dispose();
      explosions.dispose();
      leaves.dispose();
      windLines.dispose();
      water.dispose();
      jeep.dispose();
      others.dispose();
      gates.dispose();
      boost.dispose();
      vehicle.dispose();
      sky.dispose();
      bloom.dispose();
      composite.dispose();
      load.dispose();
      terrainMat.dispose();
      perlin.dispose();
      sceneRT.dispose();
      mapRT.dispose();
      sun.shadow.map?.dispose();
      renderer.dispose();
    },
  };
}

export { CHUNK_SIZE };
