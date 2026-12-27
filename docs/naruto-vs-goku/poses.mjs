// Key poses and animation clips compiled via vaektor.wasm SE(3) exp().
import { compile } from './rig.mjs';

const base = {
  y: -0.05, lean: 4, yaw: 30, roll: 0,
  spine: [0, 5, 0], chest: [0, 8, 0], head: [0, -22, -4],
  armL: [10, 0, 55], foreL: 95, armR: [-15, 0, 30], foreR: 120,
  footL: [0.24, 0, -0.16], footR: [-0.22, 0, 0.18],
};
const mk = (o) => ({ ...base, ...o });

const COMMON = {
  idleA: base,
  idleB: mk({ y: -0.1, lean: 7, foreL: 100, foreR: 124 }),
  walkA: mk({ lean: 10, footL: [0.38, 0, -0.16], footR: [-0.36, 0.05, 0.18] }),
  walkB: mk({ lean: 10, footL: [-0.36, 0.05, -0.16], footR: [0.38, 0, 0.18] }),
  crouch: mk({
    y: -0.42, lean: 14, spine: [0, 5, -5], footL: [0.26, 0, -0.18], footR: [-0.2, 0, 0.2],
    armL: [10, 0, 50], foreL: 100, armR: [-15, 0, 30], foreR: 120,
  }),
  jumpUp: mk({
    y: 0, lean: 4, yaw: 25, footL: [0.12, 0.38, -0.12], footR: [-0.12, 0.22, 0.14],
    armL: [30, 0, 40], foreL: 60, armR: [-30, 0, 20], foreR: 70,
  }),
  jumpFall: mk({
    y: 0, lean: 2, yaw: 25, footL: [0.2, 0.2, -0.12], footR: [-0.05, 0.1, 0.14],
    armL: [50, 0, 60], foreL: 30, armR: [-50, 0, 50], foreR: 30,
  }),
  land: mk({ y: -0.28, lean: 16 }),
  dashF: mk({
    y: -0.16, lean: 36, yaw: 15, head: [0, -10, -25], armL: [0, 0, -35], foreL: 25, armR: [0, 0, -45], foreR: 25,
    footL: [0.46, 0, -0.14], footR: [-0.46, 0.04, 0.16],
  }),
  dashB: mk({ y: 0, lean: -12, head: [0, -35, 5], footL: [0.24, 0.14, -0.14], footR: [-0.12, 0.1, 0.16] }),
  block: mk({
    y: -0.1, lean: -4, yaw: 20, head: [0, -30, -10], armL: [5, 20, 45], foreL: 75, armR: [-5, 20, 42], foreR: 75,
  }),
  blockLow: mk({
    y: -0.42, lean: 6, yaw: 20, head: [0, -30, -10], armL: [10, 28, 55], foreL: 85, armR: [-10, 28, 52], foreR: 85,
    footL: [0.26, 0, -0.18], footR: [-0.2, 0, 0.2],
  }),
  hitHigh: mk({
    y: -0.04, lean: -24, head: [0, -25, 28], armL: [30, 0, 25], foreL: 45, armR: [-35, 0, 5], foreR: 50,
    footL: [0.2, 0, -0.16], footR: [-0.3, 0, 0.18],
  }),
  hitLow: mk({
    y: -0.16, lean: 34, spine: [0, 0, -10], head: [0, -30, -20], armL: [10, 0, 40], foreL: 60, armR: [-10, 0, 40], foreR: 60,
  }),
  launch: mk({
    y: 0.05, lean: -72, yaw: 20, head: [0, -10, 25], armL: [60, 0, 50], foreL: 20, armR: [-60, 0, 40], foreR: 20,
    footL: [0.42, 0.5, -0.14], footR: [0.3, 0.72, 0.16],
  }),
  down: mk({
    y: -0.8, lean: -86, yaw: 10, head: [0, 0, 10], spine: [0, 0, 0], chest: [0, 0, 0],
    armL: [40, 0, -60], foreL: 90, armR: [-40, 0, -60], foreR: 90, footL: [0.82, 0.08, -0.14], footR: [0.86, 0.08, 0.14],
  }),
  getup: mk({ y: -0.5, lean: 22, footL: [0.2, 0, -0.18], footR: [-0.1, 0, 0.2], armL: [10, 0, 30], foreL: 40, armR: [-15, 0, 20], foreR: 30 }),
  charge: mk({
    y: -0.16, lean: 4, yaw: 20, head: [0, -25, -8], armL: [28, 0, 8], foreL: 100, armR: [-28, 0, 8], foreR: 100,
    footL: [0.3, 0, -0.24], footR: [-0.3, 0, 0.24],
  }),
  charge2: mk({
    y: -0.21, lean: 6, yaw: 20, head: [0, -25, -8], armL: [32, 0, 10], foreL: 104, armR: [-32, 0, 10], foreR: 104,
    footL: [0.3, 0, -0.24], footR: [-0.3, 0, 0.24],
  }),
  transform: mk({
    y: -0.12, lean: -12, yaw: 20, head: [0, -5, 25], armL: [60, 0, 95], foreL: 45, armR: [-60, 0, 95], foreR: 45,
    footL: [0.34, 0, -0.28], footR: [-0.34, 0, 0.28],
  }),
  jab1: mk({
    y: -0.1, lean: 12, yaw: 5, chest: [0, -32, 0], head: [0, 22, -4], armR: [0, 0, 90], foreR: 4, armL: [10, 0, 35], foreL: 125,
    footL: [0.36, 0, -0.16], footR: [-0.24, 0, 0.18],
  }),
  hook2: mk({
    y: -0.09, lean: 8, yaw: 25, chest: [0, 35, 0], head: [0, -55, -4], armL: [90, 25, 85], foreL: 90, armR: [-15, 0, 25], foreR: 125,
    footL: [0.3, 0, -0.16], footR: [-0.2, 0, 0.18],
  }),
  kickWind: mk({ y: -0.04, lean: -6, footR: [-0.08, 0.22, 0.18], armL: [20, 0, 40], foreL: 90 }),
  kick3: mk({
    y: 0, lean: -22, yaw: 15, head: [0, -20, 15], footR: [0.62, 1.3, 0.08], footL: [0, 0, -0.1],
    armL: [30, 0, 20], foreL: 60, armR: [-30, 0, -30], foreR: 30,
  }),
  heavy: mk({
    y: 0, lean: -16, yaw: 15, head: [0, -22, 10], footR: [0.85, 0.9, 0.05], footL: [0, 0, -0.1],
    armL: [30, 0, 10], foreL: 50, armR: [-30, 0, -35], foreR: 30,
  }),
  cL: mk({ y: -0.38, lean: 8, yaw: 10, footR: [0.62, 0.12, 0.06], footL: [0.1, 0, -0.16] }),
  cH: mk({ y: -0.25, lean: -6, yaw: -10, head: [0, -20, 10], armR: [0, 0, 150], foreR: 35, armL: [10, 0, 30], foreL: 120 }),
  airKick: mk({
    y: 0, lean: -14, yaw: 20, footR: [0.62, 0.28, 0.06], footL: [-0.12, 0.4, -0.12],
    armL: [30, 0, 30], foreL: 80, armR: [-30, 0, -20], foreR: 40,
  }),
  dive: mk({
    y: 0, lean: 28, yaw: 20, footR: [0.55, -0.02, 0.05], footL: [-0.3, 0.3, -0.12],
    armL: [40, 0, -30], foreL: 20, armR: [-40, 0, -30], foreR: 20,
  }),
};

