# VÆKTOR — experimental WASM SE(3) v0.5

High-performance spatial math prototype. `vaektor.wasm` is freestanding WASM32 compiled with Clang. No imports required.

## Exports
- `spear_exp3(x,y,z)` -> status; quaternion wxyz in `spear_result(0..3)`
- `spear_log4(w,x,y,z)` -> status; rotation vector in `spear_result(0..2)`
- `vaektor_se3_exp(rho_x,rho_y,rho_z,phi_x,phi_y,phi_z)` -> status; quaternion wxyz in 0..3 and translation xyz in 4..6
- `vaektor_se3_log(w,x,y,z,tx,ty,tz)` -> status; rho xyz in 0..2 and phi xyz in 3..5
- `spear_result(index)` -> float

Status: 0 OK, 1 out of domain, 2 nonfinite, 3 nonunit quaternion. Inputs use radians; principal rotation vector norm <= pi. Outputs live in a shared static buffer: **not reentrant or thread-safe**. Read results immediately after each call. Do not use for security-critical applications.

## Build
```
clang --target=wasm32 -O3 -nostdlib -Wl,--no-entry -Wl,--export-all -Wl,--export-memory -o vaektor.wasm vaektor_wasm.c
node test_wasm_se3.js
```

## Status
100,000 deterministic round-trip tests passed in Node.js. Max relative reconstructed translation error 5.19e-7; max sign-equivalent quaternion component norm error 4.93e-7. The 6x6 SE(3) Jacobian is NOT implemented. Full native/WASM differential parity, browser cross-engine benchmarks, SIMD and original legacy WASM audit remain open.
