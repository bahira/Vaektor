# GDD 02 — Neon Coven (`Dark Circuit`)

> **Aile Gold Saucer** : Jeux de Plateau & Taverne (`tavern`) · **ID Catalogue** : `neon-coven` · **Badge** : `Card Battler`

---

## 1. Fiche d'identité & Pitch

| Attribut | Valeur vérifiée dans le dépôt (`docs/games/neon-coven/`) & QA `v0.8.7` |
| :--- | :--- |
| **Titre** | `Neon Coven — Dark Circuit` |
| **Statut actuel** | Playable — Dé-monolithisé & corrigé QA (`-98,31%` sur le HTML, 3 bugs QA critiques résolus, testé live Chromium desktop & mobile) |
| **Stack technique** | HTML5/CSS3/JS pur + Canvas + Audio procédural `Soundscape` + `PeerJS` intégré (mode P2P sans compte) + `portal-bridge.mjs` |
| **URL relative (`docs/`)** | [`games/neon-coven/index.html`](../games/neon-coven/index.html) |
| **Taille après dé-monolithing** | HTML **`24 462 802 B (23,33 MiB) → 412 565 B (402,90 KiB)`** · `17` fichiers · `11,61 MiB` total · Plus gros fichier : `assets/img_05.webp` (`1 068 782 B`, `1,02 MiB < 5 MiB`) |
| **Source de récupération** | `PACK_JEUX_RECUPERATION_2026-12-27/_extracted/02_Neon_Coven/Neon_Coven_v085_mobile_header_readability.html` + `REPORT_v087.md` |
| **Public cible** | Amateurs d'*auto-battler* / deckbuilder cyberpunk-occulte (façon Battlegrounds, solo, duo IA, trio IA, ou duo P2P PeerJS) |
| **Mots-clés** | `cards`, `deckbuilder`, `roguelike`, `tavern` |

**Pitch** : Auto-battler occulte cyberpunk où le joueur incarne l'un des **6 héros du Coven** dans *The Black Static*, *The Drowned Underpass* et *The Null Cathedral*. Il recrute et fusionne en triples jusqu'à **120 familiers** (`36` base + `20` *Ascended* + `64` *Veilbound*), lance **24 sorts de Taverne** et négocie **Dons Obscurs** (*Dark Gifts*) et **Babioles** (*Trinkets*).

---

## 2. Piliers de design & Boucle de gameplay

### Piliers
1. **Recrutement, Triples & Découvertes** : boutique à 4 cartes visibles, **Gel** (`Freeze`), **Rafraîchissement** (`Refresh 1 ¥`), **Montée de Taverne** (`Upgrade 4 ¥` initial), et fusion automatique de **3 exemplaires** en version *Golden* déclenchant une carte *Discover* de palier supérieur.
2. **Synergies de tribus & Dons risqués** : 3 factions (`MECHA`, `SPECTRE`, `CHIMERA`) doublées à 4 unités, équilibrées par des **Pactes (Rounds 2, 4, 6)** qui échangent de l'intégrité (`30 PV` max) contre de la puissance permanente.
3. **Expérience Solo ou Duo/Trio transparente** : mode `Play duo` P2P non classé via PeerJS (signaling uniquement, sans serveur central de jeu) ou modes **AI Duos / AI Trios** explicitement identifiés comme simulés.

### Core Loop

```mermaid
flowchart LR
  H["Choix du Héros\n(6 héros : Nyx, Kade, Astra, Morrow, Rivet, Vex)"] --> T["Phase Taverne\n(Or départ 10 ¥ · 1er recrutement 2 ¥ puis 3 ¥)"]
  T --> A["Actions Formation (5 slots)\n(Buy, Hand 7 max, Position, Freeze, Refresh, Upgrade, Spell, Hero Power)"]
  A --> B["ENTER COMBAT ↗\n(Auto-battle déterministe via combatSeed)"]
  B --> R{"Round Pair / Impair ?"}
  R -- "Rounds 2, 4, 6" --> G["Dark Gift (Pacte)\n(coûte 1–3 intégrité)"]
  R -- "Rounds 3, 5 / 7" --> K["Trinket\n(Lesser / Greater)"]
  G --> N["Round suivant"]
  K --> N
  N --> T
  B -- "Intégrité = 0 ou Fin Circuit" --> E["Run Complete\n(Record localStorage + Emit Portail)"]
```

