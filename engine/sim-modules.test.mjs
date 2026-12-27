import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createFractureField,
  stepFractureBodies,
  simulateFractureBurst,
  stepCrowdAgents,
  simulateCrowdFlow,
} from './index.mjs';

function quatNorm(p) {
  return Math.hypot(p[0], p[1], p[2], p[3]);
}

test('rigid-fracture: deterministic burst, unit quaternions, floor non-penetration', () => {
  const a = simulateFractureBurst({ count: 24, origin: [0, 3, 0], blastOrigin: [0, 0, 0], blastImpulse: 18, steps: 24, dt: 0.05, floorY: 0, seed: 123 });
  const b = simulateFractureBurst({ count: 24, origin: [0, 3, 0], blastOrigin: [0, 0, 0], blastImpulse: 18, steps: 24, dt: 0.05, floorY: 0, seed: 123 });
  assert.equal(a.count, 24);
  assert.equal(a.steps, 24);
  assert.deepEqual(a.poses, b.poses);
  assert.ok(a.maxSpeed > 0);
  for (const p of a.poses) {
    assert.ok(Math.abs(quatNorm(p) - 1.0) < 1e-13, `Non-unit quat norm: ${quatNorm(p)}`);
    assert.ok(p[5] >= -1e-9, `Floor penetration detected: y=${p[5]}`);
    for (let k = 0; k < 7; k++) assert.ok(Number.isFinite(p[k]));
  }
});

test('rigid-fracture: createFractureField + stepFractureBodies shockwave launches grounded body', () => {
  const bodies = createFractureField([{ pos: [1, 0.4, 0], radius: 0.4, grounded: true }], { blastImpulse: 0 });
  assert.equal(bodies[0].grounded, true);
  const res = stepFractureBodies(bodies, 0.05, {
    floorY: 0,
    shockwaves: [{ origin: [0, 0, 0], radius: 10, impulse: 15, upwardBias: 6 }],
  });
  assert.equal(res.airborneCount, 1);
  assert.ok(res.poses[0][5] > 0.4);
  assert.ok(Math.abs(quatNorm(res.poses[0]) - 1.0) < 1e-13);
});

test('crowd-traffic: pedestrians flee radially from hazard and vehicles launch on shockwave', () => {
  const ped = {
    kind: 'pedestrian',
    baseSpeed: 2.0,
    yaw: 0,
    heightOffset: 0.45,
    launched: false,
    fleeing: false,
    pose: Float64Array.of(1, 0, 0, 0, 3.0, 0.45, 0.0),
    vel: Float64Array.of(0, 0, 0),
    angularVel: Float64Array.of(0, 0, 0),
  };
  const veh = {
    kind: 'vehicle',
    laneAxis: 'z',
    laneOffset: 4.0,
    dir: 1,
    baseSpeed: 6.0,
    yaw: 0,
    heightOffset: 0.36,
    launched: false,
    fleeing: false,
    pose: Float64Array.of(1, 0, 0, 0, 4.0, 0.36, 0.0),
    vel: Float64Array.of(0, 0, 0),
    angularVel: Float64Array.of(0, 0, 0),
  };
  const d0 = Math.hypot(ped.pose[4], ped.pose[6]);
  let res;
  for (let i = 0; i < 12; i++) {
    res = stepCrowdAgents([ped, veh], 0.05, {
      hazards: [{ origin: [0, 0, 0], panicRadius: 18, launchRadius: 6, blastImpulse: 14 }],
      floorY: 0,
    });
  }
  const d1 = Math.hypot(ped.pose[4], ped.pose[6]);
  assert.ok(d1 > d0 + 1.0, `Expected pedestrian to flee farther: ${d0} -> ${d1}`);
  assert.equal(res.fleeingCount, 1);
  assert.equal(res.launchedCount, 1);
  assert.ok(veh.pose[5] > 0.36, 'Expected shocked vehicle to become airborne');
  assert.ok(Math.abs(quatNorm(ped.pose) - 1.0) < 1e-13);
  assert.ok(Math.abs(quatNorm(veh.pose) - 1.0) < 1e-13);
});

test('crowd-traffic: simulateCrowdFlow is deterministic and produces finite unit poses', () => {
  const opts = {
    vehicles: 12,
    pedestrians: 20,
    hazards: [{ origin: [0, 0, 0], panicRadius: 20, launchRadius: 9, blastImpulse: 16 }],
    steps: 10,
    dt: 0.05,
    seed: 99,
  };
  const r1 = simulateCrowdFlow(opts);
  const r2 = simulateCrowdFlow(opts);
  assert.equal(r1.totalAgents, 32);
  assert.deepEqual(r1.poses, r2.poses);
  assert.ok(r1.fleeingCount > 0);
  assert.ok(r1.maxSpeed > 0);
  for (const p of r1.poses) {
    assert.ok(Math.abs(quatNorm(p) - 1.0) < 1e-13);
    for (let k = 0; k < 7; k++) assert.ok(Number.isFinite(p[k]));
  }
});
