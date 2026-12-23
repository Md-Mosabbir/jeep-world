import { readFileSync } from 'node:fs';

/** The packed plants, as the page would download them. */
export function plantFile(): ArrayBuffer {
  const b = readFileSync(new URL('../../src/game/scene/assets/plants.bin', import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
}
