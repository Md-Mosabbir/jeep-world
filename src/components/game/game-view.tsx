'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AirHud } from '@/components/hud/air-hud';
import { BenchView } from '@/components/hud/bench-view';
import { BoostMeter } from '@/components/hud/boost-meter';
import { FriendsPanel } from '@/components/friends/friends-panel';
import { TornadoArrow } from '@/components/hud/tornado-arrow';
import { StatsView } from '@/components/hud/stats-view';
import { Notice } from '@/components/hud/notice';
import { LoadingScreen } from '@/components/loading/loading-screen';
import { ControlsPanel } from '@/components/menu/controls-panel';
import { GraphicsPanel } from '@/components/menu/graphics-panel';
import { HomeMenu } from '@/components/menu/home-menu';
import menu from '@/components/menu/menu.module.css';
import { RaceHud } from '@/components/race/race-hud';
import { RacePanel } from '@/components/race/race-panel';
import type { BenchResult } from '@/game/benchmark';
import { loadQuality, saveQuality } from '@/game/graphics';
import { cleanCode } from '@/game/net/identity';
import { defaultBindings, loadBindings, saveBindings, type Bindings } from '@/game/input/bindings';
import type { QualityName } from '@/game/scene/quality';
import { useGame } from './use-game';

type Screen = 'home' | 'controls' | 'graphics' | 'friends' | 'race' | 'drive' | 'bench';

/** The whole game: the world, and the menus and meters over it. The world drives itself behind the menus. */
export function GameView() {
  const stage = useRef<HTMLElement>(null);
  const [quality, setQuality] = useState<QualityName | null>(null);
  const { game, error, progress } = useGame(stage, quality);
  const [screen, setScreen] = useState<Screen>('home');
  const [started, setStarted] = useState(false);
  const [bindings, setBindings] = useState<Bindings>(defaultBindings);
  const [bench, setBench] = useState<BenchResult | null>(null);
  const driving = screen === 'drive';
  // Pressed before the world was there: remembered, and done as soon as it is.
  const [wanted, setWanted] = useState<'drive' | 'friends' | 'race' | null>(null);
  // The loading screen stays for a moment while it fades into the world.
  const [covered, setCovered] = useState(true);
  useEffect(() => {
    if (!game) return setCovered(true);
    const t = setTimeout(() => setCovered(false), 800);
    return () => clearTimeout(t);
  }, [game]);
  useEffect(() => {
    if (!game || !wanted) return;
    setWanted(null);
    if (wanted === 'drive') setStarted(true);
    setScreen(wanted);
  }, [game, wanted]);

  // After mounting, so the server and the first browser render agree.
  useEffect(() => {
    setBindings(loadBindings());
    setQuality(loadQuality());
  }, []);
  useEffect(() => game?.setPlaying(driving), [game, driving]);

  // An invite link (?join=CODE) opens the friends screen once the world is there.
  const [invite, setInvite] = useState<string | null>(null);
  useEffect(() => {
    if (!game) return;
    const url = new URL(location.href);
    const code = cleanCode(url.searchParams.get('join'));
    if (!url.searchParams.has('join')) return;
    url.searchParams.delete('join');
    history.replaceState(null, '', url);
    if (!code) return;
    setInvite(code);
    setScreen('friends');
  }, [game]);

  // When a race starts, whoever started it, everybody drives.
  useEffect(() => {
    if (!game) return;
    let race = game.session.view.race;
    return game.session.subscribe(() => {
      const now = game.session.view.race;
      if (now && now !== race) {
        setStarted(true);
        setScreen('drive');
      }
      race = now;
    });
  }, [game]);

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
  const changeQuality = (q: QualityName) => {
    saveQuality(q);
    setQuality(q);
  };
  const play = () => {
    if (!game) return setWanted('drive');
    setStarted(true);
    setScreen('drive');
  };

  return (
    <main className="stage" ref={stage}>
      {covered && !error && <LoadingScreen progress={progress} leaving={!!game} quiet={screen !== 'home'} />}
      {error && (
        <div className="stage-note" role="alert">
          <p>{`The game stopped: ${error}`}</p>
          <button type="button" className="stage-again" onClick={() => location.reload()}>Try again</button>
        </div>
      )}
      {game && driving && (
        <>
          <AirHud read={game.air} />
          <BoostMeter read={game.readout} />
          <StatsView read={game.stats} />
          <TornadoArrow read={game.tornado} />
          <RaceHud session={game.session} />
          <button type="button" className="stage-menu" onClick={() => setScreen('home')}>Menu</button>
        </>
      )}
      {game && <Notice session={game.session} />}
      {game && screen === 'bench' && (
        <BenchView
          game={game}
          onDone={r => {
            if (r) setBench(r);
            setScreen('graphics');
          }}
        />
      )}
      {!error && !driving && screen !== 'bench' && (
        <div className={menu.overlay}>
          {screen === 'home' && (
            <HomeMenu waiting={wanted} started={started} onPlay={play} onFriends={() => (game ? setScreen('friends') : setWanted('friends'))} onRace={() => (game ? setScreen('race') : setWanted('race'))} onGraphics={() => setScreen('graphics')} onControls={() => setScreen('controls')} />
          )}
          {screen === 'friends' && game && (
            <FriendsPanel session={game.session} invite={invite} onJoined={play} onRace={() => setScreen('race')} onBack={() => setScreen('home')} />
          )}
          {screen === 'race' && game && <RacePanel game={game} onBack={() => setScreen('home')} />}
          {screen === 'graphics' && quality && (
            <GraphicsPanel quality={quality} ready={!!game} together={!!game?.session.view.players.length} result={bench} canBench={!game?.session.view.players.length && !game?.session.view.race} onBench={() => setScreen('bench')} onChange={changeQuality} onBack={() => setScreen('home')} />
          )}
          {screen === 'controls' && (
            <ControlsPanel bindings={bindings} onChange={changeKeys} onBack={() => setScreen('home')} />
          )}
        </div>
      )}
    </main>
  );
}
