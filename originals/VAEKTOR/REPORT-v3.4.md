# VÆKTOR v3.4 — Reproducible checkpoint

- `bash build.sh` builds WASM Float64 and validates 16,384 transforms.
- Numerical JS/WASM agreement: max absolute differences 0 for EXP and LOG on this dataset.
- `node fair_bench.cjs`: 31 median runs, alternating order, 40 warmups.
- JS EXP 89.14 ns/op; WASM EXP 103.79 ns/op.
- JS LOG 193.78 ns/op; WASM LOG 227.39 ns/op.

**Important limits:** WASM still imports `sin`, `cos`, `hypot`, `atan2` from JavaScript. This is NOT standalone WASM. WASM timings include memory copies; JS timings work directly on preallocated typed arrays, so this is NOT a fully fair comparison. Native C99 comparison and edge-case validation remain outstanding. No unsupported claims of completion.
