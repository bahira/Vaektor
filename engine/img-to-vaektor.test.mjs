import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import {
  IMG_TO_VAEKTOR_MODES,
  IMG_TO_VAEKTOR_PRESETS,
  createPresetImage,
  analyzeImage,
  generatePBRMapsFromImage,
  imgToVaektor,
  exportGLB,
  exportOBJFromAsset,
  generateVaektorCode,
  generateVaektorHTML,
  encodePNGIsomorphic,
  createImgToVaektorPipeline,
  meshStrategyRegistry,
  exporterRegistry,
  presetRegistry,
  exportAsset,
  isParetoDominated,
  filterParetoFrontier,
  computeParetoFrontier,
  selectParetoOptimal,
  createSpriteActor,
  createArenaSession,
} from './img-to-vaektor.mjs';
import { parseGLB } from '../docs/vaektor-glb.mjs';
import {
  encodePNG,
  decodePNG,
  decodePPM,
  decodeBMP,
  decodeBase64ImageRGBA,
  loadImageRGBA,
  registerImageDecoder,
  unregisterImageDecoder,
  listImageDecoders,
} from '../scripts/image-io.mjs';

const execFileAsync = promisify(execFile);
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function buildCustomPng(width, height, bitDepth, colorType, rawScanlines, plte = null, trns = null) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = bitDepth;
  ihdr[9] = colorType;
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const chunks = [sig, makePngChunk('IHDR', ihdr)];
  if (plte) chunks.push(makePngChunk('PLTE', plte));
  if (trns) chunks.push(makePngChunk('tRNS', trns));
  chunks.push(makePngChunk('IDAT', zlib.deflateSync(rawScanlines)));
  chunks.push(makePngChunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(chunks);
}

test('img-to-vaektor: all 4 presets x all 5 modes produce finite, valid PBR meshes & SE(3) turntables', () => {
  for (const preset of IMG_TO_VAEKTOR_PRESETS) {
    const img = createPresetImage(preset, 64);
    assert.equal(img.width, 64);
    assert.equal(img.height, 64);
    assert.equal(img.data.length, 64 * 64 * 4);

    for (const mode of IMG_TO_VAEKTOR_MODES) {
      const asset = imgToVaektor(img, { mode, resolution: 24, name: `${preset}-${mode}` });
      const { mesh, stats, bounds, analysis, turntablePoses } = asset;

      assert.ok(stats.vertices > 0, `${preset}/${mode} should have vertices`);
      assert.ok(stats.triangles > 0, `${preset}/${mode} should have triangles`);
      assert.equal(mesh.positions.length, stats.vertices * 3);
      assert.equal(mesh.normals.length, stats.vertices * 3);
      assert.equal(mesh.uvs.length, stats.vertices * 2);
      assert.equal(mesh.tangents.length, stats.vertices * 4);
      assert.equal(mesh.colors.length, stats.vertices * 3);
      assert.equal(mesh.indices.length, stats.triangles * 3);

      for (let i = 0; i < mesh.positions.length; i += 3) {
        assert.ok(Number.isFinite(mesh.positions[i]), `${preset}/${mode} non-finite x`);
        assert.ok(Number.isFinite(mesh.positions[i + 1]), `${preset}/${mode} non-finite y`);
        assert.ok(Number.isFinite(mesh.positions[i + 2]), `${preset}/${mode} non-finite z`);
        const nl = Math.hypot(mesh.normals[i], mesh.normals[i + 1], mesh.normals[i + 2]);
        assert.ok(Math.abs(nl - 1) < 1e-3, `${preset}/${mode} non-unit normal ${nl}`);
      }
      for (let i = 0; i < mesh.indices.length; i++) {
        assert.ok(mesh.indices[i] < stats.vertices, `${preset}/${mode} index out of range`);
      }

      assert.ok(Number.isFinite(bounds.radius) && bounds.radius > 0.2);
      assert.ok(analysis.palette.length >= 1 && analysis.palette.length <= 5);
      assert.ok(analysis.palette.every((c) => /^#[0-9a-f]{6}$/.test(c)));
      assert.equal(turntablePoses.length, 8);
      for (const p of turntablePoses) {
        assert.equal(p.length, 7);
        assert.ok(Math.abs(Math.hypot(p[0], p[1], p[2], p[3]) - 1) < 1e-6);
      }
    }
  }
});

test('img-to-vaektor: PBR maps (albedo/normal/orm/depth) are valid and normal-map Y sign matches top-down UV', () => {
  const img = createPresetImage('volcanic-island', 48);
  const ana = analyzeImage(img, { segmentBackground: false });
  const maps = generatePBRMapsFromImage(img, ana.heightMap, { normalStrength: 3.0 });

  assert.equal(maps.width, 48);
  assert.equal(maps.height, 48);
  const expectedLen = 48 * 48 * 4;
  assert.equal(maps.albedo.length, expectedLen);
  assert.equal(maps.normal.length, expectedLen);
  assert.equal(maps.orm.length, expectedLen);
  assert.equal(maps.depthRGBA.length, expectedLen);

  for (let i = 0; i < expectedLen; i += 4) {
    assert.ok(maps.normal[i + 2] >= 128, 'tangent-space normal Z must point outward');
    assert.ok(maps.orm[i + 1] >= 25 && maps.orm[i + 1] <= 245, 'roughness channel in PBR bounds');
    assert.equal(maps.normal[i + 3], 255);
  }

  // Vertical ramp: higher at top (y=0), lower at bottom (y=h-1) => uphill slope points +Y (G > 128)
  const w = 16;
  const h = 16;
  const rampData = new Uint8ClampedArray(w * h * 4);
  const heightMap = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const hv = 1 - y / (h - 1);
    const v = Math.round(hv * 255);
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      heightMap[p] = hv;
      rampData[p * 4] = v;
      rampData[p * 4 + 1] = v;
      rampData[p * 4 + 2] = v;
      rampData[p * 4 + 3] = 255;
    }
  }
  const rampMaps = generatePBRMapsFromImage({ width: w, height: h, data: rampData }, heightMap, { normalStrength: 3.0 });
  const midIdx = (8 * w + 8) * 4;
  assert.ok(rampMaps.normal[midIdx + 1] > 128, `expected interior normalG > 128 for uphill top ramp, got ${rampMaps.normal[midIdx + 1]}`);
  assert.ok(Math.abs(rampMaps.normal[midIdx] - 128) <= 2, `expected neutral normalR ~128, got ${rampMaps.normal[midIdx]}`);
});

