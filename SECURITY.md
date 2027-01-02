# Security Policy

VÆKTOR ships a freestanding zero-import Float64 WebAssembly kernel (`release/vaektor.wasm`), C99 headers/sources, a zero-dependency Node/Browser ESM engine (`engine/` + verbatim `docs/engine/` mirrors), a stdio MCP `2025-06-18` server (`mcp/`), an authoritative RFC 6455 PvP server (`server/ashen-veil/`), and zero-CDN WebGL2 demos (`docs/`).

## Supported Versions

| Branch / Version | Supported |
| --- | --- |
| `main` (`v3.13.x`) | Yes |
| Older tags / forks | No |

## Reporting a Vulnerability

**Preferred channel:** open a private GitHub Security Advisory at
<https://github.com/bahira/Vaektor/security/advisories/new>.

Please do **not** open a public issue for a suspected vulnerability before a fix is available. Include:

- affected component and commit SHA / version,
- runtime and flags (Node version, browser, OS, compiler, sanitizer flags),
- minimal reproduction (input payload, command, or snippet),
- observed behavior (crash, ASan/UBSan report, path traversal, wrong numeric output, receipt bypass),
- estimated impact.

There is no separate security email address; GitHub Security Advisories are the official channel. Coordinated disclosure is appreciated.

## Scope & Security Invariants

In scope:

- **Core kernels (`release/`, `cuda/`, `xl/`)**: C99 memory safety, integer/float edge cases, `SHA256SUMS` integrity, `vaektor.wasm` zero-import invariant, and receipt verification (`release/verify_production_cert.mjs`).
- **Engine & crypto (`engine/`, `docs/engine/`)**: pure-JS RFC 8032 Ed25519 / FIPS 180-4 SHA-256/512 verification (`ed25519-receipt.mjs`), GLB/BVH/JSON bounds parsing, and `docs/engine/**/*.mjs` mirror integrity.
- **MCP server (`mcp/`)**: stdio JSON-RPC validation, path-jailing in `vaektor_glb_inspect`, and read-only tool annotations.
- **Authoritative PvP server (`server/ashen-veil/`)**: RFC 6455 framing, HMAC-SHA256 seat tokens, rate limiting, `Origin`/CSP headers, and path traversal checks.
- **Static pages & CI (`docs/`, `.github/workflows/`)**: XSS hygiene (no unsanitized HTML injection), zero-CDN rule, and workflow permission/injection hygiene.

Out of scope / clean-room invariants:

- **Clean-room MIT**: zero embedded secrets, tokens, or credentials; zero third-party trademarks or bundled non-MIT likenesses/weights.
- **Documented numeric limits**: non-overlapping C99 batch contract and bounded-angle Cody-Waite trig reduction in frozen `v3.13.0` `release/vaektor.wasm` (`11 054 B`, `0` imports) are tracked in [`docs/CAVEATS_AND_ROADMAP.md`](docs/CAVEATS_AND_ROADMAP.md).
