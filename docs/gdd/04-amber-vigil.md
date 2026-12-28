# GDD 04 — Amber Vigil (`The Early Bell`)

> **Aile Gold Saucer** : Jeux de Plateau & Taverne (`tavern`) · **ID Catalogue** : `amber-vigil` · **Badge** : `Tavern RPG`

> [!IMPORTANT]
> **Séparation stricte du catalogue public** : Le pack source d'origine contenait un second skin/jeu (*Slutbound*) partageant le même moteur `Arcade.*`. Conformément aux règles de publication du portail public `docs/`, **seul Amber Vigil est intégré** dans `docs/games/amber-vigil/` — tous les assets adultes, fichiers HTML et liens croisés (`Slutbound ↗`) en sont exclus.

---

## 1. Fiche d'identité & Pitch

| Attribut | Valeur vérifiée dans le pack source (`01_Slutbound_Amber_Vigil/`) |
| :--- | :--- |
| **Titre** | `Amber Vigil — The Early Bell` |
| **Statut actuel** | Playable — Architecture modulaire exemplaire (11 fichiers JS courts et propres), intégré dans `docs/games/amber-vigil/` |
| **Stack technique** | HTML/CSS/Canvas 2D pur + JS ES5/ES6 classique (`'use strict'`, zéro bundler, zéro CDN) + `localStorage` + Audio MP3 avec *music↔voice ducking* |
| **URL relative (`docs/`)** | [`games/amber-vigil/Amber-Vigil.html`](../games/amber-vigil/Amber-Vigil.html) |
| **Modules sources (`js/`)** | `config.js` (7 lignes), `locale.js` (102), `oracle.js` (15), `run.js` (19), `battle.js` (23), `audio.js` (13), `scene.js` (30), `reels.js` (10), `store.js` (11), `view.js` (31), `app.js` (66) |
| **Assets Amber Vigil** | `67` fichiers au total (`3,78 MiB`, plus gros : `assets/tavern.mp3` `1 909 428 B` / `1,82 MiB`) : `53` assets utilisés (`forest.webp`, `bridge.webp`, `tower.webp`, `amber0..5.webp`, `token0..5.webp`, `battle.mp3`, `tavern.mp3`, 8 SFX, 28 voix `en/fr/ja/zh`) — *11 fichiers non-Amber + `Slutbound.html` exclus (`velvet0..5.webp`, `stage0..1.webp`, `reaction0..2.mp3`)* |
| **Public cible** | Joueurs de roguelite narratif / auto-battler à rouleaux (sessions courtes desktop & mobile, 4 langues) |
| **Mots-clés** | `narrative`, `tactics`, `multilingual`, `tavern` |

**Pitch** : Jeu hybride **machine à oracle 3×3 + auto-battler de défense de ligne** en 6 rencontres, suivant **Sola**, **Ione** et **Vesper** à la recherche de la cloche fêlée (*The Early Bell*). Chaque tirage invoque des alliées, peut être décalé d'un rouleau (*Nudge*) ou fusionné (*Merge*), puis lance une vague rythmée jusqu'aux deux fins narratives au choix.

---

## 2. Piliers de design & Boucle de gameplay

### Piliers
1. **Zéro frustration sur les tirages (`Oracle`)** : ouverture garantie (ligne 1 sur le premier tirage) + **système de pitié** (un tirage sans ligne donne `+2 pièces` et garantit une ligne au tirage suivant).
2. **Micro-tactique avant combat (`Nudge` & `Merge`)** : possibilité de faire pivoter **1 colonne une seule fois** par tirage pour former de nouvelles lignes, et de **fusionner les doublons** pour cumuler leurs rangs.
3. **Expérience multilingue doublée (4 langues)** : interface et voix synchronisées en **`en`, `fr`, `ja`, `zh`** avec *ducking* automatique de la musique pendant la parole.

### Core Loop

