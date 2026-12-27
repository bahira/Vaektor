// VÆKTOR 16K Hyper-Swarm Arena — Zero-Three.js Raw WebGL2 vs Three.js r170 A/B Benchmark.
// Initial load fetches zero Three.js bytes. Dynamic import('./vendor/three.module.js') runs
// strictly when the user clicks "USE THREE.JS" or "BENCH vs THREE.JS" (or ?bench=1).

import { createVaektor } from './vaektor-se3.js';
import {
  createGL2,
  createOrbitCamera,
  createBackdrop,
  createInstancedMesh,
  createLineBatch,
  geoAeroDart,
} from './vaektor-gl2.mjs';

const params = new URLSearchParams(window.location.search);
const qaTimeRaw = params.get('t');
const qaLockedTime = qaTimeRaw !== null && Number.isFinite(parseFloat(qaTimeRaw)) ? parseFloat(qaTimeRaw) : null;
const initialCount = [2048, 4096, 8192, 16384].includes(Number(params.get('n'))) ? Number(params.get('n')) : 8192;
const initialFormation = ['vortex', 'helix', 'shell', 'torus'].includes(params.get('formation')) ? params.get('formation') : 'vortex';
const autoBench = params.get('bench') === '1';
if (params.get('hud') === '0' || params.get('preview') === '1') {
  document.body.classList.add('hud-hidden');
}

const MAX_N = 16384;
let count = initialCount;
let formation = initialFormation;
let rendererMode = 'raw'; // 'raw' | 'three'

const glCanvas = document.getElementById('glCanvas');
const threeCanvas = document.getElementById('threeCanvas');

// Measure Raw WebGL2 + WASM init time
const rawInitStart = performance.now();
const vk = await createVaektor('./vaektor.wasm');
const batch = vk.createBatch(MAX_N);
const { gl, resize } = createGL2(glCanvas, { preserveDrawingBuffer: qaLockedTime !== null });
const cam = createOrbitCamera(glCanvas, { yaw: 0.62, pitch: 0.42, dist: 16.5, fov: 0.78 });
const backdrop = createBackdrop(gl, {
  top: [0.012, 0.015, 0.028],
  mid: [0.032, 0.024, 0.044],
  glow: [0.22, 0.08, 0.025],
  glowPos: [0.5, 0.44],
  stars: 0.85,
});
const dartGeo = geoAeroDart();
const rawMesh = createInstancedMesh(gl, dartGeo, MAX_N, {
  colored: false,
  fogCol: [0.020, 0.018, 0.034],
  fogDensity: 0.022,
  keyDir: [0.45, 0.82, 0.55],
  rimCol: [0.16, 0.78, 1.0],
});
const lines = createLineBatch(gl, 512);
// Build crisp orbital reference rings
(function buildGuides() {
  const radii = [4.0, 7.5, 11.0];
  for (let ri = 0; ri < radii.length; ri++) {
    const r = radii[ri];
    const segs = 64;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const al = ri === 1 ? 0.22 : 0.11;
      lines.seg(Math.cos(a0) * r, -1.8, Math.sin(a0) * r, Math.cos(a1) * r, -1.8, Math.sin(a1) * r, 0.28, 0.72, 1.0, al);
    }
  }
})();
const rawInitMs = performance.now() - rawInitStart;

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

// Exact closed-form rho = J_l(phi)^-1 * p so genuine vaektor_se3_exp_batch(rho, phi)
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

