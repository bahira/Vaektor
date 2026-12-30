# VÆKTOR Arcade — Index Maître des Game Design Documents (GDD)

> **11 GDD de production** (Portail Maître Gold Saucer + 10 attractions originales publiées dans `docs/`) intégralement ancrés dans les fichiers sources réels du dépôt, les tests automatisés et les rapports QA vérifiés.  
> **Règles globales** : zéro CDN externe · `< 5 MiB` par fichier dans `docs/` · aucun contenu adulte (*Slutbound* et ses assets exclus du catalogue public) · reçu d'intégrité SHA-256 côté portail (`vaektor_arcade_save`) et côté compilateur **XL v2.0.0** (`xl/vaektor_se3_batch.facts.json`).

---

## 1. Table Maître des 11 GDD

| # | Document GDD | ID Catalogue | Aile | Statut actuel | Public cible | Stack moteur | Portail GP / Hook |
| :-: | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **00** | [00-portal-gold-saucer.md](00-portal-gold-saucer.md) | `arcade` | Hub central | **Playable & vérifié** | Tous publics / QA | HTML/CSS/ESM natif + `portal-bridge` + `audio-mixer` + `vkp1-codec` | **10/10 vignettes PNG**, GP, `D→SSS`, 8 quêtes, SHA-256 |
| **02** | [02-neon-coven.md](02-neon-coven.md) | `neon-coven` | `tavern` (`featured`) | **Playable (dé-monolithisé)** | Auto-battler / deckbuilder | HTML/CSS/JS + Canvas + `Soundscape` + PeerJS intégré | `100 GP` (**hook + dedup + blur hush `#24`**) |
| **03** | [03-ashen-veil.md](03-ashen-veil.md) | `ashen-veil` | `arena` (`featured`) | **Production-Ready (UI 3 écrans + PvP RFC 6455 + VKP1 4v4 + PWA)** | Arène tactique / 1v1 / 2v2 / 4v4 / manette | ESM pur (`sim.mjs`, 9 WebP) + `vkp1-4v4` + `audio-mixer` + Node `/ws` | `100 GP` (**hooks corrigés + badges unifiés + `9/9` tests**) |
| **04** | [04-amber-vigil.md](04-amber-vigil.md) | `amber-vigil` | `tavern` (`featured`) | **Playable (propre, 4 langues)** | Roguelite narratif / casual | Canvas 2D + 11 modules JS + Audio MP3 ducking | `100 GP` (**hook Room 6 `boss_slayer` `#24`**) |
| **08** | [08-raw-webgl2-arena.md](08-raw-webgl2-arena.md) | `raw-webgl2-arena` | `lab` | **Benchmark interactif** | Ingénieurs WebGL2 / WASM | Raw WebGL2 (`vaektor-gl2.mjs`) + **XL v2.1.0 SIMD128** + Three.js *lazy* | `60 GP` (**hook bench/toggle live `#22`**) |
| **09** | [09-orbital-docking.md](09-orbital-docking.md) | `orbital-docking` | `lab` | **Simulateur interactif** | Ingénieurs GNC / `SE(3)` | Raw WebGL2 + `vaektor.wasm` (`J⁻¹`, `S³`, `VKP1`) | `60 GP` (**hook docking lock live `#22`**) |
| **10** | [10-biomech-ik-s2.md](10-biomech-ik-s2.md) | `biomech-ik-s2` | `lab` | **Démonstrateur interactif** | Robotique / recherche `S²` | Raw WebGL2 + `vaektor.wasm` (`96J` + `XPv4-ADAPTIVE`) | `60 GP` (**hook + fix IDs live `#22`**) |
| **11** | [11-vaektor-engine-lab.md](11-vaektor-engine-lab.md) | `vaektor-engine-lab` | `lab` | **Vitrine 10 sous-systèmes** | Architectes moteur | Raw WebGL2 depth + 6 modules `engine/*` + WASM | `60 GP` (**hook subsystem live `#22`**) |
| **12** | [12-se3-mitm-jewels-lab.md](12-se3-mitm-jewels-lab.md) | `se3-mitm-demo` | `lab` | **Labo interactif exact** | Algèbre numérique / audit | Canvas 2D + `se3-mitm`, `exact-numerics`, `valuation-filter` | `60 GP` (**hook 5 benchmarks live `#22`**) |
| **13** | [13-helios-showcase.md](13-helios-showcase.md) | `helios-showcase` | `lab` (`featured`) | **Showcase photoréaliste (4 passes)** | Architectes moteur / démos GPU | Raw WebGL2 sur mesure (`0`-Three.js) + `vaektor.wasm` + **XL v2.1.0 SIMD128** (`8 192` 0-copy) + `6` modules `engine/*` | `80 GP` (**hooks `play` + `complete` via `.hud-back` `ARCADE`**) |
| **14** | [14-aether-drift.md](14-aether-drift.md) | `aether-drift` | `arena` (`featured`) | **Playable (1er jeu 3D `0`-Three.js)** | Joueurs arcade / ingénieurs `SE(3)` | Raw WebGL2 HDR (`0`-Three.js) + `vaektor.wasm` + **XL v2.1.0 SIMD128** (`2 048` 0-copy) + `VKP1` + `SHA-256` | `100 GP` (**hooks `play` + `boss_defeated` `AEGIS-ZERO`**) |

