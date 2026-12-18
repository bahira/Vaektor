# VÆKTOR v3.10 — quick numerical fix

Both JS and C/WASM LOG now use the same stable small-angle Jacobian inverse series for theta < 0.01 rad (previously theta < 0.0001 rad).

Verified:
- `bash build.sh`: success, zero WASM imports
- `npm test`: success (120 roundtrip + 4 invalid input tests)
- `node test_stress.cjs`: 204 cases, 3 raw componentwise mismatches above 1e-7 (previously 7)
- All remaining 3 mismatches are at exactly theta=pi, where LOG coordinates can be nonunique; pose-equivalence validation is still required.
- Max EXP absolute difference: 2.220446049250313e-10
- Not yet production-certified. No GitHub Actions.
