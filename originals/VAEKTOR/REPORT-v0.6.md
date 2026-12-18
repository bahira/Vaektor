# VÆKTOR WASM v0.6 — transactional SE(3)

## Implemented
- Public SE(3) Exp/Log wrappers snapshot seven output slots and restore all seven on any nonzero status.
- C99 strict GCC/Clang warning fixes (unused arguments, static visibility).
- Standalone wasm32 build (Clang `-O3 -nostdlib`), no imports.

## Measured tests
- `node test_wasm_se3.js`: 100,000/100,000 successful SE(3) round trips; maximum relative translation error 5.183273304608279e-7; quaternion component difference 4.927673419305804e-7.
- `node test_transactional_v06.js`: 6/6 invalid input cases rejected with unchanged seven-slot output buffer.
- Clang/GCC `-O3 -std=c99 -Wall -Wextra -Werror -c`: pass.
- WASM module: 3662 bytes.

## Remaining
- Full differential native/WASM parity with a shared corpus; browser cross-engine testing; WASM SIMD benchmarks; SE(3) 6x6 Jacobian; original legacy WASM audit (original binary unavailable).
- Shared output buffer remains non-reentrant and not thread-safe. No formal proof or production certification.
