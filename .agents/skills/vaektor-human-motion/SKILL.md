---
name: vaektor-human-motion
description: Choreograph, procedurally generate, convert (BVH / Ajian JSON), retarget (51-joint to 20-bone RigMesh-3D via SO(3) mirror conjugation), and biomechanically audit human motion clips in bahira/Vaektor (human-motion.mjs, bvh-codec.mjs, docs/motion-lab.html, docs/chrono-aether/motion-director.mjs, and MCP motion tools). Use when generating walk/jog/run/sprint curves, conversational gestures, sparse key-pose reconstruction, BVH or Ajian Motion JSON I/O, or diagnosing foot slide/dip/pop/balance/ZMP failures. Do not use for non-humanoid RigMesh cutout/PBR calibration (use vaektor-character-factory) or general SE(3) control math.
---
# VÆKTOR Human Motion, Biomechanics & BVH Skill

Clean-room zero-dep ESM stack (`engine/human-motion.mjs`, `engine/bvh-codec.mjs`, `docs/engine/*.mjs` mirrors, `docs/motion-lab.html`, `docs/chrono-aether/motion-director.mjs`).

## 1. Schema & Coordinate Parity
- **51-joint schema**: `HUMAN_RIG_JOINTS`, `HUMAN_RIG_JOINT_COUNT = 51`, `HUMAN_RIG_JOINT_INDEX`, `createHumanRigSkeleton`, `evaluateHumanMotionFrame`. Metres, `+Y` up, `+Z` forward, **`+X` actor right**, scalar-first **`WXYZ`** quaternions with continuous hemisphere alignment.
- **Ajian JSON (`parseAjianMotionJSON` / `exportAjianMotionJSON`)**: `207` floats/row (`rootPos[3]` + `51 × XYZW`).
- **BVH (`exportBVH` / `parseBVH`)**: cm (`×100`), intrinsic `ZXY` unwrapped degrees, `End Site`, arbitrary 3/6 channel orders, CRLF/LF, strict malformed rejection; supports both 51-joint and 20-bone clips.
- **`SO(3)` Mirror Conjugation to 20-bone `RigMesh-3D`**: `RigMesh-3D` uses **`+X` actor left**. `retargetMotionToVaektorRig()` (`AJIAN_TO_VAEKTOR_BONE_MAP`, `clipToVkp1Frames`) applies proper `SO(3)` mirror conjugation `M = diag(-1, 1, 1)`: `pos.x → -pos.x`, `quat (w,x,y,z) → (w,x,-y,-z)`, `det = +1` onto `HUMANOID_BONE_NAMES`.

## 2. Biomechanics & Anti-Pop Solver Invariants
- **Curved locomotion (`generateCurvedLocomotion`)**:
  - `stepLengthForSpeed = clamp(0.42 + 0.14*v, 0.44, 1.05)` (exceeding `0.838 m` leg reach triggers hip-ceiling collapse, `5.28 g` fall / `11.63 BW` load).
  - `dutyFactorForSpeed = clamp(0.30/sl, 0.27, 0.56)`, C¹ `sin²(πu)` swing lift, acceleration-bounded bounce, auto `60 fps` when `speed > 2.6 m/s`, smooth quintic `relaxed→cup` finger blend over `2.2..3.0 m/s`.
- **Attainable hip-ceiling IK**: include low-clearance feet (`footY <= REST_FOOT_Y + 0.16`), ±1 frame min-erosion + multi-pass Gaussian `smooth1D` + `+0.018 m` hard margin. **Never** re-clamp with raw `Math.min(smoothed, capped)` (creates sharp V-notches and `1.3–3.8 cm` knee pop).
- **Scene composer (`compileMotionScene`)**: `look` (eye-lead `0s`, neck `+0.04s`, chest `+0.09s`), `nod`, `shake`, `bow`, `shift`, `squat`, `wave`, `arm`, `walk`, `gesture`, `rotate`. Keep `squat` counterbalance gentle (`pelvisZ = -0.03 * squatDepth`) and fades smooth so ZMP stays inside the support polygon.
- **Gestures & sparse poses**: `planConversationalGestures` (`9` `GESTURE_FORMS`, `11` `GESTURE_PURPOSES`, `0.18 s` explicit arm-reservation buffer, `applyPalmCarryDigits`). `reconstructSparseKeyPoses`: `0..40` tick grid, `SO(3)` `qSquad` + Catmull-Rom root + optional foot lock.
- **Known `solveArmChainIK` forearm twist quirk**: `docs/engine/human-motion.mjs:662` (`qSwingBasis` with `restHint=[0,0,1]`) can twist forearms `151.9°–179.9°` on IK `gesture` forms. In production scenes like `docs/chrono-aether/motion-director.mjs` (6 pre-baked `100/100` clips: `walk`, `sprint`, `dialogue_expressive`, `campfire_warm`, `victory_flourish`, `guard_ready` with bone-mask preservation of 2H weapon IK), route `planConversationalGestures` schedules into symmetric anatomical Euler `arm` events instead.

## 3. 8-Metric Physics Oracle & Synthetic Test Pitfalls
- `auditMotionBiomechanics(clip, opts)`: `slide`, `dip`, `pop`, `fall`, `load`, `grip`, `balance` (Andrew's Monotone Chain `convexHull2D`/`distToConvexPolygon2D` over 6 sole points `lHeel/lBall/lToe/rHeel/rBall/rToe` + segment-weighted CoM `sum = 1.000`), `quatContinuity`/`handFollow`/`fingerFold`.
- **Synthetic defect injection pitfalls**:
  - Inject `pop` on `rightUpperArm` — NOT `rootY` (which toggles foot-contact `±0.05 s` suppression).
  - Inject `balance` via `-90°` backward `spine` + upper-arm lean around `X` so ZMP falls `> 5 cm` behind heels (`-0.028 m`).

## 4. MCP, Exporter & Showcase Entry Points
- Tools (`64/18/11` MCP `2025-06-18`): `vaektor_motion_compose`, `vaektor_motion_locomotion`, `vaektor_motion_check`, `vaektor_bvh_codec`, `vaektor_export_asset` (`format: 'bvh'`).
- Resource / Prompt: `vaektor://human-motion-guide`, `choreograph_and_certify_human_motion`.
- Live showcases: `docs/motion-lab.html` (drag-and-drop `.bvh`/`.json`, `51↔20` toggle, Canvas2D `?fallback=2d`) and `docs/chrono-aether.html` (`motion-director.mjs` 6 pre-baked `100/100` clips + 1-click `.bvh` export).

## 5. Clean-Room License Boundary (`NOTICE.md`)
- Only MIT-clean code/schema/format concepts live in `bahira/Vaektor`.
- Keep external Ajian Motion clones read-only inside `$ART/scratch/ajian_motion` for interop checks.
- **ZERO** `Ajian-AC02`, `Start.html`, `Motions/*`, or `.npz` neural weights copied into `bahira/*`.

## 6. Verification
```bash
node --test engine/human-motion.test.mjs
npm run audit:html
npm run mcp:doctor
```
