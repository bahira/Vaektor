// VÆKTOR BVH 1.0 & Ajian Motion MIT JSON Codec — Zero-dependency bidirectional parser/exporter.
// - Standards-compliant Biovision Hierarchy (.bvh) export/parse (cm <-> m, ZXY/XYZ/YXZ/any Euler order, End Sites).
// - Lossless bridge for Ajian Motion's MIT dense JSON track schema ({ duration, poses: number[F][207], props }).
//   Note: Ajian JSON stores local quaternions in XYZW (scalar last); VÆKTOR uses WXYZ (scalar first).
// - Zero node: imports, zero ../release/ imports, zero Math.random(), zero DOM globals.

import {
  HUMAN_RIG_JOINTS,
  HUMAN_RIG_JOINT_COUNT,
  HUMAN_RIG_JOINT_INDEX,
  qNorm,
  qMul,
  qFromAxisAngle,
  qToMat3,
  enforceQuatContinuity,
} from './human-motion.mjs';
import { HUMANOID_BONE_NAMES, HUMANOID_PARENTS } from './img-to-vaektor/articulated-rig.mjs';

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

// Intrinsic ZXY Euler (R = Rz * Rx * Ry) in degrees — matches scipy Rotation.as_euler('ZXY')
export function quatToEulerZXYDeg(qIn) {
  const m = qToMat3(qNorm(qIn));
  // For R = Rz(z) * Rx(x) * Ry(y):
  // R[2][1] = sin(x)
  const sinX = clamp(m[7], -1, 1);
  const x = Math.asin(sinX);
  let y, z;
  if (Math.abs(sinX) < 0.9999995) {
    z = Math.atan2(-m[1], m[4]);
    y = Math.atan2(-m[6], m[8]);
  } else {
    // Gimbal lock: x = ±90 deg
    z = Math.atan2(m[3], m[0]);
    y = 0;
  }
  return [z * RAD, x * RAD, y * RAD]; // [Zdeg, Xdeg, Ydeg]
}

export function eulerDegToQuat(anglesDeg, order = 'ZXY') {
  let q = [1, 0, 0, 0];
  for (let i = 0; i < order.length; i++) {
    const ch = order[i].toUpperCase();
    const rad = Number(anglesDeg[i] ?? 0) * DEG;
    const axis = ch === 'X' ? [1, 0, 0] : ch === 'Y' ? [0, 1, 0] : [0, 0, 1];
    q = qMul(q, qFromAxisAngle(axis, rad));
  }
  return qNorm(q);
}

function unwrapSeriesDeg(prevDeg, curDeg) {
  let d = curDeg - prevDeg;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return prevDeg + d;
}

function build20BoneJoints(clip) {
  const names = clip.boneNames ?? HUMANOID_BONE_NAMES;
  const parents = HUMANOID_PARENTS;
  const kf0 = clip.keyframes?.[0]?.poses;
  return names.map((name, index) => {
    const off = kf0 ? [kf0[index * 7 + 4], kf0[index * 7 + 5], kf0[index * 7 + 6]] : [0, index === 0 ? 0.9 : 0.1, 0];
    return { index, id: index + 1, name, parent: parents[index], offset: off };
  });
}

function endSiteOffsetCm(joint, joints, scale) {
  if (joint.name === 'head') return [0, 14, 0];
  if (joint.name === 'leftToes' || joint.name === 'rightToes') return [0, 0, 6];
  if (joint.name === 'lFoot' || joint.name === 'rFoot') return [0, 0, 10];
  const off = joint.offset ?? [0, 0.1, 0];
  const l = Math.hypot(off[0], off[1], off[2]);
  if (l > 1e-6) return [(off[0] / l) * 1.7, (off[1] / l) * 1.7, (off[2] / l) * 1.7];
  void joints; void scale;
  return [0, 5, 0];
}

// ---------------------------------------------------------------------------
// 1. Biovision Hierarchy (.bvh) Exporter
// ---------------------------------------------------------------------------

