/**
 * The benchmark under Graphics: the same three drives on every device, and how
 * many pictures a second it showed on each. For the processor's share alone,
 * without a screen, there is tools/bench.mjs.
 */
import type { Demo } from './scene';
import { QUALITY_ORDER, type QualityName } from './scene/quality';

/** Seconds to settle at each place, and seconds measured. */
const SETTLE = 3;
const MEASURE = 8;

interface Stop {
  name: string;
  begin(d: Demo): void;
  /** Every frame, with the seconds since it began. */
  drive?(d: Demo, t: number): void;
}

const STOPS: readonly Stop[] = [
  {
    name: 'On the road',
    begin(d) {
      d.teleport(d.world.roadX(300), 300, 0);
      d.setAutopilot(true);
    },
  },
  {
    // New ground all the time: the most work there is.
    name: 'Open land, full boost',
    begin(d) {
      d.setAutopilot(false);
      d.teleport(-1800, -900, 0.8);
    },
    drive: d => d.setInput({ throttle: 1, steer: 0, boost: true }),
  },
  {
    name: 'In a cave',
    begin(d) {
      const { hall } = d.world.sites.cavesNear(172, -604)[0]!;
      d.setAutopilot(false);
      d.teleport(hall.x, hall.z, 0);
      d.vehicle.setPose({ position: [hall.x, hall.floor + 1.2, hall.z], quaternion: [0, 0, 0, 1] });
    },
    drive: (d, t) => d.setInput({ throttle: 0.5, steer: t % 2 < 1 ? 1 : -1 }),
  },
];
export const BENCH_SECONDS = STOPS.length * (SETTLE + MEASURE);

export interface PlaceResult {
  name: string;
  fps: number;
  /** The rate over the slowest 1 in 100 frames: what a stutter feels like. */
  low: number;
  /** Share of the full picture size it was drawn at; less when the graphics card couldn't keep up. */
  scale: number;
}
export interface BenchResult {
  quality: QualityName;
  graphics: string;
  places: readonly PlaceResult[];
  /** All places together. */
  fps: number;
  low: number;
  scale: number;
}

/** Frame rate over all of these gaps (ms), and over the slowest 1 in 100. */
export function rates(gaps: readonly number[]): { fps: number; low: number } {
  if (!gaps.length) return { fps: 0, low: 0 };
  const mean = (a: readonly number[]) => a.reduce((s, g) => s + g, 0) / a.length;
  const slowest = [...gaps].sort((a, b) => b - a).slice(0, Math.max(1, Math.round(gaps.length / 100)));
  return { fps: Math.round(1000 / mean(gaps)), low: Math.round(1000 / mean(slowest)) };
}

/** Which quality to try after this result; the same one when it fits. */
export function suggest({ quality, fps, low, scale }: Pick<BenchResult, 'quality' | 'fps' | 'low' | 'scale'>): QualityName {
  const at = QUALITY_ORDER.indexOf(quality);
  if (fps < 45 || scale < 0.8) return QUALITY_ORDER[Math.max(0, at - 1)]!;
  if (fps >= 57 && low >= 45 && scale > 0.99) return QUALITY_ORDER[Math.min(QUALITY_ORDER.length - 1, at + 1)]!;
  return quality;
}

/**
 * Drives the three stops. `told` hears the place and the seconds left. Null when it was
 * stopped, or the page was hidden. Afterwards the jeep is back where it was.
 */
export function runBenchmark(demo: Demo, stop: AbortSignal, told: (place: string, left: number) => void): Promise<BenchResult | null> {
  const { vehicle, tornado } = demo;
  const back = { x: vehicle.x, z: vehicle.z, heading: vehicle.heading };
  demo.setWeather('clear');
  demo.setSeason('summer');
  demo.setTimeOfDay('day', false);
  const gripped = tornado.grips;
  tornado.grips = false;

  return new Promise<BenchResult | null>(resolve => {
    const all: number[] = [];
    const places: PlaceResult[] = [];
    let k = -1;
    let began = 0;
    let last = 0;
    let gaps: number[] = [];
    let scales = 0;
    const end = (r: BenchResult | null) => {
      demo.setInput({ throttle: 0, steer: 0, brake: true });
      demo.teleport(back.x, back.z, back.heading);
      demo.setWeather('auto');
      demo.setSeason('auto');
      demo.setTimeOfDay('day', true);
      tornado.grips = gripped;
      resolve(r);
    };
    const frame = (now: number) => {
      if (stop.aborted || document.hidden) return end(null);
      if (k < 0 || now - began > (SETTLE + MEASURE) * 1000) {
        if (k >= 0) {
          places.push({ name: STOPS[k]!.name, ...rates(gaps), scale: scales / Math.max(1, gaps.length) });
          all.push(...gaps);
        }
        if (++k === STOPS.length) {
          const scale = places.reduce((s, p) => s + p.scale, 0) / places.length;
          return end({ quality: demo.quality.name, graphics: demo.backend, places, ...rates(all), scale });
        }
        STOPS[k]!.begin(demo);
        gaps = [];
        scales = 0;
        // Building the place at once takes a while; that is not part of it.
        began = last = performance.now();
      }
      const t = (now - began) / 1000;
      STOPS[k]!.drive?.(demo, t);
      if (t > SETTLE) {
        gaps.push(now - last);
        scales += demo.renderScale;
      }
      last = now;
      told(STOPS[k]!.name, Math.ceil((STOPS.length - k) * (SETTLE + MEASURE) - Math.max(0, t)));
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}
