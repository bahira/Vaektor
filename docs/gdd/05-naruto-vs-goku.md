# GDD 05 — Naruto vs Son Goku (`VÆKTOR Clash`)

> **Aile Gold Saucer** : Colisée & Combats (`arena`) · **ID Catalogue** : `naruto-vs-goku` · **Badge** : `Versus Clash`

---

## 1. Fiche d'identité & Pitch

| Attribut | Valeur vérifiée dans le dépôt |
| :--- | :--- |
| **Titre** | `NARUTO VS SON GOKU — VÆKTOR CLASH (SE(3) WASM + SSS)` |
| **Statut actuel** | Playable (WebGL2/Three.js + simulation 60 FPS découplée + audio JP + tactile/manette) |
| **Stack technique** | Three.js (local vendor) + Post-FX `EffectComposer` (`UnrealBloomPass`, `ShaderPass` chromatique/vignette, `OutputPass`) + `docs/vaektor.wasm` (11 054 B, 0 import) + Web Audio API |
| **URL relative (`docs/`)** | [`naruto-vs-goku.html`](../naruto-vs-goku.html) |
| **Modules sources** | `docs/naruto-vs-goku/` (`ai.mjs`, `app.mjs`, `audio.mjs`, `fighter.mjs`, `fighter-view.mjs`, `fx.mjs`, `input.mjs`, `moves.mjs`, `poses.mjs`, `rig.mjs`, `se3.mjs`, `sim.mjs`, `stage3d.mjs`, `types.mjs`, `view.mjs`) |
| **Assets associés** | `docs/assets/nvg-arena.jpg`, `nvg-naruto.webp`, `nvg-goku.webp`, `nvg-naruto-rasengan-jp.mp3`, `nvg-naruto-kagebunshin-jp.mp3`, `nvg-naruto-rasenshuriken-jp.mp3`, `nvg-naruto-kurama-jp.mp3`, `kamehameha-charge-jp.mp3`, `kamehameha-blast-jp.mp3`, `goku-battle-overdrive-jp.mp3`, `goku-battle-parry-jp.mp3`, `goku-battle-intro-jp.mp3`, `ost-ssj4-boss-battle.mp3` |
| **Public cible** | Joueurs arcade / versus fighting (solo CPU, local 2 joueurs, entraînement, mode démo) & ingénieurs cinématique `SE(3)` |
| **Mots-clés** | `duel`, `wasm`, `sss`, `arena` |