---

## 2. Matrice d'Intégration Technique VÆKTOR & XL v2.0.0 / v2.1.0

| Jeu / Module | `vaektor.wasm` (`11 054 B`, 0 imp) | `vaektor-gl2.mjs` (Raw WebGL2) | `engine/*` dédiés | `VKP1` | `XL v2.0.0 / v2.1.0` | Reçus SHA-256 |
| :--- | :---: | :---: | :--- | :---: | :---: | :---: |
| **00 · Portail Gold Saucer** | — | — | `portal-bridge`, `audio-mixer`, `vkp1-codec`, `rpg-systems`, `exact-numerics`, `xl-simd` (`17/17` miroirs) | **Codec** | **SIMD128** | **Oui** (`vaektor-arcade-save`) |
| **02 · Neon Coven** | — | — | `portal-bridge` (`blur`/dedup, `audio-mixer` P2) | — | — | via Portail |
| **03 · Ashen Veil** | — (fresnel WASM opt.) | — | `sim.mjs` pur, `portal-bridge`, `audio-mixer`, `protocol`, `vault` (IndexedDB), `i18n` (5×173), serveur RFC 6455 (`server/ashen-veil/`) | **Oui (`AV2.` 4v4 `3,03×` env / `6,07×` bin)** | — | **Oui (Coffre + Reçu Match)** |
| **04 · Amber Vigil** | — | — | `portal-bridge` (`blur`, Room 6 `boss_slayer`, a inspiré `audio-mixer`) | — | — | via Portail |
| **08 · 16K Hyper-Swarm** | **Oui** (`16K/f`) | **Oui** | `portal-bridge`, `xl-simd` | — | **v2.1.0 SIMD128** | via Portail |
| **09 · Orbital Docking** | **Oui** (`J⁻¹`) | **Oui** | `portal-bridge`, `S³` healer intégré | **Oui (live)** | Lien `(B,C,D)` | via Portail |
| **10 · Bio-Mech IK + S²** | **Oui** (`96J`) | **Oui** | `portal-bridge`, `S²` B&B adaptatif | — | — | via Portail |
| **11 · Engine Lab** | **Oui** | **Oui** (depth) | `portal-bridge`, `mesh-ops`, `procedural-textures`, `skeletal-rig`, `hitboxes`, `cloth`, `particles` | — | — | via Portail |
| **12 · SE(3) MITM Lab** | — | — | `portal-bridge`, `se3-mitm`, `exact-numerics`, `valuation-filter` | — | P2 viewer | **Oui (3 reçus live + Portail)** |
| **13 · HELIOS-IX Foundry** | **Oui** (`J⁻¹`) | Pipeline dédié (`0`-Three.js) | `portal-bridge`, `camera-director`, `cloth`, `particles`, `se3-mitm`, `exact-numerics`, `hitboxes`, `xl-simd` | P2 | **v2.1.0 SIMD128** (`8 192` 0-copy) | **Oui (`freivaldsPass` + Portail)** |
| **14 · AETHER DRIFT** | **Oui** (`exp`/`log`) | Pipeline HDR dédié (`0`-Three.js) | `portal-bridge`, `hitboxes`, `particles`, `rpg-systems` (`D→SSS` + 4 pylônes), `vkp1-codec`, `exact-numerics`, `xl-simd` | **Oui (replay instantané)** | **v2.1.0 SIMD128** (`2 048` 0-copy) | **Oui (Reçu Run + Portail)** |

