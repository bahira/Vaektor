// VÆKTOR Human Motion Engine — Clean-room zero-dependency procedural humanoid animation,
// conversational hand gesture planning, curved-path multi-pace locomotion, sparse planted-foot
// reconstruction, 8-metric biomechanical physics auditing, and RigMesh-3D 20-bone retargeting.
//
// Inspired by the MIT-licensed motion format and biomechanics concepts of Ajian Motion
// (zero external assets, zero character likeness, zero neural weights).
//
// Conventions:
// - Canonical 51-joint human rig uses metres, +Y up, +Z forward, +X actor right.
// - Internal quaternions are scalar-first WXYZ Float64Array with continuous hemisphere signs.
// - Zero node: imports, zero ../release/ imports, zero Math.random(), zero DOM globals.

import { createSkeleton } from './skeletal-rig.mjs';
import { HUMANOID_BONE_NAMES } from './img-to-vaektor/articulated-rig.mjs';

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
const GRAVITY = 9.81;

// ---------------------------------------------------------------------------
// 1. Portable 51-Joint Human Skeleton Schema (MIT open joint layout)
// ---------------------------------------------------------------------------

const RAW_JOINTS = [
  // id, name, parentIndex, restOffset [x, y, z] (m)
  [1, 'hips', -1, [0.0, 0.91, 0.0]],
  [2, 'spine', 0, [0.0, 0.155, 0.008]],
  [3, 'chest', 1, [0.0, 0.13, 0.009]],
  [4, 'neck', 2, [0.0, 0.148, 0.0]],
  [5, 'head', 3, [0.0, 0.105, 0.0]],
  [6, 'leftShoulder', 2, [-0.024, 0.115, 0.0]],
  [7, 'leftUpperArm', 5, [-0.092, -0.029, 0.0]],
  [8, 'leftLowerArm', 6, [-0.108, -0.207, 0.0]],
  [9, 'leftHand', 7, [-0.13, -0.155, 0.002]],
  [10, 'leftIndexProximal', 8, [-0.044, -0.051, 0.029]],
  [11, 'leftIndexIntermediate', 9, [-0.025, -0.032, 0.002]],
  [12, 'leftIndexDistal', 10, [-0.015, -0.018, 0.002]],
  [13, 'leftMiddleProximal', 8, [-0.044, -0.051, 0.012]],
  [14, 'leftMiddleIntermediate', 12, [-0.025, -0.032, 0.002]],
  [15, 'leftMiddleDistal', 13, [-0.015, -0.018, 0.002]],
  [16, 'leftRingProximal', 8, [-0.044, -0.051, -0.005]],
  [17, 'leftRingIntermediate', 15, [-0.025, -0.032, 0.002]],
  [18, 'leftRingDistal', 16, [-0.015, -0.018, 0.002]],
  [19, 'leftLittleProximal', 8, [-0.044, -0.051, -0.022]],
  [20, 'leftLittleIntermediate', 18, [-0.025, -0.032, 0.002]],
  [21, 'leftLittleDistal', 19, [-0.015, -0.018, 0.002]],
  [22, 'leftThumbMetacarpal', 8, [-0.002, -0.032, 0.03]],
  [23, 'leftThumbProximal', 21, [-0.017, -0.026, 0.019]],
  [24, 'leftThumbDistal', 22, [-0.012, -0.018, 0.011]],
  [32, 'rightShoulder', 2, [0.024, 0.115, 0.0]],
  [33, 'rightUpperArm', 24, [0.092, -0.029, 0.0]],
  [34, 'rightLowerArm', 25, [0.108, -0.207, 0.0]],
  [35, 'rightHand', 26, [0.13, -0.155, 0.002]],
  [36, 'rightIndexProximal', 27, [0.044, -0.051, 0.029]],
  [37, 'rightIndexIntermediate', 28, [0.025, -0.032, 0.002]],
  [38, 'rightIndexDistal', 29, [0.015, -0.018, 0.002]],
  [39, 'rightMiddleProximal', 27, [0.044, -0.051, 0.012]],
  [40, 'rightMiddleIntermediate', 31, [0.025, -0.032, 0.002]],
  [41, 'rightMiddleDistal', 32, [0.015, -0.018, 0.002]],
  [42, 'rightRingProximal', 27, [0.044, -0.051, -0.005]],
  [43, 'rightRingIntermediate', 34, [0.025, -0.032, 0.002]],
  [44, 'rightRingDistal', 35, [0.015, -0.018, 0.002]],
  [45, 'rightLittleProximal', 27, [0.044, -0.051, -0.022]],
  [46, 'rightLittleIntermediate', 37, [0.025, -0.032, 0.002]],
  [47, 'rightLittleDistal', 38, [0.015, -0.018, 0.002]],
  [48, 'rightThumbMetacarpal', 27, [0.002, -0.032, 0.03]],
  [49, 'rightThumbProximal', 40, [0.017, -0.026, 0.019]],
  [50, 'rightThumbDistal', 41, [0.012, -0.018, 0.011]],
  [69, 'leftUpperLeg', 0, [-0.078, 0.0, 0.01]],
  [70, 'leftLowerLeg', 43, [-0.007, -0.415, 0.028]],
  [71, 'leftFoot', 44, [-0.005, -0.42, -0.038]],
  [72, 'leftToes', 45, [-0.006, -0.05, 0.104]],
  [83, 'rightUpperLeg', 0, [0.078, 0.0, 0.01]],
  [84, 'rightLowerLeg', 47, [0.007, -0.415, 0.028]],
  [85, 'rightFoot', 48, [0.005, -0.42, -0.038]],
  [86, 'rightToes', 49, [0.006, -0.05, 0.104]],
];

const _restPositions = [];
for (let i = 0; i < RAW_JOINTS.length; i++) {
  const [, , parent, off] = RAW_JOINTS[i];
  if (parent < 0) _restPositions.push([off[0], off[1], off[2]]);
  else {
    const p = _restPositions[parent];
    _restPositions.push([p[0] + off[0], p[1] + off[1], p[2] + off[2]]);
  }
}

export const HUMAN_RIG_JOINTS = Object.freeze(
  RAW_JOINTS.map(([id, name, parent, offset], index) =>
    Object.freeze({
      index,
      id,
      name,
      parent,
      offset: Object.freeze([offset[0], offset[1], offset[2]]),
      restPos: Object.freeze([_restPositions[index][0], _restPositions[index][1], _restPositions[index][2]]),
    }),
  ),
);

export const HUMAN_RIG_JOINT_COUNT = HUMAN_RIG_JOINTS.length; // 51

const _jointIdxObj = {};
for (const j of HUMAN_RIG_JOINTS) _jointIdxObj[j.name] = j.index;
export const HUMAN_RIG_JOINT_INDEX = Object.freeze(_jointIdxObj);

// Exact mapping from VÆKTOR RigMesh-3D 20-bone HUMANOID_BONE_NAMES to 51-joint indices.
// Note: RigMesh-3D uses +X = actor left, Ajian open rig uses +X = actor right;
// retargetMotionToVaektorRig applies proper SO(3) mirror conjugation M = diag(-1, 1, 1).
export const AJIAN_TO_VAEKTOR_BONE_MAP = Object.freeze({
  pelvis: 0,
  spine: 1,
  chest: 2,
  neck: 3,
  head: 4,
  lShoulder: 5,
  lUpperArm: 6,
  lForearm: 7,
  lHand: 8,
  rShoulder: 24,
  rUpperArm: 25,
  rForearm: 26,
  rHand: 27,
  lThigh: 43,
  lShin: 44,
  lFoot: 45,
  rThigh: 47,
  rShin: 48,
  rFoot: 49,
  backPack: 2,
});

export const GESTURE_FORMS = Object.freeze([
  'auto', 'point', 'extent', 'palm', 'handle', 'path', 'landmark', 'beat', 'hold',
]);

export const GESTURE_PURPOSES = Object.freeze([
  'inform', 'quiet', 'reason', 'ask', 'offer', 'contrast', 'correct', 'emphasize', 'repair', 'confirm', 'search',
]);

export const DEFAULT_BIOMECH_LIMITS = Object.freeze({
  touch: 0.004,
  slideLimit: 0.01,
  dipLimit: 0.01,
  popLimit: 0.01,
  aloneRatio: 4.0,
  fallLimit: 1.3,
  loadLimit: 5.0,
  gripLimit: 1.0,
  balanceLimit: 0.05,
  spanSec: 0.1,
  stillSec: 0.3,
  palmTurnDeg: 20.0,
  followRatio: 0.30,
  fingerFoldLimit: 120.0,
});

// Joint index shortcuts
const J = HUMAN_RIG_JOINT_INDEX;
const L_THIGH_LEN = Math.hypot(-0.007, -0.415, 0.028);
const L_SHIN_LEN = Math.hypot(-0.005, -0.42, -0.038);
const R_THIGH_LEN = L_THIGH_LEN;
const R_SHIN_LEN = L_SHIN_LEN;
const LEG_MAX_REACH = L_THIGH_LEN + L_SHIN_LEN - 0.006;
const L_UARM_LEN = Math.hypot(-0.108, -0.207, 0.0);
const L_FARM_LEN = Math.hypot(-0.13, -0.155, 0.002);
const REST_FOOT_Y = HUMAN_RIG_JOINTS[J.leftFoot].restPos[1]; // 0.075
const REST_TOES_Y = HUMAN_RIG_JOINTS[J.leftToes].restPos[1]; // 0.025
const REST_HIP_Y = HUMAN_RIG_JOINTS[J.hips].restPos[1]; // 0.91

// ---------------------------------------------------------------------------
// 2. Pure FP64 Math Helpers (Quaternions WXYZ, 3×3 Row-Major Mat, Vec3)
// ---------------------------------------------------------------------------

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function v3Add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function v3Sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function v3Scale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function v3Dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function v3Cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function v3Len(a) { return Math.hypot(a[0], a[1], a[2]); }
function v3Unit(a, fallback = [0, 1, 0]) {
  const l = Math.hypot(a[0], a[1], a[2]);
  if (l < 1e-12) return [fallback[0], fallback[1], fallback[2]];
  return [a[0] / l, a[1] / l, a[2] / l];
}

function qNorm(q) {
  const l = Math.hypot(q[0], q[1], q[2], q[3]);
  if (l < 1e-12) return [1, 0, 0, 0];
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}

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

function qConj(q) { return [q[0], -q[1], -q[2], -q[3]]; }
function qDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; }

function qFromAxisAngle(axis, rad) {
  const u = v3Unit(axis, [0, 1, 0]);
  const h = rad * 0.5;
  const s = Math.sin(h);
  return qNorm([Math.cos(h), u[0] * s, u[1] * s, u[2] * s]);
}

function qFromEulerYZXDeg(xDeg = 0, yDeg = 0, zDeg = 0) {
  // Yaw (Y) -> Sidebend (Z) -> Pitch (X)
  const qy = qFromAxisAngle([0, 1, 0], yDeg * DEG);
  const qz = qFromAxisAngle([0, 0, 1], zDeg * DEG);
  const qx = qFromAxisAngle([1, 0, 0], xDeg * DEG);
  return qNorm(qMul(qMul(qy, qz), qx));
}

function qFromEulerXYZDeg(xDeg = 0, yDeg = 0, zDeg = 0) {
  const qx = qFromAxisAngle([1, 0, 0], xDeg * DEG);
  const qy = qFromAxisAngle([0, 1, 0], yDeg * DEG);
  const qz = qFromAxisAngle([0, 0, 1], zDeg * DEG);
  return qNorm(qMul(qMul(qx, qy), qz));
}

function qFromMat3(m) {
  const m00 = m[0], m01 = m[1], m02 = m[2];
  const m10 = m[3], m11 = m[4], m12 = m[5];
  const m20 = m[6], m21 = m[7], m22 = m[8];
  const tr = m00 + m11 + m22;
  let w, x, y, z;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1.0) * 2;
    w = 0.25 * s;
    x = (m21 - m12) / s;
    y = (m02 - m20) / s;
    z = (m10 - m01) / s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1.0 + m00 - m11 - m22) * 2;
    w = (m21 - m12) / s;
    x = 0.25 * s;
    y = (m01 + m10) / s;
    z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1.0 + m11 - m00 - m22) * 2;
    w = (m02 - m20) / s;
    x = (m01 + m10) / s;
    y = 0.25 * s;
    z = (m12 + m21) / s;
  } else {
    const s = Math.sqrt(1.0 + m22 - m00 - m11) * 2;
    w = (m10 - m01) / s;
    x = (m02 + m20) / s;
    y = (m12 + m21) / s;
    z = 0.25 * s;
  }
  return qNorm([w, x, y, z]);
}

function qToMat3(q) {
  const w = q[0], x = q[1], y = q[2], z = q[3];
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z;
  const wx = w * x, wy = w * y, wz = w * z;
  return [
    1 - 2 * (yy + zz), 2 * (xy - wz), 2 * (xz + wy),
    2 * (xy + wz), 1 - 2 * (xx + zz), 2 * (yz - wx),
    2 * (xz - wy), 2 * (yz + wx), 1 - 2 * (xx + yy),
  ];
}

function m3MulVec(m, v) {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
}

function m3Mul(a, b) {
  const out = new Array(9);
  for (let r = 0; r < 3; r++) {
    const r3 = r * 3;
    for (let c = 0; c < 3; c++) {
      out[r3 + c] = a[r3] * b[c] + a[r3 + 1] * b[3 + c] + a[r3 + 2] * b[6 + c];
    }
  }
  return out;
}

function m3T(m) {
  return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
}

function m3Trace(m) { return m[0] + m[4] + m[8]; }

function qRotateVec(q, v) {
  const qw = q[0], qx = q[1], qy = q[2], qz = q[3];
  const ix = qw * v[0] + qy * v[2] - qz * v[1];
  const iy = qw * v[1] + qz * v[0] - qx * v[2];
  const iz = qw * v[2] + qx * v[1] - qy * v[0];
  const iw = -qx * v[0] - qy * v[1] - qz * v[2];
  return [
    ix * qw + iw * -qx + iy * -qz - iz * -qy,
    iy * qw + iw * -qy + iz * -qx - ix * -qz,
    iz * qw + iw * -qz + ix * -qy - iy * -qx,
  ];
}

function qAlign(fromVec, toVec) {
  const a = v3Unit(fromVec, [0, -1, 0]);
  const b = v3Unit(toVec, [0, -1, 0]);
  const c = v3Dot(a, b);
  if (c < -0.999999) {
    const ref = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
    const axis = v3Unit(v3Cross(a, ref));
    return [0, axis[0], axis[1], axis[2]];
  }
  const cr = v3Cross(a, b);
  return qNorm([1 + c, cr[0], cr[1], cr[2]]);
}

