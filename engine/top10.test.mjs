import test from 'node:test';
import assert from 'node:assert/strict';
import {
  exp,
  log,
  compose,
  relative,
  geodesicDistance,
  poseToMatrix4,
  evalSE3Spline,
  sampleSE3Spline,
  splineVelocityTwist,
  frechetMeanSE3,
  poseCovarianceSE3,
  mahalanobisSE3,
  registerPointsSE3,
  forwardChainFK,
  solveChainIK,
  createSE3EKF,
  optimizePoseGraph,
  decomposeScrew,
  composeScrew,
  sweptBoundingRadius,
  poseToDualQuat,
  dualQuatToPose,
  blendDualQuats,
  skinPointDQS,
  runSe3FuzzSuite,
  encodeSeekableVKP1,
  seekVKP1Pose,
  diffTrajectories,
} from './index.mjs';

const f64 = (...vals) => Float64Array.from(vals);

test('#1 SE(3) cubic cumulative B-spline interpolates endpoints and produces smooth velocity twist', () => {
  const poses = [
    exp(f64(0, 0, 0, 0, 0, 0)),
    exp(f64(1.0, 0.2, 0.1, 0.0, 0.3, 0.2)),
    exp(f64(2.0, 0.6, -0.2, 0.2, -0.2, 0.8)),
    exp(f64(3.0, 0.0, 0.4, -0.1, 0.5, 1.1)),
  ];
  assert.ok(geodesicDistance(evalSE3Spline(poses, 0), poses[0]) < 1e-12);
  assert.ok(geodesicDistance(evalSE3Spline(poses, poses.length - 1), poses[poses.length - 1]) < 1e-12);
  const samples = sampleSE3Spline(poses, 10);
  assert.equal(samples.length, (poses.length - 1) * 10 + 1);
  // Continuity check around knot u=1.0
  const left = evalSE3Spline(poses, 1.0 - 1e-5);
  const right = evalSE3Spline(poses, 1.0 + 1e-5);
  assert.ok(geodesicDistance(left, right) < 1e-3);
  const vel = splineVelocityTwist(poses, 1.5);
  assert.equal(vel.length, 6);
  assert.ok(Math.hypot(...vel) > 0.1);
});

test('#2 SE(3) Fréchet mean converges to machine precision with covariance and Mahalanobis', () => {
  const base = exp(f64(1.2, -0.5, 0.8, 0.2, -0.3, 0.4));
  const deltas = [
    f64(0.1, 0, 0, 0.05, 0, 0),
    f64(-0.1, 0, 0, -0.05, 0, 0),
    f64(0, 0.08, 0, 0, 0.04, 0),
    f64(0, -0.08, 0, 0, -0.04, 0),
  ];
  const poses = deltas.map((d) => compose(base, exp(d)));
  const fm = frechetMeanSE3(poses);
  assert.equal(fm.converged, true);
  assert.ok(fm.residual < 1e-12);
  assert.ok(geodesicDistance(fm.mean, base) < 1e-10);
  const { covariance } = poseCovarianceSE3(poses, fm.mean);
  assert.equal(covariance.length, 36);
  const dCenter = mahalanobisSE3(fm.mean, fm.mean, covariance);
  const dOuter = mahalanobisSE3(poses[0], fm.mean, covariance);
  assert.ok(dCenter < 1e-10);
  assert.ok(dOuter > 0.5);
});

test('#3 SE(3) rigid point-cloud registration recovers exact pose and handles outliers via Huber IRLS', () => {
  const gt = exp(f64(1.5, -2.0, 0.7, 0.4, -0.6, 0.9));
  const m = poseToMatrix4(gt, true);
  const src = [
    [0, 0, 0], [1.2, 0.3, -0.2], [-0.4, 1.5, 0.5], [0.8, -0.7, 1.4],
    [1.1, 1.2, 0.9], [-1.0, -0.5, 0.6], [0.2, 0.9, -1.2],
  ];
  const dst = src.map(([x, y, z]) => [
    m[0] * x + m[1] * y + m[2] * z + m[3],
    m[4] * x + m[5] * y + m[6] * z + m[7],
    m[8] * x + m[9] * y + m[10] * z + m[11],
  ]);
  const res = registerPointsSE3(src, dst);
  assert.ok(res.rmsError < 1e-12);
  assert.ok(geodesicDistance(res.pose, gt) < 1e-12);

  // Inject one huge outlier and verify Huber IRLS stays accurate
  const dstOut = dst.map((p, i) => (i === 0 ? [p[0] + 10, p[1] - 8, p[2] + 5] : p));
  const rob = registerPointsSE3(src, dstOut, { huberDelta: 0.05, maxIters: 40 });
  assert.ok(geodesicDistance(rob.pose, gt) < 0.05);
  assert.ok(rob.inliers >= 6);
});

test('#4 N-link damped least-squares IK converges for 6-DOF chain and enforces joint limits', () => {
  const joints = Array.from({ length: 6 }, (_, i) => ({
    offset: [0.4, 0, 0],
    axis: i % 2 === 0 ? [0, 0, 1] : [0, 1, 0],
    angle: 0.1 * (i % 3 - 1),
    minAngle: -1.8,
    maxAngle: 1.8,
  }));
  const target = [1.4, 0.6, 0.35];
  const ik = solveChainIK(joints, target, { positionOnly: true, maxIters: 100, damping: 0.08 });
  assert.equal(ik.converged, true);
  assert.ok(ik.posError < 1e-4);
  for (const j of ik.joints) {
    assert.ok(j.angle >= -1.8 - 1e-12 && j.angle <= 1.8 + 1e-12);
  }
  const fk = forwardChainFK(ik.joints);
  assert.ok(geodesicDistance(fk.endPose, ik.endPose) < 1e-12);
});

