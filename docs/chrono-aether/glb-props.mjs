// CHRONO AETHER — Zero-Dependency Multi-Primitive PBR Static glTF 2.0 (.glb) Loader
// Loads uncompressed .glb assets (e.g., CC-BY-4.0 NVIDIA SimReady engine/ exports) directly
// into VÆKTOR Raw WebGL2 createTexturedMesh() with zero external decoders or Three.js.
//
// Layer 1 (pure JS, Node-safe): parseStaticGLB(input)
// Layer 2 (WebGL2 browser):     uploadStaticGLB(gl, parsed, createTexturedMeshFn), loadStaticGLB(...)

const GLB_MAGIC = 0x46546c67; // 'glTF'
const GLB_VERSION = 2;
const CHUNK_JSON = 0x4e4f534a; // 'JSON'
const CHUNK_BIN = 0x004e4942; // 'BIN\0'

const COMP_BYTE = 5120;
const COMP_UBYTE = 5121;
const COMP_SHORT = 5122;
const COMP_USHORT = 5123;
const COMP_UINT = 5125;
const COMP_FLOAT = 5126;

const COMP_SIZES = {
  [COMP_BYTE]: 1,
  [COMP_UBYTE]: 1,
  [COMP_SHORT]: 2,
  [COMP_USHORT]: 2,
  [COMP_UINT]: 4,
  [COMP_FLOAT]: 4,
};

const TYPE_COUNTS = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};

function decodeUTF8(bytes) {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const c = bytes[i];
    if (c < 0x80) out += String.fromCharCode(c);
    else if (c >= 0xc0 && c < 0xe0 && i + 1 < bytes.length) {
      out += String.fromCharCode(((c & 0x1f) << 6) | (bytes[++i] & 0x3f));
    } else if (c >= 0xe0 && c < 0xf0 && i + 2 < bytes.length) {
      const c2 = bytes[++i], c3 = bytes[++i];
      out += String.fromCharCode(((c & 0x0f) << 12) | ((c2 & 0x3f) << 6) | (c3 & 0x3f));
    } else if (c >= 0xf0 && i + 3 < bytes.length) {
      const c2 = bytes[++i], c3 = bytes[++i], c4 = bytes[++i];
      let cp = ((c & 0x07) << 18) | ((c2 & 0x3f) << 12) | ((c3 & 0x3f) << 6) | (c4 & 0x3f);
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    }
  }
  return out;
}

function mat4Identity() {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ]);
}