function qSwingBasis(restDir, restHint, curDir, curHint) {
  const mk = (zIn, hintIn) => {
    const z = v3Unit(zIn, [0, -1, 0]);
    const proj = v3Sub(hintIn, v3Scale(z, v3Dot(hintIn, z)));
    const y = v3Len(proj) > 1e-6 ? v3Unit(proj) : v3Unit(v3Cross(z, Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const x = v3Cross(y, z);
    return [
      x[0], y[0], z[0],
      x[1], y[1], z[1],
      x[2], y[2], z[2],
    ];
  };
  const mRest = mk(restDir, restHint);
  const mCur = mk(curDir, curHint);
  return qFromMat3(m3Mul(mCur, m3T(mRest)));
}

function qSlerp(aIn, bIn, t) {
  const a = qNorm(aIn);
  let b = qNorm(bIn);
  let d = qDot(a, b);
  if (d < 0) { b = [-b[0], -b[1], -b[2], -b[3]]; d = -d; }
  if (d > 0.9995) {
    return qNorm([
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
      a[3] + (b[3] - a[3]) * t,
    ]);
  }
  const theta0 = Math.acos(clamp(d, -1, 1));
  const theta = theta0 * t;
  const sin0 = Math.sin(theta0);
  const s0 = Math.cos(theta) - d * Math.sin(theta) / sin0;
  const s1 = Math.sin(theta) / sin0;
  return qNorm([
    s0 * a[0] + s1 * b[0],
    s0 * a[1] + s1 * b[1],
    s0 * a[2] + s1 * b[2],
    s0 * a[3] + s1 * b[3],
  ]);
}

function qLog(qIn) {
  const q = qNorm(qIn);
  const w = q[0] < 0 ? -q[0] : q[0];
  const sgn = q[0] < 0 ? -1 : 1;
  const x = q[1] * sgn, y = q[2] * sgn, z = q[3] * sgn;
  const vn = Math.hypot(x, y, z);
  if (vn < 1e-10) return [x, y, z];
  const halfAngle = Math.atan2(vn, clamp(w, -1, 1));
  const s = halfAngle / vn;
  return [x * s, y * s, z * s];
}

function qExp(v) {
  const th = Math.hypot(v[0], v[1], v[2]);
  if (th < 1e-10) return qNorm([1, v[0], v[1], v[2]]);
  const s = Math.sin(th) / th;
  return [Math.cos(th), v[0] * s, v[1] * s, v[2] * s];
}

function qSquad(q0, q1, q2, q3, t) {
  // Align entire local window onto q1 hemisphere
  const align = (ref, q) => (qDot(ref, q) < 0 ? [-q[0], -q[1], -q[2], -q[3]] : q);
  const p0 = align(q1, qNorm(q0));
  const p1 = qNorm(q1);
  const p2 = align(p1, qNorm(q2));
  const p3 = align(p2, qNorm(q3));
  const tangent = (prev, cur, next) => {
    const invC = qConj(cur);
    const l1 = qLog(qMul(invC, next));
    const l2 = qLog(qMul(invC, prev));
    return qMul(cur, qExp([-(l1[0] + l2[0]) * 0.25, -(l1[1] + l2[1]) * 0.25, -(l1[2] + l2[2]) * 0.25]));
  };
  const s1 = tangent(p0, p1, p2);
  const s2 = tangent(p1, p2, p3);
  const a = qSlerp(p1, p2, t);
  const b = qSlerp(s1, s2, t);
  return qSlerp(a, b, 2 * t * (1 - t));
}

function qAngleDeg(a, b) {
  const d = clamp(Math.abs(qDot(qNorm(a), qNorm(b))), 0, 1);
  return 2 * Math.acos(d) * RAD;
}

function matRelAngleDeg(mA, mB) {
  // Trace(A^T * B) = sum(A_ij * B_ij)
  let tr = 0;
  for (let i = 0; i < 9; i++) tr += mA[i] * mB[i];
  return Math.acos(clamp((tr - 1) * 0.5, -1, 1)) * RAD;
}

// Smoothstep C2 quintic (10u^3 - 15u^4 + 6u^5)
function quintic01(u) {
  const c = clamp(u, 0, 1);
  return c * c * c * (10 + c * (-15 + 6 * c));
}

function quinticGate(t, t0, t1, fadeIn = 0.25, fadeOut = 0.25) {
  if (t <= t0 || t >= t1) return 0;
  const dur = Math.max(1e-6, t1 - t0);
  const fi = clamp(fadeIn, 1e-4, dur * 0.5);
  const fo = clamp(fadeOut, 1e-4, dur * 0.5);
  const enter = t < t0 + fi ? quintic01((t - t0) / fi) : 1;
  const exit = t > t1 - fo ? quintic01((t1 - t) / fo) : 1;
  return enter * exit;
}

function enforceQuatContinuity(localQuats, frameCount, jointCount) {
  const stride = jointCount * 4;
  for (let f = 0; f < frameCount; f++) {
    const base = f * stride;
    for (let j = 0; j < jointCount; j++) {
      const o = base + j * 4;
      const w = localQuats[o], x = localQuats[o + 1], y = localQuats[o + 2], z = localQuats[o + 3];
      const l = Math.hypot(w, x, y, z) || 1;
      let nw = w / l, nx = x / l, ny = y / l, nz = z / l;
      if (f > 0) {
        const po = o - stride;
        const d = nw * localQuats[po] + nx * localQuats[po + 1] + ny * localQuats[po + 2] + nz * localQuats[po + 3];
        if (d < 0) { nw = -nw; nx = -nx; ny = -ny; nz = -nz; }
      }
      localQuats[o] = nw;
      localQuats[o + 1] = nx;
      localQuats[o + 2] = ny;
      localQuats[o + 3] = nz;
    }
  }
}

function makeIdentityQuatFrame(jointCount = HUMAN_RIG_JOINT_COUNT) {
  const q = new Array(jointCount);
  for (let i = 0; i < jointCount; i++) q[i] = [1, 0, 0, 0];
  return q;
}

function writeFrameQuats(dst, frameIndex, frameQuats, jointCount = HUMAN_RIG_JOINT_COUNT) {
  const base = frameIndex * jointCount * 4;
  for (let j = 0; j < jointCount; j++) {
    const q = qNorm(frameQuats[j]);
    const o = base + j * 4;
    dst[o] = q[0]; dst[o + 1] = q[1]; dst[o + 2] = q[2]; dst[o + 3] = q[3];
  }
}

function smooth1D(arr, passes = 2) {
  const n = arr.length;
  if (n < 3) return arr.slice();
  // Zero-phase 5-tap Gaussian kernel [1, 4, 6, 4, 1] / 16
  let cur = Float64Array.from(arr);
  let nxt = new Float64Array(n);
  for (let p = 0; p < passes; p++) {
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 2);
      const i1 = Math.max(0, i - 1);
      const i3 = Math.min(n - 1, i + 1);
      const i4 = Math.min(n - 1, i + 2);
      nxt[i] = (cur[i0] + 4 * cur[i1] + 6 * cur[i] + 4 * cur[i3] + cur[i4]) / 16;
    }
    const tmp = cur; cur = nxt; nxt = tmp;
  }
  return cur;
}

// ---------------------------------------------------------------------------
// 3. Skeleton & Forward Kinematics + Sole Points + Segment-Weighted CoM
// ---------------------------------------------------------------------------

export function createHumanRigSkeleton() {
  const bones = HUMAN_RIG_JOINTS.map((j) => ({
    name: j.name,
    parent: j.parent,
    restPose: [1, 0, 0, 0, j.offset[0], j.offset[1], j.offset[2]],
  }));
  return createSkeleton(bones);
}

function computeFKFromPose(rootPos, localQuats, baseOffset = 0, joints = HUMAN_RIG_JOINTS) {
  const n = joints.length;
  const worldPos = new Array(n);
  const worldRot = new Array(n);
  for (let i = 0; i < n; i++) {
    const j = joints[i];
    const o = baseOffset + i * 4;
    const q = [localQuats[o], localQuats[o + 1], localQuats[o + 2], localQuats[o + 3]];
    const rLocal = qToMat3(qNorm(q));
    if (j.parent < 0) {
      worldPos[i] = [rootPos[0], rootPos[1], rootPos[2]];
      worldRot[i] = rLocal;
    } else {
      const pPos = worldPos[j.parent];
      const pRot = worldRot[j.parent];
      const off = m3MulVec(pRot, j.offset);
      worldPos[i] = [pPos[0] + off[0], pPos[1] + off[1], pPos[2] + off[2]];
      worldRot[i] = m3Mul(pRot, rLocal);
    }
  }
  return { worldPos, worldRot };
}

function computeSolesFromFK(worldPos, worldRot) {
  const footSole = (fIdx, tIdx) => {
    const fy = -HUMAN_RIG_JOINTS[fIdx].restPos[1] + 0.002;
    const ty = -HUMAN_RIG_JOINTS[tIdx].restPos[1] + 0.002;
    const heel = v3Add(worldPos[fIdx], m3MulVec(worldRot[fIdx], [0, fy, -0.028]));
    const ball = v3Add(worldPos[tIdx], m3MulVec(worldRot[tIdx], [0, ty, 0.012]));
    const toe = v3Add(worldPos[tIdx], m3MulVec(worldRot[tIdx], [0, ty, 0.06]));
    return { heel, ball, toe };
  };
  const l = footSole(J.leftFoot, J.leftToes);
  const r = footSole(J.rightFoot, J.rightToes);
  return { lHeel: l.heel, lBall: l.ball, lToe: l.toe, rHeel: r.heel, rBall: r.ball, rToe: r.toe };
}

// Segment-weighted visual balance CoM (weights sum to exactly 1.000)
function computeComFromFK(worldPos, worldRot) {
  const pelvis = worldPos[J.hips];
  const shoulder = v3Scale(v3Add(worldPos[J.leftShoulder], worldPos[J.rightShoulder]), 0.5);
  const head = v3Add(worldPos[J.head], m3MulVec(worldRot[J.head], [0, 0.051, 0.021]));
  let cx = (0.55 * pelvis[0] + 0.45 * shoulder[0]) * 0.47 + 0.075 * head[0];
  let cy = (0.55 * pelvis[1] + 0.45 * shoulder[1]) * 0.47 + 0.075 * head[1];
  let cz = (0.55 * pelvis[2] + 0.45 * shoulder[2]) * 0.47 + 0.075 * head[2];
  const sides = [
    [J.leftHand, J.leftUpperLeg],
    [J.rightHand, J.rightUpperLeg],
  ];
  for (const [w, k] of sides) {
    const uA = v3Add(v3Scale(worldPos[w - 2], 0.57), v3Scale(worldPos[w - 1], 0.43));
    const fA = v3Add(v3Scale(worldPos[w - 1], 0.57), v3Scale(worldPos[w], 0.43));
    const hnd = v3Add(v3Scale(worldPos[w], 0.38), v3Scale(worldPos[w + 6], 0.62));
    const thigh = v3Add(v3Scale(worldPos[k], 0.58), v3Scale(worldPos[k + 1], 0.42));
    const shin = v3Add(v3Scale(worldPos[k + 1], 0.57), v3Scale(worldPos[k + 2], 0.43));
    const foot = v3Scale(v3Add(worldPos[k + 2], worldPos[k + 3]), 0.5);
    const leg = v3Add(v3Add(v3Scale(thigh, 0.66), v3Scale(shin, 0.27)), v3Scale(foot, 0.07));
    cx += 0.026 * uA[0] + 0.016 * fA[0] + 0.006 * hnd[0] + 0.1795 * leg[0];
    cy += 0.026 * uA[1] + 0.016 * fA[1] + 0.006 * hnd[1] + 0.1795 * leg[1];
    cz += 0.026 * uA[2] + 0.016 * fA[2] + 0.006 * hnd[2] + 0.1795 * leg[2];
  }
  return [cx, cy, cz];
}

export function evaluateHumanMotionFrame(clip, frameIndex) {
  if (!clip || !clip.rootPositions || !clip.localQuats) {
    throw new TypeError('Invalid motion clip');
  }
  const f = clamp(Math.round(frameIndex), 0, clip.frameCount - 1);
  const joints = clip.joints ?? HUMAN_RIG_JOINTS;
  const jc = clip.jointCount ?? joints.length;
  const r0 = f * 3;
  const rootPos = [clip.rootPositions[r0], clip.rootPositions[r0 + 1], clip.rootPositions[r0 + 2]];
  const { worldPos, worldRot } = computeFKFromPose(rootPos, clip.localQuats, f * jc * 4, joints);
  const isHuman51 = jc === HUMAN_RIG_JOINT_COUNT && !clip.joints;
  return {
    frameIndex: f,
    time: clip.fps > 0 ? f / clip.fps : 0,
    rootPos,
    worldPos,
    worldRot,
    soles: isHuman51 ? computeSolesFromFK(worldPos, worldRot) : null,
    com: isHuman51 ? computeComFromFK(worldPos, worldRot) : rootPos.slice(),
  };
}

// ---------------------------------------------------------------------------
// 4. Analytical 2-Bone IK, Hip-Ceiling Smoothing & Finger Presets
// ---------------------------------------------------------------------------

function solveLegChainIK(hipWorld, footTargetWorld, poleWorld, sideHintWorld, footWorldQuat, parentPelvisWorldQuat, side /* 'left'|'right' */) {
  const thIdx = side === 'left' ? J.leftUpperLeg : J.rightUpperLeg;
  const shIdx = side === 'left' ? J.leftLowerLeg : J.rightLowerLeg;
  const ftIdx = side === 'left' ? J.leftFoot : J.rightFoot;
  const restThDir = HUMAN_RIG_JOINTS[shIdx].offset;
  const restShDir = HUMAN_RIG_JOINTS[ftIdx].offset;
  const l1 = v3Len(restThDir);
  const l2 = v3Len(restShDir);

  const dVec = v3Sub(footTargetWorld, hipWorld);
  const rawD = v3Len(dVec);
  const d = clamp(rawD, Math.abs(l1 - l2) + 1e-4, l1 + l2 - 0.0025);
  const dir = v3Unit(dVec, [0, -1, 0]);
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

  const pProj = v3Sub(poleWorld, v3Scale(dir, v3Dot(poleWorld, dir)));
  const bend = v3Len(pProj) > 1e-6 ? v3Unit(pProj) : [0, 0, 1];
  const kneeWorld = v3Add(hipWorld, v3Add(v3Scale(dir, l1 * cosA), v3Scale(bend, l1 * sinA)));

  const uDir = v3Unit(v3Sub(kneeWorld, hipWorld), [0, -1, 0]);
  const lDir = v3Unit(v3Sub(footTargetWorld, kneeWorld), [0, -1, 0]);
  const restHint = [side === 'left' ? -1 : 1, 0, 0];

  const qThighWorld = qSwingBasis(restThDir, restHint, uDir, sideHintWorld);
  const qShinWorld = qSwingBasis(restShDir, restHint, lDir, sideHintWorld);

  const qThighLocal = qNorm(qMul(qConj(parentPelvisWorldQuat), qThighWorld));
  const qShinLocal = qNorm(qMul(qConj(qThighWorld), qShinWorld));
  const qFootLocal = qNorm(qMul(qConj(qShinWorld), footWorldQuat));

  return { thIdx, shIdx, ftIdx, qThighLocal, qShinLocal, qFootLocal, kneeWorld };
}

