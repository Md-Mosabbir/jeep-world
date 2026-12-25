import { float } from 'three/tsl';
import { Group } from 'three';
import { describe, expect, it } from 'vitest';
import { Loading, LoadStopped, unlessStuck, type Progress } from '../../src/game/loading';
import { Kit, ALL_KINDS, type KitOptions } from '../../src/game/scene/kit';
import { FolioFoliage } from '../../src/game/scene/foliage';
import { Rise } from '../../src/game/scene/rise';
import { shading } from './furnish';

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

describe('loading', () => {
  it('only ever goes forward, and ends at the end', () => {
    const heard: Progress[] = [];
    const l = new Loading(p => heard.push(p));
    l.tell('engine', 0.5);
    l.tell('parts', 0.2);
    l.tell('engine', 1);
    l.tell('paint', 1);
    expect(heard.map(p => p.stage)).toEqual(['engine', 'parts', 'paint']);
    expect(heard.at(-1)!.done).toBe(1);
  });

  it('stops when it is no longer wanted', async () => {
    const stop = new AbortController();
    const l = new Loading(() => {}, stop.signal);
    await l.beat('parts', 0.1);
    stop.abort();
    await expect(l.beat('parts', 0.2)).rejects.toBeInstanceOf(LoadStopped);
  });

  it('waits as long as it takes while something moves, and gives up when nothing does', async () => {
    const slow = new Loading();
    const work = (async () => {
      for (let i = 0; i < 12; i++) {
        await wait(20);
        slow.tell('land', i / 12);
      }
      return 'there';
    })();
    await expect(unlessStuck(work, slow, 100, 'It')).resolves.toBe('there');
    await expect(unlessStuck(new Promise(() => {}), new Loading(), 60, 'It')).rejects.toThrow('It got stuck');
  });
});

describe('the world coming up', () => {
  it('never shows what is not planted, nor land that is not built, and ends', () => {
    const r = new Rise(70);
    for (let i = 0; i < 60; i++) r.step(1 / 60, 0, 0, 500, 500, 800);
    // Shut: only the mist draws back.
    expect((r as unknown as { plants: number }).plants).toBe(0);
    expect(r.mist).toBeGreaterThan(100);
    r.open();
    for (let i = 0; i < 600; i++) r.step(1 / 60, 0, 0, 90, 300, 800);
    expect((r as unknown as { plants: number }).plants).toBe(90);
    expect(r.mist).toBe(300);
    expect(r.up).toBe(false);
    for (let i = 0; i < 300; i++) r.step(1 / 60, 0, 0, Infinity, Infinity, 800);
    expect(r.up).toBe(true);
    expect(r.mist).toBe(800);
  });

  it('makes the same shapes later as at once, those in use first', () => {
    const f = new FolioFoliage(new Group(), { ctx: shading, shadows: false, trunkCapacity: {} as never, leafCapacity: {} as never, flowerCapacity: 1 });
    const opts: KitOptions = { ctx: shading, wind: f.wind, perlin: f.perlin, painted: false, night: float(0), maxChunks: 1, density: 1, shadows: false, models: null };
    const now = new Kit(new Group(), opts);
    const later = new Kit(new Group(), { ...opts, later: true });
    expect(later.wanted).toBe(false);
    later.pools.lighthouse.alloc();
    expect(later.wanted).toBe(true);
    for (let i = 0; later.wanted; i++) {
      expect(i).toBeLessThan(500);
      later.dress(0);
    }
    expect(later.pools.lighthouse.dressed).toBe(true);
    expect(later.undressed).toBe(ALL_KINDS.length - 1);
    while (later.undressed) later.dress(50);
    for (const k of ALL_KINDS) {
      const [a, b] = [now.pools[k], later.pools[k]].map(p => p.geometry.getAttribute('position')?.array);
      expect(b?.length, k).toBe(a?.length);
      if (a) expect(Buffer.from(b!.buffer).equals(Buffer.from(a.buffer)), k).toBe(true);
    }
  });
});
