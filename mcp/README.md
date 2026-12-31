# VÆKTOR MCP Server (`v3.13.0` · MCP `2025-06-18`)

Zero-dependency stdio **Model Context Protocol (JSON-RPC 2.0)** server backed by freestanding zero-import `release/vaektor.wasm` (`11 054 B`, FP64) and `engine/index.mjs`. Full audit & benchmark report: [`docs/MCP_INTEGRATION_REPORT.md`](../docs/MCP_INTEGRATION_REPORT.md).

- Negotiates **`2025-06-18`** (with `2025-03-26` & `2024-11-05` fallback), emits `initialize.instructions`, `logging/setLevel`, `resources/templates/list`, `prompts/list`, and `prompts/get`.
- Supports **NDJSON** (`\n`), **multi-header `Content-Length`** framing (any header order, e.g. `Content-Type` first), and **JSON-RPC 2.0 batch arrays**.
- Emits **compact JSON** (`-29.7%` bytes on 1K-pose batch) plus `structuredContent` on every tool call.
- Every tool carries `title`, read-only `annotations` (`readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false`), and `outputSchema`.
- Domain/singularity errors return structured self-healing payloads (`{ error, code, hint, example }`, `isError: true`).

## Quick Start & Doctor

```bash
# Run server directly (or CLI flags)
npm run mcp
node mcp/vaektor-mcp.mjs --help
node mcp/vaektor-mcp.mjs --version
node mcp/vaektor-mcp.mjs --selfcheck

# Universal health probe + latency & token benchmark
npm run mcp:doctor
node mcp/setup.mjs --doctor --json

# Generate or safely merge client configs (antigravity, claude-code, claude-desktop, cursor, windsurf, vscode, codex, generic)
node mcp/setup.mjs --config antigravity
node mcp/setup.mjs --install cursor          # dry-run
node mcp/setup.mjs --install cursor --write  # merge cleanly
```

Portable project auto-discovery is committed at [`.mcp.json`](../.mcp.json) (`./mcp/vaektor-mcp.mjs`).

## Tools (`40`)

