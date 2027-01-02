// VÆKTOR Visual Oracle — Zero-dependency frame photometry auditor, grounding checker,
// and 8 calibrated physically-based Look Presets (inspired by RaySynapse look/agent workflows).
// Pure isomorphic ESM: zero `node:` built-ins, zero external deps, zero `../release/` imports.

export const LOOK_PRESETS = Object.freeze({
  afternoon: Object.freeze({
    id: 'afternoon',
    label: 'Afternoon',
    sunAzim: 0.78,
    sunElev: 0.56,
    sunColor: Object.freeze([1.38, 1.24, 1.06]),
    skyTop: Object.freeze([0.07, 0.16, 0.34]),
    skyHorizon: Object.freeze([0.36, 0.44, 0.54]),
    fogCol: Object.freeze([0.16, 0.21, 0.27]),
    fogDensity: 0.011,
    rimCol: Object.freeze([0.48, 0.74, 1.0]),
    accentEmissive: Object.freeze([1.1, 0.68, 0.32]),
    exposure: 1.08,
    bloomTight: 0.14,
    bloomWide: 0.08,
    grade: 'neutral',
    wetness: 0.18,
  }),
  golden: Object.freeze({
    id: 'golden',
    label: 'Golden',
    sunAzim: 1.28,
    sunElev: 0.22,
    sunColor: Object.freeze([1.68, 1.02, 0.56]),
    skyTop: Object.freeze([0.05, 0.11, 0.26]),
    skyHorizon: Object.freeze([0.58, 0.31, 0.19]),
    fogCol: Object.freeze([0.24, 0.15, 0.13]),
    fogDensity: 0.015,
    rimCol: Object.freeze([1.18, 0.54, 0.18]),
    accentEmissive: Object.freeze([1.65, 0.62, 0.18]),
    exposure: 1.16,
    bloomTight: 0.16,
    bloomWide: 0.11,
    grade: 'warm',
    wetness: 0.28,
  }),
  overcast: Object.freeze({
    id: 'overcast',
    label: 'Overcast',
    sunAzim: 0.35,
    sunElev: 0.88,
    sunColor: Object.freeze([0.78, 0.82, 0.88]),
    skyTop: Object.freeze([0.16, 0.18, 0.21]),
    skyHorizon: Object.freeze([0.34, 0.36, 0.39]),
    fogCol: Object.freeze([0.21, 0.23, 0.25]),
    fogDensity: 0.018,
    rimCol: Object.freeze([0.52, 0.58, 0.66]),
    accentEmissive: Object.freeze([0.65, 0.72, 0.78]),
    exposure: 1.28,
    bloomTight: 0.08,
    bloomWide: 0.06,
    grade: 'neutral',
    wetness: 0.62,
  }),
  dusk: Object.freeze({
    id: 'dusk',
    label: 'Dusk',
    sunAzim: -1.18,
    sunElev: 0.14,
    sunColor: Object.freeze([1.22, 0.62, 0.44]),
    skyTop: Object.freeze([0.025, 0.045, 0.12]),
    skyHorizon: Object.freeze([0.28, 0.16, 0.26]),
    fogCol: Object.freeze([0.09, 0.075, 0.13]),
    fogDensity: 0.018,
    rimCol: Object.freeze([0.38, 0.72, 1.15]),
    accentEmissive: Object.freeze([1.55, 0.48, 0.22]),
    exposure: 1.28,
    bloomTight: 0.16,
    bloomWide: 0.12,
    grade: 'cinematic',
    wetness: 0.52,
  }),
  night: Object.freeze({
    id: 'night',
    label: 'Night',
    sunAzim: -0.72,
    sunElev: 0.44,
    sunColor: Object.freeze([0.42, 0.58, 0.92]),
    skyTop: Object.freeze([0.008, 0.016, 0.042]),
    skyHorizon: Object.freeze([0.045, 0.075, 0.14]),
    fogCol: Object.freeze([0.02, 0.032, 0.055]),
    fogDensity: 0.020,
    rimCol: Object.freeze([0.22, 0.82, 1.15]),
    accentEmissive: Object.freeze([1.85, 0.52, 0.12]),
    exposure: 1.38,
    bloomTight: 0.16,
    bloomWide: 0.14,
    grade: 'cyber',
    wetness: 0.68,
  }),
  fog: Object.freeze({
    id: 'fog',
    label: 'Fog',
    sunAzim: 0.92,
    sunElev: 0.34,
    sunColor: Object.freeze([1.08, 1.04, 0.94]),
    skyTop: Object.freeze([0.11, 0.15, 0.18]),
    skyHorizon: Object.freeze([0.32, 0.36, 0.37]),
    fogCol: Object.freeze([0.22, 0.25, 0.26]),
    fogDensity: 0.042,
    rimCol: Object.freeze([0.55, 0.72, 0.74]),
    accentEmissive: Object.freeze([1.15, 0.78, 0.36]),
    exposure: 1.18,
    bloomTight: 0.12,
    bloomWide: 0.12,
    grade: 'cool',
    wetness: 0.55,
  }),
  snow: Object.freeze({
    id: 'snow',
    label: 'Snow',
    sunAzim: 0.65,
    sunElev: 0.46,
    sunColor: Object.freeze([1.32, 1.36, 1.48]),
    skyTop: Object.freeze([0.08, 0.16, 0.34]),
    skyHorizon: Object.freeze([0.52, 0.62, 0.74]),
    fogCol: Object.freeze([0.36, 0.44, 0.54]),
    fogDensity: 0.015,
    rimCol: Object.freeze([0.55, 0.82, 1.15]),
    accentEmissive: Object.freeze([0.32, 0.95, 1.45]),
    exposure: 0.96,
    bloomTight: 0.10,
    bloomWide: 0.06,
    grade: 'cool',
    wetness: 0.12,
  }),
  noon: Object.freeze({
    id: 'noon',
    label: 'Noon',
    sunAzim: 0.24,
    sunElev: 1.24,
    sunColor: Object.freeze([1.56, 1.48, 1.32]),
    skyTop: Object.freeze([0.08, 0.22, 0.52]),
    skyHorizon: Object.freeze([0.44, 0.54, 0.66]),
    fogCol: Object.freeze([0.26, 0.30, 0.34]),
    fogDensity: 0.009,
    rimCol: Object.freeze([0.85, 0.82, 0.72]),
    accentEmissive: Object.freeze([1.15, 0.88, 0.52]),
    exposure: 0.98,
    bloomTight: 0.11,
    bloomWide: 0.06,
    grade: 'warm',
    wetness: 0.04,
  }),
});

