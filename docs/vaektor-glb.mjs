// VÆKTOR — Zero-Three.js Native WebGL2 Binary glTF 2.0 (.glb) Loader,
// Headless-Pure Mesh Normalizer + Auto-Rigger, GPU Dual-Quaternion Skinning (DQS),
// 3-Band Anime Cel / Cook-Torrance PBR + Inverted-Hull Black Ink Outline Renderer.
//
// Self-contained ES module for GitHub Pages (docs/ root) and Node: pairs with docs/vaektor-gl2.mjs createPostFX().
// Pass options.poseToDualQuat (e.g. from engine/dual-quat.mjs) to override the built-in identical implementation.
// parseGLB() and computeAutoSkin() contain ZERO DOM, WebGL, AudioContext, or fetch refs.

const GLB_MAGIC = 0x46546c67; // 'glTF'
const GLB_VERSION = 2;
const CHUNK_JSON = 0x4e4f534a; // 'JSON'
const CHUNK_BIN = 0x004e4942; // 'BIN\0'

const MAX_BONES = 32;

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

const BATTLE_BONE_NAMES = [
  'root',
  'lowerTorso',
  'upperTorso',
  'chest',
  'head',
  'backTailOrCape',
  'auraSway',
];

const APOSE_BONE_NAMES = [
  'pelvis',
  'spine',
  'chest',
  'neck',
  'head',
  'lShoulder',
  'lUpperArm',
  'lForearm',
  'lHand',
  'rShoulder',
  'rUpperArm',
  'rForearm',
  'rHand',
  'lThigh',
  'lShin',
  'lFoot',
  'rThigh',
  'rShin',
  'rFoot',
  'tail',
];

// -------------------------------------------------------------------------
// Pure-JS UTF-8, Base64, Math & Dual-Quaternion Helpers
// -------------------------------------------------------------------------
function decodeUTF8(bytes) {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder('utf-8').decode(bytes);
  }
  let out = '';
  let i = 0;
  const len = bytes.length;
  while (i < len) {
    const c = bytes[i++];
    if (c < 0x80) {
      out += String.fromCharCode(c);
    } else if (c >= 0xc0 && c < 0xe0 && i < len) {
      const c2 = bytes[i++];
      out += String.fromCharCode(((c & 0x1f) << 6) | (c2 & 0x3f));
    } else if (c >= 0xe0 && c < 0xf0 && i + 1 < len) {
      const c2 = bytes[i++];
      const c3 = bytes[i++];
      out += String.fromCharCode(((c & 0x0f) << 12) | ((c2 & 0x3f) << 6) | (c3 & 0x3f));
    } else if (c >= 0xf0 && i + 2 < len) {
      const c2 = bytes[i++];
      const c3 = bytes[i++];
      const c4 = bytes[i++];
      let cp =
        ((c & 0x07) << 18) |
        ((c2 & 0x3f) << 12) |
        ((c3 & 0x3f) << 6) |
        (c4 & 0x3f);
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    }
  }
  return out;
}

function decodeBase64ToArrayBuffer(b64) {
  const clean = b64.replace(/\s+/g, '');
  if (typeof atob === 'function') {
    const binStr = atob(clean);
    const len = binStr.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = binStr.charCodeAt(i);
    return bytes.buffer;
  }
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const lookup = new Uint8Array(128);
  lookup.fill(255);
  for (let i = 0; i < chars.length; i++) lookup[chars.charCodeAt(i)] = i;
  let pad = 0;
  if (clean.endsWith('==')) pad = 2;
  else if (clean.endsWith('=')) pad = 1;
  const outLen = Math.max(0, Math.floor((clean.length * 3) / 4) - pad);
  const bytes = new Uint8Array(outLen);
  let p = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = lookup[clean.charCodeAt(i)] & 63;
    const b = lookup[clean.charCodeAt(i + 1)] & 63;
    const c = lookup[clean.charCodeAt(i + 2)] & 63;
    const d = lookup[clean.charCodeAt(i + 3)] & 63;
    const triple = (a << 18) | (b << 12) | (c << 6) | d;
    if (p < outLen) bytes[p++] = (triple >> 16) & 0xff;
    if (p < outLen) bytes[p++] = (triple >> 8) & 0xff;
    if (p < outLen) bytes[p++] = triple & 0xff;
  }
  return bytes.buffer;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function qMulWXYZ(a, b) {
  const aw = a[0], ax = a[1], ay = a[2], az = a[3];
  const bw = b[0], bx = b[1], by = b[2], bz = b[3];
  return [
    aw * bw - ax * bx - ay * by - az * bz,
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
  ];
}

function qCanonicalWXYZ(q) {
  let w = q[0], x = q[1], y = q[2], z = q[3];
  const mag = Math.hypot(w, x, y, z);
  if (!(mag > 1e-12) || !Number.isFinite(mag)) return [1, 0, 0, 0];
  const inv = 1 / mag;
  w *= inv; x *= inv; y *= inv; z *= inv;
  if (w < 0 || (w === 0 && (x < 0 || (x === 0 && (y < 0 || (y === 0 && z < 0)))))) {
    w = -w; x = -x; y = -y; z = -z;
  }
  return [w, x, y, z];
}

function eulerXYZToQuatWXYZ(rx, ry, rz) {
  const hx = rx * 0.5, hy = ry * 0.5, hz = rz * 0.5;
  const cx = Math.cos(hx), sx = Math.sin(hx);
  const cy = Math.cos(hy), sy = Math.sin(hy);
  const cz = Math.cos(hz), sz = Math.sin(hz);
  // Z * Y * X intrinsic-friendly order (yaw Y, pitch X, roll Z)
  const w = cy * cx * cz + sy * sx * sz;
  const x = cy * sx * cz + sy * cx * sz;
  const y = sy * cx * cz - cy * sx * sz;
  const z = cy * cx * sz - sy * sx * cz;
  return qCanonicalWXYZ([w, x, y, z]);
}

function qRotateVecWXYZ(q, v) {
  const w = q[0], x = q[1], y = q[2], z = q[3];
  const vx = v[0], vy = v[1], vz = v[2];
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  return [
    vx + w * tx + (y * tz - z * ty),
    vy + w * ty + (z * tx - x * tz),
    vz + w * tz + (x * ty - y * tx),
  ];
}

// Pure-JS poseToDualQuat matching engine/dual-quat.mjs poseToDualQuat (zero external imports):
// Input pose:  [qw, qx, qy, qz, tx, ty, tz]
// Output dq:   Float64Array[8] = [rw, rx, ry, rz, dw, dx, dy, dz]
function poseToDualQuatLocal(pose) {
  const q = qCanonicalWXYZ([pose[0], pose[1], pose[2], pose[3]]);
  const d = qMulWXYZ([0, pose[4], pose[5], pose[6]], q);
  return Float64Array.of(q[0], q[1], q[2], q[3], 0.5 * d[0], 0.5 * d[1], 0.5 * d[2], 0.5 * d[3]);
}

function mat4Identity() {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ]);
}

function mat4Mul(a, b, out) {
  const dst = out || new Float32Array(16);
  const a00 = a[0], a01 = a[4], a02 = a[8], a03 = a[12];
  const a10 = a[1], a11 = a[5], a12 = a[9], a13 = a[13];
  const a20 = a[2], a21 = a[6], a22 = a[10], a23 = a[14];
  const a30 = a[3], a31 = a[7], a32 = a[11], a33 = a[15];
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    dst[c * 4] = a00 * b0 + a01 * b1 + a02 * b2 + a03 * b3;
    dst[c * 4 + 1] = a10 * b0 + a11 * b1 + a12 * b2 + a13 * b3;
    dst[c * 4 + 2] = a20 * b0 + a21 * b1 + a22 * b2 + a23 * b3;
    dst[c * 4 + 3] = a30 * b0 + a31 * b1 + a32 * b2 + a33 * b3;
  }
  return dst;
}

function mat4FromNode(node) {
  if (node.matrix && node.matrix.length === 16) {
    return new Float32Array(node.matrix);
  }
  const t = node.translation || [0, 0, 0];
  const r = node.rotation || [0, 0, 0, 1]; // glTF is [x, y, z, w]
  const s = node.scale || [1, 1, 1];
  const x = r[0], y = r[1], z = r[2], w = r[3];
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  const sx = s[0], sy = s[1], sz = s[2];
  const m = new Float32Array(16);
  m[0] = (1 - (yy + zz)) * sx;
  m[1] = (xy + wz) * sx;
  m[2] = (xz - wy) * sx;
  m[3] = 0;
  m[4] = (xy - wz) * sy;
  m[5] = (1 - (xx + zz)) * sy;
  m[6] = (yz + wx) * sy;
  m[7] = 0;
  m[8] = (xz + wy) * sz;
  m[9] = (yz - wx) * sz;
  m[10] = (1 - (xx + yy)) * sz;
  m[11] = 0;
  m[12] = t[0];
  m[13] = t[1];
  m[14] = t[2];
  m[15] = 1;
  return m;
}

function mat4TransformPoint(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

function mat4TransformDir(m, x, y, z) {
  const ox = m[0] * x + m[4] * y + m[8] * z;
  const oy = m[1] * x + m[5] * y + m[9] * z;
  const oz = m[2] * x + m[6] * y + m[10] * z;
  const l = Math.hypot(ox, oy, oz);
  if (l > 1e-8 && Number.isFinite(l)) return [ox / l, oy / l, oz / l];
  return [0, 1, 0];
}

function mat4InvertAffine(m) {
  // General 4x4 cofactor inverse (safe for rigid & scaled transforms)
  const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
  const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
  const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
  const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;
  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det || !Number.isFinite(det)) return mat4Identity();
  det = 1.0 / det;
  const out = new Float32Array(16);
  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return out;
}

function isIdentityMat4(m) {
  return (
    Math.abs(m[0] - 1) < 1e-6 && Math.abs(m[5] - 1) < 1e-6 &&
    Math.abs(m[10] - 1) < 1e-6 && Math.abs(m[15] - 1) < 1e-6 &&
    Math.abs(m[1]) < 1e-6 && Math.abs(m[2]) < 1e-6 && Math.abs(m[3]) < 1e-6 &&
    Math.abs(m[4]) < 1e-6 && Math.abs(m[6]) < 1e-6 && Math.abs(m[7]) < 1e-6 &&
    Math.abs(m[8]) < 1e-6 && Math.abs(m[9]) < 1e-6 && Math.abs(m[11]) < 1e-6 &&
    Math.abs(m[12]) < 1e-6 && Math.abs(m[13]) < 1e-6 && Math.abs(m[14]) < 1e-6
  );
}

function sniffImageMime(bytes) {
  if (!bytes || bytes.length < 12) return 'image/jpeg';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return 'image/jpeg';
}

// -------------------------------------------------------------------------
// glTF Accessor Decoding (handles offsets, stride, normalized ints, sparse)
// -------------------------------------------------------------------------
function readComponent(dv, byteOffset, componentType, normalized) {
  let v;
  switch (componentType) {
    case COMP_BYTE:
      v = dv.getInt8(byteOffset);
      return normalized ? Math.max(v / 127, -1) : v;
    case COMP_UBYTE:
      v = dv.getUint8(byteOffset);
      return normalized ? v / 255 : v;
    case COMP_SHORT:
      v = dv.getInt16(byteOffset, true);
      return normalized ? Math.max(v / 32767, -1) : v;
    case COMP_USHORT:
      v = dv.getUint16(byteOffset, true);
      return normalized ? v / 65535 : v;
    case COMP_UINT:
      return dv.getUint32(byteOffset, true);
    case COMP_FLOAT:
    default:
      return dv.getFloat32(byteOffset, true);
  }
}

