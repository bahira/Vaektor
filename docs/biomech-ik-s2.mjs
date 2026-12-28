// VÆKTOR Bio-Mech 96-Joint SE(3) IK + Live S2 Exact Pose-Memory (XPv4-ADAPTIVE).
// Photorealistic Zero-Three.js Raw WebGL2 driven by ./vaektor.wasm (11 054 B, 0 imports).
// Rendering: Dark Precision Robotics Studio, reflective anodized slate floor,
// 2x2 carbon-fiber flanged arm links, brushed titanium spherical joints,
// dynamic emerald reactor & plasma orb lighting, 4x MSAA Linear HDR Bloom.

import { createVaektor } from './vaektor-se3.js';
import {
  createGL2,
  createOrbitCamera,
  createPostFX,
  createBackdrop,
  createStudioFloor,
  createInstancedMesh,
  createLineBatch,
  geoCapsuleLink,
  geoCylinder,
  geoTorusRing,
  geoSphere,
} from './vaektor-gl2.mjs';
import { mountPortalReturnButton } from './engine/portal-bridge.mjs';

const params = new URLSearchParams(window.location.search);
const portal = mountPortalReturnButton({
  gameId: 'biomech-ik-s2',
  defaultReturn: 'arcade.html',
  label: '← Arcade',
  position: 'bottom-left',
});
const reportedPresets = new Set();
const qaTimeRaw = params.get('t');
const qaLockedTime = qaTimeRaw !== null && Number.isFinite(parseFloat(qaTimeRaw)) ? parseFloat(qaTimeRaw) : null;
let cloudMode = params.get('cloud') === 'uniform' ? 'uniform' : 'clustered';
let showHulls = true;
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
  yaw: 0.56,
  pitch: 0.22,
  dist: 14.4,
  target: [0, -0.25, 0],
  fov: 0.66,
});

const postFX = createPostFX(gl, {
  threshold: 0.96,
  knee: 0.36,
  bloomTight: 0.38,
  bloomWide: 0.20,
  exposure: 1.04,
  vignette: 0.28,
  ca: 0.0014,
});

const backdrop = createBackdrop(gl, {
  hdr: true,
  top: [0.005, 0.008, 0.014],
  mid: [0.012, 0.018, 0.028],
  glow: [0.025, 0.14, 0.12],
  glowPos: [0.50, 0.44],
  stars: 0.22,
  nebula: 0.0,
});

const FLOOR_Y = -4.2;
const studioFloor = createStudioFloor(gl, { y: FLOOR_Y, extent: 50 });

// ---------------------------------------------------------------------------
// S2 Exact SE(3) Branch-and-Bound Pose Cloud (1,024 poses / 32 super-pages)
// ---------------------------------------------------------------------------
const N_ARMS = 6;
const N_SEGS = 16;
const N_JOINTS = N_ARMS * N_SEGS; // 96 SE(3) joints driven by 1 exp_batch(96)!
const CLOUD_N = 1024;
const PAGE_SIZE = 32;
const N_PAGES = CLOUD_N / PAGE_SIZE;
const SEG_LEN = 0.42;

const batch = vk.createBatch(128);

const pbrBase = {
  colored: true,
  hdr: true,
  envMode: 1,
  fogCol: [0.008, 0.012, 0.018],
  fogDensity: 0.018,
  keyDir: [0.52, 0.84, 0.36],
  sunCol: [2.65, 2.75, 2.95],
  fillDir: [-0.65, -0.35, -0.45],
  fillCol: [0.22, 0.56, 0.72],
};

// Multi-material precision robotics CAD meshes
const linkMesh = createInstancedMesh(gl, geoCapsuleLink(0.115, SEG_LEN * 0.94, 20), 160, {
  ...pbrBase, detailMode: 4, metalness: 0.42, roughness: 0.30, // 2x2 Carbon-Fiber Twill
});
const jointMesh = createInstancedMesh(gl, geoSphere(0.145, 14, 20), 160, {
  ...pbrBase, detailMode: 0, metalness: 0.94, roughness: 0.16, // Brushed Titanium Knuckles
});
const coreCylMesh = createInstancedMesh(gl, geoCylinder(0.86, 1.08, 2.0, 32), 16, {
  ...pbrBase, detailMode: 1, metalness: 0.88, roughness: 0.24, // Machined Titanium Pedestal
});
const ringMesh = createInstancedMesh(gl, geoTorusRing(1.0, 0.064, 48, 16), 16, {
  ...pbrBase, detailMode: 0, metalness: 0.95, roughness: 0.17, // Precision Gyro Rings
});
const nodeMesh = createInstancedMesh(gl, geoSphere(1.0, 10, 14), CLOUD_N + 64, {
  ...pbrBase, detailMode: 5, // HDR glowing S2 beacons + plasma orb + reactor
});
const allMeshes = [linkMesh, jointMesh, coreCylMesh, ringMesh, nodeMesh];
const lines = createLineBatch(gl, 8192);