export function exportBVH(clip, opts = {}) {
  const scale = Number.isFinite(opts.scale) ? opts.scale : 100.0; // metres -> cm
  const isRigClip = Array.isArray(clip?.keyframes) && clip.boneCount > 0;

  let joints, frameCount, duration, rootPositions, localQuats;
  if (isRigClip) {
    joints = build20BoneJoints(clip);
    frameCount = clip.keyframes.length;
    duration = Number(clip.duration ?? (frameCount > 1 ? clip.keyframes[frameCount - 1].t : 1));
    rootPositions = new Float64Array(frameCount * 3);
    localQuats = new Float64Array(frameCount * joints.length * 4);
    for (let f = 0; f < frameCount; f++) {
      const p = clip.keyframes[f].poses;
      rootPositions[f * 3] = p[4]; rootPositions[f * 3 + 1] = p[5]; rootPositions[f * 3 + 2] = p[6];
      for (let j = 0; j < joints.length; j++) {
        const po = j * 7;
        const qo = (f * joints.length + j) * 4;
        localQuats[qo] = p[po]; localQuats[qo + 1] = p[po + 1]; localQuats[qo + 2] = p[po + 2]; localQuats[qo + 3] = p[po + 3];
      }
    }
  } else if (clip?.rootPositions && clip?.localQuats) {
    joints = clip.joints ?? HUMAN_RIG_JOINTS;
    frameCount = clip.frameCount;
    duration = Number(clip.duration ?? (clip.fps > 0 ? (frameCount - 1) / clip.fps : 1));
    rootPositions = clip.rootPositions;
    localQuats = clip.localQuats;
  } else {
    throw new TypeError('exportBVH requires a VÆKTOR motion clip or RigMesh-3D clip');
  }

  const jc = joints.length;
  const kidsMap = new Array(jc);
  for (let i = 0; i < jc; i++) kidsMap[i] = [];
  let rootIdx = 0;
  for (let i = 0; i < jc; i++) {
    if (joints[i].parent < 0) rootIdx = i;
    else kidsMap[joints[i].parent].push(i);
  }

  const lines = ['HIERARCHY'];
  const order = [];
  const emit = (idx, level) => {
    const pre = '  '.repeat(level);
    const j = joints[idx];
    order.push(idx);
    lines.push(`${pre}${level === 0 ? 'ROOT ' : 'JOINT '}${j.name}`);
    lines.push(`${pre}{`);
    const off = level === 0 ? [0, 0, 0] : j.offset;
    lines.push(`${pre}  OFFSET ${(off[0] * scale).toFixed(6)} ${(off[1] * scale).toFixed(6)} ${(off[2] * scale).toFixed(6)}`);
    lines.push(`${pre}  CHANNELS ${level === 0 ? '6 Xposition Yposition Zposition ' : '3 '}Zrotation Xrotation Yrotation`);
    const kids = kidsMap[idx];
    if (kids.length === 0) {
      const tip = endSiteOffsetCm(j, joints, scale);
      lines.push(`${pre}  End Site`);
      lines.push(`${pre}  {`);
      lines.push(`${pre}    OFFSET ${tip[0].toFixed(5)} ${tip[1].toFixed(5)} ${tip[2].toFixed(5)}`);
      lines.push(`${pre}  }`);
    } else {
      for (const child of kids) emit(child, level + 1);
    }
    lines.push(`${pre}}`);
  };
  emit(rootIdx, 0);

  const frameTime = frameCount > 1 ? duration / (frameCount - 1) : 1 / 30;
  lines.push('MOTION');
  lines.push(`Frames: ${frameCount}`);
  lines.push(`Frame Time: ${frameTime.toFixed(10)}`);

  const prevEuler = new Array(order.length).fill(null);
  for (let f = 0; f < frameCount; f++) {
    const row = new Array(3 + order.length * 3);
    row[0] = (rootPositions[f * 3] * scale).toFixed(6);
    row[1] = (rootPositions[f * 3 + 1] * scale).toFixed(6);
    row[2] = (rootPositions[f * 3 + 2] * scale).toFixed(6);
    for (let oi = 0; oi < order.length; oi++) {
      const j = order[oi];
      const qo = (f * jc + j) * 4;
      let zxy = quatToEulerZXYDeg([localQuats[qo], localQuats[qo + 1], localQuats[qo + 2], localQuats[qo + 3]]);
      if (prevEuler[oi] !== null) {
        zxy = [
          unwrapSeriesDeg(prevEuler[oi][0], zxy[0]),
          unwrapSeriesDeg(prevEuler[oi][1], zxy[1]),
          unwrapSeriesDeg(prevEuler[oi][2], zxy[2]),
        ];
      }
      prevEuler[oi] = zxy;
      const base = 3 + oi * 3;
      row[base] = zxy[0].toFixed(6);
      row[base + 1] = zxy[1].toFixed(6);
      row[base + 2] = zxy[2].toFixed(6);
    }
    lines.push(row.join(' '));
  }
  return `${lines.join('\n')}\n`;
}

