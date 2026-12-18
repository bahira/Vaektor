# VÆKTOR 3.11.0
Bibliothèque expérimentale de transformations rigides SE(3), en double précision. Le twist contient [rhoX, rhoY, rhoZ, phiX, phiY, phiZ] en repère direct, rotation en radians. La pose contient [qw, qx, qy, qz, tx, ty, tz]. Le logarithme retourne une rotation principale de norme au plus π.

Depuis le dossier release, exécuter npm test puis npm run benchmark. Node suffit, aucune dépendance à installer. node validate_bench.cjs compare également les noyaux sur le corpus binaire. Les résultats JSON se régénèrent dans le dossier courant.

~~~js
import { exp, log } from 'vaektor';
const pose = exp(Float64Array.of(1, 0, 0, 0, 0, Math.PI / 2));
console.log(pose, log(pose));
~~~

exp et log vérifient un élément. expBatch et logBatch prennent (entrée, offsetEntrée, sortie, offsetSortie, nombre), en éléments Float64. Un lot validé est écrit en une fois, avec une allocation temporaire proportionnelle au nombre de résultats. TypeError indique un type invalide, RangeError un problème de dimensions, domaine ou précision représentable. expInto et logInto restent les entrées rapides historiques sans vérification des dimensions. jacobian et jacobianInverse retournent le jacobien gauche 6×6 (ligne par ligne, sur (rho, phi)) et son inverse en Float64Array(36) ; l'inverse est refusé quand le jacobien est singulier (θ = 2πk, k ≠ 0). En C : vaektor_se3_jacobian et vaektor_se3_jacobian_inv.

Les garanties de validation, normalisation extrême et chevauchement concernent l’API JavaScript vérifiée. Les lots C/WASM exigent des buffers distincts et peuvent avoir produit un préfixe en cas d’erreur. Le WASM autonome livré a été recompilé depuis les sources avec Clang dans la CI. La réduction trigonométrique des très grands angles y reste expérimentale. Le banc compare des tableaux JS préalloués à des appels WASM incluant les copies. Les résultats dépendent de la machine.

Pour le test natif, compiler avec cc -std=c99 vaektor.c native_test.c -lm -o native_test puis lancer ./native_test. Pour reconstruire le WASM, utiliser bash build.sh avec Clang et wasm-ld.
