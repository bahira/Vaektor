# GDD 07 — Son Goku SSJ4 (`×10 Kamehameha Showcase`)

> **Aile Gold Saucer** : Colisée & Combats (`arena`) · **ID Catalogue** : `goku-ss4` · **Badge** : `Beam Arena`

---

## 1. Fiche d'identité & Pitch

| Attribut | Valeur vérifiée dans le dépôt |
| :--- | :--- |
| **Titre** | `Son Goku SSJ4 — ×10 Kamehameha · VÆKTOR SE(3)` |
| **Statut actuel** | Playable / Démonstrateur VFX & destruction progressive interactive (avec export `goku_ss4.glb` `897 868 B` inclus) |
| **Stack technique** | Three.js (vendor) + `EffectComposer` (`UnrealBloomPass`, `ShaderPass`, `OutputPass`) + `docs/vaektor.wasm` (11 054 B, 0 import) + Web Audio + voix JP |
| **URL relative (`docs/`)** | [`goku-ss4.html`](../goku-ss4.html) |
| **Modules sources** | `docs/goku-ss4.html` (`13 077 B`), `docs/goku-ss4-engine.mjs` (`68 221 B`), `docs/goku-ss4-destruction.mjs` (`55 661 B`), `docs/goku-ss4-audio.mjs` (`38 824 B`), `docs/goku-ss4-mesh.mjs` (`64 677 B`), `docs/goku_ss4.glb` (`897 868 B`) |
| **Public cible** | Fans Dragon Ball GT / VFX temps réel, ingénieurs rigging anime / destruction procédurale / audio synthétique |
| **Mots-clés** | `destruction`, `beam`, `audio`, `arena` |

**Pitch** : Vitrine technique dédiée au **×10 Kamehameha** (ou *Classic Blue*) de **Son Goku SSJ4** sculpté procéduralement (*cel-shading*, contours encre *inverted-hull*, yeux alpha `512×256`), animé sur `31` os `SE(3)` avec **IK analytique 2 os** verrouillant les mains sur la sphère d'énergie, et creusant un **cratère volcanique déformé sur GPU** avec `224` débris destructibles.

---

## 2. Piliers de design & Boucle de gameplay

### Piliers
1. **Zéro allocation GC par frame** : `vkBatch = vk.createBatch(64)` pilote l'ensemble des 31 os et des 224 blocs destructibles via `vaektor_se3_exp_batch`.
2. **Double palette iconique** : `crimson` (`×10 CRIMSON` / 十倍かめはめ波) et `blue` (`CLASSIC BLUE` / かめはめ波).
3. **Destruction persistante ou reconstructible** : option `persistBtn` (`OFF`/`ON`) et bouton `rebuildBtn` (`REBUILD`) réassemblant en douceur le canyon.

### Timeline (`CYCLE = 10.5 s` dans `goku-ss4-engine.mjs`)

```mermaid
flowchart LR
  I["0.00–0.30 s\nBattle Idle"] --> C["0.30–3.12 s\nCharge (Mains IK sur l'orbe)"]
  C --> V["3.12–3.35 s\nVacuum Inhale\n(silence + aspiration)"]
  V --> F["3.35–3.60 s\n×10 Thrust & Recoil"]
  F --> B["3.60–7.35 s\nBlast & Tranchée GPU\n(224 débris propulsés)"]
  B --> D["7.35–10.5 s\nFade & Rebuild / Loop"]
```

---

## 3. Contrôles & Ergonomie

| Action | Contrôle exact (`goku-ss4.html`) | URL Param |
| :--- | :--- | :--- |
| **Caméras** | `auto`, `hero`, `impact`, `close`, `front`, `side` (`free` au drag `OrbitControls`) | `?cam=` |
| **Mode énergie** | `data-mode`: `crimson` / `blue` | `?mode=` |
| **Tirer / Reconstruire / Boucle** | `fireBtn` (`⚡ KAMEHAMEHA`), `rebuildBtn` (`REBUILD`), `loopBtn` (`LOOP`) | `?t=` (verrouillage QA) |
| **Destruction persistante** | `persistBtn` (`OFF`/`ON`) | — |
| **Audio / OST / FX** | `audioBtn` (`ENABLE AUDIO`), `ostBtn` (`ON`), `fxBtn` (`FX`) | — |
| **HUD** | `btnHudToggle` | `?hud=0`, `?preview=1` |

*Mobile* : FOV adaptatif `adaptiveFovDeg(40, aspect)` (plafond `72°`), DPR plafonné à `1.5` (`pointer: coarse`) ou `1.75` (desktop).

---

## 4. Systèmes, Économie & Contenu

