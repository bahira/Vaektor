---
name: vaektor-character-factory
description: >-
  End-to-end reusable pipeline for creating, cutting out, rigging, animating,
  calibrating PBR/IBL, streaming off-thread, exporting, and visually QA-checking
  360° dual-view RigMesh-3D characters with VÆKTOR Engine. Use when generating
  new playable heroes, NPCs, enemies, summons, or bosses from front/back images
  or sprites, batch-exporting characters to WebGL2/GLB/Unity/Godot, tuning
  articulated bone poses or weapon attachments, or fixing character alpha,
  silhouette, proportion, seam, or shader regressions. Do not use for general
  SE(3) math, MCP server setup, or non-character procedural geometry.
---

# VÆKTOR Character Factory (`RigMesh-3D`)

Repeatable 6-stage runbook proven across 11 dual-view actors in *CHRONO AETHER* (`v3.13.0`, Zero Three.js, Raw WebGL2 HDR).

## Stage 1 — Parallel Front + Back A-Pose Generation

Generate front and rear views in parallel (`image-generator`) with strict geometric consistency:

- **Background**: Pure flat `#FFFFFF`, zero ground shadow, zero gradients, zero halo, zero props/weapons/text.
- **Framing**: Full-body head-to-toe, generous uniform margin on all 4 sides, centered horizontally.
- **Pose**: Symmetric A-pose with arms angled `35°` downward away from hips, palms relaxed, legs slightly apart (clear inner gap unless wearing a skirt/coat).
- **Back view**: Exact `180°` rear match of the front silhouette, height, shoulder width, hair/hem lengths, and color palette. Keep backpacks/capes/wings compact inside arm span unless `skeletonType: 'winged'`.

### Skeleton Archetypes & Prompt Notes

| `skeletonType` | Bones | When to Use | Prompt / Silhouette Note |
| :--- | :--- | :--- | :--- |
| `humanoid` | 20 | Heroes, NPCs, mages, soldiers | Conical wizard hats: keep crisp brim notch (`neckRel` brim-valley detection). Long coats/skirts: symmetric hem; engine bridges midline rows. |
| `winged` | 26 | Angels, seraph bosses, dragons | Wings spread distinctly above `0.39 × fgH` and outside torso cylinder so `lWing`/`rWing` carve cleanly. |
| `mech` | 22 | Mecha, armored walkers, turret rigs | Shoulder pods strictly above `yRel < 0.255` and outside the central head column (`|dx| > headSafeHalfW`). |
| `quadruped` | 20 | Beasts, mounts, wolves | Lateral side-profile input: head on LEFT (`-X`), tail on RIGHT (`+X`). Final rig rotates `+90° Y` so head faces `+Z`. |

**White / ivory fur & armor rule**: Avoid glowing white rims on pure white backgrounds; keep a subtle cool-grey edge contour on white fur/cloth so border flood-fill stops cleanly at the silhouette.

## Stage 2 — Clean Alpha Cutout & Contact-Sheet Gate

Normalize both views to identical HD RGBA PNGs with boot soles bottom-aligned (`pad_y ≈ 4%`): **`512×682`** for humanoids, **`640×640`** for mechs/armored walkers, and **`896×504`** for wide winged bosses. Reference implementation: `scripts/process-chrono-assets.py` (or standalone helper [prepare-character.py](./scripts/prepare-character.py)).

1. **Border-only flood-fill**: Remove connected background pixels matching `min(R,G,B) >= thr_low` and `max(R,G,B) - min(R,G,B) <= max_sat` starting strictly from image borders.
2. **White-fur / ivory / chrome safeguard**: **DISABLE interior white removal (`--no-inner-white`, `thr_low=240`, `max_sat=9`)** for white-fur, ivory-silk, or bright silver-armor characters (prevents punching holes through highlights like the MOG-IX regression).
3. **1px un-premultiply defringe**: Apply a 1px soft AA feather and strip `#FFFFFF` color spill along boundary pixels.
4. **Mandatory Contact-Sheet Visual Check (BEFORE rigging)**: Composite every front+back RGBA pair onto a dark checkerboard and inspect visually. Reject and re-cut any asset showing interior alpha holes, missing limbs, clipped toes/hats, or white fringes.