```mermaid
flowchart LR
  R["Phase Ready\n(Choisir sceau favorisé Sola/Ione/Vesper)"] --> S["Tirage Oracle 3×3\n(8 lignes : 3H + 3V + 2D, pitié garantie)"]
  S --> D["Phase Deploy\n(Nudge 1 colonne + Merge doublons · auto 4 s / 2.3 s)"]
  D --> B["Phase Battle (auto-battler)\n(5+wave ennemis, boss vagues 3 & 6, Overdrive 100%)"]
  B -- "Défaite (PV=0)" --> L["Retry encounter\n(PV→8, shield→1)"]
  L --> R
  B -- "Victoire (1–5)" --> G["Phase Loot\n(Rose tonic / Gilded tip / Prism case + Tirage bonus 3 pièces)"]
  G --> R
  B -- "Victoire (6)" --> E["Phase Choice\n(Sonner la cloche / Couper la corde)"]
  E --> F["Done + Emit GP Portail"]
```

### Règles exactes vérifiées (`oracle.js`, `run.js`, `battle.js`)
- **Grille Oracle 3×3** : 8 lignes gagnantes `[0,1,2]`, `[3,4,5]`, `[6,7,8]`, `[0,3,6]`, `[1,4,7]`, `[2,5,8]`, `[0,4,8]`, `[2,4,6]`. Si une vedette (`focus`) est sélectionnée, un 4e symbole est tiré et redirigé vers `focus` (probabilité symbolique `2/4 = 50%` pour la vedette).
- **Raretés (`grade`)** : `0` Ordinaire (`51%`), `1` Rare (`30%`), `2` Épique (`14.5%`), `3` Légendaire (`4.5%`, ou garanti sur *Jackpot* 9 symboles identiques). Premier tirage : ligne 1 forcée symbole `1` (Ione) avec grade ≥ `1`.
- **Équipe (`team`, max 6 unités)** : départ `{ k:0 (Sola), rank:1, grade:0 }` et `{ k:2 (Vesper), rank:1, grade:0 }`, `hp = 8`, `gold = 3`, `room = 1`. Si l'équipe est pleine (6), une nouvelle recrue promeut l'alliée de même type au rang le plus bas (`rank++`, `grade = max`).
- **Combat (`battle.js`)** :
  - `count = 5 + wave` ennemis ; **Boss** aux vagues `3` et `6` (`maxHp = 81 + wave * 22`, contre `13 + wave * 3` normal).
  - Vitesses ennemis : normal `78`, rapide (`k=4`) `105`, boss `51`. Une brèche (`x <= 106`) consomme `1` bouclier sinon `1 PV` (`3 PV` pour un boss).
  - **Jauge Overdrive (`charge`)** : départ `30`, `+13/kill`, `+7/s`. À `100%` (maintenu `0.9 s`), déclenche automatiquement **Burst** (`20 + wave * 2` dmg à tous).
  - **Frappe d'équipe (`salvo`)** : 1 utilisation manuelle par combat (`14 + wave * 2` dmg à tous).

---

## 3. Contrôles & Ergonomie

| Action | Desktop | Mobile / Tactile |
| :--- | :--- | :--- |
| **Action principale (`primary`)** | Clic ou `Espace` / `Entrée` | Bouton doré central (`#primary`) |
| **Choisir un butin (`loot`)** | Clic ou touches `1` / `2` / `3` | Cartes tactiles dans `#loot` |
| **Favoriser une héroïne (`focus`)** | Clic sur sa carte dans `#roster` | Tap direct (toggle `aria-pressed`) |
| **Décaler un rouleau (`nudge`)** | Boutons `↑ 1`, `↑ 2`, `↑ 3` (1×/tirage) | Idem |
| **Fusionner (`merge`)** | Bouton `Fusionner les doubles` | Idem |
| **Overdrive / Enchaînement / Vitesse** | `#burst`, `#chain` (`auto`), `#speed` (`×1`/`×2`) | Idem |
| **Pause / Réglages** | `#pause`, `#settings` (`<dialog>`) | Sélecteurs langue/voix/volumes music+FX/mute |

*Accessibilité* : `prefers-reduced-motion: reduce` réduit les animations des rouleaux (`580+230*col ms` → `130 ms`) et supprime le *screen shake* ; `document.hidden` suspend immédiatement musique, voix et simulation.

