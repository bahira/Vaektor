# SPEAR-Lie32 v0.2 checkpoint

- libFuzzer: 200,000 runs with ASan and UBSan; no reported crashes.
- Coverage: engine 86.36% regions, world 90.32%, compensated 94.03%, safe 90.54%. Whole translation-unit total 82.12% regions but many unrelated headers unexecuted; this is not whole-library coverage.
- C99/C++17 strict builds tested with Clang and GCC.
- Archive: SPEAR-Lie32-v0.2-experimental.zip, header-only package with tests and Makefile.
- Original WASM unverified. No formal proof of numerical safety, no license granted.
