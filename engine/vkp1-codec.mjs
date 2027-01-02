// Zero-dependency browser-and-Node-safe VKP1 SE(3) pose/replay codec.
// Self-contained verbatim mirror for docs/engine/ (no ../release/, ../examples/, or node: imports).
//
// Wire format (little-endian, byte-compatible with examples/pose-codec.mjs):
//   "VKP1" (0x56 0x4b 0x50 0x31) | u8 mode (0=abs, 1=delta) |
//   f32 stepRotation | f32 stepTranslation | u32 count | zigzag LEB128 varints
//
// Pose layout (7):  [qw, qx, qy, qz, tx, ty, tz]
// Twist layout (6): [rho_x, rho_y, rho_z, phi_x, phi_y, phi_z]

export const VKP1_MAGIC = 'VKP1';
export const VKP1_MAGIC_BYTES = Object.freeze([0x56, 0x4b, 0x50, 0x31]);
export const DEFAULT_STEP_ROTATION = 1e-4;     // rad (~0.0057 deg)
export const DEFAULT_STEP_TRANSLATION = 1e-3;  // m

const INT32_MIN = -0x80000000;
const INT32_MAX = 0x7fffffff;

function zigzag(n) {
  return ((n << 1) ^ (n >> 31)) >>> 0;
}

function unzigzag(n) {
  return (n >>> 1) ^ -(n & 1);
}

function writeVarint(out, value) {
  let v = value >>> 0;
  while (v > 0x7f) {
    out.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  out.push(v);
}

function readVarint(bytes, state) {
  let value = 0;
  let shift = 0;
  for (;;) {
    if (state.pos >= bytes.length) throw new RangeError('Truncated VKP1 varint');
    if (shift > 28) throw new RangeError('VKP1 varint overflow');
    const b = bytes[state.pos++];
    value |= (b & 0x7f) << shift;
    if (!(b & 0x80)) return value >>> 0;
    shift += 7;
  }
}

// Certified Float64 SE(3) exp/log matching release/vaektor_noalloc.cjs
function se3ExpInto(input, i, output, o) {
  const rx = input[i];
  const ry = input[i + 1];
  const rz = input[i + 2];
  const x = input[i + 3];
  const y = input[i + 4];
  const z = input[i + 5];
  const theta = Math.hypot(Math.hypot(x, y), z);
  const s = theta * theta;
  let B, C, k, ch;
  if (theta < 1e-4) {
    B = 0.5 - s / 24 + (s * s) / 720;
    C = 1 / 6 - s / 120 + (s * s) / 5040;
    k = 0.5 - s / 48 + (s * s) / 3840;
    ch = 1 - 0.125 * s;
  } else {
    const half = 0.5 * theta;
    const sh = Math.sin(half);
    ch = Math.cos(half);
    B = (2 * sh * sh) / s;
    C = (theta - 2 * sh * ch) / (s * theta);
    k = sh / theta;
  }
  const ax = y * rz - z * ry;
  const ay = z * rx - x * rz;
  const az = x * ry - y * rx;
  const bx = y * az - z * ay;
  const by = z * ax - x * az;
  const bz = x * ay - y * ax;
  output[o] = ch;
  output[o + 1] = x * k;
  output[o + 2] = y * k;
  output[o + 3] = z * k;
  output[o + 4] = rx + B * ax + C * bx;
  output[o + 5] = ry + B * ay + C * by;
  output[o + 6] = rz + B * az + C * bz;
}

function se3LogInto(input, i, output, o) {
  const q0 = input[i];
  const q1 = input[i + 1];
  const q2 = input[i + 2];
  const q3 = input[i + 3];
  const magnitude = Math.max(Math.abs(q0), Math.abs(q1), Math.abs(q2), Math.abs(q3));
  if (!(magnitude > 0) || !Number.isFinite(magnitude)) {
    throw new RangeError('VKP1: invalid or zero quaternion');
  }
  let w = q0 / magnitude;
  let x = q1 / magnitude;
  let y = q2 / magnitude;
  let z = q3 / magnitude;
  const norm = Math.hypot(w, x, y, z);
  w /= norm;
  x /= norm;
  y /= norm;
  z /= norm;
  // Canonical half-turn sign for q ~ -q (including theta = pi)
  if (w < 0 || (w === 0 && (x < 0 || (x === 0 && (y < 0 || (y === 0 && z < 0)))))) {
    w = -w;
    x = -x;
    y = -y;
    z = -z;
  }
  const v = Math.hypot(Math.hypot(x, y), z);
  const theta = 2 * Math.atan2(v, w);
  const s = theta * theta;
  const f = v < 1e-8 ? 2 : theta / v;
  const px = x * f;
  const py = y * f;
  const pz = z * f;
  const D = theta < 1e-2 ? 1 / 12 + s / 720 + (s * s) / 30240 : (1 - 0.5 * f * w) / s;
  const tx = input[i + 4];
  const ty = input[i + 5];
  const tz = input[i + 6];
  const ax = py * tz - pz * ty;
  const ay = pz * tx - px * tz;
  const az = px * ty - py * tx;
  const bx = py * az - pz * ay;
  const by = pz * ax - px * az;
  const bz = px * ay - py * ax;
  output[o] = tx - 0.5 * ax + D * bx;
  output[o + 1] = ty - 0.5 * ay + D * by;
  output[o + 2] = tz - 0.5 * az + D * bz;
  output[o + 3] = px;
  output[o + 4] = py;
  output[o + 5] = pz;
}

export function vkp1BytesToBase64(bytes) {
  if (!(bytes instanceof Uint8Array)) {
    throw new TypeError('vkp1BytesToBase64: expected Uint8Array');
  }
  if (typeof globalThis.Buffer === 'function') {
    return globalThis.Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, Math.min(i + chunk, bytes.length)));
  }
  return btoa(bin);
}

