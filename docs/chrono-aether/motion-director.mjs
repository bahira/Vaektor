// CHRONO AETHER — Biomechanically-Certified Human Motion Director.
// Lazily pre-bakes 6 deterministic 51-joint human motion clips via ../engine/human-motion.mjs,
// audits each clip via auditMotionBiomechanics (target 100/100, ok: true), retargets onto
// VÆKTOR's 20-bone RigMesh-3D HUMANOID_BONE_NAMES with proper SO(3) X-mirror conjugation,
// and packs SO(3) rotation vectors into flat Float32Array tables for zero-allocation sampling.
//
// Zero DOM/Node globals, zero external URLs/CDN/Three.js, zero Math.random().

import {
  generateCurvedLocomotion,
  compileMotionScene,
  planConversationalGestures,
  retargetMotionToVaektorRig,
  auditMotionBiomechanics,
  HUMAN_RIG_JOINTS,
  AJIAN_TO_VAEKTOR_BONE_MAP,
} from '../engine/human-motion.mjs';
import { exportBVH } from '../engine/bvh-codec.mjs';
import {
  computeBoneMasks,
  generateProceduralBreathOverlay,
} from '../engine/anim-graph.mjs';
import {
  HUMANOID_BONE_NAMES,
  HUMANOID_PARENTS,
} from '../engine/img-to-vaektor/articulated-rig.mjs';

const BONE_COUNT = HUMANOID_BONE_NAMES.length; // 20
const ROT_STRIDE = BONE_COUNT * 3; // 60 floats/frame
const BREATH_PERIOD_SEC = 4.0; // Matches anim-graph.mjs 0.25 Hz calm breath cycle
const BREATH_SAMPLES = 128;
const REST_HIP_Y = HUMAN_RIG_JOINTS[AJIAN_TO_VAEKTOR_BONE_MAP.pelvis].restPos[1]; // 0.91 m
const EMPTY_OPTS = Object.freeze({});

export const CHRONO_CLIP_NAMES = Object.freeze([
  'walk',
  'sprint',
  'dialogue_expressive',
  'campfire_warm',
  'victory_flourish',
  'guard_ready',
]);

// Precomputed partition-of-unity + limb masks for 20-bone RigMesh-3D skeleton.
// - UPPER_MASK: spine(1), chest(2), neck(3), head(4), lArm(5..8), rArm(9..12), backPack(19)
// - LOWER_MASK: pelvis(0), lLeg(13..15), rLeg(16..18)
// - LEFT_ARM_MASK: lShoulder(5), lUpperArm(6), lForearm(7), lHand(8)
// - RIGHT_ARM_MASK: rShoulder(9), rUpperArm(10), rForearm(11), rHand(12)
const UPPER_MASK = computeBoneMasks(BONE_COUNT, HUMANOID_PARENTS, [1]);
const LOWER_MASK = computeBoneMasks(BONE_COUNT, HUMANOID_PARENTS, [13, 16]);
LOWER_MASK[0] = 1;
const LEFT_ARM_MASK = computeBoneMasks(BONE_COUNT, HUMANOID_PARENTS, [5]);
const RIGHT_ARM_MASK = computeBoneMasks(BONE_COUNT, HUMANOID_PARENTS, [9]);

// Pre-bake 0.25 Hz procedural breath table from generateProceduralBreathOverlay
// so sampleClipTwistsInto({ applyBreath: true }) performs zero heap allocations.
let _breathRotVecs = null;
function getBreathRotVecTable() {
  if (_breathRotVecs) return _breathRotVecs;
  const table = new Float32Array(BREATH_SAMPLES * ROT_STRIDE);
  for (let s = 0; s < BREATH_SAMPLES; s++) {
    const t = (s / BREATH_SAMPLES) * BREATH_PERIOD_SEC;
    const pose = generateProceduralBreathOverlay(t, BONE_COUNT, {
      spineIdx: 1,
      chestIdx: 2,
      headIdx: 4,
      amplitude: 0.03,
    });
    const base = s * ROT_STRIDE;
    for (let b = 0; b < BONE_COUNT; b++) {
      const po = b * 7;
      quatToRotVecInto(pose[po], pose[po + 1], pose[po + 2], pose[po + 3], table, base + b * 3);
    }
  }
  _breathRotVecs = table;
  return table;
}