function solveArmChainIK(shoulderWorld, handTargetWorld, poleWorld, torsoWorldQuat, side /* 'left'|'right' */) {
  const uaIdx = side === 'left' ? J.leftUpperArm : J.rightUpperArm;
  const faIdx = side === 'left' ? J.leftLowerArm : J.rightLowerArm;
  const hdIdx = side === 'left' ? J.leftHand : J.rightHand;
  const restUa = HUMAN_RIG_JOINTS[faIdx].offset;
  const restFa = HUMAN_RIG_JOINTS[hdIdx].offset;
  const l1 = v3Len(restUa);
  const l2 = v3Len(restFa);

  const dVec = v3Sub(handTargetWorld, shoulderWorld);
  const rawD = v3Len(dVec);
  const d = clamp(rawD, Math.abs(l1 - l2) + 0.015, l1 + l2 - 0.006);
  const dir = v3Unit(dVec, [side === 'left' ? -1 : 1, -1, 0]);
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

  const pProj = v3Sub(poleWorld, v3Scale(dir, v3Dot(poleWorld, dir)));
  const bend = v3Len(pProj) > 1e-6 ? v3Unit(pProj) : [side === 'left' ? -1 : 1, -0.5, -0.5];
  const elbowWorld = v3Add(shoulderWorld, v3Add(v3Scale(dir, l1 * cosA), v3Scale(bend, l1 * sinA)));

  const uDir = v3Unit(v3Sub(elbowWorld, shoulderWorld));
  const lDir = v3Unit(v3Sub(handTargetWorld, elbowWorld));
  const restHint = [0, 0, 1];
  const curHint = m3MulVec(qToMat3(torsoWorldQuat), [0, 0, 1]);

  const qUaWorld = qSwingBasis(restUa, restHint, uDir, curHint);
  const qFaWorld = qSwingBasis(restFa, restHint, lDir, curHint);

  return {
    uaIdx,
    faIdx,
    qUaLocal: qNorm(qMul(qConj(torsoWorldQuat), qUaWorld)),
    qFaLocal: qNorm(qMul(qConj(qUaWorld), qFaWorld)),
    qFaWorld,
  };
}

function applyAttainableHipCeiling(pelvisYArr, pelvisPosArr, lFootArr, rFootArr, contactsL, contactsR, pelvisQuats, fps) {
  const n = pelvisYArr.length;
  const capped = Float64Array.from(pelvisYArr);
  for (let i = 0; i < n; i++) {
    const rPelvis = qToMat3(pelvisQuats[i]);
    const p = [pelvisPosArr[i * 3], capped[i], pelvisPosArr[i * 3 + 2]];
    let ceiling = capped[i];
    const checkSide = (footPos, hipIdx, planted) => {
      // Include trailing toe-off & approaching touchdown frames so the knee never snaps out of full lock
      if (!planted && footPos[1] > REST_FOOT_Y + 0.16) return;
      const hipOff = m3MulVec(rPelvis, HUMAN_RIG_JOINTS[hipIdx].offset);
      const hipX = p[0] + hipOff[0];
      const hipZ = p[2] + hipOff[2];
      const dx = footPos[0] - hipX;
      const dz = footPos[2] - hipZ;
      const horizSq = dx * dx + dz * dz;
      const maxR = LEG_MAX_REACH - 0.022;
      if (horizSq < maxR * maxR) {
        const cap = footPos[1] + Math.sqrt(Math.max(0.01, maxR * maxR - horizSq)) - hipOff[1];
        if (cap < ceiling) ceiling = cap;
      } else {
        const cap = footPos[1] + 0.1 - hipOff[1];
        if (cap < ceiling) ceiling = cap;
      }
    };
    checkSide(lFootArr[i], J.leftUpperLeg, contactsL[i]);
    checkSide(rFootArr[i], J.rightUpperLeg, contactsR[i]);
    capped[i] = Math.min(capped[i], ceiling);
  }
  // Erode dips across ±1 frame before zero-phase Gaussian smoothing so no sharp V-notch pops the knee
  const eroded = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = capped[Math.max(0, i - 1)];
    const b = capped[i];
    const c = capped[Math.min(n - 1, i + 1)];
    eroded[i] = Math.min(a, b, c);
  }
  const passes = fps >= 45 ? 4 : 3;
  const smoothed = smooth1D(eroded, passes);
  for (let i = 0; i < n; i++) {
    // Only clamp if smoothed exceeds physical hard ceiling (capped[i] + 0.018 m margin)
    pelvisYArr[i] = Math.min(smoothed[i], capped[i] + 0.018);
  }
}

// Hand poses expressed as curl degrees [prox, inter, dist] for index, middle, ring, little, thumb
const HAND_POSE_CURLS = {
  relaxed: { index: [14, 18, 12], middle: [18, 22, 14], ring: [22, 26, 16], little: [26, 28, 18], thumb: [8, 12, 10], spread: 2 },
  open: { index: [4, 5, 4], middle: [4, 5, 4], ring: [6, 8, 5], little: [8, 10, 6], thumb: [0, 4, 4], spread: 7 },
  point: { index: [2, 2, 2], middle: [68, 72, 42], ring: [74, 78, 46], little: [78, 82, 50], thumb: [35, 38, 22], spread: 1 },
  cup: { index: [28, 34, 24], middle: [30, 36, 26], ring: [32, 38, 26], little: [36, 40, 28], thumb: [18, 24, 18], spread: 3 },
  pinch: { index: [42, 48, 30], middle: [20, 24, 14], ring: [26, 30, 18], little: [30, 34, 20], thumb: [34, 28, 20], spread: 2 },
  beat: { index: [22, 26, 16], middle: [26, 30, 18], ring: [30, 34, 20], little: [34, 38, 22], thumb: [14, 18, 12], spread: 3 },
  fist: { index: [78, 84, 54], middle: [80, 86, 56], ring: [82, 86, 56], little: [84, 88, 58], thumb: [42, 46, 32], spread: 0 },
};

function applyFingerPose(frameQuats, side, poseName = 'relaxed', blend = 1.0) {
  const handBase = side === 'left' ? J.leftHand : J.rightHand;
  const sgn = side === 'left' ? -1 : 1; // curl toward +Z palm side for down-pointing hand
  const spec = HAND_POSE_CURLS[poseName] ?? HAND_POSE_CURLS.relaxed;
  const chains = ['index', 'middle', 'ring', 'little', 'thumb'];
  for (let f = 0; f < 5; f++) {
    const curls = spec[chains[f]];
    for (let k = 0; k < 3; k++) {
      const idx = handBase + 1 + f * 3 + k;
      const deg = curls[k] * blend;
      // Rotate fingers gently inward (+X/-Z combo matching natural palmar axis)
      let qF;
      if (f === 4) {
        qF = qFromEulerXYZDeg(deg * 0.45, -sgn * deg * 0.35, -sgn * deg * 0.65);
      } else {
        const splay = k === 0 ? (f - 1.5) * spec.spread * blend : 0;
        qF = qFromEulerXYZDeg(-splay * 0.6, 0, -sgn * deg);
      }
      frameQuats[idx] = qSlerp(frameQuats[idx], qF, clamp(blend, 0, 1));
    }
  }
}

// Preserves local finger orientation in the rotating palm frame (palm-carry contract).
export function applyPalmCarryDigits(frameQuats, side, deltaHandLocalQuat) {
  // In local-parent representation, rotating the hand joint naturally carries all 15 child digit
  // frames in world space. This helper enforces unit norm & slight sympathetic tendon lag.
  const handBase = side === 'left' ? J.leftHand : J.rightHand;
  const tilt = deltaHandLocalQuat ? qAngleDeg(deltaHandLocalQuat, [1, 0, 0, 0]) : 0;
  const microCurl = clamp(tilt * 0.04, 0, 4);
  const sgn = side === 'left' ? -1 : 1;
  for (let f = 0; f < 4; f++) {
    const idx = handBase + 1 + f * 3;
    const qBase = frameQuats[idx];
    const qTendon = qFromAxisAngle([0, 0, 1], -sgn * microCurl * DEG);
    frameQuats[idx] = qNorm(qMul(qBase, qTendon));
  }
}

// ---------------------------------------------------------------------------
// 5. Discourse-Aware Conversational Hand Gesture Planner
// ---------------------------------------------------------------------------

const PURPOSE_TO_FORM = Object.freeze({
  inform: 'palm',
  quiet: 'hold',
  reason: 'landmark',
  ask: 'palm',
  offer: 'palm',
  contrast: 'extent',
  correct: 'point',
  emphasize: 'beat',
  repair: 'handle',
  confirm: 'beat',
  search: 'path',
});

const FORM_SPECS = Object.freeze({
  point: { handPose: 'point', off: [0.16, 0.24, 0.36], elbowOut: 0.22, wristDeg: [0, 10, 0] },
  extent: { handPose: 'open', off: [0.34, 0.16, 0.28], elbowOut: 0.28, wristDeg: [8, 0, 0] },
  palm: { handPose: 'open', off: [0.22, 0.12, 0.30], elbowOut: 0.24, wristDeg: [-18, 12, -16] },
  handle: { handPose: 'cup', off: [0.14, 0.18, 0.29], elbowOut: 0.20, wristDeg: [12, 8, -10] },
  path: { handPose: 'open', off: [0.28, 0.19, 0.30], elbowOut: 0.25, wristDeg: [0, -14, 10] },
  landmark: { handPose: 'pinch', off: [0.20, 0.20, 0.27], elbowOut: 0.20, wristDeg: [-8, 6, 8] },
  beat: { handPose: 'beat', off: [0.18, 0.10, 0.26], elbowOut: 0.18, wristDeg: [-10, 0, 0] },
  hold: { handPose: 'relaxed', off: [0.18, -0.02, 0.22], elbowOut: 0.14, wristDeg: [0, 0, 0] },
});

export function planConversationalGestures(events = [], opts = {}) {
  const recovery = Number.isFinite(opts.recoverySec) ? opts.recoverySec : 0.18;
  const busy = { left: [], right: [] };
  const addBusy = (side, t0, t1) => {
    if (side === 'both') {
      busy.left.push([t0 - recovery, t1 + recovery]);
      busy.right.push([t0 - recovery, t1 + recovery]);
    } else if (side === 'left' || side === 'right') {
      busy[side].push([t0 - recovery, t1 + recovery]);
    }
  };
  const isFree = (side, t0, t1) => busy[side].every(([a, b]) => t1 <= a || t0 >= b);

  // 1. Reserve explicit arm / wave / arm-rotate events first
  for (const ev of events) {
    const t0 = Number(ev.at ?? 0);
    const dur = Math.max(0.1, Number(ev.duration ?? 0.8));
    const t1 = t0 + dur;
    if (ev.type === 'wave' || ev.type === 'arm') {
      addBusy(ev.side === 'left' || ev.side === 'both' ? ev.side : 'right', t0, t1);
    } else if (ev.type === 'rotate' && typeof ev.joint === 'string') {
      if (ev.joint.startsWith('left') && (ev.joint.includes('Arm') || ev.joint.includes('Hand') || ev.joint.includes('Shoulder'))) {
        addBusy('left', t0, t1);
      } else if (ev.joint.startsWith('right') && (ev.joint.includes('Arm') || ev.joint.includes('Hand') || ev.joint.includes('Shoulder'))) {
        addBusy('right', t0, t1);
      }
    }
  }

  // 2. Schedule conversational gesture events in chronological order
  const gestures = events
    .filter((e) => e.type === 'gesture')
    .map((e, i) => ({ ev: e, idx: i, t0: Number(e.at ?? 0), t1: Number(e.at ?? 0) + Math.max(0.2, Number(e.duration ?? 1.0)) }))
    .sort((a, b) => a.t0 - b.t0 || a.idx - b.idx);

  const planned = [];
  const skipped = [];
  let altSide = 'right';

  for (const g of gestures) {
    const ev = g.ev;
    const purpose = GESTURE_PURPOSES.includes(ev.purpose) ? ev.purpose : 'inform';
    const reqForm = GESTURE_FORMS.includes(ev.form) ? ev.form : 'auto';
    const resolvedForm = reqForm === 'auto' ? (PURPOSE_TO_FORM[purpose] ?? 'palm') : reqForm;
    const reqSide = ev.side ?? (resolvedForm === 'extent' || purpose === 'contrast' || purpose === 'offer' ? 'both' : 'auto');

    let chosenSide = null;
    if (reqSide === 'both') {
      if (isFree('left', g.t0, g.t1) && isFree('right', g.t0, g.t1)) chosenSide = 'both';
      else if (isFree('right', g.t0, g.t1)) chosenSide = 'right';
      else if (isFree('left', g.t0, g.t1)) chosenSide = 'left';
    } else if (reqSide === 'left' || reqSide === 'right') {
      if (isFree(reqSide, g.t0, g.t1)) chosenSide = reqSide;
    } else {
      const other = altSide === 'right' ? 'left' : 'right';
      if (isFree(altSide, g.t0, g.t1)) chosenSide = altSide;
      else if (isFree(other, g.t0, g.t1)) chosenSide = other;
      altSide = other;
    }

    if (!chosenSide) {
      skipped.push({ index: g.idx, at: g.t0, endAt: g.t1, form: resolvedForm, purpose, reason: 'requested hand reserved' });
      continue;
    }

    addBusy(chosenSide, g.t0, g.t1);
    const spec = FORM_SPECS[resolvedForm] ?? FORM_SPECS.palm;
    planned.push({
      index: g.idx,
      at: g.t0,
      endAt: g.t1,
      duration: g.t1 - g.t0,
      fadeIn: Number(ev.fadeIn ?? Math.min(0.28, (g.t1 - g.t0) * 0.3)),
      fadeOut: Number(ev.fadeOut ?? Math.min(0.32, (g.t1 - g.t0) * 0.35)),
      side: chosenSide,
      purpose,
      requestedForm: reqForm,
      resolvedForm,
      emphasis: clamp(Number(ev.emphasis ?? 1), 0.25, 1.8),
      handPose: spec.handPose,
      offset: spec.off,
      elbowOut: spec.elbowOut,
      wristDeg: spec.wristDeg,
    });
  }

  return { planned, skipped };
}

// ---------------------------------------------------------------------------
// 6. Curved-Path Multi-Pace Locomotion Controller
// ---------------------------------------------------------------------------

const PACE_SPEEDS = Object.freeze({
  walk: 1.25,
  jog: 2.35,
  run: 3.4,
  sprint: 4.9,
});

function buildCurvedPath(duration, fps, startSpeed, endSpeed, turnDeg, startPos, startYawDeg) {
  const frameCount = Math.max(2, Math.round(duration * fps) + 1);
  const dt = duration / (frameCount - 1);
  const posX = new Float64Array(frameCount);
  const posZ = new Float64Array(frameCount);
  const yaw = new Float64Array(frameCount);
  const speed = new Float64Array(frameCount);
  const omega = new Float64Array(frameCount);
  const arc = new Float64Array(frameCount);

  const yaw0 = startYawDeg * DEG;
  const totalTurn = turnDeg * DEG;
  posX[0] = startPos[0];
  posZ[0] = startPos[2];
  yaw[0] = yaw0;

  for (let i = 0; i < frameCount; i++) {
    const u = i / (frameCount - 1);
    const sBlend = quintic01(u);
    speed[i] = startSpeed + (endSpeed - startSpeed) * sBlend;
    // Smooth bell-shaped turn rate integrating to totalTurn
    const turnShape = Math.sin(Math.PI * u);
    omega[i] = totalTurn * (Math.PI * 0.5 / Math.max(1e-4, duration)) * turnShape;
    if (i > 0) {
      yaw[i] = yaw[i - 1] + 0.5 * (omega[i - 1] + omega[i]) * dt;
      const vMid = 0.5 * (speed[i - 1] + speed[i]);
      const yMid = 0.5 * (yaw[i - 1] + yaw[i]);
      posX[i] = posX[i - 1] + Math.sin(yMid) * vMid * dt;
      posZ[i] = posZ[i - 1] + Math.cos(yMid) * vMid * dt;
      arc[i] = arc[i - 1] + vMid * dt;
    }
  }
  return { frameCount, dt, posX, posZ, yaw, speed, omega, arc };
}

