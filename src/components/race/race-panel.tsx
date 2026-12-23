'use client';

import { useMemo, useState } from 'react';
import menu from '@/components/menu/menu.module.css';
import { COLOURS } from '@/game/net/colours';
import { distance, type Point } from '@/game/race/course';
import type { Game } from '@/game/start-game';
import { useSession } from '@/hooks/use-session';
import styles from './race.module.css';
import { WorldMap, type Mark } from './world-map';

/** Finishes to pick without the map: metres up the road. */
const QUICK = [800, 2000, 4000];

/** Picks start and finish, then starts the race for everyone here. */
export function RacePanel({ game, onBack }: { game: Game; onBack(): void }) {
  const { session, world } = game;
  const view = useSession(session);
  const [me] = useState(() => game.where());
  const here: Point = [me.x, me.z];
  const [from, setFrom] = useState<Point>(here);
  const [to, setTo] = useState<Point | null>(null);
  const [setting, setSetting] = useState<'start' | 'finish'>('finish');
  const [problem, setProblem] = useState<string | null>(null);

  const marks = useMemo(() => {
    const list: Mark[] = [{ at: [me.x, me.z], colour: COLOURS[view.colour]!.text, text: 'You', heading: me.heading }];
    for (const p of view.players) {
      const at = session.where(p.code);
      if (at) list.push({ at, colour: COLOURS[p.colour]!.text, text: p.name });
    }
    list.push({ at: from, colour: '#ff9a3c', text: 'Start' });
    if (to) list.push({ at: to, colour: '#6ff0dc', text: 'Finish' });
    return list;
  }, [me, view.players, view.colour, session, from, to]);

  const pick = (p: Point) => {
    setProblem(null);
    if (setting === 'finish') setTo(p);
    else {
      setFrom(p);
      setSetting('finish');
    }
  };
  const n = view.players.length;
  const km = to ? distance(from, to) / 1000 : 0;

  return (
    <section className={`${menu.panel} ${menu.wide}`} aria-labelledby="race-title">
      <h2 id="race-title">Race</h2>
      <p>
        {n > 0 ? `Everyone here races: you and ${n} ${n === 1 ? 'friend' : 'friends'}.` : 'You are on your own, so this is a race against the clock.'}{' '}
        Random checkpoints appear on the way. Drive through each one near the ground; flying over doesn’t count.
      </p>
      <div className={styles.picker}>
        <WorldMap world={world} centre={here} marks={marks} onPick={pick} />
        <div className={styles.side}>
          <span>Click the map to set the</span>
          <div className={styles.switch} role="group" aria-label="Which point to set">
            <button type="button" className={menu.key} aria-pressed={setting === 'start'} onClick={() => setSetting('start')}>Start</button>
            <button type="button" className={menu.key} aria-pressed={setting === 'finish'} onClick={() => setSetting('finish')}>Finish</button>
          </div>
          <button type="button" className={menu.key} onClick={() => setFrom(here)}>Start where I am</button>
          <span>Or finish up the road</span>
          <div className={styles.switch}>
            {QUICK.map(m => (
              <button key={m} type="button" className={menu.key} onClick={() => setTo([world.roadX(from[1] + m), from[1] + m])}>{m / 1000} km</button>
            ))}
          </div>
          <strong>{to ? `${km.toFixed(1)} km in a straight line` : 'No finish yet'}</strong>
        </div>
      </div>
      {problem && <p role="alert">{problem}</p>}
      <div className={menu.row}>
        <button type="button" className={menu.main} disabled={!to} onClick={() => to && setProblem(session.startRace(from, to))}>Start the race</button>
        <button type="button" onClick={onBack}>Back</button>
      </div>
    </section>
  );
}
