// VÆKTOR 16K Hyper-Swarm Arena — Photorealistic Zero-Three.js Raw WebGL2 + Lazy A/B Bench.
// Live mode: Cook-Torrance GGX PBR + procedural HDRI IBL + 4x MSAA Linear HDR Bloom
// + exact 32 B/instance quaternion-direct layout (half of Three.js 4x4 matrix 64 B/inst).
// Three.js r170 is NEVER imported unless the user clicks "USE THREE.JS" or "BENCH vs THREE.JS".

import { createVaektor } from './vaektor-se3.js';
import { loadXlSimd } from './engine/xl-simd.mjs';
import {
  createGL2,
  createOrbitCamera,
  createPostFX,
  createBackdrop,
  createInstancedMesh,
  createLineBatch,
  geoAeroDartPro,
  geoSphere,
} from './vaektor-gl2.mjs';
import { mountPortalReturnButton } from './engine/portal-bridge.mjs';

const params = new URLSearchParams(window.location.search);
const portal = mountPortalReturnButton({
  gameId: 'raw-webgl2-arena',
  defaultReturn: 'arcade.html',
  label: '← Arcade',
  position: 'bottom-left',
});
const reportedBenchCounts = new Set();
let togglePlayReported = false;
const qaTimeRaw = params.get('t');
const qaLockedTime = qaTimeRaw !== null && Number.isFinite(parseFloat(qaTimeRaw)) ? parseFloat(qaTimeRaw) : null;
const initCount = Math.min(32768, Math.max(2048, Number(params.get('n')) || 8192));
let formation = ['vortex', 'helix', 'shell', 'torus'].includes(params.get('formation')) ? params.get('formation') : 'vortex';
let count = initCount;
let rendererMode = 'raw';
const autoBench = params.get('bench') === '1';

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

const glCanvas = document.getElementById('glCanvas');
const threeCanvas = document.getElementById('threeCanvas');

const tBoot0 = performance.now();
const MAX_N = 32768;
const [vk, xlSimd] = await Promise.all([
  createVaektor('./vaektor.wasm'),
  loadXlSimd('./vaektor-xl-simd.wasm').catch(() => null),
]);
const batch = vk.createBatch(MAX_N);
const xlBatch = xlSimd ? xlSimd.createSwarmBatch(MAX_N) : null;

const { gl, resize } = createGL2(glCanvas, { preserveDrawingBuffer: qaLockedTime !== null });
const cam = createOrbitCamera(glCanvas, {
  yaw: 0.58,
  pitch: 0.44,
  dist: 15.2,
  target: [0, 0, 0],
  fov: 0.72,
});

const postFX = createPostFX(gl, {
  threshold: 0.86,
  knee: 0.45,
  bloomTight: 0.48,
  bloomWide: 0.34,
  exposure: 1.06,
  vignette: 0.28,
  ca: 0.0020,
});

const backdrop = createBackdrop(gl, {
  hdr: true,
  top: [0.001, 0.002, 0.006],
  mid: [0.003, 0.003, 0.008],
  glow: [0.048, 0.014, 0.004],
  glowPos: [0.5, 0.44],
  stars: 1.0,
  nebula: 0.42,
});

const dartGeo = geoAeroDartPro();

// Compact 32 B/instance HDR PBR metallic swarm mesh (live photorealistic mode)
const rawMesh = createInstancedMesh(gl, dartGeo, MAX_N, {
  colored: false,
  hdr: true,
  envMode: 2,
  detailMode: 0,
  metalness: 0.90,
  roughness: 0.20,
  fogCol: [0.005, 0.005, 0.012],
  fogDensity: 0.015,
  keyDir: [0.55, 0.82, 0.45],
  sunCol: [2.8, 2.55, 2.25],
  fillDir: [-0.6, -0.35, -0.45],
  fillCol: [0.22, 0.52, 0.92],
  point1Pos: [0, 0, 0],
  point1Col: [9.5, 3.6, 0.85],
});

