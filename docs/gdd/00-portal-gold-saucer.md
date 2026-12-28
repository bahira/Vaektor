# GDD 00 — Portail Gold Saucer (`VÆKTOR Arcade Hub`)

> **Rôle** : Hub central fédérant les 12 attractions du dépôt public `docs/` · **URL** : [`arcade.html`](../arcade.html) · **Pont technique** : [`docs/index.html`](../index.html)

---

## 1. Fiche d'identité & Pitch

| Attribut | Valeur vérifiée dans le dépôt |
| :--- | :--- |
| **Titre** | `VÆKTOR Arcade / Gold Saucer Hub` |
| **Statut actuel** | Playable & vérifié (`12/12` hooks live, `12/12` vignettes PNG, `16/16` miroirs `engine/` == `docs/engine/`, `npm test` `88 pass / 0 fail`) |
| **Stack technique** | HTML5 + CSS3 natif + ESM zéro dépendance (`docs/arcade.html` `10 861 B`, `docs/arcade.css` `36 770 B`, `docs/arcade.mjs` `41 551 B`) + `docs/engine/portal-bridge.mjs` + `docs/engine/audio-mixer.mjs` + `docs/engine/vkp1-codec.mjs` + `docs/engine/rpg-systems.mjs` + `docs/engine/exact-numerics.mjs` |
| **URL relative (`docs/`)** | [`arcade.html`](../arcade.html) (accessible via le CTA **Gold Saucer Arcade ↗** dans `docs/index.html`) |
| **Clé de sauvegarde** | `PORTAL_STORAGE_KEY = 'vaektor_arcade_save'` (version `1`) |
| **Canal `postMessage`** | `PORTAL_MESSAGE_SOURCE = 'vaektor-portal'` (strictement même origine) |
| **Public cible** | Tous joueurs (desktop & mobile), testeurs QA et évaluateurs techniques de l'écosystème VÆKTOR |

**Pitch** : Inspiré du *Gold Saucer*, le portail **VÆKTOR Arcade** unifie **12 jeux, arènes et laboratoires `SE(3)`** répartis en **4 ailes** autour d'un passeport unique : jetons **GP**, Rang de Style global **`D → SSS`**, **8 quêtes croisées**, tiroir d'export/import JSON et **reçu cryptographique FIPS 180-4 SHA-256** anti-altération — le tout **100% sans CDN**, hors-ligne compatible et sous le budget `< 5 MiB` par fichier.

---

## 2. Architecture du Portail & Core Loop

```mermaid
flowchart TB
  IDX["docs/index.html\n(Labo technique + CTA Gold Saucer)"] --> HUB["docs/arcade.html + arcade.mjs\n(Starfield, Passeport, 4 Ailes, 12 Cartes)"]
  HUB --> BR["portal-bridge.mjs\n(Catalogue, Quêtes, GP, Rang D→SSS, SHA-256)"]
  HUB --> AU["audio-mixer.mjs\n(Ducking, Pool SFX, Fallback Web Audio)"]
  BR --> RPG["rpg-systems.mjs\n(evalStyleRank, createQuestState, applyQuestEvent, claimQuestReward)"]
  BR --> NUM["exact-numerics.mjs\n(createComputeReceipt SHA-256)"]
  HUB -- "Play Full Page\n(?portal=id&return=arcade.html)" --> GAME["Attraction HTML (01..12)"]
  HUB -- "Overlay iframe\n(même origine + postMessage)" --> GAME
  GAME -- "mountPortalReturnButton\n+ postPortalEvent" --> BR
```

