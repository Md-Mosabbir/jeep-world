'use client';

import { useRef } from 'react';
import type { TornadoView } from '@/game/effects/tornado';
import { useFrame } from '@/hooks/use-frame';
import styles from './tornado-arrow.module.css';

/** Which way the tornado is and how far. It glides along the edge of the picture on its side. Written straight to the page each frame. */
export function TornadoArrow({ read }: { read: () => TornadoView | null }) {
  const root = useRef<HTMLDivElement>(null);
  const arrow = useRef<SVGSVGElement>(null);
  const metres = useRef<HTMLSpanElement>(null);

  useFrame(() => {
    const el = root.current;
    if (!el || !arrow.current || !metres.current) return;
    const v = read();
    el.hidden = !v;
    if (!v) return;
    // Straight ahead in the middle, to the side or behind at the edges.
    const turn = Math.atan2(Math.sin(v.bearing), Math.cos(v.bearing));
    el.style.setProperty('--side', String(Math.max(-1, Math.min(1, turn / 0.8))));
    arrow.current.style.transform = `rotate(${turn}rad)`;
    el.dataset.danger = String(v.near > 0.05 || v.metres < 60);
    const text = v.doomed ? 'No escape' : v.near > 0.05 ? 'Boost' : `${Math.round(v.metres / 5) * 5} m`;
    if (metres.current.textContent !== text) metres.current.textContent = text;
  });

  return (
    <div className={styles.arrow} ref={root} hidden aria-hidden="true">
      <svg viewBox="0 0 32 32" className={styles.funnel}><path d="M3 5h26M6 11h20M9 17h13M12 23h7M15 28h3" /></svg>
      <span ref={metres} />
      <svg ref={arrow} viewBox="0 0 24 24" className={styles.way}><path d="M12 2 20 21 12 16.5 4 21Z" /></svg>
    </div>
  );
}