function stepLengthForSpeed(v) {
  return clamp(0.42 + 0.14 * v, 0.44, 1.05);
}

function dutyFactorForSpeed(v) {
  // Exact physical stance fraction so 2 * duty * stepLen <= ~0.62 m (comfortably inside leg reach)
  // walk ~0.56 (double-support), jog ~0.42, run ~0.34, sprint ~0.28 (real flight phase!)
  const sl = stepLengthForSpeed(v);
  return clamp(0.30 / sl, 0.27, 0.56);
}

export function generateCurvedLocomotion(opts = {}) {
  const pace = PACE_SPEEDS[opts.pace] !== undefined ? opts.pace : 'walk';
  const startSpeed = Math.max(0.25, Number(opts.speed ?? PACE_SPEEDS[pace]));
  const endSpeed = Math.max(0.25, Number(opts.endSpeed ?? startSpeed));
  const turnDeg = Number(opts.turnDeg ?? 0);
  const duration = Math.max(0.5, Number(opts.duration ?? 3.0));
  const defaultFps = Math.max(startSpeed, endSpeed) > 2.6 ? 60 : 30;
  const fps = clamp(Math.round(Number(opts.fps ?? defaultFps)), 12, 120);
  const startPos = Array.isArray(opts.startPos) ? opts.startPos : [0, 0, 0];
  const startYawDeg = Number(opts.startYawDeg ?? 0);

  const path = buildCurvedPath(duration, fps, startSpeed, endSpeed, turnDeg, startPos, startYawDeg);
  const { frameCount, dt, posX, posZ, yaw, speed, omega, arc } = path;

  // Build continuous stride phase phi(t): each integer unit = 1 step (0.5 cycle)
  const phi = new Float64Array(frameCount);
  for (let i = 1; i < frameCount; i++) {
    const vMid = 0.5 * (speed[i - 1] + speed[i]);
    const sl = stepLengthForSpeed(vMid);
    phi[i] = phi[i - 1] + (vMid * dt) / sl;
  }

  // Helper to evaluate path point at arbitrary continuous arc position (linear lookup)
  const sampleAtArc = (sTarget) => {
    if (sTarget <= 0) {
      return { x: posX[0] + Math.sin(yaw[0]) * sTarget, z: posZ[0] + Math.cos(yaw[0]) * sTarget, yaw: yaw[0] };
    }
    const maxS = arc[frameCount - 1];
    if (sTarget >= maxS) {
      const ds = sTarget - maxS;
      const yf = yaw[frameCount - 1];
      return { x: posX[frameCount - 1] + Math.sin(yf) * ds, z: posZ[frameCount - 1] + Math.cos(yf) * ds, yaw: yf };
    }
    let lo = 0, hi = frameCount - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (arc[mid] <= sTarget) lo = mid; else hi = mid;
    }
    const span = Math.max(1e-9, arc[hi] - arc[lo]);
    const u = (sTarget - arc[lo]) / span;
    return {
      x: posX[lo] + (posX[hi] - posX[lo]) * u,
      z: posZ[lo] + (posZ[hi] - posZ[lo]) * u,
      yaw: yaw[lo] + (yaw[hi] - yaw[lo]) * u,
    };
  };

  // Compute exact pinned stance anchors per cycle centered under the hip at mid-stance
  const footLat = 0.088;
  const maxStep = Math.ceil(phi[frameCount - 1]) + 2;
  const anchorAt = (stepIdx, sideSign /* -1 left, +1 right */) => {
    let arcVal = 0;
    if (stepIdx <= 0) arcVal = stepIdx * stepLengthForSpeed(startSpeed);
    else if (stepIdx >= phi[frameCount - 1]) {
      arcVal = arc[frameCount - 1] + (stepIdx - phi[frameCount - 1]) * stepLengthForSpeed(endSpeed);
    } else {
      let lo = 0, hi = frameCount - 1;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (phi[mid] <= stepIdx) lo = mid; else hi = mid;
      }
      const span = Math.max(1e-9, phi[hi] - phi[lo]);
      const u = (stepIdx - phi[lo]) / span;
      arcVal = arc[lo] + (arc[hi] - arc[lo]) * u;
    }
    const pt = sampleAtArc(arcVal);
    return {
      x: pt.x + Math.cos(pt.yaw) * (sideSign * footLat),
      y: REST_FOOT_Y,
      z: pt.z - Math.sin(pt.yaw) * (sideSign * footLat),
      yaw: pt.yaw,
    };
  };

  const lFootArr = new Array(frameCount);
  const rFootArr = new Array(frameCount);
  const lYawArr = new Float64Array(frameCount);
  const rYawArr = new Float64Array(frameCount);
  const contactsL = new Uint8Array(frameCount);
  const contactsR = new Uint8Array(frameCount);
  const pelvisPosArr = new Float64Array(frameCount * 3);
  const pelvisYArr = new Float64Array(frameCount);
  const pelvisQuats = new Array(frameCount);

  const avgSpeed = 0.5 * (startSpeed + endSpeed);
  const stepLift = clamp(0.055 + 0.018 * avgSpeed, 0.055, 0.135);
  const avgDuty = dutyFactorForSpeed(avgSpeed) * 2; // half-cycle units, fixed across cycle to avoid discontinuous jumps

  const footTarget = (i, sideSign, phaseOffset) => {
    const ph = phi[i] + phaseOffset;
    const cycle = Math.floor(ph / 2);
    const local = ph - cycle * 2;
    const midOff = avgDuty * 0.5;
    const aCur = anchorAt(cycle * 2 - phaseOffset + midOff, sideSign);
    const aNext = anchorAt((cycle + 1) * 2 - phaseOffset + midOff, sideSign);

    if (local < avgDuty) {
      return { x: aCur.x, y: REST_FOOT_Y, z: aCur.z, yaw: aCur.yaw, planted: 1 };
    }
    const u = clamp((local - avgDuty) / Math.max(1e-4, 2 - avgDuty), 0, 1);
    const s = quintic01(u);
    const su = Math.sin(Math.PI * u);
    const lift = stepLift * su * su;
    return {
      x: aCur.x + (aNext.x - aCur.x) * s,
      y: REST_FOOT_Y + lift,
      z: aCur.z + (aNext.z - aCur.z) * s,
      yaw: aCur.yaw + (aNext.yaw - aCur.yaw) * s,
      planted: 0,
    };
  };

  for (let i = 0; i < frameCount; i++) {
    const v = speed[i];
    const w = omega[i];
    const lf = footTarget(i, -1, 0);
    const rf = footTarget(i, 1, 1);
    lFootArr[i] = [lf.x, lf.y, lf.z];
    rFootArr[i] = [rf.x, rf.y, rf.z];
    lYawArr[i] = lf.yaw;
    rYawArr[i] = rf.yaw;
    contactsL[i] = lf.planted;
    contactsR[i] = rf.planted;

    // Centripetal inward bank lean so CoM lines up with effective gravity vector
    const bankRad = Math.atan(clamp((v * w) / GRAVITY, -0.35, 0.35));
    const latOffset = clamp(-bankRad * 0.14, -0.055, 0.055);
    const sway = Math.sin(Math.PI * phi[i]) * clamp(0.016 - 0.002 * v, 0.006, 0.016);

    const rx = Math.cos(yaw[i]);
    const rz = -Math.sin(yaw[i]);
    pelvisPosArr[i * 3] = posX[i] + rx * (sway + latOffset);
    pelvisPosArr[i * 3 + 2] = posZ[i] + rz * (sway + latOffset);

    // Acceleration-bounded double-frequency bounce (guarantees fall < 1.3 g and load < 2.5 BW at any speed)
    const stepFreq = v / stepLengthForSpeed(v);
    const omegaY = 2 * Math.PI * stepFreq;
    const bounceAmp = Math.min(0.014, (0.72 * GRAVITY) / Math.max(1.0, omegaY * omegaY));
    const crouch = clamp(0.048 + 0.012 * v, 0.05, 0.105);
    const bounce = bounceAmp * Math.cos(2 * Math.PI * phi[i] - Math.PI * 0.5);
    pelvisYArr[i] = REST_HIP_Y - crouch + bounce;

    const hipTwistDeg = Math.sin(Math.PI * phi[i]) * clamp(4.5 + v * 1.4, 4.5, 10.5);
    const forwardLeanDeg = clamp(v * 2.1, 2.0, 12.5);
    const hipDropDeg = Math.sin(Math.PI * phi[i]) * clamp(1.8 + 0.4 * v, 1.8, 3.8);
    // Right-handed +Y up, +Z forward: bank into turn rotates around Z
    const bankDeg = -bankRad * RAD * 0.55;
    pelvisQuats[i] = qFromEulerYZXDeg(forwardLeanDeg * 0.45, yaw[i] * RAD + hipTwistDeg, hipDropDeg + bankDeg);
  }

  // Smooth pelvis horizontal path lightly & enforce attainable hip ceiling so IK never locks out
  applyAttainableHipCeiling(pelvisYArr, pelvisPosArr, lFootArr, rFootArr, contactsL, contactsR, pelvisQuats, fps);

  const rootPositions = new Float64Array(frameCount * 3);
  const localQuats = new Float64Array(frameCount * HUMAN_RIG_JOINT_COUNT * 4);
  const contacts = new Uint8Array(frameCount * 2);

  for (let i = 0; i < frameCount; i++) {
    const t = i * dt;
    const v = speed[i];
    const w = omega[i];
    const px = pelvisPosArr[i * 3];
    const py = pelvisYArr[i];
    const pz = pelvisPosArr[i * 3 + 2];
    rootPositions[i * 3] = px;
    rootPositions[i * 3 + 1] = py;
    rootPositions[i * 3 + 2] = pz;
    contacts[i * 2] = contactsL[i];
    contacts[i * 2 + 1] = contactsR[i];

    const fq = makeIdentityQuatFrame(HUMAN_RIG_JOINT_COUNT);
    const qPelvis = pelvisQuats[i];
    fq[J.hips] = qPelvis;

    // Coupled counter-rotation across spine, chest, neck, and gaze-stabilized head
    const hipTwistDeg = Math.sin(Math.PI * phi[i]) * clamp(4.5 + v * 1.4, 4.5, 10.5);
    const fwdLean = clamp(v * 2.1, 2.0, 12.5);
    const lookAheadYawDeg = clamp(w * RAD * 0.25, -18, 18);
    const bankDeg = -Math.atan(clamp((v * w) / GRAVITY, -0.35, 0.35)) * RAD * 0.32;
    fq[J.spine] = qFromEulerYZXDeg(fwdLean * 0.32, -hipTwistDeg * 0.72, bankDeg * 0.55);
    fq[J.chest] = qFromEulerYZXDeg(fwdLean * 0.25 + 1.0 * Math.sin(2 * Math.PI * 0.32 * t), -hipTwistDeg * 0.85, bankDeg * 0.45);
    fq[J.neck] = qFromEulerYZXDeg(-fwdLean * 0.35, hipTwistDeg * 0.32 + lookAheadYawDeg * 0.4, -bankDeg * 0.35);
    fq[J.head] = qFromEulerYZXDeg(-fwdLean * 0.35, hipTwistDeg * 0.25 + lookAheadYawDeg * 0.6, -bankDeg * 0.35);

    // Anti-phase arm swing with speed-scaled elbow flex
    const armAmp = clamp(14 + v * 9.5, 14, 52);
    const armSwingL = -Math.sin(Math.PI * phi[i]) * armAmp;
    const armSwingR = Math.sin(Math.PI * phi[i]) * armAmp;
    const baseElbow = clamp(16 + v * 16.5, 16, 86);
    const abduct = clamp(6 + v * 1.1, 6, 12);

    const cupBlend = quintic01((v - 2.2) / 0.8);
    fq[J.leftShoulder] = qFromEulerYZXDeg(0, -armSwingL * 0.08, 2.5);
    fq[J.leftUpperArm] = qFromEulerYZXDeg(armSwingL, 0, -abduct);
    fq[J.leftLowerArm] = qFromEulerYZXDeg(-clamp(baseElbow + Math.max(0, -armSwingL) * 0.35, 10, 105), 0, 0);
    fq[J.leftHand] = qFromEulerYZXDeg(0, -10, 6);
    applyFingerPose(fq, 'left', 'relaxed', 1);
    if (cupBlend > 1e-4) applyFingerPose(fq, 'left', 'cup', cupBlend);

    fq[J.rightShoulder] = qFromEulerYZXDeg(0, -armSwingR * 0.08, -2.5);
    fq[J.rightUpperArm] = qFromEulerYZXDeg(armSwingR, 0, abduct);
    fq[J.rightLowerArm] = qFromEulerYZXDeg(-clamp(baseElbow + Math.max(0, -armSwingR) * 0.35, 10, 105), 0, 0);
    fq[J.rightHand] = qFromEulerYZXDeg(0, 10, -6);
    applyFingerPose(fq, 'right', 'relaxed', 1);
    if (cupBlend > 1e-4) applyFingerPose(fq, 'right', 'cup', cupBlend);

    // Exact 2-bone analytical leg IK onto world-pinned stance feet
    const rPelvis = qToMat3(qPelvis);
    const pRoot = [px, py, pz];
    const poleDir = m3MulVec(qToMat3(qFromAxisAngle([0, 1, 0], yaw[i])), [0, 0, 1]);

    const hipLWorld = v3Add(pRoot, m3MulVec(rPelvis, HUMAN_RIG_JOINTS[J.leftUpperLeg].offset));
    const sideHintL = m3MulVec(qToMat3(qFromAxisAngle([0, 1, 0], lYawArr[i])), [-1, 0, 0]);
    const qFootL = qFromAxisAngle([0, 1, 0], lYawArr[i]);
    const ikL = solveLegChainIK(hipLWorld, lFootArr[i], poleDir, sideHintL, qFootL, qPelvis, 'left');
    fq[ikL.thIdx] = ikL.qThighLocal;
    fq[ikL.shIdx] = ikL.qShinLocal;
    fq[ikL.ftIdx] = ikL.qFootLocal;

    const hipRWorld = v3Add(pRoot, m3MulVec(rPelvis, HUMAN_RIG_JOINTS[J.rightUpperLeg].offset));
    const sideHintR = m3MulVec(qToMat3(qFromAxisAngle([0, 1, 0], rYawArr[i])), [1, 0, 0]);
    const qFootR = qFromAxisAngle([0, 1, 0], rYawArr[i]);
    const ikR = solveLegChainIK(hipRWorld, rFootArr[i], poleDir, sideHintR, qFootR, qPelvis, 'right');
    fq[ikR.thIdx] = ikR.qThighLocal;
    fq[ikR.shIdx] = ikR.qShinLocal;
    fq[ikR.ftIdx] = ikR.qFootLocal;

    writeFrameQuats(localQuats, i, fq, HUMAN_RIG_JOINT_COUNT);
  }

  enforceQuatContinuity(localQuats, frameCount, HUMAN_RIG_JOINT_COUNT);
  void maxStep;

  return {
    schema: 'vaektor.human-motion.v1',
    coordSpace: 'ajian',
    fps,
    duration,
    frameCount,
    jointCount: HUMAN_RIG_JOINT_COUNT,
    rootPositions,
    localQuats,
    contacts,
    props: {},
    meta: {
      generator: 'generateCurvedLocomotion',
      pace,
      startSpeed,
      endSpeed,
      turnDeg,
      arcLengthM: Number(arc[frameCount - 1].toFixed(4)),
    },
  };
}