### Les 4 Ailes & 12 Attractions (`ARCADE_CATALOG`)
| Aile | Titre FR | Attractions (`id`) | Nb |
| :--- | :--- | :--- | ---: |
| `hub` | Hub & Action-RPG | `secret-of-levier-ia` (`featured`) | 1 |
| `arena` | Colisée & Combats | `goku-vs-biomech` (`featured`), `naruto-vs-goku` (`featured`), `goku-ss4`, `ashen-veil` (`featured`) | 4 |
| `tavern` | Jeux de Plateau & Taverne | `neon-coven` (`featured`), `amber-vigil` (`featured`) | 2 |
| `lab` | Simulateurs & Labo SE(3) | `vaektor-engine-lab`, `raw-webgl2-arena`, `orbital-docking`, `biomech-ik-s2`, `se3-mitm-demo` | 5 |

> [!IMPORTANT]
> **Règle d'hygiène du catalogue public** : toute référence ou ressource adulte issue du pack de récupération (*Slutbound*, `velvet*.webp`, `stage0..1.webp`, `reaction0..2.mp3`) est **formellement exclue** de `ARCADE_CATALOG`, `docs/arcade.*` et `docs/games/**`.

---

## 3. Contrôles, UX Desktop & Mobile

- **Viewport & Safe Areas** : `100dvh`, `viewport-fit=cover`, respect strict des `env(safe-area-inset-*)` sur iPhone/encoches.
- **Barre de passeport persistante** : jetons **GP**, badge **Rang `D → SSS`**, compteur **Quêtes complétées**, indicateur **Reçu SHA-256** (`Verified` / `Reset`), bouton **Audio** et lien retour `index.html`.
- **Filtrage & Navigation** : onglets par aile, recherche texte, filtres de statut (joué / vedette).
- **Double mode de lancement par carte** :
  1. **Play Full Page** : construit l'URL via `buildPortalUrl(href, { portal: id, returnUrl: 'arcade.html' })`.
  2. **Play in Arcade Overlay** : modal `<iframe sandbox>` même origine écoutant `window.addEventListener('message', ...)` filtré sur `ev.origin === window.location.origin && msg.source === 'vaektor-portal'`, avec **déduplication par timestamp** d'historique pour éviter tout double comptage GP.
- **Responsive Mobile (`<= 720px`)** : le tiroir **Quêtes** bascule en *bottom-sheet* tactile ; le canvas de fond (*starfield* + astrolabe doré + grille horizon) respecte `prefers-reduced-motion`, `document.hidden` et se met en pause lorsque l'overlay jeu est ouvert.
- **Bouton retour unifié (`mountPortalReturnButton`)** : pilule inline-stylée (`top-left` par défaut, `safe-area-inset`), respecte `?hud=0`, attend `DOMContentLoaded` si `document.body` est absent, retourne `{ destroy, emit }` (no-op propre sous Node.js).

---

## 4. Systèmes Shared : Économie GP, Rang `D→SSS` & Quêtes

### Règles de gain GP & Style (`recordGameEvent`)
| Événement (`type` / flags) | Gain GP | Gain Style Score | Effet quêtes |
| :--- | :--- | ---: | :--- |
| `visit` | `0 GP` | `0` | Aucun (exploration passive) |
| Découverte nouveau jeu / nouvelle aile | — | `+4` jeu / `+6` aile | `game_discovered` / `wing_discovered` |
| `play` / `launch` / `start` | `5 GP` | `+4` | `first_token`, `lab_play` (si `lab`) |
| `complete` / `finish` / `round` | `10 GP` | `+4` | `tavern_clear` (si `tavern`) |
| `win` / `victory` | `max(15, round(rewardGp × 0.5))` | `+18` | `arena_win` (si `arena`), `tavern_clear` (si `tavern`) |
| `bossDefeated` / `boss` | `+20 GP` (si victoire) ou `max(25, round(rewardGp × 0.6))` | `+28` | `boss_defeated` |
| `score` numérique | `min(50, floor(score/100))` (si ni win ni boss) | `min(20, floor(score/50))` | Met à jour `bestScore` / `lastScore` |
| Réclamation de quête (`claimArcadeQuest`) | `+rewardGp` de la quête | `+10` | Ajoute la quête à `claimed` |

