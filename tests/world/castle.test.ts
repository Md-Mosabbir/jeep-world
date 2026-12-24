import { beforeAll, describe, expect, it } from 'vitest';
import { CastleTraps, type TrapHit } from '../../src/game/effects/castle-traps';
import { loadRapier } from '../../src/game/physics/rapier';
import type { V3 } from '../../src/game/physics/math';
import { World } from '../../src/game/scene/terrain';
import { Vehicle } from '../../src/game/vehicle';
import { buildCastle } from '../../src/game/world/castle/build';
import { FLOOR, LIFT, RAMP, ROOF, WALK, castleSolids, toLocal, toWorld } from '../../src/game/world/castle/layout';
import { planCastle, type CastlePlan } from '../../src/game/world/castle/plan';
import { trapShapes } from '../../src/game/world/castle/trap-shapes';
import { trapState, type Trap, type TrapKind } from '../../src/game/world/castle/traps';

beforeAll(loadRapier);

const STEP = 1 / 60;
const PLACE = { x: 0, z: 0, level: 0, yaw: 0.7 };
/** Three castles that between them have every trap, both ways round. */
const plans: CastlePlan[] = [];
for (let k = 0; plans.length < 3 && k < 400; k++) {
  const p = planCastle({ kind: 'castle', x: k * 37, z: k * 11 }, 1337);
  const kinds = new Set(p.traps.map(t => t.kind));
  const wanted = plans.length === 0 ? kinds.size === 8 : plans.length === 1 ? p.mirror !== plans[0]!.mirror && !kinds.has('flame') : !kinds.has('stomper');
  if (wanted) plans.push(p);
}

/** A jeep on flat ground by one castle, driven in the castle's own frame. */
function visit(plan: CastlePlan, options: { traps?: boolean; from?: number } = {}) {
  const flat: World = Object.assign(new World(1), { height: () => 0, roadX: () => 0, roadSlope: () => 0 });
  const v = new Vehicle(flat);
  const hits: TrapHit[] = [];
  const traps = new CastleTraps(v, h => hits.push(h));
  const solids = castleSolids(plan, PLACE).map(s => v.physics.addSolid(s));
  let time = options.from ?? 0;
  const where = (): V3 => toLocal(PLACE, plan.mirror, [v.x, v.y, v.z]);
  const put = (x: number, y: number, z: number, heading: number) => {
    const p = toWorld(PLACE, plan.mirror, [x, y, z]);
    v.placeAt(p[0], p[2], PLACE.yaw + heading * plan.mirror);
    if (y > 0) v.lift(y + 0.15);
  };
  const step = (throttle: number, steer: number) => {
    traps.step(time, STEP, options.traps === false ? null : { plan, place: PLACE });
    v.update(STEP, { throttle, steer });
    time += STEP;
  };
  /** Drives through points one after the other; true when it got to the last. */
  const drive = (way: readonly (readonly [number, number])[], seconds: number, fast = 8) => {
    let next = 0;
    let back = 0;
    let slow = 0;
    for (let i = 0; i < seconds / STEP; i++) {
      const [x, , z] = where();
      const [tx, tz] = way[next]!;
      if (Math.hypot(tx - x, tz - z) < 2.2 && ++next === way.length) return true;
      const to = toWorld(PLACE, plan.mirror, [tx, 0, tz]);
      let d = Math.atan2(to[0] - v.x, to[2] - v.z) - v.heading;
      d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
      // As a player would: stuck, back up a little and try again.
      slow = Math.abs(v.speed) < 0.4 ? slow + STEP : 0;
      if (slow > 1.5) (back = 0.8), (slow = 0);
      back -= STEP;
      if (back > 0) step(-1, -Math.sign(d));
      else step(v.speed < fast ? 1 : 0, Math.max(-1, Math.min(1, d * 2)));
    }
    return false;
  };
  return { v, hits, traps, solids, where, put, step, drive, time: () => time, wait: (s: number) => { for (let i = 0; i < s / STEP; i++) step(0, 0); } };
}

const IN: [number, number][] = [[0, 50], [0, 40], [0, 32], [0, 24], [0, 16]];
const side = (RAMP.x0 + RAMP.x1) / 2;

