# CHRONO AETHER — Post-Swarm Performance Benchmark Report

**Date:** `2027-01-01`  
**Environment:** Windows 10 x64 (`win32 10.0.19045`), Node.js `v24.13.0`, Microsoft Edge Headless `159.0.0.0` (`ANGLE / Vulkan 1.3.0 SwiftShader Device (Subzero)` CPU rasterizer, `1280×800`, `dpr: 1`, `quality: ultra`, `swarm: 2048`)  
**Benchmark Script:** [`scripts/benchmark-chrono-aether.mjs`](../../scripts/benchmark-chrono-aether.mjs)  
**Active Accelerators:** `vaektorWasm: true` · `xlSimd: true` · `xlHolo: true` · `workerActive: true`

---

## 1. Headline Results vs. Pre-Swarm Baseline

| Metric | Baseline | Post-Merge | Change | Speedup |
|---|---:|---:|---:|---:|
| **`simBootMs`** (`createChronoSim` w/ real WASM) | `13.59 ms` | **`10.086 ms`** | `-25.78%` | **1.35×** |
| **`simBossStepMs`** (600 steps, mean, 2048 swarm) | `0.6411 ms` | **`0.1961 ms`** (p50 `0.1563`, p95 `0.3532`, p99 `0.6345`) | `-69.41%` | **3.27×** |
| **`simSkyStepMs`** (600 steps, mean, 2048 swarm) | `0.5888 ms` | **`0.2115 ms`** (p50 `0.1601`, p95 `0.4366`, p99 `0.6359`) | `-64.08%` | **2.78×** |
| **`rigMesh96BuildMs`** (128×160 front+back, res 96) | `761.79 ms` | **`242.52 ms`** cold* (`4,998 v / 8,732 t / 20 bones`) | `-68.16%` | **3.14×** |
| **`evalRigMs`** (1,000 iters, reused scratch) | `0.0424 ms` | **`0.0005 ms`** pure (p50 `0.0005`, p95 `0.0006`, p99 `0.0009`) | `-98.82%` | **84.8×** |
| **`sampleAndEvalRigMs`** (pose sample + FK eval) | `0.0424 ms` | **`0.0228 ms`** (p50 `0.0173`, p95 `0.0432`, p99 `0.0886`) | `-46.23%` | **1.86×** |

> *Note on `rigMesh96BuildMs`:* This suite runs a single cold invocation (including initial V8 JIT warmup and first `loadHoloStackXl` invocation), finishing at **`242.52 ms`** — strictly under the `< 250 ms` target. In steady-state warm loops (`vaektor-opt`), the same 128×160 dual-view build runs at **`~155.94 ms` median** (**4.89×** faster than baseline).  
> *Note on `evalRigMs`:* Pure `evaluateRig()` takes **`0.5 µs`**, while `sampleArticulatedPose() + evaluateRig()` combined takes **`22.8 µs`**. Both are well under 0.05 ms per actor (~`0.25 ms` total for an 11-actor scene).

---

## 2. Simulation Step & Swarm Budget Scaling (Node.js)

All simulation runs executed with real `docs/vaektor.wasm` (`usingVaektorWasm: true`) and `docs/vaektor-xl-simd.wasm` (`usingXlSimd: true`), 60 warmup steps followed by 600 timed steps (`dt = 1/60`).

