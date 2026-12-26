# VÆKTOR 3.12.0
Bibliothèque certifiée de transformations rigides SE(3), en double précision (JavaScript, C99, WASM autonome zéro-import). Le twist contient `[rhoX, rhoY, rhoZ, phiX, phiY, phiZ]` en repère direct, rotation en radians. La pose contient `[qw, qx, qy, qz, tx, ty, tz]`. Le logarithme retourne une rotation principale de norme au plus π.

Depuis le dossier `release`, exécuter `npm test` puis `npm run benchmark`. Node suffit, aucune dépendance à installer. `node validate_bench.cjs` compare également les noyaux sur le corpus binaire. `node verify_production_cert.mjs` vérifie les 5 portes de certification (incluant la vérification cryptographique réelle de `SHA256SUMS`).

~~~js
import { exp, log } from 'vaektor';
const pose = exp(Float64Array.of(1, 0, 0, 0, 0, Math.PI / 2));
console.log(pose, log(pose));
~~~

`exp` et `log` vérifient un élément. `expBatch` et `logBatch` prennent `(entrée, offsetEntrée, sortie, offsetSortie, nombre)`, en éléments `Float64`. Un lot validé est écrit en une fois, avec une allocation temporaire proportionnelle au nombre de résultats. `TypeError` indique un type invalide, `RangeError` un problème de dimensions, domaine ou précision représentable. `expInto` et `logInto` restent les entrées rapides sans vérification des dimensions. `jacobian` et `jacobianInverse` retournent le jacobien gauche 6×6 (ligne par ligne, sur `(rho, phi)`) et son inverse en `Float64Array(36)` ; l'inverse est refusé quand le jacobien est singulier (`θ = 2πk, k ≠ 0`). En C : `vaektor_se3_jacobian` et `vaektor_se3_jacobian_inv`.

Les API JS et C99 (`vaektor.c`) partagent la normalisation de quaternions à échelle extrême (`1e-300`, `1e300`), le signe canonique au demi-tour `θ = π`, les polynômes certifiés Bernstein `kernel-forge` S1 (`vaektor_s1_cert.h`) et la forme demi-angle sans division trigonométrique dans `log`. Les lots C/WASM exigent des buffers distincts et peuvent avoir produit un préfixe en cas d’erreur.

Headers additionnels optionnels (séparés de l'ABI FP64 gelée `vaektor.h`) :
- `vaektor_fast_f32.h` : chemin rapide FP32 CSE opt-in (adapté de SuperSPEAR UC5, `|θ| ≤ 1 rad`, précision `~1e-5..1e-6`).
- `vaektor_s2_bnb.h` : recherche exacte du plus proche voisin SE(3) par branch-and-bound AABB + cône S³ avec garde `XPv4-ADAPTIVE` (`< 12.5%`).

Le WASM autonome livré (`vaektor.wasm`, 0 import) est compilé avec Clang et `wasm-ld` via `bash build.sh` en utilisant les polynômes Horner FP64 zéro-division de `standalone_math.c` (réduction Cody-Waite adaptée aux angles SE(3) bornés).

Pour les tests natifs :
`cc -std=c99 -O3 -Wall -Wextra -Werror vaektor.c native_test.c -lm -o /tmp/native_test && /tmp/native_test`
`cc -std=c99 -O3 -Wall -Wextra -Werror vaektor.c test_ecosystem_synergy.c -lm -o /tmp/eco_test && /tmp/eco_test`
