import test from 'node:test';
import assert from 'node:assert/strict';
import { poseToDualQuat, blendDualQuats, dualQuatToPose, skinPointDQS } from './dual-quat.mjs';
import { parseGLB, computeAutoSkin } from '../docs/vaektor-glb.mjs';
import { DETAIL_MODES } from '../docs/vaektor-gl2.mjs';

const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

function pad4(buf, fillByte) {
  const rem = buf.length % 4;
  if (rem === 0) return buf;
  const out = new Uint8Array(buf.length + (4 - rem));
  out.set(buf, 0);
  out.fill(fillByte, buf.length);
  return out;
}

function buildSyntheticGLB({ symmetric = true } = {}) {
  // Simple multi-part humanoid prism points (torso + L/R arms + legs) without NORMAL
  const verts = [];
  const uvs = [];
  const indices = [];

  function addBox(cx, cy, cz, sx, sy, sz) {
    const base = verts.length / 3;
    const x0 = cx - sx, x1 = cx + sx;
    const y0 = cy - sy, y1 = cy + sy;
    const z0 = cz - sz, z1 = cz + sz;
    const corners = [
      [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
      [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1],
    ];
    for (let i = 0; i < corners.length; i++) {
      verts.push(corners[i][0], corners[i][1], corners[i][2]);
      uvs.push((i & 1) ? 1 : 0, (i & 2) ? 1 : 0);
    }
    const faces = [
      [0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7],
      [0, 4, 7], [0, 7, 3], [1, 2, 6], [1, 6, 5],
      [3, 7, 6], [3, 6, 2], [0, 1, 5], [0, 5, 4],
    ];
    for (const [a, b, c] of faces) indices.push(base + a, base + b, base + c);
  }

  // Ground offset intentionally at y = 0.5 to verify minY -> 0 normalization
  addBox(0.2, 1.5, 0.1, 0.25, 0.5, 0.15); // torso
  addBox(0.2, 2.3, 0.1, 0.16, 0.22, 0.16); // head
  addBox(0.0, 0.8, 0.1, 0.12, 0.3, 0.12); // L leg
  addBox(0.4, 0.8, 0.1, 0.12, 0.3, 0.12); // R leg
  if (symmetric) {
    addBox(-0.4, 1.65, 0.1, 0.35, 0.1, 0.1);
    addBox(0.8, 1.65, 0.1, 0.35, 0.1, 0.1);
  } else {
    // Asymmetric battle stance: one arm thrust forward, one retracted
    addBox(-0.55, 1.65, -0.35, 0.18, 0.1, 0.35);
    addBox(0.48, 1.58, 0.55, 0.14, 0.1, 0.42);
  }

  const posArr = new Float32Array(verts);
  const uvArr = new Float32Array(uvs);
  const idxArr = new Uint16Array(indices);
  // Minimal valid JPEG SOI + EOI header bytes
  const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);

  const posBytes = pad4(new Uint8Array(posArr.buffer), 0);
  const uvBytes = pad4(new Uint8Array(uvArr.buffer), 0);
  const idxBytes = pad4(new Uint8Array(idxArr.buffer), 0);
  const imgBytes = pad4(jpegBytes, 0);

  const bin = new Uint8Array(posBytes.length + uvBytes.length + idxBytes.length + imgBytes.length);
  let off = 0;
  const posOff = off; bin.set(posBytes, off); off += posBytes.length;
  const uvOff = off; bin.set(uvBytes, off); off += uvBytes.length;
  const idxOff = off; bin.set(idxBytes, off); off += idxBytes.length;
  const imgOff = off; bin.set(imgBytes, off);

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < posArr.length; i += 3) {
    minX = Math.min(minX, posArr[i]); maxX = Math.max(maxX, posArr[i]);
    minY = Math.min(minY, posArr[i + 1]); maxY = Math.max(maxY, posArr[i + 1]);
    minZ = Math.min(minZ, posArr[i + 2]); maxZ = Math.max(maxZ, posArr[i + 2]);
  }

  const gltf = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    textures: [{ source: 0 }],
    images: [{ mimeType: 'image/jpeg', bufferView: 3 }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: posOff, byteLength: posArr.byteLength, target: 34962 },
      { buffer: 0, byteOffset: uvOff, byteLength: uvArr.byteLength, target: 34962 },
      { buffer: 0, byteOffset: idxOff, byteLength: idxArr.byteLength, target: 34963 },
      { buffer: 0, byteOffset: imgOff, byteLength: jpegBytes.byteLength },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: verts.length / 3, type: 'VEC3', min: [minX, minY, minZ], max: [maxX, maxY, maxZ] },
      { bufferView: 1, componentType: 5126, count: uvs.length / 2, type: 'VEC2' },
      { bufferView: 2, componentType: 5123, count: idxArr.length, type: 'SCALAR' },
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0 }] }],
  };

  const jsonBytes = pad4(new TextEncoder().encode(JSON.stringify(gltf)), 0x20);
  const totalLen = 12 + 8 + jsonBytes.length + 8 + bin.length;
  const out = new ArrayBuffer(totalLen);
  const dv = new DataView(out);
  const u8 = new Uint8Array(out);
  dv.setUint32(0, GLB_MAGIC, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, totalLen, true);
  dv.setUint32(12, jsonBytes.length, true);
  dv.setUint32(16, CHUNK_JSON, true);
  u8.set(jsonBytes, 20);
  const binHdrOff = 20 + jsonBytes.length;
  dv.setUint32(binHdrOff, bin.length, true);
  dv.setUint32(binHdrOff + 4, CHUNK_BIN, true);
  u8.set(bin, binHdrOff + 8);
  return out;
}