function mat4Mul(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    out[c * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
    out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
    out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

function mat4FromNode(node) {
  if (Array.isArray(node.matrix) && node.matrix.length === 16) return new Float32Array(node.matrix);
  const t = node.translation || [0, 0, 0];
  const r = node.rotation || [0, 0, 0, 1]; // glTF [x, y, z, w]
  const s = node.scale || [1, 1, 1];
  const x = r[0], y = r[1], z = r[2], w = r[3];
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  const sx = s[0], sy = s[1], sz = s[2];
  return new Float32Array([
    (1 - (yy + zz)) * sx, (xy + wz) * sx,       (xz - wy) * sx,       0,
    (xy - wz) * sy,       (1 - (xx + zz)) * sy, (yz + wx) * sy,       0,
    (xz + wy) * sz,       (yz - wx) * sz,       (1 - (xx + yy)) * sz, 0,
    t[0],                 t[1],                 t[2],                 1,
  ]);
}

function upper3x3Det(m) {
  return (
    m[0] * (m[5] * m[10] - m[6] * m[9]) -
    m[4] * (m[1] * m[10] - m[2] * m[9]) +
    m[8] * (m[1] * m[6]  - m[2] * m[5])
  );
}

// Cofactor transpose of upper 3x3 for proper normal transformation under non-uniform scale
function normalMat3FromMat4(m) {
  const a00 = m[0], a01 = m[4], a02 = m[8];
  const a10 = m[1], a11 = m[5], a12 = m[9];
  const a20 = m[2], a21 = m[6], a22 = m[10];
  return [
    a11 * a22 - a12 * a21, a12 * a20 - a10 * a22, a10 * a21 - a11 * a20,
    a02 * a21 - a01 * a22, a00 * a22 - a02 * a20, a01 * a20 - a00 * a21,
    a01 * a12 - a02 * a11, a02 * a10 - a00 * a12, a00 * a11 - a01 * a10,
  ];
}

function readComp(dv, off, compType, normalized) {
  switch (compType) {
    case COMP_BYTE: {
      const v = dv.getInt8(off);
      return normalized ? Math.max(-1, v / 127) : v;
    }
    case COMP_UBYTE: {
      const v = dv.getUint8(off);
      return normalized ? v / 255 : v;
    }
    case COMP_SHORT: {
      const v = dv.getInt16(off, true);
      return normalized ? Math.max(-1, v / 32767) : v;
    }
    case COMP_USHORT: {
      const v = dv.getUint16(off, true);
      return normalized ? v / 65535 : v;
    }
    case COMP_UINT: return dv.getUint32(off, true);
    case COMP_FLOAT: return dv.getFloat32(off, true);
    default: throw new Error(`Unsupported glTF componentType: ${compType}`);
  }
}

function readAccessor(gltf, binBytes, accIdx) {
  const acc = gltf.accessors?.[accIdx];
  if (!acc) throw new Error(`Missing glTF accessor ${accIdx}`);
  const count = acc.count || 0;
  const nComp = TYPE_COUNTS[acc.type];
  const compSize = COMP_SIZES[acc.componentType];
  if (!nComp || !compSize) throw new Error(`Unsupported accessor type=${acc.type} comp=${acc.componentType}`);
  const normalized = Boolean(acc.normalized);
  const out = (acc.componentType === COMP_UINT && !normalized)
    ? new Uint32Array(count * nComp)
    : new Float32Array(count * nComp);

  if (acc.bufferView !== undefined) {
    const bv = gltf.bufferViews[acc.bufferView];
    const baseOff = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const elemSize = nComp * compSize;
    const stride = bv.byteStride && bv.byteStride > 0 ? bv.byteStride : elemSize;
    const dv = new DataView(binBytes.buffer, binBytes.byteOffset, binBytes.byteLength);
    for (let i = 0; i < count; i++) {
      const p = baseOff + i * stride;
      const o = i * nComp;
      for (let k = 0; k < nComp; k++) {
        out[o + k] = readComp(dv, p + k * compSize, acc.componentType, normalized);
      }
    }
  }
  return out;
}

function sniffMime(bytes, declared) {
  if (declared && /^image\/(png|jpeg|webp)$/i.test(declared)) return declared;
  if (bytes.length >= 12) {
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
    if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
        bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp';
  }
  return 'image/jpeg';
}

function computeSmoothNormals(positions, indices) {
  const vCount = positions.length / 3;
  const normals = new Float32Array(vCount * 3);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const abx = positions[b] - positions[a], aby = positions[b + 1] - positions[a + 1], abz = positions[b + 2] - positions[a + 2];
    const acx = positions[c] - positions[a], acy = positions[c + 1] - positions[a + 1], acz = positions[c + 2] - positions[a + 2];
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    normals[a] += nx; normals[a + 1] += ny; normals[a + 2] += nz;
    normals[b] += nx; normals[b + 1] += ny; normals[b + 2] += nz;
    normals[c] += nx; normals[c + 1] += ny; normals[c + 2] += nz;
  }
  for (let v = 0; v < vCount; v++) {
    const o = v * 3;
    const l = Math.hypot(normals[o], normals[o + 1], normals[o + 2]);
    if (l > 1e-8 && Number.isFinite(l)) {
      normals[o] /= l; normals[o + 1] /= l; normals[o + 2] /= l;
    } else {
      normals[o] = 0; normals[o + 1] = 1; normals[o + 2] = 0;
    }
  }
  return normals;
}

function computeOrthogonalTangents(positions, normals, uvs, indices) {
  const vCount = positions.length / 3;
  const tan1 = new Float32Array(vCount * 3);
  const tan2 = new Float32Array(vCount * 3);
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i], i1 = indices[i + 1], i2 = indices[i + 2];
    const p0 = i0 * 3, p1 = i1 * 3, p2 = i2 * 3;
    const u0 = i0 * 2, u1 = i1 * 2, u2 = i2 * 2;
    const x1 = positions[p1] - positions[p0], y1 = positions[p1 + 1] - positions[p0 + 1], z1 = positions[p1 + 2] - positions[p0 + 2];
    const x2 = positions[p2] - positions[p0], y2 = positions[p2 + 1] - positions[p0 + 1], z2 = positions[p2 + 2] - positions[p0 + 2];
    const s1 = uvs[u1] - uvs[u0], t1 = uvs[u1 + 1] - uvs[u0 + 1];
    const s2 = uvs[u2] - uvs[u0], t2 = uvs[u2 + 1] - uvs[u0 + 1];
    const det = s1 * t2 - s2 * t1;
    if (Math.abs(det) < 1e-10 || !Number.isFinite(det)) continue;
    const r = 1.0 / det;
    const sx = (t2 * x1 - t1 * x2) * r, sy = (t2 * y1 - t1 * y2) * r, sz = (t2 * z1 - t1 * z2) * r;
    const tx = (s1 * x2 - s2 * x1) * r, ty = (s1 * y2 - s2 * y1) * r, tz = (s1 * z2 - s2 * z1) * r;
    if (!Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(sz)) continue;
    tan1[p0] += sx; tan1[p0 + 1] += sy; tan1[p0 + 2] += sz;
    tan1[p1] += sx; tan1[p1 + 1] += sy; tan1[p1 + 2] += sz;
    tan1[p2] += sx; tan1[p2 + 1] += sy; tan1[p2 + 2] += sz;
    tan2[p0] += tx; tan2[p0 + 1] += ty; tan2[p0 + 2] += tz;
    tan2[p1] += tx; tan2[p1 + 1] += ty; tan2[p1 + 2] += tz;
    tan2[p2] += tx; tan2[p2 + 1] += ty; tan2[p2 + 2] += tz;
  }

  const out = new Float32Array(vCount * 4);
  for (let v = 0; v < vCount; v++) {
    const o3 = v * 3, o4 = v * 4;
    const nx = normals[o3], ny = normals[o3 + 1], nz = normals[o3 + 2];
    let tx = tan1[o3], ty = tan1[o3 + 1], tz = tan1[o3 + 2];
    // Gram-Schmidt orthogonalize T against N
    const ndt = nx * tx + ny * ty + nz * tz;
    tx -= nx * ndt; ty -= ny * ndt; tz -= nz * ndt;
    let l = Math.hypot(tx, ty, tz);
    if (l < 1e-6 || !Number.isFinite(l)) {
      // Deterministic orthonormal fallback perpendicular to N (zero NaN guarantee)
      const ux = Math.abs(ny) < 0.9 ? 0 : 1;
      const uy = Math.abs(ny) < 0.9 ? 1 : 0;
      const uz = 0;
      tx = uy * nz - uz * ny;
      ty = uz * nx - ux * nz;
      tz = ux * ny - uy * nx;
      l = Math.hypot(tx, ty, tz) || 1;
    }
    tx /= l; ty /= l; tz /= l;
    // Handedness sign: dot(cross(N, T), T2) < 0 ? -1 : 1
    const cx = ny * tz - nz * ty;
    const cy = nz * tx - nx * tz;
    const cz = nx * ty - ny * tx;
    const dot2 = cx * tan2[o3] + cy * tan2[o3 + 1] + cz * tan2[o3 + 2];
    out[o4] = tx;
    out[o4 + 1] = ty;
    out[o4 + 2] = tz;
    out[o4 + 3] = dot2 < 0 ? -1.0 : 1.0;
  }
  return out;
}

