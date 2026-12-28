# GDD 03 — Ashen Veil (`Colisée, Crypte et Arène 4v4`)

> **Aile Gold Saucer** : Colisée & Combats (`arena`) · **ID Catalogue** : `ashen-veil` · **Badge** : `4v4 Coliseum`

---

## 1. Fiche d'identité & Pitch

| Attribut | Valeur vérifiée dans le dépôt & pack de récupération |
| :--- | :--- |
| **Titre** | `Ashen Veil · Colisée, Crypte et Arène` (+ variantes `Colisee Lite` et `La Crypte V18`) |
| **Statut actuel** | Playable (3 builds HTML autonomes intégrés dans `docs/games/ashen-veil/` ; **serveur Node.js absent** du pack récupéré) |
| **Stack technique** | HTML/CSS/Canvas 2D pur + Web Audio / vibrations + `localStorage` + export vidéo vertical `MediaRecorder` (`540×960`) |
| **URL relative (`docs/`)** | [`games/ashen-veil/Ashen_Veil_Arene_4v4.html`](../games/ashen-veil/Ashen_Veil_Arene_4v4.html) (compagnons : `Ashen_Veil_Colisee_Lite.html`, `ASHEN_VEIL_V18.html`) |
| **Sources d'origine** | `PACK_JEUX_RECUPERATION_2026-12-27/_extracted/04_Ashen_Veil/ASHEN_VEIL/` (copiés vers `docs/games/ashen-veil/` — 4 fichiers, `1,17 MiB` total : `Ashen_Veil_Arene_4v4.html` `675 103 B`, `Ashen_Veil_Colisee_Lite.html` `210 296 B`, `ASHEN_VEIL_V18.html` `323 246 B`, `Ashen_Veil_Guide_Monde.md` `11 826 B`) |
| **Public cible** | Amateurs d'arène tactique top-down (PvE boss/duel & 4v4 escouade), joueurs manette & mobile |
| **Mots-clés** | `4v4`, `arena`, `tactics`, `coliseum` |

**Pitch** : Jeu d'action-arène médiéval-obscur où le joueur explore le **Colisée** via trois portes (**Crypte PvE**, **Pacte Duo IA**, **Arène 4v4**) avec épée/arc/sorts, parades déviantes, ordres tactiques d'escouade, défis hebdomadaires, fantôme personnel enregistré et export replay vertical 9:16.

---

## 2. Piliers de design & Boucle de gameplay

### Piliers
1. **Combat précis à tampon d'entrées (*input buffering*)** : `attack: 150 ms`, `cast: 150 ms`, `dash: 110 ms`, `parry: 90 ms` au pas fixe `1/60 s`.
2. **Lisibilité tactique immédiate** : tracé pointillé au sol pour la portée de frappe ; arc **bleu** = déviation à l'arme, **doré** = blocage bouclier, **vert** = interception alliée ; orbe déviée = **turquoise**.
3. **Progression PvE séparée du PvP** : les styles débloqués par Sceaux et Pactes (*Veilleur*, *Avant-garde*) sont **exclus du 4v4** pour préserver l'équité compétitive.

### Core Loop

```mermaid
flowchart LR
  H["Colisée · Exploration\n(Portes rayon 52 u)"] --> G1["Crypte (PvE)\n3 rencontres + Passage Gardien de jade"]
  H --> G2["Pacte (Duo IA)\n2 épreuves d'orbes"]
  H --> G3["Arène 4v4\n(J1, J2, IA A1-A2 vs J3, J4, IA B1-B2)"]
  G1 --> R["Récompenses locales\n(Sceaux → style Veilleur, Insigne jade)"]
  G2 --> P["Récompenses locales\n(Pactes → style Avant-garde)"]
  G3 --> X["Replay 8 s + Export 540×960\n+ Fantôme J3 + Défi hebdo"]
  R --> H
  P --> H
  X --> H
```

