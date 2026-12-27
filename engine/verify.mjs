// Runtime info and live self-check verifier for the VAEKTOR SE(3) engine.
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as ref from '../release/index.mjs';
import { loadVaektorWasm } from './wasm-runtime.mjs';
import { solveTwoBoneIK } from './kinematics.mjs';

const REPO_ROOT_URL = new URL('../', import.meta.url);

async function readJsonSafe(relPath) {
  try {
    const raw = await fs.readFile(new URL(relPath, REPO_ROOT_URL), 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function getEngineInfo() {
  const pkg = await readJsonSafe('release/package.json');
  const receipt = await readJsonSafe('release/vaektor_receipt.json');
  const claims = await readJsonSafe('release/claims.json');
  const wasmUrl = new URL('release/vaektor.wasm', REPO_ROOT_URL);
  const wasmBuf = await fs.readFile(wasmUrl);
  const wasmMod = await WebAssembly.compile(wasmBuf);
  const imports = WebAssembly.Module.imports(wasmMod);

  return {
    name: pkg?.name ?? 'vaektor',
    version: pkg?.version ?? 'unknown',
    repoRoot: fileURLToPath(REPO_ROOT_URL),
    wasm: {
      path: 'release/vaektor.wasm',
      bytes: wasmBuf.byteLength,
      sha256: crypto.createHash('sha256').update(wasmBuf).digest('hex'),
      imports: imports.length,
      exports: WebAssembly.Module.exports(wasmMod).map((e) => e.name),
    },
    conventions: {
      twist: '[rho_x, rho_y, rho_z, phi_x, phi_y, phi_z]',
      pose: '[qw, qx, qy, qz, tx, ty, tz]',
      units: 'radians, right-handed',
    },
    backends: [
      'engine/index.mjs (ESM Node + Browser)',
      'mcp/vaektor-mcp.mjs (stdio MCP JSON-RPC 2.0)',
      'release/vaektor.wasm (zero-import FP64 WASM)',
      'release/vaektor.c + release/vaektor.h (certified C99 FP64)',
      'release/vaektor_fast_f32.h (header-only C99 FP32)',
      'release/vaektor_s2_bnb.h (header-only C99 S2 exact search)',
      'cuda/vaektor_se3_cuda.cu (CUDA FP64)',
      'xl/vaektor_se3_batch.xl (Xeno-lang batch kernel)',
    ],
    receipt,
    claims,
  };
}

export async function runSelfCheck() {
  const vk = await loadVaektorWasm();
  const checks = [];

  // 1. Zero-import WASM check
  checks.push({ name: 'wasm_zero_import', pass: vk.zeroImport && vk.wasmBytes > 0, bytes: vk.wasmBytes });

  // 2. Identity twist exp(0) -> [1,0,0,0,0,0,0]
  const idPose = vk.exp([0, 0, 0, 0, 0, 0]);
  const idErr = Math.max(
    Math.abs(idPose[0] - 1),
    Math.abs(idPose[1]), Math.abs(idPose[2]), Math.abs(idPose[3]),
    Math.abs(idPose[4]), Math.abs(idPose[5]), Math.abs(idPose[6])
  );
  checks.push({ name: 'identity_exp', pass: idErr === 0, maxErr: idErr });

  // 3. Half-turn theta=pi round-trip exp -> log -> exp
  const piTwist = [0.4, -0.25, 0.7, Math.PI, 0, 0];
  const piPose = vk.exp(piTwist);
  const piBack = vk.log(piPose);
  const piRt = vk.exp(piBack);
  let piErr = 0;
  for (let i = 0; i < 7; i++) piErr = Math.max(piErr, Math.abs(piPose[i] - piRt[i]));
  checks.push({ name: 'half_turn_pi_roundtrip', pass: piErr < 1e-14, maxErr: piErr });

  // 4. Batch WASM vs JS reference parity
  const n = 32;
  const batch = vk.createBatch(n);
  for (let i = 0; i < n; i++) {
    const a = (i - 16) * 0.14;
    batch.twists[i * 6] = Math.sin(i * 0.7);
    batch.twists[i * 6 + 1] = Math.cos(i * 0.5);
    batch.twists[i * 6 + 2] = 0.2 * i * 0.05;
    batch.twists[i * 6 + 3] = a;
    batch.twists[i * 6 + 4] = Math.sin(i) * 0.6;
    batch.twists[i * 6 + 5] = Math.cos(i * 0.3) * 0.5;
  }
  batch.expBatch(n);
  const jsOut = new Float64Array(n * 7);
  ref.expBatch(batch.twists, 0, jsOut, 0, n);
  let batchErr = 0;
  for (let i = 0; i < n * 7; i++) batchErr = Math.max(batchErr, Math.abs(batch.poses[i] - jsOut[i]));
  checks.push({ name: 'batch_wasm_vs_js_parity', pass: batchErr < 1e-14, maxErr: batchErr, count: n });

  // 5. 2*pi Jacobian inverse singularity guard
  let jacGuardPass = false;
  try {
    vk.jacobianInverse([0, 0, 0, 2 * Math.PI, 0, 0]);
  } catch {
    jacGuardPass = true;
  }
  checks.push({ name: 'jacobian_2pi_guard', pass: jacGuardPass });

  // 6. Analytic 2-bone IK precision
  const ik = solveTwoBoneIK([0, 1.4, 0], [0.1, 1.15, 0.35], 0.30, 0.27, [0.5, 0, -0.5]);
  checks.push({ name: 'ik_2bone_precision', pass: ik.error < 1e-12, maxErr: ik.error });

  const allPass = checks.every((c) => c.pass);
  return { pass: allPass, wasmSha256: vk.wasmSha256, checks };
}
