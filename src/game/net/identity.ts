/** Who the player is and who their friends are. Kept in this browser, with no account. */
export interface Profile {
  name: string;
  /** The friend code others use to find this player. */
  code: string;
}
export interface Friend {
  code: string;
  name: string;
}

/** Someone in the same world. `colour` is their place in COLOURS. */
export interface Player extends Friend {
  colour: number;
}

export const NAME_MAX = 16;
export const CODE_LENGTH = 7;
/** No 0/O or 1/I/L, so a code can be read out loud. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PROFILE = 'jeep-world-player';
const FRIENDS = 'jeep-world-friends';

export function newCode(random: (n: number) => Uint8Array = n => crypto.getRandomValues(new Uint8Array(n))): string {
  return Array.from(random(CODE_LENGTH), b => LETTERS[b % LETTERS.length]).join('');
}

/** A typed or received code in its proper form, or null. */
export function cleanCode(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  const code = text.toUpperCase().replace(/[\s-]/g, '');
  return code.length === CODE_LENGTH && [...code].every(c => LETTERS.includes(c)) ? code : null;
}

/** A name that fits over a jeep: one line, no control characters, at most NAME_MAX letters. */
export function cleanName(text: unknown): string {
  if (typeof text !== 'string') return '';
  return [...text.replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, NAME_MAX).join('').trim();
}

const read = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode: it lasts for this visit */
  }
};

export function loadProfile(): Profile | null {
  const p = read(PROFILE) as Partial<Profile> | null;
  const code = cleanCode(p?.code);
  const name = cleanName(p?.name);
  return code && name ? { code, name } : null;
}
export const saveProfile = (p: Profile) => write(PROFILE, p);

export function loadFriends(): Friend[] {
  const list = read(FRIENDS);
  if (!Array.isArray(list)) return [];
  return list.flatMap((f: Partial<Friend> | null) => {
    const code = cleanCode(f?.code);
    return code ? [{ code, name: cleanName(f?.name) || code }] : [];
  });
}
export const saveFriends = (f: readonly Friend[]) => write(FRIENDS, f);

/** The list with this friend added, or renamed if already there. */
export const withFriend = (list: readonly Friend[], f: Friend): Friend[] =>
  list.some(o => o.code === f.code) ? list.map(o => (o.code === f.code ? f : o)) : [...list, f];
