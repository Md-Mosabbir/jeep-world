/** Small vector and quaternion helpers for the physics (plain arrays, no Three.js). */
export type V3 = [number, number, number];
export type Quat = [number, number, number, number];

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
export const clamp1 = (x: number) => clamp(x, -1, 1);
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const length = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const normalize = (a: V3): V3 => scale(a, 1 / (length(a) || 1));
/** `a` with its part along the unit vector `n` taken out. */
export const flatten = (a: V3, n: V3): V3 => add(a, n, -dot(a, n));

/** Rotates v by the unit quaternion q. */
export function rotate([x, y, z, w]: Quat, v: V3): V3 {
  const t = scale(cross([x, y, z], v), 2);
  return add(add(v, t, w), cross([x, y, z], t));
}

/** a ⊗ b */
export function mul([ax, ay, az, aw]: Quat, [bx, by, bz, bw]: Quat): Quat {
  return [
    ax * bw + aw * bx + ay * bz - az * by,
    ay * bw + aw * by + az * bx - ax * bz,
    az * bw + aw * bz + ax * by - ay * bx,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

export function axisAngle(axis: V3, a: number): Quat {
  const s = Math.sin(a / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(a / 2)];
}

/** Between two orientations, the short way round. */
export function blend(a: Quat, b: Quat, t: number): Quat {
  const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  const q = a.map((v, i) => v + (b[i]! * s - v) * t) as Quat;
  const l = Math.hypot(...q) || 1;
  return q.map(v => v / l) as Quat;
}