describe('a castle', () => {
  it('is the same for the same seed, and not the same everywhere', () => {
    const at = { kind: 'castle', x: 162, z: 284 } as const;
    const [a, b] = [planCastle(at, 1337), planCastle(at, 1337)];
    expect({ ...a, rand: 0 }).toEqual({ ...b, rand: 0 });
    expect(buildCastle(a, true).geometry().getAttribute('position').array).toEqual(buildCastle(b, true).geometry().getAttribute('position').array);
    expect(castleSolids(a, PLACE)).toEqual(castleSolids(b, PLACE));
    const others = Array.from({ length: 30 }, (_, k) => planCastle({ kind: 'castle', x: k * 91, z: 7 }, 1337));
    expect(new Set(others.map(p => p.mirror)).size).toBe(2);
    expect(new Set(others.map(p => p.heights.keep.toFixed(1))).size).toBeGreaterThan(5);
    expect(new Set(others.map(p => p.traps.map(t => t.kind).join())).size).toBe(3);
  });

  it('stays within what may be drawn', () => {
    for (const p of plans) {
      const full = buildCastle(p, true).triangles + trapShapes(p).mesher.triangles;
      expect(full).toBeLessThan(120_000);
      expect(buildCastle(p, false).triangles).toBeLessThan(16_000);
      const g = buildCastle(p, true).geometry();
      for (const name of ['position', 'normal', 'look']) {
        const a = g.getAttribute(name);
        for (let i = 0; i < a.count; i += 7) if (!Number.isFinite(a.getX(i) + a.getY(i) + a.getZ(i))) throw new Error(`${name} ${i}`);
      }
    }
  });

  it('can be driven into, up on its walls and roof, over the jump, and out again', () => {
    for (const plan of plans) {
      const c = visit(plan, { traps: false });
      // The bridge as it lies most of the time.
      c.v.physics.addSolid({ kind: 'box', at: toWorld(PLACE, plan.mirror, [0, FLOOR - 0.25, 32.5]), half: [4, 0.25, 3.8], turn: [0, Math.sin(PLACE.yaw / 2), 0, Math.cos(PLACE.yaw / 2)] });
      c.put(0, 0, 58, Math.PI);
      expect(c.drive(IN, 30), 'in').toBe(true);
      expect(c.where()[1]).toBeGreaterThan(FLOOR - 0.1);
      expect(c.drive([[-9, 13], [-side, 14], [-side, 6], [-side, -4], [-side, -12]], 40), 'up the west ramp').toBe(true);
      expect(c.where()[1]).toBeGreaterThan(WALK - 0.1);
      expect(c.drive([[-20, -17], [-18, -22.5], [-12, -22.6], [0, -22.6]], 40, 7), 'up to the roof').toBe(true);
      expect(c.drive([[5, -22.6], [13, -22.6]], 20, 20), 'over the jump').toBe(true);
      expect(c.where()[1]).toBeGreaterThan(WALK + 1);
      c.wait(4);
      c.put(side, FLOOR, 15, Math.PI);
      expect(c.drive([[side, 6], [side, -4], [side, -12]], 30), 'up the east ramp').toBe(true);
      c.put(0, FLOOR, 12, 0);
      expect(c.drive([[0, 24], [0, 34], [0, 46], [0, 56]], 30), 'out').toBe(true);
      c.v.dispose();
    }
  });

  it('hides a way from the hall to the hoard, and out into the alley', () => {
    for (const plan of plans) {
      const c = visit(plan, { traps: false });
      c.put(4.5, FLOOR, -14, Math.PI);
      expect(c.drive([[4.6, -19], [6, -22.4], [11, -23], [19, -22]], 40, 5), 'to the hoard').toBe(true);
      expect(c.drive([[19, -17], [14, -15.7], [11.8, -10]], 40, 5), 'to the alley').toBe(true);
      c.v.dispose();
    }
  });

  it('lets a jeep out of the moat, wherever it falls in', () => {
    const c = visit(plans[0]!, { traps: false });
    for (const [x, z] of [[31, 5], [-31, 0], [0, -31], [16, 31]] as const) {
      c.put(x, 0, z, Math.atan2(x, z));
      const far = Math.hypot(x, z);
      expect(c.drive([[(x / far) * 60, (z / far) * 60]], 25, 14), `from ${x},${z}`).toBe(true);
    }
    // Under the bridge, round the gate tower.
    c.put(0, 0, 33, Math.PI / 2);
    expect(c.drive([[6, 33.6], [12, 34], [18, 34], [20, 44], [20, 56]], 30, 6), 'from under the bridge').toBe(true);
    // And back up into the yard over the fallen stones.
    c.put(40, 0, 5, -Math.PI / 2);
    expect(c.drive([[31, 5], [23, 5], [12, 5]], 25, 12), 'over the breach').toBe(true);
    c.v.dispose();
  });

  it('has nothing of the wild inside it or on its way in', () => {
    const w = new World(1337);
    const s = Array.from({ length: 400 }, (_, k) => w.sites.structureIn((k % 10) - 5, Math.floor(k / 10))).find(q => q?.kind === 'castle')!;
    for (const [x, z] of [[0, 0], [15, 10], [-24, -24], [31, 31], [0, 45], [3, 60], [0, 74]] as const) {
      const p = toWorld(s, 1, [x, 0, z]);
      expect(w.inCastle(p[0], p[2], 78), `${x},${z}`).toBe(true);
      expect(w.canGrow(p[0], p[2]), `${x},${z}`).toBe(false);
    }
    expect(w.inCastle(...(([x, , z]) => [x, z] as const)(toWorld(s, 1, [60, 0, 0])))).toBe(false);
  });

  it('takes everything away with it', () => {
    const c = visit(plans[0]!);
    c.put(0, FLOOR, 14, 0);
    c.wait(0.5);
    expect(c.traps.bodies).toBeGreaterThan(3);
    c.traps.step(c.time(), STEP, null);
    expect(c.traps.bodies).toBe(0);
    const { colliders } = c.v.physics.rapier;
    const before = colliders.len();
    c.solids.forEach(takeAway => takeAway());
    expect(before - colliders.len()).toBe(castleSolids(plans[0]!, PLACE).length);
    c.v.dispose();
  });
});

