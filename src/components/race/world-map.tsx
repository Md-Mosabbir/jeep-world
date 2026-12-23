'use client';

import { useEffect, useRef, useState } from 'react';
import { MapTiles, TILE_PX, type MapWorld } from '@/game/race/map-tiles';
import type { Point } from '@/game/race/course';
import styles from './race.module.css';

/** Metres per pixel, from close to far. */
const ZOOMS = [2, 4, 8, 16];

export interface Mark {
  at: Point;
  colour: string;
  text: string;
  /** Which way it points, for jeeps. */
  heading?: number;
}

interface Props {
  world: MapWorld;
  centre: Point;
  marks: readonly Mark[];
  onPick(p: Point): void;
}

/** A map of the endless world: drag to move, scroll or press + and − to zoom, click to pick a place. */
export function WorldMap({ world, centre, marks, onPick }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [tiles] = useState(() => new MapTiles(world));
  const [at, setAt] = useState<Point>(centre);
  const [zoom, setZoom] = useState(1);
  const drag = useRef<{ x: number; y: number; from: Point; moved: boolean } | null>(null);
  const mpp = ZOOMS[zoom]!;

  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext('2d');
    if (!el || !g) return;
    let raf = 0;
    const draw = () => {
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (el.width !== Math.round(w * ratio)) el.width = Math.round(w * ratio);
      if (el.height !== Math.round(h * ratio)) el.height = Math.round(h * ratio);
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      // Up is +z, and +x is on the left: the way the land looks from above when driving up the road.
      const px = (x: number) => w / 2 - (x - at[0]) / mpp;
      const py = (z: number) => h / 2 - (z - at[1]) / mpp;
      g.fillStyle = '#6d6a52';
      g.fillRect(0, 0, w, h);
      const size = TILE_PX * mpp;
      const end = performance.now() + 9;
      let missing = false;
      const [i0, i1] = [Math.floor((at[0] - (w / 2) * mpp) / size), Math.floor((at[0] + (w / 2) * mpp) / size)];
      const [j0, j1] = [Math.floor((at[1] - (h / 2) * mpp) / size), Math.floor((at[1] + (h / 2) * mpp) / size)];
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const t = tiles.get(i, j, mpp, performance.now() < end);
          // Half a pixel over the edge, so no seams show.
          if (t) g.drawImage(t, px((i + 1) * size), py((j + 1) * size), TILE_PX + 0.5, TILE_PX + 0.5);
          else missing = true;
        }
      g.strokeStyle = '#ffa94e';
      g.lineWidth = Math.max(2.5, 9 / mpp);
      g.lineJoin = 'round';
      g.beginPath();
      for (let y = -10; y <= h + 10; y += 5) {
        const z = at[1] - (y - h / 2) * mpp;
        g.lineTo(px(world.roadX(z)), y);
      }
      g.stroke();
      for (const m of marks) drawMark(g, px(m.at[0]), py(m.at[1]), m);
      if (missing) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [tiles, world, at, mpp, marks]);

  const zoomBy = (d: number) => setZoom(z => Math.min(ZOOMS.length - 1, Math.max(0, z + d)));
  return (
    <div className={styles.map}>
      <canvas
        ref={canvas}
        role="img"
        aria-label="Map of the world. The buttons beside it set the same points."
        onPointerDown={e => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, from: at, moved: false };
        }}
        onPointerMove={e => {
          const d = drag.current;
          if (!d) return;
          const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
          if (Math.hypot(dx, dy) > 5) d.moved = true;
          if (d.moved) setAt([d.from[0] + dx * mpp, d.from[1] + dy * mpp]);
        }}
        onPointerCancel={() => (drag.current = null)}
        onPointerUp={e => {
          const d = drag.current;
          drag.current = null;
          if (!d || d.moved) return;
          const r = e.currentTarget.getBoundingClientRect();
          onPick([at[0] - (e.clientX - r.left - r.width / 2) * mpp, at[1] - (e.clientY - r.top - r.height / 2) * mpp]);
        }}
        onWheel={e => zoomBy(Math.sign(e.deltaY))}
      />
      <div className={styles.zoom}>
        <button type="button" aria-label="Zoom in" onClick={() => zoomBy(-1)} disabled={zoom === 0}>+</button>
        <button type="button" aria-label="Zoom out" onClick={() => zoomBy(1)} disabled={zoom === ZOOMS.length - 1}>−</button>
      </div>
    </div>
  );
}

function drawMark(g: CanvasRenderingContext2D, x: number, y: number, m: Mark): void {
  g.save();
  g.translate(x, y);
  g.fillStyle = m.colour;
  g.strokeStyle = '#1d1d1d';
  g.lineWidth = 2;
  g.beginPath();
  if (m.heading === undefined) g.arc(0, 0, 9, 0, Math.PI * 2);
  else {
    g.rotate(-m.heading);
    g.moveTo(0, -10);
    g.lineTo(7, 8);
    g.lineTo(0, 4);
    g.lineTo(-7, 8);
    g.closePath();
  }
  g.fill();
  g.stroke();
  g.restore();
  g.font = '600 13px system-ui, sans-serif';
  g.textAlign = 'center';
  g.lineWidth = 4;
  g.strokeStyle = 'rgba(20, 20, 20, 0.85)';
  g.fillStyle = '#fff';
  g.strokeText(m.text, x, y - 15);
  g.fillText(m.text, x, y - 15);
}
