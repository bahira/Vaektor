# VÆKTOR XL v2.0.0 Kernel

This directory holds the FP64 batch SE(3) small-angle coefficients kernel compiled with **Xeno-lang (`xeno-lang`) tag `v2.0.0`** (commit `4383739f4d89049dc11a9441af6585091b5c62df`).

## Files

- `vaektor_se3_batch.xl`:
  - Preserves the exported signature `vaektor_xl_se3_coeffs_f64(theta: f64[256], out_b: f64[256], out_c: f64[256], out_d: f64[256]) -> void` (`xl_vaektor_xl_se3_coeffs_f64` in C99).
  - Enforces transitive **`@no_alloc`** and **`@no_io`** capability annotations across the exported kernel, its shared Taylor helpers (`se3_b_poly_f64`, `se3_c_poly_f64`, `se3_d_poly_f64`), and all `@prop` predicates.
  - Adds 6 `@prop` scalar predicates over `|theta| <= 0.5` rad (`prop_se3_finite_and_bounds`, `prop_se3_even_symmetry`, `prop_se3_b_accuracy`, `prop_se3_c_accuracy`, `prop_se3_d_accuracy`, `prop_se3_lie_identity`).
- `vaektor_se3_batch.facts.json`:
  - Real `xlc.facts.v1` SHA-256 signed receipt emitted by `xlc.py` v2.0.0 (`receipt_sha256: 17c555e566a464b7b64c9896a7a6741bad8d7c5e92e53cdcf825f11796992736`).
  - Summary: `total_functions: 12`, `exported_functions: 1`, `prop_functions: 6`, `zero_alloc_exports: 1`, `zero_io_exports: 1`, `pure_exports: 1`, `vectorized_loops: 0`, `scalar_loops: 1` (`not_vectorizable_body`).

- `xeno-lang-v2-propcheck-windows.patch`:
  - Minimal patch for upstream `xeno-lang` `v2.0.0` `xlc_core/propcheck.py` releasing the `ctypes.CDLL` handle via `_ctypes.FreeLibrary` in a `finally:` block on Windows (`os.name == "nt"`) before `TemporaryDirectory.__exit__`.
  - Apply with `git -C <xeno-lang-v2> apply <repo>/xl/xeno-lang-v2-propcheck-windows.patch` so `xlc.py --check-props` exits `0` cleanly on Windows (`6/6 passed, runs=500, seed=20261228`, signed `xlc.propcheck.v1` SHA-256 `c912ef0a30e61536b19dff4de54f2776bed5f95093482060340ad3fe7c60dc4f`).
- **CI gate (`xl-v2-facts`)**: `.github/workflows/ci.yml` shallow-clones `bahira/xeno-lang` tag `v2.0.0` on Linux, recompiles `xl/vaektor_se3_batch.xl` with `--facts` + `gcc -std=c99 -O2 -Wall -Wextra -Werror`, runs `--check-props --prop-runs 500 --prop-seed 20261228`, and asserts `receipt_sha256` parity against `xl/vaektor_se3_batch.facts.json`.

## Usage

Generate C99 + signed facts receipt (keep emitted files outside the repo tree if compiling binaries):

```bash
python <xeno-lang-v2>/xlc.py xl/vaektor_se3_batch.xl --target c \
  -o /tmp/vaektor_xl.c \
  --facts xl/vaektor_se3_batch.facts.json
```

Compile emitted C99 with strict warnings:

```bash
gcc -std=c99 -O2 -c -Wall -Wextra -Werror \
  -I<xeno-lang-v2>/runtime /tmp/vaektor_xl.c -o /tmp/vaektor_xl.o
```

Run deterministic `@prop` checks + counterexample shrinking:

```bash
python <xeno-lang-v2>/xlc.py xl/vaektor_se3_batch.xl \
  --check-props --prop-runs 500 --prop-seed 20261228 \
  --prop-json /tmp/vaektor_xl.propcheck.json
```

