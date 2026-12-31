import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

import {
  IMG_TO_VAEKTOR_MODES,
  createPresetImage,
  analyzeImage,
  generatePBRMapsFromImage,
  imgToVaektor,
  exportAsset,
  computeParetoFrontier,
  computeTomographyField,
  toThreeBufferGeometry,
  toThreeMaterial,
  toThreeInstancedVoxels,
  toThreeHoloStack,
  loadHoloStackXl,
  setHoloStackAccelerator,
  getHoloStackAccelerator,
} from './img-to-vaektor.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const XL_WASM_PATH = path.join(ROOT, 'docs', 'vaektor-xl-holostack.wasm');
const XL_WGSL_PATH = path.join(ROOT, 'xl', 'vaektor_holostack.wgsl');
const XL_WGSL_DOCS_PATH = path.join(ROOT, 'docs', 'vaektor-holostack.wgsl');

function makeHumanoidSprite(w = 48, h = 64) {
  const data = new Uint8ClampedArray(w * h * 4);
  const put = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const o = (y * w + x) * 4;
    data[o] = r;
    data[o + 1] = g;
    data[o + 2] = b;
    data[o + 3] = a;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Head
      const dxH = (x - w * 0.5) / (w * 0.14);
      const dyH = (y - h * 0.16) / (h * 0.10);
      if (dxH * dxH + dyH * dyH <= 1) {
        put(x, y, 235, 200, 170);
        continue;
      }
      // Torso
      if (y >= h * 0.27 && y <= h * 0.56 && Math.abs(x - w * 0.5) <= w * 0.22) {
        const shade = Math.round(60 + (1 - Math.abs(x - w * 0.5) / (w * 0.22)) * 140);
        put(x, y, 40, shade, 230);
        continue;
      }
      // Two separated legs with a clear air gap around x = w * 0.5
      if (y > h * 0.56 && y <= h * 0.92) {
        const leftLeg = x >= w * 0.31 && x <= w * 0.43;
        const rightLeg = x >= w * 0.57 && x <= w * 0.69;
        if (leftLeg || rightLeg) {
          put(x, y, 80, 95, 130);
        }
      }
    }
  }
  return { width: w, height: h, data, name: 'synth-humanoid' };
}

