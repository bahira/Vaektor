// Pure zero-dependency ESM SE(3) Lie-group Meet-in-the-Middle (MITM) pose-library search.
// Works identically in Node.js and browsers with zero static Node built-in imports.
// Canonical VÆKTOR pose layout: [qw, qx, qy, qz, tx, ty, tz].
// Canonical twist layout:       [rho_x, rho_y, rho_z, phi_x, phi_y, phi_z].
//
// Upgraded from bahira/xeno-algebraic-jewels (MIT License) Phase 2/3:
//   - Tight exact SO(3) operator-norm bound: ||R_a - R_mu||_op = 2*sin(theta/2)
//     -> ||t_a + R_a*t_b - t_T|| >= max(0, ||mu_tA + R_muA*mu_tB - t_T|| - RtA - RtB - RopA*||mu_tB||)
//   - Greedy SE(3) clustering (greedyClusterPoses) for arbitrary unsorted pose libraries
//   - Reusable zero-alloc flat Float64Array index (createMitmIndex)
//   - Incumbent-primed certified B&B + Entropy Auto-Tuner fallback on unstructured clouds
//   - Optional zero-import WASM loader (loadSe3MitmWasm) compatible with sdk/se3_wasm/dist/se3_mitm.wasm

function assertPose(p, label) {
  if (!p || p.length !== 7) {
    throw new RangeError(`${label}: expected pose array of length 7 [qw,qx,qy,qz,tx,ty,tz]`);
  }
  for (let i = 0; i < 7; i++) {
    if (typeof p[i] !== 'number' || !Number.isFinite(p[i])) {
      throw new RangeError(`${label}[${i}]: expected finite number`);
    }
  }
}

function mulQuat(a, b) {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
}

function rotateVec(q, v) {
  const tx = 2 * (q[2] * v[2] - q[3] * v[1]);
  const ty = 2 * (q[3] * v[0] - q[1] * v[2]);
  const tz = 2 * (q[1] * v[1] - q[2] * v[0]);
  return [
    v[0] + q[0] * tx + (q[2] * tz - q[3] * ty),
    v[1] + q[0] * ty + (q[3] * tx - q[1] * tz),
    v[2] + q[0] * tz + (q[1] * ty - q[2] * tx),
  ];
}

function mulPose(a, b) {
  const q = mulQuat(a, b);
  const rt = rotateVec(a, [b[4], b[5], b[6]]);
  return [q[0], q[1], q[2], q[3], a[4] + rt[0], a[5] + rt[1], a[6] + rt[2]];
}

// Pure JS SE(3) exponential map: twist [rho(3), phi(3)] -> [qw, qx, qy, qz, tx, ty, tz].
function expSE3Pure(rho0, rho1, rho2, phi0, phi1, phi2) {
  const th2 = phi0 * phi0 + phi1 * phi1 + phi2 * phi2;
  const th = Math.sqrt(th2);
  let qw, qx, qy, qz;
  let A, B, C;
  if (th < 1e-8) {
    const h = 0.5 - th2 / 48;
    qw = 1 - th2 / 8 + (th2 * th2) / 384;
    qx = phi0 * h;
    qy = phi1 * h;
    qz = phi2 * h;
    A = 1 - th2 / 6 + (th2 * th2) / 120;
    B = 0.5 - th2 / 24 + (th2 * th2) / 720;
    C = 1 / 6 - th2 / 120 + (th2 * th2) / 5040;
  } else {
    const half = 0.5 * th;
    const s = Math.sin(half) / th;
    qw = Math.cos(half);
    qx = phi0 * s;
    qy = phi1 * s;
    qz = phi2 * s;
    A = Math.sin(th) / th;
    B = (1 - Math.cos(th)) / th2;
    C = (1 - A) / th2;
  }
  const c1x = phi1 * rho2 - phi2 * rho1;
  const c1y = phi2 * rho0 - phi0 * rho2;
  const c1z = phi0 * rho1 - phi1 * rho0;
  const c2x = phi1 * c1z - phi2 * c1y;
  const c2y = phi2 * c1x - phi0 * c1z;
  const c2z = phi0 * c1y - phi1 * c1x;
  return [
    qw, qx, qy, qz,
    rho0 + B * c1x + C * c2x,
    rho1 + B * c1y + C * c2y,
    rho2 + B * c1z + C * c2z,
  ];
}

