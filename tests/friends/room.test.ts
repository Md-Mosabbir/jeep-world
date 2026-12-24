import { describe, expect, it } from 'vitest';
import { cleanCode, cleanName, newCode, withFriend } from '../../src/game/net/identity';
import { SIGN } from '../../src/game/vehicle/details';
import { Motion, DELAY_MS } from '../../src/game/net/motion';
import { parse } from '../../src/game/net/protocol';
import { Room, SILENT_MS } from '../../src/game/net/room';
import type { Race } from '../../src/game/race/course';
import { Exchange, settle } from './memory-wire';

const POSE = [1, 2, 3, 4, 0, 0, 0, 1, 0, 5, 0, 0.3, 0.3, 0.3, 0.3];
const [A, B, C] = ['AAAAAAA', 'BBBBBBB', 'CCCCCCC'];

function player(ex: Exchange, code: string, clock = { now: 0 }) {
  const log = { poses: [] as string[], balls: [] as string[], gone: [] as string[], races: [] as (Race | null)[], notices: [] as string[] };
  const room = new Room({ code, name: `P${code[0]}` }, ex.open(code), {
    changed() {},
    pose: c => log.poses.push(c),
    ball: id => void log.balls.push(id),
    gone: c => log.gone.push(c),
    race: r => log.races.push(r),
    notice: t => log.notices.push(t),
  }, () => clock.now);
  return { room, log, codes: () => room.players.map(p => p.code).sort() };
}

async function party() {
  const ex = new Exchange();
  const [a, b, c] = [player(ex, A), player(ex, B), player(ex, C)];
  await b.room.join(A);
  await c.room.join(A);
  await settle();
  return { ex, a, b, c };
}

describe('rooms', () => {
  it('lets friends join a world, and everyone sees everyone', async () => {
    const { a, b, c } = await party();
    expect([a.codes(), b.codes(), c.codes()]).toEqual([[B, C], [A, C], [A, B]]);
    expect([a.room.hostCode, b.room.hostCode, c.room.hostCode]).toEqual([null, A, A]);
  });

  it('passes poses on to all the others, and never back', async () => {
    const { a, b, c } = await party();
    b.room.sendPose(POSE);
    a.room.sendPose(POSE);
    await settle();
    expect([a.log.poses, b.log.poses, c.log.poses.sort()]).toEqual([[B], [A], [A, B]]);
  });

  it('tells all the others where a kicked ball went', async () => {
    const { a, b, c } = await party();
    const state = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    b.room.sendBall('0,2', state);
    a.room.sendBall('-1,4', state);
    b.room.sendBall('somewhere', state);
    await settle();
    expect([a.log.balls, b.log.balls, c.log.balls.sort()]).toEqual([['0,2'], ['-1,4'], ['-1,4', '0,2']]);
  });

  it('gives everyone their own colour, which all agree on', async () => {
    const { ex, a, b, c } = await party();
    const more = ['EEEEEEE', 'FFFFFFF', 'GGGGGGG', 'HHHHHHH', 'JJJJJJJ'].map(code => player(ex, code));
    for (const m of more) await m.room.join(A);
    await settle();
    const all = [a, b, c, ...more];
    expect(new Set(all.map(p => p.room.colour)).size).toBe(8);
    for (const p of all) for (const o of p.room.players) expect(o.colour).toBe(all.find(q => q.room.me.code === o.code)!.room.colour);
  });

  it('sends you on when the friend is in someone else’s world', async () => {
    const { ex, a } = await party();
    const d = player(ex, 'DDDDDDD');
    await d.room.join(B);
    await settle();
    expect(d.room.hostCode).toBe(A);
    expect(a.codes()).toContain('DDDDDDD');
  });

  it('takes guests along when the host joins a friend', async () => {
    const { ex, a, b } = await party();
    const d = player(ex, 'DDDDDDD');
    await a.room.join('DDDDDDD');
    await settle();
    await settle();
    expect(d.codes()).toEqual([A, B, C]);
    expect(b.room.hostCode).toBe('DDDDDDD');
  });

  it('works when two friends join each other at the same moment', async () => {
    const ex = new Exchange();
    const [a, b] = [player(ex, A), player(ex, B)];
    await Promise.all([a.room.join(B), b.room.join(A)]);
    await settle();
    expect([a.codes(), b.codes()]).toEqual([[B], [A]]);
    expect([a.room.hostCode, b.room.hostCode].filter(Boolean)).toHaveLength(1);
  });

  it('says who left, whether they said so or went quiet, and sends guests home without the host', async () => {
    const { a, b, c } = await party();
    c.room.leave();
    await settle();
    expect([a.codes(), b.codes(), c.codes()]).toEqual([[B], [A], []]);
    a.room.close();
    await settle();
    expect(b.codes()).toEqual([]);
    expect(b.log.gone).toEqual([C, A]);

    const clock = { now: 0 };
    const ex = new Exchange();
    const [d, e] = [player(ex, A, clock), player(ex, B)];
    await e.room.join(A);
    clock.now = SILENT_MS + 1;
    d.room.tidy();
    await settle();
    expect(d.codes()).toEqual([]);
  });

  it('answers who is online, and explains why joining failed', async () => {
    const { ex, a } = await party();
    expect(await a.room.ask(C)).toEqual({ name: 'PC', count: 3 });
    expect(await a.room.ask('ZZZZZZZ')).toBeNull();
    await expect(a.room.join('ZZZZZZZ')).rejects.toThrow('online');
    await expect(a.room.join(A)).rejects.toThrow('own code');
    const more = ['EEEEEEE', 'FFFFFFF', 'GGGGGGG', 'HHHHHHH', 'JJJJJJJ'].map(code => player(ex, code));
    for (const m of more) await m.room.join(A);
    await expect(player(ex, 'KKKKKKK').room.join(A)).rejects.toThrow('full');
  });

  it('starts one race for all, whoever asks, and shares everyone’s progress', async () => {
    const { a, b, c } = await party();
    b.room.startRace([[0, 0], [50, 300], [0, 600]]);
    await settle();
    await settle();
    const race = a.room.race!;
    expect(race.runners).toEqual([A, B, C]);
    expect([b.room.race, c.room.race]).toEqual([race, race]);
    c.room.pass(1, 9000);
    a.room.pass(1, 9500);
    c.room.pass(2, 20000);
    await settle();
    await settle();
    for (const p of [a, b, c]) {
      expect(p.room.progress.get(C)).toEqual({ passed: 3, ms: 20000 });
      expect(p.room.progress.get(A)).toEqual({ passed: 2, ms: 9500 });
    }
    b.room.endRace();
    await settle();
    await settle();
    expect([a.room.race, b.room.race, c.room.race]).toEqual([null, null, null]);
  });
});

