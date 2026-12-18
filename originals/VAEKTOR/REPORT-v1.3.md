# VÆKTOR Three v1.3 — Input preflight hardening

## Change
`setInstances()` validates **every** record's optional scale before writing any matrix. Previously a bad scale on a later record could leave earlier matrices mutated and `needsUpdate` unset. Invalid scale inputs now fail before the first write.

## Validation
- `node test_three_v13.js` PASS (zero writes on invalid scale, valid batch, bounds, object transform)
- `node test_three_adapter.js` PASS
- `node test_safe_batch.js` PASS (20,000 exp, 19,998 log, scalar/batch parity)

## Limits / next must-have
- Real Three.js package unavailable in current environment (npm install timed out); mocks are not proof of actual Three.js compatibility.
- WASM/JS throughput vs Three.js native has not been benchmarked.
- `setInstances` can still partially mutate if the mesh's own `setMatrixAt` throws or if WASM returns per-record errors; full transactional updates need staging and commit semantics.
- No claim of production readiness or speedup against Three.js.
