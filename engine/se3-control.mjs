// Pure zero-dependency FP64 SE(3) Lie-group control, kinematics, calibration & trajectory kernels.
// Works identically in Node.js and browsers with zero Node built-ins, zero WASM imports, zero PRNG calls.
//
// Canonical VÆKTOR conventions:
//   - Pose:  [qw, qx, qy, qz, tx, ty, tz] (unit quaternion, scalar-first, canonical hemisphere)
//   - Twist: [vx, vy, vz, wx, wy, wz]     (linear part first, angular part second)
//   - Matrices: row-major flat Float64Array (3x3 => length 9, 6x6 => length 36)

const EPS_SMALL_ANGLE = 0.05;
const RAD2DEG = 180 / Math.PI;

// ---------------------------------------------------------------------------
// Internal validation & linear-algebra primitives
// ---------------------------------------------------------------------------

function assertFiniteNumber(val, label) {
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    throw new RangeError(`${label}: expected finite number`);
  }
  return val;
}

function assertVector(arr, len, label) {
  if (!arr || arr.length !== len) {
    throw new RangeError(`${label}: expected length ${len}`);
  }
  const out = new Float64Array(len);
  for (let i = 0; i < len; i++) {
    const v = arr[i];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      throw new RangeError(`${label}[${i}]: expected finite number`);
    }
    out[i] = v;
  }
  return out;
}

function assertVec3(v, label) {
  return assertVector(v, 3, label);
}

function assertTwist(xi, label) {
  return assertVector(xi, 6, label);
}

function normalizeQuat(q, label = 'quaternion') {
  const w = assertFiniteNumber(q[0], `${label}[0]`);
  const x = assertFiniteNumber(q[1], `${label}[1]`);
  const y = assertFiniteNumber(q[2], `${label}[2]`);
  const z = assertFiniteNumber(q[3], `${label}[3]`);
  const mag = Math.max(Math.abs(w), Math.abs(x), Math.abs(y), Math.abs(z));
  if (!(mag > 0)) {
    throw new RangeError(`${label}: zero quaternion`);
  }
  const sw = w / mag;
  const sx = x / mag;
  const sy = y / mag;
  const sz = z / mag;
  const n = Math.hypot(sw, sx, sy, sz);
  return Float64Array.of(sw / n, sx / n, sy / n, sz / n);
}

// Canonical hemisphere matching engine/se3-ops.mjs (handles theta = pi deterministically).
function canonicalQuat(q, label = 'quaternion') {
  const uq = normalizeQuat(q, label);
  let w = uq[0], x = uq[1], y = uq[2], z = uq[3];
  if (w < 0 || (w === 0 && (x < 0 || (x === 0 && (y < 0 || (y === 0 && z < 0)))))) {
    w = -w; x = -x; y = -y; z = -z;
  }
  return Float64Array.of(
    w === 0 ? 0 : w,
    x === 0 ? 0 : x,
    y === 0 ? 0 : y,
    z === 0 ? 0 : z,
  );
}

function normPose(p, label = 'pose') {
  if (!p || p.length !== 7) {
    throw new RangeError(`${label}: expected pose array of length 7 [qw,qx,qy,qz,tx,ty,tz]`);
  }
  const q = canonicalQuat(p, label);
  const tx = assertFiniteNumber(p[4], `${label}[4]`);
  const ty = assertFiniteNumber(p[5], `${label}[5]`);
  const tz = assertFiniteNumber(p[6], `${label}[6]`);
  return Float64Array.of(q[0], q[1], q[2], q[3], tx, ty, tz);
}

function quatMul(a, b) {
  return Float64Array.of(
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  );
}

function quatConj(q) {
  return Float64Array.of(q[0], -q[1], -q[2], -q[3]);
}

function quatDot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
}

function quatRotate(q, v) {
  const w = q[0], x = q[1], y = q[2], z = q[3];
  const vx = v[0], vy = v[1], vz = v[2];
  const cx = y * vz - z * vy;
  const cy = z * vx - x * vz;
  const cz = x * vy - y * vx;
  return Float64Array.of(
    vx + 2 * (w * cx + (y * cz - z * cy)),
    vy + 2 * (w * cy + (z * cx - x * cz)),
    vz + 2 * (w * cz + (x * cy - y * cx)),
  );
}

function quatToRotMat3(q) {
  const w = q[0], x = q[1], y = q[2], z = q[3];
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z;
  const wx = w * x, wy = w * y, wz = w * z;
  return Float64Array.of(
    1 - 2 * (yy + zz), 2 * (xy - wz),     2 * (xz + wy),
    2 * (xy + wz),     1 - 2 * (xx + zz), 2 * (yz - wx),
    2 * (xz - wy),     2 * (yz + wx),     1 - 2 * (xx + yy),
  );
}

function rotMat3ToQuat(R) {
  const r00 = R[0], r01 = R[1], r02 = R[2];
  const r10 = R[3], r11 = R[4], r12 = R[5];
  const r20 = R[6], r21 = R[7], r22 = R[8];
  const trace = r00 + r11 + r22;
  let w, x, y, z;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1.0);
    w = 0.25 / s;
    x = (r21 - r12) * s;
    y = (r02 - r20) * s;
    z = (r10 - r01) * s;
  } else if (r00 > r11 && r00 > r22) {
    const s = 2.0 * Math.sqrt(1.0 + r00 - r11 - r22);
    w = (r21 - r12) / s;
    x = 0.25 * s;
    y = (r01 + r10) / s;
    z = (r02 + r20) / s;
  } else if (r11 > r22) {
    const s = 2.0 * Math.sqrt(1.0 + r11 - r00 - r22);
    w = (r02 - r20) / s;
    x = (r01 + r10) / s;
    y = 0.25 * s;
    z = (r12 + r21) / s;
  } else {
    const s = 2.0 * Math.sqrt(1.0 + r22 - r00 - r11);
    w = (r10 - r01) / s;
    x = (r02 + r20) / s;
    y = (r12 + r21) / s;
    z = 0.25 * s;
  }
  return canonicalQuat([w, x, y, z]);
}

// Half-angle pure quaternion exponential: exp([0, v]) = [cos(|v|), sin(|v|) * v / |v|].
function pureQuatExp(vx, vy, vz) {
  const th2 = vx * vx + vy * vy + vz * vz;
  const th = Math.sqrt(th2);
  if (th < 1e-8) {
    const k = 1 - th2 / 6 + (th2 * th2) / 120;
    return normalizeQuat([1 - th2 / 2 + (th2 * th2) / 24, vx * k, vy * k, vz * k]);
  }
  const s = Math.sin(th) / th;
  return Float64Array.of(Math.cos(th), vx * s, vy * s, vz * s);
}

// Half-angle pure quaternion logarithm: log(q) = atan2(|v|, w) * v / |v| (shortest hemisphere).
function pureQuatLog(q) {
  const uq = normalizeQuat(q);
  let w = uq[0], x = uq[1], y = uq[2], z = uq[3];
  if (w < 0) {
    w = -w; x = -x; y = -y; z = -z;
  }
  const v = Math.hypot(x, y, z);
  if (v < 1e-12) {
    const k = w > 1e-12 ? 1 / w : 1;
    return Float64Array.of(x * k, y * k, z * k);
  }
  const k = Math.atan2(v, w) / v;
  return Float64Array.of(x * k, y * k, z * k);
}

function quatSlerp(q0In, q1In, t) {
  const q0 = normalizeQuat(q0In);
  let q1 = normalizeQuat(q1In);
  let d = quatDot(q0, q1);
  if (d < 0) {
    q1 = Float64Array.of(-q1[0], -q1[1], -q1[2], -q1[3]);
    d = -d;
  }
  if (d > 1 - 1e-12) {
    return normalizeQuat([
      q0[0] + t * (q1[0] - q0[0]),
      q0[1] + t * (q1[1] - q0[1]),
      q0[2] + t * (q1[2] - q0[2]),
      q0[3] + t * (q1[3] - q0[3]),
    ]);
  }
  const theta = Math.acos(Math.min(1, d));
  const sinT = Math.sin(theta);
  const w0 = Math.sin((1 - t) * theta) / sinT;
  const w1 = Math.sin(t * theta) / sinT;
  return normalizeQuat([
    w0 * q0[0] + w1 * q1[0],
    w0 * q0[1] + w1 * q1[1],
    w0 * q0[2] + w1 * q1[2],
    w0 * q0[3] + w1 * q1[3],
  ]);
}

function poseInv(pose) {
  const p = normPose(pose);
  const iw = p[0], ix = -p[1], iy = -p[2], iz = -p[3];
  const rt = quatRotate([iw, ix, iy, iz], [p[4], p[5], p[6]]);
  return Float64Array.of(iw, ix, iy, iz, -rt[0], -rt[1], -rt[2]);
}

function poseCompose(aIn, bIn) {
  const a = normPose(aIn);
  const b = normPose(bIn);
  const q = quatMul(a, b);
  const rt = quatRotate(a, [b[4], b[5], b[6]]);
  return normPose([q[0], q[1], q[2], q[3], a[4] + rt[0], a[5] + rt[1], a[6] + rt[2]]);
}

function poseRelative(a, b) {
  return poseCompose(poseInv(a), b);
}

