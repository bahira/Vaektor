// Unit & integration tests for human-motion.mjs, bvh-codec.mjs, exporter #12 ('bvh'),
// 8-metric biomechanical physics oracle, defect injection, and RigMesh-3D 20-bone retargeting.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HUMAN_RIG_JOINTS,
  HUMAN_RIG_JOINT_COUNT,
  HUMAN_RIG_JOINT_INDEX,
  AJIAN_TO_VAEKTOR_BONE_MAP,
  GESTURE_FORMS,
  GESTURE_PURPOSES,
  createHumanRigSkeleton,
  evaluateHumanMotionFrame,
  planConversationalGestures,
  generateCurvedLocomotion,
  compileMotionScene,
  reconstructSparseKeyPoses,
  auditMotionBiomechanics,
  retargetMotionToVaektorRig,
  clipToVkp1Frames,
  convexHull2D,
  distToConvexPolygon2D,
  quatToEulerZXYDeg,
  eulerDegToQuat,
  exportBVH,
  parseBVH,
  parseAjianMotionJSON,
  exportAjianMotionJSON,
  exportAsset,
  exportAssetBVH,
  evaluateRig,
  skinMeshDQS,
  sampleRigClip,
  HUMANOID_BONE_NAMES,
  HUMANOID_PARENTS,
  createSkeleton,
} from './index.mjs';

test('human-motion: 51-joint schema, skeleton FK, rest soles flush at floor, convex hull ZMP', () => {
  assert.equal(HUMAN_RIG_JOINTS.length, 51);
  assert.equal(HUMAN_RIG_JOINT_COUNT, 51);
  assert.equal(GESTURE_FORMS.length, 9);
  assert.equal(GESTURE_PURPOSES.length, 11);
  assert.equal(Object.keys(AJIAN_TO_VAEKTOR_BONE_MAP).length, 20);

  const skel = createHumanRigSkeleton();
  assert.equal(skel.count, 51);

  const clip = compileMotionScene({ duration: 1.0, fps: 30, events: [] });
  const f0 = evaluateHumanMotionFrame(clip, 0);
  assert.equal(f0.worldPos.length, 51);
  assert.ok(f0.soles.lHeel[1] >= -0.005 && f0.soles.lHeel[1] <= 0.02);
  assert.ok(f0.soles.rBall[1] >= -0.005 && f0.soles.rBall[1] <= 0.02);
  assert.ok(f0.com[1] > 0.7 && f0.com[1] < 1.2);

  // Convex hull & point-in-polygon distance
  const sq = [[0, 0], [1, 0], [1, 1], [0, 1], [0.5, 0.5]];
  const hull = convexHull2D(sq);
  assert.equal(hull.length, 4);
  assert.equal(distToConvexPolygon2D([0.5, 0.5], hull), 0);
  assert.ok(Math.abs(distToConvexPolygon2D([1.5, 0.5], hull) - 0.5) < 1e-9);
});

test('human-motion: planConversationalGestures reserves explicit wave/arm intervals and covers forms/purposes', () => {
  const events = [
    { type: 'wave', at: 0.5, duration: 1.5, side: 'right' },
    { type: 'gesture', at: 0.6, duration: 1.0, side: 'right', purpose: 'correct' }, // must be skipped (right reserved!)
    { type: 'gesture', at: 0.7, duration: 1.0, side: 'auto', purpose: 'inform' }, // must pick left!
    { type: 'gesture', at: 2.5, duration: 1.0, form: 'auto', purpose: 'contrast', side: 'both' },
  ];
  const plan = planConversationalGestures(events);
  assert.equal(plan.skipped.length, 1);
  assert.equal(plan.skipped[0].reason, 'requested hand reserved');
  assert.equal(plan.planned.length, 2);
  assert.equal(plan.planned[0].side, 'left');
  assert.equal(plan.planned[1].resolvedForm, 'extent');
  assert.equal(plan.planned[1].side, 'both');
});

