// ATELIER VÆKTOR — Main Application Controller
// Orchestrates Raw WebGL2 + Canvas2D fallback, procedural Web Audio foley,
// bounded-RAM simulation kernels (with optional zero-import XL WASM32 SIMD128),
// lifecycle governance, accessibility, persistence, and window.__atelier QA hook.

import { createFoleySynth } from '../engine/foley-synth.mjs';
import {
  CRAFT_PALETTES,
  buildCraftCSS,
  buildGrainDataURI,
  createLifecycleController,
  createSafeStorage,
  swapCanvasTo2D
} from '../engine/craft-tokens.mjs';
import {
  createBoidsState,
  stepBoids,
  createWaveField,
  splatWaveImpulse,
  stepWaveField,
  createGrayScottState,
  stepGrayScott,
  chladniField,
  createChladniGrains,
  stepChladniGrains,
  loadCraftXl
} from '../engine/sim-kernels.mjs';
import {
  contrastRatioWCAG,
  rgbToOklab,
  projectEnvToSH9,
  evalSH9Irradiance
} from '../engine/color-lighting.mjs';
import { createAtelierGL2 } from './gl-modes.mjs';
import { createAtelierCanvas2D } from './canvas2d-fallback.mjs';

const VALID_MODES = ['pond', 'iridescent', 'chladni'];
const TOD_LIST = ['dawn', 'noon', 'dusk', 'lantern'];
const RD_PRESETS = ['coral', 'mitosis', 'spots'];

const MODE_META = {
  pond: {
    palette: 'sumi-ink',
    title: 'Still Pond — Caustic Sanctuary',
    desc: 'Chromatic Voronoi caustics refract through a live CFL-clamped 2D wave-equation heightfield over procedural river pebbles while koi glide under O(N) spatial counting-sort boids.',
    entitiesLabel: '24 koi · 64² wave'
  },
  iridescent: {
    palette: 'museum-paper',
    title: 'Iridescent Lab — Thin-Film & Morphogenesis',
    desc: 'Raymarched soap-glass cluster shaded with 6-wavelength Snell thin-film interference (410–670 nm) suspended above a ceramic plinth embossed by live Gray-Scott reaction-diffusion.',
    entitiesLabel: '64² RD · 4 SDF orbs'
  },
  chladni: {
    palette: 'celestial-brass',
    title: 'Resonance Plate — Acoustic Brass & Kintsugi',
    desc: 'Oxidized brushed-brass modal plate mended with a molten-gold kintsugi seam, gathering 12,000 golden silica sand grains along Chladni standing-wave nodal contours.',
    entitiesLabel: '12,000 grains'
  }
};

function estimateChladniHz(n, m, plateShape) {
  if (plateShape === 'square') {
    return Math.round(28 + 10.6 * (n * n + m * m));
  }
  return Math.round(24 + 11.88 * (n * n + m * m));
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function populateReticleTicks() {
  const g = document.getElementById('reticleTicks');
  if (!g) return;
  const ns = 'http://www.w3.org/2000/svg';
  const cx = 300;
  const cy = 300;
  for (let deg = 0; deg < 360; deg += 5) {
    const rad = ((deg - 90) * Math.PI) / 180;
    const isMajor = deg % 30 === 0;
    const isMid = deg % 10 === 0;
    const r0 = isMajor ? 255 : isMid ? 260 : 263.5;
    const r1 = 268;
    const line = document.createElementNS(ns, 'line');
    line.setAttribute('x1', (cx + Math.cos(rad) * r0).toFixed(2));
    line.setAttribute('y1', (cy + Math.sin(rad) * r0).toFixed(2));
    line.setAttribute('x2', (cx + Math.cos(rad) * r1).toFixed(2));
    line.setAttribute('y2', (cy + Math.sin(rad) * r1).toFixed(2));
    line.setAttribute('stroke-opacity', isMajor ? '0.58' : isMid ? '0.32' : '0.18');
    line.setAttribute('stroke-width', isMajor ? '1.1' : '0.65');
    g.appendChild(line);
  }
}

function hexToRgbBytes(hex) {
  const clean = String(hex || '').trim().replace(/^#/, '');
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) || 0,
      parseInt(clean[1] + clean[1], 16) || 0,
      parseInt(clean[2] + clean[2], 16) || 0
    ];
  }
  if (clean.length >= 6) {
    return [
      parseInt(clean.slice(0, 2), 16) || 0,
      parseInt(clean.slice(2, 4), 16) || 0,
      parseInt(clean.slice(4, 6), 16) || 0
    ];
  }
  return [12, 13, 16];
}

