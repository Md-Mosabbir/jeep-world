'use client';

import { useEffect, useState } from 'react';
import type { Stats } from '@/game/stats';
import styles from './stats-view.module.css';

const REFRESH_MS = 250;
const ms = (n: number) => `${n.toFixed(1)} ms`;

/** The frame rate. A click, or the I key, opens the rest: frame times, what is drawn and what each job costs. */
export function StatsView({ read }: { read: () => Stats }) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setStats(read()), REFRESH_MS);
    return () => clearInterval(id);
  }, [read]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyI' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) setOpen(o => !o);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!stats) return null;
  return (
    <div className={styles.stats}>
      <button
        type="button"
        className={styles.fps}
        aria-expanded={open}
        title="Stats (I)"
        onClick={e => {
          setOpen(!open);
          // So Space goes on drifting instead of pressing this again.
          e.currentTarget.blur();
        }}
      >
        {stats.fps} fps
      </button>
      {open && (
        <div className={styles.panel}>
          <dl>
            <dt>Frame</dt>
            <dd>{ms(stats.meanMs)}</dd>
            <dt>Slowest 5%</dt>
            <dd>{ms(stats.slowMs)}</dd>
            <dt>Jobs</dt>
            <dd>{`${stats.workMs.toFixed(1)} of ${stats.budgetMs} ms`}</dd>
            <dt>Picture</dt>
            <dd>{`${stats.width} x ${stats.height}`}</dd>
            <dt>Graphics</dt>
            <dd>{stats.graphics}</dd>
            <dt>Draw calls</dt>
            <dd>{stats.draws.toLocaleString('en')}</dd>
            <dt>Triangles</dt>
            <dd>{stats.triangles.toLocaleString('en')}</dd>
          </dl>
          <table>
            <thead>
              <tr>
                <th scope="col">Job</th>
                <th scope="col">Cost</th>
                <th scope="col">Got its turn</th>
              </tr>
            </thead>
            <tbody>
              {stats.jobs.map(j => (
                <tr key={j.name} data-idle={j.ran === null}>
                  <th scope="row">{j.name}</th>
                  <td>{ms(j.ms)}</td>
                  <td>{j.ran === null ? 'No work' : `${Math.round(j.ran * 100)}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