let cloudPoses = new Float64Array(CLOUD_N * 7);
let pages = [];

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function quatAngle(q, oq, p) {
  let d = q[oq]*p[0] + q[oq+1]*p[1] + q[oq+2]*p[2] + q[oq+3]*p[3];
  if (d < 0) d = -d;
  return 2 * Math.acos(Math.min(1, d));
}

function buildCloud(mode) {
  cloudMode = mode === 'uniform' ? 'uniform' : 'clustered';
  const rng = mulberry32(cloudMode === 'clustered' ? 1337 : 9001);
  cloudPoses = new Float64Array(CLOUD_N * 7);
  for (let i = 0; i < CLOUD_N; i++) {
    const pIdx = Math.floor(i / PAGE_SIZE);
    let tx, ty, tz, rx, ry, rz;
    if (cloudMode === 'clustered') {
      const golden = Math.PI * (3 - Math.sqrt(5));
      const y0 = 1 - (pIdx / (N_PAGES - 1)) * 2;
      const rr = Math.sqrt(Math.max(0, 1 - y0 * y0));
      const th = golden * pIdx;
      const cx = Math.cos(th) * rr * 6.8;
      const cy = y0 * 3.6 + 0.55;
      const cz = Math.sin(th) * rr * 6.8;
      tx = cx + (rng() - 0.5) * 0.85;
      ty = cy + (rng() - 0.5) * 0.85;
      tz = cz + (rng() - 0.5) * 0.85;
      rx = Math.sin(pIdx * 0.7) * 1.1 + (rng() - 0.5) * 0.14;
      ry = Math.cos(pIdx * 0.5) * 1.1 + (rng() - 0.5) * 0.14;
      rz = Math.sin(pIdx * 0.3) * 0.8 + (rng() - 0.5) * 0.14;
    } else {
      tx = (rng() - 0.5) * 15.0;
      ty = (rng() - 0.5) * 8.0 + 0.6;
      tz = (rng() - 0.5) * 15.0;
      rx = (rng() - 0.5) * 3.1;
      ry = (rng() - 0.5) * 3.1;
      rz = (rng() - 0.5) * 3.1;
    }
    const pose = vk.exp([tx, ty, tz], [rx, ry, rz]) || [1,0,0,0,tx,ty,tz];
    cloudPoses.set(pose, i * 7);
  }
  pages = [];
  for (let start = 0; start < CLOUD_N; start += PAGE_SIZE) {
    const end = Math.min(CLOUD_N, start + PAGE_SIZE);
    const tMin = [Infinity, Infinity, Infinity];
    const tMax = [-Infinity, -Infinity, -Infinity];
    const qc = [cloudPoses[start*7], cloudPoses[start*7+1], cloudPoses[start*7+2], cloudPoses[start*7+3]];
    for (let i = start; i < end; i++) {
      const o = i * 7;
      for (let k = 0; k < 3; k++) {
        const v = cloudPoses[o + 4 + k];
        if (v < tMin[k]) tMin[k] = v;
        if (v > tMax[k]) tMax[k] = v;
      }
    }
    let rotRadius = 0;
    for (let i = start; i < end; i++) {
      const d = quatAngle(cloudPoses, i * 7, qc);
      if (d > rotRadius) rotRadius = d;
    }
    pages.push({ idx: pages.length, start, end, tMin, tMax, qc, rotRadius, status: 0 });
  }
}

