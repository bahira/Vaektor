import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import {
  IMG_TO_VAEKTOR_MODES,
  SKELETON_TYPES,
  HUMANOID_BONE_NAMES,
  WINGED_BONE_NAMES,
  MECH_BONE_NAMES,
  QUADRUPED_BONE_NAMES,
  detectHumanoidLandmarks,
  buildDualViewPBRAtlas,
  splitTurnaroundRGBA,
  sampleArticulatedPose,
  solveTwoBoneArmIK,
  groundRigStanceFoot,
  bakeClipKeyframes,
  parseMinimalGLB,
  adaptModelToVaektorRig,
  toThreeSkinnedMesh,
  generateThreeJSCode,
  generateThreeJSSkinnedCode,
  imgToVaektor,
  exportAsset,
  exportGLB,
  skinMeshDQS,
  loadHoloStackXl,
} from './index.mjs';
import { createSkeleton, evaluateRig } from './skeletal-rig.mjs';
import { parseGLB } from '../docs/vaektor-glb.mjs';
import { encodePNG } from '../scripts/image-io.mjs';

const execFileAsync = promisify(execFile);
const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

function makeAPoseHumanoid(w = 64, h = 80, { armSpread = 1.0, shoulderWidth = 1.0, backVariant = false } = {}) {
  const data = new Uint8ClampedArray(w * h * 4);
  const cx = w * 0.5;
  const setPx = (x, y, r, g, b, a = 255) => {
    const ix = Math.round(x), iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= w || iy >= h) return;
    const o = (iy * w + ix) * 4;
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = a;
  };
  const fillEllipse = (ex, ey, rx, ry, r, g, b) => {
    for (let y = Math.floor(ey - ry); y <= Math.ceil(ey + ry); y++) {
      for (let x = Math.floor(ex - rx); x <= Math.ceil(ex + rx); x++) {
        const dx = (x - ex) / Math.max(0.5, rx);
        const dy = (y - ey) / Math.max(0.5, ry);
        if (dx * dx + dy * dy <= 1.0) setPx(x, y, r, g, b);
      }
    }
  };
  const fillSeg = (x0, y0, x1, y1, rad, r, g, b) => {
    const steps = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      fillEllipse(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, rad, rad, r, g, b);
    }
  };

  const baseR = backVariant ? 56 : 70;
  const baseG = backVariant ? 62 : 76;
  const baseB = backVariant ? 72 : 86;

  // Head + neck
  fillEllipse(cx, h * 0.11, w * 0.085, h * 0.085, baseR + 12, baseG + 12, baseB + 14);
  fillSeg(cx, h * 0.17, cx, h * 0.22, w * 0.045, 48, 52, 60);
  // Torso & pelvis
  fillEllipse(cx, h * 0.30, w * 0.14 * shoulderWidth, h * 0.10, baseR + 10, baseG + 10, baseB + 12);
  fillEllipse(cx, h * 0.41, w * 0.115 * shoulderWidth, h * 0.11, baseR, baseG, baseB);
  fillEllipse(cx, h * 0.49, w * 0.12, h * 0.055, baseR - 4, baseG - 4, baseB - 4);
  // Arms clearly separated in A-pose
  const sx = w * 0.16 * shoulderWidth;
  const hx = w * 0.39 * armSpread;
  fillSeg(cx - sx, h * 0.25, cx - hx, h * 0.54, w * 0.042, baseR + 4, baseG + 6, baseB + 10);
  fillSeg(cx + sx, h * 0.25, cx + hx, h * 0.54, w * 0.042, baseR + 4, baseG + 6, baseB + 10);
  // Legs cleanly separated
  fillSeg(cx - w * 0.095, h * 0.52, cx - w * 0.12, h * 0.94, w * 0.052, baseR - 2, baseG - 2, baseB + 2);
  fillSeg(cx + w * 0.095, h * 0.52, cx + w * 0.12, h * 0.94, w * 0.052, baseR - 2, baseG - 2, baseB + 2);
  // Cyan emissive visor (front) or twin-thruster core (back)
  if (!backVariant) {
    fillEllipse(cx, h * 0.11, w * 0.045, h * 0.015, 40, 235, 255);
  } else {
    fillEllipse(cx, h * 0.30, w * 0.035, h * 0.035, 50, 220, 255);
  }
  return { width: w, height: h, data };
}

function makeMockTHREE() {
  class BufferAttribute {
    constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.needsUpdate = false; }
  }
  class BufferGeometry {
    constructor() { this.attributes = {}; this.index = null; this.disposed = false; }
    setAttribute(k, v) { this.attributes[k] = v; }
    getAttribute(k) { return this.attributes[k]; }
    setIndex(i) { this.index = i; }
    computeBoundingSphere() {}
    dispose() { this.disposed = true; }
  }
  class DataTexture {
    constructor(data, width, height, format) {
      this.data = data; this.width = width; this.height = height; this.format = format;
      this.flipY = false; this.needsUpdate = false; this.disposed = false;
    }
    dispose() { this.disposed = true; }
  }
  class MeshStandardMaterial {
    constructor(params) { this.params = params; this.userData = {}; this.disposed = false; }
    dispose() { this.disposed = true; }
  }
  class Node3D {
    constructor() {
      this.name = '';
      this.children = [];
      this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.rotation = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.quaternion = { x: 0, y: 0, z: 0, w: 1, set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; } };
    }
    add(c) { this.children.push(c); }
  }
  class Bone extends Node3D {}
  class Group extends Node3D {}
  class Skeleton {
    constructor(bones) { this.bones = bones; this.disposed = false; }
    dispose() { this.disposed = true; }
  }
  class SkinnedMesh extends Node3D {
    constructor(geom, mat) { super(); this.geometry = geom; this.material = mat; this.boundSkeleton = null; }
    bind(skel) { this.boundSkeleton = skel; }
  }
  return {
    RGBAFormat: 1023, DoubleSide: 2, SRGBColorSpace: 'srgb',
    BufferAttribute, BufferGeometry, DataTexture, MeshStandardMaterial,
    Bone, Group, Skeleton, SkinnedMesh,
  };
}

test('articulated mode is registered and detects humanoid landmarks across varied builds', () => {
  assert.ok(IMG_TO_VAEKTOR_MODES.includes('articulated'));
  assert.equal(HUMANOID_BONE_NAMES.length, 20);

  for (const cfg of [
    { w: 56, h: 76, armSpread: 0.95, shoulderWidth: 0.9 },  // slim
    { w: 64, h: 80, armSpread: 1.0, shoulderWidth: 1.0 },   // standard
    { w: 72, h: 78, armSpread: 1.05, shoulderWidth: 1.25 }, // bulky
  ]) {
    const img = makeAPoseHumanoid(cfg.w, cfg.h, cfg);
    const mask = new Uint8Array(cfg.w * cfg.h);
    for (let i = 0; i < mask.length; i++) mask[i] = img.data[i * 4 + 3] > 32 ? 1 : 0;
    const { rig, partMap, landmarks } = detectHumanoidLandmarks(mask, cfg.w, cfg.h, { srcAspect: cfg.w / cfg.h });
    assert.equal(rig.boneCount, 20);
    assert.ok(landmarks.crownY < landmarks.neckY);
    assert.ok(landmarks.neckY < landmarks.armpitY);
    assert.ok(landmarks.armpitY < landmarks.crotchY);
    assert.ok(landmarks.crotchY < landmarks.feetY);

    // Ensure all 6 anatomical body groups exist in partMap
    const seen = new Set();
    for (let i = 0; i < partMap.length; i++) if (partMap[i] > 0) seen.add(partMap[i]);
    for (const g of [1, 2, 3, 4, 5, 6]) {
      assert.ok(seen.has(g), `expected part group ${g} in partMap for build ${JSON.stringify(cfg)}`);
    }
  }
});

