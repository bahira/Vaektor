import {test} from 'node:test';
import assert from 'node:assert/strict';
import {exp} from '../release/index.mjs';
import {
  buildPoseSuperPages,
  certifiedNearestPose,
  bruteForceNearestPose,
} from './certified-se3-argmax.mjs';

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function makeClusteredPoses(nClusters, perCluster, seed = 7) {
  const rand = makeRng(seed);
  const total = nClusters * perCluster;
  const poses = new Float64Array(total * 7);
  for (let c = 0; c < nClusters; c++) {
    const cx = (c % 8) * 12.0;
    const cy = Math.floor(c / 8) * 12.0;
    const cz = (c % 4) * 8.0;
    const rx = (rand() - 0.5) * 2.4;
    const ry = (rand() - 0.5) * 2.4;
    const rz = (rand() - 0.5) * 2.4;
    for (let i = 0; i < perCluster; i++) {
      const idx = c * perCluster + i;
      poses.set(exp(Float64Array.of(
        cx + (rand() - 0.5) * 0.4,
        cy + (rand() - 0.5) * 0.4,
        cz + (rand() - 0.5) * 0.4,
        rx + (rand() - 0.5) * 0.05,
        ry + (rand() - 0.5) * 0.05,
        rz + (rand() - 0.5) * 0.05,
      )), idx * 7);
    }
  }
  return poses;
}

function makeUniformPoses(count, seed = 19) {
  const rand = makeRng(seed);
  const poses = new Float64Array(count * 7);
  for (let i = 0; i < count; i++) {
    poses.set(exp(Float64Array.of(
      (rand() - 0.5) * 20,
      (rand() - 0.5) * 20,
      (rand() - 0.5) * 20,
      (rand() - 0.5) * 3.0,
      (rand() - 0.5) * 3.0,
      (rand() - 0.5) * 3.0,
    )), i * 7);
  }
  return poses;
}

test('certifiedNearestPose matches brute force exactly on clustered poses and prunes >85% log() calls', () => {
  const poses = makeClusteredPoses(32, 32, 11);
  const pages = buildPoseSuperPages(poses, 32);
  const query = poses.subarray(17 * 7 + 5 * 7, 17 * 7 + 6 * 7).slice();
  query[4] += 0.03;

  const exact = bruteForceNearestPose(poses, query, 1.0);
  const fast = certifiedNearestPose(poses, pages, query, 1.0);

  assert.equal(fast.index, exact.index);
  assert.ok(Math.abs(fast.distance - exact.distance) < 1e-12);
  const savedPct = 100 * (1 - fast.logCalls / exact.logCalls);
  assert.ok(savedPct >= 85, `Expected >=85% pruning, got ${savedPct.toFixed(1)}%`);
});

test('certifiedNearestPose matches brute force on 16 random queries over uniform cloud (0 misses)', () => {
  const poses = makeUniformPoses(256, 99);
  const pages = buildPoseSuperPages(poses, 16);
  const rand = makeRng(2026);
  for (let q = 0; q < 16; q++) {
    const query = exp(Float64Array.of(
      (rand() - 0.5) * 20,
      (rand() - 0.5) * 20,
      (rand() - 0.5) * 20,
      (rand() - 0.5) * 2.5,
      (rand() - 0.5) * 2.5,
      (rand() - 0.5) * 2.5,
    ));
    const exact = bruteForceNearestPose(poses, query, 1.5);
    const fast = certifiedNearestPose(poses, pages, query, 1.5);
    assert.equal(fast.index, exact.index);
    assert.ok(Math.abs(fast.distance - exact.distance) < 1e-12);
  }
});

test('certifiedNearestPose adaptive mode (<12.5% prune guard) preserves exactness on clustered and uniform clouds', () => {
  const clustered = makeClusteredPoses(32, 32, 23);
  const cPages = buildPoseSuperPages(clustered, 32);
  const cQuery = clustered.subarray(5 * 7 * 32, 5 * 7 * 32 + 7).slice();
  cQuery[4] += 0.02;
  const cExact = bruteForceNearestPose(clustered, cQuery, 1.0);
  const cFast = certifiedNearestPose(clustered, cPages, cQuery, 1.0, {adaptive: true});
  assert.equal(cFast.index, cExact.index);
  assert.ok(Math.abs(cFast.distance - cExact.distance) < 1e-12);
  assert.equal(cFast.usedFlatFallback, false);
  assert.ok(cFast.pagesPruned >= 28);

  const uniform = makeUniformPoses(256, 37);
  const uPages = buildPoseSuperPages(uniform, 16);
  const uQuery = uniform.subarray(0, 7).slice();
  uQuery[4] += 0.1;
  const uExact = bruteForceNearestPose(uniform, uQuery, 1.0);
  const uFast = certifiedNearestPose(uniform, uPages, uQuery, 1.0, {adaptive: true});
  assert.equal(uFast.index, uExact.index);
  assert.ok(Math.abs(uFast.distance - uExact.distance) < 1e-12);
});

