# VÆKTOR

<p align="center"><img src="media/logos/vaektor-logo.png" alt="VAEKTOR" width="240"></p>

[![CI](https://github.com/bahira/Vaektor/actions/workflows/ci.yml/badge.svg)](https://github.com/bahira/Vaektor/actions/workflows/ci.yml)

**SE(3) exponential and logarithm maps in Float64** – JavaScript, C99 and freestanding WebAssembly.

VAEKTOR converts between twists `[rho, phi]` (6 doubles) and poses `[qw, qx, qy, qz, t]` (7 doubles) for rigid body transforms in 3D. Experimental, no dependencies.

![VAEKTOR character animation](media/vaektor-character.gif)

## Quick start

```js
import {exp, log, jacobian} from 'vaektor';

const pose = exp(Float64Array.of(1, 0, 0, 0, 0, Math.PI / 2));
console.log(pose);      // [qw, qx, qy, qz, tx, ty, tz]
console.log(log(pose));  // back to the twist
const J = jacobian(Float64Array.of(1, 0, 0, 0, 0, Math.PI / 2)); // 6x6 left Jacobian
```

Native C:

```c
#include "vaektor.h"
double twist[6] = {0,0,0,0,0,1.5707963267948966};
double pose[7];
vaektor_se3_exp(twist, pose);   // 0 on success
```

## What is in here

| Path | Contents |
|---|---|
| `vaektor-3.11.0.tgz` | installable offline package |
| `release/` | active source, WASM, tests, benchmarks |
| `originals/` | complete history v0.6 → v3.10 + SPEAR-Lie32 + PRIMEBORNE |
| `consumer/` | TypeScript ESM/CJS usage examples |
| `media/` | demo video rendered with the engine |
| `CODEX.md` | full documentation: math, API, tests, lineage |
| `AUDIT.md` | 3.11.0 audit report |
| `SHA256SUMS` | checksums of all 293 archived files |

## Validation

From `release/` (Node ≥ 20, no install step):

```bash
npm test          # edges, invalid inputs, π poses, contract, JS/WASM stress
npm run benchmark # fair JS/WASM benchmark
node validate_bench.cjs
cc -std=c99 vaektor.c native_test.c -lm -o native_test && ./native_test
```

## Examples

Standalone uses of the engine, adapted from ideas in the XENO ecosystem:

```bash
npm test                          # pose codec + S^3 filter tests (12)
node examples/pose-codec.mjs      # SE(3) pose codec: 7x smaller, 0.0042 deg max error
node examples/quaternion-filter.mjs # geodesic S^3 filter: 9.01 deg -> 1.87 deg RMS
```

At exactly θ = π the logarithm is not unique (`q` and `−q` are the same pose); JS and C may return different but pose-equivalent coordinates there.

## Links

- [Release v3.11.0](https://github.com/bahira/Vaektor/releases/tag/v3.11.0) – offline package
- [Full motion video](media/vaektor-character.mp4) – 4 s robot loop, rendered with the engine
- [Issues](https://github.com/bahira/Vaektor/issues) · [Milestones](https://github.com/bahira/Vaektor/milestones)

## Status

Experimental, not production-certified. UNLICENSED – all rights reserved (see `LICENSE`). The benchmark numbers are single-machine and indicative only.

Full details: **[CODEX.md](CODEX.md)**.
