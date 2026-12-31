// VÆKTOR CHRONICLES — OBSIDIAN CITADEL
// Zero-Three.js Raw WebGL2 PBR/HDR multi-skeleton arena starring 4 simultaneous RigMesh-3D archetypes:
//   - TITAN-IX (mech, 22b/8p/7c)
//   - AURELIA Seraph (winged, 26b/8p/7c)
//   - Vanguard Sentinel (humanoid, 20b/6p/5c)
//   - FENRIR-07 (quadruped, 20b/7p/6c)
// Accelerated by 0-import XL WASM32 SIMD128 (vaektor-xl-holostack.wasm).

import {
  createGL2,
  createPostFX,
  createBackdrop,
  createStudioFloor,
  createInstancedMesh,
  createSkinnedRenderer,
  createPBRTextureBundle,
  createLineBatch,
  createParticleRenderer,
  createOrbitCamera,
  geoChamferBox,
  geoCylinder,
  geoTorusRing,
  geoHexRing,
  geoSphere,
  geoOctaCore,
  mat4LookAt,
  mat4Perspective,
  mat4Mul,
} from '../vaektor-gl2.mjs';
import {
  imgToVaektor,
  imageSourceToRGBA,
  sampleArticulatedPose,
  loadHoloStackXl,
} from '../engine/img-to-vaektor.mjs';

const params = new URLSearchParams(window.location.search);
const isCinema = params.get('cinema') === '1';
const initialMode = ['free', 'cinema', 'turntable'].includes(params.get('mode'))
  ? params.get('mode')
  : (isCinema ? 'cinema' : 'free');
if (isCinema) document.body.classList.add('cinema');

const canvas = document.getElementById('view');
const loadEl = document.getElementById('loading');
const loadMsg = document.getElementById('loadMsg');
const shotLabel = document.getElementById('shotLabel');
const tEngine = document.getElementById('tEngine');
const tStats = document.getElementById('tStats');
const tTris = document.getElementById('tTris');
const tFps = document.getElementById('tFps');

const { gl } = createGL2(canvas, { antialias: true, powerPreference: 'high-performance' });
const post = createPostFX(gl, { bloomStrength: 0.42, exposure: 1.12 });
const backdrop = createBackdrop(gl, {
  top: [0.010, 0.014, 0.032],
  mid: [0.022, 0.026, 0.056],
  glow: [0.16, 0.075, 0.028],
  glowPos: [0.50, 0.34],
  sunPos: [0.78, 0.62],
  sunGlow: [0.55, 0.32, 0.14],
  stars: 0.92,
  nebula: 0.65,
});
const floor = createStudioFloor(gl, { size: 32, gridStep: 1.0 });
const lines = createLineBatch(gl, 4096);
const particles = createParticleRenderer(gl, 1024);
const cam = createOrbitCamera(canvas, {
  target: [0, 1.05, 0],
  distance: 7.4,
  yaw: 0.32,
  pitch: 0.24,
  minDistance: 2.2,
  maxDistance: 16.0,
});

// Helper: quaternion [qx,qy,qz,qw] for instanced meshes
function qFromEulerXYZ(rx, ry, rz) {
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
// Helper: quaternion [qw,qx,qy,qz] around Y axis for skinned renderer
function qYawWXYZ(yaw) {
  const h = yaw * 0.5;
  return [Math.cos(h), 0, Math.sin(h), 0];
}
function rotYVec(x, y, z, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [x * c + z * s, y, -x * s + z * c];
}
function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / Math.max(1e-6, e1 - e0)));
  return t * t * (3 - 2 * t);
}
function lerp(a, b, t) { return a + (b - a) * t; }

// Environment Instanced Meshes
const pillarMesh = createInstancedMesh(gl, geoChamferBox(1.05, 5.2, 1.05, 0.10), 8, {
  colored: true, metalness: 0.72, roughness: 0.28, fogCol: [0.015, 0.020, 0.040], fogDensity: 0.032,
});
const stripMesh = createInstancedMesh(gl, geoChamferBox(0.09, 4.2, 0.09, 0.016), 16, {
  colored: true, metalness: 0.1, roughness: 0.2, fogCol: [0.015, 0.020, 0.040], fogDensity: 0.022,
});
const daisMesh = createInstancedMesh(gl, geoHexRing(3.45, 4.15, 0.16, 8), 4, {
  colored: true, metalness: 0.82, roughness: 0.24, fogCol: [0.015, 0.020, 0.040], fogDensity: 0.030,
});
const innerRingMesh = createInstancedMesh(gl, geoTorusRing(1.0, 0.018, 64, 10), 12, {
  colored: true, metalness: 0.2, roughness: 0.18, fogCol: [0.015, 0.020, 0.040], fogDensity: 0.024,
});
const haloMesh = createInstancedMesh(gl, geoTorusRing(4.85, 0.075, 72, 12), 4, {
  colored: true, metalness: 0.90, roughness: 0.16, fogCol: [0.015, 0.020, 0.040], fogDensity: 0.022,
});
const crystalMesh = createInstancedMesh(gl, geoOctaCore(0.24), 16, {
  colored: true, metalness: 0.4, roughness: 0.1, fogCol: [0.015, 0.020, 0.040], fogDensity: 0.022,
});
const boltMesh = createInstancedMesh(gl, geoSphere(0.058, 12, 18), 16, {
  colored: true, metalness: 0.05, roughness: 0.08, fogCol: [0.015, 0.020, 0.040], fogDensity: 0.018,
});