// Self-contained SE(3) exponential map: [vx, vy, vz, wx, wy, wz] -> [qw, qx, qy, qz, tx, ty, tz].
function se3Exp(xi) {
  const rho0 = xi[0], rho1 = xi[1], rho2 = xi[2];
  const w0 = xi[3], w1 = xi[4], w2 = xi[5];
  const th2 = w0 * w0 + w1 * w1 + w2 * w2;
  const th = Math.sqrt(th2);
  let qw, qx, qy, qz, B, C;
  if (th < EPS_SMALL_ANGLE) {
    const th4 = th2 * th2;
    const th6 = th4 * th2;
    const h = 0.5 - th2 / 48 + th4 / 3840 - th6 / 645120;
    qw = 1 - th2 / 8 + th4 / 384 - th6 / 46080;
    qx = w0 * h;
    qy = w1 * h;
    qz = w2 * h;
    B = 0.5 - th2 / 24 + th4 / 720 - th6 / 40320;
    C = 1 / 6 - th2 / 120 + th4 / 5040 - th6 / 362880;
  } else {
    const half = 0.5 * th;
    const s = Math.sin(half) / th;
    qw = Math.cos(half);
    qx = w0 * s;
    qy = w1 * s;
    qz = w2 * s;
    const A = Math.sin(th) / th;
    B = (1 - Math.cos(th)) / th2;
    C = (1 - A) / th2;
  }
  const c1x = w1 * rho2 - w2 * rho1;
  const c1y = w2 * rho0 - w0 * rho2;
  const c1z = w0 * rho1 - w1 * rho0;
  const c2x = w1 * c1z - w2 * c1y;
  const c2y = w2 * c1x - w0 * c1z;
  const c2z = w0 * c1y - w1 * c1x;
  return normPose([
    qw, qx, qy, qz,
    rho0 + B * c1x + C * c2x,
    rho1 + B * c1y + C * c2y,
    rho2 + B * c1z + C * c2z,
  ]);
}

// Self-contained SE(3) logarithm map with canonical theta = pi handling and smooth Taylor V^-1.
function se3Log(pose) {
  const p = normPose(pose);
  const w = p[0], x = p[1], y = p[2], z = p[3];
  const tx = p[4], ty = p[5], tz = p[6];
  const v = Math.hypot(x, y, z);
  const th = 2 * Math.atan2(v, w);
  const th2 = th * th;

  let wx, wy, wz, D;
  if (th < EPS_SMALL_ANGLE) {
    let k;
    if (v < 1e-12) {
      k = w > 1e-12 ? 2 / w : 2;
    } else {
      k = th / v;
    }
    wx = x * k;
    wy = y * k;
    wz = z * k;
    const th4 = th2 * th2;
    const th6 = th4 * th2;
    D = 1 / 12 + th2 / 720 + th4 / 30240 + th6 / 1209600;
  } else {
    const k = th / v;
    wx = x * k;
    wy = y * k;
    wz = z * k;
    // Exact V^-1 quadratic coefficient: (1 - (th/2)*cot(th/2)) / th^2; nonsingular at th = pi (w = 0).
    D = (1 - (0.5 * th * w) / v) / th2;
  }

  const c1x = wy * tz - wz * ty;
  const c1y = wz * tx - wx * tz;
  const c1z = wx * ty - wy * tx;
  const c2x = wy * c1z - wz * c1y;
  const c2y = wz * c1x - wx * c1z;
  const c2z = wx * c1y - wy * c1x;
  return Float64Array.of(
    tx - 0.5 * c1x + D * c2x,
    ty - 0.5 * c1y + D * c2y,
    tz - 0.5 * c1z + D * c2z,
    wx, wy, wz,
  );
}

function so3LogFromQuat(q) {
  const cq = canonicalQuat(q);
  const w = cq[0], x = cq[1], y = cq[2], z = cq[3];
  const v = Math.hypot(x, y, z);
  if (v < 1e-12) {
    const k = w > 1e-12 ? 2 / w : 2;
    return Float64Array.of(x * k, y * k, z * k);
  }
  const k = (2 * Math.atan2(v, w)) / v;
  return Float64Array.of(x * k, y * k, z * k);
}

function skew3(v) {
  const x = v[0], y = v[1], z = v[2];
  return Float64Array.of(
     0, -z,  y,
     z,  0, -x,
    -y,  x,  0,
  );
}

function mat3Mul(A, B) {
  const C = new Float64Array(9);
  for (let r = 0; r < 3; r++) {
    const r3 = r * 3;
    const a0 = A[r3], a1 = A[r3 + 1], a2 = A[r3 + 2];
    C[r3]     = a0 * B[0] + a1 * B[3] + a2 * B[6];
    C[r3 + 1] = a0 * B[1] + a1 * B[4] + a2 * B[7];
    C[r3 + 2] = a0 * B[2] + a1 * B[5] + a2 * B[8];
  }
  return C;
}

function mat3Transpose(A) {
  return Float64Array.of(
    A[0], A[3], A[6],
    A[1], A[4], A[7],
    A[2], A[5], A[8],
  );
}

function mat3Det(A) {
  return (
    A[0] * (A[4] * A[8] - A[5] * A[7]) -
    A[1] * (A[3] * A[8] - A[5] * A[6]) +
    A[2] * (A[3] * A[7] - A[4] * A[6])
  );
}

function mat3Inv(A) {
  const d = mat3Det(A);
  if (!Number.isFinite(d) || Math.abs(d) < 1e-18) return null;
  const invD = 1 / d;
  return Float64Array.of(
    (A[4] * A[8] - A[5] * A[7]) * invD,
    (A[2] * A[7] - A[1] * A[8]) * invD,
    (A[1] * A[5] - A[2] * A[4]) * invD,
    (A[5] * A[6] - A[3] * A[8]) * invD,
    (A[0] * A[8] - A[2] * A[6]) * invD,
    (A[2] * A[3] - A[0] * A[5]) * invD,
    (A[3] * A[7] - A[4] * A[6]) * invD,
    (A[1] * A[6] - A[0] * A[7]) * invD,
    (A[0] * A[4] - A[1] * A[3]) * invD,
  );
}

function mat3InfNorm(A) {
  return Math.max(
    Math.abs(A[0]) + Math.abs(A[1]) + Math.abs(A[2]),
    Math.abs(A[3]) + Math.abs(A[4]) + Math.abs(A[5]),
    Math.abs(A[6]) + Math.abs(A[7]) + Math.abs(A[8]),
  );
}

function mat3OneNorm(A) {
  return Math.max(
    Math.abs(A[0]) + Math.abs(A[3]) + Math.abs(A[6]),
    Math.abs(A[1]) + Math.abs(A[4]) + Math.abs(A[7]),
    Math.abs(A[2]) + Math.abs(A[5]) + Math.abs(A[8]),
  );
}

function setBlock3x3(dst6, rowOff, colOff, blk3) {
  for (let r = 0; r < 3; r++) {
    const di = (rowOff + r) * 6 + colOff;
    const si = r * 3;
    dst6[di]     = blk3[si];
    dst6[di + 1] = blk3[si + 1];
    dst6[di + 2] = blk3[si + 2];
  }
}

function solveLinearSystem(AIn, bIn, n) {
  const M = new Float64Array(n * n);
  const rhs = new Float64Array(n);
  M.set(AIn);
  rhs.set(bIn);

  for (let k = 0; k < n; k++) {
    let pivotRow = k;
    let pivotAbs = Math.abs(M[k * n + k]);
    for (let r = k + 1; r < n; r++) {
      const av = Math.abs(M[r * n + k]);
      if (av > pivotAbs) {
        pivotAbs = av;
        pivotRow = r;
      }
    }
    if (!(pivotAbs > 1e-18) || !Number.isFinite(pivotAbs)) {
      return null;
    }
    if (pivotRow !== k) {
      for (let c = k; c < n; c++) {
        const tmp = M[k * n + c];
        M[k * n + c] = M[pivotRow * n + c];
        M[pivotRow * n + c] = tmp;
      }
      const tr = rhs[k];
      rhs[k] = rhs[pivotRow];
      rhs[pivotRow] = tr;
    }
    const diag = M[k * n + k];
    for (let r = k + 1; r < n; r++) {
      const factor = M[r * n + k] / diag;
      M[r * n + k] = 0;
      for (let c = k + 1; c < n; c++) {
        M[r * n + c] -= factor * M[k * n + c];
      }
      rhs[r] -= factor * rhs[k];
    }
  }

  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let sum = rhs[r];
    for (let c = r + 1; c < n; c++) {
      sum -= M[r * n + c] * x[c];
    }
    x[r] = sum / M[r * n + r];
  }
  return x;
}

// Symmetric Jacobi eigendecomposition (returns eigenvalues sorted descending & column eigenvectors).
function jacobiEigenSym(symIn, n, maxSweeps = 64) {
  const A = new Float64Array(n * n);
  const V = new Float64Array(n * n);
  for (let r = 0; r < n; r++) {
    V[r * n + r] = 1;
    for (let c = 0; c < n; c++) {
      A[r * n + c] = 0.5 * (symIn[r * n + c] + symIn[c * n + r]);
    }
  }

  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    let maxOff = 0;
    for (let p = 0; p < n - 1; p++) {
      for (let q = p + 1; q < n; q++) {
        const av = Math.abs(A[p * n + q]);
        if (av > maxOff) maxOff = av;
      }
    }
    if (maxOff <= 1e-15) break;

    for (let p = 0; p < n - 1; p++) {
      for (let q = p + 1; q < n; q++) {
        const apq = A[p * n + q];
        if (Math.abs(apq) <= 1e-16) continue;
        const app = A[p * n + p];
        const aqq = A[q * n + q];
        const tau = (aqq - app) / (2 * apq);
        const t = tau >= 0
          ? 1 / (tau + Math.hypot(1, tau))
          : -1 / (-tau + Math.hypot(1, tau));
        const c = 1 / Math.hypot(1, t);
        const s = t * c;

        A[p * n + p] = app - t * apq;
        A[q * n + q] = aqq + t * apq;
        A[p * n + q] = 0;
        A[q * n + p] = 0;

        for (let r = 0; r < n; r++) {
          if (r === p || r === q) continue;
          const arp = A[r * n + p];
          const arq = A[r * n + q];
          A[r * n + p] = c * arp - s * arq;
          A[p * n + r] = A[r * n + p];
          A[r * n + q] = s * arp + c * arq;
          A[q * n + r] = A[r * n + q];
        }

        for (let r = 0; r < n; r++) {
          const vrp = V[r * n + p];
          const vrq = V[r * n + q];
          V[r * n + p] = c * vrp - s * vrq;
          V[r * n + q] = s * vrp + c * vrq;
        }
      }
    }
  }

  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => A[b * n + b] - A[a * n + a]);
  const values = new Float64Array(n);
  const vectors = new Float64Array(n * n);
  for (let col = 0; col < n; col++) {
    const srcCol = order[col];
    values[col] = A[srcCol * n + srcCol];
    for (let r = 0; r < n; r++) {
      vectors[r * n + col] = V[r * n + srcCol];
    }
  }
  return { values, vectors };
}