// Isolated 1:1 PBR parity mesh strictly for apples-to-apples benchmark vs Three.js (no bloom, no backdrop)
const tBenchInit0 = performance.now();
const rawBenchMesh = createInstancedMesh(gl, dartGeo, MAX_N, {
  colored: false,
  fastPbr: true,
  metalness: 0.85,
  roughness: 0.24,
  fogCol: [0.027, 0.031, 0.051],
  fogDensity: 0.015,
  keyDir: [5.5, 8.2, 4.5],
  sunCol: [2.4, 2.4, 2.4],
  fillCol: [0.23, 0.26, 0.38],
});
const rawBenchInitMs = performance.now() - tBenchInit0;

// Glowing central singularity core (HDR emissive sphere triggering warm golden bloom)
const coreMesh = createInstancedMesh(gl, geoSphere(0.55, 20, 28), 1, {
  colored: true,
  hdr: true,
  detailMode: 5,
});
coreMesh.data[0] = 0; coreMesh.data[1] = 0; coreMesh.data[2] = 0; coreMesh.data[3] = 1;
coreMesh.data[4] = 0; coreMesh.data[5] = 0; coreMesh.data[6] = 0; coreMesh.data[7] = 1.0;
coreMesh.data[8] = 1.0; coreMesh.data[9] = 0.44; coreMesh.data[10] = 0.12; coreMesh.data[11] = 1.75;
coreMesh.upload(1);

// Subtle orbital reference rings
const lines = createLineBatch(gl, 2048);
function buildReferenceRings() {
  lines.clear();
  const rings = [5.2, 8.8, 12.2];
  for (let ri = 0; ri < rings.length; ri++) {
    const r = rings[ri];
    const segs = 96;
    const al = ri === 0 ? 0.18 : 0.09;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      lines.seg(Math.cos(a0) * r, -1.6, Math.sin(a0) * r, Math.cos(a1) * r, -1.6, Math.sin(a1) * r, 0.40, 0.65, 1.0, al);
    }
  }
}
buildReferenceRings();
const rawInitMs = performance.now() - tBoot0;

// Deterministic per-instance seeds (0 per-frame allocation)
const seedA = new Float32Array(MAX_N);
const seedB = new Float32Array(MAX_N);
const seedC = new Float32Array(MAX_N);
for (let i = 0; i < MAX_N; i++) {
  const u = (i * 0.61803398875) % 1;
  const v = (i * 0.38196601125 + Math.sin(i * 12.9898) * 43758.5453) % 1;
  seedA[i] = u;
  seedB[i] = v < 0 ? v + 1 : v;
  seedC[i] = (i % 7) / 7;
}

let cachedScaleN = -1;
function ensureXlScales(n) {
  if (!xlBatch || cachedScaleN === n) return;
  const sc = n >= 16384 ? 0.16 : (n >= 8192 ? 0.21 : 0.26);
  const dst = xlBatch.scales;
  for (let i = 0; i < n; i++) dst[i] = sc * (0.72 + seedC[i] * 0.65);
  cachedScaleN = n;
}

// Exact closed-form rho = J_l(phi)^-1 * p so genuine SE(3) exp(rho, phi)
// lands every dart precisely on the sculptural 3D curve with zero self-folding!
function writeTwistForPose(tw, o, px, py, pz, rx, ry, rz) {
  const th2 = rx * rx + ry * ry + rz * rz;
  const vx = ry * pz - rz * py;
  const vy = rz * px - rx * pz;
  const vz = rx * py - ry * px;
  let c;
  if (th2 < 1e-8) {
    c = (1 / 12) + th2 / 720;
  } else {
    const th = Math.sqrt(th2);
    const half = 0.5 * th;
    c = (1 - (half * Math.cos(half)) / Math.sin(half)) / th2;
  }
  const wx = ry * vz - rz * vy;
  const wy = rz * vx - rx * vz;
  const wz = rx * vy - ry * vx;
  tw[o] = px - 0.5 * vx + c * wx;
  tw[o + 1] = py - 0.5 * vy + c * wy;
  tw[o + 2] = pz - 0.5 * vz + c * wz;
  tw[o + 3] = rx;
  tw[o + 4] = ry;
  tw[o + 5] = rz;
}