test('imgToVaektor articulated mode builds dual-view PBR atlas, split-seam mesh, and isolated DQS weights', () => {
  const front = makeAPoseHumanoid(64, 80, { backVariant: false });
  const back = makeAPoseHumanoid(64, 80, { backVariant: true });
  const asset = imgToVaektor(front, {
    mode: 'articulated',
    backImage: back,
    resolution: 56,
    name: 'vanguard-test',
  });

  assert.equal(asset.mode, 'articulated');
  assert.ok(asset.rig && asset.rig.boneCount === 20);
  assert.ok(asset.textures.hasBackView === true);
  assert.equal(asset.textures.width, asset.textures.tileWidth * 2);
  assert.ok(asset.textures.albedo instanceof Uint8ClampedArray);
  assert.ok(asset.textures.normal instanceof Uint8ClampedArray);
  assert.ok(asset.textures.orm instanceof Uint8ClampedArray);
  assert.ok(asset.textures.emissive instanceof Uint8ClampedArray);

  const m = asset.mesh;
  const vCount = m.positions.length / 3;
  assert.ok(vCount > 500);
  assert.ok(m.indices.length > 1000);
  assert.equal(m.joints.length, vCount * 4);
  assert.equal(m.weights.length, vCount * 4);

  // Finite positions, unit normals, split-seam UV bounds, strictly normalized weights
  let maxArmBleed = 0;
  let checkedLeftArm = 0;
  for (let v = 0; v < vCount; v++) {
    const o3 = v * 3, o2 = v * 2, o4 = v * 4;
    assert.ok(Number.isFinite(m.positions[o3]) && Number.isFinite(m.positions[o3 + 1]) && Number.isFinite(m.positions[o3 + 2]));
    const nl = Math.hypot(m.normals[o3], m.normals[o3 + 1], m.normals[o3 + 2]);
    assert.ok(Math.abs(nl - 1) < 1e-3, `normal not unit at v=${v}: ${nl}`);

    const u = m.uvs[o2];
    assert.ok(u >= 0 && u <= 1);
    const wSum = m.weights[o4] + m.weights[o4 + 1] + m.weights[o4 + 2] + m.weights[o4 + 3];
    assert.ok(Math.abs(wSum - 1.0) < 1e-4, `weights not normalized at v=${v}: ${wSum}`);

    // Verify strict anatomical isolation on left arm vertices (partLabel === 3)
    if (m.partLabels[v] === 3) {
      checkedLeftArm++;
      let badW = 0;
      for (let k = 0; k < 4; k++) {
        const bi = m.joints[o4 + k];
        const w = m.weights[o4 + k];
        // Right arm (9..12) or legs (13..18) must NEVER pull the left arm
        if ((bi >= 9 && bi <= 12) || (bi >= 13 && bi <= 18)) badW += w;
      }
      if (badW > maxArmBleed) maxArmBleed = badW;
    }
  }
  assert.ok(checkedLeftArm > 20, 'should detect leftArm vertices');
  assert.equal(maxArmBleed, 0, `cross-limb bleed must be strictly 0 with 6 isolated submeshes, got ${maxArmBleed}`);

  // Verify 6 closed body submeshes + 5 spherical joint caps
  assert.equal(m.rigMeta.submeshCount, 6);
  assert.equal(m.rigMeta.jointCapCount, 5);
  assert.ok(Array.isArray(m.submeshes));
  const ids = m.submeshes.map((s) => s.id);
  for (const name of ['head', 'torso', 'lArm', 'rArm', 'lLeg', 'rLeg', 'jointCaps']) {
    assert.ok(ids.includes(name), `missing submesh ${name}`);
  }
  const capsMeta = m.submeshes.find((s) => s.id === 'jointCaps');
  assert.equal(capsMeta.caps.length, 5);

  // Zero cross-part triangles invariant across all 6 body submeshes
  for (const sm of m.submeshes) {
    if (sm.id === 'jointCaps') continue;
    for (let t = sm.indexStart; t < sm.indexStart + sm.indexCount; t += 3) {
      const a = m.indices[t], b = m.indices[t + 1], c = m.indices[t + 2];
      assert.equal(m.partLabels[a], sm.partGroup);
      assert.equal(m.partLabels[b], sm.partGroup);
      assert.equal(m.partLabels[c], sm.partGroup);
    }
  }

  // Split-seam check: front half uses u <= 0.5, back half uses u >= 0.5
  let hasFrontU = false, hasBackU = false;
  for (let v = 0; v < vCount; v++) {
    const u = m.uvs[v * 2];
    if (u < 0.49) hasFrontU = true;
    if (u > 0.51) hasBackU = true;
  }
  assert.ok(hasFrontU && hasBackU, 'dual-view mesh must map both front and back atlas tiles');
});

test('SE(3) procedural clips (walk, combat, wave) deform limbs cleanly with zero NaN and zero armpit stretch', () => {
  const front = makeAPoseHumanoid(64, 80);
  const asset = imgToVaektor(front, { mode: 'articulated', resolution: 48 });
  const m = asset.mesh;
  const vCount = m.positions.length / 3;

  for (const clip of ['walk', 'combat', 'wave']) {
    const pose = sampleArticulatedPose(asset.rig, clip, 0.42);
    const deformed = skinMeshDQS(m.positions, m.normals, m.joints, m.weights, pose.skinDualQuats);
    let maxDisp = 0;
    for (let v = 0; v < vCount; v++) {
      const o = v * 3;
      const dx = deformed.positions[o] - m.positions[o];
      const dy = deformed.positions[o + 1] - m.positions[o + 1];
      const dz = deformed.positions[o + 2] - m.positions[o + 2];
      assert.ok(Number.isFinite(dx) && Number.isFinite(dy) && Number.isFinite(dz));
      const d = Math.hypot(dx, dy, dz);
      if (d > maxDisp) maxDisp = d;
      const nl = Math.hypot(deformed.normals[o], deformed.normals[o + 1], deformed.normals[o + 2]);
      assert.ok(Math.abs(nl - 1) < 1e-2, `deformed normal not unit at clip=${clip}, v=${v}: ${nl}`);
    }
    // Check maximum deformed triangle edge length (proves mathematically zero armpit web or finger spike!)
    let maxEdge = 0;
    for (let i = 0; i < m.indices.length; i += 3) {
      const a = m.indices[i] * 3, b = m.indices[i + 1] * 3, c = m.indices[i + 2] * 3;
      const e0 = Math.hypot(deformed.positions[a] - deformed.positions[b], deformed.positions[a + 1] - deformed.positions[b + 1], deformed.positions[a + 2] - deformed.positions[b + 2]);
      const e1 = Math.hypot(deformed.positions[b] - deformed.positions[c], deformed.positions[b + 1] - deformed.positions[c + 1], deformed.positions[b + 2] - deformed.positions[c + 2]);
      const e2 = Math.hypot(deformed.positions[c] - deformed.positions[a], deformed.positions[c + 1] - deformed.positions[a + 1], deformed.positions[c + 2] - deformed.positions[a + 2]);
      if (e0 > maxEdge) maxEdge = e0;
      if (e1 > maxEdge) maxEdge = e1;
      if (e2 > maxEdge) maxEdge = e2;
    }
    assert.ok(maxEdge < 0.16, `clip ${clip} produced stretched triangle edge: ${maxEdge.toFixed(4)}`);
    assert.ok(maxDisp > 0.12, `clip ${clip} produced insufficient limb motion: ${maxDisp}`);
  }
});

test('exportAsset glb emits rigged animated PBR glTF 2.0 that round-trips through vaektor-glb parseGLB', () => {
  const front = makeAPoseHumanoid(64, 80);
  const back = makeAPoseHumanoid(64, 80, { backVariant: true });
  const asset = imgToVaektor(front, { mode: 'articulated', backImage: back, resolution: 44, name: 'vanguard-rig' });

  const glb = exportAsset(asset, 'glb');
  assert.ok(glb instanceof Uint8Array && glb.byteLength > 20000);

  // Inspect raw glTF JSON chunk for full PBR + skin + animation compliance
  const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  const jsonLen = dv.getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLen)));
  assert.equal(gltf.skins?.length, 1);
  assert.equal(gltf.skins[0].joints.length, 20);
  assert.equal(gltf.animations?.length, 3);
  assert.ok(gltf.materials[0].pbrMetallicRoughness.baseColorTexture);
  assert.ok(gltf.materials[0].normalTexture);
  assert.ok(gltf.materials[0].pbrMetallicRoughness.metallicRoughnessTexture);
  assert.ok(gltf.materials[0].occlusionTexture);
  assert.ok(gltf.materials[0].emissiveTexture);
  assert.equal(gltf.materials[0].pbrMetallicRoughness.metallicFactor, 1.0);
  assert.equal(gltf.materials[0].pbrMetallicRoughness.roughnessFactor, 1.0);

  // Verify zero target on non-vertex/index bufferViews (glTF 2.0 §5.11)
  const prim = gltf.meshes[0].primitives[0];
  assert.ok(prim.attributes.JOINTS_0 !== undefined);
  assert.ok(prim.attributes.WEIGHTS_0 !== undefined);
  for (const img of gltf.images) assert.equal(gltf.bufferViews[img.bufferView].target, undefined);
  const ibmAcc = gltf.accessors[gltf.skins[0].inverseBindMatrices];
  assert.equal(gltf.bufferViews[ibmAcc.bufferView].target, undefined);

  // Round-trip directly through docs/vaektor-glb.mjs parseGLB()!
  const parsed = parseGLB(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength));
  assert.equal(parsed.hasSourceSkin, true);
  assert.equal(parsed.skin.numBones, 20);
  assert.ok(parsed.joints.length === parsed.vertCount * 4);
  assert.ok(parsed.weights.length === parsed.vertCount * 4);
  assert.ok(parsed.imageBytes && parsed.imageBytes.byteLength > 100);
});

