/** Which key or mouse button does what. The player can change these; they are kept in this browser. */
export const ACTIONS = {
  forward: { label: 'Drive, nose down in the air', keys: ['KeyW'] },
  back: { label: 'Brake and reverse, nose up in the air', keys: ['KeyS'] },
  left: { label: 'Steer left', keys: ['KeyA'] },
  right: { label: 'Steer right', keys: ['KeyD'] },
  boost: { label: 'Boost', keys: ['ShiftLeft', 'ShiftRight'] },
  drift: { label: 'Drift, or roll with steering in the air', keys: ['Space'] },
  rollLeft: { label: 'Roll left', keys: ['KeyQ'] },
  rollRight: { label: 'Roll right', keys: ['KeyE'] },
  combo: { label: 'Secondary rotation: hold with steer left or right in the air', keys: ['ShiftLeft', 'ShiftRight'] },
  jump: { label: 'Jump', keys: ['KeyC'] },
  horn: { label: 'Horn', keys: ['KeyH'] },
  danceForward: { label: 'Dance: lean forward', keys: ['ArrowUp'] },
  danceBack: { label: 'Dance: lean back', keys: ['ArrowDown'] },
  danceLeft: { label: 'Dance: lean left', keys: ['ArrowLeft'] },
  danceRight: { label: 'Dance: lean right', keys: ['ArrowRight'] },
  reset: { label: 'Back to the road', keys: ['KeyP'] },
  look: { label: 'Look around (hold and move the mouse, press to reset)', keys: ['Mouse1'] },
} as const satisfies Record<string, { label: string; keys: readonly string[] }>;

export type Action = keyof typeof ACTIONS;
export type Bindings = Record<Action, readonly string[]>;

export const ACTION_NAMES = Object.keys(ACTIONS) as Action[];
/** Keys the game itself uses, which can't be given to an action. */
export const RESERVED = ['Escape', 'KeyM', 'KeyF', 'KeyI'];
const STORE = 'jeep-world-controls';
const OLD_STORE = 'jeep-world-keys';

export function defaultBindings(): Bindings {
  return Object.fromEntries(ACTION_NAMES.map(a => [a, ACTIONS[a].keys])) as unknown as Bindings;
}

/** The most keys one action can have. */
export const MAX_KEYS = 3;

/**
 * Actions that only change what others do, so they may share a key with one:
 * Shift boosts, and with A or D in the air it also rolls.
 */
const SHARES: readonly Action[] = ['combo'];

/** Gives `key` to one action, taking it from any other that can't share it. With `add`, the action keeps the keys it had. */
export function rebind(b: Bindings, action: Action, key: string, add = false): Bindings {
  if (RESERVED.includes(key)) return b;
  const next = { ...b };
  for (const a of ACTION_NAMES)
    if (a === action || SHARES.includes(a) === SHARES.includes(action)) next[a] = next[a].filter(k => k !== key);
  next[action] = add ? [...next[action], key].slice(-MAX_KEYS) : [key];
  return next;
}

const DANCE_KEYS = [['forward', 'danceForward'], ['back', 'danceBack'], ['left', 'danceLeft'], ['right', 'danceRight']] as const;

export function readBindings(text: string | null): Bindings {
  const out = defaultBindings();
  if (!text) return out;
  try {
    const saved = JSON.parse(text) as Partial<Record<Action, unknown>>;
    for (const a of ACTION_NAMES) {
      const keys = saved[a];
      if (Array.isArray(keys) && keys.every(k => typeof k === 'string')) out[a] = keys;
    }
    if (!('danceForward' in saved)) {
      // Saved when the arrows drove. They dance now, unless they are the only keys an action has.
      for (const [drives, dances] of DANCE_KEYS) {
        const arrow = ACTIONS[dances].keys[0];
        const rest = out[drives].filter(k => k !== arrow);
        if (rest.length) out[drives] = rest;
      }
      for (const [, dances] of DANCE_KEYS)
        out[dances] = ACTIONS[dances].keys.filter(k => !ACTION_NAMES.some(a => a !== dances && out[a].includes(k)));
    }
  } catch {
    /* not ours: keep the defaults */
  }
  return out;
}

export function loadBindings(): Bindings {
  try {
    const saved = localStorage.getItem(STORE);
    if (saved !== null) return readBindings(saved);
    // Saved before "back to the road" moved off R.
    const old = readBindings(localStorage.getItem(OLD_STORE));
    return old.reset.join() === 'KeyR' ? { ...old, reset: ACTIONS.reset.keys } : old;
  } catch {
    return defaultBindings();
  }
}

export function saveBindings(b: Bindings): void {
  try {
    localStorage.setItem(STORE, JSON.stringify(b));
  } catch {
    /* private mode: they last for this visit */
  }
}

const MOUSE = ['Left mouse', 'Scroll button', 'Right mouse', 'Mouse back', 'Mouse forward'];

/** The code of a mouse button, in the style of keyboard codes. */
export const mouseCode = (button: number) => `Mouse${button}`;

/** A short name for a key code: KeyW is W, ArrowUp is Up. */
export function keyName(code: string): string {
  if (code.startsWith('Mouse')) return MOUSE[Number(code.slice(5))] ?? code;
  return code
    .replace(/^(Key|Digit|Arrow)/, '')
    .replace(/^(Shift|Control|Alt|Meta)(Left|Right)$/, '$2 $1')
    .replace('Control', 'Ctrl');
}
