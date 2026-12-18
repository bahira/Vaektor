import {test} from 'node:test';
import assert from 'node:assert/strict';
import {exp} from '../release/index.mjs';
import {encodePoses, decodePoses, poseErrors, screwTrajectory, DEFAULT_STEP_ROTATION, DEFAULT_STEP_TRANSLATION} from './pose-codec.mjs';

function randomPoses(count, seed = 42) {
  let state = seed >>> 0;
  const rand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  const poses = new Float64Array(count * 7);
  for (let i = 0; i < count; i++) {
    const axis = [rand() - 0.5, rand() - 0.5, rand() - 0.5];
    const n = Math.hypot(...axis);
    const angle = rand() * Math.PI;
    poses.set(exp(Float64Array.of(
      (rand() - 0.5) * 200, (rand() - 0.5) * 200, (rand() - 0.5) * 200,
      axis[0] / n * angle, axis[1] / n * angle, axis[2] / n * angle)), i * 7);
  }
  return poses;
}

test('round-trip of the identity pose is exact up to quantization', () => {
  const poses = Float64Array.of(1, 0, 0, 0, 0, 0, 0);
  const decoded = decodePoses(encodePoses(poses));
  const e = poseErrors(poses, decoded);
  assert.ok(e.maxRotationDeg <= 1e-6, 'rotation ' + e.maxRotationDeg);
  assert.ok(e.maxTranslation <= 1e-9, 'translation ' + e.maxTranslation);
});

test('random poses stay inside the quantization bounds', () => {
  const poses = randomPoses(500);
  const decoded = decodePoses(encodePoses(poses));
  const e = poseErrors(poses, decoded);
  // Component rounding is <= step/2, so the vector error is <= step * sqrt(3)/2.
  // Two structural effects widen the bounds:
  //  - near theta = pi the quantized twist can cross pi, and exp() represents the
  //    same orientation from the other side: the rotation angle error doubles;
  //  - translation is reconstructed from (rho, phi), so a rotation rounding error
  //    also moves the translation by about stepRotation * |rho| (|rho| <= ~173 here).
  const half = Math.sqrt(3) / 2;
  const rotBound = 2 * DEFAULT_STEP_ROTATION * half * 180 / Math.PI;
  const maxRho = 200 * 0.5 * Math.sqrt(3);
  const transBound = (DEFAULT_STEP_TRANSLATION + DEFAULT_STEP_ROTATION * maxRho) * half;
  assert.ok(e.maxRotationDeg <= rotBound, e.maxRotationDeg + ' <= ' + rotBound);
  assert.ok(e.maxTranslation <= transBound, e.maxTranslation + ' <= ' + transBound);
});

test('a smooth trajectory compresses well and delta coding helps', () => {
  const poses = screwTrajectory(1000);
  const plain = encodePoses(poses, {delta: false});
  const delta = encodePoses(poses, {delta: true});
  assert.ok(delta.length < plain.length, 'delta should be smaller on smooth motion');
  assert.ok(delta.length / 1000 < 56 / 3, 'expected at least 3x over 56 raw bytes, got ' + (56 * 1000 / delta.length).toFixed(1) + 'x');
  const e = poseErrors(poses, decodePoses(delta));
  assert.ok(e.maxRotationDeg < 0.02, e.maxRotationDeg);
});

test('empty input round-trips', () => {
  const bytes = encodePoses(new Float64Array(0));
  assert.equal(bytes.length, 17);
  assert.equal(decodePoses(bytes).length, 0);
});

test('invalid inputs are rejected', () => {
  assert.throws(() => encodePoses([1, 0, 0, 0, 0, 0, 0]), TypeError);
  assert.throws(() => encodePoses(new Float64Array(8)), RangeError);
  assert.throws(() => encodePoses(Float64Array.of(1, 0, 0, 0, 0, 0, 0), {stepRotation: 0}), RangeError);
  assert.throws(() => decodePoses(new Uint8Array(20)), RangeError);
  const bytes = encodePoses(Float64Array.of(1, 0, 0, 0, 0, 0, 0));
  assert.throws(() => decodePoses(bytes.subarray(0, bytes.length - 1)), RangeError);
  assert.throws(() => decodePoses(Uint8Array.from([...bytes, 0])), RangeError);
});

test('out-of-range poses throw instead of silently wrapping', () => {
  const huge = Float64Array.from(exp(Float64Array.of(1e6, 0, 0, 0, 0, 0)));
  assert.throws(() => encodePoses(huge, {stepTranslation: 1e-4}), RangeError);
});
