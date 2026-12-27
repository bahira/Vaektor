// #5: Manifold-Exact Full 6-DOF SE(3) Error-State Extended Kalman Filter (SE(3)-EKF).
// Tracks pose T in SE(3) + 6x6 left-tangent covariance P with Mahalanobis chi^2 outlier gating.
import { exp, log, jacobianInverse } from '../release/index.mjs';
import { IDENTITY_POSE, compose, relative, canonicalQuat } from './se3-ops.mjs';
import { adjointSE3, eye, invertMatrix, matMul, matVec, transpose } from './linalg.mjs';

function normPose(p) {
  const q = canonicalQuat(p);
  return Float64Array.of(q[0], q[1], q[2], q[3], p[4], p[5], p[6]);
}

function diag6(vals) {
  const out = new Float64Array(36);
  const arr = typeof vals === 'number' ? [vals, vals, vals, vals, vals, vals] : vals;
  for (let i = 0; i < 6; i++) out[i * 6 + i] = arr[i];
  return out;
}

function addMat(A, B) {
  const out = new Float64Array(A.length);
  for (let i = 0; i < A.length; i++) out[i] = A[i] + B[i];
  return out;
}

function subMat(A, B) {
  const out = new Float64Array(A.length);
  for (let i = 0; i < A.length; i++) out[i] = A[i] - B[i];
  return out;
}

export function createSE3EKF(opts = {}) {
  const initialPose = normPose(opts.initialPose ?? IDENTITY_POSE);
  const initialCov = opts.initialCovariance ? Float64Array.from(opts.initialCovariance) : diag6(opts.initialVar ?? 1e-2);
  const gateChi2 = opts.gateChi2 ?? 16.8119; // 99% chi^2 threshold for 6 DOF

  let pose = Float64Array.from(initialPose);
  let P = Float64Array.from(initialCov);
  let accepted = 0;
  let rejected = 0;

  function predict(twistVel, dt, Q = 1e-4) {
    const step = Float64Array.of(
      twistVel[0] * dt, twistVel[1] * dt, twistVel[2] * dt,
      twistVel[3] * dt, twistVel[4] * dt, twistVel[5] * dt
    );
    const dT = exp(step);
    pose = normPose(compose(pose, dT));

    // Propagate right-invariant error covariance: P = F P F^T + Q, F = Ad(dT^{-1})
    const invDT = relative(dT, IDENTITY_POSE);
    const F = adjointSE3(invDT);
    const Qmat = Q.length === 36 ? Q : diag6(typeof Q === 'number' ? Q * Math.max(dt, 1e-6) : Q);
    const FP = matMul(F, P, 6, 6, 6);
    const FT = transpose(F, 6, 6);
    P = addMat(matMul(FP, FT, 6, 6, 6), Qmat);
    return state();
  }

  function update(measuredPose, R = 1e-3, useGate = true) {
    const z = normPose(measuredPose);
    const innov = log(relative(pose, z));
    const Rmat = R.length === 36 ? R : diag6(R);

    // Innovation covariance S = P + R
    const S = addMat(P, Rmat);
    const Sinv = invertMatrix(S, 6);

    // Mahalanobis squared distance d^2 = r^T S^{-1} r
    const SinvR = matVec(Sinv, innov, 6, 6);
    let d2 = 0;
    for (let i = 0; i < 6; i++) d2 += innov[i] * SinvR[i];

    if (useGate && d2 > gateChi2) {
      rejected += 1;
      return { accepted: false, mahalanobis2: d2, innovation: innov, state: state() };
    }

    accepted += 1;
    // Kalman gain K = P S^{-1}
    const K = matMul(P, Sinv, 6, 6, 6);
    const dx = matVec(K, innov, 6, 6);

    // Manifold pose update
    pose = normPose(compose(pose, exp(dx)));

    // Joseph-form PSD covariance update: P = (I - K) P (I - K)^T + K R K^T
    const ImK = subMat(eye(6), K);
    const ImKT = transpose(ImK, 6, 6);
    const term1 = matMul(matMul(ImK, P, 6, 6, 6), ImKT, 6, 6, 6);
    const term2 = matMul(matMul(K, Rmat, 6, 6, 6), transpose(K, 6, 6), 6, 6, 6);
    P = addMat(term1, term2);

    // Reset-chart Jacobian correction J_l(dx)^{-1} when step is non-trivial
    const rotNorm = Math.hypot(dx[3], dx[4], dx[5]);
    if (rotNorm > 1e-6 && Math.abs(Math.sin(0.5 * rotNorm)) > 1e-9) {
      const G = jacobianInverse(dx);
      P = matMul(matMul(G, P, 6, 6, 6), transpose(G, 6, 6), 6, 6, 6);
    }

    return { accepted: true, mahalanobis2: d2, innovation: innov, state: state() };
  }

  function state() {
    return {
      pose: Float64Array.from(pose),
      covariance: Float64Array.from(P),
      accepted,
      rejected,
    };
  }

  function reset(nextPose = initialPose, nextCov = initialCov) {
    pose = normPose(nextPose);
    P = Float64Array.from(nextCov);
    accepted = 0;
    rejected = 0;
  }

  return { predict, update, state, reset };
}
