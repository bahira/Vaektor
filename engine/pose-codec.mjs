// VKP1 compact SE(3) pose codec with JSON/MCP-friendly base64 helpers.
import {
  MAGIC,
  DEFAULT_STEP_ROTATION,
  DEFAULT_STEP_TRANSLATION,
  encodePoses,
  decodePoses,
  poseErrors,
  screwTrajectory,
} from '../examples/pose-codec.mjs';

export {
  MAGIC,
  DEFAULT_STEP_ROTATION,
  DEFAULT_STEP_TRANSLATION,
  encodePoses,
  decodePoses,
  poseErrors,
  screwTrajectory,
};

function bytesToBase64(bytes) {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64) {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function encodePosesBase64(poses, opts) {
  const bytes = encodePoses(poses, opts);
  return bytesToBase64(bytes);
}

export function decodePosesBase64(b64) {
  if (typeof b64 !== 'string' || b64.length === 0) {
    throw new TypeError('Expected non-empty base64 string');
  }
  return decodePoses(base64ToBytes(b64));
}