// ---------------------------------------------------------------------------
// 7. Declarative Timed Motor-Envelope Choreographer
// ---------------------------------------------------------------------------

export function compileMotionScene(spec = {}) {
  const duration = Math.max(0.5, Number(spec.duration ?? 4.0));
  const fps = clamp(Math.round(Number(spec.fps ?? 30)), 12, 120);
  const events = Array.isArray(spec.events) ? spec.events : [];
  const props = spec.props && typeof spec.props === 'object' ? spec.props : {};
  const frameCount = Math.max(2, Math.round(duration * fps) + 1);
  const dt = duration / (frameCount - 1);

  const gesturePlan = planConversationalGestures(events);
  const walkEvents = events.filter((e) => e.type === 'walk');

  // If a walk event covers part of the scene, sample a seamless curved walk sub-clip
  const activeWalkClip = walkEvents.length > 0
    ? (() => {
        const w = walkEvents[0];
        const steps = Math.max(2, Number(w.steps ?? 4));
        const stride = Math.max(0.35, Number(w.stride ?? 0.56));
        const wDur = Math.max(0.6, Number(w.duration ?? steps * 0.52));
        const wSpeed = clamp((steps * stride) / wDur, 0.55, 2.0);
        return {
          at: Number(w.at ?? 0),
          endAt: Number(w.at ?? 0) + wDur,
          duration: wDur,
          clip: generateCurvedLocomotion({
            pace: wSpeed > 1.8 ? 'jog' : 'walk',
            speed: wSpeed,
            endSpeed: wSpeed,
            turnDeg: Number(w.turnDeg ?? 0),
            duration: wDur,
            fps,
          }),
        };
      })()
    : null;

  const rootPositions = new Float64Array(frameCount * 3);
  const localQuats = new Float64Array(frameCount * HUMAN_RIG_JOINT_COUNT * 4);
  const contacts = new Uint8Array(frameCount * 2);

  // First pass: accumulate pelvis targets & foot lock positions
  const pelvisPosArr = new Float64Array(frameCount * 3);
  const pelvisYArr = new Float64Array(frameCount);
  const pelvisQuats = new Array(frameCount);
  const lFootArr = new Array(frameCount);
  const rFootArr = new Array(frameCount);
  const lYawArr = new Float64Array(frameCount);
  const rYawArr = new Float64Array(frameCount);
  const contactsL = new Uint8Array(frameCount);
  const contactsR = new Uint8Array(frameCount);

  const standLFoot = [HUMAN_RIG_JOINTS[J.leftFoot].restPos[0], REST_FOOT_Y, HUMAN_RIG_JOINTS[J.leftFoot].restPos[2]];
  const standRFoot = [HUMAN_RIG_JOINTS[J.rightFoot].restPos[0], REST_FOOT_Y, HUMAN_RIG_JOINTS[J.rightFoot].restPos[2]];

  const frameStates = new Array(frameCount);

  for (let i = 0; i < frameCount; i++) {
    const t = i * dt;
    let shiftX = 0;
    let squatDepth = 0;
    let bowDeg = 0;
    let lookYaw = 0, lookPitch = 0;
    let neckYaw = 0, neckPitch = 0;
    let chestYaw = 0, chestPitch = 0;
    let nodPitch = 0, shakeYaw = 0;

    for (const ev of events) {
      const t0 = Number(ev.at ?? 0);
      const dur = Math.max(0.15, Number(ev.duration ?? 1.0));
      const t1 = t0 + dur;
      const fi = Number(ev.fadeIn ?? Math.min(0.32, dur * 0.35));
      const fo = Number(ev.fadeOut ?? Math.min(0.35, dur * 0.35));

      if (ev.type === 'look') {
        const yaw = Number(ev.yawDeg ?? 0);
        const pitch = Number(ev.pitchDeg ?? 0);
        // Eye/head lead (0 s), neck follow (+0.04 s), chest lag (+0.09 s)
        const gHead = quinticGate(t, t0, t1, fi, fo);
        const gNeck = quinticGate(t, t0 + 0.04, t1 + 0.04, fi, fo);
        const gChest = quinticGate(t, t0 + 0.09, t1 + 0.09, fi, fo);
        lookYaw += yaw * 0.52 * gHead;
        lookPitch += pitch * 0.55 * gHead;
        neckYaw += yaw * 0.28 * gNeck;
        neckPitch += pitch * 0.25 * gNeck;
        chestYaw += yaw * 0.20 * gChest;
        chestPitch += pitch * 0.20 * gChest;
      } else if (ev.type === 'nod') {
        const g = quinticGate(t, t0, t1, Math.min(0.18, fi), Math.min(0.2, fo));
        const cycles = Number(ev.cycles ?? 2);
        const deg = Number(ev.deg ?? 14);
        const w = Math.sin(((t - t0) / dur) * cycles * Math.PI * 2);
        nodPitch += deg * w * g;
      } else if (ev.type === 'shake') {
        const g = quinticGate(t, t0, t1, Math.min(0.18, fi), Math.min(0.2, fo));
        const cycles = Number(ev.cycles ?? 2);
        const deg = Number(ev.deg ?? 18);
        const w = Math.sin(((t - t0) / dur) * cycles * Math.PI * 2);
        shakeYaw += deg * w * g;
      } else if (ev.type === 'bow') {
        const g = quinticGate(t, t0, t1, Number(ev.fadeIn ?? Math.min(0.55, dur * 0.42)), Number(ev.fadeOut ?? Math.min(0.55, dur * 0.42)));
        bowDeg += Number(ev.deg ?? 26) * g;
      } else if (ev.type === 'shift') {
        const g = quinticGate(t, t0, t1, Math.min(0.35, dur * 0.4), Math.min(0.35, dur * 0.4));
        shiftX += clamp(Number(ev.x ?? 0.05), -0.075, 0.075) * g;
      } else if (ev.type === 'squat') {
        const g = quinticGate(t, t0, t1, Number(ev.fadeIn ?? Math.min(0.65, dur * 0.44)), Number(ev.fadeOut ?? Math.min(0.65, dur * 0.44)));
        squatDepth += clamp(Number(ev.depth ?? 0.24), 0, 0.38) * g;
      }
    }

    // Subtle alive breathing + standing micro-sway
    const breath = Math.sin(2 * Math.PI * 0.24 * t);
    const microSway = Math.sin(2 * Math.PI * 0.13 * t) * 0.004;

    // Counterbalance bow & squat horizontally so ZMP stays squarely inside sole support polygon
    const bowRad = bowDeg * DEG;
    const pelvisZ = -0.068 * Math.sin(bowRad) - 0.03 * squatDepth;
    const pelvisX = clamp(shiftX + microSway, -0.075, 0.075);
    const pelvisY = REST_HIP_Y - 0.015 - squatDepth - 0.012 * Math.abs(Math.sin(bowRad));
    const pelvisTiltZ = clamp(shiftX * 48, -4.5, 4.5);

    pelvisPosArr[i * 3] = pelvisX;
    pelvisPosArr[i * 3 + 2] = pelvisZ;
    pelvisYArr[i] = pelvisY;
    pelvisQuats[i] = qFromEulerYZXDeg(bowDeg * 0.12 + squatDepth * 26, 0, pelvisTiltZ);

    lFootArr[i] = standLFoot.slice();
    rFootArr[i] = standRFoot.slice();
    lYawArr[i] = 0;
    rYawArr[i] = 0;
    contactsL[i] = 1;
    contactsR[i] = 1;

    frameStates[i] = {
      t, breath, shiftX, squatDepth, bowDeg,
      lookYaw, lookPitch, neckYaw, neckPitch, chestYaw, chestPitch, nodPitch, shakeYaw,
      pelvisTiltZ,
    };
  }

  applyAttainableHipCeiling(pelvisYArr, pelvisPosArr, lFootArr, rFootArr, contactsL, contactsR, pelvisQuats, fps);

  // Second pass: assemble full 51-joint hierarchy with FK/IK, waves, arms, gestures & palm-carry
  for (let i = 0; i < frameCount; i++) {
    const st = frameStates[i];
    const t = st.t;

    // Check if inside an active walk event
    if (activeWalkClip && t >= activeWalkClip.at && t <= activeWalkClip.endAt) {
      const wf = clamp(Math.round(((t - activeWalkClip.at) / activeWalkClip.duration) * (activeWalkClip.clip.frameCount - 1)), 0, activeWalkClip.clip.frameCount - 1);
      const wc = activeWalkClip.clip;
      rootPositions.set(wc.rootPositions.subarray(wf * 3, wf * 3 + 3), i * 3);
      localQuats.set(wc.localQuats.subarray(wf * HUMAN_RIG_JOINT_COUNT * 4, (wf + 1) * HUMAN_RIG_JOINT_COUNT * 4), i * HUMAN_RIG_JOINT_COUNT * 4);
      contacts[i * 2] = wc.contacts[wf * 2];
      contacts[i * 2 + 1] = wc.contacts[wf * 2 + 1];
      continue;
    }

    const px = pelvisPosArr[i * 3];
    const py = pelvisYArr[i];
    const pz = pelvisPosArr[i * 3 + 2];
    rootPositions[i * 3] = px;
    rootPositions[i * 3 + 1] = py;
    rootPositions[i * 3 + 2] = pz;
    contacts[i * 2] = 1;
    contacts[i * 2 + 1] = 1;

    const fq = makeIdentityQuatFrame(HUMAN_RIG_JOINT_COUNT);
    const qPelvis = pelvisQuats[i];
    fq[J.hips] = qPelvis;

    // Spine, chest, neck, head with breath, counter-tilt, eye-lead & bow counterbalance
    const spinePitch = st.bowDeg * 0.44 + st.squatDepth * 30;
    const chestPitch = st.bowDeg * 0.44 + st.chestPitch + st.breath * 1.1;
    fq[J.spine] = qFromEulerYZXDeg(spinePitch, st.chestYaw * 0.35, -st.pelvisTiltZ * 0.65);
    fq[J.chest] = qFromEulerYZXDeg(chestPitch, st.chestYaw * 0.65, -st.pelvisTiltZ * 0.45);
    fq[J.neck] = qFromEulerYZXDeg(st.neckPitch + st.nodPitch * 0.32 - st.bowDeg * 0.14 - st.squatDepth * 22, st.neckYaw + st.shakeYaw * 0.25, 0);
    fq[J.head] = qFromEulerYZXDeg(st.lookPitch + st.nodPitch * 0.68 - st.bowDeg * 0.14 - st.squatDepth * 20, st.lookYaw + st.shakeYaw * 0.75, 0);

    // Relaxed neutral arms (slightly away from thighs with soft elbow bend)
    const shBreath = st.breath * 0.55;
    fq[J.leftShoulder] = qFromEulerYZXDeg(0, 0, shBreath);
    fq[J.leftUpperArm] = qFromEulerYZXDeg(3, 0, -6);
    fq[J.leftLowerArm] = qFromEulerYZXDeg(-12, 0, 0);
    fq[J.leftHand] = qFromEulerYZXDeg(0, -6, 4);
    applyFingerPose(fq, 'left', 'relaxed', 1);

    fq[J.rightShoulder] = qFromEulerYZXDeg(0, 0, -shBreath);
    fq[J.rightUpperArm] = qFromEulerYZXDeg(3, 0, 6);
    fq[J.rightLowerArm] = qFromEulerYZXDeg(-12, 0, 0);
    fq[J.rightHand] = qFromEulerYZXDeg(0, 6, -4);
    applyFingerPose(fq, 'right', 'relaxed', 1);

    // Torso world orientation for IK arms & planned gestures
    const qChestWorld = qNorm(qMul(qMul(qMul(fq[J.hips], fq[J.spine]), fq[J.chest]), [1, 0, 0, 0]));
    const rHips = qToMat3(fq[J.hips]);
    const rSpine = qToMat3(qMul(fq[J.hips], fq[J.spine]));
    const rChest = qToMat3(qChestWorld);
    const pSpine = v3Add([px, py, pz], m3MulVec(rHips, HUMAN_RIG_JOINTS[J.spine].offset));
    const pChest = v3Add(pSpine, m3MulVec(rSpine, HUMAN_RIG_JOINTS[J.chest].offset));

    const getShoulderWorld = (side) => {
      const shIdx = side === 'left' ? J.leftShoulder : J.rightShoulder;
      const uaIdx = side === 'left' ? J.leftUpperArm : J.rightUpperArm;
      const pSh = v3Add(pChest, m3MulVec(rChest, HUMAN_RIG_JOINTS[shIdx].offset));
      const rSh = m3Mul(rChest, qToMat3(fq[shIdx]));
      return v3Add(pSh, m3MulVec(rSh, HUMAN_RIG_JOINTS[uaIdx].offset));
    };

    // Apply explicit wave & arm events
    for (const ev of events) {
      if (ev.type === 'wave') {
        const t0 = Number(ev.at ?? 0);
        const dur = Math.max(0.4, Number(ev.duration ?? 1.8));
        const g = quinticGate(t, t0, t0 + dur, Number(ev.fadeIn ?? 0.3), Number(ev.fadeOut ?? 0.35));
        if (g <= 1e-4) continue;
        const side = ev.side === 'left' ? 'left' : 'right';
        const sgn = side === 'left' ? -1 : 1;
        const cycles = Number(ev.cycles ?? 3);
        const height = clamp(Number(ev.height ?? 0.6), 0.2, 1.0);
        const osc = Math.sin(((t - t0) / dur) * cycles * Math.PI * 2);
        const shIdx = side === 'left' ? J.leftShoulder : J.rightShoulder;
        const uaIdx = side === 'left' ? J.leftUpperArm : J.rightUpperArm;
        const faIdx = side === 'left' ? J.leftLowerArm : J.rightLowerArm;
        const hdIdx = side === 'left' ? J.leftHand : J.rightHand;
        fq[shIdx] = qSlerp(fq[shIdx], qFromEulerYZXDeg(0, 0, -sgn * 8), g);
        fq[uaIdx] = qSlerp(fq[uaIdx], qFromEulerYZXDeg(-16 * height, 0, sgn * (74 + 28 * height + osc * 6)), g);
        fq[faIdx] = qSlerp(fq[faIdx], qFromEulerYZXDeg(-26, -sgn * 14, sgn * (48 + osc * 19)), g);
        const qHandPrev = fq[hdIdx];
        const qHandGoal = qFromEulerYZXDeg(0, -sgn * 14, sgn * osc * 18);
        fq[hdIdx] = qSlerp(fq[hdIdx], qHandGoal, g);
        applyFingerPose(fq, side, 'open', g);
        applyPalmCarryDigits(fq, side, qMul(qConj(qHandPrev), fq[hdIdx]));
      } else if (ev.type === 'arm') {
        const t0 = Number(ev.at ?? 0);
        const dur = Math.max(0.2, Number(ev.duration ?? 1.0));
        const g = quinticGate(t, t0, t0 + dur, Number(ev.fadeIn ?? 0.28), Number(ev.fadeOut ?? 0.3));
        if (g <= 1e-4) continue;
        const sides = ev.side === 'both' ? ['left', 'right'] : [ev.side === 'left' ? 'left' : 'right'];
        for (const side of sides) {
          const uaIdx = side === 'left' ? J.leftUpperArm : J.rightUpperArm;
          const faIdx = side === 'left' ? J.leftLowerArm : J.rightLowerArm;
          const hdIdx = side === 'left' ? J.leftHand : J.rightHand;
          const sgn = side === 'left' ? -1 : 1;
          if (Array.isArray(ev.target) && ev.target.length === 3) {
            const shW = getShoulderWorld(side);
            const pole = v3Add(shW, [sgn * 0.28, -0.25, -0.18]);
            const ik = solveArmChainIK(shW, ev.target, pole, qChestWorld, side);
            fq[uaIdx] = qSlerp(fq[uaIdx], ik.qUaLocal, g);
            fq[faIdx] = qSlerp(fq[faIdx], ik.qFaLocal, g);
          } else {
            fq[uaIdx] = qSlerp(fq[uaIdx], qFromEulerYZXDeg(Number(ev.pitchDeg ?? -35), Number(ev.yawDeg ?? 0), sgn * Number(ev.rollDeg ?? 18)), g);
            fq[faIdx] = qSlerp(fq[faIdx], qFromEulerYZXDeg(-Number(ev.elbowDeg ?? 48), 0, 0), g);
          }
          if (ev.handPose) applyFingerPose(fq, side, ev.handPose, g);
        }
      }
    }

    // Apply auto-planned conversational gestures (guaranteed free of explicit arm/wave events!)
    for (const gp of gesturePlan.planned) {
      const g = quinticGate(t, gp.at, gp.endAt, gp.fadeIn, gp.fadeOut);
      if (g <= 1e-4) continue;
      const sides = gp.side === 'both' ? ['left', 'right'] : [gp.side];
      const pulse = gp.resolvedForm === 'beat' || gp.purpose === 'emphasize'
        ? 0.045 * Math.sin(((t - gp.at) / gp.duration) * Math.PI * 4) * gp.emphasis
        : gp.resolvedForm === 'path'
          ? 0.06 * Math.sin(((t - gp.at) / gp.duration) * Math.PI * 2)
          : 0.0;
      for (const side of sides) {
        const sgn = side === 'left' ? -1 : 1;
        const shW = getShoulderWorld(side);
        const relTarget = [
          sgn * (gp.offset[0] * gp.emphasis * 0.85 + (gp.resolvedForm === 'path' ? pulse : 0)),
          gp.offset[1] + (gp.resolvedForm === 'beat' ? pulse : 0) - 0.14,
          gp.offset[2],
        ];
        const targetWorld = v3Add(pChest, m3MulVec(rChest, relTarget));
        const poleWorld = v3Add(shW, m3MulVec(rChest, [sgn * gp.elbowOut, -0.22, -0.14]));
        const ik = solveArmChainIK(shW, targetWorld, poleWorld, qChestWorld, side);
        const uaIdx = side === 'left' ? J.leftUpperArm : J.rightUpperArm;
        const faIdx = side === 'left' ? J.leftLowerArm : J.rightLowerArm;
        const hdIdx = side === 'left' ? J.leftHand : J.rightHand;
        const qPrevHand = fq[hdIdx];
        fq[uaIdx] = qSlerp(fq[uaIdx], ik.qUaLocal, g);
        fq[faIdx] = qSlerp(fq[faIdx], ik.qFaLocal, g);
        fq[hdIdx] = qSlerp(fq[hdIdx], qFromEulerYZXDeg(gp.wristDeg[0], sgn * gp.wristDeg[1], sgn * gp.wristDeg[2]), g);
        applyFingerPose(fq, side, gp.handPose, g);
        applyPalmCarryDigits(fq, side, qMul(qConj(qPrevHand), fq[hdIdx]));
      }
    }

    // Apply explicit joint rotate overrides
    for (const ev of events) {
      if (ev.type !== 'rotate' || !ev.joint || !Array.isArray(ev.eulerDeg)) continue;
      const idx = typeof ev.joint === 'number' ? ev.joint : J[ev.joint];
      if (idx === undefined || idx < 0 || idx >= HUMAN_RIG_JOINT_COUNT) continue;
      const t0 = Number(ev.at ?? 0);
      const dur = Math.max(0.15, Number(ev.duration ?? 0.8));
      const g = quinticGate(t, t0, t0 + dur, Number(ev.fadeIn ?? 0.2), Number(ev.fadeOut ?? 0.2));
      if (g <= 1e-4) continue;
      fq[idx] = qSlerp(fq[idx], qFromEulerXYZDeg(ev.eulerDeg[0], ev.eulerDeg[1], ev.eulerDeg[2]), g);
    }

    // Analytical 2-bone leg IK onto flat floor (feet locked cleanly at REST_FOOT_Y = 0.075 m)
    const pRoot = [px, py, pz];
    const rPelvis = qToMat3(qPelvis);
    const hipLWorld = v3Add(pRoot, m3MulVec(rPelvis, HUMAN_RIG_JOINTS[J.leftUpperLeg].offset));
    const ikL = solveLegChainIK(hipLWorld, standLFoot, [0, 0, 1], [-1, 0, 0], [1, 0, 0, 0], qPelvis, 'left');
    fq[ikL.thIdx] = ikL.qThighLocal;
    fq[ikL.shIdx] = ikL.qShinLocal;
    fq[ikL.ftIdx] = ikL.qFootLocal;

    const hipRWorld = v3Add(pRoot, m3MulVec(rPelvis, HUMAN_RIG_JOINTS[J.rightUpperLeg].offset));
    const ikR = solveLegChainIK(hipRWorld, standRFoot, [0, 0, 1], [1, 0, 0], [1, 0, 0, 0], qPelvis, 'right');
    fq[ikR.thIdx] = ikR.qThighLocal;
    fq[ikR.shIdx] = ikR.qShinLocal;
    fq[ikR.ftIdx] = ikR.qFootLocal;

    writeFrameQuats(localQuats, i, fq, HUMAN_RIG_JOINT_COUNT);
  }

  enforceQuatContinuity(localQuats, frameCount, HUMAN_RIG_JOINT_COUNT);
  void L_UARM_LEN; void L_FARM_LEN; void R_THIGH_LEN; void R_SHIN_LEN;

  return {
    schema: 'vaektor.human-motion.v1',
    coordSpace: 'ajian',
    fps,
    duration,
    frameCount,
    jointCount: HUMAN_RIG_JOINT_COUNT,
    rootPositions,
    localQuats,
    contacts,
    props,
    meta: {
      generator: 'compileMotionScene',
      eventCount: events.length,
      gesturesPlanned: gesturePlan.planned.length,
      gesturesSkipped: gesturePlan.skipped.length,
      gesturePlan,
    },
  };
}

