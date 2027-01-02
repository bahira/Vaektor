// Zero-dependency exporters & OCP/LSP exporter registry (GLB 2.0, OBJ, ESM, standalone HTML).
// Includes a pure-JS isomorphic PNG encoder (zero node: imports, zero DOM) so exported .glb
// and standalone .html files preserve full-resolution textures across ALL 5 modes incl. pbr-card.

import { computeSmoothNormals, computeMeshBounds, exportOBJ } from '../mesh-ops.mjs';
import { clamp } from './analyzer.mjs';
import { createRegistry } from './registry.mjs';
import { generateThreeJSCode, generateThreeJSSkinnedCode } from './three-adapter.mjs';
import { SKELETON_TYPES, bakeClipKeyframes, sampleArticulatedPose } from './articulated-rig.mjs';
import { exportBVH } from '../bvh-codec.mjs';
import { compileMotionScene } from '../human-motion.mjs';

function pad4(n) {
  return (n + 3) & ~3;
}

function bytesToBase64(bytes) {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// ---------------------------------------------------------------------------
// Pure-JS Isomorphic PNG Encoder (IEEE CRC-32 + Adler-32 + zlib Stored Blocks)
// Zero external deps, zero node: built-ins, bit-for-bit lossless.
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32Bytes(buf, start, len) {
  let c = 0xffffffff;
  const end = start + len;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(buf) {
  let s1 = 1, s2 = 0;
  let i = 0;
  const len = buf.length;
  while (i < len) {
    const chunkEnd = Math.min(len, i + 5552);
    while (i < chunkEnd) {
      s1 += buf[i++];
      s2 += s1;
    }
    s1 %= 65521;
    s2 %= 65521;
  }
  return ((s2 << 16) | s1) >>> 0;
}

// RFC 1950 zlib wrapper around RFC 1951 Type-0 stored blocks (guaranteed <= raw + 15B overhead, <1ms on 256x256)
function zlibStore(raw) {
  const maxBlock = 65535;
  const blocks = Math.max(1, Math.ceil(raw.length / maxBlock));
  const out = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  out[0] = 0x78; // CMF: deflate, 32K window
  out[1] = 0x01; // FLG: no preset dict, check bits valid (0x7801 % 31 === 0)
  let o = 2, p = 0;
  for (let b = 0; b < blocks; b++) {
    const n = Math.min(maxBlock, raw.length - p);
    const isFinal = b === blocks - 1 ? 1 : 0;
    const nlen = (~n) & 0xffff;
    out[o++] = isFinal;
    out[o++] = n & 0xff;
    out[o++] = (n >>> 8) & 0xff;
    out[o++] = nlen & 0xff;
    out[o++] = (nlen >>> 8) & 0xff;
    if (n > 0) {
      out.set(raw.subarray(p, p + n), o);
      o += n;
      p += n;
    }
  }
  const ad = adler32(raw);
  out[o++] = (ad >>> 24) & 0xff;
  out[o++] = (ad >>> 16) & 0xff;
  out[o++] = (ad >>> 8) & 0xff;
  out[o++] = ad & 0xff;
  return out;
}

function writeU32BE(out, off, v) {
  out[off] = (v >>> 24) & 0xff;
  out[off + 1] = (v >>> 16) & 0xff;
  out[off + 2] = (v >>> 8) & 0xff;
  out[off + 3] = v & 0xff;
}

function makePngChunk(t0, t1, t2, t3, payload) {
  const out = new Uint8Array(12 + payload.length);
  writeU32BE(out, 0, payload.length);
  out[4] = t0; out[5] = t1; out[6] = t2; out[7] = t3;
  out.set(payload, 8);
  writeU32BE(out, 8 + payload.length, crc32Bytes(out, 4, 4 + payload.length));
  return out;
}

export function encodePNGIsomorphic(width, height, rgba) {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const pxCount = w * h;
  if (!rgba || typeof rgba.length !== 'number' || rgba.length < pxCount * 4) {
    throw new RangeError('encodePNGIsomorphic requires RGBA buffer of length >= width*height*4');
  }
  const src = (rgba instanceof Uint8Array || rgba instanceof Uint8ClampedArray)
    ? rgba
    : Uint8Array.from(rgba);
  // Auto-select RGB (3 B/px, -25% size) whenever image is fully opaque
  let hasAlpha = false;
  for (let i = 3; i < pxCount * 4; i += 4) {
    if (src[i] < 255) { hasAlpha = true; break; }
  }
  const channels = hasAlpha ? 4 : 3;
  const colorType = hasAlpha ? 6 : 2;
  const stride = w * channels;
  const raw = new Uint8Array((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    const dstRow = y * (stride + 1);
    raw[dstRow] = 0; // filter None
    const srcRow = y * w * 4;
    if (hasAlpha) {
      raw.set(src.subarray(srcRow, srcRow + stride), dstRow + 1);
    } else {
      let d = dstRow + 1, s = srcRow;
      for (let x = 0; x < w; x++) {
        raw[d++] = src[s++];
        raw[d++] = src[s++];
        raw[d++] = src[s++];
        s++; // skip A
      }
    }
  }
  const ihdr = new Uint8Array(13);
  writeU32BE(ihdr, 0, w);
  writeU32BE(ihdr, 4, h);
  ihdr[8] = 8; // bit depth
  ihdr[9] = colorType;
  const idat = zlibStore(raw);
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const cIhdr = makePngChunk(73, 72, 68, 82, ihdr); // IHDR
  const cIdat = makePngChunk(73, 68, 65, 84, idat); // IDAT
  const cIend = makePngChunk(73, 69, 78, 68, new Uint8Array(0)); // IEND
  const out = new Uint8Array(sig.length + cIhdr.length + cIdat.length + cIend.length);
  let p = 0;
  out.set(sig, p); p += sig.length;
  out.set(cIhdr, p); p += cIhdr.length;
  out.set(cIdat, p); p += cIdat.length;
  out.set(cIend, p);
  return out;
}

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

// ---------------------------------------------------------------------------
// glTF 2.0 Binary (.glb) Exporter (PBR multi-map + optional SE(3) skin + animations, §5.11 compliant)
// ---------------------------------------------------------------------------
function poseToMat4ColMajor(pose, o = 0) {
  const w = pose[o], x = pose[o + 1], y = pose[o + 2], z = pose[o + 3];
  const tx = pose[o + 4], ty = pose[o + 5], tz = pose[o + 6];
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z;
  const wx = w * x, wy = w * y, wz = w * z;
  return [
    1 - 2 * (yy + zz), 2 * (xy + wz),     2 * (xz - wy),     0,
    2 * (xy - wz),     1 - 2 * (xx + zz), 2 * (yz + wx),     0,
    2 * (xz + wy),     2 * (yz - wx),     1 - 2 * (xx + yy), 0,
    tx,                ty,                tz,                1,
  ];
}

function hasNonZeroEmissive(rgbaBytes) {
  if (!rgbaBytes) return false;
  for (let i = 0; i < rgbaBytes.length; i += 4) {
    if (rgbaBytes[i] > 6 || rgbaBytes[i + 1] > 6 || rgbaBytes[i + 2] > 6) return true;
  }
  return false;
}

export function exportGLB(mesh, opts = {}) {
  const pos = mesh.positions instanceof Float32Array ? mesh.positions : new Float32Array(mesh.positions);
  const vCount = pos.length / 3;
  const nrm = mesh.normals instanceof Float32Array ? mesh.normals : computeSmoothNormals(pos, mesh.indices);
  const uvs = mesh.uvs instanceof Float32Array ? mesh.uvs : new Float32Array(vCount * 2);
  const useU32 = vCount > 65535 || mesh.indices instanceof Uint32Array;
  const idx = useU32
    ? (mesh.indices instanceof Uint32Array ? mesh.indices : new Uint32Array(mesh.indices))
    : (mesh.indices instanceof Uint16Array ? mesh.indices : new Uint16Array(mesh.indices));

  const texBundle = opts.textures || null;
  const tw = texBundle?.width || opts.albedo?.width || 0;
  const th = texBundle?.height || opts.albedo?.height || 0;

  let pngBytes = null;
  if (opts.pngBytes instanceof Uint8Array && opts.pngBytes.length > 0) {
    pngBytes = opts.pngBytes;
  } else if (texBundle?.albedo && tw && th) {
    pngBytes = encodePNGIsomorphic(tw, th, texBundle.albedo.data ?? texBundle.albedo);
  } else if (opts.albedo?.data && opts.albedo.width && opts.albedo.height) {
    pngBytes = encodePNGIsomorphic(opts.albedo.width, opts.albedo.height, opts.albedo.data);
  }
  const hasTexture = Boolean(pngBytes);

  const normalPng = texBundle?.normal && tw && th
    ? encodePNGIsomorphic(tw, th, texBundle.normal.data ?? texBundle.normal)
    : null;
  const ormPng = texBundle?.orm && tw && th
    ? encodePNGIsomorphic(tw, th, texBundle.orm.data ?? texBundle.orm)
    : null;
  const emRaw = texBundle?.emissive ? (texBundle.emissive.data ?? texBundle.emissive) : null;
  const emissivePng = emRaw && tw && th && hasNonZeroEmissive(emRaw)
    ? encodePNGIsomorphic(tw, th, emRaw)
    : null;

  const includeColors = (!hasTexture || opts.includeVertexColors === true)
    && mesh.colors && mesh.colors.length === vCount * 3;
  let col = null;
  if (includeColors) {
    col = new Float32Array(vCount * 3);
    for (let i = 0; i < col.length; i++) col[i] = srgbToLinear(clamp(mesh.colors[i], 0, 1));
  }

  const rig = opts.rig ?? mesh.rig ?? null;
  const hasSkin = Boolean(rig && rig.skeleton && rig.skeleton.count > 0 && mesh.joints && mesh.weights
    && mesh.joints.length === vCount * 4 && mesh.weights.length === vCount * 4);

  const bounds = computeMeshBounds({ positions: pos });
  const chunks = [];
  let offset = 0;
  const addView = (typedArr, target) => {
    const raw = new Uint8Array(typedArr.buffer, typedArr.byteOffset, typedArr.byteLength);
    const viewOffset = offset;
    const byteLength = raw.byteLength;
    const padded = pad4(byteLength);
    chunks.push({ raw, padded });
    offset += padded;
    const bv = { buffer: 0, byteOffset: viewOffset, byteLength };
    // Per glTF 2.0 §5.11: only vertex/index bufferViews may set target; image/IBM/anim bufferViews omit it
    if (target !== undefined) bv.target = target;
    return bv;
  };

  const bufferViews = [addView(pos, 34962), addView(nrm, 34962), addView(uvs, 34962)];
  const accessors = [
    { bufferView: 0, componentType: 5126, count: vCount, type: 'VEC3', min: bounds.min, max: bounds.max },
    { bufferView: 1, componentType: 5126, count: vCount, type: 'VEC3' },
    { bufferView: 2, componentType: 5126, count: vCount, type: 'VEC2' },
  ];
  const attributes = { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 };
  if (col) {
    attributes.COLOR_0 = accessors.length;
    bufferViews.push(addView(col, 34962));
    accessors.push({ bufferView: bufferViews.length - 1, componentType: 5126, count: vCount, type: 'VEC3' });
  }
  if (hasSkin) {
    const jArr = mesh.joints instanceof Uint16Array ? mesh.joints : Uint16Array.from(mesh.joints);
    const wArr = mesh.weights instanceof Float32Array ? mesh.weights : Float32Array.from(mesh.weights);
    attributes.JOINTS_0 = accessors.length;
    bufferViews.push(addView(jArr, 34962));
    accessors.push({ bufferView: bufferViews.length - 1, componentType: 5123, count: vCount, type: 'VEC4' });
    attributes.WEIGHTS_0 = accessors.length;
    bufferViews.push(addView(wArr, 34962));
    accessors.push({ bufferView: bufferViews.length - 1, componentType: 5126, count: vCount, type: 'VEC4' });
  }
  const idxAccessor = accessors.length;
  bufferViews.push(addView(idx, 34963));
  accessors.push({ bufferView: bufferViews.length - 1, componentType: useU32 ? 5125 : 5123, count: idx.length, type: 'SCALAR' });

  const rawImgs = opts.rawImages || null;
  const srcAlbedoImg = (!pngBytes && rawImgs?.albedo?.bytes?.length) ? rawImgs.albedo : null;
  const srcNormalImg = (!normalPng && rawImgs?.normal?.bytes?.length) ? rawImgs.normal : null;
  const srcOrmImg = (!ormPng && rawImgs?.orm?.bytes?.length) ? rawImgs.orm : null;
  const srcEmissiveImg = (!emissivePng && rawImgs?.emissive?.bytes?.length) ? rawImgs.emissive : null;
  const hasAnyOrm = Boolean(ormPng || srcOrmImg);
  const srcMat = opts.material || {};

  const pbrMat = {
    baseColorFactor: Array.isArray(srcMat.baseColorFactor) ? srcMat.baseColorFactor.slice(0, 4) : [1, 1, 1, 1],
    metallicFactor: hasAnyOrm ? 1.0 : clamp(opts.metallic ?? srcMat.metallicFactor ?? 0.16, 0, 1),
    roughnessFactor: hasAnyOrm ? 1.0 : clamp(opts.roughness ?? srcMat.roughnessFactor ?? 0.48, 0.04, 1),
  };

  const material = {
    name: 'VaektorPBR',
    doubleSided: opts.doubleSided ?? true,
    pbrMetallicRoughness: pbrMat,
  };

  const nodes = [hasSkin ? { name: opts.name || 'ImgToVAEKTOR', mesh: 0, skin: 0 } : { name: opts.name || 'ImgToVAEKTOR', mesh: 0 }];
  const sceneNodes = [0];

  const gltf = {
    asset: { version: '2.0', generator: hasSkin ? 'VÆKTOR RigMesh-3D v2.0 (SE(3) DQS + PBR)' : 'ImgToVAEKTOR v2.1 (SOLID+Pareto+Textured)' },
    scene: 0,
    scenes: [{ nodes: sceneNodes }],
    nodes,
    materials: [material],
    meshes: [{ name: opts.name || 'ImgToVAEKTOR', primitives: [{ attributes, indices: idxAccessor, material: 0 }] }],
    buffers: [],
    bufferViews,
    accessors,
  };

  // Embed textures (Albedo, Normal, ORM shared for MetallicRoughness + Occlusion, Emissive)
  if (hasTexture || normalPng || ormPng || emissivePng || srcAlbedoImg || srcNormalImg || srcOrmImg || srcEmissiveImg) {
    gltf.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }];
    gltf.images = [];
    gltf.textures = [];
    const addTex = (bytes, mimeType = 'image/png') => {
      const bvIdx = bufferViews.length;
      bufferViews.push(addView(bytes, undefined));
      const imgIdx = gltf.images.length;
      gltf.images.push({ bufferView: bvIdx, mimeType });
      const texIdx = gltf.textures.length;
      gltf.textures.push({ sampler: 0, source: imgIdx });
      return texIdx;
    };
    if (pngBytes) {
      pbrMat.baseColorTexture = { index: addTex(pngBytes, 'image/png') };
    } else if (srcAlbedoImg) {
      pbrMat.baseColorTexture = { index: addTex(srcAlbedoImg.bytes, srcAlbedoImg.mimeType || 'image/png') };
    }
    if (normalPng) {
      material.normalTexture = { index: addTex(normalPng, 'image/png'), scale: 1.0 };
    } else if (srcNormalImg) {
      material.normalTexture = { index: addTex(srcNormalImg.bytes, srcNormalImg.mimeType || 'image/png'), scale: 1.0 };
    }
    if (ormPng) {
      const ormIdx = addTex(ormPng, 'image/png');
      pbrMat.metallicRoughnessTexture = { index: ormIdx };
      material.occlusionTexture = { index: ormIdx, strength: 1.0 };
    } else if (srcOrmImg) {
      const ormIdx = addTex(srcOrmImg.bytes, srcOrmImg.mimeType || 'image/png');
      pbrMat.metallicRoughnessTexture = { index: ormIdx };
      material.occlusionTexture = { index: ormIdx, strength: 1.0 };
    }
    if (emissivePng) {
      material.emissiveTexture = { index: addTex(emissivePng, 'image/png') };
      material.emissiveFactor = [1.0, 1.0, 1.0];
    } else if (srcEmissiveImg) {
      material.emissiveTexture = { index: addTex(srcEmissiveImg.bytes, srcEmissiveImg.mimeType || 'image/png') };
      material.emissiveFactor = Array.isArray(srcMat.emissiveFactor) && srcMat.emissiveFactor.some((v) => v > 0)
        ? srcMat.emissiveFactor.slice(0, 3)
        : [1.0, 1.0, 1.0];
    }
  }

  // Embed skeleton bone hierarchy (2-pass wiring + restPoses rotation + §5.28 skeleton) + IBMs + animations
  if (hasSkin) {
    const skel = rig.skeleton;
    const nBones = skel.count;
    const jointIndices = new Array(nBones);
    const rootIndices = [];
    const ibm = new Float32Array(nBones * 16);

    // Pass 1: create all bone nodes (preserve non-identity restPose rotation in glTF [x,y,z,w] order!)
    for (let b = 0; b < nBones; b++) {
      const nodeIdx = nodes.length;
      jointIndices[b] = nodeIdx;
      const o = b * 7;
      const qw = skel.restPoses[o], qx = skel.restPoses[o + 1], qy = skel.restPoses[o + 2], qz = skel.restPoses[o + 3];
      const node = {
        name: skel.names[b],
        translation: [skel.restPoses[o + 4], skel.restPoses[o + 5], skel.restPoses[o + 6]],
      };
      if (Math.abs(qx) > 1e-6 || Math.abs(qy) > 1e-6 || Math.abs(qz) > 1e-6 || Math.abs(qw - 1) > 1e-6) {
        const ql = Math.hypot(qw, qx, qy, qz) || 1;
        node.rotation = [qx / ql, qy / ql, qz / ql, qw / ql];
      }
      nodes.push(node);
      ibm.set(poseToMat4ColMajor(skel.invBindPoses, o), b * 16);
    }
    // Pass 2: wire parent->children links regardless of ordering
    for (let b = 0; b < nBones; b++) {
      const p = skel.parents[b];
      if (p < 0 || p >= nBones) {
        rootIndices.push(jointIndices[b]);
        sceneNodes.push(jointIndices[b]);
      } else {
        const pNode = nodes[jointIndices[p]];
        if (!pNode.children) pNode.children = [];
        pNode.children.push(jointIndices[b]);
      }
    }

    const ibmBv = bufferViews.length;
    bufferViews.push(addView(ibm, undefined));
    const ibmAcc = accessors.length;
    accessors.push({ bufferView: ibmBv, componentType: 5126, count: nBones, type: 'MAT4' });

    const skinObj = {
      name: 'VaektorSE3Rig',
      inverseBindMatrices: ibmAcc,
      joints: jointIndices,
    };
    // Per glTF 2.0 §5.28: omit skin.skeleton when there are multiple root joints
    if (rootIndices.length === 1) skinObj.skeleton = rootIndices[0];
    gltf.skins = [skinObj];

    const isDefaultHumanoid20 = nBones === 20
      && skel.names?.includes('pelvis')
      && skel.names?.includes('lUpperArm')
      && skel.names?.includes('rUpperArm')
      && skel.names?.includes('lThigh')
      && skel.names?.includes('rThigh');
    const isProceduralArchetype = Boolean(
      (rig.skeletonType && SKELETON_TYPES.includes(rig.skeletonType)) || isDefaultHumanoid20,
    );
    const customAnims = opts.animations && typeof opts.animations === 'object' ? opts.animations : null;

    if (opts.includeAnimations !== false && (customAnims || isProceduralArchetype)) {
      const clipNames = Array.isArray(opts.animationNames)
        ? opts.animationNames
        : (customAnims ? Object.keys(customAnims) : ['idle', 'walk', 'combat']);
      const animations = [];
      for (const cn of clipNames) {
        const baked = customAnims?.[cn] ?? (isProceduralArchetype ? bakeClipKeyframes(rig, cn, opts.animationFps ?? 15) : null);
        if (!baked || !baked.times || baked.times.length === 0) continue;
        const timesF32 = baked.times instanceof Float32Array ? baked.times : Float32Array.from(baked.times);
        const tBv = bufferViews.length;
        bufferViews.push(addView(timesF32, undefined));
        const tAcc = accessors.length;
        accessors.push({
          bufferView: tBv,
          componentType: 5126,
          count: timesF32.length,
          type: 'SCALAR',
          min: [timesF32[0]],
          max: [timesF32[timesF32.length - 1]],
        });
        const samplers = [];
        const channels = [];
        for (let b = 0; b < nBones; b++) {
          const rRaw = baked.boneRotations?.[b];
          if (rRaw && rRaw.length >= timesF32.length * 4) {
            const rArr = rRaw instanceof Float32Array ? rRaw : Float32Array.from(rRaw);
            const rBv = bufferViews.length;
            bufferViews.push(addView(rArr, undefined));
            const rAcc = accessors.length;
            accessors.push({ bufferView: rBv, componentType: 5126, count: timesF32.length, type: 'VEC4' });
            const sIdx = samplers.length;
            samplers.push({ input: tAcc, interpolation: 'LINEAR', output: rAcc });
            channels.push({ sampler: sIdx, target: { node: jointIndices[b], path: 'rotation' } });
          }
          const tRaw = baked.boneTranslations?.[b];
          if (tRaw && tRaw.length >= timesF32.length * 3) {
            const tArr = tRaw instanceof Float32Array ? tRaw : Float32Array.from(tRaw);
            const trBv = bufferViews.length;
            bufferViews.push(addView(tArr, undefined));
            const trAcc = accessors.length;
            accessors.push({ bufferView: trBv, componentType: 5126, count: timesF32.length, type: 'VEC3' });
            const sIdx = samplers.length;
            samplers.push({ input: tAcc, interpolation: 'LINEAR', output: trAcc });
            channels.push({ sampler: sIdx, target: { node: jointIndices[b], path: 'translation' } });
          }
        }
        if (channels.length > 0) {
          animations.push({ name: baked.name || cn, samplers, channels });
        }
      }
      if (animations.length) gltf.animations = animations;
    }
  }

  gltf.buffers = [{ byteLength: offset }];

  const jsonBytesRaw = new TextEncoder().encode(JSON.stringify(gltf));
  const jsonPaddedLen = pad4(jsonBytesRaw.byteLength);
  const totalLen = 12 + 8 + jsonPaddedLen + 8 + offset;

  const out = new Uint8Array(totalLen);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, totalLen, true);
  dv.setUint32(12, jsonPaddedLen, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(jsonBytesRaw, 20);
  out.fill(0x20, 20 + jsonBytesRaw.byteLength, 20 + jsonPaddedLen);

  const binHdr = 20 + jsonPaddedLen;
  dv.setUint32(binHdr, offset, true);
  dv.setUint32(binHdr + 4, 0x004e4942, true);
  let cursor = binHdr + 8;
  for (const c of chunks) {
    out.set(c.raw, cursor);
    cursor += c.padded;
  }
  return out;
}

export function exportOBJFromAsset(asset) {
  return exportOBJ(asset.mesh, asset.slug || asset.name || 'img_to_vaektor');
}

export function generateVaektorCode(asset, opts = {}) {
  const mode = asset?.mode || opts.mode || 'relief';
  const name = asset?.name || opts.name || 'ImgToVÆKTOR Asset';
  const o = asset?.options || {};
  const isRigged = mode === 'articulated' || Boolean(asset?.rig || asset?.mesh?.rig);
  if (isRigged) {
    const skeletonType = opts.skeletonType ?? asset?.rig?.skeletonType ?? asset?.mesh?.rigMeta?.skeletonType ?? o.skeletonType ?? 'auto';
    return `// Auto-generated by VÆKTOR RigMesh-3D (${skeletonType}) — Zero-Three.js Raw WebGL2 GPU-DQS PBR Scene
import {
  createGL2, createOrbitCamera, createPostFX, createBackdrop,
  createStudioFloor, createPBRTextureBundle, createSkinnedRenderer,
} from './vaektor-gl2.mjs';
import {
  adaptModelToVaektorRig, sampleArticulatedPose, createPresetImage, imageSourceToRGBA,
} from './engine/img-to-vaektor.mjs';

const canvas = document.getElementById('c');
const { gl, resize } = createGL2(canvas);
const cam = createOrbitCamera(canvas, { yaw: 0.25, pitch: 0.14, dist: 3.9, target: [0, 0, 0] });
const post = createPostFX(gl, { samples: 4, exposure: 1.06, bloomTight: 0.18, bloomWide: 0.10 });
const backdrop = createBackdrop(gl, { hdr: true, stars: 0.28, glow: [0.06, 0.12, 0.20] });
const floor = createStudioFloor(gl, { y: -1.04, extent: 18 });

// Accepts { front, back }, single image/turnaround sheet, OR real .glb bytes!
const rgba = imageSourceToRGBA(createPresetImage('neon-crest', 128), 384);
const asset = adaptModelToVaektorRig(rgba, {
  name: ${JSON.stringify(name)},
  skeletonType: ${JSON.stringify(skeletonType)},
  resolution: ${o.resolution ?? 72},
  normalStrength: ${o.normalStrength ?? 2.6},
  roughness: ${o.roughness ?? 0.44},
  metallic: ${o.metallic ?? 0.32},
});

const tex = createPBRTextureBundle(gl, asset.textures, { clamp: true });
const actor = createSkinnedRenderer(gl, asset.mesh, ${Math.max(32, asset?.rig?.boneCount ?? 20)});

let t0 = performance.now();
function frame(now) {
  const t = (now - t0) * 0.001;
  const aspect = resize();
  cam.update(aspect);
  const pose = sampleArticulatedPose(asset.rig, 'walk', t);

  post.begin(canvas.width, canvas.height);
  backdrop.draw(t);
  floor.draw(cam, [2.5, 2.8, 3.2], [1.0, 0.92, 0.82], [-2.5, 1.8, -2.0], [0.22, 0.68, 1.0]);
  actor.draw(cam, pose.skinDualQuats, tex, { doubleSided: true, normalScale: 1.15, rimCol: [0.22, 0.58, 0.96] });
  post.end({ grade: 'neutral' });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
`;
  }
  return `// Auto-generated by ImgToVÆKTOR — Zero-Three.js Raw WebGL2 HDR Scene
import {
  createGL2, createOrbitCamera, createPostFX, createBackdrop,
  createStudioFloor, createPBRTextureBundle, createTexturedMesh,
} from './vaektor-gl2.mjs';
import { imgToVaektor, createPresetImage, imageSourceToRGBA } from './engine/img-to-vaektor.mjs';

const canvas = document.getElementById('c');
const { gl, resize } = createGL2(canvas);
const cam = createOrbitCamera(canvas, { yaw: 0.45, pitch: 0.22, dist: 3.4, target: [0, 0, 0] });
const post = createPostFX(gl, { samples: 4, exposure: 1.08, bloomTight: 0.24, bloomWide: 0.14 });
const backdrop = createBackdrop(gl, { hdr: true, stars: 0.35, glow: [0.16, 0.06, 0.03] });
const floor = createStudioFloor(gl, { y: -1.18, extent: 18 });

// Swap createPresetImage(...) for any <img>, <canvas>, ImageBitmap, or { width, height, data }:
const rgba = imageSourceToRGBA(createPresetImage('neon-crest', 128), 256);
const asset = imgToVaektor(rgba, {
  name: ${JSON.stringify(name)},
  mode: ${JSON.stringify(mode)},
  resolution: ${o.resolution ?? 64},
  depthScale: ${o.depthScale ?? 0.42},
  thickness: ${o.thickness ?? 0.08},
  normalStrength: ${o.normalStrength ?? 2.4},
  roughness: ${o.roughness ?? 0.48},
  metallic: ${o.metallic ?? 0.16},
  segmentBackground: ${Boolean(o.segmentBackground ?? true)},
  bgThreshold: ${o.bgThreshold ?? 34},
  invertDepth: ${Boolean(o.invertDepth ?? false)},
  layers: ${o.layers ?? 4},
});

const tex = createPBRTextureBundle(gl, asset.textures, { clamp: true });
const mesh = createTexturedMesh(gl, asset.mesh, { doubleSided: true });

let t0 = performance.now();
function frame(now) {
  const t = (now - t0) * 0.001;
  const aspect = resize();
  cam.update(aspect);
  const half = t * 0.28;
  const pose = [Math.cos(half), 0, Math.sin(half), 0, 0, 0, 0];

  post.begin(canvas.width, canvas.height);
  backdrop.draw(t);
  floor.draw(cam, [2.5, 2.2, 3.0], [1.0, 0.42, 0.16], [-2.5, 1.5, -2.0], [0.18, 0.72, 1.0]);
  mesh.draw(cam, tex, { pose, normalScale: 1.15, rimCol: [0.22, 0.55, 0.95] });
  post.end({ grade: 'neutral' });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
`;
}

// ---------------------------------------------------------------------------
// Standalone Single-File Zero-CDN Raw WebGL2 HTML (supports PBR maps + GPU DQS clips!)
// ---------------------------------------------------------------------------
export function generateVaektorHTML(asset, opts = {}) {
  const m = asset.mesh;
  const pos = m.positions instanceof Float32Array ? m.positions : new Float32Array(m.positions);
  const vCount = (pos.length / 3) | 0;
  const nrm = m.normals instanceof Float32Array ? m.normals : computeSmoothNormals(pos, m.indices);
  const col = m.colors && m.colors.length === vCount * 3
    ? (m.colors instanceof Float32Array ? m.colors : new Float32Array(m.colors))
    : new Float32Array(vCount * 3).fill(0.85);
  const hasUv = Boolean(m.uvs && m.uvs.length === vCount * 2);
  const uvs = hasUv ? (m.uvs instanceof Float32Array ? m.uvs : new Float32Array(m.uvs)) : new Float32Array(vCount * 2);
  const useU32 = vCount > 65535 || m.indices instanceof Uint32Array;
  const idx = useU32
    ? (m.indices instanceof Uint32Array ? m.indices : new Uint32Array(m.indices))
    : (m.indices instanceof Uint16Array ? m.indices : new Uint16Array(m.indices));

  const rig = asset.rig ?? m.rig ?? null;
  const nBones = rig?.skeleton?.count ?? 0;
  const hasSkin = Boolean(rig && nBones > 0 && nBones <= 48 && m.joints && m.weights
    && m.joints.length === vCount * 4 && m.weights.length === vCount * 4);

  const b64Pos = bytesToBase64(new Uint8Array(pos.buffer, pos.byteOffset, pos.byteLength));
  const b64Nrm = bytesToBase64(new Uint8Array(nrm.buffer, nrm.byteOffset, nrm.byteLength));
  const b64Col = bytesToBase64(new Uint8Array(col.buffer, col.byteOffset, col.byteLength));
  const b64Uv = bytesToBase64(new Uint8Array(uvs.buffer, uvs.byteOffset, uvs.byteLength));
  const b64Idx = bytesToBase64(new Uint8Array(idx.buffer, idx.byteOffset, idx.byteLength));

  const encodeImgDataURI = (texField, rawField) => {
    if (texField && asset.textures?.width && asset.textures?.height) {
      const png = encodePNGIsomorphic(asset.textures.width, asset.textures.height, texField.data ?? texField);
      return `data:image/png;base64,${bytesToBase64(png)}`;
    }
    if (rawField?.bytes?.length) {
      const rawMime = String(rawField.mimeType || '').trim().toLowerCase();
      const safeMime = /^image\/(png|jpeg|webp)$/.test(rawMime) ? rawMime : 'image/png';
      return `data:${safeMime};base64,${bytesToBase64(rawField.bytes)}`;
    }
    return '';
  };

  const dataTex = hasUv ? encodeImgDataURI(asset.textures?.albedo, asset.rawImages?.albedo) : '';
  const dataNrm = hasUv ? encodeImgDataURI(asset.textures?.normal, asset.rawImages?.normal) : '';
  const dataOrm = hasUv ? encodeImgDataURI(asset.textures?.orm, asset.rawImages?.orm) : '';
  const emRaw = asset.textures?.emissive ? (asset.textures.emissive.data ?? asset.textures.emissive) : null;
  const dataEmi = hasUv && (emRaw && hasNonZeroEmissive(emRaw))
    ? encodeImgDataURI(asset.textures.emissive, null)
    : (hasUv ? encodeImgDataURI(null, asset.rawImages?.emissive) : '');

  const safeJsonForScript = (v) => JSON.stringify(v)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

  const clipSlug = (raw) => {
    const s = String(raw ?? '').toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
    return s || 'clip';
  };

  let b64Jnt = '', b64Wgt = '';
  let clipJSON = 'null';
  const clipButtons = [];
  if (hasSkin) {
    const jU16 = m.joints instanceof Uint16Array ? m.joints : Uint16Array.from(m.joints);
    const wF32 = m.weights instanceof Float32Array ? m.weights : Float32Array.from(m.weights);
    b64Jnt = bytesToBase64(new Uint8Array(jU16.buffer, jU16.byteOffset, jU16.byteLength));
    b64Wgt = bytesToBase64(new Uint8Array(wF32.buffer, wF32.byteOffset, wF32.byteLength));
    const clipsObj = {};
    const restDQ = new Float32Array(nBones * 8);
    for (let b = 0; b < nBones; b++) restDQ[b * 8] = 1;
    clipsObj.rest = { duration: 1, frames: 1, data: bytesToBase64(new Uint8Array(restDQ.buffer)) };
    const usedClipKeys = new Set(['rest']);
    const availClips = Array.isArray(asset.clips) ? asset.clips.filter((c) => c.name !== 'a_pose') : [];
    for (const c of availClips.slice(0, 3)) {
      const fps = 12;
      const frames = Math.max(4, Math.ceil(c.duration * fps));
      const buf = new Float32Array(frames * nBones * 8);
      for (let f = 0; f < frames; f++) {
        const t = (f / frames) * c.duration;
        const pose = sampleArticulatedPose(rig, c.name, t);
        buf.set(pose.skinDualQuats.subarray(0, nBones * 8), f * nBones * 8);
      }
      const baseKey = clipSlug(c.name);
      let key = baseKey;
      let suf = 1;
      while (usedClipKeys.has(key)) { key = `${baseKey}_${suf++}`; }
      usedClipKeys.add(key);
      clipsObj[key] = {
        duration: c.duration,
        frames,
        data: bytesToBase64(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)),
      };
      clipButtons.push({ name: key, label: escapeHtml((c.label || c.name).toUpperCase()) });
    }
    clipJSON = safeJsonForScript({ bones: nBones, clips: clipsObj });
  }

  const palettes = {
    dark: {
      bg: '#07070a', clear: [0.028, 0.028, 0.042], ink: '#f4f4f2', muted: '#a1a1aa',
      accent: '#ff6a2b', card: 'rgba(10,10,16,.76)', border: 'rgba(255,255,255,.14)',
      btnBg: 'rgba(16,16,24,.80)', btnBorder: 'rgba(255,255,255,.22)', wire: 'rgba(255,140,86,.85)',
    },
    paper: {
      bg: '#f3ede2', clear: [0.953, 0.929, 0.886], ink: '#1e1b18', muted: '#5c534a',
      accent: '#b84a27', card: 'rgba(250,246,238,.88)', border: 'rgba(30,27,24,.18)',
      btnBg: 'rgba(244,238,226,.92)', btnBorder: 'rgba(30,27,24,.24)', wire: 'rgba(184,74,39,.78)',
    },
    brass: {
      bg: '#0d1014', clear: [0.051, 0.063, 0.078], ink: '#ede2c6', muted: '#a99e84',
      accent: '#d4a24c', card: 'rgba(15,19,25,.84)', border: 'rgba(212,162,76,.30)',
      btnBg: 'rgba(18,23,30,.86)', btnBorder: 'rgba(212,162,76,.34)', wire: 'rgba(212,162,76,.82)',
    },
  };
  const palKey = Object.prototype.hasOwnProperty.call(palettes, opts.palette) ? opts.palette : 'dark';
  const pal = palettes[palKey];

  const title = escapeHtml(asset.name || 'ImgToVÆKTOR Scene');
  const dist = Math.max(2.6, (asset.bounds?.radius ?? 1) * 2.55).toFixed(2);
  const rough = clamp(asset.material?.roughnessFactor ?? asset.options?.roughness ?? 0.48, 0.06, 0.98).toFixed(2);
  const metal = clamp(asset.material?.metallicFactor ?? asset.options?.metallic ?? 0.16, 0, 1).toFixed(2);
  const clearRGB = pal.clear.join(',');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${title} — ImgToVÆKTOR</title>
<style>
  :root{--bg:${pal.bg};--ink:${pal.ink};--muted:${pal.muted};--accent:${pal.accent};--card:${pal.card};--border:${pal.border};--btn-bg:${pal.btnBg};--btn-border:${pal.btnBorder}}
  *{box-sizing:border-box}
  html,body{margin:0;height:100dvh;overflow:hidden;background:var(--bg);color:var(--ink);font-family:ui-sans-serif,system-ui,-apple-system,sans-serif}
  canvas{display:block;width:100%;height:100%;touch-action:none;cursor:grab}
  canvas:active{cursor:grabbing}
  .hud{position:fixed;left:max(12px,env(safe-area-inset-left));right:max(12px,env(safe-area-inset-right));bottom:max(12px,env(safe-area-inset-bottom));display:flex;flex-wrap:wrap;justify-content:space-between;align-items:end;gap:10px;pointer-events:none}
  .card{pointer-events:auto;max-width:100%;padding:10px 14px;background:var(--card);border:1px solid var(--border);backdrop-filter:blur(10px);border-radius:8px;font-size:12px}
  .title{font-weight:700;letter-spacing:.08em;text-transform:uppercase;font-size:11px;color:var(--accent);overflow-wrap:anywhere}
  .meta{color:var(--muted);font-family:ui-monospace,SFMono-Regular,monospace;font-size:11px;margin-top:2px;font-variant-numeric:tabular-nums}
  .btns{pointer-events:auto;display:flex;flex-wrap:wrap;gap:6px}
  button{min-height:32px;padding:7px 11px;border-radius:6px;border:1px solid var(--btn-border);background:var(--btn-bg);color:var(--ink);font:600 11px ui-monospace,monospace;letter-spacing:.06em;cursor:pointer;transition:border-color .15s ease,color .15s ease}
  button:hover{border-color:var(--accent);color:var(--accent)}
  button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
  @media (prefers-reduced-motion: reduce){button{transition:none}}
</style>
</head>
<body>
<canvas id="c"></canvas>
<div class="hud">
  <div class="card">
    <div class="title">${title} · ${escapeHtml(asset.mode)}</div>
    <div class="meta" id="metaLine">${vCount.toLocaleString()} verts · ${(idx.length / 3).toLocaleString()} tris${hasSkin ? ` · ${nBones} bones DQS` : ''} · Zero-Three.js Raw WebGL2</div>
  </div>
  <div class="btns">
    ${clipButtons.map((cb) => `<button class="clipBtn" data-clip="${escapeHtml(cb.name)}">${cb.label}</button>`).join('')}
    <button id="spinBtn">SPIN: ON</button>
    <button id="wireBtn">WIRE</button>
    <button id="resetBtn">RESET</button>
  </div>
</div>
<script>
const B64_POS="${b64Pos}";
const B64_NRM="${b64Nrm}";
const B64_COL="${b64Col}";
const B64_UV="${b64Uv}";
const B64_IDX="${b64Idx}";
const B64_JNT="${b64Jnt}";
const B64_WGT="${b64Wgt}";
const DATA_TEX="${dataTex}";
const DATA_NRM="${dataNrm}";
const DATA_ORM="${dataOrm}";
const DATA_EMI="${dataEmi}";
const HAS_SKIN=${hasSkin ? 'true' : 'false'};
const RIG_DATA=${clipJSON};
const USE_U32=${useU32 ? 'true' : 'false'};
const PAL_BG="${pal.bg}";
const PAL_WIRE="${pal.wire}";
const b64=(s)=>{const b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u.buffer;};
const pos=new Float32Array(b64(B64_POS));
const nrm=new Float32Array(b64(B64_NRM));
const col=new Float32Array(b64(B64_COL));
const uvs=new Float32Array(b64(B64_UV));
const idx=USE_U32?new Uint32Array(b64(B64_IDX)):new Uint16Array(b64(B64_IDX));
const metaLine=document.getElementById('metaLine');
const baseMeta=metaLine.textContent;
const prmQuery=window.matchMedia?window.matchMedia('(prefers-reduced-motion: reduce)'):null;
let reducedMotion=Boolean(prmQuery&&prmQuery.matches);
const coarseQuery=window.matchMedia?window.matchMedia('(pointer: coarse)'):null;
const getDpr=()=>{const cap=coarseQuery&&coarseQuery.matches?1.5:2.0;return Math.min(window.devicePixelRatio||1,cap);};
let cvs=document.getElementById('c');
let yaw=0.35,pitch=0.18,dist=${dist},spin=!reducedMotion,wire=false,drag=false,lx=0,ly=0,ptrs=new Map(),pd=0;
let ang=0,last=performance.now(),paused=Boolean(document.hidden),rafId=0,mode='webgl2',glLost=false,lossTimer=0;
const syncSpinLabel=()=>{const b=document.getElementById('spinBtn');if(b)b.textContent='SPIN: '+(spin?'ON':'OFF');};
syncSpinLabel();
const bindInput=(el)=>{
  el.onpointerdown=e=>{ptrs.set(e.pointerId,[e.clientX,e.clientY]);el.setPointerCapture?.(e.pointerId);if(ptrs.size===1){drag=true;lx=e.clientX;ly=e.clientY;}else{drag=false;const a=[...ptrs.values()];pd=Math.hypot(a[1][0]-a[0][0],a[1][1]-a[0][1]);}};
  el.onpointermove=e=>{if(!ptrs.has(e.pointerId))return;ptrs.set(e.pointerId,[e.clientX,e.clientY]);if(ptrs.size>=2){const a=[...ptrs.values()],nd=Math.hypot(a[1][0]-a[0][0],a[1][1]-a[0][1]);if(pd>6)dist=Math.max(1.2,Math.min(14,dist*(pd/nd)));pd=nd;}else if(drag){yaw-=(e.clientX-lx)*0.007;pitch=Math.max(-1.35,Math.min(1.35,pitch+(e.clientY-ly)*0.007));lx=e.clientX;ly=e.clientY;}};
  el.onpointerup=el.onpointercancel=e=>{ptrs.delete(e.pointerId);if(ptrs.size<2)pd=0;if(ptrs.size===0)drag=false;};
  el.onwheel=e=>{e.preventDefault();dist=Math.max(1.2,Math.min(14,dist*(1+Math.sign(e.deltaY)*0.1)));};
};
bindInput(cvs);
document.getElementById('spinBtn').onclick=()=>{spin=!spin;syncSpinLabel();};
document.getElementById('wireBtn').onclick=()=>{wire=!wire;};
document.getElementById('resetBtn').onclick=()=>{yaw=0.35;pitch=0.18;dist=${dist};ang=0;};
if(prmQuery){const onPrm=()=>{reducedMotion=Boolean(prmQuery.matches);if(reducedMotion){spin=false;syncSpinLabel();}};if(prmQuery.addEventListener)prmQuery.addEventListener('change',onPrm);else if(prmQuery.addListener)prmQuery.addListener(onPrm);}
const mul=(a,b)=>{const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o;};
const persp=(f,a,n,fa)=>{const t=1/Math.tan(f/2);return new Float32Array([t/a,0,0,0,0,t,0,0,0,0,(fa+n)/(n-fa),-1,0,0,2*fa*n/(n-fa),0]);};
const look=(e,tg)=>{const z=[e[0]-tg[0],e[1]-tg[1],e[2]-tg[2]],zl=Math.hypot(...z)||1;z[0]/=zl;z[1]/=zl;z[2]/=zl;const x=[z[2],0,-z[0]],xl=Math.hypot(...x)||1;x[0]/=xl;x[1]/=xl;x[2]/=xl;const y=[z[1]*x[2]-z[2]*x[1],z[2]*x[0]-z[0]*x[2],z[0]*x[1]-z[1]*x[0]];return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-(x[0]*e[0]+x[1]*e[1]+x[2]*e[2]),-(y[0]*e[0]+y[1]*e[1]+y[2]*e[2]),-(z[0]*e[0]+z[1]*e[1]+z[2]*e[2]),1]);};
let drawFn=null;
const schedule=()=>{if(!paused&&!rafId&&drawFn)rafId=requestAnimationFrame(tick);};
const stopLoop=()=>{if(rafId){cancelAnimationFrame(rafId);rafId=0;}};
const tick=(now)=>{
  rafId=0;
  if(paused||!drawFn)return;
  const dt=Math.min(0.05,Math.max(0,(now-last)*0.001));last=now;
  drawFn(dt);
  schedule();
};
const setPaused=(p)=>{paused=Boolean(p);if(paused)stopLoop();else{last=performance.now();schedule();}};
document.addEventListener('visibilitychange',()=>setPaused(document.hidden));
window.addEventListener('pagehide',()=>setPaused(true));
window.addEventListener('pageshow',()=>setPaused(Boolean(document.hidden)));

