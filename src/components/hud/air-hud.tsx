'use client';

import { useRef, useState } from 'react';
import { airText, type AirText } from '@/game/air-text';
import type { AirView } from '@/game/scene/airscore';
import { useFrame } from '@/hooks/use-frame';

const PERFECT_MS = 700;

/** The air-time score. Reads the game every frame, but only renders when the words change. */
export function AirHud({ read }: { read: () => AirView }) {
  const [text, setText] = useState<AirText | null>(null);
  const seen = useRef({ perfects: 0, perfectAt: -Infinity, key: '' });

  useFrame(() => {
    const s = seen.current;
    const view = read();
    const now = performance.now();
    const count = view.phase === 'air' || view.phase === 'landing' ? view.perfects : 0;
    if (count > s.perfects) s.perfectAt = now;
    s.perfects = count;
    const next = airText(view, now - s.perfectAt < PERFECT_MS);
    const key = JSON.stringify(next);
    if (key === s.key) return;
    s.key = key;
    setText(next);
  });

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
