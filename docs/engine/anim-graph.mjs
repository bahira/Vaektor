// Zero-dependency browser-and-Node-safe VÆKTOR SE(3) Animation Graph & Motion Engine.
// Self-contained verbatim mirror for docs/engine/anim-graph.mjs (browser and Node safe; zero external deps, CDN URLs, or non-deterministic PRNG).
// Only relative import: ./vkp1-codec.mjs (already mirrored in docs/engine/).
//
// Pose layout (per bone, 7 floats): [qw, qx, qy, qz, tx, ty, tz] (unit quaternion, scalar-first).
// Flat skeleton pose buffer: Float64Array / Float32Array of length boneCount * 7.
// Twist layout (6 floats): [rho_x, rho_y, rho_z, phi_x, phi_y, phi_z] matching vkp1-codec.mjs.

import { encodeVkp1Replay } from './vkp1-codec.mjs';

const EPS = 1e-12;
const IDENTITY_POSE = Object.freeze([1, 0, 0, 0, 0, 0, 0]);

function clamp(v, lo, hi) {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

function quatNormInto(q, o, out, oo) {
  const q0 = q[o];
  const q1 = q[o + 1];
  const q2 = q[o + 2];
  const q3 = q[o + 3];
  const mag = Math.max(Math.abs(q0), Math.abs(q1), Math.abs(q2), Math.abs(q3));
  if (!(mag > 0) || !Number.isFinite(mag)) {
    out[oo] = 1;
    out[oo + 1] = 0;
    out[oo + 2] = 0;
    out[oo + 3] = 0;
    return;
  }
  const w = q0 / mag;
  const x = q1 / mag;
  const y = q2 / mag;
  const z = q3 / mag;
  const inv = 1 / Math.hypot(w, x, y, z);
  out[oo] = w * inv;
  out[oo + 1] = x * inv;
  out[oo + 2] = y * inv;
  out[oo + 3] = z * inv;
}

function canonicalizeSignInto(out, o) {
  const w = out[o];
  const x = out[o + 1];
  const y = out[o + 2];
  const z = out[o + 3];
  if (w < 0 || (w === 0 && (x < 0 || (x === 0 && (y < 0 || (y === 0 && z < 0)))))) {
    out[o] = -w;
    out[o + 1] = -x;
    out[o + 2] = -y;
    out[o + 3] = -z;
  }
}

function quatMulInto(a, ao, b, bo, out, oo) {
  const aw = a[ao], ax = a[ao + 1], ay = a[ao + 2], az = a[ao + 3];
  const bw = b[bo], bx = b[bo + 1], by = b[bo + 2], bz = b[bo + 3];
  out[oo] = aw * bw - ax * bx - ay * by - az * bz;
  out[oo + 1] = aw * bx + ax * bw + ay * bz - az * by;
  out[oo + 2] = aw * by - ax * bz + ay * bw + az * bx;
  out[oo + 3] = aw * bz + ax * by - ay * bx + az * bw;
}

function quatRotateVec(qw, qx, qy, qz, vx, vy, vz) {
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  return [
    vx + qw * tx + (qy * tz - qz * ty),
    vy + qw * ty + (qz * tx - qx * tz),
    vz + qw * tz + (qx * ty - qy * tx),
  ];
}

function so3LogInto(qw, qx, qy, qz, out, o) {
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

function so3ExpInto(rx, ry, rz, out, o) {
  const theta = Math.hypot(rx, ry, rz);
  const s = theta * theta;
  let ch, k;
  if (theta < 1e-4) {
    ch = 1 - 0.125 * s + (s * s) / 384;
    k = 0.5 - s / 48 + (s * s) / 3840;
  } else {
    const half = 0.5 * theta;
    ch = Math.cos(half);
    k = Math.sin(half) / theta;
  }
  out[o] = ch;
  out[o + 1] = rx * k;
  out[o + 2] = ry * k;
  out[o + 3] = rz * k;
  quatNormInto(out, o, out, o);
}

function quatSlerpNormInto(aw, ax, ay, az, bw, bx, by, bz, t, out, oo) {
  let dot = aw * bw + ax * bx + ay * by + az * bz;
  let cw = bw, cx = bx, cy = by, cz = bz;
  if (dot < 0) {
    dot = -dot;
    cw = -cw;
    cx = -cx;
    cy = -cy;
    cz = -cz;
  }
  if (dot > 0.9995) {
    out[oo] = aw + (cw - aw) * t;
    out[oo + 1] = ax + (cx - ax) * t;
    out[oo + 2] = ay + (cy - ay) * t;
    out[oo + 3] = az + (cz - az) * t;
    quatNormInto(out, oo, out, oo);
    return;
  }
  const theta = Math.acos(clamp(dot, -1, 1));
  const sinTheta = Math.sin(theta);
  if (sinTheta < 1e-12) {
    out[oo] = aw;
    out[oo + 1] = ax;
    out[oo + 2] = ay;
    out[oo + 3] = az;
    return;
  }
  const s0 = Math.sin((1 - t) * theta) / sinTheta;
  const s1 = Math.sin(t * theta) / sinTheta;
  out[oo] = s0 * aw + s1 * cw;
  out[oo + 1] = s0 * ax + s1 * cx;
  out[oo + 2] = s0 * ay + s1 * cy;
  out[oo + 3] = s0 * az + s1 * cz;
  quatNormInto(out, oo, out, oo);
}

function quatGeodesicAngle(a, ao, b, bo) {
  const tmpA = new Float64Array(4);
  const tmpB = new Float64Array(4);
  quatNormInto(a, ao, tmpA, 0);
  quatNormInto(b, bo, tmpB, 0);
  const dw = tmpA[0] * tmpB[0] + tmpA[1] * tmpB[1] + tmpA[2] * tmpB[2] + tmpA[3] * tmpB[3];
  const dx = tmpA[0] * tmpB[1] - tmpA[1] * tmpB[0] - tmpA[2] * tmpB[3] + tmpA[3] * tmpB[2];
  const dy = tmpA[0] * tmpB[2] + tmpA[1] * tmpB[3] - tmpA[2] * tmpB[0] - tmpA[3] * tmpB[1];
  const dz = tmpA[0] * tmpB[3] - tmpA[1] * tmpB[2] + tmpA[2] * tmpB[1] - tmpA[3] * tmpB[0];
  return 2 * Math.atan2(Math.hypot(dx, dy, dz), Math.abs(dw));
}

function se3LogInto(input, i, output, o) {
  const q = new Float64Array(4);
  quatNormInto(input, i, q, 0);
  canonicalizeSignInto(q, 0);
  const w = q[0], x = q[1], y = q[2], z = q[3];
  const v = Math.hypot(x, y, z);
  const theta = 2 * Math.atan2(v, w);
  const s = theta * theta;
  const f = v < 1e-8 ? 2 : theta / v;
  const px = x * f;
  const py = y * f;
  const pz = z * f;
  const D = theta < 1e-2 ? 1 / 12 + s / 720 + (s * s) / 30240 : (1 - 0.5 * f * w) / s;
  const tx = input[i + 4];
  const ty = input[i + 5];
  const tz = input[i + 6];
  const ax = py * tz - pz * ty;
  const ay = pz * tx - px * tz;
  const az = px * ty - py * tx;
  const bx = py * az - pz * ay;
  const by = pz * ax - px * az;
  const bz = px * ay - py * ax;
  output[o] = tx - 0.5 * ax + D * bx;
  output[o + 1] = ty - 0.5 * ay + D * by;
  output[o + 2] = tz - 0.5 * az + D * bz;
  output[o + 3] = px;
  output[o + 4] = py;
  output[o + 5] = pz;
}

function poseInvertInto(p, po, out, oo) {
  const q = new Float64Array(4);
  quatNormInto(p, po, q, 0);
  const qw = q[0], qx = -q[1], qy = -q[2], qz = -q[3];
  const r = quatRotateVec(qw, qx, qy, qz, -p[po + 4], -p[po + 5], -p[po + 6]);
  out[oo] = qw;
  out[oo + 1] = qx;
  out[oo + 2] = qy;
  out[oo + 3] = qz;
  out[oo + 4] = r[0];
  out[oo + 5] = r[1];
  out[oo + 6] = r[2];
}

function poseComposeInto(a, ao, b, bo, out, oo) {
  const qa = new Float64Array(4);
  const qb = new Float64Array(4);
  quatNormInto(a, ao, qa, 0);
  quatNormInto(b, bo, qb, 0);
  const r = quatRotateVec(qa[0], qa[1], qa[2], qa[3], b[bo + 4], b[bo + 5], b[bo + 6]);
  const tx = a[ao + 4] + r[0];
  const ty = a[ao + 5] + r[1];
  const tz = a[ao + 6] + r[2];
  quatMulInto(qa, 0, qb, 0, out, oo);
  quatNormInto(out, oo, out, oo);
  out[oo + 4] = tx;
  out[oo + 5] = ty;
  out[oo + 6] = tz;
}

function toFlatPose(pose, label = 'pose') {
  if (pose instanceof Float64Array) {
    if (pose.length % 7 !== 0) throw new RangeError(`${label}: Float64Array length must be a multiple of 7`);
    return pose;
  }
  if (pose instanceof Float32Array) {
    if (pose.length % 7 !== 0) throw new RangeError(`${label}: Float32Array length must be a multiple of 7`);
    return Float64Array.from(pose);
  }
  if (Array.isArray(pose)) {
    if (pose.length === 0) return new Float64Array(0);
    if (typeof pose[0] === 'number') {
      if (pose.length % 7 !== 0) throw new RangeError(`${label}: flat pose array length must be a multiple of 7`);
      return Float64Array.from(pose);
    }
    const out = new Float64Array(pose.length * 7);
    for (let i = 0; i < pose.length; i++) {
      const p = pose[i];
      if (!p || typeof p.length !== 'number' || p.length < 7) {
        throw new RangeError(`${label}: pose[${i}] must have 7 values [qw,qx,qy,qz,tx,ty,tz]`);
      }
      for (let k = 0; k < 7; k++) out[i * 7 + k] = Number(p[k]);
    }
    return out;
  }
  throw new TypeError(`${label}: expected Float64Array, Float32Array, or array of poses`);
}

function copyNormPose(flat) {
  const out = new Float64Array(flat.length);
  for (let o = 0; o < flat.length; o += 7) {
    quatNormInto(flat, o, out, o);
    out[o + 4] = Number.isFinite(flat[o + 4]) ? flat[o + 4] : 0;
    out[o + 5] = Number.isFinite(flat[o + 5]) ? flat[o + 5] : 0;
    out[o + 6] = Number.isFinite(flat[o + 6]) ? flat[o + 6] : 0;
  }
  return out;
}

function fillIdentityPoses(boneCount) {
  const out = new Float64Array(boneCount * 7);
  for (let b = 0; b < boneCount; b++) out[b * 7] = 1;
  return out;
}

function blendMultiPosesSE3(flats, weights) {
  const len = flats[0].length;
  const boneCount = len / 7;
  const out = new Float64Array(len);
  const qRef = new Float64Array(4);
  const qCurr = new Float64Array(4);
  const qSample = new Float64Array(4);
  const qInv = new Float64Array(4);
  const qRel = new Float64Array(4);
  const logVec = new Float64Array(3);
  const qStep = new Float64Array(4);

  let primaryIdx = 0;
  for (let i = 1; i < weights.length; i++) {
    if (weights[i] > weights[primaryIdx]) primaryIdx = i;
  }

  for (let b = 0; b < boneCount; b++) {
    const o = b * 7;
    let tx = 0, ty = 0, tz = 0;
    let sw = 0, sx = 0, sy = 0, sz = 0;
    quatNormInto(flats[primaryIdx], o, qRef, 0);

    for (let i = 0; i < flats.length; i++) {
      const w = weights[i];
      if (!(w > 0)) continue;
      const p = flats[i];
      quatNormInto(p, o, qSample, 0);
      const dot = qRef[0] * qSample[0] + qRef[1] * qSample[1] + qRef[2] * qSample[2] + qRef[3] * qSample[3];
      const sign = dot < 0 ? -1 : 1;
      sw += w * sign * qSample[0];
      sx += w * sign * qSample[1];
      sy += w * sign * qSample[2];
      sz += w * sign * qSample[3];
      tx += w * (Number.isFinite(p[o + 4]) ? p[o + 4] : 0);
      ty += w * (Number.isFinite(p[o + 5]) ? p[o + 5] : 0);
      tz += w * (Number.isFinite(p[o + 6]) ? p[o + 6] : 0);
    }

    qCurr[0] = sw; qCurr[1] = sx; qCurr[2] = sy; qCurr[3] = sz;
    quatNormInto(qCurr, 0, qCurr, 0);

    // Refine via Riemannian Karcher mean on SO(3) (5 Gauss-Newton tangent steps).
    for (let iter = 0; iter < 5; iter++) {
      qInv[0] = qCurr[0]; qInv[1] = -qCurr[1]; qInv[2] = -qCurr[2]; qInv[3] = -qCurr[3];
      let dx = 0, dy = 0, dz = 0;
      for (let i = 0; i < flats.length; i++) {
        const w = weights[i];
        if (!(w > 0)) continue;
        quatNormInto(flats[i], o, qSample, 0);
        quatMulInto(qInv, 0, qSample, 0, qRel, 0);
        so3LogInto(qRel[0], qRel[1], qRel[2], qRel[3], logVec, 0);
        dx += w * logVec[0];
        dy += w * logVec[1];
        dz += w * logVec[2];
      }
      if (dx * dx + dy * dy + dz * dz < 1e-28) break;
      so3ExpInto(dx, dy, dz, qStep, 0);
      quatMulInto(qCurr, 0, qStep, 0, qCurr, 0);
      quatNormInto(qCurr, 0, qCurr, 0);
    }

    out[o] = qCurr[0];
    out[o + 1] = qCurr[1];
    out[o + 2] = qCurr[2];
    out[o + 3] = qCurr[3];
    out[o + 4] = tx;
    out[o + 5] = ty;
    out[o + 6] = tz;
  }
  return out;
}

function makeYawPitchQuatInto(yawRad, pitchXRad, out, o) {
  const hy = 0.5 * yawRad;
  const hp = 0.5 * pitchXRad;
  const cy = Math.cos(hy), sy = Math.sin(hy);
  const cp = Math.cos(hp), sp = Math.sin(hp);
  // q_yaw * q_pitchX (Y-up right-handed; +Z forward; negative pitchX lifts +Z toward +Y)
  out[o] = cy * cp;
  out[o + 1] = cy * sp;
  out[o + 2] = sy * cp;
  out[o + 3] = -sy * sp;
  quatNormInto(out, o, out, o);
}

// ============================================================================
// MH-031..040
// ============================================================================

export function createAnimStateMachine({ states, transitions = [], initialState } = {}) {
  const stateMap = {};
  let firstState = null;

  if (Array.isArray(states)) {
    for (const s of states) {
      const name = typeof s === 'string' ? s : (s?.name ?? s?.id);
      if (typeof name !== 'string' || !name) {
        throw new RangeError('createAnimStateMachine: every state must have a non-empty name/id');
      }
      const def = typeof s === 'string' ? {} : s;
      stateMap[name] = {
        ...def,
        name,
        duration: Number.isFinite(def.duration) && def.duration > 0 ? def.duration : 0,
        loop: def.loop !== false,
        speed: Number.isFinite(def.speed) ? def.speed : 1,
        events: Array.isArray(def.events) ? def.events.slice() : [],
      };
      if (firstState === null) firstState = name;
    }
  } else if (states && typeof states === 'object') {
    for (const [key, def] of Object.entries(states)) {
      const cfg = def && typeof def === 'object' ? def : {};
      stateMap[key] = {
        ...cfg,
        name: key,
        duration: Number.isFinite(cfg.duration) && cfg.duration > 0 ? cfg.duration : 0,
        loop: cfg.loop !== false,
        speed: Number.isFinite(cfg.speed) ? cfg.speed : 1,
        events: Array.isArray(cfg.events) ? cfg.events.slice() : [],
      };
      if (firstState === null) firstState = key;
    }
  }

  if (firstState === null) {
    throw new RangeError('createAnimStateMachine: states must contain at least one state');
  }
  const init = initialState ?? firstState;
  if (!(init in stateMap)) {
    throw new RangeError(`createAnimStateMachine: initialState "${init}" not found in states`);
  }

  const normalizedTransitions = Array.isArray(transitions)
    ? transitions.map((t, order) => ({
        ...t,
        from: t.from ?? '*',
        to: t.to,
        duration: Number.isFinite(t.duration) && t.duration >= 0 ? t.duration : 0.2,
        priority: Number.isFinite(t.priority) ? t.priority : 0,
        interruptible: t.interruptible !== false,
        allowSelf: t.allowSelf === true,
        order,
      }))
    : [];
  normalizedTransitions.sort((a, b) => (b.priority - a.priority) || (a.order - b.order));

  return {
    states: stateMap,
    transitions: normalizedTransitions,
    state: init,
    prevState: null,
    stateTime: 0,
    prevStateTime: 0,
    blendAlpha: 1,
    transitionActive: false,
    transitionDuration: 0,
    transitionElapsed: 0,
    activeTransition: null,
    events: [],
  };
}

function findMatchingTransition(sm, params) {
  if (sm.transitionActive && sm.activeTransition && !sm.activeTransition.interruptible) {
    return null;
  }
  const curDef = sm.states[sm.state];
  for (let i = 0; i < sm.transitions.length; i++) {
    const t = sm.transitions[i];
    if (!t || !(t.to in sm.states)) continue;
    if (!t.allowSelf && t.to === sm.state) continue;
    const fromMatch =
      t.from === '*' ||
      t.from === sm.state ||
      (Array.isArray(t.from) && t.from.includes(sm.state));
    if (!fromMatch) continue;
    if (t.exitTime !== undefined && Number.isFinite(t.exitTime)) {
      const normTime = curDef.duration > 0 ? sm.stateTime / curDef.duration : sm.stateTime;
      if (normTime + 1e-9 < t.exitTime) continue;
    }
    const cond = t.condition ?? t.predicate ?? t.when;
    const passed = typeof cond === 'function' ? Boolean(cond(params, sm)) : cond !== false;
    if (passed) return t;
  }
  return null;
}

function startTransition(sm, t, firedEvents) {
  const from = sm.state;
  sm.prevState = from;
  sm.prevStateTime = sm.stateTime;
  sm.state = t.to;
  sm.stateTime = 0;
  sm.transitionElapsed = 0;
  sm.transitionDuration = t.duration;
  if (t.duration > 0) {
    sm.transitionActive = true;
    sm.blendAlpha = 0;
    sm.activeTransition = t;
  } else {
    sm.transitionActive = false;
    sm.blendAlpha = 1;
    sm.activeTransition = null;
  }
  firedEvents.push({ type: 'transition', from, to: t.to, time: 0 });
  if (Array.isArray(t.events)) {
    for (const ev of t.events) firedEvents.push(ev);
  }
  const enterDef = sm.states[t.to];
  for (const ev of enterDef.events) {
    if (ev && Number.isFinite(ev.time) && ev.time === 0) firedEvents.push(ev);
  }
}

export function stepAnimStateMachine(sm, dt, params = {}) {
  if (!sm || !sm.states || !(sm.state in sm.states)) {
    throw new TypeError('stepAnimStateMachine: expected a state machine created by createAnimStateMachine');
  }
  const stepDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const firedEvents = [];

  // Immediate parameter-driven transitions take effect before advancing this tick.
  let triggeredPre = false;
  const preTrans = findMatchingTransition(sm, params);
  if (preTrans && preTrans.exitTime === undefined) {
    startTransition(sm, preTrans, firedEvents);
    triggeredPre = true;
  }

  // Advance current state clock and evaluate timeline events.
  const def = sm.states[sm.state];
  const prevTime = sm.stateTime;
  const scaledDt = stepDt * Math.max(0, def.speed);
  let nextTime = prevTime + scaledDt;
  const loopDuration = def.loop && def.duration > 0 ? def.duration : 0;
  if (loopDuration > 0) {
    nextTime = nextTime % loopDuration;
    if (scaledDt > 0) {
      const evs = evaluateAnimEvents(def.events, prevTime, prevTime + scaledDt, { loopDuration });
      for (const ev of evs) firedEvents.push(ev);
    }
  } else {
    if (def.duration > 0 && nextTime + 1e-9 >= def.duration) nextTime = def.duration;
    if (scaledDt > 0) {
      const evs = evaluateAnimEvents(def.events, prevTime, nextTime, { loopDuration: 0 });
      for (const ev of evs) firedEvents.push(ev);
    }
  }
  sm.stateTime = nextTime;

  // Advance active cross-fade blend.
  let returnPrevState = sm.prevState;
  if (sm.transitionActive) {
    sm.transitionElapsed += stepDt;
    if (sm.transitionDuration <= 0 || sm.transitionElapsed + 1e-9 >= sm.transitionDuration) {
      sm.blendAlpha = 1;
      sm.transitionActive = false;
      sm.activeTransition = null;
      returnPrevState = sm.prevState;
      sm.prevState = null;
    } else {
      sm.blendAlpha = clamp(sm.transitionElapsed / sm.transitionDuration, 0, 1);
      returnPrevState = sm.prevState;
    }
  } else if (!triggeredPre && sm.prevState !== null) {
    sm.prevState = null;
  }

  // Post-step check for exitTime transitions after state events have fired.
  if (!triggeredPre) {
    const postTrans = findMatchingTransition(sm, params);
    if (postTrans) {
      startTransition(sm, postTrans, firedEvents);
      returnPrevState = sm.prevState;
    }
  }

  sm.events = firedEvents;
  return {
    state: sm.state,
    prevState: returnPrevState,
    blendAlpha: sm.blendAlpha,
    stateTime: sm.stateTime,
    transitionActive: sm.transitionActive,
    events: firedEvents,
  };
}

export function crossFadePosesSE3(poseA, poseB, alpha) {
  const a = toFlatPose(poseA, 'crossFadePosesSE3(poseA)');
  const b = toFlatPose(poseB, 'crossFadePosesSE3(poseB)');
  if (a.length !== b.length) {
    throw new RangeError(`crossFadePosesSE3: pose length mismatch (${a.length} vs ${b.length})`);
  }
  const t = Number.isFinite(alpha) ? clamp(alpha, 0, 1) : 0;
  const out = new Float64Array(a.length);
  const qa = new Float64Array(4);
  const qb = new Float64Array(4);

  for (let o = 0; o < a.length; o += 7) {
    quatNormInto(a, o, qa, 0);
    quatNormInto(b, o, qb, 0);
    quatSlerpNormInto(qa[0], qa[1], qa[2], qa[3], qb[0], qb[1], qb[2], qb[3], t, out, o);
    out[o + 4] = a[o + 4] + (b[o + 4] - a[o + 4]) * t;
    out[o + 5] = a[o + 5] + (b[o + 5] - a[o + 5]) * t;
    out[o + 6] = a[o + 6] + (b[o + 6] - a[o + 6]) * t;
  }
  return out;
}

export function additivePoseBlend(basePose, additivePose, refPose, weight = 1) {
  const base = toFlatPose(basePose, 'additivePoseBlend(basePose)');
  const add = toFlatPose(additivePose, 'additivePoseBlend(additivePose)');
  const ref = toFlatPose(refPose, 'additivePoseBlend(refPose)');
  if (base.length !== add.length || base.length !== ref.length) {
    throw new RangeError('additivePoseBlend: basePose, additivePose, and refPose must have equal length');
  }
  const w = Number.isFinite(weight) ? weight : 0;
  const out = new Float64Array(base.length);
  const qb = new Float64Array(4);
  const qa = new Float64Array(4);
  const qr = new Float64Array(4);
  const qrInv = new Float64Array(4);
  const qDelta = new Float64Array(4);
  const logVec = new Float64Array(3);
  const qScaled = new Float64Array(4);

  for (let o = 0; o < base.length; o += 7) {
    quatNormInto(base, o, qb, 0);
    quatNormInto(add, o, qa, 0);
    quatNormInto(ref, o, qr, 0);
    qrInv[0] = qr[0]; qrInv[1] = -qr[1]; qrInv[2] = -qr[2]; qrInv[3] = -qr[3];
    quatMulInto(qrInv, 0, qa, 0, qDelta, 0);
    so3LogInto(qDelta[0], qDelta[1], qDelta[2], qDelta[3], logVec, 0);
    so3ExpInto(logVec[0] * w, logVec[1] * w, logVec[2] * w, qScaled, 0);
    quatMulInto(qb, 0, qScaled, 0, out, o);
    quatNormInto(out, o, out, o);
    out[o + 4] = base[o + 4] + w * (add[o + 4] - ref[o + 4]);
    out[o + 5] = base[o + 5] + w * (add[o + 5] - ref[o + 5]);
    out[o + 6] = base[o + 6] + w * (add[o + 6] - ref[o + 6]);
  }
  return out;
}

export function blendSpace1D(samples, param) {
  if (!Array.isArray(samples) || samples.length === 0) {
    throw new RangeError('blendSpace1D: expected non-empty samples array');
  }
  const flats = samples.map((s, idx) => toFlatPose(s.pose, `blendSpace1D(samples[${idx}].pose)`));
  const len = flats[0].length;
  for (let i = 1; i < flats.length; i++) {
    if (flats[i].length !== len) {
      throw new RangeError('blendSpace1D: all sample poses must have equal length');
    }
  }
  const sorted = samples
    .map((s, index) => ({ value: Number(s.value), index, flat: flats[index] }))
    .sort((a, b) => a.value - b.value || a.index - b.index);

  if (sorted.length === 1 || !Number.isFinite(param) || param <= sorted[0].value) {
    return {
      pose: copyNormPose(sorted[0].flat),
      weights: [1],
      indices: [sorted[0].index],
    };
  }
  const last = sorted[sorted.length - 1];
  if (param >= last.value) {
    return {
      pose: copyNormPose(last.flat),
      weights: [1],
      indices: [last.index],
    };
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (param <= b.value) {
      const span = b.value - a.value;
      const alpha = span > EPS ? (param - a.value) / span : 0;
      return {
        pose: crossFadePosesSE3(a.flat, b.flat, alpha),
        weights: [1 - alpha, alpha],
        indices: [a.index, b.index],
      };
    }
  }
  return {
    pose: copyNormPose(last.flat),
    weights: [1],
    indices: [last.index],
  };
}

export function blendSpace2D(samples, x, y) {
  if (!Array.isArray(samples) || samples.length === 0) {
    throw new RangeError('blendSpace2D: expected non-empty samples array');
  }
  const flats = samples.map((s, idx) => toFlatPose(s.pose, `blendSpace2D(samples[${idx}].pose)`));
  const len = flats[0].length;
  for (let i = 1; i < flats.length; i++) {
    if (flats[i].length !== len) {
      throw new RangeError('blendSpace2D: all sample poses must have equal length');
    }
  }
  const qx = Number.isFinite(x) ? x : 0;
  const qy = Number.isFinite(y) ? y : 0;

  if (samples.length === 1) {
    return { pose: copyNormPose(flats[0]), weights: [1], indices: [0] };
  }

  // Exact match shortcut avoids IDW singularity.
  for (let i = 0; i < samples.length; i++) {
    const dist = Math.hypot(qx - samples[i].x, qy - samples[i].y);
    if (dist < 1e-9) {
      return { pose: copyNormPose(flats[i]), weights: [1], indices: [i] };
    }
  }

  // Exact triangle barycentric interpolation when 3 non-degenerate samples enclose (x, y).
  if (samples.length === 3) {
    const [a, b, c] = samples;
    const denom = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
    if (Math.abs(denom) > EPS) {
      const u = ((b.y - c.y) * (qx - c.x) + (c.x - b.x) * (qy - c.y)) / denom;
      const v = ((c.y - a.y) * (qx - c.x) + (a.x - c.x) * (qy - c.y)) / denom;
      const w = 1 - u - v;
      if (u >= -1e-9 && v >= -1e-9 && w >= -1e-9) {
        const cu = Math.max(0, u), cv = Math.max(0, v), cw = Math.max(0, w);
        const sum = cu + cv + cw || 1;
        const weights = [cu / sum, cv / sum, cw / sum];
        return {
          pose: blendMultiPosesSE3(flats, weights),
          weights,
          indices: [0, 1, 2],
        };
      }
    }
  }

  // Shepard inverse-distance-squared weighting (smooth, symmetric on quads, partition of unity).
  const rawW = new Array(samples.length);
  const indices = new Array(samples.length);
  let sumW = 0;
  for (let i = 0; i < samples.length; i++) {
    const dx = qx - samples[i].x;
    const dy = qy - samples[i].y;
    const w = 1 / Math.max(dx * dx + dy * dy, 1e-18);
    rawW[i] = w;
    indices[i] = i;
    sumW += w;
  }
  const weights = rawW.map((w) => w / sumW);
  return {
    pose: blendMultiPosesSE3(flats, weights),
    weights,
    indices,
  };
}

export function extractRootMotionDelta(prevRootPose, currRootPose) {
  const prev = toFlatPose(prevRootPose, 'extractRootMotionDelta(prevRootPose)');
  const curr = toFlatPose(currRootPose, 'extractRootMotionDelta(currRootPose)');
  if (prev.length < 7 || curr.length < 7) {
    throw new RangeError('extractRootMotionDelta: poses must contain at least 7 values');
  }
  const prevInv = new Float64Array(7);
  const localDeltaPose = new Float64Array(7);
  const deltaTwist = new Float64Array(6);

  poseInvertInto(prev, 0, prevInv, 0);
  poseComposeInto(prevInv, 0, curr, 0, localDeltaPose, 0);
  se3LogInto(localDeltaPose, 0, deltaTwist, 0);

  const qw = localDeltaPose[0], qx = localDeltaPose[1], qy = localDeltaPose[2], qz = localDeltaPose[3];
  const deltaYaw = Math.atan2(2 * (qw * qy + qx * qz), qw * qw - qx * qx - qy * qy + qz * qz);
  const horizontalDelta = [curr[4] - prev[4], curr[6] - prev[6]];

  return { deltaTwist, deltaYaw, horizontalDelta, localDeltaPose };
}

export function solveFootLockIK(footPos, groundY, { ankleHeight = 0.08, lockWeight = 1 } = {}) {
  const fx = Number(footPos?.[0] ?? 0);
  const fy = Number(footPos?.[1] ?? 0);
  const fz = Number(footPos?.[2] ?? 0);
  const gy = Number.isFinite(groundY) ? groundY : 0;
  const ah = Number.isFinite(ankleHeight) ? ankleHeight : 0.08;
  const lw = clamp(Number.isFinite(lockWeight) ? lockWeight : 1, 0, 1);

  const minY = gy + ah;
  if (fy <= minY) {
    const offsetY = (minY - fy) * lw;
    return {
      targetPos: [fx, fy + offsetY, fz],
      locked: lw > 0,
      offsetY,
    };
  }
  return {
    targetPos: [fx, fy, fz],
    locked: false,
    offsetY: 0,
  };
}

export function solveLookAtConstraint(headPose, targetPos, { maxYawRad = 1.2, maxPitchRad = 0.7, weight = 1 } = {}) {
  const head = toFlatPose(headPose, 'solveLookAtConstraint(headPose)');
  if (head.length < 7) {
    throw new RangeError('solveLookAtConstraint: headPose must contain at least 7 values');
  }
  const out = new Float64Array(7);
  quatNormInto(head, 0, out, 0);
  out[4] = head[4];
  out[5] = head[5];
  out[6] = head[6];

  const w = clamp(Number.isFinite(weight) ? weight : 1, 0, 1);
  if (w === 0) return out;

  const dx = Number(targetPos?.[0] ?? 0) - head[4];
  const dy = Number(targetPos?.[1] ?? 0) - head[5];
  const dz = Number(targetPos?.[2] ?? 0) - head[6];
  if (Math.hypot(dx, dy, dz) < 1e-9) return out;

  // Transform world target vector into head-local frame (+Z forward, +Y up).
  const dLocal = quatRotateVec(out[0], -out[1], -out[2], -out[3], dx, dy, dz);
  const maxYaw = Math.max(0, Number.isFinite(maxYawRad) ? maxYawRad : 1.2);
  const maxPitch = Math.max(0, Number.isFinite(maxPitchRad) ? maxPitchRad : 0.7);
  const yaw = clamp(Math.atan2(dLocal[0], dLocal[2]), -maxYaw, maxYaw);
  const pitchX = clamp(-Math.atan2(dLocal[1], Math.hypot(dLocal[0], dLocal[2])), -maxPitch, maxPitch);

  const qDelta = new Float64Array(4);
  const qBlend = new Float64Array(4);
  makeYawPitchQuatInto(yaw, pitchX, qDelta, 0);
  quatSlerpNormInto(1, 0, 0, 0, qDelta[0], qDelta[1], qDelta[2], qDelta[3], w, qBlend, 0);
  quatMulInto(out, 0, qBlend, 0, out, 0);
  quatNormInto(out, 0, out, 0);
  return out;
}

export function createSpringDamperSE3(initialPose = IDENTITY_POSE) {
  const flat = toFlatPose(initialPose, 'createSpringDamperSE3');
  if (flat.length < 7) {
    throw new RangeError('createSpringDamperSE3: initialPose must contain at least 7 values');
  }
  const pose = new Float64Array(7);
  quatNormInto(flat, 0, pose, 0);
  pose[4] = Number.isFinite(flat[4]) ? flat[4] : 0;
  pose[5] = Number.isFinite(flat[5]) ? flat[5] : 0;
  pose[6] = Number.isFinite(flat[6]) ? flat[6] : 0;
  return { pose, velocity: new Float64Array(6) };
}

export function stepSpringDamperSE3(state, targetPose, dt, { stiffness = 120, damping = 18 } = {}) {
  const target = toFlatPose(targetPose, 'stepSpringDamperSE3(targetPose)');
  if (target.length < 7) {
    throw new RangeError('stepSpringDamperSE3: targetPose must contain at least 7 values');
  }
  if (!state || !state.pose || state.pose.length < 7 || !state.velocity || state.velocity.length < 6) {
    throw new TypeError('stepSpringDamperSE3: expected state from createSpringDamperSE3');
  }
  const h = Number.isFinite(dt) && dt > 0 ? dt : 0;
  if (h === 0) {
    return {
      pose: Float64Array.from(state.pose.subarray(0, 7)),
      velocity: Float64Array.from(state.velocity.subarray(0, 6)),
    };
  }
  const k = Math.max(0, Number.isFinite(stiffness) ? stiffness : 120);
  const c = Math.max(0, Number.isFinite(damping) ? damping : 18);
  // Unconditionally A/L-stable backward (implicit) Euler denominator >= 1.
  const denom = 1 + c * h + k * h * h;
  const maxVel = 1e6;

  const qCurr = new Float64Array(4);
  const qTarget = new Float64Array(4);
  const qTargetInv = new Float64Array(4);
  const qErr = new Float64Array(4);
  const eRot = new Float64Array(3);
  const qStep = new Float64Array(4);

  quatNormInto(state.pose, 0, qCurr, 0);
  quatNormInto(target, 0, qTarget, 0);

  // Translation spring (indices 0..2).
  for (let i = 0; i < 3; i++) {
    const e = state.pose[4 + i] - target[4 + i];
    const vNext = clamp((state.velocity[i] - k * h * e) / denom, -maxVel, maxVel);
    state.velocity[i] = vNext;
    state.pose[4 + i] = target[4 + i] + (e + h * vNext);
  }

  // Rotation spring in world tangent space (indices 3..5): q_err = q_curr * q_target^-1.
  qTargetInv[0] = qTarget[0]; qTargetInv[1] = -qTarget[1]; qTargetInv[2] = -qTarget[2]; qTargetInv[3] = -qTarget[3];
  quatMulInto(qCurr, 0, qTargetInv, 0, qErr, 0);
  so3LogInto(qErr[0], qErr[1], qErr[2], qErr[3], eRot, 0);

  const dw = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const wNext = clamp((state.velocity[3 + i] - k * h * eRot[i]) / denom, -maxVel, maxVel);
    state.velocity[3 + i] = wNext;
    dw[i] = h * wNext;
  }
  so3ExpInto(dw[0], dw[1], dw[2], qStep, 0);
  quatMulInto(qStep, 0, qCurr, 0, state.pose, 0);
  quatNormInto(state.pose, 0, state.pose, 0);

  return {
    pose: Float64Array.from(state.pose.subarray(0, 7)),
    velocity: Float64Array.from(state.velocity.subarray(0, 6)),
  };
}

function toEntries(mapLike) {
  if (mapLike instanceof Map) return Array.from(mapLike.entries());
  if (mapLike && typeof mapLike === 'object') return Object.entries(mapLike);
  throw new TypeError('retargetHumanoidPose: expected bone maps as plain objects or Maps');
}

export function retargetHumanoidPose(sourcePose, sourceMap, targetMap, { scale = 1 } = {}) {
  const src = toFlatPose(sourcePose, 'retargetHumanoidPose(sourcePose)');
  const srcBoneCount = src.length / 7;
  const srcLookup = new Map(toEntries(sourceMap));
  const tgtEntries = toEntries(targetMap);

  let targetBoneCount = 0;
  for (const [, idx] of tgtEntries) {
    if (Number.isInteger(idx) && idx + 1 > targetBoneCount) targetBoneCount = idx + 1;
  }
  const out = fillIdentityPoses(targetBoneCount);
  const s = Number.isFinite(scale) ? scale : 1;

  for (const [name, tgtIdx] of tgtEntries) {
    if (!Number.isInteger(tgtIdx) || tgtIdx < 0) continue;
    const srcIdx = srcLookup.get(name);
    if (!Number.isInteger(srcIdx) || srcIdx < 0 || srcIdx >= srcBoneCount) continue;
    const so = srcIdx * 7;
    const to = tgtIdx * 7;
    const hipScale = /^(hips?|pelvis|root)$/i.test(name) ? s : 1;
    quatNormInto(src, so, out, to);
    out[to + 4] = src[so + 4] * hipScale;
    out[to + 5] = src[so + 5] * hipScale;
    out[to + 6] = src[so + 6] * hipScale;
  }
  return out;
}

// ============================================================================
// NH-031..040
// ============================================================================

export function computeBoneMasks(boneCount, parents, rootBoneIndices, { weights = null } = {}) {
  const count = Math.max(0, Math.floor(Number(boneCount) || 0));
  const mask = new Float32Array(count);
  if (count === 0) return mask;

  const children = Array.from({ length: count }, () => []);
  for (let b = 0; b < count; b++) {
    const p = parents?.[b] ?? -1;
    if (Number.isInteger(p) && p >= 0 && p < count && p !== b) {
      children[p].push(b);
    }
  }

  const roots = Array.isArray(rootBoneIndices) || ArrayBuffer.isView(rootBoneIndices)
    ? Array.from(rootBoneIndices)
    : Number.isInteger(rootBoneIndices) ? [rootBoneIndices] : [];

  const isArrayWeights = Array.isArray(weights) || ArrayBuffer.isView(weights);
  for (let r = 0; r < roots.length; r++) {
    const rootIdx = roots[r];
    if (!Number.isInteger(rootIdx) || rootIdx < 0 || rootIdx >= count) continue;
    let w = 1;
    if (weights !== null && weights !== undefined) {
      if (isArrayWeights) {
        if (weights.length === roots.length) {
          w = Number(weights[r]);
        } else if (weights.length === count) {
          w = Number(weights[rootIdx]);
        }
      } else if (typeof weights === 'object' && rootIdx in weights) {
        w = Number(weights[rootIdx]);
      }
    }
    const clampedW = clamp(w, 0, 1);
    const stack = [rootIdx];
    const visited = new Uint8Array(count);
    while (stack.length > 0) {
      const b = stack.pop();
      if (visited[b]) continue;
      visited[b] = 1;
      if (clampedW > mask[b]) mask[b] = clampedW;
      const ch = children[b];
      for (let i = 0; i < ch.length; i++) stack.push(ch[i]);
    }
  }
  return mask;
}

export function evaluateAnimEvents(events, prevTime, currTime, { loopDuration = 0 } = {}) {
  if (!Array.isArray(events) || events.length === 0) return [];
  const pRaw = Number(prevTime);
  const cRaw = Number(currTime);
  if (!Number.isFinite(pRaw) || !Number.isFinite(cRaw)) return [];

  const L = Number.isFinite(loopDuration) && loopDuration > 0 ? loopDuration : 0;
  if (L === 0) {
    if (cRaw < pRaw) return [];
    const hits = [];
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!ev || !Number.isFinite(ev.time)) continue;
      if (ev.time > pRaw && ev.time <= cRaw) hits.push({ ev, order: ev.time, idx: i });
    }
    hits.sort((a, b) => (a.order - b.order) || (a.idx - b.idx));
    return hits.map((h) => h.ev);
  }

  if (cRaw === pRaw) return [];
  const p = ((pRaw % L) + L) % L;
  const c = ((cRaw % L) + L) % L;
  const fullLoop = cRaw > pRaw && (cRaw - pRaw) >= L;
  const wrapped = !fullLoop && c <= p;

  const hits = [];
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (!ev || !Number.isFinite(ev.time)) continue;
    if (ev.time < 0 || ev.time > L) continue;
    const et = ev.time;
    if (fullLoop) {
      let seg = 0;
      let delta = et - p;
      if (delta <= 0) {
        delta += L;
        seg = 1;
      }
      hits.push({ ev, seg, order: delta, idx: i });
    } else if (!wrapped) {
      if (et > p && et <= c) hits.push({ ev, seg: 0, order: et - p, idx: i });
    } else {
      if (et > p && et <= L) {
        hits.push({ ev, seg: 0, order: et - p, idx: i });
      } else if (et >= 0 && et <= c) {
        hits.push({ ev, seg: 1, order: (L - p) + et, idx: i });
      }
    }
  }
  hits.sort((a, b) => (a.seg - b.seg) || (a.order - b.order) || (a.idx - b.idx));
  return hits.map((h) => h.ev);
}

