/**
 * The footballs and bowling alleys around the jeep: makes them solid as it
 * comes near, draws them, counts the pins, and tells friends where a kicked
 * ball went.
 */
import { InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type Group, type Node } from 'three/webgpu';
import { attribute } from 'three/tsl';
import type { Quat, V3 } from '../physics/math';
import type { PhysicsWorld } from '../physics/physics-world';
import type { RAPIER } from '../physics/rapier';
import { Ball, Pin, kick, type BallLand, type BallSpec, type BallState } from '../physics/toys';
import { defaultMaterial, type ShadingContext } from '../scene/foliage';
import type { Structure } from '../world/sites';
import { ALLEY, FOOTBALL_RADIUS, PIN_SPOTS, callOf, footballsNear, type ToyLand } from '../world/toys';
import type { Explosions } from './explosions';
import { bowlingBallGeometry, footballGeometry, pinGeometry } from './toy-shapes';

/** Footballs are real this near the jeep (m), and one kicked this far off goes back to where it started. */
const REACH = 130;
const LOST = 420;
const STEP = 14;
/** The alley wakes up when the jeep is this near its middle. */
const ALLEY_REACH = 42;
const FOOTBALL: BallSpec = { radius: FOOTBALL_RADIUS, mass: 1.7, bounce: 0.62, drag: 0.03 };
const BOWL: BallSpec = { radius: ALLEY.ball.radius, mass: 3.2, bounce: 0.15, drag: 0.04 };
const PIN_MASS = 0.16;
/** Friends hear of a kicked ball this often (s), until it has been left alone this long. */
const TELL = 0.1;
const MINE = 6;
const MOST = { football: 24, pin: 20, bowl: 2 } as const;
type Shape = keyof typeof MOST;
const CONFETTI = [0xff5d8f, 0xffd166, 0x6ee7b7, 0x8ab8ff, 0xfff2b0];

export interface Driver {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly forwardX: number;
  readonly forwardZ: number;
  readonly motion: V3;
  readonly shells: readonly RAPIER.Collider[];
}

interface LiveBall {
  id: string;
  ball: Ball;
  /** Seconds until another kick counts, and since this player's last. */
  cool: number;
  mine: number;
}
interface Alley {
  site: Structure;
  pins: Pin[];
  ball: Ball;
  phase: 'ready' | 'rolling' | 'counted';
  since: number;
  /** Pins down at the last look, and for how long no more have fallen. */
  down: number;
  calm: number;
  threw: boolean;
  /** Seconds until another knock on the ball is heard. */
  cool: number;
}

const _m = new Matrix4();
const _q = new Quaternion();
const _p = new Vector3();
const _s = new Vector3();

export class Toys {
  /** Called with words to show the player. */
  say: (text: string) => void = () => {};
  /** Called when this player's ball should be told to friends. */
  tell: (id: string, state: BallState) => void = () => {};
  readonly meshes: Record<Shape, InstancedMesh>;
  private readonly balls = new Map<string, LiveBall>();
  /** Balls no longer where they started, while they are too far off to be real. */
  private readonly moved = new Map<string, BallState>();
  private alley: Alley | null = null;
  private x = Number.NaN;
  private z = Number.NaN;
  private untilTell = 0;
  /** The jeep's speed before the last step: a hit has already slowed it when it is noticed. */
  private before: V3 = [0, 0, 0];
  private hits = 0;
  private hardest = 0;
  private readonly stop: () => void;

  constructor(
    private readonly land: ToyLand & BallLand,
    private readonly physics: PhysicsWorld,
    private readonly jeep: Driver,
    group: Group,
    shading: ShadingContext,
    shadows: boolean,
    private readonly explosions: Pick<Explosions, 'sparks'>,
    /** A knock, 0..1 loud. */
    private readonly onHit: (level: number, hollow: boolean) => void,
  ) {
    const material = defaultMaterial(shading, {
      colorNode: attribute('color', 'vec3') as unknown as Node<'vec3'>,
      glowNode: attribute('glow', 'float') as unknown as Node<'float'>,
    });
    const make = (shape: Shape, g: BufferGeometry) => {
      const m = new InstancedMesh(g, material, MOST[shape]);
      m.count = 2;
      m.frustumCulled = false;
      m.castShadow = shadows;
      m.receiveShadow = true;
      group.add(m);
      return m;
    };
    this.meshes = { football: make('football', footballGeometry()), pin: make('pin', pinGeometry(ALLEY.pin.height)), bowl: make('bowl', bowlingBallGeometry()) };
    this.stop = physics.eachStep(dt => this.step(dt));
  }

