# VÆKTOR Arcade — Index Maître des Game Design Documents (GDD)

> **13 GDD de production** (Portail Maître Gold Saucer + 12 attractions publiées dans `docs/`) intégralement ancrés dans les fichiers sources réels du dépôt, les tests automatisés et les rapports QA vérifiés.  
> **Règles globales** : zéro CDN externe · `< 5 MiB` par fichier dans `docs/` · aucun contenu adulte (*Slutbound* et ses assets exclus du catalogue public) · reçu d'intégrité SHA-256 côté portail (`vaektor_arcade_save`) et côté compilateur **XL v2.0.0** (`xl/vaektor_se3_batch.facts.json`).

---

## 1. Table Maître des 13 GDD

| # | Document GDD | ID Catalogue | Aile | Statut actuel | Public cible | Stack moteur | Portail GP / Hook |
| :-: | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **00** | [00-portal-gold-saucer.md](00-portal-gold-saucer.md) | `arcade` | Hub central | **Playable & vérifié** | Tous publics / QA | HTML/CSS/ESM natif + `portal-bridge` + `audio-mixer` + `vkp1-codec` | **12/12 vignettes PNG**, GP, `D→SSS`, 8 quêtes, SHA-256 |
| **01** | [01-secret-of-levier-ia.md](01-secret-of-levier-ia.md) | `secret-of-levier-ia` | `hub` (`featured`) | **Playable (Flagship)** | Joueurs Action-RPG HD-2D | Three.js + PostFX DoF + `vaektor.wasm` + `cloth` + `hitboxes` + `camera-director` | `120 GP` (**hook + 4 bornes 3D live `#26`**) |
| **02** | [02-neon-coven.md](02-neon-coven.md) | `neon-coven` | `tavern` (`featured`) | **Playable (dé-monolithisé)** | Auto-battler / deckbuilder | HTML/CSS/JS + Canvas + `Soundscape` + PeerJS intégré | `100 GP` (**hook + dedup + blur hush `#24`**) |
| **03** | [03-ashen-veil.md](03-ashen-veil.md) | `ashen-veil` | `arena` (`featured`) | **Playable (3 builds + VKP1)** | Arène tactique / 4v4 / manette | Canvas 2D pur + `vkp1-codec` + `MediaRecorder` | `100 GP` (**hooks `arena`/`boss` + VKP1 `#24`**) |
| **04** | [04-amber-vigil.md](04-amber-vigil.md) | `amber-vigil` | `tavern` (`featured`) | **Playable (propre, 4 langues)** | Roguelite narratif / casual | Canvas 2D + 11 modules JS + Audio MP3 ducking | `100 GP` (**hook Room 6 `boss_slayer` `#24`**) |
| **05** | [05-naruto-vs-goku.md](05-naruto-vs-goku.md) | `naruto-vs-goku` | `arena` (`featured`) | **Playable (60 FPS local)** | Versus fighting / shonen | Three.js + PostFX + `vaektor.wasm` + `audio-mixer` | `90 GP` (**hook + blur hush live `#22`**) |
| **06** | [06-goku-vs-biomech.md](06-goku-vs-biomech.md) | `goku-vs-biomech` | `arena` (`featured`) | **Cinématique-combat interactive** | Boss / anime 3D / tech | Three.js + `vaektor.wasm` (`655 SE(3)/frame`) + voix JP | `90 GP` (**hook 16s loop live `#22`**) |
| **07** | [07-goku-ss4.md](07-goku-ss4.md) | `goku-ss4` | `arena` | **Showcase VFX interactif** | VFX / Dragon Ball GT / 3D | Three.js + `vaektor.wasm` + `goku_ss4.glb` | `75 GP` (**hook climax live `#22`**) |
| **08** | [08-raw-webgl2-arena.md](08-raw-webgl2-arena.md) | `raw-webgl2-arena` | `lab` | **Benchmark interactif** | Ingénieurs WebGL2 / WASM | Raw WebGL2 (`vaektor-gl2.mjs`) + Three.js *lazy* | `60 GP` (**hook bench/toggle live `#22`**) |
| **09** | [09-orbital-docking.md](09-orbital-docking.md) | `orbital-docking` | `lab` | **Simulateur interactif** | Ingénieurs GNC / `SE(3)` | Raw WebGL2 + `vaektor.wasm` (`J⁻¹`, `S³`, `VKP1`) | `60 GP` (**hook docking lock live `#22`**) |
| **10** | [10-biomech-ik-s2.md](10-biomech-ik-s2.md) | `biomech-ik-s2` | `lab` | **Démonstrateur interactif** | Robotique / recherche `S²` | Raw WebGL2 + `vaektor.wasm` (`96J` + `XPv4-ADAPTIVE`) | `60 GP` (**hook + fix IDs live `#22`**) |
| **11** | [11-vaektor-engine-lab.md](11-vaektor-engine-lab.md) | `vaektor-engine-lab` | `lab` | **Vitrine 10 sous-systèmes** | Architectes moteur | Raw WebGL2 depth + 6 modules `engine/*` + WASM | `60 GP` (**hook subsystem live `#22`**) |
| **12** | [12-se3-mitm-jewels-lab.md](12-se3-mitm-jewels-lab.md) | `se3-mitm-demo` | `lab` | **Labo interactif exact** | Algèbre numérique / audit | Canvas 2D + `se3-mitm`, `exact-numerics`, `valuation-filter` | `60 GP` (**hook 5 benchmarks live `#22`**) |

