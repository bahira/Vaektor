# GDD 13 — HELIOS-IX · Autonomous Orbital Foundry

> **Aile Gold Saucer** : Simulateurs & Labo SE(3) (`lab`, `featured`) · **ID Catalogue** : `helios-showcase` · **Badge** : `Photoreal XL`

---

## 1. Fiche d'identité & Pitch

| Attribut | Valeur vérifiée dans le dépôt |
| :--- | :--- |
| **Titre** | `HELIOS-IX · Autonomous Orbital Foundry` |
| **Statut actuel** | Playable & vérifié (**boucle visuelle 4 passes**, `0` erreur console/page/HTTP, `0` overflow, `9/9` Gold Saucer) |
| **Stack technique** | Raw WebGL2 sur mesure (**0 Three.js**, **0 CDN**) + `vaektor.wasm` (`11 054 B`, `0` imports) + `vaektor-xl-simd.wasm` (`2 879 B`, `0` imports, `8 192` drones zero-copy) + modules `docs/engine/*` (`camera-director`, `cloth`, `particles`, `se3-mitm`, `exact-numerics`, `hitboxes`, `portal-bridge`) |
| **URL relative (`docs/`)** | [`helios-showcase.html`](../helios-showcase.html) |
| **Miniature (`< 5 MiB`)** | [`docs/assets/demo-helios-showcase.png`](../assets/demo-helios-showcase.png) (`1280×720`, HUD-free) |
| **Modules sources** | `docs/helios-showcase.html`, `docs/helios-showcase/{app,audio,geometry,renderer,shaders,sim,textures}.mjs` |
| **Récompense Portail** | `80 GP` (`featured: true`, hooks `play` au chargement et `complete` au premier `SURGE` ou `X-RAY`) |
| **Public cible** | Architectes moteur, ingénieurs WebGL2 / WASM / XL SIMD128, démonstrations techniques temps réel |
| **Mots-clés** | `webgl2`, `photoreal`, `xl-simd128`, `lab` |

**Pitch** : Vitrine photoréaliste **100 % IP originale** mettant en scène une fonderie orbitale cathédrale suspendue face à la Terre : cœur de fusion corps noir encerclé par 3 anneaux cardan, 4 bras robotisés `6-DOF` avec pistons et pinces 3 doigts, essaim de **`8 192` drones `drone_pro`** piloté en zero-copy par **`XL v2.1.0` WASM32 SIMD128**, bannières de sécurité `XPBD`, sol basalte humide à réflexions planaires et rides de pluie.

---

## 2. Architecture Rendu & Simulation

| Couche | Module | Capacités actives |
| :--- | :--- | :--- |
| **Textures PBR procédurales** | `textures.mjs` | `5` jeux `512×512` mipmappés RGBA8 (`floor`, `titanium`, `kapton`, `carbon`, `fabric`), zéro fetch réseau |
| **Géométrie hard-surface** | `geometry.mjs` | `9` builders purs Node-safe : hangar scellé (6 arches nervurées, passerelles, grue, hublot 12 pans), piédestal octogonal, stator tokamak 12 segments, cœur/enveloppe, cardans, bras `6-DOF`, pinces et `drone_pro` chanfreiné (`4.85 cm`) |
| **Shaders GLSL ES 3.00** | `shaders.mjs` | `25` exports : ombres PCF `2048px`, réflexions planaires sol mouillé + rides de pluie + fondu périmétrique `floorRadFade`, Cook-Torrance GGX + clearcoat + Toksvig AA, cœur corps noir + arcs magnétiques, SSS rétro-éclairé, essaim `32 B/inst`, étincelles allongées, X-Ray `SE(3)`, SSAO demi-résolution + flou bilatéral, god-rays volumétriques `32` pas, Dual-Kawase HDR bloom + flare anamorphique, Bokeh DoF + ACES + grain, Terre orbitale + nuages + lumières nocturnes |
| **Renderer Raw WebGL2** | `renderer.mjs` | `createHeliosRenderer`, fallback `RGBA16F→RGBA32F→RGBA8` & `DEPTH_COMPONENT24→16`, 4-slot ring VBO, `4` ambiances (`storm-gold`, `cyber-rain`, `solar-foundry`, `cleanroom`) |
| **Simulation VÆKTOR** | `sim.mjs` | `vaektor.wasm` FP64 (`‖J·J⁻¹−I‖ = 3.47e-17..3.33e-16`), `vaektor-xl-simd.wasm` (`8 192` drones, `100–400 µs`), `se3-mitm.mjs` (`93.8%` élagué, `0` misses), `exact-numerics.mjs` (`freivaldsPass: true`, `kulischErr: 0`), `hitboxes.mjs` (`0` collisions), `cloth.mjs` (`630` verts, stretch `0.0081–0.0254`), `particles.mjs` (étincelles soudage + vapeur cryo + `260` gouttes + `180` étincelles surge), `camera-director.mjs` (`5` plans) |
| **Audio procédural** | `audio.mjs` | Synthétiseur Web Audio zéro-asset (bourdonnement réacteur, pluie orbitale, impulsion `SURGE`) |
| **UI & Portail** | `app.mjs` + `helios-showcase.html` | `100dvh`, dock compact (`< 7%` mobile), tiroir télémétrie repliable, API `window.__helios`, réécriture dynamique de `.hud-back` (`ARCADE`) si `?portal=`/`?return=` présent (zéro pilule supplémentaire qui risquerait de chevaucher sur mobile) |