| Tool | Purpose |
| :--- | :--- |
| `vaektor_info` | Version, WASM size/SHA-256/exports, conventions, backends, receipt, claims |
| `vaektor_se3_exp` | Scalar `twist[6]` or batch `twists[N][6]` (max `10 000`) on `vaektor.wasm` |
| `vaektor_se3_log` | Scalar `pose[7]` or batch `poses[N][7]` (max `10 000`) on `vaektor.wasm` |
| `vaektor_se3_jacobian` | `6×6` left Jacobian `J_l` or inverse `J_l⁻¹` (`SINGULARITY_2PI` guard) |
| `vaektor_se3_compose` | `compose`, `invert`, `relative`, `transform_point`, `geodesic_distance` + batch arrays |
| `vaektor_se3_interpolate` | Geodesic `SE(3)` interpolation for scalar or array `t` |
| `vaektor_ik_2bone` | Analytic 3D two-bone IK returning quaternions, twists, elbow/end, error |
| `vaektor_fk_chain` | Batched `SE(3)` forward kinematics over parent/child bone hierarchy |
| `vaektor_pose_codec` | `VKP1` compact twist-delta codec encode/decode (base64) |
| `vaektor_s2_nearest_pose` | Exact `S2` branch-and-bound nearest-pose search (`XPv4-ADAPTIVE`) |
| `vaektor_s3_filter` | Geodesic `S³` quaternion outlier-healing filter (measurements or synthetic) |
| `vaektor_convert_pose` | Lossless converter: `vaektor` ↔ `xyzw` ↔ `matrix4` ↔ `euler` (`XYZ`/`ZYX`) ↔ `axis_angle` |
| `vaektor_pipeline` | Chain up to `32` tool calls in 1 round-trip via `$prev` / `$step[i].field` |
| `vaektor_verify_selfcheck` | Live 6-point WASM/JS/IK self-check |
| `vaektor_se3_spline` | C² cubic cumulative B-spline on `SE(3)` + velocity twist |
| `vaektor_frechet_mean` | Exact Riemannian Fréchet/Karcher mean + `6×6` tangent covariance |
| `vaektor_register_points` | Rigid landmark registration (Horn init + `6×6` GN + Huber IRLS) |
| `vaektor_chain_ik` | N-link damped least-squares IK on `SE(3)` with joint angle limits |
| `vaektor_pose_graph` | Sparse pose-graph SLAM loop-closure optimizer (`J_l⁻¹`) |
| `vaektor_screw_decompose` | Chasles' theorem screw axis, pitch, angle, moment, swept radius |
| `vaektor_dual_quat` | Unit dual-quaternion conversion & candy-wrapper-free DLB blending |
| `vaektor_trajectory_diff` | Geodesic ATE/RPE trajectory drift report & peak error frame |
| `vaektor_rigid_fracture` | Deterministic 6-DOF `SE(3)` rigid fracture & shockwave debris simulation (`expBatch`) |
| `vaektor_crowd_step` | Deterministic lane-based traffic & fleeing pedestrian crowd simulation on `SE(3)` |
| `vaektor_rig_evaluate` | Articulated skeletal rig FK + DQS skin dual-quaternions via `vaektor.wasm` `expBatch` |
| `vaektor_hitbox_check` | Exact `SE(3)` sphere/capsule/OBB (15-axis SAT) collision detection & raycasting |
| `vaektor_cloth_step` | Deterministic XPBD cloth simulation with wind gusts & `SE(3)` hitbox colliders |
| `vaektor_camera_director` | `SE(3)` lookAt/orbit poses, multi-shot C² B-spline cutscenes (`vaektor.wasm`), portrait-aware follow camera |
| `vaektor_world_layout` | Multi-biome world spec sampling, river/barrier walkable clamping, BFS portal pathing & QA validator |
| `vaektor_rpg_simulate` | Tactical strikes (RISK/chain/breakable parts), Style Rank `D→SSS`, evolving weapons, quest transitions |
| `vaektor_glb_inspect` | Headless GLB 2.0 parser & auto-rig inspector (`base64` or repo-jailed `path`, `≤ 10 MiB`) |
| `vaektor_mesh_generate` | Indexed polygon primitives (`sphere`, `torus`, `grid`, `capsule`, `box`) + optional OBJ export |
| `vaektor_particle_sim` | Deterministic SoA particle burst simulation (gravity, drag, turbulence, floor bounce, forces) |
| `vaektor_scene_scaffold` | Zero-CDN architecture blueprints, ESM snippets, MCP workflows & QA checklists (`4` templates) |
| `vaektor_se3_mitm_search` | Exact `SE(3)` Meet-in-the-Middle pose-library search modulo `q ~ -q` with tight `Rop` bound, greedy clustering & auto-tuner |
| `vaektor_exact_numerics` | Exact Kulisch FP64 sum/dot (0 ULP), Welford stats, Mahler `(2-U)` circulant log-det + SHA-256 receipt |
| `vaektor_freivalds_verify` | Zero-trust Freivalds verification over `F_{2^61-1}` (`matvec`, `matmul`, `conv1d`, `linear_system`) |
| `vaektor_valuation_rbf_filter` | 0-mul IEEE-754 bit-order / dyadic valuation-window RBF & Gaussian pre-filter (`0 FN`) |
| `vaektor_se3_mitm_benchmark` | Benchmarks greedy `SE(3)` MITM vs brute force w/ `θ=π` antipodal flip check & entropy cert |
| `vaektor_img_to_scene` | ImgToVÆKTOR: image/base64/`.glb`/preset (`8` presets incl. `vanguard-sentinel`, `aurelia-seraph`, `titan-ix`, `fenrir-07`) → 3D PBR mesh (`8` modes), Pareto frontier, turntable poses, GLB/OBJ/HTML/ESM/Three.js |

## Resources (`13`)

`vaektor://receipt` · `vaektor://claims` · `vaektor://abi` · `vaektor://skill` · `vaektor://conventions` · `vaektor://engine-types` · `vaektor://readme` · `vaektor://gl2-engine` · `vaektor://glb-engine` · `vaektor://game-systems` · `vaektor://examples` · `vaektor://top10` · `vaektor://algebraic-jewels`

## Prompts (`7`)

`se3_gauss_newton_docking` · `ik_fk_rig_pipeline` · `s3_imu_outlier_healing` · `s2_pose_memory_search` · `vaektor_audit_verify` · `build_vaektor_game_scene` · `expand_vaektor_world`

## Test

```bash
npm run test:mcp
```
