/**
 * Touch controls: a stick that appears under the left thumb, after Bruno
 * Simon's folio-2025, and hold buttons on the right. On the ground the stick
 * drives; in the air it turns the jeep, and rolls it while Drift is held.
 * While Dance is held it leans the jeep on its springs. The rotate buttons roll
 * it in the air, and a drag on the right half looks around.
 */

export interface PadState {
  throttle: number;
  steer: number;
  /** The stick's own up and down, for the air (1 is nose down). */
  pitch: number;
  /** A thumb is on the stick. */
  active: boolean;
  /** The rotate buttons: 1 rolls left, -1 right. */
  roll: number;
  boost: boolean;
  drift: boolean;
  jump: boolean;
  horn: boolean;
  /** Held: the stick leans the jeep instead of driving it. */
  dance: boolean;
}

/** How far the knob can go from the ring's centre, in CSS pixels. */
const REACH = 52;
/** Below this share of the reach the stick does nothing. */
const DEAD = 0.16;

/** True on phones and tablets: the main pointer is a finger and nothing hovers. */
export function isTouchScreen(): boolean {
  if (typeof matchMedia !== 'function') return false;
  return matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && matchMedia('(hover: none)').matches);
}

/** The stick's direction turned into the drive the jeep understands (pure, tested). */
export function stickToDrive(dx: number, dy: number): { throttle: number; steer: number } {
  const dist = Math.hypot(dx, dy);
  const mag = Math.min(1, dist / REACH);
  if (mag < DEAD) return { throttle: 0, steer: 0 };
  const nx = dx / REACH;
  const ny = dy / REACH;
  // Heading grows to the left (see vehicle.ts), so a thumb to the left is +1.
  const steer = Math.max(-1, Math.min(1, -nx / 0.75));
  // Like Bruno's ring: leaning sideways still drives forward; pulling down reverses.
  const throttle = ny > 0.45 ? -mag : mag;
  return { throttle, steer };
}

const BOLT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>';
const DRIFT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20c1-7 5-6 7-9s1-6 7-7"/><path d="M11 21c1-5 4-5 6-8s2-3 4-4"/></svg>';
const JUMP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>';
const HORN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h4l7 5V5l-7 5z"/><path d="M18 9c1.5 2 1.5 4 0 6"/></svg>';
const DANCE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 15 20 8M6 14v6M17 9v11"/><circle cx="6" cy="20" r="1.5"/><circle cx="17" cy="20" r="1.5"/></svg>';

const TURN_LEFT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5v5h5"/><path d="M4.5 10a8 8 0 1 1-.4 4"/></svg>';
const TURN_RIGHT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 5v5h-5"/><path d="M19.5 10a8 8 0 1 0 .4 4"/></svg>';
const ROAD = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4 4 20M16 4l4 16M12 5v2M12 11v2M12 17v2"/></svg>';

export interface PadSink {
  change(s: PadState): void;
  /** The one-finger look: down, dragged by so many pixels, up. */
  lookStart(): void;
  lookMove(dx: number, dy: number): void;
  lookEnd(): void;
  reset(): void;
}

export const restingPad = (): PadState => ({
  throttle: 0, steer: 0, pitch: 0, active: false, roll: 0, boost: false, drift: false, jump: false, horn: false, dance: false,
});

