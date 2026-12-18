# SPEAR-Lie32 — Public API checkpoint
Date: 2026-11-21

## Implemented
- `spear_lie32.h`: C99 header-only entrypoint; aliases for vec3, quaternion, status; `spear_exp_fast`, `spear_log_fast`, `spear_exp`, `spear_log`, `spear_exp_reference`, `spear_log_reference`.
- `public_api_tests.c`: deterministic 100,000-sample comparison against reference, plus status/output-preservation assertions.

## Actual execution
Commands: `clang -O3 -std=c99 -Wall -Wextra -Werror public_api_tests.c -lm`; identical with `gcc`.
Clang: PASS n=100000 max_quat_L1=2.98023224e-07 max_log_L1=9.53674316e-07
GCC: PASS n=100000 max_quat_L1=2.98023224e-07 max_log_L1=9.53674316e-07

## Caveats
- This is a header-only API facade over existing experimental implementation, not a stable shared-library ABI.
- Input sampling uses XY-plane axes and angles within [0,pi], not uniform SO(3); broader axis and near-pi testing remains desirable.
- WASM source/binary not available locally; parity and export checks remain blocked.
- Existing fast kernels are unchanged; public wrappers are not independently benchmarked.
