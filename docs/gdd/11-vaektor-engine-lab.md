# GDD 11 — VÆKTOR Engine Lab (10 Sous-Systèmes Natifs)

> **Aile Gold Saucer** : Simulateurs & Labo SE(3) (`lab`) · **ID Catalogue** : `vaektor-engine-lab` · **Badge** : `WebGL2 Lab`

---

## 1. Fiche d'identité & Pitch

| Attribut | Valeur vérifiée dans le dépôt |
| :--- | :--- |
| **Titre** | `VÆKTOR — Native 10-Subsystem Engine Lab (0-Three.js WebGL2)` |
| **Statut actuel** | Playable / Vitrine d'intégration complète (0 Three.js, 0 CDN) |
| **Stack technique** | `docs/vaektor-gl2.mjs` (pipeline PostFX avec texture de profondeur) + 6 modules `docs/engine/*` (`mesh-ops`, `procedural-textures`, `skeletal-rig`, `hitboxes`, `cloth`, `particles`) + `docs/vaektor.wasm` (11 054 B, 0 import) |
| **URL relative (`docs/`)** | [`vaektor-engine-lab.html`](../vaektor-engine-lab.html) |
| **Modules sources** | `docs/vaektor-engine-lab.html` (`8 289 B`), `docs/vaektor-engine-lab.mjs` (`23 168 B`), `docs/vaektor-gl2.mjs`, `docs/engine/*.mjs` |
| **Public cible** | Architectes moteur, développeurs graphiques WebGL2, contributeurs VÆKTOR |
| **Mots-clés** | `webgl2`, `pbr`, `cloth`, `lab` |

**Pitch** : Laboratoire temps réel démontrant les **10 sous-systèmes natifs** de VÆKTOR fonctionnant simultanément sans Three.js ni dépendance externe : brouillard volumétrique, SSAO, Bokeh DoF, génération de maillages, skinning GPU par dual-quaternions (DQS), textures PBR procédurales, particules SoA, hitboxes `SE(3)`, tissu XPBD et étalonnage ACES.

---

## 2. Piliers de design & Boucle de gameplay

### Les 10 Sous-Systèmes Vérifiés (`vaektor-engine-lab.mjs`)

| # | Sous-système | Module source |
| ---: | :--- | :--- |
| 1 | Brouillard volumétrique & rayons divins | `vaektor-gl2.mjs` (`volFogProg`) |
| 2 | Occlusion ambiante écran (SSAO + flou bilatéral) | `vaektor-gl2.mjs` (`aoProg`) |
| 3 | Profondeur de champ Bokeh (DoF) | `vaektor-gl2.mjs` (`dofProg`) |
| 4 | Boîte à outils maillages polygonaux | `engine/mesh-ops.mjs` (`buildGrid`, `buildBoxMesh`, `buildTorus`, `buildUVSphere`, `buildCapsule`) |
| 5 | Rig squelettique 10 os + GPU DQS | `engine/skeletal-rig.mjs` (`createSkeleton`, `evaluateRig`) + `createSkinnedRenderer` |
| 6 | Textures PBR procédurales (zéro DOM/Canvas) | `engine/procedural-textures.mjs` (`generatePBRTextureSet`, 256×256) |
| 7 | Particules instanciées SoA | `engine/particles.mjs` (`createParticleSystem`, `emitParticleBurst`, `stepParticleSystem`) |
| 8 | Hitboxes `SE(3)` & collisions/raycast | `engine/hitboxes.mjs` (`detectHitboxCollisions`) + `drawHitboxes` |
| 9 | Simulation de tissu XPBD | `engine/cloth.mjs` (`createClothGrid`, `stepCloth`) |
| 10 | Color Grading ACES Filmic | `vaektor-gl2.mjs` (`COLOR_GRADE_PRESETS`) |

### Core Loop (Inspection interactive)

```mermaid
flowchart LR
  S["Tick Simulation\n(XPBD Cloth + 10-Bone DQS + SoA Particles + Hitboxes)"] --> W["exp_batch(64)\nsur vaektor.wasm"]
  W --> G["Rendu WebGL2 HDR\n(samples: 0, texture profondeur lisible)"]
  G --> P["Passes Depth PostFX\n(Fog → SSAO → DoF → Bloom → ACES Grade)"]
  P --> T["Toggles Live\n(btnFog, btnAo, btnDof, btnCloth, btnHitbox, selGrade)"]
  T --> S
```

---

## 3. Contrôles & Ergonomie

| Action | Contrôle | URL Param |
| :--- | :--- | :--- |
| **Orbite caméra** | `createOrbitCamera` (`yaw: 0.56`, `pitch: 0.17`, `dist: 7.55`, `target: [0, 1.68, -0.25]`, `fov: 42°`) | — |
| **Lecture / Pause** | `btnPlay` | `?paused=1`, `?t=` |
| **Brouillard volumétrique** | `btnFog` (`Vol Fog`) | `?fog=0` |
| **SSAO** | `btnAo` (`SSAO`) | `?ao=0` |
| **Profondeur de champ** | `btnDof` (`DoF`) | `?dof=0` |
| **Tissu XPBD** | `btnCloth` (`Cloth`) | `?cloth=0` |
| **Hitboxes `SE(3)`** | `btnHitbox` (`Hitboxes`) | `?hitboxes=0` |
| **Preset Color Grading** | `selGrade` (défaut `cyber-tokyo`) | `?grade=` |
| **Télémétrie / HUD** | `btnInfo` (auto-replié si `<= 768 px` ou `<= 460 px` de haut), `btnHud` | `?hud=0` |

