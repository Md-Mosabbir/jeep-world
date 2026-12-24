/**
 * The wind, drawn: thin white strokes that run along it now and then, after
 * Bruno Simon's folio-2025 (WindLines.js; MIT). His timing and shape; some of
 * ours also turn a loop. All of them are one draw call, and what moves is
 * worked out on the graphics card, so a stroke costs a few numbers a frame.
 */
import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, Mesh, MeshBasicNodeMaterial, type Group, type Node } from 'three/webgpu';
import { Fn, attribute, cameraPosition, cos, cross, instancedBufferAttribute, sin, smoothstep, step, vec3 } from 'three/tsl';

const MOST = 7;
const PIECES = 56;
const LENGTH = 13;
const THICK = 0.1;
/** Metres round the jeep they show up in. */
const AROUND = 22;
const LOOP = 1.1;
/** Metres from the camera within which a stroke is not drawn; it is whole again at twice that. */
const NEAR = 7;

interface Stroke {
  age: number;
  life: number;
}

export class WindLines {
  readonly mesh: Mesh;
  private readonly place: InstancedBufferAttribute;
  private readonly look: InstancedBufferAttribute;
  private readonly strokes: Stroke[] = Array.from({ length: MOST }, () => ({ age: 1, life: 0 }));
  private wait = 1;

  constructor(
    private readonly land: { height(x: number, z: number): number },
    group: Group,
    light: Node<'vec3'>,
  ) {
    this.place = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
    this.look = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
    this.place.setUsage(DynamicDrawUsage);
    this.look.setUsage(DynamicDrawUsage);

    // Along the stroke (0..1), and which edge of it.
    const spots = new Float32Array((PIECES + 1) * 2 * 3);
    const index: number[] = [];
    for (let i = 0; i <= PIECES; i++) {
      spots.set([i / PIECES, -0.5, 0, i / PIECES, 0.5, 0], i * 6);
      if (i < PIECES) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(spots, 3));
    g.setIndex(index);

    const place = instancedBufferAttribute(this.place, 'vec4') as unknown as Node<'vec4'>;
    const look = instancedBufferAttribute(this.look, 'vec4') as unknown as Node<'vec4'>;
    const m = new MeshBasicNodeMaterial({ side: DoubleSide, transparent: true, depthWrite: false });
    m.fog = false;
    m.positionNode = Fn(() => {
      const spot = attribute('position', 'vec3') as unknown as Node<'vec3'>;
      const along = vec3(sin(place.w), 0, cos(place.w));
      const path = (t: Node<'float'>) => {
        // His gentle wave, and for some a loop in the middle.
        const turn = smoothstep(0.38, 0.68, t).mul(Math.PI * 2);
        const loop = step(0.5, look.y);
        const on = t.sub(0.5).mul(LENGTH).add(sin(turn).mul(LOOP).mul(loop));
        const up = sin(t.mul(Math.PI * 3).add(look.y.mul(9))).mul(0.35).add(cos(turn).oneMinus().mul(LOOP).mul(loop));
        return along.mul(on).add(vec3(0, up, 0)).add(place.xyz) as unknown as Node<'vec3'>;
      };
      const t = spot.x;
      const here = vec3(path(t)).toVar();
      const ahead = path(t.add(0.01) as unknown as Node<'float'>).sub(here).normalize();
      const edge = cross(ahead, here.sub(cameraPosition).normalize()).normalize();
      // His: thin at both ends, and only a stretch of it shows, which runs along.
      const ends = smoothstep(0, 1, t.sub(0.5).abs().mul(2).oneMinus());
      const shown = smoothstep(0, 1, t.sub(look.x.mul(3).sub(1)).abs().oneMinus());
      // Gone before it reaches the camera: a stroke right in front of it would be a white flash across the screen.
      const clear = smoothstep(NEAR, NEAR * 2, here.sub(cameraPosition).length());
      return here.add(edge.mul(spot.y).mul(ends).mul(shown).mul(clear).mul(THICK));
    })() as unknown as Node<'vec3'>;
    m.colorNode = light.clamp(0, 1).mul(0.35).add(0.65) as unknown as Node<'vec3'>;
    m.opacity = 0.6;
    this.mesh = new Mesh(g, m);
    this.mesh.count = MOST;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.layers.set(1);
    group.add(this.mesh);
  }

  /** Every frame. `wind` is 0 (calm) to 1 (storm), blowing towards (dx, dz). */
  step(dt: number, x: number, z: number, wind: number, dx: number, dz: number): void {
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = (0.3 + Math.random() * 1.7) * (1.5 - wind);
      const free = this.strokes.findIndex(s => s.age >= s.life);
      if (free >= 0) this.start(free, x, z, wind, Math.atan2(dx, dz));
    }
    let showing = false;
    this.strokes.forEach((s, i) => {
      if (s.age >= s.life) return;
      s.age += dt;
      showing = true;
      this.look.setX(i, Math.min(1, s.age / s.life));
      // It drifts a little too.
      this.place.setX(i, this.place.getX(i) + (dx * dt) / s.life);
      this.place.setZ(i, this.place.getZ(i) + (dz * dt) / s.life);
    });
    this.mesh.visible = showing;
    if (showing) this.place.needsUpdate = this.look.needsUpdate = true;
  }

  private start(i: number, cx: number, cz: number, wind: number, angle: number): void {
    const x = cx + (Math.random() - 0.5) * 2 * AROUND;
    const z = cz + (Math.random() - 0.5) * 2 * AROUND;
    let floor = -Infinity;
    for (const t of [-0.5, -0.25, 0, 0.25, 0.5])
      floor = Math.max(floor, this.land.height(x + Math.sin(angle) * t * LENGTH, z + Math.cos(angle) * t * LENGTH));
    this.place.setXYZW(i, x, floor + 1.4 + Math.random() * 2.6, z, angle);
    this.look.setXYZW(i, 0, Math.random(), 0, 0);
    // His: eight seconds in a calm, two in a gale.
    this.strokes[i] = { age: 0, life: 8 - 6 * Math.min(1, wind) };
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as { dispose(): void }).dispose();
  }
}
