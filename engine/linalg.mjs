// Internal zero-dependency Float64 linear algebra helpers for SE(3) engine modules.
// Uses partial-pivoted Gaussian elimination with compensated iterative refinement,
// SPD Cholesky fast-path, and exact Jacobi Gram spectral norm (from xeno-algebraic-jewels).

import { compensatedDot } from './exact-numerics.mjs';

export const toF64 = (a) => (a instanceof Float64Array ? a : Float64Array.from(a));

export function matMul(A, B, rowsA, colsA, colsB) {
  const out = new Float64Array(rowsA * colsB);
  for (let i = 0; i < rowsA; i++) {
    const rowOff = i * colsA;
    const outOff = i * colsB;
    for (let k = 0; k < colsA; k++) {
      const a = A[rowOff + k];
      if (a === 0) continue;
      const bOff = k * colsB;
      for (let j = 0; j < colsB; j++) {
        out[outOff + j] += a * B[bOff + j];
      }
    }
  }
  return out;
}

export function matVec(A, v, rows, cols) {
  const out = new Float64Array(rows);
  for (let i = 0; i < rows; i++) {
    let s = 0;
    const off = i * cols;
    for (let j = 0; j < cols; j++) s += A[off + j] * v[j];
    out[i] = s;
  }
  return out;
}

export function transpose(A, rows, cols) {
  const out = new Float64Array(rows * cols);
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      out[j * rows + i] = A[i * cols + j];
    }
  }
  return out;
}

export function eye(n) {
  const out = new Float64Array(n * n);
  for (let i = 0; i < n; i++) out[i * n + i] = 1;
  return out;
}

export function solveLinear(A, b, n) {
  const M = new Float64Array(n * n);
  M.set(A);
  const x = new Float64Array(n);
  x.set(b);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col * n + col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r * n + col]);
      if (v > maxAbs) { maxAbs = v; pivotRow = r; }
    }
    if (maxAbs < 1e-15 || !Number.isFinite(maxAbs)) {
      throw new RangeError('Singular or ill-conditioned linear system');
    }
    if (pivotRow !== col) {
      for (let c = col; c < n; c++) {
        const tmp = M[col * n + c];
        M[col * n + c] = M[pivotRow * n + c];
        M[pivotRow * n + c] = tmp;
      }
      const tb = x[col];
      x[col] = x[pivotRow];
      x[pivotRow] = tb;
    }
    const diag = M[col * n + col];
    for (let r = col + 1; r < n; r++) {
      const f = M[r * n + col] / diag;
      if (f === 0) continue;
      M[r * n + col] = 0;
      for (let c = col + 1; c < n; c++) M[r * n + c] -= f * M[col * n + c];
      x[r] -= f * x[col];
    }
  }

  for (let r = n - 1; r >= 0; r--) {
    let s = x[r];
    for (let c = r + 1; c < n; c++) s -= M[r * n + c] * x[c];
    x[r] = s / M[r * n + r];
  }

  // 1-step compensated iterative refinement against original A, b
  const res = new Float64Array(n);
  let maxRes = 0;
  for (let r = 0; r < n; r++) {
    const rowAx = compensatedDot(A.subarray ? A.subarray(r * n, r * n + n) : A.slice(r * n, r * n + n), x);
    res[r] = b[r] - rowAx;
    const ar = Math.abs(res[r]);
    if (ar > maxRes) maxRes = ar;
  }
  if (maxRes > 0 && Number.isFinite(maxRes)) {
    // Factor-free back-solve on original M via single fresh LU only when residual is noticeable
    let bNorm = 0;
    for (let r = 0; r < n; r++) { const ab = Math.abs(b[r]); if (ab > bNorm) bNorm = ab; }
    if (maxRes > 1e-15 * Math.max(1, bNorm)) {
      try {
        const M2 = new Float64Array(n * n);
        M2.set(A);
        const dx = new Float64Array(n);
        dx.set(res);
        for (let col = 0; col < n; col++) {
          let pr = col, ma = Math.abs(M2[col * n + col]);
          for (let r = col + 1; r < n; r++) {
            const v = Math.abs(M2[r * n + col]);
            if (v > ma) { ma = v; pr = r; }
          }
          if (ma < 1e-15 || !Number.isFinite(ma)) throw new Error('skip');
          if (pr !== col) {
            for (let c = col; c < n; c++) { const tmp = M2[col * n + c]; M2[col * n + c] = M2[pr * n + c]; M2[pr * n + c] = tmp; }
            const td = dx[col]; dx[col] = dx[pr]; dx[pr] = td;
          }
          const diag = M2[col * n + col];
          for (let r = col + 1; r < n; r++) {
            const f = M2[r * n + col] / diag;
            if (f === 0) continue;
            M2[r * n + col] = 0;
            for (let c = col + 1; c < n; c++) M2[r * n + c] -= f * M2[col * n + c];
            dx[r] -= f * dx[col];
          }
        }
        for (let r = n - 1; r >= 0; r--) {
          let s = dx[r];
          for (let c = r + 1; c < n; c++) s -= M2[r * n + c] * dx[c];
          dx[r] = s / M2[r * n + r];
        }
        const cand = new Float64Array(n);
        for (let r = 0; r < n; r++) cand[r] = x[r] + dx[r];
        let nextMaxRes = 0;
        for (let r = 0; r < n; r++) {
          const rowAx = compensatedDot(A.subarray ? A.subarray(r * n, r * n + n) : A.slice(r * n, r * n + n), cand);
          const ar = Math.abs(b[r] - rowAx);
          if (ar > nextMaxRes) nextMaxRes = ar;
        }
        if (nextMaxRes < maxRes) x.set(cand);
      } catch {
        // Keep initial pivoted Gaussian solution
      }
    }
  }
  return x;
}

