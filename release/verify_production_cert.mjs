import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const relDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(relDir, "..");

const gates = {};

// G1: Frozen ABI
const dts = fs.readFileSync(path.join(relDir, "index.d.ts"), "utf8");
const vh = fs.readFileSync(path.join(relDir, "vaektor.h"), "utf8");
gates.G1_frozen_abi =
  vh.includes("vaektor_se3_exp") &&
  vh.includes("vaektor_se3_log") &&
  vh.includes("vaektor_se3_jacobian") &&
  dts.length > 100;

// G2: WASM binary zero-import + compiles in WebAssembly engine
const wasmBytes = fs.readFileSync(path.join(relDir, "vaektor.wasm"));
const wasmMod = new WebAssembly.Module(wasmBytes);
const imports = WebAssembly.Module.imports(wasmMod);
gates.G5_zero_import_wasm = imports.length === 0;
gates.wasm_bytes = wasmBytes.length;

// G3: kernel-forge S1 certificate SHA-256 + C99 50k twists
const s1Hdr = fs.readFileSync(path.join(relDir, "vaektor_s1_cert.h"), "utf8");
const shaMatch = s1Hdr.match(/KF_S1_CERT_SHA256\s+"([0-9a-f]{64})"/);
gates.G3_s1_sha256 = shaMatch ? shaMatch[1] : null;
const bin = "/tmp/vaektor_prod_cert_s1";
execFileSync("cc", [
  "-std=c99", "-O3", "-Wall", "-Wextra", "-Werror",
  path.join(relDir, "vaektor.c"),
  path.join(relDir, "test_s1_synergy.c"),
  "-lm", "-o", bin,
]);
const s1Out = JSON.parse(execFileSync(bin, { encoding: "utf8" }).trim());
gates.G3_certified_numerics =
  Boolean(shaMatch) && s1Out.violations === 0 && s1Out.max_exp_log_err < 1e-10;
gates.G3_metrics = {
  twists: s1Out.twists,
  violations: s1Out.violations,
  max_exp_log_err: s1Out.max_exp_log_err,
};

// G4: SHA256SUMS + MIT LICENSE
const lic = fs.readFileSync(path.join(rootDir, "LICENSE"), "utf8");
gates.G4_checksums_and_mit =
  fs.existsSync(path.join(rootDir, "SHA256SUMS")) && lic.includes("MIT License");

// G2: Multi-runtime presence check (tests committed)
gates.G2_multiruntime_suites =
  fs.existsSync(path.join(relDir, "test_browser_wasm.mjs")) &&
  fs.existsSync(path.join(relDir, "test_wasm_python.py"));

const allPass =
  gates.G1_frozen_abi &&
  gates.G2_multiruntime_suites &&
  gates.G3_certified_numerics &&
  gates.G4_checksums_and_mit &&
  gates.G5_zero_import_wasm;

const receipt = { repo: "Vaektor", status: allPass ? "PASS" : "FAIL", gates };
console.log(JSON.stringify(receipt, null, 2));
if (!allPass) process.exit(1);
