# VÆKTOR MCP Integration Report (`v3.12.0` · MCP `2025-06-18`)

Complete audit, architecture upgrade, empirical benchmarks, and multi-client integration guide for the zero-dependency **VÆKTOR Model Context Protocol (MCP)** server ([`mcp/vaektor-mcp.mjs`](../mcp/vaektor-mcp.mjs)).

---

## 1. Audit Summary — Before vs After

| Dimension | Before (`2025-03-26`) | After (`2025-06-18`) | Impact for AI Agents |
| :--- | :--- | :--- | :--- |
| **MCP Protocol** | `2025-03-26`, `2024-11-05` | **`2025-06-18`**, `2025-03-26`, `2024-11-05` | Full compatibility across latest & legacy hosts |
| **`initialize.instructions`** | Missing | Concise layout, converter, pipeline, `θ=π`, `2πk` guide | Zero-shot correct conventions without reading docs |
| **Tool Metadata** | `inputSchema` only | `title`, `annotations` (`readOnlyHint`, `idempotentHint`, `destructiveHint: false`, `openWorldHint: false`), `outputSchema` on **14/14** tools | Auto-approval safe in strict IDEs + strict schema typing |
| **Tool Surface** | 11 tools | **14 tools** (`+vaektor_s3_filter`, `+vaektor_convert_pose`, `+vaektor_pipeline`, batch `compose` + `geodesic_distance`) | Covers full `engine/` API + single-round-trip chaining |
| **Resources & Prompts** | 4 resources · 0 prompts | **9 resources** · **5 prompts** · `resources/templates/list` · `logging/setLevel` | Instant cheat-sheets, TS types, WebGL2 engine & workflow macros |
| **Framing & Batching** | NDJSON + `Content-Length`-first only | NDJSON + **arbitrary-order multi-header `Content-Length`** + **JSON-RPC 2.0 batch arrays** | Never breaks on `Content-Type` header prefix or batch clients |
| **Output Token Efficiency** | Pretty-printed `JSON.stringify(result, null, 2)` | **Compact JSON** (`JSON.stringify(result)`) + `omitSeries` + `includeIntermediate: false` | **`-29.7%`** bytes on `1,000`-pose batch (`-59,016 B` measured) |
| **Error Recovery** | Plain `{ error: message }` | Structured `{ error, code, hint, example }` (`SINGULARITY_2PI`, `INVALID_VECTOR_LENGTH`, `NON_FINITE_NUMBER`, `INVALID_ROTATION_MATRIX`, `PIPELINE_REF_ERROR`, `INVALID_ARGUMENT`) | Agents self-correct on first retry |
| **Discovery & Setup** | Manual JSON edit | Root [`.mcp.json`](../.mcp.json) + CLI flags (`--help`, `--version`, `--selfcheck`, `--print-config`) + [`mcp/setup.mjs`](../mcp/setup.mjs) (`--config`, `--install`, `--doctor`) | Zero-friction onboarding across 8 MCP clients |

---

## 2. Empirical Measurements (`npm run mcp:doctor`)

Measured on Node **`v22.23.5`**, Linux x86-64, against freestanding zero-import `release/vaektor.wasm` (`11 054 B`, `0` imports, SHA-256 `fe6926ee3388eb345d635df5a716a58036afcefaadbe12788993cd5a0d6c556c`):

| Metric | Measured Value |
| :--- | ---: |
| Protocol Negotiated | **`2025-06-18`** (`instructions=true`) |
| Framing Probes | `NDJSON=true` · `MultiHeader+ContentLength=true` |
| Cold Start (process spawn → `initialize` response) | **`56.85 ms`** |
| Tools / Resources / Prompts | **`14` / `9` / `5`** (`allToolsAnnotated=true`, `allToolsOutputSchema=true`) |
| `1,000`-Twist Batch (`vaektor_se3_exp`) stdio round-trip | **`9.38 ms`** (**`106 586 poses/sec`**) |
| Compact vs Pretty JSON (`1,000`-pose payload) | **`139 808 B`** vs `198 824 B` (**`-59 016 B`, `-29.7%`**) |
| `VKP1` Codec (`2` poses base64) | **`39 B`** |
| Doctor Result | **`PASS`** (`errors=0`, `stderr=""`) |

### Per-Tool Stdio Round-Trip Latency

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

## 3. Complete Tool Surface (`14` Tools)

All 14 tools are strictly read-only, side-effect-free, idempotent, and offline (`readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: false`) with explicit `outputSchema`:

1. **`vaektor_info`** — Version, WASM size/SHA-256/exports, conventions, backends, receipt, claims.
2. **`vaektor_se3_exp`** — Scalar `twist[6]` or batch `twists[N][6]` (max `10 000`) on `vaektor.wasm`.
3. **`vaektor_se3_log`** — Scalar `pose[7]` or batch `poses[N][7]` (max `10 000`) on `vaektor.wasm`.
4. **`vaektor_se3_jacobian`** — `6×6` left Jacobian `J_l(twist)` or `J_l⁻¹(twist)` with `SINGULARITY_2PI` guard.
5. **`vaektor_se3_compose`** — `compose`, `invert`, `relative` (`a⁻¹·b`), `transform_point`, `geodesic_distance`, plus batch arrays (`poses`, `pairs`, `points`).
6. **`vaektor_se3_interpolate`** — Geodesic interpolation `a · exp(t · log(a⁻¹·b))` for scalar or array `t`.
7. **`vaektor_ik_2bone`** — Analytic 3D two-bone IK returning quaternions, twists, elbow/end points, clamped flag, and error.
8. **`vaektor_fk_chain`** — Batched `SE(3)` forward kinematics across named/indexed bone hierarchies (cycle-checked).
9. **`vaektor_pose_codec`** — `VKP1` twist-delta zigzag varint codec encode/decode (base64 transport).
10. **`vaektor_s2_nearest_pose`** — Exact `S2` branch-and-bound nearest-pose search with `XPv4-ADAPTIVE` fallback.
11. **`vaektor_s3_filter`** *(new)* — Geodesic `S³` quaternion filter on supplied IMU measurements or deterministic synthetic stream (`omitSeries` for token economy).
12. **`vaektor_convert_pose`** *(new)* — Lossless converter between `vaektor` (`[qw,qx,qy,qz,tx,ty,tz]`), `xyzw` (Three.js/glTF/ROS), `matrix4` (col/row-major with `SO(3)` validation), `euler` (`XYZ`/`ZYX`, rad/deg, gimbal-lock safe), and `axis_angle`.
13. **`vaektor_pipeline`** *(new)* — Chains up to `32` sequential tool calls in one MCP round-trip using `$prev`, `$prev.field[0]`, or `$step[i].field` references (recursion blocked).
14. **`vaektor_verify_selfcheck`** — Live 6-point WASM/JS/IK integrity self-check.

---

## 4. Resources (`9`) & Prompts (`5`)

**Resources:** `vaektor://receipt`, `vaektor://claims`, `vaektor://abi`, `vaektor://skill`, `vaektor://conventions`, `vaektor://engine-types`, `vaektor://readme`, `vaektor://gl2-engine`, `vaektor://examples`.

**Prompts:** `se3_gauss_newton_docking`, `ik_fk_rig_pipeline`, `s3_imu_outlier_healing`, `s2_pose_memory_search`, `vaektor_audit_verify`.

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