/**
 * Pure-JS multi-primitive static glTF 2.0 (.glb) parser (Node & browser safe).
 * Keeps separate primitives per material, centers XZ at 0, grounds minY to 0,
 * ensures finite unit normals and Lengyel orthogonalized tangents.
 */
export function parseStaticGLB(input) {
  let bytes;
  if (input instanceof ArrayBuffer) bytes = new Uint8Array(input);
  else if (ArrayBuffer.isView(input)) bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  else throw new TypeError('parseStaticGLB expects an ArrayBuffer or TypedArray');

  if (bytes.byteLength < 12) throw new Error(`GLB buffer too short: ${bytes.byteLength}`);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = dv.getUint32(0, true);
  const version = dv.getUint32(4, true);
  const declaredLen = dv.getUint32(8, true);
  if (magic !== GLB_MAGIC) throw new Error(`Invalid GLB magic: 0x${magic.toString(16)}`);
  if (version !== GLB_VERSION) throw new Error(`Unsupported GLB version: ${version}`);

  const endOff = Math.min(bytes.byteLength, declaredLen >= 12 ? declaredLen : bytes.byteLength);
  let off = 12;
  let gltf = null;
  let binBytes = null;
  while (off + 8 <= endOff) {
    const chunkLen = dv.getUint32(off, true);
    const chunkType = dv.getUint32(off + 4, true);
    off += 8;
    if (off + chunkLen > endOff) throw new Error('GLB chunk exceeds buffer length');
    if (chunkType === CHUNK_JSON && !gltf) gltf = JSON.parse(decodeUTF8(bytes.subarray(off, off + chunkLen)));
    else if (chunkType === CHUNK_BIN && !binBytes) binBytes = bytes.subarray(off, off + chunkLen);
    off += chunkLen;
  }
  if (!gltf) throw new Error('GLB missing JSON chunk');
  if (!binBytes) throw new Error('GLB missing BIN chunk');

  const reqExts = gltf.extensionsRequired || [];
  for (const ext of reqExts) {
    if (/meshopt|draco|basis|ktx/i.test(ext)) {
      throw new Error(`Unsupported required glTF compression extension: ${ext}`);
    }
    if (ext !== 'KHR_texture_transform') {
      console.warn(`[glb-props] Ignoring optional/unknown required extension: ${ext}`);
    }
  }

  // Extract embedded images
  const images = (gltf.images || []).map((img) => {
    if (img.bufferView === undefined) return null;
    const bv = gltf.bufferViews[img.bufferView];
    const start = bv.byteOffset || 0;
    const len = bv.byteLength || 0;
    const copy = bytes.slice(binBytes.byteOffset - bytes.byteOffset + start, binBytes.byteOffset - bytes.byteOffset + start + len);
    return {
      bytes: copy,
      mimeType: sniffMime(copy, img.mimeType),
      name: img.name || '',
    };
  });

  // Resolve materials (preserve PBR factors + image indices)
  const texList = gltf.textures || [];
  const imgIdxOf = (texInfo) => {
    if (!texInfo || texInfo.index === undefined) return -1;
    const tex = texList[texInfo.index];
    return (tex && tex.source !== undefined && images[tex.source]) ? tex.source : -1;
  };
  const materials = (gltf.materials || []).map((m) => {
    const pbr = m.pbrMetallicRoughness || {};
    const bcf = Array.isArray(pbr.baseColorFactor) ? pbr.baseColorFactor : [1, 1, 1, 1];
    const ef = Array.isArray(m.emissiveFactor) ? m.emissiveFactor : [0, 0, 0];
    const xform =
      pbr.baseColorTexture?.extensions?.KHR_texture_transform ||
      m.normalTexture?.extensions?.KHR_texture_transform ||
      pbr.metallicRoughnessTexture?.extensions?.KHR_texture_transform ||
      m.emissiveTexture?.extensions?.KHR_texture_transform ||
      null;
    return {
      name: m.name || '',
      baseColorFactor: [bcf[0] ?? 1, bcf[1] ?? 1, bcf[2] ?? 1, bcf[3] ?? 1],
      roughnessFactor: pbr.roughnessFactor ?? 1.0,
      metallicFactor: pbr.metallicFactor ?? 1.0,
      doubleSided: Boolean(m.doubleSided),
      emissiveFactor: [ef[0] ?? 0, ef[1] ?? 0, ef[2] ?? 0],
      uvTransform: xform ? {
        offset: Array.isArray(xform.offset) ? [xform.offset[0] ?? 0, xform.offset[1] ?? 0] : [0, 0],
        scale: Array.isArray(xform.scale) ? [xform.scale[0] ?? 1, xform.scale[1] ?? 1] : [1, 1],
        rotation: Number.isFinite(xform.rotation) ? xform.rotation : 0,
      } : null,
      albedoImgIdx: imgIdxOf(pbr.baseColorTexture),
      normalImgIdx: imgIdxOf(m.normalTexture),
      ormImgIdx: imgIdxOf(pbr.metallicRoughnessTexture),
      emissiveImgIdx: imgIdxOf(m.emissiveTexture),
    };
  });
  if (materials.length === 0) {
    materials.push({
      name: 'default',
      baseColorFactor: [1, 1, 1, 1],
      roughnessFactor: 0.72,
      metallicFactor: 0.08,
      doubleSided: false,
      emissiveFactor: [0, 0, 0],
      albedoImgIdx: -1,
      normalImgIdx: -1,
      ormImgIdx: -1,
      emissiveImgIdx: -1,
    });
  }

  // Node hierarchy & world transforms
  const nodes = gltf.nodes || [];
  const parents = new Int32Array(nodes.length).fill(-1);
  let totalMass = 0;
  let rigidBodies = 0;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (Array.isArray(n.children)) {
      for (const ci of n.children) if (ci >= 0 && ci < nodes.length) parents[ci] = i;
    }
    const mass = Number(n.extras?.mass ?? n.extensions?.KHR_physics_rigid_bodies?.motion?.mass ?? 0);
    if (mass > 0 && Number.isFinite(mass)) { totalMass += mass; rigidBodies++; }
    else if (n.extensions?.KHR_physics_rigid_bodies?.motion) rigidBodies++;
  }

  const worldMats = new Array(nodes.length);
  const visiting = new Uint8Array(nodes.length);
  const getWorldMat = (idx) => {
    if (worldMats[idx]) return worldMats[idx];
    if (visiting[idx]) return mat4Identity();
    visiting[idx] = 1;
    const local = mat4FromNode(nodes[idx]);
    const p = parents[idx];
    worldMats[idx] = p >= 0 ? mat4Mul(getWorldMat(p), local) : local;
    visiting[idx] = 0;
    return worldMats[idx];
  };
  for (let i = 0; i < nodes.length; i++) getWorldMat(i);

  // Collect triangle mesh primitives in active scene
  const primEntries = [];
  const sceneIdx = gltf.scene !== undefined ? gltf.scene : 0;
  const scene = gltf.scenes?.[sceneIdx];
  const meshVisit = new Uint8Array(nodes.length);
  const walk = (ni) => {
    if (ni < 0 || ni >= nodes.length || meshVisit[ni]) return;
    meshVisit[ni] = 1;
    const node = nodes[ni];
    if (node.mesh !== undefined && gltf.meshes?.[node.mesh]) {
      const prims = gltf.meshes[node.mesh].primitives || [];
      for (const prim of prims) {
        if ((prim.mode === undefined || prim.mode === 4) && prim.attributes?.POSITION !== undefined) {
          primEntries.push({ prim, worldMat: worldMats[ni] || mat4Identity() });
        }
      }
    }
    if (Array.isArray(node.children)) for (const c of node.children) walk(c);
    meshVisit[ni] = 0;
  };
  if (scene?.nodes?.length) for (const r of scene.nodes) walk(r);
  if (primEntries.length === 0 && Array.isArray(gltf.meshes)) {
    for (const m of gltf.meshes) {
      for (const prim of m.primitives || []) {
        if ((prim.mode === undefined || prim.mode === 4) && prim.attributes?.POSITION !== undefined) {
          primEntries.push({ prim, worldMat: mat4Identity() });
        }
      }
    }
  }
  if (primEntries.length === 0) throw new Error('GLB contains no triangle primitives');

  // Transform primitives into world space (keeping each material primitive distinct)
  const primitives = [];
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let totalTris = 0;

  for (const { prim, worldMat } of primEntries) {
    const srcPos = readAccessor(gltf, binBytes, prim.attributes.POSITION);
    const vCount = srcPos.length / 3;
    if (vCount === 0) continue;

    let indices;
    if (prim.indices !== undefined) {
      const rawIdx = readAccessor(gltf, binBytes, prim.indices);
      indices = vCount > 65535 ? new Uint32Array(rawIdx.length) : new Uint16Array(rawIdx.length);
      for (let i = 0; i < rawIdx.length; i++) indices[i] = rawIdx[i];
    } else {
      indices = vCount > 65535 ? new Uint32Array(vCount) : new Uint16Array(vCount);
      for (let i = 0; i < vCount; i++) indices[i] = i;
    }
    if (indices.length < 3) continue;

    const flipWinding = upper3x3Det(worldMat) < 0;
    if (flipWinding) {
      for (let i = 0; i + 2 < indices.length; i += 3) {
        const tmp = indices[i + 1];
        indices[i + 1] = indices[i + 2];
        indices[i + 2] = tmp;
      }
    }

    const positions = new Float32Array(vCount * 3);
    for (let v = 0; v < vCount; v++) {
      const o = v * 3;
      const sx = srcPos[o], sy = srcPos[o + 1], sz = srcPos[o + 2];
      const wx = worldMat[0] * sx + worldMat[4] * sy + worldMat[8]  * sz + worldMat[12];
      const wy = worldMat[1] * sx + worldMat[5] * sy + worldMat[9]  * sz + worldMat[13];
      const wz = worldMat[2] * sx + worldMat[6] * sy + worldMat[10] * sz + worldMat[14];
      positions[o] = wx; positions[o + 1] = wy; positions[o + 2] = wz;
      if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
      if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
      if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
    }

    let normals;
    if (prim.attributes.NORMAL !== undefined) {
      const srcN = readAccessor(gltf, binBytes, prim.attributes.NORMAL);
      const nm = normalMat3FromMat4(worldMat);
      const sgn = flipWinding ? -1 : 1;
      normals = new Float32Array(vCount * 3);
      for (let v = 0; v < vCount; v++) {
        const o = v * 3;
        const sx = srcN[o], sy = srcN[o + 1], sz = srcN[o + 2];
        let nx = (nm[0] * sx + nm[1] * sy + nm[2] * sz) * sgn;
        let ny = (nm[3] * sx + nm[4] * sy + nm[5] * sz) * sgn;
        let nz = (nm[6] * sx + nm[7] * sy + nm[8] * sz) * sgn;
        const l = Math.hypot(nx, ny, nz);
        if (l > 1e-8 && Number.isFinite(l)) { nx /= l; ny /= l; nz /= l; }
        else { nx = 0; ny = 1; nz = 0; }
        normals[o] = nx; normals[o + 1] = ny; normals[o + 2] = nz;
      }
    } else {
      normals = computeSmoothNormals(positions, indices);
    }

    const uvs = prim.attributes.TEXCOORD_0 !== undefined
      ? new Float32Array(readAccessor(gltf, binBytes, prim.attributes.TEXCOORD_0))
      : new Float32Array(vCount * 2);

    const matIdx = (prim.material !== undefined && materials[prim.material]) ? prim.material : 0;
    const matXform = materials[matIdx]?.uvTransform;
    if (matXform) {
      const ox = matXform.offset[0], oy = matXform.offset[1];
      const sx = matXform.scale[0], sy = matXform.scale[1];
      const cr = Math.cos(matXform.rotation), sr = Math.sin(matXform.rotation);
      for (let v = 0; v < vCount; v++) {
        const o2 = v * 2;
        const u = uvs[o2] * sx;
        const vv = uvs[o2 + 1] * sy;
        uvs[o2] = ox + cr * u + sr * vv;
        uvs[o2 + 1] = oy - sr * u + cr * vv;
      }
    }

    const tangents = computeOrthogonalTangents(positions, normals, uvs, indices);
    primitives.push({ positions, normals, uvs, tangents, indices, materialIndex: matIdx });
    totalTris += Math.floor(indices.length / 3);
  }

  // Center XZ at 0 and ground minY to 0
  const cx = 0.5 * (minX + maxX);
  const cz = 0.5 * (minZ + maxZ);
  const yOff = minY;
  for (const p of primitives) {
    const pos = p.positions;
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] -= cx;
      pos[i + 1] -= yOff;
      pos[i + 2] -= cz;
    }
  }
  const width = Math.max(1e-5, maxX - minX);
  const height = Math.max(1e-5, maxY - minY);
  const depth = Math.max(1e-5, maxZ - minZ);
  const bounds = {
    minX: -0.5 * width,
    maxX: 0.5 * width,
    minY: 0,
    maxY: height,
    minZ: -0.5 * depth,
    maxZ: 0.5 * depth,
    width,
    height,
    depth,
    radius: 0.5 * Math.hypot(width, height, depth),
  };

  return {
    primitives,
    materials,
    images,
    bounds,
    totalTris,
    physics: { totalMass, rigidBodies },
  };
}

