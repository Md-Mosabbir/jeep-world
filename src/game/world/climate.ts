/** Weather by place: the same sky passes over every biome, but it does not fall the same everywhere. */
import { derive, type WeatherState, type WeatherValues } from '../scene/weather';
import type { Weights } from './biomes';

/** Seconds for the weather to change over when you cross from one biome to another. */
const EASE = 3;

export class LocalWeather {
  private cold = Number.NaN;
  private dry = 0;
  private readonly values: WeatherValues = { temperature: 0, humidity: 0, electricField: 0, clouds: 0, wind: 0 };
  readonly state: WeatherState = { ...this.values, rain: 0, snow: 0, lightning: 0 };

  /** The sky's weather as it is in a place with these biomes. */
  at(sky: WeatherValues, here: Weights, dt: number): WeatherState {
    const k = Number.isNaN(this.cold) ? 1 : 1 - Math.exp(-dt / EASE);
    if (k === 1) this.cold = this.dry = 0;
    this.cold += (step(here.snow) - this.cold) * k;
    this.dry += (step(here.desert + here.hollow + here.ember) - this.dry) * k;
    const v = this.values;
    // The snowfield is always below freezing: what falls there is snow, and there are no thunderstorms.
    v.temperature = sky.temperature + (Math.min(sky.temperature, -6) - sky.temperature) * this.cold;
    // Clouds pass over the desert without a drop.
    v.humidity = sky.humidity + (Math.min(sky.humidity, 0.3) - sky.humidity) * this.dry;
    v.clouds = sky.clouds * (1 - 0.55 * this.dry);
    v.electricField = sky.electricField * (1 - Math.max(this.dry, this.cold));
    v.wind = sky.wind;
    derive(v, this.state);
    // Half way into the cold the rain thins out before the snow thickens, so it never rains on snow.
    this.state.rain *= Math.abs(2 * this.cold - 1);
    if (this.cold > 0.5) this.state.snow = Math.max(this.state.snow, 1);
    return this.state;
  }
}

/** Sharper than the blend of the hills, so the edge of the rain is a place and not a kilometre. */
const step = (w: number) => {
  const t = Math.min(1, Math.max(0, (w - 0.3) / 0.3));
  return t * t * (3 - 2 * t);
};
