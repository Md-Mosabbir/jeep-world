import type { Moves } from '../abilities/dance';

/** What the driver is asking for, from keys, touch, the autopilot or a test. */
export interface DriveInput {
  /** -1 (reverse) .. 1 (full throttle). In the air: nose up .. nose down. */
  throttle: number;
  /** 1 (left) .. -1 (right). In the air: turns the nose, or rolls while drift is held. */
  steer: number;
  brake?: boolean;
  /** Slide on the ground; in the air, steering rolls instead of turning. */
  drift?: boolean;
  /** The secondary rotation: while held in the air, steering rolls. Does nothing on the ground. */
  combo?: boolean;
  boost?: boolean;
  /** Tip in the air (1 nose down, -1 up), when it differs from the throttle: a touch stick. */
  pitch?: number;
  /** Roll in the air: 1 left, -1 right. */
  roll?: number;
  /** Jumps once per press. */
  jump?: boolean;
  horn?: boolean;
  /** Pumps the springs up and down, like a lowrider. */
  dance?: Moves;
}
