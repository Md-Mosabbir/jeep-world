'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AirHud } from '@/components/hud/air-hud';
import { BoostMeter } from '@/components/hud/boost-meter';
import { ControlsPanel } from '@/components/menu/controls-panel';
import { HomeMenu } from '@/components/menu/home-menu';
import menu from '@/components/menu/menu.module.css';
import { defaultBindings, loadBindings, saveBindings, type Bindings } from '@/game/input/bindings';
import { useGame } from './use-game';

type Screen = 'home' | 'controls' | 'drive';

/** The whole game: the world, and the menus and meters over it. The world drives itself behind the menus. */
export function GameView() {
  const stage = useRef<HTMLElement>(null);
  const { game, error } = useGame(stage);
  const [screen, setScreen] = useState<Screen>('home');
  const [started, setStarted] = useState(false);
  const [bindings, setBindings] = useState<Bindings>(defaultBindings);
  const driving = screen === 'drive';

  // After mounting, so the server and the first browser render agree.
  useEffect(() => setBindings(loadBindings()), []);
  useEffect(() => game?.setPlaying(driving), [game, driving]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') setScreen(s => (s === 'drive' ? 'home' : s === 'home' && started ? 'drive' : 'home'));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [started]);

  const changeKeys = useCallback(
    (b: Bindings) => {
      setBindings(b);
      saveBindings(b);
      game?.setBindings(b);
    },
    [game],
  );
  const play = () => {
    setStarted(true);
    setScreen('drive');
  };

  return (
    <main className="stage" ref={stage}>
      {error && <p className="stage-note" role="alert">{`The game stopped: ${error}`}</p>}
      {game && driving && (
        <>
          <AirHud read={game.air} />
          <BoostMeter read={game.readout} />
          <button type="button" className="stage-menu" onClick={() => setScreen('home')}>Menu</button>
        </>
      )}
      {!error && !driving && (
        <div className={menu.overlay}>
          {screen === 'home' && (
            <HomeMenu ready={!!game} started={started} onPlay={play} onControls={() => setScreen('controls')} />
          )}
          {screen === 'controls' && (
            <ControlsPanel bindings={bindings} onChange={changeKeys} onBack={() => setScreen('home')} />
          )}
        </div>
      )}
    </main>
  );
}