export function applyHitstopAndTimeScale(dt, { hitstopRemaining = 0, timeScale = 1 } = {}) {
  const rawDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const hs = Number.isFinite(hitstopRemaining) && hitstopRemaining > 0 ? hitstopRemaining : 0;
  const ts = Number.isFinite(timeScale) && timeScale >= 0 ? timeScale : 1;

  if (hs > 0) {
    if (rawDt <= hs) {
      return { effectiveDt: 0, hitstopRemaining: hs - rawDt, frozen: true };
    }
    const remainingDt = rawDt - hs;
    return { effectiveDt: remainingDt * ts, hitstopRemaining: 0, frozen: ts === 0 };
  }
  return { effectiveDt: rawDt * ts, hitstopRemaining: 0, frozen: ts === 0 };
}

export function bakeAnimClipToVKP1(clip, { boneIndex = 0, fps = 30 } = {}) {
  const rawFrames = Array.isArray(clip) ? clip : (clip?.frames ?? clip?.poses);
  if (!rawFrames) {
    throw new TypeError('bakeAnimClipToVKP1: clip must be a frame array or { frames }');
  }
  const bIdx = Math.floor(Number(boneIndex));
  if (!Number.isInteger(bIdx) || bIdx < 0) {
    throw new RangeError('bakeAnimClipToVKP1: boneIndex must be a non-negative integer');
  }
  const clipFps = Number(fps ?? clip?.fps ?? 30);
  if (!Number.isFinite(clipFps) || clipFps <= 0) {
    throw new RangeError('bakeAnimClipToVKP1: fps must be positive and finite');
  }

  let frameList;
  if (rawFrames instanceof Float64Array || rawFrames instanceof Float32Array) {
    const stride = (clip?.boneCount ?? 1) * 7;
    if (stride <= 0 || rawFrames.length % stride !== 0) {
      throw new RangeError('bakeAnimClipToVKP1: flat buffer length must be a multiple of boneCount * 7');
    }
    frameList = [];
    for (let i = 0; i < rawFrames.length; i += stride) {
      frameList.push(rawFrames.subarray(i, i + stride));
    }
  } else if (Array.isArray(rawFrames)) {
    frameList = rawFrames;
  } else {
    throw new TypeError('bakeAnimClipToVKP1: unsupported frames container');
  }

  const frameCount = frameList.length;
  const bonePoses = new Float64Array(frameCount * 7);
  const srcOffset = bIdx * 7;
  for (let f = 0; f < frameCount; f++) {
    const item = frameList[f];
    const pose = item && !Array.isArray(item) && !ArrayBuffer.isView(item) ? item.pose : item;
    if (!pose || pose.length < srcOffset + 7) {
      throw new RangeError(`bakeAnimClipToVKP1: frame ${f} lacks boneIndex ${bIdx}`);
    }
    quatNormInto(pose, srcOffset, bonePoses, f * 7);
    bonePoses[f * 7 + 4] = Number(pose[srcOffset + 4]);
    bonePoses[f * 7 + 5] = Number(pose[srcOffset + 5]);
    bonePoses[f * 7 + 6] = Number(pose[srcOffset + 6]);
  }

  const opts = { delta: true };
  if (clip && Number.isFinite(clip.stepRotation) && clip.stepRotation > 0) {
    opts.stepRotation = clip.stepRotation;
  }
  if (clip && Number.isFinite(clip.stepTranslation) && clip.stepTranslation > 0) {
    opts.stepTranslation = clip.stepTranslation;
  }
  const encoded = encodeVkp1Replay(bonePoses, opts);
  return {
    bytes: encoded.bytes,
    boneIndex: bIdx,
    frameCount,
    magic: 'VKP1',
  };
}