function readAccessor(gltf, binBytes, accessorIndex, forceFloat) {
  if (accessorIndex === undefined || accessorIndex === null) return null;
  const acc = gltf.accessors && gltf.accessors[accessorIndex];
  if (!acc) throw new Error('Invalid glTF accessor index: ' + accessorIndex);

  const compCount = TYPE_COUNTS[acc.type];
  const compSize = COMP_SIZES[acc.componentType];
  if (!compCount || !compSize) {
    throw new Error('Unsupported accessor type/componentType: ' + acc.type + '/' + acc.componentType);
  }
  const rawCount = acc.count;
  if (!Number.isInteger(rawCount) || rawCount < 0 || rawCount > 50000000) {
    throw new Error('Invalid glTF accessor count: ' + rawCount);
  }
  const count = rawCount;
  const total = count * compCount;
  if (!Number.isSafeInteger(total) || total > 200000000) {
    throw new Error('glTF accessor exceeds safe element limit: ' + total);
  }
  const normalized = !!acc.normalized;

  let out;
  if (forceFloat || normalized || acc.componentType === COMP_FLOAT) {
    out = new Float32Array(total);
  } else if (acc.componentType === COMP_UINT) {
    out = new Uint32Array(total);
  } else if (acc.componentType === COMP_USHORT) {
    out = new Uint16Array(total);
  } else if (acc.componentType === COMP_UBYTE) {
    out = new Uint8Array(total);
  } else if (acc.componentType === COMP_SHORT) {
    out = new Int16Array(total);
  } else {
    out = new Int8Array(total);
  }

  const binDV = binBytes
    ? new DataView(binBytes.buffer, binBytes.byteOffset, binBytes.byteLength)
    : null;

  if (acc.bufferView !== undefined && acc.bufferView !== null) {
    if (!binDV) throw new Error('glTF accessor references bufferView without BIN chunk');
    const bv = gltf.bufferViews && gltf.bufferViews[acc.bufferView];
    if (!bv) throw new Error('Invalid glTF bufferView index: ' + acc.bufferView);

    const bvOffset = bv.byteOffset === undefined ? 0 : bv.byteOffset;
    const accOffset = acc.byteOffset === undefined ? 0 : acc.byteOffset;
    if (!Number.isInteger(bvOffset) || bvOffset < 0 || !Number.isInteger(accOffset) || accOffset < 0) {
      throw new Error('glTF accessor/bufferView has negative or invalid byteOffset');
    }
    const bvEnd = bv.byteLength === undefined ? binBytes.byteLength : bvOffset + bv.byteLength;
    if (!Number.isSafeInteger(bvEnd) || (bv.byteLength !== undefined && bv.byteLength < 0) || bvEnd > binBytes.byteLength) {
      throw new Error('glTF bufferView out of BIN bounds: ' + bvEnd + ' > ' + binBytes.byteLength);
    }

    const elemSize = compCount * compSize;
    const rawStride = bv.byteStride === undefined ? 0 : bv.byteStride;
    if (!Number.isInteger(rawStride) || rawStride < 0 || (rawStride > 0 && rawStride < elemSize)) {
      throw new Error('Invalid glTF bufferView byteStride: ' + rawStride + ' (elemSize ' + elemSize + ')');
    }
    const stride = rawStride > 0 ? rawStride : elemSize;
    const baseOffset = bvOffset + accOffset;
    const neededEnd = count > 0 ? baseOffset + (count - 1) * stride + elemSize : baseOffset;
    if (!Number.isSafeInteger(neededEnd) || baseOffset < 0 || neededEnd > bvEnd || neededEnd > binBytes.byteLength) {
      throw new Error(
        'glTF accessor out of BIN bounds: needed ' + neededEnd + ' > ' + Math.min(bvEnd, binBytes.byteLength)
      );
    }

    // Fast path for tightly-packed Float32 aligned buffers
    const canFastF32 =
      count > 0 &&
      out instanceof Float32Array &&
      acc.componentType === COMP_FLOAT &&
      !normalized &&
      stride === elemSize &&
      ((binBytes.byteOffset + baseOffset) & 3) === 0;

    if (canFastF32) {
      const src = new Float32Array(binBytes.buffer, binBytes.byteOffset + baseOffset, total);
      out.set(src);
    } else if (count > 0) {
      let dst = 0;
      for (let i = 0; i < count; i++) {
        let rowOff = baseOffset + i * stride;
        for (let k = 0; k < compCount; k++) {
          out[dst++] = readComponent(binDV, rowOff, acc.componentType, normalized);
          rowOff += compSize;
        }
      }
    }
  }

  // Optional glTF sparse accessor override
  if (acc.sparse && acc.sparse.count > 0) {
    if (!binDV) throw new Error('glTF sparse accessor requires BIN chunk');
    const sp = acc.sparse;
    if (!Number.isInteger(sp.count) || sp.count < 0 || sp.count > count) {
      throw new Error('Invalid glTF sparse accessor count: ' + sp.count);
    }
    const spCount = sp.count;
    const idxInfo = sp.indices;
    const valInfo = sp.values;
    const idxBV = idxInfo && gltf.bufferViews && gltf.bufferViews[idxInfo.bufferView];
    const valBV = valInfo && gltf.bufferViews && gltf.bufferViews[valInfo.bufferView];
    const validIdxType =
      idxInfo &&
      (idxInfo.componentType === COMP_UBYTE ||
        idxInfo.componentType === COMP_USHORT ||
        idxInfo.componentType === COMP_UINT);
    const idxCompSize = validIdxType ? COMP_SIZES[idxInfo.componentType] : 0;
    if (!idxBV || !valBV || !idxCompSize) {
      throw new Error('Invalid glTF sparse accessor bufferView or index componentType');
    }
    const idxBvOff = idxBV.byteOffset === undefined ? 0 : idxBV.byteOffset;
    const valBvOff = valBV.byteOffset === undefined ? 0 : valBV.byteOffset;
    const idxOff = idxInfo.byteOffset === undefined ? 0 : idxInfo.byteOffset;
    const valOff = valInfo.byteOffset === undefined ? 0 : valInfo.byteOffset;
    if (
      !Number.isInteger(idxBvOff) || idxBvOff < 0 ||
      !Number.isInteger(valBvOff) || valBvOff < 0 ||
      !Number.isInteger(idxOff) || idxOff < 0 ||
      !Number.isInteger(valOff) || valOff < 0
    ) {
      throw new Error('glTF sparse accessor has negative or invalid byteOffset');
    }
    const idxBvEnd = idxBV.byteLength === undefined ? binBytes.byteLength : idxBvOff + idxBV.byteLength;
    const valBvEnd = valBV.byteLength === undefined ? binBytes.byteLength : valBvOff + valBV.byteLength;
    if (
      (idxBV.byteLength !== undefined && idxBV.byteLength < 0) ||
      (valBV.byteLength !== undefined && valBV.byteLength < 0) ||
      idxBvEnd > binBytes.byteLength ||
      valBvEnd > binBytes.byteLength
    ) {
      throw new Error('glTF sparse accessor bufferView out of BIN bounds');
    }
    const idxBase = idxBvOff + idxOff;
    const valBase = valBvOff + valOff;
    const valElemSize = compCount * compSize;
    const rawValStride = valBV.byteStride === undefined ? 0 : valBV.byteStride;
    if (!Number.isInteger(rawValStride) || rawValStride < 0 || (rawValStride > 0 && rawValStride < valElemSize)) {
      throw new Error('Invalid glTF sparse value byteStride: ' + rawValStride);
    }
    const valStride = rawValStride > 0 ? rawValStride : valElemSize;
    const idxEnd = idxBase + spCount * idxCompSize;
    const valEnd = valBase + (spCount - 1) * valStride + valElemSize;
    if (
      !Number.isSafeInteger(idxEnd) || !Number.isSafeInteger(valEnd) ||
      idxBase < 0 || valBase < 0 ||
      idxEnd > idxBvEnd || valEnd > valBvEnd ||
      idxEnd > binBytes.byteLength || valEnd > binBytes.byteLength
    ) {
      throw new Error('glTF sparse accessor out of BIN bounds');
    }
    for (let i = 0; i < spCount; i++) {
      const targetIdx = readComponent(binDV, idxBase + i * idxCompSize, idxInfo.componentType, false);
      if (!(targetIdx >= 0 && targetIdx < count) || Math.floor(targetIdx) !== targetIdx) {
        throw new Error('glTF sparse accessor target index out of range: ' + targetIdx);
      }
      let rowOff = valBase + i * valStride;
      for (let k = 0; k < compCount; k++) {
        out[targetIdx * compCount + k] = readComponent(binDV, rowOff, acc.componentType, normalized);
        rowOff += compSize;
      }
    }
  }

  return {
    data: out,
    count,
    components: compCount,
    componentType: acc.componentType,
    normalized,
  };
}

// -------------------------------------------------------------------------
// Geometry Processing: Smooth Vertex Normals & Normalization
// -------------------------------------------------------------------------
function computeSmoothNormals(positions, indices, vertCount) {
  const normals = new Float32Array(vertCount * 3);
  const triCount = (indices.length / 3) | 0;

  for (let t = 0; t < triCount; t++) {
    const i0 = indices[t * 3] * 3;
    const i1 = indices[t * 3 + 1] * 3;
    const i2 = indices[t * 3 + 2] * 3;
    const x0 = positions[i0], y0 = positions[i0 + 1], z0 = positions[i0 + 2];
    const e1x = positions[i1] - x0;
    const e1y = positions[i1 + 1] - y0;
    const e1z = positions[i1 + 2] - z0;
    const e2x = positions[i2] - x0;
    const e2y = positions[i2 + 1] - y0;
    const e2z = positions[i2 + 2] - z0;
    // Area-weighted face normal (magnitude = 2 * area)
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    if (Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz)) {
      normals[i0] += nx; normals[i0 + 1] += ny; normals[i0 + 2] += nz;
      normals[i1] += nx; normals[i1 + 1] += ny; normals[i1 + 2] += nz;
      normals[i2] += nx; normals[i2 + 1] += ny; normals[i2 + 2] += nz;
    }
  }

  for (let i = 0; i < vertCount; i++) {
    const o = i * 3;
    const nx = normals[o], ny = normals[o + 1], nz = normals[o + 2];
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-8 && Number.isFinite(len)) {
      const inv = 1 / len;
      normals[o] = nx * inv;
      normals[o + 1] = ny * inv;
      normals[o + 2] = nz * inv;
    } else {
      normals[o] = 0;
      normals[o + 1] = 1;
      normals[o + 2] = 0;
    }
  }
  return normals;
}

function sanitizeNormals(normals, positions, indices, vertCount) {
  let invalid = 0;
  for (let i = 0; i < vertCount; i++) {
    const o = i * 3;
    const nx = normals[o], ny = normals[o + 1], nz = normals[o + 2];
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-8 && Number.isFinite(len)) {
      const inv = 1 / len;
      normals[o] = nx * inv;
      normals[o + 1] = ny * inv;
      normals[o + 2] = nz * inv;
    } else {
      invalid++;
    }
  }
  if (invalid === vertCount) {
    return computeSmoothNormals(positions, indices, vertCount);
  }
  if (invalid > 0) {
    const fallback = computeSmoothNormals(positions, indices, vertCount);
    for (let i = 0; i < vertCount; i++) {
      const o = i * 3;
      const len = Math.hypot(normals[o], normals[o + 1], normals[o + 2]);
      if (!(len > 1e-8) || !Number.isFinite(len)) {
        normals[o] = fallback[o];
        normals[o + 1] = fallback[o + 1];
        normals[o + 2] = fallback[o + 2];
      }
    }
  }
  return normals;
}

