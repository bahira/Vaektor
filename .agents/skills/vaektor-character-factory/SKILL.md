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

Normalize both views to identical `384×512` RGBA PNGs with boot soles bottom-aligned (`pad_y ≈ 4%`). Reference implementation: `scripts/process-chrono-assets.py` (or standalone helper [prepare-character.py](./scripts/prepare-character.py)).

1. **Border-only flood-fill**: Remove connected background pixels matching `min(R,G,B) >= thr_low` and `max(R,G,B) - min(R,G,B) <= max_sat` starting strictly from image borders.
2. **White-fur / ivory safeguard**: **DISABLE interior white removal (`--no-inner-white`, `thr_low=240`, `max_sat=9`)** for white-fur, ivory-robe, or silver-armor characters (prevents punching holes through fur/cloth highlights like the MOG-IX regression).
3. **1px un-premultiply defringe**: Apply a 1px soft AA feather and strip `#FFFFFF` color spill along boundary pixels.
4. **Mandatory Contact-Sheet Visual Check (BEFORE rigging)**: Composite every front+back RGBA pair onto a dark checkerboard and inspect visually. Reject and re-cut any asset showing interior alpha holes, missing limbs, clipped toes/hats, or white fringes.

```powershell
python .agents/skills/vaektor-character-factory/scripts/prepare-character.py --front raw-front.jpg --back raw-back.jpg --out-prefix docs/assets/char --no-inner-white --contact-sheet scratch/char-sheet.png
```

## Stage 3 — `RigMesh-3D` Configuration & PBR/IBL Calibration

VÆKTOR `engine/img-to-vaektor/articulated-rig.mjs` automatically performs `alignBackImageToFront()`, 1-pass BFS `alphaDilateRGBA()` (4px RGB bleed), `harmonizeSideRim()` (3px seam blend), C1 `nz = 0.0` seam normals, 2-ring `OUTER_BEVEL`, and anatomical S-curve cross-sections (`head Z/X`, `torso Z/H`, `knee/calf/boot Z/X`).

Recommended `imgToVaektor` options:
- `mode: 'articulated'`, `skeletonType: <archetype>`, `bgThreshold: 24`, `segmentBackground: false` (when pre-cut in Stage 2).
- `splitOrmChannels: false` in WebGL2 pipelines that sample packed ORM directly (saves 3× memory & atlas build time).
- `backImage: backRgba` (dual-view atlas).

Calibrated WebGL2 PBR/IBL defaults (prevent burnt-red plastic look):
- **`sss: 0.0`** for clothed/armored humanoids, mages, mechs, and bosses (body-wide non-zero red SSS turns leather/cloth into burnt-red plastic).
- **`normalScale: 0.42`** for skin/cloth humanoids; **`0.72`** for metallic/armored enemies & bosses.
- **`emissiveScale: 1.35–1.65`** for glowing eyes, runes, cores, and summon energy.
- **Era/scene-matched bright hemisphere IBL**: supply explicit `ambientSky`, `ambientGround`, and `ambientStrength` (`0.70–0.85`) instead of a hardcoded dark chamber ambient.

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
   - **Front / Idle** (verify face, eyes, alpha edges, weapon framing not crossing face).
   - **Rear Walk** (verify back-view alignment, obi/cape/hair, midline skirt seam).
   - **90° Side-Profile Walk** (`KeyD` held; verify head/torso/calf/boot Z-depth, no clam-shell pinch or paper-thin torso).
   - **Battle 3/4** (verify IBL lighting, `normalScale`, `sss: 0.0`, emissive glow, weapon grip).
   - Assert **`WEBGL_ERROR: 0`** and **`CONSOLE_LOGS: []`** (zero runtime errors/warnings).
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
| Burnt-red plastic leather/cloth | Body-wide red `sss > 0` + dark hardcoded IBL | Set `sss: 0.0`, `normalScale: 0.42`/`0.72`, explicit hemisphere IBL |
| Paper-thin 90° side profile / seam | Missing or misaligned back view / shallow Z | Provide matched `--back` PNG; verify `alignBackImageToFront()` & live 90° walk capture |
| Splayed airplane / T-pose arms | Inverted `rz` sign on bones `6`/`10` | `-rz` lowers `lArm` (6); `+rz` lowers `rArm` (10) |
| Duplicate party member standing as NPC | Zone NPC shares `actorId` with active party | Skip NPCs where `activeIds.includes(actorId)` |
| Boot/hem gap on extreme skirt stride | Unclamped hip rotation on robed actor | Damp hip swing `0.58×` / knee `0.72×` for robed/skirted actors |
| 155–250 ms stutter when spawning actor | Synchronous `imgToVaektor` on main thread | Route through Transferable Web Worker pool (`rig-worker.mjs`) |
