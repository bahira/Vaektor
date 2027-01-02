// Unified VAEKTOR SE(3) engine barrel (zero external dependencies).
export {
  exp,
  log,
  expBatch,
  logBatch,
  expInto,
  logInto,
  jacobian,
  jacobianInverse,
} from '../release/index.mjs';

export { loadVaektorWasm } from './wasm-runtime.mjs';

export {
  IDENTITY_POSE,
  normalizeQuat,
  canonicalQuat,
  quatToTwist,
  rotateVector,
  transformPoint,
  invert,
  compose,
  relative,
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
} from './se3-ops.mjs';

export {
  solveTwoBoneIK,
  forwardKinematics,
  solveArm,
  elbowAngle,
  aimQuaternion,
} from './kinematics.mjs';

export {
  MAGIC,
  DEFAULT_STEP_ROTATION,
  DEFAULT_STEP_TRANSLATION,
  encodePoses,
  decodePoses,
  encodePosesBase64,
  decodePosesBase64,
  poseErrors,
  screwTrajectory,
} from './pose-codec.mjs';

export { createFilter, angleBetween, syntheticStream } from './s3-filter.mjs';

export {
  buildPoseSuperPages,
  certifiedNearestPose,
  bruteForceNearestPose,
  geodesicDistViaLog,
  s2EntropyCertificate,
  certifiedNearestPoseAuto,
} from './s2-search.mjs';

export { getEngineInfo, runSelfCheck } from './verify.mjs';

export { evalSE3Spline, sampleSE3Spline, splineVelocityTwist } from './spline.mjs';
export { frechetMeanSE3, poseCovarianceSE3, mahalanobisSE3 } from './manifold-stats.mjs';
export { registerPointsSE3 } from './registration.mjs';
export { forwardChainFK, solveChainIK } from './ik-chain.mjs';
export { createSE3EKF } from './se3-ekf.mjs';
export { optimizePoseGraph } from './pose-graph.mjs';
export { decomposeScrew, composeScrew, sweptBoundingRadius } from './screw.mjs';
export {
  poseToDualQuat,
  dualQuatToPose,
  normalizeDualQuat,
  blendDualQuats,
  skinPointDQS,
} from './dual-quat.mjs';
export { runSe3FuzzSuite } from './fuzzer.mjs';
export { encodeSeekableVKP1, seekVKP1Pose, diffTrajectories } from './trajectory-diff.mjs';
export {
  createFractureField,
  stepFractureBodies,
  simulateFractureBurst,
  fractureVoronoiUV,
} from './rigid-fracture.mjs';
export { stepCrowdAgents, simulateCrowdFlow } from './crowd-traffic.mjs';

export {
  createMesh,
  computeSmoothNormals,
  computeTangents,
  mergeMeshes,
  subdivideMesh,
  computeMeshBounds,
  buildUVSphere,
  buildTorus,
  buildGrid,
  buildCapsule,
  buildBoxMesh,
  parseOBJ,
  exportOBJ,
} from './mesh-ops.mjs';
export {
  PBR_TEXTURE_KINDS,
  generatePBRTextureSet,
  generateMipBlurRGBA,
} from './procedural-textures.mjs';
export { createSkeleton, evaluateRig, skinMeshDQS, sampleRigClip } from './skeletal-rig.mjs';
export {
  computeHitboxAABB,
  testSphereSphere,
  testCapsuleCapsule,
  testSphereOBB,
  testCapsuleOBB,
  testOBBOBB,
  testHitboxPair,
  detectHitboxCollisions,
  raycastHitbox,
  resolvePointHitbox,
} from './hitboxes.mjs';
export { createClothGrid, stepCloth, recomputeClothNormals } from './cloth.mjs';
export { createParticleSystem, emitParticleBurst, stepParticleSystem } from './particles.mjs';

