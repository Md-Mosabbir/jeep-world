/**
 * Remembers what a slow, pure function of a place answered. The land is asked
 * the same spots over and over (a corner's height, then its colour, then its
 * grass), and each answer takes several layers of noise.
 *
 * Every place has one spot in a table; a newcomer to the same spot takes it
 * over. So it never grows, and an answer is only ever given back for the very
 * same numbers.
 */
const spot = (x: number, z: number, mask: number) => {
  // Eighths of a metre, stirred so that rows and columns don't fall on top of each other.
  const h = Math.imul(Math.floor(x * 8) | 0, 0x9e3779b1) ^ Math.imul(Math.floor(z * 8) | 0, 0x85ebca6b);
  return (h ^ (h >>> 15)) & mask;
};

/** For answers that are numbers. `size` is a power of two. */
export function rememberNumber(size: number, ask: (x: number, z: number) => number): (x: number, z: number) => number {
  const xs = new Float64Array(size).fill(Number.NaN);
  const zs = new Float64Array(size);
  const values = new Float64Array(size);
  return (x, z) => {
    const k = spot(x, z, size - 1);
    if (xs[k] === x && zs[k] === z) return values[k]!;
    // Asked first: answering may ask other places, and those may use this spot.
    const v = ask(x, z);
    xs[k] = x;
    zs[k] = z;
    values[k] = v;
    return v;
  };
}

/** For answers that are objects. Whoever gets one must not change it. */
export function remember<T>(size: number, ask: (x: number, z: number) => T): (x: number, z: number) => T {
  const xs = new Float64Array(size).fill(Number.NaN);
  const zs = new Float64Array(size);
  const values: T[] = [];
  return (x, z) => {
    const k = spot(x, z, size - 1);
    if (xs[k] === x && zs[k] === z) return values[k]!;
    const v = ask(x, z);
    xs[k] = x;
    zs[k] = z;
    values[k] = v;
    return v;
  };
}