test('adaptModelToVaektorRig adapts static GLB, rigged GLB, turnaround sheet, and sprite pair', () => {
  // 1. Static untrigged GLB -> auto-rigged with 20 bones!
  const boxAsset = imgToVaektor(makeAPoseHumanoid(48, 64), { mode: 'relief', resolution: 24 });
  const staticGlb = exportGLB(boxAsset.mesh, { name: 'static-hero', textures: boxAsset.textures });
  const adaptedStatic = adaptModelToVaektorRig(staticGlb, { name: 'auto-rigged' });
  assert.equal(adaptedStatic.sourceType, 'glb');
  assert.equal(adaptedStatic.rig.boneCount, 20);
  assert.equal(adaptedStatic.mesh.rigMeta.preservedSourceSkin, false);
  assert.equal(adaptedStatic.mesh.joints.length, adaptedStatic.stats.vertices * 4);

  // 2. Pre-rigged GLB -> preserves native source skin!
  const riggedAsset = imgToVaektor(makeAPoseHumanoid(48, 64), { mode: 'articulated', resolution: 36 });
  const riggedGlb = exportAsset(riggedAsset, 'glb');
  const adaptedRigged = adaptModelToVaektorRig(riggedGlb, { name: 'preserved-rig' });
  assert.equal(adaptedRigged.sourceType, 'glb');
  assert.equal(adaptedRigged.mesh.rigMeta.preservedSourceSkin, true);
  assert.equal(adaptedRigged.rig.boneCount, 20);

  // 3. Side-by-side 2-view turnaround sheet auto-split
  const front = makeAPoseHumanoid(48, 64, { backVariant: false });
  const back = makeAPoseHumanoid(48, 64, { backVariant: true });
  const sheetW = 112, sheetH = 64;
  const sheet = new Uint8ClampedArray(sheetW * sheetH * 4);
  for (let y = 0; y < sheetH; y++) {
    sheet.set(front.data.subarray(y * 48 * 4, (y + 1) * 48 * 4), y * sheetW * 4);
    sheet.set(back.data.subarray(y * 48 * 4, (y + 1) * 48 * 4), (y * sheetW + 64) * 4);
  }
  const split = splitTurnaroundRGBA({ width: sheetW, height: sheetH, data: sheet });
  assert.ok(split !== null);
  const adaptedTurnaround = adaptModelToVaektorRig({ width: sheetW, height: sheetH, data: sheet }, { resolution: 36 });
  assert.equal(adaptedTurnaround.sourceType, 'sprite-rig');
  assert.equal(adaptedTurnaround.textures.hasBackView, true);

  // 4. Baked clip keyframes helper
  const baked = bakeClipKeyframes(riggedAsset.rig, 'walk', 12);
  assert.equal(baked.boneRotations.length, 20);
  assert.ok(baked.times.length >= 10);
});

test('toThreeSkinnedMesh binds skeleton, updates bones on playClip, and three-js exporter emits SkinnedMesh snippet', () => {
  const THREE = makeMockTHREE();
  const asset = imgToVaektor(makeAPoseHumanoid(56, 72), { mode: 'articulated', resolution: 40, name: 'hero-three' });
  const node = toThreeSkinnedMesh(asset, THREE, { samplePose: sampleArticulatedPose });
  assert.equal(node.bones.length, 20);
  assert.equal(node.skinnedMesh.boundSkeleton, node.skeleton);
  assert.ok(node.skinnedMesh.geometry.getAttribute('skinIndex'));
  assert.ok(node.skinnedMesh.geometry.getAttribute('skinWeight'));
  assert.ok(node.skinnedMesh.geometry.getAttribute('uv2'));
  assert.ok(node.skinnedMesh.material.params.emissiveMap);

  node.playClip('walk', 0.25);
  const lThigh = node.boneMap.get('lThigh');
  assert.ok(Math.abs(lThigh.quaternion.x) > 0.05, 'lThigh should rotate during walk clip');
  assert.equal(node.setBoneEuler('head', 0, 0.4, 0), true);
  assert.equal(node.boneMap.get('head').rotation.y, 0.4);
  node.resetPose();
  assert.equal(lThigh.quaternion.w, 1);
  node.dispose();
  assert.equal(node.skinnedMesh.geometry.disposed, true);
  assert.equal(node.skeleton.disposed, true);

  const snippet = exportAsset(asset, 'three-js');
  assert.ok(snippet.includes('toThreeSkinnedMesh'));
  assert.ok(snippet.includes('adaptModelToVaektorRig'));
});

test('RigMesh-3D upper-thigh V-cut assigns thighs to legs and places hips above crotchY', () => {
  // Padded silhouette (lots of empty border) to verify fgH-relative ratios
  const base = makeAPoseHumanoid(64, 80);
  const padW = 96, padH = 120, ox = 16, oy = 20;
  const padded = new Uint8ClampedArray(padW * padH * 4);
  for (let y = 0; y < 80; y++) {
    padded.set(base.data.subarray(y * 64 * 4, (y + 1) * 64 * 4), ((y + oy) * padW + ox) * 4);
  }
  const mask = new Uint8Array(padW * padH);
  for (let i = 0; i < mask.length; i++) mask[i] = padded[i * 4 + 3] > 32 ? 1 : 0;
  const { landmarks, partMap } = detectHumanoidLandmarks(mask, padW, padH, { srcAspect: padW / padH });
  assert.ok(Number.isFinite(landmarks.hipY));
  assert.ok(landmarks.hipY < landmarks.crotchY, `expected hipY (${landmarks.hipY}) < crotchY (${landmarks.crotchY})`);
  assert.ok(landmarks.hipRel < landmarks.crotchRel);
  let legAboveCrotch = 0;
  const yStart = Math.ceil(landmarks.hipY * (padH - 1));
  const yEnd = Math.floor(landmarks.crotchY * (padH - 1));
  for (let y = yStart; y < yEnd; y++) {
    for (let x = 0; x < padW; x++) {
      const g = partMap[y * padW + x];
      if (g === 5 || g === 6) legAboveCrotch++;
    }
  }
  assert.ok(legAboveCrotch > 20, `expected upper-thigh pixels assigned to lLeg/rLeg above crotchY, got ${legAboveCrotch}`);

  // Verify padded silhouette works end-to-end with articulated buildPartMask
  const asset = imgToVaektor({ width: padW, height: padH, data: padded }, { mode: 'articulated', resolution: 48 });
  assert.equal(asset.mesh.rigMeta.submeshCount, 6);
  assert.equal(asset.mesh.rigMeta.jointCapCount, 5);
});

test('procedural clips are periodic, walk bends swing knee, combat slashes cross-body, and bakeClipKeyframes accepts minimal rig', () => {
  const front = makeAPoseHumanoid(64, 80);
  const asset = imgToVaektor(front, { mode: 'articulated', resolution: 36 });
  const rig = asset.rig;
  const byName = (name) => rig.skeleton.names.indexOf(name);

  for (const clip of asset.clips) {
    if (!clip.loop) continue;
    const p0 = sampleArticulatedPose(rig, clip.name, 0);
    const p1 = sampleArticulatedPose(rig, clip.name, clip.duration);
    for (let i = 0; i < p0.worldPoses.length; i++) {
      assert.ok(
        Math.abs(p0.worldPoses[i] - p1.worldPoses[i]) < 1e-3,
        `clip ${clip.name} not periodic at idx=${i}: ${p0.worldPoses[i]} vs ${p1.worldPoses[i]}`,
      );
    }
  }

  // Walk swing phase at t = 0: cos(0) = +1 -> lShin bent more than rShin
  const walkMeta = asset.clips.find((c) => c.name === 'walk');
  const walk0 = sampleArticulatedPose(rig, 'walk', 0);
  const lOff = byName('lShin') * 6;
  const rOff = byName('rShin') * 6;
  const lShinAngle = Math.hypot(walk0.twists[lOff + 3], walk0.twists[lOff + 4], walk0.twists[lOff + 5]);
  const rShinAngle = Math.hypot(walk0.twists[rOff + 3], walk0.twists[rOff + 4], walk0.twists[rOff + 5]);
  assert.ok(lShinAngle > rShinAngle + 0.1, `expected swing lShin (${lShinAngle.toFixed(3)}) > stance rShin (${rShinAngle.toFixed(3)})`);
  assert.ok(walkMeta.duration > 0.5);

  // Combat clip: rHand moves across body toward +X relative to a_pose, pelvis yaws
  const aPose = sampleArticulatedPose(rig, 'a_pose', 0);
  const rHandIdx = byName('rHand');
  const pelvisIdx = byName('pelvis');
  let maxCrossDelta = -Infinity;
  let maxPelvisYaw = 0;
  for (let k = 0; k < 24; k++) {
    const p = sampleArticulatedPose(rig, 'combat', (k / 24) * 1.25);
    const dx = p.worldPoses[rHandIdx * 7 + 4] - aPose.worldPoses[rHandIdx * 7 + 4];
    if (dx > maxCrossDelta) maxCrossDelta = dx;
    const py = Math.abs(p.twists[pelvisIdx * 6 + 4]);
    if (py > maxPelvisYaw) maxPelvisYaw = py;
  }
  assert.ok(maxCrossDelta > 0.08, `expected combat slash cross-body +X motion, got maxDelta=${maxCrossDelta}`);
  assert.ok(maxPelvisYaw > 0.04, `expected pelvis yaw during combat slash, got ${maxPelvisYaw}`);

  // bakeClipKeyframes accepts minimal { skeleton } rig and emits boneTranslations
  const baked = bakeClipKeyframes({ skeleton: rig.skeleton }, 'walk', 10);
  assert.equal(baked.boneRotations.length, rig.boneCount);
  assert.equal(baked.boneTranslations.length, rig.boneCount);
  assert.ok(baked.times.length >= 8);
});

