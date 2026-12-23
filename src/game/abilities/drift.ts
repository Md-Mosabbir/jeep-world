/**
 * Drift, in the style of Rocket League's powerslide: holding the button lets
 * the tyres slide sideways and turns the nose more, but never brakes. Grip
 * goes quickly and comes back slowly, so a slide ends smoothly.
 */
export const DRIFT = {
  /** How fast the slide comes in and goes out (per second). */
  rise: 5,
  fall: 2,
  /** Sideways grip left in a full slide. */
  grip: 0.1,
  /** How much more the nose turns in a full slide. */
  steer: 1.6,
};

export class Drift {
  /** 0 full grip, 1 full slide. */
  amount = 0;

  step(dt: number, held: boolean): void {
    this.amount = held
      ? Math.min(1, this.amount + DRIFT.rise * dt)
      : Math.max(0, this.amount - DRIFT.fall * dt);
  }

  get grip(): number {
    return 1 + (DRIFT.grip - 1) * this.amount;
  }

  get steer(): number {
    return 1 + (DRIFT.steer - 1) * this.amount;
  }
}
