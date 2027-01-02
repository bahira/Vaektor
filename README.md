<div align="center">

<a href="https://bahira.github.io/Vaektor/">
  <img src="docs/assets/vaektor-hero-banner.svg" alt="VÆKTOR v3.13.0 — Certified Float64 SE(3) Lie Algebra" width="100%"/>
</a>

<br/>

[![CI](https://github.com/bahira/Vaektor/actions/workflows/ci.yml/badge.svg)](https://github.com/bahira/Vaektor/actions/workflows/ci.yml)
[![CUDA Compile](https://github.com/bahira/Vaektor/actions/workflows/cuda-compile.yml/badge.svg)](https://github.com/bahira/Vaektor/actions/workflows/cuda-compile.yml)
[![Ground Claims](https://github.com/bahira/Vaektor/actions/workflows/ground-claims.yml/badge.svg)](https://github.com/bahira/Vaektor/actions/workflows/ground-claims.yml)
[![Shift-Left Gate](https://github.com/bahira/Vaektor/actions/workflows/shift-left.yml/badge.svg)](https://github.com/bahira/Vaektor/actions/workflows/shift-left.yml)
[![GitHub Pages](https://img.shields.io/badge/Live_Lab-0--Import_WASM-0ea5e9?logo=github)](https://bahira.github.io/Vaektor/)
[![License: MIT](https://img.shields.io/badge/license-MIT-34d399.svg)](LICENSE)

**[Live WASM Workbench](https://bahira.github.io/Vaektor/)** · **[Human Motion Lab](https://bahira.github.io/Vaektor/motion-lab.html)** · **[ATELIER VÆKTOR](https://bahira.github.io/Vaektor/atelier-craft.html)** · **[The House Always Wins (52s HDR Duel)](https://bahira.github.io/Vaektor/house-always-wins.html)** · **[ImgToVÆKTOR Studio](https://bahira.github.io/Vaektor/img-to-vaektor.html)** · **[Obsidian Citadel](https://bahira.github.io/Vaektor/rigmesh-arena.html)** · **[AETHER DRIFT](https://bahira.github.io/Vaektor/aether-drift.html)** · **[HELIOS-IX](https://bahira.github.io/Vaektor/helios-showcase.html)** · **[Gold Saucer Arcade](https://bahira.github.io/Vaektor/arcade.html)** · **[11 GDD Docs](docs/gdd/README.md)** · **[SE(3) MITM & Jewels Lab](https://bahira.github.io/Vaektor/se3-mitm-demo.html)** · **[Ashen Veil 4v4](https://bahira.github.io/Vaektor/games/ashen-veil/Ashen_Veil_Arene_4v4.html)** · **[Neon Coven](https://bahira.github.io/Vaektor/games/neon-coven/index.html)** · **[Amber Vigil](https://bahira.github.io/Vaektor/games/amber-vigil/Amber-Vigil.html)** · **[16K Raw WebGL2](https://bahira.github.io/Vaektor/raw-webgl2-arena.html)** · **[Top 200 Inédits](docs/TOP200_INEDITS.md)** · **[Top 10 Must-Haves](docs/TOP10_MUST_HAVES.md)** · **[DGX Spark Agent Book](docs/DGX_SPARK_AGENT_BOOK.md)** · **[Caveats & Top 25](docs/CAVEATS_AND_ROADMAP.md)** · **[CHANGELOG](CHANGELOG.md)** · **[CODEX](CODEX.md)** · **[AUDIT](AUDIT.md)**

</div>

---

## Why VÆKTOR — Engineering Strengths

Most SE(3) libraries pull in Eigen/BLAS/Emscripten glue, lose precision near $\theta = 0$, $\pi$, or $2\pi$, or fail silently on extreme-scale quaternions. **VÆKTOR `v3.13.0`** ships a frozen 6-function Float64 ABI across C99, freestanding zero-import WASM, JavaScript/TypeScript, `XL v2.0.0 / v2.1.0`, and CUDA — verified down to machine epsilon with cryptographic receipts.

| Strength | Mechanism | Verified Evidence |
| :--- | :--- | :--- |
| **Beats V8 JIT JS — even with copies** | Zero-division Cody-Waite `π/2` reduction + deg-17/16 Horner `sin`/`cos` + 3-region deg-23 Horner `atan2` in [`release/standalone_math.c`](release/standalone_math.c) | `fair_bench.cjs` 31-run median: WASM `87.52 ns` `exp` / `145.98 ns` `log` **vs JS `100.16` / `175.25 ns`** |
| **Tiny freestanding silicon binary** | Clang 18 + `wasm-ld` `-ffreestanding -nostdlib`, zero external imports, zero WASI, zero heap | **`11 054 B`** · **`0` imports** · `docs/vaektor.wasm` byte-identical to `release/vaektor.wasm` |
| **Machine-epsilon cross-runtime parity** | Double-angle single `sin`/`cos` in `exp`, zero-trig `D = (1 − 0.5·scale·w)/s` in `log`, cancellation-free half-angle `D` in `J⁻¹` | JS ↔ WASM `maxExp` **`1.11e-16`**, `maxLog` **`1.67e-16`**, Python `ctypes` **`5.55e-17`** |
| **`kernel-forge` S1 certified polynomials** | Exact rational Bernstein hull bounds (`#include "vaektor_s1_cert.h"` directly inside `vaektor.c` & `vaektor_se3_cuda.cu`) | **`50 000` twists, `0` violations**, `max_exp_log_err = 4.44e-16` (incl. `kf_s1_inv_j_coef_*`) |
| **Singularity & extreme-scale armored** | `max(|q_i|)` prescaling, canonical half-turn sign at $\theta = \pi$ (`q == -q`), explicit `|sin(θ/2)| < 1e-12` guard at $\theta = 2\pi k$ | Tested across `1e-300` / `1.0` / `1e300`, `2 048` near-$\pi$ perturbations, `ASan + UBSan` clean |
| **`S2` exact pose search + `XPv4-ADAPTIVE`** | AABB + $S^3$ cone super-pages (`vaektor_s2_bnb.h`, zero heap) with `< 12.5%` probe guard falling back to flat scan | Clustered `1 024` poses: **`32/1 024` `log()` calls (`96.9%` saved, `31/32` pages pruned, `0` misses)** |

---

## Verified Benchmarks (`v3.11.0 → v3.13.0`)

<p align="center">
  <img src="docs/assets/vaektor-perf-chart.svg" alt="VÆKTOR v3.13.0 Latency and Machine-Epsilon Tightening Chart" width="100%"/>
</p>

| Metric (`N = 16 384`, Linux x86-64) | `v3.11.0` Baseline | `v3.13.0` Measured | Gain |
| :--- | ---: | ---: | ---: |
| `C99 -O3` `vaektor_se3_exp` / `log` / `6×6 J` | — | **`42.74` / `117.10` / `80.26 ns`** | Native ref |
| `validate_bench.cjs` `wasmExp` (kernel) | `145.38 ns` | **`73.62 ns`** | **`1.97×` faster** |
| `validate_bench.cjs` `wasmLog` (kernel) | `204.82 ns` | **`132.74 ns`** | **`1.54×` faster** |
| `fair-results.json` 31-run `wasmExp` *(incl. copies)* | `161.44 ns` | **`87.52 ns`** *(vs JS `100.16 ns`)* | **`1.84×` faster** |
| `fair-results.json` 31-run `wasmLog` *(incl. copies)* | `214.81 ns` | **`145.98 ns`** *(vs JS `175.25 ns`)* | **`1.47×` faster** |
| JS ↔ WASM `maxExp` / `maxLog` | `2.57e-15` / `3.94e-13` | **`1.11e-16` / `1.67e-16`** | **`23×` / `2 368×` tighter** |
| JS ↔ WASM `maxJac` / `maxJacInv` | `1.60e-14` / `4.30e-14` | **`1.27e-15` / `1.26e-15`** | **`12.6×` / `34×` tighter** |
| `test_s1_synergy.c` `max_exp_log_err` (`50 000` twists) | `8.63e-13` | **`4.44e-16`** | **`1 942×` tighter** |
| `test_edge.cjs` / `test_stress.cjs` `maxLog` | `146.03` (sign flip) | **`1.42e-14`** | **Canonical `θ = π`** |

---

## Multi-Target Silicon Stack

| Target | Artifact | Role & Guarantees |
| :--- | :--- | :--- |
| **C99 Core (ABI-frozen)** | [`release/vaektor.c`](release/vaektor.c), [`release/vaektor.h`](release/vaektor.h) | 6 symbols, `-Wall -Wextra -Werror`, zero heap, `S1` integrated |
| **Freestanding `wasm32`** | [`release/vaektor.wasm`](release/vaektor.wasm), [`release/standalone_math.c`](release/standalone_math.c) | **`11 054 B`**, **`0` imports**, reproducible via `release/build.sh` |
| **JS / TypeScript (ESM + CJS)** | [`release/index.mjs`](release/index.mjs), [`release/vaektor_noalloc.cjs`](release/vaektor_noalloc.cjs), [`release/index.d.ts`](release/index.d.ts) | Bounds-checked staged batches (overlap-safe) + zero-alloc `*Into` |
| **`XL v2.1.0` SIMD128 & WGSL** | [`xl/vaektor_swarm_f32.xl`](xl/vaektor_swarm_f32.xl), [`docs/vaektor-xl-simd.wasm`](docs/vaektor-xl-simd.wasm), [`docs/vaektor-swarm-f32.wgsl`](docs/vaektor-swarm-f32.wgsl) | Pure-FP32 half-angle `SE(3)` `exp` + `32 B` GPU pack → **`2 879 B`** freestanding `0`-import WASM32 SIMD128 (**`0.33 ms` @ `16K`**, **`12.22×–26.73×`** vs FP64+JS pack) + parallel WGSL `@compute @workgroup_size(64)` + C99 `--facts` (`xl/build_xl.sh`) |
| **`XL v2.0.0` Kernel** | [`xl/vaektor_se3_batch.xl`](xl/vaektor_se3_batch.xl) · [`facts.json`](xl/vaektor_se3_batch.facts.json) | `@no_alloc` + `@no_io` FP64 `(B, C, D)` batch, 6 `@prop` checks, signed `xlc.facts.v1` receipt `17c555e5...` |
| **CUDA (`DGX Spark GB10`)** | [`cuda/vaektor_se3_cuda.cu`](cuda/vaektor_se3_cuda.cu), [`docs/DGX_SPARK_AGENT_BOOK.md`](docs/DGX_SPARK_AGENT_BOOK.md) | Unit-quaternion `θ=π`-safe `exp`/`log`, `6×6 J`, `S2` B&B, `nvcc` CI green |
| **Opt-in `FP32` CSE Fast** | [`release/vaektor_fast_f32.h`](release/vaektor_fast_f32.h) | Adapted from `superspear` UC5 (`max_coeff_err=2.38e-5`, isolated from FP64 ABI) |
| **`S2` Exact B&B (C99 & JS)** | [`release/vaektor_s2_bnb.h`](release/vaektor_s2_bnb.h), [`examples/certified-se3-argmax.mjs`](examples/certified-se3-argmax.mjs) | AABB + $S^3$ cone pruning + `XPv4-ADAPTIVE` `< 12.5%` probe guard |

---

## Engine Toolkit, MCP Server & Agent Skill

Zero external npm dependencies (`Node 22+` built-ins only), backed directly by the frozen `11 054 B` zero-import [`release/vaektor.wasm`](release/vaektor.wasm):

| Surface | Entry Point | What It Provides |
| :--- | :--- | :--- |
| **Unified ESM Toolkit** | [`engine/index.mjs`](engine/index.mjs) ([`index.d.ts`](engine/index.d.ts)) | **TS-typed exports**, universal Node/Browser `loadVaektorWasm()` + zero-alloc `createBatch()`, **`loadXlSimd()`** (`vaektor-xl-simd.wasm` zero-copy `32 B/inst`), **`loadCraftXl()`** (`docs/vaektor-craft-xl.wasm` `4 086 B`, `0` imports SIMD128 wave/Chladni), **`loadPhysicsXl()`** (`docs/vaektor-physics-xl.wasm` **`2 946 B`**, `0` imports SIMD128 Verlet **`7.68×`** / particle field **`14.20×`**), **7 Top 200 core modules** (**`se3-control.mjs`** `22` exports, **`geometry-pro.mjs`** `23` exports, **`anim-graph.mjs`** `23` exports, **`physics-world.mjs`** `31` exports, **`xl-physics.mjs`** `3` exports, **`color-lighting.mjs`** `34` exports incl. `24`-material `PBR_MATERIAL_LIBRARY`, **`music-dsp.mjs`** `25` exports), **Grok-5 craft modules** (**`foley-synth.mjs`** 12 presets, **`craft-tokens.mjs`** 8 palettes + DPR/lifecycle/Canvas2D swap, **`sim-kernels.mjs`** boids/wave/Gray-Scott/Chladni/LBM/curl/Dijkstra/log-zoom, **`shader-craft.mjs`** 9 GLSL snippets), upgraded **`procedural-textures.mjs`** (12 PBR/craft kinds + `generateMipBlurRGBA`), **`cloth.mjs`** (zero-length/tether guards), **`rigid-fracture.mjs`** (`fractureVoronoiUV`), **`scene-blueprint.mjs`** (**9 templates** incl. `webgpu-compute-sim` & `robotics-digital-twin`), **`visual-oracle.mjs`** (8 calibrated look presets + `VK-VIS-*`/`VK-GEO-*` + `auditCraftHtml` + `auditHtmlDirectoryBatch` — **`16/16 docs/*.html 100/100`**), **`render-passes.mjs`** (analytical capsule body-shade GLSL & rig fitter), **`meshlet-clusters.mjs` & `webgpu-meshlets.mjs`** (3D Morton spatial meshlets, normal-cone & Hi-Z culling + optional WebGPU runtime wrapping [`vaektor-webgpu-meshlets.wgsl`](docs/vaektor-webgpu-meshlets.wgsl) w/ automatic CPU fallback), **`megascans-loader.mjs`** (zero-dep Fab / Quixel Megascans filename classifier, metadata JSON parser, Web Streams `deflate-raw`/stored `.zip` extractor, DirectX↔OpenGL normal Y flip, height-to-normal, ORM packer, sphere preview swatch & multi-primitive `.glb` parser), **`img-to-vaektor.mjs`** (image/`.glb` → PBR mesh & **RigMesh-3D** 4-archetype DQS rig, live `actor.mjs` `rigClip`/`rigTime` binding, `skeletonType`-aware ESM/Three.js snippets, **11 exporters** incl. GLB/OBJ/HTML/**OpenUSD `.usda`**/**Babylon.js**/**WebGPU WGSL**/**Unity C#**/**Godot 4 GDScript**/**RaySynapse `.ts`**), **`ed25519-receipt.mjs`** (pure-JS RFC 8032 Ed25519 + `signAndVerifyArtifactBundle` + `xl.mind.se3.receipt.v1` parity), **`frustum-cull.mjs`** (INT8 signed-interval BVH `0` FN + **Hi-Z depth pyramid occlusion**), `SE(3)` ops + converters, 2-bone IK + batched FK, `VKP1` codec (`vkp1-codec.mjs` + `inspectVkp1Header`), `S³` filter, `S2` search (+ auto-tuner), **`portal-bridge.mjs` & `audio-mixer.mjs`** (Gold Saucer portal, `SHOWCASE_DIRECTORY` `14` labs, GP/`D→SSS`/quests, SHA-256 receipts, music↔voice ducking), **`exact-numerics.mjs`, `valuation-filter.mjs`, `se3-mitm.mjs`** (ported from [`xeno-algebraic-jewels`](https://github.com/bahira/xeno-algebraic-jewels)), **`crowd-traffic.mjs`, `mesh-ops.mjs`, `skeletal-rig.mjs`, `hitboxes.mjs`, `particles.mjs`, `camera-director.mjs`, `world-graph.mjs`, `rpg-systems.mjs`, `xl-simd.mjs`, `chrono-xl.mjs`** (**`37/37` mirrored verbatim to `docs/engine/`**), standalone **[`vaektor-glb.mjs`](docs/vaektor-glb.mjs)** (GLB 2.0 + GPU DQS + bounds guards & `dispose()`), plus **[Top 200 Inédits](docs/TOP200_INEDITS.md)** & **[Top 10 Must-Haves](docs/TOP10_MUST_HAVES.md)** |
| **ImgToVÆKTOR CLI** | [`scripts/img-to-vaektor.mjs`](scripts/img-to-vaektor.mjs) (`npm run imgtovaektor`) | Zero-dep PNG/BMP/PPM decoder + PIL fallback + `.glb` input + **8 presets** (4 procedural + 4 RigMesh-3D: `vanguard-sentinel`, `aurelia-seraph`, `titan-ix`, `fenrir-07`): `npm run imgtovaektor -- --preset aurelia-seraph --xl --out scene.html --glb model.glb --three scene.mjs` |
| **Stdio MCP Server (`2025-06-18`)** | [`mcp/vaektor-mcp.mjs`](mcp/vaektor-mcp.mjs) ([`README`](mcp/README.md) · [`Report`](docs/MCP_INTEGRATION_REPORT.md)) | Zero-dep JSON-RPC 2.0 (NDJSON, multi-header `Content-Length`, batch arrays, compact JSON `-29.7%` bytes, **`65.07 ms`** cold start, **`104.3k poses/s`** batch): **60 annotated tools** w/ `outputSchema` (incl. **`vaektor_se3_ekf_step`**, **`vaektor_se3_fuzz_cert`**, **`vaektor_se3_control`**, **`vaektor_geometry_pro`**, **`vaektor_anim_graph`**, **`vaektor_physics_step`**, **`vaektor_color_lighting`**, **`vaektor_music_dsp`**, **`vaektor_export_asset`**, **`vaektor_xl_physics`**, **`vaektor_craft_audit`**, **`vaektor_foley_recipe`**, **`vaektor_craft_tokens`**, **`vaektor_sim_kernel_step`**, **`vaektor_bake_craft_texture`**, **`vaektor_visual_oracle`**, **`vaektor_meshlet_build`**, **`vaektor_megascans_inspect`**, **`vaektor_receipt_verify`**, **`vaektor_frustum_cull`** w/ Hi-Z occlusion, **`vaektor_img_to_scene`** w/ Unity C#, Godot 4 GDScript & RaySynapse `.ts`, `vaektor_se3_mitm_search`, `vaektor_se3_mitm_benchmark`, `vaektor_exact_numerics`, `vaektor_freivalds_verify`, `vaektor_valuation_rbf_filter`, `vaektor_camera_director`, `vaektor_world_layout`, `vaektor_rpg_simulate`, `vaektor_glb_inspect`, `vaektor_mesh_generate`, `vaektor_particle_sim`, `vaektor_scene_scaffold`), **17 resources** (incl. **`vaektor://top200-catalog`**, **`vaektor://pbr-materials`**, **`vaektor://exporters-matrix`**, `vaektor://craft-playbook`, `vaektor://algebraic-jewels`, `vaektor://glb-engine`, `vaektor://game-systems`), **10 prompts** (incl. **`audit_and_harden_html_page`**, **`design_robotics_controller`**, **`compose_interactive_audio_scene`**), self-healing error codes |
| **Auto-Discovery & Setup CLI** | [`.mcp.json`](.mcp.json) · [`mcp/setup.mjs`](mcp/setup.mjs) | Portable repo discovery + `--config` / `--install` (8 clients: Antigravity, Claude Code/Desktop, Cursor, Windsurf, VS Code, Codex, Generic) + live `--doctor` latency, framing & companion WASM probe (`craftXlWasm`, `physicsXlWasm`) |
| **Agent Skill** | [`.agents/skills/vaektor-engine/SKILL.md`](.agents/skills/vaektor-engine/SKILL.md) | Reusable AI agent skill with backend selection, `[rho, phi]` / `[qw, qx, qy, qz, tx, ty, tz]` conventions, `2π`/`θ=π` pitfalls, and verification commands |

```bash
# Run engine (incl. Top 200 Inédits + Top 10 + Grok-5 Craft + Visual Oracle + Capsule Body Shade + Hi-Z + Meshlets + Megascans Loader + ImgToVÆKTOR + RigMesh-3D + HoloStack-3D + XL SIMD128 + Ed25519 + INT8 BVH + 11 exporters + 37/37 browser mirrors + portal/audio/VKP1), MCP stdio (60 tools), GLB & example tests
npm test

# Export a RigMesh-3D multi-skeleton preset or procedural HoloStack-3D asset (XL SIMD128 accelerated)
npm run imgtovaektor -- --preset aurelia-seraph --xl --out out/aurelia.html --glb out/aurelia.glb --three out/aurelia-three.mjs
npm run imgtovaektor -- --preset neon-crest --mode holostack --slices 16 --xl --out out/crest.html --glb out/crest.glb --three out/crest-three.mjs

# Rebuild HoloStack-3D XL multi-target artifacts (6,494 B / 6.3 KB 0-import WASM32 SIMD128 + parallel WGSL + C99 -Werror check)
npm run build:xl:holostack

# Run deterministic SE(3) property fuzzer (509 cases, 0 failures, ~41 ms)
npm run cert:fuzz

# Launch MCP server or run live stdio health & benchmark doctor
npm run mcp
npm run mcp:doctor
```

---

## Interactive Live Demos

| Demo | Engine | Highlights | Preview |
| :--- | :--- | :--- | :---: |
| **[ATELIER VÆKTOR · Generative Craft Studies](https://bahira.github.io/Vaektor/atelier-craft.html)** | **0-Three.js Raw WebGL2 + Canvas2D Fallback + XL SIMD128** (`docs/atelier-craft/`) | **3 interactive craft studies**: **Still Pond** (chromatic Voronoi caustics, CFL-clamped 2D wave-equation heightfield, counting-sort koi boids), **Thin-Film Lab** (raymarched 6-wavelength Snell iridescence `410–670 nm` + Gray-Scott morphogenesis), **Acoustic Plate** (oxidized brushed-brass Chladni nodal plate w/ molten-gold kintsugi seam & 12,000 sand grains) · **Procedural Web Audio foley** (`foley-synth.mjs`) · **`vaektor-craft-xl.wasm`** (`4 086 B`, `0` imports SIMD128) + WGSL compute (`docs/vaektor-craft-xl.wgsl`) · zero CDN | — |
| **[Megascans Vault · Fab / Quixel PBR Showcase](https://bahira.github.io/Vaektor/megascans-vault.html)** | **0-Three.js Raw WebGL2 HDR + XL SIMD128 + INT8 BVH + Hi-Z + Meshlets** (`docs/megascans-vault/`) | **4 bespoke MIT-safe 512px PBR biomes** (**Basalt Caldera**, **Nordic Sanctum**, **Crimson Canyon**, **Brutalist Copper Foundry**) + **1-click local drop-in of any user-downloaded Fab / Quixel Megascans `.zip`, `.glb`, or PBR texture folder** (`megascans-loader.mjs`, zero Quixel redistribution) · **8 calibrated look presets** + **Visual Oracle** (`VK-VIS-*` photometry + `VK-GEO-*` grounding) · **Screen-Space Contact Shadows (`csProg`)** + **Analytical Capsule Body Shade** · **DirectX↔OpenGL Normal Y flip** · **Split / Albedo / Normal / ORM / Meshlets channel lab** (optional **WebGPU WGSL** compute backend via `webgpu-meshlets.mjs` + `vaektor-webgpu-meshlets.wgsl` w/ automatic CPU fallback) · **Dynamic rain wetness puddles** · **`1K / 4K / 8K` XL WASM32 SIMD128 scatter** (exact closed-form `V_y(yaw)⁻¹`) w/ **INT8 BVH + Hi-Z occlusion culling (`62–78%` culled)** · **RFC 8032 Ed25519 signed receipt** · **1-click `.glb` / Unity `.cs` / Godot `.gd` / RaySynapse `.ts` / `.html` export** | <a href="https://bahira.github.io/Vaektor/megascans-vault.html"><img src="docs/assets/demo-megascans-vault.png" width="220" alt="VÆKTOR Megascans Vault PBR Photogrammetry Showcase"/></a> |
| **[CHRONO AETHER · Echoes of the Sevenfold Crystal](https://bahira.github.io/Vaektor/chrono-aether.html)** | **0-Three.js Raw WebGL2 HDR + XL WASM32 SIMD128 + 11× Dual-View RigMesh-3D** (`docs/chrono-aether/`) | **Native XL kernel** (`vaektor-chrono-xl.wasm`, `2,827 B`, `0` imports, **`2.01×`** swarm / **`1.52×`** 6-DOF debris) · **10 optimized CC-BY-4.0 NVIDIA SimReady PBR GLBs** (`3.20 MiB`) · **zero-slop single-row top bar** (`⚙` popover + mobile `☰ MENU` sheet) · **360° analog virtual thumbstick** + 2-finger pinch zoom · **Capsule Body Shade + Contact Shadows** · **8 living 3D zones + 3D World Map** · **80 JP VO + 8 OST MP3s** · **`VKP1` replay + Ed25519 receipts** · zero CDN | <a href="https://bahira.github.io/Vaektor/chrono-aether.html"><img src="docs/assets/demo-chrono-aether.png" width="220" alt="CHRONO AETHER JRPG Fusion Showcase"/></a> |
| **[The House Always Wins · Obsidian Krayt Duel](https://bahira.github.io/Vaektor/house-always-wins.html)** | **0-Three.js Raw WebGL2 HDR + XL SIMD128** (`docs/house-always-wins/`) | **78s 13-beat Director's Cut + Interactive `PLAY DUEL` Mode** (WASD/Arrows + mobile touch pad, 3-hit combo, heavy cleave scorches, 220ms Perfect Parry/Saber Lock, Dash i-frames, **Kinetic Push** blasting 36/6/32 props live vs 3-phase AI **Vexis Khor**, Style Rank `D→SSS`), **Live Custom Fighter Import (`Cast`: PNG/JPG/WebP or `.glb`)**, **1-Click Export (`GLB` / standalone `.html` / Unity `.cs` / Godot `.gd` + `scripts/export-house-always-wins-bundle.mjs`)**, 3 defringed dual-view **RigMesh-3D 20-bone GPU-DQS** characters (**Kaelen Vance** `res=108` seamless face, **Vexis Khor**, **Overlord Gorrak**), **`50–59 DRAWS` / `34.4K–42.1K TRIS`**, **12 stylized Hollywood voice lines** (`207.7 KB`), **2.39:1 Cinemascope (`C`)**, **ACES Filmic HDR**, **Wet SSR**, **Rack DoF**, **GTAO**, and **Vol. Smoke** | <a href="https://bahira.github.io/Vaektor/house-always-wins.html"><img src="docs/assets/demo-house-always-wins.png" width="220" alt="The House Always Wins Duel of the Obsidian Krayt"/></a> |
| **[Obsidian Citadel](https://bahira.github.io/Vaektor/rigmesh-arena.html)** | **0-Three.js Raw WebGL2 HDR + XL SIMD128** (`rigmesh-arena/main.mjs`) | Live multi-skeleton 3D PBR arena starring **4 simultaneous RigMesh-3D archetypes** (**Vanguard** humanoid `20b/6p/5c`, **AURELIA Seraph** winged `26b/8p/7c`, **TITAN-IX** mech `22b/8p/7c`, **FENRIR-07** quadruped `20b/7p/6c` = **`88 bones · 29 submeshes · 25 caps · 23,008 tris`**), **Studio → Citadel hot-import bridge**, **live procedural WebAudio synth**, plasma volleys, shockwave rings, 600 GPU particles, 88-bone X-Ray overlay, 29-part Explode mode, and deterministic 16s cinema / 10s showcase directors | <a href="https://bahira.github.io/Vaektor/rigmesh-arena.html"><img src="docs/assets/demo-obsidian-citadel.png" width="220" alt="Obsidian Citadel Multi-Skeleton Arena"/></a> |
| **[ImgToVÆKTOR Studio](https://bahira.github.io/Vaektor/img-to-vaektor.html)** | **0-Three.js Raw WebGL2 HDR + XL SIMD128** (`img-to-vaektor.mjs`) | Drop, upload, or paste any image (`Ctrl+V`) or `.glb` → instant **8 reconstruction modes** (`relief`, `extrude`, `depth-layers`, `voxel`, `pbr-card`, **`holostack`** 360° chord-tomography, **`voxel-tomo`** 3D culled, **`articulated`** RigMesh-3D w/ **4 skeleton archetypes**: `humanoid`/`winged`/`mech`/`quadruped` + optional Back-View dual atlas), **live play-mode RigMesh clips & skinned dash ghosts**, **Send to Citadel 3D →** bridge, optional **`6,494 B` (`6.3 KB`) 0-import XL WASM32 SIMD128** (`2.22×` XL build at `res=72` (`75.24 ms`), `8.61×` skinning weights, `4.38×` 512px resample) + **`vaektor-holostack.wgsl`** (`@workgroup_size(64)`), automatic **BG cutout + heightfield + Albedo/Depth/Normal/ORM maps**, **9 presets** (incl. **Vanguard**, **Aurelia Seraph**, **TITAN-IX**, **FENRIR-07**), 1-click **`.html`**, **`.glb`**, **`.obj`**, **ESM**, and **Three.js DIP (`toThreeSkinnedMesh` / `toThreeHoloStack` / `toThreeInstancedVoxels`)** | <a href="https://bahira.github.io/Vaektor/img-to-vaektor.html"><img src="docs/assets/demo-img-to-vaektor.png" width="220" alt="ImgToVÆKTOR Image to 3D Studio"/></a> |
| **[Gold Saucer Arcade Hub](https://bahira.github.io/Vaektor/arcade.html)** | **Zero-CDN ESM Portal** (`portal-bridge.mjs` + `audio-mixer.mjs`) | Unified **10-attraction** arcade hub linking **3 wings** (`Arena`, `Tavern`, `Lab`), shared **GP tokens**, global **`D → SSS` Style Rank**, **8 cross-game quests**, FIPS 180-4 **SHA-256 save receipts**, same-origin overlay modal, export/import/reset vault, and **11 production-ready French GDDs** ([`docs/gdd/README.md`](docs/gdd/README.md)) | — |
| **[AETHER DRIFT · SE(3) Interceptor](https://bahira.github.io/Vaektor/aether-drift.html)** | **0-Three.js Raw WebGL2 HDR + XL SIMD128** (`docs/aether-drift/`) | **First playable 3D action game in VÆKTOR** · 6-DOF geodesic `SE(3)` trench run · **`2,048` zero-copy XL SIMD128 sentinels & shatter shards** (`4`-slot ring VBO) · orbital Earth LEO skybox · Dual-Kawase HDR bloom · **AEGIS-ZERO** boss w/ `4` destructible pylons · **`VKP1` instant ghost replay** · **FIPS 180-4 SHA-256 run receipt** · mobile touch-drag + thumb buttons (`100 GP`) | <a href="https://bahira.github.io/Vaektor/aether-drift.html"><img src="docs/assets/demo-aether-drift.png" width="220" alt="AETHER DRIFT SE(3) Orbital Interceptor"/></a> |
| **[Ashen Veil — Arène 4v4](https://bahira.github.io/Vaektor/games/ashen-veil/Ashen_Veil_Arene_4v4.html)** | **Production-Ready ESM + RFC 6455 PvP** (`sim.mjs` + `vkp1-4v4` + `audio-mixer` + PWA) | 3-screen mobile-first (`100dvh`) **1v1/2v2/4v4 coliseum** (`27.9 KB` HTML, **-95.9%**, 9 extracted `WebP`, 5 langs `FR/EN/ES/JA/ZH`, FTUE 30s, IndexedDB skins, SHA-256 vault, offline-safe `sw.js`), **`VKP1` 4v4** replays (`AV2.`, `6.07×` bin), and zero-dep authoritative Node `/ws` server ([`server/ashen-veil/`](server/ashen-veil/README.md), `2.60–2.73 KiB/s/player`, `ashen-verifier.mjs` 3/3 PASS) | — |
| **[Neon Coven](https://bahira.github.io/Vaektor/games/neon-coven/index.html)** | **Zero-CDN Recovered Game** (`WebP` + `Soundscape`) | Occult **deckbuilder** streamlined from **`23.33 MiB → 402.90 KiB` (`-98.31%`)** with SHA-256 deduplicated `WebP` assets, procedural soundscape (0 missing MP3 404s), offline-safe PeerJS duo, and portal hooks | — |
| **[Amber Vigil](https://bahira.github.io/Vaektor/games/amber-vigil/Amber-Vigil.html)** | **Zero-CDN Recovered Game** (`en/fr/ja/zh` Audio Ducking) | Narrative **oracle & tactical tavern encounters** (`67` files, `3.78 MiB`), multilingual voice ducking (inspired `audio-mixer.mjs`), and portal return/boss hooks | — |
| **[HELIOS-IX · Autonomous Orbital Foundry](https://bahira.github.io/Vaektor/helios-showcase.html)** | **0-Three.js Raw WebGL2 + XL SIMD128** (`docs/helios-showcase/`) | Cathedral foundry over orbital Earth · **2048px PCF shadows**, **planar wet-floor reflections + rain ripples**, **Cook-Torrance GGX + clearcoat + Toksvig AA**, **blackbody fusion core**, **half-res SSAO**, **32-step god-rays**, **Dual-Kawase HDR bloom + Bokeh DoF**, **`8,192` XL WASM32 SIMD128 zero-copy drones**, **`4×6-DOF` IK arms**, **XPBD banners**, **SE(3) X-Ray**, **4 moods + SURGE** · **`3.44%`** desktop / **`5.5%`** portrait / **`6.27%`** landscape HUD · verified via 4-pass visual loop & `portal-bridge` (`80 GP`) | <a href="https://bahira.github.io/Vaektor/helios-showcase.html"><img src="docs/assets/demo-helios-showcase.png" width="220" alt="HELIOS-IX Autonomous Orbital Foundry"/></a> |
| **[10-Subsystem Native Engine Lab](https://bahira.github.io/Vaektor/vaektor-engine-lab.html)** | **0-Three.js Raw WebGL2** (`vaektor-gl2.mjs`) | **Volumetric Fog + Light Shafts**, **half-res SSAO + bilateral blur**, **jittered Bokeh DoF**, **Subsurface Scattering (SSS)** (translucent orb, rig & crimson silk cape), **Polygon Mesh toolkit**, **10-bone GPU DQS Skeletal Rig**, **5 procedural PBR texture sets**, **SoA instanced Particles**, **SE(3) Hitbox debugger + collision sparks**, **XPBD Cloth cape**, **5 ACES Color Grading presets** · `11 054 B` WASM (`0.70–0.90 ms` sim) · **`7.4%` / `8.0%`** mobile HUD | <a href="https://bahira.github.io/Vaektor/vaektor-engine-lab.html"><img src="docs/assets/demo-engine-lab.png" width="220" alt="10-Subsystem Native Engine Lab"/></a> |
| **[16K Hyper-Swarm Arena](https://bahira.github.io/Vaektor/raw-webgl2-arena.html)** | **0-Three.js Raw WebGL2 + XL SIMD128** | Cook-Torrance GGX PBR · **4× MSAA Linear HDR Bloom** · **4-slot ring VBO** · **`2 879 B` XL WASM32 SIMD128 zero-copy `32 B/inst`** · beveled `geoAeroDartPro` · live A/B vs lazy-loaded Three.js r170 (`4K–32K`) · mobile-first **`8%` HUD** + pinch-zoom | <a href="https://bahira.github.io/Vaektor/raw-webgl2-arena.html"><img src="docs/assets/demo-raw-arena.png" width="220" alt="16K Hyper-Swarm Arena"/></a> |
| **[Orbital Docking Control](https://bahira.github.io/Vaektor/orbital-docking.html)** | **0-Three.js Raw WebGL2** | Earth-from-LEO Rayleigh atmosphere + clouds · gold Kapton MLI · sapphire PV cells · `6×6 J⁻¹` (`‖J·J⁻¹−I‖ = 2.0e-16`) · `S³` healer (`31.8° → 3.6°`) · `5.3× VKP1` · mobile-first **`8%` HUD** + pinch-zoom | <a href="https://bahira.github.io/Vaektor/orbital-docking.html"><img src="docs/assets/demo-orbital.png" width="220" alt="Orbital Docking Control"/></a> |
| **[Bio-Mech 96-Joint IK + S2](https://bahira.github.io/Vaektor/biomech-ik-s2.html)** | **0-Three.js Raw WebGL2** | Reflective robotics studio · `6×16` carbon-fiber & titanium arms (`exp_batch(96)`) · `S2` B&B (`90.6%` pruned, `0` misses) · `XPv4-ADAPTIVE` fallback · mobile-first **`8%` HUD** + pinch-zoom | <a href="https://bahira.github.io/Vaektor/biomech-ik-s2.html"><img src="docs/assets/demo-biomech.png" width="220" alt="Bio-Mech 96-Joint IK"/></a> |
| **[SE(3) & 6×6 Jacobian Workbench](https://bahira.github.io/Vaektor/)** | Three.js r170 + WASM32 | Orbitable geodesic screw helix `exp(t·ξ)`, live 6×6 Jacobian heatmap, in-browser 16K WASM vs JS benchmark · mobile hero **`17%` HUD** | — |
| **[SE(3) MITM & Algebraic Jewels Lab](https://bahira.github.io/Vaektor/se3-mitm-demo.html)** | Zero-CDN Browser ESM | Interactive `256²`/`512²` greedy `SE(3)` `Z₂` MITM (`q ~ −q`) + pruning matrix + Entropy Auto-Tuner · live **Kulisch92** `0 ULP`, **Freivalds `F_{2^61−1}`** vs CRT blind-spot, **Mahler `(2−U)`** circulant FFT & **0-mul IEEE-754 RBF** pre-filter (`0 FN`) | <a href="https://bahira.github.io/Vaektor/se3-mitm-demo.html"><img src="docs/assets/demo-se3-mitm.png" width="220" alt="SE(3) MITM and Algebraic Jewels Lab"/></a> |

### Atelier VÆKTOR & Grok-5 Craft Modules

- **Live showcase:** [`docs/atelier-craft.html`](docs/atelier-craft.html) (`docs/atelier-craft/`) — zero-CDN, zero-Three.js Raw WebGL2 with automatic Canvas2D fallback and reduced-motion/DPR lifecycle control.
- **New craft modules (`engine/` mirrored `37/37` to `docs/engine/`):** [`foley-synth.mjs`](engine/foley-synth.mjs) (`12` procedural Web Audio presets, deterministic noise & hall IR), [`craft-tokens.mjs`](engine/craft-tokens.mjs) (`8` palettes, SVG grain URIs, `buildCraftCSS`, safe storage, lifecycle controller, `swapCanvasTo2D`), [`sim-kernels.mjs`](engine/sim-kernels.mjs) (boids, CFL wave equation, Gray-Scott, Chladni square/circular, LBM2D, curl noise, Dijkstra grid, float64 log-space zoom, `loadCraftXl`), [`shader-craft.mjs`](engine/shader-craft.mjs) (`9` GLSL snippets, `evalThinFilmRGB`, `evalBayer4`).
- **Upgraded modules & XL SIMD128 kernels:** `procedural-textures.mjs` (`12` PBR/craft kinds + `generateMipBlurRGBA`), `cloth.mjs` (zero-length & tether guards), `rigid-fracture.mjs` (`fractureVoronoiUV`), `scene-blueprint.mjs` (`9` templates), `visual-oracle.mjs` (`auditCraftHtml` + `auditHtmlDirectoryBatch` — `16/16 docs/*.html 100/100`), freestanding **`docs/vaektor-craft-xl.wasm`** (`4 086 B`, `0` imports, `xl_wave_step_f32` / `xl_chladni_step_f32`) compiled from [`xl/vaektor_craft_sim.xl`](xl/vaektor_craft_sim.xl) with parallel WGSL [`docs/vaektor-craft-xl.wgsl`](docs/vaektor-craft-xl.wgsl), and **`docs/vaektor-physics-xl.wasm`** (`2 946 B`, `0` imports, `xl_verlet_step_f32` / `xl_particle_field_f32`) compiled from [`xl/vaektor_physics_xl.xl`](xl/vaektor_physics_xl.xl) with parallel WGSL [`docs/vaektor-physics-xl.wgsl`](docs/vaektor-physics-xl.wgsl).

### Mobile UX & Audio

- **Mobile-first HUDs (Playwright verified, `0` console/page/HTTP errors, `0` horizontal overflow):** HUD coverage **`3.44%` desktop / `5.5%` portrait / `6.27%` landscape** on **HELIOS-IX**, **`7.4%` portrait / `8.0%` landscape** on Engine Lab (`7.2%` desktop), `8%` across the 3 Raw WebGL2 demos, `17%` on `index.html`, plus responsive safe-area layouts on **Gold Saucer Arcade**, **Ashen Veil**, **Neon Coven**, and **Amber Vigil**. Includes `100dvh`/`viewport-fit=cover`, one-tap eye toggle (`👁`), collapsible telemetry popover (`ⓘ`), multi-touch **pinch-to-zoom**, adaptive portrait FOV/pullback, and `1.5×` DPR cap on coarse pointers.
- **Unified Audio (`audio-mixer.mjs`, zero-dependency Web Audio + ducking):** `en/fr/ja/zh` multilingual voice ducking in **Amber Vigil**, procedural `Soundscape` in **Neon Coven**, and Web Audio cues with `blur`/`pagehide` hush across the portal and games.

### Raw WebGL2 + XL WASM32 SIMD128 vs Three.js r170 — Measured A/B

Measured via [`docs/raw-webgl2-arena.html`](docs/raw-webgl2-arena.html) (`window.__arena.runBenchmark`, 1:1 PBR instanced pass without post-FX bloom or backdrop on either engine, `fastPbr: true` + 4-slot `STREAM_DRAW` ring VBO, median of 24 frames after warmup, `backend = "xl-simd128"`, `2 879 B` 0-import WASM32 SIMD128 compiled from [`xl/vaektor_swarm_f32.xl`](xl/vaektor_swarm_f32.xl) via `xlc 2.1.0`; Three.js r170 uses `release/vaektor.wasm` FP64 + `compose()` `64 B/inst` + `renderer.compile()`). *Environment note: headless Chromium + SwiftShader (CPU WebGL2 rasterizer); live Raw mode additionally enables **4× MSAA Linear HDR Bloom + procedural backdrop**. In tight synchronous 28-frame loops without rAF yielding, SwiftShader IPC flushes can occasionally spike a single `bufferSubData` upload (~2 ms).*

| Metric | Raw WebGL2 + XL SIMD128 (`32 B/inst`) | Three.js r170 (`64 B/inst`) | Delta |
| :--- | ---: | ---: | ---: |
| Initial JS + WASM payload *(incl. PBR + HDR + XL)* | **`150.8 KB`** | `1 307.0 KB` | **`8.7×` smaller** |
| Fair Init / Shader Compile | **`6.1 ms`** | `68.2 ms` | **`11.2×` faster** |
| `N = 4 096` SE(3) kernel / pack / submit | **`0.1 / 0.0 / 0.1 ms`** | `0.3 / 0.1 / 0.9 ms` | **`3.0×` / `0-copy` / `9.0×`** |
| `N = 8 192` SE(3) kernel / pack / submit | **`0.2 / 0.0 / 0.2 ms`** | `0.8 / 0.3 / 1.8 ms` | **`4.0×` / `0-copy` / `9.0×`** |
| `N = 16 384` SE(3) kernel / pack / submit | **`0.3 / 0.0 / 0.4–0.5 ms`** | `1.2–1.3 / 0.3–0.4 / 2.1–2.2 ms` | **`4.0×` / `0-copy` / `4.4–5.25×`** |
| `N = 16 384` GPU upload / frame | **`512 KB`** | `1 024 KB` | **`2.0×` less** |
| `N = 32 768` SE(3) kernel / pack / submit | **`0.7 / 0.0 / 0.9 ms`** | `1.9 / 0.6 / 3.2 ms` | **`2.7×` / `0-copy` / `3.56×`** |
| `N = 32 768` GPU upload / frame | **`1 024 KB`** | `2 048 KB` | **`2.0×` less** |

**Rule of thumb:** use **Raw WebGL2 (`vaektor-gl2.mjs`) + XL WASM32 SIMD128 (`xl-simd.mjs`)** for photorealistic PBR/HDR micro-engines, volumetric fog/SSAO/DoF/color-grading post-FX, GPU DQS skinned rigs, particles, hitboxes, dense instanced swarms (`4K–32K+`), robotics/GNC telemetry, and instant-boot embeds; use the companion **WGSL compute shader** ([`docs/vaektor-swarm-f32.wgsl`](docs/vaektor-swarm-f32.wgsl)) for WebGPU pipelines; keep **Three.js r170** for complex GLTF character scenes.

---

## Quick Start

```bash
# Root suite: engine (incl. Top 200 Inédits + Top 10 SE(3) + Grok-5 craft + fracture/crowd + XL SIMD128 + ImgToVÆKTOR + 37/37 browser mirrors + portal/audio/VKP1), GLB, 60-tool MCP stdio server & examples
npm test
npm run audit:html && npm run bench:kernels

# Release JS / WASM suite, fair benchmark, cross-kernel validation & examples (23/23 PASS)
cd release && npm test && npm run benchmark && node validate_bench.cjs
node verify_production_cert.mjs
cd .. && node --test "examples/*.test.mjs"

# Native C99 -O3 (ABI, S1 50k twists, S2 + XPv4-ADAPTIVE, FP32 CSE fast)
cc -std=c99 -O3 -Wall -Wextra -Werror release/vaektor.c release/native_test.c -lm -o /tmp/vk_native && /tmp/vk_native
cc -std=c99 -O3 -Wall -Wextra -Werror release/vaektor.c release/test_s1_synergy.c -lm -o /tmp/vk_s1 && /tmp/vk_s1
cc -std=c99 -O3 -Wall -Wextra -Werror release/vaektor.c release/test_ecosystem_synergy.c -lm -o /tmp/vk_eco && /tmp/vk_eco

# Rebuild freestanding 0-import WASM from source (requires clang + wasm-ld)
cd release && bash build.sh

# DGX Spark CUDA (GB10 sm_121) — see docs/DGX_SPARK_AGENT_BOOK.md
bash cuda/dgx_spark_bench.sh
```

### Examples (`23/23 PASS` · Root `npm test` `248/248 PASS`)

| Example | Measured Result |
| :--- | :--- |
| [`examples/certified-se3-argmax.mjs`](examples/certified-se3-argmax.mjs) (`S2`) | Clustered `1 024`: **`32/1 024` `log()` calls (`96.9%` saved, `31/32` pages pruned, `0` misses)**; Uniform `1 024`: `XPv4-ADAPTIVE` fallback, `0` misses |
| [`examples/pose-codec.mjs`](examples/pose-codec.mjs) | SE(3) twist delta codec: **`7×` smaller**, `0.0042°` max error |
| [`examples/quaternion-filter.mjs`](examples/quaternion-filter.mjs) | Geodesic $S^3$ filter: **`9.01° → 1.87°` RMS** |
| [`examples/ik-elbow.mjs`](examples/ik-elbow.mjs) | Two-link IK composing `VAEKTOR exp` + recovered `SPEAR` elbow kernel |

---

## Cryptographic Production Gates (`G1–G5`)

Verified continuously on GitHub Actions (`6/6` green on `main`, `release/vaektor_receipt.json` SHA-256 `6ccc25477ff75196982c5745bad2926ba6ce365aaf6af056cd67ed0c789d3c55`):

| Gate | Requirement | Status |
| :--- | :--- | :---: |
| **G1. Frozen ABI** | `vaektor_se3_{exp,log,exp_batch,log_batch,jacobian,jacobian_inv}` unchanged | `PASS` |
| **G2. Multi-Runtime** | Node 22/24, Python `ctypes`, Chromium WASM, C99 `ASan + UBSan` | `PASS` |
| **G3. Certified Numerics** | `50 000` twists vs `kernel-forge` S1 header (`c2ec1476...`), `0` violations, `4.44e-16` max err | `PASS` |
| **G4. Integrity & MIT** | Real SHA-256 check across **`301/301`** entries in `SHA256SUMS` + `MIT` license | `PASS` |
| **G5. Zero-Import WASM** | `vaektor.wasm` (`11 054 B`) has **`0`** external WebAssembly imports | `PASS` |

Grounded via `xeno-audit-cli --ground-claims` (**`12/12` claims verified**, `0` tampered).

---

## Honest Limits

- **License:** Open-source under the **MIT License** ([`LICENSE`](LICENSE)). Optional paid audits and custom engineering are available separately ([`LICENSE-COMMERCIAL.md`](LICENSE-COMMERCIAL.md)).
- **Antipodal $\theta = \pi$:** `q` and `-q` are pose-equivalent; both C and JS enforce canonical half-turn sign (`w == 0` → first nonzero vector component `>= 0`).
- **Uniform pose clouds:** `S2` yields no speedup on unstructured uniform distributions; `XPv4-ADAPTIVE` falls back to a flat scan with `0` recall misses.
- **Opt-in FP32 isolation:** [`release/vaektor_fast_f32.h`](release/vaektor_fast_f32.h) is lossy FP32 (`< 1e-4` on `|θ| ≤ 1 rad`) and must NOT replace the certified FP64 ABI (`vaektor.h`).
- **Huge-angle trig reduction:** Cody-Waite reduction in `release/standalone_math.c` targets bounded SE(3) angles; Payne-Hanek arbitrary-angle reduction (`|θ| > 1e6`) is tracked in [`docs/CAVEATS_AND_ROADMAP.md`](docs/CAVEATS_AND_ROADMAP.md).
- **DGX Spark GPU execution:** `cuda/vaektor_se3_cuda.cu` compiles cleanly with real `nvcc` in CI (`sm_80`/`sm_90`/`compute_90`, run `52025189615`), while physical `GB10 sm_121` execution remains `unverified` pending the receipt from [`docs/DGX_SPARK_AGENT_BOOK.md`](docs/DGX_SPARK_AGENT_BOOK.md). Currently uses `cudaMallocManaged` (not `zero_copy = 0`).

---

## Licensing (`MIT`) & Optional Commercial Services

| Option | Use Case | Terms |
| :--- | :--- | :--- |
| **Open Source (`MIT`)** | Research, evaluation, open-source, proprietary, OEM, and SaaS | Free and permissive under the **MIT License** — see [`LICENSE`](LICENSE) |
| **Commercial Services (optional)** | Bespoke kernel integration, audits, and SLA support | Express Audit `€99` or custom agreement — see [`LICENSE-COMMERCIAL.md`](LICENSE-COMMERCIAL.md) |

Portal: **[ko-fi.com/bahira](https://ko-fi.com/bahira)**

<details>
<summary><strong>XENO 21-Site Ecosystem Observatory</strong></summary>

| Repository | Layer | Live GitHub Pages |
| :--- | :--- | :--- |
| **[`bahira/bahira.github.io`](https://github.com/bahira/bahira.github.io)** | Central Hub (14 zero-import `wasm32` modules) | **[bahira.github.io](https://bahira.github.io/)** |
| **[`bahira/xeno`](https://github.com/bahira/xeno)** | Lossless `BF16 v7`, `XNF8`, `XPv4`, `DFlash2`, `SimpleLoop`, CUDA | **[bahira.github.io/xeno](https://bahira.github.io/xeno/)** |
| **[`bahira/xeno-lang`](https://github.com/bahira/xeno-lang)** | `XL` v2.6.1 compiler (C99 / AVX-512 / WASM32 / CUDA / WGSL + `xl.mind.se3.receipt.v1` Ed25519) | **[bahira.github.io/xeno-lang](https://bahira.github.io/xeno-lang/)** |
| **[`bahira/xeno-osfs`](https://github.com/bahira/xeno-osfs)** | Transparent compressed VFS & `XVM v3/v4/v6 + XVM-CERT` | **[bahira.github.io/xeno-osfs](https://bahira.github.io/xeno-osfs/)** |
| **[`bahira/SpearVM`](https://github.com/bahira/SpearVM)** | CPU SIMD math, `SPUR-TERNLOG` W^X JIT, `SPUR-KAN`, `DFlash2` | **[bahira.github.io/SpearVM](https://bahira.github.io/SpearVM/)** |
| **[`bahira/xeno-browser`](https://github.com/bahira/xeno-browser)** | Auto-hybrid browser, `PDF-SHIELD`, `GSUB-SHIELD`, `XMVP`, `H264-CNN` | **[bahira.github.io/xeno-browser](https://bahira.github.io/xeno-browser/)** |
| **[`bahira/kernel-forge`](https://github.com/bahira/kernel-forge)** | Exact Bernstein minimax proofs, `KILO-PDF`, `S1 VAEKTOR-CERTIFIED` | **[bahira.github.io/kernel-forge](https://bahira.github.io/kernel-forge/)** |
| **[`bahira/xeno-kernel`](https://github.com/bahira/xeno-kernel)** | Bare-metal UEFI x86-64 microkernel + `XENO-BARE-BRAIN` | **[bahira.github.io/xeno-kernel](https://bahira.github.io/xeno-kernel/)** |
| **[`bahira/Vaektor`](https://github.com/bahira/Vaektor)** | SE(3) `exp`/`log`/6×6 Jacobian (JS/C99/WASM/CUDA) + `S2` B&B | **[bahira.github.io/Vaektor](https://bahira.github.io/Vaektor/)** |
| **[`bahira/omega-inference`](https://github.com/bahira/omega-inference)** | Exact integer decision certificates + `OMEGA-LMHEAD` CUDA | **[bahira.github.io/omega-inference](https://bahira.github.io/omega-inference/)** |
| **[`bahira/xeno-jepa`](https://github.com/bahira/xeno-jepa)** | BF16 JEPA + `S4` block-SO(3) Lie transport + `S5` rollouts | **[bahira.github.io/xeno-jepa](https://bahira.github.io/xeno-jepa/)** |
| **[`bahira/xeno-video`](https://github.com/bahira/xeno-video)** | Lossless `.xv v2` + `XVL1` Lazarus SSE4.2 CRC32C self-healing | **[bahira.github.io/xeno-video](https://bahira.github.io/xeno-video/)** |
| **[`bahira/xeno-db`](https://github.com/bahira/xeno-db)** | `S8 PLATO-DB` + `S7` certified exact `TOP-K` + CRC32C | **[bahira.github.io/xeno-db](https://bahira.github.io/xeno-db/)** |
| **[`bahira/superspear`](https://github.com/bahira/superspear)** | Symbolic regression (`143` kernels / `79` fast slots) + PULSE v2 | **[bahira.github.io/superspear](https://bahira.github.io/superspear/)** |
| **[`bahira/experiments`](https://github.com/bahira/experiments)** | Claims index, papers, `P8` Plato MoE | **[bahira.github.io/experiments](https://bahira.github.io/experiments/)** |
| **[`bahira/xeno-showcase`](https://github.com/bahira/xeno-showcase)** | Interactive demos & gallery | **[bahira.github.io/xeno-showcase](https://bahira.github.io/xeno-showcase/)** |
| **[`bahira/xeno-audit-cli`](https://github.com/bahira/xeno-audit-cli)** | Readiness audit & `--ground-claims` receipt verifier | **[bahira.github.io/xeno-audit-cli](https://bahira.github.io/xeno-audit-cli/)** |
| **[`bahira/xeno-arch`](https://github.com/bahira/xeno-arch)** | `XENO-BUCKET-IEEE`, Engine v2.1 CUDA Graphs, `XIB-v4` WASM | **[bahira.github.io/xeno-arch](https://bahira.github.io/xeno-arch/)** |
| **[`bahira/xeno-olap-wasm`](https://github.com/bahira/xeno-olap-wasm)** | Zero-import `wasm32` OLAP over compressed FP32 tiles | **[bahira.github.io/xeno-olap-wasm](https://bahira.github.io/xeno-olap-wasm/)** |
| **[`bahira/xpv4-quantum-d128`](https://github.com/bahira/xpv4-quantum-d128)** | Zero-mat Ising B&B, `THERMO_CERTIFIED(eps)`, CUDA quantum kernel | **[bahira.github.io/xpv4-quantum-d128](https://bahira.github.io/xpv4-quantum-d128/)** |
| **[`bahira/xeno-algebraic-jewels`](https://github.com/bahira/xeno-algebraic-jewels)** | Kulisch92, Freivalds `F_{2^61-1}`, Mahler `(2-U)`, 0-mul RBF, greedy `SE(3)` MITM | **[bahira.github.io/xeno-algebraic-jewels](https://bahira.github.io/xeno-algebraic-jewels/)** |

</details>
