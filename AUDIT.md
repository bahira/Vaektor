# Audit VÆKTOR 3.11.0 — 25 novembre 2026

La base active vient de vaektor-v3.10-local-verified.zip (package 3.10.1). originals/ conserve les chemins des copies retrouvées, y compris les fichiers dont le nom est identique. SHA256SUMS permet de vérifier les octets après extraction avec sha256sum -c SHA256SUMS. Le paquet installable est à la racine. Le développement et les tests se font dans release/.

| Rang | Indispensable réalisé | Vérification ou portée |
|---|---|---|
|1|Empêcher les écritures silencieuses hors limites|Bornes et offsets des lots JS vérifiés avant écriture|
|2|Refuser les entrées invalides|Contrat Float64, valeurs finies et quaternion non nul|
|3|Garantir une sortie cohérente sur erreur tardive|Test du second quaternion invalide avec sentinelles|
|4|Supporter les vues qui se chevauchent|Test de deux lignes avec décalage et changement de largeur|
|5|Normaliser les quaternions extrêmes en JS|Même orientation aux trois échelles, du minimum subnormal au maximum fini|
|6|Rendre déterministe le logarithme au demi-tour exact en JS|q et −q produisent le même twist|
|7|Tester la grandeur physique à π|Sur les 204 cas, comparaison des poses reconstruites à π et des twists ailleurs|
|8|Explorer les deux côtés de la coupure|2 048 axes et perturbations déterministes|
|9|Contrôler avec une solution analytique|Rotation d’un quart de tour avec translation couplée, JS et C natif|
|10|Faire échouer la validation sur un écart hors tolérance ou NaN|Seuils différentiels et code de retour du stress intégrés|

| Rang | Complément livré | Utilisation |
|---|---|---|
|1|Appels scalaires simples|exp et log|
|2|Traitement par lots en JS|expBatch et logBatch|
|3|Entrée ESM Node|Import nommé et défaut|
|4|Compatibilité CommonJS|require et noyaux historiques|
|5|Déclarations TypeScript|index.d.ts, compilation stricte et exécution vérifiées en ESM et CommonJS|
|6|Paquet installable hors ligne|TGZ extrait puis chargé comme dépendance par CJS et ESM|
|7|Guide des conventions et erreurs|release/README.md|
|8|Résultats de performance actualisés|fair-results.json avec médianes sur 31 passages|
|9|Traçabilité des originaux|Inventaire par chemin et empreinte|
|10|Test natif reproductible|native_test.c compilé avec les avertissements traités en erreurs|

Le stress historique mesurait un écart brut de 146,03 entre deux coordonnées logarithmiques au demi-tour. Les deux représentations reconstruisent la même pose dans la tolérance du test. Le maximum brut reste dans le JSON pour traçabilité. L’accord JS/WASM sur le corpus mesure une cohérence entre implémentations partageant les mêmes formules. Le cas analytique apporte un contrôle indépendant ciblé. Le 26 novembre, le WASM a été recompilé avec Clang 24 et wasm-ld. Les 16 384 comparaisons et les suites de régression ont réussi sur ce binaire. Les exemples TypeScript du dossier consumer ont été compilés en mode strict et exécutés depuis le paquet préparé.