// Fill Lie-algebra twists [rho(3), phi(3)] for the active formation
function fillTwists(t, n, form) {
  const tw = batch.twists;
  if (form === 'vortex') {
    for (let i = 0; i < n; i++) {
      const f = i / n;
      const arm = (i % 5) * (Math.PI * 2 / 5);
      const r = 1.05 + Math.pow(f, 0.72) * 8.6;
      const ang = arm + r * 0.52 - t * (0.36 + (1.0 - f) * 0.45);
      const y = (seedB[i] - 0.5) * (0.65 + f * 1.15) + Math.sin(r * 0.85 - t * 1.6 + arm) * 0.42;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      writeTwistForPose(
        tw, i * 6, x, y, z,
        Math.sin(t * 1.1 + seedA[i] * 6.28) * 0.28,
        -ang + Math.PI * 0.5,
        0.22 * Math.cos(t + f * 8.0)
      );
    }
  } else if (form === 'helix') {
    for (let i = 0; i < n; i++) {
      const f = i / n;
      const strand = i & 1 ? 0 : Math.PI;
      const turns = f * Math.PI * 8.0 + t * 0.75;
      const rad = 2.9 + Math.sin(f * Math.PI * 4.0 + t * 1.4) * 0.48 + (seedB[i] - 0.5) * 0.65;
      const x = Math.cos(turns + strand) * rad;
      const z = Math.sin(turns + strand) * rad;
      const y = (f - 0.5) * 11.2;
      writeTwistForPose(
        tw, i * 6, x, y, z,
        0.28 * Math.sin(turns),
        -turns - strand,
        0.35 * Math.cos(turns * 0.5)
      );
    }
  } else if (form === 'shell') {
    const phiG = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < n; i++) {
      const y0 = 1 - (i / Math.max(1, n - 1)) * 2;
      const rr = Math.sqrt(Math.max(0, 1 - y0 * y0));
      const th = phiG * i + t * 0.38;
      const wave = 1.0 + 0.19 * Math.sin(y0 * 7.0 - t * 2.4) * Math.cos(th * 3.0);
      const R = 5.1 * wave;
      writeTwistForPose(
        tw, i * 6,
        Math.cos(th) * rr * R, y0 * R, Math.sin(th) * rr * R,
        y0 * 0.9, th + t * 0.5, Math.sin(th * 2.0 + t) * 0.45
      );
    }
  } else {
    // Knotted trefoil-modulated torus attractor
    for (let i = 0; i < n; i++) {
      const f = i / n;
      const u = f * Math.PI * 2 * 3.0 + t * 0.55;
      const v = f * Math.PI * 2 * 29.0 + t * 1.2 + seedA[i] * 6.28;
      const R = 5.2;
      const r = 1.65 + 0.45 * Math.sin(u * 2.0 - t * 1.4);
      const x = (R + r * Math.cos(v)) * Math.cos(u);
      const z = (R + r * Math.cos(v)) * Math.sin(u);
      const y = r * Math.sin(v) + Math.sin(u * 3.0 + t) * 0.85;
      writeTwistForPose(
        tw, i * 6, x, y, z,
        Math.sin(v) * 0.45, -u, Math.cos(v) * 0.40
      );
    }
  }
}

// Pack WASM poses [qw, qx, qy, qz, tx, ty, tz] directly into 32 B/instance Float32Array
// ZERO matrix multiplies, ZERO heap allocations!
function packRawGL2(n) {
  const p = batch.poses;
  const d = rawMesh.data;
  const sc = n >= 16384 ? 0.16 : (n >= 8192 ? 0.21 : 0.26);
  for (let i = 0; i < n; i++) {
    const pi = i * 7;
    const di = i * 8;
    // aQuat (qx, qy, qz, qw)
    d[di] = p[pi + 1];
    d[di + 1] = p[pi + 2];
    d[di + 2] = p[pi + 3];
    d[di + 3] = p[pi];
    // aPosScale (tx, ty, tz, scale)
    d[di + 4] = p[pi + 4];
    d[di + 5] = p[pi + 5];
    d[di + 6] = p[pi + 6];
    d[di + 7] = sc * (0.72 + seedC[i] * 0.65);
  }
}

