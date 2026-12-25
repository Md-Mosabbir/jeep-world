/**
 * Starts the whole game inside an element and hands back a way to stop it.
 * This is the only file the React side needs.
 *
 * ?renderer=webgl|webgpu picks the backend. ?tornado calls up a tornado as soon as you drive.
 */
import { runBenchmark, type BenchResult } from './benchmark';
import { mountFullscreen } from './fullscreen';
import type { TornadoView } from './effects/tornado';
import { Loading, LoadStopped, type Progress } from './loading';
import { askForFiles } from './scene/files';
import { loadBindings, type Bindings } from './input/bindings';
import { attachControls } from './input/controls';
import { startScene } from './live';
import type { AirView } from './scene/airscore';
import { readStats, type Stats } from './stats';
import type { QualityName } from './scene/quality';
import type { World } from './scene/terrain';
import { Session } from './session';
import { startSound } from './sound';

/** The numbers over the picture, read as often as wanted. */
export interface Readout {
  /** 0..1 */
  boost: number;
  boosting: boolean;
  /** The boost refills faster than on the ground right now. */
  fastRefill: boolean;
  kmh: number;
}

export interface Game {
  readout: () => Readout;
  /** True: the player drives. False: the menu is open and the autopilot drives. */
  setPlaying(on: boolean): void;
  setBindings(b: Bindings): void;
  /** Frame rate and what each job costs, for the stats view. */
  stats: () => Stats;
  /** Drives a fixed route and counts frames. Null when stopped. */
  benchmark: (stop: AbortSignal, told: (place: string, left: number) => void) => Promise<BenchResult | null>;
  /** The tornado around now, for the arrow to it. */
  tornado: () => TornadoView | null;
  /** The air-time score right now. */
  air: () => AirView;
  /** Friends and races. */
  session: Session;
  /** The land, for the map. */
  world: World;
  /** Where the jeep is, and which way it points. */
  where: () => Place;
  stop(): void;
}

/** A canvas keeps the first graphics API it used, so each attempt gets its own. */
function addCanvas(stage: HTMLElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.id = 'scene';
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'A jeep driving through endless hills');
  stage.prepend(canvas);
  return canvas;
}

function reloadOnWebGL(): void {
  const url = new URL(location.href);
  url.searchParams.set('renderer', 'webgl');
  location.replace(url);
}

export interface Place {
  x: number;
  z: number;
  heading: number;
}

export interface GameOptions {
  quality: QualityName;
  /** Where to put the jeep. Left out: at the start of the road. */
  at?: Place | null;
  /** Called if the graphics fail for good after a normal start. */
  onFault: (why: string) => void;
  /** Hears how far the loading is. */
  onProgress: (p: Progress) => void;
  /** Stops the loading. */
  signal: AbortSignal;
}

export async function startGame(stage: HTMLElement, { quality, at, onFault, onProgress, signal }: GameOptions): Promise<Game> {
  const loading = new Loading(onProgress, signal);
  loading.tell('engine', 0.15);
  askForFiles(import('./scene'), share => loading.tell('engine', 0.15 + 0.85 * share));
  const params = new URLSearchParams(location.search);
  const renderer = params.get('renderer');

  let session: Session | null = null;
  const open = async (forceWebGL: boolean) => {
    const canvas = addCanvas(stage);
    try {
      const run = await startScene(canvas, {
        quality,
        forceWebGL,
        demo: at ? { start: at } : {},
        loading,
        keepWebGPU: renderer === 'webgpu',
        onFrame: () => session?.frame(),
      });
      return { canvas, run };
    } catch (e) {
      canvas.remove();
      throw e;
    }
  };
  const { canvas, run } = await open(renderer === 'webgl').catch((e: unknown) => {
    if (!(e instanceof LoadStopped) && renderer !== 'webgl' && (e as { webgpu?: boolean }).webgpu) return open(true);
    throw e;
  });
  const { demo } = run;
  const friends = (session = new Session(demo));
  demo.cavePowers.tell = text => friends.notify(text);

  const resize = new ResizeObserver(() => demo.resize(canvas.clientWidth, canvas.clientHeight));
  resize.observe(canvas);
  const watch = setInterval(() => {
    if (!run.fault) return;
    clearInterval(watch);
    if (run.backend === 'WebGPU') reloadOnWebGL();
    else onFault(run.fault);
  }, 500);
  const controls = attachControls(
    stage,
    { input: i => friends.setInput(i), reset: () => friends.backToGate() || demo.backToRoad(), look: o => demo.setLook(o) },
    loadBindings(),
  );
  const stops = [
    () => controls.stop(),
    () => friends.stop(),
    mountFullscreen(stage),
    startSound(demo),
    () => resize.disconnect(),
    () => clearInterval(watch),
    () => run.stop(),
    () => canvas.remove(),
  ];
  // For browser tests and the console.
  (window as unknown as { jeepWorld?: typeof run }).jeepWorld = run;

  const { vehicle } = demo;
  let summon = params.has('tornado');
  return {
    session: friends,
    world: demo.world,
    where: () => ({ x: vehicle.x, z: vehicle.z, heading: vehicle.heading }),
    stats: () => readStats(run),
    benchmark: async (stop, told) => {
      while (!demo.settled && !stop.aborted) await new Promise(r => setTimeout(r, 200));
      const result = await runBenchmark(demo, stop, told);
      friends.resume();
      return result;
    },
    tornado: () => demo.tornado.view,
    air: () => demo.air,
    readout: () => ({
      boost: vehicle.boost.level,
      boosting: vehicle.boosting,
      fastRefill: vehicle.airborne && vehicle.boost.level < 1,
      kmh: Math.round(Math.abs(vehicle.speed) * 3.6),
    }),
    setPlaying(on) {
      friends.setPlaying(on);
      controls.setEnabled(on);
      if (on && summon) {
        summon = false;
        demo.tornado.summon();
      }
      if (on) canvas.focus({ preventScroll: true });
    },
    setBindings: b => controls.setBindings(b),
    stop: () => stops.forEach(stop => stop()),
  };
}
