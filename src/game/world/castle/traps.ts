/**
 * What moves in a castle. Every trap is a plain function of one clock (the
 * time of day everywhere, in seconds), so friends in the same world see the
 * same thing without a word being sent, and nothing can get stuck.
 *
 * Each goes round: quiet, a warning of about a second (its lamp glows, it
 * shakes or shows its tips), the dangerous moment, and back.
 */
import { axisAngle, mul, type Quat, type V3 } from '../../physics/math';
import { BRIDGE, FLOOR, LIFT, RAMP, ROOF, WALK } from './layout';

export type TrapKind = 'drawbridge' | 'portcullis' | 'spikes' | 'boulder' | 'hammer' | 'stomper' | 'flame' | 'lift';

export interface Trap {
  kind: TrapKind;
  /** Where it is in the castle (each kind says what the point is). */
  at: V3;
  /** Seconds from one time to the next, and how far it is ahead of the clock. */
  period: number;
  offset: number;
}

export interface PartPose {
  at: V3;
  turn: Quat;
  /** Longer or shorter along its own z (chains, fire). */
  stretch: number;
}
export interface TrapState {
  /** 0 quiet, 1 about to strike. */
  warn: number;
  /** It would hit a jeep in its way now. */
  strikes: boolean;
  parts: PartPose[];
}

/** Moving parts of each kind, in the order `trapState` gives them. */
export const TRAP_PARTS: Record<TrapKind, readonly string[]> = {
  drawbridge: ['deck', 'chain', 'chain'],
  portcullis: ['grid'],
  spikes: ['spikes'],
  boulder: ['ball'],
  hammer: ['hammer'],
  stomper: ['stomper'],
  flame: ['fire', 'fire'],
  lift: ['lift'],
};

