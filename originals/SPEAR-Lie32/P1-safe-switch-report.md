# SPEAR-Lie32 — Safe precision switching

## Implemented
- `spear_world_entity_advance_safe`: copy-then-commit updates; rejects invalid input, invalid precision mode, and non-finite resulting world coordinates without changing entity bytes.
- `spear_world_entity_switch`: switches FAST/PRECISE by capturing world position into the new origin, with no discontinuity at double-coordinate resolution.
- Switching PRECISE -> FAST discards residual sub-float precision for future updates; switching frequently can lose accuracy.

## Verification
- 100,000 deterministic steps with 101 FAST -> PRECISE -> FAST switches, verifying equal world coordinates at each switch.
- Invalid delta, threshold, mode, non-finite state, and null pointer checks.
- Byte-for-byte unchanged state after errors.
- clang and gcc: `-O3 -std=c99 -Wall -Wextra -Werror`, both PASS.

## Limitations
- Not a proof of correctness; no sanitizers or WASM parity test in this checkpoint.
- Existing legacy `spear_world_entity_advance` remains non-transactional; engine integrations should use the new safe entrypoint.
- World position conversion at extreme magnitudes remains subject to double precision limits.