test('human-motion: all choreography, curved locomotion, and sparse presets pass biomech audit 100/100', () => {
  const cases = [
    ['sprint_curve', generateCurvedLocomotion({ pace: 'sprint', turnDeg: 75, duration: 3.0 })],
    ['walk_run_ramp', generateCurvedLocomotion({ speed: 1.2, endSpeed: 3.4, turnDeg: -35, duration: 3.5 })],
    ['walk', generateCurvedLocomotion({ pace: 'walk', duration: 3.0 })],
    ['jog', generateCurvedLocomotion({ pace: 'jog', turnDeg: -45, duration: 3.0 })],
    ['run', generateCurvedLocomotion({ pace: 'run', turnDeg: 55, duration: 3.0 })],
    ['greeting', compileMotionScene({
      duration: 4.0, fps: 30,
      events: [
        { type: 'shift', at: 0.2, duration: 3.4, x: 0.045 },
        { type: 'look', at: 0.1, duration: 3.5, yawDeg: 18, pitchDeg: -4 },
        { type: 'wave', at: 0.5, duration: 2.2, side: 'right', cycles: 3, height: 0.6 },
        { type: 'nod', at: 2.6, duration: 1.0, deg: 12, cycles: 2 },
      ],
    })],
    ['dialogue', compileMotionScene({
      duration: 5.0, fps: 30,
      events: [
        { type: 'gesture', at: 0.3, duration: 1.1, purpose: 'inform' },
        { type: 'gesture', at: 1.5, duration: 1.0, form: 'point', purpose: 'correct' },
        { type: 'gesture', at: 2.6, duration: 1.1, purpose: 'contrast', side: 'both' },
        { type: 'gesture', at: 3.8, duration: 1.0, purpose: 'emphasize' },
      ],
    })],
    ['squat_bow', compileMotionScene({
      duration: 4.8, fps: 30,
      events: [
        { type: 'squat', at: 0.3, duration: 2.0, depth: 0.24 },
        { type: 'bow', at: 2.5, duration: 2.0, deg: 28 },
      ],
    })],
    ['sparse_5', reconstructSparseKeyPoses([
      { squat: 0 }, { squat: 0.12, shiftX: 0.04 }, { squat: 0.2, leanDeg: 12 }, { squat: 0.05, head: [15, 0] }, { squat: 0 },
    ], [0, 10, 20, 30, 40], { duration: 2.5, fps: 30, lockFeet: true })],
  ];

  for (const [name, clip] of cases) {
    const rep = auditMotionBiomechanics(clip);
    assert.equal(rep.ok, true, `${name} failed: ${rep.summary}`);
    assert.equal(rep.score, 100, `${name} score=${rep.score}: ${rep.summary}`);
    assert.equal(rep.metrics.quatFlipCount, 0, `${name} quat flips`);
    assert.ok(rep.metrics.slideMaxM <= 0.01, `${name} slide=${rep.metrics.slideMaxM}`);
    assert.ok(rep.metrics.dipMaxM <= 0.01, `${name} dip=${rep.metrics.dipMaxM}`);
  }
});

