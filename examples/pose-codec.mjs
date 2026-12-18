// Pose codec: compact SE(3) pose <-> twist bytes, using VAEKTOR log/exp.
//
// Idea borrowed from the XENO compression work (Top-7 exponent coding, varint
// codecs): a pose is smoother in twist space than as 7 raw doubles, so encode
// log(pose), quantize it, and delta-code successive poses.
//
// Format (little endian):
//   "VKP1" | u8 mode (0 absolute, 1 delta) | f32 stepRotation | f32 stepTranslation | u32 count | zigzag varints
// The 6 twist components are stored as [rho(3), phi(3)] in VAEKTOR order:
// the first 3 use stepTranslation, the last 3 use stepRotation.

import {exp, log} from '../release/index.mjs';

export const MAGIC = 'VKP1';
export const DEFAULT_STEP_ROTATION = 1e-4;      // rad  (~0.0057 deg)
export const DEFAULT_STEP_TRANSLATION = 1e-3;    // m
const INT32_MIN = -0x80000000, INT32_MAX = 0x7fffffff;

const zigzag = n => ((n << 1) ^ (n >> 31)) >>> 0;
const unzigzag = n => (n >>> 1) ^ -(n & 1);

function writeVarint(out, value) {
  while (value > 0x7f) { out.push((value & 0x7f) | 0x80); value >>>= 7; }
  out.push(value);
}

function readVarint(bytes, state) {
  let value = 0, shift = 0;
  for (;;) {
    if (state.pos >= bytes.length) throw new RangeError('Truncated varint');
    if (shift > 28) throw new RangeError('Varint overflow');
    const b = bytes[state.pos++];
    value |= (b & 0x7f) << shift;
    if (!(b & 0x80)) return value >>> 0;
    shift += 7;
  }
}

export function encodePoses(poses, {stepRotation = DEFAULT_STEP_ROTATION, stepTranslation = DEFAULT_STEP_TRANSLATION, delta = true} = {}) {
  if (!(poses instanceof Float64Array)) throw new TypeError('Expected a Float64Array of poses');
  if (poses.length % 7) throw new RangeError('Poses must be n * 7 values');
  if (!(stepRotation > 0) || !(stepTranslation > 0)) throw new RangeError('Steps must be positive');
  const count = poses.length / 7;
  const out = [];
  out.push(0x56, 0x4b, 0x50, 0x31);
  out.push(delta ? 1 : 0);
  const header = new DataView(new ArrayBuffer(12));
  header.setFloat32(0, stepRotation, true);
  header.setFloat32(4, stepTranslation, true);
  header.setUint32(8, count, true);
  for (let i = 0; i < 12; i++) out.push(header.getUint8(i));
  const prev = [0, 0, 0, 0, 0, 0];
  for (let row = 0; row < count; row++) {
    const twist = log(poses.subarray(row * 7, row * 7 + 7));
    for (let k = 0; k < 6; k++) {
      const step = k < 3 ? stepTranslation : stepRotation;
      const q = Math.round(twist[k] / step);
      if (!Number.isSafeInteger(q) || q < INT32_MIN || q > INT32_MAX)
        throw new RangeError('Twist component out of the 32-bit quantized range (pose ' + row + ', component ' + k + ')');
      const d = delta ? q - prev[k] : q;
      prev[k] = q;
      writeVarint(out, zigzag(d));
    }
  }
  return Uint8Array.from(out);
}

export function decodePoses(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 17) throw new RangeError('Invalid pose stream');
  if (String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== MAGIC) throw new RangeError('Bad magic, expected ' + MAGIC);
  const mode = bytes[4];
  if (mode > 1) throw new RangeError('Unknown pose stream mode ' + mode);
  const delta = mode === 1;
  const header = new DataView(bytes.buffer, bytes.byteOffset + 5, 12);
  const stepRotation = header.getFloat32(0, true);
  const stepTranslation = header.getFloat32(4, true);
  const count = header.getUint32(8, true);
  const poses = new Float64Array(count * 7);
  const state = {pos: 17};
  const prev = [0, 0, 0, 0, 0, 0];
  for (let row = 0; row < count; row++) {
    const twist = new Float64Array(6);
    for (let k = 0; k < 6; k++) {
      const d = unzigzag(readVarint(bytes, state));
      const q = delta ? prev[k] + d : d;
      prev[k] = q;
      twist[k] = q * (k < 3 ? stepTranslation : stepRotation);
    }
    poses.set(exp(twist), row * 7);
  }
  if (state.pos !== bytes.length) throw new RangeError('Trailing bytes in the pose stream');
  return poses;
}

// Per-pose errors: rotation angle (deg) between quaternions, and translation distance.
export function poseErrors(original, reconstructed) {
  const count = original.length / 7;
  let maxRotation = 0, maxTranslation = 0, sumRotation = 0, sumTranslation = 0;
  for (let i = 0; i < count; i++) {
    const o = i * 7, r = i * 7;
    const dot = Math.abs(
      original[o] * reconstructed[r] + original[o + 1] * reconstructed[r + 1] +
      original[o + 2] * reconstructed[r + 2] + original[o + 3] * reconstructed[r + 3]);
    const angle = 2 * Math.acos(Math.min(1, dot)) * 180 / Math.PI;
    const dx = original[o + 4] - reconstructed[r + 4];
    const dy = original[o + 5] - reconstructed[r + 5];
    const dz = original[o + 6] - reconstructed[r + 6];
    const dist = Math.hypot(dx, dy, dz);
    maxRotation = Math.max(maxRotation, angle); maxTranslation = Math.max(maxTranslation, dist);
    sumRotation += angle * angle; sumTranslation += dist * dist;
  }
  return {
    maxRotationDeg: maxRotation, maxTranslation: maxTranslation,
    rmsRotationDeg: Math.sqrt(sumRotation / count), rmsTranslation: Math.sqrt(sumTranslation / count),
  };
}

// A smooth screw trajectory, deterministic.
export function screwTrajectory(count) {
  const poses = new Float64Array(count * 7);
  const axis = [0.28, 0.42, 0.86];
  const norm = Math.hypot(...axis);
  for (let i = 0; i < count; i++) {
    const t = i / count;
    const theta = Math.PI * 2 * t * 3;
    poses.set(exp(Float64Array.of(
      0.4 * Math.sin(theta), -0.2 * Math.sin(theta), 0.1 * Math.cos(theta),
      axis[0] / norm * theta, axis[1] / norm * theta, axis[2] / norm * theta)), i * 7);
  }
  return poses;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  const poses = screwTrajectory(1000);
  for (const delta of [false, true]) {
    const bytes = encodePoses(poses, {delta});
    const decoded = decodePoses(bytes);
    const errors = poseErrors(poses, decoded);
    console.log(JSON.stringify({
      delta, poses: 1000,
      bytesPerPose: +(bytes.length / 1000).toFixed(2),
      rawBytesPerPose: 56,
      ratio: +(56 * 1000 / bytes.length).toFixed(1) + 'x',
      maxRotationDeg: +errors.maxRotationDeg.toFixed(4),
      maxTranslation: +errors.maxTranslation.toFixed(4),
    }));
  }
}
