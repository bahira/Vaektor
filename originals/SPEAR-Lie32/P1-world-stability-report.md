# SPEAR-Lie32 — World stability / renormalization (2026-11-21)

Status: **experimental, tests passed** on Clang and GCC with `-O3 -std=c99 -Wall -Wextra -Werror`.

## Deliverables
- `spear_lie32_world.h`: configurable quaternion renormalization and double-origin/float-local position.
- `test_world_stability.c`: 100,000 steps per scenario, invalid-input assertions.
- `world_clang.txt`, `world_gcc.txt`: actual logs.

## Quaternion norm drift, 100,000 steps
| Policy | Renormalizations | Final drift | Peak drift |
|---|---:|---:|---:|
| None | 0 | 8.49080228e-4 | 8.49196578e-4 |
| Every 32 | 3125 | 3.18616953e-8 | 1.02919398e-6 |
| Every 256 | 390 | 1.36397618e-6 | 6.62415659e-6 |
| Adaptive n² tolerance 1e-5 | 170 | 2.19956399e-6 | 4.98561372e-6 |

## Floating origin, 100,000 increments of 0.01
| Initial position | Absolute float error | Double-origin + local float error | Rebases |
|---|---:|---:|---:|
| 1e3 | 0.976584852 | 0.0198587775 | 31 |
| 1e6 | 999.999978 | 0.0198587775 | 31 |
| 1e9 | 999.999046 | 0.0207901001 | 31 |

## Caveats
- This is a synthetic constant-angular-velocity / constant-position-increment test, not a physics-engine certification.
- `spear_world_advance` assumes the position struct is valid and its origin is finite. The rebase threshold must be positive and finite.
- Local float accumulation still causes ~0.02 absolute error; consider compensated accumulation or higher-precision position state for strict accuracy.
- The adaptive policy compares squared norm against its threshold; threshold is **not** direct norm error.
- WASM parity remains unverified. No performance claims are made for these helpers.

## Reproduce
```
clang -O3 -std=c99 -Wall -Wextra -Werror test_world_stability.c -lm -o world_clang && ./world_clang
gcc -O3 -std=c99 -Wall -Wextra -Werror test_world_stability.c -lm -o world_gcc && ./world_gcc
```