describe('messages', () => {
  it('drops anything that isn’t a proper message', () => {
    const bad = [
      null, 7, 'pose', {}, { k: 'nope' }, { k: 'pose', p: [1, 2] }, { k: 'pose', p: POSE.map(() => null) },
      { k: 'pose', p: POSE, code: '<b>' }, { k: 'race', race: { id: 'x', points: [[0, 0]], runners: [] } },
      { k: 'want-race', points: [[0, 0], [1e9, 0]] }, { k: 'pass', id: 'x', n: -1, ms: 3 }, { k: 'move', to: 'x' },
    ];
    for (const m of bad) expect(parse(m), JSON.stringify(m)).toBeNull();
    expect(parse({ k: 'pose', p: POSE })).toEqual({ k: 'pose', p: POSE, code: undefined });
  });

  it('keeps names short and codes readable', () => {
    expect(cleanName('  A\n\u0000 very long name indeed ')).toBe('A very long name');
    expect(cleanCode('abc-defg')).toBe('ABCDEFG');
    expect(cleanCode('ABC')).toBeNull();
    expect(cleanCode(newCode())).not.toBeNull();
    expect(withFriend([{ code: A, name: 'x' }], { code: A, name: 'y' })).toEqual([{ code: A, name: 'y' }]);
  });
});

describe('friends’ jeeps between poses', () => {
  it('shows a friend’s horn, brakes and indicators', () => {
    const m = new Motion();
    const at = (t: number, signs: number) => [t, 0, 0, 0, 0, 0, 0, 1, 0, 0, signs, 0.3, 0.3, 0.3, 0.3];
    m.add(at(0, 0), 0);
    m.add(at(66, SIGN.horn | SIGN.left), 66);
    expect(m.update(66 + DELAY_MS).signs).toBe(SIGN.horn | SIGN.left);
    expect(m.shown.boosting).toBe(false);
    m.add(at(132, SIGN.boost | SIGN.brake), 132);
    expect(m.update(132 + DELAY_MS).signs).toBe(SIGN.boost | SIGN.brake);
    expect(m.shown.boosting).toBe(true);
  });

  it('moves evenly although poses come in steps with uneven delays', () => {
    const m = new Motion();
    const at = (t: number) => [t, t / 50, 0, 0, 0, 0, 0, 1, 0, 20, 0, 0.1, 0.8, 0.1, 9];
    let sent = 0;
    const xs: number[] = [];
    for (let now = 0; now < 2000; now += 16) {
      while (sent + 20 + ((sent / 66) % 3) * 15 <= now) {
        m.add(at(sent), now);
        sent += 66;
      }
      if (now > 500) xs.push(m.update(now).x);
    }
    // A dancing friend's springs show too, within reason.
    expect(m.shown.suspension).toEqual([0.1, 0.8, 0.1, 1]);
    const steps = xs.slice(1).map((x, i) => x - xs[i]!);
    for (const s of steps) expect(s).toBeCloseTo(16 / 50, 3);
    expect(DELAY_MS).toBeGreaterThan(66 * 2);
  });
});