function makeMockTHREE() {
  class BufferAttribute {
    constructor(array, itemSize) {
      this.array = array;
      this.itemSize = itemSize;
      this.needsUpdate = false;
    }
  }
  class BufferGeometry {
    constructor() {
      this.attributes = new Map();
      this.index = null;
      this.boundingSphere = null;
      this.disposed = false;
    }
    setAttribute(name, attr) {
      this.attributes.set(name, attr);
    }
    getAttribute(name) {
      return this.attributes.get(name);
    }
    setIndex(attr) {
      this.index = attr;
    }
    computeBoundingSphere() {
      this.boundingSphere = { radius: 1 };
    }
    dispose() {
      this.disposed = true;
    }
  }
  class BoxGeometry extends BufferGeometry {
    constructor(w, h, d) {
      super();
      this.size = [w, h, d];
    }
  }
  class DataTexture {
    constructor(data, width, height, format) {
      this.data = data;
      this.width = width;
      this.height = height;
      this.format = format;
      this.colorSpace = null;
      this.flipY = true;
      this.needsUpdate = false;
      this.disposed = false;
    }
    dispose() {
      this.disposed = true;
    }
  }
  class MeshStandardMaterial {
    constructor(params = {}) {
      this.params = params;
      this.userData = {};
      this.disposed = false;
    }
    dispose() {
      this.disposed = true;
    }
  }
  class Object3D {
    constructor() {
      this.position = {
        x: 0,
        y: 0,
        z: 0,
        set(x, y, z) {
          this.x = x;
          this.y = y;
          this.z = z;
        },
      };
      this.scale = {
        x: 1,
        y: 1,
        z: 1,
        set(x, y, z) {
          this.x = x;
          this.y = y;
          this.z = z;
        },
      };
      this.rotation = { x: 0, y: 0, z: 0 };
      this.matrix = new Float32Array(16);
    }
    updateMatrix() {
      this.matrix.fill(0);
      this.matrix[0] = this.scale.x;
      this.matrix[5] = this.scale.y;
      this.matrix[10] = this.scale.z;
      this.matrix[12] = this.position.x;
      this.matrix[13] = this.position.y;
      this.matrix[14] = this.position.z;
      this.matrix[15] = 1;
    }
  }
  class Color {
    setRGB(r, g, b) {
      this.r = r;
      this.g = g;
      this.b = b;
      return this;
    }
  }
  class Mesh extends Object3D {
    constructor(geometry, material) {
      super();
      this.geometry = geometry;
      this.material = material;
    }
  }
  class InstancedMesh extends Mesh {
    constructor(geometry, material, count) {
      super(geometry, material);
      this.count = count;
      this.matrices = Array.from({ length: count }, () => new Float32Array(16));
      this.colors = Array.from({ length: count }, () => ({ r: 0, g: 0, b: 0 }));
      this.instanceMatrix = { needsUpdate: false };
      this.instanceColor = { needsUpdate: false };
    }
    setMatrixAt(i, m) {
      this.matrices[i].set(m);
    }
    setColorAt(i, c) {
      this.colors[i] = { r: c.r, g: c.g, b: c.b };
    }
  }
  class Group extends Object3D {
    constructor() {
      super();
      this.children = [];
    }
    add(child) {
      this.children.push(child);
    }
  }
  return {
    RGBAFormat: 1023,
    SRGBColorSpace: 'srgb',
    DoubleSide: 2,
    BufferAttribute,
    BufferGeometry,
    BoxGeometry,
    DataTexture,
    MeshStandardMaterial,
    Object3D,
    Color,
    Mesh,
    InstancedMesh,
    Group,
  };
}

function assertValidMesh(mesh) {
  const vCount = mesh.positions.length / 3;
  assert.ok(vCount > 0, 'mesh must have vertices');
  assert.equal(mesh.normals.length, vCount * 3);
  assert.equal(mesh.uvs.length, vCount * 2);
  assert.equal(mesh.tangents.length, vCount * 4);
  assert.ok(mesh.indices.length > 0 && mesh.indices.length % 3 === 0);
  for (let i = 0; i < mesh.positions.length; i++) {
    assert.ok(Number.isFinite(mesh.positions[i]), `non-finite position at ${i}`);
  }
  for (let i = 0; i < mesh.normals.length; i++) {
    assert.ok(Number.isFinite(mesh.normals[i]), `non-finite normal at ${i}`);
  }
  for (let i = 0; i < mesh.uvs.length; i++) {
    assert.ok(Number.isFinite(mesh.uvs[i]), `non-finite uv at ${i}`);
  }
  for (let i = 0; i < mesh.tangents.length; i++) {
    assert.ok(Number.isFinite(mesh.tangents[i]), `non-finite tangent at ${i}`);
  }
  for (let i = 0; i < mesh.indices.length; i++) {
    assert.ok(mesh.indices[i] < vCount, `index out of range at ${i}`);
  }
}

test('HoloStack-3D modes registered in IMG_TO_VAEKTOR_MODES', () => {
  assert.ok(IMG_TO_VAEKTOR_MODES.includes('holostack'));
  assert.ok(IMG_TO_VAEKTOR_MODES.includes('voxel-tomo'));
});