export const LOOK_PRESET_IDS = Object.freeze(Object.keys(LOOK_PRESETS));

export function getLookPreset(id) {
  const key = String(id || '').toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(LOOK_PRESETS, key)) {
    throw new RangeError(`Unknown look preset "${id}". Valid: ${LOOK_PRESET_IDS.join(', ')}`);
  }
  return LOOK_PRESETS[key];
}

function round4(v) {
  return Math.round(v * 10000) / 10000;
}

/**
 * Computes Rec.709 luminance photometry statistics from an RGBA8 frame buffer
 * and emits self-healing VK-VIS-* diagnostic codes & actionable hints.
 */
export function analyzeFramePhotometry(rgba, width, height, opts = {}) {
  const w = width | 0;
  const h = height | 0;
  if (!rgba || w <= 0 || h <= 0 || rgba.length < w * h * 4) {
    throw new RangeError('analyzeFramePhotometry: invalid RGBA buffer or dimensions');
  }
  const stride = Math.max(1, (opts.stride | 0) || Math.max(1, Math.floor(Math.sqrt((w * h) / 65536))));
  const maxBlackPct = opts.maxBlackPct ?? 85;
  const maxWhitePct = opts.maxWhitePct ?? 18;
  const minContrast = opts.minContrast ?? 0.045;
  const minColorSpread = opts.minColorSpread ?? 0.008;

  const lums = [];
  let sumY = 0;
  let sumY2 = 0;
  let blackCount = 0;
  let whiteCount = 0;
  let spreadSum = 0;

  for (let y = 0; y < h; y += stride) {
    const rowOff = y * w * 4;
    for (let x = 0; x < w; x += stride) {
      const o = rowOff + x * 4;
      const r = rgba[o] / 255;
      const g = rgba[o + 1] / 255;
      const b = rgba[o + 2] / 255;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      lums.push(lum);
      sumY += lum;
      sumY2 += lum * lum;
      if (lum < 0.015) blackCount++;
      if (lum > 0.985) whiteCount++;
      const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
      const mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
      spreadSum += mx - mn;
    }
  }

  const n = Math.max(1, lums.length);
  lums.sort((a, b) => a - b);
  const mean = sumY / n;
  const variance = Math.max(0, sumY2 / n - mean * mean);
  const luminanceStd = Math.sqrt(variance);
  const dark = lums[Math.floor((n - 1) * 0.10)];
  const middle = lums[Math.floor((n - 1) * 0.50)];
  const bright = lums[Math.floor((n - 1) * 0.90)];
  const blackPct = (blackCount / n) * 100;
  const whitePct = (whiteCount / n) * 100;
  const colorSpread = spreadSum / n;

  const codes = [];
  const hints = [];
  if (blackPct > maxBlackPct) {
    codes.push('VK-VIS-BLACK-FRAME');
    hints.push(`Frame is ${blackPct.toFixed(1)}% black — verify resize()/framebuffer dimensions, camera target, and light intensity.`);
  }
  if (whitePct > maxWhitePct) {
    codes.push('VK-VIS-BLOWN-WHITE');
    hints.push(`${whitePct.toFixed(1)}% pixels clipped white — lower exposure, bloom strength (<=0.16), or specular intensity.`);
  }
  if (luminanceStd < minContrast) {
    codes.push('VK-VIS-LOW-CONTRAST');
    hints.push(`Low luminance contrast (std=${luminanceStd.toFixed(3)}) — deepen ambient/IBL fill or shift sun angle off camera axis.`);
  }
  if (colorSpread < minColorSpread) {
    codes.push('VK-VIS-MONOCHROME');
    hints.push(`Very low color separation (${colorSpread.toFixed(4)}) — differentiate key sun and shadow/sky fill temperatures.`);
  }

  return {
    width: w,
    height: h,
    sampleCount: n,
    mean: round4(mean),
    dark: round4(dark),
    middle: round4(middle),
    bright: round4(bright),
    blackPct: round4(blackPct),
    whitePct: round4(whitePct),
    colorSpread: round4(colorSpread),
    luminanceStd: round4(luminanceStd),
    codes,
    hints,
    pass: codes.length === 0,
  };
}