function svdPolarSO3(M) {
  const Mt = mat3Transpose(M);
  const MtM = mat3Mul(Mt, M);
  const { values, vectors: V } = jacobiEigenSym(MtM, 3, 64);

  const v0 = [V[0], V[3], V[6]];
  const v1 = [V[1], V[4], V[7]];
  const v2 = [V[2], V[5], V[8]];
  const mulVec = (A, v) => [
    A[0] * v[0] + A[1] * v[1] + A[2] * v[2],
    A[3] * v[0] + A[4] * v[1] + A[5] * v[2],
    A[6] * v[0] + A[7] * v[1] + A[8] * v[2],
  ];
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const normalize3 = (v, fallback) => {
    const n = Math.hypot(v[0], v[1], v[2]);
    return n > 1e-14 ? [v[0] / n, v[1] / n, v[2] / n] : fallback.slice();
  };

  const s0 = values[0] > 0 ? Math.sqrt(values[0]) : 0;
  const s1 = values[1] > 0 ? Math.sqrt(values[1]) : 0;
  if (s0 < 1e-14) {
    return Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1);
  }

  let u0 = mulVec(M, v0);
  u0 = normalize3([u0[0] / s0, u0[1] / s0, u0[2] / s0], [1, 0, 0]);

  let u1;
  if (s1 > 1e-12 * s0) {
    const raw = mulVec(M, v1);
    const invS1 = 1 / s1;
    const d0 = (raw[0] * u0[0] + raw[1] * u0[1] + raw[2] * u0[2]) * invS1;
    u1 = normalize3([raw[0] * invS1 - d0 * u0[0], raw[1] * invS1 - d0 * u0[1], raw[2] * invS1 - d0 * u0[2]], [0, 1, 0]);
  } else {
    const seed = Math.abs(u0[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    u1 = normalize3(cross(u0, seed), [0, 1, 0]);
  }

  // Ensure right-handed basis matching det(U * V^T) = +1.
  let u2 = cross(u0, u1);
  const detV = mat3Det(V);
  if (detV < 0) {
    u2 = [-u2[0], -u2[1], -u2[2]];
  }

  const U = Float64Array.of(
    u0[0], u1[0], u2[0],
    u0[1], u1[1], u2[1],
    u0[2], u1[2], u2[2],
  );
  const R = mat3Mul(U, mat3Transpose(V));
  return R;
}

// Computes exact SE(3) left Jacobian J_l(xi) for twist [v; w] (Barfoot 2017 Eq. 7.85/7.86).
function se3LeftJacobianInternal(xi) {
  const rho = [xi[0], xi[1], xi[2]];
  const phi = [xi[3], xi[4], xi[5]];
  const th2 = phi[0] * phi[0] + phi[1] * phi[1] + phi[2] * phi[2];
  const th = Math.sqrt(th2);

  let c1, c2, a2, a3, a4;
  if (th < EPS_SMALL_ANGLE) {
    const th4 = th2 * th2;
    const th6 = th4 * th2;
    c1 = 0.5 - th2 / 24 + th4 / 720 - th6 / 40320;
    c2 = 1 / 6 - th2 / 120 + th4 / 5040 - th6 / 362880;
    a2 = c2;
    a3 = 1 / 24 - th2 / 720 + th4 / 40320 - th6 / 3628800;
    a4 = 1 / 120 - th2 / 2520 + th4 / 120960 - th6 / 7983360;
  } else {
    const s = Math.sin(th);
    const c = Math.cos(th);
    const th3 = th2 * th;
    const th4 = th2 * th2;
    const th5 = th4 * th;
    c1 = (1 - c) / th2;
    c2 = (th - s) / th3;
    a2 = c2;
    a3 = (th2 + 2 * c - 2) / (2 * th4);
    a4 = (2 * th - 3 * s + th * c) / (2 * th5);
  }

  const w = skew3(phi);
  const w2 = mat3Mul(w, w);
  const p = skew3(rho);

  const J = new Float64Array(9);
  for (let i = 0; i < 9; i++) {
    J[i] = (i % 4 === 0 ? 1 : 0) + c1 * w[i] + c2 * w2[i];
  }

  const wp = mat3Mul(w, p);
  const pw = mat3Mul(p, w);
  const wpw = mat3Mul(wp, w);
  const w2p = mat3Mul(w2, p);
  const pw2 = mat3Mul(p, w2);
  const wpw2 = mat3Mul(wp, w2);
  const w2pw = mat3Mul(w2p, w);

  const Q = new Float64Array(9);
  for (let i = 0; i < 9; i++) {
    Q[i] =
      0.5 * p[i] +
      a2 * (wp[i] + pw[i] + wpw[i]) +
      a3 * (w2p[i] + pw2[i] - 3 * wpw[i]) +
      a4 * (wpw2[i] + w2pw[i]);
  }

  const out = new Float64Array(36);
  setBlock3x3(out, 0, 0, J);
  setBlock3x3(out, 0, 3, Q);
  setBlock3x3(out, 3, 3, J);
  return out;
}

function vec3Cross(a, b) {
  return Float64Array.of(
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  );
}

function vec3Dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function vec3Dist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function clamp(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}

function expandGain6(g, fallback) {
  if (g === undefined || g === null) {
    return Float64Array.of(fallback, fallback, fallback, fallback, fallback, fallback);
  }
  if (typeof g === 'number') {
    assertFiniteNumber(g, 'gain');
    return Float64Array.of(g, g, g, g, g, g);
  }
  return assertVector(g, 6, 'gain');
}

function scaleTwist(xi, s) {
  return Float64Array.of(
    xi[0] * s, xi[1] * s, xi[2] * s,
    xi[3] * s, xi[4] * s, xi[5] * s,
  );
}

function se3Interp(a, b, t) {
  const xi = se3Log(poseRelative(a, b));
  return poseCompose(a, se3Exp(scaleTwist(xi, t)));
}

// ---------------------------------------------------------------------------
// MH-011..020 Exports (1..11)
// ---------------------------------------------------------------------------

/**
 * 1. SE(3) adjoint matrix Ad_T (6x6 row-major) matching twist order [v; w]:
 *    [ R, [t]_x R; 0, R ].
 * @param {ArrayLike<number>} pose
 * @returns {Float64Array}
 */
export function adjointSE3(pose) {
  const p = normPose(pose, 'adjointSE3.pose');
  const R = quatToRotMat3(p);
  const tSkewR = mat3Mul(skew3([p[4], p[5], p[6]]), R);
  const out = new Float64Array(36);
  setBlock3x3(out, 0, 0, R);
  setBlock3x3(out, 0, 3, tSkewR);
  setBlock3x3(out, 3, 3, R);
  return out;
}

/**
 * 2. Inverse SE(3) adjoint matrix Ad_{T^-1} (6x6 row-major):
 *    [ R^T, -R^T [t]_x; 0, R^T ].
 * @param {ArrayLike<number>} pose
 * @returns {Float64Array}
 */
export function adjointInvSE3(pose) {
  const p = normPose(pose, 'adjointInvSE3.pose');
  const Rt = mat3Transpose(quatToRotMat3(p));
  const topRight = mat3Mul(Rt, skew3([-p[4], -p[5], -p[6]]));
  const out = new Float64Array(36);
  setBlock3x3(out, 0, 0, Rt);
  setBlock3x3(out, 0, 3, topRight);
  setBlock3x3(out, 3, 3, Rt);
  return out;
}

/**
 * 3. SE(3) coadjoint matrix Ad_T^{-T} = (Ad_{T^-1})^T (6x6 row-major) for wrench transport.
 * @param {ArrayLike<number>} pose
 * @returns {Float64Array}
 */
export function coadjointSE3(pose) {
  const adInv = adjointInvSE3(pose);
  const out = new Float64Array(36);
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      out[c * 6 + r] = adInv[r * 6 + c];
    }
  }
  return out;
}

/**
 * 4. Small adjoint operator ad_xi (6x6 row-major) for twist [v; w]:
 *    [ [w]_x, [v]_x; 0, [w]_x ].
 * @param {ArrayLike<number>} twist
 * @returns {Float64Array}
 */
export function smallAdjointSE3(twist) {
  const xi = assertTwist(twist, 'smallAdjointSE3.twist');
  const wSkew = skew3([xi[3], xi[4], xi[5]]);
  const vSkew = skew3([xi[0], xi[1], xi[2]]);
  const out = new Float64Array(36);
  setBlock3x3(out, 0, 0, wSkew);
  setBlock3x3(out, 0, 3, vSkew);
  setBlock3x3(out, 3, 3, wSkew);
  return out;
}

/**
 * 5. Lie bracket on se(3): [xi1, xi2] = ad_{xi1} * xi2.
 * @param {ArrayLike<number>} xi1
 * @param {ArrayLike<number>} xi2
 * @returns {Float64Array}
 */
export function lieBracketSE3(xi1, xi2) {
  const a = assertTwist(xi1, 'lieBracketSE3.xi1');
  const b = assertTwist(xi2, 'lieBracketSE3.xi2');
  const v1 = [a[0], a[1], a[2]], w1 = [a[3], a[4], a[5]];
  const v2 = [b[0], b[1], b[2]], w2 = [b[3], b[4], b[5]];
  return Float64Array.of(
    (w1[1] * v2[2] - w1[2] * v2[1]) + (v1[1] * w2[2] - v1[2] * w2[1]),
    (w1[2] * v2[0] - w1[0] * v2[2]) + (v1[2] * w2[0] - v1[0] * w2[2]),
    (w1[0] * v2[1] - w1[1] * v2[0]) + (v1[0] * w2[1] - v1[1] * w2[0]),
    w1[1] * w2[2] - w1[2] * w2[1],
    w1[2] * w2[0] - w1[0] * w2[2],
    w1[0] * w2[1] - w1[1] * w2[0],
  );
}