test('computeTomographyField separates disjoint legs and preserves air gap', () => {
  const w = 48;
  const h = 64;
  const sprite = makeHumanoidSprite(w, h);
  const mask = new Uint8Array(w * h);
  const heightMap = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (sprite.data[i * 4 + 3] > 32) {
      mask[i] = 1;
      heightMap[i] = 0.65;
    }
  }

  const field = computeTomographyField(mask, heightMap, w, h, { depthRatio: 0.72 });
  const legY = Math.round(h * 0.75);
  const leftIdx = legY * w + Math.round(w * 0.37);
  const gapIdx = legY * w + Math.round(w * 0.50);
  const rightIdx = legY * w + Math.round(w * 0.63);

  assert.ok(field.zHalf[leftIdx] > 0, 'left leg must have positive thickness');
  assert.ok(field.zHalf[rightIdx] > 0, 'right leg must have positive thickness');
  assert.equal(field.zHalf[gapIdx], 0, 'air gap between legs must stay zero');
  assert.equal(field.runWidth[gapIdx], 0, 'air gap must have zero chord width');
  assert.ok(field.runWidth[leftIdx] < field.runWidth[Math.round(h * 0.40) * w + Math.round(w * 0.50)], 'disjoint leg chord must be narrower than torso');
  assert.ok(field.maxZ / field.halfW > 0.25, 'tomography must produce meaningful 3D depth');
});

test('holostack mode produces sealed manifold mesh with sliceT and valid GLB 2.0', () => {
  const sprite = makeHumanoidSprite(48, 64);
  const asset = imgToVaektor(sprite, { mode: 'holostack', resolution: 48, slices: 12, name: 'ronin-hs' });

  assert.equal(asset.mode, 'holostack');
  assertValidMesh(asset.mesh);
  assert.ok(asset.mesh.sliceT instanceof Float32Array);
  assert.equal(asset.mesh.sliceT.length, asset.mesh.positions.length / 3);
  for (let i = 0; i < asset.mesh.sliceT.length; i++) {
    const t = asset.mesh.sliceT[i];
    assert.ok(t >= -1.0001 && t <= 1.0001, `sliceT out of [-1, 1]: ${t}`);
  }
  assert.ok(asset.mesh.holostackMeta && asset.mesh.holostackMeta.slices === 12);

  const glb = exportAsset(asset, 'glb');
  assert.ok(glb instanceof Uint8Array && glb.byteLength > 28);
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  assert.equal(view.getUint32(0, true), 0x46546C67, 'GLB magic must be glTF');
  assert.equal(view.getUint32(4, true), 2, 'GLB version must be 2');
  const jsonLen = view.getUint32(12, true);
  assert.equal(view.getUint32(16, true), 0x4E4F534A, 'first chunk must be JSON');
  const jsonText = new TextDecoder().decode(glb.subarray(20, 20 + jsonLen));
  const parsed = JSON.parse(jsonText);
  assert.equal(parsed.asset.version, '2.0');
  assert.ok(Array.isArray(parsed.meshes) && parsed.meshes.length > 0);
});

test('voxel-tomo mode culls interior faces and emits instanced voxel payload', () => {
  const sprite = makeHumanoidSprite(48, 64);
  const asset = imgToVaektor(sprite, { mode: 'voxel-tomo', resolution: 40, name: 'ronin-vt' });

  assert.equal(asset.mode, 'voxel-tomo');
  assertValidMesh(asset.mesh);
  const vox = asset.mesh.voxels;
  assert.ok(vox && vox.count > 0);
  assert.ok(vox.rawVolumeVoxels > vox.count, '6-neighbor culling must remove interior voxels');
  assert.equal(vox.positions.length, vox.count * 3);
  assert.equal(vox.colors.length, vox.count * 3);
  assert.equal(vox.sliceT.length, vox.count);
  assert.ok(vox.voxelSize > 0);
});