/**
 * Audits object grounding against a terrain height function or constant Y floor.
 * Detects floating objects (VK-GEO-FLOATING) and overly sunken objects (VK-GEO-SUNKEN).
 */
export function auditSceneGrounding(items, groundHeightFnOrNum = 0, opts = {}) {
  const list = Array.isArray(items) ? items : [];
  const groundFn = typeof groundHeightFnOrNum === 'function'
    ? groundHeightFnOrNum
    : () => Number(groundHeightFnOrNum) || 0;
  const maxFloatGap = opts.maxFloatGap ?? 0.08;
  const maxSinkRatio = opts.maxSinkRatio ?? 0.65;

  const floating = [];
  const sunken = [];
  let maxGap = 0;
  let maxPenetration = 0;
  let groundedCount = 0;

  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    if (!it) continue;
    const id = String(it.id ?? i);
    const x = it.x ?? (it.pos ? it.pos[0] : 0);
    const z = it.z ?? (it.pos ? it.pos[2] : 0);
    const minY = it.minY !== undefined ? it.minY : ((it.pos ? it.pos[1] : 0) - (it.halfHeight ?? 0));
    const maxY = it.maxY !== undefined ? it.maxY : ((it.pos ? it.pos[1] : 0) + (it.halfHeight ?? 0));
    const height = Math.max(1e-4, maxY - minY);
    const groundY = groundFn(x, z);
    const gap = minY - groundY;

    if (gap > maxFloatGap) {
      floating.push({ id, x: round4(x), z: round4(z), gap: round4(gap), groundY: round4(groundY) });
      if (gap > maxGap) maxGap = gap;
    } else if (gap < 0) {
      const pen = -gap;
      if (pen > maxPenetration) maxPenetration = pen;
      if (pen / height > maxSinkRatio) {
        sunken.push({ id, x: round4(x), z: round4(z), penetration: round4(pen), ratio: round4(pen / height) });
      } else {
        groundedCount++;
      }
    } else {
      groundedCount++;
    }
  }

  const codes = [];
  const hints = [];
  if (floating.length > 0) {
    codes.push('VK-GEO-FLOATING');
    hints.push(`${floating.length} object(s) float above ground (max gap ${maxGap.toFixed(3)}m) — check SE(3) V(phi)^-1 translation or minY grounding.`);
  }
  if (sunken.length > 0) {
    codes.push('VK-GEO-SUNKEN');
    hints.push(`${sunken.length} object(s) sink past ${(maxSinkRatio * 100).toFixed(0)}% of height (max ${maxPenetration.toFixed(3)}m).`);
  }

  return {
    total: list.length,
    groundedCount,
    floating,
    sunken,
    maxGap: round4(maxGap),
    maxPenetration: round4(maxPenetration),
    codes,
    hints,
    pass: codes.length === 0,
  };
}