let activeClip='rest',clipT=0;
document.querySelectorAll('.clipBtn').forEach(btn=>{btn.onclick=()=>{activeClip=btn.dataset.clip;clipT=0;};});

function startCanvas2DFallback(){
  if(mode==='canvas2d')return;
  mode='canvas2d';window.__renderBackend='canvas2d';window.__texReady=true;window.__glErr=0;
  if(lossTimer){clearTimeout(lossTimer);lossTimer=0;}
  const next=cvs.cloneNode(false);
  if(cvs.parentNode)cvs.parentNode.replaceChild(next,cvs);
  cvs=next;bindInput(cvs);
  const ctx=cvs.getContext('2d');
  metaLine.textContent=baseMeta.replace('Raw WebGL2','Canvas2D Fallback');
  const vc=(pos.length/3)|0;
  const sx=new Float32Array(vc),sy=new Float32Array(vc),sz=new Float32Array(vc),sw=new Float32Array(vc);
  const triCount=(idx.length/3)|0;
  const order=new Int32Array(triCount);
  const triZ=new Float32Array(triCount);
  for(let i=0;i<triCount;i++)order[i]=i;
  drawFn=(dt)=>{
    if(!ctx)return;
    if(spin&&!drag&&!reducedMotion)ang+=dt*0.42;
    const dpr=getDpr(),w=Math.max(1,(cvs.clientWidth||innerWidth)*dpr|0),h=Math.max(1,(cvs.clientHeight||innerHeight)*dpr|0);
    if(cvs.width!==w||cvs.height!==h){cvs.width=w;cvs.height=h;}
    ctx.fillStyle=PAL_BG;ctx.fillRect(0,0,w,h);
    const cp=Math.cos(pitch),eye=[Math.sin(yaw)*cp*dist,Math.sin(pitch)*dist,Math.cos(yaw)*cp*dist];
    const vp=mul(persp(0.75,w/h,0.1,50),look(eye,[0,0,0]));
    const ca=Math.cos(ang),sa=Math.sin(ang);
    for(let i=0;i<vc;i++){
      const o=i*3,px=pos[o]*ca+pos[o+2]*sa,py=pos[o+1],pz=-pos[o]*sa+pos[o+2]*ca;
      const cw=vp[3]*px+vp[7]*py+vp[11]*pz+vp[15];
      sw[i]=cw;
      if(cw>1e-4){
        const nx=(vp[0]*px+vp[4]*py+vp[8]*pz+vp[12])/cw;
        const ny=(vp[1]*px+vp[5]*py+vp[9]*pz+vp[13])/cw;
        const nz=(vp[2]*px+vp[6]*py+vp[10]*pz+vp[14])/cw;
        sx[i]=(nx*0.5+0.5)*w;sy[i]=(0.5-ny*0.5)*h;sz[i]=nz;
      }
    }
    for(let t=0;t<triCount;t++){
      const k=t*3,a=idx[k],b=idx[k+1],c=idx[k+2];
      triZ[t]=(sw[a]>1e-4&&sw[b]>1e-4&&sw[c]>1e-4)?(sz[a]+sz[b]+sz[c])/3:99;
    }
    order.sort((a,b)=>triZ[b]-triZ[a]);
    ctx.lineWidth=Math.max(0.75,dpr*0.65);
    for(let i=0;i<triCount;i++){
      const t=order[i];if(triZ[t]>=90)continue;
      const k=t*3,a=idx[k],b=idx[k+1],c=idx[k+2];
      if(wire){
        ctx.strokeStyle=PAL_WIRE;
        ctx.beginPath();ctx.moveTo(sx[a],sy[a]);ctx.lineTo(sx[b],sy[b]);ctx.lineTo(sx[c],sy[c]);ctx.closePath();ctx.stroke();
      }else{
        const oa=a*3,ob=b*3,oc=c*3;
        const nxx=(nrm[oa]+nrm[ob]+nrm[oc])/3,nyy=(nrm[oa+1]+nrm[ob+1]+nrm[oc+1])/3,nzz=(nrm[oa+2]+nrm[ob+2]+nrm[oc+2])/3;
        const rnx=nxx*ca+nzz*sa,rny=nyy,rnz=-nxx*sa+nzz*ca;
        const nl=Math.hypot(rnx,rny,rnz)||1;
        const l1=Math.max(0,(rnx*0.42+rny*0.56+rnz*0.71)/nl),l2=Math.max(0,(-rnx*0.68+rny*0.34-rnz*0.51)/nl);
        const shade=0.28+l1*0.72+l2*0.24;
        const cr=Math.min(255,((col[oa]+col[ob]+col[oc])/3*255*shade)|0);
        const cg=Math.min(255,((col[oa+1]+col[ob+1]+col[oc+1])/3*255*shade)|0);
        const cb=Math.min(255,((col[oa+2]+col[ob+2]+col[oc+2])/3*255*shade)|0);
        ctx.fillStyle='rgb('+cr+','+cg+','+cb+')';
        ctx.strokeStyle='rgba('+cr+','+cg+','+cb+',0.6)';
        ctx.beginPath();ctx.moveTo(sx[a],sy[a]);ctx.lineTo(sx[b],sy[b]);ctx.lineTo(sx[c],sy[c]);ctx.closePath();ctx.fill();ctx.stroke();
      }
    }
  };
  schedule();
}