> **Windows note (upstream `xeno-lang` `v2.0.0`):** Unpatched `xlc_core/propcheck.py` leaves the `ctypes.CDLL` handle loaded when `TemporaryDirectory.__exit__` removes `libprops.so`, raising `PermissionError [WinError 5]` / `NotADirectoryError [WinError 267]` on Windows cleanup after compilation succeeds. Linux/macOS run `--check-props` directly; on Windows, apply `xl/xeno-lang-v2-propcheck-windows.patch` to your local `xeno-lang` `v2.0.0` checkout first.

---

## Companion Multi-Target XL Kernels (0-Import WASM32 SIMD128 + WGSL)

None of the companion builds touch frozen `release/vaektor.wasm`, `SHA256SUMS`, or `xl/vaektor_se3_batch.*`:

| Source | WASM Companion (`docs/`) | Imports | Exports | `xlc.facts.v1` SHA-256 | WGSL Mirror (`@workgroup_size(64)`) |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `vaektor_swarm_f32.xl` | `vaektor-xl-simd.wasm` (`2,879 B`) | `0` | `xl_se3_exp_pack32_f32`, `xl_se3_small_angle_soa_f32` | `1dfefe29...` | `docs/vaektor-swarm-f32.wgsl` |
| `vaektor_holostack.xl` | `vaektor-xl-holostack.wasm` (`6,494 B`) | `0` | `xl_holostack_{pbr_maps_u32,tomo_scan_f32,tomo_smooth_v_f32,voxel_fill_u32,voxel_cull6_u32}` | `5f8dcaf3...` | `docs/vaektor-holostack.wgsl` |
| `vaektor_chrono_sim.xl` | `vaektor-chrono-xl.wasm` (`2,827 B`) | `0` | `xl_chrono_step_swarm_f32`, `xl_chrono_step_debris_f32` | `7dbc49cb...` | `docs/vaektor-chrono-xl.wgsl` |
| **`vaektor_craft_sim.xl`** | **`vaektor-craft-xl.wasm` (`4,086 B`)** | **`0`** | `xl_wave_step_f32`, `xl_chladni_step_f32` | `aee78445...` (`xlc 2.2.0`) | `docs/vaektor-craft-xl.wgsl` |
| **`vaektor_physics_xl.xl`** | **`vaektor-physics-xl.wasm` (`2,946 B`)** | **`0`** | `xl_verlet_step_f32`, `xl_particle_field_f32` | `635d9179...` (`xlc 2.2.0`) | `docs/vaektor-physics-xl.wgsl` (`11,712 B`) |

### Measured Benchmarks (`npm run bench:kernels`, median 5 rounds, Node v22.23.5 linux-x64)

| Kernel | Input | WASM SIMD128 | JS Ref | Speedup | Max Error |
| :--- | :--- | ---: | ---: | ---: | ---: |
| `vaektor_craft_sim.xl` · `xl_wave_step_f32` | `64×64` grid | `0.0124 ms` | `0.0260 ms` | **`2.09×`** | `1.19e-7` |
| `vaektor_craft_sim.xl` · `xl_chladni_step_f32` | `4,096` grains | `0.0377 ms` | `0.2912 ms` | **`7.72×`** | `5.96e-8` |
| `vaektor_physics_xl.xl` · `xl_verlet_step_f32` | `4,096` bodies | `0.0089 ms` | `0.0681 ms` | **`7.68×`** | `0.00e+0` |
| `vaektor_physics_xl.xl` · `xl_particle_field_f32` | `4,096` particles | `0.0124 ms` | `0.1757 ms` | **`14.20×`** | `0.00e+0` |

### Build, Benchmark & Audit Commands

```bash
npm run build:xl:chrono   # bash xl/build_chrono_xl.sh
npm run build:xl:craft    # bash xl/build_craft_xl.sh
npm run build:xl:physics  # bash xl/build_physics_xl.sh
npm run bench:kernels     # node scripts/bench-kernels.mjs [--json]
npm run audit:html        # node scripts/audit-docs-html.mjs [--json]
```