const all: Trap[] = plans.flatMap(p => p.traps);
const first = (kind: TrapKind) => {
  const plan = plans.find(p => p.traps.some(t => t.kind === kind))!;
  return { plan, trap: plan.traps.find(t => t.kind === kind)! };
};

describe('castle traps', () => {
  it('there are eight kinds, each moves, warns first, and comes back to where it was', () => {
    expect(new Set(all.map(t => t.kind)).size).toBe(8);
    for (const trap of all) {
      const at = (t: number) => trapState(trap, t - trap.offset);
      const whole = trap.kind === 'boulder' ? trap.period * 2 : trap.period;
      let moved = 0;
      let warned = -1;
      for (let t = 0.004; t < trap.period; t += STEP) {
        const [a, b, later] = [at(t), at(0), at(t + whole)];
        if (a.warn > 0.5 && warned < 0) warned = t;
        a.parts.forEach((p, i) => {
          moved = Math.max(moved, Math.hypot(...p.at.map((v, k) => v - b.parts[i]!.at[k]!)), Math.hypot(...p.turn.map((v, k) => v - b.parts[i]!.turn[k]!)), Math.abs(p.stretch - b.parts[i]!.stretch));
          p.at.forEach((v, k) => expect(later.parts[i]!.at[k]!).toBeCloseTo(v, 6));
        });
        if (a.strikes && trap.kind !== 'hammer') {
          expect(warned, trap.kind).toBeGreaterThanOrEqual(0);
          expect(t - warned, trap.kind).toBeGreaterThan(0.6);
        }
      }
      expect(moved, trap.kind).toBeGreaterThan(0.4);
    }
  });

  /** Where a waiting jeep meets each one. */
  const meets: Partial<Record<TrapKind, V3>> = {
    portcullis: [0, FLOOR, 23.6], spikes: [0, FLOOR, 9], stomper: [3.9, FLOOR, -9.6], flame: [1.2, FLOOR, -1.1],
  };
  it('each one hits a jeep that waits under it, and throws it clear without hurting the world', () => {
    for (const kind of ['portcullis', 'spikes', 'stomper', 'flame', 'hammer', 'boulder'] as const) {
      const { plan, trap } = first(kind);
      const c = visit(plan, { from: -trap.offset });
      const spot: V3 = meets[kind] ?? [trap.at[0], kind === 'hammer' ? trap.at[1] - 7.35 : FLOOR + 3.5, kind === 'hammer' ? trap.at[2] : 5];
      const heading = kind === 'hammer' || kind === 'boulder' ? Math.PI : 0;
      c.put(...spot, heading);
      let top = -Infinity;
      for (let i = 0; i < (trap.period * 2) / STEP; i++) {
        c.step(0, 0);
        const y = c.where()[1];
        top = Math.max(top, y);
        expect(y, `${kind} under the floor`).toBeGreaterThan(-0.5);
      }
      expect(c.hits.filter(h => h.kind === kind).length, kind).toBeGreaterThan(0);
      expect(top - spot[1], kind).toBeLessThan(9);
      c.v.dispose();
    }
  });

  it('the lift carries a jeep up to the roof', () => {
    for (const plan of plans) {
      const trap = plan.traps.find(t => t.kind === 'lift')!;
      const c = visit(plan, { from: -trap.offset });
      c.put(LIFT.x, FLOOR, LIFT.z, Math.PI / 2);
      c.wait(11);
      expect(c.where()[1]).toBeGreaterThan(ROOF - 0.2);
      expect(c.drive([[-5, LIFT.z], [2, LIFT.z]], 6, 5), 'on to the roof').toBe(true);
      expect(c.where()[1]).toBeGreaterThan(ROOF - 0.2);
      c.v.dispose();
    }
  });

  it('never shuts a jeep in: whenever it comes, it gets in, up and out with everything running', () => {
    for (const [k, plan] of plans.entries())
      for (const from of [0, 5.3 + k, 11.7]) {
        const c = visit(plan, { from });
        c.put(0, 0, 58, Math.PI);
        // Whoever minds the lamps by the bridge stays out of the moat.
        const bridge = plan.traps.find(t => t.kind === 'drawbridge')!;
        while ([0, 2, 4].some(s => trapState(bridge, c.time() + s).warn > 0 || trapState(bridge, c.time() + s).strikes)) c.step(0, 0);
        expect(c.drive([...IN, [5, 14], [0, 3], [0, -8], [0, 0], [4, 14]], 90), `in, castle ${k} at ${from}`).toBe(true);
        for (const s of [side, -side]) {
          c.put(s, FLOOR, 16, Math.PI);
          expect(c.drive([[s, 6], [s, -4], [s, -13]], 90, 11), `up ${s}, castle ${k} at ${from}`).toBe(true);
        }
        c.put(0, FLOOR, 16, 0);
        while ([0, 2, 4].some(s => trapState(bridge, c.time() + s).warn > 0 || trapState(bridge, c.time() + s).strikes)) c.step(0, 0);
        expect(c.drive([[0, 24], [0, 34], [0, 46], [0, 56]], 60), `out, castle ${k} at ${from}`).toBe(true);
        c.v.dispose();
      }
  }, 60_000);

  it('a jeep on the bridge while it rises and falls comes off it alive', () => {
    const { plan, trap } = first('drawbridge');
    for (const z of [30, 33, 35.5]) {
      const c = visit(plan, { from: -trap.offset + 11 });
      c.put(0, FLOOR, z, 0);
      c.wait(12);
      expect(c.where()[1]).toBeGreaterThan(-0.5);
      expect(c.where()[1]).toBeLessThan(FLOOR + 4);
      c.v.dispose();
    }
  });

  it('gives the hoard once in a while', () => {
    const c = visit(plans[0]!);
    c.put(19, FLOOR, -17, 0);
    c.v.boost.level = 0.1;
    c.wait(1);
    expect(c.hits.map(h => h.kind)).toEqual(['treasure']);
    expect(c.v.boost.level).toBeGreaterThan(0.9);
    c.v.dispose();
  });

  it('costs next to nothing away from a castle', () => {
    const c = visit(plans[0]!);
    const t0 = performance.now();
    for (let i = 0; i < 2000; i++) c.traps.step(i * STEP, STEP, null);
    expect((performance.now() - t0) / 2000).toBeLessThan(0.05);
    c.v.dispose();
  });
});