function computeAABB(positions, vertCount) {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < vertCount; i++) {
    const o = i * 3;
    const x = positions[o], y = positions[o + 1], z = positions[o + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  if (!Number.isFinite(minX)) {
    return {
      min: [0, 0, 0], max: [0, 0, 0],
      center: [0, 0, 0], size: [0, 0, 0], height: 0,
    };
  }
  const sx = maxX - minX, sy = maxY - minY, sz = maxZ - minZ;
  return {
    min: [minX, minY, minZ],
    max: [maxX, maxY, maxZ],
    center: [0.5 * (minX + maxX), 0.5 * (minY + maxY), 0.5 * (minZ + maxZ)],
    size: [sx, sy, sz],
    height: sy,
  };
}

// -------------------------------------------------------------------------
// 1. Headless-Pure Binary glTF 2.0 Parser
// -------------------------------------------------------------------------
function parseGLB(input, opts) {
  const options = opts || {};
  let bytes;
  if (input instanceof ArrayBuffer) {
    bytes = new Uint8Array(input);
  } else if (ArrayBuffer.isView(input)) {
    bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  } else {
    throw new TypeError('parseGLB expects an ArrayBuffer or TypedArray');
  }

  if (bytes.byteLength < 12) {
    throw new Error('GLB buffer too short: ' + bytes.byteLength + ' bytes');
  }

  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = dv.getUint32(0, true);
  const version = dv.getUint32(4, true);
  const declaredLength = dv.getUint32(8, true);

  if (magic !== GLB_MAGIC) {
    throw new Error('Invalid GLB magic: 0x' + magic.toString(16));
  }
  if (version !== GLB_VERSION) {
    throw new Error('Unsupported GLB version: ' + version + ' (expected 2)');
  }

  const endOffset = Math.min(bytes.byteLength, declaredLength >= 12 ? declaredLength : bytes.byteLength);
  let offset = 12;
  let gltf = null;
  let binBytes = null;

  while (offset + 8 <= endOffset) {
    const chunkLen = dv.getUint32(offset, true);
    const chunkType = dv.getUint32(offset + 4, true);
    offset += 8;
    if (offset + chunkLen > endOffset) {
      throw new Error('GLB chunk extends beyond buffer length');
    }
    if (chunkType === CHUNK_JSON && gltf === null) {
      const jsonBytes = bytes.subarray(offset, offset + chunkLen);
      gltf = JSON.parse(decodeUTF8(jsonBytes));
    } else if (chunkType === CHUNK_BIN && binBytes === null) {
      binBytes = bytes.subarray(offset, offset + chunkLen);
    }
    offset += chunkLen;
  }

  if (!gltf || typeof gltf !== 'object' || Array.isArray(gltf)) {
    throw new Error('GLB missing valid JSON object chunk');
  }

  // Build node parent map & world transforms
  const nodes = gltf.nodes || [];
  const nodeParents = new Int32Array(nodes.length);
  nodeParents.fill(-1);
  for (let i = 0; i < nodes.length; i++) {
    const children = nodes[i].children;
    if (Array.isArray(children)) {
      for (let k = 0; k < children.length; k++) {
        const ci = children[k];
        if (ci >= 0 && ci < nodes.length) nodeParents[ci] = i;
      }
    }
  }

  const nodeWorldMats = new Array(nodes.length);
  const worldVisiting = new Uint8Array(nodes.length);
  function getNodeWorldMat(idx) {
    if (nodeWorldMats[idx]) return nodeWorldMats[idx];
    if (worldVisiting[idx]) return mat4Identity();
    worldVisiting[idx] = 1;
    const local = mat4FromNode(nodes[idx]);
    const p = nodeParents[idx];
    nodeWorldMats[idx] = p >= 0 ? mat4Mul(getNodeWorldMat(p), local) : local;
    worldVisiting[idx] = 0;
    return nodeWorldMats[idx];
  }
  for (let i = 0; i < nodes.length; i++) getNodeWorldMat(i);

  // Gather mesh primitive entries from active scene (or fallback to meshes[0])
  const primitiveEntries = [];
  const sceneIdx = gltf.scene !== undefined ? gltf.scene : 0;
  const scene = gltf.scenes && gltf.scenes[sceneIdx];
  const meshVisiting = new Uint8Array(nodes.length);

  function collectNodeMeshes(nodeIdx) {
    if (nodeIdx < 0 || nodeIdx >= nodes.length || meshVisiting[nodeIdx]) return;
    const node = nodes[nodeIdx];
    if (!node) return;
    meshVisiting[nodeIdx] = 1;
    if (node.mesh !== undefined && gltf.meshes && gltf.meshes[node.mesh]) {
      const mesh = gltf.meshes[node.mesh];
      const prims = mesh.primitives || [];
      for (let p = 0; p < prims.length; p++) {
        const mode = prims[p].mode === undefined ? 4 : prims[p].mode;
        if (mode === 4) {
          primitiveEntries.push({
            prim: prims[p],
            nodeIdx,
            skinIdx: node.skin !== undefined ? node.skin : -1,
            worldMat: nodeWorldMats[nodeIdx] || mat4Identity(),
          });
        }
      }
    }
    if (Array.isArray(node.children)) {
      for (let c = 0; c < node.children.length; c++) collectNodeMeshes(node.children[c]);
    }
    meshVisiting[nodeIdx] = 0;
  }

  if (scene && Array.isArray(scene.nodes)) {
    for (let i = 0; i < scene.nodes.length; i++) collectNodeMeshes(scene.nodes[i]);
  }
  if (primitiveEntries.length === 0 && Array.isArray(gltf.meshes)) {
    for (let m = 0; m < gltf.meshes.length; m++) {
      const prims = gltf.meshes[m].primitives || [];
      for (let p = 0; p < prims.length; p++) {
        const mode = prims[p].mode === undefined ? 4 : prims[p].mode;
        if (mode === 4) {
          primitiveEntries.push({ prim: prims[p], nodeIdx: -1, skinIdx: -1, worldMat: mat4Identity() });
        }
      }
    }
  }
  if (primitiveEntries.length === 0) {
    throw new Error('GLB contains no triangle mesh primitives');
  }

  // Read & merge primitives
  const posChunks = [];
  const nrmChunks = [];
  const uvChunks = [];
  const idxChunks = [];
  const jntChunks = [];
  const wgtChunks = [];
  const colChunks = [];
  let totalVerts = 0;
  let totalIndices = 0;
  let anySourceNormals = false;
  let anyMissingNormals = false;
  let anySourceJoints = false;
  let anySourceWeights = false;
  let anySourceColors = false;
  let primaryMaterialIdx = -1;
  let primarySkinIdx = -1;

  for (let e = 0; e < primitiveEntries.length; e++) {
    const entry = primitiveEntries[e];
    const prim = entry.prim;
    const attrs = prim.attributes || {};
    if (primaryMaterialIdx < 0 && prim.material !== undefined) primaryMaterialIdx = prim.material;
    if (primarySkinIdx < 0 && entry.skinIdx >= 0) primarySkinIdx = entry.skinIdx;

    const posAcc = readAccessor(gltf, binBytes, attrs.POSITION, true);
    if (!posAcc || posAcc.components !== 3) {
      throw new Error('glTF primitive missing valid VEC3 POSITION attribute');
    }
    const vCount = posAcc.count;
    const posData = posAcc.data;
    const hasStaticXform = entry.skinIdx < 0 && !isIdentityMat4(entry.worldMat);
    if (hasStaticXform) {
      const m = entry.worldMat;
      for (let i = 0; i < vCount; i++) {
        const o = i * 3;
        const tp = mat4TransformPoint(m, posData[o], posData[o + 1], posData[o + 2]);
        posData[o] = tp[0]; posData[o + 1] = tp[1]; posData[o + 2] = tp[2];
      }
    }
    posChunks.push(posData);

    // NORMAL (optional)
    if (attrs.NORMAL !== undefined) {
      const nrmAcc = readAccessor(gltf, binBytes, attrs.NORMAL, true);
      if (nrmAcc && nrmAcc.count === vCount && nrmAcc.components === 3) {
        anySourceNormals = true;
        const nd = nrmAcc.data;
        if (hasStaticXform) {
          const m = entry.worldMat;
          for (let i = 0; i < vCount; i++) {
            const o = i * 3;
            const tn = mat4TransformDir(m, nd[o], nd[o + 1], nd[o + 2]);
            nd[o] = tn[0]; nd[o + 1] = tn[1]; nd[o + 2] = tn[2];
          }
        }
        nrmChunks.push(nd);
      } else {
        anyMissingNormals = true;
        nrmChunks.push(null);
      }
    } else {
      anyMissingNormals = true;
      nrmChunks.push(null);
    }

    // TEXCOORD_0 (optional)
    if (attrs.TEXCOORD_0 !== undefined) {
      const uvAcc = readAccessor(gltf, binBytes, attrs.TEXCOORD_0, true);
      uvChunks.push(uvAcc && uvAcc.count === vCount && uvAcc.components === 2 ? uvAcc.data : new Float32Array(vCount * 2));
    } else {
      uvChunks.push(new Float32Array(vCount * 2));
    }

    // JOINTS_0 (optional)
    if (attrs.JOINTS_0 !== undefined) {
      const jAcc = readAccessor(gltf, binBytes, attrs.JOINTS_0, false);
      if (jAcc && jAcc.count === vCount && jAcc.components === 4) {
        anySourceJoints = true;
        const jd = new Uint16Array(vCount * 4);
        for (let i = 0; i < vCount * 4; i++) jd[i] = clamp(jAcc.data[i] | 0, 0, MAX_BONES - 1);
        jntChunks.push(jd);
      } else {
        jntChunks.push(null);
      }
    } else {
      jntChunks.push(null);
    }

    // WEIGHTS_0 (optional)
    if (attrs.WEIGHTS_0 !== undefined) {
      const wAcc = readAccessor(gltf, binBytes, attrs.WEIGHTS_0, true);
      if (wAcc && wAcc.count === vCount && wAcc.components === 4) {
        anySourceWeights = true;
        wgtChunks.push(wAcc.data);
      } else {
        wgtChunks.push(null);
      }
    } else {
      wgtChunks.push(null);
    }

    // COLOR_0 (optional)
    if (attrs.COLOR_0 !== undefined) {
      const cAcc = readAccessor(gltf, binBytes, attrs.COLOR_0, true);
      if (cAcc && cAcc.count === vCount && (cAcc.components === 3 || cAcc.components === 4)) {
        anySourceColors = true;
        const cd = new Float32Array(vCount * 4);
        if (cAcc.components === 4) {
          cd.set(cAcc.data);
        } else {
          for (let i = 0; i < vCount; i++) {
            cd[i * 4] = cAcc.data[i * 3];
            cd[i * 4 + 1] = cAcc.data[i * 3 + 1];
            cd[i * 4 + 2] = cAcc.data[i * 3 + 2];
            cd[i * 4 + 3] = 1;
          }
        }
        colChunks.push(cd);
      } else {
        colChunks.push(null);
      }
    } else {
      colChunks.push(null);
    }

    // Indices (UNSIGNED_BYTE / UNSIGNED_SHORT / UNSIGNED_INT or non-indexed)
    let primIdx;
    if (prim.indices !== undefined) {
      const iAcc = readAccessor(gltf, binBytes, prim.indices, false);
      if (!iAcc || iAcc.components !== 1) {
        throw new Error('glTF primitive indices accessor must be SCALAR');
      }
      primIdx = new Uint32Array(iAcc.count);
      for (let i = 0; i < iAcc.count; i++) {
        const idxVal = iAcc.data[i];
        if (!(idxVal >= 0 && idxVal < vCount) || Math.floor(idxVal) !== idxVal) {
          throw new Error('glTF primitive index out of range: ' + idxVal + ' >= ' + vCount);
        }
        primIdx[i] = idxVal + totalVerts;
      }
    } else {
      primIdx = new Uint32Array(vCount);
      for (let i = 0; i < vCount; i++) primIdx[i] = i + totalVerts;
    }
    if (vCount === 0 || primIdx.length === 0) {
      throw new Error('glTF primitive has zero vertices or indices');
    }
    idxChunks.push(primIdx);

    totalVerts += vCount;
    totalIndices += primIdx.length;
  }

  if (totalVerts === 0 || totalIndices === 0) {
    throw new Error('GLB contains zero valid vertices or triangle indices');
  }

  // Flatten merged arrays
  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint32Array(totalIndices);
  const hasCompleteNormals = anySourceNormals && !anyMissingNormals;
  const normals = hasCompleteNormals ? new Float32Array(totalVerts * 3) : null;
  const joints = anySourceJoints && anySourceWeights ? new Uint16Array(totalVerts * 4) : null;
  const weights = anySourceJoints && anySourceWeights ? new Float32Array(totalVerts * 4) : null;
  const colors = anySourceColors ? new Float32Array(totalVerts * 4) : null;

  let vCursor = 0;
  let iCursor = 0;
  for (let e = 0; e < primitiveEntries.length; e++) {
    const pChunk = posChunks[e];
    const vc = (pChunk.length / 3) | 0;
    positions.set(pChunk, vCursor * 3);
    uvs.set(uvChunks[e], vCursor * 2);
    if (normals && nrmChunks[e]) normals.set(nrmChunks[e], vCursor * 3);
    if (joints && weights) {
      if (jntChunks[e] && wgtChunks[e]) {
        joints.set(jntChunks[e], vCursor * 4);
        weights.set(wgtChunks[e], vCursor * 4);
      } else {
        for (let k = 0; k < vc; k++) weights[(vCursor + k) * 4] = 1.0;
      }
    }
    if (colors) {
      if (colChunks[e]) {
        colors.set(colChunks[e], vCursor * 4);
      } else {
        for (let k = 0; k < vc; k++) {
          const co = (vCursor + k) * 4;
          colors[co] = colors[co + 1] = colors[co + 2] = colors[co + 3] = 1.0;
        }
      }
    }
    const ic = idxChunks[e];
    indices.set(ic, iCursor);
    vCursor += vc;
    iCursor += ic.length;
  }

  // Parse glTF skin (if present)
  let skin = null;
  if (primarySkinIdx >= 0 && gltf.skins && gltf.skins[primarySkinIdx]) {
    const gSkin = gltf.skins[primarySkinIdx];
    const jointNodes = Array.isArray(gSkin.joints) ? gSkin.joints.slice() : [];
    const numBones = Math.min(jointNodes.length, MAX_BONES);
    const nodeToBone = new Map();
    for (let i = 0; i < numBones; i++) nodeToBone.set(jointNodes[i], i);

    const parentIndices = new Int32Array(numBones);
    parentIndices.fill(-1);
    for (let i = 0; i < numBones; i++) {
      let p = nodeParents[jointNodes[i]];
      while (p >= 0) {
        if (nodeToBone.has(p)) {
          parentIndices[i] = nodeToBone.get(p);
          break;
        }
        p = nodeParents[p];
      }
    }

    let ibm = null;
    if (gSkin.inverseBindMatrices !== undefined) {
      const ibmAcc = readAccessor(gltf, binBytes, gSkin.inverseBindMatrices, true);
      if (ibmAcc && ibmAcc.components === 16) {
        ibm = new Float32Array(numBones * 16);
        const copyCount = Math.min(ibmAcc.count, numBones) * 16;
        ibm.set(ibmAcc.data.subarray(0, copyCount));
      }
    }
    if (!ibm) {
      ibm = new Float32Array(numBones * 16);
      for (let i = 0; i < numBones; i++) ibm.set(mat4Identity(), i * 16);
    }

    const restBonePos = new Float32Array(numBones * 3);
    const boneNames = new Array(numBones);
    for (let i = 0; i < numBones; i++) {
      const ni = jointNodes[i];
      const nm = nodes[ni] || {};
      boneNames[i] = nm.name || ('bone_' + i);
      const wm = nodeWorldMats[ni] || mat4Identity();
      restBonePos[i * 3] = wm[12];
      restBonePos[i * 3 + 1] = wm[13];
      restBonePos[i * 3 + 2] = wm[14];
    }

    skin = {
      numBones,
      jointNodes: jointNodes.slice(0, numBones),
      boneNames,
      parentIndices,
      inverseBindMatrices: ibm,
      restBonePos,
      rigMode: 'source_gltf',
    };
  }

  // Auto-normalize geometry: shift minY -> 0, center X/Z, uniform scale to targetHeight, rotate Y by rotY
  const rawBounds = computeAABB(positions, totalVerts);
  const shouldNormalize = options.normalize !== false;
  const targetHeight = options.targetHeight !== undefined ? options.targetHeight : 1.84;
  const rotY = options.rotY || 0;
  const cx = rawBounds.center[0];
  const cz = rawBounds.center[2];
  const minY = rawBounds.min[1];
  const scale = shouldNormalize && rawBounds.height > 1e-6 ? targetHeight / rawBounds.height : 1.0;
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);

  if (shouldNormalize || rotY !== 0) {
    for (let i = 0; i < totalVerts; i++) {
      const o = i * 3;
      const x = (positions[o] - cx) * scale;
      const y = (positions[o + 1] - minY) * scale;
      const z = (positions[o + 2] - cz) * scale;
      positions[o] = x * cosY + z * sinY;
      positions[o + 1] = y;
      positions[o + 2] = -x * sinY + z * cosY;
    }
    if (skin && skin.restBonePos) {
      for (let b = 0; b < skin.numBones; b++) {
        const bo = b * 3;
        const bx = (skin.restBonePos[bo] - cx) * scale;
        const by = (skin.restBonePos[bo + 1] - minY) * scale;
        const bz = (skin.restBonePos[bo + 2] - cz) * scale;
        skin.restBonePos[bo] = bx * cosY + bz * sinY;
        skin.restBonePos[bo + 1] = by;
        skin.restBonePos[bo + 2] = -bx * sinY + bz * cosY;
      }
      // Keep inverseBindMatrices consistent under M_norm similarity transform
      if (skin.inverseBindMatrices) {
        const normM = new Float32Array([
          scale * cosY, 0, -scale * sinY, 0,
          0, scale, 0, 0,
          scale * sinY, 0, scale * cosY, 0,
          (-cx * cosY - cz * sinY) * scale, -minY * scale, (cx * sinY - cz * cosY) * scale, 1,
        ]);
        const invNormM = mat4InvertAffine(normM);
        for (let b = 0; b < skin.numBones; b++) {
          const sub = skin.inverseBindMatrices.subarray(b * 16, b * 16 + 16);
          skin.inverseBindMatrices.set(mat4Mul(sub, invNormM), b * 16);
        }
      }
    }
  }

  // Smooth vertex normals (compute if missing, or rotate & sanitize if present)
  let finalNormals;
  if (normals) {
    if (rotY !== 0) {
      for (let i = 0; i < totalVerts; i++) {
        const o = i * 3;
        const nx = normals[o], ny = normals[o + 1], nz = normals[o + 2];
        normals[o] = nx * cosY + nz * sinY;
        normals[o + 1] = ny;
        normals[o + 2] = -nx * sinY + nz * cosY;
      }
    }
    finalNormals = sanitizeNormals(normals, positions, indices, totalVerts);
  } else {
    finalNormals = computeSmoothNormals(positions, indices, totalVerts);
  }

  // Normalize source weights if present
  if (weights && joints) {
    for (let i = 0; i < totalVerts; i++) {
      const o = i * 4;
      const w0 = Math.max(0, weights[o]);
      const w1 = Math.max(0, weights[o + 1]);
      const w2 = Math.max(0, weights[o + 2]);
      const w3 = Math.max(0, weights[o + 3]);
      const sum = w0 + w1 + w2 + w3;
      if (sum > 1e-6 && Number.isFinite(sum)) {
        const inv = 1 / sum;
        weights[o] = w0 * inv;
        weights[o + 1] = w1 * inv;
        weights[o + 2] = w2 * inv;
        weights[o + 3] = w3 * inv;
      } else {
        joints[o] = joints[o + 1] = joints[o + 2] = joints[o + 3] = 0;
        weights[o] = 1;
        weights[o + 1] = weights[o + 2] = weights[o + 3] = 0;
      }
    }
  }

  const bounds = computeAABB(positions, totalVerts);

  // Extract material properties
  const gMat =
    primaryMaterialIdx >= 0 && gltf.materials && gltf.materials[primaryMaterialIdx]
      ? gltf.materials[primaryMaterialIdx]
      : (gltf.materials && gltf.materials[0]) || null;
  const pbr = (gMat && gMat.pbrMetallicRoughness) || {};
  const material = {
    baseColorFactor: Array.isArray(pbr.baseColorFactor) ? pbr.baseColorFactor.slice(0, 4) : [1, 1, 1, 1],
    metallicFactor: pbr.metallicFactor !== undefined ? pbr.metallicFactor : 0.12,
    roughnessFactor: pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : 0.58,
    emissiveFactor: Array.isArray(gMat && gMat.emissiveFactor) ? gMat.emissiveFactor.slice(0, 3) : [0, 0, 0],
    doubleSided: !!(gMat && gMat.doubleSided),
  };

  // Extract embedded baseColorTexture image bytes + mimeType
  let imageIdx = -1;
  if (pbr.baseColorTexture && gltf.textures && gltf.textures[pbr.baseColorTexture.index]) {
    const tex = gltf.textures[pbr.baseColorTexture.index];
    if (tex.source !== undefined) imageIdx = tex.source;
  }
  if (imageIdx < 0 && Array.isArray(gltf.images) && gltf.images.length > 0) {
    imageIdx = 0;
  }

  let imageBytes = null;
  let imageMimeType = null;
  if (imageIdx >= 0 && gltf.images && gltf.images[imageIdx] && binBytes) {
    const img = gltf.images[imageIdx];
    if (img.bufferView !== undefined && gltf.bufferViews && gltf.bufferViews[img.bufferView]) {
      const bv = gltf.bufferViews[img.bufferView];
      const bOff = bv.byteOffset || 0;
      const bLen = bv.byteLength || 0;
      if (bLen > 0 && bOff + bLen <= binBytes.byteLength) {
        imageBytes = binBytes.slice(bOff, bOff + bLen);
        imageMimeType = img.mimeType || sniffImageMime(imageBytes);
      }
    }
  }

  return {
    positions,
    normals: finalNormals,
    uvs,
    indices,
    colors,
    joints,
    weights,
    skin,
    restBonePos: skin ? skin.restBonePos : null,
    vertCount: totalVerts,
    triCount: (indices.length / 3) | 0,
    bounds,
    rawBounds,
    normalization: { offset: [cx, minY, cz], scale, rotY },
    hasSourceNormals: hasCompleteNormals,
    hasSourceSkin: !!(skin && joints && weights),
    imageBytes,
    imageMimeType,
    material,
    gltfMeta: {
      generator: (gltf.asset && gltf.asset.generator) || '',
      meshCount: (gltf.meshes && gltf.meshes.length) || 0,
      nodeCount: nodes.length,
      imageCount: (gltf.images && gltf.images.length) || 0,
      skinCount: (gltf.skins && gltf.skins.length) || 0,
    },
  };
}

