# GDD 08 — 16K Hyper-Swarm Arena (`Raw WebGL2 vs Three.js`)

> **Aile Gold Saucer** : Simulateurs & Labo SE(3) (`lab`) · **ID Catalogue** : `raw-webgl2-arena` · **Badge** : `16K Swarm`

---

## 1. Fiche d'identité & Pitch

| Attribut | Valeur vérifiée dans le dépôt |
| :--- | :--- |
| **Titre** | `VÆKTOR 16K Hyper-Swarm — Raw WebGL2 vs Three.js Arena` |
| **Statut actuel** | Playable & Benchmark fonctionnel (Raw WebGL2 natif par défaut, import paresseux de Three.js r170) |
| **Stack technique** | `docs/vaektor-gl2.mjs` (Raw WebGL2 PBR Cook-Torrance GGX, HDRI IBL procédural, 4× MSAA Bloom HDR) + `docs/vaektor.wasm` (11 054 B, 0 import) + Three.js r170 *lazy-loaded* uniquement sur clic |
| **URL relative (`docs/`)** | [`raw-webgl2-arena.html`](../raw-webgl2-arena.html) |
| **Modules sources** | `docs/raw-webgl2-arena.html` (`12 852 B`), `docs/raw-webgl2-arena.mjs` (`22 527 B`), `docs/vaektor-gl2.mjs` (`121 722 B`), `docs/vaektor-se3.js` (`13 023 B`) |
| **Public cible** | Ingénieurs moteur / WebGL2, évaluateurs performance GPU, développeurs WASM |
| **Mots-clés** | `benchmark`, `wasm`, `instancing`, `lab` |

**Pitch** : Arène de stress-test comparant en direct un pipeline **Raw WebGL2 zéro-Three.js** (layout compact `32 B/instance` quaternion-direct, moitié de la matrice 4×4 de Three.js) face à **Three.js r170**, pilotés par un seul appel `vaektor_se3_exp_batch` jusqu'à **16 384 instances** rigides `SE(3)`.

---

## 2. Piliers de design & Boucle de gameplay

### Piliers
1. **Démonstration mémoire 2× plus compacte** : `32 B/instance` (quaternion + translation + scale) contre `64 B/instance` (matrice 4×4) sous Three.js.
2. **Import paresseux honnête** : Three.js r170 n'est **jamais** chargé tant que l'utilisateur ne clique pas sur `USE THREE.JS` ou `BENCH vs THREE.JS`.
3. **Benchmark équitable (1:1)** : un mesh dédié `rawBenchMesh` (`hdr: false`, sans bloom) sert uniquement à la comparaison directe face à Three.js.

### Core Loop (Expérimentation & Benchmark)

```mermaid
flowchart LR
  B["Boot Raw WebGL2\n+ vaektor.wasm"] --> F["Choix Formation\n(vortex, helix, shell, torus)"]
  F --> N["Sélection N Instances\n(2 048 .. 16 384 via ?n=)"]
  N --> R["Boucle Frame\nwriteTwistForPose → exp_batch(N) → Upload 32 B/inst"]
  R --> C{"Comparer ?"}
  C -- "Switch / Bench" --> T["Lazy-import Three.js r170\nBench rawBenchMesh vs Three.js"]
  T --> O["Rapport ms/frame & Mémoire\n(Émission event Lab → Portail)"]
  C -- "Orbite / Scrub" --> F
```

### Règles exactes vérifiées (`raw-webgl2-arena.mjs`)
- **Capacité** : `MAX_N = 16384`, borné entre `2048` et `16384` (défaut `8192`).
- **Formations (`data-formation`)** : `vortex` (défaut), `helix`, `shell`, `torus`.
- **Exactitude géométrique** : `writeTwistForPose` calcule analytiquement $\rho = J_l(\phi)^{-1} p$ pour que `vaektor_se3_exp_batch(rho, phi)` place chaque dard `geoAeroDartPro()` exactement sur la courbe 3D sans auto-repliement.
- **Paramètres URL** : `?t=`, `?n=`, `?formation=`, `?bench=1`, `?hud=0`, `?preview=1`.

---

## 3. Contrôles & Ergonomie

| Action | Desktop | Mobile / Tactile |
| :--- | :--- | :--- |
| **Orbite caméra** | Glisser souris + molette (`createOrbitCamera`, `yaw: 0.58`, `pitch: 0.44`, `dist: 15.2`, `fov: 0.72`) | Tactile (drag / pinch via `createOrbitCamera`) |
| **Changer de formation** | Boutons `data-formation`: `vortex`, `helix`, `shell`, `torus` | Boutons tactiles compacts |
| **Basculer moteur** | `switchRendererBtn` (`USE THREE.JS`) | Idem |
| **Lancer benchmark A/B** | `runBenchBtn` (`BENCH vs THREE.JS`), fermeture via `benchClose` (`CLOSE`) | Idem |
| **HUD / Télémétrie** | `btnHudToggle` (masquer HUD), `btnInfo` (`ⓘ`, panneau télémétrie) | Respect `?hud=0` / `?preview=1` |

---

## 4. Systèmes, Économie & Contenu

