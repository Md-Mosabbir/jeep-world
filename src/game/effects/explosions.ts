/**
 * What a blast looks like. The ball of fire is Bruno Simon's (folio-2025,
 * Fireballs.js; MIT): a sphere that swells and is eaten away by noise, glowing
 * inside with dark edges. His makes a mesh and a material for each; here one
 * draw call shows them all, and another all the splinters and firework stars,
 * whose flight is worked out on the graphics card from where they started.
 */
import { DynamicDrawUsage, InstancedBufferAttribute, Mesh, MeshBasicNodeMaterial, PlaneGeometry, SphereGeometry, SpriteNodeMaterial, type Group, type Node, type Texture } from 'three/webgpu';
import { Fn, cameraPosition, exp, instancedBufferAttribute, max, mix, normalGeometry, positionGeometry, positionWorld, renderGroup, smoothstep, step, texture, uniform, vec3, vec4 } from 'three/tsl';
import { linear } from '../scene/palette';

const FIRES = 10;
/** Seconds a ball of fire lasts, his: it starts to go after a quarter second and is gone two later. */
const LIFE = 2.25;
const SPARKS = 420;

const node = <T extends 'vec2' | 'vec4'>(a: InstancedBufferAttribute, type: T) => instancedBufferAttribute(a, type) as unknown as Node<T>;
const moving = (count: number, size: number) => {
  const a = new InstancedBufferAttribute(new Float32Array(count * size), size);
  a.setUsage(DynamicDrawUsage);
  return a;
};

interface Fire {
  age: number;
  size: number;
}

export interface SparkLook {
  colours: readonly number[];
  /** Speed (m/s), how much of it goes up (0 all round), seconds, size (m), pull of gravity, drag of the air. */
  speed: number;
  up: number;
  life: number;
  size: number;
  gravity: number;
  drag: number;
  /** How far over lit it shines. */
  glow: number;
}

export class Explosions {
  readonly meshes: readonly Mesh[];
  /** x, y, z, size; then how far gone it is, a number of its own, and the ground's height. */
  private readonly place = moving(FIRES, 4);
  private readonly look = moving(FIRES, 4);
  private readonly fires: Fire[] = Array.from({ length: FIRES }, () => ({ age: LIFE, size: 0 }));
  private nextFire = 0;
  /** Start and birth, speed and size, colour and life, gravity and drag. */
  private readonly from = moving(SPARKS, 4);
  private readonly push = moving(SPARKS, 4);
  private readonly tint = moving(SPARKS, 4);
  private readonly pull = moving(SPARKS, 2);
  private nextSpark = 0;
  private lastSpark = 0;
  private readonly clock = uniform(0).setGroup(renderGroup);

