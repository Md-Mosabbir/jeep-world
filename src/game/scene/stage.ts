/**
 * The Three.js side of a job. A layer does one job's work: it draws a pass, or
 * only works on the CPU. The jobs themselves are run by @frameslice/kit (see
 * live.ts), which picks what fits in each frame.
 */
import { Color, type Camera, type Object3D, type RenderTarget, type WebGPURenderer } from 'three/webgpu';

export interface Layer {
  /** Builds the shaders before the first frame. */
  compile?(renderer: WebGPURenderer): Promise<void>;
  render(renderer: WebGPURenderer, timeSec: number): void;
}

/** One of the scene's jobs, ready for the scheduler. */
export interface SceneJob {
  name: string;
  priority?: number;
  mandatory?: boolean;
  costHintMs: number;
  color: string;
  hasWork?: () => boolean;
  layer: Layer;
}

const _prevColor = new Color();
const _clear = new Color();

/**
 * Draws one scene into one target (null = canvas) and puts the renderer's
 * target, clear color and autoClear back afterwards. `clear` false draws on
 * top of what the target already holds. For extra passes inside a layer
 * (a trail map, blur passes), so every pass is timed as part of that job.
 */
export function renderPass(
  renderer: WebGPURenderer,
  scene: Object3D,
  camera: Camera,
  target: RenderTarget | null,
  clear = true,
  clearColor = 0x000000,
  clearAlpha = 0,
): void {
  const prevTarget = renderer.getRenderTarget();
  const prevAutoClear = renderer.autoClear;
  const prevAlpha = renderer.getClearAlpha();
  renderer.getClearColor(_prevColor);
  renderer.setRenderTarget(target);
  renderer.setClearColor(_clear.set(clearColor), clearAlpha);
  try {
    renderer.autoClear = clear;
    renderer.render(scene, camera);
  } finally {
    renderer.autoClear = prevAutoClear;
    renderer.setClearColor(_prevColor, prevAlpha);
    renderer.setRenderTarget(prevTarget);
  }
}

interface BackendLike {
  isWebGPUBackend?: boolean;
  device?: { queue: { onSubmittedWorkDone(): Promise<void> } } | null;
  gl?: WebGL2RenderingContext | null;
}
const backendOf = (r: WebGPURenderer) => r.backend as unknown as BackendLike;

export const backendName = (r: WebGPURenderer) => (backendOf(r).isWebGPUBackend ? 'WebGPU' : 'WebGL 2');

/** Resolves once the GPU has finished what it was given so far. */
export async function gpuIdle(r: WebGPURenderer): Promise<void> {
  const { device, gl } = backendOf(r);
  if (device) return device.queue.onSubmittedWorkDone();
  gl?.finish();
}

interface AdapterLike {
  isFallbackAdapter?: boolean;
  info?: { description?: string; vendor?: string; architecture?: string; isFallbackAdapter?: boolean };
}
/** CPU renderers that pass for a GPU: SwiftShader, llvmpipe, lavapipe, WARP. */
const SOFTWARE_ADAPTER = /swiftshader|llvmpipe|lavapipe|softpipe|warp|basic render/i;

/**
 * What WebGPU the browser offers: 'hardware', 'software' (a fallback adapter
 * that draws on the CPU, such as SwiftShader when the graphics driver is
 * blocked), or 'none'.
 */
export async function webGPUAdapterKind(): Promise<'hardware' | 'software' | 'none'> {
  const gpu = (
    globalThis.navigator as (Navigator & { gpu?: { requestAdapter(o?: object): Promise<AdapterLike | null> } }) | undefined
  )?.gpu;
  if (!gpu) return 'none';
  try {
    const a = await gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!a) return 'none';
    const info = a.info;
    const name = [info?.description, info?.vendor, info?.architecture].filter(Boolean).join(' ');
    return a.isFallbackAdapter || info?.isFallbackAdapter || SOFTWARE_ADAPTER.test(name) ? 'software' : 'hardware';
  } catch {
    return 'none';
  }
}

