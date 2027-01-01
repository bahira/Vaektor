# CHRONO AETHER — 1-by-1 Quality Assurance & Visual Audit

Date: 2027-01-01  
Engine: **VÆKTOR v3.13.0** (`RigMesh-3D`, `vaektor-gl2.mjs`, `vaektor.wasm`, `vaektor-xl-simd.wasm`, Zero Three.js, Zero CDN)  
Verification: Live headless **Microsoft Edge WebGL2 (`1280×800`)** CDP capture (`live-qa-v7` → `v8` → `v9`, **`CONSOLE_LOGS: []`**) + **`40/40` Node test assertions PASS**.

---

## 1. VÆKTOR Engine Upgrades Verified
| Subsystem | Upgrade | File | Status |
|---|---|---|---|
| Front/Back Silhouette Alignment | `alignBackImageToFront()` matches head-to-boot span and horizontal centerline before dual-view atlas packing | `engine/img-to-vaektor/articulated-rig.mjs` + mirror | PASS |
| Anti-Fringe Alpha Bleed | `alphaDilateRGBA(4px)` bleeds opaque RGB outward into transparent pixels to prevent bilinear border halos | `engine/img-to-vaektor/articulated-rig.mjs` + mirror | PASS |
| Side-Rim Seam Harmonization | `harmonizeSideRim(3px)` blends outer back-tile rim 25% toward mirrored front rim + C1 seam normals (`nz=0.0`) | `engine/img-to-vaektor/articulated-rig.mjs` + mirror | PASS |
| 360° Anatomical Volume | Raised Z-thickness & S-curve profile across head (`Z/X >= 0.85`), torso (`Z/H >= 0.115`), limbs, and bridged skirts | `engine/img-to-vaektor/articulated-rig.mjs` + mirror | PASS |
| Anisotropic Filtering | `EXT_texture_filter_anisotropic` (`min(8, maxA)`) active on PBR uploads | `docs/vaektor-gl2.mjs` | PASS |
| Real-Time Shadow-Catcher | Transparent `SHADOW_CATCHER` shader grounds 3D actors over painted pre-rendered floors with contact shadows + interactive pools | `docs/chrono-aether/shaders.mjs` | PASS |
| Sky-Sea Cloud Ocean | Procedural fullscreen `SKY_SEA` volumetric cloud ocean below floating islands | `docs/chrono-aether/shaders.mjs` | PASS |

---

## 2. 1-by-1 Cast Audit (11 Bespoke Dual-View RigMesh-3D Actors)
Zero placeholder cone-and-sphere NPCs remain anywhere in the game.

| Actor ID | Role | Assets (`384×512` PNG pair) | Cutout / Alpha | 3D Grounding & Profile | Status |
|---|---|---|---|---|---|
| `cael` | Hero (Chrono-Gunblade Knight) | `ca-cael-{front,back}.png` | Clean, zero halo | Solid 90° profile, sculpted 5-part FFVIII Gunblade | PASS |
| `lyra` | Hero (Magitek-Fayth Summoner) | `ca-lyra-{front,back}.png` | Clean, zero halo | Bridged gown continuity, zero midline canyon | PASS |
| `vivi` | Hero (Clockwork Black Mage) | `ca-vivi-{front,back}.png` | Clean, zero halo | Conical hat neck detection fixed (`neckRel > 0.24`) | PASS |
| `garnet` | Hero / NPC (Sky-Pirate) | `ca-garnet-{front,back}.png` | Clean, zero halo | Grounded cleanly on Epoch Deck & Midgar Slums | PASS |
| `melchior` | NPC (Master Sky-Engineer) | `ca-melchior-{front,back}.png` | Clean, zero halo | Full animated RigMesh-3D replacing old cone NPC | PASS |
| `mog` | NPC (Steampunk Mail-Moogle) | `ca-mog-{front,back}.png` | Fixed cream-white fur hole bug (`allow_inner_white=False`) | Fluffy white fur, crimson pom-pom & satchel intact | PASS |
| `sentinel` | Enemy (Clockwork Guardian) | `ca-sentinel-{front,back}.png` | Clean, zero halo | Metallic ivory/brass filigree & halo intact | PASS |
| `wraith` | Enemy (Ash-Wraith Phantom) | `ca-wraith-{front,back}.png` | Clean, zero halo | Hourglass ribcage & hovering idle in Mist Village | PASS |
| `magitek` | Enemy (Magitek Vanguard) | `ca-magitek-{front,back}.png` | Clean, zero halo | Grounded in Midgar Slums & battles | PASS |
| `lavos` | Final Boss (26-bone winged) | `ca-lavos-{front,back}.png` | Clean, zero halo | Dramatic animated wing flaps & World of Ruin lighting | PASS |
| `bahamut` | Aeon Summon (26-bone winged) | `ca-bahamut-{front,back}.png` | Clean, zero halo | Progressive background-loaded summon animation | PASS |

