<div align="center">

<a href="https://bahira.github.io/Vaektor/">
  <img src="docs/assets/vaektor-hero-banner.svg" alt="VÆKTOR v3.12.0 — Certified Float64 SE(3) Lie Algebra" width="100%"/>
</a>

<br/>

[![CI](https://github.com/bahira/Vaektor/actions/workflows/ci.yml/badge.svg)](https://github.com/bahira/Vaektor/actions/workflows/ci.yml)
[![CUDA Compile](https://github.com/bahira/Vaektor/actions/workflows/cuda-compile.yml/badge.svg)](https://github.com/bahira/Vaektor/actions/workflows/cuda-compile.yml)
[![Ground Claims](https://github.com/bahira/Vaektor/actions/workflows/ground-claims.yml/badge.svg)](https://github.com/bahira/Vaektor/actions/workflows/ground-claims.yml)
[![Shift-Left Gate](https://github.com/bahira/Vaektor/actions/workflows/shift-left.yml/badge.svg)](https://github.com/bahira/Vaektor/actions/workflows/shift-left.yml)
[![GitHub Pages](https://img.shields.io/badge/Live_Lab-0--Import_WASM-0ea5e9?logo=github)](https://bahira.github.io/Vaektor/)
[![License: MIT](https://img.shields.io/badge/license-MIT-34d399.svg)](LICENSE)

**[Live WASM Workbench](https://bahira.github.io/Vaektor/)** · **[Gold Saucer Arcade](https://bahira.github.io/Vaektor/arcade.html)** · **[14 GDDs](docs/gdd/README.md)** · **[SE(3) MITM & Jewels Lab](https://bahira.github.io/Vaektor/se3-mitm-demo.html)** · **[Secret of Levier-IA](https://bahira.github.io/Vaektor/secret-of-levier-ia.html)** · **[Naruto vs Son Goku](https://bahira.github.io/Vaektor/naruto-vs-goku.html)** · **[Goku vs Bio-Mech Boss](https://bahira.github.io/Vaektor/goku-vs-biomech.html)** · **[16K Raw WebGL2](https://bahira.github.io/Vaektor/raw-webgl2-arena.html)** · **[Son Goku SS4 3D](https://bahira.github.io/Vaektor/goku-ss4.html)** · **[Top 10 Must-Haves](docs/TOP10_MUST_HAVES.md)** · **[DGX Spark Agent Book](docs/DGX_SPARK_AGENT_BOOK.md)** · **[Caveats & Top 25](docs/CAVEATS_AND_ROADMAP.md)** · **[CHANGELOG](CHANGELOG.md)** · **[CODEX](CODEX.md)** · **[AUDIT](AUDIT.md)**

</div>

---

## Why VÆKTOR — Engineering Strengths

Most SE(3) libraries pull in Eigen/BLAS/Emscripten glue, lose precision near $\theta = 0$, $\pi$, or $2\pi$, or fail silently on extreme-scale quaternions. **VÆKTOR `v3.12.0`** ships a frozen 6-function Float64 ABI across C99, freestanding zero-import WASM, JavaScript/TypeScript, `XL v2.0.0`, and CUDA — verified down to machine epsilon with cryptographic receipts.

| Strength | Mechanism | Verified Evidence |
| :--- | :--- | :--- |
| **Beats V8 JIT JS — even with copies** | Zero-division Cody-Waite `π/2` reduction + deg-17/16 Horner `sin`/`cos` + 3-region deg-23 Horner `atan2` in [`release/standalone_math.c`](release/standalone_math.c) | `fair_bench.cjs` 31-run median: WASM `87.52 ns` `exp` / `145.98 ns` `log` **vs JS `100.16` / `175.25 ns`** |
| **Tiny freestanding silicon binary** | Clang 18 + `wasm-ld` `-ffreestanding -nostdlib`, zero external imports, zero WASI, zero heap | **`11 054 B`** · **`0` imports** · `docs/vaektor.wasm` byte-identical to `release/vaektor.wasm` |
| **Machine-epsilon cross-runtime parity** | Double-angle single `sin`/`cos` in `exp`, zero-trig `D = (1 − 0.5·scale·w)/s` in `log`, cancellation-free half-angle `D` in `J⁻¹` | JS ↔ WASM `maxExp` **`1.11e-16`**, `maxLog` **`1.67e-16`**, Python `ctypes` **`5.55e-17`** |
| **`kernel-forge` S1 certified polynomials** | Exact rational Bernstein hull bounds (`#include "vaektor_s1_cert.h"` directly inside `vaektor.c` & `vaektor_se3_cuda.cu`) | **`50 000` twists, `0` violations**, `max_exp_log_err = 4.44e-16` (incl. `kf_s1_inv_j_coef_*`) |
| **Singularity & extreme-scale armored** | `max(|q_i|)` prescaling, canonical half-turn sign at $\theta = \pi$ (`q == -q`), explicit `|sin(θ/2)| < 1e-12` guard at $\theta = 2\pi k$ | Tested across `1e-300` / `1.0` / `1e300`, `2 048` near-$\pi$ perturbations, `ASan + UBSan` clean |
| **`S2` exact pose search + `XPv4-ADAPTIVE`** | AABB + $S^3$ cone super-pages (`vaektor_s2_bnb.h`, zero heap) with `< 12.5%` probe guard falling back to flat scan | Clustered `1 024` poses: **`32/1 024` `log()` calls (`96.9%` saved, `31/32` pages pruned, `0` misses)** |

---

## Verified Benchmarks (`v3.11.0 → v3.12.0`)

<p align="center">
  <img src="docs/assets/vaektor-perf-chart.svg" alt="VÆKTOR v3.12.0 Latency and Machine-Epsilon Tightening Chart" width="100%"/>
</p>

| Metric (`N = 16 384`, Linux x86-64) | `v3.11.0` Baseline | `v3.12.0` Measured | Gain |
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
| **`XL v2.0.0` Kernel** | [`xl/vaektor_se3_batch.xl`](xl/vaektor_se3_batch.xl) · [`facts.json`](xl/vaektor_se3_batch.facts.json) | `@no_alloc` + `@no_io` FP64 `(B, C, D)` batch, 6 `@prop` checks, signed `xlc.facts.v1` receipt `17c555e5...` |
| **CUDA (`DGX Spark GB10`)** | [`cuda/vaektor_se3_cuda.cu`](cuda/vaektor_se3_cuda.cu), [`docs/DGX_SPARK_AGENT_BOOK.md`](docs/DGX_SPARK_AGENT_BOOK.md) | Unit-quaternion `θ=π`-safe `exp`/`log`, `6×6 J`, `S2` B&B, `nvcc` CI green |
| **Opt-in `FP32` CSE Fast** | [`release/vaektor_fast_f32.h`](release/vaektor_fast_f32.h) | Adapted from `superspear` UC5 (`max_coeff_err=2.38e-5`, isolated from FP64 ABI) |
| **`S2` Exact B&B (C99 & JS)** | [`release/vaektor_s2_bnb.h`](release/vaektor_s2_bnb.h), [`examples/certified-se3-argmax.mjs`](examples/certified-se3-argmax.mjs) | AABB + $S^3$ cone pruning + `XPv4-ADAPTIVE` `< 12.5%` probe guard |

---

## Engine Toolkit, MCP Server & Agent Skill

Zero external npm dependencies (`Node 22+` built-ins only), backed directly by the frozen `11 054 B` zero-import [`release/vaektor.wasm`](release/vaektor.wasm):

| Surface | Entry Point | What It Provides |
| :--- | :--- | :--- |
| **Unified ESM Toolkit** | [`engine/index.mjs`](engine/index.mjs) ([`index.d.ts`](engine/index.d.ts)) | Universal Node/Browser `loadVaektorWasm()` + zero-alloc `createBatch()`, `SE(3)` ops + converters, 2-bone IK + batched FK, `VKP1` codec (`vkp1-codec.mjs`), `S³` filter, `S2` search (+ auto-tuner), **`portal-bridge.mjs` & `audio-mixer.mjs`** (Gold Saucer portal, GP/`D→SSS`/quests, SHA-256 receipts, music↔voice ducking), **`exact-numerics.mjs`, `valuation-filter.mjs`, `se3-mitm.mjs`** (ported from [`xeno-algebraic-jewels`](https://github.com/bahira/xeno-algebraic-jewels)), **`rigid-fracture.mjs`, `crowd-traffic.mjs`, `mesh-ops.mjs`, `procedural-textures.mjs`, `skeletal-rig.mjs`, `hitboxes.mjs`, `cloth.mjs`, `particles.mjs`, `camera-director.mjs`, `world-graph.mjs`, `rpg-systems.mjs`, `scene-blueprint.mjs`** (`16/16` mirrored verbatim to `docs/engine/`), standalone **[`vaektor-glb.mjs`](docs/vaektor-glb.mjs)** (GLB 2.0 + GPU DQS), plus **[Top 10 Must-Haves](docs/TOP10_MUST_HAVES.md)** |
| **Stdio MCP Server (`2025-06-18`)** | [`mcp/vaektor-mcp.mjs`](mcp/vaektor-mcp.mjs) ([`README`](mcp/README.md) · [`Report`](docs/MCP_INTEGRATION_REPORT.md)) | Zero-dep JSON-RPC 2.0 (NDJSON, multi-header `Content-Length`, batch arrays, compact JSON `-29.7%` bytes, **`65.07 ms`** cold start, **`104.3k poses/s`** batch): **39 annotated tools** w/ `outputSchema` (incl. `vaektor_se3_mitm_search`, `vaektor_se3_mitm_benchmark`, `vaektor_exact_numerics`, `vaektor_freivalds_verify`, `vaektor_valuation_rbf_filter`, `vaektor_camera_director`, `vaektor_world_layout`, `vaektor_rpg_simulate`, `vaektor_glb_inspect`, `vaektor_mesh_generate`, `vaektor_particle_sim`, `vaektor_scene_scaffold`), **13 resources** (incl. `vaektor://algebraic-jewels`, `vaektor://glb-engine`, `vaektor://game-systems`), **7 prompts**, self-healing error codes |
| **Auto-Discovery & Setup CLI** | [`.mcp.json`](.mcp.json) · [`mcp/setup.mjs`](mcp/setup.mjs) | Portable repo discovery + `--config` / `--install` (8 clients: Antigravity, Claude Code/Desktop, Cursor, Windsurf, VS Code, Codex, Generic) + live `--doctor` latency & framing probe |
| **Agent Skill** | [`.agents/skills/vaektor-engine/SKILL.md`](.agents/skills/vaektor-engine/SKILL.md) | Reusable AI agent skill with backend selection, `[rho, phi]` / `[qw, qx, qy, qz, tx, ty, tz]` conventions, `2π`/`θ=π` pitfalls, and verification commands |

```bash
# Run engine (incl. Top 10 + fracture/crowd + 16 browser mirrors + portal/audio/VKP1), MCP stdio (39 tools), GLB & example tests
npm test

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
| **[Gold Saucer Arcade Hub](https://bahira.github.io/Vaektor/arcade.html)** | **Zero-CDN ESM Portal** (`portal-bridge.mjs` + `audio-mixer.mjs`) | Unified **12-attraction** arcade hub linking **4 wings** (`Hub`, `Arena`, `Tavern`, `Lab`), shared **GP tokens**, global **`D → SSS` Style Rank**, **8 cross-game quests**, FIPS 180-4 **SHA-256 save receipts**, same-origin overlay modal, export/import/reset vault, and **14 production-ready French GDDs** ([`docs/gdd/README.md`](docs/gdd/README.md)) | — |
| **[Ashen Veil — Arène 4v4](https://bahira.github.io/Vaektor/games/ashen-veil/Ashen_Veil_Arene_4v4.html)** | **Zero-CDN Recovered Game** (`vkp1-codec.mjs`) | Tactical **4v4 coliseum** (+ *Colisée Lite* & *V18* companion builds), input buffering, portal return pill, and self-contained **`VKP1`** replay compression | — |
| **[Neon Coven](https://bahira.github.io/Vaektor/games/neon-coven/index.html)** | **Zero-CDN Recovered Game** (`WebP` + `Soundscape`) | Occult **deckbuilder** streamlined from **`23.33 MiB → 402.90 KiB` (`-98.31%`)** with SHA-256 deduplicated `WebP` assets, procedural soundscape (0 missing MP3 404s), offline-safe PeerJS duo, and portal hooks | — |
| **[Amber Vigil](https://bahira.github.io/Vaektor/games/amber-vigil/Amber-Vigil.html)** | **Zero-CDN Recovered Game** (`en/fr/ja/zh` Audio Ducking) | Narrative **oracle & tactical tavern encounters** (`67` files, `3.78 MiB`), multilingual voice ducking (inspired `audio-mixer.mjs`), and portal return/boss hooks | — |
| **[Secret of Levier-IA · Grand World](https://bahira.github.io/Vaektor/secret-of-levier-ia.html)** | **Three.js r170 + WASM SE(3)** | Zero-build, zero-CDN **HD-2D Action RPG (*Secret of Mana × Vagrant Story × FF*)** · **Playable Lv.50 Prologue** (*Celestial Citadel* vs *Archon Prime*) + **27.5 s JP-voiced Opening Cutscene (EN subs)** (`vaektor.wasm` `C² SE(3)` B-Spline) · **220×220 · 7 climates** (*Temperate, Ochre Desert, Boreal Tundra, Obsidian Caldera, Storm Marsh, PBR Catacombs, Citadel*), **3 enterable buildings**, **3-floor tiled PBR Catacombs** (`tex-dungeon-{floor,wall}` + Sobel normals) · **persistent chests** (`chest-open.webp`, `localStorage` v3) · **Evolving Signature Weapons** (*Levier Blade* & *XENO Scepter* — WXP, Mastery Lv.1–5, 5 skins, 8 active skills, 10 passives, pixel-locked shader evolution) · **3 Summons** (*Ignis-Solaris*, *Leviathan-XENO*, *Astral Valkyrie* + 12 `SE(3)` spears) · **12 quests** (6 main + 6 side) · **3D SE(3) Battle Sphere**, **touch 3D Ring**, **4-mode Co-op** · **73 assets (`50 WebP/JPG` + `23 MP3`: 18 neural JP voices + 5 orchestral OSTs)** | <a href="https://bahira.github.io/Vaektor/secret-of-levier-ia.html"><img src="docs/assets/demo-secret-of-levier-ia.png" width="220" alt="Secret of Levier-IA Grand World Edition HD-2D Action RPG"/></a> |
| **[Naruto vs Son Goku · VÆKTOR Clash](https://bahira.github.io/Vaektor/naruto-vs-goku.html)** | **Three.js r170 + WASM SE(3)** | Zero-build, zero-CDN playable 2.5D fighting game · **SSS Anime Cel Shader** (backlit translucency + energy bounce) · volumetric fBM beams + Rasengan/Rasenshuriken · procedural PBR temple floor & swaying SSS crimson silk banners · **4 screaming Naruto `ja-JP-KeitaNeural` voices + 5 Goku JP screams + Boss OST (`0.45×` ducking)** · virtual mobile touch pad · optional SE(3) hitbox cage & SSS toggles | <a href="https://bahira.github.io/Vaektor/naruto-vs-goku.html"><img src="docs/assets/demo-naruto-vs-goku.png" width="220" alt="Naruto vs Son Goku 2.5D Fighter"/></a> |
| **[10-Subsystem Native Engine Lab](https://bahira.github.io/Vaektor/vaektor-engine-lab.html)** | **0-Three.js Raw WebGL2** (`vaektor-gl2.mjs`) | **Volumetric Fog + Light Shafts**, **half-res SSAO + bilateral blur**, **jittered Bokeh DoF**, **Subsurface Scattering (SSS)** (translucent orb, rig & crimson silk cape), **Polygon Mesh toolkit**, **10-bone GPU DQS Skeletal Rig**, **5 procedural PBR texture sets**, **SoA instanced Particles**, **SE(3) Hitbox debugger + collision sparks**, **XPBD Cloth cape**, **5 ACES Color Grading presets** · `11 054 B` WASM (`0.70–0.90 ms` sim) · **`7.4%` / `8.0%`** mobile HUD | <a href="https://bahira.github.io/Vaektor/vaektor-engine-lab.html"><img src="docs/assets/demo-engine-lab.png" width="220" alt="10-Subsystem Native Engine Lab"/></a> |
| **[Goku SSJ4 vs Bio-Mech 96J](https://bahira.github.io/Vaektor/goku-vs-biomech.html)** | **Three.js r170 + WASM SE(3)** | FighterZ Goku SSJ4 (`31` bones, **SSS fur/skin/cloth**) vs **6×16-joint Colossus** (`96` joints) + **528-body rainy-night Tokyo PBR city** (`64` glass towers, `224` concrete chunks, `48` clearcoat cars, `96` fleeing citizens, `64` cobra lamps/barriers, `96` blood/coolant droplets) · **`655 SE(3)/F`** (`expBatch`, `~300–400 µs`, `353` draw calls clash) · **volumetric fBM plasma beams + 12 Mach cones** · **6 screaming `ja-JP-KeitaNeural` voices (`192 kbps`, `-11.7..−12.3 dB`) + 48.04 s Boss OST (`0.46×` ducking)** · mobile HUD **`5.8%` / `6.9%`** | <a href="https://bahira.github.io/Vaektor/goku-vs-biomech.html"><img src="docs/assets/demo-goku-vs-biomech.png" width="220" alt="Goku SSJ4 vs Bio-Mech Colossus"/></a> |
| **[16K Hyper-Swarm Arena](https://bahira.github.io/Vaektor/raw-webgl2-arena.html)** | **0-Three.js Raw WebGL2** (`vaektor-gl2.mjs`) | Cook-Torrance GGX PBR · **4× MSAA Linear HDR Bloom** · `32 B/inst` · beveled `geoAeroDartPro` · live A/B vs lazy-loaded Three.js r170 · mobile-first **`8%` HUD** + pinch-zoom | <a href="https://bahira.github.io/Vaektor/raw-webgl2-arena.html"><img src="docs/assets/demo-raw-arena.png" width="220" alt="16K Hyper-Swarm Arena"/></a> |
| **[Orbital Docking Control](https://bahira.github.io/Vaektor/orbital-docking.html)** | **0-Three.js Raw WebGL2** | Earth-from-LEO Rayleigh atmosphere + clouds · gold Kapton MLI · sapphire PV cells · `6×6 J⁻¹` (`‖J·J⁻¹−I‖ = 2.0e-16`) · `S³` healer (`31.8° → 3.6°`) · `5.3× VKP1` · mobile-first **`8%` HUD** + pinch-zoom | <a href="https://bahira.github.io/Vaektor/orbital-docking.html"><img src="docs/assets/demo-orbital.png" width="220" alt="Orbital Docking Control"/></a> |
| **[Bio-Mech 96-Joint IK + S2](https://bahira.github.io/Vaektor/biomech-ik-s2.html)** | **0-Three.js Raw WebGL2** | Reflective robotics studio · `6×16` carbon-fiber & titanium arms (`exp_batch(96)`) · `S2` B&B (`90.6%` pruned, `0` misses) · `XPv4-ADAPTIVE` fallback · mobile-first **`8%` HUD** + pinch-zoom | <a href="https://bahira.github.io/Vaektor/biomech-ik-s2.html"><img src="docs/assets/demo-biomech.png" width="220" alt="Bio-Mech 96-Joint IK"/></a> |
| **[Son Goku SS4 · Kamehameha](https://bahira.github.io/Vaektor/goku-ss4.html)** | **Three.js r170** + GLTF | FighterZ face/hair sculpt (**SSS cel fur, skin, pants & sash**) · real-time ground destruction · dynamic crater · **screaming `ja-JP-KeitaNeural` voices + 48.04 s Boss OST toggle** · bloom & energy shaders · mobile HUD **`7%` / `16%`** | <a href="https://bahira.github.io/Vaektor/goku-ss4.html"><img src="docs/goku-ss4-preview.png" width="220" alt="Son Goku SS4"/></a> |
| **[SE(3) & 6×6 Jacobian Workbench](https://bahira.github.io/Vaektor/)** | Three.js r170 + WASM32 | Orbitable geodesic screw helix `exp(t·ξ)`, live 6×6 Jacobian heatmap, in-browser 16K WASM vs JS benchmark · mobile hero **`17%` HUD** | — |
| **[SE(3) MITM & Algebraic Jewels Lab](https://bahira.github.io/Vaektor/se3-mitm-demo.html)** | Zero-CDN Browser ESM | Interactive `256²`/`512²` greedy `SE(3)` `Z₂` MITM (`q ~ −q`) + pruning matrix + Entropy Auto-Tuner · live **Kulisch92** `0 ULP`, **Freivalds `F_{2^61−1}`** vs CRT blind-spot, **Mahler `(2−U)`** circulant FFT & **0-mul IEEE-754 RBF** pre-filter (`0 FN`) | <a href="https://bahira.github.io/Vaektor/se3-mitm-demo.html"><img src="docs/assets/demo-se3-mitm.png" width="220" alt="SE(3) MITM and Algebraic Jewels Lab"/></a> |

### Mobile UX & Cinema Audio

- **Mobile-first HUDs (Playwright verified, `0` console/page/HTTP errors, `0` horizontal overflow):** HUD coverage **`7.4%` portrait / `8.0%` landscape** on Engine Lab (`7.2%` desktop), **`5.8%` / `6.9%`** on Boss Battle (`7.9%` desktop), `7%` / `16%` on Goku SS4, `8%` across the 3 earlier Raw WebGL2 demos, `17%` on `index.html`, plus compact virtual touch controls on **Secret of Levier-IA** (`60 FPS` portrait) and **Naruto vs Son Goku**. Includes `100dvh`/`viewport-fit=cover`, one-tap eye toggle (`👁`), collapsible telemetry popover (`ⓘ`), multi-touch **pinch-to-zoom**, adaptive portrait FOV/pullback, and `1.5×` DPR cap on coarse pointers.
- **Neural JP Audio & Original OSTs (`ja-JP-KeitaNeural` / `ja-JP-NanamiNeural` + `sox`/`ffmpeg`, Web Audio zero-dependency):** **28 neural JP voicelines** (`192 kbps` stereo MP3): **6 Goku**, **4 Naruto**, and **18 Secret of Levier-IA** (**4 combat** `voice-yoann-slash`/`voice-romain-{heal,fire,lucent}` + **4 Opening VOSTFR** `narration-1..4.mp3` + **10 story/prologue/summon/boss/parry** `voice-alric-intro`, `voice-prologue-call`, `voice-summon-call`, `voice-yoann-{parry,ready}`, `voice-romain-ready`, `voice-seal-awaken`, `voice-vespera-{intro,phase2}`, `voice-victory-epilogue`), paired with **6 seamless-loop OSTs** — **5 Levier-IA orchestral tracks** (`sanctuary`, `boss`, `climates`, `catacombs`, `prologue`, crossfaded) and **48.04 s Boss Symphonic-Metal** (`938.8 KB`, `160 BPM`, `0.45–0.46×` ducking) — plus climate-shaped spatial procedural ambience & thunder SFX.

### Raw WebGL2 (`vaektor-gl2.mjs`) vs Three.js r170 — Measured A/B

Measured via [`docs/raw-webgl2-arena.html`](docs/raw-webgl2-arena.html) (`window.__arena.runBenchmark`, 1:1 instanced pass without post-FX bloom, median of 24 frames after warmup, `backend = "wasm"`, `11 054 B` 0-import WASM; live Raw mode additionally enables **4× MSAA Linear HDR Bloom**). *Environment note: headless Chromium + SwiftShader (CPU WebGL2 rasterizer); at `16K` overdraw, Cook-Torrance GGX + procedural noise costs more CPU fragment time in SwiftShader than Three.js's built-in shader.*

| Metric | Raw WebGL2 (`32 B/inst`) | Three.js r170 (`64 B/inst`) | Delta |
| :--- | ---: | ---: | ---: |
| Initial JS + WASM payload *(incl. PBR + HDR + Earth + Studio)* | **`115.4 KB`** | `1 307.0 KB` | **`11.3×` smaller** |
| Cold Init / Shader Compile | **`72.7 ms`** | `3 401.3 ms` | **`46.8×` faster** |
| `N = 8 192` WASM `exp_batch` | `0.6 ms` | `0.6 ms` | identical kernel |
| `N = 8 192` CPU pack / compose | **`< 0.1 ms`** | `0.2 ms` | **faster (0 mat4)** |
| `N = 8 192` CPU submit total | **`0.9 ms`** | `5.2 ms` | **`5.78×` faster** |
| `N = 8 192` GPU upload / frame | **`256 KB`** | `512 KB` | **`2.0×` less** |
| `N = 16 384` WASM `exp_batch` | `1.2 ms` | `1.2 ms` | identical kernel |
| `N = 16 384` CPU pack / compose | **`0.1 ms`** | `0.3 ms` | **`3.0×` faster** |
| `N = 16 384` CPU submit total *(SwiftShader CPU GGX)* | `4.2 ms` | **`2.1 ms`** | `0.5×` *(CPU frag)* |
| `N = 16 384` GPU upload / frame | **`512 KB`** | `1 024 KB` | **`2.0×` less** |

**Rule of thumb:** use **Raw WebGL2 (`vaektor-gl2.mjs`)** for photorealistic PBR/HDR micro-engines, volumetric fog/SSAO/DoF/color-grading post-FX, GPU DQS skinned rigs, particles, hitboxes, dense instanced swarms, robotics/GNC telemetry, and instant-boot embeds; keep **Three.js r170** for GLTF character rigs (like Son Goku SS4).

---

## Quick Start

```bash
# Root suite: engine (incl. Top 10 SE(3) + fracture/crowd + 16 browser mirrors + portal/audio/VKP1), GLB, 39-tool MCP stdio server & examples (88/88 PASS)
npm test

# Release JS / WASM suite, fair benchmark, cross-kernel validation & examples (21/21 PASS)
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

### Examples (`21/21 PASS` · Root `npm test` `88/88 PASS`)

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

Contact: **`romain@levier-ia.fr`** · Portal: **[ko-fi.com/bahira](https://ko-fi.com/bahira)**

<details>
<summary><strong>XENO 21-Site Ecosystem Observatory</strong></summary>

| Repository | Layer | Live GitHub Pages |
| :--- | :--- | :--- |
| **[`bahira/bahira.github.io`](https://github.com/bahira/bahira.github.io)** | Central Hub (14 zero-import `wasm32` modules) | **[bahira.github.io](https://bahira.github.io/)** |
| **[`bahira/xeno`](https://github.com/bahira/xeno)** | Lossless `BF16 v7`, `XNF8`, `XPv4`, `DFlash2`, `SimpleLoop`, CUDA | **[bahira.github.io/xeno](https://bahira.github.io/xeno/)** |
| **[`bahira/xeno-lang`](https://github.com/bahira/xeno-lang)** | `XL` v2.0.0 compiler (C99 / AVX-512 / WASM32 / CUDA / WGSL) | **[bahira.github.io/xeno-lang](https://bahira.github.io/xeno-lang/)** |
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
