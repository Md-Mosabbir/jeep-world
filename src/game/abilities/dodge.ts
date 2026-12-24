/**
 * The second jump, after Rocket League: with no direction held it is another
 * hop, with one held it is a flip that kicks the jeep that way. The rules and
 * times are those of RocketSim (MIT), which rebuilt them from the real game;
 * speeds are scaled to our gravity.
 */
import { clamp1, type V3 } from '../physics/math';

export const DODGE = {
  /** The second jump must come this soon after the first one (s). Driven off an edge, it waits. */
  window: 1.45,
  /** Sticks pushed less than this in all give a plain second hop. */
  deadzone: 0.5,
  hop: 5,
  /** The kick (m/s). Sideways and backwards ones grow with speed. */
  kick: 8.5,
  /** How long the flip turns the jeep (s), and how fast (rad/s). */
  time: 0.65,
  spin: 7.6,
  /** From here on it stops falling or rising, so a flip hangs in the air (s). */
  floats: 0.15,
  sinks: 0.21,
  /** Tipping by hand waits until the flip is over (s). */
  locked: 0.95,
  /** The speed the kicks are worked out against (m/s). */
  topSpeed: 40,
};
/** What is left of the climbing speed after a step of 1/120 s while it floats. */
const FLOAT = 0.65;
/** How quickly the spin reaches the flip's, and how quickly a cancel stops it (per second). */
const WIND = 40;
const CATCH = 14;

/** Which way the sticks point: 1 is forward, and 1 is left. */
export interface Aim {
  ahead: number;
  left: number;
}

export class Dodge {
  /** Seconds into the flip, or null when there is none. */
  private t: number | null = null;
  private aim: Aim = { ahead: 0, left: 0 };
  private sinceJump = Infinity;
  private spent = false;

  /** Flips and second hops so far, for sounds and tests. */
  count = 0;

  get flipping(): boolean {
    return this.t !== null && this.t < DODGE.time;
  }

  /** Whether the flip still has hold of the nose. */
  get locked(): boolean {
    return this.t !== null && this.t < DODGE.locked;
  }

  /** Whether a second jump is there to use. */
  get ready(): boolean {
    return !this.spent && (this.sinceJump === Infinity || this.sinceJump < DODGE.window);
  }

  /** Left the ground with a jump. */
  jumped(): void {
    this.sinceJump = 0;
  }

  /** Every step: on enough wheels the second jump comes back. */
  step(dt: number, grounded: boolean): void {
    this.sinceJump += dt;
    if (this.t !== null) this.t += dt;
    if (grounded && this.sinceJump > 0.1) this.reset();
  }

  reset(): void {
    this.t = null;
    this.spent = false;
    this.sinceJump = Infinity;
  }

  /**
   * The second jump. `along` is the speed along the nose. Returns the speed
   * it adds: up with the jeep's own up, ahead and left over the ground.
   */
  use(sticks: Aim, along: number): { up: number; ahead: number; left: number } {
    this.spent = true;
    this.count++;
    const ahead = clamp1(sticks.ahead);
    const left = clamp1(sticks.left);
    if (Math.abs(ahead) + Math.abs(left) < DODGE.deadzone) return { up: DODGE.hop, ahead: 0, left: 0 };
    const long = Math.hypot(ahead, left);
    this.aim = { ahead: snap(ahead / long), left: snap(left / long) };
    this.t = 0;
    const fast = Math.min(1, Math.abs(along) / DODGE.topSpeed);
    // Against the way it is going, the kick is bigger.
    const against = Math.abs(along) < 1.5 ? this.aim.ahead < 0 : this.aim.ahead >= 0 !== along >= 0;
    return {
      up: 0,
      ahead: DODGE.kick * this.aim.ahead * (against ? (16 / 15) * (1 + 1.5 * fast) : 1),
      left: DODGE.kick * this.aim.left * (1 + 0.9 * fast),
    };
  }

  /**
   * The flip's hold on the spin (pitch, yaw, roll in the jeep's own frame,
   * rad/s). Pushing the stick against the flip takes its pitch away: the
   * cancel. The kick stays, and so does the roll.
   */
  turn(spin: V3, stick: number, dt: number): V3 {
    if (!this.flipping) return spin;
    const { ahead, left } = this.aim;
    const cancel = stick * ahead < 0 ? Math.abs(clamp1(stick)) : 0;
    const wind = 1 - Math.exp(-WIND * dt);
    const pitch = spin[0] + (ahead * DODGE.spin - spin[0]) * wind * (1 - cancel);
    return [
      pitch * Math.exp(-CATCH * cancel * dt),
      spin[1],
      spin[2] + (-left * DODGE.spin - spin[2]) * wind * Math.abs(left),
    ];
  }

  /** The climbing speed after a step: in the middle of a flip the jeep hangs. */
  float(climb: number, dt: number): number {
    if (this.t === null || this.t < DODGE.floats || this.t >= DODGE.time) return climb;
    return climb < 0 || this.t < DODGE.sinks ? climb * FLOAT ** (dt * 120) : climb;
  }
}

const snap = (v: number) => (Math.abs(v) < 0.1 ? 0 : v);
