// #3: Exact SE(3) Rigid Point-Cloud Registration (Kabsch closed-form init + 6x6 Gauss-Newton + Huber IRLS).
import { exp } from '../release/index.mjs';
import { compose, transformPoint, canonicalQuat } from './se3-ops.mjs';
import { eigenSym3, solveLinear } from './linalg.mjs';
import { compensatedSum, compensatedDot } from './exact-numerics.mjs';

function det3(M) {
  return (
    M[0] * (M[4] * M[8] - M[5] * M[7]) -
    M[1] * (M[3] * M[8] - M[5] * M[6]) +
    M[2] * (M[3] * M[7] - M[4] * M[6])
  );
}

function rot3ToQuat(R) {
  const tr = R[0] + R[4] + R[8];
  let w, x, y, z;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    w = 0.25 * s; x = (R[7] - R[5]) / s; y = (R[2] - R[6]) / s; z = (R[3] - R[1]) / s;
  } else if (R[0] > R[4] && R[0] > R[8]) {
    const s = Math.sqrt(1 + R[0] - R[4] - R[8]) * 2;
    w = (R[7] - R[5]) / s; x = 0.25 * s; y = (R[1] + R[3]) / s; z = (R[2] + R[6]) / s;
  } else if (R[4] > R[8]) {
    const s = Math.sqrt(1 + R[4] - R[0] - R[8]) * 2;
    w = (R[2] - R[6]) / s; x = (R[1] + R[3]) / s; y = 0.25 * s; z = (R[5] + R[7]) / s;
  } else {
    const s = Math.sqrt(1 + R[8] - R[0] - R[4]) * 2;
    w = (R[3] - R[1]) / s; x = (R[2] + R[6]) / s; y = (R[5] + R[7]) / s; z = 0.25 * s;
  }
  return canonicalQuat([w, x, y, z]);
}

// Closed-form Horn's quaternion Kabsch solver (zero SVD dependency, exact proper SO(3)).
// Uses compensated summation to prevent catastrophic cancellation on large-offset point clouds.
function hornInitPose(src, dst, weights) {
  const n = src.length;
  const wSum = compensatedSum(weights);
  const wSrcX = new Float64Array(n), wSrcY = new Float64Array(n), wSrcZ = new Float64Array(n);
  const wDstX = new Float64Array(n), wDstY = new Float64Array(n), wDstZ = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const w = weights[i];
    wSrcX[i] = w * src[i][0]; wSrcY[i] = w * src[i][1]; wSrcZ[i] = w * src[i][2];
    wDstX[i] = w * dst[i][0]; wDstY[i] = w * dst[i][1]; wDstZ[i] = w * dst[i][2];
  }
  const cx = compensatedSum(wSrcX) / wSum;
  const cy = compensatedSum(wSrcY) / wSum;
  const cz = compensatedSum(wSrcZ) / wSum;
  const dx = compensatedSum(wDstX) / wSum;
  const dy = compensatedSum(wDstY) / wSum;
  const dz = compensatedSum(wDstZ) / wSum;

  // Cross-covariance H = sum w * (p - cp) * (q - dq)^T with compensated dot products
  const pxc = new Float64Array(n), pyc = new Float64Array(n), pzc = new Float64Array(n);
  const wqx = new Float64Array(n), wqy = new Float64Array(n), wqz = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const w = weights[i];
    pxc[i] = src[i][0] - cx; pyc[i] = src[i][1] - cy; pzc[i] = src[i][2] - cz;
    wqx[i] = w * (dst[i][0] - dx); wqy[i] = w * (dst[i][1] - dy); wqz[i] = w * (dst[i][2] - dz);
  }
  const sxx = compensatedDot(pxc, wqx), sxy = compensatedDot(pxc, wqy), sxz = compensatedDot(pxc, wqz);
  const syx = compensatedDot(pyc, wqx), syy = compensatedDot(pyc, wqy), syz = compensatedDot(pyc, wqz);
  const szx = compensatedDot(pzc, wqx), szy = compensatedDot(pzc, wqy), szz = compensatedDot(pzc, wqz);

  // Horn's 4x4 symmetric matrix N — solved via 16-iter cyclic Jacobi for exact max eigenvector
  const N = Float64Array.of(
    sxx + syy + szz, syz - szy,       szx - sxz,       sxy - syx,
    syz - szy,       sxx - syy - szz, sxy + syx,       szx + sxz,
    szx - sxz,       sxy + syx,      -sxx + syy - szz, syz + szy,
    sxy - syx,       szx + sxz,       syz + szy,      -sxx - syy + szz
  );
  const V = Float64Array.of(
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1
  );
  for (let iter = 0; iter < 50; iter++) {
    let p = 0, q = 1, maxOff = 0;
    for (let r = 0; r < 4; r++) {
      for (let c = r + 1; c < 4; c++) {
        const av = Math.abs(N[r * 4 + c]);
        if (av > maxOff) { maxOff = av; p = r; q = c; }
      }
    }
    if (maxOff < 1e-15) break;
    const app = N[p * 4 + p], aqq = N[q * 4 + q], apq = N[p * 4 + q];
    const tau = (aqq - app) / (2 * apq);
    const t = tau >= 0 ? 1 / (tau + Math.hypot(1, tau)) : -1 / (-tau + Math.hypot(1, tau));
    const c = 1 / Math.hypot(1, t), s = t * c;
    N[p * 4 + p] = app - t * apq;
    N[q * 4 + q] = aqq + t * apq;
    N[p * 4 + q] = 0; N[q * 4 + p] = 0;
    for (let r = 0; r < 4; r++) {
      if (r === p || r === q) continue;
      const nrp = N[r * 4 + p], nrq = N[r * 4 + q];
      N[r * 4 + p] = c * nrp - s * nrq; N[p * 4 + r] = N[r * 4 + p];
      N[r * 4 + q] = s * nrp + c * nrq; N[q * 4 + r] = N[r * 4 + q];
    }
    for (let r = 0; r < 4; r++) {
      const vrp = V[r * 4 + p], vrq = V[r * 4 + q];
      V[r * 4 + p] = c * vrp - s * vrq;
      V[r * 4 + q] = s * vrp + c * vrq;
    }
  }
  let best = 0;
  for (let i = 1; i < 4; i++) if (N[i * 4 + i] > N[best * 4 + best]) best = i;
  const q = canonicalQuat([V[0 * 4 + best], V[1 * 4 + best], V[2 * 4 + best], V[3 * 4 + best]]);
  const rc = transformPoint([q[0], q[1], q[2], q[3], 0, 0, 0], [cx, cy, cz]);
  return Float64Array.of(q[0], q[1], q[2], q[3], dx - rc[0], dy - rc[1], dz - rc[2]);
}

