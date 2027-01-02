import test from 'node:test';
import assert from 'node:assert/strict';
import * as ref from '../release/index.mjs';
import {
  loadVaektorWasm,
  IDENTITY_POSE,
  normalizeQuat,
  canonicalQuat,
  quatToTwist,
  rotateVector,
  transformPoint,
  invert,
  compose,
  relative,
  interpolate,
  geodesicDistance,
  poseToMatrix4,
  matrix4ToPose,
  eulerToQuat,
  quatToEuler,
  axisAngleToQuat,
  quatToAxisAngle,
  xyzwToPose,
  poseToXyzw,
  solveTwoBoneIK,
  forwardKinematics,
  encodePosesBase64,
  decodePosesBase64,
  poseErrors,
  screwTrajectory,
  createFilter,
  syntheticStream,
  buildPoseSuperPages,
  certifiedNearestPose,
  bruteForceNearestPose,
  getEngineInfo,
  runSelfCheck,
} from './index.mjs';

test('loadVaektorWasm zero-import & batch parity vs release/index.mjs', async () => {
  const vk = await loadVaektorWasm();
  assert.equal(vk.zeroImport, true);
  assert.equal(vk.wasmBytes, 11054);
  assert.equal(typeof vk.wasmSha256, 'string');
  assert.equal(vk.wasmSha256.length, 64);

  const count = 64;
  const batch = vk.createBatch(count);
  for (let i = 0; i < count; i++) {
    batch.twists[i * 6] = Math.sin(i * 0.37);
    batch.twists[i * 6 + 1] = Math.cos(i * 0.29);
    batch.twists[i * 6 + 2] = (i - 32) * 0.04;
    batch.twists[i * 6 + 3] = (i - 32) * 0.09;
    batch.twists[i * 6 + 4] = Math.sin(i * 0.81) * 0.5;
    batch.twists[i * 6 + 5] = Math.cos(i * 0.43) * 0.4;
  }
  assert.equal(batch.expBatch(count), 0);

  const jsPoses = new Float64Array(count * 7);
  ref.expBatch(batch.twists, 0, jsPoses, 0, count);
  for (let i = 0; i < count * 7; i++) {
    assert.ok(Math.abs(batch.poses[i] - jsPoses[i]) < 1e-14, `expBatch mismatch at ${i}`);
  }

  batch.logIn.set(batch.poses);
  assert.equal(batch.logBatch(count), 0);
  const jsTwists = new Float64Array(count * 6);
  ref.logBatch(jsPoses, 0, jsTwists, 0, count);
  for (let i = 0; i < count * 6; i++) {
    assert.ok(Math.abs(batch.logOut[i] - jsTwists[i]) < 1e-14, `logBatch mismatch at ${i}`);
  }

  assert.throws(() => vk.jacobianInverse([0, 0, 0, 2 * Math.PI, 0, 0]), RangeError);
  assert.throws(() => vk.exp([0, 0, 0]), RangeError);
  assert.throws(() => batch.expBatch(count + 1), RangeError);
});

test('se3-ops compose, invert, relative, transformPoint, interpolate, geodesicDistance', () => {
  const a = ref.exp(Float64Array.of(0.3, -0.5, 1.2, 0.4, -0.2, 0.3));
  const b = ref.exp(Float64Array.of(-1.1, 0.7, 0.2, -0.3, 0.8, -0.5));

  const aInvA = compose(invert(a), a);
  for (let i = 0; i < 7; i++) {
    assert.ok(Math.abs(aInvA[i] - IDENTITY_POSE[i]) < 1e-14);
  }

  const ab = compose(a, relative(a, b));
  for (let i = 0; i < 7; i++) {
    assert.ok(Math.abs(ab[i] - b[i]) < 1e-14);
  }

  const pt = [1.5, -2.0, 0.75];
  const worldPt = transformPoint(a, pt);
  const roundPt = transformPoint(invert(a), worldPt);
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(roundPt[i] - pt[i]) < 1e-14);
  }

  const p0 = interpolate(a, b, 0);
  const p1 = interpolate(a, b, 1);
  const pm = interpolate(a, b, 0.5);
  for (let i = 0; i < 7; i++) {
    assert.ok(Math.abs(p0[i] - a[i]) < 1e-14);
    assert.ok(Math.abs(p1[i] - b[i]) < 1e-14);
  }
  const dAB = geodesicDistance(a, b);
  const dAM = geodesicDistance(a, pm);
  const dMB = geodesicDistance(pm, b);
  assert.ok(dAB > 0);
  assert.ok(Math.abs(dAM - dMB) < 1e-12);
  assert.ok(dAM < dAB);

  const q = normalizeQuat([2, 0, 0, 0]);
  assert.equal(q[0], 1);
  const tw = quatToTwist([0, 1, 0, 0]);
  assert.ok(Math.abs(Math.hypot(tw[0], tw[1], tw[2]) - Math.PI) < 1e-14);
  const rv = rotateVector([Math.SQRT1_2, 0, 0, Math.SQRT1_2], [1, 0, 0]);
  assert.ok(Math.abs(rv[0]) < 1e-14 && Math.abs(rv[1] - 1) < 1e-14 && Math.abs(rv[2]) < 1e-14);
});

