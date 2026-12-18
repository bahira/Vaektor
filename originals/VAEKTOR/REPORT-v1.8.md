# VÆKTOR v1.8 — local benchmarks, no browser

Environment: Node.js 22.16.0, Linux x64. 10,000 operations per run, 9 measured rounds, median reported, 3 warmups.

- exp WASM scalar: 11.815 ms; 846,363 ops/s
- exp WASM batch: 6.46 ms; 1,548,009 ops/s
- log WASM scalar: 12.593 ms; 794,072 ops/s
- log WASM batch: 6.492 ms; 1,540,379 ops/s

Relative measured throughput: exp batch/scalar ~1.9x, log batch/scalar ~1.9x. Values are environment-specific, include JS marshaling, and do not compare against Three.js or a pure JS implementation. This is not evidence of universal speedups.

`npm test`: six existing suites pass. An attempted change to the atomic rollback flag broke a mock test, so the original v1.7 adapter was restored; no rollback behavior change is included.

Run `npm run bench:local` to reproduce. Real Three.js requires its dependency and remains unverified.
