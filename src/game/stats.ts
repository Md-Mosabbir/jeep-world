/** Numbers for the stats view: the scheduler's own count of frames and jobs, and what the renderer draws. */
import type { SceneRun } from './live';
import { JOB_LABELS } from './scene/plan';

export interface JobRow {
  name: string;
  /** Milliseconds one run takes. */
  ms: number;
  /** Share of the recent frames with work for it in which it ran, 0..1. Null: it had nothing to do. */
  ran: number | null;
}

export interface Stats {
  fps: number;
  /** Mean time between frames, and the one that only 1 frame in 20 is slower than. */
  meanMs: number;
  slowMs: number;
  /** Time spent in jobs per frame, and the time they may have. */
  workMs: number;
  budgetMs: number;
  graphics: string;
  width: number;
  height: number;
  draws: number;
  triangles: number;
  jobs: JobRow[];
}

export function readStats({ kit, demo, backend }: Pick<SceneRun, 'kit' | 'demo' | 'backend'>): Stats {
  const s = kit.stats();
  const { drawCalls, triangles } = demo.renderer.info.render;
  const canvas = demo.renderer.domElement;
  return {
    fps: Math.round(s.fps),
    meanMs: s.avgMs,
    slowMs: s.p95Ms,
    workMs: s.workMs,
    budgetMs: s.budgetMs,
    graphics: backend,
    width: canvas.width,
    height: canvas.height,
    draws: drawCalls,
    triangles,
    jobs: s.jobs.map(j => ({
      name: JOB_LABELS[j.name as keyof typeof JOB_LABELS] ?? j.name,
      ms: j.costMs,
      ran: j.ran + j.waited ? j.ran / (j.ran + j.waited) : null,
    })),
  };
}