test('img-to-vaektor: edge-case images (1x1, 1x64, 4:1 aspect, all-transparent, sparse alpha, flat solid)', () => {
  // 1x1
  const px1 = { width: 1, height: 1, data: new Uint8ClampedArray([255, 100, 40, 255]) };
  const a1 = imgToVaektor(px1, { mode: 'relief', resolution: 12, segmentBackground: false });
  assert.ok(a1.stats.vertices > 0 && Number.isFinite(a1.bounds.radius));

  // 1x64 strip
  const strip = new Uint8ClampedArray(64 * 4);
  for (let i = 0; i < 64; i++) {
    strip[i * 4] = 80; strip[i * 4 + 1] = i * 4; strip[i * 4 + 2] = 220; strip[i * 4 + 3] = 255;
  }
  const aStrip = imgToVaektor({ width: 1, height: 64, data: strip }, { mode: 'relief', resolution: 16, segmentBackground: false });
  assert.ok(aStrip.stats.vertices > 0 && Number.isFinite(aStrip.bounds.radius));

  // 4:1 aspect preserved in bounds
  const wideW = 128, wideH = 32;
  const wideData = new Uint8ClampedArray(wideW * wideH * 4);
  for (let i = 0; i < wideW * wideH; i++) {
    wideData[i * 4] = 240; wideData[i * 4 + 1] = 120; wideData[i * 4 + 2] = 50; wideData[i * 4 + 3] = 255;
  }
  const aWide = imgToVaektor({ width: wideW, height: wideH, data: wideData }, { mode: 'pbr-card', resolution: 24, segmentBackground: false });
  const spanX = aWide.bounds.max[0] - aWide.bounds.min[0];
  const spanY = aWide.bounds.max[1] - aWide.bounds.min[1];
  assert.ok(Math.abs(spanX / spanY - 4.0) < 0.25, `expected ~4:1 aspect ratio, got ${(spanX / spanY).toFixed(2)}`);

  // All-transparent => isEmpty === true, valid proxy mesh across all 5 modes
  const emptyImg = { width: 24, height: 24, data: new Uint8ClampedArray(24 * 24 * 4) };
  for (const mode of IMG_TO_VAEKTOR_MODES) {
    const asset = imgToVaektor(emptyImg, { mode, resolution: 16, segmentBackground: true });
    assert.equal(asset.analysis.isEmpty, true, `${mode} should mark all-transparent image empty`);
    assert.ok(asset.stats.vertices > 0 && asset.stats.triangles > 0, `${mode} must emit proxy mesh`);
    assert.ok(Number.isFinite(asset.bounds.radius));
  }

  // Sparse alpha (~1% opaque pixels preserved, not wiped)
  const spW = 32, spH = 32;
  const spData = new Uint8ClampedArray(spW * spH * 4);
  const opaquePixels = 10; // ~0.98%
  for (let k = 0; k < opaquePixels; k++) {
    const p = (16 * spW + (10 + k)) * 4;
    spData[p] = 255; spData[p + 1] = 200; spData[p + 2] = 60; spData[p + 3] = 255;
  }
  const spAna = analyzeImage({ width: spW, height: spH, data: spData }, { segmentBackground: true });
  assert.equal(spAna.isEmpty, false);
  assert.ok(spAna.foregroundRatio > 0.005, `sparse alpha should be preserved, got ${spAna.foregroundRatio}`);

  // Solid flat color => flat height map (no artificial radial dome)
  const flatData = new Uint8ClampedArray(32 * 32 * 4);
  for (let i = 0; i < 32 * 32; i++) {
    flatData[i * 4] = 90; flatData[i * 4 + 1] = 140; flatData[i * 4 + 2] = 200; flatData[i * 4 + 3] = 255;
  }
  const flatAna = analyzeImage({ width: 32, height: 32, data: flatData }, { segmentBackground: false });
  let minH = Infinity, maxH = -Infinity;
  for (let i = 0; i < flatAna.heightMap.length; i++) {
    if (flatAna.heightMap[i] < minH) minH = flatAna.heightMap[i];
    if (flatAna.heightMap[i] > maxH) maxH = flatAna.heightMap[i];
  }
  assert.ok(maxH - minH < 0.01, `flat solid color should stay flat, got height span ${(maxH - minH).toFixed(4)}`);
});

