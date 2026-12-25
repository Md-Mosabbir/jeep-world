/**
 * Getting the game ready without freezing the page. The work is cut into
 * pieces; between them the browser gets a turn to draw and to hear clicks, and
 * the loading screen is told how far it is.
 */

/** What is being done, and how much of the whole wait it ends at (0..1). */
export const STAGES = {
  engine: 0.3,
  parts: 0.6,
  land: 0.75,
  paint: 1,
} as const;
export type Stage = keyof typeof STAGES;
const ORDER = Object.keys(STAGES) as Stage[];

export interface Progress {
  stage: Stage;
  /** 0..1 of everything. */
  done: number;
}

/** Work this long (ms) before the browser gets its turn. */
const SLICE_MS = 24;

/** Lets the browser draw and handle input, then goes on. Works in a hidden tab too. */
export function breathe(): Promise<void> {
  return new Promise(resolve => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

/** Resolves after the next picture, or soon anyway when none are drawn. */
export function nextFrame(): Promise<void> {
  return new Promise(resolve => {
    const late = setTimeout(resolve, 120);
    if (typeof requestAnimationFrame === 'function')
      requestAnimationFrame(() => {
        clearTimeout(late);
        resolve();
      });
  });
}

export class LoadStopped extends Error {}

export class Loading {
  private rested = performance.now();
  private at = 0;
  /** When it last got on with something (performance.now()). */
  heard = performance.now();

  constructor(
    private readonly told: (p: Progress) => void = () => {},
    private readonly signal?: AbortSignal,
  ) {}

  /** How far a stage is (0..1). Never goes back. */
  tell(stage: Stage, share: number): void {
    this.heard = performance.now();
    const from = STAGES[ORDER[ORDER.indexOf(stage) - 1]!] ?? 0;
    const done = from + (STAGES[stage] - from) * Math.min(1, Math.max(0, share));
    if (done <= this.at) return;
    this.at = done;
    this.told({ stage, done });
  }

  /** Between two pieces of work: gives the browser its turn when it has waited long enough. */
  async beat(stage: Stage, share: number): Promise<void> {
    this.tell(stage, share);
    if (performance.now() - this.rested > SLICE_MS) {
      await breathe();
      this.rested = performance.now();
    }
    if (this.signal?.aborted) throw new LoadStopped('stopped');
  }
}

/**
 * Fails only when nothing at all has moved for `ms`. However slow a phone or a
 * connection is, the game keeps loading for as long as it gets anywhere.
 */
export function unlessStuck<T>(p: Promise<T>, loading: Loading, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let quiet = 0;
    let last = loading.heard;
    // Counted in turns of the clock, so one long piece of work is one turn however long it took.
    const every = Math.min(1000, ms / 4);
    const t = setInterval(() => {
      quiet = loading.heard === last ? quiet + every : 0;
      last = loading.heard;
      if (quiet < ms) return;
      clearInterval(t);
      reject(new Error(`${what} got stuck`));
    }, every);
    p.then(
      v => (clearInterval(t), resolve(v)),
      e => (clearInterval(t), reject(e)),
    );
  });
}
