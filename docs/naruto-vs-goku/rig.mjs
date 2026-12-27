// 16-joint fighter skeleton driven by VÆKTOR SE(3) exp/log screw geodesics & 2-bone IK.
import { compose, euler, screw, transformPoint, translate, twoBoneIK } from './se3.mjs';

export const HIP_H = 0.96;
export const THIGH = 0.44;
export const SHIN = 0.45;
export const UPPER_ARM = 0.28;
export const FORE_ARM = 0.26;

export const HIPS = 0, SPINE = 1, CHEST = 2, HEAD = 3;
export const ARM_L = 4, FORE_L = 5, HAND_L = 6;
export const ARM_R = 7, FORE_R = 8, HAND_R = 9;
export const THIGH_L = 10, SHIN_L = 11, FOOT_L = 12;
export const THIGH_R = 13, SHIN_R = 14, FOOT_R = 15;
export const NJ = 16;

export const PARENT = [-1, 0, 1, 2, 2, 4, 5, 2, 7, 8, 0, 10, 11, 0, 13, 14];

const REST = [
  [0, 0, 0],
  [0, 0.1, 0],
  [0, 0.2, 0],
  [0, 0.3, 0],
  [0, 0.22, -0.22],
  [0, -UPPER_ARM, 0],
  [0, -FORE_ARM, 0],
  [0, 0.22, 0.22],
  [0, -UPPER_ARM, 0],
  [0, -FORE_ARM, 0],
  [0, -0.05, -0.11],
  [0, -THIGH, 0],
  [0, -SHIN, 0],
  [0, -0.05, 0.11],
  [0, -THIGH, 0],
  [0, -SHIN, 0],
];

export const POSE_SIZE = NJ * 7 + 6;

export function compile(s) {
  const o = new Float64Array(POSE_SIZE);
  const put = (j, rotation) => {
    const rest = REST[j];
    o.set(compose(translate(rest[0], rest[1], rest[2]), rotation), j * 7);
  };
  put(HIPS, compose(translate(0, HIP_H + s.y, 0), euler(s.roll, s.yaw, -s.lean)));
  put(SPINE, euler(s.spine[0], s.spine[1], s.spine[2]));
  put(CHEST, euler(s.chest[0], s.chest[1], s.chest[2]));
  put(HEAD, euler(s.head[0], s.head[1], s.head[2]));
  put(ARM_L, euler(s.armL[0], s.armL[1], s.armL[2]));
  put(FORE_L, euler(0, 0, s.foreL));
  put(HAND_L, euler(0, 0, 0));
  put(ARM_R, euler(s.armR[0], s.armR[1], s.armR[2]));
  put(FORE_R, euler(0, 0, s.foreR));
  put(HAND_R, euler(0, 0, 0));
  for (const j of [THIGH_L, SHIN_L, FOOT_L, THIGH_R, SHIN_R, FOOT_R]) put(j, euler(0, 0, 0));
  o.set(s.footL, NJ * 7);
  o.set(s.footR, NJ * 7 + 3);
  return o;
}

const slice = (src, j) => src.slice(j * 7, j * 7 + 7);

export function blend(a, b, u, out) {
  for (let j = 0; j < NJ; j++) {
    const p = screw(slice(a, j), slice(b, j), u);
    for (let k = 0; k < 7; k++) out[j * 7 + k] = p[k];
  }
  for (let k = NJ * 7; k < POSE_SIZE; k++) out[k] = a[k] + (b[k] - a[k]) * u;
  return out;
}

export function solve(pose, out) {
  const local = (j) => pose.subarray(j * 7, j * 7 + 7);
  const set = (j, q, p) => {
    const o = j * 7;
    out[o] = q[0]; out[o + 1] = q[1]; out[o + 2] = q[2]; out[o + 3] = q[3];
    out[o + 4] = p[0]; out[o + 5] = p[1]; out[o + 6] = p[2];
  };
  const hips = local(HIPS);
  set(HIPS, hips, [hips[4], hips[5], hips[6]]);
  for (let j = 1; j <= HAND_R; j++) {
    const w = compose(out.subarray(PARENT[j] * 7, PARENT[j] * 7 + 7), local(j));
    set(j, w, [w[4], w[5], w[6]]);
  }
  for (const [thigh, shin, foot, side] of [
    [THIGH_L, SHIN_L, FOOT_L, -1],
    [THIGH_R, SHIN_R, FOOT_R, 1],
  ]) {
    const root = transformPoint(hips, REST[thigh]);
    const tgt = [pose[NJ * 7 + (side < 0 ? 0 : 3)], pose[NJ * 7 + (side < 0 ? 1 : 4)], pose[NJ * 7 + (side < 0 ? 2 : 5)]];
    const ik = twoBoneIK(root, tgt, THIGH, SHIN, [1, 0.6, side * 0.35]);
    set(thigh, ik.q1, root);
    set(shin, ik.q2, ik.mid);
    set(foot, [1, 0, 0, 0], ik.end);
  }
  return out;
}