| Élément | Détail réel (`raw-webgl2-arena.mjs`) |
| :--- | :--- |
| **Géométrie essaim** | `geoAeroDartPro()` — jusqu'à `16 384` instances (`metalness: 0.90`, `roughness: 0.20`, `envMode: 2`) |
| **Noyau central** | `geoSphere(0.55, 20, 28)` émissif HDR (`[1.0, 0.44, 0.12]`, `intensity: 1.75`) déclenchant le bloom doré |
| **Repères orbitaux** | `createLineBatch(gl, 2048)` traçant 3 anneaux (`r = 5.2, 8.8, 12.2`, 96 segments) |
| **Atmosphère** | `createBackdrop` (`hdr: true`, étoiles `1.0`, nébuleuse `0.42`) + brouillard exponentiel `fogDensity: 0.015` |
| **Graines déterministes** | `seedA`, `seedB`, `seedC` (`Float32Array(MAX_N)`) — zéro allocation dans la boucle `tick()` |
| **Économie interne** | Aucune (simulateur de performance) ; rapporte des GP côté Portail Gold Saucer. |

---

## 5. Direction Artistique, Shaders & Audio

- **DA** : Laboratoire spatial minimaliste — fond obsidienne bleu nuit (`top: [0.001, 0.002, 0.006]`), éclairage clé chaud (`[2.8, 2.55, 2.25]`), fill bleu froid (`[0.22, 0.52, 0.92]`) et point central incandescent (`[9.5, 3.6, 0.85]`).
- **Post-FX HDR (`createPostFX`)** : `threshold: 0.86`, `knee: 0.45`, `bloomTight: 0.48`, `bloomWide: 0.34`, `exposure: 1.06`, `vignette: 0.28`, `ca: 0.0020`.
- **Audio** : Silencieux actuellement (aucun module audio branché).

---

## 6. Intégration Technique VÆKTOR

| Couche | État actuel |
| :--- | :--- |
| **`docs/vaektor.wasm` (11 054 B, 0 import)** | Oui — `vk.createBatch(16384)` + `vaektor_se3_exp_batch` temps réel. |
| **`docs/vaektor-gl2.mjs`** | Oui — moteur natif complet (PBR GGX, PostFX HDR, instancing 32 B/inst). |
| **`XL v2.0.0`** | Non utilisé côté navigateur (pourrait générer des LUT `(B,C,D)` ou vérifier les bornes des formations). |
| **`VKP1`** | Non applicable directement (flux temps réel procédural), mais export d'une trajectoire de caméra possible. |
| **`receipts` (`exact-numerics.mjs`)** | Opportunité P1 : signer le résultat du benchmark A/B (`rawMs`, `threeMs`, `N`, `formation`) via `createComputeReceipt`. |

---

## 7. Intégration Portail Gold Saucer

| Paramètre Portail | Valeur |
| :--- | :--- |
| **ID / Aile** | `raw-webgl2-arena` · `lab` |
| **Récompense (`rewardGp`)** | `60 GP` |
| **Hook `portal.emit` live (`#22`)** | Pilule `← Arcade` (`bottom-left`, relevée `56px` mobile/paysage). Émet `complete` (`label: 'lab_bench_done:<n>'`) en fin de benchmark (dédoublonné par `Set` `reportedBenchCounts`) et `play` (`label: 'lab_play:<action>'`) au 1er toggle (`togglePlayReported` ; ignoré si `?t=`). |
| **Quêtes croisées** | `first_token`, `wing_explorer` (`lab`), `catalog_tourist`, `lab_scientist` (2 sessions `lab`) |
| **`returnPos` & Overlay** | Compatible iframe `arcade.html` (`?hud=0` honoré). |

---

## 8. État Actuel, Dettes Techniques & Limites Honnêtes

- **Honnêteté du benchmark** : le temps mesuré dépend fortement du GPU client et de la résolution/DPR (sur SwiftShader/software, le coût fragment domine le coût vertex/JS).
- **Dettes** :
  - ~~Pas encore d'émetteur `postPortalEvent` à la fin d'un run `BENCH vs THREE.JS`.~~ → **FAIT (`#22`)**.
  - Sélecteur de nombre d'instances `N` actuellement pilotable par URL `?n=`, pas encore par slider visible dans la barre principale (à vérifier/ajouter si souhaité).
  - Pas de retour audio ni de signature cryptographique du rapport de benchmark.

---

## 9. Feuille de Route Production (P0 / P1 / P2) & Critères QA

| Priorité | Action | Critère d'acceptation |
| :--- | :--- | :--- |
| **P0** | ~~Brancher `portal-bridge.mjs` (`mountPortalReturnButton` + événement `lab_bench_done`)~~ | **FAIT (`#22`)** — dedup par `n` + 1er toggle |
| **P1** | Ajouter un sélecteur visuel `N` (`2K / 4K / 8K / 16K`) + export JSON signé du benchmark | Receipt SHA-256 vérifiable par `verifyArcadeReceipt` |
| **P2** | Mode `InstancedMesh` comparatif sur mobile basse puissance (DPR adaptatif `1.0–1.5`) | ≥ 30 FPS stables sur mobile à `N = 8192` |

**Budget `< 5 MiB`** : HTML `12 852 B`, MJS `22 527 B`, `vaektor-gl2.mjs` `121 722 B`, `vaektor.wasm` `11 054 B` — **largement sous la limite `< 5 MiB`**.
