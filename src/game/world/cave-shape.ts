/**
 * Turns a cave's open air into rock you can see and drive on, block by block,
 * with "surface nets" (Gibson 1998): one corner in every small cube that the
 * rock's face runs through, and a square wherever four of them meet.
 * Neighbouring blocks work out the same corners, so no seam shows.
 */
import { APRON, APRON_LOW, CAVE_BOUND, air, doorway, open, partsNear, type Cave } from './caves';

/** Metres between samples, and cubes along a block's side. */
const GRID = 1.25;
const N = 16;
export const BLOCK = GRID * N;
const S = N + 3;
/** Samples along a lump's side, and how far from the rock its middle must be for none to be in it (m). */
const LUMP = 4;
const FAR = 7.5;
/** Rounder than the true distance: how far off a block's middle the rock may be. */
const REACH = (BLOCK / 2) * Math.sqrt(3) + 4;

export interface Block {
  /** Its corner with the lowest numbers. */
  x: number;
  y: number;
  z: number;
}
export interface BlockShape {
  points: Float32Array;
  normals: Float32Array;
  /** 0 in tight corners, 1 in the open. */
  open: Float32Array;
  /** Triangles to stand on, then the walls and roofs. */
  floor: Uint32Array;
  walls: Uint32Array;
}

/** Every block a cave's rock may show in. */
export function blocksOf(c: Cave): Block[] {
  const out: Block[] = [];
  const from = (v: number) => Math.floor((v - CAVE_BOUND) / BLOCK) * BLOCK;
  const half = BLOCK / 2;
  for (let x = from(c.x); x < c.x + CAVE_BOUND; x += BLOCK)
    for (let z = from(c.z); z < c.z + CAVE_BOUND; z += BLOCK) {
      const door = doorway(c, x + half, z + half) < half * 1.5 + APRON;
      const parts = partsNear(c, x + half, z + half, half * 1.5);
      const rooms = [c.hall, c.deep].some(r => Math.hypot(x + half - r.x, z + half - r.z) < r.along + half * 1.5);
      if (!door && !parts.length && !rooms) continue;
      for (let y = Math.floor((c.low - 4) / BLOCK) * BLOCK; y < c.high + 4; y += BLOCK) {
        if (door || Math.abs(air(c, x + half, y + half, z + half, parts)) < REACH) out.push({ x, y, z });
      }
    }
  return out;
}

const EDGES: readonly (readonly [number, number])[] = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];