// ---------------------------------------------------------------------------
// 2. Biovision Hierarchy (.bvh) Strict Parser
// ---------------------------------------------------------------------------

export function parseBVH(bvhText, opts = {}) {
  if (typeof bvhText !== 'string' || !bvhText.includes('HIERARCHY') || !bvhText.includes('MOTION')) {
    throw new Error('Invalid BVH: missing HIERARCHY or MOTION section');
  }
  const scale = Number.isFinite(opts.scale) ? opts.scale : 0.01; // cm -> metres
  const rawLines = bvhText.replace(/\r\n?/g, '\n').split('\n');
  let cursor = 0;
  const nextLine = () => {
    while (cursor < rawLines.length) {
      const t = rawLines[cursor++].trim();
      if (t.length > 0) return t;
    }
    return null;
  };

  const first = nextLine();
  if (first !== 'HIERARCHY') throw new Error(`Invalid BVH header: expected HIERARCHY, got "${first}"`);

  const parsedJoints = [];
  const stack = [];
  let totalChannels = 0;
  let inMotion = false;
  let inEndSite = false;

  while (cursor < rawLines.length) {
    const line = nextLine();
    if (line === null) break;
    if (line === 'MOTION') { inMotion = true; break; }
    if (line === '{') continue;
    if (line === '}') {
      if (inEndSite) { inEndSite = false; continue; }
      if (stack.length > 0) stack.pop();
      continue;
    }
    const toks = line.split(/\s+/);
    const kw = toks[0];
    if (kw === 'ROOT' || kw === 'JOINT') {
      const name = toks.slice(1).join('_');
      if (!name) throw new Error(`Invalid BVH: missing joint name on "${line}"`);
      const parent = stack.length > 0 ? stack[stack.length - 1] : -1;
      const idx = parsedJoints.length;
      parsedJoints.push({ index: idx, id: idx + 1, name, parent, offset: [0, 0, 0], channels: [], chanStart: totalChannels });
      stack.push(idx);
    } else if (kw === 'End' && toks[1] === 'Site') {
      inEndSite = true;
    } else if (kw === 'OFFSET') {
      if (toks.length < 4) throw new Error(`Invalid BVH OFFSET: "${line}"`);
      if (!inEndSite && stack.length > 0) {
        const ox = Number(toks[1]), oy = Number(toks[2]), oz = Number(toks[3]);
        if (!Number.isFinite(ox) || !Number.isFinite(oy) || !Number.isFinite(oz)) {
          throw new Error(`Non-finite BVH OFFSET: "${line}"`);
        }
        parsedJoints[stack[stack.length - 1]].offset = [ox * scale, oy * scale, oz * scale];
      }
    } else if (kw === 'CHANNELS') {
      const count = Number.parseInt(toks[1], 10);
      if (!Number.isFinite(count) || count < 0 || toks.length < 2 + count) {
        throw new Error(`Invalid BVH CHANNELS: "${line}"`);
      }
      if (stack.length === 0) throw new Error('Invalid BVH: CHANNELS outside joint');
      const j = parsedJoints[stack[stack.length - 1]];
      j.channels = toks.slice(2, 2 + count);
      j.chanStart = totalChannels;
      totalChannels += count;
    }
  }

  if (!inMotion || parsedJoints.length === 0) {
    throw new Error('Invalid BVH: missing joint hierarchy or MOTION block');
  }

  const framesLine = nextLine();
  const ftLine = nextLine();
  const fMatch = framesLine && /^Frames:\s*(\d+)$/i.exec(framesLine);
  const tMatch = ftLine && /^Frame Time:\s*([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)$/i.exec(ftLine);
  if (!fMatch || !tMatch) throw new Error('Invalid BVH MOTION header (Frames / Frame Time)');
  const frameCount = Number.parseInt(fMatch[1], 10);
  const frameTime = Number.parseFloat(tMatch[1]);
  if (frameCount < 1 || !Number.isFinite(frameTime) || frameTime <= 0) {
    throw new Error(`Invalid BVH MOTION values: frames=${frameCount}, frameTime=${frameTime}`);
  }

  const rootPositions = new Float64Array(frameCount * 3);
  const rawQuats = new Float64Array(frameCount * parsedJoints.length * 4);

  for (let f = 0; f < frameCount; f++) {
    const line = nextLine();
    if (!line) throw new Error(`Truncated BVH MOTION at frame ${f}/${frameCount}`);
    const vals = line.split(/\s+/).map(Number);
    if (vals.length < totalChannels) {
      throw new Error(`BVH frame ${f} has ${vals.length} channels, expected ${totalChannels}`);
    }
    for (let v = 0; v < totalChannels; v++) {
      if (!Number.isFinite(vals[v])) throw new Error(`Non-finite BVH value at frame ${f}, col ${v}`);
    }
    for (let ji = 0; ji < parsedJoints.length; ji++) {
      const j = parsedJoints[ji];
      let px = 0, py = 0, pz = 0;
      let order = '';
      const angles = [];
      for (let c = 0; c < j.channels.length; c++) {
        const ch = j.channels[c];
        const val = vals[j.chanStart + c];
        if (ch === 'Xposition') px = val * scale;
        else if (ch === 'Yposition') py = val * scale;
        else if (ch === 'Zposition') pz = val * scale;
        else if (ch === 'Xrotation') { order += 'X'; angles.push(val); }
        else if (ch === 'Yrotation') { order += 'Y'; angles.push(val); }
        else if (ch === 'Zrotation') { order += 'Z'; angles.push(val); }
      }
      if (ji === 0) {
        rootPositions[f * 3] = px;
        rootPositions[f * 3 + 1] = py;
        rootPositions[f * 3 + 2] = pz;
      }
      const q = order.length > 0 ? eulerDegToQuat(angles, order) : [1, 0, 0, 0];
      const qo = (f * parsedJoints.length + ji) * 4;
      rawQuats[qo] = q[0]; rawQuats[qo + 1] = q[1]; rawQuats[qo + 2] = q[2]; rawQuats[qo + 3] = q[3];
    }
  }

  // Canonicalize to 51-joint HUMAN_RIG_JOINTS when all 51 names match
  const isCanonical51 = parsedJoints.length === HUMAN_RIG_JOINT_COUNT &&
    parsedJoints.every((j) => HUMAN_RIG_JOINT_INDEX[j.name] !== undefined);

  const duration = frameCount > 1 ? frameTime * (frameCount - 1) : frameTime;
  const fps = 1 / frameTime;

  if (isCanonical51) {
    const localQuats = new Float64Array(frameCount * HUMAN_RIG_JOINT_COUNT * 4);
    for (let f = 0; f < frameCount; f++) {
      for (let ji = 0; ji < parsedJoints.length; ji++) {
        const dstIdx = HUMAN_RIG_JOINT_INDEX[parsedJoints[ji].name];
        const srcO = (f * parsedJoints.length + ji) * 4;
        const dstO = (f * HUMAN_RIG_JOINT_COUNT + dstIdx) * 4;
        localQuats[dstO] = rawQuats[srcO];
        localQuats[dstO + 1] = rawQuats[srcO + 1];
        localQuats[dstO + 2] = rawQuats[srcO + 2];
        localQuats[dstO + 3] = rawQuats[srcO + 3];
      }
    }
    enforceQuatContinuity(localQuats, frameCount, HUMAN_RIG_JOINT_COUNT);
    return {
      schema: 'vaektor.human-motion.v1',
      coordSpace: 'ajian',
      fps,
      duration,
      frameCount,
      jointCount: HUMAN_RIG_JOINT_COUNT,
      rootPositions,
      localQuats,
      contacts: new Uint8Array(frameCount * 2),
      props: {},
      meta: { generator: 'parseBVH', canonical51: true, scale },
    };
  }

  enforceQuatContinuity(rawQuats, frameCount, parsedJoints.length);
  return {
    schema: 'vaektor.human-motion.v1',
    coordSpace: 'custom',
    fps,
    duration,
    frameCount,
    jointCount: parsedJoints.length,
    joints: parsedJoints.map((j) => ({ index: j.index, id: j.id, name: j.name, parent: j.parent, offset: j.offset })),
    rootPositions,
    localQuats: rawQuats,
    contacts: new Uint8Array(frameCount * 2),
    props: {},
    meta: { generator: 'parseBVH', canonical51: false, scale },
  };
}

// ---------------------------------------------------------------------------
// 3. Ajian Motion MIT JSON Bridge (207 floats/row: root XYZ + 51×XYZW)
// ---------------------------------------------------------------------------

export function parseAjianMotionJSON(jsonOrObj) {
  const obj = typeof jsonOrObj === 'string' ? JSON.parse(jsonOrObj) : jsonOrObj;
  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.poses) || obj.poses.length < 1) {
    throw new Error('Invalid Ajian Motion JSON: expected { duration, poses: number[][] }');
  }
  const expectedRow = 3 + HUMAN_RIG_JOINT_COUNT * 4; // 207
  const frameCount = obj.poses.length;
  const duration = Number(obj.duration ?? (frameCount - 1) / 30);
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error(`Invalid Ajian Motion JSON duration: ${obj.duration}`);
  }
  const rootPositions = new Float64Array(frameCount * 3);
  const localQuats = new Float64Array(frameCount * HUMAN_RIG_JOINT_COUNT * 4);

  for (let f = 0; f < frameCount; f++) {
    const row = obj.poses[f];
    if (!Array.isArray(row) || row.length !== expectedRow) {
      throw new Error(`Invalid Ajian Motion JSON row ${f}: length ${row?.length}, expected ${expectedRow}`);
    }
    for (let k = 0; k < expectedRow; k++) {
      if (!Number.isFinite(row[k])) throw new Error(`Non-finite value in Ajian JSON at frame ${f}, col ${k}`);
    }
    rootPositions[f * 3] = row[0];
    rootPositions[f * 3 + 1] = row[1];
    rootPositions[f * 3 + 2] = row[2];
    for (let j = 0; j < HUMAN_RIG_JOINT_COUNT; j++) {
      const src = 3 + j * 4;
      // XYZW -> WXYZ conversion
      const q = qNorm([row[src + 3], row[src], row[src + 1], row[src + 2]]);
      const dst = (f * HUMAN_RIG_JOINT_COUNT + j) * 4;
      localQuats[dst] = q[0];
      localQuats[dst + 1] = q[1];
      localQuats[dst + 2] = q[2];
      localQuats[dst + 3] = q[3];
    }
  }
  enforceQuatContinuity(localQuats, frameCount, HUMAN_RIG_JOINT_COUNT);
  const fps = frameCount > 1 ? (frameCount - 1) / duration : 30;
  return {
    schema: 'vaektor.human-motion.v1',
    coordSpace: 'ajian',
    fps,
    duration,
    frameCount,
    jointCount: HUMAN_RIG_JOINT_COUNT,
    rootPositions,
    localQuats,
    contacts: new Uint8Array(frameCount * 2),
    props: obj.props && typeof obj.props === 'object' ? obj.props : {},
    meta: { generator: 'parseAjianMotionJSON', rowLength: expectedRow },
  };
}

