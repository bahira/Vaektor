import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LOOK_PRESETS,
  LOOK_PRESET_IDS,
  getLookPreset,
  analyzeFramePhotometry,
  auditSceneGrounding,
  evaluateVisualOracle,
  MAX_BODY_SHADE_CAPSULES,
  CAPSULE_BODY_SHADE_GLSL,
  fitRigCapsules,
  packCapsuleBuffer,
  evalCapsuleShadowAnalytical,
  buildQuantizedBVH,
  createHiZPyramid,
  rasterizeOccludersToHiZ,
  testAABBHiZ,
  cullBVHFrustumAndHiZ,
  buildMeshletClusters,
  cullMeshletClusters,
  packMeshletBuffersForGPU,
  buildUVSphere,
  buildBoxMesh,
  exportRaySynapseTS,
  exportAsset,
  listExporters,
  imgToVaektor,
  createPresetImage,
} from './index.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeOrthoVP(l, r, b, t, n, f) {
  return new Float32Array([
    2 / (r - l), 0, 0, 0,
    0, 2 / (t - b), 0, 0,
    0, 0, -2 / (f - n), 0,
    -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1,
  ]);
}

test('visual-oracle: 8 look presets, photometry diagnostics & grounding audit', () => {
  assert.equal(LOOK_PRESET_IDS.length, 8);
  for (const id of ['afternoon', 'golden', 'overcast', 'dusk', 'night', 'fog', 'snow', 'noon']) {
    const p = getLookPreset(id);
    assert.equal(p.id, id);
    assert.ok(Number.isFinite(p.exposure) && p.exposure > 0);
    assert.equal(p.sunColor.length, 3);
  }
  assert.throws(() => getLookPreset('invalid-look'), RangeError);

  // Black frame detection
  const black = new Uint8ClampedArray(16 * 16 * 4);
  for (let i = 3; i < black.length; i += 4) black[i] = 255;
  const rBlack = analyzeFramePhotometry(black, 16, 16);
  assert.equal(rBlack.pass, false);
  assert.ok(rBlack.codes.includes('VK-VIS-BLACK-FRAME'));

  // Blown white frame detection
  const white = new Uint8ClampedArray(16 * 16 * 4).fill(255);
  const rWhite = analyzeFramePhotometry(white, 16, 16);
  assert.equal(rWhite.pass, false);
  assert.ok(rWhite.codes.includes('VK-VIS-BLOWN-WHITE'));

  // Balanced colorful gradient frame passes
  const good = new Uint8ClampedArray(16 * 16 * 4);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const o = (y * 16 + x) * 4;
      good[o] = x * 15 + 10;
      good[o + 1] = y * 12 + 25;
      good[o + 2] = 180 - x * 6;
      good[o + 3] = 255;
    }
  }
  const rGood = analyzeFramePhotometry(good, 16, 16);
  assert.equal(rGood.pass, true);
  assert.equal(rGood.codes.length, 0);

  // Grounding audit
  const gAudit = auditSceneGrounding([
    { id: 'ok', x: 0, z: 0, minY: -0.02, maxY: 1.0 },
    { id: 'float', x: 2, z: 0, minY: 0.45, maxY: 1.45 },
    { id: 'sink', x: -2, z: 0, minY: -0.9, maxY: 0.1 },
  ], 0);
  assert.equal(gAudit.pass, false);
  assert.equal(gAudit.groundedCount, 1);
  assert.equal(gAudit.floating.length, 1);
  assert.equal(gAudit.sunken.length, 1);
  assert.ok(gAudit.codes.includes('VK-GEO-FLOATING'));
  assert.ok(gAudit.codes.includes('VK-GEO-SUNKEN'));

  const combined = evaluateVisualOracle({
    rgba: good,
    width: 16,
    height: 16,
    items: [{ id: 'rock', x: 0, z: 0, minY: -0.01, maxY: 0.8 }],
    groundY: () => 0,
  });
  assert.equal(combined.ok, true);
});

test('render-passes: capsule body shade fit, pack & analytical occlusion', () => {
  assert.equal(MAX_BODY_SHADE_CAPSULES, 16);
  assert.ok(CAPSULE_BODY_SHADE_GLSL.includes('vaektorCapsuleShadow'));

  const caps = fitRigCapsules([
    { min: [-0.5, 0, -0.5], max: [0.5, 2.5, 0.5] },
  ]);
  assert.equal(caps.length, 1);
  const packed = packCapsuleBuffer(caps);
  assert.equal(packed.count, 1);
  assert.equal(packed.capA.length, 64);
  assert.equal(packed.capB.length, 64);

  // Point on ground directly behind capsule wrt +X/+Y light should be strongly shaded
  const shaded = evalCapsuleShadowAnalytical([-0.7, 0.0, 0.0], [1, 1, 0], caps, { strength: 0.85 });
  const lit = evalCapsuleShadowAnalytical([2.5, 0.0, 0.0], [1, 1, 0], caps, { strength: 0.85 });
  assert.ok(shaded < 0.55, `Expected shaded < 0.55, got ${shaded}`);
  assert.equal(lit, 1.0);

  // Skeleton rig input
  const rigCaps = fitRigCapsules({
    boneNames: ['root', 'spine', 'head'],
    parents: [-1, 0, 1],
    bonePositions: new Float32Array([0, 0, 0, 0, 1.0, 0, 0, 1.6, 0]),
  });
  assert.equal(rigCaps.length, 2);
});

