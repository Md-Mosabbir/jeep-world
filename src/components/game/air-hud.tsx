'use client';

import { useEffect, useState } from 'react';
import { airText, type AirText } from '@/game/air-text';
import type { AirView } from '@/game/scene/airscore';

const PERFECT_MS = 700;

/** The air-time score. Reads the game every frame, but only renders when the words change. */
export function AirHud({ read }: { read: () => AirView }) {
  const [text, setText] = useState<AirText | null>(null);

  useEffect(() => {
    let raf = 0;
    let perfects = 0;
    let perfectAt = -Infinity;
    let last = '';
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const view = read();
      const now = performance.now();
      const count = view.phase === 'air' ? view.perfects : 0;
      if (count > perfects) perfectAt = now;
      perfects = count;
      const next = airText(view, now - perfectAt < PERFECT_MS);
      const key = JSON.stringify(next);
      if (key === last) return;
      last = key;
      setText(next);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [read]);

  if (!text) return null;
  return (
    <div className="air-hud" data-kind={text.kind}>
      <div className="air-hud-top">
        <span className="air-hud-tier">{text.title}</span>
        <span className="air-hud-points">{text.points}</span>
      </div>
      <div className="air-hud-sub">{text.detail}</div>
    </div>
  );
}