export {
  lookAtPose,
  orbitCameraPose,
  evalSE3CameraSpline,
  createShotTrack,
  evalCutsceneDirector,
  computeFollowCamera,
} from './camera-director.mjs';
export {
  createWorldSpec,
  riverCenterZ,
  sampleBiomeAt,
  clampToWalkable,
  findPortalPath,
  validateWorldGraph,
} from './world-graph.mjs';
export {
  STYLE_RANKS,
  DEFAULT_WXP_THRESHOLDS,
  createTargetParts,
  evalStyleRank,
  resolveTacticalStrike,
  evalWeaponProgression,
  createQuestState,
  applyQuestEvent,
  claimQuestReward,
  serializeWorldState,
  deserializeWorldState,
} from './rpg-systems.mjs';
export { BLUEPRINT_TEMPLATES, generateSceneBlueprint } from './scene-blueprint.mjs';
export {
  quatDistZ2,
  rotOpDiff,
  transDist,
  poseDistSE3,
  greedyClusterPoses,
  buildMitmBlocks,
  createMitmIndex,
  mitmSearchSE3,
  bruteForceMitmSE3,
  makeClusteredPoseLibrary,
  loadSe3MitmWasm,
} from './se3-mitm.mjs';
export {
  MERSENNE61,
  kulischSum,
  kulischDot,
  compensatedSum,
  compensatedDot,
  welfordStats,
  addM61,
  subM61,
  mulM61,
  toM61,
  quantizeToM61,
  freivaldsVerifyMatVec,
  freivaldsVerifyMatMul,
  freivaldsVerifyConv1D,
  freivaldsVerifyLinearSystem,
  mahlerCirculantLogDet,
  sha256Hex,
  createComputeReceipt,
} from './exact-numerics.mjs';
export {
  valuationRbfPrefilterF32,
  valuationGaussianPrefilterF32,
  encodePoseBitSignature64,
  createBitbucketIndex,
  bitbucketEntropyCertificate,
  bitbucketQueryAuto,
} from './valuation-filter.mjs';
export { solveCholesky, svdMaxSpectralNorm } from './linalg.mjs';
export { loadXlSimd } from './xl-simd.mjs';

export {
  PORTAL_STORAGE_KEY,
  PORTAL_MESSAGE_SOURCE,
  ARCADE_SAVE_VERSION,
  ARCADE_CATALOG,
  ARCADE_MAIN_STAGES,
  ARCADE_QUESTS,
  getCatalogEntry,
  createDefaultArcadeSave,
  signArcadeSave,
  loadArcadeSave,
  saveArcadeSave,
  resetArcadeSave,
  verifyArcadeReceipt,
  recordGameEvent,
  claimArcadeQuest,
  buildPortalUrl,
  getReturnUrl,
  postPortalEvent,
  mountPortalReturnButton,
} from './portal-bridge.mjs';

export {
  SUPPORTED_AUDIO_LANGS,
  ArcadeAudioMixer,
  createAudioMixer,
} from './audio-mixer.mjs';

export {
  VKP1_MAGIC,
  VKP1_MAGIC_BYTES,
  vkp1BytesToBase64,
  vkp1Base64ToBytes,
  encodeVkp1Replay,
  decodeVkp1Replay,
} from './vkp1-codec.mjs';

export {
  IMG_TO_VAEKTOR_MODES,
  IMG_TO_VAEKTOR_PRESETS,
  createRegistry,
  createImgToVaektorPipeline,
  presetRegistry,
  meshStrategyRegistry,
  exporterRegistry,
  registerPreset,
  listPresets,
  createPresetImage,
  imageSourceToRGBA,
  resampleRGBA,
  analyzeImage,
  generatePBRMapsFromImage,
  registerMeshStrategy,
  listMeshStrategies,
  buildImageMesh,
  emitGreedyRects,
  registerExporter,
  listExporters,
  exportAsset,
  imgToVaektor,
  exportGLB,
  exportOBJFromAsset,
  exportUnityCSharp,
  exportGodotGDScript,
  generateVaektorCode,
  generateVaektorHTML,
  encodePNGIsomorphic,
  isParetoDominated,
  filterParetoFrontier,
  scoreReconstructionFidelity,
  computeParetoFrontier,
  selectParetoOptimal,
  createSpriteActor,
  createArenaSession,
  computeTomographyField,
  buildHoloStackMesh,
  buildVoxelTomoMesh,
  toThreeBufferGeometry,
  toThreeMaterial,
  toThreeInstancedVoxels,
  toThreeHoloStack,
  toThreeSkinnedMesh,
  generateThreeJSCode,
  generateThreeJSSkinnedCode,
  loadHoloStackXl,
  setHoloStackAccelerator,
  getHoloStackAccelerator,
  SKELETON_TYPES,
  HUMANOID_BONE_NAMES,
  HUMANOID_PARENTS,
  WINGED_BONE_NAMES,
  WINGED_PARENTS,
  MECH_BONE_NAMES,
  MECH_PARENTS,
  QUADRUPED_BONE_NAMES,
  QUADRUPED_PARENTS,
  ARTICULATED_PART_NAMES,
  detectHumanoidLandmarks,
  detectArchetypeLandmarks,
  splitTurnaroundRGBA,
  buildDualViewPBRAtlas,
  computeArticulatedWeights,
  buildArticulatedRigMesh,
  createHumanoidAnimationClips,
  sampleArticulatedPose,
  solveTwoBoneArmIK,
  groundRigStanceFoot,
  stepSpringBones,
  solveFootSlopeIK,
  bakeClipKeyframes,
  parseMinimalGLB,
  autoRigMesh3D,
  adaptModelToVaektorRig,
} from './img-to-vaektor.mjs';