test('img-to-vaektor: encodePNGIsomorphic round-trips bit-for-bit via decodePNG (RGB & RGBA)', () => {
  const w = 17, h = 13;
  const opaque = new Uint8ClampedArray(w * h * 4);
  const semi = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    opaque[i * 4] = (i * 37) & 255;
    opaque[i * 4 + 1] = (i * 73) & 255;
    opaque[i * 4 + 2] = (i * 19) & 255;
    opaque[i * 4 + 3] = 255;
    semi[i * 4] = (i * 53) & 255;
    semi[i * 4 + 1] = (i * 11) & 255;
    semi[i * 4 + 2] = (i * 97) & 255;
    semi[i * 4 + 3] = (i % 3 === 0) ? 128 : 255;
  }
  const decRgb = decodePNG(encodePNGIsomorphic(w, h, opaque));
  assert.equal(decRgb.width, w);
  assert.equal(decRgb.height, h);
  assert.deepEqual(Buffer.from(decRgb.data), Buffer.from(opaque));

  const decRgba = decodePNG(encodePNGIsomorphic(w, h, semi));
  assert.equal(decRgba.width, w);
  assert.equal(decRgba.height, h);
  assert.deepEqual(Buffer.from(decRgba.data), Buffer.from(semi));
});

test('img-to-vaektor: textured & untextured exportGLB round-trip cleanly through parseGLB (§5.11 compliant)', () => {
  for (const mode of IMG_TO_VAEKTOR_MODES) {
    const img = createPresetImage(mode === 'relief' ? 'volcanic-island' : 'neon-crest', 40);
    const asset = imgToVaektor(img, { mode, resolution: 24, name: `test-${mode}` });

    // Textured GLB via exportAsset(asset, 'glb')
    const glb = exportAsset(asset, 'glb', { name: asset.name, metallic: 0.25, roughness: 0.4 });
    assert.ok(glb instanceof Uint8Array);
    assert.equal(glb.byteLength % 4, 0, 'GLB length must be 4-byte aligned');
    const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
    assert.equal(dv.getUint32(0, true), 0x46546c67);
    assert.equal(dv.getUint32(4, true), 2);
    const jsonLen = dv.getUint32(12, true);
    const gltf = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLen)));
    assert.equal(gltf.images[0].mimeType, 'image/png', `${mode} GLB must embed PNG texture`);
    const imgBvIdx = gltf.images[0].bufferView;
    assert.equal(gltf.bufferViews[imgBvIdx].target, undefined, `${mode} image bufferView must omit target (§5.11)`);
    assert.equal(gltf.meshes[0].primitives[0].attributes.COLOR_0, undefined, `${mode} textured GLB must omit COLOR_0`);

    const parsed = parseGLB(glb);
    assert.equal(parsed.positions.length / 3, asset.stats.vertices, `GLB vertex mismatch (${mode})`);
    assert.equal(parsed.vertCount, asset.stats.vertices, `GLB vertCount mismatch (${mode})`);
    assert.equal(parsed.triCount, asset.stats.triangles, `GLB triCount mismatch (${mode})`);
    assert.ok(parsed.imageBytes && parsed.imageBytes.length > 0, `${mode} parsed GLB missing imageBytes`);
    const decTex = decodePNG(parsed.imageBytes);
    assert.equal(decTex.width, asset.textures.width);
    assert.equal(decTex.height, asset.textures.height);
    for (let i = 0; i < decTex.data.length; i += 4) {
      assert.equal(decTex.data[i], asset.textures.albedo[i]);
      assert.equal(decTex.data[i + 1], asset.textures.albedo[i + 1]);
      assert.equal(decTex.data[i + 2], asset.textures.albedo[i + 2]);
    }

    // Untextured GLB keeps linear-converted COLOR_0
    const rawGlb = exportGLB(asset.mesh, { name: asset.name, metallic: 0.25, roughness: 0.4 });
    const parsedRaw = parseGLB(rawGlb);
    assert.ok(parsedRaw.colors && parsedRaw.colors.length >= asset.stats.vertices * 3, `${mode} untextured GLB missing COLOR_0`);
  }
});

