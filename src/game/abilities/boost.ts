/**
 * The boost meter. Boost never runs out for good: the tank refills by itself,
 * faster in the air and faster still while spinning.
 */
export const BOOST = {
  /** Share of the tank used per second. */
  use: 0.33,
  /** Share refilled per second: on the ground, in the air, and extra while spinning in the air. */
  refillGround: 0.12,
  refillAir: 0.18,
  refillSpin: 0.12,
  /** On the ground, the refill waits this long after boosting (s). */
  delay: 0.25,
  /** An empty tank needs this much before boost starts again, so it can't stutter. */
  restart: 0.08,
};

export class BoostMeter {
  /** 0 empty, 1 full. */
  level = 1;
  private dry = false;
  private sinceUse = Infinity;

  /** Advances the meter and says whether boost pushes in this step. */
  step(dt: number, wanted: boolean, airborne: boolean, spinning: boolean): boolean {
    if (this.dry && this.level >= BOOST.restart) this.dry = false;
    const on = wanted && !this.dry && this.level > 0;
    this.sinceUse = on ? 0 : this.sinceUse + dt;
    let rate = on ? -BOOST.use : 0;
    if (airborne) rate += BOOST.refillAir + (spinning ? BOOST.refillSpin : 0);
    else if (this.sinceUse >= BOOST.delay) rate += BOOST.refillGround;
    this.level = Math.min(1, Math.max(0, this.level + rate * dt));
    if (this.level === 0) this.dry = true;
    return on;
  }
}