---

## 4. Systèmes, Économie & Contenu

### Compagnie (`config.js` & `battle.js`)
| ID (`k`) | Héroïne | Dégâts base | Portée | Cadence (`cd`) | Temps vol (`ttl`) | Effet spécial |
| ---: | :--- | ---: | ---: | ---: | ---: | :--- |
| `0` | **Sola** | `10` | `270` | `0.74 s` | `0.17 s` | Ruée mêlée (+55 px à l'anim) |
| `1` | **Ione** | `6` | `465` | `1.12 s` | `0.32 s` | AoE (`±74 px`) + ralentissement `×0.55` pendant `0.83 s` |
| `2` | **Vesper** | `6` | `585` | `0.74 s` | `0.23 s` | Multi-cible (2 cibles si `grade > 1`) |

*Formule dégâts* : `round(base * (1 + 0.38*(rank-1)) * (1 + 0.22*grade) * (1 + damageBonus))`.

### Parcours des 6 Rencontres & 2 Fins (`locale.js`)
| Salle | Décor | Lieu (FR / EN) | Boss |
| ---: | :--- | :--- | :---: |
| 1 | `forest.webp` | Le chemin des frênes (*Ashwood Road*) | — |
| 2 | `forest.webp` | Le gué noyé (*The Flooded Ford*) | — |
| 3 | `bridge.webp` | La passe des Masques (*The Masked Pass*) | **Oui** |
| 4 | `bridge.webp` | La porte de la sonneuse (*Bellkeeper's Gate*) | — |
| 5 | `tower.webp` | Les soixante-dix marches (*Seventy Steps*) | — |
| 6 | `tower.webp` | La cloche fendue (*The Cracked Bell*) | **Oui** |

- **3 Butins post-combat (`loot`)** : `0` **Tonique de rose** (+3 sceaux, +1 bouclier), `1` **Pourboire doré** (+3 pièces, +8% dégâts), `2` **Écrin prismatique** (+1 rang à l'alliée la plus faible, +4% dégâts). + Tirage bonus optionnel (`3 pièces` en phase `loot`).
- **2 Fins (`choice`)** : **Sonner la cloche** (`ringEnd`) ou **Couper la corde** (`cutEnd`).

---

## 5. Direction Artistique, Shaders & Audio

- **Rendu Canvas 2D (`scene.js`)** : repère logique indépendant du viewport (`1000 × 330`), DPR plafonné à `1.75`, `ResizeObserver`, 22 particules ambiantes flottantes, dégradés crépusculaires, halos de rareté (`#71deff`, `#d992ff`, `#ffd172`), flash blanc à l'impact (`brightness(1.6)`).
- **Audio (`audio.js` → inspirant `engine/audio-mixer.mjs`)** : pool de 4 instances par SFX, cooldown voix `4.5 s`, *ducking* musical (`×0.40` à `×0.45`) pendant la voix (`en/fr/ja/zh`), arrêt propre en `hidden` ou `<dialog>` ouvert.
- **Note `CREDITS.txt`** : musique taverne fournie pour le projet ; les réactions vocales CC0 *OpenGameArt* appartiennent uniquement à la variante exclue (`reaction0..2.mp3`).

---

## 6. Intégration Technique VÆKTOR

| Couche | État actuel / Héritage |
| :--- | :--- |
| **`engine/audio-mixer.mjs`** | **Directement inspiré d'Amber Vigil !** La classe `ArcadeAudioMixer` reprend le pool 4 slots, le ducking musique↔voix (`duckRatio: 0.4`), le routage `en/fr/ja/zh`, tout en ajoutant le fallback Web Audio procédural et le `resolveUnlistedUrls: false`. |
| **`SE(3)` / `vaektor.wasm`** | Non requis (auto-battler 2D pur). |
| **`VKP1` / `XL v2.0.0`** | Non applicables actuellement. |
| **`receipts` (`exact-numerics.mjs`)** | Opportunité P1 : comme `Oracle` accepte un `random` injectable déterministe, un run complet peut être re-vérifié par graine et signé via `createComputeReceipt`. |

---

## 7. Intégration Portail Gold Saucer

| Paramètre Portail (`engine/portal-bridge.mjs`) | Valeur |
| :--- | :--- |
| **ID / Aile** | `amber-vigil` · `tavern` (`featured: true`) |
| **Vignette Portail** | `docs/assets/demo-amber-vigil.png` (`888 628 B`, `1280×720`) |
| **Hooks & Audio Focus (`#24`)** | `blur` + `pagehide` hush / `focus` resume (en plus de `visibilitychange`), dedup `_lastEmitKey` & `_lastFinishDraws`, Room 6 & boss vagues `3/6` → **`boss_slayer=1` (`45 GP`)**, fin `finish(k)` → `80 GP` (`bossDefeated: false` pour éviter le double comptage). Vérifié live : `tavern_tactician=1`, `boss_slayer=1`. |
| **Quêtes croisées** | `first_token`, `wing_explorer` (`tavern`), `catalog_tourist`, `tavern_tactician`, `boss_slayer`, `style_ascendant` |
| **`returnPos` & Remplacement header** | Lien `Slutbound ↗` **supprimé** dans `docs/games/amber-vigil/Amber-Vigil.html` et remplacé par `← Arcade` (`mountPortalReturnButton`). |

---

## 8. État Actuel, Dettes Techniques & Limites Honnêtes

- **Architecture modèle** : très facile à tester (`Oracle` pur avec RNG injectable, `Battle` indépendant du viewport).
- **Dettes techniques / Limites** :
  - **1 seule boucle de 6 rencontres** : rejouabilité limitée par l'absence de mode infini (*Endless*) ou de modificateurs de difficulté (*Ascension*).
  - **Sauvegarde `localStorage`** (`reel-theatre.1.amber.*`) locale et non signée.
  - Les voix multilingues (`en/fr/ja/zh` × 7 fichiers = 28 MP3) alourdissent le dossier total même si chaque fichier reste très léger (`< 100 Ko`).
  - **Nettoyage effectif (`#10`)** : `#reactionRow`, le lien `Slutbound ↗` et les branches `velvet`/`reaction` ont été retirés de `docs/games/amber-vigil/` (`Amber-Vigil.html`, `js/config.js`, `js/locale.js`, `js/view.js`, `js/app.js`, `CREDITS.txt`). Le hook `window.__AMBER_PORTAL__?.emit(...)` remonte les fins d'encounter et de run (`gp=20` vérifié en test live Chromium).

---

## 9. Feuille de Route Production (P0 / P1 / P2) & Critères QA

| Priorité | Action | Critère d'acceptation |
| :--- | :--- | :--- |
| **P0** | Vérifier l'absence totale de `Slutbound`, `velvet*.webp`, `stage*.webp`, `reaction*.mp3` dans `docs/games/amber-vigil/` | 0 référence morte, 0 asset orphelin, 0 erreur HTTP 404 |
| **P0** | ~~Brancher `emit('win' | 'boss_defeated' | 'complete')` + audio `blur`~~ | **FAIT (`#24`)** — `tavern_tactician=1`, `boss_slayer=1`, `blur`/`pagehide`/`focus` OK |
| **P1** | Ajouter une suite de tests Node déterministes (`Oracle` pitié + `Battle` sans DOM) | 100% déterministe avec RNG seedé |
| **P1** | Migrer `js/audio.js` vers `docs/engine/audio-mixer.mjs` + mode `Endless` (vagues 7+) | Ducking identique + fallback procédural sans MP3 |
| **P2** | Nettoyer `config.js` / `locale.js` / `view.js` des clés inutilisées de la variante exclue | Base de code 100% dédiée Amber Vigil |

**Budget `< 5 MiB`** : `67` fichiers, `3,78 MiB` total ; plus gros fichier `assets/tavern.mp3` `1 909 428 B` (`1,82 MiB`) — **100% conforme `< 5 MiB`**.
