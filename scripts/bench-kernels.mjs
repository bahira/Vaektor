#!/usr/bin/env node
// Pure Node real wall-clock benchmark harness for VÆKTOR WASM/XL/JS kernels.
// Zero synthetic numbers: every reported timing is measured via process.hrtime.bigint().
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ref from '../release/index.mjs';
import { loadVaektorWasm } from '../engine/wasm-runtime.mjs';
import {
  createWaveField,
  splatWaveImpulse,
  stepWaveField,
  createChladniGrains,
  stepChladniGrains,
  loadCraftXl,
} from '../engine/sim-kernels.mjs';
import {
  stepVerletBatchJS,
  stepParticleFieldJS,
  loadPhysicsXl,
} from '../engine/xl-physics.mjs';
import {
  buildMeshBVH,
  raycastMeshBVH,
  simplifyMeshQEM,
} from '../engine/geometry-pro.mjs';
import {
  projectEnvToSH9,
  bakeBRDFIntegrationLUT,
} from '../engine/color-lighting.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const jsonMode = process.argv.includes('--json');

function nowNs() {
  return process.hrtime.bigint();
}

function median(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid] : 0.5 * (sorted[mid - 1] + sorted[mid]);
}

function benchMedianMs(fn, { warmup = 5, rounds = 5, inner = 10 } = {}) {
  for (let i = 0; i < warmup; i++) fn();
  const samples = [];
  for (let r = 0; r < rounds; r++) {
    const t0 = nowNs();
    for (let k = 0; k < inner; k++) fn();
    const dtMs = Number(nowNs() - t0) / 1e6;
    samples.push(dtMs / inner);
  }
  return median(samples);
}

async function instantiateZeroImport(relPath) {
  const bytes = fs.readFileSync(path.join(REPO_ROOT, relPath));
  const mod = await WebAssembly.compile(bytes);
  const imports = WebAssembly.Module.imports(mod);
  if (imports.length !== 0) {
    throw new Error(`${relPath} must be zero-import (found ${imports.length})`);
  }
  const inst = await WebAssembly.instantiate(mod, {});
  return { bytes, exports: inst.exports };
}

function buildClosedUVSphere(latSegs = 13, lonSegs = 30, radius = 1.0) {
  // 2 polar caps (lonSegs tris each) + (latSegs - 2) bands (2 * lonSegs tris each) = 2 * lonSegs * (latSegs - 1).
  const vertCount = 2 + (latSegs - 1) * lonSegs;
  const positions = new Float32Array(vertCount * 3);
  positions[0] = 0;
  positions[1] = radius;
  positions[2] = 0;

  let vi = 1;
  for (let r = 1; r < latSegs; r++) {
    const theta = (Math.PI * r) / latSegs;
    const st = Math.sin(theta);
    const ct = Math.cos(theta);
    for (let s = 0; s < lonSegs; s++) {
      const phi = (2 * Math.PI * s) / lonSegs;
      positions[vi * 3] = radius * st * Math.cos(phi);
      positions[vi * 3 + 1] = radius * ct;
      positions[vi * 3 + 2] = radius * st * Math.sin(phi);
      vi++;
    }
  }
  const southIdx = vi;
  positions[southIdx * 3] = 0;
  positions[southIdx * 3 + 1] = -radius;
  positions[southIdx * 3 + 2] = 0;

  const triCount = 2 * lonSegs * (latSegs - 1);
  const indices = new Uint32Array(triCount * 3);
  let ti = 0;
  const pushTri = (a, b, c) => {
    indices[ti++] = a;
    indices[ti++] = b;
    indices[ti++] = c;
  };

  for (let s = 0; s < lonSegs; s++) {
    const cur = 1 + s;
    const next = 1 + ((s + 1) % lonSegs);
    pushTri(0, next, cur);
  }
  for (let r = 0; r < latSegs - 2; r++) {
    const rowA = 1 + r * lonSegs;
    const rowB = 1 + (r + 1) * lonSegs;
    for (let s = 0; s < lonSegs; s++) {
      const sn = (s + 1) % lonSegs;
      const a = rowA + s;
      const b = rowA + sn;
      const c = rowB + s;
      const d = rowB + sn;
      pushTri(a, b, c);
      pushTri(b, d, c);
    }
  }
  const lastRow = 1 + (latSegs - 2) * lonSegs;
  for (let s = 0; s < lonSegs; s++) {
    const cur = lastRow + s;
    const next = lastRow + ((s + 1) % lonSegs);
    pushTri(southIdx, cur, next);
  }

  return { positions, indices };
}