test('human-motion: biomechanical oracle catches injected slide, dip, pop, fall, balance, quatFlip, fingerFold', () => {
  const clone = (c) => ({
    ...c,
    rootPositions: c.rootPositions.slice(),
    localQuats: c.localQuats.slice(),
    contacts: c.contacts.slice(),
  });
  const base = compileMotionScene({ duration: 2.5, fps: 30, events: [] });

  // 1. Injected slide (> 1 cm horizontal root drift while standing flat)
  const cSlide = clone(base);
  for (let f = 0; f < cSlide.frameCount; f++) cSlide.rootPositions[f * 3] += (f / cSlide.frameCount) * 0.08;
  assert.ok(auditMotionBiomechanics(cSlide).findings.some((f) => f.kind === 'slide'), 'expected slide finding');

  // 2. Injected dip (> 1 cm sink below floor)
  const cDip = clone(base);
  cDip.rootPositions[Math.floor(cDip.frameCount / 2) * 3 + 1] -= 0.12;
  assert.ok(auditMotionBiomechanics(cDip).findings.some((f) => f.kind === 'dip'), 'expected dip finding');

  // 3. Injected pop (> 1 cm single-frame joint trajectory outlier without toggling foot contact)
  const cPop = clone(base);
  const qPop = eulerDegToQuat([42, 0, 28], 'ZXY');
  const po = (30 * 51 + HUMAN_RIG_JOINT_INDEX.rightUpperArm) * 4;
  cPop.localQuats[po] = qPop[0]; cPop.localQuats[po + 1] = qPop[1]; cPop.localQuats[po + 2] = qPop[2]; cPop.localQuats[po + 3] = qPop[3];
  assert.ok(auditMotionBiomechanics(cPop).findings.some((f) => f.kind === 'pop'), 'expected pop finding');

  // 4. Injected fall (> 1.3 g sudden drop)
  const cFall = clone(base);
  for (let f = 25; f <= 35; f++) {
    const u = (f - 25) / 10;
    cFall.rootPositions[f * 3 + 1] -= 0.25 * u * u;
  }
  assert.ok(auditMotionBiomechanics(cFall).findings.some((f) => f.kind === 'fall'), 'expected fall finding');

  // 5. Injected balance error (spine and both arms lean -90 deg backward around X so ZMP falls > 5 cm behind heels)
  const cBal2 = clone(base);
  const qLean = eulerDegToQuat([-90, 0, 0], 'XYZ');
  for (let f = 0; f < cBal2.frameCount; f++) {
    for (const nm of ['spine', 'leftUpperArm', 'rightUpperArm']) {
      const o = (f * 51 + HUMAN_RIG_JOINT_INDEX[nm]) * 4;
      cBal2.localQuats[o] = qLean[0]; cBal2.localQuats[o + 1] = qLean[1]; cBal2.localQuats[o + 2] = qLean[2]; cBal2.localQuats[o + 3] = qLean[3];
    }
  }
  assert.ok(auditMotionBiomechanics(cBal2).findings.some((f) => f.kind === 'balance'), 'expected balance finding');

  // 6. Injected quaternion double-cover sign flip
  const cFlip = clone(base);
  const fo = 10 * 51 * 4;
  cFlip.localQuats[fo] = -cFlip.localQuats[fo];
  cFlip.localQuats[fo + 1] = -cFlip.localQuats[fo + 1];
  cFlip.localQuats[fo + 2] = -cFlip.localQuats[fo + 2];
  cFlip.localQuats[fo + 3] = -cFlip.localQuats[fo + 3];
  assert.ok(auditMotionBiomechanics(cFlip).findings.some((f) => f.kind === 'quatContinuity'), 'expected quatContinuity finding');

  // 7. Injected extreme finger fold (> 120 deg)
  const cFold = clone(base);
  const qBadF = eulerDegToQuat([145, 0, 0], 'XYZ');
  for (let f = 0; f < cFold.frameCount; f++) {
    const o = (f * 51 + HUMAN_RIG_JOINT_INDEX.rightIndexProximal) * 4;
    cFold.localQuats[o] = qBadF[0]; cFold.localQuats[o + 1] = qBadF[1]; cFold.localQuats[o + 2] = qBadF[2]; cFold.localQuats[o + 3] = qBadF[3];
  }
  assert.ok(auditMotionBiomechanics(cFold).findings.some((f) => f.kind === 'fingerFold'), 'expected fingerFold finding');

  // 8. Injected handFollow defect (palm rotates 45 deg while proximal digits counter-rotate -45 deg, staying frozen in world space)
  const cHand = clone(base);
  const rDigitBases = [
    HUMAN_RIG_JOINT_INDEX.rightIndexProximal,
    HUMAN_RIG_JOINT_INDEX.rightMiddleProximal,
    HUMAN_RIG_JOINT_INDEX.rightRingProximal,
    HUMAN_RIG_JOINT_INDEX.rightLittleProximal,
    HUMAN_RIG_JOINT_INDEX.rightThumbMetacarpal,
  ];
  for (let f = 0; f < cHand.frameCount; f++) {
    const u = Math.min(1, Math.max(0, (f - 10) / 10));
    const deg = 45 * u;
    const qp = eulerDegToQuat([0, 0, deg], 'ZXY');
    const qd = eulerDegToQuat([0, 0, -deg], 'ZXY');
    const ho = (f * 51 + HUMAN_RIG_JOINT_INDEX.rightHand) * 4;
    cHand.localQuats[ho] = qp[0]; cHand.localQuats[ho + 1] = qp[1]; cHand.localQuats[ho + 2] = qp[2]; cHand.localQuats[ho + 3] = qp[3];
    for (const di of rDigitBases) {
      const doff = (f * 51 + di) * 4;
      cHand.localQuats[doff] = qd[0]; cHand.localQuats[doff + 1] = qd[1]; cHand.localQuats[doff + 2] = qd[2]; cHand.localQuats[doff + 3] = qd[3];
    }
  }
  assert.ok(auditMotionBiomechanics(cHand).findings.some((f) => f.kind === 'handFollow'), 'expected handFollow finding');
});

