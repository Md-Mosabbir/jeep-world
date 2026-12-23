import { expect, it } from 'vitest';
import { AutoResolution } from '../../src/game/auto-resolution';

/** Runs `n` frames on a card that needs `fixed` ms and `pixels` ms at full size, on a screen of 60 pictures a second. */
const play = (a: AutoResolution, n: number, fixed: number, pixels: number, work = 5) => {
  let changes = 0;
  for (let i = 0; i < n; i++) if (a.frame(Math.max(16.7, work, fixed + pixels * a.scale ** 2), work)) changes++;
  return changes;
};

it('draws fewer pixels until a slow card keeps up, and stops there', () => {
  const a = new AutoResolution();
  play(a, 600, 4, 26);
  expect(a.scale).toBeLessThan(0.75);
  // Tries a sharper picture now and then, ever more rarely.
  expect(play(a, 20000, 4, 26)).toBeLessThan(12);
});

it('goes back up when the scene gets lighter', () => {
  const a = new AutoResolution();
  play(a, 600, 4, 26);
  play(a, 3000, 2, 8);
  expect(a.scale).toBe(1);
});

it('stays sharp when all is well, when our own code is slow, and when fewer pixels do not help', () => {
  for (const [fixed, pixels, work] of [[3, 8, 5], [3, 8, 40], [40, 1, 5]] as const) {
    const a = new AutoResolution();
    play(a, 3000, fixed, pixels, work);
    expect(a.scale).toBe(1);
  }
});
