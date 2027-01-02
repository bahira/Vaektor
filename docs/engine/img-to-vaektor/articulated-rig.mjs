// VÆKTOR RigMesh-3D: Universal Photorealistic Articulated Multi-Part Character System.
// Single Responsibility: adaptive humanoid landmark detection, 20-bone SE(3) DQS skeletal rigging,
// dual-view (Front + Back) PBR atlas synthesis, watertight split-seam 360° manifold construction,
// procedural SE(3) animation clips, and universal GLB / sprite adaptation.
// Zero external dependencies; zero Node built-ins; zero DOM globals.

import { createMesh, computeSmoothNormals, computeTangents, computeMeshBounds } from '../mesh-ops.mjs';
import { createSkeleton, evaluateRig } from '../skeletal-rig.mjs';
import { clamp, imageSourceToRGBA, resampleRGBA, analyzeImage, generatePBRMapsFromImage } from './analyzer.mjs';
import { getHoloStackAccelerator } from './xl-holostack.mjs';
import { computeTomographyField } from './holostack.mjs';

// Supported articulated skeleton archetypes
export const SKELETON_TYPES = Object.freeze([
  'humanoid', 'winged', 'mech', 'quadruped',
]);

// 20-bone humanoid hierarchy matching docs/vaektor-glb.mjs APOSE_BONE_NAMES
export const HUMANOID_BONE_NAMES = Object.freeze([
  'pelvis', 'spine', 'chest', 'neck', 'head',
  'lShoulder', 'lUpperArm', 'lForearm', 'lHand',
  'rShoulder', 'rUpperArm', 'rForearm', 'rHand',
  'lThigh', 'lShin', 'lFoot',
  'rThigh', 'rShin', 'rFoot',
  'backPack',
]);

export const HUMANOID_PARENTS = Object.freeze([
  -1, 0, 1, 2, 3,
  2, 5, 6, 7,
  2, 9, 10, 11,
  0, 13, 14,
  0, 16, 17,
  2,
]);

// Anatomical part groups (humanoid/winged/mech): 0=jointCaps/bg, 1=head, 2=torso, 3=lArm(+X), 4=rArm(-X), 5=lLeg(+X), 6=rLeg(-X), 7=lWing/lPod(+X), 8=rWing/rPod(-X)
export const ARTICULATED_PART_NAMES = Object.freeze([
  'head', 'torso', 'lArm', 'rArm', 'lLeg', 'rLeg',
]);

const BONE_PART_GROUP = Object.freeze([
  2, 2, 2, 1, 1,
  3, 3, 3, 3,
  4, 4, 4, 4,
  5, 5, 5,
  6, 6, 6,
  2,
]);

// 26-bone winged archetype (humanoid 0..19 + 6 articulated wing bones)
export const WINGED_BONE_NAMES = Object.freeze([
  ...HUMANOID_BONE_NAMES,
  'lWingRoot', 'lWingMid', 'lWingTip',
  'rWingRoot', 'rWingMid', 'rWingTip',
]);
export const WINGED_PARENTS = Object.freeze([
  ...HUMANOID_PARENTS,
  2, 20, 21,
  2, 23, 24,
]);
const WINGED_BONE_PART_GROUP = Object.freeze([
  ...BONE_PART_GROUP,
  7, 7, 7,
  8, 8, 8,
]);

// 22-bone mech archetype (humanoid 0..19 + twin elevated shoulder pods)
export const MECH_BONE_NAMES = Object.freeze([
  ...HUMANOID_BONE_NAMES,
  'lPod', 'rPod',
]);
export const MECH_PARENTS = Object.freeze([
  ...HUMANOID_PARENTS,
  2, 2,
]);
const MECH_BONE_PART_GROUP = Object.freeze([
  ...BONE_PART_GROUP,
  7, 8,
]);

// 20-bone quadruped archetype (head faces +Z, paws at Y=-1.0, left=+X after finalize rotation)
// Part groups: 0=jointCaps, 1=head, 2=torso, 3=tail, 4=flLeg, 5=frLeg, 6=blLeg, 7=brLeg
export const QUADRUPED_BONE_NAMES = Object.freeze([
  'pelvis', 'spine', 'chest', 'neck', 'head',
  'tail1', 'tail2', 'tail3',
  'flHip', 'flKnee', 'flPaw',
  'frHip', 'frKnee', 'frPaw',
  'blHip', 'blKnee', 'blPaw',
  'brHip', 'brKnee', 'brPaw',
]);
export const QUADRUPED_PARENTS = Object.freeze([
  -1, 0, 1, 2, 3,
  0, 5, 6,
  2, 8, 9,
  2, 11, 12,
  0, 14, 15,
  0, 17, 18,
]);
const QUADRUPED_BONE_PART_GROUP = Object.freeze([
  2, 2, 2, 1, 1,
  3, 3, 3,
  4, 4, 4,
  5, 5, 5,
  6, 6, 6,
  7, 7, 7,
]);

function spanScale(w, h, srcAspect = null) {
  const aspect = Number.isFinite(srcAspect) && srcAspect > 0 ? srcAspect : (w / Math.max(1, h));
  return aspect >= 1
    ? { halfW: 1.0, halfH: 1.0 / aspect }
    : { halfW: aspect, halfH: 1.0 };
}

function pointToSegmentDistSq(px, py, pz, ax, ay, az, bx, by, bz) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const abLenSq = abx * abx + aby * aby + abz * abz;
  const t = abLenSq > 1e-12 ? clamp((apx * abx + apy * aby + apz * abz) / abLenSq, 0, 1) : 0;
  const dx = apx - abx * t;
  const dy = apy - aby * t;
  const dz = apz - abz * t;
  return dx * dx + dy * dy + dz * dz;
}

function despeckleForeground(mask, w, h, minPixels = 4) {
  const n = w * h;
  const visited = new Uint8Array(n);
  const queue = new Int32Array(n);
  const out = new Uint8Array(mask);
  let largestComp = null;
  let largestLen = 0;

  for (let start = 0; start < n; start++) {
    if (!mask[start] || visited[start]) continue;
    let head = 0, tail = 0;
    visited[start] = 1;
    queue[tail++] = start;
    while (head < tail) {
      const idx = queue[head++];
      const y = (idx / w) | 0;
      const x = idx - y * w;
      if (x > 0 && mask[idx - 1] && !visited[idx - 1]) { visited[idx - 1] = 1; queue[tail++] = idx - 1; }
      if (x + 1 < w && mask[idx + 1] && !visited[idx + 1]) { visited[idx + 1] = 1; queue[tail++] = idx + 1; }
      if (y > 0 && mask[idx - w] && !visited[idx - w]) { visited[idx - w] = 1; queue[tail++] = idx - w; }
      if (y + 1 < h && mask[idx + w] && !visited[idx + w]) { visited[idx + w] = 1; queue[tail++] = idx + w; }
    }
    if (tail > largestLen) {
      largestLen = tail;
      largestComp = queue.slice(0, tail);
    }
    if (tail < minPixels) {
      for (let k = 0; k < tail; k++) out[queue[k]] = 0;
    }
  }
  let any = 0;
  for (let i = 0; i < n; i++) if (out[i]) { any = 1; break; }
  if (!any && largestComp) {
    for (let k = 0; k < largestComp.length; k++) out[largestComp[k]] = 1;
  }
  return out;
}

// Collect merged horizontal foreground runs for row y (merges small intra-finger gaps)
function rowRuns(mask, w, y, maxGap) {
  const row = y * w;
  const runs = [];
  let x = 0;
  while (x < w) {
    while (x < w && !mask[row + x]) x++;
    if (x >= w) break;
    const x0 = x;
    while (x < w && mask[row + x]) x++;
    const x1 = x - 1;
    if (runs.length > 0 && x0 - runs[runs.length - 1][1] <= maxGap) {
      runs[runs.length - 1][1] = x1;
    } else {
      runs.push([x0, x1]);
    }
  }
  return runs;
}

function buildRigFromArchetype(boneNames, boneParents, bonePartGroup, skeletonType, worldPts, segEnds, sigmas, landmarks = null, partMap = null) {
  const n = boneNames.length;
  const bones = new Array(n);
  const restWorld = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const p = boneParents[i];
    const wp = worldPts[i];
    restWorld[i * 3] = wp[0];
    restWorld[i * 3 + 1] = wp[1];
    restWorld[i * 3 + 2] = wp[2];
    const tx = p < 0 ? wp[0] : wp[0] - worldPts[p][0];
    const ty = p < 0 ? wp[1] : wp[1] - worldPts[p][1];
    const tz = p < 0 ? wp[2] : wp[2] - worldPts[p][2];
    bones[i] = {
      name: boneNames[i],
      parent: p,
      restPose: [1, 0, 0, 0, tx, ty, tz],
    };
  }
  const skeleton = createSkeleton(bones);
  const boneSegments = new Array(n);
  for (let i = 0; i < n; i++) {
    boneSegments[i] = {
      name: boneNames[i],
      parent: boneParents[i],
      start: worldPts[i].slice(),
      end: segEnds[i].slice(),
      sigma: sigmas[i],
      partGroup: bonePartGroup[i],
    };
  }
  return {
    skeletonType,
    boneCount: n,
    boneNames: boneNames.slice(),
    parents: new Int32Array(boneParents),
    bonePartGroup: new Uint8Array(bonePartGroup),
    restBonePos: restWorld,
    skeleton,
    boneSegments,
    landmarks,
    partMap,
  };
}

function buildRigFromWorldPoints(worldPts, segEnds, sigmas, landmarks = null, partMap = null) {
  return buildRigFromArchetype(
    HUMANOID_BONE_NAMES,
    HUMANOID_PARENTS,
    BONE_PART_GROUP,
    'humanoid',
    worldPts,
    segEnds,
    sigmas,
    landmarks,
    partMap,
  );
}

/**
 * Adaptive anatomical landmark detection & 20-bone SE(3) skeleton fitting
 * from any humanoid A-pose / T-pose foreground mask.
 */
export function detectHumanoidLandmarks(mask, w, h, opts = {}) {
  const { halfW, halfH } = spanScale(w, h, opts.srcAspect);
  const xAt = (px) => ((w > 1 ? px / (w - 1) : 0.5) - 0.5) * 2 * halfW;
  const yAt = (py) => (0.5 - (h > 1 ? py / (h - 1) : 0.5)) * 2 * halfH;

  let yTop = h, yBot = -1, xMin = w, xMax = -1;
  let sumX = 0, cnt = 0;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (!mask[row + x]) continue;
      if (y < yTop) yTop = y;
      if (y > yBot) yBot = y;
      if (x < xMin) xMin = x;
      if (x > xMax) xMax = x;
      sumX += x;
      cnt++;
    }
  }
  if (cnt === 0 || yBot <= yTop) {
    yTop = 0; yBot = h - 1; xMin = 0; xMax = w - 1; sumX = (w - 1) * 0.5; cnt = 1;
  }

  const fgH = Math.max(4, yBot - yTop);
  const fgW = Math.max(4, xMax - xMin);
  // Centerline computed from head + torso core (robust against asymmetric props)
  let coreSumX = 0, coreCnt = 0;
  const yCore0 = yTop + Math.round(fgH * 0.04);
  const yCore1 = yTop + Math.round(fgH * 0.48);
  for (let y = yCore0; y <= yCore1; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (mask[row + x]) { coreSumX += x; coreCnt++; }
    }
  }
  const cxPx = coreCnt > 0 ? coreSumX / coreCnt : sumX / cnt;
  const maxGap = Math.max(2, Math.round(w * 0.032));

  const rowInfo = new Array(h);
  const rowInfoRaw = new Array(h);
  for (let y = yTop; y <= yBot; y++) {
    rowInfo[y] = rowRuns(mask, w, y, maxGap);
    rowInfoRaw[y] = rowRuns(mask, w, y, 0);
  }

  // 1. Neck Y: scan [0.05, 0.38] tracking running peak width of the central run.
  //    Pick the FIRST narrowest valley (<= 0.78 * peakW) before widening again for the shoulders.
  //    Works on BOTH normal humanoids (stops at neck above shoulders!) AND tall wizard hats (skips cone & stops under brim!).
  //    Long shoulder-length hair (no sharp pinch until waist) is distinguished from conical hats via crownW / brimW ratio.
  const getCenterRunW = (y) => {
    const runs = rowInfo[y];
    if (!runs || runs.length === 0) return Infinity;
    const center = runs.reduce((best, r) => {
      const dm = Math.abs((r[0] + r[1]) * 0.5 - cxPx);
      return dm < best.dm ? { r, dm } : best;
    }, { r: runs[0], dm: Infinity }).r;
    return center[1] - center[0] + 1;
  };
  let neckY = yTop + Math.round(fgH * 0.16);
  let neckMinW = Infinity;
  let runningPeakW = 0;
  let inValley = false;
  let valleyMinW = Infinity;
  let valleyMinY = neckY;
  const crownW = getCenterRunW(yTop + Math.round(fgH * 0.06));
  const scanStart = yTop + Math.round(fgH * 0.05);
  const scanEnd = Math.min(yBot, yTop + Math.round(fgH * 0.38));
  for (let y = scanStart; y <= scanEnd; y++) {
    const rw = getCenterRunW(y);
    if (!Number.isFinite(rw)) continue;
    if (!inValley) {
      if (rw > runningPeakW) {
        runningPeakW = rw;
      } else if (runningPeakW >= 4 && y >= yTop + Math.round(fgH * 0.145) && rw <= runningPeakW * 0.78) {
        inValley = true;
        valleyMinW = rw;
        valleyMinY = y;
      }
    } else {
      if (rw < valleyMinW) {
        valleyMinW = rw;
        valleyMinY = y;
      } else if (rw >= valleyMinW * 1.22) {
        break;
      }
    }
  }
  const isPointyHat = Number.isFinite(crownW) && runningPeakW > 0
    && crownW < runningPeakW * 0.30
    && valleyMinW <= runningPeakW * 0.52;
  if (inValley && (valleyMinY - yTop <= fgH * 0.24 || isPointyHat)) {
    neckY = valleyMinY;
    neckMinW = valleyMinW;
  } else {
    // Normal head / long shoulder-length hair without a sharp pinch before y=0.24: stay strictly in neck band [0.13, 0.22]
    let bestY = yTop + Math.round(fgH * 0.18);
    let bestW = Infinity;
    for (let y = yTop + Math.round(fgH * 0.13); y <= Math.min(yBot, yTop + Math.round(fgH * 0.22)); y++) {
      const rw = getCenterRunW(y);
      if (rw < bestW) { bestW = rw; bestY = y; }
    }
    neckY = bestY;
    neckMinW = bestW;
  }
  // Keep non-hat neck cut cleanly below the chin inside the neck/collar band
  if (!isPointyHat) {
    const minNeckY = yTop + Math.round(fgH * 0.162);
    if (neckY < minNeckY) neckY = Math.min(yBot, minNeckY);
  }

  // 2. Shoulder Y: where torso/deltoid width swells past 1.45x neck width below neckY
  let shoulderY = Math.min(yBot, neckY + Math.round(fgH * 0.04));
  let shoulderHalfW = fgW * 0.24;
  const neckW = Number.isFinite(neckMinW) && neckMinW > 0 ? neckMinW : fgW * 0.16;
  for (let y = neckY; y <= Math.min(yBot, neckY + Math.round(fgH * 0.14)); y++) {
    const runs = rowInfo[y];
    if (!runs || runs.length === 0) continue;
    const span = runs[runs.length - 1][1] - runs[0][0] + 1;
    if (span >= neckW * 1.45) {
      shoulderY = Math.min(yBot, y + Math.round(fgH * 0.025));
      // Guard against T-pose wingspans inflating shoulderHalfW past the deltoid cap
      const maxSh = span > fgW * 0.65 ? fgW * 0.24 : fgW * 0.27;
      const factor = span > fgW * 0.65 ? 0.24 : 0.34;
      shoulderHalfW = clamp(span * factor, neckW * 0.9, Math.max(neckW * 0.9, maxSh));
      break;
    }
  }

  // 3. Armpit Y: first row in [shoulderY+2 .. 0.54] where 3 distinct runs appear (rArm, torso, lArm)
  let armpitY = Math.min(yBot, Math.max(shoulderY + 2, yTop + Math.round(fgH * 0.32)));
  let torsoHalfW = shoulderHalfW * 0.62;
  let foundArmpit = false;
  for (let y = Math.max(shoulderY + 2, yTop + Math.round(fgH * 0.24)); y <= Math.min(yBot, yTop + Math.round(fgH * 0.54)); y++) {
    const runs = rowInfo[y];
    if (runs && runs.length >= 3) {
      const mid = runs.reduce((best, r) => {
        const d = Math.abs((r[0] + r[1]) * 0.5 - cxPx);
        return d < best.d ? { r, d } : best;
      }, { r: runs[1], d: Infinity }).r;
      if (mid[0] <= cxPx && mid[1] >= cxPx) {
        armpitY = y;
        torsoHalfW = (mid[1] - mid[0] + 1) * 0.5;
        foundArmpit = true;
        break;
      }
    }
  }

  // Helper: find genuine central inner-thigh gap (at least 1 background px, flanking runs >= 2px, centered near cxPx)
  const hasCentralLegGap = (runs) => {
    if (!runs || runs.length < 2) return false;
    let bestMidDist = Infinity;
    for (let i = 0; i < runs.length - 1; i++) {
      const leftRun = runs[i];
      const rightRun = runs[i + 1];
      const gapL = leftRun[1];
      const gapR = rightRun[0];
      if (gapR - gapL < 2) continue; // gapR - gapL === 1 means adjacent fg pixels (no gap!)
      if (leftRun[1] - leftRun[0] + 1 < 2 || rightRun[1] - rightRun[0] + 1 < 2) continue;
      const gapMid = (gapL + gapR) * 0.5;
      const d = Math.abs(gapMid - cxPx);
      if (d < fgW * 0.11 && d < bestMidDist) bestMidDist = d;
    }
    return bestMidDist < fgW * 0.11;
  };

  // 4. Crotch Y: highest row in [0.42, 0.56] with persistent unmerged central gap between thighs
  let crotchY = yTop + Math.round(fgH * 0.50);
  const crotchSearchStart = yTop + Math.round(fgH * 0.42);
  const crotchSearchEnd = Math.min(yBot, yTop + Math.round(fgH * 0.56));
  for (let y = crotchSearchStart; y <= crotchSearchEnd; y++) {
    if (hasCentralLegGap(rowInfoRaw[y]) && (y + 1 > yBot || hasCentralLegGap(rowInfoRaw[y + 1]))) {
      crotchY = y;
      break;
    }
  }
  // Fallback: widen search slightly downward only if tight band found nothing (e.g. long coat/robe)
  if (crotchY === yTop + Math.round(fgH * 0.50) && !hasCentralLegGap(rowInfoRaw[crotchY])) {
    for (let y = crotchSearchEnd + 1; y <= Math.min(yBot, yTop + Math.round(fgH * 0.62)); y++) {
      if (hasCentralLegGap(rowInfoRaw[y]) && (y + 1 > yBot || hasCentralLegGap(rowInfoRaw[y + 1]))) {
        crotchY = y;
        break;
      }
    }
  }

  const hipY = Math.max(armpitY + 2, crotchY - Math.round(fgH * 0.065));
  const hipOuterHalfW = Math.max(torsoHalfW * 0.96, fgW * 0.15);

  // 5. Build per-pixel anatomical partMap (0=bg, 1=head, 2=torso, 3=lArm(+X), 4=rArm(-X), 5=lLeg(+X), 6=rLeg(-X))
  const partMap = new Uint8Array(w * h);
  const armTrack = { l: [], r: [] }; // [y, cx]
  const legTrack = { l: [], r: [] }; // [y, cx]

  for (let y = yTop; y <= yBot; y++) {
    const row = y * w;
    const runs = rowInfo[y] || [];
    const yRel = (y - yTop) / fgH;

    if (y <= neckY) {
      for (let x = 0; x < w; x++) if (mask[row + x]) partMap[row + x] = 1;
      continue;
    }

    if (y < armpitY) {
      // Diagonal shoulder boundary separates deltoid caps cleanly from central chest/collar
      const t = clamp((y - shoulderY) / Math.max(1, armpitY - shoulderY), 0, 1);
      const cutHalf = Math.max(torsoHalfW * 0.92, (shoulderHalfW * 0.72) * (1 - t) + torsoHalfW * 1.03 * t);
      const shoulderBand = Math.max(neckY + 1, shoulderY - Math.round(fgH * 0.04));
      for (let x = 0; x < w; x++) {
        if (!mask[row + x]) continue;
        const dx = x - cxPx;
        if (y >= shoulderBand && Math.abs(dx) > cutHalf) {
          partMap[row + x] = dx > 0 ? 3 : 4;
        } else {
          partMap[row + x] = 2;
        }
      }
      if (runs.length >= 1) {
        const rightMost = runs[runs.length - 1];
        const leftMost = runs[0];
        if (rightMost[1] - cxPx > cutHalf + 1) {
          armTrack.l.push([y, Math.max(cxPx + cutHalf, (Math.max(rightMost[0], cxPx + cutHalf) + rightMost[1]) * 0.5)]);
        }
        if (cxPx - leftMost[0] > cutHalf + 1) {
          armTrack.r.push([y, Math.min(cxPx - cutHalf, (leftMost[0] + Math.min(leftMost[1], cxPx - cutHalf)) * 0.5)]);
        }
      }
      continue;
    }

    if (y < crotchY) {
      const hasSplitArms = runs.length >= 3;
      const inHipV = y >= hipY;
      const tHip = inHipV ? clamp((y - hipY) / Math.max(1, crotchY - hipY), 0, 1) : 0;
      const vHalfW = hipOuterHalfW * (1 - tHip);
      const centerRun = runs.reduce((best, r) => {
        const d = Math.abs((r[0] + r[1]) * 0.5 - cxPx);
        return d < best.d ? { r, d } : best;
      }, { r: runs[0], d: Infinity }).r;

      for (const r of runs) {
        if (hasSplitArms && r !== centerRun) {
          const label = (r[0] + r[1]) * 0.5 > cxPx ? 3 : 4;
          for (let x = r[0]; x <= r[1]; x++) if (mask[row + x]) partMap[row + x] = label;
          if (label === 3) armTrack.l.push([y, (r[0] + r[1]) * 0.5]);
          else armTrack.r.push([y, (r[0] + r[1]) * 0.5]);
          continue;
        }
        for (let x = r[0]; x <= r[1]; x++) {
          if (!mask[row + x]) continue;
          const dx = x - cxPx;
          if (!hasSplitArms && Math.abs(dx) > torsoHalfW * 1.15) {
            partMap[row + x] = dx > 0 ? 3 : 4;
          } else if (inHipV && Math.abs(dx) > vHalfW) {
            // Upward-outward V-shaped inguinal hip cut assigns upper thighs to lLeg/rLeg
            partMap[row + x] = dx >= 0 ? 5 : 6;
          } else {
            partMap[row + x] = 2;
          }
        }
      }
      if (!hasSplitArms) {
        let la = 0, lac = 0, ra = 0, rac = 0;
        for (let x = 0; x < w; x++) {
          if (partMap[row + x] === 3) { la += x; lac++; }
          else if (partMap[row + x] === 4) { ra += x; rac++; }
        }
        if (lac > 0) armTrack.l.push([y, la / lac]);
        if (rac > 0) armTrack.r.push([y, ra / rac]);
      }
      if (inHipV) {
        let lx = 0, lc = 0, rx = 0, rc = 0;
        for (let x = 0; x < w; x++) {
          if (partMap[row + x] === 5) { lx += x; lc++; }
          else if (partMap[row + x] === 6) { rx += x; rc++; }
        }
        if (lc > 0) legTrack.l.push([y, lx / lc]);
        if (rc > 0) legTrack.r.push([y, rx / rc]);
      }
      continue;
    }

    // Lower body: legs below crotchY, plus hanging forearms/hands outside torso/hip span
    const armCutX = Math.max(torsoHalfW * 1.18, fgW * 0.24);
    const centerLegRun = runs.reduce((best, r) => {
      const d = Math.abs((r[0] + r[1]) * 0.5 - cxPx);
      return d < best.d ? { r, d } : best;
    }, { r: null, d: Infinity }).r;
    for (const r of runs) {
      const mid = (r[0] + r[1]) * 0.5;
      // Only separate runs detached from the central skirt/leg silhouette can be hanging arms/hands
      const isOuterArmRun = yRel < 0.72 && r !== centerLegRun && Math.abs(mid - cxPx) > armCutX;
      if (isOuterArmRun) {
        const lbl = mid > cxPx ? 3 : 4;
        for (let x = r[0]; x <= r[1]; x++) if (mask[row + x]) partMap[row + x] = lbl;
        if (lbl === 3) armTrack.l.push([y, mid]);
        else armTrack.r.push([y, mid]);
      } else {
        for (let x = r[0]; x <= r[1]; x++) {
          if (!mask[row + x]) continue;
          partMap[row + x] = x >= cxPx ? 5 : 6;
        }
      }
    }
    let lx = 0, lc = 0, rx = 0, rc = 0;
    for (let x = 0; x < w; x++) {
      if (partMap[row + x] === 5) { lx += x; lc++; }
      else if (partMap[row + x] === 6) { rx += x; rc++; }
    }
    if (lc > 0) legTrack.l.push([y, lx / lc]);
    if (rc > 0) legTrack.r.push([y, rx / rc]);
  }

  // Post-pass: any pixel in outer arm zone whose neighbor above/side is arm (3/4) inherits arm label
  for (let pass = 0; pass < 3; pass++) {
    for (let y = armpitY + 1; y <= yBot; y++) {
      const yRel = (y - yTop) / fgH;
      if (yRel > 0.74) break;
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const i = row + x;
        const p = partMap[i];
        if (p !== 5 && p !== 6 && p !== 2) continue;
        const dx = x - cxPx;
        if (Math.abs(dx) < Math.max(torsoHalfW * 1.08, fgW * 0.21)) continue;
        const up = partMap[i - w], upL = partMap[i - w - 1], upR = partMap[i - w + 1];
        const sideL = partMap[i - 1], sideR = partMap[i + 1];
        const target = dx > 0 ? 3 : 4;
        if (up === target || upL === target || upR === target || sideL === target || sideR === target) {
          partMap[i] = target;
        }
      }
    }
  }

  const sampleTrack = (track, yRelTarget, fallbackX) => {
    const ty = yTop + yRelTarget * fgH;
    if (!track.length) return [fallbackX, ty];
    let best = track[0], bd = Infinity;
    for (const p of track) {
      const d = Math.abs(p[0] - ty);
      if (d < bd) { bd = d; best = p; }
    }
    if (bd > fgH * 0.10) return [fallbackX, ty];
    return [best[1], ty];
  };

  const trackEnd = (track, fallbackX, fallbackYRel) => {
    if (!track.length) return [fallbackX, yTop + fallbackYRel * fgH];
    const tail = track.slice(Math.max(0, track.length - Math.max(2, Math.round(track.length * 0.12))));
    let sx = 0, sy = 0;
    for (const p of tail) { sx += p[1]; sy += p[0]; }
    return [sx / tail.length, sy / tail.length];
  };

  const toW = (px, py, z = 0) => [xAt(px), yAt(py), z];
  const worldH = Math.max(0.2, yAt(yTop) - yAt(yBot));
  const neckRel = (neckY - yTop) / fgH;
  const shoulderRel = (shoulderY - yTop) / fgH;
  const armpitRel = (armpitY - yTop) / fgH;
  const crotchRel = (crotchY - yTop) / fgH;
  // Place hip joints above crotchY inside the inguinal socket so full upper thighs swing cleanly
  const hipLo = Math.min(shoulderRel + 0.14, crotchRel - 0.025);
  const hipRel = clamp(Math.min(crotchRel - 0.032, (hipY - yTop) / fgH + 0.025), hipLo, crotchRel - 0.015);
  const pelvisRel = clamp(hipRel - 0.025, 0.38, 0.54);
  const spineRel = pelvisRel - (pelvisRel - shoulderRel) * 0.36;
  const chestRel = pelvisRel - (pelvisRel - shoulderRel) * 0.72;
  const headRel = neckRel * 0.52;

  const lHandEnd = trackEnd(armTrack.l, cxPx + fgW * 0.42, 0.52);
  const rHandEnd = trackEnd(armTrack.r, cxPx - fgW * 0.42, 0.52);
  const lShPx = cxPx + Math.max(fgW * 0.14, shoulderHalfW * 0.88);
  const rShPx = cxPx - Math.max(fgW * 0.14, shoulderHalfW * 0.88);
  const lElb = sampleTrack(armTrack.l, shoulderRel + ((lHandEnd[1] - yTop) / fgH - shoulderRel) * 0.44, (lShPx + lHandEnd[0]) * 0.5);
  const rElb = sampleTrack(armTrack.r, shoulderRel + ((rHandEnd[1] - yTop) / fgH - shoulderRel) * 0.44, (rShPx + rHandEnd[0]) * 0.5);
  const lWr = sampleTrack(armTrack.l, shoulderRel + ((lHandEnd[1] - yTop) / fgH - shoulderRel) * 0.80, lShPx * 0.25 + lHandEnd[0] * 0.75);
  const rWr = sampleTrack(armTrack.r, shoulderRel + ((rHandEnd[1] - yTop) / fgH - shoulderRel) * 0.80, rShPx * 0.25 + rHandEnd[0] * 0.75);

  const lHip = sampleTrack(legTrack.l, hipRel, cxPx + fgW * 0.10);
  const rHip = sampleTrack(legTrack.r, hipRel, cxPx - fgW * 0.10);
  const lKnee = sampleTrack(legTrack.l, hipRel + (0.93 - hipRel) * 0.48, cxPx + fgW * 0.12);
  const rKnee = sampleTrack(legTrack.r, hipRel + (0.93 - hipRel) * 0.48, cxPx - fgW * 0.12);
  const lAnk = sampleTrack(legTrack.l, 0.93, cxPx + fgW * 0.13);
  const rAnk = sampleTrack(legTrack.r, 0.93, cxPx - fgW * 0.13);

  const cx = xAt(cxPx);
  const backZ = -worldH * 0.11;

  const worldPts = [
    toW(cxPx, yTop + pelvisRel * fgH, 0),                         // 0: pelvis
    toW(cxPx, yTop + spineRel * fgH, 0),                          // 1: spine
    toW(cxPx, yTop + chestRel * fgH, 0),                          // 2: chest
    toW(cxPx, neckY, 0),                                          // 3: neck
    toW(cxPx, yTop + headRel * fgH, 0),                           // 4: head
    toW(cxPx + (lShPx - cxPx) * 0.50, shoulderY - fgH * 0.02, 0), // 5: lShoulder
    toW(lShPx, shoulderY + fgH * 0.015, 0),                       // 6: lUpperArm
    toW(lElb[0], lElb[1], 0),                                     // 7: lForearm
    toW(lWr[0], lWr[1], 0),                                       // 8: lHand
    toW(cxPx + (rShPx - cxPx) * 0.50, shoulderY - fgH * 0.02, 0), // 9: rShoulder
    toW(rShPx, shoulderY + fgH * 0.015, 0),                       // 10: rUpperArm
    toW(rElb[0], rElb[1], 0),                                     // 11: rForearm
    toW(rWr[0], rWr[1], 0),                                       // 12: rHand
    toW(lHip[0], lHip[1], 0),                                     // 13: lThigh
    toW(lKnee[0], lKnee[1], 0),                                   // 14: lShin
    toW(lAnk[0], lAnk[1], worldH * 0.018),                        // 15: lFoot
    toW(rHip[0], rHip[1], 0),                                     // 16: rThigh
    toW(rKnee[0], rKnee[1], 0),                                   // 17: rShin
    toW(rAnk[0], rAnk[1], worldH * 0.018),                        // 18: rFoot
    toW(cxPx, yTop + chestRel * fgH, backZ),                      // 19: backPack
  ];

  const segEnds = [
    worldPts[1].slice(),
    worldPts[2].slice(),
    worldPts[3].slice(),
    worldPts[4].slice(),
    toW(cxPx, yTop + 0.01 * fgH, 0),
    worldPts[6].slice(),
    worldPts[7].slice(),
    worldPts[8].slice(),
    toW(lHandEnd[0], lHandEnd[1], 0),
    worldPts[10].slice(),
    worldPts[11].slice(),
    worldPts[12].slice(),
    toW(rHandEnd[0], rHandEnd[1], 0),
    worldPts[14].slice(),
    worldPts[15].slice(),
    toW(lAnk[0], yBot, worldH * 0.06),
    worldPts[17].slice(),
    worldPts[18].slice(),
    toW(rAnk[0], yBot, worldH * 0.06),
    toW(cxPx, yTop + (chestRel + 0.14) * fgH, backZ - worldH * 0.04),
  ];

  const sigmas = [
    0.095, 0.095, 0.105, 0.065, 0.11,
    0.075, 0.075, 0.068, 0.062,
    0.075, 0.075, 0.068, 0.062,
    0.088, 0.080, 0.072,
    0.088, 0.080, 0.072,
    0.075,
  ].map((s) => s * worldH);

  const landmarks = {
    worldH,
    cx,
    foundArmpit,
    crownY: yTop / Math.max(1, h - 1),
    neckY: neckY / Math.max(1, h - 1),
    shoulderY: shoulderY / Math.max(1, h - 1),
    armpitY: armpitY / Math.max(1, h - 1),
    hipY: hipY / Math.max(1, h - 1),
    crotchY: crotchY / Math.max(1, h - 1),
    feetY: yBot / Math.max(1, h - 1),
    neckRel,
    shoulderRel,
    armpitRel,
    hipRel,
    crotchRel,
    bbox: { xMin, yTop, xMax, yBot, w: fgW, h: fgH },
  };

  const rig = buildRigFromWorldPoints(worldPts, segEnds, sigmas, landmarks, partMap);
  return { rig, partMap, landmarks };
}

/**
 * Compute foreground bounding box for a binary mask.
 */
function maskBBox(mask, w, h) {
  let xMin = w, yTop = h, xMax = 0, yBot = 0, count = 0;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (!mask[row + x]) continue;
      count++;
      if (x < xMin) xMin = x;
      if (x > xMax) xMax = x;
      if (y < yTop) yTop = y;
      if (y > yBot) yBot = y;
    }
  }
  if (!count) return { xMin: 0, yTop: 0, xMax: w - 1, yBot: h - 1, fgW: w, fgH: h, count: 0 };
  return { xMin, yTop, xMax, yBot, fgW: Math.max(1, xMax - xMin), fgH: Math.max(1, yBot - yTop), count };
}

/**
 * Detect winged seraph/valkyrie landmarks (26 bones, 8 parts: +lWing(7), +rWing(8)).
 * Carves wide upper-lateral wings out before running humanoid detection on the core body.
 */
