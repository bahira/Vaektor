# SPEAR-Lie32 SO(3)/SE(3) differential testing

Date: 2026-11-21. Experimental, not production ready.

## Verified
- Clang and GCC `-O2 -std=c99 -Wall -Wextra -Werror`: 200,000 deterministic cases PASS per compiler for rotations in [0, pi-0.01].
- Maximum observed componentwise relative error (normalized by 1+abs(reference)): 5.09385454e-06, threshold 1e-05.
- Independent double precision SO(3) left Jacobian comparison; inverse composition, SE(3) Exp/Log translation round-trip, quaternion Exp vs double reference.
- libFuzzer 100,000 runs with AddressSanitizer + UndefinedBehaviorSanitizer: no sanitizer finding. Coverage-guided corpus reached cov=54, ft=54 (fuzzer counters, not percentage coverage).

## Newly detected blocker
- The separate boundary regression `test_so3_se3_boundary_regression.c` currently FAILS deterministically near theta=pi.
- Example p=(0.811815619,-3.03478074,0.0258091912), q=(-1.59610991e-09,0.258408964,-0.966000736,0.00821532123). `spear_se3_exp` succeeds, `spear_se3_log` returns status 3 (OUT_OF_DOMAIN).
- At exactly pi, quaternion sign/rotation-vector axis ambiguity also means the original translation tangent rho need not be recovered identically; compare reconstructed poses instead.
- Do not claim all SE(3) cases pass. Fix boundary validation / canonicalization and add near-pi differential pose equivalence checks.

## Reproduction
```
clang -O2 -std=c99 -Wall -Wextra -Werror test_so3_se3_differential.c -lm -o /tmp/spear_diff && /tmp/spear_diff
clang -O2 -std=c99 -Wall -Wextra -Werror test_so3_se3_boundary_regression.c -lm -o /tmp/spear_boundary && /tmp/spear_boundary
clang -O1 -g -std=c99 -fsanitize=fuzzer,address,undefined fuzz_so3_se3.c -lm -o /tmp/spear_fuzz && /tmp/spear_fuzz -runs=100000 -max_len=48
```
