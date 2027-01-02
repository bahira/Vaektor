# VÆKTOR — Caveats Analysis, Top 10 & Top 25 Must-Have Roadmap (`v3.13.0`)

Measured on Linux x86-64 (Node 22, GCC 13.3, Clang 18.1.3 + `wasm-ld` 18.1.3, `N = 16 384`).
Frozen 6-function FP64 ABI (`release/vaektor.h`) preserved verbatim; zero external WASM imports (`release/vaektor.wasm`: `11 054 B`, `0` imports, `SHA256SUMS` `301/301 OK`).

## Measured BEFORE / AFTER (`v3.11.0` → `v3.12.0` Core ABI Baseline, preserved in `v3.13.0`)

| Metric | BEFORE (`v3.11.0` baseline on this VM) | AFTER (`v3.12.0` / `v3.13.0`, frozen `11 054 B`) | Delta |
| :--- | ---: | ---: | ---: |
| `validate_bench.cjs` `wasmExp` | `145.38 ns` | **`73.62 ns`** | **1.97× faster** |
| `validate_bench.cjs` `wasmLog` | `204.82 ns` | **`132.74 ns`** | **1.54× faster** |
| `validate_bench.cjs` `jsExp` | `103.94 ns` | **`94.05 ns`** | **1.11× faster** |
| `validate_bench.cjs` `jsLog` | `185.21 ns` | **`167.65 ns`** | **1.10× faster** |
| `validate_bench.cjs` `endToEndExpNs` | `155.59 ns` | **`82.67 ns`** | **1.88× faster** |
| `validate_bench.cjs` `endToEndLogNs` | `211.40 ns` | **`143.71 ns`** | **1.47× faster** |
| `fair_bench.cjs` 31-run `wasmExp` (incl. copies) | `161.44 ns` | **`87.52 ns`** | **1.84× faster** (beats JS `100.16 ns`) |
| `fair_bench.cjs` 31-run `wasmLog` (incl. copies) | `214.81 ns` | **`145.98 ns`** | **1.47× faster** (beats JS `175.25 ns`) |
| JS vs WASM `maxExp` | `2.567e-15` | **`1.110e-16`** | **23× tighter** |
| JS vs WASM `maxLog` | `3.944e-13` | **`1.665e-16`** | **2,368× tighter** |
| JS vs WASM `maxJac` | `1.601e-14` | **`1.268e-15`** | **12.6× tighter** |
| JS vs WASM `maxJacInv` | `4.297e-14` | **`1.263e-15`** | **34× tighter** |
| `vaektor.wasm` size / imports | `8 798 B` / `0` | `11 054 B` / **`0`** | Still freestanding 0-import |
| `SHA256SUMS` check | `15 FAILED` | **`0 FAILED` (`301/301 OK`)** | Real G4 crypto check |

---

## Top 10 Critical Caveats & Mitigations

