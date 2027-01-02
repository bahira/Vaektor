#!/usr/bin/env node
// Zero-dependency stdio MCP server for the VAEKTOR SE(3) engine (JSON-RPC 2.0, MCP 2025-06-18).
// Supports NDJSON (\n-delimited), multi-header Content-Length framing, and JSON-RPC batch arrays.
// All diagnostics go to stderr; stdout carries JSON-RPC 2.0 messages exclusively.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  loadVaektorWasm,
  canonicalQuat,
  compose,
  invert,
  relative,
  transformPoint,
  interpolate,
  geodesicDistance,
  poseToMatrix4,
  matrix4ToPose,
  eulerToQuat,
  quatToEuler,
  axisAngleToQuat,
  quatToAxisAngle,
  xyzwToPose,
  poseToXyzw,
  solveTwoBoneIK,
  forwardKinematics,
  encodePosesBase64,
  decodePosesBase64,
  createFilter,
  angleBetween,
  syntheticStream,
  buildPoseSuperPages,
  certifiedNearestPose,
  getEngineInfo,
  runSelfCheck,
  evalSE3Spline,
  sampleSE3Spline,
  splineVelocityTwist,
  frechetMeanSE3,
  poseCovarianceSE3,
  registerPointsSE3,
  solveChainIK,
  optimizePoseGraph,
  decomposeScrew,
  sweptBoundingRadius,
  poseToDualQuat,
  dualQuatToPose,
  blendDualQuats,
  diffTrajectories,
  simulateFractureBurst,
  simulateCrowdFlow,
  createSkeleton,
  evaluateRig,
  skinMeshDQS,
  detectHitboxCollisions,
  raycastHitbox,
  createClothGrid,
  stepCloth,
  computeMeshBounds,
  createMitmIndex,
  mitmSearchSE3,
  bruteForceMitmSE3,
  makeClusteredPoseLibrary,
  kulischSum,
  kulischDot,
  welfordStats,
  freivaldsVerifyMatVec,
  freivaldsVerifyMatMul,
  freivaldsVerifyConv1D,
  freivaldsVerifyLinearSystem,
  mahlerCirculantLogDet,
  createComputeReceipt,
  valuationRbfPrefilterF32,
  valuationGaussianPrefilterF32,
  buildUVSphere,
  buildTorus,
  buildGrid,
  buildCapsule,
  buildBoxMesh,
  exportOBJ,
  createParticleSystem,
  emitParticleBurst,
  stepParticleSystem,
  lookAtPose,
  orbitCameraPose,
  createShotTrack,
  evalCutsceneDirector,
  computeFollowCamera,
  createWorldSpec,
  sampleBiomeAt,
  clampToWalkable,
  findPortalPath,
  validateWorldGraph,
  evalStyleRank,
  resolveTacticalStrike,
  evalWeaponProgression,
  createQuestState,
  applyQuestEvent,
  claimQuestReward,
  generateSceneBlueprint,
  IMG_TO_VAEKTOR_MODES,
  IMG_TO_VAEKTOR_PRESETS,
  SKELETON_TYPES,
  createPresetImage,
  imgToVaektor,
  adaptModelToVaektorRig,
  exportAsset,
  computeParetoFrontier,
  selectParetoOptimal,
  loadHoloStackXl,
  signSe3Receipt,
  verifySe3Receipt,
  VAEKTOR_SE3_SCHEMA,
  XL_MIND_SE3_SCHEMA,
  buildQuantizedBVH,
  cullBVHFrustum,
  inspectFabMegascansBundle,
  createHiZPyramid,
  rasterizeOccludersToHiZ,
  cullBVHFrustumAndHiZ,
  LOOK_PRESETS,
  LOOK_PRESET_IDS,
  auditSceneGrounding,
  auditCraftHtml,
  buildMeshletClusters,
  cullMeshletClusters,
  FOLEY_PRESETS,
  buildFoleyGraphSpec,
  CRAFT_PALETTES,
  buildGrainDataURI,
  buildCraftCSS,
  createBoidsState,
  stepBoids,
  createWaveField,
  splatWaveImpulse,
  stepWaveField,
  GRAY_SCOTT_PRESETS,
  createGrayScottState,
  stepGrayScott,
  chladniField,
  createChladniGrains,
  stepChladniGrains,
  createLBM2D,
  stepLBM2D,
  dijkstraGrid,
  evalLogSpaceZoom,
  CRAFT_SHADER_SNIPPETS,
  PBR_TEXTURE_KINDS,
  generatePBRTextureSet,
  BLUEPRINT_TEMPLATES,
} from '../engine/index.mjs';
import { readFileSync } from 'node:fs';
import { createSE3EKF } from '../engine/se3-ekf.mjs';
import { runSe3FuzzSuite } from '../engine/fuzzer.mjs';
import {
  adjointSE3,
  lieBracketSE3,
  se3PDController,
  minimumJerkSE3,
  solveFABRIK,
  bchComposeTwists,
  se3RightJacobian,
  se3RightJacobianInv,
  projectToSO3Polar,
  detectGimbalRisk,
} from '../engine/se3-control.mjs';
import {
  rayTriangleIntersectMT,
  buildMeshBVH,
  raycastMeshBVH,
  gjkIntersect,
  computeConvexHull3D,
  simplifyMeshQEM,
  computeMeshVolumeAndCentroid,
  computeOBBFromPoints,
  packRectanglesShelf,
  computeUVStretchMetrics,
} from '../engine/geometry-pro.mjs';
import {
  crossFadePosesSE3,
  additivePoseBlend,
  blendSpace1D,
  extractRootMotionDelta,
  solveFootLockIK,
  solveLookAtConstraint,
  createSpringDamperSE3,
  stepSpringDamperSE3,
  bakeAnimClipToVKP1,
  compressAnimClipKeyframes,
} from '../engine/anim-graph.mjs';
import {
  createRigidBodyWorld,
  addRigidBody,
  stepRigidBodyWorld,
  auditPhysicsEnergy,
  computeBallisticArc,
  buildNavMeshFromGrid,
  findNavPathAStar,
  stepORCAAgents,
  buildFlowField2D,
  computeImpactDamage,
} from '../engine/physics-world.mjs';
import {
  rgbToOklab,
  auditPaletteContrast,
  agxTonemap,
  kelvinToRGB,
  computeSunPosition,
  projectEnvToSH9,
  evalSH9Irradiance,
  computeRayleighMieSky,
  generateOklchRamp,
  computeExposureEV100,
  ev100ToExposure,
  PBR_MATERIAL_LIBRARY,
  PHYS_IOR_TABLE,
} from '../engine/color-lighting.mjs';
import {
  MUSIC_SCALES,
  quantizeToScale,
  generateEuclideanRhythm,
  generateMarkovMelody,
  generateChordProgression,
  computeBinauralPan,
  computeAcousticRayOcclusion,
  synthesizeChiptuneFanfarePCM,
  measureAudioLoudness,
} from '../engine/music-dsp.mjs';
import {
  loadPhysicsXl,
  stepVerletBatchJS,
  stepParticleFieldJS,
} from '../engine/xl-physics.mjs';
import { SHOWCASE_DIRECTORY } from '../engine/portal-bridge.mjs';
import { exporterRegistry } from '../engine/img-to-vaektor/exporters.mjs';
import {
  HUMAN_RIG_JOINTS,
  HUMAN_RIG_JOINT_COUNT,
  GESTURE_FORMS,
  GESTURE_PURPOSES,
  DEFAULT_BIOMECH_LIMITS,
  planConversationalGestures,
  generateCurvedLocomotion,
  compileMotionScene,
  reconstructSparseKeyPoses,
  auditMotionBiomechanics,
  retargetMotionToVaektorRig,
} from '../engine/human-motion.mjs';
import {
  exportBVH,
  parseBVH,
  parseAjianMotionJSON,
  exportAjianMotionJSON,
} from '../engine/bvh-codec.mjs';
import { decodeBase64ImageRGBA, loadImageFileRGBA, RIGMESH_ASSET_PRESETS, RIGMESH_ASSET_PRESET_IDS } from '../scripts/image-io.mjs';
import { parseGLB, computeAutoSkin } from '../docs/vaektor-glb.mjs';

const SERVER_NAME = 'vaektor-mcp';
const SERVER_VERSION = '3.13.0';
const ALL_MCP_PRESETS = Object.freeze([...IMG_TO_VAEKTOR_PRESETS, ...RIGMESH_ASSET_PRESET_IDS]);
const SUPPORTED_PROTOCOLS = new Set(['2025-06-18', '2025-03-26', '2024-11-05']);
const DEFAULT_PROTOCOL = '2025-06-18';
const MAX_BATCH = 10000;
const MAX_PIPELINE_STEPS = 32;
const REPO_ROOT_URL = new URL('../', import.meta.url);
const SELF_PATH = fileURLToPath(import.meta.url);

let mcpHoloStackXlPromise = null;
async function getMcpHoloStackXl() {
  if (!mcpHoloStackXlPromise) {
    const wasmPath = fileURLToPath(new URL('docs/vaektor-xl-holostack.wasm', REPO_ROOT_URL));
    mcpHoloStackXlPromise = fs.readFile(wasmPath).then((bytes) => loadHoloStackXl(bytes));
  }
  return mcpHoloStackXlPromise;
}

let mcpPhysicsXlPromise = null;
async function getMcpPhysicsXl() {
  if (!mcpPhysicsXlPromise) {
    const wasmPath = fileURLToPath(new URL('docs/vaektor-physics-xl.wasm', REPO_ROOT_URL));
    const bytes = readFileSync(wasmPath);
    mcpPhysicsXlPromise = loadPhysicsXl(bytes);
  }
  return mcpPhysicsXlPromise;
}

const LOG_LEVELS = new Set(['debug', 'info', 'notice', 'warning', 'error', 'critical', 'alert', 'emergency']);
let currentLogLevel = 'info';

const SERVER_INSTRUCTIONS = [
  'VÆKTOR v3.13.0 — Certified Float64 SE(3) Lie algebra & game-engine MCP server backed by freestanding 0-import vaektor.wasm (11,054 B) + companion XL SIMD128 kernels (vaektor-craft-xl.wasm 4,086 B, vaektor-physics-xl.wasm 2,946 B).',
  'Surface: 64 read-only annotated tools (with outputSchema), 18 vaektor:// resources, 11 workflow prompts, 12 exporters, 9 scene blueprint templates.',
  'Conventions: twist=[rho_x,rho_y,rho_z,phi_x,phi_y,phi_z] (translation rho first, rotation rad phi second); pose=[qw,qx,qy,qz,tx,ty,tz] (scalar-first unit quat); 6x6 left Jacobian is row-major.',
  'Use vaektor_convert_pose to convert losslessly between vaektor [wxyz,t], xyzw (Three.js/glTF/ROS), Matrix4 (col/row-major), Euler (XYZ/ZYX), and axis-angle.',
  'Use vaektor_img_to_scene (ImgToVÆKTOR) or vaektor_export_asset across all 12 exporters (glb/obj/esm/html/three-js/unity/godot/raysynapse/usda/babylon/webgpu/bvh).',
  'Use vaektor_motion_compose, vaektor_motion_locomotion, vaektor_motion_check, and vaektor_bvh_codec for 51-joint procedural motion, biomechanical physics auditing, BVH/Ajian JSON I/O, and 20-bone RigMesh-3D retargeting.',
  'Use vaektor_pipeline to chain up to 32 tool calls in one round-trip with $prev / $step[i].field references.',
  'Top 200 Inédits + Human Motion modules mirrored 39/39 in docs/engine/*.mjs: human-motion, bvh-codec, se3-control, geometry-pro, anim-graph, physics-world, color-lighting, music-dsp, xl-physics, plus all prior craft/game/algebraic-jewels modules.',
  'Algebraic Jewels & Ecosystem v2.6.1: vaektor_exact_numerics (Kulisch92/Welford/Mahler 2-U), vaektor_freivalds_verify (F_{2^61-1}), vaektor_valuation_rbf_filter (0-mul IEEE-754 0 FN), vaektor_se3_mitm_search & vaektor_se3_mitm_benchmark, vaektor_receipt_verify (pure-JS RFC 8032 Ed25519 vaektor.se3.receipt.v1 / xl.mind.se3.receipt.v1), and vaektor_frustum_cull (INT8 signed-interval BVH, 0 FN).',
  'Canonical half-turn sign is enforced at theta=pi (q == -q). Left Jacobian inverse guards theta=2*pi*k singularities (code: SINGULARITY_2PI).',
].join(' ');

const CONVENTIONS_JSON = JSON.stringify({
  version: SERVER_VERSION,
  wasmBytes: 11054,
  wasmImports: 0,
  twist: '[rho_x, rho_y, rho_z, phi_x, phi_y, phi_z] (translation rho first, rotation vector phi in rad second, right-handed)',
  pose: '[qw, qx, qy, qz, tx, ty, tz] (scalar-first unit quaternion + translation)',
  xyzw: '{ quaternion: [qx, qy, qz, qw], translation: [tx, ty, tz] } (Three.js / glTF / ROS convention)',
  matrix4: 'Float64[16] — column-major default (WebGL/Three.js/glTF), row-major when rowMajor=true',
  eulerOrders: ['XYZ (intrinsic, Three.js default)', 'ZYX (extrinsic XYZ / ROS RPY)'],
  jacobian6x6: 'row-major [36] = [J_3 Q ; 0 J_3]',
  canonicalPi: 'q and -q are pose-equivalent; w < 0 or (w == 0 and first nonzero vec component < 0) is negated',
  singularity2Pi: 'vaektor_se3_jacobian(inverse=true) rejects |sin(theta/2)| < 1e-12 with code SINGULARITY_2PI',
}, null, 2);

const EXAMPLES_CATALOG_JSON = JSON.stringify({
  cliExamples: [
    { name: 'certified-se3-argmax', path: 'examples/certified-se3-argmax.mjs', summary: 'Exact S2 branch-and-bound + XPv4-ADAPTIVE (96.9% pruned clustered, 0 misses)' },
    { name: 'pose-codec', path: 'examples/pose-codec.mjs', summary: 'VKP1 SE(3) twist-delta zigzag varint codec (~7x smaller, 0.0042 deg max err)' },
    { name: 'quaternion-filter', path: 'examples/quaternion-filter.mjs', summary: 'Geodesic S^3 IMU outlier-healing filter (~9.01 deg -> 1.87 deg RMS)' },
    { name: 'ik-elbow', path: 'examples/ik-elbow.mjs', summary: 'Analytic two-link IK composing VAEKTOR exp + SPEAR elbow kernel' },
  ],
  hub: { id: 'index', name: 'SE(3) & 6x6 Jacobian Workbench', href: 'index.html', url: 'https://bahira.github.io/Vaektor/' },
  arcadeHub: { id: 'arcade', name: 'Gold Saucer Arcade (10 Mini-Game Attractions Hub)', href: 'arcade.html', url: 'https://bahira.github.io/Vaektor/arcade.html' },
  liveDemos: SHOWCASE_DIRECTORY.map((d) => ({
    id: d.id,
    name: d.title,
    href: d.href,
    url: `https://bahira.github.io/Vaektor/${d.href}`,
    category: d.category,
    description: d.description,
    tags: d.tags,
  })),
}, null, 2);

const ALGEBRAIC_JEWELS_JSON = JSON.stringify({
  source: 'https://github.com/bahira/xeno-algebraic-jewels (MIT License)',
  modules: [
    {
      file: 'docs/engine/exact-numerics.mjs',
      mcpTools: ['vaektor_exact_numerics', 'vaektor_freivalds_verify'],
      primitives: [
        'Kulisch FP64 superaccumulator (kulischSum, kulischDot) via BigInt — 0 ULP single rounding',
        'Ogita-Rump-Oishi compensated Sum2/Dot2 (~106-bit effective precision)',
        'Anti-cancellation Welford variance & stats (variance >= 0)',
        'Freivalds zero-tolerance verification over Mersenne prime field F_{2^61 - 1} (matvec, matmul, conv1d, linear_system)',
        'O(N log N) Mahler / Fuglede-Kadison circulant log-determinant (radix-2 FFT + Kulisch)',
        'Pure-JS FIPS 180-4 SHA-256 & canonical compute receipts',
      ],
    },
    {
      file: 'docs/engine/valuation-filter.mjs',
      mcpTools: ['vaektor_valuation_rbf_filter'],
      primitives: [
        '0-mul IEEE-754 monotonic bit-order & dyadic exponent valuation-window RBF pre-filter (0 FN)',
        'Generalized Gaussian kernel pre-filter exp(-d^2/(2*sigma^2)) >= tau (0 FN)',
        '64-bit BITBUCKET Dual-Bound Index (min(bitmask, disagree)) + Phase-3 MSD Entropy Auto-Tuner',
      ],
    },
    {
      file: 'docs/engine/se3-mitm.mjs',
      mcpTools: ['vaektor_se3_mitm_search', 'vaektor_se3_mitm_benchmark'],
      primitives: [
        'Exact SO(3) operator-norm bound: ||R_a - R_mu||_op = 2*sin(theta/2)',
        'Greedy SE(3) clustering (greedyClusterPoses) for arbitrary unsorted pose libraries',
        'Zero-alloc flat Float64Array MITM index (createMitmIndex) with incumbent-primed B&B',
        'Phase-3 Entropy Auto-Tuner fallback on unstructured clouds + optional 0-import WASM loader',
      ],
    },
  ],
}, null, 2);

const TOP200_CATALOG_MD = [
  '# VÆKTOR Top 200 Inédits — Compact Catalog (`MH-001..100` + `NH-001..100`)',
  '',
  'Authoritative ledger: `docs/TOP200_INEDITS.md`. Mirrored `37/37` browser-verbatim `docs/engine/*.mjs` modules, `60` MCP tools, `17` resources, `10` prompts, `11` exporters, `9` blueprint templates.',
  '',
  '## Top 100 MUST HAVE (`MH-001..100`)',
  '- `MH-001..010` — HTML Hardening & WebGL2 Core: `16/16 docs/*.html` at `100/100` (`auditCraftHtml`), `createGL2WithFallback`, `createPostFX.dispose()`, `auditHtmlDirectoryBatch`.',
  '- `MH-011..020` — SE(3) Lie Control (`engine/se3-control.mjs`): `adjointSE3`, `adjointInvSE3`, `coadjointSE3`, `lieBracketSE3`, `se3PDController`, `minimumJerkSE3`, `trapezoidalProfileSE3`, `slerpSquad`, `solveFABRIK`, `bchComposeTwists`.',
  '- `MH-021..030` — Geometry Pro (`engine/geometry-pro.mjs`): `rayTriangleIntersectMT`, `buildMeshBVH`, `raycastMeshBVH`, `gjkIntersect`, `epaPenetration`, `computeConvexHull3D`, `simplifyMeshQEM`, `weldMeshVertices`, `computeMeshVolumeAndCentroid`, `computeVertexAO`, `packRectanglesShelf`.',
  '- `MH-031..040` — Animation Graph (`engine/anim-graph.mjs`): `createAnimStateMachine`, `stepAnimStateMachine`, `crossFadePosesSE3`, `additivePoseBlend`, `blendSpace1D`, `blendSpace2D`, `extractRootMotionDelta`, `solveFootLockIK`, `solveLookAtConstraint`, `createSpringDamperSE3`, `stepSpringDamperSE3`.',
  '- `MH-041..050` — Physics World & Nav (`engine/physics-world.mjs`): `createRigidBodyWorld`, `stepRigidBodyWorld`, `resolveSphereSphereContact`, `resolveBoxPlaneContacts`, `addDistanceJoint`, `addHingeJoint`, `sweptSphereCast`, `buildNavMeshFromGrid`, `findNavPathAStar`, `smoothNavPathFunnel`, `stepORCAAgents`, `buildFlowField2D`.',
  '- `MH-051..060` — Color & Lighting (`engine/color-lighting.mjs`): `srgbToLinear`, `linearToSrgb`, `rgbToOklab`, `oklabToRgb`, `oklchToRgb`, `generateOklchRamp`, `contrastRatioWCAG`, `auditPaletteContrast`, `acesFilmicTonemap`, `agxTonemap`, `kelvinToRGB`, `computeSunPosition`, `projectEnvToSH9`, `evalSH9Irradiance`, `bakeBRDFIntegrationLUT`, `computeRayleighMieSky`.',
  '- `MH-061..070` — Music & Acoustic DSP (`engine/music-dsp.mjs`): `MUSIC_SCALES`, `midiToFreq`, `noteToMidi`, `quantizeToScale`, `generateEuclideanRhythm`, `generateMarkovMelody`, `generateChordProgression`, `synthesizeKarplusStrong`, `synthesizeFMVoice`, `computeBinauralPan`, `encodeWavPCM16`, `decodeWavHeader`, `applyBiquadFilterPCM`, `applySoftLimiterPCM`, `renderAdaptiveCuePCM`.',
  '- `MH-071..075` — XL Physics WASM (`engine/xl-physics.mjs`, `docs/vaektor-physics-xl.wasm` `2,946 B`, `0` imports, SIMD128, WGSL `@workgroup_size(64)`): `xl_verlet_step_f32` (`7.68x`), `xl_particle_field_f32` (`14.20x`).',
  '- `MH-076..080` — Exporters, Blueprints & GLB Hardening: `usda`, `babylon`, `webgpu` (`11` total exporters), `webgpu-compute-sim` & `robotics-digital-twin` (`9` blueprints), strict `parseGLB` + `createGLBCharacter.dispose()`.',
  '- `MH-081..090` — MCP `60/17/10` Sync: `vaektor://examples` (`14` labs), `build_vaektor_game_scene` (`9` templates), 10 new read-only annotated tools with `outputSchema`.',
  '- `MH-091..100` — XSS Hardening (`obsidian-caldera.html`, `raw-webgl2-arena.mjs`), Shift-Left/audit scripts, `docs/TOP200_INEDITS.md`, `CHANGELOG.md`, portfolio row sync, final CI.',
  '',
  '## Top 100 NICE TO HAVE (`NH-001..100`)',
  '- `NH-001..010` — `index.html` search shortcuts (`/` / `Escape`), URL filter state, skip-link/ARIA, GL2 `COLOR_GRADE_PRESETS` (8), `geoIcosahedron`, `geoSuperellipsoid`, `getGL2Capabilities`, `createTimerQueryPool`, Atelier `E` PNG export & `?palette=`.',
  '- `NH-011..020` — Extended `se3-control.mjs`: `smallAdjointSE3`, `se3RightJacobian`/`Inv`, `handEyeCalibrateAXZB`, `computeManipulability`, `solveNullSpaceIK`, `projectToSO3Polar`, `evalSE3Bezier`, `computeGeodesicVelocityStats`, `evalDualInertiaTensor`, `detectGimbalRisk`, `solveCCDIK`.',
  '- `NH-021..030` — Extended `geometry-pro.mjs`: `closestPointOnTriangle`, `distanceToMeshBVH`, `laplacianSmoothMesh`, `extractSilhouetteEdges`, `generateLODChain`, `computeOBBFromPoints`, `voxelizeMeshSurface`, `extractSurfaceNetsFromField`, `generateTubeAlongSpline`, `computeUVStretchMetrics`, `exportSTLBinary`/`parseSTLBinary`.',
  '- `NH-031..040` — Extended `anim-graph.mjs`: `retargetHumanoidPose`, `computeBoneMasks`, `evaluateAnimEvents`, `applyHitstopAndTimeScale`, `detectFootSkate`, `generateProceduralBreathOverlay`, `bakeAnimClipToVKP1`, `compressAnimClipKeyframes`, `createMotionMatcherIndex`, `queryMotionMatch`, `blendLayeredSkeleton`.',
  '- `NH-041..050` — Extended `physics-world.mjs`: `createCharacterController`/`moveCharacter`, `createBuoyancyVolume`/`applyBuoyancy`, `createRopeChainXPBD`/`stepRopeChain`, `computeBallisticArc`, `createSpringSuspensionVehicle`/`stepVehicleRaycast`, `applyExplosionImpulse`, `createTriggerVolume`/`evaluateTriggers`, `computeImpactDamage`, `stepSoftBodyTetraXPBD`, `auditPhysicsEnergy`.',
  '- `NH-051..060` — Extended `color-lighting.mjs`: `simulateColorBlindness`, `extractDominantPaletteKMeans`, `computeExposureEV100`/`ev100ToExposure`, `evalSchlickFresnel`/`iorToF0`/`PHYS_IOR_TABLE` (22), `computeSSIM`/`computePSNR`, `generateBlueNoise2D`, `computeHistogramLuma`, `bakePrefilteredSpecularMip`, `generateHaltonSequence`/`generateSobol2D`, `packNormalOctahedral`/`unpackNormalOctahedral`, `PBR_MATERIAL_LIBRARY` (24).',
  '- `NH-061..070` — Extended `music-dsp.mjs`: `synthesizeModalBar`, `computeAcousticRayOcclusion`, `generateLFO`, `computeSpectrumDFT`, `applyStereoChorusPCM`, `synthesizeChiptuneFanfarePCM`, `createDynamicMusicDirector`, `synthesizeFormantVowel`, `applyBitcrushPCM`, `measureAudioLoudness`.',
  '- `NH-071..080` — Subsystem Upgrades: `inspectVkp1Header`, `signAndVerifyArtifactBundle`, `generateMaterialPreviewSwatch`, `computeMeshletBoundingCones`, `buildNormalConeUniforms`/`cullMeshletConeCPU`, `SHOWCASE_DIRECTORY` (14), `computeDollyZoomFov`/`computeRuleOfThirdsOffset`, `applyCurlNoiseFieldToParticles`/`applyVortexForce`, `computeWorldConnectivityMetrics`, `evaluateElementalSynergy`/`simulateCombatTurnOrder`.',
  '- `NH-081..090` — MCP `vaektor_export_asset`, `vaektor_xl_physics`, 3 new resources (`top200-catalog`, `pbr-materials`, `exporters-matrix`), 3 new prompts (`audit_and_harden_html_page`, `design_robotics_controller`, `compose_interactive_audio_scene`), `setup.mjs` companion WASM doctor.',
  '- `NH-091..100` — Atelier `?panel=specs`, `audit-docs-html.mjs`, `bench-kernels.mjs`, `verify.mjs` check #7 (`se3_control_invariants`), `CAVEATS_AND_ROADMAP.md`, `examples/README.md` + `xl/README.md`, `npm run audit:html` + `npm run bench:kernels`.',
].join('\n');

const PBR_MATERIALS_JSON = JSON.stringify({
  materialCount: Object.keys(PBR_MATERIAL_LIBRARY).length,
  iorCount: Object.keys(PHYS_IOR_TABLE).length,
  materials: PBR_MATERIAL_LIBRARY,
  iorTable: PHYS_IOR_TABLE,
}, null, 2);

const EXPORTERS_MATRIX_JSON = JSON.stringify({
  count: exporterRegistry.list().length,
  exporters: exporterRegistry.list().map((e) => ({
    id: e.id,
    extension: e.extension,
    mimeType: e.mimeType,
  })),
}, null, 2);

const HUMAN_MOTION_GUIDE_MD = [
  '# VÆKTOR Human Motion & Biomechanics Guide (MIT Clean-Room)',
  '',
  'Zero-dependency procedural 51-joint humanoid animation, conversational hand gesture planning, curved-path locomotion, sparse planted-foot key-pose reconstruction, 8-metric biomechanical physics oracle, Biovision `.bvh` 1.0 codec, Ajian Motion MIT JSON bridge, and `RigMesh-3D` 20-bone retargeting.',
  '',
  '## Coordinate Space & Conversions',
  '- Canonical 51-joint human rig: metres, `+Y` up, `+Z` forward, `+X` actor right, scalar-first `WXYZ` quaternions.',
  '- Ajian Motion MIT JSON format: `207` finite floats/row (`[pelvisXYZ, 51 × XYZW]`). Losslessly converted via `parseAjianMotionJSON` / `exportAjianMotionJSON`.',
  '- Biovision `.bvh` 1.0 format: offsets & root translation in cm (`×100`), intrinsic `ZXY` Euler degrees, `End Site` tips. Parsed/exported via `parseBVH` / `exportBVH` and registered as exporter #12 (`bvh`).',
  '- `RigMesh-3D` 20-bone retargeting applies proper SO(3) reflection conjugation `M = diag(-1, 1, 1)`: `(x,y,z)->(-x,y,z)`, `(w,x,y,z)->(w,x,-y,-z)` (`det=+1`).',
  '',
  '## Biomechanical Audit Limits (`auditMotionBiomechanics`)',
  '- `slide <= 0.01 m` (planted heel/ball/toe horizontal slip)',
  '- `dip <= 0.01 m` (penetration below floor = 5th percentile of sole heights)',
  '- `pop <= 0.01 m` (4-neighbor joint trajectory outlier vs 0.25 s local median × 4)',
  '- `fall <= 1.3 g` (downward CoM acceleration over 0.1 s span)',
  '- `load <= 5.0 BW` (vertical ground reaction force on feet)',
  '- `grip <= 1.0` (required sideways/vertical friction ratio when loaded >= 0.8 BW)',
  '- `balance <= 0.05 m` (ZMP distance outside 2D convex hull of planted sole points for >= 0.1 s during ±0.3 s sustained stance)',
  '- `quatContinuity`: zero double-cover sign flips (`dot(q[f], q[f-1]) >= 0`), unit norm err `< 1e-3`',
  '- `handFollow`: screens palms rotating >= 20° while median digit base turns <= 30% of palm rotation',
  '- `fingerFold <= 120°`',
  '',
  '## License Boundary',
  '- MIT clean-room engineering inspired solely by Ajian Motion MIT source/schema/format concepts. Zero character likeness (`Ajian-AC02`), zero bundled `Motions/*` files, zero `.npz` weights.',
].join('\n');

const CRAFT_PLAYBOOK_MD = [
  '# VÆKTOR Grok-5 Craft Playbook',
  '',
  'Zero-CDN, zero-Three.js browser craft standards shipped across `39/39` mirrored `docs/engine/*.mjs` modules.',
  '',
  '## 1. Mandatory Invariants (`auditCraftHtml`)',
  '- Zero external CDN URLs (`cdn.`, `unpkg`, `jsdelivr`, `fonts.googleapis`, `pexels`, `cdnjs`).',
  '- Respect `prefers-reduced-motion: reduce` in both CSS `@media` and JS animation loops.',
  '- Pause rAF loops on `visibilitychange` (`document.hidden`) and `pagehide`; resume on `pageshow`/visible.',
  '- Handle `webglcontextlost` (`e.preventDefault()`) + `webglcontextrestored`, or swap via `cloneNode(false)` (`swapCanvasTo2D`) to Canvas2D.',
  '- Cap `devicePixelRatio` via `Math.min(...)` (`<= 1.5` coarse, `<= 2.0` fine + pixel budget).',
  "- Ban Safari-hazardous `ctx.filter = 'blur(...)'`; use `generateMipBlurRGBA(src, w, h, radius)` or shader blur.",
  '- Avoid forced reflows (`offsetWidth`/`offsetHeight` right after style writes).',
  '- Guard `AudioContext.resume()` with `.catch(() => {})` or `try/catch` inside user gestures.',
  '- Guard all `localStorage` access in `try/catch` (or use `createSafeStorage`).',
  '- Use pure seeded PRNG (`mulberry32`) instead of unseeded `Math.random()`.',
  '- Set `viewport-fit=cover`, `100dvh`, `safe-area-inset-*`, `clamp()`, and `overflow-wrap: anywhere`.',
  '',
  `## 2. Procedural PBR & Craft Textures (\`${PBR_TEXTURE_KINDS.length}\` kinds)`,
  PBR_TEXTURE_KINDS.map((k) => `- \`${k}\``).join('\n'),
  '- Helper: `generateMipBlurRGBA(srcRgba, width, height, radius = 2)` (RGBA8 box/pyramid mip blur).',
  '',
  `## 3. Procedural Foley Presets (\`${Object.keys(FOLEY_PRESETS).length}\` presets)`,
  Object.entries(FOLEY_PRESETS).map(([id, p]) => `- \`${id}\` (${p.kind}, ${p.filterType} @ ${p.cutoffHz} Hz, Q=${p.q})`).join('\n'),
  '- API: `createFoleySynth`, `buildFoleyGraphSpec(presetId)`, `generateNoiseSamples(kind, len, seed)`, `generateHallImpulse(sr, dur, decay, seed)`.',
  '',
  `## 4. Editorial Craft Palettes (\`${Object.keys(CRAFT_PALETTES).length}\` palettes)`,
  Object.entries(CRAFT_PALETTES).map(([id, p]) => `- \`${id}\` (${p.mode}, bg \`${p.bg}\`, accent \`${p.accent}\`)`).join('\n'),
  '- Helpers: `buildCraftCSS({ palette, scope, includeReset, includeFoil })`, `buildGrainDataURI(kind, opacity, size)`, `createLifecycleController`, `createSafeStorage`, `swapCanvasTo2D`, `mulberry32`.',
  '',
  `## 5. GLSL ES 3.00 Craft Shader Snippets (\`${Object.keys(CRAFT_SHADER_SNIPPETS).length}\` snippets)`,
  Object.entries(CRAFT_SHADER_SNIPPETS).map(([id, s]) => `- \`${id}\` — ${s.title} (${s.uniforms.join(', ')})`).join('\n'),
  '- Pure-JS reference evaluators: `evalThinFilmRGB(cosTheta, thicknessNm, iorFilm)`, `evalBayer4(x, y)`.',
  '',
  `## 6. Scene Blueprint Templates (\`${BLUEPRINT_TEMPLATES.length}\` templates)`,
  BLUEPRINT_TEMPLATES.map((t) => `- \`${t}\``).join('\n'),
  '',
  '## 7. `docs/vaektor-craft-xl.wasm` (`4,086 B`) & `docs/vaektor-physics-xl.wasm` (`2,946 B`) (0-import XL WASM32 SIMD128)',
  '- Craft Loader: `loadCraftXl(wasmUrlOrBytes)` -> `{ backend: "xl-simd128"|"js", stats, stepWave(...), stepChladni(...) }`.',
  '- Craft Exports: `memory`, `xl_wasm_reset`, `xl_wasm_alloc`, `xl_wave_step_f32`, `xl_chladni_step_f32`.',
  '- Physics Loader: `loadPhysicsXl(wasmUrlOrBytes)` -> `{ backend: "xl-simd128"|"js", stats, stepVerlet(...), stepParticleField(...) }`.',
  '- Physics Exports: `memory`, `xl_wasm_reset`, `xl_wasm_alloc`, `xl_verlet_step_f32`, `xl_particle_field_f32`.',
  '- Parallel WGSL compute shaders: `xl/vaektor_craft_sim.wgsl`, `xl/vaektor_physics_xl.wgsl` (`@workgroup_size(64)`).',
  '',
  '## 8. Companion Craft Sim Kernels (`engine/sim-kernels.mjs`)',
  '- `createBoidsState` / `stepBoids` (O(N) counting sort, `Uint32Array`, zero row-wrap leak)',
  '- `createWaveField` / `splatWaveImpulse` / `stepWaveField` (CFL-clamped 2D wave heightfield)',
  `- \`createGrayScottState\` / \`stepGrayScott\` (9-point isotropic RD; presets: ${Object.keys(GRAY_SCOTT_PRESETS).join(', ')})`,
  '- `chladniField` / `createChladniGrains` / `stepChladniGrains` (square & circular Bessel/Ritz)',
  '- `createLBM2D` / `stepLBM2D` (D2Q9 + Smagorinsky eddy viscosity)',
  '- `curlNoise2D`, `dijkstraGrid` (binary min-heap), `evalLogSpaceZoom` (Float64 `1e-15..1e21 m`).',
].join('\n');