test('img-to-vaektor: exportOBJ, generateVaektorCode, exportAsset, and textured zero-CDN standalone HTML', () => {
  const img = createPresetImage('cyber-emblem', 48);
  const asset = imgToVaektor(img, { mode: 'depth-layers', resolution: 20, name: 'Cyber Shrine' });

  const obj = exportOBJFromAsset(asset);
  assert.ok(obj.includes('v ') && obj.includes('vn ') && obj.includes('f '));
  assert.equal(exportAsset(asset, 'obj'), obj);

  const code = generateVaektorCode(asset);
  assert.ok(code.includes('imgToVaektor'));
  assert.ok(code.includes('createPBRTextureBundle'));
  assert.ok(code.includes('createTexturedMesh'));
  assert.equal(exportAsset(asset, 'esm'), code);

  const html = generateVaektorHTML(asset);
  assert.ok(html.includes('<!doctype html>'));
  assert.ok(html.includes('webgl2'));
  assert.ok(!/https?:\/\/(cdn\.|unpkg|jsdelivr|fonts\.googleapis)/i.test(html), 'HTML must be zero-CDN');
  assert.ok(html.includes('B64_POS="'));
  assert.ok(html.includes('B64_UV="'));
  assert.ok(html.includes('DATA_TEX="data:image/png;base64,'));
  assert.ok(html.includes('UNPACK_FLIP_Y_WEBGL'));
  assert.ok(html.includes('window.__texReady'));
  assert.ok(html.includes('window.__glErr'));
  assert.throws(() => exportAsset(asset, 'nonexistent'), RangeError);
});

test('IM021: generateVaektorHTML escapes clip XSS, JSON </script>, and allowlists mimeType', () => {
  const img = createPresetImage('cyber-emblem', 32);
  const asset = imgToVaektor(img, { mode: 'articulated', resolution: 14, name: 'XSS<script>bad</script>' });
  const maliciousClip = 'x" onclick="alert(1)</script><script>alert(2)';
  asset.clips = [{ name: maliciousClip, duration: 1 }];
  asset.textures = null;
  asset.rawImages = {
    albedo: { bytes: new Uint8Array([137, 80, 78, 71]), mimeType: 'png"+alert(1)+"' },
  };
  const html = generateVaektorHTML(asset);
  assert.ok(!/data-clip="[^"]*"\s*onclick=/i.test(html), 'data-clip must not allow attribute breakout');
  assert.ok(!html.includes('data-clip="x"'), 'raw quote must not appear in data-clip');
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, 'must contain inline script block');
  assert.ok(!scriptMatch[1].includes('</script>'), 'inline script must not contain literal </script>');
  assert.ok(!html.includes('alert(1)+'), 'malicious mimeType must not leak into DATA_TEX');
  assert.ok(html.includes('const DATA_TEX="data:image/png;base64,'), 'non-allowlisted mimeType must fall back to image/png');
  assert.ok(!html.includes('<script>bad</script>'), 'asset name must be HTML-escaped');
});

