# SPEAR-Lie32 — SE(3) independent-reference stress test
Date: 2026-11-21. Status: PASS (sampled tests; experimental).

## Method
100,000 deterministic pseudo-random 3D axes and angles, with small angles, angles near pi, and general angles. Translation/vector magnitude scales: 1e-3, 1, 1e3, 1e6. Compare float32 polynomial SO(3) left Jacobian and inverse with independent double-precision trigonometric formulas. Also evaluate J^-1(J(v)). Relative error denominator: Euclidean norm of the input vector. Compile C99 with -O3 -std=c99 -Wall -Wextra -Werror -march=native -ffp-contract=fast.

## Results
Clang: 100000 cases, 0 failures; max relative J 2.7726244e-7; max relative J^-1 2.60055035e-7; max relative roundtrip 4.44235927e-7; max absolute J 0.296490671; max absolute roundtrip 0.515388203.
GCC: identical numeric results for this test.

## Scope and limitations
This tests the SO(3) Jacobians used to map the SE(3) translational component; it does not validate the full SE(3) 6x6 Jacobian, full SE(3) composition, WASM parity, or long-run integration stability. High-magnitude coordinates can yield substantial absolute float32 error even when relative error is low. Reference uses a small-angle Taylor branch to avoid cancellation.

## Reproduce
`clang -O3 -std=c99 -Wall -Wextra -Werror -march=native -ffp-contract=fast test_se3_reference_stress.c -lm -o se3_stress && ./se3_stress`
Repeat with `gcc`.
