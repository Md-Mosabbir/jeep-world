/** Friends' jeeps, moved by the poses that arrive, each with its driver's name over it. */
import { CanvasTexture, Sprite, SpriteNodeMaterial, type Object3D, type Vector3 } from 'three/webgpu';
import type { Toucher } from '../effects/bombs';
import type { Quat, V3 } from '../physics/math';
import { Motion, type Shown } from '../net/motion';
import type { Pose } from '../net/protocol';
import { COLOURS } from '../net/colours';
import type { Player } from '../net/identity';
import type { ShadingContext } from './foliage';
import { JeepDetails, SIGN } from '../vehicle/details';
import { JeepModel } from './jeep';
import type { WetLook } from './wet';

interface Other {
  motion: Motion;
  model: JeepModel;
  details: JeepDetails;
  label: Sprite;
  /** The colour and name now shown. */
  looks: string;
}

/** Labels keep their size on screen from this far on, so a distant friend can still be found. */
const LABEL_NEAR = 26;

const STILL = [0, 0, 0] as const;
const headingOf = ([x, y, z, w]: Quat) => Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y));

export class OtherJeeps {
  private readonly jeeps = new Map<string, Other>();
  private players = new Map<string, Player>();

  constructor(
    private readonly scene: Object3D,
    private readonly data: ArrayBuffer | null,
    private readonly shading: ShadingContext,
    private readonly wet: WetLook,
  ) {}

  setPlayers(players: readonly Player[]): void {
    this.players = new Map(players.map(p => [p.code, p]));
    for (const code of [...this.jeeps.keys()]) if (!this.players.has(code)) this.remove(code);
  }

  pose(code: string, p: Pose): void {
    if (!this.players.has(code)) return;
    let o = this.jeeps.get(code);
    if (!o) {
      o = { motion: new Motion(), model: new JeepModel(this.data, this.shading, this.wet), details: new JeepDetails(), label: new Sprite(), looks: '' };
      // Main view only (the minimap looks down from far above).
      o.label.layers.set(1);
      o.label.renderOrder = 20;
      o.label.center.set(0.5, 0);
      this.scene.add(o.model.root, o.label);
      this.jeeps.set(code, o);
    }
    o.motion.add(p, performance.now());
  }

  /** Where a friend's jeep is shown, or null before their first pose. */
  place(code: string): { x: number; y: number; z: number } | null {
    const p = this.jeeps.get(code)?.motion.place;
    return p ? { x: p[0], y: p[1], z: p[2] } : null;
  }

  /** The friend's jeep closest to here, or null. */
  nearest(x: number, z: number): JeepModel | null {
    let [best, least] = [null as JeepModel | null, Infinity];
    for (const { model } of this.jeeps.values()) {
      const d = Math.hypot(model.root.position.x - x, model.root.position.z - z);
      if (d < least) [best, least] = [model, d];
    }
    return best;
  }

  /** The loudest friend's horn here: how loud (0..1), and from which side (-1 left, 1 right) for someone facing along `ahead`. */
  horn(at: Vector3, ahead: Vector3): { level: number; pan: number } {
    const best = { level: 0, pan: 0 };
    for (const { motion: { shown: s } } of this.jeeps.values()) {
      if (!(s.signs & SIGN.horn)) continue;
      const [dx, dz] = [s.x - at.x, s.z - at.z];
      const d = Math.hypot(dx, dz) || 1;
      const level = 1 / (1 + (d / 45) ** 2);
      if (level > best.level) Object.assign(best, { level, pan: (0.8 * (dz * ahead.x - dx * ahead.z)) / d / (Math.hypot(ahead.x, ahead.z) || 1) });
    }
    return best.level > 0.01 ? best : { level: 0, pan: 0 };
  }

  /** Friends' jeeps, for what they can set off. */
  *touching(): Generator<Toucher> {
    for (const { motion: { shown: s, known } } of this.jeeps.values())
      if (known) yield { x: s.x, y: s.y, z: s.z, heading: headingOf(s.quaternion), velocity: STILL };
  }

  /** Where every friend's jeep is shown, by code. */
  get followed(): ReadonlyMap<string, Shown> {
    const out = new Map<string, Shown>();
    for (const [code, { motion }] of this.jeeps) if (motion.known) out.set(code, motion.shown);
    return out;
  }

  /** `shoved`: how far each one was just knocked from where the line has it. */
  update(dt: number, air: { dark: number; rain: number }, camera: Vector3, tint: Vector3, shoved: (code: string) => V3 | null = () => null): void {
    const now = performance.now();
    for (const [code, o] of this.jeeps) {
      const s = o.motion.update(now);
      const by = shoved(code);
      o.model.sync(by ? { ...s, x: s.x + by[0], y: s.y + by[1], z: s.z + by[2] } : s);
      o.details.step(dt, { x: s.x, z: s.z, heading: headingOf(s.quaternion), signs: s.signs, ...air });
      o.model.show(o.details);
      o.model.lightTint = tint;
      const { name, colour } = this.players.get(code)!;
      const looks = `${colour} ${name}`;
      if (looks !== o.looks) {
        o.looks = looks;
        this.write(o.label, name, COLOURS[colour]!.text);
        o.model.setPaint(COLOURS[colour]!.paint);
      }
      o.label.position.set(s.x, s.y + 1.7, s.z);
      const far = Math.max(1, o.label.position.distanceTo(camera) / LABEL_NEAR);
      o.label.scale.set(5 * far, 1.25 * far, 1);
    }
  }

  remove(code: string): void {
    const o = this.jeeps.get(code);
    if (!o) return;
    this.jeeps.delete(code);
    o.model.dispose();
    o.label.removeFromParent();
    this.clear(o.label);
  }

  dispose(): void {
    for (const code of [...this.jeeps.keys()]) this.remove(code);
  }

  private clear(label: Sprite): void {
    const m = label.material as unknown as SpriteNodeMaterial;
    m.map?.dispose();
    m.dispose();
  }

  private write(label: Sprite, name: string, colour: string): void {
    this.clear(label);
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const g = canvas.getContext('2d')!;
    g.font = '600 60px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const w = Math.min(500, g.measureText(name).width + 56);
    g.fillStyle = 'rgba(20, 20, 20, 0.8)';
    g.beginPath();
    g.roundRect(256 - w / 2, 16, w, 88, 20);
    g.fill();
    g.fillStyle = colour;
    g.fillText(name, 256, 62, 460);
    // Left as plain numbers: the final pass shows the scene's colours without converting them.
    const map = new CanvasTexture(canvas);
    // Drawn over hills: it is how friends find each other.
    label.material = new SpriteNodeMaterial({ map, transparent: true, depthTest: false, depthWrite: false, fog: false }) as never;
  }
}
