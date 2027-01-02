// Runtime info and live self-check verifier for the VAEKTOR SE(3) engine.
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ref from '../release/index.mjs';
import { loadVaektorWasm } from './wasm-runtime.mjs';
import { solveTwoBoneIK } from './kinematics.mjs';
import {
  adjointSE3,
  adjointInvSE3,
  coadjointSE3,
  lieBracketSE3,
  projectToSO3Polar,
} from './se3-control.mjs';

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

  // 7. SE(3) control Lie algebra & polar SO(3) projection invariants
  const samplePose = vk.exp([0.35, -0.8, 1.1, 0.4, -0.6, 0.25]);
  const ad = adjointSE3(samplePose);
  const adInv = adjointInvSE3(samplePose);
  const coad = coadjointSE3(samplePose);
  let adjointInvErr = 0;
  let coadjointErr = 0;
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      let sumInv = 0;
      let sumCo = 0;
      for (let k = 0; k < 6; k++) {
        sumInv += ad[r * 6 + k] * adInv[k * 6 + c];
        sumCo += ad[k * 6 + r] * coad[k * 6 + c];
      }
      const target = r === c ? 1 : 0;
      adjointInvErr = Math.max(adjointInvErr, Math.abs(sumInv - target));
      coadjointErr = Math.max(coadjointErr, Math.abs(sumCo - target));
    }
  }

  const xiA = [0.7, -0.2, 0.4, 0.3, -0.5, 0.2];
  const xiB = [-0.4, 0.9, -0.1, -0.2, 0.4, 0.6];
  const xiC = [0.2, 0.5, -0.8, 0.5, 0.1, -0.7];
  const j1 = lieBracketSE3(xiA, lieBracketSE3(xiB, xiC));
  const j2 = lieBracketSE3(xiB, lieBracketSE3(xiC, xiA));
  const j3 = lieBracketSE3(xiC, lieBracketSE3(xiA, xiB));
  let jacobiErr = 0;
  for (let i = 0; i < 6; i++) jacobiErr = Math.max(jacobiErr, Math.abs(j1[i] + j2[i] + j3[i]));

  const polarSamples = [
    [1.15, -0.32, 0.18, 0.29, 0.94, -0.21, -0.14, 0.27, 1.08],
    [-0.95, 0.22, 0.11, 0.19, 1.04, -0.16, 0.08, 0.14, 0.91],
  ];
  let polarOrthoErr = 0;
  let polarDetErr = 0;
  for (const m of polarSamples) {
    const R = projectToSO3Polar(m);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let k = 0; k < 3; k++) sum += R[k * 3 + r] * R[k * 3 + c];
        polarOrthoErr = Math.max(polarOrthoErr, Math.abs(sum - (r === c ? 1 : 0)));
      }
    }
    const det =
      R[0] * (R[4] * R[8] - R[5] * R[7]) -
      R[1] * (R[3] * R[8] - R[5] * R[6]) +
      R[2] * (R[3] * R[7] - R[4] * R[6]);
    polarDetErr = Math.max(polarDetErr, Math.abs(det - 1));
  }
  checks.push({
    name: 'se3_control_invariants',
    pass:
      adjointInvErr < 1e-12 &&
      coadjointErr < 1e-12 &&
      jacobiErr < 1e-12 &&
      polarOrthoErr < 1e-12 &&
      polarDetErr < 1e-12,
    adjointInvErr,
    coadjointErr,
    jacobiErr,
    polarOrthoErr,
    polarDetErr,
  });

  const allPass = checks.every((c) => c.pass);
  return { pass: allPass, wasmSha256: vk.wasmSha256, checks };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Boolean(process.argv?.[1]) &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isDirectRun) {
  const result = await runSelfCheck();
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  process.exitCode = result.pass ? 0 : 1;
}
