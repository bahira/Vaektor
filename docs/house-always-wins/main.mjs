// VÆKTOR CHRONICLES — THE HOUSE ALWAYS WINS (Duel of the Obsidian Krayt)
// Director's Cut v4 · 100% Zero-Three.js Raw WebGL2 HDR 78s cinematic duel using:
//   - RigMesh-3D dual-view 20-bone GPU-DQS characters w/ calibrated PBR + SSS (zero chrome blowout!)
//   - 6.3 KB 0-import XL WASM32 SIMD128 acceleration (vaektor-xl-holostack.wasm)
//   - Full linear HDR instanced architecture (envMode: 2, detailMode 1/3/4/5, ZERO double-gamma!)
//   - Textured PBR bulkheads, vault blast door, fluted walnut bar, oxblood tufted velvet & ceiling I-beams
//   - Wet basalt flagstone SSR floor w/ warm 2700K pendant pools, contact AO shadows & 6 molten scorches
//   - Additive Fresnel-softened volumetric pendant & doorway light cones + fine cinema dust & welding sparks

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
  exportAsset,
  listExporters,
  adaptModelToVaektorRig,
} from '../engine/img-to-vaektor.mjs';
import {
  DURATION,
  BEATS,
  LAYOUT,
  evaluateTimeline,
  evalBottles,
  evalCards,
  evalScorches,
  evalTumblers,
} from './choreography.mjs';
import {
  createDuelSession,
  resetDuelSession,
  stepDuel,
  evalDuelFrame,
} from './combat-sim.mjs';
import {
  createCantinaTextures,
  createCantinaFloor,
  createTexturedQuad,
  createLightCone,
  createSaberSystem,
} from './cantina-shaders.mjs';
import { createDuelAudio } from './audio.mjs';

const canvas = document.getElementById('hawCanvas');
const el = (id) => document.getElementById(id);