// -------------------------------------------------------------------------
// WebGL2 Upload & Shared-Program Zero-Alloc Draw Layer
// -------------------------------------------------------------------------
const STATIC_PBR_VS = `#version 300 es
  layout(location = 0) in vec3 aPos;
  layout(location = 1) in vec3 aNorm;
  layout(location = 2) in vec2 aUv;
  layout(location = 3) in vec4 aTan;
  uniform mat4 uViewProj;
  uniform vec4 uPoseQ; // qw, qx, qy, qz
  uniform vec3 uPoseT;
  uniform vec3 uScale;
  out vec3 vWorldPos;
  out vec3 vNormal;
  out vec4 vTangent;
  out vec2 vUv;
  vec3 qrot(vec4 q, vec3 v) {
    vec3 t = 2.0 * cross(q.yzw, v);
    return v + q.x * t + cross(q.yzw, t);
  }
  void main() {
    vec3 wp = qrot(uPoseQ, aPos * uScale) + uPoseT;
    vWorldPos = wp;
    vNormal = normalize(qrot(uPoseQ, aNorm / max(uScale, vec3(1e-4))));
    vTangent = vec4(normalize(qrot(uPoseQ, aTan.xyz)), aTan.w);
    vUv = aUv;
    gl_Position = uViewProj * vec4(wp, 1.0);
  }
`;