test('parseMinimalGLB & adaptModelToVaektorRig handle root matrix, normalized UINT8 weights, out-of-order joints, IBM & data URI', () => {
  // Build a minimal valid GLB 2.0 by hand with:
  // - two mesh nodes where MeshNodeTop carries a root `matrix` (translation [0, 1, 0])
  // - normalized UNSIGNED_BYTE WEIGHTS_0
  // - out-of-order skin.joints [child, root]
  // - explicit inverseBindMatrices
  // - 1x1 PNG data: URI baseColor image
  const pos = new Float32Array([
    -0.5, 0, 0,
    0.5, 0, 0,
    0, 1, 0,
  ]);
  const uv = new Float32Array([0, 0, 1, 0, 0.5, 1]);
  const idx = new Uint16Array([0, 1, 2]);
  const joints0 = new Uint8Array([
    0, 1, 0, 0,
    1, 0, 0, 0,
    0, 1, 0, 0,
  ]);
  const weights0 = new Uint8Array([
    128, 127, 0, 0,
    255, 0, 0, 0,
    0, 255, 0, 0,
  ]);
  const ibms = new Float32Array([
    1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -1, 0, 1, // joint[0] = child
    1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1,  // joint[1] = root
  ]);
  const parts = [
    new Uint8Array(pos.buffer),
    new Uint8Array(uv.buffer),
    new Uint8Array(idx.buffer),
    joints0,
    weights0,
    new Uint8Array(ibms.buffer),
  ];
  const offsets = [];
  let cur = 0;
  const padded = [];
  for (const p of parts) {
    offsets.push({ offset: cur, length: p.byteLength });
    const pad = (4 - (p.byteLength & 3)) & 3;
    const chunk = new Uint8Array(p.byteLength + pad);
    chunk.set(p);
    padded.push(chunk);
    cur += chunk.byteLength;
  }
  const bin = new Uint8Array(cur);
  let wp = 0;
  for (const c of padded) { bin.set(c, wp); wp += c.byteLength; }

  const png1x1 = encodePNG(1, 1, new Uint8ClampedArray([20, 180, 240, 255]));
  const dataUri = `data:image/png;base64,${Buffer.from(png1x1).toString('base64')}`;
  const gltf = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0, 3] }],
    nodes: [
      { name: 'MeshNodeTop', mesh: 0, skin: 0, matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 1] },
      { name: 'pelvis', children: [2], translation: [0, 0, 0] },
      { name: 'spine', translation: [0, 1, 0] },
      { name: 'MeshNodeBase', mesh: 0, skin: 0 },
    ],
    skins: [{
      joints: [2, 1], // intentionally out-of-order: child before parent
      inverseBindMatrices: 5,
    }],
    images: [{ uri: dataUri }],
    textures: [{ source: 0 }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, roughnessFactor: 0.6, metallicFactor: 0.2 } }],
    meshes: [{
      primitives: [{
        attributes: { POSITION: 0, TEXCOORD_0: 1, JOINTS_0: 3, WEIGHTS_0: 4 },
        indices: 2,
        material: 0,
      }],
    }],
    bufferViews: offsets.map((o) => ({ buffer: 0, byteOffset: o.offset, byteLength: o.length })),
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [-0.5, 0, 0], max: [0.5, 1, 0] },
      { bufferView: 1, componentType: 5126, count: 3, type: 'VEC2' },
      { bufferView: 2, componentType: 5123, count: 3, type: 'SCALAR' },
      { bufferView: 3, componentType: 5121, count: 3, type: 'VEC4' },
      { bufferView: 4, componentType: 5121, count: 3, type: 'VEC4', normalized: true },
      { bufferView: 5, componentType: 5126, count: 2, type: 'MAT4' },
    ],
    buffers: [{ byteLength: bin.byteLength }],
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(gltf));
  const jPad = (4 - (jsonBytes.byteLength & 3)) & 3;
  const total = 12 + 8 + jsonBytes.byteLength + jPad + 8 + bin.byteLength;
  const glb = new Uint8Array(total);
  const dv = new DataView(glb.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonBytes.byteLength + jPad, true);
  dv.setUint32(16, 0x4e4f534a, true);
  glb.set(jsonBytes, 20);
  for (let i = 0; i < jPad; i++) glb[20 + jsonBytes.byteLength + i] = 0x20;
  const binOff = 20 + jsonBytes.byteLength + jPad;
  dv.setUint32(binOff, bin.byteLength, true);
  dv.setUint32(binOff + 4, 0x004e4942, true);
  glb.set(bin, binOff + 8);

  const parsed = parseMinimalGLB(glb);
  // Total Y span is [0, 2] normalized to [-1, +1]; MeshNodeTop (first 3 verts) starts at normalized y=0.0, MeshNodeBase at y=-1.0
  assert.ok(Math.abs(parsed.positions[1] - 0.0) < 1e-4, `expected MeshNodeTop y=0.0 from root matrix, got ${parsed.positions[1]}`);
  assert.ok(Math.abs(parsed.positions[3 * 3 + 1] - (-1.0)) < 1e-4, `expected MeshNodeBase y=-1.0, got ${parsed.positions[10]}`);
  // Normalized UINT8 weights sum to 1.0
  const wSum0 = parsed.weights[0] + parsed.weights[1] + parsed.weights[2] + parsed.weights[3];
  assert.ok(Math.abs(wSum0 - 1.0) < 1e-3, `expected normalized weight sum ~1, got ${wSum0}`);
  // Joints remapped topologically so pelvis (parent) is index 0, spine (child) is index 1
  assert.equal(parsed.skin.boneNames[0], 'pelvis');
  assert.equal(parsed.skin.boneNames[1], 'spine');
  assert.equal(parsed.skin.parents[0], -1);
  assert.equal(parsed.skin.parents[1], 0);
  assert.ok(parsed.rawImages?.albedo?.bytes && parsed.rawImages.albedo.bytes.length > 20);

  const adapted = adaptModelToVaektorRig(glb, { name: 'third-party' });
  assert.equal(adapted.mesh.rigMeta.preservedSourceSkin, true);
  assert.equal(adapted.rig.boneCount, 2);
});

test('exportGLB handles non-identity restPoses, multi-root skeleton (omits skin.skeleton), custom animations & rawImages', () => {
  const s = Math.SQRT1_2;
  const skel = createSkeleton([
    { name: 'rootA', parent: -1, restPose: [s, 0, s, 0, -0.3, 0, 0] },
    { name: 'rootB', parent: -1, restPose: [1, 0, 0, 0, 0.3, 0, 0] },
  ]);
  const mesh = {
    positions: new Float32Array([0, 0, 0, 0.5, 0, 0, 0, 0.5, 0]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    uvs: new Float32Array([0, 0, 1, 0, 0, 1]),
    indices: new Uint16Array([0, 1, 2]),
    joints: new Uint16Array([0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]),
    weights: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]),
  };
  const fakePng = encodePNG(1, 1, new Uint8ClampedArray([255, 10, 10, 255]));
  const glb = exportGLB(mesh, {
    name: 'multi-root',
    rig: { skeleton: skel, boneCount: 2 },
    rawImages: { albedo: { bytes: fakePng, mimeType: 'image/png' } },
    animations: {
      bob: {
        name: 'bob',
        duration: 0.5,
        times: [0, 0.5],
        boneRotations: [[1, 0, 0, 0, s, 0, s, 0], [1, 0, 0, 0, 1, 0, 0, 0]],
        boneTranslations: [[-0.3, 0, 0, -0.3, 0.2, 0], [0.3, 0, 0, 0.3, 0, 0]],
      },
    },
  });
  const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  const jsonLen = dv.getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLen)));
  assert.equal(gltf.skins[0].skeleton, undefined, 'glTF 2.0 §5.28: omit skin.skeleton on multi-root');
  assert.ok(Array.isArray(gltf.nodes[gltf.skins[0].joints[0]].rotation), 'non-identity rest rotation must be serialized');
  assert.equal(gltf.animations.length, 1);
  assert.equal(gltf.animations[0].name, 'bob');
  assert.ok(gltf.animations[0].channels.some((c) => c.target.path === 'translation'));
  assert.equal(gltf.images.length, 1);
});