function fillDeterministicTwists(dst, n) {
  for (let i = 0; i < n; i++) {
    const o = i * 6;
    const a = ((i % 257) - 128) * 0.021;
    dst[o] = Math.sin(i * 0.71) * 1.4;
    dst[o + 1] = Math.cos(i * 0.43) * 1.1;
    dst[o + 2] = Math.sin(i * 0.19) * 0.9;
    dst[o + 3] = a;
    dst[o + 4] = Math.cos(i * 0.37) * 1.2;
    dst[o + 5] = Math.sin(i * 0.29) * 0.8;
  }
}

async function benchSe3ExpBatch() {
  const N = 16384;
  const vk = await loadVaektorWasm();
  const batch = vk.createBatch(N);
  fillDeterministicTwists(batch.twists, N);

  const jsTwists = new Float64Array(batch.twists);
  const jsOut = new Float64Array(N * 7);

  batch.expBatch(N);
  ref.expBatch(jsTwists, 0, jsOut, 0, N);
  let maxErr = 0;
  for (let i = 0; i < N * 7; i++) {
    const d = Math.abs(batch.poses[i] - jsOut[i]);
    if (d > maxErr) maxErr = d;
  }

  const wasmMs = benchMedianMs(() => batch.expBatch(N), { warmup: 5, rounds: 5, inner: 10 });
  const jsMs = benchMedianMs(() => ref.expBatch(jsTwists, 0, jsOut, 0, N), { warmup: 5, rounds: 5, inner: 10 });

  return {
    name: 'release/vaektor.wasm exp_batch (N=16384)',
    wasmMs,
    jsMs,
    speedup: jsMs / wasmMs,
    maxErr,
    wasmBytes: vk.wasmBytes,
    notes: `in-arena FP64, maxErr=${maxErr.toExponential(2)}`,
  };
}

