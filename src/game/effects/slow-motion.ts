/**
 * Bruno Simon's bullet time (folio-2025, Time.js; MIT): a big blast slows the
 * world to a quarter speed at once, holds it for a second and a half, then
 * lets it run back up slowly. His numbers.
 */
const SLOWEST = 0.25;
const HOLD = 1.5;
/** How fast it sets in and lets go (per second). */
const IN = 3;
const OUT = 0.3;

export class SlowMotion {
  /** Off in races, where everyone has to run on the same clock. */
  allowed = true;
  /** How fast the world runs: 1 is normal. */
  pace = 1;
  private hold = 0;
  private depth = 0;

  start(): void {
    if (this.allowed) this.hold = HOLD;
  }

  /** Every frame, with the real time that passed. Gives the time that passes in the world. */
  step(dt: number): number {
    if (!this.allowed) this.hold = this.depth = 0;
    this.depth = Math.min(1, Math.max(0, this.depth + (this.hold > 0 ? IN : -OUT) * dt));
    this.hold = Math.max(0, this.hold - dt);
    this.pace = 1 + (SLOWEST - 1) * this.depth;
    return dt * this.pace;
  }
}
