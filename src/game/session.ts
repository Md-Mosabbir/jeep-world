/**
 * Playing with friends: keeps the room, the other jeeps and the race in step
 * with the scene, and gives the menus one plain object to draw (`view`).
 */
import type { DriveInput } from './vehicle';
import { COLOURS, freeColour } from './net/colours';
import { cleanCode, cleanName, loadFriends, loadProfile, newCode, saveFriends, saveProfile, withFriend, type Friend, type Player, type Profile } from './net/identity';
import { openPeerWire } from './net/peer-wire';
import type { Pose } from './net/protocol';
import { Room } from './net/room';
import { GATE, MIN_LENGTH, RACE_AIR_BURN, clearSpot, distance, gridSpot, headingTo, inGate, newRaceId, planCourse, rank, type Point, type Race, type Standing } from './race/course';
import type { Demo } from './scene';

const POSE_MS = 66;
const COUNTDOWN_MS = 4000;
/** A solo race needs a runner too, also before the player has a code. */
const SOLO = 'ME';
const PARKED: DriveInput = { throttle: 0, steer: 0, brake: true };

export interface Result extends Standing {
  name: string;
  me: boolean;
  colour: number;
}

export interface SessionView {
  profile: Profile | null;
  friends: readonly Friend[];
  online: 'off' | 'connecting' | 'online' | 'offline';
  /** Why it isn't online, in words for the player. */
  problem: string | null;
  /** Everyone else in this world. */
  players: readonly Player[];
  /** This player's jeep, in COLOURS. */
  colour: number;
  /** The friend whose world this is, or null in one's own. */
  host: Friend | null;
  notice: { text: string; id: number } | null;
  race: Race | null;
  results: readonly Result[];
  /** This player reached the finish. */
  finished: boolean;
}

/** Read every frame by the race display. */
export interface RaceReadout {
  /** Seconds to "go", or 0 once driving. */
  countdown: number;
  ms: number;
  /** Which point is next, of how many (the finish is the last). */
  next: number;
  of: number;
  metres: number;
  /** Over the gate but too far up for it to count. */
  tooHigh: boolean;
  /** Which way it is, clockwise from straight ahead (radians). */
  bearing: number;
  place: number;
  runners: number;
}

export class Session {
  view: SessionView;
  private room: Room | null = null;
  private readonly listeners = new Set<() => void>();
  /** The race being driven: which point is next, and when "go" was. */
  private run: { race: Race; next: number; goAt: number; ms: number | null } | null = null;
  private solo: Race | null = null;
  private following: string | null = null;
  private input: DriveInput = PARKED;
  private playing = false;
  private notices = 0;
  private stopped = false;
  private readonly timers: ReturnType<typeof setInterval>[];