function fillTwistsInto(tw, t, n, form) {
  if (form === 'vortex') {
    for (let i = 0; i < n; i++) {
      const f = i / n;
      const arm = (i % 5) * (Math.PI * 2 / 5);
      const r = 1.05 + Math.pow(f, 0.72) * 8.6;
      const ang = arm + r * 0.52 - t * (0.36 + (1.0 - f) * 0.45);
      const y = (seedB[i] - 0.5) * (0.65 + f * 1.15) + Math.sin(r * 0.85 - t * 1.6 + arm) * 0.42;
      writeTwistForPose(
        tw, i * 6, Math.cos(ang) * r, y, Math.sin(ang) * r,
        Math.sin(t * 1.1 + seedA[i] * 6.28) * 0.28, -ang + Math.PI * 0.5, 0.22 * Math.cos(t + f * 8.0)
      );
    }
  } else if (form === 'helix') {
    for (let i = 0; i < n; i++) {
      const f = i / n;
      const strand = i & 1 ? 0 : Math.PI;
      const turns = f * Math.PI * 8.0 + t * 0.75;
      const rad = 2.9 + Math.sin(f * Math.PI * 4.0 + t * 1.4) * 0.48 + (seedB[i] - 0.5) * 0.65;
      writeTwistForPose(
        tw, i * 6, Math.cos(turns + strand) * rad, (f - 0.5) * 11.2, Math.sin(turns + strand) * rad,
        0.28 * Math.sin(turns), -turns - strand, 0.35 * Math.cos(turns * 0.5)
      );
    }
  } else if (form === 'shell') {
    const phiG = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < n; i++) {
      const y0 = 1 - (i / Math.max(1, n - 1)) * 2;
      const rr = Math.sqrt(Math.max(0, 1 - y0 * y0));
      const th = phiG * i + t * 0.38;
      const R = 5.1 * (1.0 + 0.19 * Math.sin(y0 * 7.0 - t * 2.4) * Math.cos(th * 3.0));
      writeTwistForPose(
        tw, i * 6, Math.cos(th) * rr * R, y0 * R, Math.sin(th) * rr * R,
        y0 * 0.9, th + t * 0.5, Math.sin(th * 2.0 + t) * 0.45
      );
    }
  } else {
    for (let i = 0; i < n; i++) {
      const f = i / n;
      const u = f * Math.PI * 2 * 3.0 + t * 0.55;
      const v = f * Math.PI * 2 * 29.0 + t * 1.2 + seedA[i] * 6.28;
      const R = 5.2;
      const r = 1.65 + 0.45 * Math.sin(u * 2.0 - t * 1.4);
      writeTwistForPose(
        tw, i * 6, (R + r * Math.cos(v)) * Math.cos(u), r * Math.sin(v) + Math.sin(u * 3.0 + t) * 0.85, (R + r * Math.cos(v)) * Math.sin(u),
        Math.sin(v) * 0.45, -u, Math.cos(v) * 0.40
      );
    }
  }
}

function fillTwists(t, n, form) {
  fillTwistsInto(batch.twists, t, n, form);
}

function packRawGL2(n, targetMesh = rawMesh) {
  const p = batch.poses;
  const d = targetMesh.data;
  const sc = n >= 16384 ? 0.16 : (n >= 8192 ? 0.21 : 0.26);
  for (let i = 0; i < n; i++) {
    const pi = i * 7;
    const di = i * 8;
    d[di] = p[pi + 1]; d[di + 1] = p[pi + 2]; d[di + 2] = p[pi + 3]; d[di + 3] = p[pi];
    d[di + 4] = p[pi + 4]; d[di + 5] = p[pi + 5]; d[di + 6] = p[pi + 6];
    d[di + 7] = sc * (0.72 + seedC[i] * 0.65);
  }
}

