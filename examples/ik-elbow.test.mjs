import {test} from 'node:test';
import assert from 'node:assert/strict';
import {elbowAngle, solveArm, aimQuaternion, rotateVector} from './ik-elbow.mjs';

test('the SPEAR elbow kernel matches acos across the domain', () => {
  const l2 = 0.25, l3 = 0.25;
  for (let i = -999; i <= 999; i++) {
    const z = i / 1000;
    const d = Math.sqrt(l2 * l2 + l3 * l3 + 2 * l2 * l3 * z);
    assert.ok(Math.abs(elbowAngle(d, l2, l3) - Math.acos(z)) < 1e-12, 'z=' + z);
  }
});

test('forward kinematics recovers reachable targets', () => {
  let state = 99;
  const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  for (let i = 0; i < 500; i++) {
    const dir = [rand() - 0.5, rand() - 0.5, rand() - 0.5];
    const n = Math.hypot(...dir);
    const reach = 0.06 + rand() * 0.42;
    const target = dir.map(v => v / n * reach);
    const {end, clamped, first, second, elbow} = solveArm(target);
    assert.equal(clamped, false);
    const err = Math.hypot(end[0] - target[0], end[1] - target[1], end[2] - target[2]);
    assert.ok(err < 1e-12, 'error ' + err);
    // the SPEAR kernel angle is exactly the bend between the two links
    const bend = Math.acos(Math.max(-1, Math.min(1, first[0] * second[0] + first[1] * second[1] + first[2] * second[2])));
    assert.ok(Math.abs(bend - elbow) < 1e-12, `kernel ${elbow} vs bend ${bend}`);
  }
});

test('unreachable targets are clamped, not NaN', () => {
  for (const reach of [0.0001, 2]) {
    const {end, clamped, d} = solveArm([reach, 0, 0]);
    assert.equal(clamped, true);
    assert.ok(Number.isFinite(d));
    assert.ok(end.every(Number.isFinite));
  }
});

test('a target parallel to the pole still yields a finite solution', () => {
  const {end, elbow} = solveArm([0, 0.3, 0], 0.26, 0.24, [0, 1, 0]);
  assert.ok(end.every(Number.isFinite));
  assert.ok(Number.isFinite(elbow));
});

test('the shoulder quaternion aims the rest axis at the target', () => {
  for (const dir of [[1, 0, 0], [0, 1, 0], [0.577, 0.577, 0.577], [0, 0, -1]]) {
    const n = Math.hypot(...dir);
    const u = dir.map(v => v / n);
    const q = aimQuaternion(u);
    assert.ok(Math.abs(Math.hypot(...q) - 1) < 1e-15);
    const aimed = rotateVector(q, [0, 0, 1]);
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(aimed[i] - u[i]) < 1e-9, JSON.stringify({dir, aimed, u}));
  }
});

test('degenerate inputs are rejected', () => {
  assert.throws(() => solveArm([0, 0, 0]), RangeError);
  assert.throws(() => solveArm([1, 0, 0], 0, 0.2), RangeError);
});
