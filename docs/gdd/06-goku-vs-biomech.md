# GDD 06 — Son Goku SSJ4 vs Bio-Mech Colossus (`96-Joint SE(3) Boss`)

> **Aile Gold Saucer** : Colisée & Combats (`arena`) · **ID Catalogue** : `goku-vs-biomech` · **Badge** : `Boss Arena`

---

## 1. Fiche d'identité & Pitch

| Attribut | Valeur vérifiée dans le dépôt |
| :--- | :--- |
| **Titre** | `Son Goku SSJ4 vs Bio-Mech Colossus — VÆKTOR SE(3) Boss Battle` |
| **Statut actuel** | Playable / Cinématique-combat interactive temps réel (scrubbing `t ∈ [0, 16 s]`, caméras multiples, ralenti `0.35×`, audio JP + OST) |
| **Stack technique** | Three.js (vendor) + `EffectComposer` (`UnrealBloomPass`, `OutputPass`) + `docs/vaektor.wasm` (11 054 B, 0 import) + `goku-ss4-mesh.mjs` + `goku-ss4-audio.mjs` + `goku-battle-city.mjs` |
| **URL relative (`docs/`)** | [`goku-vs-biomech.html`](../goku-vs-biomech.html) |
| **Modules sources** | `docs/goku-vs-biomech.html` (`14 687 B`), `docs/goku-vs-biomech.mjs` (`63 450 B`), `docs/goku-battle-city.mjs` (`70 731 B`), `docs/goku-ss4-mesh.mjs` (`64 677 B`), `docs/goku-ss4-audio.mjs` (`38 824 B`) |
| **Public cible** | Fans d'anime/boss battles 3D, ingénieurs cinématique `SE(3)` / crowds / destruction déterministe |
| **Mots-clés** | `boss`, `combat`, `se3`, `arena` |

**Pitch** : Affrontement spectaculaire en boucle déterministe de **`16.0 s`** opposant **Son Goku SSJ4** (31 os `SE(3)` + IK analytique) à un **Colosse Bio-Mécanique à 6 tentacules × 16 joints (96 joints `SE(3)` FABRIK)** au cœur d'une métropole Tokyo/West-City pluvieuse et destructible (`528` slots `SE(3)` supplémentaires : débris, véhicules, passants, gouttes et props).

---

## 2. Piliers de design & Boucle de gameplay

### Piliers
1. **Un seul buffer WASM géant (`655 SE(3)/frame`)** : `31` os Goku + `96` joints Bio-Mech + `528` éléments de ville (`chunks: 224`, `vehicles: 48`, `citizens: 96`, `droplets: 96`, `props: 64`) dans `vk.createBatch(1024)`.
2. **Déterminisme total sur `[0, 16 s]`** : le scrubbing temporel (`?t=` ou slider `#scrubber`) reconstruit exactement la même scène, les mêmes dégâts urbains et la même domination de clash.
3. **Direction caméra FighterZ** : barre de domination dynamique *Goku vs Boss*, `6` préréglages caméra et piste audio neuronale japonaise + OST métal symphonique.

### Timeline / Phases vérifiées (`goku-vs-biomech.mjs`)

```mermaid
flowchart LR
  P1["Phase 1 (0.0–3.2 s)\nStandoff & S² Lock-On\n(1 024 poses, 0 miss)"] --> P2["Phase 2 (3.2–7.0 s)\nSE(3) Melee Blitz & Parries\n(Charge hanche 5.5–6.4 s)"]
  P2 --> P3["Phase 3 (7.0–12.4 s)\n×10 Kamehameha vs Emerald Beam\n(Clash oscillant)"]
  P3 --> P4["Phase 4 (12.4–16.0 s)\nOverdrive Breakthrough\n& Shatter urbain"]
  P4 --> P1
```

---

## 3. Contrôles & Ergonomie

| Action | Contrôle exact (`goku-vs-biomech.html`) | URL Param |
| :--- | :--- | :--- |
| **Caméras (`camButtons`)** | `auto`, `clash`, `face`, `melee`, `goku`, `boss` + `OrbitControls` libre (`minDistance: 0.65`, `maxDistance: 30`) | `?cam=` |
| **Lecture / Pause / Ralenti / Replay** | `btnPlay` (`Pause`), `btnSlow` (`0.35×`), `btnRestart` (`Replay`), slider `scrubber` | `?paused=`, `?t=` |
| **Audio** | `btnSound` (`Sound Off`), `btnOst` (`OST On`), vumètre `#audioMeter` | — |
| **HUD / Télémétrie** | `btnHudToggle`, `btnInfo` (`ⓘ`) | `?hud=0` |

*Mobile* : FOV adaptatif (`adaptiveFovDeg(44, aspect)`, plafonné à `72°` en portrait) et DPR plafonné à `1.5` sur `pointer: coarse` (`2` sur desktop).