| # | Caveat (Source) | Severity | Status | Fix / Honest Limit |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `SHA256SUMS` had 15 failing files; Gate G4 only called `fs.existsSync` (`release/verify_production_cert.mjs:49`) | **Critical** | **DONE** | Real SHA-256 verification of every line + regenerated `SHA256SUMS` (0 failures) |
| 2 | Stale `vaektor-3.11.0.tgz` shipped `"license": "UNLICENSED"` & lacked `test_jacobian.mjs` | **Critical** | **DONE** | Removed stale `.tgz` and orphan `release/vaektor_zig.wasm`; bumped `release/package.json` to `3.13.0` (`MIT`) |
| 3 | Division-heavy Taylor loops in `release/standalone_math.c` (17×2 `sin`/`cos`, 48 `atan`) | **High** | **DONE** | Zero-division Cody-Waite + degree-17/16 Horner `sin`/`cos` & 3-region degree-23 `atan2` (`2.39×` exp, `1.87×` log) |
| 4 | `release/vaektor.c` lacked extreme-scale quaternion prescaling and canonical $\theta = \pi$ sign parity with JS | **High** | **DONE** | Prescaling by `max(|q_i|)` + canonical sign rule in `vaektor.c` and `docs/vaektor-se3.js` |
| 5 | `cuda/vaektor_se3_cuda.cu` lacked $\theta = \pi$ handling, 6×6 Jacobian, and S2 pruning despite README claims | **High** | **DONE** *(GPU run `unverified`)* | Unit-quaternion SE(3) + `vaektor_s1_cert.h` + `k_se3_jacobian_check` + `k_s2_page_lb` + `PATH` fix; CI `cuda-compile.yml` updated to CUDA `13.0.3` + `sm_120`/`sm_121`/`compute_121` |
| 6 | `.github/workflows/bench.yml:27` captured empty stdout from `examples/certified-se3-argmax.mjs` | **Medium** | **DONE** | Added CLI JSON runner printing clustered/uniform S2 stats and `misses` |
| 7 | `vaektor_s1_cert.h` was only used as a test oracle, not in `vaektor.c`; `kf_s1_inv_j_coef_*` untested | **Medium** | **DONE** | `#include "vaektor_s1_cert.h"` in `vaektor.c` + `cuda/vaektor_se3_cuda.cu`; `inv_j_coef` verified in `test_s1_synergy.c` |
| 8 | Lossy SuperSPEAR fast slots (`~1e-3`) unsafe for FP64 contract | **Medium** | **DONE** | Kept FP64 core strictly exact; isolated opt-in FP32 CSE fast header in `release/vaektor_fast_f32.h` (`< 1e-4` on `|θ| ≤ 1`) |
| 9 | `S2` branch-and-bound slows down on unstructured uniform clouds (`0%` pruned) | **Medium** | **DONE** | Added `XPv4-ADAPTIVE` `< 12.5%` probe fallback in both `examples/certified-se3-argmax.mjs` and `release/vaektor_s2_bnb.h` |
| 10 | Huge-angle trig reduction (`|θ| >> 2π`), C batch overlap safety, and JS `staged` allocation | **Low–Medium (measured)** | **OPEN / DEFERRED (`v3.14.0`)** | Frozen `v3.13.0` `release/vaektor.wasm` (`11 054 B`) kept untouched to preserve cross-repo/test `11 054 B` pins. Measured on current build: `vaektor_se3_exp_batch(buf, buf+1, 2)` gives `max_err=2.055e+00`, `vaektor_se3_log_batch(buf, buf+2, 2)` gives `max_err=2.313e+00` (`log_batch(buf+1, buf, 2)` gives `8.882e-16`); Cody-Waite vs V8 JS gives `θ=1e6`: `2.776e-17`, `θ=1e9`: `2.678e-08`, `θ=1e12`: `1.488e-06`, `θ=1e16`: `3.155e-01`, `θ=1e20`: `rc=0` with `q0=-2.106e+30` (`(long long)fn` overflow). JS `release/index.cjs` intentionally keeps `staged` for atomic error semantics (disjoint or overlapping). Full 3-phase `uintptr_t` overlap + `|θ| > 1e6` / Payne-Hanek deferred to next WASM binary revision. |

---

## Top 25 Must-Have Checklist

