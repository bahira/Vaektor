// VÆKTOR CHRONICLES — THE HOUSE ALWAYS WINS (Duel of the Obsidian Krayt)
// 100% Zero-Three.js Raw WebGL2 HDR 52s cinematic duel using:
//   - RigMesh-3D dual-view 20-bone GPU-DQS characters (Kaelen Vance, Vexis Khor, Overlord Gorrak)
//   - 6.3 KB 0-import XL WASM32 SIMD128 acceleration (vaektor-xl-holostack.wasm)
//   - Wet basalt puddle-modulated planar SSR floor + molten cooling scorches
//   - Instanced PBR bar/shelves/bottles/throne/crates/blast door (drastically fewer draws!)
//   - Mathematically locked blade-on-blade X-cross contact, swept trails, anamorphic flare & GPU sparks.

import {
  createGL2,
  createPostFX,
  createOrbitCamera,
  createInstancedMesh,
  createSkinnedRenderer,
  createPBRTextureBundle,
  createLineBatch,
  createParticleRenderer,
  geoBox,
  geoChamferBox,
  geoCylinder,
  geoTorusRing,
  geoHexRing,
  geoSphere,
  mat4LookAt,
  mat4Perspective,
  mat4Mul,
  mat4Invert,
} from '../vaektor-gl2.mjs';
import {
  imgToVaektor,
  imageSourceToRGBA,
  sampleArticulatedPose,
  loadHoloStackXl,
} from '../engine/img-to-vaektor.mjs';
import {
  DURATION,
  BEATS,
  LAYOUT,
  evaluateTimeline,
  evalBottles,
  evalCards,
  evalScorches,
  getBottleCount,
} from './choreography.mjs';
import {
  createCantinaTextures,
  createCantinaFloor,
  createTexturedQuad,
  createSaberSystem,
} from './cantina-shaders.mjs';
import { createDuelAudio } from './audio.mjs';

const canvas = document.getElementById('hawCanvas');
const el = (id) => document.getElementById(id);

const { gl } = createGL2(canvas, { antialias: true, powerPreference: 'high-performance' });
const post = createPostFX(gl, {
  samples: 4,
  depthEffects: true,
  threshold: 0.92,
  knee: 0.44,
  bloomTight: 0.42,
  bloomWide: 0.28,
  exposure: 1.08,
});
const cam = createOrbitCamera(canvas, {
  target: [0.1, 1.32, -0.6],
  dist: 5.2,
  yaw: 0.12,
  pitch: 0.16,
  minDist: 1.8,
  maxDist: 14.0,
});

const texLib = createCantinaTextures(gl);
const floor = createCantinaFloor(gl);
const signQuad = createTexturedQuad(gl, 'textured');
const hazardQuad = createTexturedQuad(gl, 'textured');
const portalQuad = createTexturedQuad(gl, 'portal');
const flareQuad = createTexturedQuad(gl, 'flare');
const velvetQuad = createTexturedQuad(gl, 'textured');
const sabers = createSaberSystem(gl);
const lines = createLineBatch(gl, 4096);
const particles = createParticleRenderer(gl, 1024);
const audio = createDuelAudio();

// Real per-frame telemetry counters
let drawCount = 0;
let triCount = 0;
function countDraw(tris) {
  drawCount++;
  triCount += tris;
}

