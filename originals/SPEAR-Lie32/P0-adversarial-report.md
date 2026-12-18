# SPEAR-Lie32 — P0 adversarial audit (2026-11-21)

## Environment
Clang 17.0.0 and GCC 14.2.0; C99, `-O3 -Wall -Wextra -Werror`.

## Findings
- Original reconstructed numerical suite previously passed its original tolerances. This audit is independent of those reported benchmarks.
- At exactly pi in float32, `Log(Exp(phi))` can select the opposite principal-axis representative and differ by approximately 2pi in vector norm. This is a chart/cut-locus ambiguity, not by itself a physical orientation error.
- Beyond pi, `Exp` clamps squared angle but does not scale the input vector, so output quaternions are not unit length. Observed norms: angle 3.2 -> 1.01859176, 2pi -> 2.00000024, 10 -> 3.18309903.
- Non-finite inputs are silently mapped by `fminf/fmaxf`: phi(NaN)=2 and D(NaN)=1/12 approximately.
- Added `spear_lie32_checked.h` as a **separate optional validation layer**. Original polynomial fast path is unchanged. This header rejects nonfinite vectors, angles outside the principal ball, and nonunit quaternions. It does not fix cut-locus representation ambiguity.
- Checked API tests compile and pass on Clang and GCC with warnings as errors.

## Remaining
- Original full HTML and embedded WASM are only in conversation text, not a verified on-disk source in this runtime; no WASM execution or parity claim is made.
- Statistical benchmark redesign, end-to-end integration, and proof audit remain pending.
- Do not claim production readiness or general SIMD speedup from the present evidence.
