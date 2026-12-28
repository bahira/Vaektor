# Agent Book — NVIDIA DGX Spark GB10 (`sm_121`) · `bahira/Vaektor` (`v3.12.0`)

Date : `2026-12-26` · Licence : `MIT` · Repo : `bahira/Vaektor` (`main`)

> **Objectif :** Fournir à un agent exécutant directement sur un **NVIDIA DGX Spark (Grace ARM64 + Blackwell GB10 `sm_121`, 128 Go UMA unifiée)** une séquence autonome, déterministe et vérifiable pour :
> 1. **Phase 0 (Preflight)** : vérifier le matériel, `nvcc`, `MemAvailable`/`Shmem`, et la parité `main` (`v3.12.0`).
> 2. **Phase 1 (CPU ARM64 + WASM + Certif)** : exécuter la suite C99 `-O3`/`ASan+UBSan`, les tests JS/Python/`XL v2.0.0`, la vérification cryptographique `SHA256SUMS` (`301/301`) et `xeno-audit-cli --ground-claims`.
> 3. **Phase 2 (CUDA `sm_121` standalone)** : compiler et exécuter `cuda/vaektor_se3_cuda.cu` (`1M` `SE(3)` `exp+log` round-trip safe à `θ=π`, `64K` Jacobien gauche 6×6 `|J·J⁻¹ - I|`, `S2` B&B `1024` poses, header `kernel-forge` S1) et capturer un receipt signé SHA-256.
> 4. **Phase 3 (Audit mémoire UMA & promotion)** : vérifier `shmem_delta_kib == 0`, consigner l'usage actuel de `cudaMallocManaged` (piste `zero_copy = 0` → `cudaMalloc` + `cudaMemcpy` explicite si promotion écosystème `GB10`), archiver le receipt et ouvrir une PR propre.

---

## 0. Règles bloquantes (STOP si violées)

1. **Fenêtre idle GPU** : ne lancer `dgx_spark_bench.sh` que lorsque `utilization.gpu == 0%`.
2. **Ne jamais pousser de binaires / `.so`** : garder tous les exécutables dans `/tmp/` (`rm -f` après capture).
3. **Ne jamais inventer ni arrondir de métriques** : copier les sorties JSON/stdout brutes et leur `sha256sum`.
4. **Hygiène Git & Shift-Left** : travailler sur une branche `feat/gb10-vaektor-receipt` (jamais `git push --force`), zéro chemin absolu codé en dur, passer `shift_left.py --mode ci` (`errors=0 warnings=0`).
5. **Honest limit actuelle (`cuda/vaektor_se3_cuda.cu`)** : ce fichier utilise encore `cudaMallocManaged` pour le benchmark standalone. Ne **pas** le déclarer `zero_copy = 0` sans avoir migré vers `cudaMalloc` + `cudaMemcpy` (ou sans avoir mesuré `Shmem` avant/après sur GB10).

---

## 1. Phase 0 — Preflight matériel & dépôt

```bash
nvidia-smi --query-gpu=name,driver_version,compute_cap,memory.total,utilization.gpu --format=csv
uname -m && uname -sr
grep -E 'MemTotal|MemAvailable|Shmem:' /proc/meminfo
PATH="/usr/local/cuda/bin:/usr/local/cuda-13.0/bin:$PATH" nvcc --version | head -n 4
cc --version | head -n 1
node --version
python3 --version
```

Récupérer et vérifier `bahira/Vaektor` :

```bash
git clone https://github.com/bahira/Vaektor.git || true
cd Vaektor
git fetch origin && git checkout main && git pull --ff-only origin main
git log -n 3 --oneline
```

---

## 2. Phase 1 — Certification CPU (`aarch64` Grace) + S1/S2/XL + Receipts