// Quaternion helpers ([qx, qy, qz, qw] for createInstancedMesh, [qw, qx, qy, qz] for createSkinnedRenderer)
function qXYZWFromEuler(rx, ry, rz) {
  const cx = Math.cos(rx * 0.5), sx = Math.sin(rx * 0.5);
  const cy = Math.cos(ry * 0.5), sy = Math.sin(ry * 0.5);
  const cz = Math.cos(rz * 0.5), sz = Math.sin(rz * 0.5);
  return [
    sx * cy * cz + cx * sy * sz,
    cx * sy * cz - sx * cy * sz,
    cx * cy * sz + sx * sy * cz,
    cx * cy * cz - sx * sy * sz,
  ];
}
function qWXYZFromYaw(yaw) {
  const h = yaw * 0.5;
  return [Math.cos(h), 0, Math.sin(h), 0];
}
function quatFromToZ(dir) {
  const l = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const x = dir[0] / l, y = dir[1] / l, z = dir[2] / l;
  if (z > 0.9999) return [0, 0, 0, 1];
  if (z < -0.9999) return [0, 1, 0, 0];
  const ax = -y, ay = x, az = 0;
  const al = Math.hypot(ax, ay, az) || 1;
  const ang = Math.acos(Math.max(-1, Math.min(1, z)));
  const s = Math.sin(ang * 0.5) / al;
  return [ax * s, ay * s, az * s, Math.cos(ang * 0.5)];
}
// geoCylinder() in vaektor-gl2.mjs is Z-axis aligned; rotate vertices -90° around X so local +Z becomes upright +Y
function geoCylinderY(rTop = 0.5, rBot = 0.5, len = 1.0, segs = 20, caps = true, yOff = 0) {
  const g = geoCylinder(rTop, rBot, len, segs, caps, yOff);
  const p = g.positions, n = g.normals;
  for (let i = 0; i < p.length; i += 3) {
    const py = p[i + 1], pz = p[i + 2];
    p[i + 1] = pz;
    p[i + 2] = -py;
    const ny = n[i + 1], nz = n[i + 2];
    n[i + 1] = nz;
    n[i + 2] = -ny;
  }
  return g;
}
function rotYVec(v, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
}
function add3(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function scale3(v, s) { return [v[0] * s, v[1] * s, v[2] * s]; }
function norm3(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
function lerp3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
function hash01(seed) { const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }

function packInst(mesh, idx, q, p, s, rgb, emissive = 0.0) {
  const o = idx * 12;
  mesh.data[o] = q[0]; mesh.data[o + 1] = q[1]; mesh.data[o + 2] = q[2]; mesh.data[o + 3] = q[3];
  mesh.data[o + 4] = p[0]; mesh.data[o + 5] = p[1]; mesh.data[o + 6] = p[2]; mesh.data[o + 7] = s;
  mesh.data[o + 8] = rgb[0]; mesh.data[o + 9] = rgb[1]; mesh.data[o + 10] = rgb[2]; mesh.data[o + 11] = emissive;
}

// ---------------------------------------------------------------------------
// Instanced Cantina Architecture & PBR Props (exact upright Y-axis silhouettes, ultra-low draw calls!)
// ---------------------------------------------------------------------------
const FOG_COL = [0.020, 0.022, 0.036];
const daisMesh = createInstancedMesh(gl, geoHexRing(1.55, 2.05, 0.38, 8), 4, { colored: true, metalness: 0.72, roughness: 0.28, fogCol: FOG_COL, fogDensity: 0.032 });
const repulsorMesh = createInstancedMesh(gl, geoTorusRing(1.75, 0.042, 48, 10), 4, { colored: true, metalness: 0.22, roughness: 0.16, fogCol: FOG_COL, fogDensity: 0.02 });
const cardMesh = createInstancedMesh(gl, geoBox(0.088, 0.004, 0.128), 36, { colored: true, metalness: 0.65, roughness: 0.22, fogCol: FOG_COL, fogDensity: 0.028 });
// Sleek machined lightsaber hilt (Z-axis aligned so quatFromToZ(bladeDir) aligns blade & emitter to 1e-6!)
const hiltMesh = createInstancedMesh(gl, geoCylinder(0.017, 0.021, 0.24, 18, true, 0.02), 4, { colored: true, metalness: 0.94, roughness: 0.16, fogCol: FOG_COL, fogDensity: 0.02 });
const wallBack = createInstancedMesh(gl, geoBox(14.0, 6.2, 0.35), 2, { colored: true, metalness: 0.28, roughness: 0.62, fogCol: FOG_COL, fogDensity: 0.042 });
const wallSide = createInstancedMesh(gl, geoBox(0.35, 6.2, 13.0), 2, { colored: true, metalness: 0.30, roughness: 0.60, fogCol: FOG_COL, fogDensity: 0.042 });
const blastDoor = createInstancedMesh(gl, geoChamferBox(2.9, 4.4, 0.38, 0.05), 1, { colored: true, metalness: 0.72, roughness: 0.36, fogCol: FOG_COL, fogDensity: 0.032 });
const barCounter = createInstancedMesh(gl, geoChamferBox(0.95, 1.04, 6.2, 0.05), 1, { colored: true, metalness: 0.32, roughness: 0.44, fogCol: FOG_COL, fogDensity: 0.032 });
const barTop = createInstancedMesh(gl, geoChamferBox(1.18, 0.09, 6.4, 0.03), 1, { colored: true, metalness: 0.58, roughness: 0.20, fogCol: FOG_COL, fogDensity: 0.025 });
const shelfPlank = createInstancedMesh(gl, geoChamferBox(0.46, 0.06, 5.8, 0.015), 3, { colored: true, metalness: 0.28, roughness: 0.48, fogCol: FOG_COL, fogDensity: 0.032 });
const neonBar = createInstancedMesh(gl, geoBox(0.05, 0.045, 5.7), 4, { colored: true, metalness: 0.1, roughness: 0.15, fogCol: FOG_COL, fogDensity: 0.015 });
const sconceStrip = createInstancedMesh(gl, geoBox(0.06, 3.6, 0.06), 6, { colored: true, metalness: 0.1, roughness: 0.18, fogCol: FOG_COL, fogDensity: 0.015 });
const doorFrame = createInstancedMesh(gl, geoChamferBox(0.32, 3.35, 0.55, 0.04), 2, { colored: true, metalness: 0.78, roughness: 0.30, fogCol: FOG_COL, fogDensity: 0.03 });
const doorHeader = createInstancedMesh(gl, geoChamferBox(0.48, 0.42, 3.1, 0.04), 1, { colored: true, metalness: 0.78, roughness: 0.30, fogCol: FOG_COL, fogDensity: 0.03 });
const crateMesh = createInstancedMesh(gl, geoChamferBox(0.62, 0.62, 0.62, 0.05), 14, { colored: true, metalness: 0.35, roughness: 0.58, fogCol: FOG_COL, fogDensity: 0.035 });
const throneBack = createInstancedMesh(gl, geoChamferBox(2.55, 1.55, 0.38, 0.09), 1, { colored: true, metalness: 0.14, roughness: 0.72, fogCol: FOG_COL, fogDensity: 0.03 });
const seatPad = createInstancedMesh(gl, geoChamferBox(2.35, 0.34, 1.55, 0.08), 1, { colored: true, metalness: 0.10, roughness: 0.70, fogCol: FOG_COL, fogDensity: 0.03 });
const throneArm = createInstancedMesh(gl, geoChamferBox(0.30, 0.58, 1.42, 0.07), 2, { colored: true, metalness: 0.18, roughness: 0.65, fogCol: FOG_COL, fogDensity: 0.03 });
const pillarMesh = createInstancedMesh(gl, geoChamferBox(0.68, 6.2, 0.68, 0.07), 4, { colored: true, metalness: 0.68, roughness: 0.32, fogCol: FOG_COL, fogDensity: 0.035 });
// Upright Y-axis hanging pendant domes, barstools & tall glowing liquor bottles!
const lampShade = createInstancedMesh(gl, geoCylinderY(0.11, 0.36, 0.24, 24, true, 0), 2, { colored: true, metalness: 0.90, roughness: 0.18, fogCol: FOG_COL, fogDensity: 0.025 });
const lampBulb = createInstancedMesh(gl, geoSphere(0.08, 10, 14), 2, { colored: true, metalness: 0.05, roughness: 0.1, fogCol: FOG_COL, fogDensity: 0.01 });
const stoolSeat = createInstancedMesh(gl, geoCylinderY(0.22, 0.21, 0.08, 20, true, 0), 4, { colored: true, metalness: 0.25, roughness: 0.55, fogCol: FOG_COL, fogDensity: 0.03 });
const stoolLeg = createInstancedMesh(gl, geoCylinderY(0.032, 0.045, 0.68, 12, true, 0), 4, { colored: true, metalness: 0.85, roughness: 0.25, fogCol: FOG_COL, fogDensity: 0.03 });
const bottleUnit = createInstancedMesh(gl, geoCylinderY(0.034, 0.044, 0.21, 16, true, -0.02), 36, { colored: true, metalness: 0.24, roughness: 0.09, fogCol: FOG_COL, fogDensity: 0.02 });
const bottleCap = createInstancedMesh(gl, geoCylinderY(0.014, 0.030, 0.095, 12, true, 0.12), 36, { colored: true, metalness: 0.86, roughness: 0.20, fogCol: FOG_COL, fogDensity: 0.02 });

// Populate static architecture
const IDQ = [0, 0, 0, 1];
packInst(wallBack, 0, IDQ, [0, 3.0, -5.75], 1.0, [0.055, 0.050, 0.068]); wallBack.upload(1);
packInst(wallSide, 0, IDQ, [-5.42, 3.0, -1.0], 1.0, [0.052, 0.048, 0.065]);
packInst(wallSide, 1, IDQ, [5.12, 3.0, -1.0], 1.0, [0.048, 0.046, 0.062]);
wallSide.upload(2);

packInst(blastDoor, 0, IDQ, [LAYOUT.blastDoorX, 2.2, LAYOUT.blastDoorZ], 1.0, [0.11, 0.12, 0.15]); blastDoor.upload(1);

// Pillars
packInst(pillarMesh, 0, IDQ, [-4.85, 3.0, -4.95], 1.0, [0.09, 0.095, 0.12]);
packInst(pillarMesh, 1, IDQ, [0.85, 3.0, -5.25], 1.0, [0.09, 0.095, 0.12]);
packInst(pillarMesh, 2, IDQ, [4.65, 3.0, -5.15], 1.0, [0.09, 0.095, 0.12]);
packInst(pillarMesh, 3, IDQ, [4.65, 3.0, 0.95], 1.0, [0.09, 0.095, 0.12]);
pillarMesh.upload(4);

// Bar counter & 3 glowing backlit shelves
packInst(barCounter, 0, IDQ, [LAYOUT.barX + 0.55, 0.52, LAYOUT.barZ], 1.0, [0.085, 0.055, 0.055]); barCounter.upload(1);
packInst(barTop, 0, IDQ, [LAYOUT.barX + 0.55, 1.06, LAYOUT.barZ], 1.0, [0.16, 0.11, 0.09]); barTop.upload(1);
packInst(shelfPlank, 0, IDQ, [LAYOUT.shelfX + 0.22, 1.52, LAYOUT.barZ], 1.0, [0.18, 0.10, 0.06]);
packInst(shelfPlank, 1, IDQ, [LAYOUT.shelfX + 0.22, 2.14, LAYOUT.barZ], 1.0, [0.18, 0.10, 0.06]);
packInst(shelfPlank, 2, IDQ, [LAYOUT.shelfX + 0.22, 2.76, LAYOUT.barZ], 1.0, [0.18, 0.10, 0.06]);
shelfPlank.upload(3);

// Glowing neon strips under shelves & bar counter
packInst(neonBar, 0, IDQ, [LAYOUT.shelfX + 0.02, 1.58, LAYOUT.barZ], 1.0, [0.14, 0.85, 1.0], 2.2);
packInst(neonBar, 1, IDQ, [LAYOUT.shelfX + 0.02, 2.20, LAYOUT.barZ], 1.0, [1.0, 0.20, 0.65], 2.1);
packInst(neonBar, 2, IDQ, [LAYOUT.shelfX + 0.02, 2.82, LAYOUT.barZ], 1.0, [1.0, 0.58, 0.14], 2.0);
packInst(neonBar, 3, IDQ, [LAYOUT.barX + 1.06, 0.90, LAYOUT.barZ], 1.0, [1.0, 0.16, 0.10], 2.2);
neonBar.upload(4);

// Vertical wall sconces + blast-door amber center seam + red lock panel
packInst(sconceStrip, 0, IDQ, [LAYOUT.blastDoorX, 2.1, LAYOUT.blastDoorZ + 0.22], 1.0, [1.0, 0.56, 0.16], 2.5);
packInst(sconceStrip, 1, IDQ, [-3.65, 2.4, -5.52], 1.0, [1.0, 0.34, 0.12], 1.6);
packInst(sconceStrip, 2, IDQ, [0.85, 2.4, -4.88], 1.0, [0.22, 0.82, 1.0], 1.2);
packInst(sconceStrip, 3, IDQ, [LAYOUT.blastDoorX - 1.15, 1.45, LAYOUT.blastDoorZ + 0.23], 0.28, [1.0, 0.14, 0.10], 2.6);
sconceStrip.upload(4);

// Entrance alcove frame (right wall around volumetric portal)
packInst(doorFrame, 0, IDQ, [LAYOUT.doorX, 1.65, LAYOUT.doorZ - 1.25], 1.0, [0.10, 0.105, 0.13]);
packInst(doorFrame, 1, IDQ, [LAYOUT.doorX, 1.65, LAYOUT.doorZ + 1.25], 1.0, [0.10, 0.105, 0.13]);
doorFrame.upload(2);
packInst(doorHeader, 0, IDQ, [LAYOUT.doorX, 3.22, LAYOUT.doorZ], 1.0, [0.12, 0.10, 0.12]); doorHeader.upload(1);

// Two horizontal hanging dome pendant lamps over the bar
packInst(lampShade, 0, IDQ, [-3.35, 3.15, -2.55], 1.0, [0.16, 0.17, 0.20]);
packInst(lampShade, 1, IDQ, [-3.35, 3.15, -0.55], 1.0, [0.16, 0.17, 0.20]);
lampShade.upload(2);
packInst(lampBulb, 0, IDQ, [-3.35, 3.00, -2.55], 1.0, [1.0, 0.72, 0.34], 2.6);
packInst(lampBulb, 1, IDQ, [-3.35, 3.00, -0.55], 1.0, [1.0, 0.72, 0.34], 2.6);
lampBulb.upload(2);

// 4 Upright Barstools
const STOOL_POS = [[-2.65, -3.1], [-2.65, -2.0], [-2.65, -0.35], [-2.65, 0.95]];
for (let i = 0; i < 4; i++) {
  packInst(stoolSeat, i, IDQ, [STOOL_POS[i][0], 0.70, STOOL_POS[i][1]], 1.0, [0.16, 0.025, 0.036]);
  packInst(stoolLeg,  i, IDQ, [STOOL_POS[i][0], 0.34, STOOL_POS[i][1]], 1.0, [0.22, 0.24, 0.28]);
}
stoolSeat.upload(4); stoolLeg.upload(4);

// Gorrak's octagonal throne dais + glowing cyan repulsor rings + deep royal crimson velvet cushions + armrests
const qFlat = qXYZWFromEuler(-Math.PI * 0.5, 0, 0);
packInst(daisMesh, 0, qFlat, [LAYOUT.throneX, 0.19, LAYOUT.throneZ], 1.0, [0.12, 0.10, 0.14]); daisMesh.upload(1);
packInst(repulsorMesh, 0, qFlat, [LAYOUT.throneX, 0.04, LAYOUT.throneZ], 1.02, [0.18, 0.88, 1.0], 2.2);
packInst(repulsorMesh, 1, qFlat, [LAYOUT.throneX, 0.26, LAYOUT.throneZ], 0.98, [0.18, 0.88, 1.0], 1.0);
repulsorMesh.upload(2);
packInst(seatPad, 0, IDQ, [LAYOUT.throneX, 0.54, LAYOUT.throneZ], 1.0, [0.11, 0.014, 0.024]); seatPad.upload(1);
packInst(throneBack, 0, IDQ, [LAYOUT.throneX, 1.32, LAYOUT.throneZ - 0.72], 1.0, [0.09, 0.012, 0.020]); throneBack.upload(1);
packInst(throneArm, 0, IDQ, [LAYOUT.throneX - 1.12, 0.86, LAYOUT.throneZ - 0.06], 1.0, [0.10, 0.014, 0.022]);
packInst(throneArm, 1, IDQ, [LAYOUT.throneX + 1.12, 0.86, LAYOUT.throneZ - 0.06], 1.0, [0.10, 0.014, 0.022]);
throneArm.upload(2);

// Stacked weathered supply crates behind throne
const CRATES = [
  [-0.15, 0.31, -4.55, 1.0], [-0.12, 0.94, -4.52, 0.9], [0.52, 0.31, -4.75, 1.05],
  [0.58, 0.96, -4.70, 0.92], [1.22, 0.31, -4.85, 1.0],  [1.24, 0.93, -4.82, 0.88],
  [1.92, 0.31, -4.82, 1.1],  [1.90, 1.00, -4.80, 0.95], [2.62, 0.31, -4.52, 1.0],
  [2.58, 0.94, -4.50, 0.85], [-1.35, 0.31, -4.95, 1.0], [-2.12, 0.31, -4.85, 0.92],
];
for (let i = 0; i < CRATES.length; i++) {
  const [cx, cy, cz, cs] = CRATES[i];
  const warm = (i % 3 === 0) ? [0.22, 0.14, 0.09] : [0.14, 0.12, 0.11];
  packInst(crateMesh, i, qXYZWFromEuler(0, i * 0.23, 0), [cx, cy, cz], cs, warm);
}
crateMesh.upload(CRATES.length);

// ---------------------------------------------------------------------------
// State & FX Controls
// ---------------------------------------------------------------------------
const state = {
  ready: false,
  time: 0.0,
  paused: false,
  cameraMode: 'director', // 'director' | 'orbit'
  preset: 'ultra',        // 'ultra' | '60fps'
  fx: {
    motionBlur: true,
    gtao: true,
    wetSsr: true,
    volSmoke: true,
    anamorphic: true,
    dof: true,
  },
  overlayDismissed: false,
  xlActive: false,
  totalTrisStatic: 0,
};

// Reusable particle & ribbon buffers
const particleBuf = new Float32Array(1024 * 8);
const prevKaelenTip = { start: null, end: null };
const prevVexisA = { start: null, end: null };
const prevVexisB = { start: null, end: null };

// Characters (populated in boot() via dual-view RigMesh-3D)
const chars = {};
const CHAR_DEFS = [
  {
    id: 'kaelen', name: 'Kaelen Vance',
    front: './assets/haw-kaelen-front.png', back: './assets/haw-kaelen-back.png',
    targetH: 1.88, res: 72, roughness: 0.56, metallic: 0.22, rimCol: [0.22, 0.78, 1.0],
  },
  {
    id: 'vexis', name: 'Vexis Khor',
    front: './assets/haw-vexis-front.png', back: './assets/haw-vexis-back.png',
    targetH: 1.90, res: 72, roughness: 0.42, metallic: 0.44, rimCol: [1.0, 0.20, 0.16],
  },
  {
    id: 'gorrak', name: 'Overlord Gorrak',
    front: './assets/haw-gorrak-front.png', back: './assets/haw-gorrak-back.png',
    targetH: 1.98, res: 68, roughness: 0.58, metallic: 0.26, rimCol: [1.0, 0.68, 0.24],
  },
];

async function decodeImg(url) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  img.src = url;
  await img.decode();
  return img;
}

// Compute bone world position inside character's transformed space
function boneWorldPos(poseRes, boneIdx, charPos, yaw, scale) {
  const bp = poseRes.bonePositions;
  const local = [bp[boneIdx * 3] * scale, bp[boneIdx * 3 + 1] * scale, bp[boneIdx * 3 + 2] * scale];
  return add3(charPos, rotYVec(local, yaw));
}

// Build a dynamic lightsaber hilt + plasma blade array
const invProjTmp = new Float32Array(16);
const invVPTmp = new Float32Array(16);
function setDirectorCam(eye, target, fovRad, aspect, traumaShake, t) {
  const shakeAmt = traumaShake * traumaShake * 0.09;
  const sx = shakeAmt * (Math.sin(t * 47.0) + Math.cos(t * 23.0) * 0.5);
  const sy = shakeAmt * (Math.cos(t * 53.0) + Math.sin(t * 19.0) * 0.5);
  cam.eye[0] = eye[0] + sx;
  cam.eye[1] = eye[1] + sy;
  cam.eye[2] = eye[2];
  cam.target[0] = target[0] + sx * 0.35;
  cam.target[1] = target[1] + sy * 0.35;
  cam.target[2] = target[2];
  mat4LookAt(cam.eye, cam.target, [0, 1, 0], cam.view);
  mat4Perspective(fovRad, aspect, 0.1, 60.0, cam.proj);
  mat4Mul(cam.proj, cam.view, cam.viewProj);
  mat4Invert(cam.proj, invProjTmp);
  mat4Invert(cam.viewProj, invVPTmp);
  cam.invProj = invProjTmp;
  cam.invViewProj = invVPTmp;
  cam.near = 0.1;
  cam.far = 60.0;
}

function updateLightsOnMeshes(lights) {
  const meshes = [
    wallBack, wallSide, blastDoor, pillarMesh, barCounter, barTop, shelfPlank,
    doorFrame, doorHeader, daisMesh, seatPad, throneBack, throneArm, crateMesh,
    lampShade, stoolSeat, stoolLeg, bottleUnit, bottleCap, cardMesh, hiltMesh,
  ];
  const l0 = lights[0], l1 = lights[1];
  for (const m of meshes) {
    m.setPointLight(l0.pos, l0.col);
    m.setPointLight2(l1.pos, l1.col);
  }
}

function addLightningBolt(a, b, seed, rgb, intensity, segments = 7) {
  if (intensity <= 0.02) return;
  let prev = a;
  for (let i = 1; i <= segments; i++) {
    const f = i / segments;
    const mid = lerp3(a, b, f);
    const amp = (i < segments ? Math.sin(f * Math.PI) * 0.22 : 0) * intensity;
    const nx = mid[0] + (hash01(seed + i * 7.1) - 0.5) * amp;
    const ny = mid[1] + (hash01(seed + i * 11.3) - 0.5) * amp;
    const nz = mid[2] + (hash01(seed + i * 13.7) - 0.5) * amp;
    const cur = [nx, ny, nz];
    lines.seg(prev[0], prev[1], prev[2], cur[0], cur[1], cur[2], rgb[0], rgb[1], rgb[2], intensity * 0.96);
    prev = cur;
  }
}

function renderFrame(t, dt = 0.016) {
  if (!state.ready) return;
  drawCount = 0;
  triCount = 0;

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cw = Math.max(2, Math.floor((canvas.clientWidth || window.innerWidth) * dpr));
  const ch = Math.max(2, Math.floor((canvas.clientHeight || window.innerHeight) * dpr));
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }
  const aspect = cw / Math.max(1, ch);
  const ev = evaluateTimeline(t, aspect);

  // Camera
  if (state.cameraMode === 'director') {
    setDirectorCam(ev.cam.eye, ev.cam.target, ev.cam.fovRad, aspect, ev.cam.traumaShake, t);
  } else {
    cam.update(aspect, dt, 0.0);
    mat4Invert(cam.proj, invProjTmp);
    mat4Invert(cam.viewProj, invVPTmp);
    cam.invProj = invProjTmp;
    cam.invViewProj = invVPTmp;
    cam.near = 0.1;
    cam.far = 60.0;
  }

  // Sample all 3 RigMesh-3D skeletons
  const kCh = chars.kaelen;
  const vCh = chars.vexis;
  const gCh = chars.gorrak;
  const kPose = sampleArticulatedPose(kCh.rig, ev.kaelen.clip, ev.kaelen.clipTime, ev.kaelen.overrides, kCh.scratch);
  const vPose = sampleArticulatedPose(vCh.rig, ev.vexis.clip, ev.vexis.clipTime, ev.vexis.overrides, vCh.scratch);
  const gPose = sampleArticulatedPose(gCh.rig, ev.gorrak.clip, ev.gorrak.clipTime, ev.gorrak.overrides, gCh.scratch);

  const kWorld = [ev.kaelen.pos[0], ev.kaelen.pos[1] + kCh.groundY, ev.kaelen.pos[2]];
  const vWorld = [ev.vexis.pos[0], ev.vexis.pos[1] + vCh.groundY, ev.vexis.pos[2]];
  const gWorld = [ev.gorrak.pos[0], ev.gorrak.pos[1] + gCh.groundY, ev.gorrak.pos[2]];

  // Exact world rHand bone positions (bone index 12) for zero-floating hilt locking!
  const kHand = boneWorldPos(kPose, 12, kWorld, ev.kaelen.yaw, kCh.scale);
  const vHand = boneWorldPos(vPose, 12, vWorld, ev.vexis.yaw, vCh.scale);
  const kLHand = boneWorldPos(kPose, 8, kWorld, ev.kaelen.yaw, kCh.scale);

  // Compute exact saber blade directions (mathematically locked to clashPos during clash/lock beats!)
  const kFwdDefault = norm3(add3(rotYVec([0.12, 0.72, 0.68], ev.kaelen.yaw), [0, 0, 0]));
  const kToClash = norm3(sub3(ev.clash.pos, kHand));
  const kDir = norm3(lerp3(kFwdDefault, kToClash, ev.kaelen.aimAtClash));

  const spin = ev.vexis.staffSpin;
  const vBase = norm3(rotYVec([-0.15, 0.62 + Math.sin(spin) * 0.25, 0.76 * Math.cos(spin * 0.5)], ev.vexis.yaw));
  const vToClash = norm3(sub3(ev.clash.pos, vHand));
  const vDir = norm3(lerp3(vBase, vToClash, ev.vexis.aimAtClash));

  // Hilts placed directly at rHand, blade extends from emitter tip
  const kBladeStart = add3(kHand, scale3(kDir, 0.14));
  const kBladeEnd   = add3(kBladeStart, scale3(kDir, 1.18 * ev.kaelen.bladeIgnited));
  const kMid        = lerp3(kBladeStart, kBladeEnd, 0.5);

  const vBladeAStart = add3(vHand, scale3(vDir, 0.16));
  const vBladeAEnd   = add3(vBladeAStart, scale3(vDir, 1.08 * ev.vexis.bladeAIgnited));
  const vBladeBStart = add3(vHand, scale3(vDir, -0.14));
  const vBladeBEnd   = add3(vBladeBStart, scale3(vDir, -1.04 * ev.vexis.bladeBIgnited));
  const vMid         = lerp3(vBladeAStart, vBladeAEnd, 0.45);

  // Calibrated dynamic HDR lights (gentle falloff so skin/armor retains full detail under ACES!)
  const clashActive = ev.clash.intensity;
  const lights = [
    {
      pos: ev.kaelen.bladeIgnited > 0.05 ? kMid : [-2.2, 2.2, 1.0],
      col: ev.kaelen.bladeIgnited > 0.05 ? [0.22, 1.32, 2.25] : [0.28, 0.62, 0.95],
    },
    {
      pos: ev.vexis.bladeAIgnited > 0.05 ? vMid : [LAYOUT.doorX - 0.5, 1.8, LAYOUT.doorZ],
      col: ev.vexis.bladeAIgnited > 0.05 ? [2.35, 0.24, 0.20] : [0.95, 0.35, 0.45],
    },
    {
      pos: ev.clash.forceGlowPos || ev.clash.pos,
      col: ev.clash.forceGlowPos
        ? [0.42, 1.65, 2.85]
        : [2.2 * clashActive + 0.18, 1.8 * clashActive + 0.18, 2.3 * clashActive + 0.18],
    },
    {
      pos: [LAYOUT.doorX - 0.6, 1.9, LAYOUT.doorZ],
      col: [0.55, 1.05, 1.40],
    },
  ];
  // Barstool fire light during BAR CRASH / EPILOGUE
  if (ev.barStoolFire > 0.05) {
    const fl = 0.85 + Math.sin(t * 17.0) * 0.15;
    lights[2] = { pos: LAYOUT.stoolFirePos, col: [3.1 * ev.barStoolFire * fl, 1.25 * ev.barStoolFire * fl, 0.24 * ev.barStoolFire * fl] };
  }

  updateLightsOnMeshes(lights);

  // Update dynamic 36 tall PBR glass liquor bottles (neck shares exact pos/quat so caps stay locked in 6-DOF tumble!)
  const bottles = evalBottles(t);
  for (let i = 0; i < bottles.length; i++) {
    const b = bottles[i];
    const s = 0.88 + (b.scale[1] - 0.26) * 2.2;
    packInst(bottleUnit, i, b.quat, b.pos, s, b.color, b.blasted ? 0.28 : 0.62);
    packInst(bottleCap,  i, b.quat, b.pos, s, [0.88, 0.74, 0.46], 0.08);
  }
  bottleUnit.upload(bottles.length);
  bottleCap.upload(bottles.length);

  // Update 32 flying Sabacc cards
  const cards = evalCards(t);
  for (let i = 0; i < cards.length; i++) {
    packInst(cardMesh, i, cards[i].quat, cards[i].pos, 1.45, cards[i].color, cards[i].landed ? 0.15 : 0.65);
  }
  cardMesh.upload(cards.length);

  // Sleek machined lightsaber hilts locked strictly to rHand bones & blade direction via quatFromToZ
  let hiltCount = 0;
  if (ev.kaelen.visible) {
    packInst(hiltMesh, hiltCount++, quatFromToZ(kDir), kHand, 1.0, [0.76, 0.80, 0.86], 0.0);
  }
  if (ev.vexis.visible) {
    packInst(hiltMesh, hiltCount++, quatFromToZ(vDir), vHand, 1.25, [0.34, 0.36, 0.42], 0.0);
  }
  hiltMesh.upload(hiltCount);

  // ---------------- HDR RENDER PASS ----------------
  post.begin(cw, ch);
  gl.clearColor(0.012, 0.012, 0.022, 1.0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.depthMask(true);

  // Floor (wet basalt + puddle SSR + 4 dynamic lights + cooling molten scorches)
  const scorches = evalScorches(t);
  floor.draw(cam, t, { ssr: state.fx.wetSsr, gtao: state.fx.gtao, lights, scorches });
  countDraw(2);

  // Static cantina architecture (instanced, ultra-low draw calls!)
  wallBack.draw(1, cam, t); countDraw(12);
  wallSide.draw(2, cam, t); countDraw(24);
  blastDoor.draw(1, cam, t); countDraw(128);
  pillarMesh.draw(4, cam, t); countDraw(512);
  barCounter.draw(1, cam, t); countDraw(128);
  barTop.draw(1, cam, t); countDraw(128);
  shelfPlank.draw(3, cam, t); countDraw(384);
  neonBar.draw(4, cam, t); countDraw(48);
  sconceStrip.draw(4, cam, t); countDraw(48);
  doorFrame.draw(2, cam, t); countDraw(256);
  doorHeader.draw(1, cam, t); countDraw(128);
  lampShade.draw(2, cam, t); countDraw(192);
  lampBulb.draw(2, cam, t); countDraw(560);
  stoolSeat.draw(4, cam, t); countDraw(288);
  stoolLeg.draw(4, cam, t); countDraw(192);
  daisMesh.draw(1, cam, t); countDraw(192);
  repulsorMesh.draw(2, cam, t); countDraw(1920);
  seatPad.draw(1, cam, t); countDraw(128);
  throneBack.draw(1, cam, t); countDraw(128);
  throneArm.draw(2, cam, t); countDraw(256);
  crateMesh.draw(CRATES.length, cam, t); countDraw(CRATES.length * 128);
  bottleUnit.draw(bottles.length, cam, t); countDraw(bottles.length * 64);
  bottleCap.draw(bottles.length, cam, t); countDraw(bottles.length * 48);
  if (cards.length > 0) { cardMesh.draw(cards.length, cam, t); countDraw(cards.length * 12); }
  if (hiltCount > 0) { hiltMesh.draw(hiltCount, cam, t); countDraw(hiltCount * 64); }

  // Illuminated cantina neon sign, hazard lintel, tufted velvet overlay, & volumetric doorway portal
  signQuad.draw(cam, [LAYOUT.doorX - 0.16, 4.08, LAYOUT.doorZ], [3.55, 1.12], -Math.PI * 0.5, { tex: texLib.signTex, emissive: 1.48 });
  countDraw(2);
  hazardQuad.draw(cam, [LAYOUT.doorX - 0.25, 3.22, LAYOUT.doorZ], [3.08, 0.34], -Math.PI * 0.5, { tex: texLib.hazardTex, emissive: 0.72 });
  countDraw(2);
  velvetQuad.draw(cam, [LAYOUT.throneX, 1.32, LAYOUT.throneZ - 0.49], [2.28, 1.36], 0, { tex: texLib.velvetTex, emissive: 0.92 });
  countDraw(2);
  portalQuad.draw(cam, [LAYOUT.doorX + 0.04, 1.55, LAYOUT.doorZ], [2.42, 3.08], -Math.PI * 0.5, { time: t, intensity: 0.86 });
  countDraw(2);

  // Draw RigMesh-3D 20-bone GPU-DQS characters (balanced 3-point lighting so faces/helmets/armor POP!)
  const keyPos = [0.4, 3.4, 4.2];
  const keyCol = [1.05, 0.98, 0.92];
  const fillPos = [-3.6, 2.2, -1.6];
  const fillCol = [0.42, 0.82, 1.18];

  if (ev.gorrak.visible) {
    const gQ = qWXYZFromYaw(ev.gorrak.yaw);
    gCh.skinned.draw(cam, gPose.skinDualQuats, gCh.texBundle, {
      pose: [gQ[0], gQ[1], gQ[2], gQ[3], gWorld[0], gWorld[1], gWorld[2]],
      scale: gCh.scale,
      keyPos: [LAYOUT.throneX - 0.8, 2.6, LAYOUT.throneZ + 2.8],
      keyCol: [1.18, 0.88, 0.64],
      fillPos: [-3.0, 2.0, -2.0],
      fillCol: [0.36, 0.78, 1.15],
      rimCol: gCh.def.rimCol,
      normalScale: 1.05,
    });
    countDraw(gCh.tris);
  }
  if (ev.kaelen.visible) {
    const kQ = qWXYZFromYaw(ev.kaelen.yaw);
    kCh.skinned.draw(cam, kPose.skinDualQuats, kCh.texBundle, {
      pose: [kQ[0], kQ[1], kQ[2], kQ[3], kWorld[0], kWorld[1], kWorld[2]],
      scale: kCh.scale,
      keyPos: ev.kaelen.bladeIgnited > 0.1 ? kMid : keyPos,
      keyCol: ev.kaelen.bladeIgnited > 0.1 ? [0.48, 1.05, 1.45] : keyCol,
      fillPos: ev.vexis.bladeAIgnited > 0.1 ? vMid : fillPos,
      fillCol: ev.vexis.bladeAIgnited > 0.1 ? [1.05, 0.24, 0.20] : fillCol,
      rimCol: kCh.def.rimCol,
      normalScale: 1.02,
    });
    countDraw(kCh.tris);
  }
  if (ev.vexis.visible) {
    const vQ = qWXYZFromYaw(ev.vexis.yaw);
    vCh.skinned.draw(cam, vPose.skinDualQuats, vCh.texBundle, {
      pose: [vQ[0], vQ[1], vQ[2], vQ[3], vWorld[0], vWorld[1], vWorld[2]],
      scale: vCh.scale,
      keyPos: ev.vexis.bladeAIgnited > 0.1 ? vMid : [LAYOUT.doorX - 1.2, 2.2, LAYOUT.doorZ + 2.8],
      keyCol: ev.vexis.bladeAIgnited > 0.1 ? [1.18, 0.34, 0.28] : [0.95, 1.05, 1.22],
      fillPos: ev.kaelen.bladeIgnited > 0.1 ? kMid : [-1.8, 2.0, 2.4],
      fillCol: ev.kaelen.bladeIgnited > 0.1 ? [0.40, 0.96, 1.42] : [0.55, 0.78, 1.05],
      rimCol: vCh.def.rimCol,
      normalScale: 1.08,
    });
    countDraw(vCh.tris);
  }

  // HDR Plasma Blades + Swept Motion-Blur Trails
  if (ev.kaelen.visible && ev.kaelen.bladeIgnited > 0.02) {
    if (state.fx.motionBlur && ev.cam.motionBlurAmt > 0.1 && prevKaelenTip.start) {
      sabers.drawTrail(cam, kBladeStart, kBladeEnd, prevKaelenTip.start, prevKaelenTip.end, [0.16, 0.78, 1.0], ev.cam.motionBlurAmt * 0.9);
      countDraw(2);
    }
    sabers.drawBlade(cam, kBladeStart, kBladeEnd, [0.16, 0.78, 1.0], 0.125, 0.94, [0.92, 0.98, 1.0]);
    countDraw(2);
    prevKaelenTip.start = kBladeStart.slice();
    prevKaelenTip.end = kBladeEnd.slice();
  } else {
    prevKaelenTip.start = null;
  }

  if (ev.vexis.visible && ev.vexis.bladeAIgnited > 0.02) {
    if (state.fx.motionBlur && ev.cam.motionBlurAmt > 0.1 && prevVexisA.start) {
      sabers.drawTrail(cam, vBladeAStart, vBladeAEnd, prevVexisA.start, prevVexisA.end, [1.0, 0.14, 0.10], ev.cam.motionBlurAmt * 0.85);
      countDraw(2);
    }
    sabers.drawBlade(cam, vBladeAStart, vBladeAEnd, [1.0, 0.12, 0.09], 0.125, 0.94, [1.0, 0.92, 0.88]);
    countDraw(2);
    prevVexisA.start = vBladeAStart.slice();
    prevVexisA.end = vBladeAEnd.slice();
  } else {
    prevVexisA.start = null;
  }
  if (ev.vexis.visible && ev.vexis.bladeBIgnited > 0.02) {
    if (state.fx.motionBlur && ev.cam.motionBlurAmt > 0.1 && prevVexisB.start) {
      sabers.drawTrail(cam, vBladeBStart, vBladeBEnd, prevVexisB.start, prevVexisB.end, [1.0, 0.14, 0.10], ev.cam.motionBlurAmt * 0.8);
      countDraw(2);
    }
    sabers.drawBlade(cam, vBladeBStart, vBladeBEnd, [1.0, 0.12, 0.09], 0.12, 0.90, [1.0, 0.92, 0.88]);
    countDraw(2);
    prevVexisB.start = vBladeBStart.slice();
    prevVexisB.end = vBladeBEnd.slice();
  } else {
    prevVexisB.start = null;
  }

  // Forked electric clash lightning & radial shockwave ring lines
  lines.clear();
  if (ev.clash.lightning > 0.08) {
    const seed = Math.floor(t * 26.0) * 19.3;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + seed * 0.3;
      const rad = 0.42 + hash01(seed + i * 5) * 0.55;
      const tgt = [ev.clash.pos[0] + Math.cos(a) * rad, ev.clash.pos[1] + Math.sin(a) * rad * 0.85, ev.clash.pos[2] + (hash01(seed + i * 9) - 0.5) * 0.32];
      const col = (i % 2 === 0) ? [0.68, 0.92, 1.0] : [1.0, 0.72, 0.78];
      addLightningBolt(ev.clash.pos, tgt, seed + i * 29.0, col, ev.clash.lightning, 6);
    }
  }
  if (ev.clash.shockwave > 0.02 && ev.clash.shockwave < 0.96) {
    const sw = ev.clash.shockwave;
    const rad = 0.35 + sw * 6.8;
    const segs = 40;
    const alpha = (1 - sw) * 0.92;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      lines.seg(
        kLHand[0] + Math.cos(a0) * rad, 1.25 + Math.sin(a0) * rad * 0.25, kLHand[2] + Math.sin(a0) * rad,
        kLHand[0] + Math.cos(a1) * rad, 1.25 + Math.sin(a1) * rad * 0.25, kLHand[2] + Math.sin(a1) * rad,
        0.35, 0.88, 1.0, alpha
      );
    }
  }
  lines.draw(cam, true);
  countDraw(1);

  // GPU Instanced Particles (1 draw call!): floor-bouncing clash sparks, ambient haze motes, barstool fire
  let pCount = 0;
  // Ambient cantina dust / embers (180)
  for (let i = 0; i < 180; i++) {
    const life = (hash01(i * 11) + t * 0.08) % 1.0;
    const x = (hash01(i * 3) - 0.5) * 9.5;
    const z = (hash01(i * 5) - 0.5) * 9.0 - 1.0;
    const y = life * 4.2;
    const warm = (i % 2) === 0;
    const o = pCount++ * 8;
    particleBuf[o] = x; particleBuf[o + 1] = y; particleBuf[o + 2] = z; particleBuf[o + 3] = 0.028 + hash01(i * 7) * 0.028;
    particleBuf[o + 4] = warm ? 1.0 : 0.30; particleBuf[o + 5] = warm ? 0.62 : 0.84; particleBuf[o + 6] = warm ? 0.22 : 1.0;
    particleBuf[o + 7] = Math.sin(life * Math.PI) * 0.32;
  }
  // Radial floor-bouncing blade clash sparks (220 during clash/lock)
  if (ev.clash.intensity > 0.15) {
    const nSp = Math.floor(220 * ev.clash.intensity);
    for (let i = 0; i < nSp; i++) {
      const cyc = ((t * (1.8 + hash01(i * 13) * 1.4)) + hash01(i * 17)) % 1.0;
      const a = hash01(i * 19) * Math.PI * 2;
      const elv = (hash01(i * 23) - 0.28) * 2.2;
      const spd = 2.0 + hash01(i * 29) * 5.2;
      const px = ev.clash.pos[0] + Math.cos(a) * Math.cos(elv) * spd * cyc;
      const pz = ev.clash.pos[2] + Math.sin(a) * Math.cos(elv) * spd * cyc;
      let py = ev.clash.pos[1] + Math.sin(elv) * spd * cyc - 4.8 * cyc * cyc;
      if (py < 0.04) py = Math.abs(py - 0.04) * 0.42 + 0.04; // Floor bounce!
      const isHot = (i % 3) === 0;
      const o = pCount++ * 8;
      particleBuf[o] = px; particleBuf[o + 1] = py; particleBuf[o + 2] = pz; particleBuf[o + 3] = (0.045 + hash01(i * 31) * 0.04) * (1 - cyc * 0.5);
      particleBuf[o + 4] = isHot ? 1.0 : 1.0;
      particleBuf[o + 5] = isHot ? 0.94 : 0.62;
      particleBuf[o + 6] = isHot ? 0.72 : 0.20;
      particleBuf[o + 7] = (1 - cyc) * 1.1;
    }
  }
  // Force push cyan energy burst from Kaelen's left hand
  if (ev.clash.forceGlowPos && ev.clash.shockwave > 0.01 && ev.clash.shockwave < 0.85) {
    for (let i = 0; i < 64; i++) {
      const a = hash01(i * 41) * Math.PI * 2;
      const r = ev.clash.shockwave * (1.2 + hash01(i * 43) * 2.6);
      const o = pCount++ * 8;
      particleBuf[o] = kLHand[0] + Math.cos(a) * r;
      particleBuf[o + 1] = kLHand[1] + (hash01(i * 47) - 0.5) * 0.85;
      particleBuf[o + 2] = kLHand[2] + Math.sin(a) * r;
      particleBuf[o + 3] = 0.08 * (1 - ev.clash.shockwave);
      particleBuf[o + 4] = 0.35; particleBuf[o + 5] = 0.90; particleBuf[o + 6] = 1.0;
      particleBuf[o + 7] = (1 - ev.clash.shockwave) * 0.95;
    }
  }
  // Barstool fire burst (BAR CRASH & EPILOGUE)
  if (ev.barStoolFire > 0.05) {
    for (let i = 0; i < 110; i++) {
      const cyc = (t * (1.35 + hash01(i * 53) * 1.1) + hash01(i * 59)) % 1.0;
      const o = pCount++ * 8;
      particleBuf[o] = LAYOUT.stoolFirePos[0] + (hash01(i * 61) - 0.5) * 0.42 * (1 + cyc * 0.5);
      particleBuf[o + 1] = LAYOUT.stoolFirePos[1] + cyc * 1.35;
      particleBuf[o + 2] = LAYOUT.stoolFirePos[2] + (hash01(i * 67) - 0.5) * 0.42 * (1 + cyc * 0.5);
      particleBuf[o + 3] = (0.14 + hash01(i * 71) * 0.12) * (1 - cyc * 0.45) * ev.barStoolFire;
      particleBuf[o + 4] = 1.0;
      particleBuf[o + 5] = 0.58 * (1 - cyc * 0.72);
      particleBuf[o + 6] = 0.10 * (1 - cyc);
      particleBuf[o + 7] = Math.sin(cyc * Math.PI) * 0.78 * ev.barStoolFire;
    }
  }
  particles.draw(cam, particleBuf, pCount, true);
  countDraw(1);

  // Anamorphic cinema horizontal lens flare anchored to clash point
  if (state.fx.anamorphic && ev.clash.anamorphic > 0.05) {
    const fPos = ev.clash.forceGlowPos && ev.clash.shockwave < 0.35 ? ev.clash.forceGlowPos : ev.clash.pos;
    const fModel = new Float32Array([
      2.8, 0, 0, 0,
      0, 0.85, 0, 0,
      0, 0, 1, 0,
      fPos[0], fPos[1], fPos[2], 1,
    ]);
    // Billboard orientation aligned to camera right/up
    const rx = cam.view[0], ry = cam.view[4], rz = cam.view[8];
    const ux = cam.view[1], uy = cam.view[5], uz = cam.view[9];
    fModel[0] = rx * 3.1; fModel[1] = ry * 3.1; fModel[2] = rz * 3.1;
    fModel[4] = ux * 0.92; fModel[5] = uy * 0.92; fModel[6] = uz * 0.92;
    flareQuad.draw(cam, fPos, [1, 1], 0, {
      model: fModel,
      tint: [0.68, 0.84, 1.0],
      intensity: ev.clash.anamorphic * 0.85,
    });
    countDraw(2);
  }

  // PostFX HDR Resolve (GTAO + Volumetric Smoke Fog + Rack-Focus Bokeh DoF + ACES Filmic + Bloom + CA)
  post.end({
    cam,
    ao: { enabled: state.fx.gtao, radius: 0.65, bias: 0.03, intensity: 1.35 },
    fog: {
      enabled: state.fx.volSmoke,
      lightPos: [LAYOUT.doorX, 1.9, LAYOUT.doorZ],
      lightColor: [0.55, 0.72, 1.0],
      color: [0.025, 0.028, 0.045],
      density: 0.048,
      heightFalloff: 0.36,
      baseHeight: 0.1,
      shafts: 0.58,
      scatterG: 0.52,
      time: t,
    },
    dof: {
      enabled: state.fx.dof && state.cameraMode === 'director',
      focusDist: ev.cam.focusDist,
      aperture: ev.cam.aperture,
      maxBlur: 2.8,
    },
    exposure: 1.06,
    bloomTight: 0.36,
    bloomWide: 0.24,
    ca: 0.0014 + ev.cam.caBoost,
    grade: { preset: 'neutral', contrast: 1.08, saturation: 1.12, vignette: 0.32 },
  });

  // Update DOM HUD & audio
  updateHud(ev);
  audio.tick(t, state.paused, ev);
}

