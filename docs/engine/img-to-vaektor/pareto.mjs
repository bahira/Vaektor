// Multi-Objective Pareto Frontier Solver for ImgToVÆKTOR (SRP + DIP).
// Optimizes (fidelity ↑, triangles ↓, bytes ↓) across (mode, resolution) configurations.

import { clamp, imageSourceToRGBA } from './analyzer.mjs';

const DEFAULT_OBJECTIVES = Object.freeze([
  Object.freeze({ key: 'fidelity', goal: 'max' }),
  Object.freeze({ key: 'triangles', goal: 'min' }),
  Object.freeze({ key: 'bytes', goal: 'min' }),
]);

function assertGoal(goal) {
  if (goal !== 'max' && goal !== 'min') {
    throw new RangeError(`Invalid Pareto objective goal "${goal}" (expected "max" or "min")`);
  }
}

/**
 * Returns true iff `other` Pareto-dominates `candidate`:
 * finite values, at least as good on all objectives, strictly better on at least one.
 */
export function isParetoDominated(candidate, other, objectives = DEFAULT_OBJECTIVES) {
  let strictlyBetter = false;
  for (const { key, goal } of objectives) {
    assertGoal(goal);
    const a = Number(candidate[key]);
    const b = Number(other[key]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
    if (goal === 'max') {
      if (b < a) return false;
      if (b > a) strictlyBetter = true;
    } else {
      if (b > a) return false;
      if (b < a) strictlyBetter = true;
    }
  }
  return strictlyBetter;
}

function objectiveSignature(item, objectives) {
  return objectives.map(({ key }) => Number(item[key]).toPrecision(12)).join('|');
}

/**
 * Partition candidates into exact non-dominated Pareto `frontier` and `dominated`.
 * Drops non-finite entries into `dominated` and deduplicates exact objective ties.
 */
export function filterParetoFrontier(candidates, objectives = DEFAULT_OBJECTIVES) {
  for (const { goal } of objectives) assertGoal(goal);
  const valid = [];
  const dominated = [];
  for (const c of candidates) {
    const ok = objectives.every(({ key }) => Number.isFinite(Number(c[key])));
    if (!ok) dominated.push({ ...c, dominatedBy: 'non-finite' });
    else valid.push(c);
  }

  const frontier = [];
  const seenSigs = new Map();
  for (let i = 0; i < valid.length; i++) {
    const c = valid[i];
    let domBy = -1;
    for (let j = 0; j < valid.length; j++) {
      if (i === j) continue;
      if (isParetoDominated(c, valid[j], objectives)) {
        domBy = j;
        break;
      }
    }
    if (domBy >= 0) {
      dominated.push({ ...c, dominatedBy: valid[domBy].id ?? domBy });
      continue;
    }
    const sig = objectiveSignature(c, objectives);
    if (seenSigs.has(sig)) {
      dominated.push({ ...c, dominatedBy: seenSigs.get(sig) });
      continue;
    }
    seenSigs.set(sig, c.id ?? i);
    frontier.push({ ...c });
  }

  const firstKey = objectives[0]?.key ?? 'triangles';
  frontier.sort((a, b) => {
    if (Number.isFinite(a.triangles) && Number.isFinite(b.triangles) && a.triangles !== b.triangles) {
      return a.triangles - b.triangles;
    }
    if (Number.isFinite(a.fidelity) && Number.isFinite(b.fidelity) && b.fidelity !== a.fidelity) {
      return b.fidelity - a.fidelity;
    }
    return Number(a[firstKey]) - Number(b[firstKey]);
  });
  return { frontier, dominated };
}

/**
 * Deterministic structural fidelity score in [0, 1] using EFFECTIVE geometric resolution
 * (independent of raw triangle bloat so greedy quad merging never lowers fidelity).
 */
export function scoreReconstructionFidelity(analysis, _stats, mode, resolution, srcMaxDim = 160) {
  const effectiveRes = mode === 'pbr-card'
    ? 24
    : (mode === 'voxel'
      ? Math.min(resolution, 48)
      : (mode === 'voxel-tomo'
        ? Math.min(resolution, 56)
        : Math.min(resolution, Math.max(12, srcMaxDim))));
  const resScore = clamp(Math.sqrt(effectiveRes / Math.max(24, srcMaxDim)), 0.15, 1.0);
  const contrastScore = clamp((analysis.contrast ?? 0.2) * 2.2, 0.25, 1.0);
  const isCutout = Boolean(analysis.hasAlpha) || (analysis.foregroundRatio ?? 1) < 0.85;

  let modeFit = 0.80;
  if (mode === 'pbr-card') {
    modeFit = isCutout ? 0.54 : 0.72;
  } else if (mode === 'relief') {
    modeFit = isCutout ? 0.78 : 0.96;
  } else if (mode === 'extrude') {
    modeFit = isCutout ? 0.98 : 0.76;
  } else if (mode === 'depth-layers') {
    modeFit = isCutout ? 0.86 : 0.91;
  } else if (mode === 'voxel') {
    modeFit = isCutout ? 0.90 : 0.78;
  } else if (mode === 'holostack') {
    modeFit = isCutout ? 0.99 : 0.90;
  } else if (mode === 'voxel-tomo') {
    modeFit = isCutout ? 0.94 : 0.80;
  } else if (mode === 'articulated') {
    modeFit = isCutout ? 0.96 : 0.88;
  }

  const raw = resScore * 0.48 + modeFit * 0.44 + contrastScore * 0.08;
  return Number(clamp(raw, 0.05, 1.0).toFixed(4));
}

function normalizeProfileKey(profile) {
  const p = String(profile || 'knee').toLowerCase();
  if (p === 'lightweight' || p === 'light') return { pickKey: 'lightweight', canonical: 'lightweight' };
  if (p === 'high-fidelity' || p === 'highfidelity' || p === 'ultra' || p === 'quality') {
    return { pickKey: 'highFidelity', canonical: 'high-fidelity' };
  }
  return { pickKey: 'knee', canonical: 'knee' };
}

function pickFrontierExtremes(frontier) {
  if (frontier.length === 0) return { lightweight: null, knee: null, highFidelity: null };

  let lightweight = frontier[0];
  let highFidelity = frontier[0];
  let minF = Infinity, maxF = -Infinity;
  let minT = Infinity, maxT = -Infinity;
  let minB = Infinity, maxB = -Infinity;

  for (const c of frontier) {
    if (c.triangles < lightweight.triangles
      || (c.triangles === lightweight.triangles && c.bytes < lightweight.bytes)
      || (c.triangles === lightweight.triangles && c.bytes === lightweight.bytes && c.fidelity > lightweight.fidelity)) {
      lightweight = c;
    }
    if (c.fidelity > highFidelity.fidelity
      || (c.fidelity === highFidelity.fidelity && c.triangles < highFidelity.triangles)
      || (c.fidelity === highFidelity.fidelity && c.triangles === highFidelity.triangles && c.bytes < highFidelity.bytes)) {
      highFidelity = c;
    }
    if (c.fidelity < minF) minF = c.fidelity;
    if (c.fidelity > maxF) maxF = c.fidelity;
    if (c.triangles < minT) minT = c.triangles;
    if (c.triangles > maxT) maxT = c.triangles;
    if (c.bytes < minB) minB = c.bytes;
    if (c.bytes > maxB) maxB = c.bytes;
  }

  const spanF = maxF - minF;
  const spanT = maxT - minT;
  const spanB = maxB - minB;

  let knee = frontier[0];
  let bestDist = Infinity;
  for (const c of frontier) {
    // Symmetric zero-span guard: no artificial 1.0 penalty on 1-point or equal-fidelity frontiers
    const df = spanF > 1e-12 ? (maxF - c.fidelity) / spanF : 0;
    const dt = spanT > 0 ? (c.triangles - minT) / spanT : 0;
    const db = spanB > 0 ? (c.bytes - minB) / spanB : 0;
    const d = Math.hypot(df * 1.15, dt, db * 0.7);
    if (d < bestDist || (d === bestDist && c.triangles < knee.triangles)) {
      bestDist = d;
      knee = c;
    }
  }
  return { lightweight, knee, highFidelity };
}

/**
 * Evaluate candidate (mode, resolution) configurations using an injected DIP pipeline
 * (pre-normalizes image once; ISP fast mode skips PBR textures & turntable).
 */
export function computeParetoFrontier(imageInput, opts = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const pipeline = opts.pipeline;
  if (!pipeline || typeof pipeline.convert !== 'function') {
    throw new TypeError('computeParetoFrontier requires opts.pipeline with convert()');
  }

  const resolutions = Array.isArray(opts.resolutions) && opts.resolutions.length > 0
    ? opts.resolutions
    : [24, 48, 80];
  const dynamicModes = pipeline.strategies?.ids?.();
  const modes = Array.isArray(opts.modes) && opts.modes.length > 0
    ? opts.modes
    : (dynamicModes && dynamicModes.length > 0 ? Array.from(dynamicModes) : ['pbr-card', 'relief', 'extrude', 'depth-layers', 'voxel']);
  const objectives = opts.objectives ?? DEFAULT_OBJECTIVES;

  const rawCandidates = Array.isArray(opts.candidates) && opts.candidates.length > 0
    ? opts.candidates
    : modes.flatMap((mode) => (mode === 'pbr-card'
      ? [{ mode, resolution: resolutions[0] }] // pbr-card is resolution-invariant (12 tris)
      : resolutions.map((resolution) => ({ mode, resolution }))));

  // Clamp & deduplicate candidate (mode, resolution) pairs before evaluating
  const seenSpecs = new Set();
  const candidates = [];
  for (const spec of rawCandidates) {
    const mode = pipeline.strategies?.has?.(spec.mode)
      ? spec.mode
      : (pipeline.strategies?.has?.('relief') ? 'relief' : (dynamicModes?.[0] ?? spec.mode));
    const rRaw = Number.isFinite(spec.resolution) ? Math.round(spec.resolution) : 48;
    const resolution = clamp(rRaw, 12, 192);
    const key = `${mode}@${resolution}`;
    if (seenSpecs.has(key)) continue;
    seenSpecs.add(key);
    candidates.push({ mode, resolution });
  }

  // Pre-normalize source image once instead of N times
  const maxRes = candidates.reduce((m, c) => Math.max(m, c.resolution), 64);
  const srcRawW = imageInput?.naturalWidth || imageInput?.videoWidth || imageInput?.width || 128;
  const srcRawH = imageInput?.naturalHeight || imageInput?.videoHeight || imageInput?.height || 128;
  const srcMaxDim = Math.max(srcRawW, srcRawH);
  const normalized = imageSourceToRGBA(imageInput, Math.max(256, maxRes));

  const evaluated = [];
  for (const spec of candidates) {
    const asset = pipeline.convert(normalized, {
      ...opts,
      mode: spec.mode,
      resolution: spec.resolution,
      skipTextures: true,
      skipTurntable: true,
    });
    const fidelity = scoreReconstructionFidelity(asset.analysis, asset.stats, asset.mode, asset.options.resolution, srcMaxDim);
    evaluated.push({
      id: `${asset.mode}@${asset.options.resolution}`,
      mode: asset.mode,
      resolution: asset.options.resolution,
      vertices: asset.stats.vertices,
      triangles: asset.stats.triangles,
      bytes: asset.stats.bytes,
      fidelity,
      foregroundRatio: Number(asset.analysis.foregroundRatio.toFixed(4)),
    });
  }

  const { frontier, dominated } = filterParetoFrontier(evaluated, objectives);
  const picks = pickFrontierExtremes(frontier);
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    frontier,
    dominated,
    picks,
    evaluatedCount: evaluated.length,
    elapsedMs: Number((t1 - t0).toFixed(2)),
    objectives: objectives.map((o) => ({ ...o })),
  };
}

/**
 * Select a Pareto-optimal configuration ('lightweight' | 'knee' | 'high-fidelity')
 * and materialize the full asset (with PBR textures + SE(3) turntable poses).
 */
export function selectParetoOptimal(imageInput, profile = 'knee', opts = {}) {
  const pipeline = opts.pipeline;
  if (!pipeline || typeof pipeline.convert !== 'function') {
    throw new TypeError('selectParetoOptimal requires opts.pipeline with convert()');
  }
  const { pickKey, canonical } = normalizeProfileKey(profile);
  const result = computeParetoFrontier(imageInput, opts);
  if (result.frontier.length === 0) {
    throw new RangeError('Pareto frontier is empty: no valid candidates found');
  }
  const chosen = result.picks[pickKey] ?? result.frontier[0];
  const asset = pipeline.convert(imageInput, {
    ...opts,
    mode: chosen.mode,
    resolution: chosen.resolution,
    skipTextures: false,
    skipTurntable: false,
  });
  return {
    profile: canonical,
    chosen,
    frontier: result.frontier,
    dominated: result.dominated,
    picks: result.picks,
    evaluatedCount: result.evaluatedCount,
    elapsedMs: result.elapsedMs,
    asset,
  };
}