  constructor(private readonly demo: Demo) {
    this.view = {
      profile: loadProfile(), friends: loadFriends(), online: 'off', problem: null,
      players: [], colour: freeColour(), host: null, notice: null, race: null, results: [], finished: false,
    };
    demo.setPaint(COLOURS[this.view.colour]!.paint);
    demo.toys.say = demo.tornado.say = text => this.notify(text);
    demo.toys.tell = (id, state) => {
      if (this.room?.players.length) this.room.sendBall(id, state);
    };
    this.timers = [setInterval(() => this.sendPose(), POSE_MS), setInterval(() => this.room?.tidy(), 1000)];
    window.addEventListener('pagehide', this.bye);
    window.addEventListener('pageshow', this.back);
    if (this.view.profile) void this.connect();
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private set(change: Partial<SessionView>): void {
    this.view = { ...this.view, ...change };
    this.listeners.forEach(fn => fn());
  }

  /** Shows a line for a few seconds. */
  notify(text: string): void {
    this.set({ notice: { text, id: ++this.notices } });
  }

  // ---- who I am, and my friends

  setName(text: string): boolean {
    const name = cleanName(text);
    if (!name) return false;
    const profile = { name, code: this.view.profile?.code ?? newCode() };
    saveProfile(profile);
    this.set({ profile });
    void this.connect();
    return true;
  }

  addFriend(f: Friend): void {
    if (f.code === this.view.profile?.code) return;
    const friends = withFriend(this.view.friends, f);
    saveFriends(friends);
    this.set({ friends });
  }

  removeFriend(code: string): void {
    const friends = this.view.friends.filter(f => f.code !== code);
    saveFriends(friends);
    this.set({ friends });
  }

  async connect(): Promise<void> {
    const { profile } = this.view;
    if (!profile || this.stopped) return;
    this.room?.close();
    this.room = null;
    this.set({ online: 'connecting', problem: null, players: [], host: null });
    try {
      const wire = await openPeerWire(profile.code, up => this.set({ online: up ? 'online' : 'offline' }));
      if (this.stopped) return wire.close();
      this.room = new Room(profile, wire, {
        changed: () => this.refresh(),
        pose: (code, p) => this.gotPose(code, p),
        ball: (id, state) => this.demo.toys.hear(id, state),
        gone: code => this.demo.others.remove(code),
        race: r => this.startRun(r),
        notice: text => this.notify(text),
      });
      this.room.colour = this.view.colour;
    } catch (e) {
      this.set({ online: 'offline', problem: (e as Error).message });
    }
  }

  ask(code: string): Promise<{ name: string; count: number } | null> {
    return this.room?.ask(code) ?? Promise.resolve(null);
  }

  /** Goes to a friend's world, next to them. Rejects with words for the player. */
  async join(text: string): Promise<void> {
    const code = cleanCode(text);
    if (!code) throw new Error('That isn’t a friend code. They have 7 letters and numbers.');
    if (!this.room) throw new Error(this.view.problem ?? 'Not online yet. Try again in a moment.');
    await this.room.join(code);
    const friend = this.room.players.find(p => p.code === code);
    this.addFriend((friend && { code, name: friend.name }) ?? this.view.friends.find(f => f.code === code) ?? { code, name: code });
    this.goTo(code);
  }

  /** Where a friend's jeep is. */
  where(code: string): Point | null {
    const p = this.demo.others.place(code);
    return p && [p.x, p.z];
  }

  leave(): void {
    this.room?.leave();
  }

  /** Puts the jeep beside a friend, now or when their first pose arrives. */
  goTo(code: string): void {
    if (this.run && !this.view.finished) return;
    const p = this.demo.others.place(code);
    if (!p) {
      this.following = code;
      return;
    }
    this.following = null;
    const { world, vehicle } = this.demo;
    const [x, z] = clearSpot(world, [p.x + 5, p.z - 5]);
    this.demo.teleport(x, z, headingTo([x, z], [p.x, p.z]));
    vehicle.boost.level = 1;
  }

  private gotPose(code: string, p: Pose): void {
    this.demo.others.pose(code, p);
    if (this.following === code) this.goTo(code);
  }

  private sendPose(): void {
    if (!this.room || this.room.players.length === 0) return;
    const v = this.demo.vehicle;
    const r = (n: number) => Math.round(n * 1000) / 1000;
    this.room.sendPose([Math.round(performance.now()), v.x, v.y, v.z, ...v.quaternion, v.steerAngle, v.speed, this.demo.signs, ...v.suspension].map(r));
  }

  private refresh(): void {
    const { room } = this;
    if (!room) return;
    const { players } = room;
    this.demo.others.setPlayers(players);
    // A friend who changed their name.
    for (const p of players) {
      const f = this.view.friends.find(o => o.code === p.code);
      if (f && f.name !== p.name) this.addFriend({ code: p.code, name: p.name });
    }
    if (room.colour !== this.view.colour) this.demo.setPaint(COLOURS[room.colour]!.paint);
    this.set({ players, colour: room.colour, host: players.find(p => p.code === room.hostCode) ?? null, results: this.results() });
    this.applyDriver();
  }

  // ---- racing

  /** Plans a course and starts it for everyone here. Returns what is wrong, or null. */
  startRace(from: Point, to: Point): string | null {
    const { world } = this.demo;
    if (distance(clearSpot(world, from), clearSpot(world, to)) < MIN_LENGTH) return 'Start and finish are too close together.';
    const points = planCourse(world, from, to);
    this.launch(points);
    return null;
  }

  rematch(): void {
    const points = this.view.race?.points;
    if (points) this.launch(points);
  }

  private launch(points: Point[]): void {
    if (this.room?.players.length) return this.room.startRace(points);
    this.solo = { id: newRaceId(), points, runners: [this.view.profile?.code ?? SOLO] };
    this.startRun(this.solo);
  }

  endRace(): void {
    if (this.room?.race) this.room.endRace();
    else this.startRun(null);
  }

  private startRun(race: Race | null): void {
    const { vehicle, world, gates } = this.demo;
    if (race !== this.solo) this.solo = null;
    const slot = race ? race.runners.indexOf(this.view.profile?.code ?? SOLO) : -1;
    if (!race || slot < 0) {
      this.run = null;
      vehicle.boost.burn = 1;
      this.demo.slowMotion.allowed = true;
      this.demo.tornado.race = false;
      this.demo.tornado.grips = true;
      gates.hide();
      this.set({ race: null, results: [], finished: false });
      return this.applyDriver();
    }
    const { at, heading } = gridSpot(world, race.points, slot, race.runners.length);
    this.demo.slowMotion.allowed = false;
    // Every racer meets the same tornadoes, many more than elsewhere, but not before "go".
    this.demo.tornado.race = true;
    this.demo.tornado.grips = false;
    this.demo.teleport(...at, heading);
    vehicle.boost.level = 1;
    vehicle.boost.burn = RACE_AIR_BURN;
    this.run = { race, next: 1, goAt: performance.now() + COUNTDOWN_MS, ms: null };
    gates.show(race.points, 1);
    this.set({ race, finished: false, results: this.results() });
    this.applyDriver();
  }

  /** Call after every frame: "go", and driving through gates. */
  frame(): void {
    const { run } = this;
    if (!run) return;
    const now = performance.now();
    if (now < run.goAt || run.ms !== null) return;
    this.demo.tornado.grips = true;
    this.applyDriver();
    const { vehicle, world, gates } = this.demo;
    if (!inGate(world, run.race.points[run.next]!, vehicle.x, vehicle.y, vehicle.z)) return;
    const ms = now - run.goAt;
    const passed = run.next++;
    if (run.next === run.race.points.length) {
      run.ms = ms;
      vehicle.boost.burn = 1;
    }
    gates.show(run.race.points, run.next);
    if (this.solo) this.set({ results: this.results(), finished: run.ms !== null });
    else {
      this.room?.pass(passed, ms);
      this.set({ results: this.results(), finished: run.ms !== null });
    }
  }

  /** "Back to the road", or in a race, back to the last gate. True when it did. */
  backToGate(): boolean {
    const { run } = this;
    if (!run || run.ms !== null) return false;
    if (performance.now() < run.goAt) return true;
    const last = run.race.points[run.next - 1]!;
    this.demo.teleport(...last, headingTo(last, run.race.points[run.next]!));
    return true;
  }

  private results(): Result[] {
    const { run, demo } = this;
    if (!run) return [];
    const mine = this.view.profile?.code ?? SOLO;
    const { points, runners } = run.race;
    const end = points.length;
    const list = runners.flatMap((code): Result[] => {
      const me = code === mine;
      const friend = this.room?.players.find(p => p.code === code);
      const got = me ? { passed: run.next, ms: run.ms ?? 0 } : (this.room?.progress.get(code) ?? { passed: 1, ms: 0 });
      // Someone who left only stays in the list if they had finished.
      if (!me && !friend && got.passed < end) return [];
      const at = me ? demo.vehicle : demo.others.place(code);
      const next = points[Math.min(got.passed, end - 1)]!;
      const name = me ? (this.view.profile?.name ?? 'You') : (friend?.name ?? this.view.results.find(r => r.code === code)?.name ?? code);
      const colour = me ? this.view.colour : (friend?.colour ?? this.view.results.find(r => r.code === code)?.colour ?? 0);
      return [{ code, name, me, colour, passed: got.passed, ms: got.passed >= end ? got.ms : null, left: at ? distance([at.x, at.z], next) : Infinity }];
    });
    return rank(list) as Result[];
  }

  readRace(): RaceReadout | null {
    const { run } = this;
    if (!run) return null;
    const now = performance.now();
    const v = this.demo.vehicle;
    const { points } = run.race;
    const p = points[Math.min(run.next, points.length - 1)]!;
    const list = this.results();
    return {
      countdown: Math.max(0, (run.goAt - now) / 1000),
      ms: run.ms ?? Math.max(0, now - run.goAt),
      next: Math.min(run.next, points.length - 1),
      of: points.length - 1,
      metres: distance([v.x, v.z], p),
      tooHigh: run.ms === null && distance([v.x, v.z], p) < GATE.radius && !inGate(this.demo.world, p, v.x, v.y, v.z),
      // Headings grow towards +x, which is on the left when facing +z.
      bearing: v.travelHeading - headingTo([v.x, v.z], p),
      place: list.findIndex(r => r.me) + 1,
      runners: list.length,
    };
  }

  // ---- who drives

  setInput(i: DriveInput): void {
    this.input = i;
    this.applyDriver();
  }

  /** False while a menu is open. The autopilot then drives, unless friends or a race are waiting. */
  setPlaying(on: boolean): void {
    this.playing = on;
    if (!on) this.input = PARKED;
    this.applyDriver();
  }

  /** Back to whoever should drive now, after something else has. */
  resume(): void {
    this.applyDriver();
  }

  private applyDriver(): void {
    const held = !!this.run && performance.now() < this.run.goAt;
    const parked = held || !this.playing;
    this.demo.setAutopilot(!this.playing && !this.run && this.view.players.length === 0);
    // The horn works on the starting grid too.
    this.demo.setInput(parked ? { ...PARKED, horn: this.input.horn } : this.input);
  }

  private bye = () => this.room?.close();
  /** The browser can bring a closed page back as it was; its links are gone by then. */
  private back = (e: PageTransitionEvent) => {
    if (e.persisted) void this.connect();
  };

  stop(): void {
    this.stopped = true;
    this.timers.forEach(clearInterval);
    window.removeEventListener('pagehide', this.bye);
    window.removeEventListener('pageshow', this.back);
    this.room?.close();
    this.listeners.clear();
  }
}
