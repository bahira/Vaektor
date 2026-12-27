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