// -------------------------------------------------------------------------
// 2. Headless-Pure Auto-Skinning (a_pose 20-bone / battle_pose 7-bone)
// -------------------------------------------------------------------------
function detectArmRigMode(positions, vertCount, bounds) {
  const H = Math.max(1e-4, bounds.height || 1.84);
  const minY = bounds.min[1];
  let nL = 0, nR = 0;
  let maxAbsXL = 0, maxAbsXR = 0;
  let sumAbsXL = 0, sumAbsXR = 0;
  let sumZL = 0, sumZR = 0;

  for (let i = 0; i < vertCount; i++) {
    const o = i * 3;
    const x = positions[o];
    const yRel = (positions[o + 1] - minY) / H;
    const z = positions[o + 2];
    if (yRel < 0.55 || yRel > 0.80) continue;
    if (x < -0.04 * H) {
      nL++;
      const ax = -x;
      if (ax > maxAbsXL) maxAbsXL = ax;
      sumAbsXL += ax;
      sumZL += z;
    } else if (x > 0.04 * H) {
      nR++;
      const ax = x;
      if (ax > maxAbsXR) maxAbsXR = ax;
      sumAbsXR += ax;
      sumZR += z;
    }
  }

  const total = nL + nR;
  if (total < 16 || nL === 0 || nR === 0) return 'battle_pose';

  const avgAbsXL = sumAbsXL / nL;
  const avgAbsXR = sumAbsXR / nR;
  const avgZL = sumZL / nL;
  const avgZR = sumZR / nR;

  const countAsym = Math.abs(nL - nR) / total;
  const spreadAsym = Math.abs(maxAbsXL - maxAbsXR) / Math.max(0.05 * H, Math.max(maxAbsXL, maxAbsXR));
  const meanXAsym = Math.abs(avgAbsXL - avgAbsXR) / Math.max(0.03 * H, Math.max(avgAbsXL, avgAbsXR));
  const meanZAsym = Math.abs(avgZL - avgZR) / Math.max(0.05 * H, 0.25 * H);
  const hasArmSpread = Math.min(maxAbsXL, maxAbsXR) > 0.16 * H;

  if (!hasArmSpread || countAsym > 0.18 || spreadAsym > 0.16 || meanXAsym > 0.18 || meanZAsym > 0.22) {
    return 'battle_pose';
  }
  return 'a_pose';
}

function assignTop4Weights(candIdx, candW, outJoints, outWeights, vertIdx) {
  // Insertion pick top-4 sorted descending (dominant bone guaranteed at slot 0!)
  const bi = [0, 0, 0, 0];
  const bw = [0, 0, 0, 0];
  const n = candIdx.length;
  for (let i = 0; i < n; i++) {
    const w = candW[i];
    if (!(w > 1e-6) || !Number.isFinite(w)) continue;
    if (w > bw[0]) {
      bw[3] = bw[2]; bi[3] = bi[2];
      bw[2] = bw[1]; bi[2] = bi[1];
      bw[1] = bw[0]; bi[1] = bi[0];
      bw[0] = w;     bi[0] = candIdx[i];
    } else if (w > bw[1]) {
      bw[3] = bw[2]; bi[3] = bi[2];
      bw[2] = bw[1]; bi[2] = bi[1];
      bw[1] = w;     bi[1] = candIdx[i];
    } else if (w > bw[2]) {
      bw[3] = bw[2]; bi[3] = bi[2];
      bw[2] = w;     bi[2] = candIdx[i];
    } else if (w > bw[3]) {
      bw[3] = w;     bi[3] = candIdx[i];
    }
  }

  const sum = bw[0] + bw[1] + bw[2] + bw[3];
  const o = vertIdx * 4;
  if (sum > 1e-8 && Number.isFinite(sum)) {
    const inv = 1 / sum;
    outJoints[o] = bi[0];
    outJoints[o + 1] = bi[1];
    outJoints[o + 2] = bi[2];
    outJoints[o + 3] = bi[3];
    outWeights[o] = bw[0] * inv;
    outWeights[o + 1] = bw[1] * inv;
    outWeights[o + 2] = bw[2] * inv;
    outWeights[o + 3] = bw[3] * inv;
  } else {
    outJoints[o] = 0;
    outJoints[o + 1] = 0;
    outJoints[o + 2] = 0;
    outJoints[o + 3] = 0;
    outWeights[o] = 1;
    outWeights[o + 1] = 0;
    outWeights[o + 2] = 0;
    outWeights[o + 3] = 0;
  }
}

function pointToSegmentDistSq(px, py, pz, ax, ay, az, bx, by, bz) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const abLenSq = abx * abx + aby * aby + abz * abz;
  const t = abLenSq > 1e-10 ? clamp((apx * abx + apy * aby + apz * abz) / abLenSq, 0, 1) : 0;
  const dx = apx - abx * t;
  const dy = apy - aby * t;
  const dz = apz - abz * t;
  return dx * dx + dy * dy + dz * dz;
}

