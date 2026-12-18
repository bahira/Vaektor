# SPEAR-Lie32 — Track Progress

Dernière mise à jour : 2026-11-21

## Objectif
Livrer une bibliothèque SO(3)/SE(3) C99 + WASM vérifiée, mesurée et intégrable dans Splat Forge. Le statut « terminé » signifie **test exécuté et preuve conservée**, pas seulement code rédigé.

## Tableau de bord
| ID | Priorité | Travail | Statut | Preuve / blocage |
|---|---|---|---|---|
| P0-01 | P0 | Compilation C99 Clang/GCC | Validé localement | `results_clang.txt`, `results_gcc.txt` |
| P0-02 | P0 | Tests numériques de base | Validé localement | `P0-validation-report.md`; suite reconstituée |
| P0-03 | P0 | Tests adversariaux et API checked | Partiel | `P0-adversarial-report.md`, `checked_tests.c`; domaines à formaliser |
| P0-04 | P0 | Audit du WASM embarqué | Bloqué | Base64 original non matérialisé; exports et taille non vérifiés |
| P0-05 | P0 | Parité 100 000 vecteurs C99/WASM | Bloqué | Nécessite le binaire WASM réel |
| P0-06 | P0 | Benchmarks 30 répétitions Clang/GCC | Partiel | `P0-statistical-benchmarks.json`; anti-DCE/équité à renforcer |
| P0-07 | P0 | Corriger le Studio HTML original | Bloqué | Seul un studio de diagnostic distinct est sauvegardé |
| P1-01 | P1 | API publique C99/WASM v0.1 | À faire | ABI, tests et documentation |
| P1-02 | P1 | Intégrateur et simulations longues | À faire | Stabilité et dérive à mesurer |
| P1-03 | P1 | SIMD, SoA et performances multi-plateformes | À faire | Tests sur matériel représentatif |
| P1-04 | P1 | Intégration Splat Forge | À faire | Adaptateur et fallback |
| P1-05 | P1 | CI, release et paper révisé | À faire | Tests reproductibles et limites |

## Derniers résultats vérifiés
- Tests C99 de base : réussite sous Clang et GCC dans l'environnement local (voir rapports).
- Tests adversariaux : non-normalisation pour des entrées au-delà de pi; traitement silencieux des NaN; ambiguïté de représentation à pi.
- 30 répétitions par compilateur effectuées; accélérations médianes Clang (Log 37,45×, Exp 12,155×, Jl⁻¹ 33,38×), GCC (1,035×, 1,43×, 1,93×). Ces gains **ne sont pas des garanties générales**.
- WASM : aucune validation du binaire original ni comparaison sur 100 000 vecteurs à ce stade.

## Prochaines actions ordonnées
1. Obtenir le Studio HTML original avec `WASM_B64` ou le fichier `.wasm`, et vérifier taille/exports/exécution.
2. Exécuter une parité déterministe C99/WASM sur 100 000 cas et archiver les écarts.
3. Renforcer les benchmarks contre l'élimination de code mort et inspecter la vectorisation.
4. Modifier puis tester visuellement le **Studio original**, pas seulement l'outil d'audit séparé.
5. Préparer API v0.1, CI et tests de stabilité.

## Règles de mise à jour
- Ajouter à chaque itération : date, changement, commande de test, résultat, fichiers produits et prochain blocage.
- N'indiquer « Validé » que si l'exécution a été observée.
- Conserver les preuves brutes et ne pas remplacer des mesures historiques sans les versionner.

## Journal
- 2026-11-21 : tableau de suivi initial créé à partir des rapports et fichiers existants. Aucun nouveau test numérique exécuté lors de cette mise à jour.

## Journal — 2026-11-21, itération supplémentaire
- Ajout de `checked_property_tests.c`, générateur pseudo-aléatoire déterministe (graine `0x9e3779b9`).
- Commandes : `clang -O2 -std=c99 -Wall -Wextra -Werror checked_property_tests.c -lm -o /tmp/spear_props_clang && /tmp/spear_props_clang` ; même commande avec `gcc`.
- Résultats : les deux compilateurs passent 100 000 cas vectoriels aléatoires, 74 434 rejets hors domaine parmi les vecteurs mis à l'échelle, 100 000 vérifications unitaires et 100 000 rejets non unitaires, six contrôles non finis.
- Limite : les vecteurs aléatoires de base sont tous dans le domaine ; la distribution des frontières n'est pas uniforme et aucune parité WASM n'est établie.
- P0-03 progresse, reste PARTIEL tant que les contrats et seuils d'API ne sont pas stabilisés.

