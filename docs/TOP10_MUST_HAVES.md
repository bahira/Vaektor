# VÆKTOR Top 10 Unprecedented SE(3) Capabilities

Zero-dependency, certified Float64 robotics, VFX, compression, and verification primitives built directly on freestanding `release/vaektor.wasm` (`11 054 B`, `0` imports).

| # | Capability | Module | Key Exports | MCP Tool | Verified Accuracy (`npm run cert:fuzz`, 509 cases, 41.1 ms) |
|---|---|---|---|---|---|
| 1 | **SE(3) Cubic Cumulative B-Spline** | [`engine/spline.mjs`](../engine/spline.mjs) | `evalSE3Spline`, `sampleSE3Spline`, `splineVelocityTwist` | `vaektor_se3_spline` | Endpoint err `1.58e-16` |
| 2 | **Geodesic Fréchet/Karcher Mean & 6×6 Covariance** | [`engine/manifold-stats.mjs`](../engine/manifold-stats.mjs) | `frechetMeanSE3`, `poseCovarianceSE3`, `mahalanobisSE3` | `vaektor_frechet_mean` | Stationarity `7.39e-13` |
| 3 | **Rigid Point-Cloud Registration (Horn + 6×6 GN + Huber IRLS)** | [`engine/registration.mjs`](../engine/registration.mjs) | `registerPointsSE3` | `vaektor_register_points` | Exact recovery `4.47e-16` |
| 4 | **N-Link Damped Least-Squares IK with Joint Limits** | [`engine/ik-chain.mjs`](../engine/ik-chain.mjs) | `forwardChainFK`, `solveChainIK` | `vaektor_chain_ik` | Converges `< 1e-4` w/ box limits |
| 5 | **Manifold-Exact 6-DOF `SE(3)` Error-State EKF** | [`engine/se3-ekf.mjs`](../engine/se3-ekf.mjs) | `createSE3EKF` | — (streaming JS API) | Joseph PSD + χ² outlier gate |
| 6 | **Sparse Pose-Graph SLAM Loop-Closure Optimizer** | [`engine/pose-graph.mjs`](../engine/pose-graph.mjs) | `optimizePoseGraph` | `vaektor_pose_graph` | Loop closure err `3.27e-17` |
| 7 | **Chasles' Screw-Axis Decomposition & Swept Bound** | [`engine/screw.mjs`](../engine/screw.mjs) | `decomposeScrew`, `composeScrew`, `sweptBoundingRadius` | `vaektor_screw_decompose` | Round-trip err `1.21e-8` |
| 8 | **Unit Dual-Quaternion Skinning (DQS)** | [`engine/dual-quat.mjs`](../engine/dual-quat.mjs) | `poseToDualQuat`, `dualQuatToPose`, `blendDualQuats`, `skinPointDQS` | `vaektor_dual_quat` | Round-trip err `4.25e-15` |
| 9 | **Deterministic SE(3) Property-Based Fuzzer CLI** | [`engine/fuzzer.mjs`](../engine/fuzzer.mjs) | `runSe3FuzzSuite` (`npm run cert:fuzz`) | — (CLI certifier) | `509` cases, `0` failures (`41.1 ms`) |
| 10 | **Seekable `VKP1-IDX` Keyframe Index & ATE/RPE Diff** | [`engine/trajectory-diff.mjs`](../engine/trajectory-diff.mjs) | `encodeSeekableVKP1`, `seekVKP1Pose`, `diffTrajectories` | `vaektor_trajectory_diff` | `O(1)` chunk seek + ATE/RPE |

## Core Invariants Preserved

- `release/vaektor.wasm` stays untouched at **`11 054 B`**, **`0` imports**, and `SHA256SUMS` remains `301/301 OK`.
- `expLog` max error across adversarial bank (`θ ∈ {0, 1e-14, 1e-9, 1e-6, 1e-3, π/2, π-1e-7, π, 2π-1e-4}`) + 500 seeded trials: **`3.82e-15`**.
- `J_l(φ) · J_l(φ)⁻¹ = I` max error: **`3.83e-8`**.
- `Matrix4` col-major round-trip max error: **`1.18e-15`**.
- Zero external npm dependencies (Node 22+ built-ins only).

## Quick Verification

```bash
npm test
npm run cert:fuzz
npm run mcp:doctor
```