async function benchCraftXl() {
  const { bytes, exports } = await instantiateZeroImport('docs/vaektor-craft-xl.wasm');
  const craftWrapper = await loadCraftXl(bytes);
  const results = [];

  // 1. Wave equation 64x64
  const W = 64;
  const H = 64;
  const total = W * H;
  const c2 = 0.25; // dt=1/60, waveSpeed=0.5 => scaled=0.5 => c2=0.25
  const damp = 0.992;

  const waveField = createWaveField(W, H);
  splatWaveImpulse(waveField, 0.35, 0.45, 0.08, 0.8);
  splatWaveImpulse(waveField, 0.65, 0.55, 0.07, -0.6);

  exports.xl_wasm_reset();
  let pPrev = exports.xl_wasm_alloc(total * 4);
  let pCurr = exports.xl_wasm_alloc(total * 4);
  let pNext = exports.xl_wasm_alloc(total * 4);
  new Float32Array(exports.memory.buffer, pPrev, total).set(waveField.prev);
  new Float32Array(exports.memory.buffer, pCurr, total).set(waveField.curr);
  new Float32Array(exports.memory.buffer, pNext, total).set(waveField.next);

  // Parity check (1 step)
  const parityField = {
    width: W,
    height: H,
    prev: new Float32Array(waveField.prev),
    curr: new Float32Array(waveField.curr),
    next: new Float32Array(total),
    time: 0,
  };
  exports.xl_wave_step_f32(pPrev, pCurr, pNext, W, H, total, c2, damp);
  stepWaveField(parityField, 1 / 60, { damping: damp, waveSpeed: 0.5 });
  const wOut = new Float32Array(exports.memory.buffer, pNext, total);
  let waveMaxErr = 0;
  for (let i = 0; i < total; i++) {
    const d = Math.abs(wOut[i] - parityField.curr[i]);
    if (d > waveMaxErr) waveMaxErr = d;
  }

  // Timed runs (ping-pong buffers identically to stepWaveField)
  const waveWasmMs = benchMedianMs(
    () => {
      exports.xl_wave_step_f32(pPrev, pCurr, pNext, W, H, total, c2, damp);
      const tmp = pPrev;
      pPrev = pCurr;
      pCurr = pNext;
      pNext = tmp;
    },
    { warmup: 20, rounds: 5, inner: 200 },
  );
  const waveJsMs = benchMedianMs(
    () => stepWaveField(waveField, 1 / 60, { damping: damp, waveSpeed: 0.5 }),
    { warmup: 20, rounds: 5, inner: 200 },
  );
  const wPrevArr = new Float32Array(waveField.prev);
  const wCurrArr = new Float32Array(waveField.curr);
  const wNextArr = new Float32Array(total);
  const waveWrapperMs = benchMedianMs(
    () => craftWrapper.stepWave(wPrevArr, wCurrArr, wNextArr, W, H, c2, damp),
    { warmup: 10, rounds: 5, inner: 100 },
  );

  results.push({
    name: 'craft-xl xl_wave_step_f32 (64x64)',
    wasmMs: waveWasmMs,
    jsMs: waveJsMs,
    speedup: waveJsMs / waveWasmMs,
    wrapperMs: waveWrapperMs,
    maxErr: waveMaxErr,
    wasmBytes: bytes.byteLength,
    notes: `in-arena SIMD128 (wrapper=${waveWrapperMs.toFixed(4)}ms), maxErr=${waveMaxErr.toExponential(2)}`,
  });

  // 2. Chladni 4096 grains
  const COUNT = 4096;
  const grainsJS = createChladniGrains(COUNT, 101);
  const grainsParity = createChladniGrains(COUNT, 101);

  exports.xl_wasm_reset();
  const cPx = exports.xl_wasm_alloc(COUNT * 4);
  const cPy = exports.xl_wasm_alloc(COUNT * 4);
  const cVx = exports.xl_wasm_alloc(COUNT * 4);
  const cVy = exports.xl_wasm_alloc(COUNT * 4);
  new Float32Array(exports.memory.buffer, cPx, COUNT).set(grainsParity.px);
  new Float32Array(exports.memory.buffer, cPy, COUNT).set(grainsParity.py);
  new Float32Array(exports.memory.buffer, cVx, COUNT).set(grainsParity.vx);
  new Float32Array(exports.memory.buffer, cVy, COUNT).set(grainsParity.vy);

  exports.xl_chladni_step_f32(cPx, cPy, cVx, cVy, COUNT, 3, 5, 0.016, 0.9, 0.86);
  stepChladniGrains(grainsParity, 0.016, { n: 3, m: 5, mode: 'square', excitation: 0.9, damping: 0.86 });
  const cPxOut = new Float32Array(exports.memory.buffer, cPx, COUNT);
  const cPyOut = new Float32Array(exports.memory.buffer, cPy, COUNT);
  let chladniMaxErr = 0;
  for (let i = 0; i < COUNT; i++) {
    const d = Math.max(Math.abs(cPxOut[i] - grainsParity.px[i]), Math.abs(cPyOut[i] - grainsParity.py[i]));
    if (d > chladniMaxErr) chladniMaxErr = d;
  }

  const chladniWasmMs = benchMedianMs(
    () => exports.xl_chladni_step_f32(cPx, cPy, cVx, cVy, COUNT, 3, 5, 0.016, 0.9, 0.86),
    { warmup: 10, rounds: 5, inner: 50 },
  );
  const chladniJsMs = benchMedianMs(
    () => stepChladniGrains(grainsJS, 0.016, { n: 3, m: 5, mode: 'square', excitation: 0.9, damping: 0.86 }),
    { warmup: 10, rounds: 5, inner: 50 },
  );
  const grainsWrap = createChladniGrains(COUNT, 101);
  const chladniWrapperMs = benchMedianMs(
    () => craftWrapper.stepChladni(grainsWrap.px, grainsWrap.py, grainsWrap.vx, grainsWrap.vy, COUNT, 3, 5, 0.016, 0.9, 0.86),
    { warmup: 5, rounds: 5, inner: 50 },
  );

  results.push({
    name: 'craft-xl xl_chladni_step_f32 (4096 grains)',
    wasmMs: chladniWasmMs,
    jsMs: chladniJsMs,
    speedup: chladniJsMs / chladniWasmMs,
    wrapperMs: chladniWrapperMs,
    maxErr: chladniMaxErr,
    wasmBytes: bytes.byteLength,
    notes: `in-arena SIMD128 (wrapper=${chladniWrapperMs.toFixed(4)}ms), maxErr=${chladniMaxErr.toExponential(2)}`,
  });

  return results;
}