- **Rig procédural Goku SSJ4 (`goku-ss4-mesh.mjs`)** : queue segmentée (6 segments), crinière noire, torse sculpté + fourrure cramoisie, yeux haute résolution `512×256` avec liner rouge GT, mâchoire articulée, mains à 5 doigts.
- **Destruction progressive (`goku-ss4-destruction.mjs`)** :
  - Grille de sol `PlaneGeometry(78, 78, 136, 136)` déformée avec piédestal plat (`r < 0.72`) pour ancrer les bottes.
  - `224` dalles/blocs de basalte, piliers de canyon, clé de voûte, monolithes, cailloux en lévitation sous Ki.
  - Textures de fumée procédurales (`128×128`) et PRNG `mulberry32(42077)`.
- **Asset 3D exporté** : `docs/goku_ss4.glb` (`897 868 B`, testable par `docs/vaektor-glb.mjs` et `engine/glb.test.mjs`).
- **Paramètres défaut** : `energy = 1.15`, `destrPower = 1.25`, `bloomStrength = 0.68`, `speed = 1.0`.

---

## 5. Direction Artistique, Shaders & Audio

- **DA** : Ciel de tempête apocalyptique (`BackSide` `ShaderMaterial`), brouillard `0x0b050d` (`0.020`), tone mapping `ACESFilmic` (`0.94`), `shadowMap.enabled = false` pour fluidité maximale.
- **Audio (`goku-ss4-audio.mjs`)** : synthétise aura continue (2 oscillateurs + vent filtré), montée en charge (LFO), rayon (formant + drone), tranchée, + décodage des MP3 JP (`kamehameha-charge-jp.mp3`, `juubai-charge-jp.mp3`, `kamehameha-blast-jp.mp3`, `ost-ssj4-boss-battle.mp3`) avec repli `SpeechSynthesis` (`ja-JP`) et formants synthétiques.

---

## 6. Intégration Technique VÆKTOR

- **`docs/vaektor.wasm`** : pilotage `vaektor_se3_exp_batch` (squelette 31 os + 224 débris destructibles).
- **`docs/vaektor-glb.mjs`** : compatibilité directe avec `docs/goku_ss4.glb`.
- **Non intégrés** : `VKP1`, `XL v2.0.0`, `receipts`.

---

## 7. Intégration Portail Gold Saucer

| Paramètre Portail | Valeur |
| :--- | :--- |
| **ID / Aile** | `goku-ss4` · `arena` |
| **Récompense (`rewardGp`)** | `75 GP` |
| **Hook `portal.emit` live (`#22`)** | Pilule `← Arcade` (`bottom-left`, relevée `58px` mobile/paysage, respecte `?hud=0`/`?preview=1`). Émet `complete` (`×10 Kamehameha Climax`) sur transition `#statusPill` `data-state: fire → !fire`, gardé par `climaxReported` (reset sur `#fireBtn` manuel ; ignoré si `?t=`/`?preview=1`). |
| **Quêtes croisées** | `first_token`, `wing_explorer` (`arena`), `catalog_tourist` |
| **Vignette Portail** | `docs/goku-ss4-preview.png` (vérifiée par `@arcade-hub` `#8`/`#25`). |

---

## 8. État Actuel, Dettes Techniques & Limites Honnêtes

- **Showcase VFX non compétitif** : pas d'ennemi actif, pas de PV ni de condition de défaite.
- La tranchée de `136×136` sommets et le `bloomStrength: 0.68` peuvent solliciter les GPU mobiles d'entrée de gamme.
- ~~Pas encore d'intégration `portal-bridge.mjs`.~~ → **FAIT (`#22`)** dans `docs/goku-ss4.html` (`goku-ss4-engine.mjs` laissé intact).

---

## 9. Feuille de Route Production (P0 / P1 / P2) & Critères QA

| Priorité | Action | Critère d'acceptation |
| :--- | :--- | :--- |
| **P0** | ~~Brancher `portal-bridge.mjs` (`mountPortalReturnButton` + événement climax)~~ | **FAIT (`#22`)** — `climaxReported` + respect `?hud=0`/`?preview=1` |
| **P1** | Ajouter un **mode cible / score de destruction** (pourcentage de rochers pulvérisés en 1 tir) | Score envoyé au Portail et signé |
| **P2** | Preset `goku_ss4.glb` partageable dans `vaektor-engine-lab.html` (pipeline WebGL2 sans Three.js) | Parité visuelle DQS + PBR |

**Budget `< 5 MiB`** : `goku_ss4.glb` `897 868 B` (~0,86 MiB), tous les `.mjs` `< 70 Ko` — **conforme `< 5 MiB`**.
