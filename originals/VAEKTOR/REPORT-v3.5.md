# VÆKTOR v3.5 — checkpoint

Completed:
- npm package scaffold (`private: true`, no publication implied).
- `npm test`: 120 deterministic SE(3) EXP→LOG roundtrips across tiny angles and near π, maximum absolute error 1.573241315000473e-8; tolerance 1e-7.
- Reproducible WASM build via `bash build.sh`, JS-host math imports.
- Existing 16,384 sample differential validation.

Unfinished:
- Standalone WASM libm (imports remain).
- Three.js real integration.
- Matched C99/JS/WASM benchmark and rigorous distribution/CI.

Numerical note: near-π conditioning can increase translation error; these tests are a smoke suite, not a full proof.
