// Pure FP64 SE(3) rigid-body operations on [qw, qx, qy, qz, tx, ty, tz].
import { exp, log } from '../release/index.mjs';

export const IDENTITY_POSE = Object.freeze([1, 0, 0, 0, 0, 0, 0]);

export function normalizeQuat(q) {
  const mag = Math.max(Math.abs(q[0]), Math.abs(q[1]), Math.abs(q[2]), Math.abs(q[3]));
  if (!(mag > 0) || !Number.isFinite(mag)) throw new RangeError('Zero or nonfinite quaternion');
  const w = q[0] / mag, x = q[1] / mag, y = q[2] / mag, z = q[3] / mag;
  const n = Math.hypot(w, x, y, z);
  return Float64Array.of(w / n, x / n, y / n, z / n);
}

export function quatToTwist(q) {
  const uq = normalizeQuat(q);
  let w = uq[0], x = uq[1], y = uq[2], z = uq[3];
  if (w < 0 || (w === 0 && (x < 0 || (x === 0 && (y < 0 || (y === 0 && z < 0)))))) {
    w = -w; x = -x; y = -y; z = -z;
  }
  const v = Math.hypot(x, y, z);
  if (v < 1e-12) return Float64Array.of(0, 0, 0);
  const k = (2 * Math.atan2(v, w)) / v;
  return Float64Array.of(x * k, y * k, z * k);
}

export function rotateVector(q, v) {
  const w = q[0], x = q[1], y = q[2], z = q[3];
  const vx = v[0], vy = v[1], vz = v[2];
  const cx = y * vz - z * vy;
  const cy = z * vx - x * vz;
  const cz = x * vy - y * vx;
  return Float64Array.of(
    vx + 2 * (w * cx + (y * cz - z * cy)),
    vy + 2 * (w * cy + (z * cx - x * cz)),
    vz + 2 * (w * cz + (x * cy - y * cx))
  );
}

export function transformPoint(pose, p) {
  const r = rotateVector(pose, p);
  return Float64Array.of(r[0] + pose[4], r[1] + pose[5], r[2] + pose[6]);
}

export function invert(pose) {
  const uq = normalizeQuat(pose);
  const iw = uq[0], ix = -uq[1], iy = -uq[2], iz = -uq[3];
  const rt = rotateVector([iw, ix, iy, iz], [pose[4], pose[5], pose[6]]);
  return Float64Array.of(iw, ix, iy, iz, -rt[0], -rt[1], -rt[2]);
}

export function compose(a, b) {
  const aw = a[0], ax = a[1], ay = a[2], az = a[3];
  const bw = b[0], bx = b[1], by = b[2], bz = b[3];
  const rt = rotateVector(a, [b[4], b[5], b[6]]);
  return Float64Array.of(
    aw * bw - ax * bx - ay * by - az * bz,
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    a[4] + rt[0],
    a[5] + rt[1],
    a[6] + rt[2]
  );
}

export function relative(a, b) {
  return compose(invert(a), b);
}

export function interpolate(a, b, t) {
  const rel = relative(a, b);
  const twist = log(rel);
  const scaled = Float64Array.of(
    twist[0] * t, twist[1] * t, twist[2] * t,
    twist[3] * t, twist[4] * t, twist[5] * t
  );
  return compose(a, exp(scaled));
}

export function geodesicDistance(a, b, rotWeight = 1.0) {
  const rel = relative(a, b);
  const twist = log(rel);
  const rotNorm = Math.hypot(twist[3], twist[4], twist[5]);
  const dx = b[4] - a[4], dy = b[5] - a[5], dz = b[6] - a[6];
  return Math.hypot(dx, dy, dz) + rotWeight * rotNorm;
}
