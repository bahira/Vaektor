# VÆKTOR v2.4 — mathematical machine-time benchmark

Node v22.16.0, linux x64; 16384 transformations, 11 timed rounds, median.

| Operation | JS ns/transform | WASM ns/transform | WASM speedup |
|---|---:|---:|---:|
| EXP | 39.71 | 17.37 | 2.29x |
| LOG | 141.34 | 23.1 | 6.12x |

Absolute output differences: EXP 5.96e-08, LOG 2.98e-08.

Each individual fixed-size transform is O(1), N transforms O(N), output storage O(N). The benchmark excludes input/output allocations in timed loops, but WASM linear-memory copies remain included. JS computes using float64 intermediates; WASM may use float32; numerical semantics are not strictly identical. These are elapsed wall-clock times, not CPU cycles. Results depend on CPU, JIT, batch size and inputs; do not extrapolate to single-call workloads. No real Three.js test or public release performed.

Reproduce: `npm run bench:math`; regression: `npm test`.
