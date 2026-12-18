# VÆKTOR v3.1 — Offline checkpoint
Date: 2026-11-21

## Correctness
20,000 differential numeric tests passed; maximum absolute difference 3.774758283725532e-15.

## Benchmark
Node.js 22.16.0; 16,384 inputs; 30 warmup iterations; 15 measured runs; median elapsed nanoseconds per operation.

| Engine | EXP ns/op | LOG ns/op |
|---|---:|---:|
| JS noalloc | 91.31 | 198.87 |
| JS reference | 217.77 | 312.62 |

Acceleration: EXP 2.38x; LOG 1.57x.

## Limitations
WASM Float64 build and C99/WASM apples-to-apples benchmarks remain pending.
The reference allocates arrays while the optimized implementation writes into preallocated arrays. Benchmark includes JavaScript call and loop overhead; does not compare with Three.js.
Results vary by hardware, JIT, process load, and sample selection.

## Next steps
1. Build freestanding WASM with a reproducible math library/toolchain.
2. Add equivalent C99/WASM input/output batch API and memory transfer accounting.
3. Validate numerical edge cases, near-zero angles, near-pi rotations, NaN and infinity.
4. Add CI and package metadata.
