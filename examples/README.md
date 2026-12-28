# Examples

Real use cases for VAEKTOR's `exp` / `log`, adapted from ideas found across the
XENO ecosystem. They are standalone Node scripts (no dependencies) that import
the checked API from `release/index.mjs`.

| File | What | Provenance |
|---|---|---|
| `pose-codec.mjs` | Compact SE(3) pose codec: `log` → quantized twist → ZigZag varint (delta across poses) → `exp` | XENO compression work (Top-7 exponent coding, varint codecs) |
| `pose-codec.test.mjs` | Round-trip, error bounds, compression ratio, invalid input | – |
| `quaternion-filter.mjs` | Geodesic S³ attitude filter (predict/correct on the manifold, outlier healing, double cover) | XENO-2765 `usecases/xeno_wild/wild3.c` (drone IMU S³ AR(2)) |
| `quaternion-filter.test.mjs` | Accuracy vs raw measurements, spike healing, unit norm, `q / −q`, determinism | – |
| `ik-elbow.mjs` | Two-link arm IK: shoulder orientation from `exp`, elbow from the recovered SPEAR kernel | superspear `integrations/3dspear-kit/js/ikElbow.js` (MIT) |
| `ik-elbow.test.mjs` | Kernel vs `acos`, forward kinematics, clamping, pole degeneracy, shoulder aiming | – |
| `certified-se3-argmax.mjs` | `S2` `VAEKTOR-OMEGA`: exact SE(3) nearest-pose B&B (AABB + S³ cone) + `XPv4-ADAPTIVE` `< 12.5%` probe guard & CLI JSON runner | `omega-inference` / `XPv4-ADAPTIVE` |
| `certified-se3-argmax.test.mjs` | Clustered pruning (`>= 85%`), uniform 16-query exactness, and adaptive fallback parity | – |
| `se3-mitm.mjs` | Exact SE(3) Lie-group MITM pose-library retrieval modulo `q ~ −q` ($\theta = \pi$ safe) | Idea adapted from [`xeno-algebraic-jewels`](https://github.com/bahira/xeno-algebraic-jewels) (MIT) |
| `se3-mitm.test.mjs` | $\mathbb{Z}_2$ invariance at $\theta = \pi$, exact match vs brute force across noise levels | – |

Run:

```bash
node examples/pose-codec.mjs           # prints the compression table
node examples/quaternion-filter.mjs    # prints the filter summary
node examples/certified-se3-argmax.mjs # prints S2 clustered/uniform JSON stats
node --test "examples/*.test.mjs"      # or: npm test at the repository root (21/21 PASS)
```

## Numbers (measured, not committed)

- Pose codec, 1000-pose screw trajectory: **5.0× smaller** than 56 raw bytes/pose,
  **7.0×** with delta coding; max error **0.0042°** rotation, **0.0008** translation.
- S³ filter, 2000 noisy IMU samples (3 Hz wobble, σ = 0.03 rad, 8 injected spikes):
  RMS error **9.01° → 1.87°** (4.8×), all 8 spikes healed.
- Two-link IK, 1000 random reachable targets: max forward-kinematics error
  **3.9e-17**; the SPEAR elbow kernel matches `acos` to 1e-12 over z ∈ (−1, 1).
- SE(3) MITM, `256×256` (65,536 composed poses, pure JS): **17.4×** faster (`0.68 ms` vs `11.81 ms` BF), **1/256** block-pairs opened, exact match including flipped target quaternion (`q → −q`).

## Honest limits

- The codec is lossy by design: quantization steps are `1e-4` rad and `1e-3`
  (translation units). Twist-space rounding couples the two: translation error is
  about `stepRotation × |rho|`, and near θ = π the reconstruction can flip to the
  equivalent orientation on the other side (angle error doubles). Both effects
  are covered by the tests.
- Quantized components must fit in int32 (e.g. translations up to ~2·10⁶ with
  1 mm steps); out-of-range poses throw a `RangeError` instead of wrapping.
- The filter is a first-order predictor with no gyro-bias model; the gains
  (`kp = 0.4`, `ki = 0.2`) were tuned on the synthetic stream in this folder, not
  on real hardware.
- Nothing here was copied from XENO repositories: only the ideas were adapted,
  and the implementations are VAEKTOR-based (the XENO code has no SE(3) math to
  reuse).
