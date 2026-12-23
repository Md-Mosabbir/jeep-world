/**
 * Starts the whole game inside an element and hands back a way to stop it.
 * This is the only file the React side needs.
 *
 * ?renderer=webgl|webgpu picks the backend, ?quality=low|medium|high the detail.
 */
import { attachControls } from './controls';
import { mountFullscreen } from './fullscreen';
import { startScene } from './live';
import type { AirView } from './scene/airscore';
import { isQualityName } from './scene/quality';
import { startSound } from './sound';
import { isTouchScreen } from './touchpad';

export interface Game {
  /** The air-time score right now. */
  air: () => AirView;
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

/** `onFault` is called if the graphics fail for good after a normal start. */
export async function startGame(stage: HTMLElement, onFault: (why: string) => void): Promise<Game> {
  const params = new URLSearchParams(location.search);
  const renderer = params.get('renderer');
  const picked = params.get('quality');

  const open = async (forceWebGL: boolean) => {
    const canvas = addCanvas(stage);
    try {
      const run = await startScene(canvas, {
        quality: isQualityName(picked) ? picked : isTouchScreen() ? 'low' : 'medium',
        forceWebGL,
        keepWebGPU: renderer === 'webgpu',
        mode: 'scheduled',
      });
      return { canvas, run };
    } catch (e) {
      canvas.remove();
      throw e;
    }
  };
  const { canvas, run } = await open(renderer === 'webgl').catch((e: unknown) => {
    if (renderer !== 'webgl' && (e as { webgpu?: boolean }).webgpu) return open(true);
    throw e;
  });
  const { demo } = run;

  const resize = new ResizeObserver(() => demo.resize(canvas.clientWidth, canvas.clientHeight));
  resize.observe(canvas);
  const watch = setInterval(() => {
    if (!run.fault) return;
    clearInterval(watch);
    if (run.backend === 'WebGPU') reloadOnWebGL();
    else onFault(run.fault);
  }, 500);
  const stops = [
    attachControls(canvas, { input: i => demo.setInput(i), autopilot: on => demo.setAutopilot(on) }, stage),
    mountFullscreen(stage),
    startSound(demo),
    () => resize.disconnect(),
    () => clearInterval(watch),
    () => run.stop(),
    () => canvas.remove(),
  ];
  // For browser tests and the console.
  (window as unknown as { jeepWorld?: typeof run }).jeepWorld = run;

  return { air: () => demo.air, stop: () => stops.forEach(stop => stop()) };
}