export function mountTouchPad(stage: HTMLElement, sink: PadSink): { show(on: boolean): void; dispose(): void } {
  const root = document.createElement('div');
  root.className = 'touchpad';
  root.hidden = true;

  // Left: where a thumb lands, the ring appears.
  const zone = document.createElement('div');
  zone.className = 'touchpad-zone';
  zone.setAttribute('aria-hidden', 'true');
  const ring = document.createElement('div');
  ring.className = 'touchpad-ring is-resting';
  const knob = document.createElement('div');
  knob.className = 'touchpad-knob';
  ring.append(knob);
  const hint = document.createElement('p');
  hint.className = 'touchpad-hint';
  hint.textContent = 'Drag to drive';
  zone.append(ring, hint);

  // Right half: drag to look around, tap to look ahead again.
  const lookZone = document.createElement('div');
  lookZone.className = 'touchpad-look';
  lookZone.setAttribute('aria-hidden', 'true');
  const lookHint = document.createElement('p');
  lookHint.className = 'touchpad-hint is-look';
  lookHint.textContent = 'Drag to look';
  lookZone.append(lookHint);

  // Right: hold-to-use buttons.
  const buttons = document.createElement('div');
  buttons.className = 'touchpad-buttons';
  const make = (cls: string, label: string, icon: string) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `touchpad-btn ${cls}`;
    b.innerHTML = `${icon}<span>${label.split(' ')[0]}</span>`;
    b.setAttribute('aria-label', label);
    buttons.append(b);
    return b;
  };
  const horn = make('is-horn', 'Horn', HORN);
  const dance = make('is-dance', 'Dance', DANCE);
  const jump = make('is-jump', 'Jump', JUMP);
  const drift = make('is-drift', 'Drift', DRIFT);
  const boost = make('is-boost', 'Boost', BOLT);
  const rollLeft = make('is-roll is-roll-left', 'Rotate left', TURN_LEFT);
  const rollRight = make('is-roll is-roll-right', 'Rotate right', TURN_RIGHT);
  const road = make('is-road', 'Back to road', ROAD);
  road.addEventListener('click', () => sink.reset());
  root.append(zone, lookZone, buttons, road);
  stage.append(root);

  const state = restingPad();
  const emit = () => sink.change({ ...state });

  // ---- the stick
  let stickId: number | null = null;
  let ox = 0;
  let oy = 0;
  const place = (x: number, y: number) => {
    ring.style.left = `${x}px`;
    ring.style.top = `${y}px`;
  };
  const rest = () => {
    ring.classList.add('is-resting');
    ring.style.left = '';
    ring.style.top = '';
    knob.style.transform = '';
  };
  zone.addEventListener('pointerdown', e => {
    if (stickId !== null) return;
    e.preventDefault();
    stickId = e.pointerId;
    zone.setPointerCapture(e.pointerId);
    const r = zone.getBoundingClientRect();
    // Keep the whole ring inside the zone.
    const m = REACH + 12;
    ox = Math.max(m, Math.min(r.width - m, e.clientX - r.left));
    oy = Math.max(m, Math.min(r.height - m, e.clientY - r.top));
    ring.classList.remove('is-resting');
    hint.hidden = true;
    place(ox, oy);
    move(e);
  });
  const move = (e: PointerEvent) => {
    if (e.pointerId !== stickId) return;
    const r = zone.getBoundingClientRect();
    let dx = e.clientX - r.left - ox;
    let dy = e.clientY - r.top - oy;
    const d = Math.hypot(dx, dy);
    if (d > REACH) {
      dx *= REACH / d;
      dy *= REACH / d;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const drive = stickToDrive(dx, dy);
    Object.assign(state, drive, { active: true, pitch: Math.abs(dy / REACH) < DEAD ? 0 : -dy / REACH });
    emit();
  };
  const dropStick = () => {
    stickId = null;
    rest();
    state.throttle = 0;
    state.steer = 0;
    state.pitch = 0;
    state.active = false;
    emit();
  };
  const end = (e: PointerEvent) => {
    if (e.pointerId === stickId) dropStick();
  };
  zone.addEventListener('pointermove', move);
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);

  // ---- looking around
  let lookId: number | null = null;
  let lx = 0;
  let ly = 0;
  const dropLook = () => {
    if (lookId === null) return;
    lookId = null;
    sink.lookEnd();
  };
  lookZone.addEventListener('pointerdown', e => {
    if (lookId !== null) return;
    e.preventDefault();
    lookId = e.pointerId;
    lookZone.setPointerCapture(e.pointerId);
    lx = e.clientX;
    ly = e.clientY;
    lookHint.hidden = true;
    sink.lookStart();
  });
  lookZone.addEventListener('pointermove', e => {
    if (e.pointerId !== lookId) return;
    sink.lookMove(e.clientX - lx, e.clientY - ly);
    lx = e.clientX;
    ly = e.clientY;
  });
  const lookUp = (e: PointerEvent) => {
    if (e.pointerId === lookId) dropLook();
  };
  lookZone.addEventListener('pointerup', lookUp);
  lookZone.addEventListener('pointercancel', lookUp);

  // ---- hold buttons
  const drops: (() => void)[] = [];
  const hold = (b: HTMLButtonElement, set: (down: boolean) => void) => {
    let down = false;
    const turn = (to: boolean) => {
      if (down === to) return;
      down = to;
      b.classList.toggle('is-down', to);
      set(to);
      emit();
    };
    drops.push(() => turn(false));
    const on = (e: PointerEvent) => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      turn(true);
    };
    const off = () => turn(false);
    b.addEventListener('pointerdown', on);
    b.addEventListener('pointerup', off);
    b.addEventListener('pointercancel', off);
    b.addEventListener('lostpointercapture', off);
    // A keyboard or switch user can still press them.
    b.addEventListener('click', e => {
      if (e.detail === 0) turn(!down);
    });
  };
  hold(drift, on => (state.drift = on));
  hold(boost, on => (state.boost = on));
  hold(jump, on => (state.jump = on));
  hold(horn, on => (state.horn = on));
  hold(dance, on => (state.dance = on));
  hold(rollLeft, on => (state.roll += on ? 1 : -1));
  hold(rollRight, on => (state.roll -= on ? 1 : -1));
  // No long-press menu or text selection on the controls.
  root.addEventListener('contextmenu', e => e.preventDefault());

  return {
    show(on) {
      // Hidden under a finger, nothing would hear it lift.
      if (!on) {
        dropStick();
        dropLook();
        for (const drop of drops) drop();
      }
      root.hidden = !on;
      document.body.classList.toggle('has-touchpad', on);
    },
    dispose() {
      root.remove();
      document.body.classList.remove('has-touchpad');
    },
  };
}
