'use client';

import { useEffect, useRef, useState } from 'react';
import type { BenchResult } from '@/game/benchmark';
import type { Game } from '@/game/start-game';
import styles from './stats-view.module.css';

/** Runs the benchmark for as long as it is on the page. `onDone` gets null when it was stopped. */
export function BenchView({ game, onDone }: { game: Game; onDone(r: BenchResult | null): void }) {
  const [at, setAt] = useState<{ place: string; left: number } | null>(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    const stop = new AbortController();
    let gone = false;
    void game
      .benchmark(stop.signal, (place, left) => setAt(a => (a?.place === place && a.left === left ? a : { place, left })))
      .then(r => {
        if (!gone) done.current(r);
      });
    return () => {
      gone = true;
      stop.abort();
    };
  }, [game]);
  return (
    <div className={styles.bench}>
      <p role="status">{at ? `Benchmark: ${at.place}` : 'Benchmark'}</p>
      <p>{at ? `${at.left} s left` : ''}</p>
      <button type="button" onClick={() => onDone(null)}>Stop</button>
    </div>
  );
}
