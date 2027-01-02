// ImgToVÆKTOR — SOLID + Pareto Frontier Composition Root & Public Facade (Node + Browser ESM).
// Mirrors verbatim to docs/engine/img-to-vaektor.mjs (+ docs/engine/img-to-vaektor/*.mjs).
// Zero external dependencies; zero Node built-ins; zero top-level DOM globals.

import { computeMeshBounds } from './mesh-ops.mjs';
import { orbitCameraPose } from './camera-director.mjs';
import { createRegistry } from './img-to-vaektor/registry.mjs';
import {
  IMG_TO_VAEKTOR_PRESETS,
  presetRegistry,
  registerPreset,
  listPresets,
  createPresetImage,
} from './img-to-vaektor/presets.mjs';
import {
  clamp,
  slugifyName,
  imageSourceToRGBA,
  resampleRGBA,
  analyzeImage,
  generatePBRMapsFromImage,
} from './img-to-vaektor/analyzer.mjs';
import {
  IMG_TO_VAEKTOR_MODES,
  meshStrategyRegistry,
  registerMeshStrategy,
  listMeshStrategies,
  buildImageMesh,
  emitGreedyRects,
} from './img-to-vaektor/strategies.mjs';
import {
  exporterRegistry,
  registerExporter,
  listExporters,
  exportAsset,
  exportGLB,
  exportOBJFromAsset,
  generateVaektorCode,
  generateVaektorHTML,
  encodePNGIsomorphic,
  exportUnityCSharp,
  exportGodotGDScript,
  exportRaySynapseTS,
} from './img-to-vaektor/exporters.mjs';
import {
  isParetoDominated,
  filterParetoFrontier,
  scoreReconstructionFidelity,
  computeParetoFrontier as computeParetoCore,
  selectParetoOptimal as selectParetoCore,
} from './img-to-vaektor/pareto.mjs';
import {
  createSpriteActor,
  createArenaSession,
} from './img-to-vaektor/actor.mjs';
import {
  computeTomographyField,
  buildHoloStackMesh,
  buildVoxelTomoMesh,
} from './img-to-vaektor/holostack.mjs';
import {
  toThreeBufferGeometry,
  toThreeMaterial,
  toThreeInstancedVoxels,
  toThreeHoloStack,
  toThreeSkinnedMesh,
  generateThreeJSCode,
  generateThreeJSSkinnedCode,
} from './img-to-vaektor/three-adapter.mjs';
import {
  loadHoloStackXl,
  setHoloStackAccelerator,
  getHoloStackAccelerator,
} from './img-to-vaektor/xl-holostack.mjs';
import {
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
} from './img-to-vaektor/articulated-rig.mjs';

const DEFAULT_OPTS = Object.freeze({
  mode: 'relief',
  resolution: 64,
  depthScale: 0.42,
  thickness: 0.08,
  normalStrength: 2.4,
  roughness: 0.48,
  metallic: 0.16,
  alphaThreshold: 32,
  bgThreshold: 34,
  invertDepth: false,
  smoothPasses: 1,
  layers: 4,
  name: 'img-to-vaektor',
});

function defaultTurntableRig(bounds) {
  const poses = [];
  const radius = Math.max(2.6, bounds.radius * 2.75);
  for (let i = 0; i < 8; i++) {
    const yaw = (i / 8) * Math.PI * 2;
    poses.push(Array.from(orbitCameraPose(bounds.center, radius, yaw, 0.24)));
  }
  return poses;
}

/**
 * Dependency-Inverted ImgToVÆKTOR pipeline factory.
 * Swap any port without modifying pipeline orchestration (DIP + OCP + ISP).
 */