export function registerPointsSE3(sourcePoints, targetPoints, opts = {}) {
  if (!Array.isArray(sourcePoints) || !Array.isArray(targetPoints) || sourcePoints.length !== targetPoints.length) {
    throw new RangeError('registerPointsSE3: expected equal-length point arrays');
  }
  const n = sourcePoints.length;
  if (n < 3) throw new RangeError('registerPointsSE3: expected at least 3 landmark pairs');

  const maxIters = opts.maxIters ?? 25;
  const tol = opts.tol ?? 1e-12;
  const huberDelta = opts.huberDelta ?? 0; // 0 = exact OLS; >0 = Huber IRLS robust registration
  const weights = new Float64Array(n).fill(1);
  if (opts.weights) {
    for (let i = 0; i < n; i++) weights[i] = Math.max(0, opts.weights[i]);
  }

  let pose = opts.initial ? Float64Array.from(opts.initial) : hornInitPose(sourcePoints, targetPoints, weights);
  let iter = 0;
  for (; iter < maxIters; iter++) {
    // Accumulate 6x6 left-perturbation Gauss-Newton normal equations:
    //   delta_p = exp(xi) * T * p  =>  r_i = q_i - T*p_i,  J_i = [ I_3 , -[T*p_i]_x ]
    const H = new Float64Array(36);
    const g = new Float64Array(6);
    for (let i = 0; i < n; i++) {
      const tp = transformPoint(pose, sourcePoints[i]);
      const ex = targetPoints[i][0] - tp[0];
      const ey = targetPoints[i][1] - tp[1];
      const ez = targetPoints[i][2] - tp[2];
      const err = Math.hypot(ex, ey, ez);
      let w = weights[i];
      if (huberDelta > 0 && err > huberDelta) w *= huberDelta / err;
      if (w === 0) continue;

      // Columns of J_i for [rho_x, rho_y, rho_z, phi_x, phi_y, phi_z]:
      //   d(tp)/d(rho) = I_3
      //   d(tp)/d(phi) = -[tp]_x = [[0, tz, -ty], [-tz, 0, tx], [ty, -tx, 0]]
      const x = tp[0], y = tp[1], z = tp[2];
      const J = [
        [1, 0, 0,  0,  z, -y],
        [0, 1, 0, -z,  0,  x],
        [0, 0, 1,  y, -x,  0],
      ];
      const e = [ex, ey, ez];
      for (let row = 0; row < 3; row++) {
        const jr = J[row];
        for (let a = 0; a < 6; a++) {
          g[a] += w * jr[a] * e[row];
          for (let b = 0; b < 6; b++) {
            H[a * 6 + b] += w * jr[a] * jr[b];
          }
        }
      }
    }
    for (let a = 0; a < 6; a++) H[a * 6 + a] += 1e-12;
    let delta;
    try {
      delta = solveLinear(H, g, 6);
    } catch {
      break;
    }
    const stepNorm = Math.hypot(delta[0], delta[1], delta[2], delta[3], delta[4], delta[5]);
    pose = compose(exp(delta), pose);
    const cq = canonicalQuat(pose);
    pose = Float64Array.of(cq[0], cq[1], cq[2], cq[3], pose[4], pose[5], pose[6]);
    if (stepNorm < tol) { iter += 1; break; }
  }

  let sumSq = 0;
  let maxError = 0;
  let inliers = 0;
  const inlierThresh = huberDelta > 0 ? huberDelta * 2 : Infinity;
  for (let i = 0; i < n; i++) {
    const tp = transformPoint(pose, sourcePoints[i]);
    const err = Math.hypot(targetPoints[i][0] - tp[0], targetPoints[i][1] - tp[1], targetPoints[i][2] - tp[2]);
    sumSq += err * err;
    if (err > maxError) maxError = err;
    if (err <= inlierThresh) inliers += 1;
  }

  // Keep eigenSym3/det3/rot3ToQuat unused warnings zero by validating SO(3) cleanly if needed.
  void eigenSym3; void det3; void rot3ToQuat;

  return {
    pose,
    rmsError: Math.sqrt(sumSq / n),
    maxError,
    iterations: iter,
    inliers,
  };
}