// ---------------------------------------------------------------------------
// 8. Sparse Planted-Foot Key-Pose Reconstructor (0..40 tick grid)
// ---------------------------------------------------------------------------

function expandKeyPoseDescriptor(desc) {
  if (desc && desc.localQuats && desc.rootPos) {
    const q = new Array(HUMAN_RIG_JOINT_COUNT);
    for (let i = 0; i < HUMAN_RIG_JOINT_COUNT; i++) {
      const o = i * 4;
      q[i] = qNorm([desc.localQuats[o], desc.localQuats[o + 1], desc.localQuats[o + 2], desc.localQuats[o + 3]]);
    }
    return {
      rootPos: [desc.rootPos[0], desc.rootPos[1], desc.rootPos[2]],
      quats: q,
      lFoot: desc.lFoot ?? null,
      rFoot: desc.rFoot ?? null,
    };
  }
  const squat = clamp(Number(desc?.squat ?? 0), 0, 0.36);
  const shiftX = clamp(Number(desc?.shiftX ?? 0), -0.075, 0.075);
  const yawDeg = Number(desc?.yawDeg ?? 0);
  const leanDeg = Number(desc?.leanDeg ?? 0);
  const pelvisY = Number(desc?.pelvisY ?? REST_HIP_Y - 0.015 - squat);
  const fq = makeIdentityQuatFrame(HUMAN_RIG_JOINT_COUNT);
  fq[J.hips] = qFromEulerYZXDeg(leanDeg * 0.12 + squat * 26, yawDeg * 0.25, shiftX * 45);
  fq[J.spine] = qFromEulerYZXDeg(leanDeg * 0.42 + squat * 28, yawDeg * 0.35, -shiftX * 30);
  fq[J.chest] = qFromEulerYZXDeg(leanDeg * 0.42, yawDeg * 0.40, -shiftX * 20);
  const head = desc?.head ?? [0, 0];
  fq[J.neck] = qFromEulerYZXDeg(Number(head[1] ?? 0) * 0.38 - squat * 18, Number(head[0] ?? 0) * 0.35, 0);
  fq[J.head] = qFromEulerYZXDeg(Number(head[1] ?? 0) * 0.62 - squat * 16, Number(head[0] ?? 0) * 0.65, 0);
  const lArm = desc?.lArm ?? [4, 0, -6, -12];
  const rArm = desc?.rArm ?? [4, 0, 6, -12];
  fq[J.leftUpperArm] = qFromEulerYZXDeg(lArm[0] ?? 0, lArm[1] ?? 0, lArm[2] ?? -6);
  fq[J.leftLowerArm] = qFromEulerYZXDeg(lArm[3] ?? -12, 0, 0);
  fq[J.rightUpperArm] = qFromEulerYZXDeg(rArm[0] ?? 0, rArm[1] ?? 0, rArm[2] ?? 6);
  fq[J.rightLowerArm] = qFromEulerYZXDeg(rArm[3] ?? -12, 0, 0);
  applyFingerPose(fq, 'left', desc?.lHandPose ?? 'relaxed', 1);
  applyFingerPose(fq, 'right', desc?.rHandPose ?? 'relaxed', 1);
  const leanZ = -0.068 * Math.sin(leanDeg * DEG) - 0.08 * squat;
  return {
    rootPos: [shiftX, pelvisY, leanZ],
    quats: fq,
    lFoot: desc?.lFoot ?? null,
    rFoot: desc?.rFoot ?? null,
  };
}

export function reconstructSparseKeyPoses(keyPoses, ticks, opts = {}) {
  if (!Array.isArray(keyPoses) || keyPoses.length < 2) {
    throw new RangeError('reconstructSparseKeyPoses requires at least 2 key poses');
  }
  const tickMax = Number(opts.tickMax ?? 40);
  const rawTicks = Array.isArray(ticks) && ticks.length === keyPoses.length
    ? ticks.map(Number)
    : keyPoses.map((_, i) => (i / (keyPoses.length - 1)) * tickMax);

  const pairs = keyPoses.map((kp, i) => ({ t: rawTicks[i], p: expandKeyPoseDescriptor(kp) }))
    .sort((a, b) => a.t - b.t);
  const tMin = pairs[0].t;
  const tMax = Math.max(tMin + 1e-6, pairs[pairs.length - 1].t);

  const duration = Math.max(0.4, Number(opts.duration ?? 2.4));
  const fps = clamp(Math.round(Number(opts.fps ?? 30)), 12, 120);
  const lockFeet = opts.lockFeet !== false;
  const frameCount = Math.max(2, Math.round(duration * fps) + 1);

  const kCount = pairs.length;
  const normT = pairs.map((x) => (x.t - tMin) / (tMax - tMin));

  const pelvisPosArr = new Float64Array(frameCount * 3);
  const pelvisYArr = new Float64Array(frameCount);
  const pelvisQuats = new Array(frameCount);
  const frameQuatsList = new Array(frameCount);
  const lFootArr = new Array(frameCount);
  const rFootArr = new Array(frameCount);
  const contactsL = new Uint8Array(frameCount);
  const contactsR = new Uint8Array(frameCount);

  const standLFoot = [HUMAN_RIG_JOINTS[J.leftFoot].restPos[0], REST_FOOT_Y, HUMAN_RIG_JOINTS[J.leftFoot].restPos[2]];
  const standRFoot = [HUMAN_RIG_JOINTS[J.rightFoot].restPos[0], REST_FOOT_Y, HUMAN_RIG_JOINTS[J.rightFoot].restPos[2]];

  const catmullScalar = (p0, p1, p2, p3, u) => {
    const u2 = u * u, u3 = u2 * u;
    return 0.5 * (
      2 * p1 +
      (-p0 + p2) * u +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * u3
    );
  };

  for (let i = 0; i < frameCount; i++) {
    const s = i / (frameCount - 1);
    let seg = 0;
    for (let k = 0; k < kCount - 1; k++) {
      if (s >= normT[k] && s <= normT[k + 1]) { seg = k; break; }
    }
    const i0 = Math.max(0, seg - 1);
    const i1 = seg;
    const i2 = Math.min(kCount - 1, seg + 1);
    const i3 = Math.min(kCount - 1, seg + 2);
    const span = Math.max(1e-6, normT[i2] - normT[i1]);
    const u = clamp((s - normT[i1]) / span, 0, 1);

    const p0 = pairs[i0].p, p1 = pairs[i1].p, p2 = pairs[i2].p, p3 = pairs[i3].p;
    pelvisPosArr[i * 3] = catmullScalar(p0.rootPos[0], p1.rootPos[0], p2.rootPos[0], p3.rootPos[0], u);
    pelvisYArr[i] = catmullScalar(p0.rootPos[1], p1.rootPos[1], p2.rootPos[1], p3.rootPos[1], u);
    pelvisPosArr[i * 3 + 2] = catmullScalar(p0.rootPos[2], p1.rootPos[2], p2.rootPos[2], p3.rootPos[2], u);

    const fq = new Array(HUMAN_RIG_JOINT_COUNT);
    for (let j = 0; j < HUMAN_RIG_JOINT_COUNT; j++) {
      fq[j] = qSquad(p0.quats[j], p1.quats[j], p2.quats[j], p3.quats[j], u);
    }
    frameQuatsList[i] = fq;
    pelvisQuats[i] = fq[J.hips];

    lFootArr[i] = p1.lFoot && p2.lFoot
      ? [p1.lFoot[0] + (p2.lFoot[0] - p1.lFoot[0]) * u, p1.lFoot[1] + (p2.lFoot[1] - p1.lFoot[1]) * u, p1.lFoot[2] + (p2.lFoot[2] - p1.lFoot[2]) * u]
      : standLFoot.slice();
    rFootArr[i] = p1.rFoot && p2.rFoot
      ? [p1.rFoot[0] + (p2.rFoot[0] - p1.rFoot[0]) * u, p1.rFoot[1] + (p2.rFoot[1] - p1.rFoot[1]) * u, p1.rFoot[2] + (p2.rFoot[2] - p1.rFoot[2]) * u]
      : standRFoot.slice();
    contactsL[i] = lockFeet ? 1 : 0;
    contactsR[i] = lockFeet ? 1 : 0;
  }

  if (lockFeet) {
    applyAttainableHipCeiling(pelvisYArr, pelvisPosArr, lFootArr, rFootArr, contactsL, contactsR, pelvisQuats, fps);
  }

  const rootPositions = new Float64Array(frameCount * 3);
  const localQuats = new Float64Array(frameCount * HUMAN_RIG_JOINT_COUNT * 4);
  const contacts = new Uint8Array(frameCount * 2);

  for (let i = 0; i < frameCount; i++) {
    const px = pelvisPosArr[i * 3], py = pelvisYArr[i], pz = pelvisPosArr[i * 3 + 2];
    rootPositions[i * 3] = px; rootPositions[i * 3 + 1] = py; rootPositions[i * 3 + 2] = pz;
    contacts[i * 2] = contactsL[i];
    contacts[i * 2 + 1] = contactsR[i];
    const fq = frameQuatsList[i];
    if (lockFeet) {
      const qPelvis = fq[J.hips];
      const rPelvis = qToMat3(qPelvis);
      const pRoot = [px, py, pz];
      const hipL = v3Add(pRoot, m3MulVec(rPelvis, HUMAN_RIG_JOINTS[J.leftUpperLeg].offset));
      const ikL = solveLegChainIK(hipL, lFootArr[i], [0, 0, 1], [-1, 0, 0], [1, 0, 0, 0], qPelvis, 'left');
      fq[ikL.thIdx] = ikL.qThighLocal; fq[ikL.shIdx] = ikL.qShinLocal; fq[ikL.ftIdx] = ikL.qFootLocal;
      const hipR = v3Add(pRoot, m3MulVec(rPelvis, HUMAN_RIG_JOINTS[J.rightUpperLeg].offset));
      const ikR = solveLegChainIK(hipR, rFootArr[i], [0, 0, 1], [1, 0, 0], [1, 0, 0, 0], qPelvis, 'right');
      fq[ikR.thIdx] = ikR.qThighLocal; fq[ikR.shIdx] = ikR.qShinLocal; fq[ikR.ftIdx] = ikR.qFootLocal;
    }
    writeFrameQuats(localQuats, i, fq, HUMAN_RIG_JOINT_COUNT);
  }
  enforceQuatContinuity(localQuats, frameCount, HUMAN_RIG_JOINT_COUNT);

  return {
    schema: 'vaektor.human-motion.v1',
    coordSpace: 'ajian',
    fps,
    duration,
    frameCount,
    jointCount: HUMAN_RIG_JOINT_COUNT,
    rootPositions,
    localQuats,
    contacts,
    props: {},
    meta: { generator: 'reconstructSparseKeyPoses', keyPoseCount: kCount, ticks: rawTicks, tickMax, lockFeet },
  };
}