function initGL(gl){
  window.__renderBackend='webgl2';
  const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o));return o;};
  const prog=gl.createProgram();
  gl.attachShader(prog,sh(gl.VERTEX_SHADER,\`#version 300 es
layout(location=0)in vec3 aP;layout(location=1)in vec3 aN;layout(location=2)in vec3 aC;layout(location=3)in vec2 aU;
${hasSkin ? `layout(location=4)in uvec4 aJ;layout(location=5)in vec4 aW;uniform vec4 uDQ[96];` : ''}
uniform mat4 uVP;uniform vec4 uQ;out vec3 vW;out vec3 vN;out vec3 vC;out vec2 vU;
vec3 qr(vec4 q,vec3 v){vec3 t=2.*cross(q.yzw,v);return v+q.x*t+cross(q.yzw,t);}
void main(){
  vec3 lp=aP,ln=aN;
${hasSkin ? `  vec4 r0=uDQ[aJ.x*2u],d0=uDQ[aJ.x*2u+1u];
  vec4 r1=uDQ[aJ.y*2u],d1=uDQ[aJ.y*2u+1u];
  vec4 r2=uDQ[aJ.z*2u],d2=uDQ[aJ.z*2u+1u];
  vec4 r3=uDQ[aJ.w*2u],d3=uDQ[aJ.w*2u+1u];
  float s1=dot(r0,r1)<0.?-1.:1.,s2=dot(r0,r2)<0.?-1.:1.,s3=dot(r0,r3)<0.?-1.:1.;
  vec4 br=r0*aW.x+r1*(aW.y*s1)+r2*(aW.z*s2)+r3*(aW.w*s3);
  vec4 bd=d0*aW.x+d1*(aW.y*s1)+d2*(aW.z*s2)+d3*(aW.w*s3);
  float bl=max(length(br),1e-6);br/=bl;bd/=bl;
  vec3 dt=2.*(br.x*bd.yzw-bd.x*br.yzw+cross(br.yzw,bd.yzw));
  lp=qr(br,aP)+dt;ln=qr(br,aN);` : ''}
  vec3 wp=qr(uQ,lp);vW=wp;vN=normalize(qr(uQ,ln));vC=aC;vU=aU;gl_Position=uVP*vec4(wp,1.);
}\`));
  gl.attachShader(prog,sh(gl.FRAGMENT_SHADER,\`#version 300 es
precision highp float;in vec3 vW;in vec3 vN;in vec3 vC;in vec2 vU;
uniform vec3 uCam;uniform sampler2D uTex,uNrm,uOrm,uEmi;
uniform float uHasTex,uHasNrm,uHasOrm,uHasEmi;out vec4 o;
const float PI=3.14159265;
vec3 aces(vec3 x){return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.,1.);}
void main(){
  vec3 N=normalize(gl_FrontFacing?vN:-vN),V=normalize(uCam-vW);
  if(uHasNrm>0.5){vec3 tn=texture(uNrm,vU).xyz*2.-1.;N=normalize(N+vec3(tn.xy*0.45,0.));}
  float ao=1.,r=${rough},m=${metal};
  if(uHasOrm>0.5){vec3 orm=texture(uOrm,vU).rgb;ao=orm.r;r=clamp(orm.g,0.06,0.98);m=orm.b;}
  vec3 base=uHasTex>0.5?texture(uTex,vU).rgb:vC;
  vec3 alb=pow(max(base,vec3(0.)),vec3(2.2));
  vec3 F0=mix(vec3(0.04),alb,m);vec3 L1=normalize(vec3(3.,4.,5.)),L2=normalize(vec3(-4.,2.,-3.));
  vec3 Lo=vec3(0.);
  for(int i=0;i<2;i++){
    vec3 L=i==0?L1:L2,lc=i==0?vec3(2.8,2.45,2.1):vec3(0.55,1.25,2.0);
    vec3 H=normalize(V+L);float ndl=max(dot(N,L),0.),ndh=max(dot(N,H),0.);
    float a=r*r,a2=a*a,dn=ndh*ndh*(a2-1.)+1.,D=a2/max(PI*dn*dn,1e-5);
    vec3 F=F0+(1.-F0)*pow(1.-max(dot(H,V),0.),5.);
    Lo+=((1.-F)*(1.-m)*alb/PI+D*F*0.25)*lc*ndl;
  }
  vec3 amb=ao*alb*mix(vec3(0.06,0.06,0.09),vec3(0.24,0.32,0.48),N.y*0.5+0.5);
  vec3 emi=uHasEmi>0.5?pow(texture(uEmi,vU).rgb,vec3(2.2))*1.4:vec3(0.);
  vec3 rim=vec3(1.,0.32,0.12)*pow(1.-max(dot(N,V),0.),3.4)*0.30;
  o=vec4(pow(aces(amb+Lo+emi+rim),vec3(1./2.2)),1.);
}\`));
  gl.linkProgram(prog);
  const vao=gl.createVertexArray();gl.bindVertexArray(vao);
  const mk=(loc,arr,sz)=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,arr,gl.STATIC_DRAW);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,sz,gl.FLOAT,false,0,0);};
  mk(0,pos,3);mk(1,nrm,3);mk(2,col,3);mk(3,uvs,2);
  if(HAS_SKIN&&B64_JNT&&B64_WGT){
    const j=new Uint16Array(b64(B64_JNT)),jb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,jb);gl.bufferData(gl.ARRAY_BUFFER,j,gl.STATIC_DRAW);gl.enableVertexAttribArray(4);gl.vertexAttribIPointer(4,4,gl.UNSIGNED_SHORT,0,0);
    const wt=new Float32Array(b64(B64_WGT));mk(5,wt,4);
  }
  const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,idx,gl.STATIC_DRAW);
  const wireIdx=USE_U32?new Uint32Array(idx.length*2):new Uint16Array(idx.length*2);
  for(let i=0,w=0;i<idx.length;i+=3){const a=idx[i],b=idx[i+1],c=idx[i+2];wireIdx[w++]=a;wireIdx[w++]=b;wireIdx[w++]=b;wireIdx[w++]=c;wireIdx[w++]=c;wireIdx[w++]=a;}
  const wb=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,wb);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,wireIdx,gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);
  const mkTex=(uri,fallback)=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(fallback));const s={t,ready:0};if(uri){const im=new Image();im.onload=()=>{if(glLost||mode!=='webgl2')return;gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.generateMipmap(gl.TEXTURE_2D);s.ready=1;checkReady();};im.src=uri;}return s;};
  let pending=0;const checkReady=()=>{pending--;if(pending<=0)window.__texReady=true;};
  if(DATA_TEX)pending++;if(DATA_NRM)pending++;if(DATA_ORM)pending++;if(DATA_EMI)pending++;
  if(pending===0)window.__texReady=true;
  const texAlb=mkTex(DATA_TEX,[255,255,255,255]),texNrm=mkTex(DATA_NRM,[128,128,255,255]),texOrm=mkTex(DATA_ORM,[255,128,32,255]),texEmi=mkTex(DATA_EMI,[0,0,0,255]);
  const uVP=gl.getUniformLocation(prog,'uVP'),uQ=gl.getUniformLocation(prog,'uQ'),uCam=gl.getUniformLocation(prog,'uCam');
  const uTex=gl.getUniformLocation(prog,'uTex'),uHasTex=gl.getUniformLocation(prog,'uHasTex');
  const uNrm=gl.getUniformLocation(prog,'uNrm'),uHasNrm=gl.getUniformLocation(prog,'uHasNrm');
  const uOrm=gl.getUniformLocation(prog,'uOrm'),uHasOrm=gl.getUniformLocation(prog,'uHasOrm');
  const uEmi=gl.getUniformLocation(prog,'uEmi'),uHasEmi=gl.getUniformLocation(prog,'uHasEmi');
  const uDQ=HAS_SKIN?gl.getUniformLocation(prog,'uDQ'):null;
  const dqUniform=new Float32Array(96*4);
  for(let b=0;b<48;b++)dqUniform[b*8]=1;
  const decodedClips={};
  if(RIG_DATA&&RIG_DATA.clips){
    for(const [k,v] of Object.entries(RIG_DATA.clips)){decodedClips[k]={duration:v.duration,frames:v.frames,data:new Float32Array(b64(v.data))};}
    if(decodedClips.idle)activeClip='idle';
    else if(decodedClips.walk)activeClip='walk';
    const rd=decodedClips[activeClip];if(rd)dqUniform.set(rd.data.subarray(0,Math.min(RIG_DATA.bones*8,dqUniform.length)));
  }
  const updateDQ=(dt)=>{
    if(!HAS_SKIN||!RIG_DATA)return;
    const c=decodedClips[activeClip]||decodedClips.rest;if(!c)return;
    const nb=RIG_DATA.bones,stride=nb*8;
    if(c.frames<=1){dqUniform.set(c.data.subarray(0,stride));return;}
    if(!reducedMotion)clipT=(clipT+dt)%c.duration;
    const posF=(clipT/c.duration)*c.frames;
    const f0=Math.floor(posF)%c.frames,f1=(f0+1)%c.frames,al=posF-Math.floor(posF),ia=1-al;
    const o0=f0*stride,o1=f1*stride;
    for(let b=0;b<nb;b++){
      const bo=b*8;
      const dot=c.data[o0+bo]*c.data[o1+bo]+c.data[o0+bo+1]*c.data[o1+bo+1]+c.data[o0+bo+2]*c.data[o1+bo+2]+c.data[o0+bo+3]*c.data[o1+bo+3];
      const sg=dot<0?-al:al;
      for(let k=0;k<8;k++)dqUniform[bo+k]=c.data[o0+bo+k]*ia+c.data[o1+bo+k]*sg;
    }
  };
  drawFn=(dt)=>{
    if(glLost)return;
    if(spin&&!drag&&!reducedMotion)ang+=dt*0.42;
    updateDQ(dt);
    const dpr=getDpr(),w=Math.max(1,(cvs.clientWidth||innerWidth)*dpr|0),h=Math.max(1,(cvs.clientHeight||innerHeight)*dpr|0);
    if(cvs.width!==w||cvs.height!==h){cvs.width=w;cvs.height=h;}
    gl.viewport(0,0,w,h);gl.clearColor(${clearRGB},1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);
    const cp=Math.cos(pitch),eye=[Math.sin(yaw)*cp*dist,Math.sin(pitch)*dist,Math.cos(yaw)*cp*dist];
    const vp=mul(persp(0.75,w/h,0.1,50),look(eye,[0,0,0]));
    gl.useProgram(prog);gl.bindVertexArray(vao);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texAlb.t);gl.uniform1i(uTex,0);gl.uniform1f(uHasTex,texAlb.ready);
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,texNrm.t);gl.uniform1i(uNrm,1);gl.uniform1f(uHasNrm,texNrm.ready);
    gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,texOrm.t);gl.uniform1i(uOrm,2);gl.uniform1f(uHasOrm,texOrm.ready);
    gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,texEmi.t);gl.uniform1i(uEmi,3);gl.uniform1f(uHasEmi,texEmi.ready);
    if(uDQ)gl.uniform4fv(uDQ,dqUniform);
    gl.uniformMatrix4fv(uVP,false,vp);gl.uniform4f(uQ,Math.cos(ang*0.5),0,Math.sin(ang*0.5),0);gl.uniform3fv(uCam,eye);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,wire?wb:ib);
    gl.drawElements(wire?gl.LINES:gl.TRIANGLES,wire?wireIdx.length:idx.length,USE_U32?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT,0);
    window.__glErr=gl.getError();
  };
}

let gl=null;
try{gl=cvs.getContext('webgl2',{antialias:true,alpha:false});}catch(_){gl=null;}
if(!gl){
  startCanvas2DFallback();
}else{
  cvs.addEventListener('webglcontextlost',(e)=>{
    e.preventDefault();
    glLost=true;
    stopLoop();
    if(!lossTimer)lossTimer=setTimeout(()=>{if(glLost)startCanvas2DFallback();},1200);
  },false);
  cvs.addEventListener('webglcontextrestored',()=>{
    if(mode!=='webgl2')return;
    if(lossTimer){clearTimeout(lossTimer);lossTimer=0;}
    glLost=false;
    try{initGL(gl);schedule();}catch(_){startCanvas2DFallback();}
  },false);
  try{initGL(gl);schedule();}catch(_){startCanvas2DFallback();}
}
</script>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Unity C# MonoBehaviour & Godot 4 GDScript Exporters (Zero external deps)
// ---------------------------------------------------------------------------
const CSHARP_KEYWORDS = new Set([
  'abstract', 'as', 'base', 'bool', 'break', 'byte', 'case', 'catch', 'char',
  'checked', 'class', 'const', 'continue', 'decimal', 'default', 'delegate',
  'do', 'double', 'else', 'enum', 'event', 'explicit', 'extern', 'false',
  'finally', 'fixed', 'float', 'for', 'foreach', 'goto', 'if', 'implicit',
  'in', 'int', 'interface', 'internal', 'is', 'lock', 'long', 'namespace',
  'new', 'null', 'object', 'operator', 'out', 'override', 'params', 'private',
  'protected', 'public', 'readonly', 'ref', 'return', 'sbyte', 'sealed', 'short',
  'sizeof', 'stackalloc', 'static', 'string', 'struct', 'switch', 'this',
  'throw', 'true', 'try', 'typeof', 'uint', 'ulong', 'unchecked', 'unsafe',
  'ushort', 'using', 'virtual', 'void', 'volatile', 'while', 'var', 'dynamic',
  'async', 'await', 'record', 'init', 'required', 'scoped', 'file',
]);

function sanitizeCSharpClassName(raw) {
  const words = String(raw ?? '')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  let id = words
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');
  if (!id) id = 'VaektorAsset';
  if (!/^[A-Za-z]/.test(id)) id = `Vaektor${id}`;
  if (CSHARP_KEYWORDS.has(id) || CSHARP_KEYWORDS.has(id.toLowerCase())) {
    id = `${id}Asset`;
  }
  return id;
}

function fmtNum(v, digits = 5) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '0';
  const s = n.toFixed(digits).replace(/\.?0+$/, '');
  return s === '-0' ? '0' : s;
}

function fmtF(v, digits = 5) {
  const s = fmtNum(v, digits);
  return s.includes('.') ? `${s}f` : `${s}.0f`;
}

function fmtGD(v, digits = 5) {
  const s = fmtNum(v, digits);
  return s.includes('.') ? s : `${s}.0`;
}

function chunkLines(items, perLine, indent) {
  if (!items.length) return '';
  const lines = [];
  for (let i = 0; i < items.length; i += perLine) {
    lines.push(`${indent}${items.slice(i, i + perLine).join(', ')}`);
  }
  return lines.join(',\n');
}

function extractEngineGeometry(asset, opts = {}) {
  const m = asset?.mesh ?? asset ?? {};
  const pos = m.positions instanceof Float32Array ? m.positions : new Float32Array(m.positions || 0);
  const vCount = (pos.length / 3) | 0;
  const rawIdx = m.indices || [];
  const idx = (rawIdx instanceof Uint32Array || rawIdx instanceof Uint16Array)
    ? rawIdx
    : Array.from(rawIdx, (x) => (Number.isFinite(Number(x)) ? Math.max(0, Math.floor(Number(x))) : 0));
  const nrm = (m.normals && m.normals.length === vCount * 3)
    ? m.normals
    : (vCount > 0 && idx.length >= 3 ? computeSmoothNormals(pos, idx) : new Float32Array(vCount * 3));
  const uvs = (m.uvs && m.uvs.length === vCount * 2) ? m.uvs : new Float32Array(vCount * 2);

  const srcMat = asset?.material || {};
  const metallic = clamp(opts.metallic ?? srcMat.metallicFactor ?? asset?.options?.metallic ?? 0.16, 0, 1);
  const roughness = clamp(opts.roughness ?? srcMat.roughnessFactor ?? asset?.options?.roughness ?? 0.48, 0.04, 1);
  const doubleSided = Boolean(opts.doubleSided ?? true);

  const rig = opts.rig ?? asset?.rig ?? m.rig ?? null;
  const skel = rig?.skeleton ?? null;
  const nBones = skel?.count ?? 0;
  const hasRig = Boolean(skel && nBones > 0);
  const hasWeights = Boolean(
    hasRig
    && m.joints && m.weights
    && m.joints.length >= vCount * 4
    && m.weights.length >= vCount * 4,
  );

  const maxVertices = Number.isFinite(opts.maxVertices) && opts.maxVertices > 0
    ? Math.floor(opts.maxVertices)
    : null;

  return {
    pos, nrm, uvs, idx, vCount,
    metallic, roughness, doubleSided,
    rig, skel, nBones, hasRig, hasWeights,
    joints: hasWeights ? m.joints : null,
    weights: hasWeights ? m.weights : null,
    maxVertices,
  };
}

function normalizeTop4Weights(joints, weights, vIdx, nBones) {
  const base = vIdx * 4;
  const pairs = [];
  for (let k = 0; k < 4; k++) {
    const rawJ = Number(joints[base + k]);
    const rawW = Number(weights[base + k]);
    const j = Number.isFinite(rawJ) ? clamp(Math.floor(rawJ), 0, Math.max(0, nBones - 1)) : 0;
    const w = Number.isFinite(rawW) && rawW > 0 ? rawW : 0;
    pairs.push({ j, w });
  }
  pairs.sort((a, b) => b.w - a.w);
  const sum = pairs[0].w + pairs[1].w + pairs[2].w + pairs[3].w;
  if (sum > 1e-8) {
    for (let k = 0; k < 4; k++) pairs[k].w /= sum;
  } else {
    pairs[0].w = 1;
  }
  return pairs;
}

export function exportUnityCSharp(asset, opts = {}) {
  const rawName = opts.className || opts.name || asset?.name || 'VaektorAsset';
  const className = sanitizeCSharpClassName(rawName);
  const convertHandedness = Boolean(opts.convertHandedness);
  const zSign = convertHandedness ? -1 : 1;
  const {
    pos, nrm, uvs, idx, vCount,
    metallic, roughness, doubleSided,
    skel, nBones, hasRig, hasWeights, joints, weights,
    maxVertices,
  } = extractEngineGeometry(asset, opts);
  const smoothness = clamp(1 - roughness, 0, 1);

  const posItems = [];
  const nrmItems = [];
  const uvItems = [];
  for (let i = 0; i < vCount; i++) {
    const o = i * 3;
    const u = i * 2;
    posItems.push(`new Vector3(${fmtF(pos[o])}, ${fmtF(pos[o + 1])}, ${fmtF(pos[o + 2] * zSign)})`);
    nrmItems.push(`new Vector3(${fmtF(nrm[o])}, ${fmtF(nrm[o + 1])}, ${fmtF(nrm[o + 2] * zSign)})`);
    uvItems.push(`new Vector2(${fmtF(uvs[u])}, ${fmtF(uvs[u + 1])})`);
  }
  const triItems = [];
  const maxIdx = Math.max(0, vCount - 1);
  const safeIdx = (v) => {
    const vi = Number(v);
    return Number.isFinite(vi) ? String(clamp(Math.floor(vi), 0, maxIdx)) : '0';
  };
  for (let i = 0; i < idx.length; i += 3) {
    if (convertHandedness && i + 2 < idx.length) {
      triItems.push(safeIdx(idx[i]), safeIdx(idx[i + 2]), safeIdx(idx[i + 1]));
    } else {
      for (let k = 0; k < 3 && i + k < idx.length; k++) triItems.push(safeIdx(idx[i + k]));
    }
  }

  const maxNote = maxVertices !== null
    ? (vCount > maxVertices
      ? `\n// NOTE: mesh has ${vCount} vertices, exceeding maxVertices=${maxVertices}. Geometry kept intact to preserve valid triangle indices.`
      : `\n// maxVertices=${maxVertices} (mesh vertex count: ${vCount})`)
    : '';
  const handedNote = convertHandedness ? '\n// Coordinate conversion: RH -> LH (z negated, triangle winding reversed)' : '';

  let rigDataBlock = '';
  let buildBody = '';

  if (hasRig) {
    const boneNames = [];
    const boneParents = [];
    const bonePositions = [];
    const boneRotations = [];
    for (let b = 0; b < nBones; b++) {
      const o = b * 7;
      const bName = skel.names?.[b] ?? `bone_${b}`;
      const p = Number.isInteger(skel.parents?.[b]) ? skel.parents[b] : -1;
      const rawW = Number(skel.restPoses?.[o] ?? 1);
      const rawX = Number(skel.restPoses?.[o + 1] ?? 0);
      const rawY = Number(skel.restPoses?.[o + 2] ?? 0);
      const rawZ = Number(skel.restPoses?.[o + 3] ?? 0);
      const finiteQ = Number.isFinite(rawW) && Number.isFinite(rawX) && Number.isFinite(rawY) && Number.isFinite(rawZ);
      const qw = finiteQ ? rawW : 1;
      const qx = finiteQ ? rawX : 0;
      const qy = finiteQ ? rawY : 0;
      const qz = finiteQ ? rawZ : 0;
      const ql = Math.hypot(qw, qx, qy, qz) || 1;
      const tx = skel.restPoses?.[o + 4] ?? 0;
      const ty = skel.restPoses?.[o + 5] ?? 0;
      const tz = skel.restPoses?.[o + 6] ?? 0;
      boneNames.push(JSON.stringify(String(bName)));
      boneParents.push(String(p));
      bonePositions.push(`new Vector3(${fmtF(tx)}, ${fmtF(ty)}, ${fmtF(tz * zSign)})`);
      // Under Z reflection S = diag(1,1,-1), R' = S R S -> q' = (w, -x, -y, z); Unity Quaternion(x,y,z,w).
      const ux = (convertHandedness ? -qx : qx) / ql;
      const uy = (convertHandedness ? -qy : qy) / ql;
      const uz = qz / ql;
      const uw = qw / ql;
      boneRotations.push(`new Quaternion(${fmtF(ux)}, ${fmtF(uy)}, ${fmtF(uz)}, ${fmtF(uw)})`);
    }

    rigDataBlock += `
    private static readonly string[] BoneNames = new string[]
    {
${chunkLines(boneNames, 6, '        ')}
    };

    private static readonly int[] BoneParents = new int[]
    {
${chunkLines(boneParents, 12, '        ')}
    };

    private static readonly Vector3[] BonePositions = new Vector3[]
    {
${chunkLines(bonePositions, 3, '        ')}
    };

    private static readonly Quaternion[] BoneRotations = new Quaternion[]
    {
${chunkLines(boneRotations, 3, '        ')}
    };`;

    if (hasWeights) {
      const bwItems = [];
      for (let i = 0; i < vCount; i++) {
        const p4 = normalizeTop4Weights(joints, weights, i, nBones);
        bwItems.push(
          `new BoneWeight { boneIndex0 = ${p4[0].j}, weight0 = ${fmtF(p4[0].w)}, boneIndex1 = ${p4[1].j}, weight1 = ${fmtF(p4[1].w)}, boneIndex2 = ${p4[2].j}, weight2 = ${fmtF(p4[2].w)}, boneIndex3 = ${p4[3].j}, weight3 = ${fmtF(p4[3].w)} }`,
        );
      }
      rigDataBlock += `

    private static readonly BoneWeight[] BoneWeightsData = new BoneWeight[]
    {
${chunkLines(bwItems, 1, '        ')}
    };`;
    }

    buildBody = `
        Transform[] bones = new Transform[BoneNames.Length];
        Transform rootBone = transform;
        for (int i = 0; i < BoneNames.Length; i++)
        {
            GameObject boneGo = new GameObject(BoneNames[i]);
            bones[i] = boneGo.transform;
        }
        Matrix4x4[] bindPoses = new Matrix4x4[BoneNames.Length];
        for (int i = 0; i < BoneNames.Length; i++)
        {
            int p = BoneParents[i];
            if (p < 0 || p >= BoneNames.Length || p == i)
            {
                bones[i].SetParent(transform, false);
                if (rootBone == transform) rootBone = bones[i];
            }
            else
            {
                bones[i].SetParent(bones[p], false);
            }
            bones[i].localPosition = BonePositions[i];
            bones[i].localRotation = BoneRotations[i];
        }
        for (int i = 0; i < BoneNames.Length; i++)
        {
            bindPoses[i] = bones[i].worldToLocalMatrix * transform.localToWorldMatrix;
        }
        mesh.bindposes = bindPoses;${hasWeights ? '\n        mesh.boneWeights = BoneWeightsData;' : ''}

        SkinnedMeshRenderer smr = gameObject.GetComponent<SkinnedMeshRenderer>();
        if (smr == null) smr = gameObject.AddComponent<SkinnedMeshRenderer>();
        smr.sharedMesh = mesh;
        smr.sharedMaterial = mat;
        smr.bones = bones;
        smr.rootBone = rootBone;`;
  } else {
    buildBody = `
        MeshFilter mf = gameObject.GetComponent<MeshFilter>();
        if (mf == null) mf = gameObject.AddComponent<MeshFilter>();
        mf.sharedMesh = mesh;

        MeshRenderer mr = gameObject.GetComponent<MeshRenderer>();
        if (mr == null) mr = gameObject.AddComponent<MeshRenderer>();
        mr.sharedMaterial = mat;`;
  }

  return `// Auto-generated by ImgToVAEKTOR Unity C# Exporter
// Asset: ${String(rawName).replace(/[\r\n]/g, ' ')} (${vCount} vertices, ${Math.floor(triItems.length / 3)} triangles)${maxNote}${handedNote}
using UnityEngine;

public class ${className} : MonoBehaviour
{
    public static class VaektorSE3
    {
        public static Matrix4x4 Exp(Vector3 w, Vector3 v)
        {
            float theta = w.magnitude;
            float a, b, c;
            if (theta < 0.05f)
            {
                float t2 = theta * theta;
                float t4 = t2 * t2;
                a = 1.0f - t2 / 6.0f + t4 / 120.0f;
                b = 0.5f - t2 / 24.0f + t4 / 720.0f;
                c = 1.0f / 6.0f - t2 / 120.0f + t4 / 5040.0f;
            }
            else
            {
                float invT = 1.0f / theta;
                float invT2 = invT * invT;
                float sh = Mathf.Sin(0.5f * theta);
                a = Mathf.Sin(theta) * invT;
                b = (2.0f * sh * sh) * invT2;
                c = (1.0f - a) * invT2;
            }

            Matrix4x4 W = new Matrix4x4();
            W.SetRow(0, new Vector4(0.0f, -w.z, w.y, 0.0f));
            W.SetRow(1, new Vector4(w.z, 0.0f, -w.x, 0.0f));
            W.SetRow(2, new Vector4(-w.y, w.x, 0.0f, 0.0f));
            W.SetRow(3, new Vector4(0.0f, 0.0f, 0.0f, 0.0f));

            Matrix4x4 W2 = W * W;
            Matrix4x4 m = Matrix4x4.identity;
            for (int r = 0; r < 3; r++)
            {
                for (int col = 0; col < 3; col++)
                {
                    m[r, col] += a * W[r, col] + b * W2[r, col];
                }
            }

            Vector3 t = v + b * Vector3.Cross(w, v) + c * Vector3.Cross(w, Vector3.Cross(w, v));
            m[0, 3] = t.x;
            m[1, 3] = t.y;
            m[2, 3] = t.z;
            return m;
        }
    }

    public float metallic = ${fmtF(metallic)};
    public float roughness = ${fmtF(roughness)};
    public bool doubleSided = ${doubleSided ? 'true' : 'false'};
    private Mesh _generatedMesh;
    private Material _generatedMaterial;

    private static readonly Vector3[] Positions = new Vector3[]
    {
${chunkLines(posItems, 3, '        ')}
    };

    private static readonly Vector3[] Normals = new Vector3[]
    {
${chunkLines(nrmItems, 3, '        ')}
    };

    private static readonly Vector2[] UVs = new Vector2[]
    {
${chunkLines(uvItems, 4, '        ')}
    };

    private static readonly int[] Triangles = new int[]
    {
${chunkLines(triItems, 12, '        ')}
    };${rigDataBlock}

    private void Start()
    {
        Build();
    }

    public void Build()
    {
        if (_generatedMesh != null) { Destroy(_generatedMesh); _generatedMesh = null; }
        if (_generatedMaterial != null) { Destroy(_generatedMaterial); _generatedMaterial = null; }

        Mesh mesh = new Mesh();
        mesh.name = "${className}Mesh";
        if (Positions.Length > 65535)
        {
            mesh.indexFormat = UnityEngine.Rendering.IndexFormat.UInt32;
        }
        mesh.vertices = Positions;
        mesh.normals = Normals;
        mesh.uv = UVs;
        mesh.triangles = Triangles;
        mesh.RecalculateBounds();
        _generatedMesh = mesh;

        Shader shader = Shader.Find("Universal Render Pipeline/Lit") ?? Shader.Find("Standard");
        Material mat = new Material(shader);
        mat.name = "${className}Material";
        float smoothness = Mathf.Clamp01(1.0f - roughness);
        if (mat.HasProperty("_Metallic")) mat.SetFloat("_Metallic", Mathf.Clamp01(metallic));
        if (mat.HasProperty("_Smoothness")) mat.SetFloat("_Smoothness", smoothness);
        if (mat.HasProperty("_Glossiness")) mat.SetFloat("_Glossiness", smoothness);
        if (doubleSided && mat.HasProperty("_Cull")) mat.SetInt("_Cull", 0);
        _generatedMaterial = mat;
${buildBody}
    }

    private void OnDestroy()
    {
        if (_generatedMesh != null)
        {
            Destroy(_generatedMesh);
            _generatedMesh = null;
        }
        if (_generatedMaterial != null)
        {
            Destroy(_generatedMaterial);
            _generatedMaterial = null;
        }
    }
}
`;
}

