# VÆKTOR v3.7 — Standalone WASM prototype

**Verified:** compiled WASM module with zero imports (`WebAssembly.Module.imports` = []). No GitHub Actions work included.

16,384 sample differential comparison against JS Float64:
- EXP maximum absolute difference: 2.567e-15
- LOG maximum absolute difference: 3.944e-13
- `npm test`: 120 SE(3) roundtrips + 4 invalid-input checks passed.

Median timing from one local run, nanoseconds/transform:
- JS EXP 93.35, WASM EXP 145.67
- JS LOG 201.59, WASM LOG 183.61

**Critical limitation:** `standalone_math.c` contains custom polynomial approximations and a simplistic argument reduction, NOT a fully qualified libm. Accuracy is established only on tested ranges; large rotations, extreme magnitudes, subnormals and special values need independent differential/property tests. Not production ready. `cos(x)` uses `sin(x+pi/2)` and can lose accuracy for very large arguments. Benchmarks are not an apples-to-apples end-to-end comparison.

Rebuild: `bash build.sh` (Clang with wasm32 target, Node.js). `npm test` for smoke tests.
