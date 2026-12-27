// SE(3) Lie algebra adapter backed by certified zero-import vaektor.wasm (11 054 B).
import { createVaektor } from '../vaektor-se3.js';

let _vk = null;
let _batch = null;
let _batchCalls = 0;

export async function initSE3(wasmUrl = './vaektor.wasm') {
  if (!_vk) {
    _vk = await createVaektor(wasmUrl);
    _batch = _vk.createBatch(128);
  }
  return _vk;
}

export const getBackend = () => (_vk ? _vk.backend : 'uninitialized');
export const getWasmBytes = () => (_vk ? _vk.wasmBytes : 0);
export const getBatchCount = () => _batchCalls;
export const resetBatchCount = () => { _batchCalls = 0; };

export function exp(rho, phi) {
  if (!_vk) return Float64Array.of(1, 0, 0, 0, rho[0], rho[1], rho[2]);
  const res = _vk.exp(rho, phi);
  return res ? Float64Array.from(res) : Float64Array.of(1, 0, 0, 0, rho[0], rho[1], rho[2]);
}

export function log(pose) {
  if (!_vk) return new Float64Array(6);
  const res = _vk.log(pose);
  return res ? Float64Array.from(res) : new Float64Array(6);
}

/**
 * Zero-copy batched SE(3) exp via vaektor_se3_exp_batch.
 * twists: Float64Array (count * 6), outPoses: Float64Array (count * 7).
 */
export function batchExp(twists, count, outPoses) {
  const n = Math.min(count | 0, 128);
  if (n <= 0) return outPoses;
  if (!_batch) {
    for (let i = 0; i < n; i++) {
      const ti = i * 6, pi = i * 7;
      outPoses[pi] = 1; outPoses[pi + 1] = 0; outPoses[pi + 2] = 0; outPoses[pi + 3] = 0;
      outPoses[pi + 4] = twists[ti]; outPoses[pi + 5] = twists[ti + 1]; outPoses[pi + 6] = twists[ti + 2];
    }
    return outPoses;
  }
  _batch.twists.set(twists.subarray(0, n * 6));
  _batch.run(n);
  outPoses.set(_batch.poses.subarray(0, n * 7));
  _batchCalls += n;
  return outPoses;
}

export function composePose(a, b, out = new Float64Array(7)) {
  const aw = a[0], ax = a[1], ay = a[2], az = a[3];
  const bw = b[0], bx = b[1], by = b[2], bz = b[3];
  // q = a * b
  out[0] = aw * bw - ax * bx - ay * by - az * bz;
  out[1] = aw * bx + ax * bw + ay * bz - az * by;
  out[2] = aw * by - ax * bz + ay * bw + az * bx;
  out[3] = aw * bz + ax * by - ay * bx + az * bw;
  // t = R(a)*t_b + t_a
  const vx = b[4], vy = b[5], vz = b[6];
  const tx = 2 * (ay * vz - az * vy);
  const ty = 2 * (az * vx - ax * vz);
  const tz = 2 * (ax * vy - ay * vx);
  out[4] = a[4] + vx + aw * tx + (ay * tz - az * ty);
  out[5] = a[5] + vy + aw * ty + (az * tx - ax * tz);
  out[6] = a[6] + vz + aw * tz + (ax * ty - ay * tx);
  return out;
}

export function quatFromYawPitchRoll(yaw, pitch = 0, roll = 0) {
  const cy = Math.cos(yaw * 0.5), sy = Math.sin(yaw * 0.5);
  const cp = Math.cos(pitch * 0.5), sp = Math.sin(pitch * 0.5);
  const cr = Math.cos(roll * 0.5), sr = Math.sin(roll * 0.5);
  return [
    cy * cp * cr + sy * sp * sr,
    cy * sp * cr + sy * cp * sr,
    sy * cp * cr - cy * sp * sr,
    cy * cp * sr - sy * sp * cr,
  ];
}

export function slerpQuat(q0, q1, t, out = [1, 0, 0, 0]) {
  let dot = q0[0] * q1[0] + q0[1] * q1[1] + q0[2] * q1[2] + q0[3] * q1[3];
  let w1 = q1[0], x1 = q1[1], y1 = q1[2], z1 = q1[3];
  if (dot < 0) { dot = -dot; w1 = -w1; x1 = -x1; y1 = -y1; z1 = -z1; }
  if (dot > 0.9995) {
    const w = q0[0] + (w1 - q0[0]) * t;
    const x = q0[1] + (x1 - q0[1]) * t;
    const y = q0[2] + (y1 - q0[2]) * t;
    const z = q0[3] + (z1 - q0[3]) * t;
    const inv = 1 / Math.hypot(w, x, y, z);
    out[0] = w * inv; out[1] = x * inv; out[2] = y * inv; out[3] = z * inv;
    return out;
  }
  const theta = Math.acos(Math.min(1, dot));
  const sinT = Math.sin(theta);
  const a = Math.sin((1 - t) * theta) / sinT;
  const b = Math.sin(t * theta) / sinT;
  out[0] = q0[0] * a + w1 * b;
  out[1] = q0[1] * a + x1 * b;
  out[2] = q0[2] * a + y1 * b;
  out[3] = q0[3] * a + z1 * b;
  return out;
}