export function exportGodotGDScript(asset, opts = {}) {
  const rawName = opts.className || opts.name || asset?.name || 'VaektorAsset';
  const safeName = String(rawName).replace(/[\r\n]/g, ' ');
  const {
    pos, nrm, uvs, idx, vCount,
    metallic, roughness, doubleSided,
    skel, nBones, hasRig, hasWeights, joints, weights,
    maxVertices,
  } = extractEngineGeometry(asset, opts);

  const posItems = [];
  const nrmItems = [];
  const uvItems = [];
  for (let i = 0; i < vCount; i++) {
    const o = i * 3;
    const u = i * 2;
    posItems.push(`Vector3(${fmtGD(pos[o])}, ${fmtGD(pos[o + 1])}, ${fmtGD(pos[o + 2])})`);
    nrmItems.push(`Vector3(${fmtGD(nrm[o])}, ${fmtGD(nrm[o + 1])}, ${fmtGD(nrm[o + 2])})`);
    uvItems.push(`Vector2(${fmtGD(uvs[u])}, ${fmtGD(uvs[u + 1])})`);
  }
  const triItems = [];
  for (let i = 0; i < idx.length; i++) {
    const vi = Number(idx[i]);
    triItems.push(Number.isFinite(vi) ? String(clamp(Math.floor(vi), 0, Math.max(0, vCount - 1))) : '0');
  }

  const maxNote = maxVertices !== null
    ? (vCount > maxVertices
      ? `\n# NOTE: mesh has ${vCount} vertices, exceeding maxVertices=${maxVertices}. Geometry kept intact to preserve valid triangle indices.`
      : `\n# maxVertices=${maxVertices} (mesh vertex count: ${vCount})`)
    : '';

  let rigBlock = '';
  let skinBlock = '';
  let weightBlock = '';
  let attachRigBlock = '';

  if (hasRig) {
    const addBoneLines = [];
    const parentLines = [];
    const restLines = [];
    const bindLines = [];
    const hasInvBind = Boolean(skel.invBindPoses && skel.invBindPoses.length >= nBones * 7);
    for (let b = 0; b < nBones; b++) {
      const o = b * 7;
      const bName = JSON.stringify(String(skel.names?.[b] ?? `bone_${b}`));
      const p = Number.isInteger(skel.parents?.[b]) ? skel.parents[b] : -1;
      const qw = skel.restPoses?.[o] ?? 1;
      const qx = skel.restPoses?.[o + 1] ?? 0;
      const qy = skel.restPoses?.[o + 2] ?? 0;
      const qz = skel.restPoses?.[o + 3] ?? 0;
      const ql = Math.hypot(qw, qx, qy, qz) || 1;
      const tx = skel.restPoses?.[o + 4] ?? 0;
      const ty = skel.restPoses?.[o + 5] ?? 0;
      const tz = skel.restPoses?.[o + 6] ?? 0;
      addBoneLines.push(`\tskeleton.add_bone(${bName})`);
      if (p >= 0 && p < nBones && p !== b) {
        parentLines.push(`\tskeleton.set_bone_parent(${b}, ${p})`);
      }
      restLines.push(
        `\tskeleton.set_bone_rest(${b}, Transform3D(Basis(Quaternion(${fmtGD(qx / ql)}, ${fmtGD(qy / ql)}, ${fmtGD(qz / ql)}, ${fmtGD(qw / ql)})), Vector3(${fmtGD(tx)}, ${fmtGD(ty)}, ${fmtGD(tz)})))`,
      );
      if (hasInvBind) {
        const m = poseToMat4ColMajor(skel.invBindPoses, o);
        bindLines.push(
          `\tskin.add_bind(${b}, Transform3D(Basis(Vector3(${fmtGD(m[0])}, ${fmtGD(m[1])}, ${fmtGD(m[2])}), Vector3(${fmtGD(m[4])}, ${fmtGD(m[5])}, ${fmtGD(m[6])}), Vector3(${fmtGD(m[8])}, ${fmtGD(m[9])}, ${fmtGD(m[10])})), Vector3(${fmtGD(m[12])}, ${fmtGD(m[13])}, ${fmtGD(m[14])})))`,
        );
      }
    }

    const skelBody = [...addBoneLines, ...parentLines, ...restLines].join('\n');
    rigBlock = `
func _build_skeleton() -> Skeleton3D:
\tvar skeleton := Skeleton3D.new()
\tskeleton.name = "VaektorSkeleton"
${skelBody}
\tadd_child(skeleton)
\treturn skeleton
`;

    if (hasInvBind) {
      skinBlock = `
func _build_skin() -> Skin:
\tvar skin := Skin.new()
${bindLines.join('\n')}
\treturn skin
`;
    }

    if (hasWeights) {
      const boneIdxItems = [];
      const boneWtItems = [];
      for (let i = 0; i < vCount; i++) {
        const p4 = normalizeTop4Weights(joints, weights, i, nBones);
        for (let k = 0; k < 4; k++) {
          boneIdxItems.push(String(p4[k].j));
          boneWtItems.push(fmtGD(p4[k].w));
        }
      }
      weightBlock = `
\tvar bones := PackedInt32Array([
${chunkLines(boneIdxItems, 16, '\t\t')}
\t])
\tvar weights := PackedFloat32Array([
${chunkLines(boneWtItems, 12, '\t\t')}
\t])
\tarrays[Mesh.ARRAY_BONES] = bones
\tarrays[Mesh.ARRAY_WEIGHTS] = weights`;
    }

    attachRigBlock = `
\tvar _skeleton := _build_skeleton()
\tmesh_instance.skeleton = NodePath("../VaektorSkeleton")${hasInvBind ? '\n\tmesh_instance.skin = _build_skin()' : ''}`;
  }

  return `@tool
extends Node3D
# Auto-generated by ImgToVAEKTOR Godot 4 GDScript Exporter
# Asset: ${safeName} (${vCount} vertices, ${Math.floor(triItems.length / 3)} triangles)${maxNote}

@export var metallic: float = ${fmtGD(metallic)}
@export var roughness: float = ${fmtGD(roughness)}
@export var double_sided: bool = ${doubleSided ? 'true' : 'false'}

static func se3_exp(w: Vector3, v: Vector3) -> Transform3D:
\tvar theta: float = w.length()
\tvar a: float
\tvar b: float
\tvar c: float
\tif theta < 0.05:
\t\tvar t2: float = theta * theta
\t\tvar t4: float = t2 * t2
\t\ta = 1.0 - t2 / 6.0 + t4 / 120.0
\t\tb = 0.5 - t2 / 24.0 + t4 / 720.0
\t\tc = 1.0 / 6.0 - t2 / 120.0 + t4 / 5040.0
\telse:
\t\tvar inv_t: float = 1.0 / theta
\t\tvar inv_t2: float = inv_t * inv_t
\t\tvar sh: float = sin(0.5 * theta)
\t\ta = sin(theta) * inv_t
\t\tb = (2.0 * sh * sh) * inv_t2
\t\tc = (1.0 - a) * inv_t2
\tvar wx := Basis(
\t\tVector3(0.0, w.z, -w.y),
\t\tVector3(-w.z, 0.0, w.x),
\t\tVector3(w.y, -w.x, 0.0)
\t)
\tvar wx2 := wx * wx
\tvar basis := Basis.IDENTITY
\tbasis.x += wx.x * a + wx2.x * b
\tbasis.y += wx.y * a + wx2.y * b
\tbasis.z += wx.z * a + wx2.z * b
\tvar origin := v + w.cross(v) * b + w.cross(w.cross(v)) * c
\treturn Transform3D(basis, origin)
${rigBlock}${skinBlock}
func _ready() -> void:
\tbuild_asset()

func build_asset() -> MeshInstance3D:
\tvar positions := PackedVector3Array([
${chunkLines(posItems, 3, '\t\t')}
\t])
\tvar normals := PackedVector3Array([
${chunkLines(nrmItems, 3, '\t\t')}
\t])
\tvar uvs := PackedVector2Array([
${chunkLines(uvItems, 4, '\t\t')}
\t])
\tvar indices := PackedInt32Array([
${chunkLines(triItems, 12, '\t\t')}
\t])

\tvar arrays := []
\tarrays.resize(Mesh.ARRAY_MAX)
\tarrays[Mesh.ARRAY_VERTEX] = positions
\tarrays[Mesh.ARRAY_NORMAL] = normals
\tarrays[Mesh.ARRAY_TEX_UV] = uvs
\tarrays[Mesh.ARRAY_INDEX] = indices${weightBlock}

\tvar arr_mesh := ArrayMesh.new()
\tarr_mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)

\tvar mat := StandardMaterial3D.new()
\tmat.metallic = clampf(metallic, 0.0, 1.0)
\tmat.roughness = clampf(roughness, 0.04, 1.0)
\tif double_sided:
\t\tmat.cull_mode = BaseMaterial3D.CULL_DISABLED
\tarr_mesh.surface_set_material(0, mat)

\tvar mesh_instance := MeshInstance3D.new()
\tmesh_instance.name = "VaektorMesh"
\tmesh_instance.mesh = arr_mesh
\tadd_child(mesh_instance)${attachRigBlock}
\treturn mesh_instance
`;
}