function exactDistLog(qPose, targetIdx, rotWeight = 0.85) {
  const o = targetIdx * 7;
  const aw = qPose[0], ax = -qPose[1], ay = -qPose[2], az = -qPose[3];
  const bw = cloudPoses[o], bx = cloudPoses[o+1], by = cloudPoses[o+2], bz = cloudPoses[o+3];
  const rw = aw*bw - ax*bx - ay*by - az*bz;
  const rx = aw*bx + ax*bw + ay*bz - az*by;
  const ry = aw*by - ax*bz + ay*bw + az*bx;
  const rz = aw*bz + ax*by - ay*bx + az*bw;
  const dx = cloudPoses[o+4] - qPose[4], dy = cloudPoses[o+5] - qPose[5], dz = cloudPoses[o+6] - qPose[6];
  const tw = vk.log([rw, rx, ry, rz, dx, dy, dz]) || [0,0,0,0,0,0];
  return Math.hypot(dx, dy, dz) + rotWeight * Math.hypot(tw[3], tw[4], tw[5]);
}

function runS2Search(qPose, rotWeight = 0.85) {
  const scored = new Array(pages.length);
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    p.status = 0;
    const dx = qPose[4] < p.tMin[0] ? p.tMin[0]-qPose[4] : (qPose[4] > p.tMax[0] ? qPose[4]-p.tMax[0] : 0);
    const dy = qPose[5] < p.tMin[1] ? p.tMin[1]-qPose[5] : (qPose[5] > p.tMax[1] ? qPose[5]-p.tMax[1] : 0);
    const dz = qPose[6] < p.tMin[2] ? p.tMin[2]-qPose[6] : (qPose[6] > p.tMax[2] ? qPose[6]-p.tMax[2] : 0);
    const thetaC = quatAngle(p.qc, 0, qPose);
    const lb = Math.hypot(dx, dy, dz) + rotWeight * Math.max(0, thetaC - p.rotRadius);
    scored[i] = { p, lb };
  }
  scored.sort((a, b) => a.lb - b.lb);

  let bestIdx = -1, bestDist = Infinity, bestPage = -1;
  let logCalls = 0, pagesPruned = 0, usedFlatFallback = false;
  const probeAt = Math.max(4, Math.floor(scored.length / 2));

  for (let s = 0; s < scored.length; s++) {
    const { p, lb } = scored[s];
    if (lb > bestDist + 1e-12) {
      pagesPruned++;
      p.status = 0;
      continue;
    }
    p.status = 1;
    for (let i = p.start; i < p.end; i++) {
      const d = exactDistLog(qPose, i, rotWeight);
      logCalls++;
      if (d < bestDist || (d === bestDist && i < bestIdx)) {
        bestDist = d; bestIdx = i; bestPage = p.idx;
      }
    }
    if (s + 1 === probeAt && scored.length >= 8 && pagesPruned < 0.125 * (s + 1)) {
      usedFlatFallback = true;
      for (let r = s + 1; r < scored.length; r++) {
        const rp = scored[r].p;
        rp.status = 1;
        for (let i = rp.start; i < rp.end; i++) {
          const d = exactDistLog(qPose, i, rotWeight);
          logCalls++;
          if (d < bestDist || (d === bestDist && i < bestIdx)) {
            bestDist = d; bestIdx = i; bestPage = rp.idx;
          }
        }
      }
      break;
    }
  }
  if (bestPage >= 0) pages[bestPage].status = 2;
  return { bestIdx, bestDist, bestPage, logCalls, pagesPruned, usedFlatFallback };
}

// ---------------------------------------------------------------------------
// 6×16-Segment Bio-Mech IK Arms (FABRIK-guided + 1 WASM exp_batch(96)!)
// ---------------------------------------------------------------------------
const armBase = [];
const armPts = [];
for (let a = 0; a < N_ARMS; a++) {
  const ang = (a / N_ARMS) * Math.PI * 2;
  const bx = Math.cos(ang) * 1.15;
  const bz = Math.sin(ang) * 1.15;
  const by = (a % 2 === 0 ? 0.35 : -0.35);
  armBase.push([bx, by, bz]);
  const pts = [];
  for (let s = 0; s <= N_SEGS; s++) {
    pts.push([bx + Math.cos(ang) * s * SEG_LEN, by + Math.sin(s * 0.25) * 0.2, bz + Math.sin(ang) * s * SEG_LEN]);
  }
  armPts.push(pts);
}

function quatFromZTo(dx, dy, dz) {
  const n = Math.hypot(dx, dy, dz) || 1;
  const tx = dx/n, ty = dy/n, tz = dz/n;
  if (tz > 1 - 1e-10) return [1, 0, 0, 0];
  if (tz < -1 + 1e-10) return [0, 0, 1, 0];
  const cx = -ty, cy = tx, cz = 0;
  const w = 1 + tz;
  const qn = Math.hypot(w, cx, cy, cz) || 1;
  return [w/qn, cx/qn, cy/qn, cz/qn];
}

