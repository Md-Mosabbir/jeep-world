/**
 * The catapult pads, made of simple painted parts: a stone ramp all round, a
 * plank plate with the way it throws painted on, lamps that light up one by
 * one as it winds up, and two leaning masts that show it from afar.
 * One set per size, pointing along +z.
 */
import { BoxGeometry, CylinderGeometry, TorusGeometry, type BufferGeometry } from 'three/webgpu';
import { Builder, at } from '../scene/builder';
import { linear } from '../scene/palette';
import { PADS, type PadSize } from '../world/catapults';

type RGB = [number, number, number];
const STONE = linear(0xb7a9c4) as RGB;
const STONE_TOP = linear(0xd8cbdc) as RGB;
const WOOD = linear(0xd59a5c) as RGB;
const DARK = linear(0x3b2f52) as RGB;
const IRON = linear(0x6d6486) as RGB;
const CREAM = linear(0xfff0d2) as RGB;

/** Each size has a colour of its own, so you know from afar what you are in for. */
export const PAD_COLOURS: Record<PadSize, number> = { small: 0x35d6c0, medium: 0xffb52e, large: 0xff4a5e };
export const LAMPS = 12;
/** How far the ramp goes on under the ground, for each metre it is wide. */
export const UNDER = 0.09;
/** The masts: how far to the side, how tall and how far they lean back (rad). */
export const mastOf = (size: PadSize) => {
  const { foot } = PADS[size];
  return { side: foot * 0.86, tall: foot * 0.82, lean: 0.28 };
};

export function padBase(size: PadSize): BufferGeometry {
  const { plate, foot, tall } = PADS[size];
  const colour = linear(PAD_COLOURS[size]) as RGB;
  const b = new Builder();
  const deep = foot * UNDER;
  // The ramp reaches into the ground, for where that falls away.
  const steep = (foot - plate - 0.5) / tall;
  b.add(new CylinderGeometry(plate + 0.5, foot + deep * steep, tall + deep, 40, 1, true), at(0, (tall - deep) / 2, 0), STONE, { skin: 'stone', round: foot });
  // A kerb in two colours round the plate.
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    b.add(new BoxGeometry(((plate + 0.28) * Math.PI * 2) / 24 + 0.03, 0.2, 0.5), at(Math.sin(a) * (plate + 0.28), tall + 0.02, Math.cos(a) * (plate + 0.28), 0, a), i % 2 ? colour : CREAM);
  }
  // The pit the plate sinks into.
  b.add(new CylinderGeometry(plate + 0.08, plate + 0.08, tall, 32, 1, true).scale(-1, 1, 1), at(0, tall / 2, 0), DARK);
  // Wedges on the ramp point the way.
  for (const k of [0.3, 0.72]) {
    const r = plate + 0.5 + (foot - plate - 0.5) * k;
    const y = tall * (1 - k) + 0.05;
    const tilt = Math.atan2(tall, foot - plate - 0.5);
    for (const s of [-1, 1]) b.add(new BoxGeometry(plate * 0.36, 0.07, 0.3), at(s * plate * 0.13, y, r, tilt, s * 0.6), colour, { glow: 0.35 });
  }
  const { side, tall: high, lean } = mastOf(size);
  const thick = 0.13 + foot * 0.018;
  for (const s of [-1, 1]) {
    const up = (m: number) => [Math.cos(lean) * m, -Math.sin(lean) * m] as const;
    const part = (g: BufferGeometry, m: number, c: RGB, o = {}) => b.add(g, at(s * side, up(m)[0], up(m)[1], -lean), c, o);
    part(new CylinderGeometry(thick * 0.8, thick * 1.25, high + 1.4, 10), high / 2 - 0.7, STONE_TOP, { skin: 'planks', round: thick });
    for (let i = 0; i < 3; i++) part(new CylinderGeometry(thick * 1.22, thick * 1.28, high * 0.1, 12), high * (0.32 + i * 0.2), i % 2 ? CREAM : colour);
    part(new CylinderGeometry(thick * 1.7, thick * 1.1, 0.16, 12), high, IRON, { skin: 'tin' });
    part(new CylinderGeometry(thick * 0.75, thick * 1.5, thick * 2.8, 10), high + thick * 1.6, colour, { glow: 1 });
  }
  return b.build(true);
}

/** Its top is at y 0. */
export function padPlate(size: PadSize): BufferGeometry {
  const { plate } = PADS[size];
  const colour = linear(PAD_COLOURS[size]) as RGB;
  const b = new Builder();
  b.add(new CylinderGeometry(plate, plate, 0.16, 36), at(0, -0.08, 0), WOOD, { skin: 'planks', round: plate });
  b.add(new TorusGeometry(plate - 0.12, 0.09, 8, 40), at(0, -0.01, 0, Math.PI / 2), IRON, { skin: 'tin' });
  // Three wide arrows, one behind the other.
  for (let i = 0; i < 3; i++)
    for (const s of [-1, 1]) b.add(new BoxGeometry(plate * 0.62, 0.05, plate * 0.17), at(s * plate * 0.225, 0.02, plate * (0.52 - i * 0.44), 0, s * 0.72), i === 0 ? colour : CREAM, { glow: i === 0 ? 0.6 : 0 });
  // The spring under it.
  for (let i = 0; i < 3; i++) b.add(new TorusGeometry(plate * 0.45, 0.09, 6, 20), at(0, -0.28 - i * 0.22, 0, Math.PI / 2), IRON);
  return b.build();
}

/** One lamp of the ring, a small stud. */
export const padLamp = (): BufferGeometry => new Builder().add(new CylinderGeometry(0.15, 0.2, 0.2, 10), at(0, 0.1, 0), [1, 1, 1]).build();

/** One mark of the arc in the air: a flat arrowhead pointing along +z. */
export function arcMark(): BufferGeometry {
  const b = new Builder();
  for (const s of [-1, 1]) b.add(new BoxGeometry(0.95, 0.09, 0.26), at(s * 0.31, 0, 0, 0, s * 0.75), [1, 1, 1]);
  return b.build();
}
/** Where it comes down: a thin ring. */
export const landRing = (): BufferGeometry => new TorusGeometry(1, 0.045, 6, 48).rotateX(Math.PI / 2);