export const BALL = 1.25;
/** Pivot to the middle of the hammer's head. */
export const HAMMER = 6.2;
export const STOMPER = { half: 1.7, height: 2.6, top: 5.9 };
export const SPIKES = { x: 3.4, z: 2.4 };
/** Where the chains leave the gatehouse. */
const CHAIN_FROM: V3 = [3.4, FLOOR + 7.2, 28.9];
const NONE: Quat = [0, 0, 0, 1];

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** 0 before a, 1 after b, eased. */
const ease = (a: number, b: number, t: number) => {
  const k = clamp01((t - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const still = (at: V3, turn: Quat = NONE, stretch = 1): PartPose => ({ at, turn, stretch });

/** Which traps a castle has. The bridge, the gate, the spikes and the lift are always there. */
export function trapsOf(rand: (k: number) => number): Trap[] {
  const trap = (kind: TrapKind, at: V3, period: number, k: number): Trap => ({ kind, at, period, offset: rand(100 + k) * period });
  const rampHeight = (z: number) => FLOOR + ((RAMP.from - z) / (RAMP.from - RAMP.to)) * (WALK - FLOOR);
  // The hammers' heads pass just over the ramp.
  const hammer = (x: number, z: number, k: number) => trap('hammer', [x, rampHeight(z) + 1.15 + HAMMER, z], 3.8, k);
  const mid = (RAMP.x0 + RAMP.x1) / 2;
  const side = rand(20) < 0.5 ? 1 : -1;
  const first = hammer(side * mid, 5, 4);
  const hall = rand(21);
  const stompers = [trap('stomper', [3.9, FLOOR, -9.6], 5.4, 7)];
  stompers.push({ ...stompers[0]!, at: [-3.9, FLOOR, -9.6], offset: stompers[0]!.offset + 2.7 });
  return [
    trap('drawbridge', [0, FLOOR, BRIDGE.hinge], 18, 0),
    trap('portcullis', [0, FLOOR, 23.6], 11, 1),
    trap('spikes', [0, FLOOR, 9], 5, 2),
    trap('lift', [LIFT.x, FLOOR, LIFT.z], 18, 3),
    first,
    // The second swings the other way.
    { ...hammer(side * mid, -4, 4), offset: first.offset + 1.9 },
    trap('boulder', [-side * mid, WALK, RAMP.to - 1], 9, 5),
    // In the hall: stone blocks, fire, or both.
    ...(hall < 0.7 ? stompers : []),
    ...(hall > 0.35 ? [trap('flame', [0, FLOOR, -1.1], 5.5, 6)] : []),
  ];
}

/** Where all its parts are at a time. */
export function trapState(trap: Trap, time: number): TrapState {
  const { at, period } = trap;
  const clock = time + trap.offset;
  const round = Math.floor(clock / period);
  const t = clock - round * period;
  switch (trap.kind) {
    case 'drawbridge': {
      const up = 0.85 * (ease(12, 14.2, t) - ease(15.4, 18, t));
      const tip: V3 = [0, at[1] + Math.sin(up) * BRIDGE.length, at[2] + Math.cos(up) * BRIDGE.length];
      const chain = (s: number): PartPose => {
        const end: V3 = [s * 3.7, tip[1] + 0.1, tip[2] - 0.4];
        const from: V3 = [s * CHAIN_FROM[0], CHAIN_FROM[1], CHAIN_FROM[2]];
        const d: V3 = [end[0] - from[0], end[1] - from[1], end[2] - from[2]];
        const long = Math.hypot(...d);
        return still(from, mul(axisAngle([0, 1, 0], Math.atan2(d[0], d[2])), axisAngle([1, 0, 0], -Math.asin(d[1] / long))), long);
      };
      return { warn: ease(10.6, 11.2, t) * (1 - ease(14, 15, t)), strikes: t > 15.4, parts: [still(at, axisAngle([1, 0, 0], -up)), chain(1), chain(-1)] };
    }
    case 'portcullis': {
      const down = clamp01((t - 8.2) / 0.35) ** 2 * (1 - ease(9.8, 11, t));
      const shake = ease(7.1, 7.5, t) * (1 - ease(8.1, 8.2, t)) * 0.07 * Math.sin(t * 60);
      return { warn: ease(6.9, 7.4, t) * (1 - ease(9.8, 10.4, t)), strikes: t > 8.2 && t < 8.75, parts: [still([at[0], at[1] + 5.3 * (1 - down) + shake, at[2]])] };
    }
    case 'spikes': {
      const tips = 0.3 * ease(2.7, 2.9, t) * (1 - ease(4.6, 5, t));
      const up = clamp01((t - 3.8) / 0.14) * (1 - ease(4.5, 5, t));
      return { warn: ease(2.7, 3, t) * (1 - ease(4.5, 5, t)), strikes: t > 3.8 && t < 4.3, parts: [still([at[0], at[1] - 1.25 + tips + up * 0.95, at[2]])] };
    }
    case 'boulder': {
      // Lowered out of its hopper, it hangs shaking, drops, and rolls down one side of the ramp or the other.
      const lane = at[0] + (round % 2 === 0 ? 1.2 : -1.2);
      const hang = WALK + 5.2;
      const shake = t > 1 && t < 2.1 ? 0.08 * Math.sin(t * 55) : 0;
      const drop = clamp01((t - 2.1) / 0.6);
      const go = clamp01((t - 2.7) / 3.3);
      const run = RAMP.from + 2.2 - at[2];
      const z = at[2] + run * go ** 1.5;
      const slope = clamp01((z - RAMP.to) / (RAMP.from - RAMP.to));
      const sink = ease(5.95, 6.5, t);
      const y = t < 2.7 ? hang + 2.6 * (1 - ease(0.1, 1, t)) - (hang - WALK - BALL) * drop * drop : WALK - (WALK - FLOOR) * slope + BALL * 1.03;
      return { warn: ease(0.7, 1, t) * (1 - ease(5.8, 6.2, t)), strikes: t > 2.2 && t < 6.1, parts: [still([lane + shake, y - sink * 3.2, z], axisAngle([1, 0, 0], (z - at[2]) / BALL))] };
    }
    case 'hammer': {
      const a = 1.15 * Math.sin((t / period) * Math.PI * 2);
      return { warn: 1 - Math.abs(a) / 1.15, strikes: Math.abs(a) < 0.8, parts: [still(at, axisAngle([0, 0, 1], a))] };
    }
    case 'stomper': {
      const shake = t > 2.6 && t < 3.6 ? 0.06 * Math.sin(t * 60) : 0;
      const down = clamp01((t - 3.6) / 0.26) ** 2 * (1 - ease(4.2, 5.4, t));
      return { warn: ease(2.4, 2.8, t) * (1 - ease(4.2, 4.6, t)), strikes: t > 3.6 && t < 4, parts: [still([at[0] + shake, at[1] + STOMPER.top * (1 - down), at[2]])] };
    }
    case 'flame': {
      const on = 0.09 * ease(2.3, 2.5, t) + 0.91 * ease(3.5, 3.7, t);
      const far = Math.max(0.001, on * (1 - ease(5, 5.4, t)));
      const fire = (s: number) => still([at[0] + s * 3.7, at[1] + 1.1, at[2]], axisAngle([0, 1, 0], (-s * Math.PI) / 2), far * 3.9);
      return { warn: ease(2.3, 2.6, t) * (1 - ease(4.9, 5.3, t)), strikes: t > 3.6 && t < 5.1, parts: [fire(1), fire(-1)] };
    }
    case 'lift': {
      const up = ease(5, 9.5, t) - ease(14, 18, t);
      return { warn: ease(4, 4.4, t) * (1 - ease(9, 9.5, t)) + ease(13, 13.4, t), strikes: false, parts: [still([at[0], at[1] + (ROOF - FLOOR) * up, at[2]])] };
    }
  }
}