const GAME_SYSTEMS_JSON = JSON.stringify({
  browserEngineModules: [
    { file: 'docs/engine/cloth.mjs', mcpTools: ['vaektor_cloth_step'], summary: 'XPBD cloth grid simulation with wind gusts, zero-length guards, pin tethers & sphere/OBB colliders' },
    { file: 'docs/engine/hitboxes.mjs', mcpTools: ['vaektor_hitbox_check'], summary: 'SE(3) sphere/capsule/OBB collision detection & raycasting' },
    { file: 'docs/engine/mesh-ops.mjs', mcpTools: ['vaektor_mesh_generate'], summary: 'UV sphere, torus, grid, capsule, box, smooth normals, tangents, subdivision, OBJ I/O' },
    { file: 'docs/engine/particles.mjs', mcpTools: ['vaektor_particle_sim'], summary: 'Zero-alloc SoA particle burst simulation + curl noise field & vortex force packed for WebGL2 upload' },
    { file: 'docs/engine/procedural-textures.mjs', mcpTools: ['vaektor_bake_craft_texture'], summary: '12 deterministic seamless PBR/craft texture sets + generateMipBlurRGBA fallback' },
    { file: 'docs/engine/skeletal-rig.mjs', mcpTools: ['vaektor_rig_evaluate'], summary: 'Hierarchical skeleton evaluation & GPU DQS mesh skinning' },
    { file: 'docs/engine/camera-director.mjs', mcpTools: ['vaektor_camera_director'], summary: 'SE(3) lookAt/orbit/C² B-spline shot director, dolly zoom, rule-of-thirds & portrait-aware follow cam' },
    { file: 'docs/engine/world-graph.mjs', mcpTools: ['vaektor_world_layout'], summary: 'Multi-biome world spec, rivers/bridges, barriers, rooms, BFS portal pathing, connectivity metrics & QA validator' },
    { file: 'docs/engine/rpg-systems.mjs', mcpTools: ['vaektor_rpg_simulate'], summary: 'Tactical strikes, elemental synergy, turn order, Style Rank D->SSS, evolving weapons, quests & sandbox-safe saves' },
    { file: 'docs/engine/scene-blueprint.mjs', mcpTools: ['vaektor_scene_scaffold'], summary: 'Zero-CDN starter blueprints & hardened QA checklists (9 templates incl. craft, webgpu-compute-sim & robotics-digital-twin)' },
    { file: 'docs/engine/exact-numerics.mjs', mcpTools: ['vaektor_exact_numerics', 'vaektor_freivalds_verify'], summary: 'Kulisch92 0-ULP FP64 accumulator, compensated Sum2/Dot2, Welford stats, Freivalds F_{2^61-1}, Mahler (2-U) FFT & SHA-256 receipts' },
    { file: 'docs/engine/valuation-filter.mjs', mcpTools: ['vaektor_valuation_rbf_filter'], summary: '0-mul IEEE-754 bit-order & dyadic valuation RBF/Gaussian pre-filter (0 FN) + 64-bit BITBUCKET Dual-Bound & MSD entropy auto-tuner' },
    { file: 'docs/engine/se3-mitm.mjs', mcpTools: ['vaektor_se3_mitm_search', 'vaektor_se3_mitm_benchmark'], summary: 'Greedy-clustered zero-alloc SE(3) Z₂ MITM with exact SO(3) operator-norm bound, entropy auto-tuner & optional 0-import WASM loader' },
    { file: 'docs/engine/audio-mixer.mjs', mcpTools: [], summary: 'Procedural Web Audio synthesizer, combat foley, music beds & dynamic SFX mixer' },
    { file: 'docs/engine/img-to-vaektor.mjs', mcpTools: ['vaektor_img_to_scene', 'vaektor_export_asset'], summary: 'SOLID Image-to-3D PBR & RigMesh-3D pipeline (8 modes, 11 exporters incl. USDA/Babylon/WebGPU WGSL/Unity C#/Godot 4 GDScript/RaySynapse TS)' },
    { file: 'docs/engine/portal-bridge.mjs', mcpTools: [], summary: 'Cross-demo portal state bridge, deep-link serialization & SHOWCASE_DIRECTORY (14 flagship labs)' },
    { file: 'docs/engine/vkp1-codec.mjs', mcpTools: ['vaektor_pose_codec'], summary: 'Browser-verbatim VKP1 SE(3) twist-delta zigzag varint replay codec + inspectVkp1Header' },
    { file: 'docs/engine/xl-simd.mjs', mcpTools: [], summary: 'Xeno-lang SIMD128 WebAssembly kernel loader & JS fallback dispatch' },
    { file: 'docs/engine/ed25519-receipt.mjs', mcpTools: ['vaektor_receipt_verify'], summary: 'Zero-dep pure-JS FIPS 180-4 SHA-256/SHA-512 & RFC 8032 Ed25519 receipt signer/verifier + artifact bundle signing' },
    { file: 'docs/engine/frustum-cull.mjs', mcpTools: ['vaektor_frustum_cull'], summary: 'Zero-dep Gribb-Hartmann 6-plane frustum culling & conservative INT8 signed-interval BVH broadphase (0 false negatives)' },
    { file: 'docs/engine/megascans-loader.mjs', mcpTools: ['vaektor_megascans_inspect'], summary: 'Zero-dep Fab / Quixel Megascans filename classifier, metadata parser, Web Streams ZIP extractor, ORM packer & swatch preview' },
    { file: 'docs/engine/visual-oracle.mjs', mcpTools: ['vaektor_visual_oracle', 'vaektor_craft_audit'], summary: '8 calibrated look presets, Rec.709 photometry auditor, grounding oracle, HTML craft auditor & batch directory audit' },
    { file: 'docs/engine/render-passes.mjs', mcpTools: [], summary: 'Analytical Capsule Body Shade (fitRigCapsules, packCapsuleBuffer, CAPSULE_BODY_SHADE_GLSL)' },
    { file: 'docs/engine/meshlet-clusters.mjs', mcpTools: ['vaektor_meshlet_build'], summary: 'Spatial Morton meshlet builder, bounding cones, normal-cone backface & Hi-Z cluster culler' },
    { file: 'docs/engine/foley-synth.mjs', mcpTools: ['vaektor_foley_recipe'], summary: 'Zero-CDN procedural Web Audio foley synth (12 presets), deterministic noise, stereo hall IR & DSP graph recipes' },
    { file: 'docs/engine/craft-tokens.mjs', mcpTools: ['vaektor_craft_tokens'], summary: '8 editorial palettes, SVG feTurbulence grain data URI, buildCraftCSS, mulberry32, safe storage, lifecycle governor & swapCanvasTo2D' },
    { file: 'docs/engine/sim-kernels.mjs', mcpTools: ['vaektor_sim_kernel_step'], summary: 'Counting-sort Uint32 boids, CFL wave-eq, Gray-Scott RD, Chladni square/circular, D2Q9 LBM, curl noise, heap Dijkstra, log zoom & craft XL loader' },
    { file: 'docs/engine/shader-craft.mjs', mcpTools: [], summary: '9 GLSL ES 3.00 craft shader snippets + pure-JS evalThinFilmRGB & evalBayer4 evaluators' },
    { file: 'docs/engine/chrono-xl.mjs', mcpTools: [], summary: 'CHRONO AETHER 0-import XL WASM32 SIMD128 swarm/debris runtime + JS fallback' },
    { file: 'docs/engine/webgpu-meshlets.mjs', mcpTools: [], summary: 'Optional WebGPU compute meshlet culler, normal-cone uniforms & CPU cone cull helper' },
    { file: 'docs/engine/se3-control.mjs', mcpTools: ['vaektor_se3_control'], summary: '22 SE(3) Lie control & robotics exports: Ad/ad/CoAd, Lie bracket, PD wrench, min-jerk, SQUAD, FABRIK/CCD/null-space IK, BCH, right Jacobian, hand-eye, polar SO(3), gimbal risk' },
    { file: 'docs/engine/geometry-pro.mjs', mcpTools: ['vaektor_geometry_pro'], summary: '23 geometry-pro exports: MT ray-tri, mesh BVH ray/distance, GJK/EPA, 3D convex hull, QEM simplify, weld, volume/centroid, AO, shelf pack, Taubin smooth, OBB, voxel, Surface Nets, UV stretch, binary STL' },
    { file: 'docs/engine/anim-graph.mjs', mcpTools: ['vaektor_anim_graph'], summary: '23 anim-graph exports: state machine, SE(3) crossfade, additive, 1D/2D blend spaces, root motion, foot lock, look-at, aim offset, implicit spring-damper, retarget, masks, events, VKP1 bake, RDP compress, motion matching' },
    { file: 'docs/engine/physics-world.mjs', mcpTools: ['vaektor_physics_step'], summary: '31 physics-world exports: rigid world + spatial hash, joints, swept sphere, navmesh A*/funnel, flow field, ORCA, character controller, buoyancy, XPBD rope/soft-body, ballistic arc, raycast vehicle, triggers, energy audit' },
    { file: 'docs/engine/color-lighting.mjs', mcpTools: ['vaektor_color_lighting'], summary: '34 color/lighting exports: sRGB/OKLab/OKLCH, WCAG audit, ACES/AgX, Kelvin, sun pos, SH9 irradiance, BRDF LUT, Rayleigh/Mie sky, colorblind sim, K-Means palette, EV100, SSIM/PSNR, blue noise, Halton/Sobol, octahedral normals, 24 PBR materials, 22 IORs' },
    { file: 'docs/engine/music-dsp.mjs', mcpTools: ['vaektor_music_dsp'], summary: '25 music/DSP exports: 12 scales, Euclidean rhythms, Markov melody, chord progressions, Karplus-Strong, FM, modal bars, formant vowels, binaural pan, acoustic ray occlusion, WAV PCM16 I/O, RBJ biquads, limiter, chorus, bitcrush, DFT, adaptive cues, fanfare, loudness' },
    { file: 'docs/engine/xl-physics.mjs', mcpTools: ['vaektor_xl_physics'], summary: '0-import XL WASM32 SIMD128 Verlet & vortex particle field runtime (`docs/vaektor-physics-xl.wasm`, 2,946 B) with pure-JS parity fallback' },
    { file: 'docs/engine/human-motion.mjs', mcpTools: ['vaektor_motion_compose', 'vaektor_motion_locomotion', 'vaektor_motion_check'], summary: '51-joint portable human rig, timed choreographer, conversational gesture planner, curved locomotion, sparse planted-foot reconstruction, 8-metric biomechanical physics oracle, and RigMesh-3D 20-bone retargeting' },
    { file: 'docs/engine/bvh-codec.mjs', mcpTools: ['vaektor_bvh_codec', 'vaektor_export_asset'], summary: 'Zero-dep Biovision Hierarchy (.bvh) 1.0 exporter/parser (cm<->m, ZXY/arbitrary Euler) and Ajian Motion MIT JSON (207 floats/row, XYZW<->WXYZ) codec' },
  ],
  standaloneWebGL2Modules: [
    { file: 'docs/vaektor-gl2.mjs', resource: 'vaektor://gl2-engine', summary: 'Raw WebGL2 Cook-Torrance PBR, HDR Bloom, Volumetric Fog, SSAO, Bokeh DoF, SSS, 8 color-grade presets, geoIcosahedron/geoSuperellipsoid, createGL2WithFallback & PostFX.dispose()' },
    { file: 'docs/vaektor-glb.mjs', resource: 'vaektor://glb-engine', mcpTools: ['vaektor_glb_inspect'], summary: 'Zero-Three.js hardened GLB 2.0 loader, auto-rigger (battle_pose/a_pose), GPU DQS, strict accessor bounds & idempotent dispose()' },
  ],
}, null, 2);

const RESOURCES = [
  {
    uri: 'vaektor://receipt',
    name: 'Production Receipt',
    description: 'Cryptographic production receipt (release/vaektor_receipt.json)',
    mimeType: 'application/json',
    relPath: 'release/vaektor_receipt.json',
  },
  {
    uri: 'vaektor://claims',
    name: 'Grounded Claims',
    description: 'xeno-audit-cli grounded claims file (release/claims.json)',
    mimeType: 'application/json',
    relPath: 'release/claims.json',
  },
  {
    uri: 'vaektor://abi',
    name: 'Frozen C99 ABI Header',
    description: 'Frozen 6-function Float64 SE(3) ABI header (release/vaektor.h)',
    mimeType: 'text/x-c',
    relPath: 'release/vaektor.h',
  },
  {
    uri: 'vaektor://skill',
    name: 'vaektor-engine Skill',
    description: 'Agent skill documentation (.agents/skills/vaektor-engine/SKILL.md)',
    mimeType: 'text/markdown',
    relPath: '.agents/skills/vaektor-engine/SKILL.md',
  },
  {
    uri: 'vaektor://conventions',
    name: 'SE(3) Conventions Cheat-Sheet',
    description: 'Exact vector layouts, Euler orders, canonical theta=pi rule, and 2*pi singularity guard',
    mimeType: 'application/json',
    inlineText: CONVENTIONS_JSON,
  },
  {
    uri: 'vaektor://engine-types',
    name: 'TypeScript Declarations',
    description: 'Unified ESM engine TypeScript declarations (engine/index.d.ts)',
    mimeType: 'text/typescript',
    relPath: 'engine/index.d.ts',
  },
  {
    uri: 'vaektor://readme',
    name: 'Repository README',
    description: 'Top-level VÆKTOR README, verified benchmarks, and live demo index',
    mimeType: 'text/markdown',
    relPath: 'README.md',
  },
  {
    uri: 'vaektor://gl2-engine',
    name: 'Raw WebGL2 PBR/HDR Micro-Engine',
    description: 'Zero-dependency WebGL2 Cook-Torrance PBR + 4x MSAA HDR Bloom micro-engine (docs/vaektor-gl2.mjs)',
    mimeType: 'application/javascript',
    relPath: 'docs/vaektor-gl2.mjs',
  },
  {
    uri: 'vaektor://glb-engine',
    name: 'Zero-Three.js GLB 2.0 + DQS Renderer',
    description: 'Standalone GLB 2.0 binary parser, auto-rigger, GPU Dual-Quaternion Skinning, and cel/PBR/ink renderer (docs/vaektor-glb.mjs)',
    mimeType: 'application/javascript',
    relPath: 'docs/vaektor-glb.mjs',
  },
  {
    uri: 'vaektor://game-systems',
    name: 'Reusable Browser Game & Scene Modules',
    description: 'Catalog mapping all 37 verbatim docs/engine/*.mjs modules plus WebGL2/GLB engines to MCP tools',
    mimeType: 'application/json',
    inlineText: GAME_SYSTEMS_JSON,
  },
  {
    uri: 'vaektor://examples',
    name: 'Examples & Live Demos Catalog',
    description: 'Catalog of runnable CLI examples, hub pages, and all 15 flagship GitHub Pages demos from SHOWCASE_DIRECTORY',
    mimeType: 'application/json',
    inlineText: EXAMPLES_CATALOG_JSON,
  },
  {
    uri: 'vaektor://top10',
    name: 'Top 10 Must-Have SE(3) Capabilities',
    description: 'Architecture, APIs, MCP tools, and verified fuzzer metrics for all 10 new SE(3) modules (docs/TOP10_MUST_HAVES.md)',
    mimeType: 'text/markdown',
    relPath: 'docs/TOP10_MUST_HAVES.md',
  },
  {
    uri: 'vaektor://algebraic-jewels',
    name: 'Algebraic Jewels Exact Numerics & Search',
    description: 'Ported Kulisch92, Freivalds F_{2^61-1}, Mahler (2-U), 0-mul valuation RBF filter, BITBUCKET dual-bound, and greedy SE(3) MITM catalog',
    mimeType: 'application/json',
    inlineText: ALGEBRAIC_JEWELS_JSON,
  },
  {
    uri: 'vaektor://craft-playbook',
    name: 'Grok-5 Craft Playbook',
    description: 'Compact markdown reference for Grok-5 craft invariants, 12 PBR/craft textures, 12 foley presets, 8 palettes, 9 shader snippets, 9 blueprint templates, and craft/physics XL WASM APIs',
    mimeType: 'text/markdown',
    inlineText: CRAFT_PLAYBOOK_MD,
  },
  {
    uri: 'vaektor://top200-catalog',
    name: 'Top 200 Inédits Catalog',
    description: 'Compact summary of Top 100 MUST HAVE (MH-001..100) and Top 100 NICE TO HAVE (NH-001..100) categories and modules',
    mimeType: 'text/markdown',
    inlineText: TOP200_CATALOG_MD,
  },
  {
    uri: 'vaektor://pbr-materials',
    name: 'PBR Material Library & IOR Table',
    description: '24 physically-grounded PBR material presets (PBR_MATERIAL_LIBRARY) and 22 refractive indices (PHYS_IOR_TABLE)',
    mimeType: 'application/json',
    inlineText: PBR_MATERIALS_JSON,
  },
  {
    uri: 'vaektor://exporters-matrix',
    name: 'Asset Exporters Matrix',
    description: 'All 12 registered ImgToVÆKTOR exporters (glb, obj, esm, html, three-js, unity, godot, raysynapse, usda, babylon, webgpu, bvh)',
    mimeType: 'application/json',
    inlineText: EXPORTERS_MATRIX_JSON,
  },
  {
    uri: 'vaektor://human-motion-guide',
    name: 'Human Motion & Biomechanics Guide',
    description: '51-joint portable skeleton schema, 8-metric biomechanical physics limits, BVH/Ajian JSON interop, RigMesh-3D X-mirror conjugation, and MIT license boundary.',
    mimeType: 'text/markdown',
    inlineText: HUMAN_MOTION_GUIDE_MD,
  },
];

const PROMPTS = [
  {
    name: 'se3_gauss_newton_docking',
    description: 'Guide an agent through a manifold-exact SE(3) Gauss-Newton docking step using log + J_l^-1 + exp.',
    arguments: [
      { name: 'shipPose', description: 'Current pose [qw,qx,qy,qz,tx,ty,tz]', required: false },
      { name: 'targetPose', description: 'Target pose [qw,qx,qy,qz,tx,ty,tz]', required: false },
    ],
    build(args) {
      const ship = args.shipPose || '[1,0,0,0,-2,1,0]';
      const tgt = args.targetPose || '[1,0,0,0,0,0,0]';
      return [
        `Execute one manifold-exact SE(3) Gauss-Newton docking step from ship=${ship} to target=${tgt}.`,
        'Use vaektor_pipeline with 4 steps:',
        '1. vaektor_se3_compose { op: "relative", a: ship, b: target }',
        '2. vaektor_se3_log { pose: "$prev.pose" }',
        '3. vaektor_se3_jacobian { twist: "$prev.twist", inverse: true }',
        '4. Compute damped velocity twist u = gain * J_l^-1 * xi and advance via vaektor_se3_exp + vaektor_se3_compose.',
        'Report residual distance, rotation error (deg), and guard any SINGULARITY_2PI error cleanly.',
      ].join('\n');
    },
  },
  {
    name: 'ik_fk_rig_pipeline',
    description: 'Solve a 3D two-bone IK limb and verify its end-effector position through batched SE(3) FK.',
    arguments: [
      { name: 'root', description: 'Root [x,y,z]', required: false },
      { name: 'target', description: 'Target [x,y,z]', required: false },
      { name: 'l1', description: 'Upper segment length', required: false },
      { name: 'l2', description: 'Lower segment length', required: false },
    ],
    build(args) {
      return [
        `Solve 2-bone IK from root=${args.root || '[0,1.4,0]'} to target=${args.target || '[0.2,1.1,0.35]'} with l1=${args.l1 || '0.30'}, l2=${args.l2 || '0.27'}.`,
        '1. Call vaektor_ik_2bone to get upperTwist, lowerTwist, elbowPoint, endPoint, clamped, error.',
        '2. Pass upperTwist and lowerTwist into vaektor_fk_chain to verify worldPose end-to-end.',
        '3. Optionally call vaektor_convert_pose with to=["xyzw","matrix4ColMajor"] for Three.js/glTF export.',
      ].join('\n');
    },
  },
  {
    name: 's3_imu_outlier_healing',
    description: 'Run and analyze the geodesic S^3 quaternion filter against violent IMU orientation spikes.',
    arguments: [
      { name: 'steps', description: 'Number of synthetic IMU samples (default 500)', required: false },
      { name: 'spikeAngle', description: 'Outlier spike angle in rad (default 1.5)', required: false },
    ],
    build(args) {
      return [
        `Run vaektor_s3_filter with synthetic={ steps: ${args.steps || 500}, dt: 0.01, noise: 0.03, spikeEvery: 50, spikeAngle: ${args.spikeAngle || 1.5} } and omitSeries=true.`,
        'Summarize spikes injected vs healed, raw vs filtered RMS error (deg), speedup/noise-rejection ratio, and final attitude error.',
      ].join('\n');
    },
  },
  {
    name: 's2_pose_memory_search',
    description: 'Benchmark exact S2 SE(3) geodesic nearest-pose branch-and-bound pruning with XPv4-ADAPTIVE fallback.',
    arguments: [
      { name: 'pageSize', description: 'Super-page size (default 32)', required: false },
      { name: 'rotWeight', description: 'Rotation weight vs translation (default 1.0)', required: false },
    ],
    build(args) {
      return [
        `Use vaektor_s2_nearest_pose (pageSize=${args.pageSize || 32}, rotWeight=${args.rotWeight || 1.0}, adaptive=true) on the candidate pose cloud.`,
        'Report exact index, distance, logCalls vs total poses, savedPct, pagesPruned, and whether XPv4-ADAPTIVE engaged flat fallback.',
      ].join('\n');
    },
  },
  {
    name: 'vaektor_audit_verify',
    description: 'Verify VÆKTOR runtime integrity, zero-import WASM SHA-256, production receipt, and grounded claims.',
    arguments: [],
    build() {
      return [
        'Run a full VÆKTOR health & integrity audit:',
        '1. Call vaektor_info and vaektor_verify_selfcheck.',
        '2. Read resources vaektor://receipt and vaektor://claims.',
        '3. Confirm wasm.bytes === 11054, wasm.imports === 0, all self-checks pass, and receipt SHA-256 matches.',
      ].join('\n');
    },
  },
  {
    name: 'build_vaektor_game_scene',
    description: 'Scaffold a new zero-CDN VÆKTOR game or WebGL2 showcase scene reusing docs/engine/*.mjs modules.',
    arguments: [
      { name: 'template', description: BLUEPRINT_TEMPLATES.join(' | '), required: false },
      { name: 'name', description: 'Display name of the game or scene', required: false },
      { name: 'climates', description: 'Comma-separated climates (e.g. temperate,desert,tundra,volcano)', required: false },
    ],
    build(args) {
      const tpl = args.template || 'hd2d-action-rpg';
      const nm = args.name || 'New VÆKTOR Game';
      const climates = args.climates || 'temperate,desert,tundra,volcano';
      return [
        `Design and build "${nm}" using VÆKTOR template "${tpl}" (climates: ${climates}).`,
        '1. Read vaektor://game-systems to reuse all 37 verbatim docs/engine/*.mjs modules plus vaektor-gl2.mjs and vaektor-glb.mjs.',
        `2. Call vaektor_scene_scaffold with template="${tpl}", name="${nm}", climates=${JSON.stringify(climates.split(',').map((s) => s.trim()).filter(Boolean))}.`,
        '3. Validate world connectivity via vaektor_world_layout, cutscenes via vaektor_camera_director, combat/quests via vaektor_rpg_simulate, and GLB assets via vaektor_glb_inspect.',
        '4. Preserve zero external CDNs, release/* untouched, mobile viewport-fit=cover, and ?scene=/?hud=0 QA hooks.',
      ].join('\n');
    },
  },
  {
    name: 'expand_vaektor_world',
    description: 'Expand an existing VÆKTOR game/demo (e.g. Ashen Veil) with new arenas, modes, quests, or bosses.',
    arguments: [
      { name: 'targetGame', description: 'Repo path to expand (default docs/games/ashen-veil)', required: false },
      { name: 'expansionType', description: 'biome | dungeon | questline | boss', required: false },
      { name: 'areaName', description: 'Name of the new area, dungeon, or boss', required: false },
    ],
    build(args) {
      const target = args.targetGame || 'docs/games/ashen-veil';
      const kind = args.expansionType || 'dungeon';
      const area = args.areaName || 'Astral Sanctum';
      return [
        `Plan and implement a "${kind}" expansion named "${area}" inside ${target}.`,
        `1. Call vaektor_scene_scaffold with template="expand-existing", expansionTarget="${target}", name="${area}".`,
        '2. Model the updated biome rects, barriers, rooms, and portal links and validate with vaektor_world_layout(op="validate" and op="path").',
        '3. Balance new enemies/weapons/quests using vaektor_rpg_simulate and frame the reveal shot with vaektor_camera_director.',
        '4. Verify zero regression on existing ?scene=... routes, desktop+mobile HUD overlap=0, and shift_left.py CI pass.',
      ].join('\n');
    },
  },
  {
    name: 'audit_and_harden_html_page',
    description: 'Audit a standalone HTML page with vaektor_craft_audit, eliminate XSS/CDN/motion/context-loss defects, and check WCAG contrast.',
    arguments: [
      { name: 'path', description: 'Path to HTML page (default docs/index.html)', required: false },
      { name: 'palette', description: 'Target craft palette ID (default museum-paper)', required: false },
    ],
    build(args) {
      const pagePath = args.path || 'docs/index.html';
      const palette = args.palette || 'museum-paper';
      return [
        `Audit and harden "${pagePath}" to 100/100 craft score:`,
        '1. Call vaektor_craft_audit on the HTML source and list every defect/warning.',
        '2. Enforce zero external CDNs, @media (prefers-reduced-motion: reduce), visibilitychange/pagehide pause, webglcontextlost/restored recovery, viewport-fit=cover + 100dvh, try/catch localStorage, and AudioContext.resume().catch().',
        '3. Eliminate unsafe innerHTML interpolation (use textContent / replaceChildren or strict escaping).',
        `4. Validate foreground/background readability via vaektor_color_lighting(op="wcag_audit") and fetch CSS tokens via vaektor_craft_tokens(palette="${palette}").`,
      ].join('\n');
    },
  },
  {
    name: 'design_robotics_controller',
    description: 'Design and verify an SE(3) robotics manipulation/control loop using PD control, FABRIK/chain IK, EKF estimation, and fuzz certification.',
    arguments: [
      { name: 'dof', description: 'Degrees of freedom (default 6)', required: false },
      { name: 'task', description: 'Task description (default pick-and-place docking)', required: false },
      { name: 'dt', description: 'Control timestep in seconds (default 0.01)', required: false },
    ],
    build(args) {
      const dof = args.dof || '6';
      const task = args.task || 'pick-and-place docking';
      const dt = args.dt || '0.01';
      return [
        `Design a certified ${dof}-DOF SE(3) controller for "${task}" at dt=${dt}s:`,
        '1. Read vaektor://conventions and verify twist=[rho(3), phi(3)] / pose=[qw,qx,qy,qz,tx,ty,tz].',
        '2. Plan smooth trajectories with vaektor_se3_control(op="min_jerk"), check gimbal risk (op="gimbal"), and solve joint targets via op="fabrik" or vaektor_chain_ik.',
        '3. Compute closed-loop body/spatial wrench commands via vaektor_se3_control(op="pd") and estimate state via vaektor_se3_ekf_step.',
        '4. Run vaektor_se3_fuzz_cert(trials=64) and scaffold docs/code via vaektor_scene_scaffold(template="robotics-digital-twin").',
      ].join('\n');
    },
  },
  {
    name: 'compose_interactive_audio_scene',
    description: 'Compose a deterministic zero-CDN procedural audio & acoustic occlusion scene using music-dsp and foley-synth.',
    arguments: [
      { name: 'scale', description: 'Musical scale (default hirajoshi)', required: false },
      { name: 'mood', description: 'Cue mood (default mystery)', required: false },
      { name: 'bpm', description: 'Tempo in BPM (default 112)', required: false },
    ],
    build(args) {
      const scale = args.scale || 'hirajoshi';
      const mood = args.mood || 'mystery';
      const bpm = args.bpm || '112';
      return [
        `Compose an interactive zero-CDN procedural audio scene (scale="${scale}", mood="${mood}", bpm=${bpm}):`,
        `1. Call vaektor_music_dsp(op="chords", scale="${scale}", bars=4), op="markov_melody", and op="euclidean" for rhythmic pulse layers.`,
        '2. Model spatial listener attenuation and wall filtering via vaektor_music_dsp(op="binaural_pan" and op="acoustic_occlusion").',
        '3. Pair SFX triggers with vaektor_foley_recipe presets and verify headroom via vaektor_music_dsp(op="fanfare_stats" or op="loudness").',
        '4. Guard AudioContext.resume() with .catch(() => {}) inside user gesture handlers and honor mute toggles.',
      ].join('\n');
    },
  },
  {
    name: 'choreograph_and_certify_human_motion',
    description: 'Compose or generate 51-joint human motion, run the 8-metric biomechanical physics oracle, iterate until 0 errors, then export .bvh or retarget to RigMesh-3D.',
    arguments: [
      { name: 'scenario', description: 'Motion scenario (default greeting_with_dialogue)', required: false },
      { name: 'target', description: 'Export target: bvh | ajian_json | rigmesh (default bvh)', required: false },
    ],
    build(args) {
      const scenario = args.scenario || 'greeting_with_dialogue';
      const target = args.target || 'bvh';
      return [
        `Choreograph and certify human motion for scenario="${scenario}" targeting "${target}":`,
        '1. Read `vaektor://human-motion-guide` for the 51-joint layout, handedness conjugation M = diag(-1,1,1), and physical limits.',
        '2. Generate the clip with `vaektor_motion_compose` (timed look/wave/nod/bow/squat/gesture events) or `vaektor_motion_locomotion` (mode="curved" or "sparse").',
        '3. Certify physics via `vaektor_motion_check` (slide <= 1 cm, dip <= 1 cm, pop <= 1 cm, fall <= 1.3 g, load <= 5 BW, grip <= 1.0, balance <= 5 cm, zero quat flips, handFollow).',
        '4. If any finding appears, soften event fadeIn/fadeOut, lower squat depth, use 60 fps for fast runs/sprints, and re-verify.',
        `5. Export with \`vaektor_bvh_codec\` (op="${target === 'rigmesh' ? 'retarget_rigmesh' : target === 'ajian_json' ? 'export_ajian_json' : 'export_bvh'}") or \`vaektor_export_asset(format="bvh")\`.`,
      ].join('\n');
    },
  },
];

const READONLY_ANNOTATIONS = Object.freeze({
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
});

const vecSchema = (len, desc) => ({
  type: 'array',
  items: { type: 'number' },
  minItems: len,
  maxItems: len,
  description: desc,
});