test('bvh-codec: ZXY Euler, BVH export/parse round-trip, arbitrary channel order, malformed rejection & Ajian JSON', () => {
  // Euler ZXY round-trip
  const qOrig = eulerDegToQuat([18, -24, 33], 'ZXY');
  const zxy = quatToEulerZXYDeg(qOrig);
  const qBack = eulerDegToQuat(zxy, 'ZXY');
  const dot = Math.abs(qOrig[0] * qBack[0] + qOrig[1] * qBack[1] + qOrig[2] * qBack[2] + qOrig[3] * qBack[3]);
  assert.ok(dot > 0.999999, `ZXY round-trip dot=${dot}`);

  // BVH round-trip on dialogue clip
  const clip = compileMotionScene({
    duration: 1.5, fps: 20,
    events: [{ type: 'wave', at: 0.2, duration: 1.0, side: 'right' }],
  });
  const bvh = exportBVH(clip);
  assert.ok(bvh.startsWith('HIERARCHY\nROOT hips'));
  assert.ok(bvh.includes('MOTION\nFrames: 31'));
  const parsed = parseBVH(bvh);
  assert.equal(parsed.frameCount, clip.frameCount);
  assert.equal(parsed.jointCount, 51);
  assert.equal(parsed.meta.canonical51, true);

  let maxPosErr = 0, maxAngErr = 0;
  for (let f = 0; f < clip.frameCount; f++) {
    for (let k = 0; k < 3; k++) {
      maxPosErr = Math.max(maxPosErr, Math.abs(clip.rootPositions[f * 3 + k] - parsed.rootPositions[f * 3 + k]));
    }
    for (let j = 0; j < 51; j++) {
      const o = (f * 51 + j) * 4;
      const d = Math.min(1, Math.abs(
        clip.localQuats[o] * parsed.localQuats[o] +
        clip.localQuats[o + 1] * parsed.localQuats[o + 1] +
        clip.localQuats[o + 2] * parsed.localQuats[o + 2] +
        clip.localQuats[o + 3] * parsed.localQuats[o + 3],
      ));
      const ang = 2 * Math.acos(d);
      if (ang > maxAngErr) maxAngErr = ang;
    }
  }
  assert.ok(maxPosErr < 1e-4, `BVH maxPosErr=${maxPosErr}`);
  assert.ok(maxAngErr < 1e-3, `BVH maxAngErr=${maxAngErr}`);

  // Arbitrary channel order (XYZ) custom BVH parse
  const customBvh = [
    'HIERARCHY',
    'ROOT root',
    '{',
    '  OFFSET 0 0 0',
    '  CHANNELS 6 Xposition Yposition Zposition Xrotation Yrotation Zrotation',
    '  JOINT tip',
    '  {',
    '    OFFSET 0 50 0',
    '    CHANNELS 3 Xrotation Yrotation Zrotation',
    '    End Site',
    '    {',
    '      OFFSET 0 10 0',
    '    }',
    '  }',
    '}',
    'MOTION',
    'Frames: 2',
    'Frame Time: 0.05',
    '0 100 0 0 0 0 10 20 30',
    '10 100 5 0 15 0 15 20 30',
  ].join('\n');
  const pc = parseBVH(customBvh);
  assert.equal(pc.meta.canonical51, false);
  assert.equal(pc.jointCount, 2);
  assert.ok(Math.abs(pc.rootPositions[4] - 1.0) < 1e-9);
  assert.ok(Math.abs(pc.rootPositions[3] - 0.1) < 1e-9);

  // Malformed BVH rejection
  assert.throws(() => parseBVH('NOT A BVH'));
  assert.throws(() => parseBVH('HIERARCHY\nMOTION\nFrames: 1\nFrame Time: 0.1\n'));

  // Ajian JSON lossless round-trip (207 floats/row, XYZW <-> WXYZ)
  const ajObj = exportAjianMotionJSON(clip);
  assert.equal(ajObj.poses.length, clip.frameCount);
  assert.equal(ajObj.poses[0].length, 207);
  const ajBack = parseAjianMotionJSON(JSON.stringify(ajObj));
  assert.equal(ajBack.frameCount, clip.frameCount);
  assert.ok(Math.abs(ajBack.rootPositions[1] - clip.rootPositions[1]) < 1e-5);
});

