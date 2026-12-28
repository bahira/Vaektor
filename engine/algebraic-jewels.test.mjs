import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  kulischSum,
  kulischDot,
  compensatedSum,
  compensatedDot,
  welfordStats,
  freivaldsVerifyMatVec,
  freivaldsVerifyMatMul,
  freivaldsVerifyConv1D,
  freivaldsVerifyLinearSystem,
  mahlerCirculantLogDet,
  sha256Hex,
  createComputeReceipt,
  valuationRbfPrefilterF32,
  valuationGaussianPrefilterF32,
  encodePoseBitSignature64,
  createBitbucketIndex,
  bitbucketEntropyCertificate,
  bitbucketQueryAuto,
  greedyClusterPoses,
  createMitmIndex,
  bruteForceMitmSE3,
  makeClusteredPoseLibrary,
  rotOpDiff,
  solveCholesky,
  svdMaxSpectralNorm,
  registerPointsSE3,
  optimizePoseGraph,
  s2EntropyCertificate,
  certifiedNearestPoseAuto,
  buildPoseSuperPages,
  exp,
  compose,
  relative,
} from './index.mjs';
import { solveLinear as solveLinearRaw } from './linalg.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('kulischSum & kulischDot achieve 0 ULP on catastrophic cancellation & edge cases', () => {
  // Naive sum returns 0
  assert.equal(1e100 + Math.PI + -1e100, 0);
  assert.equal(kulischSum([1e100, Math.PI, -1e100]), Math.PI);
  assert.equal(kulischSum([1e300, 1e300, -1e300, -1e300, 1e-300]), 1e-300);

  // Subnormal preservation
  const sub = Number.MIN_VALUE;
  assert.equal(kulischSum([1, sub, -1]), sub);
  assert.equal(kulischSum([sub, sub]), 2 * sub);
  assert.equal(kulischSum([]), 0);
  assert.ok(Number.isNaN(kulischSum([Infinity, -Infinity])));
  assert.equal(kulischSum([1, Infinity]), Infinity);
  assert.ok(Number.isNaN(kulischSum([1, NaN])));

  // Cancellation dot product
  const a = [1e16, 1.5e-15, -1e16];
  const b = [1.0, 1.0, 1.0];
  assert.equal(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], 0);
  assert.equal(kulischDot(a, b), 1.5e-15);

  // Overflow-free cancellation dot
  assert.equal(kulischDot([1e200, 3.0, -1e200], [1e100, 2.0, 1e100]), 6.0);

  // Compensated fast arithmetic
  assert.ok(Math.abs(compensatedSum([1e16, 1, -1e16]) - 1) === 0);
  assert.ok(Math.abs(compensatedDot([1e8, 1e-8, -1e8], [1e8, 1, 1e8]) - 1e-8) < 1e-22);
});

test('welfordStats guarantees non-negative variance under extreme mean offset', () => {
  const vals = new Float64Array(1000);
  for (let i = 0; i < 1000; i++) vals[i] = 1e9 + (i % 2 === 0 ? -1e-6 : 1e-6);
  const st = welfordStats(vals);
  assert.equal(st.count, 1000);
  assert.ok(st.variance >= 0);
  assert.ok(st.sampleVariance >= 0);
  assert.ok(Math.abs(st.mean - 1e9) < 1e-6);
  // 1e9 in IEEE-754 float64 has ulp ~ 1.19e-7, so input rounding bounds stdDev accuracy to ~1e-7
  assert.ok(Math.abs(st.stdDev - 1e-6) < 2e-7, `stdDev=${st.stdDev}`);
  // Exact offset where inputs are representable: 1e6 ± 1e-3
  const v2 = new Float64Array(1000);
  for (let i = 0; i < 1000; i++) v2[i] = 1e6 + (i % 2 === 0 ? -1e-3 : 1e-3);
  const st2 = welfordStats(v2);
  assert.ok(Math.abs(st2.stdDev - 1e-3) < 1e-9, `stdDev2=${st2.stdDev}`);
});