test('frustum-cull Hi-Z: occludes boxes behind solid wall with 0 false occlusion', () => {
  const vp = makeOrthoVP(-5, 5, -5, 5, 1, 20);
  const hiZ = createHiZPyramid(64, 64);
  // Big solid wall spanning [-3..3, -3..3] at z = -4..-5 (near camera)
  rasterizeOccludersToHiZ(hiZ, [
    { min: [-3, -3, -5], max: [3, 3, -4] },
  ], vp);

  // Box strictly in front of wall (z = -2..-3): MUST NOT be occluded
  assert.equal(testAABBHiZ(hiZ, [-0.5, -0.5, -3], [0.5, 0.5, -2], vp), false);
  // Box strictly behind wall (z = -12..-14): MUST be occluded
  assert.equal(testAABBHiZ(hiZ, [-0.5, -0.5, -14], [0.5, 0.5, -12], vp), true);
  // Box to the side (x = 3.5..4.5): MUST NOT be occluded
  assert.equal(testAABBHiZ(hiZ, [3.5, -0.5, -14], [4.5, 0.5, -12], vp), false);

  const bvh = buildQuantizedBVH([
    { min: [-0.5, -0.5, -3], max: [0.5, 0.5, -2] },   // 0 front
    { min: [-0.5, -0.5, -14], max: [0.5, 0.5, -12] }, // 1 occluded behind wall
    { min: [3.5, -0.5, -14], max: [4.5, 0.5, -12] },  // 2 side visible
    { min: [9.0, 9.0, -5], max: [10.0, 10.0, -4] },   // 3 frustum culled
  ], { leafSize: 1 });
  const res = cullBVHFrustumAndHiZ(bvh, vp, hiZ);
  const vis = Array.from(res.visibleIndices).sort((a, b) => a - b);
  assert.deepEqual(vis, [0, 2]);
  assert.ok(res.occlusionCulledNodes >= 1);
  assert.ok(res.frustumCulledNodes >= 1);
});

test('meshlet-clusters & WGSL compute: spatial clustering, normal-cone culling & buffer packing', async () => {
  const sphere = buildUVSphere(1.5, 24, 16);
  const ms = buildMeshletClusters(sphere, { maxTris: 32 });
  assert.ok(ms.clusterCount >= 10);
  assert.equal(ms.totalTris, sphere.indices.length / 3);
  assert.equal(ms.clusterIndices.length, sphere.indices.length);

  const vp = makeOrthoVP(-3, 3, -3, 3, 0.5, 20);
  const cull = cullMeshletClusters(ms, vp, [0, 0, 5], null, { backfaceCull: true });
  assert.ok(cull.visibleCount > 0 && cull.visibleCount < ms.clusterCount);
  assert.ok(cull.coneCulled > 0, `Expected cone-culled backfacing clusters on sphere, got ${cull.coneCulled}`);

  const packed = packMeshletBuffersForGPU(ms);
  assert.equal(packed.count, ms.clusterCount);
  assert.equal(packed.boundsAndCones.length, ms.clusterCount * 8);
  assert.equal(packed.drawArgs.length, ms.clusterCount * 4);

  const wgsl = await fs.readFile(path.join(REPO_ROOT, 'docs', 'vaektor-webgpu-meshlets.wgsl'), 'utf8');
  assert.ok(wgsl.includes('@compute @workgroup_size(64)'));
  assert.ok(wgsl.includes('fn cull_meshlets'));
});

test('exportRaySynapseTS & exporter registry integration', () => {
  const rsEntry = listExporters().find((e) => e.id === 'raysynapse');
  assert.ok(rsEntry, 'raysynapse exporter must be registered');
  assert.equal(rsEntry.extension, '.ts');

  const img = createPresetImage('neon-crest', 24);
  const asset = imgToVaektor(img, { mode: 'extrude', resolution: 12, name: 'Crest Scan' });
  const ts1 = exportRaySynapseTS(asset, { look: 'dusk' });
  const ts2 = exportAsset(asset, 'raysynapse', { look: 'golden' });
  assert.ok(ts1.includes('export const VAEKTOR_ASSET_MANIFEST'));
  assert.ok(ts1.includes('look: "dusk"'));
  assert.ok(ts2.includes('look: "golden"'));
  assert.ok(!/\bNaN\b/.test(ts1));
  assert.ok(!/\bundefined\b/.test(ts1));

  // Works on raw box mesh too
  const box = buildBoxMesh(1, 2, 1);
  const tsBox = exportRaySynapseTS({ mesh: box, name: 'Monolith' }, { look: 'night' });
  assert.ok(tsBox.includes('bodyShadeCapsule: {'));
});
