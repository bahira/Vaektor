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

## Tools (`64`)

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
| `vaektor_verify_selfcheck` | Live 7-point WASM/JS/IK/SE(3)-control self-check |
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
| `vaektor_scene_scaffold` | Zero-CDN architecture blueprints, ESM snippets, MCP workflows & QA checklists (`9` templates incl. `webgpu-compute-sim`, `robotics-digital-twin`) |
| `vaektor_se3_mitm_search` | Exact `SE(3)` Meet-in-the-Middle pose-library search modulo `q ~ -q` with tight `Rop` bound, greedy clustering & auto-tuner |
| `vaektor_exact_numerics` | Exact Kulisch FP64 sum/dot (0 ULP), Welford stats, Mahler `(2-U)` circulant log-det + SHA-256 receipt |
| `vaektor_freivalds_verify` | Zero-trust Freivalds verification over `F_{2^61-1}` (`matvec`, `matmul`, `conv1d`, `linear_system`) |
| `vaektor_valuation_rbf_filter` | 0-mul IEEE-754 bit-order / dyadic valuation-window RBF & Gaussian pre-filter (`0 FN`) |
| `vaektor_se3_mitm_benchmark` | Benchmarks greedy `SE(3)` MITM vs brute force w/ `θ=π` antipodal flip check & entropy cert |
| `vaektor_img_to_scene` | ImgToVÆKTOR: image/base64/`.glb`/preset (`9` presets incl. `vanguard-sentinel`, `aurelia-seraph`, `titan-ix`, `fenrir-07`) → 3D PBR mesh (`8` modes), Pareto frontier, turntable poses, GLB/OBJ/HTML/ESM/Three.js/Unity/Godot/RaySynapse |
| `vaektor_receipt_verify` | Pure-JS RFC 8032 Ed25519 + SHA-256/512 receipt signer/verifier (`vaektor.se3.receipt.v1` / `xl.mind.se3.receipt.v1`) |
| `vaektor_frustum_cull` | Conservative INT8 signed-interval BVH frustum + optional Hi-Z occlusion culling (`0 FN`) |
| `vaektor_megascans_inspect` | Fab / Quixel Megascans filename classifier, manifest parser, ZIP/GLB inspector & PBR channel packer |
| `vaektor_visual_oracle` | 8 calibrated Look Presets + scene grounding auditor (`VK-GEO-FLOATING`, `VK-GEO-SUNKEN`) |
| `vaektor_meshlet_build` | Spatial Morton meshlet builder, normal-cone backface cull & WGSL compute shader path |
| `vaektor_craft_audit` | Static Grok-5 HTML craft invariant auditor (`auditCraftHtml`: 11 checks, defects/warnings, 0–100 score) |
| `vaektor_foley_recipe` | Procedural Web Audio foley DSP graph & runnable snippet for `12` zero-CDN presets (or list all) |
| `vaektor_craft_tokens` | Editorial design palette tokens (`8` palettes), zero-CDN `buildCraftCSS`, & SVG grain data URI |
| `vaektor_sim_kernel_step` | Deterministic small step batch for `boids`, `wave`, `gray-scott`, `chladni`, `lbm`, `dijkstra`, or `log-zoom` |
| `vaektor_bake_craft_texture` | Seamless tileable PBR/craft texture baker (`12` kinds, capped `size <= 128`) returning mean stats & byte sample |
| `vaektor_se3_ekf_step` | Manifold `SE(3)` Extended Kalman Filter `predict` + Mahalanobis-gated `update` (`se3-ekf.mjs`) |
| `vaektor_se3_fuzz_cert` | Deterministic `SE(3)` differential fuzzer certification (`runSe3FuzzSuite`, default `trials=64`) |
| `vaektor_se3_control` | `adjoint`, `lie_bracket`, `pd`, `min_jerk`, `fabrik`, `bch`, `right_jacobian`, `polar`, `gimbal` (`se3-control.mjs`) |
| `vaektor_geometry_pro` | `ray_tri`, `bvh_raycast`, `gjk`, `convex_hull`, `qem_simplify`, `volume`, `obb`, `pack_shelf`, `uv_stretch` (`geometry-pro.mjs`) |
| `vaektor_anim_graph` | `crossfade`, `additive`, `blend1d`, `root_motion`, `foot_lock`, `look_at`, `spring_step`, `bake_vkp1`, `compress` (`anim-graph.mjs`) |
| `vaektor_physics_step` | `rigid_step`, `ballistic_arc`, `astar_nav`, `orca_step`, `flow_field`, `impact_damage`, `energy_audit` (`physics-world.mjs`) |
| `vaektor_color_lighting` | `oklab`, `wcag_audit`, `agx`, `kelvin`, `sun_pos`, `sh9_const`, `sky`, `oklch_ramp`, `ev100`, `pbr_library` (`color-lighting.mjs`) |
| `vaektor_music_dsp` | `scale_quantize`, `euclidean`, `markov_melody`, `chords`, `binaural_pan`, `acoustic_occlusion`, `fanfare_stats`, `loudness` (`music-dsp.mjs`) |
| `vaektor_export_asset` | Export synthetic/preset mesh via `glb`, `obj`, `esm`, `html`, `usda`, `babylon`, `webgpu`, `unity`, `godot`, `raysynapse`, `bvh` (`12` registered incl. `three-js`) |
| `vaektor_xl_physics` | `docs/vaektor-physics-xl.wasm` (`2 946 B`, `0` imports, SIMD128) `verlet` / `particle_field` parity vs JS + speedup stats |
| `vaektor_motion_compose` | 51-joint timed motor-envelope choreographer + conversational hand planner + palm-carry digits + optional biomech audit & BVH preview |
| `vaektor_motion_locomotion` | Curved-path multi-pace locomotion (`walk`/`jog`/`run`/`sprint` + pace ramp) OR sparse `0..40` tick planted-foot reconstruction |
| `vaektor_motion_check` | 8-metric biomechanical physics oracle (`slide`, `dip`, `pop`, `fall`, `load`, `grip`, `balance` hull ZMP, `quatContinuity`, `handFollow`, `fingerFold`) |
| `vaektor_bvh_codec` | Bidirectional BVH 1.0 + Ajian Motion MIT JSON (`207` floats/row, `XYZW↔WXYZ`) + `RigMesh-3D` 20-bone SO(3) X-mirror retarget |

