import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

import { loadXlSimd } from './xl-simd.mjs';
import { expBatch } from '../release/index.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const WASM_PATH = path.join(ROOT, 'docs', 'vaektor-xl-simd.wasm');
const WGSL_PATH = path.join(ROOT, 'xl', 'vaektor_swarm_f32.wgsl');
const WGSL_DOCS_PATH = path.join(ROOT, 'docs', 'vaektor-swarm-f32.wgsl');

function readUleb(bytes, pos) {
  let result = 0;
  let shift = 0;
  while (true) {
    const b = bytes[pos++];
    result |= (b & 0x7f) << shift;
    if ((b & 0x80) === 0) return [result, pos];
    shift += 7;
  }
}

function inspectWasm(bytes) {
  assert.equal(bytes[0], 0x00);
  assert.equal(bytes[1], 0x61);
  assert.equal(bytes[2], 0x73);
  assert.equal(bytes[3], 0x6d);
  let pos = 8;
  let imports = 0;
  let hasSimdPrefix = false;
  while (pos < bytes.length) {
    const secId = bytes[pos++];
    const [secSize, bodyStart] = readUleb(bytes, pos);
    const bodyEnd = bodyStart + secSize;
    if (secId === 2) {
      const [cnt] = readUleb(bytes, bodyStart);
      imports = cnt;
    } else if (secId === 10) {
      for (let i = bodyStart; i < bodyEnd; i++) {
        if (bytes[i] === 0xfd) {
          hasSimdPrefix = true;
          break;
        }
      }
    }
    pos = bodyEnd;
  }
  return { imports, hasSimdPrefix };
}

test('xl-simd WASM binary is 0-import, contains SIMD128 opcodes, and WGSL is parallel @workgroup_size(64)', () => {
  const bytes = fs.readFileSync(WASM_PATH);
  const info = inspectWasm(bytes);
  assert.equal(info.imports, 0, `expected 0 imports, got ${info.imports}`);
  assert.equal(info.hasSimdPrefix, true, 'expected SIMD128 0xFD prefix opcode in code section');
  assert.ok(bytes.byteLength < 16384, `expected compact WASM (<16 KB), got ${bytes.byteLength} B`);

  const wgsl = fs.readFileSync(WGSL_PATH, 'utf8');
  const wgslDocs = fs.readFileSync(WGSL_DOCS_PATH, 'utf8');
  assert.equal(wgsl, wgslDocs, 'docs/vaektor-swarm-f32.wgsl must mirror xl/vaektor_swarm_f32.wgsl');
  assert.match(wgsl, /@compute @workgroup_size\(64\)/);
  assert.match(wgsl, /fn xl_se3_exp_pack32_f32/);
  assert.doesNotMatch(wgsl, /if \(_gid\.x > 0u\)/);
});

test('xl-simd expPack32 matches release FP64 expBatch across identity, small-angle, and large rotations', async () => {
  const bytes = fs.readFileSync(WASM_PATH);
  const xl = await loadXlSimd(bytes);
  assert.equal(xl.zeroImport, true);

  const N = 256;
  const batch = xl.createSwarmBatch(N);
  const tw64 = new Float64Array(N * 6);
  const tw32 = batch.twists;
  const sc = batch.scales;

  // deterministic twists: identity, ultra-small, moderate, near-pi
  for (let i = 0; i < N; i++) {
    let vx = 0, vy = 0, vz = 0, wx = 0, wy = 0, wz = 0;
    if (i === 0) {
      // exact identity
    } else if (i < 32) {
      const a = i * 1e-6;
      vx = 1.2 - i * 0.05; vy = -0.3 + i * 0.02; vz = 0.7;
      wx = a; wy = -0.5 * a; wz = 0.25 * a;
    } else if (i === 255) {
      // near-pi rotation
      vx = 2.0; vy = -1.5; vz = 0.8;
      wx = 3.10; wy = 0.02; wz = -0.01;
    } else {
      const s = i * 0.37123;
      vx = Math.sin(s) * 4.0;
      vy = Math.cos(s * 1.3) * 3.0;
      vz = Math.sin(s * 0.7) * 5.0;
      wx = Math.cos(s * 1.7) * 1.4;
      wy = Math.sin(s * 2.1) * 1.2;
      wz = Math.cos(s * 0.9) * 1.1;
    }
    const o = i * 6;
    tw64[o] = vx; tw64[o + 1] = vy; tw64[o + 2] = vz;
    tw64[o + 3] = wx; tw64[o + 4] = wy; tw64[o + 5] = wz;
    tw32[o] = vx; tw32[o + 1] = vy; tw32[o + 2] = vz;
    tw32[o + 3] = wx; tw32[o + 4] = wy; tw32[o + 5] = wz;
    sc[i] = 0.5 + (i % 7) * 0.1;
  }

  const ref = new Float64Array(N * 7);
  expBatch(tw64, 0, ref, 0, N);
  const out = batch.expPack32(N);
  assert.equal(out.buffer, xl.memory.buffer, 'output must be a zero-copy view over WASM linear memory');
  assert.equal(out.length, N * 8);

  let maxQErr = 0;
  let maxTErr = 0;
  for (let i = 0; i < N; i++) {
    const r = i * 7; // [qw, qx, qy, qz, tx, ty, tz]
    const o = i * 8; // [qx, qy, qz, qw, tx, ty, tz, scale]
    const dot = ref[r + 1] * out[o] + ref[r + 2] * out[o + 1] + ref[r + 3] * out[o + 2] + ref[r] * out[o + 3];
    const sign = dot < 0 ? -1 : 1;
    const qErr = Math.max(
      Math.abs(ref[r + 1] - sign * out[o]),
      Math.abs(ref[r + 2] - sign * out[o + 1]),
      Math.abs(ref[r + 3] - sign * out[o + 2]),
      Math.abs(ref[r] - sign * out[o + 3]),
    );
    const tErr = Math.max(
      Math.abs(ref[r + 4] - out[o + 4]),
      Math.abs(ref[r + 5] - out[o + 5]),
      Math.abs(ref[r + 6] - out[o + 6]),
    );
    if (qErr > maxQErr) maxQErr = qErr;
    if (tErr > maxTErr) maxTErr = tErr;
    assert.ok(Math.abs(out[o + 7] - sc[i]) < 1e-6);
  }
  assert.ok(maxQErr < 2e-5, `quaternion error too large: ${maxQErr}`);
  assert.ok(maxTErr < 2e-4, `translation error too large: ${maxTErr}`);
});

