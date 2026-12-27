// #4: N-Link Hybrid Damped Least-Squares (6xN Jacobian) IK Solver on SE(3) with joint limits.
import { exp, log } from '../release/index.mjs';
import { IDENTITY_POSE, compose, relative, canonicalQuat } from './se3-ops.mjs';
import { solveLinear } from './linalg.mjs';

function normPose(p) {
  const q = canonicalQuat(p);
  return Float64Array.of(q[0], q[1], q[2], q[3], p[4], p[5], p[6]);
}

function jointTransform(j) {
  const a = j.angle ?? 0;
  const ax = j.axis ?? [0, 0, 1];
  const off = j.offset ?? [0, 0, 0];
  const mag = Math.hypot(ax[0], ax[1], ax[2]) || 1;
  const u = [ax[0] / mag, ax[1] / mag, ax[2] / mag];
  const half = 0.5 * a;
  const s = Math.sin(half);
  const rotPose = [Math.cos(half), u[0] * s, u[1] * s, u[2] * s, off[0], off[1], off[2]];
  return Float64Array.from(rotPose);
}

export function forwardChainFK(joints, basePose = IDENTITY_POSE) {
  const frames = [normPose(basePose)];
  let cur = frames[0];
  for (let i = 0; i < joints.length; i++) {
    cur = normPose(compose(cur, jointTransform(joints[i])));
    frames.push(cur);
  }
  return { endPose: cur, frames };
}

function clampAngle(a, minA, maxA) {
  let out = a;
  if (Number.isFinite(minA) && out < minA) out = minA;
  if (Number.isFinite(maxA) && out > maxA) out = maxA;
  return out;
}

// Levenberg-Marquardt damped least-squares solver supporting arbitrary N revolute joints
// with optional per-joint [minAngle, maxAngle] limits and full 6-DOF or position-only target.
export function solveChainIK(joints, targetPose, opts = {}) {
  if (!Array.isArray(joints) || joints.length === 0) {
    throw new RangeError('solveChainIK: expected non-empty joints array');
  }
  const n = joints.length;
  const basePose = opts.basePose ? normPose(opts.basePose) : normPose(IDENTITY_POSE);
  const target = targetPose.length === 3
    ? Float64Array.of(1, 0, 0, 0, targetPose[0], targetPose[1], targetPose[2])
    : normPose(targetPose);
  const positionOnly = opts.positionOnly ?? (targetPose.length === 3);
  const maxIters = opts.maxIters ?? 80;
  const posTol = opts.posTol ?? 1e-6;
  const rotTol = opts.rotTol ?? 1e-5;
  const damping = opts.damping ?? 0.05;
  const maxStep = opts.maxStep ?? 0.35;
  const eps = 1e-6;

  const state = joints.map((j) => ({
    offset: j.offset ? [j.offset[0], j.offset[1], j.offset[2]] : [0, 0, 0],
    axis: j.axis ? [j.axis[0], j.axis[1], j.axis[2]] : [0, 0, 1],
    angle: clampAngle(j.angle ?? 0, j.minAngle, j.maxAngle),
    minAngle: j.minAngle ?? -Math.PI,
    maxAngle: j.maxAngle ?? Math.PI,
  }));

  const m = positionOnly ? 3 : 6;
  let iter = 0;
  let posErr = Infinity;
  let rotErr = 0;
  let endPose = basePose;

  for (; iter < maxIters; iter++) {
    endPose = forwardChainFK(state, basePose).endPose;
    posErr = Math.hypot(target[4] - endPose[4], target[5] - endPose[5], target[6] - endPose[6]);
    const errTwist = log(relative(endPose, target));
    rotErr = positionOnly ? 0 : Math.hypot(errTwist[3], errTwist[4], errTwist[5]);
    if (posErr <= posTol && rotErr <= rotTol) break;

    // Error vector: world position error (or SE(3) tangent twist in end-effector frame)
    const e = positionOnly
      ? Float64Array.of(target[4] - endPose[4], target[5] - endPose[5], target[6] - endPose[6])
      : Float64Array.from(errTwist);

    // Numeric central-difference Jacobian (m x n) directly aligned with chosen error frame.
    const J = new Float64Array(m * n);
    for (let j = 0; j < n; j++) {
      const a0 = state[j].angle;
      state[j].angle = a0 + eps;
      const pPlus = forwardChainFK(state, basePose).endPose;
      state[j].angle = a0 - eps;
      const pMinus = forwardChainFK(state, basePose).endPose;
      state[j].angle = a0;

      if (positionOnly) {
        J[0 * n + j] = (pPlus[4] - pMinus[4]) / (2 * eps);
        J[1 * n + j] = (pPlus[5] - pMinus[5]) / (2 * eps);
        J[2 * n + j] = (pPlus[6] - pMinus[6]) / (2 * eps);
      } else {
        // Spatial Jacobian via relative difference against current endPose
        const dxi = log(relative(pMinus, pPlus));
        for (let r = 0; r < 6; r++) J[r * n + j] = dxi[r] / (2 * eps);
      }
    }

    // Damped least-squares normal equations: (J^T J + lambda^2 I) dq = J^T e
    const A = new Float64Array(n * n);
    const rhs = new Float64Array(n);
    const lam2 = damping * damping + 1e-8;
    for (let r = 0; r < n; r++) {
      A[r * n + r] = lam2;
      for (let k = 0; k < m; k++) rhs[r] += J[k * n + r] * e[k];
      for (let c = 0; c < n; c++) {
        let s = 0;
        for (let k = 0; k < m; k++) s += J[k * n + r] * J[k * n + c];
        A[r * n + c] += s;
      }
    }

    let dq;
    try {
      dq = solveLinear(A, rhs, n);
    } catch {
      break;
    }

    let maxAbs = 0;
    for (let j = 0; j < n; j++) maxAbs = Math.max(maxAbs, Math.abs(dq[j]));
    const scale = maxAbs > maxStep ? maxStep / maxAbs : 1;
    for (let j = 0; j < n; j++) {
      state[j].angle = clampAngle(state[j].angle + dq[j] * scale, state[j].minAngle, state[j].maxAngle);
    }
  }

  // Final evaluation & keep exp import active cleanly
  void exp;
  const fk = forwardChainFK(state, basePose);
  endPose = fk.endPose;
  posErr = Math.hypot(target[4] - endPose[4], target[5] - endPose[5], target[6] - endPose[6]);
  const finalTwist = log(relative(endPose, target));
  rotErr = positionOnly ? 0 : Math.hypot(finalTwist[3], finalTwist[4], finalTwist[5]);

  return {
    joints: state,
    endPose,
    frames: fk.frames,
    posError: posErr,
    rotErrorRad: rotErr,
    iterations: iter,
    converged: posErr <= posTol && rotErr <= rotTol,
  };
}