test('#5 Full 6-DOF SE(3) EKF tracks motion and rejects corrupted outlier measurements', () => {
  const ekf = createSE3EKF({ initialVar: 1e-2, gateChi2: 16.8119 });
  const vel = f64(1.0, 0, 0, 0, 0, 0.2);
  const dt = 0.05;
  let gt = exp(f64(0, 0, 0, 0, 0, 0));
  for (let i = 0; i < 20; i++) {
    gt = compose(gt, exp(f64(vel[0] * dt, vel[1] * dt, vel[2] * dt, vel[3] * dt, vel[4] * dt, vel[5] * dt)));
    ekf.predict(vel, dt, 1e-4);
    const upd = ekf.update(gt, 1e-3);
    assert.equal(upd.accepted, true);
  }
  assert.ok(geodesicDistance(ekf.state().pose, gt) < 1e-3);
  const spike = compose(gt, exp(f64(5, -4, 3, 1.2, -0.8, 0.9)));
  const rej = ekf.update(spike, 1e-3, true);
  assert.equal(rej.accepted, false);
  assert.equal(ekf.state().rejected, 1);
});

test('#6 Pose-graph loop closure reduces 8-node drift to < 1e-10', () => {
  const n = 8;
  const gt = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    gt.push(exp(f64(Math.cos(a) * 3, Math.sin(a) * 3, 0, 0, 0, a * 0.2)));
  }
  const noisy = gt.map((p, i) => (i === 0 ? p : compose(p, exp(f64(0.05 * i, -0.03 * i, 0.01 * i, 0.02, -0.01, 0.03)))));
  const edges = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    edges.push({ from: i, to: j, measurement: relative(gt[i], gt[j]) });
  }
  const pg = optimizePoseGraph(noisy, edges);
  assert.equal(pg.converged, true);
  assert.ok(pg.finalMaxError < 1e-10);
  assert.ok(pg.finalCost < pg.initialCost * 1e-18);
});

test('#7 Chasles screw decomposition round-trips general poses, pure translations, and swept bound', () => {
  const general = exp(f64(0.8, -0.3, 1.1, 0.3, -0.5, 0.7));
  const sc = decomposeScrew(general);
  assert.equal(sc.isIdentity, false);
  assert.equal(sc.isPureTranslation, false);
  assert.ok(geodesicDistance(general, composeScrew(sc)) < 1e-9);
  assert.ok(sweptBoundingRadius(general, 0.5) >= 0.5);

  const trans = exp(f64(0, 3, 4, 0, 0, 0));
  const st = decomposeScrew(trans);
  assert.equal(st.isPureTranslation, true);
  assert.ok(Math.abs(st.translationAlongAxis - 5) < 1e-12);
  assert.ok(geodesicDistance(trans, composeScrew(st)) < 1e-12);
});

test('#8 Dual-quaternion skinning round-trips SE(3) and avoids candy-wrapper collapse', () => {
  const p = exp(f64(1.2, -0.8, 2.3, 0.5, -0.7, 0.4));
  const dq = poseToDualQuat(p);
  assert.ok(geodesicDistance(p, dualQuatToPose(dq)) < 1e-12);

  // Opposite 160-degree twist blend preserves radial distance (no LBS shrinkage!)
  const a = exp(f64(0, 0, 0, 0, 0, 0));
  const b = exp(f64(0, 0, 0, Math.PI * 0.9, 0, 0));
  const blended = dualQuatToPose(blendDualQuats([poseToDualQuat(a), poseToDualQuat(b)], [0.5, 0.5]));
  assert.ok(Math.abs(Math.hypot(blended[0], blended[1], blended[2], blended[3]) - 1) < 1e-12);
  const skinned = skinPointDQS([0, 1, 0], [a, b], [0.5, 0.5]);
  assert.ok(Math.abs(Math.hypot(skinned[0], skinned[1], skinned[2]) - 1.0) < 1e-12);
});

test('#9 Deterministic SE(3) fuzzer passes seeded and adversarial bank', () => {
  const res = runSe3FuzzSuite({ trials: 200, seed: 7 });
  assert.equal(res.pass, true);
  assert.equal(res.failureCount, 0);
});

test('#10 Seekable VKP1 keyframe index seeks O(1) chunks and diffTrajectories reports ATE/RPE', () => {
  const traj = [];
  for (let i = 0; i < 150; i++) {
    const s = i * 0.02;
    traj.push(exp(f64(s * 1.5, Math.sin(s) * 0.4, 0, 0, 0.05 * s, 0.3 * s)));
  }
  const bundle = encodeSeekableVKP1(traj, { keyframeStride: 32 });
  assert.equal(bundle.format, 'VKP1-IDX');
  assert.equal(bundle.chunkCount, 5);
  assert.ok(bundle.ratio > 2.0);
  const s77 = seekVKP1Pose(bundle, 77);
  assert.equal(s77.chunkIndex, 2);
  assert.ok(s77.decodedChunkFrames <= 32);
  assert.ok(geodesicDistance(s77.pose, traj[77]) < 5e-3);

  const drifted = traj.map((p, i) => compose(p, exp(f64(0.01 * i, 0, 0, 0, 0, 0.001 * i))));
  const diff = diffTrajectories(traj, drifted, { rpeDelta: 5 });
  assert.equal(diff.frames, 150);
  assert.equal(diff.peakTransFrame, 149);
  assert.ok(diff.ateTransMax > 1.4);
  assert.ok(diff.rpeTransRms > 0.04);
  assert.ok(log(relative(traj[0], drifted[0])).length === 6);
});