// ---------------------------------------------------------------------------
// HUD & Controls Wiring
// ---------------------------------------------------------------------------
function fmtTime(sec) {
  const s = Math.max(0, Math.min(DURATION, sec));
  const m = Math.floor(s / 60);
  const rem = s - m * 60;
  return `${String(m).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

function updateHud(ev) {
  const badge = el('beatBadge');
  if (badge) badge.dataset.accent = ev.beat.accent;
  const bl = el('beatLabel');
  if (bl) bl.textContent = ev.beat.label;
  const tc = el('timecode');
  if (tc) tc.textContent = `${fmtTime(ev.t)} / ${fmtTime(DURATION)}`;
  const sc = el('scrubber');
  if (sc && document.activeElement !== sc) {
    sc.value = ev.t.toFixed(2);
    sc.style.setProperty('--pct', `${(ev.t / DURATION * 100).toFixed(2)}%`);
  }
  const titleCard = el('titleCard');
  if (titleCard) titleCard.style.opacity = state.overlayDismissed ? ev.titleAlpha.toFixed(3) : '0';

  const subWrap = el('subWrap');
  if (subWrap) {
    if (state.overlayDismissed && ev.subtitle) {
      subWrap.style.opacity = ev.subtitle.alpha.toFixed(3);
      el('subSpeaker').textContent = ev.subtitle.speaker;
      el('subSpeaker').style.color = ev.subtitle.color;
      el('subText').textContent = ev.subtitle.text;
    } else {
      subWrap.style.opacity = '0';
    }
  }
  el('stTris').textContent = `${Math.round(triCount / 1000)}K TRIS`;
  el('stDraws').textContent = `${drawCount} DRAWS`;
}

// Build clickable scrubber tick marks for all beats after 0
const ticksEl = el('scrubTicks');
for (let i = 1; i < BEATS.length; i++) {
  const d = document.createElement('div');
  d.className = 'tick';
  d.style.left = `${(BEATS[i].start / DURATION * 100).toFixed(2)}%`;
  ticksEl.appendChild(d);
}

function setPaused(p) {
  state.paused = Boolean(p);
  el('btnPlay').textContent = state.paused ? '▶' : '❚❚';
}
function setCameraMode(mode) {
  state.cameraMode = mode === 'orbit' ? 'orbit' : 'director';
  document.body.classList.toggle('orbit-mode', state.cameraMode === 'orbit');
  const b = el('btnCam');
  b.classList.toggle('orbit', state.cameraMode === 'orbit');
  b.textContent = state.cameraMode === 'orbit' ? '◎ FREE ORBIT' : '🎥 DIRECTOR CAM';
}
function setPreset(p) {
  state.preset = p === '60fps' ? '60fps' : 'ultra';
  const btn = el('btnPreset');
  if (state.preset === 'ultra') {
    btn.textContent = '✦ ULTRA';
    btn.className = 'fx-pill preset-ultra';
    state.fx.wetSsr = true; state.fx.gtao = true; state.fx.dof = true; state.fx.volSmoke = true;
  } else {
    btn.textContent = '⚡ 60 FPS';
    btn.className = 'fx-pill preset-fast';
    state.fx.wetSsr = false; state.fx.gtao = false; state.fx.dof = false;
  }
  syncFxButtons();
}
function syncFxButtons() {
  document.querySelectorAll('[data-fx]').forEach((b) => {
    b.classList.toggle('on', Boolean(state.fx[b.dataset.fx]));
  });
}
function dismissOverlay() {
  state.overlayDismissed = true;
  el('startOverlay').classList.add('hidden');
}

el('btnPlay').addEventListener('click', () => setPaused(!state.paused));
el('btnMute').addEventListener('click', () => {
  const m = audio.setMuted(!audio.isMuted());
  el('btnMute').textContent = m ? '🔇' : '🔊';
});
el('scrubber').addEventListener('input', (e) => {
  state.time = Number(e.target.value);
  e.target.style.setProperty('--pct', `${(state.time / DURATION * 100).toFixed(2)}%`);
  if (state.paused) renderFrame(state.time, 0.016);
});
el('btnCam').addEventListener('click', () => setCameraMode(state.cameraMode === 'director' ? 'orbit' : 'director'));
el('btnPreset').addEventListener('click', () => setPreset(state.preset === 'ultra' ? '60fps' : 'ultra'));
document.querySelectorAll('[data-fx]').forEach((b) => {
  b.addEventListener('click', () => {
    const k = b.dataset.fx;
    state.fx[k] = !state.fx[k];
    syncFxButtons();
    if (state.paused) renderFrame(state.time, 0.016);
  });
});
el('btnStartSound').addEventListener('click', () => {
  audio.unlock();
  audio.setMuted(false);
  el('btnMute').textContent = '🔊';
  dismissOverlay();
  setPaused(false);
  state.time = 0;
});
el('btnStartOrbit').addEventListener('click', () => {
  dismissOverlay();
  setCameraMode('orbit');
  setPaused(false);
});
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') { e.preventDefault(); setPaused(!state.paused); }
  else if (e.code === 'ArrowRight') { state.time = Math.min(DURATION, state.time + 2.5); }
  else if (e.code === 'ArrowLeft') { state.time = Math.max(0, state.time - 2.5); }
  else if (e.key === 'f' || e.key === 'F') { setCameraMode(state.cameraMode === 'director' ? 'orbit' : 'director'); }
  else if (e.key === 'm' || e.key === 'M') {
    const m = audio.setMuted(!audio.isMuted());
    el('btnMute').textContent = m ? '🔇' : '🔊';
  }
});

// ---------------------------------------------------------------------------
// Boot (XL WASM32 SIMD128 + 3 Dual-View RigMesh-3D Characters)
// ---------------------------------------------------------------------------
async function boot() {
  const statusEl = el('bootStatus');
  let xl = null;
  try {
    xl = await loadHoloStackXl('./vaektor-xl-holostack.wasm');
    state.xlActive = Boolean(xl);
  } catch (err) {
    console.warn('XL SIMD fallback to JS:', err);
  }
  el('stXl').textContent = state.xlActive ? 'XL SIMD128' : 'JS';

  for (const def of CHAR_DEFS) {
    if (statusEl) statusEl.textContent = `Rigging ${def.name} (20b dual-view DQS)…`;
    const [fEl, bEl] = await Promise.all([decodeImg(def.front), decodeImg(def.back)]);
    const fImg = imageSourceToRGBA(fEl, 512);
    const bImg = imageSourceToRGBA(bEl, 512);
    const asset = imgToVaektor(fImg, {
      name: def.name,
      mode: 'articulated',
      skeletonType: 'humanoid',
      resolution: def.res,
      backImage: bImg,
      splitOrmChannels: false,
      roughness: def.roughness,
      metallic: def.metallic,
      depthScale: 0.44,
      thickness: 0.14,
      normalStrength: 2.4,
      bgThreshold: 22,
      segmentBackground: false, // Already clean pre-cutout alpha PNGs!
      xlAccelerator: xl,
    });
    const m = asset.mesh;
    const hRaw = Math.max(0.1, asset.bounds.max[1] - asset.bounds.min[1]);
    const scale = def.targetH / hRaw;
    const groundY = -asset.bounds.min[1] * scale;
    const nBones = m.rig.boneCount;
    chars[def.id] = {
      def,
      asset,
      rig: m.rig,
      scale,
      groundY,
      tris: asset.stats.triangles,
      texBundle: createPBRTextureBundle(gl, asset.textures, { clamp: true }),
      skinned: createSkinnedRenderer(gl, m, Math.max(32, nBones)),
      scratch: {
        twists: new Float64Array(nBones * 6),
        bonePositions: new Float32Array(nBones * 3),
      },
    };
  }

  state.ready = true;
  el('stFps').textContent = 'READY';
  if (statusEl) statusEl.style.display = 'none';
  el('startActions').style.display = 'flex';
  renderFrame(2.0, 0.016);
}

// Deterministic QA & Cinema Capture API
window.__houseDuel = {
  isReady: () => state.ready,
  setTime: (sec) => { state.time = Math.max(0, Math.min(DURATION, Number(sec) || 0)); },
  setPaused,
  setPreset,
  setCameraMode,
  setFx: (k, v) => { if (k in state.fx) { state.fx[k] = Boolean(v); syncFxButtons(); } },
  dismissOverlay,
  renderOnce: () => renderFrame(state.time, 0.016),
  getStats: () => ({
    time: Number(state.time.toFixed(2)),
    draws: drawCount,
    tris: triCount,
    xlActive: state.xlActive,
    preset: state.preset,
    glError: gl.getError(),
    cast: Object.values(chars).map((c) => ({ id: c.def.id, bones: c.rig.boneCount, tris: c.tris })),
  }),
};

// Main animation loop
let lastNow = performance.now();
let fpsAcc = 0, fpsCnt = 0;
let lastDrawnTime = -1;
let lastDrawnW = 0, lastDrawnH = 0;
window.addEventListener('resize', () => { lastDrawnW = 0; lastDrawnH = 0; if (state.ready && state.paused) renderFrame(state.time, 0.016); });
function loop(now) {
  const dt = Math.min(0.05, (now - lastNow) * 0.001);
  lastNow = now;
  if (state.ready) {
    const advancing = !state.paused && state.overlayDismissed;
    if (advancing) {
      state.time += dt;
      if (state.time >= DURATION) state.time = 0.0;
    }
    const needDraw = advancing || state.cameraMode === 'orbit' || state.time !== lastDrawnTime ||
      (canvas.clientWidth || window.innerWidth) !== lastDrawnW ||
      (canvas.clientHeight || window.innerHeight) !== lastDrawnH;
    if (needDraw) {
      renderFrame(state.time, dt);
      lastDrawnTime = state.time;
      lastDrawnW = canvas.clientWidth || window.innerWidth;
      lastDrawnH = canvas.clientHeight || window.innerHeight;
      if (advancing) {
        fpsAcc += dt; fpsCnt++;
        if (fpsAcc >= 0.45) {
          el('stFps').textContent = `${Math.round(fpsCnt / fpsAcc)} FPS`;
          fpsAcc = 0; fpsCnt = 0;
        }
      }
    }
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
boot().catch((err) => {
  console.error('House Always Wins boot failed:', err);
  el('bootStatus').textContent = `Boot error: ${err.message}`;
});
