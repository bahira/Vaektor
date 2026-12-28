# GDD 01 — Secret of Levier-IA (`Grand World Edition`)

> **Aile Gold Saucer** : Hub & Action-RPG (`hub`) · **ID Catalogue** : `secret-of-levier-ia` · **Badge** : `Flagship RPG`

---

## 1. Fiche d'identité & Pitch

| Attribut | Valeur vérifiée dans le dépôt |
| :--- | :--- |
| **Titre** | `Secret of Levier-IA · Grand World Edition · VÆKTOR Action RPG` |
| **Statut actuel** | Playable — Produit phare (`featured: true`), version multi-biomes, intérieurs, donjon 3 étages, prologue Lv.50, co-op local/multi-onglet/WebRTC/IA |
| **Stack technique** | Three.js (`docs/vendor/three.module.js`) + `EffectComposer` (Bloom, Tilt-Shift DoF, aberration chromatique, Color Grading) + `docs/vaektor.wasm` (11 054 B, 0 import) + `docs/engine/cloth.mjs` + `docs/engine/hitboxes.mjs` + Web Audio |
| **URL relative (`docs/`)** | [`secret-of-levier-ia.html`](../secret-of-levier-ia.html) |
| **Modules sources (`docs/secret-of-levier-ia/`)** | 18 modules : `app.mjs` (2 512 lignes), `audio.mjs` (688), `combat.mjs` (1 954), `cutscene.mjs` (342), `fx.mjs`, `interiors.mjs` (948), `minimap.mjs` (161), `multiplayer.mjs` (325), `quests.mjs` (97), `ring-menu.mjs` (359), `se3.mjs` (241), `sprites.mjs`, `story.mjs` (491), `summons.mjs` (169), `tactics.mjs` (268), `weapons.mjs` (303), `weather.mjs` (141), `world.mjs` (1 494) |
| **Assets (`docs/assets/levier-ia/`)** | `73` fichiers · Total `8 284 542 B` (~7,90 MiB) · Plus gros fichier : `ost-levier-sanctuary.mp3` (`922 897 B`, strictement `< 5 MiB`) |
| **Public cible** | Joueurs Action-RPG / JRPG HD-2D (desktop & mobile portrait/paysage) et vitrine technique VÆKTOR |
| **Mots-clés** | `action-rpg`, `world-graph`, `boss`, `mobile` |

**Pitch** : Action-RPG HD-2D inspiré de *Secret of Mana* et *Vagrant Story* où **Yoann** (*Founder · Levier Blade*) et **Romain** (*COO & FDE · XENO Scepter*) traversent 7 climats/zones, 3 bâtiments visitables et 3 étages de catacombes pour briser la barrière arcanique de **Vespera** et protéger l'Arbre Levier-IA — avec un Prologue **Lv.50** isolé contre **Archon Prime**.

---

## 2. Piliers de design & Boucle de gameplay

### Piliers
1. **Combat tactique hybride Temps Réel + Sphère `SE(3)`** : alternance libre Yoann (mêlée/parade) ↔ Romain (distance/sorts), jauge d'endurance/charge, parade parfaite, **Sphère de Bataille** façon *Vagrant Story* (ciblage de parties cassables + `RISK`), fenêtre **Chain-Timing (`!`)** et Rang de Style `D → SSS`.
2. **Menu Anneau 3D iconique (`ring-menu.mjs`)** : 12 emplacements disposés et animés en **un seul appel `batchExp`** sur `vaektor.wasm`, manipulable au glisser tactile avec inertie et snap.
3. **Direction artistique HD-2D & Cinématique `SE(3)`** : ouverture **CinemaScope 2.35:1** de `27.5 s` en 5 plans sur **B-Spline cubique `SE(3)`** de Kim-Kim-Shin, doublage neuronal japonais et sous-titres anglais.

### Core Loop

```mermaid
flowchart LR
  P["Prologue Lv.50\n(Citadelle Céleste · Archon Prime)"] --> V["Hameau de Levier (Lv.1)\n(Forge, Auberge, Archives)"]
  V --> E["Exploration 7 zones / climats\n(Pont, Ruines, Désert, Toundra, Caldeira, Marais)"]
  E --> S["Sceaux runiques (2/2)\n& Catacombes (I → II → III)"]
  S --> B["Combat Action + Sphère Tactique\n(Parties cassables, RISK, Chain !, D→SSS)"]
  B --> U["Progression\n(WXP Armes Lv.1→5, Invocations, Quêtes)"]
  U --> Boss["Vespera (Sanctuaire) &\nObsidian Archon (Catacombes III)"]
  Boss --> R["Rang final (S / SS / SSS)\n& Récompenses Portail GP"]
```

