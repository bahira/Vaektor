---
name: vaektor-engine
description: Operate the VÆKTOR SE(3) Lie algebra engine across Node/Browser ESM (engine/, incl. Top 10 spline/Fréchet/registration/N-link IK/SE3-EKF/pose-graph/screw/DQS/fuzzer/seekable-VKP1 plus img-to-vaektor, portal-bridge, audio-mixer, vkp1-codec, exact-numerics, valuation-filter, se3-mitm, rigid-fracture, crowd-traffic, mesh-ops, procedural-textures, skeletal-rig, hitboxes, cloth, particles, camera-director, world-graph, rpg-systems, scene-blueprint), Raw WebGL2 depth/PBR/SSS/DQS/PostFX renderer (docs/vaektor-gl2.mjs) and standalone GLB 2.0 + DQS loader (docs/vaektor-glb.mjs), zero-dependency stdio MCP 2025-06-18 server (mcp/vaektor-mcp.mjs, 40 tools / 13 resources / 7 prompts), setup/doctor CLI (mcp/setup.mjs), freestanding zero-import FP64 WASM (release/vaektor.wasm), C99 ABI/FP32/S2 headers, CUDA, and Xeno-lang XL v2.0.0. Use when converting images to 3D PBR/GLB/HTML (ImgToVÆKTOR), computing SE(3) exp/log/6x6 Jacobians, rigid-body composition, camera cutscenes, multi-biome worlds/dungeons, RPG combat/quests, arcade portal integration/audio ducking, GLB inspection, fracture/crowd/cloth/particle sims, meshes, PBR textures, skeletal DQS rigs, hitboxes, splines, sensor fusion, pose-graph SLAM, registration, IK/FK, screw decomposition, VKP1 compression, exact Kulisch/Freivalds/Mahler numerics, 0-mul valuation RBF filtering, greedy SE(3) MITM search, or S2 search.
---

# VÆKTOR SE(3) Engine Skill

Certified zero-dependency Float64 `SE(3)` toolkit (`v3.12.0`).

## Backend Selection

