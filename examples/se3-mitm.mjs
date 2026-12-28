// SE(3) Lie-group Meet-in-the-Middle (MITM) pose-library retrieval using VAEKTOR exp/log.
//
// Idea adapted from xeno-algebraic-jewels (SU(2)/SU(4) Z_d metric MITM):
//   Given two motion-primitive libraries A and B in SE(3) and a target pose T_tgt,
//   find argmin_{a,b} d_SE3(A_a * B_b, T_tgt) EXACTLY modulo the quaternion double
//   cover (q ~ -q, smooth at theta = pi) with certified block-pair pruning.
//
// Lower bound on d_SE3(A_i * B_j, tgt) = d_rot(qA qB, qT) + w_t * ||tA + R(qA) tB - tT||:
//   d_rot(qA qB, qT) >= max(0, d_rot(mu_qA mu_qB, qT) - RqA - RqB)
//   ||tA + R(qA) tB - tT|| >= max(0, ||mu_tA + R(mu_qA) mu_tB - tT|| - RtA - RtB - 2*RqA*(||mu_tB|| + RtB))

import {exp} from '../release/index.mjs';

function mulQuat(a, b) {
  return [
    a[0]*b[0] - a[1]*b[1] - a[2]*b[2] - a[3]*b[3],
    a[0]*b[1] + a[1]*b[0] + a[2]*b[3] - a[3]*b[2],
    a[0]*b[2] - a[1]*b[3] + a[2]*b[0] + a[3]*b[1],
    a[0]*b[3] + a[1]*b[2] - a[2]*b[1] + a[3]*b[0],
  ];
}

function rotateVec(q, v) {
  const tx = 2 * (q[2]*v[2] - q[3]*v[1]);
  const ty = 2 * (q[3]*v[0] - q[1]*v[2]);
  const tz = 2 * (q[1]*v[1] - q[2]*v[0]);
  return [
    v[0] + q[0]*tx + (q[2]*tz - q[3]*ty),
    v[1] + q[0]*ty + (q[3]*tx - q[1]*tz),
    v[2] + q[0]*tz + (q[1]*ty - q[2]*tx),
  ];
}

export function mulPose(a, b) {
  const q = mulQuat(a, b);
  const rt = rotateVec(a, [b[4], b[5], b[6]]);
  return [q[0], q[1], q[2], q[3], a[4] + rt[0], a[5] + rt[1], a[6] + rt[2]];
}

// Stable Z_2-invariant chord distance on S^3/{+1,-1}: min(||a-b||, ||a+b||)
export function quatDistZ2(a, b) {
  let dm2 = 0, dp2 = 0;
  for (let i = 0; i < 4; i++) {
    const dm = a[i] - b[i];
    const dp = a[i] + b[i];
    dm2 += dm * dm;
    dp2 += dp * dp;
  }
  return Math.sqrt(dm2 < dp2 ? dm2 : dp2);
}