function hexToRgba(hex, alpha) {
  const [r, g, b] = hexToRgbBytes(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function formatOklch(hex) {
  const [r, g, b] = hexToRgbBytes(hex);
  const [L, a, ob] = rgbToOklab(r / 255, g / 255, b / 255, { srgb: true });
  const c = Math.hypot(a, ob);
  let h = (Math.atan2(ob, a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return `oklch(${L.toFixed(2)} ${c.toFixed(2)} ${Math.round(h)}°)`;
}

function sampleModeEnv(mode, tod) {
  if (mode === 'pond') {
    if (tod === 'dawn') {
      return (d) => {
        const up = clamp(d[1] * 0.5 + 0.5, 0, 1);
        const sun = Math.pow(Math.max(0, d[0] * 0.65 + d[1] * 0.45 + d[2] * 0.60), 6);
        return [0.22 + 0.72 * up + 0.9 * sun, 0.28 + 0.44 * up + 0.6 * sun, 0.30 + 0.32 * up + 0.4 * sun];
      };
    }
    if (tod === 'dusk') {
      return (d) => {
        const up = clamp(d[1] * 0.5 + 0.5, 0, 1);
        const sun = Math.pow(Math.max(0, -d[0] * 0.62 + d[1] * 0.38 + d[2] * 0.62), 6);
        return [0.14 + 0.40 * up + 0.8 * sun, 0.12 + 0.26 * up + 0.4 * sun, 0.22 + 0.38 * up + 0.3 * sun];
      };
    }
    if (tod === 'lantern') {
      return (d) => {
        const low = clamp(1 - d[1], 0, 1);
        const glow = Math.pow(Math.max(0, d[2] * 0.7 + d[0] * 0.2), 4);
        return [0.06 + 0.72 * glow + 0.08 * low, 0.10 + 0.38 * glow + 0.06 * low, 0.14 + 0.14 * glow + 0.08 * low];
      };
    }
    return (d) => {
      const up = clamp(d[1] * 0.5 + 0.5, 0, 1);
      const sun = Math.pow(Math.max(0, d[0] * 0.38 + d[1] * 0.52 + d[2] * 0.76), 6);
      return [0.14 + 0.58 * up + 0.7 * sun, 0.34 + 0.58 * up + 0.7 * sun, 0.32 + 0.54 * up + 0.65 * sun];
    };
  }
  if (mode === 'iridescent') {
    return (d) => {
      const up = clamp(d[1] * 0.5 + 0.5, 0, 1);
      const boxA = Math.pow(Math.max(0, d[0] * 0.65 + d[1] * 0.75 + d[2] * 0.35), 8);
      const boxB = Math.pow(Math.max(0, -d[0] * 0.78 + d[1] * 0.42 + d[2] * 0.45), 8);
      return [0.12 + 0.24 * up + 1.0 * boxA + 0.5 * boxB, 0.14 + 0.28 * up + 0.96 * boxA + 0.7 * boxB, 0.22 + 0.38 * up + 0.9 * boxA + 1.0 * boxB];
    };
  }
  return (d) => {
    const up = clamp(d[1] * 0.5 + 0.5, 0, 1);
    const key = Math.pow(Math.max(0, -d[0] * 0.45 + d[1] * 0.65 + d[2] * 0.6), 5);
    return [0.18 + 0.32 * up + 1.05 * key, 0.13 + 0.24 * up + 0.78 * key, 0.08 + 0.14 * up + 0.34 * key];
  };
}

function injectCraftTokens(paletteId) {
  const key = CRAFT_PALETTES && CRAFT_PALETTES[paletteId] ? paletteId : 'sumi-ink';
  let styleEl = document.getElementById('craft-tokens-injected');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'craft-tokens-injected';
    document.head.appendChild(styleEl);
  }
  try {
    styleEl.textContent = buildCraftCSS({
      palette: key,
      scope: '#stage',
      includeReset: false,
      includeFoil: false
    });
  } catch {
    // Non-fatal fallback to baseline style.css tokens
  }
}

function applyPaletteOverrideCSS(paletteId, isOverride) {
  const root = document.documentElement;
  const key = CRAFT_PALETTES && CRAFT_PALETTES[paletteId] ? paletteId : 'sumi-ink';
  const pal = CRAFT_PALETTES[key];
  root.dataset.palette = key;
  if (!isOverride || !pal) {
    root.removeAttribute('data-palette-mode');
    ['--at-bg', '--at-surface', '--at-surface-solid', '--at-ink', '--at-ink-muted', '--at-accent', '--at-accent-ink', '--at-border', '--at-border-strong'].forEach((prop) => {
      root.style.removeProperty(prop);
    });
    return;
  }
  const isLight = pal.mode === 'light';
  const accentInk = contrastRatioWCAG(pal.accent, '#0c0d10') >= contrastRatioWCAG(pal.accent, '#fbf8f2')
    ? '#0c0d10'
    : '#fbf8f2';
  root.dataset.paletteMode = pal.mode;
  root.style.setProperty('--at-bg', pal.bg);
  root.style.setProperty('--at-surface', hexToRgba(pal.surface, isLight ? 0.86 : 0.76));
  root.style.setProperty('--at-surface-solid', hexToRgba(pal.surface, 0.96));
  root.style.setProperty('--at-ink', pal.ink);
  root.style.setProperty('--at-ink-muted', pal.inkMuted);
  root.style.setProperty('--at-accent', pal.accent);
  root.style.setProperty('--at-accent-ink', accentInk);
  root.style.setProperty('--at-border', pal.border);
  root.style.setProperty('--at-border-strong', hexToRgba(pal.ink, isLight ? 0.34 : 0.42));
}

function applyGrainTexture() {
  const el = document.getElementById('grainOverlay');
  if (!el) return;
  try {
    const uri = buildGrainDataURI('paper', 0.055, 180);
    if (uri) el.style.backgroundImage = `url("${uri}")`;
  } catch {
    // Optional decorative overlay
  }
}

(function boot() {
  const storage = createSafeStorage('atelier-vaektor');
  const urlParams = new URLSearchParams(window.location.search);

  const queryMode = urlParams.get('mode');
  const queryFallback = urlParams.get('fallback');
  const queryHud = urlParams.get('hud');
  const queryTod = urlParams.get('time');
  const queryPreset = urlParams.get('preset');
  const queryN = parseInt(urlParams.get('n') || '', 10);
  const queryM = parseInt(urlParams.get('m') || '', 10);
  const queryPlate = urlParams.get('plate');
  const queryPalette = urlParams.get('palette');
  const queryPanel = urlParams.get('panel');
  const validPaletteOverride = queryPalette && CRAFT_PALETTES && CRAFT_PALETTES[queryPalette] ? queryPalette : null;

  const state = {
    mode: VALID_MODES.includes(queryMode)
      ? queryMode
      : VALID_MODES.includes(storage.get('mode', 'pond'))
        ? storage.get('mode', 'pond')
        : 'pond',
    tod: TOD_LIST.includes(queryTod)
      ? queryTod
      : TOD_LIST.includes(storage.get('tod', 'noon'))
        ? storage.get('tod', 'noon')
        : 'noon',
    rdPreset: RD_PRESETS.includes(queryPreset)
      ? queryPreset
      : RD_PRESETS.includes(storage.get('rdPreset', 'coral'))
        ? storage.get('rdPreset', 'coral')
        : 'coral',
    filmThickness: clamp(Number(storage.get('filmThickness', 440)) || 440, 180, 980),
    waveDamping: clamp(Number(storage.get('waveDamping', 0.992)) || 0.992, 0.960, 0.997),
    rdSpeed: clamp(Number(storage.get('rdSpeed', 4)) || 4, 0, 10),
    chladniN: Number.isFinite(queryN) ? clamp(queryN, 1, 9) : clamp(Number(storage.get('chladniN', 3)) || 3, 1, 9),
    chladniM: Number.isFinite(queryM) ? clamp(queryM, 1, 9) : clamp(Number(storage.get('chladniM', 5)) || 5, 1, 9),
    plateShape: queryPlate === 'square' || queryPlate === 'circle'
      ? queryPlate
      : storage.get('plateShape', 'circle') === 'square' ? 'square' : 'circle',
    muted: Boolean(storage.get('muted', false)),
    masterGain: clamp(Number(storage.get('masterGain', 0.55)) || 0.55, 0, 1),
    orbitYaw: 0.35,
    orbitPitch: 0.14,
    pulse: 0.32,
    chladniExcitation: 0.55,
    hudVisible: queryHud !== '0',
    paletteOverride: validPaletteOverride,
    specsOpen: queryPanel === 'specs',
    drawerOpen: queryPanel === 'specs'
  };

  // Simulation state (bounded typed-array arenas, pre-warmed for alive Frame 1)
  const sim = {
    boids: createBoidsState(24, { width: 10, height: 6, depth: 10, cellSize: 1.5, seed: 101 }),
    wave: createWaveField(64, 64),
    rd: createGrayScottState(64, 64, state.rdPreset, 7),
    grains: createChladniGrains(12000, 37096),
    xl: null,
    simBackend: 'js',
    physicsWasm: { loaded: false, url: null, byteLength: 0, imports: 0, exports: [] }
  };

  // Pre-warm simulations so Frame 1 is immediately rich and sculptural
  for (let i = 0; i < 65; i++) {
    stepBoids(sim.boids, 0.032, { maxSpeed: 1.85, separationDist: 1.05, neighborDist: 2.6 });
  }
  splatWaveImpulse(sim.wave, 0.36, 0.58, 0.065, 0.65);
  splatWaveImpulse(sim.wave, 0.66, 0.44, 0.055, 0.52);
  splatWaveImpulse(sim.wave, 0.50, 0.68, 0.048, 0.42);
  for (let i = 0; i < 22; i++) {
    stepWaveField(sim.wave, 0.025, { damping: state.waveDamping, waveSpeed: 0.42 });
  }
  // Seed smooth organic circular coral buds (zero boxy square corners on plinth/backdrop)
  function seedOrganicRD(rd) {
    const { width: w, height: h, u, v } = rd;
    u.fill(1.0);
    v.fill(0.0);
    const buds = [
      [0.50, 0.50, 5.5], [0.28, 0.34, 4.0], [0.72, 0.38, 4.2],
      [0.34, 0.72, 3.8], [0.68, 0.69, 4.4], [0.16, 0.56, 3.4],
      [0.84, 0.54, 3.5], [0.48, 0.20, 3.6], [0.54, 0.82, 3.7],
      [0.38, 0.44, 3.2], [0.62, 0.56, 3.1], [0.22, 0.18, 3.0],
      [0.78, 0.20, 3.2], [0.20, 0.82, 3.2], [0.82, 0.80, 3.1]
    ];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let m = 0;
        for (let b = 0; b < buds.length; b++) {
          let dx = Math.abs(x - buds[b][0] * w);
          let dy = Math.abs(y - buds[b][1] * h);
          if (dx > w * 0.5) dx = w - dx;
          if (dy > h * 0.5) dy = h - dy;
          const r = Math.hypot(dx, dy) / buds[b][2];
          if (r < 1.0) m = Math.max(m, 0.5 * (1 + Math.cos(r * Math.PI)));
        }
        if (m > 0.01) {
          const idx = y * w + x;
          u[idx] = 1.0 - 0.52 * m;
          v[idx] = 0.28 * m;
        }
      }
    }
    for (let i = 0; i < 12; i++) {
      stepGrayScott(rd, 64);
    }
  }

  seedOrganicRD(sim.rd);
  const simPlateMode = state.plateShape === 'square' ? 'square' : 'circular';
  for (let i = 0; i < 115; i++) {
    stepChladniGrains(sim.grains, 0.03, {
      n: state.chladniN,
      m: state.chladniM,
      mode: simPlateMode,
      excitation: 0.88 - (i / 115) * 0.68,
      damping: 0.84
    });
  }

  // Optional zero-import XL WASM32 SIMD128 acceleration load (non-blocking)
  Promise.resolve()
    .then(() => loadCraftXl('./vaektor-craft-xl.wasm'))
    .then((xl) => {
      if (xl && xl.backend) {
        sim.xl = xl;
        sim.simBackend = xl.backend;
        updateTelemetryDOM();
      }
    })
    .catch(() => {
      sim.simBackend = 'js';
    });

  // Optional zero-import Physics XL WASM32 SIMD128 status probe (../ -> ./)
  (async function probePhysicsXl() {
    const candidates = [];
    try { candidates.push(new URL('../vaektor-physics-xl.wasm', import.meta.url).href); } catch {}
    candidates.push('./vaektor-physics-xl.wasm');
    for (let i = 0; i < candidates.length; i++) {
      try {
        const res = await fetch(candidates[i]);
        if (!res.ok) continue;
        const buf = await res.arrayBuffer();
        const mod = await WebAssembly.compile(buf);
        const imps = WebAssembly.Module.imports(mod);
        const exps = WebAssembly.Module.exports(mod).map((e) => e.name);
        sim.physicsWasm = {
          loaded: true,
          url: candidates[i],
          byteLength: buf.byteLength,
          imports: imps.length,
          exports: exps
        };
        updateSpecsPanel();
        return;
      } catch {
        // Try next candidate or stay gracefully unloaded
      }
    }
    sim.physicsWasm = { loaded: false, url: null, byteLength: 0, imports: 0, exports: [] };
    updateSpecsPanel();
  })();

  // Procedural audio foley engine (strictly gesture-gated, rejected promises swallowed)
  const foley = createFoleySynth({ seed: 1337, maxVoices: 12, masterGain: state.masterGain });
  foley.setMuted(state.muted);

  function gainScale() {
    return clamp(state.masterGain / 0.55, 0, 1.5);
  }

  function syncAudioBeds() {
    if (!foley.isUnlocked || state.muted) {
      foley.setBed('water-bed', 0);
      foley.setBed('wind-bed', 0);
      foley.setBed('chladni-drone', 0);
      return;
    }
    const g = gainScale();
    if (state.mode === 'pond') {
      foley.setBed('water-bed', 0.24 * g);
      foley.setBed('wind-bed', 0.06 * g);
      foley.setBed('chladni-drone', 0);
    } else if (state.mode === 'iridescent') {
      foley.setBed('water-bed', 0);
      foley.setBed('wind-bed', 0.14 * g);
      foley.setBed('chladni-drone', 0);
    } else {
      foley.setBed('water-bed', 0);
      foley.setBed('wind-bed', 0.04 * g);
      foley.setBed('chladni-drone', 0.16 * g);
    }
  }

  function unlockAudioOnce() {
    if (!foley.isSupported) return;
    if (!foley.isUnlocked) {
      Promise.resolve(foley.unlock()).then(() => syncAudioBeds()).catch(() => {});
    }
  }

  // Canvas & Dual Renderer initialization (WebGL2 primary + safe Canvas2D failover)
  let canvas = document.getElementById('atelierCanvas');
  let renderer = null;
  let force2D = queryFallback === '2d';
  let contextLostCount = 0;

  function bindCanvasEvents(target) {
    target.addEventListener('webglcontextlost', handleContextLost, { passive: false });
    target.addEventListener('webglcontextrestored', handleContextRestored);
    target.addEventListener('pointerdown', onPointerDown);
    target.addEventListener('pointermove', onPointerMove);
    target.addEventListener('pointerup', onPointerUp);
    target.addEventListener('pointercancel', onPointerUp);
  }

  function initRenderer(use2D) {
    if (renderer) {
      try { renderer.dispose(); } catch {}
      renderer = null;
    }
    if (use2D) {
      const swapped = swapCanvasTo2D(canvas);
      if (swapped && swapped.canvas && swapped.canvas !== canvas) {
        canvas = swapped.canvas;
        canvas.id = 'atelierCanvas';
        canvas.setAttribute('aria-label', 'Atelier Væktor live visual canvas');
        bindCanvasEvents(canvas);
      }
      renderer = createAtelierCanvas2D(canvas, sim);
    } else {
      try {
        renderer = createAtelierGL2(canvas, sim);
      } catch (err) {
        state.lastGlFallbackReason = err && err.message ? err.message : 'WebGL2 init failed';
        const swapped = swapCanvasTo2D(canvas);
        if (swapped && swapped.canvas && swapped.canvas !== canvas) {
          canvas = swapped.canvas;
          canvas.id = 'atelierCanvas';
          canvas.setAttribute('aria-label', 'Atelier Væktor live visual canvas');
          bindCanvasEvents(canvas);
        }
        renderer = createAtelierCanvas2D(canvas, sim);
      }
    }
    resizeCanvas();
    updateTelemetryDOM();
  }

  function handleContextLost(ev) {
    ev.preventDefault();
    contextLostCount++;
    if (renderer && renderer.backend === 'webgl2') {
      initRenderer(true);
      announce('WebGL2 context lost. Switched smoothly to Canvas2D renderer.');
    }
  }

  function handleContextRestored() {
    if (!force2D && renderer && renderer.backend === 'canvas2d') {
      updateTelemetryDOM();
    }
  }

  // Timing, DPR governor & lifecycle controller
  let simTime = 12.4;
  let frameCount = 0;
  let fpsSmooth = 60;
  let currentDpr = 1;
  let viewportW = window.innerWidth || 1280;
  let viewportH = window.innerHeight || 720;
  let lastTelUpdate = 0;
  let lastAmbientDrop = 0;

  function computeSafeDpr(w, h) {
    const isCoarse = Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    const cap = isCoarse ? 1.5 : 2.0;
    const capped = Math.min(window.devicePixelRatio || 1, cap);
    const maxPixels = 2073600;
    const px = Math.max(1, w * h * capped * capped);
    return px > maxPixels ? Math.max(1, Math.sqrt(maxPixels / Math.max(1, w * h))) : capped;
  }

  const lifecycle = createLifecycleController({
    idleMs: 12000,
    maxDprFine: 2.0,
    maxDprCoarse: 1.5,
    maxPixels: 2073600,
    dtMax: 0.05,
    onPause() {
      foley.setBed('water-bed', 0);
      foley.setBed('wind-bed', 0);
      updateTelemetryDOM();
    },
    onResume() {
      syncAudioBeds();
      updateTelemetryDOM();
    },
    onIdleChange() {
      updateTelemetryDOM();
    },
    onFrame(dt) {
      stepAndRender(dt);
    }
  });

  function resizeCanvas() {
    viewportW = Math.max(1, window.innerWidth || 1280);
    viewportH = Math.max(1, window.innerHeight || 720);
    const isCoarse = Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    currentDpr = typeof lifecycle.computeDpr === 'function'
      ? lifecycle.computeDpr(viewportW, viewportH, window.devicePixelRatio || 1, isCoarse)
      : computeSafeDpr(viewportW, viewportH);
    const bw = Math.max(1, Math.round(viewportW * currentDpr));
    const bh = Math.max(1, Math.round(viewportH * currentDpr));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    if (renderer) {
      renderer.resize(bw, bh, currentDpr);
    }
  }

  function renderParams() {
    return {
      todIndex: Math.max(0, TOD_LIST.indexOf(state.tod)),
      filmThickness: state.filmThickness,
      orbitYaw: state.orbitYaw,
      orbitPitch: state.orbitPitch,
      pulse: state.pulse,
      chladniN: state.chladniN,
      chladniM: state.chladniM,
      plateShape: state.plateShape
    };
  }

  function stepAndRender(rawDt) {
    const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0.016, 0.001, 0.05);
    const reduced = lifecycle.isReducedMotion();
    const effDt = reduced ? dt * 0.25 : dt;
    simTime += effDt;
    frameCount++;

    if (dt > 0.0005) {
      const inst = 1 / dt;
      fpsSmooth = fpsSmooth * 0.92 + Math.min(120, inst) * 0.08;
    }

    // Idle attract drift
    const attract = lifecycle.isAttractMode();
    if (state.mode === 'pond') {
      stepBoids(sim.boids, effDt * 0.95, { maxSpeed: 1.85, separationDist: 1.05, neighborDist: 2.6 });
      if (sim.xl && sim.xl.backend === 'xl-simd128') {
        const scaled = 0.42 * Math.min(1.5, effDt * 60);
        const c2 = Math.min(0.48, scaled * scaled);
        sim.xl.stepWave(sim.wave.prev, sim.wave.curr, sim.wave.next, sim.wave.width, sim.wave.height, c2, state.waveDamping);
        const tmp = sim.wave.prev;
        sim.wave.prev = sim.wave.curr;
        sim.wave.curr = sim.wave.next;
        sim.wave.next = tmp;
        sim.wave.time += effDt;
      } else {
        stepWaveField(sim.wave, effDt, { damping: state.waveDamping, waveSpeed: 0.42 });
      }
      // Occasional serene ambient droplet in attract/pond mode
      if (!reduced && simTime - lastAmbientDrop > (attract ? 2.4 : 4.2)) {
        lastAmbientDrop = simTime;
        const u = 0.2 + 0.6 * ((Math.sin(simTime * 1.73) * 0.5) + 0.5);
        const v = 0.2 + 0.6 * ((Math.cos(simTime * 2.11) * 0.5) + 0.5);
        splatWaveImpulse(sim.wave, u, v, 0.05, 0.32);
      }
    } else if (state.mode === 'iridescent') {
      if (state.rdSpeed > 0 && !reduced) {
        stepGrayScott(sim.rd, Math.max(1, Math.round(state.rdSpeed)));
      }
      if (!dragging && !reduced) {
        state.orbitYaw += effDt * (attract ? 0.22 : 0.09);
      }
    } else if (state.mode === 'chladni') {
      const exc = Math.max(0.06, state.chladniExcitation * (reduced ? 0.25 : 1.0));
      if (state.plateShape === 'square' && sim.xl && sim.xl.backend === 'xl-simd128') {
        sim.xl.stepChladni(sim.grains.px, sim.grains.py, sim.grains.vx, sim.grains.vy, sim.grains.count, state.chladniN, state.chladniM, effDt, exc, 0.85);
      } else {
        stepChladniGrains(sim.grains, effDt, {
          n: state.chladniN,
          m: state.chladniM,
          mode: state.plateShape === 'square' ? 'square' : 'circular',
          excitation: exc,
          damping: 0.85
        });
      }
      state.chladniExcitation = Math.max(0.08, state.chladniExcitation * Math.exp(-effDt * 0.95));
    }

    state.pulse *= Math.exp(-effDt * 2.1);
    if (state.pulse < 0.001) state.pulse = 0;

    if (renderer) {
      renderer.renderFrame(state.mode, simTime, renderParams());
    }

    if (performance.now() - lastTelUpdate > 450) {
      lastTelUpdate = performance.now();
      updateTelemetryDOM();
    }
  }

  // Interactive pointer controls
  let dragging = false;
  let pointerStartX = 0;
  let pointerStartY = 0;
  let lastRippleTime = 0;
  let lastSplashSound = 0;

  function triggerPulse(u = 0.5, v = 0.5) {
    unlockAudioOnce();
    lifecycle.notifyInteraction();
    state.pulse = 1.0;
    const g = gainScale();

    if (state.mode === 'pond') {
      splatWaveImpulse(sim.wave, clamp(u, 0.05, 0.95), clamp(v, 0.05, 0.95), 0.062, 0.72);
      if (performance.now() - lastSplashSound > 160) {
        lastSplashSound = performance.now();
        foley.trigger('koi-splash', { gain: 0.75 * g });
      }
    } else if (state.mode === 'iridescent') {
      foley.trigger(Math.sin(simTime) > 0 ? 'glass-ping' : 'music-box-tine', { gain: 0.78 * g });
    } else {
      state.chladniExcitation = 1.0;
      // Kick grains lightly into fresh vibration energy
      const n = state.chladniN;
      const m = state.chladniM;
      const plateMode = state.plateShape === 'square' ? 'square' : 'circular';
      const gx = sim.grains.px;
      const gy = sim.grains.py;
      const count = sim.grains.count || gx.length;
      for (let i = 0; i < count; i += 7) {
        const amp = Math.abs(chladniField(gx[i], gy[i], n, m, plateMode));
        if (amp > 0.06) {
          gx[i] = clamp(gx[i] + Math.sin(i * 12.9898 + simTime) * 0.035, -0.96, 0.96);
          gy[i] = clamp(gy[i] + Math.cos(i * 78.233 + simTime) * 0.035, -0.96, 0.96);
        }
      }
      foley.trigger('ceramic-crack', { gain: 0.55 * g });
      foley.trigger('chladni-drone', { gain: 0.72 * g, freq: estimateChladniHz(n, m, state.plateShape) * 0.5 });
    }
  }

  function onPointerDown(ev) {
    unlockAudioOnce();
    lifecycle.notifyInteraction();
    dragging = true;
    pointerStartX = ev.clientX;
    pointerStartY = ev.clientY;
    const rect = canvas.getBoundingClientRect();
    const u = (ev.clientX - rect.left) / Math.max(1, rect.width);
    const v = 1 - (ev.clientY - rect.top) / Math.max(1, rect.height);
    if (state.mode === 'pond' || state.mode === 'chladni') {
      triggerPulse(u, v);
    }
  }

  function onPointerMove(ev) {
    if (!dragging) return;
    lifecycle.notifyInteraction();
    const rect = canvas.getBoundingClientRect();
    const u = (ev.clientX - rect.left) / Math.max(1, rect.width);
    const v = 1 - (ev.clientY - rect.top) / Math.max(1, rect.height);

    if (state.mode === 'pond') {
      const now = performance.now();
      if (now - lastRippleTime > 55) {
        lastRippleTime = now;
        splatWaveImpulse(sim.wave, clamp(u, 0.04, 0.96), clamp(v, 0.04, 0.96), 0.045, 0.38);
      }
    } else if (state.mode === 'iridescent') {
      const dx = ev.clientX - pointerStartX;
      const dy = ev.clientY - pointerStartY;
      pointerStartX = ev.clientX;
      pointerStartY = ev.clientY;
      state.orbitYaw += dx * 0.008;
      state.orbitPitch = clamp(state.orbitPitch + dy * 0.006, -0.75, 0.75);
    } else if (state.mode === 'chladni') {
      state.chladniExcitation = Math.max(state.chladniExcitation, 0.48);
    }
  }

  function onPointerUp(ev) {
    if (!dragging) return;
    const moved = Math.hypot(ev.clientX - pointerStartX, ev.clientY - pointerStartY);
    dragging = false;
    if (state.mode === 'iridescent' && moved < 8) {
      triggerPulse(0.5, 0.5);
    }
  }

  // UI DOM sync
  const announceEl = document.getElementById('a11yAnnounce');
  function announce(msg) {
    if (announceEl) announceEl.textContent = msg;
  }

  function getActivePaletteId() {
    return state.paletteOverride || MODE_META[state.mode].palette;
  }

  function renderSH9Swatch(sh9) {
    const swatch = document.getElementById('sh9Swatch');
    if (!swatch || typeof swatch.getContext !== 'function') return;
    const ctx = swatch.getContext('2d');
    if (!ctx) return;
    const w = swatch.width || 64;
    const h = swatch.height || 64;
    const img = ctx.createImageData(w, h);
    const data = img.data;
    const halfW = w * 0.5;
    const halfH = h * 0.5;
    const rad = Math.min(halfW, halfH) - 1;
    for (let y = 0; y < h; y++) {
      const ny = -(y + 0.5 - halfH) / rad;
      for (let x = 0; x < w; x++) {
        const nx = (x + 0.5 - halfW) / rad;
        const r2 = nx * nx + ny * ny;
        const o = (y * w + x) * 4;
        if (r2 > 1.0) {
          data[o] = data[o + 1] = data[o + 2] = 0;
          data[o + 3] = 0;
          continue;
        }
        const nz = Math.sqrt(Math.max(0, 1 - r2));
        const irr = evalSH9Irradiance(sh9, nx, ny, nz);
        const r = clamp(Math.pow(irr[0] / (1 + irr[0]), 1 / 2.2), 0, 1);
        const g = clamp(Math.pow(irr[1] / (1 + irr[1]), 1 / 2.2), 0, 1);
        const b = clamp(Math.pow(irr[2] / (1 + irr[2]), 1 / 2.2), 0, 1);
        const edge = Math.min(1, (1 - Math.sqrt(r2)) * rad);
        data[o] = Math.round(r * 255);
        data[o + 1] = Math.round(g * 255);
        data[o + 2] = Math.round(b * 255);
        data[o + 3] = Math.round(edge * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  function updateSpecsPanel() {
    const palId = getActivePaletteId();
    const pal = (CRAFT_PALETTES && CRAFT_PALETTES[palId]) || CRAFT_PALETTES['sumi-ink'];
    const palNameEl = document.getElementById('specPaletteName');
    if (palNameEl) {
      palNameEl.textContent = `${pal.label}${state.paletteOverride ? ' (override)' : ''}`;
    }
    const gridEl = document.getElementById('specContrastGrid');
    if (gridEl) {
      gridEl.textContent = '';
      const checks = [
        ['ink / bg', pal.ink, pal.bg],
        ['muted / bg', pal.inkMuted, pal.bg],
        ['accent / bg', pal.accent, pal.bg],
        ['ink / surf', pal.ink, pal.surface]
      ];
      for (let i = 0; i < checks.length; i++) {
        const [label, fg, bg] = checks[i];
        const ratio = contrastRatioWCAG(fg, bg);
        const level = ratio >= 7 ? 'AAA' : ratio >= 4.5 ? 'AA' : ratio >= 3 ? 'AA-L' : 'LOW';
        const row = document.createElement('div');
        row.className = 'contrast-item';
        const chip = document.createElement('span');
        chip.className = 'contrast-chip';
        chip.style.background = fg;
        const name = document.createElement('span');
        name.textContent = `${label} · ${formatOklch(fg)}`;
        const val = document.createElement('span');
        val.textContent = `${ratio.toFixed(1)}:1`;
        const badge = document.createElement('span');
        badge.className = `contrast-badge${ratio < 4.5 ? ' is-fail' : ''}`;
        badge.textContent = level;
        row.appendChild(chip);
        row.appendChild(name);
        row.appendChild(val);
        row.appendChild(badge);
        gridEl.appendChild(row);
      }
    }
    const sh9 = projectEnvToSH9(sampleModeEnv(state.mode, state.tod), { samples: 64 });
    renderSH9Swatch(sh9);
    const sh9El = document.getElementById('specSh9Readout');
    if (sh9El) {
      sh9El.textContent = `L0 (${sh9[0].toFixed(2)}, ${sh9[1].toFixed(2)}, ${sh9[2].toFixed(2)})\nL1y (${sh9[3].toFixed(2)}, ${sh9[4].toFixed(2)}, ${sh9[5].toFixed(2)})`;
    }
    const physEl = document.getElementById('specPhysicsStatus');
    if (physEl) {
      physEl.textContent = sim.physicsWasm.loaded
        ? `Loaded · ${sim.physicsWasm.imports} imp · ${sim.physicsWasm.byteLength} B`
        : 'Optional (not loaded)';
    }
  }

  function setSpecsOpen(open) {
    state.specsOpen = Boolean(open);
    const panel = document.getElementById('specsPanel');
    const btn = document.getElementById('specsToggleBtn');
    if (panel) panel.hidden = !state.specsOpen;
    if (btn) btn.setAttribute('aria-expanded', String(state.specsOpen));
    if (state.specsOpen) updateSpecsPanel();
  }

  function exportSnapshotPNG() {
    try {
      if (renderer) renderer.renderFrame(state.mode, simTime, renderParams());
      const dataUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `atelier-vaektor-${state.mode}-${state.tod}.png`;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      announce(`Exported PNG snapshot for ${MODE_META[state.mode].title}`);
      return true;
    } catch {
      announce('PNG export unavailable in this context.');
      return false;
    }
  }

  function syncModeUI() {
    document.documentElement.dataset.mode = state.mode;
    document.body.dataset.mode = state.mode;
    document.body.dataset.time = state.tod;
    document.body.dataset.plate = state.plateShape;
    document.body.classList.toggle('hud-hidden', !state.hudVisible);

    const meta = MODE_META[state.mode];
    const activePaletteId = getActivePaletteId();
    injectCraftTokens(activePaletteId);
    applyPaletteOverrideCSS(activePaletteId, Boolean(state.paletteOverride));

    document.querySelectorAll('[data-mode-btn]').forEach((btn) => {
      const active = btn.dataset.modeBtn === state.mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    document.querySelectorAll('[data-dock]').forEach((group) => {
      group.classList.toggle('is-active', group.dataset.dock === state.mode);
    });
    document.querySelectorAll('[data-tod]').forEach((btn) => {
      const active = btn.dataset.tod === state.tod;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    document.querySelectorAll('[data-rd]').forEach((btn) => {
      const active = btn.dataset.rd === state.rdPreset;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    document.querySelectorAll('[data-plate]').forEach((btn) => {
      const active = btn.dataset.plate === state.plateShape;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    document.querySelectorAll('[data-nm]').forEach((btn) => {
      const active = btn.dataset.nm === `${state.chladniN},${state.chladniM}`;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    const titleEl = document.getElementById('drawerTitle');
    const descEl = document.getElementById('drawerDesc');
    if (titleEl) titleEl.textContent = meta.title;
    if (descEl) descEl.textContent = meta.desc;

    const thickSlider = document.getElementById('thicknessSlider');
    const thickOut = document.getElementById('thicknessReadout');
    if (thickSlider) thickSlider.value = String(state.filmThickness);
    if (thickOut) thickOut.textContent = `${state.filmThickness} nm`;

    const freqEl = document.getElementById('freqReadout');
    if (freqEl) freqEl.textContent = `${estimateChladniHz(state.chladniN, state.chladniM, state.plateShape)} Hz`;

    const nSlider = document.getElementById('modeNSlider');
    const mSlider = document.getElementById('modeMSlider');
    const nOut = document.getElementById('modeNReadout');
    const mOut = document.getElementById('modeMReadout');
    if (nSlider) nSlider.value = String(state.chladniN);
    if (mSlider) mSlider.value = String(state.chladniM);
    if (nOut) nOut.textContent = String(state.chladniN);
    if (mOut) mOut.textContent = String(state.chladniM);

    const waveSlider = document.getElementById('waveDampSlider');
    const waveOut = document.getElementById('waveDampReadout');
    if (waveSlider) waveSlider.value = state.waveDamping.toFixed(3);
    if (waveOut) waveOut.textContent = state.waveDamping.toFixed(3);

    const rdSlider = document.getElementById('rdSpeedSlider');
    const rdOut = document.getElementById('rdSpeedReadout');
    if (rdSlider) rdSlider.value = String(state.rdSpeed);
    if (rdOut) rdOut.textContent = `${state.rdSpeed}×`;

    const gainSlider = document.getElementById('gainSlider');
    const gainOut = document.getElementById('gainReadout');
    if (gainSlider) gainSlider.value = String(Math.round(state.masterGain * 100));
    if (gainOut) gainOut.textContent = `${Math.round(state.masterGain * 100)}%`;

    const audioBtn = document.getElementById('audioToggle');
    if (audioBtn) audioBtn.setAttribute('aria-pressed', String(state.muted));

    const backendBtn = document.getElementById('backendSwitchBtn');
    if (backendBtn && renderer) {
      backendBtn.textContent = renderer.backend === 'webgl2' ? 'Switch to Canvas2D' : 'Return to WebGL2';
    }

    syncAudioBeds();
    updateTelemetryDOM();
    updateSpecsPanel();
  }

  function updateTelemetryDOM() {
    const bEl = document.getElementById('telBackend');
    const sEl = document.getElementById('telSimBackend');
    const fEl = document.getElementById('telFps');
    const dEl = document.getElementById('telDpr');
    const eEl = document.getElementById('telEntities');
    const mEl = document.getElementById('telMotion');

    if (bEl && renderer) bEl.textContent = renderer.backend === 'webgl2' ? 'WebGL2 HDR' : 'Canvas2D';
    if (sEl) sEl.textContent = sim.simBackend === 'xl-simd128' ? 'XL SIMD128' : 'JS Kernel';
    if (fEl) fEl.textContent = `${Math.round(fpsSmooth)} fps`;
    if (dEl) dEl.textContent = `${currentDpr.toFixed(2)}×`;
    if (eEl) eEl.textContent = MODE_META[state.mode].entitiesLabel;
    if (mEl) mEl.textContent = lifecycle.isReducedMotion() ? 'Reduced' : lifecycle.isAttractMode() ? 'Attract' : 'Full';
  }

  function setMode(nextMode) {
    if (!VALID_MODES.includes(nextMode)) return;
    if (state.mode === nextMode) return;
    state.mode = nextMode;
    storage.set('mode', nextMode);
    foley.trigger('switch-click', { gain: 0.48 });
    syncModeUI();
    announce(`Switched to ${MODE_META[nextMode].title}`);
  }

  function setTimeOfDay(tod) {
    if (!TOD_LIST.includes(tod)) return;
    state.tod = tod;
    storage.set('tod', tod);
    foley.trigger('switch-click', { gain: 0.42 });
    syncModeUI();
  }

  function setRdPreset(preset) {
    if (!RD_PRESETS.includes(preset)) return;
    state.rdPreset = preset;
    storage.set('rdPreset', preset);
    sim.rd = createGrayScottState(64, 64, preset, 7 + RD_PRESETS.indexOf(preset) * 13);
    seedOrganicRD(sim.rd);
    foley.trigger('switch-click', { gain: 0.42 });
    syncModeUI();
  }

  function setChladni(n, m, plateShape) {
    state.chladniN = clamp(parseInt(n, 10) || state.chladniN, 1, 9);
    state.chladniM = clamp(parseInt(m, 10) || state.chladniM, 1, 9);
    if (plateShape === 'circle' || plateShape === 'square') {
      state.plateShape = plateShape;
      storage.set('plateShape', plateShape);
    }
    storage.set('chladniN', state.chladniN);
    storage.set('chladniM', state.chladniM);
    state.chladniExcitation = 0.92;
    state.pulse = 0.85;
    const simMode = state.plateShape === 'square' ? 'square' : 'circular';
    for (let i = 0; i < 42; i++) {
      stepChladniGrains(sim.grains, 0.03, {
        n: state.chladniN,
        m: state.chladniM,
        mode: simMode,
        excitation: 0.72 - (i / 42) * 0.42,
        damping: 0.84
      });
    }
    syncModeUI();
  }

  function setDrawerOpen(open) {
    state.drawerOpen = Boolean(open);
    const drawer = document.getElementById('infoDrawer');
    const toggle = document.getElementById('drawerToggle');
    if (drawer) {
      drawer.classList.toggle('is-open', state.drawerOpen);
      drawer.setAttribute('aria-hidden', String(!state.drawerOpen));
    }
    if (toggle) {
      toggle.setAttribute('aria-expanded', String(state.drawerOpen));
    }
  }

  // Bind UI controls
  document.querySelectorAll('[data-mode-btn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      unlockAudioOnce();
      setMode(btn.dataset.modeBtn);
    });
  });

  document.querySelectorAll('[data-tod]').forEach((btn) => {
    btn.addEventListener('click', () => {
      unlockAudioOnce();
      setTimeOfDay(btn.dataset.tod);
    });
  });

  document.querySelectorAll('[data-rd]').forEach((btn) => {
    btn.addEventListener('click', () => {
      unlockAudioOnce();
      setRdPreset(btn.dataset.rd);
    });
  });

  document.querySelectorAll('[data-plate]').forEach((btn) => {
    btn.addEventListener('click', () => {
      unlockAudioOnce();
      foley.trigger('switch-click', { gain: 0.42 });
      setChladni(state.chladniN, state.chladniM, btn.dataset.plate);
    });
  });

  document.querySelectorAll('[data-nm]').forEach((btn) => {
    btn.addEventListener('click', () => {
      unlockAudioOnce();
      const [n, m] = btn.dataset.nm.split(',');
      foley.trigger('ceramic-crack', { gain: 0.4 });
      foley.trigger('chladni-drone', { gain: 0.55, freq: estimateChladniHz(Number(n), Number(m), state.plateShape) * 0.5 });
      setChladni(n, m);
    });
  });

  document.querySelectorAll('[data-action="pulse"]').forEach((btn) => {
    btn.addEventListener('click', () => triggerPulse(0.5, 0.5));
  });

  const thickSlider = document.getElementById('thicknessSlider');
  if (thickSlider) {
    thickSlider.addEventListener('input', () => {
      state.filmThickness = clamp(Number(thickSlider.value) || 440, 180, 980);
      storage.set('filmThickness', state.filmThickness);
      const out = document.getElementById('thicknessReadout');
      if (out) out.textContent = `${state.filmThickness} nm`;
    });
  }

  const waveSlider = document.getElementById('waveDampSlider');
  if (waveSlider) {
    waveSlider.addEventListener('input', () => {
      state.waveDamping = clamp(Number(waveSlider.value) || 0.992, 0.960, 0.997);
      storage.set('waveDamping', state.waveDamping);
      const out = document.getElementById('waveDampReadout');
      if (out) out.textContent = state.waveDamping.toFixed(3);
    });
  }

  const rdSlider = document.getElementById('rdSpeedSlider');
  if (rdSlider) {
    rdSlider.addEventListener('input', () => {
      state.rdSpeed = clamp(Number(rdSlider.value) || 4, 0, 10);
      storage.set('rdSpeed', state.rdSpeed);
      const out = document.getElementById('rdSpeedReadout');
      if (out) out.textContent = `${state.rdSpeed}×`;
    });
  }

  const nSlider = document.getElementById('modeNSlider');
  const mSlider = document.getElementById('modeMSlider');
  if (nSlider) nSlider.addEventListener('input', () => setChladni(nSlider.value, state.chladniM));
  if (mSlider) mSlider.addEventListener('input', () => setChladni(state.chladniN, mSlider.value));

  const gainSlider = document.getElementById('gainSlider');
  if (gainSlider) {
    gainSlider.addEventListener('input', () => {
      state.masterGain = clamp(Number(gainSlider.value) / 100, 0, 1);
      storage.set('masterGain', state.masterGain);
      const out = document.getElementById('gainReadout');
      if (out) out.textContent = `${Math.round(state.masterGain * 100)}%`;
      if (state.masterGain > 0 && state.muted) {
        state.muted = false;
        foley.setMuted(false);
      }
      syncAudioBeds();
    });
  }

  const audioBtn = document.getElementById('audioToggle');
  if (audioBtn) {
    audioBtn.addEventListener('click', () => {
      unlockAudioOnce();
      state.muted = !state.muted;
      storage.set('muted', state.muted);
      foley.setMuted(state.muted);
      audioBtn.setAttribute('aria-pressed', String(state.muted));
      syncAudioBeds();
      announce(state.muted ? 'Audio muted' : 'Audio enabled');
    });
  }

  const drawerToggle = document.getElementById('drawerToggle');
  const drawerClose = document.getElementById('drawerClose');
  if (drawerToggle) drawerToggle.addEventListener('click', () => setDrawerOpen(!state.drawerOpen));
  if (drawerClose) drawerClose.addEventListener('click', () => setDrawerOpen(false));

  const backendBtn = document.getElementById('backendSwitchBtn');
  if (backendBtn) {
    backendBtn.addEventListener('click', () => {
      force2D = renderer && renderer.backend === 'webgl2';
      initRenderer(force2D);
      syncModeUI();
      announce(`Renderer switched to ${renderer.backend}`);
    });
  }

  const hudBtn = document.getElementById('hudToggleBtn');
  if (hudBtn) {
    hudBtn.addEventListener('click', () => {
      state.hudVisible = !state.hudVisible;
      document.body.classList.toggle('hud-hidden', !state.hudVisible);
      hudBtn.textContent = state.hudVisible ? 'Hide HUD (H)' : 'Show HUD (H)';
    });
  }

  const exportPngBtn = document.getElementById('exportPngBtn');
  if (exportPngBtn) {
    exportPngBtn.addEventListener('click', () => exportSnapshotPNG());
  }

  const specsToggleBtn = document.getElementById('specsToggleBtn');
  if (specsToggleBtn) {
    specsToggleBtn.addEventListener('click', () => setSpecsOpen(!state.specsOpen));
  }

  window.addEventListener('keydown', (ev) => {
    const tag = ev.target && ev.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (ev.key === '1') { unlockAudioOnce(); setMode('pond'); }
    else if (ev.key === '2') { unlockAudioOnce(); setMode('iridescent'); }
    else if (ev.key === '3') { unlockAudioOnce(); setMode('chladni'); }
    else if (!ev.ctrlKey && !ev.metaKey && !ev.altKey && (ev.key === 'e' || ev.key === 'E')) {
      ev.preventDefault();
      exportSnapshotPNG();
    } else if (ev.key === 'm' || ev.key === 'M') { audioBtn && audioBtn.click(); }
    else if (ev.key === 'h' || ev.key === 'H') {
      state.hudVisible = !state.hudVisible;
      document.body.classList.toggle('hud-hidden', !state.hudVisible);
      if (hudBtn) hudBtn.textContent = state.hudVisible ? 'Hide HUD (H)' : 'Show HUD (H)';
    } else if (ev.key === 'd' || ev.key === 'D' || ev.key === 'i' || ev.key === 'I') {
      setDrawerOpen(!state.drawerOpen);
    } else if (ev.key === 'Escape' && state.drawerOpen) {
      setDrawerOpen(false);
    } else if (ev.key === ' ' || ev.code === 'Space') {
      ev.preventDefault();
      triggerPulse(0.5, 0.5);
    }
  });

  window.addEventListener('resize', resizeCanvas);

  // Explicit defensive pagehide/visibilitychange hook mirroring lifecycle controller
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      foley.setBed('water-bed', 0);
      foley.setBed('wind-bed', 0);
      foley.setBed('chladni-drone', 0);
    } else {
      syncAudioBeds();
    }
  });
  window.addEventListener('pagehide', () => {
    foley.setBed('water-bed', 0);
    foley.setBed('wind-bed', 0);
    foley.setBed('chladni-drone', 0);
  });

  // Boot DOM, renderer, initial paint, and animation loop
  populateReticleTicks();
  applyGrainTexture();
  bindCanvasEvents(canvas);
  initRenderer(force2D);
  setSpecsOpen(state.specsOpen);
  setDrawerOpen(state.drawerOpen);
  syncModeUI();
  stepAndRender(0.016);
  lifecycle.start();

  // QA & Inspection Hook
  window.__atelier = {
    setMode(m) {
      setMode(m);
      stepAndRender(0.016);
      return state.mode;
    },
    getMode() {
      return state.mode;
    },
    setPalette(palId) {
      if (palId && CRAFT_PALETTES && CRAFT_PALETTES[palId]) {
        state.paletteOverride = palId;
      } else {
        state.paletteOverride = null;
      }
      syncModeUI();
      announce(`Palette set to ${getActivePaletteId()}`);
      return getActivePaletteId();
    },
    setSpecsOpen(open) {
      setSpecsOpen(open);
      if (open) setDrawerOpen(true);
      return state.specsOpen;
    },
    exportPNG() {
      return exportSnapshotPNG();
    },
    getBackend() {
      return renderer ? renderer.backend : 'none';
    },
    getSimBackend() {
      return sim.simBackend;
    },
    getStats() {
      return {
        mode: state.mode,
        palette: getActivePaletteId(),
        paletteOverride: state.paletteOverride,
        specsOpen: state.specsOpen,
        backend: renderer ? renderer.backend : 'none',
        simBackend: sim.simBackend,
        physicsWasm: sim.physicsWasm,
        fps: Math.round(fpsSmooth),
        dpr: currentDpr,
        width: canvas.width,
        height: canvas.height,
        viewportW,
        viewportH,
        frame: frameCount,
        paused: lifecycle.isPaused(),
        reducedMotion: lifecycle.isReducedMotion(),
        attractMode: lifecycle.isAttractMode(),
        muted: state.muted,
        contextLostCount,
        fallbackReason: state.lastGlFallbackReason || null,
        boids: sim.boids.count || 24,
        grains: sim.grains.count || sim.grains.px.length,
        waveSize: `${sim.wave.width}x${sim.wave.height}`,
        rdSize: `${sim.rd.width}x${sim.rd.height}`,
        rdPreset: state.rdPreset,
        timeOfDay: state.tod,
        filmThickness: state.filmThickness,
        chladni: { n: state.chladniN, m: state.chladniM, plateShape: state.plateShape, hz: estimateChladniHz(state.chladniN, state.chladniM, state.plateShape) },
        activeVoices: foley.getActiveVoices ? foley.getActiveVoices() : 0
      };
    },
    triggerPulse(u = 0.5, v = 0.5) {
      triggerPulse(u, v);
      stepAndRender(0.016);
      return true;
    },
    setTimeOfDay(t) {
      setTimeOfDay(t);
      stepAndRender(0.016);
      return state.tod;
    },
    setChladni(n, m, plateShape) {
      setChladni(n, m, plateShape);
      stepAndRender(0.016);
      return { n: state.chladniN, m: state.chladniM, plateShape: state.plateShape };
    },
    setThickness(nm) {
      state.filmThickness = clamp(Number(nm) || 440, 180, 980);
      syncModeUI();
      stepAndRender(0.016);
      return state.filmThickness;
    },
    setRdPreset(p) {
      setRdPreset(p);
      stepAndRender(0.016);
      return state.rdPreset;
    },
    setHudVisible(v) {
      state.hudVisible = Boolean(v);
      document.body.classList.toggle('hud-hidden', !state.hudVisible);
      return state.hudVisible;
    },
    glError() {
      return renderer ? renderer.getGlError() : -1;
    },
    runOracle() {
      const glErr = renderer ? renderer.getGlError() : -1;
      const extUrls = [];
      document.querySelectorAll('script[src], link[href], img[src]').forEach((el) => {
        const val = el.getAttribute('src') || el.getAttribute('href') || '';
        if (/^https?:\/\//i.test(val) || val.startsWith('//')) extUrls.push(val);
      });
      const overflowX = document.documentElement.scrollWidth > window.innerWidth + 1;
      let uniqueColors = 0;
      try {
        const probe = document.createElement('canvas');
        probe.width = 64;
        probe.height = 36;
        const pctx = probe.getContext('2d');
        pctx.drawImage(canvas, 0, 0, 64, 36);
        const data = pctx.getImageData(0, 0, 64, 36).data;
        const seen = new Set();
        for (let i = 0; i < data.length; i += 4) {
          seen.add(((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3));
        }
        uniqueColors = seen.size;
      } catch {
        uniqueColors = -1;
      }
      const dprCapped = currentDpr <= 2.001 && (canvas.width * canvas.height) <= 2100000;
      const checks = {
        canvasSized: canvas.width > 0 && canvas.height > 0,
        zeroExtUrls: extUrls.length === 0,
        noOverflowX: !overflowX,
        glOk: renderer && renderer.backend === 'canvas2d' ? true : glErr === 0,
        dprCapped,
        nonBlank: uniqueColors >= 8
      };
      return {
        ok: Object.values(checks).every(Boolean),
        checks,
        mode: state.mode,
        backend: renderer ? renderer.backend : 'none',
        simBackend: sim.simBackend,
        glError: glErr,
        uniqueColors64x36: uniqueColors,
        overflowX,
        extUrls
      };
    }
  };
})();
