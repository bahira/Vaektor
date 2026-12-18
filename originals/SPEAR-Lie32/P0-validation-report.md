# SPEAR-Lie32 — Validation P0 (2026-11-21)

## Provenance
`spear_lie32_test_suite.c` est une **reconstitution fonctionnelle** à partir du code fourni dans la conversation, non une copie octet pour octet. Elle couvre les primitives et tests d'exactitude ainsi que des benchmarks réduits à 5 000 passes au lieu de 50 000. La référence WASM Base64 était fournie dans le chat, mais n'était pas disponible comme fichier source exploitable dans le conteneur lors de cette passe : la validation WASM est donc **non exécutée**.

## Compilation
`clang` et `gcc` : `-O3 -march=native -fno-math-errno -ffp-contract=fast -std=c99 -Wall -Wextra -Werror`, édition de liens `-lm` ; succès, sans avertissement.

## Exactitude (identique Clang/GCC)
- max erreur relative Phi: 1.55087329e-07 (seuil 2e-7) PASS
- max erreur norme Exp: 1.31459898e-07 (seuil 2e-7) PASS
- max erreur round-trip: 6.72037481e-07 (seuil 1e-6) PASS
- max erreur identité jacobienne: 2.17465362e-07 (seuil 3e-7) PASS

## Débits ponctuels (1024 x 5000, ns/op)
| Opérateur | Clang SPEAR | Clang ref | Gain | GCC SPEAR | GCC ref | Gain |
|---|---:|---:|---:|---:|---:|---:|
| Log | 0.247 | 7.101 | 28.75x | 7.010 | 7.042 | 1.00x |
| Exp | 0.296 | 3.538 | 11.94x | 3.864 | 5.268 | 1.36x |
| Jl inv D | 0.197 | 6.885 | 34.87x | 5.734 | 11.379 | 1.98x |

Attention : une seule mesure par configuration, sans médiane, dispersion, vérification d'assemblage, fréquence CPU ni affinité. Le résultat Clang/GCC divergent empêche une revendication générale de performance.

## Cas limites et corrections recommandées
- `phi(NAN)==2` et `phi(INFINITY)==2` sont le comportement effectif de `fminf/fmaxf` C99 ici : **masquage des entrées invalides**. Établir une API stricte et une API rapide explicites.
- `expq` borne s à π² mais conserve le vecteur d'entrée non borné : pour ||p||>π, la sortie n'est plus un quaternion d'angle géodésique correct et sa norme peut diverger. Ajouter contrôle de domaine ou réduction d'angle cohérente.
- `phi` suppose un quaternion unitaire ; une entrée arbitraire n'est pas géodésiquement correcte.
- La stabilité continue de Lyapunov ne démontre pas la stabilité numérique du schéma discret.
- Les libellés SE(3) Jl⁻¹ désignent ici le coefficient scalaire D du jacobien SO(3), et non le jacobien complet SE(3) 6x6.

## État des cinq tâches
1. Suite C99 : **partiellement validée** (reconstitution, 5000 passes).
2. WASM : **bloquée** (binaire non matérialisé).
3. Cas limites : **problèmes identifiés, pas de modification silencieuse de l'API**.
4. Round-trip/jacobien : **tests de grille passés**, fuzz adversarial encore à faire.
5. Benchmarks : **premières mesures**, reproductibilité statistique non validée.
