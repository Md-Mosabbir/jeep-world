/**
 * Looking around: while the look button is held, moving the mouse turns the
 * camera round the jeep, and it stays there. Pressing it without moving puts
 * the camera back behind the jeep.
 */
export interface Orbit {
  /** Radians round the jeep, and up from the usual height. */
  yaw: number;
  pitch: number;
}

const TURN = 0.006;
/** Moving less than this (px) counts as a press. */
const STILL = 5;

export class Look {
  readonly orbit: Orbit = { yaw: 0, pitch: 0 };
  private held = false;
  private moved = 0;

  press(): void {
    this.held = true;
    this.moved = 0;
  }

  move(dx: number, dy: number): void {
    if (!this.held) return;
    this.moved += Math.abs(dx) + Math.abs(dy);
    if (this.moved < STILL) return;
    this.orbit.yaw -= dx * TURN;
    this.orbit.pitch = Math.min(1.1, Math.max(-0.35, this.orbit.pitch + dy * TURN));
  }

  release(): void {
    if (this.held && this.moved < STILL) this.reset();
    this.held = false;
  }

  reset(): void {
    this.orbit.yaw = this.orbit.pitch = 0;
  }
}