---

## 3. 1-by-1 Zones & Overworld Audit (8 Zones + Skies of Arcadia Sky-Sea)
| Zone / Mode | Era | Backdrop (`1280×720` JPEG) | Floor / Camera | Chests / Draws | Issues Found & Resolved | Status |
|---|---|---|---|---|---|---|
| `zeal_plaza` | 1000 AD | `ca-scene-zeal-plaza.jpg` | Fixed camera + `SHADOW_CATCHER` | 2 / 1 | Pulled `spawn`, NPCs, Sentinel & chests closer to compass floor (`v7`→`v9`) | PASS |
| `epoch_deck` | 1000 AD | `ca-scene-epoch-deck.jpg` | Fixed camera + `SHADOW_CATCHER` | 2 / 1 | Grounded mahogany planks, antique walnut/brass chests | PASS |
| `sky_map` | Sky-Sea | Procedural `SKY_SEA` shader | Follow-cam + 3D *Epoch-Invincible* | 4 Islands / 5 Discoveries | Caught & fixed 4-arg `qAxisAngleXYZWInto` crash at `renderer.mjs:1779` (`v8`→`v9`). Note: uses clean stylized procedural ship/island primitives. | PASS |
| `mist_village` | 600 AD | `ca-scene-mist-village.jpg` | Fixed camera + `SHADOW_CATCHER` | 2 / 1 | Removed duplicate Lyra clone; grounded MOG-IX, Melchior & Ash-Wraith | PASS |
| `esper_sanctuary` | 600 AD | `ca-scene-esper-sanctuary.jpg` | Fixed camera + `SHADOW_CATCHER` | 2 / 1 | Removed duplicate Vivi clone; calibrated flooded nave bounds | PASS |
| `midgar_slums` | 1999 AD | `ca-scene-midgar-slums.jpg` | Fixed camera + `SHADOW_CATCHER` | 2 / 1 | Refined delicate bokeh (`0.085`), faceted jewel Draw Point & chests | PASS |
| `mako_core` | 1999 AD | `ca-scene-mako-core.jpg` | Fixed camera + `SHADOW_CATCHER` | 2 / 2 | Calibrated narrow steel catwalk bounds | PASS |
| `farplane_steps` | ∞ AD | `ca-scene-farplane-steps.jpg` | Fixed camera + `SHADOW_CATCHER` | 2 / 1 | Removed duplicate party NPCs | PASS |
| `end_of_time` | ∞ AD | `ca-bg-inf.jpg` + `ca-bg-ruin.jpg` | Full 3D Sanctuary Arena | Boss Arena | Lavos-Sin, Wing Breaks & Phase 2 crossfade | PASS |

**Totals**: `14` antique walnut-and-brass treasure chests, `8` faceted Draw Points, `6` Main Chronicle Chapters, `4` emotional Side Quests, `5` Sky-Sea Discoveries, `18` voiced cutscenes.