let threeState = null;
async function ensureThree() {
  if (threeState) return threeState;
  const t0 = performance.now();
  const THREE = await import('./vendor/three.module.js');
  const renderer = new THREE.WebGLRenderer({
    canvas: threeCanvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: qaLockedTime !== null,
  });
  const isCoarse = window.matchMedia?.('(pointer: coarse)').matches;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isCoarse ? 1.5 : 2.0));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x07080d);
  scene.fog = new THREE.FogExp2(0x07080d, 0.015);

  const camera = new THREE.PerspectiveCamera(41.2, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 220);
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(5.5, 8.2, 4.5);
  scene.add(key);
  scene.add(new THREE.AmbientLight(0x3a4262, 0.65));

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(dartGeo.positions.slice(), 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(dartGeo.normals.slice(), 3));
  geom.setIndex(new THREE.BufferAttribute(dartGeo.indices.slice(), 1));

  const mat = new THREE.MeshStandardMaterial({
    color: 0x3ec5ff,
    roughness: 0.24,
    metalness: 0.85,
    flatShading: true,
  });
  const mesh = new THREE.InstancedMesh(geom, mat, MAX_N);
  mesh.frustumCulled = false;
  scene.add(mesh);

  const dummyPos = new THREE.Vector3();
  const dummyQuat = new THREE.Quaternion();
  const dummyScale = new THREE.Vector3();
  const dummyMat = new THREE.Matrix4();

  // Compile Three.js PBR shaders fairly inside initMs (matching Raw WebGL2 shader compile timing).
  renderer.compile(scene, camera);

  threeState = {
    THREE, renderer, scene, camera, mesh, dummyPos, dummyQuat, dummyScale, dummyMat,
    initMs: performance.now() - t0,
  };
  return threeState;
}

function packThree(n, st) {
  const p = batch.poses;
  const { mesh, dummyPos, dummyQuat, dummyScale, dummyMat } = st;
  const sc = n >= 16384 ? 0.16 : (n >= 8192 ? 0.21 : 0.26);
  for (let i = 0; i < n; i++) {
    const pi = i * 7;
    const s = sc * (0.72 + seedC[i] * 0.65);
    dummyQuat.set(p[pi + 1], p[pi + 2], p[pi + 3], p[pi]);
    dummyPos.set(p[pi + 4], p[pi + 5], p[pi + 6]);
    dummyScale.set(s, s, s);
    dummyMat.compose(dummyPos, dummyQuat, dummyScale);
    mesh.setMatrixAt(i, dummyMat);
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
}

async function fetchSizeKB(url) {
  try {
    const r = await fetch(url, { method: 'HEAD' });
    const len = Number(r.headers.get('content-length') || 0);
    if (len > 0) return len / 1024;
  } catch { /* ignore */ }
  try {
    const r = await fetch(url);
    return (await r.arrayBuffer()).byteLength / 1024;
  } catch {
    return 0;
  }
}

function median(arr) {
  const s = arr.slice().sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] || 0;
}

