/** Turns held keys, mouse buttons and the touch pad into one DriveInput. */
import type { DriveInput } from '../vehicle';
import { ACTION_NAMES, mouseCode, type Action, type Bindings } from './bindings';
import { Look, type Orbit } from './look';
import { isTouchScreen, mountTouchPad, restingPad, type PadState } from './touchpad';

export interface DriveSink {
  input(i: DriveInput): void;
  reset(): void;
  look(o: Orbit): void;
}

export interface Controls {
  setBindings(b: Bindings): void;
  /** While off (the menu is open), keys and touches do nothing. */
  setEnabled(on: boolean): void;
  stop(): void;
}

/** The drive for a set of held actions and the pad (pure, for tests). */
export function toDrive(held: ReadonlySet<Action>, stick: PadState): DriveInput {
  // With Dance held on the pad, the stick leans the jeep and doesn't drive.
  const pad = stick.dance ? { ...stick, throttle: 0, steer: 0, pitch: 0 } : stick;
  const leans = (a: Action, by: number) => held.has(a) || (stick.dance && by > 0.4);
  const on = (a: Action) => (held.has(a) ? 1 : 0);
  const clamp = (x: number) => Math.max(-1, Math.min(1, x));
  return {
    throttle: clamp(on('forward') - on('back') + pad.throttle),
    // Heading grows to the left, so left is +1.
    steer: clamp(on('left') - on('right') + pad.steer),
    roll: clamp(on('rollLeft') - on('rollRight') + pad.roll),
    boost: held.has('boost') || pad.boost,
    drift: held.has('drift') || pad.drift,
    combo: held.has('combo'),
    jump: held.has('jump') || pad.jump,
    horn: held.has('horn') || pad.horn,
    dance: {
      forward: leans('danceForward', stick.pitch),
      back: leans('danceBack', -stick.pitch),
      left: leans('danceLeft', stick.steer),
      right: leans('danceRight', -stick.steer),
    },
    ...(pad.active ? { pitch: pad.pitch } : {}),
  };
}

const typing = (e: KeyboardEvent) =>
  e.target instanceof Element && !!e.target.closest('input, select, textarea, [contenteditable]');

export function attachControls(stage: HTMLElement, sink: DriveSink, start: Bindings): Controls {
  const held = new Set<Action>();
  /** Several keys may share an action, so it ends when the last one is let go. */
  const pressed = new Set<string>();
  const look = new Look();
  let enabled = false;
  let byKey = new Map<string, Action[]>();
  let pad = restingPad();
  const send = () => {
    if (enabled) sink.input(toDrive(held, pad));
  };
  const clear = () => {
    held.clear();
    pressed.clear();
    look.release();
    if (enabled) send();
  };
  const setBindings = (b: Bindings) => {
    byKey = new Map();
    for (const a of ACTION_NAMES) for (const k of b[a]) byKey.set(k, [...(byKey.get(k) ?? []), a]);
    clear();
  };
  setBindings(start);

  const touchpad = mountTouchPad(stage, {
    change(p) {
      pad = p;
      send();
    },
    lookStart: () => look.press(),
    lookMove(dx, dy) {
      look.move(dx, dy);
      sink.look(look.orbit);
    },
    lookEnd() {
      look.release();
      sink.look(look.orbit);
    },
    reset: () => sink.reset(),
  });

  const press = (code: string): boolean => {
    const actions = byKey.get(code);
    if (!actions) return false;
    if (pressed.has(code)) return true;
    pressed.add(code);
    for (const a of actions) {
      if (a === 'reset') sink.reset();
      else if (a === 'look') look.press();
      held.add(a);
    }
    send();
    return true;
  };
  const release = (code: string) => {
    if (!pressed.delete(code)) return;
    for (const a of byKey.get(code) ?? []) {
      if ([...pressed].some(k => byKey.get(k)?.includes(a))) continue;
      if (a === 'look') {
        look.release();
        sink.look(look.orbit);
      }
      held.delete(a);
    }
    send();
  };
  const down = (e: KeyboardEvent) => {
    if (!enabled || typing(e) || e.metaKey) return;
    if (press(e.code)) e.preventDefault();
  };
  const up = (e: KeyboardEvent) => release(e.code);
  const overButton = (e: MouseEvent) => e.target instanceof Element && !!e.target.closest('button, a, input');
  // Mouse events, not pointer events: those only report the first button when several are held.
  const mouseDown = (e: MouseEvent) => {
    if (enabled && !overButton(e) && press(mouseCode(e.button))) e.preventDefault();
  };
  const mouseUp = (e: MouseEvent) => {
    if (enabled && byKey.has(mouseCode(e.button)) && !overButton(e)) e.preventDefault();
    release(mouseCode(e.button));
  };
  const mouseMove = (e: MouseEvent) => {
    if (!enabled || !held.has('look')) return;
    look.move(e.movementX, e.movementY);
    sink.look(look.orbit);
  };
  const menu = (e: MouseEvent) => {
    if (enabled && byKey.has('Mouse2')) e.preventDefault();
  };
  const touched = (e: PointerEvent) => {
    if (enabled && e.pointerType === 'touch') touchpad.show(true);
  };
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', clear);
  stage.addEventListener('pointerdown', touched);
  stage.addEventListener('mousedown', mouseDown);
  window.addEventListener('mouseup', mouseUp);
  window.addEventListener('mousemove', mouseMove);
  stage.addEventListener('contextmenu', menu);
  return {
    setBindings,
    setEnabled(on) {
      clear();
      enabled = on;
      look.reset();
      sink.look(look.orbit);
      touchpad.show(on && isTouchScreen());
      if (on) send();
    },
    stop() {
      touchpad.dispose();
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', clear);
      stage.removeEventListener('pointerdown', touched);
      stage.removeEventListener('mousedown', mouseDown);
      window.removeEventListener('mouseup', mouseUp);
      window.removeEventListener('mousemove', mouseMove);
      stage.removeEventListener('contextmenu', menu);
    },
  };
}