// Stable Z_2-invariant chord distance on S^3 / {+1, -1}: min(||qA - qB||, ||qA + qB||).
export function quatDistZ2(a, b) {
  let dm2 = 0;
  let dp2 = 0;
  for (let i = 0; i < 4; i++) {
    const dm = a[i] - b[i];
    const dp = a[i] + b[i];
    dm2 += dm * dm;
    dp2 += dp * dp;
  }
  return Math.sqrt(dm2 < dp2 ? dm2 : dp2);
}

// Exact SO(3) operator-norm distance: ||R(qA) - R(qB)||_op = 2 * sin(theta / 2) = 2 * sqrt(1 - |<qA, qB>|^2).
export function rotOpDiff(a, b) {
  const na = Math.hypot(a[0], a[1], a[2], a[3]);
  const nb = Math.hypot(b[0], b[1], b[2], b[3]);
  if (na === 0 || nb === 0) return 2.0;
  let c = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]) / (na * nb);
  if (c > 1) c = 1;
  const s2 = 1 - c * c;
  return s2 > 0 ? 2 * Math.sqrt(s2) : 0;
}

export function transDist(a, b) {
  const dx = a[4] - b[4];
  const dy = a[5] - b[5];
  const dz = a[6] - b[6];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function poseDistSE3(a, b, wTrans = 0.5, wRot = 1.0) {
  return wRot * quatDistZ2(a, b) + wTrans * transDist(a, b);
}

// Flat-buffer helpers (zero allocation in inner query loops)
function quatDistZ2Flat(A, ao, B, bo) {
  const dm0 = A[ao] - B[bo];
  const dm1 = A[ao + 1] - B[bo + 1];
  const dm2 = A[ao + 2] - B[bo + 2];
  const dm3 = A[ao + 3] - B[bo + 3];
  const dm2Sum = dm0 * dm0 + dm1 * dm1 + dm2 * dm2 + dm3 * dm3;
  const dp0 = A[ao] + B[bo];
  const dp1 = A[ao + 1] + B[bo + 1];
  const dp2 = A[ao + 2] + B[bo + 2];
  const dp3 = A[ao + 3] + B[bo + 3];
  const dp2Sum = dp0 * dp0 + dp1 * dp1 + dp2 * dp2 + dp3 * dp3;
  return Math.sqrt(dm2Sum < dp2Sum ? dm2Sum : dp2Sum);
}

function rotOpDiffFlat(A, ao, B, bo) {
  const na2 = A[ao] * A[ao] + A[ao + 1] * A[ao + 1] + A[ao + 2] * A[ao + 2] + A[ao + 3] * A[ao + 3];
  const nb2 = B[bo] * B[bo] + B[bo + 1] * B[bo + 1] + B[bo + 2] * B[bo + 2] + B[bo + 3] * B[bo + 3];
  const denom = Math.sqrt(na2 * nb2);
  if (denom === 0) return 2.0;
  let c = Math.abs(A[ao] * B[bo] + A[ao + 1] * B[bo + 1] + A[ao + 2] * B[bo + 2] + A[ao + 3] * B[bo + 3]) / denom;
  if (c > 1) c = 1;
  const s2 = 1 - c * c;
  return s2 > 0 ? 2 * Math.sqrt(s2) : 0;
}

function composeDistFlat(A, ao, B, bo, tq0, tq1, tq2, tq3, tt0, tt1, tt2, wRot, wTrans) {
  const aw = A[ao], ax = A[ao + 1], ay = A[ao + 2], az = A[ao + 3];
  const bw = B[bo], bx = B[bo + 1], by = B[bo + 2], bz = B[bo + 3];
  const qw = aw * bw - ax * bx - ay * by - az * bz;
  const qx = aw * bx + ax * bw + ay * bz - az * by;
  const qy = aw * by - ax * bz + ay * bw + az * bx;
  const qz = aw * bz + ax * by - ay * bx + az * bw;

  const dm0 = qw - tq0, dm1 = qx - tq1, dm2 = qy - tq2, dm3 = qz - tq3;
  const dm2Sum = dm0 * dm0 + dm1 * dm1 + dm2 * dm2 + dm3 * dm3;
  const dp0 = qw + tq0, dp1 = qx + tq1, dp2 = qy + tq2, dp3 = qz + tq3;
  const dp2Sum = dp0 * dp0 + dp1 * dp1 + dp2 * dp2 + dp3 * dp3;
  const dRot = Math.sqrt(dm2Sum < dp2Sum ? dm2Sum : dp2Sum);

  if (wTrans === 0) return wRot * dRot;

  const btx = B[bo + 4], bty = B[bo + 5], btz = B[bo + 6];
  const uvx = 2 * (ay * btz - az * bty);
  const uvy = 2 * (az * btx - ax * btz);
  const uvz = 2 * (ax * bty - ay * btx);
  const rx = btx + aw * uvx + (ay * uvz - az * uvy);
  const ry = bty + aw * uvy + (az * uvx - ax * uvz);
  const rz = btz + aw * uvz + (ax * uvy - ay * uvx);
  const dx = A[ao + 4] + rx - tt0;
  const dy = A[ao + 5] + ry - tt1;
  const dz = A[ao + 6] + rz - tt2;
  return wRot * dRot + wTrans * Math.sqrt(dx * dx + dy * dy + dz * dz);
}

// Greedy SE(3) clustering: groups unsorted poses into tight blocks of size `blockSize`.
export function greedyClusterPoses(poses, blockSize = 16, opts = {}) {
  if (!Array.isArray(poses) || poses.length === 0) {
    throw new RangeError('greedyClusterPoses: expected non-empty array of poses');
  }
  if (!Number.isInteger(blockSize) || blockSize < 1) {
    throw new RangeError('greedyClusterPoses: blockSize must be integer >= 1');
  }
  const wRot = opts.wRot ?? 1.0;
  const wTrans = opts.wTrans ?? 0.5;
  const n = poses.length;
  const used = new Uint8Array(n);
  const outPoses = new Array(n);
  const origIndex = new Int32Array(n);
  const rem = [];
  let cursor = 0;
  let write = 0;

  while (write < n) {
    while (cursor < n && used[cursor]) cursor++;
    if (cursor >= n) break;
    const seedIdx = cursor;
    const seed = poses[seedIdx];
    used[seedIdx] = 1;
    outPoses[write] = seed;
    origIndex[write] = seedIdx;
    write++;

    const take = Math.min(blockSize - 1, n - write);
    if (take <= 0) continue;

    // Collect remaining indices & distances to seed
    rem.length = 0;
    for (let i = cursor + 1; i < n; i++) {
      if (used[i]) continue;
      rem.push({ idx: i, d: poseDistSE3(poses[i], seed, wTrans, wRot) });
    }
    rem.sort((a, b) => a.d - b.d);
    for (let k = 0; k < take && k < rem.length; k++) {
      const idx = rem[k].idx;
      used[idx] = 1;
      outPoses[write] = poses[idx];
      origIndex[write] = idx;
      write++;
    }
  }

  return { poses: outPoses, origIndex };
}

export function buildMitmBlocks(poses, blockSize = 16) {
  if (!Array.isArray(poses) || poses.length === 0) {
    throw new RangeError('poses: expected non-empty array of 7-element poses');
  }
  if (!Number.isInteger(blockSize) || blockSize < 1) {
    throw new RangeError('blockSize: expected integer >= 1');
  }
  const nb = Math.ceil(poses.length / blockSize);
  const blocks = new Array(nb);
  for (let b = 0; b < nb; b++) {
    const start = b * blockSize;
    const end = Math.min(poses.length, start + blockSize);
    const mu = poses[start];
    let Rq = 0;
    let Rop = 0;
    let Rt = 0;
    for (let i = start; i < end; i++) {
      const rq = quatDistZ2(poses[i], mu);
      const ro = rotOpDiff(poses[i], mu);
      const rt = transDist(poses[i], mu);
      if (rq > Rq) Rq = rq;
      if (ro > Rop) Rop = ro;
      if (rt > Rt) Rt = rt;
    }
    blocks[b] = {
      start,
      end,
      mu: [mu[0], mu[1], mu[2], mu[3], mu[4], mu[5], mu[6]],
      Rq: Rq * (1 + 1e-10) + 1e-12,
      Rop: Rop * (1 + 1e-10) + 1e-12,
      Rt: Rt * (1 + 1e-10) + 1e-12,
      muTNorm: Math.hypot(mu[4], mu[5], mu[6]),
    };
  }
  return blocks;
}

function packFlatPoses(poses) {
  const n = poses.length;
  const flat = new Float64Array(n * 7);
  for (let i = 0; i < n; i++) {
    const p = poses[i];
    const o = i * 7;
    flat[o] = p[0]; flat[o + 1] = p[1]; flat[o + 2] = p[2]; flat[o + 3] = p[3];
    flat[o + 4] = p[4]; flat[o + 5] = p[5]; flat[o + 6] = p[6];
  }
  return flat;
}

function computeSpreadStats(flat, nb, blockSize, n) {
  if (nb <= 1) return { spreadQ: 1, spreadT: 1, avgRq: 0, avgRt: 0 };
  let sumRq = 0;
  let sumRt = 0;
  let sumDq = 0;
  let sumDt = 0;
  let pairs = 0;
  const sampleNb = Math.min(nb, 24);
  const stride = Math.max(1, Math.floor(nb / sampleNb));

  for (let b = 0; b < nb; b++) {
    const start = b * blockSize;
    const end = Math.min(n, start + blockSize);
    const mo = start * 7;
    let maxQ = 0;
    let maxT = 0;
    for (let i = start; i < end; i++) {
      const o = i * 7;
      const dq = quatDistZ2Flat(flat, o, flat, mo);
      const dt = Math.hypot(flat[o + 4] - flat[mo + 4], flat[o + 5] - flat[mo + 5], flat[o + 6] - flat[mo + 6]);
      if (dq > maxQ) maxQ = dq;
      if (dt > maxT) maxT = dt;
    }
    sumRq += maxQ;
    sumRt += maxT;
  }

  for (let i = 0; i < nb; i += stride) {
    const oi = i * blockSize * 7;
    for (let j = i + stride; j < nb; j += stride) {
      const oj = j * blockSize * 7;
      sumDq += quatDistZ2Flat(flat, oi, flat, oj);
      sumDt += Math.hypot(flat[oi + 4] - flat[oj + 4], flat[oi + 5] - flat[oj + 5], flat[oi + 6] - flat[oj + 6]);
      pairs++;
    }
  }
  return {
    avgRq: sumRq / nb,
    avgRt: sumRt / nb,
    spreadQ: pairs > 0 ? sumDq / pairs : 1,
    spreadT: pairs > 0 ? sumDt / pairs : 1,
  };
}

// Builds a reusable zero-alloc flat Float64Array MITM index with optional greedy clustering.
export function createMitmIndex(libA, libB, opts = {}) {
  if (!Array.isArray(libA) || libA.length === 0) {
    throw new RangeError('libA: expected non-empty array of poses');
  }
  if (!Array.isArray(libB) || libB.length === 0) {
    throw new RangeError('libB: expected non-empty array of poses');
  }
  for (let i = 0; i < libA.length; i++) assertPose(libA[i], `libA[${i}]`);
  for (let i = 0; i < libB.length; i++) assertPose(libB[i], `libB[${i}]`);

  const blockSize = opts.blockSize ?? 16;
  if (!Number.isInteger(blockSize) || blockSize < 1) {
    throw new RangeError('blockSize: expected integer >= 1');
  }
  const wRot = opts.wRot ?? 1.0;
  const wTrans = opts.wTrans ?? 0.5;
  if (typeof wRot !== 'number' || !Number.isFinite(wRot) || wRot < 0) {
    throw new RangeError('wRot: expected finite number >= 0');
  }
  if (typeof wTrans !== 'number' || !Number.isFinite(wTrans) || wTrans < 0) {
    throw new RangeError('wTrans: expected finite number >= 0');
  }
  const doCluster = opts.cluster !== false;

  const nA = libA.length;
  const nB = libB.length;
  let cA, cB;
  if (doCluster) {
    cA = greedyClusterPoses(libA, blockSize, { wRot, wTrans });
    cB = greedyClusterPoses(libB, blockSize, { wRot, wTrans });
  } else {
    cA = { poses: libA, origIndex: Int32Array.from({ length: nA }, (_, i) => i) };
    cB = { poses: libB, origIndex: Int32Array.from({ length: nB }, (_, i) => i) };
  }

  const flatA = packFlatPoses(cA.poses);
  const flatB = packFlatPoses(cB.poses);
  const origA = cA.origIndex;
  const origB = cB.origIndex;

  const nbA = Math.ceil(nA / blockSize);
  const nbB = Math.ceil(nB / blockSize);

  const muA = new Float64Array(nbA * 7);
  const raRot = new Float64Array(nbA);
  const raRop = new Float64Array(nbA);
  const raTrans = new Float64Array(nbA);
  const epsScale = 1 + 1e-10;
  const epsAbs = 1e-12;

  for (let ba = 0; ba < nbA; ba++) {
    const i0 = ba * blockSize;
    const i1 = Math.min(nA, i0 + blockSize);
    const mo = i0 * 7;
    const bo = ba * 7;
    for (let k = 0; k < 7; k++) muA[bo + k] = flatA[mo + k];
    let mr = 0, mro = 0, mt = 0;
    for (let i = i0; i < i1; i++) {
      const o = i * 7;
      const dr = quatDistZ2Flat(flatA, o, muA, bo);
      const ro = rotOpDiffFlat(flatA, o, muA, bo);
      const dt = Math.hypot(flatA[o + 4] - muA[bo + 4], flatA[o + 5] - muA[bo + 5], flatA[o + 6] - muA[bo + 6]);
      if (dr > mr) mr = dr;
      if (ro > mro) mro = ro;
      if (dt > mt) mt = dt;
    }
    raRot[ba] = mr * epsScale + epsAbs;
    raRop[ba] = mro * epsScale + epsAbs;
    raTrans[ba] = mt * epsScale + epsAbs;
  }

  const muB = new Float64Array(nbB * 7);
  const rbRot = new Float64Array(nbB);
  const rbTrans = new Float64Array(nbB);
  const bTNorm = new Float64Array(nbB);

  for (let bb = 0; bb < nbB; bb++) {
    const j0 = bb * blockSize;
    const j1 = Math.min(nB, j0 + blockSize);
    const mo = j0 * 7;
    const bo = bb * 7;
    for (let k = 0; k < 7; k++) muB[bo + k] = flatB[mo + k];
    bTNorm[bb] = Math.hypot(muB[bo + 4], muB[bo + 5], muB[bo + 6]);
    let mr = 0, mt = 0;
    for (let j = j0; j < j1; j++) {
      const o = j * 7;
      const dr = quatDistZ2Flat(flatB, o, muB, bo);
      const dt = Math.hypot(flatB[o + 4] - muB[bo + 4], flatB[o + 5] - muB[bo + 5], flatB[o + 6] - muB[bo + 6]);
      if (dr > mr) mr = dr;
      if (dt > mt) mt = dt;
    }
    rbRot[bb] = mr * epsScale + epsAbs;
    rbTrans[bb] = mt * epsScale + epsAbs;
  }

  // Phase-3 Entropy Auto-Tuner certificate: compare mean block radius against global leader spread
  const stA = computeSpreadStats(flatA, nbA, blockSize, nA);
  const stB = computeSpreadStats(flatB, nbB, blockSize, nB);
  const rotRatio = Math.max(
    stA.spreadQ > 1e-9 ? stA.avgRq / stA.spreadQ : (stA.avgRq <= 1e-9 ? 0 : 1),
    stB.spreadQ > 1e-9 ? stB.avgRq / stB.spreadQ : (stB.avgRq <= 1e-9 ? 0 : 1),
  );
  const transRatio = Math.max(
    stA.spreadT > 1e-9 ? stA.avgRt / stA.spreadT : (stA.avgRt <= 1e-9 ? 0 : 1),
    stB.spreadT > 1e-9 ? stB.avgRt / stB.spreadT : (stB.avgRt <= 1e-9 ? 0 : 1),
  );
  const blockSpreadRatio = wTrans > 0 ? Math.max(rotRatio, transRatio) : rotRatio;
  const recommendBB = nbA * nbB >= 4 && blockSpreadRatio <= 0.55;
  const entropyCert = {
    rotRadiusRatio: rotRatio,
    transRadiusRatio: transRatio,
    blockSpreadRatio,
    recommendBB,
  };

  const blocksTotal = nbA * nbB;
  // Reusable scratch buffers (zero alloc during query)
  const candLb = new Float64Array(blocksTotal);
  const candBa = new Int32Array(blocksTotal);
  const candBb = new Int32Array(blocksTotal);
  const candOrd = new Int32Array(blocksTotal);

  function query(target, qOpts = {}) {
    assertPose(target, 'target');
    const qWRot = qOpts.wRot ?? wRot;
    const qWTrans = qOpts.wTrans ?? wTrans;
    const mode = qOpts.mode ?? 'auto';
    if (typeof qWRot !== 'number' || !Number.isFinite(qWRot) || qWRot < 0) {
      throw new RangeError('wRot: expected finite number >= 0');
    }
    if (typeof qWTrans !== 'number' || !Number.isFinite(qWTrans) || qWTrans < 0) {
      throw new RangeError('wTrans: expected finite number >= 0');
    }

    const tq0 = target[0], tq1 = target[1], tq2 = target[2], tq3 = target[3];
    const tt0 = target[4], tt1 = target[5], tt2 = target[6];
    const useFlat = mode === 'flat' || (mode === 'auto' && !recommendBB);

    if (useFlat) {
      let bestDist = Infinity;
      let bestIa = 0;
      let bestIb = 0;
      for (let i = 0; i < nA; i++) {
        const ao = i * 7;
        for (let j = 0; j < nB; j++) {
          const d = composeDistFlat(flatA, ao, flatB, j * 7, tq0, tq1, tq2, tq3, tt0, tt1, tt2, qWRot, qWTrans);
          if (d < bestDist) {
            bestDist = d;
            bestIa = i;
            bestIb = j;
          }
        }
      }
      const bestA = origA[bestIa];
      const bestB = origB[bestIb];
      return {
        bestA,
        bestB,
        bestDist,
        bestPose: mulPose(libA[bestA], libB[bestB]),
        blocksOpened: blocksTotal,
        blocksTotal,
        prunedPct: 0,
        usedFlatFallback: true,
        entropyCert,
      };
    }

    // Incumbent-primed certified B&B: evaluate up to 32 strided leader pairs first
    let bestDist = Infinity;
    let bestIa = 0;
    let bestIb = 0;
    const probeStride = Math.max(1, Math.floor(blocksTotal / 32));
    for (let idx = 0; idx < blocksTotal; idx += probeStride) {
      const ba = Math.floor(idx / nbB);
      const bb = idx - ba * nbB;
      const d = composeDistFlat(muA, ba * 7, muB, bb * 7, tq0, tq1, tq2, tq3, tt0, tt1, tt2, qWRot, qWTrans);
      if (d < bestDist) {
        bestDist = d;
        bestIa = ba * blockSize;
        bestIb = bb * blockSize;
      }
    }

    // Compute exact block-pair lower bounds using tight SO(3) operator-norm diff (RopA * ||mu_tB||)
    let candCount = 0;
    for (let ba = 0; ba < nbA; ba++) {
      const ao = ba * 7;
      const aw = muA[ao], ax = muA[ao + 1], ay = muA[ao + 2], az = muA[ao + 3];
      const atx = muA[ao + 4], aty = muA[ao + 5], atz = muA[ao + 6];
      const rar = raRot[ba];
      const rao = raRop[ba];
      const rat = raTrans[ba];
      for (let bb = 0; bb < nbB; bb++) {
        const bo = bb * 7;
        const bw = muB[bo], bx = muB[bo + 1], by = muB[bo + 2], bz = muB[bo + 3];
        const qw = aw * bw - ax * bx - ay * by - az * bz;
        const qx = aw * bx + ax * bw + ay * bz - az * by;
        const qy = aw * by - ax * bz + ay * bw + az * bx;
        const qz = aw * bz + ax * by - ay * bx + az * bw;

        const dm0 = qw - tq0, dm1 = qx - tq1, dm2 = qy - tq2, dm3 = qz - tq3;
        const dm2Sum = dm0 * dm0 + dm1 * dm1 + dm2 * dm2 + dm3 * dm3;
        const dp0 = qw + tq0, dp1 = qx + tq1, dp2 = qy + tq2, dp3 = qz + tq3;
        const dp2Sum = dp0 * dp0 + dp1 * dp1 + dp2 * dp2 + dp3 * dp3;
        let dr = Math.sqrt(dm2Sum < dp2Sum ? dm2Sum : dp2Sum) - rar - rbRot[bb];
        if (dr < 0) dr = 0;

        let lb = qWRot * dr;
        if (qWTrans > 0) {
          const btx = muB[bo + 4], bty = muB[bo + 5], btz = muB[bo + 6];
          const uvx = 2 * (ay * btz - az * bty);
          const uvy = 2 * (az * btx - ax * btz);
          const uvz = 2 * (ax * bty - ay * btx);
          const dx = atx + btx + aw * uvx + (ay * uvz - az * uvy) - tt0;
          const dy = aty + bty + aw * uvy + (az * uvx - ax * uvz) - tt1;
          const dz = atz + btz + aw * uvz + (ax * uvy - ay * uvx) - tt2;
          let dt = Math.sqrt(dx * dx + dy * dy + dz * dz) - rat - rbTrans[bb] - rao * bTNorm[bb];
          if (dt < 0) dt = 0;
          lb += qWTrans * dt;
        }

        if (lb <= bestDist + 1e-12) {
          candLb[candCount] = lb;
          candBa[candCount] = ba;
          candBb[candCount] = bb;
          candOrd[candCount] = candCount;
          candCount++;
        }
      }
    }

    // Sort only surviving candidates (typed slice view)
    const ordView = candOrd.subarray(0, candCount);
    ordView.sort((x, y) => candLb[x] - candLb[y]);

    let blocksOpened = 0;
    for (let k = 0; k < candCount; k++) {
      const idx = ordView[k];
      if (candLb[idx] > bestDist + 1e-12) break;
      blocksOpened++;
      const i0 = candBa[idx] * blockSize;
      const i1 = i0 + blockSize < nA ? i0 + blockSize : nA;
      const j0 = candBb[idx] * blockSize;
      const j1 = j0 + blockSize < nB ? j0 + blockSize : nB;
      for (let i = i0; i < i1; i++) {
        const ao = i * 7;
        for (let j = j0; j < j1; j++) {
          const d = composeDistFlat(flatA, ao, flatB, j * 7, tq0, tq1, tq2, tq3, tt0, tt1, tt2, qWRot, qWTrans);
          if (d < bestDist) {
            bestDist = d;
            bestIa = i;
            bestIb = j;
          }
        }
      }
    }

    const bestA = origA[bestIa];
    const bestB = origB[bestIb];
    const prunedPct = blocksTotal > 0 ? 100 * (1 - blocksOpened / blocksTotal) : 0;
    return {
      bestA,
      bestB,
      bestDist,
      bestPose: mulPose(libA[bestA], libB[bestB]),
      blocksOpened,
      blocksTotal,
      prunedPct,
      usedFlatFallback: false,
      entropyCert,
    };
  }

  return {
    nA,
    nB,
    nbA,
    nbB,
    blockSize,
    clustered: doCluster,
    entropyCert,
    query,
  };
}

export function mitmSearchSE3(libA, libB, target, opts = {}) {
  const { blockSize = 16, wTrans = 0.5, wRot = 1.0, cluster = false, mode = 'auto' } = opts;
  const idx = createMitmIndex(libA, libB, { blockSize, wTrans, wRot, cluster });
  return idx.query(target, { wTrans, wRot, mode });
}

export function bruteForceMitmSE3(libA, libB, target, { wTrans = 0.5, wRot = 1.0 } = {}) {
  if (!Array.isArray(libA) || libA.length === 0) {
    throw new RangeError('libA: expected non-empty array of poses');
  }
  if (!Array.isArray(libB) || libB.length === 0) {
    throw new RangeError('libB: expected non-empty array of poses');
  }
  assertPose(target, 'target');
  for (let i = 0; i < libA.length; i++) assertPose(libA[i], `libA[${i}]`);
  for (let i = 0; i < libB.length; i++) assertPose(libB[i], `libB[${i}]`);
  if (typeof wTrans !== 'number' || !Number.isFinite(wTrans) || wTrans < 0) {
    throw new RangeError('wTrans: expected finite number >= 0');
  }
  if (typeof wRot !== 'number' || !Number.isFinite(wRot) || wRot < 0) {
    throw new RangeError('wRot: expected finite number >= 0');
  }

  let bestDist = Infinity;
  let bestA = 0;
  let bestB = 0;
  for (let ia = 0; ia < libA.length; ia++) {
    const pa = libA[ia];
    for (let ib = 0; ib < libB.length; ib++) {
      const d = poseDistSE3(mulPose(pa, libB[ib]), target, wTrans, wRot);
      if (d < bestDist) {
        bestDist = d;
        bestA = ia;
        bestB = ib;
      }
    }
  }
  return { bestA, bestB, bestDist, bestPose: mulPose(libA[bestA], libB[bestB]) };
}

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(rng) {
  const u1 = Math.max(1e-12, rng());
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * rng());
}

