# SPEAR-Lie32 — Validated-fast P1
Date : 2026-11-21

100 000 random input equivalence tests: Clang and GCC PASS, exact equality with polynomial kernel. Invalid inputs and output preservation PASS.

| Compiler | Exp fast | Exp validated | Exp reference | Log fast | Log validated | Log reference |
|---|---:|---:|---:|---:|---:|---:|
| clang | 2.636 | 3.527 | 20.520 | 2.196 | 4.223 | 20.486 |
| gcc | 3.455 | 4.842 | 20.897 | 5.866 | 6.929 | 19.957 |

All timings ns/op, 30 independent runs, 131072 operations per mode per run.
Caveats: input distributions restricted to valid angles below 2.9 radians; checksum protects observable output but does not establish complete anti-DCE or benchmark fairness. Checked reference uses transcendental double precision. No original WASM parity test was executed.
GCC initially failed -Werror due to potentially uninitialized outputs in benchmark; benchmark corrected to initialize outputs before use.

Files: spear_lie32_validated_fast.h, test_validated_fast.c, bench_validated_fast.c, run_validated_benchmark.py, P1-validated-fast-benchmarks.json.