const TOOLS = [
  {
    name: 'vaektor_info',
    title: 'Engine Info & Integrity',
    description: 'Return VAEKTOR version, WASM size/SHA-256/exports, conventions, backends, receipt, and claims.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    outputSchema: {
      type: 'object',
      properties: {
        version: { type: 'string' },
        wasm: { type: 'object' },
        conventions: { type: 'object' },
      },
      required: ['wasm'],
    },
  },
  {
    name: 'vaektor_se3_exp',
    title: 'SE(3) Exponential Map',
    description: 'Compute SE(3) exponential map exp(xi) on zero-import FP64 vaektor.wasm. Pass either twist [6] or twists [N][6] (max 10000).',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        twist: vecSchema(6, 'Single twist [rho_x, rho_y, rho_z, phi_x, phi_y, phi_z] (rad)'),
        twists: {
          type: 'array',
          items: vecSchema(6, 'Twist [rho(3), phi(3)]'),
          minItems: 1,
          maxItems: MAX_BATCH,
          description: 'Batch of twists (max 10000)',
        },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        backend: { type: 'string' },
        pose: { type: 'array', items: { type: 'number' } },
        count: { type: 'integer' },
        poses: { type: 'array' },
      },
      required: ['backend'],
    },
  },
  {
    name: 'vaektor_se3_log',
    title: 'SE(3) Logarithm Map',
    description: 'Compute SE(3) logarithm log(pose) on zero-import FP64 vaektor.wasm. Pass either pose [7] or poses [N][7] (max 10000).',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        pose: vecSchema(7, 'Single pose [qw, qx, qy, qz, tx, ty, tz]'),
        poses: {
          type: 'array',
          items: vecSchema(7, 'Pose [qw, qx, qy, qz, tx, ty, tz]'),
          minItems: 1,
          maxItems: MAX_BATCH,
          description: 'Batch of poses (max 10000)',
        },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        backend: { type: 'string' },
        twist: { type: 'array', items: { type: 'number' } },
        count: { type: 'integer' },
        twists: { type: 'array' },
      },
      required: ['backend'],
    },
  },
  {
    name: 'vaektor_se3_jacobian',
    title: 'SE(3) 6×6 Left Jacobian',
    description: 'Compute 6x6 left Jacobian J_l(twist) or inverse J_l^{-1}(twist) on vaektor.wasm (guards theta = 2*pi*k singularities).',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        twist: vecSchema(6, 'Twist [rho_x, rho_y, rho_z, phi_x, phi_y, phi_z]'),
        inverse: { type: 'boolean', description: 'If true, compute J_l^{-1}(twist) instead of J_l(twist)' },
      },
      required: ['twist'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        backend: { type: 'string' },
        inverse: { type: 'boolean' },
        matrix: { type: 'array', items: { type: 'number' } },
        rows: { type: 'array' },
      },
      required: ['backend', 'inverse', 'matrix', 'rows'],
    },
  },
  {
    name: 'vaektor_se3_compose',
    title: 'SE(3) Group Operations',
    description: 'Rigid-body SE(3) group ops: compose(a,b), invert(a), relative(a,b)=a^-1*b, transform_point(a,point), geodesic_distance(a,b), plus batch arrays (poses/pairs/points).',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        op: { type: 'string', enum: ['compose', 'invert', 'relative', 'transform_point', 'geodesic_distance'] },
        a: vecSchema(7, 'Primary pose [qw, qx, qy, qz, tx, ty, tz]'),
        b: vecSchema(7, 'Secondary pose (required for compose, relative, geodesic_distance)'),
        point: vecSchema(3, '3D point [x, y, z] (required for transform_point)'),
        rotWeight: { type: 'number', minimum: 0, description: 'Rotation weight for geodesic_distance (default 1.0)' },
        poses: { type: 'array', items: vecSchema(7, 'Pose [7]'), minItems: 1, maxItems: MAX_BATCH, description: 'Batch poses for invert' },
        pairs: {
          type: 'array',
          minItems: 1,
          maxItems: MAX_BATCH,
          items: {
            type: 'object',
            properties: { a: vecSchema(7, 'Pose a'), b: vecSchema(7, 'Pose b') },
            required: ['a', 'b'],
            additionalProperties: false,
          },
          description: 'Batch pose pairs for compose, relative, or geodesic_distance',
        },
        points: { type: 'array', items: vecSchema(3, 'Point [3]'), minItems: 1, maxItems: MAX_BATCH, description: 'Batch points for transform_point with pose a' },
      },
      required: ['op'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        op: { type: 'string' },
        pose: { type: 'array', items: { type: 'number' } },
        poses: { type: 'array' },
        point: { type: 'array', items: { type: 'number' } },
        points: { type: 'array' },
        distance: { type: 'number' },
        distances: { type: 'array', items: { type: 'number' } },
        count: { type: 'integer' },
      },
      required: ['op'],
    },
  },
  {
    name: 'vaektor_se3_interpolate',
    title: 'SE(3) Geodesic Interpolation',
    description: 'Geodesic SE(3) interpolation a * exp(t * log(a^-1 * b)) for scalar t or array of t values.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        a: vecSchema(7, 'Start pose [qw, qx, qy, qz, tx, ty, tz]'),
        b: vecSchema(7, 'End pose [qw, qx, qy, qz, tx, ty, tz]'),
        t: {
          oneOf: [
            { type: 'number' },
            { type: 'array', items: { type: 'number' }, minItems: 1, maxItems: MAX_BATCH },
          ],
          description: 'Interpolation parameter(s) in [0, 1] (extrapolation allowed)',
        },
      },
      required: ['a', 'b', 't'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        distance: { type: 'number' },
        t: { type: 'number' },
        pose: { type: 'array', items: { type: 'number' } },
        count: { type: 'integer' },
        poses: { type: 'array' },
      },
      required: ['distance'],
    },
  },
  {
    name: 'vaektor_ik_2bone',
    title: 'Analytic 2-Bone IK',
    description: 'Analytic 3D two-bone inverse kinematics returning unit quaternions, pure-rotation twists, elbow/end points, and error.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        root: vecSchema(3, 'Root joint position [x, y, z]'),
        target: vecSchema(3, 'Target end-effector position [x, y, z]'),
        l1: { type: 'number', exclusiveMinimum: 0, description: 'Upper segment length' },
        l2: { type: 'number', exclusiveMinimum: 0, description: 'Lower segment length' },
        pole: vecSchema(3, 'Pole vector hint [x, y, z]'),
        restDir: vecSchema(3, 'Unit rest direction of segments (default [0, -1, 0])'),
      },
      required: ['root', 'target', 'l1', 'l2'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        upperQuat: { type: 'array', items: { type: 'number' } },
        lowerQuat: { type: 'array', items: { type: 'number' } },
        upperTwist: { type: 'array', items: { type: 'number' } },
        lowerTwist: { type: 'array', items: { type: 'number' } },
        elbowPoint: { type: 'array', items: { type: 'number' } },
        endPoint: { type: 'array', items: { type: 'number' } },
        clamped: { type: 'boolean' },
        distance: { type: 'number' },
        error: { type: 'number' },
      },
      required: ['upperQuat', 'lowerQuat', 'elbowPoint', 'endPoint', 'error'],
    },
  },
  {
    name: 'vaektor_fk_chain',
    title: 'Batched SE(3) Forward Kinematics',
    description: 'Batched SE(3) forward kinematics across a named or indexed parent/child bone hierarchy.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        bones: {
          type: 'array',
          minItems: 1,
          maxItems: MAX_BATCH,
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              parent: { oneOf: [{ type: 'string' }, { type: 'integer' }, { type: 'null' }] },
              rest: vecSchema(3, 'Local rest offset [x, y, z]'),
            },
            required: ['name'],
            additionalProperties: false,
          },
        },
        twists: {
          type: 'array',
          items: vecSchema(6, 'Local joint twist [rho(3), phi(3)]'),
          minItems: 1,
          maxItems: MAX_BATCH,
        },
      },
      required: ['bones', 'twists'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        count: { type: 'integer' },
        bones: { type: 'array' },
      },
      required: ['count', 'bones'],
    },
  },
  {
    name: 'vaektor_pose_codec',
    title: 'VKP1 Pose Trajectory Codec',
    description: 'Encode or decode SE(3) pose trajectories using the compact VKP1 twist delta varint codec (base64 transport).',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['encode', 'decode'] },
        poses: {
          type: 'array',
          items: vecSchema(7, 'Pose [qw, qx, qy, qz, tx, ty, tz]'),
          minItems: 1,
          maxItems: MAX_BATCH,
        },
        base64: { type: 'string', description: 'Base64-encoded VKP1 payload (for decode)' },
        delta: { type: 'boolean', description: 'Enable delta coding (default true)' },
        stepRotation: { type: 'number', exclusiveMinimum: 0, description: 'Rotation quantization step (rad)' },
        stepTranslation: { type: 'number', exclusiveMinimum: 0, description: 'Translation quantization step (m)' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string' },
        count: { type: 'integer' },
        base64: { type: 'string' },
        byteLength: { type: 'integer' },
        rawBytes: { type: 'integer' },
        compressionRatio: { type: 'number' },
        poses: { type: 'array' },
      },
      required: ['format', 'count'],
    },
  },
  {
    name: 'vaektor_s2_nearest_pose',
    title: 'Exact S2 Nearest-Pose Search',
    description: 'Exact S2 SE(3) geodesic nearest-pose branch-and-bound search with optional XPv4-ADAPTIVE fallback.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        poses: {
          type: 'array',
          items: vecSchema(7, 'Candidate pose [qw, qx, qy, qz, tx, ty, tz]'),
          minItems: 1,
          maxItems: MAX_BATCH,
        },
        query: vecSchema(7, 'Query pose [qw, qx, qy, qz, tx, ty, tz]'),
        rotWeight: { type: 'number', minimum: 0, description: 'Rotation weight vs translation (default 1.0)' },
        pageSize: { type: 'integer', minimum: 1, maximum: 512, description: 'Super-page size (default 32)' },
        adaptive: { type: 'boolean', description: 'Enable XPv4-ADAPTIVE flat-scan guard (default true)' },
      },
      required: ['poses', 'query'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        index: { type: 'integer' },
        distance: { type: 'number' },
        logCalls: { type: 'integer' },
        pagesPruned: { type: 'integer' },
        savedPct: { type: 'number' },
      },
      required: ['index', 'distance', 'logCalls', 'pagesPruned', 'savedPct'],
    },
  },
  {
    name: 'vaektor_s3_filter',
    title: 'S³ Geodesic IMU Filter',
    description: 'Run the geodesic S^3 quaternion outlier-healing filter on supplied IMU measurements [N][4] or a deterministic synthetic stream.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        measurements: {
          type: 'array',
          items: vecSchema(4, 'Unit quaternion [qw, qx, qy, qz]'),
          minItems: 1,
          maxItems: MAX_BATCH,
        },
        truth: {
          type: 'array',
          items: vecSchema(4, 'Ground-truth quaternion [qw, qx, qy, qz]'),
          minItems: 1,
          maxItems: MAX_BATCH,
        },
        dt: { type: 'number', exclusiveMinimum: 0, description: 'Sample step in seconds (required with measurements)' },
        kp: { type: 'number', minimum: 0, description: 'Proportional gain (default 0.4)' },
        ki: { type: 'number', minimum: 0, description: 'Integral angular-velocity gain (default 0.2)' },
        outlierThreshold: { type: 'number', exclusiveMinimum: 0, description: 'Geodesic outlier rejection threshold in rad (default 0.6)' },
        synthetic: {
          type: 'object',
          properties: {
            steps: { type: 'integer', minimum: 1, maximum: MAX_BATCH },
            dt: { type: 'number', exclusiveMinimum: 0 },
            noise: { type: 'number', minimum: 0 },
            spikeEvery: { type: 'integer', minimum: 1 },
            spikeAngle: { type: 'number', minimum: 0 },
            seed: { type: 'integer' },
          },
          additionalProperties: false,
        },
        omitSeries: { type: 'boolean', description: 'If true, omit filtered array to minimize output tokens' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        count: { type: 'integer' },
        healed: { type: 'integer' },
        finalQuaternion: { type: 'array', items: { type: 'number' } },
        finalOmega: { type: 'array', items: { type: 'number' } },
        filtered: { type: 'array' },
        spikes: { type: 'integer' },
        rmsRawDeg: { type: 'number' },
        rmsFilteredDeg: { type: 'number' },
        improvementRatio: { type: 'number' },
        finalErrorDeg: { type: 'number' },
      },
      required: ['count', 'healed', 'finalQuaternion', 'finalOmega'],
    },
  },
  {
    name: 'vaektor_convert_pose',
    title: 'Lossless Pose Format Converter',
    description: 'Convert poses losslessly between vaektor [wxyz,t], xyzw (Three.js/glTF/ROS), Matrix4 (col/row-major), Euler (XYZ/ZYX), and axis-angle.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        from: { type: 'string', enum: ['vaektor', 'xyzw', 'matrix4', 'euler', 'axis_angle'] },
        to: {
          type: 'array',
          items: { type: 'string', enum: ['pose', 'xyzw', 'matrix4ColMajor', 'matrix4RowMajor', 'eulerXYZ', 'eulerZYX', 'axisAngle'] },
          minItems: 1,
          description: 'Optional subset of output representations (default: all)',
        },
        pose: vecSchema(7, 'VÆKTOR pose [qw, qx, qy, qz, tx, ty, tz]'),
        quaternion: vecSchema(4, 'Quaternion [qx, qy, qz, qw] (when from="xyzw")'),
        translation: vecSchema(3, 'Translation [tx, ty, tz] (default [0,0,0])'),
        matrix4: vecSchema(16, '4x4 rigid transform matrix (when from="matrix4")'),
        rowMajor: { type: 'boolean', description: 'Set true if matrix4 input is row-major (default false: column-major)' },
        euler: vecSchema(3, 'Euler angles [x, y, z] (when from="euler")'),
        order: { type: 'string', enum: ['XYZ', 'ZYX'], description: 'Euler rotation order (default "XYZ")' },
        degrees: { type: 'boolean', description: 'Interpret input/output Euler and axis-angle in degrees (default false: radians)' },
        axis: vecSchema(3, 'Rotation axis [x, y, z] (when from="axis_angle")'),
        angle: { type: 'number', description: 'Rotation angle (when from="axis_angle")' },
      },
      required: ['from'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        pose: { type: 'array', items: { type: 'number' } },
        xyzw: { type: 'object' },
        matrix4ColMajor: { type: 'array', items: { type: 'number' } },
        matrix4RowMajor: { type: 'array', items: { type: 'number' } },
        eulerXYZ: { type: 'array', items: { type: 'number' } },
        eulerZYX: { type: 'array', items: { type: 'number' } },
        axisAngle: { type: 'object' },
      },
    },
  },
  {
    name: 'vaektor_pipeline',
    title: 'Multi-Step SE(3) Pipeline',
    description: 'Execute up to 32 sequential VÆKTOR tool calls in a single MCP round-trip using $prev, $prev.field[0], or $step[i].field references.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        steps: {
          type: 'array',
          minItems: 1,
          maxItems: MAX_PIPELINE_STEPS,
          items: {
            type: 'object',
            properties: {
              tool: { type: 'string', description: 'Target tool name (cannot be vaektor_pipeline)' },
              arguments: { type: 'object', description: 'Arguments with optional $prev / $step[i] references' },
            },
            required: ['tool'],
            additionalProperties: false,
          },
        },
        includeIntermediate: { type: 'boolean', description: 'Include every step output (default true); false returns finalResult only' },
      },
      required: ['steps'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        stepCount: { type: 'integer' },
        finalResult: {},
        steps: { type: 'array' },
      },
      required: ['stepCount', 'finalResult'],
    },
  },
  {
    name: 'vaektor_verify_selfcheck',
    title: 'Live 6-Point Self-Check',
    description: 'Run the live 6-point VAEKTOR self-check (zero-import WASM, identity, pi round-trip, batch parity, 2*pi guard, IK).',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    outputSchema: {
      type: 'object',
      properties: {
        pass: { type: 'boolean' },
        wasmSha256: { type: ['string', 'null'] },
        checks: { type: 'array' },
      },
      required: ['pass', 'checks'],
    },
  },
  {
    name: 'vaektor_rigid_fracture',
    title: 'SE(3) Rigid Fracture Burst',
    description: 'Run a deterministic batched SE(3) rigid-body fracture / blast debris simulation with radial shockwaves and floor bounce.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        count: { type: 'integer', minimum: 1, maximum: 512, default: 32 },
        origin: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'number' } },
        spread: { type: 'number', minimum: 0.1, maximum: 40 },
        blastOrigin: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'number' } },
        blastRadius: { type: 'number', minimum: 0.5, maximum: 100 },
        blastImpulse: { type: 'number', minimum: 0, maximum: 200 },
        dt: { type: 'number', minimum: 0.001, maximum: 0.2 },
        steps: { type: 'integer', minimum: 0, maximum: 200 },
        gravity: { type: 'number' },
        floorY: { type: 'number' },
        seed: { type: 'integer' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        count: { type: 'integer' },
        steps: { type: 'integer' },
        dt: { type: 'number' },
        airborneCount: { type: 'integer' },
        groundedCount: { type: 'integer' },
        maxSpeed: { type: 'number' },
        finalKineticEnergy: { type: 'number' },
        poses: { type: 'array' },
        bounds: { type: 'object' },
      },
      required: ['count', 'steps', 'airborneCount', 'maxSpeed', 'poses'],
    },
  },
  {
    name: 'vaektor_crowd_step',
    title: 'SE(3) Urban Crowd & Traffic Sim',
    description: 'Run a deterministic batched SE(3) urban vehicle traffic & fleeing pedestrian simulation with hazard panic and shockwave vehicle launch.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        vehicles: { type: 'integer', minimum: 0, maximum: 256, default: 16 },
        pedestrians: { type: 'integer', minimum: 0, maximum: 512, default: 32 },
        hazards: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              origin: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'number' } },
              panicRadius: { type: 'number' },
              launchRadius: { type: 'number' },
              blastImpulse: { type: 'number' },
            },
          },
        },
        dt: { type: 'number', minimum: 0.001, maximum: 0.2 },
        steps: { type: 'integer', minimum: 0, maximum: 200 },
        bounds: { type: 'number', minimum: 4, maximum: 200 },
        seed: { type: 'integer' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        totalAgents: { type: 'integer' },
        vehicles: { type: 'integer' },
        pedestrians: { type: 'integer' },
        steps: { type: 'integer' },
        dt: { type: 'number' },
        fleeingCount: { type: 'integer' },
        launchedCount: { type: 'integer' },
        maxSpeed: { type: 'number' },
        poses: { type: 'array' },
      },
      required: ['totalAgents', 'fleeingCount', 'launchedCount', 'maxSpeed', 'poses'],
    },
  },
  {
    name: 'vaektor_rig_evaluate',
    title: 'SE(3) Skeletal Rig FK + GPU DQS',
    description: 'Evaluate a skeletal hierarchy via batched WASM SE(3) exp(), returning world poses, GPU-ready unit dual-quaternions, and optional DQS vertex skinning.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        bones: {
          type: 'array',
          minItems: 1,
          maxItems: 64,
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              parent: { type: 'integer', minimum: -1 },
              restPose: { type: 'array', minItems: 7, maxItems: 7, items: { type: 'number' } },
            },
            required: ['parent'],
          },
        },
        twists: { type: 'array', description: 'Per-bone delta twists [N][6]' },
        points: { type: 'array', description: 'Optional vertices [M][3] to skin via DQS' },
        joints: { type: 'array', description: 'Optional joint indices [M][4]' },
        weights: { type: 'array', description: 'Optional joint weights [M][4]' },
      },
      required: ['bones', 'twists'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        boneCount: { type: 'integer' },
        worldPoses: { type: 'array' },
        skinDualQuats: { type: 'array' },
        skinnedPoints: { type: 'array' },
      },
      required: ['boneCount', 'worldPoses', 'skinDualQuats'],
    },
  },
  {
    name: 'vaektor_hitbox_check',
    title: 'SE(3) Hitbox Collisions & Raycast',
    description: 'Run exact AABB broadphase + narrowphase collision detection (sphere, capsule, 15-axis SAT OBB) and optional raycasting in SE(3).',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          minItems: 1,
          maxItems: 128,
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              hitbox: { type: 'object' },
              pose: { type: 'array', minItems: 7, maxItems: 7, items: { type: 'number' } },
            },
            required: ['hitbox', 'pose'],
          },
        },
        ray: {
          type: 'object',
          properties: {
            origin: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'number' } },
            dir: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'number' } },
            maxDist: { type: 'number' },
          },
          required: ['origin', 'dir'],
        },
      },
      required: ['items'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        itemCount: { type: 'integer' },
        collisionCount: { type: 'integer' },
        collisions: { type: 'array' },
        rayHits: { type: 'array' },
      },
      required: ['itemCount', 'collisionCount', 'collisions'],
    },
  },
  {
    name: 'vaektor_cloth_step',
    title: 'XPBD Cloth Simulation + SE(3) Colliders',
    description: 'Run a deterministic XPBD cloth grid simulation with aerodynamic wind gusts, dynamic pins, floor clamp, and exact SE(3) sphere/capsule/OBB colliders.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        cols: { type: 'integer', minimum: 2, maximum: 32, default: 10 },
        rows: { type: 'integer', minimum: 2, maximum: 32, default: 8 },
        width: { type: 'number', minimum: 0.2, maximum: 10 },
        height: { type: 'number', minimum: 0.2, maximum: 10 },
        origin: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'number' } },
        pins: { type: 'string', enum: ['top-row', 'top-corners', 'left-edge'] },
        steps: { type: 'integer', minimum: 1, maximum: 120, default: 16 },
        dt: { type: 'number', minimum: 0.001, maximum: 0.05 },
        wind: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'number' } },
        windGust: { type: 'number' },
        floorY: { type: 'number' },
        colliders: { type: 'array' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        vertexCount: { type: 'integer' },
        constraintCount: { type: 'integer' },
        steps: { type: 'integer' },
        maxStretch: { type: 'number' },
        kineticEnergy: { type: 'number' },
        bounds: { type: 'object' },
      },
      required: ['vertexCount', 'constraintCount', 'steps', 'maxStretch', 'kineticEnergy', 'bounds'],
    },
  },
  {
    name: 'vaektor_se3_spline',
    title: 'SE(3) Cubic Cumulative B-Spline',
    description: 'Evaluate or sample a C^2-continuous cubic cumulative B-spline directly on SE(3) with optional velocity twist.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        poses: { type: 'array', minItems: 2, items: { type: 'array', minItems: 7, maxItems: 7, items: { type: 'number' } } },
        u: { type: 'number', description: 'Parameter in [0, poses.length - 1] for single-point evaluation' },
        samplesPerSegment: { type: 'integer', minimum: 1, maximum: 256, description: 'If provided, returns uniform sampled trajectory' },
        includeVelocity: { type: 'boolean' },
      },
      required: ['poses'],
      additionalProperties: false,
    },
    outputSchema: { type: 'object', properties: { pose: { type: 'array' }, samples: { type: 'array' }, velocityTwist: { type: 'array' } } },
  },
  {
    name: 'vaektor_frechet_mean',
    title: 'SE(3) Fréchet Mean & Covariance',
    description: 'Compute exact Riemannian Fréchet/Karcher geodesic mean on SE(3) and optional 6x6 tangent covariance.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        poses: { type: 'array', minItems: 1, items: { type: 'array', minItems: 7, maxItems: 7, items: { type: 'number' } } },
        weights: { type: 'array', items: { type: 'number' } },
        includeCovariance: { type: 'boolean' },
      },
      required: ['poses'],
      additionalProperties: false,
    },
    outputSchema: { type: 'object', properties: { mean: { type: 'array' }, iterations: { type: 'integer' }, residual: { type: 'number' }, converged: { type: 'boolean' }, covariance: { type: 'array' } }, required: ['mean', 'converged'] },
  },
  {
    name: 'vaektor_register_points',
    title: 'SE(3) Rigid Point-Cloud Registration',
    description: 'Align 3D landmark pairs (source -> target) using Horn quaternion init + 6x6 Gauss-Newton + optional Huber IRLS.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        sourcePoints: { type: 'array', minItems: 3, items: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'number' } } },
        targetPoints: { type: 'array', minItems: 3, items: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'number' } } },
        huberDelta: { type: 'number', description: 'Optional Huber IRLS outlier threshold (> 0)' },
      },
      required: ['sourcePoints', 'targetPoints'],
      additionalProperties: false,
    },
    outputSchema: { type: 'object', properties: { pose: { type: 'array' }, rmsError: { type: 'number' }, maxError: { type: 'number' }, iterations: { type: 'integer' }, inliers: { type: 'integer' } }, required: ['pose', 'rmsError'] },
  },
  {
    name: 'vaektor_chain_ik',
    title: 'N-Link Damped Least-Squares IK',
    description: 'Solve arbitrary N-joint revolute chain IK with joint limits using Levenberg-Marquardt DLS on SE(3).',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        joints: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            properties: {
              offset: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'number' } },
              axis: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'number' } },
              angle: { type: 'number' },
              minAngle: { type: 'number' },
              maxAngle: { type: 'number' },
            },
            additionalProperties: false,
          },
        },
        target: { type: 'array', minItems: 3, maxItems: 7, items: { type: 'number' }, description: '3D position [x,y,z] or full 7D pose [qw,qx,qy,qz,tx,ty,tz]' },
        damping: { type: 'number' },
        maxIters: { type: 'integer', minimum: 1, maximum: 500 },
      },
      required: ['joints', 'target'],
      additionalProperties: false,
    },
    outputSchema: { type: 'object', properties: { angles: { type: 'array' }, endPose: { type: 'array' }, posError: { type: 'number' }, rotErrorRad: { type: 'number' }, iterations: { type: 'integer' }, converged: { type: 'boolean' } }, required: ['angles', 'endPose', 'converged'] },
  },
  {
    name: 'vaektor_pose_graph',
    title: 'SE(3) Pose-Graph SLAM Optimizer',
    description: 'Close loop drift across pose-graph edges using Gauss-Newton / LM with vaektor.wasm 6x6 left-Jacobian inverses.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        nodes: { type: 'array', minItems: 2, items: { type: 'array', minItems: 7, maxItems: 7, items: { type: 'number' } } },
        edges: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            properties: {
              from: { type: 'integer' },
              to: { type: 'integer' },
              measurement: { type: 'array', minItems: 7, maxItems: 7, items: { type: 'number' } },
              weight: { type: 'number' },
            },
            required: ['from', 'to', 'measurement'],
            additionalProperties: false,
          },
        },
      },
      required: ['nodes', 'edges'],
      additionalProperties: false,
    },
    outputSchema: { type: 'object', properties: { poses: { type: 'array' }, initialCost: { type: 'number' }, finalCost: { type: 'number' }, finalMaxError: { type: 'number' }, iterations: { type: 'integer' }, converged: { type: 'boolean' } }, required: ['poses', 'finalMaxError', 'converged'] },
  },
  {
    name: 'vaektor_screw_decompose',
    title: 'Chasles Screw-Axis Decomposition',
    description: 'Decompose any SE(3) pose or twist into geometric screw axis, pitch, angle, moment, and swept-volume radius.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        poseOrTwist: { type: 'array', minItems: 6, maxItems: 7, items: { type: 'number' } },
        bodyRadius: { type: 'number', minimum: 0 },
      },
      required: ['poseOrTwist'],
      additionalProperties: false,
    },
    outputSchema: { type: 'object', properties: { isIdentity: { type: 'boolean' }, isPureTranslation: { type: 'boolean' }, angleRad: { type: 'number' }, translationAlongAxis: { type: 'number' }, pitch: { type: ['number', 'null'] }, axis: { type: 'array' }, moment: { type: 'array' }, pointOnAxis: { type: 'array' }, sweptRadius: { type: 'number' } }, required: ['axis', 'angleRad', 'sweptRadius'] },
  },
  {
    name: 'vaektor_dual_quat',
    title: 'Unit Dual-Quaternion Skinning & Blending',
    description: 'Convert SE(3) pose <-> unit dual quaternion or perform candy-wrapper-free antipodal DLB blending.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        op: { type: 'string', enum: ['to_dq', 'to_pose', 'blend'] },
        pose: { type: 'array', minItems: 7, maxItems: 7, items: { type: 'number' } },
        dualQuat: { type: 'array', minItems: 8, maxItems: 8, items: { type: 'number' } },
        poses: { type: 'array', items: { type: 'array', minItems: 7, maxItems: 7, items: { type: 'number' } } },
        weights: { type: 'array', items: { type: 'number' } },
      },
      required: ['op'],
      additionalProperties: false,
    },
    outputSchema: { type: 'object', properties: { dualQuat: { type: 'array' }, pose: { type: 'array' } } },
  },
  {
    name: 'vaektor_trajectory_diff',
    title: 'Geodesic Trajectory Diff (ATE/RPE)',
    description: 'Compute Absolute Trajectory Error (ATE), Relative Pose Error (RPE), and peak drift frame between two SE(3) trajectories.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        trajA: { type: 'array', minItems: 1, items: { type: 'array', minItems: 7, maxItems: 7, items: { type: 'number' } } },
        trajB: { type: 'array', minItems: 1, items: { type: 'array', minItems: 7, maxItems: 7, items: { type: 'number' } } },
        rpeDelta: { type: 'integer', minimum: 1 },
      },
      required: ['trajA', 'trajB'],
      additionalProperties: false,
    },
    outputSchema: { type: 'object', properties: { frames: { type: 'integer' }, ateTransRms: { type: 'number' }, ateTransMax: { type: 'number' }, peakTransFrame: { type: 'integer' }, ateRotRmsDeg: { type: 'number' }, rpeTransRms: { type: 'number' }, rpeRotRmsDeg: { type: 'number' } }, required: ['frames', 'ateTransRms', 'ateRotRmsDeg'] },
  },
  {
    name: 'vaektor_camera_director',
    title: 'SE(3) Camera Director & Cutscene Spline',
    description: 'Compute look-at/orbit poses, multi-shot CinemaScope C2 SE(3) B-spline cutscene frames (backed by vaektor.wasm exp/log), or portrait-aware 3rd-person follow cameras.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        op: { type: 'string', enum: ['look_at', 'orbit', 'cutscene', 'follow'] },
        eye: vecSchema(3, 'Camera eye [x,y,z] (look_at)'),
        target: vecSchema(3, 'Look target [x,y,z] (look_at)'),
        up: vecSchema(3, 'World up vector [x,y,z] (default [0,1,0])'),
        center: vecSchema(3, 'Orbit center [x,y,z] (orbit)'),
        radius: { type: 'number', minimum: 0.01 },
        azimuth: { type: 'number' },
        elevation: { type: 'number' },
        shots: { type: 'array', minItems: 1, items: { type: 'object' } },
        t: { type: 'number', minimum: 0 },
        leaderPos: vecSchema(3, 'Followed leader [x,y,z] (follow)'),
        isPortrait: { type: 'boolean' },
        portraitPullback: { type: 'number', minimum: 0.5, maximum: 4.0 },
        dist: { type: 'number', minimum: 0.5 },
        elev: { type: 'number' },
        lookY: { type: 'number' },
        lookZ: { type: 'number' },
        corridorHalfWidth: { type: 'number', minimum: 0 },
        override: { type: 'object' },
      },
      required: ['op'],
      additionalProperties: false,
    },
    outputSchema: { type: 'object', properties: { op: { type: 'string' }, pose: { type: 'array' } }, required: ['op'] },
  },
  {
    name: 'vaektor_world_layout',
    title: 'Multi-Biome World & Portal Graph QA',
    description: 'Build and query declarative multi-biome worlds: sample terrain/climate/river height, clamp walkable coordinates, BFS portal pathfind across interiors/dungeons, and validate world graphs.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        op: { type: 'string', enum: ['sample', 'clamp', 'path', 'validate'] },
        spec: { type: 'object', description: 'World spec matching createWorldSpec()' },
        x: { type: 'number' },
        z: { type: 'number' },
        radius: { type: 'number', minimum: 0 },
        roomId: { type: ['string', 'null'] },
        openBarriers: { type: 'object' },
        fromRoom: { type: ['string', 'null'] },
        toRoom: { type: ['string', 'null'] },
        ignoreLocked: { type: 'boolean' },
      },
      required: ['op', 'spec'],
      additionalProperties: false,
    },
    outputSchema: { type: 'object', properties: { op: { type: 'string' } }, required: ['op'] },
  },
  {
    name: 'vaektor_rpg_simulate',
    title: 'Action-RPG Combat, Weapon & Quest Simulator',
    description: 'Deterministically simulate Battle Sphere tactical strikes (RISK/chain/breakable parts), Style Rank (D->SSS), evolving weapon mastery (WXP/Rank/Skills/Passives), and quest graph transitions.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        op: { type: 'string', enum: ['strike', 'weapon_progression', 'quest_step', 'style_rank'] },
        atk: { type: 'number' },
        def: { type: 'number' },
        risk: { type: 'number', minimum: 0, maximum: 100 },
        distance: { type: 'number', minimum: 0 },
        range: { type: 'number', minimum: 0.5 },
        part: { type: 'object' },
        chainStep: { type: 'integer', minimum: 0 },
        weaponRank: { type: 'integer', minimum: 1 },
        critBonus: { type: 'number' },
        rollHit: { type: 'number', minimum: 0, maximum: 1 },
        rollCrit: { type: 'number', minimum: 0, maximum: 1 },
        riskGain: { type: 'number' },
        wxp: { type: 'number', minimum: 0 },
        config: { type: 'object' },
        score: { type: 'number', minimum: 0 },
        questSpec: { type: 'object' },
        state: { type: 'object' },
        events: { type: 'array', items: { type: 'object' } },
        claimQuestId: { type: 'string' },
      },
      required: ['op'],
      additionalProperties: false,
    },
    outputSchema: { type: 'object', properties: { op: { type: 'string' } }, required: ['op'] },
  },
  {
    name: 'vaektor_glb_inspect',
    title: 'GLB 2.0 Parser & Auto-Rig Inspector',
    description: 'Inspect a binary glTF 2.0 (.glb) asset headless via docs/vaektor-glb.mjs (base64 or repo-jailed path, max 10 MiB): returns vertex/triangle counts, bounds, material flags, source skin or auto-rigged battle_pose/a_pose bone metadata.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        base64: { type: 'string', description: 'Base64-encoded GLB 2.0 bytes' },
        path: { type: 'string', description: 'Repo-relative path to a .glb file (jailed inside Vaektor repo root)' },
        rigMode: { type: 'string', enum: ['auto', 'a_pose', 'battle_pose'] },
        forceAutoSkin: { type: 'boolean' },
        normalize: { type: 'boolean' },
        targetHeight: { type: 'number', minimum: 0.01 },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        vertCount: { type: 'integer' },
        triCount: { type: 'integer' },
        hasSourceNormals: { type: 'boolean' },
        hasSourceSkin: { type: 'boolean' },
        rigMode: { type: 'string' },
        boneCount: { type: 'integer' },
        boneNames: { type: 'array' },
        bounds: { type: 'object' },
        material: { type: ['object', 'null'] },
        gltfMeta: { type: 'object' },
      },
      required: ['vertCount', 'triCount', 'rigMode', 'boneCount', 'bounds'],
    },
  },
  {
    name: 'vaektor_mesh_generate',
    title: 'Procedural Mesh Primitive Generator',
    description: 'Generate indexed 3D polygon primitives (sphere, torus, grid, capsule, box) with smooth normals, tangents, bounds, and optional Wavefront OBJ export.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        primitive: { type: 'string', enum: ['sphere', 'torus', 'grid', 'capsule', 'box'] },
        radius: { type: 'number', minimum: 0.01 },
        majorR: { type: 'number', minimum: 0.01 },
        minorR: { type: 'number', minimum: 0.001 },
        width: { type: 'number', minimum: 0.01 },
        depth: { type: 'number', minimum: 0.01 },
        halfHeight: { type: 'number', minimum: 0.01 },
        size: vecSchema(3, 'Box [sx,sy,sz]'),
        segsU: { type: 'integer', minimum: 3, maximum: 128 },
        segsV: { type: 'integer', minimum: 2, maximum: 128 },
        uvTile: { type: 'number', minimum: 0.01 },
        name: { type: 'string' },
        includeObj: { type: 'boolean' },
      },
      required: ['primitive'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        primitive: { type: 'string' },
        vertCount: { type: 'integer' },
        triCount: { type: 'integer' },
        bounds: { type: 'object' },
        obj: { type: 'string' },
      },
      required: ['primitive', 'vertCount', 'triCount', 'bounds'],
    },
  },
  {
    name: 'vaektor_particle_sim',
    title: 'SoA Particle Burst Simulator',
    description: 'Run deterministic zero-alloc SoA particle burst simulation (gravity, drag, turbulence, floor bounce, radial forces) and return active count, bounds, and capped sample particles.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        maxParticles: { type: 'integer', minimum: 1, maximum: 8192 },
        count: { type: 'integer', minimum: 1, maximum: 4096 },
        seed: { type: 'integer' },
        origin: vecSchema(3, 'Emitter origin [x,y,z]'),
        direction: vecSchema(3, 'Optional cone direction [x,y,z]'),
        spread: { type: 'number', minimum: 0 },
        speedMin: { type: 'number', minimum: 0 },
        speedMax: { type: 'number', minimum: 0 },
        lifeMin: { type: 'number', minimum: 0.01 },
        lifeMax: { type: 'number', minimum: 0.01 },
        steps: { type: 'integer', minimum: 1, maximum: 600 },
        dt: { type: 'number', minimum: 0.001, maximum: 0.05 },
        gravity: vecSchema(3, 'Gravity [gx,gy,gz]'),
        drag: { type: 'number', minimum: 0, maximum: 1 },
        turbulence: { type: 'number', minimum: 0 },
        floorY: { type: 'number' },
        restitution: { type: 'number', minimum: 0, maximum: 1 },
        forces: { type: 'array', items: { type: 'object' } },
        sampleLimit: { type: 'integer', minimum: 0, maximum: 64 },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        activeCount: { type: 'integer' },
        steps: { type: 'integer' },
        dt: { type: 'number' },
        bounds: { type: ['object', 'null'] },
        sampleParticles: { type: 'array' },
      },
      required: ['activeCount', 'steps', 'dt', 'bounds', 'sampleParticles'],
    },
  },
  {
    name: 'vaektor_scene_scaffold',
    title: 'Zero-CDN Scene & Game Blueprint Scaffolder',
    description: 'Emit ready-to-build zero-CDN architecture blueprints, ESM starter snippets, MCP tool workflows, and desktop+mobile QA checklists for new VÆKTOR games or expansions.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        template: { type: 'string', enum: [...BLUEPRINT_TEMPLATES] },
        name: { type: 'string' },
        slug: { type: 'string' },
        worldSize: { type: 'number', minimum: 16, maximum: 2048 },
        climates: { type: 'array', items: { type: 'string' } },
        rooms: { type: 'array', items: { type: 'string' } },
        expansionTarget: { type: 'string' },
        includeMobileHud: { type: 'boolean' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        template: { type: 'string' },
        name: { type: 'string' },
        slug: { type: 'string' },
        invariants: { type: 'array' },
        files: { type: 'array' },
        mcpWorkflow: { type: 'array' },
        qaChecklist: { type: 'array' },
      },
      required: ['template', 'name', 'slug', 'invariants', 'files', 'mcpWorkflow', 'qaChecklist'],
    },
  },
  {
    name: 'vaektor_se3_mitm_search',
    title: 'Exact SE(3) MITM Pose-Library Search',
    description: 'Exact SE(3) Lie-group Meet-in-the-Middle retrieval finding argmin_{a,b} (wRot*d_Z2(qA*qB, qT) + wTrans*||tA + R(qA)*tB - tT||) modulo quaternion double cover (q ~ -q) with tight SO(3) operator-norm bound, optional greedy clustering, and entropy auto-tuner.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        libA: {
          type: 'array',
          items: vecSchema(7, 'Left pose [qw, qx, qy, qz, tx, ty, tz]'),
          minItems: 1,
          maxItems: MAX_BATCH,
        },
        libB: {
          type: 'array',
          items: vecSchema(7, 'Right pose [qw, qx, qy, qz, tx, ty, tz]'),
          minItems: 1,
          maxItems: MAX_BATCH,
        },
        target: vecSchema(7, 'Target pose [qw, qx, qy, qz, tx, ty, tz]'),
        blockSize: { type: 'integer', minimum: 1, maximum: 512, description: 'Block size for certified bounds (default 16)' },
        wRot: { type: 'number', minimum: 0, description: 'Rotation chord weight (default 1.0)' },
        wTrans: { type: 'number', minimum: 0, description: 'Translation weight vs Z_2 rotation chord distance (default 0.5)' },
        cluster: { type: 'boolean', description: 'Apply greedy SE(3) clustering before block indexing (default false)' },
        mode: { type: 'string', enum: ['auto', 'bnb', 'flat'], description: 'Search mode (default auto)' },
      },
      required: ['libA', 'libB', 'target'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        bestA: { type: 'integer' },
        bestB: { type: 'integer' },
        bestDist: { type: 'number' },
        bestPose: { type: 'array', items: { type: 'number' } },
        blocksOpened: { type: 'integer' },
        blocksTotal: { type: 'integer' },
        prunedPct: { type: 'number' },
        usedFlatFallback: { type: 'boolean' },
      },
      required: ['bestA', 'bestB', 'bestDist', 'bestPose', 'blocksOpened', 'blocksTotal', 'prunedPct', 'usedFlatFallback'],
    },
  },
  {
    name: 'vaektor_exact_numerics',
    title: 'Exact Numerics (Kulisch92 / Welford / Mahler)',
    description: 'Certified exact IEEE-754 FP64 summation/dot product (Kulisch BigInt superaccumulator, 0 ULP), anti-cancellation Welford stats, or O(N log N) Mahler/Fuglede-Kadison circulant log-determinant with naive comparison and SHA-256 receipt.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        op: { type: 'string', enum: ['kulisch_sum', 'kulisch_dot', 'welford_stats', 'mahler_logdet'] },
        values: { type: 'array', items: { type: 'number' }, maxItems: MAX_BATCH },
        a: { type: 'array', items: { type: 'number' }, maxItems: MAX_BATCH },
        b: { type: 'array', items: { type: 'number' }, maxItems: MAX_BATCH },
        coeffs: { type: 'array', items: { type: 'number' }, maxItems: 16384 },
      },
      required: ['op'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        op: { type: 'string' },
        receiptSha256: { type: 'string' },
      },
      required: ['op', 'receiptSha256'],
    },
  },
  {
    name: 'vaektor_freivalds_verify',
    title: 'Zero-Trust Freivalds Verifier (F_{2^61-1})',
    description: 'Verifies matvec, matmul, conv1d, or linear_system computations over the Mersenne prime field F_{2^61-1} with P[miss] <= 2^{-61*trials} and returns a SHA-256 receipt.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        op: { type: 'string', enum: ['matvec', 'matmul', 'conv1d', 'linear_system'] },
        rows: { type: 'integer', minimum: 1, maximum: 256 },
        cols: { type: 'integer', minimum: 1, maximum: 256 },
        n: { type: 'integer', minimum: 1, maximum: 256 },
        W: { type: 'array', items: { type: 'number' } },
        A: { type: 'array', items: { type: 'number' } },
        B: { type: 'array', items: { type: 'number' } },
        C: { type: 'array', items: { type: 'number' } },
        x: { type: 'array', items: { type: 'number' } },
        w: { type: 'array', items: { type: 'number' } },
        y: { type: 'array', items: { type: 'number' } },
        b: { type: 'array', items: { type: 'number' } },
        trials: { type: 'integer', minimum: 1, maximum: 16 },
        seed: { type: 'integer' },
        scaleBits: { type: 'integer', minimum: 0, maximum: 30 },
        tol: { type: 'number', minimum: 0 },
      },
      required: ['op'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        op: { type: 'string' },
        valid: { type: 'boolean' },
        trials: { type: 'integer' },
        falsePositiveBound: { type: 'number' },
        mismatchTrial: { type: 'integer' },
        receiptSha256: { type: 'string' },
      },
      required: ['op', 'valid', 'trials', 'falsePositiveBound', 'mismatchTrial', 'receiptSha256'],
    },
  },
  {
    name: 'vaektor_valuation_rbf_filter',
    title: '0-Mul Valuation-Window RBF Pre-Filter',
    description: 'Certifies exp(-x^2) >= tau (or Gaussian exp(-d^2/(2*sigma^2)) >= tau) using 0-multiplication IEEE-754 monotonic bit-order or dyadic exponent comparisons with mathematically guaranteed 0 false negatives.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        values: { type: 'array', items: { type: 'number' }, minItems: 1, maxItems: MAX_BATCH },
        tau: { type: 'number' },
        sigma: { type: 'number', exclusiveMinimum: 0 },
        mode: { type: 'string', enum: ['ieee-order', 'dyadic'] },
        includeIndices: { type: 'boolean' },
      },
      required: ['values', 'tau'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        keptCount: { type: 'integer' },
        prunedCount: { type: 'integer' },
        prunedPct: { type: 'number' },
        falseNegatives: { type: 'integer' },
        mode: { type: 'string' },
        uCut: { type: 'integer' },
        eCut: { type: 'integer' },
      },
      required: ['keptCount', 'prunedCount', 'prunedPct', 'falseNegatives', 'mode', 'uCut', 'eCut'],
    },
  },
  {
    name: 'vaektor_se3_mitm_benchmark',
    title: 'SE(3) MITM Greedy Benchmark & Antipodal Parity',
    description: 'Benchmarks greedy-clustered SE(3) MITM vs brute force on nA x nB poses (clustered or uniform), including theta=pi antipodal q ~ -q flip verification and Phase-3 Entropy Auto-Tuner telemetry.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        nA: { type: 'integer', minimum: 16, maximum: 512 },
        nB: { type: 'integer', minimum: 16, maximum: 512 },
        blockSize: { type: 'integer', minimum: 4, maximum: 64 },
        sigma: { type: 'number', minimum: 0 },
        cluster: { type: 'boolean' },
        mode: { type: 'string', enum: ['auto', 'bnb', 'flat'] },
        seed: { type: 'integer' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        exactMatch: { type: 'boolean' },
        antipodalMatch: { type: 'boolean' },
        blocksOpened: { type: 'integer' },
        blocksTotal: { type: 'integer' },
        prunedPct: { type: 'number' },
        usedFlatFallback: { type: 'boolean' },
        entropyCert: {
          type: 'object',
          properties: {
            rotRadiusRatio: { type: 'number' },
            transRadiusRatio: { type: 'number' },
            blockSpreadRatio: { type: 'number' },
            recommendBB: { type: 'boolean' },
          },
          required: ['rotRadiusRatio', 'transRadiusRatio', 'blockSpreadRatio', 'recommendBB'],
          additionalProperties: false,
        },
        mitmMs: { type: 'number' },
        bfMs: { type: 'number' },
        speedup: { type: 'number' },
      },
      required: ['exactMatch', 'antipodalMatch', 'blocksOpened', 'blocksTotal', 'prunedPct', 'usedFlatFallback', 'entropyCert', 'mitmMs', 'bfMs', 'speedup'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_img_to_scene',
    title: 'ImgToVÆKTOR Image-to-3D Scene Builder',
    description: 'Converts any image path (PNG/BMP/PPM natively, JPG/WebP via PIL), base64/data-URL, built-in preset, or binary glTF 2.0 (.glb) into a VÆKTOR PBR 3D mesh (relief/extrude/depth-layers/voxel/pbr-card/holostack/voxel-tomo/articulated RigMesh-3D with optional back-view dual atlas & 20-bone DQS), dominant palette, SE(3) turntable poses, and optional standalone Raw WebGL2 HTML, ESM snippet, Three.js SkinnedMesh/HoloStack-3D snippet, Wavefront OBJ, or binary glTF 2.0 (.glb) with optional 0-import XL WASM32 SIMD128 acceleration.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        imagePath: { type: 'string', description: 'Local path to image file (PNG/BMP/PPM/JPG/WebP). Mutually exclusive with imageBase64 and glbPath/glbBase64.' },
        imageBase64: { type: 'string', description: 'Raw base64 or data:image/...;base64,... string (memory-only, never reads disk). Mutually exclusive with imagePath and glbPath/glbBase64.' },
        backImagePath: { type: 'string', description: 'Optional local path to back-view image for dual-view RigMesh-3D atlas (articulated mode). Mutually exclusive with backImageBase64 and glbPath/glbBase64.' },
        backImageBase64: { type: 'string', description: 'Optional raw base64 or data:image/...;base64,... back-view image for dual-view RigMesh-3D atlas. Mutually exclusive with backImagePath and glbPath/glbBase64.' },
        glbPath: { type: 'string', description: 'Optional local path to binary glTF 2.0 (.glb, max 10 MiB) to adapt into a VÆKTOR rig/mesh. Mutually exclusive with glbBase64 and image/preset inputs.' },
        glbBase64: { type: 'string', description: 'Optional raw base64 or data:...;base64,... binary glTF 2.0 (.glb, max 10 MiB). Mutually exclusive with glbPath and image/preset inputs.' },
        forceAutoSkin: { type: 'boolean', description: 'When adapting a .glb model, force VÆKTOR humanoid auto-skinning even if the GLB contains a source skin (default: false).' },
        includeAnimations: { type: 'boolean', description: 'Include skeletal animation clips when exporting GLB (default: true).' },
        preset: { type: 'string', enum: [...ALL_MCP_PRESETS], description: 'Built-in procedural or RigMesh-3D preset (used if no imagePath/imageBase64/glbPath/glbBase64 provided)' },
        mode: { type: 'string', enum: [...IMG_TO_VAEKTOR_MODES] },
        skeletonType: { type: 'string', enum: ['auto', ...SKELETON_TYPES], description: 'RigMesh-3D skeleton archetype (auto/humanoid/winged/mech/quadruped, default: auto)' },
        resolution: { type: 'integer', minimum: 12, maximum: 160 },
        depthScale: { type: 'number', minimum: 0.02, maximum: 2.0 },
        thickness: { type: 'number', minimum: 0.01, maximum: 1.0 },
        normalStrength: { type: 'number', minimum: 0, maximum: 8 },
        roughness: { type: 'number', minimum: 0.05, maximum: 0.99 },
        metallic: { type: 'number', minimum: 0, maximum: 1 },
        segmentBackground: { type: 'boolean' },
        bgThreshold: { type: 'number', minimum: 4, maximum: 180 },
        invertDepth: { type: 'boolean' },
        layers: { type: 'integer', minimum: 2, maximum: 8 },
        slices: { type: 'integer', minimum: 4, maximum: 48, description: 'Volumetric slices for holostack mode (default: 16)' },
        name: { type: 'string' },
        includeCode: { type: 'boolean', description: 'Include copy-pasteable VÆKTOR ESM code (default: true)' },
        includeThreeJs: { type: 'boolean', description: 'Include copy-pasteable Three.js SkinnedMesh/HoloStack-3D snippet (default: false)' },
        includeHtml: { type: 'boolean', description: 'Include standalone zero-CDN Raw WebGL2 HTML (default: false)' },
        includeObj: { type: 'boolean', description: 'Include Wavefront OBJ text (default: false)' },
        includeUnity: { type: 'boolean', description: 'Include Unity C# MonoBehaviour script (default: false)' },
        includeGodot: { type: 'boolean', description: 'Include Godot 4 @tool GDScript (default: false)' },
        includeRaySynapse: { type: 'boolean', description: 'Include RaySynapse TypeScript manifest & mount snippet (default: false)' },
        raySynapseLook: { type: 'string', description: 'Look preset for RaySynapse TS export (afternoon|golden|overcast|dusk|night|fog|snow|noon)' },
        includeGlbBase64: { type: 'boolean', description: 'Include base64 binary glTF 2.0 .glb (default: false)' },
        useXl: { type: 'boolean', description: 'Accelerate PBR/tomography/voxel culling via 0-import XL WASM32 SIMD128 (default: false)' },
        pareto: { type: 'string', enum: ['lightweight', 'knee', 'high-fidelity'], description: 'Auto-select optimal (mode, resolution) on the multi-objective Pareto frontier (always includes pareto summary)' },
        includeParetoFrontier: { type: 'boolean', description: 'Include Pareto frontier candidates, dominance counts, and canonical picks when pareto is not set (default: false; always included when pareto is provided)' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        mode: { type: 'string', enum: [...IMG_TO_VAEKTOR_MODES] },
        source: { type: 'string' },
        width: { type: 'integer' },
        height: { type: 'integer' },
        vertices: { type: 'integer' },
        triangles: { type: 'integer' },
        bytes: { type: 'integer' },
        foregroundRatio: { type: 'number' },
        palette: { type: 'array', items: { type: 'string' } },
        bounds: {
          type: 'object',
          properties: {
            min: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
            max: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
            center: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
            radius: { type: 'number' },
          },
          required: ['min', 'max', 'center', 'radius'],
          additionalProperties: false,
        },
        turntablePoses: {
          type: 'array',
          items: { type: 'array', items: { type: 'number' }, minItems: 7, maxItems: 7 },
        },
        rigMeta: {
          type: 'object',
          properties: {
            skeletonType: { type: 'string' },
            boneCount: { type: 'integer' },
            submeshCount: { type: 'integer' },
            jointCapCount: { type: 'integer' },
            hasBackView: { type: 'boolean' },
            preservedSourceSkin: { type: 'boolean' },
            technique: { type: 'string' },
          },
          required: ['boneCount', 'submeshCount', 'jointCapCount', 'hasBackView', 'preservedSourceSkin', 'technique'],
          additionalProperties: false,
        },
        pareto: {
          type: 'object',
          properties: {
            profile: { type: ['string', 'null'], enum: ['lightweight', 'knee', 'high-fidelity', null] },
            chosen: { type: ['object', 'null'] },
            frontierCount: { type: 'integer' },
            dominatedCount: { type: 'integer' },
            evaluatedCount: { type: 'integer' },
            elapsedMs: { type: 'number' },
            picks: {
              type: 'object',
              properties: {
                lightweight: { type: ['object', 'null'] },
                knee: { type: ['object', 'null'] },
                highFidelity: { type: ['object', 'null'] },
              },
              additionalProperties: false,
            },
            frontier: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  mode: { type: 'string', enum: [...IMG_TO_VAEKTOR_MODES] },
                  resolution: { type: 'integer' },
                  vertices: { type: 'integer' },
                  triangles: { type: 'integer' },
                  bytes: { type: 'integer' },
                  fidelity: { type: 'number' },
                  foregroundRatio: { type: 'number' },
                },
                required: ['id', 'mode', 'resolution', 'vertices', 'triangles', 'bytes', 'fidelity', 'foregroundRatio'],
                additionalProperties: false,
              },
            },
          },
          required: ['profile', 'chosen', 'frontierCount', 'dominatedCount', 'evaluatedCount', 'elapsedMs', 'picks', 'frontier'],
          additionalProperties: false,
        },
        esmCode: { type: 'string' },
        threeJsCode: { type: 'string' },
        xlSimd: { type: 'boolean' },
        html: { type: 'string' },
        obj: { type: 'string' },
        unityCode: { type: 'string' },
        godotCode: { type: 'string' },
        raySynapseCode: { type: 'string' },
        glbBase64: { type: 'string' },
        glbBytes: { type: 'integer' },
      },
      required: ['name', 'mode', 'source', 'width', 'height', 'vertices', 'triangles', 'bytes', 'foregroundRatio', 'palette', 'bounds', 'turntablePoses'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_receipt_verify',
    title: 'Ed25519 SE(3) Receipt Signer & Verifier',
    description: 'Signs or verifies deterministic canonical-JSON SE(3) receipts offline using pure-JS FIPS 180-4 SHA-256/SHA-512 and RFC 8032 Ed25519. Supports both vaektor.se3.receipt.v1 and xeno-lang v2.6.1 xl.mind.se3.receipt.v1 schemas.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['verify', 'sign'], description: 'Operation to perform (default: verify).' },
        receipt: { description: 'Receipt object or raw JSON string to verify (required when action=verify).' },
        payload: { type: 'object', description: 'Payload object to sign (required when action=sign).' },
        seedHex: { type: 'string', description: '64-hex-char 32-byte Ed25519 seed (required when action=sign).' },
        schema: { type: 'string', enum: [VAEKTOR_SE3_SCHEMA, XL_MIND_SE3_SCHEMA], description: 'Receipt schema (default: vaektor.se3.receipt.v1).' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['verify', 'sign'] },
        valid: { type: 'boolean' },
        schema: { type: ['string', 'null'] },
        digestValid: { type: 'boolean' },
        signatureValid: { type: ['boolean', 'null'] },
        reason: { type: ['string', 'null'] },
        computedSha256: { type: ['string', 'null'] },
        receipt: { type: 'object' },
      },
      required: ['action', 'valid'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_frustum_cull',
    title: 'INT8 Signed-Interval BVH Frustum Culler',
    description: 'Builds a conservative INT8 signed-interval BVH (guaranteed 0 false negatives) and culls AABBs against a column-major 4x4 WebGL viewProj matrix using Gribb-Hartmann 6-plane frustum tests.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        viewProj: {
          type: 'array',
          items: { type: 'number' },
          minItems: 16,
          maxItems: 16,
          description: 'Column-major 4x4 WebGL view-projection matrix.',
        },
        aabbs: {
          type: 'array',
          minItems: 0,
          maxItems: 10000,
          items: {
            type: 'object',
            properties: {
              min: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
              max: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
            },
            required: ['min', 'max'],
            additionalProperties: false,
          },
          description: 'Array of axis-aligned bounding boxes { min: [x,y,z], max: [x,y,z] }.',
        },
        leafSize: { type: 'integer', minimum: 1, maximum: 64, description: 'Max items per BVH leaf (default: 4).' },
        occluders: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              min: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
              max: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
            },
            required: ['min', 'max'],
            additionalProperties: false,
          },
          description: 'Optional solid occluder AABBs rasterized into a conservative Hi-Z depth pyramid.',
        },
        hiZSize: {
          type: 'array',
          items: { type: 'integer', minimum: 4, maximum: 256 },
          minItems: 2,
          maxItems: 2,
          description: 'Optional Hi-Z mip0 size [width, height] (default [64, 32]).',
        },
      },
      required: ['viewProj', 'aabbs'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        visibleIndices: { type: 'array', items: { type: 'integer' } },
        visibleCount: { type: 'integer' },
        culledItems: { type: 'integer' },
        totalItems: { type: 'integer' },
        nodeCount: { type: 'integer' },
        testedNodes: { type: 'integer' },
        culledNodes: { type: 'integer' },
        frustumCulledNodes: { type: 'integer' },
        occlusionCulledNodes: { type: 'integer' },
      },
      required: ['visibleIndices', 'visibleCount', 'culledItems', 'totalItems', 'nodeCount', 'testedNodes', 'culledNodes'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_megascans_inspect',
    title: 'Fab / Quixel Megascans Bundle Inspector',
    description: 'Classifies Fab / Quixel Megascans file lists, JSON manifests, .zip archives (stored/deflate), or .glb 3D assets into VÆKTOR PBR channels (albedo, normal, roughness, gloss, AO, metalness, displacement, ORM), preferred LOD, bounds, and license guidance.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        files: {
          type: 'array',
          items: { type: 'string' },
          description: 'List of asset filenames or relative paths from a Fab / Quixel Megascans download.',
        },
        metadataJson: {
          type: 'string',
          description: 'Optional raw Quixel Bridge / Fab metadata JSON manifest string.',
        },
        zipBase64: {
          type: 'string',
          description: 'Optional base64-encoded Fab Megascans .zip archive.',
        },
        glbBase64: {
          type: 'string',
          description: 'Optional base64-encoded binary glTF 2.0 (.glb) file.',
        },
        lod: {
          type: 'string',
          description: 'Preferred LOD override (e.g. "LOD0", "LOD1", "LOD2").',
        },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        assetName: { type: 'string' },
        kind: { type: 'string' },
        preferredLod: { type: 'string' },
        meshFile: { type: ['string', 'null'] },
        gltfFile: { type: ['string', 'null'] },
        binFile: { type: ['string', 'null'] },
        metadataFile: { type: ['string', 'null'] },
        maps: { type: 'object' },
        lods: { type: 'array', items: { type: 'string' } },
        activeChannels: { type: 'array', items: { type: 'string' } },
        warnings: { type: 'array', items: { type: 'string' } },
        fileCount: { type: 'integer' },
        hasPbrMaps: { type: 'boolean' },
        readyForPbrBundle: { type: 'boolean' },
        zipEntryCount: { type: 'integer' },
        metadata: { type: ['object', 'null'] },
        glbStats: { type: ['object', 'null'] },
        licenseNote: { type: 'string' },
      },
      required: ['assetName', 'kind', 'preferredLod', 'maps', 'lods', 'activeChannels', 'warnings', 'readyForPbrBundle', 'licenseNote'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_visual_oracle',
    title: 'Visual Oracle (Look Presets & Grounding Audit)',
    description: 'Returns calibrated Look Presets (afternoon/golden/overcast/dusk/night/fog/snow/noon) and audits scene object grounding against a floor Y height with self-healing VK-* codes.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['presets', 'grounding'], description: 'Action to execute (default: presets).' },
        look: { type: 'string', description: 'Optional single look preset id.' },
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: ['string', 'number'] },
              x: { type: 'number' },
              z: { type: 'number' },
              minY: { type: 'number' },
              maxY: { type: 'number' },
            },
            additionalProperties: false,
          },
          description: 'Objects to audit for floating/sunken placement when action="grounding".',
        },
        groundY: { type: 'number', description: 'Constant terrain Y floor (default: 0).' },
        maxFloatGap: { type: 'number', minimum: 0.0, description: 'Max tolerated gap above groundY (default: 0.08).' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string' },
        lookPresetIds: { type: 'array', items: { type: 'string' } },
        presets: { type: 'object' },
        grounding: { type: ['object', 'null'] },
        ok: { type: 'boolean' },
      },
      required: ['action', 'ok'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_meshlet_build',
    title: 'Spatial Meshlet Cluster Builder & Culler',
    description: 'Groups a procedural mesh (sphere/torus/box/grid) into Morton-ordered spatial meshlet clusters with bounding spheres and normal cones, runs optional frustum + backface cone culling, and returns WGSL compute shader path.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        shape: { type: 'string', enum: ['sphere', 'torus', 'box', 'grid'], description: 'Procedural mesh shape (default: sphere).' },
        maxTris: { type: 'integer', minimum: 4, maximum: 256, description: 'Max triangles per meshlet cluster (default: 32).' },
        radius: { type: 'number', minimum: 0.1, maximum: 50, description: 'Shape radius/scale (default: 1.5).' },
        viewProj: { type: 'array', items: { type: 'number' }, minItems: 16, maxItems: 16, description: 'Optional column-major 4x4 viewProj matrix to run cluster culling.' },
        camPos: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: 'Optional camera position for normal-cone backface culling.' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        shape: { type: 'string' },
        clusterCount: { type: 'integer' },
        totalTris: { type: 'integer' },
        maxTris: { type: 'integer' },
        wgslShader: { type: 'string' },
        culling: { type: ['object', 'null'] },
      },
      required: ['shape', 'clusterCount', 'totalTris', 'maxTris', 'wgslShader'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_craft_audit',
    title: 'Grok-5 HTML Craft Invariant Auditor',
    description: 'Statically audits single-file or showcase HTML for Grok-5 craft invariants (zero CDN, prefers-reduced-motion, visibilitychange/pagehide pause, webglcontextlost, DPR cap, ctx.filter blur ban, forced reflow, AudioContext resume catch, localStorage try/catch, seeded PRNG, viewport-fit/100dvh).',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        html: { type: 'string', description: 'HTML source code to audit.' },
        opts: { type: 'object', description: 'Optional audit options object.' },
      },
      required: ['html'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        score: { type: 'integer', minimum: 0, maximum: 100 },
        checks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              ok: { type: 'boolean' },
              severity: { type: 'string', enum: ['defect', 'warning'] },
              message: { type: 'string' },
            },
            required: ['id', 'ok', 'severity', 'message'],
            additionalProperties: false,
          },
        },
        defects: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              severity: { type: 'string' },
              message: { type: 'string' },
              fix: { type: 'string' },
            },
            required: ['id', 'severity', 'message', 'fix'],
            additionalProperties: false,
          },
        },
        warnings: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              severity: { type: 'string' },
              message: { type: 'string' },
              fix: { type: 'string' },
            },
            required: ['id', 'severity', 'message', 'fix'],
            additionalProperties: false,
          },
        },
        summary: { type: 'string' },
      },
      required: ['ok', 'score', 'checks', 'defects', 'warnings', 'summary'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_foley_recipe',
    title: 'Procedural Web Audio Foley Recipe Generator',
    description: 'Returns a pure-data DSP graph specification and runnable zero-CDN Web Audio snippet for one of 12 procedural foley presets, or lists all 12 presets when presetId is omitted.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        presetId: {
          type: 'string',
          enum: Object.keys(FOLEY_PRESETS),
          description: 'Optional foley preset ID. Omit to list all 12 presets.',
        },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        count: { type: 'integer' },
        presetIds: { type: 'array', items: { type: 'string' } },
        presets: { type: 'object' },
        recipe: {
          type: ['object', 'null'],
          properties: {
            presetId: { type: 'string' },
            preset: { type: 'object' },
            nodes: { type: 'array', items: { type: 'string' } },
            graph: { type: 'object' },
            codeSnippet: { type: 'string' },
          },
          required: ['presetId', 'preset', 'nodes', 'graph', 'codeSnippet'],
          additionalProperties: false,
        },
      },
      required: ['count', 'presetIds'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_craft_tokens',
    title: 'Editorial Craft Palette Tokens & CSS Builder',
    description: 'Returns editorial palette tokens, zero-CDN craft CSS (buildCraftCSS with @property foil, tabular numerals, clamp(), 100dvh, safe-area insets, prefers-reduced-motion), and SVG feTurbulence grain data URI for any of 8 curated palettes.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        palette: {
          type: 'string',
          enum: Object.keys(CRAFT_PALETTES),
          description: 'Palette ID (default: museum-paper).',
        },
        scope: { type: 'string', description: 'CSS selector scope (default: :root).' },
        includeReset: { type: 'boolean', description: 'Include minimal box-sizing/body reset (default: true).' },
        includeFoil: { type: 'boolean', description: 'Include @property conic holographic foil rules (default: true).' },
        grainKind: {
          type: 'string',
          enum: ['paper', 'film', 'plaster', 'linen', 'noise'],
          description: 'Optional SVG feTurbulence grain kind override.',
        },
        grainSize: { type: 'integer', minimum: 32, maximum: 512, description: 'SVG grain tile size (default: 180).' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        paletteId: { type: 'string' },
        paletteIds: { type: 'array', items: { type: 'string' } },
        tokens: { type: 'object' },
        css: { type: 'string' },
        grainDataURI: { type: 'string' },
      },
      required: ['paletteId', 'paletteIds', 'tokens', 'css', 'grainDataURI'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_sim_kernel_step',
    title: 'Craft Simulation Kernel Step Runner',
    description: 'Runs a deterministic small step batch for one of the VÆKTOR craft simulation kernels (boids, wave, gray-scott, chladni, lbm, dijkstra, log-zoom), returning summary stats and a compact preview slice.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        op: {
          type: 'string',
          enum: ['boids', 'wave', 'gray-scott', 'chladni', 'lbm', 'dijkstra', 'log-zoom'],
          description: 'Simulation kernel operation to execute.',
        },
        steps: { type: 'integer', minimum: 0, maximum: 32, description: 'Number of deterministic substeps (default: 4).' },
        width: { type: 'integer', minimum: 4, maximum: 64, description: 'Grid width for field/path ops.' },
        height: { type: 'integer', minimum: 4, maximum: 64, description: 'Grid height for field/path ops.' },
        count: { type: 'integer', minimum: 1, maximum: 512, description: 'Agent/grain count for boids or chladni.' },
        preset: { type: 'string', enum: Object.keys(GRAY_SCOTT_PRESETS), description: 'Gray-Scott preset (default: coral).' },
        mode: { type: 'string', enum: ['square', 'circular'], description: 'Chladni plate geometry (default: square).' },
        n: { type: 'number', description: 'Chladni mode index n (default: 3).' },
        m: { type: 'number', description: 'Chladni mode index m (default: 5).' },
        logScale: { type: 'number', minimum: -15, maximum: 21, description: 'log10(meters) for log-zoom op (default: -9).' },
        seed: { type: 'integer', description: 'Deterministic seed (default: 42).' },
      },
      required: ['op'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        op: { type: 'string' },
        steps: { type: 'integer' },
        stats: { type: 'object' },
        preview: { type: 'array' },
      },
      required: ['op', 'steps', 'stats', 'preview'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_bake_craft_texture',
    title: 'Seamless PBR & Craft Texture Baker',
    description: 'Bakes any of 12 deterministic seamless tileable PBR/craft texture sets (size capped at <= 128 for compact MCP JSON), returning channel mean stats and small RGBA byte samples.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: [...PBR_TEXTURE_KINDS],
          description: 'Texture kind (default: pebbles-dome).',
        },
        size: {
          type: 'integer',
          minimum: 8,
          maximum: 128,
          description: 'Square tile resolution in pixels (capped at 128, default: 32).',
        },
        seed: { type: 'integer', description: 'Deterministic seed (default: 42).' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string' },
        size: { type: 'integer' },
        stats: {
          type: 'object',
          properties: {
            albedoMean: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
            roughMean: { type: 'number' },
            metalMean: { type: 'number' },
            aoMean: { type: 'number' },
          },
          required: ['albedoMean', 'roughMean', 'metalMean', 'aoMean'],
          additionalProperties: false,
        },
        sampleBytes: {
          type: 'object',
          properties: {
            albedo: { type: 'array', items: { type: 'integer' } },
            normal: { type: 'array', items: { type: 'integer' } },
            orm: { type: 'array', items: { type: 'integer' } },
          },
          required: ['albedo', 'normal', 'orm'],
          additionalProperties: false,
        },
      },
      required: ['kind', 'size', 'stats', 'sampleBytes'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_se3_ekf_step',
    title: 'SE(3) Extended Kalman Filter Step',
    description: 'Run a manifold-exact SE(3) Extended Kalman Filter predict + optional Mahalanobis-gated measurement update using engine/se3-ekf.mjs.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        initialPose: vecSchema(7, 'Initial pose [qw,qx,qy,qz,tx,ty,tz]'),
        initialVar: { type: 'number', exclusiveMinimum: 0 },
        processNoise: { type: 'number', minimum: 0 },
        measNoise: { type: 'number', exclusiveMinimum: 0 },
        gateThreshold: { type: 'number', exclusiveMinimum: 0 },
        twist: vecSchema(6, 'Body/spatial velocity twist for predict step'),
        dt: { type: 'number', exclusiveMinimum: 0, maximum: 10 },
        measurement: vecSchema(7, 'Optional observed pose [qw,qx,qy,qz,tx,ty,tz] for gated update'),
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        predicted: { type: ['object', 'null'] },
        updated: { type: ['object', 'null'] },
        state: {
          type: 'object',
          properties: {
            pose: { type: 'array', items: { type: 'number' } },
            covariance: { type: 'array', items: { type: 'number' } },
            accepted: { type: 'integer' },
            rejected: { type: 'integer' },
          },
          required: ['pose', 'covariance', 'accepted', 'rejected'],
          additionalProperties: false,
        },
      },
      required: ['predicted', 'updated', 'state'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_se3_fuzz_cert',
    title: 'SE(3) Differential Fuzzer Certification',
    description: 'Run the deterministic SE(3) mathematical invariant fuzzer (exp/log, Jacobian inverse, Matrix4, dual-quat, screw, spline, Fréchet, registration, pose graph) via engine/fuzzer.mjs.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        trials: { type: 'integer', minimum: 1, maximum: 1000, description: 'Random fuzz trials (default: 64).' },
        seed: { type: 'integer', description: 'Deterministic PRNG seed (default: 42).' },
        tol: { type: 'number', exclusiveMinimum: 0, description: 'Error tolerance (default: 1e-8).' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        pass: { type: 'boolean' },
        seed: { type: 'integer' },
        trials: { type: 'integer' },
        edgeCases: { type: 'integer' },
        totalTwistCases: { type: 'integer' },
        maxErr: { type: 'object' },
        failureCount: { type: 'integer' },
        failures: { type: 'array' },
      },
      required: ['pass', 'seed', 'trials', 'edgeCases', 'totalTwistCases', 'maxErr', 'failureCount', 'failures'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_se3_control',
    title: 'SE(3) Lie Control & Robotics Ops',
    description: 'Execute SE(3) control/robotics operations from engine/se3-control.mjs: adjoint, lie_bracket, pd, min_jerk, fabrik, bch, right_jacobian, polar, gimbal.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        op: { type: 'string', enum: ['adjoint', 'lie_bracket', 'pd', 'min_jerk', 'fabrik', 'bch', 'right_jacobian', 'polar', 'gimbal'] },
        pose: vecSchema(7, 'Pose [qw,qx,qy,qz,tx,ty,tz]'),
        poseA: vecSchema(7, 'Start pose'),
        poseB: vecSchema(7, 'End pose'),
        currentPose: vecSchema(7, 'Current pose for pd'),
        targetPose: vecSchema(7, 'Target pose for pd'),
        currentTwist: vecSchema(6, 'Current twist for pd'),
        targetTwist: vecSchema(6, 'Target twist for pd'),
        twist: vecSchema(6, 'Twist for right_jacobian'),
        xi1: vecSchema(6, 'First twist for lie_bracket/bch'),
        xi2: vecSchema(6, 'Second twist for lie_bracket/bch'),
        inverse: { type: 'boolean', description: 'Compute right Jacobian inverse (default false).' },
        order: { oneOf: [{ type: 'integer', minimum: 1, maximum: 4 }, { type: 'string', enum: ['XYZ', 'ZYX'] }] },
        u: { type: 'number', description: 'Normalized time in [0, 1] for min_jerk.' },
        duration: { type: 'number', exclusiveMinimum: 0 },
        kp: { type: 'number', minimum: 0 },
        kd: { type: 'number', minimum: 0 },
        dt: { type: 'number', exclusiveMinimum: 0 },
        points: { type: 'array', items: vecSchema(3, 'Joint position [x,y,z]') },
        lengths: { type: 'array', items: { type: 'number', exclusiveMinimum: 0 } },
        target: vecSchema(3, 'FABRIK target [x,y,z]'),
        pole: vecSchema(3, 'Optional FABRIK pole vector'),
        iterations: { type: 'integer', minimum: 1, maximum: 200 },
        tolerance: { type: 'number', exclusiveMinimum: 0 },
        mat3: vecSchema(9, 'Row-major 3x3 matrix for polar SO(3) projection'),
        thresholdDeg: { type: 'number', minimum: 0, maximum: 89 },
      },
      required: ['op'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { op: { type: 'string' } },
      required: ['op'],
    },
  },
  {
    name: 'vaektor_geometry_pro',
    title: 'Computational Geometry Pro Suite',
    description: 'Execute geometry operations from engine/geometry-pro.mjs: ray_tri, bvh_raycast, gjk, convex_hull, qem_simplify, volume, obb, pack_shelf, uv_stretch.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        op: { type: 'string', enum: ['ray_tri', 'bvh_raycast', 'gjk', 'convex_hull', 'qem_simplify', 'volume', 'obb', 'pack_shelf', 'uv_stretch'] },
        shape: { type: 'string', enum: ['sphere', 'torus', 'box', 'grid'] },
        radius: { type: 'number', minimum: 0.05, maximum: 50 },
        orig: vecSchema(3, 'Ray origin [x,y,z]'),
        dir: vecSchema(3, 'Ray direction [x,y,z]'),
        v0: vecSchema(3, 'Triangle vertex 0'),
        v1: vecSchema(3, 'Triangle vertex 1'),
        v2: vecSchema(3, 'Triangle vertex 2'),
        vertsA: { type: 'array', items: vecSchema(3, 'Vertex [x,y,z]') },
        vertsB: { type: 'array', items: vecSchema(3, 'Vertex [x,y,z]') },
        points: { type: 'array', items: vecSchema(3, 'Point [x,y,z]') },
        targetRatio: { type: 'number', minimum: 0.05, maximum: 1.0 },
        rects: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: ['string', 'integer'] },
              w: { type: 'number', exclusiveMinimum: 0 },
              h: { type: 'number', exclusiveMinimum: 0 },
            },
            required: ['w', 'h'],
            additionalProperties: false,
          },
        },
        maxWidth: { type: 'integer', minimum: 1, maximum: 16384 },
        padding: { type: 'integer', minimum: 0, maximum: 64 },
      },
      required: ['op'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { op: { type: 'string' } },
      required: ['op'],
    },
  },
  {
    name: 'vaektor_anim_graph',
    title: 'SE(3) Animation Graph & Compression',
    description: 'Execute animation operations from engine/anim-graph.mjs: crossfade, additive, blend1d, root_motion, foot_lock, look_at, spring_step, bake_vkp1, compress.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        op: { type: 'string', enum: ['crossfade', 'additive', 'blend1d', 'root_motion', 'foot_lock', 'look_at', 'spring_step', 'bake_vkp1', 'compress'] },
        poseA: vecSchema(7, 'Pose A'),
        poseB: vecSchema(7, 'Pose B'),
        basePose: vecSchema(7, 'Base pose for additive'),
        additivePose: vecSchema(7, 'Additive pose'),
        refPose: vecSchema(7, 'Reference pose'),
        prevRootPose: vecSchema(7, 'Previous root pose'),
        currRootPose: vecSchema(7, 'Current root pose'),
        initialPose: vecSchema(7, 'Initial spring pose'),
        headPose: vecSchema(7, 'Head pose for look_at'),
        targetPose: vecSchema(7, 'Target pose for spring_step'),
        alpha: { type: 'number', minimum: 0, maximum: 1 },
        weight: { type: 'number' },
        samples: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              param: { type: 'number' },
              pose: vecSchema(7, 'Sample pose'),
            },
            required: ['param', 'pose'],
            additionalProperties: false,
          },
        },
        param: { type: 'number' },
        footPos: vecSchema(3, 'Foot position [x,y,z]'),
        groundY: { type: 'number' },
        ankleHeight: { type: 'number', minimum: 0 },
        lockWeight: { type: 'number', minimum: 0, maximum: 1 },
        targetPos: vecSchema(3, 'Look-at target [x,y,z]'),
        maxYawRad: { type: 'number', minimum: 0 },
        maxPitchRad: { type: 'number', minimum: 0 },
        dt: { type: 'number', exclusiveMinimum: 0, maximum: 0.2 },
        steps: { type: 'integer', minimum: 1, maximum: 120 },
        stiffness: { type: 'number', minimum: 0 },
        damping: { type: 'number', minimum: 0 },
        frames: { type: 'array', items: vecSchema(7, 'Keyframe pose') },
        boneIndex: { type: 'integer', minimum: 0 },
        fps: { type: 'number', exclusiveMinimum: 0 },
        posTol: { type: 'number', minimum: 0 },
        rotTolRad: { type: 'number', minimum: 0 },
      },
      required: ['op'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { op: { type: 'string' } },
      required: ['op'],
    },
  },
  {
    name: 'vaektor_physics_step',
    title: 'Physics World, NavMesh & ORCA Step',
    description: 'Execute physics & navigation ops from engine/physics-world.mjs: rigid_step, ballistic_arc, astar_nav, orca_step, flow_field, impact_damage, energy_audit.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        op: { type: 'string', enum: ['rigid_step', 'ballistic_arc', 'astar_nav', 'orca_step', 'flow_field', 'impact_damage', 'energy_audit'] },
        steps: { type: 'integer', minimum: 0, maximum: 240 },
        dt: { type: 'number', exclusiveMinimum: 0, maximum: 0.1 },
        floorY: { type: 'number' },
        bodies: { type: 'array', items: { type: 'object' } },
        origin: vecSchema(3, 'Ballistic origin [x,y,z]'),
        target: vecSchema(3, 'Ballistic target [x,y,z]'),
        speed: { type: 'number', exclusiveMinimum: 0 },
        gravity: { type: 'number' },
        highArc: { type: 'boolean' },
        width: { type: 'integer', minimum: 2, maximum: 64 },
        height: { type: 'integer', minimum: 2, maximum: 64 },
        walkable: { type: 'array', items: { type: 'number' } },
        costs: { type: 'array', items: { type: 'number' } },
        start: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
        goal: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
        agents: { type: 'array', items: { type: 'object' } },
        relSpeed: { type: 'number', minimum: 0 },
        massA: { type: 'number', exclusiveMinimum: 0 },
        massB: { type: 'number', exclusiveMinimum: 0 },
      },
      required: ['op'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { op: { type: 'string' } },
      required: ['op'],
    },
  },
  {
    name: 'vaektor_color_lighting',
    title: 'Color Science, Lighting & PBR Library',
    description: 'Execute color/lighting ops from engine/color-lighting.mjs: oklab, wcag_audit, agx, kelvin, sun_pos, sh9_const, sky, oklch_ramp, ev100, pbr_library.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        op: { type: 'string', enum: ['oklab', 'wcag_audit', 'agx', 'kelvin', 'sun_pos', 'sh9_const', 'sky', 'oklch_ramp', 'ev100', 'pbr_library'] },
        rgb: vecSchema(3, 'RGB triplet [r,g,b]'),
        srgb: { type: 'boolean' },
        palette: { description: 'Object map or array of hex colors for wcag_audit' },
        punch: { type: 'number', minimum: 0.2, maximum: 4.0 },
        kelvin: { type: 'number', minimum: 1000, maximum: 40000 },
        dayOfYear: { type: 'number', minimum: 1, maximum: 366 },
        hour: { type: 'number' },
        latDeg: { type: 'number' },
        lonDeg: { type: 'number' },
        color: vecSchema(3, 'Constant environment RGB for sh9_const'),
        samples: { type: 'integer', minimum: 4, maximum: 1024 },
        normal: vecSchema(3, 'Surface normal [x,y,z]'),
        dir: vecSchema(3, 'Sky view direction [x,y,z]'),
        sunDir: vecSchema(3, 'Sun direction [x,y,z]'),
        turbidity: { type: 'number', minimum: 1, maximum: 20 },
        hex: { type: 'string' },
        steps: { type: 'integer', minimum: 2, maximum: 21 },
        aperture: { type: 'number', exclusiveMinimum: 0 },
        shutterSec: { type: 'number', exclusiveMinimum: 0 },
        iso: { type: 'number', exclusiveMinimum: 0 },
        material: { type: 'string', description: 'Optional single material key in PBR_MATERIAL_LIBRARY' },
      },
      required: ['op'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { op: { type: 'string' } },
      required: ['op'],
    },
  },
  {
    name: 'vaektor_music_dsp',
    title: 'Music Theory & Acoustic DSP Engine',
    description: 'Execute audio/music ops from engine/music-dsp.mjs: scale_quantize, euclidean, markov_melody, chords, binaural_pan, acoustic_occlusion, fanfare_stats, loudness.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        op: { type: 'string', enum: ['scale_quantize', 'euclidean', 'markov_melody', 'chords', 'binaural_pan', 'acoustic_occlusion', 'fanfare_stats', 'loudness'] },
        midi: { type: 'number' },
        rootMidi: { type: 'integer', minimum: 0, maximum: 127 },
        scale: { type: 'string', enum: Object.keys(MUSIC_SCALES) },
        pulses: { type: 'integer', minimum: 0, maximum: 64 },
        steps: { type: 'integer', minimum: 1, maximum: 64 },
        rotation: { type: 'integer' },
        length: { type: 'integer', minimum: 1, maximum: 64 },
        bars: { type: 'integer', minimum: 1, maximum: 16 },
        seed: { type: 'integer' },
        azimuthRad: { type: 'number' },
        distance: { type: 'number', minimum: 0 },
        refDist: { type: 'number', exclusiveMinimum: 0 },
        maxDist: { type: 'number', exclusiveMinimum: 0 },
        src: vecSchema(3, 'Sound source [x,y,z]'),
        listener: vecSchema(3, 'Listener [x,y,z]'),
        aabbs: { type: 'array', items: { type: 'object' } },
        preset: { type: 'string', enum: ['victory', 'levelup', 'crit'] },
        sampleRate: { type: 'integer', minimum: 8000, maximum: 96000 },
        samples: { type: 'array', items: { type: 'number' }, maxItems: 8192 },
      },
      required: ['op'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { op: { type: 'string' } },
      required: ['op'],
    },
  },
  {
    name: 'vaektor_export_asset',
    title: 'Multi-Engine Asset Exporter',
    description: 'Export a synthetic/preset ImgToVÆKTOR mesh using any of glb, obj, esm, html, usda, babylon, webgpu, unity, godot, raysynapse, bvh, returning byte/char stats and header preview.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['glb', 'obj', 'esm', 'html', 'usda', 'babylon', 'webgpu', 'unity', 'godot', 'raysynapse', 'bvh'] },
        preset: { type: 'string', enum: [...IMG_TO_VAEKTOR_PRESETS] },
        mode: { type: 'string', enum: [...IMG_TO_VAEKTOR_MODES] },
        resolution: { type: 'integer', minimum: 12, maximum: 48 },
        name: { type: 'string' },
        look: { type: 'string' },
      },
      required: ['format'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string' },
        preset: { type: 'string' },
        mode: { type: 'string' },
        resolution: { type: 'integer' },
        vertices: { type: 'integer' },
        triangles: { type: 'integer' },
        isBinary: { type: 'boolean' },
        byteLength: { type: 'integer' },
        charLength: { type: 'integer' },
        mimeType: { type: ['string', 'null'] },
        extension: { type: ['string', 'null'] },
        preview: { type: 'string' },
      },
      required: ['format', 'preset', 'mode', 'resolution', 'vertices', 'triangles', 'isBinary', 'byteLength', 'charLength', 'preview'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_xl_physics',
    title: 'XL Physics WASM32 SIMD128 Kernel Runner',
    description: 'Load docs/vaektor-physics-xl.wasm (2,946 B, 0 imports, SIMD128) via fs.readFileSync + loadPhysicsXl(bytes), run verlet or particle_field steps, and return exact parity vs JS plus speedup stats.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        op: { type: 'string', enum: ['verlet', 'particle_field'] },
        count: { type: 'integer', minimum: 1, maximum: 8192 },
        steps: { type: 'integer', minimum: 1, maximum: 32 },
        dt: { type: 'number', exclusiveMinimum: 0, maximum: 0.05 },
        drag: { type: 'number', minimum: 0, maximum: 1 },
        vortexStrength: { type: 'number' },
        gravity: { type: 'number' },
        floorY: { type: 'number' },
        seed: { type: 'integer' },
      },
      required: ['op'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        op: { type: 'string' },
        backend: { type: 'string' },
        wasmBytes: { type: 'integer' },
        zeroImport: { type: 'boolean' },
        hasSimd128: { type: 'boolean' },
        count: { type: 'integer' },
        steps: { type: 'integer' },
        maxErr: { type: 'number' },
        wasmMs: { type: 'number' },
        jsMs: { type: 'number' },
        speedup: { type: 'number' },
        preview: { type: 'array' },
      },
      required: ['op', 'backend', 'wasmBytes', 'zeroImport', 'hasSimd128', 'count', 'steps', 'maxErr', 'wasmMs', 'jsMs', 'speedup', 'preview'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_motion_compose',
    title: '51-Joint Human Motion Choreographer',
    description: 'Compile declarative timed motor-envelope events (look, nod, shake, bow, shift, squat, wave, arm, walk, gesture, rotate) with automatic conversational hand planning, attainable hip-ceiling leg IK, palm-carry digits, optional biomechanical audit, and optional BVH/Ajian JSON export preview.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        duration: { type: 'number', minimum: 0.5, maximum: 30 },
        fps: { type: 'integer', minimum: 12, maximum: 120 },
        events: { type: 'array', items: { type: 'object' } },
        runAudit: { type: 'boolean' },
        includeBvhPreview: { type: 'boolean' },
        includeAjianJson: { type: 'boolean' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        schema: { type: 'string' },
        duration: { type: 'number' },
        fps: { type: 'integer' },
        frameCount: { type: 'integer' },
        jointCount: { type: 'integer' },
        gesturesPlanned: { type: 'integer' },
        gesturesSkipped: { type: 'integer' },
        gesturePlan: { type: 'object' },
        audit: { type: ['object', 'null'] },
        bvhPreview: { type: ['string', 'null'] },
        bvhByteLength: { type: 'integer' },
        ajianRowLength: { type: 'integer' },
      },
      required: ['schema', 'duration', 'fps', 'frameCount', 'jointCount', 'gesturesPlanned', 'gesturesSkipped', 'audit', 'bvhByteLength', 'ajianRowLength'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_motion_locomotion',
    title: 'Curved Locomotion & Sparse Key-Pose Reconstructor',
    description: 'Generate physics-grounded curved-path multi-pace locomotion (walk/jog/run/sprint + pace ramp + centripetal bank lean) OR reconstruct planted-foot 51-joint motion from sparse key poses on a 0..40 tick grid. Optionally runs the 8-metric biomechanical physics audit and returns BVH preview stats.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['curved', 'sparse'] },
        pace: { type: 'string', enum: ['walk', 'jog', 'run', 'sprint'] },
        speed: { type: 'number', minimum: 0.25, maximum: 8 },
        endSpeed: { type: 'number', minimum: 0.25, maximum: 8 },
        turnDeg: { type: 'number', minimum: -360, maximum: 360 },
        duration: { type: 'number', minimum: 0.5, maximum: 20 },
        fps: { type: 'integer', minimum: 12, maximum: 120 },
        startYawDeg: { type: 'number' },
        keyPoses: { type: 'array', items: { type: 'object' } },
        ticks: { type: 'array', items: { type: 'number' } },
        tickMax: { type: 'number', exclusiveMinimum: 0 },
        lockFeet: { type: 'boolean' },
        runAudit: { type: 'boolean' },
        includeBvhPreview: { type: 'boolean' },
      },
      required: ['mode'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string' },
        duration: { type: 'number' },
        fps: { type: 'integer' },
        frameCount: { type: 'integer' },
        jointCount: { type: 'integer' },
        meta: { type: 'object' },
        audit: { type: ['object', 'null'] },
        bvhPreview: { type: ['string', 'null'] },
        bvhByteLength: { type: 'integer' },
      },
      required: ['mode', 'duration', 'fps', 'frameCount', 'jointCount', 'meta', 'audit', 'bvhByteLength'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_motion_check',
    title: '8-Metric Biomechanical Physics Oracle',
    description: 'Audit any 51-joint human motion clip (raw BVH text, Ajian Motion 207-float JSON, or synthesized events/locomotion spec) for slide, dip, pop, fall, load, grip, ZMP balance hull, quaternion continuity, handFollow, and fingerFold.',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        bvhText: { type: 'string' },
        ajianJson: { type: ['object', 'string'] },
        events: { type: 'array', items: { type: 'object' } },
        locomotion: { type: 'object' },
        duration: { type: 'number', minimum: 0.5, maximum: 30 },
        fps: { type: 'integer', minimum: 12, maximum: 120 },
        limits: { type: 'object' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        source: { type: 'string' },
        ok: { type: 'boolean' },
        score: { type: 'integer' },
        floorY: { type: 'number' },
        duration: { type: 'number' },
        frameCount: { type: 'integer' },
        metrics: { type: 'object' },
        findings: { type: 'array' },
        summary: { type: 'string' },
        defaultLimits: { type: 'object' },
      },
      required: ['source', 'ok', 'score', 'floorY', 'duration', 'frameCount', 'metrics', 'findings', 'summary', 'defaultLimits'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_bvh_codec',
    title: 'BVH 1.0 & Ajian JSON Motion Codec + RigMesh-3D Retarget',
    description: 'Bidirectional conversion and retargeting: export_bvh, parse_bvh, parse_ajian_json, export_ajian_json, or retarget_rigmesh (SO(3) X-mirror conjugation M=diag(-1,1,1) onto 20-bone HUMANOID_BONE_NAMES).',
    annotations: READONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        op: { type: 'string', enum: ['export_bvh', 'parse_bvh', 'parse_ajian_json', 'export_ajian_json', 'retarget_rigmesh'] },
        bvhText: { type: 'string' },
        ajianJson: { type: ['object', 'string'] },
        events: { type: 'array', items: { type: 'object' } },
        locomotion: { type: 'object' },
        duration: { type: 'number', minimum: 0.5, maximum: 30 },
        fps: { type: 'integer', minimum: 12, maximum: 120 },
        scale: { type: 'number', exclusiveMinimum: 0 },
        mirrorX: { type: 'boolean' },
        rootScale: { type: 'number', exclusiveMinimum: 0 },
        includePayload: { type: 'boolean' },
      },
      required: ['op'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        op: { type: 'string' },
        frameCount: { type: 'integer' },
        jointCount: { type: 'integer' },
        duration: { type: 'number' },
        fps: { type: 'number' },
        canonical51: { type: 'boolean' },
        byteLength: { type: 'integer' },
        boneCount: { type: 'integer' },
        mirrorX: { type: 'boolean' },
        rowLength: { type: 'integer' },
        preview: { type: ['string', 'object', 'array', 'null'] },
        payload: { type: ['string', 'object', 'null'] },
      },
      required: ['op', 'frameCount', 'jointCount', 'duration', 'fps', 'preview'],
      additionalProperties: false,
    },
  },
];

