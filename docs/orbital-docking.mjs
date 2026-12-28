// VÆKTOR Orbital Docking — Photorealistic Zero-Three.js Raw WebGL2 Showcase.
// Combines FOUR core VÆKTOR synergies in real time on vaektor.wasm:
//   1. Exact 6x6 left Jacobian inverse (vaektor_se3_jacobian_inv) Gauss-Newton docking controller
//   2. S^3 geodesic quaternion filter healing violent solar-storm IMU spikes
//   3. Canonical theta=pi antipodal flip invariance (q == -q double cover)
//   4. Live VKP1 twist-delta zigzag varint telemetry compression & replay
// Rendering: Cook-Torrance GGX PBR, procedural micro-normals (hull seams, gold Kapton MLI,
// sapphire PV cells, brushed titanium), Earth-from-LEO Rayleigh atmosphere, 4x MSAA HDR Bloom.

import { createVaektor } from './vaektor-se3.js';
import {
  createGL2,
  createOrbitCamera,
  createPostFX,
  createBackdrop,
  createPlanetMesh,
  createInstancedMesh,
  createLineBatch,
  geoChamferBox,
  geoCylinder,
  geoTorusRing,
  geoThrusterNozzle,
  geoDishAntenna,
  geoSphere,
} from './vaektor-gl2.mjs';
import { mountPortalReturnButton } from './engine/portal-bridge.mjs';

const params = new URLSearchParams(window.location.search);
const portal = mountPortalReturnButton({
  gameId: 'orbital-docking',
  defaultReturn: 'arcade.html',
  label: '← Arcade',
  position: 'bottom-left',
});
let dockReported = false;
const qaTimeRaw = params.get('t');
const qaLockedTime = qaTimeRaw !== null && Number.isFinite(parseFloat(qaTimeRaw)) ? parseFloat(qaTimeRaw) : null;
const initialMode = params.get('mode') || 'normal';
if (params.get('hud') === '0' || params.get('preview') === '1') {
  document.body.classList.add('hud-hidden', 'hud-qa-hidden');
}
const hudEl = document.querySelector('.hud');
const btnHudToggle = document.getElementById('btnHudToggle');
const btnInfo = document.getElementById('btnInfo');
btnHudToggle?.addEventListener('click', () => {
  const hidden = document.body.classList.toggle('hud-hidden');
  btnHudToggle.setAttribute('aria-pressed', hidden ? 'true' : 'false');
});
btnInfo?.addEventListener('click', () => {
  const open = hudEl?.classList.toggle('telemetry-open') ?? false;
  btnInfo.setAttribute('aria-expanded', open ? 'true' : 'false');
});

const vk = await createVaektor('./vaektor.wasm');
const glCanvas = document.getElementById('glCanvas');
const { gl, resize } = createGL2(glCanvas, { preserveDrawingBuffer: qaLockedTime !== null });
const cam = createOrbitCamera(glCanvas, {
  yaw: 0.54,
  pitch: 0.21,
  dist: 12.6,
  target: [0.35, 0.1, -0.45],
  fov: 0.62,
});

const postFX = createPostFX(gl, {
  threshold: 0.96,
  knee: 0.38,
  bloomTight: 0.42,
  bloomWide: 0.24,
  exposure: 1.02,
  vignette: 0.28,
  ca: 0.0014,
});

const sunDirRaw = [0.76, 0.56, 0.34];
const sunLen = Math.hypot(sunDirRaw[0], sunDirRaw[1], sunDirRaw[2]);
const SUN_DIR = [sunDirRaw[0] / sunLen, sunDirRaw[1] / sunLen, sunDirRaw[2] / sunLen];

const backdrop = createBackdrop(gl, {
  hdr: true,
  top: [0.001, 0.002, 0.005],
  mid: [0.002, 0.005, 0.012],
  glow: [0.008, 0.025, 0.055],
  glowPos: [0.55, 0.12],
  sunPos: [0.88, 0.80],
  sunGlow: [0.62, 0.56, 0.48],
  stars: 1.05,
  nebula: 0.35,
});

const planet = createPlanetMesh(gl);
const PLANET_CENTER = [1.4, -20.6, -12.8];
const PLANET_RADIUS = 18.2;

const pbrBase = {
  colored: true,
  hdr: true,
  envMode: 0,
  fogCol: [0.002, 0.004, 0.012],
  fogDensity: 0.006,
  keyDir: SUN_DIR,
  sunCol: [3.2, 3.04, 2.76],
  fillDir: [-0.35, -0.82, -0.35],
  fillCol: [0.34, 0.58, 0.96],
};

