'use client';

import { useEffect, useState } from 'react';
import { ACTIONS, ACTION_NAMES, RESERVED, defaultBindings, keyName, rebind, type Action, type Bindings } from '@/game/input/bindings';
import styles from './menu.module.css';

interface Props {
  bindings: Bindings;
  onChange(b: Bindings): void;
  onBack(): void;
}

export function ControlsPanel({ bindings, onChange, onBack }: Props) {
  const [waiting, setWaiting] = useState<Action | null>(null);

  useEffect(() => {
    if (!waiting) return;
    const take = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code !== 'Escape') {
        if (RESERVED.includes(e.code)) return;
        onChange(rebind(bindings, waiting, e.code));
      }
      setWaiting(null);
    };
    window.addEventListener('keydown', take, true);
    return () => window.removeEventListener('keydown', take, true);
  }, [waiting, bindings, onChange]);

  return (
    <section className={styles.panel} aria-labelledby="controls-title">
      <h2 id="controls-title">Controls</h2>
      <p>Pick an action, then press the new key. Esc cancels.</p>
      <ul className={styles.keys}>
        {ACTION_NAMES.map(a => (
          <li key={a}>
            <span>{ACTIONS[a].label}</span>
            <button type="button" className={styles.key} aria-pressed={waiting === a} onClick={() => setWaiting(a)}>
              {waiting === a ? 'Press a key' : bindings[a].map(keyName).join(' or ') || 'Not set'}
            </button>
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
