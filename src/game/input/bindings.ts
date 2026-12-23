/** Which key does what. The player can change these; they are kept in this browser. */
export const ACTIONS = {
  forward: { label: 'Drive, nose down in the air', keys: ['KeyW', 'ArrowUp'] },
  back: { label: 'Brake and reverse, nose up in the air', keys: ['KeyS', 'ArrowDown'] },
  left: { label: 'Steer left', keys: ['KeyA', 'ArrowLeft'] },
  right: { label: 'Steer right', keys: ['KeyD', 'ArrowRight'] },
  boost: { label: 'Boost', keys: ['ShiftLeft', 'ShiftRight'] },
  drift: { label: 'Drift, or roll with steering in the air', keys: ['Space'] },
  rollLeft: { label: 'Roll left', keys: ['KeyQ'] },
  rollRight: { label: 'Roll right', keys: ['KeyE'] },
  jump: { label: 'Jump', keys: ['KeyC'] },
  reset: { label: 'Back to the road', keys: ['KeyR'] },
} as const satisfies Record<string, { label: string; keys: readonly string[] }>;

export type Action = keyof typeof ACTIONS;
export type Bindings = Record<Action, readonly string[]>;

export const ACTION_NAMES = Object.keys(ACTIONS) as Action[];
/** Keys the game itself uses, which can't be given to an action. */
export const RESERVED = ['Escape', 'KeyM', 'KeyF'];
const STORE = 'jeep-world-keys';

export function defaultBindings(): Bindings {
  return Object.fromEntries(ACTION_NAMES.map(a => [a, ACTIONS[a].keys])) as unknown as Bindings;
}

/** Gives `key` to one action, taking it from any other. */
export function rebind(b: Bindings, action: Action, key: string): Bindings {
  if (RESERVED.includes(key)) return b;
  const next = { ...b };
  for (const a of ACTION_NAMES) next[a] = next[a].filter(k => k !== key);
  next[action] = [key];
  return next;
}

export function readBindings(text: string | null): Bindings {
  const out = defaultBindings();
  if (!text) return out;
  try {
    const saved = JSON.parse(text) as Partial<Record<Action, unknown>>;
    for (const a of ACTION_NAMES) {
      const keys = saved[a];
      if (Array.isArray(keys) && keys.every(k => typeof k === 'string')) out[a] = keys;
    }
  } catch {
    /* not ours: keep the defaults */
  }
  return out;
}

export function loadBindings(): Bindings {
  try {
    return readBindings(localStorage.getItem(STORE));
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

/** A short name for a key code: KeyW is W, ArrowUp is Up. */
export function keyName(code: string): string {
  return code
    .replace(/^(Key|Digit|Arrow)/, '')
    .replace(/^(Shift|Control|Alt|Meta)(Left|Right)$/, '$2 $1')
    .replace('Control', 'Ctrl');
}