const NARUTO = {
  ...COMMON,
  rasenCharge: mk({
    y: -0.14, lean: 14, yaw: 35, chest: [0, 10, 0], head: [0, -45, -4], armR: [-15, 0, -35], foreR: 70, armL: [15, 0, 25], foreL: 95,
  }),
  rasenThrust: mk({
    y: -0.16, lean: 26, yaw: 0, chest: [0, -30, 0], head: [0, 25, -10], armR: [0, 0, 86], foreR: 2, armL: [10, 0, -20], foreL: 40,
    footL: [0.48, 0, -0.16], footR: [-0.38, 0, 0.18],
  }),
  seal: mk({
    y: -0.08, lean: 4, yaw: 10, head: [0, -12, -8], armL: [15, 35, 48], foreL: 105, armR: [-15, 35, 48], foreR: 105,
  }),
  throwUp: mk({
    y: -0.04, lean: -6, yaw: 20, head: [0, -20, 12], armR: [0, 0, 172], foreR: 12, armL: [10, 0, 40], foreL: 90,
  }),
  throwFwd: mk({
    y: -0.12, lean: 28, yaw: 0, chest: [0, -25, 0], head: [0, 20, -12], armR: [0, 0, 62], foreR: 5, armL: [10, 0, -25], foreL: 30,
    footL: [0.42, 0, -0.16], footR: [-0.26, 0, 0.18],
  }),
  win: mk({ y: -0.03, lean: -4, yaw: 30, head: [0, -30, 10], armR: [0, 0, 170], foreR: 12, armL: [20, 0, 10], foreL: 100 }),
};