### Règles exactes vérifiées
- **Actes de Chapitre I (`story.mjs`)** : 4 actes (*Act I* Hameau → *Act II* 2 Sceaux runiques `Sovereignty Seal` et `Operational AI Seal` → *Act III* Vespera → *END* Chapitre I terminé).
- **Barrière du Sanctuaire (`world.mjs`)** : bloque la rampe nord (`|x| < 10.5`, `z` entre `-13.5` et `-10.6 + r`) tant que les 2 sceaux ne sont pas activés.
- **Chaîne & Rang de Style (`tactics.mjs` + `rpg-systems.mjs`)** : fenêtre `chainT` de `0.06 s` à `0.44 s` (durée `0.48 s`), 4 paliers : *Swift Strike* (`×1.25`), *Crimson Fury* (`×1.45`, soin 8%), *Seal Breaker* (`×1.75`, AoE), *XENO OVERDRIVE* (`×2.10`, soin 12%, CRIT garanti, AoE). Rang `STYLE_RANKS = ['D','C','B','A','S','SS','SSS']`.
- **Calcul tactique (`engine/rpg-systems.mjs` → `resolveTacticalStrike`)** : `hitChance` clampé `[15, 100]` (`part.hitBase - distPenalty - risk*0.28 + (weaponRank-1)*2`), `critChance` clampé `[5, 95]` (`critBase + risk*0.35 + critBonus*100 + chainStep*6`), `CRIT = ×1.75`, `chainMul = 1 + min(4, chainStep)*0.22`.
- **Isolation Prologue (`serializeWorldState`)** : en mode `sandboxMode: true`, la sauvegarde retourne `null` afin que le combat Lv.50 n'écrase jamais la progression Lv.1 du joueur.

---

## 3. Contrôles & Ergonomie

| Action | Desktop | Mobile / Tactile (`pointer: coarse` / `≤ 760 px`) | 2P Local / Manette (`multiplayer.mjs`) |
| :--- | :--- | :--- | :--- |
| **Déplacement** | WASD / ZQSD (selon layout navigateur) | Stick virtuel bas-gauche (`#joyZone`, `112×112 px` portrait / `92×92 px` paysage) | Flèches / Stick gauche `gp.axes[0..1]` |
| **Attaque / Charge / Chain (`!`)** | Clic / Espace | Bouton `#mAtk` (`66×66 px`) avec anneau SVG radial de charge 1–3 (`#5ef2ff`, `#ffe44d`, `#ff6e2b`) | `Enter` / `Numpad0` / `gp.buttons[0]` |
| **Parade parfaite** | `F` | Bouton `#mParry` (`PAR`) | `Slash` / `Numpad1` / `gp.buttons[2]` |
| **Esquive / Roulade** | — | Bouton `#mDodge` (`ROLL`) | `ShiftRight` / `gp.buttons[1]` |
| **Échange Yoann ↔ Romain** | `C` ou clic portrait HUD | Tap sur la carte portrait `.pcard` | — |
| **Menu Anneau 3D** | `Q` / `Tab` | Bouton `#mRing` (`RING`) + glisser inertiel 3D + tap direct | — |
| **Sphère Tactique (`Battle Sphere`)** | UI / raccourci tactique | Bouton `#mTact` (`TACT`) | — |
| **Interagir (Sceau, Coffre, Porte, PNJ)** | `E` | `#interactPrompt` directement cliquable + `#mUse` (`ACT` pulsant) | — |
| **Compétence / Invocation** | `1` (Skill) / `G` (Summon) | Boutons dédiés / Ring Command | — |

*Mobile paysage (`max-height: 520px`)* : compactage automatique de la barre d'équipe, masquage de `#questBox` et de la minimap `#minimapWrap` pour préserver la lisibilité.

---

## 4. Systèmes, Économie & Contenu