function glslDLBTransformPoint(dqA, dqB, wA, wB, p) {
  let ra = [dqA[1], dqA[2], dqA[3], dqA[0]];
  let da = [dqA[5], dqA[6], dqA[7], dqA[4]];
  let rb = [dqB[1], dqB[2], dqB[3], dqB[0]];
  let db = [dqB[5], dqB[6], dqB[7], dqB[4]];
  const dotSign = ra[0] * rb[0] + ra[1] * rb[1] + ra[2] * rb[2] + ra[3] * rb[3] < 0 ? -1 : 1;
  let r = [
    ra[0] * wA + rb[0] * wB * dotSign,
    ra[1] * wA + rb[1] * wB * dotSign,
    ra[2] * wA + rb[2] * wB * dotSign,
    ra[3] * wA + rb[3] * wB * dotSign,
  ];
  let d = [
    da[0] * wA + db[0] * wB * dotSign,
    da[1] * wA + db[1] * wB * dotSign,
    da[2] * wA + db[2] * wB * dotSign,
    da[3] * wA + db[3] * wB * dotSign,
  ];
  const invLen = 1 / Math.hypot(r[0], r[1], r[2], r[3]);
  r = r.map((v) => v * invLen);
  d = d.map((v) => v * invLen);
  const rd = r[0] * d[0] + r[1] * d[1] + r[2] * d[2] + r[3] * d[3];
  d = d.map((v, k) => v - r[k] * rd);

  const tx = 2 * (d[0] * r[3] - d[3] * r[0] - d[1] * r[2] + d[2] * r[1]);
  const ty = 2 * (d[1] * r[3] - d[3] * r[1] - d[2] * r[0] + d[0] * r[2]);
  const tz = 2 * (d[2] * r[3] - d[3] * r[2] - d[0] * r[1] + d[1] * r[0]);

  const uv = [
    r[1] * p[2] - r[2] * p[1],
    r[2] * p[0] - r[0] * p[2],
    r[0] * p[1] - r[1] * p[0],
  ];
  const uuv = [
    r[1] * uv[2] - r[2] * uv[1],
    r[2] * uv[0] - r[0] * uv[2],
    r[0] * uv[1] - r[1] * uv[0],
  ];
  return [
    p[0] + 2 * (r[3] * uv[0] + uuv[0]) + tx,
    p[1] + 2 * (r[3] * uv[1] + uuv[1]) + ty,
    p[2] + 2 * (r[3] * uv[2] + uuv[2]) + tz,
  ];
}

