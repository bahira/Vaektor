# GDD 03 — Ashen Veil (`Colisée, Crypte et Arène 4v4` — Édition Production)

> **Aile Gold Saucer** : Colisée & Combats (`arena`) · **ID Catalogue** : `ashen-veil` · **Badge** : `4v4 Coliseum`

---

## 1. Fiche d'identité & Pitch

| Attribut | Valeur vérifiée dans le dépôt (`#33`, `#34`, `#35`) |
| :--- | :--- |
| **Titre** | `Ashen Veil · Colisée, Crypte et Arène` (+ compagnons `Colisee Lite` et `La Crypte V18`) |
| **Statut actuel** | **Production-Ready** (UI 3 écrans `100dvh`, simulation pure déterministe zéro-DOM, serveur RFC 6455 autoritatif Node 22/24, PWA hors-ligne, 5 langues `FR/EN/ES/JA/ZH`, replays `VKP1` 4v4, coffre signé SHA-256 & IndexedDB) |
| **Stack technique** | ESM natif zéro-CDN + Canvas 2D HiDPI (`dprCap <= 1.5` tactile / `<= 2` desktop) + `OffscreenCanvas` + `audio-mixer.mjs` + `vkp1-codec.mjs` + `exact-numerics.mjs` (SHA-256) + IndexedDB + PWA (`manifest.json`, `sw.js`) + Serveur Node.js RFC 6455 (`server/ashen-veil/`) |
| **URL relative (`docs/`)** | [`games/ashen-veil/Ashen_Veil_Arene_4v4.html`](../games/ashen-veil/Ashen_Veil_Arene_4v4.html) (`27 867 B`, **`-95,9%`** vs monolithe `675 103 B`) · compagnons : `Ashen_Veil_Colisee_Lite.html` (`213 216 B`), `ASHEN_VEIL_V18.html` (`326 166 B`) |
| **Architecture modulaire** | `ashen.css` (`25 432 B`), `ashen-app.mjs` (`~135 KB`), `src/core/sim.mjs` (`49 519 B`), `src/core/vkp1-4v4.mjs` (`14 679 B`), `src/net/protocol.mjs` (`21 990 B`), `src/net/client-net.mjs` (`16 953 B`), `src/storage/vault.mjs` (`8 760 B`), `src/i18n/strings.mjs` (`34 225 B`), `9` WebP extraits (`assets/*.webp`, `384 896 B`), `manifest.json` (`718 B`), `sw.js` (`3 581 B`), `favicon.svg` (`1 498 B`) |
| **Serveur & Outillage** | [`server/ashen-veil/ashen-server.mjs`](../../server/ashen-veil/ashen-server.mjs), `ashen-verifier.mjs`, `ashen-equilibrage.mjs`, `README.md` + [`engine/ashen-veil.test.mjs`](../../engine/ashen-veil.test.mjs) (`8/8 PASS`) |
| **Public cible** | Amateurs d'arène tactique top-down (PvE Crypte/Pacte, duels 1v1, 2v2, 4v4 local & en ligne, manette & mobile) |
| **Mots-clés** | `4v4`, `arena`, `tactics`, `coliseum`, `websocket`, `vkp1`, `pwa` |

**Pitch** : Jeu d'action-arène médiéval-obscur entièrement découplé entre un noyau déterministe **`src/core/sim.mjs`** (zéro DOM, zéro `Math.random`) partagé client↔serveur et une interface mobile-first en 3 écrans (**Lobby / Match / Résultats**) offrant Crypte PvE, Pacte Duo IA, Défi hebdomadaire, Fantôme personnel, Replays **`VKP1` 4v4** et **PvP autoritatif 60 Hz** via WebSocket RFC 6455 — avec repli hors-ligne immédiat sur GitHub Pages.

---

## 2. Piliers de design & Boucle de gameplay

