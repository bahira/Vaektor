# SPEAR-Lie32 — Checked API property test
Date: 2026-11-21

## Reproduction
`clang -O2 -std=c99 -Wall -Wextra -Werror checked_property_tests.c -lm -o checked_props && ./checked_props`

Repeat with GCC. Source uses deterministic xorshift32 PRNG seed 0x9e3779b9.

## Results
Both Clang and GCC passed:
- 100,000 randomized base vector checks against independent double-precision squared norm/domain predicate.
- 74,434 out-of-domain rejects in 100,000 scaled vector checks.
- 100,000 accepted unit quaternion checks and 100,000 rejected nonunit quaternion checks.
- Six nonfinite vector/quaternion checks (NaN, +Infinity, -Infinity).
- FLT_MAX overflow-resistance and zero-vector checks.

## Limitations
This tests only the checked validation API, not polynomial accuracy or C99/WASM parity. The PRNG is deterministic but not cryptographic. Thresholds and boundary rounding policy require a separate specification. Fast-math flags can change IEEE NaN handling and are deliberately excluded from this validation build.