| # | Item | Status | Artifact / Evidence |
| :--- | :--- | :--- | :--- |
| 1 | Frozen 6-function FP64 ABI (`vaektor.h`) | **DONE** | `G1_frozen_abi: true` |
| 2 | Zero-import freestanding `wasm32` rebuild | **DONE** | `release/vaektor.wasm` (`11 054 B`, `0` imports) |
| 3 | Real `SHA256SUMS` verification in Gate G4 | **DONE** | `release/verify_production_cert.mjs` (`301/301 OK`) |
| 4 | Remove stale `UNLICENSED` `.tgz` & orphan `vaektor_zig.wasm` | **DONE** | Deleted from repo |
| 5 | Zero-division FP64 Horner `sin`/`cos`/`atan2` in WASM | **DONE** | `release/standalone_math.c` |
| 6 | Double-angle single `sin`/`cos` in `exp` + trig-free `D` in `log` | **DONE** | `vaektor.c`, `vaektor_noalloc.cjs`, `docs/vaektor-se3.js` |
| 7 | Cancellation-free half-angle `D` in `jacobian_inv` | **DONE** | `vaektor.c`, `vaektor_noalloc.cjs` |
| 8 | Extreme-scale quaternion prescaling (`1e-300`, `1e300`) in C & JS | **DONE** | `release/native_test.c` |
| 9 | Canonical $\theta = \pi$ sign parity (`q` == `-q`) in C & JS | **DONE** | `release/native_test.c` |
| 10 | `kernel-forge` S1 header wired directly into `vaektor.c` | **DONE** | `#include "vaektor_s1_cert.h"` |
| 11 | Full `kf_s1_inv_j_coef_*` verification in `test_s1_synergy.c` | **DONE** | `50 000` twists, `0` violations |
| 12 | Opt-in FP32 CSE fast header (SuperSPEAR UC5) | **DONE** | `release/vaektor_fast_f32.h` |
| 13 | Header-only C99 `S2` B&B + `XPv4-ADAPTIVE` fallback | **DONE** | `release/vaektor_s2_bnb.h` |
| 14 | JS `S2` adaptive mode + CLI JSON stdout for `bench.yml` | **DONE** | `examples/certified-se3-argmax.mjs` |
| 15 | `XL v2.0.0` pinned receipt + `v2.6.1` forward-compat CI check | **DONE** | `xl/vaektor_se3_batch.xl`, `.github/workflows/ci.yml` (`xl-v2-facts`) |
| 16 | CUDA unit-quaternion SE(3) + 6×6 Jacobian + S2 B&B + `sm_121` CI target | **DONE** *(GPU `unverified`)* | `cuda/vaektor_se3_cuda.cu`, `cuda/dgx_spark_bench.sh`, `.github/workflows/cuda-compile.yml` (`nvidia/cuda:13.0.3-devel-ubuntu24.04`) |
| 17 | Browser bridge `quatToTwist` shortest-arc sign fix | **DONE** | `docs/vaektor-se3.js` |
| 18 | ASan/UBSan CI coverage for ecosystem synergy tests | **DONE** | `.github/workflows/ci.yml` |
| 19 | Signed receipt (`receipt_sha256`), `G2 --run-all`, & `xeno-audit-cli --ground-claims` | **DONE** | `release/vaektor_receipt.json` (`cb2eb843...`), `release/claims.json`, `release/verify_production_cert.mjs --run-all`, `ground-claims.yml` |
| 20 | Reusable `community.yml` (no `pull_request_target`) + `SECURITY.md` | **DONE** | `.github/workflows/community.yml`, `SECURITY.md` |
| 21 | `CHANGELOG.md` + 20-Site Observatory + `XL v2.0.0 / v2.1.0` docs | **DONE** | `CHANGELOG.md`, `README.md`, `docs/index.html` |
| 22 | `docs/vaektor.wasm` byte-identical parity with `release/vaektor.wasm` | **DONE** | `md5sum` verified (`a65a17cd6bb294f26d0994bc1353bc97`) |
| 23 | External registry publishing (npm OIDC / PyPI) & GitHub Release | **DEFERRED / NOT CONFIGURED** | Both `package.json` and `release/package.json` set `"private": true`; `.github/workflows/release.yml` publishes tag-triggered GitHub Releases only (no npm OIDC `--provenance` publish job configured yet). No PyPI package exists (`release/test_wasm_python.py` uses stdlib `ctypes`). |
| 24 | Real GB10 `sm_121` CUDA execution receipt | **DEFERRED (`unverified`)** | CI workflow now compiles `sm_120`/`sm_121`/`compute_121` on CUDA `13.0.3`; physical DGX Spark GB10 hardware execution remains `unverified`. |
| 25 | Payne-Hanek arbitrary-angle trig reduction (`|θ| > 1e6`) & C99 batch overlap | **PARTIAL / DEFERRED** | Companion `0`-import SIMD128 WASMs shipped (`vaektor-xl-simd.wasm` `2 879 B`, `vaektor-craft-xl.wasm` `4 086 B`, `vaektor-physics-xl.wasm` `2 946 B` up to **`14.20×`**); full Payne-Hanek and C99 overlap fix deferred to next binary revision so frozen `11 054 B` `release/vaektor.wasm` stays untouched. |

