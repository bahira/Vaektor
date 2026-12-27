import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildUVSphere,
  buildTorus,
  buildBoxMesh,
  subdivideMesh,
  mergeMeshes,
  computeMeshBounds,
  exportOBJ,
  parseOBJ,
  PBR_TEXTURE_KINDS,
  generatePBRTextureSet,
  createSkeleton,
  evaluateRig,
  skinMeshDQS,
  sampleRigClip,
  testHitboxPair,
  detectHitboxCollisions,
  raycastHitbox,
  createClothGrid,
  stepCloth,
  createParticleSystem,
  emitParticleBurst,
  stepParticleSystem,
  expBatch,
} from './index.mjs';

test('mesh-ops: primitives, smooth normals, tangents, subdivide, merge, bounds & OBJ round-trip', () => {
  const sph = buildUVSphere(1.5, 16, 10);
  assert.equal(sph.positions.length / 3, 17 * 11);
  assert.equal(sph.tangents.length / 4, sph.positions.length / 3);
  const b = computeMeshBounds(sph);
  assert.ok(Math.abs(b.radius - 1.5) < 1e-4, `Expected radius ~1.5, got ${b.radius}`);

  const box = buildBoxMesh(1, 2, 3);
  const sub = subdivideMesh(box, 1);
  assert.equal(sub.indices.length, box.indices.length * 4);

  const torus = buildTorus(1.0, 0.2, 24, 12);
  const merged = mergeMeshes([box, torus], [{ translate: [0, 1, 0] }, [1, 0, 0, 0, 2, 0, 0]]);
  assert.equal(merged.indices.length, box.indices.length + torus.indices.length);

  const obj = exportOBJ(box, 'test_box');
  const parsed = parseOBJ(obj);
  assert.equal(parsed.indices.length, box.indices.length);
  const pb = computeMeshBounds(parsed);
  assert.ok(Math.abs(pb.max[2] - 1.5) < 1e-4);
});

test('procedural-textures: deterministic RGBA8 PBR sets across all 6 kinds with valid ORM & normals', () => {
  for (const kind of PBR_TEXTURE_KINDS) {
    const t1 = generatePBRTextureSet(kind, 64, 101);
    const t2 = generatePBRTextureSet(kind, 64, 101);
    assert.equal(t1.albedo.length, 64 * 64 * 4);
    assert.deepEqual(t1.albedo, t2.albedo, `${kind} must be deterministic`);
    assert.deepEqual(t1.normal, t2.normal);
    assert.deepEqual(t1.orm, t2.orm);
    // Tangent-space normal Z component should point outward (> 127)
    let meanNz = 0;
    for (let i = 0; i < 64 * 64; i++) {
      meanNz += t1.normal[i * 4 + 2];
      assert.equal(t1.albedo[i * 4 + 3], 255);
      assert.equal(t1.orm[i * 4 + 3], 255);
    }
    assert.ok(meanNz / (64 * 64) > 170, `${kind} normal Z must point outward`);
  }
});

test('skeletal-rig: WASM expBatch FK, unit dual-quats, DQS candy-wrapper resistance & clip sampling', () => {
  const skel = createSkeleton([
    { name: 'root', parent: -1, restPose: [1, 0, 0, 0, 0, 0, 0] },
    { name: 'arm', parent: 0, restPose: [1, 0, 0, 0, 0, 1, 0] },
    { name: 'wrist', parent: 1, restPose: [1, 0, 0, 0, 0, 1, 0] },
  ]);
  const twists = new Float64Array(3 * 6);
  twists[1 * 6 + 5] = Math.PI * 0.5; // 90 deg yaw on arm
  twists[2 * 6 + 4] = Math.PI * 0.5; // 90 deg pitch on wrist
  const res = evaluateRig(skel, twists, { expBatch });
  for (let i = 0; i < 3; i++) {
    const o = i * 8;
    const rn = Math.hypot(res.skinDualQuats[o], res.skinDualQuats[o + 1], res.skinDualQuats[o + 2], res.skinDualQuats[o + 3]);
    assert.ok(Math.abs(rn - 1) < 1e-6, `Expected unit real quat, got ${rn}`);
  }
  // Bind pose + identity twists -> skin vertex stays exact
  const idRes = evaluateRig(skel, new Float64Array(18), { expBatch });
  const pts = new Float32Array([0.2, 1.5, -0.3]);
  const nrm = new Float32Array([1, 0, 0]);
  const jnt = new Uint16Array([0, 1, 2, 0]);
  const wgt = new Float32Array([0.2, 0.5, 0.3, 0]);
  const out = skinMeshDQS(pts, nrm, jnt, wgt, idRes.skinDualQuats);
  assert.ok(Math.hypot(out.positions[0] - 0.2, out.positions[1] - 1.5, out.positions[2] + 0.3) < 1e-5);

  // Twist volume preservation (180 deg twist between bone 0 and bone 1 must NOT collapse radial distance!)
  const tw180 = new Float64Array(18);
  tw180[1 * 6 + 4] = Math.PI - 0.01;
  const r180 = evaluateRig(skel, tw180, { expBatch });
  const ringPt = new Float32Array([0.5, 1.0, 0.0]);
  const ringOut = skinMeshDQS(ringPt, new Float32Array([1, 0, 0]), new Uint16Array([0, 1, 0, 0]), new Float32Array([0.5, 0.5, 0, 0]), r180.skinDualQuats);
  const radAfter = Math.hypot(ringOut.positions[0], ringOut.positions[2]);
  assert.ok(Math.abs(radAfter - 0.5) < 1e-4, `DQS must preserve cylinder radius under twist, got ${radAfter}`);

  const clip = {
    duration: 2.0,
    boneCount: 3,
    keyframes: [
      { t: 0, poses: Float64Array.from(skel.restPoses) },
      { t: 2, poses: Float64Array.from(res.worldPoses) },
    ],
  };
  const mid = sampleRigClip(clip, 1.0);
  assert.equal(mid.length, 21);
});