// Multi-material high-detail CAD spacecraft & ISS-grade orbital station meshes
const hullCylMesh = createInstancedMesh(gl, geoCylinder(0.54, 0.54, 1.0, 32), 24, {
  ...pbrBase, detailMode: 1, metalness: 0.24, roughness: 0.38,
});
const taperMesh = createInstancedMesh(gl, geoCylinder(0.32, 0.54, 0.92, 32), 16, {
  ...pbrBase, detailMode: 1, metalness: 0.28, roughness: 0.34,
});
const mliMesh = createInstancedMesh(gl, geoCylinder(0.57, 0.57, 0.48, 28), 16, {
  ...pbrBase, detailMode: 3, metalness: 0.96, roughness: 0.24,
});
const trussMesh = createInstancedMesh(gl, geoCylinder(0.085, 0.085, 1.0, 16), 32, {
  ...pbrBase, detailMode: 0, metalness: 0.88, roughness: 0.24,
});
const solarMesh = createInstancedMesh(gl, geoChamferBox(1.88, 0.62, 0.036, 0.012), 16, {
  ...pbrBase, detailMode: 2, metalness: 0.62, roughness: 0.14,
});
const collarMesh = createInstancedMesh(gl, geoTorusRing(0.92, 0.105, 44, 16), 16, {
  ...pbrBase, detailMode: 0, metalness: 0.92, roughness: 0.19,
});
const nozzleMesh = createInstancedMesh(gl, geoThrusterNozzle(0.14, 0.30, 0.42, 24), 8, {
  ...pbrBase, detailMode: 0, metalness: 0.90, roughness: 0.30,
});
const dishMesh = createInstancedMesh(gl, geoDishAntenna(0.48, 0.16, 24), 8, {
  ...pbrBase, detailMode: 1, metalness: 0.78, roughness: 0.24,
});
const glowMesh = createInstancedMesh(gl, geoSphere(1.0, 18, 24), 16, {
  ...pbrBase, detailMode: 5,
});

const allMeshes = [hullCylMesh, taperMesh, mliMesh, trussMesh, solarMesh, collarMesh, nozzleMesh, dishMesh, glowMesh];
const lines = createLineBatch(gl, 4096);

// ---------------------------------------------------------------------------
// Quaternion & SE(3) Pose Helpers [qw, qx, qy, qz, tx, ty, tz]
// ---------------------------------------------------------------------------
function qmul(a, b) {
  return [
    a[0]*b[0] - a[1]*b[1] - a[2]*b[2] - a[3]*b[3],
    a[0]*b[1] + a[1]*b[0] + a[2]*b[3] - a[3]*b[2],
    a[0]*b[2] - a[1]*b[3] + a[2]*b[0] + a[3]*b[1],
    a[0]*b[3] + a[1]*b[2] - a[2]*b[1] + a[3]*b[0],
  ];
}
function qnorm(q) {
  const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0]/n, q[1]/n, q[2]/n, q[3]/n];
}
function qrot(q, v) {
  const w = q[0], x = q[1], y = q[2], z = q[3];
  const tx = 2 * (y*v[2] - z*v[1]);
  const ty = 2 * (z*v[0] - x*v[2]);
  const tz = 2 * (x*v[1] - y*v[0]);
  return [v[0] + w*tx + (y*tz - z*ty), v[1] + w*ty + (z*tx - x*tz), v[2] + w*tz + (x*ty - y*tx)];
}
function poseInv(p) {
  const iq = [p[0], -p[1], -p[2], -p[3]];
  const rt = qrot(iq, [p[4], p[5], p[6]]);
  return [iq[0], iq[1], iq[2], iq[3], -rt[0], -rt[1], -rt[2]];
}
function poseCompose(a, b) {
  const q = qnorm(qmul(a, b));
  const rt = qrot(a, [b[4], b[5], b[6]]);
  return [q[0], q[1], q[2], q[3], a[4]+rt[0], a[5]+rt[1], a[6]+rt[2]];
}
function angleDeg(a, b) {
  const d = Math.min(1, Math.abs(a[0]*b[0] + a[1]*b[1] + a[2]*b[2] + a[3]*b[3]));
  return (2 * Math.acos(d) * 180) / Math.PI;
}

// ---------------------------------------------------------------------------
// Live VKP1 Pose-Delta Codec (twist quantization + zigzag varint byte count)
// ---------------------------------------------------------------------------
const STEP_POS = 1e-3;
const STEP_ROT = 1e-4;
function zigzag(n) { return n >= 0 ? n * 2 : (-n * 2 - 1); }
function varintBytes(v) {
  let b = 1, x = Math.abs(Math.floor(v));
  while (x >= 128) { x = Math.floor(x / 128); b++; }
  return b;
}