export {
  utf8Encode,
  sha256Bytes,
  sha512Bytes,
  ed25519PublicKeyFromSeed,
  ed25519Sign,
  ed25519Verify,
  canonicalJson,
  VAEKTOR_SE3_SCHEMA,
  XL_MIND_SE3_SCHEMA,
  signSe3Receipt,
  verifySe3Receipt,
} from './ed25519-receipt.mjs';

export {
  FRUSTUM_OUTSIDE,
  FRUSTUM_INTERSECT,
  FRUSTUM_INSIDE,
  extractFrustumPlanes,
  testAABBFrustum,
  testSphereFrustum,
  buildQuantizedBVH,
  cullBVHFrustum,
  createHiZPyramid,
  clearHiZPyramid,
  buildHiZMips,
  rasterizeOccludersToHiZ,
  testAABBHiZ,
  cullBVHFrustumAndHiZ,
} from './frustum-cull.mjs';

export {
  MEGASCANS_CHANNEL_PATTERNS,
  classifyMegascansFiles,
  parseMegascansMetadata,
  extractZipEntries,
  flipNormalMapY,
  heightToNormalMap,
  deriveRoughnessAndAOFromAlbedo,
  packMegascansORM,
  normalizeMeshToUnitBounds,
  parseFabGLB,
  inspectFabMegascansBundle,
} from './megascans-loader.mjs';

export {
  LOOK_PRESETS,
  LOOK_PRESET_IDS,
  getLookPreset,
  analyzeFramePhotometry,
  auditSceneGrounding,
  evaluateVisualOracle,
  auditCraftHtml,
} from './visual-oracle.mjs';

export {
  MAX_BODY_SHADE_CAPSULES,
  CAPSULE_BODY_SHADE_GLSL,
  fitRigCapsules,
  packCapsuleBuffer,
  evalCapsuleShadowAnalytical,
} from './render-passes.mjs';

export {
  buildMeshletClusters,
  cullMeshletClusters,
  packMeshletBuffersForGPU,
} from './meshlet-clusters.mjs';

export { exportRaySynapseTS } from './img-to-vaektor.mjs';

export {
  WEBGPU_MESHLET_WORKGROUP_SIZE,
  WEBGPU_CULL_UNIFORM_BYTES,
  WEBGPU_MESHLET_CULL_WGSL,
  isWebGPUMeshletsSupported,
  buildCullUniformBuffer,
  createWebGPUMeshletCuller,
} from './webgpu-meshlets.mjs';

export {
  stepChronoSwarmJS,
  stepChronoDebrisJS,
  loadChronoXl,
} from './chrono-xl.mjs';

export {
  FOLEY_PRESETS,
  generateNoiseSamples,
  generateHallImpulse,
  buildFoleyGraphSpec,
  createFoleySynth,
} from './foley-synth.mjs';

export {
  CRAFT_PALETTES,
  mulberry32,
  buildGrainDataURI,
  buildCraftCSS,
  createSafeStorage,
  createLifecycleController,
  swapCanvasTo2D,
} from './craft-tokens.mjs';

export {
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
  curlNoise2D,
  dijkstraGrid,
  evalLogSpaceZoom,
  loadCraftXl,
} from './sim-kernels.mjs';

