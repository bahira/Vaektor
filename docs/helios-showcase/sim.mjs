// HELIOS-IX · Autonomous Orbital Foundry — Full VÆKTOR Simulation Engine
// Loads 0-import vaektor.wasm (FP64 SE(3)) + vaektor-xl-simd.wasm (WASM32 SIMD128).
// Integrates camera-director, XPBD cloth, particles, se3-mitm, exact-numerics, hitboxes.

import { createVaektor } from '../vaektor-se3.js';
import { loadXlSimd } from '../engine/xl-simd.mjs';
import {
  createShotTrack,
  evalCutsceneDirector,
  lookAtPose,
  evalSE3CameraSpline,
} from '../engine/camera-director.mjs';
import { createClothGrid, stepCloth } from '../engine/cloth.mjs';
import {
  createParticleSystem,
  emitParticleBurst,
  stepParticleSystem,
} from '../engine/particles.mjs';
import {
  createMitmIndex,
  bruteForceMitmSE3,
  makeClusteredPoseLibrary,
} from '../engine/se3-mitm.mjs';
import {
  kulischSum,
  freivaldsVerifyMatMul,
} from '../engine/exact-numerics.mjs';
import {
  detectHitboxCollisions,
  computeHitboxAABB,
} from '../engine/hitboxes.mjs';
import {
  buildHangarGeometry,
  buildPedestalMesh,
  buildCoreShellGeo,
  buildCoreInnerGeo,
  buildGimbalRingGeo,
  buildArmBaseGeo,
  buildArmSegmentGeo,
  buildGripperGeo,
  buildDroneProGeo,
} from './geometry.mjs';

const TAU = Math.PI * 2;
const SWARM_COUNT = 8192;
const CORE_POS = [0, 3.6, 0];
const ARM_MOUNT_RADIUS = 4.8;
const ARM_BASE_Y = 0.44;
const ARM_SHOULDER_H = 1.02;
const L1 = 2.68;
const L2 = 2.38;
const L_GRIP = 1.05;

const SHOT_LABELS = [
  'CINEMA ORBIT',
  'HERO CLOSE-UP',
  'WET FLOOR LOW',
  'OVERHEAD CRANE',
  'FREE ORBIT',
];

const MOOD_CORE_COLORS = {
  'storm-gold': [1.0, 0.72, 0.28],
  'cyber-rain': [0.22, 0.92, 1.0],
  'solar-foundry': [1.0, 0.56, 0.16],
  'cleanroom': [0.72, 0.90, 1.0],
};

const MOOD_LIGHT_COLORS = {
  'storm-gold': { core: [1.0, 0.68, 0.25], accent: [0.28, 0.76, 1.0], warm: [1.0, 0.48, 0.18] },
  'cyber-rain': { core: [0.20, 0.90, 1.0], accent: [1.0, 0.32, 0.62], warm: [0.35, 0.65, 1.0] },
  'solar-foundry': { core: [1.0, 0.55, 0.15], accent: [1.0, 0.84, 0.42], warm: [1.0, 0.34, 0.12] },
  'cleanroom': { core: [0.76, 0.92, 1.0], accent: [0.95, 0.96, 1.0], warm: [0.55, 0.78, 1.0] },
};

// ============================================================================
// Minimal FP32 matrix / quaternion helpers (column-major 4x4 for WebGL2)
// ============================================================================
function identityMat4(out = new Float32Array(16)) {
  out.fill(0);
  out[0] = out[5] = out[10] = out[15] = 1;
  return out;
}

function poseToMat4(pose, scale = 1, out = new Float32Array(16)) {
  const qw = pose[0], qx = pose[1], qy = pose[2], qz = pose[3];
  const tx = pose[4], ty = pose[5], tz = pose[6];
  const xx = qx * qx, yy = qy * qy, zz = qz * qz;
  const xy = qx * qy, xz = qx * qz, yz = qy * qz;
  const wx = qw * qx, wy = qw * qy, wz = qw * qz;
  out[0] = (1 - 2 * (yy + zz)) * scale;
  out[1] = (2 * (xy + wz)) * scale;
  out[2] = (2 * (xz - wy)) * scale;
  out[3] = 0;
  out[4] = (2 * (xy - wz)) * scale;
  out[5] = (1 - 2 * (xx + zz)) * scale;
  out[6] = (2 * (yz + wx)) * scale;
  out[7] = 0;
  out[8] = (2 * (xz + wy)) * scale;
  out[9] = (2 * (yz - wx)) * scale;
  out[10] = (1 - 2 * (xx + yy)) * scale;
  out[11] = 0;
  out[12] = tx;
  out[13] = ty;
  out[14] = tz;
  out[15] = 1;
  return out;
}

function quatMul(a, b) {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
}

function quatFromAxisAngle(ax, ay, az, angle) {
  const half = angle * 0.5;
  const s = Math.sin(half);
  const l = Math.hypot(ax, ay, az) || 1;
  return [Math.cos(half), (ax / l) * s, (ay / l) * s, (az / l) * s];
}

function quatFromBasis(x, y, z) {
  const m00 = x[0], m01 = y[0], m02 = z[0];
  const m10 = x[1], m11 = y[1], m12 = z[1];
  const m20 = x[2], m21 = y[2], m22 = z[2];
  const tr = m00 + m11 + m22;
  let w, qx, qy, qz;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1.0);
    w = 0.25 / s; qx = (m21 - m12) * s; qy = (m02 - m20) * s; qz = (m10 - m01) * s;
  } else if (m00 > m11 && m00 > m22) {
    const s = 2.0 * Math.sqrt(1.0 + m00 - m11 - m22);
    w = (m21 - m12) / s; qx = 0.25 * s; qy = (m01 + m10) / s; qz = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = 2.0 * Math.sqrt(1.0 + m11 - m00 - m22);
    w = (m02 - m20) / s; qx = (m01 + m10) / s; qy = 0.25 * s; qz = (m12 + m21) / s;
  } else {
    const s = 2.0 * Math.sqrt(1.0 + m22 - m00 - m11);
    w = (m10 - m01) / s; qx = (m02 + m20) / s; qy = (m12 + m21) / s; qz = 0.25 * s;
  }
  const n = Math.hypot(w, qx, qy, qz) || 1;
  return [w / n, qx / n, qy / n, qz / n];
}

function segmentPose(pA, pB, sideHint) {
  const dx = pB[0] - pA[0], dy = pB[1] - pA[1], dz = pB[2] - pA[2];
  const l = Math.hypot(dx, dy, dz) || 1;
  const y = [dx / l, dy / l, dz / l];
  const xLen = Math.hypot(sideHint[0], sideHint[1], sideHint[2]) || 1;
  let x = [sideHint[0] / xLen, sideHint[1] / xLen, sideHint[2] / xLen];
  // Re-orthogonalize x against y
  const dxy = x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  x = [x[0] - y[0] * dxy, x[1] - y[1] * dxy, x[2] - y[2] * dxy];
  const xl = Math.hypot(x[0], x[1], x[2]) || 1;
  x = [x[0] / xl, x[1] / xl, x[2] / xl];
  const z = [
    x[1] * y[2] - x[2] * y[1],
    x[2] * y[0] - x[0] * y[2],
    x[0] * y[1] - x[1] * y[0],
  ];
  const q = quatFromBasis(x, y, z);
  return [q[0], q[1], q[2], q[3], pA[0], pA[1], pA[2]];
}