// 1:1 apples-to-apples instanced pass A/B benchmark (no post-FX bloom, no backdrop on either engine)
let paused = false;
async function runBenchmark(n = count) {
  const wasPaused = paused;
  paused = true;
  try {
  const panel = document.getElementById('benchPanel');
  const statusEl = document.getElementById('benchStatus');
  panel?.classList.add('open');
  if (statusEl) statusEl.textContent = `Loading Three.js r170 & measuring N=${n.toLocaleString()}...`;

  const [wasmKb, xlWasmKb, xlWrapKb, se3Kb, gl2Kb, arenaKb, threeKb] = await Promise.all([
    fetchSizeKB('./vaektor.wasm'),
    fetchSizeKB('./vaektor-xl-simd.wasm'),
    fetchSizeKB('./engine/xl-simd.mjs'),
    fetchSizeKB('./vaektor-se3.js'),
    fetchSizeKB('./vaektor-gl2.mjs'),
    fetchSizeKB('./raw-webgl2-arena.mjs'),
    fetchSizeKB('./vendor/three.module.js'),
  ]);
  const xlActive = Boolean(xlBatch);
  const rawBundleKb = (xlActive ? xlWasmKb + xlWrapKb : wasmKb + se3Kb) + gl2Kb + arenaKb;
  const threeBundleKb = wasmKb + se3Kb + threeKb;

  const st = await ensureThree();
  const aspect = resize();
  st.renderer.setSize(window.innerWidth, window.innerHeight, false);
  st.camera.aspect = aspect;
  st.camera.updateProjectionMatrix();
  cam.update(aspect, 0.016, 0);
  st.camera.position.set(cam.eye[0], cam.eye[1], cam.eye[2]);
  st.camera.lookAt(cam.target[0], cam.target[1], cam.target[2]);

  const SAMPLES = 24;
  const rawKernel = [], rawPack = [], rawUpload = [], rawDraw = [], rawSub = [];
  const thrWasm = [], thrPack = [], thrRender = [], thrSub = [];

  if (xlActive) ensureXlScales(n);
  gl.clearColor(0.027, 0.031, 0.051, 1.0);

  for (let i = -4; i < SAMPLES; i++) {
    const tSample = 2.0 + i * 0.016;
    if (xlActive) {
      fillTwistsInto(xlBatch.twists, tSample, n, formation);
      const t0 = performance.now();
      const outView = xlBatch.expPack32(n);
      const t1 = performance.now();
      const t2 = t1;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, glCanvas.width, glCanvas.height);
      rawBenchMesh.upload(n, outView);
      const tU = performance.now();
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      rawBenchMesh.draw(n, cam, tSample);
      const t3 = performance.now();
      if (i >= 0) {
        rawKernel.push(t1 - t0);
        rawPack.push(t2 - t1);
        rawUpload.push(tU - t2);
        rawDraw.push(t3 - tU);
        rawSub.push(t3 - t0);
      }
    } else {
      fillTwists(tSample, n, formation);
      const t0 = performance.now();
      batch.run(n);
      const t1 = performance.now();
      packRawGL2(n, rawBenchMesh);
      const t2 = performance.now();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, glCanvas.width, glCanvas.height);
      rawBenchMesh.upload(n);
      const tU = performance.now();
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      rawBenchMesh.draw(n, cam, tSample);
      const t3 = performance.now();
      if (i >= 0) {
        rawKernel.push(t1 - t0);
        rawPack.push(t2 - t1);
        rawUpload.push(tU - t2);
        rawDraw.push(t3 - tU);
        rawSub.push(t3 - t0);
      }
    }
  }

  for (let i = -4; i < SAMPLES; i++) {
    const tSample = 2.0 + i * 0.016;
    fillTwists(tSample, n, formation);
    const t0 = performance.now();
    batch.run(n);
    const t1 = performance.now();
    packThree(n, st);
    const t2 = performance.now();
    st.renderer.render(st.scene, st.camera);
    const t3 = performance.now();
    if (i >= 0) {
      thrWasm.push(t1 - t0);
      thrPack.push(t2 - t1);
      thrRender.push(t3 - t2);
      thrSub.push(t3 - t0);
    }
  }

  const mRawK = median(rawKernel);
  const mRawP = median(rawPack);
  const mRawU = median(rawUpload);
  const mRawD = median(rawDraw);
  const mRawS = median(rawSub);
  const mThrW = median(thrWasm);
  const mThrP = median(thrPack);
  const mThrR = median(thrRender);
  const mThrS = median(thrSub);

  const res = {
    count: n,
    samples: SAMPLES,
    backend: xlActive ? 'xl-simd128' : vk.backend,
    xlSimdActive: xlActive,
    xlWasmKb: Number(xlWasmKb.toFixed(1)),
    rawBundleKb: Number(rawBundleKb.toFixed(1)),
    threeBundleKb: Number(threeBundleKb.toFixed(1)),
    bundleRatio: Number((threeBundleKb / Math.max(0.1, rawBundleKb)).toFixed(1)),
    rawInitMs: Number(rawBenchInitMs.toFixed(2)),
    rawFullHdrInitMs: Number(rawInitMs.toFixed(2)),
    threeInitMs: Number(st.initMs.toFixed(2)),
    rawKernelMs: Number(mRawK.toFixed(3)),
    rawWasmMs: Number(mRawK.toFixed(3)),
    threeWasmMs: Number(mThrW.toFixed(3)),
    rawPackMs: Number(mRawP.toFixed(3)),
    threePackMs: Number(mThrP.toFixed(3)),
    rawUploadMs: Number(mRawU.toFixed(3)),
    rawDrawMs: Number(mRawD.toFixed(3)),
    threeRenderMs: Number(mThrR.toFixed(3)),
    rawSubmitMs: Number(mRawS.toFixed(3)),
    threeSubmitMs: Number(mThrS.toFixed(3)),
    rawBwKb: Number(((n * 32) / 1024).toFixed(1)),
    threeBwKb: Number(((n * 64) / 1024).toFixed(1)),
    kernelSpeedup: Number((mThrW / Math.max(0.001, mRawK)).toFixed(2)),
    packSpeedup: mRawP <= 0.001 ? 999 : Number((mThrP / Math.max(0.001, mRawP)).toFixed(2)),
    submitSpeedup: Number((mThrS / Math.max(0.001, mRawS)).toFixed(2)),
  };

  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set('bRawKb', `${res.rawBundleKb} KB`);
  set('bThrKb', `${res.threeBundleKb} KB`);
  set('bKbRatio', `${res.bundleRatio}× smaller`);
  set('bRawInit', `${res.rawInitMs} ms`);
  set('bThrInit', `${res.threeInitMs} ms`);
  set('bInitRatio', `${(res.threeInitMs / Math.max(0.1, res.rawInitMs)).toFixed(1)}× faster`);
  set('bRawWasm', `${(res.rawKernelMs * 1000).toFixed(0)} µs`);
  set('bThrWasm', `${(res.threeWasmMs * 1000).toFixed(0)} µs`);
  set('bKernelRatio', `${res.kernelSpeedup}× faster`);
  set('bRawPack', xlActive ? '0.00 ms (0-copy)' : `${res.rawPackMs.toFixed(2)} ms`);
  set('bThrPack', `${res.threePackMs.toFixed(2)} ms`);
  set('bPackRatio', xlActive ? 'eliminated' : `${res.packSpeedup}× faster`);
  set('bRawSub', `${res.rawSubmitMs.toFixed(2)} ms`);
  set('bThrSub', `${res.threeSubmitMs.toFixed(2)} ms`);
  set('bSubRatio', `${res.submitSpeedup}× faster`);
  set('bRawBw', `${res.rawBwKb} KB`);
  set('bThrBw', `${res.threeBwKb} KB`);
  set('bBwRatio', `2.0× less`);
  if (statusEl) statusEl.textContent = `DONE · 1:1 PBR (${res.backend.toUpperCase()}) · Median of ${SAMPLES} @ N=${n.toLocaleString()}`;
  const verdictEl = document.getElementById('benchVerdict');
  if (verdictEl) {
    const strong = (txt) => {
      const s = document.createElement('strong');
      s.textContent = String(txt);
      return s;
    };
    verdictEl.replaceChildren(
      document.createTextNode('Raw WebGL2 + '),
      strong('XL WASM32 SIMD128'),
      document.createTextNode(` (${res.xlWasmKb} KB, 0-import) is `),
      strong(`${res.bundleRatio}× lighter`),
      document.createTextNode(', runs '),
      strong(`${res.kernelSpeedup}× faster`),
      document.createTextNode(' SE(3) exp+pack, uploads '),
      strong('2.0× less GPU data'),
      document.createTextNode(', and submits '),
      strong(`${res.submitSpeedup}× faster`),
      document.createTextNode(' total. Live Raw mode adds 4× MSAA HDR Bloom + procedural backdrop.'),
    );
  }

  lastBench = res;
  if (qaLockedTime === null && !reportedBenchCounts.has(n)) {
    reportedBenchCounts.add(n);
    portal.emit({
      type: 'complete',
      score: Math.min(2000, Math.round(res.bundleRatio * 10 + n / 16)),
      label: `lab_bench_done:${n}`,
    });
  }
  return res;
  } finally {
    paused = wasPaused;
  }
}