// Pack static Obsidian Citadel architecture (pillars placed at R=9.4 so cameras never clip behind them!)
const PILLAR_COUNT = 8;
const PILLAR_RADIUS = 9.4;
for (let i = 0; i < PILLAR_COUNT; i++) {
  const ang = (i / PILLAR_COUNT) * Math.PI * 2 + Math.PI / 8;
  const px = Math.cos(ang) * PILLAR_RADIUS;
  const pz = Math.sin(ang) * PILLAR_RADIUS;
  const q = qFromEulerXYZ(0, -ang + Math.PI * 0.5, 0);
  const o = i * 12;
  // Base monolith flush on y = 0 (spans y in [0, 5.2])
  pillarMesh.data.set([
    q[0], q[1], q[2], q[3], px, 2.6, pz, 1.0,
    0.10, 0.12, 0.17, 0.0,
  ], o);
  // Twin glowing vertical strips facing inward
  const inX = -Math.cos(ang), inZ = -Math.sin(ang);
  const tanX = -inZ, tanZ = inX;
  const isAmber = (i % 2) === 0;
  for (let s = 0; s < 2; s++) {
    const so = (i * 2 + s) * 12;
    const off = (s === 0 ? -0.38 : 0.38);
    stripMesh.data.set([
      q[0], q[1], q[2], q[3],
      px + inX * 0.52 + tanX * off, 2.6, pz + inZ * 0.52 + tanZ * off, 1.0,
      isAmber ? 1.0 : 0.18, isAmber ? 0.55 : 0.85, isAmber ? 0.12 : 1.0, 2.6,
    ], so);
  }
}
pillarMesh.upload(PILLAR_COUNT);
stripMesh.upload(PILLAR_COUNT * 2);

const qFlat = qFromEulerXYZ(-Math.PI * 0.5, 0, 0);
daisMesh.data.set([qFlat[0], qFlat[1], qFlat[2], qFlat[3], 0, -0.075, 0, 1.0, 0.09, 0.12, 0.17, 0.0], 0);
daisMesh.data.set([qFlat[0], qFlat[1], qFlat[2], qFlat[3], 0, -0.095, 0, 1.24, 0.06, 0.08, 0.12, 0.0], 12);
daisMesh.upload(2);

// Scene State
const appState = {
  ready: false,
  mode: initialMode,
  focus: 'all',
  clipOverride: 'auto',
  xray: false,
  explode: 0.0,
  paused: false,
  time: 0.0,
  xlActive: false,
  totalBones: 0,
  totalParts: 0,
  totalCaps: 0,
  totalVerts: 0,
  totalTris: 0,
  lastPoseMs: 0,
};

const CHAR_SPECS = [
  {
    id: 'vanguard',
    label: 'Vanguard Sentinel',
    skeletonType: 'humanoid',
    front: './assets/rig-vanguard-front.png',
    back: './assets/rig-vanguard-back.png',
    res: 76,
    targetH: 1.98,
    pos: [0.0, 0.0, 0.58],
    yaw: 0.0,
    xrayColor: [0.18, 0.90, 1.0],
    rimCol: [0.18, 0.85, 1.0],
    roughness: 0.40,
    metallic: 0.34,
  },
  {
    id: 'aurelia',
    label: 'AURELIA Seraph',
    skeletonType: 'winged',
    front: './assets/rig-aurelia-front.png',
    back: './assets/rig-aurelia-back.png',
    res: 76,
    targetH: 2.08,
    pos: [1.72, 0.46, -0.52],
    yaw: -0.44,
    xrayColor: [0.68, 0.95, 1.0],
    rimCol: [0.32, 0.92, 1.0],
    roughness: 0.30,
    metallic: 0.42,
  },
  {
    id: 'titan',
    label: 'TITAN-IX',
    skeletonType: 'mech',
    front: './assets/rig-titan-front.png',
    back: './assets/rig-titan-back.png',
    res: 76,
    targetH: 2.58,
    pos: [-1.72, 0.0, -0.68],
    yaw: 0.40,
    xrayColor: [1.0, 0.72, 0.16],
    rimCol: [1.0, 0.58, 0.14],
    roughness: 0.42,
    metallic: 0.52,
  },
  {
    id: 'fenrir',
    label: 'FENRIR-07',
    skeletonType: 'quadruped',
    front: './assets/rig-fenrir-side.png',
    back: null,
    res: 72,
    targetH: 1.04,
    pos: [2.85, 0.0, 0.0],
    yaw: 0.0,
    xrayColor: [0.22, 1.0, 0.68],
    rimCol: [0.18, 0.95, 0.64],
    roughness: 0.36,
    metallic: 0.46,
  },
];

const characters = [];
const particleBuf = new Float32Array(1024 * 8);

async function decodeImg(url) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  img.src = url;
  await img.decode();
  return img;
}