### Héros & Armes évolutives (`combat.mjs` & `weapons.mjs`)
- **Yoann** (*Founder*) : PV `190`, MP `60`, or de départ `120`, `2` shards, `3` Candy, `2` Faerie Walnuts, `2` Vera Root, `1` Royal Elixir. Armes commutables : *Levier Blade* (`range: 2.85`, `×1.0`), *Cloudflare Spear* (`3.75`, `×1.15`), *XENO Chakram* (`3.25`, `×0.95`, distance).
- **Romain** (*COO & FDE*) : PV `150`, MP `90`, 2 orbes 3D XENO en orbite.
- **Évolution WXP (`WXP_THRESHOLDS = [0, 60, 160, 320, 550]`, rangs 1→5)** :
  - **5 Skins** : *Forged Steel* (R1), *Runic Emerald* (R2), *Imperial Solar* (R3), *Obsidian* (R4), *Astral XENO* (R5).
  - **8 Compétences actives** : *Yoann* (*Aegis Break* 10 MP, *Emerald Whirl* 16 MP, *Levier Judgment* 22 MP, *XENO Omnislash* 30 MP / 5 coups CRIT) ; *Romain* (*Prismatic Nova* 12 MP, *Aegis Dome* 16 MP / +35% PV & −40 RISK, *Aether Meteor* 24 MP, *XENO Singularity* 32 MP / 4 pulses).
  - **10 Passifs** (1 par rang et par héros : *Keen Guard* à *Eternal Blade* / *Mana Flow* à *Astral Harmony*).

### Anneau 3D (`RING_ITEMS`, 12 slots)
`Exploder` (12 MP), `Cure Water` (10 MP), `Cyclone` (14 MP), `Lucent Beam` (20 MP), `Candy` (+65% PV), `Faerie Walnut` (+55% MP), `Vera Root` (RISK → 0), `Royal Elixir` (100% PV/MP), `AI Tactics` (Balanced/Aggro/Support), `Weapon`, `Weapon Skill`, `Summon`.

### Invocations (`SUMMON_DEFS`, `summons.mjs`)
| Invocation | Titre | Dégâts base | Effet exact |
| :--- | :--- | ---: | :--- |
| **Ignis-Solaris** (`phoenix`) | Solar Rebirth | `360` | Flammes AoE + soin 60% PV & résurrection |
| **Leviathan-XENO** (`leviathan`) | Runic Tidal Wave | `410` | Vague AoE + Stun `2.2 s` + 100% MP (débloquée via quête *Leviathan Crystal*) |
| **Astral Valkyrie** (`valkyrie`) | Rain of 12 SE(3) Spears | `520` | 12 lances `SE(3)` via `batchExp` · Casse une partie & `RISK → 0` |

### Monde, Intérieurs & Donjon (`world.mjs`, `interiors.mjs`, `minimap.mjs`)
- **Overworld** : bornes `[-52..52] × [-42..48]` (minimap `-56..56 × -48..54`), rivière sinueuse (`baseZ = 12.2 + sin(x * 0.12) * 1.4`), pont en bois, gué est, passages extérieurs.
- **Zones / Climats** : *Levier Hamlet*, *Emerald Grove*, *Travelers' Camp*, *River Bridge / Ford*, *Ruins of Knowledge*, *Catacomb Entrance*, *Sanctuary of the Levier-IA Tree*, *Ochre Desert* (`desert`), *Boreal Tundra* (`tundra`, aurore boréale GLSL), *Obsidian Caldera* (`volcano`), *Storm Marsh* (`storm`, éclairs & tonnerre).
- **7 Intérieurs / Étages (`INTERIOR_DEFS`)** : `forge` (*Aether Forge*, Borin, 16×14), `inn` (*Oak Inn*, Lyra, 18×14), `archives` (*Archive Sanctuary*, Orin, cristal co-op, 18×16), `dungeon1` (*Hall of Seals*, 18×24, 2 interrupteurs + herse + pièges), `dungeon2` (*Crypt of Risk*, 20×26, autel reset RISK + rayon mobile), `dungeon3` (*Archon Chamber*, 22×26, rosace GLSL, boss *Obsidian Archon*), `prologue` (*Celestial Citadel*, 24×28, colonnade cosmique + astrolabes `SE(3)`).

### Ennemis & Parties cassables (`ENEMY_PARTS`)
- **Boss Vespera (`boss`)** : *Emerald Wings* (ralentit), *Obsidian Scythe* (−35% ATK), *Seal Core* (Stun + Shards).
- **Obsidian Archon (`archon`)** : *Aegis Shield* (brise garde), *Runic Crown* (scelle magie), *Obsidian Heart* (CRIT + explosion).
- **Moss Golem (`golem`)** : *Moss Armor*, *Runic Core*.
- **Runic Wraith (`wraith`)** : *Armor Wraith*, *Soul Lanterns*.
- **Rabite (`rabite`)** : *Body*.