---

## 4. Systèmes, Économie & Contenu

- **Textures PBR procédurales (256×256, déterministes par seed)** : `brushed-titanium` (`11`), `carbon-weave` (`23`), `wet-asphalt` (`37`), `concrete-panel` (`53`), `woven-cloth` (`71`, mode `clamp: true`).
- **Squelette du Gardien (10 os)** : `root`, `pelvis`, `chest`, `head`, `shoulderL`, `elbowL`, `handL`, `shoulderR`, `elbowR`, `handR` — mélange bi-os lisse aux coutures articulaires pour démontrer la préservation de volume DQS (versus LBS).
- **Scène architecturale** : sol `buildGrid(32, 32, 2, 2, 5)`, piédestal `buildBoxMesh(3.2, 0.22, 3.2, 2)`, piliers `buildBoxMesh(0.78, 8.2, 0.78, 1)`, halo `buildTorus(1.86, 0.055, 64, 18)`, drone `buildBoxMesh(0.64, 0.38, 0.88, 1)`, orbe `buildUVSphere(0.32, 28, 20)`.
- **Télémétrie live** : `telCloth`, `telHits`, `telParts`, `telDepth`, `telGrade`, `telMs`.

---

## 5. Direction Artistique, Shaders & Audio

- **DA** : Chambre d'essai cyber-industrielle (`cyber-tokyo` par défaut), combinant titane brossé, carbone tressé, asphalte humide, béton architectural et tissu tissé.
- **Post-FX profondeur** : `createPostFX({ depthEffects: true, samples: 0, threshold: 0.92, knee: 0.42, bloomTight: 0.34, bloomWide: 0.22 })` — `samples: 0` garantit la lisibilité de la texture de profondeur sur GPU desktop et SwiftShader.
- **Audio** : silencieux actuellement.

---

## 6. Intégration Technique VÆKTOR

Il s'agit de la **référence d'intégration la plus large** du dépôt côté `engine/*` (6 modules natifs + `vaektor-gl2.mjs` + `vaektor.wasm` en un seul canvas WebGL2). Les autres jeux peuvent s'appuyer directement sur ses patterns (`createTexturedMesh`, `createSkinnedRenderer`, `createParticleRenderer`, `drawHitboxes`).
- **Non intégrés à ce jour** : `XL v2.0.0`, `VKP1`, `receipts`.

---

## 7. Intégration Portail Gold Saucer

| Paramètre Portail | Valeur |
| :--- | :--- |
| **ID / Aile** | `vaektor-engine-lab` · `lab` |
| **Récompense (`rewardGp`)** | `60 GP` |
| **Hook `portal.emit` live (`#22`)** | Pilule `← Arcade` (`bottom-left`, relevée `56px` mobile/paysage, masquée sous `hud-hidden`/`hud-qa-hidden`). Émet `play` (`label: 'lab_play:<key>'`) au 1er toggle sous-système ou choix de grade (`subsystemReported`, ignoré si `?t=`). |
| **Quêtes croisées** | `first_token`, `wing_explorer` (`lab`), `catalog_tourist`, `lab_scientist` |
| **`returnPos` / Overlay** | Compatible iframe `arcade.html` (`?hud=0` honoré, auto-collapse mobile). |

---

## 8. État Actuel, Dettes Techniques & Limites Honnêtes

- `samples: 0` supprime l'anti-aliasing MSAA matériel dans le chemin `depthEffects: true` (compromis assumé pour compatibilité texture de profondeur cross-driver/SwiftShader).
- Pas de sélection de modèle `GLB` externe (alors que `docs/vaektor-glb.mjs` existe dans le dépôt — opportunité P1).
- ~~Pas encore de bouton retour / événement Portail `portal-bridge.mjs`.~~ → **FAIT (`#22`)**.

---

## 9. Feuille de Route Production (P0 / P1 / P2) & Critères QA

| Priorité | Action | Critère d'acceptation |
| :--- | :--- | :--- |
| **P0** | ~~Brancher `portal-bridge.mjs` (`mountPortalReturnButton` + event `lab_play`)~~ | **FAIT (`#22`)** — `subsystemReported` + respect `?hud=0` |
| **P1** | Ajouter un sélecteur de maillage incluant `goku_ss4.glb` via `docs/vaektor-glb.mjs` | Inspection DQS + textures GLB 2.0 dans le même pipeline profondeur |
| **P2** | Export d'un snapshot JSON signé (`telMs`, passes actives, `grade`) | Validation SHA-256 via `createComputeReceipt` |

**Budget `< 5 MiB`** : HTML `8 289 B`, MJS `23 168 B`, `vaektor-gl2.mjs` `121 722 B`, `vaektor.wasm` `11 054 B` — **conforme**.