/**
 * Combined Visual Oracle report evaluating both frame photometry and scene grounding.
 */
export function evaluateVisualOracle({ rgba = null, width = 0, height = 0, items = null, groundY = 0, opts = {} } = {}) {
  const photometry = rgba && width > 0 && height > 0
    ? analyzeFramePhotometry(rgba, width, height, opts.photometry || opts)
    : null;
  const grounding = Array.isArray(items)
    ? auditSceneGrounding(items, groundY, opts.grounding || opts)
    : null;
  const codes = [
    ...(photometry ? photometry.codes : []),
    ...(grounding ? grounding.codes : []),
  ];
  const hints = [
    ...(photometry ? photometry.hints : []),
    ...(grounding ? grounding.hints : []),
  ];
  return {
    ok: codes.length === 0,
    photometry,
    grounding,
    codes,
    hints,
  };
}

/**
 * Statically audits single-file/showcase HTML for Grok-5 craft invariants & anti-patterns.
 * Pure string analysis (zero DOM / Node deps).
 */
export function auditCraftHtml(htmlSource = '', opts = {}) {
  const src = String(htmlSource ?? '');
  const checks = [];
  const defects = [];
  const warnings = [];

  const record = (id, ok, severity, message, fix) => {
    checks.push({ id, ok, severity, message });
    if (!ok) {
      const entry = { id, severity, message, fix };
      if (severity === 'defect') defects.push(entry);
      else warnings.push(entry);
    }
  };

  // 1. external-cdn (defect)
  const cdnMatch = src.match(/https?:\/\/[^\s"'<>)]*(?:cdn\.|unpkg|jsdelivr|fonts\.googleapis|pexels|cdnjs)[^\s"'<>)]*/i);
  record(
    'external-cdn',
    !cdnMatch,
    'defect',
    cdnMatch ? `External CDN/asset URL found: ${cdnMatch[0]}` : 'Zero external CDN URLs.',
    'Inline all assets/scripts/styles and use local/system font stacks.'
  );

  // 2. reduced-motion (defect)
  const hasReducedMotion = /prefers-reduced-motion/i.test(src);
  record(
    'reduced-motion',
    hasReducedMotion,
    'defect',
    hasReducedMotion ? 'Respects prefers-reduced-motion.' : 'Missing prefers-reduced-motion handling.',
    'Add @media (prefers-reduced-motion: reduce) CSS and matchMedia guard in JS.'
  );

  // 3. visibility-pause (defect)
  const hasVisPause = /\b(?:visibilitychange|pagehide)\b/.test(src);
  record(
    'visibility-pause',
    hasVisPause,
    'defect',
    hasVisPause ? 'Handles visibilitychange/pagehide lifecycle pause.' : 'Missing visibilitychange/pagehide pause handler.',
    'Pause rAF loops on visibilitychange (document.hidden) and pagehide; resume on pageshow/visible.'
  );

  // 4. webgl-context-loss (defect if WebGL used)
  const usesWebGL = /getContext\s*\(\s*['"]webgl2?['"]|\bcreateGL2\s*\(/i.test(src);
  const hasContextLost = /webglcontextlost/i.test(src);
  record(
    'webgl-context-loss',
    !usesWebGL || hasContextLost,
    'defect',
    !usesWebGL
      ? 'No WebGL context detected (n/a).'
      : (hasContextLost ? 'Handles webglcontextlost recovery/fallback.' : 'Uses WebGL without webglcontextlost handler.'),
    'Listen for webglcontextlost (call e.preventDefault()), restore on webglcontextrestored, or swap via cloneNode(false) to Canvas2D.'
  );

  // 5. dpr-cap (warning if devicePixelRatio used uncapped)
  const usesDpr = /\bdevicePixelRatio\b/.test(src);
  const hasDprCap = /Math\.min\s*\([^)]*devicePixelRatio/i.test(src)
    || /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:window\.)?devicePixelRatio[\s\S]{0,160}Math\.min\s*\([^)]*\1\b/i.test(src);
  record(
    'dpr-cap',
    !usesDpr || hasDprCap,
    'warning',
    !usesDpr
      ? 'No devicePixelRatio usage detected.'
      : (hasDprCap ? 'devicePixelRatio is capped via Math.min.' : 'devicePixelRatio used without Math.min cap.'),
    'Cap DPR via Math.min(window.devicePixelRatio || 1, isCoarse ? 1.5 : 2.0).'
  );

  // 6. canvas-filter-blur (defect)
  const filterBlurMatch = src.match(/\.filter\s*=\s*['"`][^'"`]*blur/i);
  record(
    'canvas-filter-blur',
    !filterBlurMatch,
    'defect',
    filterBlurMatch ? `Safari-hazardous Canvas2D filter blur found: ${filterBlurMatch[0]}` : "No Canvas2D ctx.filter = 'blur(...)' hazard.",
    'Replace ctx.filter blur with generateMipBlurRGBA() or multi-pass box/shader blur.'
  );

  // 7. forced-reflow (warning)
  const styleThenRead = /\.style\.[^\n;]{1,80}[;\n][\s\S]{0,140}\.(?:offsetWidth|offsetHeight)\b/.test(src);
  const offsetReads = (src.match(/\.(?:offsetWidth|offsetHeight)\b/g) || []).length;
  const hasForcedReflow = styleThenRead || offsetReads >= 3;
  record(
    'forced-reflow',
    !hasForcedReflow,
    'warning',
    hasForcedReflow ? `Potential forced layout reflow detected (${offsetReads} offsetWidth/offsetHeight reads).` : 'No forced reflow pattern detected.',
    'Batch layout reads before style writes or cache element dimensions via ResizeObserver.'
  );

  // 8. uncaught-audio-resume (warning)
  let uncaughtResume = false;
  const resumeRe = /\.resume\s*\(/g;
  let rm;
  while ((rm = resumeRe.exec(src)) !== null) {
    const after = src.slice(rm.index, rm.index + 80);
    const before = src.slice(Math.max(0, rm.index - 120), rm.index);
    if (!/\.catch\s*\(/.test(after) && !/\btry\s*\{/.test(before)) {
      uncaughtResume = true;
      break;
    }
  }
  record(
    'uncaught-audio-resume',
    !uncaughtResume,
    'warning',
    uncaughtResume ? 'Found .resume() call without .catch() or surrounding try block.' : 'No uncaught .resume() calls.',
    'Guard AudioContext resume with ac.resume().catch(() => {}) inside user-gesture handlers.'
  );

  // 9. unguarded-localstorage (warning)
  let unguardedStorage = false;
  const lsRe = /\blocalStorage\./g;
  let lm;
  while ((lm = lsRe.exec(src)) !== null) {
    const before = src.slice(Math.max(0, lm.index - 240), lm.index);
    if (!/\btry\s*\{/.test(before)) {
      unguardedStorage = true;
      break;
    }
  }
  record(
    'unguarded-localstorage',
    !unguardedStorage,
    'warning',
    unguardedStorage ? 'Found localStorage access without nearby try/catch guard.' : 'localStorage access guarded or absent.',
    'Wrap all localStorage getItem/setItem/removeItem calls in try/catch.'
  );

  // 10. unseeded-random (warning)
  const randCount = (src.match(/\bMath\.random\s*\(/g) || []).length;
  const hasSeededHelper = /\b(?:mulberry32|xorshift|sfc32|seed)\b/i.test(src);
  const unseeded = randCount > 0 && !hasSeededHelper;
  record(
    'unseeded-random',
    !unseeded,
    'warning',
    unseeded ? `Found ${randCount} Math.random() call(s) without a seeded PRNG helper.` : (randCount === 0 ? 'Zero Math.random() calls.' : 'Seeded PRNG helper present alongside randomness.'),
    'Use a deterministic seeded PRNG (mulberry32/xorshift/sfc32) for reproducible renders.'
  );

  // 11. viewport-fit (warning)
  const hasViewportFit = /viewport-fit\s*=\s*cover/i.test(src);
  const has100dvh = /\b100dvh\b/i.test(src);
  const viewportOk = hasViewportFit && has100dvh;
  const missingVp = [!hasViewportFit ? 'viewport-fit=cover' : '', !has100dvh ? '100dvh' : ''].filter(Boolean).join(' and ');
  record(
    'viewport-fit',
    viewportOk,
    'warning',
    viewportOk ? 'Includes viewport-fit=cover and 100dvh.' : `Missing ${missingVp}.`,
    'Set meta viewport with viewport-fit=cover and size root container to height: 100dvh.'
  );

  const rawScore = 100 - defects.length * 18 - warnings.length * 6;
  const score = Math.max(0, Math.min(100, rawScore));
  const ok = defects.length === 0;
  const summary = `${ok ? 'PASS' : 'FAIL'} ${score}/100 (${defects.length} defect${defects.length === 1 ? '' : 's'}, ${warnings.length} warning${warnings.length === 1 ? '' : 's'})`;

  return {
    ok,
    score,
    checks,
    defects,
    warnings,
    summary,
  };
}

/**
 * Audits a batch of HTML documents ({ name, html }) against craft invariants.
 * Returns aggregate pass/fail counts, average score, per-file results, and ok flag.
 */
export function auditHtmlDirectoryBatch(entries = [], opts = {}) {
  const list = Array.isArray(entries) ? entries : [];
  const results = [];
  let passCount = 0;
  let scoreSum = 0;

  for (let i = 0; i < list.length; i++) {
    const entry = list[i] || {};
    const name = String(entry.name ?? `entry_${i}`);
    const html = entry.html ?? '';
    const audit = auditCraftHtml(html, opts);
    if (audit.ok) passCount++;
    scoreSum += audit.score;
    results.push({ name, ...audit });
  }

  const total = results.length;
  const failCount = total - passCount;
  const avgScore = total > 0 ? round4(scoreSum / total) : 0;

  return {
    total,
    passCount,
    failCount,
    avgScore,
    results,
    ok: failCount === 0,
  };
}
