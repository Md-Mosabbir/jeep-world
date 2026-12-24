/**
 * Who bumps into whom. The jeep has two shells: a narrow one for the ground,
 * and a wider, rounder one that covers its wheels too, for everything that
 * stands on the ground. Anything without a layer of its own meets both.
 */
const GROUND = 1;
const SOLID = 2;
const JEEP = 4;
const THIN = 8;
/** Balls, pins and friends' jeeps: they meet the bumper, and wheels don't stand on them. */
const MOVER = 16;
/** A cave's floor: ground, for a jeep that is under the ground. */
const CAVE = 32;
const ALL = 0xffff;

/** Rapier's packing: what it is, then what it meets. */
const groups = (is: number, meets: number) => ((is << 16) | meets) >>> 0;

export const LAYERS = {
  ground: groups(GROUND, ALL),
  caveFloor: groups(CAVE, ALL),
  solid: groups(SOLID, ALL),
  /** Fences and posts: too thin for a wheel to stand on. */
  thin: groups(THIN, ALL),
  /** The shell for the ground. */
  hull: groups(JEEP, ALL & ~SOLID & ~THIN & ~MOVER),
  /** The shell for trees, walls and rocks. */
  bumper: groups(JEEP, ALL & ~GROUND & ~CAVE),
  /** What the wheels roll on. */
  wheels: groups(JEEP, ALL & ~THIN & ~MOVER),
  /** The same in a cave, where the ground overhead is let go of. */
  hullUnder: groups(JEEP, ALL & ~SOLID & ~THIN & ~MOVER & ~GROUND),
  wheelsUnder: groups(JEEP, ALL & ~THIN & ~MOVER & ~GROUND),
  /** Balls find the ground by themselves (see toys.ts). */
  ball: groups(MOVER, ALL & ~GROUND),
  pin: groups(MOVER, ALL),
  /** A friend's jeep already knows where the walls are on its own screen. */
  friend: groups(MOVER, JEEP | MOVER),
};
