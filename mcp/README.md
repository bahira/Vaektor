# VÆKTOR MCP Server

Zero-dependency stdio **Model Context Protocol (JSON-RPC 2.0)** server backed by the real freestanding zero-import `release/vaektor.wasm` (`11 054 B`, FP64) and `engine/index.mjs`.

- Supports both **NDJSON** (`\n`-delimited, MCP `2025-03-26` / `2024-11-05`) and **`Content-Length`** framing automatically.
- Loads `release/vaektor.wasm` once at startup; stdout carries JSON-RPC 2.0 exclusively.
- Domain/singularity errors (e.g. `2π` Jacobian inverse) return `isError: true` cleanly without crashing the server.

## Run

```bash
node mcp/vaektor-mcp.mjs
# or via npm script
npm run mcp
```

## Client Registration

Replace `<VAEKTOR_DIR>` with your clone path:

### Antigravity (`~/.gemini/config/mcp_config.json`)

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

### Claude Desktop / Cursor

Same `mcpServers.vaektor` entry in `claude_desktop_config.json` or `.cursor/mcp.json`.

## Tools (`11`)

| Tool | Purpose |
| :--- | :--- |
| `vaektor_info` | Version, WASM size/SHA-256/exports, conventions, backends, receipt, claims |
| `vaektor_se3_exp` | Scalar `twist[6]` or batch `twists[N][6]` (max `10 000`) on `vaektor.wasm` |
| `vaektor_se3_log` | Scalar `pose[7]` or batch `poses[N][7]` (max `10 000`) on `vaektor.wasm` |
| `vaektor_se3_jacobian` | `6×6` left Jacobian `J_l` or inverse `J_l⁻¹` (`2πk` singularity guard) |
| `vaektor_se3_compose` | `compose`, `invert`, `relative` (`a⁻¹·b`), `transform_point` |
| `vaektor_se3_interpolate` | Geodesic `SE(3)` interpolation for scalar or array `t` |
| `vaektor_ik_2bone` | Analytic 3D two-bone IK returning quaternions, twists, elbow/end, error |
| `vaektor_fk_chain` | Batched `SE(3)` forward kinematics over parent/child bone hierarchy |
| `vaektor_pose_codec` | `VKP1` compact twist-delta codec encode/decode (base64) |
| `vaektor_s2_nearest_pose` | Exact `S2` branch-and-bound nearest-pose search (`XPv4-ADAPTIVE`) |
| `vaektor_verify_selfcheck` | Live 6-point WASM/JS/IK self-check |

## Resources (`4`)

| URI | Source |
| :--- | :--- |
| `vaektor://receipt` | `release/vaektor_receipt.json` |
| `vaektor://claims` | `release/claims.json` |
| `vaektor://abi` | `release/vaektor.h` |
| `vaektor://skill` | `.agents/skills/vaektor-engine/SKILL.md` |

## Test

```bash
node --test "mcp/*.test.mjs"
```
