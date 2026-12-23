import { describe, expect, it } from 'vitest';
import { PRESETS } from '../../src/game/scene/weather';
import { BIOMES, type Biome, type Weights } from '../../src/game/world/biomes';
import { LocalWeather } from '../../src/game/world/climate';

const only = (b: Biome) => Object.fromEntries(BIOMES.map(k => [k, k === b ? 1 : 0])) as Weights;

describe('weather by place', () => {
  it('rains in the meadow, snows in the snowfield, and leaves the desert dry', () => {
    for (const sky of ['rain', 'storm'] as const) {
      const meadow = new LocalWeather().at(PRESETS[sky], only('meadow'), 1);
      expect(meadow.rain).toBeGreaterThan(0.5);
      expect(meadow.snow).toBeLessThan(0);
      const snow = new LocalWeather().at(PRESETS[sky], only('snow'), 1);
      expect(snow.rain).toBeGreaterThan(0.5);
      expect(snow.snow).toBe(1);
      expect(snow.lightning).toBe(0);
      const desert = new LocalWeather().at(PRESETS[sky], only('desert'), 1);
      expect(desert.rain).toBe(0);
      expect(desert.lightning).toBe(0);
    }
  });

  it('never lets rain fall as rain on the way into the snow', () => {
    const w = new LocalWeather();
    w.at(PRESETS.rain, only('meadow'), 1);
    let last = 1;
    for (let i = 0; i < 200; i++) {
      const s = w.at(PRESETS.rain, only('snow'), 0.05);
      if (s.snow < 0.9 && last < 0.2) expect(s.rain).toBeLessThan(0.25);
      last = s.rain;
    }
    expect(w.state.rain).toBeGreaterThan(0.5);
  });

  it('leaves a clear sky clear everywhere', () => {
    for (const b of BIOMES) expect(new LocalWeather().at(PRESETS.clear, only(b), 1).rain).toBe(0);
  });
});