### Règles exactes vérifiées (`Ashen_Veil_Guide_Monde.md` & HTML)
- **Portes du Colisée (`worldGates`, `gateReach = 52`)** : `crypt` (`205, 270`), `pact` (`384, 216`), `arena` (`563, 270`). Interaction : **G** ou bouton tactile **Entrer**.
- **Rencontres Crypte (`cryptEncounters`)** :
  1. *Garde des cendres* (`100 PV`)
  2. *Sentinelle des runes* (`130 PV`, pattern `burst`) — restaure jusqu'à `30 PV` après les 2 premières victoires ; une rune secrète au sud-est `(606, 397)` ouvre le passage du **Gardien de jade**.
  3. *Veilleur du basalte* (`185 PV`, pattern `charge`) — rapporte un sceau local.
- **Armes & Sorts (`weapons` & `spells`)** :
  - `sword` : portée `105`, dégâts `16`, cooldown `0.46 s`, windup `0.075 s`, push `15`.
  - `bow` : portée `330`, dégâts `19` (`×0.85` en 4v4), cooldown `0.54 s`, windup `0.12 s`, push `8`.
  - `ember` : vitesse `435`, portée `480`, rayon `59`, dégâts `39`, cooldown `1.72 s` (`×0.88` en 4v4).
  - `arcane` : vitesse `625`, portée `540`, rayon `36`, dégâts `30`, cooldown `1.28 s`.
- **Styles PvE** : *Équilibré* (défaut) ; **Veilleur** (1 sceau : parade `+45 ms`, esquive `+160 ms` CD) ; **Avant-garde** (1 pacte : esquive `+18 ms` / CD `−140 ms`, récupération attaque `+65 ms`).
- **Ordres d'escouade (recharge partagée `8 s`)** : *Protéger*, *Concentrer ma cible*, *Repli allié* / **Couvre-moi** (intercepte 1 projectile pendant `2 s`).

---

## 3. Contrôles & Ergonomie

| Action | Clavier | Manette | Tactile / Mobile |
| :--- | :--- | :--- | :--- |
| **Entrer porte / zone** | `G` | — | Toucher **Entrer** |
| **Verrouiller / parcourir cible** | `T` (relâcher : `Échap`) | `Y` | Toucher un adversaire ou bouton **Cible** |
| **Couverture alliée (`Couvre-moi`)** | `C` | Croix directionnelle **Haut** | Bouton **Couvre-moi** |
| **Parade arme / bouclier** | Touches combat duel/4v4 | `LB` (arme) / `LB + RB` (bouclier) | Bouton dédié |
| **Déplacement** | ZQSD / Flèches | Stick gauche | Joystick flottant bas-gauche |
| **Assistances IA (4v4 hors défi hebdo)** | Option *Déplacement IA* & *Défense IA* | Idem | Idem (attaque/sort restent manuels) |

*Duels* : **Exercice de parade** lance un scénario fixe avec bouton **Rejouer**.

---

## 4. Systèmes, Économie & Contenu

### Terrains d'arène 4v4 (`terrainLabels` & `weekConfig`)
| ID | Nom | Spécificité mécanique vérifiée |
| :--- | :--- | :--- |
| `standard` | Colisée | Arène ouverte par défaut |
| `bridge` | Pont étroit | Restreint le placement (`x=235/530`, `y=293+56*slot`) |
| `pillars` | Crypte à piliers | 2 piliers `(342, 286)` et `(429, 371)` bloquant les projectiles |
| `embers` | Colisée des braises | Zone cyclique toutes les `12 s` annonçant l'impact avant dégâts |

### Modes Bonus & Récompenses locales
- **Défi hebdomadaire** : rotation automatique le lundi à `00 h UTC` (terrain parmi `bridge`, `pillars`, `embers` et arme imposée). Enregistre meilleur temps & record de déviations.
- **Fantôme J3** : débloqué après un 4v4 d'entraînement manuel avec ≥ `4 s` de commandes enregistrées.
- **Insignes (`trophyColors`)** : `silver` (`#c5e3f8`, défi hebdo), `gold` (`#f8ca64`, 3 déviations en un match), `jade` (`#6de5bd`, Gardien de jade).
- **Tournoi local** : *Veilleur cendré*, *Sentinelle de basalte*, *Champion du Colisée* (165 PV épée ; boss Crypte final annoncé 230 PV dans le texte UI du duel).