*Seuils Rang de Style global (`engine/rpg-systems.mjs` → `evalStyleRank`)* : `D` (`0`), `C` (`18`), `B` (`42`), `A` (`72`), `S` (`110`), `SS` (`155`), `SSS` (`210`).

### Progression Principale (`ARCADE_MAIN_STAGES`, 4 étapes)
1. `arrival` — Lancer n'importe quelle attraction (`totalPlays >= 1`).
2. `explorer` — Visiter 3 ailes distinctes (`visitedWings.length >= 3`).
3. `contender` — Atteindre le Rang `A` (`styleRank.index >= 3`, score `72+`).
4. `sovereign` — Atteindre le Rang `S` et réclamer les primes croisées.

### Les 8 Quêtes Croisées (`ARCADE_QUESTS`)
```mermaid
flowchart LR
  P["first_token\n1 play → 25 GP"] --> T["catalog_tourist\n5 jeux distincts → 150 GP"]
  P --> W["wing_explorer\n4 ailes → 120 GP"]
  P --> A["arena_champion\n3 victoires arena → 140 GP"]
  P --> V["tavern_tactician\n1 clear tavern → 100 GP"]
  P --> L["lab_scientist\n2 sessions lab → 90 GP"]
  A --> B["boss_slayer\n1 boss vaincu → 180 GP"]
  V --> B
  B --> S["style_ascendant\nRang S (110+) → 200 GP"]
```

| ID | Titre | Événement | Objectif | Récompense | Badge |
| :--- | :--- | :--- | ---: | ---: | :--- |
| `first_token` | First Token | `play` | 1 | `25 GP` | `Starter` |
| `wing_explorer` | Grand Tour | `wing_discovered` | 4 | `120 GP` | `Explorer` |
| `catalog_tourist` | Arcade Regular | `game_discovered` | 5 | `150 GP` | `Collector` |
| `arena_champion` | Coliseum Contender | `arena_win` | 3 | `140 GP` | `Arena` |
| `tavern_tactician` | Tavern Tactician | `tavern_clear` | 1 | `100 GP` | `Tavern` |
| `lab_scientist` | Lie Group Fellow | `lab_play` | 2 | `90 GP` | `Lab` |
| `boss_slayer` | Sovereign Breaker | `boss_defeated` | 1 | `180 GP` | `Boss` |
| `style_ascendant` | Style Ascendant | `rank_s` | 1 | `200 GP` | `Rank S` |

**Total quêtes réclamables** : **`1 005 GP`** (hors GP par session/victoire/boss).

---

## 5. Direction Artistique & Audio Unifié (`audio-mixer.mjs`)

- **Palette Gold Saucer** : obsidienne/indigo profond + laiton/or arcade (`#f5d27e`), grain SVG subtil, typographie système (`serif`/`sans`/`mono`, **zéro police externe**).
- **Couvertures** : **`12/12` vignettes PNG réelles** (`docs/assets/demo-*.png`, incl. `demo-neon-coven.png` `964 084 B`, `demo-amber-vigil.png` `888 628 B`, `demo-ashen-veil.png` `841 084 B`, + `docs/goku-ss4-preview.png`), les 3 emblèmes SVG étant conservés uniquement en fallback `error`.
- **Moteur audio `ArcadeAudioMixer` (`engine/audio-mixer.mjs`)** :
  - `SUPPORTED_AUDIO_LANGS = ['en', 'fr', 'ja', 'zh']`, mode voix `auto` / `off` / langue fixe.
  - **Music↔Voice ducking** : `duckRatio = 0.4`, cooldown voix `4 500 ms`.
  - **Pool SFX** plafonné (`sfxPoolLimit = 4`) + `resolveUnlistedUrls: false` (évite toute requête MP3 404 par défaut).
  - **Fallback procédural Web Audio** (`playTone` / `playCue` : `hover`, `click`, `token`, `portal`, `questReady`, `rankUp`, `error`, `fanfare`).

---

