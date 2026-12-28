import test from 'node:test';
import assert from 'node:assert/strict';
import {exp} from '../release/index.mjs';
import {bruteForceSearch, makeClusteredLibrary, mitmSearch, mulPose, quatDistZ2} from './se3-mitm.mjs';

test('quatDistZ2 is invariant under q -> -q including theta = pi', () => {
  const p = Array.from(exp(Float64Array.of(0.3, -0.5, 0.2, Math.PI, 0, 0)));
  const negP = [-p[0], -p[1], -p[2], -p[3], p[4], p[5], p[6]];
  assert.ok(quatDistZ2(p, negP) < 1e-15);
});

test('SE(3) MITM matches brute force exactly across tight and noisy libraries', () => {
  for (const sigma of [0.02, 0.08]) {
    const A = makeClusteredLibrary(128, 16, sigma, 11 + Math.round(sigma * 100));
    const B = makeClusteredLibrary(128, 16, sigma, 77 + Math.round(sigma * 100));
    const pert = Array.from(exp(Float64Array.of(0.01, -0.005, 0.003, 0.01, -0.008, 0.004)));
    const target = mulPose(mulPose(A[37], B[99]), pert);
    for (let i = 0; i < 4; i++) target[i] = -target[i]; // flip quaternion sign
    const bf = bruteForceSearch(A, B, target);
    const mt = mitmSearch(A, B, target, {blockSize: 16});
    assert.equal(mt.bestA, bf.bestA);
    assert.equal(mt.bestB, bf.bestB);
    assert.ok(Math.abs(mt.bestDist - bf.bestDist) < 1e-12);
    assert.ok(mt.blocksOpened < mt.blocksTotal);
  }
});