async function benchPhysicsXl() {
  const { bytes, exports } = await instantiateZeroImport('docs/vaektor-physics-xl.wasm');
  const physicsWrapper = await loadPhysicsXl(bytes);
  const COUNT = 4096;
  const results = [];

  const mkArr = (fn) => {
    const out = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) out[i] = fn(i);
    return out;
  };

  // 1. Verlet 4096 bodies
  const px0 = mkArr((i) => Math.sin(i * 0.13) * 4);
  const py0 = mkArr((i) => 1.5 + (i % 97) * 0.08);
  const pz0 = mkArr((i) => Math.cos(i * 0.17) * 4);
  const ox0 = mkArr((i) => px0[i] - Math.cos(i * 0.07) * 0.02);
  const oy0 = mkArr((i) => py0[i] - 0.01);
  const oz0 = mkArr((i) => pz0[i] - Math.sin(i * 0.05) * 0.02);
  const ax0 = mkArr((i) => Math.sin(i * 0.03) * 0.2);
  const ay0 = mkArr(() => -9.81);
  const az0 = mkArr((i) => Math.cos(i * 0.03) * 0.2);

  exports.xl_wasm_reset();
  const vPx = exports.xl_wasm_alloc(COUNT * 4);
  const vPy = exports.xl_wasm_alloc(COUNT * 4);
  const vPz = exports.xl_wasm_alloc(COUNT * 4);
  const vOx = exports.xl_wasm_alloc(COUNT * 4);
  const vOy = exports.xl_wasm_alloc(COUNT * 4);
  const vOz = exports.xl_wasm_alloc(COUNT * 4);
  const vAx = exports.xl_wasm_alloc(COUNT * 4);
  const vAy = exports.xl_wasm_alloc(COUNT * 4);
  const vAz = exports.xl_wasm_alloc(COUNT * 4);
  const loadVerletArena = () => {
    const b = exports.memory.buffer;
    new Float32Array(b, vPx, COUNT).set(px0);
    new Float32Array(b, vPy, COUNT).set(py0);
    new Float32Array(b, vPz, COUNT).set(pz0);
    new Float32Array(b, vOx, COUNT).set(ox0);
    new Float32Array(b, vOy, COUNT).set(oy0);
    new Float32Array(b, vOz, COUNT).set(oz0);
    new Float32Array(b, vAx, COUNT).set(ax0);
    new Float32Array(b, vAy, COUNT).set(ay0);
    new Float32Array(b, vAz, COUNT).set(az0);
  };
  loadVerletArena();

  const jPx = new Float32Array(px0), jPy = new Float32Array(py0), jPz = new Float32Array(pz0);
  const jOx = new Float32Array(ox0), jOy = new Float32Array(oy0), jOz = new Float32Array(oz0);
  const jAx = new Float32Array(ax0), jAy = new Float32Array(ay0), jAz = new Float32Array(az0);

  exports.xl_verlet_step_f32(vPx, vPy, vPz, vOx, vOy, vOz, vAx, vAy, vAz, COUNT, 1 / 60, 0.99, 0.0);
  stepVerletBatchJS(jPx, jPy, jPz, jOx, jOy, jOz, jAx, jAy, jAz, COUNT, 1 / 60, 0.99, 0.0);
  let verletMaxErr = 0;
  {
    const b = exports.memory.buffer;
    const wp = new Float32Array(b, vPy, COUNT);
    for (let i = 0; i < COUNT; i++) {
      const d = Math.abs(wp[i] - jPy[i]);
      if (d > verletMaxErr) verletMaxErr = d;
    }
  }

  const verletWasmMs = benchMedianMs(
    () => exports.xl_verlet_step_f32(vPx, vPy, vPz, vOx, vOy, vOz, vAx, vAy, vAz, COUNT, 1 / 60, 0.99, 0.0),
    { warmup: 20, rounds: 5, inner: 200 },
  );
  const verletJsMs = benchMedianMs(
    () => stepVerletBatchJS(jPx, jPy, jPz, jOx, jOy, jOz, jAx, jAy, jAz, COUNT, 1 / 60, 0.99, 0.0),
    { warmup: 20, rounds: 5, inner: 200 },
  );
  const wvPx = new Float32Array(px0), wvPy = new Float32Array(py0), wvPz = new Float32Array(pz0);
  const wvOx = new Float32Array(ox0), wvOy = new Float32Array(oy0), wvOz = new Float32Array(oz0);
  const verletWrapperMs = benchMedianMs(
    () => physicsWrapper.stepVerlet(wvPx, wvPy, wvPz, wvOx, wvOy, wvOz, ax0, ay0, az0, COUNT, 1 / 60, 0.99, 0.0),
    { warmup: 10, rounds: 5, inner: 100 },
  );

  results.push({
    name: 'physics-xl xl_verlet_step_f32 (4096 bodies)',
    wasmMs: verletWasmMs,
    jsMs: verletJsMs,
    speedup: verletJsMs / verletWasmMs,
    wrapperMs: verletWrapperMs,
    maxErr: verletMaxErr,
    wasmBytes: bytes.byteLength,
    notes: `in-arena SIMD128 (wrapper=${verletWrapperMs.toFixed(4)}ms), maxErr=${verletMaxErr.toExponential(2)}`,
  });

  // 2. Particle field 4096 particles
  const vx0 = mkArr((i) => Math.cos(i * 0.21) * 0.5);
  const vy0 = mkArr((i) => (i % 19) * 0.1);
  const vz0 = mkArr((i) => Math.sin(i * 0.23) * 0.5);

  exports.xl_wasm_reset();
  const pPx = exports.xl_wasm_alloc(COUNT * 4);
  const pPy = exports.xl_wasm_alloc(COUNT * 4);
  const pPz = exports.xl_wasm_alloc(COUNT * 4);
  const pVx = exports.xl_wasm_alloc(COUNT * 4);
  const pVy = exports.xl_wasm_alloc(COUNT * 4);
  const pVz = exports.xl_wasm_alloc(COUNT * 4);
  {
    const b = exports.memory.buffer;
    new Float32Array(b, pPx, COUNT).set(px0);
    new Float32Array(b, pPy, COUNT).set(py0);
    new Float32Array(b, pPz, COUNT).set(pz0);
    new Float32Array(b, pVx, COUNT).set(vx0);
    new Float32Array(b, pVy, COUNT).set(vy0);
    new Float32Array(b, pVz, COUNT).set(vz0);
  }

  const jpPx = new Float32Array(px0), jpPy = new Float32Array(py0), jpPz = new Float32Array(pz0);
  const jpVx = new Float32Array(vx0), jpVy = new Float32Array(vy0), jpVz = new Float32Array(vz0);

  exports.xl_particle_field_f32(pPx, pPy, pPz, pVx, pVy, pVz, COUNT, 1 / 60, 1.2, -9.81, 0.0);
  stepParticleFieldJS(jpPx, jpPy, jpPz, jpVx, jpVy, jpVz, COUNT, 1 / 60, 1.2, -9.81, 0.0);
  let partMaxErr = 0;
  {
    const b = exports.memory.buffer;
    const wx = new Float32Array(b, pPx, COUNT);
    const wz = new Float32Array(b, pPz, COUNT);
    for (let i = 0; i < COUNT; i++) {
      const d = Math.max(Math.abs(wx[i] - jpPx[i]), Math.abs(wz[i] - jpPz[i]));
      if (d > partMaxErr) partMaxErr = d;
    }
  }

  const partWasmMs = benchMedianMs(
    () => exports.xl_particle_field_f32(pPx, pPy, pPz, pVx, pVy, pVz, COUNT, 1 / 60, 1.2, -9.81, 0.0),
    { warmup: 20, rounds: 5, inner: 200 },
  );
  const partJsMs = benchMedianMs(
    () => stepParticleFieldJS(jpPx, jpPy, jpPz, jpVx, jpVy, jpVz, COUNT, 1 / 60, 1.2, -9.81, 0.0),
    { warmup: 20, rounds: 5, inner: 200 },
  );
  const wpPx = new Float32Array(px0), wpPy = new Float32Array(py0), wpPz = new Float32Array(pz0);
  const wpVx = new Float32Array(vx0), wpVy = new Float32Array(vy0), wpVz = new Float32Array(vz0);
  const partWrapperMs = benchMedianMs(
    () => physicsWrapper.stepParticleField(wpPx, wpPy, wpPz, wpVx, wpVy, wpVz, COUNT, 1 / 60, 1.2, -9.81, 0.0),
    { warmup: 10, rounds: 5, inner: 100 },
  );

  results.push({
    name: 'physics-xl xl_particle_field_f32 (4096 particles)',
    wasmMs: partWasmMs,
    jsMs: partJsMs,
    speedup: partJsMs / partWasmMs,
    wrapperMs: partWrapperMs,
    maxErr: partMaxErr,
    wasmBytes: bytes.byteLength,
    notes: `in-arena SIMD128 (wrapper=${partWrapperMs.toFixed(4)}ms), maxErr=${partMaxErr.toExponential(2)}`,
  });

  return results;
}

