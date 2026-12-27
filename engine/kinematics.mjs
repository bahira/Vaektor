// Reusable SE(3) kinematics: analytic 3D 2-bone IK + batched forward kinematics chain.
import { expBatch } from '../release/index.mjs';
import { compose, quatToTwist, rotateVector } from './se3-ops.mjs';

export { solveArm, elbowAngle, aimQuaternion } from '../examples/ik-elbow.mjs';

function quatFromUnitVectors(from, to) {
  const fx = from[0], fy = from[1], fz = from[2];
  const tx = to[0], ty = to[1], tz = to[2];
  const dot = Math.max(-1, Math.min(1, fx * tx + fy * ty + fz * tz));
  if (dot > 1 - 1e-12) return Float64Array.of(1, 0, 0, 0);
  if (dot < -1 + 1e-12) {
    // 180 deg turn: pick any stable orthogonal axis
    let ax = Math.abs(fx) < 0.9 ? 1 : 0;
    let ay = Math.abs(fx) < 0.9 ? 0 : 1;
    let az = 0;
    const cx = fy * az - fz * ay;
    const cy = fz * ax - fx * az;
    const cz = fx * ay - fy * ax;
    const n = Math.hypot(cx, cy, cz);
    return Float64Array.of(0, cx / n, cy / n, cz / n);
  }
  const cx = fy * tz - fz * ty;
  const cy = fz * tx - fx * tz;
  const cz = fx * ty - fy * tx;
  const w = 1 + dot;
  const n = Math.hypot(w, cx, cy, cz);
  return Float64Array.of(w / n, cx / n, cy / n, cz / n);
}

function quatMul(a, b) {
  const aw = a[0], ax = a[1], ay = a[2], az = a[3];
  const bw = b[0], bx = b[1], by = b[2], bz = b[3];
  return Float64Array.of(
    aw * bw - ax * bx - ay * by - az * bz,
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw
  );
}

function normalize3(v, fallback = [0, 0, 1]) {
  const n = Math.hypot(v[0], v[1], v[2]);
  if (!(n > 1e-12)) return [fallback[0], fallback[1], fallback[2]];
  return [v[0] / n, v[1] / n, v[2] / n];
}