function hash01(i) {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

const CITADEL_STORAGE_KEY = 'vaektor_studio_citadel_char_v1';
let customHeroActive = false;

function loadCustomHeroSpec() {
  if (params.get('custom') !== '1') return null;
  try {
    const raw = sessionStorage.getItem(CITADEL_STORAGE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (!p?.frontDataUrl) return null;
    return {
      ...CHAR_SPECS[0],
      id: 'vanguard',
      isCustom: true,
      label: p.name || 'Studio Hero',
      skeletonType: p.skeletonType || 'auto',
      front: p.frontDataUrl,
      back: p.backDataUrl || null,
      res: Math.min(76, Math.max(40, Number(p.resolution) || 72)),
      roughness: Number.isFinite(p.roughness) ? p.roughness : 0.42,
      metallic: Number.isFinite(p.metallic) ? p.metallic : 0.34,
      bgThreshold: Number.isFinite(p.bgThreshold) ? p.bgThreshold : 34,
      segmentBackground: p.segmentBackground !== false,
    };
  } catch {
    return null;
  }
}

async function boot() {
  const customSpec = loadCustomHeroSpec();
  if (customSpec) {
    CHAR_SPECS[0] = customSpec;
    customHeroActive = true;
    const row = document.getElementById('customHeroRow');
    const nm = document.getElementById('customHeroName');
    if (nm) nm.textContent = `Studio Hero: ${customSpec.label}`;
    if (row) row.style.display = 'flex';
  }

  let xl = null;
  try {
    xl = await loadHoloStackXl('./vaektor-xl-holostack.wasm');
    appState.xlActive = Boolean(xl);
  } catch (e) {
    console.warn('XL WASM fallback to JS:', e);
  }
  tEngine.textContent = xl ? 'XL SIMD128' : 'JS FALLBACK';

  for (let i = 0; i < CHAR_SPECS.length; i++) {
    const spec = CHAR_SPECS[i];
    if (loadMsg) loadMsg.textContent = `Rigging ${spec.label} (${spec.skeletonType})…`;
    const fEl = await decodeImg(spec.front);
    const fImg = imageSourceToRGBA(fEl, 512);
    let bImg = null;
    if (spec.back) {
      const bEl = await decodeImg(spec.back);
      bImg = imageSourceToRGBA(bEl, 512);
    }
    const asset = imgToVaektor(fImg, {
      name: spec.label,
      mode: 'articulated',
      skeletonType: spec.skeletonType,
      resolution: spec.res,
      backImage: bImg,
      splitOrmChannels: false,
      roughness: spec.roughness,
      metallic: spec.metallic,
      normalStrength: 2.5,
      bgThreshold: spec.bgThreshold ?? 34,
      segmentBackground: spec.segmentBackground !== false,
      xlAccelerator: xl,
    });
    const m = asset.mesh;
    const hRaw = Math.max(0.1, asset.bounds.max[1] - asset.bounds.min[1]);
    const scale = spec.targetH / hRaw;
    const groundY = -asset.bounds.min[1] * scale;
    const texBundle = createPBRTextureBundle(gl, asset.textures, { anisotropy: true });
    const skinned = createSkinnedRenderer(gl, m, Math.max(32, m.rig.boneCount));
    const nBones = m.rig.boneCount;
    const rm = m.rigMeta || {};
    appState.totalBones += nBones;
    appState.totalParts += rm.submeshCount ?? 1;
    appState.totalCaps += rm.jointCapCount ?? 0;
    appState.totalVerts += asset.stats.vertices;
    appState.totalTris += asset.stats.triangles;

    characters.push({
      spec,
      asset,
      mesh: m,
      rig: m.rig,
      scale,
      groundY,
      texBundle,
      skinned,
      scratch: {
        twists: new Float64Array(nBones * 6),
        bonePositions: new Float32Array(nBones * 3),
      },
      worldPos: [spec.pos[0], groundY + spec.pos[1], spec.pos[2]],
      worldYaw: spec.yaw,
      activeClip: 'idle',
    });
  }

  tStats.textContent = `${appState.totalBones}b · ${appState.totalParts}p · ${appState.totalCaps}c`;
  tTris.textContent = `${appState.totalTris.toLocaleString()} tris`;
  if (isCinema) tFps.textContent = '30 fps';
  document.getElementById('subLine').textContent =
    `4 Skeleton Archetypes · ${appState.totalBones} Bones · ${appState.totalParts} Submeshes · ${appState.xlActive ? 'XL WASM32 SIMD128' : 'JS'} · Zero-Three.js`;

  appState.ready = true;
  if (loadEl) loadEl.classList.add('done');
  renderFrame(appState.time, 0.016);
}

// Compute camera + per-character states deterministically from timeline t
function evalDirector(t) {
  let eye = null, target = null, label = '';
  let xray = appState.xray;
  let explode = appState.explode;

  if (appState.mode === 'cinema') {
    const s = ((t % 16.0) + 16.0) % 16.0;
    if (s < 3.0) {
      // Shot 1: Wide hero establishing sweep
      const k = s / 3.0;
      const ang = lerp(-0.55, 0.35, smoothstep(0, 1, k));
      const r = lerp(8.6, 6.8, smoothstep(0, 1, k));
      eye = [Math.sin(ang) * r, lerp(2.85, 2.15, k), Math.cos(ang) * r];
      target = [0.0, 1.05, -0.15];
      label = 'Shot 1 · Obsidian Citadel · 4 Skeletons · 88 Bones';
      xray = false; explode = 0;
    } else if (s < 5.6) {
      // Shot 2: Aurelia Seraph winged close-up (outer +X/+Z flank, unobstructed!)
      const k = (s - 3.0) / 2.6;
      const ang = lerp(0.18, 0.92, smoothstep(0, 1, k));
      eye = [1.72 + Math.sin(ang) * 3.15, lerp(1.65, 2.05, k), -0.52 + Math.cos(ang) * 3.15];
      target = [1.72, 1.48, -0.52];
      label = 'Shot 2 · Aurelia Seraph · Winged 26b / 8p / 7c';
      xray = false; explode = 0;
    } else if (s < 8.2) {
      // Shot 3: TITAN-IX heavy mech combat volley (outer -X/+Z flank, unobstructed!)
      const k = (s - 5.6) / 2.6;
      const ang = lerp(-0.22, -0.95, smoothstep(0, 1, k));
      eye = [-1.72 + Math.sin(ang) * 3.45, lerp(1.48, 1.92, k), -0.68 + Math.cos(ang) * 3.45];
      target = [-1.72, 1.32, -0.68];
      label = 'Shot 3 · TITAN-IX · Mech 22b / 8p / 7c · Plasma Volley';
      xray = false; explode = 0;
    } else if (s < 10.8) {
      // Shot 4: FENRIR-07 dynamic tracking shot (outer tangent flank)
      const fen = evalFenrirTransform(t);
      const sideAng = fen.yaw + 1.55;
      eye = [fen.x + Math.sin(sideAng) * 2.45, 0.96, fen.z + Math.cos(sideAng) * 2.45];
      target = [fen.x, 0.56, fen.z];
      label = 'Shot 4 · FENRIR-07 · Quadruped 20b / 7p / 6c · Pounce';
      xray = false; explode = 0;
    } else if (s < 13.4) {
      // Shot 5: Full 88-bone X-Ray Rig view
      const k = (s - 10.8) / 2.6;
      const ang = lerp(-0.45, 0.45, k);
      eye = [Math.sin(ang) * 6.4, 2.15, Math.cos(ang) * 6.4];
      target = [0.0, 1.12, -0.20];
      label = 'Shot 5 · 88-Bone SE(3) DQS X-Ray Rig Overlay';
      xray = true; explode = 0;
    } else {
      // Shot 6: 29-Part Explode Finale
      const k = (s - 13.4) / 2.6;
      const ang = lerp(0.42, -0.22, k);
      eye = [Math.sin(ang) * 6.8, 2.25, Math.cos(ang) * 6.8];
      target = [0.0, 1.15, -0.15];
      label = 'Shot 6 · 29-Part Exploded Submesh Assembly';
      xray = false;
      explode = 0.36 * Math.sin(Math.min(1, k * 1.15) * Math.PI * 0.85);
    }
  } else if (appState.mode === 'turntable') {
    const s = ((t % 10.0) + 10.0) % 10.0;
    if (s < 3.0) {
      const k = s / 3.0;
      const ang = lerp(0.10, 1.15, k);
      eye = [1.72 + Math.sin(ang) * 3.0, 1.72, -0.52 + Math.cos(ang) * 3.0];
      target = [1.72, 1.48, -0.52];
      label = 'AURELIA Seraph · Winged 26b / 8p / 7c';
      xray = s > 2.2;
      explode = 0;
    } else if (s < 6.0) {
      const k = (s - 3.0) / 3.0;
      const ang = lerp(-0.12, -1.15, k);
      eye = [-1.72 + Math.sin(ang) * 3.3, 1.65, -0.68 + Math.cos(ang) * 3.3];
      target = [-1.72, 1.32, -0.68];
      label = 'TITAN-IX · Mech 22b / 8p / 7c';
      xray = s > 5.2;
      explode = 0;
    } else if (s < 8.4) {
      const fen = evalFenrirTransform(t);
      const ang = fen.yaw + lerp(1.1, 2.0, (s - 6.0) / 2.4);
      eye = [fen.x + Math.sin(ang) * 2.35, 0.96, fen.z + Math.cos(ang) * 2.35];
      target = [fen.x, 0.56, fen.z];
      label = 'FENRIR-07 · Quadruped 20b / 7p / 6c';
      xray = s > 7.7;
      explode = 0;
    } else {
      const k = (s - 8.4) / 1.6;
      eye = [Math.sin(k * 0.7 - 0.35) * 6.9, 2.2, Math.cos(k * 0.7 - 0.35) * 6.9];
      target = [0.0, 1.15, -0.15];
      label = 'All 4 Archetypes · Exploded 29 Parts';
      xray = false;
      explode = 0.34 * Math.sin(Math.min(1, k) * Math.PI);
    }
  } else {
    // Free interactive orbit mode
    if (appState.focus === 'aurelia') {
      cam.target[0] = 1.72; cam.target[1] = 1.48; cam.target[2] = -0.52;
    } else if (appState.focus === 'titan') {
      cam.target[0] = -1.72; cam.target[1] = 1.32; cam.target[2] = -0.68;
    } else if (appState.focus === 'fenrir') {
      const fen = evalFenrirTransform(t);
      cam.target[0] = fen.x; cam.target[1] = 0.58; cam.target[2] = fen.z;
    } else {
      cam.target[0] = 0.0; cam.target[1] = 1.05; cam.target[2] = -0.10;
    }
  }

  return { eye, target, label, xray, explode };
}

function evalFenrirTransform(t) {
  const omega = 0.48;
  const th = t * omega + 0.35;
  const rx = 2.85, rz = 2.22;
  const x = rx * Math.cos(th);
  const z = rz * Math.sin(th);
  const dx = -rx * omega * Math.sin(th);
  const dz = rz * omega * Math.cos(th);
  const yaw = Math.atan2(dx, dz); // +Z head points along velocity!
  return { x, z, yaw };
}

function setCamManual(eye, target, aspect) {
  cam.eye[0] = eye[0]; cam.eye[1] = eye[1]; cam.eye[2] = eye[2];
  cam.target[0] = target[0]; cam.target[1] = target[1]; cam.target[2] = target[2];
  mat4LookAt(cam.eye, cam.target, [0, 1, 0], cam.view);
  mat4Perspective(0.78, aspect, 0.1, 90, cam.proj);
  mat4Mul(cam.proj, cam.view, cam.viewProj);
}

function renderFrame(t, dt = 0.016) {
  if (!appState.ready) return;
  const dpr = isCinema ? 1 : Math.min(2, window.devicePixelRatio || 1);
  const cw = Math.max(2, Math.floor((canvas.clientWidth || window.innerWidth) * dpr));
  const ch = Math.max(2, Math.floor((canvas.clientHeight || window.innerHeight) * dpr));
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }
  const aspect = cw / Math.max(1, ch);
  const dir = evalDirector(t);

  if (dir.eye && dir.target) {
    setCamManual(dir.eye, dir.target, aspect);
  } else {
    cam.update(aspect, dt, 0.06);
  }

  if (shotLabel) {
    if (dir.label) {
      shotLabel.style.display = 'block';
      shotLabel.textContent = dir.label;
    } else {
      shotLabel.style.display = 'none';
    }
  }

  // Dynamic deterministic orbital crown rings (strictly horizontal XZ overhead!) & floating crystals
  const qHalo = qFromEulerXYZ(-Math.PI * 0.5, 0, t * 0.16);
  haloMesh.data.set([qHalo[0], qHalo[1], qHalo[2], qHalo[3], 0, 4.45, 0, 1.0, 0.18, 0.24, 0.34, 0.22], 0);
  const qHalo2 = qFromEulerXYZ(-Math.PI * 0.5, 0, -t * 0.24);
  haloMesh.data.set([qHalo2[0], qHalo2[1], qHalo2[2], qHalo2[3], 0, 4.62, 0, 0.78, 0.24, 0.85, 1.0, 1.45], 12);
  haloMesh.upload(2);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + t * 0.30;
    const cy = 3.65 + Math.sin(t * 1.6 + i * 1.1) * 0.22;
    const qc = qFromEulerXYZ(t * 0.9 + i, t * 1.2 + i, 0);
    const isCyan = (i % 2) === 0;
    crystalMesh.data.set([
      qc[0], qc[1], qc[2], qc[3],
      Math.cos(a) * 5.2, cy, Math.sin(a) * 5.2, 1.0,
      isCyan ? 0.24 : 1.0, isCyan ? 0.88 : 0.62, isCyan ? 1.0 : 0.18, 2.2,
    ], i * 12);
  }
  crystalMesh.upload(6);

  // Shockwave rings + recessed conduit rings
  const shock1 = (t * 0.55) % 1.0;
  const shock2 = ((t * 0.55) + 0.5) % 1.0;
  innerRingMesh.data.set([qFlat[0], qFlat[1], qFlat[2], qFlat[3], 0, 0.012, 0, 2.15, 0.14, 0.78, 1.0, 1.3], 0);
  innerRingMesh.data.set([qFlat[0], qFlat[1], qFlat[2], qFlat[3], 0, 0.012, 0, 3.65, 1.0, 0.56, 0.12, 0.9], 12);
  innerRingMesh.data.set([qFlat[0], qFlat[1], qFlat[2], qFlat[3], -1.72, 0.02, -0.68, 0.45 + shock1 * 2.8, 1.0, 0.58, 0.12, (1 - shock1) * 2.2], 24);
  innerRingMesh.data.set([qFlat[0], qFlat[1], qFlat[2], qFlat[3], 1.72, 0.02, -0.52, 0.42 + shock2 * 2.4, 0.20, 0.90, 1.0, (1 - shock2) * 1.9], 36);

  // Alternating TITAN-IX amber plasma bolts (tight hot fiery spheres arcing outward)
  let boltCount = 0;
  const boltLightPos = [-1.72, 1.85, -0.68];
  const boltLightCol = [2.0, 1.05, 0.28];
  for (let b = 0; b < 3; b++) {
    const phase = (t * 0.95 + b * 0.333) % 1.0;
    const bx = lerp(-1.35 + (b % 2) * 0.35, -0.45 + b * 0.55, phase);
    const by = lerp(2.04, 1.15, phase * phase * 0.55) + Math.sin(phase * Math.PI) * 0.16;
    const bz = lerp(-0.25, 4.4, phase);
    boltMesh.data.set([0, 0, 0, 1, bx, by, bz, 0.72 + Math.sin(phase * Math.PI) * 0.25, 1.0, 0.48, 0.08, 3.2], boltCount * 12);
    boltCount++;
    if (b === 0) {
      boltLightPos[0] = bx; boltLightPos[1] = by; boltLightPos[2] = bz;
    }
  }
  boltMesh.upload(boltCount);

  // Update dynamic point lights on environment
  const aureliaGlowPos = [1.72, 1.8 + Math.sin(t * 2.2) * 0.14, -0.52];
  const aureliaGlowCol = [0.65, 2.05, 2.85];
  pillarMesh.setPointLight(boltLightPos, boltLightCol);
  pillarMesh.setPointLight2(aureliaGlowPos, aureliaGlowCol);
  daisMesh.setPointLight(boltLightPos, boltLightCol);
  daisMesh.setPointLight2(aureliaGlowPos, aureliaGlowCol);

  // Update characters + sleek holographic base rings + X-Ray bone lines
  const pT0 = performance.now();
  lines.clear();
  for (let i = 0; i < characters.length; i++) {
    const ch = characters[i];
    if (ch.spec.id === 'fenrir') {
      const fen = evalFenrirTransform(t);
      ch.worldPos[0] = fen.x;
      ch.worldPos[1] = ch.groundY;
      ch.worldPos[2] = fen.z;
      ch.worldYaw = fen.yaw;
      ch.activeClip = appState.clipOverride === 'auto' ? 'combat' : appState.clipOverride;
    } else if (ch.spec.id === 'aurelia') {
      ch.worldPos[1] = ch.groundY + 0.44 + Math.sin(t * 2.25) * 0.14;
      ch.activeClip = appState.clipOverride === 'auto'
        ? (((t % 8.0) < 4.5) ? 'idle' : 'combat')
        : appState.clipOverride;
    } else if (ch.spec.id === 'titan') {
      ch.activeClip = appState.clipOverride === 'auto'
        ? (((t % 7.0) < 4.2) ? 'combat' : 'walk')
        : appState.clipOverride;
    } else {
      ch.activeClip = appState.clipOverride === 'auto'
        ? (((t % 6.0) < 3.4) ? 'combat' : 'idle')
        : appState.clipOverride;
    }
    ch.poseRes = sampleArticulatedPose(ch.rig, ch.activeClip, t + i * 0.37, {}, ch.scratch);
    const rScale = ch.spec.id === 'titan' ? 0.88 : (ch.spec.id === 'fenrir' ? 0.72 : 0.62);
    const [xr, xg, xb] = ch.spec.xrayColor;
    innerRingMesh.data.set([
      qFlat[0], qFlat[1], qFlat[2], qFlat[3],
      ch.worldPos[0], 0.014, ch.worldPos[2], rScale,
      xr, xg, xb, 1.35,
    ], (4 + i) * 12);

    if (dir.xray) {
      const bp = ch.poseRes.bonePositions;
      const parents = ch.rig.parents;
      for (let b = 0; b < parents.length; b++) {
        const p = parents[b];
        if (p < 0) continue;
        const a = rotYVec(bp[p * 3] * ch.scale, bp[p * 3 + 1] * ch.scale, bp[p * 3 + 2] * ch.scale, ch.worldYaw);
        const c = rotYVec(bp[b * 3] * ch.scale, bp[b * 3 + 1] * ch.scale, bp[b * 3 + 2] * ch.scale, ch.worldYaw);
        lines.seg(
          ch.worldPos[0] + a[0], ch.worldPos[1] + a[1], ch.worldPos[2] + a[2],
          ch.worldPos[0] + c[0], ch.worldPos[1] + c[1], ch.worldPos[2] + c[2],
          xr, xg, xb, 0.96,
        );
      }
    }
  }
  appState.lastPoseMs = performance.now() - pT0;
  innerRingMesh.upload(8);

  // Deterministic 600 additive HDR GPU particles (zero stateful drift!)
  let pCount = 0;
  // Ambient rising embers & citadel dust (260)
  for (let i = 0; i < 260; i++) {
    const r = 1.2 + hash01(i * 3 + 1) * 5.2;
    const ang = hash01(i * 3 + 2) * Math.PI * 2 + t * (0.08 + hash01(i * 5) * 0.12);
    const speed = 0.25 + hash01(i * 7) * 0.45;
    const life = (hash01(i * 11) + t * speed * 0.22) % 1.0;
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;
    const y = life * 4.8;
    const a = Math.sin(life * Math.PI) * 0.55;
    const isWarm = (i % 3) === 0;
    const o = pCount++ * 8;
    particleBuf[o] = x; particleBuf[o + 1] = y; particleBuf[o + 2] = z; particleBuf[o + 3] = 0.032 + hash01(i) * 0.035;
    particleBuf[o + 4] = isWarm ? 1.0 : 0.22;
    particleBuf[o + 5] = isWarm ? 0.56 : 0.85;
    particleBuf[o + 6] = isWarm ? 0.16 : 1.0;
    particleBuf[o + 7] = a;
  }
  // Aurelia cyan wing motes (140)
  for (let i = 0; i < 140; i++) {
    const life = (hash01(i * 13 + 700) + t * 0.55) % 1.0;
    const ang = hash01(i * 17) * Math.PI * 2 + t * 1.1;
    const spread = 0.35 + life * 1.25;
    const o = pCount++ * 8;
    particleBuf[o] = 1.72 + Math.cos(ang) * spread;
    particleBuf[o + 1] = 1.35 + Math.sin(t * 2.25) * 0.14 + (hash01(i * 19) - 0.35) * 1.2 - life * 0.55;
    particleBuf[o + 2] = -0.52 + Math.sin(ang) * spread * 0.7;
    particleBuf[o + 3] = 0.048 * (1 - life * 0.55);
    particleBuf[o + 4] = 0.32; particleBuf[o + 5] = 0.94; particleBuf[o + 6] = 1.0;
    particleBuf[o + 7] = Math.sin(life * Math.PI) * 0.82;
  }
  // TITAN-IX amber muzzle sparks (110)
  for (let i = 0; i < 110; i++) {
    const life = (hash01(i * 23 + 1200) + t * 1.35) % 1.0;
    const side = (i % 2) === 0 ? -0.58 : 0.58;
    const o = pCount++ * 8;
    particleBuf[o] = -1.72 + side + (hash01(i * 29) - 0.5) * life * 0.95 + life * 0.65;
    particleBuf[o + 1] = 1.98 + (hash01(i * 31) - 0.5) * life * 0.6;
    particleBuf[o + 2] = -0.45 + life * 1.35;
    particleBuf[o + 3] = 0.045 * (1 - life * 0.65);
    particleBuf[o + 4] = 1.0; particleBuf[o + 5] = 0.64; particleBuf[o + 6] = 0.16;
    particleBuf[o + 7] = (1 - life) * 0.9;
  }
  // FENRIR-07 emerald paw trail sparks (90)
  for (let i = 0; i < 90; i++) {
    const lag = hash01(i * 37 + 1900) * 1.65;
    const fp = evalFenrirTransform(t - lag);
    const life = lag / 1.65;
    const o = pCount++ * 8;
    particleBuf[o] = fp.x + (hash01(i * 41) - 0.5) * 0.36;
    particleBuf[o + 1] = 0.08 + life * 0.55;
    particleBuf[o + 2] = fp.z + (hash01(i * 43) - 0.5) * 0.36;
    particleBuf[o + 3] = 0.046 * (1 - life * 0.5);
    particleBuf[o + 4] = 0.18; particleBuf[o + 5] = 1.0; particleBuf[o + 6] = 0.64;
    particleBuf[o + 7] = (1 - life) * 0.72;
  }

  // Render Pass (Raw WebGL2 HDR -> ACES + Bloom)
  post.begin(cw, ch);
  gl.clearColor(0.012, 0.016, 0.032, 1.0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  backdrop.draw(t);
  gl.enable(gl.DEPTH_TEST);
  gl.depthMask(true);

  floor.draw(cam, boltLightPos, boltLightCol, aureliaGlowPos, aureliaGlowCol);
  daisMesh.draw(2, cam, t);
  innerRingMesh.draw(8, cam, t);
  pillarMesh.draw(PILLAR_COUNT, cam, t);
  stripMesh.draw(PILLAR_COUNT * 2, cam, t);
  haloMesh.draw(2, cam, t);
  crystalMesh.draw(6, cam, t);

  // Draw all 4 articulated characters (skinned PBR/HDR DQS)
  for (let i = 0; i < characters.length; i++) {
    const ch = characters[i];
    const qWXYZ = qYawWXYZ(ch.worldYaw);
    ch.skinned.draw(cam, ch.poseRes.skinDualQuats, ch.texBundle, {
      pose: [qWXYZ[0], qWXYZ[1], qWXYZ[2], qWXYZ[3], ch.worldPos[0], ch.worldPos[1], ch.worldPos[2]],
      scale: ch.scale,
      partExplode: dir.explode,
      doubleSided: ch.spec.id === 'fenrir',
      keyPos: [6.0, 9.5, 6.5],
      keyCol: [1.85, 1.62, 1.38],
      fillPos: [-6.5, 4.5, -5.0],
      fillCol: [0.35, 0.80, 1.25],
      rimCol: ch.spec.rimCol,
      normalScale: 1.0,
    });
  }

  boltMesh.draw(boltCount, cam, t);
  particles.draw(cam, particleBuf, pCount, true);

  if (dir.xray) {
    gl.disable(gl.DEPTH_TEST);
    lines.draw(cam, false);
    gl.enable(gl.DEPTH_TEST);
  }
  post.end({ grade: 'neutral' });
  citadelAudio.tick(t);
}

// Zero-dependency procedural Web Audio synthesizer for Obsidian Citadel (user-toggle only)
const citadelAudio = (() => {
  let ctx = null;
  let master = null;
  let padFilter = null;
  let enabled = false;
  let lastBoltIdx = -1;
  let lastChimeIdx = -1;
  let lastStrideIdx = -1;

  function ensureInit() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.0;
      master.connect(ctx.destination);

      padFilter = ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.value = 260;
      padFilter.Q.value = 2.4;

      const padGain = ctx.createGain();
      padGain.gain.value = 0.24;
      padFilter.connect(padGain);
      padGain.connect(master);

      for (const [freq, type, detune] of [[55, 'sawtooth', -5], [82.41, 'triangle', 6]]) {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = freq;
        osc.detune.value = detune;
        osc.connect(padFilter);
        osc.start();
      }
      return true;
    } catch {
      ctx = null;
      return false;
    }
  }

  function updateBtn() {
    const btn = document.getElementById('btnAudio');
    if (!btn) return;
    btn.classList.toggle('active', enabled);
    btn.textContent = enabled ? 'Audio: ON (Live Synth)' : 'Audio: OFF (Click for Synth)';
  }

  function setEnabled(next) {
    if (next) {
      if (!ensureInit()) return false;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      enabled = true;
      master.gain.setTargetAtTime(0.22, ctx.currentTime, 0.08);
    } else {
      enabled = false;
      if (ctx && master) master.gain.setTargetAtTime(0.0, ctx.currentTime, 0.06);
    }
    updateBtn();
    return enabled;
  }

  function playPlasma() {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(290, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.16);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(1400, now);
    f.frequency.exponentialRampToValueAtTime(220, now + 0.16);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.20, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(f); f.connect(g); g.connect(master);
    osc.start(now); osc.stop(now + 0.20);
  }

  function playShimmer(stepIdx) {
    const notes = [587.33, 659.25, 880.0, 1046.5];
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(notes[stepIdx % notes.length], now);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    osc.connect(g); g.connect(master);
    osc.start(now); osc.stop(now + 0.58);
  }

  function playStride() {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.045);
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(g); g.connect(master);
    osc.start(now); osc.stop(now + 0.06);
  }

  function tick(t) {
    if (!enabled || !ctx || ctx.state !== 'running' || appState.paused || isCinema) return;
    if (padFilter) padFilter.frequency.setTargetAtTime(220 + Math.sin(t * 0.45) * 95, ctx.currentTime, 0.08);
    const boltIdx = Math.floor(t * 0.95 * 3);
    if (boltIdx !== lastBoltIdx) { lastBoltIdx = boltIdx; playPlasma(); }
    const chimeIdx = Math.floor(t / 1.8);
    if (chimeIdx !== lastChimeIdx) { lastChimeIdx = chimeIdx; playShimmer(chimeIdx); }
    const strideIdx = Math.floor(t / 0.65);
    if (strideIdx !== lastStrideIdx) { lastStrideIdx = strideIdx; playStride(); }
  }

  return {
    toggle: () => setEnabled(!enabled),
    isEnabled: () => enabled,
    tick,
  };
})();

