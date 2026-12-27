---
name: vaektor-engine
description: Operate the VÆKTOR SE(3) Lie algebra engine across Node/Browser ESM (engine/, incl. Top 10 spline/Fréchet/registration/N-link IK/SE3-EKF/pose-graph/screw/DQS/fuzzer/seekable-VKP1 plus rigid-fracture, crowd-traffic, mesh-ops, procedural-textures, skeletal-rig, hitboxes, cloth, particles), Raw WebGL2 depth/PBR/SSS/DQS/PostFX renderer (docs/vaektor-gl2.mjs: volumetric fog, SSAO, bokeh DoF, color grading, SSS, particles, hitboxes), zero-dependency stdio MCP 2025-06-18 server (mcp/vaektor-mcp.mjs, 27 tools / 10 resources / 5 prompts), setup/doctor CLI (mcp/setup.mjs), freestanding zero-import FP64 WASM (release/vaektor.wasm), C99 ABI/FP32/S2 headers, CUDA, and Xeno-lang. Use when computing SE(3) exp/log/6x6 Jacobians, rigid-body composition, fracture/crowd/cloth/particle sims, meshes, PBR textures, skeletal DQS rigs, hitboxes, splines, sensor fusion, pose-graph SLAM, registration, IK/FK, screw decomposition, VKP1 compression, or S2 search.
---

# VÆKTOR SE(3) Engine Skill

Certified zero-dependency Float64 `SE(3)` toolkit (`v3.12.0`).

## Backend Selection

| Target | Entry Point | Use When |
| :--- | :--- | :--- |
| **ESM Toolkit (Node + Browser)** | `engine/index.mjs` (`engine/index.d.ts`, mirror `docs/engine/*.mjs`) | Reusable JS/TS apps, IK/FK rigs, pose converters, codec, `S^3` filter, `S2` search, zero-alloc WASM batches, **`rigid-fracture.mjs`, `crowd-traffic.mjs`, `mesh-ops.mjs`, `procedural-textures.mjs`, `skeletal-rig.mjs`, `hitboxes.mjs`, `cloth.mjs`, `particles.mjs`**, plus **Top 10 Must-Haves** (`docs/TOP10_MUST_HAVES.md`) |
| **Raw WebGL2 Renderer** | `docs/vaektor-gl2.mjs` (`docs/vaektor-engine-lab.html`) | Zero-Three.js PBR/HDR scenes: half-res SSAO + bilateral blur, volumetric fog + light shafts, jittered bokeh DoF, ACES color grading presets, **Subsurface Scattering (`uSss`, `uSssCol`, `uSssDistort`)**, textured meshes, GPU DQS skinning, instanced particles, wireframe hitbox debugger |
| **Three.js r170 RPG/Fight/Boss Demos** | `docs/secret-of-levier-ia.html`, `docs/naruto-vs-goku.html`, `docs/goku-vs-biomech.html`, `docs/goku-ss4.html` | Zero-build, zero-CDN **Secret of Levier-IA · Chapitre I** HD-2D painted Action RPG (27.5 s CinemaScope VOSTFR JP Opening Cutscene w/ `SE(3)` B-Spline camera, **touch-rotatable batched `SE(3)` 3D Ring Command**, mobile portrait/landscape thumb-arc HUD, GPU sprite anims `uSquash/uShear/uBreath/uFloatY`, interactive wind+hero-rustle grass, 4 zones, Lore Stele + banter whispers, Yoann ↔ Romain swap, Perfect Parry, 2-Seal Barrier, Tilt-Shift DoF, 2 crossfading OSTs + spatial ambience, 16 Levier-IA JP voices, Game Over / Checkpoint Retry, Rank S/SS/SSS) + anime cel shaders w/ SSS (`uSssStrength`, `uSssColor`), 26 repo-wide JP voices (`ja-JP-KeitaNeural` / `ja-JP-NanamiNeural`) |
| **Stdio MCP `2025-06-18` Server** | `mcp/vaektor-mcp.mjs` (`.mcp.json`, `mcp/setup.mjs`) | AI agents calling **27 read-only tools**, **10 `vaektor://` resources**, or **5 workflow prompts** |
| **Zero-Import WASM** | `release/vaektor.wasm` (`11 054 B`, `0` imports) | Sandboxed freestanding FP64 kernels (Node, Browser, Python `wasmtime`) |
| **Certified C99 Core** | `release/vaektor.c` + `release/vaektor.h` | Frozen 6-function FP64 ABI, zero heap, `kernel-forge` S1 certified polynomials |
| **Opt-in C99 FP32 Fast** | `release/vaektor_fast_f32.h` | Lossy FP32 CSE fast path (`|θ| ≤ 1 rad`, `< 1e-4` err); never replace FP64 ABI |
| **C99 S2 Exact Search** | `release/vaektor_s2_bnb.h` | Header-only AABB + `S^3` cone branch-and-bound with `XPv4-ADAPTIVE` guard |
| **CUDA (`DGX Spark GB10`)** | `cuda/vaektor_se3_cuda.cu` | GPU batch `SE(3)` + `S2` B&B (`nvcc` CI green; physical `GB10 sm_121` pending receipt) |
| **Xeno-lang (`XL v1.8.0`)** | `xl/vaektor_se3_batch.xl` | Multi-target C99/WASM/CUDA `(B, C, D)` batch kernel |

