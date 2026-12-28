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