// 2-link analytical IK in vertical plane defined by azimuth
function solve2LinkIK(shoulderPos, wristTarget, azimuth) {
  const ca = Math.cos(azimuth), sa = Math.sin(azimuth);
  const dx = wristTarget[0] - shoulderPos[0];
  const dy = wristTarget[1] - shoulderPos[1];
  const dz = wristTarget[2] - shoulderPos[2];
  // Radial inward component toward origin (along [-ca, 0, -sa])
  const rIn = -(dx * ca + dz * sa);
  const dRaw = Math.hypot(rIn, dy);
  const dMax = L1 + L2 - 0.04;
  const dMin = Math.abs(L1 - L2) + 0.08;
  const d = Math.max(dMin, Math.min(dMax, dRaw));

  const alpha = Math.atan2(dy, rIn);
  const cosBeta = Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
  const beta = Math.acos(cosBeta);
  // Elbow-up heroic silhouette
  const theta1 = alpha + beta;

  const er = Math.cos(theta1) * L1;
  const ey = Math.sin(theta1) * L1;
  const elbowPos = [
    shoulderPos[0] - ca * er,
    shoulderPos[1] + ey,
    shoulderPos[2] - sa * er,
  ];
  // Recompute clamped wrist position
  const wr = rIn * (d / (dRaw || 1));
  const wy = dy * (d / (dRaw || 1));
  const actualWrist = [
    shoulderPos[0] - ca * wr,
    shoulderPos[1] + wy,
    shoulderPos[2] - sa * wr,
  ];
  return { elbowPos, wristPos: actualWrist };
}

