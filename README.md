<div align="center">

<img src="media/logos/vaektor-logo.png" alt="VAEKTOR" width="240"/>

# VÆKTOR v3.11.0

**Float64 SE(3) `exp` / `log` / 6×6 Left Jacobian (JS, C99, Freestanding WASM) + `S2` Certified Pose Search**

[![CI](https://github.com/bahira/Vaektor/actions/workflows/ci.yml/badge.svg)](https://github.com/bahira/Vaektor/actions/workflows/ci.yml)
[![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-Interactive%203D%20Lab-1f6feb?logo=github)](https://bahira.github.io/Vaektor/)
[![Examples](https://img.shields.io/badge/examples-20%2F20%20PASS-3fb950.svg)](#s2-vaektor-omega--examples)
[![License](https://img.shields.io/badge/license-AGPL--3.0%20%7C%20Commercial-1f6feb.svg)](LICENSE-COMMERCIAL.md)

**[Interactive 3D SE(3) Lab](https://bahira.github.io/Vaektor/)** · **[Release v3.11.0](https://github.com/bahira/Vaektor/releases/tag/v3.11.0)** · **[Commercial License](LICENSE-COMMERCIAL.md)** · **[CODEX.md](CODEX.md)** · **[AUDIT.md](AUDIT.md)**

</div>

![VAEKTOR character animation](media/vaektor-character.gif)

```mermaid
flowchart LR
  Twist["Twist [rho, phi] (6x f64)"] --> Exp["vaektor exp / Rodrigues"]
  Exp --> Pose["Pose [qw, qx, qy, qz, t] (7x f64)"]
  Pose --> Log["vaektor log + 6x6 Jacobian"]
  Pose --> S2["S2 VAEKTOR-OMEGA<br/>AABB + S^3 Cone (96.9% pruned)"]
```

## Quick Start

```bash
cd release && npm test && npm run benchmark && node validate_bench.cjs
cc -std=c99 -O2 -Wall -Wextra -Werror vaektor.c native_test.c -lm -o /tmp/vaektor_native && /tmp/vaektor_native
cd .. && node --test "examples/*.test.mjs"   # 20/20 PASS
```

## Measured Benchmarks (`release/fair-results.json`, `N = 16 384`, 31 runs)

| Operation | JS Preallocated | Freestanding WASM (incl. copies) |
| :--- | ---: | ---: |
| `SE(3) exp` | **`54.40 ns`** | `103.09 ns` |
| `SE(3) log` | **`105.14 ns`** | `141.26 ns` |

## `S2` `VAEKTOR-OMEGA` & Examples (`20/20` PASS)

| Example | Measured Result |
| :--- | :--- |
| **[`examples/certified-se3-argmax.mjs`](examples/certified-se3-argmax.mjs) (`S2`)** | Clustered `1 024` poses: **`32/1 024` `log()` calls (`96.9%` saved, `31/32` pages pruned, 0 misses)**; Uniform `1 024`: `1 024/1 024` (`0.0%` saved, exact) |
| **[`examples/pose-codec.mjs`](examples/pose-codec.mjs)** | SE(3) twist delta codec: **`7×` smaller**, `0.0042°` max error |
| **[`examples/quaternion-filter.mjs`](examples/quaternion-filter.mjs)** | Geodesic $S^3$ filter: **`9.01° → 1.87°` RMS** |
| **[`examples/ik-elbow.mjs`](examples/ik-elbow.mjs)** | Two-link IK composing `VAEKTOR exp` + recovered `SPEAR` elbow kernel |

Small-angle scalar polynomials are certified via exact rational Bernstein hulls in **[`bahira/kernel-forge` (`S1`)](https://github.com/bahira/kernel-forge)**.

## Honest Limits

- **Dual License:** Open-source under **GNU AGPL-3.0-only** ([`LICENSE`](LICENSE)); proprietary, closed-source, OEM, or SaaS deployment without AGPLv3 copyleft obligations requires a **Commercial License** ([`LICENSE-COMMERCIAL.md`](LICENSE-COMMERCIAL.md)).
- At exact $\theta = \pi$, `q` and `-q` are pose-equivalent; JS and C may return opposite signs.
- `S2` yields no speedup on unstructured uniform pose clouds (`0.0%` pruned), matching brute force exactly.
- WASM benchmark timings include JS↔WASM memory copies (not boundary-equivalent to preallocated JS arrays).

## Dual Licensing (`AGPL-3.0-only` / Commercial)

| Option | Use Case | Terms |
| :--- | :--- | :--- |
| **Open Source (`AGPL-3.0-only`)** | Academic research, evaluation, AGPLv3-compatible open-source | Free under full GNU AGPLv3 (incl. §13 network disclosure) — see [`LICENSE`](LICENSE) |
| **Commercial License** | Closed-source products, robotics/SLAM firmware, AR/VR, game engines, proprietary SaaS | Express Audit `€99` · Startup `$499/yr` · Growth `$2,490/yr` · Enterprise/Big Tech custom from `$9,900/yr` — see [`LICENSE-COMMERCIAL.md`](LICENSE-COMMERCIAL.md) |

Contact: **`romain@levier-ia.fr`** · Portal: **[ko-fi.com/bahira](https://ko-fi.com/bahira)**

## XENO 13-Site Ecosystem Observatory

| Repository | Layer | Live GitHub Pages |
| :--- | :--- | :--- |
| **[`bahira/bahira.github.io`](https://github.com/bahira/bahira.github.io)** | Central Hub (`M1`–`M10` & `S1`–`S10` + Fanfare) | **[bahira.github.io](https://bahira.github.io/)** |
| **[`bahira/xeno`](https://github.com/bahira/xeno)** | Lossless `BF16`, `XENO-PTE`, `XENO-LAZARUS`, `XPv4-ADAPTIVE`, CUDA | **[bahira.github.io/xeno](https://bahira.github.io/xeno/)** |
| **[`bahira/xeno-lang`](https://github.com/bahira/xeno-lang)** | `XL` v1.6.0 compiler (C99 / AVX-512 `vpternlogd` / CUDA `lop3` / WGSL) | **[bahira.github.io/xeno-lang](https://bahira.github.io/xeno-lang/)** |
| **[`bahira/xeno-osfs`](https://github.com/bahira/xeno-osfs)** | Transparent compressed VFS (`LD_PRELOAD` / Win32 IAT) & `XVM` | **[bahira.github.io/xeno-osfs](https://bahira.github.io/xeno-osfs/)** |
| **[`bahira/SpearVM`](https://github.com/bahira/SpearVM)** | CPU SIMD math, `SPUR-TERNLOG` W^X JIT (`299.38 GG/s`), `SPUR-KAN` | **[bahira.github.io/SpearVM](https://bahira.github.io/SpearVM/)** |
| **[`bahira/xeno-browser`](https://github.com/bahira/xeno-browser)** | Auto-hybrid browser, `PDF-SHIELD`, `GSUB-SHIELD`, `XMVP`, `H264-CNN` | **[bahira.github.io/xeno-browser](https://bahira.github.io/xeno-browser/)** |
| **[`bahira/kernel-forge`](https://github.com/bahira/kernel-forge)** | Exact Bernstein minimax proofs, `KILO-PDF`, `S1 VAEKTOR-CERTIFIED` | **[bahira.github.io/kernel-forge](https://bahira.github.io/kernel-forge/)** |
| **[`bahira/xeno-kernel`](https://github.com/bahira/xeno-kernel)** | Bare-metal UEFI x86-64 microkernel (QEMU/OVMF CI boot) + `XENO-BARE-BRAIN` (`B11`+`B12`) | **[bahira.github.io/xeno-kernel](https://bahira.github.io/xeno-kernel/)** |
| **[`bahira/Vaektor`](https://github.com/bahira/Vaektor)** | SE(3) `exp`/`log`/6×6 Jacobian (JS/C99/WASM) + `S2` branch-and-bound | **[bahira.github.io/Vaektor](https://bahira.github.io/Vaektor/)** |
| **[`bahira/omega-inference`](https://github.com/bahira/omega-inference)** | Exact integer decision certificates + `S3` super-page router | **[bahira.github.io/omega-inference](https://bahira.github.io/omega-inference/)** |
| **[`bahira/xeno-jepa`](https://github.com/bahira/xeno-jepa)** | BF16 JEPA + `S4` block-SO(3) Lie transport + `S5` certified rollouts | **[bahira.github.io/xeno-jepa](https://bahira.github.io/xeno-jepa/)** |
| **[`bahira/xeno-video`](https://github.com/bahira/xeno-video)** | Lossless screen-capture codec + `S6` CRC32C GF(2) tile self-healing | **[bahira.github.io/xeno-video](https://bahira.github.io/xeno-video/)** |
| **[`bahira/xeno-db`](https://github.com/bahira/xeno-db)** | Compressed columnar OLAP + `S7` certified exact `TOP-K` + `S8 PLATO-DB` + CRC32C | **[bahira.github.io/xeno-db](https://bahira.github.io/xeno-db/)** |

## DGX Spark CUDA (`SE(3)` FP64 on `GB10 sm_121`)

Zero-dependency CUDA C++17 FP64 `SE(3)` `exp` + `log` + Left-Jacobian round-trip kernel (`cuda/vaektor_se3_cuda.cu`, `1M` transforms, verifying `max_err < 1e-11`, orthogonality `< 1e-13`, `det_err < 1e-13`):

```bash
git pull && bash cuda/dgx_spark_bench.sh
```

CI compiles with real `nvcc` (`nvidia/cuda:12.4.0-devel-ubuntu22.04`) across `sm_80`, `sm_90`, and PTX `compute_90` (`.github/workflows/cuda-compile.yml`).