export function detectFootSkate(footPositions, contactFlags, dt = 1 / 60, { maxSlipSpeed = 0.15 } = {}) {
  const stepDt = Number.isFinite(dt) && dt > 0 ? dt : 1 / 60;
  const threshold = Number.isFinite(maxSlipSpeed) && maxSlipSpeed >= 0 ? maxSlipSpeed : 0.15;

  const isFlat = footPositions instanceof Float32Array || footPositions instanceof Float64Array;
  const n = isFlat ? Math.floor(footPositions.length / 3) : (Array.isArray(footPositions) ? footPositions.length : 0);
  const contactLen = contactFlags?.length ?? 0;
  const count = Math.min(n, contactLen);

  let totalContactFrames = 0;
  let slipSamples = 0;
  let slipSum = 0;
  let maxSlip = 0;
  let skateFrames = 0;

  for (let i = 0; i < count; i++) {
    const contact = Boolean(contactFlags[i]);
    if (!contact) continue;
    totalContactFrames++;
    if (i === 0 || !contactFlags[i - 1]) continue;
    const x0 = isFlat ? footPositions[(i - 1) * 3] : footPositions[i - 1][0];
    const z0 = isFlat ? footPositions[(i - 1) * 3 + 2] : footPositions[i - 1][2];
    const x1 = isFlat ? footPositions[i * 3] : footPositions[i][0];
    const z1 = isFlat ? footPositions[i * 3 + 2] : footPositions[i][2];
    const slip = Math.hypot(x1 - x0, z1 - z0) / stepDt;
    slipSum += slip;
    slipSamples++;
    if (slip > maxSlip) maxSlip = slip;
    if (slip > threshold) skateFrames++;
  }

  return {
    maxSlip,
    meanSlip: slipSamples > 0 ? slipSum / slipSamples : 0,
    skateFrames,
    totalContactFrames,
    pass: skateFrames === 0,
  };
}