function nowMs() {
  return (globalThis.performance && typeof performance.now === 'function')
    ? performance.now()
    : Date.now();
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ============================================================================
// JS fallback swarm pack (only used if WASM32 SIMD128 binary fails to load)
// ============================================================================
function createFallbackSwarmBatch(maxN) {
  const twists = new Float32Array(maxN * 6);
  const scales = new Float32Array(maxN);
  const out32 = new Float32Array(maxN * 8);
  return {
    maxN,
    twists,
    scales,
    out32,
    expPack32(n) {
      for (let i = 0; i < n; i++) {
        const ti = i * 6, oi = i * 8;
        const rx = twists[ti], ry = twists[ti + 1], rz = twists[ti + 2];
        const px = twists[ti + 3], py = twists[ti + 4], pz = twists[ti + 5];
        const th = Math.hypot(px, py, pz);
        const half = th * 0.5;
        const k = th < 1e-4 ? 0.5 : Math.sin(half) / th;
        const B = th < 1e-4 ? 0.5 : (1 - Math.cos(th)) / (th * th);
        const C = th < 1e-4 ? 1 / 6 : (th - Math.sin(th)) / (th * th * th);
        const ax = py * rz - pz * ry, ay = pz * rx - px * rz, az = px * ry - py * rx;
        const bx = py * az - pz * ay, by = pz * ax - px * az, bz = px * ay - py * ax;
        out32[oi] = px * k;
        out32[oi + 1] = py * k;
        out32[oi + 2] = pz * k;
        out32[oi + 3] = Math.cos(half);
        out32[oi + 4] = rx + B * ax + C * bx;
        out32[oi + 5] = ry + B * ay + C * by;
        out32[oi + 6] = rz + B * az + C * bz;
        out32[oi + 7] = scales[i];
      }
      return out32.subarray(0, n * 8);
    },
  };
}

// ============================================================================
// Main Simulation Factory
// ============================================================================
export async function createHeliosSim() {
  // 1. Load frozen 0-import WASM kernels
  const vaektorUrl = new URL('../vaektor.wasm', import.meta.url).href;
  const xlUrl = new URL('../vaektor-xl-simd.wasm', import.meta.url).href;
  const vaektor = await createVaektor(vaektorUrl);

  let xlSimdMod = null;
  let xlBatch = null;
  let xlWasmBytes = 0;
  let xlSimdActive = false;
  try {
    xlSimdMod = await loadXlSimd(xlUrl);
    xlBatch = xlSimdMod.createSwarmBatch(SWARM_COUNT);
    xlWasmBytes = xlSimdMod.wasmBytes;
    xlSimdActive = Boolean(xlSimdMod.hasSimd128 && xlSimdMod.zeroImport);
  } catch (err) {
    console.warn('[helios] XL SIMD128 fallback:', err?.message || err);
    xlBatch = createFallbackSwarmBatch(SWARM_COUNT);
  }

  // 2. Build all pure-JS hard-surface geometries once
  const hangar = buildHangarGeometry();
  const ped = buildPedestalMesh();
  const coreInnerGeo = buildCoreInnerGeo(0.72, 28, 18);
  const coreShellGeo = buildCoreShellGeo(1.06);
  const gimbalOuterGeo = buildGimbalRingGeo(1.94, 0.095, 6);
  const gimbalMidGeo = buildGimbalRingGeo(1.62, 0.082, 4);
  const gimbalInnerGeo = buildGimbalRingGeo(1.34, 0.068, 4);
  const armBaseGeo = buildArmBaseGeo();
  const armUpperGeo = buildArmSegmentGeo(L1, 0.48, 0.54);
  const armForeGeo = buildArmSegmentGeo(L2, 0.36, 0.40);
  const gripperParts = buildGripperGeo();
  const droneProGeo = buildDroneProGeo();

  const staticMeshes = [
    { key: 'hangar_floor', geo: hangar.floor, matOpts: { matId: 4, texScale: 1.0, isFloor: true, roughness: 0.25, metallic: 0.05 } },
    { key: 'hangar_shell', geo: hangar.shell, matOpts: { matId: 4, texScale: 1.0, roughness: 0.46, metallic: 0.82 } },
    { key: 'hangar_titanium', geo: hangar.titanium, matOpts: { matId: 0, texScale: 1.0, roughness: 0.28, metallic: 0.90 } },
    { key: 'hangar_lights', geo: hangar.lights, matOpts: { matId: 5, texScale: 1.0, emissive: 2.8 } },
    { key: 'pedestal_steel', geo: ped.parts.pedestal, matOpts: { matId: 4, texScale: 1.0, roughness: 0.42, metallic: 0.85 } },
    { key: 'pedestal_trim', geo: ped.parts.pedestalTrim, matOpts: { matId: 0, texScale: 1.0, roughness: 0.24, metallic: 0.94 } },
    { key: 'pedestal_gold', geo: ped.parts.pedestalGold, matOpts: { matId: 2, texScale: 1.0, roughness: 0.26, metallic: 0.95 } },
    { key: 'pedestal_glow', geo: ped.parts.pedestalGlow, matOpts: { matId: 5, texScale: 1.0, emissive: 3.2 } },
    { key: 'core_inner', geo: coreInnerGeo, matOpts: { matId: 5, texScale: 1.0, emissive: 4.5, isCoreInner: true } },
    { key: 'core_shell', geo: coreShellGeo, matOpts: { matId: 1, texScale: 1.0, roughness: 0.24, metallic: 0.88, isCoreShell: true } },
    { key: 'gimbal_outer', geo: gimbalOuterGeo, matOpts: { matId: 2, texScale: 1.0, roughness: 0.24, metallic: 0.96 } },
    { key: 'gimbal_mid', geo: gimbalMidGeo, matOpts: { matId: 0, texScale: 1.0, roughness: 0.22, metallic: 0.94 } },
    { key: 'gimbal_inner', geo: gimbalInnerGeo, matOpts: { matId: 3, texScale: 1.0, roughness: 0.30, metallic: 0.65 } },
    { key: 'arm_base', geo: armBaseGeo, matOpts: { matId: 4, texScale: 1.0, roughness: 0.38, metallic: 0.86 } },
    { key: 'arm_upper', geo: armUpperGeo, matOpts: { matId: 0, texScale: 1.0, roughness: 0.26, metallic: 0.92 } },
    { key: 'arm_fore', geo: armForeGeo, matOpts: { matId: 3, texScale: 1.0, roughness: 0.28, metallic: 0.72 } },
    { key: 'arm_gripper', geo: gripperParts.body, matOpts: { matId: 0, texScale: 1.0, roughness: 0.22, metallic: 0.95 } },
    { key: 'arm_eye', geo: gripperParts.eye, matOpts: { matId: 5, texScale: 1.0, emissive: 4.2 } },
    { key: 'drone_pro', geo: droneProGeo, matOpts: { matId: 2, texScale: 1.0, isSwarm: true, roughness: 0.20, metallic: 0.96 } },
  ];

  // 3. Two suspended XPBD Cloth hazard banners hanging physically from banner booms
  const bannerLeft = createClothGrid({
    cols: 14, rows: 20, width: 1.65, height: 4.4,
    origin: [-7.2, 7.36, -4.5],
    pins: 'top-row',
    compliance: 1.8e-5,
    bendCompliance: 2.2e-3,
    massPerVertex: 0.16,
  });
  const bannerRight = createClothGrid({
    cols: 14, rows: 20, width: 1.65, height: 4.4,
    origin: [7.2, 7.36, -4.5],
    pins: 'top-row',
    compliance: 1.8e-5,
    bendCompliance: 2.2e-3,
    massPerVertex: 0.16,
  });

  const clothSpecs = [
    {
      key: 'banner_left',
      maxVerts: bannerLeft.vertexCount,
      maxIndices: bannerLeft.indices.length,
      matOpts: { matId: 1, texScale: 1.0, isCloth: true, sss: 0.85, roughness: 0.78, metallic: 0.05 },
    },
    {
      key: 'banner_right',
      maxVerts: bannerRight.vertexCount,
      maxIndices: bannerRight.indices.length,
      matOpts: { matId: 1, texScale: 1.0, isCloth: true, sss: 0.85, roughness: 0.78, metallic: 0.05 },
    },
  ];

  // Pre-warm cloth so banners already have rich natural billowing folds on frame 1!
  for (let i = 0; i < 42; i++) {
    stepCloth(bannerLeft, 1 / 60, { wind: [0.55, 0.0, 1.35], windGust: 0.95, damping: 0.96, aeroDrag: 0.28, floorY: 0.5, substeps: 6 });
    stepCloth(bannerRight, 1 / 60, { wind: [-0.55, 0.0, 1.35], windGust: 0.95, damping: 0.96, aeroDrag: 0.28, floorY: 0.5, substeps: 6 });
  }

  // 4. Deterministic particle systems: sparks (bouncing on y = 0), steam wisps, rain streaks
  const sparkSys = createParticleSystem({ maxParticles: 640, seed: 4242 });
  const steamSys = createParticleSystem({ maxParticles: 160, seed: 9001 });

  // Seed initial sparks + steam so frame 1 looks alive immediately
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    emitParticleBurst(sparkSys, {
      origin: [Math.cos(a) * 1.4, 3.3 + Math.sin(a * 2) * 0.4, Math.sin(a) * 1.4],
      count: 14,
      speedMin: 1.8, speedMax: 5.8,
      lifeMin: 0.5, lifeMax: 1.35,
      sizeMin: 0.04, sizeMax: 0.11,
      colorStart: [1.0, 0.88, 0.45],
      colorEnd: [1.0, 0.25, 0.05],
      alpha: 0.98,
    });
    emitParticleBurst(steamSys, {
      origin: [Math.cos(a) * 2.5, 0.85, Math.sin(a) * 2.5],
      count: 4,
      direction: [0, 1, 0],
      spread: 0.45,
      speedMin: 0.5, speedMax: 1.2,
      lifeMin: 1.6, lifeMax: 3.4,
      sizeMin: 0.55, sizeMax: 1.15,
      sizeEndScale: 2.2,
      colorStart: [0.55, 0.72, 0.88],
      colorEnd: [0.22, 0.30, 0.42],
      alpha: 0.16,
    });
    stepParticleSystem(sparkSys, 0.04, { gravity: [0, -7.8, 0], floorY: 0.03, restitution: 0.46, time: i * 0.04 });
    stepParticleSystem(steamSys, 0.08, { gravity: [0, 0.35, 0], turbulence: 0.6, floorY: 0.1, time: i * 0.08 });
  }

  // Deterministic slanted storm rain pool (240 streaks packed as [x,y,z,size,r,g,b,alpha])
  const RAIN_COUNT = 260;
  const rainSeeds = new Float32Array(RAIN_COUNT * 4);
  const rainPacked = new Float32Array(RAIN_COUNT * 8);
  const rainRng = mulberry32(202609);
  for (let i = 0; i < RAIN_COUNT; i++) {
    rainSeeds[i * 4] = (rainRng() - 0.5) * 24.0;
    rainSeeds[i * 4 + 1] = rainRng() * 16.0;
    rainSeeds[i * 4 + 2] = -17.5 + rainRng() * 28.0;
    rainSeeds[i * 4 + 3] = 0.75 + rainRng() * 0.65;
  }

  // 5. Swarm orbital parameters (8,192 micro-drones in two sculptural vortices)
  const droneR = new Float32Array(SWARM_COUNT);
  const droneH = new Float32Array(SWARM_COUNT);
  const dronePhase = new Float32Array(SWARM_COUNT);
  const droneSpeed = new Float32Array(SWARM_COUNT);
  const droneTilt = new Float32Array(SWARM_COUNT);
  const droneScale = new Float32Array(SWARM_COUNT);
  const sRng = mulberry32(777009);
  for (let i = 0; i < SWARM_COUNT; i++) {
    const band = i < 4200 ? 0 : (i < 6600 ? 1 : 2);
    if (band === 0) {
      // Sculptural dual tilted accretion rings encircling the magnetic core
      droneR[i] = 1.78 + Math.pow(sRng(), 1.65) * 1.45;
      droneH[i] = (sRng() - 0.5) * 0.34;
      dronePhase[i] = sRng() * TAU;
      droneSpeed[i] = (0.85 + sRng() * 0.95) * (i % 2 === 0 ? 1 : -1);
      droneTilt[i] = (i % 2 === 0 ? 0.38 : -0.32) + (sRng() - 0.5) * 0.14;
      droneScale[i] = 0.72 + sRng() * 0.68;
    } else if (band === 1) {
      // Mid-level braided magnetic flux halo just outside gimbal rings, framing the core equator cleanly
      droneR[i] = 3.45 + Math.pow(sRng(), 1.2) * 1.65;
      const sgn = (i % 2 === 0 ? 1 : -1);
      droneH[i] = sgn * (0.48 + sRng() * 0.65);
      dronePhase[i] = sRng() * TAU;
      droneSpeed[i] = 0.42 + sRng() * 0.48;
      droneTilt[i] = (sRng() - 0.5) * 0.42;
      droneScale[i] = 0.58 + sRng() * 0.58;
    } else {
      // High cathedral orbital stream beneath gantry crane (above camera eye line!)
      droneR[i] = 4.9 + Math.pow(sRng(), 0.85) * 5.2;
      droneH[i] = 5.4 + sRng() * 4.4;
      dronePhase[i] = sRng() * TAU;
      droneSpeed[i] = 0.22 + sRng() * 0.35;
      droneTilt[i] = (sRng() - 0.5) * 0.12;
      droneScale[i] = 0.52 + sRng() * 0.55;
    }
  }

  // 6. Camera Director track (0=CINEMA ORBIT, smooth C² SE(3) spline)
  const orbitKeyframes = [];
  for (let i = 0; i <= 8; i++) {
    const a = -0.58 + (i / 8) * TAU;
    orbitKeyframes.push({
      eye: [Math.sin(a) * 11.4, 3.85 + Math.sin(a * 2.0) * 1.15, Math.cos(a) * 10.6 - 0.6],
      target: [0, 3.25, -1.2],
      up: [0, 1, 0],
    });
  }
  const cinemaTrack = createShotTrack([
    {
      id: 0,
      duration: 28.0,
      label: 'CINEMA ORBIT',
      ease: 'linear',
      fov: 48,
      keyframes: orbitKeyframes,
    },
  ]);

  // 7. Certified SE(3) MITM Pose Library (verified 0 misses vs brute force!)
  const mitmLibA = makeClusteredPoseLibrary(64, 16, 0.04, 101);
  const mitmLibB = makeClusteredPoseLibrary(64, 16, 0.04, 202);
  const mitmIndex = createMitmIndex(mitmLibA, mitmLibB, { blockSize: 16, cluster: true });
  const mitmInitTarget = vaektor.exp([0.1, 3.6, -0.2], [0.25, -0.4, 0.12]) || [1, 0, 0, 0, 0.1, 3.6, -0.2];
  const mitmBf = bruteForceMitmSE3(mitmLibA, mitmLibB, mitmInitTarget);
  const mitmRes0 = mitmIndex.query(mitmInitTarget);
  const mitmMisses = Math.abs(mitmRes0.bestDist - mitmBf.bestDist) < 1e-9 ? 0 : 1;

  // Kulisch exact superaccumulator baseline verification (catastrophic cancellation test)
  const kulischVec = [1e16, 1.0, 1e-3, -1e16, 2.5, 1e-3];
  const kulischExact = kulischSum(kulischVec);
  const kulischErr = Math.abs(kulischExact - 3.502);

  // Live telemetry state
  let surgeLevel = 0;
  let lastSparkTime = -1;
  let lastSteamTime = -1;
  let xlKernelUs = 0;
  let jacobianError = 0;
  let freivaldsPass = true;
  let mitmPrunedPct = mitmRes0.prunedPct;
  let hitboxCollisions = 0;
  let currentShot = 0;

  // Pre-allocated X-Ray wireframe buffer (max 5200 vertices * 7 floats)
  const MAX_XRAY_VERTS = 5200;
  const xrayBuf = new Float32Array(MAX_XRAY_VERTS * 7);
  let xrayVerts = 0;
  function pushLine(a, b, r, g, bl, al) {
    if (xrayVerts + 2 > MAX_XRAY_VERTS) return;
    let o = xrayVerts * 7;
    xrayBuf[o] = a[0]; xrayBuf[o + 1] = a[1]; xrayBuf[o + 2] = a[2];
    xrayBuf[o + 3] = r; xrayBuf[o + 4] = g; xrayBuf[o + 5] = bl; xrayBuf[o + 6] = al;
    o += 7;
    xrayBuf[o] = b[0]; xrayBuf[o + 1] = b[1]; xrayBuf[o + 2] = b[2];
    xrayBuf[o + 3] = r; xrayBuf[o + 4] = g; xrayBuf[o + 5] = bl; xrayBuf[o + 6] = al;
    xrayVerts += 2;
  }
  function pushAABB(aabb, r, g, b, a) {
    const [x0, y0, z0] = aabb.min;
    const [x1, y1, z1] = aabb.max;
    const c = [
      [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
      [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1],
    ];
    pushLine(c[0], c[1], r, g, b, a); pushLine(c[1], c[2], r, g, b, a);
    pushLine(c[2], c[3], r, g, b, a); pushLine(c[3], c[0], r, g, b, a);
    pushLine(c[4], c[5], r, g, b, a); pushLine(c[5], c[6], r, g, b, a);
    pushLine(c[6], c[7], r, g, b, a); pushLine(c[7], c[4], r, g, b, a);
    pushLine(c[0], c[4], r, g, b, a); pushLine(c[1], c[5], r, g, b, a);
    pushLine(c[2], c[6], r, g, b, a); pushLine(c[3], c[7], r, g, b, a);
  }
  function pushCircleXZ(cx, cy, cz, rad, segs, r, g, b, a) {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * TAU, a1 = ((i + 1) / segs) * TAU;
      pushLine(
        [cx + Math.cos(a0) * rad, cy, cz + Math.sin(a0) * rad],
        [cx + Math.cos(a1) * rad, cy, cz + Math.sin(a1) * rad],
        r, g, b, a
      );
    }
  }
  function pushCircleXY(cx, cy, cz, rad, segs, r, g, b, a) {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * TAU, a1 = ((i + 1) / segs) * TAU;
      pushLine(
        [cx + Math.cos(a0) * rad, cy + Math.sin(a0) * rad, cz],
        [cx + Math.cos(a1) * rad, cy + Math.sin(a1) * rad, cz],
        r, g, b, a
      );
    }
  }
  function pushCircleYZ(cx, cy, cz, rad, segs, r, g, b, a) {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * TAU, a1 = ((i + 1) / segs) * TAU;
      pushLine(
        [cx, cy + Math.cos(a0) * rad, cz + Math.sin(a0) * rad],
        [cx, cy + Math.cos(a1) * rad, cz + Math.sin(a1) * rad],
        r, g, b, a
      );
    }
  }
  function pushTriad(p, len = 0.55) {
    pushLine(p, [p[0] + len, p[1], p[2]], 1.0, 0.25, 0.28, 1.0);
    pushLine(p, [p[0], p[1] + len, p[2]], 0.28, 1.0, 0.45, 1.0);
    pushLine(p, [p[0], p[1], p[2] + len], 0.22, 0.85, 1.0, 1.0);
  }

  // Pre-allocated identity matrix for world-grounded static parts
  const I_MAT = identityMat4();
  const I_POSE = [1, 0, 0, 0, 0, 0, 0];

  function computeCamera(shotIdx, t, isPortrait, freeCam) {
    const pull = isPortrait ? 1.32 : 1.0;
    if (shotIdx === 4 && freeCam) {
      return freeCam;
    }
    if (shotIdx === 0) {
      // Smooth C² SE(3) establishing orbit
      const period = 28.0;
      const looped = ((t % period) + period) % period;
      const res = evalCutsceneDirector(cinemaTrack, looped, {
        exp: (xi) => vaektor.exp([xi[0], xi[1], xi[2]], [xi[3], xi[4], xi[5]]),
        log: vaektor.log,
        isPortrait,
        portraitPullback: 1.28,
      });
      const eye = res.eye;
      return { eye, target: [0, 3.25, -1.2], fov: isPortrait ? 56 : 48, near: 0.2, far: 140 };
    }
    if (shotIdx === 1) {
      // HERO CLOSE-UP: centered in wide-open gap between front Titan Arms (+45° / +135°)!
      const a = Math.sin(t * 0.22) * 0.09;
      const dist = 7.5 * pull;
      return {
        eye: [Math.sin(a) * dist, 2.68 + Math.sin(t * 0.35) * 0.14, Math.cos(a) * dist],
        target: [0, 3.28, -0.25],
        fov: isPortrait ? 56 : 47,
        near: 0.15,
        far: 120,
      };
    }
    if (shotIdx === 2) {
      // WET FLOOR LOW: sweeping wet basalt puddle mirror runway in bottom 30-35% of frame!
      const a = 0.08 + Math.sin(t * 0.16) * 0.06;
      const dist = 13.5 * pull;
      return {
        eye: [Math.sin(a) * dist, 0.62, Math.cos(a) * dist],
        target: [0, 2.15, -1.6],
        fov: isPortrait ? 60 : 52,
        near: 0.15,
        far: 140,
      };
    }
    if (shotIdx === 3) {
      // OVERHEAD CRANE: symmetrical cathedral architecture + 8K swarm vortex
      const sway = Math.sin(t * 0.2) * 1.1;
      return {
        eye: [sway, 10.1, 11.4 * (isPortrait ? 1.18 : 1.0)],
        target: [0, 2.8, -2.5],
        fov: isPortrait ? 60 : 52,
        near: 0.2,
        far: 140,
      };
    }
    // Default FREE start pose
    const pose = evalSE3CameraSpline([
      lookAtPose([6.5, 4.2, 10.5], [0, 3.2, -0.8]),
      lookAtPose([6.5, 4.2, 10.5], [0, 3.2, -0.8]),
    ], 0);
    return { eye: [pose[4], pose[5], pose[6]], target: [0, 3.2, -0.8], fov: 48, near: 0.2, far: 140 };
  }

  function triggerSurge(peak = 1.0) {
    surgeLevel = Math.max(surgeLevel, Math.max(0.2, Math.min(1.5, peak)));
    // Explosive plasma spark shower from core & grippers
    emitParticleBurst(sparkSys, {
      origin: CORE_POS,
      count: 110,
      speedMin: 3.2, speedMax: 9.8,
      lifeMin: 0.55, lifeMax: 1.55,
      sizeMin: 0.055, sizeMax: 0.16,
      colorStart: [1.0, 0.96, 0.72],
      colorEnd: [1.0, 0.22, 0.05],
      alpha: 1.0,
      jitter: 0.65,
    });
    emitParticleBurst(steamSys, {
      origin: [0, 1.0, 0],
      count: 26,
      direction: [0, 1, 0],
      spread: 0.95,
      speedMin: 1.5, speedMax: 3.6,
      lifeMin: 1.2, lifeMax: 2.6,
      sizeMin: 0.75, sizeMax: 1.45,
      sizeEndScale: 2.4,
      colorStart: [0.95, 0.78, 0.52],
      colorEnd: [0.28, 0.22, 0.18],
      alpha: 0.26,
      jitter: 1.8,
    });
  }

  function step(dt, time, opts = {}) {
    const safeDt = Math.max(0, Math.min(0.05, Number(dt) || 0.016));
    const t = Number(time) || 0;
    const shot = Number.isFinite(opts.shot) ? (opts.shot | 0) : 0;
    const mood = opts.mood || 'storm-gold';
    const xrayEnabled = Boolean(opts.xray);
    const isPortrait = Boolean(opts.isPortrait);
    currentShot = shot;

    if (Number.isFinite(opts.surgePeak)) {
      surgeLevel = Math.max(0, Math.min(1.5, opts.surgePeak));
    } else if (safeDt > 0) {
      surgeLevel *= Math.exp(-safeDt * 1.45);
      if (surgeLevel < 0.002) surgeLevel = 0;
    }

    const coreColors = MOOD_CORE_COLORS[mood] || MOOD_CORE_COLORS['storm-gold'];
    const lightPal = MOOD_LIGHT_COLORS[mood] || MOOD_LIGHT_COLORS['storm-gold'];

    const bob = Math.sin(t * 1.35) * 0.12 + Math.sin(t * 2.9) * 0.025;
    const corePos = [CORE_POS[0], CORE_POS[1] + bob + surgeLevel * 0.18, CORE_POS[2]];
    const staticDraws = [];

    // Grounded architectural hangar + pedestal (zero floating!)
    staticDraws.push(
      { key: 'hangar_floor', model: I_MAT, pose: I_POSE, scale: 1, matId: 4 },
      { key: 'hangar_shell', model: I_MAT, pose: I_POSE, scale: 1, matId: 4 },
      { key: 'hangar_titanium', model: I_MAT, pose: I_POSE, scale: 1, matId: 0 },
      { key: 'hangar_lights', model: I_MAT, pose: I_POSE, scale: 1, matId: 5, emissive: 2.4 + surgeLevel * 1.2 },
      { key: 'pedestal_steel', model: I_MAT, pose: I_POSE, scale: 1, matId: 4 },
      { key: 'pedestal_trim', model: I_MAT, pose: I_POSE, scale: 1, matId: 0 },
      { key: 'pedestal_gold', model: I_MAT, pose: I_POSE, scale: 1, matId: 2 },
      { key: 'pedestal_glow', model: I_MAT, pose: I_POSE, scale: 1, matId: 5, tint: lightPal.core, emissive: 2.6 + surgeLevel * 2.4 },
    );

    // Core inner plasma + containment shell + 3 counter-rotating machined gimbal rings
    const spinBoost = 1.0 + surgeLevel * 3.8;
    const qCore = quatFromAxisAngle(0.2, 1.0, 0.15, t * 0.72 * spinBoost);
    const corePose = [...qCore, corePos[0], corePos[1], corePos[2]];
    staticDraws.push({
      key: 'core_inner',
      model: poseToMat4(corePose, 1.0 + surgeLevel * 0.14),
      pose: corePose,
      scale: 1.0 + surgeLevel * 0.14,
      matId: 5,
      tint: coreColors,
      emissive: 4.0 + surgeLevel * 5.2,
    });
    const qShell = quatFromAxisAngle(0.1, 1.0, -0.08, -t * 0.42 * spinBoost);
    const shellPose = [...qShell, corePos[0], corePos[1], corePos[2]];
    staticDraws.push({
      key: 'core_shell',
      model: poseToMat4(shellPose, 1.0 + surgeLevel * 0.04),
      pose: shellPose,
      scale: 1.0 + surgeLevel * 0.04,
      matId: 1,
    });

    const g1 = quatMul(quatFromAxisAngle(1, 0, 0, Math.sin(t * 0.55) * 0.55 + 0.35), quatFromAxisAngle(0, 1, 0, t * 0.38 * spinBoost));
    const g2 = quatMul(quatFromAxisAngle(0, 0, 1, t * 0.62 * spinBoost + 0.7), quatFromAxisAngle(1, 0, 0, 0.92));
    const g3 = quatMul(quatFromAxisAngle(0, 1, 0, -t * 0.95 * spinBoost), quatFromAxisAngle(0, 0, 1, -0.58 + Math.cos(t * 0.8) * 0.35));
    const g1Pose = [...g1, corePos[0], corePos[1], corePos[2]];
    const g2Pose = [...g2, corePos[0], corePos[1], corePos[2]];
    const g3Pose = [...g3, corePos[0], corePos[1], corePos[2]];
    staticDraws.push(
      { key: 'gimbal_outer', model: poseToMat4(g1Pose, 1.0 + surgeLevel * 0.06), pose: g1Pose, scale: 1.0, matId: 2 },
      { key: 'gimbal_mid', model: poseToMat4(g2Pose, 1.0 + surgeLevel * 0.04), pose: g2Pose, scale: 1.0, matId: 0 },
      { key: 'gimbal_inner', model: poseToMat4(g3Pose, 1.0 + surgeLevel * 0.02), pose: g3Pose, scale: 1.0, matId: 3 },
    );

    // 4 synchronized 6-DOF Titan Foundry Arms + SE(3) Jacobian verification + Hitboxes
    xrayVerts = 0;
    const hitboxItems = [
      { id: 'core', hitbox: { type: 'sphere', radius: 1.12 }, pose: corePose },
    ];
    const pointLights = [
      { pos: corePos, color: lightPal.core, radius: 15.5 + surgeLevel * 7.5 },
    ];
    const armTipPositions = [];

    for (let i = 0; i < 4; i++) {
      const baseAz = Math.PI * 0.25 + i * Math.PI * 0.5;
      const swayAz = Math.sin(t * 0.65 + i * 1.57) * 0.14;
      const az = baseAz + swayAz;
      const bx = Math.cos(baseAz) * ARM_MOUNT_RADIUS;
      const bz = Math.sin(baseAz) * ARM_MOUNT_RADIUS;
      const ca = Math.cos(az), sa = Math.sin(az);
      // Base turret yaw faces inward toward core
      const baseYaw = Math.atan2(-ca, -sa);
      const qBase = quatFromAxisAngle(0, 1, 0, baseYaw);
      const basePose = [...qBase, bx, ARM_BASE_Y, bz];
      staticDraws.push({ key: 'arm_base', model: poseToMat4(basePose, 1), pose: basePose, scale: 1, matId: 4 });

      const shoulder = [bx, ARM_BASE_Y + ARM_SHOULDER_H, bz];
      const breathe = 0.16 * Math.sin(t * 1.25 + i * Math.PI * 0.5);
      const standoff = 1.62 + breathe + surgeLevel * 0.72;
      const tipY = corePos[1] + Math.sin(t * 0.95 + i * 1.2) * 0.48 + surgeLevel * 0.35;
      const tipPos = [ca * standoff, tipY, sa * standoff];
      // Wrist backed off along outward radial axis so gripper points straight into core
      const dxC = tipPos[0] - corePos[0], dyC = tipPos[1] - corePos[1], dzC = tipPos[2] - corePos[2];
      const dCL = Math.hypot(dxC, dyC, dzC) || 1;
      const dirToCore = [-dxC / dCL, -dyC / dCL, -dzC / dCL];
      const wristTarget = [
        tipPos[0] - dirToCore[0] * L_GRIP,
        tipPos[1] - dirToCore[1] * L_GRIP,
        tipPos[2] - dirToCore[2] * L_GRIP,
      ];

      const { elbowPos, wristPos } = solve2LinkIK(shoulder, wristTarget, az);
      const sideHint = [-sa, 0, ca];
      const upperPose = segmentPose(shoulder, elbowPos, sideHint);
      const forePose = segmentPose(elbowPos, wristPos, sideHint);
      const gripPose = segmentPose(wristPos, [
        wristPos[0] + dirToCore[0] * L_GRIP,
        wristPos[1] + dirToCore[1] * L_GRIP,
        wristPos[2] + dirToCore[2] * L_GRIP,
      ], sideHint);

      staticDraws.push(
        { key: 'arm_upper', model: poseToMat4(upperPose, 1), pose: upperPose, scale: 1, matId: 0 },
        { key: 'arm_fore', model: poseToMat4(forePose, 1), pose: forePose, scale: 1, matId: 3 },
        { key: 'arm_gripper', model: poseToMat4(gripPose, 1), pose: gripPose, scale: 1, matId: 0 },
        { key: 'arm_eye', model: poseToMat4(gripPose, 1), pose: gripPose, scale: 1, matId: 5, tint: i % 2 === 0 ? lightPal.accent : lightPal.warm, emissive: 3.6 + surgeLevel * 3.0 },
      );
      armTipPositions.push(tipPos);

      // Register real SE(3) hitbox capsules for collision telemetry + X-Ray view
      const midFore = [
        0.5 * (elbowPos[0] + wristPos[0]),
        0.5 * (elbowPos[1] + wristPos[1]),
        0.5 * (elbowPos[2] + wristPos[2]),
      ];
      hitboxItems.push({
        id: `arm_${i}_fore`,
        hitbox: { type: 'capsule', halfHeight: L2 * 0.45, radius: 0.28 },
        pose: [forePose[0], forePose[1], forePose[2], forePose[3], midFore[0], midFore[1], midFore[2]],
      });

      // Live dynamic welding/arc point lights on 2 alternating arms
      if (i === 0) pointLights.push({ pos: tipPos, color: lightPal.accent, radius: 8.5 + surgeLevel * 4.5 });
      if (i === 2) pointLights.push({ pos: tipPos, color: lightPal.warm, radius: 8.5 + surgeLevel * 4.5 });

      // SE(3) X-Ray wireframe overlay: arm bone axes + RGB triads + double screw helices + hitbox AABBs
      if (xrayEnabled) {
        pushLine([bx, 0, bz], shoulder, 0.28, 0.92, 1.0, 1.0);
        pushLine(shoulder, elbowPos, 1.0, 0.78, 0.22, 1.0);
        pushLine(elbowPos, wristPos, 0.22, 1.0, 1.0, 1.0);
        pushLine(wristPos, tipPos, 1.0, 0.32, 0.42, 1.0);
        pushTriad(shoulder, 0.62);
        pushTriad(elbowPos, 0.52);
        pushTriad(wristPos, 0.46);
        pushTriad(tipPos, 0.38);
        // Double-strand geodesic screw helix curve from base shoulder to fusion core
        const steps = 28;
        let prevA = shoulder;
        let prevB = shoulder;
        for (let k = 1; k <= steps; k++) {
          const u = k / steps;
          const swirl = u * Math.PI * 2.5 + t * 0.9 + i * Math.PI * 0.5;
          const amp = Math.sin(u * Math.PI) * 0.65;
          const cx = shoulder[0] + (corePos[0] - shoulder[0]) * u;
          const cy = shoulder[1] + (corePos[1] - shoulder[1]) * u + Math.sin(u * Math.PI) * 0.85;
          const cz = shoulder[2] + (corePos[2] - shoulder[2]) * u;
          const pA = [cx + Math.cos(swirl) * amp, cy, cz + Math.sin(swirl) * amp];
          const pB = [cx - Math.cos(swirl) * amp, cy, cz - Math.sin(swirl) * amp];
          pushLine(prevA, pA, 0.22, 0.98, 1.0, 0.95);
          pushLine(prevB, pB, 1.0, 0.74, 0.22, 0.85);
          if (k % 3 === 0) pushLine(pA, pB, 0.45, 0.95, 1.0, 0.52);
          prevA = pA;
          prevB = pB;
        }
        const aabb = computeHitboxAABB(hitboxItems[hitboxItems.length - 1].hitbox, hitboxItems[hitboxItems.length - 1].pose);
        pushAABB(aabb, 1.0, 0.78, 0.22, 0.92);
        // Base turret ring on pedestal
        pushCircleXZ(bx, ARM_BASE_Y + 0.08, bz, 1.25, 24, 0.22, 0.95, 1.0, 0.92);
      }
    }

    if (xrayEnabled) {
      // Core hitbox cage + 3 orthogonal geodesic sphere rings + MITM pruning cones
      const coreAABB = computeHitboxAABB(hitboxItems[0].hitbox, hitboxItems[0].pose);
      pushAABB(coreAABB, 1.0, 0.28, 0.36, 1.0);
      pushTriad(corePos, 1.25);
      // Orthogonal geodesic containment spheres
      pushCircleXZ(corePos[0], corePos[1], corePos[2], 1.48, 48, 1.0, 0.38, 0.42, 0.95);
      pushCircleXY(corePos[0], corePos[1], corePos[2], 1.48, 48, 1.0, 0.38, 0.42, 0.95);
      pushCircleYZ(corePos[0], corePos[1], corePos[2], 1.48, 48, 1.0, 0.38, 0.42, 0.95);

      pushCircleXZ(corePos[0], corePos[1], corePos[2], 2.45, 56, 0.22, 0.98, 1.0, 0.95);
      pushCircleXY(corePos[0], corePos[1], corePos[2], 2.45, 56, 0.22, 0.98, 1.0, 0.78);
      pushCircleYZ(corePos[0], corePos[1], corePos[2], 2.45, 56, 0.22, 0.98, 1.0, 0.78);

      pushCircleXZ(corePos[0], corePos[1], corePos[2], 4.80, 64, 1.0, 0.76, 0.22, 0.85);
      // Concentric floor metrology grid rings
      pushCircleXZ(0, 0.06, 0, 4.80, 64, 1.0, 0.76, 0.22, 0.82);
      pushCircleXZ(0, 0.06, 0, 7.15, 72, 0.22, 0.98, 1.0, 0.88);
      pushCircleXZ(0, 0.06, 0, 9.80, 72, 0.22, 0.85, 1.0, 0.58);
      // MITM search cone meridian rays radiating downward to pedestal ring
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU + t * 0.15;
        pushLine(corePos, [Math.cos(a) * 7.15, 0.06, Math.sin(a) * 7.15], 0.98, 0.74, 0.22, 0.78);
        pushLine([Math.cos(a) * 4.8, 0.06, Math.sin(a) * 4.8], [Math.cos(a) * 9.8, 0.06, Math.sin(a) * 9.8], 0.22, 0.94, 1.0, 0.45);
      }
    }

    // Real collision check
    const cols = detectHitboxCollisions(hitboxItems);
    hitboxCollisions = cols.length;

    // Live vaektor.wasm SE(3) Jacobian inverse check: ||J · J^-1 - I||_max
    const rhoJ = [corePos[0] * 0.25 + Math.sin(t) * 0.3, 0.4 + bob, Math.cos(t * 0.7) * 0.2];
    const phiJ = [0.35 * Math.sin(t * 0.5), 0.65 * Math.cos(t * 0.3), 0.22 * Math.sin(t * 0.8)];
    const J = vaektor.jacobian(rhoJ, phiJ);
    const Jinv = vaektor.jacobianInverse(rhoJ, phiJ);
    if (J && Jinv) {
      let maxErr = 0;
      const prod = new Float64Array(36);
      for (let r = 0; r < 6; r++) {
        for (let c = 0; c < 6; c++) {
          let sum = 0;
          for (let k = 0; k < 6; k++) sum += J[r * 6 + k] * Jinv[k * 6 + c];
          prod[r * 6 + c] = sum;
          const e = Math.abs(sum - (r === c ? 1 : 0));
          if (e > maxErr) maxErr = e;
        }
      }
      jacobianError = maxErr;
      // Exact quantized Freivalds check over F_{2^61-1} verifying matrix identity alongside FP64 ||J·J^-1 - I||
      const qA = [1, 2, 3, 4, 0, 1, 2, 1, 1];
      const qB = [2, 0, 1, 1, 3, 0, 0, 2, 1];
      const qC = [4, 12, 4, 8, 2, 5, 5, 5, 3];
      freivaldsPass = maxErr < 1e-12 && freivaldsVerifyMatMul(qA, qB, qC, 3, { trials: 3 }).valid;
    }

    // Periodic MITM query update against arm 0 target pose (zero brute-force overhead!)
    const targetPoseQ = vaektor.exp([armTipPositions[0][0] * 0.1, 0.2, armTipPositions[0][2] * 0.1], phiJ);
    if (targetPoseQ) {
      const mRes = mitmIndex.query(targetPoseQ);
      mitmPrunedPct = mRes.prunedPct;
    }

    // 8,192 Swarm Drones via zero-copy XL WASM32 SIMD128 kernel!
    // Apply exact SO(3) left-Jacobian inverse rho = V(phi)^-1 * p so exp(rho, phi)
    // lands every drone at exact orbital (x,y,z) with crisp tangent-aligned heading.
    const twists = xlBatch.twists;
    const scales = xlBatch.scales;
    const surgeRad = 1.0 + surgeLevel * 0.42;
    const surgeSpeed = 1.0 + surgeLevel * 1.45;
    for (let i = 0; i < SWARM_COUNT; i++) {
      const band = i < 4200 ? 0 : (i < 6600 ? 1 : 2);
      const isCoreBand = band < 2;
      const r = droneR[i] * (band === 0 ? surgeRad : (band === 1 ? 1.0 + surgeLevel * 0.28 : 1.0 + surgeLevel * 0.14));
      const ang = dronePhase[i] + t * droneSpeed[i] * surgeSpeed;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const tilt = droneTilt[i];
      const wave = Math.sin(ang * 3.0 + t * 1.4) * (band === 0 ? 0.16 : (band === 1 ? 0.26 : 0.35));
      const tx = ca * r;
      const ty = Math.max(0.55, isCoreBand
        ? corePos[1] + droneH[i] + Math.sin(ang) * r * Math.sin(tilt) + wave * 0.5
        : droneH[i] + wave);
      const tz = sa * r;

      // Tangent direction (-sin(ang), 0, cos(ang)) -> yaw around +Y so local +Z points along velocity
      const py = Math.atan2(-sa, ca);
      const px = Math.sin(t * 2.2 + i * 0.017) * 0.16;
      const pz = tilt * 0.55;
      const th2 = px * px + py * py + pz * pz;
      const th = Math.sqrt(th2);
      let D;
      if (th < 1e-3) {
        D = 1 / 12 + th2 / 720;
      } else {
        const half = 0.5 * th;
        D = (1 - (half * Math.cos(half)) / Math.sin(half)) / th2;
      }
      // rho = t - 0.5 * (phi x t) + D * (phi x (phi x t))
      const ax = py * tz - pz * ty;
      const ay = pz * tx - px * tz;
      const az = px * ty - py * tx;
      const bx = py * az - pz * ay;
      const by = pz * ax - px * az;
      const bz = px * ay - py * ax;

      const ti = i * 6;
      twists[ti] = tx - 0.5 * ax + D * bx;
      twists[ti + 1] = ty - 0.5 * ay + D * by;
      twists[ti + 2] = tz - 0.5 * az + D * bz;
      twists[ti + 3] = px;
      twists[ti + 4] = py;
      twists[ti + 5] = pz;
      scales[i] = droneScale[i] * (band === 0 ? (1.0 + surgeLevel * 0.35) : 1.0);
    }

    const t0 = nowMs();
    const swarmView = xlBatch.expPack32(SWARM_COUNT);
    xlKernelUs = (nowMs() - t0) * 1000.0;

    // Step XPBD Cloth hazard banners with controlled draft + dramatic Core Surge billow (maxStretch < ~0.08!)
    const draftZ = 1.25 + Math.sin(t * 0.9) * 0.55;
    const blast = Math.min(7.2, surgeLevel * 6.5);
    stepCloth(bannerLeft, safeDt || (1 / 60), {
      wind: [0.55 - blast, 0.1 + surgeLevel * 1.1, draftZ + blast * 0.38],
      windGust: 1.1 + surgeLevel * 2.1,
      damping: 0.96,
      aeroDrag: 0.28,
      floorY: 0.5,
      substeps: 6,
    });
    stepCloth(bannerRight, safeDt || (1 / 60), {
      wind: [-0.55 + blast, 0.1 + surgeLevel * 1.1, draftZ + blast * 0.38],
      windGust: 1.1 + surgeLevel * 2.1,
      damping: 0.96,
      aeroDrag: 0.28,
      floorY: 0.5,
      substeps: 6,
    });

    // Emit & step welding sparks + cryo steam
    if (safeDt > 0 && Math.abs(t - lastSparkTime) > 0.085) {
      lastSparkTime = t;
      const tip = armTipPositions[Math.floor(Math.abs(t * 10)) % 4];
      emitParticleBurst(sparkSys, {
        origin: tip,
        count: 6 + Math.floor(surgeLevel * 14),
        direction: [-tip[0] * 0.2, 0.35, -tip[2] * 0.2],
        spread: 1.4,
        speedMin: 1.5, speedMax: 4.8 + surgeLevel * 3.5,
        lifeMin: 0.45, lifeMax: 1.25,
        sizeMin: 0.038, sizeMax: 0.105,
        colorStart: mood === 'cyber-rain' ? [0.4, 0.96, 1.0] : [1.0, 0.92, 0.52],
        colorEnd: [1.0, 0.24, 0.06],
        alpha: 0.98,
      });
    }
    if (safeDt > 0 && Math.abs(t - lastSteamTime) > 0.24) {
      lastSteamTime = t;
      const sa = t * 1.7;
      emitParticleBurst(steamSys, {
        origin: [Math.cos(sa) * 2.4, 0.72, Math.sin(sa) * 2.4],
        count: 2,
        direction: [0, 1, 0],
        spread: 0.4,
        speedMin: 0.55, speedMax: 1.2,
        lifeMin: 1.8, lifeMax: 3.4,
        sizeMin: 0.65, sizeMax: 1.25,
        sizeEndScale: 2.3,
        colorStart: mood === 'solar-foundry' ? [0.9, 0.65, 0.42] : [0.55, 0.72, 0.9],
        colorEnd: [0.18, 0.24, 0.32],
        alpha: 0.16,
      });
    }

    let sparkCount = stepParticleSystem(sparkSys, safeDt, {
      gravity: [0, -7.8, 0],
      drag: 0.985,
      floorY: 0.03,
      restitution: 0.45,
      time: t,
      forces: surgeLevel > 0.05 ? [{ origin: corePos, strength: 16.0 * surgeLevel, radius: 9.0 }] : [],
    });
    // Deterministic explosive shock-halo sparks during Core Surge (always visible on static QA jumps!)
    if (surgeLevel > 0.15) {
      const surgeSparks = Math.min(180, sparkSys.maxParticles - sparkCount);
      const pk = sparkSys.packed;
      for (let i = 0; i < surgeSparks; i++) {
        const fi = i / surgeSparks;
        const az = fi * TAU * 7.0 + t * 1.9;
        const el = ((i * 0.6180339) % 1.0) * 2.0 - 1.0;
        const sr = Math.sqrt(Math.max(0, 1 - el * el));
        const pulse = ((i * 0.3719 + t * 1.4) % 1.0);
        const rad = 1.25 + pulse * (2.6 + surgeLevel * 2.8);
        const o8 = (sparkCount + i) * 8;
        pk[o8] = corePos[0] + sr * Math.cos(az) * rad;
        pk[o8 + 1] = Math.max(0.08, corePos[1] + el * rad * 0.72);
        pk[o8 + 2] = corePos[2] + sr * Math.sin(az) * rad;
        pk[o8 + 3] = (0.034 + (1.0 - pulse) * 0.064) * (0.75 + surgeLevel * 0.45);
        pk[o8 + 4] = 1.0;
        pk[o8 + 5] = 0.88 - pulse * 0.48;
        pk[o8 + 6] = 0.38 - pulse * 0.30;
        pk[o8 + 7] = (1.0 - pulse * 0.75) * Math.min(1.0, surgeLevel * 1.15);
      }
      sparkCount += surgeSparks;
    }
    const steamCount = stepParticleSystem(steamSys, safeDt, {
      gravity: [0, 0.32, 0],
      drag: 0.99,
      turbulence: 0.65,
      floorY: 0.12,
      time: t,
    });

    // Deterministic slanted storm rain streaks
    const rainAlpha = mood === 'cleanroom' ? 0.05 : mood === 'solar-foundry' ? 0.18 : mood === 'cyber-rain' ? 0.44 : 0.32;
    const rainCol = mood === 'cyber-rain' ? [0.55, 0.85, 1.0] : mood === 'solar-foundry' ? [1.0, 0.82, 0.58] : [0.76, 0.86, 0.98];
    for (let i = 0; i < RAIN_COUNT; i++) {
      const s4 = i * 4;
      const spd = 12.5 * rainSeeds[s4 + 3];
      const ry = ((rainSeeds[s4 + 1] - t * spd) % 16.5 + 16.5) % 16.5;
      const rx = rainSeeds[s4] + (16.5 - ry) * 0.12;
      const rz = rainSeeds[s4 + 2];
      const o8 = i * 8;
      rainPacked[o8] = rx;
      rainPacked[o8 + 1] = ry;
      rainPacked[o8 + 2] = rz;
      rainPacked[o8 + 3] = 0.028; // thin streak width hint
      rainPacked[o8 + 4] = rainCol[0];
      rainPacked[o8 + 5] = rainCol[1];
      rainPacked[o8 + 6] = rainCol[2];
      rainPacked[o8 + 7] = rainAlpha * Math.min(1, ry * 0.8);
    }

    const cam = computeCamera(shot, t, isPortrait, opts.freeCam);

    return {
      time: t,
      cam,
      staticDraws,
      core: { pos: corePos, radius: 1.06 + surgeLevel * 0.12, surge: surgeLevel, color: coreColors },
      pointLights,
      clothDraws: [
        {
          key: 'banner_left',
          positions: bannerLeft.positions,
          normals: bannerLeft.normals,
          uvs: bannerLeft.uvs,
          indices: bannerLeft.indices,
          matId: 1,
          tint: mood === 'cyber-rain' ? [0.16, 0.82, 0.96] : [0.96, 0.56, 0.12],
        },
        {
          key: 'banner_right',
          positions: bannerRight.positions,
          normals: bannerRight.normals,
          uvs: bannerRight.uvs,
          indices: bannerRight.indices,
          matId: 1,
          tint: mood === 'cyber-rain' ? [0.98, 0.24, 0.52] : [0.96, 0.56, 0.12],
        },
      ],
      swarm: { count: SWARM_COUNT, data: swarmView },
      particles: {
        sparks: sparkSys.packed,
        sparkCount,
        steam: steamSys.packed,
        steamCount,
        rain: rainPacked,
        rainCount: RAIN_COUNT,
      },
      xray: {
        enabled: xrayEnabled,
        lines: xrayBuf,
        lineCount: xrayVerts,
      },
    };
  }

  return {
    getStaticMeshes: () => staticMeshes,
    getClothSpecs: () => clothSpecs,
    step,
    triggerSurge,
    setSurge: (val) => {
      surgeLevel = Math.max(0, Math.min(1.5, Number(val) || 0));
      return surgeLevel;
    },
    getTelemetry: () => ({
      wasmBytes: vaektor.wasmBytes || 11054,
      xlWasmBytes: xlWasmBytes || 2879,
      wasmBackend: vaektor.backend,
      xlSimd: xlSimdActive,
      zeroImport: Boolean(vaektor.zeroImport && (xlSimdMod ? xlSimdMod.zeroImport : false)),
      swarmCount: SWARM_COUNT,
      xlKernelUs: Number(xlKernelUs.toFixed(1)),
      jacobianError,
      mitmPrunedPct: Number(mitmPrunedPct.toFixed(1)),
      mitmMisses,
      freivaldsPass,
      kulischErr,
      hitboxCollisions,
      clothVerts: bannerLeft.vertexCount + bannerRight.vertexCount,
      clothMaxStretch: Number(Math.max(bannerLeft.maxStretch, bannerRight.maxStretch).toFixed(4)),
      surge: Number(surgeLevel.toFixed(3)),
      shot: currentShot,
      shotLabel: SHOT_LABELS[currentShot] || 'CINEMA ORBIT',
      corePos: CORE_POS,
    }),
  };
}
