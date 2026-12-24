/**
 * Day and night. Bruno Simon's folio-2025 (MIT) runs a cycle of four presets,
 * day, dusk, night and dawn, and blends them by the time of day
 * (sources/Game/Cycles/DayCycles.js). We port that idea and his light and
 * shadow colours; the sky colours are ours and kept bright, and the
 * day lasts longer than in his cycle, so the world stays sunny most of the time.
 *
 * Everything here is plain CPU arithmetic run once per frame; the result goes
 * into a handful of uniforms that every material reads.
 */
import { Color, Vector3 } from "three/webgpu";
import { renderGroup, uniform } from "three/tsl";
import type { Air } from "../world/biomes";
import { linear } from "./palette";

interface Preset {
  /** Light colour and strength in Bruno's shading (his values; dusk and night lifted a little to stay bright). */
  light: number;
  intensity: number;
  /** Colour shadows are mixed towards (his values). */
  shadow: number;
  /** The fog's two colours, and where it starts and ends as a share of how far we see (his values). */
  fog: number;
  fogB: number;
  fogNear: number;
  fogFar: number;
  /** Ours: sky top, sky at the horizon, hemisphere sky light. */
  skyTop: number;
  horizon: number;
  hemi: number;
  /** Where the light comes from, in degrees: elevation and compass bearing. */
  elevation: number;
  azimuth: number;
  /** 0 by day, 1 at night: fireflies, stars and the moon disc follow it. */
  night: number;
  /** Strength of the sun disc and its glow in the sky. */
  sunDisc: number;
}

const DAY: Preset = {
  light: 0xffd2c2,
  intensity: 1.2,
  shadow: 0x7e64de,
  fog: 0x00ffff,
  fogB: 0x9b89ff,
  fogNear: 0.315,
  fogFar: 1.25,
  skyTop: 0x4b8fd6,
  horizon: 0xf1e6cf,
  hemi: 0xd4e6f6,
  // High, as his is: tops catch the light and walls fall into shade.
  elevation: 54,
  azimuth: 215,
  night: 0,
  sunDisc: 1,
};
const DUSK: Preset = {
  light: 0xff9a8a,
  intensity: 1.35,
  shadow: 0x7440c4,
  fog: 0x3e53ff,
  fogB: 0xff4ce4,
  fogNear: 0,
  fogFar: 1.25,
  skyTop: 0x6470cf,
  horizon: 0xffc09a,
  hemi: 0xf0b8c8,
  elevation: 28,
  azimuth: 250,
  night: 0.45,
  sunDisc: 1,
};
const NIGHT: Preset = {
  light: 0x6a78ff,
  intensity: 3.2,
  shadow: 0x4b34d6,
  fog: 0x10266f,
  fogB: 0x490a42,
  // His is -0.85: from his far camera. From behind the jeep that would fog the jeep itself.
  fogNear: 0,
  fogFar: 1,
  skyTop: 0x22337a,
  horizon: 0x7a86c8,
  hemi: 0x8494e0,
  elevation: 42,
  azimuth: 150,
  night: 1,
  sunDisc: 0,
};
const DAWN: Preset = {
  light: 0xffa882,
  intensity: 1.2,
  shadow: 0xdb004f,
  fog: 0xf885ff,
  fogB: 0xff7d24,
  fogNear: 0.3,
  fogFar: 1.25,
  skyTop: 0x6f88d6,
  horizon: 0xffcaa4,
  hemi: 0xf4c8d4,
  elevation: 20,
  azimuth: 110,
  night: 0.4,
  sunDisc: 1,
};

/**
 * Stops over one cycle (0..1). Bruno's stops are day 0 to 0.15, dusk 0.25,
 * night 0.35 to 0.6, dawn 0.8, day 0.9; ours keep his order with a longer day.
 */
const STOPS: [number, Preset][] = [
  [0, DAY],
  [0.42, DAY],
  [0.52, DUSK],
  [0.6, NIGHT],
  [0.8, NIGHT],
  [0.9, DAWN],
  [1, DAY],
];

/** The sky while a tornado is near: Bruno Simon's storm colours (Tornado.js), his fog darker; the sky's own two are ours. */
const STORM = {
  light: linear(0xff4141).map(v => v * 1.35), shadow: linear(0x4e009c), fog: linear(0x3e53ff).map(v => v * 0.45), fogB: linear(0xff4ce4).map(v => v * 0.34),
  skyTop: linear(0x1a1348), horizon: linear(0x6a2f8e),
};

/** One full day, in seconds (his is four minutes too). */
export const DAY_LENGTH = 240;

/** Named times for the URL (?time=) and for tests. */
export const TIMES = { day: 0.15, dusk: 0.52, night: 0.7, dawn: 0.9 } as const;
export type TimeName = keyof typeof TIMES;

