# GDD 14 — AETHER DRIFT · SE(3) Orbital Interceptor

> **Aile Gold Saucer** : Colisée & Combats (`arena`, `featured`) · **ID Catalogue** : `aether-drift` · **Badge** : `3D SE(3) Action`

---

## 1. Fiche d'identité & Pitch

| Attribut | Valeur vérifiée dans le dépôt |
| :--- | :--- |
| **Titre** | `AETHER DRIFT · SE(3) Orbital Interceptor` |
| **Statut actuel** | Playable & vérifié (**1er jeu d'action 3D zéro-Three.js de VÆKTOR**, `10/10` Gold Saucer, `0` erreur console/page/HTTP) |
| **Stack technique** | Raw WebGL2 HDR (`0`-Three.js, `0`-CDN) + `vaektor.wasm` (`11 054 B`, `0` imports) + `vaektor-xl-simd.wasm` (`2 879 B`, `0` imports, `2 048` drones/éclats zero-copy) + `hitboxes.mjs`, `particles.mjs`, `rpg-systems.mjs`, `vkp1-codec.mjs`, `exact-numerics.mjs`, `portal-bridge.mjs` |
| **URL relative (`docs/`)** | [`aether-drift.html`](../aether-drift.html) |
| **Miniature (`< 5 MiB`)** | [`docs/assets/demo-aether-drift.png`](../assets/demo-aether-drift.png) (`1280×720`, HUD-free) |
| **Modules sources** | `docs/aether-drift.html`, `docs/aether-drift/{app,audio,geometry,renderer,shaders,sim}.mjs` |
| **Récompense Portail** | `100 GP` (`featured: true`, `play` au lancement + `boss_defeated` sur victoire contre `AEGIS-ZERO`) |
| **Public cible** | Joueurs arcade desktop/mobile, ingénieurs WebGL2 / `SE(3)` / `VKP1` |
| **Mots-clés** | `3d`, `arcade`, `webgl2`, `xl-simd128`, `vkp1`, `arena` |

**Pitch** : *Rail-shooter* orbital 6-DOF nerveux propulsé nativement par la totalité de la pile VÆKTOR : pilotage par courbe géodésique `SE(3)`, tonneau/boost avec i-frames, portes énergétiques combo (`D → SSS`), destruction des drones **Aegis Sentinel** en éclats rigides `XL SIMD128` (`2 048` instances zero-copy), boss **AEGIS-ZERO** à **4 pylônes bouclier destructibles**, **replay instantané `VKP1`** et **reçu cryptographique FIPS 180-4 SHA-256** exportable.

---

## 2. Architecture Technique

| Couche | Module | Capacités |
| :--- | :--- | :--- |
| **Géométrie procédurale** | `geometry.mjs` | `8` builders Node-safe : intercepteur delta 6-DOF, porte octogonale, drone Sentinel, cœur boss `AEGIS-ZERO`, pylône destructible, arche orbitale, éclair plasma, éclat rigide |
| **Shaders GLSL ES 3.00** | `shaders.mjs` | Terre orbitale LEO + Rayleigh + nuages + lumières nocturnes, Cook-Torrance GGX + 6 lumières dynamiques, essaim `32 B/inst`, particules additives, Dual-Kawase HDR bloom + aberration chromatique réactive au boost + ACES + flash de dégât |
| **Renderer Raw WebGL2** | `renderer.mjs` | Fallback `RGBA16F → RGBA32F → RGBA8`, 4-slot ring VBO `STREAM_DRAW` pour `2 048` instances zero-copy, FBO bloom multi-passes |
| **Simulation & Gameplay** | `sim.mjs` | Node-safe (`createAetherSim`), PRNG déterministe `mulberry32`, collisions `testSphereSphere`, émission de particules SoA, `createTargetParts(600, 4 pylônes)`, `evalStyleRank`, enregistrement pose `20 Hz` → `encodeVkp1Replay` / `decodeVkp1Replay`, `createComputeReceipt` SHA-256 |
| **Audio procédural** | `audio.mjs` | Turbine modulée par le boost, laser jumelé, explosions métalliques, gamme pentatonique ascendante sur les portes combo, alarme boss, fanfare victoire, coupure auto `blur`/`visibilitychange` |
| **UI mobile-first** | `app.mjs` + `aether-drift.html` | `100dvh`, contrôles tactiles (glisser gauche = pilotage, boutons `FIRE` / `BOOST` `≥ 46 px`), clavier `WASD`/`Flèches`/`Space`/`Shift`, barre boss dynamique, debrief `VKP1` + SHA-256 copiable, `window.__aether` |

---

## 3. Boucle de Gameplay & Boss `AEGIS-ZERO`

1. **Trench Run** : traversez les portes octogonales (`+150 × combo`, recharge boost `+35`), détruisez les drones Sentinel (`+200 × combo`, hit-stop `25 ms`, `14` éclats rigides `SE(3)`).
2. **Tonneau / Boost (`Shift` / `BOOST`)** : vrille `360°` de `0.55 s` conférant invulnérabilité (i-frames), vitesse `42 → 68 m/s`, FOV `57° → 70°` et aberration chromatique HDR.
3. **Boss `AEGIS-ZERO`** (déclenché à `34 s` ou `12` éliminations) : `4` pylônes orbitaux destructibles (`120 HP` chacun) maintiennent le bouclier. Une fois brisés, le réacteur subit `2.2×` de dégâts jusqu'à l'explosion finale (`84` éclats rigides, `+2 500 pts`, `+65 Style`).
4. **Post-run** : encodage delta `VKP1` vérifié en aller-retour, signature `SHA-256` et bouton **Watch VKP1 Replay** rejouant la trajectoire sous caméra orbitale.

---

## 4. Limites Honnêtes & Feuille de Route

- **Limites actuelles** : pas encore de classement en ligne persistant (stockage local signé SHA-256 via Gold Saucer Arcade). Sur navigateurs sans `WebGPU`, le flux d'instances tourne en WASM32 SIMD128 (`2 048` instances).
- **P1** : ajout d'un mode `WebGPU` compute (`docs/vaektor-swarm-f32.wgsl`) et d'une seconde vague de boss à patterns radiaux.
- **P2** : partage de fantôme `VKP1` en URL base64 pour courir contre le replay d'un autre pilote.