---

## 3. Contrôles, UX Desktop & Mobile

- **5 plans caméra** : `ORBIT` (spline `C²` `SE(3)`), `HERO` (cœur + bras), `FLOOR` (reflets humides rasants), `CRANE` (plongée symétrique), `FREE` (orbite libre tactile/souris).
- **4 ambiances lumineuses** : `STORM` (`storm-gold`), `CYBER` (`cyber-rain`), `SOLAR` (`solar-foundry`), `CLEAN` (`cleanroom`).
- **Actions** : `SURGE` (`Space`), `X-RAY` (`X`), `AUDIO`, bascule HUD (`H`), tiroir télémétrie (`I`).
- **API QA `window.__helios`** : `ready`, `setTime(t)`, `setShot(idx)`, `setMood(id)`, `setXray(bool)`, `setSurge(val)`, `triggerSurge()`, `pause()`, `resume()`.
- **Couverture HUD mesurée (Pass 3)** : **`3.44%`** desktop (`1280×720`, télémétrie `3.59%`), **`5.5%`** portrait (`390×844`, `4.86%`), **`6.27%`** landscape (`844×390`, `6.14%`), `hOverflow: false`, `overlaps: 0`, `clipped: 0`.

---

## 4. Boucle Visuelle Vérifiée (Pass 1 → Pass 4)

| Passe | Archive / Sortie | Gains majeurs |
| :---: | :--- | :--- |
| **Pass 1** | `helios_pass1.xsv1` (hors git) | Détection `precision highp int` (`uMode`), adaptateur 6-vec `exp`, FOV deg→rad, scellement hangar, cloth stretch `0.4222 → 0.008–0.025` |
| **Pass 2** | `helios_pass2.xsv1` (hors git) | Désencombrement Bras #0 (`shot=1`), cadrage `FLOOR`, rivets pleins, Terre nocturne nette, bannières chevron |
| **Pass 3** | `helios_pass3.xsv1` (`9 334 678 B`, ratio `0.5627`, `psnr: inf`) | Validation complète : `0` erreur console/page/HTTP, `110–111` draws, `382 254–382 710` tris, reflet `832×468` |
| **Pass 4** | `docs/assets/demo-helios-showcase.png` + captures `pass4_*.png` (hors git) | Étincelles de surge allongées elliptiques (`sz*0.42 × sz*2.55`), fondu radial `floorRadFade` bord droit sol humide, équateur cœur dégagé (`band === 1`) |

---

## 5. Limites Honnêtes & Feuille de Route

- **Limites actuelles** : mesures headless effectuées sous SwiftShader (rasterisation CPU WebGL2, `fps: 0` en mode `?t=` figé) ; l'absence de `MSAA` actif dans les passes offscreen sous SwiftShader laisse un léger crénelage sur les arêtes fines (contournable avec `MSAA 4×` sur GPU matériel). Le kernel `vaektor-swarm-f32.wgsl` n'est pas encore branché en compute WebGPU dans HELIOS-IX (WASM32 SIMD128 actif par défaut).
- **P0 (fait)** : intégration Gold Saucer `9/9`, hooks `play`/`complete` sans collision HUD, suite dédiée `engine/helios-showcase.test.mjs`, entrée `EXAMPLES_CATALOG_JSON.liveDemos` MCP.
- **P1** : bascule optionnelle **WebGPU compute** (`docs/vaektor-swarm-f32.wgsl`) pour porter l'essaim à `32 768+` drones avec fallback automatique vers `vaektor-xl-simd.wasm`.
- **P2** : export de séquence caméra / replay `VKP1` depuis l'API `window.__helios` et onglet de profilage GPU/WASM en direct dans le tiroir télémétrie.
