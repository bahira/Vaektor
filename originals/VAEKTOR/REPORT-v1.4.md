# VÆKTOR Three v1.4 experimental

Added optional `atomic: true` to setInstances: preflight status errors and snapshot/restore instance matrices if setMatrixAt throws. Requires getMatrixAt. Rollback is best-effort: a persistent failing setter can also prevent restoration. Bounds recomputation errors may leave derived bounds changed. Not yet validated against real Three.js because npm registry DNS unavailable.

Tests: test_three_v13.js, test_three_adapter.js, test_safe_batch.js, test_atomic_v14.js pass.
