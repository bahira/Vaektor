# GDD 10 — Bio-Mech 96-Joint IK + S² Pose-Memory

> **Aile Gold Saucer** : Simulateurs & Labo SE(3) (`lab`) · **ID Catalogue** : `biomech-ik-s2` · **Badge** : `IK + S²`

---

## 1. Fiche d'identité & Pitch

| Attribut | Valeur vérifiée dans le dépôt |
| :--- | :--- |
| **Titre** | `VÆKTOR Bio-Mech 96-Joint IK + S2 Exact Pose-Memory` |
| **Statut actuel** | Playable / Démonstrateur interactif temps réel (0 Three.js, Raw WebGL2) |
| **Stack technique** | `docs/vaektor-gl2.mjs` (Raw WebGL2 PBR, sol anodisé réfléchissant, Bloom HDR 4× MSAA) + `docs/vaektor.wasm` (11 054 B, 0 import) |
| **URL relative (`docs/`)** | [`biomech-ik-s2.html`](../biomech-ik-s2.html) |
| **Modules sources** | `docs/biomech-ik-s2.html` (`9 874 B`), `docs/biomech-ik-s2.mjs` (`22 670 B`), `docs/vaektor-gl2.mjs`, `docs/vaektor-se3.js` |
| **Public cible** | Ingénieurs robotique, chercheur·euses en cinématique inverse / *pose search* certifié |
| **Mots-clés** | `ik`, `s2-search`, `kinematics`, `lab` |

**Pitch** : Studio de robotique sombre mettant en scène un colosse articulé à **6 bras × 16 segments (96 joints `SE(3)`)** évalués en un seul `exp_batch(96)`, couplé à une mémoire de **1 024 poses (32 super-pages)** interrogée par *Branch-and-Bound* exact `S²` avec repli adaptatif `XPv4-ADAPTIVE`.

---

## 2. Piliers de design & Boucle de gameplay

### Piliers
1. **Un seul appel WASM pour 96 joints** : `N_ARMS = 6`, `N_SEGS = 16`, `N_JOINTS = 96` (`SEG_LEN = 0.42`) pilotés par `vk.createBatch(128)`.
2. **Pruning géométrique exact `S²` (0 miss)** : 32 super-pages de 32 poses (`CLOUD_N = 1024`, `PAGE_SIZE = 32`) avec boîtes englobantes de translation `[tMin, tMax]` et cônes quaternions `qc`.
3. **Honnêteté face au pire cas (`uniform`)** : démontre à la fois le gain massif sur nuages structurés (`clustered`, Fibonacci sphere) et le repli adaptatif sur nuages uniformes (`uniform`, `0%` élagué).

### Core Loop (Exploration algorithmique)

```mermaid
flowchart LR
  C["Nuage de 1 024 poses\n(32 super-pages × 32)"] --> M{"Mode cloud ?"}
  M -- clustered --> S2["Élagage S² B&B\n(Hulls translation + cône quat)"]
  M -- uniform --> AD["XPv4-ADAPTIVE\n(Fallback probe < 12.5%)"]
  S2 --> IK["Cinématique IK 6×16\nexp_batch(96) sur vaektor.wasm"]
  AD --> IK
  IK --> R["Rendu Raw WebGL2\nCarbon-fiber + Titanium + Studio Floor"]
  R --> M
```

### Paramètres exacts vérifiés (`biomech-ik-s2.mjs`)
- **PRNG déterministe** : `mulberry32` (graine `1337` pour `clustered`, `9001` pour `uniform`).
- **Distance angulaire** : `quatAngle` (`2 * acos(min(1, |q·p|))`) gérant la double couverture `q == -q`.
- **URL Params** : `?t=`, `?cloud=uniform|clustered`, `?hud=0`, `?preview=1`.

---

## 3. Contrôles & Ergonomie

| Action | Desktop / Mobile |
| :--- | :--- |
| **Orbite caméra** | `createOrbitCamera` (`yaw: 0.56`, `pitch: 0.22`, `dist: 14.4`, `target: [0, -0.25, 0]`, `fov: 0.66`) |
| **Nuage structuré (32 pages)** | `btnClustered` (`CLUSTERED (32)`) |
| **Nuage uniforme (Adaptatif)** | `btnUniform` (`UNIFORM (ADAPTIVE)`) |
| **Afficher/masquer enveloppes `S²`** | `btnHulls` (`S2 HULLS`) |
| **HUD / Télémétrie** | `btnHudToggle`, `btnInfo` (`ⓘ`) |

---

## 4. Systèmes, Économie & Contenu

