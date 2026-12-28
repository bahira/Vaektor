// #2: Exact SE(3) Fréchet / Karcher Geodesic Mean, 6x6 Tangent Covariance & Mahalanobis Distance.
import { exp, log } from '../release/index.mjs';
import { compose, relative, canonicalQuat } from './se3-ops.mjs';
import { invertMatrix, matVec } from './linalg.mjs';
import { compensatedSum } from './exact-numerics.mjs';

function normPose(p) {
  const q = canonicalQuat(p);
  return Float64Array.of(q[0], q[1], q[2], q[3], p[4], p[5], p[6]);
}

export function frechetMeanSE3(poses, opts = {}) {
  if (!Array.isArray(poses) || poses.length === 0) {
    throw new RangeError('frechetMeanSE3: expected non-empty pose array');
  }
  const n = poses.length;
  if (n === 1) return { mean: normPose(poses[0]), iterations: 0, residual: 0, converged: true };

  const weights = opts.weights ?? null;
  let wSum = 0;
  const wArr = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const wi = weights ? weights[i] : 1;
    if (!Number.isFinite(wi) || wi < 0) throw new RangeError(`Invalid weight at index ${i}`);
    wArr[i] = wi;
    wSum += wi;
  }
  if (!(wSum > 0)) throw new RangeError('frechetMeanSE3: total weight must be positive');
  for (let i = 0; i < n; i++) wArr[i] /= wSum;

  const maxIters = opts.maxIters ?? 40;
  const tol = opts.tol ?? 1e-12;
  let mean = normPose(opts.initial ?? poses[0]);
  let iter = 0;
  let residual = Infinity;

  const xis = new Array(n);
  const compBuf = new Float64Array(n);
  for (; iter < maxIters; iter++) {
    for (let i = 0; i < n; i++) {
      xis[i] = wArr[i] === 0 ? null : log(relative(mean, poses[i]));
    }
    const acc = new Float64Array(6);
    for (let k = 0; k < 6; k++) {
      for (let i = 0; i < n; i++) {
        compBuf[i] = xis[i] ? wArr[i] * xis[i][k] : 0;
      }
      acc[k] = compensatedSum(compBuf);
    }
    residual = Math.hypot(acc[0], acc[1], acc[2], acc[3], acc[4], acc[5]);
    mean = normPose(compose(mean, exp(acc)));
    if (residual < tol) {
      iter += 1;
      break;
    }
  }
  return { mean, iterations: iter, residual, converged: residual < tol };
}

export function poseCovarianceSE3(poses, meanPose = null, opts = {}) {
  if (!Array.isArray(poses) || poses.length === 0) {
    throw new RangeError('poseCovarianceSE3: expected non-empty pose array');
  }
  const mu = meanPose ? normPose(meanPose) : frechetMeanSE3(poses, opts).mean;
  const n = poses.length;
  const denom = opts.population ? n : Math.max(1, n - 1);
  const cov = new Float64Array(36);
  const xis = new Array(n);
  for (let i = 0; i < n; i++) xis[i] = log(relative(mu, poses[i]));
  const terms = new Float64Array(n);
  for (let r = 0; r < 6; r++) {
    for (let c = r; c < 6; c++) {
      for (let i = 0; i < n; i++) terms[i] = xis[i][r] * xis[i][c];
      const v = compensatedSum(terms) / denom;
      cov[r * 6 + c] = v;
      cov[c * 6 + r] = v; // enforce exact symmetry
    }
  }
  return { mean: mu, covariance: cov };
}

export function mahalanobisSE3(pose, meanPose, covariance, damping = 1e-12) {
  const xi = log(relative(meanPose, pose));
  const reg = new Float64Array(36);
  reg.set(covariance);
  if (damping > 0) {
    for (let i = 0; i < 6; i++) reg[i * 6 + i] += damping;
  }
  const invCov = invertMatrix(reg, 6);
  const tmp = matVec(invCov, xi, 6, 6);
  let d2 = 0;
  for (let i = 0; i < 6; i++) d2 += xi[i] * tmp[i];
  return Math.sqrt(Math.max(0, d2));
}
