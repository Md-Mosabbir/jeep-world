'use client';

import { useSyncExternalStore } from 'react';
import type { Session, SessionView } from '@/game/session';

/** The session's view, kept current. */
export function useSession(session: Session): SessionView {
  return useSyncExternalStore(session.subscribe, () => session.view, () => session.view);
}
