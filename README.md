<div align="center">

<img src="media/logos/vaektor-logo.png" alt="VAEKTOR" width="240"/>

# VÆKTOR v3.12.0

**Float64 SE(3) `exp` / `log` / 6×6 Left Jacobian (JS, C99, Freestanding Zero-Import WASM) + `S1` Certified + `S2` Adaptive Pose Search**

[![CI](https://github.com/bahira/Vaektor/actions/workflows/ci.yml/badge.svg)](https://github.com/bahira/Vaektor/actions/workflows/ci.yml)
[![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-Interactive%203D%20Lab-1f6feb?logo=github)](https://bahira.github.io/Vaektor/)
[![Examples](https://img.shields.io/badge/examples-21%2F21%20PASS-3fb950.svg)](#s2-vaektor-omega--examples)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**[Son Goku SS4 · Kamehameha 3D Demo](https://bahira.github.io/Vaektor/goku-ss4.html)** · **[Interactive 3D SE(3) Lab](https://bahira.github.io/Vaektor/)** · **[Caveats & Top 25](docs/CAVEATS_AND_ROADMAP.md)** · **[CHANGELOG](CHANGELOG.md)** · **[Commercial Services](LICENSE-COMMERCIAL.md)** · **[CODEX.md](CODEX.md)** · **[AUDIT.md](AUDIT.md)**

</div>

![VAEKTOR character animation](media/vaektor-character.gif)

```mermaid
flowchart LR
  Twist["Twist [rho, phi] (6x f64)"] --> Exp["vaektor exp / S1 Bernstein"]
  Exp --> Pose["Pose [qw, qx, qy, qz, t] (7x f64)"]
  Pose --> Log["vaektor log + 6x6 Jacobian"]
  Pose --> S2["S2 VAEKTOR-OMEGA<br/>AABB + S^3 Cone + XPv4-ADAPTIVE"]
```

## Quick Start

```bash
cd release && npm test && npm run benchmark && node validate_bench.cjs
cc -std=c99 -O3 -Wall -Wextra -Werror vaektor.c native_test.c -lm -o /tmp/vaektor_native && /tmp/vaektor_native
cc -std=c99 -O3 -Wall -Wextra -Werror vaektor.c test_ecosystem_synergy.c -lm -o /tmp/vaektor_eco && /tmp/vaektor_eco
node verify_production_cert.mjs
cd .. && node --test "examples/*.test.mjs"   # 21/21 PASS
```

## Measured Benchmarks (`v3.12.0`, `N = 16 384`, Linux x86-64)

| Metric | JS Preallocated | Freestanding WASM (0-import, `11 054 B`) |
| :--- | ---: | ---: |
| `validate_bench.cjs` `SE(3) exp` (kernel) | `94.05 ns` | **`73.62 ns`** (`1.97×` vs `v3.11.0` `145.38 ns`) |
| `validate_bench.cjs` `SE(3) log` (kernel) | `167.65 ns` | **`132.74 ns`** (`1.54×` vs `v3.11.0` `204.82 ns`) |
| `fair-results.json` `exp` (31-run median, WASM incl. copies) | `100.16 ns` | **`87.52 ns`** (beats JS even with copies) |
| `fair-results.json` `log` (31-run median, WASM incl. copies) | `175.25 ns` | **`145.98 ns`** (beats JS even with copies) |
| JS ↔ WASM max error (`exp` / `log` / `J` / `J⁻¹`) | — | **`1.11e-16` / `1.67e-16` / `1.27e-15` / `1.26e-15`** |

## `S2` `VAEKTOR-OMEGA` & Examples (`21/21` PASS)

| Example | Measured Result |
| :--- | :--- |
| **[`examples/certified-se3-argmax.mjs`](examples/certified-se3-argmax.mjs) (`S2`)** | Clustered `1 024` poses: **`32/1 024` `log()` calls (`96.9%` saved, `31/32` pages pruned, 0 misses)**; Uniform `1 024`: `XPv4-ADAPTIVE` flat fallback, 0 misses |
| **[`examples/pose-codec.mjs`](examples/pose-codec.mjs)** | SE(3) twist delta codec: **`7×` smaller**, `0.0042°` max error |
| **[`examples/quaternion-filter.mjs`](examples/quaternion-filter.mjs)** | Geodesic $S^3$ filter: **`9.01° → 1.87°` RMS** |
| **[`examples/ik-elbow.mjs`](examples/ik-elbow.mjs)** | Two-link IK composing `VAEKTOR exp` + recovered `SPEAR` elbow kernel |

### Ecosystem Synergy Artifacts (`v3.12.0`)
- **`kernel-forge` (`S1`)**: `release/vaektor_s1_cert.h` is `#include`d directly in `release/vaektor.c` and `cuda/vaektor_se3_cuda.cu` (`50 000` twists, `0` violations, incl. `kf_s1_inv_j_coef_*`).
- **`superspear` (`UC5`)**: opt-in FP32 CSE fast header [`release/vaektor_fast_f32.h`](release/vaektor_fast_f32.h) (isolated from FP64 ABI).
- **`omega-inference` / `XPv4-ADAPTIVE`**: header-only C99 [`release/vaektor_s2_bnb.h`](release/vaektor_s2_bnb.h) with `< 12.5%` probe guard and zero heap allocation.
- **`xeno-lang` (`XL v1.8.0`)**: batch FP64 kernel [`xl/vaektor_se3_batch.xl`](xl/vaektor_se3_batch.xl).
- **`xeno-audit-cli`**: signed receipt (`release/vaektor_receipt.json`) + `release/claims.json` + `.github/workflows/ground-claims.yml`.

## Honest Limits

- **License:** Open-source under the **MIT License** ([`LICENSE`](LICENSE)). Optional paid audits and custom engineering are available separately ([`LICENSE-COMMERCIAL.md`](LICENSE-COMMERCIAL.md)).
- At exact $\theta = \pi$, `q` and `-q` are pose-equivalent; both C and JS enforce canonical half-turn sign (`w == 0` -> first nonzero vector component `>= 0`).
- `S2` yields no speedup on unstructured uniform pose clouds (`0.0%` pruned); `XPv4-ADAPTIVE` switches to a straight scan with `0` recall misses.
- `vaektor_fast_f32.h` is lossy FP32 (`< 1e-4` on `|θ| ≤ 1 rad`) and must NOT replace the certified FP64 ABI (`vaektor.h`).
- Cody-Waite trig reduction in `release/standalone_math.c` targets bounded SE(3) angles; Payne-Hanek arbitrary-angle reduction is tracked in [`docs/CAVEATS_AND_ROADMAP.md`](docs/CAVEATS_AND_ROADMAP.md).
- `cuda/vaektor_se3_cuda.cu` GPU execution on DGX Spark GB10 `sm_121` is `unverified` in this non-GPU VM (compiled in `.github/workflows/cuda-compile.yml`).

## Licensing (`MIT`) & Optional Commercial Services

| Option | Use Case | Terms |
| :--- | :--- | :--- |
| **Open Source (`MIT`)** | Research, evaluation, open-source, proprietary, OEM, and SaaS | Free and permissive under the **MIT License** — see [`LICENSE`](LICENSE) |
| **Commercial Services (optional)** | Bespoke kernel integration, audits, and SLA support | Express Audit `€99` or custom agreement — see [`LICENSE-COMMERCIAL.md`](LICENSE-COMMERCIAL.md) |

Contact: **`romain@levier-ia.fr`** · Portal: **[ko-fi.com/bahira](https://ko-fi.com/bahira)**

## XENO 20-Site Ecosystem Observatory

| Repository | Layer | Live GitHub Pages |
| :--- | :--- | :--- |
| **[`bahira/bahira.github.io`](https://github.com/bahira/bahira.github.io)** | Central Hub (14 zero-import `wasm32` modules) | **[bahira.github.io](https://bahira.github.io/)** |
| **[`bahira/xeno`](https://github.com/bahira/xeno)** | Lossless `BF16 v7`, `XNF8`, `XPv4`, `DFlash2`, `SimpleLoop`, CUDA | **[bahira.github.io/xeno](https://bahira.github.io/xeno/)** |
| **[`bahira/xeno-lang`](https://github.com/bahira/xeno-lang)** | `XL` v1.8.0 compiler (C99 / AVX-512 / WASM32 / CUDA / WGSL) | **[bahira.github.io/xeno-lang](https://bahira.github.io/xeno-lang/)** |
| **[`bahira/xeno-osfs`](https://github.com/bahira/xeno-osfs)** | Transparent compressed VFS & `XVM v3/v4/v6 + XVM-CERT` | **[bahira.github.io/xeno-osfs](https://bahira.github.io/xeno-osfs/)** |
| **[`bahira/SpearVM`](https://github.com/bahira/SpearVM)** | CPU SIMD math, `SPUR-TERNLOG` W^X JIT, `SPUR-KAN`, `DFlash2` | **[bahira.github.io/SpearVM](https://bahira.github.io/SpearVM/)** |
| **[`bahira/xeno-browser`](https://github.com/bahira/xeno-browser)** | Auto-hybrid browser, `PDF-SHIELD`, `GSUB-SHIELD`, `XMVP`, `H264-CNN` | **[bahira.github.io/xeno-browser](https://bahira.github.io/xeno-browser/)** |
| **[`bahira/kernel-forge`](https://github.com/bahira/kernel-forge)** | Exact Bernstein minimax proofs, `KILO-PDF`, `S1 VAEKTOR-CERTIFIED` | **[bahira.github.io/kernel-forge](https://bahira.github.io/kernel-forge/)** |
| **[`bahira/xeno-kernel`](https://github.com/bahira/xeno-kernel)** | Bare-metal UEFI x86-64 microkernel + `XENO-BARE-BRAIN` | **[bahira.github.io/xeno-kernel](https://bahira.github.io/xeno-kernel/)** |
| **[`bahira/Vaektor`](https://github.com/bahira/Vaektor)** | SE(3) `exp`/`log`/6×6 Jacobian (JS/C99/WASM/CUDA) + `S2` B&B | **[bahira.github.io/Vaektor](https://bahira.github.io/Vaektor/)** |
| **[`bahira/omega-inference`](https://github.com/bahira/omega-inference)** | Exact integer decision certificates + `OMEGA-LMHEAD` CUDA | **[bahira.github.io/omega-inference](https://bahira.github.io/omega-inference/)** |
| **[`bahira/xeno-jepa`](https://github.com/bahira/xeno-jepa)** | BF16 JEPA + `S4` block-SO(3) Lie transport + `S5` rollouts | **[bahira.github.io/xeno-jepa](https://bahira.github.io/xeno-jepa/)** |
| **[`bahira/xeno-video`](https://github.com/bahira/xeno-video)** | Lossless `.xv v2` + `XVL1` Lazarus SSE4.2 CRC32C self-healing | **[bahira.github.io/xeno-video](https://bahira.github.io/xeno-video/)** |
| **[`bahira/xeno-db`](https://github.com/bahira/xeno-db)** | `S8 PLATO-DB` + `S7` certified exact `TOP-K` + CRC32C | **[bahira.github.io/xeno-db](https://bahira.github.io/xeno-db/)** |
| **[`bahira/superspear`](https://github.com/bahira/superspear)** | Symbolic regression (`143` kernels / `79` fast slots) + PULSE v2 | **[bahira.github.io/superspear](https://bahira.github.io/superspear/)** |
| **[`bahira/experiments`](https://github.com/bahira/experiments)** | Claims index, papers, `P8` Plato MoE | **[bahira.github.io/experiments](https://bahira.github.io/experiments/)** |
| **[`bahira/xeno-showcase`](https://github.com/bahira/xeno-showcase)** | Interactive demos & gallery | **[bahira.github.io/xeno-showcase](https://bahira.github.io/xeno-showcase/)** |
| **[`bahira/xeno-audit-cli`](https://github.com/bahira/xeno-audit-cli)** | Readiness audit & `--ground-claims` receipt verifier | **[bahira.github.io/xeno-audit-cli](https://bahira.github.io/xeno-audit-cli/)** |
| **[`bahira/xeno-arch`](https://github.com/bahira/xeno-arch)** | `XENO-BUCKET-IEEE`, Engine v2.1 CUDA Graphs, `XIB-v4` WASM | **[bahira.github.io/xeno-arch](https://bahira.github.io/xeno-arch/)** |
| **[`bahira/xeno-olap-wasm`](https://github.com/bahira/xeno-olap-wasm)** | Zero-import `wasm32` OLAP over compressed FP32 tiles | **[bahira.github.io/xeno-olap-wasm](https://bahira.github.io/xeno-olap-wasm/)** |
| **[`bahira/xpv4-quantum-d128`](https://github.com/bahira/xpv4-quantum-d128)** | Zero-mat Ising B&B, `THERMO_CERTIFIED(eps)`, CUDA quantum kernel | **[bahira.github.io/xpv4-quantum-d128](https://bahira.github.io/xpv4-quantum-d128/)** |

## DGX Spark CUDA (`SE(3)` FP64 on `GB10 sm_121`)

Zero-dependency CUDA C++17 unit-quaternion FP64 `SE(3)` `exp` + `log` (`kernel-forge` S1 header, $\theta = \pi$ safe) + 6×6 left Jacobian inverse check + `S2` AABB/$S^3$ cone pruning (`cuda/vaektor_se3_cuda.cu`):

```bash
git pull && bash cuda/dgx_spark_bench.sh
```

Full step-by-step runbook & acceptance gates for DGX Spark agents: **[`docs/DGX_SPARK_AGENT_BOOK.md`](docs/DGX_SPARK_AGENT_BOOK.md)**.

CI compiles with real `nvcc` (`nvidia/cuda:12.4.0-devel-ubuntu22.04`) across `sm_80`, `sm_90`, and PTX `compute_90` (`.github/workflows/cuda-compile.yml`).
