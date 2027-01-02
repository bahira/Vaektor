import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  exp,
  log,
  IDENTITY_POSE,
  buildBoxMesh,
  buildUVSphere,
  buildTorus,
  // se3-control
  adjointSE3,
  adjointInvSE3,
  coadjointSE3,
  smallAdjointSE3,
  lieBracketSE3,
  se3PDController,
  minimumJerkSE3,
  trapezoidalProfileSE3,
  slerpSquad,
  solveFABRIK,
  solveCCDIK,
  bchComposeTwists,
  se3RightJacobian,
  se3RightJacobianInv,
  handEyeCalibrateAXZB,
  computeManipulability,
  solveNullSpaceIK,
  projectToSO3Polar,
  evalSE3Bezier,
  computeGeodesicVelocityStats,
  evalDualInertiaTensor,
  detectGimbalRisk,
  // geometry-pro
  rayTriangleIntersectMT,
  buildMeshBVH,
  raycastMeshBVH,
  closestPointOnTriangle,
  gjkIntersect,
  epaPenetration,
  computeConvexHull3D,
  simplifyMeshQEM,
  weldMeshVertices,
  computeMeshVolumeAndCentroid,
  computeVertexAO,
  packRectanglesShelf,
  distanceToMeshBVH,
  laplacianSmoothMesh,
  extractSilhouetteEdges,
  generateLODChain,
  computeOBBFromPoints,
  voxelizeMeshSurface,
  extractSurfaceNetsFromField,
  generateTubeAlongSpline,
  computeUVStretchMetrics,
  exportSTLBinary,
  parseSTLBinary,
  // anim-graph
  createAnimStateMachine,
  stepAnimStateMachine,
  crossFadePosesSE3,
  additivePoseBlend,
  blendSpace1D,
  blendSpace2D,
  extractRootMotionDelta,
  solveFootLockIK,
  solveLookAtConstraint,
  createSpringDamperSE3,
  stepSpringDamperSE3,
  retargetHumanoidPose,
  computeBoneMasks,
  evaluateAnimEvents,
  applyHitstopAndTimeScale,
  bakeAnimClipToVKP1,
  detectFootSkate,
  generateProceduralBreathOverlay,
  solveAimOffset2D,
  compressAnimClipKeyframes,
  createMotionMatcherIndex,
  queryMotionMatch,
  blendLayeredSkeleton,
  // physics-world + xl-physics
  createSpatialHashGrid3D,
  createRigidBodyWorld,
  addRigidBody,
  resolveSphereSphereContact,
  resolveBoxPlaneContacts,
  addDistanceJoint,
  addHingeJoint,
  stepRigidBodyWorld,
  sweptSphereCast,
  serializePhysicsSnapshot,
  restorePhysicsSnapshot,
  auditPhysicsEnergy,
  buildNavMeshFromGrid,
  findNavPathAStar,
  smoothNavPathFunnel,
  buildFlowField2D,
  stepORCAAgents,
  createCharacterController,
  moveCharacter,
  createBuoyancyVolume,
  applyBuoyancy,
  createRopeChainXPBD,
  stepRopeChain,
  computeBallisticArc,
  createSpringSuspensionVehicle,
  stepVehicleRaycast,
  applyExplosionImpulse,
  createTriggerVolume,
  evaluateTriggers,
  computeImpactDamage,
  stepSoftBodyTetraXPBD,
  stepVerletBatchJS,
  stepParticleFieldJS,
  loadPhysicsXl,
  // M2 subsystem additions
  exportUSDA,
  exportBabylonJS,
  exportWebGPUWGSL,
  exporterRegistry,
  BLUEPRINT_TEMPLATES,
  generateSceneBlueprint,
  SHOWCASE_DIRECTORY,
  ARCADE_CATALOG,
  encodeVkp1Replay,
  decodeVkp1Replay,
  inspectVkp1Header,
  signAndVerifyArtifactBundle,
  generateMaterialPreviewSwatch,
  buildMeshletClusters,
  computeMeshletBoundingCones,
  buildNormalConeUniforms,
  cullMeshletConeCPU,
  computeDollyZoomFov,
  computeRuleOfThirdsOffset,
  createParticleSystem,
  emitParticleBurst,
  applyCurlNoiseFieldToParticles,
  applyVortexForce,
  createWorldSpec,
  computeWorldConnectivityMetrics,
  evaluateElementalSynergy,
  simulateCombatTurnOrder,
  compose,
  invert,
} from './index.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function maxMatErr(A, B, n, identity = false) {
  let err = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      let s = 0;
      for (let k = 0; k < n; k++) s += A[r * n + k] * B[k * n + c];
      const tgt = identity ? (r === c ? 1 : 0) : 0;
      err = Math.max(err, Math.abs(s - tgt));
    }
  }
  return err;
}