const GOKU = {
  ...COMMON,
  kick3: mk({
    y: 0, lean: -18, yaw: 20, head: [0, -22, 12], footR: [0.7, 1.15, 0.2], footL: [0, 0, -0.1],
    armL: [30, 0, 20], foreL: 60, armR: [-30, 0, -30], foreR: 30,
  }),
  smashUp: mk({
    y: -0.02, lean: -8, yaw: 15, head: [0, -20, 12], armL: [0, 0, 165], foreL: 30, armR: [0, 0, 165], foreR: 30,
  }),
  smash: mk({
    y: -0.14, lean: 26, yaw: 15, head: [0, -30, -15], armL: [0, 0, 48], foreL: 25, armR: [0, 0, 48], foreR: 25,
    footL: [0.34, 0, -0.18], footR: [-0.24, 0, 0.2],
  }),
  kameCharge: mk({
    y: -0.14, lean: 10, yaw: 5, chest: [0, -45, 0], head: [0, 35, -4], armR: [-20, -10, -25], foreR: 75, armL: [15, -55, 25], foreL: 85,
    footL: [0.3, 0, -0.2], footR: [-0.3, 0, 0.22],
  }),
  kameFire: mk({
    y: -0.14, lean: 16, yaw: 12, chest: [0, -8, 0], head: [0, -8, -6], armL: [0, 14, 84], foreL: 6, armR: [0, 14, 84], foreR: 6,
    footL: [0.4, 0, -0.2], footR: [-0.34, 0, 0.22],
  }),
  vanish: mk({
    y: -0.04, lean: 0, yaw: 25, head: [0, -30, 0], armR: [-10, 25, 128], foreR: 125, armL: [10, 0, 20], foreL: 100,
  }),
  win: mk({ y: -0.03, lean: -4, yaw: 30, head: [0, -30, 10], armR: [-20, 0, 165], foreR: 20, armL: [25, 0, 15], foreL: 105 }),
};

