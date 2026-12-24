/**
 * A world shared with friends. One player hosts and the others are linked to
 * them; the host passes everything on. Everybody starts as the host of their
 * own world with nobody in it, and joining a friend leaves that world.
 */
import { newRaceId, type Point, type Race } from '../race/course';
import { freeColour } from './colours';
import type { Player, Profile } from './identity';
import { MAX_PLAYERS, VERSION, parse, type Msg, type Pose } from './protocol';
import type { Link, Wire } from './wire';

/** A link this quiet is gone. Poses come many times a second, or once in a hidden tab. */
export const SILENT_MS = 15000;
const MAX_MOVES = 3;

export interface Finish {
  /** Points passed so far, the start included. */
  passed: number;
  /** When the last one was passed (ms after "go"). */
  ms: number;
}

export interface RoomEvents {
  /** Players, the race or its results changed. */
  changed(): void;
  pose(code: string, p: Pose): void;
  /** Somebody kicked a football. */
  ball(id: string, state: readonly number[]): void;
  gone(code: string): void;
  /** A race starts now, or null when it was called off. */
  race(r: Race | null): void;
  notice(text: string): void;
}

export class Room {
  /** Everyone else here. */
  players: Player[] = [];
  /** This player's jeep. The host gives a new one to whoever comes in. */
  colour = freeColour();
  race: Race | null = null;
  progress = new Map<string, Finish>();
  private host: Link | null = null;
  private readonly guests = new Map<string, { link: Link; name: string; colour: number }>();
  private readonly heard = new Map<Link, number>();
  /** The friend being joined right now. */
  private joining: string | null = null;
  /** Ends that when the friend turns up here first. */
  private cameHere: (() => void) | null = null;

  constructor(
    readonly me: Profile,
    private readonly wire: Wire,
    private readonly events: RoomEvents,
    private readonly now: () => number = () => performance.now(),
  ) {
    wire.onCall(link => this.receive(link));
  }

  /** The friend whose world this is, or null in one's own. */
  get hostCode(): string | null {
    return this.host?.code ?? null;
  }

  // ---- finding friends

  /** Whether a friend is online, and how many are in the world they're in. */
  async ask(code: string): Promise<{ name: string; count: number } | null> {
    let link: Link;
    try {
      link = await this.wire.call(code);
    } catch {
      return null;
    }
    return new Promise(resolve => {
      const done = (r: { name: string; count: number } | null) => {
        clearTimeout(timer);
        resolve(r);
        link.close();
      };
      const timer = setTimeout(() => done(null), 5000);
      link.onClose(() => done(null));
      link.onMessage(d => {
        const m = parse(d);
        if (m?.k === 'here') done({ name: m.name, count: m.count });
      });
      link.send({ k: 'ask' });
    });
  }

  /** Goes to a friend's world. Rejects with words for the player. */
  async join(code: string): Promise<void> {
    if (code === this.me.code) throw new Error('That is your own code.');
    if (this.joining) throw new Error('Already joining a friend.');
    if (code === this.hostCode || this.guests.has(code)) return;
    this.joining = code;
    try {
      let to: string | null = code;
      for (let n = 0; to; n++) {
        if (n > MAX_MOVES) throw new Error('Couldn’t find their world. Try again.');
        to = await this.enter(to);
      }
    } finally {
      this.joining = null;
      this.cameHere = null;
    }
  }

