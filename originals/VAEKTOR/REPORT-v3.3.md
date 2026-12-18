# VÆKTOR v3.3 — End-to-end WASM benchmark
Date: 2026-11-21

16,384 transformations; exact JS/WASM agreement on this dataset (max EXP=0, LOG=0).

| ns/transform | EXP | LOG |
|---|---:|---:|
| JS noalloc compute | 91.39 | 194.06 |
| WASM compute (host math) | 101.95 | 228.59 |
| WASM including input/output copies | 109.75 | 237.82 |

Median isolated input copy 1.07 ns/transform, output copy 1.22 ns/transform. Median of 31 batches, 25 warmups for new measurements.

Build: `sh build.sh` with Clang 17, wasm-ld and Node 22.

**Caveat:** WASM uses JS host math imports `sin`, `cos`, `atan2`, `hypot`; standalone WASM libm not yet implemented. The native C99 baseline is not included in this three-way benchmark. JS numbers are compute-only while WASM end-to-end includes copying; not an equal boundary comparison. Timing is exploratory and environment-specific.
