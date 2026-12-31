#!/usr/bin/env node
// ImgToVÆKTOR CLI — Turn any image into a standalone Raw WebGL2 HTML scene, GLB, OBJ, or ESM snippet.
// Strict argument validation, DIP exporter registry (exportAsset), and --pareto optimization.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  IMG_TO_VAEKTOR_MODES,
  IMG_TO_VAEKTOR_PRESETS,
  SKELETON_TYPES,
  createPresetImage,
  imgToVaektor,
  adaptModelToVaektorRig,
  exportAsset,
  selectParetoOptimal,
  loadHoloStackXl,
} from '../engine/index.mjs';
import { loadImageFileRGBA, RIGMESH_ASSET_PRESETS, RIGMESH_ASSET_PRESET_IDS } from './image-io.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PARETO_PROFILES = Object.freeze(['lightweight', 'knee', 'high-fidelity']);
const CLI_SKELETONS = Object.freeze(['auto', ...SKELETON_TYPES]);
const ALL_CLI_PRESETS = Object.freeze([...IMG_TO_VAEKTOR_PRESETS, ...RIGMESH_ASSET_PRESET_IDS]);

function printHelp() {
  console.log(`ImgToVÆKTOR CLI — Turn any image or .glb into a 3D VÆKTOR WebGL2 HDR asset

Usage:
  imgtovaektor <image.(png|jpg|webp|bmp|ppm)|model.glb> [options]
  imgtovaektor --preset <${ALL_CLI_PRESETS.join('|')}> [options]

Options:
  --mode <name>            3D mode: ${IMG_TO_VAEKTOR_MODES.join('|')} (default: relief)
  --skeleton <type>        RigMesh-3D skeleton: ${CLI_SKELETONS.join('|')} (default: auto)
  --back <image>           Optional back-view image for dual-view articulated RigMesh-3D atlas
  --force-auto-skin        For .glb input, replace embedded skin with auto-fitted 20-bone humanoid rig
  --no-animations          Omit baked SE(3) animation clips from exported .glb
  --pareto [profile]       Auto-pick on Pareto frontier: ${PARETO_PROFILES.join('|')} (default: knee)
  --preset <name>          Use a built-in procedural preset image
  -r, --resolution <n>     Mesh grid resolution 12..192 (default: 64)
  --depth <n>              Height/extrusion depth scale 0..2 (default: 0.42)
  --thickness <n>          Base slab thickness 0.005..1 (default: 0.08)
  --normal-strength <n>    Normal map strength 0..12 (default: 2.4)
  --roughness <n>          PBR roughness 0.05..0.99 (default: 0.48)
  --metallic <n>           PBR metallic 0..1 (default: 0.16)
  --invert                 Invert depth/heightfield
  --no-bg-seg              Disable automatic corner background cutout
  --bg-threshold <n>       RGB distance threshold 4..180 (default: 34)
  --layers <n>             Strata count for depth-layers mode 2..8 (default: 4)
  --slices <n>             Volumetric slices for holostack mode 4..48 (default: 16)
  --xl                     Accelerate PBR/tomography/voxel culling via 0-import XL WASM32 SIMD128
  --name <title>           Asset title
  -o, --out <file.html>    Write standalone zero-CDN Raw WebGL2 HTML scene
  --glb <file.glb>         Write binary glTF 2.0 (.glb, with embedded PBR maps + optional SE(3) skin)
  --obj <file.obj>         Write Wavefront (.obj)
  --code <file.mjs>        Write VÆKTOR ESM integration snippet
  --three <file.mjs>       Write Three.js HoloStack-3D / SkinnedMesh DIP snippet
  --json                   Print JSON summary to stdout
  -h, --help               Show this help
`);
}