export {
  THIN_FILM_IRIDESCENCE_GLSL,
  CHROMATIC_CAUSTICS_GLSL,
  DROP_FISHEYE_REFRACTION_GLSL,
  HALFTONE_DITHER_GLSL,
  INK_WASH_PAPER_GLSL,
  BILINEAR_BLUR5_GLSL,
  PSEUDO_HDR_BLOOM_GLSL,
  SILHOUETTE_RIM_GLSL,
  PERIODIC_SHADOW_ATLAS_GLSL,
  CRAFT_SHADER_SNIPPETS,
  evalThinFilmRGB,
  evalBayer4,
} from './shader-craft.mjs';

// --- Milestone 1: SE(3) Control, Pro Geometry, Anim Graph, Physics World, XL Physics, Color/Lighting, Music DSP ---
export {
  adjointSE3,
  adjointInvSE3,
  coadjointSE3,
  smallAdjointSE3,
  lieBracketSE3,
  se3PDController,
  minimumJerkSE3,
  trapezoidalProfileSE3,
  slerpSquad,
  solveFABRIK,
  solveCCDIK,
  bchComposeTwists,
  se3RightJacobian,
  se3RightJacobianInv,
  handEyeCalibrateAXZB,
  computeManipulability,
  solveNullSpaceIK,
  projectToSO3Polar,
  evalSE3Bezier,
  computeGeodesicVelocityStats,
  evalDualInertiaTensor,
  detectGimbalRisk,
} from './se3-control.mjs';

export {
  rayTriangleIntersectMT,
  buildMeshBVH,
  raycastMeshBVH,
  closestPointOnTriangle,
  gjkIntersect,
  epaPenetration,
  computeConvexHull3D,
  simplifyMeshQEM,
  weldMeshVertices,
  computeMeshVolumeAndCentroid,
  computeVertexAO,
  packRectanglesShelf,
  distanceToMeshBVH,
  laplacianSmoothMesh,
  extractSilhouetteEdges,
  generateLODChain,
  computeOBBFromPoints,
  voxelizeMeshSurface,
  extractSurfaceNetsFromField,
  generateTubeAlongSpline,
  computeUVStretchMetrics,
  exportSTLBinary,
  parseSTLBinary,
} from './geometry-pro.mjs';

export {
  createAnimStateMachine,
  stepAnimStateMachine,
  crossFadePosesSE3,
  additivePoseBlend,
  blendSpace1D,
  blendSpace2D,
  extractRootMotionDelta,
  solveFootLockIK,
  solveLookAtConstraint,
  createSpringDamperSE3,
  stepSpringDamperSE3,
  retargetHumanoidPose,
  computeBoneMasks,
  evaluateAnimEvents,
  applyHitstopAndTimeScale,
  bakeAnimClipToVKP1,
  detectFootSkate,
  generateProceduralBreathOverlay,
  solveAimOffset2D,
  compressAnimClipKeyframes,
  createMotionMatcherIndex,
  queryMotionMatch,
  blendLayeredSkeleton,
} from './anim-graph.mjs';

export {
  createSpatialHashGrid3D,
  createRigidBodyWorld,
  addRigidBody,
  resolveSphereSphereContact,
  resolveBoxPlaneContacts,
  addDistanceJoint,
  addHingeJoint,
  stepRigidBodyWorld,
  sweptSphereCast,
  serializePhysicsSnapshot,
  restorePhysicsSnapshot,
  auditPhysicsEnergy,
  buildNavMeshFromGrid,
  findNavPathAStar,
  smoothNavPathFunnel,
  buildFlowField2D,
  stepORCAAgents,
  createCharacterController,
  moveCharacter,
  createBuoyancyVolume,
  applyBuoyancy,
  createRopeChainXPBD,
  stepRopeChain,
  computeBallisticArc,
  createSpringSuspensionVehicle,
  stepVehicleRaycast,
  applyExplosionImpulse,
  createTriggerVolume,
  evaluateTriggers,
  computeImpactDamage,
  stepSoftBodyTetraXPBD,
} from './physics-world.mjs';

export {
  stepVerletBatchJS,
  stepParticleFieldJS,
  loadPhysicsXl,
} from './xl-physics.mjs';