```powershell
python .agents/skills/vaektor-character-factory/scripts/prepare-character.py --front raw-front.jpg --back raw-back.jpg --out-prefix docs/assets/char --size 512x682 --no-inner-white --contact-sheet scratch/char-sheet.png
```

## Stage 3 — `RigMesh-3D` Configuration & PBR/IBL Calibration

VÆKTOR `engine/img-to-vaektor/articulated-rig.mjs` automatically performs:
- Alpha-weighted bilinear `alignBackImageToFront()` (zero rear aliasing).
- `backfillAndHarmonizeDualTiles()`: 24px back-tile BFS dilation + mirrored front backfill + 5-tap vertical denoise on the outer `4px` rim band + exact `50/50` dual-rim meet on `d <= 4` with `14–22px` quadratic ramp (`R = clamp(round(w*0.040), 14, 22)`) + 12px outer RGB bleed (zero black rear overhang slivers, seamless 90° side transition).
- `calibrateOrganicORM()` on **both** JS and XL WASM paths (prevents white silk, skin, blonde hair, and white fur from turning metallic chrome; remaps cavity AO to `0.83–1.0` so painterly art never double-darkens).
- 2-pass Taubin outer silhouette contour smoothing (`λ=+0.42`, `μ=-0.43`) + 1px interior ring relaxation + UV delta preservation (eliminates staircase sawtooth rims identically on front & back).
- Mesh-pixel-capped `rimInsetUNorm()` (`maxInsetPx = min(1.6, halfRun*0.08)`, `distFromEdge < 2.5`) + 1px `d=1` seam-ring normal blend (`22%` toward averaged adjacent `pEdge` outward normal) so wide hat brims never jump past the harmonized band.
- Vertically-smoothed `smoothRx`, rounded `ellip^0.84` cross-section, smooth C∞ head dome (`0.94×`, `cap 0.106`), soft `head <-> torso` neck cut (`neckRel >= 0.162`, `50/50` chest/neck seam weights, tucked neck cap — zero chin pinch), soft `torso <-> legs` waist cut (`55/45` pelvis/hip weights — zero waist V-dent), and 2-pass arm smoothing cap (`armCylScale 1.28`, min `0.024 * wH`).
- Zero-tear symmetric midline skinning across bridged skirt/coat/robe rows + tucked hip caps.

Recommended `imgToVaektor` options:
- `mode: 'articulated'`, `skeletonType: <archetype>`, `bgThreshold: 24`, `segmentBackground: false` (when pre-cut in Stage 2).
- `atlasTileHeight: 640` for humanoids / `768` for winged bosses (engine supports up to `1024`), `maxTexSize: 896`.
- `splitOrmChannels: false` in WebGL2 pipelines that sample packed ORM directly (saves 3× memory & atlas build time).
- `backImage: backRgba` (dual-view atlas).

Calibrated WebGL2 PBR/IBL defaults (`docs/vaektor-gl2.mjs` uses Lagarde roughness-clamped Fresnel `fresnelRough`, directional rim, `vFrontness` tangent-flip normal fade `smoothstep(0.08, 0.55, vFrontness)`, `uWrapDiffuse`, and `uAlbedoPreserve`):
- **`sss: 0.0`** for clothed/armored humanoids, mages, mechs, and bosses (body-wide non-zero red SSS turns leather/cloth into burnt-red plastic).
- **Organic / clothed heroes & NPCs**: `metallic: 0.02–0.04`, `roughness: 0.78–0.84`, `normalStrength: 0.32–0.38`, `normalScale: 0.18`, `wrapDiffuse: 0.44`, `albedoPreserve: 0.24`, `sheen: 0.04`, muted tinted `rimCol`.
- **Metallic / armored enemies & bosses**: `normalScale: 0.42`, `wrapDiffuse: 0.28`, `albedoPreserve: 0.14`, `normalStrength: 0.72–0.74`.
- **`emissiveScale: 1.25–1.40`** for glowing eyes, runes, cores, and summon energy.
- **Era/scene-matched bright hemisphere IBL**: supply explicit `ambientSky`, `ambientGround`, and `ambientStrength` (`0.72–0.82`) with balanced key light (`~1.86–2.15`) so ivory silk and fair skin never blow out.

## Stage 4 — 60 FPS Animation, Worker Streaming & Weapon Attachment

