/** Connects the jeep's sounds to a running scene. Browsers only start audio after the first tap or key. */
import { JeepSound } from './audio/jeep-sound';
import { Synth } from './audio/synth';
import type { Demo } from './scene';

/** One audio context for the page, however often the game restarts. */
let synth: Synth | null = null;

/** Starts the sound (M switches it on and off). Returns a function that stops it. */
export function startSound(demo: Demo): () => void {
  if (typeof AudioContext !== 'function') return () => {};
  if (!synth) {
    synth = new Synth();
    synth.unlockOnGesture();
  }
  const s = synth;
  const jeep = new JeepSound(s);
  demo.setSound(
    (state, dt) => {
      if (s.building) s.build();
      jeep.update(state, dt);
    },
    () => !!s.ctx && s.audible,
  );
  const onKey = (e: KeyboardEvent) => {
    if (e.code !== 'KeyM' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    s.setOn(!s.settings.on);
    if (!s.settings.on) jeep.stop();
  };
  window.addEventListener('keydown', onKey);
  return () => {
    window.removeEventListener('keydown', onKey);
    demo.setSound(null);
    jeep.stop();
  };
}