| Target | Entry Point | Use When |
| :--- | :--- | :--- |
| **ESM Toolkit (Node + Browser)** | `engine/index.mjs` (`engine/index.d.ts`, `18/18` mirror `docs/engine/*.mjs`) | Reusable JS/TS apps, **`img-to-vaektor.mjs`** (SOLID Image-to-3D PBR pipeline + Pareto frontier + lossless PNG-textured GLB/HTML/OBJ/ESM), IK/FK rigs, pose converters, codec (`vkp1-codec.mjs`), **`portal-bridge.mjs` & `audio-mixer.mjs`** (Gold Saucer `arcade.html`, GP/`D→SSS`/quests, SHA-256 receipts, music↔voice ducking), **`xl-simd.mjs`** (zero-copy WASM32 SIMD128 swarm), `S^3` filter, `S2` search (+ auto-tuner), zero-alloc WASM batches, **`exact-numerics.mjs`, `valuation-filter.mjs`, `se3-mitm.mjs`**, **`rigid-fracture.mjs`, `crowd-traffic.mjs`, `mesh-ops.mjs`, `procedural-textures.mjs`, `skeletal-rig.mjs`, `hitboxes.mjs`, `cloth.mjs`, `particles.mjs`, `camera-director.mjs`, `world-graph.mjs`, `rpg-systems.mjs`, `scene-blueprint.mjs`**, plus **Top 10 Must-Haves** (`docs/TOP10_MUST_HAVES.md`) |
| **ImgToVÆKTOR Studio, Arena & CLI** | `docs/img-to-vaektor.html` · `docs/rigmesh-arena.html` · `scripts/img-to-vaektor.mjs` | Zero-Three.js Image/`.glb`→3D PBR Studio (**8 modes** incl. **`articulated`** RigMesh-3D w/ **4 skeleton archetypes**: `humanoid` 20b/6p/5c, `winged` 26b/8p/7c, `mech` 22b/8p/7c, `quadruped` 20b/7p/6c, **`holostack`** 360° chord-tomography & **`voxel-tomo`** 3D culled, Back-View dual atlas, **9 presets** incl. `vanguard-sentinel`, `aurelia-seraph`, `titan-ix`, `fenrir-07`, **`XL SIMD`** toggle, Three.js DIP copy, Pareto auto-pick, hotkeys `1–8`), live **Obsidian Citadel** multi-skeleton arena (`docs/rigmesh-arena.html`, 4 rigs / 88b / 29p / 25c), & CLI (`--skeleton`, `--back`, `--force-auto-skin`, `--no-animations`, `--mode`, `--slices`, `--xl`, `--three`, `--pareto`, `--out`, `--glb`, `--obj`, `--json`) |
| **Gold Saucer Arcade & GDDs** | `docs/arcade.html` · `docs/games/**` · `docs/gdd/README.md` | 10-attraction zero-CDN hub across 3 wings (incl. **AETHER DRIFT** & **HELIOS-IX**), 4 original games (**AETHER DRIFT**, **Ashen Veil**, **Neon Coven**, **Amber Vigil**), shared GP / `D→SSS` / 8 quests, **11 French GDDs** |
| **AETHER DRIFT 3D Action Game** | `docs/aether-drift.html` · `docs/aether-drift/*.mjs` | Playable 0-Three.js Raw WebGL2 HDR 6-DOF orbital interceptor (`vaektor.wasm` FP64, `2,048` XL SIMD128 drones/shards, `AEGIS-ZERO` boss w/ 4 breakable pylons, `VKP1` ghost replay, `SHA-256` receipt) |
| **HELIOS-IX Photoreal Showcase** | `docs/helios-showcase.html` · `docs/helios-showcase/*.mjs` | Bespoke 0-Three.js Raw WebGL2 cathedral orbital foundry (2048px PCF, planar wet reflections, GGX+clearcoat, blackbody core, god-rays, Dual-Kawase HDR bloom, Bokeh DoF, `8,192` XL SIMD128 drones, `3.44%` desktop / `5.5%` mobile HUD) |
| **Raw WebGL2 + GLB 2.0 Renderer** | `docs/vaektor-gl2.mjs`, `docs/vaektor-glb.mjs` (`docs/vaektor-engine-lab.html`) | Zero-Three.js PBR/HDR scenes: half-res SSAO + bilateral blur, volumetric fog + light shafts, jittered bokeh DoF, ACES color grading presets, **Subsurface Scattering (`uSss`, `uSssCol`, `uSssDistort`)**, standalone GLB 2.0 loader + auto-rigger (`battle_pose`/`a_pose`) + GPU DQS cel/PBR/ink renderer, instanced particles, wireframe hitbox debugger |
| **Original Arcade Games** | `docs/arcade.html`, `docs/games/ashen-veil/`, `docs/games/neon-coven/`, `docs/games/amber-vigil/` | Zero-CDN Gold Saucer hub (`portal-bridge.mjs`, `audio-mixer.mjs`, `vkp1-codec.mjs`), 4v4 arena + VKP1 replays, de-monolithized deckbuilder (`402.9 KiB`), and 4-lang narrative tavern RPG |
| **Stdio MCP `2025-06-18` Server** | `mcp/vaektor-mcp.mjs` (`.mcp.json`, `mcp/setup.mjs`) | AI agents calling **40 read-only tools**, **13 `vaektor://` resources**, or **7 workflow prompts** |
| **Zero-Import WASM** | `release/vaektor.wasm` (`11 054 B`, `0` imports) | Sandboxed freestanding FP64 kernels (Node, Browser, Python `wasmtime`) |
| **Certified C99 Core** | `release/vaektor.c` + `release/vaektor.h` | Frozen 6-function FP64 ABI, zero heap, `kernel-forge` S1 certified polynomials |
| **Opt-in C99 FP32 Fast** | `release/vaektor_fast_f32.h` | Lossy FP32 CSE fast path (`|θ| ≤ 1 rad`, `< 1e-4` err); never replace FP64 ABI |
| **C99 S2 Exact Search** | `release/vaektor_s2_bnb.h` | Header-only AABB + `S^3` cone branch-and-bound with `XPv4-ADAPTIVE` guard |
| **CUDA (`DGX Spark GB10`)** | `cuda/vaektor_se3_cuda.cu` | GPU batch `SE(3)` + `S2` B&B (`nvcc` CI green; physical `GB10 sm_121` pending receipt) |
| **Xeno-lang (`XL v2.0.0 / v2.1.0`)** | `xl/vaektor_se3_batch.xl` · `xl/vaektor_swarm_f32.xl` · `xl/vaektor_holostack.xl` · `docs/vaektor-xl-simd.wasm` · `docs/vaektor-xl-holostack.wasm` · `docs/vaektor-holostack.wgsl` | FP64 `@no_alloc`/`@no_io` receipt `17c555e5...` + `2 879 B` swarm SIMD128 & `6 494 B` (`6.3 KB`) HoloStack-3D SIMD128 (`0` imports, `3.88×–5.09×` PBR, `3.16×` tomo, `@workgroup_size(64)` WGSL, C99 0-warning) |

## Conventions (Verbatim)

- **Twist (`6`)**: `[rho_x, rho_y, rho_z, phi_x, phi_y, phi_z]` — translation part `rho` first, rotation vector `phi` second (radians, right-handed).
- **Pose (`7`)**: `[qw, qx, qy, qz, tx, ty, tz]` — scalar-first unit quaternion `w,x,y,z` followed by translation `tx,ty,tz`.
- **External formats**: use `vaektor_convert_pose` (MCP) or `xyzwToPose`/`poseToXyzw`/`poseToMatrix4`/`matrix4ToPose`/`eulerToQuat`/`quatToEuler`/`axisAngleToQuat`/`quatToAxisAngle` (`engine/index.mjs`).
- **6×6 Left Jacobian**: row-major `Float64Array(36)`.