test('se3-control: Adjoint, CoAdjoint, Jacobi, Jr, BCH, Hand-Eye, FABRIK, CCDIK, Polar, Manipulability, NullSpace', () => {
  const pose = exp(Float64Array.of(0.4, -0.7, 1.2, 0.35, -0.5, 0.25));
  const ad = adjointSE3(pose);
  const adInv = adjointInvSE3(pose);
  const coad = coadjointSE3(pose);
  assert.ok(maxMatErr(ad, adInv, 6, true) < 1e-12);
  const adT = new Float64Array(36);
  for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) adT[c * 6 + r] = ad[r * 6 + c];
  assert.ok(maxMatErr(adT, coad, 6, true) < 1e-12);

  const a = [0.6, -0.2, 0.3, 0.25, -0.4, 0.15];
  const b = [-0.3, 0.8, -0.1, -0.2, 0.3, 0.5];
  const c = [0.1, 0.4, -0.7, 0.45, 0.1, -0.6];
  const sad = smallAdjointSE3(a);
  const br = lieBracketSE3(a, b);
  for (let r = 0; r < 6; r++) {
    let s = 0;
    for (let k = 0; k < 6; k++) s += sad[r * 6 + k] * b[k];
    assert.ok(Math.abs(s - br[r]) < 1e-13);
  }
  const j1 = lieBracketSE3(a, lieBracketSE3(b, c));
  const j2 = lieBracketSE3(b, lieBracketSE3(c, a));
  const j3 = lieBracketSE3(c, lieBracketSE3(a, b));
  for (let i = 0; i < 6; i++) assert.ok(Math.abs(j1[i] + j2[i] + j3[i]) < 1e-12);

  const Jr = se3RightJacobian(a);
  const JrInv = se3RightJacobianInv(a);
  assert.ok(maxMatErr(Jr, JrInv, 6, true) < 1e-12);

  const bch1 = bchComposeTwists([0.05, -0.02, 0.03, 0.1, -0.05, 0.08], [-0.03, 0.06, -0.02, -0.04, 0.09, -0.06], 1);
  const bch4 = bchComposeTwists([0.05, -0.02, 0.03, 0.1, -0.05, 0.08], [-0.03, 0.06, -0.02, -0.04, 0.09, -0.06], 4);
  const exact = log(compose(exp(Float64Array.of(0.05, -0.02, 0.03, 0.1, -0.05, 0.08)), exp(Float64Array.of(-0.03, 0.06, -0.02, -0.04, 0.09, -0.06))));
  let err1 = 0;
  let err4 = 0;
  for (let i = 0; i < 6; i++) {
    err1 = Math.max(err1, Math.abs(bch1[i] - exact[i]));
    err4 = Math.max(err4, Math.abs(bch4[i] - exact[i]));
  }
  assert.ok(err4 < err1 && err4 < 1e-5);

  // Hand-Eye calibration AX = XB
  const Xtrue = exp(Float64Array.of(0.3, -0.2, 0.5, 0.2, -0.4, 0.3));
  const Xinv = invert(Xtrue);
  const posesA = [
    exp(Float64Array.of(0.4, 0.1, -0.2, 0.5, 0.1, -0.2)),
    exp(Float64Array.of(-0.3, 0.5, 0.2, -0.2, 0.6, 0.3)),
    exp(Float64Array.of(0.2, -0.4, 0.6, 0.3, -0.3, 0.5)),
  ];
  const posesB = posesA.map((A) => compose(compose(Xinv, A), Xtrue));
  const he = handEyeCalibrateAXZB(posesA, posesB);
  assert.ok(he.rotError < 1e-10 && he.transError < 1e-10);

  // IK solvers & control helpers
  const fab = solveFABRIK([[0, 0, 0], [1, 0, 0], [2, 0, 0]], [1, 1], [1.4, 0.6, 0]);
  assert.equal(fab.converged, true);
  assert.ok(fab.error < 1e-4);
  const ccd = solveCCDIK(
    [{ offset: [1, 0, 0], axis: [0, 0, 1], angle: 0 }, { offset: [1, 0, 0], axis: [0, 0, 1], angle: 0 }],
    [1.1, 1.1, 0],
    { iterations: 30 },
  );
  assert.ok(ccd.error < 1e-2);

  const pd = se3PDController(IDENTITY_POSE, pose, [0, 0, 0, 0, 0, 0]);
  assert.equal(pd.wrench.length, 6);
  const mj = minimumJerkSE3(IDENTITY_POSE, pose, 0.5, 2.0);
  assert.equal(mj.pose.length, 7);
  const tr = trapezoidalProfileSE3(IDENTITY_POSE, pose, 0.3, { vMax: 1, aMax: 2 });
  assert.ok(['accel', 'cruise', 'decel', 'done'].includes(tr.phase));
  const sq = slerpSquad([IDENTITY_POSE, pose, exp(Float64Array.of(0.1, 0.2, 0.3, 0.1, 0.1, 0.1))], 0.5);
  assert.equal(sq.length, 7);
  assert.equal(evalSE3Bezier([IDENTITY_POSE, pose], 0.5).length, 7);
  assert.equal(computeGeodesicVelocityStats([IDENTITY_POSE, pose], 0.1).samples, 2);
  assert.equal(evalDualInertiaTensor(2, [1, 0, 0, 0, 1, 0, 0, 0, 1]).length, 36);
  assert.equal(detectGimbalRisk([Math.SQRT1_2, 0, Math.SQRT1_2, 0, 0, 0, 0]).atRisk, true);

  // Polar SO(3) projection (including reflection det < 0)
  const R = projectToSO3Polar([-1.05, 0.2, 0.1, 0.1, 0.95, -0.1, 0.05, 0.1, 1.02]);
  const det =
    R[0] * (R[4] * R[8] - R[5] * R[7]) -
    R[1] * (R[3] * R[8] - R[5] * R[6]) +
    R[2] * (R[3] * R[7] - R[4] * R[6]);
  assert.ok(Math.abs(det - 1) < 1e-12);

  // Manipulability & Null-space IK
  const J = new Float64Array(36);
  for (let i = 0; i < 6; i++) J[i * 6 + i] = 1;
  const manip = computeManipulability(J, 6);
  assert.equal(manip.isSingular, false);
  assert.ok(Math.abs(manip.yoshikawa - 1) < 1e-10);
  const ns = solveNullSpaceIK(J, 6, [1, 0, 0, 0, 0, 0], [0, 1, 0, 0, 0, 0]);
  assert.equal(ns.length, 6);
  assert.ok(Math.abs(ns[0] - 1) < 1e-3);
});

