// S2 exact SE(3) geodesic branch-and-bound nearest-pose search re-export
// + Phase-3 Entropy Auto-Tuner (from bahira/xeno-algebraic-jewels).
import {
  buildPoseSuperPages,
  certifiedNearestPose,
  bruteForceNearestPose,
  geodesicDistViaLog,
} from '../examples/certified-se3-argmax.mjs';

export {
  buildPoseSuperPages,
  certifiedNearestPose,
  bruteForceNearestPose,
  geodesicDistViaLog,
};

// Estimates whether S2 AABB+cone super-pages have sufficient clustering to beat a flat scan.
export function s2EntropyCertificate(pages) {
  if (!Array.isArray(pages) || pages.length === 0) {
    return { avgPageDiag: 0, globalDiag: 0, avgRotRadius: 0, transSpreadRatio: 1, recommendBB: false };
  }
  let gMinX = Infinity, gMinY = Infinity, gMinZ = Infinity;
  let gMaxX = -Infinity, gMaxY = -Infinity, gMaxZ = -Infinity;
  let sumDiag = 0;
  let sumRot = 0;
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    const dx = p.tMax[0] - p.tMin[0];
    const dy = p.tMax[1] - p.tMin[1];
    const dz = p.tMax[2] - p.tMin[2];
    sumDiag += Math.hypot(dx, dy, dz);
    sumRot += p.rotRadius;
    if (p.tMin[0] < gMinX) gMinX = p.tMin[0];
    if (p.tMin[1] < gMinY) gMinY = p.tMin[1];
    if (p.tMin[2] < gMinZ) gMinZ = p.tMin[2];
    if (p.tMax[0] > gMaxX) gMaxX = p.tMax[0];
    if (p.tMax[1] > gMaxY) gMaxY = p.tMax[1];
    if (p.tMax[2] > gMaxZ) gMaxZ = p.tMax[2];
  }
  const avgPageDiag = sumDiag / pages.length;
  const globalDiag = Math.hypot(gMaxX - gMinX, gMaxY - gMinY, gMaxZ - gMinZ);
  const avgRotRadius = sumRot / pages.length;
  const transSpreadRatio = globalDiag > 1e-9 ? avgPageDiag / globalDiag : 1;
  const recommendBB = pages.length >= 4 && transSpreadRatio <= 0.45 && avgRotRadius <= 1.2;
  return { avgPageDiag, globalDiag, avgRotRadius, transSpreadRatio, recommendBB };
}

// Entropy auto-tuned wrapper: skips B&B sorting overhead immediately on unstructured uniform clouds.
export function certifiedNearestPoseAuto(poses, pages, queryPose, rotWeight = 1.0, options = {}) {
  const entropyCert = s2EntropyCertificate(pages);
  if (!entropyCert.recommendBB && options.forceMode !== 'bb') {
    const bf = bruteForceNearestPose(poses, queryPose, rotWeight);
    return {
      ...bf,
      pagesPruned: 0,
      totalPages: pages.length,
      usedFlatFallback: true,
      entropyCert,
    };
  }
  const res = certifiedNearestPose(poses, pages, queryPose, rotWeight, {
    ...options,
    adaptive: options.adaptive !== false,
  });
  return { ...res, entropyCert };
}