// Convert unit quaternion WXYZ to canonical SO(3) rotation vector (rx, ry, rz) in radians.
// Matches anim-graph.mjs so3LogInto convention (shortest arc from identity).
function quatToRotVecInto(qw, qx, qy, qz, out, o) {
  const mag = Math.max(Math.abs(qw), Math.abs(qx), Math.abs(qy), Math.abs(qz));
  if (!(mag > 0) || !Number.isFinite(mag)) {
    out[o] = 0;
    out[o + 1] = 0;
    out[o + 2] = 0;
    return;
  }
  let w = qw / mag;
  let x = qx / mag;
  let y = qy / mag;
  let z = qz / mag;
  const inv = 1 / Math.hypot(w, x, y, z);
  w *= inv;
  x *= inv;
  y *= inv;
  z *= inv;
  if (w < 0 || (w === 0 && (x < 0 || (x === 0 && (y < 0 || (y === 0 && z < 0)))))) {
    w = -w;
    x = -x;
    y = -y;
    z = -z;
  }
  const v = Math.hypot(x, y, z);
  const theta = 2 * Math.atan2(v, w);
  const f = v < 1e-8 ? 2 : theta / v;
  out[o] = x * f;
  out[o + 1] = y * f;
  out[o + 2] = z * f;
}

function stepLengthForSpeed(v) {
  const sl = 0.42 + 0.14 * v;
  return sl < 0.44 ? 0.44 : sl > 1.05 ? 1.05 : sl;
}

// Extract steady-state interior gait cycles (skipping 1 warmup + 1 cooldown cycle)
// to minimize boundary smoothing artifacts at cyclic loop wrap.
function sliceHumanClip(clip, startF, endF) {
  const s = Math.max(0, startF);
  const e = Math.min(clip.frameCount - 1, endF);
  const frameCount = e - s + 1;
  const jc = clip.jointCount;
  const qStride = jc * 4;
  const rootPositions = new Float64Array(frameCount * 3);
  const localQuats = new Float64Array(frameCount * qStride);
  const contacts = new Uint8Array(frameCount * 2);

  const x0 = clip.rootPositions[s * 3];
  const z0 = clip.rootPositions[s * 3 + 2];

  for (let i = 0; i < frameCount; i++) {
    const srcF = s + i;
    rootPositions[i * 3] = clip.rootPositions[srcF * 3] - x0;
    rootPositions[i * 3 + 1] = clip.rootPositions[srcF * 3 + 1];
    rootPositions[i * 3 + 2] = clip.rootPositions[srcF * 3 + 2] - z0;
    contacts[i * 2] = clip.contacts[srcF * 2];
    contacts[i * 2 + 1] = clip.contacts[srcF * 2 + 1];
    const srcQ = srcF * qStride;
    localQuats.set(clip.localQuats.subarray(srcQ, srcQ + qStride), i * qStride);
  }

  const duration = clip.fps > 0 ? (frameCount - 1) / clip.fps : clip.duration;
  return {
    schema: clip.schema,
    coordSpace: clip.coordSpace,
    fps: clip.fps,
    duration,
    frameCount,
    jointCount: jc,
    rootPositions,
    localQuats,
    contacts,
    props: clip.props ?? {},
    meta: {
      ...(clip.meta ?? {}),
      slicedFrom: [s, e],
    },
  };
}

