# VÆKTOR v2.9 — Float64 no-allocation JavaScript baseline

## Scope
A zero-intermediate-array JavaScript SE(3) EXP/LOG implementation was added to the v2.8 comparison package. Native C99 code is unchanged. All runs are local on Node.js 22.16.0, Linux x64, one environment; results are not portable guarantees.

## Numerical verification
`node test_noalloc.js`: 20,000 deterministic cases, max absolute difference 3.774758283725532e-15 against the existing allocating JavaScript reference. The tests include small angles and angles near pi. These are reference-agreement tests, not an exhaustive mathematical proof.

## First 16,384-element benchmark
All use Float64 inputs from `generate.py`, preallocated output arrays. Values are nanoseconds per transformation.

| Implementation | EXP | LOG |
|---|---:|---:|
| C99 native (-O3) | 93.52 | 148.43 |
| JS noalloc (median of 15) | 91.61 | 191.74 |
| JS allocating reference (mean of 11) | 209.30 | 308.85 |

C99 timing uses the legacy `bench_equal.c` methodology, while JS noalloc uses a median; consequently, these are exploratory figures and **not yet a rigorously matched head-to-head**. A repeatable unified harness and warmup/scheduling controls are needed. Neither native ABI overhead nor WebAssembly F64 is benchmarked. No C99/WASM/JS final winner is established.

## Reproduction
```
node test_noalloc.js
python3 generate.py 16384 input.bin
gcc -std=c99 -O3 -Wall -Wextra -Werror -Iinclude bench_equal.c src/vaektor.c -lm -o bench-c
./bench-c input.bin 16384
node bench_noalloc.js input.bin 16384
node bench_equal.js input.bin 16384
```

## Next must-have
Compile this exact C99 kernel to WASM float64 and use a common timing protocol for C99, JS noalloc, and WASM including bridge/copy costs.