export function transDist(a, b) {
  const dx = a[4] - b[4], dy = a[5] - b[5], dz = a[6] - b[6];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function poseDist(a, b, wTrans = 0.5) {
  return quatDistZ2(a, b) + wTrans * transDist(a, b);
}

export function buildBlockBounds(poses, blockSize) {
  const nb = Math.ceil(poses.length / blockSize);
  const blocks = [];
  for (let b = 0; b < nb; b++) {
    const start = b * blockSize;
    const end = Math.min(poses.length, start + blockSize);
    const mu = poses[start];
    let Rq = 0, Rt = 0;
    for (let i = start; i < end; i++) {
      const rq = quatDistZ2(poses[i], mu);
      const rt = transDist(poses[i], mu);
      if (rq > Rq) Rq = rq;
      if (rt > Rt) Rt = rt;
    }
    const muTNorm = Math.hypot(mu[4], mu[5], mu[6]);
    blocks.push({start, end, mu, Rq: Rq * (1 + 1e-10) + 1e-12, Rt: Rt * (1 + 1e-10) + 1e-12, muTNorm});
  }
  return blocks;
}

export function mitmSearch(libA, libB, target, {blockSize = 16, wTrans = 0.5} = {}) {
  const bA = buildBlockBounds(libA, blockSize);
  const bB = buildBlockBounds(libB, blockSize);
  const pairs = [];
  for (let i = 0; i < bA.length; i++) {
    const A = bA[i];
    for (let j = 0; j < bB.length; j++) {
      const B = bB[j];
      const m = mulPose(A.mu, B.mu);
      const dr = Math.max(0, quatDistZ2(m, target) - A.Rq - B.Rq);
      const dt = Math.max(0, transDist(m, target) - A.Rt - B.Rt - 2 * A.Rq * (B.muTNorm + B.Rt));
      pairs.push({A, B, lb: dr + wTrans * dt});
    }
  }
  pairs.sort((p, q) => p.lb - q.lb);

  let bestDist = Infinity, bestA = 0, bestB = 0, blocksOpened = 0;
  for (const p of pairs) {
    if (p.lb > bestDist + 1e-12) break;
    blocksOpened++;
    for (let ia = p.A.start; ia < p.A.end; ia++) {
      for (let ib = p.B.start; ib < p.B.end; ib++) {
        const d = poseDist(mulPose(libA[ia], libB[ib]), target, wTrans);
        if (d < bestDist) { bestDist = d; bestA = ia; bestB = ib; }
      }
    }
  }
  return {bestA, bestB, bestDist, blocksOpened, blocksTotal: pairs.length};
}

export function bruteForceSearch(libA, libB, target, {wTrans = 0.5} = {}) {
  let bestDist = Infinity, bestA = 0, bestB = 0;
  for (let ia = 0; ia < libA.length; ia++) {
    for (let ib = 0; ib < libB.length; ib++) {
      const d = poseDist(mulPose(libA[ia], libB[ib]), target, wTrans);
      if (d < bestDist) { bestDist = d; bestA = ia; bestB = ib; }
    }
  }
  return {bestA, bestB, bestDist};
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

export function makeClusteredLibrary(n, blockSize, sigma, seed) {
  const rng = makeRng(seed);
  const poses = [];
  for (let b = 0; b < n / blockSize; b++) {
    const center = Array.from(exp(Float64Array.of(
      gauss(rng) * 1.5, gauss(rng) * 1.5, gauss(rng) * 1.5,
      gauss(rng), gauss(rng), gauss(rng),
    )));
    for (let j = 0; j < blockSize; j++) {
      const delta = Array.from(exp(Float64Array.of(
        gauss(rng) * sigma, gauss(rng) * sigma, gauss(rng) * sigma,
        gauss(rng) * sigma, gauss(rng) * sigma, gauss(rng) * sigma,
      )));
      poses.push(mulPose(center, delta));
    }
  }
  return poses;
}

if (typeof process !== 'undefined' && (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('se3-mitm.mjs'))) {
  const N = 256, BS = 16;
  const A = makeClusteredLibrary(N, BS, 0.02, 101);
  const B = makeClusteredLibrary(N, BS, 0.02, 202);
  const perturb = Array.from(exp(Float64Array.of(0.004, -0.003, 0.002, 0.005, -0.004, 0.003)));
  const target = mulPose(mulPose(A[87], B[193]), perturb);
  // Flip quaternion sign to verify Z_2 equivalence
  for (let i = 0; i < 4; i++) target[i] = -target[i];

  const t0 = performance.now();
  const bf = bruteForceSearch(A, B, target);
  const bfMs = performance.now() - t0;

  const t1 = performance.now();
  const mt = mitmSearch(A, B, target, {blockSize: BS});
  const mtMs = performance.now() - t1;

  console.log(`SE(3) MITM ${N}x${N} (${N*N} poses): BF=${bfMs.toFixed(2)} ms | MITM=${mtMs.toFixed(2)} ms (${(bfMs/mtMs).toFixed(1)}x) | opened ${mt.blocksOpened}/${mt.blocksTotal} blocks | exact=${bf.bestA===mt.bestA && bf.bestB===mt.bestB}`);
}
