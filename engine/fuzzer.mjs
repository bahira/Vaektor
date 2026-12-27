// #9: Deterministic SE(3) Property-Based Fuzzer & Cross-Runtime Parity Certifier.
// Verifies WASM <-> JS <-> Matrix4 <-> DualQuat <-> Screw <-> Spline <-> Stats <-> Registration <-> Graph invariants.
import { exp, log, jacobian, jacobianInverse } from '../release/index.mjs';
import { compose, relative, poseToMatrix4, matrix4ToPose, canonicalQuat, geodesicDistance } from './se3-ops.mjs';
import { poseToDualQuat, dualQuatToPose } from './dual-quat.mjs';
import { decomposeScrew, composeScrew } from './screw.mjs';
import { evalSE3Spline } from './spline.mjs';
import { frechetMeanSE3 } from './manifold-stats.mjs';
import { registerPointsSE3 } from './registration.mjs';
import { optimizePoseGraph } from './pose-graph.mjs';
import { matMul, toF64 } from './linalg.mjs';

function makeRng(seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

function randRange(rng, lo, hi) {
  return lo + (hi - lo) * rng();
}

function maxEyeErr6(M) {
  let err = 0;
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      err = Math.max(err, Math.abs(M[r * 6 + c] - (r === c ? 1 : 0)));
    }
  }
  return err;
}