test('parseGLB normalizes bounds, computes unit smooth normals, and extracts embedded JPEG', () => {
  const glb = buildSyntheticGLB({ symmetric: true });
  const parsed = parseGLB(glb, { targetHeight: 1.84, rotY: Math.PI / 2 });

  assert.equal(parsed.hasSourceNormals, false);
  assert.equal(parsed.vertCount, 48);
  assert.equal(parsed.triCount, 72);
  assert.ok(Math.abs(parsed.bounds.min[1]) < 1e-5, `expected grounded minY=0, got ${parsed.bounds.min[1]}`);
  assert.ok(Math.abs(parsed.bounds.height - 1.84) < 1e-4, `expected height=1.84, got ${parsed.bounds.height}`);
  assert.equal(parsed.imageMimeType, 'image/jpeg');
  assert.equal(parsed.imageBytes[0], 0xff);
  assert.equal(parsed.imageBytes[1], 0xd8);

  let maxNormErr = 0;
  for (let i = 0; i < parsed.vertCount; i++) {
    const o = i * 3;
    const len = Math.hypot(parsed.normals[o], parsed.normals[o + 1], parsed.normals[o + 2]);
    assert.ok(Number.isFinite(len));
    maxNormErr = Math.max(maxNormErr, Math.abs(len - 1));
  }
  assert.ok(maxNormErr < 1e-5, `maxNormalErr=${maxNormErr}`);
});

test('computeAutoSkin auto-detects symmetric a_pose (20 bones) and asymmetric battle_pose (7 bones)', () => {
  const sym = parseGLB(buildSyntheticGLB({ symmetric: true }), { targetHeight: 1.84 });
  computeAutoSkin(sym, { rigMode: 'auto' });
  assert.equal(sym.rigMode, 'a_pose');
  assert.equal(sym.boneCount, 20);

  const asym = parseGLB(buildSyntheticGLB({ symmetric: false }), { targetHeight: 1.84 });
  computeAutoSkin(asym, { rigMode: 'auto' });
  assert.equal(asym.rigMode, 'battle_pose');
  assert.equal(asym.boneCount, 7);

  for (const m of [sym, asym]) {
    for (let i = 0; i < m.vertCount; i++) {
      const o = i * 4;
      const sum = m.weights[o] + m.weights[o + 1] + m.weights[o + 2] + m.weights[o + 3];
      assert.ok(Math.abs(sum - 1) < 1e-6, `weight sum ${sum} at vert ${i}`);
    }
  }
});

test('GPU DLB antipodal dual-quaternion skinning matches engine/dual-quat.mjs', () => {
  const thA = 0.45, thB = -1.2;
  const poseA = Float64Array.of(Math.cos(thA / 2), 0, Math.sin(thA / 2), 0, 0.25, -0.1, 0.4);
  // Intentionally flip quaternion sign to verify antipodal shortest-path alignment
  const poseB = Float64Array.of(-Math.cos(thB / 2), 0, -Math.sin(thB / 2), 0, -0.3, 0.5, 0.15);
  const dqA = poseToDualQuat(poseA);
  const dqB = poseToDualQuat(poseB);
  const pt = [0.42, 1.15, -0.28];

  const ref = skinPointDQS(pt, [poseA, poseB], [0.65, 0.35]);
  const blended = dualQuatToPose(blendDualQuats([dqA, dqB], [0.65, 0.35]));
  const gpu = glslDLBTransformPoint(dqA, dqB, 0.65, 0.35, pt);

  for (let k = 0; k < 3; k++) {
    assert.ok(Math.abs(ref[k] - gpu[k]) < 1e-6, `axis ${k}: ref=${ref[k]} gpu=${gpu[k]}`);
  }
  assert.ok(Number.isFinite(blended[4]));
});

test('vaektor-gl2.mjs exports DETAIL_MODES name-to-int map', () => {
  assert.equal(DETAIL_MODES.none, 0);
  assert.equal(DETAIL_MODES.titanium, 1);
  assert.equal(DETAIL_MODES.solar, 2);
  assert.equal(DETAIL_MODES.kapton, 3);
  assert.equal(DETAIL_MODES.carbon, 4);
  assert.equal(DETAIL_MODES.emissive, 5);
  assert.equal(Object.isFrozen(DETAIL_MODES), true);
});

import { readFileSync } from 'node:fs';
import { poseToDualQuat as glbPoseToDualQuat } from '../docs/vaektor-glb.mjs';