```bash
# 1. Intégrité SHA256SUMS (301/301 OK attendu)
sha256sum -c SHA256SUMS | tail -n 5

# 2. Tests C99 -O3 -Werror (ABI FP64, S1 50k twists, S2 + XPv4-ADAPTIVE, FP32 CSE fast)
cc -std=c99 -O3 -Wall -Wextra -Werror release/vaektor.c release/native_test.c -lm -o /tmp/vk_native && /tmp/vk_native
cc -std=c99 -O3 -Wall -Wextra -Werror release/vaektor.c release/test_s1_synergy.c -lm -o /tmp/vk_s1 && /tmp/vk_s1 | tee /tmp/vk_s1_arm64.json
cc -std=c99 -O3 -Wall -Wextra -Werror release/vaektor.c release/test_ecosystem_synergy.c -lm -o /tmp/vk_eco && /tmp/vk_eco | tee /tmp/vk_eco_arm64.json

# 3. ASan + UBSan
cc -std=c99 -O1 -g -Wall -Wextra -Werror -fsanitize=address,undefined -fno-omit-frame-pointer release/vaektor.c release/native_test.c -lm -o /tmp/vk_native_san && /tmp/vk_native_san
cc -std=c99 -O1 -g -Wall -Wextra -Werror -fsanitize=address,undefined -fno-omit-frame-pointer release/vaektor.c release/test_s1_synergy.c -lm -o /tmp/vk_s1_san && /tmp/vk_s1_san
cc -std=c99 -O1 -g -Wall -Wextra -Werror -fsanitize=address,undefined -fno-omit-frame-pointer release/vaektor.c release/test_ecosystem_synergy.c -lm -o /tmp/vk_eco_san && /tmp/vk_eco_san
rm -f /tmp/vk_native /tmp/vk_s1 /tmp/vk_eco /tmp/vk_native_san /tmp/vk_s1_san /tmp/vk_eco_san

# 4. JS / Exemples / S2 CLI / Python / Certif 5 portes (G1–G5)
(cd release && npm test)
node --test "examples/*.test.mjs"
node examples/certified-se3-argmax.mjs | tee /tmp/vk_s2_arm64.json
python3 release/test_wasm_python.py
node release/verify_production_cert.mjs | tee /tmp/vk_cert_arm64.json
```

*(Note : ne pas relancer `npm run benchmark` ni `validate_bench.cjs` si tu ne veux pas modifier `release/fair-results.json` / `release/results.json` suivis par `SHA256SUMS`.)*

### Gates d'acceptation Phase 1
- `sha256sum -c SHA256SUMS` exit `0` (`301/301 OK`).
- `vk_s1_arm64.json` : `violations == 0`, `max_exp_log_err < 1e-10`.
- `vk_eco_arm64.json` : `status == "PASS"`, `s2_clustered_pruned_pages >= 29`, `s2_uniform_fallback == 1`.
- `vk_s2_arm64.json` : `misses == 0`, `clustered.savedPct >= 85.0`.
- `vk_cert_arm64.json` : `status == "PASS"`, `G1–G5` tous `true`.

---

## 3. Phase 2 — Benchmark & Certification CUDA GB10 (`sm_121`)

```bash
BEFORE_SHMEM=$(awk '/^Shmem:/ {print $2}' /proc/meminfo)
BEFORE_AVAIL=$(awk '/^MemAvailable:/ {print $2}' /proc/meminfo)

PATH="/usr/local/cuda/bin:/usr/local/cuda-13.0/bin:$PATH" bash cuda/dgx_spark_bench.sh | tee /tmp/gb10_vaektor_cuda.log

AFTER_SHMEM=$(awk '/^Shmem:/ {print $2}' /proc/meminfo)
AFTER_AVAIL=$(awk '/^MemAvailable:/ {print $2}' /proc/meminfo)
echo "shmem_delta_kib=$((AFTER_SHMEM - BEFORE_SHMEM))"
echo "mem_avail_delta_kib=$((AFTER_AVAIL - BEFORE_AVAIL))"
sha256sum /tmp/gb10_vaektor_cuda.log
```

### Gates d'acceptation Phase 2 (STOP & rapporter brut si un seul échoue)
- Compilation `nvcc` `-arch=native` ou `-arch=sm_121` exit `0` (pas de fallback silencieux PTX `compute_90` sauf si documenté).
- Sortie finale contient exactement : **`VAEKTOR-SE3-CUDA: ALL CHECKS PASS`**.
- `1M SE(3) exp+log round-trip` : `max_err <= 1e-11`, `qnorm_err <= 1e-13`.
- `64K SE(3) 6x6 left Jacobian |J*J^-1 - I|` : `max_err <= 1e-12`.
- `S2 B&B clustered 1024 poses` : `pruned >= 28/32`.
- `shmem_delta_kib == 0`.
- Relever le débit **`M-poses/s`** et la latence **`ms`** bruts.

---

## 4. Phase 3 — Comparaison optionnelle `cudaMalloc` (`zero_copy = 0`) & Archiving