// SPD Cholesky L*L^T linear solver with compensated dot products.
// Throws RangeError if matrix is not strictly positive definite.
export function solveCholesky(A, b, n) {
  const L = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    const iOff = i * n;
    for (let j = 0; j <= i; j++) {
      const jOff = j * n;
      let sum = A[iOff + j];
      if (j > 0) {
        sum -= compensatedDot(L.subarray(iOff, iOff + j), L.subarray(jOff, jOff + j));
      }
      if (i === j) {
        if (!(sum > 1e-15) || !Number.isFinite(sum)) {
          throw new RangeError('solveCholesky: matrix is not positive definite');
        }
        L[iOff + j] = Math.sqrt(sum);
      } else {
        L[iOff + j] = sum / L[jOff + j];
      }
    }
  }
  // Forward substitution L y = b
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const iOff = i * n;
    let s = b[i];
    if (i > 0) s -= compensatedDot(L.subarray(iOff, iOff + i), y.subarray(0, i));
    y[i] = s / L[iOff + i];
  }
  // Back substitution L^T x = y
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = y[i];
    for (let k = i + 1; k < n; k++) s -= L[k * n + i] * x[k];
    x[i] = s / L[i * n + i];
  }
  return x;
}

// Exact largest singular value sigma_max(M) for arbitrary rows x cols matrix M
// via cyclic Jacobi eigendecomposition of the smaller Gram matrix (M*M^T or M^T*M).
export function svdMaxSpectralNorm(M, rows, cols) {
  if (rows <= 0 || cols <= 0) return 0;
  const useLeft = rows <= cols;
  const g = useLeft ? rows : cols;
  const kLen = useLeft ? cols : rows;
  const G = new Float64Array(g * g);

  for (let i = 0; i < g; i++) {
    for (let j = i; j < g; j++) {
      let s = 0;
      if (useLeft) {
        const ri = i * cols;
        const rj = j * cols;
        for (let k = 0; k < kLen; k++) s += M[ri + k] * M[rj + k];
      } else {
        for (let k = 0; k < kLen; k++) s += M[k * cols + i] * M[k * cols + j];
      }
      G[i * g + j] = s;
      G[j * g + i] = s;
    }
  }

  if (g === 1) return Math.sqrt(Math.max(0, G[0]));
  if (g === 2) {
    // Closed-form 5-FLOP sigma_max for 2xD (matches xj_mat2_sigma_max)
    const a = G[0], b = G[1], d = G[3];
    const tr = a + d;
    const disc = Math.sqrt((a - d) * (a - d) + 4 * b * b);
    return Math.sqrt(Math.max(0, 0.5 * (tr + disc)));
  }

  const maxIters = Math.max(50, g * g * 6);
  for (let iter = 0; iter < maxIters; iter++) {
    let p = 0, q = 1, maxOff = 0;
    for (let r = 0; r < g; r++) {
      for (let c = r + 1; c < g; c++) {
        const v = Math.abs(G[r * g + c]);
        if (v > maxOff) { maxOff = v; p = r; q = c; }
      }
    }
    if (maxOff < 1e-14 * Math.max(1, maxOff)) break;
    if (maxOff < 1e-15) break;
    const app = G[p * g + p];
    const aqq = G[q * g + q];
    const apq = G[p * g + q];
    const tau = (aqq - app) / (2 * apq);
    const t = tau >= 0 ? 1 / (tau + Math.hypot(1, tau)) : -1 / (-tau + Math.hypot(1, tau));
    const c = 1 / Math.hypot(1, t);
    const s = t * c;
    G[p * g + p] = app - t * apq;
    G[q * g + q] = aqq + t * apq;
    G[p * g + q] = 0;
    G[q * g + p] = 0;
    for (let r = 0; r < g; r++) {
      if (r === p || r === q) continue;
      const grp = G[r * g + p];
      const grq = G[r * g + q];
      G[r * g + p] = c * grp - s * grq;
      G[p * g + r] = G[r * g + p];
      G[r * g + q] = s * grp + c * grq;
      G[q * g + r] = G[r * g + q];
    }
  }

  let maxEig = 0;
  for (let i = 0; i < g; i++) {
    if (G[i * g + i] > maxEig) maxEig = G[i * g + i];
  }
  return Math.sqrt(Math.max(0, maxEig));
}