function qToPhi(q) {
  let w = q[0], x = q[1], y = q[2], z = q[3];
  if (w < 0) { w = -w; x = -x; y = -y; z = -z; }
  const v = Math.hypot(x, y, z);
  if (v < 1e-10) return [0, 0, 0];
  const k = (2 * Math.atan2(v, w)) / v;
  return [x*k, y*k, z*k];
}

function solveArmIK(aIdx, tx, ty, tz, t) {
  const pts = armPts[aIdx];
  const base = armBase[aIdx];
  const maxReach = N_SEGS * SEG_LEN - 0.02;
  let gx = tx, gy = ty, gz = tz;
  const dx = gx - base[0], dy = gy - base[1], dz = gz - base[2];
  const d = Math.hypot(dx, dy, dz);
  if (d > maxReach) {
    gx = base[0] + (dx/d)*maxReach;
    gy = base[1] + (dy/d)*maxReach;
    gz = base[2] + (dz/d)*maxReach;
  }
  for (let it = 0; it < 5; it++) {
    pts[N_SEGS][0] = gx; pts[N_SEGS][1] = gy; pts[N_SEGS][2] = gz;
    for (let s = N_SEGS - 1; s >= 0; s--) {
      let rx = pts[s][0] - pts[s+1][0], ry = pts[s][1] - pts[s+1][1], rz = pts[s][2] - pts[s+1][2];
      if (it === 0) ry += Math.sin(t * 1.4 + aIdx + s * 0.35) * 0.09;
      const l = Math.hypot(rx, ry, rz) || 1;
      pts[s][0] = pts[s+1][0] + (rx/l)*SEG_LEN;
      pts[s][1] = pts[s+1][1] + (ry/l)*SEG_LEN;
      pts[s][2] = pts[s+1][2] + (rz/l)*SEG_LEN;
    }
    pts[0][0] = base[0]; pts[0][1] = base[1]; pts[0][2] = base[2];
    for (let s = 0; s < N_SEGS; s++) {
      const rx = pts[s+1][0] - pts[s][0], ry = pts[s+1][1] - pts[s][1], rz = pts[s+1][2] - pts[s][2];
      const l = Math.hypot(rx, ry, rz) || 1;
      pts[s+1][0] = pts[s][0] + (rx/l)*SEG_LEN;
      pts[s+1][1] = pts[s][1] + (ry/l)*SEG_LEN;
      pts[s+1][2] = pts[s][2] + (rz/l)*SEG_LEN;
    }
  }
  const tip = pts[N_SEGS];
  return Math.hypot(tip[0] - gx, tip[1] - gy, tip[2] - gz);
}

function pushInst(mesh, idx, qx, qy, qz, qw, tx, ty, tz, scale, r, g, b, emis = 0) {
  const d = mesh.data;
  const o = idx * 12;
  d[o] = qx; d[o+1] = qy; d[o+2] = qz; d[o+3] = qw;
  d[o+4] = tx; d[o+5] = ty; d[o+6] = tz; d[o+7] = scale;
  d[o+8] = r; d[o+9] = g; d[o+10] = b; d[o+11] = emis;
}

buildCloud(cloudMode);
let lastS2 = { bestIdx: 0, bestDist: 0, bestPage: 0, logCalls: 32, pagesPruned: 31, usedFlatFallback: false };
let lastBatchMs = 0, lastIkErr = 0, lastMisses = 0;

function checkMissesOnce(qPose, certIdx) {
  let bIdx = 0, bDist = Infinity;
  for (let i = 0; i < CLOUD_N; i++) {
    const d = exactDistLog(qPose, i, 0.85);
    if (d < bDist) { bDist = d; bIdx = i; }
  }
  return bIdx === certIdx ? 0 : 1;
}

const Q_UP = [Math.SQRT1_2, 0, 0, Math.SQRT1_2];