function detectWingedLandmarks(mask, w, h, opts = {}) {
  const { halfW, halfH } = spanScale(w, h, opts.srcAspect);
  const xAt = (x) => ((w > 1 ? x / (w - 1) : 0.5) - 0.5) * 2 * halfW;
  const yAt = (y) => (0.5 - (h > 1 ? y / (h - 1) : 0.5)) * 2 * halfH;
  const toW = (px, py, z = 0) => [xAt(px), yAt(py), z];

  const bb = maskBBox(mask, w, h);
  // Estimate midline from lower body (legs/hips) which are unaffected by wide wings
  let cxSum = 0, cxCnt = 0;
  const midY0 = bb.yTop + Math.round(bb.fgH * 0.45);
  const midY1 = bb.yTop + Math.round(bb.fgH * 0.90);
  for (let y = midY0; y <= midY1; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) if (mask[row + x]) { cxSum += x; cxCnt++; }
  }
  const cxPx = cxCnt > 0 ? cxSum / cxCnt : (bb.xMin + bb.xMax) * 0.5;

  // Estimate body half-span from leg/hip zone (widest point of legs+arms ~0.22..0.32*fgH)
  let bodyMaxDx = 0;
  for (let y = bb.yTop + Math.round(bb.fgH * 0.56); y <= bb.yBot; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (!mask[row + x]) continue;
      const adx = Math.abs(x - cxPx);
      if (adx > bodyMaxDx) bodyMaxDx = adx;
    }
  }
  // Estimate head/torso shoulder outer edge cleanly around the middle band
  const shoulderWingCut = Math.max(bb.fgH * 0.105, Math.min(bb.fgW * 0.14, bodyMaxDx * 0.62));
  const armClearY = bb.yTop + Math.round(bb.fgH * 0.39);
  const bodyOnly = new Uint8Array(mask);
  const wingMask = new Uint8Array(w * h);

  // Separate wings above armClearY and strictly outside the central torso/head cylinder
  for (let y = bb.yTop; y <= armClearY; y++) {
    const yRel = (y - bb.yTop) / bb.fgH;
    const row = y * w;
    // Allow slightly narrower inner cut near upper wingtips (above head crown)
    const innerCut = yRel < 0.22 ? shoulderWingCut * 0.72 : (yRel < 0.31 ? shoulderWingCut * 0.96 : shoulderWingCut * 1.15);
    for (let x = 0; x < w; x++) {
      const i = row + x;
      if (!mask[i]) continue;
      const dx = x - cxPx;
      if (Math.abs(dx) > innerCut) {
        wingMask[i] = dx > 0 ? 7 : 8;
        bodyOnly[i] = 0;
      }
    }
  }
  // Also strip any tiny disconnected feather tips just below armClearY
  const despBody = despeckleForeground(bodyOnly, w, h, Math.max(4, Math.round(bb.fgH * 0.25)));
  for (let i = 0; i < w * h; i++) {
    if (mask[i] && !despBody[i] && !wingMask[i]) {
      wingMask[i] = (i % w) > cxPx ? 7 : 8;
    }
  }

  const base = detectHumanoidLandmarks(despBody, w, h, opts);
  const partMap = new Uint8Array(base.partMap);
  for (let i = 0; i < w * h; i++) {
    if (wingMask[i]) partMap[i] = wingMask[i];
  }

  const worldH = base.landmarks.worldH;
  const rp = base.rig.restBonePos;
  const backZ = -worldH * 0.055;

  // Compute wing root/mid/tip anchors from actual wing pixels
  const computeWingChain = (grp, sideSign) => {
    let minDx = Infinity, maxDx = -Infinity;
    let tipX = cxPx + sideSign * bb.fgW * 0.44, tipY = bb.yTop + bb.fgH * 0.12;
    let rootX = cxPx + sideSign * shoulderWingCut, rootY = bb.yTop + bb.fgH * 0.28;
    let midSx = 0, midSy = 0, midC = 0;
    const midTarget = bb.fgW * 0.28;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        if (partMap[row + x] !== grp) continue;
        const adx = (x - cxPx) * sideSign;
        if (adx < minDx) { minDx = adx; rootX = x; rootY = y; }
        if (adx > maxDx) { maxDx = adx; tipX = x; tipY = y; }
        if (Math.abs(adx - midTarget) < bb.fgW * 0.08) { midSx += x; midSy += y; midC++; }
      }
    }
    const chestY = rp[7];
    const rootW = toW(cxPx + sideSign * Math.max(shoulderWingCut * 0.86, Math.abs(rootX - cxPx) * 0.92), rootY, backZ);
    // Clamp wing root vertically near upper chest/backPack
    rootW[1] = chestY + worldH * 0.03;
    const midW = midC > 0
      ? toW(midSx / midC, midSy / midC, backZ - worldH * 0.025)
      : toW(cxPx + sideSign * bb.fgW * 0.28, bb.yTop + bb.fgH * 0.20, backZ - worldH * 0.025);
    const tipW = toW(tipX, tipY, backZ - worldH * 0.05);
    return [rootW, midW, tipW];
  };

  const [lW0, lW1, lW2] = computeWingChain(7, 1);
  const [rW0, rW1, rW2] = computeWingChain(8, -1);

  const worldPts = base.rig.boneSegments.map((s) => s.start.slice()).concat([lW0, lW1, lW2, rW0, rW1, rW2]);
  const lTipEnd = [lW2[0] + (lW2[0] - lW1[0]) * 0.25, lW2[1] + (lW2[1] - lW1[1]) * 0.25, lW2[2]];
  const rTipEnd = [rW2[0] + (rW2[0] - rW1[0]) * 0.25, rW2[1] + (rW2[1] - rW1[1]) * 0.25, rW2[2]];
  const segEnds = base.rig.boneSegments.map((s) => s.end.slice()).concat([lW1.slice(), lW2.slice(), lTipEnd, rW1.slice(), rW2.slice(), rTipEnd]);
  const sigmas = base.rig.boneSegments.map((s) => s.sigma).concat([
    0.13 * worldH, 0.14 * worldH, 0.12 * worldH,
    0.13 * worldH, 0.14 * worldH, 0.12 * worldH,
  ]);

  const landmarks = { ...base.landmarks, skeletonType: 'winged', wingSpanWorld: Math.abs(lW2[0] - rW2[0]), fullBBox: bb };
  const rig = buildRigFromArchetype(WINGED_BONE_NAMES, WINGED_PARENTS, WINGED_BONE_PART_GROUP, 'winged', worldPts, segEnds, sigmas, landmarks, partMap);
  return { rig, partMap, landmarks };
}

/**
 * Detect heavy bipedal mech landmarks (22 bones, 8 parts: +lPod(7), +rPod(8)).
 * Carves twin elevated shoulder railgun/missile pods above the shoulders before fitting core body.
 */
function detectMechLandmarks(mask, w, h, opts = {}) {
  const { halfW, halfH } = spanScale(w, h, opts.srcAspect);
  const xAt = (x) => ((w > 1 ? x / (w - 1) : 0.5) - 0.5) * 2 * halfW;
  const yAt = (y) => (0.5 - (h > 1 ? y / (h - 1) : 0.5)) * 2 * halfH;
  const toW = (px, py, z = 0) => [xAt(px), yAt(py), z];

  const bb = maskBBox(mask, w, h);
  let cxSum = 0, cxCnt = 0;
  for (let y = bb.yTop + Math.round(bb.fgH * 0.30); y <= bb.yTop + Math.round(bb.fgH * 0.85); y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) if (mask[row + x]) { cxSum += x; cxCnt++; }
  }
  const cxPx = cxCnt > 0 ? cxSum / cxCnt : (bb.xMin + bb.xMax) * 0.5;

  // Pods sit strictly above the shoulder deck (yRel < 0.255) and outside the central head column (|dx| > headSafeHalfW)
  const podCutY = bb.yTop + Math.round(bb.fgH * 0.258);
  const headSafeHalfW = Math.max(bb.fgW * 0.13, bb.fgH * 0.088);
  const bodyOnly = new Uint8Array(mask);
  const podMask = new Uint8Array(w * h);

  for (let y = bb.yTop; y <= Math.min(bb.yBot, podCutY); y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      if (!mask[i]) continue;
      const dx = x - cxPx;
      if (Math.abs(dx) > headSafeHalfW) {
        podMask[i] = dx > 0 ? 7 : 8;
        bodyOnly[i] = 0;
      }
    }
  }
  const despBody = despeckleForeground(bodyOnly, w, h, Math.max(4, Math.round(bb.fgH * 0.2)));
  for (let i = 0; i < w * h; i++) {
    if (mask[i] && !despBody[i] && !podMask[i]) {
      podMask[i] = (i % w) > cxPx ? 7 : 8;
    }
  }

  const base = detectHumanoidLandmarks(despBody, w, h, opts);
  const partMap = new Uint8Array(base.partMap);
  for (let i = 0; i < w * h; i++) {
    if (podMask[i]) partMap[i] = podMask[i];
  }

  const worldH = base.landmarks.worldH;
  const computePod = (grp, sideSign) => {
    let sx = 0, sy = 0, cnt = 0, minY = h, maxY = 0;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        if (partMap[row + x] !== grp) continue;
        sx += x; sy += y; cnt++;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (!cnt) {
      const rx = cxPx + sideSign * bb.fgW * 0.24;
      return [toW(rx, podCutY, -worldH * 0.02), toW(rx, bb.yTop + bb.fgH * 0.06, worldH * 0.04)];
    }
    const px = sx / cnt;
    const baseW = toW(px, maxY - (maxY - minY) * 0.14, -worldH * 0.02);
    const tipW = toW(px, minY + (maxY - minY) * 0.12, worldH * 0.05);
    return [baseW, tipW];
  };

  const [lPod0, lPod1] = computePod(7, 1);
  const [rPod0, rPod1] = computePod(8, -1);

  const worldPts = base.rig.boneSegments.map((s) => s.start.slice()).concat([lPod0, rPod0]);
  const segEnds = base.rig.boneSegments.map((s) => s.end.slice()).concat([lPod1, rPod1]);
  const sigmas = base.rig.boneSegments.map((s) => s.sigma).concat([0.11 * worldH, 0.11 * worldH]);

  const landmarks = { ...base.landmarks, skeletonType: 'mech', fullBBox: bb };
  const rig = buildRigFromArchetype(MECH_BONE_NAMES, MECH_PARENTS, MECH_BONE_PART_GROUP, 'mech', worldPts, segEnds, sigmas, landmarks, partMap);
  return { rig, partMap, landmarks };
}

/**
 * Detect lateral side-profile quadruped landmarks (20 bones, 7 parts: head, torso, tail, fl/fr/bl/br legs).
 * Expects head on LEFT (-X), tail on RIGHT (+X). Final rig coordinates are rotated +90 deg around Y
 * via (x', y', z') = (z, y, -x) so head faces +Z forward, left=+X, up=+Y!
 */
function detectQuadrupedLandmarks(mask, w, h, opts = {}) {
  const { halfW, halfH } = spanScale(w, h, opts.srcAspect);
  const xAt = (x) => ((w > 1 ? x / (w - 1) : 0.5) - 0.5) * 2 * halfW;
  const yAt = (y) => (0.5 - (h > 1 ? y / (h - 1) : 0.5)) * 2 * halfH;
  // Side-profile -> forward +Z proper rotation (det = +1)
  const rotY90 = (px, py, lat) => [lat, yAt(py), -xAt(px)];

  const bb = maskBBox(mask, w, h);
  const fgW = bb.fgW, fgH = bb.fgH;
  const xMin = bb.xMin, xMax = bb.xMax, yTop = bb.yTop, yBot = bb.yBot;

  // Measure lowest foreground pixel per column across mid-belly to locate bellyY accurately
  const colMinY = new Int32Array(w).fill(h);
  const colMaxY = new Int32Array(w).fill(-1);
  for (let x = xMin; x <= xMax; x++) {
    for (let y = yTop; y <= yBot; y++) {
      if (mask[y * w + x]) {
        if (y < colMinY[x]) colMinY[x] = y;
        colMaxY[x] = y;
      }
    }
  }
  const bellySamples = [];
  for (let x = xMin + Math.round(fgW * 0.36); x <= xMin + Math.round(fgW * 0.64); x++) {
    if (colMaxY[x] >= 0) bellySamples.push(colMaxY[x]);
  }
  bellySamples.sort((a, b) => a - b);
  const bellyY = bellySamples.length > 0
    ? bellySamples[Math.floor(bellySamples.length * 0.25)]
    : yTop + Math.round(fgH * 0.60);

  // Locate horizontal gap between front legs and back legs strictly below bellyY + 6% fgH
  const legProbeY = Math.min(yBot - 2, bellyY + Math.round(fgH * 0.14));
  let gapStart = -1, gapEnd = -1;
  const gx0 = xMin + Math.round(fgW * 0.30);
  const gx1 = xMin + Math.round(fgW * 0.72);
  let bestGapLen = 0, curS = -1;
  for (let x = gx0; x <= gx1; x++) {
    if (!mask[legProbeY * w + x]) {
      if (curS < 0) curS = x;
    } else if (curS >= 0) {
      if (x - curS > bestGapLen) { bestGapLen = x - curS; gapStart = curS; gapEnd = x - 1; }
      curS = -1;
    }
  }
  if (curS >= 0 && gx1 - curS > bestGapLen) { gapStart = curS; gapEnd = gx1; }
  const legSplitX = gapStart >= 0 ? Math.round((gapStart + gapEnd) * 0.5) : xMin + Math.round(fgW * 0.52);

  // Head/neck cutoff on left (where neck enters chest) & tail cutoff on right (where thin tail leaves rump)
  const headCutX = xMin + Math.round(fgW * 0.24);
  let tailCutX = xMin + Math.round(fgW * 0.77);
  for (let x = xMin + Math.round(fgW * 0.70); x <= xMin + Math.round(fgW * 0.86); x++) {
    const ch = colMaxY[x] >= colMinY[x] ? (colMaxY[x] - colMinY[x]) : 0;
    if (ch > 0 && ch < fgH * 0.30) { tailCutX = x; break; }
  }

  // Side-profile partition map: 1=head, 2=torso, 3=tail, 4=frontLegsPair, 5=backLegsPair
  const sidePartMap = new Uint8Array(w * h);
  for (let y = yTop; y <= yBot; y++) {
    const row = y * w;
    for (let x = xMin; x <= xMax; x++) {
      if (!mask[row + x]) continue;
      if (x < headCutX && y <= bellyY) {
        sidePartMap[row + x] = 1; // head
      } else if (x > tailCutX) {
        sidePartMap[row + x] = 3; // tail
      } else if (y > bellyY && x < legSplitX + Math.round(fgW * 0.04) && x >= headCutX - Math.round(fgW * 0.04)) {
        sidePartMap[row + x] = 4; // front legs silhouette
      } else if (y > bellyY && x >= legSplitX) {
        sidePartMap[row + x] = 5; // back legs silhouette
      } else {
        sidePartMap[row + x] = 2; // torso
      }
    }
  }

  // Measure centroids along X/Y for head, chest, spine, pelvis, tail, front/back legs
  const colCentroid = (grp, yLo, yHi, fbX, fbY) => {
    let sx = 0, sy = 0, c = 0;
    for (let y = Math.max(0, yLo | 0); y <= Math.min(h - 1, yHi | 0); y++) {
      const row = y * w;
      for (let x = xMin; x <= xMax; x++) {
        if (sidePartMap[row + x] === grp) { sx += x; sy += y; c++; }
      }
    }
    return c > 0 ? [sx / c, sy / c] : [fbX, fbY];
  };

  const torsoTopY = yTop + fgH * 0.24;
  const torsoMidY = (torsoTopY + bellyY) * 0.5;
  const worldH = Math.max(0.2, yAt(yTop) - yAt(yBot));
  const legHalfW = clamp(worldH * 0.125, 0.08, 0.24);

  const headC = colCentroid(1, yTop, bellyY, xMin + fgW * 0.13, yTop + fgH * 0.24);
  const fHipC = colCentroid(4, bellyY - fgH * 0.06, bellyY + fgH * 0.06, xMin + fgW * 0.34, bellyY);
  const fKneeC = colCentroid(4, bellyY + fgH * 0.12, bellyY + fgH * 0.26, fHipC[0], bellyY + fgH * 0.20);
  const fPawC = colCentroid(4, yBot - fgH * 0.10, yBot, fHipC[0], yBot - fgH * 0.03);
  const bHipC = colCentroid(5, bellyY - fgH * 0.06, bellyY + fgH * 0.06, xMin + fgW * 0.68, bellyY);
  const bKneeC = colCentroid(5, bellyY + fgH * 0.12, bellyY + fgH * 0.26, bHipC[0] + fgW * 0.02, bellyY + fgH * 0.20);
  const bPawC = colCentroid(5, yBot - fgH * 0.10, yBot, bHipC[0], yBot - fgH * 0.03);

  const tailPts = [];
  for (let s = 0; s < 4; s++) {
    const tx0 = tailCutX + (xMax - tailCutX) * (s / 4);
    const tx1 = tailCutX + (xMax - tailCutX) * ((s + 1) / 4);
    let sx = 0, sy = 0, c = 0;
    for (let x = Math.max(xMin, tx0 | 0); x <= Math.min(xMax, tx1 | 0); x++) {
      for (let y = yTop; y <= yBot; y++) {
        if (sidePartMap[y * w + x] === 3) { sx += x; sy += y; c++; }
      }
    }
    tailPts.push(c > 0 ? [sx / c, sy / c] : [(tx0 + tx1) * 0.5, torsoMidY + s * fgH * 0.08]);
  }

  const pelvisPx = [xMin + fgW * 0.68, torsoMidY];
  const chestPx = [xMin + fgW * 0.34, torsoMidY];
  const spinePx = [(pelvisPx[0] + chestPx[0]) * 0.5, torsoMidY - fgH * 0.01];
  const neckPx = [headCutX + fgW * 0.02, yTop + fgH * 0.28];

  const worldPts = [
    rotY90(pelvisPx[0], pelvisPx[1], 0),              // 0: pelvis
    rotY90(spinePx[0], spinePx[1], 0),                // 1: spine
    rotY90(chestPx[0], chestPx[1], 0),                // 2: chest
    rotY90(neckPx[0], neckPx[1], 0),                  // 3: neck
    rotY90(headC[0], headC[1], 0),                    // 4: head
    rotY90(tailPts[0][0], tailPts[0][1], 0),          // 5: tail1
    rotY90(tailPts[1][0], tailPts[1][1], 0),          // 6: tail2
    rotY90(tailPts[2][0], tailPts[2][1], 0),          // 7: tail3
    rotY90(fHipC[0], fHipC[1], legHalfW),             // 8: flHip
    rotY90(fKneeC[0], fKneeC[1], legHalfW),           // 9: flKnee
    rotY90(fPawC[0], fPawC[1], legHalfW),             // 10: flPaw
    rotY90(fHipC[0], fHipC[1], -legHalfW),            // 11: frHip
    rotY90(fKneeC[0], fKneeC[1], -legHalfW),          // 12: frKnee
    rotY90(fPawC[0], fPawC[1], -legHalfW),            // 13: frPaw
    rotY90(bHipC[0], bHipC[1], legHalfW),             // 14: blHip
    rotY90(bKneeC[0], bKneeC[1], legHalfW),           // 15: blKnee
    rotY90(bPawC[0], bPawC[1], legHalfW),             // 16: blPaw
    rotY90(bHipC[0], bHipC[1], -legHalfW),            // 17: brHip
    rotY90(bKneeC[0], bKneeC[1], -legHalfW),          // 18: brKnee
    rotY90(bPawC[0], bPawC[1], -legHalfW),            // 19: brPaw
  ];

  const segEnds = [
    worldPts[1].slice(), worldPts[2].slice(), worldPts[3].slice(),
    worldPts[4].slice(), rotY90(xMin + fgW * 0.04, headC[1], 0),
    worldPts[6].slice(), worldPts[7].slice(), rotY90(tailPts[3][0], tailPts[3][1], 0),
    worldPts[9].slice(), worldPts[10].slice(), rotY90(fPawC[0], yBot, legHalfW),
    worldPts[12].slice(), worldPts[13].slice(), rotY90(fPawC[0], yBot, -legHalfW),
    worldPts[15].slice(), worldPts[16].slice(), rotY90(bPawC[0], yBot, legHalfW),
    worldPts[18].slice(), worldPts[19].slice(), rotY90(bPawC[0], yBot, -legHalfW),
  ];

  const sigmas = [
    0.16, 0.16, 0.17, 0.11, 0.13,
    0.08, 0.07, 0.06,
    0.11, 0.09, 0.08,
    0.11, 0.09, 0.08,
    0.11, 0.09, 0.08,
    0.11, 0.09, 0.08,
  ].map((s) => s * worldH);

  const landmarks = {
    skeletonType: 'quadruped',
    worldH,
    bellyY: bellyY / Math.max(1, h - 1),
    headCutX,
    tailCutX,
    legSplitX,
    bellyYPx: bellyY,
    legHalfW,
    crownY: yTop / Math.max(1, h - 1),
    feetY: yBot / Math.max(1, h - 1),
    bbox: { xMin, yTop, xMax, yBot, w: fgW, h: fgH },
  };

  const rig = buildRigFromArchetype(QUADRUPED_BONE_NAMES, QUADRUPED_PARENTS, QUADRUPED_BONE_PART_GROUP, 'quadruped', worldPts, segEnds, sigmas, landmarks, sidePartMap);
  return { rig, partMap: sidePartMap, landmarks };
}

/**
 * Unified archetype landmark detector: 'humanoid' | 'winged' | 'mech' | 'quadruped' | 'auto'.
 */
export function detectArchetypeLandmarks(mask, w, h, opts = {}) {
  let st = opts.skeletonType || 'auto';
  if (st === 'auto') {
    const bb = maskBBox(mask, w, h);
    const ratio = bb.fgW / Math.max(1, bb.fgH);
    st = ratio > 1.18 ? 'quadruped' : 'humanoid';
  }
  if (st === 'winged') return detectWingedLandmarks(mask, w, h, opts);
  if (st === 'mech') return detectMechLandmarks(mask, w, h, opts);
  if (st === 'quadruped') return detectQuadrupedLandmarks(mask, w, h, opts);
  return detectHumanoidLandmarks(mask, w, h, opts);
}

/**
 * Automatically split a side-by-side 2-view turnaround sheet (Front | Back) if present.
 */
export function splitTurnaroundRGBA(rgba) {
  const { width: w, height: h, data } = rgba;
  if (w < h * 1.12) return null;
  const x0 = Math.floor(w * 0.34);
  const x1 = Math.ceil(w * 0.66);
  const ana = analyzeImage(rgba, { segmentBackground: true, smoothPasses: 0 });
  const mask = ana.mask;
  let bestX = -1, bestCount = Infinity;
  for (let x = x0; x <= x1; x++) {
    let c = 0;
    for (let y = 0; y < h; y++) if (mask[y * w + x]) c++;
    if (c < bestCount) { bestCount = c; bestX = x; }
  }
  if (bestX < 0 || bestCount > h * 0.06) return null;

  const cropHalf = (sx0, sx1) => {
    const cw = sx1 - sx0;
    const out = new Uint8ClampedArray(cw * h * 4);
    let fg = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < cw; x++) {
        const si = (y * w + sx0 + x) * 4;
        const di = (y * cw + x) * 4;
        out[di] = data[si]; out[di + 1] = data[si + 1]; out[di + 2] = data[si + 2]; out[di + 3] = data[si + 3];
        if (mask[y * w + sx0 + x]) fg++;
      }
    }
    return { image: { width: cw, height: h, data: out }, fg };
  };

  const left = cropHalf(0, bestX);
  const right = cropHalf(bestX, w);
  if (left.fg < 64 || right.fg < 64) return null;
  const ratio = Math.min(left.fg, right.fg) / Math.max(left.fg, right.fg);
  if (ratio < 0.45) return null;
  return { front: left.image, back: right.image, splitX: bestX };
}

function synthesizeBackFromFront(front) {
  const { width: w, height: h, data } = front;
  const out = new Uint8ClampedArray(data.length);
  // Mirror horizontally so character's left/right matches viewer looking from behind
  for (let y = 0; y < h; y++) {
    const yRel = y / Math.max(1, h - 1);
    for (let x = 0; x < w; x++) {
      const mx = w - 1 - x;
      const si = (y * w + mx) * 4;
      const di = (y * w + x) * 4;
      let r = data[si], g = data[si + 1], b = data[si + 2];
      const a = data[si + 3];
      // Tone down visor/face brightness in head zone so back view reads as rear helmet/hair
      const headMask = yRel < 0.21 ? clamp((0.21 - yRel) / 0.05, 0, 1) : 0;
      const cxDist = Math.abs((x / Math.max(1, w - 1)) - 0.5);
      const faceCore = headMask * clamp((0.18 - cxDist) / 0.08, 0, 1);
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const shade = 0.80 - faceCore * 0.26;
      r = r * (1 - faceCore * 0.65) + lum * 0.65 * faceCore;
      g = g * (1 - faceCore * 0.65) + lum * 0.65 * faceCore;
      b = b * (1 - faceCore * 0.65) + lum * 0.65 * faceCore;
      out[di] = clamp(Math.round(r * shade), 0, 255);
      out[di + 1] = clamp(Math.round(g * shade), 0, 255);
      out[di + 2] = clamp(Math.round(b * shade), 0, 255);
      out[di + 3] = a;
    }
  }
  return { width: w, height: h, data: out };
}

// Reusable zero-GC BFS scratch buffers (single-threaded JS / Web Worker safe)
let _dilateState = new Uint8Array(0);
let _dilateQueue = new Int32Array(0);
let _dilateQueued = new Uint8Array(0);
function ensureDilateScratch(n) {
  if (_dilateState.length < n) {
    _dilateState = new Uint8Array(n);
    _dilateQueue = new Int32Array(n);
    _dilateQueued = new Uint8Array(n);
  }
}

// Growable typed-array mesh builder (eliminates JS array .push() GC pauses in buildArticulatedRigMesh)
function createMeshBuilder(initV = 8192, initI = 24576) {
  let vCap = Math.max(64, initV | 0);
  let iCap = Math.max(192, initI | 0);
  const b = {
    vCount: 0,
    iCount: 0,
    pos: new Float32Array(vCap * 3),
    nrm: new Float32Array(vCap * 3),
    uv: new Float32Array(vCap * 2),
    col: new Float32Array(vCap * 3),
    part: new Uint8Array(vCap),
    idx: new Uint32Array(iCap),
    capCount: 0,
    capVId: new Int32Array(512),
    capJ0: new Uint16Array(512),
    capJ1: new Uint16Array(512),
    capW0: new Float32Array(512),
    capW1: new Float32Array(512),
    growV() {
      const next = vCap * 2;
      const np = new Float32Array(next * 3); np.set(b.pos); b.pos = np;
      const nn = new Float32Array(next * 3); nn.set(b.nrm); b.nrm = nn;
      const nu = new Float32Array(next * 2); nu.set(b.uv); b.uv = nu;
      const nc = new Float32Array(next * 3); nc.set(b.col); b.col = nc;
      const ng = new Uint8Array(next); ng.set(b.part); b.part = ng;
      vCap = next;
    },
    growI() {
      const next = iCap * 2;
      const ni = new Uint32Array(next); ni.set(b.idx); b.idx = ni;
      iCap = next;
    },
    pushV(x, y, z, nx, ny, nz, u, v, r, g, bl, pg) {
      if (b.vCount >= vCap) b.growV();
      const id = b.vCount++;
      const o3 = id * 3, o2 = id * 2;
      b.pos[o3] = x; b.pos[o3 + 1] = y; b.pos[o3 + 2] = z;
      b.nrm[o3] = nx; b.nrm[o3 + 1] = ny; b.nrm[o3 + 2] = nz;
      b.uv[o2] = u; b.uv[o2 + 1] = v;
      b.col[o3] = r; b.col[o3 + 1] = g; b.col[o3 + 2] = bl;
      b.part[id] = pg;
      return id;
    },
    pushCapWeight(vid, j0, j1, w0, w1) {
      if (b.capCount >= b.capVId.length) {
        const next = b.capVId.length * 2;
        const nv = new Int32Array(next); nv.set(b.capVId); b.capVId = nv;
        const nj0 = new Uint16Array(next); nj0.set(b.capJ0); b.capJ0 = nj0;
        const nj1 = new Uint16Array(next); nj1.set(b.capJ1); b.capJ1 = nj1;
        const nw0 = new Float32Array(next); nw0.set(b.capW0); b.capW0 = nw0;
        const nw1 = new Float32Array(next); nw1.set(b.capW1); b.capW1 = nw1;
      }
      const c = b.capCount++;
      b.capVId[c] = vid; b.capJ0[c] = j0; b.capJ1[c] = j1; b.capW0[c] = w0; b.capW1[c] = w1;
    },
    emitTri(a, bIdx, c) {
      if (b.iCount + 3 > iCap) b.growI();
      const o = b.iCount;
      b.idx[o] = a; b.idx[o + 1] = bIdx; b.idx[o + 2] = c;
      b.iCount = o + 3;
    },
    finalize() {
      const vc = b.vCount, ic = b.iCount;
      return {
        positions: b.pos.slice(0, vc * 3),
        normals: b.nrm.slice(0, vc * 3),
        uvs: b.uv.slice(0, vc * 2),
        colors: b.col.slice(0, vc * 3),
        partLabels: b.part.slice(0, vc),
        indices: vc > 65535 ? b.idx.slice(0, ic) : Uint16Array.from(b.idx.subarray(0, ic)),
        vCount: vc,
      };
    },
  };
  return b;
}

function extractEmissiveMap(albedo, w, h, alphaSrc = null) {
  const n = w * h;
  const emissive = new Uint8ClampedArray(n * 4);
  const em32 = new Uint32Array(emissive.buffer);
  const inv255 = 1 / 255;
  const cR = 0.299 * inv255, cG = 0.587 * inv255, cB = 0.114 * inv255;
  const hasAlpha = alphaSrc !== null;
  for (let i = 0; i < n; i++) {
    const o = i << 2;
    if (hasAlpha && alphaSrc[o + 3] < 40) { em32[i] = 0xff000000; continue; }
    const r = albedo[o], g = albedo[o + 1], b = albedo[o + 2];
    const maxC = r >= g ? (r >= b ? r : b) : (g >= b ? g : b);
    const minC = r <= g ? (r <= b ? r : b) : (g <= b ? g : b);
    const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
    const lum = r * cR + g * cG + b * cB;
    let eSat = (sat - 0.34) * 2.8;
    eSat = eSat <= 0 ? 0 : (eSat >= 1 ? 1 : eSat);
    let eMax = (maxC * inv255 - 0.50) * 2.6;
    eMax = eMax <= 0 ? 0 : (eMax >= 1 ? 1 : eMax);
    let k = eSat * eMax;
    if (lum > 0.88 && sat > 0.18) k += (lum - 0.88) * 5.0;
    if (k > 0.02) {
      if (k > 1) k = 1;
      const ks = k * 1.15;
      const er = Math.round(r * ks);
      const eg = Math.round(g * ks);
      const eb = Math.round(b * ks);
      em32[i] = 0xff000000
        | ((eb >= 255 ? 255 : eb) << 16)
        | ((eg >= 255 ? 255 : eg) << 8)
        | (er >= 255 ? 255 : er);
    } else {
      em32[i] = 0xff000000;
    }
  }
  return emissive;
}

/**
 * Packs Front (left tile) + Back (right tile) into a single 2*texW x texH PBR texture atlas
 * with Albedo, Normal, ORM (AO/Roughness/Metallic), Depth, and Emissive maps.
 */
/**
 * Fast single-pass Rec.601 luminance heightmap + 1-pass separable 3-tap box blur
 * (avoids expensive border flood-fill & k-means palette quantization on 400K-px dual atlases).
 */
function computeFastHeightMap(data, w, h) {
  const n = w * h;
  const lum = new Float32Array(n);
  const inv255 = 1 / 255;
  const cR = 0.299 * inv255, cG = 0.587 * inv255, cB = 0.114 * inv255;
  for (let i = 0; i < n; i++) {
    const o = i << 2;
    if (data[o + 3] < 24) continue;
    lum[i] = data[o] * cR + data[o + 1] * cG + data[o + 2] * cB;
  }
  const tmp = new Float32Array(n);
  const inv3 = 1 / 3;
  const w1 = w - 1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    if (w1 === 0) {
      tmp[row] = lum[row];
      continue;
    }
    tmp[row] = (lum[row] + lum[row] + lum[row + 1]) * inv3;
    const end = row + w1;
    for (let i = row + 1; i < end; i++) {
      tmp[i] = (lum[i - 1] + lum[i] + lum[i + 1]) * inv3;
    }
    tmp[end] = (lum[end - 1] + lum[end] + lum[end]) * inv3;
  }
  const out = new Float32Array(n);
  const h1 = h - 1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    const up = y > 0 ? row - w : row;
    const dn = y < h1 ? row + w : row;
    for (let x = 0; x < w; x++) {
      out[row + x] = (tmp[up + x] + tmp[row + x] + tmp[dn + x]) * inv3;
    }
  }
  return out;
}

/**
 * Calibrates dielectric/organic ORM maps (both JS and XL WASM paths) so white silk,
 * fair skin, blonde hair, and white fur never become metallic chrome or double-darkened mud.
 */
function calibrateOrganicORM(orm, n, baseMetal) {
  if (baseMetal >= 0.25) return;
  const maxMetal = Math.round(clamp(baseMetal + 0.05, 0, 0.25) * 255);
  for (let i = 0; i < n; i++) {
    const o = i << 2;
    if (orm[o + 2] > maxMetal) orm[o + 2] = maxMetal;
    // Remap cavity AO gently from [0..255] into [212..255] (0.83..1.0)
    orm[o] = (212 + ((orm[o] * 43) / 255)) | 0;
  }
}

/**
 * High-speed flat-index PBR map synthesis matching analyzer.mjs generatePBRMapsFromImage
 * without per-pixel closures or clamp() overhead. Delegates to xlAccelerator when active.
 */