function asFiniteVec(val, len, label) {
  if (!Array.isArray(val) || val.length !== len) {
    throw new RangeError(`${label}: expected array of exactly ${len} numbers`);
  }
  const out = new Float64Array(len);
  for (let i = 0; i < len; i++) {
    const v = val[i];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      throw new RangeError(`${label}[${i}]: expected finite number`);
    }
    out[i] = v;
  }
  return out;
}

function asPoseMatrix(val, label) {
  if (!Array.isArray(val) || val.length < 1 || val.length > MAX_BATCH) {
    throw new RangeError(`${label}: expected 1..${MAX_BATCH} poses`);
  }
  const out = new Float64Array(val.length * 7);
  for (let i = 0; i < val.length; i++) {
    out.set(asFiniteVec(val[i], 7, `${label}[${i}]`), i * 7);
  }
  return { count: val.length, flat: out };
}

function asTwistMatrix(val, label) {
  if (!Array.isArray(val) || val.length < 1 || val.length > MAX_BATCH) {
    throw new RangeError(`${label}: expected 1..${MAX_BATCH} twists`);
  }
  const out = new Float64Array(val.length * 6);
  for (let i = 0; i < val.length; i++) {
    out.set(asFiniteVec(val[i], 6, `${label}[${i}]`), i * 6);
  }
  return { count: val.length, flat: out };
}