  /** What is around now, for tests and screenshots. */
  get state() {
    return {
      balls: [...this.balls.values()].map(({ id, ball }) => ({ id, at: ball.at, velocity: ball.state.slice(3, 6) })),
      alley: this.alley && { phase: this.alley.phase, down: this.alley.pins.filter(p => p.down).length, ball: this.alley.ball.at },
    };
  }

  /** Every frame, after the physics. */
  update(dt: number): void {
    const { x, z } = this.jeep;
    if (!(Math.hypot(x - this.x, z - this.z) < STEP)) this.gather(x, z);
    if (this.alley) this.referee(this.alley, dt);
    if (this.hits) {
      this.onHit(Math.min(1, this.hardest / 25), !!this.alley);
      this.hits = this.hardest = 0;
    }
    this.untilTell -= dt;
    if (this.untilTell <= 0) {
      this.untilTell = TELL;
      for (const b of this.balls.values()) if (b.mine < MINE && b.ball.still < 0.4) this.tell(b.id, b.ball.state.map(v => Math.round(v * 1000) / 1000));
    }
    this.draw();
  }

  /** A friend's news of a ball. Whoever touched it last is right. */
  hear(id: string, state: BallState): void {
    const live = this.balls.get(id);
    if (!live) {
      if (Math.hypot(state[0]! - this.jeep.x, state[2]! - this.jeep.z) < LOST) this.moved.set(id, state);
      this.x = Number.NaN;
      return;
    }
    if (live.mine < 0.35) return;
    live.mine = Infinity;
    // It has rolled on while the news was under way.
    const next = [...state];
    for (let i = 0; i < 3; i++) next[i]! += state[i + 3]! * 0.1;
    const now = live.ball.at;
    if (Math.hypot(next[0]! - now[0], next[1]! - now[1], next[2]! - now[2]) < 3) for (let i = 0; i < 3; i++) next[i] = (next[i]! + now[i]!) / 2;
    live.ball.state = next;
  }

  private gather(x: number, z: number): void {
    this.x = x;
    this.z = z;
    for (const [id, { ball }] of this.balls) {
      const [bx, , bz] = ball.at;
      if (Math.hypot(bx - x, bz - z) < REACH * 1.15) continue;
      this.moved.set(id, ball.state);
      ball.dispose();
      this.balls.delete(id);
    }
    for (const [id, s] of this.moved) {
      const far = Math.hypot(s[0]! - x, s[2]! - z);
      if (far > LOST) this.moved.delete(id);
      else if (far < REACH) {
        this.addBall(id, [s[0]!, s[1]!, s[2]!]).ball.state = s;
        this.moved.delete(id);
      }
    }
    for (const b of footballsNear(this.land, x, z, REACH))
      if (!this.balls.has(b.id) && !this.moved.has(b.id)) this.addBall(b.id, [b.x, this.land.height(b.x, b.z) + FOOTBALL_RADIUS, b.z]);
    const site = this.land.sites.structuresNear(x, z, ALLEY_REACH).find(s => s.kind === 'bowling' && Math.hypot(s.x - x, s.z - z) < ALLEY_REACH);
    if (site && this.alley?.site.x === site.x && this.alley.site.z === site.z) return;
    this.clearAlley();
    if (site) this.alley = this.setUp(site);
  }

  private addBall(id: string, at: V3): LiveBall {
    const b = { id, ball: new Ball(this.physics, this.land, FOOTBALL, at), cool: 0, mine: Infinity };
    this.balls.set(id, b);
    return b;
  }

  // ---- bowling

  private setUp(site: Structure): Alley {
    const [c, s] = [Math.cos(site.yaw), Math.sin(site.yaw)];
    const at = (x: number, y: number, z: number): V3 => [site.x + x * c + z * s, site.level + ALLEY.floor + y, site.z + z * c - x * s];
    const { ball, pin } = ALLEY;
    return {
      site,
      pins: PIN_SPOTS.map(([x, z]) => new Pin(this.physics, at(x, 0, z), pin.height, pin.radius, PIN_MASS)),
      ball: new Ball(this.physics, this.land, BOWL, at(0, ball.radius, ball.z)),
      phase: 'ready',
      since: 0,
      down: 0,
      calm: 0,
      threw: false,
      cool: 0,
    };
  }

  private clearAlley(): void {
    this.alley?.pins.forEach(p => p.dispose());
    this.alley?.ball.dispose();
    this.alley = null;
  }