function renderFrame(t, dt) {
  const aspect = resize();
  cam.update(aspect, dt, qaLockedTime === null ? 0.12 : 0);

  const tx = Math.cos(t * 0.55) * 4.3;
  const ty = Math.sin(t * 0.92) * 1.9 + 0.65;
  const tz = Math.sin(t * 0.55) * 4.1;
  const tgtPose = vk.exp([tx, ty, tz], [Math.sin(t*0.7)*0.8, t*0.5, Math.cos(t*0.6)*0.6]) || [1,0,0,0,tx,ty,tz];

  let maxErr = 0;
  const tw = batch.twists;
  for (let a = 0; a < N_ARMS; a++) {
    const ang = (a / N_ARMS) * Math.PI * 2 + t * 0.25;
    const ox = tx + Math.cos(ang) * 0.62;
    const oy = ty + Math.sin(ang * 2.0) * 0.42;
    const oz = tz + Math.sin(ang) * 0.62;
    maxErr = Math.max(maxErr, solveArmIK(a, ox, oy, oz, t));
    const pts = armPts[a];
    for (let s = 0; s < N_SEGS; s++) {
      const mx = (pts[s][0] + pts[s+1][0]) * 0.5;
      const my = (pts[s][1] + pts[s+1][1]) * 0.5;
      const mz = (pts[s][2] + pts[s+1][2]) * 0.5;
      const q = quatFromZTo(pts[s+1][0]-pts[s][0], pts[s+1][1]-pts[s][1], pts[s+1][2]-pts[s][2]);
      const phi = qToPhi(q);
      const ji = (a * N_SEGS + s) * 6;
      const th2 = phi[0]*phi[0] + phi[1]*phi[1] + phi[2]*phi[2];
      const vx = phi[1]*mz - phi[2]*my;
      const vy = phi[2]*mx - phi[0]*mz;
      const vz = phi[0]*my - phi[1]*mx;
      let jc;
      if (th2 < 1e-8) {
        jc = (1 / 12) + th2 / 720;
      } else {
        const th = Math.sqrt(th2);
        const half = 0.5 * th;
        jc = (1 - (half * Math.cos(half)) / Math.sin(half)) / th2;
      }
      const wx = phi[1]*vz - phi[2]*vy;
      const wy = phi[2]*vx - phi[0]*vz;
      const wz = phi[0]*vy - phi[1]*vx;
      tw[ji] = mx - 0.5 * vx + jc * wx;
      tw[ji+1] = my - 0.5 * vy + jc * wy;
      tw[ji+2] = mz - 0.5 * vz + jc * wz;
      tw[ji+3] = phi[0]; tw[ji+4] = phi[1]; tw[ji+5] = phi[2];
    }
  }
  const t0 = performance.now();
  batch.run(N_JOINTS);
  lastBatchMs = performance.now() - t0;
  lastIkErr = maxErr;

  lastS2 = runS2Search(tgtPose, 0.85);
  if (qaLockedTime !== null) lastMisses = checkMissesOnce(tgtPose, lastS2.bestIdx);

  // Pack 96 carbon-fiber flanged arm links driven by 1 exp_batch(96)!
  let li = 0, ji = 0;
  const p = batch.poses;
  for (let i = 0; i < N_JOINTS; i++) {
    const seg = i % N_SEGS;
    const f = seg / (N_SEGS - 1);
    const po = i * 7;
    const sc = 1.24 - f * 0.44;
    pushInst(linkMesh, li++, p[po+1], p[po+2], p[po+3], p[po], p[po+4], p[po+5], p[po+6], sc, 0.55, 0.58, 0.64, 0.0);
  }
  // Pack 102 brushed titanium spherical knuckle joints + tip emitters
  for (let a = 0; a < N_ARMS; a++) {
    const pts = armPts[a];
    for (let s = 0; s <= N_SEGS; s++) {
      const f = s / N_SEGS;
      const isTip = s === N_SEGS;
      pushInst(
        jointMesh, ji++, 0, 0, 0, 1,
        pts[s][0], pts[s][1], pts[s][2],
        isTip ? 0.92 : (1.12 - f * 0.36),
        isTip ? 0.25 : 0.78,
        isTip ? 1.00 : 0.82,
        isTip ? 0.72 : 0.88,
        isTip ? 1.15 : 0.0
      );
    }
  }

  // Dark machined titanium central pedestal column reaching down to studio floor
  let ci = 0;
  pushInst(coreCylMesh, ci++, Q_UP[0], 0, 0, Q_UP[3], 0, -2.15, 0, 1.05, 0.30, 0.34, 0.40, 0.0);
  pushInst(coreCylMesh, ci++, Q_UP[0], 0, 0, Q_UP[3], 0, -3.55, 0, 1.55, 0.22, 0.25, 0.30, 0.0);
  pushInst(ringMesh, 0, Math.sin(t*0.3), 0, Math.cos(t*0.3), 0, 0, 0, 0, 1.78, 0.76, 0.84, 0.90, 0.0);
  pushInst(ringMesh, 1, 0, Math.sin(t*0.25), 0, Math.cos(t*0.25), 0, 0, 0, 2.28, 0.62, 0.74, 0.84, 0.0);
  pushInst(ringMesh, 2, Q_UP[0], 0, 0, Q_UP[3], 0, FLOOR_Y + 0.08, 0, 2.15, 0.14, 0.95, 0.70, 0.85);
  const ri = 3;

  // Pack 1,024 S2 pose beacons + plasma target orb + central emerald reactor
  let ni = 0;
  for (let i = 0; i < CLOUD_N; i++) {
    const pg = pages[Math.floor(i / PAGE_SIZE)];
    const o = i * 7;
    const isBest = i === lastS2.bestIdx;
    const r = pg.status === 2 ? (isBest ? 0.19 : 0.092) : (pg.status === 1 ? 0.064 : 0.052);
    const cr = isBest ? 0.18 : (pg.status === 2 ? 0.18 : (pg.status === 1 ? 0.95 : 0.28));
    const cg = isBest ? 1.00 : (pg.status === 2 ? 0.86 : (pg.status === 1 ? 0.56 : 0.40));
    const cb = isBest ? 0.68 : (pg.status === 2 ? 0.56 : (pg.status === 1 ? 0.10 : 0.58));
    const em = isBest ? 1.25 : (pg.status === 2 ? 0.48 : (pg.status === 1 ? 0.12 : 0.01));
    pushInst(nodeMesh, ni++, 0, 0, 0, 1, cloudPoses[o+4], cloudPoses[o+5], cloudPoses[o+6], r, cr, cg, cb, em);
  }
  // Orbiting HDR incandescent plasma target orb
  pushInst(nodeMesh, ni++, 0, 0, 0, 1, tx, ty, tz, 0.34, 1.0, 0.42, 0.10, 1.45);
  // Central emerald reactor core
  pushInst(nodeMesh, ni++, 0, Math.sin(t*0.6), 0, Math.cos(t*0.6), 0, 0, 0, 0.68, 0.14, 0.96, 0.68, 1.15);

  // Dynamic point lights casting real reflections on carbon links, titanium joints & floor!
  const p1Pos = [0, 0.15, 0];
  const p1Col = [0.55, 3.2, 2.2];
  const p2Pos = [tx, ty, tz];
  const p2Col = [4.6, 1.75, 0.42];
  for (const m of allMeshes) {
    m.setPointLight(p1Pos, p1Col);
    m.setPointLight2(p2Pos, p2Col);
  }

  // S2 AABB wireframe super-page hulls + winning laser tether
  lines.clear();
  if (showHulls) {
    for (let i = 0; i < pages.length; i++) {
      const pg = pages[i];
      if (pg.status === 2) {
        lines.box(pg.tMin[0], pg.tMin[1], pg.tMin[2], pg.tMax[0], pg.tMax[1], pg.tMax[2], 0.16, 1.0, 0.72, 0.85);
      } else if (pg.status === 1) {
        lines.box(pg.tMin[0], pg.tMin[1], pg.tMin[2], pg.tMax[0], pg.tMax[1], pg.tMax[2], 1.0, 0.68, 0.16, 0.24);
      } else {
        lines.box(pg.tMin[0], pg.tMin[1], pg.tMin[2], pg.tMax[0], pg.tMax[1], pg.tMax[2], 0.28, 0.44, 0.62, 0.16);
      }
    }
  }
  const bo = lastS2.bestIdx * 7;
  lines.seg(tx, ty, tz, cloudPoses[bo+4], cloudPoses[bo+5], cloudPoses[bo+6], 0.20, 1.0, 0.74, 0.90);

  linkMesh.upload(li);
  jointMesh.upload(ji);
  coreCylMesh.upload(ci);
  ringMesh.upload(ri);
  nodeMesh.upload(ni);

  postFX.begin(glCanvas.width, glCanvas.height);
  backdrop.draw(t);
  studioFloor.draw(cam, p1Pos, p1Col, p2Pos, p2Col);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  coreCylMesh.draw(ci, cam, t);
  linkMesh.draw(li, cam, t);
  jointMesh.draw(ji, cam, t);
  ringMesh.draw(ri, cam, t);
  nodeMesh.draw(ni, cam, t);
  lines.draw(cam, true);
  postFX.end();
}