/**
 * 6. Left-invariant (body) or right-invariant (spatial) SE(3) PD controller with wrench clamping.
 * @param {ArrayLike<number>} currentPose
 * @param {ArrayLike<number>} targetPose
 * @param {ArrayLike<number>} currentTwist
 * @param {ArrayLike<number>} [targetTwist=[0,0,0,0,0,0]]
 * @param {object} [opts={}]
 * @returns {{ errorTwist: Float64Array, wrench: Float64Array, nextTwist: Float64Array }}
 */
export function se3PDController(
  currentPose,
  targetPose,
  currentTwist,
  targetTwist = [0, 0, 0, 0, 0, 0],
  opts = {},
) {
  const cur = normPose(currentPose, 'se3PDController.currentPose');
  const tgt = normPose(targetPose, 'se3PDController.targetPose');
  const curTw = assertTwist(currentTwist, 'se3PDController.currentTwist');
  const tgtTw = assertTwist(targetTwist, 'se3PDController.targetTwist');

  const frame = opts.frame ?? 'body';
  if (frame !== 'body' && frame !== 'spatial' && frame !== 'world') {
    throw new RangeError(`se3PDController: invalid frame "${frame}"`);
  }
  const errPose = frame === 'body' ? poseRelative(cur, tgt) : poseCompose(tgt, poseInv(cur));
  const errorTwist = se3Log(errPose);

  const kp = expandGain6(opts.kp, 10);
  const kd = expandGain6(opts.kd, 4);
  const dt = opts.dt === undefined ? 1 / 60 : assertFiniteNumber(opts.dt, 'se3PDController.dt');
  if (dt < 0) throw new RangeError('se3PDController.dt: must be >= 0');

  const wrench = new Float64Array(6);
  for (let i = 0; i < 6; i++) {
    wrench[i] = kp[i] * errorTwist[i] + kd[i] * (tgtTw[i] - curTw[i]);
  }

  if (opts.maxForce !== undefined && Number.isFinite(opts.maxForce)) {
    const mf = Math.max(0, opts.maxForce);
    const fNorm = Math.hypot(wrench[0], wrench[1], wrench[2]);
    if (fNorm > mf && fNorm > 0) {
      const s = mf / fNorm;
      wrench[0] *= s; wrench[1] *= s; wrench[2] *= s;
    }
  }
  if (opts.maxTorque !== undefined && Number.isFinite(opts.maxTorque)) {
    const mt = Math.max(0, opts.maxTorque);
    const tNorm = Math.hypot(wrench[3], wrench[4], wrench[5]);
    if (tNorm > mt && tNorm > 0) {
      const s = mt / tNorm;
      wrench[3] *= s; wrench[4] *= s; wrench[5] *= s;
    }
  }
  if (opts.maxWrench !== undefined) {
    const mw = expandGain6(opts.maxWrench, Infinity);
    for (let i = 0; i < 6; i++) {
      if (Number.isFinite(mw[i])) {
        const lim = Math.max(0, mw[i]);
        wrench[i] = clamp(wrench[i], -lim, lim);
      }
    }
  }

  const nextTwist = new Float64Array(6);
  for (let i = 0; i < 6; i++) {
    nextTwist[i] = curTw[i] + wrench[i] * dt;
  }
  if (opts.maxLinVel !== undefined && Number.isFinite(opts.maxLinVel)) {
    const mv = Math.max(0, opts.maxLinVel);
    const vn = Math.hypot(nextTwist[0], nextTwist[1], nextTwist[2]);
    if (vn > mv && vn > 0) {
      const s = mv / vn;
      nextTwist[0] *= s; nextTwist[1] *= s; nextTwist[2] *= s;
    }
  }
  if (opts.maxAngVel !== undefined && Number.isFinite(opts.maxAngVel)) {
    const ma = Math.max(0, opts.maxAngVel);
    const wn = Math.hypot(nextTwist[3], nextTwist[4], nextTwist[5]);
    if (wn > ma && wn > 0) {
      const s = ma / wn;
      nextTwist[3] *= s; nextTwist[4] *= s; nextTwist[5] *= s;
    }
  }

  return { errorTwist, wrench, nextTwist };
}

/**
 * 7. 5th-order minimum-jerk geodesic interpolation on SE(3): s(u) = 10u^3 - 15u^4 + 6u^5.
 * @param {ArrayLike<number>} poseA
 * @param {ArrayLike<number>} poseB
 * @param {number} u Normalized time in [0, 1]
 * @param {number} [duration=1] Positive duration in seconds
 * @returns {{ pose: Float64Array, twist: Float64Array, accel: Float64Array }}
 */
export function minimumJerkSE3(poseA, poseB, u, duration = 1) {
  const a = normPose(poseA, 'minimumJerkSE3.poseA');
  const b = normPose(poseB, 'minimumJerkSE3.poseB');
  const uVal = clamp(assertFiniteNumber(u, 'minimumJerkSE3.u'), 0, 1);
  const T = assertFiniteNumber(duration, 'minimumJerkSE3.duration');
  if (!(T > 0)) {
    throw new RangeError('minimumJerkSE3.duration: must be > 0');
  }
  const u2 = uVal * uVal;
  const u3 = u2 * uVal;
  const u4 = u3 * uVal;
  const u5 = u4 * uVal;

  const s = 10 * u3 - 15 * u4 + 6 * u5;
  const ds = (30 * u2 - 60 * u3 + 30 * u4) / T;
  const dds = (60 * uVal - 180 * u2 + 120 * u3) / (T * T);

  const xi = se3Log(poseRelative(a, b));
  return {
    pose: poseCompose(a, se3Exp(scaleTwist(xi, s))),
    twist: scaleTwist(xi, ds),
    accel: scaleTwist(xi, dds),
  };
}

/**
 * 8. Trapezoidal (or triangular) velocity-profile geodesic trajectory on SE(3).
 * @param {ArrayLike<number>} poseA
 * @param {ArrayLike<number>} poseB
 * @param {number} t Time in seconds
 * @param {{ vMax?: number, aMax?: number }} [opts={}]
 * @returns {{ pose: Float64Array, twist: Float64Array, phase: string, duration: number, s: number }}
 */
export function trapezoidalProfileSE3(poseA, poseB, t, { vMax = 1, aMax = 2 } = {}) {
  const a = normPose(poseA, 'trapezoidalProfileSE3.poseA');
  const b = normPose(poseB, 'trapezoidalProfileSE3.poseB');
  const tv = assertFiniteNumber(t, 'trapezoidalProfileSE3.t');
  const vLim = assertFiniteNumber(vMax, 'trapezoidalProfileSE3.vMax');
  const aLim = assertFiniteNumber(aMax, 'trapezoidalProfileSE3.aMax');
  if (!(vLim > 0) || !(aLim > 0)) {
    throw new RangeError('trapezoidalProfileSE3: vMax and aMax must be > 0');
  }

  const xi = se3Log(poseRelative(a, b));
  const L = Math.hypot(xi[0], xi[1], xi[2], xi[3], xi[4], xi[5]);
  if (L < 1e-15) {
    return {
      pose: b,
      twist: new Float64Array(6),
      phase: 'done',
      duration: 0,
      s: 1,
    };
  }

  let tAcc = vLim / aLim;
  let dAcc = 0.5 * vLim * tAcc;
  let tCruise, vPeak, duration;
  if (2 * dAcc <= L) {
    tCruise = (L - 2 * dAcc) / vLim;
    vPeak = vLim;
    duration = 2 * tAcc + tCruise;
  } else {
    tAcc = Math.sqrt(L / aLim);
    dAcc = 0.5 * L;
    tCruise = 0;
    vPeak = aLim * tAcc;
    duration = 2 * tAcc;
  }

  let pos, vel, phase;
  if (tv <= 0) {
    pos = 0;
    vel = 0;
    phase = tv < 0 ? 'pre' : 'accel';
  } else if (tv < tAcc) {
    pos = 0.5 * aLim * tv * tv;
    vel = aLim * tv;
    phase = 'accel';
  } else if (tv < tAcc + tCruise) {
    const dt = tv - tAcc;
    pos = dAcc + vPeak * dt;
    vel = vPeak;
    phase = 'cruise';
  } else if (tv < duration) {
    const dt = duration - tv;
    pos = L - 0.5 * aLim * dt * dt;
    vel = aLim * dt;
    phase = 'decel';
  } else {
    pos = L;
    vel = 0;
    phase = 'done';
  }

  const s = clamp(pos / L, 0, 1);
  return {
    pose: poseCompose(a, se3Exp(scaleTwist(xi, s))),
    twist: scaleTwist(xi, vel / L),
    phase,
    duration,
    s,
  };
}

/**
 * 9. Shoemake SQUAD spherical cubic quaternion interpolation + Catmull-Rom translation (C^1).
 *    Parameter u spans [0, poses.length - 1], matching engine/spline.mjs.
 * @param {Array<ArrayLike<number>>} poses
 * @param {number} u
 * @returns {Float64Array}
 */