test('toThreeSkinnedMesh supports Matrix4 boneInverses, multi-root attachment, rest rotations & quote-safe codegen', () => {
  const THREE = makeMockTHREE();
  class Matrix4 {
    constructor() { this.elements = new Float32Array(16); }
    fromArray(a) { this.elements.set(a); return this; }
  }
  THREE.Matrix4 = Matrix4;

  const s = Math.SQRT1_2;
  const skel = createSkeleton([
    { name: 'rootA', parent: -1, restPose: [s, 0, s, 0, -0.2, 0.1, 0] },
    { name: 'rootB', parent: -1, restPose: [1, 0, 0, 0, 0.2, 0.1, 0] },
  ]);
  const customAsset = {
    name: "Hero's Rig",
    mode: 'articulated',
    mesh: {
      positions: new Float32Array([0, 0, 0, 0.5, 0, 0, 0, 0.5, 0]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      uvs: new Float32Array([0, 0, 1, 0, 0, 1]),
      indices: new Uint16Array([0, 1, 2]),
      joints: new Uint16Array([0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]),
      weights: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]),
    },
    rig: { skeleton: skel, boneCount: 2, clips: [] },
    textures: null,
  };
  const node = toThreeSkinnedMesh(customAsset, THREE);
  assert.equal(node.group.children.length, 1, 'skinnedMesh attached to group');
  assert.equal(node.skinnedMesh.children.length, 2, '2 multi-root bones attached to skinnedMesh');
  assert.ok(Math.abs(node.bones[0].quaternion.y - s) < 1e-6);
  assert.ok(Array.isArray(node.skeleton.bones) && node.skeleton.bones.length === 2);
  node.bones[0].position.set(9, 9, 9);
  node.resetPose();
  assert.ok(Math.abs(node.bones[0].position.x - (-0.2)) < 1e-6);
  assert.ok(Math.abs(node.bones[0].quaternion.y - s) < 1e-6);

  const skinnedCode = generateThreeJSSkinnedCode(customAsset);
  const staticCode = generateThreeJSCode(customAsset);
  assert.ok(skinnedCode.includes("'Hero\\'s Rig'"), `expected quote-escaped name in skinned code:\n${skinnedCode}`);
  assert.ok(staticCode.includes("mode: 'articulated'"), `expected mode string in static code:\n${staticCode}`);
  const hostileCode = generateThreeJSCode({ name: "Hero's\nRig", mode: "bad'mode" });
  assert.ok(hostileCode.includes("mode: 'bad\\'mode'"), `expected quote-escaped mode:\n${hostileCode}`);
  assert.ok(!hostileCode.split('\n')[1].startsWith('Rig'), 'comment newline must not inject un-commented line');
});

test('articulated mode forwards per-call xlAccelerator and respects explicit null override', async () => {
  const wasmBytes = await fs.readFile(path.join(REPO_ROOT, 'docs/vaektor-xl-holostack.wasm'));
  const xl = await loadHoloStackXl(wasmBytes);
  const front = makeAPoseHumanoid(48, 64);
  const aXl = imgToVaektor(front, { mode: 'articulated', resolution: 32, xlAccelerator: xl });
  const aJs = imgToVaektor(front, { mode: 'articulated', resolution: 32, xlAccelerator: null });
  assert.equal(aXl.stats.vertices, aJs.stats.vertices);
  assert.equal(aXl.stats.triangles, aJs.stats.triangles);
  assert.equal(aXl.mesh.rigMeta.submeshCount, 6);
  assert.equal(aJs.mesh.rigMeta.submeshCount, 6);
});

test('CLI smoke test supports --back dual-view and .glb rig input', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rigmesh-cli-'));
  const cli = path.join(REPO_ROOT, 'scripts/img-to-vaektor.mjs');
  try {
    const frontPath = path.join(tmpDir, 'front.png');
    const backPath = path.join(tmpDir, 'back.png');
    const outGlb = path.join(tmpDir, 'rig.glb');
    const fImg = makeAPoseHumanoid(48, 64, { backVariant: false });
    const bImg = makeAPoseHumanoid(48, 64, { backVariant: true });
    await fs.writeFile(frontPath, encodePNG(fImg.width, fImg.height, fImg.data));
    await fs.writeFile(backPath, encodePNG(bImg.width, bImg.height, bImg.data));

    const run1 = await execFileAsync(process.execPath, [
      cli, frontPath, '--back', backPath, '--mode', 'articulated', '--resolution', '32', '--glb', outGlb, '--json',
    ]);
    const s1 = JSON.parse(run1.stdout);
    assert.equal(s1.mode, 'articulated');
    assert.equal(s1.rigMeta.boneCount, 20);
    assert.equal(s1.rigMeta.hasBackView, true);

    const run2 = await execFileAsync(process.execPath, [
      cli, outGlb, '--json',
    ]);
    const s2 = JSON.parse(run2.stdout);
    assert.equal(s2.rigMeta.preservedSourceSkin, true);
    assert.equal(s2.rigMeta.boneCount, 20);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

function makeWingedSprite(w = 80, h = 64) {
  const img = makeAPoseHumanoid(w, h, { armSpread: 0.72, shoulderWidth: 0.85 });
  const setPx = (x, y, r, g, b) => {
    const ix = Math.round(x), iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= w || iy >= h) return;
    const o = (iy * w + ix) * 4;
    img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = 255;
  };
  // Wide twin seraph wings sweeping left & right
  for (let y = Math.floor(h * 0.14); y <= Math.ceil(h * 0.62); y++) {
    const t = (y - h * 0.14) / (h * 0.48);
    const span = Math.round(w * (0.46 - 0.18 * t));
    for (let x = Math.max(1, Math.floor(w * 0.5 - span)); x < Math.floor(w * 0.30); x++) setPx(x, y, 220, 232, 248);
    for (let x = Math.ceil(w * 0.70); x <= Math.min(w - 2, Math.ceil(w * 0.5 + span)); x++) setPx(x, y, 220, 232, 248);
  }
  return img;
}

function makeQuadrupedSideSprite(w = 80, h = 56) {
  const data = new Uint8ClampedArray(w * h * 4);
  const fillEllipse = (ex, ey, rx, ry, r, g, b) => {
    for (let y = Math.floor(ey - ry); y <= Math.ceil(ey + ry); y++) {
      for (let x = Math.floor(ex - rx); x <= Math.ceil(ex + rx); x++) {
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const dx = (x - ex) / Math.max(0.5, rx);
        const dy = (y - ey) / Math.max(0.5, ry);
        if (dx * dx + dy * dy <= 1.0) {
          const o = (y * w + x) * 4;
          data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
        }
      }
    }
  };
  // Left-facing side profile: head on -X (left side of image), tail on +X (right side)
  fillEllipse(w * 0.48, h * 0.42, w * 0.24, h * 0.16, 48, 56, 70);   // torso
  fillEllipse(w * 0.20, h * 0.30, w * 0.10, h * 0.12, 62, 74, 92);   // head (-X)
  fillEllipse(w * 0.80, h * 0.38, w * 0.14, h * 0.045, 42, 48, 60);  // tail (+X)
  fillEllipse(w * 0.32, h * 0.72, w * 0.055, h * 0.20, 44, 52, 66);  // front leg
  fillEllipse(w * 0.64, h * 0.72, w * 0.060, h * 0.20, 44, 52, 66);  // back leg
  return { width: w, height: h, data };
}

test('multi-archetype rigs (winged 26b, mech 22b, quadruped 20b) satisfy counts, orientation, periodicity, and scratch parity', () => {
  assert.deepEqual([...SKELETON_TYPES], ['humanoid', 'winged', 'mech', 'quadruped']);
  assert.equal(WINGED_BONE_NAMES.length, 26);
  assert.equal(MECH_BONE_NAMES.length, 22);
  assert.equal(QUADRUPED_BONE_NAMES.length, 20);

  const cases = [
    { name: 'winged', img: makeWingedSprite(), req: 'winged', wantType: 'winged', bones: 26, parts: 8, caps: 7 },
    { name: 'mech', img: makeAPoseHumanoid(64, 80, { shoulderWidth: 1.25 }), req: 'mech', wantType: 'mech', bones: 22, parts: 8, caps: 7 },
    { name: 'quadruped', img: makeQuadrupedSideSprite(), req: 'quadruped', wantType: 'quadruped', bones: 20, parts: 7, caps: 6 },
    { name: 'quad_auto', img: makeQuadrupedSideSprite(), req: 'auto', wantType: 'quadruped', bones: 20, parts: 7, caps: 6 },
  ];

  for (const c of cases) {
    const asset = imgToVaektor(c.img, {
      mode: 'articulated',
      skeletonType: c.req,
      resolution: 40,
      splitOrmChannels: false,
      name: `test-${c.name}`,
    });
    const m = asset.mesh;
    assert.equal(m.rigMeta.skeletonType, c.wantType, c.name);
    assert.equal(m.rig.boneCount, c.bones, c.name);
    assert.equal(m.rigMeta.submeshCount, c.parts, c.name);
    assert.equal(m.rigMeta.jointCapCount, c.caps, c.name);

    // Finite vertices & normalized weights
    for (let i = 0; i < m.positions.length; i++) assert.ok(Number.isFinite(m.positions[i]));
    for (let i = 0; i < m.weights.length; i += 4) {
      const ws = m.weights[i] + m.weights[i + 1] + m.weights[i + 2] + m.weights[i + 3];
      assert.ok(Math.abs(ws - 1.0) < 1e-4);
    }

    // Quadruped proper +90 deg Y rotation: head faces +Z, tail extends toward -Z
    if (c.wantType === 'quadruped') {
      const hi = m.rig.boneNames.indexOf('head');
      const ti = m.rig.boneNames.indexOf('tail3');
      assert.ok(m.rig.restBonePos[hi * 3 + 2] > 0.25, 'quadruped head must face +Z');
      assert.ok(m.rig.restBonePos[ti * 3 + 2] < -0.25, 'quadruped tail must point -Z');
    }

    // Periodicity & zero-alloc scratch exact bit-parity across all looping clips
    const scr = { twists: new Float64Array(c.bones * 6), bonePositions: new Float32Array(c.bones * 3) };
    for (const clip of asset.clips.filter((cl) => cl.loop)) {
      const p0 = sampleArticulatedPose(m.rig, clip.name, 0);
      const pT = sampleArticulatedPose(m.rig, clip.name, clip.duration);
      const pRef = sampleArticulatedPose(m.rig, clip.name, clip.duration * 0.37);
      const pScr = sampleArticulatedPose(m.rig, clip.name, clip.duration * 0.37, {}, scr);
      for (let i = 0; i < p0.bonePositions.length; i++) {
        assert.ok(Math.abs(p0.bonePositions[i] - pT.bonePositions[i]) < 1e-5, `${c.name}/${clip.name} not periodic`);
        assert.equal(pScr.bonePositions[i], pRef.bonePositions[i], `${c.name}/${clip.name} scratch mismatch`);
      }
    }

    // GLB round-trip with baked animations for every archetype
    const glb = exportAsset(asset, 'glb', { includeAnimations: true, animationFps: 10 });
    const parsed = parseMinimalGLB(glb);
    assert.equal(parsed.hasSourceSkin, true, `${c.name} GLB must retain skin`);
    assert.equal(parsed.skin.numBones, c.bones, `${c.name} GLB bone count`);
    const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
    const jsonLen = dv.getUint32(12, true);
    const gltfJson = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLen)));
    assert.ok(gltfJson.animations?.length >= 3, `${c.name} GLB must bake idle/walk/combat animations`);
    const glbMeta = parseGLB(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength));
    assert.ok(glbMeta.positions?.length > 0, `${c.name} parseGLB round-trip`);

    // Three.js SkinnedMesh adapter compatibility
    const THREE = makeMockTHREE();
    const sm = toThreeSkinnedMesh(asset, THREE);
    assert.equal(sm.skeleton.bones.length, c.bones);
  }
});