function packTestGLB(gltf, binBytes = new Uint8Array(0)) {
  const jsonBytes = pad4(new TextEncoder().encode(JSON.stringify(gltf)), 0x20);
  const bin = pad4(binBytes, 0);
  const totalLen = 12 + 8 + jsonBytes.length + 8 + bin.length;
  const out = new ArrayBuffer(totalLen);
  const dv = new DataView(out);
  const u8 = new Uint8Array(out);
  dv.setUint32(0, GLB_MAGIC, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, totalLen, true);
  dv.setUint32(12, jsonBytes.length, true);
  dv.setUint32(16, CHUNK_JSON, true);
  u8.set(jsonBytes, 20);
  const binHdrOff = 20 + jsonBytes.length;
  dv.setUint32(binHdrOff, bin.length, true);
  dv.setUint32(binHdrOff + 4, CHUNK_BIN, true);
  u8.set(bin, binHdrOff + 8);
  return out;
}

test('docs/vaektor-glb.mjs is GitHub Pages root self-contained (no ../engine/ or ../release/ imports)', () => {
  const src = readFileSync(new URL('../docs/vaektor-glb.mjs', import.meta.url), 'utf8');
  assert.equal(/\.\.\/(engine|release)\//.test(src), false, 'found forbidden relative parent import');
});

test('built-in poseToDualQuat matches engine/dual-quat.mjs within 1e-15 across random & antipodal poses', () => {
  let s = 1337;
  const rng = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < 64; i++) {
    const sign = i % 2 === 0 ? 1 : -1;
    const raw = [
      sign * (rng() * 2 - 1),
      rng() * 2 - 1,
      rng() * 2 - 1,
      rng() * 2 - 1,
    ];
    const m = Math.hypot(...raw) || 1;
    const pose = Float64Array.of(
      raw[0] / m, raw[1] / m, raw[2] / m, raw[3] / m,
      rng() * 10 - 5, rng() * 10 - 5, rng() * 10 - 5
    );
    const ref = poseToDualQuat(pose);
    const got = glbPoseToDualQuat(pose);
    for (let k = 0; k < 8; k++) {
      assert.ok(Math.abs(ref[k] - got[k]) < 1e-15, `pose ${i} lane ${k}: ref=${ref[k]} got=${got[k]}`);
    }
  }
});

test('parseGLB guards against cyclic node hierarchies and out-of-range indices/sparse overrides', () => {
  // 1) Cyclic node hierarchy (0 -> 1 -> 0) must not stack-overflow
  const pos = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const posBuf = pad4(new Uint8Array(pos.buffer), 0);
  const cyclicGltf = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, children: [1] }, { children: [0] }],
    buffers: [{ byteLength: posBuf.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: posBuf.length, target: 34962 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  };
  const parsedCyclic = parseGLB(packTestGLB(cyclicGltf, posBuf));
  assert.equal(parsedCyclic.vertCount, 3);
  assert.equal(parsedCyclic.triCount, 1);

  // 2) Out-of-range primitive index must throw
  const badIdx = new Uint16Array([0, 1, 99]);
  const bin2 = new Uint8Array(posBuf.length + pad4(new Uint8Array(badIdx.buffer), 0).length);
  bin2.set(posBuf, 0);
  bin2.set(new Uint8Array(badIdx.buffer), posBuf.length);
  const badIdxGltf = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    buffers: [{ byteLength: bin2.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posBuf.length, target: 34962 },
      { buffer: 0, byteOffset: posBuf.length, byteLength: badIdx.byteLength, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
  };
  assert.throws(() => parseGLB(packTestGLB(badIdxGltf, bin2)), /out of range/i);

  // 3) Out-of-range sparse targetIdx must throw
  const spIdx = new Uint16Array([99]);
  const spVal = new Float32Array([1, 2, 3]);
  const spIdxBytes = pad4(new Uint8Array(spIdx.buffer), 0);
  const spValBytes = pad4(new Uint8Array(spVal.buffer), 0);
  const bin3 = new Uint8Array(posBuf.length + spIdxBytes.length + spValBytes.length);
  bin3.set(posBuf, 0);
  bin3.set(spIdxBytes, posBuf.length);
  bin3.set(spValBytes, posBuf.length + spIdxBytes.length);
  const badSparseGltf = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    buffers: [{ byteLength: bin3.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posBuf.length, target: 34962 },
      { buffer: 0, byteOffset: posBuf.length, byteLength: spIdx.byteLength },
      { buffer: 0, byteOffset: posBuf.length + spIdxBytes.length, byteLength: spVal.byteLength },
    ],
    accessors: [
      {
        bufferView: 0, componentType: 5126, count: 3, type: 'VEC3',
        sparse: {
          count: 1,
          indices: { bufferView: 1, componentType: 5123 },
          values: { bufferView: 2 },
        },
      },
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  };
  assert.throws(() => parseGLB(packTestGLB(badSparseGltf, bin3)), /sparse.*out of range/i);
});