// UI wiring
const telLogCalls = document.getElementById('telLogs');
const telPruned = document.getElementById('telPruned');
const telFallback = document.getElementById('telAdapt');
const telMisses = document.getElementById('telMisses');
const telIkErr = document.getElementById('telIkErr');
const telBatchUs = document.getElementById('telBatch');
const btnClust = document.getElementById('btnClustered') || document.getElementById('cloudClusteredBtn');
const btnUnif = document.getElementById('btnUniform') || document.getElementById('cloudUniformBtn');
const btnHulls = document.getElementById('btnHulls') || document.getElementById('hullsBtn');

function syncCloudBtns() {
  btnClust?.classList.toggle('active', cloudMode === 'clustered');
  btnUnif?.classList.toggle('warn-active', cloudMode === 'uniform');
  btnUnif?.classList.toggle('active', false);
}
syncCloudBtns();

function reportPreset(key, evType, score, label) {
  if (qaLockedTime !== null || reportedPresets.has(key)) return;
  reportedPresets.add(key);
  portal.emit({ type: evType, score, label });
}

btnClust?.addEventListener('click', () => {
  buildCloud('clustered');
  syncCloudBtns();
  reportPreset('clustered', 'complete', Math.max(100, Math.round((1 - lastS2.logCalls / CLOUD_N) * 200)), 'S2 Clustered Search');
});
btnUnif?.addEventListener('click', () => {
  buildCloud('uniform');
  syncCloudBtns();
  reportPreset('uniform', 'complete', 150, 'S2 Uniform Adaptive Fallback');
});
btnHulls?.addEventListener('click', () => {
  showHulls = !showHulls;
  btnHulls.classList.toggle('active', showHulls);
  reportPreset('hulls', 'play', undefined, 'S2 Hulls Inspect');
});