function benchGeometry() {
  const sphere = buildClosedUVSphere(13, 30, 1.0); // 720 tris, 362 verts
  const triCount = sphere.indices.length / 3;

  const bvh = buildMeshBVH(sphere);
  const buildMs = benchMedianMs(() => buildMeshBVH(sphere), { warmup: 5, rounds: 5, inner: 20 });

  const rayCount = 512;
  const rays = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < rayCount; i++) {
    const y = 1 - (2 * (i + 0.5)) / rayCount;
    const rad = Math.sqrt(Math.max(0, 1 - y * y));
    const phi = golden * i;
    const ox = Math.cos(phi) * rad * 3.0;
    const oy = y * 3.0;
    const oz = Math.sin(phi) * rad * 3.0;
    const tx = Math.sin(i * 1.1) * 0.65;
    const ty = Math.cos(i * 0.7) * 0.65;
    const tz = Math.sin(i * 0.5) * 0.65;
    const dx = tx - ox;
    const dy = ty - oy;
    const dz = tz - oz;
    const len = Math.hypot(dx, dy, dz);
    rays.push({ orig: [ox, oy, oz], dir: [dx / len, dy / len, dz / len] });
  }

  let hitCount = 0;
  for (let i = 0; i < rayCount; i++) {
    if (raycastMeshBVH(bvh, sphere, rays[i].orig, rays[i].dir).hit) hitCount++;
  }
  const rayMs = benchMedianMs(
    () => {
      let h = 0;
      for (let i = 0; i < rayCount; i++) {
        if (raycastMeshBVH(bvh, sphere, rays[i].orig, rays[i].dir).hit) h++;
      }
      return h;
    },
    { warmup: 3, rounds: 5, inner: 5 },
  );

  const simpSample = simplifyMeshQEM(sphere, 0.5);
  const qemMs = benchMedianMs(() => simplifyMeshQEM(sphere, 0.5), { warmup: 2, rounds: 5, inner: 2 });

  return [
    {
      name: `geometry-pro buildMeshBVH (${triCount} tris)`,
      wasmMs: null,
      jsMs: buildMs,
      speedup: null,
      notes: `nodes=${bvh.nodes.length}, depth=${bvh.depth}`,
    },
    {
      name: `geometry-pro raycastMeshBVH (${rayCount} rays)`,
      wasmMs: null,
      jsMs: rayMs,
      speedup: null,
      notes: `${hitCount}/${rayCount} hits, ${((rayMs / rayCount) * 1000).toFixed(2)}us/ray`,
    },
    {
      name: `geometry-pro simplifyMeshQEM (${simpSample.origTris}->${simpSample.outTris})`,
      wasmMs: null,
      jsMs: qemMs,
      speedup: null,
      notes: `maxErr=${simpSample.maxError.toExponential(2)}`,
    },
  ];
}

