# SPEAR-Lie32 — Long-horizon stability experiment
Date: 2026-11-21

## Method
Compiled `test_long_horizon.c` with Clang and GCC using `-O3 -std=c99 -Wall -Wextra -Werror -ffp-contract=fast`. Ran 100,000 deterministic steps at dt=0.001, fixed angular velocity (0.13,-0.21,0.07) rad/s and translation velocity scaled by 1, 1e3, 1e6, 1e9. Compared repeated float32 quaternion composition and position accumulation to a double-precision reference. Optional float32 quaternion renormalization every 32 steps.

## Clang, scale 1
- No renormalization: final quaternion norm drift 0.000849080228; position error 0.0507447114; relative position error 0.00064480416.
- Renormalization every 32 steps: final quaternion norm drift 8.15572176e-09; max interim drift 9.71083021e-07; position error 0.00215925286; relative position error 2.74372479e-05.

## Limits
- This is a test of repeated quaternion composition and vector rotation using the SPEAR exponential increment; it is NOT a complete physical integrator or an end-to-end SE(3) Lie integration test.
- Only one deterministic angular trajectory and four velocity scales were examined. Renormalization is a mitigation, not a universal guarantee.
- Translation errors scale with world coordinates. Large-world games should consider floating origins and double-precision world positions.
- Full output logs `long_clang.txt`, `long_gcc.txt` include all cases.
- Original WASM audit and parity remain pending.
