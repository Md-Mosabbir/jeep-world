/**
 * Fewer pixels when the graphics card can't keep up. It watches the time
 * between frames; when that is long although our own code is quick, it draws
 * the scene smaller, a step at a time, and goes back up when there is room.
 * If fewer pixels turn out not to help, it leaves the picture sharp.
 */
const STEPS = [1, 0.85, 0.72, 0.6] as const;
/** Frames in one look, and frames left out after a change. */
const LOOK = 50;
const SETTLE = 15;
/** Longer than this between frames is too slow (ms); under `ROOM` there may be room for more. */
const SLOW = 20;
const ROOM = 17.4;
/** Share of a frame our own code may take before it counts as the cause. */
const OURS = 0.7;
/** Fewer pixels have helped if frames now take this share of the time or less. */
const HELPED = 0.88;
/** Good looks in a row before trying a sharper picture; four times as many each time that fails. */
const PATIENCE = 8;

const middle = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]!;

export class AutoResolution {
  private gaps: number[] = [];
  private work: number[] = [];
  private at = 0;
  private skip = 120;
  private good = 0;
  private patience = PATIENCE;
  private tried = false;
  /** How long frames took at full size. */
  private full = 0;
  private given = false;

  /** The share of the full width and height to draw. */
  get scale(): number {
    return STEPS[this.at]!;
  }

  /** After each frame: ms since the last one and ms our own code took. True when `scale` has changed. */
  frame(gap: number, work: number): boolean {
    // A hidden page or a hitch says nothing about the card.
    if (this.given || gap > 250) return false;
    if (this.skip > 0) return this.skip--, false;
    this.gaps.push(gap);
    this.work.push(work);
    if (this.gaps.length < LOOK) return false;
    const g = middle(this.gaps);
    const w = middle(this.work);
    this.gaps = [];
    this.work = [];
    return this.judge(g, w);
  }

  private judge(gap: number, work: number): boolean {
    if (gap > SLOW && work < gap * OURS) {
      if (this.tried) this.patience *= 4;
      this.tried = false;
      this.good = 0;
      if (this.at === 0) this.full = gap;
      if (this.at < STEPS.length - 1) return this.to(this.at + 1);
      if (gap <= this.full * HELPED) return false;
      this.given = true;
      return this.to(0);
    }
    this.tried = false;
    this.good = gap < ROOM ? this.good + 1 : 0;
    if (this.at === 0 || this.good < this.patience) return false;
    this.good = 0;
    this.tried = true;
    return this.to(this.at - 1);
  }

  private to(step: number): true {
    this.at = step;
    this.skip = SETTLE;
    return true;
  }
}
