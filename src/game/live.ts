/**
 * The scene and its frame loop. Every piece of per-frame work is a job given
 * to @frameslice/kit, which runs what fits in the frame's budget: the picture
 * is drawn every frame, and work such as building new land waits its turn.
 */
import { createScheduler, type Kit } from '@frameslice/kit';
import { AutoResolution } from './auto-resolution';
import { LoadStopped, unlessStuck, type Loading } from './loading';
import type { Demo, DemoOptions } from './scene';
import { QUALITY, type QualityName } from './scene/quality';
import { webGPUAdapterKind } from './scene/stage';

/** Time for jobs in each frame, leaving the rest of 16.7 ms to the physics and the browser. */
export const BUDGET_MS = 9;
/**
 * What the other jobs may always share, however long drawing takes. With a fixed budget, a slow
 * computer spends it all on drawing, and the grass and the minimap then move twice a second.
 */
const SHARE_MS = 4;
export const budgetFor = (drawMs: number) => Math.max(BUDGET_MS, drawMs + SHARE_MS);
/** And this much more while the world is still coming up round the jeep: a few seconds of slightly longer frames. */
const RISING_MS = 12;
const ADAPTER_TIMEOUT_MS = 6000;
/** Nothing at all has moved for this long: something is broken, not slow. */
const STUCK_MS = 60000;