### Équilibrage 4v4 vérifié (120 matchs avant / 120 après)
Paramètres retenus (`squadBalance`) : **`bowDamage = 0.85`** (−15%), **`emberCooldown = 0.88`** (−12%).

| Confrontation | Avant | Après (`0.88`) | Durée moy. après |
| :--- | ---: | ---: | ---: |
| Fer – Mixte | 8/20 | **12/20** | 12,5 s |
| Fer – Distance | 7/20 | **6/20** | 30,4 s |
| Fer – Arcanes | 10/20 | **11/20** (1 égalité) | 63,9 s |
| Mixte – Distance | 10/20 | **10/20** | 19,3 s |
| Mixte – Arcanes | 13/20 | **12/20** | 43,2 s |
| Distance – Arcanes | 17/20 | **11/20** | 50,0 s |

*Note post-refonte des contrôles (input buffering)* : nouvelle série de 120 matchs → **Fer 9/20 vs Distance**, **Distance 10/20 vs Arcanes**, **Mixte 15/20 vs Arcanes**. Un essai à `emberCooldown = 0.83` a été **rejeté** (Mixte passait à 17/20 vs Arcanes) ; `0.88` a donc été conservé.

### Spécification Skins PNG personnalisés (`max 700 Kio`, orientés à droite)
| Format | Découpage exact |
| :--- | :--- |
| **`192 × 192`** | 1 pose fixe |
| **`768 × 768`** | 4×4 : marche épée, actions épée, marche arc, actions arc |
| **`1536 × 768`** | 8×4 (32 cases) : `0–1` garde, `2–7` marche, `8–10` préparation, `11–15` frappe/récupération, `16–20` parade, `21–24` esquive, `25–28` sort, `29–31` recul |

---

## 5. Direction Artistique, Shaders & Audio

- **DA** : Gravure sombre médiévale (palette `#111018`, or `#ffdf9f`, acier `#c5e3f8`, jade `#6de5bd`), typographie `Georgia` + `system-ui`. **16 dessins originaux** intégrés pour le chevalier et l'archer (8 poses chacun, pieds alignés sur repère commun).
- **Option de réduction des effets** : conserve les indicateurs tactiques tout en atténuant secousses et particules.
- **Replay vertical** : enregistre les **8 dernières secondes** et exporte en **540 × 960** (MP4/WebM via `MediaRecorder`, muet).
- **Audio** : sons et vibrations (`playSquadCue`) ; pas de pistes musicales lourdes embarquées.

---

## 6. Intégration Technique VÆKTOR

| Couche | État actuel | Feuille d'upgrade VÆKTOR |
| :--- | :--- | :--- |
| **`SE(3)` / `vaektor.wasm`** | Aucun (jeu 2D pur) | Option future pour animation 2.5D/caméra replay |
| **`VKP1` (`engine/vkp1-codec.mjs`)** | **INTÉGRÉ LIVE (`#24`)** — Encode/décode les poses `(hero, boss)` `SE(2)⊂SE(3)` `[cos(a/2), 0, 0, sin(a/2), x, y, hp]` (`stepRotation: 1e-4`, `stepTranslation: 0.1`, `delta: true`) dans le panneau *Journal et replay du duel* (`#exportVkp1`, `#importVkp1`, `#vkp1Data`, `#vkp1Status`) avec lecture Canvas live. **Mesure Playwright réelle : magic `[86,75,80,49]` (`VKP1`), `560 B → 115 B` (`4,87×`), 5 trames / 10 poses décodées.** |
| **`engine/rpg-systems.mjs`** | Maîtrise épée/arc + sceaux/pactes en `localStorage` | Aligner le tracking de succès/insignes sur les événements Portail |
| **`receipts` (`exact-numerics.mjs`)** | Non branché | Signer les temps records du **Défi hebdomadaire** et le score 4v4 |

---

## 7. Intégration Portail Gold Saucer

