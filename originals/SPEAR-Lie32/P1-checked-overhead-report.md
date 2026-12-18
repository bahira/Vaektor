# SPEAR-Lie32 — Checked API overhead (2026-11-21)

## Reproduction

`clang` and `gcc` each compiled `bench_checked_overhead.c` with `-O3 -march=native -std=c99 -Wall -Wextra -Werror -fno-math-errno -ffp-contract=fast`, linked against `libm`. Each mode processes 4096 entries over 200 repetitions (819,200 operations). Indices are rotated each repetition; each mode accumulates a checksum. All checked operations returned OK.

| mode | Clang ns/op | GCC ns/op |
|---|---:|---:|
| fast_exp | 2.6090 | 4.7219 |
| checked_exp | 19.1830 | 21.8619 |
| fast_log | 2.2585 | 5.8859 |
| checked_log | 20.0545 | 20.7262 |

Clang checked/fast ratio: Exp 7.35x, Log 8.88x. GCC checked/fast ratio: Exp 4.63x, Log 3.52x.

## Interpretation and limitations

- `checked` currently invokes double-precision trigonometric reference math. These measurements therefore quantify **validation + different algorithm**, not validation overhead alone.
- Native source and output files are included. A single measurement per compiler was taken; do not treat these values as statistical estimates.
- This test is not the 100,000-vector C99/WASM parity test. Original WASM payload is still unavailable locally.
- `fast_log` inputs are approximate unit quaternions produced by `fast_exp`; `checked_log` tolerates norm error up to 1e-5.
- Checksum accumulation helps avoid dead-code elimination but full anti-DCE audit requires assembly review.

## Next

Create a `validated-polynomial` path using the same fast kernel after checking inputs, benchmark against `fast` and `reference-checked` on identical inputs, repeat 30 times, then audit WASM payload.
