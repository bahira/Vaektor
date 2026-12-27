---
name: vaektor-engine
description: Operate the VÆKTOR SE(3) Lie algebra engine across Node/Browser ESM (engine/), zero-dependency stdio MCP server (mcp/vaektor-mcp.mjs), freestanding zero-import FP64 WASM (release/vaektor.wasm), C99 ABI/FP32/S2 headers, CUDA, and Xeno-lang. Use when computing SE(3) exp/log/6x6 Jacobians, rigid-body composition, interpolation, 2-bone IK, batched FK, VKP1 pose compression, S^3 filtering, or exact S2 nearest-pose search.
---

# VÆKTOR SE(3) Engine Skill

Certified zero-dependency Float64 `SE(3)` toolkit (`v3.12.0`).

## Backend Selection

| Target | Entry Point | Use When |
| :--- | :--- | :--- |
| **ESM Toolkit (Node + Browser)** | `engine/index.mjs` (`engine/index.d.ts`) | Reusable JS/TS apps, IK/FK rigs, pose codec, `S^3` filter, `S2` search, zero-alloc WASM batches |
| **Stdio MCP Server** | `mcp/vaektor-mcp.mjs` (`mcp/mcp_config.json`) | AI agents calling 11 JSON-RPC 2.0 tools or reading 4 `vaektor://` resources |
| **Zero-Import WASM** | `release/vaektor.wasm` (`11 054 B`, `0` imports) | Sandboxed freestanding FP64 kernels (Node, Browser, Python `wasmtime`) |
| **Certified C99 Core** | `release/vaektor.c` + `release/vaektor.h` | Frozen 6-function FP64 ABI, zero heap, `kernel-forge` S1 certified polynomials |
| **Opt-in C99 FP32 Fast** | `release/vaektor_fast_f32.h` | Lossy FP32 CSE fast path (`|θ| ≤ 1 rad`, `< 1e-4` err); never replace FP64 ABI |
| **C99 S2 Exact Search** | `release/vaektor_s2_bnb.h` | Header-only AABB + `S^3` cone branch-and-bound with `XPv4-ADAPTIVE` guard |
| **CUDA (`DGX Spark GB10`)** | `cuda/vaektor_se3_cuda.cu` | GPU batch `SE(3)` + `S2` B&B (`nvcc` CI green; physical `GB10 sm_121` pending receipt) |
| **Xeno-lang (`XL v1.8.0`)** | `xl/vaektor_se3_batch.xl` | Multi-target C99/WASM/CUDA `(B, C, D)` batch kernel |

## Conventions (Verbatim)

- **Twist (`6`)**: `[rho_x, rho_y, rho_z, phi_x, phi_y, phi_z]` — translation part `rho` first, rotation vector `phi` second (radians, right-handed).
- **Pose (`7`)**: `[qw, qx, qy, qz, tx, ty, tz]` — scalar-first unit quaternion `w,x,y,z` followed by translation `tx,ty,tz`.
- **6×6 Left Jacobian**: row-major `Float64Array(36)`.

## Reusable `engine/` API

```js
import {
  loadVaektorWasm,
  compose, invert, relative, transformPoint, interpolate, geodesicDistance,
  solveTwoBoneIK, forwardKinematics,
  encodePosesBase64, decodePosesBase64,
  createFilter, syntheticStream,
  buildPoseSuperPages, certifiedNearestPose,
  getEngineInfo, runSelfCheck,
} from './engine/index.mjs';

const vk = await loadVaektorWasm(); // zero-import FP64 vaektor.wasm
const batch = vk.createBatch(64);   // zero-alloc typed-array views inside WASM memory
batch.twists.set(flatTwists);
batch.expBatch(64);
```

## MCP Server (`mcp/vaektor-mcp.mjs`)

Register in client config (`~/.gemini/config/mcp_config.json`, Claude Desktop, Cursor):

```json
{
  "mcpServers": {
    "vaektor": {
      "command": "node",
      "args": ["<VAEKTOR_DIR>/mcp/vaektor-mcp.mjs"]
    }
  }
}
```

- **11 Tools**: `vaektor_info`, `vaektor_se3_exp`, `vaektor_se3_log`, `vaektor_se3_jacobian`, `vaektor_se3_compose`, `vaektor_se3_interpolate`, `vaektor_ik_2bone`, `vaektor_fk_chain`, `vaektor_pose_codec`, `vaektor_s2_nearest_pose`, `vaektor_verify_selfcheck`.
- **4 Resources**: `vaektor://receipt`, `vaektor://claims`, `vaektor://abi`, `vaektor://skill`.
- Supports both NDJSON (`\n`) and `Content-Length` stdio framing.

## Mandatory Invariants & Pitfalls

1. **Freeze `release/` & `SHA256SUMS`**: Never modify `release/*` or `SHA256SUMS` for engine/app/tooling work (`301/301 OK`).
2. **Zero-Import WASM**: `release/vaektor.wasm` must stay `0` external imports (`11 054 B`).
3. **`Float64Array` in `release/index.mjs`**: Direct calls to `release/index.mjs` (`exp`/`log`/`expBatch`/`logBatch`) require `Float64Array` inputs; `loadVaektorWasm()` accepts any `ArrayLike<number>`.
4. **Singularity at `θ = 2πk`**: `jacobianInverse` throws `RangeError` (`rc=-2`) when `|sin(θ/2)| < 1e-12`; MCP returns `isError: true` cleanly.
5. **Canonical `θ = π` Sign**: `q` and `-q` are pose-equivalent; both C and JS enforce canonical half-turn sign (`w == 0` → first nonzero vector component `>= 0`).
6. **FP32 Isolation**: Never substitute `vaektor_fast_f32.h` for the certified FP64 ABI (`vaektor.h`).

## Verification Commands

```bash
node --check engine/*.mjs mcp/*.mjs
node --test "examples/*.test.mjs" "engine/*.test.mjs" "mcp/*.test.mjs"
sha256sum -c SHA256SUMS
node release/verify_production_cert.mjs
```