export function generateProceduralBreathOverlay(
  time,
  boneCount,
  { spineIdx = 1, chestIdx = 2, headIdx = 3, amplitude = 0.03 } = {}
) {
  const count = Math.max(0, Math.floor(Number(boneCount) || 0));
  const out = fillIdentityPoses(count);
  const t = Number.isFinite(time) ? time : 0;
  const amp = Number.isFinite(amplitude) ? amplitude : 0.03;
  const phase = t * Math.PI * 0.5; // 0.25 Hz calm breath cycle
  const s = Math.sin(phase);
  const sLag = Math.sin(phase - 0.35);

  if (Number.isInteger(spineIdx) && spineIdx >= 0 && spineIdx < count) {
    const o = spineIdx * 7;
    makeYawPitchQuatInto(0, amp * 0.6 * s, out, o);
    out[o + 5] = amp * 0.15 * s;
  }
  if (Number.isInteger(chestIdx) && chestIdx >= 0 && chestIdx < count) {
    const o = chestIdx * 7;
    makeYawPitchQuatInto(0, amp * 1.0 * sLag, out, o);
    out[o + 5] = amp * 0.35 * sLag;
  }
  if (Number.isInteger(headIdx) && headIdx >= 0 && headIdx < count) {
    const o = headIdx * 7;
    makeYawPitchQuatInto(0, -amp * 0.4 * sLag, out, o);
  }
  return out;
}

