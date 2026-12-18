# SPEAR-Lie32 — libFuzzer and C++ integration checkpoint

Date: 2026-11-21

## Work
- Added `fuzz_engine_libfuzzer.c`, coverage-guided byte-input harness for engine precision switches and transactional movement.
- Added `test_engine_cpp.cpp`, strict C++17 integration test with 10,000 moves.
- Fixed C++-invalid enum aggregate initialization in `spear_lie32_world_selective.h` and `spear_lie32_world_safe.h`, replacing `{0}` with explicitly zeroed structures. Added `<string.h>` include to selective header.

## Verified locally
- `clang -O1 -g -std=c99 -fsanitize=fuzzer,address,undefined fuzz_engine_libfuzzer.c -lm -o fuzz_engine_libfuzzer` followed by `-runs=50000 -max_len=180`: completed successfully, no sanitizer findings.
- `clang++ -std=c++17 -O2 -Wall -Wextra -Werror test_engine_cpp.cpp -lm`: PASS.
- `g++ -std=c++17 -O2 -Wall -Wextra -Werror test_engine_cpp.cpp -lm`: PASS.
- `clang -std=c99 -O2 -Wall -Wextra -Werror test_engine_fuzz.c -lm`: PASS 300000 deterministic fuzz operations.

## Caveats
- Coverage-guided fuzzing was limited to 50,000 runs and 180-byte maximum inputs; not exhaustive.
- No audit of original WASM binary has been performed.
- No production release certification.
