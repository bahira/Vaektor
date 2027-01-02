---
description: Non-negotiable VÆKTOR repository invariants (frozen artifacts, 0-import WASM, 39/39 mirrors, 100/100 HTML craft gate, IP/MIT clean-room hygiene).
---

# VÆKTOR Repository Rules

- **Frozen artifacts**: Never modify `release/*`, `SHA256SUMS` (`301/301`), `xl/vaektor_se3_batch.xl`, `xl/vaektor_se3_batch.facts.json` (CI `xl-v2-facts` pins `xeno-lang v2.0.0`), or frozen release tags (e.g. `v3.13.0`).
- **Zero-import WASM**: Keep `release/vaektor.wasm` (`11 054 B`) and all `docs/vaektor-{xl-simd,xl-holostack,chrono-xl,craft-xl,physics-xl}.wasm` at `0` external imports.
- **Mirror parity & count sync**: Every `docs/engine/*.mjs` must be byte-identical to `engine/<file>` (`39/39`, zero `node:` or `../release/` imports, no duplicate re-exports in `engine/index.mjs`). When adding mirrors/exporters/labs/HTML/MCP items, sync `engine/game-systems.test.mjs` (`39`), `engine/top200-core.test.mjs` (`12` exporters / `15` `SHOWCASE_DIRECTORY`), `engine/top200-html-gates.test.mjs` (`17`), `mcp/setup.mjs`, and `mcp/mcp.test.mjs` (`64/18/11`, incl. test title strings).
- **HTML craft gate**: Every `docs/*.html` page must pass `npm run audit:html` (`17/17` at `100/100`): zero CDN URLs, zero `ctx.filter='blur(...)'`, zero broken relative `href`/`src`, `< 5 MiB`, and inline `viewport-fit=cover`, `100dvh`, `prefers-reduced-motion`, `visibilitychange`/`pagehide`, `webglcontextlost` (when using WebGL).
- **IP & clean-room hygiene**: Zero third-party trademarks in `bahira/Vaektor`. Read `LICENSE`/`NOTICE.md` before referencing external repos; keep clones strictly read-only outside the repo and never commit non-MIT assets (e.g. `Ajian-AC02`, `Start.html`, `Motions/*`, `.npz`).
- **Pre-push gate**: `npm test && npm run audit:html && npm run mcp:doctor && sha256sum -c SHA256SUMS --quiet`