test('human-motion: RigMesh-3D 20-bone X-mirror retargeting, DQS skinning, VKP1 frames & exporter #12 (bvh)', () => {
  const clip = compileMotionScene({
    duration: 2.0, fps: 20,
    events: [
      { type: 'shift', at: 0.1, duration: 1.8, x: 0.05 }, // +X (actor right in Ajian) -> -X in RigMesh-3D
      { type: 'wave', at: 0.2, duration: 1.4, side: 'right', height: 0.8 },
    ],
  });
  const bones = HUMANOID_BONE_NAMES.map((name, i) => ({
    name,
    parent: HUMANOID_PARENTS[i],
    restPose: [1, 0, 0, 0, name === 'lThigh' ? 0.09 : name === 'rThigh' ? -0.09 : 0, i === 0 ? 0.91 : 0.12, 0],
  }));
  const skel20 = createSkeleton(bones);
  const rigClip = retargetMotionToVaektorRig(clip, skel20);
  assert.equal(rigClip.boneCount, 20);
  assert.equal(rigClip.meta.mirrorX, true);
  assert.equal(rigClip.keyframes.length, clip.frameCount);

  // Verify X-mirror conjugation: Ajian +X root shift becomes -X in RigMesh-3D
  const mid = Math.floor(clip.frameCount / 2);
  assert.ok(clip.rootPositions[mid * 3] > 0.02);
  assert.ok(rigClip.keyframes[mid].poses[4] < -0.02);

  // Verify evaluateRig + skinMeshDQS produce finite vertices
  const sampled = sampleRigClip(rigClip, 0.5);
  const evRig = evaluateRig(skel20, sampled, { inputMode: 'poses' });
  const pos = new Float32Array([0, 0.9, 0, 0.1, 1.2, 0]);
  const nrm = new Float32Array([0, 0, 1, 0, 0, 1]);
  const jts = new Uint16Array([0, 0, 0, 0, 11, 0, 0, 0]);
  const wts = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0]);
  const skinned = skinMeshDQS(pos, nrm, jts, wts, evRig.skinDualQuats);
  for (const v of skinned.positions) assert.ok(Number.isFinite(v));

  // Verify VKP1 frames packer
  const vkp = clipToVkp1Frames(clip);
  assert.equal(vkp.length, clip.frameCount * 7);

  // Verify exporter #12 ('bvh')
  const bvhFromExp = exportAsset({ name: 'Hero', motionClip: clip }, 'bvh');
  assert.ok(bvhFromExp.startsWith('HIERARCHY\nROOT hips'));
  assert.ok(exportAssetBVH({ name: 'Default' }, { duration: 1.0, fps: 15 }).includes('Frames: 16'));
});
