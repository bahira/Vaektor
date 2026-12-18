# SPEAR-Lie32 — API checked v0.1 / tests à π
Date : 2026-11-21

## Livrables
- `spear_lie32_checked_v01.h` : API expérimentale, codes OK / NULL_OUTPUT / NONFINITE / OUT_OF_DOMAIN / NONUNIT, chaîne de statut.
- `v01_contract_tests.c` : tests déterministes de contrats et 100 000 angles concentrés vers π.

## Exécution
`clang -O2 -std=c99 -Wall -Wextra -Werror v01_contract_tests.c -lm -o /tmp/spear_v01_clang && /tmp/spear_v01_clang`
Même commande avec `gcc`.

Clang : `V01 CONTRACT PASS tested=100000 max_geodesic=9.42432183e-08 max_roundtrip=1.33280037e-07`
GCC : `V01 CONTRACT PASS tested=100000 max_geodesic=9.42432183e-08 max_roundtrip=1.33280037e-07`

## Limites
L'API v0.1 est une enveloppe sur l'implémentation checked à référence double précision, **pas** le noyau polynomial rapide. Les mesures ne sont pas des bornes formellement prouvées. Le test `q`/`-q` porte sur l'équivalence géodésique, pas sur l'unicité de la représentation logarithmique. Pas de validation WASM ni de performance v0.1 ici.