// Lazy-loaded Three.js r170 state (stays NULL until user clicks Three.js or Bench!)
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
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.0));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x07080d);
  scene.fog = new THREE.FogExp2(0x07080d, 0.022);

  const camera = new THREE.PerspectiveCamera(44.7, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 180);
  const key = new THREE.DirectionalLight(0xffffff, 2.1);
  key.position.set(4.5, 8.5, 5.5);
  scene.add(key);
  scene.add(new THREE.AmbientLight(0x3a4262, 0.65));

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(dartGeo.positions.slice(), 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(dartGeo.normals.slice(), 3));
  geom.setIndex(new THREE.BufferAttribute(dartGeo.indices.slice(), 1));

  const mat = new THREE.MeshStandardMaterial({
    color: 0x3ec5ff,
    roughness: 0.36,
    metalness: 0.62,
    flatShading: true,
  });
  const mesh = new THREE.InstancedMesh(geom, mat, MAX_N);
  mesh.frustumCulled = false;
  scene.add(mesh);

  const dummyPos = new THREE.Vector3();
  const dummyQuat = new THREE.Quaternion();
  const dummyScale = new THREE.Vector3();
  const dummyMat = new THREE.Matrix4();

  const initMs = performance.now() - t0;
  threeState = {
    THREE,
    renderer,
    scene,
    camera,
    mesh,
    dummyPos,
    dummyQuat,
    dummyScale,
    dummyMat,
    initMs,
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

// Compute actual asset byte sizes via PerformanceResourceTiming or HEAD fetch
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

// Head-to-head real A/B benchmark (exact same WASM poses, geometry, camera, count!)
async function runBenchmark(n = count) {
  const panel = document.getElementById('benchPanel');
  const statusEl = document.getElementById('benchStatus');
  panel?.classList.add('open');
  if (statusEl) statusEl.textContent = `Loading Three.js r170 & measuring N=${n.toLocaleString()}...`;

  const [wasmKb, se3Kb, gl2Kb, arenaKb, threeKb] = await Promise.all([
    fetchSizeKB('./vaektor.wasm'),
    fetchSizeKB('./vaektor-se3.js'),
    fetchSizeKB('./vaektor-gl2.mjs'),
    fetchSizeKB('./raw-webgl2-arena.mjs'),
    fetchSizeKB('./vendor/three.module.js'),
  ]);
  const rawBundleKb = wasmKb + se3Kb + gl2Kb + arenaKb;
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
  const rawWasm = [], rawPack = [], rawSub = [];
  const thrWasm = [], thrPack = [], thrSub = [];

  // Warmup + measure Raw WebGL2
  for (let i = -4; i < SAMPLES; i++) {
    const tSample = 2.0 + i * 0.016;
    fillTwists(tSample, n, formation);
    const t0 = performance.now();
    batch.run(n);
    const t1 = performance.now();
    packRawGL2(n);
    const t2 = performance.now();
    rawMesh.upload(n);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    backdrop.draw(tSample);
    rawMesh.draw(n, cam, tSample);
    const t3 = performance.now();
    if (i >= 0) {
      rawWasm.push(t1 - t0);
      rawPack.push(t2 - t1);
      rawSub.push(t3 - t0);
    }
  }

  // Warmup + measure Three.js InstancedMesh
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
      thrSub.push(t3 - t0);
    }
  }

  const res = {
    count: n,
    samples: SAMPLES,
    backend: vk.backend,
    rawBundleKb: Number(rawBundleKb.toFixed(1)),
    threeBundleKb: Number(threeBundleKb.toFixed(1)),
    bundleRatio: Number((threeBundleKb / Math.max(0.1, rawBundleKb)).toFixed(1)),
    rawInitMs: Number(rawInitMs.toFixed(2)),
    threeInitMs: Number(st.initMs.toFixed(2)),
    rawWasmMs: Number(median(rawWasm).toFixed(3)),
    threeWasmMs: Number(median(thrWasm).toFixed(3)),
    rawPackMs: Number(median(rawPack).toFixed(3)),
    threePackMs: Number(median(thrPack).toFixed(3)),
    rawSubmitMs: Number(median(rawSub).toFixed(3)),
    threeSubmitMs: Number(median(thrSub).toFixed(3)),
    rawBwKb: Number(((n * 32) / 1024).toFixed(1)),
    threeBwKb: Number(((n * 64) / 1024).toFixed(1)),
    packSpeedup: Number((median(thrPack) / Math.max(0.001, median(rawPack))).toFixed(2)),
    submitSpeedup: Number((median(thrSub) / Math.max(0.001, median(rawSub))).toFixed(2)),
  };

  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set('bRawKb', `${res.rawBundleKb} KB`);
  set('bThrKb', `${res.threeBundleKb} KB`);
  set('bKbRatio', `${res.bundleRatio}× smaller`);
  set('bRawInit', `${res.rawInitMs} ms`);
  set('bThrInit', `${res.threeInitMs} ms`);
  set('bInitRatio', `${(res.threeInitMs / Math.max(0.1, res.rawInitMs)).toFixed(1)}× faster`);
  set('bRawWasm', `${(res.rawWasmMs * 1000).toFixed(0)} µs`);
  set('bThrWasm', `${(res.threeWasmMs * 1000).toFixed(0)} µs`);
  set('bRawPack', `${res.rawPackMs.toFixed(2)} ms`);
  set('bThrPack', `${res.threePackMs.toFixed(2)} ms`);
  set('bPackRatio', `${res.packSpeedup}× faster`);
  set('bRawSub', `${res.rawSubmitMs.toFixed(2)} ms`);
  set('bThrSub', `${res.threeSubmitMs.toFixed(2)} ms`);
  set('bSubRatio', `${res.submitSpeedup}× faster`);
  set('bRawBw', `${res.rawBwKb} KB`);
  set('bThrBw', `${res.threeBwKb} KB`);
  set('bBwRatio', `2.0× less`);
  if (statusEl) statusEl.textContent = `DONE · Median of ${SAMPLES} frames @ N=${n.toLocaleString()} (${vk.backend.toUpperCase()})`;
  const verdictEl = document.getElementById('benchVerdict');
  if (verdictEl) {
    verdictEl.innerHTML =
      `Raw WebGL2 is <strong>${res.bundleRatio}× lighter</strong>, uploads <strong>2.0× less GPU data</strong> (` +
      `${res.rawBwKb} vs ${res.threeBwKb} KB/fr), and packs <strong>${res.packSpeedup}× faster</strong>. ` +
      `Use <strong>Raw WebGL2</strong> for swarms/telemetry/instant boot; keep <strong>Three.js</strong> for GLTF/post-FX rigs like Goku SSJ4.`;
  }

  lastBench = res;
  return res;
}