test('three-adapter integrates with mock THREE (DIP) and three-js exporter', () => {
  const sprite = makeHumanoidSprite(40, 56);
  const THREE = makeMockTHREE();

  const hsAsset = imgToVaektor(sprite, { mode: 'holostack', resolution: 36, name: 'hs-adapter' });
  const geom = toThreeBufferGeometry(hsAsset, THREE);
  assert.ok(geom.getAttribute('position'));
  assert.ok(geom.getAttribute('aSliceT'));
  assert.ok(geom.index);

  const mat = toThreeMaterial(hsAsset, THREE);
  assert.equal(mat.params.side, THREE.DoubleSide);

  const hsNode = toThreeHoloStack(hsAsset, THREE, { explode: 0.25 });
  assert.equal(hsNode.group.children.length, 1);
  hsNode.setExplode(0.5);
  hsNode.update(1.5, { spin: true, breathe: true });
  assert.ok(hsNode.group.rotation.y !== 0);
  hsNode.dispose();
  assert.equal(hsNode.group.children[0].geometry.disposed, true);
  assert.equal(hsNode.group.children[0].material.disposed, true);

  const vtAsset = imgToVaektor(sprite, { mode: 'voxel-tomo', resolution: 32, name: 'vt-adapter' });
  const inst = toThreeInstancedVoxels(vtAsset, THREE, { explode: 0.1 });
  assert.equal(inst.count, vtAsset.mesh.voxels.count);
  inst.setExplode(0.4);
  assert.equal(inst.instancedMesh.instanceMatrix.needsUpdate, true);
  inst.dispose();
  assert.equal(inst.instancedMesh.geometry.disposed, true);

  const vtNode = toThreeHoloStack(vtAsset, THREE, { instanced: true });
  assert.equal(vtNode.group.children.length, 1);
  vtNode.dispose();

  const code = exportAsset(hsAsset, 'three-js');
  assert.equal(typeof code, 'string');
  assert.ok(code.includes('toThreeHoloStack'));
  assert.ok(code.includes('buildHoloStackNode'));
  assert.ok(code.includes("mode: 'holostack'"));
});

test('computeParetoFrontier handles holostack and voxel-tomo cleanly', () => {
  const sprite = makeHumanoidSprite(40, 56);
  const res = computeParetoFrontier(sprite, {
    modes: ['relief', 'extrude', 'voxel', 'holostack', 'voxel-tomo'],
    resolutions: [24, 36],
  });
  assert.ok(res.evaluatedCount === 10);
  assert.ok(Array.isArray(res.frontier) && res.frontier.length > 0);
  assert.ok(res.picks.knee && res.picks.highFidelity && res.picks.lightweight);
  for (const c of res.frontier) {
    assert.ok(c.vertices > 0 && c.triangles > 0 && c.fidelity > 0);
  }
});

function readUleb(bytes, pos) {
  let result = 0;
  let shift = 0;
  while (true) {
    const b = bytes[pos++];
    result |= (b & 0x7f) << shift;
    if ((b & 0x80) === 0) return [result, pos];
    shift += 7;
  }
}

function inspectWasm(bytes) {
  assert.equal(bytes[0], 0x00);
  assert.equal(bytes[1], 0x61);
  assert.equal(bytes[2], 0x73);
  assert.equal(bytes[3], 0x6d);
  let pos = 8;
  let imports = 0;
  let hasSimdPrefix = false;
  while (pos < bytes.length) {
    const secId = bytes[pos++];
    const [secSize, bodyStart] = readUleb(bytes, pos);
    const bodyEnd = bodyStart + secSize;
    if (secId === 2) {
      const [cnt] = readUleb(bytes, bodyStart);
      imports = cnt;
    } else if (secId === 10) {
      for (let i = bodyStart; i < bodyEnd; i++) {
        if (bytes[i] === 0xfd) {
          hasSimdPrefix = true;
          break;
        }
      }
    }
    pos = bodyEnd;
  }
  return { imports, hasSimdPrefix };
}