export function solveAimOffset2D(basePose, yawNorm, pitchNorm, { maxYawRad = 0.8, maxPitchRad = 0.5 } = {}) {
  const base = toFlatPose(basePose, 'solveAimOffset2D(basePose)');
  if (base.length < 7) {
    throw new RangeError('solveAimOffset2D: basePose must contain at least 7 values');
  }
  const yaw = clamp(Number.isFinite(yawNorm) ? yawNorm : 0, -1, 1) * (Number.isFinite(maxYawRad) ? maxYawRad : 0.8);
  const pitchX = -clamp(Number.isFinite(pitchNorm) ? pitchNorm : 0, -1, 1) * (Number.isFinite(maxPitchRad) ? maxPitchRad : 0.5);

  const out = new Float64Array(7);
  const qBase = new Float64Array(4);
  const qOffset = new Float64Array(4);
  quatNormInto(base, 0, qBase, 0);
  makeYawPitchQuatInto(yaw, pitchX, qOffset, 0);
  quatMulInto(qBase, 0, qOffset, 0, out, 0);
  quatNormInto(out, 0, out, 0);
  out[4] = base[4];
  out[5] = base[5];
  out[6] = base[6];
  return out;
}

function measurePoseError(actual, interp) {
  let posErr = 0;
  let rotErr = 0;
  for (let o = 0; o < actual.length; o += 7) {
    const dp = Math.hypot(actual[o + 4] - interp[o + 4], actual[o + 5] - interp[o + 5], actual[o + 6] - interp[o + 6]);
    const dr = quatGeodesicAngle(actual, o, interp, o);
    if (dp > posErr) posErr = dp;
    if (dr > rotErr) rotErr = dr;
  }
  return { posErr, rotErr };
}

