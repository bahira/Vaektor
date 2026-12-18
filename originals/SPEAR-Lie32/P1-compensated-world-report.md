# SPEAR-Lie32 — P1 Compensated Floating Origin
Date: 2026-11-21

## Implemented
- `spear_lie32_world_compensated.h`: floating-origin world position with double-precision residuals for float32 local accumulation, input validation and transactional update on failure.
- `test_world_compensated.c`: three trajectories (constant, oscillatory, deterministic pseudorandom), three rebase thresholds (1, 16, 256), 1,000,000 steps per scenario, and CPU microbenchmark.
- Compiled using Clang and GCC with `-O3 -std=c11 -Wall -Wextra -Werror -march=native`.

## Results (Clang, maximum absolute position error against long-double running reference)
| Trajectory | Threshold | Existing floating origin | Compensated |
|---|---:|---:|---:|
| Constant | 1 | 0.00577247 | 0.000381053 |
| Constant | 16 | 0.169501 | 8.89413e-8 |
| Constant | 256 | 2.39534 | 8.801e-8 |
| Oscillating | 1 | 1.97636e-5 | 4.42902e-6 |
| Oscillating | 16 | 0.000356907 | 3.67872e-7 |
| Oscillating | 256 | 0.0151957 | 9.02219e-8 |
| Random | 1 | 1.49971e-5 | 1.52481e-6 |
| Random | 16 | 0.00020652 | 9.06293e-8 |
| Random | 256 | 0.00228062 | 9.04547e-8 |

Caveat: the residual is stored in double precision, so this is **not** a pure float32 algorithm. Errors near 1e-7 at large global coordinates are influenced by final double reconstruction. Benchmark results are single-run, CPU/environment-specific and should not be treated as stable latency guarantees. More validation is needed for non-finite origins, overflow and different compiler/CPU architectures.

## Next steps
- Repeat benchmarks 30 times with median and p95; compare memory footprint and vectorization.
- Consider maintaining the reference as a high/low pair instead of reconstructing global double when coordinates exceed ~1e9.
- Audit actual WASM binary; C99/WASM parity is still unverified.