### Piliers
1. **Unité de simulation Client = Serveur (`sim.mjs`)** : `60 Hz` (`TICK_DT = 1/60`), zéro DOM / zéro `window` / zéro `Math.random`, PRNG déterministe `createRng(seed)` (hash 240 ticks vérifié : `0b2832132dca98fd1c61145d1c09c43f911cfbfe7114b510be493f50247cfeb0`).
2. **Combat précis à tampon d'entrées (*input buffering*)** : `attack: 150 ms`, `cast: 150 ms`, `dash: 110 ms`, `parry: 90 ms`, *hitstop* (`impactFreeze`), signaux visuels (`bleu` déviation arme, `doré` blocage bouclier, `vert` interception alliée, orbe déviée `turquoise`).
3. **Progression PvE isolée du PvP & Loadout verrouillé** : *Veilleur* et *Avant-garde* restent hors du 4v4 ; en ligne, `room.lockedLoadouts` fige l'équipement au lancement (tout changement en cours de match est rejeté par `protocol.mjs` et le serveur).
4. **Règle d'issue & d'insignes unifiée (bugs P0 corrigés `#33`)** :
   - `computeSquadOutcome(squad, playerTeam = 0)` : **`+1` = victoire Équipe A (`team === 0`)**, **`-1` = victoire Équipe B (`team === 1`)**, **`0` = égalité** (`bossDefeated = won && squad.weekly`).
   - `computeEarnedBadges(squad, playerFighter, existingBadges)` : **`gold`** (*Sceau doré*) = `personalDeflections >= 3`, **`silver`** (*Éclat argenté*) = victoire Défi hebdomadaire (`weekly && won`), **`jade`** (*Rocaille de jade*) = boss secret Gardien de jade (`jadeDefeated`).

### Core Loop & Architecture 3 Écrans (`data-view`)

```mermaid
flowchart LR
  L["Écran 1 · Lobby (100dvh)\nCTAs : 4v4 · 1v1 · Crypte · Pacte\nHebdo · Fantôme · En ligne · FTUE 30s\n(Labo replié)"] --> M["Écran 2 · Match (100dvh, 0 scroll)\n60 Hz sim.mjs · Thumb-Zone\nPortrait (deck) / Paysage (overlay)"]
  M -- "En ligne (/ws)" --> SRV["ashen-server.mjs\n60 Hz tick · 20 Hz deltas\n10-tick lag comp <= 120 ms"]
  SRV --> M
  M --> R["Écran 3 · Résultats\ncomputeSquadOutcome · Badges\nGP Portail · Replay VKP1 4v4\nLien ?replay= · Actions JSON"]
  R --> L
```

### Règles exactes vérifiées (`src/core/sim.mjs`)
- **Portes du Colisée (`worldGates`, `gateReach = 52`)** : `crypt` (`205, 270`), `pact` (`384, 216`), `arena` (`563, 270`), rune secrète `secretSigil` (`606, 397`) menant au **Gardien de jade**.
- **Rencontres Crypte (`cryptEncounters`)** : *Garde des cendres* (`100 PV`), *Sentinelle des runes* (`130 PV`, pattern `burst`), *Veilleur du basalte* (`185 PV`, pattern `charge`).
- **Armes & Sorts (`weapons` & `spells`)** : `sword` (`reach: 105`, `dmg: 16`, `cd: 0.46 s`, `windup: 0.075 s`, `push: 15`) ; `bow` (`reach: 330`, `dmg: 19 × 0.85` en 4v4, `cd: 0.54 s`, `windup: 0.12 s`, `push: 8`) ; `ember` (`v: 435`, `range: 480`, `r: 59`, `dmg: 39`, `cd: 1.72 × 0.88 s` en 4v4) ; `arcane` (`v: 625`, `range: 540`, `r: 36`, `dmg: 30`, `cd: 1.28 s`).
- **Styles PvE** : *Équilibré*, *Veilleur* (1 sceau : parade `+45 ms`, esquive `+160 ms` CD), *Avant-garde* (1 pacte : esquive `+18 ms` / CD `−140 ms`, récupération attaque `+65 ms`).
- **Ordres d'escouade (CD partagé `8 s`)** : *Protéger*, *Concentrer ma cible*, *Repli allié* / *Couvre-moi* (intercepte 1 projectile pendant `2 s`).
- **Tutoriel interactif FTUE (`30 s`)** : bandeau 4 étapes skippable (`1. Bouger → 2. Parer → 3. Esquiver → 4. Frapper`), validé par vraies entrées, proposé automatiquement une seule fois via le coffre signé.

---

## 3. Contrôles, Ergonomie Mobile-First & i18n (`5` langues)

| Action | Clavier | Manette | Tactile / Mobile (`>= 44×44 px`) |
| :--- | :--- | :--- | :--- |
| **Déplacement** | ZQSD / Flèches | Stick gauche | `#pad` flottant bas-gauche (`touch-action: none`) |
| **Attaquer / Parer / Esquiver / Sort** | Touches combat | `LB` / `LB + RB` / boutons | Cluster pouce droit (`touch-action: manipulation`, `white-space: nowrap`) |
| **Cible / Verrouillage** | `T` (`Échap` relâche) | `Y` | Tap adversaire ou bouton `Cible` |
| **Couverture / Ordres** | `C` | Croix **Haut** | `Couvre-moi`, chips `Couvrir`/`Concentrer`/`Repli` |
| **Entrer porte (Colisée)** | `G` | — | Toucher **Entrer** |

