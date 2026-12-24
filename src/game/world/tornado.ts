/**
 * Where the tornado is and what its wind does. Like the castle traps it is a
 * plain function of the clock everyone shares, so friends see the same one
 * with nothing sent. The idea of a path worked out from a seed and a clock,
 * and of a top that leans the way it will turn, is from Too Close (MIT-0,
 * src/storm/path.ts); this path is our own: it weaves along
 * the road, or through the open land on either side of it.
 */
import { hash2 } from '../scene/hash';

/** Metres high, and how long one lives (s): it grows over the first seconds, the warning, and fades over the last. */
export const HEIGHT = 62;
export const LIFE = 110;
export const WARNING = 8;
const FADES = 7;
/** How fast it goes along the road (m/s). */
export const PACE = 11.5;
/** The land is cut into stretches this long (m) and lanes this wide (m); lane 0 is the road. Each has a tornado of its own in some turns of time, this long (s). */
const STRETCH = 900;
const LANE = 650;
const TURN = 150;
/** How many of the turns have one: along the road, and out in a lane. A race fills every turn on the road, twice over. */
const SHARE = 0.7;
const WILD_SHARE = 0.62;
/** Seen from this near (m). */
export const NOTICED = 1000;

/**
 * How near is too near (m from its middle). Inside PULL the wind drags at the jeep, and boost still
 * beats it. Inside DOOM nothing does, no brake and no boost. At GRAB the funnel has it.
 */
export const PULL = 130;
export const DOOM = 54;
export const GRAB = 23;
/** The jeep is taken only this near the ground, or anywhere up to the funnel's top when it flies in. */
const TOP = HEIGHT * 0.85;

export interface TornadoLand {
  roadX(z: number): number;
}

/** One tornado: when it starts, the middle of its way along the road, which way it goes and how it weaves. */
export interface Track {
  start: number;
  middle: number;
  /** How far from the road it keeps, to the side (m). */
  aside: number;
  way: 1 | -1;
  weave: readonly [number, number];
}