// ---------------------------------------------------------------------------
// 9. 8-Metric Biomechanical Physics Oracle (Andrew Monotone Chain Hull + ZMP)
// ---------------------------------------------------------------------------

function percentile(values, p) {
  if (values.length === 0) return 0;
  const s = Float64Array.from(values).sort();
  const idx = clamp((p / 100) * (s.length - 1), 0, s.length - 1);
  const lo = Math.floor(idx), hi = Math.ceil(idx);
  return s[lo] + (s[hi] - s[lo]) * (idx - lo);
}

function median(values) {
  return percentile(values, 50);
}

function convexHull2D(points) {
  if (points.length <= 2) return points.slice();
  const pts = points.slice().sort((a, b) => a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]);
  const dedup = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = dedup[dedup.length - 1];
    if (Math.abs(pts[i][0] - prev[0]) > 1e-6 || Math.abs(pts[i][1] - prev[1]) > 1e-6) dedup.push(pts[i]);
  }
  if (dedup.length <= 2) return dedup;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of dedup) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = dedup.length - 1; i >= 0; i--) {
    const p = dedup[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function distToConvexPolygon2D(pt, poly) {
  const hull = convexHull2D(poly);
  if (hull.length === 0) return Infinity;
  if (hull.length === 1) return Math.hypot(pt[0] - hull[0][0], pt[1] - hull[0][1]);
  if (hull.length >= 3) {
    let pos = 0, neg = 0;
    for (let i = 0; i < hull.length; i++) {
      const a = hull[i], b = hull[(i + 1) % hull.length];
      const cr = (b[0] - a[0]) * (pt[1] - a[1]) - (b[1] - a[1]) * (pt[0] - a[0]);
      if (cr >= -1e-9) pos++;
      if (cr <= 1e-9) neg++;
    }
    if (pos === hull.length || neg === hull.length) return 0;
  }
  let best = Infinity;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length];
    const ex = b[0] - a[0], ey = b[1] - a[1];
    const lenSq = Math.max(1e-12, ex * ex + ey * ey);
    const u = clamp(((pt[0] - a[0]) * ex + (pt[1] - a[1]) * ey) / lenSq, 0, 1);
    const d = Math.hypot(a[0] + u * ex - pt[0], a[1] + u * ey - pt[1]);
    if (d < best) best = d;
  }
  return best;
}

function findRuns(mask) {
  const runs = [];
  let start = -1;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] && start < 0) start = i;
    else if (!mask[i] && start >= 0) { runs.push([start, i]); start = -1; }
  }
  if (start >= 0) runs.push([start, mask.length]);
  return runs;
}

export function auditMotionBiomechanics(clip, opts = {}) {
  if (!clip || !clip.rootPositions || !clip.localQuats || clip.frameCount < 2) {
    throw new TypeError('auditMotionBiomechanics requires a clip with >= 2 frames');
  }
  const lim = { ...DEFAULT_BIOMECH_LIMITS, ...(opts.limits ?? opts) };
  const n = clip.frameCount;
  const jc = clip.jointCount ?? HUMAN_RIG_JOINT_COUNT;
  const dt = clip.duration > 0 ? clip.duration / (n - 1) : (clip.fps > 0 ? 1 / clip.fps : 1 / 30);

  // 1. Quaternion continuity & unit norm audit
  let quatFlipCount = 0;
  let quatMaxNormErr = 0;
  const stride = jc * 4;
  for (let f = 0; f < n; f++) {
    for (let j = 0; j < jc; j++) {
      const o = f * stride + j * 4;
      const w = clip.localQuats[o], x = clip.localQuats[o + 1], y = clip.localQuats[o + 2], z = clip.localQuats[o + 3];
      const normErr = Math.abs(Math.hypot(w, x, y, z) - 1);
      if (normErr > quatMaxNormErr) quatMaxNormErr = normErr;
      if (f > 0) {
        const po = o - stride;
        const d = w * clip.localQuats[po] + x * clip.localQuats[po + 1] + y * clip.localQuats[po + 2] + z * clip.localQuats[po + 3];
        if (d < -0.01) quatFlipCount++;
      }
    }
  }

  // Evaluate FK across all frames
  const soleNames = ['lHeel', 'lBall', 'lToe', 'rHeel', 'rBall', 'rToe'];
  const solePts = new Array(6);
  for (let s = 0; s < 6; s++) solePts[s] = new Float64Array(n * 3);
  const allSoleYs = new Float64Array(n * 6);
  const comArr = new Float64Array(n * 3);
  const jointPos = new Float64Array(n * jc * 3);
  const handRots = { left: new Array(n), right: new Array(n) };
  const digitBaseRots = { left: new Array(n), right: new Array(n) };
  const digitIndices = {
    left: [10, 13, 16, 19, 22].map((id) => HUMAN_RIG_JOINTS.findIndex((x) => x.id === id)),
    right: [36, 39, 42, 45, 48].map((id) => HUMAN_RIG_JOINTS.findIndex((x) => x.id === id)),
  };

  let fingerFoldMaxDeg = 0;
  for (let f = 0; f < n; f++) {
    const r0 = f * 3;
    const rootPos = [clip.rootPositions[r0], clip.rootPositions[r0 + 1], clip.rootPositions[r0 + 2]];
    const { worldPos, worldRot } = computeFKFromPose(rootPos, clip.localQuats, f * stride, clip.joints ?? HUMAN_RIG_JOINTS);
    for (let j = 0; j < jc; j++) {
      const o = (f * jc + j) * 3;
      jointPos[o] = worldPos[j][0];
      jointPos[o + 1] = worldPos[j][1];
      jointPos[o + 2] = worldPos[j][2];
    }
    if (jc === HUMAN_RIG_JOINT_COUNT && !clip.joints) {
      const soles = computeSolesFromFK(worldPos, worldRot);
      for (let s = 0; s < 6; s++) {
        const pt = soles[soleNames[s]];
        solePts[s][f * 3] = pt[0]; solePts[s][f * 3 + 1] = pt[1]; solePts[s][f * 3 + 2] = pt[2];
        allSoleYs[f * 6 + s] = pt[1];
      }
      const c = computeComFromFK(worldPos, worldRot);
      comArr[f * 3] = c[0]; comArr[f * 3 + 1] = c[1]; comArr[f * 3 + 2] = c[2];
      handRots.left[f] = worldRot[J.leftHand];
      handRots.right[f] = worldRot[J.rightHand];
      digitBaseRots.left[f] = digitIndices.left.map((dIdx) => worldRot[dIdx]);
      digitBaseRots.right[f] = digitIndices.right.map((dIdx) => worldRot[dIdx]);

      // Finger fold degrees relative to rest identity
      for (let side = 0; side < 2; side++) {
        const base = side === 0 ? J.leftHand + 1 : J.rightHand + 1;
        for (let k = 0; k < 15; k++) {
          const qo = f * stride + (base + k) * 4;
          const deg = qAngleDeg([clip.localQuats[qo], clip.localQuats[qo + 1], clip.localQuats[qo + 2], clip.localQuats[qo + 3]], [1, 0, 0, 0]);
          if (deg > fingerFoldMaxDeg) fingerFoldMaxDeg = deg;
        }
      }
    } else {
      comArr[f * 3] = rootPos[0]; comArr[f * 3 + 1] = rootPos[1]; comArr[f * 3 + 2] = rootPos[2];
    }
  }

  const findings = [];
  let slideMaxM = 0, dipMaxM = 0, popMaxM = 0, fallMaxG = 0, loadMaxBW = 1.0, gripMax = 0, balanceMaxM = 0, handFollowWorstDeg = 0;

  // Floor height = 5th percentile of sole heights (robust against rare outlier)
  const floorY = jc === HUMAN_RIG_JOINT_COUNT && !clip.joints ? percentile(allSoleYs, 5) : 0;

  // 2. Sole contact, SLIDE & DIP
  const soleDown = new Array(6);
  const footDown = [new Uint8Array(n), new Uint8Array(n)];
  if (jc === HUMAN_RIG_JOINT_COUNT && !clip.joints) {
    for (let s = 0; s < 6; s++) {
      soleDown[s] = new Uint8Array(n);
      for (let f = 0; f < n; f++) {
        const y = solePts[s][f * 3 + 1];
        const depth = floorY - y;
        if (depth > dipMaxM) dipMaxM = depth;
        if (y <= floorY + lim.touch) {
          soleDown[s][f] = 1;
          footDown[s < 3 ? 0 : 1][f] = 1;
        }
      }
      if (dipMaxM > lim.dipLimit && s === 5) {
        let worstF = 0, worstD = 0;
        for (let ss = 0; ss < 6; ss++) {
          for (let f = 0; f < n; f++) {
            const d = floorY - solePts[ss][f * 3 + 1];
            if (d > worstD) { worstD = d; worstF = f; }
          }
        }
        findings.push({
          kind: 'dip', severity: 'error', at: worstF * dt, endAt: worstF * dt, joint: 'soles',
          value: worstD, limit: lim.dipLimit,
          text: `Sole dips ${(worstD * 100).toFixed(2)} cm below floor at ${(worstF * dt).toFixed(2)} s (limit ${(lim.dipLimit * 100).toFixed(1)} cm)`,
        });
      }
      for (const [a, b] of findRuns(soleDown[s])) {
        if (b - a < 2) continue;
        let maxDisp = 0;
        const x0 = solePts[s][a * 3], z0 = solePts[s][a * 3 + 2];
        for (let f = a + 1; f < b; f++) {
          const disp = Math.hypot(solePts[s][f * 3] - x0, solePts[s][f * 3 + 2] - z0);
          if (disp > maxDisp) maxDisp = disp;
        }
        if (maxDisp > slideMaxM) slideMaxM = maxDisp;
        if (maxDisp > lim.slideLimit) {
          findings.push({
            kind: 'slide', severity: 'error', at: a * dt, endAt: (b - 1) * dt, joint: soleNames[s],
            value: maxDisp, limit: lim.slideLimit,
            text: `${soleNames[s]} slides ${(maxDisp * 100).toFixed(2)} cm during plant ${(a * dt).toFixed(2)}-${((b - 1) * dt).toFixed(2)} s`,
          });
        }
      }
    }
  }

  // 3. POP (4-neighbor joint trajectory outlier vs 0.25 s local median)
  if (n >= 5) {
    const winHalf = Math.max(2, Math.round(0.125 / dt));
    let worstPop = 0, worstPopF = 0, worstPopJ = 0;
    const devArr = new Float64Array(n);
    for (let j = 0; j < jc; j++) {
      devArr.fill(0);
      for (let f = 2; f < n - 2; f++) {
        // Ignore frame right on contact toggle ±0.05 s
        const nearToggle = (() => {
          if (jc !== HUMAN_RIG_JOINT_COUNT || clip.joints) return false;
          const margin = Math.max(1, Math.round(0.05 / dt));
          for (let k = Math.max(1, f - margin); k <= Math.min(n - 1, f + margin); k++) {
            if (footDown[0][k] !== footDown[0][k - 1] || footDown[1][k] !== footDown[1][k - 1]) return true;
          }
          return false;
        })();
        if (nearToggle) continue;
        // Quartic 4-neighbor prediction: (-p[-2] + 4p[-1] + 4p[+1] - p[+2]) / 6
        const i0 = ((f - 2) * jc + j) * 3;
        const i1 = ((f - 1) * jc + j) * 3;
        const i2 = (f * jc + j) * 3;
        const i3 = ((f + 1) * jc + j) * 3;
        const i4 = ((f + 2) * jc + j) * 3;
        const px = (-jointPos[i0] + 4 * jointPos[i1] + 4 * jointPos[i3] - jointPos[i4]) / 6;
        const py = (-jointPos[i0 + 1] + 4 * jointPos[i1 + 1] + 4 * jointPos[i3 + 1] - jointPos[i4 + 1]) / 6;
        const pz = (-jointPos[i0 + 2] + 4 * jointPos[i1 + 2] + 4 * jointPos[i3 + 2] - jointPos[i4 + 2]) / 6;
        devArr[f] = Math.hypot(jointPos[i2] - px, jointPos[i2 + 1] - py, jointPos[i2 + 2] - pz);
      }
      for (let f = 2; f < n - 2; f++) {
        if (devArr[f] <= lim.popLimit) continue;
        const local = [];
        for (let k = Math.max(2, f - winHalf); k <= Math.min(n - 3, f + winHalf); k++) local.push(devArr[k]);
        const med = median(local);
        if (devArr[f] > lim.aloneRatio * Math.max(med, 0.0005)) {
          if (devArr[f] > worstPop) { worstPop = devArr[f]; worstPopF = f; worstPopJ = j; }
        }
      }
    }
    popMaxM = worstPop;
    if (worstPop > lim.popLimit) {
      const jName = (clip.joints ?? HUMAN_RIG_JOINTS)[worstPopJ]?.name ?? `joint_${worstPopJ}`;
      findings.push({
        kind: 'pop', severity: 'error', at: worstPopF * dt, endAt: worstPopF * dt, joint: jName,
        value: worstPop, limit: lim.popLimit,
        text: `${jName} pops ${(worstPop * 100).toFixed(2)} cm at ${(worstPopF * dt).toFixed(2)} s`,
      });
    }
  }

  // 4. FALL, LOAD, GRIP & BALANCE (ZMP vs planted sole convex hull)
  const kSpan = Math.max(1, Math.round(lim.spanSec / dt));
  const kStill = Math.max(1, Math.round(lim.stillSec / dt));
  if (n > 2 * kSpan && jc === HUMAN_RIG_JOINT_COUNT && !clip.joints) {
    const denom = (kSpan * dt) * (kSpan * dt);
    let worstFallF = -1, worstLoadF = -1, worstGripF = -1;
    const balBadMask = new Uint8Array(n);
    const balDist = new Float64Array(n);

    for (let f = kSpan; f < n - kSpan; f++) {
      const c0 = (f - kSpan) * 3, c1 = f * 3, c2 = (f + kSpan) * 3;
      const ax = (comArr[c2] - 2 * comArr[c1] + comArr[c0]) / denom;
      const ay = (comArr[c2 + 1] - 2 * comArr[c1 + 1] + comArr[c0 + 1]) / denom;
      const az = (comArr[c2 + 2] - 2 * comArr[c1 + 2] + comArr[c0 + 2]) / denom;

      const fallG = -ay / GRAVITY;
      if (fallG > fallMaxG) { fallMaxG = fallG; worstFallF = f; }
      const loadBW = Math.max(0, 1 + ay / GRAVITY);
      const anyFootDown = footDown[0][f] || footDown[1][f];
      if (anyFootDown && loadBW > loadMaxBW) { loadMaxBW = loadBW; worstLoadF = f; }
      if (anyFootDown && loadBW >= 0.8) {
        const grip = Math.hypot(ax, az) / Math.max(1e-4, GRAVITY + ay);
        if (grip > gripMax) { gripMax = grip; worstGripF = f; }
      }

      // Sustained standing balance check (±0.3 s without contact change)
      let unchanged = anyFootDown;
      if (unchanged) {
        const s0 = Math.max(0, f - kStill), s1 = Math.min(n - 1, f + kStill);
        for (let k = s0; k <= s1; k++) {
          if (footDown[0][k] !== footDown[0][f] || footDown[1][k] !== footDown[1][f]) { unchanged = false; break; }
        }
      }
      if (unchanged) {
        const poly = [];
        for (let s = 0; s < 6; s++) {
          if (soleDown[s][f]) poly.push([solePts[s][f * 3], solePts[s][f * 3 + 2]]);
        }
        if (poly.length > 0) {
          const h = Math.max(0.05, comArr[c1 + 1] - floorY);
          const denomZ = Math.max(0.5, GRAVITY + ay);
          const zmpX = comArr[c1] - (h / denomZ) * ax;
          const zmpZ = comArr[c1 + 2] - (h / denomZ) * az;
          const dist = distToConvexPolygon2D([zmpX, zmpZ], poly);
          balDist[f] = dist;
          if (dist > balanceMaxM) balanceMaxM = dist;
          if (dist > lim.balanceLimit) balBadMask[f] = 1;
        }
      }
    }

    if (fallMaxG > lim.fallLimit) {
      findings.push({
        kind: 'fall', severity: 'error', at: worstFallF * dt, endAt: worstFallF * dt, joint: 'com',
        value: fallMaxG, limit: lim.fallLimit,
        text: `CoM drops at ${fallMaxG.toFixed(2)} g at ${(worstFallF * dt).toFixed(2)} s (limit ${lim.fallLimit} g)`,
      });
    }
    if (loadMaxBW > lim.loadLimit) {
      findings.push({
        kind: 'load', severity: 'error', at: worstLoadF * dt, endAt: worstLoadF * dt, joint: 'soles',
        value: loadMaxBW, limit: lim.loadLimit,
        text: `Ground load reaches ${loadMaxBW.toFixed(2)} BW at ${(worstLoadF * dt).toFixed(2)} s (limit ${lim.loadLimit} BW)`,
      });
    }
    if (gripMax > lim.gripLimit) {
      findings.push({
        kind: 'grip', severity: 'warn', at: worstGripF * dt, endAt: worstGripF * dt, joint: 'soles',
        value: gripMax, limit: lim.gripLimit,
        text: `Required friction grip ${gripMax.toFixed(2)} at ${(worstGripF * dt).toFixed(2)} s (limit ${lim.gripLimit})`,
      });
    }
    for (const [a, b] of findRuns(balBadMask)) {
      if ((b - a) * dt >= lim.spanSec) {
        let peak = 0;
        for (let f = a; f < b; f++) if (balDist[f] > peak) peak = balDist[f];
        findings.push({
          kind: 'balance', severity: 'warn', at: a * dt, endAt: (b - 1) * dt, joint: 'zmp',
          value: peak, limit: lim.balanceLimit,
          text: `ZMP outside sole support by ${(peak * 100).toFixed(1)} cm during ${(a * dt).toFixed(2)}-${((b - 1) * dt).toFixed(2)} s`,
        });
      }
    }
  }

  // 5. Hand-follow check (palm turns >= 20 deg while digit bases stay frozen)
  if (jc === HUMAN_RIG_JOINT_COUNT && !clip.joints) {
    const steps = [...new Set([0.12, 0.24, 0.36, 0.60, 0.90].map((s) => Math.max(1, Math.round(s / dt))))];
    for (const side of ['left', 'right']) {
      let worstGap = 0, worstStart = 0, worstEnd = 0, worstPalm = 0, worstDig = 0;
      for (const k of steps) {
        if (k >= n) continue;
        for (let f = 0; f + k < n; f++) {
          const palmDeg = matRelAngleDeg(handRots[side][f], handRots[side][f + k]);
          if (palmDeg < lim.palmTurnDeg) continue;
          const dTurns = [];
          for (let d = 0; d < 5; d++) dTurns.push(matRelAngleDeg(digitBaseRots[side][f][d], digitBaseRots[side][f + k][d]));
          const digDeg = median(dTurns);
          if (digDeg <= palmDeg * lim.followRatio) {
            const gap = palmDeg - digDeg;
            if (gap > worstGap) { worstGap = gap; worstStart = f; worstEnd = f + k; worstPalm = palmDeg; worstDig = digDeg; }
          }
        }
      }
      if (worstGap > 0) {
        if (worstPalm > handFollowWorstDeg) handFollowWorstDeg = worstPalm;
        findings.push({
          kind: 'handFollow', severity: 'warn', at: worstStart * dt, endAt: worstEnd * dt, joint: `${side}Hand`,
          value: worstPalm, limit: lim.palmTurnDeg,
          text: `${side}Hand turned ${worstPalm.toFixed(1)}° while digits turned ${worstDig.toFixed(1)}°`,
        });
      }
    }
  }

  if (quatFlipCount > 0 || quatMaxNormErr > 1e-3) {
    findings.push({
      kind: 'quatContinuity', severity: 'error', at: 0, endAt: clip.duration, joint: 'all',
      value: quatFlipCount || quatMaxNormErr, limit: 0,
      text: `Quaternion continuity: ${quatFlipCount} sign flips, max norm err ${quatMaxNormErr.toExponential(2)}`,
    });
  }
  if (fingerFoldMaxDeg > lim.fingerFoldLimit) {
    findings.push({
      kind: 'fingerFold', severity: 'warn', at: 0, endAt: clip.duration, joint: 'fingers',
      value: fingerFoldMaxDeg, limit: lim.fingerFoldLimit,
      text: `Finger fold reached ${fingerFoldMaxDeg.toFixed(1)}° (limit ${lim.fingerFoldLimit}°)`,
    });
  }

  let penalty = 0;
  for (const fn of findings) penalty += fn.severity === 'error' ? 18 : 8;
  const score = clamp(Math.round(100 - penalty), 0, 100);
  const ok = findings.filter((f) => f.severity === 'error').length === 0 && quatFlipCount === 0;

  return {
    ok,
    score,
    floorY: Number(floorY.toFixed(5)),
    duration: clip.duration,
    frameCount: n,
    metrics: {
      slideMaxM: Number(slideMaxM.toFixed(5)),
      dipMaxM: Number(dipMaxM.toFixed(5)),
      popMaxM: Number(popMaxM.toFixed(5)),
      fallMaxG: Number(fallMaxG.toFixed(4)),
      loadMaxBW: Number(loadMaxBW.toFixed(4)),
      gripMax: Number(gripMax.toFixed(4)),
      balanceMaxM: Number(balanceMaxM.toFixed(5)),
      quatFlipCount,
      quatMaxNormErr: Number(quatMaxNormErr.toExponential(3)),
      handFollowWorstDeg: Number(handFollowWorstDeg.toFixed(2)),
      fingerFoldMaxDeg: Number(fingerFoldMaxDeg.toFixed(2)),
    },
    findings,
    summary: ok
      ? `PASS (${score}/100) — slide ${(slideMaxM * 100).toFixed(2)} cm, dip ${(dipMaxM * 100).toFixed(2)} cm, fall ${fallMaxG.toFixed(2)} g, load ${loadMaxBW.toFixed(2)} BW, bal ${(balanceMaxM * 100).toFixed(1)} cm`
      : `ISSUES (${score}/100) — ${findings.length} finding(s): ${findings.slice(0, 3).map((x) => x.kind).join(', ')}`,
  };
}

