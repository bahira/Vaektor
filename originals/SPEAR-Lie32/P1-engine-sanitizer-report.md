# SPEAR-Lie32 — Engine API and sanitizer checkpoint

Date: 2026-11-21

## Delivered
- `spear_lie32_engine.h`: engine-facing safe default for init, move, precision switch and checked position read.
- `test_engine_fuzz.c`: deterministic 300,000-operation adversarial test, reproducible seed.
- Strict C99 Clang and GCC builds with `-Wall -Wextra -Werror -fsanitize=address,undefined -fno-omit-frame-pointer`.

## Results (both compilers)
- PASS: 300,000 operations
- 151,162 successful moves
- 127,285 rejected operations, all preserving entity bytes
- 21,553 valid precision-switch operations, preserving world position at double precision
- 0 sanitizer findings in these runs

## Limits
- This is deterministic randomized testing, not coverage-guided libFuzzer fuzzing or formal proof.
- The low-level unchecked headers remain available; use `spear_lie32_engine.h` for engine integration.
- Original WASM binary has not been audited.
- Full SE(3) 6x6 Jacobian, multi-platform CI and full integration testing remain pending.
