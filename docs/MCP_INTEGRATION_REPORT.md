# VÆKTOR MCP Integration Report (`v3.12.0` · MCP `2025-06-18`)

Complete audit, architecture upgrade, empirical benchmarks, and multi-client integration guide for the zero-dependency **VÆKTOR Model Context Protocol (MCP)** server ([`mcp/vaektor-mcp.mjs`](../mcp/vaektor-mcp.mjs)).

---

## 1. Audit Summary — Before vs After

| Dimension | Before (`2025-03-26`) | After (`2025-06-18`) | Impact for AI Agents |
| :--- | :--- | :--- | :--- |
| **MCP Protocol** | `2025-03-26`, `2024-11-05` | **`2025-06-18`**, `2025-03-26`, `2024-11-05` | Full compatibility across latest & legacy hosts |
| **`initialize.instructions`** | Missing | Concise layout, converter, pipeline, `θ=π`, `2πk` guide | Zero-shot correct conventions without reading docs |
| **Tool Metadata** | `inputSchema` only | `title`, `annotations` (`readOnlyHint`, `idempotentHint`, `destructiveHint: false`, `openWorldHint: false`), `outputSchema` on **40/40** tools | Auto-approval safe in strict IDEs + strict schema typing |
| **Tool Surface** | 11 tools | **40 tools** (Core 14 · Top 10 & Native Subsystems 13 · Game/Scene Builders 7 · Algebraic Jewels 5 · ImgToVÆKTOR `vaektor_img_to_scene` 1) | Full `engine/` + `imgToVaektor` + single-round-trip chaining |
| **Resources & Prompts** | 4 resources · 0 prompts | **13 resources** · **7 prompts** · `resources/templates/list` · `logging/setLevel` | Instant cheat-sheets, TS types, WebGL2/GLB engines & workflow macros |
| **Framing & Batching** | NDJSON + `Content-Length`-first only | NDJSON + **arbitrary-order multi-header `Content-Length`** + **JSON-RPC 2.0 batch arrays** | Never breaks on `Content-Type` header prefix or batch clients |
| **Output Token Efficiency** | Pretty-printed `JSON.stringify(result, null, 2)` | **Compact JSON** (`JSON.stringify(result)`) + `omitSeries` + `includeIntermediate: false` | **`-29.7%`** bytes on `1,000`-pose batch (`-59,016 B` measured) |
| **Error Recovery** | Plain `{ error: message }` | Structured `{ error, code, hint, example }` (`SINGULARITY_2PI`, `INVALID_VECTOR_LENGTH`, `NON_FINITE_NUMBER`, `INVALID_ROTATION_MATRIX`, `PIPELINE_REF_ERROR`, `IMAGE_IO_ERROR`, `IMAGE_DECODE_ERROR`, `INVALID_ARGUMENT`) | Agents self-correct on first retry |
| **Discovery & Setup** | Manual JSON edit | Root [`.mcp.json`](../.mcp.json) + CLI flags (`--help`, `--version`, `--selfcheck`, `--print-config`) + [`mcp/setup.mjs`](../mcp/setup.mjs) (`--config`, `--install`, `--doctor`) | Zero-friction onboarding across 8 MCP clients |

---

## 2. Empirical Measurements (`npm run mcp:doctor`)

Baseline protocol/latency measurements on Node **`v22.23.5`**, Linux x86-64, against freestanding zero-import `release/vaektor.wasm` (`11 054 B`, `0` imports, SHA-256 `fe6926ee3388eb345d635df5a716a58036afcefaadbe12788993cd5a0d6c556c`):

| Metric | Measured Value |
| :--- | ---: |
| Protocol Negotiated | **`2025-06-18`** (`instructions=true`) |
| Framing Probes | `NDJSON=true` · `MultiHeader+ContentLength=true` |
| Cold Start (process spawn → `initialize` response) | **`~57–81 ms`** |
| Tools / Resources / Prompts | **`40` / `13` / `7`** (`allToolsAnnotated=true`, `allToolsOutputSchema=true`) |
| `1,000`-Twist Batch (`vaektor_se3_exp`) stdio round-trip | **`~9.4 ms`** (**`~105k–107k poses/sec`**) |
| Compact vs Pretty JSON (`1,000`-pose payload) | **`139 808 B`** vs `198 824 B` (**`-59 016 B`, `-29.7%`**) |
| `VKP1` Codec (`2` poses base64) | **`39 B`** |
| Doctor Result | **`PASS`** (`errors=0`, `stderr=""`) |

