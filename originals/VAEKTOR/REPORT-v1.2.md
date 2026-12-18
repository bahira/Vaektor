# VÆKTOR Three v1.2 — npm packaging and preliminary benchmark

## Delivered
- Local `@vaektor/three` npm package with TypeScript declarations, Three.js peer dependency, bundled WASM, README.
- `benchmark_v12.js` and `benchmark-v1.2.json` compare scalar and batch paths via the same WASM SDK.
- `npm pack` succeeded, producing a local `.tgz` archive.

## Measured results
Node v22.16.0 Linux x64, five repetitions, median wall clock, end-to-end JavaScript API including allocation and copying:

| n | Scalar ms | Batch ms | Speedup |
|--:|--:|--:|--:|
| 1,000 | 2.066 | 1.641 | 1.26x |
| 10,000 | 12.295 | 7.290 | 1.69x |
| 100,000 | 122.709 | 98.838 | 1.24x |

These results are machine-specific and NOT comparisons to native Three.js, nor pure kernel timings. No browser benchmark yet.

## Validation
- `node test_three_adapter.js`: PASS (mock Three.js classes only)
- `node test_safe_batch.js`: PASS (20,000 exp; 19,998 log)
- `npm pack --ignore-scripts`: PASS
- npm registry network unavailable (`EAI_AGAIN`), so real Three.js integration, peer dependency install and TypeScript compile NOT verified.

## Licensing
Package is `private: true`, `UNLICENSED`, intentionally not published. Do not assume a permissive open-source license has been granted.

## Next Must-Have
Real Three.js package/browser integration test, TypeScript compiler validation, and baseline vs Three.js native; improve batch API allocation overhead.
