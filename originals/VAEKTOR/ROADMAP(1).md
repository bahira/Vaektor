# VÆKTOR — Audit and execution roadmap (2026-11-21)

## Existing evidence
- Native C99 SO(3)/SE(3), validated kernels, boundary fixes and fuzz harnesses in historical SPEAR-Lie32 project.
- Floating origin: fast, compensated, selective, transactional safe switching. These are NOT integrated into current WASM build.
- Current v0.6 freestanding WASM: SO(3)/SE(3) exp/log and shared seven-float output buffer; transactional SE(3) errors.
- Original historical WASM binary unavailable; original parity cannot be claimed.

## Priority sequence and acceptance gates
1. **P0 Native/WASM differential parity — DONE (v0.7 test harness).** Shared deterministic corpus, 20k each Clang/GCC, status identical, numerical tolerance 2e-5 max(1, |expected|); include invalid inputs and near-pi cases. Do not confuse transactional buffer history with parity: reset per test.
2. **P0 Contract hardening — NEXT.** Add explicit versioned, reentrant ABI with caller-owned output, no shared global state. Test unchanged output on errors and null pointers. Preserve old API for compatibility.
3. **P0 Cross-platform tests.** Test browser engines and real WASM runtime(s), ASan/UBSan native, reproducible CI and corpus fixtures. Verify numeric tolerances across compiler flags.
4. **P1 Engine features.** Port SO(3)/SE(3) Jacobians, optional compensated floating-origin, safe mode switching to WASM, with parity tests.
5. **P1 Performance.** Comparable batched native/WASM throughput, JS boundary overhead, warm-up, median/p95 across repeats; investigate SIMD only when workloads justify it.
6. **P1 Packaging.** Unified public API, C/C++/JS examples, typed JS/TS wrapper, reproducible build, semantic version, license decision, docs and changelog.
7. **P2 Advanced math.** Complete 6x6 SE(3) Jacobian, property-based and adversarial near-singularity tests.
8. **P0 External blocker.** Audit original legacy WASM when its exact binary is supplied; never equate newly compiled WASM with original.

## Release criteria
No production claim until ABI contract, tests, browsers, numerical accuracy, build reproducibility, and original WASM provenance are documented. Current status: EXPERIMENTAL.

## v0.8 checkpoint (2026-11-21)
- [x] Caller-owned reentrant WASM SE(3) API (`_into` functions)
- [x] Transactional outputs and 100k differential cases vs v0.7
- [ ] Native/WASM differential suite for all exposed operations and edge cases
- [ ] Browser and SIMD benchmarks; fuzzing and coverage on v0.8 ABI
