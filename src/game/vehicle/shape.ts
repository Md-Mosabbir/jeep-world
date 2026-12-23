/** The jeep's measurements, shared by its physics, its model and the wheel effects (metres). */

/** Wheel positions in the jeep's frame (x across, z forward): front pair, then rear pair. */
export const WHEELS: readonly (readonly [number, number])[] = [
  [-0.84, 0.836],
  [0.84, 0.836],
  [-0.84, -0.836],
  [0.84, -0.836],
];
export const WHEELBASE = 1.672;
export const WHEEL_RADIUS = 0.4;
/** Height of a wheel's centre below the body origin with the springs at rest. */
export const WHEEL_REST_Y = -0.639;
/** Spring length at rest, and how far the wheel can drop and rise from there. */
export const SUSPENSION_REST = 0.28;
export const SUSPENSION_DROOP = 0.12;
export const SUSPENSION_BUMP = 0.2;
/** Where the springs meet the body. */
export const MOUNT_Y = WHEEL_REST_Y + SUSPENSION_REST;
