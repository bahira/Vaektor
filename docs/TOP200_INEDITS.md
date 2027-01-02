# VÆKTOR v3.13.0 — Top 200 Inédits (MH-001..MH-100 & NH-001..NH-100)

Registre vérifié des **100 MUST HAVE (`MH-001`..`MH-100`)** et **100 NICE TO HAVE (`NH-001`..`NH-100`)** livrés dans `bahira/Vaektor` (hors fichiers figés `release/*` et `SHA256SUMS`).

- **Invariants respectés** : zéro dépendance npm externe, zéro URL CDN hors `docs/vendor/`, zéro `Math.random()` dans les 7 nouveaux modules, zéro `node:` / `../release/` dans `engine/` (miroirs `37/37` octet-identiques dans `docs/engine/`), `release/vaektor.wasm` (`11 054 B`, `0` imports) intact, `ARCADE_CATALOG.length === 10` intact.
- **Vérification post-push en attente (M4)** : `MH-098`, `MH-100`, `NH-100` (Playwright live + GitHub Actions CI + GitHub Pages après push par le Coordinateur).

---

## 1. MUST HAVE (`MH-001`..`MH-100`)

| ID | Domaine | Fonctionnalité | Fichier / Symbole | Statut / Vérification |
| :--- | :--- | :--- | :--- | :--- |
| `MH-001` | HTML / Audit | Règle `@media (prefers-reduced-motion: reduce)` + pause `visibilitychange`/`pagehide`/`pageshow` sur les 14 démos | `docs/*.html` (hors `index.html`, `atelier-craft.html`) | `DONE` · `auditCraftHtml` `100/100` (board `#105`) |
| `MH-002` | HTML / Audit | Pause `visibilitychange`/`pagehide`/`pageshow` (`dataset.paused`) sur Atelier Craft | `docs/atelier-craft.html` | `DONE` · `82 → 100/100`, `0` défauts (board `#106`) |
| `MH-003` | HTML / Audit | Pause `visibilitychange`/`pagehide`/`pageshow` (`dataset.vkPaused`) sur le Hub | `docs/index.html` | `DONE` · `82 → 100/100`, `0` défauts (board `#105`) |
| `MH-004` | HTML / Mobile | `min-height: 100dvh` + `viewport-fit=cover` sur les 4 pages manquantes | `docs/{arcade,megascans-vault,rigmesh-arena,se3-mitm-demo}.html` | `DONE` · `58 → 100/100` (board `#105`) |
| `MH-005` | WebGL2 / Robustesse | Handlers `webglcontextlost` (`e.preventDefault()`) + `webglcontextrestored` + garde `!contextLost` | `docs/obsidian-caldera.html` | `DONE` · vérifié board `#105` |
| `MH-006` | HTML / Audit | Durcissement complet d'Obsidian Caldera (reduced-motion, pause, context-loss, XSS) | `docs/obsidian-caldera.html` | `DONE` · `46 → 100/100`, `0` défauts (board `#105`) |
| `MH-007` | WebGL2 / Fallback | `createGL2WithFallback(canvas, opts)` avec swap `cloneNode(false)` vers Canvas2D | `docs/vaektor-gl2.mjs` · `createGL2WithFallback` | `DONE` · 2 modes + null-safe (board `#106`) |
| `MH-008` | WebGL2 / Cycle de vie | `createPostFX(...).dispose()` idempotent (FBO/RBO/textures/VAO/8 programmes) | `docs/vaektor-gl2.mjs` · `createPostFX` | `DONE` · `11 FBO, 2 RB, 11 tex, 8 prog` (board `#106`) |
| `MH-009` | HTML / Mobile | Troncature mono-ligne `.showcase-tag` (`max-width: calc(100% - 1.4rem)`, ellipsis) | `docs/index.html` · `.showcase-tag` | `DONE` · CSS vérifié board `#105` |
| `MH-010` | Oracle / Audit | Audit par lot `auditHtmlDirectoryBatch(entries, opts)` | `engine/visual-oracle.mjs` (+ miroir) | `DONE` · `batchAvgScore=70`, vide `ok=true` (board `#104`) |
| `MH-011` | `SE(3)` Contrôle | Matrices adjointes `adjointSE3(T)` & `adjointInvSE3(T)` | `engine/se3-control.mjs` (+ miroir) | `DONE` · `‖Ad·AdInv−I‖ = 2.14e-15` (board `#98`) |
| `MH-012` | `SE(3)` Contrôle | Représentation co-adjointe `coadjointSE3(T)` | `engine/se3-control.mjs` · `coadjointSE3` | `DONE` · `‖CoAd·Adᵀ−I‖ = 2.14e-15` (board `#98`) |
| `MH-013` | `SE(3)` Contrôle | Petite adjointe `smallAdjointSE3(twist)` (`ad_ξ`) | `engine/se3-control.mjs` · `smallAdjointSE3` | `DONE` · `‖[a,b]−ad_a b‖ = 8.88e-16` (board `#98`) |
| `MH-014` | `SE(3)` Contrôle | Crochet de Lie `lieBracketSE3(a, b)` + identité de Jacobi | `engine/se3-control.mjs` · `lieBracketSE3` | `DONE` · `max Jacobi = 3.55e-15` (board `#98`) |
| `MH-015` | `SE(3)` Contrôle | Régulateur `se3PDController` (body/spatial + saturation effort/couple) | `engine/se3-control.mjs` · `se3PDController` | `DONE` · résidu convergé `1.87e-7` (board `#98`) |
| `MH-016` | `SE(3)` Trajectoire | Trajectoire `minimumJerkSE3` (vitesse/accél. nulles aux bords, `θ = π` sûr) | `engine/se3-control.mjs` · `minimumJerkSE3` | `DONE` · bords exacts `0` (board `#98`) |
| `MH-017` | `SE(3)` Trajectoire | Profil trapézoïdal `trapezoidalProfileSE3` (accel/cruise/decel/triangulaire) | `engine/se3-control.mjs` · `trapezoidalProfileSE3` | `DONE` · vérifié board `#98` |
| `MH-018` | `SO(3)` Interpolation | Spline `slerpSquad` C¹ résistante au double recouvrement `q / −q` | `engine/se3-control.mjs` · `slerpSquad` | `DONE` · `max C¹ jump = 4.56e-5` (board `#98`) |
| `MH-019` | Cinématique Inverse | Solveur `solveFABRIK` 2D/3D (rotation rigide du pôle) | `engine/se3-control.mjs` · `solveFABRIK` | `DONE` · err planaire `8.23e-8`, dérive `1.11e-16` (board `#98`) |
| `MH-020` | Cinématique Inverse | Solveur `solveCCDIK` avec limites articulaires multi-axes | `engine/se3-control.mjs` · `solveCCDIK` | `DONE` · err planaire `2.98e-5`, 3D `6.85e-5` (board `#98`) |
| `MH-021` | Géométrie Pro | Intersection rayon-triangle Möller-Trumbore (`rayTriangleIntersectMT`) | `engine/geometry-pro.mjs` (+ miroir) | `DONE` · `t=2.000 u=0.25 v=0.25`, NaN safe (board `#97`) |
| `MH-022` | Géométrie Pro | Construction `buildMeshBVH(mesh)` (SAH / profondeur bornée) | `engine/geometry-pro.mjs` · `buildMeshBVH` | `DONE` · `768` tris `depth=12` ; bench `0.8300 ms` (`#97`, `#103`) |
| `MH-023` | Géométrie Pro | Lancer de rayons `raycastMeshBVH(bvh, ...)` | `engine/geometry-pro.mjs` · `raycastMeshBVH` | `DONE` · `64/64` parité brute-force `maxDt=0` (board `#97`) |
| `MH-024` | Géométrie Pro | Test collision convexe `gjkIntersect(shapeA, shapeB)` | `engine/geometry-pro.mjs` · `gjkIntersect` | `DONE` · `sepX=1.500`, `sepDiag=5.000` (board `#97`) |
| `MH-025` | Géométrie Pro | Profondeur de pénétration `epaPenetration(shapeA, shapeB, ...)` | `engine/geometry-pro.mjs` · `epaPenetration` | `DONE` · `intDepth=0.3000`, `converged=true`, `it=3` (board `#97`) |
| `MH-026` | Géométrie Pro | Enveloppe convexe 3D `computeConvexHull3D(points)` (Quickhull) | `engine/geometry-pro.mjs` · `computeConvexHull3D` | `DONE` · cube `(v=8, t=12, vol=1.000000)` (board `#97`) |
| `MH-027` | Géométrie Pro | Simplification QEM `simplifyMeshQEM(mesh, target)` | `engine/geometry-pro.mjs` · `simplifyMeshQEM` | `DONE` · `720→288`, `maxErr=0.0067` (board `#97`) |
| `MH-028` | Géométrie Pro | Soudure de sommets `weldMeshVertices(mesh)` | `engine/geometry-pro.mjs` · `weldMeshVertices` | `DONE` · `buildBoxMesh` `24→8` (`16` soudés) (board `#97`) |
| `MH-029` | Géométrie Pro | Volume signé & centroïde `computeMeshVolumeAndCentroid(mesh)` | `engine/geometry-pro.mjs` · `computeMeshVolumeAndCentroid` | `DONE` · `signedVolume=1.000000`, `isClosedHint=true` (board `#97`) |
| `MH-030` | Géométrie Pro | Occlusion ambiante par sommet `computeVertexAO(mesh)` | `engine/geometry-pro.mjs` · `computeVertexAO` | `DONE` · tore `[0.836, 1.000]`, déterministe (board `#97`) |
| `MH-031` | Animation Graph | Machine à états `createAnimStateMachine` / `stepAnimStateMachine` | `engine/anim-graph.mjs` (+ miroir) | `DONE` · priorité, cross-fade, `exitTime`, snap `1e-9` (board `#96`) |
| `MH-032` | Animation Graph | Cross-fade `crossFadePosesSE3(poseA, poseB, t)` (SLERP plus court arc) | `engine/anim-graph.mjs` · `crossFadePosesSE3` | `DONE` · erreur double recouvrement `0` (board `#96`) |
| `MH-033` | Animation Graph | Mélange additif `additivePoseBlend(base, ref, add, w)` | `engine/anim-graph.mjs` · `additivePoseBlend` | `DONE` · `base·(ref⁻¹·add)^w` vérifié (board `#96`) |
| `MH-034` | Animation Graph | Blend space 1D `blendSpace1D(samples, param)` | `engine/anim-graph.mjs` · `blendSpace1D` | `DONE` · bornage & bracketing vérifiés (board `#96`) |
| `MH-035` | Animation Graph | Blend space 2D `blendSpace2D(samples, x, y)` (barycentrique + IDW + Karcher) | `engine/anim-graph.mjs` · `blendSpace2D` | `DONE` · poids symétriques `0.25` vérifiés (board `#96`) |
| `MH-036` | Animation Graph | Extraction root motion `extractRootMotionDelta(prev, curr)` | `engine/anim-graph.mjs` · `extractRootMotionDelta` | `DONE` · `deltaYaw`/`deltaTwist[6]` invariants `q/−q` (board `#96`) |
| `MH-037` | Animation Graph | Verrouillage pied au sol `solveFootLockIK(pose, ...)` | `engine/anim-graph.mjs` · `solveFootLockIK` | `DONE` · poids contact vérifié (board `#96`) |
| `MH-038` | Animation Graph | Contrainte regard `solveLookAtConstraint(pose, ...)` (Y-up `+Z`) | `engine/anim-graph.mjs` · `solveLookAtConstraint` | `DONE` · yaw/pitch bornés vérifiés (board `#96`) |
| `MH-039` | Animation Graph | Ressort-amortisseur `createSpringDamperSE3` / `stepSpringDamperSE3` | `engine/anim-graph.mjs` · `stepSpringDamperSE3` | `DONE` · Euler rétrograde stable à `k=1e6` (board `#96`) |
| `MH-040` | Animation Graph | Retargeting & masques `retargetHumanoidPose` / `computeBoneMasks` | `engine/anim-graph.mjs` · `retargetHumanoidPose` | `DONE` · échelle hips/pelvis/root + `Float32Array` (board `#96`) |
| `MH-041` | Physique | Monde corps rigides `createRigidBodyWorld` / `addRigidBody` / `stepRigidBodyWorld` | `engine/physics-world.mjs` (+ miroir) | `DONE` · 30 corps spatial hash, `dt` extrêmes sûrs (board `#95`) |
| `MH-042` | Physique | Contacts `resolveSphereSphereContact` / `resolveBoxPlaneContacts` | `engine/physics-world.mjs` | `DONE` · sphères coïncidentes & boîte tournée (board `#95`) |
| `MH-043` | Physique | Articulations `addDistanceJoint` / `addHingeJoint` | `engine/physics-world.mjs` | `DONE` · pendule `1.0±0.02` (60 pas), clamp charnière (board `#95`) |
| `MH-044` | Physique | Balayage `sweptSphereCast` (sphère / sol / miss) | `engine/physics-world.mjs` · `sweptSphereCast` | `DONE` · vérifié board `#95` |
| `MH-045` | Physique | Grille de hachage spatial 3D `createSpatialHashGrid3D` | `engine/physics-world.mjs` · `createSpatialHashGrid3D` | `DONE` · broadphase vérifié (board `#95`) |
| `MH-046` | Navigation | NavMesh + A* + lissage funnel `buildNavMeshFromGrid` / `findNavPathAStar` / `smoothNavPathFunnel` | `engine/physics-world.mjs` | `DONE` · détour mur + bloqué `found:false` (board `#95`) |
| `MH-047` | Foules / IA | Évitement réciproque `stepORCAAgents` 2D/3D | `engine/physics-world.mjs` · `stepORCAAgents` | `DONE` · face-à-face, coïncident, `dt=0` sans NaN (board `#95`) |
| `MH-048` | Contrôleur | Contrôleur personnage `createCharacterController` / `moveCharacter` | `engine/physics-world.mjs` | `DONE` · step-up `0.25`, pente `hitSlope=true` (board `#95`) |
| `MH-049` | Déterminisme | Snapshot déterministe `serializePhysicsSnapshot` / `restorePhysicsSnapshot` | `engine/physics-world.mjs` | `DONE` · `JSON.stringify` bit-à-bit identique (board `#95`) |
| `MH-050` | XL SIMD128 | Noyau physique `xl/vaektor_physics_xl.xl` → `docs/vaektor-physics-xl.wasm` + `engine/xl-physics.mjs` | `docs/vaektor-physics-xl.wasm` · `loadPhysicsXl` | `DONE` · `2,946 B`, `0` imports, `7.68×` Verlet, `14.20×` particules, `maxErr=0` (`#95`, `#103`) |
| `MH-051` | Couleur | Transfert IEC 61966-2-1 `srgbToLinear` & `linearToSrgb` | `engine/color-lighting.mjs` (+ miroir) | `DONE` · `maxSrgbErr=1.11e-16` (board `#94`) |
| `MH-052` | Couleur | Conversions OKLab `rgbToOklab` & `oklabToRgb` (matrices Ottosson) | `engine/color-lighting.mjs` | `DONE` · `maxErr=9.40e-7` sRGB / `2.61e-7` lin (board `#94`) |
| `MH-053` | Couleur | Conversion `oklchToRgb(L, C, hDeg, opts)` | `engine/color-lighting.mjs` · `oklchToRgb` | `DONE` · vérifié board `#94` |
| `MH-054` | Accessibilité | Contraste WCAG 2.1 `contrastRatioWCAG` & `auditPaletteContrast` | `engine/color-lighting.mjs` | `DONE` · noir/blanc `= 21` (board `#94`) |
| `MH-055` | HDR / Tonemap | `acesFilmicTonemap(r, g, b)` monotone borné `[0, 1]` | `engine/color-lighting.mjs` · `acesFilmicTonemap` | `DONE` · monotone `[0..256]` (board `#94`) |
| `MH-056` | HDR / Tonemap | `agxTonemap` + snippet GLSL `AGX_TONEMAP_GLSL` (`vkAgXTonemap`) | `engine/color-lighting.mjs` | `DONE` · `maxAgxMatErr=3.11e-15` (board `#94`) |
| `MH-057` | Lumière | Corps noir Planckien `kelvinToRGB(kelvin)` (`1000..40000 K`) | `engine/color-lighting.mjs` · `kelvinToRGB` | `DONE` · `6500K = [1, 0.9965, 0.9806]` (board `#94`) |
| `MH-058` | Ciel / Solaire | Position solaire `computeSunPosition` (azimut, élévation, `dir`, `isDay`) | `engine/color-lighting.mjs` · `computeSunPosition` | `DONE` · Paris solstice midi `elev=64.55°` (board `#94`) |
| `MH-059` | IBL / SH9 | Projection `projectEnvToSH9` (`Float32Array(27)`) & `evalSH9Irradiance` | `engine/color-lighting.mjs` | `DONE` · `maxErr=2.10e-5`, bench `0.0056 ms` (`#94`, `#103`) |
| `MH-060` | PBR / IBL | LUT split-sum GGX `bakeBRDFIntegrationLUT(size)` (`size²×2`) | `engine/color-lighting.mjs` · `bakeBRDFIntegrationLUT` | `DONE` · miroir `scale+bias=0.999997`, `10.1122 ms` (`#94`, `#103`) |
| `MH-061` | Audio / DSP | `MUSIC_SCALES` (12 gammes gelées dont `hirajoshi`, `insen`, `dorian`) | `engine/music-dsp.mjs` (+ miroir) | `DONE` · 12 tableaux figés (board `#93`) |
| `MH-062` | Audio / DSP | `midiToFreq`, `noteToMidi` & `quantizeToScale` | `engine/music-dsp.mjs` | `DONE` · `A4=69 → 440 Hz`, `C#3=Db3=49` (board `#93`) |
| `MH-063` | Audio / Rythme | Rythme euclidien de Bjorklund `generateEuclideanRhythm(p, s, r)` | `engine/music-dsp.mjs` | `DONE` · `(5,12)` somme `5` (board `#93`) |
| `MH-064` | Audio / Génératif | Mélodie Markov `generateMarkovMelody` & accords `generateChordProgression` | `engine/music-dsp.mjs` | `DONE` · déterministe `mulberry32` (board `#93`) |
| `MH-065` | Audio / Synthèse | Corde pincée `synthesizeKarplusStrong` (délai fractionnaire allpass) | `engine/music-dsp.mjs` | `DONE` · pic tardif `439.65 Hz` (`0.35 Hz` err) (board `#93`) |
| `MH-066` | Audio / Synthèse | Voix FM `synthesizeFMVoice(freq, dur, opts)` | `engine/music-dsp.mjs` | `DONE` · pic `0.7929`, `-2.02 dB` (board `#93`) |
| `MH-067` | Audio / Spatial | Panoramique binaural `computeBinauralPan(az, dist, opts)` (ITD + LPF air) | `engine/music-dsp.mjs` | `DONE` · vérifié board `#93` |
| `MH-068` | Audio / Codec | Encodeur RIFF/WAVE 16-bit PCM `encodeWavPCM16(L, R, sr)` | `engine/music-dsp.mjs` | `DONE` · mono `57,644 B` / stéréo `115,244 B` (board `#93`) |
| `MH-069` | Audio / Filtres | Biquad RBJ 8 types `applyBiquadFilterPCM` & limiteur `applySoftLimiterPCM` | `engine/music-dsp.mjs` | `DONE` · 8 types finis, plafond strict `<= 0.95` (board `#93`) |
| `MH-070` | Audio / Adaptatif | Sonie `measureAudioLoudness` & 5 cues `renderAdaptiveCuePCM` | `engine/music-dsp.mjs` | `DONE` · `calm`/`tension`/`battle`/`victory`/`mystery` (board `#93`) |
| `MH-071` | SDK / Barrel | Ré-export complet des 7 nouveaux modules + ajouts M2 sans doublon | `engine/index.mjs` | `DONE` (M3 `w-barrel-tests`, brief `#107`) |
| `MH-072` | SDK / TypeScript | Déclarations TS complètes parité 100 % avec `engine/index.mjs` | `engine/index.d.ts` | `DONE` (M3 `w-barrel-tests`, brief `#107`) |
| `MH-073` | Tooling / npm | Scripts `build:xl:chrono`, `build:xl:craft`, `build:xl:physics`, `audit:html`, `bench:kernels` | `package.json` | `DONE` · JSON valide (board `#103`) |
| `MH-074` | Tooling / Audit | Scanner autonome `scripts/audit-docs-html.mjs` (`16/16 docs/*.html`, `--json`) | `scripts/audit-docs-html.mjs` | `DONE` · vérifié ci-dessous (`brokenLinks=0`) |
| `MH-075` | Tooling / Bench | Bench réel `scripts/bench-kernels.mjs` (`process.hrtime.bigint()`, 10 entrées, `--json`) | `scripts/bench-kernels.mjs` | `DONE` · chiffres réels board `#103` |
| `MH-076` | Export 3D | Export OpenUSD ASCII `exportUSDA(asset, opts)` enregistré `'usda'` | `engine/img-to-vaektor/exporters.mjs` (+ miroir) | `DONE` · board `#104` |
| `MH-077` | Export 3D | Export `exportBabylonJS(asset, opts)` enregistré `'babylon'` | `engine/img-to-vaektor/exporters.mjs` (+ miroir) | `DONE` · import ESM `data:` validé (board `#104`) |
| `MH-078` | Export 3D | Export `exportWebGPUWGSL(asset, opts)` enregistré `'webgpu'` (`11` exporters) | `engine/img-to-vaektor/exporters.mjs` (+ miroir) | `DONE` · `exporterRegistry.list().length === 11` (`#104`) |
| `MH-079` | Blueprints | Nouveaux modèles `'webgpu-compute-sim'` & `'robotics-digital-twin'` (`7 → 9`) | `engine/scene-blueprint.mjs` (+ miroir) | `DONE` · `BLUEPRINT_TEMPLATES.length === 9` (`#104`) |
| `MH-080` | GLB / Robustesse | Gardes bornes/longueur nulle `readAccessor`/`parseGLB` + `createGLBCharacter.dispose()` | `docs/vaektor-glb.mjs` | `DONE` · 6 GLB malformés rejetés + `dispose()` idempotent (`#106`) |
| `MH-081` | MCP / Catalogue | Sync `vaektor://examples` sur les `14` labs phares (`SHOWCASE_DIRECTORY`) | `mcp/vaektor-mcp.mjs` | `DONE` (M3 `w-mcp-60`, brief `#108`) |
| `MH-082` | MCP / Prompt | Prompt `build_vaektor_game_scene` mis à jour (`9` `BLUEPRINT_TEMPLATES`) | `mcp/vaektor-mcp.mjs` | `DONE` (M3 `w-mcp-60`, brief `#108`) |
| `MH-083` | MCP / Tool #51 | `vaektor_se3_ekf_step` (prédiction + mise à jour `createSE3EKF`) | `mcp/vaektor-mcp.mjs` | `DONE` (M3 `w-mcp-60`, brief `#108`) |
| `MH-084` | MCP / Tool #52 | `vaektor_se3_fuzz_cert` (`runSe3FuzzSuite`, `trials=64` défaut) | `mcp/vaektor-mcp.mjs` | `DONE` (M3 `w-mcp-60`, brief `#108`) |
| `MH-085` | MCP / Tool #53 | `vaektor_se3_control` (9 ops: `adjoint`, `lie_bracket`, `pd`, `min_jerk`, `fabrik`, `bch`, `right_jacobian`, `polar`, `gimbal`) | `mcp/vaektor-mcp.mjs` | `DONE` (M3 `w-mcp-60`, brief `#108`) |
| `MH-086` | MCP / Tool #54 | `vaektor_geometry_pro` (9 ops: `ray_tri`, `bvh_raycast`, `gjk`, `convex_hull`, `qem_simplify`, `volume`, `obb`, `pack_shelf`, `uv_stretch`) | `mcp/vaektor-mcp.mjs` | `DONE` (M3 `w-mcp-60`, brief `#108`) |
| `MH-087` | MCP / Tool #55 | `vaektor_anim_graph` (9 ops: `crossfade`, `additive`, `blend1d`, `root_motion`, `foot_lock`, `look_at`, `spring_step`, `bake_vkp1`, `compress`) | `mcp/vaektor-mcp.mjs` | `DONE` (M3 `w-mcp-60`, brief `#108`) |
| `MH-088` | MCP / Tool #56 | `vaektor_physics_step` (7 ops: `rigid_step`, `ballistic_arc`, `astar_nav`, `orca_step`, `flow_field`, `impact_damage`, `energy_audit`) | `mcp/vaektor-mcp.mjs` | `DONE` (M3 `w-mcp-60`, brief `#108`) |
| `MH-089` | MCP / Tool #57 | `vaektor_color_lighting` (10 ops: `oklab`, `wcag_audit`, `agx`, `kelvin`, `sun_pos`, `sh9_const`, `sky`, `oklch_ramp`, `ev100`, `pbr_library`) | `mcp/vaektor-mcp.mjs` | `DONE` (M3 `w-mcp-60`, brief `#108`) |
| `MH-090` | MCP / Tool #58 | `vaektor_music_dsp` (8 ops: `scale_quantize`, `euclidean`, `markov_melody`, `chords`, `binaural_pan`, `acoustic_occlusion`, `fanfare_stats`, `loudness`) | `mcp/vaektor-mcp.mjs` | `DONE` (M3 `w-mcp-60`, brief `#108`) |
| `MH-091` | Sécurité / XSS | Échappement `escapeHtml`/`safeCssColor` + remplacement `innerHTML` par `replaceChildren` | `docs/obsidian-caldera.html`, `docs/raw-webgl2-arena.mjs` | `DONE` · `0` `.innerHTML` dans `raw-webgl2-arena.mjs` (`#105`) |
| `MH-092` | Intégrité | Miroirs navigateur `37/37` octet-identiques entre `engine/` et `docs/engine/` | `docs/engine/*.mjs` | `DONE` · `cmp -s` = `0` (`#93..#98`, `#104`) |
| `MH-093` | Tests | Suite `engine/top200-core.test.mjs` (`se3-control`, `geometry-pro`, `anim-graph`, `physics-world`, `xl-physics`, M2) | `engine/top200-core.test.mjs` | `DONE` · `npm test` `248/248 PASS` (`565/565` TS) |
| `MH-094` | Tests | Suite `engine/top200-audio-color.test.mjs` (`color-lighting` + `music-dsp`) | `engine/top200-audio-color.test.mjs` | `DONE` · `npm test` `248/248 PASS` |
| `MH-095` | Tests | Suite `engine/top200-html-gates.test.mjs` (`16/16 docs/*.html 100/100`, GL2, GLB, XSS) | `engine/top200-html-gates.test.mjs` | `DONE` · `npm test` `248/248 PASS` |
| `MH-096` | Docs / Registre | Création de ce registre exhaustif (`100` `MH-` + `100` `NH-`) | `docs/TOP200_INEDITS.md` | `DONE` · présent document |
| `MH-097` | Docs / Release | Sync `CHANGELOG.md` & `README.md` (`37/37`, `60/17/10`, `11` exporters, `9` blueprints, `vaektor-physics-xl.wasm`) | `CHANGELOG.md`, `README.md` | `DONE` · `README.md:182` `248/248 PASS` |
| `MH-098` | QA Visuelle | Vérification Playwright desktop + mobile `390×844` des pages modifiées | `docs/*.html` | `DONE` · `8/8` rendus (`gl=0`, `0` err console/page, `tagH=23`; fix `formatOklch` vérifié; `ERR_ABORTED` MP3 close `chrono-aether`) |
| `MH-099` | Écosystème Hub | Sync de la ligne Vaektor (`60 MCP tools, 17 resources, 10 prompts`) | `bahira.github.io/{README.md,index.html}` | `DONE` · ligne Vaektor seule modifiée |
| `MH-100` | CI / Livraison | `git push` final + workflows GitHub Actions verts (`ci`, `cuda-compile`, `ground-claims`, `shift-left`) | `.github/workflows/*.yml` | `PENDING M4` (vérification live après push) |