test('geometry-pro: ray-tri, BVH parity, GJK+EPA, Quickhull, QEM, weld, vol, AO, shelf, Taubin, sil, LOD, OBB, vox, SurfaceNets, tube, UV, STL', () => {
  const mt = rayTriangleIntersectMT([0.2, 0.2, 2], [0, 0, -1], [0, 0, 0], [1, 0, 0], [0, 1, 0]);
  assert.equal(mt.hit, true);
  assert.ok(Math.abs(mt.t - 2) < 1e-9);
  const cl = closestPointOnTriangle([0.2, 0.2, 1], [0, 0, 0], [1, 0, 0], [0, 1, 0]);
  assert.ok(Math.abs(cl.distSq - 1) < 1e-9);

  const box = buildBoxMesh(1, 1, 1);
  const cube8 = weldMeshVertices(box);
  assert.equal(cube8.positions.length / 3, 8);
  assert.ok(cube8.weldedCount === 16);

  const bvh = buildMeshBVH(cube8);
  const hit = raycastMeshBVH(bvh, cube8, [0, 0, 2], [0, 0, -1]);
  assert.equal(hit.hit, true);
  assert.ok(Math.abs(hit.t - 1.5) < 1e-5);
  assert.ok(Math.abs(distanceToMeshBVH(bvh, cube8, [0, 0, 2]).distance - 1.5) < 1e-5);

  const tetA = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const tetB = [[0.1, 0.1, 0.1], [1.1, 0.1, 0.1], [0.1, 1.1, 0.1], [0.1, 0.1, 1.1]];
  const gjk = gjkIntersect(tetA, tetB);
  assert.equal(gjk.intersecting, true);
  const epa = epaPenetration(tetA, tetB, gjk.simplex);
  assert.ok(epa.depth > 0 && Number.isFinite(epa.depth));

  const cubePts = [
    [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
    [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
  ];
  const hull = computeConvexHull3D(cubePts);
  assert.equal(hull.vertexCount, 8);
  assert.equal(hull.triCount, 12);
  assert.ok(Math.abs(hull.volume - 1) < 1e-5);

  const vol = computeMeshVolumeAndCentroid(cube8);
  assert.ok(Math.abs(vol.signedVolume - 1) < 1e-5);
  assert.equal(vol.isClosedHint, true);

  const sphere = weldMeshVertices(buildUVSphere(1, 12, 8));
  const qem = simplifyMeshQEM(sphere, 0.5);
  assert.ok(qem.outTris < qem.origTris);
  const lod = generateLODChain(sphere, [1, 0.5]);
  assert.equal(lod.length, 2);
  assert.ok(lod[1].triCount < lod[0].triCount);

  const torus = buildTorus(1, 0.3, 12, 8);
  const ao = computeVertexAO(torus, { samples: 8, radius: 0.5 });
  assert.equal(ao.length, torus.positions.length / 3);
  assert.ok(ao.every((v) => v >= 0 && v <= 1));

  const pack = packRectanglesShelf([{ w: 10, h: 10 }, { w: 20, h: 15 }], { padding: 2 });
  assert.equal(pack.overflow, false);
  assert.equal(pack.placements.length, 2);

  const smoothed = laplacianSmoothMesh(sphere, { iterations: 2, taubin: true, lambda: 0.45, mu: -0.47 });
  assert.equal(smoothed.positions.length, sphere.positions.length);

  const sil = extractSilhouetteEdges(cube8, [3, 3, 3]);
  assert.equal(sil.edgeCount, 6);

  const obb = computeOBBFromPoints([[0, 0, 0], [2, 0, 0], [0, 1, 0], [0, 0, 3]]);
  assert.ok(obb.volume > 0 && Number.isFinite(obb.volume));

  const vox = voxelizeMeshSurface(cube8, { resolution: 8 });
  assert.ok(vox.occupiedCount > 0);

  const N = 12;
  const field = new Float32Array(N * N * N);
  for (let z = 0; z < N; z++) {
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        field[(z * N + y) * N + x] = Math.hypot(x - 5.5, y - 5.5, z - 5.5) - 3.5;
      }
    }
  }
  const sn = extractSurfaceNetsFromField(field, N, N, N, 0);
  assert.ok(sn.indices.length > 0 && sn.positions.length > 0);

  const tube = generateTubeAlongSpline([[0, 0, 0], [0, 1, 0], [1, 1, 0]], { radius: 0.1, radialSegs: 6 });
  assert.ok(tube.indices.length > 0);

  const uv = computeUVStretchMetrics(box);
  assert.ok(Number.isFinite(uv.meanStretch) && Number.isFinite(uv.maxStretch));

  const stlBytes = exportSTLBinary(cube8, { header: 'vaektor-test' });
  const parsed = parseSTLBinary(stlBytes);
  assert.equal(parsed.triCount, 12);
  assert.throws(() => parseSTLBinary(new Uint8Array(10)), RangeError);
});

