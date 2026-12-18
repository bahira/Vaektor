# VÆKTOR — local-only numerical checkpoint

- GitHub not accessed. No GitHub Actions.
- Existing 204-case componentwise stress: 201/204 pass; three differences at theta=pi.
- New pose-equivalence test at theta=pi: 12/12 pass (4 axes × 3 translation scales).
- Maximum quaternion component difference after sign alignment: 4.44e-16.
- Maximum translation difference: 1.42e-14.
- `npm test`: success (120 roundtrips, 4 invalid-input tests, 12 pose-equivalence tests).
- At pi, different logarithm coordinates can encode the same physical pose. More randomized near-pi testing is still recommended.