function generateFastPBRMaps(image, heightMap, opts = {}) {
  const xl = opts.xlAccelerator !== undefined ? opts.xlAccelerator : getHoloStackAccelerator();
  const baseMetalEarly = clamp(opts.metallic ?? 0.16, 0, 1);
  if (xl && typeof xl.computePBRMaps === 'function') {
    const res = generatePBRMapsFromImage(image, heightMap, opts);
    calibrateOrganicORM(res.orm, image.width * image.height, baseMetalEarly);
    return res;
  }
  const w = image.width;
  const h = image.height;
  const src = image.data;
  const n = w * h;
  const normalStrength = clamp(opts.normalStrength ?? 2.4, 0, 12);
  const baseRough = clamp(opts.roughness ?? 0.48, 0.05, 0.99);
  const baseMetal = clamp(opts.metallic ?? 0.16, 0, 1);
  const alphaThreshold = clamp(opts.alphaThreshold ?? 32, 0, 255);

  const colWork = new Uint8ClampedArray(n * 4);
  const hWork = new Float32Array(heightMap);
  ensureDilateScratch(n);
  const valid = _dilateState;
  const queue = _dilateQueue;
  const queued = _dilateQueued;
  valid.fill(0, 0, n);
  queued.fill(0, 0, n);

  let hasTransparent = false;
  for (let i = 0; i < n; i++) {
    const o = i << 2;
    colWork[o] = src[o];
    colWork[o + 1] = src[o + 1];
    colWork[o + 2] = src[o + 2];
    colWork[o + 3] = 255;
    if (src[o + 3] >= alphaThreshold) valid[i] = 1;
    else hasTransparent = true;
  }

  // Single-pass level-bounded BFS dilation (max 3 passes, matches analyzer.mjs exactly)
  if (hasTransparent) {
    let qTail = 0;
    const w1 = w - 1, h1 = h - 1;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = row + x;
        if (valid[i]) continue;
        if ((x > 0 && valid[i - 1]) || (x < w1 && valid[i + 1])
          || (y > 0 && valid[i - w]) || (y < h1 && valid[i + w])) {
          queued[i] = 1;
          queue[qTail++] = i;
        }
      }
    }
    let qHead = 0;
    for (let pass = 0; pass < 3 && qHead < qTail; pass++) {
      const levelEnd = qTail;
      for (let k = qHead; k < levelEnd; k++) {
        const i = queue[k];
        const y = (i / w) | 0;
        const x = i - y * w;
        let sr = 0, sg = 0, sb = 0, sh = 0, cnt = 0;
        if (x > 0 && valid[i - 1]) { const o = (i - 1) << 2; sr += colWork[o]; sg += colWork[o + 1]; sb += colWork[o + 2]; sh += hWork[i - 1]; cnt++; }
        if (x < w1 && valid[i + 1]) { const o = (i + 1) << 2; sr += colWork[o]; sg += colWork[o + 1]; sb += colWork[o + 2]; sh += hWork[i + 1]; cnt++; }
        if (y > 0 && valid[i - w]) { const o = (i - w) << 2; sr += colWork[o]; sg += colWork[o + 1]; sb += colWork[o + 2]; sh += hWork[i - w]; cnt++; }
        if (y < h1 && valid[i + w]) { const o = (i + w) << 2; sr += colWork[o]; sg += colWork[o + 1]; sb += colWork[o + 2]; sh += hWork[i + w]; cnt++; }
        if (cnt > 0) {
          const inv = 1 / cnt;
          const o = i << 2;
          colWork[o] = (sr * inv + 0.5) | 0;
          colWork[o + 1] = (sg * inv + 0.5) | 0;
          colWork[o + 2] = (sb * inv + 0.5) | 0;
          hWork[i] = sh * inv;
        }
      }
      for (let k = qHead; k < levelEnd; k++) valid[queue[k]] = 1;
      if (pass < 2) {
        for (let k = qHead; k < levelEnd; k++) {
          const i = queue[k];
          const y = (i / w) | 0;
          const x = i - y * w;
          if (x > 0 && !valid[i - 1] && !queued[i - 1]) { queued[i - 1] = 1; queue[qTail++] = i - 1; }
          if (x < w1 && !valid[i + 1] && !queued[i + 1]) { queued[i + 1] = 1; queue[qTail++] = i + 1; }
          if (y > 0 && !valid[i - w] && !queued[i - w]) { queued[i - w] = 1; queue[qTail++] = i - w; }
          if (y < h1 && !valid[i + w] && !queued[i + w]) { queued[i + w] = 1; queue[qTail++] = i + w; }
        }
      }
      qHead = levelEnd;
    }
  }

  const albedo = colWork;
  const normal = new Uint8ClampedArray(n * 4);
  const orm = new Uint8ClampedArray(n * 4);
  const depthRGBA = new Uint8ClampedArray(n * 4);
  const nrm32 = new Uint32Array(normal.buffer);
  const orm32 = new Uint32Array(orm.buffer);
  const dep32 = new Uint32Array(depthRGBA.buffer);

  const gradScale = 0.125 * normalStrength;
  const inv9 = 1 / 9;
  const inv255 = 1 / 255;
  const lR = 0.2126 * inv255, lG = 0.7152 * inv255, lB = 0.0722 * inv255;
  const w1 = w - 1, h1 = h - 1;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    const up = y > 0 ? row - w : row;
    const dn = y < h1 ? row + w : row;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      const o = i << 2;
      const r = albedo[o], g = albedo[o + 1], b = albedo[o + 2];
      const xm = x > 0 ? x - 1 : 0;
      const xp = x < w1 ? x + 1 : w1;

      const tl = hWork[up + xm], tc = hWork[up + x], tr = hWork[up + xp];
      const ml = hWork[row + xm], mc = hWork[i], mr = hWork[row + xp];
      const bl = hWork[dn + xm], bc = hWork[dn + x], br = hWork[dn + xp];

      const dX = ((tr + 2 * mr + br) - (tl + 2 * ml + bl)) * gradScale;
      const dY = ((bl + 2 * bc + br) - (tl + 2 * tc + tr)) * gradScale;
      const invLen = 1 / Math.sqrt(dX * dX + dY * dY + 1.0);
      const nx = -dX * invLen, ny = -dY * invLen;
      const nz = invLen > 0.05 ? invLen : 0.05;
      const nR = (nx * 127.5 + 128) | 0;
      const nG = (ny * 127.5 + 128) | 0;
      const nB = (nz * 127.5 + 128) | 0;
      nrm32[i] = 0xff000000
        | ((nB < 0 ? 0 : (nB > 255 ? 255 : nB)) << 16)
        | ((nG < 0 ? 0 : (nG > 255 ? 255 : nG)) << 8)
        | (nR < 0 ? 0 : (nR > 255 ? 255 : nR));

      const meanH = (tl + tc + tr + ml + mc + mr + bl + bc + br) * inv9;
      let cavity = 0.86 + (mc - meanH) * 1.4;
      cavity = cavity < 0.38 ? 0.38 : (cavity > 1.0 ? 1.0 : cavity);
      const lv = r * lR + g * lG + b * lB;
      const maxC = r >= g ? (r >= b ? r : b) : (g >= b ? g : b);
      const minC = r <= g ? (r <= b ? r : b) : (g <= b ? g : b);
      const sv = maxC > 0 ? (maxC - minC) / maxC : 0;
      const edgeMag = Math.sqrt(dX * dX + dY * dY);
      let rough = baseRough - lv * 0.18 + (edgeMag > 1.0 ? 1.0 : edgeMag) * 0.24 - sv * 0.08;
      rough = rough < 0.12 ? 0.12 : (rough > 0.94 ? 0.94 : rough);
      let metal = baseMetal + (sv > 0.35 && lv > 0.45 ? 0.25 : 0) + (lv > 0.72 && sv < 0.2 ? 0.28 : 0);
      if (metal > 0.95) metal = 0.95;
      orm32[i] = 0xff000000
        | (((metal * 255 + 0.5) | 0) << 16)
        | (((rough * 255 + 0.5) | 0) << 8)
        | ((cavity * 255 + 0.5) | 0);

      let dv = (heightMap[i] * 255 + 0.5) | 0;
      if (dv < 0) dv = 0; else if (dv > 255) dv = 255;
      dep32[i] = 0xff000000 | (dv << 16) | (dv << 8) | dv;
    }
  }
  calibrateOrganicORM(orm, n, baseMetal);
  return { width: w, height: h, albedo, normal, orm, depthRGBA };
}

/**
 * Aligns a back-view RGBA silhouette vertically (head-to-boot span) and horizontally (centerline)
 * onto the front-view RGBA foreground bounding box to eliminate 90° side-profile drift.
 */
function alignBackImageToFront(frontImg, backImg, alphaThreshold = 24) {
  const measureBox = (img) => {
    const { width: w, height: h, data } = img;
    let yTop = h, yBot = -1, xMin = w, xMax = -1, sumX = 0, cnt = 0;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        if (data[(row + x) * 4 + 3] <= alphaThreshold) continue;
        if (y < yTop) yTop = y;
        if (y > yBot) yBot = y;
        if (x < xMin) xMin = x;
        if (x > xMax) xMax = x;
        sumX += x;
        cnt++;
      }
    }
    return cnt > 0 && yBot > yTop ? { yTop, yBot, hSpan: yBot - yTop, cx: sumX / cnt, xMin, xMax } : null;
  };
  const fb = measureBox(frontImg);
  const bb = measureBox(backImg);
  if (!fb || !bb) return backImg;
  const dw = frontImg.width, dh = frontImg.height;
  const out = new Uint8ClampedArray(dw * dh * 4);
  const scaleY = bb.hSpan / Math.max(1, fb.hSpan);
  // Keep uniform aspect scaling centered horizontally on front's centerline
  const scaleX = scaleY * (backImg.height / Math.max(1, dh)) * (dw / Math.max(1, backImg.width)) > 0
    ? (bb.hSpan / Math.max(1, fb.hSpan))
    : 1;
  const bw = backImg.width, bh = backImg.height, bd = backImg.data;
  const bw1 = bw - 1, bh1 = bh - 1;
  for (let y = 0; y < dh; y++) {
    const sy = bb.yTop + (y - fb.yTop) * scaleY;
    if (sy < -0.5 || sy > bh - 0.5) continue;
    const y0 = Math.floor(sy);
    const fy = sy - y0;
    const cy0 = y0 < 0 ? 0 : (y0 > bh1 ? bh1 : y0);
    const cy1 = y0 + 1 < 0 ? 0 : (y0 + 1 > bh1 ? bh1 : y0 + 1);
    const wy0 = 1 - fy, wy1 = fy;
    const row0 = cy0 * bw, row1 = cy1 * bw;
    for (let x = 0; x < dw; x++) {
      const sx = bb.cx + (x - fb.cx) * scaleX;
      if (sx < -0.5 || sx > bw - 0.5) continue;
      const x0 = Math.floor(sx);
      const fx = sx - x0;
      const cx0 = x0 < 0 ? 0 : (x0 > bw1 ? bw1 : x0);
      const cx1 = x0 + 1 < 0 ? 0 : (x0 + 1 > bw1 ? bw1 : x0 + 1);
      const wx0 = 1 - fx, wx1 = fx;
      // Alpha-weighted bilinear interpolation (eliminates nearest-neighbor rear aliasing)
      const w00 = wx0 * wy0, w10 = wx1 * wy0, w01 = wx0 * wy1, w11 = wx1 * wy1;
      const o00 = (row0 + cx0) << 2, o10 = (row0 + cx1) << 2;
      const o01 = (row1 + cx0) << 2, o11 = (row1 + cx1) << 2;
      const a00 = bd[o00 + 3], a10 = bd[o10 + 3], a01 = bd[o01 + 3], a11 = bd[o11 + 3];
      const alphaOut = w00 * a00 + w10 * a10 + w01 * a01 + w11 * a11;
      if (alphaOut <= 0.5) continue;
      const wa00 = w00 * a00, wa10 = w10 * a10, wa01 = w01 * a01, wa11 = w11 * a11;
      const invA = 1 / alphaOut;
      const doff = (y * dw + x) << 2;
      out[doff]     = ((bd[o00]     * wa00 + bd[o10]     * wa10 + bd[o01]     * wa01 + bd[o11]     * wa11) * invA + 0.5) | 0;
      out[doff + 1] = ((bd[o00 + 1] * wa00 + bd[o10 + 1] * wa10 + bd[o01 + 1] * wa01 + bd[o11 + 1] * wa11) * invA + 0.5) | 0;
      out[doff + 2] = ((bd[o00 + 2] * wa00 + bd[o10 + 2] * wa10 + bd[o01 + 2] * wa01 + bd[o11 + 2] * wa11) * invA + 0.5) | 0;
      out[doff + 3] = (alphaOut + 0.5) | 0;
    }
  }
  return { width: dw, height: dh, data: out };
}

/**
 * Single-pass level-bounded BFS RGB dilation into transparent pixels (zero extra full-frame
 * Uint8ClampedArray copies per pass, exact parity with multi-pass 4-neighbor dilation).
 */
function alphaDilateRGBA(img, passes = 4, alphaThreshold = 24) {
  const { width: w, height: h } = img;
  const data = new Uint8ClampedArray(img.data);
  if (passes <= 0) return { width: w, height: h, data };
  const n = w * h;
  ensureDilateScratch(n);
  const filled = _dilateState;
  const queue = _dilateQueue;
  const queued = _dilateQueued;
  filled.fill(0, 0, n);
  queued.fill(0, 0, n);

  for (let i = 0; i < n; i++) {
    if (data[(i << 2) + 3] > alphaThreshold) filled[i] = 1;
  }

  // Seed frontier with transparent pixels adjacent to opaque pixels
  const w1 = w - 1, h1 = h - 1;
  let qTail = 0;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      if (filled[i]) continue;
      if ((x > 0 && filled[i - 1]) || (x < w1 && filled[i + 1])
        || (y > 0 && filled[i - w]) || (y < h1 && filled[i + w])) {
        queued[i] = 1;
        queue[qTail++] = i;
      }
    }
  }

  // Write RGB directly into `data` for currently unfilled frontier pixels while reading only
  // already-committed `filled === 1` neighbors; commit `filled = 1` after each level ends.
  let qHead = 0;
  for (let pass = 0; pass < passes && qHead < qTail; pass++) {
    const levelEnd = qTail;
    for (let k = qHead; k < levelEnd; k++) {
      const i = queue[k];
      const y = (i / w) | 0;
      const x = i - y * w;
      let rs = 0, gs = 0, bs = 0, c = 0;
      if (x > 0 && filled[i - 1]) { const o = (i - 1) << 2; rs += data[o]; gs += data[o + 1]; bs += data[o + 2]; c++; }
      if (x < w1 && filled[i + 1]) { const o = (i + 1) << 2; rs += data[o]; gs += data[o + 1]; bs += data[o + 2]; c++; }
      if (y > 0 && filled[i - w]) { const o = (i - w) << 2; rs += data[o]; gs += data[o + 1]; bs += data[o + 2]; c++; }
      if (y < h1 && filled[i + w]) { const o = (i + w) << 2; rs += data[o]; gs += data[o + 1]; bs += data[o + 2]; c++; }
      if (c > 0) {
        const o = i << 2;
        data[o] = (rs / c) | 0;
        data[o + 1] = (gs / c) | 0;
        data[o + 2] = (bs / c) | 0;
      }
    }
    for (let k = qHead; k < levelEnd; k++) filled[queue[k]] = 1;
    if (pass + 1 < passes) {
      for (let k = qHead; k < levelEnd; k++) {
        const i = queue[k];
        const y = (i / w) | 0;
        const x = i - y * w;
        if (x > 0 && !filled[i - 1] && !queued[i - 1]) { queued[i - 1] = 1; queue[qTail++] = i - 1; }
        if (x < w1 && !filled[i + 1] && !queued[i + 1]) { queued[i + 1] = 1; queue[qTail++] = i + 1; }
        if (y > 0 && !filled[i - w] && !queued[i - w]) { queued[i - w] = 1; queue[qTail++] = i - w; }
        if (y < h1 && !filled[i + w] && !queued[i + w]) { queued[i + w] = 1; queue[qTail++] = i + w; }
      }
    }
    qHead = levelEnd;
  }
  return { width: w, height: h, data };
}

/**
 * Level-bounded 4-neighbor BFS RGB dilation into unseeded pixels using an explicit filled mask.
 * Leaves alpha untouched and returns/updates `filled` in place.
 */
function dilateRGBWithMask(data, w, h, filled, passes) {
  if (passes <= 0) return;
  const n = w * h;
  ensureDilateScratch(n);
  const queue = _dilateQueue;
  const queued = _dilateQueued;
  queued.fill(0, 0, n);
  const w1 = w - 1, h1 = h - 1;
  let qTail = 0;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      if (filled[i]) continue;
      if ((x > 0 && filled[i - 1]) || (x < w1 && filled[i + 1])
        || (y > 0 && filled[i - w]) || (y < h1 && filled[i + w])) {
        queued[i] = 1;
        queue[qTail++] = i;
      }
    }
  }
  let qHead = 0;
  for (let pass = 0; pass < passes && qHead < qTail; pass++) {
    const levelEnd = qTail;
    for (let k = qHead; k < levelEnd; k++) {
      const i = queue[k];
      const y = (i / w) | 0;
      const x = i - y * w;
      let rs = 0, gs = 0, bs = 0, c = 0;
      if (x > 0 && filled[i - 1]) { const o = (i - 1) << 2; rs += data[o]; gs += data[o + 1]; bs += data[o + 2]; c++; }
      if (x < w1 && filled[i + 1]) { const o = (i + 1) << 2; rs += data[o]; gs += data[o + 1]; bs += data[o + 2]; c++; }
      if (y > 0 && filled[i - w]) { const o = (i - w) << 2; rs += data[o]; gs += data[o + 1]; bs += data[o + 2]; c++; }
      if (y < h1 && filled[i + w]) { const o = (i + w) << 2; rs += data[o]; gs += data[o + 1]; bs += data[o + 2]; c++; }
      if (c > 0) {
        const o = i << 2;
        data[o] = (rs / c) | 0;
        data[o + 1] = (gs / c) | 0;
        data[o + 2] = (bs / c) | 0;
      }
    }
    for (let k = qHead; k < levelEnd; k++) filled[queue[k]] = 1;
    if (pass + 1 < passes) {
      for (let k = qHead; k < levelEnd; k++) {
        const i = queue[k];
        const y = (i / w) | 0;
        const x = i - y * w;
        if (x > 0 && !filled[i - 1] && !queued[i - 1]) { queued[i - 1] = 1; queue[qTail++] = i - 1; }
        if (x < w1 && !filled[i + 1] && !queued[i + 1]) { queued[i + 1] = 1; queue[qTail++] = i + 1; }
        if (y > 0 && !filled[i - w] && !queued[i - w]) { queued[i - w] = 1; queue[qTail++] = i - w; }
        if (y < h1 && !filled[i + w] && !queued[i + w]) { queued[i + w] = 1; queue[qTail++] = i + w; }
      }
    }
    qHead = levelEnd;
  }
}

/**
 * Eliminates 100% of black back-tile overhang slivers by dilating real back RGB (24px),
 * backfilling any remaining pixels covered by frontRes from mirrored frontRes (* 0.94),
 * applying a smooth BFS distance-field dual-rim feather (6..12px quadratic falloff),
 * and finishing both tiles with a 12px outer RGB bleed for zero mipmap edge darkening.
 */
function backfillAndHarmonizeDualTiles(frontRes, backRaw, hasBackView, alphaThreshold = 24) {
  const { width: w, height: h } = frontRes;
  const n = w * h;
  const wLast = w - 1;
  const frontData = new Uint8ClampedArray(frontRes.data);
  const backData = new Uint8ClampedArray(backRaw.data);

  const frontFilled = new Uint8Array(n);
  const backFilled = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const aOff = (i << 2) + 3;
    if (frontData[aOff] > alphaThreshold) frontFilled[i] = 1;
    if (backData[aOff] > alphaThreshold) backFilled[i] = 1;
  }

  // 1. Extend real back-view colors across up to 24px of silhouette overhang
  dilateRGBWithMask(backData, w, h, backFilled, 24);

  // 2. Backfill any remaining uncovered pixels inside mirrored front silhouette (zero black slivers!)
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const bi = row + x;
      if (backFilled[bi]) continue;
      const fx = wLast - x;
      const fi = row + fx;
      if (frontData[(fi << 2) + 3] <= alphaThreshold) continue;
      const bo = bi << 2, fo = fi << 2;
      backData[bo]     = (frontData[fo]     * 0.94 + 0.5) | 0;
      backData[bo + 1] = (frontData[fo + 1] * 0.94 + 0.5) | 0;
      backData[bo + 2] = (frontData[fo + 2] * 0.94 + 0.5) | 0;
      backFilled[bi] = 1;
    }
  }

  // 3. Smooth BFS distance-field dual-rim feather inward from front silhouette boundary
  if (hasBackView) {
    const R = clamp(Math.round(w * 0.040), 14, 22);
    const dist = new Uint8Array(n).fill(255);
    const q = new Int32Array(n);
    let qHead = 0, qTail = 0;
    const w1 = w - 1, h1 = h - 1;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = row + x;
        if (!frontFilled[i]) continue;
        const isEdge = x === 0 || x === w1 || y === 0 || y === h1
          || !frontFilled[i - 1] || !frontFilled[i + 1] || !frontFilled[i - w] || !frontFilled[i + w];
        if (isEdge) { dist[i] = 0; q[qTail++] = i; }
      }
    }
    while (qHead < qTail) {
      const idx = q[qHead++];
      const nd = dist[idx] + 1;
      if (nd >= R) continue;
      const y = (idx / w) | 0;
      const x = idx - y * w;
      if (x > 0 && frontFilled[idx - 1] && dist[idx - 1] === 255) { dist[idx - 1] = nd; q[qTail++] = idx - 1; }
      if (x < w1 && frontFilled[idx + 1] && dist[idx + 1] === 255) { dist[idx + 1] = nd; q[qTail++] = idx + 1; }
      if (y > 0 && frontFilled[idx - w] && dist[idx - w] === 255) { dist[idx - w] = nd; q[qTail++] = idx - w; }
      if (y < h1 && frontFilled[idx + w] && dist[idx + w] === 255) { dist[idx + w] = nd; q[qTail++] = idx + w; }
    }
    const frontSnap = new Uint8ClampedArray(frontData);
    const backSnap = new Uint8ClampedArray(backData);
    const rampSpan = Math.max(1, R - 4);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const fi = row + x;
        const d = dist[fi];
        if (d >= R) continue;
        const mx = wLast - x;
        const bi = row + mx;
        if (!backFilled[bi]) continue;
        let wB, wF;
        if (d <= 4) {
          // Exact 50/50 color meet across z=0 seam band (eliminates vertical split on Vivi's hat & Cael's hair!)
          wB = 0.50;
          wF = 0.50;
        } else {
          let t = 1.0 - (d - 4) / rampSpan;
          t = t * t;
          wB = 0.50 * t;
          wF = 0.50 * t;
        }
        const fo = fi << 2, bo = bi << 2;
        backData[bo]     = (backSnap[bo]     * (1 - wB) + frontSnap[fo]     * wB + 0.5) | 0;
        backData[bo + 1] = (backSnap[bo + 1] * (1 - wB) + frontSnap[fo + 1] * wB + 0.5) | 0;
        backData[bo + 2] = (backSnap[bo + 2] * (1 - wB) + frontSnap[fo + 2] * wB + 0.5) | 0;
        frontData[fo]     = (frontSnap[fo]     * (1 - wF) + backSnap[bo]     * wF + 0.5) | 0;
        frontData[fo + 1] = (frontSnap[fo + 1] * (1 - wF) + backSnap[bo + 1] * wF + 0.5) | 0;
        frontData[fo + 2] = (frontSnap[fo + 2] * (1 - wF) + backSnap[bo + 2] * wF + 0.5) | 0;
      }
    }

    // Gentle 5-tap vertical denoise strictly on the outermost 4px rim band (prevents zebra side speckles)
    frontSnap.set(frontData);
    backSnap.set(backData);
    const vWeights = [1, 2, 4, 2, 1];
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const fi = row + x;
        if (dist[fi] > 4) continue;
        const mx = wLast - x;
        let fr = 0, fg = 0, fb = 0, fw = 0;
        let br = 0, bg = 0, bb = 0, bw = 0;
        for (let k = -2; k <= 2; k++) {
          const ny = y + k;
          if (ny < 0 || ny >= h) continue;
          const wt = vWeights[k + 2];
          const nfi = ny * w + x;
          if (frontFilled[nfi]) {
            const no = nfi << 2;
            fr += frontSnap[no] * wt; fg += frontSnap[no + 1] * wt; fb += frontSnap[no + 2] * wt; fw += wt;
          }
          const nbi = ny * w + mx;
          if (backFilled[nbi]) {
            const no = nbi << 2;
            br += backSnap[no] * wt; bg += backSnap[no + 1] * wt; bb += backSnap[no + 2] * wt; bw += wt;
          }
        }
        if (fw > 0) {
          const fo = fi << 2;
          frontData[fo]     = (fr / fw + 0.5) | 0;
          frontData[fo + 1] = (fg / fw + 0.5) | 0;
          frontData[fo + 2] = (fb / fw + 0.5) | 0;
        }
        const bi = row + mx;
        if (backFilled[bi] && bw > 0) {
          const bo = bi << 2;
          backData[bo]     = (br / bw + 0.5) | 0;
          backData[bo + 1] = (bg / bw + 0.5) | 0;
          backData[bo + 2] = (bb / bw + 0.5) | 0;
        }
      }
    }
  }

  // 4. Final 12px outer RGB bleed on both tiles (eliminates bilinear & mipmap dark rim bleeding)
  dilateRGBWithMask(frontData, w, h, frontFilled, 12);
  dilateRGBWithMask(backData, w, h, backFilled, 12);

  return {
    frontTile: { width: w, height: h, data: frontData },
    backTile: { width: w, height: h, data: backData },
  };
}

export function buildDualViewPBRAtlas(frontInput, backInput = null, opts = {}) {
  const texCap = Math.max(256, opts.maxTexSize ?? opts.atlasTileHeight ?? 512);
  let frontSrc = imageSourceToRGBA(frontInput, texCap);
  let backSrc = backInput ? imageSourceToRGBA(backInput, texCap) : null;

  if (!backSrc && opts.autoSplitTurnaround !== false) {
    const split = splitTurnaroundRGBA(frontSrc);
    if (split) {
      frontSrc = split.front;
      backSrc = split.back;
    }
  }
  const hasBackView = Boolean(backSrc);
  const aspect = frontSrc.width / Math.max(1, frontSrc.height);
  const maxDim = clamp(Math.round(opts.atlasTileHeight ?? 512), 64, 1024);
  const texH = aspect <= 1 ? maxDim : Math.max(64, Math.round(maxDim / aspect));
  const texW = aspect <= 1 ? Math.max(64, Math.round(maxDim * aspect)) : maxDim;
  const alphaThr = opts.alphaThreshold ?? 32;

  const frontRes = resampleRGBA(frontSrc, texW, texH);
  const backRaw = backSrc ? alignBackImageToFront(frontRes, resampleRGBA(backSrc, texW, texH), alphaThr) : synthesizeBackFromFront(frontRes);
  const { frontTile, backTile } = backfillAndHarmonizeDualTiles(frontRes, backRaw, hasBackView, alphaThr);

  const atlasW = texW * 2;
  const atlasH = texH;
  const atlasData = new Uint8ClampedArray(atlasW * atlasH * 4);
  const rowBytesF = texW * 4;
  const rowBytesAtlas = atlasW * 4;
  for (let y = 0; y < atlasH; y++) {
    const rowOffF = y * rowBytesF;
    const rowOffAtlas = y * rowBytesAtlas;
    atlasData.set(frontTile.data.subarray(rowOffF, rowOffF + rowBytesF), rowOffAtlas);
    atlasData.set(backTile.data.subarray(rowOffF, rowOffF + rowBytesF), rowOffAtlas + rowBytesF);
  }
  const atlasImg = { width: atlasW, height: atlasH, data: atlasData };
  const heightMap = computeFastHeightMap(atlasData, atlasW, atlasH);
  const pbr = generateFastPBRMaps(atlasImg, heightMap, {
    normalStrength: opts.normalStrength ?? 2.6,
    roughness: opts.roughness ?? 0.44,
    metallic: opts.metallic ?? 0.32,
    alphaThreshold: alphaThr,
    ...(opts.xlAccelerator !== undefined ? { xlAccelerator: opts.xlAccelerator } : {}),
  });
  const emissive = extractEmissiveMap(pbr.albedo, atlasW, atlasH, atlasData);

  // Skip unused split-channel buffers in WebGL2 pipelines that consume packed ORM directly
  let ao = null, roughness = null, metallic = null;
  if (opts.splitOrmChannels !== false) {
    const n = atlasW * atlasH;
    ao = new Uint8ClampedArray(n * 4);
    roughness = new Uint8ClampedArray(n * 4);
    metallic = new Uint8ClampedArray(n * 4);
    const ao32 = new Uint32Array(ao.buffer);
    const r32 = new Uint32Array(roughness.buffer);
    const m32 = new Uint32Array(metallic.buffer);
    const orm = pbr.orm;
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      const av = orm[o], rv = orm[o + 1], mv = orm[o + 2];
      ao32[i] = 0xff000000 | (av << 16) | (av << 8) | av;
      r32[i] = 0xff000000 | (rv << 16) | (rv << 8) | rv;
      m32[i] = 0xff000000 | (mv << 16) | (mv << 8) | mv;
    }
  }

  return {
    width: atlasW,
    height: atlasH,
    tileWidth: texW,
    tileHeight: texH,
    hasBackView,
    albedo: pbr.albedo,
    normal: pbr.normal,
    orm: pbr.orm,
    ao,
    roughness,
    metallic,
    emissive,
    depthRGBA: pbr.depthRGBA,
    heightMap,
  };
}

/**
 * Branch-isolated geodesic capsule skinning weights bound to any SE(3) rig archetype.
 * Uses flat Float32Arrays + part-bucketed lookup for >3x faster weight solving.
 */
export function computeArticulatedWeights(positions, rig, partLabels = null, bounds = null, opts = {}) {
  const vCount = (positions.length / 3) | 0;
  const b = bounds ?? computeMeshBounds({ positions });
  const H = Math.max(1e-4, (b.max[1] - b.min[1]) || 2.0);
  const invH = 1 / H;
  const minY = b.min[1];
  const nBones = rig.boneCount;
  const segs = rig.boneSegments;
  const skelType = rig.skeletonType || 'humanoid';
  const strictIsolation = opts.strictPartIsolation === true;
  const joints = new Uint16Array(vCount * 4);
  const weights = new Float32Array(vCount * 4);

  // Precompute flat segment arrays + per-part bone buckets
  const axA = new Float32Array(nBones), ayA = new Float32Array(nBones), azA = new Float32Array(nBones);
  const abxA = new Float32Array(nBones), abyA = new Float32Array(nBones), abzA = new Float32Array(nBones);
  const invLenSqA = new Float32Array(nBones);
  const invTwoSigSqA = new Float32Array(nBones);
  const bgA = new Uint8Array(nBones);
  const maxPG = 12;
  const bonesByPart = Array.from({ length: maxPG }, () => []);
  const allBones = new Int32Array(nBones);
  for (let bi = 0; bi < nBones; bi++) {
    const seg = segs[bi];
    const ax = seg.start[0], ay = seg.start[1], az = seg.start[2];
    const abx = seg.end[0] - ax, aby = seg.end[1] - ay, abz = seg.end[2] - az;
    const lenSq = abx * abx + aby * aby + abz * abz;
    const s = Math.max(1e-4, seg.sigma);
    axA[bi] = ax; ayA[bi] = ay; azA[bi] = az;
    abxA[bi] = abx; abyA[bi] = aby; abzA[bi] = abz;
    invLenSqA[bi] = lenSq > 1e-12 ? (1 / lenSq) : 0;
    invTwoSigSqA[bi] = 1 / (2 * s * s);
    const pg = seg.partGroup || 0;
    bgA[bi] = pg;
    if (pg > 0 && pg < maxPG) bonesByPart[pg].push(bi);
    allBones[bi] = bi;
  }

  const lSh = skelType !== 'quadruped' ? segs[6]?.start : null;
  const rSh = skelType !== 'quadruped' ? segs[10]?.start : null;
  const lHip = skelType !== 'quadruped' ? segs[13]?.start : null;
  const rHip = skelType !== 'quadruped' ? segs[16]?.start : null;
  const nk = segs[3]?.start;

  for (let v = 0; v < vCount; v++) {
    const o = v * 3;
    const x = positions[o];
    const y = positions[o + 1];
    const z = positions[o + 2];
    const pGroup = partLabels ? partLabels[v] : 0;

    // Strict isolation fast-path: inspect only the 1-4 bones belonging to vertex's anatomical part
    const bucket = (strictIsolation && pGroup > 0 && pGroup < maxPG && bonesByPart[pGroup].length > 0)
      ? bonesByPart[pGroup]
      : allBones;
    const bLen = bucket.length;

    let t0 = -1, t1 = -1, t2 = -1, t3 = -1;
    let i0 = 0, i1 = 0, i2 = 0, i3 = 0;
    const yRel = (pGroup === 0) ? (y - minY) * invH : 0;

    for (let k = 0; k < bLen; k++) {
      const bi = bucket[k];
      const apx = x - axA[bi], apy = y - ayA[bi], apz = z - azA[bi];
      const ils = invLenSqA[bi];
      let t = ils > 0 ? (apx * abxA[bi] + apy * abyA[bi] + apz * abzA[bi]) * ils : 0;
      if (t < 0) t = 0; else if (t > 1) t = 1;
      const dx = apx - abxA[bi] * t, dy = apy - abyA[bi] * t, dz = apz - abzA[bi] * t;
      const d2 = dx * dx + dy * dy + dz * dz;
      let w = Math.exp(-d2 * invTwoSigSqA[bi]);

      if (pGroup > 0) {
        if (!strictIsolation && bgA[bi] !== pGroup) {
          let jointFade = 0.0;
          if (skelType !== 'quadruped') {
            if (pGroup === 1 && bi === 2 && nk) jointFade = clamp(1 - Math.hypot(x - nk[0], y - nk[1], z - nk[2]) / (0.095 * H), 0, 1) * 0.45;
            else if (pGroup === 2 && bi === 3 && nk) jointFade = clamp(1 - Math.hypot(x - nk[0], y - nk[1], z - nk[2]) / (0.095 * H), 0, 1) * 0.45;
            else if (pGroup === 2 && bi === 5 && lSh) jointFade = clamp(1 - Math.hypot(x - lSh[0], y - lSh[1], z - lSh[2]) / (0.095 * H), 0, 1) * 0.25;
            else if (pGroup === 2 && bi === 9 && rSh) jointFade = clamp(1 - Math.hypot(x - rSh[0], y - rSh[1], z - rSh[2]) / (0.095 * H), 0, 1) * 0.25;
            else if (pGroup === 3 && bi === 2 && lSh) jointFade = clamp(1 - Math.hypot(x - lSh[0], y - lSh[1], z - lSh[2]) / (0.085 * H), 0, 1) * 0.28;
            else if (pGroup === 4 && bi === 2 && rSh) jointFade = clamp(1 - Math.hypot(x - rSh[0], y - rSh[1], z - rSh[2]) / (0.085 * H), 0, 1) * 0.28;
            else if (pGroup === 5 && bi === 0 && lHip) jointFade = clamp(1 - Math.hypot(x - lHip[0], y - lHip[1], z - lHip[2]) / (0.095 * H), 0, 1) * 0.35;
            else if (pGroup === 6 && bi === 0 && rHip) jointFade = clamp(1 - Math.hypot(x - rHip[0], y - rHip[1], z - rHip[2]) / (0.095 * H), 0, 1) * 0.35;
          }
          w *= jointFade;
        }
      } else if (skelType !== 'quadruped') {
        if (bi >= 5 && bi <= 8 && x < -0.02 * H) w *= 0.01;
        if (bi >= 9 && bi <= 12 && x > 0.02 * H) w *= 0.01;
        if (bi >= 13 && bi <= 15 && (x < -0.015 * H || yRel > 0.54)) w *= 0.005;
        if (bi >= 16 && bi <= 18 && (x > 0.015 * H || yRel > 0.54)) w *= 0.005;
        if (bi === 19 && (z > -0.04 * H || yRel < 0.38 || yRel > 0.85)) w *= 0.02;
      }

      if (skelType !== 'quadruped' && bi === 19 && z >= 0) w *= 0.01;

      if (w > t0) {
        t3 = t2; i3 = i2; t2 = t1; i2 = i1; t1 = t0; i1 = i0; t0 = w; i0 = bi;
      } else if (w > t1) {
        t3 = t2; i3 = i2; t2 = t1; i2 = i1; t1 = w; i1 = bi;
      } else if (w > t2) {
        t3 = t2; i3 = i2; t2 = w; i2 = bi;
      } else if (w > t3) {
        t3 = w; i3 = bi;
      }
    }

    const w0 = t0 > 0 ? t0 : 0, w1 = t1 > 0 ? t1 : 0, w2 = t2 > 0 ? t2 : 0, w3 = t3 > 0 ? t3 : 0;
    const sum = w0 + w1 + w2 + w3;
    const vo = v * 4;
    if (sum > 1e-12) {
      const inv = 1 / sum;
      joints[vo] = i0; joints[vo + 1] = i1; joints[vo + 2] = i2; joints[vo + 3] = i3;
      weights[vo] = w0 * inv; weights[vo + 1] = w1 * inv; weights[vo + 2] = w2 * inv; weights[vo + 3] = w3 * inv;
    } else {
      joints[vo] = bucket[0] ?? 0; joints[vo + 1] = 0; joints[vo + 2] = 0; joints[vo + 3] = 0;
      weights[vo] = 1; weights[vo + 1] = 0; weights[vo + 2] = 0; weights[vo + 3] = 0;
    }
  }

  return { joints, weights };
}

