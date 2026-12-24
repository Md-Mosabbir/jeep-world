/** The bowling alley: a long lane of boards between low rails, with a big sign over the pins. */
import type { Blueprint, Part } from './blueprint';
import { DEEP, block, hide, post, ramp } from './masonry';
import { ALLEY } from './toys';

const BOARDS = [0xe9b872, 0xf0c684, 0xdfa961];
const PLUM = 0x5b3a78;
const CREAM = 0xfff3dc;
const RED = 0xe2473f;

export const bowlingAlley: Blueprint = (() => {
  const { half, length, floor, head } = ALLEY;
  const parts: Part[] = [];
  const plank = (half * 2) / 7;
  for (let i = 0; i < 7; i++)
    parts.push(block(-half + plank * (i + 0.5), floor - 0.4, 0, plank - 0.05, 0.8, length, BOARDS[i % 3]!, { solid: false }));
  parts.push(hide(block(0, (floor - DEEP) / 2, 0, half * 2, floor + DEEP, length, BOARDS[0]!)));
  // Arrows on the boards show which way to bowl.
  for (const x of [-2, -1, 0, 1, 2]) parts.push(block(x * 1.15, floor + 0.01, -2 - Math.abs(x) * 0.9, 0.34, 0.04, 1.1, RED, { solid: false }));
  // The rails begin behind the ball, so the jeep can come in from any side of the front.
  for (const s of [-1, 1]) {
    parts.push(block(s * (half + 0.3), 0.35, 4, 0.6, 1.5, length - 8, PLUM, { top: 0x7d559e }));
    for (let i = 0; i < 6; i++) parts.push(post(s * (half + 0.3), -10 + i * 6, 0.35, 0.16, 0.16, 0xffd27a, 8, 1.1, { glow: 0.8, solid: false }));
    parts.push(post(s * (half + 1.1), head + 3.5, 8, 0.55, 0.42, PLUM, 8));
  }
  parts.push(
    ramp(0, -length / 2 - 1.2, half * 2, 2.4, floor, BOARDS[1]!),
    // Behind the pins, a padded wall.
    block(0, 1.2, length / 2 + 0.2, half * 2 + 1.2, 3.4, 0.9, PLUM, { top: 0x7d559e }),
    block(0, 8.2, head + 3.5, half * 2 + 4.4, 3, 0.8, RED, { top: 0xff7a64 }),
    block(0, 8.2, head + 3.05, half * 2 + 3.6, 2.3, 0.16, CREAM, { solid: false, glow: 0.35 }),
  );
  // Pins and a ball painted on the sign.
  for (const x of [-3.6, -2.4, 2.4, 3.6]) {
    parts.push({ at: [x, 7.95, head + 2.9], ball: [0.36, 0.72, 0.1], colour: RED, solid: false });
    parts.push({ at: [x, 8.85, head + 2.9], ball: [0.22, 0.26, 0.1], colour: RED, solid: false });
  }
  parts.push({ at: [0, 8.2, head + 2.9], ball: [0.95, 0.95, 0.14], colour: PLUM, solid: false });
  for (const [x, y] of [[-0.28, 0.3], [0.2, 0.42], [0.05, 0]] as const) parts.push({ at: [x, 8.2 + y, head + 2.76], ball: [0.13, 0.13, 0.06], colour: CREAM, solid: false });
  return parts;
})();