function buildLocomotionClip(pace, speed, cycles, fps) {
  const sl = stepLengthForSpeed(speed);
  const cycleDur = (2 * sl) / speed;
  const fullDur = (cycles + 2) * cycleDur;
  const full = generateCurvedLocomotion({
    pace,
    speed,
    endSpeed: speed,
    turnDeg: 0,
    duration: fullDur,
    fps,
  });
  const startF = Math.round(cycleDur * fps);
  const endF = Math.round((1 + cycles) * cycleDur * fps);
  return sliceHumanClip(full, startF, endF);
}

// Anatomical Euler-based arm poses paired with planConversationalGestures schedules.
// Avoids solveArmChainIK's qSwingBasis +Z singularity (near-180 deg forearm twist in frozen human-motion.mjs).
const FORM_ARM_POSE = Object.freeze({
  palm:     Object.freeze({ pitchDeg: -38, yawDeg: -14, rollDeg: 18, elbowDeg: 68 }),
  extent:   Object.freeze({ pitchDeg: -32, yawDeg: -26, rollDeg: 34, elbowDeg: 52 }),
  beat:     Object.freeze({ pitchDeg: -28, yawDeg: -8,  rollDeg: 14, elbowDeg: 62 }),
  point:    Object.freeze({ pitchDeg: -46, yawDeg: -10, rollDeg: 12, elbowDeg: 38 }),
  handle:   Object.freeze({ pitchDeg: -34, yawDeg: -12, rollDeg: 16, elbowDeg: 64 }),
  path:     Object.freeze({ pitchDeg: -36, yawDeg: -18, rollDeg: 24, elbowDeg: 56 }),
  landmark: Object.freeze({ pitchDeg: -40, yawDeg: -10, rollDeg: 16, elbowDeg: 70 }),
  hold:     Object.freeze({ pitchDeg: -18, yawDeg: -4,  rollDeg: 10, elbowDeg: 36 }),
});

function expandPlannedGesturesToArms(planned) {
  const out = [];
  for (let i = 0; i < planned.length; i++) {
    const g = planned[i];
    const p = FORM_ARM_POSE[g.resolvedForm] || FORM_ARM_POSE.palm;
    const sides = g.side === 'both' ? ['left', 'right'] : [g.side];
    for (let s = 0; s < sides.length; s++) {
      const side = sides[s];
      out.push({
        type: 'arm',
        at: g.at,
        duration: g.duration,
        fadeIn: Math.max(0.32, g.fadeIn),
        fadeOut: Math.max(0.35, g.fadeOut),
        side,
        pitchDeg: p.pitchDeg * g.emphasis,
        yawDeg: p.yawDeg * (side === 'left' ? -1 : 1),
        rollDeg: p.rollDeg,
        elbowDeg: p.elbowDeg,
        handPose: g.handPose,
      });
    }
  }
  return out;
}