/**
 * Strategy 'articulated': builds a watertight 360° dual-view (Front + Back atlas)
 * articulated 3D mesh bound to an adaptive 20-bone SE(3) DQS skeletal rig.
 */
/**
 * Dedicated lateral-to-3D quadruped mesh builder:
 * builds central head(1), torso(2), tail(3) plus PAIRED left/right legs flLeg(4), frLeg(5), blLeg(6), brLeg(7)
 * + 6 spherical joint caps, then applies proper +90 deg Y rotation (x',y',z')=(z,y,-x) so head faces +Z.
 */
function buildQuadrupedRigMesh(image, analysis, mask, hm, opts = {}) {
  const w = image.width;
  const h = image.height;
  const data = image.data;
  const { halfW, halfH } = spanScale(w, h, opts.srcAspect);
  const xAt = (x) => ((w > 1 ? x / (w - 1) : 0.5) - 0.5) * 2 * halfW;
  const yAt = (y) => (0.5 - (h > 1 ? y / (h - 1) : 0.5)) * 2 * halfH;

  const { rig, partMap: sideMap, landmarks } = detectQuadrupedLandmarks(mask, w, h, opts);
  const tomo = computeTomographyField(mask, hm, w, h, {
    depthRatio: opts.depthRatio ?? 0.64,
    maxChordRatio: opts.maxChordRatio ?? 0.22,
    smoothPasses: 2,
    srcAspect: opts.srcAspect,
    ...(opts.xlAccelerator !== undefined ? { xlAccelerator: opts.xlAccelerator } : {}),
  });
  const tomoZ = tomo.zHalf;
  const maxZ = Math.max(0.06, tomo.maxZ || 0.16);
  const worldH = landmarks.worldH;
  const legHalfW = landmarks.legHalfW;

  const halfThick = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      const isEdge = x === 0 || y === 0 || x === w - 1 || y === h - 1
        || !mask[i - 1] || !mask[i + 1] || !mask[i - w] || !mask[i + w];
      if (isEdge) {
        halfThick[i] = 0.0;
      } else {
        const sp = sideMap[i];
        const m = sp === 2 ? 1.18 : (sp === 1 ? 0.96 : (sp === 3 ? 0.72 : 0.72));
        halfThick[i] = Math.max(0.010, tomoZ[i] * m + (hm[i] - 0.35) * maxZ * 0.08);
      }
    }
  }

  const mb = createMeshBuilder(Math.max(1024, w * h * 2 + 2000), Math.max(3072, w * h * 4 + 4000));
  const submeshes = [];
  const pushV = mb.pushV;
  const emitTri = mb.emitTri;

  const cutDistBuf = new Uint8Array(w * h);
  const bfsQueue = new Int32Array(w * h);
  const CUT_BEVEL = [0.0, 0.45, 0.72, 0.88, 0.97, 1.0];

  // Build one closed slab submesh from a side-profile mask at lateral offset `latCenter` with depth scale `depthScale`
  const emitSidePart = (id, partGroup, sourceGroup, latCenter, depthScale, dilatePasses = 0) => {
    const pMask = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) if (sideMap[i] === sourceGroup) pMask[i] = 1;
    for (let pass = 0; pass < dilatePasses; pass++) {
      const next = new Uint8Array(pMask);
      for (let y = 1; y < h - 1; y++) {
        const row = y * w;
        for (let x = 1; x < w - 1; x++) {
          const i = row + x;
          if (pMask[i] || !mask[i]) continue;
          if (sideMap[i] !== 2) continue;
          if (pMask[i - 1] || pMask[i + 1] || pMask[i - w] || pMask[i + w]) next[i] = 1;
        }
      }
      pMask.set(next);
    }

    cutDistBuf.fill(255);
    let qH = 0, qT = 0;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = row + x;
        if (!pMask[i]) continue;
        if ((x > 0 && !pMask[i - 1] && mask[i - 1]) || (x + 1 < w && !pMask[i + 1] && mask[i + 1])
          || (y > 0 && !pMask[i - w] && mask[i - w]) || (y + 1 < h && !pMask[i + w] && mask[i + w])) {
          cutDistBuf[i] = 0;
          bfsQueue[qT++] = i;
        }
      }
    }
    while (qH < qT) {
      const idx = bfsQueue[qH++];
      const nd = cutDistBuf[idx] + 1;
      if (nd > 4) continue;
      const y = (idx / w) | 0, x = idx - y * w;
      if (x > 0 && pMask[idx - 1] && cutDistBuf[idx - 1] === 255) { cutDistBuf[idx - 1] = nd; bfsQueue[qT++] = idx - 1; }
      if (x + 1 < w && pMask[idx + 1] && cutDistBuf[idx + 1] === 255) { cutDistBuf[idx + 1] = nd; bfsQueue[qT++] = idx + 1; }
      if (y > 0 && pMask[idx - w] && cutDistBuf[idx - w] === 255) { cutDistBuf[idx - w] = nd; bfsQueue[qT++] = idx - w; }
      if (y + 1 < h && pMask[idx + w] && cutDistBuf[idx + w] === 255) { cutDistBuf[idx + w] = nd; bfsQueue[qT++] = idx + w; }
    }

    const vStart = mb.vCount;
    const iStart = mb.iCount;
    const frontIdx = new Int32Array(w * h).fill(-1);
    const backIdx = new Int32Array(w * h).fill(-1);
    const fStart = vStart;
    for (let y = 0; y < h; y++) {
      const vNorm = h > 1 ? y / (h - 1) : 0.5;
      const py = yAt(y);
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!pMask[i]) continue;
        const isEdge = x === 0 || y === 0 || x === w - 1 || y === h - 1
          || !pMask[i - 1] || !pMask[i + 1] || !pMask[i - w] || !pMask[i + w];
        const bevel = isEdge ? 0.0 : (cutDistBuf[i] < CUT_BEVEL.length ? CUT_BEVEL[cutDistBuf[i]] : 1.0);
        const z = latCenter + halfThick[i] * depthScale * bevel;
        const uNorm = w > 1 ? x / (w - 1) : 0.5;
        const uF = clamp(uNorm, 0.004, 0.996) * 0.5;
        const o = i * 4;
        frontIdx[i] = pushV(xAt(x), py, z, 0, 0, 1, uF, vNorm, data[o] / 255, data[o + 1] / 255, data[o + 2] / 255, partGroup);
      }
    }
    const fEnd = mb.vCount;
    const bStart = fEnd;
    for (let y = 0; y < h; y++) {
      const vNorm = h > 1 ? y / (h - 1) : 0.5;
      const py = yAt(y);
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!pMask[i]) continue;
        const isEdge = x === 0 || y === 0 || x === w - 1 || y === h - 1
          || !pMask[i - 1] || !pMask[i + 1] || !pMask[i - w] || !pMask[i + w];
        const bevel = isEdge ? 0.0 : (cutDistBuf[i] < CUT_BEVEL.length ? CUT_BEVEL[cutDistBuf[i]] : 1.0);
        const z = latCenter - halfThick[i] * depthScale * bevel;
        const uNorm = w > 1 ? x / (w - 1) : 0.5;
        const uB = 0.5 + (1.0 - clamp(uNorm, 0.004, 0.996)) * 0.5;
        const o = i * 4;
        backIdx[i] = pushV(xAt(x), py, z, 0, 0, -1, uB, vNorm, data[o] / 255, data[o + 1] / 255, data[o + 2] / 255, partGroup);
      }
    }
    const bEnd = mb.vCount;

    const emitGrid = (grid, flip) => {
      const startI = mb.iCount;
      for (let y = 0; y < h - 1; y++) {
        for (let x = 0; x < w - 1; x++) {
          const i00 = y * w + x, i10 = i00 + 1, i01 = i00 + w, i11 = i01 + 1;
          const cnt = pMask[i00] + pMask[i10] + pMask[i01] + pMask[i11];
          if (cnt === 4) {
            if (!flip) { emitTri(grid[i00], grid[i01], grid[i11]); emitTri(grid[i00], grid[i11], grid[i10]); }
            else { emitTri(grid[i00], grid[i11], grid[i01]); emitTri(grid[i00], grid[i10], grid[i11]); }
          } else if (cnt === 3) {
            if (!pMask[i00]) flip ? emitTri(grid[i10], grid[i11], grid[i01]) : emitTri(grid[i10], grid[i01], grid[i11]);
            else if (!pMask[i10]) flip ? emitTri(grid[i00], grid[i11], grid[i01]) : emitTri(grid[i00], grid[i01], grid[i11]);
            else if (!pMask[i01]) flip ? emitTri(grid[i00], grid[i10], grid[i11]) : emitTri(grid[i00], grid[i11], grid[i10]);
            else flip ? emitTri(grid[i00], grid[i10], grid[i01]) : emitTri(grid[i00], grid[i01], grid[i10]);
          }
        }
      }
      return { startI, countI: mb.iCount - startI };
    };
    const fInfo = emitGrid(frontIdx, false);
    const bInfo = emitGrid(backIdx, true);

    const smoothLocal = (sV, eV, sI, cI) => {
      if (cI <= 0 || eV <= sV) return;
      const lv = eV - sV;
      const lp = mb.pos.subarray(sV * 3, eV * 3);
      const si = new Uint32Array(cI);
      const srcIdx = mb.idx;
      for (let k = 0; k < cI; k++) si[k] = srcIdx[sI + k] - sV;
      const sm = computeSmoothNormals(lp, si);
      const dstN = mb.nrm;
      for (let v = 0; v < lv; v++) {
        const o = (sV + v) * 3;
        const lo = v * 3;
        const l = Math.hypot(sm[lo], sm[lo + 1], sm[lo + 2]) || 1;
        dstN[o] = sm[lo] / l; dstN[o + 1] = sm[lo + 1] / l; dstN[o + 2] = sm[lo + 2] / l;
      }
    };
    smoothLocal(fStart, fEnd, fInfo.startI, fInfo.countI);
    smoothLocal(bStart, bEnd, bInfo.startI, bInfo.countI);

    submeshes.push({
      id,
      partGroup,
      vertexStart: vStart,
      vertexCount: bEnd - vStart,
      indexStart: iStart,
      indexCount: mb.iCount - iStart,
    });
  };

  // Emit 7 closed watertight quadruped submeshes (head, torso, tail, flLeg, frLeg, blLeg, brLeg)
  emitSidePart('head', 1, 1, 0, 1.0, 1);
  emitSidePart('torso', 2, 2, 0, 1.15, 0);
  emitSidePart('tail', 3, 3, 0, 0.72, 1);
  emitSidePart('flLeg', 4, 4, legHalfW, 0.86, 2);
  emitSidePart('frLeg', 5, 4, -legHalfW, 0.86, 2);
  emitSidePart('blLeg', 6, 5, legHalfW, 0.90, 2);
  emitSidePart('brLeg', 7, 5, -legHalfW, 0.90, 2);

  // Rotate geometry +90 deg around Y (x', y', z') = (z, y, -x) so head faces +Z forward!
  const vCountRaw = mb.vCount;
  for (let v = 0; v < vCountRaw; v++) {
    const o = v * 3;
    const ox = mb.pos[o], oy = mb.pos[o + 1], oz = mb.pos[o + 2];
    mb.pos[o] = oz; mb.pos[o + 1] = oy; mb.pos[o + 2] = -ox;
    const nx = mb.nrm[o], ny = mb.nrm[o + 1], nz = mb.nrm[o + 2];
    mb.nrm[o] = nz; mb.nrm[o + 1] = ny; mb.nrm[o + 2] = -nx;
  }

  // Emit 6 spherical joint caps directly in final rotated (+Z forward) coordinates
  const capStartV = mb.vCount;
  const capStartI = mb.iCount;
  const rp = rig.restBonePos;
  const emitCap = (cx, cy, cz, rx, ry, rz, pBone, cBone, uRef, vRef) => {
    const segLon = 10, segLat = 3;
    const px = clamp(Math.round(uRef * (w - 1)), 0, w - 1);
    const py = clamp(Math.round(vRef * (h - 1)), 0, h - 1);
    const o = (py * w + px) * 4;
    const cr = (data[o] / 255) * 0.82, cg = (data[o + 1] / 255) * 0.82, cb = (data[o + 2] / 255) * 0.82;
    const uAtlas = clamp(uRef, 0.01, 0.99) * 0.5;
    const vAtlas = clamp(vRef, 0.01, 0.99);
    const rings = [];
    for (let lat = 0; lat <= segLat; lat++) {
      const phi = -Math.PI * 0.5 + (lat / segLat) * Math.PI;
      const cp = Math.cos(phi), sp = Math.sin(phi);
      const row = [];
      for (let lon = 0; lon <= segLon; lon++) {
        const th = (lon / segLon) * Math.PI * 2;
        const lx = Math.cos(th) * cp, ly = sp, lz = Math.sin(th) * cp;
        const id = pushV(cx + lx * rx, cy + ly * ry, cz + lz * rz, lx, ly, lz, uAtlas, vAtlas, cr, cg, cb, 0);
        mb.pushCapWeight(id, pBone, cBone, 0.5, 0.5);
        row.push(id);
      }
      rings.push(row);
    }
    for (let lat = 0; lat < segLat; lat++) {
      for (let lon = 0; lon < segLon; lon++) {
        const a = rings[lat][lon], b = rings[lat][lon + 1], c = rings[lat + 1][lon + 1], d = rings[lat + 1][lon];
        emitTri(a, c, b); emitTri(a, d, c);
      }
    }
  };
  const qCaps = [
    { name: 'neck', i: 3, p: 2, c: 3, r: 0.09, u: 0.24, v: 0.30 },
    { name: 'tailRoot', i: 5, p: 0, c: 5, r: 0.06, u: 0.78, v: 0.44 },
    { name: 'flHip', i: 8, p: 2, c: 8, r: 0.085, u: 0.34, v: 0.56 },
    { name: 'frHip', i: 11, p: 2, c: 11, r: 0.085, u: 0.34, v: 0.56 },
    { name: 'blHip', i: 14, p: 0, c: 14, r: 0.095, u: 0.66, v: 0.56 },
    { name: 'brHip', i: 17, p: 0, c: 17, r: 0.095, u: 0.66, v: 0.56 },
  ];
  for (const qc of qCaps) {
    const r = qc.r * 0.78 * worldH;
    const isLegCap = qc.name.endsWith('Hip');
    const rx = isLegCap ? Math.min(r, legHalfW * 0.82) : r;
    emitCap(rp[qc.i * 3], rp[qc.i * 3 + 1], rp[qc.i * 3 + 2], rx, r, r, qc.p, qc.c, qc.u, qc.v);
  }
  const capEndV = mb.vCount;
  submeshes.push({
    id: 'jointCaps',
    partGroup: 0,
    vertexStart: capStartV,
    vertexCount: capEndV - capStartV,
    indexStart: capStartI,
    indexCount: mb.iCount - capStartI,
    caps: qCaps.map((q) => q.name),
  });

  const { positions, normals, uvs, colors, partLabels, indices } = mb.finalize();
  const bounds = computeMeshBounds({ positions });
  const { joints, weights } = computeArticulatedWeights(positions, rig, partLabels, bounds, { strictPartIsolation: true });
  for (let k = 0; k < mb.capCount; k++) {
    const o4 = mb.capVId[k] * 4;
    joints[o4] = mb.capJ0[k]; joints[o4 + 1] = mb.capJ1[k]; joints[o4 + 2] = 0; joints[o4 + 3] = 0;
    weights[o4] = mb.capW0[k]; weights[o4 + 1] = mb.capW1[k]; weights[o4 + 2] = 0; weights[o4 + 3] = 0;
  }
  const tangents = computeTangents(positions, normals, uvs, indices);
  const mesh = createMesh({ positions, normals, uvs, tangents, indices });
  mesh.colors = colors;
  mesh.joints = joints;
  mesh.weights = weights;
  mesh.partLabels = partLabels;
  mesh.submeshes = submeshes;
  mesh.rig = rig;
  mesh.clips = createHumanoidAnimationClips(rig);
  mesh.rigMeta = {
    skeletonType: 'quadruped',
    boneCount: rig.boneCount,
    submeshCount: 7,
    jointCapCount: qCaps.length,
    hasBackView: Boolean(opts.backImage),
    technique: 'articulated-quadruped-7part-se3-dqs',
    landmarks,
  };
  return mesh;
}

/**
 * Strategy 'articulated': builds a watertight 360° dual-view (Front + Back atlas)
 * articulated 3D mesh bound to an adaptive SE(3) DQS skeletal rig:
 * humanoid (20b/6p/5c), winged (26b/8p/7c), mech (22b/8p/7c), or quadruped (20b/7p/6c).
 */
