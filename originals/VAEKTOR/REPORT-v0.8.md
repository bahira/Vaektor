# VÆKTOR v0.8 — Reentrant WASM API

## Completed
- New `vaektor_reentrant.c`: `vaektor_se3_exp_into` and `vaektor_se3_log_into` accept caller-owned output arrays (7 floats). No global mutable result buffer in this new module.
- Transactional writes: compute to local temporary storage, commit only on success.
- Null-output pointer status 4.
- `vaektor-reentrant.wasm` compiled from standalone C with clang wasm32 target.
- `test_reentrant.js`: 100,000 deterministic random SE(3) test cases, 3 independent output slots, transactional error cases, comparison with legacy v0.7. Zero mismatches in tested corpus.
- Strict C99 native compilation with Clang `-Wall -Wextra -Werror`.
- `vaektor.js` demonstrates an ergonomic JS API with private output slots and copied return values.

## Known limits
- Direct WASM pointer calls require a valid 28-byte writable linear-memory region. The C ABI cannot validate arbitrary WASM pointers; use the JS wrapper or a trusted allocator.
- A single WASM instance is not safe for concurrent execution of overlapping output buffers. Separate instances or disjoint buffers are required; the JS wrapper is synchronous.
- Old v0.7 exports remain in the previous binary only; new v0.8 ABI uses `_into` suffix.
- SO(3) and SE(3) numerical error and edge behavior still need broader independent testing. Browser cross-platform, SIMD, and original historical WASM audit remain outstanding.