| Workload | Swarm | Mean (ms) | p50 (ms) | p95 (ms) | p99 (ms) | Min (ms) | Max (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|
| Boss Battle (`600` steps) | 2048 | `0.1961` | `0.1563` | `0.3532` | `0.6345` | `0.1433` | `0.9310` |
| Sky-Sea Overworld (`600` steps) | 2048 | `0.2115` | `0.1601` | `0.4366` | `0.6359` | `0.1485` | `0.7887` |
| Boss Battle (`240` steps, `perf`) | 640 | `0.0622` | `0.0590` | `0.0710` | `0.1258` | `0.0553` | `0.2695` |
| Boss Battle (`240` steps, `high`) | 1280 | `0.1213` | `0.1199` | `0.1398` | `0.1847` | `0.1110` | `0.1902` |
| Boss Battle (`240` steps, `ultra`) | 2048 | `0.1968` | `0.1899` | `0.2766` | `0.3721` | `0.1468` | `0.6659` |

Scaling is almost perfectly linear with particle count (`0.062 ms` → `0.121 ms` → `0.197 ms`), leaving **> 98% of a 16.67 ms 60 FPS frame budget** free for rendering even at full `ultra` (2,048 particles).

---

## 3. INT8 Quantized BVH Build & Frustum Culling (All 4 Eras)

Measured over 200 build iterations and 1,000 cull iterations per era using a full-scene ortho-style frustum (worst-case traversal, 0% culled) in Node.js:

| Era | Props | Build Mean (ms) | Build p95 (ms) | Cull Mean (ms) | Cull p95 (ms) |
|---|---:|---:|---:|---:|---:|
| `1000` (Zeal Plaza) | 27 | `0.0935` | `0.2144` | `0.0114` | `0.0228` |
| `600` (Mist Village) | 26 | `0.1005` | `0.1133` | `0.0059` | `0.0100` |
| `1999` (Midgar Slums) | 23 | `0.0329` | `0.0586` | `0.0033` | `0.0059` |
| `inf` (End of Time) | 20 | `0.0352` | `0.0820` | `0.0026` | `0.0054` |

In live headless Edge gameplay, perspective frustum culling discards **25.0%–29.6%** of era props (`19/27` visible in Title & Zeal Plaza, `15/20` visible in Boss Battle).

---

## 4. Live Headless Microsoft Edge CDP WebGL2 Benchmark (`1280×800`)

Measured against `http://127.0.0.1:4173/chrono-aether.html` using `C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe --headless=new` with SwiftShader Vulkan 1.3.0 software rasterization.

- **`bootToReadyMs`:** **`17,525.06 ms`** (`5/11` cast rigged at ready; remaining `6` streamed off-thread to `11/11` via the size-2 `rig-worker.mjs` pool) — down from `21,750 ms` ready / `39,605 ms` nav-to-first-frame prior audit **despite increasing the total cast from 7 to 11 actors**!
- **`consoleErrors`:** **`0`**
- **`workerActive`:** **`true`**
- **`actorsRigMsAvg`:** `604.6 ms` at `6/11` actors (initial humanoids) → **`1,431.6 ms`** at `11/11` actors (includes 26-bone winged `lavos` & `bahamut` + concurrent worker/SwiftShader CPU contention)

| Scene | Mode / Era | `perfStats.fps` | `perfStats.frameMs` | Wall FPS (`rAF`) | Wall Frame (ms) | Draw Calls | Triangles | Actors | Cull (vis/tot) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **Title** | `title` / `1000` | `86.4` | `112.2` | `0.51` | `1,970.17` | `27` | `35,577` | `6/11` | `19/27` |
| **Zeal Plaza** | `explore` / `1000` | `74.9` | `143.2` | `0.69` | `1,449.70` | `23` | `51,445` | `11/11` | `19/27` |
| **Sky-Sea** | `sky_map` / `1000` | `29.5` | `211.6` | `0.57` | `1,758.47` | `39` | `17,231` | `11/11` | `19/27` |
| **Boss Battle** | `battle` / `inf` | `13.2` | `236.2` | `0.29` | `3,477.15` | `29` | `45,045` | `11/11` | `15/20` |

> **Important SwiftShader Caveat:** Wall-clock `rAF` frame times (`1.45–3.48 s`) reflect pure CPU software rasterization of `1280×800` full-screen PostFX (MSAA, GTAO, volumetric fog, DoF, bloom, planar reflection) at `quality: ultra` inside headless Edge — **not** real GPU frame times. Draw calls (`23–39`) and triangle counts (`17.2k–51.4k`) are very light for modern discrete or integrated GPUs.

---

## 5. Honest Remaining Bottlenecks & Next Wins

1. **Telemetry Skew in `renderer.mjs` (`fpsSmooth` vs. actual wall frame time):**  
   In [`docs/chrono-aether/renderer.mjs`](renderer.mjs), `fpsSmooth` initializes at `60` and updates with `dtMs = Math.min(250, Math.max(0.5, nowMs - lastFrameTs))` using `fpsSmooth * 0.88 + (1000 / dtMs) * 0.12`. When `dtMs` hits the `250 ms` clamp (software rasterizers) or a fast spike happens right after boot, `perfStats.fps` can report `74.9–86.4` while actual `frameMs` is `112–143 ms` and wall `rAF` is `< 1 FPS`.  
   *Fix:* Seed `fpsSmooth` and `frameMsSmooth` from the first real frame delta, stop capping `dtMs` for telemetry (only cap simulation `dt`), and derive `fps` cleanly as `1000 / frameMsSmooth`.

2. **Background Worker CPU Contention & Large 26-Bone Winged Rig Cost (`1,431.6 ms` avg):**  
   While the size-2 Web Worker pool keeps the main thread responsive (`workerActive: true`), full 512px dual-view rigs — especially 26-bone winged `lavos` and `bahamut` — average `1,431.6 ms` when competing with SwiftShader CPU rasterizer threads.  
   *Fix:* Lower background rig concurrency to 1 worker on software WebGL renderers, pre-cache serialized rig binaries (IndexedDB) for repeat visits, or cap non-boss secondary NPC source resolution to `384 px` / `res: 80`.

3. **Per-Part Weapon `upload(1)` / `draw(1)` Calls in `renderer.mjs`:**  
   Lines ~2965–3050 issue separate `upload()` + `draw()` calls for every sub-part of each hero's weapon (`cael` Gunblade: 5 draws, `lyra` Staff: 3, `vivi` Rod: 3, `garnet` Twin Daggers: 3 = **14 draws/uploads per frame** for weapons alone), and Sky-Sea reaches **39 draw calls** (highest of all 4 scenes).  
   *Fix:* Merge static weapon sub-meshes into 1 vertex-colored mesh per hero weapon (cutting 14 draws down to 4) and batch the ornate *Epoch-Invincible* static hull/deck/mast parts.

4. **Boss Battle SwiftShader Fragment Fill (`3,477 ms` wall frame):**  
   Boss Battle is the heaviest raster pass (`2.4×` slower wall time than Zeal Plaza despite *fewer* triangles: `45k` vs. `51k`), pointing to fragment overdraw from additive bokeh swarm billboards (`2,048` motes), planar floor reflections, and full-screen volumetric/DoF/bloom PostFX.  
   *Fix:* Recommend `high` (`1,280` swarm, `2×` MSAA) or `perf` (`640` swarm, `0×` MSAA) auto-tiering when sustained `frameMsSmooth > 33 ms`.

5. **Real Hardware GPU Validation Needed:**  
   All browser numbers here are software-rasterized via SwiftShader. Running `node scripts/benchmark-chrono-aether.mjs` on a hardware GPU (dGPU/iGPU) will be required to confirm locked 60 FPS `ultra` frame pacing.

---

## 6. Reproduction

```powershell
node scripts/benchmark-chrono-aether.mjs --out benchmark-results.json
```

Optional flags: `--skip-browser`, `--steps 600`, `--frames 6`, `--url http://127.0.0.1:4173/chrono-aether.html`.