test('CLI --skeleton supports winged and quadruped archetypes', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rigmesh-arch-cli-'));
  const cli = path.join(REPO_ROOT, 'scripts/img-to-vaektor.mjs');
  try {
    const quadPath = path.join(tmpDir, 'quad.png');
    const qImg = makeQuadrupedSideSprite();
    await fs.writeFile(quadPath, encodePNG(qImg.width, qImg.height, qImg.data));

    const rQuad = await execFileAsync(process.execPath, [
      cli, quadPath, '--mode', 'articulated', '--skeleton', 'quadruped', '--resolution', '32', '--json',
    ]);
    const sQuad = JSON.parse(rQuad.stdout);
    assert.equal(sQuad.rigMeta.skeletonType, 'quadruped');
    assert.equal(sQuad.rigMeta.boneCount, 20);
    assert.equal(sQuad.rigMeta.submeshCount, 7);

    const wingPath = path.join(tmpDir, 'wing.png');
    const wImg = makeWingedSprite();
    await fs.writeFile(wingPath, encodePNG(wImg.width, wImg.height, wImg.data));

    const rWing = await execFileAsync(process.execPath, [
      cli, wingPath, '--mode', 'articulated', '--skeleton', 'winged', '--resolution', '32', '--json',
    ]);
    const sWing = JSON.parse(rWing.stdout);
    assert.equal(sWing.rigMeta.skeletonType, 'winged');
    assert.equal(sWing.rigMeta.boneCount, 26);
    assert.equal(sWing.rigMeta.submeshCount, 8);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Lot A/B: index.d.ts covers 100% of engine exports, snippets propagate skeletonType, actor binds rigClip', async () => {
  const engineIdx = await import('./index.mjs');
  const dts = await fs.readFile(path.join(REPO_ROOT, 'engine/index.d.ts'), 'utf8');
  const missing = Object.keys(engineIdx).filter((k) => !new RegExp(`\\b${k}\\b`).test(dts));
  assert.deepEqual(missing, [], `Missing exports in engine/index.d.ts: ${missing.join(', ')}`);

  for (const skel of ['humanoid', 'winged', 'mech', 'quadruped']) {
    const fakeAsset = { name: `Test-${skel}`, mode: 'articulated', rig: { skeletonType: skel, boneCount: 20 }, options: { resolution: 64 } };
    const esm = engineIdx.generateVaektorCode(fakeAsset);
    const three = engineIdx.generateThreeJSSkinnedCode(fakeAsset);
    assert.ok(esm.includes(`skeletonType: "${skel}"`), `ESM snippet missing skeletonType for ${skel}`);
    assert.ok(three.includes(`skeletonType: '${skel}'`), `Three.js snippet missing skeletonType for ${skel}`);
  }

  const fakeRigAsset = { bounds: { min: [0, -1, 0], max: [0, 1, 0] } };
  const actor = engineIdx.createSpriteActor(fakeRigAsset, { floorY: 0, arenaRadius: 10 });
  const idleSnap = actor.step(0.016, {});
  assert.equal(idleSnap.rigClip, 'idle');
  assert.ok(Number.isFinite(idleSnap.rigTime) && idleSnap.rigTime >= 0);

  let walkSnap = idleSnap;
  for (let i = 0; i < 12; i++) walkSnap = actor.step(0.025, { moveX: 1 });
  assert.equal(walkSnap.rigClip, 'walk');
  assert.ok(walkSnap.rigTime > idleSnap.rigTime);

  const slashSnap = actor.step(0.016, { slash: true });
  assert.equal(slashSnap.rigClip, 'combat');
  assert.ok(Number.isFinite(slashSnap.rigTime));

  const arena = engineIdx.createArenaSession(fakeRigAsset, { floorY: 0, arenaRadius: 10, droneCount: 2 });
  const a0 = arena.step(0.016, {});
  assert.equal(a0.actorRigClip, 'idle');
  const a1 = arena.step(0.016, { slash: true });
  assert.equal(a1.actorRigClip, 'combat');
  arena.reset();
  assert.equal(arena.getSnapshot().actorRigClip, 'idle');
  assert.equal(arena.getSnapshot().actorRigTime, 0);
});