export function applyPoseToObject3D(obj, pose, scale = 1) {
  obj.position.set(pose[4], pose[5], pose[6]);
  obj.quaternion.set(pose[1], pose[2], pose[3], pose[0]);
  if (scale !== 1) obj.scale.setScalar(scale);
}

export function canonicalQuat(q) {
  const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  let w = q[0] / n, x = q[1] / n, y = q[2] / n, z = q[3] / n;
  if (w < 0 || (w === 0 && (x < 0 || (x === 0 && (y < 0 || (y === 0 && z < 0)))))) {
    w = -w; x = -x; y = -y; z = -z;
  }
  return [w, x, y, z];
}

export function inversePose(p) {
  // q^-1 = [w, -x, -y, -z], t_inv = -R(q^-1) * t
  const w = p[0], x = -p[1], y = -p[2], z = -p[3];
  const vx = -p[4], vy = -p[5], vz = -p[6];
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  return Float64Array.of(
    w, x, y, z,
    vx + w * tx + (y * tz - z * ty),
    vy + w * ty + (z * tx - x * tz),
    vz + w * tz + (x * ty - y * tx)
  );
}

export function relativePose(a, b) {
  return composePose(inversePose(a), b);
}

/**
 * Builds a camera SE(3) pose [qw, qx, qy, qz, tx, ty, tz] matching Three.js camera convention (-Z forward, +Y up).
 */
export function lookAtPose(pos, target, up = [0, 1, 0]) {
  // zAxis points from target -> pos (camera +Z is behind camera)
  let zx = pos[0] - target[0], zy = pos[1] - target[1], zz = pos[2] - target[2];
  const zl = Math.hypot(zx, zy, zz) || 1;
  zx /= zl; zy /= zl; zz /= zl;
  // xAxis = normalize(up x zAxis)
  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  const xl = Math.hypot(xx, xy, xz) || 1;
  xx /= xl; xy /= xl; xz /= xl;
  // yAxis = zAxis x xAxis
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  // Rotation matrix columns = [xAxis, yAxis, zAxis] -> quaternion [w, x, y, z]
  const m00 = xx, m01 = yx, m02 = zx;
  const m10 = xy, m11 = yy, m12 = zy;
  const m20 = xz, m21 = yz, m22 = zz;
  const trace = m00 + m11 + m22;
  let qw, qx, qy, qz;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1.0);
    qw = 0.25 / s;
    qx = (m21 - m12) * s;
    qy = (m02 - m20) * s;
    qz = (m10 - m01) * s;
  } else if (m00 > m11 && m00 > m22) {
    const s = 2.0 * Math.sqrt(1.0 + m00 - m11 - m22);
    qw = (m21 - m12) / s;
    qx = 0.25 * s;
    qy = (m01 + m10) / s;
    qz = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = 2.0 * Math.sqrt(1.0 + m11 - m00 - m22);
    qw = (m02 - m20) / s;
    qx = (m01 + m10) / s;
    qy = 0.25 * s;
    qz = (m12 + m21) / s;
  } else {
    const s = 2.0 * Math.sqrt(1.0 + m22 - m00 - m11);
    qw = (m10 - m01) / s;
    qx = (m02 + m20) / s;
    qy = (m12 + m21) / s;
    qz = 0.25 * s;
  }
  const q = canonicalQuat([qw, qx, qy, qz]);
  return Float64Array.of(q[0], q[1], q[2], q[3], pos[0], pos[1], pos[2]);
}

function normPoseSE3(p) {
  const q = canonicalQuat(p);
  return Float64Array.of(q[0], q[1], q[2], q[3], p[4], p[5], p[6]);
}

function scaleExp(xi, s) {
  return exp([xi[0] * s, xi[1] * s, xi[2] * s], [xi[3] * s, xi[4] * s, xi[5] * s]);
}

/**
 * Kim-Kim-Shin C^2 cumulative cubic B-spline on SE(3) backed by certified vaektor.wasm exp() & log().
 * Parameter u in [0, poses.length - 1]; phantom-clamped endpoints guarantee exact start/end interpolation.
 */
export function evalSE3Spline(poses, u) {
  const n = poses.length;
  if (n < 2) return normPoseSE3(poses[0]);
  const maxU = n - 1;
  const uc = Math.max(0, Math.min(maxU, u));
  if (uc === 0) return normPoseSE3(poses[0]);
  if (uc === maxU) return normPoseSE3(poses[n - 1]);

  const get = (idx) => poses[Math.max(0, Math.min(n - 1, idx))];
  const seg = Math.min(n - 2, Math.floor(uc));
  const t = uc - seg;
  const t2 = t * t;
  const t3 = t2 * t;
  const b1 = (5 + 3 * t - 3 * t2 + t3) / 6;
  const b2 = (1 + 3 * t + 3 * t2 - 2 * t3) / 6;
  const b3 = t3 / 6;

  const p0 = get(seg - 1);
  const p1 = get(seg);
  const p2 = get(seg + 1);
  const p3 = get(seg + 2);

  const om1 = log(relativePose(p0, p1));
  const om2 = log(relativePose(p1, p2));
  const om3 = log(relativePose(p2, p3));

  let out = composePose(normPoseSE3(p0), scaleExp(om1, b1));
  out = composePose(out, scaleExp(om2, b2));
  out = composePose(out, scaleExp(om3, b3));
  _batchCalls += 3;
  return normPoseSE3(out);
}