test('Freivalds F_{2^61-1} verifiers catch 1-bit & CRT blind-spot forgeries', () => {
  // NIST SHA-256 vector
  assert.equal(
    sha256Hex('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
  const rec = createComputeReceipt('test', { b: 2, a: 1 });
  assert.equal(rec.canonicalJson, '{"kind":"test","summary":{"a":1,"b":2}}');
  assert.equal(rec.receiptSha256.length, 64);

  // MatVec
  const W = [3, -2, 5, 1, 4, -7];
  const x = [2, -1, 3];
  const y = [3 * 2 + (-2) * (-1) + 5 * 3, 1 * 2 + 4 * (-1) + (-7) * 3];
  assert.equal(freivaldsVerifyMatVec(W, x, y, 2, 3, { trials: 2, seed: 11 }).valid, true);
  assert.equal(freivaldsVerifyMatVec(W, x, [y[0], y[1] + 1], 2, 3, { trials: 2, seed: 11 }).valid, false);

  // MatMul
  const A = [1, 2, 3, 4];
  const B = [5, 6, 7, 8];
  const C = [19, 22, 43, 50];
  assert.equal(freivaldsVerifyMatMul(A, B, C, 2, { trials: 2, seed: 17 }).valid, true);
  assert.equal(freivaldsVerifyMatMul(A, B, [19, 22, 43, 51], 2, { trials: 2, seed: 17 }).valid, false);

  // Conv1D CRT blind-spot Delta = 30030 = 2*3*5*7*11*13
  const cx = [1, 2, 3, 4, 5, 6, 7];
  const cw = [2, -1, 3];
  const cy = [9, 13, 17, 21, 25];
  assert.equal(freivaldsVerifyConv1D(cx, cw, cy, { trials: 2, seed: 23 }).valid, true);
  let caught = 0;
  for (let i = 0; i < 50; i++) {
    const forged = cy.slice();
    forged[i % cy.length] += 30030;
    if (!freivaldsVerifyConv1D(cx, cw, forged, { trials: 1, seed: 100 + i }).valid) caught++;
  }
  assert.equal(caught, 50);

  // Linear system
  const S = [4, 1, 1, 3];
  const rhs = [1, 2];
  const sol = solveLinearRaw(S, rhs, 2);
  const lin = freivaldsVerifyLinearSystem(S, sol, rhs, 2, { trials: 2, seed: 5 });
  assert.equal(lin.valid, true);
  assert.ok(lin.maxAbsResidual < 1e-14);
});

test('mahlerCirculantLogDet recovers ln(2) for ghost operator (2-U) and flags singular', () => {
  for (const n of [1024, 16384]) {
    const coeffs = new Float64Array(n);
    coeffs[0] = 2.0;
    coeffs[1] = -1.0;
    const res = mahlerCirculantLogDet(coeffs);
    assert.equal(res.singular, false);
    assert.ok(Math.abs(res.logDetPerDim - Math.LN2) < 1e-14, `n=${n}, err=${Math.abs(res.logDetPerDim - Math.LN2)}`);
    assert.ok(Math.abs(res.conditionNumber - 3.0) < 1e-12);
  }
  // Singular circulant (1 - U)
  const sing = new Float64Array(64);
  sing[0] = 1.0;
  sing[1] = -1.0;
  const sRes = mahlerCirculantLogDet(sing);
  assert.equal(sRes.singular, true);
  assert.equal(sRes.logDetPerDim, -Infinity);
});

test('valuationRbfPrefilterF32 & valuationGaussianPrefilterF32 have strictly 0 false negatives', () => {
  const rng = makeRng(2026);
  const n = 10000;
  const data = new Float32Array(n + 6);
  for (let i = 0; i < n; i++) data[i] = (rng() * 2 - 1) * 6.0;
  data[n] = 0;
  data[n + 1] = -0;
  data[n + 2] = NaN;
  data[n + 3] = Infinity;
  data[n + 4] = -Infinity;
  data[n + 5] = 1e-38;

  for (const tau of [0.001, 0.05, 0.25, 0.8, 1.0, 1.5, 0.0]) {
    for (const mode of ['ieee-order', 'dyadic']) {
      const r = valuationRbfPrefilterF32(data, tau, { mode });
      for (let i = 0; i < data.length; i++) {
        const x = data[i];
        if (Number.isNaN(x)) {
          assert.equal(r.keepMask[i], 1);
          continue;
        }
        const ev = Math.exp(-(x * x));
        if (ev >= tau) {
          assert.equal(r.keepMask[i], 1, `FN at i=${i}, x=${x}, tau=${tau}, mode=${mode}`);
        }
      }
      if (tau === 0.05 && mode === 'ieee-order') assert.ok(r.prunedPct > 60);
    }
  }

  // Generalized Gaussian kernel
  const g = valuationGaussianPrefilterF32(data, 2.0, 0.05, { mode: 'ieee-order' });
  for (let i = 0; i < data.length; i++) {
    const x = data[i];
    if (Number.isNaN(x)) { assert.equal(g.keepMask[i], 1); continue; }
    if (Math.exp(-(x * x) / 8.0) >= 0.05) {
      assert.equal(g.keepMask[i], 1, `Gaussian FN at i=${i}, x=${x}`);
    }
  }
});

test('BITBUCKET Dual-Bound index auto-tunes clustered vs uniform & matches brute force', () => {
  const rng = makeRng(77);
  // Clustered 64-bit codes (16 clusters * 32 items)
  const clustered = [];
  for (let c = 0; c < 16; c++) {
    const basePose = [1, 0, 0, 0, (c % 4) * 4 - 6, Math.floor(c / 4) * 4 - 6, 0];
    for (let j = 0; j < 32; j++) {
      clustered.push(encodePoseBitSignature64([
        1, (rng() - 0.5) * 0.02, (rng() - 0.5) * 0.02, (rng() - 0.5) * 0.02,
        basePose[4] + (rng() - 0.5) * 0.05, basePose[5] + (rng() - 0.5) * 0.05, (rng() - 0.5) * 0.05,
      ]));
    }
  }
  const idxC = createBitbucketIndex(clustered, { chunkSize: 32, superPageChunks: 4 });
  const w = Array.from({ length: 64 }, () => rng() * 2 - 1);
  const resBB = bitbucketQueryAuto(idxC, w, { forceMode: 'bb' });
  const resScan = bitbucketQueryAuto(idxC, w, { forceMode: 'scan' });
  assert.equal(resBB.bestIdx, resScan.bestIdx);
  assert.ok(Math.abs(resBB.maxScore - resScan.maxScore) < 1e-12);
  assert.ok(Math.abs(resBB.logZ - resScan.logZ) < 1e-10);
  assert.equal(bitbucketEntropyCertificate(idxC).recommendBB, true);

  // Uniform 64-bit codes should trigger flat scan fallback
  const uniform = [];
  for (let i = 0; i < 1024; i++) {
    uniform.push({ hi: Math.floor(rng() * 0xffffffff) >>> 0, lo: Math.floor(rng() * 0xffffffff) >>> 0 });
  }
  const idxU = createBitbucketIndex(uniform, { chunkSize: 64, superPageChunks: 4 });
  const certU = bitbucketEntropyCertificate(idxU);
  assert.equal(certU.recommendBB, false);
  const resU = bitbucketQueryAuto(idxU, w, { forceMode: 'auto' });
  assert.equal(resU.usedBB, false);
});

test('upgraded se3-mitm: greedy clustering on shuffled libraries, rotOpDiff, q~-q, & auto-tuner', () => {
  // Check exact SO(3) operator-norm diff at pi & identity
  assert.equal(rotOpDiff([1, 0, 0, 0], [1, 0, 0, 0]), 0);
  assert.equal(rotOpDiff([0, 1, 0, 0], [0, -1, 0, 0]), 0);
  assert.ok(Math.abs(rotOpDiff([1, 0, 0, 0], [0, 1, 0, 0]) - 2.0) < 1e-14);

  const rawA = makeClusteredPoseLibrary(192, 16, 0.02, 404);
  const rawB = makeClusteredPoseLibrary(192, 16, 0.02, 505);
  const rng = makeRng(909);
  const shuffle = (arr) => {
    const o = arr.slice();
    for (let i = o.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = o[i]; o[i] = o[j]; o[j] = tmp;
    }
    return o;
  };
  const A = shuffle(rawA);
  const B = shuffle(rawB);
  const target = compose(A[42], B[137]);
  const negTarget = [-target[0], -target[1], -target[2], -target[3], target[4], target[5], target[6]];

  // Greedy clustering recovers >85% pruning even after shuffling!
  const cl = greedyClusterPoses(A, 16);
  assert.equal(cl.poses.length, A.length);
  const idx = createMitmIndex(A, B, { blockSize: 16, cluster: true });
  const r1 = idx.query(target, { mode: 'auto' });
  const r2 = idx.query(negTarget, { mode: 'auto' });
  const bf = bruteForceMitmSE3(A, B, target);

  assert.equal(r1.bestA, bf.bestA);
  assert.equal(r1.bestB, bf.bestB);
  assert.ok(Math.abs(r1.bestDist - bf.bestDist) < 1e-12);
  assert.equal(r2.bestA, r1.bestA);
  assert.equal(r2.bestB, r1.bestB);
  assert.equal(r1.usedFlatFallback, false);
  assert.ok(r1.prunedPct > 85, `Expected >85% pruned, got ${r1.prunedPct.toFixed(1)}%`);

  // Uniform pose cloud triggers entropy auto-tuner fallback cleanly with 0 misses
  const uA = Array.from({ length: 64 }, () => Array.from(exp(Float64Array.of((rng() - 0.5) * 10, (rng() - 0.5) * 10, (rng() - 0.5) * 10, (rng() - 0.5) * 3, (rng() - 0.5) * 3, (rng() - 0.5) * 3))));
  const uB = Array.from({ length: 64 }, () => Array.from(exp(Float64Array.of((rng() - 0.5) * 10, (rng() - 0.5) * 10, (rng() - 0.5) * 10, (rng() - 0.5) * 3, (rng() - 0.5) * 3, (rng() - 0.5) * 3))));
  const uTgt = compose(uA[12], uB[44]);
  const uIdx = createMitmIndex(uA, uB, { blockSize: 16, cluster: true });
  const uRes = uIdx.query(uTgt, { mode: 'auto' });
  const uBf = bruteForceMitmSE3(uA, uB, uTgt);
  assert.equal(uRes.bestA, uBf.bestA);
  assert.equal(uRes.bestB, uBf.bestB);
});

test('upgraded linalg (Cholesky, SVD spectral norm), registration (1e7 offset), pose-graph receipt & S2 auto', () => {
  // Cholesky on SPD matrix
  const spd = Float64Array.of(6, 2, 1, 2, 5, 2, 1, 2, 4);
  const b = Float64Array.of(1, 2, 3);
  const xc = solveCholesky(spd, b, 3);
  const xl = solveLinearRaw(spd, b, 3);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(xc[i] - xl[i]) < 1e-13);
  assert.throws(() => solveCholesky(Float64Array.of(1, 2, 2, 1), Float64Array.of(1, 1), 2), RangeError);

  // svdMaxSpectralNorm
  const M2 = Float64Array.of(3, 0, 0, 4);
  assert.ok(Math.abs(svdMaxSpectralNorm(M2, 2, 2) - 4) < 1e-12);
  const M3 = Float64Array.of(2, 1, 0, 1, 5, 1, 0, 1, 3);
  assert.ok(svdMaxSpectralNorm(M3, 3, 3) > 5.0);

  // Registration under large 1e7 world coordinate offset
  const off = 1e7;
  const src = [
    [off + 0, off + 0, off + 0],
    [off + 2, off + 0, off + 0],
    [off + 0, off + 3, off + 0],
    [off + 0, off + 0, off + 4],
    [off + 1, off + 2, off + 3],
  ];
  const relT = exp(Float64Array.of(0.5, -0.3, 0.8, 0.2, -0.3, 0.15));
  const dst = src.map((p) => {
    const lx = p[0] - off, ly = p[1] - off, lz = p[2] - off;
    const q = relT;
    const tx = 2 * (q[2] * lz - q[3] * ly), ty = 2 * (q[3] * lx - q[1] * lz), tz = 2 * (q[1] * ly - q[2] * lx);
    return [
      off + lx + q[0] * tx + (q[2] * tz - q[3] * ty) + q[4],
      off + ly + q[0] * ty + (q[3] * tx - q[1] * tz) + q[5],
      off + lz + q[0] * tz + (q[1] * ty - q[2] * tx) + q[6],
    ];
  });
  const reg = registerPointsSE3(src, dst);
  assert.ok(reg.rmsError < 1e-6, `Expected rmsError < 1e-6 at 1e7 offset, got ${reg.rmsError}`);

  // Pose-graph SLAM with Cholesky + Freivalds receipt
  const truth = [
    exp(Float64Array.of(0, 0, 0, 0, 0, 0)),
    exp(Float64Array.of(1, 0, 0, 0, 0, 0.2)),
    exp(Float64Array.of(1, 1, 0, 0, 0, 0.4)),
    exp(Float64Array.of(0, 1, 0, 0, 0, 0.6)),
  ];
  const noisy = truth.map((p, i) => (i === 0 ? p : compose(p, exp(Float64Array.of(0.04 * i, -0.03 * i, 0.02, 0.01, -0.02, 0.03)))));
  const edges = [
    { from: 0, to: 1, measurement: relative(truth[0], truth[1]) },
    { from: 1, to: 2, measurement: relative(truth[1], truth[2]) },
    { from: 2, to: 3, measurement: relative(truth[2], truth[3]) },
    { from: 3, to: 0, measurement: relative(truth[3], truth[0]) },
  ];
  const pg = optimizePoseGraph(noisy, edges, { verifyReceipt: true });
  assert.equal(pg.converged, true);
  assert.ok(pg.finalMaxError < 1e-10);
  assert.ok(pg.receipt && pg.receipt.receiptSha256.length === 64);
  assert.equal(pg.receipt.summary.usedCholesky, true);
  assert.equal(pg.receipt.summary.linearSystemValid, true);

  // S2 Entropy Auto-Tuner
  const rng = makeRng(31);
  const uniformPoses = new Float64Array(256 * 7);
  for (let i = 0; i < 256; i++) {
    uniformPoses.set(exp(Float64Array.of((rng() - 0.5) * 20, (rng() - 0.5) * 20, (rng() - 0.5) * 20, (rng() - 0.5) * 3, (rng() - 0.5) * 3, (rng() - 0.5) * 3)), i * 7);
  }
  const uPages = buildPoseSuperPages(uniformPoses, 32);
  const uCert = s2EntropyCertificate(uPages);
  assert.equal(uCert.recommendBB, false);
  const uAuto = certifiedNearestPoseAuto(uniformPoses, uPages, uniformPoses.subarray(0, 7), 1.0);
  assert.equal(uAuto.usedFlatFallback, true);
  assert.equal(uAuto.index, 0);
});

test('docs/engine mirror parity (16/16 incl. algebraic-jewels) & docs local link integrity', () => {
  for (const name of ['exact-numerics.mjs', 'valuation-filter.mjs', 'se3-mitm.mjs']) {
    const src = fs.readFileSync(path.join(ROOT, 'engine', name));
    const dst = fs.readFileSync(path.join(ROOT, 'docs', 'engine', name));
    assert.ok(src.equals(dst), `Mirror mismatch for ${name}`);
    const txt = src.toString('utf8');
    assert.ok(!/from\s+['"]\.\.\/release\//.test(txt), `${name} must not statically import ../release/`);
    assert.ok(!/^\s*import\s+[^'"]*['"]node:/m.test(txt), `${name} must not statically import node: built-ins`);
  }
  assert.ok(fs.existsSync(path.join(ROOT, 'docs', 'se3-mitm-demo.html')));
  assert.ok(fs.existsSync(path.join(ROOT, 'docs', 'assets', 'demo-se3-mitm.png')));
  const idxHtml = fs.readFileSync(path.join(ROOT, 'docs', 'index.html'), 'utf8');
  assert.ok(idxHtml.includes('se3-mitm-demo.html'));
  assert.ok(idxHtml.includes('assets/demo-se3-mitm.png'));
  assert.ok(idxHtml.includes('https://bahira.github.io/xeno-algebraic-jewels/'));
  const demoHtml = fs.readFileSync(path.join(ROOT, 'docs', 'se3-mitm-demo.html'), 'utf8');
  assert.ok(demoHtml.includes('./engine/se3-mitm.mjs'));
  assert.ok(demoHtml.includes('./engine/exact-numerics.mjs'));
  assert.ok(demoHtml.includes('./engine/valuation-filter.mjs'));
});