test('anatomical leg/body proportions stay cylindrical and bridged skirts avoid midline canyon', () => {
  // 1. Separated A-pose humanoid: verify knee, calf, and boot Z/X ratios stay cylindrical/anatomical
  const front = makeAPoseHumanoid(64, 80);
  const asset = imgToVaektor(front, { mode: 'articulated', resolution: 64 });
  const m = asset.mesh;
  const pos = m.positions;
  const pl = m.partLabels;
  const minY = asset.bounds.min[1];
  const maxY = asset.bounds.max[1];
  const H = maxY - minY;

  const measureSlice = (f0, f1, pg) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, count = 0;
    for (let v = 0; v < pos.length / 3; v++) {
      if (pl[v] !== pg) continue;
      const yf = (pos[v * 3 + 1] - minY) / H;
      if (yf < f0 || yf > f1) continue;
      const x = pos[v * 3], z = pos[v * 3 + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
      count++;
    }
    return count > 0 ? { dx: x1 - x0, dz: z1 - z0, ratio: (z1 - z0) / Math.max(1e-4, x1 - x0), count } : null;
  };

  for (const [label, f0, f1] of [['knee', 0.22, 0.28], ['calf', 0.12, 0.20], ['boot', 0.02, 0.10]]) {
    const s = measureSlice(f0, f1, 5);
    assert.ok(s && s.count > 4, `expected vertices in ${label} slice`);
    assert.ok(s.ratio >= 0.82, `expected anatomical ${label} Z/X ratio >= 0.82, got ${s.ratio.toFixed(3)} (${s.dx.toFixed(3)}x${s.dz.toFixed(3)})`);
  }
  const headSlice = measureSlice(0.84, 0.94, 1);
  assert.ok(headSlice && headSlice.count > 4, 'expected vertices in head slice');
  assert.ok(headSlice.ratio >= 0.85, `expected rounded head Z/X ratio >= 0.85, got ${headSlice.ratio.toFixed(3)} (${headSlice.dx.toFixed(3)}x${headSlice.dz.toFixed(3)})`);
  const torsoSlice = measureSlice(0.62, 0.78, 2);
  assert.ok(torsoSlice && torsoSlice.count > 4, 'expected vertices in torso slice');
  assert.ok(torsoSlice.dz / H >= 0.115, `expected athletic torso Z/H ratio >= 0.115, got ${(torsoSlice.dz / H).toFixed(3)}`);

  // 2. Bridged skirt/robe humanoid: midline Z must stay full (>= 0.70 * peakSkirtZ) and bounded (<= 0.14 * H)
  const w = 64, h = 80;
  const skirt = makeAPoseHumanoid(w, h);
  for (let y = Math.floor(h * 0.46); y <= Math.floor(h * 0.72); y++) {
    const t = (y - h * 0.46) / (h * 0.26);
    const halfSpan = Math.round(w * (0.14 + 0.10 * t));
    for (let x = Math.floor(w * 0.5 - halfSpan); x <= Math.ceil(w * 0.5 + halfSpan); x++) {
      const o = (y * w + x) * 4;
      skirt.data[o] = 225; skirt.data[o + 1] = 215; skirt.data[o + 2] = 200; skirt.data[o + 3] = 255;
    }
  }
  const sAsset = imgToVaektor(skirt, { mode: 'articulated', resolution: 64 });
  const sm = sAsset.mesh;
  const sPos = sm.positions;
  const sPl = sm.partLabels;
  const sMinY = sAsset.bounds.min[1];
  const sH = sAsset.bounds.max[1] - sMinY;
  let peakSkirtZ = 0;
  let midlineZ = 0;
  const midX = (sAsset.bounds.min[0] + sAsset.bounds.max[0]) * 0.5;
  for (let v = 0; v < sPos.length / 3; v++) {
    const pg = sPl[v];
    if (pg !== 5 && pg !== 6) continue;
    const yf = (sPos[v * 3 + 1] - sMinY) / sH;
    if (yf < 0.34 || yf > 0.46) continue;
    const az = Math.abs(sPos[v * 3 + 2]);
    if (az > peakSkirtZ) peakSkirtZ = az;
    if (Math.abs(sPos[v * 3] - midX) <= 0.04) {
      if (az > midlineZ) midlineZ = az;
    }
  }
  assert.ok(peakSkirtZ > 0.05, `expected measurable skirt Z depth, got ${peakSkirtZ}`);
  assert.ok(peakSkirtZ <= 0.14 * sH, `skirt Z must not bloat (${peakSkirtZ.toFixed(4)} > ${(0.14 * sH).toFixed(4)})`);
  assert.ok(midlineZ >= 0.70 * peakSkirtZ, `skirt midline must not carve a canyon (${midlineZ.toFixed(4)} vs peak ${peakSkirtZ.toFixed(4)})`);

  // 3. Tall pointy wizard hat silhouette: neck detection must sit strictly below the hat brim, not the tip!
  const hw = 64, hh = 80;
  const wiz = makeAPoseHumanoid(hw, hh);
  // Shift body slightly down visually by adding a tall cone + wide brim at top [y=0..0.28*hh]
  const wizData = new Uint8ClampedArray(hw * hh * 4);
  for (let y = 0; y < hh; y++) {
    const sy = Math.floor((y - hh * 0.20) / 0.80);
    if (sy >= 0 && sy < hh) {
      wizData.set(wiz.data.subarray(sy * hw * 4, (sy + 1) * hw * 4), y * hw * 4);
    }
  }
  for (let y = 2; y <= Math.floor(hh * 0.26); y++) {
    const t = (y - 2) / (hh * 0.24);
    const rad = t < 0.78 ? Math.max(1, Math.round(hw * 0.14 * (t / 0.78))) : Math.round(hw * 0.30);
    for (let x = Math.floor(hw * 0.5 - rad); x <= Math.ceil(hw * 0.5 + rad); x++) {
      const o = (y * hw + x) * 4;
      wizData[o] = 60; wizData[o + 1] = 68; wizData[o + 2] = 128; wizData[o + 3] = 255;
    }
  }
  const wMask = new Uint8Array(hw * hh);
  for (let i = 0; i < wMask.length; i++) wMask[i] = wizData[i * 4 + 3] > 32 ? 1 : 0;
  const { landmarks: wLm } = detectHumanoidLandmarks(wMask, hw, hh, { srcAspect: hw / hh });
  assert.ok(wLm.neckRel > 0.24, `expected wizard hat neckRel > 0.24 (below hat brim), got ${wLm.neckRel.toFixed(3)}`);
});

test('solveTwoBoneArmIK hits left/right 2H targets accurately and groundRigStanceFoot locks floor contact', () => {
  const img = makeAPoseHumanoid(64, 80, { armSpread: 1.0, shoulderWidth: 1.0 });
  const mask = new Uint8Array(64 * 80);
  for (let i = 0; i < mask.length; i++) mask[i] = img.data[i * 4 + 3] > 32 ? 1 : 0;
  const { rig } = detectHumanoidLandmarks(mask, 64, 80, { srcAspect: 64 / 80 });
  const sk = rig.skeleton;
  const n = rig.boneCount;
  const bwp = sk.bindWorldPoses;
  const chestY = bwp[2 * 7 + 5];
  const shW = Math.abs(bwp[6 * 7 + 4] - bwp[10 * 7 + 4]) * 0.5;
  const L1 = Math.hypot(sk.restPoses[7 * 7 + 4], sk.restPoses[7 * 7 + 5], sk.restPoses[7 * 7 + 6]);
  const L2 = Math.hypot(sk.restPoses[8 * 7 + 4], sk.restPoses[8 * 7 + 5], sk.restPoses[8 * 7 + 6]);
  const reach = (L1 + L2) * 0.72;

  const evalScratch = {
    worldPoses: new Float64Array(n * 7),
    skinPoses: new Float64Array(n * 7),
    skinDualQuats: new Float32Array(n * 8),
    deltaPoses: new Float64Array(n * 7),
    localFinal: new Float64Array(n * 7),
  };

  // 1. 2H weapon IK accuracy on both right & left hands
  const tw = sampleArticulatedPose(rig, 'idle', 0.4).twists.slice();
  const rTarget = [-shW * 0.46, chestY + 0.04, reach * 0.65];
  const lTarget = [shW * 0.14, chestY - 0.10, reach * 0.50];
  const rRes = solveTwoBoneArmIK(rig, tw, evalScratch, 'right', rTarget, [-0.62, -0.68, -0.38], 1.0);
  const lRes = solveTwoBoneArmIK(rig, tw, evalScratch, 'left', lTarget, [0.62, -0.68, -0.38], 1.0);
  assert.equal(rRes.solved, true);
  assert.equal(lRes.solved, true);

  const evAfter = evaluateRig(sk, tw, evalScratch);
  const rErr = Math.hypot(
    evAfter.worldPoses[12 * 7 + 4] - rTarget[0],
    evAfter.worldPoses[12 * 7 + 5] - rTarget[1],
    evAfter.worldPoses[12 * 7 + 6] - rTarget[2],
  );
  const lErr = Math.hypot(
    evAfter.worldPoses[8 * 7 + 4] - lTarget[0],
    evAfter.worldPoses[8 * 7 + 5] - lTarget[1],
    evAfter.worldPoses[8 * 7 + 6] - lTarget[2],
  );
  assert.ok(rErr < 0.015, `right arm IK error too high: ${rErr.toFixed(4)}`);
  assert.ok(lErr < 0.015, `left arm IK error too high: ${lErr.toFixed(4)}`);

  // Partial blend moves smoothly between FK and IK target
  const twHalf = sampleArticulatedPose(rig, 'idle', 0.4).twists.slice();
  const evBase = evaluateRig(sk, twHalf, evalScratch);
  const baseErr = Math.hypot(
    evBase.worldPoses[12 * 7 + 4] - rTarget[0],
    evBase.worldPoses[12 * 7 + 5] - rTarget[1],
    evBase.worldPoses[12 * 7 + 6] - rTarget[2],
  );
  solveTwoBoneArmIK(rig, twHalf, evalScratch, 'right', rTarget, [-0.62, -0.68, -0.38], 0.5);
  const evHalf = evaluateRig(sk, twHalf, evalScratch);
  const halfErr = Math.hypot(
    evHalf.worldPoses[12 * 7 + 4] - rTarget[0],
    evHalf.worldPoses[12 * 7 + 5] - rTarget[1],
    evHalf.worldPoses[12 * 7 + 6] - rTarget[2],
  );
  assert.ok(halfErr < baseErr && halfErr > rErr, `expected partial IK blend strictly between FK (${baseErr.toFixed(3)}) and full IK (${rErr.toFixed(3)}), got ${halfErr.toFixed(3)}`);

  // 2. Stance-foot grounding locks lowest foot cleanly across walk & combat samples
  const restMinFootY = Math.min(bwp[15 * 7 + 5], bwp[18 * 7 + 5]);
  for (const clip of ['walk', 'combat']) {
    for (let s = 0; s < 6; s++) {
      const pTw = sampleArticulatedPose(rig, clip, s * 0.19).twists.slice();
      groundRigStanceFoot(rig, pTw, evalScratch);
      const evG = evaluateRig(sk, pTw, evalScratch);
      const minFootY = Math.min(evG.worldPoses[15 * 7 + 5], evG.worldPoses[18 * 7 + 5]);
      assert.ok(Math.abs(minFootY - restMinFootY) < 0.015, `${clip}@${s}: foot drift ${Math.abs(minFootY - restMinFootY).toFixed(4)}`);
    }
  }
});