// ---------------------------------------------------------------------------
// OCP/LSP Exporter Registry
// ---------------------------------------------------------------------------
function validateExporter(item) {
  if (typeof item.extension !== 'string' || !item.extension.trim()) {
    throw new TypeError(`[exporter] "${item.id}" requires non-empty extension`);
  }
  if (typeof item.mimeType !== 'string' || !item.mimeType.trim()) {
    throw new TypeError(`[exporter] "${item.id}" requires non-empty mimeType`);
  }
  if (typeof item.export !== 'function') {
    throw new TypeError(`[exporter] "${item.id}" requires export(asset, opts) function`);
  }
}

export function exportRaySynapseTS(asset, opts = {}) {
  const safeName = String(opts.name ?? asset?.name ?? 'vaektor-asset').trim() || 'vaektor-asset';
  const slug = safeName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'vaektor-asset';
  const validLooks = ['afternoon', 'golden', 'overcast', 'dusk', 'night', 'fog', 'snow', 'noon'];
  const rawLook = String(opts.look ?? 'golden').toLowerCase();
  const look = validLooks.includes(rawLook) ? rawLook : 'golden';
  const glbPath = String(opts.glbPath ?? `./assets/${slug}.glb`);
  const mode = String(asset?.mode ?? opts.mode ?? 'pbr-card');
  const pos = asset?.mesh?.positions ?? asset?.positions ?? new Float32Array(0);
  const idx = asset?.mesh?.indices ?? asset?.indices ?? new Uint16Array(0);
  const vertCount = Math.floor(pos.length / 3);
  const triCount = Math.floor(idx.length / 3);
  const hasRig = Boolean(asset?.rig || asset?.mesh?.rig);
  const skeletonType = String(asset?.rig?.skeletonType ?? asset?.mesh?.rig?.skeletonType ?? 'none');
  const bounds = pos.length >= 3
    ? computeMeshBounds({ positions: pos instanceof Float32Array ? pos : new Float32Array(pos) })
    : { min: [-0.5, 0, -0.5], max: [0.5, 1, 0.5], center: [0, 0.5, 0], radius: 0.75 };
  const f = (n) => (Number.isFinite(n) ? Number(n).toFixed(4) : '0.0000');

  return [
    `// Generated by VÆKTOR -> RaySynapse TypeScript exporter (zero external deps).`,
    `// Drop into a project created with \`npx raysynapse new my-game\` and copy ${glbPath}.`,
    `// Verify visually with: npx raysynapse shot start orbit finished`,
    ``,
    `export type RaySynapseLookId = 'afternoon' | 'golden' | 'overcast' | 'dusk' | 'night' | 'fog' | 'snow' | 'noon';`,
    ``,
    `export interface VaektorRaySynapseManifest {`,
    `  id: string;`,
    `  name: string;`,
    `  glbPath: string;`,
    `  look: RaySynapseLookId;`,
    `  mode: string;`,
    `  vertCount: number;`,
    `  triCount: number;`,
    `  skeletonType: string;`,
    `  bounds: { min: [number, number, number]; max: [number, number, number]; radius: number };`,
    `  bodyShadeCapsule: { baseY: number; topY: number; radius: number } | null;`,
    `}`,
    ``,
    `export const VAEKTOR_ASSET_MANIFEST: VaektorRaySynapseManifest = {`,
    `  id: ${JSON.stringify(slug)},`,
    `  name: ${JSON.stringify(safeName)},`,
    `  glbPath: ${JSON.stringify(glbPath)},`,
    `  look: ${JSON.stringify(look)},`,
    `  mode: ${JSON.stringify(mode)},`,
    `  vertCount: ${vertCount},`,
    `  triCount: ${triCount},`,
    `  skeletonType: ${JSON.stringify(skeletonType)},`,
    `  bounds: {`,
    `    min: [${f(bounds.min[0])}, ${f(bounds.min[1])}, ${f(bounds.min[2])}],`,
    `    max: [${f(bounds.max[0])}, ${f(bounds.max[1])}, ${f(bounds.max[2])}],`,
    `    radius: ${f(bounds.radius)},`,
    `  },`,
    `  bodyShadeCapsule: ${hasRig || bounds.max[1] - bounds.min[1] > 0.25 ? `{ baseY: ${f(bounds.min[1])}, topY: ${f(bounds.max[1])}, radius: ${f(Math.max(0.12, Math.min(bounds.max[0] - bounds.min[0], bounds.max[2] - bounds.min[2]) * 0.35))} }` : 'null'},`,
    `};`,
    ``,
    `export function mountVaektorAsset(scene: {`,
    `  setLook?: (look: RaySynapseLookId) => void;`,
    `  loadModel: (path: string, opts?: Record<string, unknown>) => Promise<unknown>;`,
    `  setBodyShade?: (capsules: Array<{ a: [number, number, number]; b: [number, number, number]; radius: number }>) => void;`,
    `}) {`,
    `  scene.setLook?.(VAEKTOR_ASSET_MANIFEST.look);`,
    `  if (VAEKTOR_ASSET_MANIFEST.bodyShadeCapsule && scene.setBodyShade) {`,
    `    const c = VAEKTOR_ASSET_MANIFEST.bodyShadeCapsule;`,
    `    scene.setBodyShade([{ a: [0, c.baseY, 0], b: [0, c.topY, 0], radius: c.radius }]);`,
    `  }`,
    `  return scene.loadModel(VAEKTOR_ASSET_MANIFEST.glbPath, {`,
    `    name: VAEKTOR_ASSET_MANIFEST.name,`,
    `    castShadows: true,`,
    `    contactShadows: true,`,
    `  });`,
    `}`,
    ``,
  ].join('\n');
}