### Per-Tool Stdio Round-Trip Latency (Baseline Core 14)

| Tool | Latency (`ms`) | Notes |
| :--- | ---: | :--- |
| `vaektor_fk_chain` | `0.751 ms` | 2-bone hierarchy |
| `vaektor_convert_pose` | `0.755 ms` | All 7 output formats from `vaektor` pose |
| `vaektor_pose_codec` | `0.780 ms` | `VKP1` delta encode (`2` poses) |
| `vaektor_se3_interpolate` | `0.785 ms` | Geodesic `t = [0, 0.5, 1]` |
| `vaektor_se3_log` | `0.801 ms` | Scalar `log(pose)` on `vaektor.wasm` |
| `vaektor_se3_jacobian` | `0.896 ms` | `6×6` `J_l⁻¹` on `vaektor.wasm` |
| `vaektor_ik_2bone` | `0.947 ms` | Analytic 3D IK (`< 1e-12` error) |
| `vaektor_se3_exp` | `1.088 ms` | Scalar `exp(twist)` at `θ = π` |
| `vaektor_pipeline` | `1.099 ms` | 2-step chain (`relative → log`, `includeIntermediate: false`) |
| `vaektor_s2_nearest_pose` | `1.115 ms` | `64`-pose clustered cloud, `pageSize=8`, `XPv4-ADAPTIVE` |
| `vaektor_se3_compose` | `1.142 ms` | `geodesic_distance` |
| `vaektor_verify_selfcheck` | `2.867 ms` | Full 6-point runtime check |
| `vaektor_info` | `4.006 ms` | Reads WASM SHA-256 + receipt + claims |
| `vaektor_s3_filter` | `6.769 ms` | `200`-step synthetic IMU stream + spike healing (`omitSeries: true`) |

---

## 3. Complete Tool Surface (`40` Tools)

All `40` tools are strictly read-only, side-effect-free, idempotent, and offline (`readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: false`) with explicit `outputSchema` (see [`mcp/README.md`](../mcp/README.md) for the full per-tool table):

- **Core (`14`)**: `vaektor_info`, `vaektor_se3_exp`, `vaektor_se3_log`, `vaektor_se3_jacobian`, `vaektor_se3_compose`, `vaektor_se3_interpolate`, `vaektor_ik_2bone`, `vaektor_fk_chain`, `vaektor_pose_codec`, `vaektor_s2_nearest_pose`, `vaektor_s3_filter`, `vaektor_convert_pose`, `vaektor_pipeline`, `vaektor_verify_selfcheck`.
- **Top 10 & Native Subsystems (`13`)**: `vaektor_se3_spline`, `vaektor_frechet_mean`, `vaektor_register_points`, `vaektor_chain_ik`, `vaektor_pose_graph`, `vaektor_screw_decompose`, `vaektor_dual_quat`, `vaektor_trajectory_diff`, `vaektor_rigid_fracture`, `vaektor_crowd_step`, `vaektor_rig_evaluate`, `vaektor_hitbox_check`, `vaektor_cloth_step`.
- **Reusable Game & Scene Builders (`7`)**: `vaektor_camera_director`, `vaektor_world_layout`, `vaektor_rpg_simulate`, `vaektor_glb_inspect`, `vaektor_mesh_generate`, `vaektor_particle_sim`, `vaektor_scene_scaffold`.
- **Algebraic Jewels & Exact Search (`5`)**: `vaektor_se3_mitm_search`, `vaektor_exact_numerics`, `vaektor_freivalds_verify`, `vaektor_valuation_rbf_filter`, `vaektor_se3_mitm_benchmark`.
- **ImgToVÆKTOR (`1`)**: **`vaektor_img_to_scene`** — strict runtime-validated Image-to-3D PBR builder (`imagePath` via `loadImageFileRGBA`, memory-only `imageBase64` via `decodeBase64ImageRGBA`, or `preset`), `5` reconstruction modes, Pareto frontier auto-picker (`lightweight` / `knee` / `high-fidelity`), `SE(3)` turntable poses, and lossless textured `.glb` / `.html` / `.obj` / ESM exports.

