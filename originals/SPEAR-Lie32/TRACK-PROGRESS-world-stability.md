# SPEAR-Lie32 progress checkpoint — 2026-11-21

## Completed in this checkpoint
- [x] Configurable periodic/adaptive quaternion renormalization
- [x] Double-origin + float-local floating-origin helper
- [x] 100,000-step test under Clang and GCC
- [x] Invalid-input tests

## Open priorities
- [ ] Audit original WASM bytes/exports; original binary still unavailable in workspace
- [ ] Run native vs WASM parity on identical 100,000 inputs
- [ ] Measure overhead of world helpers
- [ ] Improve local accumulation accuracy, test dynamic trajectories and rebase at high velocities
- [ ] Release readiness and ABI stability

Evidence: `P1-world-stability-report.md`, `world_clang.txt`, `world_gcc.txt`.
