# VÆKTOR v0.9 — reentrant native/WASM differential validation

Date: 2026-11-21. Status: Experimental.

## Completed
- Built identical `vaektor_reentrant.c` native binaries with Clang and GCC (`-O2 -std=c99 -Wall -Wextra -Werror`).
- Ran 30,000 deterministic differential cases per native compiler against `vaektor-reentrant.wasm`, including small/near-pi rotations, variable translations, invalid nonunit quaternions, NaN and Infinity corpus entries.
- Ran same 30,000 cases on Clang AddressSanitizer + UndefinedBehaviorSanitizer build.
- Re-ran 100,000-case reentrant regression against legacy v0.7.
- All three differential runs: 0 status mismatches; 0 value mismatches at relative tolerance 2e-5; max observed relative discrepancy 4.933e-9.
- Reentrant regression: PASS, 100,000 cases, 3 independent output slots.

## Caveats
- Native runner uses scanf-based textual input; nonfinite tokens may be handled differently by C runtimes, so this is not a comprehensive bit-pattern fuzzing campaign.
- WASM memory pointers must be valid in-bounds offsets; C/WASM exports cannot guarantee bounds safety for arbitrary host-provided pointers.
- No real browser execution, SIMD evaluation, multithreaded shared-memory stress, or original historical WASM audit yet.
- Numerical tolerances and results apply to the tested corpus, not every possible input.

## Next
1. Harden JS wrapper with pointer/bounds and memory growth handling, then browser smoke test.
2. Run bit-pattern fuzzing of the core with sanitizers and libFuzzer.
3. Benchmark equivalent batched workloads across native and WASM.
4. Integrate SE(3), world coordinates and precision policy into one stable SDK.