export function makeClusteredPoseLibrary(n, blockSize = 16, sigma = 0.02, seed = 101) {
  if (!Number.isInteger(n) || n < 1) {
    throw new RangeError('n: expected positive integer');
  }
  if (!Number.isInteger(blockSize) || blockSize < 1) {
    throw new RangeError('blockSize: expected positive integer');
  }
  const rng = makeRng(seed);
  const poses = [];
  const nb = Math.ceil(n / blockSize);
  for (let b = 0; b < nb; b++) {
    const center = expSE3Pure(
      gauss(rng) * 1.5, gauss(rng) * 1.5, gauss(rng) * 1.5,
      gauss(rng), gauss(rng), gauss(rng),
    );
    const count = Math.min(blockSize, n - poses.length);
    for (let j = 0; j < count; j++) {
      const delta = expSE3Pure(
        gauss(rng) * sigma, gauss(rng) * sigma, gauss(rng) * sigma,
        gauss(rng) * sigma, gauss(rng) * sigma, gauss(rng) * sigma,
      );
      poses.push(mulPose(center, delta));
    }
  }
  return poses;
}

// Optional zero-import WASM loader compatible with xeno-algebraic-jewels sdk/se3_wasm/dist/se3_mitm.wasm.
// Browser-safe: loads filesystem path strings lazily in Node without static built-in imports.
export async function loadSe3MitmWasm(wasmInput) {
  let bytes;
  if (wasmInput instanceof Uint8Array) {
    bytes = wasmInput;
  } else if (wasmInput instanceof ArrayBuffer) {
    bytes = new Uint8Array(wasmInput);
  } else if (typeof Response !== 'undefined' && wasmInput instanceof Response) {
    bytes = new Uint8Array(await wasmInput.arrayBuffer());
  } else if (typeof wasmInput === 'string') {
    if (typeof process !== 'undefined' && process.versions?.node && !/^https?:\/\//.test(wasmInput)) {
      const fsMod = ['node', 'fs/promises'].join(':');
      const fs = await import(/* @vite-ignore */ fsMod);
      bytes = new Uint8Array(await fs.readFile(wasmInput));
    } else {
      const resp = await fetch(wasmInput);
      bytes = new Uint8Array(await resp.arrayBuffer());
    }
  } else {
    throw new TypeError('loadSe3MitmWasm: expected Uint8Array, ArrayBuffer, Response, or path/URL string');
  }

  const mod = await WebAssembly.compile(bytes);
  const imports = WebAssembly.Module.imports(mod);
  const inst = await WebAssembly.instantiate(mod, {});
  const ex = inst.exports;

  const f64 = () => new Float64Array(ex.memory.buffer);
  const i32 = () => new Int32Array(ex.memory.buffer);
  const u32 = () => new Uint32Array(ex.memory.buffer);

  function writePoses(poses) {
    const n = poses.length;
    const byteLen = n * 56;
    const ptr = ex.se3_alloc(byteLen);
    const view = new Float64Array(ex.memory.buffer, ptr, n * 7);
    for (let i = 0; i < n; i++) {
      const p = poses[i];
      const o = i * 7;
      view[o] = p[0]; view[o + 1] = p[1]; view[o + 2] = p[2]; view[o + 3] = p[3];
      view[o + 4] = p[4]; view[o + 5] = p[5]; view[o + 6] = p[6];
    }
    return { ptr, byteLen, n };
  }

  return {
    imports,
    byteSize: bytes.byteLength,
    dist(a, b, wRot = 1.0, wTrans = 0.5) {
      const pA = ex.se3_alloc(56);
      const pB = ex.se3_alloc(56);
      new Float64Array(ex.memory.buffer, pA, 7).set(a);
      new Float64Array(ex.memory.buffer, pB, 7).set(b);
      const d = ex.se3_dist(pA, pB, wRot, wTrans);
      ex.se3_free(pA, 56);
      ex.se3_free(pB, 56);
      return d;
    },
    buildIndex(posesA, posesB, blockSz = 16, wRot = 1.0, wTrans = 0.5) {
      const bufA = writePoses(posesA);
      const bufB = writePoses(posesB);
      const handle = ex.se3_index_build(bufA.ptr, bufA.n, bufB.ptr, bufB.n, blockSz, wRot, wTrans);
      ex.se3_free(bufA.ptr, bufA.byteLen);
      ex.se3_free(bufB.ptr, bufB.byteLen);
      const pTgt = ex.se3_alloc(56);
      const pRes = ex.se3_alloc(24);
      return {
        query(tgt, wR = wRot, wT = wTrans) {
          new Float64Array(ex.memory.buffer, pTgt, 7).set(tgt);
          ex.se3_index_query(handle, pTgt, wR, wT, pRes);
          const offI = pRes >> 2;
          const offF = (pRes + 16) >> 3;
          return {
            bestA: i32()[offI],
            bestB: i32()[offI + 1],
            blocksOpened: u32()[offI + 2],
            blocksTotal: u32()[offI + 3],
            bestDist: f64()[offF],
          };
        },
        dispose() {
          ex.se3_free(pTgt, 56);
          ex.se3_free(pRes, 24);
          ex.se3_index_free(handle);
        },
      };
    },
  };
}