export function slerpSquad(poses, u) {
  if (!Array.isArray(poses) || poses.length === 0) {
    throw new RangeError('slerpSquad: expected non-empty poses array');
  }
  const n = poses.length;
  const uVal = assertFiniteNumber(u, 'slerpSquad.u');
  if (n === 1) return normPose(poses[0], 'slerpSquad.poses[0]');

  const maxU = n - 1;
  const uc = clamp(uVal, 0, maxU);

  // Align quaternion hemispheres sequentially to eliminate double-cover flips.
  const qs = new Array(n);
  const ts = new Array(n);
  const p0 = normPose(poses[0], 'slerpSquad.poses[0]');
  qs[0] = Float64Array.of(p0[0], p0[1], p0[2], p0[3]);
  ts[0] = Float64Array.of(p0[4], p0[5], p0[6]);
  for (let i = 1; i < n; i++) {
    const pi = normPose(poses[i], `slerpSquad.poses[${i}]`);
    let qi = Float64Array.of(pi[0], pi[1], pi[2], pi[3]);
    if (quatDot(qs[i - 1], qi) < 0) {
      qi = Float64Array.of(-qi[0], -qi[1], -qi[2], -qi[3]);
    }
    qs[i] = qi;
    ts[i] = Float64Array.of(pi[4], pi[5], pi[6]);
  }

  if (uc === 0) return normPose(poses[0]);
  if (uc === maxU) return normPose(poses[n - 1]);

  const seg = Math.min(n - 2, Math.floor(uc));
  const t = uc - seg;

  let qOut;
  if (n === 2) {
    qOut = quatSlerp(qs[0], qs[1], t);
  } else {
    const qTangent = (i) => {
      const qi = qs[i];
      const qPrev = qs[Math.max(0, i - 1)];
      const qNext = qs[Math.min(n - 1, i + 1)];
      const qiInv = quatConj(qi);
      const lPrev = pureQuatLog(quatMul(qiInv, qPrev));
      const lNext = pureQuatLog(quatMul(qiInv, qNext));
      const expArg = pureQuatExp(
        -0.25 * (lPrev[0] + lNext[0]),
        -0.25 * (lPrev[1] + lNext[1]),
        -0.25 * (lPrev[2] + lNext[2]),
      );
      return normalizeQuat(quatMul(qi, expArg));
    };
    const qA = qs[seg];
    const qB = qs[seg + 1];
    const sA = qTangent(seg);
    const sB = qTangent(seg + 1);
    const inner1 = quatSlerp(qA, qB, t);
    const inner2 = quatSlerp(sA, sB, t);
    qOut = quatSlerp(inner1, inner2, 2 * t * (1 - t));
  }

  // Uniform Catmull-Rom translation with phantom clamped endpoints.
  const t0 = ts[Math.max(0, seg - 1)];
  const t1 = ts[seg];
  const t2 = ts[seg + 1];
  const t3 = ts[Math.min(n - 1, seg + 2)];
  const tSq = t * t;
  const tCu = tSq * t;
  const tx = 0.5 * (
    2 * t1[0] +
    (-t0[0] + t2[0]) * t +
    (2 * t0[0] - 5 * t1[0] + 4 * t2[0] - t3[0]) * tSq +
    (-t0[0] + 3 * t1[0] - 3 * t2[0] + t3[0]) * tCu
  );
  const ty = 0.5 * (
    2 * t1[1] +
    (-t0[1] + t2[1]) * t +
    (2 * t0[1] - 5 * t1[1] + 4 * t2[1] - t3[1]) * tSq +
    (-t0[1] + 3 * t1[1] - 3 * t2[1] + t3[1]) * tCu
  );
  const tz = 0.5 * (
    2 * t1[2] +
    (-t0[2] + t2[2]) * t +
    (2 * t0[2] - 5 * t1[2] + 4 * t2[2] - t3[2]) * tSq +
    (-t0[2] + 3 * t1[2] - 3 * t2[2] + t3[2]) * tCu
  );
  const cq = canonicalQuat(qOut);
  return Float64Array.of(cq[0], cq[1], cq[2], cq[3], tx, ty, tz);
}

/**
 * 10. Forward And Backward Reaching Inverse Kinematics (FABRIK) with optional pole constraint.
 * @param {Array<ArrayLike<number>>} points Initial joint positions (>= 2)
 * @param {ArrayLike<number>|null} lengths Segment lengths (length points.length - 1, or derived)
 * @param {ArrayLike<number>} target 3D target position
 * @param {{ iterations?: number, tolerance?: number, pole?: ArrayLike<number>|null }} [opts={}]
 * @returns {{ points: Array<Float64Array>, error: number, iterations: number, converged: boolean }}
 */
export function solveFABRIK(
  points,
  lengths,
  target,
  { iterations = 16, tolerance = 1e-5, pole = null } = {},
) {
  if (!Array.isArray(points) || points.length < 2) {
    throw new RangeError('solveFABRIK: expected at least 2 points');
  }
  const n = points.length;
  const pts = points.map((p, i) => assertVec3(p, `solveFABRIK.points[${i}]`));
  const tgt = assertVec3(target, 'solveFABRIK.target');
  const maxIter = Math.max(1, Math.floor(assertFiniteNumber(iterations, 'solveFABRIK.iterations')));
  const tol = Math.max(0, assertFiniteNumber(tolerance, 'solveFABRIK.tolerance'));
  const polePt = pole ? assertVec3(pole, 'solveFABRIK.pole') : null;

  const segs = new Float64Array(n - 1);
  let totalLen = 0;
  if (lengths === null || lengths === undefined) {
    for (let i = 0; i < n - 1; i++) {
      segs[i] = vec3Dist(pts[i], pts[i + 1]);
      totalLen += segs[i];
    }
  } else {
    if (lengths.length !== n - 1) {
      throw new RangeError('solveFABRIK.lengths: expected length points.length - 1');
    }
    for (let i = 0; i < n - 1; i++) {
      const l = assertFiniteNumber(lengths[i], `solveFABRIK.lengths[${i}]`);
      if (l < 0) throw new RangeError(`solveFABRIK.lengths[${i}]: must be >= 0`);
      segs[i] = l;
      totalLen += l;
    }
  }

  const root = Float64Array.from(pts[0]);
  const rootToTgt = vec3Dist(root, tgt);

  if (rootToTgt >= totalLen - 1e-12) {
    let dir;
    if (rootToTgt > 1e-12) {
      dir = [
        (tgt[0] - root[0]) / rootToTgt,
        (tgt[1] - root[1]) / rootToTgt,
        (tgt[2] - root[2]) / rootToTgt,
      ];
    } else {
      dir = [1, 0, 0];
    }
    for (let i = 0; i < n - 1; i++) {
      pts[i + 1] = Float64Array.of(
        pts[i][0] + dir[0] * segs[i],
        pts[i][1] + dir[1] * segs[i],
        pts[i][2] + dir[2] * segs[i],
      );
    }
    const err = vec3Dist(pts[n - 1], tgt);
    return { points: pts, error: err, iterations: 1, converged: err <= tol };
  }

  // Rotate interior joints around the root->end axis to align bend plane with pole without altering lengths.
  const applyPole = () => {
    if (!polePt || n < 3) return;
    const end = pts[n - 1];
    const ax = [end[0] - root[0], end[1] - root[1], end[2] - root[2]];
    const axLen = Math.hypot(ax[0], ax[1], ax[2]);
    if (axLen < 1e-12) return;
    const u = [ax[0] / axLen, ax[1] / axLen, ax[2] / axLen];
    const rp = [polePt[0] - root[0], polePt[1] - root[1], polePt[2] - root[2]];
    const rpDot = vec3Dot(rp, u);
    const pProj = [rp[0] - rpDot * u[0], rp[1] - rpDot * u[1], rp[2] - rpDot * u[2]];
    const pLen = Math.hypot(pProj[0], pProj[1], pProj[2]);
    if (pLen < 1e-12) return;
    const pDir = [pProj[0] / pLen, pProj[1] / pLen, pProj[2] / pLen];

    let refDir = null;
    for (let i = 1; i < n - 1; i++) {
      const v = [pts[i][0] - root[0], pts[i][1] - root[1], pts[i][2] - root[2]];
      const proj = vec3Dot(v, u);
      const perp = [v[0] - proj * u[0], v[1] - proj * u[1], v[2] - proj * u[2]];
      const perpLen = Math.hypot(perp[0], perp[1], perp[2]);
      if (perpLen > 1e-12) {
        refDir = [perp[0] / perpLen, perp[1] / perpLen, perp[2] / perpLen];
        break;
      }
    }
    if (!refDir) return;

    const sinA = vec3Dot(u, vec3Cross(refDir, pDir));
    const cosA = vec3Dot(refDir, pDir);
    const ang = Math.atan2(sinA, cosA);
    if (Math.abs(ang) < 1e-14) return;
    const c = Math.cos(ang);
    const s = Math.sin(ang);

    for (let i = 1; i < n - 1; i++) {
      const v = [pts[i][0] - root[0], pts[i][1] - root[1], pts[i][2] - root[2]];
      const uv = vec3Dot(u, v);
      const cx = u[1] * v[2] - u[2] * v[1];
      const cy = u[2] * v[0] - u[0] * v[2];
      const cz = u[0] * v[1] - u[1] * v[0];
      pts[i][0] = root[0] + v[0] * c + cx * s + u[0] * uv * (1 - c);
      pts[i][1] = root[1] + v[1] * c + cy * s + u[1] * uv * (1 - c);
      pts[i][2] = root[2] + v[2] * c + cz * s + u[2] * uv * (1 - c);
    }
  };

  let iter = 0;
  let error = vec3Dist(pts[n - 1], tgt);
  while (iter < maxIter && error > tol) {
    // Backward reaching: anchor tip at target.
    pts[n - 1][0] = tgt[0];
    pts[n - 1][1] = tgt[1];
    pts[n - 1][2] = tgt[2];
    for (let i = n - 2; i >= 0; i--) {
      const dx = pts[i][0] - pts[i + 1][0];
      const dy = pts[i][1] - pts[i + 1][1];
      const dz = pts[i][2] - pts[i + 1][2];
      const d = Math.hypot(dx, dy, dz);
      if (d > 1e-14) {
        const s = segs[i] / d;
        pts[i][0] = pts[i + 1][0] + dx * s;
        pts[i][1] = pts[i + 1][1] + dy * s;
        pts[i][2] = pts[i + 1][2] + dz * s;
      } else {
        pts[i][0] = pts[i + 1][0] - segs[i];
        pts[i][1] = pts[i + 1][1];
        pts[i][2] = pts[i + 1][2];
      }
    }

    // Forward reaching: re-anchor root.
    pts[0][0] = root[0];
    pts[0][1] = root[1];
    pts[0][2] = root[2];
    for (let i = 0; i < n - 1; i++) {
      const dx = pts[i + 1][0] - pts[i][0];
      const dy = pts[i + 1][1] - pts[i][1];
      const dz = pts[i + 1][2] - pts[i][2];
      const d = Math.hypot(dx, dy, dz);
      if (d > 1e-14) {
        const s = segs[i] / d;
        pts[i + 1][0] = pts[i][0] + dx * s;
        pts[i + 1][1] = pts[i][1] + dy * s;
        pts[i + 1][2] = pts[i][2] + dz * s;
      } else {
        pts[i + 1][0] = pts[i][0] + segs[i];
        pts[i + 1][1] = pts[i][1];
        pts[i + 1][2] = pts[i][2];
      }
    }
    iter++;
    error = vec3Dist(pts[n - 1], tgt);
  }

  applyPole();
  error = vec3Dist(pts[n - 1], tgt);
  return { points: pts, error, iterations: iter, converged: error <= tol };
}