Si la Phase 2 passe et que tu veux aligner `Vaektor` sur la règle écosystème `zero_copy = 0` (`xeno-osfs` / `xeno`) :
1. Sur une branche `feat/gb10-vaektor-receipt`, ajouter un mode ou migrer `cuda/vaektor_se3_cuda.cu` de `cudaMallocManaged` vers `cudaMalloc` + `cudaMemcpy` borné (avec vérification `cudaGetLastError()` et `cudaDeviceSynchronize()`).
2. Mesurer A/B `cudaMallocManaged` vs `cudaMalloc` (`ms` et `M-poses/s`) sur `sm_121`.
3. Archiver le receipt signé (format canonique `xeno-audit-cli`) dans `docs/gb10_cuda_receipt_YYYY_MM_DD.json` :

```bash
python3 - <<'PY'
import hashlib, json, pathlib, re

log = pathlib.Path("/tmp/gb10_vaektor_cuda.log").read_text(encoding="utf-8")
m_rt = re.search(r"1M SE\(3\) exp\+log round-trip: ([0-9.]+)ms \(([0-9.]+) M-poses/s\) \| max_err=([0-9.eE+-]+) \| qnorm_err=([0-9.eE+-]+)", log)
m_j  = re.search(r"64K SE\(3\) 6x6 left Jacobian.*max_err=([0-9.eE+-]+)", log)
m_s2 = re.search(r"S2 B&B clustered 1024 poses: pruned=(\d+)/(\d+)", log)
assert m_rt and m_j and m_s2, "Incomplete CUDA log — inspect /tmp/gb10_vaektor_cuda.log"

body = {
    "repo": "Vaektor",
    "version": "3.12.0",
    "target": "gb10_sm121",
    "status": "PASS" if "VAEKTOR-SE3-CUDA: ALL CHECKS PASS" in log else "FAIL",
    "rt_1m_ms": float(m_rt.group(1)),
    "rt_1m_mpps": float(m_rt.group(2)),
    "rt_max_err": float(m_rt.group(3)),
    "qnorm_max_err": float(m_rt.group(4)),
    "jac_64k_max_err": float(m_j.group(1)),
    "s2_pruned_pages": int(m_s2.group(1)),
    "s2_total_pages": int(m_s2.group(2)),
    "raw_log_sha256": hashlib.sha256(log.encode("utf-8")).hexdigest(),
}
raw = json.dumps(body, sort_keys=True, separators=(",", ":")).encode("utf-8")
receipt = dict(body, receipt_sha256=hashlib.sha256(raw).hexdigest())
out = pathlib.Path("docs/gb10_cuda_receipt_verified.json")
out.write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
print(json.dumps(receipt, indent=2))
PY
```

4. Vérifier avant d'ouvrir la PR :

```bash
python3 /path/to/xeno-audit-cli/xeno_audit.py --verify-receipt docs/gb10_cuda_receipt_verified.json
# Si bahira/.github est cloné à côté :
python3 ../.github/shift_left/shift_left.py --repo . --mode ci
```

---

## 5. Optionnel — Cross-check `xeno-lang` (`XL v2.0.0`) CUDA codegen sur GB10

Si `bahira/xeno-lang` est présent à côté (`../xeno-lang`) :

```bash
python3 ../xeno-lang/xlc.py xl/vaektor_se3_batch.xl --target cuda -o /tmp/vaektor_xl.cu
PATH="/usr/local/cuda/bin:/usr/local/cuda-13.0/bin:$PATH" nvcc -O3 -arch=native -c /tmp/vaektor_xl.cu -o /tmp/vaektor_xl.o
rm -f /tmp/vaektor_xl.cu /tmp/vaektor_xl.o
```

---

## 6. Format de rapport attendu de l'agent DGX Spark

1. **Verdict** : `PASS` / `FAIL` + hash `HEAD` + version `nvcc` / driver / `compute_cap`.
2. **Tableau des mesures brutes** :
   - CPU Grace ARM64 (`c99_exp_ns`, `c99_log_ns`, `c99_jac_ns`, `max_exp_log_err`, `s2_clustered_pruned_pages`)
   - GPU GB10 `sm_121` (`rt_1m_ms`, `rt_1m_mpps`, `rt_max_err`, `qnorm_max_err`, `jac_64k_max_err`, `s2_pruned_pages/32`, `shmem_delta_kib`)
3. **SHA-256** du log brut `/tmp/gb10_vaektor_cuda.log` et de `docs/gb10_cuda_receipt_verified.json`.
4. **Prochaine action** : URL de PR (si créée) ou motif exact du blocage.
