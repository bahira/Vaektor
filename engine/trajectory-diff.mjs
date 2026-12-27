// #10: Seekable VKP1 Keyframe Trajectory Indexer & Geodesic Trajectory Diff / Drift Analyzer.
import { log } from '../release/index.mjs';
import { relative, canonicalQuat } from './se3-ops.mjs';
import { encodePoses, decodePoses } from './pose-codec.mjs';

function normPose(p) {
  const q = canonicalQuat(p);
  return Float64Array.of(q[0], q[1], q[2], q[3], p[4], p[5], p[6]);
}

// Wraps VKP1 chunks with periodic keyframes for O(1) seek + bounded <= stride delta decode.
export function encodeSeekableVKP1(poses, opts = {}) {
  if (!Array.isArray(poses) || poses.length === 0) {
    throw new RangeError('encodeSeekableVKP1: expected non-empty poses array');
  }
  const stride = Math.max(1, Math.floor(opts.keyframeStride ?? 64));
  const chunks = [];
  let totalBytes = 0;

  for (let start = 0; start < poses.length; start += stride) {
    const end = Math.min(poses.length, start + stride);
    const frameCount = end - start;
    const flat = new Float64Array(frameCount * 7);
    for (let i = 0; i < frameCount; i++) {
      const p = poses[start + i];
      flat.set(p, i * 7);
    }
    const bytes = encodePoses(flat, opts);
    chunks.push({
      startFrame: start,
      frameCount,
      bytes,
    });
    totalBytes += bytes.byteLength;
  }

  return {
    format: 'VKP1-IDX',
    totalFrames: poses.length,
    keyframeStride: stride,
    chunkCount: chunks.length,
    rawBytes: poses.length * 7 * 8,
    encodedBytes: totalBytes,
    ratio: (poses.length * 7 * 8) / Math.max(1, totalBytes),
    chunks,
  };
}

export function seekVKP1Pose(indexBundle, frameIndex) {
  if (!indexBundle || !Array.isArray(indexBundle.chunks)) {
    throw new TypeError('seekVKP1Pose: invalid index bundle');
  }
  const f = Math.floor(frameIndex);
  if (f < 0 || f >= indexBundle.totalFrames) {
    throw new RangeError(`Frame index ${f} out of range [0, ${indexBundle.totalFrames - 1}]`);
  }
  const chunkIdx = Math.floor(f / indexBundle.keyframeStride);
  const chunk = indexBundle.chunks[chunkIdx];
  const localIdx = f - chunk.startFrame;
  const decoded = decodePoses(chunk.bytes);
  return {
    frameIndex: f,
    chunkIndex: chunkIdx,
    decodedChunkFrames: chunk.frameCount,
    pose: decoded.slice(localIdx * 7, localIdx * 7 + 7),
  };
}

// Computes Absolute Trajectory Error (ATE), Relative Pose Error (RPE), and peak drift frame.
export function diffTrajectories(trajA, trajB, opts = {}) {
  if (!Array.isArray(trajA) || !Array.isArray(trajB) || trajA.length !== trajB.length || trajA.length === 0) {
    throw new RangeError('diffTrajectories: expected matching non-empty pose arrays');
  }
  const n = trajA.length;
  const deltaFrames = Math.max(1, Math.floor(opts.rpeDelta ?? 1));
  const perFrame = [];
  let sumTrans2 = 0, maxTrans = 0, peakTransFrame = 0;
  let sumRot2 = 0, maxRotRad = 0, peakRotFrame = 0;

  for (let i = 0; i < n; i++) {
    const a = normPose(trajA[i]);
    const b = normPose(trajB[i]);
    const errPose = relative(a, b);
    const xi = log(errPose);
    const tErr = Math.hypot(b[4] - a[4], b[5] - a[5], b[6] - a[6]);
    const rErr = Math.hypot(xi[3], xi[4], xi[5]);
    sumTrans2 += tErr * tErr;
    sumRot2 += rErr * rErr;
    if (tErr > maxTrans) { maxTrans = tErr; peakTransFrame = i; }
    if (rErr > maxRotRad) { maxRotRad = rErr; peakRotFrame = i; }
    perFrame.push({ frame: i, transError: tErr, rotErrorRad: rErr, rotErrorDeg: (rErr * 180) / Math.PI });
  }

  let rpeCount = 0, rpeTrans2 = 0, rpeRot2 = 0;
  for (let i = 0; i + deltaFrames < n; i++) {
    const relA = relative(normPose(trajA[i]), normPose(trajA[i + deltaFrames]));
    const relB = relative(normPose(trajB[i]), normPose(trajB[i + deltaFrames]));
    const xi = log(relative(relA, relB));
    const tErr = Math.hypot(relB[4] - relA[4], relB[5] - relA[5], relB[6] - relA[6]);
    const rErr = Math.hypot(xi[3], xi[4], xi[5]);
    rpeTrans2 += tErr * tErr;
    rpeRot2 += rErr * rErr;
    rpeCount += 1;
  }

  return {
    frames: n,
    ateTransRms: Math.sqrt(sumTrans2 / n),
    ateTransMax: maxTrans,
    peakTransFrame,
    ateRotRmsRad: Math.sqrt(sumRot2 / n),
    ateRotRmsDeg: (Math.sqrt(sumRot2 / n) * 180) / Math.PI,
    ateRotMaxDeg: (maxRotRad * 180) / Math.PI,
    peakRotFrame,
    rpeDeltaFrames: deltaFrames,
    rpeTransRms: rpeCount > 0 ? Math.sqrt(rpeTrans2 / rpeCount) : 0,
    rpeRotRmsDeg: rpeCount > 0 ? (Math.sqrt(rpeRot2 / rpeCount) * 180) / Math.PI : 0,
    perFrame,
  };
}