| Élément visuel / technique | Spécification réelle (`biomech-ik-s2.mjs`) |
| :--- | :--- |
| **Liens des bras (`linkMesh`)** | `geoCapsuleLink(0.115, SEG_LEN * 0.94, 20)`, max 160, fibre de carbone `2×2 twill` (`detailMode: 4`, `metalness: 0.42`, `roughness: 0.30`) |
| **Articulations (`jointMesh`)** | `geoSphere(0.145, 14, 20)`, titane brossé (`metalness: 0.94`, `roughness: 0.16`) |
| **Piédestal (`coreCylMesh`)** | `geoCylinder(0.86, 1.08, 2.0, 32)`, titane usiné (`detailMode: 1`, `metalness: 0.88`, `roughness: 0.24`) |
| **Anneaux gyro (`ringMesh`)** | `geoTorusRing(1.0, 0.064, 48, 16)` (`metalness: 0.95`, `roughness: 0.17`) |
| **Balises `S²` (`nodeMesh`)** | `CLOUD_N + 64` sphères émissives HDR (`detailMode: 5`) |
| **Lignes de coques (`lines`)** | `createLineBatch(gl, 8192)` pour les enveloppes `S²` |

---

## 5. Direction Artistique, Shaders & Audio

- **Studio de robotique sombre** : fond dégradé ardoise émeraude (`glow: [0.025, 0.14, 0.12]`), sol réfléchissant anodisé `createStudioFloor({ y: -4.2, extent: 50 })`, lumière clé froide `[2.65, 2.75, 2.95]`, fill cyan `[0.22, 0.56, 0.72]`.
- **Post-FX** : `threshold: 0.96`, `knee: 0.36`, `bloomTight: 0.38`, `bloomWide: 0.20`, `exposure: 1.04`, `vignette: 0.28`, `ca: 0.0014`.
- **Audio** : aucun son branché actuellement (opportunité P2 : micro-servomoteurs Web Audio procéduraux).

---

## 6. Intégration Technique VÆKTOR

| Couche | Statut |
| :--- | :--- |
| **`docs/vaektor.wasm`** | Oui — `exp` à la construction du nuage + `exp_batch(96)` par frame. |
| **`engine/s2-search.mjs` & `release/vaektor_s2_bnb.h`** | Implémentation miroir embarquée dans `biomech-ik-s2.mjs` (à refactorer pour importer directement `./engine/s2-search.mjs` si exposé en `docs/engine/`). |
| **`engine/ik-chain.mjs`** | Opportunité P1 de comparaison directe face à `solveChainIK`. |
| **`XL v2.0.0` / `VKP1` / `receipts`** | Non branchés ; cible idéale pour signer un rapport `0 miss` à chaque requête `S²`. |

---

## 7. Intégration Portail Gold Saucer

| Paramètre Portail | Valeur |
| :--- | :--- |
| **ID / Aile** | `biomech-ik-s2` · `lab` |
| **Récompense (`rewardGp`)** | `60 GP` |
| **Hook `portal.emit` live (`#22`)** | Pilule `← Arcade` (`bottom-left`, au-dessus de `.legend` : `52px; left:20px`, `56px` mobile). Émet `complete` sur `btnClustered`/`btnUniform` et `play` sur `btnHulls` (`Set` `reportedPresets`, ignoré si `?t=`). |
| **Quêtes croisées** | `first_token`, `wing_explorer` (`lab`), `catalog_tourist`, `lab_scientist` |
| **`returnPos` / Overlay** | Compatible iframe `arcade.html` (`?hud=0` honoré). |

---

## 8. État Actuel, Dettes Techniques & Limites Honnêtes

- Le mode `uniform` n'apporte pas d'élagage (comportement théorique attendu : l'algorithme bascule proprement en mode `XPv4-ADAPTIVE`, documenté dans `CAVEATS_AND_ROADMAP.md` #9).
- Pas de cible IK déplaçable à la souris par raycast direct dans la scène (la cible orbite de façon procédurale).
- ~~Pas de liaison directe à `portal-bridge.mjs` pour le moment.~~ → **FAIT (`#22`)** ; de plus, **bug préexistant corrigé** : alignement des IDs DOM `btnClustered` / `btnUniform` / `btnHulls` (remplaçant `cloudClusteredBtn` / `cloudUniformBtn` / `hullsBtn` + `warn-active`).

---

## 9. Feuille de Route Production (P0 / P1 / P2) & Critères QA

| Priorité | Action | Critère d'acceptation |
| :--- | :--- | :--- |
| **P0** | ~~Brancher `portal-bridge.mjs` + corriger les IDs de boutons~~ | **FAIT (`#22`)** — `reportedPresets` + fix `btnClustered`/`btnUniform`/`btnHulls` |
| **P1** | Permettre de déplacer l'orbe cible au pointeur (plan XZ/XY) | Les 6 bras convergent sans saut de quaternion (`|Δθ|` continu) |
| **P2** | Aligner `biomech-ik-s2.mjs` sur `docs/engine/s2-search.mjs` + mode multi-seed | `0` miss certifié sur 100 requêtes aléatoires |

**Budget `< 5 MiB`** : HTML `9 874 B`, MJS `22 670 B`, `vaektor-gl2.mjs` `121 722 B`, `vaektor.wasm` `11 054 B` — **conforme**.