function unpackRows(flat, count, stride) {
  const rows = new Array(count);
  for (let i = 0; i < count; i++) {
    const o = i * stride;
    const row = new Array(stride);
    for (let j = 0; j < stride; j++) row[j] = flat[o + j];
    rows[i] = row;
  }
  return rows;
}

function resolvePipelinePath(rootVal, pathExpr, fullRef) {
  if (!pathExpr) return rootVal;
  const tokens = pathExpr.match(/\.([A-Za-z0-9_]+)|\[(\d+)\]/g);
  if (!tokens || tokens.join('') !== pathExpr) {
    throw new RangeError(`PIPELINE_REF_ERROR: malformed reference "${fullRef}"`);
  }
  let cur = rootVal;
  for (const tok of tokens) {
    if (cur === null || cur === undefined) {
      throw new RangeError(`PIPELINE_REF_ERROR: cannot traverse "${tok}" in "${fullRef}"`);
    }
    const key = tok.startsWith('.') ? tok.slice(1) : Number.parseInt(tok.slice(1, -1), 10);
    cur = cur[key];
  }
  if (cur === undefined) {
    throw new RangeError(`PIPELINE_REF_ERROR: reference "${fullRef}" resolved to undefined`);
  }
  return cur;
}

function resolvePipelineRefs(val, stepResults) {
  if (typeof val === 'string') {
    if (val === '$prev') {
      if (stepResults.length === 0) {
        throw new RangeError('PIPELINE_REF_ERROR: "$prev" used in step 0');
      }
      return stepResults[stepResults.length - 1];
    }
    if (val.startsWith('$prev.') || val.startsWith('$prev[')) {
      if (stepResults.length === 0) {
        throw new RangeError(`PIPELINE_REF_ERROR: "${val}" used in step 0`);
      }
      return resolvePipelinePath(stepResults[stepResults.length - 1], val.slice(5), val);
    }
    const m = /^\$step\[(\d+)\](.*)$/.exec(val);
    if (m) {
      const idx = Number.parseInt(m[1], 10);
      if (idx < 0 || idx >= stepResults.length) {
        throw new RangeError(`PIPELINE_REF_ERROR: "${val}" out of range (have ${stepResults.length} prior steps)`);
      }
      return resolvePipelinePath(stepResults[idx], m[2], val);
    }
    return val;
  }
  if (Array.isArray(val)) {
    return val.map((item) => resolvePipelineRefs(item, stepResults));
  }
  if (val && typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = resolvePipelineRefs(v, stepResults);
    }
    return out;
  }
  return val;
}

function formatToolError(err, toolName) {
  const msg = err?.message ?? String(err);
  if (msg.includes('PIPELINE_REF_ERROR')) {
    return {
      error: msg,
      code: 'PIPELINE_REF_ERROR',
      hint: 'Use "$prev", "$prev.field[0]", or "$step[i].field" referencing strictly earlier steps.',
      example: { tool: 'vaektor_se3_log', arguments: { pose: '$prev.pose' } },
    };
  }
  if (toolName === 'vaektor_se3_jacobian' && /singular|sin\(theta\/2\)|2\*pi|-2/i.test(msg)) {
    return {
      error: msg,
      code: 'SINGULARITY_2PI',
      hint: 'Left Jacobian inverse J_l^{-1}(xi) is undefined when |sin(theta/2)| < 1e-12 (theta = 2*pi*k, k != 0). Perturb |phi| away from 2*pi*k or wrap rotation angle into (-pi, pi].',
      example: { twist: [0.1, 0.2, 0.3, 0.4, -0.2, 0.1], inverse: true },
    };
  }
  if (/Invalid rotation matrix/i.test(msg)) {
    return {
      error: msg,
      code: 'INVALID_ROTATION_MATRIX',
      hint: 'Provide a proper 3D rigid-body SO(3) matrix with |R^T R - I| < 1e-3 and det(R) = +1 (no scaling, shear, or reflection).',
      example: { from: 'matrix4', matrix4: [1,0,0,0, 0,1,0,0, 0,0,1,0, 1,2,3,1], rowMajor: false },
    };
  }
  if (/expected finite number/i.test(msg) || /must be finite/i.test(msg)) {
    return {
      error: msg,
      code: 'NON_FINITE_NUMBER',
      hint: 'Ensure all numeric inputs are finite IEEE 754 doubles (no NaN, Infinity, or null).',
      example: null,
    };
  }
  if (/expected array of exactly/i.test(msg) || /must match bones length/i.test(msg)) {
    return {
      error: msg,
      code: 'INVALID_VECTOR_LENGTH',
      hint: 'Check VÆKTOR layouts: twist=[6] [rho(3),phi(3)], pose=[7] [qw,qx,qy,qz,tx,ty,tz], point=[3], quat=[4], matrix4=[16].',
      example: { twist: [0, 0, 0, 0, 0, 0], pose: [1, 0, 0, 0, 0, 0, 0] },
    };
  }
  if (err?.code === 'ENOENT' || err?.code === 'EACCES' || err?.code === 'EISDIR' || err?.code === 'ENOTDIR' || (toolName === 'vaektor_img_to_scene' && /no such file|permission denied|not found|directory/i.test(msg))) {
    return {
      error: msg,
      code: 'IMAGE_IO_ERROR',
      hint: 'Verify imagePath exists and is readable, or pass imageBase64 (memory-only) or preset.',
      example: { preset: 'neon-crest', pareto: 'knee' },
    };
  }
  if (toolName === 'vaektor_img_to_scene' && !/mutually exclusive|not both/i.test(msg) && /\b(PNG|BMP|PPM|GLB|glTF|Draco|Meshopt|base64|decode|IHDR|PLTE|tRNS|PIL|dimensions?|pixels?|signature|truncated|inflate|corrupt)\b/i.test(msg)) {
    return {
      error: msg,
      code: 'IMAGE_DECODE_ERROR',
      hint: 'Supply a valid PNG/BMP/PPM (or JPG/WebP when Pillow is installed) within dimension and size limits.',
      example: { preset: 'neon-crest', mode: 'extrude' },
    };
  }
  return {
    error: msg,
    code: 'INVALID_ARGUMENT',
    hint: `Check tool inputSchema for ${toolName} via tools/list or read resource vaektor://conventions.`,
    example: null,
  };
}

