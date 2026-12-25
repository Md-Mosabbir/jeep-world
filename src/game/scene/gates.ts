/**
 * The race's gates: a ring of light on the ground, as wide and as tall as the
 * space that counts, with a thin beam over it to steer by from far away.
 */
import { CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, type Node, type Object3D } from 'three/webgpu';
import { color, positionLocal, sin, renderGroup, uniform } from 'three/tsl';
import { GATE, type Point } from '../race/course';

/** The ring reaches this far into the ground, for slopes. */
const SUNK = 7;
const BEAM = 170;
const NEXT = '#ff9a3c';
const FINISH = '#6ff0dc';

class Gate {
  readonly root = new Group();
  private readonly time = uniform(0).setGroup(renderGroup);
  private readonly parts: Mesh[];

  constructor(hex: string, strength: number) {
    const h = GATE.height + SUNK;
    const make = (radius: number, height: number, opacity: Node<'float'>) => {
      const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false });
      m.colorNode = color(hex) as unknown as Node<'vec3'>;
      m.opacityNode = opacity;
      const mesh = new Mesh(new CylinderGeometry(radius, radius, height, 40, 1, true), m);
      mesh.position.y = height / 2 - SUNK;
      this.root.add(mesh);
      return mesh;
    };
    const up = positionLocal.y.div(h).add(0.5);
    const bands = sin(positionLocal.y.mul(3).sub(this.time.mul(5))).mul(0.12).add(0.3);
    this.parts = [
      make(GATE.radius, h, up.oneMinus().mul(0.5).add(bands).mul(strength) as unknown as Node<'float'>),
      make(0.9, BEAM, positionLocal.y.div(BEAM).add(0.5).oneMinus().mul(0.75 * strength) as unknown as Node<'float'>),
    ];
    this.root.visible = false;
  }

  put(p: Point | undefined, y: number): void {
    this.root.visible = !!p;
    if (p) this.root.position.set(p[0], y, p[1]);
  }

  tick(t: number): void {
    this.time.value = t;
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const m of this.parts) {
      m.geometry.dispose();
      (m.material as MeshBasicNodeMaterial).dispose();
    }
  }
}

export class Gates {
  private readonly next = new Gate(NEXT, 1);
  private readonly after = new Gate(NEXT, 0.35);
  private readonly finish = new Gate(FINISH, 1);

  constructor(
    scene: Object3D,
    private readonly world: { height(x: number, z: number): number },
  ) {
    scene.add(this.next.root, this.after.root, this.finish.root);
  }

  /** Shows the gate to drive to and the one after it, or nothing. */
  show(points: readonly Point[], n: number): void {
    const last = points.length - 1;
    const put = (g: Gate, i: number, on: boolean) => {
      const p = on ? points[i] : undefined;
      g.put(p, p ? this.world.height(...p) : 0);
    };
    put(this.next, n, n < last);
    put(this.after, n + 1, n + 1 < last);
    // The finish shows from the start: its beam is where everybody is going.
    put(this.finish, last, last > 0 && n <= last);
  }

  hide(): void {
    this.show([], 0);
  }

  update(t: number): void {
    for (const g of [this.next, this.after, this.finish]) g.tick(t);
  }

  dispose(): void {
    for (const g of [this.next, this.after, this.finish]) g.dispose();
  }
}