test('SOLID (OCP/LSP/ISP/DIP): registries enforce contracts, preserve prototypes, stay isolated, and unregister cleanly', async () => {
  // LSP contract rejections
  assert.throws(() => meshStrategyRegistry.register({ id: 'bad' }), TypeError);
  assert.throws(() => exporterRegistry.register({ id: 'bad', extension: '.x' }), TypeError);
  assert.throws(() => presetRegistry.register({ id: 'bad', name: 'Bad' }), TypeError);
  assert.throws(() => registerImageDecoder({ id: 'bad' }), TypeError);

  // Class prototype methods preserved on registration
  class CustomStrategy {
    constructor() {
      this.id = 'proto-tri';
      this.label = 'Proto Triangle';
      this.scale = 2;
    }
    scaledZ() { return this.scale * 0.1; }
    build() {
      const z = this.scaledZ();
      return {
        positions: new Float32Array([0, 0, z, 1, 0, z, 0, 1, z]),
        normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
        uvs: new Float32Array([0, 0, 1, 0, 0, 1]),
        tangents: new Float32Array([1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1]),
        colors: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]),
        indices: new Uint16Array([0, 1, 2]),
      };
    }
  }

  // OCP custom strategy in cloned registry (zero global mutation)
  const customStrategies = meshStrategyRegistry.clone();
  customStrategies.register(new CustomStrategy());
  assert.equal(meshStrategyRegistry.has('proto-tri'), false);
  assert.equal(typeof customStrategies.get('proto-tri').scaledZ, 'function');

  let pbrCalls = 0;
  let turntableCalls = 0;
  const pipe = createImgToVaektorPipeline({
    meshStrategies: customStrategies,
    pbrSynthesizer: () => { pbrCalls++; return { width: 1, height: 1, albedo: new Uint8ClampedArray(4), normal: new Uint8ClampedArray(4), orm: new Uint8ClampedArray(4), depthRGBA: new Uint8ClampedArray(4) }; },
    turntableRig: () => { turntableCalls++; return []; },
  });

  const img = createPresetImage('neon-crest', 32);
  // ISP fast path skips texture & turntable synthesis
  const fast = pipe.convert(img, { mode: 'proto-tri', resolution: 16, skipTextures: true, skipTurntable: true });
  assert.equal(fast.stats.triangles, 1);
  assert.ok(Math.abs(fast.mesh.positions[2] - 0.2) < 1e-6);
  assert.equal(fast.textures, null);
  assert.equal(fast.turntablePoses.length, 0);
  assert.equal(pbrCalls, 0);
  assert.equal(turntableCalls, 0);

  const full = pipe.convert(img, { mode: 'proto-tri', resolution: 16 });
  assert.equal(full.stats.triangles, 1);
  assert.equal(pbrCalls, 1);
  assert.equal(turntableCalls, 1);

  // OCP dynamic strategy discovery in Pareto frontier
  const pfCustom = computeParetoFrontier(img, { pipeline: pipe, resolutions: [16] });
  assert.ok(pfCustom.frontier.some((c) => c.mode === 'proto-tri') || pfCustom.dominated.some((c) => c.mode === 'proto-tri'));

  // OCP image decoder registration & clean teardown
  assert.ok(listImageDecoders().some((d) => d.id === 'png'));
  registerImageDecoder({
    id: 'test-magic',
    priority: 5,
    canDecode: (bytes) => bytes.length === 4 && bytes[0] === 0xde && bytes[1] === 0xad,
    decode: () => ({ width: 2, height: 2, data: new Uint8ClampedArray(16).fill(255) }),
  });
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'i2v-dec-'));
  try {
    const f = path.join(tmpDir, 'fake.xyz');
    await fs.writeFile(f, new Uint8Array([0xde, 0xad, 0xbe, 0xef]));
    const loaded = await loadImageRGBA(f);
    assert.equal(loaded.width, 2);
    assert.equal(loaded.height, 2);
  } finally {
    unregisterImageDecoder('test-magic');
    assert.equal(listImageDecoders().some((d) => d.id === 'test-magic'), false);
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Pareto Geometry: greedy coplanar quad merging cuts >= 35% triangles vs unmerged baseline', () => {
  const crest = imgToVaektor(createPresetImage('neon-crest', 160), { mode: 'extrude', resolution: 64, segmentBackground: true });
  const relic = imgToVaektor(createPresetImage('orbital-relic', 160), { mode: 'voxel', resolution: 64, segmentBackground: true });
  const shrine = imgToVaektor(createPresetImage('cyber-emblem', 160), { mode: 'depth-layers', resolution: 64, segmentBackground: false });
  // Pre-merge measured baselines: neon-crest=22410, orbital-relic=6650, cyber-emblem=19736
  assert.ok(crest.stats.triangles < 22410 * 0.65, `extrude tris ${crest.stats.triangles} should beat 65% of 22410`);
  assert.ok(relic.stats.triangles < 6650 * 0.65, `voxel tris ${relic.stats.triangles} should beat 65% of 6650`);
  assert.ok(shrine.stats.triangles < 19736 * 0.50, `depth-layers tris ${shrine.stats.triangles} should beat 50% of 19736`);
});

