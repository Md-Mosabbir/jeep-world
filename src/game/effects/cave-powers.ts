/**
 * What a cave does to the jeep: mushrooms and hay throw it, ice lets it
 * slide, lava makes it hop, a wind lifts it out through the roof. The great
 * crystal in the deepest room fills the boost for a while, and is remembered.
 */
import type { V3 } from '../physics/math';
import type { PhysicsWorld } from '../physics/physics-world';
import type { CaveField } from '../scene/cave-field';
import { BIOMES, type Biome } from '../world/biomes';
import { CAVE_LOOKS } from '../world/cave-looks';
import { TRAITS, bouncersOf, draftOf, inRoom, poolOf, ventAt, ventsOf, type Spot } from '../world/cave-traits';
import type { Cave } from '../world/caves';
import type { Explosions } from './explosions';

const STORE = 'jeep-world.great-crystals';
/** Seconds of a tank that stays full. */
export const GIFT = 45;
/** How near counts as touching the great crystal, and any other. */
const REACH = 5.5;
const CHIMES = 3.4;

export interface CaveJeep {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly motion: V3;
  readonly under: boolean;
  footing: number;
  weight: number;
  readonly boost: { gift: number };
  shove(by: V3, spin?: V3): void;
}

export class CavePowers {
  /** For the sounds: how often each happened, and how high the last chime was (0..1). */
  chimes = 0;
  pitch = 0;
  bounces = 0;
  gifts = 0;
  blows = 0;
  /** Told when a great crystal is found. */
  tell: (text: string) => void = () => {};
  readonly found: Set<Biome>;
  private cave: Cave | null = null;
  private bouncers: Spot[] = [];
  private vents: Spot[] = [];
  private pool: Spot | null = null;
  private wind: ReturnType<typeof draftOf> | null = null;
  private rest = 0;
  private given: Cave | null = null;
  private ringing = -1;
  private blowing = -1;
  private horn = false;
  private clock = 0;
  private readonly stop: () => void;

  constructor(
    private readonly field: Pick<CaveField, 'cave' | 'crystals' | 'call' | 'step'>,
    physics: Pick<PhysicsWorld, 'eachStep'>,
    private readonly jeep: CaveJeep,
    private readonly explosions: Pick<Explosions, 'sparks'>,
  ) {
    let kept: unknown;
    try {
      kept = JSON.parse(globalThis.localStorage?.getItem(STORE) ?? '[]');
    } catch {
      kept = [];
    }
    this.found = new Set(BIOMES.filter(b => Array.isArray(kept) && kept.includes(b)));
    this.stop = physics.eachStep(dt => this.push(dt));
  }

  /** Every frame, with the clock that everyone shares (s). */
  step(dt: number, clock: number, horn: boolean): void {
    this.clock = clock;
    const { cave: c, crystals } = this.field;
    if (c !== this.cave) this.enter(c);
    this.field.step(dt, k => ventAt(k, clock));
    const { x, y, z, under } = this.jeep;
    this.jeep.footing = c && under && inRoom(c, x, y, z) ? (TRAITS[c.biome].grip ?? 1) : 1;
    this.jeep.weight = c && under ? (TRAITS[c.biome].weight ?? 1) : 1;
    if (c && horn && !this.horn && under) this.field.call(x, y, z);
    this.horn = horn;
    if (!c || !under) return;
    // Crystals ring as the jeep brushes past.
    let near = -1;
    crystals.forEach((k, i) => {
      if (Math.hypot(k.x - x, k.y - y, k.z - z) < CHIMES + k.size * 0.5) near = i;
    });
    if (near >= 0 && near !== this.ringing) {
      this.chimes++;
      this.pitch = 1 - Math.min(1, crystals[near]!.size / 2.4);
    }
    this.ringing = near;
    const great = crystals.at(-1);
    if (great && this.given !== c && Math.hypot(great.x - x, great.y - y, great.z - z) < REACH) this.give(c, great);
    // The vent nearest to the jeep is the one that shows.
    let blowing = -1;
    this.vents.forEach((v, k) => {
      if (ventAt(k, clock) > 1 && Math.hypot(v.x - x, v.z - z) < 60) blowing = k;
    });
    if (blowing >= 0 && blowing !== this.blowing) {
      this.blows++;
      const v = this.vents[blowing]!;
      this.explosions.sparks(v.x, v.y + 0.4, v.z, 34, { colours: [0xff8a3c, 0xffd9a0, 0x9a92a4], speed: 15, up: 0.93, life: 1.3, size: 0.3, gravity: 13, drag: 0.6, glow: 1.6 });
    }
    this.blowing = blowing;
  }