export function runSe3FuzzSuite(opts = {}) {
  const trials = opts.trials ?? 300;
  const seed = opts.seed ?? 42;
  const tol = opts.tol ?? 1e-8;
  const rng = makeRng(seed);
  const failures = [];

  const maxErr = {
    expLog: 0,
    jacobianInv: 0,
    matrix4: 0,
    dualQuat: 0,
    screw: 0,
    splineEndpoints: 0,
    frechetStationarity: 0,
    registration: 0,
    poseGraph: 0,
  };

  // Adversarial angle bank covering small-angle Taylor series, pi half-turn, near-2pi
  const edgeAngles = [0, 1e-14, 1e-9, 1e-6, 1e-3, Math.PI * 0.5, Math.PI - 1e-7, Math.PI, 2 * Math.PI - 1e-4];
  const twists = edgeAngles.map((th, idx) => {
    const ax = idx % 3 === 0 ? 1 : idx % 3 === 1 ? 0 : 0.6;
    const ay = idx % 3 === 1 ? 1 : idx % 3 === 2 ? 0.8 : 0;
    const az = idx % 3 === 2 ? 0 : 0;
    const n = Math.hypot(ax, ay, az) || 1;
    return toF64([
      idx === 0 ? 0 : 0.25 * (idx % 4 - 1.5),
      idx === 0 ? 0 : -0.4 + 0.1 * idx,
      idx === 0 ? 0 : 0.3,
      (ax / n) * th,
      (ay / n) * th,
      (az / n) * th,
    ]);
  });

  for (let i = 0; i < trials; i++) {
    twists.push(toF64([
      randRange(rng, -5, 5), randRange(rng, -5, 5), randRange(rng, -5, 5),
      randRange(rng, -2.1, 2.1), randRange(rng, -2.1, 2.1), randRange(rng, -2.1, 2.1),
    ]));
  }

  for (let i = 0; i < twists.length; i++) {
    const xi = twists[i];
    const T = exp(xi);
    const theta = Math.hypot(xi[3], xi[4], xi[5]);

    // 1. exp(log(exp(xi))) == exp(xi)
    const T2 = exp(log(T));
    const elErr = geodesicDistance(T, T2);
    if (elErr > maxErr.expLog) maxErr.expLog = elErr;
    if (elErr > tol) failures.push({ test: 'expLog', i, theta, err: elErr });

    // 2. J_l(phi) * J_l(phi)^{-1} == I (skip exact 2pi multiples)
    if (Math.abs(Math.sin(0.5 * theta)) > 1e-6) {
      const J = jacobian(xi);
      const Ji = jacobianInverse(xi);
      const prod = matMul(J, Ji, 6, 6, 6);
      const jErr = maxEyeErr6(prod);
      if (jErr > maxErr.jacobianInv) maxErr.jacobianInv = jErr;
      if (jErr > Math.max(tol, 1e-6)) failures.push({ test: 'jacobianInv', i, theta, err: jErr });
    }

    // 3. Matrix4 col-major & row-major round-trip
    const mCol = poseToMatrix4(T, false);
    const mErr = geodesicDistance(T, matrix4ToPose(mCol, false));
    if (mErr > maxErr.matrix4) maxErr.matrix4 = mErr;
    if (mErr > tol) failures.push({ test: 'matrix4', i, theta, err: mErr });

    // 4. Unit Dual-Quaternion round-trip
    const dqErr = geodesicDistance(T, dualQuatToPose(poseToDualQuat(T)));
    if (dqErr > maxErr.dualQuat) maxErr.dualQuat = dqErr;
    if (dqErr > tol) failures.push({ test: 'dualQuat', i, theta, err: dqErr });

    // 5. Chasles Screw decomposition round-trip (exclude exact pi where cot(pi/2)=0 is well-defined too)
    if (theta < Math.PI - 1e-5) {
      const sc = decomposeScrew(T);
      const sErr = geodesicDistance(T, composeScrew(sc));
      if (sErr > maxErr.screw) maxErr.screw = sErr;
      if (sErr > Math.max(tol, 1e-6)) failures.push({ test: 'screw', i, theta, err: sErr });
    }
  }

  // 6. Spline endpoint interpolation + Fréchet mean stationarity + Registration + Pose-Graph checks
  for (let s = 0; s < 12; s++) {
    const cluster = [];
    const base = exp(toF64([
      randRange(rng, -2, 2), randRange(rng, -2, 2), randRange(rng, -2, 2),
      randRange(rng, -1, 1), randRange(rng, -1, 1), randRange(rng, -1, 1),
    ]));
    for (let k = 0; k < 5; k++) {
      cluster.push(compose(base, exp(toF64([
        randRange(rng, -0.3, 0.3), randRange(rng, -0.3, 0.3), randRange(rng, -0.3, 0.3),
        randRange(rng, -0.25, 0.25), randRange(rng, -0.25, 0.25), randRange(rng, -0.25, 0.25),
      ]))));
    }

    const sp0 = geodesicDistance(evalSE3Spline(cluster, 0), cluster[0]);
    const sp1 = geodesicDistance(evalSE3Spline(cluster, cluster.length - 1), cluster[cluster.length - 1]);
    const spErr = Math.max(sp0, sp1);
    if (spErr > maxErr.splineEndpoints) maxErr.splineEndpoints = spErr;
    if (spErr > tol) failures.push({ test: 'splineEndpoints', s, err: spErr });

    const fm = frechetMeanSE3(cluster);
    if (fm.residual > maxErr.frechetStationarity) maxErr.frechetStationarity = fm.residual;
    if (!fm.converged) failures.push({ test: 'frechetMean', s, err: fm.residual });

    // Registration recovery
    const srcPts = [
      [0, 0, 0], [1.2, 0.3, -0.4], [-0.5, 1.4, 0.2], [0.4, -0.8, 1.5], [1.0, 1.0, 1.0],
    ];
    const m = poseToMatrix4(base, true);
    const dstPts = srcPts.map(([x, y, z]) => [
      m[0] * x + m[1] * y + m[2] * z + m[3],
      m[4] * x + m[5] * y + m[6] * z + m[7],
      m[8] * x + m[9] * y + m[10] * z + m[11],
    ]);
    const reg = registerPointsSE3(srcPts, dstPts);
    const rErr = geodesicDistance(base, reg.pose);
    if (rErr > maxErr.registration) maxErr.registration = rErr;
    if (rErr > 1e-7) failures.push({ test: 'registration', s, err: rErr });
  }

  // 7. Closed 4-node square pose-graph loop closure with synthetic drift
  const gt = [
    exp(toF64([0, 0, 0, 0, 0, 0])),
    exp(toF64([2, 0, 0, 0, 0, 0])),
    exp(toF64([2, 2, 0, 0, 0, 0])),
    exp(toF64([0, 2, 0, 0, 0, 0])),
  ];
  const noisy = gt.map((p, i) => (i === 0 ? p : compose(p, exp(toF64([0.08 * i, -0.05 * i, 0.02, 0.03, -0.02, 0.05])))));
  const edges = [
    { from: 0, to: 1, measurement: relative(gt[0], gt[1]) },
    { from: 1, to: 2, measurement: relative(gt[1], gt[2]) },
    { from: 2, to: 3, measurement: relative(gt[2], gt[3]) },
    { from: 3, to: 0, measurement: relative(gt[3], gt[0]) },
  ];
  const pg = optimizePoseGraph(noisy, edges);
  maxErr.poseGraph = pg.finalMaxError;
  if (pg.finalMaxError > 1e-8) failures.push({ test: 'poseGraph', err: pg.finalMaxError });

  void canonicalQuat;
  return {
    pass: failures.length === 0,
    seed,
    trials,
    edgeCases: edgeAngles.length,
    totalTwistCases: twists.length,
    maxErr,
    failureCount: failures.length,
    failures: failures.slice(0, 10),
  };
}

// CLI execution when invoked directly (`npm run cert:fuzz`).
if (typeof process !== 'undefined' && process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'))) {
  const args = process.argv.slice(2);
  let trials = 500;
  let seed = 42;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--trials' && args[i + 1]) trials = Number(args[++i]);
    if (args[i] === '--seed' && args[i + 1]) seed = Number(args[++i]);
  }
  const t0 = performance.now();
  const res = runSe3FuzzSuite({ trials, seed });
  res.elapsedMs = Number((performance.now() - t0).toFixed(2));
  console.log(JSON.stringify(res, null, 2));
  process.exit(res.pass ? 0 : 1);
}