export function buildArticulatedRigMesh(image, analysis, opts = {}) {
  const w = image.width;
  const h = image.height;
  const rawMask = analysis.mask;
  const mask = despeckleForeground(rawMask, w, h, Math.max(1, Math.round((w * h) * 0.0005)));
  const fgCheck = (() => { let c = 0; for (let i = 0; i < w * h; i++) if (mask[i]) c++; return c; })();
  if (fgCheck === 0 || w < 2 || h < 2) {
    const emptyRig = detectHumanoidLandmarks(new Uint8Array(Math.max(4, w * h)).fill(1), Math.max(2, w), Math.max(2, h), { srcAspect: opts.srcAspect }).rig;
    const positions = new Float32Array([-0.2, -0.5, 0, 0.2, -0.5, 0, 0, 0.5, 0]);
    const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
    const uvs = new Float32Array([0.1, 1, 0.4, 1, 0.25, 0]);
    const indices = new Uint16Array([0, 1, 2]);
    const tangents = computeTangents(positions, normals, uvs, indices);
    const emptyMesh = createMesh({ positions, normals, uvs, tangents, indices });
    emptyMesh.colors = new Float32Array([0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
    emptyMesh.joints = new Uint16Array(12);
    emptyMesh.weights = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
    emptyMesh.partLabels = new Uint8Array([2, 2, 1]);
    emptyMesh.rig = emptyRig;
    emptyMesh.clips = createHumanoidAnimationClips(emptyRig);
    emptyMesh.rigMeta = { skeletonType: 'humanoid', boneCount: emptyRig.boneCount, hasBackView: false, technique: 'articulated-empty' };
    return emptyMesh;
  }
  const hm = analysis.heightMap;
  const reqSkel = opts.skeletonType || 'auto';
  const bbQuick = reqSkel === 'auto' ? maskBBox(mask, w, h) : null;
  const resolvedType = reqSkel === 'auto'
    ? ((bbQuick.fgW / Math.max(1, bbQuick.fgH)) > 1.18 ? 'quadruped' : 'humanoid')
    : reqSkel;

  if (resolvedType === 'quadruped') {
    return buildQuadrupedRigMesh(image, analysis, mask, hm, opts);
  }

  const { halfW, halfH } = spanScale(w, h, opts.srcAspect);
  const xAt = (x) => ((w > 1 ? x / (w - 1) : 0.5) - 0.5) * 2 * halfW;
  const yAt = (y) => (0.5 - (h > 1 ? y / (h - 1) : 0.5)) * 2 * halfH;

  // 1. Detect anatomical landmarks & fit SE(3) archetype skeleton
  const { rig, partMap, landmarks } = detectArchetypeLandmarks(mask, w, h, { srcAspect: opts.srcAspect, skeletonType: resolvedType });

  // 2. Compute isotropic 8-ray tomography thickness field (already in world units!)
  const tomo = computeTomographyField(mask, hm, w, h, {
    depthRatio: opts.depthRatio ?? (resolvedType === 'mech' ? 0.72 : 0.68),
    maxChordRatio: opts.maxChordRatio ?? (resolvedType === 'mech' ? 0.24 : 0.20),
    smoothPasses: 2,
    srcAspect: opts.srcAspect,
    ...(opts.xlAccelerator !== undefined ? { xlAccelerator: opts.xlAccelerator } : {}),
  });
  const tomoZ = tomo.zHalf;
  const maxZ = Math.max(0.06, tomo.maxZ || 0.16);

  // 3. Per-Part Anatomical Cross-Sectional Volume Calibration + Bridged Garment Detection
  const isMech = resolvedType === 'mech';
  const isWinged = resolvedType === 'winged';
  const worldPerPx = (2 * halfW) / Math.max(1, w - 1);
  const wH = Math.max(0.2, landmarks.worldH);
  const yTopPx = landmarks.bbox.yTop;
  const fgH = Math.max(4, landmarks.bbox.h);
  const hipRel = landmarks.hipRel ?? Math.max(((landmarks.armpitY - landmarks.crownY) * (h - 1) / fgH) + 0.06, ((landmarks.crotchY - landmarks.crownY) * (h - 1) / fgH) - 0.05);
  const yBotPx = landmarks.bbox.yBot;
  const hipYPx = yTopPx + Math.round(fgH * hipRel);

  // Detect continuous lower-garment rows (skirt/dress/robe/coat) where lLeg(5) & rLeg(6) touch directly
  const bridgedLegRow = new Uint8Array(h);
  const bridgeXL = new Int16Array(h).fill(-1);
  const bridgeXR = new Int16Array(h).fill(-1);
  const legBridgePx = new Uint8Array(w * h);
  for (let y = Math.max(0, hipYPx); y <= Math.min(h - 1, yBotPx); y++) {
    const row = y * w;
    let foundAdj = false;
    let adjX = -1;
    for (let x = 0; x < w - 1; x++) {
      const a = partMap[row + x], b = partMap[row + x + 1];
      if ((a === 5 && b === 6) || (a === 6 && b === 5)) {
        foundAdj = true;
        adjX = x;
        break;
      }
    }
    if (!foundAdj) continue;
    // Expand outward along contiguous leg pixels (5 or 6) across the garment midline
    let xl = adjX, xr = adjX + 1;
    while (xl > 0 && (partMap[row + xl - 1] === 5 || partMap[row + xl - 1] === 6)) xl--;
    while (xr + 1 < w && (partMap[row + xr + 1] === 5 || partMap[row + xr + 1] === 6)) xr++;
    // Require meaningful garment span so a single stray pixel doesn't trigger bridge mode
    if (xr - xl + 1 >= Math.max(6, Math.round(w * 0.08))) {
      bridgedLegRow[y] = 1;
      bridgeXL[y] = xl;
      bridgeXR[y] = xr;
      for (let x = xl; x <= xr; x++) legBridgePx[row + x] = 1;
    }
  }

  // Per-pixel contiguous same-part horizontal run bounds for head, torso, legs
  const runXL = new Int16Array(w * h);
  const runXR = new Int16Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let x = 0;
    while (x < w) {
      const p = partMap[row + x];
      if (!mask[row + x] || p === 0) { x++; continue; }
      const x0 = x;
      while (x < w && mask[row + x] && partMap[row + x] === p) x++;
      const x1 = x - 1;
      for (let k = x0; k <= x1; k++) {
        runXL[row + k] = x0;
        runXR[row + k] = x1;
      }
    }
  }

  const multRaw = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const p = partMap[i];
    if (p === 1) multRaw[i] = isMech ? 1.12 : 1.18;
    else if (p === 2) multRaw[i] = isMech ? 1.18 : 0.96;
    else if (p === 3 || p === 4) multRaw[i] = isMech ? 1.06 : 0.95;
    else if (p === 5 || p === 6) multRaw[i] = isMech ? 1.12 : 0.98;
    else if (p === 7 || p === 8) multRaw[i] = isWinged ? 0.46 : (isMech ? 1.16 : 0.0);
    else multRaw[i] = 0.0;
  }
  const mult = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      let s = 0, c = 0;
      for (let dy = -2; dy <= 2; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          const ni = ny * w + nx;
          if (mask[ni]) { s += multRaw[ni]; c++; }
        }
      }
      mult[i] = c > 0 ? s / c : 1.0;
    }
  }

  const halfThickRaw = new Float32Array(w * h);
  const zCenterRaw = new Float32Array(w * h);
  const edgeMask = new Uint8Array(w * h);
  const effDepthRatio = Math.max(0.35, opts.depthRatio ?? (isMech ? 0.72 : 0.68));
  const armCylScale = (isMech ? 1.24 : 1.28) / effDepthRatio;
  const maxTorsoHalfZ = (isMech ? 0.145 : 0.122) * wH;
  const maxGarmentHalfZ = (isMech ? 0.126 : 0.106) * wH;
  const maxArmHalfZ = (isMech ? 0.115 : 0.088) * wH;
  const neckRelH = landmarks.neckRel ?? ((landmarks.neckY - landmarks.crownY) * (h - 1) / fgH);

  // Vertically-smoothed per-row anatomical half-widths (eliminates corrugated accordion Z-ripples on 3/4 & 90° profile)
  const partRawRx = [null, new Float32Array(h), new Float32Array(h), null, null, new Float32Array(h), new Float32Array(h)];
  const bridgeRawRx = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    if (bridgedLegRow[y]) bridgeRawRx[y] = 0.5 * (bridgeXR[y] - bridgeXL[y] + 1) * worldPerPx;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      if (!mask[i]) continue;
      const p = partMap[i];
      if (p !== 1 && p !== 2 && p !== 5 && p !== 6) continue;
      if ((p === 5 || p === 6) && legBridgePx[i]) continue;
      const rVal = 0.5 * (runXR[i] - runXL[i] + 1) * worldPerPx;
      if (rVal > partRawRx[p][y]) partRawRx[p][y] = rVal;
    }
  }
  const smooth1DRx = (raw, radius) => {
    const out = new Float32Array(h);
    for (let y = 0; y < h; y++) {
      if (raw[y] <= 0) continue;
      let sum = 0, cnt = 0;
      const y0 = Math.max(0, y - radius), y1 = Math.min(h - 1, y + radius);
      for (let yy = y0; yy <= y1; yy++) {
        if (raw[yy] > 0) { sum += raw[yy]; cnt++; }
      }
      out[y] = cnt > 0 ? sum / cnt : raw[y];
    }
    return out;
  };
  const partSmoothRx = [null, smooth1DRx(partRawRx[1], 4), smooth1DRx(partRawRx[2], 6), null, null, smooth1DRx(partRawRx[5], 6), smooth1DRx(partRawRx[6], 6)];
  const bridgeSmoothRx = smooth1DRx(bridgeRawRx, 6);

  // Measure waist/torso anchor half-depth so bridged skirts/coats transition smoothly with ZERO bubble shelf!
  const waistAnchorZ = (isMech ? 0.118 : 0.096) * wH;
  // Find lowest bridged row so garment hem tapers gently back toward leg thickness
  let maxBridgedY = hipYPx;
  for (let y = hipYPx; y <= yBotPx; y++) if (bridgedLegRow[y]) maxBridgedY = y;
  const bridgeSpanY = Math.max(4, maxBridgedY - hipYPx);

  for (let y = 0; y < h; y++) {
    const row = y * w;
    const yRel = (y - yTopPx) / fgH;
    const tLeg = clamp((yRel - hipRel) / Math.max(0.08, 1.0 - hipRel), 0, 1);
    const soleFade = clamp((yBotPx - y) / Math.max(2, fgH * 0.03), 0.35, 1.0);
    // Smooth C-infinity dome for head (eliminates piecewise brow/chin kink at 90° profile)
    const tHead = clamp(yRel / Math.max(0.06, neckRelH), 0, 1);
    const headProfile = Math.pow(Math.sin(clamp(tHead * 0.88 + 0.10, 0.08, 0.98) * Math.PI), 0.45);
    // Smooth foot/boot forward profile (shifts boot center slightly +Z)
    const footW = (tLeg > 0.82 && !isWinged) ? Math.sin(clamp((tLeg - 0.82) / 0.18, 0, 1) * Math.PI) : 0;
    // Smooth garment hem taper near bottom of skirt/coat
    const tBridge = clamp((y - hipYPx) / bridgeSpanY, 0, 1);
    const garmentTaper = 1.0 - 0.20 * (tBridge * tBridge);

    for (let x = 0; x < w; x++) {
      const i = row + x;
      if (!mask[i]) continue;
      const isEdge = x === 0 || y === 0 || x === w - 1 || y === h - 1
        || !mask[i - 1] || !mask[i + 1] || !mask[i - w] || !mask[i + w];
      edgeMask[i] = isEdge ? 1 : 0;
      if (isEdge) {
        halfThickRaw[i] = 0.0; // Pinched watertight seam at z = 0!
        zCenterRaw[i] = 0.0;
        continue;
      }

      const p = partMap[i];
      const micro = (hm[i] - 0.35) * maxZ * 0.06;
      let zVal = tomoZ[i] * mult[i];

      if (p === 1) {
        // Head: natural rounded cranium ellipsoid with smooth C-infinity dome & subtle curvature
        const xl = runXL[i], xr = runXR[i];
        const runPx = Math.max(1, xr - xl + 1);
        const localRx = 0.5 * runPx * worldPerPx;
        const rx = partSmoothRx[1][y] > 0 ? (0.85 * partSmoothRx[1][y] + 0.15 * localRx) : localRx;
        const mid = 0.5 * (xl + xr);
        const u = clamp((x - mid) / Math.max(0.5, 0.5 * (runPx - 1)), -1, 1);
        const ellip = Math.sqrt(Math.max(0, 1 - u * u));
        const targetR = clamp(rx * (isMech ? 1.04 : 0.94), 0.068 * wH, 0.106 * wH);
        zVal = targetR * Math.pow(ellip, 0.84) * headProfile + micro * 0.30;
        zCenterRaw[i] = Math.sin(clamp(tHead, 0, 1) * Math.PI) * 0.004 * wH * ellip;
      } else if (p === 2) {
        // Torso: athletic rounded oval chest/waist transitioning cleanly into neck & hips with sculpted S-curve
        const xl = runXL[i], xr = runXR[i];
        const runPx = Math.max(1, xr - xl + 1);
        const localRx = 0.5 * runPx * worldPerPx;
        const rx = partSmoothRx[2][y] > 0 ? (0.85 * partSmoothRx[2][y] + 0.15 * localRx) : localRx;
        const mid = 0.5 * (xl + xr);
        const u = clamp((x - mid) / Math.max(0.5, 0.5 * (runPx - 1)), -1, 1);
        const ellip = Math.sqrt(Math.max(0, 1 - u * u));
        const zRatio = isMech ? 0.84 : 0.78;
        const cylZ = clamp(rx * zRatio, 0.072 * wH, maxTorsoHalfZ) * Math.pow(ellip, 0.84);
        const chestSwell = Math.sin(clamp((yRel - 0.16) / 0.30, 0, 1) * Math.PI) * 0.014 * wH * ellip;
        zVal = cylZ + chestSwell + micro * 0.35;
        const torsoForward = Math.sin(clamp((yRel - 0.18) / 0.24, 0, 1) * Math.PI) * 0.022 * wH;
        const hipBack = Math.sin(clamp((yRel - 0.38) / 0.16, 0, 1) * Math.PI) * 0.012 * wH;
        zCenterRaw[i] = (torsoForward - hipBack) * ellip;
      } else if (p === 3 || p === 4) {
        // Arms: full cylindrical forearm/wrist volume (prevents flat ribbon arms at 90° profile)
        const armRaw = tomoZ[i] * armCylScale;
        const armFloor = Math.min(armRaw * 1.48, 0.048 * wH);
        zVal = clamp(Math.max(armRaw, armFloor) + micro * 0.30, 0.024 * wH, maxArmHalfZ);
      } else if (p === 5 || p === 6) {
        if (legBridgePx[i]) {
          // Case A: Unified skirt/coat/robe rounded cross-section matched to waist depth above (NO bubble shelf!)
          const xl = bridgeXL[y], xr = bridgeXR[y];
          const runPx = Math.max(1, xr - xl + 1);
          const localRx = 0.5 * runPx * worldPerPx;
          const rx = bridgeSmoothRx[y] > 0 ? (0.85 * bridgeSmoothRx[y] + 0.15 * localRx) : localRx;
          const mid = 0.5 * (xl + xr);
          const u = clamp((x - mid) / Math.max(0.5, 0.5 * (runPx - 1)), -1, 1);
          const ellip = Math.sqrt(Math.max(0, 1 - u * u));
          const targetR = clamp(rx * 0.56, waistAnchorZ * 0.90, maxGarmentHalfZ) * garmentTaper;
          zVal = targetR * Math.pow(ellip, 0.84) * soleFade + micro * 0.30;
        } else {
          // Case B: Individual separated leg — smooth cylindrical thigh/knee/calf + deeper boot/foot + sculpted S-curve
          const xl = runXL[i], xr = runXR[i];
          const runPx = Math.max(1, xr - xl + 1);
          const localRx = 0.5 * runPx * worldPerPx;
          const rx = partSmoothRx[p][y] > 0 ? (0.85 * partSmoothRx[p][y] + 0.15 * localRx) : localRx;
          const mid = 0.5 * (xl + xr);
          const u = clamp((x - mid) / Math.max(0.5, 0.5 * (runPx - 1)), -1, 1);
          const ellip = Math.sqrt(Math.max(0, 1 - u * u));

          // Smooth zRatio: 1.15 thigh->calf, ramp to 1.42 boot, ease to 1.18 sole
          let zRatio = 1.15;
          if (tLeg > 0.80 && tLeg <= 0.95) {
            const k = (tLeg - 0.80) / 0.15;
            zRatio = 1.15 + (1.42 - 1.15) * (k * k * (3 - 2 * k));
          } else if (tLeg > 0.95) {
            const k = (tLeg - 0.95) / 0.05;
            zRatio = 1.42 + (1.18 - 1.42) * k;
          }

          // Smooth anatomical capZ: upper thigh -> knee -> calf -> boot
          let capMul;
          if (tLeg < 0.48) {
            const k = tLeg / 0.48;
            capMul = isMech ? (0.106 + (0.090 - 0.106) * k) : (0.092 + (0.078 - 0.092) * k);
          } else if (tLeg < 0.72) {
            const k = (tLeg - 0.48) / 0.24;
            capMul = isMech ? (0.090 + (0.092 - 0.090) * k) : (0.078 + (0.082 - 0.078) * k);
          } else {
            const k = Math.min(1, (tLeg - 0.72) / 0.20);
            capMul = isMech ? (0.092 + (0.110 - 0.092) * k) : (0.082 + (0.102 - 0.082) * k);
          }
          const capZ = capMul * wH;
          const floorZ = Math.min(rx * 1.38, (0.050 - 0.008 * tLeg) * wH);
          const targetR = clamp(rx * zRatio, floorZ, capZ);
          zVal = targetR * Math.pow(ellip, 0.84) * soleFade + micro * 0.30;
          let legZOff = 0;
          if (tLeg < 0.28) legZOff -= Math.sin((tLeg / 0.28) * Math.PI) * 0.014 * wH;
          else if (tLeg < 0.52) legZOff += Math.sin(((tLeg - 0.28) / 0.24) * Math.PI) * 0.011 * wH;
          if (tLeg > 0.56 && tLeg < 0.84) legZOff -= Math.sin(((tLeg - 0.56) / 0.28) * Math.PI) * 0.014 * wH;
          if (footW > 0) legZOff += 0.036 * wH * footW;
          zCenterRaw[i] = legZOff * ellip;
        }
      } else {
        // Wings / pods: keep existing tomography depth multiplier
        zVal = tomoZ[i] * mult[i] + micro;
      }

      halfThickRaw[i] = Math.max(0.010, zVal);
    }
  }

  // Smooth halfThick (3 passes) and zCenter (1 pass) across head/torso/bridged-garment seams so waist & neck NEVER pinch!
  const halfThick = new Float32Array(halfThickRaw);
  const htTmp = new Float32Array(w * h);
  const canSmoothPair = (pA, bridgedA, pB, bridgedB) => {
    if (pA === pB) return true;
    if (bridgedA && bridgedB && (pA === 5 || pA === 6) && (pB === 5 || pB === 6)) return true;
    // Allow seamless depth flow across neck (1<->2) and waist/hip (2<->5,6)
    if ((pA === 1 && pB === 2) || (pA === 2 && pB === 1)) return true;
    if ((pA === 2 && (pB === 5 || pB === 6)) || ((pA === 5 || pA === 6) && pB === 2)) return true;
    return false;
  };
  for (let pass = 0; pass < 6; pass++) {
    htTmp.set(halfThick);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = row + x;
        if (!mask[i] || edgeMask[i]) continue;
        const pA = partMap[i], bA = legBridgePx[i];
        // Limit arms to 2 gentle passes so narrow diagonal forearms/wrists keep cylindrical volume
        if (pass >= 2 && (pA === 3 || pA === 4)) continue;
        let sum = htTmp[i] * 4.0, wt = 4.0;
        if (x > 0 && mask[i - 1] && canSmoothPair(pA, bA, partMap[i - 1], legBridgePx[i - 1])) { sum += htTmp[i - 1]; wt += 1.0; }
        if (x + 1 < w && mask[i + 1] && canSmoothPair(pA, bA, partMap[i + 1], legBridgePx[i + 1])) { sum += htTmp[i + 1]; wt += 1.0; }
        if (y > 0 && mask[i - w] && canSmoothPair(pA, bA, partMap[i - w], legBridgePx[i - w])) { sum += htTmp[i - w]; wt += 1.0; }
        if (y + 1 < h && mask[i + w] && canSmoothPair(pA, bA, partMap[i + w], legBridgePx[i + w])) { sum += htTmp[i + w]; wt += 1.0; }
        halfThick[i] = Math.max(0.010, sum / wt);
      }
    }
  }
  const zCenter = new Float32Array(zCenterRaw);
  const zcTmp = htTmp;
  for (let pass = 0; pass < 3; pass++) {
    zcTmp.set(zCenter);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = row + x;
        if (!mask[i] || edgeMask[i]) { zCenter[i] = 0; continue; }
        const pA = partMap[i], bA = legBridgePx[i];
        let sum = zcTmp[i] * 4.0, wt = 4.0;
        if (x > 0 && mask[i - 1] && canSmoothPair(pA, bA, partMap[i - 1], legBridgePx[i - 1])) { sum += zcTmp[i - 1]; wt += 1.0; }
        if (x + 1 < w && mask[i + 1] && canSmoothPair(pA, bA, partMap[i + 1], legBridgePx[i + 1])) { sum += zcTmp[i + 1]; wt += 1.0; }
        if (y > 0 && mask[i - w] && canSmoothPair(pA, bA, partMap[i - w], legBridgePx[i - w])) { sum += zcTmp[i - w]; wt += 1.0; }
        if (y + 1 < h && mask[i + w] && canSmoothPair(pA, bA, partMap[i + w], legBridgePx[i + w])) { sum += zcTmp[i + w]; wt += 1.0; }
        zCenter[i] = sum / wt;
      }
    }
  }

  // 4. Build 6 closed watertight articulated submeshes (head, torso, lArm, rArm, lLeg, rLeg)
  //    + 5 textured spherical ball-joint caps (neck, lShoulder, rShoulder, lHip, rHip).
  //    Use fgH-relative landmark ratios so bands remain exact under vertical padding!
  const neckRel = landmarks.neckRel ?? ((landmarks.neckY - landmarks.crownY) * (h - 1) / fgH);
  const shRel = landmarks.shoulderRel ?? ((landmarks.shoulderY - landmarks.crownY) * (h - 1) / fgH);
  const armpitRel = landmarks.armpitRel ?? ((landmarks.armpitY - landmarks.crownY) * (h - 1) / fgH);
  const crotchRel = landmarks.crotchRel ?? ((landmarks.crotchY - landmarks.crownY) * (h - 1) / fgH);

  const shYMin = yTopPx + Math.round(fgH * Math.max(0.10, shRel - 0.08));
  const shYMax = yTopPx + Math.round(fgH * Math.min(0.46, armpitRel + 0.08));
  const hipYMin = yTopPx + Math.round(fgH * Math.max(0.36, hipRel - 0.06));
  const hipYMax = yTopPx + Math.round(fgH * Math.min(0.66, crotchRel + 0.03));
  const neckYMin = yTopPx + Math.round(fgH * Math.max(0.06, neckRel - 0.015));
  const neckYMax = yTopPx + Math.round(fgH * Math.min(0.30, neckRel + 0.04));

  function buildPartMask(p) {
    const base = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) if (partMap[i] === p) base[i] = 1;
    const out = new Uint8Array(base);
    // Allow 1-2px inward dilation strictly into the valid anatomical socket neighbor
    const passes = (p === 3 || p === 4 || p === 5 || p === 6) ? 2 : 1;
    const allow = (ni, ny, nb) => {
      if (!mask[ni] || nb === p) return false;
      if (p === 1) return nb === 2 && ny >= neckYMin && ny <= neckYMax;
      if (p === 3 || p === 4) return nb === 2 && ny >= shYMin && ny <= shYMax;
      if (p === 5 || p === 6) {
        if (nb === 2 && ny >= hipYMin && ny <= hipYMax) return true;
        // 1px overlap strictly into sibling leg on bridged skirt/coat/robe rows eliminates midline canyon crack
        if ((p === 5 ? nb === 6 : nb === 5) && legBridgePx[ni]) return true;
        return false;
      }
      if (p === 7 || p === 8) return nb === 2 && ny >= yTopPx && ny <= hipYMin;
      if (p === 2) {
        if (nb === 3 || nb === 4) return ny >= shYMin && ny <= shYMax;
        if (nb === 5 || nb === 6) return ny >= hipYMin && ny <= hipYMax;
        if (nb === 7 || nb === 8) return ny >= yTopPx && ny <= hipYMin;
      }
      return false;
    };
    const cur = new Uint8Array(base);
    for (let pass = 0; pass < passes; pass++) {
      const next = new Uint8Array(cur);
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const i = row + x;
          if (cur[i] || !mask[i]) continue;
          const nb = partMap[i];
          if (!allow(i, y, nb)) continue;
          if ((x > 0 && cur[i - 1]) || (x + 1 < w && cur[i + 1]) || (y > 0 && cur[i - w]) || (y + 1 < h && cur[i + w])) {
            next[i] = 1;
            out[i] = 1;
          }
        }
      }
      cur.set(next);
    }
    return out;
  }

  // Pre-sized growable typed buffers -> exact-capacity slices at finalize (cuts GC pauses!)
  const mb = createMeshBuilder(Math.max(1024, w * h * 2 + 2000), Math.max(3072, w * h * 4 + 4000));
  const submeshes = [];

  const pushV = mb.pushV;
  const emitTri = mb.emitTri;
  const data = image.data;

  // O(N) local normal smoothing strictly inside [startV, endV) while locking z=0 rims outward
  const smoothRange = (startV, endV, startI, countI, zSign) => {
    if (countI <= 0 || endV <= startV) return;
    const localV = endV - startV;
    const localPos = mb.pos.subarray(startV * 3, endV * 3);
    const subIdx = new Uint32Array(countI);
    const srcIdx = mb.idx;
    for (let k = 0; k < countI; k++) subIdx[k] = srcIdx[startI + k] - startV;
    const sm = computeSmoothNormals(localPos, subIdx);
    const dstN = mb.nrm;
    for (let v = 0; v < localV; v++) {
      const o = (startV + v) * 3;
      const lo = v * 3;
      const isSeam = Math.abs(localPos[lo + 2]) < 1e-6;
      if (isSeam) {
        const nx = dstN[o], ny = dstN[o + 1];
        const l = Math.hypot(nx, ny);
        if (l > 1e-8) {
          dstN[o] = nx / l; dstN[o + 1] = ny / l; dstN[o + 2] = 0.0;
        } else {
          dstN[o] = 0.0; dstN[o + 1] = 0.0; dstN[o + 2] = zSign;
        }
      } else {
        const nx = sm[lo], ny = sm[lo + 1], nz = sm[lo + 2];
        const l = Math.hypot(nx, ny, nz);
        if (l > 1e-8) {
          dstN[o] = nx / l; dstN[o + 1] = ny / l; dstN[o + 2] = nz / l;
        } else {
          dstN[o] = 0.0; dstN[o + 1] = 0.0; dstN[o + 2] = zSign;
        }
      }
    }
  };

  // Pre-allocated BFS queues & reusable part work buffers for zero per-part allocations
  const totalPx = w * h;
  const cutDistBuf = new Uint8Array(totalPx);
  const bridgeDistBuf = new Uint8Array(totalPx);
  const outerDistBuf = new Uint8Array(totalPx);
  const bfsQueue = new Int32Array(totalPx);
  const outerQueue = new Int32Array(totalPx);
  const bridgeQueue = new Int32Array(totalPx);
  const pEdge = new Uint8Array(totalPx);
  const pThick = new Float32Array(totalPx);
  const pZOff = new Float32Array(totalPx);
  const pNx = new Float32Array(totalPx);
  const pNy = new Float32Array(totalPx);
  const frontIdx = new Int32Array(totalPx);
  const backIdx = new Int32Array(totalPx);
  const rimSlot = new Int32Array(totalPx).fill(-1);
  const bridgeVIds = [];
  const bridgeHalfWs = [];
  const neckVIds = [];
  const waistVIds = [];
  const CUT_BEVEL = [0.0, 0.72, 0.88, 0.96, 1.0, 1.0];
  const BRIDGE_BEVEL = [0.0, 0.86, 0.95, 0.99, 1.0];
  const OUTER_BEVEL = [0.0, 0.64, 0.88, 0.97, 1.0];

  const maxParts = (isWinged || isMech) ? 8 : 6;
  const partNames = [
    ...ARTICULATED_PART_NAMES,
    isWinged ? 'lWing' : 'lPod',
    isWinged ? 'rWing' : 'rPod',
  ];

  for (let p = 1; p <= maxParts; p++) {
    const pMask = buildPartMask(p);
    let pCount = 0;
    for (let i = 0; i < totalPx; i++) if (pMask[i]) pCount++;
    if (pCount === 0) continue;

    // 4-ring BFS distance from internal cut boundaries & outer silhouette rim; seed all queues in 1 pass
    cutDistBuf.fill(255);
    bridgeDistBuf.fill(255);
    outerDistBuf.fill(255);
    let qHead = 0, qTail = 0;
    let bqHead = 0, bqTail = 0;
    let oqHead = 0, oqTail = 0;
    const isLegPart = p === 5 || p === 6;
    const isSoftCutPart = isLegPart || p === 1 || p === 2;
    const sibPart = p === 5 ? 6 : 5;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = row + x;
        if (!pMask[i]) continue;
        let hitHard = false;
        let hitBridge = false;
        let hitOuter = x === 0 || y === 0 || x === w - 1 || y === h - 1;
        const checkNb = (ni) => {
          if (!mask[ni]) { hitOuter = true; return; }
          if (pMask[ni]) return;
          const nbP = partMap[ni];
          // Exempt bridged garment midline (lLeg<->rLeg), head<->torso neck cut, AND torso<->leg waist cut so none pinches to z=0!
          if ((isLegPart && legBridgePx[i] && nbP === sibPart && legBridgePx[ni])
            || (p === 1 && nbP === 2) || (p === 2 && nbP === 1)
            || (p === 2 && (nbP === 5 || nbP === 6))
            || ((p === 5 || p === 6) && nbP === 2)) hitBridge = true;
          else hitHard = true;
        };
        if (x > 0) checkNb(i - 1);
        if (x + 1 < w) checkNb(i + 1);
        if (y > 0) checkNb(i - w);
        if (y + 1 < h) checkNb(i + w);
        if (hitHard) {
          cutDistBuf[i] = 0;
          bfsQueue[qTail++] = i;
        } else if (hitBridge) {
          bridgeDistBuf[i] = 0;
          bridgeQueue[bqTail++] = i;
        }
        if (hitOuter) {
          outerDistBuf[i] = 0;
          outerQueue[oqTail++] = i;
        }
      }
    }
    while (qHead < qTail) {
      const idx = bfsQueue[qHead++];
      const nd = cutDistBuf[idx] + 1;
      if (nd > 4) continue;
      const y = (idx / w) | 0;
      const x = idx - y * w;
      if (x > 0 && pMask[idx - 1] && cutDistBuf[idx - 1] === 255) { cutDistBuf[idx - 1] = nd; bfsQueue[qTail++] = idx - 1; }
      if (x + 1 < w && pMask[idx + 1] && cutDistBuf[idx + 1] === 255) { cutDistBuf[idx + 1] = nd; bfsQueue[qTail++] = idx + 1; }
      if (y > 0 && pMask[idx - w] && cutDistBuf[idx - w] === 255) { cutDistBuf[idx - w] = nd; bfsQueue[qTail++] = idx - w; }
      if (y + 1 < h && pMask[idx + w] && cutDistBuf[idx + w] === 255) { cutDistBuf[idx + w] = nd; bfsQueue[qTail++] = idx + w; }
    }
    while (oqHead < oqTail) {
      const idx = outerQueue[oqHead++];
      const nd = outerDistBuf[idx] + 1;
      if (nd > 3) continue;
      const y = (idx / w) | 0;
      const x = idx - y * w;
      if (x > 0 && pMask[idx - 1] && outerDistBuf[idx - 1] === 255) { outerDistBuf[idx - 1] = nd; outerQueue[oqTail++] = idx - 1; }
      if (x + 1 < w && pMask[idx + 1] && outerDistBuf[idx + 1] === 255) { outerDistBuf[idx + 1] = nd; outerQueue[oqTail++] = idx + 1; }
      if (y > 0 && pMask[idx - w] && outerDistBuf[idx - w] === 255) { outerDistBuf[idx - w] = nd; outerQueue[oqTail++] = idx - w; }
      if (y + 1 < h && pMask[idx + w] && outerDistBuf[idx + w] === 255) { outerDistBuf[idx + w] = nd; outerQueue[oqTail++] = idx + w; }
    }
    if (isSoftCutPart) {
      while (bqHead < bqTail) {
        const idx = bridgeQueue[bqHead++];
        const nd = bridgeDistBuf[idx] + 1;
        if (nd > 4) continue;
        const y = (idx / w) | 0;
        const x = idx - y * w;
        if (x > 0 && pMask[idx - 1] && bridgeDistBuf[idx - 1] === 255) { bridgeDistBuf[idx - 1] = nd; bridgeQueue[bqTail++] = idx - 1; }
        if (x + 1 < w && pMask[idx + 1] && bridgeDistBuf[idx + 1] === 255) { bridgeDistBuf[idx + 1] = nd; bridgeQueue[bqTail++] = idx + 1; }
        if (y > 0 && pMask[idx - w] && bridgeDistBuf[idx - w] === 255) { bridgeDistBuf[idx - w] = nd; bridgeQueue[bqTail++] = idx - w; }
        if (y + 1 < h && pMask[idx + w] && bridgeDistBuf[idx + w] === 255) { bridgeDistBuf[idx + w] = nd; bridgeQueue[bqTail++] = idx + w; }
      }
    }

    pEdge.fill(0);
    pThick.fill(0);
    pZOff.fill(0);
    pNx.fill(0);
    pNy.fill(0);

    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = row + x;
        if (!pMask[i]) continue;
        const isEdge = x === 0 || y === 0 || x === w - 1 || y === h - 1
          || !pMask[i - 1] || !pMask[i + 1] || !pMask[i - w] || !pMask[i + w];
        const isBridgeSeam = isEdge && isSoftCutPart && bridgeDistBuf[i] === 0 && cutDistBuf[i] > 1;
        pEdge[i] = isEdge ? 1 : 0;
        if (isEdge && !isBridgeSeam) {
          pThick[i] = 0.0;
          pZOff[i] = 0.0;
          let gx = 0, gy = 0;
          for (let dy = -2; dy <= 2; dy++) {
            const ny = y + dy;
            for (let dx = -2; dx <= 2; dx++) {
              const nx = x + dx;
              const inside = nx >= 0 && ny >= 0 && nx < w && ny < h ? pMask[ny * w + nx] : 0;
              if (!inside) { gx += dx; gy -= dy; }
            }
          }
          const gl = Math.hypot(gx, gy) || 1;
          pNx[i] = gx / gl;
          pNy[i] = gy / gl;
        } else {
          const cd = cutDistBuf[i];
          const bd = bridgeDistBuf[i];
          const od = outerDistBuf[i];
          const hardBevel = cd < CUT_BEVEL.length ? CUT_BEVEL[cd] : 1.0;
          const bridgeBevel = isSoftCutPart && bd < BRIDGE_BEVEL.length ? BRIDGE_BEVEL[bd] : 1.0;
          const outerBevel = od < OUTER_BEVEL.length ? OUTER_BEVEL[od] : 1.0;
          // Bridged garment midline & neck cut stay full and continuous (no pinched V-canyon!) while respecting air/cut edges
          const bevel = isBridgeSeam
            ? Math.min(hardBevel, 0.86) * (od === 0 ? 0.0 : 1.0)
            : Math.min(hardBevel, bridgeBevel) * outerBevel;
          const isOverlapSib = isLegPart && partMap[i] === sibPart && legBridgePx[i];
          const zBias = p === 1 ? 1.02 : (isOverlapSib ? 0.97 : 1.00);
          pThick[i] = halfThick[i] * zBias * bevel;
          pZOff[i] = zCenter[i];
          if (isBridgeSeam) { pNx[i] = 0; pNy[i] = 0; }
        }
      }
    }

    const vStart = mb.vCount;
    const iStart = mb.iCount;
    frontIdx.fill(-1);
    backIdx.fill(-1);

    // Face-preserving rim-inset UV capped strictly in mesh pixels (stays inside the 50/50 harmonized band!)
    const rimInsetUNorm = (x, i, y) => {
      const baseU = w > 1 ? x / (w - 1) : 0.5;
      if (p !== 1 && p !== 2 && p !== 5 && p !== 6) return clamp(baseU, 0.004, 0.996);
      const isBridged = (p === 5 || p === 6) && legBridgePx[i];
      const xl = isBridged ? bridgeXL[y] : runXL[i];
      const xr = isBridged ? bridgeXR[y] : runXR[i];
      const halfRun = 0.5 * (xr - xl);
      if (halfRun < 3.0) return clamp(baseU, 0.004, 0.996);
      const distFromEdge = Math.min(x - xl, xr - x);
      if (distFromEdge >= 2.5) return clamp(baseU, 0.004, 0.996);
      const maxInsetPx = Math.min(1.6, halfRun * 0.08);
      const k = 1.0 - distFromEdge / 2.5;
      const shift = k * k * maxInsetPx;
      const xEff = x < 0.5 * (xl + xr) ? x + shift : x - shift;
      return clamp(w > 1 ? xEff / (w - 1) : 0.5, 0.004, 0.996);
    };

    const fStart = mb.vCount;
    for (let y = 0; y < h; y++) {
      const vNorm = h > 1 ? y / (h - 1) : 0.5;
      const py = yAt(y);
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = row + x;
        if (!pMask[i]) continue;
        const uNorm = rimInsetUNorm(x, i, y);
        const uF = uNorm * 0.5;
        const o = i << 2;
        frontIdx[i] = pushV(
          xAt(x), py, pZOff[i] + pThick[i],
          pEdge[i] ? pNx[i] : 0, pEdge[i] ? pNy[i] : 0, pEdge[i] ? 0 : 1,
          uF, vNorm, data[o] / 255, data[o + 1] / 255, data[o + 2] / 255, p,
        );
      }
    }
    const fEnd = mb.vCount;

    const bStart = mb.vCount;
    for (let y = 0; y < h; y++) {
      const vNorm = h > 1 ? y / (h - 1) : 0.5;
      const py = yAt(y);
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = row + x;
        if (!pMask[i]) continue;
        const uNorm = rimInsetUNorm(x, i, y);
        const uB = 0.5 + (1.0 - uNorm) * 0.5;
        const o = i << 2;
        backIdx[i] = pushV(
          xAt(x), py, pZOff[i] - pThick[i],
          pEdge[i] ? pNx[i] : 0, pEdge[i] ? pNy[i] : 0, pEdge[i] ? 0 : -1,
          uB, vNorm, data[o] / 255, data[o + 1] / 255, data[o + 2] / 255, p,
        );
      }
    }
    const bEnd = mb.vCount;

    const fIdxStart = mb.iCount;
    for (let y = 0; y < h - 1; y++) {
      const row = y * w;
      for (let x = 0; x < w - 1; x++) {
        const i00 = row + x, i10 = i00 + 1, i01 = i00 + w, i11 = i01 + 1;
        const m00 = pMask[i00], m10 = pMask[i10], m01 = pMask[i01], m11 = pMask[i11];
        const cnt = m00 + m10 + m01 + m11;
        if (cnt === 4) {
          emitTri(frontIdx[i00], frontIdx[i01], frontIdx[i11]);
          emitTri(frontIdx[i00], frontIdx[i11], frontIdx[i10]);
        } else if (cnt === 3) {
          if (!m00) emitTri(frontIdx[i10], frontIdx[i01], frontIdx[i11]);
          else if (!m10) emitTri(frontIdx[i00], frontIdx[i01], frontIdx[i11]);
          else if (!m01) emitTri(frontIdx[i00], frontIdx[i11], frontIdx[i10]);
          else emitTri(frontIdx[i00], frontIdx[i01], frontIdx[i10]);
        }
      }
    }
    const fIdxCount = mb.iCount - fIdxStart;

    const bIdxStart = mb.iCount;
    for (let y = 0; y < h - 1; y++) {
      const row = y * w;
      for (let x = 0; x < w - 1; x++) {
        const i00 = row + x, i10 = i00 + 1, i01 = i00 + w, i11 = i01 + 1;
        const m00 = pMask[i00], m10 = pMask[i10], m01 = pMask[i01], m11 = pMask[i11];
        const cnt = m00 + m10 + m01 + m11;
        if (cnt === 4) {
          emitTri(backIdx[i00], backIdx[i11], backIdx[i01]);
          emitTri(backIdx[i00], backIdx[i10], backIdx[i11]);
        } else if (cnt === 3) {
          if (!m00) emitTri(backIdx[i10], backIdx[i11], backIdx[i01]);
          else if (!m10) emitTri(backIdx[i00], backIdx[i11], backIdx[i01]);
          else if (!m01) emitTri(backIdx[i00], backIdx[i10], backIdx[i11]);
          else emitTri(backIdx[i00], backIdx[i10], backIdx[i01]);
        }
      }
    }
    const bIdxCount = mb.iCount - bIdxStart;

    // Record bridged skirt/coat vertices for symmetric midline dress skinning (zero scissor-tear!)
    if (isLegPart) {
      for (let y = hipYPx; y <= yBotPx; y++) {
        if (!bridgedLegRow[y]) continue;
        const row = y * w;
        const bHalfW = 0.5 * (xAt(bridgeXR[y]) - xAt(bridgeXL[y]));
        for (let x = bridgeXL[y]; x <= bridgeXR[y]; x++) {
          const i = row + x;
          if (!pMask[i] || !legBridgePx[i]) continue;
          const fid = frontIdx[i], bid = backIdx[i];
          if (fid >= 0) { bridgeVIds.push(fid); bridgeHalfWs.push(bHalfW); }
          if (bid >= 0) { bridgeVIds.push(bid); bridgeHalfWs.push(bHalfW); }
        }
      }
    }

    // Record head<->torso soft neck seam & torso<->leg soft waist seam vertices
    if (p === 1 || p === 2 || p === 5 || p === 6) {
      for (let y = 1; y < h - 1; y++) {
        const row = y * w;
        for (let x = 1; x < w - 1; x++) {
          const i = row + x;
          if (!pMask[i] || bridgeDistBuf[i] !== 0 || cutDistBuf[i] <= 1 || outerDistBuf[i] === 0) continue;
          const nL = partMap[i - 1], nR = partMap[i + 1], nU = partMap[i - w], nD = partMap[i + w];
          const touchesNeck = p === 1
            ? (nL === 2 || nR === 2 || nU === 2 || nD === 2)
            : (p === 2 && (nL === 1 || nR === 1 || nU === 1 || nD === 1));
          if (touchesNeck) {
            const fid = frontIdx[i], bid = backIdx[i];
            if (fid >= 0) neckVIds.push(fid);
            if (bid >= 0) neckVIds.push(bid);
            continue;
          }
          const touchesWaist = p === 2
            ? (nL === 5 || nL === 6 || nR === 5 || nR === 6 || nU === 5 || nU === 6 || nD === 5 || nD === 6)
            : ((p === 5 || p === 6) && (nL === 2 || nR === 2 || nU === 2 || nD === 2));
          if (touchesWaist) {
            const fid = frontIdx[i], bid = backIdx[i];
            if (fid >= 0) waistVIds.push(fid);
            if (bid >= 0) waistVIds.push(bid);
          }
        }
      }
    }

    // 2-pass Taubin outer silhouette contour smoothing (removes staircase sawtooth edges on front & back identically)
    const rimPx = [];
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = row + x;
        if (pMask[i] && pEdge[i] === 1 && outerDistBuf[i] === 0 && cutDistBuf[i] > 1) {
          rimSlot[i] = rimPx.length;
          rimPx.push(i);
        }
      }
    }
    const rimCount = rimPx.length;
    if (rimCount >= 3) {
      const origX = new Float32Array(rimCount);
      const origY = new Float32Array(rimCount);
      const curX = new Float32Array(rimCount);
      const curY = new Float32Array(rimCount);
      const tmpX = new Float32Array(rimCount);
      const tmpY = new Float32Array(rimCount);
      const adj = new Array(rimCount);
      const maxDisp = 0.55 * worldPerPx;
      const maxDispSq = maxDisp * maxDisp;

      for (let k = 0; k < rimCount; k++) {
        const pi = rimPx[k];
        const fid = frontIdx[pi];
        const vx = mb.pos[fid * 3], vy = mb.pos[fid * 3 + 1];
        origX[k] = vx; origY[k] = vy;
        curX[k] = vx; curY[k] = vy;
        const y = (pi / w) | 0;
        const x = pi - y * w;
        const nb = [];
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= h) continue;
          const nrow = ny * w;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            if (nx < 0 || nx >= w) continue;
            const rs = rimSlot[nrow + nx];
            if (rs >= 0) nb.push(rs);
          }
        }
        adj[k] = nb;
      }

      const taubinStep = (weight) => {
        for (let k = 0; k < rimCount; k++) {
          const nb = adj[k];
          const nc = nb.length;
          if (nc === 0) { tmpX[k] = curX[k]; tmpY[k] = curY[k]; continue; }
          let ax = 0, ay = 0;
          for (let j = 0; j < nc; j++) { ax += curX[nb[j]]; ay += curY[nb[j]]; }
          const inv = 1 / nc;
          tmpX[k] = curX[k] + weight * (ax * inv - curX[k]);
          tmpY[k] = curY[k] + weight * (ay * inv - curY[k]);
        }
        curX.set(tmpX);
        curY.set(tmpY);
      };

      for (let pass = 0; pass < 2; pass++) {
        taubinStep(0.42);
        taubinStep(-0.43);
      }

      const inv2HW = 1 / Math.max(1e-6, 2 * halfW);
      const inv2HH = 1 / Math.max(1e-6, 2 * halfH);
      for (let k = 0; k < rimCount; k++) {
        let dx = curX[k] - origX[k];
        let dy = curY[k] - origY[k];
        const d2 = dx * dx + dy * dy;
        if (d2 > maxDispSq) {
          const sc = maxDisp / Math.sqrt(d2);
          dx *= sc; dy *= sc;
        }
        const nx = origX[k] + dx;
        const ny = origY[k] + dy;
        curX[k] = nx; curY[k] = ny;
        const vNorm = clamp(0.5 - ny * inv2HH, 0.004, 0.996);
        const du = dx * inv2HW * 0.5;
        const pi = rimPx[k];
        const fid = frontIdx[pi], bid = backIdx[pi];
        if (fid >= 0) {
          mb.pos[fid * 3] = nx; mb.pos[fid * 3 + 1] = ny;
          mb.uv[fid * 2] = clamp(mb.uv[fid * 2] + du, 0.002, 0.498);
          mb.uv[fid * 2 + 1] = vNorm;
        }
        if (bid >= 0) {
          mb.pos[bid * 3] = nx; mb.pos[bid * 3 + 1] = ny;
          mb.uv[bid * 2] = clamp(mb.uv[bid * 2] - du, 0.502, 0.998);
          mb.uv[bid * 2 + 1] = vNorm;
        }
      }

      // 1 gentle relaxation pass on the 1px interior ring toward its smoothed rim neighbors
      const maxInDisp = 0.28 * worldPerPx;
      const maxInDispSq = maxInDisp * maxInDisp;
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const i = row + x;
          if (!pMask[i] || outerDistBuf[i] !== 1 || pEdge[i]) continue;
          let sx = 0, sy = 0, cnt = 0;
          for (let dy = -1; dy <= 1; dy++) {
            const ny = y + dy;
            if (ny < 0 || ny >= h) continue;
            const nrow = ny * w;
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const nx = x + dx;
              if (nx < 0 || nx >= w) continue;
              const rs = rimSlot[nrow + nx];
              if (rs >= 0) { sx += curX[rs] - origX[rs]; sy += curY[rs] - origY[rs]; cnt++; }
            }
          }
          if (cnt === 0) continue;
          let rx = (sx / cnt) * 0.22;
          let ry = (sy / cnt) * 0.22;
          const r2 = rx * rx + ry * ry;
          if (r2 > maxInDispSq) { const sc = maxInDisp / Math.sqrt(r2); rx *= sc; ry *= sc; }
          const fid = frontIdx[i], bid = backIdx[i];
          if (fid >= 0) { mb.pos[fid * 3] += rx; mb.pos[fid * 3 + 1] += ry; }
          if (bid >= 0) { mb.pos[bid * 3] += rx; mb.pos[bid * 3 + 1] += ry; }
        }
      }

      for (let k = 0; k < rimCount; k++) rimSlot[rimPx[k]] = -1;
    }

    smoothRange(fStart, fEnd, fIdxStart, fIdxCount, 1);
    smoothRange(bStart, bEnd, bIdxStart, bIdxCount, -1);

    // Gentle 1px seam-ring normal blend toward adjacent outward seam normal (removes d=0 <-> d=1 ridge!)
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const i = row + x;
        if (!pMask[i] || outerDistBuf[i] !== 1 || pEdge[i]) continue;
        let snx = 0, sny = 0, sc = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const nrow = (y + dy) * w;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const ni = nrow + x + dx;
            if (pEdge[ni] && outerDistBuf[ni] === 0) { snx += pNx[ni]; sny += pNy[ni]; sc++; }
          }
        }
        if (sc === 0) continue;
        const sl = Math.hypot(snx, sny);
        if (sl < 1e-6) continue;
        const onx = snx / sl, ony = sny / sl;
        const blendN = (vid) => {
          if (vid < 0) return;
          const o = vid * 3;
          const nx = mb.nrm[o] * 0.78 + onx * 0.22;
          const ny = mb.nrm[o + 1] * 0.78 + ony * 0.22;
          const nz = mb.nrm[o + 2] * 0.78;
          const l = Math.hypot(nx, ny, nz);
          if (l > 1e-8) { mb.nrm[o] = nx / l; mb.nrm[o + 1] = ny / l; mb.nrm[o + 2] = nz / l; }
        };
        blendN(frontIdx[i]);
        blendN(backIdx[i]);
      }
    }

    const vEnd = mb.vCount;
    submeshes.push({
      id: partNames[p - 1],
      partGroup: p,
      vertexStart: vStart,
      vertexCount: vEnd - vStart,
      indexStart: iStart,
      indexCount: mb.iCount - iStart,
    });
  }

  // 5. Emit 5 UV-mapped spherical ball-joint caps (split front/back hemispheres, collapsed poles -> 0 degenerate tris)
  const capStartV = mb.vCount;
  const capStartI = mb.iCount;
  const rp = rig.restBonePos;

  // Clamp a world (wx, wy) coordinate to the nearest foreground mask pixel below maxSampleY
  const clampToMaskPx = (wx, wy, maxSampleY = Infinity) => {
    const px0 = clamp(Math.round(((wx / (2 * halfW)) + 0.5) * (w - 1)), 0, w - 1);
    const minPy = Number.isFinite(maxSampleY)
      ? clamp(Math.ceil((0.5 - (maxSampleY / (2 * halfH))) * (h - 1)), 0, h - 1)
      : 0;
    const py0 = clamp(Math.round((0.5 - (wy / (2 * halfH))) * (h - 1)), minPy, h - 1);
    if (mask[py0 * w + px0]) return [px0, py0];
    for (let rad = 1; rad <= 6; rad++) {
      let bestX = px0, bestY = py0, bd = Infinity;
      for (let dy = -rad; dy <= rad; dy++) {
        const ny = py0 + dy;
        if (ny < minPy || ny >= h) continue;
        for (let dx = -rad; dx <= rad; dx++) {
          if (Math.abs(dx) !== rad && Math.abs(dy) !== rad) continue;
          const nx = px0 + dx;
          if (nx < 0 || nx >= w) continue;
          if (mask[ny * w + nx]) {
            const d = dx * dx + dy * dy;
            if (d < bd) { bd = d; bestX = nx; bestY = ny; }
          }
        }
      }
      if (bd < Infinity) return [bestX, bestY];
    }
    return [px0, py0];
  };

  const sampleRGB = (wx, wy, maxSampleY = Infinity) => {
    const [px, py] = clampToMaskPx(wx, wy, maxSampleY);
    const o = (py * w + px) * 4;
    return [(data[o] / 255) * 0.85, (data[o + 1] / 255) * 0.85, (data[o + 2] / 255) * 0.85];
  };

  const emitJointSphereCap = (cx, cy, cz, rx, ry, rz, parentBone, childBone, wParent = 0.50, maxSampleY = Infinity) => {
    const segLon = 12;
    const segLat = 4; // per hemisphere (front +Z and back -Z)
    const [cr, cg, cb] = sampleRGB(cx, cy, maxSampleY);
    const wChild = 1.0 - wParent;

    const uvAt = (vx, vy, zSign) => {
      const [px, py] = clampToMaskPx(vx, vy, maxSampleY);
      const uNorm = clamp(w > 1 ? px / (w - 1) : 0.5, 0.008, 0.992);
      const vNorm = clamp(h > 1 ? py / (h - 1) : 0.5, 0.008, 0.992);
      return [zSign >= 0 ? uNorm * 0.5 : 0.5 + (1.0 - uNorm) * 0.5, vNorm];
    };

    const emitHemisphere = (zSign) => {
      const ringIds = [];
      for (let lat = 0; lat < segLat; lat++) {
        // phi goes from 0 (equator z=0) up to last ring before pole
        const phi = (lat / segLat) * (Math.PI * 0.5);
        const cp = Math.cos(phi);
        const sp = Math.sin(phi);
        const row = [];
        for (let lon = 0; lon <= segLon; lon++) {
          const theta = (lon / segLon) * (Math.PI * 2);
          const lx = Math.cos(theta) * cp;
          const ly = Math.sin(theta) * cp;
          const lz = sp * zSign;
          const vx = cx + lx * rx;
          const vy = cy + ly * ry;
          const vz = cz + lz * rz;
          const nx = lx / rx, ny = ly / ry, nz = lz / rz;
          const nl = Math.hypot(nx, ny, nz) || 1;
          const [u, v] = uvAt(vx, vy, zSign);
          const id = pushV(vx, vy, vz, nx / nl, ny / nl, nz / nl, u, v, cr, cg, cb, 0);
          mb.pushCapWeight(id, parentBone, childBone, wParent, wChild);
          row.push(id);
        }
        ringIds.push(row);
      }
      // Single shared pole vertex (eliminates degenerate zero-area pole triangles!)
      const [pu, pv] = uvAt(cx, cy, zSign);
      const poleId = pushV(cx, cy, cz + zSign * rz, 0, 0, zSign, pu, pv, cr, cg, cb, 0);
      mb.pushCapWeight(poleId, parentBone, childBone, wParent, wChild);

      for (let lat = 0; lat < segLat - 1; lat++) {
        for (let lon = 0; lon < segLon; lon++) {
          const a = ringIds[lat][lon];
          const b = ringIds[lat][lon + 1];
          const c = ringIds[lat + 1][lon + 1];
          const d = ringIds[lat + 1][lon];
          if (zSign > 0) {
            emitTri(a, b, c);
            emitTri(a, c, d);
          } else {
            emitTri(a, c, b);
            emitTri(a, d, c);
          }
        }
      }
      const lastRing = ringIds[segLat - 1];
      for (let lon = 0; lon < segLon; lon++) {
        const a = lastRing[lon];
        const b = lastRing[lon + 1];
        if (zSign > 0) emitTri(a, b, poleId);
        else emitTri(a, poleId, b);
      }
    };
    emitHemisphere(1);
    emitHemisphere(-1);
  };

  const sampleLocalDepth = (wx, wy, fallback) => {
    const px = clamp(Math.round(((wx / (2 * halfW)) + 0.5) * (w - 1)), 0, w - 1);
    const py = clamp(Math.round((0.5 - (wy / (2 * halfH))) * (h - 1)), 0, h - 1);
    let maxD = 0;
    for (let dy = -2; dy <= 2; dy++) {
      const ny = clamp(py + dy, 0, h - 1);
      for (let dx = -2; dx <= 2; dx++) {
        const nx = clamp(px + dx, 0, w - 1);
        const d = halfThick[ny * w + nx];
        if (d > maxD) maxD = d;
      }
    }
    return maxD > 0.01 ? clamp(maxD * 0.90, 0.028 * wH, 0.095 * wH) : fallback;
  };

  const shMidY = yAt(yTopPx + (shRel + armpitRel) * 0.5 * fgH);
  const midlineX = rp[0];
  const seatInward = (x) => midlineX + (x - midlineX) * 0.88;
  const seatHipInward = (x) => midlineX + (x - midlineX) * 0.84;
  const pxWorldW = (2 * halfW) / Math.max(1, w - 1);
  const clampCapToSilhouette = (jd) => {
    let cx = jd.x;
    let rx = jd.rx;
    let ry = jd.ry;
    const isOuterSide = Math.abs(cx - midlineX) > 1e-4 && jd.name !== 'neck';
    if (isOuterSide) {
      const [px0, py0] = clampToMaskPx(cx, jd.y);
      let bestHalf = Infinity;
      let edgeL = null;
      let edgeR = null;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = clamp(py0 + dy, 0, h - 1);
        const row = ny * w;
        if (!mask[row + px0]) continue;
        let xl = px0;
        let xr = px0;
        while (xl > 0 && mask[row + xl - 1]) xl--;
        while (xr + 1 < w && mask[row + xr + 1]) xr++;
        const hs = 0.5 * (xAt(xr) - xAt(xl));
        if (hs > pxWorldW && hs < bestHalf) {
          bestHalf = hs;
          edgeL = xAt(xl);
          edgeR = xAt(xr);
        }
      }
      if (edgeL !== null && edgeR !== null) {
        const margin = Math.max(0.010 * wH, pxWorldW * 1.15);
        rx = clamp(Math.min(rx, bestHalf * 0.78), 0.014 * wH, rx);
        if (cx > midlineX) {
          const maxCx = edgeR - rx - margin;
          if (cx > maxCx) cx = Math.max(midlineX + 0.005 * wH, maxCx);
        } else {
          const minCx = edgeL + rx + margin;
          if (cx < minCx) cx = Math.min(midlineX - 0.005 * wH, minCx);
        }
        ry = clamp(Math.min(ry, rx * 1.12), 0.014 * wH, ry);
      }
    }
    const rz = Math.min(sampleLocalDepth(cx, jd.y, rx * 0.85) * 0.84, rx * 1.02);
    return { cx, cy: jd.y, cz: jd.z, rx, ry, rz };
  };
  const jointDefs = [
    // neck: chest (2) <-> neck (3), tucked smaller & deeper so cap never pokes through chin
    { name: 'neck', x: rp[9], y: rp[10] - 0.018 * wH, z: rp[11], rx: 0.036 * wH, ry: 0.036 * wH, p: 2, c: 3, maxSampleY: rp[10] - 0.012 * wH },
    // lShoulder: chest (2) <-> lUpperArm (6), seated inward & silhouette-clamped so armor stays clean
    { name: 'lShoulder', x: seatInward(rp[15] * 0.35 + rp[18] * 0.65), y: (rp[19] * 0.6 + shMidY * 0.4), z: rp[17] * 0.35 + rp[20] * 0.65, rx: 0.054 * 0.76 * wH, ry: 0.056 * 0.76 * wH, p: 2, c: 6 },
    // rShoulder: chest (2) <-> rUpperArm (10)
    { name: 'rShoulder', x: seatInward(rp[27] * 0.35 + rp[30] * 0.65), y: (rp[31] * 0.6 + shMidY * 0.4), z: rp[29] * 0.35 + rp[32] * 0.65, rx: 0.054 * 0.76 * wH, ry: 0.056 * 0.76 * wH, p: 2, c: 10 },
    // lHip: pelvis (0) <-> lThigh (13), tucked inward so caps never bulge outside coat/trousers
    { name: 'lHip', x: seatHipInward(rp[39]), y: rp[40], z: rp[41], rx: 0.046 * 0.72 * wH, ry: 0.046 * 0.72 * wH, p: 0, c: 13 },
    // rHip: pelvis (0) <-> rThigh (16)
    { name: 'rHip', x: seatHipInward(rp[48]), y: rp[49], z: rp[50], rx: 0.046 * 0.72 * wH, ry: 0.046 * 0.72 * wH, p: 0, c: 16 },
  ];
  if (isWinged && rig.boneCount >= 26) {
    jointDefs.push(
      { name: 'lWingRoot', x: seatInward(rp[60]), y: rp[61], z: rp[62], rx: 0.044 * 0.85 * wH, ry: 0.046 * 0.85 * wH, p: 2, c: 20 },
      { name: 'rWingRoot', x: seatInward(rp[69]), y: rp[70], z: rp[71], rx: 0.044 * 0.85 * wH, ry: 0.046 * 0.85 * wH, p: 2, c: 23 },
    );
  } else if (isMech && rig.boneCount >= 22) {
    jointDefs.push(
      { name: 'lPodGimbal', x: seatInward(rp[60]), y: rp[61], z: rp[62], rx: 0.050 * 0.85 * wH, ry: 0.048 * 0.85 * wH, p: 2, c: 20 },
      { name: 'rPodGimbal', x: seatInward(rp[63]), y: rp[64], z: rp[65], rx: 0.050 * 0.85 * wH, ry: 0.048 * 0.85 * wH, p: 2, c: 21 },
    );
  }
  for (const jd of jointDefs) {
    const sc = clampCapToSilhouette(jd);
    emitJointSphereCap(sc.cx, sc.cy, sc.cz, sc.rx, sc.ry, sc.rz, jd.p, jd.c, 0.50, jd.maxSampleY ?? Infinity);
  }
  const capEndV = mb.vCount;
  submeshes.push({
    id: 'jointCaps',
    partGroup: 0,
    vertexStart: capStartV,
    vertexCount: capEndV - capStartV,
    indexStart: capStartI,
    indexCount: mb.iCount - capStartI,
    caps: jointDefs.map((jd) => jd.name),
  });

  const { positions, normals, uvs, colors, partLabels, indices } = mb.finalize();

  const bounds = computeMeshBounds({ positions });
  const { joints, weights } = computeArticulatedWeights(positions, rig, partLabels, bounds, { strictPartIsolation: true });

  // Apply explicit 50/50 socket skinning weights to all ball-joint caps
  for (let k = 0; k < mb.capCount; k++) {
    const o4 = mb.capVId[k] * 4;
    joints[o4] = mb.capJ0[k]; joints[o4 + 1] = mb.capJ1[k]; joints[o4 + 2] = 0; joints[o4 + 3] = 0;
    weights[o4] = mb.capW0[k]; weights[o4 + 1] = mb.capW1[k]; weights[o4 + 2] = 0; weights[o4 + 3] = 0;
  }

  // Smooth 50/50 chest(2) <-> neck(3) skinning along the soft neck seam so turning head never cracks
  if (neckVIds.length > 0 && rig.boneCount >= 4) {
    for (let k = 0; k < neckVIds.length; k++) {
      const o4 = neckVIds[k] * 4;
      joints[o4] = 2; joints[o4 + 1] = 3; joints[o4 + 2] = 0; joints[o4 + 3] = 0;
      weights[o4] = 0.50; weights[o4 + 1] = 0.50; weights[o4 + 2] = 0.0; weights[o4 + 3] = 0.0;
    }
  }

  // Smooth 55/45 pelvis(0) <-> hip/thigh(13/16) skinning along the soft waist seam (no lower-back V-notch!)
  if (waistVIds.length > 0 && rig.boneCount >= 17) {
    for (let k = 0; k < waistVIds.length; k++) {
      const vid = waistVIds[k];
      const o4 = vid * 4;
      joints[o4] = 0; joints[o4 + 1] = positions[vid * 3] >= midlineX ? 13 : 16; joints[o4 + 2] = 0; joints[o4 + 3] = 0;
      weights[o4] = 0.55; weights[o4 + 1] = 0.45; weights[o4 + 2] = 0.0; weights[o4 + 3] = 0.0;
    }
  }

  // Zero-tear symmetric midline skinning across bridged skirt/coat/robe rows
  if (bridgeVIds.length > 0 && rig.boneCount >= 17) {
    const bwScratch = new Float32Array(rig.boneCount);
    const touched = [];
    for (let k = 0; k < bridgeVIds.length; k++) {
      const vid = bridgeVIds[k];
      const vx = positions[vid * 3];
      const tMid = clamp(Math.abs(vx - midlineX) / Math.max(0.06 * wH, bridgeHalfWs[k]), 0, 1);
      const midBlend = (1 - tMid) * (1 - tMid);
      if (midBlend <= 1e-4) continue;
      const keep = 1 - midBlend;
      const o4 = vid * 4;
      touched.length = 0;
      const addW = (bi, wVal) => {
        if (wVal <= 0 || bi < 0 || bi >= rig.boneCount) return;
        if (bwScratch[bi] === 0) touched.push(bi);
        bwScratch[bi] += wVal;
      };
      for (let c = 0; c < 4; c++) addW(joints[o4 + c], weights[o4 + c] * keep);
      addW(0, midBlend * 0.40);
      addW(13, midBlend * 0.30);
      addW(16, midBlend * 0.30);
      let j0 = 0, j1 = 0, j2 = 0, j3 = 0;
      let w0 = -1, w1 = -1, w2 = -1, w3 = -1;
      for (let t = 0; t < touched.length; t++) {
        const bi = touched[t];
        const wv = bwScratch[bi];
        bwScratch[bi] = 0;
        if (wv > w0) { w3 = w2; j3 = j2; w2 = w1; j2 = j1; w1 = w0; j1 = j0; w0 = wv; j0 = bi; }
        else if (wv > w1) { w3 = w2; j3 = j2; w2 = w1; j2 = j1; w1 = wv; j1 = bi; }
        else if (wv > w2) { w3 = w2; j3 = j2; w2 = wv; j2 = bi; }
        else if (wv > w3) { w3 = wv; j3 = bi; }
      }
      const nw0 = w0 > 0 ? w0 : 0, nw1 = w1 > 0 ? w1 : 0, nw2 = w2 > 0 ? w2 : 0, nw3 = w3 > 0 ? w3 : 0;
      const ws = nw0 + nw1 + nw2 + nw3;
      if (ws > 1e-12) {
        const inv = 1 / ws;
        joints[o4] = j0; joints[o4 + 1] = j1; joints[o4 + 2] = j2; joints[o4 + 3] = j3;
        weights[o4] = nw0 * inv; weights[o4 + 1] = nw1 * inv; weights[o4 + 2] = nw2 * inv; weights[o4 + 3] = nw3 * inv;
      }
    }
  }

  const tangents = computeTangents(positions, normals, uvs, indices);

  const mesh = createMesh({ positions, normals, uvs, tangents, indices });
  mesh.colors = colors;
  mesh.joints = joints;
  mesh.weights = weights;
  mesh.partLabels = partLabels;
  mesh.submeshes = submeshes;
  mesh.rig = rig;
  mesh.clips = createHumanoidAnimationClips(rig);
  let realSubmeshCount = 0;
  for (const s of submeshes) if (s.partGroup > 0) realSubmeshCount++;
  const techName = isWinged
    ? 'articulated-winged-8part-se3-dqs'
    : (isMech ? 'articulated-mech-8part-se3-dqs' : 'articulated-6part-se3-dqs');
  mesh.rigMeta = {
    skeletonType: resolvedType,
    boneCount: rig.boneCount,
    submeshCount: realSubmeshCount,
    jointCapCount: jointDefs.length,
    hasBackView: Boolean(opts.backImage),
    technique: techName,
    landmarks,
  };
  return mesh;
}