// UI Controls Wiring
document.querySelectorAll('[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    appState.mode = btn.dataset.mode;
    document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', b === btn));
  });
});
document.querySelectorAll('[data-focus]').forEach((btn) => {
  btn.addEventListener('click', () => {
    appState.focus = btn.dataset.focus;
    document.querySelectorAll('[data-focus]').forEach((b) => b.classList.toggle('active', b === btn));
  });
});
document.querySelectorAll('[data-clip]').forEach((btn) => {
  btn.addEventListener('click', () => {
    appState.clipOverride = btn.dataset.clip;
    document.querySelectorAll('[data-clip]').forEach((b) => b.classList.toggle('active', b === btn));
  });
});
document.getElementById('rngExplode')?.addEventListener('input', (e) => {
  appState.explode = Number(e.target.value);
  document.getElementById('valExp').textContent = appState.explode.toFixed(2);
});
document.getElementById('chkXray')?.addEventListener('change', (e) => {
  appState.xray = Boolean(e.target.checked);
});
document.getElementById('chkPause')?.addEventListener('change', (e) => {
  appState.paused = Boolean(e.target.checked);
});
document.getElementById('btnAudio')?.addEventListener('click', () => {
  citadelAudio.toggle();
});
document.getElementById('btnResetCustomHero')?.addEventListener('click', () => {
  try { sessionStorage.removeItem(CITADEL_STORAGE_KEY); } catch { /* ignore */ }
  window.location.href = './rigmesh-arena.html';
});

