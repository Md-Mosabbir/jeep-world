/**
 * What players' browsers say to each other. Everything that arrives is
 * checked here first: it comes from another computer, so it may be anything.
 */
import { COLOURS } from './colours';
import type { Point, Race } from '../race/course';
import { MAX_POINTS } from '../race/course';
import { cleanCode, cleanName, type Player } from './identity';

/** Raise this when messages or the world itself change, so old and new pages don't mix. */
export const VERSION = 10;
export const MAX_PLAYERS = 8;

/** Sender's clock (ms), x, y, z, quaternion x y z w, steering angle, speed, its signs (boost, horn, indicators, brakes), the four springs' lengths. */
export type Pose = readonly number[];
export const POSE_SIZE = 15;

export type Msg =
  /** "Are you there?" and its answer. */
  | { k: 'ask' }
  | { k: 'here'; name: string; count: number }
  /** Joining, and the host's answers. */
  | { k: 'hello'; v: number; name: string }
  | { k: 'welcome'; players: Player[] }
  | { k: 'no'; why: 'full' | 'version' }
  /** "I'm in someone else's world now: go there." */
  | { k: 'move'; to: string }
  | { k: 'join'; code: string; name: string; colour: number }
  | { k: 'left'; code: string }
  /** A pose. From the host it says whose; from a guest it is the guest's own. */
  | { k: 'pose'; p: Pose; code?: string }
  /** Where a kicked football went: place, velocity and spin. */
  | { k: 'ball'; id: string; b: readonly number[] }
  | { k: 'want-race'; points: Point[] }
  | { k: 'race'; race: Race }
  | { k: 'pass'; id: string; n: number; ms: number; code?: string }
  | { k: 'end-race' }
  | { k: 'bye' };

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const count = (x: unknown, max: number): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= max;

function points(x: unknown): Point[] | null {
  if (!Array.isArray(x) || x.length < 2 || x.length > MAX_POINTS) return null;
  const ok = x.every(p => Array.isArray(p) && p.length === 2 && p.every(v => num(v) && Math.abs(v) < 1e7));
  return ok ? x.map(p => [p[0], p[1]] as const) : null;
}

function player(x: unknown): Player | null {
  const o = x as Partial<Player> | null;
  const code = cleanCode(o?.code);
  return code && count(o?.colour, COLOURS.length - 1) ? { code, name: cleanName(o?.name) || code, colour: o.colour } : null;
}

/** The message in `data`, or null when it isn't one. */
export function parse(data: unknown): Msg | null {
  if (typeof data !== 'object' || data === null) return null;
  const m = data as Record<string, unknown>;
  const code = m.code === undefined ? undefined : cleanCode(m.code);
  if (code === null) return null;
  switch (m.k) {
    case 'ask':
    case 'bye':
    case 'end-race':
      return { k: m.k };
    case 'here':
      return count(m.count, 99) ? { k: 'here', name: cleanName(m.name), count: m.count } : null;
    case 'hello':
      return num(m.v) ? { k: 'hello', v: m.v, name: cleanName(m.name) } : null;
    case 'welcome': {
      if (!Array.isArray(m.players) || m.players.length > MAX_PLAYERS) return null;
      return { k: 'welcome', players: m.players.flatMap(p => player(p) ?? []) };
    }
    case 'no':
      return m.why === 'full' || m.why === 'version' ? { k: 'no', why: m.why } : null;
    case 'move': {
      const to = cleanCode(m.to);
      return to ? { k: 'move', to } : null;
    }
    case 'join': {
      const p = player(m);
      return p && { k: 'join', ...p };
    }
    case 'left':
      return code ? { k: 'left', code } : null;
    case 'pose':
      return Array.isArray(m.p) && m.p.length === POSE_SIZE && m.p.every(num) ? { k: 'pose', p: m.p, code } : null;
    case 'ball':
      return typeof m.id === 'string' && /^-?\d{1,7},-?\d{1,7}$/.test(m.id) && Array.isArray(m.b) && m.b.length === 9 && m.b.every((v, i) => num(v) && Math.abs(v) < (i < 3 ? 1e7 : 200))
        ? { k: 'ball', id: m.id, b: m.b }
        : null;
    case 'want-race': {
      const p = points(m.points);
      return p && { k: 'want-race', points: p };
    }
    case 'race': {
      const r = m.race as Partial<Race> | null;
      const p = points(r?.points);
      if (!p || typeof r?.id !== 'string' || r.id.length > 40 || !Array.isArray(r.runners) || r.runners.length > MAX_PLAYERS) return null;
      return { k: 'race', race: { id: r.id, points: p, runners: r.runners.flatMap(c => cleanCode(c) ?? []) } };
    }
    case 'pass':
      return typeof m.id === 'string' && count(m.n, MAX_POINTS) && num(m.ms) && m.ms >= 0
        ? { k: 'pass', id: m.id, n: m.n, ms: m.ms, code }
        : null;
    default:
      return null;
  }
}