test('anim-graph: SM crossfade, additive, blend spaces, root motion, foot lock, look-at, spring damper, retarget, masks, events, hitstop, VKP1, skate, breath, aim, RDP, motion match, layered', () => {
  const sm = createAnimStateMachine({
    states: { idle: { duration: 1, loop: true }, run: { duration: 0.5, loop: true } },
    transitions: [{ from: 'idle', to: 'run', duration: 0.2, condition: (p) => p.speed > 0.1 }],
    initialState: 'idle',
  });
  stepAnimStateMachine(sm, 0.05, { speed: 1 });
  assert.equal(sm.state, 'run');
  assert.ok(sm.blendAlpha > 0 && sm.blendAlpha < 1);

  const poseA = Float64Array.of(1, 0, 0, 0, 0, 0, 0);
  const poseB = Float64Array.of(1, 0, 0, 0, 2, 0, 0);
  const cf = crossFadePosesSE3(poseA, poseB, 0.5);
  assert.ok(Math.abs(cf[4] - 1) < 1e-12);

  const add = additivePoseBlend(poseA, poseB, poseA, 0.5);
  assert.ok(Math.abs(add[4] - 1) < 1e-12);

  const b1 = blendSpace1D([{ value: 0, pose: poseA }, { value: 1, pose: poseB }], 0.5);
  assert.ok(Math.abs(b1.pose[4] - 1) < 1e-12);
  const b2 = blendSpace2D(
    [
      { x: 0, y: 0, pose: poseA },
      { x: 1, y: 0, pose: poseB },
      { x: 0, y: 1, pose: poseB },
      { x: 1, y: 1, pose: poseA },
    ],
    0.5,
    0.5,
  );
  assert.ok(Math.abs(b2.pose[4] - 1) < 1e-12);

  const rm = extractRootMotionDelta(poseA, poseB);
  assert.deepEqual(rm.horizontalDelta, [2, 0]);
  const fl = solveFootLockIK([0, 0, 0], 0);
  assert.equal(fl.locked, true);
  assert.equal(solveLookAtConstraint(poseA, [0, 0, 2]).length, 7);

  const spr = createSpringDamperSE3(poseA);
  for (let i = 0; i < 10; i++) stepSpringDamperSE3(spr, poseB, 0.05, { stiffness: 1000, damping: 60 });
  assert.ok(spr.pose.every(Number.isFinite) && spr.pose[4] > 1.5);

  const ret = retargetHumanoidPose(poseB, { hips: 0 }, { hips: 0 }, { scale: 0.5 });
  assert.ok(Math.abs(ret[4] - 1) < 1e-12);
  const mask = computeBoneMasks(3, [-1, 0, 1], [1]);
  assert.deepEqual(Array.from(mask), [0, 1, 1]);

  const evs = evaluateAnimEvents([{ time: 0.9, name: 'late' }, { time: 0.1, name: 'start' }], 0.8, 0.2, { loopDuration: 1.0 });
  assert.deepEqual(evs.map((e) => e.name), ['late', 'start']);

  const hs = applyHitstopAndTimeScale(0.016, { hitstopRemaining: 0.05, timeScale: 0.5 });
  assert.equal(hs.frozen, true);
  assert.equal(hs.effectiveDt, 0);

  const clip = Array.from({ length: 12 }, (_, i) => Float64Array.of(1, 0, 0, 0, i * 0.1, 0, 0));
  const baked = bakeAnimClipToVKP1({ frames: clip }, { boneIndex: 0, fps: 30 });
  assert.equal(baked.magic, 'VKP1');
  const dec = decodeVkp1Replay(baked.bytes);
  assert.equal(dec.count, 12);
  assert.ok(Math.abs(dec.poses[11 * 7 + 4] - 1.1) < 5e-3);

  assert.equal(detectFootSkate([[0, 0, 0], [0.5, 0, 0]], [1, 1], 1 / 60).pass, false);
  const breath = generateProceduralBreathOverlay(0.5, 4);
  assert.equal(breath.length, 28);
  assert.ok(Math.abs(breath[2 * 7 + 5]) > 0);
  assert.equal(solveAimOffset2D(poseA, 0.5, -0.2).length, 7);

  const rdp = compressAnimClipKeyframes([
    Float64Array.of(1, 0, 0, 0, 0, 0, 0),
    Float64Array.of(1, 0, 0, 0, 1, 0, 0),
    Float64Array.of(1, 0, 0, 0, 2, 0, 0),
  ]);
  assert.deepEqual(rdp.keptIndices, [0, 2]);

  const mm = createMotionMatcherIndex([{ frames: [poseA, poseB] }]);
  const q = queryMotionMatch(mm, [2, 0, 0, 0, 0, 0]);
  assert.equal(q.clipIndex, 0);
  assert.equal(q.frameIndex, 1);
  assert.equal(q.cost, 0);

  const lay = blendLayeredSkeleton(poseA, [{ pose: poseB, mask: new Float32Array([0.5]), weight: 1, mode: 'override' }]);
  assert.ok(Math.abs(lay[4] - 1) < 1e-12);
});

