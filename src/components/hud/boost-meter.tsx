'use client';

import { useRef } from 'react';
import type { Readout } from '@/game/start-game';
import { useFrame } from '@/hooks/use-frame';
import styles from './boost-meter.module.css';

/** The arc covers this many degrees of the dial. */
const ARC = 270;

/** Boost left, with the speed inside. Written straight to the page each frame, with no React render. */
export function BoostMeter({ read }: { read: () => Readout }) {
  const root = useRef<HTMLDivElement>(null);
  const boost = useRef<HTMLElement>(null);
  const speed = useRef<HTMLElement>(null);

  useFrame(() => {
    const r = read();
    if (!root.current || !boost.current || !speed.current) return;
    root.current.style.setProperty('--sweep', `${r.boost * ARC}deg`);
    root.current.dataset.state = r.boosting ? 'boosting' : r.fastRefill ? 'fast' : 'idle';
    const level = String(Math.round(r.boost * 100));
    if (boost.current.textContent !== level) boost.current.textContent = level;
    const kmh = `${r.kmh} km/h`;
    if (speed.current.textContent !== kmh) speed.current.textContent = kmh;
  });

  return (
    <div className={styles.meter} ref={root}>
      <strong ref={boost}>100</strong>
      <span ref={speed}>0 km/h</span>
    </div>
  );
}
