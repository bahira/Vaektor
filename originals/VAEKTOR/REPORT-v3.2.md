# VÆKTOR v3.2 — Reproducible WASM Float64 (host math)
2026-11-21

## Verified
- Clang 17 successfully compiled the original C99 SE(3) kernel to WebAssembly Float64.
- 16,384 EXP and LOG transforms match JS noalloc outputs exactly in this runtime (max absolute difference: 0 EXP, 0 LOG).
- WASM imports four JavaScript host math functions: hypot, cos, sin, atan2. **Not a standalone WASM libm build.**
- Build script: `bash build.sh` (requires clang 17, wasm-ld, Node 22).

## Median benchmarks (15 repetitions, 25 warmups; nanoseconds per transform)
| Operation | JS noalloc | WASM F64 host math |
|---|---:|---:|
| EXP | 98.48 | 102.69 |
| LOG | 198.32 | 241.22 |

One measured input-copy pass: 3.97 ns/transform; output-copy pass: 23.44 ns/transform. These are exploratory individual copy timings, not robust medians or integrated end-to-end timings.

## Limits and next
- Benchmark WASM calls include imported JS math overhead; not equivalent to native standalone libm.
- Include true end-to-end copy + compute timing, native C99 under identical harness, multiple distributions and machines.
- Harden against non-finite inputs, near-pi and small-angle edge cases.
- Run with `bash build.sh`; check `results.json`.