function buildClipSpecs() {
  const dialogueIntent = [
    { type: 'look', at: 0.1, duration: 1.4, yawDeg: 10, pitchDeg: -3 },
    { type: 'gesture', at: 0.2, duration: 1.3, purpose: 'inform', form: 'palm', side: 'right', emphasis: 0.9 },
    { type: 'nod', at: 1.0, duration: 0.9, cycles: 2, deg: 10 },
    { type: 'gesture', at: 1.75, duration: 1.4, purpose: 'contrast', form: 'extent', side: 'both', emphasis: 0.85 },
    { type: 'look', at: 2.1, duration: 1.3, yawDeg: -8, pitchDeg: 2 },
    { type: 'gesture', at: 3.35, duration: 1.0, purpose: 'confirm', form: 'beat', side: 'left', emphasis: 0.78 },
  ];
  const dialoguePlan = planConversationalGestures(dialogueIntent);
  const dialogueEvents = dialogueIntent
    .filter((ev) => ev.type !== 'gesture')
    .concat(expandPlannedGesturesToArms(dialoguePlan.planned));

  const campfireIntent = [
    { type: 'shift', at: 0.4, duration: 1.7, x: 0.024 },
    { type: 'look', at: 0.5, duration: 2.1, yawDeg: -10, pitchDeg: 6 },
    { type: 'gesture', at: 0.85, duration: 2.2, purpose: 'offer', form: 'palm', side: 'both', emphasis: 0.72 },
    { type: 'shift', at: 2.2, duration: 1.5, x: -0.02 },
    { type: 'look', at: 2.7, duration: 1.15, yawDeg: 8, pitchDeg: 4 },
  ];
  const campfirePlan = planConversationalGestures(campfireIntent);
  const campfireEvents = campfireIntent
    .filter((ev) => ev.type !== 'gesture')
    .concat(expandPlannedGesturesToArms(campfirePlan.planned));

  return [
    {
      name: 'walk',
      cyclic: true,
      build: () => buildLocomotionClip('walk', 1.35, 2, 30),
      extraMeta: { speedMps: 1.35, cycles: 2 },
    },
    {
      name: 'sprint',
      cyclic: true,
      build: () => buildLocomotionClip('sprint', 3.3, 3, 60),
      extraMeta: { speedMps: 3.3, cycles: 3 },
    },
    {
      name: 'dialogue_expressive',
      cyclic: false,
      build: () => compileMotionScene({
        duration: 4.5,
        fps: 30,
        events: dialogueEvents,
      }),
      extraMeta: {
        gesturesPlanned: dialoguePlan.planned.length,
        gesturesSkipped: dialoguePlan.skipped.length,
        gestureForms: dialoguePlan.planned.map((g) => g.resolvedForm),
      },
    },
    {
      name: 'campfire_warm',
      cyclic: true,
      // Duration matches 1 period of compileMotionScene's 0.24 Hz breath cycle for seamless wrap.
      build: () => compileMotionScene({
        duration: 4.1667,
        fps: 30,
        events: campfireEvents,
      }),
      extraMeta: {
        mode: 'rest_warmth',
        gesturesPlanned: campfirePlan.planned.length,
        gesturesSkipped: campfirePlan.skipped.length,
      },
    },
    {
      name: 'victory_flourish',
      cyclic: false,
      build: () => compileMotionScene({
        duration: 2.8,
        fps: 30,
        events: [
          { type: 'look', at: 0.1, duration: 2.4, yawDeg: 0, pitchDeg: -8 },
          { type: 'arm', at: 0.15, duration: 1.95, side: 'right', pitchDeg: -124, yawDeg: 8, rollDeg: 22, elbowDeg: 20, handPose: 'fist', fadeIn: 0.55, fadeOut: 0.55 },
          { type: 'arm', at: 0.25, duration: 1.7, side: 'left', pitchDeg: -26, yawDeg: 0, rollDeg: 18, elbowDeg: 58, handPose: 'fist', fadeIn: 0.45, fadeOut: 0.45 },
          { type: 'nod', at: 0.95, duration: 0.9, cycles: 1, deg: 10 },
          { type: 'shift', at: 0.2, duration: 2.0, x: 0.025 },
        ],
      }),
      extraMeta: { mode: 'cheer_salute' },
    },
    {
      name: 'guard_ready',
      cyclic: true,
      // Squat & guard arm envelopes extend past [0, duration] so loop wrap stays locked in ready stance.
      build: () => compileMotionScene({
        duration: 4.1667,
        fps: 30,
        events: [
          { type: 'squat', at: -0.8, duration: 5.8, depth: 0.09, fadeIn: 0.4, fadeOut: 0.4 },
          { type: 'shift', at: 0.2, duration: 1.8, x: -0.028 },
          { type: 'shift', at: 2.1, duration: 1.8, x: 0.028 },
          { type: 'look', at: 0.4, duration: 1.5, yawDeg: 10, pitchDeg: -2 },
          { type: 'look', at: 2.15, duration: 1.6, yawDeg: -10, pitchDeg: -2 },
          { type: 'arm', at: -0.6, duration: 5.4, side: 'right', pitchDeg: -42, yawDeg: -12, rollDeg: 18, elbowDeg: 78, handPose: 'fist', fadeIn: 0.3, fadeOut: 0.3 },
          { type: 'arm', at: -0.6, duration: 5.4, side: 'left', pitchDeg: -48, yawDeg: 14, rollDeg: 20, elbowDeg: 84, handPose: 'fist', fadeIn: 0.3, fadeOut: 0.3 },
        ],
      }),
      extraMeta: { mode: 'alert_stance' },
    },
  ];
}