test('stepSpringBones settles smoothly without NaN and solveFootSlopeIK adapts uneven slopes', async () => {
  const { stepSpringBones, solveFootSlopeIK } = await import('./img-to-vaektor/articulated-rig.mjs');
  // 1. Spring bones respond to velocity/turn rate and settle stably
  const sp = { headPitch: 0, headPitchV: 0, headRoll: 0, headRollV: 0, capePitch: 0, capePitchV: 0, capeRoll: 0, capeRollV: 0, wingLag: 0, wingLagV: 0 };
  for (let i = 0; i < 40; i++) stepSpringBones(sp, 6.0, 4.0, 2.2, 0.016);
  assert.ok(Number.isFinite(sp.capePitch) && sp.capePitch > 0.05, `expected forward motion cape lag, got ${sp.capePitch}`);
  assert.ok(Number.isFinite(sp.capeRoll) && Math.abs(sp.capeRoll) > 0.02, `expected turning cape roll, got ${sp.capeRoll}`);
  for (let i = 0; i < 160; i++) stepSpringBones(sp, 0, 0, 0, 0.016);
  assert.ok(Math.abs(sp.capePitch) < 0.02 && Math.abs(sp.headRoll) < 0.02, `expected spring settle to rest, got ${JSON.stringify(sp)}`);

  // 2. Slope Foot IK lowers pelvis and lifts higher-side foot on asymmetric slope
  const rig = imgToVaektor(makeAPoseHumanoid(48, 64), { mode: 'articulated', resolution: 48 }).rig;
  const sk = rig.skeleton;
  const evalScratch = {};
  const tw = sampleArticulatedPose(rig, 'idle', 0).twists.slice();
  const baseEv = evaluateRig(sk, tw, evalScratch);
  const baseLeftY = baseEv.worldPoses[15 * 7 + 5];
  const baseRightY = baseEv.worldPoses[18 * 7 + 5];
  const res = solveFootSlopeIK(rig, tw, evalScratch, 0.25, -0.05, 0.0);
  assert.equal(res.applied, true);
  assert.ok(res.pelvisDrop < 0, 'expected pelvis drop for lower right foot');
  const slopeEv = evaluateRig(sk, tw, evalScratch);
  assert.ok(slopeEv.worldPoses[15 * 7 + 5] - slopeEv.worldPoses[18 * 7 + 5] > (baseLeftY - baseRightY) + 0.04, 'expected left foot lifted relative to right foot on slope');
});

test('IM081: solveTwoBoneArmIK guards quadruped and SLERPs upper arm; stepSpringBones stable at stiffness=2000 dt=0.05', async () => {
  const { stepSpringBones } = await import('./img-to-vaektor/articulated-rig.mjs');
  const img = makeAPoseHumanoid(48, 64);
  const rig = imgToVaektor(img, { mode: 'articulated', resolution: 48 }).rig;
  const n = rig.boneCount;

  // 1) quadruped guard leaves twists untouched
  const quadRig = { ...rig, skeletonType: 'quadruped' };
  const qTw = new Float64Array(n * 6).fill(0.123);
  const qOrig = qTw.slice();
  const qRes = solveTwoBoneArmIK(quadRig, qTw, {}, 'right', [0.2, 0.2, 0.2], [0, -1, 0], 1.0);
  assert.equal(qRes.solved, false);
  assert.deepEqual(qTw, qOrig);

  // 2) blend 0.5 near +/-0.95pi remains continuous via shortest-hemisphere quaternion SLERP
  const sk = rig.skeleton;
  const uIdx = 10; // right upper arm
  const uTO = uIdx * 6 + 3;
  const twPos = new Float64Array(n * 6);
  const twNeg = new Float64Array(n * 6);
  twPos[uTO + 2] = 0.95 * Math.PI;
  twNeg[uTO + 2] = -0.95 * Math.PI;
  // Target reachable upward/outward so IK target angle stays near pi
  const target = [sk.bindWorldPoses[uIdx * 7 + 4], sk.bindWorldPoses[uIdx * 7 + 5] + 0.45, sk.bindWorldPoses[uIdx * 7 + 6] + 0.1];
  solveTwoBoneArmIK(rig, twPos, {}, 'right', target, [-0.5, 0, -0.5], 0.5);
  solveTwoBoneArmIK(rig, twNeg, {}, 'right', target, [-0.5, 0, -0.5], 0.5);
  const angPos = Math.hypot(twPos[uTO], twPos[uTO + 1], twPos[uTO + 2]);
  const angNeg = Math.hypot(twNeg[uTO], twNeg[uTO + 1], twNeg[uTO + 2]);
  assert.ok(Number.isFinite(angPos) && Number.isFinite(angNeg));
  assert.ok(Math.abs(angPos - angNeg) < 0.6, `expected continuous angle magnitude near +/-0.95pi, got ${angPos.toFixed(3)} vs ${angNeg.toFixed(3)}`);

  // 3) stiff spring converges stably at stiffness=2000, dt=0.05 and obeys per-channel bounds
  const sp = { headPitch: 0, headPitchV: 0, headRoll: 0, headRollV: 0, capePitch: 0, capePitchV: 0, capeRoll: 0, capeRollV: 0, wingLag: 0, wingLagV: 0 };
  for (let i = 0; i < 60; i++) {
    stepSpringBones(sp, 40, 40, 40, 0.05, { stiffness: 2000, damping: 11.5, maxAngle: 0.42 });
    assert.ok(Math.abs(sp.headPitch) <= 0.18 + 1e-12, `headPitch exceeded 0.18: ${sp.headPitch}`);
    assert.ok(Math.abs(sp.headRoll) <= 0.22 + 1e-12, `headRoll exceeded 0.22: ${sp.headRoll}`);
    assert.ok(Math.abs(sp.wingLag) <= 0.35 + 1e-12, `wingLag exceeded 0.35: ${sp.wingLag}`);
    assert.ok(Math.abs(sp.capePitch) <= 0.42 + 1e-12, `capePitch exceeded 0.42: ${sp.capePitch}`);
  }
  const spSettle = { headPitch: 0.2, headPitchV: 0, headRoll: -0.2, headRollV: 0, capePitch: 0.35, capePitchV: 0, capeRoll: -0.35, capeRollV: 0, wingLag: 0.3, wingLagV: 0 };
  for (let i = 0; i < 20; i++) {
    stepSpringBones(spSettle, 0, 0, 0, 0.05, { stiffness: 2000, damping: 11.5, maxAngle: 0.42 });
  }
  assert.ok(Math.abs(spSettle.capePitch) < 0.02, `stiff spring failed to converge without ±maxAng oscillation: ${spSettle.capePitch}`);
});

