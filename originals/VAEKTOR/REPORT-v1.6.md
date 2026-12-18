# VÆKTOR Three v1.6 experimental — integration harness

## Verified locally (Node 22.16.0)
- Five existing regression suites PASS.
- 20,000 batch exp and 19,998 batch log operations exercised by existing tests.
- Added test_real_three.js using actual Three.js Vector3, Quaternion, Object3D, Matrix4, InstancedMesh.
- Added benchmark_three.js with median timings and non-equivalent-work caveat.
- Added package.json scripts.

## Blocker
npm view three version failed with EAI_AGAIN registry.npmjs.org. No real Three.js integration result or performance superiority claim can be made.

## Run on networked machine
npm install
npm test
npm run test:three
npm run bench:three

## Limitations
Benchmark is a smoke throughput comparison, not a fair equal-work performance contest. Real Three.js test remains unexecuted. Atomic rollback is best effort. No npm publish.
