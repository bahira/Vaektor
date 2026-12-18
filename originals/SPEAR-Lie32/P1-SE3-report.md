# SPEAR-Lie32 — SE(3) experimental checkpoint
Date: 2026-11-21

Implemented header-only `spear_lie32_se3.h`: SO(3) left Jacobian applied to vectors, inverse applied to vectors, and SE(3) Exp/Log pose conversion using polynomial SO(3) kernels. Output remains untouched on validation failure. **Not** a complete 6×6 SE(3) Jacobian.

Reproduction: `clang -O3 -march=native -std=c99 -Wall -Wextra -Werror test_se3_3d.c -lm -o test && ./test`; repeat with gcc.

100000 seeded randomized 3D inputs including tiny angles and near-pi cases. Both compilers returned exit code 0:
- max J^-1(J(v)) vector Euclidean error: 5.62309094e-07
- max SE3 translation roundtrip vector error: 8.45041685e-07
- max SE3 rotation-vector roundtrip error: 8.19428389e-07
- invalid NaN input rejected, output unchanged.

Caveats: tests are randomized not exhaustive; float32 boundary tolerance and large translations need further stress; no independent double-precision SE3 reference comparison yet; WASM parity still outstanding. Experimental only.
