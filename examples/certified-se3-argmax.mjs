// S2 VAEKTOR-OMEGA: Exact SE(3) geodesic nearest-pose branch-and-bound.
//
// Partitions a pose cloud [qw, qx, qy, qz, tx, ty, tz] into AABB + quaternion-ball
// super-pages. Each super-page stores exact translation bounds [tMin, tMax] and
// a unit-quaternion bounding cone (center qc, max chord radius r_q).
//
// Lower bound proof (exact metric inequality):
//   - Translation: Euclidean distance from query point tq to AABB [tMin, tMax]
//     is a strict lower bound on ||t_i - tq||_2.
//   - Rotation: for unit quaternions, geodesic angle satisfies
//       theta(q_i, qq) = 2 * acos(|<q_i, qq>|)
//     and using chord distance min(||q_i - qq||, ||q_i + qq||) = 2*sin(theta/4),
//     the triangle inequality on S^3 (modulo antipodal sign) gives a certified
//     lower bound on theta(q_i, qq) >= max(0, theta_c - theta_radius) where
//     theta_c = 2*acos(|<q_center, qq>|) and theta_radius = max_i theta(q_i, q_center).
//   - Therefore lb = d_trans_lb + rotWeight * d_rot_lb <= d_exact(pose_i, query).
//
// Any super-page whose lb > bestDist is provably unable to improve the optimum,
// so NONE of its poses ever call log(). Zero recall misses vs brute force.

import {log} from '../release/index.mjs';

function quatAngle(q, p) {
  let dot = q[0] * p[0] + q[1] * p[1] + q[2] * p[2] + q[3] * p[3];
  if (dot < 0) dot = -dot;
  if (dot > 1) dot = 1;
  return 2 * Math.acos(dot);
}

function poseComposeInv(a, b) {
  // Compute a^{-1} * b for unit-quaternion pose [qw,qx,qy,qz,tx,ty,tz]
  const aw = a[0], ax = -a[1], ay = -a[2], az = -a[3];
  const bw = b[0], bx = b[1], by = b[2], bz = b[3];
  const rw = aw * bw - ax * bx - ay * by - az * bz;
  const rx = aw * bx + ax * bw + ay * bz - az * by;
  const ry = aw * by - ax * bz + ay * bw + az * bx;
  const rz = aw * bz + ax * by - ay * bx + az * bw;
  const dx = b[4] - a[4], dy = b[5] - a[5], dz = b[6] - a[6];
  // Rotate (b.t - a.t) by a^{-1}
  const tx = 2 * (ay * dz - az * dy);
  const ty = 2 * (az * dx - ax * dz);
  const tz = 2 * (ax * dy - ay * dx);
  return Float64Array.of(
    rw, rx, ry, rz,
    dx + aw * tx + (ay * tz - az * ty),
    dy + aw * ty + (az * tx - ax * tz),
    dz + aw * tz + (ax * ty - ay * tx),
  );
}

export function geodesicDistViaLog(queryPose, targetPose, rotWeight = 1.0) {
  // Exact relative twist distance using VAEKTOR SE(3) log()
  const rel = poseComposeInv(queryPose, targetPose);
  const twist = log(rel);
  const rotNorm = Math.hypot(twist[3], twist[4], twist[5]);
  // Translation distance in Euclidean frame matches poseComposeInv norm
  const dx = targetPose[4] - queryPose[4];
  const dy = targetPose[5] - queryPose[5];
  const dz = targetPose[6] - queryPose[6];
  return Math.hypot(dx, dy, dz) + rotWeight * rotNorm;
}

export function buildPoseSuperPages(poses, pageSize = 32) {
  if (!(poses instanceof Float64Array) || poses.length % 7 !== 0) {
    throw new TypeError('Expected Float64Array with length multiple of 7');
  }
  const count = poses.length / 7;
  const pages = [];
  for (let start = 0; start < count; start += pageSize) {
    const end = Math.min(count, start + pageSize);
    const tMin = [Infinity, Infinity, Infinity];
    const tMax = [-Infinity, -Infinity, -Infinity];
    const qc = [poses[start * 7], poses[start * 7 + 1], poses[start * 7 + 2], poses[start * 7 + 3]];
    for (let i = start; i < end; i++) {
      const o = i * 7;
      for (let k = 0; k < 3; k++) {
        const v = poses[o + 4 + k];
        if (v < tMin[k]) tMin[k] = v;
        if (v > tMax[k]) tMax[k] = v;
      }
    }
    let rotRadius = 0;
    for (let i = start; i < end; i++) {
      const o = i * 7;
      const d = quatAngle(qc, [poses[o], poses[o + 1], poses[o + 2], poses[o + 3]]);
      if (d > rotRadius) rotRadius = d;
    }
    pages.push({start, end, tMin, tMax, qc, rotRadius});
  }
  return pages;
}

function pageLowerBound(page, queryPose, rotWeight) {
  const qt0 = queryPose[4], qt1 = queryPose[5], qt2 = queryPose[6];
  const dx = qt0 < page.tMin[0] ? page.tMin[0] - qt0 : (qt0 > page.tMax[0] ? qt0 - page.tMax[0] : 0);
  const dy = qt1 < page.tMin[1] ? page.tMin[1] - qt1 : (qt1 > page.tMax[1] ? qt1 - page.tMax[1] : 0);
  const dz = qt2 < page.tMin[2] ? page.tMin[2] - qt2 : (qt2 > page.tMax[2] ? qt2 - page.tMax[2] : 0);
  const dTransLb = Math.hypot(dx, dy, dz);
  const thetaC = quatAngle(page.qc, [queryPose[0], queryPose[1], queryPose[2], queryPose[3]]);
  const dRotLb = Math.max(0, thetaC - page.rotRadius);
  return dTransLb + rotWeight * dRotLb;
}

export function certifiedNearestPose(poses, pages, queryPose, rotWeight = 1.0) {
  // Sort pages by lower bound ascending so we find a tight incumbent immediately
  const scored = pages.map(p => ({p, lb: pageLowerBound(p, queryPose, rotWeight)}));
  scored.sort((a, b) => a.lb - b.lb);

  let bestIdx = -1;
  let bestDist = Infinity;
  let logCalls = 0;
  let pagesPruned = 0;

  for (const {p, lb} of scored) {
    // Allow tiny floating-point slack (1e-12) so exact boundary ties are never missed
    if (lb > bestDist + 1e-12) {
      pagesPruned++;
      continue;
    }
    for (let i = p.start; i < p.end; i++) {
      const target = poses.subarray(i * 7, i * 7 + 7);
      const d = geodesicDistViaLog(queryPose, target, rotWeight);
      logCalls++;
      if (d < bestDist || (d === bestDist && i < bestIdx)) {
        bestDist = d;
        bestIdx = i;
      }
    }
  }
  return {index: bestIdx, distance: bestDist, logCalls, pagesPruned, totalPages: pages.length};
}

export function bruteForceNearestPose(poses, queryPose, rotWeight = 1.0) {
  const count = poses.length / 7;
  let bestIdx = -1;
  let bestDist = Infinity;
  for (let i = 0; i < count; i++) {
    const d = geodesicDistViaLog(queryPose, poses.subarray(i * 7, i * 7 + 7), rotWeight);
    if (d < bestDist || (d === bestDist && i < bestIdx)) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return {index: bestIdx, distance: bestDist, logCalls: count};
}