const STATIC_PBR_FS = `#version 300 es
  precision highp float;
  in vec3 vWorldPos;
  in vec3 vNormal;
  in vec4 vTangent;
  in vec2 vUv;

  uniform sampler2D uAlbedoMap;
  uniform sampler2D uNormalMap;
  uniform sampler2D uOrmMap;
  uniform sampler2D uEmissiveMap;
  uniform float uEmissiveScale;
  uniform vec3 uAmbientSky;
  uniform vec3 uAmbientGround;
  uniform float uAmbientStrength;
  uniform vec3 uCamPos;
  uniform vec3 uTint;
  uniform vec3 uKeyPos;
  uniform vec3 uKeyCol;
  uniform vec3 uFillPos;
  uniform vec3 uFillCol;
  uniform vec3 uRimCol;
  uniform float uNormalScale;
  uniform float uDoubleSided;
  uniform vec3 uEmissive;
  uniform float uWrapDiffuse;
  uniform float uAlbedoPreserve;

  out vec4 fragColor;

  const float PI = 3.14159265359;
  float distGGX(float NdotH, float r) {
    float a = r * r; float a2 = a * a;
    float d = NdotH * NdotH * (a2 - 1.0) + 1.0;
    return a2 / max(PI * d * d, 1e-5);
  }
  float geomSchlick(float NdotV, float r) {
    float k = ((r + 1.0) * (r + 1.0)) / 8.0;
    return NdotV / max(NdotV * (1.0 - k) + k, 1e-5);
  }
  vec3 fresnel(float cosT, vec3 F0) {
    return F0 + (1.0 - F0) * pow(clamp(1.0 - cosT, 0.0, 1.0), 5.0);
  }
  vec3 fresnelRough(float cosT, vec3 F0, float rough) {
    return F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(clamp(1.0 - cosT, 0.0, 1.0), 5.0);
  }
  vec3 evalLight(vec3 Lpos, vec3 Lcol, vec3 N, vec3 V, vec3 albedo, float rough, float metal, vec3 F0) {
    vec3 L = Lpos - vWorldPos;
    float d2 = max(dot(L, L), 1.0);
    L *= inversesqrt(d2);
    vec3 H = normalize(V + L);
    float rawNdl = dot(N, L);
    float NdotL = max(rawNdl, 0.0);
    float diffNdl = uWrapDiffuse > 0.001
      ? clamp((rawNdl + uWrapDiffuse) / (1.0 + uWrapDiffuse), 0.0, 1.0)
      : NdotL;
    float diffEnergy = diffNdl / (1.0 + uWrapDiffuse * 0.45);
    float NdotV = max(dot(N, V), 0.0);
    float NdotH = max(dot(N, H), 0.0);
    float D = distGGX(NdotH, rough);
    float G = geomSchlick(NdotV, rough) * geomSchlick(NdotL, rough);
    vec3 F = fresnel(max(dot(H, V), 0.0), F0);
    vec3 spec = (D * G * F) / max(4.0 * NdotV * NdotL, 1e-4);
    vec3 kD = (1.0 - F) * (1.0 - metal);
    vec3 radiance = Lcol * (18.0 / d2);
    return (kD * albedo / PI * diffEnergy + spec * NdotL) * radiance;
  }

  void main() {
    vec3 albedo = texture(uAlbedoMap, vUv).rgb * uTint;
    vec3 orm = texture(uOrmMap, vUv).rgb;
    float ao = orm.r;
    float rough = clamp(orm.g, 0.06, 0.98);
    float metal = clamp(orm.b, 0.0, 1.0);

    vec3 Ng = normalize(vNormal);
    if (uDoubleSided > 0.5 && !gl_FrontFacing) Ng = -Ng;
    vec3 T = vTangent.xyz - Ng * dot(Ng, vTangent.xyz);
    float tLen = max(length(T), 1e-5);
    T /= tLen;
    vec3 B = cross(Ng, T) * vTangent.w;
    vec3 nm = texture(uNormalMap, vUv).xyz * 2.0 - 1.0;
    nm.xy *= uNormalScale;
    vec3 N = normalize(mat3(T, B, Ng) * nm);
    vec3 V = normalize(uCamPos - vWorldPos);
    float NdotV = max(dot(N, V), 0.0);

    vec3 F0 = mix(vec3(0.04), albedo, metal);
    vec3 Lo = evalLight(uKeyPos, uKeyCol, N, V, albedo, rough, metal, F0)
            + evalLight(uFillPos, uFillCol, N, V, albedo, rough, metal, F0);

    vec3 R = reflect(-V, N);
    float skyF = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 iblDiff = mix(uAmbientGround, uAmbientSky, clamp(N.y * 0.5 + 0.5, 0.0, 1.0)) * uAmbientStrength * (1.0 - uAlbedoPreserve * 0.65);
    vec3 iblSpec = mix(uAmbientGround, uAmbientSky, skyF) * (1.0 - rough * 0.72) * (0.45 + 0.55 * uAmbientStrength);
    vec3 F_ibl = fresnelRough(NdotV, F0, rough);
    vec3 ambient = ((1.0 - F_ibl) * (1.0 - metal) * albedo * iblDiff + F_ibl * iblSpec) * ao + albedo * uAlbedoPreserve * ao;

    vec3 texEm = texture(uEmissiveMap, vUv).rgb * uEmissiveScale;
    float keyRim = smoothstep(-0.25, 0.50, dot(N, normalize(uKeyPos - vWorldPos)));
    vec3 rim = uRimCol * pow(1.0 - NdotV, 4.4) * (0.05 + 0.32 * (1.0 - rough)) * mix(0.20, 1.0, keyRim);
    fragColor = vec4(ambient + Lo + rim + uEmissive + texEm, 1.0);
  }
`;