  private referee(a: Alley, dt: number): void {
    a.since += dt;
    const v = a.ball.state;
    const speed = Math.hypot(v[3]!, v[4]!, v[5]!);
    const down = a.pins.filter(p => p.down).length;
    if (a.phase === 'ready') {
      if (speed > 1.5) a.threw = true;
      if (!a.threw && !down) return;
      a.phase = 'rolling';
      a.since = a.calm = 0;
    } else if (a.phase === 'rolling') {
      a.calm = down === a.down && (speed < 0.6 || down > 0) ? a.calm + dt : 0;
      a.down = down;
      if (down < 10 && a.since < 9 && (a.since < 2 || a.calm < 1.6)) return;
      this.say(callOf(down));
      a.phase = 'counted';
      a.since = 0;
      if (down < 10) return;
      const [x, y, z] = a.pins[4]!.pose.at;
      for (let k = 0; k < 3; k++)
        this.explosions.sparks(x + (k - 1) * 2, y + 2, z, 40, { colours: CONFETTI, speed: 12, up: 0.75, life: 2.2, size: 0.28, gravity: 7, drag: 1.4, glow: 1.4 });
      this.onHit(1, true);
    } else if (a.since > 4) {
      // Set up again once the jeep is out of the way.
      const { x, z } = this.jeep;
      const near = (p: V3) => Math.hypot(p[0] - x, p[2] - z) < 4;
      const fresh = PIN_SPOTS.concat([[0, ALLEY.ball.z]]).map(([px, pz]): V3 => {
        const [c, s] = [Math.cos(a.site.yaw), Math.sin(a.site.yaw)];
        return [a.site.x + px * c + pz * s, 0, a.site.z + pz * c - px * s];
      });
      if (fresh.some(near)) return;
      const { site } = a;
      this.clearAlley();
      this.alley = this.setUp(site);
    }
  }

  // ---- every physics step

  private step(dt: number): void {
    const touched = (c: RAPIER.Collider) => this.jeep.shells.some(s => this.physics.touching(s, c));
    for (const b of this.balls.values()) {
      b.ball.step(dt);
      b.cool -= dt;
      b.mine += dt;
      if (b.cool > 0 || !touched(b.ball.collider)) continue;
      b.cool = 0.2;
      b.mine = 0;
      const { x, y, z, forwardX, forwardZ } = this.jeep;
      const s = b.ball.state;
      const add = kick({ at: [x, y, z], velocity: this.before, nose: [forwardX, 0, forwardZ] }, { at: b.ball.at, velocity: [s[3]!, s[4]!, s[5]!] });
      const v = b.ball.body.linvel();
      b.ball.body.setLinvel({ x: v.x + add[0] * 0.7, y: v.y + add[1] * 0.7 + Math.hypot(...add) * 0.16, z: v.z + add[2] * 0.7 }, true);
      b.ball.still = 0;
      this.hit(Math.hypot(...add) * 1.6);
    }
    this.before = this.jeep.motion;
    if (!this.alley) return;
    const { ball } = this.alley;
    ball.step(dt);
    this.alley.cool -= dt;
    if (this.alley.cool <= 0 && touched(ball.collider)) {
      this.alley.cool = 0.5;
      const v = ball.body.linvel();
      this.hit(Math.hypot(v.x, v.y, v.z) + 4);
    }
  }

  private hit(speed: number): void {
    if (speed < 1.5) return;
    this.hits++;
    this.hardest = Math.max(this.hardest, speed);
  }

  // ---- drawing

  private draw(): void {
    const n: Record<Shape, number> = { football: 0, pin: 0, bowl: 0 };
    const put = (shape: Shape, at: V3, turn: Quat, size: number) => {
      if (n[shape] < MOST[shape]) this.meshes[shape].setMatrixAt(n[shape]++, _m.compose(_p.set(...at), _q.set(...turn), _s.setScalar(size)));
    };
    for (const { ball } of this.balls.values()) put('football', ball.at, ball.turn, ball.spec.radius);
    if (this.alley) {
      const { ball, pins } = this.alley;
      put('bowl', ball.at, ball.turn, ball.spec.radius);
      for (const p of pins) {
        const { at, turn } = p.pose;
        put('pin', at, turn, 1);
      }
    }
    for (const shape of Object.keys(MOST) as Shape[]) {
      const m = this.meshes[shape];
      m.visible = n[shape] > 0;
      // Always two at least, the spare ones without size: three makes new shaders going from one to more.
      for (let i = n[shape]; i < 2; i++) m.setMatrixAt(i, _m.makeScale(0, 0, 0));
      m.count = Math.max(2, n[shape]);
      m.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    this.stop();
    for (const { ball } of this.balls.values()) ball.dispose();
    this.balls.clear();
    this.clearAlley();
    for (const m of Object.values(this.meshes)) {
      m.removeFromParent();
      m.geometry.dispose();
      m.dispose();
    }
    (this.meshes.pin.material as { dispose(): void }).dispose();
  }
}
