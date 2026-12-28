import test from 'node:test';
import assert from 'node:assert/strict';
import {
  quatDistZ2,
  transDist,
  poseDistSE3,
  buildMitmBlocks,
  mitmSearchSE3,
  bruteForceMitmSE3,
  makeClusteredPoseLibrary,
} from './se3-mitm.mjs';
import { compose } from './se3-ops.mjs';

test('mitmSearchSE3 matches brute force exactly on 256x256 clustered libraries (>75% pruned)', () => {
  const A = makeClusteredPoseLibrary(256, 16, 0.02, 101);
  const B = makeClusteredPoseLibrary(256, 16, 0.02, 202);
  const pert = makeClusteredPoseLibrary(1, 1, 0.004, 303)[0];
  // Small perturbation around A[87] * B[193]
  const target = compose(compose(A[87], B[193]), [pert[0], pert[1], pert[2], pert[3], 0.005, -0.004, 0.003]);

  const bf = bruteForceMitmSE3(A, B, target, { wTrans: 0.5 });
  const mt = mitmSearchSE3(A, B, target, { blockSize: 16, wTrans: 0.5 });

  assert.equal(mt.bestA, bf.bestA);
  assert.equal(mt.bestB, bf.bestB);
  assert.ok(Math.abs(mt.bestDist - bf.bestDist) < 1e-12);
  assert.ok(mt.blocksOpened < mt.blocksTotal * 0.25, `Expected >75% pruned, opened ${mt.blocksOpened}/${mt.blocksTotal}`);
  assert.ok(mt.prunedPct > 75);
});

test('mitmSearchSE3 is invariant under Z_2 quaternion sign flips (q ~ -q)', () => {
  const A = makeClusteredPoseLibrary(64, 16, 0.03, 17);
  const B = makeClusteredPoseLibrary(64, 16, 0.03, 29);
  const target = compose(A[19], B[41]);
  const base = mitmSearchSE3(A, B, target, { blockSize: 16, wTrans: 0.5 });

  const negTarget = [-target[0], -target[1], -target[2], -target[3], target[4], target[5], target[6]];
  const resT = mitmSearchSE3(A, B, negTarget, { blockSize: 16, wTrans: 0.5 });
  assert.equal(resT.bestA, base.bestA);
  assert.equal(resT.bestB, base.bestB);
  assert.ok(Math.abs(resT.bestDist - base.bestDist) < 1e-12);

  const Aflip = A.map((p, i) => (i === base.bestA ? [-p[0], -p[1], -p[2], -p[3], p[4], p[5], p[6]] : p));
  const resA = mitmSearchSE3(Aflip, B, target, { blockSize: 16, wTrans: 0.5 });
  assert.equal(resA.bestA, base.bestA);
  assert.equal(resA.bestB, base.bestB);
  assert.ok(Math.abs(resA.bestDist - base.bestDist) < 1e-12);

  const Bflip = B.map((p, i) => (i === base.bestB ? [-p[0], -p[1], -p[2], -p[3], p[4], p[5], p[6]] : p));
  const resB = mitmSearchSE3(A, Bflip, target, { blockSize: 16, wTrans: 0.5 });
  assert.equal(resB.bestA, base.bestA);
  assert.equal(resB.bestB, base.bestB);
  assert.ok(Math.abs(resB.bestDist - base.bestDist) < 1e-12);
});

test('quatDistZ2 and mitmSearchSE3 handle theta=pi antipodal seam cleanly', () => {
  const piPose = [0, 1, 0, 0, 1, -2, 3];
  const negPiPose = [0, -1, 0, 0, 1, -2, 3];
  assert.equal(quatDistZ2(piPose, negPiPose), 0);
  assert.equal(transDist(piPose, negPiPose), 0);
  assert.equal(poseDistSE3(piPose, negPiPose), 0);

  const A = [[1, 0, 0, 0, 0, 0, 0], [0, 1, 0, 0, 1, 0, 0], [0.7071067811865476, 0.7071067811865476, 0, 0, 2, 0, 0]];
  const B = [[1, 0, 0, 0, 0, 0, 0], [0, 0, 1, 0, 0, 1, 0], [0, 0, 0, 1, 0, 0, 1]];
  const target = [0, -1, 0, 0, 1, 0, 0];
  const bf = bruteForceMitmSE3(A, B, target);
  const mt = mitmSearchSE3(A, B, target, { blockSize: 2 });
  assert.equal(mt.bestA, bf.bestA);
  assert.equal(mt.bestB, bf.bestB);
  assert.ok(Math.abs(mt.bestDist - bf.bestDist) < 1e-12);
});

test('mitmSearchSE3 handles wTrans=0, blockSize=1, and rejects invalid arguments', () => {
  const A = makeClusteredPoseLibrary(24, 8, 0.05, 5);
  const B = makeClusteredPoseLibrary(24, 8, 0.05, 9);
  const target = compose(A[11], B[20]);

  const bfRot = bruteForceMitmSE3(A, B, target, { wTrans: 0 });
  const mtRot = mitmSearchSE3(A, B, target, { blockSize: 4, wTrans: 0 });
  assert.equal(mtRot.bestA, bfRot.bestA);
  assert.equal(mtRot.bestB, bfRot.bestB);
  assert.ok(Math.abs(mtRot.bestDist - bfRot.bestDist) < 1e-12);

  const mt1 = mitmSearchSE3(A, B, target, { blockSize: 1, wTrans: 0.5 });
  const bf1 = bruteForceMitmSE3(A, B, target, { wTrans: 0.5 });
  assert.equal(mt1.bestA, bf1.bestA);
  assert.equal(mt1.bestB, bf1.bestB);
  assert.equal(buildMitmBlocks(A, 1).length, 24);

  assert.throws(() => mitmSearchSE3([], B, target), RangeError);
  assert.throws(() => mitmSearchSE3(A, [], target), RangeError);
  assert.throws(() => mitmSearchSE3(A, B, target, { wTrans: -0.1 }), RangeError);
  assert.throws(() => mitmSearchSE3(A, B, target, { blockSize: 0 }), RangeError);
  assert.throws(() => mitmSearchSE3(A, B, [1, 0, 0, 0, NaN, 0, 0]), RangeError);
});