const COMMON_CLIPS = {
  idle: { loop: true, keys: [[0, 'idleA'], [32, 'idleB'], [64, 'idleA']] },
  walkF: { loop: true, keys: [[0, 'walkA'], [13, 'walkB'], [26, 'walkA']] },
  walkB: { loop: true, keys: [[0, 'walkA'], [13, 'walkB'], [26, 'walkA']] },
  crouch: { keys: [[0, 'crouch']] },
  jump: { keys: [[0, 'jumpUp'], [18, 'jumpFall']] },
  land: { keys: [[0, 'land']] },
  dashF: { keys: [[0, 'dashF']] },
  dashB: { keys: [[0, 'dashB']] },
  block: { keys: [[0, 'block']] },
  blockLow: { keys: [[0, 'blockLow']] },
  hitHigh: { keys: [[0, 'hitHigh'], [3, 'hitHigh']] },
  hitLow: { keys: [[0, 'hitLow'], [3, 'hitLow']] },
  launch: { keys: [[0, 'launch']] },
  down: { keys: [[0, 'down']] },
  getup: { keys: [[0, 'down'], [10, 'getup'], [22, 'idleA']] },
  charge: { loop: true, keys: [[0, 'charge'], [20, 'charge2'], [40, 'charge']] },
  transform: { keys: [[0, 'charge'], [12, 'transform'], [50, 'transform']] },
  win: { keys: [[0, 'idleA'], [18, 'win']] },
  L1: { keys: [[0, 'idleA'], [4, 'jab1'], [10, 'jab1'], [18, 'idleA']] },
  L2: { keys: [[0, 'idleA'], [5, 'hook2'], [11, 'hook2'], [22, 'idleA']] },
  L3: { keys: [[0, 'kickWind'], [7, 'kick3'], [14, 'kick3'], [28, 'idleA']] },
  cL: { keys: [[0, 'crouch'], [4, 'cL'], [10, 'cL'], [20, 'crouch']] },
  cH: { keys: [[0, 'crouch'], [6, 'cH'], [13, 'cH'], [28, 'idleA']] },
  airL: { keys: [[0, 'airKick']] },
  airH: { keys: [[0, 'dive']] },
};

const CLIPS = {
  naruto: {
    ...COMMON_CLIPS,
    H: { keys: [[0, 'kickWind'], [9, 'heavy'], [16, 'heavy'], [32, 'idleA']] },
    sp1: { keys: [[0, 'idleA'], [6, 'rasenCharge'], [17, 'rasenCharge'], [21, 'rasenThrust'], [40, 'rasenThrust'], [52, 'idleA']] },
    sp2: { keys: [[0, 'seal'], [20, 'seal'], [30, 'idleA']] },
    ult: { keys: [[0, 'idleA'], [8, 'throwUp'], [32, 'throwUp'], [37, 'throwFwd'], [52, 'throwFwd'], [70, 'idleA']] },
  },
  goku: {
    ...COMMON_CLIPS,
    H: { keys: [[0, 'smashUp'], [12, 'smashUp'], [15, 'smash'], [22, 'smash'], [36, 'idleA']] },
    sp1: { keys: [[0, 'idleA'], [8, 'kameCharge'], [18, 'kameCharge'], [22, 'kameFire'], [42, 'kameFire'], [58, 'idleA']] },
    sp2: { keys: [[0, 'vanish'], [11, 'vanish'], [14, 'kick3'], [24, 'kick3'], [42, 'idleA']] },
    ult: { keys: [[0, 'idleA'], [10, 'kameCharge'], [46, 'kameCharge'], [50, 'kameFire'], [86, 'kameFire'], [100, 'idleA']] },
  },
};

const SPECS = { naruto: NARUTO, goku: GOKU };
const COMPILED = { naruto: {}, goku: {} };

export function compilePoses() {
  for (const c of ['naruto', 'goku']) {
    for (const [k, s] of Object.entries(SPECS[c])) COMPILED[c][k] = compile(s);
  }
}

export const clipOf = (c, name) => CLIPS[c][name] ?? CLIPS[c].idle;
export const poseOf = (c, name) => COMPILED[c][name] ?? COMPILED[c].idleA;

const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

export function sampleClip(c, clip, f, out, blend) {
  const keys = clip.keys;
  const last = keys[keys.length - 1][0];
  const ff = clip.loop ? ((f % last) + last) % last : Math.min(f, last);
  let i = 0;
  for (let k = 0; k < keys.length; k++) if (keys[k][0] <= ff) i = k;
  if (i >= keys.length - 1) {
    out.set(poseOf(c, keys[i][1]));
    return out;
  }
  const [f0, a] = keys[i];
  const [f1, b] = keys[i + 1];
  blend(poseOf(c, a), poseOf(c, b), ease((ff - f0) / (f1 - f0)), out);
  return out;
}