### Quêtes & Primes (`quests.mjs` + `combat.mjs`)
- **Quête principale (6 étapes)** : *Prologue Lv.50* → *Act I Awakening at the Hamlet* → *Act II The Two Runic Seals* → *Act III Sanctuary of Vespera* → *Act IV Core Catacombs* → *Epilogue Sovereignty Fulfilled*.
- **6 Quêtes secondaires** : *Founder's Temper* (160 G, 2 Shards, 45 WXP), *Ochre Desert Treasure* (220 G, 2 Shards, 60 WXP), *Leviathan Crystal* (240 G, 3 Shards, 80 WXP + *Leviathan-XENO*), *Heart of the Caldera* (260 G, 2 Shards, 70 WXP), *Relic of the Storms* (260 G, 2 Shards, 70 WXP), *Tactical Surgeon* (300 G, 3 Shards, 90 WXP).
- **3 Primes d'Auberge** : *Rabite Hunt* (4, 140 G), *Ruins Golems* (2, 220 G), *Obsidian Archon* (1, 500 G).

### Multijoueur sans backend (`multiplayer.mjs`)
1. **Multi-onglet live** via `BroadcastChannel('levier-ia-coop-v1')`.
2. **2P Local** (Flèches + manette pour contrôler Romain).
3. **WebRTC P2P serverless** (codes Offer/Answer encodés Base64, `iceServers: []`).
4. **Alliée IA Co-op** : **Aria · Lame Astrale** (soin 24% PV sous 45%, attaque 18 dmg).

---

## 5. Direction Artistique, Shaders & Audio