export interface Moment {
  x: number;
  z: number;
  /** Its own speed (m/s). */
  vx: number;
  vz: number;
  /** Where its top stands off its foot (m). */
  leanX: number;
  leanZ: number;
  /** 0 gone, 1 fully grown. */
  strength: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (t: number) => t * t * (3 - 2 * t);

/** The tornado of one stretch of a lane in one of its turns of time, or null when that one stays calm. `twin`: the second one of a race. */
export function trackOf(seed: number, stretch: number, turn: number, race = false, lane = 0, twin = false): Track | null {
  const h = (n: number) => hash2(stretch * 7 + n, turn, (seed ^ 0x70a7) + lane * 7919);
  if (h(0) > (lane ? WILD_SHARE : race ? 1 : SHARE)) return null;
  return {
    start: turn * TURN + phaseOf(seed, stretch, lane) + h(1) * (TURN - LIFE),
    middle: (stretch + (twin ? 1 : 0.5)) * STRETCH,
    // Anywhere across its lane, so no strip of land is always safe.
    aside: lane && (lane + (h(5) - 0.5) * 0.95) * LANE,
    way: h(2) < 0.5 ? 1 : -1,
    weave: [h(3) * Math.PI * 2, h(4) * Math.PI * 2 + (twin ? 2 : 0)],
  };
}

/** Each stretch's turns begin at a time of their own, so the land is never calm everywhere at once. */
const phaseOf = (seed: number, stretch: number, lane: number) => hash2(stretch, lane, seed ^ 0x3c1d) * TURN;

function foot({ start, middle, aside, way, weave }: Track, land: TornadoLand, time: number): [number, number] {
  const z = middle + way * PACE * (time - start - LIFE / 2);
  // From one side of the road to the other and back, never the same twice.
  return [land.roadX(z) + aside + 34 * Math.sin(z / 62 + weave[0]) + 13 * Math.sin(z / 23 + weave[1]), z];
}

export function strengthAt(track: Track, time: number): number {
  const age = time - track.start;
  return smooth(clamp01(age / WARNING)) * smooth(clamp01((LIFE - age) / FADES));
}

export function momentOf(track: Track, land: TornadoLand, time: number): Moment {
  const [x, z] = foot(track, land, time);
  const [x1, z1] = foot(track, land, time + 0.2);
  const [x2, z2] = foot(track, land, time + 1.6);
  const vx = (x1 - x) / 0.2;
  const vz = (z1 - z) / 0.2;
  return { x, z, vx, vz, leanX: (x2 - x) * 0.8, leanZ: (z2 - z) * 0.8, strength: strengthAt(track, time) };
}

export interface Sight {
  track: Track;
  moment: Moment;
  distance: number;
}

/** The tornadoes about a place now, the nearest first. */
export function tornadoesNear(seed: number, land: TornadoLand, time: number, x: number, z: number, race = false): Sight[] {
  const here = Math.floor(z / STRETCH);
  const middle = Math.round((x - land.roadX(z)) / LANE);
  const found: Sight[] = [];
  const look = (track: Track | null) => {
    if (!track || strengthAt(track, time) <= 0) return;
    const moment = momentOf(track, land, time);
    const distance = Math.hypot(moment.x - x, moment.z - z);
    if (distance < NOTICED) found.push({ track, moment, distance });
  };
  for (let lane = middle - 2; lane <= middle + 2; lane++)
    for (let s = here - 2; s <= here + 2; s++) {
      const turn = Math.floor((time - phaseOf(seed, s, lane)) / TURN);
      look(trackOf(seed, s, turn, race, lane));
      if (race && lane === 0) look(trackOf(seed, s, turn, race, lane, true));
    }
  return found.sort((a, b) => a.distance - b.distance);
}

/** How far the funnel's middle is from its foot at a height, as a share of its lean. */
export const leanShare = (up: number) => clamp01(up / HEIGHT) ** 1.4;

/** The funnel's half width at a height (m): narrow a little over the ground, wide at the top. After Bruno Simon's. */
export function radiusAt(up: number): number {
  const y = clamp01(up / HEIGHT);
  return 38 * ((1.7 * (y - 0.4)) ** 2 * 0.95 + 0.22);
}

export interface Pulled {
  /** Height over the ground (m). */
  up: number;
  airborne: boolean;
  boosting: boolean;
}

/** The wind at a place: a pull inwards, a push round (the way it turns) and up (m/s²), and whether the funnel has it.
 * `doom`: 0 at the line nobody comes back over, 1 at the funnel. */
export function windAt(m: Moment, x: number, z: number, { up, airborne, boosting }: Pulled): { ax: number; ay: number; az: number; near: number; doom: number; taken: boolean } {
  const share = leanShare(up);
  const dx = m.x + m.leanX * share - x;
  const dz = m.z + m.leanZ * share - z;
  const far = Math.hypot(dx, dz);
  // The growing one only warns.
  const force = clamp01((m.strength - 0.6) / 0.4);
  const near = clamp01((PULL - far) / (PULL - DOOM)) * force;
  if (near === 0 || up > HEIGHT * 1.2) return { ax: 0, ay: 0, az: 0, near: 0, doom: 0, taken: false };
  // Worst in the sky, where no wheel holds on; boosting on the ground beats it.
  const k = near * near * (airborne ? 1.7 : 1) * (boosting ? 0.45 : 1);
  const [ix, iz] = far > 0.1 ? [dx / far, dz / far] : [0, 0];
  const inwards = 15 * k;
  const round = 9 * k;
  return {
    ax: ix * inwards - iz * round,
    ay: airborne ? 7 * near : 3 * near * near,
    az: iz * inwards + ix * round,
    near,
    doom: force > 0.5 ? clamp01((DOOM - far) / (DOOM - GRAB)) : 0,
    taken: far < GRAB && up < TOP && force > 0.5,
  };
}