// ---------------------------------------------------------------------------
// Procedural SE(3) Humanoid Animation Clips & Pose Evaluator
// ---------------------------------------------------------------------------
export function createHumanoidAnimationClips(_rig) {
  return [
    { name: 'idle', label: 'Idle', duration: 2.8, loop: true },
    { name: 'walk', label: 'Walk', duration: 1.05, loop: true },
    { name: 'combat', label: 'Slash', duration: 1.25, loop: true },
    { name: 'wave', label: 'Wave', duration: 1.6, loop: true },
    { name: 'a_pose', label: 'A-Pose', duration: 1.0, loop: false },
  ];
}

const HUMANOID_ALIAS_MAP = {
  pelvis: ['pelvis', 'hips', 'hip', 'root'],
  spine: ['spine', 'spine1', 'abdomen', 'lowerback'],
  chest: ['chest', 'upperchest', 'spine2', 'torso', 'ribcage'],
  neck: ['neck'],
  head: ['head'],
  lShoulder: ['lshoulder', 'leftshoulder', 'leftclavicle', 'clavicle_l', 'shoulder_l'],
  lUpperArm: ['lupperarm', 'leftupperarm', 'leftarm', 'upperarm_l', 'arm_l'],
  lForearm: ['lforearm', 'leftforearm', 'leftlowerarm', 'lowerarm_l', 'forearm_l'],
  lHand: ['lhand', 'lefthand', 'hand_l'],
  rShoulder: ['rshoulder', 'rightshoulder', 'rightclavicle', 'clavicle_r', 'shoulder_r'],
  rUpperArm: ['rupperarm', 'rightupperarm', 'rightarm', 'upperarm_r', 'arm_r'],
  rForearm: ['rforearm', 'rightforearm', 'rightlowerarm', 'lowerarm_r', 'forearm_r'],
  rHand: ['rhand', 'righthand', 'hand_r'],
  lThigh: ['lthigh', 'leftthigh', 'leftupleg', 'upleg_l', 'thigh_l'],
  lShin: ['lshin', 'leftshin', 'leftleg', 'leftlowerleg', 'shin_l', 'calf_l'],
  lFoot: ['lfoot', 'leftfoot', 'foot_l'],
  rThigh: ['rthigh', 'rightthigh', 'rightupleg', 'upleg_r', 'thigh_r'],
  rShin: ['rshin', 'rightshin', 'rightleg', 'rightlowerleg', 'shin_r', 'calf_r'],
  rFoot: ['rfoot', 'rightfoot', 'foot_r'],
  backPack: ['backpack', 'pack', 'cape'],
};

function resolveHumanoidBoneMap(rig) {
  const n = rig?.boneCount ?? rig?.skeleton?.count ?? 0;
  const names = rig?.boneNames ?? rig?.skeleton?.names ?? [];
  const normToIdx = new Map();
  for (let i = 0; i < n; i++) {
    const raw = String(names[i] ?? '').toLowerCase().replace(/^mixamorig:?/i, '').replace(/[\s.-]+/g, '');
    if (raw && !normToIdx.has(raw)) normToIdx.set(raw, i);
  }
  const map = new Int32Array(HUMANOID_BONE_NAMES.length).fill(-1);
  for (let bi = 0; bi < HUMANOID_BONE_NAMES.length; bi++) {
    const canonical = HUMANOID_BONE_NAMES[bi];
    const exactName = names[bi];
    if (exactName === canonical && bi < n) { map[bi] = bi; continue; }
    const aliases = HUMANOID_ALIAS_MAP[canonical] || [canonical.toLowerCase()];
    for (const al of aliases) {
      const key = al.replace(/[\s.-]+/g, '');
      if (normToIdx.has(key)) { map[bi] = normToIdx.get(key); break; }
    }
  }
  return map;
}

function setBoneRot(twists, idx, rx, ry, rz, n) {
  if (idx < 0 || idx >= n) return;
  const o = idx * 6;
  twists[o + 3] += rx;
  twists[o + 4] += ry;
  twists[o + 5] += rz;
}

function setBoneTrans(twists, idx, tx, ty, tz, n) {
  if (idx < 0 || idx >= n) return;
  const o = idx * 6;
  twists[o] += tx;
  twists[o + 1] += ty;
  twists[o + 2] += tz;
}

// Module-scoped zero-alloc scratch buffers for analytical 2-bone Arm IK
const _ikQP = new Float64Array(4);
const _ikQPC = new Float64Array(4);
const _ikQUp = new Float64Array(4);
const _ikQUpW = new Float64Array(4);
const _ikQUpWC = new Float64Array(4);
const _ikQFo = new Float64Array(4);
const _ikCurUpQ = new Float64Array(4);
const _ikCurFoQ = new Float64Array(4);
const _ikPhiUp = new Float64Array(3);
const _ikPhiFo = new Float64Array(3);
const _ikV0 = new Float64Array(3);
const _ikV1 = new Float64Array(3);
const _ikV2 = new Float64Array(3);
const _ikD = new Float64Array(3);
const _ikDHat = new Float64Array(3);
const _ikPole = new Float64Array(3);
const _ikElbow = new Float64Array(3);
const _ikURest = new Float64Array(3);
const _ikFRest = new Float64Array(3);
const _ikULoc = new Float64Array(3);
const _ikFLoc = new Float64Array(3);

function quatMulInto(a, b, out) {
  const aw = a[0], ax = a[1], ay = a[2], az = a[3];
  const bw = b[0], bx = b[1], by = b[2], bz = b[3];
  let cw = aw * bw - ax * bx - ay * by - az * bz;
  let cx = aw * bx + ax * bw + ay * bz - az * by;
  let cy = aw * by - ax * bz + ay * bw + az * bx;
  let cz = aw * bz + ax * by - ay * bx + az * bw;
  const l = Math.hypot(cw, cx, cy, cz) || 1;
  out[0] = cw / l; out[1] = cx / l; out[2] = cy / l; out[3] = cz / l;
  return out;
}

function quatRotateVecInto(q, vx, vy, vz, out) {
  const qw = q[0], qx = q[1], qy = q[2], qz = q[3];
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  out[0] = vx + qw * tx + (qy * tz - qz * ty);
  out[1] = vy + qw * ty + (qz * tx - qx * tz);
  out[2] = vz + qw * tz + (qx * ty - qy * tx);
  return out;
}

function quatFromToInto(ax, ay, az, bx, by, bz, out) {
  const al = Math.hypot(ax, ay, az) || 1;
  const bl = Math.hypot(bx, by, bz) || 1;
  const ux = ax / al, uy = ay / al, uz = az / al;
  const vx = bx / bl, vy = by / bl, vz = bz / bl;
  const dot = ux * vx + uy * vy + uz * vz;
  if (dot < -0.99995) {
    // 180-degree orthogonal fallback axis
    let px = 0, py = -uz, pz = uy;
    let pl = Math.hypot(px, py, pz);
    if (pl < 1e-4) { px = uz; py = 0; pz = -ux; pl = Math.hypot(px, py, pz) || 1; }
    out[0] = 0; out[1] = px / pl; out[2] = py / pl; out[3] = pz / pl;
    return out;
  }
  const cx = uy * vz - uz * vy;
  const cy = uz * vx - ux * vz;
  const cz = ux * vy - uy * vx;
  const w = 1 + dot;
  const l = Math.hypot(w, cx, cy, cz) || 1;
  out[0] = w / l; out[1] = cx / l; out[2] = cy / l; out[3] = cz / l;
  return out;
}

function quatToAxisAngleInto(q, out) {
  let w = q[0], x = q[1], y = q[2], z = q[3];
  const l = Math.hypot(w, x, y, z) || 1;
  w /= l; x /= l; y /= l; z /= l;
  if (w < 0) { w = -w; x = -x; y = -y; z = -z; }
  const vLen = Math.hypot(x, y, z);
  if (vLen < 1e-8) {
    out[0] = x * 2; out[1] = y * 2; out[2] = z * 2;
    return out;
  }
  const th = 2 * Math.atan2(vLen, clamp(w, -1, 1));
  const k = th / vLen;
  out[0] = x * k; out[1] = y * k; out[2] = z * k;
  return out;
}

function axisAngleToQuatInto(rx, ry, rz, out) {
  const th = Math.hypot(rx, ry, rz);
  if (th < 1e-8) {
    const th2 = th * th;
    out[0] = 1 - th2 * 0.125;
    out[1] = rx * 0.5; out[2] = ry * 0.5; out[3] = rz * 0.5;
    return out;
  }
  const half = th * 0.5;
  const s = Math.sin(half) / th;
  out[0] = Math.cos(half);
  out[1] = rx * s; out[2] = ry * s; out[3] = rz * s;
  return out;
}

function quatSlerpInto(qa, qb, t, out) {
  const aw = qa[0], ax = qa[1], ay = qa[2], az = qa[3];
  let bw = qb[0], bx = qb[1], by = qb[2], bz = qb[3];
  let dot = aw * bw + ax * bx + ay * by + az * bz;
  if (dot < 0) {
    dot = -dot;
    bw = -bw; bx = -bx; by = -by; bz = -bz;
  }
  let ow, ox, oy, oz;
  if (dot > 0.9995) {
    const it = 1 - t;
    ow = aw * it + bw * t;
    ox = ax * it + bx * t;
    oy = ay * it + by * t;
    oz = az * it + bz * t;
  } else {
    const theta0 = Math.acos(clamp(dot, -1, 1));
    const theta = theta0 * t;
    const sinTheta0 = Math.sin(theta0);
    const s0 = Math.cos(theta) - dot * (Math.sin(theta) / sinTheta0);
    const s1 = Math.sin(theta) / sinTheta0;
    ow = s0 * aw + s1 * bw;
    ox = s0 * ax + s1 * bx;
    oy = s0 * ay + s1 * by;
    oz = s0 * az + s1 * bz;
  }
  const l = Math.hypot(ow, ox, oy, oz) || 1;
  out[0] = ow / l; out[1] = ox / l; out[2] = oy / l; out[3] = oz / l;
  return out;
}

/**
 * Analytical 2-bone Arm IK solver in rig-local space (zero allocations when evalScratch is provided).
 * Solves exact law-of-cosines elbow bend so hand bone (8 or 12) reaches targetLocal cleanly.
 */
export function solveTwoBoneArmIK(rig, twists, evalScratch, side, targetLocal, poleDir, blend = 1.0) {
  const sk = rig?.skeleton;
  const n = sk?.count ?? 0;
  if (!sk || !twists || n < 13 || blend <= 1e-4 || (rig.skeletonType || 'humanoid') === 'quadruped') {
    return { solved: false, dist: 0, L1: 0, L2: 0 };
  }
  const isLeft = side === 'left';
  const parentIdx = isLeft ? 5 : 9;
  const upperIdx = isLeft ? 6 : 10;
  const foreIdx = isLeft ? 7 : 11;
  const handIdx = isLeft ? 8 : 12;

  const ev = evaluateRig(sk, twists, evalScratch || undefined);
  const wp = ev.worldPoses;
  const rp = sk.restPoses;

  const pO = parentIdx * 7;
  _ikQP[0] = wp[pO]; _ikQP[1] = wp[pO + 1]; _ikQP[2] = wp[pO + 2]; _ikQP[3] = wp[pO + 3];
  _ikQPC[0] = _ikQP[0]; _ikQPC[1] = -_ikQP[1]; _ikQPC[2] = -_ikQP[2]; _ikQPC[3] = -_ikQP[3];

  const sO = upperIdx * 7;
  const sx = wp[sO + 4], sy = wp[sO + 5], sz = wp[sO + 6];

  const fO = foreIdx * 7;
  const hO = handIdx * 7;
  _ikURest[0] = rp[fO + 4]; _ikURest[1] = rp[fO + 5]; _ikURest[2] = rp[fO + 6];
  _ikFRest[0] = rp[hO + 4]; _ikFRest[1] = rp[hO + 5]; _ikFRest[2] = rp[hO + 6];
  const L1 = Math.hypot(_ikURest[0], _ikURest[1], _ikURest[2]);
  const L2 = Math.hypot(_ikFRest[0], _ikFRest[1], _ikFRest[2]);
  if (L1 < 1e-4 || L2 < 1e-4) return { solved: false, dist: 0, L1, L2 };

  const dxRaw = targetLocal[0] - sx;
  const dyRaw = targetLocal[1] - sy;
  const dzRaw = targetLocal[2] - sz;
  const rawDist = Math.hypot(dxRaw, dyRaw, dzRaw);
  const minDist = Math.abs(L1 - L2) + 0.015;
  const maxDist = (L1 + L2) * 0.988;
  const d = clamp(rawDist, minDist, maxDist);

  if (rawDist > 1e-5) {
    _ikDHat[0] = dxRaw / rawDist; _ikDHat[1] = dyRaw / rawDist; _ikDHat[2] = dzRaw / rawDist;
  } else {
    _ikDHat[0] = 0; _ikDHat[1] = -1; _ikDHat[2] = 0;
  }
  _ikD[0] = sx + _ikDHat[0] * d;
  _ikD[1] = sy + _ikDHat[1] * d;
  _ikD[2] = sz + _ikDHat[2] * d;

  // Orthogonalize anatomical elbow pole vector against target ray
  const pX = poleDir ? poleDir[0] : (isLeft ? 0.55 : -0.55);
  const pY = poleDir ? poleDir[1] : -0.78;
  const pZ = poleDir ? poleDir[2] : -0.35;
  const pDot = pX * _ikDHat[0] + pY * _ikDHat[1] + pZ * _ikDHat[2];
  let ox = pX - _ikDHat[0] * pDot;
  let oy = pY - _ikDHat[1] * pDot;
  let oz = pZ - _ikDHat[2] * pDot;
  let ol = Math.hypot(ox, oy, oz);
  if (ol < 1e-4) {
    ox = -_ikDHat[1]; oy = _ikDHat[0]; oz = 0;
    ol = Math.hypot(ox, oy, oz);
    if (ol < 1e-4) { ox = 0; oy = -_ikDHat[2]; oz = _ikDHat[1]; ol = Math.hypot(ox, oy, oz) || 1; }
  }
  _ikPole[0] = ox / ol; _ikPole[1] = oy / ol; _ikPole[2] = oz / ol;

  // Law of cosines for shoulder-to-elbow projection & height
  const a = clamp((L1 * L1 - L2 * L2 + d * d) / (2 * d), -L1, L1);
  const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  _ikElbow[0] = sx + _ikDHat[0] * a + _ikPole[0] * h;
  _ikElbow[1] = sy + _ikDHat[1] * a + _ikPole[1] * h;
  _ikElbow[2] = sz + _ikDHat[2] * a + _ikPole[2] * h;

  const b = clamp(blend, 0, 1);

  // Upper arm local target rotation (shortest-hemisphere quaternion SLERP)
  quatRotateVecInto(_ikQPC, _ikElbow[0] - sx, _ikElbow[1] - sy, _ikElbow[2] - sz, _ikULoc);
  quatFromToInto(_ikURest[0], _ikURest[1], _ikURest[2], _ikULoc[0], _ikULoc[1], _ikULoc[2], _ikQUp);

  const uTO = upperIdx * 6 + 3;
  if (b < 0.999) {
    axisAngleToQuatInto(twists[uTO], twists[uTO + 1], twists[uTO + 2], _ikCurUpQ);
    quatSlerpInto(_ikCurUpQ, _ikQUp, b, _ikCurUpQ);
    quatToAxisAngleInto(_ikCurUpQ, _ikPhiUp);
  } else {
    quatToAxisAngleInto(_ikQUp, _ikPhiUp);
    _ikCurUpQ[0] = _ikQUp[0]; _ikCurUpQ[1] = _ikQUp[1]; _ikCurUpQ[2] = _ikQUp[2]; _ikCurUpQ[3] = _ikQUp[3];
  }
  twists[uTO] = _ikPhiUp[0]; twists[uTO + 1] = _ikPhiUp[1]; twists[uTO + 2] = _ikPhiUp[2];

  // Forearm local target rotation relative to updated upper arm world pose
  quatMulInto(_ikQP, _ikCurUpQ, _ikQUpW);
  _ikQUpWC[0] = _ikQUpW[0]; _ikQUpWC[1] = -_ikQUpW[1]; _ikQUpWC[2] = -_ikQUpW[2]; _ikQUpWC[3] = -_ikQUpW[3];

  quatRotateVecInto(_ikQUpWC, _ikD[0] - _ikElbow[0], _ikD[1] - _ikElbow[1], _ikD[2] - _ikElbow[2], _ikFLoc);
  quatFromToInto(_ikFRest[0], _ikFRest[1], _ikFRest[2], _ikFLoc[0], _ikFLoc[1], _ikFLoc[2], _ikQFo);

  const fTO = foreIdx * 6 + 3;
  if (b < 0.999) {
    axisAngleToQuatInto(twists[fTO], twists[fTO + 1], twists[fTO + 2], _ikCurFoQ);
    quatSlerpInto(_ikCurFoQ, _ikQFo, b, _ikCurFoQ);
    quatToAxisAngleInto(_ikCurFoQ, _ikPhiFo);
  } else {
    quatToAxisAngleInto(_ikQFo, _ikPhiFo);
  }
  twists[fTO] = _ikPhiFo[0]; twists[fTO + 1] = _ikPhiFo[1]; twists[fTO + 2] = _ikPhiFo[2];

  return { solved: true, dist: rawDist, L1, L2 };
}

/**
 * Anchors the lowest stance foot (lFoot=15, rFoot=18) cleanly to restMinFootY by
 * offsetting pelvis Y (twists[0*6 + 1]), preventing floating or floor sinking mid-stride.
 */
export function groundRigStanceFoot(rig, twists, evalScratch) {
  const sk = rig?.skeleton;
  const n = sk?.count ?? 0;
  if (!sk || !twists || n < 19) return 0;
  const skelType = rig.skeletonType || 'humanoid';
  if (skelType === 'quadruped') return 0;

  const ev = evaluateRig(sk, twists, evalScratch || undefined);
  const wp = ev.worldPoses;
  const bwp = sk.bindWorldPoses;
  const restMinFootY = Math.min(bwp[15 * 7 + 5], bwp[18 * 7 + 5]);
  const curMinFootY = Math.min(wp[15 * 7 + 5], wp[18 * 7 + 5]);
  const deltaY = clamp(restMinFootY - curMinFootY, -0.09, 0.14);
  twists[1] += deltaY;
  return deltaY;
}

/**
 * Unconditionally stable analytical 2nd-order damped spring-bone physics for secondary motion
 * of capes, hair, scarves & wing tips. Zero allocations; mutates `springState` in place safely.
 */
export function stepSpringBones(springState, velX = 0, velZ = 0, yawRate = 0, dt = 0.016, opts = null) {
  if (!springState || typeof springState !== 'object') {
    return { headPitch: 0, headRoll: 0, capePitch: 0, capeRoll: 0, wingLag: 0 };
  }
  const d = clamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.05);
  const stiffness = Math.max(0, Number.isFinite(opts?.stiffness) ? opts.stiffness : 68.0);
  const damping = Math.max(0, Number.isFinite(opts?.damping) ? opts.damping : 11.5);
  const windX = Number.isFinite(opts?.windX) ? opts.windX : 0;
  const windZ = Number.isFinite(opts?.windZ) ? opts.windZ : 0;
  const maxAng = Math.max(0, Number.isFinite(opts?.maxAngle) ? opts.maxAngle : 0.42);
  const headPitchMax = Math.min(maxAng, 0.18);
  const headRollMax = Math.min(maxAng, 0.22);
  const wingLagMax = Math.min(maxAng, 0.35);

  const vx = Number.isFinite(velX) ? velX : 0;
  const vz = Number.isFinite(velZ) ? velZ : 0;
  const yr = Number.isFinite(yawRate) ? yawRate : 0;
  const speed = Math.hypot(vx, vz);

  const tgtCapePitch = clamp(speed * 0.036 + windZ * 0.055, -maxAng, maxAng);
  const tgtCapeRoll = clamp(-yr * 0.085 + vx * 0.014 + windX * 0.055, -maxAng, maxAng);
  const tgtHeadPitch = clamp(speed * 0.012, -headPitchMax, headPitchMax);
  const tgtHeadRoll = clamp(-yr * 0.042, -headRollMax, headRollMax);
  const tgtWingLag = clamp(speed * 0.025 + Math.abs(yr) * 0.04, -wingLagMax, wingLagMax);

  const step1D = (keyP, keyV, target, kMul, cMul, chanMax) => {
    const p = Number.isFinite(springState[keyP]) ? springState[keyP] : 0;
    const v0 = Number.isFinite(springState[keyV]) ? springState[keyV] : 0;
    const k = stiffness * kMul;
    const c = damping * cMul;
    const x0 = p - target;
    let nx = x0;
    let nv = v0;
    if (k <= 1e-12) {
      if (c > 1e-12) {
        const e = Math.exp(-c * d);
        nv = v0 * e;
        nx = x0 + (v0 * (1 - e)) / c;
      } else {
        nx = x0 + v0 * d;
      }
    } else {
      const omega0 = Math.sqrt(k);
      const zeta = c / (2 * omega0);
      if (zeta < 1 - 1e-4) {
        const wd = omega0 * Math.sqrt(1 - zeta * zeta);
        const decay = Math.exp(-zeta * omega0 * d);
        const cs = Math.cos(wd * d);
        const sn = Math.sin(wd * d);
        const a = (v0 + zeta * omega0 * x0) / wd;
        nx = decay * (x0 * cs + a * sn);
        nv = decay * (v0 * cs - ((zeta * omega0 * v0 + k * x0) / wd) * sn);
      } else if (zeta <= 1 + 1e-4) {
        const decay = Math.exp(-omega0 * d);
        const B = v0 + omega0 * x0;
        nx = decay * (x0 + B * d);
        nv = decay * (v0 - omega0 * B * d);
      } else {
        const s = Math.sqrt(zeta * zeta - 1);
        const r1 = -omega0 * (zeta - s);
        const r2 = -omega0 * (zeta + s);
        const c2 = (v0 - r1 * x0) / (r2 - r1);
        const c1 = x0 - c2;
        const e1 = Math.exp(r1 * d);
        const e2 = Math.exp(r2 * d);
        nx = c1 * e1 + c2 * e2;
        nv = c1 * r1 * e1 + c2 * r2 * e2;
      }
    }
    const np = clamp(target + nx, -chanMax, chanMax);
    springState[keyP] = np;
    springState[keyV] = Math.abs(np) >= chanMax ? 0 : (Number.isFinite(nv) ? nv : 0);
    return np;
  };

  springState.headPitch = step1D('headPitch', 'headPitchV', tgtHeadPitch, 1.35, 1.15, headPitchMax);
  springState.headRoll = step1D('headRoll', 'headRollV', tgtHeadRoll, 1.35, 1.15, headRollMax);
  springState.capePitch = step1D('capePitch', 'capePitchV', tgtCapePitch, 0.85, 0.88, maxAng);
  springState.capeRoll = step1D('capeRoll', 'capeRollV', tgtCapeRoll, 0.85, 0.88, maxAng);
  springState.wingLag = step1D('wingLag', 'wingLagV', tgtWingLag, 0.72, 0.82, wingLagMax);
  return springState;
}