function refCullVoxels6(mask, zHalf, w, h, halfLayers, voxSize) {
  const n = w * h;
  const dLayers = halfLayers * 2 + 1;
  const volN = n * dLayers;
  const occ = new Uint8Array(volN);
  const faceMask = new Uint8Array(volN);
  const minZ = voxSize * 0.45;
  let rawVolumeVoxels = 0;
  for (let xy = 0; xy < n; xy++) {
    if (!mask[xy]) continue;
    const zh = zHalf[xy] > minZ ? zHalf[xy] : minZ;
    let lSpan = Math.floor(zh / voxSize + 0.5);
    if (lSpan > halfLayers) lSpan = halfLayers;
    for (let dz = -lSpan; dz <= lSpan; dz++) {
      occ[(dz + halfLayers) * n + xy] = 1;
      rawVolumeVoxels++;
    }
  }
  let surfaceVoxels = 0;
  let exposedFaces = 0;
  for (let zi = 0; zi < dLayers; zi++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = zi * n + y * w + x;
        if (!occ[idx]) continue;
        let fm = 0;
        if (zi + 1 >= dLayers || !occ[idx + n]) fm |= 1;
        if (zi === 0 || !occ[idx - n]) fm |= 2;
        if (x + 1 >= w || !occ[idx + 1]) fm |= 4;
        if (x === 0 || !occ[idx - 1]) fm |= 8;
        if (y === 0 || !occ[idx - w]) fm |= 16;
        if (y + 1 >= h || !occ[idx + w]) fm |= 32;
        if (fm) {
          faceMask[idx] = fm;
          surfaceVoxels++;
          for (let b = 0; b < 6; b++) if (fm & (1 << b)) exposedFaces++;
        }
      }
    }
  }
  return { faceMask, rawVolumeVoxels, surfaceVoxels, exposedFaces };
}

function maxByteDiff(a, b) {
  assert.equal(a.length, b.length);
  let mx = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    if (d > mx) mx = d;
  }
  return mx;
}

test('XL HoloStack WASM is 0-import SIMD128 and WGSL mirrors parallel @workgroup_size(64)', () => {
  const bytes = fs.readFileSync(XL_WASM_PATH);
  const info = inspectWasm(bytes);
  assert.equal(info.imports, 0, `expected 0 imports, got ${info.imports}`);
  assert.equal(info.hasSimdPrefix, true, 'expected SIMD128 0xFD prefix opcode');
  assert.ok(bytes.byteLength < 24576, `expected compact WASM (<24 KB), got ${bytes.byteLength} B`);

  const wgsl = fs.readFileSync(XL_WGSL_PATH, 'utf8');
  const wgslDocs = fs.readFileSync(XL_WGSL_DOCS_PATH, 'utf8');
  assert.equal(wgsl, wgslDocs, 'docs/vaektor-holostack.wgsl must mirror xl/vaektor_holostack.wgsl');
  assert.match(wgsl, /@compute @workgroup_size\(64\)/);
  assert.doesNotMatch(wgsl, /if \(_gid\.x > 0u\)/);
  for (const fn of [
    'xl_holostack_pbr_maps_u32',
    'xl_holostack_tomo_scan_f32',
    'xl_holostack_tomo_smooth_v_f32',
    'xl_holostack_voxel_fill_u32',
    'xl_holostack_voxel_cull6_u32',
  ]) {
    assert.ok(wgsl.includes(`fn ${fn}`), `missing WGSL entry point ${fn}`);
  }
});