function buildBattlePoseSkin(positions, vertCount, bounds) {
  const H = Math.max(1e-4, bounds.height || 1.84);
  const minY = bounds.min[1];
  const numBones = 7;
  const restBonePos = new Float32Array([
    0, minY + 0.00 * H, 0,         // 0: root/pelvis
    0, minY + 0.28 * H, 0,         // 1: lowerTorso
    0, minY + 0.50 * H, 0,         // 2: upperTorso
    0, minY + 0.68 * H, 0,         // 3: chest
    0, minY + 0.86 * H, 0,         // 4: head
    0, minY + 0.44 * H, -0.22 * H, // 5: backTailOrCape
    0, minY + 0.58 * H, 0,         // 6: auraSway
  ]);
  const parentIndices = new Int32Array([-1, 0, 1, 2, 3, 1, 2]);
  const joints = new Uint16Array(vertCount * 4);
  const weights = new Float32Array(vertCount * 4);

  // Smooth vertical Gaussian blending along spine -> ZERO mesh tearing
  const centers = [0.06, 0.30, 0.52, 0.70, 0.89];
  const inv2Sig2 = [
    1 / (2 * 0.20 * 0.20),
    1 / (2 * 0.18 * 0.18),
    1 / (2 * 0.17 * 0.17),
    1 / (2 * 0.17 * 0.17),
    1 / (2 * 0.16 * 0.16),
  ];
  const candIdx = [0, 1, 2, 3, 4, 5, 6];
  const candW = new Float64Array(7);

  for (let i = 0; i < vertCount; i++) {
    const o = i * 3;
    const x = positions[o];
    const yRel = (positions[o + 1] - minY) / H;
    const z = positions[o + 2];

    for (let b = 0; b < 5; b++) {
      const dy = yRel - centers[b];
      candW[b] = Math.exp(-dy * dy * inv2Sig2[b]);
    }
    // Extra foot grounding anchor near floor so soles stay locked
    if (yRel < 0.14) {
      const footLock = 1.0 - yRel / 0.14;
      candW[0] += footLock * footLock * 2.5;
    }

    // Gentle tail/back offset bias for z < -0.18 * H
    let tailW = 0;
    if (z < -0.18 * H && yRel > 0.12 && yRel < 0.72) {
      const zDepth = clamp((-z - 0.18 * H) / (0.22 * H), 0, 1);
      const yEnv = Math.sin(clamp((yRel - 0.12) / 0.60, 0, 1) * Math.PI);
      tailW = zDepth * zDepth * yEnv * 1.65;
    }
    candW[5] = tailW;

    // Subtle aura-sway bone for upper silhouette/extremities
    let swayW = 0;
    if (yRel > 0.35) {
      const radial = Math.hypot(x, z) / H;
      const rFactor = clamp((radial - 0.10) / 0.25, 0, 1);
      const hFactor = clamp((yRel - 0.35) / 0.45, 0, 1);
      swayW = rFactor * hFactor * 0.22;
    }
    candW[6] = swayW;

    assignTop4Weights(candIdx, candW, joints, weights, i);
  }

  return {
    joints,
    weights,
    skin: {
      numBones,
      boneNames: BATTLE_BONE_NAMES.slice(),
      parentIndices,
      inverseBindMatrices: null,
      restBonePos,
      rigMode: 'battle_pose',
    },
  };
}

function buildAPoseSkin(positions, vertCount, bounds) {
  const H = Math.max(1e-4, bounds.height || 1.84);
  const minY = bounds.min[1];
  const numBones = 20;

  // 20-bone humanoid template (pelvis, spine, chest, neck, head,
  // L/R shoulder/upperArm/forearm/hand, L/R thigh/shin/foot, tail)
  const restNorm = [
    [ 0.00, 0.48,  0.00], // 0: pelvis
    [ 0.00, 0.57,  0.00], // 1: spine
    [ 0.00, 0.68,  0.00], // 2: chest
    [ 0.00, 0.79,  0.00], // 3: neck
    [ 0.00, 0.89,  0.00], // 4: head
    [ 0.09, 0.73,  0.00], // 5: lShoulder
    [ 0.17, 0.68,  0.00], // 6: lUpperArm
    [ 0.26, 0.57,  0.00], // 7: lForearm
    [ 0.34, 0.46,  0.00], // 8: lHand
    [-0.09, 0.73,  0.00], // 9: rShoulder
    [-0.17, 0.68,  0.00], // 10: rUpperArm
    [-0.26, 0.57,  0.00], // 11: rForearm
    [-0.34, 0.46,  0.00], // 12: rHand
    [ 0.08, 0.42,  0.00], // 13: lThigh
    [ 0.10, 0.24,  0.00], // 14: lShin
    [ 0.11, 0.05,  0.04], // 15: lFoot
    [-0.08, 0.42,  0.00], // 16: rThigh
    [-0.10, 0.24,  0.00], // 17: rShin
    [-0.11, 0.05,  0.04], // 18: rFoot
    [ 0.00, 0.44, -0.20], // 19: tail
  ];

  const parentIndices = new Int32Array([
    -1, 0, 1, 2, 3,
     2, 5, 6, 7,
     2, 9, 10, 11,
     0, 13, 14,
     0, 16, 17,
     0,
  ]);

  const restBonePos = new Float32Array(numBones * 3);
  for (let b = 0; b < numBones; b++) {
    restBonePos[b * 3] = restNorm[b][0] * H;
    restBonePos[b * 3 + 1] = minY + restNorm[b][1] * H;
    restBonePos[b * 3 + 2] = restNorm[b][2] * H;
  }

  // Bone segment tips for capsule-like smooth Gaussian skinning
  const segEnd = [
    [ 0.00, 0.55,  0.00], // pelvis
    [ 0.00, 0.66,  0.00], // spine
    [ 0.00, 0.78,  0.00], // chest
    [ 0.00, 0.85,  0.00], // neck
    [ 0.00, 0.99,  0.00], // head
    [ 0.16, 0.70,  0.00], // lShoulder
    [ 0.25, 0.58,  0.00], // lUpperArm
    [ 0.33, 0.47,  0.00], // lForearm
    [ 0.40, 0.39,  0.00], // lHand
    [-0.16, 0.70,  0.00], // rShoulder
    [-0.25, 0.58,  0.00], // rUpperArm
    [-0.33, 0.47,  0.00], // rForearm
    [-0.40, 0.39,  0.00], // rHand
    [ 0.10, 0.25,  0.00], // lThigh
    [ 0.11, 0.07,  0.02], // lShin
    [ 0.11, 0.02,  0.11], // lFoot
    [-0.10, 0.25,  0.00], // rThigh
    [-0.11, 0.07,  0.02], // rShin
    [-0.11, 0.02,  0.11], // rFoot
    [ 0.00, 0.36, -0.34], // tail
  ];

  const sigmas = [
    0.11, 0.11, 0.12, 0.08, 0.12,
    0.08, 0.08, 0.075, 0.07,
    0.08, 0.08, 0.075, 0.07,
    0.10, 0.09, 0.08,
    0.10, 0.09, 0.08,
    0.11,
  ];

  const joints = new Uint16Array(vertCount * 4);
  const weights = new Float32Array(vertCount * 4);
  const candIdx = new Array(numBones);
  for (let b = 0; b < numBones; b++) candIdx[b] = b;
  const candW = new Float64Array(numBones);

  for (let i = 0; i < vertCount; i++) {
    const o = i * 3;
    const x = positions[o];
    const y = positions[o + 1];
    const z = positions[o + 2];
    const yRel = (y - minY) / H;

    for (let b = 0; b < numBones; b++) {
      const ax = restBonePos[b * 3];
      const ay = restBonePos[b * 3 + 1];
      const az = restBonePos[b * 3 + 2];
      const bx = segEnd[b][0] * H;
      const by = minY + segEnd[b][1] * H;
      const bz = segEnd[b][2] * H;
      const d2 = pointToSegmentDistSq(x, y, z, ax, ay, az, bx, by, bz) / (H * H);
      const s = sigmas[b];
      let w = Math.exp(-d2 / (2 * s * s));

      // Side isolation prevents cross-limb bleed between arms/legs
      if (b >= 5 && b <= 8 && x < -0.02 * H) w *= 0.02;
      if (b >= 9 && b <= 12 && x > 0.02 * H) w *= 0.02;
      if (b >= 13 && b <= 15 && (x < -0.015 * H || yRel > 0.50)) w *= 0.01;
      if (b >= 16 && b <= 18 && (x > 0.015 * H || yRel > 0.50)) w *= 0.01;
      if (b === 19) {
        if (z > -0.14 * H || yRel < 0.14 || yRel > 0.70) w *= 0.01;
        else w *= 1.8;
      }
      candW[b] = w;
    }

    assignTop4Weights(candIdx, candW, joints, weights, i);
  }

  return {
    joints,
    weights,
    skin: {
      numBones,
      boneNames: APOSE_BONE_NAMES.slice(),
      parentIndices,
      inverseBindMatrices: null,
      restBonePos,
      rigMode: 'a_pose',
    },
  };
}

function hasValidSourceSkin(meshData) {
  if (!meshData || !meshData.joints || !meshData.weights || !meshData.skin) return false;
  const vc = meshData.vertCount || ((meshData.positions.length / 3) | 0);
  if (meshData.joints.length !== vc * 4 || meshData.weights.length !== vc * 4) return false;
  if (!(meshData.skin.numBones > 0)) return false;
  let positiveCount = 0;
  const step = Math.max(1, (vc / 64) | 0);
  for (let i = 0; i < vc; i += step) {
    const o = i * 4;
    const sum = meshData.weights[o] + meshData.weights[o + 1] + meshData.weights[o + 2] + meshData.weights[o + 3];
    if (sum > 1e-4) positiveCount++;
  }
  return positiveCount > 0;
}

function computeAutoSkin(meshData, opts) {
  if (!meshData || !meshData.positions) {
    throw new TypeError('computeAutoSkin expects parsed meshData with positions');
  }
  const options = opts || {};
  const vertCount = meshData.vertCount || ((meshData.positions.length / 3) | 0);
  const bounds = meshData.bounds || computeAABB(meshData.positions, vertCount);

  // Preserve valid authored glTF skins
  if (hasValidSourceSkin(meshData) && !options.forceAutoSkin) {
    const w = meshData.weights;
    const j = meshData.joints;
    for (let i = 0; i < vertCount; i++) {
      const o = i * 4;
      const w0 = Math.max(0, w[o]);
      const w1 = Math.max(0, w[o + 1]);
      const w2 = Math.max(0, w[o + 2]);
      const w3 = Math.max(0, w[o + 3]);
      const sum = w0 + w1 + w2 + w3;
      if (sum > 1e-8 && Number.isFinite(sum)) {
        const inv = 1 / sum;
        w[o] = w0 * inv; w[o + 1] = w1 * inv; w[o + 2] = w2 * inv; w[o + 3] = w3 * inv;
      } else {
        j[o] = j[o + 1] = j[o + 2] = j[o + 3] = 0;
        w[o] = 1; w[o + 1] = w[o + 2] = w[o + 3] = 0;
      }
    }
    meshData.restBonePos = meshData.skin.restBonePos;
    meshData.rigMode = meshData.skin.rigMode || 'source_gltf';
    meshData.boneCount = meshData.skin.numBones;
    return meshData;
  }

  const reqMode = options.rigMode || 'auto';
  let rigMode = reqMode;
  if (rigMode === 'auto') {
    rigMode = detectArmRigMode(meshData.positions, vertCount, bounds);
  }

  const result =
    rigMode === 'a_pose'
      ? buildAPoseSkin(meshData.positions, vertCount, bounds)
      : buildBattlePoseSkin(meshData.positions, vertCount, bounds);

  meshData.joints = result.joints;
  meshData.weights = result.weights;
  meshData.skin = result.skin;
  meshData.restBonePos = result.skin.restBonePos;
  meshData.rigMode = result.skin.rigMode;
  meshData.boneCount = result.skin.numBones;
  return meshData;
}

// -------------------------------------------------------------------------
// 3. Browser Asset Loader (inline bundle data URI first, then fetch)
// -------------------------------------------------------------------------
function findInlineAsset(url, opts) {
  const assets = opts && opts.inlineAssets ? opts.inlineAssets : null;
  if (!assets || !url) return null;
  if (typeof assets[url] === 'string') return assets[url];
  const noDot = url.replace(/^\.\//, '');
  if (typeof assets[noDot] === 'string') return assets[noDot];
  return null;
}

function decodeImageBytes(bytes, mimeType) {
  if (!bytes || !bytes.length) return Promise.resolve(null);
  if (typeof Blob === 'undefined') return Promise.resolve(null);
  const blob = new Blob([bytes], { type: mimeType || 'image/jpeg' });

  const fallbackHTMLImage = () => {
    if (typeof Image === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      const objUrl = URL.createObjectURL(blob);
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        resolve(null);
      };
      img.src = objUrl;
    });
  };

  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(blob).catch(fallbackHTMLImage);
  }
  return fallbackHTMLImage();
}

