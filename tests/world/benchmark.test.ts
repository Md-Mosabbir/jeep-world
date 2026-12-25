import { expect, it } from 'vitest';
import { rates, suggest } from '../../src/game/benchmark';

it('counts pictures a second, and the slowest 1 in 100', () => {
  const gaps = [...Array.from({ length: 198 }, () => 10), 50, 50];
  expect(rates(gaps)).toEqual({ fps: 96, low: 20 });
  expect(rates([])).toEqual({ fps: 0, low: 0 });
});

it('suggests a quality that suits the device', () => {
  const smooth = { fps: 60, low: 55, scale: 1 };
  expect(suggest({ quality: 'low', ...smooth })).toBe('medium');
  expect(suggest({ quality: 'high', ...smooth })).toBe('high');
  // Smooth, but only with a smaller picture or with stutters: leave it.
  expect(suggest({ quality: 'medium', ...smooth, scale: 0.85 })).toBe('medium');
  expect(suggest({ quality: 'medium', ...smooth, low: 30 })).toBe('medium');
  expect(suggest({ quality: 'medium', ...smooth, fps: 35 })).toBe('low');
  expect(suggest({ quality: 'high', ...smooth, scale: 0.6 })).toBe('medium');
  expect(suggest({ quality: 'low', fps: 20, low: 9, scale: 0.6 })).toBe('low');
});