// ---------------------------------------------------------------------------
// OpenUSD ASCII (.usda), Babylon.js (ESM/JSON), & WebGPU WGSL PBR Exporters
// ---------------------------------------------------------------------------
function sanitizeUsdPrimName(raw) {
  const cleaned = String(raw ?? '')
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) return 'VaektorAsset';
  return /^[A-Za-z_]/.test(cleaned) ? cleaned : `Vaektor_${cleaned}`;
}

function fmtUsdVec(arr, digits = 5) {
  return `(${arr.map((v) => fmtNum(v, digits)).join(', ')})`;
}

export function exportUSDA(asset, opts = {}) {
  const rawName = opts.name ?? asset?.name ?? 'VaektorAsset';
  const primName = sanitizeUsdPrimName(rawName);
  const {
    pos, nrm, uvs, idx, vCount,
    metallic, roughness, doubleSided,
  } = extractEngineGeometry(asset, opts);

  const srcMat = asset?.material || {};
  const baseColor = Array.isArray(opts.baseColor)
    ? opts.baseColor
    : (Array.isArray(srcMat.baseColorFactor) ? srcMat.baseColorFactor : [0.85, 0.85, 0.85]);
  const diffR = clamp(Number(baseColor[0] ?? 0.85), 0, 1);
  const diffG = clamp(Number(baseColor[1] ?? 0.85), 0, 1);
  const diffB = clamp(Number(baseColor[2] ?? 0.85), 0, 1);
  const opacity = clamp(Number(baseColor[3] ?? 1.0), 0, 1);

  const bounds = vCount > 0
    ? computeMeshBounds({ positions: pos })
    : { min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] };

  const points = [];
  const normals = [];
  const sts = [];
  for (let i = 0; i < vCount; i++) {
    const o = i * 3;
    const u = i * 2;
    points.push(`(${fmtNum(pos[o])}, ${fmtNum(pos[o + 1])}, ${fmtNum(pos[o + 2])})`);
    normals.push(`(${fmtNum(nrm[o])}, ${fmtNum(nrm[o + 1])}, ${fmtNum(nrm[o + 2])})`);
    sts.push(`(${fmtNum(uvs[u])}, ${fmtNum(uvs[u + 1])})`);
  }

  const maxIdx = Math.max(0, vCount - 1);
  const triCount = Math.floor(idx.length / 3);
  const faceCounts = [];
  const faceIndices = [];
  for (let t = 0; t < triCount; t++) {
    faceCounts.push('3');
    for (let k = 0; k < 3; k++) {
      const vi = Number(idx[t * 3 + k]);
      faceIndices.push(String(Number.isFinite(vi) ? clamp(Math.floor(vi), 0, maxIdx) : 0));
    }
  }

  const pointsBody = points.length ? `\n${chunkLines(points, 3, '            ')}\n        ` : '';
  const normalsBody = normals.length ? `\n${chunkLines(normals, 3, '            ')}\n        ` : '';
  const stsBody = sts.length ? `\n${chunkLines(sts, 4, '            ')}\n        ` : '';
  const countsBody = faceCounts.length ? faceCounts.join(', ') : '';
  const idxBody = faceIndices.length ? `\n${chunkLines(faceIndices, 12, '            ')}\n        ` : '';

  return `#usda 1.0
(
    defaultPrim = "${primName}"
    doc = "Auto-generated by ImgToVAEKTOR OpenUSD ASCII Exporter"
    metersPerUnit = 1
    upAxis = "Y"
)

def Xform "${primName}" (
    kind = "component"
)
{
    def Mesh "Geometry" (
        prepend apiSchemas = ["MaterialBindingAPI"]
    )
    {
        uniform bool doubleSided = ${doubleSided ? 'true' : 'false'}
        float3[] extent = [${fmtUsdVec(bounds.min)}, ${fmtUsdVec(bounds.max)}]
        int[] faceVertexCounts = [${countsBody}]
        int[] faceVertexIndices = [${idxBody}]
        rel material:binding = </${primName}/Materials/VaektorPBR>
        normal3f[] normals = [${normalsBody}] (
            interpolation = "vertex"
        )
        point3f[] points = [${pointsBody}]
        texCoord2f[] primvars:st = [${stsBody}] (
            interpolation = "vertex"
        )
        uniform token subdivisionScheme = "none"
    }

    def Scope "Materials"
    {
        def Material "VaektorPBR"
        {
            token outputs:surface.connect = </${primName}/Materials/VaektorPBR/PreviewSurface.outputs:surface>

            def Shader "PreviewSurface"
            {
                uniform token info:id = "UsdPreviewSurface"
                color3f inputs:diffuseColor = (${fmtNum(diffR)}, ${fmtNum(diffG)}, ${fmtNum(diffB)})
                float inputs:metallic = ${fmtNum(metallic)}
                float inputs:opacity = ${fmtNum(opacity)}
                float inputs:roughness = ${fmtNum(roughness)}
                token outputs:surface
            }
        }
    }
}
`;
}