async function loadGLB(url, opts) {
  const options = opts || {};
  let arrayBuffer = null;

  const inlineUri = findInlineAsset(url, options);
  if (inlineUri) {
    const comma = inlineUri.indexOf(',');
    const b64 = comma >= 0 ? inlineUri.slice(comma + 1) : inlineUri;
    arrayBuffer = decodeBase64ToArrayBuffer(b64);
  } else if (typeof fetch === 'function') {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error('Failed to fetch GLB ' + url + ': HTTP ' + res.status);
    }
    arrayBuffer = await res.arrayBuffer();
  } else {
    throw new Error('No inline asset or fetch available to load GLB: ' + url);
  }

  const parsed = parseGLB(arrayBuffer, options);
  computeAutoSkin(parsed, options);

  let image = null;
  if (options.decodeImage !== false && parsed.imageBytes) {
    image = await decodeImageBytes(parsed.imageBytes, parsed.imageMimeType);
  }

  return {
    parsed,
    image,
    imageObj: image,
    url,
  };
}

// -------------------------------------------------------------------------
// 4. WebGL2 #version 300 es DQS Shaders (Inverted-Hull Ink + Cel / PBR)
// -------------------------------------------------------------------------
const DQS_GLSL_HELPERS = /* glsl */ `
uniform vec4 uBoneReal[32];
uniform vec4 uBoneDual[32];

vec3 qRotate(vec4 q, vec3 v) {
return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

void skinDQS(vec3 pos, vec3 nrm, vec4 jFloat, vec4 w, out vec3 outPos, out vec3 outNrm) {
int j0 = clamp(int(jFloat.x + 0.5), 0, 31);
int j1 = clamp(int(jFloat.y + 0.5), 0, 31);
int j2 = clamp(int(jFloat.z + 0.5), 0, 31);
int j3 = clamp(int(jFloat.w + 0.5), 0, 31);

vec4 r0 = uBoneReal[j0]; vec4 d0 = uBoneDual[j0];
vec4 r1 = uBoneReal[j1]; vec4 d1 = uBoneDual[j1];
vec4 r2 = uBoneReal[j2]; vec4 d2 = uBoneDual[j2];
vec4 r3 = uBoneReal[j3]; vec4 d3 = uBoneDual[j3];

// Antipodal sign alignment against dominant bone r0 (zero candy-wrapper collapse)
if (dot(r0, r1) < 0.0) { r1 = -r1; d1 = -d1; }
if (dot(r0, r2) < 0.0) { r2 = -r2; d2 = -d2; }
if (dot(r0, r3) < 0.0) { r3 = -r3; d3 = -d3; }

float wSum = w.x + w.y + w.z + w.w;
vec4 nw = wSum > 1e-5 ? (w / wSum) : vec4(1.0, 0.0, 0.0, 0.0);

vec4 br = r0 * nw.x + r1 * nw.y + r2 * nw.z + r3 * nw.w;
vec4 bd = d0 * nw.x + d1 * nw.y + d2 * nw.z + d3 * nw.w;

float rLen = max(length(br), 1e-6);
br /= rLen;
bd /= rLen;
// Re-orthogonalize dual part: dot(br, bd) == 0
bd -= br * dot(br, bd);

vec3 trans = 2.0 * (br.w * bd.xyz - bd.w * br.xyz + cross(br.xyz, bd.xyz));
outPos = qRotate(br, pos) + trans;
vec3 rn = qRotate(br, nrm);
float nl = length(rn);
outNrm = nl > 1e-6 ? (rn / nl) : vec3(0.0, 1.0, 0.0);
}
`;

const OUTLINE_VS = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec4 aJoints;
layout(location = 4) in vec4 aWeights;

uniform mat4 uViewProj;
uniform mat4 uModel;
uniform float uOutlineWidth;
${DQS_GLSL_HELPERS}
out vec3 vWorldPos;

void main() {
vec3 sPos;
vec3 sNrm;
skinDQS(aPos, aNormal, aJoints, aWeights, sPos, sNrm);
vec3 extruded = sPos + sNrm * uOutlineWidth;
vec4 wp = uModel * vec4(extruded, 1.0);
vWorldPos = wp.xyz;
gl_Position = uViewProj * wp;
}
`;

const OUTLINE_FS = /* glsl */ `#version 300 es
precision highp float;

in vec3 vWorldPos;
uniform vec3 uCamPos;
uniform vec3 uFogCol;
uniform float uFogDensity;
uniform vec3 uInkCol;

out vec4 fragColor;

void main() {
float dist = length(vWorldPos - uCamPos);
float fog = clamp(1.0 - exp(-dist * uFogDensity), 0.0, 1.0);
vec3 col = mix(uInkCol, uFogCol, fog * 0.85);
fragColor = vec4(col, 1.0);
}
`;

const MAIN_VS = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec4 aJoints;
layout(location = 4) in vec4 aWeights;

uniform mat4 uViewProj;
uniform mat4 uModel;
${DQS_GLSL_HELPERS}
out vec3 vWorldPos;
out vec3 vWorldNrm;
out vec2 vUv;

void main() {
vec3 sPos;
vec3 sNrm;
skinDQS(aPos, aNormal, aJoints, aWeights, sPos, sNrm);
vec4 wp = uModel * vec4(sPos, 1.0);
vec3 wn = mat3(uModel) * sNrm;
float nl = length(wn);
vWorldPos = wp.xyz;
vWorldNrm = nl > 1e-6 ? (wn / nl) : vec3(0.0, 1.0, 0.0);
vUv = aUv;
gl_Position = uViewProj * wp;
}
`;

const MAIN_FS = /* glsl */ `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vWorldNrm;
in vec2 vUv;

uniform sampler2D uBaseTex;
uniform vec3 uBaseColorFactor;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uAuraCol;
uniform vec3 uFogCol;
uniform float uFogDensity;
uniform int uStyle; // 0 = anime_cel, 1 = pbr
uniform float uEmissiveBoost;
uniform float uCleanCyanBleed;
uniform float uMetallic;
uniform float uRoughness;

out vec4 fragColor;

const float PI = 3.14159265359;

vec3 cleanBakedCyanBleed(vec3 albedo, float strength) {
if (strength <= 0.001) return albedo;
// Gently damp unnatural baked cyan/blue shadow bleed on AI textures while
// keeping crimson fur (high R), yellow pants (high R & G, low B), and warm skin vibrant.
float minGB = min(albedo.g, albedo.b);
float cyanExcess = max(0.0, minGB - albedo.r);
float lowRedMask = 1.0 - smoothstep(0.24, 0.62, albedo.r);
float cyanMask = smoothstep(0.03, 0.30, cyanExcess) * lowRedMask;
float luma = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
vec3 warmed = vec3(max(albedo.r, luma * 0.88), albedo.g * 0.84, albedo.b * 0.72);
return mix(albedo, warmed, cyanMask * clamp(strength, 0.0, 1.0) * 0.78);
}

float distributionGGX(vec3 N, vec3 H, float roughness) {
float a = roughness * roughness;
float a2 = a * a;
float ndh = max(dot(N, H), 0.0);
float denom = (ndh * ndh) * (a2 - 1.0) + 1.0;
return a2 / max(PI * denom * denom, 1e-5);
}

float geometrySchlickGGX(float ndv, float roughness) {
float r = roughness + 1.0;
float k = (r * r) / 8.0;
return ndv / max(ndv * (1.0 - k) + k, 1e-5);
}

void main() {
vec3 N = normalize(gl_FrontFacing ? vWorldNrm : -vWorldNrm);
vec3 V = normalize(uCamPos - vWorldPos);
vec3 L = normalize(uSunDir);
vec3 H = normalize(L + V);

// sRGB -> Linear decode
vec4 texSample = texture(uBaseTex, vUv);
vec3 albedo = pow(max(texSample.rgb, vec3(0.0)), vec3(2.2)) * uBaseColorFactor;
albedo = cleanBakedCyanBleed(albedo, uCleanCyanBleed);

float ndl = max(dot(N, L), 0.0);
float ndv = max(dot(N, V), 0.0);
float fres = pow(1.0 - ndv, 2.8);
vec3 col;

if (uStyle == 0) {
  // Crisp 3-band Anime Cel shading
  float bHi = smoothstep(0.59, 0.61, ndl);
  float bMid = smoothstep(0.27, 0.29, ndl);
  float band = mix(0.50, mix(0.80, 1.18, bHi), bMid);

  // Subtle cool-indigo shadow tint in deepest band + warm bounce floor
  vec3 shadowTint = mix(vec3(0.86, 0.80, 0.96), vec3(1.0), bMid);
  vec3 keyLit = albedo * band * shadowTint;
  vec3 warmBounce = albedo * vec3(0.22, 0.14, 0.11) * (0.5 - 0.5 * N.y);

  // Crisp anime specular glint
  float specRaw = pow(max(dot(N, H), 0.0), 48.0);
  float specGlint = smoothstep(0.86, 0.94, specRaw) * (0.28 + 0.12 * bHi);

  // Stepped Fresnel aura rim
  float rimStep = smoothstep(0.32, 0.44, fres);
  vec3 auraRim = uAuraCol * rimStep * (0.55 + uEmissiveBoost * 0.90);

  // Subtle inner charge lift
  vec3 emissive = albedo * uAuraCol * uEmissiveBoost * 0.22;

  col = keyLit + warmBounce + vec3(1.0, 0.95, 0.88) * specGlint + auraRim + emissive;
} else {
  // Clean Cook-Torrance metallic-roughness PBR (never black without envMap)
  float rough = clamp(uRoughness, 0.08, 0.98);
  float metal = clamp(uMetallic, 0.0, 1.0);
  vec3 F0 = mix(vec3(0.04), albedo, metal);
  float NDF = distributionGGX(N, H, rough);
  float G = geometrySchlickGGX(ndv, rough) * geometrySchlickGGX(max(ndl, 0.001), rough);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - max(dot(H, V), 0.0), 5.0);
  vec3 spec = (NDF * G * F) / max(4.0 * ndv * ndl + 0.001, 0.001);
  vec3 kD = (vec3(1.0) - F) * (1.0 - metal);
  vec3 sunCol = vec3(1.45, 1.38, 1.28);
  vec3 direct = (kD * albedo / PI + spec) * sunCol * ndl;

  // Soft opposite rim fill + hemisphere ambient
  vec3 Lfill = normalize(vec3(-L.x, 0.35, -L.z));
  float ndlFill = max(dot(N, Lfill), 0.0);
  vec3 fill = albedo * vec3(0.24, 0.28, 0.38) * ndlFill;
  float hemiT = 0.5 + 0.5 * N.y;
  vec3 ambient = albedo * mix(vec3(0.22, 0.16, 0.14), vec3(0.46, 0.50, 0.62), hemiT) * (1.0 - metal * 0.45);
  vec3 auraRim = uAuraCol * smoothstep(0.25, 0.85, fres) * (0.35 + uEmissiveBoost * 0.75);

  col = ambient + direct + fill + auraRim;
}

float dist = length(vWorldPos - uCamPos);
float fog = clamp(1.0 - exp(-dist * uFogDensity), 0.0, 1.0);
col = mix(col, uFogCol, fog);

fragColor = vec4(col, 1.0);
}
`;

function compileShader(gl, type, src, label) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || 'unknown shader error';
    gl.deleteShader(sh);
    throw new Error('v4_glb shader compile failed (' + label + '): ' + log);
  }
  return sh;
}

function linkProgram(gl, vsSrc, fsSrc, label) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc, label + '_VS');
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc, label + '_FS');
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) || 'unknown link error';
    gl.deleteProgram(prog);
    throw new Error('v4_glb program link failed (' + label + '): ' + log);
  }
  return prog;
}

function createFallbackWhiteTexture(gl) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  const white = new Uint8Array([255, 255, 255, 255]);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, white);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return tex;
}

function uploadBaseTexture(gl, imageObj) {
  if (!imageObj) return { tex: createFallbackWhiteTexture(gl), hasTexture: false };
  try {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); // glTF UV convention
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, imageObj);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return { tex, hasTexture: true };
  } catch (_err) {
    return { tex: createFallbackWhiteTexture(gl), hasTexture: false };
  }
}