1. **Off-thread Worker Pool (`rig-worker.mjs` pattern)**: Offload `imgToVaektor()` + `loadHoloStackXl()` to a module Web Worker pool transferring `ArrayBuffer`s (`detachView` slicing subarrays before transfer) with automatic sync fallback. Eliminates `155–250 ms` main-thread stalls per actor during boot/streaming.
2. **Zero-alloc evaluation**: Pre-allocate `scratch` (`twists: Float64Array(n*6)`, `bonePositions: Float32Array(n*3)`) and `evalScratch` (`worldPoses`, `skinPoses`, `skinDualQuats`, `deltaPoses`, `localFinal`) once per actor and pass them to `sampleArticulatedPose()` and `evaluateRig()`.
3. **Arm-lowering sign convention**: Beware inverted signs that create splayed T-pose/airplane arms!
   - Left arm (`bone 6`, `+X`): **negative `rz`** lowers the arm toward the hip.
   - Right arm (`bone 10`, `-X`): **positive `rz`** lowers the arm toward the hip.
   - For skirt/robe wearers during `walk`, damp hip swing (`tw[13*6+3] *= 0.58`, `tw[16*6+3] *= 0.58`) and knee swing (`0.72×`) so fabric glides cleanly.
4. **26-bone winged flap**: Undulate wing chains `20/21/22` (`+rz` lifts left wing) and `23/24/25` (`-rz` lifts right wing) with phase lag (`0`, `-0.65`, `-1.25`).
5. **Collinear 3D weapon attachment**: Extract hand bone world position (`12` = `rHand`, `8` = `lHand`) from `pose.bonePositions` and orient sculpted 3D weapon meshes via `qXYZWFromZToDirInto(dx, dy, dz, outQ)`. Never substitute flat lightsaber bars for sculpted guards/blades/staves, and keep idle sheen subtle.
6. **NPC Anti-Clone Guard**: Never spawn a zone NPC whose `actorId` is already present in `sim.state.activeIds`.

## Stage 5 — Batch CLI & Multi-Engine Export

Run the zero-dependency CLI for standalone previews, GLB 2.0, OBJ, ESM, or Three.js snippets:

```powershell
node scripts/img-to-vaektor.mjs docs/assets/char-front.png --back docs/assets/char-back.png --mode articulated --skeleton humanoid --xl -o out/char.html --glb out/char.glb --code out/char.mjs
```

For **Unity C#** (`.cs`) or **Godot 4 GDScript** (`.gd`) exports, call `exportAsset()` from `engine/img-to-vaektor.mjs` or the MCP tool `vaektor_img_to_scene` with `includeUnity: true` / `includeGodot: true` / `includeGlbBase64: true`.

## Stage 6 — Mandatory 360° Live WebGL2 QA & Invariants

Headless unit tests pass even when characters look flat, burnt-red, misaligned, or T-posed. Always run both:

1. **Live headless browser WebGL2 capture** (`1280×800`, e.g. Edge/Chromium CDP) capturing at minimum:
   - **Close-up 360° Orbit Studio** (`0°` Front, `40°` 3/4 Front, `90°` Side-Profile, `180°` Rear — verify faces/chins, ornate weapons, zero black rear slivers, seamless `z=0` side transition, rounded 3D volume).
   - **Live Gameplay Views** (Title, bright exploration + mid-stride side walk, dark-cobble zone halo check, Battle 3/4 & winged boss).
   - Assert **`WEBGL_ERROR: 0`** and **`CONSOLE_LOGS: []`** (zero runtime errors/warnings).
   - Strict `waitReady()` gate in headless Edge CDP QA: require `boot && boot.classList.contains('hidden') && titleActions && !titleActions.classList.contains('hidden')` (prevents capturing loading overlays or blank first frames).
2. **Engine Tests & Invariants**:
   ```powershell
   node --test engine/articulated-rig.test.mjs engine/portal.test.mjs
   ```
   - Keep `engine/*` and `docs/engine/*` **byte-identical** (`diff -u` empty).
   - Never modify frozen `release/*`, `SHA256SUMS`, or CI-pinned `xl/vaektor_se3_batch.*`.
   - Do **not** alter `engine/img-to-vaektor/articulated-rig.mjs` for single-character quirks unless fixing a general anatomical/pipeline defect; tune cutout, collar alpha, or per-actor PBR parameters first.
   - Verify no stale browser cache when reviewing screenshots (require hard refresh `Ctrl+Shift+R`).

