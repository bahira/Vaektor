# VÆKTOR v0.7 — Differential test checkpoint

- Native C99 compiled with Clang and GCC (`-O3 -std=c99 -Wall -Wextra -Werror`).
- 20,000 deterministic test cases per compiler, SE(3) Exp/Log, random axes, near-zero and near-pi angles, invalid nonunit quaternions.
- WASM vs Clang: zero status mismatches, zero value mismatches at 2e-5 * max(1, abs(reference)); maximum absolute difference 5.000000058e-8, maximum scaled difference 4.925542947e-9.
- WASM vs GCC: identical metrics.
- Test harness explicitly resets the shared output buffer before each operation; otherwise error cases preserve different prior outputs and produce false mismatches. This is a known API design weakness; reentrant caller-owned buffers are the next P0.
- This is parity of the newly compiled portable kernel, NOT the missing legacy WASM.
- Browser compatibility, SIMD, floating-origin WASM and 6x6 SE(3) Jacobian remain open.
