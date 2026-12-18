# SPEAR-Lie32 — selective world precision checkpoint

Added `spear_lie32_world_selective.h`, a header-only C99 API with explicit per-entity `SPEAR_WORLD_FAST` or `SPEAR_WORLD_PRECISE` choice, initialization, advancing, and reading world position. No automatic downgrade. Existing base and compensated implementations are reused.

Tested with Clang and GCC using `-O3 -std=c99 -Wall -Wextra -Werror`. Both PASS. For 100,000 steps of `0.01f`, absolute x-error vs float-delta double reference was 0.232338428 (fast) and 0 (precise, at double output resolution). This is a *specific scenario*, not a general zero-error guarantee.

Benchmarks: 15 repetitions x 250,000 advances per mode, CLOCK_MONOTONIC, single host, not isolated, measurements subject to noise. Clang median: fast 4.693 ns/op, precise 7.928 ns/op (1.69x); GCC median: fast 1.814 ns/op, precise 6.764 ns/op (3.73x). Full min/max and runs in `selective_clang.txt` and `selective_gcc.txt`.

Caveats: no real engine integration, no original WASM parity, no platform-wide benchmark, no full property fuzzing; `spear_world_advance` fast mode may partially modify state if a subsequent validation fails. Precision is selected on initialization; switching modes requires explicit conversion logic not yet provided.

Next must-have: safe transactional fast update and precision mode migration with continuity tests.