function packRetargetedClip(spec, rawClip, audit, retargeted) {
  const frameCount = retargeted.keyframes.length;
  const rotVecs = new Float32Array(frameCount * ROT_STRIDE);
  const rootOffsets = new Float32Array(frameCount * 3);

  const pFirst = retargeted.keyframes[0].poses;
  const pLast = retargeted.keyframes[frameCount - 1].poses;
  const x0 = pFirst[4];
  const z0 = pFirst[6];
  // Remove constant horizontal drift on locomotion clips so in-place sampling never teleports at wrap.
  const isLocomotion = spec.name === 'walk' || spec.name === 'sprint';
  const dxTotal = isLocomotion ? (pLast[4] - x0) : 0;
  const dzTotal = isLocomotion ? (pLast[6] - z0) : 0;
  const invDenom = frameCount > 1 ? 1 / (frameCount - 1) : 0;

  for (let f = 0; f < frameCount; f++) {
    const poses = retargeted.keyframes[f].poses;
    const u = f * invDenom;
    rootOffsets[f * 3] = poses[4] - (isLocomotion ? x0 + dxTotal * u : 0);
    rootOffsets[f * 3 + 1] = poses[5] - REST_HIP_Y;
    rootOffsets[f * 3 + 2] = poses[6] - (isLocomotion ? z0 + dzTotal * u : 0);

    const base = f * ROT_STRIDE;
    for (let b = 0; b < BONE_COUNT; b++) {
      const po = b * 7;
      quatToRotVecInto(poses[po], poses[po + 1], poses[po + 2], poses[po + 3], rotVecs, base + b * 3);
    }
  }

  return {
    name: spec.name,
    cyclic: spec.cyclic,
    fps: rawClip.fps,
    duration: rawClip.duration,
    frameCount,
    boneCount: BONE_COUNT,
    boneNames: HUMANOID_BONE_NAMES,
    rotVecs,
    rootOffsets,
    audit,
    meta: spec.extraMeta,
  };
}