export function exportBabylonJS(asset, opts = {}) {
  const rawName = String(opts.name ?? asset?.name ?? 'VaektorAsset').trim() || 'VaektorAsset';
  const safeId = rawName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'vaektor-asset';
  const {
    pos, nrm, uvs, idx, vCount,
    metallic, roughness, doubleSided,
  } = extractEngineGeometry(asset, opts);

  const srcMat = asset?.material || {};
  const baseColor = Array.isArray(opts.baseColor)
    ? opts.baseColor
    : (Array.isArray(srcMat.baseColorFactor) ? srcMat.baseColorFactor : [0.85, 0.85, 0.85, 1]);
  const colorRGB = [
    clamp(Number(baseColor[0] ?? 0.85), 0, 1),
    clamp(Number(baseColor[1] ?? 0.85), 0, 1),
    clamp(Number(baseColor[2] ?? 0.85), 0, 1),
  ];

  const maxIdx = Math.max(0, vCount - 1);
  const positions = Array.from(pos, (v) => Number(fmtNum(v)));
  const normals = Array.from(nrm, (v) => Number(fmtNum(v)));
  const uvArr = Array.from(uvs, (v) => Number(fmtNum(v)));
  const triCount = Math.floor(idx.length / 3);
  const indices = new Array(triCount * 3);
  for (let i = 0; i < triCount * 3; i++) {
    const vi = Number(idx[i]);
    indices[i] = Number.isFinite(vi) ? clamp(Math.floor(vi), 0, maxIdx) : 0;
  }

  if (opts.format === 'json') {
    const usePBR = opts.materialType !== 'standard';
    const mat = usePBR
      ? {
          customType: 'BABYLON.PBRMetallicRoughnessMaterial',
          id: `${safeId}-mat`,
          name: `${rawName}PBR`,
          baseColor: colorRGB,
          metallic: Number(fmtNum(metallic)),
          roughness: Number(fmtNum(roughness)),
          backFaceCulling: !doubleSided,
        }
      : {
          customType: 'BABYLON.StandardMaterial',
          id: `${safeId}-mat`,
          name: `${rawName}Standard`,
          diffuse: colorRGB,
          specularPower: Number(fmtNum((1 - roughness) * 64 + 4, 2)),
          backFaceCulling: !doubleSided,
        };
    return JSON.stringify({
      producer: { name: 'ImgToVAEKTOR Babylon.js Exporter', version: '2.0' },
      meshes: [
        {
          id: safeId,
          name: rawName,
          materialId: mat.id,
          positions,
          normals,
          uvs: uvArr,
          indices,
          position: [0, 0, 0],
          rotation: [0, 0, 0],
          scaling: [1, 1, 1],
          isVisible: true,
          isEnabled: true,
        },
      ],
      materials: [mat],
    }, null, 2);
  }

  const useStandard = opts.materialType === 'standard';
  return `// Auto-generated by ImgToVAEKTOR Babylon.js ESM Exporter (zero external CDN deps)
// Asset: ${rawName.replace(/[\r\n]/g, ' ')} (${vCount} vertices, ${triCount} triangles)

export const VAEKTOR_BABYLON_ASSET = {
  id: ${JSON.stringify(safeId)},
  name: ${JSON.stringify(rawName)},
  metallic: ${fmtNum(metallic)},
  roughness: ${fmtNum(roughness)},
  baseColor: [${colorRGB.map((v) => fmtNum(v)).join(', ')}],
  doubleSided: ${doubleSided ? 'true' : 'false'},
  positions: [${positions.join(', ')}],
  normals: [${normals.join(', ')}],
  uvs: [${uvArr.join(', ')}],
  indices: [${indices.join(', ')}],
};

export function createVaektorBabylonMesh(BABYLON, scene) {
  const mesh = new BABYLON.Mesh(VAEKTOR_BABYLON_ASSET.name, scene);
  const vertexData = new BABYLON.VertexData();
  vertexData.positions = VAEKTOR_BABYLON_ASSET.positions;
  vertexData.normals = VAEKTOR_BABYLON_ASSET.normals;
  vertexData.uvs = VAEKTOR_BABYLON_ASSET.uvs;
  vertexData.indices = VAEKTOR_BABYLON_ASSET.indices;
  vertexData.applyToMesh(mesh, false);

  const [r, g, b] = VAEKTOR_BABYLON_ASSET.baseColor;
  let mat;
  if (${useStandard ? 'true' : 'false'} || typeof BABYLON.PBRMetallicRoughnessMaterial !== 'function') {
    mat = new BABYLON.StandardMaterial(VAEKTOR_BABYLON_ASSET.id + '-std', scene);
    mat.diffuseColor = new BABYLON.Color3(r, g, b);
    mat.specularColor = new BABYLON.Color3(
      0.2 + VAEKTOR_BABYLON_ASSET.metallic * 0.6,
      0.2 + VAEKTOR_BABYLON_ASSET.metallic * 0.6,
      0.2 + VAEKTOR_BABYLON_ASSET.metallic * 0.6,
    );
    mat.specularPower = Math.max(4, (1 - VAEKTOR_BABYLON_ASSET.roughness) * 64);
  } else {
    mat = new BABYLON.PBRMetallicRoughnessMaterial(VAEKTOR_BABYLON_ASSET.id + '-pbr', scene);
    mat.baseColor = new BABYLON.Color3(r, g, b);
    mat.metallic = VAEKTOR_BABYLON_ASSET.metallic;
    mat.roughness = VAEKTOR_BABYLON_ASSET.roughness;
    mat.doubleSided = VAEKTOR_BABYLON_ASSET.doubleSided;
  }
  mat.backFaceCulling = !VAEKTOR_BABYLON_ASSET.doubleSided;
  mesh.material = mat;
  return { mesh, material: mat, vertexData };
}
`;
}

