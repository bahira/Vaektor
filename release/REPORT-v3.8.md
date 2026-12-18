# VÆKTOR v3.8 — Diagnostic de robustesse

204 cas de comparaison WASM autonome / JavaScript sur 17 angles, quatre axes et trois amplitudes de translation.

- Imports WASM : zéro.
- Écart maximal EXP : 2.220446049250313e-10.
- Écart maximal LOG : 146.03174603174608.
- 7 cas dépassent la tolérance absolue de 1e-7, principalement à 1e-4 rad et pi.

**Échec de validation : version expérimentale non publiable en production.** Reproduire avec `node test_stress.cjs`. Aucun workflow GitHub Actions.