---

## Resolved in `v3.13.0` — Top 200 Inédits, Motion Lab & MCP `64/18/11` ([`docs/TOP200_INEDITS.md`](TOP200_INEDITS.md))

| Area | Status | Evidence |
| :--- | :--- | :--- |
| `17/17 docs/*.html` hardening & XSS | **DONE** | `auditCraftHtml` **`100/100`** (`0` defects, `0` warnings) across all 17 HTML pages (incl. `docs/motion-lab.html`); `reduced-motion`, `visibilitychange`/`pagehide`/`pageshow`, `100dvh`/`viewport-fit=cover`, `webglcontextlost`/`restored`; `escapeHtml`+`safeCssColor` & `replaceChildren` (`0` `.innerHTML` in `docs/raw-webgl2-arena.mjs`) |
| GPU & GLB resource cleanup (`dispose()`) | **DONE** | Idempotent `createPostFX(...).dispose()`, `createGL2WithFallback` Canvas2D swap, `createTimerQueryPool.dispose()` in `docs/vaektor-gl2.mjs`; `readAccessor`/`parseGLB` bounds guards + idempotent `createGLBCharacter.dispose()` in `docs/vaektor-glb.mjs` |
| Companion SIMD128 WASMs (`0` imports) | **DONE** | `docs/vaektor-xl-simd.wasm` (`2,879 B`), `docs/vaektor-craft-xl.wasm` (`4,086 B`: **`2.09×`** wave, **`7.72×`** Chladni), & `docs/vaektor-physics-xl.wasm` (`2,946 B`: **`7.68×`** Verlet, **`14.20×`** particle field, `maxErr=0.00e+0`) + parallel WGSL `@workgroup_size(64)` |
| Clean-room 51-joint human motion & BVH codec | **DONE** | `engine/human-motion.mjs`, `engine/bvh-codec.mjs`, `docs/motion-lab.html` (Raw WebGL2 + Canvas2D fallback, 6 presets, ZMP convex hull, `51↔20` RigMesh-3D X-mirror retarget; zero `Ajian-AC02` likeness, zero `Motions/*`, zero `.npz` weights) |
| `50/50` browser mirrors, `12` exporters, `9` blueprints & `64/18/11` MCP | **DONE** | `39` top-level `docs/engine/*.mjs` + `11` `docs/engine/img-to-vaektor/*.mjs` (`0` diffs vs `engine/`); `12` exporters (incl. `'bvh'`); `9` blueprints; `15` showcase labs (`ARCADE_CATALOG === 10` frozen); **`64` MCP tools, `18` resources, `11` prompts** (`mcp/vaektor-mcp.mjs`, `mcp/setup.mjs`) |
| Security policy, `G2 --run-all`, `xl-v2-facts` `v2.6.1`, & `cuda-compile` `sm_121` | **DONE** *(GPU / npm / PyPI noted)* | `SECURITY.md`, `release/verify_production_cert.mjs --run-all`, `.github/workflows/ci.yml` (`xl-v2-facts`: `v2.0.0` receipt + `v2.6.1` compat), `.github/workflows/cuda-compile.yml` (CUDA `13.0.3` + `sm_120`/`sm_121`/`compute_121`) |
| Live Playwright mobile/desktop QA, npm/PyPI OIDC, & GB10 CUDA execution | **DEFERRED / UNVERIFIED** | `MH-098`/`MH-100`/`NH-100` tracked post-push; physical `DGX Spark GB10 sm_121` execution remains `unverified`; npm/PyPI publishing remains deferred (`"private": true`, no OIDC job / no PyPI package). |