  constructor(group: Group, perlin: Texture, fogColor: Node<'vec3'>, fogFactor: Node<'float'>) {
    const place = node(this.place, 'vec4');
    const look = node(this.look, 'vec4');
    const fire = new MeshBasicNodeMaterial();
    fire.fog = false;
    fire.positionNode = positionGeometry.mul(place.w).add(place.xyz) as unknown as Node<'vec3'>;
    fire.outputNode = Fn(() => {
      const p = positionGeometry.mul(0.8);
      const own = look.y;
      const n = (uv: Node<'vec2'>) => texture(perlin, uv.add(own)).r;
      const side = normalGeometry.abs().normalize().toVar();
      side.divAssign(side.x.add(side.y).add(side.z));
      const noise = n(p.yz as unknown as Node<'vec2'>).mul(side.x)
        .add(n(p.xz.add(0.8) as unknown as Node<'vec2'>).mul(side.y))
        .add(n(p.xy.add(1.6) as unknown as Node<'vec2'>).mul(side.z))
        .remap(0.15, 0.9, 0, 1).toVar();
      noise.mulAssign(positionWorld.y.sub(look.z).mul(2).clamp(0, 1));
      noise.subAssign(look.x);
      noise.lessThan(0).discard();
      const glow = mix(vec3(0.95, 0.045, 0.01), vec3(1.2, 0.4, 0.03), noise.mul(1.6).clamp(0, 1));
      return vec4(mix(mix(glow, vec3(0.012, 0.008, 0.01), step(noise, 0.12)), fogColor, fogFactor), 1);
    })() as unknown as Node<'vec4'>;
    const balls = new Mesh(new SphereGeometry(0.5, 20, 12), fire);
    balls.count = FIRES;

    const from = node(this.from, 'vec4');
    const push = node(this.push, 'vec4');
    const tint = node(this.tint, 'vec4');
    const pull = node(this.pull, 'vec2');
    const spark = new SpriteNodeMaterial();
    spark.fog = false;
    const age = max(this.clock.sub(from.w), 0);
    const left = age.div(tint.w.max(0.01)).oneMinus();
    // Thrown out, slowed by the air, pulled down.
    const gone = exp(age.mul(pull.y).negate()).oneMinus().div(pull.y);
    spark.positionNode = from.xyz.add(push.xyz.mul(gone)).sub(vec3(0, pull.x.mul(age).mul(age).mul(0.5), 0)) as unknown as Node<'vec3'>;
    const far = spark.positionNode ? from.xyz.sub(cameraPosition).length() : from.w;
    // From afar they keep a size you can see.
    spark.scaleNode = push.w.max(far.mul(0.004).mul(step(0.001, push.w))).mul(smoothstep(0, 0.35, left)) as unknown as Node<'float'>;
    spark.rotationNode = age.mul(9).add(from.x) as unknown as Node<'float'>;
    spark.colorNode = tint.xyz as unknown as Node<'vec3'>;
    const stars = new Mesh(new PlaneGeometry(1, 1), spark);
    stars.count = SPARKS;

    this.meshes = [balls, stars];
    for (const m of this.meshes) {
      m.frustumCulled = false;
      m.visible = false;
      m.layers.set(1);
      group.add(m);
    }
  }

  fire(x: number, y: number, z: number, ground: number, size: number): void {
    const i = this.nextFire;
    this.nextFire = (i + 1) % FIRES;
    this.fires[i] = { age: 0, size };
    this.place.setXYZW(i, x, y, z, 0.5);
    this.look.setXYZW(i, 0.15, Math.random() * 10, ground, 0);
  }

  sparks(x: number, y: number, z: number, count: number, s: SparkLook): void {
    for (let k = 0; k < count; k++) {
      const i = this.nextSpark;
      this.nextSpark = (i + 1) % SPARKS;
      const a = Math.random() * Math.PI * 2;
      const lift = s.up + (Math.random() * 2 - 1) * (1 - s.up);
      const flat = Math.sqrt(Math.max(0, 1 - lift * lift));
      const v = s.speed * (0.6 + 0.4 * Math.random());
      const [r, g, b] = linear(s.colours[Math.floor(Math.random() * s.colours.length)]!);
      this.from.setXYZW(i, x, y, z, this.clock.value);
      this.push.setXYZW(i, Math.cos(a) * flat * v, lift * v, Math.sin(a) * flat * v, s.size * (0.6 + 0.8 * Math.random()));
      this.tint.setXYZW(i, r * s.glow, g * s.glow, b * s.glow, s.life * (0.7 + 0.3 * Math.random()));
      this.pull.setXY(i, s.gravity, s.drag);
    }
    this.lastSpark = Math.max(this.lastSpark, this.clock.value + s.life);
    for (const a of [this.from, this.push, this.tint, this.pull]) a.needsUpdate = true;
  }

  /** Every frame. With nothing burning it costs nothing. */
  step(dt: number): void {
    this.clock.value += dt;
    let burning = false;
    this.fires.forEach((f, i) => {
      if (f.age >= LIFE) return;
      burning = true;
      f.age += dt;
      const t = Math.min(1, f.age / 0.6);
      this.place.setW(i, f.age >= LIFE ? 0 : 0.5 + (f.size - 0.5) * (1 - (1 - t) ** 3));
      this.look.setX(i, 0.15 + 0.85 * Math.min(1, Math.max(0, (f.age - 0.25) / 2)));
    });
    if (burning) this.place.needsUpdate = this.look.needsUpdate = true;
    this.meshes[0]!.visible = burning;
    this.meshes[1]!.visible = this.clock.value < this.lastSpark;
  }

  dispose(): void {
    for (const m of this.meshes) {
      m.removeFromParent();
      m.geometry.dispose();
      (m.material as { dispose(): void }).dispose();
    }
  }
}