const _staticProgCache = new WeakMap();
const DEF_AMB_SKY = new Float32Array([0.62, 0.70, 0.84]);
const DEF_AMB_GND = new Float32Array([0.34, 0.30, 0.25]);
const DEF_KEY_POS = new Float32Array([6, 12, 10]);
const DEF_KEY_COL = new Float32Array([2.2, 2.0, 1.75]);
const DEF_FILL_POS = new Float32Array([-8, 7, 6]);
const DEF_FILL_COL = new Float32Array([0.85, 0.96, 1.18]);
const DEF_RIM_COL = new Float32Array([0.18, 0.22, 0.28]);

function compileStaticShader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error(`[glb-props] Shader compile error: ${log}`);
  }
  return s;
}

function getSharedStaticProgram(gl) {
  let entry = _staticProgCache.get(gl);
  if (entry) return entry;
  const vs = compileStaticShader(gl, gl.VERTEX_SHADER, STATIC_PBR_VS);
  const fs = compileStaticShader(gl, gl.FRAGMENT_SHADER, STATIC_PBR_FS);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(`[glb-props] Program link error: ${gl.getProgramInfoLog(prog)}`);
  }
  const U = (n) => gl.getUniformLocation(prog, n);
  entry = {
    prog,
    uVP: U('uViewProj'),
    uPoseQ: U('uPoseQ'),
    uPoseT: U('uPoseT'),
    uScale: U('uScale'),
    uAlb: U('uAlbedoMap'),
    uNrm: U('uNormalMap'),
    uOrm: U('uOrmMap'),
    uEmMap: U('uEmissiveMap'),
    uEmScale: U('uEmissiveScale'),
    uAmbSky: U('uAmbientSky'),
    uAmbGnd: U('uAmbientGround'),
    uAmbStr: U('uAmbientStrength'),
    uCam: U('uCamPos'),
    uTint: U('uTint'),
    uKPos: U('uKeyPos'),
    uKCol: U('uKeyCol'),
    uFPos: U('uFillPos'),
    uFCol: U('uFillCol'),
    uRim: U('uRimCol'),
    uNrmS: U('uNormalScale'),
    uDS: U('uDoubleSided'),
    uEm: U('uEmissive'),
    uWrapDiff: U('uWrapDiffuse'),
    uAlbPres: U('uAlbedoPreserve'),
  };
  gl.useProgram(prog);
  gl.uniform1i(entry.uAlb, 0);
  gl.uniform1i(entry.uNrm, 1);
  gl.uniform1i(entry.uOrm, 2);
  gl.uniform1i(entry.uEmMap, 3);
  _staticProgCache.set(gl, entry);
  return entry;
}

