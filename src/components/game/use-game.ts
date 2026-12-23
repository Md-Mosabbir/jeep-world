'use client';

import { useEffect, useState, type RefObject } from 'react';
import type { Game } from '@/game/start-game';

/** Runs the game inside `stage` for as long as the component is on the page. */
export function useGame(stage: RefObject<HTMLElement | null>): { game: Game | null; error: string | null } {
  const [game, setGame] = useState<Game | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    let gone = false;
    let running: Game | null = null;
    // Loaded here so Three.js and Rapier never run on the server.
    import('@/game/start-game')
      .then(m => (gone ? null : m.startGame(el, setError)))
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
      running?.stop();
      setGame(null);
    };
  }, [stage]);

  return { game, error };
}