/**
 * 11. Cyclic Coordinate Descent (CCD) IK solver with optional per-joint angle box limits.
 *     Each chain item supports { offset?: [dx,dy,dz], length?: number, axis?: [ax,ay,az], angle?: number, minAngle?: number, maxAngle?: number }.
 * @param {Array<object>} chain
 * @param {ArrayLike<number>} target 3D target position
 * @param {{ iterations?: number, tolerance?: number, limits?: Array<[number, number]>|null }} [opts={}]
 * @returns {{ angles: Float64Array, positions: Array<Float64Array>, error: number, converged: boolean }}
 */
export function solveCCDIK(
  chain,
  target,
  { iterations = 20, tolerance = 1e-4, limits = null } = {},
) {
  if (!Array.isArray(chain) || chain.length === 0) {
    throw new RangeError('solveCCDIK: expected non-empty chain array');
  }
  const n = chain.length;
  const tgt = assertVec3(target, 'solveCCDIK.target');
  const maxIter = Math.max(1, Math.floor(assertFiniteNumber(iterations, 'solveCCDIK.iterations')));
  const tol = Math.max(0, assertFiniteNumber(tolerance, 'solveCCDIK.tolerance'));

  const axes = new Array(n);
  const offsets = new Array(n);
  const angles = new Float64Array(n);
  const minAngles = new Float64Array(n);
  const maxAngles = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    const j = chain[i];
    const axIn = j.axis ?? [0, 0, 1];
    const ax = assertVec3(axIn, `solveCCDIK.chain[${i}].axis`);
    const axLen = Math.hypot(ax[0], ax[1], ax[2]);
    if (!(axLen > 0)) throw new RangeError(`solveCCDIK.chain[${i}].axis: zero axis`);
    axes[i] = Float64Array.of(ax[0] / axLen, ax[1] / axLen, ax[2] / axLen);

    if (j.offset !== undefined) {
      offsets[i] = assertVec3(j.offset, `solveCCDIK.chain[${i}].offset`);
    } else if (j.length !== undefined) {
      offsets[i] = Float64Array.of(assertFiniteNumber(j.length, `solveCCDIK.chain[${i}].length`), 0, 0);
    } else {
      offsets[i] = Float64Array.of(1, 0, 0);
    }

    const lim = limits && limits[i] ? limits[i] : null;
    const lo = lim ? assertFiniteNumber(lim[0], `solveCCDIK.limits[${i}][0]`) : (j.minAngle ?? -Infinity);
    const hi = lim ? assertFiniteNumber(lim[1], `solveCCDIK.limits[${i}][1]`) : (j.maxAngle ?? Infinity);
    minAngles[i] = Math.min(lo, hi);
    maxAngles[i] = Math.max(lo, hi);
    angles[i] = clamp(j.angle ?? 0, minAngles[i], maxAngles[i]);
  }

  const computeFK = () => {
    const positions = new Array(n + 1);
    const rots = new Array(n + 1);
    positions[0] = Float64Array.of(0, 0, 0);
    rots[0] = Float64Array.of(1, 0, 0, 0);
    for (let i = 0; i < n; i++) {
      const half = 0.5 * angles[i];
      const s = Math.sin(half);
      const qLocal = Float64Array.of(Math.cos(half), axes[i][0] * s, axes[i][1] * s, axes[i][2] * s);
      const qWorld = normalizeQuat(quatMul(rots[i], qLocal));
      const linkWorld = quatRotate(qWorld, offsets[i]);
      rots[i + 1] = qWorld;
      positions[i + 1] = Float64Array.of(
        positions[i][0] + linkWorld[0],
        positions[i][1] + linkWorld[1],
        positions[i][2] + linkWorld[2],
      );
    }
    return { positions, rots };
  };

  let fk = computeFK();
  let error = vec3Dist(fk.positions[n], tgt);

  for (let iter = 0; iter < maxIter && error > tol; iter++) {
    for (let i = n - 1; i >= 0; i--) {
      const pivot = fk.positions[i];
      const eff = fk.positions[n];
      const wAxis = quatRotate(fk.rots[i], axes[i]);

      const toEff = [eff[0] - pivot[0], eff[1] - pivot[1], eff[2] - pivot[2]];
      const toTgt = [tgt[0] - pivot[0], tgt[1] - pivot[1], tgt[2] - pivot[2]];

      const de = vec3Dot(toEff, wAxis);
      const dt = vec3Dot(toTgt, wAxis);
      const pe = [toEff[0] - de * wAxis[0], toEff[1] - de * wAxis[1], toEff[2] - de * wAxis[2]];
      const pt = [toTgt[0] - dt * wAxis[0], toTgt[1] - dt * wAxis[1], toTgt[2] - dt * wAxis[2]];

      const peLen = Math.hypot(pe[0], pe[1], pe[2]);
      const ptLen = Math.hypot(pt[0], pt[1], pt[2]);
      if (peLen > 1e-12 && ptLen > 1e-12) {
        const cr = vec3Cross(pe, pt);
        const delta = Math.atan2(vec3Dot(wAxis, cr), vec3Dot(pe, pt));
        angles[i] = clamp(angles[i] + delta, minAngles[i], maxAngles[i]);
        fk = computeFK();
      }
    }
    error = vec3Dist(fk.positions[n], tgt);
  }

  return {
    angles,
    positions: fk.positions,
    error,
    converged: error <= tol,
  };
}

// ---------------------------------------------------------------------------
// NH-011..020 Exports (12..22)
// ---------------------------------------------------------------------------

/**
 * 12. Baker-Campbell-Hausdorff series approximation of log(exp(xi1) * exp(xi2)) up to order 4.
 * @param {ArrayLike<number>} xi1
 * @param {ArrayLike<number>} xi2
 * @param {number} [order=4] Truncation order in [1..4]
 * @returns {Float64Array}
 */
export function bchComposeTwists(xi1, xi2, order = 4) {
  const x = assertTwist(xi1, 'bchComposeTwists.xi1');
  const y = assertTwist(xi2, 'bchComposeTwists.xi2');
  const ord = clamp(Math.floor(assertFiniteNumber(order, 'bchComposeTwists.order')), 1, 4);

  const out = new Float64Array(6);
  for (let i = 0; i < 6; i++) out[i] = x[i] + y[i];
  if (ord < 2) return out;

  const xy = lieBracketSE3(x, y);
  for (let i = 0; i < 6; i++) out[i] += 0.5 * xy[i];
  if (ord < 3) return out;

  const xxy = lieBracketSE3(x, xy);
  const yxy = lieBracketSE3(y, xy);
  const c3 = 1 / 12;
  for (let i = 0; i < 6; i++) out[i] += c3 * (xxy[i] - yxy[i]);
  if (ord < 4) return out;

  const yxxy = lieBracketSE3(y, xxy);
  const c4 = -1 / 24;
  for (let i = 0; i < 6; i++) out[i] += c4 * yxxy[i];
  return out;
}

/**
 * 13. Right Jacobian J_r(xi) = J_l(-xi) of SE(3) (6x6 row-major) with exact small-angle Taylor series.
 * @param {ArrayLike<number>} twist
 * @returns {Float64Array}
 */
export function se3RightJacobian(twist) {
  const xi = assertTwist(twist, 'se3RightJacobian.twist');
  return se3LeftJacobianInternal([-xi[0], -xi[1], -xi[2], -xi[3], -xi[4], -xi[5]]);
}

/**
 * 14. Inverse right Jacobian J_r(xi)^{-1} of SE(3) (6x6 row-major).
 * @param {ArrayLike<number>} twist
 * @returns {Float64Array}
 */