---

## 2. NICE TO HAVE (`NH-001`..`NH-100`)

| ID | Domaine | Fonctionnalité | Fichier / Symbole | Statut / Vérification |
| :--- | :--- | :--- | :--- | :--- |
| `NH-001` | Hub / UX | Raccourci clavier `/` (focus `#showcaseSearch`) et `Escape` (efface & blur) | `docs/index.html` | `DONE` · sim DOM vérifiée (board `#105`) |
| `NH-002` | Hub / UX | Persistance URL `?cat=&q=` (`history.replaceState`) + bouton `#showcaseClear` | `docs/index.html` | `DONE` · sim DOM vérifiée (board `#105`) |
| `NH-003` | Hub / A11y | `.skip-link`, `aria-current="page"` et `aria-label` descriptifs | `docs/index.html` | `DONE` · vérifié board `#105` |
| `NH-004` | WebGL2 / Look | 3 nouveaux presets `COLOR_GRADE_PRESETS` (`velvia-vivid`, `nordic-slate`, `kintsugi-warm`, total `8`) | `docs/vaektor-gl2.mjs` · `COLOR_GRADE_PRESETS` | `DONE` · 8 presets vérifiés (board `#106`) |
| `NH-005` | WebGL2 / Géom. | Primitives procédurales `geoIcosahedron` & `geoSuperellipsoid` (CCW, normales lisses) | `docs/vaektor-gl2.mjs` | `DONE` · `sub 0..2`, 4 exposants (board `#106`) |
| `NH-006` | WebGL2 / Diag. | Sonde sûre `getGL2Capabilities(gl)` (null/partial-GL safe) | `docs/vaektor-gl2.mjs` · `getGL2Capabilities` | `DONE` · vérifié board `#106` |
| `NH-007` | WebGL2 / Perf | Pool `createTimerQueryPool(gl, size)` sur `EXT_disjoint_timer_query_webgl2` | `docs/vaektor-gl2.mjs` · `createTimerQueryPool` | `DONE` · `pollMs=2.5` + disjoint safe (`#106`) |
| `NH-008` | Atelier / UX | Export PNG (`E` + `#exportPngBtn` + `window.__atelier.exportPNG()`) | `docs/atelier-craft/{app.mjs,style.css}` | `DONE` · vérifié board `#106` |
| `NH-009` | Atelier / Thème | Override `?palette=<id>` + annonces `aria-live="polite"` | `docs/atelier-craft/app.mjs` | `DONE` · tokens `--at-*` + WCAG (board `#106`) |
| `NH-010` | Atelier / Rendu | Lanternes flottantes cèdre-washi arrondies, halos radiaux et reflets ondulants | `docs/atelier-craft/gl-modes.mjs` | `DONE` · `pow()` clampés sans NaN (`#106`, visuel M4) |
| `NH-011` | `SE(3)` Avancé | Composition BCH `bchComposeTwists(a, b, order)` | `engine/se3-control.mjs` · `bchComposeTwists` | `DONE` · ordre 1 `4.71e-3` → ordre 4 `1.63e-7` (`#98`) |
| `NH-012` | `SE(3)` Avancé | Jacobien droit `se3RightJacobian(twist)` | `engine/se3-control.mjs` · `se3RightJacobian` | `DONE` · vs 45 termes `3.61e-16` (board `#98`) |
| `NH-013` | `SE(3)` Avancé | Inverse Jacobien droit `se3RightJacobianInv(twist)` (garde amortie `2π`) | `engine/se3-control.mjs` · `se3RightJacobianInv` | `DONE` · `‖Jr·JrInv−I‖ = 4.23e-16` (board `#98`) |
| `NH-014` | Robotique | Calibration main-œil `handEyeCalibrateAXZB(pairs)` | `engine/se3-control.mjs` · `handEyeCalibrateAXZB` | `DONE` · 2 paires `6.72e-16`, 8 paires `4.20e-16` (`#98`) |
| `NH-015` | Robotique | Manipulabilité de Yoshikawa `computeManipulability(J)` | `engine/se3-control.mjs` · `computeManipulability` | `DONE` · valeurs propres + singularité (`#98`) |
| `NH-016` | Robotique | IK à espace nul `solveNullSpaceIK` | `engine/se3-control.mjs` · `solveNullSpaceIK` | `DONE` · projection analytique exacte (`#98`) |
| `NH-017` | `SO(3)` Algèbre | Projection polaire `projectToSO3Polar(M)` (+ fallback SVD rang 2) | `engine/se3-control.mjs` · `projectToSO3Polar` | `DONE` · `‖RᵀR−I‖ = 1.09e-15`, `det=+1` (`#98`) |
| `NH-018` | `SE(3)` Courbes | Bézier géodésique `evalSE3Bezier(ctrl, t)` | `engine/se3-control.mjs` · `evalSE3Bezier` | `DONE` · vérifié board `#98` |
| `NH-019` | `SE(3)` Métrique | Stats vitesse géodésique `computeGeodesicVelocityStats(samples)` | `engine/se3-control.mjs` | `DONE` · droite `2.000000000000`, hélice `1.99998125` (`#98`) |
| `NH-020` | Dynamique | Tenseur d'inertie dual `evalDualInertiaTensor` & risque gimbal `detectGimbalRisk` | `engine/se3-control.mjs` | `DONE` · axe parallèle + XYZ/ZYX (board `#98`) |
| `NH-021` | Géométrie Avancée | Empaquetage rectangles `packRectanglesShelf(rects, opts)` | `engine/geometry-pro.mjs` | `DONE` · `490×384`, `eff=66.3%`, `0` chevauchement (`#97`) |
| `NH-022` | Géométrie Avancée | Point le plus proche `closestPointOnTriangle(p, a, b, c)` | `engine/geometry-pro.mjs` | `DONE` · parité exacte (board `#97`) |
| `NH-023` | Géométrie Avancée | Distance signée/unsigned BVH `distanceToMeshBVH(bvh, p)` | `engine/geometry-pro.mjs` | `DONE` · `d=1.000000` (board `#97`) |
| `NH-024` | Géométrie Avancée | Lissage Taubin `laplacianSmoothMesh(mesh, opts)` sans rétrécissement | `engine/geometry-pro.mjs` | `DONE` · `λ=0.45, μ=-0.47`, `vol=4.1203/4.1013` (`#97`) |
| `NH-025` | Géométrie Avancée | Arêtes silhouette `extractSilhouetteEdges(mesh, view)` | `engine/geometry-pro.mjs` | `DONE` · `cube8=6`, `box24=6` (board `#97`) |
| `NH-026` | Géométrie Avancée | Chaîne LOD `generateLODChain(mesh, ratios)` | `engine/geometry-pro.mjs` | `DONE` · `720→360→180` (board `#97`) |
| `NH-027` | Géométrie Avancée | Boîte orientée `computeOBBFromPoints(pts)` | `engine/geometry-pro.mjs` | `DONE` · boîte tournée `4×1×2`, `vol=8.000000` (`#97`) |
| `NH-028` | Géométrie Avancée | Voxelisation de surface `voxelizeMeshSurface(mesh, res)` | `engine/geometry-pro.mjs` | `DONE` · coque `296/512`, `8×4×2` (`occ=64`) (`#97`) |
| `NH-029` | Géométrie Avancée | Surface Nets `extractSurfaceNetsFromField(fn, opts)` | `engine/geometry-pro.mjs` | `DONE` · sphère `v=674 t=1344 closed=true` (`#97`) |
| `NH-030` | Géométrie / IO | `generateTubeAlongSpline`, `computeUVStretchMetrics`, `exportSTLBinary`/`parseSTLBinary` | `engine/geometry-pro.mjs` | `DONE` · STL `684 B`, aller-retour `vol=1.000000` (`#97`) |
| `NH-031` | Animation Avancée | Événements clip `evaluateAnimEvents` (bouclage & multi-tours) | `engine/anim-graph.mjs` | `DONE` · queue avant tête vérifiée (`#96`) |
| `NH-032` | Animation Avancée | Hitstop & dilatation temporelle `applyHitstopAndTimeScale` | `engine/anim-graph.mjs` | `DONE` · vérifié board `#96` |
| `NH-033` | Animation Avancée | Détection patinage pied `detectFootSkate` | `engine/anim-graph.mjs` | `DONE` · détection glissement `0.6 m/s` (`#96`) |
| `NH-034` | Animation Avancée | Respiration procédurale `generateProceduralBreathOverlay` | `engine/anim-graph.mjs` | `DONE` · vérifié board `#96` |
| `NH-035` | Animation Avancée | Décalage visée 2D `solveAimOffset2D` | `engine/anim-graph.mjs` | `DONE` · vérifié board `#96` |
| `NH-036` | Animation / Codec | Cuisson VKP1 `bakeAnimClipToVKP1` | `engine/anim-graph.mjs` | `DONE` · `16` frames `144 B`, `maxPosErr=5.147e-4` (`#96`) |
| `NH-037` | Animation / Codec | Compression RDP `compressAnimClipKeyframes` | `engine/anim-graph.mjs` | `DONE` · `41→3`, `13.67×`, `maxPosErr=1.11e-16` (`#96`) |
| `NH-038` | Motion Matching | Index `createMotionMatcherIndex` (features dérivées & custom) | `engine/anim-graph.mjs` | `DONE` · vérifié board `#96` |
| `NH-039` | Motion Matching | Requête `queryMotionMatch` | `engine/anim-graph.mjs` | `DONE` · `cost=0`, `secondBestCost=0.05` (`#96`) |
| `NH-040` | Animation Avancée | Squelette en couches `blendLayeredSkeleton` (override + additif) | `engine/anim-graph.mjs` | `DONE` · vérifié board `#96` |
| `NH-041` | Physique Avancée | Flottabilité `createBuoyancyVolume` / `applyBuoyancy` | `engine/physics-world.mjs` | `DONE` · exclusion hors volume vérifiée (`#95`) |
| `NH-042` | Physique Avancée | Corde XPBD `createRopeChainXPBD` / `stepRopeChain` | `engine/physics-world.mjs` | `DONE` · `maxSegErr=2.101e-4` (`#95`) |
| `NH-043` | Physique Avancée | Balistique `computeBallisticArc` (bas/haut/vertical/impossible) | `engine/physics-world.mjs` | `DONE` · `maxArcErr=4.441e-16` (`#95`) |
| `NH-044` | Physique Avancée | Véhicule raycast `createSpringSuspensionVehicle` / `stepVehicleRaycast` | `engine/physics-world.mjs` | `DONE` · `4` roues au sol, `vehZ=3.420`, `vehYaw=0.208` (`#95`) |
| `NH-045` | Physique Avancée | Onde de choc `applyExplosionImpulse` | `engine/physics-world.mjs` | `DONE` · vérifié board `#95` |
| `NH-046` | Physique Avancée | Volumes déclencheurs `createTriggerVolume` / `evaluateTriggers` | `engine/physics-world.mjs` | `DONE` · `entered`/`stayed`/`exited` (`#95`) |
| `NH-047` | Physique Avancée | Dégâts d'impact `computeImpactDamage` (masse `Infinity` sûre) | `engine/physics-world.mjs` | `DONE` · vérifié board `#95` |
| `NH-048` | Navigation Avancée | Champ de flux Dijkstra 2D `buildFlowField2D` | `engine/physics-world.mjs` | `DONE` · vecteurs unitaires, murs `Infinity` (`#95`) |
| `NH-049` | Corps mous | Tétraèdres XPBD `stepSoftBodyTetraXPBD` | `engine/physics-world.mjs` | `DONE` · `tetDrift=3.301e-5`, sol clampé (`#95`) |
| `NH-050` | Diag. Physique | Audit d'énergie `auditPhysicsEnergy` | `engine/physics-world.mjs` | `DONE` · vérifié board `#95` |
| `NH-051` | Optique / Ciel | Ciel `computeRayleighMieSky` (zénith bleu, couchant chaud, horizon sûr) | `engine/color-lighting.mjs` | `DONE` · vérifié board `#94` |
| `NH-052` | Accessibilité | Daltonisme Machado 2009 `simulateColorBlindness` (`protan`/`deutan`/`tritan`) | `engine/color-lighting.mjs` | `DONE` · blanc préservé `< 1e-4` (`#94`) |
| `NH-053` | Couleur | Palette dominante OKLab K-Means++ `extractDominantPaletteKMeans` | `engine/color-lighting.mjs` | `DONE` · déterministe, alpha=0 sûr (`#94`) |
| `NH-054` | Couleur | Rampe perceptuelle `generateOklchRamp(baseHex, steps)` | `engine/color-lighting.mjs` | `DONE` · `L` strictement décroissant (`#94`) |
| `NH-055` | Caméra / HDR | Exposition `computeExposureEV100` & `ev100ToExposure` | `engine/color-lighting.mjs` | `DONE` · `EV100(16,1/100,100)=log2(25600)` (`#94`) |
| `NH-056` | PBR / Optique | `evalSchlickFresnel`, `iorToF0` & `PHYS_IOR_TABLE` (`22` matériaux figés) | `engine/color-lighting.mjs` | `DONE` · `iorToF0(1.5)=0.04` (`#94`) |
| `NH-057` | Qualité Image | Métriques `computeSSIM` & `computePSNR` | `engine/color-lighting.mjs` | `DONE` · identique `1.0` / `Infinity`, `26.0206 dB` (`#94`) |
| `NH-058` | Échantillonnage | Bruit bleu `generateBlueNoise2D` & `computeHistogramLuma` | `engine/color-lighting.mjs` | `DONE` · `32×32` `1024` rangs uniques, moyenne `0.500000` (`#94`) |
| `NH-059` | IBL / QMC | `bakePrefilteredSpecularMip`, `generateHaltonSequence`, `generateSobol2D` | `engine/color-lighting.mjs` | `DONE` · 4 premiers Sobol vérifiés (`#94`) |
| `NH-060` | PBR / Normales | `packNormalOctahedral`/`unpackNormalOctahedral` & `PBR_MATERIAL_LIBRARY` (`24`) | `engine/color-lighting.mjs` | `DONE` · `maxOctErr=4.73e-16`, `16` diél. + `8` métaux (`#94`) |
| `NH-061` | Audio Avancé | Barre modale `synthesizeModalBar` (`wood`/`brass`/`glass`/`ceramic`) | `engine/music-dsp.mjs` | `DONE` · pic `0.85` fini (board `#93`) |
| `NH-062` | Audio / Spatial | Occlusion acoustique rayon-AABB `computeAcousticRayOcclusion` | `engine/music-dsp.mjs` | `DONE` · 2 murs `-12 dB / 2048 Hz` (`#93`) |
| `NH-063` | Audio / Mod. | LFO `generateLFO` (`sine`/`triangle`/`square`/`saw`) | `engine/music-dsp.mjs` | `DONE` · borné `[-1, 1]` (board `#93`) |
| `NH-064` | Audio / Analyse | Spectre FFT/DFT `computeSpectrumDFT` (fenêtre Hann, radix-2 + non-pow2) | `engine/music-dsp.mjs` | `DONE` · `440 Hz → 440.61 Hz` @ `1024` (`#93`) |
| `NH-065` | Audio / FX | Chorus stéréo `applyStereoChorusPCM` | `engine/music-dsp.mjs` | `DONE` · stéréo fini non silencieux (`#93`) |
| `NH-066` | Audio / Rétro | Fanfares chiptune `synthesizeChiptuneFanfarePCM` (`victory`/`levelup`/`crit`) | `engine/music-dsp.mjs` | `DONE` · 3 presets vérifiés (`#93`) |
| `NH-067` | Audio / Mixage | Directeur musical vertical `createDynamicMusicDirector` | `engine/music-dsp.mjs` | `DONE` · cross-fade `bed`/`perc`/`lead`/`brass` (`#93`) |
| `NH-068` | Audio / Voix | Synthèse formantique `synthesizeFormantVowel` (`a/e/i/o/u`) | `engine/music-dsp.mjs` | `DONE` · centroïdes `1135..712 Hz` (`#93`) |
| `NH-069` | Audio / FX | Bitcrusher `applyBitcrushPCM` (quantification + sample-and-hold) | `engine/music-dsp.mjs` | `DONE` · vérifié board `#93` |
| `NH-070` | Audio / Codec | Lecteur en-tête WAV `decodeWavHeader` (skip chunk `JUNK`, sûr sur tronqué) | `engine/music-dsp.mjs` | `DONE` · `dataOffset=52` vérifié (`#93`) |
| `NH-071` | Codec / Replay | Inspecteur non-jetant `inspectVkp1Header(bytesOrBase64)` | `engine/vkp1-codec.mjs` (+ miroir) | `DONE` · invalides → `valid:false` (`#104`) |
| `NH-072` | Crypto / Preuve | Signature & vérification `signAndVerifyArtifactBundle(manifest, seed)` (Ed25519) | `engine/ed25519-receipt.mjs` (+ miroir) | `DONE` · altération détectée (`#104`) |
| `NH-073` | PBR / Aperçu | Rendu sphère logiciel `generateMaterialPreviewSwatch(pbrSet, opts)` | `engine/megascans-loader.mjs` (+ miroir) | `DONE` · `swatchContrast=0.1275` (`#104`) |
| `NH-074` | Meshlets | Cônes normaux backface `computeMeshletBoundingCones(mesh, clusters)` | `engine/meshlet-clusters.mjs` (+ miroir) | `DONE` · vérifié board `#104` |
| `NH-075` | WebGPU / Culling | Uniformes & culling `buildNormalConeUniforms` / `cullMeshletConeCPU` | `engine/webgpu-meshlets.mjs` (+ miroir) | `DONE` · `front=true/back=false/wide=true` (`#104`) |
| `NH-076` | Portail / Atlas | Constante gelée `SHOWCASE_DIRECTORY` (`14` labs, `ARCADE_CATALOG === 10`) | `engine/portal-bridge.mjs` (+ miroir) | `DONE` · 14 HTML présents sur disque (`#104`) |
| `NH-077` | Caméra | `computeDollyZoomFov` (effet vertigo) & `computeRuleOfThirdsOffset` | `engine/camera-director.mjs` (+ miroir) | `DONE` · `dollyZoomError=0` (`#104`) |
| `NH-078` | Particules | `applyCurlNoiseFieldToParticles` & `applyVortexForce` | `engine/particles.mjs` (+ miroir) | `DONE` · `curlDiv=3.73e-7` (`#104`) |
| `NH-079` | Monde / Graphe | Métriques connectivité `computeWorldConnectivityMetrics(spec)` | `engine/world-graph.mjs` (+ miroir) | `DONE` · connecté & déconnecté (`#104`) |
| `NH-080` | RPG / Combat | `evaluateElementalSynergy` (symétrique) & `simulateCombatTurnOrder` | `engine/rpg-systems.mjs` (+ miroir) | `DONE` · non-mutant vérifié (`#104`) |
| `NH-081` | MCP / Tool #59 | `vaektor_export_asset` (10 formats dont `usda`, `babylon`, `webgpu`, `unity`, `godot`, `raysynapse`) | `mcp/vaektor-mcp.mjs` | `DONE` (M3 `w-mcp-60`, brief `#108`) |
| `NH-082` | MCP / Tool #60 | `vaektor_xl_physics` (charge `docs/vaektor-physics-xl.wasm`, parité + speedup) | `mcp/vaektor-mcp.mjs` | `DONE` (M3 `w-mcp-60`, brief `#108`) |
| `NH-083` | MCP / Ressource #15 | `vaektor://top200-catalog` (`text/markdown`) | `mcp/vaektor-mcp.mjs` | `DONE` (M3 `w-mcp-60`, brief `#108`) |
| `NH-084` | MCP / Ressource #16 | `vaektor://pbr-materials` (`application/json`, `24` PBR + `22` IOR) | `mcp/vaektor-mcp.mjs` | `DONE` (M3 `w-mcp-60`, brief `#108`) |
| `NH-085` | MCP / Ressource #17 | `vaektor://exporters-matrix` (`application/json`, `11` exporters) | `mcp/vaektor-mcp.mjs` | `DONE` (M3 `w-mcp-60`, brief `#108`) |
| `NH-086` | MCP / Prompt #8 | `audit_and_harden_html_page` | `mcp/vaektor-mcp.mjs` | `DONE` (M3 `w-mcp-60`, brief `#108`) |
| `NH-087` | MCP / Prompt #9 | `design_robotics_controller` | `mcp/vaektor-mcp.mjs` | `DONE` (M3 `w-mcp-60`, brief `#108`) |
| `NH-088` | MCP / Prompt #10 | `compose_interactive_audio_scene` | `mcp/vaektor-mcp.mjs` | `DONE` (M3 `w-mcp-60`, brief `#108`) |
| `NH-089` | MCP / Doctor | Assertions `mcp/setup.mjs` sync `60` tools / `17` ressources / `10` prompts | `mcp/setup.mjs` | `DONE` (M3 `w-mcp-60`, brief `#108`) |
| `NH-090` | MCP / Doctor | Probe compagnons `craftXlWasm` & `physicsXlWasm` (`0` imports) dans doctor JSON | `mcp/setup.mjs` | `DONE` (M3 `w-mcp-60`, brief `#108`) |
| `NH-091` | Atelier / Diag. | Panneau `?panel=specs` : OKLCH/WCAG live, sphère SH9 `64×64`, sonde `vaektor-physics-xl.wasm` | `docs/atelier-craft/{app.mjs,style.css}` | `DONE` · pure `ImageData`, 0 `ctx.filter` (`#106`) |
| `NH-092` | Vérification | Check #7 `se3_control_invariants` dans `engine/verify.mjs` | `engine/verify.mjs` | `DONE` · `adjointInvErr=2.22e-16`, `jacobiErr=1.11e-16` (`#103`) |
| `NH-093` | Hygiène Docs | Contrôles `cdn=0`, `filterBlur=0`, `brokenLinks=0`, `< 5 MiB` (477 fichiers `docs/`) | `scripts/audit-docs-html.mjs` | `DONE` · vérifié ci-dessous (`#103`) |
| `NH-094` | Hub / Pied | Lien `./TOP200_INEDITS.md` + compteurs `37/37` miroirs & `60/17/10` MCP | `docs/index.html` | `DONE` · board `#105` |
| `NH-095` | Docs / Feuille route | Mise à jour des caveats résolus & limites honnêtes (DGX Spark GB10, Payne-Hanek) | `docs/CAVEATS_AND_ROADMAP.md` | `DONE` · mis à jour ce lot |
| `NH-096` | Docs / Exemples & XL | Chiffres réels `vaektor_craft_sim.xl` (`4,086 B`) & `vaektor_physics_xl.xl` (`2,946 B`) | `examples/README.md`, `xl/README.md` | `DONE` · mis à jour ce lot |
| `NH-097` | WebGPU / WGSL | Compute shader parallèle physique `@compute @workgroup_size(64)` | `xl/vaektor_physics_xl.wgsl`, `docs/vaektor-physics-xl.wgsl` | `DONE` · `11,712 B`, `cmp=0` (`#95`, runtime WGSL `unverified` Node) |
| `NH-098` | XL / Preuves | Reçus signés `xlc.facts.v1` pour craft (`aee78445...`) et physics (`635d9179...`) | `xl/vaektor_{craft_sim,physics_xl}.facts.json` | `DONE` · `xlc 2.2.0`, 2 exports purs chacun |
| `NH-099` | XL / Build | Scripts reproductibles compagnons (`build_craft_xl.sh`, `build_physics_xl.sh`) | `xl/build_{craft,physics}_xl.sh` | `DONE` · câblés dans `package.json` (`#103`) |
| `NH-100` | Production Live | Vérification GitHub Pages post-push sur `bahira.github.io/Vaektor/` & `bahira.github.io/` | Pages live | `PENDING M4` (vérification live après push) |

