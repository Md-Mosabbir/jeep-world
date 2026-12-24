/** The puff of sparks when a castle trap catches the jeep, or the jeep finds the treasure. */
import type { TrapHit } from './castle-traps';
import type { Explosions, SparkLook } from './explosions';

const BASE: SparkLook = { colours: [0xffe2a8, 0xc9a888], speed: 8, up: 0.5, life: 0.9, size: 0.2, gravity: 14, drag: 1, glow: 1 };
const LOOKS: Partial<Record<TrapHit['kind'], [number, Partial<SparkLook>]>> = {
  spikes: [14, { colours: [0xffffff, 0xb9bccb], glow: 1.6 }],
  hammer: [20, { colours: [0xffd166, 0xfff2b0], speed: 11, glow: 2.4 }],
  boulder: [22, { colours: [0xc9a888, 0x8f7a6a], size: 0.32 }],
  stomper: [24, { colours: [0xc9b8a0, 0xf0dcb8], up: 0.1, size: 0.3 }],
  flame: [34, { colours: [0xff8a1c, 0xffd257], up: 0.7, gravity: -2, life: 1.2, size: 0.26, glow: 2.6 }],
  treasure: [120, { colours: [0xffc53d, 0xfff2b0, 0xff7ad9, 0x6fe3ff], speed: 12, up: 0.75, life: 1.9, size: 0.26, gravity: 9, glow: 2.6 }],
};

export function trapSparks(explosions: Pick<Explosions, 'sparks'>, { kind, at: [x, y, z] }: TrapHit): void {
  const [count, look] = LOOKS[kind] ?? [12, {}];
  explosions.sparks(x, y, z, count, { ...BASE, ...look });
}