export function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what} took longer than ${ms / 1000} s`)), ms);
    p.then(
      v => (clearTimeout(t), resolve(v)),
      e => (clearTimeout(t), reject(e)),
    );
  });
}

export function message(err: unknown): string {
  if (err instanceof Error) return err.message || err.name;
  return String(err);
}

/** Uncaptured GPU errors, and failed frames in a row, before the scene counts as broken. */
const MAX_GPU_ERRORS = 5;
const MAX_LOOP_FAILURES = 30;

export interface SceneRun {
  demo: Demo;
  /** The scheduler. `stats()` tells what each job costs and how often it ran. */
  kit: Kit;
  readonly backend: string;
  /** Set once the scene can no longer draw. The page then restarts on WebGL 2, or says so. */
  readonly fault: string | null;
  stop(): void;
}

/** Thrown by startScene. `webgpu` says whether it was trying WebGPU, so the caller can retry on WebGL 2. */
export class SceneStartError extends Error {
  constructor(
    msg: string,
    readonly webgpu: boolean,
  ) {
    super(msg);
    this.name = 'SceneStartError';
  }
}

export interface StartOptions {
  quality: QualityName;
  forceWebGL: boolean;
  /** Keep WebGPU even when it is a software one or very slow (?renderer=webgpu, for testing). */
  keepWebGPU?: boolean;
  demo?: Partial<DemoOptions>;
  /** Hears how far it is; stops it when it is no longer wanted. */
  loading: Loading;
  /** Called after every frame. */
  onFrame?: () => void;
}

interface GpuDeviceLike extends EventTarget {
  lost?: Promise<{ message: string; reason: string }>;
}

export async function startScene(canvas: HTMLCanvasElement, opts: StartOptions): Promise<SceneRun> {
  const kind = opts.forceWebGL
    ? 'none'
    : await withTimeout(webGPUAdapterKind(), ADAPTER_TIMEOUT_MS, 'Asking for a GPU').catch(() => 'none' as const);
  // A software GPU draws on the CPU: WebGL 2 is faster, unless the tester asked for WebGPU.
  const webgpu = kind === 'hardware' || (kind === 'software' && !!opts.keepWebGPU);
  if (!webgpu && !document.createElement('canvas').getContext('webgl2'))
    throw new SceneStartError('This browser has neither WebGPU nor WebGL 2 turned on.', false);

  let fault: string | null = null;
  let gpuErrors = 0;
  const onContextLost = () => (fault ??= 'The WebGL context was lost');
  canvas.addEventListener('webglcontextlost', onContextLost);

  const kit = createScheduler({ budgetMs: BUDGET_MS, policy: 'priority-aging' });
  let demo: Demo;
  try {
    // As long as it takes: on a slow connection this is most of the wait.
    const { createDemo } = await import('./scene');
    demo = await unlessStuck(
      createDemo(canvas, {
        quality: QUALITY[opts.quality],
        forceWebGL: !webgpu,
        loading: opts.loading,
        ...opts.demo,
      }),
      opts.loading,
      STUCK_MS,
      'Setting up the scene',
    );
  } catch (err) {
    if (err instanceof LoadStopped) throw err;
    canvas.removeEventListener('webglcontextlost', onContextLost);
    throw new SceneStartError(message(err), webgpu);
  }
  const device = (demo.renderer.backend as unknown as { device?: GpuDeviceLike }).device;
  device?.addEventListener('uncapturederror', e => {
    const what = (e as Event & { error?: { message?: string } }).error?.message ?? 'GPU error';
    console.warn('[game] GPU:', what);
    if (++gpuErrors >= MAX_GPU_ERRORS) fault ??= `The GPU reported ${gpuErrors} errors, the last: ${what}`;
  });
  let stopped = false;
  void device?.lost?.then(info => {
    if (!stopped) fault ??= `The GPU was lost: ${info.message || info.reason}`;
  });

  for (const { layer, name, mandatory, ...job } of demo.jobs)
    kit.submit({
      ...job,
      name,
      ...(mandatory ? { mandatory, last: true } : {}),
      run: () => layer.render(demo.renderer, demo.now()),
    });

  let failures = 0;
  let last = Number.NaN;
  const pixels = new AutoResolution();
  const probe = webgpu && !opts.keepWebGPU ? new SlowProbe() : null;
  const loop = (now: number) => {
    if (stopped) return;
    // Booked first, so one bad frame never ends the loop.
    requestAnimationFrame(loop);
    const began = performance.now();
    try {
      demo.advance();
      kit.budgetMs = budgetFor(kit.core.getJob('draw')?.costEstMs ?? 0) + (demo.settled ? 0 : RISING_MS);
      kit.tick();
      opts.onFrame?.();
      failures = 0;
    } catch (err) {
      if (failures++ === 0) console.warn('[game] frame failed', err);
      if (failures >= MAX_LOOP_FAILURES) fault ??= `Every frame fails: ${message(err)}`;
    }
    if (last < now && pixels.frame(now - last, performance.now() - began)) demo.setRenderScale(pixels.scale);
    last = now;
    if (probe?.frame(now, true)) fault ??= probe.verdict();
  };
  requestAnimationFrame(loop);

  return {
    demo,
    kit,
    backend: demo.backend,
    get fault() {
      return fault;
    },
    stop() {
      if (stopped) return;
      stopped = true;
      canvas.removeEventListener('webglcontextlost', onContextLost);
      demo.dispose();
    },
  };
}

/** Start of the fault text when WebGPU runs but far too slowly; main.ts keys on it. */
export const TOO_SLOW = 'WebGPU too slow in this browser';

/**
 * Times the first new pictures on WebGPU. Some browsers hand out a WebGPU
 * adapter that runs, but every picture takes a second to reach the screen
 * (Chromium on Linux with a GL compositor copies each WebGPU frame across and
 * waits for it). WebGL 2 runs the same scene at 60 fps there, so a median gap
 * over SLOW_MS between new pictures moves the page to WebGL 2.
 */
export class SlowProbe {
  // A phone can draw a few slow frames while it settles (shaders, uploads,
  // thermal), so wait 3 s and switch only on a clear stall: 300 ms a picture
  // over 12 pictures. A real broken path runs near one picture a second.
  static readonly WARMUP_MS = 3000;
  static readonly GAPS = 12;
  static readonly SLOW_MS = 300;
  private start = -1;
  private last = -1;
  private gaps: number[] = [];
  private done = false;

  /** One display frame. Returns true once, when the frames were too slow. */
  frame(now: number, drew: boolean): boolean {
    if (this.done) return false;
    if (this.start < 0) this.start = now;
    // The first frames compile shaders and upload the world: skip them.
    if (now - this.start < SlowProbe.WARMUP_MS || !drew) return false;
    if (this.last >= 0) this.gaps.push(now - this.last);
    this.last = now;
    if (this.gaps.length < SlowProbe.GAPS) return false;
    this.done = true;
    return this.median() > SlowProbe.SLOW_MS;
  }

  median(): number {
    const g = [...this.gaps].sort((a, b) => a - b);
    return g.length ? ((g[(g.length - 1) >> 1] ?? 0) + (g[g.length >> 1] ?? 0)) / 2 : 0;
  }

  verdict(): string {
    return `${TOO_SLOW}: new pictures took ${Math.round(this.median())} ms each`;
  }
}