### Kernels Certifiés XL v2.0.0 & v2.1.0 SIMD128/WGSL (`#9`, `#19`)
- **Compilateur** : `xeno-lang` tag `v2.0.0` (receipt FP64) & `v2.1.0` (`vaektor-xl-simd.wasm` `2 879 B` `0` imports + `vaektor-swarm-f32.wgsl` `@workgroup_size(64)`).
- **Fichiers** : `xl/vaektor_se3_batch.xl` (`5 037 B`) + `xl/vaektor_se3_batch.facts.json` (`13 216 B`) + `xl/vaektor_swarm_f32.xl` + `xl/xeno-lang-v2-propcheck-windows.patch` (`1 814 B`) + `xl/README.md`.
- **Export** : `vaektor_xl_se3_coeffs_f64` (`f64[256]`) vérifié `@no_alloc` + `@no_io` (`pure_exports: 1`).
- **Receipt `xlc.facts.v1`** : `receipt_sha256: 17c555e566a464b7b64c9896a7a6741bad8d7c5e92e53cdcf825f11796992736` (`valid: True`).
- **CI & Suite de tests** : jobs Linux `xl-v2-facts` et `ashen-veil-server` (`node server/ashen-veil/ashen-verifier.mjs` + `node --test engine/ashen-veil.test.mjs`) dans `.github/workflows/ci.yml` (`17/17` miroirs `engine/` == `docs/engine/`, `10` attractions Gold Saucer, `3` ailes, `11` GDD) ; `ashen-verifier.mjs` **`3/3 PASS`** (`2,41–2,47 KiB/s/player` @ 20 Hz, `npm test` `107/107 PASS`).
- **Correctif Windows (`xl/xeno-lang-v2-propcheck-windows.patch`)** : libère `ctypes.CDLL` via `_ctypes.FreeLibrary` avant `TemporaryDirectory.__exit__` ; validé live sur Windows (**`xlc: propcheck PASS (6/6 passed, runs=500, seed=20261228)`, `rc=0`**, SHA-256 `c912ef0a30e61536b19dff4de54f2776bed5f95093482060340ad3fe7c60dc4f`).
- **Hygiène dépôt** : `PACK_JEUX_RECUPERATION_2026-12-27/` ajouté à `.gitignore` (empêche tout commit accidentel d'assets bruts ou exclus).

---

## 3. Vue d'ensemble de l'Économie GP Inter-Jeux

```mermaid
flowchart LR
  AR["Arena (2)\nAshen Veil 100\nAETHER DRIFT 100"] --> GP["Passeport GP\n(vaektor_arcade_save)"]
  TV["Tavern (2)\nNeon Coven 100\nAmber Vigil 100"] --> GP
  LB["Lab (6)\n5 labs × 60 GP + HELIOS-IX 80"] --> GP
  GP --> Q["8 Quêtes Croisées\nTotal : 1 005 GP"]
  GP --> RK["Rang Global D → SSS\n(0 / 18 / 42 / 72 / 110 / 155 / 210)"]
  GP --> SH["Reçu FIPS 180-4\nSHA-256 Anti-altération"]
```

- **Somme des `rewardGp` de référence** (10 titres) : **`780 GP`** (`100×4 + 80 + 60×5`).
- **Somme des 8 quêtes croisées** (`ARCADE_QUESTS`) : **`1 005 GP`** (`first_token` 25, `wing_explorer` 120, `catalog_tourist` 150, `arena_champion` 140, `tavern_tactician` 100, `lab_scientist` 90, `boss_slayer` 180, `style_ascendant` 200).
- **Économies locales préservées** : crédits `¥`/intégrité dans *Neon Coven*, pièces/sceaux dans *Amber Vigil*, sceaux/pactes/insignes dans *Ashen Veil*.

---

## 4. Documents de Référence Connexes
- Portail live : [`docs/arcade.html`](../arcade.html) · Vitrine technique : [`docs/index.html`](../index.html)
- Certification production (`G1–G5`) : [`docs/PRODUCTION_CERTIFICATION.md`](../PRODUCTION_CERTIFICATION.md)
- Limites mesurées & feuille de route moteur : [`docs/CAVEATS_AND_ROADMAP.md`](../CAVEATS_AND_ROADMAP.md)
- Guide du monde *Ashen Veil* : [`docs/games/ashen-veil/Ashen_Veil_Guide_Monde.md`](../games/ashen-veil/Ashen_Veil_Guide_Monde.md)
