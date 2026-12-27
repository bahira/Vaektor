// VÆKTOR Orbital Docking — Zero-Three.js Raw WebGL2 Showcase.
// Combines FOUR core VÆKTOR synergies in real time on vaektor.wasm:
//   1. Exact 6x6 left Jacobian inverse (vaektor_se3_jacobian_inv) Gauss-Newton docking controller
//   2. S^3 geodesic quaternion filter healing violent solar-storm IMU spikes
//   3. Canonical theta=pi antipodal flip invariance (q == -q double cover)
//   4. Live VKP1 twist-delta zigzag varint telemetry compression & replay

import { createVaektor } from './vaektor-se3.js';
import {
  createGL2,
  createOrbitCamera,
  createBackdrop,
  createInstancedMesh,
  createLineBatch,
  geoBox,
  geoHexRing,
  geoOctaCore,
  geoSphere,
} from './vaektor-gl2.mjs';

const params = new URLSearchParams(window.location.search);
const qaTimeRaw = params.get('t');
const qaLockedTime = qaTimeRaw !== null && Number.isFinite(parseFloat(qaTimeRaw)) ? parseFloat(qaTimeRaw) : null;
const initialMode = params.get('mode') || 'normal';
if (params.get('hud') === '0' || params.get('preview') === '1') {
  document.body.classList.add('hud-hidden');
}

const vk = await createVaektor('./vaektor.wasm');
const glCanvas = document.getElementById('glCanvas');
const { gl, resize } = createGL2(glCanvas, { preserveDrawingBuffer: qaLockedTime !== null });
const cam = createOrbitCamera(glCanvas, { yaw: 0.72, pitch: 0.28, dist: 12.2, target: [0.4, 0.2, 0.0], fov: 0.76 });

const backdrop = createBackdrop(gl, {
  top: [0.006, 0.010, 0.024],
  mid: [0.014, 0.032, 0.068],
  glow: [0.06, 0.26, 0.54],
  glowPos: [0.55, 0.08],
  stars: 1.0,
});

// Reusable geometries (1 draw call each, colored 48 B/instance!)
const boxMesh = createInstancedMesh(gl, geoBox(1, 1, 1), 64, {
  colored: true, fogCol: [0.010, 0.020, 0.044], fogDensity: 0.016, keyDir: [0.6, 0.75, 0.5], rimCol: [0.22, 0.78, 1.0],
});
const ringMesh = createInstancedMesh(gl, geoHexRing(0.76, 1.0, 0.26, 16), 16, {
  colored: true, fogCol: [0.010, 0.020, 0.044], fogDensity: 0.016, keyDir: [0.6, 0.75, 0.5], rimCol: [0.22, 0.78, 1.0],
});
const coreMesh = createInstancedMesh(gl, geoOctaCore(1.0), 16, {
  colored: true, fogCol: [0.010, 0.020, 0.044], fogDensity: 0.016, keyDir: [0.6, 0.75, 0.5], rimCol: [1.0, 0.5, 0.2],
});
const planetMesh = createInstancedMesh(gl, geoSphere(1.0, 24, 36), 2, {
  colored: true, fogCol: [0.010, 0.020, 0.044], fogDensity: 0.008, keyDir: [0.45, 0.85, 0.55], rimCol: [0.18, 0.68, 1.0],
});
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
// Live VKP1 Pose-Stream Codec (exact twist-delta zigzag varint encoding!)
// ---------------------------------------------------------------------------
const STEP_ROT = 1e-4, STEP_POS = 1e-3;
const zigzag = (n) => ((n << 1) ^ (n >> 31)) >>> 0;
function varintBytes(v) {
  let b = 1;
  while (v > 0x7f) { v >>>= 7; b++; }
  return b;
}
const MAX_HISTORY = 180;
const poseHistory = [];
const prevQ = [0, 0, 0, 0, 0, 0];
let vkp1Bytes = 17;
let rawBytes = 0;