  private enter(c: Cave | null): void {
    this.cave = c;
    this.bouncers = c ? bouncersOf(c) : [];
    this.vents = c ? ventsOf(c) : [];
    this.pool = c && poolOf(c);
    this.wind = c && draftOf(c);
    this.given = null;
    this.ringing = -1;
  }

  private give(c: Cave, at: { x: number; y: number; z: number }): void {
    this.given = c;
    this.jeep.boost.gift = GIFT;
    this.gifts++;
    this.field.call(at.x, at.y + 2, at.z);
    this.explosions.sparks(at.x, at.y + 4, at.z, 60, { colours: [0xffc23d, 0xfff0b0, CAVE_LOOKS[c.biome].crystals[0]], speed: 15, up: 0.35, life: 1.8, size: 0.32, gravity: 6, drag: 1.1, glow: 2.4 });
    this.found.add(c.biome);
    try {
      globalThis.localStorage?.setItem(STORE, JSON.stringify([...this.found]));
    } catch {
      /* private mode: they last this visit */
    }
    this.tell(`Great crystal of ${TRAITS[c.biome].name}: endless boost for ${GIFT} s (${this.found.size} of ${BIOMES.length})`);
  }

  private bounce(up: number, colours: readonly number[]): void {
    const { x, y, z, motion } = this.jeep;
    this.jeep.shove([0, up - motion[1], 0]);
    this.rest = 0.35;
    this.bounces++;
    this.explosions.sparks(x, y - 0.6, z, 18, { colours: [...colours], speed: 8, up: 0.5, life: 0.9, size: 0.22, gravity: 9, drag: 0.8, glow: 1.6 });
  }

  /** In every step of the physics. */
  private push(dt: number): void {
    this.rest -= dt;
    const { jeep, cave: c } = this;
    if (!c) return;
    const { x, y, z, motion } = jeep;
    const w = this.wind;
    if (w && y > w.from && y < w.to && Math.hypot(x - w.x, z - w.z) < w.radius) {
      const a = Math.min(40, Math.max(0, (16 - motion[1]) * 5));
      // At the top it hands the jeep on, over the rim.
      const over = y > c.hole.ground + 1.5;
      // Below it keeps the jeep off the shaft's walls.
      const pull = (at: number, mid: number, v: number, on: number) => (over ? on * 20 : (mid - at) * 3 - v * 2.4);
      jeep.shove([pull(x, w.x, motion[0], c.dx) * dt, a * dt, pull(z, w.z, motion[2], c.dz) * dt]);
    }
    if (!jeep.under) return;
    const trait = TRAITS[c.biome];
    if (trait.skyRamp) {
      const [ox, oz] = [x - c.jump.x, z - c.jump.z];
      const along = ox * c.jump.dx + oz * c.jump.dz;
      const going = motion[0] * c.jump.dx + motion[2] * c.jump.dz;
      if (along > 0 && along < 21 && Math.abs(ox * c.jump.dz - oz * c.jump.dx) < 4.6 && going > 4 && going < 24)
        jeep.shove([c.jump.dx * 22 * dt, 11 * dt, c.jump.dz * 22 * dt]);
    }
    const p = this.pool;
    if (p && Math.hypot(x - p.x, z - p.z) < p.size * 0.97 && y - 0.85 < p.y) {
      if (trait.pool === 'lava') {
        if (this.rest <= 0) this.bounce(8.5, [0xff6a1c, 0xffd04a]);
      } else {
        const slow = 1 - Math.exp(-0.9 * dt);
        const [ox, oz] = [x - p.x, z - p.z];
        const turn = trait.whirl ? 7 * dt / Math.max(4, Math.hypot(ox, oz)) : 0;
        jeep.shove([-motion[0] * slow + oz * turn, 0, -motion[2] * slow - ox * turn]);
      }
    }
    if (this.rest > 0) return;
    for (const b of this.bouncers) {
      const tall = b.size * (trait.bounce!.kind === 'bale' ? 1.9 : 1.2);
      if (Math.hypot(x - b.x, z - b.z) < b.size + 0.6 && y - 0.9 < b.y + tall && y > b.y - 1 && motion[1] < 5) return this.bounce(trait.bounce!.up, [...CAVE_LOOKS[c.biome].crystals]);
    }
    this.vents.forEach((v, k) => {
      if (ventAt(k, this.clock) > 1 && Math.hypot(x - v.x, z - v.z) < v.size + 0.8 && y - v.y < 4 && this.rest <= 0) this.bounce(15, [0xff8a3c, 0xffd9a0]);
    });
  }

  dispose(): void {
    this.stop();
    this.jeep.footing = this.jeep.weight = 1;
  }
}
