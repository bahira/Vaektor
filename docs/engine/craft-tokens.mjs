// VÆKTOR Editorial Craft Tokens, CSS Builder, Lifecycle Governor & Failover Helpers.
// Zero `node:` imports, zero `../release/` imports, zero external deps or CDN URLs.
// Node + Browser safe (guards window/document/matchMedia/localStorage/requestAnimationFrame).

const DISPLAY_SERIF = "'Iowan Old Style', 'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif";
const DISPLAY_SANS = "'Avenir Next', 'Segoe UI', 'Helvetica Neue', system-ui, -apple-system, sans-serif";
const BODY_SANS = "'Inter', 'Avenir Next', 'Segoe UI', system-ui, -apple-system, sans-serif";
const BODY_SERIF = "'Source Serif 4', 'Iowan Old Style', Georgia, serif";
const MONO_STACK = "'ui-monospace', 'SFMono-Regular', Menlo, Consolas, 'Liberation Mono', monospace";

function freezePalette(p) {
  return Object.freeze({ ...p });
}

export const CRAFT_PALETTES = Object.freeze({
  'swiss-dark': freezePalette({
    id: 'swiss-dark',
    label: 'Swiss Dark',
    mode: 'dark',
    bg: '#0c0d10',
    surface: '#15171c',
    surfaceAlt: '#1e2128',
    ink: '#f3f4f6',
    inkMuted: '#a6adb8',
    accent: '#ff5233',
    accentSoft: 'rgba(255, 82, 51, 0.16)',
    border: 'rgba(243, 244, 246, 0.14)',
    grainOpacity: 0.038,
    fontDisplay: DISPLAY_SANS,
    fontBody: BODY_SANS,
    fontMono: MONO_STACK,
  }),
  'museum-paper': freezePalette({
    id: 'museum-paper',
    label: 'Museum Paper',
    mode: 'light',
    bg: '#f4efe6',
    surface: '#fbf8f2',
    surfaceAlt: '#ebe4d6',
    ink: '#1d1a16',
    inkMuted: '#5b5348',
    accent: '#8c3b2b',
    accentSoft: 'rgba(140, 59, 43, 0.12)',
    border: 'rgba(29, 26, 22, 0.16)',
    grainOpacity: 0.052,
    fontDisplay: DISPLAY_SERIF,
    fontBody: BODY_SANS,
    fontMono: MONO_STACK,
  }),
  'celestial-brass': freezePalette({
    id: 'celestial-brass',
    label: 'Celestial Brass',
    mode: 'dark',
    bg: '#0b1019',
    surface: '#131b29',
    surfaceAlt: '#1b2538',
    ink: '#f1ead8',
    inkMuted: '#a8b0be',
    accent: '#d6ae5e',
    accentSoft: 'rgba(214, 174, 94, 0.16)',
    border: 'rgba(214, 174, 94, 0.24)',
    grainOpacity: 0.042,
    fontDisplay: DISPLAY_SERIF,
    fontBody: BODY_SANS,
    fontMono: MONO_STACK,
  }),
  'noir-dossier': freezePalette({
    id: 'noir-dossier',
    label: 'Noir Dossier',
    mode: 'dark',
    bg: '#100e0d',
    surface: '#1a1614',
    surfaceAlt: '#241f1c',
    ink: '#eae2d3',
    inkMuted: '#a89f91',
    accent: '#c84b31',
    accentSoft: 'rgba(200, 75, 49, 0.18)',
    border: 'rgba(234, 226, 211, 0.16)',
    grainOpacity: 0.055,
    fontDisplay: MONO_STACK,
    fontBody: BODY_SANS,
    fontMono: MONO_STACK,
  }),
  'sumi-ink': freezePalette({
    id: 'sumi-ink',
    label: 'Sumi Ink',
    mode: 'light',
    bg: '#efe9dc',
    surface: '#f8f4ea',
    surfaceAlt: '#e4dccb',
    ink: '#161618',
    inkMuted: '#53514b',
    accent: '#b63d2d',
    accentSoft: 'rgba(182, 61, 45, 0.13)',
    border: 'rgba(22, 22, 24, 0.18)',
    grainOpacity: 0.06,
    fontDisplay: DISPLAY_SERIF,
    fontBody: BODY_SERIF,
    fontMono: MONO_STACK,
  }),
  'botanical-atlas': freezePalette({
    id: 'botanical-atlas',
    label: 'Botanical Atlas',
    mode: 'light',
    bg: '#eff1e8',
    surface: '#f8faf4',
    surfaceAlt: '#e2e7d7',
    ink: '#1a241b',
    inkMuted: '#4e5d4f',
    accent: '#2f6a4f',
    accentSoft: 'rgba(47, 106, 79, 0.14)',
    border: 'rgba(26, 36, 27, 0.16)',
    grainOpacity: 0.048,
    fontDisplay: DISPLAY_SERIF,
    fontBody: BODY_SANS,
    fontMono: MONO_STACK,
  }),
  'aurora-fjord': freezePalette({
    id: 'aurora-fjord',
    label: 'Aurora Fjord',
    mode: 'dark',
    bg: '#081218',
    surface: '#0f1e27',
    surfaceAlt: '#172b37',
    ink: '#e8f3f4',
    inkMuted: '#99b2b8',
    accent: '#48d6be',
    accentSoft: 'rgba(72, 214, 190, 0.16)',
    border: 'rgba(232, 243, 244, 0.15)',
    grainOpacity: 0.036,
    fontDisplay: DISPLAY_SANS,
    fontBody: BODY_SANS,
    fontMono: MONO_STACK,
  }),
  'washi-gold': freezePalette({
    id: 'washi-gold',
    label: 'Washi Gold',
    mode: 'light',
    bg: '#f6f1e4',
    surface: '#fdfaf1',
    surfaceAlt: '#ece4d0',
    ink: '#221d15',
    inkMuted: '#635948',
    accent: '#a97b1e',
    accentSoft: 'rgba(169, 123, 30, 0.15)',
    border: 'rgba(169, 123, 30, 0.25)',
    grainOpacity: 0.056,
    fontDisplay: DISPLAY_SERIF,
    fontBody: BODY_SERIF,
    fontMono: MONO_STACK,
  }),
});

