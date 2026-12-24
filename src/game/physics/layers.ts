/**
 * Who bumps into whom. The jeep has two shells: a narrow one for the ground,
 * and a wider, rounder one that covers its wheels too, for everything that
 * stands on the ground. Anything without a layer of its own meets both.
 */
const GROUND = 1;
const SOLID = 2;
const JEEP = 4;
const ALL = 0xffff;

/** Rapier's packing: what it is, then what it meets. */
const groups = (is: number, meets: number) => ((is << 16) | meets) >>> 0;

export const LAYERS = {
  ground: groups(GROUND, ALL),
  solid: groups(SOLID, ALL),
  /** The shell for the ground. */
  hull: groups(JEEP, ALL & ~SOLID),
  /** The shell for trees, walls and rocks. */
  bumper: groups(JEEP, ALL & ~GROUND),
};