function parseArgs(argv) {
  const opts = {
    input: null,
    back: null,
    forceAutoSkin: false,
    includeAnimations: true,
    preset: null,
    mode: null,
    skeleton: 'auto',
    pareto: null,
    resolution: 64,
    depthScale: 0.42,
    thickness: 0.08,
    normalStrength: 2.4,
    roughness: 0.48,
    metallic: 0.16,
    invertDepth: false,
    segmentBackground: undefined,
    bgThreshold: 34,
    layers: 4,
    slices: 16,
    xl: false,
    name: null,
    outHtml: null,
    outGlb: null,
    outObj: null,
    outCode: null,
    outThree: null,
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    let raw = argv[i];
    let eqVal = null;
    if (raw.startsWith('--') && raw.includes('=')) {
      const eq = raw.indexOf('=');
      eqVal = raw.slice(eq + 1);
      raw = raw.slice(0, eq);
    }

    const takeVal = (flag) => {
      if (eqVal !== null) return eqVal;
      if (i + 1 >= argv.length) throw new Error(`Option ${flag} requires a value`);
      const next = argv[++i];
      if (next.startsWith('-')) throw new Error(`Option ${flag} requires a value (got flag "${next}")`);
      return next;
    };

    const takeNum = (flag, min, max, integer = false) => {
      const str = takeVal(flag);
      if (str.trim() === '') throw new Error(`Option ${flag} requires a numeric value`);
      const v = Number(str);
      if (!Number.isFinite(v)) throw new Error(`Option ${flag} must be a finite number (got "${str}")`);
      if (integer && !Number.isInteger(v)) throw new Error(`Option ${flag} must be an integer (got "${str}")`);
      if (v < min || v > max) throw new Error(`Option ${flag} must be within [${min}, ${max}] (got ${v})`);
      return v;
    };

    if (raw === '-h' || raw === '--help') opts.help = true;
    else if (raw === '--json') opts.json = true;
    else if (raw === '--invert') opts.invertDepth = true;
    else if (raw === '--no-bg-seg') opts.segmentBackground = false;
    else if (raw === '--force-auto-skin') opts.forceAutoSkin = true;
    else if (raw === '--no-animations') opts.includeAnimations = false;
    else if (raw === '--xl') opts.xl = true;
    else if (raw === '--back') opts.back = takeVal('--back');
    else if (raw === '--pareto') {
      if (eqVal !== null) {
        if (!PARETO_PROFILES.includes(eqVal)) {
          throw new Error(`Invalid --pareto "${eqVal}". Expected: ${PARETO_PROFILES.join(', ')}`);
        }
        opts.pareto = eqVal;
      } else {
        const next = argv[i + 1];
        if (!next || next.startsWith('-')) {
          opts.pareto = 'knee';
        } else if (PARETO_PROFILES.includes(next)) {
          opts.pareto = next;
          i++;
        } else if (/[./\\]/.test(next)) {
          // Do not swallow positional image path following bare --pareto
          opts.pareto = 'knee';
        } else {
          throw new Error(`Invalid --pareto "${next}". Expected: ${PARETO_PROFILES.join(', ')}`);
        }
      }
    }
    else if (raw === '--preset') opts.preset = takeVal('--preset');
    else if (raw === '--mode') opts.mode = takeVal('--mode');
    else if (raw === '--skeleton') opts.skeleton = takeVal('--skeleton');
    else if (raw === '--resolution' || raw === '-r') opts.resolution = takeNum(raw, 12, 192, true);
    else if (raw === '--depth') opts.depthScale = takeNum('--depth', 0, 2);
    else if (raw === '--thickness') opts.thickness = takeNum('--thickness', 0.005, 1);
    else if (raw === '--normal-strength') opts.normalStrength = takeNum('--normal-strength', 0, 12);
    else if (raw === '--roughness') opts.roughness = takeNum('--roughness', 0.05, 0.99);
    else if (raw === '--metallic') opts.metallic = takeNum('--metallic', 0, 1);
    else if (raw === '--bg-threshold') opts.bgThreshold = takeNum('--bg-threshold', 4, 180);
    else if (raw === '--layers') opts.layers = takeNum('--layers', 2, 8, true);
    else if (raw === '--slices') opts.slices = takeNum('--slices', 4, 48, true);
    else if (raw === '--name') opts.name = takeVal('--name');
    else if (raw === '--out' || raw === '-o') opts.outHtml = takeVal(raw);
    else if (raw === '--glb') opts.outGlb = takeVal('--glb');
    else if (raw === '--obj') opts.outObj = takeVal('--obj');
    else if (raw === '--code') opts.outCode = takeVal('--code');
    else if (raw === '--three') opts.outThree = takeVal('--three');
    else if (!raw.startsWith('-')) {
      if (opts.input !== null) throw new Error(`Unexpected extra positional argument: "${raw}"`);
      opts.input = raw;
    } else {
      throw new Error(`Unknown option: ${raw}`);
    }
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || (!opts.input && !opts.preset)) {
    printHelp();
    process.exit(opts.help ? 0 : 1);
  }
  if (opts.input && opts.preset) {
    throw new Error('Cannot specify both an input file and --preset');
  }
  if (opts.preset && !ALL_CLI_PRESETS.includes(opts.preset)) {
    throw new Error(`Invalid --preset "${opts.preset}". Expected: ${ALL_CLI_PRESETS.join(', ')}`);
  }
  if (opts.mode !== null && !IMG_TO_VAEKTOR_MODES.includes(opts.mode)) {
    throw new Error(`Invalid --mode "${opts.mode}". Expected: ${IMG_TO_VAEKTOR_MODES.join(', ')}`);
  }
  if (!CLI_SKELETONS.includes(opts.skeleton)) {
    throw new Error(`Invalid --skeleton "${opts.skeleton}". Expected: ${CLI_SKELETONS.join(', ')}`);
  }

  let xlAccelerator = null;
  if (opts.xl) {
    const wasmBytes = await fs.readFile(path.join(REPO_ROOT, 'docs', 'vaektor-xl-holostack.wasm'));
    xlAccelerator = await loadHoloStackXl(wasmBytes);
  }

  const isGlbInput = Boolean(opts.input && /\.glb$/i.test(opts.input));
  let asset;
  let sourceLabel;
  let paretoSummary = null;

  if (isGlbInput) {
    const glbBuf = await fs.readFile(opts.input);
    const glbBytes = new Uint8Array(glbBuf.buffer, glbBuf.byteOffset, glbBuf.byteLength);
    sourceLabel = opts.input;
    if (!opts.name) opts.name = path.basename(opts.input, path.extname(opts.input));
    asset = adaptModelToVaektorRig(glbBytes, {
      name: opts.name,
      forceAutoSkin: opts.forceAutoSkin,
      xlAccelerator,
    });
  } else {
    let img;
    let backImage = null;
    let resolvedSkeleton = opts.skeleton;
    if (opts.input) {
      img = await loadImageFileRGBA(opts.input);
      sourceLabel = opts.input;
      if (!opts.name) opts.name = path.basename(opts.input, path.extname(opts.input));
    } else if (RIGMESH_ASSET_PRESETS[opts.preset]) {
      const def = RIGMESH_ASSET_PRESETS[opts.preset];
      img = await loadImageFileRGBA(path.join(REPO_ROOT, def.front));
      img.name = def.name;
      img.suggestedMode = def.suggestedMode;
      img.defaultSegmentBackground = true;
      if (!opts.back && def.back) {
        backImage = await loadImageFileRGBA(path.join(REPO_ROOT, def.back));
      }
      if (resolvedSkeleton === 'auto') resolvedSkeleton = def.skeletonType;
      sourceLabel = `preset:${opts.preset}`;
      if (!opts.name) opts.name = def.name;
    } else {
      img = createPresetImage(opts.preset, Math.max(96, opts.resolution));
      sourceLabel = `preset:${opts.preset}`;
      if (!opts.name) opts.name = img.name;
    }
    if (opts.back) {
      backImage = await loadImageFileRGBA(opts.back);
    }

    const baseOpts = {
      name: opts.name,
      skeletonType: resolvedSkeleton,
      resolution: opts.resolution,
      depthScale: opts.depthScale,
      thickness: opts.thickness,
      normalStrength: opts.normalStrength,
      roughness: opts.roughness,
      metallic: opts.metallic,
      invertDepth: opts.invertDepth,
      bgThreshold: opts.bgThreshold,
      layers: opts.layers,
      slices: opts.slices,
      backImage,
      xlAccelerator,
      segmentBackground: opts.segmentBackground !== undefined
        ? opts.segmentBackground
        : (img.defaultSegmentBackground !== false),
    };

    if (opts.pareto) {
      const pRes = selectParetoOptimal(img, opts.pareto, baseOpts);
      asset = pRes.asset;
      paretoSummary = {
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
      const mode = opts.mode ?? (backImage ? 'articulated' : (img.suggestedMode ?? 'relief'));
      asset = imgToVaektor(img, { ...baseOpts, mode });
    }
  }

  const written = [];
  if (!opts.outHtml && !opts.outGlb && !opts.outObj && !opts.outCode && !opts.outThree && !opts.json) {
    opts.outHtml = `${asset.slug}-vaektor.html`;
  }

  async function writeFileEnsured(target, content) {
    const abs = path.resolve(target);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, content);
    written.push(abs);
  }

  const exportTargets = [
    [opts.outHtml, 'html'],
    [opts.outGlb, 'glb'],
    [opts.outObj, 'obj'],
    [opts.outCode, 'esm'],
    [opts.outThree, 'three-js'],
  ];
  for (const [target, fmt] of exportTargets) {
    if (target) {
      await writeFileEnsured(target, exportAsset(asset, fmt, {
        name: asset.name,
        metallic: opts.metallic,
        roughness: opts.roughness,
        includeAnimations: opts.includeAnimations,
      }));
    }
  }

  const rigMeta = asset.mesh?.rigMeta || (asset.rig ? { boneCount: asset.rig.boneCount } : null);
  const summary = {
    source: sourceLabel,
    name: asset.name,
    mode: asset.mode,
    meshGrid: [asset.width, asset.height],
    vertices: asset.stats.vertices,
    triangles: asset.stats.triangles,
    bytes: asset.stats.bytes ?? 0,
    bounds: asset.bounds,
    palette: asset.analysis?.palette ?? [],
    foregroundRatio: Number((asset.analysis?.foregroundRatio ?? 1).toFixed(4)),
    xlSimd: Boolean(xlAccelerator),
    written,
  };
  if (rigMeta) summary.rigMeta = rigMeta;
  if (paretoSummary) summary.pareto = paretoSummary;

  if (opts.json) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(`ImgToVÆKTOR: ${asset.name} (${asset.mode}${xlAccelerator ? ', XL SIMD128' : ''})`);
    console.log(`  Grid:     ${asset.width}x${asset.height} · ${asset.stats.vertices.toLocaleString()} verts · ${asset.stats.triangles.toLocaleString()} tris`);
    if (rigMeta) {
      console.log(`  RigMesh:  ${rigMeta.boneCount} bones · ${rigMeta.submeshCount ?? 1} parts · ${rigMeta.jointCapCount ?? 0} joint caps · back=${Boolean(rigMeta.hasBackView)}`);
    }
    if (paretoSummary) {
      console.log(`  Pareto:   ${paretoSummary.profile} -> ${paretoSummary.chosen.id} (fidelity ${paretoSummary.chosen.fidelity}, ${paretoSummary.frontierCount}/${paretoSummary.evaluatedCount} non-dominated in ${paretoSummary.elapsedMs}ms)`);
    }
    if (summary.palette.length) console.log(`  Palette:  ${summary.palette.join(' ')}`);
    for (const f of written) console.log(`  Wrote:    ${f}`);
  }
}

main().catch((err) => {
  console.error(`[imgtovaektor] ${err.message}`);
  process.exit(1);
});
