/** Jeep colours. There is one for every place in a world, so no two players there look the same. */
export interface JeepColour {
  /** The jeep's paint. */
  paint: string;
  /** A lighter one for names and marks, to read well on dark. */
  text: string;
}

export const COLOURS: readonly JeepColour[] = [
  { paint: '#d63a24', text: '#ff9a86' },
  { paint: '#2478d4', text: '#86c2ff' },
  { paint: '#e9b81f', text: '#ffd95e' },
  { paint: '#3c9d45', text: '#96e69d' },
  { paint: '#7f45cf', text: '#cdb0ff' },
  { paint: '#e2589c', text: '#ffaed3' },
  { paint: '#1fa79c', text: '#83ecdf' },
  { paint: '#e4e0d4', text: '#ffffff' },
];

/** A random colour nobody in `taken` has. */
export function freeColour(taken: readonly number[] = [], random: () => number = Math.random): number {
  const free = COLOURS.map((_, i) => i).filter(i => !taken.includes(i));
  return free[Math.floor(random() * free.length)] ?? 0;
}