---

## 2. Matrice d'Intégration Technique VÆKTOR & XL v2.0.0

| Jeu / Module | `vaektor.wasm` (`11 054 B`, 0 imp) | `vaektor-gl2.mjs` (Raw WebGL2) | `engine/*` dédiés | `VKP1` | `XL v2.0.0` | Reçus SHA-256 |
| :--- | :---: | :---: | :--- | :---: | :---: | :---: |
| **00 · Portail Gold Saucer** | — | — | `portal-bridge`, `audio-mixer`, `vkp1-codec`, `rpg-systems`, `exact-numerics` (`16/16` miroirs) | **Codec** | — | **Oui** (`vaektor-arcade-save`) |
| **01 · Secret of Levier-IA** | **Oui** | — | `cloth`, `hitboxes`, `portal-bridge`, `camera-director` (+ 4 bornes 3D) | P1 | — | via Portail |
| **02 · Neon Coven** | — | — | `portal-bridge` (`blur`/dedup, `audio-mixer` P2) | — | — | via Portail |
| **03 · Ashen Veil** | — | — | `portal-bridge`, `vkp1-codec` (`arena_champion`/`boss_slayer`) | **Oui (live `4,87×`)** | — | via Portail |
| **04 · Amber Vigil** | — | — | `portal-bridge` (`blur`, Room 6 `boss_slayer`, a inspiré `audio-mixer`) | — | — | via Portail |
| **05 · Naruto vs Goku** | **Oui** | — | `portal-bridge`, `audio-mixer` (`blur` hush), `se3.mjs` local | P1 | — | via Portail |
| **06 · Goku vs Bio-Mech** | **Oui** (`655/f`) | — | `portal-bridge`, `goku-battle-city`, `goku-ss4-mesh/audio` | P2 | — | via Portail |
| **07 · Goku SSJ4** | **Oui** | — | `portal-bridge`, `goku-ss4-destruction` (`goku_ss4.glb`) | — | — | via Portail |
| **08 · 16K Hyper-Swarm** | **Oui** (`16K/f`) | **Oui** | `portal-bridge` | — | — | via Portail |
| **09 · Orbital Docking** | **Oui** (`J⁻¹`) | **Oui** | `portal-bridge`, `S³` healer intégré | **Oui (live)** | Lien `(B,C,D)` | via Portail |
| **10 · Bio-Mech IK + S²** | **Oui** (`96J`) | **Oui** | `portal-bridge`, `S²` B&B adaptatif | — | — | via Portail |
| **11 · Engine Lab** | **Oui** | **Oui** (depth) | `portal-bridge`, `mesh-ops`, `procedural-textures`, `skeletal-rig`, `hitboxes`, `cloth`, `particles` | — | — | via Portail |
| **12 · SE(3) MITM Lab** | — | — | `portal-bridge`, `se3-mitm`, `exact-numerics`, `valuation-filter` | — | P2 viewer | **Oui (3 reçus live + Portail)** |

