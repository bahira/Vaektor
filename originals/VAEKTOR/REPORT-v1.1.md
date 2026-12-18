# VÆKTOR v1.1 — Three.js adapter (experimental)

## Delivered
- `vaektor_three.js`: dependency-injected adapter targeting Three.js Vector3, Quaternion, Matrix4 and InstancedMesh.
- `createVaektorThree(THREE, wasmBytes)` initializes v1.0 WASM.
- `exp(rho,phi)`, `log(quaternion,translation)`, `applyTwist(object,rho,phi,{space})`, `setInstances(mesh,records,{offset,updateBounds})`.
- Scalar quaternion ordering converted from WASM `[w,x,y,z]` to Three.js `(x,y,z,w)`.
- Local/world composition explicitly defined. Batch writes set `instanceMatrix.needsUpdate`.

## Tests
- `node test_three_adapter.js`: PASS using test doubles (not the actual Three.js package).
- `node test_safe_batch.js`: PASS 20,000 exp and 19,998 log records.

## Important limitations
- No actual Three.js runtime or browser integration test has been run (Three.js not installed in environment).
- `setInstances` uses SE(3) exponential coordinates; `rho` is **not** generally equal to world-space translation when `phi` is nonzero.
- This adapter **overwrites** instance matrices rather than composing with existing transforms.
- Input `scale` is optional and defaults to (1,1,1); shear is not supported.
- This release is not benchmarked and makes no performance superiority claim.
- Production release requires integration with real Three.js, browser tests, version support policy, typed declarations and license review.

## Example
```js
const THREE = require('three');
const fs = require('node:fs');
const {createVaektorThree} = require('./vaektor_three');
const vk = await createVaektorThree(THREE, fs.readFileSync('./vaektor-v1.0.wasm'));
const obj = new THREE.Object3D();
vk.applyTwist(obj, new THREE.Vector3(1,0,0), new THREE.Vector3(0,0.1,0));
```