function createSolidTex1x1(gl, rgba, srgb) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return tex;
}

async function decodeImageBytes(imgEntry) {
  const blob = new Blob([imgEntry.bytes], { type: imgEntry.mimeType || 'image/jpeg' });
  if (typeof createImageBitmap === 'function') {
    return await createImageBitmap(blob, { imageOrientation: 'none', premultiplyAlpha: 'none' });
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function uploadStaticGLB(gl, parsed, _unusedCreateTexturedMeshFn) {
  const sp = getSharedStaticProgram(gl);
  const anisoExt = gl.getExtension('EXT_texture_filter_anisotropic');
  const maxAniso = anisoExt ? Math.min(4, gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1) : 1;

  // Determine which image indices need sRGB vs linear upload
  const imgSrgb = new Uint8Array(parsed.images.length);
  const imgUsed = new Uint8Array(parsed.images.length);
  for (const m of parsed.materials) {
    if (m.albedoImgIdx >= 0) { imgUsed[m.albedoImgIdx] = 1; imgSrgb[m.albedoImgIdx] = 1; }
    if (m.emissiveImgIdx >= 0) { imgUsed[m.emissiveImgIdx] = 1; imgSrgb[m.emissiveImgIdx] = 1; }
    if (m.normalImgIdx >= 0) imgUsed[m.normalImgIdx] = 1;
    if (m.ormImgIdx >= 0) imgUsed[m.ormImgIdx] = 1;
  }

  const ownedTextures = [];
  const trackTex = (t) => { ownedTextures.push(t); return t; };

  const glImages = new Array(parsed.images.length).fill(null);
  await Promise.all(parsed.images.map(async (entry, idx) => {
    if (!entry || !imgUsed[idx]) return;
    const bmp = await decodeImageBytes(entry);
    const tex = trackTex(gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    const isSrgb = imgSrgb[idx] === 1;
    gl.texImage2D(gl.TEXTURE_2D, 0, isSrgb ? gl.SRGB8_ALPHA8 : gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (anisoExt && maxAniso > 1) gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
    gl.generateMipmap(gl.TEXTURE_2D);
    if (bmp && typeof bmp.close === 'function') bmp.close();
    glImages[idx] = tex;
  }));

  const fallbackWhite = trackTex(createSolidTex1x1(gl, new Uint8Array([255, 255, 255, 255]), true));
  const fallbackNormal = trackTex(createSolidTex1x1(gl, new Uint8Array([128, 128, 255, 255]), false));
  const fallbackBlack = trackTex(createSolidTex1x1(gl, new Uint8Array([0, 0, 0, 255]), true));

  const matBundles = parsed.materials.map((m) => {
    const rByte = Math.max(15, Math.min(255, Math.round(m.roughnessFactor * 255)));
    const mByte = Math.max(0, Math.min(255, Math.round(m.metallicFactor * 255)));
    const ormTex = m.ormImgIdx >= 0 && glImages[m.ormImgIdx]
      ? glImages[m.ormImgIdx]
      : trackTex(createSolidTex1x1(gl, new Uint8Array([255, rByte, mByte, 255]), false));
    return {
      albedo: (m.albedoImgIdx >= 0 && glImages[m.albedoImgIdx]) || fallbackWhite,
      normal: (m.normalImgIdx >= 0 && glImages[m.normalImgIdx]) || fallbackNormal,
      orm: ormTex,
      emissive: (m.emissiveImgIdx >= 0 && glImages[m.emissiveImgIdx]) || fallbackBlack,
      baseColorFactor: m.baseColorFactor,
      emissiveFactor: m.emissiveFactor,
      hasEmissiveMap: m.emissiveImgIdx >= 0 && Boolean(glImages[m.emissiveImgIdx]),
      doubleSided: m.doubleSided,
    };
  });

  // Upload ONLY VAO + 5 static buffers per primitive (zero per-primitive shader compilation!)
  const uploadedPrims = parsed.primitives.map((prim) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, prim.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    const normBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, prim.normals, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

    const uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, prim.uvs, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);

    const tanBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, tanBuf);
    gl.bufferData(gl.ARRAY_BUFFER, prim.tangents, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0);

    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, prim.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);

    const bundle = matBundles[prim.materialIndex] || matBundles[0];
    return {
      vao,
      posBuf,
      normBuf,
      uvBuf,
      tanBuf,
      idxBuf,
      idxCount: prim.indices.length,
      idxType: prim.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
      texBundle: bundle,
      doubleSided: bundle.doubleSided,
    };
  });

  function draw(cam, pose7, scale3, lightState) {
    const baseTint = lightState?.tint;
    const baseEm = lightState?.emissive;
    const baseEmScale = lightState?.emissiveScale ?? 0.0;

    gl.useProgram(sp.prog);
    gl.uniformMatrix4fv(sp.uVP, false, cam.viewProj);
    if (pose7) {
      gl.uniform4f(sp.uPoseQ, pose7[0], pose7[1], pose7[2], pose7[3]);
      gl.uniform3f(sp.uPoseT, pose7[4], pose7[5], pose7[6]);
    } else {
      gl.uniform4f(sp.uPoseQ, 1, 0, 0, 0);
      gl.uniform3f(sp.uPoseT, 0, 0, 0);
    }
    if (scale3) gl.uniform3f(sp.uScale, scale3[0], scale3[1], scale3[2]);
    else gl.uniform3f(sp.uScale, 1, 1, 1);

    gl.uniform3fv(sp.uAmbSky, lightState?.ambientSky ?? DEF_AMB_SKY);
    gl.uniform3fv(sp.uAmbGnd, lightState?.ambientGround ?? DEF_AMB_GND);
    gl.uniform1f(sp.uAmbStr, lightState?.ambientStrength ?? 0.9);
    gl.uniform3fv(sp.uCam, cam.eye);
    gl.uniform3fv(sp.uKPos, lightState?.keyPos ?? DEF_KEY_POS);
    gl.uniform3fv(sp.uKCol, lightState?.keyCol ?? DEF_KEY_COL);
    gl.uniform3fv(sp.uFPos, lightState?.fillPos ?? DEF_FILL_POS);
    gl.uniform3fv(sp.uFCol, lightState?.fillCol ?? DEF_FILL_COL);
    gl.uniform3fv(sp.uRim, lightState?.rimCol ?? DEF_RIM_COL);
    gl.uniform1f(sp.uNrmS, lightState?.normalScale ?? 0.92);
    gl.uniform1f(sp.uWrapDiff, lightState?.wrapDiffuse ?? 0.16);
    gl.uniform1f(sp.uAlbPres, lightState?.albedoPreserve ?? 0.08);

    let cullDisabled = false;
    for (let i = 0; i < uploadedPrims.length; i++) {
      const up = uploadedPrims[i];
      const b = up.texBundle;
      if (up.doubleSided !== cullDisabled) {
        if (up.doubleSided) gl.disable(gl.CULL_FACE);
        else gl.enable(gl.CULL_FACE);
        cullDisabled = up.doubleSided;
      }
      gl.bindVertexArray(up.vao);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, b.albedo);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, b.normal);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, b.orm);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, b.emissive);
      const bcf = b.baseColorFactor;
      gl.uniform3f(
        sp.uTint,
        (baseTint ? baseTint[0] : 1) * bcf[0],
        (baseTint ? baseTint[1] : 1) * bcf[1],
        (baseTint ? baseTint[2] : 1) * bcf[2],
      );
      const ef = b.emissiveFactor;
      gl.uniform3f(
        sp.uEm,
        (baseEm ? baseEm[0] : 0) + ef[0],
        (baseEm ? baseEm[1] : 0) + ef[1],
        (baseEm ? baseEm[2] : 0) + ef[2],
      );
      gl.uniform1f(sp.uEmScale, b.hasEmissiveMap ? (baseEmScale || 1.0) : 0.0);
      gl.uniform1f(sp.uDS, up.doubleSided ? 1.0 : 0.0);
      gl.drawElements(gl.TRIANGLES, up.idxCount, up.idxType, 0);
    }
    if (cullDisabled) gl.enable(gl.CULL_FACE);
    gl.bindVertexArray(null);
  }

  function dispose() {
    for (let i = 0; i < uploadedPrims.length; i++) {
      const up = uploadedPrims[i];
      gl.deleteBuffer(up.posBuf);
      gl.deleteBuffer(up.normBuf);
      gl.deleteBuffer(up.uvBuf);
      gl.deleteBuffer(up.tanBuf);
      gl.deleteBuffer(up.idxBuf);
      gl.deleteVertexArray(up.vao);
    }
    for (let i = 0; i < ownedTextures.length; i++) gl.deleteTexture(ownedTextures[i]);
  }

  return {
    bounds: parsed.bounds,
    totalTris: parsed.totalTris,
    primCount: uploadedPrims.length,
    physics: parsed.physics,
    draw,
    dispose,
  };
}

export async function loadStaticGLB(gl, url, _unusedCreateTexturedMeshFn) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch GLB ${url}: HTTP ${res.status}`);
  const buf = await res.arrayBuffer();
  const parsed = parseStaticGLB(buf);
  return await uploadStaticGLB(gl, parsed);
}