## Journal — 2026-11-21, frontières numériques et opérations checked
- Ajout de `spear_lie32_checked_ops.h` (exp/log sécurisés à référence double précision) et `checked_boundary_tests.c`.
- Compilation : `clang` et `gcc` avec `-O2 -std=c99 -Wall -Wextra -Werror -lm`.
- Exécution : 100 000 échantillons angulaires, erreurs max norme `4.50277066e-08`, round-trip `1.78813934e-07` pour les deux compilateurs.
- Vérifications explicites : 0, nextafter(pi,0), nextafter(pi,+inf), NaN, infini, quaternion non unitaire et pointeurs de sortie nuls.
- P0-03 : API checked enrichie ; encore PARTIEL car contrats d'erreurs et tolérances à finaliser. Ces wrappers utilisent sin/cos/atan2/sqrt et ne sont PAS le noyau rapide SPEAR.
- Bloqueurs inchangés : binaire WASM original non présent, parité C99/WASM non exécutée, Studio HTML original indisponible.

## Journal — 2026-11-21, contrat API v0.1 et π
- Créé `spear_lie32_checked_v01.h` et `v01_contract_tests.c` ; codes de statut explicites, sorties inchangées sur erreur, tests de `q`/`-q`.
- 100 000 angles proches de π testés sous Clang et GCC avec `-O2 -std=c99 -Wall -Wextra -Werror`.
- Résultats identiques : erreur géodésique max `9.42432183e-08` rad, round-trip max `1.33280037e-07`.
- P0-03 : contrat de l'API checked v0.1 testé localement ; validation de production et noyau polynomial encore à faire.
- Bloqueurs inchangés : WASM original absent, parité WASM/C99 et Studio original non testés.

## 2026-11-21 — Next Must-Have: checked API performance
- DONE: built and ran `bench_checked_overhead.c` under Clang and GCC with strict warnings, 819,200 ops/mode, checksums, zero checked errors.
- Measured Clang (ns/op): fast Exp 2.6090, checked Exp 19.1830; fast Log 2.2585, checked Log 20.0545.
- Measured GCC (ns/op): fast Exp 4.7219, checked Exp 21.8619; fast Log 5.8859, checked Log 20.7262.
- Caveat: checked path uses different double-precision transcendental algorithm, so this is not isolated input-validation overhead. Single run only.
- NEXT: validated polynomial path, repeated statistical overhead, WASM original binary recovery/parity.

## 2026-11-21 — Validated-fast P1
- 100 000 equivalence tests Clang/GCC passed, exact polynomial output equality.
- 30-run benchmark measured fast, validated-fast and reference checked separately; see P1-validated-fast-report.md and JSON.
- GCC -Werror uninitialized benchmark outputs corrected.
- WASM parity still blocked pending original binary.

## 2026-11-21 — Public API milestone
- [x] Experimental header-only `spear_lie32.h` facade, fast/validated/reference operations and stable error labels (source-level only).
- [x] Clang/GCC strict compilation and 100,000 sampled comparisons; Exp max component L1 2.98023224e-07, Log 9.53674316e-07.
- [ ] WASM module audit and native parity (original binary unavailable locally).
- [ ] ABI stabilization, independent build packaging, full 3D random-axis tests.

## 2026-11-21 — SE(3) 3D checkpoint
- Added `spear_lie32_se3.h` and `test_se3_3d.c`.
- 100000 seeded cases passed Clang and GCC, errors < 1e-6 for Jacobian and pose roundtrips.
- Outstanding: full SE(3) 6x6 Jacobian, independent reference, WASM parity.

## 2026-11-21 — Long-horizon drift
- DONE: 100,000-step deterministic quaternion composition + translation experiment, Clang/GCC, four translation scales, with and without quaternion renormalization every 32 steps.
- At scale 1 (Clang): final norm drift 8.49e-4 without vs 8.16e-9 with renormalization; relative position error 6.448e-4 vs 2.744e-5.
- LIMIT: this is not full SE(3) integration or exhaustive stability certification. WASM original parity remains blocked.
- NEXT: test multiple trajectories, floating-origin strategy, full SE(3) integration, WASM audit.

## 2026-11-21 — Coverage-guided fuzzing + C++
- PASS: libFuzzer 50,000 executions with ASan/UBSan.
- PASS: strict Clang/GCC C++17 integration and 10,000-step trajectory.
- PASS: existing C99 300,000-operation regression.
- FIXED: C++ enum aggregate `{0}` incompatibility in selective and safe headers.
- NEXT: longer fuzz campaign, coverage report, portable package integration, WASM audit.