const MAX_HISTORY = 140;
const poseHistory = [];
let prevQ = [0, 0, 0, 0, 0, 0];
let vkp1Bytes = 17;
let rawBytes = 0;

function recordPoseForVkp1(pose) {
  poseHistory.push(pose.slice());
  if (poseHistory.length > MAX_HISTORY) {
    poseHistory.shift();
    vkp1Bytes = 17;
    rawBytes = poseHistory.length * 56;
    prevQ = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < poseHistory.length; i++) {
      const tw = vk.log(poseHistory[i]) || [0,0,0,0,0,0];
      for (let k = 0; k < 6; k++) {
        const q = Math.round(tw[k] / (k < 3 ? STEP_POS : STEP_ROT));
        const d = i === 0 ? q : q - prevQ[k];
        prevQ[k] = q;
        vkp1Bytes += varintBytes(zigzag(d));
      }
    }
  } else {
    const tw = vk.log(pose) || [0,0,0,0,0,0];
    for (let k = 0; k < 6; k++) {
      const q = Math.round(tw[k] / (k < 3 ? STEP_POS : STEP_ROT));
      const d = poseHistory.length === 1 ? q : q - prevQ[k];
      prevQ[k] = q;
      vkp1Bytes += varintBytes(zigzag(d));
    }
    rawBytes = poseHistory.length * 56;
  }
}

// ---------------------------------------------------------------------------
// Simulation State: Station, Ship, S^3 IMU Filter, Deterministic PRNG
// ---------------------------------------------------------------------------
let rngState = 20261226;
function rand() {
  rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0;
  return rngState / 4294967296;
}
function gauss() {
  return Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
}

let shipPose = vk.exp([-4.4, 1.8, 1.5], [0.75, -0.95, 0.65]) || [1,0,0,0,-4.4,1.8,1.5];
let targetFlipQ = [1, 0, 0, 0];
let solarStorm = initialMode === 'storm';
let replayMode = false;
let replayIdx = 0;

let filtQ = [shipPose[0], shipPose[1], shipPose[2], shipPose[3]];
let filtOmega = [0, 0, 0];
let rawImuQ = filtQ.slice();
let spikesHealed = 0;
let rawErrSum = 0, filtErrSum = 0, errSamples = 0;
let lastJacErr = 0;
let lastDistM = 0;
let lastAngleD = 0;
let lastBranch = 'DOUBLE-ANGLE';
let lastThrust = 0;
let sampleTick = 0;

const Jmat = new Float64Array(36);
const JiMat = new Float64Array(36);

function jacIdentityErr(J, Ji) {
  let maxE = 0;
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      let s = 0;
      for (let k = 0; k < 6; k++) s += J[r*6 + k] * Ji[k*6 + c];
      const e = Math.abs(s - (r === c ? 1 : 0));
      if (e > maxE) maxE = e;
    }
  }
  return maxE;
}

function getStationTargetPose(t) {
  const baseQ = vk.exp([0, 0, 0], [0.08 * Math.sin(t * 0.4), 0.14 * Math.sin(t * 0.28), t * 0.22]);
  const q = qnorm(qmul(baseQ.slice(0, 4), targetFlipQ));
  return [q[0], q[1], q[2], q[3], 2.2, 0.15 * Math.sin(t * 0.7), 0.0];
}

function resetDock() {
  shipPose = vk.exp([-4.4, 1.85, 1.4], [0.82, -0.92, 0.62]);
  filtQ = shipPose.slice(0, 4);
  filtOmega = [0, 0, 0];
  poseHistory.length = 0;
  vkp1Bytes = 17; rawBytes = 0;
  spikesHealed = 0; rawErrSum = 0; filtErrSum = 0; errSamples = 0;
  replayMode = false;
  document.getElementById('replayBtn')?.classList.remove('active');
}

function flipTargetPi() {
  targetFlipQ = qnorm(qmul(targetFlipQ, [0, 0, 1, 0]));
  shipPose = [-shipPose[0], -shipPose[1], -shipPose[2], -shipPose[3], shipPose[4], shipPose[5], shipPose[6]];
}