async function callTool(name, args, runtime) {
  const a = args && typeof args === 'object' ? args : {};
  const { vk, batch } = runtime;

  switch (name) {
    case 'vaektor_info':
      return await getEngineInfo();

    case 'vaektor_se3_exp': {
      const hasOne = a.twist !== undefined;
      const hasMany = a.twists !== undefined;
      if (hasOne === hasMany) {
        throw new RangeError('Provide exactly one of "twist" or "twists"');
      }
      if (hasOne) {
        const pose = vk.exp(asFiniteVec(a.twist, 6, 'twist'));
        return { backend: 'wasm', pose: Array.from(pose) };
      }
      const { count, flat } = asTwistMatrix(a.twists, 'twists');
      batch.twists.set(flat);
      batch.expBatch(count);
      return { backend: 'wasm', count, poses: unpackRows(batch.poses, count, 7) };
    }

    case 'vaektor_se3_log': {
      const hasOne = a.pose !== undefined;
      const hasMany = a.poses !== undefined;
      if (hasOne === hasMany) {
        throw new RangeError('Provide exactly one of "pose" or "poses"');
      }
      if (hasOne) {
        const twist = vk.log(asFiniteVec(a.pose, 7, 'pose'));
        return { backend: 'wasm', twist: Array.from(twist) };
      }
      const { count, flat } = asPoseMatrix(a.poses, 'poses');
      batch.logIn.set(flat);
      batch.logBatch(count);
      return { backend: 'wasm', count, twists: unpackRows(batch.logOut, count, 6) };
    }

    case 'vaektor_se3_jacobian': {
      const twist = asFiniteVec(a.twist, 6, 'twist');
      const isInv = Boolean(a.inverse);
      const mat = isInv ? vk.jacobianInverse(twist) : vk.jacobian(twist);
      return {
        backend: 'wasm',
        inverse: isInv,
        matrix: Array.from(mat),
        rows: unpackRows(mat, 6, 6),
      };
    }

    case 'vaektor_se3_compose': {
      const rotWeight = a.rotWeight ?? 1.0;
      if (typeof rotWeight !== 'number' || !(rotWeight >= 0) || !Number.isFinite(rotWeight)) {
        throw new RangeError('rotWeight must be a non-negative finite number');
      }
      switch (a.op) {
        case 'compose': {
          if (a.pairs !== undefined) {
            if (!Array.isArray(a.pairs) || a.pairs.length < 1 || a.pairs.length > MAX_BATCH) {
              throw new RangeError(`pairs: expected 1..${MAX_BATCH} items`);
            }
            const poses = a.pairs.map((pr, i) => Array.from(compose(asFiniteVec(pr?.a, 7, `pairs[${i}].a`), asFiniteVec(pr?.b, 7, `pairs[${i}].b`))));
            return { op: a.op, count: poses.length, poses };
          }
          const poseA = asFiniteVec(a.a, 7, 'a');
          const poseB = asFiniteVec(a.b, 7, 'b');
          return { op: a.op, pose: Array.from(compose(poseA, poseB)) };
        }
        case 'invert': {
          if (a.poses !== undefined) {
            if (!Array.isArray(a.poses) || a.poses.length < 1 || a.poses.length > MAX_BATCH) {
              throw new RangeError(`poses: expected 1..${MAX_BATCH} poses`);
            }
            const poses = a.poses.map((p, i) => Array.from(invert(asFiniteVec(p, 7, `poses[${i}]`))));
            return { op: a.op, count: poses.length, poses };
          }
          return { op: a.op, pose: Array.from(invert(asFiniteVec(a.a, 7, 'a'))) };
        }
        case 'relative': {
          if (a.pairs !== undefined) {
            if (!Array.isArray(a.pairs) || a.pairs.length < 1 || a.pairs.length > MAX_BATCH) {
              throw new RangeError(`pairs: expected 1..${MAX_BATCH} items`);
            }
            const poses = a.pairs.map((pr, i) => Array.from(relative(asFiniteVec(pr?.a, 7, `pairs[${i}].a`), asFiniteVec(pr?.b, 7, `pairs[${i}].b`))));
            return { op: a.op, count: poses.length, poses };
          }
          const poseA = asFiniteVec(a.a, 7, 'a');
          const poseB = asFiniteVec(a.b, 7, 'b');
          return { op: a.op, pose: Array.from(relative(poseA, poseB)) };
        }
        case 'transform_point': {
          const poseA = asFiniteVec(a.a, 7, 'a');
          if (a.points !== undefined) {
            if (!Array.isArray(a.points) || a.points.length < 1 || a.points.length > MAX_BATCH) {
              throw new RangeError(`points: expected 1..${MAX_BATCH} points`);
            }
            const points = a.points.map((pt, i) => Array.from(transformPoint(poseA, asFiniteVec(pt, 3, `points[${i}]`))));
            return { op: a.op, count: points.length, points };
          }
          const pt = asFiniteVec(a.point, 3, 'point');
          return { op: a.op, point: Array.from(transformPoint(poseA, pt)) };
        }
        case 'geodesic_distance': {
          if (a.pairs !== undefined) {
            if (!Array.isArray(a.pairs) || a.pairs.length < 1 || a.pairs.length > MAX_BATCH) {
              throw new RangeError(`pairs: expected 1..${MAX_BATCH} items`);
            }
            const distances = a.pairs.map((pr, i) => geodesicDistance(asFiniteVec(pr?.a, 7, `pairs[${i}].a`), asFiniteVec(pr?.b, 7, `pairs[${i}].b`), rotWeight));
            return { op: a.op, count: distances.length, distances };
          }
          const poseA = asFiniteVec(a.a, 7, 'a');
          const poseB = asFiniteVec(a.b, 7, 'b');
          return { op: a.op, distance: geodesicDistance(poseA, poseB, rotWeight) };
        }
        default:
          throw new RangeError(`Unsupported op "${a.op}"`);
      }
    }

    case 'vaektor_se3_interpolate': {
      const poseA = asFiniteVec(a.a, 7, 'a');
      const poseB = asFiniteVec(a.b, 7, 'b');
      const distance = geodesicDistance(poseA, poseB);
      if (typeof a.t === 'number') {
        if (!Number.isFinite(a.t)) throw new RangeError('t must be finite');
        return { distance, t: a.t, pose: Array.from(interpolate(poseA, poseB, a.t)) };
      }
      if (Array.isArray(a.t) && a.t.length >= 1 && a.t.length <= MAX_BATCH) {
        const poses = a.t.map((tv, idx) => {
          if (typeof tv !== 'number' || !Number.isFinite(tv)) {
            throw new RangeError(`t[${idx}] must be finite`);
          }
          return Array.from(interpolate(poseA, poseB, tv));
        });
        return { distance, count: poses.length, poses };
      }
      throw new RangeError(`t must be a finite number or array of 1..${MAX_BATCH} finite numbers`);
    }

    case 'vaektor_ik_2bone': {
      const root = asFiniteVec(a.root, 3, 'root');
      const target = asFiniteVec(a.target, 3, 'target');
      if (typeof a.l1 !== 'number' || !(a.l1 > 0)) throw new RangeError('l1 must be > 0');
      if (typeof a.l2 !== 'number' || !(a.l2 > 0)) throw new RangeError('l2 must be > 0');
      const pole = a.pole !== undefined ? asFiniteVec(a.pole, 3, 'pole') : [0, 0, 1];
      const restDir = a.restDir !== undefined ? asFiniteVec(a.restDir, 3, 'restDir') : [0, -1, 0];
      return solveTwoBoneIK(root, target, a.l1, a.l2, pole, restDir);
    }

    case 'vaektor_fk_chain': {
      if (!Array.isArray(a.bones) || a.bones.length < 1 || a.bones.length > MAX_BATCH) {
        throw new RangeError(`bones: expected 1..${MAX_BATCH} entries`);
      }
      const { count, flat } = asTwistMatrix(a.twists, 'twists');
      if (count !== a.bones.length) {
        throw new RangeError(`twists length (${count}) must match bones length (${a.bones.length})`);
      }
      const bones = a.bones.map((b, i) => {
        if (!b || typeof b.name !== 'string' || b.name.length === 0) {
          throw new RangeError(`bones[${i}].name must be a non-empty string`);
        }
        return {
          name: b.name,
          parent: b.parent ?? null,
          rest: b.rest !== undefined ? Array.from(asFiniteVec(b.rest, 3, `bones[${i}].rest`)) : [0, 0, 0],
        };
      });
      return { count, bones: forwardKinematics(bones, flat) };
    }

    case 'vaektor_pose_codec': {
      if (a.action === 'encode') {
        const { count, flat } = asPoseMatrix(a.poses, 'poses');
        const opts = {};
        if (a.delta !== undefined) opts.delta = Boolean(a.delta);
        if (a.stepRotation !== undefined) opts.stepRotation = a.stepRotation;
        if (a.stepTranslation !== undefined) opts.stepTranslation = a.stepTranslation;
        const base64 = encodePosesBase64(flat, opts);
        const byteLength = Buffer.from(base64, 'base64').byteLength;
        const rawBytes = count * 7 * 8;
        return {
          format: 'VKP1',
          count,
          base64,
          byteLength,
          rawBytes,
          compressionRatio: Number((rawBytes / byteLength).toFixed(3)),
        };
      }
      if (a.action === 'decode') {
        if (typeof a.base64 !== 'string' || a.base64.length === 0) {
          throw new RangeError('base64 must be a non-empty string');
        }
        const decoded = decodePosesBase64(a.base64);
        const count = decoded.length / 7;
        return { format: 'VKP1', count, poses: unpackRows(decoded, count, 7) };
      }
      throw new RangeError(`Unsupported action "${a.action}"`);
    }

    case 'vaektor_s2_nearest_pose': {
      const { count, flat } = asPoseMatrix(a.poses, 'poses');
      const query = asFiniteVec(a.query, 7, 'query');
      const rotWeight = a.rotWeight ?? 1.0;
      if (typeof rotWeight !== 'number' || !(rotWeight >= 0) || !Number.isFinite(rotWeight)) {
        throw new RangeError('rotWeight must be a non-negative finite number');
      }
      const pageSize = a.pageSize ?? 32;
      if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 512) {
        throw new RangeError('pageSize must be an integer in 1..512');
      }
      const adaptive = a.adaptive ?? true;
      const pages = buildPoseSuperPages(flat, pageSize);
      const res = certifiedNearestPose(flat, pages, query, rotWeight, { adaptive });
      return {
        ...res,
        savedPct: Number(((1 - res.logCalls / count) * 100).toFixed(2)),
      };
    }

    case 'vaektor_s3_filter': {
      const hasMeas = a.measurements !== undefined;
      const hasSynth = a.synthetic !== undefined;
      if (hasMeas === hasSynth) {
        throw new RangeError('Provide exactly one of "measurements" or "synthetic"');
      }
      let measurements, truth = null, dt, spikes = null;
      if (hasSynth) {
        const stream = syntheticStream(a.synthetic || {});
        measurements = stream.measurements;
        truth = stream.truth;
        dt = stream.dt;
        spikes = stream.spikes;
      } else {
        if (!Array.isArray(a.measurements) || a.measurements.length < 1 || a.measurements.length > MAX_BATCH) {
          throw new RangeError(`measurements: expected 1..${MAX_BATCH} quaternions`);
        }
        if (typeof a.dt !== 'number' || !(a.dt > 0) || !Number.isFinite(a.dt)) {
          throw new RangeError('dt must be a positive finite number when using measurements');
        }
        measurements = a.measurements.map((q, i) => Array.from(asFiniteVec(q, 4, `measurements[${i}]`)));
        dt = a.dt;
        if (a.truth !== undefined) {
          if (!Array.isArray(a.truth) || a.truth.length !== measurements.length) {
            throw new RangeError(`truth length must match measurements length (${measurements.length})`);
          }
          truth = a.truth.map((q, i) => Array.from(asFiniteVec(q, 4, `truth[${i}]`)));
        }
      }
      const filterOpts = { dt };
      if (a.kp !== undefined) filterOpts.kp = a.kp;
      if (a.ki !== undefined) filterOpts.ki = a.ki;
      if (a.outlierThreshold !== undefined) filterOpts.outlierThreshold = a.outlierThreshold;
      const filter = createFilter(filterOpts);
      const filtered = measurements.map((m) => filter.step(m));
      const out = {
        count: measurements.length,
        healed: filter.healed,
        finalQuaternion: filter.quaternion,
        finalOmega: filter.omega,
      };
      if (spikes !== null) out.spikes = spikes;
      if (!a.omitSeries) out.filtered = filtered;
      if (truth) {
        const rms = (list) => Math.sqrt(list.reduce((s, v) => s + v * v, 0) / list.length);
        const rmsRawDeg = rms(truth.map((q, i) => angleBetween(q, measurements[i])));
        const rmsFilteredDeg = rms(truth.map((q, i) => angleBetween(q, filtered[i])));
        const finalErrorDeg = angleBetween(truth[truth.length - 1], filtered[filtered.length - 1]);
        out.rmsRawDeg = Number(rmsRawDeg.toFixed(4));
        out.rmsFilteredDeg = Number(rmsFilteredDeg.toFixed(4));
        out.improvementRatio = rmsFilteredDeg > 0 ? Number((rmsRawDeg / rmsFilteredDeg).toFixed(3)) : null;
        out.finalErrorDeg = Number(finalErrorDeg.toFixed(4));
      }
      return out;
    }

    case 'vaektor_convert_pose': {
      const degrees = Boolean(a.degrees);
      const order = a.order === 'ZYX' ? 'ZYX' : 'XYZ';
      const t = a.translation !== undefined ? asFiniteVec(a.translation, 3, 'translation') : [0, 0, 0];
      let pose;
      switch (a.from) {
        case 'vaektor': {
          const p = asFiniteVec(a.pose, 7, 'pose');
          const cq = canonicalQuat(p);
          pose = Float64Array.of(cq[0], cq[1], cq[2], cq[3], p[4], p[5], p[6]);
          break;
        }
        case 'xyzw': {
          const q = asFiniteVec(a.quaternion, 4, 'quaternion');
          pose = xyzwToPose(q, t);
          break;
        }
        case 'matrix4': {
          const m = asFiniteVec(a.matrix4, 16, 'matrix4');
          pose = matrix4ToPose(m, Boolean(a.rowMajor));
          break;
        }
        case 'euler': {
          const e = asFiniteVec(a.euler, 3, 'euler');
          const q = eulerToQuat(e, { order, degrees });
          pose = Float64Array.of(q[0], q[1], q[2], q[3], t[0], t[1], t[2]);
          break;
        }
        case 'axis_angle': {
          const ax = asFiniteVec(a.axis, 3, 'axis');
          if (typeof a.angle !== 'number' || !Number.isFinite(a.angle)) {
            throw new RangeError('angle must be a finite number');
          }
          const q = axisAngleToQuat(ax, a.angle, degrees);
          pose = Float64Array.of(q[0], q[1], q[2], q[3], t[0], t[1], t[2]);
          break;
        }
        default:
          throw new RangeError(`Unsupported from format "${a.from}"`);
      }

      const all = {
        pose: () => Array.from(pose),
        xyzw: () => poseToXyzw(pose),
        matrix4ColMajor: () => Array.from(poseToMatrix4(pose, false)),
        matrix4RowMajor: () => Array.from(poseToMatrix4(pose, true)),
        eulerXYZ: () => Array.from(quatToEuler(pose, { order: 'XYZ', degrees })),
        eulerZYX: () => Array.from(quatToEuler(pose, { order: 'ZYX', degrees })),
        axisAngle: () => quatToAxisAngle(pose, degrees),
      };
      const keys = Array.isArray(a.to) && a.to.length > 0 ? a.to : Object.keys(all);
      const out = {};
      for (const k of keys) {
        if (!Object.prototype.hasOwnProperty.call(all, k)) {
          throw new RangeError(`Unsupported target representation "${k}"`);
        }
        out[k] = all[k]();
      }
      return out;
    }

    case 'vaektor_pipeline': {
      if (!Array.isArray(a.steps) || a.steps.length < 1 || a.steps.length > MAX_PIPELINE_STEPS) {
        throw new RangeError(`steps: expected 1..${MAX_PIPELINE_STEPS} entries`);
      }
      const includeIntermediate = a.includeIntermediate ?? true;
      const results = [];
      for (let i = 0; i < a.steps.length; i++) {
        const st = a.steps[i];
        if (!st || typeof st.tool !== 'string') {
          throw new RangeError(`steps[${i}].tool must be a tool name string`);
        }
        if (st.tool === 'vaektor_pipeline') {
          throw new RangeError('Recursive vaektor_pipeline calls are not allowed');
        }
        if (!TOOLS.some((t) => t.name === st.tool)) {
          throw new RangeError(`Unknown pipeline tool "${st.tool}" at steps[${i}]`);
        }
        const resolvedArgs = resolvePipelineRefs(st.arguments ?? {}, results);
        const res = await callTool(st.tool, resolvedArgs, runtime);
        results.push(res);
      }
      const out = {
        stepCount: results.length,
        finalResult: results[results.length - 1],
      };
      if (includeIntermediate) out.steps = results;
      return out;
    }

    case 'vaektor_se3_spline': {
      const poses = a.poses.map((p, i) => asFiniteVec(p, 7, `poses[${i}]`));
      if (a.samplesPerSegment !== undefined) {
        return { samples: sampleSE3Spline(poses, a.samplesPerSegment).map((p) => Array.from(p)) };
      }
      const u = a.u ?? 0;
      const out = { pose: Array.from(evalSE3Spline(poses, u)) };
      if (a.includeVelocity) out.velocityTwist = Array.from(splineVelocityTwist(poses, u));
      return out;
    }

    case 'vaektor_frechet_mean': {
      const poses = a.poses.map((p, i) => asFiniteVec(p, 7, `poses[${i}]`));
      const fm = frechetMeanSE3(poses, { weights: a.weights });
      const out = {
        mean: Array.from(fm.mean),
        iterations: fm.iterations,
        residual: fm.residual,
        converged: fm.converged,
      };
      if (a.includeCovariance) {
        out.covariance = Array.from(poseCovarianceSE3(poses, fm.mean).covariance);
      }
      return out;
    }

    case 'vaektor_register_points': {
      const src = a.sourcePoints.map((p, i) => Array.from(asFiniteVec(p, 3, `sourcePoints[${i}]`)));
      const dst = a.targetPoints.map((p, i) => Array.from(asFiniteVec(p, 3, `targetPoints[${i}]`)));
      const res = registerPointsSE3(src, dst, { huberDelta: a.huberDelta ?? 0 });
      return {
        pose: Array.from(res.pose),
        rmsError: res.rmsError,
        maxError: res.maxError,
        iterations: res.iterations,
        inliers: res.inliers,
      };
    }

    case 'vaektor_chain_ik': {
      const res = solveChainIK(a.joints, a.target, {
        damping: a.damping ?? 0.05,
        maxIters: a.maxIters ?? 80,
      });
      return {
        angles: res.joints.map((j) => j.angle),
        endPose: Array.from(res.endPose),
        posError: res.posError,
        rotErrorRad: res.rotErrorRad,
        iterations: res.iterations,
        converged: res.converged,
      };
    }

    case 'vaektor_pose_graph': {
      const nodes = a.nodes.map((p, i) => asFiniteVec(p, 7, `nodes[${i}]`));
      const edges = a.edges.map((e, i) => ({
        from: e.from,
        to: e.to,
        measurement: asFiniteVec(e.measurement, 7, `edges[${i}].measurement`),
        weight: e.weight ?? 1.0,
      }));
      const res = optimizePoseGraph(nodes, edges);
      return {
        poses: res.poses.map((p) => Array.from(p)),
        initialCost: res.initialCost,
        finalCost: res.finalCost,
        finalMaxError: res.finalMaxError,
        iterations: res.iterations,
        converged: res.converged,
      };
    }

    case 'vaektor_screw_decompose': {
      const sc = decomposeScrew(a.poseOrTwist);
      return {
        isIdentity: sc.isIdentity,
        isPureTranslation: sc.isPureTranslation,
        angleRad: sc.angleRad,
        translationAlongAxis: sc.translationAlongAxis,
        pitch: Number.isFinite(sc.pitch) ? sc.pitch : null,
        axis: Array.from(sc.axis),
        moment: Array.from(sc.moment),
        pointOnAxis: Array.from(sc.pointOnAxis),
        sweptRadius: sweptBoundingRadius(a.poseOrTwist, a.bodyRadius ?? 0),
      };
    }

    case 'vaektor_dual_quat': {
      if (a.op === 'to_dq') {
        return { dualQuat: Array.from(poseToDualQuat(asFiniteVec(a.pose, 7, 'pose'))) };
      }
      if (a.op === 'to_pose') {
        return { pose: Array.from(dualQuatToPose(asFiniteVec(a.dualQuat, 8, 'dualQuat'))) };
      }
      if (a.op === 'blend') {
        const dqs = a.poses.map((p, i) => poseToDualQuat(asFiniteVec(p, 7, `poses[${i}]`)));
        const blended = blendDualQuats(dqs, a.weights);
        return { dualQuat: Array.from(blended), pose: Array.from(dualQuatToPose(blended)) };
      }
      throw new RangeError(`Unsupported dual_quat op "${String(a.op)}"`);
    }

    case 'vaektor_trajectory_diff': {
      const tA = a.trajA.map((p, i) => asFiniteVec(p, 7, `trajA[${i}]`));
      const tB = a.trajB.map((p, i) => asFiniteVec(p, 7, `trajB[${i}]`));
      const d = diffTrajectories(tA, tB, { rpeDelta: a.rpeDelta ?? 1 });
      return {
        frames: d.frames,
        ateTransRms: d.ateTransRms,
        ateTransMax: d.ateTransMax,
        peakTransFrame: d.peakTransFrame,
        ateRotRmsDeg: d.ateRotRmsDeg,
        rpeTransRms: d.rpeTransRms,
        rpeRotRmsDeg: d.rpeRotRmsDeg,
      };
    }

    case 'vaektor_rigid_fracture': {
      const opts = {};
      if (a.count !== undefined) opts.count = a.count;
      if (a.origin !== undefined) opts.origin = Array.from(asFiniteVec(a.origin, 3, 'origin'));
      if (a.spread !== undefined) opts.spread = a.spread;
      if (a.blastOrigin !== undefined) opts.blastOrigin = Array.from(asFiniteVec(a.blastOrigin, 3, 'blastOrigin'));
      if (a.blastRadius !== undefined) opts.blastRadius = a.blastRadius;
      if (a.blastImpulse !== undefined) opts.blastImpulse = a.blastImpulse;
      if (a.dt !== undefined) opts.dt = a.dt;
      if (a.steps !== undefined) opts.steps = a.steps;
      if (a.gravity !== undefined) opts.gravity = a.gravity;
      if (a.floorY !== undefined) opts.floorY = a.floorY;
      if (a.seed !== undefined) opts.seed = a.seed;
      return simulateFractureBurst(opts);
    }

    case 'vaektor_crowd_step': {
      const opts = {};
      if (a.vehicles !== undefined) opts.vehicles = a.vehicles;
      if (a.pedestrians !== undefined) opts.pedestrians = a.pedestrians;
      if (a.hazards !== undefined) {
        opts.hazards = a.hazards.map((h, i) => ({
          origin: h.origin ? Array.from(asFiniteVec(h.origin, 3, `hazards[${i}].origin`)) : [0, 0, 0],
          panicRadius: h.panicRadius,
          launchRadius: h.launchRadius,
          blastImpulse: h.blastImpulse,
        }));
      }
      if (a.dt !== undefined) opts.dt = a.dt;
      if (a.steps !== undefined) opts.steps = a.steps;
      if (a.bounds !== undefined) opts.bounds = a.bounds;
      if (a.seed !== undefined) opts.seed = a.seed;
      return simulateCrowdFlow(opts);
    }

    case 'vaektor_rig_evaluate': {
      const skel = createSkeleton(a.bones);
      const twFlat = new Float64Array(skel.count * 6);
      for (let i = 0; i < skel.count; i++) {
        const tv = a.twists[i] ?? [0, 0, 0, 0, 0, 0];
        const v = asFiniteVec(tv, 6, `twists[${i}]`);
        twFlat.set(v, i * 6);
      }
      const res = evaluateRig(skel, twFlat, { expBatch: runtime.expBatch });
      const worldPoses = [];
      const skinDualQuats = [];
      for (let i = 0; i < skel.count; i++) {
        worldPoses.push(Array.from(res.worldPoses.subarray(i * 7, i * 7 + 7)));
        skinDualQuats.push(Array.from(res.skinDualQuats.subarray(i * 8, i * 8 + 8)));
      }
      const out = { boneCount: skel.count, worldPoses, skinDualQuats };
      if (a.points && a.joints && a.weights) {
        const m = a.points.length;
        const pF = new Float32Array(m * 3);
        const jU = new Uint16Array(m * 4);
        const wF = new Float32Array(m * 4);
        for (let i = 0; i < m; i++) {
          pF.set(asFiniteVec(a.points[i], 3, `points[${i}]`), i * 3);
          for (let k = 0; k < 4; k++) { jU[i * 4 + k] = a.joints[i][k] | 0; wF[i * 4 + k] = Number(a.weights[i][k]); }
        }
        const sk = skinMeshDQS(pF, null, jU, wF, res.skinDualQuats);
        out.skinnedPoints = Array.from({ length: m }, (_, i) => [sk.positions[i * 3], sk.positions[i * 3 + 1], sk.positions[i * 3 + 2]]);
      }
      return out;
    }

    case 'vaektor_hitbox_check': {
      const items = a.items.map((it, idx) => ({
        id: it.id ?? String(idx),
        hitbox: it.hitbox,
        pose: Array.from(asFiniteVec(it.pose, 7, `items[${idx}].pose`)),
      }));
      const collisions = detectHitboxCollisions(items);
      const out = { itemCount: items.length, collisionCount: collisions.length, collisions };
      if (a.ray) {
        const ro = Array.from(asFiniteVec(a.ray.origin, 3, 'ray.origin'));
        const rd = Array.from(asFiniteVec(a.ray.dir, 3, 'ray.dir'));
        const rayHits = [];
        for (const it of items) {
          const r = raycastHitbox(ro, rd, it.hitbox, it.pose, a.ray.maxDist ?? 1e6);
          if (r.hit) rayHits.push({ id: it.id, t: r.t, point: r.point, normal: r.normal });
        }
        rayHits.sort((x, y) => x.t - y.t);
        out.rayHits = rayHits;
      }
      return out;
    }

    case 'vaektor_cloth_step': {
      const cloth = createClothGrid({
        cols: a.cols ?? 10,
        rows: a.rows ?? 8,
        width: a.width ?? 1.8,
        height: a.height ?? 1.4,
        origin: a.origin ? Array.from(asFiniteVec(a.origin, 3, 'origin')) : [0, 2.0, 0],
        pins: a.pins ?? 'top-row',
      });
      const steps = a.steps ?? 16;
      const dt = a.dt ?? (1 / 60);
      const stepOpts = {
        wind: a.wind ? Array.from(asFiniteVec(a.wind, 3, 'wind')) : [0, 0, 2.5],
        windGust: a.windGust ?? 0.8,
        floorY: a.floorY ?? -Infinity,
        colliders: a.colliders ?? [],
      };
      let info = { maxStretch: 0, kineticEnergy: 0 };
      for (let i = 0; i < steps; i++) info = stepCloth(cloth, dt, stepOpts);
      let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      for (let i = 0; i < cloth.positions.length; i += 3) {
        const x = cloth.positions[i], y = cloth.positions[i + 1], z = cloth.positions[i + 2];
        if (x < minX) minX = x; if (y < minY) minY = y; if (z < minZ) minZ = z;
        if (x > maxX) maxX = x; if (y > maxY) maxY = y; if (z > maxZ) maxZ = z;
      }
      return {
        vertexCount: cloth.vertexCount,
        constraintCount: cloth.constraintCount,
        steps,
        maxStretch: info.maxStretch,
        kineticEnergy: info.kineticEnergy,
        bounds: { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] },
      };
    }

    case 'vaektor_camera_director': {
      const op = a.op;
      if (op === 'look_at') {
        const eye = Array.from(asFiniteVec(a.eye, 3, 'eye'));
        const target = Array.from(asFiniteVec(a.target, 3, 'target'));
        const up = a.up ? Array.from(asFiniteVec(a.up, 3, 'up')) : [0, 1, 0];
        const pose = Array.from(lookAtPose(eye, target, up));
        return { op, eye, target, up, pose };
      }
      if (op === 'orbit') {
        const center = Array.from(asFiniteVec(a.center ?? [0, 0, 0], 3, 'center'));
        const radius = a.radius ?? 10;
        const azimuth = a.azimuth ?? 0;
        const elevation = a.elevation ?? 0.35;
        const up = a.up ? Array.from(asFiniteVec(a.up, 3, 'up')) : [0, 1, 0];
        const pose = Array.from(orbitCameraPose(center, radius, azimuth, elevation, up));
        return { op, center, radius, azimuth, elevation, eye: pose.slice(4, 7), pose };
      }
      if (op === 'cutscene') {
        const track = createShotTrack(a.shots);
        const frame = evalCutsceneDirector(track, a.t ?? 0, {
          exp: runtime.exp,
          log: runtime.log,
          isPortrait: Boolean(a.isPortrait),
          portraitPullback: a.portraitPullback,
        });
        return { op, duration: track.duration, shotCount: track.shots.length, ...frame };
      }
      if (op === 'follow') {
        const leaderPos = Array.from(asFiniteVec(a.leaderPos ?? [0, 0, 0], 3, 'leaderPos'));
        const cam = computeFollowCamera(leaderPos, {
          isPortrait: Boolean(a.isPortrait),
          dist: a.dist,
          elev: a.elev,
          lookY: a.lookY,
          lookZ: a.lookZ,
          corridorHalfWidth: a.corridorHalfWidth,
          override: a.override,
        });
        return { op, leaderPos, ...cam };
      }
      throw new RangeError(`Unsupported camera_director op: ${String(op)}`);
    }

    case 'vaektor_world_layout': {
      const op = a.op;
      const spec = createWorldSpec(a.spec);
      if (op === 'sample') {
        const x = Number(a.x ?? 0);
        const z = Number(a.z ?? 0);
        if (!Number.isFinite(x) || !Number.isFinite(z)) throw new RangeError('x and z must be finite numbers');
        return { op, x, z, ...sampleBiomeAt(spec, x, z) };
      }
      if (op === 'clamp') {
        const x = Number(a.x ?? 0);
        const z = Number(a.z ?? 0);
        if (!Number.isFinite(x) || !Number.isFinite(z)) throw new RangeError('x and z must be finite numbers');
        const clamped = clampToWalkable(spec, x, z, {
          radius: a.radius,
          roomId: a.roomId ?? null,
          openBarriers: a.openBarriers,
        });
        return { op, input: [x, z], clamped, moved: Math.hypot(clamped[0] - x, clamped[1] - z) > 1e-9 };
      }
      if (op === 'path') {
        return {
          op,
          fromRoom: a.fromRoom ?? null,
          toRoom: a.toRoom ?? null,
          ...findPortalPath(spec, a.fromRoom ?? null, a.toRoom ?? null, { ignoreLocked: Boolean(a.ignoreLocked) }),
        };
      }
      if (op === 'validate') {
        return { op, ...validateWorldGraph(spec) };
      }
      throw new RangeError(`Unsupported world_layout op: ${String(op)}`);
    }

    case 'vaektor_rpg_simulate': {
      const op = a.op;
      if (op === 'strike') {
        return {
          op,
          ...resolveTacticalStrike({
            atk: a.atk,
            def: a.def,
            risk: a.risk,
            distance: a.distance,
            range: a.range,
            part: a.part,
            chainStep: a.chainStep,
            weaponRank: a.weaponRank,
            critBonus: a.critBonus,
            rollHit: a.rollHit,
            rollCrit: a.rollCrit,
            riskGain: a.riskGain,
          }),
        };
      }
      if (op === 'weapon_progression') {
        return { op, ...evalWeaponProgression(a.wxp ?? 0, a.config ?? {}) };
      }
      if (op === 'style_rank') {
        return { op, ...evalStyleRank(a.score ?? 0) };
      }
      if (op === 'quest_step') {
        let state = a.state ? { ...createQuestState(a.questSpec ?? {}), ...a.state } : createQuestState(a.questSpec ?? {});
        const newlyReady = [];
        for (const ev of Array.isArray(a.events) ? a.events : []) {
          const step = applyQuestEvent(state, ev);
          state = step.state;
          for (const id of step.newlyReady) if (!newlyReady.includes(id)) newlyReady.push(id);
        }
        let claim = null;
        if (typeof a.claimQuestId === 'string' && a.claimQuestId.length > 0) {
          const cr = claimQuestReward(state, a.claimQuestId);
          state = cr.state;
          claim = { ok: cr.ok, reason: cr.reason ?? null, reward: cr.reward };
        }
        return { op, state, newlyReady, claim };
      }
      throw new RangeError(`Unsupported rpg_simulate op: ${String(op)}`);
    }

    case 'vaektor_glb_inspect': {
      const MAX_GLB_BYTES = 10 * 1024 * 1024;
      const hasB64 = typeof a.base64 === 'string' && a.base64.length > 0;
      const hasPath = typeof a.path === 'string' && a.path.length > 0;
      if (hasB64 === hasPath) {
        throw new RangeError('Provide exactly one of "base64" or repo-relative "path"');
      }
      let buf;
      if (hasB64) {
        const clean = a.base64.replace(/\s+/g, '');
        if (Math.ceil((clean.length * 3) / 4) > MAX_GLB_BYTES + 4) {
          throw new RangeError(`GLB payload exceeds ${MAX_GLB_BYTES} byte limit`);
        }
        buf = Buffer.from(clean, 'base64');
        if (buf.byteLength > MAX_GLB_BYTES) {
          throw new RangeError(`GLB payload exceeds ${MAX_GLB_BYTES} byte limit`);
        }
      } else {
        if (path.isAbsolute(a.path)) {
          throw new Error('PATH_TRAVERSAL: absolute paths are forbidden; pass a repo-relative path');
        }
        const repoRoot = await fs.realpath(fileURLToPath(REPO_ROOT_URL));
        const candidate = path.resolve(repoRoot, a.path);
        const rel = path.relative(repoRoot, candidate);
        if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
          throw new Error('PATH_TRAVERSAL: path must stay within repository root');
        }
        const real = await fs.realpath(candidate);
        const relReal = path.relative(repoRoot, real);
        if (!relReal || relReal.startsWith('..') || path.isAbsolute(relReal)) {
          throw new Error('PATH_TRAVERSAL: symlink escapes repository root');
        }
        const st = await fs.stat(real);
        if (!st.isFile()) throw new Error('Target path is not a file');
        if (st.size > MAX_GLB_BYTES) {
          throw new RangeError(`GLB file exceeds ${MAX_GLB_BYTES} byte limit (${st.size} B)`);
        }
        buf = await fs.readFile(real);
      }
      const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      const parsed = parseGLB(ab, {
        normalize: a.normalize,
        targetHeight: a.targetHeight,
      });
      computeAutoSkin(parsed, {
        rigMode: a.rigMode ?? 'auto',
        forceAutoSkin: Boolean(a.forceAutoSkin),
      });
      return {
        vertCount: parsed.vertCount,
        triCount: parsed.triCount,
        hasSourceNormals: parsed.hasSourceNormals,
        hasSourceSkin: parsed.hasSourceSkin,
        rigMode: parsed.rigMode,
        boneCount: parsed.boneCount,
        boneNames: parsed.skin?.boneNames ?? [],
        bounds: parsed.bounds,
        rawBounds: parsed.rawBounds,
        material: parsed.material ?? null,
        hasEmbeddedImage: Boolean(parsed.imageBytes && parsed.imageBytes.length > 0),
        gltfMeta: parsed.gltfMeta,
      };
    }

    case 'vaektor_mesh_generate': {
      const prim = a.primitive;
      const segU = Math.max(3, Math.min(128, Math.round(a.segsU ?? (prim === 'torus' ? 24 : 16))));
      const segV = Math.max(2, Math.min(128, Math.round(a.segsV ?? 12)));
      let mesh;
      if (prim === 'sphere') {
        mesh = buildUVSphere(a.radius ?? 0.5, segU, segV);
      } else if (prim === 'torus') {
        mesh = buildTorus(a.majorR ?? 1.0, a.minorR ?? 0.2, segU, segV);
      } else if (prim === 'grid') {
        mesh = buildGrid(a.width ?? 10, a.depth ?? 10, segU, segV, a.uvTile ?? 4);
      } else if (prim === 'capsule') {
        mesh = buildCapsule(a.radius ?? 0.25, a.halfHeight ?? 0.5, segU, Math.min(32, segV));
      } else if (prim === 'box') {
        const sz = a.size ? asFiniteVec(a.size, 3, 'size') : [1, 1, 1];
        mesh = buildBoxMesh(sz[0], sz[1], sz[2], a.uvTile ?? 1);
      } else {
        throw new RangeError(`Unsupported primitive: ${String(prim)}`);
      }
      const out = {
        primitive: prim,
        vertCount: Math.round(mesh.positions.length / 3),
        triCount: Math.round(mesh.indices.length / 3),
        bounds: computeMeshBounds(mesh),
      };
      if (a.includeObj) {
        out.obj = exportOBJ(mesh, a.name || `vaektor_${prim}`);
      }
      return out;
    }

    case 'vaektor_particle_sim': {
      const maxP = Math.max(1, Math.min(8192, Math.round(a.maxParticles ?? 512)));
      const emitCount = Math.max(1, Math.min(maxP, Math.round(a.count ?? 64)));
      const sys = createParticleSystem({ maxParticles: maxP, seed: a.seed ?? 1337 });
      emitParticleBurst(sys, {
        origin: a.origin ? Array.from(asFiniteVec(a.origin, 3, 'origin')) : [0, 1, 0],
        count: emitCount,
        direction: a.direction ? Array.from(asFiniteVec(a.direction, 3, 'direction')) : null,
        spread: a.spread,
        speedMin: a.speedMin,
        speedMax: a.speedMax,
        lifeMin: a.lifeMin,
        lifeMax: a.lifeMax,
      });
      const steps = Math.max(1, Math.min(600, Math.round(a.steps ?? 16)));
      const dt = Math.max(0.001, Math.min(0.05, a.dt ?? (1 / 60)));
      const stepOpts = {
        gravity: a.gravity ? Array.from(asFiniteVec(a.gravity, 3, 'gravity')) : [0, -3.5, 0],
        drag: a.drag,
        turbulence: a.turbulence,
        floorY: a.floorY ?? -Infinity,
        restitution: a.restitution,
        forces: Array.isArray(a.forces) ? a.forces : [],
      };
      let activeCount = 0;
      for (let i = 0; i < steps; i++) {
        activeCount = stepParticleSystem(sys, dt, { ...stepOpts, time: i * dt });
      }
      let bounds = null;
      if (activeCount > 0) {
        let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        for (let i = 0; i < activeCount; i++) {
          const o = i * 8;
          const x = sys.packed[o], y = sys.packed[o + 1], z = sys.packed[o + 2];
          if (x < minX) minX = x; if (y < minY) minY = y; if (z < minZ) minZ = z;
          if (x > maxX) maxX = x; if (y > maxY) maxY = y; if (z > maxZ) maxZ = z;
        }
        bounds = { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] };
      }
      const limit = Math.max(0, Math.min(64, Math.round(a.sampleLimit ?? 8)));
      const sampleCount = Math.min(activeCount, limit);
      const sampleParticles = Array.from({ length: sampleCount }, (_, i) => {
        const o = i * 8;
        return {
          pos: [sys.packed[o], sys.packed[o + 1], sys.packed[o + 2]],
          size: sys.packed[o + 3],
          rgba: [sys.packed[o + 4], sys.packed[o + 5], sys.packed[o + 6], sys.packed[o + 7]],
        };
      });
      return { activeCount, steps, dt, bounds, sampleParticles };
    }

    case 'vaektor_scene_scaffold':
      return generateSceneBlueprint({
        template: a.template,
        name: a.name,
        slug: a.slug,
        worldSize: a.worldSize,
        climates: a.climates,
        rooms: a.rooms,
        expansionTarget: a.expansionTarget,
        includeMobileHud: a.includeMobileHud,
      });

    case 'vaektor_se3_mitm_search': {
      const matA = asPoseMatrix(a.libA, 'libA');
      const matB = asPoseMatrix(a.libB, 'libB');
      const target = Array.from(asFiniteVec(a.target, 7, 'target'));
      const blockSize = a.blockSize ?? 16;
      if (!Number.isInteger(blockSize) || blockSize < 1 || blockSize > 512) {
        throw new RangeError('blockSize: expected integer in [1, 512]');
      }
      const wRot = a.wRot ?? 1.0;
      const wTrans = a.wTrans ?? 0.5;
      if (typeof wRot !== 'number' || !Number.isFinite(wRot) || wRot < 0) {
        throw new RangeError('wRot: expected non-negative finite number');
      }
      if (typeof wTrans !== 'number' || !Number.isFinite(wTrans) || wTrans < 0) {
        throw new RangeError('wTrans: expected non-negative finite number');
      }
      const libA = unpackRows(matA.flat, matA.count, 7);
      const libB = unpackRows(matB.flat, matB.count, 7);
      return mitmSearchSE3(libA, libB, target, {
        blockSize,
        wRot,
        wTrans,
        cluster: Boolean(a.cluster),
        mode: a.mode ?? 'auto',
      });
    }

    case 'vaektor_exact_numerics': {
      if (a.op === 'kulisch_sum') {
        if (!Array.isArray(a.values)) throw new RangeError('values: expected array of numbers');
        const exact = kulischSum(a.values);
        let naive = 0;
        for (let i = 0; i < a.values.length; i++) naive += Number(a.values[i]);
        const absDelta = Math.abs(exact - naive);
        const rec = createComputeReceipt('kulisch_sum', { count: a.values.length, exact, naive, absDelta });
        return { op: a.op, count: a.values.length, exact, naive, absDelta, receiptSha256: rec.receiptSha256 };
      }
      if (a.op === 'kulisch_dot') {
        if (!Array.isArray(a.a) || !Array.isArray(a.b) || a.a.length !== a.b.length) {
          throw new RangeError('a, b: expected equal-length number arrays');
        }
        const exact = kulischDot(a.a, a.b);
        let naive = 0;
        for (let i = 0; i < a.a.length; i++) naive += Number(a.a[i]) * Number(a.b[i]);
        const absDelta = Math.abs(exact - naive);
        const rec = createComputeReceipt('kulisch_dot', { count: a.a.length, exact, naive, absDelta });
        return { op: a.op, count: a.a.length, exact, naive, absDelta, receiptSha256: rec.receiptSha256 };
      }
      if (a.op === 'welford_stats') {
        if (!Array.isArray(a.values) || a.values.length === 0) throw new RangeError('values: expected non-empty array');
        const stats = welfordStats(a.values);
        const rec = createComputeReceipt('welford_stats', stats);
        return { op: a.op, ...stats, receiptSha256: rec.receiptSha256 };
      }
      if (a.op === 'mahler_logdet') {
        if (!Array.isArray(a.coeffs) || a.coeffs.length === 0) throw new RangeError('coeffs: expected power-of-2 array');
        const res = mahlerCirculantLogDet(a.coeffs);
        const rec = createComputeReceipt('mahler_logdet', res);
        return { op: a.op, ...res, receiptSha256: rec.receiptSha256 };
      }
      throw new RangeError(`Unsupported op: ${String(a.op)}`);
    }

    case 'vaektor_freivalds_verify': {
      const fvOpts = { trials: a.trials ?? 2, seed: a.seed ?? 42, scaleBits: a.scaleBits ?? 0 };
      let res;
      if (a.op === 'matvec') {
        res = freivaldsVerifyMatVec(a.W, a.x, a.y, a.rows, a.cols, fvOpts);
      } else if (a.op === 'matmul') {
        res = freivaldsVerifyMatMul(a.A, a.B, a.C, a.n, fvOpts);
      } else if (a.op === 'conv1d') {
        res = freivaldsVerifyConv1D(a.x, a.w, a.y, fvOpts);
      } else if (a.op === 'linear_system') {
        res = freivaldsVerifyLinearSystem(a.A, a.x, a.b, a.n, {
          ...fvOpts,
          scaleBits: a.scaleBits ?? 20,
          tol: a.tol ?? 1e-9,
        });
      } else {
        throw new RangeError(`Unsupported op: ${String(a.op)}`);
      }
      const rec = createComputeReceipt(`freivalds_${a.op}`, res);
      return { op: a.op, ...res, receiptSha256: rec.receiptSha256 };
    }

    case 'vaektor_valuation_rbf_filter': {
      const f32 = Float32Array.from(a.values);
      const tau = a.tau;
      const mode = a.mode ?? 'ieee-order';
      const hasSigma = a.sigma !== undefined;
      const out = hasSigma
        ? valuationGaussianPrefilterF32(f32, a.sigma, tau, { mode })
        : valuationRbfPrefilterF32(f32, tau, { mode });
      let falseNegatives = 0;
      const keptIndices = a.includeIndices ? [] : undefined;
      for (let i = 0; i < f32.length; i++) {
        const val = f32[i];
        const kVal = hasSigma ? Math.exp(-(val * val) / (2 * a.sigma * a.sigma)) : Math.exp(-(val * val));
        if (out.keepMask[i] === 0 && kVal >= tau) falseNegatives++;
        if (keptIndices && out.keepMask[i] === 1) keptIndices.push(i);
      }
      const payload = {
        keptCount: out.keptCount,
        prunedCount: out.prunedCount,
        prunedPct: out.prunedPct,
        falseNegatives,
        mode: out.mode,
        uCut: out.uCut,
        eCut: out.eCut,
      };
      if (out.dCut !== undefined) payload.dCut = out.dCut;
      if (keptIndices) payload.keptIndices = keptIndices;
      return payload;
    }

    case 'vaektor_se3_mitm_benchmark': {
      const nA = a.nA ?? 128;
      const nB = a.nB ?? 128;
      const blockSize = a.blockSize ?? 16;
      const sigma = a.sigma ?? 0.02;
      const seed = a.seed ?? 101;
      const A = makeClusteredPoseLibrary(nA, blockSize, sigma, seed);
      const B = makeClusteredPoseLibrary(nB, blockSize, sigma, seed + 101);
      const ia = Math.min(nA - 1, Math.floor(nA * 0.37));
      const ib = Math.min(nB - 1, Math.floor(nB * 0.63));
      const tgt = compose(A[ia], B[ib]);
      const negTgt = [-tgt[0], -tgt[1], -tgt[2], -tgt[3], tgt[4], tgt[5], tgt[6]];

      const t0 = performance.now();
      const idx = createMitmIndex(A, B, { blockSize, cluster: a.cluster !== false });
      const res = idx.query(tgt, { mode: a.mode ?? 'auto' });
      const mitmMs = performance.now() - t0;
      const resFlip = idx.query(negTgt, { mode: a.mode ?? 'auto' });

      const t1 = performance.now();
      const bf = bruteForceMitmSE3(A, B, tgt);
      const bfMs = performance.now() - t1;

      return {
        exactMatch: res.bestA === bf.bestA && res.bestB === bf.bestB && Math.abs(res.bestDist - bf.bestDist) < 1e-12,
        antipodalMatch: resFlip.bestA === res.bestA && resFlip.bestB === res.bestB && Math.abs(resFlip.bestDist - res.bestDist) < 1e-12,
        blocksOpened: res.blocksOpened,
        blocksTotal: res.blocksTotal,
        prunedPct: res.prunedPct,
        usedFlatFallback: res.usedFlatFallback,
        entropyCert: res.entropyCert,
        mitmMs: Number(mitmMs.toFixed(3)),
        bfMs: Number(bfMs.toFixed(3)),
        speedup: Number((bfMs / Math.max(0.001, mitmMs)).toFixed(2)),
      };
    }

    case 'vaektor_img_to_scene': {
      const ALLOWED_KEYS = new Set([
        'imagePath', 'imageBase64', 'backImagePath', 'backImageBase64',
        'glbPath', 'glbBase64', 'forceAutoSkin', 'includeAnimations',
        'preset', 'mode', 'skeletonType', 'resolution',
        'depthScale', 'thickness', 'normalStrength', 'roughness', 'metallic',
        'segmentBackground', 'bgThreshold', 'invertDepth', 'layers', 'slices', 'name',
        'includeCode', 'includeThreeJs', 'includeHtml', 'includeObj', 'includeUnity', 'includeGodot', 'includeRaySynapse', 'raySynapseLook', 'includeGlbBase64',
        'useXl', 'pareto', 'includeParetoFrontier',
      ]);
      for (const k of Object.keys(a)) {
        if (!ALLOWED_KEYS.has(k)) throw new Error(`Unknown argument "${k}"`);
      }

      const checkStr = (k) => {
        if (a[k] === undefined) return undefined;
        if (typeof a[k] !== 'string' || !a[k].trim()) throw new Error(`${k} must be a non-empty string`);
        return a[k].trim();
      };
      const checkBool = (k, def) => {
        if (a[k] === undefined) return def;
        if (typeof a[k] !== 'boolean') throw new Error(`${k} must be a boolean`);
        return a[k];
      };
      const checkNum = (k, min, max, def, isInt = false) => {
        if (a[k] === undefined) return def;
        if (typeof a[k] !== 'number' || !Number.isFinite(a[k])) throw new Error(`${k} must be a finite number`);
        if (isInt && !Number.isInteger(a[k])) throw new Error(`${k} must be an integer`);
        if (a[k] < min || a[k] > max) throw new RangeError(`${k} must be between ${min} and ${max}`);
        return a[k];
      };
      const checkEnum = (k, allowed) => {
        if (a[k] === undefined) return undefined;
        if (typeof a[k] !== 'string' || !allowed.includes(a[k])) {
          throw new Error(`${k} must be one of: ${allowed.join(', ')}`);
        }
        return a[k];
      };

      const imagePath = checkStr('imagePath');
      const imageBase64 = checkStr('imageBase64');
      const backImagePath = checkStr('backImagePath');
      const backImageBase64 = checkStr('backImageBase64');
      const glbPath = checkStr('glbPath');
      const glbBase64 = checkStr('glbBase64');
      const forceAutoSkin = checkBool('forceAutoSkin', false);
      const includeAnimations = checkBool('includeAnimations', true);
      const preset = checkEnum('preset', ALL_MCP_PRESETS);
      const modeArg = checkEnum('mode', IMG_TO_VAEKTOR_MODES);
      const explicitSkeleton = a.skeletonType !== undefined;
      const skeletonTypeArg = checkEnum('skeletonType', ['auto', ...SKELETON_TYPES]) ?? 'auto';
      const paretoArg = checkEnum('pareto', ['lightweight', 'knee', 'high-fidelity']);
      const nameArg = checkStr('name');

      if (imagePath && imageBase64) {
        throw new Error('Provide either imagePath or imageBase64, not both');
      }
      if (backImagePath && backImageBase64) {
        throw new Error('Provide either backImagePath or backImageBase64, not both');
      }
      if (glbPath && glbBase64) {
        throw new Error('Provide either glbPath or glbBase64, not both');
      }
      if ((glbPath || glbBase64) && (imagePath || imageBase64 || backImagePath || backImageBase64 || preset)) {
        throw new Error('GLB inputs (glbPath/glbBase64) are mutually exclusive with image inputs and preset');
      }

      const resolution = checkNum('resolution', 12, 160, 64, true);
      const depthScale = checkNum('depthScale', 0.02, 2.0, 0.42);
      const thickness = checkNum('thickness', 0.01, 1.0, 0.08);
      const normalStrength = checkNum('normalStrength', 0, 8, 2.4);
      const roughness = checkNum('roughness', 0.05, 0.99, 0.48);
      const metallic = checkNum('metallic', 0, 1, 0.16);
      const bgThreshold = checkNum('bgThreshold', 4, 180, 34);
      const layers = checkNum('layers', 2, 8, 4, true);
      const slices = checkNum('slices', 4, 48, 16, true);
      const segmentBackgroundOpt = a.segmentBackground === undefined ? undefined : checkBool('segmentBackground', true);
      const invertDepth = checkBool('invertDepth', false);
      const includeCode = checkBool('includeCode', true);
      const includeThreeJs = checkBool('includeThreeJs', false);
      const includeHtml = checkBool('includeHtml', false);
      const includeObj = checkBool('includeObj', false);
      const includeUnity = checkBool('includeUnity', false);
      const includeGodot = checkBool('includeGodot', false);
      const includeRaySynapse = checkBool('includeRaySynapse', false);
      const raySynapseLook = typeof a.raySynapseLook === 'string' ? a.raySynapseLook : 'golden';
      const includeGlbBase64 = checkBool('includeGlbBase64', false);
      const useXl = checkBool('useXl', false);
      const includeParetoFrontier = checkBool('includeParetoFrontier', false);

      const xlAccelerator = useXl ? await getMcpHoloStackXl() : null;
      const MAX_GLB_BYTES = 10 * 1024 * 1024;

      let sourceLabel;
      let asset;
      let paretoOut = null;
      let backImage = null;

      if (glbPath || glbBase64) {
        let glbBytes;
        let fallbackName = 'GLB Rig Asset';
        if (glbPath) {
          const stat = await fs.stat(glbPath);
          if (stat.size > MAX_GLB_BYTES) {
            throw new RangeError(`GLB file exceeds 10 MiB limit (${stat.size} bytes)`);
          }
          const buf = await fs.readFile(glbPath);
          if (buf.byteLength > MAX_GLB_BYTES) {
            throw new RangeError(`GLB file exceeds 10 MiB limit (${buf.byteLength} bytes)`);
          }
          glbBytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
          sourceLabel = glbPath;
          fallbackName = glbPath.split(/[/\\]/).pop()?.replace(/\.glb$/i, '') || fallbackName;
        } else {
          const b64Clean = glbBase64.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
          if (!b64Clean || b64Clean.length > Math.ceil(MAX_GLB_BYTES * 4 / 3) + 16) {
            throw new RangeError('GLB base64 payload is empty or exceeds 10 MiB limit');
          }
          const buf = Buffer.from(b64Clean, 'base64');
          if (!buf.byteLength || buf.byteLength > MAX_GLB_BYTES) {
            throw new RangeError(`Decoded GLB exceeds 10 MiB limit (${buf.byteLength} bytes)`);
          }
          glbBytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
          sourceLabel = 'glb-base64';
        }
        asset = adaptModelToVaektorRig(glbBytes, {
          name: nameArg || fallbackName,
          forceAutoSkin,
          xlAccelerator,
        });
      } else {
        let img;
        let resolvedSkeletonType = skeletonTypeArg;
        if (imagePath) {
          img = await loadImageFileRGBA(imagePath);
          sourceLabel = imagePath;
        } else if (imageBase64) {
          img = await decodeBase64ImageRGBA(imageBase64);
          sourceLabel = 'base64';
        } else if (preset && RIGMESH_ASSET_PRESETS[preset]) {
          const def = RIGMESH_ASSET_PRESETS[preset];
          const frontPath = fileURLToPath(new URL(def.front, REPO_ROOT_URL));
          img = await loadImageFileRGBA(frontPath);
          img.name = def.name;
          img.suggestedMode = def.suggestedMode;
          img.defaultSegmentBackground = true;
          if (!backImagePath && !backImageBase64 && def.back) {
            const backPath = fileURLToPath(new URL(def.back, REPO_ROOT_URL));
            backImage = await loadImageFileRGBA(backPath);
          }
          if (!explicitSkeleton) resolvedSkeletonType = def.skeletonType;
          sourceLabel = `preset:${preset}`;
        } else {
          const presetId = preset ?? 'neon-crest';
          img = createPresetImage(presetId, Math.max(96, resolution));
          sourceLabel = `preset:${presetId}`;
        }

        if (backImagePath) {
          backImage = await loadImageFileRGBA(backImagePath);
        } else if (backImageBase64) {
          backImage = await decodeBase64ImageRGBA(backImageBase64);
        }

        const baseOpts = {
          name: nameArg ?? img.name ?? 'ImgToVÆKTOR Asset',
          depthScale,
          thickness,
          normalStrength,
          roughness,
          metallic,
          segmentBackground: segmentBackgroundOpt ?? (img.defaultSegmentBackground !== false),
          bgThreshold,
          invertDepth,
          layers,
          slices,
          skeletonType: resolvedSkeletonType,
          xlAccelerator,
          ...(backImage ? { backImage } : {}),
        };

        if (paretoArg !== undefined) {
          const pRes = selectParetoOptimal(img, paretoArg, baseOpts);
          asset = pRes.asset;
          paretoOut = {
            profile: pRes.profile,
            chosen: pRes.chosen,
            frontierCount: pRes.frontier.length,
            dominatedCount: pRes.dominated.length,
            evaluatedCount: pRes.evaluatedCount,
            elapsedMs: pRes.elapsedMs,
            picks: pRes.picks,
            frontier: pRes.frontier,
          };
        } else {
          const mode = modeArg ?? (backImage ? 'articulated' : (img.suggestedMode ?? 'relief'));
          asset = imgToVaektor(img, { ...baseOpts, mode, resolution });
          if (includeParetoFrontier) {
            const pRes = computeParetoFrontier(img, baseOpts);
            paretoOut = {
              profile: null,
              chosen: null,
              frontierCount: pRes.frontier.length,
              dominatedCount: pRes.dominated.length,
              evaluatedCount: pRes.evaluatedCount,
              elapsedMs: pRes.elapsedMs,
              picks: pRes.picks,
              frontier: pRes.frontier,
            };
          }
        }
      }

      const out = {
        name: asset.name,
        mode: asset.mode,
        source: sourceLabel,
        width: asset.width,
        height: asset.height,
        vertices: asset.stats.vertices,
        triangles: asset.stats.triangles,
        bytes: asset.stats.bytes ?? 0,
        foregroundRatio: Number((asset.analysis?.foregroundRatio ?? 1).toFixed(4)),
        palette: asset.analysis?.palette ?? [],
        bounds: asset.bounds,
        turntablePoses: asset.turntablePoses,
      };
      if (asset.mesh?.rigMeta || asset.rig) {
        const rm = asset.mesh?.rigMeta || {};
        out.rigMeta = {
          ...(rm.skeletonType || asset.rig?.skeletonType ? { skeletonType: String(rm.skeletonType ?? asset.rig?.skeletonType) } : {}),
          boneCount: Number(rm.boneCount ?? asset.rig?.skeleton?.count ?? 0) | 0,
          submeshCount: Number(rm.submeshCount ?? 1) | 0,
          jointCapCount: Number(rm.jointCapCount ?? 0) | 0,
          hasBackView: Boolean(rm.hasBackView ?? Boolean(backImage)),
          preservedSourceSkin: Boolean(rm.preservedSourceSkin ?? false),
          technique: String(rm.technique ?? (asset.mode === 'articulated' ? 'rigmesh-3d' : asset.mode)),
        };
      }
      if (paretoOut) out.pareto = paretoOut;
      if (useXl) out.xlSimd = Boolean(xlAccelerator);
      if (includeCode) out.esmCode = exportAsset(asset, 'esm');
      if (includeThreeJs) out.threeJsCode = exportAsset(asset, 'three-js');
      if (includeHtml) out.html = exportAsset(asset, 'html');
      if (includeObj) out.obj = exportAsset(asset, 'obj');
      if (includeUnity) out.unityCode = exportAsset(asset, 'unity');
      if (includeGodot) out.godotCode = exportAsset(asset, 'godot');
      if (includeRaySynapse) out.raySynapseCode = exportAsset(asset, 'raysynapse', { look: raySynapseLook });
      if (includeGlbBase64) {
        const glb = exportAsset(asset, 'glb', {
          name: asset.name,
          metallic: asset.options?.metallic ?? metallic,
          roughness: asset.options?.roughness ?? roughness,
          includeAnimations,
        });
        out.glbBase64 = Buffer.from(glb.buffer, glb.byteOffset, glb.byteLength).toString('base64');
        out.glbBytes = glb.byteLength;
      }
      return out;
    }

    case 'vaektor_receipt_verify': {
      const action = a.action === undefined ? 'verify' : String(a.action);
      if (action === 'sign') {
        if (!a.payload || typeof a.payload !== 'object' || Array.isArray(a.payload)) {
          throw new Error('vaektor_receipt_verify action="sign" requires a payload object');
        }
        if (typeof a.seedHex !== 'string' || !/^[0-9a-fA-F]{64}$/.test(a.seedHex)) {
          throw new Error('vaektor_receipt_verify action="sign" requires a 64-hex-char seedHex');
        }
        const schema = a.schema || VAEKTOR_SE3_SCHEMA;
        const receipt = signSe3Receipt(a.payload, a.seedHex, { schema });
        const check = verifySe3Receipt(receipt);
        return {
          action: 'sign',
          valid: check.valid,
          schema: check.schema,
          digestValid: check.digestValid,
          signatureValid: check.signatureValid,
          reason: check.reason,
          computedSha256: check.computedSha256,
          receipt,
        };
      }
      if (action !== 'verify') {
        throw new Error(`Invalid action "${action}"; expected "verify" or "sign"`);
      }
      if (a.receipt === undefined) {
        throw new Error('vaektor_receipt_verify action="verify" requires receipt (object or JSON string)');
      }
      const res = verifySe3Receipt(a.receipt);
      return {
        action: 'verify',
        valid: res.valid,
        schema: res.schema,
        digestValid: res.digestValid,
        signatureValid: res.signatureValid,
        reason: res.reason,
        computedSha256: res.computedSha256,
      };
    }

    case 'vaektor_frustum_cull': {
      if (!Array.isArray(a.viewProj) || a.viewProj.length !== 16) {
        throw new RangeError('viewProj must be an array of exactly 16 numbers');
      }
      const vp = asFiniteVec(a.viewProj, 16, 'viewProj');
      if (!Array.isArray(a.aabbs)) {
        throw new TypeError('aabbs must be an array of { min: [x,y,z], max: [x,y,z] }');
      }
      const leafSize = a.leafSize === undefined ? 4 : Math.max(1, Math.min(64, Math.floor(Number(a.leafSize))));
      const bvh = buildQuantizedBVH(a.aabbs, { leafSize });
      let res;
      if (Array.isArray(a.occluders) && a.occluders.length > 0) {
        const hw = Array.isArray(a.hiZSize) && a.hiZSize.length === 2 ? a.hiZSize : [64, 32];
        const hiZ = createHiZPyramid(hw[0], hw[1]);
        rasterizeOccludersToHiZ(hiZ, a.occluders, vp);
        res = cullBVHFrustumAndHiZ(bvh, vp, hiZ);
      } else {
        const fc = cullBVHFrustum(bvh, vp);
        res = { ...fc, frustumCulledNodes: fc.culledNodes, occlusionCulledNodes: 0 };
      }
      const visibleIndices = Array.from(res.visibleIndices);
      return {
        visibleIndices,
        visibleCount: visibleIndices.length,
        culledItems: res.totalItems - visibleIndices.length,
        totalItems: res.totalItems,
        nodeCount: bvh.nodeCount,
        testedNodes: res.testedNodes,
        culledNodes: res.culledNodes,
        frustumCulledNodes: res.frustumCulledNodes,
        occlusionCulledNodes: res.occlusionCulledNodes,
      };
    }

    case 'vaektor_megascans_inspect': {
      const zipBytes = typeof a.zipBase64 === 'string' && a.zipBase64.length > 0
        ? new Uint8Array(Buffer.from(a.zipBase64, 'base64'))
        : undefined;
      const glbBytes = typeof a.glbBase64 === 'string' && a.glbBase64.length > 0
        ? new Uint8Array(Buffer.from(a.glbBase64, 'base64'))
        : undefined;
      return await inspectFabMegascansBundle({
        files: Array.isArray(a.files) ? a.files : undefined,
        metadataJson: typeof a.metadataJson === 'string' ? a.metadataJson : undefined,
        zipBytes,
        glbBytes,
        lod: typeof a.lod === 'string' ? a.lod : undefined,
      });
    }

    case 'vaektor_visual_oracle': {
      const action = a.action === 'grounding' ? 'grounding' : 'presets';
      if (action === 'grounding') {
        const g = auditSceneGrounding(Array.isArray(a.items) ? a.items : [], Number(a.groundY ?? 0), {
          maxFloatGap: a.maxFloatGap ?? 0.08,
        });
        return { action, lookPresetIds: [...LOOK_PRESET_IDS], presets: {}, grounding: g, ok: g.pass };
      }
      if (typeof a.look === 'string' && a.look.length > 0) {
        const key = a.look.toLowerCase();
        if (!Object.prototype.hasOwnProperty.call(LOOK_PRESETS, key)) {
          throw new RangeError(`Unknown look preset "${a.look}". Valid: ${LOOK_PRESET_IDS.join(', ')}`);
        }
        return { action, lookPresetIds: [...LOOK_PRESET_IDS], presets: { [key]: LOOK_PRESETS[key] }, grounding: null, ok: true };
      }
      return { action, lookPresetIds: [...LOOK_PRESET_IDS], presets: { ...LOOK_PRESETS }, grounding: null, ok: true };
    }

    case 'vaektor_meshlet_build': {
      const shape = typeof a.shape === 'string' ? a.shape : 'sphere';
      const maxTris = Math.max(4, Math.min(256, Math.floor(Number(a.maxTris ?? 32))));
      const radius = Number(a.radius ?? 1.5);
      let mesh;
      if (shape === 'torus') mesh = buildTorus(radius, radius * 0.25, 32, 16);
      else if (shape === 'box') mesh = buildBoxMesh(radius * 2, radius * 2, radius * 2);
      else if (shape === 'grid') mesh = buildGrid(radius * 4, radius * 4, 16, 16);
      else mesh = buildUVSphere(radius, 24, 16);
      const set = buildMeshletClusters(mesh, { maxTris });
      let culling = null;
      if (Array.isArray(a.viewProj) && a.viewProj.length === 16) {
        const vp = asFiniteVec(a.viewProj, 16, 'viewProj');
        const camP = Array.isArray(a.camPos) && a.camPos.length === 3 ? a.camPos : [0, 0, radius * 4];
        const c = cullMeshletClusters(set, vp, camP, null, { backfaceCull: true });
        culling = {
          visibleCount: c.visibleCount,
          visibleTris: c.visibleTris,
          frustumCulled: c.frustumCulled,
          coneCulled: c.coneCulled,
          hiZCulled: c.hiZCulled,
          cullPct: Number(c.cullPct.toFixed(2)),
        };
      }
      return {
        shape,
        clusterCount: set.clusterCount,
        totalTris: set.totalTris,
        maxTris: set.maxTris,
        wgslShader: 'docs/vaektor-webgpu-meshlets.wgsl',
        culling,
      };
    }

    case 'vaektor_craft_audit': {
      if (typeof a.html !== 'string') {
        throw new RangeError('html must be a string');
      }
      const opts = a.opts && typeof a.opts === 'object' ? a.opts : {};
      return auditCraftHtml(a.html, opts);
    }

    case 'vaektor_foley_recipe': {
      const presetIds = Object.keys(FOLEY_PRESETS);
      if (a.presetId === undefined || a.presetId === null || a.presetId === '') {
        return {
          count: presetIds.length,
          presetIds,
          presets: { ...FOLEY_PRESETS },
          recipe: null,
        };
      }
      if (typeof a.presetId !== 'string' || !Object.prototype.hasOwnProperty.call(FOLEY_PRESETS, a.presetId)) {
        throw new RangeError(`Unknown foley presetId "${String(a.presetId)}". Valid IDs: ${presetIds.join(', ')}`);
      }
      return {
        count: presetIds.length,
        presetIds,
        recipe: buildFoleyGraphSpec(a.presetId),
      };
    }

    case 'vaektor_craft_tokens': {
      const paletteIds = Object.keys(CRAFT_PALETTES);
      const paletteId = a.palette ?? 'museum-paper';
      if (typeof paletteId !== 'string' || !Object.prototype.hasOwnProperty.call(CRAFT_PALETTES, paletteId)) {
        throw new RangeError(`Unknown palette "${String(paletteId)}". Valid IDs: ${paletteIds.join(', ')}`);
      }
      const tokens = CRAFT_PALETTES[paletteId];
      const scope = typeof a.scope === 'string' && a.scope.trim() ? a.scope.trim() : ':root';
      const includeReset = a.includeReset !== false;
      const includeFoil = a.includeFoil !== false;
      const grainKind = a.grainKind ?? (tokens.mode === 'light' ? 'paper' : 'film');
      const grainSize = Math.max(32, Math.min(512, Math.floor(Number(a.grainSize ?? 180))));
      return {
        paletteId,
        paletteIds,
        tokens,
        css: buildCraftCSS({ palette: paletteId, scope, includeReset, includeFoil }),
        grainDataURI: buildGrainDataURI(grainKind, tokens.grainOpacity, grainSize),
      };
    }

    case 'vaektor_sim_kernel_step': {
      const op = a.op;
      const steps = Math.max(0, Math.min(32, Math.floor(Number(a.steps ?? 4))));
      const seed = Number.isFinite(Number(a.seed)) ? Math.floor(Number(a.seed)) : 42;
      const r4 = (v) => Number(Number(v).toFixed(4));
      switch (op) {
        case 'boids': {
          const count = Math.max(1, Math.min(512, Math.floor(Number(a.count ?? 64))));
          const b = createBoidsState(count, { width: 10, height: 6, depth: 10, seed });
          for (let s = 0; s < steps; s++) stepBoids(b, 0.016);
          let meanSpeed = 0;
          for (let i = 0; i < b.count; i++) meanSpeed += Math.hypot(b.vx[i], b.vy[i], b.vz[i]);
          meanSpeed /= b.count;
          const previewCount = Math.min(4, b.count);
          const preview = Array.from({ length: previewCount }, (_, i) => [r4(b.px[i]), r4(b.py[i]), r4(b.pz[i])]);
          return {
            op,
            steps,
            stats: { count: b.count, numCells: b.numCells, meanSpeed: r4(meanSpeed), uint32Indexed: b.cellCounts instanceof Uint32Array },
            preview,
          };
        }
        case 'wave': {
          const w = Math.max(4, Math.min(64, Math.floor(Number(a.width ?? 24))));
          const h = Math.max(4, Math.min(64, Math.floor(Number(a.height ?? 24))));
          const field = createWaveField(w, h);
          splatWaveImpulse(field, 0.5, 0.5, 0.14, 0.8);
          for (let s = 0; s < steps; s++) stepWaveField(field, 0.016);
          let maxAbs = 0;
          let energy = 0;
          for (let i = 0; i < field.curr.length; i++) {
            const v = field.curr[i];
            if (Math.abs(v) > maxAbs) maxAbs = Math.abs(v);
            energy += v * v;
          }
          const mid = ((h >> 1) * w) + (w >> 1);
          const sliceStart = Math.max(0, mid - 4);
          const preview = Array.from(field.curr.subarray(sliceStart, Math.min(field.curr.length, sliceStart + 8)), r4);
          return {
            op,
            steps,
            stats: { width: w, height: h, maxAbs: r4(maxAbs), energy: r4(energy), time: r4(field.time) },
            preview,
          };
        }
        case 'gray-scott': {
          const w = Math.max(8, Math.min(64, Math.floor(Number(a.width ?? 24))));
          const h = Math.max(8, Math.min(64, Math.floor(Number(a.height ?? 24))));
          const preset = typeof a.preset === 'string' && Object.prototype.hasOwnProperty.call(GRAY_SCOTT_PRESETS, a.preset) ? a.preset : 'coral';
          const gs = createGrayScottState(w, h, preset, seed);
          stepGrayScott(gs, steps);
          let uMean = 0;
          let vMean = 0;
          let vMax = 0;
          for (let i = 0; i < gs.v.length; i++) {
            uMean += gs.u[i];
            vMean += gs.v[i];
            if (gs.v[i] > vMax) vMax = gs.v[i];
          }
          const total = gs.v.length;
          const mid = ((h >> 1) * w) + (w >> 1);
          const sliceStart = Math.max(0, mid - 4);
          const preview = Array.from(gs.v.subarray(sliceStart, Math.min(total, sliceStart + 8)), r4);
          return {
            op,
            steps: gs.stepCount,
            stats: { width: w, height: h, preset: gs.preset, uMean: r4(uMean / total), vMean: r4(vMean / total), vMax: r4(vMax) },
            preview,
          };
        }
        case 'chladni': {
          const count = Math.max(1, Math.min(512, Math.floor(Number(a.count ?? 64))));
          const mode = a.mode === 'circular' ? 'circular' : 'square';
          const nMode = Number.isFinite(Number(a.n)) ? Number(a.n) : 3;
          const mMode = Number.isFinite(Number(a.m)) ? Number(a.m) : 5;
          const grains = createChladniGrains(count, seed);
          for (let s = 0; s < steps; s++) stepChladniGrains(grains, 0.016, { n: nMode, m: mMode, mode });
          let meanAbsField = 0;
          for (let i = 0; i < grains.count; i++) {
            meanAbsField += Math.abs(chladniField(grains.px[i], grains.py[i], nMode, mMode, mode));
          }
          const previewCount = Math.min(4, grains.count);
          const preview = Array.from({ length: previewCount }, (_, i) => [r4(grains.px[i]), r4(grains.py[i])]);
          return {
            op,
            steps,
            stats: { count: grains.count, mode, n: nMode, m: mMode, meanAbsField: r4(meanAbsField / grains.count) },
            preview,
          };
        }
        case 'lbm': {
          const w = Math.max(8, Math.min(64, Math.floor(Number(a.width ?? 24))));
          const h = Math.max(8, Math.min(32, Math.floor(Number(a.height ?? 12))));
          const lbm = createLBM2D(w, h, { omega: 1.65, inflow: 0.08, smagorinsky: 0.12 });
          stepLBM2D(lbm, steps);
          let maxSpeed = 0;
          let meanRho = 0;
          for (let i = 0; i < lbm.speed.length; i++) {
            if (lbm.speed[i] > maxSpeed) maxSpeed = lbm.speed[i];
            meanRho += lbm.rho[i];
          }
          const preview = Array.from(lbm.speed.subarray(w * (h >> 1), w * (h >> 1) + Math.min(8, w)), r4);
          return {
            op,
            steps: lbm.stepCount,
            stats: { width: w, height: h, maxSpeed: r4(maxSpeed), meanRho: r4(meanRho / lbm.rho.length) },
            preview,
          };
        }
        case 'dijkstra': {
          const w = Math.max(4, Math.min(32, Math.floor(Number(a.width ?? 5))));
          const h = Math.max(4, Math.min(32, Math.floor(Number(a.height ?? 5))));
          const costs = new Float32Array(w * h);
          costs.fill(1);
          // Simple deterministic central barrier with opening on right edge
          const midY = h >> 1;
          for (let x = 0; x < w - 1; x++) costs[midY * w + x] = 0;
          const res = dijkstraGrid(costs, w, h, 0, w * h - 1);
          return {
            op,
            steps: 1,
            stats: { width: w, height: h, cost: res.cost, visited: res.visited, pathLen: res.path.length },
            preview: Array.from(res.path.subarray(0, 16)),
          };
        }
        case 'log-zoom': {
          const ls = Number.isFinite(Number(a.logScale)) ? Number(a.logScale) : -9;
          const scale = Math.pow(10, Math.max(-15, Math.min(21, ls)));
          const pts = [[scale, 0], [scale * 1.5, scale * 0.5], [scale * 10, 0]];
          const res = evalLogSpaceZoom(ls, [scale * 0.5, 0], pts);
          return {
            op,
            steps: 1,
            stats: { logScale: ls, exponent: res.exponent, label: res.label, scaleMeters: res.scaleMeters },
            preview: res.projected.map((p) => ({ x: r4(p.x), y: r4(p.y), visible: p.visible })),
          };
        }
        default:
          throw new RangeError(`Unsupported sim kernel op "${String(op)}"`);
      }
    }

    case 'vaektor_bake_craft_texture': {
      const kind = a.kind ?? 'pebbles-dome';
      if (typeof kind !== 'string' || !PBR_TEXTURE_KINDS.includes(kind)) {
        throw new RangeError(`Unknown texture kind "${String(kind)}". Valid kinds: ${PBR_TEXTURE_KINDS.join(', ')}`);
      }
      const rawSize = Math.floor(Number(a.size ?? 32));
      const size = Math.max(8, Math.min(128, Number.isFinite(rawSize) ? rawSize : 32));
      const seed = Number.isFinite(Number(a.seed)) ? Math.floor(Number(a.seed)) : 42;
      const tex = generatePBRTextureSet(kind, size, seed);
      const pxCount = tex.width * tex.height;
      let sumR = 0, sumG = 0, sumB = 0, sumAO = 0, sumRough = 0, sumMetal = 0;
      for (let i = 0; i < pxCount; i++) {
        const o = i * 4;
        sumR += tex.albedo[o];
        sumG += tex.albedo[o + 1];
        sumB += tex.albedo[o + 2];
        sumAO += tex.orm[o];
        sumRough += tex.orm[o + 1];
        sumMetal += tex.orm[o + 2];
      }
      const inv = 1 / (pxCount * 255);
      const r4 = (v) => Number(v.toFixed(4));
      return {
        kind,
        size: tex.width,
        stats: {
          albedoMean: [r4(sumR * inv), r4(sumG * inv), r4(sumB * inv)],
          roughMean: r4(sumRough * inv),
          metalMean: r4(sumMetal * inv),
          aoMean: r4(sumAO * inv),
        },
        sampleBytes: {
          albedo: Array.from(tex.albedo.subarray(0, 16)),
          normal: Array.from(tex.normal.subarray(0, 16)),
          orm: Array.from(tex.orm.subarray(0, 16)),
        },
      };
    }

    case 'vaektor_se3_ekf_step': {
      const ekfOpts = {};
      if (a.initialPose !== undefined) ekfOpts.initialPose = asFiniteVec(a.initialPose, 7, 'initialPose');
      if (a.initialVar !== undefined) ekfOpts.initialVar = a.initialVar;
      if (a.processNoise !== undefined) ekfOpts.processNoise = a.processNoise;
      if (a.measNoise !== undefined) ekfOpts.measNoise = a.measNoise;
      if (a.gateThreshold !== undefined) ekfOpts.gateThreshold = a.gateThreshold;
      const ekf = createSE3EKF(ekfOpts);
      let predicted = null;
      if (a.twist !== undefined || a.dt !== undefined) {
        const twist = a.twist !== undefined ? asFiniteVec(a.twist, 6, 'twist') : [0, 0, 0, 0, 0, 0];
        const dt = Math.max(1e-6, Math.min(10, Number(a.dt ?? 0.05)));
        const p = ekf.predict(twist, dt);
        predicted = {
          pose: Array.from(p.pose),
          accepted: p.accepted,
          rejected: p.rejected,
        };
      }
      let updated = null;
      if (a.measurement !== undefined) {
        const meas = asFiniteVec(a.measurement, 7, 'measurement');
        const u = ekf.update(meas);
        updated = {
          accepted: Boolean(u.accepted),
          mahalanobis2: u.mahalanobis2,
          innovation: Array.from(u.innovation),
        };
      }
      const st = ekf.state();
      return {
        predicted,
        updated,
        state: {
          pose: Array.from(st.pose),
          covariance: Array.from(st.covariance),
          accepted: st.accepted,
          rejected: st.rejected,
        },
      };
    }

    case 'vaektor_se3_fuzz_cert': {
      const rawTrials = Math.floor(Number(a.trials ?? 64));
      const trials = Math.max(1, Math.min(1000, Number.isFinite(rawTrials) ? rawTrials : 64));
      const seed = Number.isFinite(Number(a.seed)) ? Math.floor(Number(a.seed)) : 42;
      const tol = Number.isFinite(Number(a.tol)) && Number(a.tol) > 0 ? Number(a.tol) : 1e-8;
      return runSe3FuzzSuite({ trials, seed, tol });
    }

    case 'vaektor_se3_control': {
      const op = a.op;
      const idPose = [1, 0, 0, 0, 0, 0, 0];
      switch (op) {
        case 'adjoint': {
          const pose = a.pose !== undefined ? asFiniteVec(a.pose, 7, 'pose') : idPose;
          return { op, matrix: Array.from(adjointSE3(pose)) };
        }
        case 'lie_bracket': {
          const xi1 = a.xi1 !== undefined ? asFiniteVec(a.xi1, 6, 'xi1') : [0.2, 0, 0, 0, 0.3, 0];
          const xi2 = a.xi2 !== undefined ? asFiniteVec(a.xi2, 6, 'xi2') : [0, 0.1, 0, 0.2, 0, 0];
          return { op, bracket: Array.from(lieBracketSE3(xi1, xi2)) };
        }
        case 'pd': {
          const cur = a.currentPose !== undefined ? asFiniteVec(a.currentPose, 7, 'currentPose') : idPose;
          const tgt = a.targetPose !== undefined ? asFiniteVec(a.targetPose, 7, 'targetPose') : [1, 0, 0, 0, 1, 0, 0];
          const curTw = a.currentTwist !== undefined ? asFiniteVec(a.currentTwist, 6, 'currentTwist') : [0, 0, 0, 0, 0, 0];
          const tgtTw = a.targetTwist !== undefined ? asFiniteVec(a.targetTwist, 6, 'targetTwist') : [0, 0, 0, 0, 0, 0];
          const opts = {};
          if (a.kp !== undefined) opts.kp = a.kp;
          if (a.kd !== undefined) opts.kd = a.kd;
          if (a.dt !== undefined) opts.dt = a.dt;
          const res = se3PDController(cur, tgt, curTw, tgtTw, opts);
          return {
            op,
            errorTwist: Array.from(res.errorTwist),
            wrench: Array.from(res.wrench),
            nextTwist: Array.from(res.nextTwist),
          };
        }
        case 'min_jerk': {
          const pA = a.poseA !== undefined ? asFiniteVec(a.poseA, 7, 'poseA') : idPose;
          const pB = a.poseB !== undefined ? asFiniteVec(a.poseB, 7, 'poseB') : [1, 0, 0, 0, 2, 1, 0];
          const u = Number.isFinite(Number(a.u)) ? Number(a.u) : 0.5;
          const duration = Number.isFinite(Number(a.duration)) && Number(a.duration) > 0 ? Number(a.duration) : 1;
          const res = minimumJerkSE3(pA, pB, u, duration);
          return {
            op,
            u,
            duration,
            pose: Array.from(res.pose),
            twist: Array.from(res.twist),
            accel: Array.from(res.accel),
          };
        }
        case 'fabrik': {
          const pts = Array.isArray(a.points) && a.points.length >= 2
            ? a.points.map((p, i) => Array.from(asFiniteVec(p, 3, `points[${i}]`)))
            : [[0, 0, 0], [1, 0, 0], [2, 0, 0]];
          const lens = Array.isArray(a.lengths) && a.lengths.length === pts.length - 1
            ? a.lengths
            : pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1], p[2] - pts[i][2]));
          const tgt = a.target !== undefined ? Array.from(asFiniteVec(a.target, 3, 'target')) : [1.2, 0.8, 0];
          const res = solveFABRIK(pts, lens, tgt, {
            iterations: a.iterations ?? 16,
            tolerance: a.tolerance ?? 1e-5,
            pole: a.pole !== undefined ? Array.from(asFiniteVec(a.pole, 3, 'pole')) : null,
          });
          return {
            op,
            points: res.points.map((p) => Array.from(p)),
            error: res.error,
            iterations: res.iterations,
            converged: res.converged,
          };
        }
        case 'bch': {
          const xi1 = a.xi1 !== undefined ? asFiniteVec(a.xi1, 6, 'xi1') : [0.1, 0, 0, 0, 0.2, 0];
          const xi2 = a.xi2 !== undefined ? asFiniteVec(a.xi2, 6, 'xi2') : [0, 0.1, 0, 0.15, 0, 0];
          const ord = typeof a.order === 'number' ? a.order : 4;
          return { op, order: ord, twist: Array.from(bchComposeTwists(xi1, xi2, ord)) };
        }
        case 'right_jacobian': {
          const tw = a.twist !== undefined ? asFiniteVec(a.twist, 6, 'twist') : [0.1, -0.2, 0.3, 0.2, -0.1, 0.4];
          const isInv = Boolean(a.inverse);
          const mat = isInv ? se3RightJacobianInv(tw) : se3RightJacobian(tw);
          return { op, inverse: isInv, matrix: Array.from(mat) };
        }
        case 'polar': {
          const mat3 = a.mat3 !== undefined ? asFiniteVec(a.mat3, 9, 'mat3') : [1.02, -0.01, 0, 0.02, 0.99, 0, 0, 0, 1.01];
          return { op, matrix: Array.from(projectToSO3Polar(mat3)) };
        }
        case 'gimbal': {
          const pose = a.pose !== undefined ? asFiniteVec(a.pose, 7, 'pose') : [Math.SQRT1_2, 0, Math.SQRT1_2, 0, 0, 0, 0];
          const order = a.order === 'ZYX' ? 'ZYX' : 'XYZ';
          const thresholdDeg = Number.isFinite(Number(a.thresholdDeg)) ? Number(a.thresholdDeg) : 8;
          return { op, order, ...detectGimbalRisk(pose, { thresholdDeg, order }) };
        }
        default:
          throw new RangeError(`Unsupported se3_control op "${String(op)}"`);
      }
    }

    case 'vaektor_geometry_pro': {
      const op = a.op;
      const makeMesh = () => {
        const shape = a.shape || 'sphere';
        const r = Math.max(0.05, Math.min(50, Number(a.radius ?? 1.0)));
        if (shape === 'torus') return buildTorus(r, r * 0.25, 16, 12);
        if (shape === 'box') return buildBoxMesh(r, r, r);
        if (shape === 'grid') return buildGrid(r * 2, r * 2, 8, 8);
        return buildUVSphere(r, 16, 12);
      };
      switch (op) {
        case 'ray_tri': {
          const orig = a.orig !== undefined ? Array.from(asFiniteVec(a.orig, 3, 'orig')) : [0, 0, 2];
          const dir = a.dir !== undefined ? Array.from(asFiniteVec(a.dir, 3, 'dir')) : [0, 0, -1];
          const v0 = a.v0 !== undefined ? Array.from(asFiniteVec(a.v0, 3, 'v0')) : [-1, -1, 0];
          const v1 = a.v1 !== undefined ? Array.from(asFiniteVec(a.v1, 3, 'v1')) : [1, -1, 0];
          const v2 = a.v2 !== undefined ? Array.from(asFiniteVec(a.v2, 3, 'v2')) : [0, 1, 0];
          const hit = rayTriangleIntersectMT(orig, dir, v0, v1, v2);
          return { op, hit: Boolean(hit), intersection: hit ?? null };
        }
        case 'bvh_raycast': {
          const mesh = makeMesh();
          const bvh = buildMeshBVH(mesh);
          const orig = a.orig !== undefined ? Array.from(asFiniteVec(a.orig, 3, 'orig')) : [0, 0, 5];
          const dir = a.dir !== undefined ? Array.from(asFiniteVec(a.dir, 3, 'dir')) : [0, 0, -1];
          const rc = raycastMeshBVH(bvh, mesh, orig, dir);
          return {
            op,
            hit: rc.hit,
            t: Number.isFinite(rc.t) ? rc.t : null,
            triIndex: rc.triIndex,
            u: rc.u,
            v: rc.v,
            point: rc.point,
            normal: rc.normal,
            visited: rc.visited,
            depth: bvh.depth,
            triCount: bvh.triCount,
          };
        }
        case 'gjk': {
          const vA = Array.isArray(a.vertsA) && a.vertsA.length > 0
            ? a.vertsA.map((p, i) => Array.from(asFiniteVec(p, 3, `vertsA[${i}]`)))
            : [[-1, -1, -1], [1, -1, -1], [0, 1, 0], [0, 0, 1]];
          const vB = Array.isArray(a.vertsB) && a.vertsB.length > 0
            ? a.vertsB.map((p, i) => Array.from(asFiniteVec(p, 3, `vertsB[${i}]`)))
            : [[0, -1, -1], [2, -1, -1], [1, 1, 0], [1, 0, 1]];
          const g = gjkIntersect(vA, vB);
          return {
            op,
            intersecting: g.intersecting,
            iterations: g.iterations,
            closestDistance: g.closestDistance,
            simplexSize: Array.isArray(g.simplex) ? g.simplex.length : 0,
          };
        }
        case 'convex_hull': {
          const pts = Array.isArray(a.points) && a.points.length >= 4
            ? a.points.map((p, i) => Array.from(asFiniteVec(p, 3, `points[${i}]`)))
            : [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
          const h = computeConvexHull3D(pts);
          return { op, vertexCount: h.vertexCount, triCount: h.triCount, volume: h.volume };
        }
        case 'qem_simplify': {
          const mesh = makeMesh();
          const ratio = Math.max(0.05, Math.min(1.0, Number(a.targetRatio ?? 0.5)));
          const q = simplifyMeshQEM(mesh, ratio);
          return {
            op,
            targetRatio: ratio,
            origTris: q.origTris,
            outTris: q.outTris,
            maxError: q.maxError,
            vertexCount: Math.round(q.positions.length / 3),
          };
        }
        case 'volume': {
          const mesh = makeMesh();
          return { op, ...computeMeshVolumeAndCentroid(mesh) };
        }
        case 'obb': {
          const pts = Array.isArray(a.points) && a.points.length >= 3
            ? a.points.map((p, i) => Array.from(asFiniteVec(p, 3, `points[${i}]`)))
            : [[0, 0, 0], [2, 0, 0], [0, 1, 0], [0, 0, 3], [2, 1, 3]];
          return { op, ...computeOBBFromPoints(pts) };
        }
        case 'pack_shelf': {
          const rects = Array.isArray(a.rects) && a.rects.length > 0
            ? a.rects
            : [{ id: 'a', w: 64, h: 32 }, { id: 'b', w: 48, h: 48 }, { id: 'c', w: 32, h: 24 }];
          return {
            op,
            ...packRectanglesShelf(rects, {
              maxWidth: a.maxWidth ?? 256,
              padding: a.padding ?? 2,
            }),
          };
        }
        case 'uv_stretch': {
          const mesh = makeMesh();
          return { op, ...computeUVStretchMetrics(mesh) };
        }
        default:
          throw new RangeError(`Unsupported geometry_pro op "${String(op)}"`);
      }
    }

    case 'vaektor_anim_graph': {
      const op = a.op;
      const idPose = [1, 0, 0, 0, 0, 0, 0];
      switch (op) {
        case 'crossfade': {
          const pA = a.poseA !== undefined ? asFiniteVec(a.poseA, 7, 'poseA') : idPose;
          const pB = a.poseB !== undefined ? asFiniteVec(a.poseB, 7, 'poseB') : [1, 0, 0, 0, 1, 0, 0];
          const alpha = Number.isFinite(Number(a.alpha)) ? Number(a.alpha) : 0.5;
          return { op, alpha, pose: Array.from(crossFadePosesSE3(pA, pB, alpha)) };
        }
        case 'additive': {
          const base = a.basePose !== undefined ? asFiniteVec(a.basePose, 7, 'basePose') : idPose;
          const add = a.additivePose !== undefined ? asFiniteVec(a.additivePose, 7, 'additivePose') : [1, 0, 0, 0, 0, 0.2, 0];
          const ref = a.refPose !== undefined ? asFiniteVec(a.refPose, 7, 'refPose') : idPose;
          const weight = Number.isFinite(Number(a.weight)) ? Number(a.weight) : 1.0;
          return { op, weight, pose: Array.from(additivePoseBlend(base, add, ref, weight)) };
        }
        case 'blend1d': {
          const samples = Array.isArray(a.samples) && a.samples.length > 0
            ? a.samples.map((s, i) => ({ param: Number(s.param), pose: asFiniteVec(s.pose, 7, `samples[${i}].pose`) }))
            : [{ param: 0, pose: idPose }, { param: 1, pose: [1, 0, 0, 0, 2, 0, 0] }];
          const param = Number.isFinite(Number(a.param)) ? Number(a.param) : 0.5;
          return { op, param, pose: Array.from(blendSpace1D(samples, param)) };
        }
        case 'root_motion': {
          const prev = a.prevRootPose !== undefined ? asFiniteVec(a.prevRootPose, 7, 'prevRootPose') : idPose;
          const curr = a.currRootPose !== undefined ? asFiniteVec(a.currRootPose, 7, 'currRootPose') : [1, 0, 0, 0, 1, 0, 0.5];
          const rm = extractRootMotionDelta(prev, curr);
          return {
            op,
            deltaYaw: rm.deltaYaw,
            horizontalDelta: rm.horizontalDelta,
            deltaTwist: Array.from(rm.deltaTwist),
            localDeltaPose: Array.from(rm.localDeltaPose),
          };
        }
        case 'foot_lock': {
          const footPos = a.footPos !== undefined ? Array.from(asFiniteVec(a.footPos, 3, 'footPos')) : [0, 0.02, 0];
          const groundY = Number.isFinite(Number(a.groundY)) ? Number(a.groundY) : 0;
          return {
            op,
            ...solveFootLockIK(footPos, groundY, {
              ankleHeight: a.ankleHeight ?? 0.08,
              lockWeight: a.lockWeight ?? 1.0,
            }),
          };
        }
        case 'look_at': {
          const head = a.headPose !== undefined ? asFiniteVec(a.headPose, 7, 'headPose') : idPose;
          const tgt = a.targetPos !== undefined ? Array.from(asFiniteVec(a.targetPos, 3, 'targetPos')) : [1, 0.2, 4];
          const res = solveLookAtConstraint(head, tgt, {
            maxYawRad: a.maxYawRad ?? 1.2,
            maxPitchRad: a.maxPitchRad ?? 0.7,
            weight: a.weight ?? 1.0,
          });
          return { op, pose: Array.from(res) };
        }
        case 'spring_step': {
          const init = a.initialPose !== undefined ? asFiniteVec(a.initialPose, 7, 'initialPose') : idPose;
          const tgt = a.targetPose !== undefined ? asFiniteVec(a.targetPose, 7, 'targetPose') : [1, 0, 0, 0, 1, 0, 0];
          const dt = Math.max(1e-4, Math.min(0.2, Number(a.dt ?? 1 / 60)));
          const steps = Math.max(1, Math.min(120, Math.floor(Number(a.steps ?? 4))));
          let st = createSpringDamperSE3(init);
          for (let i = 0; i < steps; i++) {
            st = stepSpringDamperSE3(st, tgt, dt, {
              stiffness: a.stiffness ?? 120,
              damping: a.damping ?? 18,
            });
          }
          return { op, steps, dt, pose: Array.from(st.pose), velocity: Array.from(st.velocity) };
        }
        case 'bake_vkp1': {
          const frames = Array.isArray(a.frames) && a.frames.length > 0
            ? a.frames.map((f, i) => Array.from(asFiniteVec(f, 7, `frames[${i}]`)))
            : [idPose, [1, 0, 0, 0, 0.5, 0, 0], [1, 0, 0, 0, 1, 0, 0]];
          const baked = bakeAnimClipToVKP1(frames, {
            boneIndex: a.boneIndex ?? 0,
            fps: a.fps ?? 30,
          });
          return {
            op,
            magic: baked.magic,
            boneIndex: baked.boneIndex,
            frameCount: baked.frameCount,
            byteLength: baked.bytes.byteLength,
            base64: Buffer.from(baked.bytes.buffer, baked.bytes.byteOffset, baked.bytes.byteLength).toString('base64'),
          };
        }
        case 'compress': {
          const frames = Array.isArray(a.frames) && a.frames.length > 0
            ? a.frames.map((f, i) => Array.from(asFiniteVec(f, 7, `frames[${i}]`)))
            : [idPose, [1, 0, 0, 0, 0.25, 0, 0], [1, 0, 0, 0, 0.5, 0, 0], [1, 0, 0, 0, 0.75, 0, 0], [1, 0, 0, 0, 1, 0, 0]];
          const cmp = compressAnimClipKeyframes(frames, {
            posTol: a.posTol ?? 1e-3,
            rotTolRad: a.rotTolRad ?? 2e-3,
          });
          return {
            op,
            inputFrames: frames.length,
            keptCount: cmp.keptIndices.length,
            keptIndices: cmp.keptIndices,
            ratio: cmp.ratio,
            maxPosErr: cmp.maxPosErr,
            maxRotErr: cmp.maxRotErr,
          };
        }
        default:
          throw new RangeError(`Unsupported anim_graph op "${String(op)}"`);
      }
    }

    case 'vaektor_physics_step': {
      const op = a.op;
      const buildWorld = () => {
        const w = createRigidBodyWorld({ floorY: Number.isFinite(Number(a.floorY)) ? Number(a.floorY) : 0 });
        const defs = Array.isArray(a.bodies) && a.bodies.length > 0
          ? a.bodies
          : [
              { id: 'b0', shape: 'sphere', pos: [0, 3, 0], radius: 0.5, mass: 2 },
              { id: 'b1', shape: 'sphere', pos: [0.3, 4.5, 0], radius: 0.4, mass: 1.5 },
            ];
        for (const def of defs) addRigidBody(w, def);
        return w;
      };
      switch (op) {
        case 'rigid_step': {
          const w = buildWorld();
          const dt = Math.max(1e-4, Math.min(0.1, Number(a.dt ?? 1 / 60)));
          const steps = Math.max(0, Math.min(240, Math.floor(Number(a.steps ?? 10))));
          for (let i = 0; i < steps; i++) stepRigidBodyWorld(w, dt);
          return {
            op,
            steps,
            dt,
            bodyCount: w.bodies.length,
            bodies: w.bodies.map((b) => ({
              id: b.id,
              pos: [b.pos[0], b.pos[1], b.pos[2]],
              vel: [b.vel[0], b.vel[1], b.vel[2]],
            })),
            energy: auditPhysicsEnergy(w),
          };
        }
        case 'energy_audit': {
          const w = buildWorld();
          const dt = Math.max(1e-4, Math.min(0.1, Number(a.dt ?? 1 / 60)));
          const steps = Math.max(0, Math.min(240, Math.floor(Number(a.steps ?? 0))));
          for (let i = 0; i < steps; i++) stepRigidBodyWorld(w, dt);
          return { op, steps, bodyCount: w.bodies.length, energy: auditPhysicsEnergy(w) };
        }
        case 'ballistic_arc': {
          const origin = a.origin !== undefined ? Array.from(asFiniteVec(a.origin, 3, 'origin')) : [0, 0, 0];
          const target = a.target !== undefined ? Array.from(asFiniteVec(a.target, 3, 'target')) : [5, 0, 0];
          const speed = Math.max(0.01, Number(a.speed ?? 10));
          const arc = computeBallisticArc(origin, target, speed, {
            gravity: Number.isFinite(Number(a.gravity)) ? Number(a.gravity) : 9.81,
            highArc: Boolean(a.highArc),
          });
          return { op, ...arc };
        }
        case 'astar_nav': {
          const w = Math.max(2, Math.min(64, Math.floor(Number(a.width ?? 4))));
          const h = Math.max(2, Math.min(64, Math.floor(Number(a.height ?? 4))));
          let walk = Array.isArray(a.walkable) && a.walkable.length === w * h ? a.walkable : null;
          if (!walk) {
            walk = new Array(w * h).fill(1);
            if (w >= 3 && h >= 3) walk[Math.floor(h / 2) * w + Math.floor(w / 2)] = 0;
          }
          const nav = buildNavMeshFromGrid(walk, w, h);
          const start = Array.isArray(a.start) && a.start.length === 2 ? a.start : [0, 0];
          const goal = Array.isArray(a.goal) && a.goal.length === 2 ? a.goal : [w - 1, h - 1];
          const res = findNavPathAStar(nav, start, goal);
          return {
            op,
            width: w,
            height: h,
            found: res.found,
            visited: res.visited,
            cost: Number.isFinite(res.cost) ? res.cost : null,
            path: res.path,
          };
        }
        case 'orca_step': {
          const agents = Array.isArray(a.agents) && a.agents.length > 0
            ? a.agents.map((ag, i) => ({
                id: ag.id ?? i,
                pos: ag.pos ? [...ag.pos] : [i * 2, 0, 0],
                vel: ag.vel ? [...ag.vel] : [i === 0 ? 1 : -1, 0, 0],
                prefVel: ag.prefVel ? [...ag.prefVel] : [i === 0 ? 1 : -1, 0, 0],
                radius: ag.radius ?? 0.4,
              }))
            : [
                { id: 0, pos: [0, 0, 0], vel: [1, 0, 0], prefVel: [1, 0, 0], radius: 0.4 },
                { id: 1, pos: [2, 0, 0], vel: [-1, 0, 0], prefVel: [-1, 0, 0], radius: 0.4 },
              ];
          const dt = Math.max(1e-4, Math.min(0.1, Number(a.dt ?? 0.1)));
          const out = stepORCAAgents(agents, dt);
          return { op, dt, agents: out };
        }
        case 'flow_field': {
          const w = Math.max(2, Math.min(64, Math.floor(Number(a.width ?? 4))));
          const h = Math.max(2, Math.min(64, Math.floor(Number(a.height ?? 4))));
          const costs = Array.isArray(a.costs) && a.costs.length === w * h ? a.costs : new Array(w * h).fill(1);
          const goal = Array.isArray(a.goal) && a.goal.length === 2 ? a.goal : [w - 1, h - 1];
          const ff = buildFlowField2D(costs, w, h, goal[0], goal[1]);
          let reachableCells = 0;
          for (let i = 0; i < ff.dist.length; i++) {
            if (Number.isFinite(ff.dist[i])) reachableCells++;
          }
          const previewLen = Math.min(8, ff.dirX.length);
          const dirPreview = Array.from({ length: previewLen }, (_, i) => [
            Number(ff.dirX[i].toFixed(4)),
            Number(ff.dirY[i].toFixed(4)),
          ]);
          return { op, width: ff.width, height: ff.height, goal, reachableCells, dirPreview };
        }
        case 'impact_damage': {
          const relSpeed = Number.isFinite(Number(a.relSpeed)) ? Number(a.relSpeed) : 10;
          const massA = Number.isFinite(Number(a.massA)) ? Number(a.massA) : 2;
          const massB = Number.isFinite(Number(a.massB)) ? Number(a.massB) : 2;
          return { op, ...computeImpactDamage(relSpeed, massA, massB) };
        }
        default:
          throw new RangeError(`Unsupported physics_step op "${String(op)}"`);
      }
    }

    case 'vaektor_color_lighting': {
      const op = a.op;
      switch (op) {
        case 'oklab': {
          const rgb = a.rgb !== undefined ? Array.from(asFiniteVec(a.rgb, 3, 'rgb')) : [0.23, 0.51, 0.96];
          const srgb = a.srgb !== false;
          return { op, rgb, srgb, lab: rgbToOklab(rgb[0], rgb[1], rgb[2], { srgb }) };
        }
        case 'wcag_audit': {
          const palette = a.palette ?? { bg: '#0b0e14', fg: '#f4f6fa', accent: '#7be6ff' };
          return { op, ...auditPaletteContrast(palette) };
        }
        case 'agx': {
          const rgb = a.rgb !== undefined ? Array.from(asFiniteVec(a.rgb, 3, 'rgb')) : [1.0, 0.5, 0.1];
          const punch = Number.isFinite(Number(a.punch)) ? Number(a.punch) : 1.0;
          return { op, input: rgb, punch, output: agxTonemap(rgb[0], rgb[1], rgb[2], { punch }) };
        }
        case 'kelvin': {
          const kelvin = Number.isFinite(Number(a.kelvin)) ? Number(a.kelvin) : 6500;
          return { op, kelvin, rgb: kelvinToRGB(kelvin) };
        }
        case 'sun_pos': {
          return {
            op,
            ...computeSunPosition({
              dayOfYear: a.dayOfYear ?? 172,
              hour: a.hour ?? 12,
              latDeg: a.latDeg ?? 48.85,
              lonDeg: a.lonDeg ?? 2.35,
            }),
          };
        }
        case 'sh9_const': {
          const col = a.color !== undefined ? Array.from(asFiniteVec(a.color, 3, 'color')) : [1, 0.5, 0.25];
          const samples = Math.max(4, Math.min(1024, Math.floor(Number(a.samples ?? 64))));
          const n = a.normal !== undefined ? Array.from(asFiniteVec(a.normal, 3, 'normal')) : [0, 1, 0];
          const sh9 = projectEnvToSH9(() => col, { samples });
          return {
            op,
            color: col,
            samples,
            normal: n,
            coeffs: Array.from(sh9),
            irradiance: evalSH9Irradiance(sh9, n[0], n[1], n[2]),
          };
        }
        case 'sky': {
          const dir = a.dir !== undefined ? Array.from(asFiniteVec(a.dir, 3, 'dir')) : [0, 1, 0];
          const sunDir = a.sunDir !== undefined ? Array.from(asFiniteVec(a.sunDir, 3, 'sunDir')) : [0, 0.5, 0.866];
          const turbidity = Number.isFinite(Number(a.turbidity)) ? Number(a.turbidity) : 2.2;
          return { op, dir, sunDir, turbidity, rgb: computeRayleighMieSky(dir, sunDir, { turbidity }) };
        }
        case 'oklch_ramp': {
          const baseHex = typeof a.hex === 'string' && a.hex.trim() ? a.hex.trim() : '#3b82f6';
          const steps = Math.max(2, Math.min(21, Math.floor(Number(a.steps ?? 5))));
          return { op, baseHex, ramp: generateOklchRamp(baseHex, steps) };
        }
        case 'ev100': {
          const aperture = Number.isFinite(Number(a.aperture)) ? Number(a.aperture) : 4;
          const shutterSec = Number.isFinite(Number(a.shutterSec)) ? Number(a.shutterSec) : 1 / 60;
          const iso = Number.isFinite(Number(a.iso)) ? Number(a.iso) : 100;
          const ev100 = computeExposureEV100(aperture, shutterSec, iso);
          return { op, aperture, shutterSec, iso, ev100, exposure: ev100ToExposure(ev100) };
        }
        case 'pbr_library': {
          if (typeof a.material === 'string' && a.material.length > 0) {
            if (!Object.prototype.hasOwnProperty.call(PBR_MATERIAL_LIBRARY, a.material)) {
              throw new RangeError(`Unknown PBR material "${a.material}". Valid: ${Object.keys(PBR_MATERIAL_LIBRARY).join(', ')}`);
            }
            return {
              op,
              material: a.material,
              props: PBR_MATERIAL_LIBRARY[a.material],
            };
          }
          return {
            op,
            materialCount: Object.keys(PBR_MATERIAL_LIBRARY).length,
            iorCount: Object.keys(PHYS_IOR_TABLE).length,
            materialNames: Object.keys(PBR_MATERIAL_LIBRARY),
            iorNames: Object.keys(PHYS_IOR_TABLE),
            materials: PBR_MATERIAL_LIBRARY,
          };
        }
        default:
          throw new RangeError(`Unsupported color_lighting op "${String(op)}"`);
      }
    }

    case 'vaektor_music_dsp': {
      const op = a.op;
      switch (op) {
        case 'scale_quantize': {
          const midi = Number.isFinite(Number(a.midi)) ? Number(a.midi) : 61;
          const rootMidi = Number.isFinite(Number(a.rootMidi)) ? Math.floor(Number(a.rootMidi)) : 60;
          const scale = typeof a.scale === 'string' && Object.prototype.hasOwnProperty.call(MUSIC_SCALES, a.scale)
            ? a.scale
            : 'hirajoshi';
          return { op, midi, rootMidi, scale, quantized: quantizeToScale(midi, rootMidi, scale) };
        }
        case 'euclidean': {
          const pulses = Math.max(0, Math.min(64, Math.floor(Number(a.pulses ?? 5))));
          const steps = Math.max(1, Math.min(64, Math.floor(Number(a.steps ?? 12))));
          const rotation = Math.floor(Number(a.rotation ?? 0));
          const pat = generateEuclideanRhythm(pulses, steps, rotation);
          return { op, pulses, steps, rotation, pattern: Array.from(pat) };
        }
        case 'markov_melody': {
          const scale = typeof a.scale === 'string' && Object.prototype.hasOwnProperty.call(MUSIC_SCALES, a.scale)
            ? a.scale
            : 'pentatonicMinor';
          const rootMidi = Math.max(0, Math.min(127, Math.floor(Number(a.rootMidi ?? 60))));
          const length = Math.max(1, Math.min(64, Math.floor(Number(a.length ?? 8))));
          const seed = Math.floor(Number(a.seed ?? 42));
          return { op, scale, rootMidi, notes: generateMarkovMelody({ scale, rootMidi, length, seed }) };
        }
        case 'chords': {
          const scale = typeof a.scale === 'string' && Object.prototype.hasOwnProperty.call(MUSIC_SCALES, a.scale)
            ? a.scale
            : 'minor';
          const rootMidi = Math.max(0, Math.min(127, Math.floor(Number(a.rootMidi ?? 60))));
          const bars = Math.max(1, Math.min(16, Math.floor(Number(a.bars ?? 4))));
          const seed = Math.floor(Number(a.seed ?? 7));
          return { op, scale, rootMidi, chords: generateChordProgression({ rootMidi, scale, bars, seed }) };
        }
        case 'binaural_pan': {
          const az = Number.isFinite(Number(a.azimuthRad)) ? Number(a.azimuthRad) : 0.5;
          const dist = Math.max(0, Number(a.distance ?? 2));
          return {
            op,
            azimuthRad: az,
            distance: dist,
            ...computeBinauralPan(az, dist, { refDist: a.refDist ?? 1, maxDist: a.maxDist ?? 25 }),
          };
        }
        case 'acoustic_occlusion': {
          const src = a.src !== undefined ? Array.from(asFiniteVec(a.src, 3, 'src')) : [0, 0, 0];
          const listener = a.listener !== undefined ? Array.from(asFiniteVec(a.listener, 3, 'listener')) : [5, 0, 0];
          const aabbs = Array.isArray(a.aabbs) ? a.aabbs : [{ min: [2, -1, -1], max: [3, 1, 1] }];
          return { op, ...computeAcousticRayOcclusion(src, listener, aabbs) };
        }
        case 'fanfare_stats': {
          const preset = ['victory', 'levelup', 'crit'].includes(a.preset) ? a.preset : 'victory';
          const sampleRate = Math.max(8000, Math.min(96000, Math.floor(Number(a.sampleRate ?? 24000))));
          const fan = synthesizeChiptuneFanfarePCM(preset, { sampleRate });
          return {
            op,
            preset: fan.preset,
            sampleRate: fan.sampleRate,
            durationSec: fan.durationSec,
            sampleCount: fan.left.length,
            loudnessLeft: measureAudioLoudness(fan.left, fan.sampleRate),
            loudnessRight: measureAudioLoudness(fan.right, fan.sampleRate),
          };
        }
        case 'loudness': {
          const sampleRate = Math.max(8000, Math.min(96000, Math.floor(Number(a.sampleRate ?? 48000))));
          const buf = Array.isArray(a.samples) && a.samples.length > 0
            ? Float32Array.from(a.samples)
            : Float32Array.from({ length: 512 }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 440 * i) / sampleRate));
          return { op, sampleCount: buf.length, sampleRate, ...measureAudioLoudness(buf, sampleRate) };
        }
        default:
          throw new RangeError(`Unsupported music_dsp op "${String(op)}"`);
      }
    }

    case 'vaektor_export_asset': {
      const format = a.format;
      const ALLOWED_EXPORTS = ['glb', 'obj', 'esm', 'html', 'usda', 'babylon', 'webgpu', 'unity', 'godot', 'raysynapse', 'bvh'];
      if (!ALLOWED_EXPORTS.includes(format)) {
        throw new RangeError(`Unsupported format "${String(format)}". Expected one of: ${ALLOWED_EXPORTS.join(', ')}`);
      }
      const preset = typeof a.preset === 'string' && IMG_TO_VAEKTOR_PRESETS.includes(a.preset) ? a.preset : 'neon-crest';
      const mode = typeof a.mode === 'string' && IMG_TO_VAEKTOR_MODES.includes(a.mode) ? a.mode : 'extrude';
      const resolution = Math.max(12, Math.min(48, Math.floor(Number(a.resolution ?? 16))));
      const img = createPresetImage(preset, Math.max(32, resolution));
      const asset = imgToVaektor(img, {
        name: typeof a.name === 'string' && a.name.trim() ? a.name.trim() : preset,
        mode,
        resolution,
      });
      const opts = format === 'raysynapse' ? { look: typeof a.look === 'string' ? a.look : 'golden' } : {};
      const exported = exportAsset(asset, format, opts);
      const spec = exporterRegistry.get(format);
      const isBinary = exported instanceof Uint8Array || ArrayBuffer.isView(exported);
      const byteLength = isBinary ? exported.byteLength : Buffer.byteLength(String(exported), 'utf8');
      const charLength = isBinary ? 0 : String(exported).length;
      const preview = isBinary
        ? `hex:${Buffer.from(exported.buffer, exported.byteOffset, Math.min(16, exported.byteLength)).toString('hex')}`
        : String(exported).slice(0, 240);
      return {
        format,
        preset,
        mode,
        resolution,
        vertices: asset.stats.vertices,
        triangles: asset.stats.triangles,
        isBinary,
        byteLength,
        charLength,
        mimeType: spec?.mimeType ?? null,
        extension: spec?.extension ?? null,
        preview,
      };
    }

    case 'vaektor_xl_physics': {
      const op = a.op;
      if (op !== 'verlet' && op !== 'particle_field') {
        throw new RangeError(`Unsupported xl_physics op "${String(op)}"`);
      }
      const count = Math.max(1, Math.min(8192, Math.floor(Number(a.count ?? 512))));
      const steps = Math.max(1, Math.min(32, Math.floor(Number(a.steps ?? 4))));
      const dt = Math.max(1e-4, Math.min(0.05, Number(a.dt ?? 1 / 60)));
      const drag = Number.isFinite(Number(a.drag)) ? Number(a.drag) : 0.99;
      const vortexStrength = Number.isFinite(Number(a.vortexStrength)) ? Number(a.vortexStrength) : 1.0;
      const gravity = Number.isFinite(Number(a.gravity)) ? Number(a.gravity) : -9.81;
      const floorY = Number.isFinite(Number(a.floorY)) ? Number(a.floorY) : 0;
      let rngState = (Math.floor(Number(a.seed ?? 42)) >>> 0) || 42;
      const rand = () => {
        rngState = (rngState + 0x6d2b79f5) | 0;
        let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      const xl = await getMcpPhysicsXl();
      let wasmMs = 0;
      let jsMs = 0;
      let maxErr = 0;
      let preview = [];
      if (op === 'verlet') {
        const px0 = new Float32Array(count), py0 = new Float32Array(count), pz0 = new Float32Array(count);
        const ox0 = new Float32Array(count), oy0 = new Float32Array(count), oz0 = new Float32Array(count);
        const ax0 = new Float32Array(count), ay0 = new Float32Array(count), az0 = new Float32Array(count);
        for (let i = 0; i < count; i++) {
          px0[i] = (rand() - 0.5) * 4;
          py0[i] = 0.5 + rand() * 4;
          pz0[i] = (rand() - 0.5) * 4;
          ox0[i] = px0[i] - (rand() - 0.5) * 0.05;
          oy0[i] = py0[i] - (rand() - 0.5) * 0.05;
          oz0[i] = pz0[i] - (rand() - 0.5) * 0.05;
          ax0[i] = (rand() - 0.5) * 0.2;
          ay0[i] = gravity;
          az0[i] = (rand() - 0.5) * 0.2;
        }
        const wPx = px0.slice(), wPy = py0.slice(), wPz = pz0.slice();
        const wOx = ox0.slice(), wOy = oy0.slice(), wOz = oz0.slice();
        const jPx = px0.slice(), jPy = py0.slice(), jPz = pz0.slice();
        const jOx = ox0.slice(), jOy = oy0.slice(), jOz = oz0.slice();

        const tW0 = performance.now();
        for (let s = 0; s < steps; s++) xl.stepVerlet(wPx, wPy, wPz, wOx, wOy, wOz, ax0, ay0, az0, count, dt, drag, floorY);
        wasmMs = performance.now() - tW0;

        const tJ0 = performance.now();
        for (let s = 0; s < steps; s++) stepVerletBatchJS(jPx, jPy, jPz, jOx, jOy, jOz, ax0, ay0, az0, count, dt, drag, floorY);
        jsMs = performance.now() - tJ0;

        for (let i = 0; i < count; i++) {
          const ex = Math.abs(wPx[i] - jPx[i]);
          const ey = Math.abs(wPy[i] - jPy[i]);
          const ez = Math.abs(wPz[i] - jPz[i]);
          if (ex > maxErr) maxErr = ex;
          if (ey > maxErr) maxErr = ey;
          if (ez > maxErr) maxErr = ez;
        }
        preview = Array.from({ length: Math.min(4, count) }, (_, i) => [
          Number(wPx[i].toFixed(4)),
          Number(wPy[i].toFixed(4)),
          Number(wPz[i].toFixed(4)),
        ]);
      } else {
        const px0 = new Float32Array(count), py0 = new Float32Array(count), pz0 = new Float32Array(count);
        const vx0 = new Float32Array(count), vy0 = new Float32Array(count), vz0 = new Float32Array(count);
        for (let i = 0; i < count; i++) {
          px0[i] = (rand() - 0.5) * 4;
          py0[i] = 0.5 + rand() * 4;
          pz0[i] = (rand() - 0.5) * 4;
          vx0[i] = (rand() - 0.5) * 1.5;
          vy0[i] = (rand() - 0.5) * 0.5;
          vz0[i] = (rand() - 0.5) * 1.5;
        }
        const wPx = px0.slice(), wPy = py0.slice(), wPz = pz0.slice();
        const wVx = vx0.slice(), wVy = vy0.slice(), wVz = vz0.slice();
        const jPx = px0.slice(), jPy = py0.slice(), jPz = pz0.slice();
        const jVx = vx0.slice(), jVy = vy0.slice(), jVz = vz0.slice();

        const tW0 = performance.now();
        for (let s = 0; s < steps; s++) xl.stepParticleField(wPx, wPy, wPz, wVx, wVy, wVz, count, dt, vortexStrength, gravity, floorY);
        wasmMs = performance.now() - tW0;

        const tJ0 = performance.now();
        for (let s = 0; s < steps; s++) stepParticleFieldJS(jPx, jPy, jPz, jVx, jVy, jVz, count, dt, vortexStrength, gravity, floorY);
        jsMs = performance.now() - tJ0;

        for (let i = 0; i < count; i++) {
          const ex = Math.abs(wPx[i] - jPx[i]);
          const ey = Math.abs(wPy[i] - jPy[i]);
          const ez = Math.abs(wPz[i] - jPz[i]);
          if (ex > maxErr) maxErr = ex;
          if (ey > maxErr) maxErr = ey;
          if (ez > maxErr) maxErr = ez;
        }
        preview = Array.from({ length: Math.min(4, count) }, (_, i) => [
          Number(wPx[i].toFixed(4)),
          Number(wPy[i].toFixed(4)),
          Number(wPz[i].toFixed(4)),
        ]);
      }
      return {
        op,
        backend: xl.backend,
        wasmBytes: xl.stats.wasmBytes,
        zeroImport: xl.stats.zeroImport,
        hasSimd128: xl.stats.hasSimd128,
        count,
        steps,
        maxErr,
        wasmMs: Number(wasmMs.toFixed(4)),
        jsMs: Number(jsMs.toFixed(4)),
        speedup: Number((jsMs / Math.max(0.001, wasmMs)).toFixed(2)),
        preview,
      };
    }

    case 'vaektor_motion_compose': {
      const duration = Math.max(0.5, Math.min(30, Number(a.duration ?? 4.0)));
      const fps = Math.max(12, Math.min(120, Math.floor(Number(a.fps ?? 30))));
      const events = Array.isArray(a.events) && a.events.length > 0
        ? a.events
        : [
            { type: 'shift', at: 0.2, duration: 3.4, x: 0.045 },
            { type: 'look', at: 0.1, duration: 3.5, yawDeg: 18, pitchDeg: -4 },
            { type: 'wave', at: 0.5, duration: 2.0, side: 'right', cycles: 3, height: 0.6 },
            { type: 'nod', at: 2.6, duration: 1.0, deg: 12, cycles: 2 },
          ];
      const clip = compileMotionScene({ duration, fps, events });
      const audit = a.runAudit === false ? null : auditMotionBiomechanics(clip);
      const bvhText = a.includeBvhPreview ? exportBVH(clip, { scale: 100 }) : null;
      const bvhByteLength = bvhText ? Buffer.byteLength(bvhText, 'utf8') : 0;
      const ajianRowLength = 3 + HUMAN_RIG_JOINT_COUNT * 4;
      void planConversationalGestures; void HUMAN_RIG_JOINTS;
      return {
        schema: clip.schema,
        duration: clip.duration,
        fps: clip.fps,
        frameCount: clip.frameCount,
        jointCount: clip.jointCount,
        gesturesPlanned: clip.meta.gesturesPlanned ?? 0,
        gesturesSkipped: clip.meta.gesturesSkipped ?? 0,
        gesturePlan: clip.meta.gesturePlan ?? { planned: [], skipped: [] },
        audit,
        bvhPreview: bvhText ? bvhText.slice(0, 400) : null,
        bvhByteLength,
        ajianRowLength,
        ...(a.includeAjianJson ? { ajianRow0Preview: exportAjianMotionJSON(clip).poses[0].slice(0, 15) } : {}),
      };
    }

    case 'vaektor_motion_locomotion': {
      const mode = a.mode;
      let clip;
      if (mode === 'sparse') {
        const keyPoses = Array.isArray(a.keyPoses) && a.keyPoses.length >= 2
          ? a.keyPoses
          : [
              { squat: 0, shiftX: 0, leanDeg: 0 },
              { squat: 0.08, shiftX: 0.04, leanDeg: 8, rArm: [-40, 0, 18, -50] },
              { squat: 0.16, shiftX: 0.0, leanDeg: 10, lArm: [-50, 0, -20, -60], rArm: [-50, 0, 20, -60] },
              { squat: 0.04, shiftX: -0.04, leanDeg: 4, head: [-14, 0] },
              { squat: 0, shiftX: 0, leanDeg: 0 },
            ];
        clip = reconstructSparseKeyPoses(keyPoses, a.ticks, {
          tickMax: Number(a.tickMax ?? 40),
          duration: Number(a.duration ?? 2.4),
          fps: Number(a.fps ?? 30),
          lockFeet: a.lockFeet !== false,
        });
      } else if (mode === 'curved') {
        clip = generateCurvedLocomotion({
          pace: typeof a.pace === 'string' ? a.pace : 'walk',
          speed: a.speed,
          endSpeed: a.endSpeed,
          turnDeg: Number(a.turnDeg ?? 0),
          duration: Number(a.duration ?? 3.0),
          fps: a.fps,
          startYawDeg: Number(a.startYawDeg ?? 0),
        });
      } else {
        throw new RangeError(`Unsupported locomotion mode "${String(mode)}"`);
      }
      const audit = a.runAudit === false ? null : auditMotionBiomechanics(clip);
      const bvhText = a.includeBvhPreview ? exportBVH(clip, { scale: 100 }) : null;
      return {
        mode,
        duration: clip.duration,
        fps: clip.fps,
        frameCount: clip.frameCount,
        jointCount: clip.jointCount,
        meta: clip.meta,
        audit,
        bvhPreview: bvhText ? bvhText.slice(0, 400) : null,
        bvhByteLength: bvhText ? Buffer.byteLength(bvhText, 'utf8') : 0,
      };
    }

    case 'vaektor_motion_check': {
      let clip;
      let source = 'default_greeting';
      if (typeof a.bvhText === 'string' && a.bvhText.trim().length > 0) {
        clip = parseBVH(a.bvhText);
        source = 'bvh';
      } else if (a.ajianJson) {
        clip = parseAjianMotionJSON(a.ajianJson);
        source = 'ajian_json';
      } else if (a.locomotion && typeof a.locomotion === 'object') {
        clip = generateCurvedLocomotion(a.locomotion);
        source = 'locomotion';
      } else {
        const events = Array.isArray(a.events) && a.events.length > 0
          ? a.events
          : [{ type: 'wave', at: 0.4, duration: 1.8, side: 'right' }];
        clip = compileMotionScene({
          duration: Number(a.duration ?? 3.0),
          fps: Number(a.fps ?? 30),
          events,
        });
        source = Array.isArray(a.events) && a.events.length > 0 ? 'events' : 'default_greeting';
      }
      const rep = auditMotionBiomechanics(clip, a.limits ? { limits: a.limits } : {});
      return {
        source,
        ok: rep.ok,
        score: rep.score,
        floorY: rep.floorY,
        duration: rep.duration,
        frameCount: rep.frameCount,
        metrics: rep.metrics,
        findings: rep.findings,
        summary: rep.summary,
        defaultLimits: { ...DEFAULT_BIOMECH_LIMITS },
      };
    }

    case 'vaektor_bvh_codec': {
      const op = a.op;
      const resolveClip = () => {
        if (typeof a.bvhText === 'string' && a.bvhText.trim().length > 0) return parseBVH(a.bvhText, { scale: a.scale ?? 0.01 });
        if (a.ajianJson) return parseAjianMotionJSON(a.ajianJson);
        if (a.locomotion && typeof a.locomotion === 'object') return generateCurvedLocomotion(a.locomotion);
        return compileMotionScene({
          duration: Number(a.duration ?? 2.0),
          fps: Number(a.fps ?? 30),
          events: Array.isArray(a.events) && a.events.length > 0 ? a.events : [{ type: 'wave', at: 0.3, duration: 1.2, side: 'right' }],
        });
      };
      if (op === 'export_bvh') {
        const clip = resolveClip();
        const bvh = exportBVH(clip, { scale: a.scale ?? 100 });
        return {
          op,
          frameCount: clip.frameCount,
          jointCount: clip.jointCount,
          duration: clip.duration,
          fps: clip.fps,
          canonical51: clip.jointCount === HUMAN_RIG_JOINT_COUNT && !clip.joints,
          byteLength: Buffer.byteLength(bvh, 'utf8'),
          preview: bvh.slice(0, 420),
          payload: a.includePayload ? bvh : null,
        };
      }
      if (op === 'parse_bvh') {
        if (typeof a.bvhText !== 'string' || !a.bvhText.trim()) throw new RangeError('parse_bvh requires bvhText');
        const clip = parseBVH(a.bvhText, { scale: a.scale ?? 0.01 });
        return {
          op,
          frameCount: clip.frameCount,
          jointCount: clip.jointCount,
          duration: clip.duration,
          fps: Number(clip.fps.toFixed(4)),
          canonical51: Boolean(clip.meta.canonical51),
          preview: {
            rootPos0: Array.from(clip.rootPositions.subarray(0, 3)).map((x) => Number(x.toFixed(5))),
            quat0: Array.from(clip.localQuats.subarray(0, 4)).map((x) => Number(x.toFixed(5))),
          },
          payload: null,
        };
      }
      if (op === 'parse_ajian_json') {
        if (!a.ajianJson) throw new RangeError('parse_ajian_json requires ajianJson');
        const clip = parseAjianMotionJSON(a.ajianJson);
        return {
          op,
          frameCount: clip.frameCount,
          jointCount: clip.jointCount,
          duration: clip.duration,
          fps: Number(clip.fps.toFixed(4)),
          canonical51: true,
          rowLength: 207,
          preview: {
            rootPos0: Array.from(clip.rootPositions.subarray(0, 3)).map((x) => Number(x.toFixed(5))),
            quat0Wxyz: Array.from(clip.localQuats.subarray(0, 4)).map((x) => Number(x.toFixed(5))),
          },
          payload: null,
        };
      }
      if (op === 'export_ajian_json') {
        const clip = resolveClip();
        const obj = exportAjianMotionJSON(clip);
        return {
          op,
          frameCount: clip.frameCount,
          jointCount: clip.jointCount,
          duration: obj.duration,
          fps: Number(clip.fps.toFixed(4)),
          canonical51: true,
          rowLength: obj.poses[0]?.length ?? 0,
          preview: { duration: obj.duration, frameCount: obj.poses.length, row0Head: obj.poses[0]?.slice(0, 11) ?? [] },
          payload: a.includePayload ? obj : null,
        };
      }
      if (op === 'retarget_rigmesh') {
        const clip = resolveClip();
        const rigClip = retargetMotionToVaektorRig(clip, null, {
          ...(typeof a.mirrorX === 'boolean' ? { mirrorX: a.mirrorX } : {}),
          ...(Number.isFinite(a.rootScale) ? { rootScale: a.rootScale } : {}),
        });
        return {
          op,
          frameCount: rigClip.keyframes.length,
          jointCount: rigClip.boneCount,
          boneCount: rigClip.boneCount,
          duration: rigClip.duration,
          fps: Number(rigClip.fps.toFixed(4)),
          mirrorX: rigClip.meta.mirrorX,
          preview: {
            boneNames: rigClip.boneNames,
            pelvisPose0: Array.from(rigClip.keyframes[0].poses.subarray(0, 7)).map((x) => Number(x.toFixed(5))),
          },
          payload: null,
        };
      }
      throw new RangeError(`Unsupported bvh_codec op "${String(op)}"`);
    }

    case 'vaektor_verify_selfcheck':
      return await runSelfCheck();

    default: {
      const err = new Error(`Unknown tool: ${name}`);
      err.code = -32601;
      throw err;
    }
  }
}