---

## 4. Resources (`13`) & Prompts (`7`)

**Resources:** `vaektor://receipt`, `vaektor://claims`, `vaektor://abi`, `vaektor://skill`, `vaektor://conventions`, `vaektor://engine-types`, `vaektor://readme`, `vaektor://gl2-engine`, `vaektor://glb-engine`, `vaektor://game-systems`, `vaektor://examples`, `vaektor://top10`, `vaektor://algebraic-jewels`.

**Prompts:** `se3_gauss_newton_docking`, `ik_fk_rig_pipeline`, `s3_imu_outlier_healing`, `s2_pose_memory_search`, `vaektor_audit_verify`, `build_vaektor_game_scene`, `expand_vaektor_world`.

---

## 5. Multi-Client Setup (Zero Hardcoded Paths)

The repository root ships a portable [`.mcp.json`](../.mcp.json) for auto-discovery (`./mcp/vaektor-mcp.mjs`). For global client registration, use [`mcp/setup.mjs`](../mcp/setup.mjs) (dynamically resolves the absolute path at runtime):

```bash
# Live health check & latency benchmark
npm run mcp:doctor
node mcp/setup.mjs --doctor --json

# Print ready-to-paste config for any supported client
node mcp/setup.mjs --config antigravity
node mcp/setup.mjs --config claude-code
node mcp/setup.mjs --config claude-desktop
node mcp/setup.mjs --config cursor
node mcp/setup.mjs --config windsurf
node mcp/setup.mjs --config vscode
node mcp/setup.mjs --config codex

# Preview (dry-run) or merge cleanly without touching existing servers
node mcp/setup.mjs --install antigravity
node mcp/setup.mjs --install antigravity --write
```

Supported CLI shortcuts (replace `<VAEKTOR_DIR>` with your clone path):

```bash
claude mcp add vaektor -- node <VAEKTOR_DIR>/mcp/vaektor-mcp.mjs
codex mcp add vaektor -- node <VAEKTOR_DIR>/mcp/vaektor-mcp.mjs
```

---

## 6. Security & Sandbox Posture

- **Zero external npm dependencies**: runs on Node 22+ built-ins only (`node:fs/promises`, `node:os`, `node:path`, `node:child_process`, `node:url`).
- **Zero-import WASM sandbox**: core math executes inside freestanding `release/vaektor.wasm` (`11 054 B`, `0` imports, `0` WASI, `0` network, `0` filesystem writes).
- **Read-only tool annotations**: every tool advertises `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: false`.
- **Clean stdio separation**: stdout emits JSON-RPC 2.0 exclusively; diagnostics write to stderr only.
- **Frozen release integrity**: `release/*` and `SHA256SUMS` (`301/301 OK`) remain completely untouched.

---

## 7. Honest Limits

- **No HTTP/SSE transport**: `vaektor-mcp` is intentionally local stdio-only (NDJSON and `Content-Length` framing) to keep zero dependencies and zero attack surface. Remote agents require a stdio-to-HTTP proxy if needed.
- **Bounded batch size**: `MAX_BATCH = 10 000` twists/poses per MCP call to prevent JSON-RPC payload spikes; use `engine/index.mjs` directly for larger streaming batches.
- **Non-recursive pipelines**: `vaektor_pipeline` caps at `32` sequential steps and forbids nested `vaektor_pipeline` calls.
- **No `tools/listChanged` push**: static tool/resource/prompt catalog (`listChanged: false`, `subscribe: false`).
- **Measurements context**: latencies above were captured on Node `v22.23.5` Linux x86-64; process spawn time and JSON serialization scale with host CPU speed.