function stepPhysics(t, dt) {
  const target = getStationTargetPose(t);
  const rel = poseCompose(poseInv(shipPose), target);
  const xi = vk.log(rel) || [0,0,0,0,0,0];
  const rotErr = Math.hypot(xi[3], xi[4], xi[5]);
  lastDistM = Math.hypot(target[4] - shipPose[4], target[5] - shipPose[5], target[6] - shipPose[6]);
  lastAngleD = (rotErr * 180) / Math.PI;
  lastBranch = rotErr < 1e-2 ? 'S1 TAYLOR' : (Math.abs(rotErr - Math.PI) < 0.08 ? 'θ=π CANONICAL' : 'DOUBLE-ANGLE');

  const J = vk.jacobian(xi.slice(0, 3), xi.slice(3, 6), Jmat);
  const Ji = vk.jacobianInverse(xi.slice(0, 3), xi.slice(3, 6), JiMat);
  if (J && Ji) {
    lastJacErr = jacIdentityErr(J, Ji);
    const gain = Math.min(1.65, 0.85 + 0.65 * Math.min(1, lastDistM));
    const u = [0,0,0,0,0,0];
    for (let r = 0; r < 6; r++) {
      let s = 0;
      for (let c = 0; c < 6; c++) s += Ji[r*6 + c] * xi[c];
      u[r] = Math.max(-2.6, Math.min(2.6, s * gain));
    }
    const stepPose = vk.exp([u[0]*dt, u[1]*dt, u[2]*dt], [u[3]*dt, u[4]*dt, u[5]*dt]);
    if (stepPose) {
      shipPose = poseCompose(shipPose, stepPose);
      lastThrust = Math.min(1, (Math.hypot(u[0], u[1], u[2]) + 0.6 * Math.hypot(u[3], u[4], u[5])) * 0.45);
    }
  } else {
    lastBranch = '2π GUARD';
  }

  sampleTick++;
  const isSpike = solarStorm ? (sampleTick % 7 === 0) : (sampleTick % 36 === 0);
  const sig = isSpike ? (solarStorm ? 1.15 : 0.85) : (solarStorm ? 0.065 : 0.025);
  const nPose = vk.exp([0,0,0], [gauss()*sig, gauss()*sig, gauss()*sig]);
  rawImuQ = qnorm(qmul(shipPose.slice(0, 4), nPose.slice(0, 4)));

  let meas = rawImuQ.slice();
  if (filtQ[0]*meas[0] + filtQ[1]*meas[1] + filtQ[2]*meas[2] + filtQ[3]*meas[3] < 0) {
    meas = [-meas[0], -meas[1], -meas[2], -meas[3]];
  }
  const qPredPose = vk.exp([0,0,0], [filtOmega[0]*dt, filtOmega[1]*dt, filtOmega[2]*dt]);
  const qPred = qnorm(qmul(filtQ, qPredPose.slice(0, 4)));
  const qErr = qmul([qPred[0], -qPred[1], -qPred[2], -qPred[3]], meas);
  const eTw = vk.log([qErr[0], qErr[1], qErr[2], qErr[3], 0, 0, 0]) || [0,0,0,0,0,0];
  const eMag = Math.hypot(eTw[3], eTw[4], eTw[5]);
  if (eMag > 0.35) {
    filtQ = qPred;
    spikesHealed++;
  } else {
    const corr = vk.exp([0,0,0], [0.42*eTw[3], 0.42*eTw[4], 0.42*eTw[5]]);
    filtQ = qnorm(qmul(qPred, corr.slice(0, 4)));
    filtOmega = [
      filtOmega[0] + 0.14 * eTw[3] / Math.max(0.008, dt),
      filtOmega[1] + 0.14 * eTw[4] / Math.max(0.008, dt),
      filtOmega[2] + 0.14 * eTw[5] / Math.max(0.008, dt),
    ];
  }

  const rE = angleDeg(shipPose, rawImuQ);
  const fE = angleDeg(shipPose, filtQ);
  rawErrSum += rE * rE;
  filtErrSum += fE * fE;
  errSamples++;

  if (sampleTick % 2 === 0 && !replayMode) recordPoseForVkp1(shipPose);
  return target;
}

// ---------------------------------------------------------------------------
// High-Detail Multi-Material Instanced Assembly
// ---------------------------------------------------------------------------
function pushInst(mesh, idx, q, pos, scale, rgb, emis = 0) {
  const d = mesh.data;
  const o = idx * 12;
  d[o] = q[1]; d[o+1] = q[2]; d[o+2] = q[3]; d[o+3] = q[0];
  d[o+4] = pos[0]; d[o+5] = pos[1]; d[o+6] = pos[2]; d[o+7] = scale;
  d[o+8] = rgb[0]; d[o+9] = rgb[1]; d[o+10] = rgb[2]; d[o+11] = emis;
}

