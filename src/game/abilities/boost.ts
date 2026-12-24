/**
 * Boost. On the ground it is free and never runs out. In the air it burns the
 * meter, which refills by itself: always on the ground, faster in the air when
 * not boosting, and faster still while spinning.
 */
export const BOOST = {
  /** Share of the tank used per second, in the air only. */
  use: 0.33,
  /** Share refilled per second: on the ground, in the air, and extra while spinning in the air. */
  refillGround: 0.12,
  refillAir: 0.18,
  refillSpin: 0.12,
  /** An empty tank needs this much before boost starts again, so it can't stutter. */
  restart: 0.08,
};

export class BoostMeter {
  /** 0 empty, 1 full. */
  level = 1;
  /** How many times faster it burns than usual (races set this). */
  burn = 1;
  /** Seconds left of a tank that stays full: the great crystals' gift. */
  gift = 0;
  private dry = false;

  /** Advances the meter and says whether boost pushes in this step. */
  step(dt: number, wanted: boolean, airborne: boolean, spinning: boolean): boolean {
    if (this.dry && this.level >= BOOST.restart) this.dry = false;
    const on = wanted && (!airborne || !this.dry);
    let rate = airborne ? BOOST.refillAir + (spinning ? BOOST.refillSpin : 0) : BOOST.refillGround;
    if (on && airborne) rate -= BOOST.use * this.burn;
    this.level = Math.min(1, Math.max(0, this.level + rate * dt));
    if (this.gift > 0) {
      this.gift -= dt;
      this.level = 1;
    }
    if (this.level === 0) this.dry = true;
    return on;
  }
}
