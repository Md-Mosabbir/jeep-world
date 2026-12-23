'use client';

import { useEffect, useRef, useState } from 'react';
import type { Game } from '@/game/start-game';
import { AirHud } from './air-hud';
import { KeyHints } from './key-hints';

/** Runs the game for as long as this component is on the page. */
export function GameView() {
  const stage = useRef<HTMLElement>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    let gone = false;
    let running: Game | null = null;
    // Loaded here so Three.js never runs on the server.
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
  }, []);

  return (
    <main className="stage" ref={stage}>
      {error ? (
        <p className="stage-note" role="alert">{`The game stopped: ${error}`}</p>
      ) : (
        !game && <p className="stage-note" role="status">Loading the world</p>
      )}
      {game && <KeyHints />}
      {game && <AirHud read={game.air} />}
    </main>
  );
}
