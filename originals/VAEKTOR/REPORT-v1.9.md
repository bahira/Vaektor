# VÆKTOR v1.9 — independent JS reference and WASM comparison

Node v22.16.0, linux x64, N=10000, 9 measured rounds, 3 warmups; medians. No browser, npm download, or Three.js.

## Numerical agreement

- Quaternion order **w,x,y,z** (verified against WASM; important interoperability detail).
- Max EXP absolute difference: 4.1e-08
- Max LOG absolute difference: 2.94e-08
- Both paths compute SE(3) exp/log; JS uses double precision and WASM returns float32.

## Benchmarks
- EXP JS scalar: 3.572 ms, 2,799,608 ops/s
- EXP WASM scalar: 14.304 ms, 699,103 ops/s
- EXP WASM batch: 6.147 ms, 1,626,808 ops/s
- LOG JS scalar: 4.808 ms, 2,079,797 ops/s
- LOG WASM scalar: 15.739 ms, 635,366 ops/s
- LOG WASM batch: 6.785 ms, 1,473,737 ops/s

These are one-machine microbenchmarks including JS API overhead, array allocations and WASM marshaling; JS reference can outperform WASM here. Do not claim universal performance superiority. The scalar and batch implementations have different allocation strategies. The reference is not a production replacement without broader edge-case validation.

## Tests
Existing six npm test suites pass. Real Three.js integration remains unexecuted. Reproduce with `npm run bench:reference` and `npm test`.
