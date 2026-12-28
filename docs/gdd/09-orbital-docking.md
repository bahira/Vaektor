# GDD 09 — Orbital Docking (`6×6 J⁻¹ + S³ Healer + VKP1`)

> **Aile Gold Saucer** : Simulateurs & Labo SE(3) (`lab`) · **ID Catalogue** : `orbital-docking` · **Badge** : `SE(3) Flight`

---

## 1. Fiche d'identité & Pitch

| Attribut | Valeur vérifiée dans le dépôt |
| :--- | :--- |
| **Titre** | `VÆKTOR Orbital Docking — 6×6 J⁻¹ + S³ Healer + VKP1` |
| **Statut actuel** | Playable / Simulateur temps réel de vol spatial (0 Three.js, Raw WebGL2) |
| **Stack technique** | `docs/vaektor-gl2.mjs` (Raw WebGL2 PBR GGX, Terre LEO avec diffusion Rayleigh, Bloom HDR 4× MSAA) + `docs/vaektor.wasm` (11 054 B, 0 import) |
| **URL relative (`docs/`)** | [`orbital-docking.html`](../orbital-docking.html) |
| **Modules sources** | `docs/orbital-docking.html` (`10 126 B`), `docs/orbital-docking.mjs` (`26 053 B`), `docs/vaektor-gl2.mjs`, `docs/vaektor-se3.js` |
| **Public cible** | Ingénieurs GNC / aérospatial, roboticiens, étudiants en groupes de Lie `SE(3)` |
| **Mots-clés** | `control`, `jacobian`, `vkp1`, `lab` |

**Pitch** : Simulateur d'amarrage orbital en orbite basse terrestre (LEO) combinant en temps réel **4 synergies fondamentales de VÆKTOR** : contrôleur Gauss-Newton par **Jacobienne inverse gauche 6×6 (`J_l⁻¹`)**, filtre géodésique **`S³`** contre les tempêtes solaires IMU, invariance antipodale **`θ = π` (`q == -q`)**, et enregistrement/replay de télémétrie compressé **`VKP1`**.

---

## 2. Piliers de design & Boucle de gameplay

### Les 4 Synergies Temps Réel (`orbital-docking.mjs`)
1. **Contrôleur `6×6 J⁻¹`** : calcule le twist relatif `ξ = vk.log(inv(shipPose) · targetPose)` et applique la correction Gauss-Newton exacte via `vaektor_se3_jacobian_inv`.
2. **Filtre géodésique `S³` (`SOLAR STORM`)** : rejette et répare les pics IMU violents injectés pendant une tempête solaire simulée.
3. **Invariance double couverture (`θ = π FLIP`)** : inverse simultanément `targetFlipQ` et le signe du quaternion `shipPose → -shipPose` sans aucun basculement parasite.
4. **Compression & Replay `VKP1`** : encode les deltas de twist en zigzag varint et rejoue la trajectoire d'amarrage à la volée.

### Core Loop

```mermaid
flowchart LR
  D["Approche LEO\n(Station + Vaisseau)"] --> L["Erreur géodésique\nξ = log(T_ship⁻¹ · T_target)"]
  L --> S{"Perturbation ?"}
  S -- "SOLAR STORM" --> F["Filtre S³\n(Rejet outliers IMU)"]
  S -- "θ = π FLIP" --> Q["Invariance q == -q\n(Plus court arc canonique)"]
  F --> J["Commande 6×6 J_l⁻¹\n→ Intégration exp()"]
  Q --> J
  S -- Nominal --> J
  J --> V["Encodage live VKP1\n(zigzag varint)"]
  V --> R["REPLAY VKP1 / RESET DOCK"]
```

---

## 3. Contrôles & Ergonomie

| Action | Contrôle exact (`orbital-docking.html`) | URL Param |
| :--- | :--- | :--- |
| **Orbite caméra** | `createOrbitCamera` (`yaw: 0.54`, `pitch: 0.21`, `dist: 12.6`, `fov: 0.62`) | — |
| **Tester la double couverture `q == -q`** | `flipBtn` (`↻ θ=π FLIP`) | — |
| **Injecter une tempête solaire IMU** | `stormBtn` (`SOLAR STORM`) | `?mode=` |
| **Rejouer le log `VKP1`** | `replayBtn` (`REPLAY VKP1`) | — |
| **Réinitialiser l'amarrage** | `resetBtn` (`RESET DOCK`) | `?t=` |
| **HUD / Télémétrie** | `btnHudToggle`, `btnInfo` (`ⓘ`) | `?hud=0`, `?preview=1` |

---

## 4. Systèmes, Économie & Contenu