function sendMessage(obj, framed) {
  const json = JSON.stringify(obj);
  if (framed) {
    const byteLen = Buffer.byteLength(json, 'utf8');
    process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${json}`);
  } else {
    process.stdout.write(`${json}\n`);
  }
}

async function processSingleRequest(msg, runtime) {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    if (msg && Object.prototype.hasOwnProperty.call(msg, 'id')) {
      return { jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32600, message: 'Invalid Request' } };
    }
    return null;
  }

  const isNotification = !Object.prototype.hasOwnProperty.call(msg, 'id');
  const id = msg.id;
  const params = msg.params && typeof msg.params === 'object' ? msg.params : {};

  if (isNotification) {
    return null; // e.g. notifications/initialized, notifications/cancelled
  }

  try {
    switch (msg.method) {
      case 'initialize': {
        const reqVer = params.protocolVersion;
        const protocolVersion = SUPPORTED_PROTOCOLS.has(reqVer) ? reqVer : DEFAULT_PROTOCOL;
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion,
            capabilities: {
              tools: { listChanged: false },
              resources: { subscribe: false, listChanged: false },
              prompts: { listChanged: false },
              logging: {},
            },
            serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
            instructions: SERVER_INSTRUCTIONS,
          },
        };
      }

      case 'ping':
        return { jsonrpc: '2.0', id, result: {} };

      case 'logging/setLevel': {
        const lvl = params.level;
        if (typeof lvl !== 'string' || !LOG_LEVELS.has(lvl)) {
          return { jsonrpc: '2.0', id, error: { code: -32602, message: `Invalid log level: ${String(lvl)}` } };
        }
        currentLogLevel = lvl;
        return { jsonrpc: '2.0', id, result: {} };
      }

      case 'tools/list':
        return { jsonrpc: '2.0', id, result: { tools: TOOLS } };

      case 'tools/call': {
        const toolName = params.name;
        if (typeof toolName !== 'string' || !TOOLS.some((t) => t.name === toolName)) {
          return { jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown tool: ${String(toolName)}` } };
        }
        try {
          const result = await callTool(toolName, params.arguments, runtime);
          // Compact JSON saves ~40-65% tokens vs pretty-printed output
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: JSON.stringify(result) }],
              structuredContent: result,
            },
          };
        } catch (toolErr) {
          const payload = formatToolError(toolErr, toolName);
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: JSON.stringify(payload) }],
              structuredContent: payload,
              isError: true,
            },
          };
        }
      }

      case 'resources/list':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            resources: RESOURCES.map(({ uri, name, description, mimeType }) => ({
              uri,
              name,
              description,
              mimeType,
            })),
          },
        };

      case 'resources/templates/list':
        return { jsonrpc: '2.0', id, result: { resourceTemplates: [] } };

      case 'resources/read': {
        const uri = params.uri;
        const entry = RESOURCES.find((r) => r.uri === uri);
        if (!entry) {
          return { jsonrpc: '2.0', id, error: { code: -32002, message: `Resource not found: ${String(uri)}` } };
        }
        const text = entry.inlineText !== undefined
          ? entry.inlineText
          : await fs.readFile(new URL(entry.relPath, REPO_ROOT_URL), 'utf8');
        return {
          jsonrpc: '2.0',
          id,
          result: {
            contents: [{ uri: entry.uri, mimeType: entry.mimeType, text }],
          },
        };
      }

      case 'prompts/list':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            prompts: PROMPTS.map(({ name, description, arguments: pArgs }) => ({
              name,
              description,
              arguments: pArgs,
            })),
          },
        };

      case 'prompts/get': {
        const pName = params.name;
        const entry = PROMPTS.find((p) => p.name === pName);
        if (!entry) {
          return { jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown prompt: ${String(pName)}` } };
        }
        const pArgs = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
        return {
          jsonrpc: '2.0',
          id,
          result: {
            description: entry.description,
            messages: [
              {
                role: 'user',
                content: { type: 'text', text: entry.build(pArgs) },
              },
            ],
          },
        };
      }

      default:
        return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${msg.method}` } };
    }
  } catch (err) {
    return { jsonrpc: '2.0', id, error: { code: err?.code ?? -32603, message: err?.message ?? String(err) } };
  }
}