/**
 * Deterministic PRNG returning uniform floats in [0, 1).
 */
export function mulberry32(seed = 1337) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Zero-CDN SVG feTurbulence grain data URI.
 */
export function buildGrainDataURI(kind = 'paper', opacity = 0.045, size = 180) {
  const s = Math.max(32, Math.min(512, Math.floor(Number(size) || 180)));
  const op = clamp(Number.isFinite(opacity) ? opacity : 0.045, 0, 1);
  let baseFreq = '0.82';
  let octaves = 3;
  let type = 'fractalNoise';
  let seed = 17;
  if (kind === 'film') {
    baseFreq = '1.35';
    octaves = 2;
    type = 'turbulence';
    seed = 41;
  } else if (kind === 'plaster') {
    baseFreq = '0.28 0.24';
    octaves = 4;
    seed = 73;
  } else if (kind === 'linen') {
    baseFreq = '0.95 0.12';
    octaves = 2;
    seed = 91;
  } else if (kind === 'noise') {
    baseFreq = '1.6';
    octaves = 1;
    type = 'turbulence';
    seed = 13;
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">` +
    `<filter id="g"><feTurbulence type="${type}" baseFrequency="${baseFreq}" numOctaves="${octaves}" seed="${seed}" stitchTiles="stitch"/>` +
    `<feColorMatrix type="saturate" values="0"/></filter>` +
    `<rect width="100%" height="100%" filter="url(#g)" opacity="${op.toFixed(4)}"/>` +
    `</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/**
 * Generates zero-CDN craft CSS including custom properties, @property conic foil,
 * tabular numerals, mobile-safe clamp()/overflow-wrap typography, 100dvh safe areas,
 * and prefers-reduced-motion rules.
 */
export function buildCraftCSS({
  palette = 'museum-paper',
  scope = ':root',
  includeReset = false,
  includeFoil = true,
} = {}) {
  const p = typeof palette === 'object' && palette !== null && palette.bg
    ? palette
    : (CRAFT_PALETTES[palette] || CRAFT_PALETTES['museum-paper']);
  const grainUri = buildGrainDataURI(p.mode === 'light' ? 'paper' : 'film', p.grainOpacity, 180);

  const parts = [];
  if (includeFoil) {
    parts.push(`@property --vk-foil-angle {
  syntax: '<angle>';
  inherits: false;
  initial-value: 115deg;
}`);
  }

  parts.push(`${scope} {
  --vk-bg: ${p.bg};
  --vk-surface: ${p.surface};
  --vk-surface-alt: ${p.surfaceAlt};
  --vk-ink: ${p.ink};
  --vk-ink-muted: ${p.inkMuted};
  --vk-accent: ${p.accent};
  --vk-accent-soft: ${p.accentSoft};
  --vk-border: ${p.border};
  --vk-grain-opacity: ${p.grainOpacity};
  --vk-grain-uri: url("${grainUri}");
  --vk-font-display: ${p.fontDisplay};
  --vk-font-body: ${p.fontBody};
  --vk-font-mono: ${p.fontMono};
  --vk-safe-top: env(safe-area-inset-top, 0px);
  --vk-safe-right: env(safe-area-inset-right, 0px);
  --vk-safe-bottom: env(safe-area-inset-bottom, 0px);
  --vk-safe-left: env(safe-area-inset-left, 0px);
  color-scheme: ${p.mode};
}`);

  if (includeReset) {
    parts.push(`*, *::before, *::after { box-sizing: border-box; }
html, body {
  margin: 0;
  min-height: 100dvh;
  background: var(--vk-bg);
  color: var(--vk-ink);
  font-family: var(--vk-font-body);
  overflow-x: clip;
  -webkit-font-smoothing: antialiased;
}`);
  }

  parts.push(`.vk-viewport {
  min-height: 100dvh;
  width: 100%;
  padding-top: max(12px, var(--vk-safe-top));
  padding-right: max(12px, var(--vk-safe-right));
  padding-bottom: max(12px, var(--vk-safe-bottom));
  padding-left: max(12px, var(--vk-safe-left));
}
.vk-headline {
  font-family: var(--vk-font-display);
  font-size: clamp(1.75rem, 6vw, 4.25rem);
  line-height: 1.05;
  letter-spacing: -0.02em;
  max-width: 100%;
  overflow-wrap: anywhere;
  text-wrap: balance;
  margin: 0;
}
.vk-prose {
  font-family: var(--vk-font-body);
  max-width: 68ch;
  line-height: 1.55;
  overflow-wrap: anywhere;
  text-wrap: pretty;
}
.vk-tabular {
  font-family: var(--vk-font-mono);
  font-variant-numeric: tabular-nums;
}
.vk-hairline {
  border: 0;
  border-top: 1px solid var(--vk-border);
  margin: 0;
}
.vk-grain-overlay {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 90;
  background-image: var(--vk-grain-uri);
  background-repeat: repeat;
  mix-blend-mode: ${p.mode === 'light' ? 'multiply' : 'screen'};
}
.vk-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  min-height: 40px;
  padding: 0.48rem 0.9rem;
  border-radius: 999px;
  border: 1px solid var(--vk-border);
  background: var(--vk-surface);
  color: var(--vk-ink);
  font-family: var(--vk-font-mono);
  font-size: 0.78rem;
  letter-spacing: 0.03em;
  cursor: pointer;
  transition: border-color 160ms ease, background-color 160ms ease, color 160ms ease, transform 120ms ease;
}
.vk-btn:hover {
  border-color: var(--vk-accent);
  background: var(--vk-accent-soft);
}
.vk-btn:focus-visible {
  outline: 2px solid var(--vk-accent);
  outline-offset: 2px;
}
.vk-btn:active {
  transform: translateY(1px);
}`);

  if (includeFoil) {
    parts.push(`@keyframes vk-foil-sweep {
  from { --vk-foil-angle: 0deg; }
  to { --vk-foil-angle: 360deg; }
}
.vk-foil-card {
  position: relative;
  border: 1px solid var(--vk-border);
  background: var(--vk-surface);
  border-radius: 14px;
  overflow: hidden;
  isolation: isolate;
}
.vk-foil-card::before {
  content: "";
  position: absolute;
  inset: -1px;
  pointer-events: none;
  z-index: 1;
  background: conic-gradient(
    from var(--vk-foil-angle),
    rgba(255, 255, 255, 0) 0deg,
    rgba(255, 226, 173, 0.24) 65deg,
    rgba(130, 228, 255, 0.24) 140deg,
    rgba(255, 165, 212, 0.18) 220deg,
    rgba(255, 255, 255, 0) 360deg
  );
  mix-blend-mode: ${p.mode === 'light' ? 'multiply' : 'screen'};
  opacity: 0.55;
  animation: vk-foil-sweep 9s linear infinite;
}`);
  }

  parts.push(`@media (prefers-reduced-motion: reduce) {
  .vk-foil-card::before { animation: none !important; opacity: 0.22; }
  .vk-btn, .vk-btn:active { transition: none !important; transform: none !important; }
  html { scroll-behavior: auto !important; }
}`);

  return parts.join('\n\n');
}

/**
 * Exception-safe namespaced storage with in-memory fallback (works in Node & incognito).
 */
export function createSafeStorage(namespace = 'vaektor') {
  const prefix = `${String(namespace || 'vaektor')}:`;
  const mem = new Map();
  let backing = null;
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      backing = globalThis.localStorage;
    }
  } catch {
    backing = null;
  }

  return {
    get(key, fallback = null) {
      const full = prefix + String(key);
      if (backing) {
        try {
          const raw = backing.getItem(full);
          if (raw === null || raw === undefined) return fallback;
          return JSON.parse(raw);
        } catch {
          return mem.has(full) ? mem.get(full) : fallback;
        }
      }
      return mem.has(full) ? mem.get(full) : fallback;
    },
    set(key, value) {
      const full = prefix + String(key);
      mem.set(full, value);
      if (backing) {
        try {
          backing.setItem(full, JSON.stringify(value));
          return true;
        } catch {
          return false;
        }
      }
      return true;
    },
    remove(key) {
      const full = prefix + String(key);
      mem.delete(full);
      if (backing) {
        try {
          backing.removeItem(full);
          return true;
        } catch {
          return false;
        }
      }
      return true;
    },
  };
}

function nowMs() {
  if (typeof globalThis !== 'undefined' && globalThis.performance && typeof globalThis.performance.now === 'function') {
    return globalThis.performance.now();
  }
  return Date.now();
}

/**
 * Lifecycle & frame-budget controller handling visibilitychange, pagehide/pageshow,
 * live prefers-reduced-motion tracking, idle attract mode, clamped dt, and DPR capping.
 */
export function createLifecycleController({
  onFrame = null,
  onPause = null,
  onResume = null,
  onIdleChange = null,
  idleMs = 9000,
  maxDprFine = 2.0,
  maxDprCoarse = 1.5,
  maxPixels = 2073600,
  dtMax = 0.05,
} = {}) {
  const safeIdleMs = Math.max(0, Number.isFinite(idleMs) ? idleMs : 9000);
  const safeDtMax = clamp(Number.isFinite(dtMax) ? dtMax : 0.05, 0.001, 0.25);
  const safeMaxFine = Math.max(0.5, Number.isFinite(maxDprFine) ? maxDprFine : 2.0);
  const safeMaxCoarse = Math.max(0.5, Number.isFinite(maxDprCoarse) ? maxDprCoarse : 1.5);
  const safeMaxPixels = Math.max(10000, Number.isFinite(maxPixels) ? maxPixels : 2073600);

  let running = false;
  let paused = false;
  let reducedMotion = false;
  let attractMode = false;
  let lastInteractionAt = nowMs();
  let lastRafAt = 0;
  let rafId = null;
  let elapsedSec = 0;
  let frameCount = 0;
  let lastDt = 0;
  let cleanups = [];

  const win = typeof globalThis !== 'undefined' ? (globalThis.window || null) : null;
  const doc = typeof globalThis !== 'undefined' ? (globalThis.document || null) : null;

  let mql = null;
  if (win && typeof win.matchMedia === 'function') {
    try {
      mql = win.matchMedia('(prefers-reduced-motion: reduce)');
      reducedMotion = Boolean(mql.matches);
    } catch {
      mql = null;
    }
  }

  function setPaused(next) {
    const flag = Boolean(next);
    if (flag === paused) return;
    paused = flag;
    if (paused) {
      if (typeof onPause === 'function') onPause(getState());
    } else {
      lastRafAt = nowMs();
      if (typeof onResume === 'function') onResume(getState());
    }
  }

  function setAttract(next) {
    const flag = Boolean(next);
    if (flag === attractMode) return;
    attractMode = flag;
    if (typeof onIdleChange === 'function') onIdleChange(attractMode, getState());
  }

  function notifyInteraction() {
    lastInteractionAt = nowMs();
    if (attractMode) setAttract(false);
  }

  function computeDpr(w, h, rawDpr = 1, isCoarse = false) {
    const width = Math.max(1, Number.isFinite(w) ? w : 1);
    const height = Math.max(1, Number.isFinite(h) ? h : 1);
    const dprCap = isCoarse ? safeMaxCoarse : safeMaxFine;
    const base = clamp(Number.isFinite(rawDpr) && rawDpr > 0 ? rawDpr : 1, 1, dprCap);
    const pixels = width * height * base * base;
    if (pixels > safeMaxPixels) {
      return Math.max(0.5, Math.min(base, Math.sqrt(safeMaxPixels / (width * height))));
    }
    return base;
  }

  function getState() {
    return {
      running,
      paused,
      reducedMotion,
      attractMode,
      elapsedSec,
      frameCount,
      dt: lastDt,
    };
  }

  function tick(rawDt = 0.016) {
    const dt = Number.isFinite(rawDt) ? clamp(rawDt, 0, safeDtMax) : 0;
    lastDt = dt;
    if (safeIdleMs > 0 && nowMs() - lastInteractionAt >= safeIdleMs) {
      setAttract(true);
    }
    if (paused) return getState();
    elapsedSec += dt;
    frameCount += 1;
    if (typeof onFrame === 'function') onFrame(dt, getState());
    return getState();
  }

  function rafLoop(ts) {
    if (!running) return;
    const cur = Number.isFinite(ts) ? ts : nowMs();
    const rawDt = lastRafAt > 0 ? (cur - lastRafAt) / 1000 : 0.016;
    lastRafAt = cur;
    tick(rawDt);
    if (running && win && typeof win.requestAnimationFrame === 'function') {
      rafId = win.requestAnimationFrame(rafLoop);
    }
  }

  function start() {
    if (running) return;
    running = true;
    lastRafAt = nowMs();
    lastInteractionAt = lastRafAt;

    if (doc && typeof doc.addEventListener === 'function') {
      const onVis = () => setPaused(Boolean(doc.hidden));
      doc.addEventListener('visibilitychange', onVis);
      cleanups.push(() => doc.removeEventListener('visibilitychange', onVis));
      if (doc.hidden) setPaused(true);
    }

    if (win && typeof win.addEventListener === 'function') {
      const onHide = () => setPaused(true);
      const onShow = () => {
        if (!doc || !doc.hidden) setPaused(false);
      };
      win.addEventListener('pagehide', onHide);
      win.addEventListener('pageshow', onShow);
      cleanups.push(() => {
        win.removeEventListener('pagehide', onHide);
        win.removeEventListener('pageshow', onShow);
      });

      const passiveOpts = { passive: true };
      const inputEvents = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'];
      for (const evt of inputEvents) {
        win.addEventListener(evt, notifyInteraction, passiveOpts);
        cleanups.push(() => win.removeEventListener(evt, notifyInteraction, passiveOpts));
      }
    }

    if (mql) {
      const onMotion = (e) => {
        reducedMotion = Boolean(e && e.matches);
      };
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', onMotion);
        cleanups.push(() => mql.removeEventListener('change', onMotion));
      } else if (typeof mql.addListener === 'function') {
        mql.addListener(onMotion);
        cleanups.push(() => mql.removeListener(onMotion));
      }
    }

    if (win && typeof win.requestAnimationFrame === 'function') {
      rafId = win.requestAnimationFrame(rafLoop);
    }
  }

  function stop() {
    running = false;
    if (rafId !== null && win && typeof win.cancelAnimationFrame === 'function') {
      win.cancelAnimationFrame(rafId);
      rafId = null;
    }
    for (const fn of cleanups) {
      try { fn(); } catch { /* noop */ }
    }
    cleanups = [];
  }

  return {
    start,
    stop,
    isPaused: () => paused,
    isReducedMotion: () => reducedMotion,
    isAttractMode: () => attractMode,
    notifyInteraction,
    computeDpr,
    tick,
    getState,
  };
}

/**
 * Replaces a WebGL-poisoned <canvas> via cloneNode(false) so getContext('2d') succeeds.
 */
export function swapCanvasTo2D(canvas) {
  if (!canvas) return { canvas: null, ctx: null };
  let nextCanvas = canvas;
  if (canvas.parentNode && typeof canvas.cloneNode === 'function') {
    nextCanvas = canvas.cloneNode(false);
    canvas.parentNode.replaceChild(nextCanvas, canvas);
  }
  let ctx = null;
  if (nextCanvas && typeof nextCanvas.getContext === 'function') {
    try {
      ctx = nextCanvas.getContext('2d');
    } catch {
      ctx = null;
    }
  }
  return { canvas: nextCanvas, ctx };
}