export function createImgToVaektorPipeline(deps = {}) {
  const normalize = deps.normalizer ?? imageSourceToRGBA;
  const resample = deps.resampler ?? resampleRGBA;
  const analyze = deps.analyzer ?? analyzeImage;
  const synthesizePbr = deps.pbrSynthesizer ?? generatePBRMapsFromImage;
  const strategies = deps.meshStrategies ?? meshStrategyRegistry;
  const exporters = deps.exporters ?? exporterRegistry;
  const presets = deps.presets ?? presetRegistry;
  const turntable = deps.turntableRig ?? defaultTurntableRig;

  function convert(imageInput, opts = {}) {
    const cfg = { ...DEFAULT_OPTS, ...opts };
    const strategy = strategies.get(cfg.mode) ?? strategies.get('relief') ?? strategies.list()[0];
    if (!strategy) throw new RangeError('No mesh strategies registered');
    const mode = strategy.id;
    const resolution = clamp(Math.round(Number.isFinite(cfg.resolution) ? cfg.resolution : 64), 12, 192);
    const depthScale = Math.max(0, Number.isFinite(cfg.depthScale) ? cfg.depthScale : DEFAULT_OPTS.depthScale);
    const thickness = Math.max(0.005, Number.isFinite(cfg.thickness) ? cfg.thickness : DEFAULT_OPTS.thickness);
    const segmentBackground = opts.segmentBackground !== undefined
      ? Boolean(opts.segmentBackground)
      : (strategy.defaultSegmentBackground !== false);

    cfg.mode = mode;
    cfg.resolution = resolution;
    cfg.depthScale = depthScale;
    cfg.thickness = thickness;
    cfg.segmentBackground = segmentBackground;

    const texMaxDim = Math.max(resolution, cfg.atlasTileHeight ?? (mode === 'articulated' ? 512 : 256));
    const texSource = normalize(imageInput, texMaxDim);
    const srcAspect = texSource.width / Math.max(1, texSource.height);
    cfg.srcAspect = srcAspect;

    const longest = Math.max(texSource.width, texSource.height);
    // Avoid upsampling tiny images (e.g. 1x1) into 64x64 meshes
    const meshScale = Math.min(1, resolution / longest);
    const meshW = Math.max(1, Math.round(texSource.width * meshScale));
    const meshH = Math.max(1, Math.round(texSource.height * meshScale));

    const meshImg = resample(texSource, meshW, meshH);
    const analysis = analyze(meshImg, cfg);

    // ISP fast paths: Pareto frontier evaluation skips PBR texture & turntable synthesis
    let textures = null;
    if (!cfg.skipTextures) {
      if (mode === 'articulated') {
        textures = buildDualViewPBRAtlas(texSource, cfg.backImage ?? null, cfg);
      } else {
        const texAnalysis = texSource.width === meshW && texSource.height === meshH
          ? analysis
          : analyze(texSource, { ...cfg, smoothPasses: 1 });
        textures = synthesizePbr(texSource, texAnalysis.heightMap, cfg);
      }
    }

    const mesh = buildImageMesh(meshImg, analysis, cfg, strategies);
    const bounds = computeMeshBounds(mesh);
    const turntablePoses = cfg.skipTurntable ? [] : turntable(bounds);

    const vertices = mesh.positions.length / 3;
    const triangles = mesh.indices.length / 3;
    const bytes = mesh.positions.byteLength
      + mesh.normals.byteLength
      + mesh.uvs.byteLength
      + mesh.tangents.byteLength
      + mesh.indices.byteLength
      + (mesh.colors ? mesh.colors.byteLength : 0)
      + (mesh.joints ? mesh.joints.byteLength : 0)
      + (mesh.weights ? mesh.weights.byteLength : 0);

    return {
      name: cfg.name,
      slug: slugifyName(cfg.name),
      mode,
      width: meshW,
      height: meshH,
      analysis: {
        width: analysis.width,
        height: analysis.height,
        aspect: srcAspect,
        hasAlpha: analysis.hasAlpha,
        isEmpty: Boolean(analysis.isEmpty),
        bgColor: analysis.bgColor,
        foregroundRatio: analysis.foregroundRatio,
        avgLuminance: analysis.avgLuminance,
        contrast: analysis.contrast,
        palette: analysis.palette,
      },
      textures,
      mesh,
      rig: mesh.rig ?? null,
      clips: mesh.clips ?? null,
      bounds,
      stats: { vertices, triangles, bytes },
      turntablePoses,
      options: {
        mode,
        resolution,
        depthScale,
        thickness,
        normalStrength: cfg.normalStrength,
        roughness: cfg.roughness,
        metallic: cfg.metallic,
        segmentBackground,
        bgThreshold: cfg.bgThreshold,
        invertDepth: Boolean(cfg.invertDepth),
        layers: cfg.layers,
        ...(mode === 'articulated' ? { skeletonType: cfg.skeletonType ?? 'auto' } : {}),
      },
    };
  }

  return {
    convert,
    export: (asset, format = 'glb', opts = {}) => exportAsset(asset, format, opts, exporters),
    createPreset: (preset, size = 96) => createPresetImage(preset, size, presets),
    strategies,
    exporters,
    presets,
  };
}

const defaultPipeline = createImgToVaektorPipeline();

export function imgToVaektor(imageInput, opts = {}) {
  return defaultPipeline.convert(imageInput, opts);
}

export function computeParetoFrontier(imageInput, opts = {}) {
  return computeParetoCore(imageInput, { ...opts, pipeline: opts.pipeline ?? defaultPipeline });
}

export function selectParetoOptimal(imageInput, profile = 'knee', opts = {}) {
  return selectParetoCore(imageInput, profile, { ...opts, pipeline: opts.pipeline ?? defaultPipeline });
}

export {
  createRegistry,
  IMG_TO_VAEKTOR_MODES,
  IMG_TO_VAEKTOR_PRESETS,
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
  exportGLB,
  exportOBJFromAsset,
  generateVaektorCode,
  generateVaektorHTML,
  encodePNGIsomorphic,
  exportUnityCSharp,
  exportGodotGDScript,
  exportRaySynapseTS,
  isParetoDominated,
  filterParetoFrontier,
  scoreReconstructionFidelity,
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
};