function localPos(q, base, off) {
  const r = qrot(q, off);
  return [base[0] + r[0], base[1] + r[1], base[2] + r[2]];
}

function drawWireCubeLocal(pose, hx, hy, hz, col, alpha) {
  const corners = [
    [-hx,-hy,-hz],[hx,-hy,-hz],[hx,hy,-hz],[-hx,hy,-hz],
    [-hx,-hy,hz],[hx,-hy,hz],[hx,hy,hz],[-hx,hy,hz],
  ].map((c) => {
    const r = qrot(pose, c);
    return [pose[4]+r[0], pose[5]+r[1], pose[6]+r[2]];
  });
  const edges = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
  for (const [a, b] of edges) {
    lines.seg(corners[a][0], corners[a][1], corners[a][2], corners[b][0], corners[b][1], corners[b][2], col[0], col[1], col[2], alpha);
  }
}

const Q_ROT_X90 = [Math.SQRT1_2, Math.SQRT1_2, 0, 0];
const Q_ROT_Y90 = [Math.SQRT1_2, 0, Math.SQRT1_2, 0];

function renderScene(t, target) {
  let renderPose = shipPose;
  if (replayMode && poseHistory.length > 0) {
    replayIdx = (replayIdx + 1) % poseHistory.length;
    renderPose = poseHistory[replayIdx];
  }
  const shipQ = [renderPose[0], renderPose[1], renderPose[2], renderPose[3]];
  const shipP = [renderPose[4], renderPose[5], renderPose[6]];
  const tgtQ = [target[0], target[1], target[2], target[3]];
  const tgtP = [target[4], target[5], target[6]];

  let hi = 0, tai = 0, mi = 0, tri = 0, si = 0, ci = 0, ni = 0, di = 0, gi = 0;

  // ==================== ORBITAL STATION (ISS / Interstellar Node) ====================
  // Outer machined titanium CBM docking ring + glowing cyan alignment inner ring
  pushInst(collarMesh, ci++, tgtQ, tgtP, 1.32, [0.76, 0.80, 0.86], 0.0);
  pushInst(collarMesh, ci++, tgtQ, localPos(tgtQ, tgtP, [0, 0, -0.14]), 0.86, [0.18, 0.90, 1.0], 1.15);

  // Pressurized white thermal-coated adapter + main cylindrical core + gold MLI service collar
  pushInst(taperMesh, tai++, tgtQ, localPos(tgtQ, tgtP, [0, 0, -0.58]), 1.35, [0.88, 0.90, 0.92], 0.0);
  pushInst(hullCylMesh, hi++, tgtQ, localPos(tgtQ, tgtP, [0, 0, -1.65]), 1.55, [0.86, 0.88, 0.90], 0.0);
  pushInst(mliMesh, mi++, tgtQ, localPos(tgtQ, tgtP, [0, 0, -2.55]), 1.48, [1.0, 0.72, 0.22], 0.0);
  pushInst(collarMesh, ci++, tgtQ, localPos(tgtQ, tgtP, [0, 0, -1.05]), 0.98, [0.46, 0.50, 0.56], 0.0);

  // Radial pressurized laboratory modules along ±X and ±Y
  const qX = qnorm(qmul(tgtQ, Q_ROT_Y90));
  const qY = qnorm(qmul(tgtQ, Q_ROT_X90));
  pushInst(hullCylMesh, hi++, qX, localPos(tgtQ, tgtP, [1.45, 0, -1.65]), 1.05, [0.86, 0.88, 0.91], 0.0);
  pushInst(hullCylMesh, hi++, qX, localPos(tgtQ, tgtP, [-1.45, 0, -1.65]), 1.05, [0.86, 0.88, 0.91], 0.0);
  pushInst(hullCylMesh, hi++, qY, localPos(tgtQ, tgtP, [0, 1.35, -1.65]), 0.95, [0.84, 0.86, 0.90], 0.0);
  pushInst(hullCylMesh, hi++, qY, localPos(tgtQ, tgtP, [0, -1.35, -1.65]), 0.95, [0.84, 0.86, 0.90], 0.0);

  // Continuous integrated titanium backbone booms connecting hub to ALL 4 solar wings (0 floating parts!)
  pushInst(trussMesh, tri++, qX, localPos(tgtQ, tgtP, [2.38, 0, -1.65]), 1.35, [0.44, 0.48, 0.54], 0.0);
  pushInst(trussMesh, tri++, qX, localPos(tgtQ, tgtP, [-2.38, 0, -1.65]), 1.35, [0.44, 0.48, 0.54], 0.0);
  pushInst(trussMesh, tri++, qY, localPos(tgtQ, tgtP, [2.95, 0.0, -1.65]), 2.55, [0.44, 0.48, 0.54], 0.0);
  pushInst(trussMesh, tri++, qY, localPos(tgtQ, tgtP, [-2.95, 0.0, -1.65]), 2.55, [0.44, 0.48, 0.54], 0.0);
  pushInst(solarMesh, si++, tgtQ, localPos(tgtQ, tgtP, [2.95, 1.05, -1.65]), 0.96, [0.10, 0.24, 0.58], 0.0);
  pushInst(solarMesh, si++, tgtQ, localPos(tgtQ, tgtP, [2.95, -1.05, -1.65]), 0.96, [0.10, 0.24, 0.58], 0.0);
  pushInst(solarMesh, si++, tgtQ, localPos(tgtQ, tgtP, [-2.95, 1.05, -1.65]), 0.96, [0.10, 0.24, 0.58], 0.0);
  pushInst(solarMesh, si++, tgtQ, localPos(tgtQ, tgtP, [-2.95, -1.05, -1.65]), 0.96, [0.10, 0.24, 0.58], 0.0);

  // Station Ku-band parabolic comms dish mounted on stalk
  pushInst(trussMesh, tri++, qY, localPos(tgtQ, tgtP, [0.82, 1.05, -1.05]), 0.85, [0.48, 0.52, 0.58], 0.0);
  const qDish = qnorm(qmul(tgtQ, [0.92, -0.32, 0.22, 0.0]));
  pushInst(dishMesh, di++, qDish, localPos(tgtQ, tgtP, [0.82, 1.48, -1.05]), 0.92, [0.88, 0.90, 0.94], 0.0);

  // Navigation strobes on station docking ring
  const beaconPos = localPos(tgtQ, tgtP, [0, 1.28, 0.05]);
  const strobe = 0.5 + 0.5 * Math.sin(t * 4.5);
  pushInst(glowMesh, gi++, tgtQ, beaconPos, 0.075, [0.22, 0.95, 1.0], 1.15 + strobe * 0.7);
  pushInst(glowMesh, gi++, tgtQ, localPos(tgtQ, tgtP, [0, -1.28, 0.05]), 0.075, [1.0, 0.25, 0.16], 1.05);

  // ==================== AUTONOMOUS CHASER SPACECRAFT ====================
  // Tapered crew/cargo capsule nose + pressurized cylindrical cabin + gold MLI service trunk
  pushInst(taperMesh, tai++, shipQ, localPos(shipQ, shipP, [0, 0, 0.48]), 0.98, [0.92, 0.93, 0.95], 0.0);
  pushInst(hullCylMesh, hi++, shipQ, localPos(shipQ, shipP, [0, 0, -0.22]), 0.96, [0.90, 0.92, 0.94], 0.0);
  pushInst(mliMesh, mi++, shipQ, localPos(shipQ, shipP, [0, 0, -0.78]), 0.92, [1.0, 0.72, 0.22], 0.0);
  // Emerald forward docking collar
  pushInst(collarMesh, ci++, shipQ, localPos(shipQ, shipP, [0, 0, 0.92]), 0.40, [0.24, 1.0, 0.72], 0.85);
  // Chaser continuous dark-titanium solar booms & sapphire solar wings
  const scX = qnorm(qmul(shipQ, Q_ROT_Y90));
  pushInst(trussMesh, tri++, scX, localPos(shipQ, shipP, [-0.88, 0, -0.45]), 0.88, [0.36, 0.40, 0.46], 0.0);
  pushInst(trussMesh, tri++, scX, localPos(shipQ, shipP, [0.88, 0, -0.45]), 0.88, [0.36, 0.40, 0.46], 0.0);
  pushInst(solarMesh, si++, shipQ, localPos(shipQ, shipP, [-1.52, 0, -0.45]), 0.72, [0.10, 0.24, 0.58], 0.0);
  pushInst(solarMesh, si++, shipQ, localPos(shipQ, shipP, [1.52, 0, -0.45]), 0.72, [0.10, 0.24, 0.58], 0.0);
  // Parabolic aft rocket bell nozzle + incandescent plasma plume core
  pushInst(nozzleMesh, ni++, shipQ, localPos(shipQ, shipP, [0, 0, -1.16]), 0.92, [0.32, 0.34, 0.38], 0.0);
  const thrPos = localPos(shipQ, shipP, [0, 0, -1.42]);
  if (lastThrust > 0.04) {
    pushInst(glowMesh, gi++, shipQ, thrPos, 0.16 + lastThrust * 0.16, [1.0, 0.48, 0.12], 1.45 + lastThrust * 1.1);
    pushInst(glowMesh, gi++, shipQ, localPos(shipQ, shipP, [0, 0, -1.68 - lastThrust * 0.3]), 0.11 + lastThrust * 0.14, [0.45, 0.78, 1.0], 1.1);
  }

  // Dynamic inverse-square PBR point lights illuminating both spacecraft & station!
  const thrusterIntensity = 2.8 + lastThrust * 5.2;
  const beaconIntensity = 4.6;
  const thrusterColor = [thrusterIntensity * 1.0, thrusterIntensity * 0.46, thrusterIntensity * 0.12];
  const beaconColor = [beaconIntensity * 0.22, beaconIntensity * 0.85, beaconIntensity * 1.0];
  for (const m of allMeshes) {
    m.setPointLight(thrPos, thrusterColor);
    m.setPointLight2(tgtP, beaconColor);
  }

  // --- Wireframes: Raw Corrupted IMU Ghost + Docking Laser + Geodesic Path + RCS Plumes ---
  lines.clear();
  const ghostPose = [rawImuQ[0], rawImuQ[1], rawImuQ[2], rawImuQ[3], shipP[0], shipP[1], shipP[2]];
  drawWireCubeLocal(ghostPose, 0.82, 0.65, 1.05, [1.0, 0.24, 0.38], solarStorm ? 0.85 : 0.55);
  const fwdS = qrot(shipQ, [0, 0, 0.96]);
  lines.seg(shipP[0]+fwdS[0], shipP[1]+fwdS[1], shipP[2]+fwdS[2], tgtP[0], tgtP[1], tgtP[2], 0.18, 1.0, 0.74, 0.62);
  for (let i = 1; i < poseHistory.length; i++) {
    const a = poseHistory[i - 1], b = poseHistory[i];
    const al = (i / poseHistory.length) * 0.58;
    lines.seg(a[4], a[5], a[6], b[4], b[5], b[6], 0.22, 0.80, 1.0, al);
  }
  const ringR = [2.2, 3.8];
  for (let rIdx = 0; rIdx < ringR.length; rIdx++) {
    const rr = ringR[rIdx];
    for (let i = 0; i < 64; i++) {
      const a0 = (i / 64) * Math.PI * 2, a1 = ((i + 1) / 64) * Math.PI * 2;
      const p0 = qrot(tgtQ, [Math.cos(a0)*rr, Math.sin(a0)*rr, 0]);
      const p1 = qrot(tgtQ, [Math.cos(a1)*rr, Math.sin(a1)*rr, 0]);
      lines.seg(tgtP[0]+p0[0], tgtP[1]+p0[1], tgtP[2]+p0[2], tgtP[0]+p1[0], tgtP[1]+p1[1], tgtP[2]+p1[2], 0.20, 0.78, 1.0, rIdx === 0 ? 0.24 : 0.10);
    }
  }
  if (lastThrust > 0.08) {
    const back = qrot(shipQ, [0, 0, -1.0]);
    for (let i = 0; i < 8; i++) {
      const j = Math.sin(t * 32 + i * 2.4) * 0.16;
      const len = 0.75 + lastThrust * 1.4;
      lines.seg(
        shipP[0]+back[0]*1.32, shipP[1]+back[1]*1.32, shipP[2]+back[2]*1.32,
        shipP[0]+back[0]*(1.32+len)+j, shipP[1]+back[1]*(1.32+len)-j*0.65, shipP[2]+back[2]*(1.32+len),
        1.0, 0.56, 0.18, 0.65
      );
    }
  }

  hullCylMesh.upload(hi);
  taperMesh.upload(tai);
  mliMesh.upload(mi);
  trussMesh.upload(tri);
  solarMesh.upload(si);
  collarMesh.upload(ci);
  nozzleMesh.upload(ni);
  dishMesh.upload(di);
  glowMesh.upload(gi);

  // Full 4× MSAA Linear HDR Pass -> Bloom -> ACES Filmic Tonemap
  postFX.begin(glCanvas.width, glCanvas.height);
  backdrop.draw(t);
  planet.draw(cam, t, PLANET_CENTER, PLANET_RADIUS, SUN_DIR);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  hullCylMesh.draw(hi, cam, t);
  taperMesh.draw(tai, cam, t);
  mliMesh.draw(mi, cam, t);
  trussMesh.draw(tri, cam, t);
  solarMesh.draw(si, cam, t);
  collarMesh.draw(ci, cam, t);
  nozzleMesh.draw(ni, cam, t);
  dishMesh.draw(di, cam, t);
  glowMesh.draw(gi, cam, t);
  lines.draw(cam, true);
  postFX.end();
}