## MCP Server (`mcp/vaektor-mcp.mjs`, MCP `2025-06-18`)

- **Auto-discovery**: root `.mcp.json` uses portable `./mcp/vaektor-mcp.mjs`.
- **Setup & Doctor**: `npm run mcp:doctor` · `node mcp/setup.mjs --config <client>` · `node mcp/setup.mjs --install <client> [--write]` (`antigravity`, `claude-code`, `claude-desktop`, `cursor`, `windsurf`, `vscode`, `codex`, `generic`).
- **40 Tools** (all annotated `readOnlyHint: true`, `outputSchema`, compact JSON):
  - Core (14): `vaektor_info`, `vaektor_se3_exp`, `vaektor_se3_log`, `vaektor_se3_jacobian`, `vaektor_se3_compose`, `vaektor_se3_interpolate`, `vaektor_ik_2bone`, `vaektor_fk_chain`, `vaektor_pose_codec`, `vaektor_s2_nearest_pose`, `vaektor_s3_filter`, `vaektor_convert_pose`, `vaektor_pipeline` (up to 32 steps via `$prev` / `$step[i].field`), `vaektor_verify_selfcheck`.
  - Top 10 & Native Subsystems (13): `vaektor_se3_spline`, `vaektor_frechet_mean`, `vaektor_register_points`, `vaektor_chain_ik`, `vaektor_pose_graph`, `vaektor_screw_decompose`, `vaektor_dual_quat`, `vaektor_trajectory_diff`, `vaektor_rigid_fracture`, `vaektor_crowd_step`, `vaektor_rig_evaluate`, `vaektor_hitbox_check`, `vaektor_cloth_step`.
  - Reusable Game & Scene Builders (7): `vaektor_camera_director`, `vaektor_world_layout`, `vaektor_rpg_simulate`, `vaektor_glb_inspect`, `vaektor_mesh_generate`, `vaektor_particle_sim`, `vaektor_scene_scaffold`.
  - Algebraic Jewels & Exact Search (5): `vaektor_se3_mitm_search`, `vaektor_exact_numerics`, `vaektor_freivalds_verify`, `vaektor_valuation_rbf_filter`, `vaektor_se3_mitm_benchmark`.
  - ImgToVÆKTOR (1): `vaektor_img_to_scene`.
- **13 Resources**: `vaektor://receipt`, `vaektor://claims`, `vaektor://abi`, `vaektor://skill`, `vaektor://conventions`, `vaektor://engine-types`, `vaektor://readme`, `vaektor://gl2-engine`, `vaektor://glb-engine`, `vaektor://game-systems`, `vaektor://examples`, `vaektor://top10`, `vaektor://algebraic-jewels`.
- **7 Prompts**: `se3_gauss_newton_docking`, `ik_fk_rig_pipeline`, `s3_imu_outlier_healing`, `s2_pose_memory_search`, `vaektor_audit_verify`, `build_vaektor_game_scene`, `expand_vaektor_world`.
- Supports NDJSON, multi-header `Content-Length` framing, and JSON-RPC 2.0 batch arrays.
- Self-healing error codes: `SINGULARITY_2PI`, `INVALID_VECTOR_LENGTH`, `NON_FINITE_NUMBER`, `INVALID_ROTATION_MATRIX`, `PIPELINE_REF_ERROR`, `IMAGE_IO_ERROR`, `IMAGE_DECODE_ERROR`, `INVALID_ARGUMENT`.

## Mandatory Invariants & Pitfalls

1. **Freeze `release/` & `SHA256SUMS`**: Never modify `release/*` or `SHA256SUMS` for engine/app/tooling work (`301/301 OK`).
2. **Zero-Import WASM**: `release/vaektor.wasm` must stay `0` external imports (`11 054 B`).
3. **`Float64Array` in `release/index.mjs`**: Direct calls to `release/index.mjs` require `Float64Array`; `loadVaektorWasm()` and `engine/*.mjs` accept any `ArrayLike<number>`.
4. **Singularity at `θ = 2πk`**: `jacobianInverse` throws `RangeError` (`rc=-2`) when `|sin(θ/2)| < 1e-12`; MCP returns `isError: true` with `code: "SINGULARITY_2PI"`.
5. **Canonical `θ = π` Sign**: `q` and `-q` are pose-equivalent; `w == 0` → first nonzero vector component `>= 0`.
6. **FP32 Isolation**: Never substitute `vaektor_fast_f32.h` for the certified FP64 ABI (`vaektor.h`).

## Verification Commands

```bash
node --check engine/*.mjs mcp/*.mjs
npm test
npm run cert:fuzz
npm run mcp:doctor
sha256sum -c SHA256SUMS --quiet
node release/verify_production_cert.mjs
```