## Conventions (Verbatim)

- **Twist (`6`)**: `[rho_x, rho_y, rho_z, phi_x, phi_y, phi_z]` — translation part `rho` first, rotation vector `phi` second (radians, right-handed).
- **Pose (`7`)**: `[qw, qx, qy, qz, tx, ty, tz]` — scalar-first unit quaternion `w,x,y,z` followed by translation `tx,ty,tz`.
- **External formats**: use `vaektor_convert_pose` (MCP) or `xyzwToPose`/`poseToXyzw`/`poseToMatrix4`/`matrix4ToPose`/`eulerToQuat`/`quatToEuler`/`axisAngleToQuat`/`quatToAxisAngle` (`engine/index.mjs`).
- **6×6 Left Jacobian**: row-major `Float64Array(36)`.

## MCP Server (`mcp/vaektor-mcp.mjs`, MCP `2025-06-18`)

- **Auto-discovery**: root `.mcp.json` uses portable `./mcp/vaektor-mcp.mjs`.
- **Setup & Doctor**: `npm run mcp:doctor` · `node mcp/setup.mjs --config <client>` · `node mcp/setup.mjs --install <client> [--write]` (`antigravity`, `claude-code`, `claude-desktop`, `cursor`, `windsurf`, `vscode`, `codex`, `generic`).
- **27 Tools** (all annotated `readOnlyHint: true`, `outputSchema`, compact JSON):
  - Core (14): `vaektor_info`, `vaektor_se3_exp`, `vaektor_se3_log`, `vaektor_se3_jacobian`, `vaektor_se3_compose`, `vaektor_se3_interpolate`, `vaektor_ik_2bone`, `vaektor_fk_chain`, `vaektor_pose_codec`, `vaektor_s2_nearest_pose`, `vaektor_s3_filter`, `vaektor_convert_pose`, `vaektor_pipeline` (up to 32 steps via `$prev` / `$step[i].field`), `vaektor_verify_selfcheck`.
  - Top 10 & Native Subsystems (13): `vaektor_se3_spline`, `vaektor_frechet_mean`, `vaektor_register_points`, `vaektor_chain_ik`, `vaektor_pose_graph`, `vaektor_screw_decompose`, `vaektor_dual_quat`, `vaektor_trajectory_diff`, `vaektor_rigid_fracture`, `vaektor_crowd_step`, `vaektor_rig_evaluate`, `vaektor_hitbox_check`, `vaektor_cloth_step`.
- **10 Resources**: `vaektor://receipt`, `vaektor://claims`, `vaektor://abi`, `vaektor://skill`, `vaektor://conventions`, `vaektor://engine-types`, `vaektor://readme`, `vaektor://gl2-engine`, `vaektor://examples`, `vaektor://top10`.
- **5 Prompts**: `se3_gauss_newton_docking`, `ik_fk_rig_pipeline`, `s3_imu_outlier_healing`, `s2_pose_memory_search`, `vaektor_audit_verify`.
- Supports NDJSON, multi-header `Content-Length` framing, and JSON-RPC 2.0 batch arrays.
- Self-healing error codes: `SINGULARITY_2PI`, `INVALID_VECTOR_LENGTH`, `NON_FINITE_NUMBER`, `INVALID_ROTATION_MATRIX`, `PIPELINE_REF_ERROR`, `INVALID_ARGUMENT`.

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