const { gl } = createGL2(canvas, { antialias: true, powerPreference: 'high-performance' });
const post = createPostFX(gl, {
  samples: 4,
  depthEffects: true,
  threshold: 1.08,
  knee: 0.38,
  bloomTight: 0.28,
  bloomWide: 0.18,
  exposure: 1.04,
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
const pbrWall = createTexturedQuad(gl, 'pbrWall');
const signQuad = createTexturedQuad(gl, 'textured');
const hazardQuad = createTexturedQuad(gl, 'textured');
const portalQuad = createTexturedQuad(gl, 'portal');
const flareQuad = createTexturedQuad(gl, 'flare');
const lightCone = createLightCone(gl, 24);
const sabers = createSaberSystem(gl);
const lines = createLineBatch(gl, 4096);
const particles = createParticleRenderer(gl, 1024);
const audio = createDuelAudio();

let drawCount = 0;
let triCount = 0;
function countDraw(tris) {
  drawCount++;
  triCount += tris;
}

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
// Instanced Linear-HDR Cantina Architecture & PBR Props (ZERO double-gamma!)
// ---------------------------------------------------------------------------
const FOG_COL = [0.022, 0.026, 0.042];
const CANTINA_BASE = {
  colored: true,
  hdr: true,
  envMode: 1,
  sunCol: [0.58, 0.48, 0.38],
  keyDir: [-0.28, 0.90, 0.34],
  fillCol: [0.24, 0.36, 0.56],
  fillDir: [0.52, 0.25, -0.45],
  fogCol: FOG_COL,
};
const mk = (geo, max, extra) => createInstancedMesh(gl, geo, max, { ...CANTINA_BASE, ...extra });

// Structural steel / industrial paneling (detailMode: 1)
const wallBack = mk(geoBox(14.0, 6.2, 0.35), 2, { detailMode: 1, metalness: 0.45, roughness: 0.62, fogDensity: 0.028 });
const wallSide = mk(geoBox(0.35, 6.2, 13.0), 2, { detailMode: 1, metalness: 0.45, roughness: 0.60, fogDensity: 0.028 });
const ceilingSlab = mk(geoBox(14.0, 0.28, 13.5), 1, { detailMode: 1, metalness: 0.35, roughness: 0.68, fogDensity: 0.032 });
const ceilingBeam = mk(geoChamferBox(12.8, 0.36, 0.34, 0.04), 4, { detailMode: 1, metalness: 0.72, roughness: 0.36, fogDensity: 0.028 });
const blastDoor = mk(geoChamferBox(2.9, 4.4, 0.38, 0.05), 1, { detailMode: 1, metalness: 0.72, roughness: 0.36, fogDensity: 0.026 });
const pillarMesh = mk(geoChamferBox(0.68, 6.2, 0.68, 0.07), 4, { detailMode: 1, metalness: 0.72, roughness: 0.34, fogDensity: 0.026 });
const barCounter = mk(geoChamferBox(0.95, 1.04, 6.2, 0.05), 1, { detailMode: 0, metalness: 0.18, roughness: 0.56, fogDensity: 0.026 });
const barTop = mk(geoChamferBox(1.18, 0.09, 6.4, 0.03), 1, { detailMode: 0, metalness: 0.24, roughness: 0.34, fogDensity: 0.022 });
const shelfPlank = mk(geoChamferBox(0.46, 0.06, 5.8, 0.015), 3, { detailMode: 0, metalness: 0.22, roughness: 0.46, fogDensity: 0.026 });
const doorFrame = mk(geoChamferBox(0.32, 3.35, 0.55, 0.04), 2, { detailMode: 1, metalness: 0.78, roughness: 0.30, fogDensity: 0.024 });
const doorHeader = mk(geoChamferBox(0.48, 0.42, 3.1, 0.04), 1, { detailMode: 1, metalness: 0.78, roughness: 0.30, fogDensity: 0.024 });
const crateMesh = mk(geoChamferBox(0.62, 0.62, 0.62, 0.05), 14, { detailMode: 1, metalness: 0.28, roughness: 0.58, fogDensity: 0.028 });
const daisMesh = mk(geoHexRing(1.55, 2.05, 0.38, 8), 2, { detailMode: 1, metalness: 0.68, roughness: 0.28, fogDensity: 0.024 });

// Deep oxblood leather / velvet upholstery (detailMode: 0 preserves true crimson albedo!)
const throneBack = mk(geoChamferBox(2.55, 1.55, 0.38, 0.09), 1, { detailMode: 0, metalness: 0.06, roughness: 0.68, fogDensity: 0.024 });
const seatPad = mk(geoChamferBox(2.35, 0.34, 1.55, 0.08), 1, { detailMode: 0, metalness: 0.06, roughness: 0.62, fogDensity: 0.024 });
const throneArm = mk(geoChamferBox(0.30, 0.58, 1.42, 0.07), 2, { detailMode: 0, metalness: 0.08, roughness: 0.60, fogDensity: 0.024 });
const stoolSeat = mk(geoCylinderY(0.22, 0.21, 0.08, 20, true, 0), 4, { detailMode: 0, metalness: 0.10, roughness: 0.48, fogDensity: 0.024 });

// Brushed metal, brass & hanging pendant fixtures (detailMode: 0 / 3)
const stoolLeg = mk(geoCylinderY(0.032, 0.045, 0.68, 12, true, 0), 4, { detailMode: 0, metalness: 0.88, roughness: 0.22, fogDensity: 0.024 });
const lampShade = mk(geoCylinderY(0.11, 0.36, 0.24, 24, true, 0), 2, { detailMode: 0, metalness: 0.90, roughness: 0.22, fogDensity: 0.022 });
const lampRod = mk(geoCylinderY(0.018, 0.018, 2.55, 10, true, 0), 2, { detailMode: 0, metalness: 0.84, roughness: 0.28, fogDensity: 0.024 });
const bottleUnit = mk(geoCylinderY(0.034, 0.044, 0.21, 16, true, -0.02), 36, { detailMode: 0, metalness: 0.18, roughness: 0.06, fogDensity: 0.018 });
const bottleCap = mk(geoCylinderY(0.014, 0.030, 0.095, 12, true, 0.12), 36, { detailMode: 3, metalness: 0.90, roughness: 0.20, fogDensity: 0.018 });
const cardMesh = mk(geoBox(0.088, 0.004, 0.128), 36, { detailMode: 3, metalness: 0.78, roughness: 0.18, fogDensity: 0.022 });
const hiltMesh = mk(geoCylinder(0.017, 0.021, 0.24, 18, true, 0.02), 4, { detailMode: 0, metalness: 0.95, roughness: 0.14, fogDensity: 0.018 });

// Living cantina instanced props (4 lean draw calls: ceiling fan hub+blades, 6 tumblers, brass tap tower)
const fanHub = mk(geoCylinderY(0.055, 0.18, 0.58, 16, true, 0.18), 1, { detailMode: 1, metalness: 0.86, roughness: 0.30, fogDensity: 0.026 });
const fanBlade = mk(geoChamferBox(1.18, 0.022, 0.19, 0.008), 4, { detailMode: 1, metalness: 0.80, roughness: 0.34, fogDensity: 0.026 });
const tumblerMesh = mk(geoCylinderY(0.039, 0.033, 0.095, 16, true, 0), 6, { detailMode: 0, metalness: 0.16, roughness: 0.06, fogDensity: 0.018 });
const tapTowerMesh = mk(geoCylinderY(0.042, 0.056, 0.44, 16, true, 0.22), 6, { detailMode: 0, metalness: 0.90, roughness: 0.18, fogDensity: 0.020 });

// Pure linear HDR emissive strips, Edison bulbs & slim repulsor rings (detailMode: 5)
const neonBar = mk(geoBox(0.032, 0.030, 5.7), 4, { detailMode: 5, metalness: 0.0, roughness: 0.1, fogDensity: 0.010 });
const sconceStrip = mk(geoBox(0.034, 3.6, 0.034), 6, { detailMode: 5, metalness: 0.0, roughness: 0.1, fogDensity: 0.010 });
const lampBulb = mk(geoSphere(0.064, 10, 14), 2, { detailMode: 5, metalness: 0.0, roughness: 0.1, fogDensity: 0.008 });
const repulsorMesh = mk(geoTorusRing(1.75, 0.020, 48, 10), 4, { detailMode: 5, metalness: 0.0, roughness: 0.1, fogDensity: 0.014 });

// Populate static cantina architecture
const IDQ = [0, 0, 0, 1];
packInst(wallBack, 0, IDQ, [0, 3.0, -5.75], 1.0, [0.22, 0.24, 0.28]); wallBack.upload(1);
packInst(wallSide, 0, IDQ, [-5.42, 3.0, -1.0], 1.0, [0.22, 0.23, 0.27]);
packInst(wallSide, 1, IDQ, [5.12, 3.0, -1.0], 1.0, [0.20, 0.22, 0.26]);
wallSide.upload(2);

packInst(ceilingSlab, 0, IDQ, [0, 5.65, -1.0], 1.0, [0.18, 0.20, 0.24]); ceilingSlab.upload(1);
const BEAM_Z = [-4.2, -1.8, 0.6, 3.0];
for (let i = 0; i < BEAM_Z.length; i++) {
  packInst(ceilingBeam, i, IDQ, [0, 5.34, BEAM_Z[i]], 1.0, [0.30, 0.32, 0.37]);
}
ceilingBeam.upload(BEAM_Z.length);

packInst(blastDoor, 0, IDQ, [LAYOUT.blastDoorX, 2.2, LAYOUT.blastDoorZ], 1.0, [0.32, 0.34, 0.39]); blastDoor.upload(1);

// Pillars
packInst(pillarMesh, 0, IDQ, [-4.85, 3.0, -4.95], 1.0, [0.32, 0.34, 0.40]);
packInst(pillarMesh, 1, IDQ, [0.85, 3.0, -5.25], 1.0, [0.32, 0.34, 0.40]);
packInst(pillarMesh, 2, IDQ, [4.65, 3.0, -5.15], 1.0, [0.32, 0.34, 0.40]);
packInst(pillarMesh, 3, IDQ, [4.65, 3.0, 0.95], 1.0, [0.32, 0.34, 0.40]);
pillarMesh.upload(4);

// Bar counter & 3 shelves (smoked walnut + dark obsidian slab top w/ slate pbrWall overlay)
packInst(barCounter, 0, IDQ, [LAYOUT.barX + 0.55, 0.52, LAYOUT.barZ], 1.0, [0.28, 0.17, 0.11]); barCounter.upload(1);
packInst(barTop, 0, IDQ, [LAYOUT.barX + 0.55, 1.06, LAYOUT.barZ], 1.0, [0.10, 0.09, 0.08]); barTop.upload(1);
packInst(shelfPlank, 0, IDQ, [LAYOUT.shelfX + 0.22, 1.52, LAYOUT.barZ], 1.0, [0.32, 0.19, 0.12]);
packInst(shelfPlank, 1, IDQ, [LAYOUT.shelfX + 0.22, 2.14, LAYOUT.barZ], 1.0, [0.32, 0.19, 0.12]);
packInst(shelfPlank, 2, IDQ, [LAYOUT.shelfX + 0.22, 2.76, LAYOUT.barZ], 1.0, [0.32, 0.19, 0.12]);
shelfPlank.upload(3);

// Subtle slim filmic linear HDR neon accents
packInst(neonBar, 0, IDQ, [LAYOUT.shelfX + 0.02, 1.58, LAYOUT.barZ], 1.0, [0.22, 0.72, 0.92], 0.78);
packInst(neonBar, 1, IDQ, [LAYOUT.shelfX + 0.02, 2.20, LAYOUT.barZ], 1.0, [0.88, 0.34, 0.42], 0.74);
packInst(neonBar, 2, IDQ, [LAYOUT.shelfX + 0.02, 2.82, LAYOUT.barZ], 1.0, [0.95, 0.62, 0.24], 0.76);
packInst(neonBar, 3, IDQ, [LAYOUT.barX + 1.06, 0.90, LAYOUT.barZ], 1.0, [0.96, 0.34, 0.14], 0.76);
neonBar.upload(4);

// Slim vertical sconces + blast-door amber hydraulic seam + lock beacon
packInst(sconceStrip, 0, IDQ, [LAYOUT.blastDoorX, 2.1, LAYOUT.blastDoorZ + 0.23], 1.0, [1.0, 0.56, 0.18], 0.78);
packInst(sconceStrip, 1, IDQ, [-3.65, 2.4, -5.52], 1.0, [1.0, 0.48, 0.18], 0.64);
packInst(sconceStrip, 2, IDQ, [0.85, 2.4, -4.88], 1.0, [0.26, 0.72, 0.92], 0.62);
packInst(sconceStrip, 3, IDQ, [LAYOUT.blastDoorX - 1.15, 1.45, LAYOUT.blastDoorZ + 0.24], 0.24, [1.0, 0.18, 0.10], 1.05);
sconceStrip.upload(4);

// Entrance alcove frame (right wall around volumetric portal)
packInst(doorFrame, 0, IDQ, [LAYOUT.doorX, 1.65, LAYOUT.doorZ - 1.25], 1.0, [0.32, 0.34, 0.40]);
packInst(doorFrame, 1, IDQ, [LAYOUT.doorX, 1.65, LAYOUT.doorZ + 1.25], 1.0, [0.32, 0.34, 0.40]);
doorFrame.upload(2);
packInst(doorHeader, 0, IDQ, [LAYOUT.doorX, 3.22, LAYOUT.doorZ], 1.0, [0.34, 0.28, 0.30]); doorHeader.upload(1);

// Two hanging steel dome pendant lamps physically anchored to ceiling via lampRod
const LAMP_POS = [[-3.35, -2.55], [-3.35, -0.55]];
for (let i = 0; i < 2; i++) {
  packInst(lampRod, i, IDQ, [LAMP_POS[i][0], 4.44, LAMP_POS[i][1]], 1.0, [0.34, 0.36, 0.40]);
  packInst(lampShade, i, IDQ, [LAMP_POS[i][0], 3.15, LAMP_POS[i][1]], 1.0, [0.38, 0.34, 0.30]);
  packInst(lampBulb, i, IDQ, [LAMP_POS[i][0], 3.00, LAMP_POS[i][1]], 1.0, [1.0, 0.78, 0.44], 1.45);
}
lampRod.upload(2); lampShade.upload(2); lampBulb.upload(2);

// 4 Upright Barstools (oxblood leather cushions + brushed steel pedestals)
const STOOL_POS = [[-2.65, -3.1], [-2.65, -2.0], [-2.65, -0.35], [-2.65, 0.95]];
for (let i = 0; i < 4; i++) {
  packInst(stoolSeat, i, IDQ, [STOOL_POS[i][0], 0.70, STOOL_POS[i][1]], 1.0, [0.46, 0.11, 0.11]);
  packInst(stoolLeg,  i, IDQ, [STOOL_POS[i][0], 0.34, STOOL_POS[i][1]], 1.0, [0.58, 0.60, 0.66]);
}
stoolSeat.upload(4); stoolLeg.upload(4);

// Gorrak's octagonal throne dais + slim cyan repulsor rings + deep oxblood leather booth
const qFlat = qXYZWFromEuler(-Math.PI * 0.5, 0, 0);
packInst(daisMesh, 0, qFlat, [LAYOUT.throneX, 0.19, LAYOUT.throneZ], 1.0, [0.32, 0.30, 0.35]); daisMesh.upload(1);
packInst(repulsorMesh, 0, qFlat, [LAYOUT.throneX, 0.04, LAYOUT.throneZ], 1.02, [0.18, 0.80, 0.96], 0.48);
packInst(repulsorMesh, 1, qFlat, [LAYOUT.throneX, 0.26, LAYOUT.throneZ], 0.98, [0.18, 0.80, 0.96], 0.24);
repulsorMesh.upload(2);
packInst(seatPad, 0, IDQ, [LAYOUT.throneX, 0.54, LAYOUT.throneZ], 1.0, [0.42, 0.08, 0.10]); seatPad.upload(1);
packInst(throneBack, 0, IDQ, [LAYOUT.throneX, 1.32, LAYOUT.throneZ - 0.72], 1.0, [0.36, 0.07, 0.09]); throneBack.upload(1);
packInst(throneArm, 0, IDQ, [LAYOUT.throneX - 1.12, 0.86, LAYOUT.throneZ - 0.06], 1.0, [0.38, 0.07, 0.09]);
packInst(throneArm, 1, IDQ, [LAYOUT.throneX + 1.12, 0.86, LAYOUT.throneZ - 0.06], 1.0, [0.38, 0.07, 0.09]);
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
  const warm = (i % 3 === 0) ? [0.46, 0.34, 0.22] : [0.32, 0.28, 0.26];
  packInst(crateMesh, i, qXYZWFromEuler(0, i * 0.23, 0), [cx, cy, cz], cs, warm);
}
crateMesh.upload(CRATES.length);

// Spinning overhead industrial ceiling fan anchor & brushed brass draft tap tower
const FAN_POS = [0.35, 5.18, -1.65];
packInst(fanHub, 0, IDQ, FAN_POS, 1.0, [0.34, 0.36, 0.40]);
fanHub.upload(1);

const TAP_POS = [LAYOUT.barX + 0.36, 1.11, -1.15];
packInst(tapTowerMesh, 0, IDQ, TAP_POS, 1.0, [0.86, 0.68, 0.30]);
// Horizontal brass T-bridge manifold + 3 angled pour spigots toward patrons
packInst(tapTowerMesh, 1, qXYZWFromEuler(Math.PI * 0.5, 0, 0), [TAP_POS[0], TAP_POS[1] + 0.42, TAP_POS[2] - 0.17], 0.78, [0.88, 0.70, 0.32]);
const qSpigot = qXYZWFromEuler(0, 0, -Math.PI * 0.38);
for (let i = 0; i < 3; i++) {
  packInst(tapTowerMesh, 2 + i, qSpigot, [TAP_POS[0] + 0.03, TAP_POS[1] + 0.41, TAP_POS[2] + (i - 1) * 0.11], 0.30, [0.90, 0.74, 0.36]);
}
tapTowerMesh.upload(5);

// ---------------------------------------------------------------------------
// State & FX Controls
// ---------------------------------------------------------------------------
const state = {
  ready: false,
  mode: 'cinema',
  time: 0.0,
  paused: false,
  cameraMode: 'director',
  preset: 'ultra',
  fx: {
    motionBlur: true,
    gtao: true,
    wetSsr: true,
    volSmoke: true,
    anamorphic: true,
    dof: true,
    scope: window.innerWidth > 680,
  },
  overlayDismissed: false,
  xlActive: false,
};

const duelSession = createDuelSession();
const duelInput = {
  moveX: 0,
  moveZ: 0,
  light: false,
  heavy: false,
  parry: false,
  dash: false,
  push: false,
};
const heldKeys = new Set();
let touchMoveX = 0;
let touchMoveZ = 0;
let touchActionMask = { light: false, heavy: false, parry: false, dash: false, push: false };
let qaActionPulse = { light: 0, heavy: 0, parry: 0, dash: 0, push: 0 };
let xlInstance = null;
const defaultCast = {};
let castSlot = 'kaelen';
let exportSlot = 'kaelen';
let lastVoiceSeq = duelSession.voiceSeq;
let activeDuelAudioEl = null;
let resultShownForStatus = 'fighting';

function playVoiceCueSafe(cue) {
  if (!cue || audio.isMuted()) return;
  try {
    if (typeof audio.playVoiceCue === 'function') {
      audio.playVoiceCue(cue);
      return;
    }
    if (activeDuelAudioEl) {
      activeDuelAudioEl.pause();
      activeDuelAudioEl = null;
    }
    const a = new Audio(`./assets/haw-vo/${cue}`);
    a.volume = 0.85;
    activeDuelAudioEl = a;
    a.play().catch(() => {});
  } catch {
    // Ignore audio decode/autoplay errors safely
  }
}

function syncDuelInputFromDevices() {
  let kx = 0, kz = 0;
  if (heldKeys.has('KeyA') || heldKeys.has('ArrowLeft')) kx -= 1;
  if (heldKeys.has('KeyD') || heldKeys.has('ArrowRight')) kx += 1;
  if (heldKeys.has('KeyW') || heldKeys.has('ArrowUp')) kz -= 1;
  if (heldKeys.has('KeyS') || heldKeys.has('ArrowDown')) kz += 1;
  duelInput.moveX = Math.max(-1, Math.min(1, kx + touchMoveX));
  duelInput.moveZ = Math.max(-1, Math.min(1, kz + touchMoveZ));
  duelInput.light = heldKeys.has('KeyJ') || touchActionMask.light || qaActionPulse.light > 0;
  duelInput.heavy = heldKeys.has('KeyK') || touchActionMask.heavy || qaActionPulse.heavy > 0;
  duelInput.parry = heldKeys.has('Space') || touchActionMask.parry || qaActionPulse.parry > 0;
  duelInput.dash = heldKeys.has('ShiftLeft') || heldKeys.has('ShiftRight') || touchActionMask.dash || qaActionPulse.dash > 0;
  duelInput.push = heldKeys.has('KeyE') || touchActionMask.push || qaActionPulse.push > 0;
}

function consumeQaPulses() {
  for (const k of Object.keys(qaActionPulse)) {
    if (qaActionPulse[k] > 0) qaActionPulse[k]--;
  }
}

const particleBuf = new Float32Array(1024 * 8);
const prevKaelenTip = { start: null, end: null };
const prevVexisA = { start: null, end: null };
const prevVexisB = { start: null, end: null };

// Calibrated realistic RigMesh-3D cast (natural skin roughness, metallic armor bevels, subtle SSS)
const chars = {};
const CHAR_DEFS = [
  {
    id: 'kaelen', name: 'Kaelen Vance',
    front: './assets/haw-kaelen-front.png', back: './assets/haw-kaelen-back.png',
    targetH: 1.88, res: 108, roughness: 0.62, metallic: 0.08, normalStrength: 1.30,
    depthScale: 0.36, thickness: 0.14, rimCol: [0.05, 0.14, 0.22],
    sss: 0.0, sssCol: [0.92, 0.36, 0.22], sheen: 0.06,
  },
  {
    id: 'vexis', name: 'Vexis Khor',
    front: './assets/haw-vexis-front.png', back: './assets/haw-vexis-back.png',
    targetH: 1.90, res: 92, roughness: 0.34, metallic: 0.52, normalStrength: 1.70,
    depthScale: 0.42, thickness: 0.16, rimCol: [0.16, 0.04, 0.04],
    sss: 0.0, sssCol: [0.8, 0.2, 0.15], sheen: 0.14,
  },
  {
    id: 'gorrak', name: 'Overlord Gorrak',
    front: './assets/haw-gorrak-front.png', back: './assets/haw-gorrak-back.png',
    targetH: 1.98, res: 80, roughness: 0.60, metallic: 0.12, normalStrength: 1.55,
    depthScale: 0.40, thickness: 0.15, rimCol: [0.12, 0.08, 0.04],
    sss: 0.0, sssCol: [0.76, 0.52, 0.22], sheen: 0.05,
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

function boneWorldPos(poseRes, boneIdx, charPos, yaw, scale) {
  const bp = poseRes.bonePositions;
  const local = [bp[boneIdx * 3] * scale, bp[boneIdx * 3 + 1] * scale, bp[boneIdx * 3 + 2] * scale];
  return add3(charPos, rotYVec(local, yaw));
}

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

const LIGHT_RECEIVERS = [
  wallBack, wallSide, ceilingSlab, ceilingBeam, blastDoor, pillarMesh,
  barCounter, barTop, shelfPlank, doorFrame, doorHeader, daisMesh,
  seatPad, throneBack, throneArm, crateMesh, lampShade, lampRod,
  stoolSeat, stoolLeg, bottleUnit, bottleCap, cardMesh, hiltMesh,
  fanHub, fanBlade, tumblerMesh, tapTowerMesh,
];
function updateLightsOnMeshes(lights) {
  const l0 = lights[0], l1 = lights[1];
  for (const m of LIGHT_RECEIVERS) {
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
    const amp = (i < segments ? Math.sin(f * Math.PI) * 0.12 : 0) * intensity;
    const nx = mid[0] + (hash01(seed + i * 7.1) - 0.5) * amp;
    const ny = mid[1] + (hash01(seed + i * 11.3) - 0.5) * amp;
    const nz = mid[2] + (hash01(seed + i * 13.7) - 0.5) * amp;
    const cur = [nx, ny, nz];
    lines.seg(prev[0], prev[1], prev[2], cur[0], cur[1], cur[2], rgb[0], rgb[1], rgb[2], intensity * 0.72);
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
  const isPlay = state.mode === 'play';
  const ev = isPlay ? evalDuelFrame(duelSession, aspect) : evaluateTimeline(t, aspect);
  const frameT = ev.t;
  t = frameT;

  if (state.cameraMode === 'director') {
    setDirectorCam(ev.cam.eye, ev.cam.target, ev.cam.fovRad, aspect, ev.cam.traumaShake, frameT);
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

  const kHand = boneWorldPos(kPose, 12, kWorld, ev.kaelen.yaw, kCh.scale);
  const vHand = boneWorldPos(vPose, 12, vWorld, ev.vexis.yaw, vCh.scale);
  const kLHand = boneWorldPos(kPose, 8, kWorld, ev.kaelen.yaw, kCh.scale);

  // Mathematically locked saber blade directions meeting at clashPos during clash/lock beats
  const kFwdDefault = norm3(rotYVec([0.16, 0.72, 0.66], ev.kaelen.yaw));
  const kToClash = norm3(sub3(ev.clash.pos, kHand));
  const kDir = norm3(lerp3(kFwdDefault, kToClash, ev.kaelen.aimAtClash));

  const spin = ev.vexis.staffSpin;
  const vBase = norm3(rotYVec([-0.16, 0.64 + Math.sin(spin) * 0.25, 0.74 * Math.cos(spin * 0.5)], ev.vexis.yaw));
  const vToClash = norm3(sub3(ev.clash.pos, vHand));
  const vDir = norm3(lerp3(vBase, vToClash, ev.vexis.aimAtClash));

  const kBladeStart = add3(kHand, scale3(kDir, 0.14));
  const kBladeEnd   = add3(kBladeStart, scale3(kDir, 1.18 * ev.kaelen.bladeIgnited));
  const kMid        = lerp3(kBladeStart, kBladeEnd, 0.5);

  const vBladeAStart = add3(vHand, scale3(vDir, 0.16));
  const vBladeAEnd   = add3(vBladeAStart, scale3(vDir, 1.08 * ev.vexis.bladeAIgnited));
  const vBladeBStart = add3(vHand, scale3(vDir, -0.14));
  const vBladeBEnd   = add3(vBladeBStart, scale3(vDir, -1.04 * ev.vexis.bladeBIgnited));
  const vMid         = lerp3(vBladeAStart, vBladeAEnd, 0.45);

  // Calibrated dynamic HDR room lights (for floor, PBR bulkheads, blast door, props)
  const clashActive = ev.clash.intensity;
  const lights = [
    {
      pos: ev.kaelen.bladeIgnited > 0.05 ? kMid : [-2.2, 2.4, 1.2],
      col: ev.kaelen.bladeIgnited > 0.05 ? [0.22, 1.18, 2.05] : [0.34, 0.56, 0.85],
    },
    {
      pos: ev.vexis.bladeAIgnited > 0.05 ? vMid : [LAYOUT.doorX - 0.6, 1.9, LAYOUT.doorZ],
      col: ev.vexis.bladeAIgnited > 0.05 ? [2.15, 0.24, 0.18] : [0.85, 0.34, 0.40],
    },
    {
      pos: ev.clash.forceGlowPos || ev.clash.pos,
      col: ev.clash.forceGlowPos
        ? [0.38, 1.48, 2.55]
        : [1.9 * clashActive + 0.22, 1.6 * clashActive + 0.20, 2.0 * clashActive + 0.22],
    },
    {
      pos: [-3.35, 2.85, -1.55], // Warm 2700K bar pendant bounce!
      col: [1.35, 0.82, 0.36],
    },
  ];
  if (ev.barStoolFire > 0.05) {
    const fl = 0.85 + Math.sin(frameT * 17.0) * 0.15;
    lights[2] = { pos: LAYOUT.stoolFirePos, col: [2.8 * ev.barStoolFire * fl, 1.15 * ev.barStoolFire * fl, 0.22 * ev.barStoolFire * fl] };
  }
  const strobe = Math.max(0, Math.min(1, ev.strobe || 0));
  if (strobe > 0.01) {
    // Deep crimson emergency ceiling pulse (kept restrained so character faces never wash out)
    lights[1].col = [
      lights[1].col[0] + strobe * 0.72,
      lights[1].col[1] * (1.0 - strobe * 0.25) + strobe * 0.05,
      lights[1].col[2] * (1.0 - strobe * 0.25) + strobe * 0.04,
    ];
    lights[3].col = [
      lights[3].col[0] + strobe * 0.42,
      lights[3].col[1] * (1.0 - strobe * 0.28),
      lights[3].col[2] * (1.0 - strobe * 0.32),
    ];
  }

  updateLightsOnMeshes(lights);

  // Dynamic elliptical contact shadows under Kaelen's boots, Vexis's boots, and the 4 barstools
  const contactShadows = [
    [ev.kaelen.pos[0], ev.kaelen.pos[2], 0.52, ev.kaelen.visible ? 0.68 : 0.0],
    [ev.vexis.pos[0],  ev.vexis.pos[2],  0.52, ev.vexis.visible  ? 0.68 : 0.0],
    [STOOL_POS[0][0], STOOL_POS[0][1], 0.38, 0.62],
    [STOOL_POS[1][0], STOOL_POS[1][1], 0.38, 0.62],
    [STOOL_POS[2][0], STOOL_POS[2][1], 0.38, 0.62],
    [STOOL_POS[3][0], STOOL_POS[3][1], 0.38, 0.62],
  ];

  // Spinning overhead industrial ceiling fan (4 angled steel blades rotating at t * 2.1 rad/s)
  const fanPitch = 0.22;
  const sp = Math.sin(fanPitch * 0.5), cp = Math.cos(fanPitch * 0.5);
  for (let i = 0; i < 4; i++) {
    const ang = frameT * 2.1 + i * (Math.PI * 0.5);
    const sy = Math.sin(ang * 0.5), cy = Math.cos(ang * 0.5);
    const qBlade = [cy * sp, sy * cp, -sy * sp, cy * cp];
    const bPos = [FAN_POS[0] + Math.cos(ang) * 0.68, FAN_POS[1] - 0.09, FAN_POS[2] - Math.sin(ang) * 0.68];
    packInst(fanBlade, i, qBlade, bPos, 1.0, [0.30, 0.32, 0.36], 0.0);
  }
  fanBlade.upload(4);

  // 6 crystal whiskey tumblers on the veined obsidian-slate bar top driven by evalTumblers(t)
  const tumblers = isPlay ? ev.duelTumblers : evalTumblers(frameT);
  const nTumblers = Math.min(6, tumblers.length);
  for (let i = 0; i < nTumblers; i++) {
    const tu = tumblers[i];
    const ts = typeof tu.scale === 'number'
      ? tu.scale
      : (Array.isArray(tu.scale) ? Math.max(0.5, tu.scale[1] / 0.095) : 1.0);
    packInst(tumblerMesh, i, tu.quat || IDQ, tu.pos, ts, tu.color || [0.74, 0.84, 0.92], 0.02);
  }
  tumblerMesh.upload(nTumblers);

  // Realistic dark smoked glass liquor bottles (emissive: 0.03!) + brushed brass caps (0.0)
  const bottles = isPlay ? ev.duelBottles : evalBottles(frameT);
  for (let i = 0; i < bottles.length; i++) {
    const b = bottles[i];
    const s = 0.88 + (b.scale[1] - 0.26) * 2.2;
    packInst(bottleUnit, i, b.quat, b.pos, s, b.color, 0.03);
    packInst(bottleCap,  i, b.quat, b.pos, s, [0.76, 0.60, 0.32], 0.0);
  }
  bottleUnit.upload(bottles.length);
  bottleCap.upload(bottles.length);

  // Metallic gold-foil / obsidian / burgundy vault cards (emissive: 0.04!)
  const cards = isPlay ? ev.duelCards : evalCards(frameT);
  for (let i = 0; i < cards.length; i++) {
    packInst(cardMesh, i, cards[i].quat, cards[i].pos, 1.45, cards[i].color, 0.04);
  }
  cardMesh.upload(cards.length);

  // Sleek machined saber hilts locked strictly to rHand bones
  let hiltCount = 0;
  if (ev.kaelen.visible) {
    packInst(hiltMesh, hiltCount++, quatFromToZ(kDir), kHand, 1.0, [0.72, 0.76, 0.82], 0.0);
  }
  if (ev.vexis.visible) {
    packInst(hiltMesh, hiltCount++, quatFromToZ(vDir), vHand, 1.25, [0.36, 0.38, 0.44], 0.0);
  }
  hiltMesh.upload(hiltCount);

  // ---------------- HDR RENDER PASS ----------------
  post.begin(cw, ch);
  gl.clearColor(0.010, 0.012, 0.018, 1.0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.depthMask(true);

  // Wet basalt flagstone floor w/ SSR, warm 2700K pools, contact AO shadows & cooling scorches
  const scorches = isPlay ? ev.duelScorches : evalScorches(frameT);
  floor.draw(cam, frameT, { ssr: state.fx.wetSsr, gtao: state.fx.gtao, lights, scorches, contactShadows });
  countDraw(2);

  // Static linear-HDR cantina architecture + ceiling + steel I-beams + pendant rods
  wallBack.draw(1, cam, t); countDraw(12);
  wallSide.draw(2, cam, t); countDraw(24);
  ceilingSlab.draw(1, cam, t); countDraw(12);
  ceilingBeam.draw(BEAM_Z.length, cam, t); countDraw(BEAM_Z.length * 128);
  blastDoor.draw(1, cam, t); countDraw(128);
  pillarMesh.draw(4, cam, t); countDraw(512);
  barCounter.draw(1, cam, t); countDraw(128);
  barTop.draw(1, cam, t); countDraw(128);
  shelfPlank.draw(3, cam, t); countDraw(384);
  neonBar.draw(4, cam, t); countDraw(48);
  sconceStrip.draw(4, cam, t); countDraw(48);
  doorFrame.draw(2, cam, t); countDraw(256);
  doorHeader.draw(1, cam, t); countDraw(128);
  lampRod.draw(2, cam, t); countDraw(120);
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
  fanHub.draw(1, cam, t); countDraw(64);
  fanBlade.draw(4, cam, t); countDraw(512);
  tapTowerMesh.draw(5, cam, t); countDraw(320);
  if (nTumblers > 0) { tumblerMesh.draw(nTumblers, cam, t); countDraw(nTumblers * 64); }
  bottleUnit.draw(bottles.length, cam, t); countDraw(bottles.length * 64);
  bottleCap.draw(bottles.length, cam, t); countDraw(bottles.length * 48);
  if (cards.length > 0) { cardMesh.draw(cards.length, cam, t); countDraw(cards.length * 12); }
  if (hiltCount > 0) { hiltMesh.draw(hiltCount, cam, t); countDraw(hiltCount * 64); }

  // Textured PBR architectural overlays reacting dynamically to the 4 HDR lights!
  pbrWall.draw(cam, [0, 3.0, -5.54], [14.0, 6.2], 0, {
    tex: texLib.bulkheadTex, repeat: [3.2, 1.8], lights, roughness: 0.56, metalness: 0.42, ambient: 0.68,
  }); countDraw(2);
  pbrWall.draw(cam, [-5.21, 3.0, -1.0], [13.0, 6.2], Math.PI * 0.5, {
    tex: texLib.bulkheadTex, repeat: [3.0, 1.8], lights, roughness: 0.56, metalness: 0.42, ambient: 0.66,
  }); countDraw(2);
  pbrWall.draw(cam, [4.91, 3.0, -1.0], [13.0, 6.2], -Math.PI * 0.5, {
    tex: texLib.bulkheadTex, repeat: [3.0, 1.8], lights, roughness: 0.56, metalness: 0.42, ambient: 0.64,
  }); countDraw(2);
  pbrWall.draw(cam, [LAYOUT.blastDoorX, 2.2, LAYOUT.blastDoorZ + 0.22], [2.86, 4.34], 0, {
    tex: texLib.blastDoorTex, repeat: [1, 1], lights, roughness: 0.42, metalness: 0.62, ambient: 0.72,
  }); countDraw(2);
  pbrWall.draw(cam, [LAYOUT.barX + 1.055, 0.52, LAYOUT.barZ], [6.15, 1.02], Math.PI * 0.5, {
    tex: texLib.barWoodTex, repeat: [3.0, 1.0], lights, roughness: 0.44, metalness: 0.24, ambient: 0.80,
  }); countDraw(2);
  // Horizontal dark veined obsidian-slate bar top overlay (-90° around X => normal points +Y)
  const barTopModel = new Float32Array([
    1.19, 0,    0,     0,
    0,    0,   -6.41,  0,
    0,    1,    0,     0,
    LAYOUT.barX + 0.55, 1.108, LAYOUT.barZ, 1,
  ]);
  pbrWall.draw(cam, [LAYOUT.barX + 0.55, 1.108, LAYOUT.barZ], [1, 1], 0, {
    model: barTopModel, tex: texLib.barTopTex, repeat: [1.0, 4.5], lights, roughness: 0.30, metalness: 0.16, ambient: 0.68,
  }); countDraw(2);
  pbrWall.draw(cam, [LAYOUT.throneX, 1.32, LAYOUT.throneZ - 0.50], [2.28, 1.36], 0, {
    tex: texLib.velvetTex, repeat: [2.0, 1.2], lights, roughness: 0.62, metalness: 0.08, ambient: 0.90,
  }); countDraw(2);

  // Illuminated neon cantina sign, chipped hazard lintel & 3D rain-alley doorway portal
  signQuad.draw(cam, [LAYOUT.doorX - 0.16, 4.08, LAYOUT.doorZ], [3.55, 1.12], -Math.PI * 0.5, { tex: texLib.signTex, emissive: 1.25 });
  countDraw(2);
  hazardQuad.draw(cam, [LAYOUT.doorX - 0.25, 3.22, LAYOUT.doorZ], [3.08, 0.34], -Math.PI * 0.5, { tex: texLib.hazardTex, emissive: 0.58 });
  countDraw(2);
  portalQuad.draw(cam, [LAYOUT.doorX + 0.04, 1.55, LAYOUT.doorZ], [2.42, 3.08], -Math.PI * 0.5, { time: t, intensity: 1.05 });
  countDraw(2);

  // Draw RigMesh-3D 20-bone GPU-DQS characters calibrated against PBR_TEX_FS 18/d^2 (balanced filmic key/fill, zero wax washout!)
  if (ev.gorrak.visible) {
    const gQ = qWXYZFromYaw(ev.gorrak.yaw);
    gCh.skinned.draw(cam, gPose.skinDualQuats, gCh.texBundle, {
      pose: [gQ[0], gQ[1], gQ[2], gQ[3], gWorld[0], gWorld[1], gWorld[2]],
      scale: gCh.scale,
      keyPos: [LAYOUT.throneX - 1.1, 3.2, LAYOUT.throneZ + 2.8],
      keyCol: [0.85, 0.66, 0.42],
      fillPos: [-3.2, 2.4, -0.5],
      fillCol: [0.28, 0.40, 0.58],
      rimCol: gCh.def.rimCol,
      normalScale: 1.0,
      sss: gCh.def.sss,
      sssCol: gCh.def.sssCol,
      sheen: gCh.def.sheen,
    });
    countDraw(gCh.tris);
  }
  if (ev.kaelen.visible) {
    const kQ = qWXYZFromYaw(ev.kaelen.yaw);
    const kKey = add3(ev.kaelen.pos, [-1.4, 2.4, 2.4]);
    const kKeyCol = ev.kaelen.bladeIgnited > 0.1 ? [0.66, 0.80, 0.94] : [0.82, 0.72, 0.62];
    const kFillPos = add3(ev.vexis.pos, [0.4, 1.8, 1.6]);
    const kFillCol = ev.vexis.bladeAIgnited > 0.1 ? [0.62, 0.22, 0.20] : [0.24, 0.34, 0.48];
    kCh.skinned.draw(cam, kPose.skinDualQuats, kCh.texBundle, {
      pose: [kQ[0], kQ[1], kQ[2], kQ[3], kWorld[0], kWorld[1], kWorld[2]],
      scale: kCh.scale,
      keyPos: kKey,
      keyCol: kKeyCol,
      fillPos: kFillPos,
      fillCol: kFillCol,
      rimCol: kCh.def.rimCol,
      normalScale: 1.0,
      sss: kCh.def.sss,
      sssCol: kCh.def.sssCol,
      sheen: kCh.def.sheen,
    });
    countDraw(kCh.tris);
  }
  if (ev.vexis.visible) {
    const vQ = qWXYZFromYaw(ev.vexis.yaw);
    const vKeyPos = add3(ev.vexis.pos, [1.2, 2.5, 2.5]);
    const vKeyCol = ev.vexis.bladeAIgnited > 0.1 ? [1.12, 0.68, 0.74] : [0.92, 1.04, 1.32];
    const vFillPos = add3(ev.kaelen.pos, [-0.5, 1.8, 1.8]);
    const vFillCol = ev.kaelen.bladeIgnited > 0.1 ? [0.48, 0.95, 1.40] : [0.36, 0.52, 0.76];
    vCh.skinned.draw(cam, vPose.skinDualQuats, vCh.texBundle, {
      pose: [vQ[0], vQ[1], vQ[2], vQ[3], vWorld[0], vWorld[1], vWorld[2]],
      scale: vCh.scale,
      keyPos: vKeyPos,
      keyCol: vKeyCol,
      fillPos: vFillPos,
      fillCol: vFillCol,
      rimCol: vCh.def.rimCol,
      normalScale: 1.05,
      sheen: vCh.def.sheen,
    });
    countDraw(vCh.tris);
  }

  // HDR Plasma Blades + Swept Motion-Blur Trails
  if (ev.kaelen.visible && ev.kaelen.bladeIgnited > 0.02) {
    if (state.fx.motionBlur && ev.cam.motionBlurAmt > 0.1 && prevKaelenTip.start) {
      sabers.drawTrail(cam, kBladeStart, kBladeEnd, prevKaelenTip.start, prevKaelenTip.end, [0.16, 0.78, 1.0], ev.cam.motionBlurAmt * 0.85);
      countDraw(2);
    }
    sabers.drawBlade(cam, kBladeStart, kBladeEnd, [0.16, 0.78, 1.0], 0.118, 0.92, [0.94, 0.99, 1.0], t);
    countDraw(2);
    prevKaelenTip.start = kBladeStart.slice();
    prevKaelenTip.end = kBladeEnd.slice();
  } else {
    prevKaelenTip.start = null;
  }

  if (ev.vexis.visible && ev.vexis.bladeAIgnited > 0.02) {
    if (state.fx.motionBlur && ev.cam.motionBlurAmt > 0.1 && prevVexisA.start) {
      sabers.drawTrail(cam, vBladeAStart, vBladeAEnd, prevVexisA.start, prevVexisA.end, [1.0, 0.14, 0.10], ev.cam.motionBlurAmt * 0.82);
      countDraw(2);
    }
    sabers.drawBlade(cam, vBladeAStart, vBladeAEnd, [1.0, 0.12, 0.09], 0.118, 0.92, [1.0, 0.94, 0.90], t);
    countDraw(2);
    prevVexisA.start = vBladeAStart.slice();
    prevVexisA.end = vBladeAEnd.slice();
  } else {
    prevVexisA.start = null;
  }
  if (ev.vexis.visible && ev.vexis.bladeBIgnited > 0.02) {
    if (state.fx.motionBlur && ev.cam.motionBlurAmt > 0.1 && prevVexisB.start) {
      sabers.drawTrail(cam, vBladeBStart, vBladeBEnd, prevVexisB.start, prevVexisB.end, [1.0, 0.14, 0.10], ev.cam.motionBlurAmt * 0.78);
      countDraw(2);
    }
    sabers.drawBlade(cam, vBladeBStart, vBladeBEnd, [1.0, 0.12, 0.09], 0.114, 0.88, [1.0, 0.94, 0.90], t);
    countDraw(2);
    prevVexisB.start = vBladeBStart.slice();
    prevVexisB.end = vBladeBEnd.slice();
  } else {
    prevVexisB.start = null;
  }

  // Softened volumetric warm 2700K pendant cones, throne spotlight & doorway mist shaft
  if (state.fx.volSmoke) {
    lightCone.draw(cam, [-3.35, 3.04, -2.55], 0.36, 1.72, 2.95, [1.0, 0.78, 0.48], 0.075, t);
    countDraw(48);
    lightCone.draw(cam, [-3.35, 3.04, -0.55], 0.36, 1.72, 2.95, [1.0, 0.78, 0.48], 0.075, t + 2.3);
    countDraw(48);
    lightCone.draw(cam, [LAYOUT.doorX - 0.55, 2.95, LAYOUT.doorZ], 0.65, 1.90, 2.85, [0.38, 0.68, 0.96], 0.045, t * 0.8);
    countDraw(48);
    lightCone.draw(cam, [LAYOUT.throneX, 4.90, LAYOUT.throneZ + 0.15], 0.75, 2.55, 4.80, [1.0, 0.76, 0.44], 0.032, t * 0.5 + 1.1);
    countDraw(48);
  }

  // Tight plasma micro-arcs, velocity-stretched welding spark streaks & shockwave ring (1 draw call!)
  lines.clear();
  if (ev.clash.lightning > 0.08) {
    const seed = Math.floor(t * 28.0) * 19.3;
    // 5 tight white-hot core arcs hugging the blade lock
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + seed * 0.4;
      const rad = 0.22 + hash01(seed + i * 5.7) * 0.26;
      const tgt = [ev.clash.pos[0] + Math.cos(a) * rad, ev.clash.pos[1] + Math.sin(a) * rad * 0.85, ev.clash.pos[2] + (hash01(seed + i * 9.3) - 0.5) * 0.18];
      addLightningBolt(ev.clash.pos, tgt, seed + i * 29.0, [0.96, 0.98, 1.0], ev.clash.lightning * 0.68, 5);
    }
    // 4 cyan/crimson secondary plasma forks
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + seed * 0.25 + 0.45;
      const rad = 0.26 + hash01(seed + 71 + i * 7.1) * 0.30;
      const tgt = [ev.clash.pos[0] + Math.cos(a) * rad, ev.clash.pos[1] + Math.sin(a) * rad * 0.9, ev.clash.pos[2] + (hash01(seed + 37 + i * 11.1) - 0.5) * 0.24];
      const col = (i % 2 === 0) ? [0.42, 0.86, 1.0] : [1.0, 0.44, 0.40];
      addLightningBolt(ev.clash.pos, tgt, seed + 100 + i * 31.0, col, ev.clash.lightning * 0.58, 5);
    }
  }
  if (ev.clash.intensity > 0.15) {
    // 64 * intensity velocity-aligned ballistic incandescent welding spark streaks bouncing off y=0.02
    const nStreaks = Math.floor(64 * ev.clash.intensity);
    const dtStreak = 0.022;
    for (let i = 0; i < nStreaks; i++) {
      const cyc = ((t * (1.7 + hash01(i * 13.7) * 1.3)) + hash01(i * 17.3)) % 1.0;
      const cycPrev = Math.max(0.0, cyc - dtStreak);
      const a = hash01(i * 19.1) * Math.PI * 2;
      const elv = (hash01(i * 23.3) - 0.22) * 2.1;
      const spd = 2.6 + hash01(i * 29.7) * 5.8;
      const vx = Math.cos(a) * Math.cos(elv) * spd;
      const vz = Math.sin(a) * Math.cos(elv) * spd;
      const vy = Math.sin(elv) * spd;
      const px = ev.clash.pos[0] + vx * cyc;
      const pz = ev.clash.pos[2] + vz * cyc;
      let py = ev.clash.pos[1] + vy * cyc - 4.9 * cyc * cyc;
      if (py < 0.02) py = Math.abs(py - 0.02) * 0.40 + 0.02;
      const qx = ev.clash.pos[0] + vx * cycPrev;
      const qz = ev.clash.pos[2] + vz * cycPrev;
      let qy = ev.clash.pos[1] + vy * cycPrev - 4.9 * cycPrev * cycPrev;
      if (qy < 0.02) qy = Math.abs(qy - 0.02) * 0.40 + 0.02;
      const hot = (i % 3 === 0);
      const alpha = (1.0 - cyc * 0.85) * Math.min(1.0, ev.clash.intensity * 1.15);
      lines.seg(qx, qy, qz, px, py, pz, 1.0, hot ? 0.94 : 0.64, hot ? 0.72 : 0.18, alpha);
    }
  }
  if (ev.clash.shockwave > 0.02 && ev.clash.shockwave < 0.96) {
    const sw = ev.clash.shockwave;
    const rad = 0.35 + sw * 6.8;
    const segs = 40;
    const alpha = (1 - sw) * 0.88;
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

  // Fine cinema dust motes & 70 pinpoint incandescent embers (1 draw call!)
  let pCount = 0;
  for (let i = 0; i < 160; i++) {
    const life = (hash01(i * 11) + t * 0.07) % 1.0;
    let x, z, y;
    if (i < 80) {
      const lx = -3.35, lz = (i % 2 === 0) ? -2.55 : -0.55;
      x = lx + (hash01(i * 3) - 0.5) * 2.1;
      z = lz + (hash01(i * 5) - 0.5) * 2.1;
      y = 0.8 + life * 2.4;
    } else {
      x = (hash01(i * 3) - 0.5) * 9.0;
      z = (hash01(i * 5) - 0.5) * 8.6 - 1.0;
      y = 0.3 + life * 4.0;
    }
    const warm = (i % 3) !== 0;
    const o = pCount++ * 8;
    particleBuf[o] = x; particleBuf[o + 1] = y; particleBuf[o + 2] = z; particleBuf[o + 3] = 0.006 + hash01(i * 7) * 0.006;
    particleBuf[o + 4] = warm ? 1.0 : 0.45; particleBuf[o + 5] = warm ? 0.72 : 0.82; particleBuf[o + 6] = warm ? 0.34 : 1.0;
    particleBuf[o + 7] = Math.sin(life * Math.PI) * 0.14;
  }
  if (ev.clash.intensity > 0.15) {
    const nSp = Math.floor(70 * ev.clash.intensity);
    for (let i = 0; i < nSp; i++) {
      const cyc = ((t * (1.8 + hash01(i * 13) * 1.4)) + hash01(i * 17)) % 1.0;
      const a = hash01(i * 19) * Math.PI * 2;
      const elv = (hash01(i * 23) - 0.28) * 2.2;
      const spd = 2.0 + hash01(i * 29) * 5.2;
      const px = ev.clash.pos[0] + Math.cos(a) * Math.cos(elv) * spd * cyc;
      const pz = ev.clash.pos[2] + Math.sin(a) * Math.cos(elv) * spd * cyc;
      let py = ev.clash.pos[1] + Math.sin(elv) * spd * cyc - 4.8 * cyc * cyc;
      if (py < 0.04) py = Math.abs(py - 0.04) * 0.42 + 0.04;
      const isHot = (i % 3) === 0;
      const o = pCount++ * 8;
      particleBuf[o] = px; particleBuf[o + 1] = py; particleBuf[o + 2] = pz; particleBuf[o + 3] = (0.006 + hash01(i * 31) * 0.005) * (1 - cyc * 0.35);
      particleBuf[o + 4] = 1.0;
      particleBuf[o + 5] = isHot ? 0.94 : 0.62;
      particleBuf[o + 6] = isHot ? 0.72 : 0.20;
      particleBuf[o + 7] = (1 - cyc) * 1.15;
    }
  }
  if (ev.clash.forceGlowPos && ev.clash.shockwave > 0.01 && ev.clash.shockwave < 0.85) {
    for (let i = 0; i < 64; i++) {
      const a = hash01(i * 41) * Math.PI * 2;
      const r = ev.clash.shockwave * (1.2 + hash01(i * 43) * 2.6);
      const o = pCount++ * 8;
      particleBuf[o] = kLHand[0] + Math.cos(a) * r;
      particleBuf[o + 1] = kLHand[1] + (hash01(i * 47) - 0.5) * 0.85;
      particleBuf[o + 2] = kLHand[2] + Math.sin(a) * r;
      particleBuf[o + 3] = 0.055 * (1 - ev.clash.shockwave);
      particleBuf[o + 4] = 0.35; particleBuf[o + 5] = 0.88; particleBuf[o + 6] = 1.0;
      particleBuf[o + 7] = (1 - ev.clash.shockwave) * 0.85;
    }
  }
  if (ev.barStoolFire > 0.05) {
    for (let i = 0; i < 110; i++) {
      const cyc = (t * (1.35 + hash01(i * 53) * 1.1) + hash01(i * 59)) % 1.0;
      const o = pCount++ * 8;
      particleBuf[o] = LAYOUT.stoolFirePos[0] + (hash01(i * 61) - 0.5) * 0.42 * (1 + cyc * 0.5);
      particleBuf[o + 1] = LAYOUT.stoolFirePos[1] + cyc * 1.35;
      particleBuf[o + 2] = LAYOUT.stoolFirePos[2] + (hash01(i * 67) - 0.5) * 0.42 * (1 + cyc * 0.5);
      particleBuf[o + 3] = (0.12 + hash01(i * 71) * 0.10) * (1 - cyc * 0.45) * ev.barStoolFire;
      particleBuf[o + 4] = 1.0;
      particleBuf[o + 5] = 0.56 * (1 - cyc * 0.72);
      particleBuf[o + 6] = 0.10 * (1 - cyc);
      particleBuf[o + 7] = Math.sin(cyc * Math.PI) * 0.72 * ev.barStoolFire;
    }
  }
  const nScorch = Math.min(6, scorches.length);
  for (let si = 0; si < nScorch; si++) {
    const sc = scorches[si];
    if (!sc || sc.heat <= 0.04 || pCount >= 1012) continue;
    const scLen = sc.len || 1.0;
    const sy = Math.sin(sc.yaw || 0), cy = Math.cos(sc.yaw || 0);
    const scCol = sc.col || [1.0, 0.42, 0.10];
    for (let j = 0; j < 12 && pCount < 1024; j++) {
      const cyc = (t * (0.42 + hash01(si * 37 + j * 13) * 0.48) + hash01(si * 53 + j * 19)) % 1.0;
      const along = (hash01(si * 17 + j * 29) - 0.5) * scLen * 0.85;
      const drift = Math.sin(t * 1.9 + si * 2.1 + j * 1.7) * 0.08 * cyc;
      const o = pCount++ * 8;
      particleBuf[o]     = sc.pos[0] + cy * along + drift;
      particleBuf[o + 1] = 0.03 + cyc * (0.55 + sc.heat * 0.55);
      particleBuf[o + 2] = sc.pos[2] - sy * along + Math.cos(t * 1.6 + j) * 0.06 * cyc;
      particleBuf[o + 3] = (0.012 + hash01(si * 11 + j * 7) * 0.012) * (1.0 - cyc * 0.45);
      particleBuf[o + 4] = scCol[0];
      particleBuf[o + 5] = scCol[1] * (1.0 - cyc * 0.35);
      particleBuf[o + 6] = scCol[2] * (1.0 - cyc * 0.50);
      particleBuf[o + 7] = Math.sin(cyc * Math.PI) * 0.42 * sc.heat;
    }
  }
  particles.draw(cam, particleBuf, pCount, true);
  countDraw(1);

  // Subtle horizontal anamorphic cinema lens flare
  if (state.fx.anamorphic && ev.clash.anamorphic > 0.05) {
    const fPos = ev.clash.forceGlowPos && ev.clash.shockwave < 0.35 ? ev.clash.forceGlowPos : ev.clash.pos;
    const fModel = new Float32Array([
      2.6, 0, 0, 0,
      0, 0.72, 0, 0,
      0, 0, 1, 0,
      fPos[0], fPos[1], fPos[2], 1,
    ]);
    const rx = cam.view[0], ry = cam.view[4], rz = cam.view[8];
    const ux = cam.view[1], uy = cam.view[5], uz = cam.view[9];
    fModel[0] = rx * 2.5; fModel[1] = ry * 2.5; fModel[2] = rz * 2.5;
    fModel[4] = ux * 0.68; fModel[5] = uy * 0.68; fModel[6] = uz * 0.68;
    flareQuad.draw(cam, fPos, [1, 1], 0, {
      model: fModel,
      tint: [0.68, 0.84, 1.0],
      intensity: ev.clash.anamorphic * 0.44,
    });
    countDraw(2);
  }

  // 35mm Filmic ACES PostFX Resolve
  post.end({
    cam,
    ao: { enabled: state.fx.gtao, radius: 0.62, bias: 0.03, intensity: 1.45 },
    fog: {
      enabled: state.fx.volSmoke,
      lightPos: [LAYOUT.doorX, 1.9, LAYOUT.doorZ],
      lightColor: [0.46, 0.64, 0.92],
      color: FOG_COL,
      density: 0.028,
      heightFalloff: 0.38,
      baseHeight: 0.1,
      shafts: 0.48,
      scatterG: 0.54,
      time: t,
    },
    dof: {
      enabled: state.fx.dof && state.cameraMode === 'director' && !isPlay,
      focusDist: ev.cam.focusDist,
      aperture: ev.cam.aperture,
      maxBlur: 2.4,
    },
    exposure: 1.14,
    bloomTight: 0.22,
    bloomWide: 0.14,
    ca: 0.0010 + ev.cam.caBoost,
    grade: { preset: 'neutral', contrast: 1.09, saturation: 1.04, vignette: 0.36 },
  });

  if (isPlay) {
    updateDuelHud(ev);
    if (ev.hud && ev.hud.voiceSeq !== lastVoiceSeq) {
      lastVoiceSeq = ev.hud.voiceSeq;
      playVoiceCueSafe(ev.hud.voiceCue);
    }
  } else {
    updateHud(ev);
    audio.tick(t, state.paused, ev);
  }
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
  const fadeCurtain = el('fadeCurtain');
  if (fadeCurtain) {
    const fb = Math.max(0, Math.min(1, ev.fadeBlack || 0));
    fadeCurtain.style.opacity = state.overlayDismissed ? fb.toFixed(3) : '0';
  }
  const finaleCard = el('finaleCard');
  if (finaleCard) {
    const fa = Math.max(0, Math.min(1, ev.finaleAlpha || 0));
    finaleCard.style.opacity = state.overlayDismissed ? fa.toFixed(3) : '0';
  }
  el('stTris').textContent = `${Math.round(triCount / 1000)}K TRIS`;
  el('stDraws').textContent = `${drawCount} DRAWS`;
}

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
function setScope(on) {
  state.fx.scope = Boolean(on);
  document.body.classList.toggle('scope-on', state.fx.scope);
  syncFxButtons();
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

// Apply initial desktop landscape Cinemascope state
setScope(state.fx.scope);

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
    if (k === 'scope') {
      setScope(!state.fx.scope);
    } else {
      state.fx[k] = !state.fx[k];
      syncFxButtons();
    }
    if (state.paused) renderFrame(state.time, 0.016);
  });
});
function syncMuteButtons() {
  const icon = audio.isMuted() ? '🔇' : '🔊';
  if (el('btnMute')) el('btnMute').textContent = icon;
  if (el('btnPlayMute')) el('btnPlayMute').textContent = icon;
}

function toggleMute() {
  audio.unlock();
  const m = audio.setMuted(!audio.isMuted());
  syncMuteButtons();
  return m;
}

function updateDuelHud(ev) {
  const h = ev.hud;
  if (!h) return;
  const badge = el('beatBadge');
  if (badge) badge.dataset.accent = h.vexisPhase === 3 ? 'crimson' : (h.vexisPhase === 2 ? 'dual' : 'azure');
  if (el('beatLabel')) el('beatLabel').textContent = ev.beat.label;

  const kHpPct = Math.max(0, Math.min(100, (h.kaelenHp / Math.max(1, h.kaelenMaxHp)) * 100));
  const vHpPct = Math.max(0, Math.min(100, (h.vexisHp / Math.max(1, h.vexisMaxHp)) * 100));
  if (el('hudKHpNum')) el('hudKHpNum').textContent = `${h.kaelenHp} / ${h.kaelenMaxHp}`;
  if (el('hudKHpBar')) el('hudKHpBar').style.width = `${kHpPct.toFixed(1)}%`;
  if (el('hudKStamNum')) el('hudKStamNum').textContent = `${h.kaelenStamina}`;
  if (el('hudKStamBar')) el('hudKStamBar').style.width = `${Math.max(0, Math.min(100, h.kaelenStamina)).toFixed(1)}%`;
  if (el('hudKForceNum')) el('hudKForceNum').textContent = `${h.kaelenForce}`;
  if (el('hudKForceBar')) el('hudKForceBar').style.width = `${Math.max(0, Math.min(100, h.kaelenForce)).toFixed(1)}%`;

  if (el('hudVHpBar')) el('hudVHpBar').style.width = `${vHpPct.toFixed(1)}%`;
  if (el('hudVPostNum')) el('hudVPostNum').textContent = `${h.vexisPosture}%`;
  if (el('hudVPostBar')) el('hudVPostBar').style.width = `${Math.max(0, Math.min(100, h.vexisPosture)).toFixed(1)}%`;
  if (el('hudVPhase')) el('hudVPhase').textContent = h.vexisPhase === 3 ? 'PHASE III' : (h.vexisPhase === 2 ? 'PHASE II' : 'PHASE I');

  const sr = el('hudStyleRank');
  if (sr) {
    sr.textContent = h.styleRank;
    sr.dataset.rank = h.styleRank;
  }
  if (el('hudCombo')) el('hudCombo').textContent = `×${h.combo}`;
  if (el('hudParries')) el('hudParries').textContent = `P${h.parries}`;

  const callEl = el('duelCallout');
  if (callEl) {
    callEl.textContent = h.callout || '';
    callEl.classList.toggle('show', Boolean(h.callout));
  }

  const resModal = el('duelResultModal');
  if (resModal && h.status !== 'fighting' && resultShownForStatus !== h.status) {
    resultShownForStatus = h.status;
    if (el('duelResultTitle')) el('duelResultTitle').textContent = h.status === 'victory' ? 'VICTORY' : 'DEFEATED';
    if (el('resParries')) el('resParries').textContent = String(h.parries);
    if (el('resMaxCombo')) el('resMaxCombo').textContent = String(h.maxCombo);
    if (el('resRank')) el('resRank').textContent = h.styleRank;
    if (el('resTime')) el('resTime').textContent = `${h.elapsed.toFixed(1)}s`;
    resModal.classList.add('open');
  }
  el('stTris').textContent = `${Math.round(triCount / 1000)}K TRIS`;
  el('stDraws').textContent = `${drawCount} DRAWS`;
}

function setMode(nextMode) {
  const mode = nextMode === 'play' ? 'play' : 'cinema';
  state.mode = mode;
  document.body.classList.toggle('play-mode', mode === 'play');
  if (el('btnModeCinema')) el('btnModeCinema').classList.toggle('active', mode === 'cinema');
  if (el('btnModePlay')) el('btnModePlay').classList.toggle('active', mode === 'play');
  heldKeys.clear();
  touchMoveX = 0;
  touchMoveZ = 0;
  for (const k of Object.keys(touchActionMask)) touchActionMask[k] = false;
  if (mode === 'play') {
    setCameraMode('director');
    setPaused(false);
    resetDuelSession(duelSession);
    lastVoiceSeq = duelSession.voiceSeq;
    resultShownForStatus = 'fighting';
    if (el('duelResultModal')) el('duelResultModal').classList.remove('open');
    if (state.overlayDismissed && !audio.isMuted()) {
      playVoiceCueSafe(duelSession.voiceCue);
    }
  } else {
    if (el('duelResultModal')) el('duelResultModal').classList.remove('open');
    if (activeDuelAudioEl) { activeDuelAudioEl.pause(); activeDuelAudioEl = null; }
  }
  if (state.ready) renderFrame(state.time, 0.016);
}

function isAnyModalOpen() {
  return Boolean(
    el('castModal')?.classList.contains('open') ||
    el('exportModal')?.classList.contains('open') ||
    el('duelResultModal')?.classList.contains('open')
  );
}

// Topbar & Landing listeners
if (el('btnPlayMute')) el('btnPlayMute').addEventListener('click', toggleMute);
if (el('btnModeCinema')) el('btnModeCinema').addEventListener('click', () => { dismissOverlay(); setMode('cinema'); });
if (el('btnModePlay')) el('btnModePlay').addEventListener('click', () => { dismissOverlay(); setMode('play'); });
if (el('btnStartDuel')) {
  el('btnStartDuel').addEventListener('click', () => {
    audio.unlock();
    audio.setMuted(false);
    syncMuteButtons();
    dismissOverlay();
    setMode('play');
  });
}
el('btnStartSound').addEventListener('click', () => {
  audio.unlock();
  audio.setMuted(false);
  syncMuteButtons();
  dismissOverlay();
  setMode('cinema');
  setPaused(false);
  state.time = 0;
});
el('btnStartOrbit').addEventListener('click', () => {
  dismissOverlay();
  setMode('cinema');
  setCameraMode('orbit');
  setPaused(false);
});
if (el('btnResultRematch')) {
  el('btnResultRematch').addEventListener('click', () => {
    el('duelResultModal')?.classList.remove('open');
    resetDuelSession(duelSession);
    lastVoiceSeq = duelSession.voiceSeq;
    resultShownForStatus = 'fighting';
    if (!audio.isMuted()) playVoiceCueSafe(duelSession.voiceCue);
  });
}
if (el('btnResultCinema')) {
  el('btnResultCinema').addEventListener('click', () => {
    el('duelResultModal')?.classList.remove('open');
    setMode('cinema');
    state.time = 0;
    setPaused(false);
  });
}

// Keyboard controls strictly gated by mode
window.addEventListener('keydown', (e) => {
  if (isAnyModalOpen()) {
    if (e.code === 'Escape') {
      el('castModal')?.classList.remove('open');
      el('exportModal')?.classList.remove('open');
    }
    return;
  }
  if (e.key === 'm' || e.key === 'M') { toggleMute(); return; }
  if (e.key === 'f' || e.key === 'F') { setCameraMode(state.cameraMode === 'director' ? 'orbit' : 'director'); return; }
  if (e.key === 'c' || e.key === 'C') { setScope(!state.fx.scope); return; }

  if (state.mode === 'play') {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    heldKeys.add(e.code);
    return;
  }

  // Cinema mode shortcuts (100% preserved)
  if (e.code === 'Space') { e.preventDefault(); setPaused(!state.paused); }
  else if (e.code === 'ArrowRight') { state.time = Math.min(DURATION, state.time + 2.5); }
  else if (e.code === 'ArrowLeft') { state.time = Math.max(0, state.time - 2.5); }
});
window.addEventListener('keyup', (e) => {
  heldKeys.delete(e.code);
});
window.addEventListener('blur', () => {
  heldKeys.clear();
  for (const k of Object.keys(touchActionMask)) touchActionMask[k] = false;
});

// Mouse combat controls strictly gated to play mode & director camera
canvas.addEventListener('mousedown', (e) => {
  if (state.mode !== 'play' || state.cameraMode === 'orbit' || isAnyModalOpen() || !state.overlayDismissed) return;
  if (e.button === 0) qaActionPulse.light = 2;
  else if (e.button === 2) qaActionPulse.parry = 4;
});
canvas.addEventListener('contextmenu', (e) => {
  if (state.mode === 'play') e.preventDefault();
});

// Responsive mobile touch controls
(function bindTouchControls() {
  const joy = el('vJoy');
  const knob = el('vKnob');
  let activeId = null;
  if (joy && knob) {
    const updateJoy = (clientX, clientY) => {
      const r = joy.getBoundingClientRect();
      const cx = r.left + r.width * 0.5;
      const cy = r.top + r.height * 0.5;
      const maxR = Math.max(18, r.width * 0.38);
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) { dx = (dx / dist) * maxR; dy = (dy / dist) * maxR; }
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      touchMoveX = dx / maxR;
      touchMoveZ = dy / maxR;
    };
    const endJoy = () => {
      activeId = null;
      touchMoveX = 0;
      touchMoveZ = 0;
      knob.style.transform = 'translate(-50%, -50%)';
    };
    joy.addEventListener('pointerdown', (e) => {
      activeId = e.pointerId;
      joy.setPointerCapture(e.pointerId);
      updateJoy(e.clientX, e.clientY);
    });
    joy.addEventListener('pointermove', (e) => {
      if (e.pointerId === activeId) updateJoy(e.clientX, e.clientY);
    });
    joy.addEventListener('pointerup', (e) => { if (e.pointerId === activeId) endJoy(); });
    joy.addEventListener('pointercancel', endJoy);
  }
  document.querySelectorAll('#touchPad [data-act]').forEach((btn) => {
    const act = btn.dataset.act;
    const setPressed = (on) => {
      if (act in touchActionMask) touchActionMask[act] = on;
      btn.classList.toggle('pressed', on);
    };
    btn.addEventListener('pointerdown', (e) => { e.preventDefault(); setPressed(true); });
    btn.addEventListener('pointerup', () => setPressed(false));
    btn.addEventListener('pointerleave', () => setPressed(false));
    btn.addEventListener('pointercancel', () => setPressed(false));
  });
})();

// ---------------------------------------------------------------------------
// Custom Fighter Hot-Swap (PNG/JPG or .GLB) & Exporter Modals
// ---------------------------------------------------------------------------
function disposeCharGpu(entry) {
  if (!entry) return;
  try { entry.texBundle?.dispose?.(); } catch {}
  try { entry.skinned?.dispose?.(); } catch {}
}

async function decodeBlobToRGBA(blob, maxDim = 512) {
  const url = URL.createObjectURL(blob);
  try {
    const img = await decodeImg(url);
    return imageSourceToRGBA(img, maxDim);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function buildGlbTextureSet(rawImages) {
  const makeSolid = (w, h, r, g, b, a = 255) => {
    const out = new Uint8Array(w * h * 4);
    for (let i = 0; i < out.length; i += 4) {
      out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = a;
    }
    return out;
  };
  let width = 64, height = 64;
  let albedo = makeSolid(width, height, 198, 204, 214, 255);
  let normal = makeSolid(width, height, 128, 128, 255, 255);
  let orm = makeSolid(width, height, 255, 140, 48, 255);
  try {
    if (rawImages?.albedo?.bytes) {
      const rgba = await decodeBlobToRGBA(new Blob([rawImages.albedo.bytes], { type: rawImages.albedo.mimeType || 'image/png' }), 512);
      width = rgba.width; height = rgba.height; albedo = rgba.data;
      normal = makeSolid(width, height, 128, 128, 255, 255);
      orm = makeSolid(width, height, 255, 140, 48, 255);
    }
    if (rawImages?.normal?.bytes) {
      const nRgba = await decodeBlobToRGBA(new Blob([rawImages.normal.bytes], { type: rawImages.normal.mimeType || 'image/png' }), Math.max(width, height));
      if (nRgba.width === width && nRgba.height === height) normal = nRgba.data;
    }
    if (rawImages?.orm?.bytes) {
      const oRgba = await decodeBlobToRGBA(new Blob([rawImages.orm.bytes], { type: rawImages.orm.mimeType || 'image/png' }), Math.max(width, height));
      if (oRgba.width === width && oRgba.height === height) orm = oRgba.data;
    }
  } catch {
    // Fallback to neutral PBR maps if embedded texture decoding fails
  }
  return { width, height, albedo, normal, orm };
}

function finalizeActorEntry(def, asset, texSet) {
  const m = asset.mesh;
  const hRaw = Math.max(0.1, asset.bounds.max[1] - asset.bounds.min[1]);
  const scale = def.targetH / hRaw;
  const groundY = -asset.bounds.min[1] * scale;
  const nBones = m.rig.boneCount;
  return {
    def,
    asset,
    rig: m.rig,
    scale,
    groundY,
    tris: asset.stats.triangles,
    texBundle: createPBRTextureBundle(gl, texSet, { clamp: true }),
    skinned: createSkinnedRenderer(gl, m, Math.max(32, nBones)),
    scratch: {
      twists: new Float64Array(nBones * 6),
      bonePositions: new Float32Array(nBones * 3),
    },
  };
}

function downloadBlob(data, filename, mimeType = 'application/octet-stream') {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildPortableSceneLauncherHTML(activeCharName) {
  const safeName = String(activeCharName).replace(/[<>&"]/g, '');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>VÆKTOR · ${safeName} · The House Always Wins Launcher</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#05060b;color:#f5f4f0;font-family:system-ui,sans-serif;text-align:center;padding:24px}
  .card{max-width:520px;padding:28px;border-radius:18px;border:1px solid rgba(255,255,255,.16);background:rgba(12,15,24,.92)}
  a{display:inline-block;margin-top:16px;padding:12px 22px;border-radius:999px;background:linear-gradient(95deg,#1d8fcc,#b82924);color:#fff;text-decoration:none;font-weight:700;letter-spacing:.08em}
  code{display:block;margin-top:14px;padding:10px;border-radius:8px;background:#0b0d14;color:#8ee3ff;font-size:12px}
</style>
</head>
<body>
  <div class="card">
    <h2>THE HOUSE ALWAYS WINS</h2>
    <p>Portable launcher featuring <strong>${safeName}</strong> on the VÆKTOR Raw WebGL2 HDR engine.</p>
    <a href="./house-always-wins.html">Launch Cantina Duel</a>
    <code>node scripts/export-house-always-wins-bundle.mjs --out /tmp/haw-web-bundle</code>
  </div>
</body>
</html>`;
}

function populateExportFormats() {
  const container = el('exportFormatButtons');
  if (!container) return;
  container.innerHTML = '';
  const exporters = listExporters();
  const preferredOrder = ['glb', 'html', 'unity', 'godot', 'obj', 'esm', 'three-js'];
  const sorted = exporters.slice().sort((a, b) => {
    const ia = preferredOrder.indexOf(a.id);
    const ib = preferredOrder.indexOf(b.id);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  for (const exp of sorted) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'modal-btn' + (exp.id === 'glb' ? '' : ' ghost');
    const label = exp.label || `${exp.id.toUpperCase()} (${exp.extension})`;
    btn.textContent = label;
    btn.addEventListener('click', () => {
      const ch = chars[exportSlot];
      if (!ch?.asset) return;
      try {
        const out = exportAsset(ch.asset, exp.id, { name: ch.def.name, includeAnimations: true });
        const ext = exp.extension || `.${exp.id}`;
        const fname = `haw-${exportSlot}${ext}`;
        downloadBlob(out, fname, exp.mimeType || 'application/octet-stream');
        if (el('exportStatus')) el('exportStatus').textContent = `Downloaded ${fname}`;
      } catch (err) {
        if (el('exportStatus')) el('exportStatus').textContent = `Export failed: ${err.message}`;
      }
    });
    container.appendChild(btn);
  }
}

if (el('btnCast')) {
  el('btnCast').addEventListener('click', () => {
    el('castModal')?.classList.add('open');
  });
}
if (el('btnCastClose')) el('btnCastClose').addEventListener('click', () => el('castModal')?.classList.remove('open'));
document.querySelectorAll('[data-cast-slot]').forEach((b) => {
  b.addEventListener('click', () => {
    castSlot = b.dataset.castSlot;
    document.querySelectorAll('[data-cast-slot]').forEach((x) => x.classList.toggle('active', x === b));
  });
});
if (el('btnCastReset')) {
  el('btnCastReset').addEventListener('click', () => {
    const def = defaultCast[castSlot];
    if (!def) return;
    const prev = chars[castSlot];
    if (prev && prev !== def) disposeCharGpu(prev);
    chars[castSlot] = def;
    if (el('castStatus')) el('castStatus').textContent = `Restored default ${def.def.name}.`;
    if (state.ready) renderFrame(state.time, 0.016);
  });
}
if (el('btnCastApply')) {
  el('btnCastApply').addEventListener('click', async () => {
    const fInput = el('castFileFront');
    const bInput = el('castFileBack');
    const status = el('castStatus');
    const file = fInput?.files?.[0];
    if (!file) {
      if (status) status.textContent = 'Select a PNG/JPG portrait or .glb file first.';
      return;
    }
    const def = CHAR_DEFS.find((d) => d.id === castSlot);
    if (!def) return;
    if (status) status.textContent = `Rigging ${file.name}…`;
    try {
      let asset, texSet;
      if (file.name.toLowerCase().endsWith('.glb')) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        asset = adaptModelToVaektorRig(bytes, { name: file.name.replace(/\.glb$/i, '') });
        texSet = await buildGlbTextureSet(asset.rawImages);
      } else {
        const fRgba = await decodeBlobToRGBA(file, 512);
        const bFile = bInput?.files?.[0];
        const bRgba = bFile ? await decodeBlobToRGBA(bFile, 512) : null;
        asset = imgToVaektor(fRgba, {
          name: file.name.replace(/\.(png|jpg|jpeg|webp)$/i, ''),
          mode: 'articulated',
          skeletonType: 'humanoid',
          resolution: def.res,
          backImage: bRgba,
          splitOrmChannels: false,
          roughness: def.roughness,
          metallic: def.metallic,
          depthScale: def.depthScale,
          thickness: def.thickness,
          normalStrength: def.normalStrength,
          bgThreshold: 22,
          segmentBackground: true,
          xlAccelerator: xlInstance,
        });
        texSet = asset.textures;
      }
      const nextEntry = finalizeActorEntry(def, asset, texSet);
      const prev = chars[castSlot];
      chars[castSlot] = nextEntry;
      if (prev && prev !== defaultCast[castSlot]) disposeCharGpu(prev);
      if (status) status.textContent = `Swapped ${def.name}: ${nextEntry.rig.boneCount} bones, ${nextEntry.tris} tris.`;
      if (state.ready) renderFrame(state.time, 0.016);
    } catch (err) {
      if (status) status.textContent = `Swap failed: ${err.message}`;
    }
  });
}

if (el('btnExport')) {
  el('btnExport').addEventListener('click', () => {
    populateExportFormats();
    el('exportModal')?.classList.add('open');
  });
}
if (el('btnExportClose')) el('btnExportClose').addEventListener('click', () => el('exportModal')?.classList.remove('open'));
document.querySelectorAll('[data-export-slot]').forEach((b) => {
  b.addEventListener('click', () => {
    exportSlot = b.dataset.exportSlot;
    document.querySelectorAll('[data-export-slot]').forEach((x) => x.classList.toggle('active', x === b));
  });
});
if (el('btnExportSceneHtml')) {
  el('btnExportSceneHtml').addEventListener('click', () => {
    const ch = chars[exportSlot];
    const html = buildPortableSceneLauncherHTML(ch?.def?.name || 'Kaelen Vance');
    downloadBlob(html, 'house-always-wins-launcher.html', 'text/html');
    if (el('exportStatus')) el('exportStatus').textContent = 'Downloaded house-always-wins-launcher.html';
  });
}

// ---------------------------------------------------------------------------
// Boot (XL WASM32 SIMD128 + 3 Dual-View RigMesh-3D Characters)
// ---------------------------------------------------------------------------
async function boot() {
  const statusEl = el('bootStatus');
  let xl = null;
  try {
    xl = await loadHoloStackXl('./vaektor-xl-holostack.wasm');
    xlInstance = xl;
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
    if (def.id === 'kaelen' && fImg.width === 512 && fImg.height === 512) {
      for (let y = 81; y <= 85; y++) {
        for (let x = 0; x < 512; x++) {
          if (x < 242 || x > 270) fImg.data[(y * 512 + x) * 4 + 3] = 0;
        }
      }
    }
    const asset = imgToVaektor(fImg, {
      name: def.name,
      mode: 'articulated',
      skeletonType: 'humanoid',
      resolution: def.res,
      backImage: bImg,
      splitOrmChannels: false,
      roughness: def.roughness,
      metallic: def.metallic,
      depthScale: def.depthScale,
      thickness: def.thickness,
      normalStrength: def.normalStrength,
      bgThreshold: 22,
      segmentBackground: false,
      xlAccelerator: xl,
    });
    const m = asset.mesh;
    const hRaw = Math.max(0.1, asset.bounds.max[1] - asset.bounds.min[1]);
    if (def.id === 'kaelen' && m.submeshes) {
      const jc = m.submeshes.find((s) => s.id === 'jointCaps');
      if (jc && jc.caps && jc.caps[0] === 'neck' && jc.vertexCount % jc.caps.length === 0) {
        const perCap = jc.vertexCount / jc.caps.length;
        const v0 = jc.vertexStart;
        let cx = 0, cy = 0, cz = 0;
        for (let i = 0; i < perCap; i++) {
          const o = (v0 + i) * 3;
          cx += m.positions[o]; cy += m.positions[o + 1]; cz += m.positions[o + 2];
        }
        cx /= perCap; cy /= perCap; cz /= perCap;
        const dropY = 0.032 * hRaw;
        for (let i = 0; i < perCap; i++) {
          const o = (v0 + i) * 3;
          m.positions[o]     = cx + (m.positions[o] - cx) * 0.55;
          m.positions[o + 1] = (cy - dropY) + (m.positions[o + 1] - cy) * 0.50;
          m.positions[o + 2] = cz + (m.positions[o + 2] - cz) * 0.50;
        }
      }
    }
    const entry = finalizeActorEntry(def, asset, asset.textures);
    chars[def.id] = entry;
    defaultCast[def.id] = entry;
  }

  state.ready = true;
  el('stFps').textContent = 'READY';
  if (statusEl) statusEl.style.display = 'none';
  el('startActions').style.display = 'flex';
  renderFrame(2.0, 0.016);
}

window.__houseDuel = {
  isReady: () => state.ready,
  setTime: (sec) => { state.time = Math.max(0, Math.min(DURATION, Number(sec) || 0)); },
  setPaused,
  setPreset,
  setCameraMode,
  setScope,
  setMode,
  getMode: () => state.mode,
  getDuelState: () => {
    const ev = evalDuelFrame(duelSession, (canvas.width || 1280) / Math.max(1, canvas.height || 720));
    return {
      hud: ev.hud,
      kaelenPos: ev.kaelen.pos,
      vexisPos: ev.vexis.pos,
      clashPos: ev.clash.pos,
      strobe: ev.strobe,
      barStoolFire: ev.barStoolFire,
      bottlesBlasted: ev.duelBottles.filter((b) => b.blasted).length,
      tumblersBlasted: ev.duelTumblers.filter((g) => g.blasted).length,
      cardsActive: ev.duelCards.length,
      scorchCount: ev.duelScorches.length,
    };
  },
  triggerDuelAction: (name) => {
    if (name === 'reset') {
      resetDuelSession(duelSession);
      lastVoiceSeq = duelSession.voiceSeq;
      resultShownForStatus = 'fighting';
      el('duelResultModal')?.classList.remove('open');
      return;
    }
    if (name === 'hit_vexis') {
      duelSession.vexis.hp = Math.max(0, duelSession.vexis.hp - 95);
      const ratio = duelSession.vexis.hp / duelSession.vexis.maxHp;
      if (ratio < 0.65 && duelSession.vexis.phase < 2) { duelSession.vexis.phase = 2; duelSession.vexis.bladeBIgnited = 1; }
      if (ratio < 0.30 && duelSession.vexis.phase < 3) { duelSession.vexis.phase = 3; duelSession.barStoolFire = 1; }
      if (duelSession.vexis.hp <= 0) duelSession.status = 'victory';
      return;
    }
    if (name in qaActionPulse) qaActionPulse[name] = 3;
    stepDuel(duelSession, {
      light: name === 'light',
      heavy: name === 'heavy',
      parry: name === 'parry',
      dash: name === 'dash',
      push: name === 'push',
    }, 0.016);
  },
  setFx: (k, v) => {
    if (k === 'scope') setScope(v);
    else if (k in state.fx) { state.fx[k] = Boolean(v); syncFxButtons(); }
  },
  dismissOverlay,
  renderOnce: () => renderFrame(state.time, 0.016),
  getStats: () => ({
    mode: state.mode,
    time: Number(state.time.toFixed(2)),
    draws: drawCount,
    tris: triCount,
    xlActive: state.xlActive,
    preset: state.preset,
    glError: gl.getError(),
    cast: Object.values(chars).map((c) => ({ id: c.def.id, bones: c.rig.boneCount, tris: c.tris })),
  }),
};

let lastNow = performance.now();
let fpsAcc = 0, fpsCnt = 0;
let lastDrawnTime = -1;
let lastDrawnW = 0, lastDrawnH = 0;
window.addEventListener('resize', () => { lastDrawnW = 0; lastDrawnH = 0; if (state.ready && state.paused) renderFrame(state.time, 0.016); });
function loop(now) {
  const dt = Math.min(0.05, (now - lastNow) * 0.001);
  lastNow = now;
  if (state.ready) {
    const isPlay = state.mode === 'play';
    const advancing = !state.paused && state.overlayDismissed;
    if (isPlay) {
      if (advancing && !isAnyModalOpen()) {
        syncDuelInputFromDevices();
        stepDuel(duelSession, duelInput, dt);
        consumeQaPulses();
      }
      renderFrame(state.time, dt);
      if (advancing) {
        fpsAcc += dt; fpsCnt++;
        if (fpsAcc >= 0.45) {
          el('stFps').textContent = `${Math.round(fpsCnt / fpsAcc)} FPS`;
          fpsAcc = 0; fpsCnt = 0;
        }
      }
    } else {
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
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
boot().catch((err) => {
  console.error('House Always Wins boot failed:', err);
  el('bootStatus').textContent = `Boot error: ${err.message}`;
});