test('IM052: parseMinimalGLB rejects malformed chunks/stride/indices/joints/cycles and preserves real UV(0,0)', async () => {
  const { parseMinimalGLB } = await import('./img-to-vaektor/articulated-rig.mjs');
  const pos = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const posBuf = pad4(new Uint8Array(pos.buffer), 0);

  // 1) Unaligned chunk length (not multiple of 4)
  const rawJson = new TextEncoder().encode(JSON.stringify({ asset: { version: '2.0' } }));
  const unaligned = new Uint8Array(12 + 8 + rawJson.length);
  const udv = new DataView(unaligned.buffer);
  udv.setUint32(0, GLB_MAGIC, true);
  udv.setUint32(4, 2, true);
  udv.setUint32(8, unaligned.length, true);
  udv.setUint32(12, rawJson.length, true); // intentionally unaligned if not %4
  udv.setUint32(16, CHUNK_JSON, true);
  unaligned.set(rawJson, 20);
  if ((rawJson.length & 3) === 0) {
    // Force an unaligned chunk length of rawJson.length + 1
    const unaligned2 = new Uint8Array(12 + 8 + rawJson.length + 1);
    const dv2 = new DataView(unaligned2.buffer);
    dv2.setUint32(0, GLB_MAGIC, true);
    dv2.setUint32(4, 2, true);
    dv2.setUint32(8, unaligned2.length, true);
    dv2.setUint32(12, rawJson.length + 1, true);
    dv2.setUint32(16, CHUNK_JSON, true);
    unaligned2.set(rawJson, 20);
    unaligned2[20 + rawJson.length] = 0x20;
    assert.throws(() => parseMinimalGLB(unaligned2), /4-byte aligned/i);
  } else {
    assert.throws(() => parseMinimalGLB(unaligned), /4-byte aligned/i);
  }

  // 2) stride < numComps * bpe (stride=1)
  const badStrideGltf = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: posBuf.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: posBuf.length, byteStride: 1 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  };
  assert.throws(() => parseMinimalGLB(packTestGLB(badStrideGltf, posBuf)), /stride/i);

  // 3) index == vc
  const badIdx = new Uint16Array([0, 1, 3]);
  const binIdx = new Uint8Array(posBuf.length + pad4(new Uint8Array(badIdx.buffer), 0).length);
  binIdx.set(posBuf, 0);
  binIdx.set(new Uint8Array(badIdx.buffer), posBuf.length);
  const badIdxGltf = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: binIdx.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posBuf.length },
      { buffer: 0, byteOffset: posBuf.length, byteLength: badIdx.byteLength },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
  };
  assert.throws(() => parseMinimalGLB(packTestGLB(badIdxGltf, binIdx)), /index.*out of range/i);

  // 4) joint == nBones
  const badJnt = new Uint16Array([0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]);
  const wgt = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
  const jntB = pad4(new Uint8Array(badJnt.buffer), 0);
  const wgtB = pad4(new Uint8Array(wgt.buffer), 0);
  const binSkin = new Uint8Array(posBuf.length + jntB.length + wgtB.length);
  binSkin.set(posBuf, 0);
  binSkin.set(jntB, posBuf.length);
  binSkin.set(wgtB, posBuf.length + jntB.length);
  const badJointGltf = {
    asset: { version: '2.0' },
    nodes: [{ mesh: 0, skin: 0 }, { name: 'root' }],
    scenes: [{ nodes: [0, 1] }],
    scene: 0,
    skins: [{ joints: [1] }],
    buffers: [{ byteLength: binSkin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posBuf.length },
      { buffer: 0, byteOffset: posBuf.length, byteLength: badJnt.byteLength },
      { buffer: 0, byteOffset: posBuf.length + jntB.length, byteLength: wgt.byteLength },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5123, count: 3, type: 'VEC4' },
      { bufferView: 2, componentType: 5126, count: 3, type: 'VEC4' },
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, JOINTS_0: 1, WEIGHTS_0: 2 } }] }],
  };
  assert.throws(() => parseMinimalGLB(packTestGLB(badJointGltf, binSkin)), /joint index.*out of range/i);

  // 5) skeleton parent cycle
  const goodJnt = new Uint16Array([0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]);
  const gjB = pad4(new Uint8Array(goodJnt.buffer), 0);
  const binCyc = new Uint8Array(posBuf.length + gjB.length + wgtB.length);
  binCyc.set(posBuf, 0);
  binCyc.set(gjB, posBuf.length);
  binCyc.set(wgtB, posBuf.length + gjB.length);
  const cycGltf = {
    asset: { version: '2.0' },
    nodes: [{ mesh: 0, skin: 0 }, { children: [2] }, { children: [1] }],
    scenes: [{ nodes: [0, 1] }],
    scene: 0,
    skins: [{ joints: [1, 2] }],
    buffers: [{ byteLength: binCyc.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posBuf.length },
      { buffer: 0, byteOffset: posBuf.length, byteLength: goodJnt.byteLength },
      { buffer: 0, byteOffset: posBuf.length + gjB.length, byteLength: wgt.byteLength },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5123, count: 3, type: 'VEC4' },
      { bufferView: 2, componentType: 5126, count: 3, type: 'VEC4' },
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, JOINTS_0: 1, WEIGHTS_0: 2 } }] }],
  };
  assert.throws(() => parseMinimalGLB(packTestGLB(cycGltf, binCyc)), /cycle/i);

  // 6) mixed primitives: prim 0 has real UV (0,0) on vertex 0, prim 1 lacks TEXCOORD_0
  const pos2 = new Float32Array([0.5, 0.5, 0, 1, 0.5, 0, 0.5, 1, 0]);
  const uv0 = new Float32Array([0, 0, 0.5, 0, 0, 0.5]);
  const pos1B = new Uint8Array(pos.buffer);
  const pos2B = new Uint8Array(pos2.buffer);
  const uv0B = new Uint8Array(uv0.buffer);
  const binMix = new Uint8Array(pos1B.length + pos2B.length + uv0B.length);
  binMix.set(pos1B, 0);
  binMix.set(pos2B, pos1B.length);
  binMix.set(uv0B, pos1B.length + pos2B.length);
  const mixGltf = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: binMix.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: pos1B.length },
      { buffer: 0, byteOffset: pos1B.length, byteLength: pos2B.length },
      { buffer: 0, byteOffset: pos1B.length + pos2B.length, byteLength: uv0B.length },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: 3, type: 'VEC2' },
    ],
    meshes: [{
      primitives: [
        { attributes: { POSITION: 0, TEXCOORD_0: 2 } },
        { attributes: { POSITION: 1 } },
      ],
    }],
  };
  const parsedMix = parseMinimalGLB(packTestGLB(mixGltf, binMix));
  assert.equal(parsedMix.uvs[0], 0, 'real UV.u == 0 on primitive with TEXCOORD_0 must be preserved');
  assert.equal(parsedMix.uvs[1], 0, 'real UV.v == 0 on primitive with TEXCOORD_0 must be preserved');
  assert.ok(parsedMix.uvs[6] > 0 || parsedMix.uvs[7] > 0, 'primitive without TEXCOORD_0 should get synthesized UV');

  // Bonus: unknown accessor type throws TypeError instead of silently defaulting to SCALAR
  const badTypeGltf = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: posBuf.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: posBuf.length }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC99' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  };
  assert.throws(() => parseMinimalGLB(packTestGLB(badTypeGltf, posBuf)), /unknown type/i);
});
