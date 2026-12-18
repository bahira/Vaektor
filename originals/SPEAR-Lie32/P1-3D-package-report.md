# SPEAR-Lie32 — 3D random-axis validation and C99 package

2026-11-21. Built and executed 100,000 seeded random axis-angle tests, including near-zero and near-pi angles, with Clang and GCC, `-O3 -std=c99 -Wall -Wextra -Werror`.

Both compilers: N=100000, rejects=0, failed=0. Maximum quaternion Exp distance to double reference: 2.32077623e-7; Log vector difference: 8.61694354e-7; Exp(Log(q)) quaternion distance: 4.85490595e-7; quaternion norm error: 1.92006024e-7. Quaternion distance minimizes over q and -q. These are empirical maximum errors, not proven bounds.

Package `SPEAR-Lie32-v0.1-experimental.zip` includes five C99 headers, a working example, a deterministic 100k-case test, Makefile and README. Built and tested with Clang and GCC.

Open: original WASM module and 100k C/WASM parity; statistically robust benchmark with assembly anti-DCE verification; formal bounds; complete SE(3) API; multi-platform testing.
