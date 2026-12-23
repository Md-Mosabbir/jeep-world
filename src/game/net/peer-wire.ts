/**
 * WebRTC through PeerJS. Its public server only introduces two browsers by
 * their friend codes; the game's messages then go straight between them.
 * NEXT_PUBLIC_PEER_SERVER=host:port uses another server (`npm run peer` locally).
 */
import type { DataConnection, Peer } from 'peerjs';
import type { Link, Wire } from './wire';

const PREFIX = 'jeep-world-';
const CALL_TIMEOUT_MS = 12000;
const RETRY_MS = [1000, 2000, 5000, 10000];

function linkOf(c: DataConnection): Link {
  let closed = false;
  const ends: (() => void)[] = [];
  const end = () => {
    if (closed) return;
    closed = true;
    ends.forEach(fn => fn());
  };
  c.on('close', end);
  c.on('error', end);
  c.on('iceStateChanged', s => {
    if (s === 'failed' || s === 'closed') end();
  });
  return {
    code: c.peer.slice(PREFIX.length),
    send(m) {
      if (!closed && c.open) void c.send(m);
    },
    close() {
      // Lets a last message leave before the line goes.
      setTimeout(() => c.close(), 200);
      end();
    },
    onMessage: fn => void c.on('data', d => !closed && fn(d)),
    onClose: fn => void ends.push(fn),
  };
}

/** Goes online under `code`. Rejects when that isn't possible, with words for the player. */
export async function openPeerWire(code: string, onState: (online: boolean) => void): Promise<Wire> {
  const { Peer: PeerClass } = await import('peerjs');
  const [host, port] = (process.env.NEXT_PUBLIC_PEER_SERVER ?? '').split(':');
  const id = PREFIX + code;
  const waiting = new Map<string, (e: Error) => void>();
  const start = () =>
    new Promise<Peer>((resolve, reject) => {
      const p = host ? new PeerClass(id, { host, port: Number(port), path: '/', debug: 0 }) : new PeerClass(id, { debug: 0 });
      p.once('open', () => resolve(p));
      p.once('error', e => {
        p.destroy();
        reject(e);
      });
    });

  let peer: Peer | null = null;
  // After a reload the server can hold the old page's code for a few seconds.
  for (let n = 0; !peer; n++) {
    try {
      peer = await start();
    } catch (e) {
      const taken = (e as { type?: string }).type === 'unavailable-id';
      if (n >= 2) throw new Error(taken ? 'Jeep World is already open in another tab.' : 'Can’t reach the friends service.');
      await new Promise(r => setTimeout(r, RETRY_MS[n + 1]));
    }
  }
  const p = peer;
  let closed = false;
  let tries = 0;
  p.on('error', e => {
    // "Could not connect to peer jeep-world-XXXXXXX"
    if ((e as { type?: string }).type !== 'peer-unavailable') return;
    for (const [c, fail] of waiting) if (e.message.includes(PREFIX + c)) fail(new Error('offline'));
  });
  p.on('open', () => {
    tries = 0;
    onState(true);
  });
  // Losing the server doesn't end games already running; it only stops new friends joining.
  p.on('disconnected', () => {
    if (closed) return;
    onState(false);
    setTimeout(() => !closed && !p.destroyed && p.reconnect(), RETRY_MS[Math.min(tries++, RETRY_MS.length - 1)]);
  });
  onState(true);

  return {
    call: to =>
      new Promise((resolve, reject) => {
        const c = p.connect(PREFIX + to, { reliable: true, serialization: 'json' });
        if (!c) return reject(new Error('offline'));
        const done = () => {
          clearTimeout(timer);
          waiting.delete(to);
        };
        const fail = (e: Error) => {
          done();
          c.close();
          reject(e);
        };
        const timer = setTimeout(() => fail(new Error('timeout')), CALL_TIMEOUT_MS);
        waiting.set(to, fail);
        c.once('open', () => {
          done();
          resolve(linkOf(c));
        });
        c.once('error', fail);
      }),
    onCall: fn => void p.on('connection', c => c.once('open', () => fn(linkOf(c)))),
    close() {
      closed = true;
      p.destroy();
    },
  };
}