- **Layouts `100dvh` vérifiés** : `← Arcade` docké dans `<header>` (`#portalSlot`, `position: static`, `min-height: 44px`, respect `?hud=0`). Portrait `390×844` : barre haute + arène ~50% + deck pouce dédié. Paysage `844×390` : arène `object-fit: contain` plein écran + contrôles flottants sans défilement ni découpe. `user-select: none` scopé au match/pad/canvas/boutons.
- **Marqueurs 4v4 épurés** : pastille de rôle + barre PV `3 px` pour les autres combattants ; libellé complet réservé à **`VOUS`** et **`CIBLE`**.
- **Localisation (`src/i18n/strings.mjs`)** : parité stricte **`5` langues × `173` clés** (`fr`, `en`, `es`, `ja`, `zh`), détection automatique `detectLang()`.
- **Correctifs P0 appliqués sur `Colisee_Lite` & `V18`** : `← Arcade` docké dans `<header>`, `env(safe-area-inset-*)`, `touch-action: manipulation` hors `#pad`/canvas, arrêt du `setInterval(schedule, 120)` audio quand muet/masqué, fit paysage `844×390`.

---

## 4. Systèmes, Économie, Skins & Équilibrage 4v4

### Terrains, Modes & Insignes
- **4 terrains** : `standard` (Colisée), `bridge` (Pont étroit, spawns symétriques `384 ± 118` épée / `± 149` arc), `pillars` (Crypte à 2 piliers symétriques `(342, 286)` / `(426, 371)` avec glissement tangentiel), `embers` (zone cyclique `12 s`).
- **Modes** : `1v1`, `2v2`, `4v4`, Crypte PvE (+ Gardien de jade), Pacte Duo IA, Défi hebdomadaire (rotation lundi `00 h UTC`), Fantôme J3, Tournoi local, **En ligne** (salons 6 caractères Team `A`/`B` & files `1v1/2v2/4v4`).
- **Skins PNG (IndexedDB `ashen-veil-skins-db`)** : `createSkinStore()` avec migration automatique depuis l'ancien `localStorage`, fallback `Map` mémoire en navigation privée/Node, validation magic bytes PNG + max `700 Kio` + dimensions **`192×192`**, **`768×768`** (4×4) ou **`1536×768`** (8×4, 32 cases).

### Matrice d'équilibrage 4v4 réelle — 120 matchs (`node server/ashen-veil/ashen-equilibrage.mjs`, post-symétrie)
Paramètres `squadBalance` : `bowDamage = 0.85`, `emberCooldown = 0.88`. Tick simultané en deux passes, `strafeSign` symétrique autour de `x = 384`, spawns `bridge` & piliers symétriques, glissement tangentiel piliers et ordre `cover` autonome IA.

| Scénario | Matchs | Victoires A | Victoires B | Égalités | Durée moy. | Déviations | Interceptions | Statut |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| Mirror (`standard`) | 6 | 50.0% | 50.0% | 0 | 4.51 s | 7.83 | 3.00 | `BALANCED` |
| Mirror (`bridge`) | 6 | 33.3% | 33.3% | 2 | 4.84 s | 8.83 | 2.33 | `OUTLIER(40-60)` (50/50 décidés) |
| Mirror (`pillars`) | 6 | 66.7% | 33.3% | 0 | 6.88 s | 9.33 | 2.33 | `OUTLIER(40-60)` |
| Mirror (`embers`) | 6 | 50.0% | 50.0% | 0 | 5.17 s | 8.17 | 2.83 | `BALANCED` |
| All Sword vs All Bow | 16 | 56.3% | 43.8% | 0 | 4.72 s | 9.00 | 3.13 | `WATCH(45-55)` |
| All Bow vs All Sword | 16 | 31.3% | 68.8% | 0 | 4.44 s | 9.25 | 2.69 | `OUTLIER(40-60)` |
| Plate/Broad vs Tunic/Light | 16 | 75.0% | 25.0% | 0 | 4.82 s | 10.00 | 3.25 | `OUTLIER(40-60)` |
| Bridge : Sword vs Bow | 16 | 37.5% | 62.5% | 0 | 3.62 s | 7.31 | 3.13 | `OUTLIER(40-60)` |
| Pillars : Sword vs Bow | 16 | 87.5% | 12.5% | 0 | 4.71 s | 9.25 | 2.81 | `OUTLIER(40-60)` |
| Embers : Sword vs Bow | 16 | 56.3% | 43.8% | 0 | 4.70 s | 9.81 | 2.81 | `WATCH(45-55)` |