### Règles exactes vérifiées (code HTML & `REPORT_v087.md`)
- **État initial (`fresh()`)** : `hp: 30` (intégrité invoqueur), `gold: 10 ¥`, `round: 1`, `tier: 1`, `board: Array(5).fill(null)`, `hand` max `7` cartes, `first: true` (1er recrutement à `2 ¥`, suivants `3 ¥`), sort en boutique `2 ¥` (ou `1 ¥` T1 *BUY SPELL 1 ¥* selon l'UI initial observée en QA).
- **Économie** : `rollCost()` = `1 ¥` (ou `0 ¥` au 1er refresh avec *Ghost Access* ou *Prismatic Focus*). `recruitCost()` réduit de `1 ¥` pour le 1er achat avec *Street Patron*.
- **Sélection du héros** : le flux d'entrée affiche une modale de choix du héros avant le combat (`battle()` vérifie `if (!state.hero) return chooseHero()`).
- **Validation QA `v0.8.7` (historique)** : en v0.8.7, l'achat mobile (`10 ¥ → 8 ¥`, `HAND 0 → HAND 1`) et la sélection du héros passaient, mais les clics souris simples étaient interceptés par un bug de ripple (voir section 8 — **désormais résolu dans `docs/games/neon-coven/`**).

---

## 3. Contrôles & Ergonomie

| Action | Desktop (`1440×900`) | Mobile (`390×844`) |
| :--- | :--- | :--- |
| **Navigation onglets** | Onglets `TAVERN`, `FORMATION`, `HAND n` | Idem, 0 px débordement horizontal mesuré |
| **Recruter / Poser / Échanger** | Clic simple carte boutique → main → slot formation (glisser vers en-tête Taverne pour vendre) | Tap simple (corrigé via `pointer-events: none` sur `.nc-touch-ripple`) |
| **Actions boutique** | `◇ Freeze`, `↻ Refresh 1 ¥`, `↑ Tavern`, `BUY SPELL`, `✧ Oracle Assist` | Idem |
| **Pouvoir héros / Combat** | `USE POWER`, `Scout opponent ↗`, `Synergies & Dark Gifts ↗`, `ENTER COMBAT ↗` | Idem |
| **Menu & Audio** | `Menu`, `Play duo`, `Settings`, `♪ SOUND IS ENABLED` (toggle synchrone 1 clic) | Idem |
| **Retour Portail** | Pilule `← Arcade` (`bottom-left`, `safe-area-inset`) | Idem |

---

## 4. Systèmes, Économie & Contenu

### Les 6 Héros (`HEROES`)
| ID | Nom | Épithète | Pouvoir | Coût | Type | Effet exact |
| :--- | :--- | :--- | :--- | ---: | :--- | :--- |
| `nyx` | **Nyx** | THE GHOST OPERATOR | Ghost Patch | `0 ¥` | Actif (1×/round) | `+1 PV` permanent aux familiers déployés |
| `kade` | **Kade** | THE CHROME SURGEON | Combat Surgery | `2 ¥` | Actif (1×/round) | `+2 ATK / +3 PV` permanents à un familier |
| `seraph` | **Astra** | THE FALLEN SIGNAL | Radiant Presence | `0 ¥` | Passif | Formation entière `+1 PV` au début de chaque combat |
| `morrow` | **Morrow** | THE DEBT COLLECTOR | Blood Credit | `0 ¥` | Actif (1×/round) | Paye `2` intégrité pour gagner `3 ¥` (min 1 PV) |
| `wireking` | **Rivet** | THE WIRE KING | Hot Wiring | `1 ¥` | Actif (1×/round) | `+1 ATK` permanent aux familiers déployés |
| `brood` | **Vex** | VOICE OF THE BROOD | Brood Memory | `0 ¥` | Passif | *Skraug* et *Beast* `+3 PV` au début du combat |

### Bestiaire : 120 Entités (`BESTIARY` = `36` + `20` + `64`)
- **36 Familiers de base** (Tiers 1 à 3, IDs `0–35`, 13 types `TYPES = ['No type','Demon','Angel','Spirit','Undead','Elemental','Skraug','Human','Goblin','Orc','Troll','Machine','Beast']`) — ex. *Bytefang*, *Mantis.exe*, *Neon Kitsune*, *Network Eye*, *Chrome Ronin*, *Hologram Widow*, *Plasma Wolf*, *Glitch Oracle*, *Metro Titan*, *Black Seraph*, *Cable Dragon*, *Quantum Idol*, *Lilith*, *Samael*, *Ashmedai*, *Naamah*, *Agrat bat Mahlat*, *Shedim Envoy*, *Metatron*, *Sandalphon*, *Michael*, *Gabriel*, *Dybbuk*, *Ruach Echo*, *Pallbearer*, *Bone Oracle*, *Ember Djinn*, *Tide Warden*, *Skraug Matriarch*, *Skraug Hunter*, *Voidrunner*, *Wirebroker*, *Orc Breaker*, *Underbridge*, *Nameless Zero*, *Hexsinger*.
- **20 Variantes Évoluées (`ASCENDED_FAMILIARS`, Tiers 4–8)** — illustrations *foiled* des originaux (ex. *Bytefang Prime*, *Dybbuk Eternal*, *Void Ronin*, *Cable Leviathan*, *Michael Zenith*, *Seraph Apocalypse*, *Kitsune Eternal*, *World-Eater Venom*).
- **64 Cartes d'extension (`VEILBOUND_EXPANSION`, Tiers 1–8)** — 8 cartes par tier (ex. *Candle Imp*, *Scrap Squire*, *Neon Moth*, *Lunar Chimera*, *Hollow Cathedral*, *Riftbound Empress*, *Eclipse Sovereign*, *Chronowyrm*, *Last Machine God*, *Worldroot Guardian*, *Emperor of Ash*).

### Synergies de Factions (3 tribus)
| Tribu | Effet à `2` unités | Effet à `4` unités |
| :--- | :--- | :--- |
| **`MECHA`** | `+2 PV` aux Mechas | **Doublé** (`+4 PV`) |
| **`SPECTRE`** | `+2 ATK` aux Spectres | **Doublé** (`+4 ATK`) |
| **`CHIMERA`** | `+1 / +1` aux Chimeras | **Doublé** (`+2 / +2`) |

### Dons Obscurs (`GIFTS` — Rounds 2, 4, 6 ; max 3)
| ID | Nom | Coût intégrité | Effet exact |
| :--- | :--- | ---: | :--- |
| `blood` | Blood Credit | `3` | `+5 ¥` maintenant et `+2 ¥` par round |
| `rage` | Forbidden Overclock | `2` | `+3 ATK` en combat |
| `soul` | Synthetic Souls | `2` | `+5 PV` en combat |
| `hunger` | Circuit Hunger | `1` | Restaure `3` intégrité après chaque victoire |
| `echo` | Void Echo | `2` | Familier le plus à gauche `+5/+5` en combat |
| `free` | Ghost Access | `1` | 1er refresh de chaque round gratuit |

### Sorts de Taverne (`TAVERN_SPELLS` — `24` sorts, Tiers 1–8)
- **6 Sorts de base (IDs `0–5`, T1)** : *Collective Patch* (`2 ¥`, +2 PV all), *Black Injector* (`2 ¥`, +3/+3), *Razor Protocol* (`1 ¥`, +3 ATK), *Bastion Firmware* (`2 ¥`, +5 PV), *Collective Overclock* (`3 ¥`, +2 ATK all), *Emergency Rebate* (`1 ¥`, +2 ¥).
- **18 Sorts *Veilbound Spellbook* (IDs `6–23`, Tiers 2–8)** : de *Hexed Edge* (T2) à *Golden Resonance* (T8, `6 ¥`, +3/+3 ou +6/+6 si golden), incluant économie (*Fortune Prism* +3 ¥) et soin (*Mend the Veil* +4 intégrité).

### Babioles (`TRINKETS` — `24` au total : `12` Lesser Rounds 3 & 5 + `12` Greater Round 7)
- *Ex. Lesser* : `Scrap Ledger` (+2 ¥/round), `Gem Forge` (+1/+1), `Prismatic Focus` (1er refresh gratuit), `Afterglow` (+2 intégrité/victoire), `Ward Plating` (bouclier à gauche), `Street Patron` (−1 ¥ 1er achat), `Shard Well`, `Choir Thread`, `Witchwood Plate`, `Night Salve`, `Golden Skein`, `Mirror Sigil`.
- *Ex. Greater* : `Titan Crown` (+4/+4 golden), `Sovereign Prism` (+3 ATK all), `Blood Gem Engine` (+2/+2 à gauche + Circuit Gem duo), `Immortal Archive` (+5 PV rebirth), `Echo Foundry` (+4/+4 triples), `Void Vault` (+3 ¥), `Astral Regalia`, `Moon Bastion`, `Coven Bond`, `Sunken Vault`, `Hex Armory`, `Seraph Ward`.

### Mode Duo / PeerJS (`Duo`)
- Signaling uniquement via `HUB = 'neon-coven-circuit-2026-v3'`, **aucun compte ni faux joueur caché** (`validUnits` assainit les paquets).
- **Échange de gemme de soutien** (`sendSupportGem`) avec un allié connecté + `ALLY PORTAL` en lecture seule.
- **Mode hors-ligne propre** : `window.Peer` intégré est conservé, l'injection de `lib/peerjs.min.js` est supprimée (zéro 404 / zéro erreur console).

---

## 5. Direction Artistique, Shaders & Audio

- **DA Cyberpunk-Occulte** : 3 districts progressifs (*THE BLACK STATIC*, *THE DROWNED UNDERPASS*, *THE NULL CATHEDRAL*), pluie acide (`ACID RAIN / 23:48`), `15` illustrations WebP dédupliquées (`assets/img_01..15.webp`) + `1` VFX vectoriel (`assets/ritual-vfx.svg`).
- **Audio (`Soundscape` + `TavernTrack`)** :
  - **Correction bug double 404** : `TavernTrack.useTavernTrack` et `prefs.tavernTheme` sont désormais à `false` par défaut (`opt-in` via `__NEON_ENABLE_TAVERN_MP3__ === true` ou `__NEON_EMBEDDED_ASSETS`). Résultat : bascule immédiate sur le synthétiseur procédural `Soundscape`, **0 requête MP3 / 0 erreur 404**.

---

## 6. Intégration Technique VÆKTOR

| Couche | État actuel | Opportunité |
| :--- | :--- | :--- |
| **`docs/engine/portal-bridge.mjs`** | **Branché !** `mountPortalReturnButton` (`bottom-left`) + hooks `window.__NEON_PORTAL__?.emit(...)` en fin de `battle()` et `nextRound()`. | Ajouter aussi `boss_defeated` sur victoire finale |
| **`docs/engine/audio-mixer.mjs`** | `Soundscape` autonome fonctionne déjà sans MP3. | Migration P2 possible pour unifier les réglages audio avec le Portail |
| **`SE(3)` / `vaektor.wasm` / `VKP1` / `XL`** | Non requis (auto-battler 2D/cartes). | Hors périmètre pour ce jeu |
| **`receipts` (`exact-numerics.mjs`)** | `combatSeed` déjà présent dans `state`. | Signer les runs victorieux via `createComputeReceipt` |

---

## 7. Intégration Portail Gold Saucer

| Paramètre Portail (`engine/portal-bridge.mjs`) | Valeur |
| :--- | :--- |
| **ID / Aile** | `neon-coven` · `tavern` (`featured: true`) |
| **Vignette Portail** | `docs/assets/demo-neon-coven.png` (`964 084 B`, `1280×720`) |
| **Récompense (`rewardGp`)** | `100 GP` (`win` round/run, `bossDefeated: true` fin de run) |
| **Dedup & Audio Focus (`#24`)** | `globalThis.__NEON_LAST_EMIT__` (anti-doublon par round, reset `newGame()`) + `Soundscape`/`TavernTrack` suspendus proprement sur `visibilitychange`, `blur`, `pagehide` (reprise `focus` sans altérer `prefs.sound`). |
| **Quêtes croisées** | `first_token`, `wing_explorer` (`tavern`), `catalog_tourist`, `tavern_tactician` (`1` vérifié live `#24`), `boss_slayer`, `style_ascendant` |
| **`returnPos`** | Pilule `← Arcade` (`../../arcade.html`, `position: 'bottom-left'`). |

---

## 8. État Actuel, Dettes Techniques & Limites Honnêtes

### Bugs QA résolus dans `docs/games/neon-coven/` (`#10`)
1. **Monolithe `23,33 MiB`** → dé-monolithisé à **`402,90 KiB`** (`-98,31%`), 24 WebP dédupliqués en **15** fichiers uniques (`img_01..15.webp`) + 2 SVG → **1** (`ritual-vfx.svg`), 0 base64 résiduel.
2. **Double 404 sur `assets/tavern-hand-management.mp3`** → `useTavernTrack` / `tavernTheme` à `false` par défaut, **0 requête MP3**.
3. **Erreur potentielle `lib/peerjs.min.js` / `.map`** → `sourceMappingURL` supprimé et balise `<script src="lib/peerjs.min.js">` retirée.
4. **Bug clic simple menu/cartes/`#menuenable` (cause racine trouvée !)** → `.nc-touch-ripple` (`position: fixed; 150×150px`) manquait `pointer-events: none;`, interceptant `pointerup` ! Corrigé (`pointer-events: none; z-index: 1100;`) + mise à jour synchrone du libellé `#menuenable` avant `await Soundscape.unlock()`.

### Dettes techniques & Limites restantes
- **JS toujours regroupé dans `index.html` (`402,90 KiB`)** : le HTML est désormais léger (`< 415 Ko`), mais la logique métier gagnerait à être découpée en modules ESM (`data.mjs`, `combat.mjs`, `audio.mjs`, `duo.mjs`, `ui.mjs`).
- **Poids total du dossier** : `11,61 MiB` (17 fichiers ; le plus gros `img_05.webp` pèse `1,02 MiB`, donc **100% `< 5 MiB` par fichier**).
- **Placement en formation sur Playwright** : les tests v0.8.7 ne couvraient pas le placement complet + combat complet ; la passe `#10` a validé clic menu, audio, entrée jeu et achat carte (`10 ¥ → 8 ¥`), 0 erreur console desktop/mobile.

---

## 9. Feuille de Route Production (P0 / P1 / P2) & Critères QA

| Priorité | Action | Critère d'acceptation |
| :--- | :--- | :--- |
| **P0** | ~~Vérifier bout-en-bout émission GP / `tavern_tactician` + audio focus~~ | **FAIT (`#24`)** — `tavern_tactician=1`, `blur`/`focus` OK, 0 MP3/PeerJS 404 |
| **P1** | Découper le JS inline de `index.html` en modules ESM + tests Node de simulation de combat (`combatSeed`) | `index.html` `< 25 Ko`, tests équilibrage des 120 cartes |
| **P1** | Réduire le poids WebP total (`11,61 MiB` → `< 6 MiB`) via recompression WebP ciblée si besoin | Qualité visuelle préservée |
| **P2** | Écouter les événements `boss` / victoire finale pour alimenter `boss_slayer` + traduire l'UI en FR | Support bilingue EN/FR aligné sur le portail |

**Budget `< 5 MiB`** : HTML `412 565 B` (`402,90 KiB`), max asset `img_05.webp` `1 068 782 B` (`1,02 MiB`) — **100% conforme `< 5 MiB` par fichier**.