export function se3RightJacobianInv(twist) {
  const xi = assertTwist(twist, 'se3RightJacobianInv.twist');
  // J_r(xi) = J_l(-xi) = [ J, Q; 0, J ] => inverse is [ J^-1, -J^-1 Q J^-1; 0, J^-1 ].
  const neg = [-xi[0], -xi[1], -xi[2], -xi[3], -xi[4], -xi[5]];
  const Jr = se3RightJacobian(xi);
  const phi = [neg[3], neg[4], neg[5]];
  const th2 = phi[0] * phi[0] + phi[1] * phi[1] + phi[2] * phi[2];
  const th = Math.sqrt(th2);

  // Near removable singularity at theta = 2*k*pi (k >= 1), fall back to damped 6x6 solve.
  if (th >= EPS_SMALL_ANGLE && Math.abs(Math.sin(0.5 * th)) < 1e-9) {
    const out = new Float64Array(36);
    const JtJ = new Float64Array(36);
    for (let r = 0; r < 6; r++) {
      JtJ[r * 6 + r] = 1e-8;
      for (let c = 0; c < 6; c++) {
        let s = 0;
        for (let k = 0; k < 6; k++) s += Jr[k * 6 + r] * Jr[k * 6 + c];
        JtJ[r * 6 + c] += s;
      }
    }
    for (let col = 0; col < 6; col++) {
      const rhs = new Float64Array(6);
      for (let k = 0; k < 6; k++) rhs[k] = Jr[k * 6 + col];
      const sol = solveLinearSystem(JtJ, rhs, 6);
      if (sol) {
        for (let r = 0; r < 6; r++) out[r * 6 + col] = sol[r];
      }
    }
    return out;
  }

  let D;
  if (th < EPS_SMALL_ANGLE) {
    const th4 = th2 * th2;
    const th6 = th4 * th2;
    D = 1 / 12 + th2 / 720 + th4 / 30240 + th6 / 1209600;
  } else {
    const half = 0.5 * th;
    D = (1 - (half * Math.cos(half)) / Math.sin(half)) / th2;
  }

  const w = skew3(phi);
  const w2 = mat3Mul(w, w);
  const Jinv = new Float64Array(9);
  for (let i = 0; i < 9; i++) {
    Jinv[i] = (i % 4 === 0 ? 1 : 0) - 0.5 * w[i] + D * w2[i];
  }

  const Q = Float64Array.of(
    Jr[3], Jr[4], Jr[5],
    Jr[9], Jr[10], Jr[11],
    Jr[15], Jr[16], Jr[17],
  );
  const negJinvQJinv = mat3Mul(mat3Mul(Jinv, Q), Jinv);
  for (let i = 0; i < 9; i++) negJinvQJinv[i] = -negJinvQJinv[i];

  const out = new Float64Array(36);
  setBlock3x3(out, 0, 0, Jinv);
  setBlock3x3(out, 0, 3, negJinvQJinv);
  setBlock3x3(out, 3, 3, Jinv);
  return out;
}

/**
 * 15. Park-Martin Lie-group hand-eye calibration solving A_i X = X B_i via SO(3) SVD/polar projection
 *     and linear least-squares translation recovery.
 * @param {Array<ArrayLike<number>>} posesA
 * @param {Array<ArrayLike<number>>} posesB
 * @returns {{ poseX: Float64Array, rotError: number, transError: number, residual: number }}
 */
export function handEyeCalibrateAXZB(posesA, posesB) {
  if (!Array.isArray(posesA) || !Array.isArray(posesB) || posesA.length !== posesB.length) {
    throw new RangeError('handEyeCalibrateAXZB: expected equal-length pose arrays');
  }
  const n = posesA.length;
  if (n < 2) {
    throw new RangeError('handEyeCalibrateAXZB: expected at least 2 motion pairs');
  }

  const pA = posesA.map((p, i) => normPose(p, `handEyeCalibrateAXZB.posesA[${i}]`));
  const pB = posesB.map((p, i) => normPose(p, `handEyeCalibrateAXZB.posesB[${i}]`));

  // H = sum alpha_i * beta_i^T where alpha_i = R_X * beta_i (handles rank-2 two-pair inputs).
  const H = new Float64Array(9);
  for (let i = 0; i < n; i++) {
    const alpha = so3LogFromQuat(pA[i]);
    const beta = so3LogFromQuat(pB[i]);
    H[0] += alpha[0] * beta[0]; H[1] += alpha[0] * beta[1]; H[2] += alpha[0] * beta[2];
    H[3] += alpha[1] * beta[0]; H[4] += alpha[1] * beta[1]; H[5] += alpha[1] * beta[2];
    H[6] += alpha[2] * beta[0]; H[7] += alpha[2] * beta[1]; H[8] += alpha[2] * beta[2];
  }

  const Rx = svdPolarSO3(H);
  const qX = rotMat3ToQuat(Rx);

  // Solve (R_Ai - I) * t_X = R_X * t_Bi - t_Ai via normal equations.
  const CtC = new Float64Array(9);
  const Ctd = new Float64Array(3);
  for (let i = 0; i < n; i++) {
    const Ra = quatToRotMat3(pA[i]);
    const C = Float64Array.of(
      Ra[0] - 1, Ra[1],     Ra[2],
      Ra[3],     Ra[4] - 1, Ra[5],
      Ra[6],     Ra[7],     Ra[8] - 1,
    );
    const RxTb = [
      Rx[0] * pB[i][4] + Rx[1] * pB[i][5] + Rx[2] * pB[i][6],
      Rx[3] * pB[i][4] + Rx[4] * pB[i][5] + Rx[5] * pB[i][6],
      Rx[6] * pB[i][4] + Rx[7] * pB[i][5] + Rx[8] * pB[i][6],
    ];
    const d = [RxTb[0] - pA[i][4], RxTb[1] - pA[i][5], RxTb[2] - pA[i][6]];
    for (let r = 0; r < 3; r++) {
      for (let k = 0; k < 3; k++) {
        Ctd[r] += C[k * 3 + r] * d[k];
        for (let c = 0; c < 3; c++) {
          CtC[r * 3 + c] += C[k * 3 + r] * C[k * 3 + c];
        }
      }
    }
  }

  let tX = solveLinearSystem(CtC, Ctd, 3);
  if (!tX) {
    CtC[0] += 1e-12;
    CtC[4] += 1e-12;
    CtC[8] += 1e-12;
    tX = solveLinearSystem(CtC, Ctd, 3) ?? Float64Array.of(0, 0, 0);
  }

  const poseX = normPose([qX[0], qX[1], qX[2], qX[3], tX[0], tX[1], tX[2]]);

  let sumRotSq = 0;
  let sumTransSq = 0;
  for (let i = 0; i < n; i++) {
    const lhs = poseCompose(pA[i], poseX);
    const rhs = poseCompose(poseX, pB[i]);
    const diff = poseRelative(lhs, rhs);
    const wErr = so3LogFromQuat(diff);
    const rErr = Math.hypot(wErr[0], wErr[1], wErr[2]);
    const tErr = Math.hypot(lhs[4] - rhs[4], lhs[5] - rhs[5], lhs[6] - rhs[6]);
    sumRotSq += rErr * rErr;
    sumTransSq += tErr * tErr;
  }
  const rotError = Math.sqrt(sumRotSq / n);
  const transError = Math.sqrt(sumTransSq / n);
  const residual = Math.hypot(rotError, transError);
  return { poseX, rotError, transError, residual };
}

/**
 * 16. Yoshikawa manipulability & singular-value conditioning of a 6xN Jacobian via Jacobi eigensolver on J J^T.
 * @param {ArrayLike<number>} jacobian6xN Row-major flat matrix of length 6 * cols
 * @param {number} [cols=6]
 * @returns {{ yoshikawa: number, conditionNumber: number, minSigma: number, maxSigma: number, isSingular: boolean }}
 */
export function computeManipulability(jacobian6xN, cols = 6) {
  const n = Math.floor(assertFiniteNumber(cols, 'computeManipulability.cols'));
  if (n < 1) throw new RangeError('computeManipulability.cols: must be >= 1');
  const J = assertVector(jacobian6xN, 6 * n, 'computeManipulability.jacobian6xN');

  const JJT = new Float64Array(36);
  for (let r = 0; r < 6; r++) {
    for (let c = r; c < 6; c++) {
      let sum = 0;
      for (let k = 0; k < n; k++) {
        sum += J[r * n + k] * J[c * n + k];
      }
      JJT[r * 6 + c] = sum;
      JJT[c * 6 + r] = sum;
    }
  }

  const { values } = jacobiEigenSym(JJT, 6, 80);
  let prod = 1;
  const sigmas = new Float64Array(6);
  for (let i = 0; i < 6; i++) {
    const lam = values[i] > 0 ? values[i] : 0;
    sigmas[i] = Math.sqrt(lam);
    prod *= sigmas[i];
  }

  const maxSigma = sigmas[0];
  const minSigma = sigmas[5];
  const conditionNumber = minSigma > 1e-12 ? maxSigma / minSigma : Infinity;
  const isSingular = minSigma < 1e-6 || conditionNumber > 1e6 || !(prod > 1e-9);
  return {
    yoshikawa: prod,
    conditionNumber,
    minSigma,
    maxSigma,
    isSingular,
  };
}

/**
 * 17. Redundant manipulator IK step using damped pseudoinverse + null-space projector:
 *     qDot = J^+ taskErr6 + (I - J^+ J) qDotSecondary, where J^+ = J^T (J J^T + lambda^2 I)^-1.
 * @param {ArrayLike<number>} jacobian6xN
 * @param {number} cols
 * @param {ArrayLike<number>} taskErr6
 * @param {ArrayLike<number>|null} qDotSecondary
 * @param {{ damping?: number }} [opts={}]
 * @returns {Float64Array}
 */
export function solveNullSpaceIK(
  jacobian6xN,
  cols,
  taskErr6,
  qDotSecondary = null,
  { damping = 1e-3 } = {},
) {
  const n = Math.floor(assertFiniteNumber(cols, 'solveNullSpaceIK.cols'));
  if (n < 1) throw new RangeError('solveNullSpaceIK.cols: must be >= 1');
  const J = assertVector(jacobian6xN, 6 * n, 'solveNullSpaceIK.jacobian6xN');
  const err = assertVector(taskErr6, 6, 'solveNullSpaceIK.taskErr6');
  const q0 = qDotSecondary ? assertVector(qDotSecondary, n, 'solveNullSpaceIK.qDotSecondary') : new Float64Array(n);
  const lam = assertFiniteNumber(damping, 'solveNullSpaceIK.damping');
  const lam2 = lam * lam;

  const A = new Float64Array(36);
  for (let r = 0; r < 6; r++) {
    for (let c = r; c < 6; c++) {
      let s = 0;
      for (let k = 0; k < n; k++) {
        s += J[r * n + k] * J[c * n + k];
      }
      A[r * 6 + c] = s;
      A[c * 6 + r] = s;
    }
    A[r * 6 + r] += lam2;
  }

  const Jq0 = new Float64Array(6);
  for (let r = 0; r < 6; r++) {
    let s = 0;
    for (let k = 0; k < n; k++) s += J[r * n + k] * q0[k];
    Jq0[r] = s;
  }

  const y = solveLinearSystem(A, err, 6) ?? new Float64Array(6);
  const w = solveLinearSystem(A, Jq0, 6) ?? new Float64Array(6);

  const qDot = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    let primary = 0;
    let proj = 0;
    for (let r = 0; r < 6; r++) {
      const jrk = J[r * n + k];
      primary += jrk * y[r];
      proj += jrk * w[r];
    }
    qDot[k] = primary + (q0[k] - proj);
  }
  return qDot;
}