test('Pareto Frontier: dominance filter, NaN/tie dedupe, zero-span knee, and canonical picks', () => {
  const sample = [
    { id: 'a', fidelity: 0.9, triangles: 1000, bytes: 100 },
    { id: 'b', fidelity: 0.8, triangles: 1200, bytes: 120 }, // dominated by a
    { id: 'c', fidelity: 0.7, triangles: 100, bytes: 10 },   // non-dominated (lighter)
    { id: 'd', fidelity: 0.95, triangles: 5000, bytes: 500 }, // non-dominated (higher fidelity)
    { id: 'e', fidelity: 0.7, triangles: 200, bytes: 20 },   // dominated by c
    { id: 'dup-c', fidelity: 0.7, triangles: 100, bytes: 10 }, // exact tie duplicate
    { id: 'nan-x', fidelity: NaN, triangles: 10, bytes: 1 },   // non-finite dropped
  ];
  assert.equal(isParetoDominated(sample[1], sample[0]), true);
  assert.equal(isParetoDominated(sample[0], sample[1]), false);
  assert.equal(isParetoDominated(sample[6], sample[0]), false);
  assert.equal(isParetoDominated(sample[0], sample[6]), false);
  const { frontier, dominated } = filterParetoFrontier(sample);
  assert.deepEqual(frontier.map((x) => x.id), ['c', 'a', 'd']);
  assert.deepEqual(dominated.map((x) => x.id).sort(), ['b', 'dup-c', 'e', 'nan-x']);

  // Single-point zero-span frontier
  const single = computeParetoFrontier(createPresetImage('neon-crest', 32), {
    candidates: [{ mode: 'pbr-card', resolution: 24 }],
  });
  assert.equal(single.frontier.length, 1);
  assert.equal(single.picks.lightweight.id, single.picks.knee.id);
  assert.equal(single.picks.knee.id, single.picks.highFidelity.id);

  const img = createPresetImage('neon-crest', 128);
  const pf = computeParetoFrontier(img);
  const expectedCount = 1 + (IMG_TO_VAEKTOR_MODES.length - 1) * 3;
  assert.equal(pf.evaluatedCount, expectedCount); // pbr-card deduped to 1 + remaining modes * 3 resolutions
  assert.ok(pf.frontier.length >= 2);
  assert.ok(pf.picks.lightweight.triangles <= pf.picks.knee.triangles);
  assert.ok(pf.picks.knee.triangles <= pf.picks.highFidelity.triangles);
  assert.ok(pf.picks.lightweight.fidelity <= pf.picks.highFidelity.fidelity);

  const chosen = selectParetoOptimal(img, 'knee');
  assert.equal(chosen.profile, 'knee');
  assert.equal(chosen.asset.mode, chosen.chosen.mode);
  assert.equal(chosen.asset.options.resolution, chosen.chosen.resolution);
  assert.ok(chosen.asset.textures !== null);
  assert.equal(chosen.asset.turntablePoses.length, 8);

  const hi = selectParetoOptimal(img, 'high-fidelity');
  assert.equal(hi.profile, 'high-fidelity');
  assert.equal(hi.chosen.id, pf.picks.highFidelity.id);
});

