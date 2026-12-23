'use client';

import { useEffect, useState, type FormEvent } from 'react';
import menu from '@/components/menu/menu.module.css';
import { COLOURS } from '@/game/net/colours';
import { NAME_MAX } from '@/game/net/identity';
import type { Session, SessionView } from '@/game/session';
import { useSession } from '@/hooks/use-session';
import styles from './friends.module.css';

const LOOK_EVERY_MS = 15000;

interface Props {
  session: Session;
  /** A friend code from an invite link, joined as soon as this player has a name. */
  invite: string | null;
  onJoined(): void;
  onRace(): void;
  onBack(): void;
}

const STATUS: Record<SessionView['online'], string> = {
  off: 'Not online',
  connecting: 'Going online',
  online: 'Online. Friends can join you now.',
  offline: 'Not online',
};

export function FriendsPanel({ session, invite, onJoined, onRace, onBack }: Props) {
  const view = useSession(session);
  const [code, setCode] = useState(invite ?? '');
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const { profile, players, host } = view;

  const join = async (to: string) => {
    setBusy(to);
    setProblem(null);
    try {
      await session.join(to);
      onJoined();
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const copyInvite = async () => {
    const link = `${location.origin}${location.pathname}?join=${profile!.code}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt('Copy this link and send it to a friend', link);
    }
  };

  if (!profile) return <NameForm title="Play with friends" invited={!!invite} onSave={n => session.setName(n)} onBack={onBack} />;

  return (
    <section className={menu.panel} aria-labelledby="friends-title">
      <h2 id="friends-title">Friends</h2>
      <p role="status">
        {view.problem ?? STATUS[view.online]}
        {view.problem && (
          <button type="button" className={styles.small} onClick={() => void session.connect()}>Try again</button>
        )}
      </p>
      <div className={styles.me}>
        <div>
          <span className={styles.name} style={{ color: COLOURS[view.colour]!.text }}>{profile.name}</span>
          <span className={styles.code}>{profile.code}</span>
        </div>
        <button type="button" className={menu.main} onClick={copyInvite}>{copied ? 'Copied' : 'Copy invite link'}</button>
      </div>

      {players.length > 0 && (
        <>
          <h3>{host ? `In ${host.name}’s world` : 'In your world'}</h3>
          <ul className={styles.list}>
            {players.map(p => (
              <li key={p.code}>
                <span className={styles.name} style={{ color: COLOURS[p.colour]!.text }}>{p.name}</span>
                <div className={menu.binds}>
                  {!view.friends.some(f => f.code === p.code) && (
                    <button type="button" className={styles.small} onClick={() => session.addFriend({ code: p.code, name: p.name })}>Add friend</button>
                  )}
                  <button
                    type="button"
                    className={styles.small}
                    onClick={() => {
                      session.goTo(p.code);
                      onJoined();
                    }}
                  >
                    Go to them
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <div className={menu.row}>
            <button type="button" className={menu.main} onClick={onRace}>Set up a race</button>
            <button type="button" onClick={() => session.leave()}>{host ? 'Leave this world' : 'Send everyone home'}</button>
          </div>
        </>
      )}

      <h3>Add a friend</h3>
      <form
        className={menu.row}
        onSubmit={e => {
          e.preventDefault();
          void join(code);
        }}
      >
        <input
          aria-label="Friend code"
          placeholder="Friend code"
          value={code}
          onChange={e => setCode(e.target.value.toUpperCase())}
          autoComplete="off"
          spellCheck={false}
          maxLength={12}
          size={12}
        />
        <button type="submit" disabled={!code.trim() || busy !== null || view.online !== 'online'}>
          {busy ? 'Joining' : 'Join'}
        </button>
      </form>
      {problem && <p className={styles.problem} role="alert">{problem}</p>}

      <FriendList session={session} view={view} busy={busy} onJoin={join} />
      <div className={menu.row}>
        <button type="button" onClick={onBack}>Back</button>
      </div>
    </section>
  );
}

/** Saved friends, with who is online. */
function FriendList({ session, view, busy, onJoin }: { session: Session; view: SessionView; busy: string | null; onJoin(code: string): void }) {
  const [counts, setCounts] = useState<Record<string, number | null>>({});
  const away = view.friends.filter(f => !view.players.some(p => p.code === f.code));
  const codes = away.map(f => f.code).join();
  const { online } = view;

  useEffect(() => {
    if (online !== 'online' || !codes) return;
    let gone = false;
    const look = () => {
      for (const code of codes.split(','))
        void session.ask(code).then(r => !gone && setCounts(c => ({ ...c, [code]: r?.count ?? null })));
    };
    look();
    const timer = setInterval(look, LOOK_EVERY_MS);
    return () => {
      gone = true;
      clearInterval(timer);
    };
  }, [session, online, codes]);

  if (away.length === 0) return null;
  return (
    <ul className={styles.list}>
      {away.map(f => {
        const n = counts[f.code];
        return (
          <li key={f.code}>
            <span>
              <span className={styles.name}>{f.name}</span>
              <span className={styles.state}>{n === undefined ? 'Looking' : n === null ? 'Offline' : n > 1 ? `Online with ${n - 1} more` : 'Online'}</span>
            </span>
            <div className={menu.binds}>
              <button type="button" className={styles.small} disabled={!n || busy !== null} onClick={() => onJoin(f.code)}>
                {busy === f.code ? 'Joining' : 'Join'}
              </button>
              <button type="button" className={styles.small} aria-label={`Remove ${f.name}`} onClick={() => session.removeFriend(f.code)}>
                Remove
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function NameForm({ title, invited, onSave, onBack }: { title: string; invited: boolean; onSave(name: string): boolean; onBack(): void }) {
  const [name, setName] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSave(name);
  };
  return (
    <section className={menu.panel} aria-labelledby="friends-title">
      <h2 id="friends-title">{title}</h2>
      <p>{invited ? 'A friend invited you. Pick a name to show over your jeep, then join them.' : 'Pick a name to show over your jeep. You then get a friend code to share.'}</p>
      <form className={menu.row} onSubmit={submit}>
        <input aria-label="Your name" placeholder="Your name" value={name} onChange={e => setName(e.target.value)} maxLength={NAME_MAX} autoComplete="nickname" autoFocus />
        <button type="submit" className={menu.main} disabled={!name.trim()}>Continue</button>
        <button type="button" onClick={onBack}>Back</button>
      </form>
    </section>
  );
}