const statBackend = document.getElementById('statBackend');
const statCount = document.getElementById('statCount');
const statWasmUs = document.getElementById('statWasmUs');
const statPackUs = document.getElementById('statPackUs');
const statBw = document.getElementById('statBw');
const statFps = document.getElementById('statFps');
const rendererPill = document.getElementById('rendererPill');
const switchBtn = document.getElementById('switchRendererBtn');
let lastBench = null;

if (statBackend) statBackend.textContent = xlBatch ? 'XL SIMD128' : vk.backend.toUpperCase();
if (statCount) statCount.textContent = String(count);

async function setRendererMode(mode) {
  rendererMode = mode === 'three' ? 'three' : 'raw';
  if (rendererMode === 'three') {
    await ensureThree();
    glCanvas.classList.add('hidden');
    threeCanvas.classList.remove('hidden');
    if (rendererPill) { rendererPill.textContent = 'THREE.JS r170'; rendererPill.classList.add('three'); }
    if (switchBtn) switchBtn.textContent = 'USE RAW GL2';
  } else {
    threeCanvas.classList.add('hidden');
    glCanvas.classList.remove('hidden');
    if (rendererPill) { rendererPill.textContent = 'RAW WEBGL2'; rendererPill.classList.remove('three'); }
    if (switchBtn) switchBtn.textContent = 'USE THREE.JS';
  }
}