### Kernel Certifié XL v2.0.0 & CI (`#9`, `#19`)
- **Compilateur** : `xeno-lang` tag `v2.0.0` (commit `4383739f4d89049dc11a9441af6585091b5c62df`).
- **Fichiers** : `xl/vaektor_se3_batch.xl` (`5 037 B`) + `xl/vaektor_se3_batch.facts.json` (`13 216 B`) + `xl/xeno-lang-v2-propcheck-windows.patch` (`1 814 B`) + `xl/README.md`.
- **Export** : `vaektor_xl_se3_coeffs_f64` (`f64[256]`) vérifié `@no_alloc` + `@no_io` (`pure_exports: 1`).
- **Receipt `xlc.facts.v1`** : `receipt_sha256: 17c555e566a464b7b64c9896a7a6741bad8d7c5e92e53cdcf825f11796992736` (`valid: True`).
- **CI & Suite de tests** : job Linux `xl-v2-facts` ajouté à `.github/workflows/ci.yml` (`yaml.safe_load` OK : `js`, `native`, `wasm`, `native-sanitizers`, `non-node-and-cert`, `browser-wasm`, `xl-v2-facts`) ; `npm test` **`88 pass / 0 fail`** (`16/16` miroirs `engine/` == `docs/engine/`).
- **Correctif Windows (`xl/xeno-lang-v2-propcheck-windows.patch`)** : libère `ctypes.CDLL` via `_ctypes.FreeLibrary` avant `TemporaryDirectory.__exit__` ; validé live sur Windows (**`xlc: propcheck PASS (6/6 passed, runs=500, seed=20261228)`, `rc=0`**, SHA-256 `c912ef0a30e61536b19dff4de54f2776bed5f95093482060340ad3fe7c60dc4f`).
- **Hygiène dépôt** : `PACK_JEUX_RECUPERATION_2026-12-27/` ajouté à `.gitignore` (empêche tout commit accidentel d'assets bruts ou exclus).

---

## 3. Vue d'ensemble de l'Économie GP Inter-Jeux

```mermaid
flowchart LR
  HUB["Hub (1)\nLevier-IA · 120 GP"] --> GP["Passeport GP\n(vaektor_arcade_save)"]
  AR["Arena (4)\nAshen Veil 100 · GvB 90\nNvG 90 · SS4 75"] --> GP
  TV["Tavern (2)\nNeon Coven 100\nAmber Vigil 100"] --> GP
  LB["Lab (5)\n5 labs × 60 GP"] --> GP
  GP --> Q["8 Quêtes Croisées\nTotal : 1 005 GP"]
  GP --> RK["Rang Global D → SSS\n(0 / 18 / 42 / 72 / 110 / 155 / 210)"]
  GP --> SH["Reçu FIPS 180-4\nSHA-256 Anti-altération"]
```

- **Somme des `rewardGp` de référence** (12 titres) : **`975 GP`** (`120 + 90 + 90 + 75 + 100×3 + 60×5`).
- **Somme des 8 quêtes croisées** (`ARCADE_QUESTS`) : **`1 005 GP`** (`first_token` 25, `wing_explorer` 120, `catalog_tourist` 150, `arena_champion` 140, `tavern_tactician` 100, `lab_scientist` 90, `boss_slayer` 180, `style_ascendant` 200).
- **Économies locales préservées** : or/shards/WXP dans *Levier-IA*, crédits `¥`/intégrité dans *Neon Coven*, pièces/sceaux dans *Amber Vigil*, sceaux/pactes/insignes dans *Ashen Veil*.

---

## 4. Documents de Référence Connexes
- Portail live : [`docs/arcade.html`](../arcade.html) · Vitrine technique : [`docs/index.html`](../index.html)
- Certification production (`G1–G5`) : [`docs/PRODUCTION_CERTIFICATION.md`](../PRODUCTION_CERTIFICATION.md)
- Limites mesurées & feuille de route moteur : [`docs/CAVEATS_AND_ROADMAP.md`](../CAVEATS_AND_ROADMAP.md)
- Guide du monde *Ashen Veil* : [`docs/games/ashen-veil/Ashen_Veil_Guide_Monde.md`](../games/ashen-veil/Ashen_Veil_Guide_Monde.md)
