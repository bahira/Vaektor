// #8: Unit Dual-Quaternion Skinning (DQS) & Candy-Wrapper-Free SE(3) Pose Blending.
// Dual quaternion representation: Float64Array[8] = [rw, rx, ry, rz, dw, dx, dy, dz]
// where q_d = 0.5 * (0, tx, ty, tz) * q_r.
import { canonicalQuat, rotateVector } from './se3-ops.mjs';

function qMul(a, b) {
  const aw = a[0], ax = a[1], ay = a[2], az = a[3];
  const bw = b[0], bx = b[1], by = b[2], bz = b[3];
  return [
    aw * bw - ax * bx - ay * by - az * bz,
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
  ];
}

export function poseToDualQuat(pose) {
  const q = canonicalQuat(pose);
  const [dw, dx, dy, dz] = qMul([0, pose[4], pose[5], pose[6]], q);
  return Float64Array.of(q[0], q[1], q[2], q[3], 0.5 * dw, 0.5 * dx, 0.5 * dy, 0.5 * dz);
}

export function normalizeDualQuat(dq) {
  const mag = Math.hypot(dq[0], dq[1], dq[2], dq[3]);
  if (!(mag > 0) || !Number.isFinite(mag)) throw new RangeError('Invalid zero/nonfinite dual quaternion');
  const inv = 1 / mag;
  let rw = dq[0] * inv, rx = dq[1] * inv, ry = dq[2] * inv, rz = dq[3] * inv;
  let dw = dq[4] * inv, dx = dq[5] * inv, dy = dq[6] * inv, dz = dq[7] * inv;
  // Project dual part orthogonal to real part: q_r · q_d = 0
  const dot = rw * dw + rx * dx + ry * dy + rz * dz;
  dw -= rw * dot; dx -= rx * dot; dy -= ry * dot; dz -= rz * dot;
  if (rw < 0 || (rw === 0 && (rx < 0 || (rx === 0 && (ry < 0 || (ry === 0 && rz < 0)))))) {
    rw = -rw; rx = -rx; ry = -ry; rz = -rz;
    dw = -dw; dx = -dx; dy = -dy; dz = -dz;
  }
  return Float64Array.of(
    rw === 0 ? 0 : rw, rx === 0 ? 0 : rx, ry === 0 ? 0 : ry, rz === 0 ? 0 : rz,
    dw === 0 ? 0 : dw, dx === 0 ? 0 : dx, dy === 0 ? 0 : dy, dz === 0 ? 0 : dz
  );
}

export function dualQuatToPose(dq) {
  const u = normalizeDualQuat(dq);
  const conj = [u[0], -u[1], -u[2], -u[3]];
  const tq = qMul([u[4], u[5], u[6], u[7]], conj);
  return Float64Array.of(u[0], u[1], u[2], u[3], 2 * tq[1], 2 * tq[2], 2 * tq[3]);
}

// Antipodal-aligned Dual-Quaternion Linear Blending (DLB) — zero candy-wrapper collapse!
export function blendDualQuats(dqs, weights) {
  if (!Array.isArray(dqs) || dqs.length === 0 || !weights || weights.length !== dqs.length) {
    throw new RangeError('blendDualQuats: expected matching non-empty dqs and weights arrays');
  }
  const ref = dqs[0];
  const out = new Float64Array(8);
  for (let i = 0; i < dqs.length; i++) {
    const w = weights[i];
    if (w === 0) continue;
    const d = dqs[i];
    const dot = ref[0] * d[0] + ref[1] * d[1] + ref[2] * d[2] + ref[3] * d[3];
    const s = dot < 0 ? -w : w;
    for (let k = 0; k < 8; k++) out[k] += s * d[k];
  }
  return normalizeDualQuat(out);
}

export function skinPointDQS(point, poses, weights) {
  const dqs = poses.map(poseToDualQuat);
  const blended = blendDualQuats(dqs, weights);
  const pose = dualQuatToPose(blended);
  const r = rotateVector(pose, point);
  return Float64Array.of(r[0] + pose[4], r[1] + pose[5], r[2] + pose[6]);
}