- **HD-2D Aquarelle (inspiration Hiroo Isono)** : sprites peints `.webp` avec shader SSS (`createSssSpriteMaterial`), enchantement d'armes pixel-locked (`uWeaponMode` 1/2), arcs de coupe additifs, étoiles de reflet.
- **Météo GPU (`weather.mjs`)** : 1 seul *draw call* (`COUNT = 420` particules) s'adaptant aux climats (`desert`, `tundra`, `volcano`, `storm`, `citadel`) + rideau d'aurore boréale GLSL.
- **Post-FX** : `UnrealBloomPass` (`0.22`) + `hd2dPass` (Tilt-Shift DoF 5 taps, chaleur `uWarmth`, vignettage `uVignette`, aberration chromatique d'impact `uChroma`, teinte crépuscule/biomes).
- **Audio (`audio.mjs`)** : 5 pistes OST en crossfade (`sanctuary`, `boss`, `climates`, `catacombs`, `prologue`), 4 narrations d'intro + 12 voix neurales JP avec ducking (`0.38 → 0.15`), ambiance procédurale bruit rose/brun filtrée par climat (rivière/pluie/magma/vent + bourdonnement D4/A4).

---

## 6. Intégration Technique VÆKTOR

| Module VÆKTOR | Intégration réelle |
| :--- | :--- |
| **`docs/vaektor.wasm` (11 054 B)** | `se3.mjs` → `exp`, `log`, `batchExp` (128 slots zéro-GC) pour l'anneau 3D (`ring-menu.mjs`), le dôme tactique (`tactics.mjs`), les 12 lances de Valkyrie (`summons.mjs`) et la caméra B-Spline `evalSE3Spline` (`cutscene.mjs`). |
| **`engine/cloth.mjs`** | Bannières XPBD du Sanctuaire dans `world.mjs`. |
| **`engine/hitboxes.mjs`** | `testHitboxPair` (capsules héros/ennemis) dans `combat.mjs`. |
| **`engine/world-graph.mjs`** | Version pure sans DOM (`createWorldSpec`, `validateWorldGraph`, `findPortalPath` BFS) testée dans `engine/game-systems.test.mjs`. |
| **`engine/rpg-systems.mjs`** | Cœur pur sans DOM (`evalStyleRank`, `resolveTacticalStrike`, `evalWeaponProgression`, `createQuestState`, `serializeWorldState`). |
| **`XL v2.0.0` / `VKP1` / `receipts`** | Non branchés dans le client browser du RPG (opportunités P1 : replay de combat boss en `VKP1`, signature des fins de chapitre via `createComputeReceipt`). |

---

## 7. Intégration Portail Gold Saucer (`#26` — LIVE)

| Paramètre Portail (`engine/portal-bridge.mjs`) | Valeur vérifiée |
| :--- | :--- |
| **ID / Aile** | `secret-of-levier-ia` · `hub` (attraction phare) |
| **Récompense (`rewardGp`)** | `120 GP` (victoire boss : `80 GP` / completion : `10 GP`) |
| **Pilule `← Arcade`** | Dockée dans `.top-left-row` (`position: 'top-left'`, `defaultReturn: 'arcade.html'`, respecte `?hud=0`, masque `← VÆKTOR` sur mobile `390×844` via `.opt-hide` → 0 chevauchement). |
| **Événements `portal.emit` (dédoublonnés)** | `boss_vespera` / `boss_archon` (`boss_defeated`, `bossDefeated: true`), `chapter1_win` (`win`), quêtes annexes `quest_<id>`, primes `bounty_<id>`, fin prologue `prologue_complete` (`complete`). |
| **Quêtes croisées** | `first_token`, `wing_explorer` (`hub`), `catalog_tourist`, `boss_slayer`, `style_ascendant` |
| **Restauration `returnPos`** | Clé `vaektor_levier_return_pos` persistée en `sessionStorage` + `localStorage` (avec `combat.saveToStorage()`), consommée au retour (saute écran titre/intro, toast `"Returned from <Portal>"`). |

### Les 4 Bornes Physiques Gold Saucer (`ARCADE_PORTALS` dans `world.mjs`)
Kiosques 3D laiton non bloquants (2,1 m, `CanvasTexture` hors-ligne, cristaux holographiques rotatifs, anneaux au sol, diamants colorés sur la minimap, espacement ≥ `4,00 m`, dégagement obstacle ≥ `4,22 m`), avec transition caméra **`350 ms` `evalSE3CameraSpline`** (`../engine/camera-director.mjs`, instantanée si `prefers-reduced-motion: reduce`) :

| Borne | Coordonnées (`r = 1.85`) | Destination sécurisée (`buildPortalUrl`) |
| :--- | :---: | :--- |
| **Gold Saucer Hub** (`arcade-hub`) | `(-6.0, 29.0)` | `arcade.html?portal=secret-of-levier-ia-hub&return=secret-of-levier-ia.html` |
| **Tavern Oracle** (`amber-vigil`) | `(-2.0, 30.2)` | `games/amber-vigil/Amber-Vigil.html?portal=tavern-oracle&return=secret-of-levier-ia.html` |
| **Black Static Club** (`neon-coven`) | `(2.0, 30.2)` | `games/neon-coven/index.html?portal=black-static&return=secret-of-levier-ia.html` |
| **4v4 Colosseum** (`ashen-veil`) | `(6.0, 29.0)` | `games/ashen-veil/Ashen_Veil_Arene_4v4.html?portal=colosseum-4v4&return=secret-of-levier-ia.html` |

---

## 8. État Actuel, Dettes Techniques & Limites Honnêtes

- **WebRTC `iceServers: []`** : le co-op P2P serverless fonctionne surtout sur réseau local / mêmes NAT ; sur réseaux distants stricts, un serveur STUN/TURN externe serait nécessaire.
- **Légère duplication `engine/` vs `docs/secret-of-levier-ia/`** : `se3.mjs`, `tactics.mjs`, `quests.mjs` embarquent encore des helpers parallèles à `engine/se3-ops.mjs`, `engine/rpg-systems.mjs` et `engine/world-graph.mjs`.
- **Poids global des assets** : `8,28 Mo` répartis en `73` fichiers (dont chacun reste `< 1 Mo`, donc bien `< 5 MiB`). À surveiller en cas d'ajout d'OST ou de doublages pour les Chapitres II+.
- **Intégration `portal-bridge.mjs`** : **résolue (`#26`)** — pilule dockée + 4 bornes physiques + `vaektor_levier_return_pos` + hooks boss/chapitre/quêtes vérifiés live Chromium (`390×844` & `1440×900`).

---

## 9. Feuille de Route Production (P0 / P1 / P2) & Critères QA

| Priorité | Action | Critère d'acceptation |
| :--- | :--- | :--- |
| **P0** | ~~Brancher `portal-bridge.mjs` (`← Arcade`, `postPortalEvent` sur Vespera / Archon / rang final)~~ | **FAIT (`#26`)** — hooks + 4 bornes 3D + `vaektor_levier_return_pos` vérifiés |
| **P0** | Valider le chargement paresseux des MP3 sur mobile iOS/Android | Boot jouable < 2 s en 4G, 0 blocage audio au premier tap |
| **P1** | Unifier `quests.mjs` / `tactics.mjs` / `world.mjs` sur `docs/engine/rpg-systems.mjs` & `world-graph.mjs` | Zéro divergence entre tests Node et jeu browser |
| **P1** | Export de replay de boss en `VKP1` (`encodeSeekableVKP1`) | Fichier replay rejouable et seekable instantanément |
| **P2** | Chapitre II + STUN optionnel pour WebRTC distant + traduction FR intégrale des dialogues | Validation `validateWorldGraph` à 0 erreur, 0 warning |

**Budget `< 5 MiB`** : HTML `74 552 B`, plus gros module `app.mjs` (~90 Ko), plus gros asset `ost-levier-sanctuary.mp3` (`922 897 B`) — **100% conforme `< 5 MiB` par fichier**.