## Common Pitfalls & Anti-Regression Table

| Symptom | Root Cause | Fix |
| :--- | :--- | :--- |
| Holes inside white fur / ivory robes | Interior white flood-fill enabled | Use border-only flood-fill (`--no-inner-white`, `thr_low=240`, `max_sat=9`) + contact-sheet check |
| Chalk-white silhouette halo on dark scenes | Unattenuated grazing `fresnel()` + isotropic rim | Use Lagarde `fresnelRough()`, directional rim, `sheen: 0.04` (`docs/vaektor-gl2.mjs`) |
| White silk/skin/fur looks metallic chrome / muddy | Heuristic `metal += 0.25/0.28` & crushed cavity AO | `calibrateOrganicORM()` runs on both JS & XL WASM paths (`metallic <= 0.25` organic) |
| Black slivers on rear/side arm, hem, or sleeve | Back-tile overhang exceeds 4px dilation limit | `backfillAndHarmonizeDualTiles()` (24px BFS + mirrored front backfill + 12px bleed) |
| Hard vertical color line down 90° side profile / wide hat brim | Narrow rim blend or unbounded `rimInsetUNorm()` jumping outside blend band | `backfillAndHarmonizeDualTiles()` (`50/50` on `d <= 4`, `14–22px` quadratic ramp, 5-tap vertical denoise) + mesh-px-capped `rimInsetUNorm()` (`maxInsetPx <= 1.6`, `distFromEdge < 2.5`) + 1px `d=1` normal blend (`22%`) |
| Tangent-space normal flip / harsh dark seam at 90° grazing profile | Full-strength tangent normal map at `abs(N.z) ≈ 0` | Pass `vFrontness` varying in both `createTexturedMesh` (`1.0`) and `createSkinnedRenderer` (`clamp(abs(aNorm.z), 0.0, 1.0)`) and fade normal map with `smoothstep(0.08, 0.55, vFrontness)` |
| Waist V-dent, brow kink, or pinched thin forearms in 3/4 & side | Hard `torso<->legs` cut, jagged `rx` profile, or over-smoothed arms | Soft `torso<->legs` waist seam (`55/45` pelvis/hip weights), vertically-smoothed `smoothRx` + `ellip^0.84` + smooth C∞ head dome (`0.94×`, `cap 0.106`), and 2-pass arm smoothing cap (`armCylScale 1.28`, min `0.024 * wH`) |
| Chin/neck crease in front & 3/4 close-ups | `neckRel` slicing chin + pinched `head<->torso` cut | `neckRel >= 0.162`, soft `head<->torso` cut, `50/50` chest/neck seam skinning |
| Blank/loading frames in headless Edge CDP QA | Loose `waitReady()` returning before boot overlay hides | Gate strictly on `boot && boot.classList.contains('hidden') && titleActions && !titleActions.classList.contains('hidden')` |
| Staircase sawtooth outer silhouettes | Grid-locked outer rim vertices | 2-pass Taubin smoothing (`λ=+0.42`, `μ=-0.43`) + 1px inner ring relaxation |
| Burnt-red plastic leather/cloth | Body-wide red `sss > 0` + dark hardcoded IBL | Set `sss: 0.0`, `normalScale: 0.18`/`0.42`, `wrapDiffuse`, `albedoPreserve`, explicit hemisphere IBL |
| Paper-thin 90° side profile / seam | Missing or misaligned back view / shallow Z | Provide matched `--back` PNG; verify bilinear `alignBackImageToFront()` & live 90° orbit capture |
| Splayed airplane / T-pose arms | Inverted `rz` sign on bones `6`/`10` | `-rz` lowers `lArm` (6); `+rz` lowers `rArm` (10) |
| Duplicate party member standing as NPC | Zone NPC shares `actorId` with active party | Skip NPCs where `activeIds.includes(actorId)` |
| Boot/hem gap / scissor-tear on skirt stride | Unclamped hip rotation / strict per-leg skirt weights | Zero-tear midline skirt skinning + damp hip swing `0.58×` / knee `0.72×` |
| 155–250 ms stutter when spawning actor | Synchronous `imgToVaektor` on main thread | Route through Transferable Web Worker pool (`rig-worker.mjs`) |