/**
 * Slope / stair / arched-bridge foot-adaptation IK for humanoid rigs.
 * Adjusts pelvis height so the lower foot stays planted and flexes the higher leg
 * (hip=13/16, knee=14/17, ankle=15/18) to step naturally onto uneven ground.
 */
export function solveFootSlopeIK(rig, twists, evalScratch, leftH = 0, rightH = 0, centerH = 0) {
  const sk = rig?.skeleton;
  const n = sk?.count ?? 0;
  if (!sk || !twists || n < 19) return { applied: false, leftDelta: 0, rightDelta: 0, pelvisDrop: 0 };
  if ((rig.skeletonType || 'humanoid') === 'quadruped') {
    return { applied: false, leftDelta: 0, rightDelta: 0, pelvisDrop: 0 };
  }

  const lD = clamp((Number.isFinite(leftH) ? leftH : centerH) - centerH, -0.36, 0.36);
  const rD = clamp((Number.isFinite(rightH) ? rightH : centerH) - centerH, -0.36, 0.36);
  const minD = Math.min(lD, rD);
  const pelvisDrop = minD < 0 ? minD * 0.45 : -Math.abs(lD - rD) * 0.14;
  twists[1] += pelvisDrop;

  const liftL = Math.max(0, lD - minD);
  const liftR = Math.max(0, rD - minD);
  if (liftL > 0.015) {
    const k = clamp(liftL * 2.4, 0, 0.78);
    twists[13 * 6 + 3] -= k * 0.62;
    twists[14 * 6 + 3] += k * 1.15;
    twists[15 * 6 + 3] -= k * 0.50;
  }
  if (liftR > 0.015) {
    const k = clamp(liftR * 2.4, 0, 0.78);
    twists[16 * 6 + 3] -= k * 0.62;
    twists[17 * 6 + 3] += k * 1.15;
    twists[18 * 6 + 3] -= k * 0.50;
  }
  if (evalScratch) evaluateRig(sk, twists, evalScratch);
  return { applied: liftL > 0.015 || liftR > 0.015 || Math.abs(pelvisDrop) > 0.005, leftDelta: lD, rightDelta: rD, pelvisDrop };
}

/**
 * Evaluates a procedural SE(3) pose on humanoid, winged, mech, or quadruped rigs using native evaluateRig().
 * Supports live slider overrides: { headYaw, rArmRaise, lArmRaise, torsoTwist, legStride }
 * and optional reusable zero-alloc scratch: { twists: Float64Array(n*6), bonePositions: Float32Array(n*3) }.
 */
export function sampleArticulatedPose(rig, clipName = 'idle', timeSec = 0, overrides = {}, scratch = null) {
  const n = rig.boneCount ?? rig.skeleton?.count ?? 0;
  let twists;
  if (scratch?.twists && scratch.twists.length === n * 6) {
    twists = scratch.twists;
    twists.fill(0);
  } else {
    twists = new Float64Array(n * 6);
  }
  const t = Number.isFinite(timeSec) ? timeSec : 0;
  const skelType = rig.skeletonType || (n === 26 ? 'winged' : (n === 22 ? 'mech' : 'humanoid'));

  if (skelType === 'quadruped' && n >= 20) {
    const qRot = (idx, rx, ry, rz) => setBoneRot(twists, idx, rx, ry, rz, n);
    const qTrn = (idx, tx, ty, tz) => setBoneTrans(twists, idx, tx, ty, tz, n);
    if (clipName === 'idle') {
      const om = (Math.PI * 2) / 2.8;
      const s = Math.sin(t * om), c = Math.cos(t * om), s2 = Math.sin(t * om * 2);
      qTrn(0, 0, s * 0.015, 0);
      qRot(1, s * 0.032, 0, 0);
      qRot(2, s * 0.042, s * 0.025, 0);
      qRot(3, -s * 0.028, s2 * 0.09, 0);
      qRot(4, -s * 0.020, s2 * 0.14, c * 0.03);
      // 3-segment feline tail wave
      qRot(5, 0.08 + s * 0.12, Math.sin(t * om) * 0.28, 0);
      qRot(6, 0.12 + c * 0.14, Math.sin(t * om - 0.7) * 0.34, 0);
      qRot(7, 0.10 - s * 0.16, Math.sin(t * om - 1.4) * 0.42, 0);
      // Alert poised limbs
      qRot(8, -0.04, 0, 0); qRot(9, 0.08, 0, 0);
      qRot(11, 0.04, 0, 0); qRot(12, 0.06, 0, 0);
      qRot(14, 0.05, 0, 0); qRot(15, 0.08, 0, 0);
      qRot(17, -0.04, 0, 0); qRot(18, 0.08, 0, 0);
    } else if (clipName === 'walk') {
      // Diagonal 4-beat feline prowl (FL+BR vs FR+BL), strictly periodic on T = 1.05s
      const ph = t * ((Math.PI * 2) / 1.05);
      const sA = Math.sin(ph), cA = Math.cos(ph);
      const sB = Math.sin(ph + Math.PI), cB = Math.cos(ph + Math.PI);
      const s2 = Math.sin(ph * 2), c2 = Math.cos(ph * 2);
      qTrn(0, sA * 0.018, c2 * 0.036, 0);
      qRot(0, s2 * 0.035, -sA * 0.08, sA * 0.035);
      qRot(1, -s2 * 0.04, sA * 0.09, -sA * 0.03);
      qRot(2, s2 * 0.025, sA * 0.06, 0);
      qRot(3, -0.04 - c2 * 0.04, -sA * 0.07, 0);
      qRot(4, -0.04 + c2 * 0.03, -sA * 0.06, 0);
      // Counter-balance tail
      qRot(5, 0.14 + c2 * 0.12, -sA * 0.24, 0);
      qRot(6, 0.18 + s2 * 0.16, -Math.sin(ph - 0.65) * 0.34, 0);
      qRot(7, 0.14 - c2 * 0.18, -Math.sin(ph - 1.3) * 0.42, 0);
      // FL (8/9/10) + BR (17/18/19) in phase A; FR (11/12/13) + BL (14/15/16) in phase B
      qRot(8, -sA * 0.48, 0, 0); qRot(9, Math.max(0, cA) * 0.62 + 0.12, 0, 0); qRot(10, -sA * 0.18 - Math.max(0, cA) * 0.25, 0, 0);
      qRot(17, -sA * 0.44, 0, 0); qRot(18, Math.max(0, cA) * 0.56 + 0.14, 0, 0); qRot(19, -sA * 0.14, 0, 0);
      qRot(11, -sB * 0.48, 0, 0); qRot(12, Math.max(0, cB) * 0.62 + 0.12, 0, 0); qRot(13, -sB * 0.18 - Math.max(0, cB) * 0.25, 0, 0);
      qRot(14, -sB * 0.44, 0, 0); qRot(15, Math.max(0, cB) * 0.56 + 0.14, 0, 0); qRot(16, -sB * 0.14, 0, 0);
    } else if (clipName === 'combat') {
      // Bound gallop / cyber-panther pounce, strictly periodic on T = 1.25s
      const ph = t * ((Math.PI * 2) / 1.25);
      const s = Math.sin(ph), c = Math.cos(ph);
      qTrn(0, 0, Math.max(-0.04, s) * 0.14, c * 0.08);
      qRot(0, -c * 0.22, 0, 0);
      qRot(1, c * 0.24, 0, 0);
      qRot(2, c * 0.18, 0, 0);
      qRot(3, -0.10 - c * 0.16, 0, 0);
      qRot(4, 0.08, 0, 0);
      qRot(5, -0.16 - s * 0.28, s * 0.22, 0);
      qRot(6, 0.12 + c * 0.26, Math.sin(ph - 0.7) * 0.28, 0);
      qRot(7, 0.18 + s * 0.30, Math.sin(ph - 1.3) * 0.36, 0);
      // Front legs reach together, back legs drive together (bounding gait)
      const fSwing = -Math.sin(ph + 0.35) * 0.78;
      const bSwing = Math.sin(ph - 0.25) * 0.74;
      qRot(8, fSwing, 0, 0); qRot(9, Math.max(0, -fSwing) * 0.72 + 0.18, 0, 0); qRot(10, -fSwing * 0.25, 0, 0);
      qRot(11, fSwing * 0.94 + 0.08, 0, 0); qRot(12, Math.max(0, -fSwing) * 0.68 + 0.18, 0, 0); qRot(13, -fSwing * 0.22, 0, 0);
      qRot(14, bSwing, 0, 0); qRot(15, Math.max(0, bSwing) * 0.65 + 0.14, 0, 0); qRot(16, -bSwing * 0.22, 0, 0);
      qRot(17, bSwing * 0.94 - 0.06, 0, 0); qRot(18, Math.max(0, bSwing) * 0.62 + 0.14, 0, 0); qRot(19, -bSwing * 0.20, 0, 0);
    } else if (clipName === 'wave') {
      // Crouch low & swipe front-left paw! Strictly periodic on T = 1.6s
      const ph = t * ((Math.PI * 2) / 1.6);
      const sw = Math.sin(ph * 2);
      qTrn(0, 0, -0.05, 0);
      qRot(1, 0.14, 0.08 * sw, 0);
      qRot(2, -0.18, 0.10 * sw, 0);
      qRot(3, -0.12, -0.14, 0);
      qRot(4, 0.08, 0.16, 0);
      qRot(5, 0.35, sw * 0.32, 0); qRot(6, 0.28, sw * 0.42, 0); qRot(7, 0.20, -sw * 0.35, 0);
      // Raised swiping front-left paw
      qRot(8, -1.05 + sw * 0.25, sw * 0.32, 0.28); qRot(9, 0.55 + sw * 0.25, 0, 0); qRot(10, 0.22, 0, sw * 0.28);
      // Braced other limbs
      qRot(11, -0.22, 0, 0); qRot(12, 0.42, 0, 0);
      qRot(14, 0.32, 0, 0); qRot(15, 0.48, 0, 0);
      qRot(17, 0.32, 0, 0); qRot(18, 0.48, 0, 0);
    }
    if (overrides) {
      if (Number.isFinite(overrides.headYaw)) {
        const hy = clamp(overrides.headYaw, -1.4, 1.4);
        qRot(3, 0, hy * 0.4, 0); qRot(4, 0, hy * 0.6, 0);
      }
      if (Number.isFinite(overrides.torsoTwist)) {
        const tt = clamp(overrides.torsoTwist, -1.0, 1.0);
        qRot(1, 0, tt * 0.45, 0); qRot(2, 0, tt * 0.55, 0);
      }
      if (Number.isFinite(overrides.lArmRaise)) {
        const la = clamp(overrides.lArmRaise, -0.6, 1.4);
        qRot(8, -la * 0.85, 0, 0); qRot(9, Math.max(0, la) * 0.45, 0, 0);
      }
      if (Number.isFinite(overrides.rArmRaise)) {
        const ra = clamp(overrides.rArmRaise, -0.6, 1.4);
        qRot(11, -ra * 0.85, 0, 0); qRot(12, Math.max(0, ra) * 0.45, 0, 0);
      }
      if (Number.isFinite(overrides.legStride)) {
        const ls = clamp(overrides.legStride, -1.2, 1.2);
        qRot(8, -ls * 0.5, 0, 0); qRot(11, ls * 0.5, 0, 0);
        qRot(14, -ls * 0.45, 0, 0); qRot(17, ls * 0.45, 0, 0);
      }
    }
    const res = evaluateRig(rig.skeleton, twists);
    const bonePositions = (scratch?.bonePositions && scratch.bonePositions.length === n * 3)
      ? scratch.bonePositions
      : new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      bonePositions[i * 3] = res.worldPoses[i * 7 + 4];
      bonePositions[i * 3 + 1] = res.worldPoses[i * 7 + 5];
      bonePositions[i * 3 + 2] = res.worldPoses[i * 7 + 6];
    }
    return { ...res, bonePositions, twists };
  }

  let bm = rig._boneMap;
  if (!bm || bm.length !== HUMANOID_BONE_NAMES.length) {
    bm = resolveHumanoidBoneMap(rig);
    if (rig && typeof rig === 'object' && !Object.isFrozen(rig)) rig._boneMap = bm;
  }
  const rot = (slot, rx, ry, rz) => setBoneRot(twists, bm[slot], rx, ry, rz, n);
  const trn = (slot, tx, ty, tz) => setBoneTrans(twists, bm[slot], tx, ty, tz, n);

  if (clipName === 'idle') {
    // Strictly periodic on T = 2.8s (integer harmonics k=1, k=2)
    const omega = (Math.PI * 2) / 2.8;
    const s = Math.sin(t * omega);
    const c = Math.cos(t * omega);
    const s2 = Math.sin(t * omega * 2);
    const heavy = skelType === 'mech' ? 0.65 : 1.0;
    trn(0, 0, s * 0.014 * heavy, 0);
    rot(0, 0.01, s * 0.022 * heavy, c * 0.012 * heavy);
    rot(1, s * 0.024 * heavy, s * 0.036 * heavy, -c * 0.010 * heavy);
    rot(2, s * 0.032 * heavy, 0, 0);
    rot(3, -s * 0.012, s2 * 0.045, 0);
    rot(4, -s * 0.022, s2 * 0.085, c * 0.018);
    // Natural clavicles & relaxed heroic guard breathing (-rz drops lArm, +rz drops rArm)
    rot(5, 0, 0, s * 0.016 * heavy);
    rot(6, 0.05 + s * 0.03 * heavy, 0, -0.34 + c * 0.02 * heavy);
    rot(7, -0.24 - s * 0.04 * heavy, 0, 0);
    rot(8, -0.04, 0, c * 0.03);
    rot(9, 0, 0, -s * 0.016 * heavy);
    rot(10, 0.05 - s * 0.03 * heavy, 0, 0.34 - c * 0.02 * heavy);
    rot(11, -0.24 + s * 0.04 * heavy, 0, 0);
    rot(12, -0.04, 0, -c * 0.03);
    rot(13, -0.04, 0, 0);
    rot(14, 0.06 * heavy, 0, 0);
    rot(16, 0.02, 0, 0);
    rot(17, 0.07 * heavy, 0, 0);
  } else if (clipName === 'walk') {
    // 4-phase biomechanical human gait (heel-strike -> loading -> toe-off -> swing), strictly periodic T = 1.05s
    const ph = t * ((Math.PI * 2) / 1.05);
    const s = Math.sin(ph);
    const s2 = Math.sin(ph * 2);
    const c = Math.cos(ph);
    const c2 = Math.cos(ph * 2);
    const stomp = skelType === 'mech' ? 1.35 : 1.0;
    const stride = skelType === 'mech' ? 0.78 : 1.0;
    // Pelvis bounce, yaw torsion & subtle Trendelenburg hip list
    trn(0, s * 0.018, c2 * 0.030 * stomp, 0);
    rot(0, 0.045 * stomp, -s * 0.125 * stride, s * 0.042 * stomp);
    // Counter-rotating spine & chest + slight forward athletic lean
    rot(1, 0.04, s * 0.115 * stride, -s * 0.034);
    rot(2, 0.03 + s2 * 0.020, s * 0.105 * stride, -s * 0.018);
    rot(3, -0.025, -s * 0.035, 0);
    rot(4, -0.045, -s * 0.068, 0);
    // Left leg: hip swing, high swing-knee clearance, loading cushion, heel-strike dorsiflexion & toe-off
    const lSwingKnee = Math.max(0, c) * 0.84;
    const lLoadKnee = Math.max(0, -c) * 0.15;
    const lHeel = Math.max(0, s) * -0.26;
    const lToeOff = Math.max(0, -s) * 0.28;
    rot(13, -s * 0.56 * stride, 0, 0);
    rot(14, (lSwingKnee + lLoadKnee + Math.max(0, -s) * 0.18) * stride, 0, 0);
    rot(15, (lHeel + lToeOff - Math.max(0, c) * 0.16) * stride, 0, 0);
    // Right leg (180 deg opposite phase)
    const rSwingKnee = Math.max(0, -c) * 0.84;
    const rLoadKnee = Math.max(0, c) * 0.15;
    const rHeel = Math.max(0, -s) * -0.26;
    const rToeOff = Math.max(0, s) * 0.28;
    rot(16, s * 0.56 * stride, 0, 0);
    rot(17, (rSwingKnee + rLoadKnee + Math.max(0, s) * 0.18) * stride, 0, 0);
    rot(18, (rHeel + rToeOff - Math.max(0, -c) * 0.16) * stride, 0, 0);
    // Clavicle lead + swinging arms + forearm flexion lag + inertial wrist follow-through
    rot(5, 0, s * 0.065 * stride, 0);
    rot(6, s * 0.52 * stride, 0, -0.40);
    rot(7, -0.36 - Math.max(0, -s) * 0.44 * stride, 0, 0);
    rot(8, Math.sin(ph - 0.5) * -0.10 * stride, 0, 0);
    rot(9, 0, -s * 0.065 * stride, 0);
    rot(10, -s * 0.52 * stride, 0, 0.40);
    rot(11, -0.36 - Math.max(0, s) * 0.44 * stride, 0, 0);
    rot(12, Math.sin(ph - 0.5) * 0.10 * stride, 0, 0);
  } else if (clipName === 'combat') {
    // Coiled athletic stance -> hip-led diagonal overhead-to-cross-body whip slash (T = 1.25s)
    const ph = (((t % 1.25) + 1.25) % 1.25) / 1.25;
    let rArmRx, rArmRz, rElbRx, rWristRz, twist, lunge;
    if (ph < 0.36) {
      const k = ph / 0.36;
      const e = k * k * (3 - 2 * k);
      rArmRx = -0.38 - e * 1.76;
      rArmRz = -0.22 - e * 0.42;
      rElbRx = -0.48 - e * 0.48;
      rWristRz = -e * 0.28;
      twist = -e * 0.62;
      lunge = e * 0.20;
    } else if (ph < 0.56) {
      const k = (ph - 0.36) / 0.20;
      const e = 1 - Math.pow(1 - k, 3);
      rArmRx = -2.14 + e * 1.84;
      rArmRz = -0.64 + e * 1.28;
      rElbRx = -0.96 + e * 0.68;
      rWristRz = -0.28 + e * 0.68;
      twist = -0.62 + e * 1.32;
      lunge = 0.20 + e * 0.34;
    } else {
      const k = (ph - 0.56) / 0.44;
      const e = k * k * (3 - 2 * k);
      rArmRx = -0.30 * (1 - e) - 0.38 * e;
      rArmRz = 0.64 * (1 - e) - 0.22 * e;
      rElbRx = -0.28 * (1 - e) - 0.48 * e;
      rWristRz = 0.40 * (1 - e);
      twist = 0.70 * (1 - e);
      lunge = 0.54 * (1 - e);
    }
    trn(0, 0, -0.04 - lunge * 0.09, lunge * 0.10);
    rot(0, lunge * 0.07, twist * 0.28, 0);
    rot(1, 0.06 + lunge * 0.20, twist * 0.44, 0);
    rot(2, 0.04 + lunge * 0.12, twist * 0.60, 0);
    rot(3, -0.04 - lunge * 0.08, -twist * 0.28, 0);
    rot(4, -0.06 - lunge * 0.12, -twist * 0.46, 0);
    rot(9, 0, -twist * 0.24, -0.14 + Math.max(0, rArmRz) * 0.22);
    rot(10, rArmRx, twist * 0.28, rArmRz);
    rot(11, rElbRx, 0, 0);
    rot(12, -0.08 * lunge, 0, rWristRz);
    rot(5, 0, twist * 0.16, 0.08);
    rot(6, 0.22 + rArmRx * 0.22, 0, 0.24);
    rot(7, -0.66, 0, 0);
    rot(13, -lunge * 0.64 - 0.22, 0, 0);
    rot(14, lunge * 0.58 + 0.24, 0, 0);
    rot(15, -0.08 + lunge * 0.06, 0, 0);
    rot(16, lunge * 0.44 + 0.18, 0, 0);
    rot(17, 0.24, 0, 0);
    rot(18, -lunge * 0.22, 0, 0);
  } else if (clipName === 'wave') {
    // Strictly periodic on T = 1.6s (k=2 crisp waves, k=1 head bob)
    const omega = (Math.PI * 2) / 1.6;
    const w = Math.sin(t * omega * 2);
    const b = Math.sin(t * omega);
    rot(2, -0.04, -0.08, -0.05);
    rot(3, 0.02, 0.04, 0.025 * b);
    rot(4, 0.02, 0.08, 0.045 * b);
    rot(9, 0, 0, -0.22);
    rot(10, -0.35, 0, -1.78);
    rot(11, -0.22, 0, -0.92 + w * 0.34);
    rot(12, 0, 0, w * 0.22);
    rot(6, 0.08, 0, 0.08);
    rot(7, -0.28, 0, 0);
  }

  // Archetype secondary bone layers (strictly periodic per clip)
  if (skelType === 'winged' && n >= 26 && clipName !== 'a_pose') {
    const period = clipName === 'idle' ? 2.8 : (clipName === 'walk' ? 1.05 : (clipName === 'combat' ? 1.25 : 1.6));
    const ph = t * ((Math.PI * 2) / period);
    const amp = clipName === 'combat' ? 0.42 : (clipName === 'walk' ? 0.30 : (clipName === 'wave' ? 0.24 : 0.20));
    const sweepAmp = clipName === 'combat' ? 0.24 : 0.12;
    const w0 = Math.sin(ph);
    const w1 = Math.sin(ph - 0.55);
    const w2 = Math.sin(ph - 1.15);
    const sw = Math.cos(ph);
    // Hover bob on idle/combat for seraph wings
    if (clipName === 'idle') trn(0, 0, Math.sin(ph - 0.35) * 0.038, 0);
    if (clipName === 'combat') trn(0, 0, Math.sin(ph) * 0.055, 0);
    // Left wing (+X): +rz lifts up; Right wing (-X): -rz lifts up
    setBoneRot(twists, 20, 0, -0.10 + sw * sweepAmp, 0.12 + w0 * amp, n);
    setBoneRot(twists, 21, 0, sw * sweepAmp * 0.7, w1 * amp * 0.82, n);
    setBoneRot(twists, 22, 0, sw * sweepAmp * 0.5, w2 * amp * 0.95, n);
    setBoneRot(twists, 23, 0, 0.10 - sw * sweepAmp, -0.12 - w0 * amp, n);
    setBoneRot(twists, 24, 0, -sw * sweepAmp * 0.7, -w1 * amp * 0.82, n);
    setBoneRot(twists, 25, 0, -sw * sweepAmp * 0.5, -w2 * amp * 0.95, n);
  } else if (skelType === 'mech' && n >= 22 && clipName !== 'a_pose') {
    const period = clipName === 'idle' ? 2.8 : (clipName === 'walk' ? 1.05 : (clipName === 'combat' ? 1.25 : 1.6));
    const ph = t * ((Math.PI * 2) / period);
    const s = Math.sin(ph), c = Math.cos(ph);
    if (clipName === 'combat') {
      // Alternating shoulder cannon recoil + target tracking
      const recL = Math.max(0, s) * 0.24;
      const recR = Math.max(0, -s) * 0.24;
      setBoneRot(twists, 20, -recL, 0.08 * c, 0, n);
      setBoneTrans(twists, 20, 0, 0, -recL * 0.08, n);
      setBoneRot(twists, 21, -recR, -0.08 * c, 0, n);
      setBoneTrans(twists, 21, 0, 0, -recR * 0.08, n);
    } else if (clipName === 'walk') {
      setBoneRot(twists, 20, s * 0.08, -c * 0.12, 0.03 * s, n);
      setBoneRot(twists, 21, -s * 0.08, -c * 0.12, -0.03 * s, n);
    } else {
      // Independent radar sweep on shoulder weapon pods
      setBoneRot(twists, 20, -0.04 + 0.05 * s, Math.sin(ph) * 0.18, 0, n);
      setBoneRot(twists, 21, -0.04 - 0.05 * s, Math.sin(ph + 1.0) * 0.18, 0, n);
    }
  }

  // Clamped anatomical interactive user joint overrides (sliders)
  if (overrides) {
    if (Number.isFinite(overrides.headYaw)) {
      const hy = clamp(overrides.headYaw, -1.4, 1.4);
      rot(3, 0, hy * 0.35, 0);
      rot(4, 0, hy * 0.65, 0);
    }
    if (Number.isFinite(overrides.torsoTwist)) {
      const tt = clamp(overrides.torsoTwist, -1.2, 1.2);
      rot(1, 0, tt * 0.45, 0);
      rot(2, 0, tt * 0.55, 0);
    }
    if (Number.isFinite(overrides.rArmRaise)) {
      const ra = clamp(overrides.rArmRaise, -0.6, 1.55);
      rot(9, 0, 0, -ra * 0.20);
      rot(10, -ra * 0.48, 0, -ra * 0.85);
      rot(11, -Math.max(0, ra) * 0.42, 0, 0);
    }
    if (Number.isFinite(overrides.lArmRaise)) {
      const la = clamp(overrides.lArmRaise, -0.6, 1.55);
      rot(5, 0, 0, la * 0.20);
      rot(6, -la * 0.48, 0, la * 0.85);
      rot(7, -Math.max(0, la) * 0.42, 0, 0);
    }
    if (Number.isFinite(overrides.legStride)) {
      const ls = clamp(overrides.legStride, -1.2, 1.2);
      rot(13, -ls * 0.62, 0, 0);
      rot(14, Math.max(0, ls) * 0.55 + Math.abs(ls) * 0.14, 0, 0);
      rot(16, ls * 0.62, 0, 0);
      rot(17, Math.max(0, -ls) * 0.55 + Math.abs(ls) * 0.14, 0, 0);
    }
  }

  const res = evaluateRig(rig.skeleton, twists);
  const bonePositions = (scratch?.bonePositions && scratch.bonePositions.length === n * 3)
    ? scratch.bonePositions
    : new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    bonePositions[i * 3] = res.worldPoses[i * 7 + 4];
    bonePositions[i * 3 + 1] = res.worldPoses[i * 7 + 5];
    bonePositions[i * 3 + 2] = res.worldPoses[i * 7 + 6];
  }
  return { ...res, bonePositions, twists };
}

/**
 * Bakes procedural SE(3) clip into glTF-ready local quaternion rotation tracks [x,y,z,w]
 * and local translation tracks [x,y,z].
 */
export function bakeClipKeyframes(rig, clipName = 'idle', fps = 15) {
  const clips = createHumanoidAnimationClips(rig);
  const meta = clips.find((c) => c.name === clipName) ?? clips[0];
  const duration = meta.duration;
  const frameCount = Math.max(2, Math.ceil(duration * fps) + 1);
  const times = new Float32Array(frameCount);
  const n = rig.boneCount ?? rig.skeleton?.count ?? 0;
  const parents = rig.parents ?? rig.skeleton?.parents ?? new Int32Array(n).fill(-1);
  const boneRotations = Array.from({ length: n }, () => new Float32Array(frameCount * 4));
  const boneTranslations = Array.from({ length: n }, () => new Float32Array(frameCount * 3));

  const scratch = { twists: new Float64Array(n * 6), bonePositions: new Float32Array(n * 3) };
  for (let f = 0; f < frameCount; f++) {
    const t = Math.min(duration, (f / (frameCount - 1)) * duration);
    times[f] = t;
    const pose = sampleArticulatedPose(rig, meta.name, t, {}, scratch);
    for (let b = 0; b < n; b++) {
      const p = parents[b];
      const wo = b * 7;
      let qw, qx, qy, qz, tx, ty, tz;
      if (p < 0) {
        qw = pose.worldPoses[wo]; qx = pose.worldPoses[wo + 1]; qy = pose.worldPoses[wo + 2]; qz = pose.worldPoses[wo + 3];
        tx = pose.worldPoses[wo + 4]; ty = pose.worldPoses[wo + 5]; tz = pose.worldPoses[wo + 6];
      } else {
        const po = p * 7;
        const pw = pose.worldPoses[po], px = -pose.worldPoses[po + 1], py = -pose.worldPoses[po + 2], pz = -pose.worldPoses[po + 3];
        const cw = pose.worldPoses[wo], cx = pose.worldPoses[wo + 1], cy = pose.worldPoses[wo + 2], cz = pose.worldPoses[wo + 3];
        qw = pw * cw - px * cx - py * cy - pz * cz;
        qx = pw * cx + px * cw + py * cz - pz * cy;
        qy = pw * cy - px * cz + py * cw + pz * cx;
        qz = pw * cz + px * cy - py * cx + pz * cw;
        // Local translation: conj(q_parent) * (t_child - t_parent)
        const dx = pose.worldPoses[wo + 4] - pose.worldPoses[po + 4];
        const dy = pose.worldPoses[wo + 5] - pose.worldPoses[po + 5];
        const dz = pose.worldPoses[wo + 6] - pose.worldPoses[po + 6];
        const ix = pw * dx + py * dz - pz * dy;
        const iy = pw * dy + pz * dx - px * dz;
        const iz = pw * dz + px * dy - py * dx;
        const iw = -px * dx - py * dy - pz * dz;
        tx = ix * pw + iw * -px + iy * -pz - iz * -py;
        ty = iy * pw + iw * -py + iz * -px - ix * -pz;
        tz = iz * pw + iw * -pz + ix * -py - iy * -px;
      }
      const ql = Math.hypot(qw, qx, qy, qz) || 1;
      const dst = boneRotations[b];
      dst[f * 4] = qx / ql;
      dst[f * 4 + 1] = qy / ql;
      dst[f * 4 + 2] = qz / ql;
      dst[f * 4 + 3] = qw / ql;
      const td = boneTranslations[b];
      td[f * 3] = tx;
      td[f * 3 + 1] = ty;
      td[f * 3 + 2] = tz;
    }
  }
  return { name: meta.name, duration, times, boneRotations, boneTranslations };
}

// ---------------------------------------------------------------------------
// Universal Real-Model Adapter (GLB 2.0 + Sprites + Turnaround Sheets)
// ---------------------------------------------------------------------------
function isGLBBytes(buf) {
  if (!buf) return false;
  const bytes = buf instanceof Uint8Array
    ? buf
    : (buf instanceof ArrayBuffer ? new Uint8Array(buf) : null);
  if (!bytes || bytes.byteLength < 12) return false;
  return bytes[0] === 0x67 && bytes[1] === 0x6C && bytes[2] === 0x54 && bytes[3] === 0x46; // 'glTF'
}

function mat4Identity() {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

function mat4Mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    o[c * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
    o[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
    o[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    o[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return o;
}

function mat4FromNode(node) {
  if (!node) return mat4Identity();
  if (Array.isArray(node.matrix) && node.matrix.length === 16) {
    return node.matrix.slice();
  }
  const t = Array.isArray(node.translation) ? node.translation : [0, 0, 0];
  const r = Array.isArray(node.rotation) ? node.rotation : [0, 0, 0, 1]; // glTF [x,y,z,w]
  const s = Array.isArray(node.scale) ? node.scale : [1, 1, 1];
  const rl = Math.hypot(r[0], r[1], r[2], r[3]) || 1;
  const x = r[0] / rl, y = r[1] / rl, z = r[2] / rl, w = r[3] / rl;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  const sx = s[0], sy = s[1], sz = s[2];
  return [
    (1 - (yy + zz)) * sx, (xy + wz) * sx,       (xz - wy) * sx,       0,
    (xy - wz) * sy,       (1 - (xx + zz)) * sy, (yz + wx) * sy,       0,
    (xz + wy) * sz,       (yz - wx) * sz,       (1 - (xx + yy)) * sz, 0,
    t[0],                 t[1],                 t[2],                 1,
  ];
}

function mat4Invert(m) {
  const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
  const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
  const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
  const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (Math.abs(det) < 1e-18) return null;
  const inv = 1 / det;
  return [
    (a11 * b11 - a12 * b10 + a13 * b09) * inv,
    (a02 * b10 - a01 * b11 - a03 * b09) * inv,
    (a31 * b05 - a32 * b04 + a33 * b03) * inv,
    (a22 * b04 - a21 * b05 - a23 * b03) * inv,
    (a12 * b08 - a10 * b11 - a13 * b07) * inv,
    (a00 * b11 - a02 * b08 + a03 * b07) * inv,
    (a32 * b02 - a30 * b05 - a33 * b01) * inv,
    (a20 * b05 - a22 * b02 + a23 * b01) * inv,
    (a10 * b10 - a11 * b08 + a13 * b06) * inv,
    (a01 * b08 - a00 * b10 - a03 * b06) * inv,
    (a30 * b04 - a31 * b02 + a33 * b00) * inv,
    (a21 * b02 - a20 * b04 - a23 * b00) * inv,
    (a11 * b07 - a10 * b09 - a12 * b06) * inv,
    (a00 * b09 - a01 * b07 + a02 * b06) * inv,
    (a31 * b01 - a30 * b03 - a32 * b00) * inv,
    (a20 * b03 - a21 * b01 + a22 * b00) * inv,
  ];
}

// Returns { quat: [qw, qx, qy, qz], pos: [tx, ty, tz] } from column-major 4x4 matrix
function mat4ToQuatTrans(m) {
  const sx = Math.hypot(m[0], m[1], m[2]) || 1;
  const sy = Math.hypot(m[4], m[5], m[6]) || 1;
  const sz = Math.hypot(m[8], m[9], m[10]) || 1;
  const m00 = m[0] / sx, m10 = m[1] / sx, m20 = m[2] / sx;
  const m01 = m[4] / sy, m11 = m[5] / sy, m21 = m[6] / sy;
  const m02 = m[8] / sz, m12 = m[9] / sz, m22 = m[10] / sz;
  const tr = m00 + m11 + m22;
  let qw, qx, qy, qz;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1.0) * 2;
    qw = 0.25 * s; qx = (m21 - m12) / s; qy = (m02 - m20) / s; qz = (m10 - m01) / s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1.0 + m00 - m11 - m22) * 2;
    qw = (m21 - m12) / s; qx = 0.25 * s; qy = (m01 + m10) / s; qz = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1.0 + m11 - m00 - m22) * 2;
    qw = (m02 - m20) / s; qx = (m01 + m10) / s; qy = 0.25 * s; qz = (m12 + m21) / s;
  } else {
    const s = Math.sqrt(1.0 + m22 - m00 - m11) * 2;
    qw = (m10 - m01) / s; qx = (m02 + m20) / s; qy = (m12 + m21) / s; qz = 0.25 * s;
  }
  const ql = Math.hypot(qw, qx, qy, qz) || 1;
  return { quat: [qw / ql, qx / ql, qy / ql, qz / ql], pos: [m[12], m[13], m[14]] };
}