export function invertMatrix(A, n) {
  const M = new Float64Array(n * n);
  M.set(A);
  const inv = eye(n);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col * n + col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r * n + col]);
      if (v > maxAbs) { maxAbs = v; pivotRow = r; }
    }
    if (maxAbs < 1e-15 || !Number.isFinite(maxAbs)) {
      throw new RangeError('Matrix is singular or ill-conditioned');
    }
    if (pivotRow !== col) {
      for (let c = 0; c < n; c++) {
        const tm = M[col * n + c]; M[col * n + c] = M[pivotRow * n + c]; M[pivotRow * n + c] = tm;
        const ti = inv[col * n + c]; inv[col * n + c] = inv[pivotRow * n + c]; inv[pivotRow * n + c] = ti;
      }
    }
    const diag = M[col * n + col];
    const invDiag = 1 / diag;
    for (let c = 0; c < n; c++) {
      M[col * n + c] *= invDiag;
      inv[col * n + c] *= invDiag;
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r * n + col];
      if (f === 0) continue;
      for (let c = 0; c < n; c++) {
        M[r * n + c] -= f * M[col * n + c];
        inv[r * n + c] -= f * inv[col * n + c];
      }
    }
  }
  return inv;
}

export function quatToRot3(q) {
  const w = q[0], x = q[1], y = q[2], z = q[3];
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z;
  const wx = w * x, wy = w * y, wz = w * z;
  return Float64Array.of(
    1 - 2 * (yy + zz), 2 * (xy - wz),     2 * (xz + wy),
    2 * (xy + wz),     1 - 2 * (xx + zz), 2 * (yz - wx),
    2 * (xz - wy),     2 * (yz + wx),     1 - 2 * (xx + yy)
  );
}

// 6x6 SE(3) Adjoint matrix for twist ordering [rho (trans); phi (rot)]:
//   Ad(T) = [ R   [t]_x R ]
//           [ 0       R   ]
export function adjointSE3(pose) {
  const R = quatToRot3(pose);
  const tx = pose[4], ty = pose[5], tz = pose[6];
  const out = new Float64Array(36);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      out[i * 6 + j] = R[i * 3 + j];
      out[(i + 3) * 6 + (j + 3)] = R[i * 3 + j];
    }
  }
  // [t]_x R
  for (let j = 0; j < 3; j++) {
    const r0 = R[0 * 3 + j], r1 = R[1 * 3 + j], r2 = R[2 * 3 + j];
    out[0 * 6 + (j + 3)] = ty * r2 - tz * r1;
    out[1 * 6 + (j + 3)] = tz * r0 - tx * r2;
    out[2 * 6 + (j + 3)] = tx * r1 - ty * r0;
  }
  return out;
}

// Symmetric 3x3 Jacobi eigendecomposition (returns { values[3], vectors[9 col-major] }).
export function eigenSym3(A) {
  const M = Float64Array.from(A);
  const V = Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1);
  for (let iter = 0; iter < 50; iter++) {
    let p = 0, q = 1, maxOff = Math.abs(M[1]);
    if (Math.abs(M[2]) > maxOff) { p = 0; q = 2; maxOff = Math.abs(M[2]); }
    if (Math.abs(M[5]) > maxOff) { p = 1; q = 2; maxOff = Math.abs(M[5]); }
    if (maxOff < 1e-15) break;

    const app = M[p * 3 + p];
    const aqq = M[q * 3 + q];
    const apq = M[p * 3 + q];
    const tau = (aqq - app) / (2 * apq);
    const t = tau >= 0 ? 1 / (tau + Math.hypot(1, tau)) : -1 / (-tau + Math.hypot(1, tau));
    const c = 1 / Math.hypot(1, t);
    const s = t * c;

    M[p * 3 + p] = app - t * apq;
    M[q * 3 + q] = aqq + t * apq;
    M[p * 3 + q] = 0;
    M[q * 3 + p] = 0;
    for (let r = 0; r < 3; r++) {
      if (r === p || r === q) continue;
      const mrp = M[r * 3 + p];
      const mrq = M[r * 3 + q];
      M[r * 3 + p] = c * mrp - s * mrq;
      M[p * 3 + r] = M[r * 3 + p];
      M[r * 3 + q] = s * mrp + c * mrq;
      M[q * 3 + r] = M[r * 3 + q];
    }
    for (let r = 0; r < 3; r++) {
      const vrp = V[r * 3 + p];
      const vrq = V[r * 3 + q];
      V[r * 3 + p] = c * vrp - s * vrq;
      V[r * 3 + q] = s * vrp + c * vrq;
    }
  }
  return { values: Float64Array.of(M[0], M[4], M[8]), vectors: V };
}