**Pitch** : Jeu de combat 2.5D à 60 images/seconde opposant **Naruto** (*Leaf Shinobi*) et **Son Goku** (*Earth's Saiyan*) dans un temple au coucher du soleil, où la totalité du squelette articulé est évaluée par algèbre de Lie `SE(3)` via `vaektor.wasm` et la simulation (`sim.mjs`, `fighter.mjs`, `types.mjs`) reste strictement séparée du rendu.

---

## 2. Piliers de design & Boucle de gameplay

### Piliers
1. **Lisibilité Frame-Data à 60 FPS** : pas fixe `DT = 1/60 s`, hitboxes/hurtboxes précises, cancels (`cancelFrom`), armure (`armor`), invulnérabilité (`invuln`), *input buffer* de 9 frames sur les actions clés.
2. **Cinématique `SE(3)` authentique** : interpolation de poses par `blend()` et cinématique directe `solve()` adossée à `exp`/`log`/`screw` de `vaektor.wasm`.
3. **Spectacle shonen sans CDN** : transformations multi-paliers, rayons continus (*Kamehameha*), invocations (*Shadow Clone*, *Rasenshuriken*), effets *bloom*/aberration chromatique et voix JP avec *audio ducking*.

### Core Loop

```mermaid
flowchart LR
  M["Menu / Choix du mode\n(cpu, versus, training, demo)"] --> I["Intro & Round\n(1000 PV, stage ±9.2)"]
  I --> N["Neutral & Déplacements\n(Walk, Jump, Double-tap Dash, Charge Ki)"]
  N --> A["Échanges Frame-Data\n(L1→L2→L3→H / Sp1 / Sp2 / Guard)"]
  A --> T["Montée de Ki\n(Transformations & Ultimes)"]
  T --> K{"PV = 0 ?"}
  K -- Non --> N
  K -- Oui --> W["Écran Résultat\n(REMATCH / MENU + GP Portail)"]
```

### Règles exactes vérifiées (`fighter.mjs` & `moves.mjs`)
- **Constantes physiques** : `G = 26`, `DT = 1/60`, `JUMP_V = 10.5`, `JUMP_X = 4.4`, `WALK_F = 4.0`, `WALK_B = 3.0`, `STAGE = 9.2`, `MAX_HP = 1000`.
- **Buffer de commandes** : `BUF = ['light', 'heavy', 'sp1', 'sp2', 'ult', 'transform']`, durée max `9` frames (`bufAge > 9`).
- **Dash** : `ShiftLeft` / double-tap gauche/droite (fenêtre `< 15` frames), vitesse avant `11.5`, arrière `-9.5`, durée `16` frames (cancelable après la frame `9`).
- **Formes & Ki** : `charge` augmente le Ki de `+0.5/frame` (max `100`). Activer une forme confère `speedMul = 1.18` et `dmgMul = 1 + 0.15 * form`, mais consomme `0.06 Ki/frame` jusqu'à retour en base (`ki <= 0`).
- **États d'entité** : `intro`, `win`, `ko`, `koDown`, `idle`, `walk`, `crouch`, `land`, `jump`, `attack`, `dash`, `block`, `hit`, `launch`, `down`, `getup` (`invuln = 34` frames), `charge`, `transform`.

---

## 3. Contrôles & Ergonomie

| Action | J1 Clavier (`MAP1`) | J2 Clavier (`MAP2`) | Manette (`PAD`) | Mobile / Tactile |
| :--- | :--- | :--- | :--- | :--- |
| **Déplacement / Saut / Garde basse** | `A` / `D` / `W` / `S` | Flèches directionnelles | Croix (`12–15`), Stick G (`±0.45 / ±0.55`), `A`/`0` saut | Contrôles tactiles (`setTouch`, `pulse = 5` frames) |
| **Light (`L1/L2/L3`, `cL`, `airL`)** | `J` | `Numpad1` / `Digit1` | Bouton `2` | Bouton tactile `light` |
| **Heavy (`H`, `cH`, `airH`)** | `K` | `Numpad2` / `Digit2` | Bouton `3` | Bouton tactile `heavy` |
| **Spécial 1 (`sp1`)** | `U` | `Numpad4` / `Digit4` | Bouton `1` | Bouton tactile `sp1` |
| **Spécial 2 (`sp2`)** | `I` | `Numpad5` / `Digit5` | Bouton `5` | Bouton tactile `sp2` |
| **Ultime (`ult`)** | `O` | `Numpad6` / `Digit6` | Bouton `7` | Bouton tactile `ult` |
| **Garde (`block`)** | `L` (ou reculer face à menace) | `Numpad3` / `Digit3` | Bouton `4` | Bouton tactile `block` |
| **Dash** | `ShiftLeft` ou double-tap | `Numpad0` / `Digit0` ou double-tap | Bouton `10` | Bouton tactile `dash` |
| **Charge Ki** | `Y` | `Numpad7` / `Digit7` | Bouton `6` | Bouton tactile `charge` |
| **Transformation** | `T` | `Numpad9` / `Digit9` | Bouton `11` | Bouton tactile `transform` |
| **Qualité / Pause** | Boutons `SSS`, `Pause`, `Resume`, `Restart`, `Main Menu` | — | — | Boutons UI adaptés |

*Ergonomie mobile* : détection `isMobileDevice()` dans `stage3d.mjs` (`Mobi|Android|iPhone|iPad|iPod` ou `innerWidth <= 820`) et mise en mémoire tampon tactile de 5 frames pour compenser l'absence de retour haptique physique.

---

## 4. Systèmes, Économie & Contenu

### Modes de jeu (`data-mode` dans `naruto-vs-goku.html`)
`cpu` (solo contre IA `ai.mjs`), `versus` (local 2 joueurs), `training` (entraînement), `demo` (combat IA vs IA).

### Roster & Frame-Data (`moves.mjs`)

| Combattant | Titre | Formes (`maxForm`) | Bonus de forme | Couleurs aura |
| :--- | :--- | :--- | :--- | :--- |
| **Naruto** (`naruto`) | Leaf Shinobi | `Base` → `Kurama Chakra Mode` (`1`) | `speed ×1.18`, `dmg ×1.15` | `#f97316` / `#ff4500` |
| **Son Goku** (`goku`) | Earth's Saiyan | `Base` → `Super Saiyan` → `Super Saiyan Blue` (`2`) | `speed ×1.18`, `dmg ×1.15 / ×1.30` | `#fde047` / `#38bdf8` |

#### Normaux communs (`d = 0` Naruto, `d = +5` Goku)

| Coup | Nom | Frames totales | Cancel à | Hit (de–à) | Dégâts | Effet / Chain |
| :--- | :--- | ---: | ---: | :---: | ---: | :--- |
| `L1` | Jab | 18 | 8 | 5–7 | `40 + d` | `L2`, `H`, `sp1`, `sp2` |
| `L2` | Hook | 22 | 9 | 6–8 | `50 + d` | `L3`, `H`, `sp1`, `sp2` |
| `L3` | Launcher / Roundhouse (Goku) | 30 / 31 | 13 | 8–11 / 9–12 | `70` / `75` | `lift = 9.5` (Naruto) / `kb = 8` (Goku) |
| `cL` | Low Kick | 20 | 9 | 5–7 | `40 + d` | Type `low`, chain `cH`, `sp1`, `sp2` |
| `cH` | Rising Upper | 30 | 12 | 7–10 | `80 + d` | `lift = 11`, chain `sp1` |
| `airL` | Jump Kick | 40 | — | 4–16 | `50 + d` | Type `high` |
| `airH` | Dive Kick | 60 | — | 5–40 | `80 + d` | `kb = 3`, `lift = 3.5` |

#### Coups spéciaux & Ultimes

| Combattant | ID | Nom | Total | Coût Ki | Propriétés exactes |
| :--- | :--- | :--- | ---: | ---: | :--- |
| **Naruto** | `H` | Thrust Kick | 34 | 0 | 95 dmg, `kb = 8`, `lift = 4.5` |
| **Naruto** | `sp1` | RASENGAN | 52 | 0 | `armor [4,20]`, 3×30 dmg + finisher 90 dmg |
| **Naruto** | `sp2` | SHADOW CLONE STRIKE | 30 | 25 | Invoque `clone` à frame 14 |
| **Naruto** | `ult` | RASENSHURIKEN | 70 | — | `super`, `invuln [0,46]`, invoque `shuriken` à frame 34 |
| **Goku** | `H` | Axe Smash | 36 | 0 | 105 dmg, `lift = 6.5` |
| **Goku** | `sp1` | KAMEHAMEHA | 58 | 0 | Chargeable (`holdAt: 18`, `holdMax: 36`), rayon `w=40`, 4×30 dmg, `chip=4` |
| **Goku** | `sp2` | INSTANT TRANSMISSION | 42 | 25 | `teleport: 7`, `invuln [0,11]`, 100 dmg |
| **Goku** | `ult` | SUPER KAMEHAMEHA | 100 | — | `super`, `invuln [0,88]`, rayon `w=40`, 4×48 dmg, `chip=8` |

---

## 5. Direction Artistique, Shaders & Audio

- **Arène Temple au coucher du soleil (`stage3d.mjs`)** : `FOV = 38`, texture procédurale de dallage 512×512 avec normales tangentes Sobel, joints dorés, flaques de rugosité réfléchissantes, rayons divins volumétriques, bannières carmin rétroéclairées (SSS), porte Torii, braseros et décals de brûlure.
- **Post-FX** : `UnrealBloomPass` + `FinalShader` (aberration chromatique radiale `uAberr: 0.008`, vignettage `uVig: 0.92`, saturation `1.16`, flash d'impact `uFlash`, bruit anti-banding `1/255`).
- **Audio (`audio.mjs`)** : `AudioSys` aligné sur `../engine/audio-mixer.mjs` (`createAudioMixer`, `lang: 'ja'`, `duckRatio: 0.44`, `resolveUnlistedUrls: false`), `DynamicsCompressor`, volume maître `0.72`, `sfxGain: 0.85`, `voiceGain: 1.05`, `musicGain: 0.36`. Suspension/reprise propre (`hush()` / `_tryResume()`) liée à `visibilitychange`, `blur`, `pagehide` et `focus` (`#22`).

---

## 6. Intégration Technique VÆKTOR

| Couche VÆKTOR | Usage actuel réel | Opportunité d'upgrade |
| :--- | :--- | :--- |
| **`docs/vaektor.wasm` (11 054 B, 0 import)** | Chargé via `docs/naruto-vs-goku/se3.mjs` (`exp`, `log`, `compose`, `invert`, `screw`, `aim`, `euler`). | Partager le wrapper unifié `engine/se3-ops.mjs` pour éviter la duplication `se3.mjs`. |
| **`VKP1` (`pose-codec.mjs` / `trajectory-diff.mjs`)** | Non branché. | Enregistrer et compresser les replays de combat (frame `poseNow` de `NJ` articulations) en `VKP1` seekable. |
| **`engine/hitboxes.mjs`** | Hitboxes AABB 2D custom dans `sim.mjs`. | Migrer vers les tests capsule/OBB pour un mode 3D caméra libre. |
| **`XL v2.0.0` (`xl/vaektor_se3_batch.xl`)** | Non utilisé côté browser. | Potentiel kernel batch pour simulations de tournoi IA headless. |
| **`receipts` (`exact-numerics.mjs`)** | Non intégré. | Signer les résultats de match / score combo via `createComputeReceipt` avant émission Portail. |

---

## 7. Intégration Portail Gold Saucer

| Paramètre Portail (`engine/portal-bridge.mjs`) | Valeur |
| :--- | :--- |
| **ID / Aile** | `naruto-vs-goku` · `arena` |
| **Récompense de base (`rewardGp`)** | `90 GP` (victoire : `45 GP`, boss N/A, play : `5 GP`) |
| **Quêtes croisées alimentées** | `first_token` (1 play), `wing_explorer` (`arena`), `catalog_tourist`, `arena_champion` (3 victoires `arena`), `style_ascendant` (Rang `S` global) |
| **Rang `D → SSS`** | Contribution via victoire (`+18`), lancement (`+4`), découverte jeu (`+4`) et score combo/PV restants. |
| **Bouton retour / `portal.emit` (`#22` — LIVE)** | Pilule `← Arcade` (`bottom-left`, remonte à `top:8px; left:104px` sous `body.in-touch-fight` pour éviter `#touchStick`/`back-fab`). Émet `boss_defeated` (victoire CPU), `win` (versus), ou `complete` ; garde `matchReported` réinitialisée dans `startMatch()` (mode `demo` exclu). |

---

## 8. État Actuel, Dettes Techniques & Limites Honnêtes

- **Simulation saine & découplée** : `types.mjs`, `fighter.mjs`, `moves.mjs`, `sim.mjs` sont déjà exploitables sans DOM.
- **Dettes techniques** :
  - `docs/naruto-vs-goku/se3.mjs` duplique des fonctions déjà disponibles dans `engine/se3-ops.mjs`.
  - Intégration `portal-bridge.mjs` + hush audio `blur`/`pagehide` : **résolue (`#22`)**.
  - Pas de rollback netcode : le mode `versus` est exclusivement local (clavier partagé ou 2 manettes).
  - Pas de replay `VKP1` ni de mode best-of-3 configurable depuis le HUD.
  - Les assets audio JP partagent plusieurs fichiers `kamehameha-*` et `ost-ssj4-boss-battle.mp3` avec `goku-ss4` / `goku-vs-biomech` (bon pour le budget `< 5 MiB`, mais crée un couplage de nommage).

---

## 9. Feuille de Route Production (P0 / P1 / P2) & Critères QA

| Priorité | Action | Critère d'acceptation |
| :--- | :--- | :--- |
| **P0** | ~~Brancher `portal-bridge.mjs` + aligner audio `blur`/`pagehide`~~ | **FAIT (`#22`)** — hooks + dedup `matchReported` + mock hush test PASS |
| **P0** | Unifier le bouton mute/audio et vérifier l'ergonomie tactile portrait/paysage | 0 débordement horizontal à `390×844` et `844×390`, audio suspendu au `blur` |
| **P1** | Ajouter replay de round compressé en `VKP1` (`encodeSeekableVKP1`) | Export/relecture instantanée de la dernière fin de combat |
| **P1** | Ajouter Best-of-3 + sélecteur de difficulté IA (`ai.mjs`) | 3 paliers IA mesurés par simulation headless (`node`) |
| **P2** | Mutualiser `se3.mjs` avec `engine/se3-ops.mjs` + tests de frame-data automatisés | `0` désync de hitbox/hurtbox, 60 FPS stables sur mobile milieu de gamme |

**Budget `< 5 MiB`** : HTML `22 167 B` (~22 Ko), modules JS légers, **aucun fichier individuel ne dépasse 5 MiB** (respecté).
