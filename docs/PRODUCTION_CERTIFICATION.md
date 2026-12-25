# VÆKTOR Production Certification Criteria (`#12`)

This document defines the five machine-verifiable gates required to drop the `EXPERIMENTAL` label and certify a `VÆKTOR` release for production use. Checked automatically by [`release/verify_production_cert.mjs`](../release/verify_production_cert.mjs) in CI.

| Gate | Requirement | Verifier |
| :--- | :--- | :--- |
| **G1. Frozen ABI** | `release/index.d.ts`, `release/vaektor.h`, and `release/index.mjs` export the canonical `se3_exp` / `se3_log` / `jacobian` contract unchanged. | `verify_production_cert.mjs` + `test_contract.mjs` |
| **G2. Multi-Runtime Coverage** | Verified across Node.js (22/24), non-Node Python (`ctypes` + WASM binary inspection), headless browser Chromium (`WebAssembly.instantiate`), and native C99 with **ASan + UBSan**. | `ci.yml` (`js`, `native`, `native-sanitizers`, `browser-wasm`) |
| **G3. Certified Numerics** | `50,000` twists verified against `kernel-forge` S1 Bernstein header (`release/vaektor_s1_cert.h`, SHA-256 embedded), `0` violations, `max_exp_log_err < 1e-10`. | `release/test_s1_synergy.c` |
| **G4. Reproducibility & Integrity** | `SHA256SUMS` present and release tarball verifiable via `npm pack --dry-run` + reproducible `build.sh` WASM rebuild. | `release.yml` + `wasm` job |
| **G5. Zero-Import Provenance** | `release/vaektor.wasm` has **`0` external WebAssembly imports** and repository carries permissive `MIT` `LICENSE`. | `verify_production_cert.mjs` |
