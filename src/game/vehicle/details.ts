/**
 * The small things a jeep does by itself: indicators that blink while it
 * turns (after Bruno Simon's VisualVehicle.js, folio-2025), hazard lights on
 * its roof, lamps for the dark, wipers in the rain and an aerial that whips
 * about. Every jeep has one of these, a friend's too: it only needs to know
 * where the jeep is and its signs.
 */

/** What a jeep tells the world, one bit each. They travel with its pose, so keep the numbers. */
export const SIGN = { boost: 1, horn: 2, left: 4, right: 8, brake: 16 } as const;
const BOTH = SIGN.left | SIGN.right;

/** An indicator is lit this long, then dark as long (s). His is 0.8; a little livelier. */
export const BLINK = 0.4;
/** Steering this far, for this long, is a turn and not a correction. */
const TURN = { steer: 0.4, hold: 0.12 };
/** A tap on the horn still sounds this long (s). */
export const HORN_MIN = 0.2;

export interface JeepNow {
  x: number;
  z: number;
  heading: number;
  signs: number;
  /** How dark it is, and how hard it rains (0..1). */
  dark: number;
  rain: number;
}

const near = (from: number, to: number, share: number) => from + (to - from) * Math.min(1, share);
const clamp = (x: number, most: number) => Math.max(-most, Math.min(most, x));

export class JeepDetails {
  /** Brightness of the lamps, 0..1. */
  left = 0;
  right = 0;
  reverse = 0;
  brake = 0;
  head = 0;
  /** The wipers' swing, 0 (at rest) to 1. */
  wiper = 0;
  /** How far the aerial's tip is bent along and across the jeep (m). */
  readonly whip = { along: 0, across: 0 };
  /** Clicks of the indicator's relay so far, for the sound. */
  clicks = 0;

  private lit = 0;
  private running = false;
  private until = 0;
  private sweep = 0;
  private readonly bend = { along: 0, across: 0 };
  private last: { x: number; z: number; heading: number } | null = null;
  private speed = 0;

  step(dt: number, now: JeepNow): void {
    if (dt <= 0) return;
    this.blink(dt, now.signs & BOTH);
    const bulb = dt * 24;
    this.left = near(this.left, this.lit & SIGN.left ? 1 : 0, bulb);
    this.right = near(this.right, this.lit & SIGN.right ? 1 : 0, bulb);
    this.brake = near(this.brake, now.signs & SIGN.brake ? 1 : 0, dt * 14);

    this.move(dt, now);
    this.reverse = near(this.reverse, this.speed < -0.6 && !(now.signs & SIGN.brake) ? 1 : 0, bulb);
    // The horn flashes the headlamps.
    this.head = near(this.head, now.signs & SIGN.horn ? 1 : 0.85 * now.dark, dt * (now.signs & SIGN.horn ? 24 : 5));

    // The wipers finish their stroke before they rest.
    if (now.rain > 0.12 || this.sweep > 0) {
      this.sweep += dt * (0.7 + 0.6 * now.rain);
      if (this.sweep >= 1) this.sweep = now.rain > 0.12 ? this.sweep % 1 : 0;
    }
    this.wiper = 0.5 - 0.5 * Math.cos(this.sweep * 2 * Math.PI);
  }

  private blink(dt: number, want: number): void {
    this.until -= dt;
    // Another side starts at once; the same side keeps its beat.
    if (want && (!this.running || (this.lit && this.lit !== want))) {
      if (!this.running) this.clicks++;
      this.running = true;
      this.lit = want;
      this.until = BLINK;
    } else if (this.running && this.until <= 0) {
      this.clicks++;
      this.until = BLINK;
      if (this.lit) this.lit = 0;
      else if (want) this.lit = want;
      else {
        this.clicks--;
        this.running = false;
      }
    }
  }

  /** The aerial is a spring that the jeep's own pushes and the wind bend. */
  private move(dt: number, { x, z, heading }: JeepNow): void {
    const was = this.last;
    this.last = { x, z, heading };
    if (!was) return;
    const along = ((x - was.x) * Math.sin(heading) + (z - was.z) * Math.cos(heading)) / dt;
    if (Math.abs(along) > 90) return; // put somewhere else
    const before = this.speed;
    this.speed = near(before, along, dt * 12);
    let turn = heading - was.heading;
    turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
    const push = {
      along: -clamp((this.speed - before) / dt, 30) * 0.9 - this.speed * Math.abs(this.speed) * 0.012,
      across: clamp((this.speed * turn) / dt, 30) * 0.9,
    };
    const h = Math.min(dt, 1 / 30);
    for (const k of ['along', 'across'] as const) {
      this.bend[k] += (push[k] - 130 * this.whip[k] - 3.2 * this.bend[k]) * h;
      this.whip[k] = clamp(this.whip[k] + this.bend[k] * h, 0.4);
    }
  }
}

/** Turns the driver's wishes into signs. */
export class Signaller {
  signs = 0;
  private turning = 0;
  private stuck = 0;
  private horn = 0;
  private held = false;

  step(dt: number, d: { steer: number; horn: boolean; braking: boolean; boosting: boolean; upright: boolean; falling: boolean }): void {
    this.turning = Math.abs(d.steer) > TURN.steer ? this.turning + dt : 0;
    // On its roof or side: both indicators, as after any accident.
    this.stuck = d.upright || d.falling ? 0 : this.stuck + dt;
    this.horn = d.horn && !this.held ? HORN_MIN : this.horn - dt;
    this.held = d.horn;
    this.signs =
      (d.boosting ? SIGN.boost : 0) |
      (d.horn || this.horn > 0 ? SIGN.horn : 0) |
      (this.stuck > 0.3 ? BOTH : this.turning > TURN.hold ? (d.steer > 0 ? SIGN.left : SIGN.right) : 0) |
      (d.braking ? SIGN.brake : 0);
  }
}