---

## 4. Symphonic OST Audio Audit (8 Tracks, `4.95 MB`, 44.1 kHz 96 kbps Stereo)
All tracks weave the unifying 6-note **Sevenfold Crystal** leitmotif (`[0, +7, +5, +3/+4, +2, +7]`) through stereo concert hall convolution reverb with circular wrap-around loop folding (`01`–`07`) and resolved tail (`08`).
- `01-prelude-sevenfold.mp3` (51.89s, -1.7 dB peak)
- `02-zeal-lindblum.mp3` (56.47s, -1.7 dB peak)
- `03-epoch-sky-sea.mp3` (56.00s, -1.5 dB peak)
- `04-mist-elegy.mp3` (58.18s, -2.0 dB peak)
- `05-mako-ash.mp3` (52.17s, -2.0 dB peak)
- `06-clash-of-eras.mp3` (53.91s, -1.4 dB peak)
- `07-hollow-architect.mp3` (60.00s, -1.3 dB peak)
- `08-victory-dawn.mp3` (43.57s, -1.5 dB peak)

---

## 5. Japanese Voice-Over Audit (`64/64` Clips, `1.85 MB`, 24 kHz 40 kbps Mono)
Generated via `edge-tts==7.4.3` (`ja-JP-KeitaNeural` & `ja-JP-NanamiNeural`) and studio-mastered with `ffmpeg` (`-16 LUFS` loudnorm, character pitch/formant tuning, room/cathedral echo) into `docs/assets/voice/` with frozen manifest `docs/chrono-aether/voice-manifest.mjs`.
- Combat shouts: Cael (7), Lyra (7), Vivi (6), Garnet (6), Dual/Triple Techs (3), Lavos-Sin (5)
- Main story, philosophical debates & NPCs: 20 clips
- 4 emotional Side Quests & Discovery/Chest chimes: 10 clips
- Dual-deck audio engine (`docs/chrono-aether/audio.mjs`) automatically ducks active OST to `0.38×` while speaking and falls back cleanly to procedural WebAudio synth if unavailable.

---

## 6. Key Bugs Caught & Fixed During Live Visual QA
1. **MOG-IX white-fur cutout holes** (`scripts/process-chrono-assets.py`): disabled `inner_white` removal for white-fur characters → spotless contact sheet.
2. **Draw Point blown-out white octahedrons** (`renderer.mjs`): switched `crystalMesh` to `detailMode: 0`, scaled down `1.05` → `0.46`, lowered emissive `1.55` → `0.58`.
3. **Oversized bright chests & floating spheres** (`renderer.mjs`): antique walnut/brass colors, scaled down to `0.56`, removed giant floating `brazierGemMesh`.
4. **Duplicate party-member clones in zones** (`story-data.mjs` + `renderer.mjs`): replaced duplicate Lyra/Vivi zone NPCs with Melchior-Cid/MOG-IX and added runtime guard skipping any NPC currently inside `sim.state.activeIds`.
5. **Skies of Arcadia `renderSkyMap` crash** (`renderer.mjs:1779`): fixed missing `1,` axis argument in `qAxisAngleXYZWInto(0, 1, 0, t * 1.4, tmpQ2)` → `CONSOLE_LOGS: []`.
6. **Giant bokeh polka dots on fixed scenes** (`renderer.mjs`): lowered `uSizeMul` from `0.15` → `0.085` on fixed-camera pre-rendered zones.
7. **Opening cutscene priority** (`app.mjs`): `NEW CHRONICLE` now launches voiced `ch1_zeal_opening` in the bust-cropped Royal-Blue dialogue window.

---

## 7. Next Polish Opportunities (Optional Future Iteration)
- Upgrade procedural Sky-Sea *Epoch-Invincible* hull and floating islands to textured high-poly GLB meshes.
- Add baked oblique depth masks so party members walk cleanly behind foreground railings/lampposts in fixed-camera zones.