export function exportAjianMotionJSON(clip, opts = {}) {
  if (!clip || !clip.rootPositions || !clip.localQuats) {
    throw new TypeError('exportAjianMotionJSON requires a valid 51-joint motion clip');
  }
  if ((clip.jointCount ?? HUMAN_RIG_JOINT_COUNT) !== HUMAN_RIG_JOINT_COUNT) {
    throw new RangeError(`exportAjianMotionJSON expects ${HUMAN_RIG_JOINT_COUNT} joints, got ${clip.jointCount}`);
  }
  const precision = Number.isInteger(opts.precision) ? opts.precision : 6;
  const round = (v) => Number(v.toFixed(precision));
  const poses = new Array(clip.frameCount);
  for (let f = 0; f < clip.frameCount; f++) {
    const row = new Array(3 + HUMAN_RIG_JOINT_COUNT * 4);
    row[0] = round(clip.rootPositions[f * 3]);
    row[1] = round(clip.rootPositions[f * 3 + 1]);
    row[2] = round(clip.rootPositions[f * 3 + 2]);
    for (let j = 0; j < HUMAN_RIG_JOINT_COUNT; j++) {
      const src = (f * HUMAN_RIG_JOINT_COUNT + j) * 4;
      const q = qNorm([clip.localQuats[src], clip.localQuats[src + 1], clip.localQuats[src + 2], clip.localQuats[src + 3]]);
      const dst = 3 + j * 4;
      // WXYZ -> XYZW conversion
      row[dst] = round(q[1]);
      row[dst + 1] = round(q[2]);
      row[dst + 2] = round(q[3]);
      row[dst + 3] = round(q[0]);
    }
    poses[f] = row;
  }
  const out = { duration: round(clip.duration), poses };
  if (clip.props && Object.keys(clip.props).length > 0) out.props = clip.props;
  return out;
}
