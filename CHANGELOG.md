# Changelog

## v3.12.0 (2026-12-26)

### Added (2026-12-28 — Algebraic Jewels & Demo Integration)
- **`engine/exact-numerics.mjs`** (+ verbatim mirror `docs/engine/exact-numerics.mjs`): zero-dependency Kulisch92 FP64 `BigInt` superaccumulator (`kulischSum`, `kulischDot`, 0 ULP), Ogita-Rump-Oishi compensated `Sum2`/`Dot2`, anti-cancellation `welfordStats`, Freivalds zero-trust verifiers over `F_{2^61-1}` (`matvec`, `matmul`, `conv1d`, `linear_system`), `O(N log N)` Mahler / Fuglede-Kadison circulant FFT log-determinant, and pure-JS FIPS 180-4 SHA-256 compute receipts.
- **`engine/valuation-filter.mjs`** (+ verbatim mirror `docs/engine/valuation-filter.mjs`): 0-multiplication IEEE-754 monotonic bit-order & dyadic exponent valuation-window RBF/Gaussian pre-filters (mathematically guaranteed 0 false negatives, including `tau = 1` IEEE-754 epsilon boundary) and 64-bit `BITBUCKET` Dual-Bound index with Phase-3 MSD entropy auto-tuner.
- **Upgraded `engine/se3-mitm.mjs`** (+ verbatim mirror `docs/engine/se3-mitm.mjs`): exact `SO(3)` operator-norm bound (`rotOpDiff = 2 sin(theta/2)`), `greedyClusterPoses` for unsorted pose libraries, zero-alloc flat `Float64Array` `createMitmIndex` with incumbent-primed B&B and entropy auto-tuner fallback, plus optional 0-import `loadSe3MitmWasm` loader.
- **Upgraded core solvers**: `solveCholesky`, `svdMaxSpectralNorm`, and 1-step compensated iterative refinement in `engine/linalg.mjs`; Cholesky fast-path + optional `verifyReceipt` in `engine/pose-graph.mjs`; compensated centroid/cross-covariance in `engine/registration.mjs` (`1e7` offset robust); compensated symmetric covariance in `engine/manifold-stats.mjs`; `s2EntropyCertificate` & `certifiedNearestPoseAuto` in `engine/s2-search.mjs`.
- **Interactive lab & Hub integration**: published `docs/se3-mitm-demo.html` (+ `docs/assets/demo-se3-mitm.png`) as a zero-CDN 3-tab browser lab (`SE(3) Z₂ MITM`, `Kulisch92 / Freivalds / Mahler`, `0-Mul Valuation RBF`), expanded `docs/index.html` Showcase to 9 live demos & 21-Site Ecosystem Observatory, and expanded `docs/engine/` mirror parity to `13/13`.
- **MCP Server (`35 → 39` tools, `12 → 13` resources, `7` prompts)**: enhanced `vaektor_se3_mitm_search`, added `vaektor_exact_numerics`, `vaektor_freivalds_verify`, `vaektor_valuation_rbf_filter`, `vaektor_se3_mitm_benchmark`, and resource `vaektor://algebraic-jewels`; verified `81/81` tests, `509` fuzz cases (`0` failures), and `mcp:doctor` PASS.

### Fixed & Hardened
- **`SHA256SUMS` & Gate G4**: regenerated all `release/` checksums (eliminating 15 stale mismatches) and upgraded `release/verify_production_cert.mjs` Gate G4 from `fs.existsSync` to real SHA-256 verification of every listed file.
- **Packaging & License Hygiene**: removed stale `vaektor-3.11.0.tgz` (contained legacy `UNLICENSED` metadata) and orphan `release/vaektor_zig.wasm`; bumped `release/package.json` to `3.12.0` (`MIT`) and added all headers and verification suites to `"files"`.
- **Benchmark CI (`bench.yml`)**: added CLI JSON stdout entrypoint to `examples/certified-se3-argmax.mjs` so `s2_argmax_stdout` is populated instead of empty.
- **Numeric Parity (`vaektor.c` / `vaektor_noalloc.cjs` / `docs/vaektor-se3.js`)**:
  - Extreme-scale quaternion prescaling (`1e-300`, `1.0`, `1e300`) and canonical half-turn sign at $\theta = \pi$ (`q` vs `-q`) added to `vaektor.c` and `docs/vaektor-se3.js` (matching `vaektor_noalloc.cjs`).
  - Double-angle single `sin`/`cos` in `exp` and zero-trig `D = (1 - 0.5 * scale * w) / s` in `log`.
  - Cancellation-free half-angle `D` in `vaektor_se3_jacobian_inv` / `jacobianInvInto`.
  - Fixed shortest-arc sign flip in `docs/vaektor-se3.js` `quatToTwist`.
- **CUDA (`cuda/vaektor_se3_cuda.cu` & `cuda/dgx_spark_bench.sh`)**: switched to unit-quaternion SE(3) safe at $\theta = \pi$, wired `release/vaektor_s1_cert.h`, implemented real 6×6 left Jacobian inverse check and S2 AABB + $S^3$ cone pruning kernel, and prepended `/usr/local/cuda/bin` to `PATH`.

### Added
- **Zero-division FP64 WASM math (`release/standalone_math.c`)**: Cody-Waite `PI/2` range reduction + degree-17/16 Horner `sin`/`cos` and 3-region degree-23 Horner `atan2` (0 imports, rebuilt with Clang + `wasm-ld` and synced to `docs/vaektor.wasm`).
  - Measured `validate_bench.cjs` (N=16,384, `11 054 B` 0-import WASM): `wasmExp` `145.38 → 73.62 ns` (**1.97×**), `wasmLog` `204.82 → 132.74 ns` (**1.54×**), `maxExp` `2.57e-15 → 1.11e-16`, `maxLog` `3.94e-13 → 1.67e-16`.
- **`kernel-forge` S1 integration**: `#include "vaektor_s1_cert.h"` in `release/vaektor.c` and `cuda/vaektor_se3_cuda.cu`; added `kf_s1_inv_j_coef_*` checks to `release/test_s1_synergy.c`.
- **Opt-in FP32 CSE fast header**: `release/vaektor_fast_f32.h` (SuperSPEAR UC5 adaptation, clearly isolated from FP64 ABI).
- **C99 S2 B&B + `XPv4-ADAPTIVE`**: `release/vaektor_s2_bnb.h` (zero heap allocation, `< 12.5%` probe guard) + JS `adaptive` mode in `examples/certified-se3-argmax.mjs`.
- **Ecosystem tests & XL kernel**: `release/test_ecosystem_synergy.c` (added to `ci.yml` native + ASan/UBSan jobs) and `xl/vaektor_se3_batch.xl` (`XL v1.8.0`).
- **Signed Receipts & CI Workflows**: canonical `receipt_sha256` emission (`--write-receipt`), `release/vaektor_receipt.json`, `release/claims.json`, `.github/workflows/community.yml`, `.github/workflows/ground-claims.yml`.
- **Docs**: `docs/CAVEATS_AND_ROADMAP.md` (Top 10 caveats & Top 25 must-haves), updated `README.md`, `release/README.md`, `examples/README.md`, and `docs/index.html` (20-Site Observatory, `XL v1.8.0`).

## v3.11.0 (2026-12-18)
- Initial audited FP64 SE(3) `exp` / `log` / 6×6 left Jacobian release (JS, C99, zero-import freestanding WASM) with `originals/` archive, `CODEX.md`, `AUDIT.md`, examples, and interactive 3D Lab.