function reportFirstToggle(action) {
  if (qaLockedTime !== null || togglePlayReported) return;
  togglePlayReported = true;
  portal.emit({ type: 'play', label: `lab_play:${action}` });
}

document.getElementById('runBenchBtn')?.addEventListener('click', () => runBenchmark(count));
document.getElementById('benchClose')?.addEventListener('click', () => document.getElementById('benchPanel')?.classList.remove('open'));
switchBtn?.addEventListener('click', () => {
  setRendererMode(rendererMode === 'raw' ? 'three' : 'raw');
  reportFirstToggle('renderer');
});

document.querySelectorAll('[data-formation]').forEach((btn) => {
  btn.addEventListener('click', () => {
    formation = btn.dataset.formation;
    document.querySelectorAll('[data-formation]').forEach((b) => b.classList.toggle('active', b === btn));
    reportFirstToggle(`formation:${formation}`);
  });
});
document.querySelectorAll('[data-count]').forEach((btn) => {
  btn.addEventListener('click', () => {
    count = Number(btn.dataset.count);
    if (statCount) statCount.textContent = String(count);
    document.querySelectorAll('[data-count]').forEach((b) => b.classList.toggle('active', b === btn));
    reportFirstToggle(`count:${count}`);
  });
});
document.querySelectorAll('[data-formation]').forEach((b) => b.classList.toggle('active', b.dataset.formation === formation));
document.querySelectorAll('[data-count]').forEach((b) => b.classList.toggle('active', Number(b.dataset.count) === count));

window.addEventListener('resize', () => {
  resize();
  if (threeState) {
    threeState.renderer.setSize(window.innerWidth, window.innerHeight, false);
    threeState.camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    threeState.camera.updateProjectionMatrix();
  }
});

let elapsed = qaLockedTime !== null ? qaLockedTime : 0;
let lastPerf = performance.now();
let lastHud = 0;
let fpsAcc = 0, fpsFrames = 0;
let lastWasmMs = 0, lastPackMs = 0;