| Paramètre Portail (`engine/portal-bridge.mjs`) | Valeur |
| :--- | :--- |
| **ID / Aile** | `ashen-veil` · `arena` (`featured: true`) |
| **Vignette Portail** | `docs/assets/demo-ashen-veil.png` (`841 084 B`, `1280×720`) |
| **Hooks `portal.emit` live (`#24`)** | `recordCryptVictory()` (*Gardien de jade* `boss_defeated` `65 GP`, étape 3 `boss_defeated` `55 GP`, étapes 1–2 `win` `25 GP`) ; `stepArenaMatch()` (pacte/duel) ; `recordBonusResult()` (4v4 + défi hebdo) ; `feedback()` dans les 3 HTML. Vérifié live : **`gp=65`, `arena_champion=1`, `boss_slayer=1`**. |
| **Perf mobile & Audio (`#24`)** | Skip `frame()` si `document.hidden`, suspension audio sur `blur`/`pagehide`, `canvas.dataset.dprCap` (`<= 1.5` tactile, `<= 2` desktop). |
| **Quêtes croisées** | `first_token`, `wing_explorer` (`arena`), `catalog_tourist`, `arena_champion`, `boss_slayer`, `style_ascendant` |
| **`returnPos` & Overlay** | Bouton `← Arcade` injecté via `../../engine/portal-bridge.mjs` dans les 3 HTML (`Ashen_Veil_Arene_4v4.html`, `Colisee_Lite`, `V18`). |

---

## 8. État Actuel, Dettes Techniques & Limites Honnêtes

> [!WARNING]
> **Limite majeure vérifiée** : `Ashen_Veil_Guide_Monde.md` documente un kit serveur (`Ashen_Veil_Server.mjs`, `Ashen_Veil_Verifier.mjs`, `Ashen_Veil_Equilibrage.mjs`), mais **ces fichiers Node.js ne sont PAS présents** dans le pack récupéré (`README_RECUPERATION.txt` ne contient que les 3 HTML autonomes + le guide). Le multijoueur réseau par salons/invitations (`?salon=XXXXXX&equipe=B`) est donc **non opérationnel** en l'état dans l'hébergement statique `docs/`.

- **Autres limites honnêtes** :
  - Export vidéo `MediaRecorder` dépendant du navigateur (muet, repli lecture interne si encodage absent).
  - Les skins personnalisés restent stockés uniquement en `localStorage` local (limite ~5 Mo navigateur, 700 Kio max par PNG).
  - La composition *Distance* reste favorisée face à *Fer* (`6/20` en pré-refonte, `9/20` post-refonte).
  - Aucune mesure de latence réelle ni validation tactile physique iPhone documentée après intégration Portail.

---

## 9. Feuille de Route Production (P0 / P1 / P2) & Critères QA

| Priorité | Action | Critère d'acceptation |
| :--- | :--- | :--- |
| **P0** | ~~Injection `mountPortalReturnButton` + hooks GP/quêtes + VKP1 replay + cap DPR~~ | **FAIT (`#24`)** — `VKP1 4,87×`, `arena_champion=1`, `boss_slayer=1`, `dprCap=1.5` |
| **P1** | Reconstruire `Ashen_Veil_Server.mjs` (Node 22/24, WebSocket/HTTP, zéro dep) + `Ashen_Veil_Verifier.mjs` & `Equilibrage.mjs` | Tests salons/file 4 humains/reconnexion PASS en CI locale |
| **P2** | Étendre le replay **`VKP1`** aux 8 combattants 4v4 + valider tactile iPhone | Scrubbing frame-par-frame 4v4 + mesure FPS mobile réelle |

**Budget `< 5 MiB`** : `Ashen_Veil_Arene_4v4.html` `675 103 B` (`0,64 MiB`), `ASHEN_VEIL_V18.html` `323 246 B` (`0,31 MiB`), `Ashen_Veil_Colisee_Lite.html` `210 296 B` (`0,20 MiB`), `Ashen_Veil_Guide_Monde.md` `11 826 B` — **100% conforme `< 5 MiB`** (`1,17 MiB` total).