function benchColorLighting() {
  const envFn = (dir) => {
    const up = Math.max(0, dir[1]);
    const sun = Math.max(0, dir[0] * 0.55 + dir[1] * 0.65 + dir[2] * 0.52);
    const sunPow = Math.pow(sun, 8);
    return [0.18 + 0.35 * up + 1.4 * sunPow, 0.24 + 0.48 * up + 1.1 * sunPow, 0.38 + 0.65 * up + 0.7 * sunPow];
  };

  const shMs = benchMedianMs(() => projectEnvToSH9(envFn, { samples: 64 }), { warmup: 10, rounds: 5, inner: 200 });
  const brdfMs = benchMedianMs(() => bakeBRDFIntegrationLUT(32), { warmup: 3, rounds: 5, inner: 10 });

  return [
    {
      name: 'color-lighting projectEnvToSH9 (64 samples)',
      wasmMs: null,
      jsMs: shMs,
      speedup: null,
      notes: 'Float32Array(27)',
    },
    {
      name: 'color-lighting bakeBRDFIntegrationLUT(32)',
      wasmMs: null,
      jsMs: brdfMs,
      speedup: null,
      notes: '32x32x2 Float32Array (128 GGX samples/texel)',
    },
  ];
}

async function main() {
  const rows = [];
  rows.push(await benchSe3ExpBatch());
  rows.push(...(await benchCraftXl()));
  rows.push(...(await benchPhysicsXl()));
  rows.push(...benchGeometry());
  rows.push(...benchColorLighting());

  const report = {
    node: process.version,
    platform: `${process.platform}-${process.arch}`,
    timestamp: new Date().toISOString(),
    benchmarks: rows,
  };

  if (jsonMode) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return;
  }

  console.log(`VÆKTOR Kernel Benchmarks (${report.node}, ${report.platform})`);
  console.log('');
  console.log('| Kernel | WASM (ms) | JS (ms) | Speedup | Notes |');
  console.log('|---|---:|---:|---:|---|');
  for (const r of rows) {
    const w = r.wasmMs !== null ? r.wasmMs.toFixed(4) : '-';
    const j = r.jsMs !== null ? r.jsMs.toFixed(4) : '-';
    const sp = r.speedup !== null ? `${r.speedup.toFixed(2)}x` : '-';
    console.log(`| ${r.name} | ${w} | ${j} | ${sp} | ${r.notes} |`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
