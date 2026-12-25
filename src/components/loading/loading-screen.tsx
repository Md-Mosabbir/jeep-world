'use client';

import { useEffect, useState } from 'react';
import type { Progress, Stage } from '@/game/loading';
import styles from './loading-screen.module.css';
import jeep from './pictures/jeep.webp';
import wheel from './pictures/wheel.webp';
import storm from './pictures/storm-1440.webp';
import stormSmall from './pictures/storm-800.webp';
import jade from './pictures/jade-1440.webp';
import jadeSmall from './pictures/jade-800.webp';
import castle from './pictures/castle-1440.webp';
import castleSmall from './pictures/castle-800.webp';
import race from './pictures/race-1440.webp';
import raceSmall from './pictures/race-800.webp';
import night from './pictures/night-1440.webp';
import nightSmall from './pictures/night-800.webp';

/** Shots from the game. The first is on the page from the start; each other one is fetched while the one before it shows. */
const PICTURES = [
  { big: storm, small: stormSmall, says: 'Tornadoes throw you across the map. Drive in.' },
  { big: jade, small: jadeSmall, says: 'Drive far enough and the land changes.' },
  { big: castle, small: castleSmall, says: 'The castles are full of traps.' },
  { big: race, small: raceSmall, says: 'Send friends a link and race them.' },
  { big: night, small: nightSmall, says: 'Roll in the air to fill your boost faster.' },
];
const EACH_MS = 4600;

const DOING: Record<Stage, string> = {
  engine: 'Fetching the jeep',
  parts: 'Unpacking the world',
  land: 'Laying the ground',
  paint: 'Mixing the paint',
};
/** Still downloading after this long: say so. */
const SLOW_MS = 12000;

/**
 * What one sees until the jeep can drive. The page arrives with it, so it is
 * there before any script is. Everything on it moves by transform and opacity
 * only, which goes on while the game's own work keeps the page busy.
 */
export function LoadingScreen({ progress, leaving, quiet }: { progress: Progress | null; leaving: boolean; quiet: boolean }) {
  const [at, setAt] = useState(0);
  const [slow, setSlow] = useState(false);
  const [hops, setHops] = useState(0);
  const stage = progress?.stage ?? 'engine';
  const done = progress?.done ?? 0;

  useEffect(() => {
    if (leaving) return;
    const t = setInterval(() => setAt(n => n + 1), EACH_MS);
    return () => clearInterval(t);
  }, [leaving]);
  useEffect(() => {
    if (stage !== 'engine') return setSlow(false);
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(t);
  }, [stage]);
  useEffect(() => {
    if (leaving) return;
    const onKey = (e: KeyboardEvent) => {
      // Space on a button presses the button.
      if (e.code !== 'Space' || e.repeat || (e.target as Element | null)?.closest?.('button, input')) return;
      e.preventDefault();
      setHops(n => n + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [leaving]);

  const now = at % PICTURES.length;
  return (
    <div className={[styles.screen, leaving && styles.leaving, quiet && styles.quiet].filter(Boolean).join(' ')}>
      {PICTURES.map(({ big, small }, i) =>
        i <= at + 1 ? (
          <img
            key={big.src}
            className={i === now ? `${styles.picture} ${styles.shown}` : styles.picture}
            src={small.src}
            srcSet={`${small.src} 800w, ${big.src} 1440w`}
            // A phone held upright shows the middle of a picture much wider than itself.
            sizes="(orientation: portrait) 240vh, 100vw"
            fetchPriority={i ? 'low' : 'high'}
            decoding="async"
            alt=""
          />
        ) : null,
      )}
      <div className={styles.shade} />
      <div className={styles.road}>
        <p className={styles.says} key={now}>{PICTURES[now]!.says}</p>
        <div className={styles.track} role="progressbar" aria-label="Loading" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(done * 100)}>
          <div className={styles.fill} style={{ transform: `scaleX(${done})` }} />
          <div className={styles.along} style={{ transform: `translateX(${done * 100}%)` }}>
            <button type="button" className={styles.jeep} onClick={() => setHops(n => n + 1)} aria-label="Make the jeep hop">
              <span key={hops} className={hops ? (hops % 3 ? styles.hop : styles.flip) : undefined}>
                <img src={jeep.src} width={jeep.width} height={jeep.height} alt="" />
                <img src={wheel.src} className={`${styles.wheel} ${styles.rear}`} alt="" />
                <img src={wheel.src} className={`${styles.wheel} ${styles.front}`} alt="" />
              </span>
            </button>
          </div>
        </div>
        <p className={styles.doing} role="status">{slow ? 'Slow connection. It keeps downloading.' : DOING[stage]}</p>
      </div>
    </div>
  );
}
