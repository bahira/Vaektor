# VÆKTOR Native v2.7 — reproducible C99 baseline

Build: `make all`; test: `make test`; benchmark: `make bench`.

Environment: local Linux x86-64, C99 compiler, `-O3`, CLOCK_MONOTONIC. Mean elapsed time over 11 sequential rounds, including call/loop overhead. Values are illustrative, subject to frequency scheduling, noise and optimization effects. Inputs and outputs allocated before timing; float64. All units ns/transformation.

| Batch size | EXP native C | LOG native C |
|--:|--:|--:|
|1|103.818|574.455|
|16|74.034|171.795|
|256|73.477|161.412|
|4096|80.925|139.864|
|16384|101.920|175.476|

Numerical test: 50,000 deterministic randomized pose roundtrips EXP->LOG->EXP, maximum absolute pose component difference 5.20472553944e-13. This tests internal consistency, not comparison against an independent high-precision reference. Rotation values cover small angles and near-pi cases. No SIMD-specific or branchless speedup established.

**Important:** historical WASM and JS benchmark numbers were from different precision, algorithms and harnesses; do not rank native C vs WASM vs JS based on these figures. For fair ranking, implement the same algorithm/precision/data layout and use matched benchmark conditions. Native Unity/Unreal runtime integration remains unverified.