function renderFrame(dt) {
  const aspect = resize();
  cam.update(aspect, dt, qaLockedTime === null ? 0.16 : 0);

  if (rendererMode === 'three' && threeState) {
    fillTwists(elapsed, count, formation);
    const t0 = performance.now();
    batch.run(count);
    const t1 = performance.now();
    lastWasmMs = t1 - t0;
    packThree(count, threeState);
    lastPackMs = performance.now() - t1;
    threeState.camera.position.set(cam.eye[0], cam.eye[1], cam.eye[2]);
    threeState.camera.lookAt(cam.target[0], cam.target[1], cam.target[2]);
    threeState.camera.aspect = aspect;
    threeState.camera.updateProjectionMatrix();
    threeState.renderer.render(threeState.scene, threeState.camera);
  } else {
    let uploadSrc = rawMesh.data;
    if (xlBatch) {
      ensureXlScales(count);
      fillTwistsInto(xlBatch.twists, elapsed, count, formation);
      const t0 = performance.now();
      uploadSrc = xlBatch.expPack32(count);
      lastWasmMs = performance.now() - t0;
      lastPackMs = 0;
    } else {
      fillTwists(elapsed, count, formation);
      const t0 = performance.now();
      batch.run(count);
      const t1 = performance.now();
      lastWasmMs = t1 - t0;
      packRawGL2(count, rawMesh);
      lastPackMs = performance.now() - t1;
    }
    rawMesh.upload(count, uploadSrc);
    postFX.begin(glCanvas.width, glCanvas.height);
    backdrop.draw(elapsed);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    if (formation === 'vortex' || formation === 'shell') {
      coreMesh.draw(1, cam, elapsed);
    }
    rawMesh.draw(count, cam, elapsed);
    lines.draw(cam, true);
    postFX.end();
  }
}

function tick() {
  requestAnimationFrame(tick);
  if (paused || (document.hidden && qaLockedTime === null)) { lastPerf = performance.now(); return; }
  const now = performance.now();
  const dt = Math.min(0.05, Math.max(0.001, (now - lastPerf) / 1000));
  lastPerf = now;
  if (qaLockedTime === null) elapsed += dt;

  renderFrame(dt);

  fpsAcc += 1 / dt;
  fpsFrames++;
  if (now - lastHud > 120) {
    lastHud = now;
    if (statFps) statFps.textContent = String(Math.min(120, Math.round(fpsAcc / Math.max(1, fpsFrames))));
    fpsAcc = 0; fpsFrames = 0;
    if (statWasmUs) statWasmUs.textContent = lastWasmMs > 0 ? (lastWasmMs * 1000).toFixed(0) : '<100';
    if (statPackUs) statPackUs.textContent = lastPackMs === 0 && xlBatch && rendererMode === 'raw' ? '0' : (lastPackMs > 0 ? (lastPackMs * 1000).toFixed(0) : '<100');
    if (statBw) {
      const bpi = rendererMode === 'three' ? 64 : 32;
      statBw.textContent = ((count * bpi) / 1024).toFixed(0);
    }
  }
}

renderFrame(0.016);
if (autoBench) runBenchmark(count).catch((e) => console.error(e));
tick();

window.__arena = {
  get backend() { return xlBatch ? 'xl-simd128' : vk.backend; },
  get xlSimdActive() { return Boolean(xlBatch); },
  get xlWasmBytes() { return xlSimd ? xlSimd.wasmBytes : 0; },
  get wasmBytes() { return vk.wasmBytes; },
  get zeroImport() { return vk.zeroImport && (!xlSimd || xlSimd.zeroImport); },
  get count() { return count; },
  get formation() { return formation; },
  get rendererMode() { return rendererMode; },
  get threeLoaded() { return Boolean(threeState); },
  get lastBench() { return lastBench; },
  get hdr() { return postFX.isHDR; },
  get msaa() { return postFX.samples; },
  runBenchmark,
  pause: () => { paused = true; },
  resume: () => { paused = false; },
  setFormation: (f) => { formation = f; },
  setCount: (n) => { count = n; },
  setRendererMode,
  setView: (y, p, d) => cam.setView(y, p, d),
};
