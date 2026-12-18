# SPEAR-Lie32 progress checkpoint — 2026-11-21

## Newly completed
- [x] 100,000 independent double-precision reference checks for SO(3) Jacobian and inverse used by SE(3), including scales up to 1e6.
- [x] Clang and GCC strict compilation and execution; 0 failures.
- [x] Relative error maxima: J 2.773e-7, inverse 2.601e-7, round-trip 4.442e-7.

## Still open
- [ ] Original WASM binary recovery, exports and C99/WASM parity.
- [ ] Full 6x6 SE(3) Jacobian.
- [ ] Long-run integrator stability and precision under world-scale coordinates.
- [ ] Release-grade performance and CI.

Evidence: `test_se3_reference_stress.c`, `se3_stress_clang.txt`, `se3_stress_gcc.txt`, `P1-SE3-independent-reference-report.md`.