export function vkp1Base64ToBytes(base64) {
  if (typeof base64 !== 'string' || !base64.trim()) {
    throw new TypeError('vkp1Base64ToBytes: expected non-empty base64 string');
  }
  const clean = base64.replace(/\s+/g, '');
  if (typeof globalThis.Buffer === 'function') {
    const buf = globalThis.Buffer.from(clean, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function normalizePoseBuffer(poses) {
  if (poses instanceof Float64Array) {
    if (poses.length % 7 !== 0) throw new RangeError('encodeVkp1Replay: Float64Array length must be a multiple of 7');
    return poses;
  }
  if (poses instanceof Float32Array) {
    if (poses.length % 7 !== 0) throw new RangeError('encodeVkp1Replay: Float32Array length must be a multiple of 7');
    return Float64Array.from(poses);
  }
  if (Array.isArray(poses)) {
    if (poses.length === 0) return new Float64Array(0);
    if (typeof poses[0] === 'number') {
      if (poses.length % 7 !== 0) throw new RangeError('encodeVkp1Replay: flat pose array length must be a multiple of 7');
      return Float64Array.from(poses);
    }
    const out = new Float64Array(poses.length * 7);
    for (let i = 0; i < poses.length; i++) {
      const p = poses[i];
      if (!p || typeof p.length !== 'number' || p.length < 7) {
        throw new RangeError(`encodeVkp1Replay: pose[${i}] must have 7 values [qw,qx,qy,qz,tx,ty,tz]`);
      }
      for (let k = 0; k < 7; k++) out[i * 7 + k] = Number(p[k]);
    }
    return out;
  }
  throw new TypeError('encodeVkp1Replay: expected Float64Array, Float32Array, or array of 7-element poses');
}

export function encodeVkp1Replay(poses, opts = {}) {
  const cfg = opts && typeof opts === 'object' ? opts : {};
  const stepRotation = Number(cfg.stepRotation ?? DEFAULT_STEP_ROTATION);
  const stepTranslation = Number(cfg.stepTranslation ?? DEFAULT_STEP_TRANSLATION);
  const delta = cfg.delta !== false;

  if (!Number.isFinite(stepRotation) || stepRotation <= 0) {
    throw new RangeError('encodeVkp1Replay: stepRotation must be positive and finite');
  }
  if (!Number.isFinite(stepTranslation) || stepTranslation <= 0) {
    throw new RangeError('encodeVkp1Replay: stepTranslation must be positive and finite');
  }

  const flat = normalizePoseBuffer(poses);
  const count = flat.length / 7;
  const out = [
    VKP1_MAGIC_BYTES[0],
    VKP1_MAGIC_BYTES[1],
    VKP1_MAGIC_BYTES[2],
    VKP1_MAGIC_BYTES[3],
    delta ? 1 : 0,
  ];

  const header = new DataView(new ArrayBuffer(12));
  header.setFloat32(0, stepRotation, true);
  header.setFloat32(4, stepTranslation, true);
  header.setUint32(8, count, true);
  for (let i = 0; i < 12; i++) out.push(header.getUint8(i));

  const twist = new Float64Array(6);
  const prev = [0, 0, 0, 0, 0, 0];
  for (let row = 0; row < count; row++) {
    se3LogInto(flat, row * 7, twist, 0);
    for (let k = 0; k < 6; k++) {
      const step = k < 3 ? stepTranslation : stepRotation;
      const q = Math.round(twist[k] / step);
      if (!Number.isSafeInteger(q) || q < INT32_MIN || q > INT32_MAX) {
        throw new RangeError(`encodeVkp1Replay: twist out of int32 range at pose ${row}, component ${k}`);
      }
      const d = delta ? q - prev[k] : q;
      prev[k] = q;
      writeVarint(out, zigzag(d));
    }
  }

  const bytes = Uint8Array.from(out);
  const rawBytes = count * 56; // 7 * Float64
  const ratio = rawBytes > 0 ? Number((rawBytes / bytes.length).toFixed(4)) : 0;
  return {
    bytes,
    base64: vkp1BytesToBase64(bytes),
    rawBytes,
    encodedBytes: bytes.length,
    count,
    delta,
    ratio,
  };
}

export function decodeVkp1Replay(input) {
  let bytes;
  if (typeof input === 'string') {
    bytes = vkp1Base64ToBytes(input);
  } else if (input instanceof Uint8Array) {
    bytes = input;
  } else if (input instanceof ArrayBuffer) {
    bytes = new Uint8Array(input);
  } else if (ArrayBuffer.isView(input)) {
    bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  } else {
    throw new TypeError('decodeVkp1Replay: expected base64 string, Uint8Array, or ArrayBuffer');
  }

  if (bytes.length < 17) {
    throw new RangeError('decodeVkp1Replay: invalid VKP1 stream (too short)');
  }
  if (
    bytes[0] !== VKP1_MAGIC_BYTES[0] ||
    bytes[1] !== VKP1_MAGIC_BYTES[1] ||
    bytes[2] !== VKP1_MAGIC_BYTES[2] ||
    bytes[3] !== VKP1_MAGIC_BYTES[3]
  ) {
    throw new RangeError('decodeVkp1Replay: bad magic bytes, expected VKP1');
  }

  const mode = bytes[4];
  if (mode > 1) {
    throw new RangeError(`decodeVkp1Replay: unknown mode ${mode}`);
  }
  const delta = mode === 1;
  const header = new DataView(bytes.buffer, bytes.byteOffset + 5, 12);
  const stepRotation = header.getFloat32(0, true);
  const stepTranslation = header.getFloat32(4, true);
  const count = header.getUint32(8, true);

  if (!(stepRotation > 0) || !(stepTranslation > 0)) {
    throw new RangeError('decodeVkp1Replay: non-positive quantization step in header');
  }

  const poses = new Float64Array(count * 7);
  const twist = new Float64Array(6);
  const state = { pos: 17 };
  const prev = [0, 0, 0, 0, 0, 0];

  for (let row = 0; row < count; row++) {
    for (let k = 0; k < 6; k++) {
      const d = unzigzag(readVarint(bytes, state));
      const q = delta ? prev[k] + d : d;
      prev[k] = q;
      twist[k] = q * (k < 3 ? stepTranslation : stepRotation);
    }
    se3ExpInto(twist, 0, poses, row * 7);
  }

  if (state.pos !== bytes.length) {
    throw new RangeError('decodeVkp1Replay: trailing bytes in VKP1 stream');
  }

  const rawBytes = count * 56;
  return {
    poses,
    count,
    delta,
    stepRotation,
    stepTranslation,
    rawBytes,
    encodedBytes: bytes.length,
    ratio: rawBytes > 0 ? Number((rawBytes / bytes.length).toFixed(4)) : 0,
  };
}

/**
 * Non-throwing VKP1 stream header validator.
 * Accepts Uint8Array, ArrayBuffer, typed array view, or base64 string.
 */
export function inspectVkp1Header(bytesOrBase64) {
  let bytes;
  try {
    if (typeof bytesOrBase64 === 'string') {
      bytes = vkp1Base64ToBytes(bytesOrBase64);
    } else if (bytesOrBase64 instanceof Uint8Array) {
      bytes = bytesOrBase64;
    } else if (bytesOrBase64 instanceof ArrayBuffer) {
      bytes = new Uint8Array(bytesOrBase64);
    } else if (ArrayBuffer.isView(bytesOrBase64)) {
      bytes = new Uint8Array(bytesOrBase64.buffer, bytesOrBase64.byteOffset, bytesOrBase64.byteLength);
    } else {
      return {
        valid: false,
        magic: '',
        version: null,
        frameCount: 0,
        byteLength: 0,
        error: 'Expected Uint8Array, ArrayBuffer, typed array view, or base64 string',
      };
    }
  } catch (err) {
    return {
      valid: false,
      magic: '',
      version: null,
      frameCount: 0,
      byteLength: 0,
      error: err && err.message ? err.message : 'Invalid VKP1 input',
    };
  }

  const byteLength = bytes.byteLength;
  const magicLen = Math.min(4, byteLength);
  let magic = '';
  for (let i = 0; i < magicLen; i++) {
    magic += String.fromCharCode(bytes[i]);
  }

  if (byteLength < 17) {
    return {
      valid: false,
      magic,
      version: null,
      frameCount: 0,
      byteLength,
      error: `VKP1 header too short: expected >= 17 bytes, got ${byteLength}`,
    };
  }

  if (
    bytes[0] !== VKP1_MAGIC_BYTES[0] ||
    bytes[1] !== VKP1_MAGIC_BYTES[1] ||
    bytes[2] !== VKP1_MAGIC_BYTES[2] ||
    bytes[3] !== VKP1_MAGIC_BYTES[3]
  ) {
    return {
      valid: false,
      magic,
      version: null,
      frameCount: 0,
      byteLength,
      error: `Bad magic "${magic}", expected "${VKP1_MAGIC}"`,
    };
  }

  const mode = bytes[4];
  const header = new DataView(bytes.buffer, bytes.byteOffset + 5, 12);
  const stepRotation = header.getFloat32(0, true);
  const stepTranslation = header.getFloat32(4, true);
  const frameCount = header.getUint32(8, true);

  if (mode > 1) {
    return {
      valid: false,
      magic,
      version: 1,
      frameCount,
      byteLength,
      error: `Unknown VKP1 mode ${mode}`,
    };
  }

  if (!Number.isFinite(stepRotation) || !(stepRotation > 0) || !Number.isFinite(stepTranslation) || !(stepTranslation > 0)) {
    return {
      valid: false,
      magic,
      version: 1,
      frameCount,
      byteLength,
      error: 'Non-positive or non-finite quantization step in VKP1 header',
    };
  }

  return {
    valid: true,
    magic,
    version: 1,
    frameCount,
    byteLength,
    mode,
    delta: mode === 1,
    stepRotation,
    stepTranslation,
  };
}