## Resources (`18`)

`vaektor://receipt` · `vaektor://claims` · `vaektor://abi` · `vaektor://skill` · `vaektor://conventions` · `vaektor://engine-types` · `vaektor://readme` · `vaektor://gl2-engine` · `vaektor://glb-engine` · `vaektor://game-systems` · `vaektor://examples` (`15` flagship demos) · `vaektor://top10` · `vaektor://algebraic-jewels` · `vaektor://craft-playbook` · `vaektor://top200-catalog` · `vaektor://pbr-materials` (`24` materials + `22` IORs) · `vaektor://exporters-matrix` (`12` exporters) · `vaektor://human-motion-guide`

## Prompts (`11`)

`se3_gauss_newton_docking` · `ik_fk_rig_pipeline` · `s3_imu_outlier_healing` · `s2_pose_memory_search` · `vaektor_audit_verify` · `build_vaektor_game_scene` (`9` templates) · `expand_vaektor_world` · `audit_and_harden_html_page` · `design_robotics_controller` · `compose_interactive_audio_scene` · `choreograph_and_certify_human_motion`

## Companion WASM (`setup.mjs --doctor`)

- `docs/vaektor-craft-xl.wasm`: `4 086 B`, `0` imports, WASM32 SIMD128 (`wave` + `chladni`)
- `docs/vaektor-physics-xl.wasm`: `2 946 B`, `0` imports, WASM32 SIMD128 (`verlet` + `particle_field`)

## Test

```bash
npm run test:mcp
```