async function handlePayload(msg, framed, runtime) {
  if (Array.isArray(msg)) {
    if (msg.length === 0) {
      sendMessage({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } }, framed);
      return;
    }
    const responses = [];
    for (const item of msg) {
      const resp = await processSingleRequest(item, runtime);
      if (resp !== null) responses.push(resp);
    }
    if (responses.length > 0) sendMessage(responses, framed);
    return;
  }
  const resp = await processSingleRequest(msg, runtime);
  if (resp !== null) sendMessage(resp, framed);
}

function handleCliFlags(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write([
      `${SERVER_NAME} v${SERVER_VERSION} — Zero-dependency stdio MCP server for VÆKTOR SE(3) (${DEFAULT_PROTOCOL})`,
      '',
      'Usage:',
      '  node mcp/vaektor-mcp.mjs                  Start stdio MCP server (NDJSON & Content-Length)',
      '  node mcp/vaektor-mcp.mjs --version        Print server & default protocol version',
      '  node mcp/vaektor-mcp.mjs --selfcheck      Run live 6-point WASM/JS/IK self-check and exit',
      '  node mcp/vaektor-mcp.mjs --print-config [client]',
      '                                            Print ready-to-use MCP config JSON',
      '  node mcp/vaektor-mcp.mjs --help           Show this help message',
      '',
      `Tools (${TOOLS.length}) · Resources (${RESOURCES.length}) · Prompts (${PROMPTS.length})`,
      `Setup & Doctor CLI: node ${path.join(path.dirname(SELF_PATH), 'setup.mjs')} --doctor`,
      '',
    ].join('\n'));
    return true;
  }
  if (argv.includes('--version') || argv.includes('-v')) {
    process.stdout.write(`${SERVER_NAME} ${SERVER_VERSION} (mcp ${DEFAULT_PROTOCOL})\n`);
    return true;
  }
  if (argv.includes('--print-config')) {
    const idx = argv.indexOf('--print-config');
    const client = argv[idx + 1] || 'generic';
    const key = client === 'vscode' ? 'servers' : 'mcpServers';
    const cfg = {
      [key]: {
        vaektor: {
          command: 'node',
          args: [SELF_PATH],
        },
      },
    };
    process.stdout.write(`${JSON.stringify(cfg, null, 2)}\n`);
    return true;
  }
  return false;
}

async function main() {
  const argv = process.argv.slice(2);
  if (handleCliFlags(argv)) return;

  if (argv.includes('--selfcheck')) {
    const check = await runSelfCheck();
    process.stdout.write(`${JSON.stringify(check, null, 2)}\n`);
    process.exit(check.pass ? 0 : 1);
  }

  const vk = await loadVaektorWasm();
  const batch = vk.createBatch(MAX_BATCH);
  const runtime = { vk, batch };

  let buf = Buffer.alloc(0);
  let queue = Promise.resolve();

  const enqueue = (rawText, framed) => {
    queue = queue
      .then(async () => {
        let msg;
        try {
          msg = JSON.parse(rawText);
        } catch {
          sendMessage({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, framed);
          return;
        }
        await handlePayload(msg, framed, runtime);
      })
      .catch((err) => {
        if (currentLogLevel !== 'emergency') {
          process.stderr.write(`[vaektor-mcp] fatal request error: ${err?.stack ?? err}\n`);
        }
      });
  };

  process.stdin.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);

    for (;;) {
      if (buf.length === 0) break;

      // Skip blank leading CR/LF bytes
      if (buf[0] === 0x0d || buf[0] === 0x0a) {
        buf = buf.subarray(1);
        continue;
      }

      // Skip leading spaces/tabs when sniffing JSON vs header block
      let firstNonWs = 0;
      while (firstNonWs < buf.length && (buf[firstNonWs] === 0x20 || buf[firstNonWs] === 0x09)) {
        firstNonWs++;
      }
      if (firstNonWs >= buf.length) break;

      const ch = buf[firstNonWs];
      // Header-framed message (supports arbitrary header order, e.g. Content-Type before Content-Length)
      if (ch !== 0x7b /* '{' */ && ch !== 0x5b /* '[' */) {
        const sepIdx = buf.indexOf('\r\n\r\n');
        const altIdx = sepIdx === -1 ? buf.indexOf('\n\n') : -1;
        const headerEnd = sepIdx !== -1 ? sepIdx : altIdx;
        const delimLen = sepIdx !== -1 ? 4 : 2;
        if (headerEnd === -1) {
          // If there is a newline and it does not look like an HTTP header line, treat as malformed NDJSON line
          const nlPos = buf.indexOf(0x0a);
          if (nlPos !== -1 && !/^[A-Za-z0-9-]+:/.test(buf.subarray(firstNonWs, nlPos).toString('ascii'))) {
            const badLine = buf.subarray(0, nlPos).toString('utf8').trim();
            buf = buf.subarray(nlPos + 1);
            if (badLine.length > 0) enqueue(badLine, false);
            continue;
          }
          break;
        }
        const headerStr = buf.subarray(0, headerEnd).toString('ascii');
        const match = /^content-length:\s*(\d+)\s*$/im.exec(headerStr);
        if (!match) {
          buf = buf.subarray(headerEnd + delimLen);
          sendMessage({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid Content-Length header' } }, true);
          continue;
        }
        const contentLen = Number.parseInt(match[1], 10);
        const bodyStart = headerEnd + delimLen;
        if (buf.length < bodyStart + contentLen) break;

        const body = buf.subarray(bodyStart, bodyStart + contentLen).toString('utf8');
        buf = buf.subarray(bodyStart + contentLen);
        enqueue(body, true);
        continue;
      }

      const nlIdx = buf.indexOf(0x0a);
      if (nlIdx === -1) break;
      const line = buf.subarray(0, nlIdx).toString('utf8').trim();
      buf = buf.subarray(nlIdx + 1);
      if (line.length > 0) enqueue(line, false);
    }
  });

  process.stdin.on('end', async () => {
    const tail = buf.toString('utf8').trim();
    if (tail.length > 0) enqueue(tail, false);
    await queue;
  });

  process.stdin.resume();
}

main().catch((err) => {
  process.stderr.write(`[vaektor-mcp] startup failed: ${err?.stack ?? err}\n`);
  process.exit(1);
});