export {
  srgbToLinear,
  linearToSrgb,
  rgbToOklab,
  oklabToRgb,
  oklchToRgb,
  contrastRatioWCAG,
  auditPaletteContrast,
  acesFilmicTonemap,
  agxTonemap,
  AGX_TONEMAP_GLSL,
  kelvinToRGB,
  computeSunPosition,
  projectEnvToSH9,
  evalSH9Irradiance,
  bakeBRDFIntegrationLUT,
  computeRayleighMieSky,
  simulateColorBlindness,
  extractDominantPaletteKMeans,
  generateOklchRamp,
  computeExposureEV100,
  ev100ToExposure,
  evalSchlickFresnel,
  iorToF0,
  PHYS_IOR_TABLE,
  computeSSIM,
  computePSNR,
  generateBlueNoise2D,
  computeHistogramLuma,
  bakePrefilteredSpecularMip,
  generateHaltonSequence,
  generateSobol2D,
  packNormalOctahedral,
  unpackNormalOctahedral,
  PBR_MATERIAL_LIBRARY,
} from './color-lighting.mjs';

export {
  MUSIC_SCALES,
  midiToFreq,
  noteToMidi,
  quantizeToScale,
  generateEuclideanRhythm,
  generateMarkovMelody,
  generateChordProgression,
  synthesizeKarplusStrong,
  synthesizeFMVoice,
  computeBinauralPan,
  encodeWavPCM16,
  applyBiquadFilterPCM,
  applySoftLimiterPCM,
  measureAudioLoudness,
  renderAdaptiveCuePCM,
  synthesizeModalBar,
  computeAcousticRayOcclusion,
  generateLFO,
  computeSpectrumDFT,
  applyStereoChorusPCM,
  synthesizeChiptuneFanfarePCM,
  createDynamicMusicDirector,
  synthesizeFormantVowel,
  applyBitcrushPCM,
  decodeWavHeader,
} from './music-dsp.mjs';

// --- Milestone 2: Additive Exporter & Subsystem Upgrades ---
export {
  exportUSDA,
  exportBabylonJS,
  exportWebGPUWGSL,
} from './img-to-vaektor/exporters.mjs';
export { auditHtmlDirectoryBatch } from './visual-oracle.mjs';
export { inspectVkp1Header } from './vkp1-codec.mjs';
export { signAndVerifyArtifactBundle } from './ed25519-receipt.mjs';
export { generateMaterialPreviewSwatch } from './megascans-loader.mjs';
export { computeMeshletBoundingCones } from './meshlet-clusters.mjs';
export { buildNormalConeUniforms, cullMeshletConeCPU } from './webgpu-meshlets.mjs';
export { SHOWCASE_DIRECTORY } from './portal-bridge.mjs';
export { computeDollyZoomFov, computeRuleOfThirdsOffset } from './camera-director.mjs';
export { applyCurlNoiseFieldToParticles, applyVortexForce } from './particles.mjs';
export { computeWorldConnectivityMetrics } from './world-graph.mjs';
export { evaluateElementalSynergy, simulateCombatTurnOrder } from './rpg-systems.mjs';

// --- Human Motion Engine & BVH/Ajian JSON Codec (MIT clean-room) ---
export {
  HUMAN_RIG_JOINTS,
  HUMAN_RIG_JOINT_COUNT,
  HUMAN_RIG_JOINT_INDEX,
  AJIAN_TO_VAEKTOR_BONE_MAP,
  GESTURE_FORMS,
  GESTURE_PURPOSES,
  DEFAULT_BIOMECH_LIMITS,
  createHumanRigSkeleton,
  evaluateHumanMotionFrame,
  applyPalmCarryDigits,
  planConversationalGestures,
  generateCurvedLocomotion,
  compileMotionScene,
  reconstructSparseKeyPoses,
  auditMotionBiomechanics,
  retargetMotionToVaektorRig,
  clipToVkp1Frames,
  convexHull2D,
  distToConvexPolygon2D,
} from './human-motion.mjs';
export {
  quatToEulerZXYDeg,
  eulerDegToQuat,
  exportBVH,
  parseBVH,
  parseAjianMotionJSON,
  exportAjianMotionJSON,
} from './bvh-codec.mjs';
export { exportAssetBVH } from './img-to-vaektor/exporters.mjs';