> *Bilan post-correctif* : les miroirs sans jitter `standard` et `bridge` finissent exactement en **égalité symétrique (`result = 0`, `hpA === hpB`)**, `avgIntercepts` passe de **`0.00` → `2.33–3.25`** et les **`11/16` égalités** sur `pillars` (`85,69 s`) tombent à **`0` (`4,71 s`)**. Les écarts restants reflètent les archétypes (Armure lourde `Plate/Broad`, `Pillars` favorable mêlée).

---

## 5. Direction Artistique, Audio, PWA & Sécurité

- **9 WebP extraits (`docs/games/ashen-veil/assets/*.webp`, `384 896 B` total)** : `photoArena` (`96 860 B`), `bg` (`63 594 B`), `squadArt` (`172 798 B`), `bossArt` (`31 154 B`), `basalte` (`11 926 B`), `mur` (`3 996 B`), `pilier` (`2 158 B`), `ambre` (`1 212 B`), `ethere` (`1 198 B`) — tous vérifiés `RIFF...WEBP`.
- **Audio (`../../engine/audio-mixer.mjs`)** : sliders SFX / Musique indépendants, *ducking*, silence sur `blur`/`visibilitychange`/`pagehide`, arrêt du `setInterval(schedule, 120)` dès mute/suspension.
- **PWA (`manifest.json`, `favicon.svg`, `sw.js`)** : cache hors-ligne `25/25` ressources shell (HTTP/HTTPS uniquement ; contourne `/ws`, `/health`, `/arena-api`, `?hud=0`, non-GET).
- **Sécurité client & serveur** : **`innerHTML = 0`**, **`eval`/`new Function = 0`**, **0 CDN externe**, CSP stricte (`script-src 'self'`, `'wasm-unsafe-eval'` pour le noyau `fresnel`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, garde anti-traversal double-decode/`realpath`.

---

## 6. Intégration Technique VÆKTOR & Serveur PvP Autoritatif

| Couche | Statut vérifié (`#33`–`#35`) |
| :--- | :--- |
| **`VKP1` 4v4 (`src/core/vkp1-4v4.mjs` → `vkp1-codec.mjs`)** | **LIVE** — Préfixe `AV2.` (8 combattants + métadonnées JSON + payload binaire `VKP1`, **`8 960 B → 2 959 B` enveloppe `3,03×`, binaire `1 476 B` `6,07×`**), rétro-compatible 1v1 brut `VKP1`, caps `256 KiB` / `3 600` trames, rejet `NaN`, auto-chargement `?replay=`. |
| **Protocole Réseau (`src/net/protocol.mjs`)** | **LIVE** — Delta zigzag-varint nu à `20 Hz` (sans wrapper `"type":"snapshot"`, `ak` scalaire envoyé sur changement) : **`2,41–2,47 KiB/s/player`** vérifié 3/3 en live (`2 469–2 533 B/s`, `539–603 B/s` de marge sous `3 072 B/s` ; pure delta `2 320–2 383 B/s`), dérive max `x/y 0.050`, `a 0.0080 rad`, buffer d'interpolation `100 ms`, réconciliation client. |
| **Serveur RFC 6455 (`server/ashen-veil/ashen-server.mjs`)** | **LIVE (hors `docs/`)** — `60 Hz` `stepSquad`, buffer de rembobinage `10` ticks (`<= 120 ms`), **loadout verrouillé**, jetons de place **HMAC-SHA256**, grâce reconnexion **`30 s`** + relais bot, anti-AFK **`15 s`**, rate-limit **`90 msgs/s`** (`1008` sur flood), Elo `K = 24` (`1200` initial, `ASHEN_MMR_FILE` atomique), reçu SHA-256 `createComputeReceipt('ashen-match-result', ...)` (ex. vérifié `aaaeeff8f8c46d7a5185547843f12eb55aaa89330374a8aac70a6d68af1d1d72`). |
| **Client Résilient (`src/net/client-net.mjs`)** | **LIVE** — 1 seule sonde `GET /health` (`2 s` timeout, zéro spam retry), bascule gracieuse hors-ligne sur GitHub Pages (*« Serveur PvP hors ligne — Mode Local/IA disponible »*). |
| **Coffre Signé (`src/storage/vault.mjs` → `exact-numerics.mjs`)** | **LIVE** — Signatures synchrones FIPS 180-4 SHA-256, détection d'altération (`tampered: true`), store skins IndexedDB + migration legacy. |
| **Suite de tests (`engine/ashen-veil.test.mjs` & `ashen-verifier.mjs`)** | **LIVE** — `9/9 PASS` (`npm test` `100/100 PASS`) + E2E RFC 6455 `ashen-verifier.mjs` (`3/3 EXIT 0`, `ok: true`, `Origin` `403`, traversal `403`, triche loadout rejetée, HMAC falsifié rejeté, reconnexion avant mesure bande passante, flood `1008`). |

---

## 7. Intégration Portail Gold Saucer

| Paramètre Portail (`engine/portal-bridge.mjs`) | Valeur |
| :--- | :--- |
| **ID / Aile** | `ashen-veil` · `arena` (`featured: true`) |
| **Vignette Portail** | `docs/assets/demo-ashen-veil.png` (`841 084 B`, `1280×720`) |
| **Hooks `portal.emit` live** | Branchés sur `recordCryptVictory`, `stepArenaMatch`, `recordSquadOutcome` (bug `result === 1` corrigé via `computeSquadOutcome` !) et `feedback()` (`Colisee_Lite`/`V18`). |
| **Quêtes croisées** | `first_token`, `wing_explorer` (`arena`), `catalog_tourist`, `arena_champion`, `boss_slayer` (via `weekly && won` ou Gardien de jade / Crypte 3), `style_ascendant` |
| **`returnPos` & Overlay** | `← Arcade` docké dans `<header>` (`#portalSlot`, `>= 44px`, respect `?hud=0`). |

---

## 8. État Actuel, Dettes Techniques & Limites Honnêtes

- **Serveur hébergé** : le code Node.js est livré et vérifié en local/CI (`server/ashen-veil/`), mais GitHub Pages reste purement statique ; pour le PvP Internet public, déployer `ashen-server.mjs` (Fly.io / Railway, guide dans `server/ashen-veil/README.md`).
- **Asymétrie IA corrigée** : le tick simultané en deux passes, le strafe symétrique, la symétrie `bridge`/`pillars`, le glissement tangentiel sur piliers et l'ordre `cover` autonome IA éliminent le biais Équipe B (`Mirror standard/embers` `50/50`, `Mirror bridge` `2A/2B/2D`, `0` égalité `pillars`, `avgIntercepts` `2.33–3.25`).
- **Casse des codes d'erreur alignée (`#37`)** : `client-net.mjs:338-340` normalise `msg.code.toLowerCase()` pour gérer `session_expired`, `room_expired` et `room_not_found` (casse minuscule serveur ou majuscule), en purgeant le jeton `sessionStorage`.
- **Matériel physique** : la fluidité tactile réelle sur iPhone/Android (en particulier en 4v4 en ligne) reste à mesurer en conditions réseau extérieures.

---

## 9. Feuille de Route Production (P0 / P1 / P2) & Critères QA

| Priorité | Action | Critère d'acceptation |
| :--- | :--- | :--- |
| **P0** | ~~Extraction `sim.mjs` pur + 9 WebP + Fix P0 issue 4v4 & badges + UI 3 écrans + Serveur RFC 6455 + VKP1 4v4 + PWA + IndexedDB + i18n 5 langues + CI `ashen-veil-server`~~ | **FAIT (`#33`, `#34`, `#35`)** — `ashen-verifier.mjs` `EXIT 0`, `engine/ashen-veil.test.mjs` `8/8 PASS` |
| **P1** | ~~Corriger le biais Équipe B (ordre de mise à jour symétrique / alterné) + ajouter ordre `cover` autonome aux bots IA + limiter les égalités sur `pillars`~~ | **FAIT** — `Mirror standard/embers` `50/50`, `Mirror bridge` `2A/2B/2D`, `0` égalité `pillars`, `avgIntercepts` `2.33–3.25`, `npm test` `100/100` |
| **P1** | Déployer `ashen-server.mjs` derrière TLS (`wss://`) pour le PvP Internet + alimenter `ASHEN_ALLOWED_ORIGINS` | Ping `< 60 ms`, reconnexion `30 s` vérifiée sur 2 téléphones |
| **P2** | ~~Aligner la casse des codes d'erreur client↔serveur~~ (**FAIT `#37`**) · Test tactile physique iPhone/Android | `60 FPS` mesurés sur mobile |

**Budget `< 5 MiB`** : `Ashen_Veil_Arene_4v4.html` `27 867 B` (`0,027 MiB`), `ashen-app.mjs` `~135 KB`, `assets/squadArt.webp` `172 798 B` (plus gros asset), `ASHEN_VEIL_V18.html` `326 166 B`, `Ashen_Veil_Colisee_Lite.html` `213 216 B` — **100% conforme `< 5 MiB`**.