function quatConjMul(pq, cq) {
  const pw = pq[0], px = -pq[1], py = -pq[2], pz = -pq[3];
  const cw = cq[0], cx = cq[1], cy = cq[2], cz = cq[3];
  const w = pw * cw - px * cx - py * cy - pz * cz;
  const x = pw * cx + px * cw + py * cz - pz * cy;
  const y = pw * cy - px * cz + py * cw + pz * cx;
  const z = pw * cz + px * cy - py * cx + pz * cw;
  const l = Math.hypot(w, x, y, z) || 1;
  return [w / l, x / l, y / l, z / l];
}

function quatRotateVec(q, vx, vy, vz) {
  const qw = q[0], qx = q[1], qy = q[2], qz = q[3];
  const ix = qw * vx + qy * vz - qz * vy;
  const iy = qw * vy + qz * vx - qx * vz;
  const iz = qw * vz + qx * vy - qy * vx;
  const iw = -qx * vx - qy * vy - qz * vz;
  return [
    ix * qw + iw * -qx + iy * -qz - iz * -qy,
    iy * qw + iw * -qy + iz * -qx - ix * -qz,
    iz * qw + iw * -qz + ix * -qy - iy * -qx,
  ];
}

function decodeBase64Pure(b64) {
  const clean = b64.replace(/\s+/g, '');
  const table = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const map = new Int16Array(128).fill(-1);
  for (let i = 0; i < table.length; i++) map[table.charCodeAt(i)] = i;
  const pad = clean.endsWith('==') ? 2 : (clean.endsWith('=') ? 1 : 0);
  const outLen = Math.max(0, ((clean.length * 3) >> 2) - pad);
  const out = new Uint8Array(outLen);
  let oi = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = map[clean.charCodeAt(i)] & 63;
    const b = map[clean.charCodeAt(i + 1)] & 63;
    const c = clean.charCodeAt(i + 2) === 61 ? 0 : (map[clean.charCodeAt(i + 2)] & 63);
    const d = clean.charCodeAt(i + 3) === 61 ? 0 : (map[clean.charCodeAt(i + 3)] & 63);
    const triple = (a << 18) | (b << 12) | (c << 6) | d;
    if (oi < outLen) out[oi++] = (triple >> 16) & 255;
    if (oi < outLen) out[oi++] = (triple >> 8) & 255;
    if (oi < outLen) out[oi++] = triple & 255;
  }
  return out;
}

const GLB_MAX_BYTES = 128 * 1024 * 1024;
const GLB_MAX_JSON_BYTES = 16 * 1024 * 1024;
const GLB_MAX_VERTS = 2_000_000;
const GLB_MAX_INDICES = 6_000_000;
const GLB_MAX_ALLOC_BYTES = 256 * 1024 * 1024;
const GLB_TYPE_COMPS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const GLB_COMP_CTORS = {
  5120: Int8Array,
  5121: Uint8Array,
  5122: Int16Array,
  5123: Uint16Array,
  5125: Uint32Array,
  5126: Float32Array,
};

function readAccessor(gltf, binBytes, accIdx) {
  if (accIdx === undefined || accIdx === null) return null;
  const acc = gltf.accessors?.[accIdx];
  if (!acc) return null;
  const bv = gltf.bufferViews?.[acc.bufferView];
  if (!bv) return null;
  const numComps = GLB_TYPE_COMPS[acc.type];
  if (!numComps) {
    throw new TypeError(`GLB accessor ${accIdx} has unknown type "${acc.type}"`);
  }
  const Ctor = GLB_COMP_CTORS[acc.componentType];
  if (!Ctor) {
    throw new TypeError(`GLB accessor ${accIdx} has unsupported componentType ${acc.componentType}`);
  }
  const count = acc.count ?? 0;
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError(`GLB accessor ${accIdx} has invalid count ${acc.count}`);
  }
  const bvOff = bv.byteOffset ?? 0;
  const accOff = acc.byteOffset ?? 0;
  if (!Number.isInteger(bvOff) || bvOff < 0 || !Number.isInteger(accOff) || accOff < 0) {
    throw new RangeError(`GLB accessor ${accIdx} has invalid negative byte offset`);
  }
  const byteOff = bvOff + accOff;
  const bpe = Ctor.BYTES_PER_ELEMENT;
  const minStride = numComps * bpe;
  const stride = bv.byteStride !== undefined ? bv.byteStride : minStride;
  if (!Number.isInteger(stride) || stride < minStride) {
    throw new RangeError(`GLB accessor ${accIdx} stride ${stride} < element size ${minStride}`);
  }
  const totalElems = count * numComps;
  const normalized = Boolean(acc.normalized) && acc.componentType !== 5126;
  const outBpe = normalized ? 4 : bpe;
  if (!Number.isSafeInteger(totalElems) || totalElems * outBpe > GLB_MAX_ALLOC_BYTES) {
    throw new RangeError(`GLB accessor ${accIdx} allocation exceeds limit`);
  }
  if (count === 0) return normalized ? new Float32Array(0) : new Ctor(0);
  const lastEnd = byteOff + (count - 1) * stride + minStride;
  if (!Number.isSafeInteger(lastEnd) || byteOff < 0 || lastEnd > binBytes.byteLength) {
    throw new RangeError(`GLB accessor ${accIdx} out of bounds (${byteOff}..${lastEnd} > ${binBytes.byteLength})`);
  }
  const out = normalized ? new Float32Array(totalElems) : new Ctor(totalElems);
  const dv = new DataView(binBytes.buffer, binBytes.byteOffset, binBytes.byteLength);
  for (let i = 0; i < count; i++) {
    const base = byteOff + i * stride;
    for (let c = 0; c < numComps; c++) {
      const p = base + c * bpe;
      const dst = i * numComps + c;
      if (acc.componentType === 5126) out[dst] = dv.getFloat32(p, true);
      else if (acc.componentType === 5125) out[dst] = dv.getUint32(p, true);
      else if (acc.componentType === 5123) {
        const v = dv.getUint16(p, true);
        out[dst] = normalized ? v / 65535 : v;
      } else if (acc.componentType === 5122) {
        const v = dv.getInt16(p, true);
        out[dst] = normalized ? Math.max(-1, v / 32767) : v;
      } else if (acc.componentType === 5121) {
        const v = dv.getUint8(p);
        out[dst] = normalized ? v / 255 : v;
      } else {
        const v = dv.getInt8(p);
        out[dst] = normalized ? Math.max(-1, v / 127) : v;
      }
    }
  }
  return out;
}

/**
 * Zero-dependency binary glTF 2.0 (.glb) parser extracting scene-transformed geometry,
 * normalized/topologically sorted skinning with inverseBindMatrices, and embedded/data-URI images.
 */
export function parseMinimalGLB(input) {
  const bytes = input instanceof Uint8Array
    ? input
    : (input instanceof ArrayBuffer ? new Uint8Array(input) : null);
  if (!isGLBBytes(bytes)) throw new Error('Invalid GLB header (expected glTF 2.0 magic)');
  if (bytes.byteLength > GLB_MAX_BYTES) {
    throw new RangeError(`GLB size ${bytes.byteLength} exceeds max ${GLB_MAX_BYTES}`);
  }
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = dv.getUint32(4, true);
  if (version !== 2) throw new Error(`Unsupported GLB version ${version}`);

  let offset = 12;
  let gltf = null;
  let binBytes = new Uint8Array(0);
  while (offset + 8 <= bytes.byteLength) {
    const len = dv.getUint32(offset, true);
    const type = dv.getUint32(offset + 4, true);
    if ((len & 3) !== 0) {
      throw new RangeError(`GLB chunk length ${len} is not 4-byte aligned`);
    }
    if (len > bytes.byteLength - offset - 8) throw new RangeError('GLB chunk exceeds file length');
    const chunk = bytes.subarray(offset + 8, offset + 8 + len);
    if (type === 0x4E4F534A) {
      if (len > GLB_MAX_JSON_BYTES) throw new RangeError(`GLB JSON chunk exceeds max ${GLB_MAX_JSON_BYTES}`);
      gltf = JSON.parse(new TextDecoder().decode(chunk));
    } else if (type === 0x004E4942) {
      binBytes = chunk;
    }
    offset += 8 + len;
  }
  if (!gltf) throw new Error('GLB missing JSON chunk');

  const reqExts = Array.isArray(gltf.extensionsRequired) ? gltf.extensionsRequired : [];
  for (const ext of reqExts) {
    if (ext === 'KHR_draco_mesh_compression' || ext === 'EXT_meshopt_compression') {
      throw new Error(`Unsupported GLB compression extension: ${ext} (re-export uncompressed glTF 2.0)`);
    }
  }

  // Build scene-graph world matrices for every node
  const nodes = Array.isArray(gltf.nodes) ? gltf.nodes : [];
  const parentOfNode = new Int32Array(nodes.length).fill(-1);
  nodes.forEach((nd, ni) => {
    if (Array.isArray(nd.children)) {
      for (const ch of nd.children) if (ch >= 0 && ch < nodes.length) parentOfNode[ch] = ni;
    }
  });
  const worldMats = new Array(nodes.length);
  const computeNodeWorld = (ni, stack = new Set()) => {
    if (worldMats[ni]) return worldMats[ni];
    if (stack.has(ni)) return mat4Identity();
    stack.add(ni);
    const local = mat4FromNode(nodes[ni]);
    const p = parentOfNode[ni];
    const wm = p >= 0 ? mat4Mul(computeNodeWorld(p, stack), local) : local;
    worldMats[ni] = wm;
    stack.delete(ni);
    return wm;
  };
  for (let i = 0; i < nodes.length; i++) computeNodeWorld(i);

  // Collect mesh instances via active scene traversal (fallback to gltf.meshes if no scene nodes)
  const meshInstances = [];
  const activeScene = gltf.scenes?.[gltf.scene ?? 0];
  const rootNodes = Array.isArray(activeScene?.nodes) && activeScene.nodes.length > 0
    ? activeScene.nodes
    : nodes.map((_, i) => i).filter((i) => parentOfNode[i] < 0);
  const visitedNodes = new Set();
  const walkNode = (ni) => {
    if (ni < 0 || ni >= nodes.length || visitedNodes.has(ni)) return;
    visitedNodes.add(ni);
    const nd = nodes[ni];
    if (nd.mesh !== undefined && gltf.meshes?.[nd.mesh]) {
      meshInstances.push({
        mesh: gltf.meshes[nd.mesh],
        worldMat: worldMats[ni],
        skinIdx: nd.skin !== undefined ? nd.skin : -1,
      });
    }
    if (Array.isArray(nd.children)) for (const ch of nd.children) walkNode(ch);
  };
  for (const rn of rootNodes) walkNode(rn);
  if (meshInstances.length === 0 && Array.isArray(gltf.meshes)) {
    for (const gm of gltf.meshes) meshInstances.push({ mesh: gm, worldMat: mat4Identity(), skinIdx: -1 });
  }

  const posList = [], nrmList = [], uvList = [], jntList = [], wgtList = [], idxList = [];
  let vBase = 0;
  let totalIdx = 0;
  let hasSkinAttrs = false;
  let primaryMatIdx = -1;
  let primarySkinIdx = -1;
  const missingUvRanges = [];

  for (const inst of meshInstances) {
    const gm = inst.mesh;
    const wm = inst.worldMat;
    if (primarySkinIdx < 0 && inst.skinIdx >= 0) primarySkinIdx = inst.skinIdx;
    // Upper 3x3 inverse-transpose for correct normal transform under non-uniform scale
    const wmInv = mat4Invert(wm);
    const nm00 = wmInv ? wmInv[0] : wm[0], nm01 = wmInv ? wmInv[4] : wm[1], nm02 = wmInv ? wmInv[8] : wm[2];
    const nm10 = wmInv ? wmInv[1] : wm[4], nm11 = wmInv ? wmInv[5] : wm[5], nm12 = wmInv ? wmInv[9] : wm[6];
    const nm20 = wmInv ? wmInv[2] : wm[8], nm21 = wmInv ? wmInv[6] : wm[9], nm22 = wmInv ? wmInv[10] : wm[10];

    for (const prim of gm.primitives || []) {
      if (prim.extensions?.KHR_draco_mesh_compression || prim.extensions?.EXT_meshopt_compression) {
        throw new Error('Unsupported compressed GLB primitive (Draco/Meshopt)');
      }
      // Only triangles (default mode 4) are supported
      if (prim.mode !== undefined && prim.mode !== 4) continue;
      const pRaw = readAccessor(gltf, binBytes, prim.attributes?.POSITION);
      if (!pRaw || pRaw.length < 9) continue;
      if (primaryMatIdx < 0 && prim.material !== undefined) primaryMatIdx = prim.material;
      const vc = (pRaw.length / 3) | 0;
      if (vBase + vc > GLB_MAX_VERTS) {
        throw new RangeError(`GLB vertex count exceeds max ${GLB_MAX_VERTS}`);
      }
      const nRaw = readAccessor(gltf, binBytes, prim.attributes?.NORMAL);
      const uRaw = readAccessor(gltf, binBytes, prim.attributes?.TEXCOORD_0);
      const jRaw = readAccessor(gltf, binBytes, prim.attributes?.JOINTS_0);
      const wRaw = readAccessor(gltf, binBytes, prim.attributes?.WEIGHTS_0);
      const ix = prim.indices !== undefined ? readAccessor(gltf, binBytes, prim.indices) : null;

      // Apply scene-graph world transform to vertex positions
      const p = new Float32Array(vc * 3);
      for (let i = 0; i < vc; i++) {
        const o = i * 3;
        const x = pRaw[o], y = pRaw[o + 1], z = pRaw[o + 2];
        p[o]     = wm[0] * x + wm[4] * y + wm[8]  * z + wm[12];
        p[o + 1] = wm[1] * x + wm[5] * y + wm[9]  * z + wm[13];
        p[o + 2] = wm[2] * x + wm[6] * y + wm[10] * z + wm[14];
      }

      let localIdx;
      if (ix) {
        if (totalIdx + ix.length > GLB_MAX_INDICES) {
          throw new RangeError(`GLB index count exceeds max ${GLB_MAX_INDICES}`);
        }
        localIdx = new Uint32Array(ix.length);
        for (let k = 0; k < ix.length; k++) {
          const iv = ix[k];
          if (!Number.isInteger(iv) || iv < 0 || iv >= vc) {
            throw new RangeError(`GLB primitive index ${iv} out of range for vertex count ${vc}`);
          }
          localIdx[k] = iv;
        }
      } else {
        if (totalIdx + vc > GLB_MAX_INDICES) {
          throw new RangeError(`GLB index count exceeds max ${GLB_MAX_INDICES}`);
        }
        localIdx = new Uint32Array(vc);
        for (let k = 0; k < vc; k++) localIdx[k] = k;
      }
      totalIdx += localIdx.length;

      // Per-primitive smooth normals if missing (fixes mixed prims leaving [0,0,0]!)
      let n;
      if (nRaw && nRaw.length >= vc * 3) {
        n = new Float32Array(vc * 3);
        for (let i = 0; i < vc; i++) {
          const o = i * 3;
          const x = nRaw[o], y = nRaw[o + 1], z = nRaw[o + 2];
          const nx = nm00 * x + nm01 * y + nm02 * z;
          const ny = nm10 * x + nm11 * y + nm12 * z;
          const nz = nm20 * x + nm21 * y + nm22 * z;
          const l = Math.hypot(nx, ny, nz) || 1;
          n[o] = nx / l; n[o + 1] = ny / l; n[o + 2] = nz / l;
        }
      } else {
        n = computeSmoothNormals(p, localIdx);
      }

      const primHasUv = Boolean(uRaw && uRaw.length >= vc * 2);
      if (!primHasUv) missingUvRanges.push({ start: vBase, count: vc });
      posList.push(p);
      nrmList.push(n);
      uvList.push(primHasUv ? uRaw.subarray(0, vc * 2) : new Float32Array(vc * 2));
      if (jRaw && wRaw) {
        hasSkinAttrs = true;
        if (jRaw.length < vc * 4 || wRaw.length < vc * 4) {
          throw new RangeError(`GLB skin attributes shorter than ${vc * 4} entries`);
        }
        jntList.push(jRaw instanceof Uint16Array ? jRaw.subarray(0, vc * 4) : Uint16Array.from(jRaw.subarray(0, vc * 4)));
        const wf = new Float32Array(vc * 4);
        for (let i = 0; i < vc; i++) {
          const o = i * 4;
          let s = 0;
          for (let c = 0; c < 4; c++) { const v = Math.max(0, wRaw[o + c] || 0); wf[o + c] = v; s += v; }
          if (s > 1e-8) { const inv = 1 / s; wf[o] *= inv; wf[o + 1] *= inv; wf[o + 2] *= inv; wf[o + 3] *= inv; }
          else wf[o] = 1;
        }
        wgtList.push(wf);
      } else {
        jntList.push(new Uint16Array(vc * 4));
        const dw = new Float32Array(vc * 4);
        for (let k = 0; k < vc; k++) dw[k * 4] = 1;
        wgtList.push(dw);
      }
      const shifted = new Uint32Array(localIdx.length);
      for (let k = 0; k < localIdx.length; k++) shifted[k] = localIdx[k] + vBase;
      idxList.push(shifted);
      vBase += vc;
    }
  }
  if (vBase === 0) throw new Error('GLB contains no readable triangle mesh geometry');

  const concat = (Ctor, list) => {
    let total = 0;
    for (const a of list) total += a.length;
    const out = new Ctor(total);
    let o = 0;
    for (const a of list) { out.set(a, o); o += a.length; }
    return out;
  };

  const rawPos = concat(Float32Array, posList);
  const normals = concat(Float32Array, nrmList);
  const uvs = concat(Float32Array, uvList);
  const joints = hasSkinAttrs ? concat(Uint16Array, jntList) : null;
  const weights = hasSkinAttrs ? concat(Float32Array, wgtList) : null;
  const rawIdx = concat(Uint32Array, idxList);
  const indices = vBase > 65535 ? rawIdx : Uint16Array.from(rawIdx);

  // Normalize to standard VÆKTOR height 2.0 centered at X=0, Z=0, feet at Y=-1.0
  const rb = computeMeshBounds({ positions: rawPos });
  const hRaw = Math.max(1e-5, rb.max[1] - rb.min[1]);
  const wRawSpan = Math.max(1e-5, rb.max[0] - rb.min[0]);
  const scale = 2.0 / hRaw;
  const cx = (rb.min[0] + rb.max[0]) * 0.5;
  const cz = (rb.min[2] + rb.max[2]) * 0.5;
  const minY = rb.min[1];
  const positions = new Float32Array(rawPos.length);
  for (let i = 0; i < vBase; i++) {
    const o = i * 3;
    positions[o] = (rawPos[o] - cx) * scale;
    positions[o + 1] = (rawPos[o + 1] - minY) * scale - 1.0;
    positions[o + 2] = (rawPos[o + 2] - cz) * scale;
  }
  // Synthesize planar UVs strictly for primitives lacking TEXCOORD_0 (preserves genuine (0,0) UVs)
  for (const rng of missingUvRanges) {
    for (let i = rng.start; i < rng.start + rng.count; i++) {
      const uo = i * 2;
      uvs[uo] = clamp((rawPos[i * 3] - rb.min[0]) / wRawSpan, 0, 1);
      uvs[uo + 1] = clamp(1.0 - (rawPos[i * 3 + 1] - minY) / hRaw, 0, 1);
    }
  }

  // Parse native skin with topological sort, JOINTS_0 remap, and inverseBindMatrices
  let skin = null;
  const skinIdxUse = primarySkinIdx >= 0 ? primarySkinIdx : 0;
  if (hasSkinAttrs && Array.isArray(gltf.skins) && gltf.skins[skinIdxUse] && nodes.length > 0) {
    const gs = gltf.skins[skinIdxUse];
    const jointNodes = gs.joints || [];
    const nBones = jointNodes.length;
    if (nBones > 0) {
      const origNodeToOldBone = new Map();
      jointNodes.forEach((ni, bi) => {
        if (!Number.isInteger(ni) || ni < 0 || ni >= nodes.length) {
          throw new RangeError(`GLB skin joint node index ${ni} out of range`);
        }
        origNodeToOldBone.set(ni, bi);
      });
      // Topological sort so every parent bone index < child bone index; reject cycles
      const order = [];
      const state = new Uint8Array(nBones); // 0=unvisited, 1=visiting, 2=done
      const visit = (bi) => {
        if (state[bi] === 2) return;
        if (state[bi] === 1) {
          throw new Error(`GLB skeleton contains parent cycle at bone ${bi}`);
        }
        state[bi] = 1;
        let cur = parentOfNode[jointNodes[bi]];
        const seenAnc = new Set([jointNodes[bi]]);
        while (cur >= 0) {
          if (seenAnc.has(cur)) {
            throw new Error(`GLB skeleton contains node parent cycle at node ${cur}`);
          }
          seenAnc.add(cur);
          if (origNodeToOldBone.has(cur)) { visit(origNodeToOldBone.get(cur)); break; }
          cur = parentOfNode[cur];
        }
        state[bi] = 2;
        order.push(bi);
      };
      for (let bi = 0; bi < nBones; bi++) visit(bi);

      const oldToNew = new Int32Array(nBones);
      order.forEach((oldIdx, newIdx) => { oldToNew[oldIdx] = newIdx; });
      if (joints) {
        for (let k = 0; k < joints.length; k++) {
          const oj = joints[k];
          if (oj >= nBones) {
            throw new RangeError(`GLB joint index ${oj} out of range for skin bone count ${nBones}`);
          }
          joints[k] = oldToNew[oj];
        }
      }

      const ibmAcc = gs.inverseBindMatrices !== undefined
        ? readAccessor(gltf, binBytes, gs.inverseBindMatrices)
        : null;

      const parents = new Int32Array(nBones).fill(-1);
      const boneNames = new Array(nBones);
      const worldPts = new Array(nBones);
      const worldQuats = new Array(nBones);
      for (let newIdx = 0; newIdx < nBones; newIdx++) {
        const oldIdx = order[newIdx];
        const ni = jointNodes[oldIdx];
        boneNames[newIdx] = nodes[ni]?.name || `bone_${newIdx}`;
        let pCur = parentOfNode[ni];
        while (pCur >= 0) {
          if (origNodeToOldBone.has(pCur)) {
            const pNew = oldToNew[origNodeToOldBone.get(pCur)];
            if (pNew < newIdx) parents[newIdx] = pNew;
            break;
          }
          pCur = parentOfNode[pCur];
        }
        // Derive bind-world pose from IBM^-1 when present, else scene worldMat
        let bm = worldMats[ni] || mat4Identity();
        if (ibmAcc && ibmAcc.length >= (oldIdx + 1) * 16) {
          const ibmSlice = Array.from(ibmAcc.subarray(oldIdx * 16, (oldIdx + 1) * 16));
          const invIbm = mat4Invert(ibmSlice);
          if (invIbm) bm = invIbm;
        }
        const qt = mat4ToQuatTrans(bm);
        worldPts[newIdx] = [
          (qt.pos[0] - cx) * scale,
          (qt.pos[1] - minY) * scale - 1.0,
          (qt.pos[2] - cz) * scale,
        ];
        worldQuats[newIdx] = qt.quat;
      }
      skin = { numBones: nBones, boneNames, parents, worldPts, worldQuats };
    }
  }

  // Extract embedded PBR images (supports both bufferView and data: URIs)
  const extractImg = (texInfo) => {
    if (!texInfo || texInfo.index === undefined) return null;
    const tex = gltf.textures?.[texInfo.index];
    const img = tex && gltf.images?.[tex.source];
    if (!img) return null;
    if (img.bufferView !== undefined) {
      const bv = gltf.bufferViews?.[img.bufferView];
      if (!bv) return null;
      const off = bv.byteOffset || 0, len = bv.byteLength || 0;
      if (len <= 0 || off + len > binBytes.byteLength) return null;
      return { bytes: binBytes.slice(off, off + len), mimeType: img.mimeType || 'image/png' };
    }
    if (typeof img.uri === 'string' && img.uri.startsWith('data:')) {
      const m = img.uri.match(/^data:([^;,]+)?(;base64)?,([\s\S]*)$/);
      if (m && m[2]) {
        return { bytes: decodeBase64Pure(m[3]), mimeType: m[1] || img.mimeType || 'image/png' };
      }
    }
    return null;
  };
  const gMat = primaryMatIdx >= 0 ? gltf.materials?.[primaryMatIdx] : gltf.materials?.[0];
  const pbr = gMat?.pbrMetallicRoughness || {};
  const rawImages = {
    albedo: extractImg(pbr.baseColorTexture),
    normal: extractImg(gMat?.normalTexture),
    orm: extractImg(pbr.metallicRoughnessTexture) || extractImg(gMat?.occlusionTexture),
    emissive: extractImg(gMat?.emissiveTexture),
  };

  return {
    positions,
    normals,
    uvs,
    indices,
    joints,
    weights,
    skin,
    bounds: computeMeshBounds({ positions }),
    vertCount: vBase,
    triCount: (indices.length / 3) | 0,
    bytes: bytes.byteLength,
    rawImages,
    material: {
      baseColorFactor: Array.isArray(pbr.baseColorFactor) ? pbr.baseColorFactor.slice(0, 4) : [1, 1, 1, 1],
      metallicFactor: pbr.metallicFactor ?? 0.16,
      roughnessFactor: pbr.roughnessFactor ?? 0.48,
      emissiveFactor: Array.isArray(gMat?.emissiveFactor) ? gMat.emissiveFactor.slice(0, 3) : [0, 0, 0],
    },
    hasSourceSkin: Boolean(skin && joints && weights),
    gltf,
  };
}

/**
 * Fits a universal 20-bone SE(3) humanoid rig to any arbitrary static 3D mesh (e.g. untrigged .glb).
 */
export function autoRigMesh3D(positions, normals, bounds = null) {
  const b = bounds ?? computeMeshBounds({ positions });
  const H = Math.max(1e-4, b.max[1] - b.min[1]);
  const minY = b.min[1];
  const cx = (b.min[0] + b.max[0]) * 0.5;
  const cz = (b.min[2] + b.max[2]) * 0.5;
  const norm = [
    [ 0.00, 0.48,  0.00], [ 0.00, 0.57,  0.00], [ 0.00, 0.68,  0.00], [ 0.00, 0.79,  0.00], [ 0.00, 0.89,  0.00],
    [ 0.09, 0.73,  0.00], [ 0.17, 0.68,  0.00], [ 0.26, 0.57,  0.00], [ 0.34, 0.46,  0.00],
    [-0.09, 0.73,  0.00], [-0.17, 0.68,  0.00], [-0.26, 0.57,  0.00], [-0.34, 0.46,  0.00],
    [ 0.08, 0.44,  0.00], [ 0.10, 0.24,  0.00], [ 0.11, 0.05,  0.04],
    [-0.08, 0.44,  0.00], [-0.10, 0.24,  0.00], [-0.11, 0.05,  0.04],
    [ 0.00, 0.66, -0.11],
  ];
  const ends = [
    [ 0.00, 0.56,  0.00], [ 0.00, 0.67,  0.00], [ 0.00, 0.78,  0.00], [ 0.00, 0.85,  0.00], [ 0.00, 0.99,  0.00],
    [ 0.16, 0.70,  0.00], [ 0.25, 0.58,  0.00], [ 0.33, 0.47,  0.00], [ 0.40, 0.39,  0.00],
    [-0.16, 0.70,  0.00], [-0.25, 0.58,  0.00], [-0.33, 0.47,  0.00], [-0.40, 0.39,  0.00],
    [ 0.10, 0.25,  0.00], [ 0.11, 0.06,  0.02], [ 0.11, 0.01,  0.10],
    [-0.10, 0.25,  0.00], [-0.11, 0.06,  0.02], [-0.11, 0.01,  0.10],
    [ 0.00, 0.54, -0.14],
  ];
  const toW = (p) => [cx + p[0] * H, minY + p[1] * H, cz + p[2] * H];
  const sigmas = [0.10, 0.10, 0.11, 0.075, 0.11, 0.08, 0.08, 0.072, 0.068, 0.08, 0.08, 0.072, 0.068, 0.095, 0.085, 0.075, 0.095, 0.085, 0.075, 0.09].map((s) => s * H);
  const rig = buildRigFromWorldPoints(norm.map(toW), ends.map(toW), sigmas, { worldH: H, cx, source: 'auto_glb' }, null);
  const { joints, weights } = computeArticulatedWeights(positions, rig, null, b);
  void normals;
  return { rig, joints, weights };
}

function slugifyName(name) {
  return String(name || 'adapted-glb')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'adapted-glb';
}

/**
 * Universal adapter: accepts ANY real .glb (pre-rigged or static), a { front, back } sprite pair,
 * a side-by-side 2-view turnaround, or a single image RGBA, returning a unified VÆKTOR RigMesh asset.
 */
export function adaptModelToVaektorRig(input, opts = {}) {
  // Branch 1: Real binary glTF 2.0 (.glb)
  if (isGLBBytes(input)) {
    const parsed = parseMinimalGLB(input);
    let rig, joints, weights, preservedSourceSkin = false;

    if (parsed.hasSourceSkin && !opts.forceAutoSkin) {
      preservedSourceSkin = true;
      const n = parsed.skin.numBones;
      const bones = new Array(n);
      const restWorld = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const p = parsed.skin.parents[i];
        const wp = parsed.skin.worldPts[i];
        const wq = parsed.skin.worldQuats?.[i] || [1, 0, 0, 0];
        restWorld[i * 3] = wp[0]; restWorld[i * 3 + 1] = wp[1]; restWorld[i * 3 + 2] = wp[2];
        let localQ, tx, ty, tz;
        if (p < 0) {
          localQ = wq;
          tx = wp[0]; ty = wp[1]; tz = wp[2];
        } else {
          const pq = parsed.skin.worldQuats?.[p] || [1, 0, 0, 0];
          const pp = parsed.skin.worldPts[p];
          localQ = quatConjMul(pq, wq);
          const rt = quatRotateVec([pq[0], -pq[1], -pq[2], -pq[3]], wp[0] - pp[0], wp[1] - pp[1], wp[2] - pp[2]);
          tx = rt[0]; ty = rt[1]; tz = rt[2];
        }
        bones[i] = {
          name: parsed.skin.boneNames[i],
          parent: p,
          restPose: [localQ[0], localQ[1], localQ[2], localQ[3], tx, ty, tz],
        };
      }
      const skeleton = createSkeleton(bones);
      rig = {
        boneCount: n,
        boneNames: parsed.skin.boneNames.slice(),
        parents: parsed.skin.parents,
        restBonePos: restWorld,
        skeleton,
        boneSegments: [],
        landmarks: { worldH: parsed.bounds.max[1] - parsed.bounds.min[1], source: 'source_gltf' },
      };
      joints = parsed.joints;
      weights = parsed.weights;
    } else {
      const fitted = autoRigMesh3D(parsed.positions, parsed.normals, parsed.bounds);
      rig = fitted.rig;
      joints = fitted.joints;
      weights = fitted.weights;
    }

    const tangents = computeTangents(parsed.positions, parsed.normals, parsed.uvs, parsed.indices);
    const mesh = createMesh({
      positions: parsed.positions,
      normals: parsed.normals,
      uvs: parsed.uvs,
      tangents,
      indices: parsed.indices,
    });
    mesh.joints = joints;
    mesh.weights = weights;
    mesh.rig = rig;
    // Enable procedural humanoid clips on auto-rigged meshes and on preserved rigs with matching humanoid bones
    const bm = resolveHumanoidBoneMap(rig);
    let matchedBones = 0;
    for (let i = 0; i < bm.length; i++) if (bm[i] >= 0) matchedBones++;
    mesh.clips = (!preservedSourceSkin || matchedBones >= 4) ? createHumanoidAnimationClips(rig) : [];
    mesh.rigMeta = {
      boneCount: rig.boneCount,
      submeshCount: 1,
      jointCapCount: 0,
      hasBackView: false,
      preservedSourceSkin,
      matchedHumanoidBones: matchedBones,
      technique: 'universal-glb-rig',
    };

    const name = opts.name || 'adapted-glb';
    const slug = slugifyName(name);
    return {
      sourceType: 'glb',
      name,
      slug,
      mode: 'articulated',
      width: 0,
      height: 0,
      mesh,
      rig,
      textures: null,
      rawImages: parsed.rawImages,
      material: parsed.material,
      analysis: { hasAlpha: false, foregroundRatio: 1, source: 'glb' },
      options: { ...opts, mode: 'articulated' },
      turntablePoses: [],
      clips: mesh.clips,
      bounds: parsed.bounds,
      stats: {
        vertices: parsed.vertCount,
        triangles: parsed.triCount,
        bones: rig.boneCount,
        bytes: parsed.bytes,
        hasBackView: false,
      },
    };
  }

  // Branch 2: { front, back } pair OR single RGBA / wide 2-view turnaround sheet
  const isPair = input && typeof input === 'object' && input.front && !(input instanceof Uint8Array);
  let frontSrc = isPair ? imageSourceToRGBA(input.front, Math.max(256, opts.maxTexSize ?? 384)) : imageSourceToRGBA(input, Math.max(256, opts.maxTexSize ?? 384));
  let backSrc = isPair && input.back ? imageSourceToRGBA(input.back, Math.max(256, opts.maxTexSize ?? 384)) : (opts.backImage ? imageSourceToRGBA(opts.backImage, Math.max(256, opts.maxTexSize ?? 384)) : null);

  if (!backSrc && opts.autoSplitTurnaround !== false) {
    const split = splitTurnaroundRGBA(frontSrc);
    if (split) {
      frontSrc = split.front;
      backSrc = split.back;
    }
  }

  const textures = buildDualViewPBRAtlas(frontSrc, backSrc, opts);
  const res = clamp(Math.round(opts.resolution ?? 72), 20, 128);
  const aspect = frontSrc.width / Math.max(1, frontSrc.height);
  const meshH = aspect <= 1 ? res : Math.max(12, Math.round(res / aspect));
  const meshW = aspect <= 1 ? Math.max(12, Math.round(res * aspect)) : res;
  const meshImg = resampleRGBA(frontSrc, meshW, meshH);
  const analysis = analyzeImage(meshImg, { ...opts, segmentBackground: true });
  const mesh = buildArticulatedRigMesh(meshImg, analysis, {
    ...opts,
    srcAspect: aspect,
    backImage: backSrc,
  });
  const bounds = computeMeshBounds(mesh);
  const name = opts.name || 'rigmesh-character';

  return {
    sourceType: 'sprite-rig',
    name,
    slug: slugifyName(name),
    mode: 'articulated',
    width: frontSrc.width,
    height: frontSrc.height,
    mesh,
    rig: mesh.rig,
    textures,
    analysis: {
      hasAlpha: Boolean(analysis.hasAlpha),
      foregroundRatio: analysis.foregroundRatio ?? 1,
      contrast: analysis.contrast ?? 0,
    },
    options: { ...opts, mode: 'articulated', resolution: res },
    turntablePoses: [],
    clips: mesh.clips,
    bounds,
    stats: {
      vertices: (mesh.positions.length / 3) | 0,
      triangles: (mesh.indices.length / 3) | 0,
      bones: mesh.rig.boneCount,
      skeletonType: mesh.rigMeta?.skeletonType || mesh.rig?.skeletonType || 'humanoid',
      hasBackView: textures.hasBackView,
    },
  };
}
