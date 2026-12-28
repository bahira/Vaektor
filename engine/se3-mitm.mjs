// Pure zero-dependency ESM SE(3) Lie-group Meet-in-the-Middle (MITM) pose-library search.
// Works identically in Node.js and browsers with zero WASM/release/ imports.
// Canonical VÆKTOR pose layout: [qw, qx, qy, qz, tx, ty, tz].
// Canonical twist layout:       [rho_x, rho_y, rho_z, phi_x, phi_y, phi_z].
//
// Given two motion-primitive libraries A and B in SE(3) and a target pose T_tgt,
// finds argmin_{a,b} (d_Z2(qA*qB, qT) + wTrans * ||tA + R(qA)*tB - tT||)
// EXACTLY modulo quaternion double cover (q ~ -q, smooth at theta = pi)
// using certified block-pair branch-and-bound pruning:
//   d_rot(qA*qB, qT) >= max(0, d_Z2(mu_qA*mu_qB, qT) - RqA - RqB)
//   ||tA + R(qA)*tB - tT|| >= max(0, ||mu_tA + R(mu_qA)*mu_tB - tT|| - RtA - RtB - 2*RqA*(||mu_tB|| + RtB))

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
  // w x rho
  const c1x = phi1 * rho2 - phi2 * rho1;
  const c1y = phi2 * rho0 - phi0 * rho2;
  const c1z = phi0 * rho1 - phi1 * rho0;
  // w x (w x rho)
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

export function transDist(a, b) {
  const dx = a[4] - b[4];
  const dy = a[5] - b[5];
  const dz = a[6] - b[6];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function poseDistSE3(a, b, wTrans = 0.5) {
  return quatDistZ2(a, b) + wTrans * transDist(a, b);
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
    let Rt = 0;
    for (let i = start; i < end; i++) {
      const rq = quatDistZ2(poses[i], mu);
      const rt = transDist(poses[i], mu);
      if (rq > Rq) Rq = rq;
      if (rt > Rt) Rt = rt;
    }
    blocks[b] = {
      start,
      end,
      mu: [mu[0], mu[1], mu[2], mu[3], mu[4], mu[5], mu[6]],
      Rq: Rq * (1 + 1e-10) + 1e-12,
      Rt: Rt * (1 + 1e-10) + 1e-12,
      muTNorm: Math.hypot(mu[4], mu[5], mu[6]),
    };
  }
  return blocks;
}

export function mitmSearchSE3(libA, libB, target, { blockSize = 16, wTrans = 0.5 } = {}) {
  if (!Array.isArray(libA) || libA.length === 0) {
    throw new RangeError('libA: expected non-empty array of poses');
  }
  if (!Array.isArray(libB) || libB.length === 0) {
    throw new RangeError('libB: expected non-empty array of poses');
  }
  assertPose(target, 'target');
  for (let i = 0; i < libA.length; i++) assertPose(libA[i], `libA[${i}]`);
  for (let i = 0; i < libB.length; i++) assertPose(libB[i], `libB[${i}]`);
  if (!Number.isInteger(blockSize) || blockSize < 1) {
    throw new RangeError('blockSize: expected integer >= 1');
  }
  if (typeof wTrans !== 'number' || !Number.isFinite(wTrans) || wTrans < 0) {
    throw new RangeError('wTrans: expected finite number >= 0');
  }

  const bA = buildMitmBlocks(libA, blockSize);
  const bB = buildMitmBlocks(libB, blockSize);
  const pairs = [];
  for (let i = 0; i < bA.length; i++) {
    const A = bA[i];
    for (let j = 0; j < bB.length; j++) {
      const B = bB[j];
      const m = mulPose(A.mu, B.mu);
      const dr = Math.max(0, quatDistZ2(m, target) - A.Rq - B.Rq);
      const dt = Math.max(0, transDist(m, target) - A.Rt - B.Rt - 2 * A.Rq * (B.muTNorm + B.Rt));
      pairs.push({ A, B, lb: dr + wTrans * dt });
    }
  }
  pairs.sort((p, q) => p.lb - q.lb);

  let bestDist = Infinity;
  let bestA = 0;
  let bestB = 0;
  let blocksOpened = 0;
  for (let k = 0; k < pairs.length; k++) {
    const p = pairs[k];
    if (p.lb > bestDist + 1e-12) break;
    blocksOpened++;
    for (let ia = p.A.start; ia < p.A.end; ia++) {
      const pa = libA[ia];
      for (let ib = p.B.start; ib < p.B.end; ib++) {
        const d = poseDistSE3(mulPose(pa, libB[ib]), target, wTrans);
        if (d < bestDist) {
          bestDist = d;
          bestA = ia;
          bestB = ib;
        }
      }
    }
  }
  const bestPose = mulPose(libA[bestA], libB[bestB]);
  const prunedPct = pairs.length > 0 ? 100 * (1 - blocksOpened / pairs.length) : 0;
  return { bestA, bestB, bestDist, bestPose, blocksOpened, blocksTotal: pairs.length, prunedPct };
}

export function bruteForceMitmSE3(libA, libB, target, { wTrans = 0.5 } = {}) {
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

  let bestDist = Infinity;
  let bestA = 0;
  let bestB = 0;
  for (let ia = 0; ia < libA.length; ia++) {
    const pa = libA[ia];
    for (let ib = 0; ib < libB.length; ib++) {
      const d = poseDistSE3(mulPose(pa, libB[ib]), target, wTrans);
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
