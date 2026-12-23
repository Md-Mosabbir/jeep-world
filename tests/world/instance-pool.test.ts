import { PerspectiveCamera, SphereGeometry, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { InstancePool, PoolView } from '../../src/game/scene/instance-pool';

const sun = new Vector3(0.5, 0.8, 0.33).normalize();
const jeep = { x: 0, y: 0, z: 0 };
const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 1000);
const point = (heading: number) => {
  camera.position.set(-Math.sin(heading) * 8, 4, -Math.cos(heading) * 8);
  camera.lookAt(0, 1, 0);
  camera.updateMatrixWorld();
};
const buffer = (p: InstancePool) => (p as unknown as { inst: { array: Float32Array } }).inst.array;
const drawn = (p: InstancePool, n: number) => new Set(Array.from({ length: n }, (_, k) => `${buffer(p)[k * 4]},${buffer(p)[k * 4 + 2]}`));

describe('InstancePool', () => {
  it('draws everything the camera sees at every heading, and little else', () => {
    const pool = new InstancePool(new SphereGeometry(1, 6, 4), 2000);
    const things: [number, number][] = [];
    for (let i = 0; i < 1600; i++) {
      const at: [number, number] = [((i % 40) - 20) * 9, (Math.floor(i / 40) - 20) * 9];
      things.push(at);
      pool.set(pool.alloc(), at[0], 1, at[1], 1, 0, 0);
    }
    const view = new PoolView(0);
    let most = 0;
    // Turned bit by bit, so most of the time the last look has to do.
    for (let h = 0; h < 6.3; h += 0.02) {
      point(h);
      view.update(camera, jeep, sun);
      pool.look(view);
      const seen = drawn(pool, pool.drawn);
      most = Math.max(most, seen.size);
      for (const [x, z] of things) {
        const p = new Vector3(x, 1, z).applyMatrix4(camera.matrixWorldInverse);
        const q = p.clone().applyMatrix4(camera.projectionMatrix);
        if (p.z < 0 && Math.abs(q.x) < 1 && Math.abs(q.y) < 1) expect(seen.has(`${x},${z}`)).toBe(true);
      }
    }
    expect(view.version).toBeLessThan(200);
    expect(most).toBeLessThan(1600 * 0.45);
  });

  it('keeps shadows of things behind the camera, and the minimap whole', () => {
    const pool = new InstancePool(new SphereGeometry(1, 6, 4), 10);
    pool.mesh.castShadow = true;
    point(0);
    const near = pool.alloc();
    pool.set(near, 0, 1, -20, 1, 0, 0);
    pool.set(pool.alloc(), 0, 1, 300, 1, 0, 0);
    pool.set(pool.alloc(), 0, 1, -90, 1, 0, 0);
    pool.set(pool.alloc(), 0, 1, -300, 1, 0, 0);
    const view = new PoolView(0);
    view.update(camera, jeep, sun);
    pool.look(view);
    expect(drawn(pool, 1)).toEqual(new Set(['0,-20']));
    expect(drawn(pool, pool.drawn)).toEqual(new Set(['0,-20', '0,300']));
    expect(drawn(pool, pool.mapCount)).toEqual(new Set(['0,-20', '0,300', '0,-90']));
    pool.release(near);
    pool.look(view);
    expect(drawn(pool, pool.drawn)).toEqual(new Set(['0,300']));
  });

  it('leaves out what would be a few pixels, and is hidden when nothing shows', () => {
    const pool = new InstancePool(new SphereGeometry(0.2, 6, 4), 4);
    point(0);
    pool.set(pool.alloc(), 0, 1, 200, 1, 0, 0);
    const view = new PoolView(0.0035);
    view.update(camera, jeep, sun);
    pool.look(view);
    expect(pool.mesh.visible).toBe(false);
  });
});