---

## Synthèse des Benchmarks Noyaux (`scripts/bench-kernels.mjs`, médiane 5 tours, Node v22.23.5 linux-x64)

| Noyau | WASM / Temps | Référence JS | Gain / Parité |
| :--- | ---: | ---: | :--- |
| `release/vaektor.wasm` `exp_batch` (`N=16384`) | `1.1882 ms` | `3.1583 ms` | **`2.66×`** (`maxErr=8.88e-16`) |
| `vaektor-craft-xl.wasm` `xl_wave_step_f32` (`64×64`) | `0.0124 ms` | `0.0260 ms` | **`2.09×`** (`maxErr=1.19e-7`) |
| `vaektor-craft-xl.wasm` `xl_chladni_step_f32` (`4096`) | `0.0377 ms` | `0.2912 ms` | **`7.72×`** (`maxErr=5.96e-8`) |
| `vaektor-physics-xl.wasm` `xl_verlet_step_f32` (`4096`) | `0.0089 ms` | `0.0681 ms` | **`7.68×`** (`maxErr=0.00e+0`) |
| `vaektor-physics-xl.wasm` `xl_particle_field_f32` (`4096`) | `0.0124 ms` | `0.1757 ms` | **`14.20×`** (`maxErr=0.00e+0`) |
| `geometry-pro` `buildMeshBVH` (`720` tris) | `0.8300 ms` | — | `459` nœuds, `depth=10` |
| `geometry-pro` `raycastMeshBVH` (`512` rayons) | `0.9442 ms` | — | `499/512` hits (`1.84 µs/ray`) |
| `geometry-pro` `simplifyMeshQEM` (`720→360`) | `4.1597 ms` | — | `maxErr=5.86e-3` |
| `color-lighting` `projectEnvToSH9` (`64` éch.) | `0.0056 ms` | — | `Float32Array(27)` |
| `color-lighting` `bakeBRDFIntegrationLUT(32)` | `10.1122 ms` | — | `32×32×2 Float32Array` |
