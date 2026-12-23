/** Turns held keys and the touch pad into one DriveInput. */
import type { DriveInput } from '../vehicle';
import { ACTION_NAMES, type Action, type Bindings } from './bindings';
import { isTouchScreen, mountTouchPad, type PadState } from './touchpad';

export interface DriveSink {
  input(i: DriveInput): void;
  reset(): void;
}

export interface Controls {
  setBindings(b: Bindings): void;
  /** While off (the menu is open), keys and touches do nothing. */
  setEnabled(on: boolean): void;
  stop(): void;
}

/** The drive for a set of held actions and the pad (pure, for tests). */
export function toDrive(held: ReadonlySet<Action>, pad: PadState): DriveInput {
  const on = (a: Action) => (held.has(a) ? 1 : 0);
  const clamp = (x: number) => Math.max(-1, Math.min(1, x));
  return {
    throttle: clamp(on('forward') - on('back') + pad.throttle),
    // Heading grows to the left, so left is +1.
    steer: clamp(on('left') - on('right') + pad.steer),
    roll: on('rollLeft') - on('rollRight'),
    boost: held.has('boost') || pad.boost,
    drift: held.has('drift') || pad.drift,
    jump: held.has('jump') || pad.jump,
    ...(pad.active ? { pitch: pad.pitch } : {}),
  };
}

const typing = (e: KeyboardEvent) =>
  e.target instanceof Element && !!e.target.closest('input, select, textarea, [contenteditable]');

export function attachControls(stage: HTMLElement, sink: DriveSink, start: Bindings): Controls {
  const held = new Set<Action>();
  let enabled = false;
  let byKey = new Map<string, Action>();
  let pad: PadState = { throttle: 0, steer: 0, pitch: 0, active: false, boost: false, drift: false, jump: false };
  const send = () => {
    if (enabled) sink.input(toDrive(held, pad));
  };
  const clear = () => {
    held.clear();
    if (enabled) send();
  };
  const setBindings = (b: Bindings) => {
    byKey = new Map(ACTION_NAMES.flatMap(a => b[a].map(k => [k, a] as const)));
    clear();
  };
  setBindings(start);

  const touchpad = mountTouchPad(stage, p => {
    pad = p;
    send();
  });

  const down = (e: KeyboardEvent) => {
    if (!enabled || typing(e) || e.metaKey) return;
    const a = byKey.get(e.code);
    if (!a) return;
    e.preventDefault();
    if (e.repeat) return;
    if (a === 'reset') sink.reset();
    held.add(a);
    send();
  };
  const up = (e: KeyboardEvent) => {
    const a = byKey.get(e.code);
    if (a && held.delete(a)) send();
  };
  const touched = (e: PointerEvent) => {
    if (enabled && e.pointerType === 'touch') touchpad.show(true);
  };
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', clear);
  stage.addEventListener('pointerdown', touched);
  return {
    setBindings,
    setEnabled(on) {
      clear();
      enabled = on;
      touchpad.show(on && isTouchScreen());
      if (on) send();
    },
    stop() {
      touchpad.dispose();
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', clear);
      stage.removeEventListener('pointerdown', touched);
    },
  };
}