test('scripts/image-io.mjs security guards, sub-byte PNG, and CLI strict flag validation', async () => {
  // decodeBase64ImageRGBA must never read disk paths
  await assert.rejects(() => decodeBase64ImageRGBA(path.join(REPO_ROOT, 'package.json')));

  // Oversized / corrupt / zip-bomb rejections
  const hugeIhdr = buildCustomPng(30000, 30000, 8, 2, Buffer.from([0, 0, 0, 0]));
  assert.throws(() => decodePNG(hugeIhdr));
  const badZlib = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makePngChunk('IHDR', Buffer.from([0, 0, 0, 2, 0, 0, 0, 2, 8, 2, 0, 0, 0])),
    makePngChunk('IDAT', Buffer.from([0x78, 0x9c, 0xff, 0xff, 0xff])),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
  assert.throws(() => decodePNG(badZlib));
  assert.throws(() => decodePPM(Buffer.from('P6\n99999 99999\n255\n000')));
  const hugeBmp = Buffer.alloc(54);
  hugeBmp.write('BM', 0, 'ascii');
  hugeBmp.writeUInt32LE(54, 10);
  hugeBmp.writeUInt32LE(40, 14);
  hugeBmp.writeInt32LE(40000, 18);
  hugeBmp.writeInt32LE(40000, 22);
  hugeBmp.writeUInt16LE(1, 26);
  hugeBmp.writeUInt16LE(24, 28);
  assert.throws(() => decodeBMP(hugeBmp));

  // 1-bit grayscale PNG decode (4x2 checkerboard)
  const gray1 = buildCustomPng(4, 2, 1, 0, Buffer.from([0, 0b10100000, 0, 0b01010000]));
  const dec1 = decodePNG(gray1);
  assert.equal(dec1.width, 4);
  assert.equal(dec1.height, 2);
  assert.equal(dec1.data[0], 255);
  assert.equal(dec1.data[4], 0);
  assert.equal(dec1.data[16], 0);
  assert.equal(dec1.data[20], 255);

  // 4-bit indexed PNG decode with tRNS
  const plte = Buffer.from([255, 0, 0, 0, 255, 0]);
  const trns = Buffer.from([0, 255]);
  const idx4 = buildCustomPng(2, 1, 4, 3, Buffer.from([0, 0x01]), plte, trns);
  const dec4 = decodePNG(idx4);
  assert.equal(dec4.data[0], 255);
  assert.equal(dec4.data[3], 0);
  assert.equal(dec4.data[5], 255);
  assert.equal(dec4.data[7], 255);

  // Standard encode/decode + CLI happy & invalid flag paths
  const img = createPresetImage('orbital-relic', 32);
  const png = encodePNG(img.width, img.height, img.data);
  const decoded = decodePNG(png);
  assert.equal(decoded.width, 32);
  assert.equal(decoded.height, 32);
  assert.deepEqual(Buffer.from(decoded.data), Buffer.from(img.data));

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'imgtovaektor-'));
  const cli = path.join(REPO_ROOT, 'scripts/img-to-vaektor.mjs');
  try {
    const inPng = path.join(tmpDir, 'input.png');
    const outHtml = path.join(tmpDir, 'out.html');
    const outGlb = path.join(tmpDir, 'out.glb');
    const outObj = path.join(tmpDir, 'out.obj');
    const outCode = path.join(tmpDir, 'out.mjs');
    await fs.writeFile(inPng, png);

    const { stdout } = await execFileAsync(process.execPath, [
      cli, inPng, '--pareto', 'knee', '--out', outHtml, '--glb', outGlb, '--obj', outObj, '--code', outCode, '--json',
    ]);
    const summary = JSON.parse(stdout);
    assert.ok(summary.pareto && summary.pareto.profile === 'knee');
    assert.ok(summary.pareto.frontierCount >= 2);
    assert.ok(summary.vertices > 0 && summary.triangles > 0);
    assert.equal(summary.written.length, 4);

    const dataUrl = `data:image/png;base64,${Buffer.from(png).toString('base64')}`;
    const fromDataUrl = await loadImageRGBA(dataUrl);
    assert.equal(fromDataUrl.width, 32);
    assert.equal(fromDataUrl.height, 32);

    const glbBytes = await fs.readFile(outGlb);
    const parsed = parseGLB(glbBytes);
    assert.equal(parsed.positions.length / 3, summary.vertices);

    // Invalid CLI invocations must fail cleanly with non-zero exit + stderr
    const badInvocations = [
      ['--preset', 'neon-crest', '--resolution', 'abc'],
      ['--preset', 'neon-crest', '--out', '--json'],
      ['--preset', 'nope'],
      ['--preset', 'neon-crest', '--pareto', 'bogus'],
    ];
    for (const args of badInvocations) {
      await assert.rejects(
        () => execFileAsync(process.execPath, [cli, ...args]),
        (err) => err && err.code !== 0 && String(err.stderr || err.message).length > 0,
        `expected CLI rejection for: ${args.join(' ')}`,
      );
    }

    // Bare --pareto must NOT swallow positional filename (defaults to knee)
    const barePareto = await execFileAsync(process.execPath, [cli, '--pareto', inPng, '--json']);
    const bareSum = JSON.parse(barePareto.stdout);
    assert.equal(bareSum.source, inPng);
    assert.equal(bareSum.pareto.profile, 'knee');
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('createSpriteActor & createArenaSession: SE(3) unit quats, jump/dash/slash, drone kills, styleRank & wave', () => {
  const img = createPresetImage('neon-crest', 64);
  const asset = imgToVaektor(img, { mode: 'extrude', resolution: 24, name: 'Test Hero' });
  const actor = createSpriteActor(asset, { floorY: -1.0, arenaRadius: 6.0 });

  const s0 = actor.step(0.016, { moveX: 1, moveZ: 0 });
  assert.equal(s0.pose.length, 7);
  assert.ok(Math.abs(Math.hypot(s0.pose[0], s0.pose[1], s0.pose[2], s0.pose[3]) - 1) < 1e-6);

  const sJump = actor.step(0.016, { jump: true });
  assert.equal(sJump.grounded, false);
  assert.ok(sJump.events.includes('jump'));

  const sDash = actor.step(0.016, { dash: true, moveZ: 1 });
  assert.equal(sDash.dashing, true);
  assert.ok(sDash.events.includes('dash'));

  const sSlash = actor.step(0.016, { slash: true });
  assert.ok(sSlash.events.includes('slash'));
  assert.equal(sSlash.comboStep, 1);

  // Mid-game asset swap keeps position
  const pxBefore = actor.state.pos[0];
  actor.swapAsset(imgToVaektor(createPresetImage('orbital-relic', 48), { mode: 'voxel', resolution: 16 }));
  assert.equal(actor.state.pos[0], pxBefore);

  // Arena combat progression: place drone directly in front of hero and slash until kill
  const arena = createArenaSession(asset, { floorY: -1.0, arenaRadius: 7.0, droneCount: 6 });
  arena.drones[0].pos = [0, 0.05, 1.2];
  arena.drones[0].hp = 1;
  let killed = false;
  let snap = arena.step(0.016, { slash: true });
  for (let i = 0; i < 16; i++) {
    snap = arena.step(0.025, {});
    if (snap.kills >= 1) { killed = true; break; }
  }
  assert.equal(killed, true, 'slash should hit & destroy drone in front');
  assert.ok(snap.score >= 350);
  assert.ok(snap.combo >= 1);
  assert.ok(['D', 'C', 'B', 'A', 'S', 'SS', 'SSS'].includes(snap.styleRank));
});

test('recursive docs/engine/img-to-vaektor bidirectional mirror parity & zero forbidden imports', async () => {
  const [srcEntries, mirrorEntries] = await Promise.all([
    fs.readdir(path.join(REPO_ROOT, 'engine/img-to-vaektor')),
    fs.readdir(path.join(REPO_ROOT, 'docs/engine/img-to-vaektor')),
  ]);
  const srcList = srcEntries.filter((f) => f.endsWith('.mjs')).sort();
  const mirrorList = mirrorEntries.filter((f) => f.endsWith('.mjs')).sort();
  assert.deepEqual(srcList, mirrorList, 'engine/img-to-vaektor and docs/engine/img-to-vaektor must contain the exact same .mjs files');
  assert.ok(srcList.length >= 10, `expected >= 10 img-to-vaektor modules, got ${srcList.length}`);

  const files = ['img-to-vaektor.mjs', ...srcList.map((f) => `img-to-vaektor/${f}`)];
  for (const rel of files) {
    const [src, mirror] = await Promise.all([
      fs.readFile(path.join(REPO_ROOT, 'engine', rel)),
      fs.readFile(path.join(REPO_ROOT, 'docs/engine', rel)),
    ]);
    assert.equal(Buffer.compare(src, mirror), 0, `Mirror mismatch for ${rel}`);
    const text = mirror.toString('utf8');
    assert.equal(/(?:\bfrom\s+|\bimport\s*\(\s*)['"][^'"]*\.\.\/release\//.test(text), false, `${rel} must not import ../release/`);
    assert.equal(/(?:\bfrom\s+|\bimport\s*\(\s*)['"]node:/.test(text), false, `${rel} must not import node:`);
  }
});

test('CLI --preset supports RigMesh-3D asset presets (aurelia-seraph, fenrir-07)', async () => {
  const cli = path.join(REPO_ROOT, 'scripts/img-to-vaektor.mjs');
  const rWing = await execFileAsync(process.execPath, [cli, '--preset', 'aurelia-seraph', '--resolution', '32', '--json']);
  const sWing = JSON.parse(rWing.stdout);
  assert.equal(sWing.mode, 'articulated');
  assert.equal(sWing.rigMeta?.skeletonType, 'winged');
  assert.equal(sWing.rigMeta?.boneCount, 26);

  const rQuad = await execFileAsync(process.execPath, [cli, '--preset', 'fenrir-07', '--resolution', '32', '--json']);
  const sQuad = JSON.parse(rQuad.stdout);
  assert.equal(sQuad.mode, 'articulated');
  assert.equal(sQuad.rigMeta?.skeletonType, 'quadruped');
  assert.equal(sQuad.rigMeta?.boneCount, 20);
});
