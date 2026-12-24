# VAEKTOR Codex

Complete reference for the VAEKTOR archive, release 3.11.0.
Compiled 2026-12-18 from the contents of `VAEKTOR-3.11.0-verifie.zip`; every number below comes from a file in this repository or a run performed on this machine.

- Engine: SE(3) exponential / logarithm maps, Float64, JavaScript + C99/WASM.
- Status: **experimental** (see [Known limits](#11-known-limits)).
- Package: `vaektor-3.11.0.tgz` (root of the archive).
- Active development tree: `release/`.
- Full history: `originals/` (see [Lineage](#9-lineage)).

---

## 1. What it is

VAEKTOR converts between the two standard coordinates of a rigid body transform in 3D:

| Representation | Layout | Size |
|---|---|---|
| Twist (Lie algebra se(3)) | `[rhoX, rhoY, rhoZ, phiX, phiY, phiZ]` | 6 doubles |
| Pose (Lie group SE(3)) | `[qw, qx, qy, qz, tx, ty, tz]` | 7 doubles |

`rho` is the translational part, `phi` the rotation vector in radians (right-handed). The pose stores a unit quaternion followed by a translation. The logarithm always returns the **principal** rotation (‖phi‖ ≤ π).

The library ships three implementations of the same formulas:

1. **JS fast kernel** (`vaektor_noalloc.cjs`) – no allocation, no validation, batch-friendly.
2. **JS checked API** (`index.cjs` / `index.mjs`) – validates spans, domains and results, stages output so overlapping views and late errors are safe.
3. **C99 / WASM** (`vaektor.c` → `vaektor.wasm`) – freestanding build with zero JS imports, using a bundled `standalone_math.c` (`sin`, `cos`, `atan2`, `hypot`).

## 2. Mathematical conventions

For a twist `xi = (rho, phi)`, with `theta = |phi|`, `s = theta^2`:

**Exponential (twist → pose)**

```
q  = ( cos(theta/2),  k(theta) * phi )          k  = sin(theta/2) / theta
t  = rho + B * (phi x rho) + C * (phi x (phi x rho))
B  = (1 - cos theta) / theta^2
C  = (theta - sin theta) / theta^3
```

**Logarithm (pose → twist)**

```
q normalized; canonical sign (w >= 0)
theta = 2 atan2(|v|, w)        v = vector part
p     = theta * v / |v|
rho   = t - 1/2 (p x t) + D * (p x (p x t))
D     = (1 - theta sin theta / (2 (1 - cos theta))) / theta^2
```

**Left Jacobian (6×6, twist-space)**

```
J_l(xi) = sum_{n>=0} ad(xi)^n / (n+1)!  =  [[ J,  Q ],
                                          [ 0,  J ]]
J = I + B [phi]x + C [phi]x^2                       (same B, C as exp)
Q = 1/2 [rho]x
  + c ( [phi]x[rho]x + [rho]x[phi]x + [phi]x[rho]x[phi]x )
  + e ( [phi]x^2[rho]x + [rho]x[phi]x^2 )
  + d   [phi]x[rho]x[phi]x
  + f ( [phi]x^2[rho]x[phi]x + [phi]x[rho]x[phi]x^2 )
  + g   [phi]x^2[rho]x[phi]x^2
```

with `[v]x` the skew matrix and, for `theta = |phi|`, `s = theta^2`:

| Coefficient | Closed form |
|---|---|
| `c` | `(theta − sin theta) / theta^3` |
| `e` | `(s/2 + cos theta − 1) / s^2` |
| `d` | `(1 − cos theta − theta sin theta / 2) / s^2` |
| `f` | `(theta cos theta + 2 theta − 3 sin theta) / (2 theta^5)` |
| `g` | `(s + theta sin theta + 4 cos theta − 4) / (2 theta^6)` |

`J_l(0) = I`. The inverse is the same block structure with
`J^-1 = I − 1/2 [phi]x + D [phi]x^2` (`D` as in the logarithm) and
`Q^-1 = −J^-1 Q J^-1`. `J_l` is singular at `theta = 2 pi k` (k ≠ 0), where the
inverse is refused. First-order identity used by the tests:
`exp(xi + delta) = exp(xi) exp(J_l(−xi) delta) + O(delta^2)`.

**Series used near the singular angles** (identical constants in JS and C):

| Coefficient | Cutoff | Series |
|---|---|---|
| exp `B` | theta < 1e-4 | 1/2 − s/24 + s²/720 |
| exp `C` | theta < 1e-4 | 1/6 − s/120 + s²/5040 |
| exp `k` | theta < 1e-4 | 1/2 − s/48 + s²/3840 |
| log `f = theta/|v|` | |v| < 1e-8 | 2 |
| log `D` | theta < 1e-2 | 1/12 + s/720 + s²/30240 |

**Half-turn handling.** At theta = π the logarithm is not unique: `q` and `−q` are the same pose. The JS kernel resolves the sign by the first non-zero vector component so the result is deterministic for `q` and `−q`. JS and C may still return different (equally valid) coordinates at exactly π; pose-equivalence, not raw coordinates, is the correct comparison there (see §6).

**Canonical sign.** `log` normalizes the quaternion (any positive scale, including subnormal and maximum finite magnitudes) and flips to `w >= 0`, so `exp(log(pose))` always reconstructs the same pose, possibly with the opposite quaternion sign.

## 3. API reference

### 3.1 JS checked API (`index.mjs` / `index.cjs`)

```js
import {exp, log, expBatch, logBatch, expInto, logInto} from 'vaektor';
```

| Function | Signature | Behaviour |
|---|---|---|
| `exp` | `(Float64Array[6]) → Float64Array[7]` | one twist → pose |
| `log` | `(Float64Array[7]) → Float64Array[6]` | one pose → twist |
| `expBatch` | `(input, offset, output, start, count) → output` | `count` twists → poses |
| `logBatch` | same shape | `count` poses → twists |
| `expInto` / `logInto` | `(input, offset, output, start) → void` | historical fast entry point, no dimension checks |
| `jacobian` | `(Float64Array[6]) → Float64Array[36]` | left Jacobian `J_l(xi)`, row-major 6×6 |
| `jacobianInverse` | `(Float64Array[6]) → Float64Array[36]` | `J_l(xi)^-1`; `RangeError` where `J_l` is singular (θ = 2πk, k ≠ 0) |

Checked behaviour:

- `TypeError` if a buffer is not a `Float64Array`.
- `RangeError` for non-integer/negative `count`, out-of-bounds spans, non-finite inputs, or non-representable results.
- The whole batch is computed into a staging buffer before being written: overlapping input/output views are safe and a late error writes nothing.
- `expInto` / `logInto` remain the unchecked fast path (same kernels as `vaektor_noalloc.cjs`).

TypeScript declarations: `release/index.d.ts` (strict-mode compiled and executed in both ESM and CJS consumers, see `consumer/`).

### 3.2 JS fast kernel (`vaektor_noalloc.cjs`)

```js
const {expInto, logInto, jacobianInto, jacobianInvInto} = require('./vaektor_noalloc.cjs');
expInto(input, i, output, o);   // no validation, no allocation
logInto(input, i, output, o);   // throws RangeError on a zero quaternion
jacobianInto(input, i, output, o);    // 36 doubles per twist
jacobianInvInto(input, i, output, o); // inverse, same layout
```

### 3.3 C ABI (`vaektor.h`)

```c
int vaektor_se3_exp(const double twist[6], double pose[7]);
int vaektor_se3_log(const double pose[7], double twist[6]);
int vaektor_se3_exp_batch(const double *twists, double *poses, unsigned long count);
int vaektor_se3_log_batch(const double *poses, double *twists, unsigned long count);
int vaektor_se3_jacobian(const double twist[6], double jacobian[36]);
int vaektor_se3_jacobian_inv(const double twist[6], double inverse[36]);
```

The Jacobian functions write a row-major 6×6 matrix over `(rho, phi)`.

Return codes: `0` success, `-1` invalid input (null pointer or non-finite value), `-2` non-representable result (overflow) or zero quaternion. The batch functions stop at the first failing element, so a partial prefix may already be written.

### 3.4 WASM module (`vaektor.wasm`)

Exports the same C functions plus `memory`. **Zero imports** – it is fully freestanding and needs no JS math functions. Callers pass byte offsets into linear memory (8 bytes per double). The shipped `vaektor.wasm` was rebuilt from source with `build.sh` (Clang, 2026-12-19) and exports the Jacobian functions; the WASM CI job rebuilds it on every push and cross-checks exp/log/Jacobian against the JS kernel on the full 16 384-twist corpus. The wasm stack occupies `[1024, 66560)`, so caller buffers must live above 66560 (all tests now do).

## 4. Repository map

```
VAEKTOR/
├── README.md                  project front page
├── CODEX.md                   this document
├── AUDIT.md                   v3.11.0 audit: 10 required + 10 delivered items
├── SHA256SUMS                 293 checksums of every archived file
├── vaektor-3.11.0.tgz         installable npm package (same files as release/)
├── consumer/                  TypeScript consumer examples (ESM + CJS)
│   ├── example.mts
│   └── example.cts
├── examples/                  standalone uses of the engine (see §11)
│   ├── pose-codec.mjs         SE(3) pose codec (log -> quantized twist -> varint -> exp)
│   ├── pose-codec.test.mjs
│   ├── quaternion-filter.mjs  geodesic S^3 attitude filter
│   └── quaternion-filter.test.mjs
├── package.json               root scripts for the examples tests
├── release/                   active development tree (source of the tgz)
│   ├── vaektor.c / vaektor.h  C99 kernel + ABI
│   ├── standalone_math.c      freestanding sin/cos/atan2/hypot for WASM
│   ├── math.h                 declarations used by the freestanding build
│   ├── build.sh               clang → vaektor.wasm (then validate_bench)
│   ├── vaektor.wasm           shipped WASM build (zero imports)
│   ├── vaektor_noalloc.cjs    fast JS kernel
│   ├── index.cjs/mjs/d.ts     checked public API + types
│   ├── inputs.bin             16 384 deterministic twists (48 bytes each)
│   ├── test_*.cjs/mjs         test suite (see §5)
│   ├── native_test.c          C99 native smoke test
│   ├── fair_bench.cjs         fair JS/WASM benchmark
│   ├── validate_bench.cjs     kernel cross-check + benchmark on inputs.bin
│   ├── fair-results.json      latest fair benchmark medians
│   ├── results.json           cross-check + end-to-end timings
│   └── REPORT-v3.5 … v3.10.md per-version engineering notes
└── originals/                 complete history archive (see §9)
    ├── VAEKTOR/               earlier releases, reports, benchmarks, assets
    ├── SPEAR-Lie32/           float32 predecessor: paper, fuzz logs, C headers
    └── PRIMEBORNE/            engine adapter + vaektor v3.7 wasm
```

## 5. Validation

Run from `release/` with Node ≥ 20 (no dependencies):

```
npm test            # test_edge, test_invalid, test_pi_pose, test_contract, test_stress, test_jacobian
npm run benchmark   # fair_bench.cjs
node validate_bench.cjs
cc -std=c99 vaektor.c native_test.c -lm -o native_test && ./native_test
```

| Test | What it proves | Result (2026-12-18, Node 24.13) |
|---|---|---|
| `test_edge.cjs` | round-trip twist→pose→twist over angles 0…π−1e-9, 4 axes, 3 translations | 120 cases, max abs error 8.655e-13 |
| `test_invalid.cjs` | WASM rejects NaN/±Inf and a zero quaternion | 4/4 checks |
| `test_pi_pose.cjs` | at exactly π, JS and WASM logs reconstruct the same pose | 12 cases, max quat 4.44e-16, max translation 1.42e-14 |
| `test_contract.mjs` | API contract, analytic screw motion, 2048 seeded near-π poses | pass |
| `test_stress.cjs` | JS vs WASM kernel agreement over 204 angle/axis/scale cases | 204 cases, 0 failures, max exp diff 2.22e-10 |
| `test_jacobian.mjs` | Left Jacobian vs its 6×6 series over 52 twists (θ up to 2π−0.01), `J J^-1 = I`, first-order derivative identity, C-free input validation | pass, series diff < 1e-11 |

At exactly θ = π the raw `log` coordinates can differ between JS and WASM by up to 146 in one component (recorded in `stress-results.json`); both representations reconstruct the same pose within tolerance. Raw-coordinate comparison at π is meaningless by construction.

## 6. Benchmarks

Two different protocols, both machine-dependent – do not compare across machines or mix the two files.

`fair-results.json` (n = 16 384, 31 runs, median ns/op; JS preallocated arrays, WASM includes memory copies):

| Path | Median ns/op |
|---|---:|
| JS exp | 54.4 |
| WASM exp (incl. copies) | 103.1 |
| JS log | 105.1 |
| WASM log (incl. copies) | 141.3 |

`results.json` (cross-check on the same corpus + end-to-end):

| Metric | Value |
|---|---:|
| max exp difference JS/WASM | 2.57e-15 |
| max log difference JS/WASM | 3.94e-13 |
| max Jacobian / inverse difference JS/WASM | 1.60e-14 / 4.30e-14 |
| WASM imports | none |
| end-to-end exp / log (ns/op) | 146.1 / 196.3 |

The WASM path is slower here because every call crosses the JS boundary and copies buffers; the JS kernel wins for small batches, WASM for bulk work inside one call.

## 7. Audit 3.11.0 (`AUDIT.md`)

Ten required fixes, all verified:

1. No silent out-of-bounds writes – batch JS spans and offsets checked before writing.
2. Invalid inputs refused – Float64 contract, finite values, non-zero quaternion.
3. Consistent output on late errors – staged buffer, sentinel test with a second invalid quaternion.
4. Overlapping views supported – two-row shifted-view test with a width change.
5. Extreme quaternions normalized in JS – same orientation from subnormal to max finite.
6. Deterministic log at the exact half-turn in JS – `q` and `−q` give the same twist.
7. Physical magnitude tested at π – reconstructed poses compared over all 204 cases.
8. Both sides of the branch cut explored – 2 048 axes with deterministic perturbations.
9. Independent analytic check – quarter-turn rotation with coupled translation, JS and native C.
10. Validation fails on out-of-tolerance gaps or NaN – differential thresholds and stress exit code.

Ten delivered extras: scalar `exp`/`log`, JS batches, ESM entry, CommonJS compatibility, TypeScript declarations, offline-installable TGZ, conventions/errors guide (`release/README.md`), refreshed performance results, original-file traceability, reproducible native test.

## 8. Lineage

The archive keeps every found copy of every artifact, by path and checksum. Two predecessor projects:

**SPEAR-Lie32** (float32 approximations, `originals/SPEAR-Lie32/`): paper with polynomial `Log`/`Exp`/`Jl`/`Jl⁻¹` approximations, checked and "world-safe/world-selective/compensated" floating-origin variants, libFuzzer/ASan campaigns, differential SE(3) tests, WASM v0.4. Claimed speedups (8×–32×) are reported, not independently verified; the paper itself is flagged as user-supplied text.

**VAEKTOR** (`originals/VAEKTOR/`): v0.6 WASM → v0.7–v1.0 transactional/safe kernels → `vaektor-three` adapters v1.1–v1.9 → native C99 v2.6/v2.7 → TypeScript foundation v2.2/v2.3 → math benchmarks v2.4 → f64 no-allocation v2.8/v2.9 → v3.0 checkpoint … v3.9 numeric experiment → v3.10 quickfix/local-verified → **3.11.0** (current, audited).

**PRIMEBORNE** (`originals/PRIMEBORNE/`): engine adapter around the v3.7 WASM.

Every version's zip (v0.6 → v3.10), WASM binaries, benchmark PNGs, dashboards and reports are preserved. `SHA256SUMS` covers all 293 archived files.

## 9. Assets

- `originals/VÆKTOR Orbit Logo Animation.gif` – logo animation (82 KB).
- `originals/VAEKTOR/benchmark-v3.1…v3.4.png` – benchmark charts.
- `originals/VAEKTOR/dashboard-v3.1…v3.4.html` – early dashboards.
- `media/` – demo video and poster rendered with the engine (this repo).
- WASM builds: `release/vaektor.wasm` (3.11.0), `originals/*/vaektor*.wasm`, `originals/PRIMEBORNE/engine/vaektor-v3.7.wasm`, `originals/SPEAR-Lie32/spear_lie32-v0.4.wasm`.

## 10. Known limits

- **At exactly θ = π** the log is non-unique; JS and C coordinates may differ. Compare poses, not components.
- **The Jacobian is singular at θ = 2πk** (k ≠ 0): the inverse refuses those twists, and near them `J J^-1` loses accuracy (≈ 1e-11 at θ = 2π − 0.01).
- The WASM C batch API can leave a partial prefix on error (no staging); the JS checked API is transactional.
- Very large rotation angles rely on the freestanding argument reduction, which is documented as experimental (`standalone_math.c`).
- Dual-licensed: **GNU AGPL-3.0-only** ([`LICENSE`](LICENSE)) for open-source/academic use, or **Commercial License** ([`LICENSE-COMMERCIAL.md`](LICENSE-COMMERCIAL.md)) for proprietary, closed-source, OEM, or SaaS deployment.
- Not production-certified: the release criteria in the historical roadmap require ABI stability, browser coverage, reproducibility and provenance documentation.
- Benchmarks are single-machine numbers; treat them as indicative only.
- The original legacy WASM binary from the SPEAR era is unavailable, so byte-level parity with it can never be claimed.

## 11. Examples and integrations

`examples/` contains standalone scripts that use the checked API
(`release/index.mjs`) for real tasks. They are adapted from ideas found in the
XENO ecosystem; no XENO code was copied (those repositories contain no SE(3)
math to reuse).

| Script | What | Provenance |
|---|---|---|
| `pose-codec.mjs` | Compact SE(3) pose codec: `log` → quantized twist → ZigZag varint, delta across poses, `exp` on decode | XENO compression work (Top-7 exponent coding, varint codecs) |
| `quaternion-filter.mjs` | Geodesic S³ attitude filter: predict with `exp`, correct with `log`, spike healing, double cover | XENO-2765 `usecases/xeno_wild/wild3.c` (drone IMU S³ AR(2)) |
| `ik-elbow.mjs` | Two-link arm IK: shoulder orientation from `exp`, elbow from the recovered SPEAR kernel | superspear `integrations/3dspear-kit/js/ikElbow.js` (MIT) |

Measured on this machine (2026-12-18):

| Metric | Result |
|---|---|
| Pose codec, 1000-pose screw trajectory, absolute | 11.17 bytes/pose vs 56 raw = 5.0× |
| Pose codec, delta coding | 8.03 bytes/pose = 7.0×, max error 0.0042° / 0.0008 |
| S³ filter, 2000 samples (σ = 0.03 rad, 8 spikes) | RMS 9.01° → 1.87° (4.8×), 8/8 spikes healed |

Tests: `node --test "examples/*.test.mjs"` (12 tests) or `npm test` at the
repository root. CI runs them on every push.

Known limits: the codec is lossy and twist-space rounding couples rotation into
translation (≈ `stepRotation × |rho|`); near θ = π the angle error doubles. The
filter has no gyro-bias model and its gains were tuned on synthetic data.

## 12. Reproducibility

- Node 24.13 (tested), Node ≥ 20 expected; zero npm dependencies.
- WASM rebuild: `bash release/build.sh` with Clang (wasm32 target) and wasm-ld. The shipped binary was rebuilt from source in CI on 2026-12-19 and passed all 16 384 corpus comparisons (exp, log, Jacobian) plus the regression suites.
- Native: `cc -std=c99 vaektor.c native_test.c -lm`.
- Integrity: `sha256sum -c SHA256SUMS` → all 293 files OK (verified 2026-12-18).
- CI: `.github/workflows/ci.yml` runs the JS matrix (Node 20/22/24), the native C test with `-Werror`, and a WASM rebuild from source on every push.
