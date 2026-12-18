# VÆKTOR Three v1.7 experimental

## Fix
Corrected a false-negative in the real Three.js integration test: `BufferAttribute.needsUpdate` is a setter, not a readable boolean. The test now asserts `instanceMatrix.version > 0` after writes.

## Additional regression
Added `test_three_contract_v17.js` for empty batches and invalid vector preflight, asserting zero mesh writes.

## Verified
`npm test`: 6/6 suites pass in Node.js 22.16.0, including 20,000 exp and 19,998 log batch cases in the existing WASM suite.

## Not verified
Real Three.js execution and comparative benchmarks remain pending a working `three` dependency. No performance superiority or production-readiness claim.
