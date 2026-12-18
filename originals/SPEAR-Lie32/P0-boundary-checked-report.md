# SPEAR-Lie32 — Validation des frontières de l'API checked

Date : 2026-11-21

## Nouveaux fichiers
- `spear_lie32_checked_ops.h` : exp/log checked, calculs double précision.
- `checked_boundary_tests.c` : 100 000 cas angulaires et tests ciblés.

## Reproduction
```sh
clang -O2 -std=c99 -Wall -Wextra -Werror checked_boundary_tests.c -lm -o boundary_clang && ./boundary_clang
gcc -O2 -std=c99 -Wall -Wextra -Werror checked_boundary_tests.c -lm -o boundary_gcc && ./boundary_gcc
```

## Résultats observés
Clang et GCC : `BOUNDARY PASS: lower=3.1415925 upper=3.14159298 max_norm=4.50277066e-08 max_roundtrip=1.78813934e-07`.

## Limitations
- Ces fonctions sont une référence checked indépendante, **pas** une optimisation des polynômes SPEAR.
- La politique actuelle de pointeur nul renvoie OUT_OF_DOMAIN faute d'un code d'erreur dédié ; à corriger dans une future ABI versionnée.
- Le critère `fabs(norm²-1)<=1e-5` admet de petites erreurs de normalisation : la garantie de précision dépend de ce contrat.
- Le test de round-trip n'évalue pas l'erreur géodésique en cas de changement de branche à π.
- Le WASM original et son Studio n'ont pas été validés.
