---
name: vaektor-engine
description: Operate the VÆKTOR SE(3) Lie algebra engine (v3.13.0) across Node/Browser ESM (39/39 byte-identical docs/engine/*.mjs mirrors incl. Human Motion & BVH/Ajian JSON codec, Top 200 Inédits modules se3-control/geometry-pro/anim-graph/physics-world/color-lighting/music-dsp/xl-physics, Top 10, Grok-5 craft modules, Megascans/RaySynapse/meshlets, img-to-vaektor/RigMesh-3D w/ 12 exporters incl. BVH/USDA/Babylon/WebGPU WGSL/RaySynapse/Unity C#/Godot 4 GDScript, pure-JS RFC 8032 Ed25519 receipts, INT8 BVH frustum culling, portal-bridge w/ 15 flagship labs), Raw WebGL2 HDR renderer (docs/vaektor-gl2.mjs) and hardened standalone GLB 2.0 + DQS loader (docs/vaektor-glb.mjs), zero-dependency stdio MCP 2025-06-18 server (mcp/vaektor-mcp.mjs, 64 tools / 18 resources / 11 prompts), setup/doctor CLI (mcp/setup.mjs), freestanding zero-import FP64 WASM (release/vaektor.wasm), XL WASM32 SIMD128 (vaektor-xl-simd, vaektor-xl-holostack, vaektor-chrono-xl, vaektor-craft-xl, vaektor-physics-xl), C99 ABI/FP32/S2 headers, and CUDA. Use when choreographing/auditing 51-joint human motion or BVH/Ajian JSON clips, converting images/.glb to 3D PBR/GLB/HTML/USDA/Babylon/WebGPU/Unity/Godot/BVH, computing SE(3) exp/log/6x6 Jacobians/control/IK, building zero-CDN interactive craft pages, running physics/geometry/color/audio DSP, signing/verifying Ed25519 receipts, or operating VÆKTOR MCP tools.
---

# VÆKTOR SE(3) Engine Skill

Certified zero-dependency Float64 `SE(3)` toolkit (`v3.13.0`).

## Backend Selection

| Target | Entry Point | Use When |
| :--- | :--- | :--- |
| **ESM Toolkit (Node + Browser)** | `engine/index.mjs` (`engine/index.d.ts`, `39/39` mirror `docs/engine/*.mjs`) | Reusable JS/TS apps, Human Motion (`human-motion.mjs`, `bvh-codec.mjs`), Top 200 Inédits (`se3-control.mjs`, `geometry-pro.mjs`, `anim-graph.mjs`, `physics-world.mjs`, `color-lighting.mjs`, `music-dsp.mjs`, `xl-physics.mjs`), **`img-to-vaektor.mjs`** (`12` exporters: `glb`, `obj`, `esm`, `html`, `three-js`, `unity`, `godot`, `raysynapse`, `usda`, `babylon`, `webgpu`, `bvh`), **`ed25519-receipt.mjs`**, **`frustum-cull.mjs`**, **Grok-5 craft modules** (`foley-synth.mjs`, `craft-tokens.mjs`, `sim-kernels.mjs`, `shader-craft.mjs`), `procedural-textures.mjs` (`12` kinds), `scene-blueprint.mjs` (`9` templates incl. `webgpu-compute-sim`, `robotics-digital-twin`), `visual-oracle.mjs` (`auditCraftHtml` + batch), `portal-bridge.mjs` (`SHOWCASE_DIRECTORY` `15` labs), plus IK/FK rigs, `vkp1-codec.mjs`, `audio-mixer.mjs`, `xl-simd.mjs`, `exact-numerics.mjs`, `valuation-filter.mjs`, `se3-mitm.mjs`, `crowd-traffic.mjs`, `mesh-ops.mjs`, `skeletal-rig.mjs`, `hitboxes.mjs`, `particles.mjs`, `camera-director.mjs`, `world-graph.mjs`, `rpg-systems.mjs`, `render-passes.mjs`, `meshlet-clusters.mjs`, `chrono-xl.mjs`, `webgpu-meshlets.mjs`, and **Top 10 Must-Haves** (`docs/TOP10_MUST_HAVES.md`) |
| **CHRONO AETHER (Flagship JRPG)** | `docs/chrono-aether.html` · `docs/chrono-aether/*.mjs` | Zero-Three.js 8-zone JRPG integrating `motion-director.mjs` (6 certified 51→20 `100/100` clips + 1-click `.bvh` export), `fx-sim.mjs` (Verlet banners + `48×48` ripples + physical era lighting + thin-film shaders), all 3 XL WASM kernels (`chrono-xl`, `craft-xl`, `physics-xl`), tactile 6-surface foley/Karplus-Strong/ModalBar audio, `SE(3)` spring camera + hitstop/parry, AgX/ACES/Astral grades |
| **Human Motion Lab** | `docs/motion-lab.html` · `docs/motion-lab/*.mjs` · `.agents/skills/vaektor-human-motion/SKILL.md` | 51-joint procedural choreography, curved locomotion, 8-metric physics oracle, drag-and-drop BVH/Ajian JSON, `51↔20` RigMesh-3D X-mirror toggle, Canvas2D fallback |
| **The House Always Wins (Cinema + Play Duel)** | `docs/house-always-wins.html` · `docs/house-always-wins/*.mjs` · `scripts/export-house-always-wins-bundle.mjs` | 78s 13-beat Director's Cut + interactive `PLAY DUEL` (`combat-sim.mjs`, 3-phase AI, Perfect Parry/Saber Lock, Kinetic Push blasting 36/6/32 props, `D→SSS`, mobile touch HUD), live `Cast` PNG/JPG/WebP/`.glb` hot-swap, `Export` modal (`GLB`/`HTML`/`Unity .cs`/`Godot .gd`/Web Launcher), portable web bundle CLI (`--check` / `--out`) |
| **ImgToVÆKTOR Studio, Arena & CLI** | `docs/img-to-vaektor.html` · `docs/rigmesh-arena.html` · `scripts/img-to-vaektor.mjs` | Zero-Three.js Image/`.glb`→3D PBR Studio (**8 modes** incl. `articulated` RigMesh-3D w/ 4 skeleton archetypes: `humanoid`/`winged`/`mech`/`quadruped`, `holostack`, `voxel-tomo`, Back-View dual atlas, **9 presets**, `XL SIMD`, Three.js DIP, Pareto auto-pick), live **Obsidian Citadel** multi-skeleton arena, & CLI |
| **Character Factory Runbook** | `.agents/skills/vaektor-character-factory/SKILL.md` | Full dual-view A-pose generation, cutout (`--no-inner-white`), `RigMesh-3D` PBR/IBL calibration, `rig-worker.mjs` off-thread streaming, weapon attachment, and mandatory 360° live WebGL2 QA |
| **Human Motion Runbook** | `.agents/skills/vaektor-human-motion/SKILL.md` | 51-joint kinematics (`WXYZ ↔ XYZW`), BVH/Ajian JSON I/O, `SO(3)` mirror conjugation to 20-bone `RigMesh-3D`, IK/locomotion anti-pop invariants, 8-metric physics oracle, and MIT clean-room boundary |
| **Gold Saucer Arcade & GDDs** | `docs/arcade.html` · `docs/games/**` · `docs/gdd/README.md` | 10-attraction zero-CDN hub across 3 wings (incl. **AETHER DRIFT**, **HELIOS-IX**, **Ashen Veil**, **Neon Coven**, **Amber Vigil**), shared GP / `D→SSS` / 8 quests, **11 French GDDs** |
| **Raw WebGL2 + GLB 2.0 Renderer** | `docs/vaektor-gl2.mjs`, `docs/vaektor-glb.mjs` (`docs/vaektor-engine-lab.html`) | Zero-Three.js PBR/HDR scenes: half-res SSAO, volumetric fog + light shafts, jittered bokeh DoF, ACES + 8 color-grade presets, SSS, `createGL2WithFallback`, `PostFX.dispose()`, `geoIcosahedron`/`geoSuperellipsoid`, `getGL2Capabilities`, `createTimerQueryPool`, hardened GLB 2.0 loader + auto-rigger + GPU DQS + idempotent `dispose()` |
| **Stdio MCP `2025-06-18` Server** | `mcp/vaektor-mcp.mjs` (`.mcp.json`, `mcp/setup.mjs`) | AI agents calling **64 read-only tools**, **18 `vaektor://` resources**, or **11 workflow prompts** |
| **Zero-Import WASM** | `release/vaektor.wasm` (`11 054 B`, `0` imports) | Sandboxed freestanding FP64 kernels (Node, Browser, Python `wasmtime`) |
| **Certified C99 Core** | `release/vaektor.c` + `release/vaektor.h` | Frozen 6-function FP64 ABI, zero heap, `kernel-forge` S1 certified polynomials |
| **Opt-in C99 FP32 Fast** | `release/vaektor_fast_f32.h` | Lossy FP32 CSE fast path (`|θ| ≤ 1 rad`, `< 1e-4` err); never replace FP64 ABI |
| **C99 S2 Exact Search** | `release/vaektor_s2_bnb.h` | Header-only AABB + `S^3` cone branch-and-bound with `XPv4-ADAPTIVE` guard |
| **CUDA (`DGX Spark GB10`)** | `cuda/vaektor_se3_cuda.cu` | GPU batch `SE(3)` + `S2` B&B (`nvcc` CI green; physical `GB10 sm_121` pending receipt) |
| **Xeno-lang (`XL v2.6.1` sync / CI `v2.0.0`)** | `xl/vaektor_se3_batch.xl` · `xl/vaektor_swarm_f32.xl` · `xl/vaektor_holostack.xl` · `xl/vaektor_chrono_sim.xl` · `xl/vaektor_craft_sim.xl` · `xl/vaektor_physics_xl.xl` · `docs/vaektor-xl-simd.wasm` · `docs/vaektor-xl-holostack.wasm` · `docs/vaektor-chrono-xl.wasm` · `docs/vaektor-craft-xl.wasm` · `docs/vaektor-physics-xl.wasm` · `xl/vaektor_physics_xl.wgsl` | `xl.mind.se3.receipt.v1` Ed25519 parity + CI FP64 `@no_alloc`/`@no_io` receipt `17c555e5...` + `2 879 B` swarm SIMD128, `6 494 B` HoloStack-3D SIMD128, `2.8 KB` Chrono XL SIMD128 (`npm run build:xl:chrono`, `0` imports), `4 086 B` Craft Sim SIMD128 (`wave` + `chladni`), & `2 946 B` Physics XL SIMD128 (`verlet` + `particle_field`, `0` imports, `@workgroup_size(64)` WGSL) |

## Conventions (Verbatim)

- **Twist (`6`)**: `[rho_x, rho_y, rho_z, phi_x, phi_y, phi_z]` — translation part `rho` first, rotation vector `phi` second (radians, right-handed).
- **Pose (`7`)**: `[qw, qx, qy, qz, tx, ty, tz]` — scalar-first unit quaternion `w,x,y,z` followed by translation `tx,ty,tz`.
- **External formats**: use `vaektor_convert_pose` (MCP) or `xyzwToPose`/`poseToXyzw`/`poseToMatrix4`/`matrix4ToPose`/`eulerToQuat`/`quatToEuler`/`axisAngleToQuat`/`quatToAxisAngle` (`engine/index.mjs`).
- **6×6 Left Jacobian**: row-major `Float64Array(36)`.

## MCP Server (`mcp/vaektor-mcp.mjs`, MCP `2025-06-18`)

- **Auto-discovery**: root `.mcp.json` uses portable `./mcp/vaektor-mcp.mjs`.
- **Setup & Doctor**: `npm run mcp:doctor` (also verifies `vaektor-craft-xl.wasm` & `vaektor-physics-xl.wasm` `0` imports) · `node mcp/setup.mjs --config <client>` · `node mcp/setup.mjs --install <client> [--write]` (`antigravity`, `claude-code`, `claude-desktop`, `cursor`, `windsurf`, `vscode`, `codex`, `generic`).
- **64 Tools** (all annotated `readOnlyHint: true`, `outputSchema`, compact JSON):
  - Core (14): `vaektor_info`, `vaektor_se3_exp`, `vaektor_se3_log`, `vaektor_se3_jacobian`, `vaektor_se3_compose`, `vaektor_se3_interpolate`, `vaektor_ik_2bone`, `vaektor_fk_chain`, `vaektor_pose_codec`, `vaektor_s2_nearest_pose`, `vaektor_s3_filter`, `vaektor_convert_pose`, `vaektor_pipeline` (up to 32 steps via `$prev` / `$step[i].field`), `vaektor_verify_selfcheck`.
  - Top 10 & Native Subsystems (13): `vaektor_se3_spline`, `vaektor_frechet_mean`, `vaektor_register_points`, `vaektor_chain_ik`, `vaektor_pose_graph`, `vaektor_screw_decompose`, `vaektor_dual_quat`, `vaektor_trajectory_diff`, `vaektor_rigid_fracture`, `vaektor_crowd_step`, `vaektor_rig_evaluate`, `vaektor_hitbox_check`, `vaektor_cloth_step`.
  - Reusable Game & Scene Builders (11): `vaektor_camera_director`, `vaektor_world_layout`, `vaektor_rpg_simulate`, `vaektor_glb_inspect`, `vaektor_mesh_generate`, `vaektor_particle_sim`, `vaektor_scene_scaffold` (`9` templates), `vaektor_frustum_cull`, `vaektor_megascans_inspect`, `vaektor_visual_oracle`, `vaektor_meshlet_build`.
  - Algebraic Jewels, Receipts & Exact Search (6): `vaektor_se3_mitm_search`, `vaektor_exact_numerics`, `vaektor_freivalds_verify`, `vaektor_valuation_rbf_filter`, `vaektor_se3_mitm_benchmark`, `vaektor_receipt_verify`.
  - ImgToVÆKTOR (1): `vaektor_img_to_scene` (supports `includeCode`, `includeThreeJs`, `includeHtml`, `includeObj`, `includeUnity`, `includeGodot`, `includeRaySynapse`, `includeGlbBase64`).
  - Grok-5 Craft & Simulation (5): `vaektor_craft_audit`, `vaektor_foley_recipe`, `vaektor_craft_tokens`, `vaektor_sim_kernel_step`, `vaektor_bake_craft_texture`.
  - Top 200 Inédits & Physics XL (10): `vaektor_se3_ekf_step`, `vaektor_se3_fuzz_cert`, `vaektor_se3_control`, `vaektor_geometry_pro`, `vaektor_anim_graph`, `vaektor_physics_step`, `vaektor_color_lighting`, `vaektor_music_dsp`, `vaektor_export_asset` (`12` exporters incl. `bvh`), `vaektor_xl_physics`.
  - Human Motion, Biomechanics & BVH (4): `vaektor_motion_compose`, `vaektor_motion_locomotion`, `vaektor_motion_check`, `vaektor_bvh_codec`.
- **18 Resources**: `vaektor://receipt`, `vaektor://claims`, `vaektor://abi`, `vaektor://skill`, `vaektor://conventions`, `vaektor://engine-types`, `vaektor://readme`, `vaektor://gl2-engine`, `vaektor://glb-engine`, `vaektor://game-systems` (`39` mirrors), `vaektor://examples` (`15` flagship demos), `vaektor://top10`, `vaektor://algebraic-jewels`, `vaektor://craft-playbook`, `vaektor://top200-catalog`, `vaektor://pbr-materials`, `vaektor://exporters-matrix` (`12` exporters), `vaektor://human-motion-guide`.
- **11 Prompts**: `se3_gauss_newton_docking`, `ik_fk_rig_pipeline`, `s3_imu_outlier_healing`, `s2_pose_memory_search`, `vaektor_audit_verify`, `build_vaektor_game_scene` (`9` templates), `expand_vaektor_world`, `audit_and_harden_html_page`, `design_robotics_controller`, `compose_interactive_audio_scene`, `choreograph_and_certify_human_motion`.
- Supports NDJSON, multi-header `Content-Length` framing, and JSON-RPC 2.0 batch arrays.
- Self-healing error codes: `SINGULARITY_2PI`, `INVALID_VECTOR_LENGTH`, `NON_FINITE_NUMBER`, `INVALID_ROTATION_MATRIX`, `PIPELINE_REF_ERROR`, `IMAGE_IO_ERROR`, `IMAGE_DECODE_ERROR`, `INVALID_ARGUMENT`.

## Mandatory Invariants & Pitfalls

1. **Freeze `release/`, `xl/` CI receipt & tags**: Never modify `release/*`, `SHA256SUMS`, `xl/vaektor_se3_batch.xl`, `xl/vaektor_se3_batch.facts.json` (CI `xl-v2-facts` pins `xeno-lang v2.0.0`), or frozen release tags (e.g. `v3.13.0`).
2. **Zero-Import WASM**: `release/vaektor.wasm` (`11 054 B`), `docs/vaektor-xl-simd.wasm` (`2 879 B`), `docs/vaektor-xl-holostack.wasm` (`6 494 B`), `docs/vaektor-chrono-xl.wasm` (`2.8 KB`, `npm run build:xl:chrono`), `docs/vaektor-craft-xl.wasm` (`4 086 B`, `npm run build:xl:craft`), and `docs/vaektor-physics-xl.wasm` (`2 946 B`, `npm run build:xl:physics`) must all stay `0` external imports.
3. **Mirror & Count Sync (`39/39`, `12`, `15`, `17`)**: Every `docs/engine/*.mjs` file must be byte-identical to `engine/<file>` (`diff -u` empty), zero `node:` or `../release/` imports, and no duplicate re-exports in `engine/index.mjs` (`sha256Hex` already comes from `exact-numerics.mjs`). Sync assertions when adding:
   - `docs/engine/*.mjs` mirror → `engine/game-systems.test.mjs` (`39`)
   - exporter or showcase → `engine/top200-core.test.mjs` (`12` exporters, `15` `SHOWCASE_DIRECTORY`; `ARCADE_CATALOG=10`, `PBR_TEXTURE_KINDS=12`, `BLUEPRINT_TEMPLATES=9`)
   - `docs/*.html` page → `engine/top200-html-gates.test.mjs` (`17`) + `npm run audit:html`
4. **MCP Count Sync (`64/18/11`)**: When adding a tool/resource/prompt, update BOTH `mcp/setup.mjs` (`report.counts.tools` / `resources` / `prompts`) AND `mcp/mcp.test.mjs` (`tools/list`, `--help`, `--doctor`, **including test title strings**).
5. **BVH Conservative Leaf Size**: `cullBVHFrustum` defaults to `leafSize = 4`; pass `leafSize: 1` when unit-testing small item counts (`<= 4`) for exact culling.
6. **Per-Character Rig Calibration**: Never edit `engine/img-to-vaektor/articulated-rig.mjs` for single-character neck/face seams — bump `resolution`, apply a collar alpha notch, and tuck the `neck` `jointCaps` submesh in the scene loader.
7. **Strict IP Hygiene**: Zero third-party trademarks inside `bahira/Vaektor`.
8. **Math Safety**: `Float64Array` in `release/index.mjs`; guard `θ = 2πk` (`SINGULARITY_2PI`); canonical `θ = π` sign; never replace FP64 ABI with `vaektor_fast_f32.h`.

## Verification Commands

```bash
node --check engine/*.mjs mcp/*.mjs
npm --prefix release test
node --test "examples/*.test.mjs" "engine/*.test.mjs" "mcp/*.test.mjs"
npm run audit:html
npm run bench:kernels
npm run cert:fuzz
node scripts/export-house-always-wins-bundle.mjs --check
npm run mcp:doctor
sha256sum -c SHA256SUMS --quiet
node release/verify_production_cert.mjs
```
