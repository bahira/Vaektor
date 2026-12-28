# GDD 12 — SE(3) MITM & Algebraic Jewels Lab

> **Aile Gold Saucer** : Simulateurs & Labo SE(3) (`lab`) · **ID Catalogue** : `se3-mitm-demo` · **Badge** : `Exact Lab`

---

## 1. Fiche d'identité & Pitch

| Attribut | Valeur vérifiée dans le dépôt |
| :--- | :--- |
| **Titre** | `VÆKTOR · SE(3) MITM & Algebraic Jewels Lab` |
| **Statut actuel** | Playable / Laboratoire interactif autonome (zéro CDN, Canvas 2D + ESM natifs) |
| **Stack technique** | HTML/CSS natif (thèmes `dark`/`light`) + Canvas 2D + 3 modules `docs/engine/*` (`se3-mitm.mjs`, `exact-numerics.mjs`, `valuation-filter.mjs`) |
| **URL relative (`docs/`)** | [`se3-mitm-demo.html`](../se3-mitm-demo.html) |
| **Modules sources** | `docs/se3-mitm-demo.html` (`33 675 B`), `engine/se3-mitm.mjs`, `engine/exact-numerics.mjs`, `engine/valuation-filter.mjs` (miroirs `docs/engine/`) |
| **Public cible** | Chercheurs en algèbre numérique, ingénieurs vérification/audit, développeurs IA & géométrie `SE(3)` |
| **Mots-clés** | `mitm`, `exact-numerics`, `freivalds`, `lab` |

**Pitch** : Laboratoire pédagogique et vérifiable interactivement couplant la recherche **Meet-in-the-Middle `SE(3)` modulo $\mathbb{Z}_2$** (`q == -q`), l'arithmétique exacte (**Kulisch92**, **Freivalds** sur $\mathbb{F}_{2^{61}-1}$, déterminant circulant **Mahler $(2-U)$** avec reçus `receipt_sha256`), et le pré-filtre RBF **0-multiplication** par ordre de bits IEEE-754.

---

## 2. Piliers de design & Boucle de gameplay

### Les 3 Onglets Interactifs Vérifiés (`se3-mitm-demo.html`)

| Onglet | Modules appelés | Démonstration exacte |
| :--- | :--- | :--- |
| **`01 · SE(3) Z₂ MITM`** | `makeClusteredPoseLibrary`, `createMitmIndex`, `bruteForceMitmSE3`, `quatDistZ2` | Requête interactive de plus proche paire/chaîne `SE(3)` modulo signe quaternion (`q == -q`) vs force brute. |
| **`02 · Exact Numerics`** | `kulischSum`, `kulischDot`, `freivaldsVerifyConv1D`, `freivaldsVerifyMatMul`, `mahlerCirculantLogDet`, `createComputeReceipt` | 1) Audit d'annulation catastrophique FP64 vs Kulisch92. 2) Falsification CRT aveugle `Δ = 30 030 = 2·3·5·7·11·13` détectée par Freivalds $\mathbb{F}_{2^{61}-1}$ (contrairement à CRT `{2..13}` ou `{0,1}`). 3) Log-déterminant circulant `(2 − U)` par FFT (`N = 256 / 1024 / 4096 / 16384`) comparé à `ln 2`. |
| **`03 · 0-Mul Valuation RBF`** | `engine/valuation-filter.mjs` | Élagage certifié `exp(−x²) ≥ τ` sur **100 000 Float32** avec **0 faux négatif** (`ieee-order` exact ou `dyadic` 8-bit exponent) vs boucle `Math.exp`. |

### Core Loop (Preuve interactive)

```mermaid
flowchart LR
  T["Sélection Onglet\n(01 MITM / 02 Exact / 03 RBF)"] --> P["Réglage Paramètres\n(τ, mode RBF, N FFT, injection forgery)"]
  P --> X["Exécution Live sur CPU\n(0 backend, 100% déterministe)"]
  X --> V["Vérification Mathématique\n(0 FN, |Δ − ln 2|, catch forgery, receipt_sha256)"]
  V --> T
```

---

## 3. Contrôles & Ergonomie

| Onglet / Zone | Contrôles exacts (`se3-mitm-demo.html`) |
| :--- | :--- |
| **Barre haute** | Changement de thème `data-theme="dark|light"`, onglets `tab` |
| **01 · MITM** | Sliders/boutons de requête (`runMitmQuery`), rendu `drawMitmScene`, `drawPruningGrid` |
| **02 · Exact Numerics** | `btnKulisch` (`Run Cancellation Audit`), `btnFvOk` (`Clean Check`), `btnFvForge` (`Inject Forgery`), `mhN` (`256 / 1024 / 4096 / 16384`), `btnMahler` (`Compute`) |
| **03 · Valuation RBF** | Slider `rbfTau` (`1..90`, soit `0.01..0.90`, défaut `0.05`), `rbfMode` (`ieee-order` / `dyadic`), `btnRbfRun` (`Benchmark 100K`) |