// UI wiring
const telDist = document.getElementById('telDist');
const telJacErr = document.getElementById('telJacErr');
const telHealed = document.getElementById('telHealed');
const telRms = document.getElementById('telRms');
const telRatio = document.getElementById('telRatio');
const telCodec = document.getElementById('telCodec');
const stormBtn = document.getElementById('stormBtn');
const replayBtn = document.getElementById('replayBtn');

if (solarStorm && stormBtn) stormBtn.classList.add('alert');

document.getElementById('flipBtn')?.addEventListener('click', flipTargetPi);
stormBtn?.addEventListener('click', () => {
  solarStorm = !solarStorm;
  stormBtn.classList.toggle('alert', solarStorm);
});
replayBtn?.addEventListener('click', () => {
  replayMode = !replayMode;
  replayIdx = 0;
  replayBtn.classList.toggle('active', replayMode);
});
document.getElementById('resetBtn')?.addEventListener('click', () => {
  dockReported = false;
  resetDock();
});

let elapsed = 0;
let lastPerf = performance.now();
let lastHud = 0;

if (qaLockedTime !== null) {
  const steps = Math.max(20, Math.round(qaLockedTime / 0.02));
  for (let i = 0; i < steps; i++) {
    elapsed += 0.02;
    stepPhysics(elapsed, 0.02);
  }
}