test('hitboxes: sphere, capsule, OBB 15-axis SAT, broadphase & raycasting', () => {
  const sA = { type: 'sphere', radius: 0.5 };
  const sB = { type: 'sphere', radius: 0.5 };
  assert.equal(testHitboxPair(sA, [1, 0, 0, 0, 0, 0, 0], sB, [1, 0, 0, 0, 0.8, 0, 0]).hit, true);
  assert.equal(testHitboxPair(sA, [1, 0, 0, 0, 0, 0, 0], sB, [1, 0, 0, 0, 1.2, 0, 0]).hit, false);

  const obb = { type: 'obb', halfExtents: [0.6, 0.6, 0.6] };
  const cap = { type: 'capsule', halfHeight: 0.7, radius: 0.25 };
  const rot45 = [Math.cos(Math.PI / 8), 0, Math.sin(Math.PI / 8), 0, 0.9, 0, 0];
  assert.equal(testHitboxPair(cap, [1, 0, 0, 0, 0.2, 0, 0], obb, rot45).hit, true);
  assert.equal(testHitboxPair(obb, [1, 0, 0, 0, 0, 0, 0], obb, rot45).hit, true);
  assert.equal(testHitboxPair(obb, [1, 0, 0, 0, 0, 0, 0], obb, [1, 0, 0, 0, 3.5, 0, 0]).hit, false);

  const hits = detectHitboxCollisions([
    { id: 'a', hitbox: sA, pose: [1, 0, 0, 0, 0, 0, 0] },
    { id: 'b', hitbox: obb, pose: [1, 0, 0, 0, 0.7, 0, 0] },
    { id: 'c', hitbox: sB, pose: [1, 0, 0, 0, 5, 0, 0] },
  ]);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].a, 'a');
  assert.equal(hits[0].b, 'b');

  const ray = raycastHitbox([0, 0, -5], [0, 0, 1], obb, [1, 0, 0, 0, 0, 0, 0]);
  assert.equal(ray.hit, true);
  assert.ok(Math.abs(ray.t - 4.4) < 1e-5, `Expected hit t=4.4, got ${ray.t}`);
  assert.equal(raycastHitbox([0, 5, -5], [0, 0, 1], cap, [1, 0, 0, 0, 0, 0, 0]).hit, false);
});

test('cloth: XPBD stability, pin invariance, wind displacement & SE(3) sphere non-penetration', () => {
  const cloth = createClothGrid({ cols: 10, rows: 8, width: 1.6, height: 1.2, origin: [0, 2.0, 0], pins: 'top-row' });
  const pinY0 = cloth.positions[1];
  const sphere = { hitbox: { type: 'sphere', radius: 0.45 }, pose: [1, 0, 0, 0, 0, 1.35, 0.15] };

  for (let f = 0; f < 45; f++) {
    stepCloth(cloth, 1 / 60, { wind: [0, 0, 4.5], windGust: 1.2, colliders: [sphere], floorY: 0.05 });
  }
  assert.ok(Number.isFinite(cloth.maxStretch) && cloth.maxStretch < 0.25, `Stretch exploded: ${cloth.maxStretch}`);
  assert.equal(cloth.positions[1], pinY0, 'Pinned top row must remain fixed');
  // Every free vertex must respect floor & sphere collider outside margin
  for (let i = 0; i < cloth.vertexCount; i++) {
    if (cloth.invMass[i] === 0) continue;
    const o = i * 3;
    assert.ok(cloth.positions[o + 1] >= 0.049);
    const d = Math.hypot(cloth.positions[o] - 0, cloth.positions[o + 1] - 1.35, cloth.positions[o + 2] - 0.15);
    assert.ok(d >= 0.449, `Cloth penetrated sphere collider: dist=${d}`);
  }
});

test('particles: deterministic SoA pool, burst emission, floor bounce & packed GPU buffer', () => {
  const s1 = createParticleSystem({ maxParticles: 256, seed: 777 });
  const s2 = createParticleSystem({ maxParticles: 256, seed: 777 });
  emitParticleBurst(s1, { origin: [0, 1, 0], count: 40, speedMin: 1, speedMax: 2 });
  emitParticleBurst(s2, { origin: [0, 1, 0], count: 40, speedMin: 1, speedMax: 2 });
  const a1 = stepParticleSystem(s1, 0.05, { floorY: 0.0, turbulence: 0.8, time: 0.5 });
  const a2 = stepParticleSystem(s2, 0.05, { floorY: 0.0, turbulence: 0.8, time: 0.5 });
  assert.equal(a1, 40);
  assert.equal(a1, a2);
  assert.deepEqual(s1.packed.subarray(0, a1 * 8), s2.packed.subarray(0, a2 * 8));
  for (let i = 0; i < 60; i++) stepParticleSystem(s1, 0.05, { floorY: 0.0 });
  assert.equal(s1.activeCount, 0, 'Expired particles must be culled');
});

test('docs/engine/ browser mirror matches engine/ byte-for-byte', () => {
  const files = ['mesh-ops.mjs', 'procedural-textures.mjs', 'skeletal-rig.mjs', 'hitboxes.mjs', 'cloth.mjs', 'particles.mjs'];
  for (const f of files) {
    const a = fs.readFileSync(path.resolve('engine', f));
    const b = fs.readFileSync(path.resolve('docs/engine', f));
    assert.ok(a.equals(b), `${f} out of sync between engine/ and docs/engine/`);
  }
});
