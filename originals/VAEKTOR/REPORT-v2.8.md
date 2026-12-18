# VÆKTOR v2.8 — float64 comparison baseline

2026-11-21. Local Linux x64, C99 `-O3`, Node.js. Input binary contains 16,384 deterministic float64 twists shared between C and JS. Both implement SE(3) EXP and LOG with quaternion wxyz and 11 measured passes after 30 warmups. Time is wall clock, not cycles. The C implementation uses preallocated buffers; the independent JS reference allocates intermediate arrays, so this is NOT an allocation-matched performance comparison.

| n | C EXP ns | C LOG ns | JS EXP ns | JS LOG ns |
|---:|---:|---:|---:|---:|
| 1 | 55.64 | 63.73 | 2709.55 | 2503.64 |
| 16 | 60.03 | 111.14 | 1486.33 | 1104.95 |
| 256 | 59.01 | 112.59 | 960.73 | 1105.20 |
| 4096 | 59.47 | 118.92 | 219.74 | 345.25 |
| 16384 | 60.64 | 117.86 | 198.72 | 300.83 |

For 16384 samples: maximum absolute C vs JS EXP error 2.22e-16, LOG error 4.16e-15. This checks agreement between two implementations, not correctness against an external high-precision oracle. For tiny batches the timing resolution is insufficient for strong conclusions.

WASM comparison: NOT AVAILABLE at matched float64 precision. Historical WASM uses Float32 buffers. No fair three-way ranking is claimed.

Next: implement allocation-free JS float64 batch, validate against same binary inputs, rebuild WASM from identical C source using float64, and run repeated interleaved randomized-order benchmarks.

Reproduce: `cc -O3 -std=c99 -Wall -Wextra -Werror -Iinclude src/vaektor.c bench_equal.c -lm -o bench_equal && python generate.py 16384 inputs.bin && ./bench_equal inputs.bin 16384 && node bench_equal.js inputs.bin 16384`.