test('physics-world + xl-physics: rigid bodies, contacts, joints, cast, nav, ORCA, cc, snapshot, buoyancy, rope, ballistic, vehicle, explosion, trigger, dmg, flow, tetra, energy, WASM parity', async () => {
  const sh = createSpatialHashGrid3D(2.0);
  assert.equal(typeof sh, 'object');

  const world = createRigidBodyWorld({ gravity: [0, -9.81, 0], floorY: 0 });
  const a = addRigidBody(world, { id: 'a', pos: [0, 2, 0], radius: 0.5, mass: 1 });
  const b = addRigidBody(world, { id: 'b', pos: [0.8, 2, 0], radius: 0.5, mass: 1 });
  const boxBody = addRigidBody(world, { id: 'box', shape: 'box', halfExtents: [0.5, 0.5, 0.5], pos: [0, 0.2, 0], mass: 1 });
  assert.ok(resolveSphereSphereContact(a, b));
  const bp = resolveBoxPlaneContacts(boxBody, [0, 1, 0], 0);
  assert.equal(bp.hit, true);
  assert.ok(Array.isArray(bp.contacts) && bp.contacts.length > 0);
  addDistanceJoint(world, 'a', 'b', 1.0);
  addHingeJoint(world, 'a', 'b', [0.5, 2, 0]);
  const snap0 = serializePhysicsSnapshot(world);
  stepRigidBodyWorld(world, 1 / 60, { substeps: 2, jointIterations: 4 });
  const energy = auditPhysicsEnergy(world);
  assert.equal(energy.finite, true);
  assert.ok(Number.isFinite(energy.total));
  const restored = restorePhysicsSnapshot(snap0);
  assert.deepEqual(serializePhysicsSnapshot(restored), snap0);

  const cast = sweptSphereCast([0, 2, 3], [0, 0, -6], 0.2, [a], { floorY: 0 });
  assert.equal(cast.hit, true);

  const nav = buildNavMeshFromGrid(new Uint8Array(16).fill(1), 4, 4);
  const pathRes = findNavPathAStar(nav, [0, 0], [3, 3]);
  assert.equal(pathRes.found, true);
  assert.ok(smoothNavPathFunnel(nav, pathRes.path).length >= 2);
  const flow = buildFlowField2D(new Float32Array(16).fill(1), 4, 4, 3, 3);
  assert.equal(flow.dist.length, 16);

  const orca = stepORCAAgents([
    { pos: [-1, 0, 0], vel: [1, 0, 0], prefVel: [1, 0, 0], radius: 0.3 },
    { pos: [1, 0, 0], vel: [-1, 0, 0], prefVel: [-1, 0, 0], radius: 0.3 },
  ], 1 / 60);
  assert.equal(orca.length, 2);

  const cc = createCharacterController({ pos: [0, 0, 0] });
  assert.ok(moveCharacter(cc, [0.1, 0, 0], [], 1 / 60));

  const buoy = createBuoyancyVolume({ surfaceY: 3, density: 1000 });
  assert.ok(applyBuoyancy(a, buoy, 1 / 60));

  const rope = createRopeChainXPBD([[0, 2, 0], [0, 1.5, 0], [0, 1, 0]]);
  stepRopeChain(rope, 1 / 60);
  const arc = computeBallisticArc([0, 0, 0], [10, 0, 0], 15);
  assert.equal(arc.solvable, true);

  const veh = createSpringSuspensionVehicle({ pos: [0, 1, 0] });
  const vStep = stepVehicleRaycast(veh, 1 / 60, { throttle: 1, steer: 0.1 });
  assert.equal(Number.isFinite(vStep.groundedWheels), true);

  assert.ok(applyExplosionImpulse([a, b], [0, 2, 0], 10, 5).affected >= 1);
  const trig = createTriggerVolume({ id: 't1', center: [0, 0, 0], radius: 2 });
  assert.equal(evaluateTriggers([trig], [{ id: 'e1', pos: [0, 0, 0] }]).entered.length, 1);
  assert.ok(computeImpactDamage(10, 2, 3).damage > 0);

  const tet = {
    pos: new Float32Array([0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 2, 0]),
    tets: new Uint32Array([0, 1, 2, 3]),
  };
  stepSoftBodyTetraXPBD(tet, 1 / 60, { iterations: 4, floorY: 0 });
  assert.ok(Array.from(tet.pos).every(Number.isFinite));

  // Physics XL WASM32 SIMD128 0-import parity (< 1e-5)
  const wasmBytes = await fs.readFile(path.join(REPO_ROOT, 'docs', 'vaektor-physics-xl.wasm'));
  const mod = await WebAssembly.compile(wasmBytes);
  assert.equal(WebAssembly.Module.imports(mod).length, 0);
  const xl = await loadPhysicsXl(wasmBytes);
  assert.equal(xl.backend, 'xl-simd128');
  assert.equal(xl.stats.zeroImport, true);

  const n = 256;
  const pxJ = new Float32Array(n), pyJ = new Float32Array(n), pzJ = new Float32Array(n);
  const oxJ = new Float32Array(n), oyJ = new Float32Array(n), ozJ = new Float32Array(n);
  const ax = new Float32Array(n), ay = new Float32Array(n), az = new Float32Array(n);
  const vxJ = new Float32Array(n), vyJ = new Float32Array(n), vzJ = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    pxJ[i] = Math.sin(i * 0.1) * 2; pyJ[i] = 1 + (i % 7) * 0.3; pzJ[i] = Math.cos(i * 0.1) * 2;
    oxJ[i] = pxJ[i] - 0.01; oyJ[i] = pyJ[i]; ozJ[i] = pzJ[i] + 0.01;
    ay[i] = -9.81;
    vxJ[i] = 0.2; vyJ[i] = 0.5; vzJ[i] = -0.2;
  }
  const pxW = pxJ.slice(), pyW = pyJ.slice(), pzW = pzJ.slice();
  const oxW = oxJ.slice(), oyW = oyJ.slice(), ozW = ozJ.slice();
  const vxW = vxJ.slice(), vyW = vyJ.slice(), vzW = vzJ.slice();
  const ppxJ = pxJ.slice(), ppyJ = pyJ.slice(), ppzJ = pzJ.slice();
  const ppxW = pxJ.slice(), ppyW = pyJ.slice(), ppzW = pzJ.slice();

  stepVerletBatchJS(pxJ, pyJ, pzJ, oxJ, oyJ, ozJ, ax, ay, az, n, 1 / 60, 0.99, 0);
  xl.stepVerlet(pxW, pyW, pzW, oxW, oyW, ozW, ax, ay, az, n, 1 / 60, 0.99, 0);
  stepParticleFieldJS(ppxJ, ppyJ, ppzJ, vxJ, vyJ, vzJ, n, 1 / 60, 1.5, -9.81, 0);
  xl.stepParticleField(ppxW, ppyW, ppzW, vxW, vyW, vzW, n, 1 / 60, 1.5, -9.81, 0);

  let maxErr = 0;
  for (let i = 0; i < n; i++) {
    maxErr = Math.max(
      maxErr,
      Math.abs(pxJ[i] - pxW[i]), Math.abs(pyJ[i] - pyW[i]), Math.abs(pzJ[i] - pzW[i]),
      Math.abs(ppxJ[i] - ppxW[i]), Math.abs(ppyJ[i] - ppyW[i]), Math.abs(ppzJ[i] - ppzW[i]),
    );
  }
  assert.ok(maxErr < 1e-5, `XL parity maxErr=${maxErr}`);
});