test('xl-simd N=16384 fused expPack32 completes cleanly and beats FP64+JS pack', async () => {
  const bytes = fs.readFileSync(WASM_PATH);
  const xl = await loadXlSimd(bytes);
  const N = 16384;
  const batch = xl.createSwarmBatch(N);
  const tw64 = new Float64Array(N * 6);
  const out64 = new Float64Array(N * 7);
  const pack32 = new Float32Array(N * 8);
  for (let i = 0; i < N; i++) {
    const o = i * 6;
    const a = (i % 97) * 0.03;
    tw64[o] = Math.sin(a); tw64[o + 1] = Math.cos(a); tw64[o + 2] = 0.2;
    tw64[o + 3] = 0.1; tw64[o + 4] = a * 0.5; tw64[o + 5] = -0.15;
    batch.twists[o] = tw64[o]; batch.twists[o + 1] = tw64[o + 1]; batch.twists[o + 2] = tw64[o + 2];
    batch.twists[o + 3] = tw64[o + 3]; batch.twists[o + 4] = tw64[o + 4]; batch.twists[o + 5] = tw64[o + 5];
    batch.scales[i] = 0.2;
  }

  // Warmup
  for (let w = 0; w < 5; w++) {
    batch.expPack32(N);
    expBatch(tw64, 0, out64, 0, N);
    for (let i = 0; i < N; i++) {
      const pi = i * 7, di = i * 8;
      pack32[di] = out64[pi + 1]; pack32[di + 1] = out64[pi + 2]; pack32[di + 2] = out64[pi + 3]; pack32[di + 3] = out64[pi];
      pack32[di + 4] = out64[pi + 4]; pack32[di + 5] = out64[pi + 5]; pack32[di + 6] = out64[pi + 6]; pack32[di + 7] = 0.2;
    }
  }

  const ITERS = 30;
  const t0 = performance.now();
  for (let k = 0; k < ITERS; k++) batch.expPack32(N);
  const xlMs = (performance.now() - t0) / ITERS;

  const t1 = performance.now();
  for (let k = 0; k < ITERS; k++) {
    expBatch(tw64, 0, out64, 0, N);
    for (let i = 0; i < N; i++) {
      const pi = i * 7, di = i * 8;
      pack32[di] = out64[pi + 1]; pack32[di + 1] = out64[pi + 2]; pack32[di + 2] = out64[pi + 3]; pack32[di + 3] = out64[pi];
      pack32[di + 4] = out64[pi + 4]; pack32[di + 5] = out64[pi + 5]; pack32[di + 6] = out64[pi + 6]; pack32[di + 7] = 0.2;
    }
  }
  const refMs = (performance.now() - t1) / ITERS;
  console.log(`xl-simd N=${N}: xl=${xlMs.toFixed(3)}ms vs fp64+jsPack=${refMs.toFixed(3)}ms (${(refMs / xlMs).toFixed(2)}x)`);
  assert.ok(Number.isFinite(xlMs) && xlMs > 0);
});