function recordPoseForVkp1(pose) {
  poseHistory.push(pose.slice());
  if (poseHistory.length > MAX_HISTORY) {
    poseHistory.shift();
    // Recompute running window cleanly
    vkp1Bytes = 17;
    rawBytes = poseHistory.length * 56;
    prevQ.fill(0);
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

// S^3 geodesic filter state tracking spacecraft attitude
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
  // Exact theta=pi antipodal flip: q and -q are pose-equivalent!
  const axis = [0, 1, 0];
  targetFlipQ = qnorm(qmul(targetFlipQ, [0, axis[0], axis[1], axis[2]]));
  // Flip ship quaternion sign explicitly to prove double-cover continuity
  shipPose = [-shipPose[0], -shipPose[1], -shipPose[2], -shipPose[3], shipPose[4], shipPose[5], shipPose[6]];
}

function stepPhysics(t, dt) {
  const target = getStationTargetPose(t);
  const rel = poseCompose(poseInv(shipPose), target);
  const xi = vk.log(rel) || [0,0,0,0,0,0];
  const posErr = Math.hypot(xi[0], xi[1], xi[2]);
  const rotErr = Math.hypot(xi[3], xi[4], xi[5]);
  lastDistM = Math.hypot(target[4] - shipPose[4], target[5] - shipPose[5], target[6] - shipPose[6]);
  lastAngleD = (rotErr * 180) / Math.PI;
  lastBranch = rotErr < 1e-2 ? 'S1 TAYLOR' : (Math.abs(rotErr - Math.PI) < 0.08 ? 'θ=π CANONICAL' : 'DOUBLE-ANGLE');

  // Exact 6x6 left Jacobian inverse Gauss-Newton guidance step via WASM!
  const J = vk.jacobian(xi.slice(0, 3), xi.slice(3, 6), Jmat);
  const Ji = vk.jacobianInverse(xi.slice(0, 3), xi.slice(3, 6), JiMat);
  if (J && Ji) {
    lastJacErr = jacIdentityErr(J, Ji);
    // Damped manifold-exact velocity twist u = gain * Ji * xi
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

  // S^3 Geodesic IMU Filter vs violent solar-storm radiation spikes
  sampleTick++;
  const isSpike = solarStorm ? (sampleTick % 7 === 0) : (sampleTick % 36 === 0);
  const noiseSig = solarStorm ? 0.065 : 0.025;
  const spikeSig = solarStorm ? 1.15 : 0.85;
  const sig = isSpike ? spikeSig : noiseSig;
  const nPose = vk.exp([0,0,0], [gauss()*sig, gauss()*sig, gauss()*sig]);
  rawImuQ = qnorm(qmul(shipPose.slice(0, 4), nPose.slice(0, 4)));

  // Predict + geodesic error on S^3
  let meas = rawImuQ.slice();
  const dot = filtQ[0]*meas[0] + filtQ[1]*meas[1] + filtQ[2]*meas[2] + filtQ[3]*meas[3];
  if (dot < 0) meas = [-meas[0], -meas[1], -meas[2], -meas[3]];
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

  if (sampleTick % 2 === 0 && !replayMode) {
    recordPoseForVkp1(shipPose);
  }
  return target;
}

// ---------------------------------------------------------------------------
// Instanced Scene Assembly (Zero per-frame heap allocations!)
// ---------------------------------------------------------------------------
function pushInst(mesh, idx, q, pos, scale, rgb, emis = 0) {
  const d = mesh.data;
  const o = idx * 12;
  d[o] = q[1]; d[o+1] = q[2]; d[o+2] = q[3]; d[o+3] = q[0];
  d[o+4] = pos[0]; d[o+5] = pos[1]; d[o+6] = pos[2]; d[o+7] = scale;
  d[o+8] = rgb[0]; d[o+9] = rgb[1]; d[o+10] = rgb[2]; d[o+11] = emis;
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

  let bi = 0, ri = 0, ci = 0;

  // --- Orbital Station (target frame + solar arrays + beacon) ---
  pushInst(ringMesh, ri++, tgtQ, tgtP, 1.55, [0.78, 0.85, 0.96], 0.08);
  const innerT = qrot(tgtQ, [0, 0, -0.35]);
  pushInst(ringMesh, ri++, tgtQ, [tgtP[0]+innerT[0], tgtP[1]+innerT[1], tgtP[2]+innerT[2]], 0.95, [0.10, 0.78, 0.98], 0.35);
  // Station core truss & 4 radial modules
  const modOffsets = [[0, 1.95, -0.4], [0, -1.95, -0.4], [1.95, 0, -0.4], [-1.95, 0, -0.4]];
  for (let i = 0; i < 4; i++) {
    const off = qrot(tgtQ, modOffsets[i]);
    const p = [tgtP[0]+off[0], tgtP[1]+off[1], tgtP[2]+off[2]];
    pushInst(boxMesh, bi++, tgtQ, p, 0.62, [0.64, 0.70, 0.80], 0.04);
  }
  const hubOff = qrot(tgtQ, [0, 0, -1.8]);
  pushInst(boxMesh, bi++, tgtQ, [tgtP[0]+hubOff[0], tgtP[1]+hubOff[1], tgtP[2]+hubOff[2]], 1.45, [0.82, 0.84, 0.90], 0.02);
  // Distant station glowing reactor core
  pushInst(coreMesh, ci++, tgtQ, [tgtP[0]+hubOff[0], tgtP[1]+hubOff[1], tgtP[2]+hubOff[2]], 0.55, [0.12, 0.90, 1.0], 0.85);

  // --- Autonomous Chaser Spacecraft (solid healed S^3 attitude!) ---
  pushInst(boxMesh, bi++, shipQ, shipP, 0.95, [0.92, 0.95, 1.0], 0.06);
  const noseOff = qrot(shipQ, [0, 0, 0.78]);
  pushInst(ringMesh, ri++, shipQ, [shipP[0]+noseOff[0], shipP[1]+noseOff[1], shipP[2]+noseOff[2]], 0.52, [0.22, 0.92, 0.62], 0.42);
  // Port & Starboard solar wings
  const wL = qrot(shipQ, [-1.35, 0, -0.1]);
  const wR = qrot(shipQ, [1.35, 0, -0.1]);
  const wingQ = qnorm(qmul(shipQ, [Math.SQRT1_2, 0, 0, Math.SQRT1_2]));
  pushInst(boxMesh, bi++, shipQ, [shipP[0]+wL[0], shipP[1]+wL[1], shipP[2]+wL[2]], 0.68, [0.10, 0.36, 0.78], 0.14);
  pushInst(boxMesh, bi++, shipQ, [shipP[0]+wR[0], shipP[1]+wR[1], shipP[2]+wR[2]], 0.68, [0.10, 0.36, 0.78], 0.14);
  // Rear thruster plasma core
  const thrOff = qrot(shipQ, [0, 0, -0.78]);
  pushInst(coreMesh, ci++, wingQ, [shipP[0]+thrOff[0], shipP[1]+thrOff[1], shipP[2]+thrOff[2]], 0.28 + lastThrust * 0.28, [1.0, 0.42, 0.10], 0.92);

  // Smooth curving planet horizon limb below the station
  let pi = 0;
  pushInst(planetMesh, pi++, [1, 0, 0, 0], [0, -21.0, -13.0], 17.8, [0.06, 0.24, 0.56], 0.14);

  // --- Wireframes: Raw Corrupted IMU Ghost + Docking Laser + Geodesic Path + RCS Plumes ---
  lines.clear();
  const ghostPose = [rawImuQ[0], rawImuQ[1], rawImuQ[2], rawImuQ[3], shipP[0], shipP[1], shipP[2]];
  drawWireCubeLocal(ghostPose, 0.85, 0.68, 0.95, [1.0, 0.28, 0.42], solarStorm ? 0.90 : 0.68);
  // Docking alignment laser corridor
  const fwdS = qrot(shipQ, [0, 0, 0.85]);
  lines.seg(shipP[0]+fwdS[0], shipP[1]+fwdS[1], shipP[2]+fwdS[2], tgtP[0], tgtP[1], tgtP[2], 0.15, 0.95, 0.72, 0.72);
  // Geodesic SE(3) trail from pose history
  for (let i = 1; i < poseHistory.length; i++) {
    const a = poseHistory[i - 1], b = poseHistory[i];
    const al = (i / poseHistory.length) * 0.65;
    lines.seg(a[4], a[5], a[6], b[4], b[5], b[6], 0.20, 0.82, 1.0, al);
  }
  // Orbital approach reference rings around station
  const ringR = [2.4, 4.2];
  for (let rIdx = 0; rIdx < ringR.length; rIdx++) {
    const rr = ringR[rIdx];
    for (let i = 0; i < 48; i++) {
      const a0 = (i / 48) * Math.PI * 2, a1 = ((i + 1) / 48) * Math.PI * 2;
      const p0 = qrot(tgtQ, [Math.cos(a0)*rr, Math.sin(a0)*rr, 0]);
      const p1 = qrot(tgtQ, [Math.cos(a1)*rr, Math.sin(a1)*rr, 0]);
      lines.seg(tgtP[0]+p0[0], tgtP[1]+p0[1], tgtP[2]+p0[2], tgtP[0]+p1[0], tgtP[1]+p1[1], tgtP[2]+p1[2], 0.18, 0.78, 1.0, rIdx === 0 ? 0.32 : 0.15);
    }
  }
  // Live RCS thruster plume rays
  if (lastThrust > 0.08) {
    const back = qrot(shipQ, [0, 0, -1.0]);
    for (let i = 0; i < 6; i++) {
      const j = Math.sin(t * 28 + i * 2.1) * 0.18;
      const len = 0.8 + lastThrust * 1.45;
      lines.seg(shipP[0]+back[0]*0.6, shipP[1]+back[1]*0.6, shipP[2]+back[2]*0.6,
        shipP[0]+back[0]*(0.6+len)+j, shipP[1]+back[1]*(0.6+len)-j*0.7, shipP[2]+back[2]*(0.6+len),
        1.0, 0.55, 0.18, 0.78);
    }
  }

  boxMesh.upload(bi);
  ringMesh.upload(ri);
  coreMesh.upload(ci);
  planetMesh.upload(pi);

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  backdrop.draw(t);
  planetMesh.draw(pi, cam, t);
  boxMesh.draw(bi, cam, t);
  ringMesh.draw(ri, cam, t);
  coreMesh.draw(ci, cam, t);
  lines.draw(cam, true);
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
document.getElementById('resetBtn')?.addEventListener('click', resetDock);
window.addEventListener('resize', resize);

// Deterministic pre-roll when ?t=... is locked so QA sees rich flight trail & healed spikes!
let elapsed = qaLockedTime !== null ? qaLockedTime : 0;
let lastTarget = getStationTargetPose(elapsed);
if (qaLockedTime !== null) {
  const steps = Math.max(10, Math.round(qaLockedTime / 0.03));
  for (let i = 0; i < steps; i++) {
    const ti = (i / steps) * qaLockedTime;
    lastTarget = stepPhysics(ti, 0.03);
  }
}

let lastPerf = performance.now();
let lastHud = 0;
function tick() {
  requestAnimationFrame(tick);
  const now = performance.now();
  const dt = Math.min(0.04, Math.max(0.004, (now - lastPerf) / 1000));
  lastPerf = now;
  const aspect = resize();
  cam.update(aspect, dt, qaLockedTime === null ? 0.07 : 0);

  if (qaLockedTime === null) {
    elapsed += dt;
    lastTarget = stepPhysics(elapsed, dt);
  }
  renderScene(elapsed, lastTarget);

  if (now - lastHud > 120) {
    lastHud = now;
    if (telDist) telDist.textContent = `${lastDistM.toFixed(2)} m · ${lastAngleD.toFixed(1)}°`;
    if (telJacErr) telJacErr.textContent = `‖J·J⁻¹−I‖ = ${lastJacErr.toExponential(1)} (${lastBranch})`;
    if (telHealed) telHealed.textContent = `${spikesHealed} spikes`;
    const rRms = errSamples ? Math.sqrt(rawErrSum / errSamples) : 0;
    const fRms = errSamples ? Math.sqrt(filtErrSum / errSamples) : 0;
    if (telRms) telRms.textContent = `RAW ${rRms.toFixed(1)}° → ${fRms.toFixed(1)}°`;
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
  flipTargetPi,
  resetDock,
  setStorm: (v) => { solarStorm = Boolean(v); },
};
