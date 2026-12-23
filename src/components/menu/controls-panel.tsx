'use client';

import { useEffect, useState } from 'react';
import { ACTIONS, ACTION_NAMES, MAX_KEYS, RESERVED, defaultBindings, keyName, mouseCode, rebind, type Action, type Bindings } from '@/game/input/bindings';
import styles from './menu.module.css';

interface Props {
  bindings: Bindings;
  onChange(b: Bindings): void;
  onBack(): void;
}

export function ControlsPanel({ bindings, onChange, onBack }: Props) {
  /** The action waiting for a key, and whether the key joins the ones it has. */
  const [waiting, setWaiting] = useState<{ action: Action; add: boolean } | null>(null);

  useEffect(() => {
    if (!waiting) return;
    const take = (code: string) => {
      if (RESERVED.includes(code) && code !== 'Escape') return;
      if (code !== 'Escape') onChange(rebind(bindings, waiting.action, code, waiting.add));
      setWaiting(null);
    };
    const swallow = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    const key = (e: KeyboardEvent) => {
      swallow(e);
      take(e.code);
    };
    // Acts on letting go, so that press never lands on a button in this list as well.
    const mouse = (e: MouseEvent) => {
      swallow(e);
      take(mouseCode(e.button));
    };
    const events = ['mousedown', 'contextmenu'] as const;
    window.addEventListener('keydown', key, true);
    window.addEventListener('mouseup', mouse, true);
    for (const e of events) window.addEventListener(e, swallow, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('mouseup', mouse, true);
      // The click and menu that follow this press arrive just after; swallow those too.
      const last = ['click', 'contextmenu'] as const;
      for (const e of last) window.addEventListener(e, swallow, true);
      setTimeout(() => last.forEach(e => window.removeEventListener(e, swallow, true)), 80);
      for (const e of events) window.removeEventListener(e, swallow, true);
    };
  }, [waiting, bindings, onChange]);

  return (
    <section className={styles.panel} aria-labelledby="controls-title">
      <h2 id="controls-title">Controls</h2>
      <p className={styles.touch}>On a touch screen: drag on the left to drive, or to tilt and turn in the air. The two round arrows rotate the jeep in the air. Drag on the right to look around, tap there to look ahead. The road button by the menu puts you back on the road.</p>
      <p>Pick an action, then press a key or a mouse button. Esc cancels. + adds another. Your choices are saved in this browser.</p>
      <ul className={styles.keys}>
        {ACTION_NAMES.map(a => (
          <li key={a}>
            <span>{ACTIONS[a].label}</span>
            <div className={styles.binds}>
              <button
                type="button"
                className={styles.key}
                aria-pressed={waiting?.action === a}
                onClick={() => setWaiting({ action: a, add: false })}
              >
                {waiting?.action === a ? 'Press a key or button' : bindings[a].map(keyName).join(' or ') || 'Not set'}
              </button>
              <button
                type="button"
                className={styles.add}
                aria-label={`Add another key for ${ACTIONS[a].label}`}
                disabled={bindings[a].length >= MAX_KEYS}
                onClick={() => setWaiting({ action: a, add: true })}
              >
                +
              </button>
            </div>
          </li>
        ))}
      </ul>
      <p>M switches sound, F is full screen, Esc opens the menu.</p>
      <div className={styles.row}>
        <button type="button" className={styles.main} onClick={onBack}>Done</button>
        <button type="button" onClick={() => onChange(defaultBindings())}>Reset keys</button>
      </div>
    </section>
  );
}