  /** Asks to come in. Resolves with another code when the friend is in someone else's world. */
  private async enter(code: string): Promise<string | null> {
    if (code === this.me.code) return null;
    const link = await this.wire.call(code).catch(() => {
      throw new Error('They aren’t online right now.');
    });
    // They came to us while we were calling.
    if (this.guests.has(code)) {
      link.close();
      return null;
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      const fail = (why: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        link.close();
        reject(new Error(why));
      };
      const timer = setTimeout(() => fail('No answer. Try again.'), 8000);
      this.cameHere = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        link.close();
        resolve(null);
      };
      link.onClose(() => {
        fail('The connection was lost.');
        if (this.host === link) this.loseHost('You are back in your own world: the host left.');
      });
      link.onMessage(d => {
        const m = parse(d);
        if (!m) return;
        if (settled) return this.fromHost(link, m);
        if (m.k === 'welcome' || m.k === 'move') {
          settled = true;
          clearTimeout(timer);
          if (m.k === 'move') {
            link.close();
            return resolve(m.to);
          }
          this.leaveQuietly(code);
          this.host = link;
          this.heard.set(link, this.now());
          this.colour = m.players.find(p => p.code === this.me.code)?.colour ?? this.colour;
          this.players = m.players.filter(p => p.code !== this.me.code);
          this.events.changed();
          resolve(null);
        } else if (m.k === 'no') fail(m.why === 'full' ? 'That world is full.' : 'One of you has an older version. Reload the page.');
      });
      link.send({ k: 'hello', v: VERSION, name: this.me.name });
    });
  }

  /** Back to one's own world. */
  leave(): void {
    this.leaveQuietly(null);
    this.events.changed();
  }

  /** Ends every link. Guests are sent on to `to`, if anywhere. */
  private leaveQuietly(to: string | null): void {
    const host = this.host;
    this.host = null;
    host?.send({ k: 'bye' });
    host?.close();
    const guests = [...this.guests.values()];
    this.guests.clear();
    for (const g of guests) {
      if (to) g.link.send({ k: 'move', to });
      else g.link.send({ k: 'bye' });
      g.link.close();
    }
    for (const p of this.players) this.events.gone(p.code);
    this.players = [];
    this.setRace(null);
  }

  private loseHost(why: string): void {
    this.host = null;
    for (const p of this.players) this.events.gone(p.code);
    this.players = [];
    this.setRace(null);
    this.events.notice(why);
    this.events.changed();
  }

  // ---- as the host

  private receive(link: Link): void {
    this.heard.set(link, this.now());
    link.onClose(() => {
      this.heard.delete(link);
      if (this.guests.get(link.code)?.link === link) this.dropGuest(link.code);
    });
    link.onMessage(d => {
      const m = parse(d);
      if (!m) return;
      this.heard.set(link, this.now());
      if (m.k === 'ask') return link.send({ k: 'here', name: this.me.name, count: this.players.length + 1 });
      if (m.k === 'hello') return this.greet(link, m);
      if (this.guests.get(link.code)?.link === link) this.fromGuest(link.code, m);
    });
  }

  private greet(link: Link, m: Extract<Msg, { k: 'hello' }>): void {
    const { code } = link;
    if (m.v !== VERSION) return link.send({ k: 'no', why: 'version' });
    if (this.host) return link.send({ k: 'move', to: this.host.code });
    // Both joining each other at once: the one whose code sorts first hosts.
    if (this.joining === code && this.me.code > code) return;
    const again = this.guests.get(code);
    if (!again && this.players.length + 1 >= MAX_PLAYERS) return link.send({ k: 'no', why: 'full' });
    const name = m.name || code;
    const colour = freeColour([this.colour, ...this.players.filter(p => p.code !== code).map(p => p.colour)]);
    this.guests.set(code, { link, name, colour });
    again?.link.close();
    this.players = [...this.guests].map(([c, g]) => ({ code: c, name: g.name, colour: g.colour }));
    link.send({ k: 'welcome', players: [{ ...this.me, colour: this.colour }, ...this.players] });
    this.tell({ k: 'join', code, name, colour }, code);
    if (this.joining === code) this.cameHere?.();
    if (!again) this.events.notice(`${name} joined`);
    this.events.changed();
  }

  private dropGuest(code: string): void {
    const g = this.guests.get(code);
    if (!g) return;
    this.guests.delete(code);
    g.link.close();
    this.tell({ k: 'left', code });
    this.remove(code);
  }

  private fromGuest(code: string, m: Msg): void {
    switch (m.k) {
      case 'pose':
        this.events.pose(code, m.p);
        return this.tell({ k: 'pose', code, p: m.p }, code);
      case 'ball':
        this.events.ball(m.id, m.b);
        return this.tell(m, code);
      case 'pass':
        if (m.id !== this.race?.id) return;
        this.record(code, m.n, m.ms);
        return this.tell({ ...m, code });
      case 'want-race':
        return this.startRace(m.points);
      case 'end-race':
        return this.endRace();
      case 'bye':
        return this.dropGuest(code);
    }
  }

  /** To every guest, but not back to the one it came from. */
  private tell(m: Msg, except?: string): void {
    for (const [code, g] of this.guests) if (code !== except) g.link.send(m);
  }

  // ---- as a guest

  private fromHost(link: Link, m: Msg): void {
    if (this.host !== link) return;
    this.heard.set(link, this.now());
    switch (m.k) {
      case 'pose':
        return this.events.pose(m.code ?? link.code, m.p);
      case 'ball':
        return this.events.ball(m.id, m.b);
      case 'join':
        this.players = [...this.players.filter(p => p.code !== m.code), { code: m.code, name: m.name, colour: m.colour }];
        this.events.notice(`${m.name} joined`);
        return this.events.changed();
      case 'left':
        return this.remove(m.code);
      case 'race':
        return this.setRace(m.race);
      case 'pass':
        if (m.id === this.race?.id && m.code && m.code !== this.me.code) this.record(m.code, m.n, m.ms);
        return;
      case 'end-race':
        return this.setRace(null);
      case 'bye':
        link.close();
        return;
      case 'move':
        // The host went to a friend's world: go along.
        this.loseHost('Following the host to another world.');
        link.close();
        void this.join(m.to).catch((e: Error) => this.events.notice(e.message));
    }
  }

  // ---- both

  private remove(code: string): void {
    const p = this.players.find(o => o.code === code);
    if (!p) return;
    this.players = this.players.filter(o => o !== p);
    this.events.gone(code);
    this.events.notice(`${p.name} left`);
    this.events.changed();
  }

  sendPose(p: Pose): void {
    if (this.host) this.host.send({ k: 'pose', p });
    else this.tell({ k: 'pose', code: this.me.code, p });
  }

  sendBall(id: string, b: readonly number[]): void {
    if (this.host) this.host.send({ k: 'ball', id, b });
    else this.tell({ k: 'ball', id, b });
  }

  /** Starts a race for everyone here. `points` runs from the start through the checkpoints to the finish. */
  startRace(points: Point[]): void {
    if (this.host) return this.host.send({ k: 'want-race', points });
    const race: Race = { id: newRaceId(), points, runners: [this.me.code, ...this.players.map(p => p.code)] };
    this.tell({ k: 'race', race });
    this.setRace(race);
  }

  endRace(): void {
    if (this.host) return this.host.send({ k: 'end-race' });
    if (!this.race) return;
    this.tell({ k: 'end-race' });
    this.setRace(null);
  }

  /** This player drove through point `n`, `ms` after "go". */
  pass(n: number, ms: number): void {
    if (!this.race) return;
    this.record(this.me.code, n + 1, ms);
    const m: Msg = { k: 'pass', id: this.race.id, n: n + 1, ms };
    if (this.host) this.host.send(m);
    else this.tell({ ...m, code: this.me.code });
  }

  private record(code: string, passed: number, ms: number): void {
    if (!this.race?.runners.includes(code) || passed > this.race.points.length) return;
    if ((this.progress.get(code)?.passed ?? 1) >= passed) return;
    this.progress.set(code, { passed, ms });
    this.events.changed();
  }

  private setRace(r: Race | null): void {
    if (!r && !this.race) return;
    this.race = r;
    this.progress = new Map();
    this.events.race(r);
    this.events.changed();
  }

  /** Call about once a second: ends links that went quiet without saying so. */
  tidy(): void {
    const old = this.now() - SILENT_MS;
    for (const [link, at] of this.heard) if (at < old) {
      this.heard.delete(link);
      link.close();
    }
  }

  close(): void {
    this.leaveQuietly(null);
    this.wire.close();
  }
}