const a = new Color();
const b = new Color();
const tmp = new Vector3();

function lerpColor(out: Vector3, x: number, y: number, t: number): void {
  // Blend in linear space, like the renderer does.
  a.setRGB(...linear(x));
  b.setRGB(...linear(y));
  out.set(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t);
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

export interface CycleState {
  progress: number;
  night: number;
  sunDisc: number;
  intensity: number;
  elevation: number;
  azimuth: number;
}

export class DayCycle {
  /** Time of day, 0..1. */
  progress: number = TIMES.day;
  /** False: the time of day stays where it is. */
  running = true;
  readonly light = uniform(new Vector3(1, 1, 1)).setGroup(renderGroup);
  readonly shadow = uniform(new Vector3()).setGroup(renderGroup);
  readonly fog = uniform(new Vector3()).setGroup(renderGroup);
  readonly fogB = uniform(new Vector3()).setGroup(renderGroup);
  /** Where the fog starts and ends now (see Preset); clouds pull it closer. */
  fogNear = 0;
  fogFar = 1;
  readonly skyTop = uniform(new Vector3()).setGroup(renderGroup);
  readonly horizon = uniform(new Vector3()).setGroup(renderGroup);
  readonly lightDir = uniform(new Vector3(0, 1, 0)).setGroup(renderGroup);
  readonly night = uniform(0).setGroup(renderGroup);
  readonly sunDisc = uniform(1).setGroup(renderGroup);
  /** For three's own lights (the jeep): colour, sky colour of the hemisphere light. */
  readonly lightColor = new Color();
  readonly hemiColor = new Color();
  readonly fogColor = new Color();
  readonly state: CycleState = {
    progress: 0,
    night: 0,
    sunDisc: 1,
    intensity: 1.2,
    elevation: 32,
    azimuth: 215,
  };
  /**
   * Ours, set by the weather each frame: how grey the sky is (0..1) and a
   * lightning flash (0..1). Clouds dim the light and wash the sky, fog and
   * shadow colours towards grey; a flash lifts them for a moment.
   */
  overcast = 0;
  flash = 0;

  /** 0..1: how much of the tornado's storm sky is over us. */
  storm = 0;
  /** The same, for the sky's painter. */
  readonly stormy = uniform(0).setGroup(renderGroup);

  /** The air of the land around, over the time of day's; null in lands that have none of their own. */
  place: Air | null = null;

  constructor() {
    this.apply();
  }

  setTime(name: TimeName | number): void {
    this.progress =
      typeof name === "number"
        ? ((name % 1) + 1) % 1
        : (TIMES[name] ?? TIMES.day);
    this.apply();
  }

  advance(dt: number): void {
    if (this.running && dt > 0)
      this.progress = (this.progress + dt / DAY_LENGTH) % 1;
    this.apply();
  }

  /** Blends the two presets around the current time into the uniforms. */
  apply(): void {
    const p = this.progress;
    let i = 0;
    while (i < STOPS.length - 2 && p >= STOPS[i + 1]![0]) i++;
    const [t0, A] = STOPS[i]!;
    const [t1, B] = STOPS[i + 1]!;
    const t = smooth(
      t1 > t0 ? Math.min(1, Math.max(0, (p - t0) / (t1 - t0))) : 0,
    );
    const mixN = (x: number, y: number) => x + (y - x) * t;

    lerpColor(tmp, A.light, B.light, t);
    const k = mixN(A.intensity, B.intensity);
    this.light.value.copy(tmp).multiplyScalar(k);
    this.lightColor.setRGB(tmp.x, tmp.y, tmp.z);
    lerpColor(this.shadow.value, A.shadow, B.shadow, t);
    lerpColor(this.fog.value, A.fog, B.fog, t);
    lerpColor(this.fogB.value, A.fogB, B.fogB, t);
    const thick = 1 - 0.4 * Math.min(1, Math.max(0, this.overcast));
    this.fogNear = mixN(A.fogNear, B.fogNear) * thick;
    this.fogFar = mixN(A.fogFar, B.fogFar) * thick;
    this.fogColor.setRGB(this.fog.value.x, this.fog.value.y, this.fog.value.z);
    lerpColor(this.skyTop.value, A.skyTop, B.skyTop, t);
    lerpColor(this.horizon.value, A.horizon, B.horizon, t);
    lerpColor(tmp, A.hemi, B.hemi, t);
    this.hemiColor.setRGB(tmp.x, tmp.y, tmp.z);

    const dark = this.place?.dark ?? 0;
    if (this.place && this.place.amount > 0.001) this.tint(this.place, mixN(A.night, B.night));

    // Light direction: blend elevation and bearing (the bearing the short way round).
    let da = B.azimuth - A.azimuth;
    if (da > 180) da -= 360;
    if (da < -180) da += 360;
    const az = ((A.azimuth + da * t) * Math.PI) / 180;
    const el = (mixN(A.elevation, B.elevation) * Math.PI) / 180;
    this.lightDir.value
      .set(
        Math.cos(el) * Math.sin(az),
        Math.sin(el),
        Math.cos(el) * Math.cos(az),
      )
      .normalize();

    // Where it is always dark the stars and lamps are out, but the light stays: you can still drive.
    this.night.value = Math.max(mixN(A.night, B.night), dark);
    this.sunDisc.value = mixN(A.sunDisc, B.sunDisc) * (1 - dark);
    if (this.overcast > 0 || this.flash > 0) this.weather(k);
    this.stormy.value = this.storm;
    if (this.storm > 0) this.brew(this.storm, k);
    const s = this.state;
    s.progress = p;
    s.night = this.night.value;
    s.sunDisc = this.sunDisc.value;
    s.intensity = k * (1 - 0.68 * Math.min(1, Math.max(0, this.overcast)));
    s.elevation = (el * 180) / Math.PI;
    s.azimuth = (az * 180) / Math.PI;
  }

  /** The land's own sky and fog, dimmer at night. */
  private tint(p: Air, night: number): void {
    const dim = 1 - 0.72 * night;
    const keep = 1 - p.amount;
    for (const [to, c] of [[this.skyTop, p.skyTop], [this.horizon, p.horizon], [this.fog, p.fog], [this.fogB, p.fogB]] as const)
      to.value.set(to.value.x * keep + c[0] * dim, to.value.y * keep + c[1] * dim, to.value.z * keep + c[2] * dim);
    this.fogColor.setRGB(this.fog.value.x, this.fog.value.y, this.fog.value.z);
  }

  /** The storm sky, over everything else. */
  private brew(amount: number, k: number): void {
    const to = (v: Vector3, c: readonly number[], share: number, by = 1) => v.lerp(tmp.set(c[0]! * by, c[1]! * by, c[2]! * by), share);
    to(this.fog.value, STORM.fog, amount * 0.85);
    to(this.fogB.value, STORM.fogB, amount * 0.82);
    to(this.skyTop.value, STORM.skyTop, amount * 0.8);
    to(this.horizon.value, STORM.horizon, amount * 0.85);
    to(this.shadow.value, STORM.shadow, amount * 0.4);
    // Not all the way to his red, or the land loses its own colours.
    to(this.light.value, STORM.light, amount * 0.22, k);
    this.fogColor.setRGB(this.fog.value.x, this.fog.value.y, this.fog.value.z);
    this.sunDisc.value *= 1 - amount;
  }

  /** Ours: clouds and lightning on top of the time of day. */
  private weather(k: number): void {
    const o = Math.min(1, Math.max(0, this.overcast));
    const f = Math.min(1, Math.max(0, this.flash));
    const grey = (v: Vector3, keep: number, lift: number) => {
      const l = (v.x * 0.2126 + v.y * 0.7152 + v.z * 0.0722) * keep;
      v.set(
        v.x + (l - v.x) * o * 0.8,
        v.y + (l - v.y) * o * 0.8,
        v.z + (l - v.z) * o * 0.8,
      );
      v.multiplyScalar(1 - o * (1 - keep));
      v.set(
        v.x + (0.85 - v.x) * f * lift,
        v.y + (0.88 - v.y) * f * lift,
        v.z + (1 - v.z) * f * lift,
      );
    };
    grey(this.fog.value, 0.72, 0.35);
    grey(this.fogB.value, 0.72, 0.35);
    grey(this.skyTop.value, 0.58, 0.5);
    grey(this.horizon.value, 0.8, 0.45);
    grey(this.shadow.value, 0.9, 0);
    this.fogColor.setRGB(this.fog.value.x, this.fog.value.y, this.fog.value.z);
    tmp.set(this.hemiColor.r, this.hemiColor.g, this.hemiColor.b);
    grey(tmp, 0.85, 0.3);
    this.hemiColor.setRGB(tmp.x, tmp.y, tmp.z);
    // Clouds dim the sun and hide its disc; a flash brightens the light for a moment.
    this.light.value.multiplyScalar(1 - 0.68 * o).addScalar(f * 1.2);
    this.sunDisc.value *= 1 - o;
  }

  /** A short plain name for the current time of day. */
  get label(): string {
    const p = this.progress;
    if (p < 0.45 || p >= 0.95) return "day";
    if (p < 0.56) return "dusk";
    if (p < 0.85) return "night";
    return "dawn";
  }
}
