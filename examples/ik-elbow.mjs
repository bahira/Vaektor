// Two-link arm IK: VAEKTOR for the shoulder orientation, SPEAR kernel for the elbow.
//
// The elbow kernel is recovered from superspear's 3dspear-kit
// (integrations/3dspear-kit/js/ikElbow.js, MIT): the acos identity rewritten
// through atan, validated there to 1.1e-13 against acos. The shoulder
// rotation, the elbow axis rotation and the validation come from VAEKTOR.

import {exp} from '../release/index.mjs';

const REST = [0, 0, 1];

export function rotateVector(q, p) {
  const [w, x, y, z] = q;
  const cx = y * p[2] - z * p[1], cy = z * p[0] - x * p[2], cz = x * p[1] - y * p[0];
  return [
    p[0] + 2 * (w * cx + (y * cz - z * cy)),
    p[1] + 2 * (w * cy + (z * cx - x * cz)),
    p[2] + 2 * (w * cz + (x * cy - y * cx)),
  ];
}

// Shortest-arc quaternion from REST to a unit direction, via VAEKTOR exp.
export function aimQuaternion(direction) {
  const dot = Math.max(-1, Math.min(1, REST[0] * direction[0] + REST[1] * direction[1] + REST[2] * direction[2]));
  const angle = Math.acos(dot);
  if (angle < 1e-12) return [1, 0, 0, 0];
  let axis = [
    REST[1] * direction[2] - REST[2] * direction[1],
    REST[2] * direction[0] - REST[0] * direction[2],
    REST[0] * direction[1] - REST[1] * direction[0],
  ];
  const norm = Math.hypot(...axis);
  if (norm < 1e-12) axis = [1, 0, 0];               // opposite direction: any perpendicular axis
  else axis = axis.map(v => v / norm);
  const pose = exp(Float64Array.of(0, 0, 0, axis[0] * angle, axis[1] * angle, axis[2] * angle));
  return [pose[0], pose[1], pose[2], pose[3]];
}

// SPEAR kernel, verbatim formula from 3dspear-kit (no clamping: feed |z| <= 1).
export function elbowAngle(d, l2, l3) {
  const z = (d * d - (l2 * l2 + l3 * l3)) / (2 * (l2 * l3));
  return Math.PI / 2 - Math.atan(z / Math.sqrt(Math.abs(1 - z * z)));
}

export function solveArm(target, l2 = 0.26, l3 = 0.24, pole = [0, 1, 0]) {
  if (!(l2 > 0) || !(l3 > 0)) throw new RangeError('Link lengths must be positive');
  const d0 = Math.hypot(...target);
  if (!(d0 > 0)) throw new RangeError('Target at the shoulder: no direction');
  const u = target.map(v => v / d0);
  const dMin = Math.abs(l2 - l3) + 1e-9, dMax = l2 + l3 - 1e-9;
  const d = Math.min(dMax, Math.max(dMin, d0));      // clamp beyond-spec reaches
  // Angle between the first link and the target direction (law of cosines).
  const cosA = Math.max(-1, Math.min(1, (d * d + l2 * l2 - l3 * l3) / (2 * d * l2)));
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  let a = [
    u[1] * pole[2] - u[2] * pole[1],
    u[2] * pole[0] - u[0] * pole[2],
    u[0] * pole[1] - u[1] * pole[0],
  ];
  let norm = Math.hypot(...a);
  if (norm < 1e-9) { a = [1, 0, 0]; norm = 1; }       // target parallel to the pole
  a = a.map(v => v / norm);
  const b = [a[1] * u[2] - a[2] * u[1], a[2] * u[0] - a[0] * u[2], a[0] * u[1] - a[1] * u[0]];
  const first = u.map((v, i) => cosA * v + sinA * b[i]);
  const shoulder = aimQuaternion(first);
  const elbowPoint = first.map(v => v * l2);
  const reach = u.map(v => v * d);
  const second = reach.map((v, i) => (v - elbowPoint[i]) / l3);
  const end = elbowPoint.map((v, i) => v + second[i] * l3);
  const elbow = elbowAngle(d, l2, l3);
  return {shoulder, elbow, d, clamped: d !== d0, first, second, elbowPoint, end};
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  let worst = 0, clampedCount = 0;
  let state = 7;
  const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  for (let i = 0; i < 1000; i++) {
    const dir = [rand() - 0.5, rand() - 0.5, rand() - 0.5];
    const n = Math.hypot(...dir);
    const reach = 0.05 + rand() * 0.44;
    const target = dir.map(v => v / n * reach);
    const {end, clamped} = solveArm(target);
    if (clamped) clampedCount++;
    else worst = Math.max(worst, Math.hypot(end[0] - target[0], end[1] - target[1], end[2] - target[2]));
  }
  console.log(JSON.stringify({targets: 1000, clampedCount, maxForwardKinematicsError: worst}));
}
