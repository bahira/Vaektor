# WASM v0.4 checkpoint

- Built `spear_lie32.wasm` with Clang wasm32 target, no libc or WASI dependency.
- 20,000 deterministic Exp/Log vectors checked against the native build of the same portable kernel; all status codes matched.
- Max Exp component absolute delta: 4.99985e-10; Log: 5e-9 (native decimal serialization contributes rounding).
- Node.js measured 1 million Exp calls including JS->WASM and `result(0)` in ~12.3 ms (single run; not a stable benchmark).
- Caveat: original WASM binary not provided, so original-binary audit cannot be completed. No SE(3), SIMD, or browser end-to-end tests yet.