// -------------------------------------------------------------------------
// 5. GPU Dual-Quaternion Character Instance
// -------------------------------------------------------------------------
function createGLBCharacter(gl, parsed, imageObj, opts) {
  if (!gl) throw new TypeError('createGLBCharacter requires a WebGL2RenderingContext');
  if (!parsed || !parsed.positions || !parsed.indices) {
    throw new TypeError('createGLBCharacter requires parsed GLB meshData');
  }
  const options = opts || {};
  const vertCount = parsed.vertCount || ((parsed.positions.length / 3) | 0);
  const indexCount = parsed.indices.length;
  if (
    vertCount <= 0 ||
    parsed.positions.length < vertCount * 3 ||
    parsed.positions.length % 3 !== 0 ||
    indexCount <= 0
  ) {
    throw new RangeError('createGLBCharacter received empty or malformed geometry buffers');
  }
  const safeNormals =
    parsed.normals && parsed.normals.length >= vertCount * 3
      ? parsed.normals
      : computeSmoothNormals(parsed.positions, parsed.indices, vertCount);
  const safeUvs =
    parsed.uvs && parsed.uvs.length >= vertCount * 2
      ? parsed.uvs
      : new Float32Array(vertCount * 2);

  // Ensure mesh has valid skin data
  if (!hasValidSourceSkin(parsed)) {
    computeAutoSkin(parsed, options);
  }
  if (
    !parsed.skin ||
    !parsed.joints ||
    !parsed.weights ||
    parsed.joints.length < vertCount * 4 ||
    parsed.weights.length < vertCount * 4
  ) {
    throw new RangeError('createGLBCharacter received invalid skinning buffers');
  }

  const skin = parsed.skin;
  const boneCount = Math.min(skin.numBones, MAX_BONES);
  const parentIndices = skin.parentIndices;
  const restBonePos = skin.restBonePos;
  const rigMode = skin.rigMode || 'battle_pose';
  const triCount = (indexCount / 3) | 0;

  // Upload VAO & buffers (joints passed as vec4 float for cross-driver WebGL2/SwiftShader safety)
  const jointsFloat = new Float32Array(vertCount * 4);
  for (let i = 0; i < jointsFloat.length; i++) jointsFloat[i] = parsed.joints[i];
  const posUpload = parsed.positions.length === vertCount * 3 ? parsed.positions : parsed.positions.subarray(0, vertCount * 3);
  const nrmUpload = safeNormals.length === vertCount * 3 ? safeNormals : safeNormals.subarray(0, vertCount * 3);
  const uvUpload = safeUvs.length === vertCount * 2 ? safeUvs : safeUvs.subarray(0, vertCount * 2);
  const wgtUpload = parsed.weights.length === vertCount * 4 ? parsed.weights : parsed.weights.subarray(0, vertCount * 4);

  let vao = null;
  let vboPos = null;
  let vboNrm = null;
  let vboUv = null;
  let vboJnt = null;
  let vboWgt = null;
  let ibo = null;
  let baseTex = null;
  let hasTexture = false;
  let outlineProg = null;
  let mainProg = null;

  const delIf = (fn, h) => {
    if (h && typeof gl[fn] === 'function') gl[fn](h);
  };
  const cleanupHandles = () => {
    delIf('deleteVertexArray', vao); vao = null;
    delIf('deleteBuffer', vboPos); vboPos = null;
    delIf('deleteBuffer', vboNrm); vboNrm = null;
    delIf('deleteBuffer', vboUv); vboUv = null;
    delIf('deleteBuffer', vboJnt); vboJnt = null;
    delIf('deleteBuffer', vboWgt); vboWgt = null;
    delIf('deleteBuffer', ibo); ibo = null;
    delIf('deleteTexture', baseTex); baseTex = null;
    delIf('deleteProgram', outlineProg); outlineProg = null;
    delIf('deleteProgram', mainProg); mainProg = null;
  };

  try {
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    function createAttribVBO(loc, data, size) {
      if (!data || data.byteLength === 0) {
        throw new RangeError('GLB vertex buffer is empty for attribute location ' + loc);
      }
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      return buf;
    }

    vboPos = createAttribVBO(0, posUpload, 3);
    vboNrm = createAttribVBO(1, nrmUpload, 3);
    vboUv = createAttribVBO(2, uvUpload, 2);
    vboJnt = createAttribVBO(3, jointsFloat, 4);
    vboWgt = createAttribVBO(4, wgtUpload, 4);

    ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    const indicesU32 =
      parsed.indices instanceof Uint32Array ? parsed.indices : new Uint32Array(parsed.indices);
    if (indicesU32.byteLength === 0) {
      throw new RangeError('GLB index buffer is empty');
    }
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indicesU32, gl.STATIC_DRAW);

    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);

    // Upload baseColorTexture (or 1x1 white fallback)
    const texInfo = uploadBaseTexture(gl, imageObj);
    baseTex = texInfo.tex;
    hasTexture = texInfo.hasTexture;

    // Compile shader programs
    outlineProg = linkProgram(gl, OUTLINE_VS, OUTLINE_FS, 'glb_outline');
    mainProg = linkProgram(gl, MAIN_VS, MAIN_FS, 'glb_main');
  } catch (err) {
    cleanupHandles();
    throw err;
  }

  const outlineLocs = {
    uViewProj: gl.getUniformLocation(outlineProg, 'uViewProj'),
    uModel: gl.getUniformLocation(outlineProg, 'uModel'),
    uOutlineWidth: gl.getUniformLocation(outlineProg, 'uOutlineWidth'),
    uBoneReal: gl.getUniformLocation(outlineProg, 'uBoneReal[0]'),
    uBoneDual: gl.getUniformLocation(outlineProg, 'uBoneDual[0]'),
    uCamPos: gl.getUniformLocation(outlineProg, 'uCamPos'),
    uFogCol: gl.getUniformLocation(outlineProg, 'uFogCol'),
    uFogDensity: gl.getUniformLocation(outlineProg, 'uFogDensity'),
    uInkCol: gl.getUniformLocation(outlineProg, 'uInkCol'),
  };

  const mainLocs = {
    uViewProj: gl.getUniformLocation(mainProg, 'uViewProj'),
    uModel: gl.getUniformLocation(mainProg, 'uModel'),
    uBoneReal: gl.getUniformLocation(mainProg, 'uBoneReal[0]'),
    uBoneDual: gl.getUniformLocation(mainProg, 'uBoneDual[0]'),
    uBaseTex: gl.getUniformLocation(mainProg, 'uBaseTex'),
    uBaseColorFactor: gl.getUniformLocation(mainProg, 'uBaseColorFactor'),
    uCamPos: gl.getUniformLocation(mainProg, 'uCamPos'),
    uSunDir: gl.getUniformLocation(mainProg, 'uSunDir'),
    uAuraCol: gl.getUniformLocation(mainProg, 'uAuraCol'),
    uFogCol: gl.getUniformLocation(mainProg, 'uFogCol'),
    uFogDensity: gl.getUniformLocation(mainProg, 'uFogDensity'),
    uStyle: gl.getUniformLocation(mainProg, 'uStyle'),
    uEmissiveBoost: gl.getUniformLocation(mainProg, 'uEmissiveBoost'),
    uCleanCyanBleed: gl.getUniformLocation(mainProg, 'uCleanCyanBleed'),
    uMetallic: gl.getUniformLocation(mainProg, 'uMetallic'),
    uRoughness: gl.getUniformLocation(mainProg, 'uRoughness'),
  };

  // Dual-quaternion uniform buffers: packed [qx, qy, qz, qw] and [dx, dy, dz, dw]
  const boneReal = new Float32Array(MAX_BONES * 4);
  const boneDual = new Float32Array(MAX_BONES * 4);
  const localRot = new Array(boneCount);
  const localShift = new Array(boneCount);
  const worldRot = new Array(boneCount);
  const worldPos = new Array(boneCount);

  for (let i = 0; i < MAX_BONES; i++) {
    boneReal[i * 4 + 3] = 1.0; // identity [0, 0, 0, 1]
  }
  for (let i = 0; i < boneCount; i++) {
    localRot[i] = [1, 0, 0, 0];
    localShift[i] = [0, 0, 0];
    worldRot[i] = [1, 0, 0, 0];
    worldPos[i] = [restBonePos[i * 3], restBonePos[i * 3 + 1], restBonePos[i * 3 + 2]];
  }

  const matInfo = parsed.material || {};
  const defaultFactor = matInfo.baseColorFactor || [1, 1, 1, 1];
  const defaultMetal = options.metallic !== undefined ? options.metallic : (matInfo.metallicFactor ?? 0.12);
  const defaultRough = options.roughness !== undefined ? options.roughness : (matInfo.roughnessFactor ?? 0.58);
  const identityMat = mat4Identity();

  let animTime = 0;
  let disposed = false;

  function packBonePose(boneIdx, poseFn) {
    // Skinning transform takes rest-space vertex v_rest to posed vertex:
    // v_posed = worldPos + qRotate(worldRot, v_rest - restPos)
    //         = qRotate(worldRot, v_rest) + (worldPos - qRotate(worldRot, restPos))
    const qr = worldRot[boneIdx];
    const rx = restBonePos[boneIdx * 3];
    const ry = restBonePos[boneIdx * 3 + 1];
    const rz = restBonePos[boneIdx * 3 + 2];
    const rotRest = qRotateVecWXYZ(qr, [rx, ry, rz]);
    const tx = worldPos[boneIdx][0] - rotRest[0];
    const ty = worldPos[boneIdx][1] - rotRest[1];
    const tz = worldPos[boneIdx][2] - rotRest[2];

    const dq = poseFn([qr[0], qr[1], qr[2], qr[3], tx, ty, tz]);
    // dq = [rw, rx, ry, rz, dw, dx, dy, dz] -> GLSL vec4 [x, y, z, w]
    const o = boneIdx * 4;
    boneReal[o] = dq[1];
    boneReal[o + 1] = dq[2];
    boneReal[o + 2] = dq[3];
    boneReal[o + 3] = dq[0];
    boneDual[o] = dq[5];
    boneDual[o + 1] = dq[6];
    boneDual[o + 2] = dq[7];
    boneDual[o + 3] = dq[4];
  }

  function updatePose(dt, poseInfo) {
    if (disposed) return;
    const p = poseInfo || {};
    const stepDt = Number.isFinite(dt) ? clamp(dt, 0, 0.25) : 0;
    animTime = p.time !== undefined ? p.time : animTime + stepDt;
    const t = animTime;

    const phase = String(p.phase || p.state || 'idle').toLowerCase();
    const speed = clamp(p.speed !== undefined ? p.speed : (phase === 'move' ? 0.7 : 0), 0, 1.5);
    const strafe = clamp(p.strafe || 0, -1, 1);
    const charge = clamp(
      p.charge !== undefined ? p.charge : (phase === 'charge' ? 0.85 : 0),
      0,
      1
    );
    const beam =
      typeof p.beamThrust === 'number'
        ? clamp(p.beamThrust, 0, 1)
        : (p.beamThrust || p.beamActive || phase === 'beam') ? 1 : 0;
    const attack = clamp(
      p.attack !== undefined ? p.attack : (phase === 'attack' ? 0.8 : 0),
      0,
      1
    );
    const hit = clamp(
      p.hit !== undefined ? p.hit : (p.recoil !== undefined ? p.recoil : (phase === 'hit' ? 0.9 : 0)),
      0,
      1
    );
    const extraLean = p.lean !== undefined ? p.lean : (p.pitch || 0);
    const tailGain = p.tailSway !== undefined ? p.tailSway : 1.0;

    // Reset locals
    for (let i = 0; i < boneCount; i++) {
      localRot[i] = [1, 0, 0, 0];
      localShift[i] = [0, 0, 0];
    }

    const breathRate = 2.4 + charge * 2.5 + beam * 2.0;
    const breath = Math.sin(t * breathRate);
    const chargeVib = charge * 0.014 + beam * 0.022;
    const vibX = chargeVib * Math.sin(t * 53.0);
    const vibY = chargeVib * 0.65 * Math.cos(t * 61.0);
    const vibZ = chargeVib * Math.sin(t * 47.0);
    const hitShakeX = hit * 0.055 * Math.sin(t * 72.0);
    const hitBackPitch = -hit * 0.24;

    if (rigMode === 'battle_pose' && boneCount >= 7) {
      const leanFwd = extraLean + speed * 0.14 + attack * 0.20 + beam * 0.26 - charge * 0.08 + hitBackPitch;
      const rollStrafe = -strafe * 0.13 + Math.sin(t * 1.1) * 0.015;

      // 0: root stays grounded (tiny charge/hit tremor only)
      localShift[0] = [vibX * 0.35 + hitShakeX * 0.5, 0, -hit * 0.04 - beam * 0.03 * (0.5 + 0.5 * Math.sin(t * 36.0))];
      localRot[0] = eulerXYZToQuatWXYZ(0, 0, rollStrafe * 0.22);

      // 1: lowerTorso
      localRot[1] = eulerXYZToQuatWXYZ(leanFwd * 0.28 + breath * 0.015, strafe * 0.08, rollStrafe * 0.45);
      localShift[1] = [0, breath * 0.010 + vibY * 0.4, 0];

      // 2: upperTorso
      localRot[2] = eulerXYZToQuatWXYZ(leanFwd * 0.35 + breath * 0.025, Math.sin(t * 1.35) * 0.03, rollStrafe * 0.35);

      // 3: chest (breathing expand + forward drive)
      localRot[3] = eulerXYZToQuatWXYZ(leanFwd * 0.26 + breath * 0.032 - charge * 0.06, -strafe * 0.05, Math.sin(t * 41.0) * charge * 0.02);
      localShift[3] = [0, breath * 0.008, beam * 0.025];

      // 4: head (stabilizes gaze forward despite torso lean)
      localRot[4] = eulerXYZToQuatWXYZ(-leanFwd * 0.58 - breath * 0.02 + hit * 0.15, Math.sin(t * 0.9) * 0.05, -rollStrafe * 0.45);

      // 5: backTailOrCape (smooth flowing sine wave amplified while moving/charging)
      const tailAmp = (0.14 + speed * 0.16 + charge * 0.24 + beam * 0.30) * tailGain;
      localRot[5] = eulerXYZToQuatWXYZ(
        0.08 * Math.cos(t * (3.2 + charge * 5.0)) + beam * 0.18,
        tailAmp * Math.sin(t * (2.8 + charge * 4.5)),
        tailAmp * 0.35 * Math.sin(t * 1.9 + 0.7)
      );

      // 6: auraSway (secondary high-energy vibration & wind flutter)
      const auraAmp = 0.025 + charge * 0.085 + beam * 0.11;
      localRot[6] = eulerXYZToQuatWXYZ(
        auraAmp * Math.sin(t * 19.0),
        auraAmp * Math.cos(t * 16.0),
        auraAmp * Math.sin(t * 23.0)
      );
      localShift[6] = [vibX * 1.2, vibY * 1.2, vibZ * 1.2];
    } else if (rigMode === 'a_pose' && boneCount >= 20) {
      const leanFwd = extraLean + speed * 0.12 + attack * 0.18 + beam * 0.24 + hitBackPitch;
      const rollStrafe = -strafe * 0.12;
      const walkPhase = t * (5.2 + speed * 3.0);
      const legSwing = speed * 0.32 * Math.sin(walkPhase);

      // Pelvis bob
      localShift[0] = [vibX * 0.4 + hitShakeX * 0.5, breath * 0.012 + Math.abs(Math.cos(walkPhase)) * speed * 0.018, 0];
      localRot[0] = eulerXYZToQuatWXYZ(leanFwd * 0.22, -strafe * 0.10, rollStrafe * 0.35);

      // Spine / Chest / Neck / Head
      localRot[1] = eulerXYZToQuatWXYZ(leanFwd * 0.32 + breath * 0.02, 0, rollStrafe * 0.35);
      localRot[2] = eulerXYZToQuatWXYZ(leanFwd * 0.32 + breath * 0.03, Math.sin(t * 1.2) * 0.025, rollStrafe * 0.25);
      localRot[3] = eulerXYZToQuatWXYZ(-leanFwd * 0.30, 0, 0);
      localRot[4] = eulerXYZToQuatWXYZ(-leanFwd * 0.38 - breath * 0.02, Math.sin(t * 0.85) * 0.04, -rollStrafe * 0.4);

      // Arms: combat guard / charge pull-back / beam forward thrust
      const armThrust = beam * 0.95 + attack * 0.55;
      const armCharge = charge * 0.55 * (1 - beam);
      localRot[5] = eulerXYZToQuatWXYZ(0.08 + armThrust * 0.35, 0, -0.05);
      localRot[6] = eulerXYZToQuatWXYZ(-0.18 - armThrust * 1.05 + armCharge * 0.35 + breath * 0.04, armCharge * 0.25, 0.22);
      localRot[7] = eulerXYZToQuatWXYZ(-0.25 - armThrust * 0.15 + armCharge * 0.55, 0.30 * armThrust, 0);
      localRot[8] = eulerXYZToQuatWXYZ(vibX * 4.0, 0, 0);

      localRot[9] = eulerXYZToQuatWXYZ(0.08 + armThrust * 0.35, 0, 0.05);
      localRot[10] = eulerXYZToQuatWXYZ(-0.18 - armThrust * 1.05 + armCharge * 0.35 + breath * 0.04, -armCharge * 0.25, -0.22);
      localRot[11] = eulerXYZToQuatWXYZ(-0.25 - armThrust * 0.15 + armCharge * 0.55, -0.30 * armThrust, 0);
      localRot[12] = eulerXYZToQuatWXYZ(-vibX * 4.0, 0, 0);

      // Legs: subtle combat stance / walk stride
      localRot[13] = eulerXYZToQuatWXYZ(-0.08 + legSwing, 0, 0.03);
      localRot[14] = eulerXYZToQuatWXYZ(0.14 + Math.max(0, -legSwing) * 0.5, 0, 0);
      localRot[15] = eulerXYZToQuatWXYZ(-0.06, 0, 0);

      localRot[16] = eulerXYZToQuatWXYZ(-0.08 - legSwing, 0, -0.03);
      localRot[17] = eulerXYZToQuatWXYZ(0.14 + Math.max(0, legSwing) * 0.5, 0, 0);
      localRot[18] = eulerXYZToQuatWXYZ(-0.06, 0, 0);

      // Tail
      const tailAmp = (0.14 + speed * 0.15 + charge * 0.22 + beam * 0.28) * tailGain;
      localRot[19] = eulerXYZToQuatWXYZ(
        0.08 * Math.cos(t * 3.0),
        tailAmp * Math.sin(t * (2.6 + charge * 4.0)),
        tailAmp * 0.3 * Math.sin(t * 1.8)
      );
    } else {
      // Generic safe motion for arbitrary authored glTF skeletons
      localShift[0] = [vibX * 0.35 + hitShakeX * 0.4, breath * 0.01, 0];
      localRot[0] = eulerXYZToQuatWXYZ(extraLean + breath * 0.015 + hitBackPitch * 0.5, 0, -strafe * 0.08);
    }

    // Optional explicit per-bone rotation overrides ([rx, ry, rz])
    if (p.boneRotations) {
      for (let b = 0; b < boneCount; b++) {
        const ov = p.boneRotations[b];
        if (ov && ov.length >= 3) {
          localRot[b] = qMulWXYZ(localRot[b], eulerXYZToQuatWXYZ(ov[0], ov[1], ov[2]));
        }
      }
    }

    // Forward kinematics across bone hierarchy (handles parents before children)
    const computed = new Uint8Array(boneCount);
    function solveBone(i) {
      if (computed[i]) return;
      const pIdx = parentIndices[i];
      const rx = restBonePos[i * 3];
      const ry = restBonePos[i * 3 + 1];
      const rz = restBonePos[i * 3 + 2];
      const sx = localShift[i][0], sy = localShift[i][1], sz = localShift[i][2];

      if (pIdx >= 0 && pIdx < boneCount) {
        solveBone(pIdx);
        const offX = rx - restBonePos[pIdx * 3];
        const offY = ry - restBonePos[pIdx * 3 + 1];
        const offZ = rz - restBonePos[pIdx * 3 + 2];
        const rOff = qRotateVecWXYZ(worldRot[pIdx], [offX, offY, offZ]);
        worldPos[i] = [
          worldPos[pIdx][0] + rOff[0] + sx,
          worldPos[pIdx][1] + rOff[1] + sy,
          worldPos[pIdx][2] + rOff[2] + sz,
        ];
        worldRot[i] = qCanonicalWXYZ(qMulWXYZ(worldRot[pIdx], localRot[i]));
      } else {
        worldPos[i] = [rx + sx, ry + sy, rz + sz];
        worldRot[i] = qCanonicalWXYZ(localRot[i]);
      }
      computed[i] = 1;
    }

    const poseFn = typeof options.poseToDualQuat === 'function' ? options.poseToDualQuat : poseToDualQuatLocal;
    for (let i = 0; i < boneCount; i++) {
      solveBone(i);
      packBonePose(i, poseFn);
    }
  }

  // Initialize rest pose immediately so drawing before updatePose() works
  updatePose(0, { time: 0, phase: 'idle' });

  function draw(viewProj, modelMat, drawOpts) {
    if (disposed) return { drawCalls: 0, triangles: 0 };
    const o = drawOpts || {};
    const vp = viewProj || identityMat;
    const mm = modelMat || identityMat;
    const camPos = o.camPos || [0, 1.5, 4];
    const sunDir = o.sunDir || [0.55, 0.78, 0.45];
    const auraCol = o.auraCol || [0.95, 0.14, 0.22];
    const fogCol = o.fogCol || [0.06, 0.05, 0.09];
    const fogDensity = o.fogDensity !== undefined ? o.fogDensity : 0.008;
    const renderStyle = o.renderStyle || options.renderStyle || 'anime_cel';
    const isCel = renderStyle !== 'pbr';
    const outlineWidth = o.outlineWidth !== undefined ? o.outlineWidth : (options.outlineWidth !== undefined ? options.outlineWidth : 0.007);
    const emissiveBoost = o.emissiveBoost !== undefined ? o.emissiveBoost : 0;
    const cleanCyanBleed = o.cleanCyanBleed !== undefined ? o.cleanCyanBleed : (options.cleanCyanBleed !== undefined ? options.cleanCyanBleed : 0.35);
    const inkCol = o.inkCol || [0.015, 0.010, 0.024];

    // Save minimal GL state for polite coexistence with v4_renderer.js
    const prevCull = gl.isEnabled(gl.CULL_FACE);
    const prevCullMode = gl.getParameter(gl.CULL_FACE_MODE);
    const prevDepth = gl.isEnabled(gl.DEPTH_TEST);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.bindVertexArray(vao);

    let drawCalls = 0;
    let triangles = 0;

    // Pass 1: Inverted-Hull Black Ink Outline (anime_cel only)
    if (isCel && outlineWidth > 0.0001) {
      gl.cullFace(gl.FRONT);
      gl.useProgram(outlineProg);
      gl.uniformMatrix4fv(outlineLocs.uViewProj, false, vp);
      gl.uniformMatrix4fv(outlineLocs.uModel, false, mm);
      gl.uniform1f(outlineLocs.uOutlineWidth, outlineWidth);
      gl.uniform4fv(outlineLocs.uBoneReal, boneReal);
      gl.uniform4fv(outlineLocs.uBoneDual, boneDual);
      gl.uniform3f(outlineLocs.uCamPos, camPos[0], camPos[1], camPos[2]);
      gl.uniform3f(outlineLocs.uFogCol, fogCol[0], fogCol[1], fogCol[2]);
      gl.uniform1f(outlineLocs.uFogDensity, fogDensity);
      gl.uniform3f(outlineLocs.uInkCol, inkCol[0], inkCol[1], inkCol[2]);
      gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_INT, 0);
      drawCalls++;
      triangles += triCount;
    }

    // Pass 2: Main Surface (3-Band Anime Cel or Cook-Torrance PBR)
    if (matInfo.doubleSided && !o.forceCull) {
      gl.disable(gl.CULL_FACE);
    } else {
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
    }
    gl.useProgram(mainProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, baseTex);
    gl.uniform1i(mainLocs.uBaseTex, 0);
    gl.uniformMatrix4fv(mainLocs.uViewProj, false, vp);
    gl.uniformMatrix4fv(mainLocs.uModel, false, mm);
    gl.uniform4fv(mainLocs.uBoneReal, boneReal);
    gl.uniform4fv(mainLocs.uBoneDual, boneDual);
    gl.uniform3f(mainLocs.uBaseColorFactor, defaultFactor[0], defaultFactor[1], defaultFactor[2]);
    gl.uniform3f(mainLocs.uCamPos, camPos[0], camPos[1], camPos[2]);
    gl.uniform3f(mainLocs.uSunDir, sunDir[0], sunDir[1], sunDir[2]);
    gl.uniform3f(mainLocs.uAuraCol, auraCol[0], auraCol[1], auraCol[2]);
    gl.uniform3f(mainLocs.uFogCol, fogCol[0], fogCol[1], fogCol[2]);
    gl.uniform1f(mainLocs.uFogDensity, fogDensity);
    gl.uniform1i(mainLocs.uStyle, isCel ? 0 : 1);
    gl.uniform1f(mainLocs.uEmissiveBoost, emissiveBoost);
    gl.uniform1f(mainLocs.uCleanCyanBleed, cleanCyanBleed);
    gl.uniform1f(mainLocs.uMetallic, o.metallic !== undefined ? o.metallic : defaultMetal);
    gl.uniform1f(mainLocs.uRoughness, o.roughness !== undefined ? o.roughness : defaultRough);
    gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_INT, 0);
    drawCalls++;
    triangles += triCount;

    gl.bindVertexArray(null);
    gl.useProgram(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    if (!prevCull) gl.disable(gl.CULL_FACE);
    else gl.enable(gl.CULL_FACE);
    gl.cullFace(prevCullMode);
    if (!prevDepth) gl.disable(gl.DEPTH_TEST);

    return { drawCalls, triangles };
  }

  function getStats() {
    return {
      verts: vertCount,
      tris: triCount,
      boneCount,
      rigMode,
      hasTexture,
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    cleanupHandles();
  }

  return {
    updatePose,
    draw,
    getStats,
    dispose,
    bounds: parsed.bounds,
    rigMode,
    boneCount,
  };
}

export { parseGLB, computeAutoSkin, loadGLB, createGLBCharacter, poseToDualQuatLocal as poseToDualQuat };