function tick() {
  requestAnimationFrame(tick);
  if (document.hidden && qaLockedTime === null) { lastPerf = performance.now(); return; }
  const now = performance.now();
  const dt = Math.min(0.04, Math.max(0.008, (now - lastPerf) / 1000));
  lastPerf = now;

  let target;
  if (qaLockedTime !== null) {
    target = getStationTargetPose(elapsed);
  } else {
    elapsed += dt;
    target = stepPhysics(elapsed, dt);
    if (lastDistM < 0.08 && lastAngleD < 1.5 && !replayMode) {
      if (!dockReported) {
        dockReported = true;
        const ratio = vkp1Bytes > 0 ? rawBytes / vkp1Bytes : 1;
        portal.emit({
          type: 'complete',
          score: Math.max(100, Math.round(ratio * 40 + spikesHealed * 5)),
          label: 'Orbital Docking Lock',
        });
      }
      if (Math.floor(elapsed * 2) % 6 === 0) resetDock();
    }
  }

  const aspect = resize();
  cam.update(aspect, dt, qaLockedTime === null ? 0.09 : 0);
  renderScene(elapsed, target);

  if (now - lastHud > 120) {
    lastHud = now;
    if (telDist) telDist.textContent = `${lastDistM.toFixed(2)} m · ${lastAngleD.toFixed(1)}°`;
    if (telJacErr) telJacErr.textContent = `‖J·J⁻¹−I‖ = ${lastJacErr.toExponential(1)} (${lastBranch})`;
    if (telHealed) telHealed.textContent = `${spikesHealed} spikes`;
    const rawRms = errSamples ? Math.sqrt(rawErrSum / errSamples) : 0;
    const filtRms = errSamples ? Math.sqrt(filtErrSum / errSamples) : 0;
    if (telRms) telRms.textContent = `RAW ${rawRms.toFixed(1)}° → ${filtRms.toFixed(1)}°`;
    const ratio = vkp1Bytes > 0 ? rawBytes / vkp1Bytes : 1;
    if (telRatio) telRatio.textContent = `${ratio.toFixed(1)}× VKP1`;
    if (telCodec) telCodec.textContent = `${vkp1Bytes} B / ${rawBytes} B`;
  }
}
tick();

window.__docking = {
  get backend() { return vk.backend; },
  get jacobianErr() { return lastJacErr; },
  get distM() { return lastDistM; },
  get spikesHealed() { return spikesHealed; },
  get vkp1Ratio() { return vkp1Bytes > 0 ? rawBytes / vkp1Bytes : 1; },
  get rawRmsDeg() { return errSamples ? Math.sqrt(rawErrSum / errSamples) : 0; },
  get filtRmsDeg() { return errSamples ? Math.sqrt(filtErrSum / errSamples) : 0; },
  get branch() { return lastBranch; },
  get hdr() { return postFX.isHDR; },
  get msaa() { return postFX.samples; },
  flipTargetPi,
  resetDock,
  setStorm: (v) => { solarStorm = Boolean(v); },
};