export function compressAnimClipKeyframes(frames, { posTol = 1e-3, rotTolRad = 2e-3 } = {}) {
  if (!Array.isArray(frames) || frames.length === 0) {
    return { keptIndices: [], frames: [], ratio: 0, maxPosErr: 0, maxRotErr: 0 };
  }
  const hasObjects = typeof frames[0] === 'object' && frames[0] !== null && !Array.isArray(frames[0]) && !ArrayBuffer.isView(frames[0]) && 'pose' in frames[0];
  const flats = frames.map((item, i) =>
    toFlatPose(hasObjects ? item.pose : item, `compressAnimClipKeyframes(frames[${i}])`)
  );
  const times = frames.map((item, i) =>
    hasObjects && Number.isFinite(item.time) ? Number(item.time) : i
  );
  const n = flats.length;
  const len = flats[0].length;
  for (let i = 1; i < n; i++) {
    if (flats[i].length !== len) {
      throw new RangeError('compressAnimClipKeyframes: all frames must share equal pose length');
    }
  }
  if (n <= 2) {
    const keptIndices = n === 1 ? [0] : [0, 1];
    return {
      keptIndices,
      frames: keptIndices.map((idx) => (hasObjects ? frames[idx] : copyNormPose(flats[idx]))),
      ratio: 1,
      maxPosErr: 0,
      maxRotErr: 0,
    };
  }

  const pTol = Math.max(0, Number.isFinite(posTol) ? posTol : 1e-3);
  const rTol = Math.max(0, Number.isFinite(rotTolRad) ? rotTolRad : 2e-3);
  const kept = new Uint8Array(n);
  kept[0] = 1;
  kept[n - 1] = 1;

  // Iterative Ramer-Douglas-Peucker decimation over SE(3) pose curves.
  const stack = [[0, n - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop();
    if (end - start <= 1) continue;
    const span = times[end] - times[start];
    let worstIdx = -1;
    let worstScore = 1;
    for (let i = start + 1; i < end; i++) {
      const t = span > EPS ? (times[i] - times[start]) / span : (i - start) / (end - start);
      const interp = crossFadePosesSE3(flats[start], flats[end], t);
      const { posErr, rotErr } = measurePoseError(flats[i], interp);
      const pScore = pTol > 0 ? posErr / pTol : (posErr > 0 ? Infinity : 0);
      const rScore = rTol > 0 ? rotErr / rTol : (rotErr > 0 ? Infinity : 0);
      const score = pScore > rScore ? pScore : rScore;
      if (score > worstScore) {
        worstScore = score;
        worstIdx = i;
      }
    }
    if (worstIdx !== -1) {
      kept[worstIdx] = 1;
      stack.push([start, worstIdx], [worstIdx, end]);
    }
  }

  const keptIndices = [];
  for (let i = 0; i < n; i++) {
    if (kept[i]) keptIndices.push(i);
  }

  let maxPosErr = 0;
  let maxRotErr = 0;
  for (let s = 0; s < keptIndices.length - 1; s++) {
    const a = keptIndices[s];
    const b = keptIndices[s + 1];
    const span = times[b] - times[a];
    for (let i = a + 1; i < b; i++) {
      const t = span > EPS ? (times[i] - times[a]) / span : (i - a) / (b - a);
      const interp = crossFadePosesSE3(flats[a], flats[b], t);
      const { posErr, rotErr } = measurePoseError(flats[i], interp);
      if (posErr > maxPosErr) maxPosErr = posErr;
      if (rotErr > maxRotErr) maxRotErr = rotErr;
    }
  }

  return {
    keptIndices,
    frames: keptIndices.map((idx) => (hasObjects ? frames[idx] : copyNormPose(flats[idx]))),
    ratio: n / keptIndices.length,
    maxPosErr,
    maxRotErr,
  };
}

export function createMotionMatcherIndex(clips) {
  if (!Array.isArray(clips) || clips.length === 0) {
    return { features: new Float64Array(0), refs: [], boneDim: 0, frameCount: 0, featureDim: 0 };
  }

  const rows = [];
  const refs = [];
  let boneDim = 0;
  let featureDim = 0;
  const logVec = new Float64Array(3);

  for (let clipIndex = 0; clipIndex < clips.length; clipIndex++) {
    const clip = clips[clipIndex];
    const frames = Array.isArray(clip) ? clip : (clip?.frames ?? clip?.poses ?? []);
    const customFeatures = !Array.isArray(clip) && Array.isArray(clip?.features) ? clip.features : null;
    const count = customFeatures ? customFeatures.length : frames.length;

    for (let frameIndex = 0; frameIndex < count; frameIndex++) {
      let feat;
      if (customFeatures) {
        const src = customFeatures[frameIndex];
        if (!src || typeof src.length !== 'number' || src.length === 0) {
          throw new RangeError(`createMotionMatcherIndex: invalid feature at clip ${clipIndex}, frame ${frameIndex}`);
        }
        feat = Float64Array.from(src);
        if (featureDim === 0) featureDim = feat.length;
        if (boneDim === 0) {
          const pose = frames[frameIndex];
          boneDim = pose && pose.length % 7 === 0 ? pose.length / 7 : feat.length;
        }
      } else {
        const pose = toFlatPose(frames[frameIndex], `createMotionMatcherIndex(clip ${clipIndex}, frame ${frameIndex})`);
        const bCount = pose.length / 7;
        if (boneDim === 0) boneDim = bCount;
        feat = new Float64Array(bCount * 6);
        for (let b = 0; b < bCount; b++) {
          const po = b * 7;
          const fo = b * 6;
          feat[fo] = pose[po + 4];
          feat[fo + 1] = pose[po + 5];
          feat[fo + 2] = pose[po + 6];
          so3LogInto(pose[po], pose[po + 1], pose[po + 2], pose[po + 3], logVec, 0);
          feat[fo + 3] = logVec[0];
          feat[fo + 4] = logVec[1];
          feat[fo + 5] = logVec[2];
        }
        if (featureDim === 0) featureDim = feat.length;
      }
      if (feat.length !== featureDim) {
        throw new RangeError(`createMotionMatcherIndex: inconsistent feature dim (${feat.length} vs ${featureDim})`);
      }
      rows.push(feat);
      refs.push({ clipIndex, frameIndex });
    }
  }

  const frameCount = rows.length;
  const features = new Float64Array(frameCount * featureDim);
  for (let i = 0; i < frameCount; i++) {
    features.set(rows[i], i * featureDim);
  }
  return { features, refs, boneDim, frameCount, featureDim };
}

export function queryMotionMatch(index, queryFeature, { weights = null } = {}) {
  if (!index || !index.features || !Array.isArray(index.refs) || index.frameCount === 0) {
    return { clipIndex: -1, frameIndex: -1, cost: Infinity, secondBestCost: Infinity };
  }
  const frameCount = index.frameCount;
  const featureDim = index.featureDim || (index.features.length / frameCount);
  if (!queryFeature || queryFeature.length !== featureDim) {
    throw new RangeError(`queryMotionMatch: expected queryFeature of length ${featureDim}`);
  }
  const feats = index.features;
  let bestIdx = 0;
  let bestCost = Infinity;
  let secondBestCost = Infinity;

  for (let i = 0; i < frameCount; i++) {
    const base = i * featureDim;
    let cost = 0;
    for (let d = 0; d < featureDim; d++) {
      const w = weights && d < weights.length ? Math.max(0, Number(weights[d]) || 0) : 1;
      const diff = feats[base + d] - queryFeature[d];
      cost += w * diff * diff;
    }
    if (cost < bestCost) {
      secondBestCost = bestCost;
      bestCost = cost;
      bestIdx = i;
    } else if (cost < secondBestCost) {
      secondBestCost = cost;
    }
  }
  const ref = index.refs[bestIdx];
  return {
    clipIndex: ref.clipIndex,
    frameIndex: ref.frameIndex,
    cost: bestCost,
    secondBestCost,
  };
}

export function blendLayeredSkeleton(basePose, layers) {
  const out = copyNormPose(toFlatPose(basePose, 'blendLayeredSkeleton(basePose)'));
  if (!Array.isArray(layers) || layers.length === 0) return out;
  const boneCount = out.length / 7;

  const ql = new Float64Array(4);
  const qr = new Float64Array(4);
  const qrInv = new Float64Array(4);
  const qDelta = new Float64Array(4);
  const logVec = new Float64Array(3);
  const qScaled = new Float64Array(4);

  for (let li = 0; li < layers.length; li++) {
    const layer = layers[li];
    if (!layer || !layer.pose) continue;
    const pose = toFlatPose(layer.pose, `blendLayeredSkeleton(layers[${li}].pose)`);
    if (pose.length !== out.length) {
      throw new RangeError(`blendLayeredSkeleton: layer[${li}] length mismatch (${pose.length} vs ${out.length})`);
    }
    const refPose = layer.refPose
      ? toFlatPose(layer.refPose, `blendLayeredSkeleton(layers[${li}].refPose)`)
      : null;
    if (refPose && refPose.length !== out.length) {
      throw new RangeError(`blendLayeredSkeleton: layer[${li}].refPose length mismatch`);
    }
    const mask = layer.mask ?? null;
    const isAdditive = layer.additive === true;
    const layerWeight = Number.isFinite(layer.weight) ? layer.weight : 1;

    for (let b = 0; b < boneCount; b++) {
      const m = mask ? clamp(Number(mask[b] ?? 0), 0, 1) : 1;
      const w = isAdditive ? layerWeight * m : clamp(layerWeight * m, 0, 1);
      if (w === 0) continue;
      const o = b * 7;
      quatNormInto(pose, o, ql, 0);
      if (isAdditive) {
        if (refPose) {
          quatNormInto(refPose, o, qr, 0);
        } else {
          qr[0] = 1; qr[1] = 0; qr[2] = 0; qr[3] = 0;
        }
        qrInv[0] = qr[0]; qrInv[1] = -qr[1]; qrInv[2] = -qr[2]; qrInv[3] = -qr[3];
        quatMulInto(qrInv, 0, ql, 0, qDelta, 0);
        so3LogInto(qDelta[0], qDelta[1], qDelta[2], qDelta[3], logVec, 0);
        so3ExpInto(logVec[0] * w, logVec[1] * w, logVec[2] * w, qScaled, 0);
        quatMulInto(out, o, qScaled, 0, out, o);
        quatNormInto(out, o, out, o);
        const rtx = refPose ? refPose[o + 4] : 0;
        const rty = refPose ? refPose[o + 5] : 0;
        const rtz = refPose ? refPose[o + 6] : 0;
        out[o + 4] += w * (pose[o + 4] - rtx);
        out[o + 5] += w * (pose[o + 5] - rty);
        out[o + 6] += w * (pose[o + 6] - rtz);
      } else {
        quatSlerpNormInto(out[o], out[o + 1], out[o + 2], out[o + 3], ql[0], ql[1], ql[2], ql[3], w, out, o);
        out[o + 4] += (pose[o + 4] - out[o + 4]) * w;
        out[o + 5] += (pose[o + 5] - out[o + 5]) * w;
        out[o + 6] += (pose[o + 6] - out[o + 6]) * w;
      }
    }
  }
  return out;
}