let elapsed = qaLockedTime !== null ? qaLockedTime : 0;
let lastPerf = performance.now();
let lastHud = 0;

function updateHud() {
  const pct = ((1 - lastS2.logCalls / CLOUD_N) * 100).toFixed(1);
  if (telLogCalls) telLogCalls.textContent = `${lastS2.logCalls} / ${CLOUD_N}`;
  if (telPruned) telPruned.textContent = `${pct}% pruned (${lastS2.pagesPruned}/${N_PAGES} pages)`;
  if (telFallback) {
    telFallback.textContent = lastS2.usedFlatFallback ? 'FLAT FALLBACK' : 'B&B ACTIVE';
    telFallback.className = `v ${lastS2.usedFlatFallback ? 'warn' : 'cyan'}`;
  }
  if (telMisses) telMisses.textContent = `${lastMisses} recall misses`;
  if (telIkErr) telIkErr.textContent = `${(lastIkErr * 1000).toFixed(1)} mm`;
  if (telBatchUs) telBatchUs.textContent = lastBatchMs > 0 ? `WASM ${(lastBatchMs * 1000).toFixed(0)} µs` : 'WASM <100 µs';
}

function tick() {
  requestAnimationFrame(tick);
  if (document.hidden && qaLockedTime === null) { lastPerf = performance.now(); return; }
  const now = performance.now();
  const dt = Math.min(0.05, Math.max(0.008, (now - lastPerf) / 1000));
  lastPerf = now;
  if (qaLockedTime === null) elapsed += dt;
  renderFrame(elapsed, dt);
  if (now - lastHud > 140) {
    lastHud = now;
    updateHud();
  }
}
renderFrame(elapsed, 0.016);
updateHud();
tick();

window.__biomech = {
  get backend() { return vk.backend; },
  get joints() { return N_JOINTS; },
  get cloudMode() { return cloudMode; },
  get logCalls() { return lastS2.logCalls; },
  get prunedPct() { return Number(((1 - lastS2.logCalls / CLOUD_N) * 100).toFixed(2)); },
  get usedFlatFallback() { return lastS2.usedFlatFallback; },
  get misses() { return lastMisses; },
  get ikErrMm() { return Number((lastIkErr * 1000).toFixed(3)); },
  get hdr() { return postFX.isHDR; },
  get msaa() { return postFX.samples; },
  setCloud: (m) => { buildCloud(m); syncCloudBtns(); },
};