### Maillage multi-matériaux CAD de la station et du vaisseau (`orbital-docking.mjs`)
| Mesh | Géométrie | Matériau procédural |
| :--- | :--- | :--- |
| `hullCylMesh` / `taperMesh` | `geoCylinder` (32 seg) | Coque couture (`detailMode: 1`, `metalness: 0.24–0.28`) |
| `mliMesh` | `geoCylinder` (28 seg) | Feuille Kapton dorée MLI (`detailMode: 3`, `metalness: 0.96`) |
| `trussMesh` | `geoCylinder` (16 seg) | Poutres titane (`metalness: 0.88`) |
| `solarMesh` | `geoChamferBox(1.88, 0.62, 0.036)` | Panneaux PV saphir (`detailMode: 2`, `roughness: 0.14`) |
| `collarMesh` | `geoTorusRing(0.92, 0.105)` | Collier d'amarrage (`metalness: 0.92`) |
| `nozzleMesh` | `geoThrusterNozzle` | Tuyères (`metalness: 0.90`) |
| `dishMesh` | `geoDishAntenna` | Antenne parabolique |
| `glowMesh` | `geoSphere` | Balises HDR (`detailMode: 5`) |

- **Planète Terre LEO** : `createPlanetMesh(gl)`, rayon `18.2`, centre `[1.4, -20.6, -12.8]`, atmosphère Rayleigh.

---

## 5. Direction Artistique, Shaders & Audio

- **DA** : Réalisme orbital *Hard Sci-Fi* — soleil rasant `[0.76, 0.56, 0.34]`, lumière chaude `[3.2, 3.04, 2.76]` contrastée par la réflexion bleue terrestre (`fillCol: [0.34, 0.58, 0.96]`).
- **Post-FX HDR** : `threshold: 0.96`, `knee: 0.38`, `bloomTight: 0.42`, `bloomWide: 0.24`, `exposure: 1.02`, `vignette: 0.28`, `ca: 0.0014`.
- **Audio** : silencieux actuellement (opportunité P2 : souffle RCS et bip d'amarrage procéduraux).

---

## 6. Intégration Technique VÆKTOR

| Couche | Statut |
| :--- | :--- |
| **`docs/vaektor.wasm`** | Oui — `exp`, `log`, `jacobian_inv` 6×6 en temps réel. |
| **`VKP1`** | Oui — encodage/replay live intégré (zigzag varint). |
| **`S³` Filter** | Oui — guérison d'anomalies IMU pendant `SOLAR STORM`. |
| **`XL v2.0.0`** | Lien naturel : `vaektor_se3_batch.xl` vérifie les polynômes petits angles `(B, C, D)` qui sous-tendent `J_l⁻¹`. |
| **`receipts`** | Non branché ; opportunité P1 de signer le log d'amarrage `VKP1` + erreur finale. |

---

## 7. Intégration Portail Gold Saucer

| Paramètre Portail | Valeur |
| :--- | :--- |
| **ID / Aile** | `orbital-docking` · `lab` |
| **Récompense (`rewardGp`)** | `60 GP` |
| **Hook `portal.emit` live (`#22`)** | Pilule `← Arcade` (`bottom-left`, au-dessus de `.legend` : `52px; left:20px`, `56px` mobile). Émet `complete` (`Orbital Docking Lock`) dès `dist < 0.08 && angle < 1.5 && !replayMode`, gardé par `dockReported` (reset sur `#resetBtn` manuel uniquement). |
| **Quêtes croisées** | `first_token`, `wing_explorer` (`lab`), `catalog_tourist`, `lab_scientist` |

---

## 8. État Actuel, Dettes Techniques & Limites Honnêtes

- Pilote automatique pur (le joueur déclenche perturbations, `θ = π FLIP` et replays, mais ne pilote pas directement les propulseurs RCS aux touches `WASD`/`IJKL`).
- Pas de fichier `.vkp1` téléchargeable depuis l'UI.
- ~~Pas encore de connexion à `portal-bridge.mjs`.~~ → **FAIT (`#22`)**.

---

## 9. Feuille de Route Production (P0 / P1 / P2) & Critères QA

| Priorité | Action | Critère d'acceptation |
| :--- | :--- | :--- |
| **P0** | ~~Brancher `portal-bridge.mjs` (`← Arcade` + event amarrage réussi)~~ | **FAIT (`#22`)** — `dockReported` + dedup auto-reset |
| **P1** | Ajouter un **mode pilotage manuel 6-DoF** (avec chrono & erreur résiduelle finale) | Envoie le score d'amarrage + téléchargement du log `.vkp1` |
| **P2** | Signer le log `VKP1` via `createComputeReceipt` + bruitages RCS procéduraux | Vérification SHA-256 côté portail |

**Budget `< 5 MiB`** : HTML `10 126 B`, MJS `26 053 B`, `vaektor-gl2.mjs` `121 722 B`, `vaektor.wasm` `11 054 B` — **conforme**.