export function exportWebGPUWGSL(asset, opts = {}) {
  const rawName = String(opts.name ?? asset?.name ?? 'VaektorAsset').trim() || 'VaektorAsset';
  const {
    pos, nrm, uvs, idx, vCount,
    metallic, roughness, doubleSided,
  } = extractEngineGeometry(asset, opts);
  const srcMat = asset?.material || {};
  const baseColor = Array.isArray(opts.baseColor)
    ? opts.baseColor
    : (Array.isArray(srcMat.baseColorFactor) ? srcMat.baseColorFactor : [0.85, 0.85, 0.85, 1]);
  const colorRGB = [
    clamp(Number(baseColor[0] ?? 0.85), 0, 1),
    clamp(Number(baseColor[1] ?? 0.85), 0, 1),
    clamp(Number(baseColor[2] ?? 0.85), 0, 1),
  ];
  const maxIdx = Math.max(0, vCount - 1);
  const triCount = Math.floor(idx.length / 3);
  const positions = Array.from(pos, (v) => fmtNum(v));
  const normals = Array.from(nrm, (v) => fmtNum(v));
  const uvArr = Array.from(uvs, (v) => fmtNum(v));
  const indices = [];
  for (let i = 0; i < triCount * 3; i++) {
    const vi = Number(idx[i]);
    indices.push(String(Number.isFinite(vi) ? clamp(Math.floor(vi), 0, maxIdx) : 0));
  }
  const useU32 = vCount > 65535 || idx instanceof Uint32Array;
  const idxCtor = useU32 ? 'Uint32Array' : 'Uint16Array';
  const idxFormat = useU32 ? 'uint32' : 'uint16';

  const wgsl = `// Auto-generated by ImgToVAEKTOR WebGPU WGSL PBR Exporter
// Asset: ${rawName.replace(/[\r\n`$]/g, ' ')} (${vCount} vertices, ${triCount} triangles)

struct FrameUniforms {
  mvp: mat4x4<f32>,
  model: mat4x4<f32>,
  camPos: vec4<f32>,
  lightDir: vec4<f32>,
  lightColor: vec4<f32>,
  baseColor: vec4<f32>,
  pbrParams: vec4<f32>, // x = metallic, y = roughness, z = exposure, w = reserved
};

@group(0) @binding(0) var<uniform> uFrame: FrameUniforms;

struct VertexIn {
  @location(0) position: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) uv: vec2<f32>,
};

struct VertexOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) worldNormal: vec3<f32>,
  @location(2) uv: vec2<f32>,
};

const PI: f32 = 3.14159265359;

fn distributionGGX(nDotH: f32, roughness: f32) -> f32 {
  let a = roughness * roughness;
  let a2 = a * a;
  let d = nDotH * nDotH * (a2 - 1.0) + 1.0;
  return a2 / max(PI * d * d, 1e-6);
}

fn geometrySchlickGGX(nDotV: f32, roughness: f32) -> f32 {
  let r = roughness + 1.0;
  let k = (r * r) * 0.125;
  return nDotV / max(nDotV * (1.0 - k) + k, 1e-6);
}

fn fresnelSchlick(cosTheta: f32, f0: vec3<f32>) -> vec3<f32> {
  return f0 + (vec3<f32>(1.0) - f0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

fn acesFilm(x: vec3<f32>) -> vec3<f32> {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3<f32>(0.0), vec3<f32>(1.0));
}

@vertex
fn vs_main(in: VertexIn) -> VertexOut {
  var out: VertexOut;
  let worldPos = uFrame.model * vec4<f32>(in.position, 1.0);
  out.clipPos = uFrame.mvp * vec4<f32>(in.position, 1.0);
  out.worldPos = worldPos.xyz;
  out.worldNormal = normalize((uFrame.model * vec4<f32>(in.normal, 0.0)).xyz);
  out.uv = in.uv;
  return out;
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4<f32> {
  let n = normalize(in.worldNormal);
  let v = normalize(uFrame.camPos.xyz - in.worldPos);
  let l = normalize(uFrame.lightDir.xyz);
  let h = normalize(v + l);

  let albedo = uFrame.baseColor.rgb;
  let metallic = clamp(uFrame.pbrParams.x, 0.0, 1.0);
  let roughness = clamp(uFrame.pbrParams.y, 0.04, 1.0);
  let exposure = max(0.1, uFrame.pbrParams.z);

  let nDotL = max(dot(n, l), 0.0);
  let nDotV = max(dot(n, v), 1e-4);
  let nDotH = max(dot(n, h), 0.0);
  let hDotV = max(dot(h, v), 0.0);

  let f0 = mix(vec3<f32>(0.04), albedo, metallic);
  let d = distributionGGX(nDotH, roughness);
  let g = geometrySchlickGGX(nDotV, roughness) * geometrySchlickGGX(nDotL, roughness);
  let f = fresnelSchlick(hDotV, f0);

  let spec = (d * g * f) / max(4.0 * nDotV * nDotL, 1e-4);
  let kD = (vec3<f32>(1.0) - f) * (1.0 - metallic);
  let radiance = uFrame.lightColor.rgb * uFrame.lightColor.w;
  let ambient = albedo * vec3<f32>(0.09, 0.11, 0.15) * (1.0 - 0.35 * metallic);
  let color = ambient + (kD * albedo / PI + spec) * radiance * nDotL;
  return vec4<f32>(acesFilm(color * exposure), 1.0);
}`;

  return `// Auto-generated by ImgToVAEKTOR WebGPU WGSL + JS Buffer Snippet (zero external deps)
export const VAEKTOR_WGSL_SHADER = \`${wgsl}\`;

export const VAEKTOR_WEBGPU_GEOMETRY = {
  name: ${JSON.stringify(rawName)},
  vertexCount: ${vCount},
  indexCount: ${indices.length},
  indexFormat: ${JSON.stringify(idxFormat)},
  doubleSided: ${doubleSided ? 'true' : 'false'},
  material: {
    baseColor: [${colorRGB.map((v) => fmtNum(v)).join(', ')}],
    metallic: ${fmtNum(metallic)},
    roughness: ${fmtNum(roughness)},
  },
  positions: new Float32Array([${positions.join(', ')}]),
  normals: new Float32Array([${normals.join(', ')}]),
  uvs: new Float32Array([${uvArr.join(', ')}]),
  indices: new ${idxCtor}([${indices.join(', ')}]),
};

export function createVaektorWebGPUPipeline(device, format = 'bgra8unorm') {
  const usage = globalThis.GPUBufferUsage || { VERTEX: 0x20, INDEX: 0x10, UNIFORM: 0x40, COPY_DST: 0x08 };
  const makeBuf = (typed, u) => {
    const buf = device.createBuffer({ size: Math.max(16, (typed.byteLength + 3) & ~3), usage: u | usage.COPY_DST });
    device.queue.writeBuffer(buf, 0, typed);
    return buf;
  };
  const posBuffer = makeBuf(VAEKTOR_WEBGPU_GEOMETRY.positions, usage.VERTEX);
  const nrmBuffer = makeBuf(VAEKTOR_WEBGPU_GEOMETRY.normals, usage.VERTEX);
  const uvBuffer = makeBuf(VAEKTOR_WEBGPU_GEOMETRY.uvs, usage.VERTEX);
  const idxBuffer = makeBuf(VAEKTOR_WEBGPU_GEOMETRY.indices, usage.INDEX);
  const uniformBuffer = device.createBuffer({ size: 208, usage: usage.UNIFORM | usage.COPY_DST });

  const module = device.createShaderModule({ code: VAEKTOR_WGSL_SHADER });
  const pipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: {
      module,
      entryPoint: 'vs_main',
      buffers: [
        { arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] },
        { arrayStride: 12, attributes: [{ shaderLocation: 1, offset: 0, format: 'float32x3' }] },
        { arrayStride: 8, attributes: [{ shaderLocation: 2, offset: 0, format: 'float32x2' }] },
      ],
    },
    fragment: {
      module,
      entryPoint: 'fs_main',
      targets: [{ format }],
    },
    primitive: {
      topology: 'triangle-list',
      cullMode: VAEKTOR_WEBGPU_GEOMETRY.doubleSided ? 'none' : 'back',
    },
    depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
  });

  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: uniformBuffer } }],
  });

  return {
    pipeline,
    bindGroup,
    uniformBuffer,
    buffers: { posBuffer, nrmBuffer, uvBuffer, idxBuffer },
    draw(pass) {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.setVertexBuffer(0, posBuffer);
      pass.setVertexBuffer(1, nrmBuffer);
      pass.setVertexBuffer(2, uvBuffer);
      pass.setIndexBuffer(idxBuffer, VAEKTOR_WEBGPU_GEOMETRY.indexFormat);
      pass.drawIndexed(VAEKTOR_WEBGPU_GEOMETRY.indexCount);
    },
  };
}
`;
}

export const exporterRegistry = createRegistry('exporter', validateExporter);

exporterRegistry
  .register({
    id: 'glb',
    extension: '.glb',
    mimeType: 'model/gltf-binary',
    export: (asset, opts = {}) => exportGLB(asset.mesh, {
      name: opts.name ?? asset.name,
      metallic: opts.metallic ?? asset.options?.metallic,
      roughness: opts.roughness ?? asset.options?.roughness,
      doubleSided: opts.doubleSided ?? true,
      textures: opts.textures ?? asset.textures,
      rawImages: opts.rawImages ?? asset.rawImages,
      material: opts.material ?? asset.material,
      rig: opts.rig ?? asset.rig ?? asset.mesh?.rig,
      animations: opts.animations,
      includeAnimations: opts.includeAnimations,
      animationNames: opts.animationNames,
      animationFps: opts.animationFps,
      includeVertexColors: opts.includeVertexColors,
    }),
  })
  .register({
    id: 'obj',
    extension: '.obj',
    mimeType: 'text/plain',
    export: (asset) => exportOBJFromAsset(asset),
  })
  .register({
    id: 'esm',
    extension: '.mjs',
    mimeType: 'text/javascript',
    export: (asset, opts = {}) => generateVaektorCode(asset, opts),
  })
  .register({
    id: 'html',
    extension: '.html',
    mimeType: 'text/html',
    export: (asset, opts = {}) => generateVaektorHTML(asset, opts),
  })
  .register({
    id: 'three-js',
    extension: '.mjs',
    mimeType: 'text/javascript',
    export: (asset, opts = {}) => (
      asset?.mode === 'articulated' || asset?.rig || asset?.mesh?.rig
        ? generateThreeJSSkinnedCode(asset, opts)
        : generateThreeJSCode(asset, opts)
    ),
  })
  .register({
    id: 'unity',
    extension: '.cs',
    mimeType: 'text/plain',
    export: (asset, opts = {}) => exportUnityCSharp(asset, opts),
  })
  .register({
    id: 'godot',
    extension: '.gd',
    mimeType: 'text/plain',
    export: (asset, opts = {}) => exportGodotGDScript(asset, opts),
  })
  .register({
    id: 'raysynapse',
    extension: '.ts',
    mimeType: 'text/typescript',
    export: (asset, opts = {}) => exportRaySynapseTS(asset, opts),
  })
  .register({
    id: 'usda',
    extension: '.usda',
    mimeType: 'model/vnd.usd+usda',
    export: (asset, opts = {}) => exportUSDA(asset, opts),
  })
  .register({
    id: 'babylon',
    extension: '.mjs',
    mimeType: 'text/javascript',
    export: (asset, opts = {}) => exportBabylonJS(asset, opts),
  })
  .register({
    id: 'webgpu',
    extension: '.wgsl.mjs',
    mimeType: 'text/javascript',
    export: (asset, opts = {}) => exportWebGPUWGSL(asset, opts),
  })
  .register({
    id: 'bvh',
    extension: '.bvh',
    mimeType: 'text/plain',
    export: (asset, opts = {}) => exportAssetBVH(asset, opts),
  });

export function exportAssetBVH(asset, opts = {}) {
  const clip = opts.clip ?? asset?.motionClip ?? compileMotionScene({
    duration: Number(opts.duration ?? 3.0),
    fps: Number(opts.fps ?? 30),
    events: Array.isArray(opts.events) && opts.events.length > 0
      ? opts.events
      : [
          { type: 'shift', at: 0.2, duration: 2.5, x: 0.04 },
          { type: 'wave', at: 0.4, duration: 1.8, side: 'right', cycles: 2, height: 0.55 },
        ],
  });
  return exportBVH(clip, { scale: opts.scale ?? 100 });
}

export function registerExporter(exporter) {
  return exporterRegistry.register(exporter);
}

export function listExporters() {
  return exporterRegistry.list();
}

export function exportAsset(asset, format = 'glb', opts = {}, registry = exporterRegistry) {
  const exp = registry.get(format);
  if (!exp) {
    throw new RangeError(`Unknown export format "${format}". Available: ${registry.ids().join(', ')}`);
  }
  return exp.export(asset, opts);
}