/** Builds a block, stopping now and then so that the work can be spread over frames. Null where no rock shows. */
export function* shapeBlock(c: Cave, height: (x: number, z: number) => number, b: Block): Generator<void, BlockShape | null> {
  const d = new Float32Array(S * S * S);
  const parts = partsNear(c, b.x + BLOCK / 2, b.z + BLOCK / 2, BLOCK * 0.75);
  const at = (i: number, j: number, k: number) => (k * S + j) * S + i;
  /** The height of the ground round an opening; far overhead where the ground is whole. */
  const top = new Float32Array(S * S).fill(1e6);
  let any = 0;
  let whole = true;
  for (let k = 0; k < S; k++)
    for (let i = 0; i < S; i++) {
      const [x, z] = [b.x + (i - 1) * GRID, b.z + (k - 1) * GRID];
      if (doorway(c, x, z) < APRON + 3) (top[k * S + i] = height(x, z) - APRON_LOW), (whole = false);
    }
  yield;
  // In lumps of 4 x 4 x 4 samples: one look at the middle tells whether any rock face can be near.
  const mid = 1.5 * GRID;
  for (let k0 = 0; k0 < S; k0 += LUMP) {
    for (let j0 = 0; j0 < S; j0 += LUMP)
      for (let i0 = 0; i0 < S; i0 += LUMP) {
        const [x0, y0, z0] = [b.x + (i0 - 1) * GRID, b.y + (j0 - 1) * GRID, b.z + (k0 - 1) * GRID];
        const far = whole ? air(c, x0 + mid, y0 + mid, z0 + mid, parts) : 0;
        const skip = Math.abs(far) > FAR;
        for (let k = k0; k < Math.min(S, k0 + LUMP); k++)
          for (let j = j0; j < Math.min(S, j0 + LUMP); j++)
            for (let i = i0; i < Math.min(S, i0 + LUMP); i++) {
              const v = skip ? far : open(c, b.x + (i - 1) * GRID, b.y + (j - 1) * GRID, b.z + (k - 1) * GRID, top[k * S + i]!, parts);
              d[at(i, j, k)] = v;
              any |= v > 0 ? 1 : 2;
            }
      }
    yield;
  }
  if (any !== 3) return null;

  const points: number[] = [];
  const normals: number[] = [];
  const room: number[] = [];
  const cells = new Int32Array(S * S * S).fill(-1);
  const g = new Float32Array(8);
  for (let k = 0; k < S - 1; k++) {
    for (let j = 0; j < S - 1; j++)
      for (let i = 0; i < S - 1; i++) {
        let mask = 0;
        for (let q = 0; q < 8; q++) {
          g[q] = d[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]!;
          if (g[q]! > 0) mask |= 1 << q;
        }
        if (mask === 0 || mask === 255) continue;
        let [px, py, pz, n] = [0, 0, 0, 0];
        for (const [e, f] of EDGES) {
          if (g[e]! > 0 === g[f]! > 0) continue;
          const t = g[e]! / (g[e]! - g[f]!);
          px += (e & 1) + ((f & 1) - (e & 1)) * t;
          py += ((e >> 1) & 1) + (((f >> 1) & 1) - ((e >> 1) & 1)) * t;
          pz += (e >> 2) + ((f >> 2) - (e >> 2)) * t;
          n++;
        }
        [px, py, pz] = [px / n, py / n, pz / n];
        const [x, y, z] = [b.x + (i - 1 + px) * GRID, b.y + (j - 1 + py) * GRID, b.z + (k - 1 + pz) * GRID];
        // The skin on the ground ends a little past the opening.
        if (doorway(c, x, z) > APRON && y > height(x, z) - 1.2) {
          cells[at(i, j, k)] = -2;
          continue;
        }
        const nx = g[1]! + g[3]! + g[5]! + g[7]! - g[0]! - g[2]! - g[4]! - g[6]!;
        const ny = g[2]! + g[3]! + g[6]! + g[7]! - g[0]! - g[1]! - g[4]! - g[5]!;
        const nz = g[4]! + g[5]! + g[6]! + g[7]! - g[0]! - g[1]! - g[2]! - g[3]!;
        const long = Math.hypot(nx, ny, nz) || 1;
        const [ux, uy, uz] = [nx / long, ny / long, nz / long];
        cells[at(i, j, k)] = points.length / 3;
        points.push(x, y, z);
        normals.push(ux, uy, uz);
        const ground = top[k * S + i]!;
        let clear = 0;
        for (const r of [1.4, 4]) clear += Math.min(1, Math.max(0, open(c, x + ux * r, y + uy * r, z + uz * r, ground, parts) / r)) / 2;
        room.push(clear);
      }
    yield;
  }

  const floor: number[] = [];
  const walls: number[] = [];
  const tri = (p: number, q: number, r: number) => {
    const P = (v: number, a: number) => points[v * 3 + a]!;
    const [ax, ay, az] = [P(q, 0) - P(p, 0), P(q, 1) - P(p, 1), P(q, 2) - P(p, 2)];
    const [bx, by, bz] = [P(r, 0) - P(p, 0), P(r, 1) - P(p, 1), P(r, 2) - P(p, 2)];
    const up = az * bx - ax * bz;
    const size = Math.hypot(ay * bz - az * by, up, ax * by - ay * bx);
    if (size > 1e-6) (up / size > 0.55 ? floor : walls).push(p, q, r);
  };
  const quad = (p: number, q: number, r: number, s: number, flip: boolean) => {
    if (p < 0 || q < 0 || r < 0 || s < 0) return;
    if (flip) [q, s] = [s, q];
    tri(p, q, r);
    tri(p, r, s);
  };
  for (let k = 1; k <= N; k++)
    for (let j = 1; j <= N; j++)
      for (let i = 1; i <= N; i++) {
        const here = d[at(i, j, k)]! > 0;
        const cell = (a: number, e: number, f: number) => cells[at(i - a, j - e, k - f)]!;
        if (here !== d[at(i + 1, j, k)]! > 0) quad(cell(0, 0, 0), cell(0, 1, 0), cell(0, 1, 1), cell(0, 0, 1), here);
        if (here !== d[at(i, j + 1, k)]! > 0) quad(cell(0, 0, 0), cell(0, 0, 1), cell(1, 0, 1), cell(1, 0, 0), here);
        if (here !== d[at(i, j, k + 1)]! > 0) quad(cell(0, 0, 0), cell(1, 0, 0), cell(1, 1, 0), cell(0, 1, 0), here);
      }
  if (!floor.length && !walls.length) return null;
  return {
    points: new Float32Array(points), normals: new Float32Array(normals), open: new Float32Array(room),
    floor: new Uint32Array(floor), walls: new Uint32Array(walls),
  };
}