*Responsive* : grille `.grid-2` / `.grid-3` fluide + `viewport-fit=cover` + `safe-area-inset` sur la `.topbar`.

---

## 4. Systèmes, Économie & Contenu

- **Sorties signées** : chaque carte de l'onglet `02 · Exact Numerics` expose un `receipt_sha256` réel calculé par `createComputeReceipt` (`kReceipt`, `fvReceipt`, `mhReceipt`).
- **Médaille d'intégrité** : badge dynamique `READY` / `0 FN` / `BLIND` (pour démontrer l'angle mort CRT `{2..13}`).
- **Économie interne** : aucune ; rapporte `60 GP` (`rewardGp`) au sein du portail Gold Saucer.

---

## 5. Direction Artistique, Shaders & Audio

- **DA éditoriale technique** : fond carbone `#070709` (ou papier `#f3f1eb` en thème clair), accent orange signal `#ff4d00`, statuts sémantiques `#00e599` (OK), `#f5a623` (warn), `#ff4d4f` (erreur/forgery). Typographie système `ui-sans-serif` + `ui-monospace` (`tabular-nums`).
- **Rendu** : Canvas 2D haute densité (`rbfCanvas` 600×280, grilles et scènes MITM). Zéro WebGL requis (fonctionne sur tout navigateur, y compris machines sans GPU).
- **Audio** : aucun.

---

## 6. Intégration Technique VÆKTOR

| Couche | Statut |
| :--- | :--- |
| **`engine/se3-mitm.mjs`** | Oui (directement importé). |
| **`engine/exact-numerics.mjs`** | Oui (`createComputeReceipt` est également réutilisé par `engine/portal-bridge.mjs` pour signer la sauvegarde Arcade !). |
| **`engine/valuation-filter.mjs`** | Oui (benchmark 100K Float32 live). |
| **`docs/vaektor.wasm`** | Non requis pour ces preuves exactes en `BigInt`/FP64/Float32. |
| **`XL v2.0.0`** | Lien conceptuel fort : même philosophie de preuves signées (`--facts` SHA-256 côté XL). |

---

## 7. Intégration Portail Gold Saucer

| Paramètre Portail | Valeur |
| :--- | :--- |
| **ID / Aile** | `se3-mitm-demo` · `lab` |
| **Récompense (`rewardGp`)** | `60 GP` |
| **Hook `portal.emit` live (`#22`)** | Pilule `← Arcade` (`bottom-left`, respecte `?hud=0` et `safe-area-inset`). Émet `complete` (`label: 'lab_play:<kind>'`) sur les 5 benchmarks utilisateur (`MITM`, `Kulisch`, `Freivalds`, `Mahler`, `RBF`), dédoublonné par `Set` `reportedBenchKinds` (les appels de boot n'émettent rien). |
| **Quêtes croisées** | `first_token`, `wing_explorer` (`lab`), `catalog_tourist`, `lab_scientist` |
| **`returnPos` / Overlay** | Compatible iframe `arcade.html` (zéro WebGL, boot instantané). |

---

## 8. État Actuel, Dettes Techniques & Limites Honnêtes

- Le benchmark RBF 100K dépend de la JIT V8/SpiderMonkey ; il peut présenter une variance de quelques millisecondes entre deux exécutions.
- ~~Pas encore de bouton retour / événement Portail `portal-bridge.mjs`.~~ → **FAIT (`#22`)** sur les 5 benchmarks utilisateur.
- Les 3 reçus `receipt_sha256` ne sont pas encore téléchargeables en fichier `.json`.

---

## 9. Feuille de Route Production (P0 / P1 / P2) & Critères QA

| Priorité | Action | Critère d'acceptation |
| :--- | :--- | :--- |
| **P0** | ~~Brancher `portal-bridge.mjs` (`mountPortalReturnButton` + event benchmarks)~~ | **FAIT (`#22`)** — `reportedBenchKinds` (`Set` par type/onglet) |
| **P1** | Ajouter un bouton `Export Receipt JSON` sur Kulisch / Freivalds / Mahler | Fichier JSON compatible vérificateur externe SHA-256 |
| **P2** | Ajouter un 4e onglet inspectant `xl/vaektor_se3_batch.facts.json` (reçu réel XL v2.0.0) | Vérification visuelle des `@prop` et `@no_alloc` / `@no_io` |

**Budget `< 5 MiB`** : HTML autonome `33 675 B` (~33 Ko) — **conforme**.
