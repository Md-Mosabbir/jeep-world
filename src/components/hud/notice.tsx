'use client';

import { useEffect, useState } from 'react';
import type { Session } from '@/game/session';
import { useSession } from '@/hooks/use-session';
import styles from '@/components/race/race.module.css';

const SHOW_MS = 4000;

/** Short news: who joined, who left. */
export function Notice({ session }: { session: Session }) {
  const { notice } = useSession(session);
  const [seen, setSeen] = useState(0);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setSeen(notice.id), SHOW_MS);
    return () => clearTimeout(timer);
  }, [notice]);
  return <p className={styles.notice} role="status" hidden={!notice || seen === notice.id}>{notice?.text}</p>;
}