export function createChronoMotionDirector() {
  let _baked = false;
  let _clips = null;
  let _rawClips = null;
  let _retargetedCache = null;
  let _auditSummary = null;

  function ensureBaked() {
    if (_baked) return { clips: _clips, auditSummary: _auditSummary };

    const breathTable = getBreathRotVecTable();
    void breathTable;

    const specs = buildClipSpecs();
    const clips = Object.create(null);
    const rawClips = Object.create(null);
    const retargetedCache = Object.create(null);
    const summaryClips = Object.create(null);

    let allOk = true;
    let allScore100 = true;
    let minScore = 100;
    let scoreSum = 0;

    for (let i = 0; i < specs.length; i++) {
      const spec = specs[i];
      const rawClip = spec.build();
      const audit = auditMotionBiomechanics(rawClip);
      const retargeted = retargetMotionToVaektorRig(rawClip);
      const packed = packRetargetedClip(spec, rawClip, audit, retargeted);

      clips[spec.name] = packed;
      rawClips[spec.name] = rawClip;
      retargetedCache[spec.name] = retargeted;

      if (!audit.ok) allOk = false;
      if (audit.score !== 100) allScore100 = false;
      if (audit.score < minScore) minScore = audit.score;
      scoreSum += audit.score;

      summaryClips[spec.name] = {
        ok: audit.ok,
        score: audit.score,
        frameCount: packed.frameCount,
        fps: packed.fps,
        duration: packed.duration,
        findingsCount: audit.findings.length,
        metrics: audit.metrics,
      };
    }

    _clips = clips;
    _rawClips = rawClips;
    _retargetedCache = retargetedCache;
    _auditSummary = {
      ok: allOk,
      allScore100,
      minScore,
      avgScore: Number((scoreSum / specs.length).toFixed(2)),
      clips: summaryClips,
    };
    _baked = true;
    return { clips: _clips, auditSummary: _auditSummary };
  }

  function listClips() {
    return CHRONO_CLIP_NAMES.slice();
  }

  function getAuditSummary() {
    if (!_baked) ensureBaked();
    return _auditSummary;
  }

  // Zero-allocation per-frame twist sampler.
  // Writes SO(3) rotation vectors into outTwists[b * 6 + 3..5] (layout [rho_x, rho_y, rho_z, phi_x, phi_y, phi_z]).
  function sampleClipTwistsInto(clipName, phaseSec, outTwists, weight = 1, opts = EMPTY_OPTS) {
    if (!_baked) ensureBaked();
    const clip = _clips[clipName];
    if (!clip || !outTwists || outTwists.length < 6) return false;

    const wGlobal = Number.isFinite(weight) ? weight : 0;
    if (wGlobal === 0) return true;

    const oCfg = opts || EMPTY_OPTS;
    const upperW = oCfg.upperWeight !== undefined && Number.isFinite(oCfg.upperWeight) ? oCfg.upperWeight : 1;
    const lowerW = oCfg.lowerWeight !== undefined && Number.isFinite(oCfg.lowerWeight) ? oCfg.lowerWeight : 1;
    const skipRight = oCfg.skipRightArm === true;
    const skipLeft = oCfg.skipLeftArm === true;
    const isLerp = oCfg.blendMode === 'lerp';
    const rootOut = oCfg.rootOffsetOut || null;
    const applyBreath = oCfg.applyBreath === true;
    const breathPhase = applyBreath && Number.isFinite(oCfg.breathPhase) ? oCfg.breathPhase : 0;
    const shouldLoop = oCfg.loop !== undefined ? Boolean(oCfg.loop) : clip.cyclic;

    const dur = clip.duration;
    const frameCount = clip.frameCount;
    const lastIdx = frameCount - 1;
    const rawT = Number.isFinite(phaseSec) ? phaseSec : 0;
    let t = rawT;
    if (shouldLoop && dur > 1e-6) {
      t = rawT % dur;
      if (t < 0) t += dur;
    } else if (t < 0) {
      t = 0;
    } else if (t > dur) {
      t = dur;
    }

    const pos = dur > 1e-6 ? (t / dur) * lastIdx : 0;
    let f0 = pos | 0;
    if (f0 < 0) f0 = 0;
    else if (f0 > lastIdx) f0 = lastIdx;
    const alpha = pos - f0;
    const invAlpha = 1 - alpha;
    const f1 = f0 < lastIdx ? f0 + 1 : (shouldLoop ? 0 : lastIdx);

    const rotVecs = clip.rotVecs;
    const base0 = f0 * ROT_STRIDE;
    const base1 = f1 * ROT_STRIDE;

    const maxBones = (outTwists.length / 6) | 0;
    const nBones = maxBones < BONE_COUNT ? maxBones : BONE_COUNT;

    // Optional pre-baked breath table indices (zero allocations).
    let bTable = null;
    let bBase0 = 0;
    let bBase1 = 0;
    let bAlpha = 0;
    let bInvAlpha = 1;
    if (applyBreath && _breathRotVecs) {
      bTable = _breathRotVecs;
      let bt = breathPhase % BREATH_PERIOD_SEC;
      if (bt < 0) bt += BREATH_PERIOD_SEC;
      const bPos = (bt / BREATH_PERIOD_SEC) * BREATH_SAMPLES;
      const bf0 = (bPos | 0) % BREATH_SAMPLES;
      const bf1 = (bf0 + 1) % BREATH_SAMPLES;
      bAlpha = bPos - (bPos | 0);
      bInvAlpha = 1 - bAlpha;
      bBase0 = bf0 * ROT_STRIDE;
      bBase1 = bf1 * ROT_STRIDE;
    }

    for (let b = 0; b < nBones; b++) {
      if (skipRight && RIGHT_ARM_MASK[b] > 0.5) continue;
      if (skipLeft && LEFT_ARM_MASK[b] > 0.5) continue;

      const maskW = UPPER_MASK[b] * upperW + LOWER_MASK[b] * lowerW;
      let bw = wGlobal * maskW;
      if (bw === 0) continue;

      const b3 = b * 3;
      const s0 = base0 + b3;
      const s1 = base1 + b3;
      let rx = rotVecs[s0] * invAlpha + rotVecs[s1] * alpha;
      let ry = rotVecs[s0 + 1] * invAlpha + rotVecs[s1 + 1] * alpha;
      let rz = rotVecs[s0 + 2] * invAlpha + rotVecs[s1 + 2] * alpha;

      if (bTable !== null && UPPER_MASK[b] > 0.5) {
        const bs0 = bBase0 + b3;
        const bs1 = bBase1 + b3;
        rx += bTable[bs0] * bInvAlpha + bTable[bs1] * bAlpha;
        ry += bTable[bs0 + 1] * bInvAlpha + bTable[bs1 + 1] * bAlpha;
        rz += bTable[bs0 + 2] * bInvAlpha + bTable[bs1 + 2] * bAlpha;
      }

      const o = b * 6;
      if (isLerp) {
        const k = bw < 0 ? 0 : bw > 1 ? 1 : bw;
        outTwists[o + 3] += (rx - outTwists[o + 3]) * k;
        outTwists[o + 4] += (ry - outTwists[o + 4]) * k;
        outTwists[o + 5] += (rz - outTwists[o + 5]) * k;
      } else {
        outTwists[o + 3] += rx * bw;
        outTwists[o + 4] += ry * bw;
        outTwists[o + 5] += rz * bw;
      }
    }

    if (rootOut !== null && rootOut.length >= 3) {
      const rOff = clip.rootOffsets;
      const r0 = f0 * 3;
      const r1 = f1 * 3;
      const rdx = rOff[r0] * invAlpha + rOff[r1] * alpha;
      const rdy = rOff[r0 + 1] * invAlpha + rOff[r1 + 1] * alpha;
      const rdz = rOff[r0 + 2] * invAlpha + rOff[r1 + 2] * alpha;
      const rw = wGlobal * lowerW;
      if (isLerp) {
        const k = rw < 0 ? 0 : rw > 1 ? 1 : rw;
        rootOut[0] += (rdx - rootOut[0]) * k;
        rootOut[1] += (rdy - rootOut[1]) * k;
        rootOut[2] += (rdz - rootOut[2]) * k;
      } else {
        rootOut[0] += rdx * rw;
        rootOut[1] += rdy * rw;
        rootOut[2] += rdz * rw;
      }
    }

    return true;
  }

  // Export valid Biovision Hierarchy (.bvh) text.
  // Defaults to target='51' (full 51-joint HUMAN_RIG_JOINTS with world root motion).
  // Pass { target: '20' } for the retargeted 20-bone HUMANOID_BONE_NAMES RigMesh-3D clip.
  function exportClipBVH(clipName, opts = {}) {
    if (!_baked) ensureBaked();
    const rawClip = _rawClips[clipName];
    if (!rawClip) {
      throw new Error(`Unknown motion clip "${clipName}" (available: ${CHRONO_CLIP_NAMES.join(', ')})`);
    }
    const target = opts?.target === '20' || opts?.target === 20 ? '20' : '51';
    const src = target === '20' ? _retargetedCache[clipName] : rawClip;
    return exportBVH(src, opts);
  }

  return {
    ensureBaked,
    listClips,
    sampleClipTwistsInto,
    getAuditSummary,
    exportClipBVH,
  };
}