test('kinematics solveTwoBoneIK reachable & clamped + forwardKinematics chain & cycle', () => {
  const ik = solveTwoBoneIK([0, 1.4, 0], [0.1, 1.15, 0.35], 0.30, 0.27, [0.5, 0, -0.5]);
  assert.equal(ik.clamped, false);
  assert.ok(ik.error < 1e-12, `IK error ${ik.error}`);
  const len1 = Math.hypot(
    ik.elbowPoint[0] - 0,
    ik.elbowPoint[1] - 1.4,
    ik.elbowPoint[2] - 0
  );
  assert.ok(Math.abs(len1 - 0.30) < 1e-12);

  const clamped = solveTwoBoneIK([0, 0, 0], [10, 0, 0], 1.0, 1.0, [0, 0, 1]);
  assert.equal(clamped.clamped, true);
  assert.ok(Math.abs(clamped.distance - (2.0 - 1e-9)) < 1e-12);
  assert.ok(clamped.error < 1e-12);

  const bones = [
    { name: 'root', rest: [0, 1, 0] },
    { name: 'mid', parent: 'root', rest: [0, 0.5, 0] },
    { name: 'tip', parent: 1, rest: [0, 0.25, 0] },
  ];
  const fk = forwardKinematics(bones, [
    [0, 0, 0, 0, 0, Math.PI / 2],
    [0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0],
  ]);
  assert.equal(fk.length, 3);
  assert.ok(Math.abs(fk[2].worldPose[4] + 0.75) < 1e-13);
  assert.ok(Math.abs(fk[2].worldPose[5] - 1.0) < 1e-13);

  assert.throws(
    () => forwardKinematics(
      [
        { name: 'a', parent: 'b' },
        { name: 'b', parent: 'a' },
      ],
      [[0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]]
    ),
    /Cycle detected/
  );
});

test('pose-codec base64 round-trip', () => {
  const poses = screwTrajectory(64);
  const b64 = encodePosesBase64(poses, { delta: true });
  assert.equal(typeof b64, 'string');
  assert.ok(b64.length > 0);
  const back = decodePosesBase64(b64);
  assert.equal(back.length, poses.length);
  const errs = poseErrors(poses, back);
  assert.ok(errs.maxRotationDeg < 0.02);
  assert.ok(errs.maxTranslation < 0.002);
  assert.throws(() => decodePosesBase64(''), TypeError);
});

test('s3-filter heals spikes on syntheticStream', () => {
  const stream = syntheticStream({ steps: 200, spikeEvery: 25, spikeAngle: 1.5 });
  const filter = createFilter({ dt: stream.dt });
  const states = stream.measurements.map((m) => filter.step(m));
  assert.equal(states.length, 200);
  assert.equal(filter.steps, 200);
  assert.ok(filter.healed > 0, 'Expected outlier spikes to be healed');
});

test('s2-search certifiedNearestPose matches bruteForceNearestPose with 0 misses', () => {
  const count = 256;
  const poses = new Float64Array(count * 7);
  for (let i = 0; i < count; i++) {
    const cluster = Math.floor(i / 32);
    const p = ref.exp(Float64Array.of(
      cluster * 5.0 + Math.sin(i * 1.1) * 0.2,
      cluster * 2.0 + Math.cos(i * 0.7) * 0.2,
      Math.sin(i * 0.5) * 0.2,
      Math.sin(cluster) * 0.6 + Math.cos(i) * 0.05,
      Math.cos(cluster) * 0.4 + Math.sin(i) * 0.05,
      0.05 * (i % 7)
    ));
    poses.set(p, i * 7);
  }
  const pages = buildPoseSuperPages(poses, 32);
  const query = poses.slice(100 * 7, 100 * 7 + 7);
  query[4] += 0.01;
  const cert = certifiedNearestPose(poses, pages, query, 1.0, { adaptive: true });
  const brute = bruteForceNearestPose(poses, query, 1.0);
  assert.equal(cert.index, brute.index);
  assert.ok(Math.abs(cert.distance - brute.distance) < 1e-13);
  assert.ok(cert.pagesPruned > 0);
});