test('XL HoloStack numerical parity vs pure JS (PBR opaque+alpha, tomography, bit-exact voxel cull6, E2E + toggle)', async () => {
  const xl = await loadHoloStackXl(fs.readFileSync(XL_WASM_PATH));
  assert.equal(xl.zeroImport, true);
  assert.equal(xl.hasSimd128, true);

  // 1. PBR opaque parity (neon-crest 128x128)
  const crest = createPresetImage('neon-crest', 128);
  const crestAn = analyzeImage(crest);
  const pbrJsOpaque = generatePBRMapsFromImage(crest, crestAn.heightMap, { xlAccelerator: null });
  const pbrXlOpaque = generatePBRMapsFromImage(crest, crestAn.heightMap, { xlAccelerator: xl });
  assert.ok(maxByteDiff(pbrJsOpaque.normal, pbrXlOpaque.normal) <= 1, 'opaque normal parity <= 1');
  assert.ok(maxByteDiff(pbrJsOpaque.orm, pbrXlOpaque.orm) <= 1, 'opaque orm parity <= 1');
  assert.ok(maxByteDiff(pbrJsOpaque.depthRGBA, pbrXlOpaque.depthRGBA) <= 1, 'opaque depth parity <= 1');

  // 2. PBR alpha cutout parity (synthetic humanoid 64x64)
  const alphaSprite = makeHumanoidSprite(64, 64);
  const alphaAn = analyzeImage(alphaSprite);
  const pbrJsAlpha = generatePBRMapsFromImage(alphaSprite, alphaAn.heightMap, { xlAccelerator: null });
  const pbrXlAlpha = generatePBRMapsFromImage(alphaSprite, alphaAn.heightMap, { xlAccelerator: xl });
  assert.ok(maxByteDiff(pbrJsAlpha.normal, pbrXlAlpha.normal) <= 1, 'alpha normal parity <= 1');
  assert.ok(maxByteDiff(pbrJsAlpha.orm, pbrXlAlpha.orm) <= 1, 'alpha orm parity <= 1');
  assert.equal(maxByteDiff(pbrJsAlpha.depthRGBA, pbrXlAlpha.depthRGBA), 0, 'alpha depth must match exactly');

  // 3. Tomography parity + disjoint leg separation
  const w = 48, h = 64;
  const sprite = makeHumanoidSprite(w, h);
  const mask = new Uint8Array(w * h);
  const hmap = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (sprite.data[i * 4 + 3] > 32) { mask[i] = 1; hmap[i] = 0.65; }
  }
  const tJs = computeTomographyField(mask, hmap, w, h, { depthRatio: 0.72, xlAccelerator: null });
  const tXl = computeTomographyField(mask, hmap, w, h, { depthRatio: 0.72, xlAccelerator: xl });
  const legY = Math.round(h * 0.75);
  assert.equal(tXl.zHalf[legY * w + Math.round(w * 0.50)], 0, 'XL air gap must stay zero');
  assert.ok(tXl.zHalf[legY * w + Math.round(w * 0.37)] > 0);
  assert.ok(tXl.zHalf[legY * w + Math.round(w * 0.63)] > 0);
  let maxTomoDiff = 0;
  for (let i = 0; i < w * h; i++) {
    const d = Math.abs(tJs.zHalf[i] - tXl.zHalf[i]);
    if (d > maxTomoDiff) maxTomoDiff = d;
  }
  assert.ok(maxTomoDiff < 0.03, `tomography maxAbsDiff too large: ${maxTomoDiff}`);

  // 4. Voxel cull6 bit-exact parity (neon-crest 44x44)
  const c44 = createPresetImage('neon-crest', 44);
  const a44 = analyzeImage(c44);
  const tf44 = computeTomographyField(a44.mask, a44.heightMap, 44, 44, { xlAccelerator: null });
  const voxSize = 2.0 / 44;
  const halfLayers = 8;
  const cJs = refCullVoxels6(a44.mask, tf44.zHalf, 44, 44, halfLayers, voxSize);
  const cXl = xl.cullVoxels6(a44.mask, tf44.zHalf, 44, 44, halfLayers, voxSize);
  assert.equal(cXl.rawVolumeVoxels, cJs.rawVolumeVoxels);
  assert.equal(cXl.surfaceVoxels, cJs.surfaceVoxels);
  assert.equal(cXl.exposedFaces, cJs.exposedFaces);
  for (let i = 0; i < cJs.faceMask.length; i++) {
    assert.equal(cXl.faceMask[i], cJs.faceMask[i], `faceMask mismatch at ${i}`);
  }

  // 5. End-to-end imgToVaektor + Three.js adapter + global toggle (restored in finally)
  const THREE = makeMockTHREE();
  try {
    setHoloStackAccelerator(xl);
    assert.equal(getHoloStackAccelerator(), xl);
    const hsAsset = imgToVaektor(sprite, { mode: 'holostack', resolution: 48, name: 'xl-hs' });
    assertValidMesh(hsAsset.mesh);
    const glb = exportAsset(hsAsset, 'glb');
    assert.equal(new DataView(glb.buffer, glb.byteOffset, glb.byteLength).getUint32(0, true), 0x46546C67);
    const node = toThreeHoloStack(hsAsset, THREE, { explode: 0.2 });
    node.setExplode(0.4);
    node.update(1.0, { spin: true, breathe: true });
    node.dispose();

    const vtAsset = imgToVaektor(sprite, { mode: 'voxel-tomo', resolution: 36, name: 'xl-vt' });
    assertValidMesh(vtAsset.mesh);
    assert.ok(vtAsset.mesh.voxels.rawVolumeVoxels > vtAsset.mesh.voxels.count);
  } finally {
    setHoloStackAccelerator(null);
    assert.equal(getHoloStackAccelerator(), null);
  }

  // 6. Real steady-state benchmark (diagnostic)
  const img256 = createPresetImage('neon-crest', 256);
  const an256 = analyzeImage(img256);
  // warmup
  generatePBRMapsFromImage(img256, an256.heightMap, { xlAccelerator: null });
  generatePBRMapsFromImage(img256, an256.heightMap, { xlAccelerator: xl });
  const t0 = performance.now();
  for (let i = 0; i < 8; i++) generatePBRMapsFromImage(img256, an256.heightMap, { xlAccelerator: null });
  const jsPbrMs = (performance.now() - t0) / 8;
  const t1 = performance.now();
  for (let i = 0; i < 8; i++) generatePBRMapsFromImage(img256, an256.heightMap, { xlAccelerator: xl });
  const xlPbrMs = (performance.now() - t1) / 8;
  console.log(`# holostack-xl PBR 256x256: xl=${xlPbrMs.toFixed(2)}ms vs js=${jsPbrMs.toFixed(2)}ms (${(jsPbrMs / xlPbrMs).toFixed(2)}x) maxTomoDiff=${maxTomoDiff.toFixed(4)}`);
  assert.ok(xlPbrMs < jsPbrMs, `expected XL PBR (${xlPbrMs.toFixed(2)}ms) < JS PBR (${jsPbrMs.toFixed(2)}ms)`);
});

test('CLI scripts/img-to-vaektor.mjs supports --mode holostack --slices 12 --xl --three --glb --json', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vaektor-hs-cli-'));
  try {
    const threePath = path.join(tmpDir, 'hero-three.mjs');
    const glbPath = path.join(tmpDir, 'hero.glb');
    const out = execFileSync(process.execPath, [
      path.join(ROOT, 'scripts', 'img-to-vaektor.mjs'),
      '--preset', 'neon-crest',
      '--mode', 'holostack',
      '--resolution', '36',
      '--slices', '12',
      '--xl',
      '--three', threePath,
      '--glb', glbPath,
      '--json',
    ], { encoding: 'utf8' });
    const parsed = JSON.parse(out);
    assert.equal(parsed.mode, 'holostack');
    assert.equal(parsed.xlSimd, true);
    assert.ok(parsed.vertices > 0 && parsed.triangles > 0);
    const threeCode = fs.readFileSync(threePath, 'utf8');
    assert.ok(threeCode.includes('toThreeHoloStack') && threeCode.includes('slices: 12'));
    const glb = fs.readFileSync(glbPath);
    assert.equal(new DataView(glb.buffer, glb.byteOffset, glb.byteLength).getUint32(0, true), 0x46546C67);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
