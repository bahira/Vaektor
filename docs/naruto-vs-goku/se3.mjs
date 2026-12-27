// SE(3) Lie algebra adapter backed by certified zero-import vaektor.wasm (11 054 B).
import { createVaektor } from '../vaektor-se3.js';

let _vk = null;
const D = Math.PI / 180;

export async function initVaektorSE3(wasmUrl = './vaektor.wasm') {
  if (!_vk) _vk = await createVaektor(wasmUrl);
  return _vk;
}

export const getBackend = () => _vk ? _vk.backend : 'uninitialized';

export function exp(xi) {
  const res = _vk.exp([xi[0], xi[1], xi[2]], [xi[3], xi[4], xi[5]]);
  return res ? Float64Array.from(res) : Float64Array.of(1, 0, 0, 0, xi[0], xi[1], xi[2]);
}

export function log(pose) {
  const res = _vk.log(pose);
  return res ? Float64Array.from(res) : new Float64Array(6);
}

export function rotVec(q, v) {
  const qw = q[0], qx = q[1], qy = q[2], qz = q[3];
  const vx = v[0], vy = v[1], vz = v[2];
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  return [
    vx + qw * tx + (qy * tz - qz * ty),
    vy + qw * ty + (qz * tx - qx * tz),
    vz + qw * tz + (qx * ty - qy * tx),
  ];
}

export const translate = (x, y, z = 0) => Float64Array.of(1, 0, 0, 0, x, y, z);

export const rotZ = (rad) => exp(Float64Array.of(0, 0, 0, 0, 0, rad));

export const rotVecExp = (x, y, z) => exp(Float64Array.of(0, 0, 0, x, y, z));

export function euler(rx, ry, rz) {
  return compose(compose(rotVecExp(0, -ry * D, 0), rotVecExp(rx * D, 0, 0)), rotVecExp(0, 0, rz * D));
}

export function compose(a, b) {
  const aw = a[0], ax = a[1], ay = a[2], az = a[3];
  const bw = b[0], bx = b[1], by = b[2], bz = b[3];
  const rt = rotVec(a, [b[4], b[5], b[6]]);
  return Float64Array.of(
    aw * bw - ax * bx - ay * by - az * bz,
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    a[4] + rt[0],
    a[5] + rt[1],
    a[6] + rt[2],
  );
}

export function invert(p) {
  const qi = [p[0], -p[1], -p[2], -p[3]];
  const rt = rotVec(qi, [p[4], p[5], p[6]]);
  return Float64Array.of(qi[0], qi[1], qi[2], qi[3], -rt[0], -rt[1], -rt[2]);
}

export function transformPoint(p, v) {
  const r = rotVec(p, v);
  return [r[0] + p[4], r[1] + p[5], r[2] + p[6]];
}

export function screw(a, b, u) {
  if (u <= 0) return a;
  if (u >= 1) return b;
  const tw = log(compose(invert(a), b));
  const scaled = Float64Array.from(tw, (v) => v * u);
  return compose(a, exp(scaled));
}

export const angleDeg = (p) => (2 * Math.atan2(p[3], p[0]) * 180) / Math.PI;

export function gapOf(a, b) {
  const tw = log(compose(invert(a), b));
  return Math.hypot(tw[0], tw[1], tw[2], tw[3], tw[4], tw[5]);
}

const REST_DOWN = [0, -1, 0];

export function aim(d) {
  const [fx, fy, fz] = REST_DOWN;
  const cx = fy * d[2] - fz * d[1];
  const cy = fz * d[0] - fx * d[2];
  const cz = fx * d[1] - fy * d[0];
  const s = Math.hypot(cx, cy, cz);
  const c = fx * d[0] + fy * d[1] + fz * d[2];
  if (s < 1e-9) return c > 0 ? [1, 0, 0, 0] : [0, 1, 0, 0];
  const ang = Math.atan2(s, c);
  const p = rotVecExp((cx / s) * ang, (cy / s) * ang, (cz / s) * ang);
  return [p[0], p[1], p[2], p[3]];
}

export function twoBoneIK(root, target, l1, l2, pole) {
  const dx = target[0] - root[0], dy = target[1] - root[1], dz = target[2] - root[2];
  const raw = Math.hypot(dx, dy, dz) || 1e-9;
  const u = [dx / raw, dy / raw, dz / raw];
  const d = Math.max(Math.abs(l1 - l2) + 1e-6, Math.min(l1 + l2 - 1e-6, raw));
  const pr = pole[0] * u[0] + pole[1] * u[1] + pole[2] * u[2];
  let b = [pole[0] - u[0] * pr, pole[1] - u[1] * pr, pole[2] - u[2] * pr];
  let bn = Math.hypot(b[0], b[1], b[2]);
  if (bn < 1e-6) {
    b = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const p2 = b[0] * u[0] + b[1] * u[1] + b[2] * u[2];
    b = [b[0] - u[0] * p2, b[1] - u[1] * p2, b[2] - u[2] * p2];
    bn = Math.hypot(b[0], b[1], b[2]) || 1;
  }
  b = [b[0] / bn, b[1] / bn, b[2] / bn];
  const cosA = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const d1 = [
    u[0] * cosA + b[0] * sinA,
    u[1] * cosA + b[1] * sinA,
    u[2] * cosA + b[2] * sinA,
  ];
  const mid = [root[0] + d1[0] * l1, root[1] + d1[1] * l1, root[2] + d1[2] * l1];
  const end = [root[0] + u[0] * d, root[1] + u[1] * d, root[2] + u[2] * d];
  const d2 = [(end[0] - mid[0]) / l2, (end[1] - mid[1]) / l2, (end[2] - mid[2]) / l2];
  return { q1: aim(d1), q2: aim(d2), mid, end };
}