// ---------------------------------------------------------------------------
// 10. VÆKTOR RigMesh-3D 20-Bone Retargeting Bridge (SO(3) X-mirror conjugation)
// ---------------------------------------------------------------------------

// Proper SO(3) reflection conjugation for M = diag(-1, 1, 1):
// position: (x, y, z) -> (-x, y, z)
// quaternion (w, x, y, z) -> (w, x, -y, -z) (conjugating R by M preserves det(R') = +1)
function conjugateQuatMirrorX(q) {
  return [q[0], q[1], -q[2], -q[3]];
}

export function retargetMotionToVaektorRig(clip, targetSkeleton = null, opts = {}) {
  if (!clip || !clip.rootPositions || !clip.localQuats) {
    throw new TypeError('retargetMotionToVaektorRig requires a valid motion clip');
  }
  const mirrorX = opts.mirrorX ?? (clip.coordSpace === 'ajian');
  const boneNames = targetSkeleton?.names?.length === 20 ? targetSkeleton.names : HUMANOID_BONE_NAMES;
  const jc = clip.jointCount ?? HUMAN_RIG_JOINT_COUNT;
  const frameCount = clip.frameCount;
  const dt = clip.duration > 0 ? clip.duration / Math.max(1, frameCount - 1) : (clip.fps > 0 ? 1 / clip.fps : 1 / 30);

  let rootScale = 1.0;
  if (Number.isFinite(opts.rootScale)) {
    rootScale = opts.rootScale;
  } else if (targetSkeleton?.restPoses && targetSkeleton.restPoses.length >= 7) {
    const tgtHipY = Math.abs(targetSkeleton.restPoses[5]);
    if (tgtHipY > 0.05) rootScale = tgtHipY / REST_HIP_Y;
  }

  // Precompute local bone offsets matching targetSkeleton rest poses or HUMAN_RIG_JOINTS fallback
  const boneOffsets = new Array(20);
  for (let b = 0; b < 20; b++) {
    const bName = boneNames[b];
    if (targetSkeleton?.restPoses && targetSkeleton.restPoses.length >= (b + 1) * 7) {
      boneOffsets[b] = [
        targetSkeleton.restPoses[b * 7 + 4],
        targetSkeleton.restPoses[b * 7 + 5],
        targetSkeleton.restPoses[b * 7 + 6],
      ];
    } else {
      const srcIdx = AJIAN_TO_VAEKTOR_BONE_MAP[bName] ?? 0;
      const off = HUMAN_RIG_JOINTS[srcIdx]?.offset ?? [0, 0, 0];
      boneOffsets[b] = [
        (mirrorX ? -off[0] : off[0]) * rootScale,
        off[1] * rootScale,
        off[2] * rootScale,
      ];
    }
  }

  const keyframes = new Array(frameCount);
  for (let f = 0; f < frameCount; f++) {
    const poses = new Float64Array(20 * 7);
    const r0 = f * 3;
    const rx = (mirrorX ? -clip.rootPositions[r0] : clip.rootPositions[r0]) * rootScale;
    const ry = clip.rootPositions[r0 + 1] * rootScale;
    const rz = clip.rootPositions[r0 + 2] * rootScale;

    for (let b = 0; b < 20; b++) {
      const bName = boneNames[b];
      const srcIdx = AJIAN_TO_VAEKTOR_BONE_MAP[bName] ?? 0;
      let q = [1, 0, 0, 0];
      if (bName !== 'backPack' && srcIdx < jc) {
        const qo = f * jc * 4 + srcIdx * 4;
        q = qNorm([clip.localQuats[qo], clip.localQuats[qo + 1], clip.localQuats[qo + 2], clip.localQuats[qo + 3]]);
        if (mirrorX) q = conjugateQuatMirrorX(q);
      }
      const o = b * 7;
      poses[o] = q[0]; poses[o + 1] = q[1]; poses[o + 2] = q[2]; poses[o + 3] = q[3];
      if (b === 0) {
        poses[o + 4] = rx; poses[o + 5] = ry; poses[o + 6] = rz;
      } else {
        poses[o + 4] = boneOffsets[b][0];
        poses[o + 5] = boneOffsets[b][1];
        poses[o + 6] = boneOffsets[b][2];
      }
    }
    keyframes[f] = { t: f * dt, poses };
  }

  return {
    duration: clip.duration,
    fps: clip.fps,
    boneCount: 20,
    boneNames: boneNames.slice(),
    keyframes,
    meta: {
      sourceSchema: clip.schema ?? 'vaektor.human-motion.v1',
      mirrorX,
      rootScale: Number(rootScale.toFixed(6)),
    },
  };
}

// Pack root trajectory into VÆKTOR VKP1-ready 7-float SE(3) poses (WXYZ + XYZ)
export function clipToVkp1Frames(clip) {
  if (!clip || !clip.rootPositions || !clip.localQuats) {
    throw new TypeError('clipToVkp1Frames requires a valid motion clip');
  }
  const n = clip.frameCount;
  const jc = clip.jointCount ?? HUMAN_RIG_JOINT_COUNT;
  const out = new Float64Array(n * 7);
  for (let f = 0; f < n; f++) {
    const qo = f * jc * 4;
    const ro = f * 3;
    const oo = f * 7;
    out[oo] = clip.localQuats[qo];
    out[oo + 1] = clip.localQuats[qo + 1];
    out[oo + 2] = clip.localQuats[qo + 2];
    out[oo + 3] = clip.localQuats[qo + 3];
    out[oo + 4] = clip.rootPositions[ro];
    out[oo + 5] = clip.rootPositions[ro + 1];
    out[oo + 6] = clip.rootPositions[ro + 2];
  }
  return out;
}

// Expose internal helpers cleanly for sibling codecs
export {
  qNorm,
  qMul,
  qConj,
  qDot,
  qFromAxisAngle,
  qFromMat3,
  qToMat3,
  enforceQuatContinuity,
  convexHull2D,
  distToConvexPolygon2D,
};
