# VÆKTOR v3.9 — numerical stabilization experiment

- Standalone WASM rebuilt successfully (zero JS imports).
- Replaced the C LOG Jacobian-inverse small-angle series cutoff from 1e-4 to 1e-2 to avoid cancellation.
- Stress differential against JS: 204 cases, 7 differences >1e-7.
- At theta=1e-4 and translation scale=100, the four errors decreased from ~1.48e-6..4.44e-6 to ~1.75e-7..5.24e-7.
- Three theta=pi differences remain large (up to 146) because quaternion sign/axis conventions at the 180-degree branch can differ between JS and WASM. Must validate pose equivalence rather than raw logarithm coordinates at the branch cut.
- This is NOT a passing release and not production ready.
- `bash build.sh`, `node test_stress.cjs`, `npm test` to reproduce. No GitHub Actions.
