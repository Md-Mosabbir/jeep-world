'use client';

import { useRef } from 'react';
import { COLOURS } from '@/game/net/colours';
import type { Session } from '@/game/session';
import { useFrame } from '@/hooks/use-frame';
import { useSession } from '@/hooks/use-session';
import { raceTime } from '@/game/race/race-time';
import styles from './race.module.css';

const set = (el: HTMLElement | null, text: string) => {
  if (el && el.textContent !== text) el.textContent = text;
};

/** The countdown, the way to the next gate, and the results. The arrow is written straight to the page each frame. */
export function RaceHud({ session }: { session: Session }) {
  const view = useSession(session);
  const count = useRef<HTMLDivElement>(null);
  const arrow = useRef<SVGSVGElement>(null);
  const where = useRef<HTMLSpanElement>(null);
  const time = useRef<HTMLSpanElement>(null);

  useFrame(() => {
    const r = session.readRace();
    if (!r) return;
    // "GO" stays for the first second.
    set(count.current, r.countdown > 0 ? String(Math.min(3, Math.ceil(r.countdown))) : r.ms < 900 ? 'GO' : '');
    if (arrow.current) arrow.current.style.transform = `rotate(${r.bearing}rad)`;
    set(where.current, `${r.next === r.of ? 'Finish' : `Checkpoint ${r.next} of ${r.of - 1}`}, ${r.tooHigh ? 'too high' : `${Math.round(r.metres)} m`}`);
    set(time.current, r.runners > 1 ? `${raceTime(r.ms)}, place ${r.place} of ${r.runners}` : raceTime(r.ms));
  });

  if (!view.race) return null;
  if (view.finished) {
    const place = view.results.findIndex(r => r.me);
    return (
      <section className={styles.results} aria-label="Results">
        <h2>{view.results.length === 1 ? 'Finished' : place === 0 ? 'You won' : `You came ${place + 1}${['', 'nd', 'rd'][place] ?? 'th'}`}</h2>
        <ol>
          {view.results.map(r => (
            <li key={r.code} data-me={r.me}>
              <span style={{ color: COLOURS[r.colour]!.text }}>{r.name}</span>
              <span>{r.ms === null ? 'Still driving' : raceTime(r.ms)}</span>
            </li>
          ))}
        </ol>
        <div>
          <button type="button" onClick={() => session.rematch()}>Race again</button>
          <button type="button" onClick={() => session.endRace()}>Done</button>
        </div>
      </section>
    );
  }
  return (
    <>
      <div className={styles.count} ref={count} role="status" />
      <div className={styles.way}>
        <svg ref={arrow} viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 20 21 12 16.5 4 21Z" /></svg>
        <div>
          <span ref={where} />
          <span ref={time} />
        </div>
      </div>
    </>
  );
}
