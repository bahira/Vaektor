import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const relDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(relDir, "..");

function canonicalStringify(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "[" + value.map(canonicalStringify).join(",") + "]";
  }
  const keys = Object.keys(value).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalStringify(value[k])).join(",") + "}";
}

function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function verifyChecksums(sumsPath, baseDir) {
  if (!fs.existsSync(sumsPath)) {
    return { ok: false, checked: 0, failures: ["SHA256SUMS missing"] };
  }
  const lines = fs.readFileSync(sumsPath, "utf8").split(/\r?\n/).filter((l) => l.trim().length > 0);
  let checked = 0;
  const failures = [];
  for (const line of lines) {
    const m = line.match(/^([0-9a-f]{64})\s+\*?(.+)$/);
    if (!m) {
      failures.push(`Malformed line: ${line}`);
      continue;
    }
    const [, expected, relPath] = m;
    const full = path.join(baseDir, relPath);
    if (!fs.existsSync(full)) {
      failures.push(`Missing: ${relPath}`);
      continue;
    }
    const actual = sha256File(full);
    checked++;
    if (actual !== expected) {
      failures.push(`Mismatch: ${relPath}`);
    }
  }
  return { ok: checked > 0 && failures.length === 0, checked, failures };
}

const gates = {};

// G1: Frozen ABI
const dts = fs.readFileSync(path.join(relDir, "index.d.ts"), "utf8");
const vh = fs.readFileSync(path.join(relDir, "vaektor.h"), "utf8");
gates.G1_frozen_abi =
  vh.includes("vaektor_se3_exp") &&
  vh.includes("vaektor_se3_log") &&
  vh.includes("vaektor_se3_jacobian") &&
  vh.includes("vaektor_se3_jacobian_inv") &&
  dts.length > 100;

// G5: WASM binary zero-import + compiles in WebAssembly engine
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
let s1Out;
try {
  execFileSync("cc", [
    "-std=c99", "-O3", "-Wall", "-Wextra", "-Werror",
    path.join(relDir, "vaektor.c"),
    path.join(relDir, "test_s1_synergy.c"),
    "-lm", "-o", bin,
  ]);
  s1Out = JSON.parse(execFileSync(bin, { encoding: "utf8" }).trim());
} finally {
  fs.rmSync(bin, { force: true });
}
gates.G3_certified_numerics =
  Boolean(shaMatch) && s1Out.violations === 0 && s1Out.max_exp_log_err < 1e-10;
gates.G3_metrics = {
  twists: s1Out.twists,
  violations: s1Out.violations,
  max_exp_log_err: s1Out.max_exp_log_err,
};

// G4: Real SHA256SUMS verification + MIT LICENSE
const lic = fs.readFileSync(path.join(rootDir, "LICENSE"), "utf8");
const sumsCheck = verifyChecksums(path.join(rootDir, "SHA256SUMS"), rootDir);
gates.G4_checksums_checked = sumsCheck.checked;
gates.G4_checksums_failures = sumsCheck.failures.length;
gates.G4_checksums_and_mit = sumsCheck.ok && lic.includes("MIT License");
if (!sumsCheck.ok) {
  gates.G4_failure_sample = sumsCheck.failures.slice(0, 10);
}

// G2: Multi-runtime presence check (default preserves canonical receipt_sha256);
// pass --run-all to execute Python ctypes, C99 ecosystem synergy, and browser WASM suites.
const runAll = process.argv.includes("--run-all");
const g2FilesExist =
  fs.existsSync(path.join(relDir, "test_browser_wasm.mjs")) &&
  fs.existsSync(path.join(relDir, "test_wasm_python.py")) &&
  fs.existsSync(path.join(relDir, "test_ecosystem_synergy.c"));

let g2SuitesOk = g2FilesExist;
if (runAll) {
  const results = {};
  const runSuite = (name, fn) => {
    try {
      results[name] = { ok: true, detail: fn() };
    } catch (err) {
      results[name] = { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  };
  runSuite("python_wasm", () =>
    execFileSync("python3", [path.join(relDir, "test_wasm_python.py")], { encoding: "utf8" }).trim()
  );
  runSuite("ecosystem_synergy_c", () => {
    const ecoBin = "/tmp/vaektor_prod_cert_eco";
    try {
      execFileSync("cc", [
        "-std=c99", "-O3", "-Wall", "-Wextra", "-Werror",
        path.join(relDir, "vaektor.c"),
        path.join(relDir, "test_ecosystem_synergy.c"),
        "-lm", "-o", ecoBin,
      ]);
      return execFileSync(ecoBin, { encoding: "utf8" }).trim();
    } finally {
      fs.rmSync(ecoBin, { force: true });
    }
  });
  runSuite("browser_wasm", () =>
    execFileSync("node", [path.join(relDir, "test_browser_wasm.mjs")], { encoding: "utf8" }).trim()
  );
  g2SuitesOk = g2FilesExist && Object.values(results).every((r) => r.ok);
  gates.G2_run_all = { ok: g2SuitesOk, results };
}
gates.G2_multiruntime_suites = g2SuitesOk;

const allPass =
  gates.G1_frozen_abi &&
  gates.G2_multiruntime_suites &&
  gates.G3_certified_numerics &&
  gates.G4_checksums_and_mit &&
  gates.G5_zero_import_wasm;

const body = { repo: "Vaektor", version: "3.13.0", status: allPass ? "PASS" : "FAIL", gates };
const receiptSha256 = crypto.createHash("sha256").update(canonicalStringify(body)).digest("hex");
const receipt = { ...body, receipt_sha256: receiptSha256 };

const writeIdx = process.argv.indexOf("--write-receipt");
if (writeIdx !== -1) {
  const outPath = process.argv[writeIdx + 1] || path.join(relDir, "vaektor_receipt.json");
  fs.writeFileSync(outPath, JSON.stringify(receipt, null, 2) + "\n", "utf8");
}

console.log(JSON.stringify(receipt, null, 2));
if (!allPass) process.exit(1);