test('M2 subsystem additions: exporters, blueprints, directories, VKP1, Ed25519, swatch, meshlets, camera, particles, world, RPG', () => {
  const box = buildBoxMesh(1, 1, 1);
  const asset = { name: 'TestBox', mesh: box, bounds: { min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] } };
  assert.equal(exporterRegistry.list().length, 11);
  assert.ok(exportUSDA(asset).includes('def Xform'));
  assert.ok(exportBabylonJS(asset).includes('VertexData'));
  assert.ok(exportWebGPUWGSL(asset).includes('@vertex'));

  assert.equal(BLUEPRINT_TEMPLATES.length, 9);
  assert.ok(BLUEPRINT_TEMPLATES.includes('webgpu-compute-sim'));
  assert.ok(BLUEPRINT_TEMPLATES.includes('robotics-digital-twin'));
  assert.equal(generateSceneBlueprint({ template: 'robotics-digital-twin' }).template, 'robotics-digital-twin');

  assert.equal(SHOWCASE_DIRECTORY.length, 14);
  assert.equal(ARCADE_CATALOG.length, 10);

  const enc = encodeVkp1Replay([IDENTITY_POSE, [1, 0, 0, 0, 1, 0, 0]]);
  const hdr = inspectVkp1Header(enc.bytes);
  assert.equal(hdr.valid, true);
  assert.equal(hdr.frameCount, 2);
  assert.equal(inspectVkp1Header(new Uint8Array(4)).valid, false);

  const seed = new Uint8Array(32).fill(7);
  const signed = signAndVerifyArtifactBundle({ name: 'bundle', version: '1.0' }, seed);
  assert.equal(signed.verified, true);
  assert.equal(signed.signatureHex.length, 128);

  const swatch = generateMaterialPreviewSwatch({}, { size: 32 });
  assert.equal(swatch.width, 32);
  assert.equal(swatch.rgba.length, 32 * 32 * 4);

  const clusters = buildMeshletClusters(buildUVSphere(1, 12, 8), { maxTris: 16 });
  const cones = computeMeshletBoundingCones(buildUVSphere(1, 12, 8), clusters);
  assert.equal(cones.length, clusters.clusterCount);
  assert.equal(buildNormalConeUniforms(cones).length, cones.length * 4);
  assert.equal(cullMeshletConeCPU({ axis: [0, 0, 1], cutoff: 0.5 }, [0, 0, 5], [0, 0, 0]), true);
  assert.equal(cullMeshletConeCPU({ axis: [0, 0, 1], cutoff: 0.5 }, [0, 0, -5], [0, 0, 0]), false);

  const fov = computeDollyZoomFov(0.8, 10, 5);
  assert.ok(fov > 0.8);
  assert.equal(computeRuleOfThirdsOffset([0, 0, 0], [1, 0, 0], [0, 1, 0], 10).length, 3);

  const ps = createParticleSystem({ maxParticles: 16 });
  emitParticleBurst(ps, { origin: [0, 1, 0], count: 8 });
  assert.equal(applyCurlNoiseFieldToParticles(ps, 1 / 60, { strength: 2 }), 8);
  assert.equal(applyVortexForce(ps, [0, 0, 0], [0, 1, 0], 4, 1 / 60), 8);

  const worldSpec = createWorldSpec();
  const conn = computeWorldConnectivityMetrics(worldSpec);
  assert.equal(typeof conn.isFullyConnected, 'boolean');

  const syn1 = evaluateElementalSynergy('fire', 'ice');
  const syn2 = evaluateElementalSynergy('ICE', 'Fire');
  assert.deepEqual(syn1, syn2);
  const turn = simulateCombatTurnOrder([{ id: 'fast', speed: 20 }, { id: 'slow', speed: 10 }], 6);
  assert.equal(turn.length, 6);
  assert.equal(turn[0].actorId, 'fast');
});