---

## 4. Systèmes, Économie & Contenu

- **Télémétrie temps réel** : `telWasm` (`11 054 B · 0 IMP`), `telJoints`, `telDestr`, `telS2`, `telBatch` ; barres `barGoku`, `barBoss`, `barSpark`.
- **Métropole destructible (`CITY_COUNTS` dans `goku-battle-city.mjs`)** : `224` blocs destructibles, `48` véhicules, `96` citoyens, `96` gouttes de pluie, `64` props (`CITY_TOTAL_SLOTS = 528`), plus `SPARK_COUNT = 180` étincelles.
- **Texture route procédurale** : `1024×1024` asphalte humide avec fissures, passages piétons érodés et plaques d'égout — zéro CDN.
- **Économie interne** : aucune ; rapporte `90 GP` (`rewardGp`) au portail Gold Saucer.

---

## 5. Direction Artistique, Shaders & Audio

- **DA** : Nuit pluvieuse néon Tokyo — fog exponentiel `0x090c16` (`0.014`), HDR PMREM procédural (sodium chaud `#ffb86b`, ciel `#3b5998`, cyan `#4fd1ff`, écarlate `#ff2855`, émeraude `#00e599`).
- **Éclairage dynamique** : `gokuLight` (`0xff2d55`), `bossLight` (`0x00e599`), `clashLight` (`0xfff0c4`) + `UnrealBloomPass(0.24, 0.30, 0.94)` et tone mapping `ACESFilmic`.
- **Audio (`goku-ss4-audio.mjs`)** : voix JP (`battleIntro`, `battleParry`, `battleOverdrive`, `chargeCrimson`, `blast`) + OST `ost-ssj4-boss-battle.mp3`.

---

## 6. Intégration Technique VÆKTOR

- **`docs/vaektor.wasm` (11 054 B)** : `655` transformations `SE(3)` batchées (`expBatch`), `31` os Goku, `96` joints tentacules FABRIK, `528` slots métropole.
- **Tracker `S²` (`1 024` poses)** : verrouillage géodésique annoncé `0 misses` dans le commentaire/télémétrie de scène.
- **Opportunités** : export replay `VKP1`, signature du duel via `createComputeReceipt`, migration future vers mode jouable actif.

---

## 7. Intégration Portail Gold Saucer

| Paramètre Portail | Valeur |
| :--- | :--- |
| **ID / Aile** | `goku-vs-biomech` · `arena` (`featured: true`) |
| **Récompense (`rewardGp`)** | `90 GP` (boss : `54 GP` / victoire : `45 GP`) |
| **Hook `portal.emit` live (`#22`)** | Pilule `← Arcade` (`bottom-left`, relevée au-dessus de `.dock` : `68px` desktop, `88px` portrait, `52px` paysage). Émet `boss_defeated` (`won: true, bossDefeated: true`) en fin de boucle `16 s`, gardé par `clashRunReported` (réinitialisé uniquement sur `btnRestart` manuel ; ignoré si `?t=`). |
| **Quêtes croisées** | `first_token`, `wing_explorer` (`arena`), `catalog_tourist`, `arena_champion`, `boss_slayer` |

---

## 8. État Actuel, Dettes Techniques & Limites Honnêtes

> [!NOTE]
> **Limite honnête** : malgré son classement dans l'aile `arena`, `goku-vs-biomech.html` est aujourd'hui une **bataille cinématique interactive déterministe** (caméras, ralenti, scrubber) et **non** un jeu de combat libre avec PV/combos pilotés par le joueur.

- ~~`portal-bridge.mjs` n'est pas encore branché dans `goku-vs-biomech.html`.~~ → **FAIT (`#22`)**.
- Scène lourde (655 `SE(3)` + textures procédurales `1024×1024`) pouvant descendre sous 60 FPS sur GPU mobiles anciens.

---

## 9. Feuille de Route Production (P0 / P1 / P2) & Critères QA

| Priorité | Action | Critère d'acceptation |
| :--- | :--- | :--- |
| **P0** | ~~Brancher `portal-bridge.mjs` (`← Arcade`, événement fin de boucle 16 s)~~ | **FAIT (`#22`)** — `clashRunReported` anti-spam + respect `?hud=0` |
| **P1** | Ajouter un mini-jeu QTE de **clash de faisceaux** (Phase 3) pour rendre la victoire interactive | Déclenche `win` + `boss_defeated` réels vers le Portail |
| **P2** | Export `VKP1` des 96 joints Bio-Mech + profil qualité basse (`CITY_COUNTS` ÷ 2 sur mobile) | ≥ 30 FPS stables à `390×844` |

**Budget `< 5 MiB`** : HTML `14 687 B`, `goku-vs-biomech.mjs` `63 450 B`, `goku-battle-city.mjs` `70 731 B` — **conforme**.
