/**
 * Dancing, after the lowriders of GTA San Andreas: each wheel's spring is a
 * pump that can push its corner of the jeep up or let it down. Lean forward,
 * back, left or right; both of a pair at once lifts all four. The pumps are
 * quick, so a tap makes the jeep hop.
 */
import { WHEELS, WHEELBASE } from '../vehicle/shape';

export const DANCE = {
  /** How far a pump pushes a corner up, and lets it down (m). */
  up: 0.5,
  down: 0.12,
  /** How fast it does (m/s). */
  rise: 5,
  fall: 2.6,
  /** How far the horn makes one corner jump (m), and for how long (s). */
  hop: 0.2,
  hopTime: 0.09,
};

/** What the dancer holds. */
export interface Moves {
  forward?: boolean;
  back?: boolean;
  left?: boolean;
  right?: boolean;
}

const TRACK = 2 * Math.abs(WHEELS[0]![0]);
const near = (a: number, b: number, step: number) => (a < b ? Math.min(b, a + step) : Math.max(b, a - step));

export class Dance {
  /** How much longer (or shorter) than at rest each spring is, front pair then rear pair (m). */
  readonly lift = [0, 0, 0, 0];
  private readonly up = [false, false, false, false];

  /** Which corner the horn makes jump, and for how much longer. */
  private hopping = { corner: 0, left: 0 };

  /** Makes one corner hop, each time another: Bruno's honk does this too. */
  hop(): void {
    this.hopping = { corner: (this.hopping.corner + 1) % 4, left: DANCE.hopTime };
  }

  step(dt: number, m: Moves | undefined): void {
    const ahead = (m?.forward ? 1 : 0) - (m?.back ? 1 : 0);
    const left = (m?.left ? 1 : 0) - (m?.right ? 1 : 0);
    const all = (m?.forward && m.back) || (m?.left && m.right);
    this.hopping.left -= dt;
    WHEELS.forEach(([x, z], i) => {
      // Left is +x. The side it leans to goes down, the other goes up.
      const lean = -Math.sign(z) * ahead - Math.sign(x) * left;
      const to = all || lean > 0 ? DANCE.up : lean < 0 ? -DANCE.down : this.hopping.left > 0 && this.hopping.corner === i ? DANCE.hop : 0;
      const now = this.lift[i]!;
      this.up[i] = to > 0;
      this.lift[i] = near(now, to, (to > now ? DANCE.rise : DANCE.fall) * dt);
    });
  }

  /** Whether pump i is pushing up: then the spring's damping lets go, for a proper hop. */
  pushing(i: number): boolean {
    return this.up[i]!;
  }

  /** Slope of the lean: towards the nose, and towards the left. */
  get lean(): [ahead: number, left: number] {
    const [a, b, c, d] = this.lift as [number, number, number, number];
    // Wheels: front right, front left, rear right, rear left.
    return [(c + d - a - b) / 2 / WHEELBASE, (a + c - b - d) / 2 / TRACK];
  }

  get dancing(): boolean {
    return this.lift.some(l => l !== 0);
  }

  stop(): void {
    this.lift.fill(0);
  }
}