export function solveTwoBoneIK(
  root,
  target,
  l1,
  l2,
  pole = [0, 0, 1],
  restDir = [0, -1, 0]
) {
  if (!(l1 > 0) || !(l2 > 0)) throw new RangeError('Link lengths l1 and l2 must be positive');
  const rUnit = normalize3(restDir, [0, -1, 0]);
  const dx = target[0] - root[0], dy = target[1] - root[1], dz = target[2] - root[2];
  const dRaw = Math.hypot(dx, dy, dz);
  if (!(dRaw > 1e-12)) throw new RangeError('Target coincides with root joint');

  const u = [dx / dRaw, dy / dRaw, dz / dRaw];
  const dMin = Math.abs(l1 - l2) + 1e-9;
  const dMax = l1 + l2 - 1e-9;
  const d = Math.max(dMin, Math.min(dMax, dRaw));
  const clamped = d !== dRaw;

  const cosA = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

  // Orthonormal bend direction in plane containing u and pole
  const proj = pole[0] * u[0] + pole[1] * u[1] + pole[2] * u[2];
  let bx = pole[0] - u[0] * proj;
  let by = pole[1] - u[1] * proj;
  let bz = pole[2] - u[2] * proj;
  const bNorm = Math.hypot(bx, by, bz);
  if (bNorm < 1e-9) {
    // Pick orthogonal fallback if pole is parallel to u
    const ref = Math.abs(u[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
    bx = u[1] * ref[2] - u[2] * ref[1];
    by = u[2] * ref[0] - u[0] * ref[2];
    bz = u[0] * ref[1] - u[1] * ref[0];
    const fn = Math.hypot(bx, by, bz);
    bx /= fn; by /= fn; bz /= fn;
  } else {
    bx /= bNorm; by /= bNorm; bz /= bNorm;
  }

  const dir1 = normalize3([
    u[0] * cosA + bx * sinA,
    u[1] * cosA + by * sinA,
    u[2] * cosA + bz * sinA,
  ]);
  const elbowPoint = [
    root[0] + dir1[0] * l1,
    root[1] + dir1[1] * l1,
    root[2] + dir1[2] * l1,
  ];
  const clampedTarget = [
    root[0] + u[0] * d,
    root[1] + u[1] * d,
    root[2] + u[2] * d,
  ];
  const dir2 = normalize3([
    clampedTarget[0] - elbowPoint[0],
    clampedTarget[1] - elbowPoint[1],
    clampedTarget[2] - elbowPoint[2],
  ]);

  const upperQuat = quatFromUnitVectors(rUnit, dir1);
  const lowerWorldQuat = quatFromUnitVectors(rUnit, dir2);
  const upperInv = [upperQuat[0], -upperQuat[1], -upperQuat[2], -upperQuat[3]];
  const lowerQuat = quatMul(upperInv, lowerWorldQuat);

  const upperPhi = quatToTwist(upperQuat);
  const lowerPhi = quatToTwist(lowerQuat);

  const seg1 = rotateVector(upperQuat, [rUnit[0] * l1, rUnit[1] * l1, rUnit[2] * l1]);
  const seg2 = rotateVector(quatMul(upperQuat, lowerQuat), [rUnit[0] * l2, rUnit[1] * l2, rUnit[2] * l2]);
  const endPoint = [
    root[0] + seg1[0] + seg2[0],
    root[1] + seg1[1] + seg2[1],
    root[2] + seg1[2] + seg2[2],
  ];
  const error = Math.hypot(
    endPoint[0] - clampedTarget[0],
    endPoint[1] - clampedTarget[1],
    endPoint[2] - clampedTarget[2]
  );

  return {
    upperQuat: Array.from(upperQuat),
    lowerQuat: Array.from(lowerQuat),
    upperTwist: [0, 0, 0, upperPhi[0], upperPhi[1], upperPhi[2]],
    lowerTwist: [0, 0, 0, lowerPhi[0], lowerPhi[1], lowerPhi[2]],
    elbowPoint,
    endPoint,
    clamped,
    distance: d,
    error,
  };
}

export function forwardKinematics(bones, twists) {
  const count = bones.length;
  if (count === 0) return [];
  const flatTwists = new Float64Array(count * 6);
  if (twists instanceof Float64Array) {
    if (twists.length < count * 6) throw new RangeError('twists Float64Array too short');
    flatTwists.set(twists.subarray(0, count * 6));
  } else {
    if (!Array.isArray(twists) || twists.length !== count) {
      throw new RangeError('Expected twists array matching bones.length');
    }
    for (let i = 0; i < count; i++) {
      const tw = twists[i];
      if (!tw || tw.length !== 6) throw new RangeError(`Expected 6-element twist at index ${i}`);
      for (let j = 0; j < 6; j++) flatTwists[i * 6 + j] = tw[j];
    }
  }

  const localRaw = new Float64Array(count * 7);
  expBatch(flatTwists, 0, localRaw, 0, count);

  const nameToIdx = new Map();
  for (let i = 0; i < count; i++) nameToIdx.set(bones[i].name, i);

  const worldPoses = new Array(count);
  const localPoses = new Array(count);
  const resolving = new Uint8Array(count);

  function resolve(i) {
    if (worldPoses[i]) return worldPoses[i];
    if (resolving[i]) throw new RangeError(`Cycle detected at bone "${bones[i].name}"`);
    resolving[i] = 1;
    const bone = bones[i];
    const rest = bone.rest || [0, 0, 0];
    const o = i * 7;
    const localPose = Float64Array.of(
      localRaw[o], localRaw[o + 1], localRaw[o + 2], localRaw[o + 3],
      rest[0] + localRaw[o + 4], rest[1] + localRaw[o + 5], rest[2] + localRaw[o + 6]
    );
    localPoses[i] = localPose;
    let pIdx = -1;
    if (typeof bone.parent === 'number') pIdx = bone.parent;
    else if (typeof bone.parent === 'string' && bone.parent.length > 0) {
      if (!nameToIdx.has(bone.parent)) throw new RangeError(`Unknown parent bone "${bone.parent}"`);
      pIdx = nameToIdx.get(bone.parent);
    }
    worldPoses[i] = pIdx >= 0 ? compose(resolve(pIdx), localPose) : localPose;
    resolving[i] = 0;
    return worldPoses[i];
  }

  const out = new Array(count);
  for (let i = 0; i < count; i++) {
    resolve(i);
    out[i] = {
      name: bones[i].name,
      localPose: Array.from(localPoses[i]),
      worldPose: Array.from(worldPoses[i]),
    };
  }
  return out;
}