// UI wiring
const statBackend = document.getElementById('statBackend');
const statCount = document.getElementById('statCount');
const statWasmUs = document.getElementById('statWasmUs');
const statPackUs = document.getElementById('statPackUs');
const statBw = document.getElementById('statBw');
const statFps = document.getElementById('statFps');
const rendererPill = document.getElementById('rendererPill');
const switchBtn = document.getElementById('switchRendererBtn');
let lastBench = null;

if (statBackend) statBackend.textContent = vk.backend.toUpperCase();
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

document.getElementById('runBenchBtn')?.addEventListener('click', () => runBenchmark(count));
document.getElementById('benchClose')?.addEventListener('click', () => document.getElementById('benchPanel')?.classList.remove('open'));
switchBtn?.addEventListener('click', () => setRendererMode(rendererMode === 'raw' ? 'three' : 'raw'));

document.querySelectorAll('[data-formation]').forEach((btn) => {
  btn.addEventListener('click', () => {
    formation = btn.dataset.formation;
    document.querySelectorAll('[data-formation]').forEach((b) => b.classList.toggle('active', b === btn));
  });
});
document.querySelectorAll('[data-count]').forEach((btn) => {
  btn.addEventListener('click', () => {
    count = Number(btn.dataset.count);
    if (statCount) statCount.textContent = String(count);
    document.querySelectorAll('[data-count]').forEach((b) => b.classList.toggle('active', b === btn));
  });
});

// Sync initial active buttons from URL params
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

// Render loop
let elapsed = qaLockedTime !== null ? qaLockedTime : 0;
let lastPerf = performance.now();
let lastHud = 0;
let fpsAcc = 0, fpsFrames = 0;
let lastWasmMs = 0, lastPackMs = 0;

function renderFrame(dt) {
  const aspect = resize();
  cam.update(aspect, dt, qaLockedTime === null ? 0.16 : 0);

  fillTwists(elapsed, count, formation);
  const t0 = performance.now();
  batch.run(count);
  const t1 = performance.now();
  lastWasmMs = t1 - t0;

  if (rendererMode === 'three' && threeState) {
    packThree(count, threeState);
    lastPackMs = performance.now() - t1;
    threeState.camera.position.set(cam.eye[0], cam.eye[1], cam.eye[2]);
    threeState.camera.lookAt(cam.target[0], cam.target[1], cam.target[2]);
    threeState.camera.aspect = aspect;
    threeState.camera.updateProjectionMatrix();
    threeState.renderer.render(threeState.scene, threeState.camera);
  } else {
    packRawGL2(count);
    lastPackMs = performance.now() - t1;
    rawMesh.upload(count);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    backdrop.draw(elapsed);
    rawMesh.draw(count, cam, elapsed);
    lines.draw(cam, true);
  }
}

function tick() {
  requestAnimationFrame(tick);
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
    if (statPackUs) statPackUs.textContent = lastPackMs > 0 ? (lastPackMs * 1000).toFixed(0) : '<100';
    if (statBw) {
      const bpi = rendererMode === 'three' ? 64 : 32;
      statBw.textContent = ((count * bpi) / 1024).toFixed(0);
    }
  }
}

renderFrame(0.016);
if (autoBench) {
  runBenchmark(count).catch((e) => console.error(e));
}
tick();

window.__arena = {
  get backend() { return vk.backend; },
  get wasmBytes() { return vk.wasmBytes; },
  get zeroImport() { return vk.zeroImport; },
  get count() { return count; },
  get formation() { return formation; },
  get rendererMode() { return rendererMode; },
  get threeLoaded() { return Boolean(threeState); },
  get lastBench() { return lastBench; },
  runBenchmark,
  setFormation: (f) => { formation = f; },
  setCount: (n) => { count = n; },
  setRendererMode,
  setView: (y, p, d) => cam.setView(y, p, d),
};