// Deterministic Playwright / Cinema Recorder API
window.__arena = {
  isReady: () => appState.ready,
  setMode: (m) => { appState.mode = m; },
  setTime: (sec) => { appState.time = Number(sec) || 0; },
  setFocus: (id) => { appState.focus = id; },
  setXray: (b) => { appState.xray = Boolean(b); },
  setExplode: (f) => { appState.explode = Number(f) || 0; },
  toggleAudio: () => citadelAudio.toggle(),
  isAudioEnabled: () => citadelAudio.isEnabled(),
  renderOnce: () => { renderFrame(appState.time, 1 / 30); },
  getPerfStats: () => ({
    xlActive: appState.xlActive,
    hasCustomHero: customHeroActive,
    bones: appState.totalBones,
    parts: appState.totalParts,
    caps: appState.totalCaps,
    verts: appState.totalVerts,
    tris: appState.totalTris,
    lastPoseMs: Number(appState.lastPoseMs.toFixed(3)),
    characters: characters.map((c) => ({
      id: c.spec.id,
      skeletonType: c.mesh.rigMeta?.skeletonType,
      bones: c.rig.boneCount,
      parts: c.mesh.rigMeta?.submeshCount,
      caps: c.mesh.rigMeta?.jointCapCount,
      verts: c.asset.stats.vertices,
      tris: c.asset.stats.triangles,
    })),
  }),
};

// Interactive animation loop (disabled stepping when ?cinema=1 so Playwright drives exact frames)
let lastNow = performance.now();
let fpsAcc = 0, fpsCnt = 0;
function loop(now) {
  const dt = Math.min(0.05, (now - lastNow) * 0.001);
  lastNow = now;
  if (appState.ready && !isCinema) {
    if (!appState.paused) appState.time += dt;
    renderFrame(appState.time, dt);
    fpsAcc += dt; fpsCnt++;
    if (fpsAcc >= 0.45) {
      tFps.textContent = `${Math.round(fpsCnt / fpsAcc)} fps`;
      fpsAcc = 0; fpsCnt = 0;
    }
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
boot().catch((err) => {
  console.error('Obsidian Citadel boot failed:', err);
  if (loadMsg) loadMsg.textContent = `Error: ${err.message}`;
});
