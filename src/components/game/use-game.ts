'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Progress } from '@/game/loading';
import type { QualityName } from '@/game/scene/quality';
import type { Game, Place } from '@/game/start-game';

/**
 * Runs the game inside `stage` for as long as the component is on the page. A new
 * quality builds the world again, with the jeep where it was. Null: not known yet.
 */
export function useGame(stage: RefObject<HTMLElement | null>, quality: QualityName | null): { game: Game | null; error: string | null; progress: Progress | null } {
  const [game, setGame] = useState<Game | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [progress, setProgress] = useState<Progress | null>(null);
  const place = useRef<Place | null>(null);

  useEffect(() => {
    const el = stage.current;
    if (!el || !quality) return;
    let gone = false;
    let running: Game | null = null;
    const stop = new AbortController();
    setProgress(null);
    // Loaded here so Three.js and Rapier never run on the server.
    import('@/game/start-game')
      .then(m => (gone ? null : m.startGame(el, { quality, at: place.current, onFault: setError, onProgress: p => !gone && setProgress(p), signal: stop.signal })))
      .then(g => {
        if (!g) return;
        if (gone) return g.stop();
        running = g;
        setGame(g);
      })
      .catch((e: unknown) => {
        if (!gone) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      gone = true;
      stop.abort();
      if (running) {
        place.current = running.where();
        running.stop();
      }
      setGame(null);
    };
  }, [stage, quality]);

  return { game, error, progress };
}