test('verify getEngineInfo and runSelfCheck pass', async () => {
  const info = await getEngineInfo();
  assert.equal(info.wasm.bytes, 11054);
  assert.equal(info.wasm.imports, 0);
  assert.equal(info.wasm.exports.includes('vaektor_se3_exp'), true);
  assert.equal(info.wasm.exports.includes('vaektor_se3_jacobian_inv'), true);

  const check = await runSelfCheck();
  assert.equal(check.pass, true, JSON.stringify(check.checks, null, 2));
  assert.equal(check.checks.length, 7);
});

test('se3-ops lossless pose & orientation converters', () => {
  // canonicalQuat enforces q == -q sign
  const c1 = canonicalQuat([-1, 0, 0, 0]);
  assert.equal(c1[0], 1);
  const cPi = canonicalQuat([0, -1, 0, 0]);
  assert.equal(cPi[0], 0);
  assert.equal(cPi[1], 1);

  // poseToMatrix4 / matrix4ToPose (column-major & row-major)
  const pose = ref.exp(Float64Array.of(1.2, -0.4, 2.5, 0.35, -0.72, 0.48));
  const mCol = poseToMatrix4(pose, false);
  const mRow = poseToMatrix4(pose, true);
  assert.equal(mCol[12], pose[4]);
  assert.equal(mRow[3], pose[4]);
  const rtCol = matrix4ToPose(mCol, false);
  const rtRow = matrix4ToPose(mRow, true);
  for (let i = 0; i < 7; i++) {
    assert.ok(Math.abs(rtCol[i] - pose[i]) < 1e-13, `col-major mismatch at ${i}`);
    assert.ok(Math.abs(rtRow[i] - pose[i]) < 1e-13, `row-major mismatch at ${i}`);
  }

  // theta = pi branch (Shepperd non-trace branch)
  const piPose = Float64Array.of(0, 0, 1, 0, -2, 3, 4);
  const rtPi = matrix4ToPose(poseToMatrix4(piPose));
  for (let i = 0; i < 7; i++) {
    assert.ok(Math.abs(rtPi[i] - piPose[i]) < 1e-14);
  }

  // Reject non-orthogonal and reflected (det=-1) matrices
  const badScale = poseToMatrix4(IDENTITY_POSE);
  badScale[0] = 2;
  assert.throws(() => matrix4ToPose(badScale), RangeError);
  const badRefl = poseToMatrix4(IDENTITY_POSE);
  badRefl[0] = -1;
  assert.throws(() => matrix4ToPose(badRefl), RangeError);

  // Euler XYZ & ZYX round-trip (rad & deg) + gimbal lock
  for (const order of ['XYZ', 'ZYX']) {
    const angDeg = [25, -40, 62];
    const q = eulerToQuat(angDeg, { order, degrees: true });
    const back = quatToEuler(q, { order, degrees: true });
    for (let i = 0; i < 3; i++) {
      assert.ok(Math.abs(back[i] - angDeg[i]) < 1e-11, `${order} deg mismatch[${i}]: ${back[i]} vs ${angDeg[i]}`);
    }
    const qGimbal = eulerToQuat([0.3, Math.PI / 2, 0.2], { order });
    const gBack = quatToEuler(qGimbal, { order });
    assert.ok(Number.isFinite(gBack[0]) && Number.isFinite(gBack[1]) && Number.isFinite(gBack[2]));
    const qRebuilt = eulerToQuat(gBack, { order });
    const dot = Math.abs(qGimbal[0] * qRebuilt[0] + qGimbal[1] * qRebuilt[1] + qGimbal[2] * qRebuilt[2] + qGimbal[3] * qRebuilt[3]);
    assert.ok(Math.abs(dot - 1) < 1e-12, `${order} gimbal lock dot=${dot}`);
  }

  // Axis-angle round-trip
  const qAA = axisAngleToQuat([0, 2, 0], 90, true);
  const aa = quatToAxisAngle(qAA, true);
  assert.ok(Math.abs(aa.angle - 90) < 1e-12);
  assert.ok(Math.abs(aa.axis[1] - 1) < 1e-12);
  assert.throws(() => axisAngleToQuat([0, 0, 0], 1), RangeError);

  // xyzw <-> vaektor pose
  const xyzw = poseToXyzw(pose);
  const pBack = xyzwToPose(xyzw.quaternion, xyzw.translation);
  for (let i = 0; i < 7; i++) {
    assert.ok(Math.abs(pBack[i] - pose[i]) < 1e-14);
  }
});