## 6. Intégrité Cryptographique, Sécurité & Budget `< 5 MiB`

### Reçus SHA-256 (`verifyArcadeReceipt`)
La sauvegarde signée passe par `createComputeReceipt('vaektor-arcade-save', summary)` (FIPS 180-4 SHA-256 pur JS dans `exact-numerics.mjs`). Le résumé canonique trie les clés de `games`, `sideProgress`, `claimed`, `visitedGames`, `visitedWings`. Si l'utilisateur édite `localStorage` ou importe un JSON altéré, `verifyArcadeReceipt(save).ok === false` et le portail affiche un avertissement (le reçu altéré n'est pas écrasé silencieusement).

### Parité des miroirs & Empreintes SHA-256 vérifiées (`#7`, `#21`)
| Module | SHA-256 (`engine/` === `docs/engine/`) |
| :--- | :--- |
| `portal-bridge.mjs` | `4E50F51E289C919059C7D92E2662F1E3E989C3B555E60B1279D7C51C0BA77143` |
| `audio-mixer.mjs` | `2DD2BB828B58726372E8D34C8A74EE0A3F9BF15F721EC6906ECE4563E1DC3FEB` |
| `vkp1-codec.mjs` | `96EDE73E9A73023FBC80CEAB7B862912FB8EB1FB0A73A85413232004D140616D` |
| `exact-numerics.mjs` | `E142F0FF...0414` |
| `rpg-systems.mjs` | `52767430...3230` |

*Total* : **`16/16` fichiers `engine/*.mjs` miroirs byte-identiques** vers `docs/engine/*.mjs` (vérifié par `engine/game-systems.test.mjs`, `engine/algebraic-jewels.test.mjs`, `engine/portal.test.mjs`). `PACK_JEUX_RECUPERATION_2026-12-27/` est exclu via `.gitignore`.

### Sécurité URL & DOM
- `buildPortalUrl()` rejette strictement `javascript:`, `data:`, `vbscript:`, `file:`, `//...`, caractères de contrôle, `\` et origines externes (`TypeError`).
- `getReturnUrl()` ne lève jamais d'exception et retombe sur `'arcade.html'`.
- `postPortalEvent()` refuse d'émettre si en mode Node, fenêtre racine, ou origine opaque `'null'`.
- **Zéro handler inline (`onclick=` / `onerror=` / `onload=`)** et constructeurs DOM XSS-safe dans `docs/arcade.mjs`.
- **Budget dépôt public** : **zéro CDN**, **chaque fichier de `docs/` strictement `< 5 MiB`** (GitHub Pages friendly).

---

## 7. Feuille de Route Upgrade (P0 / P1 / P2) & Critères QA

| Priorité | Action | Critère d'acceptation |
| :--- | :--- | :--- |
| **P0** | ~~Brancher `mountPortalReturnButton` + `postPortalEvent` sur les 9 attractions historiques~~ | **FAIT (`#22`, `#26`)** — **`12/12` jeux live** remontent vers `arcade.html` |
| **P0** | Gate complet `@verifier` (`16/16` miroirs, `npm test` `88 pass`, `xl-v2-facts` YAML, `< 5 MiB`, 0 CDN, 0 leak adulte) | Validation finale |
| **P1** | Boutique cosmétique GP côté portail (thèmes d'arcade, bordures de carte, titres de profil) | Dépenses GP signées par `receiptSha256` |
| **P1** | Tableau d'historique visuel des 25 dernières sessions (`save.history`) + import/export QR/lien court | Restaure une sauvegarde valide et rejette tout payload falsifié |
| **P2** | Synchronisation optionnelle multi-onglet via `BroadcastChannel` pour mise à jour live du badge GP | Passeport synchronisé entre onglets sans rechargement |

**Budget `< 5 MiB`** : `arcade.html` `10 861 B`, `arcade.css` `36 770 B`, `arcade.mjs` `41 551 B` — **total portail `< 90 Ko`**.
