// #2: Exact SE(3) Fréchet / Karcher Geodesic Mean, 6x6 Tangent Covariance & Mahalanobis Distance.
import { exp, log } from '../release/index.mjs';
import { compose, relative, canonicalQuat } from './se3-ops.mjs';
import { invertMatrix, matVec } from './linalg.mjs';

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

  for (; iter < maxIters; iter++) {
    const acc = new Float64Array(6);
    for (let i = 0; i < n; i++) {
      if (wArr[i] === 0) continue;
      const xi = log(relative(mean, poses[i]));
      for (let k = 0; k < 6; k++) acc[k] += wArr[i] * xi[k];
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
  for (let i = 0; i < n; i++) {
    const xi = log(relative(mu, poses[i]));
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        cov[r * 6 + c] += xi[r] * xi[c];
      }
    }
  }
  for (let k = 0; k < 36; k++) cov[k] /= denom;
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