/**
 * 18. Higham scaled iterative polar decomposition projecting any 3x3 matrix onto SO(3) (det = +1).
 *     Falls back to right-handed Jacobi SVD for reflections or singular inputs.
 * @param {ArrayLike<number>} mat3x3 Row-major length-9 matrix
 * @returns {Float64Array}
 */
export function projectToSO3Polar(mat3x3) {
  const M = assertVector(mat3x3, 9, 'projectToSO3Polar.mat3x3');
  const det = mat3Det(M);

  // Reflections (det < 0) and near-singular matrices use optimal Kabsch SVD projection onto SO(3).
  if (det <= 1e-12) {
    return svdPolarSO3(M);
  }

  let X = Float64Array.from(M);
  let converged = false;
  for (let iter = 0; iter < 32; iter++) {
    const Xinv = mat3Inv(X);
    if (!Xinv) break;
    const gNum = mat3OneNorm(Xinv) * mat3InfNorm(Xinv);
    const gDen = mat3OneNorm(X) * mat3InfNorm(X);
    const gamma = (gNum > 0 && gDen > 0) ? Math.pow(gNum / gDen, 0.25) : 1;
    const invG = 1 / gamma;
    const next = new Float64Array(9);
    let diffSq = 0;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        // X_{k+1} = 0.5 * (gamma * X + gamma^-1 * X^{-T})
        const v = 0.5 * (gamma * X[r * 3 + c] + invG * Xinv[c * 3 + r]);
        next[r * 3 + c] = v;
        const d = v - X[r * 3 + c];
        diffSq += d * d;
      }
    }
    X = next;
    if (Math.sqrt(diffSq) <= 1e-15) {
      converged = true;
      break;
    }
  }

  if (!converged || mat3Det(X) <= 0.5) {
    return svdPolarSO3(M);
  }
  return X;
}

/**
 * 19. De Casteljau geodesic Bézier curve evaluation directly on SE(3).
 * @param {Array<ArrayLike<number>>} controlPoses
 * @param {number} u Parameter in [0, 1]
 * @returns {Float64Array}
 */
export function evalSE3Bezier(controlPoses, u) {
  if (!Array.isArray(controlPoses) || controlPoses.length === 0) {
    throw new RangeError('evalSE3Bezier: expected non-empty controlPoses array');
  }
  const uc = clamp(assertFiniteNumber(u, 'evalSE3Bezier.u'), 0, 1);
  const n = controlPoses.length;
  const pts = controlPoses.map((p, i) => normPose(p, `evalSE3Bezier.controlPoses[${i}]`));
  if (n === 1 || uc === 0) return pts[0];
  if (uc === 1) return pts[n - 1];

  for (let level = n - 1; level >= 1; level--) {
    for (let i = 0; i < level; i++) {
      pts[i] = se3Interp(pts[i], pts[i + 1], uc);
    }
  }
  return normPose(pts[0]);
}

/**
 * 20. Computes geodesic linear/angular velocity statistics, angular acceleration peak, and arc length.
 * @param {Array<ArrayLike<number>>} poses
 * @param {number} [dt=1/60]
 * @returns {{ maxLinSpeed: number, meanLinSpeed: number, maxAngSpeed: number, meanAngSpeed: number, maxAngAccel: number, arcLength: number, samples: number }}
 */
export function computeGeodesicVelocityStats(poses, dt = 1 / 60) {
  if (!Array.isArray(poses)) {
    throw new RangeError('computeGeodesicVelocityStats: expected poses array');
  }
  const stepDt = assertFiniteNumber(dt, 'computeGeodesicVelocityStats.dt');
  if (!(stepDt > 0)) {
    throw new RangeError('computeGeodesicVelocityStats.dt: must be > 0');
  }
  const n = poses.length;
  if (n < 2) {
    return {
      maxLinSpeed: 0,
      meanLinSpeed: 0,
      maxAngSpeed: 0,
      meanAngSpeed: 0,
      maxAngAccel: 0,
      arcLength: 0,
      samples: n,
    };
  }

  let maxLinSpeed = 0;
  let sumLinSpeed = 0;
  let maxAngSpeed = 0;
  let sumAngSpeed = 0;
  let maxAngAccel = 0;
  let arcLength = 0;
  let prevOmega = null;
  let prev = normPose(poses[0], 'computeGeodesicVelocityStats.poses[0]');

  for (let i = 1; i < n; i++) {
    const cur = normPose(poses[i], `computeGeodesicVelocityStats.poses[${i}]`);
    const ds = Math.hypot(cur[4] - prev[4], cur[5] - prev[5], cur[6] - prev[6]);
    const linSpeed = ds / stepDt;
    const rel = poseRelative(prev, cur);
    const dOmega = so3LogFromQuat(rel);
    const wx = dOmega[0] / stepDt;
    const wy = dOmega[1] / stepDt;
    const wz = dOmega[2] / stepDt;
    const angSpeed = Math.hypot(wx, wy, wz);

    arcLength += ds;
    sumLinSpeed += linSpeed;
    sumAngSpeed += angSpeed;
    if (linSpeed > maxLinSpeed) maxLinSpeed = linSpeed;
    if (angSpeed > maxAngSpeed) maxAngSpeed = angSpeed;
    if (prevOmega) {
      const angAccel = Math.hypot(wx - prevOmega[0], wy - prevOmega[1], wz - prevOmega[2]) / stepDt;
      if (angAccel > maxAngAccel) maxAngAccel = angAccel;
    }
    prevOmega = [wx, wy, wz];
    prev = cur;
  }

  const intervals = n - 1;
  return {
    maxLinSpeed,
    meanLinSpeed: sumLinSpeed / intervals,
    maxAngSpeed,
    meanAngSpeed: sumAngSpeed / intervals,
    maxAngAccel,
    arcLength,
    samples: n,
  };
}

/**
 * 21. 6x6 spatial inertia tensor with parallel-axis shift matching twist order [v; w]:
 *     [ m*I_3, -m*[c]_x; m*[c]_x, I_c - m*[c]_x^2 ].
 * @param {number} mass
 * @param {ArrayLike<number>} inertia3x3 Symmetric 3x3 inertia about center of mass (row-major)
 * @param {ArrayLike<number>} [com=[0,0,0]] Center-of-mass offset from frame origin
 * @returns {Float64Array}
 */
export function evalDualInertiaTensor(mass, inertia3x3, com = [0, 0, 0]) {
  const m = assertFiniteNumber(mass, 'evalDualInertiaTensor.mass');
  if (m < 0) throw new RangeError('evalDualInertiaTensor.mass: must be >= 0');
  const Ic = assertVector(inertia3x3, 9, 'evalDualInertiaTensor.inertia3x3');
  const c = assertVec3(com, 'evalDualInertiaTensor.com');

  const cSkew = skew3(c);
  const cSkew2 = mat3Mul(cSkew, cSkew);

  const topLeft = Float64Array.of(m, 0, 0, 0, m, 0, 0, 0, m);
  const topRight = new Float64Array(9);
  const botLeft = new Float64Array(9);
  const botRight = new Float64Array(9);
  for (let i = 0; i < 9; i++) {
    const tr = -m * cSkew[i];
    const bl = m * cSkew[i];
    const br = Ic[i] - m * cSkew2[i];
    topRight[i] = tr === 0 ? 0 : tr;
    botLeft[i] = bl === 0 ? 0 : bl;
    botRight[i] = br === 0 ? 0 : br;
  }

  const out = new Float64Array(36);
  setBlock3x3(out, 0, 0, topLeft);
  setBlock3x3(out, 0, 3, topRight);
  setBlock3x3(out, 3, 0, botLeft);
  setBlock3x3(out, 3, 3, botRight);
  return out;
}

/**
 * 22. Detects Euler gimbal-lock proximity from a unit-quaternion pose (matching engine/se3-ops.mjs XYZ/ZYX).
 * @param {ArrayLike<number>} pose
 * @param {{ thresholdDeg?: number, order?: 'XYZ'|'ZYX' }} [opts={}]
 * @returns {{ pitchDeg: number, marginToPoleDeg: number, atRisk: boolean, quaternionFallbackRecommended: true }}
 */
export function detectGimbalRisk(pose, { thresholdDeg = 8, order = 'XYZ' } = {}) {
  const p = normPose(pose, 'detectGimbalRisk.pose');
  const thresh = assertFiniteNumber(thresholdDeg, 'detectGimbalRisk.thresholdDeg');
  const w = p[0], x = p[1], y = p[2], z = p[3];

  let s;
  if (order === 'XYZ') {
    s = 2 * (x * z + w * y);
  } else if (order === 'ZYX') {
    s = 2 * (w * y - x * z);
  } else {
    throw new RangeError(`detectGimbalRisk: unsupported order "${order}" (expected "XYZ" or "ZYX")`);
  }

  const pitchDeg = Math.asin(clamp(s, -1, 1)) * RAD2DEG;
  const marginToPoleDeg = Math.max(0, 90 - Math.abs(pitchDeg));
  return {
    pitchDeg,
    marginToPoleDeg,
    atRisk: marginToPoleDeg <= thresh,
    quaternionFallbackRecommended: true,
  };
}
