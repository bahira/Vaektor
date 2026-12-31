// Pure Canvas 2D QTE state engine & cinematic overlay renderer (768x512 virtual stage).
// Pure ESM module: no DOM queries, no dynamic HTML, no dynamic code execution, no network assets.

const CANVAS_W = 768;
const CANVAS_H = 512;
const CENTER_X = 384;
const CENTER_Y = 246;

const STRIKE_PERFECT_MIN = 0.24;
const STRIKE_PERFECT_MAX = 0.44;
const STRIKE_GOOD_MIN = 0.10;
const STRIKE_GOOD_MAX = 0.60;

const CLASH_START = 0.38;
const CLASH_DECAY_PER_SEC = 0.11;
const CLASH_PRESS_BOOST = 0.16;
const CLASH_GOOD_THRESHOLD = 0.65;

const SEQ_PERFECT_RATIO = 0.38;
const SEQ_WRONG_PENALTY = 0.28;

const RESOLVE_HOLD_SEC = 0.95;

const KEY_MAP = Object.freeze({
  Space: 'ESP',
  ' ': 'ESP',
  space: 'ESP',
  ESP: 'ESP',
  esp: 'ESP',
  KeyE: 'E',
  e: 'E',
  E: 'E',
  KeyF: 'F',
  f: 'F',
  F: 'F',
  ShiftLeft: 'MAJ',
  ShiftRight: 'MAJ',
  Shift: 'MAJ',
  shift: 'MAJ',
  MAJ: 'MAJ',
  maj: 'MAJ',
  TAP: 'TAP',
  tap: 'TAP',
  Enter: 'TAP',
  enter: 'TAP',
});

const DEFAULT_STEPS = Object.freeze(['E', 'F', 'ESP']);

const GRADE_META = Object.freeze({
  perfect: Object.freeze({
    label: 'PARFAIT!',
    sub: 'BRÈCHE DES CENDRES',
    color: '#ffd97a',
    core: '#fff5d4',
    bg: 'rgba(66, 36, 14, 0.92)',
    edge: '#ffd97a',
  }),
  good: Object.freeze({
    label: 'RÉUSSI!',
    sub: 'FRAPPE ENCHAÎNÉE',
    color: '#7ce8db',
    core: '#e2fff9',
    bg: 'rgba(14, 42, 38, 0.92)',
    edge: '#6ee4be',
  }),
  miss: Object.freeze({
    label: 'BRISÉ!',
    sub: 'GARDE ROMPUE',
    color: '#ff8a7a',
    core: '#ffd7d0',
    bg: 'rgba(54, 16, 20, 0.92)',
    edge: '#e0584c',
  }),
});

function normalizeKey(raw) {
  if (typeof raw !== 'string') return '';
  if (KEY_MAP[raw]) return KEY_MAP[raw];
  const trimmed = raw.trim();
  if (KEY_MAP[trimmed]) return KEY_MAP[trimmed];
  const upper = trimmed.toUpperCase();
  if (KEY_MAP[upper]) return KEY_MAP[upper];
  return upper;
}

function normalizeSteps(steps) {
  if (!Array.isArray(steps) || steps.length === 0) return [...DEFAULT_STEPS];
  const out = steps.map((s) => normalizeKey(String(s || ''))).filter(Boolean);
  return out.length > 0 ? out : [...DEFAULT_STEPS];
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function createQteEngine({ onHit = null, onResolve = null } = {}) {
  let phase = 'idle'; // 'idle' | 'running' | 'resolved'
  let kind = 'strike';
  let title = '';
  let subtitle = '';
  let bossName = '';
  let duration = 2.6;
  let timeLeft = 0;
  let resolveHold = 0;
  let progress = 0;
  let ringProgress = 0;
  let steps = [...DEFAULT_STEPS];
  let stepIndex = 0;
  let grade = null; // null | 'perfect' | 'good' | 'miss'
  let pop = 0;
  let shake = 0;
  let hits = 0;
  let clock = 0;

  function buildSnapshot() {
    return Object.freeze({
      active: phase !== 'idle',
      phase,
      kind,
      title,
      subtitle,
      bossName,
      timeLeft,
      duration,
      progress,
      ringProgress,
      steps: Object.freeze(steps.slice()),
      stepIndex,
      grade,
      pop,
      shake,
      hits,
      clock,
    });
  }

  function finish(nextGrade) {
    if (phase !== 'running') return;
    grade = nextGrade;
    phase = 'resolved';
    resolveHold = RESOLVE_HOLD_SEC;
    pop = 1;
    shake = nextGrade === 'miss' ? 1 : nextGrade === 'perfect' ? 0.68 : 0.36;
    if (kind === 'strike') {
      progress = nextGrade === 'perfect' ? 1 : nextGrade === 'good' ? 0.72 : 0;
    } else if (kind === 'sequence') {
      progress = stepIndex / Math.max(1, steps.length);
    }
    const payload = {
      kind,
      grade,
      progress,
      hits,
      title,
      subtitle,
      bossName,
      timeLeft,
      duration,
      timeRatio: duration > 0 ? clamp01(timeLeft / duration) : 0,
    };
    if (typeof onResolve === 'function') onResolve(payload);
  }

  function start(opts = {}) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const rawKind = o.kind || 'strike';
    kind = rawKind === 'clash' || rawKind === 'sequence' ? rawKind : 'strike';
    title = typeof o.title === 'string' && o.title ? o.title : 'FRAPPE CRITIQUE';
    subtitle = typeof o.subtitle === 'string' ? o.subtitle : '';
    bossName = typeof o.bossName === 'string' ? o.bossName : '';
    const dur = Number(o.duration);
    duration = Number.isFinite(dur) && dur > 0.4 ? dur : 2.6;
    timeLeft = duration;
    resolveHold = 0;
    steps = normalizeSteps(o.steps);
    stepIndex = 0;
    grade = null;
    hits = 0;
    pop = 0.85;
    shake = 0.25;
    clock = 0;

    if (kind === 'clash') {
      progress = CLASH_START;
      ringProgress = 1;
    } else if (kind === 'sequence') {
      progress = 0;
      ringProgress = 1;
    } else {
      progress = 0;
      ringProgress = 1;
    }

    phase = 'running';
    return buildSnapshot();
  }

  function step(dt) {
    const d = Number.isFinite(dt) && dt > 0 ? dt : 0;
    clock += d;

    if (phase === 'idle') return buildSnapshot();

    pop = Math.max(0, pop - d * 3.2);
    shake = Math.max(0, shake - d * 3.8);

    if (phase === 'running') {
      timeLeft = Math.max(0, timeLeft - d);
      ringProgress = duration > 0 ? clamp01(timeLeft / duration) : 0;

      if (kind === 'clash') {
        progress = clamp01(progress - CLASH_DECAY_PER_SEC * d);
      } else if (kind === 'sequence') {
        progress = stepIndex / Math.max(1, steps.length);
      }

      if (timeLeft <= 0) {
        if (kind === 'clash') {
          finish(progress >= CLASH_GOOD_THRESHOLD ? 'good' : 'miss');
        } else {
          finish('miss');
        }
      }
    } else if (phase === 'resolved') {
      resolveHold = Math.max(0, resolveHold - d);
      if (resolveHold <= 0) {
        phase = 'idle';
      }
    }

    return buildSnapshot();
  }

  function triggerInput(rawKey) {
    const key = normalizeKey(rawKey);
    if (phase !== 'running' || !key) {
      return {
        accepted: false,
        grade,
        finished: phase === 'resolved',
        progress,
      };
    }

    if (kind === 'strike') {
      if (key !== 'ESP' && key !== 'TAP') {
        return { accepted: false, grade: null, finished: false, progress };
      }
      hits += 1;
      const r = ringProgress;
      let res = 'miss';
      if (r >= STRIKE_PERFECT_MIN && r <= STRIKE_PERFECT_MAX) res = 'perfect';
      else if (r >= STRIKE_GOOD_MIN && r <= STRIKE_GOOD_MAX) res = 'good';
      if (typeof onHit === 'function') {
        onHit({ kind, key, progress: r, stepIndex, hits, grade: res });
      }
      finish(res);
      return { accepted: true, grade: res, finished: true, progress };
    }

    if (kind === 'clash') {
      if (key !== 'ESP' && key !== 'TAP' && key !== 'E' && key !== 'F') {
        return { accepted: false, grade: null, finished: false, progress };
      }
      hits += 1;
      progress = clamp01(progress + CLASH_PRESS_BOOST);
      pop = 0.92;
      shake = Math.min(0.8, shake + 0.28);
      if (typeof onHit === 'function') {
        onHit({ kind, key, progress, stepIndex, hits, grade: null });
      }
      if (progress >= 1) {
        finish('perfect');
        return { accepted: true, grade: 'perfect', finished: true, progress };
      }
      return { accepted: true, grade: null, finished: false, progress };
    }

    // kind === 'sequence'
    const expected = steps[stepIndex];
    if (key === 'TAP' || key === expected) {
      hits += 1;
      stepIndex += 1;
      progress = stepIndex / Math.max(1, steps.length);
      pop = 0.95;
      shake = 0.26;
      if (typeof onHit === 'function') {
        onHit({ kind, key, progress, stepIndex, hits, grade: null });
      }
      if (stepIndex >= steps.length) {
        const ratio = duration > 0 ? timeLeft / duration : 0;
        const res = ratio >= SEQ_PERFECT_RATIO ? 'perfect' : 'good';
        finish(res);
        return { accepted: true, grade: res, finished: true, progress };
      }
      return { accepted: true, grade: null, finished: false, progress };
    }

    // Wrong rune key: small time penalty + sharp feedback
    timeLeft = Math.max(0, timeLeft - SEQ_WRONG_PENALTY);
    ringProgress = duration > 0 ? clamp01(timeLeft / duration) : 0;
    shake = 0.72;
    if (timeLeft <= 0) {
      finish('miss');
      return { accepted: false, grade: 'miss', finished: true, progress };
    }
    return { accepted: false, grade: null, finished: false, progress };
  }

  function cancel() {
    phase = 'idle';
    grade = null;
    timeLeft = 0;
    resolveHold = 0;
    progress = 0;
    ringProgress = 0;
    stepIndex = 0;
    pop = 0;
    shake = 0;
    hits = 0;
  }

  function isActive() {
    return phase !== 'idle';
  }

  function getState() {
    return buildSnapshot();
  }

  return {
    start,
    step,
    triggerInput,
    cancel,
    isActive,
    getState,
  };
}

// ---------------------------------------------------------------------------
// Canvas 2D Cinematic Overlay Renderer (768 x 512, balanced save/restore)
// ---------------------------------------------------------------------------

function tracePolygon(ctx, cx, cy, r, sides, rot = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rot + (i * Math.PI * 2) / sides;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function traceDiamond(ctx, cx, cy, rx, ry) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - ry);
  ctx.lineTo(cx + rx, cy);
  ctx.lineTo(cx, cy + ry);
  ctx.lineTo(cx - rx, cy);
  ctx.closePath();
}

function traceRoundedRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.lineTo(x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.lineTo(x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.lineTo(x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.closePath();
}

function drawBackdropAndLetterbox(ctx, state, quiet) {
  const resolved = state.phase === 'resolved';
  const grade = state.grade;

  // Dramatic dark vignette backdrop
  const bg = ctx.createRadialGradient(CENTER_X, CENTER_Y, 44, CENTER_X, CENTER_Y, 460);
  if (resolved && grade === 'perfect' && !quiet) {
    bg.addColorStop(0, 'rgba(66, 38, 12, 0.36)');
    bg.addColorStop(0.55, 'rgba(10, 8, 16, 0.62)');
    bg.addColorStop(1, 'rgba(4, 3, 8, 0.86)');
  } else if (resolved && grade === 'miss' && !quiet) {
    bg.addColorStop(0, 'rgba(64, 14, 18, 0.36)');
    bg.addColorStop(0.55, 'rgba(10, 6, 12, 0.64)');
    bg.addColorStop(1, 'rgba(4, 3, 8, 0.86)');
  } else {
    bg.addColorStop(0, 'rgba(14, 11, 20, 0.38)');
    bg.addColorStop(0.58, 'rgba(6, 5, 11, 0.66)');
    bg.addColorStop(1, 'rgba(3, 2, 6, 0.86)');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Top & bottom molten brass cinema letterbox bars
  const topH = 54;
  const botH = 44;
  ctx.fillStyle = '#050409';
  ctx.fillRect(0, 0, CANVAS_W, topH);
  ctx.fillRect(0, CANVAS_H - botH, CANVAS_W, botH);

  const lineGrad = ctx.createLinearGradient(0, 0, CANVAS_W, 0);
  lineGrad.addColorStop(0, 'rgba(201, 156, 87, 0.1)');
  lineGrad.addColorStop(0.5, 'rgba(244, 210, 140, 0.92)');
  lineGrad.addColorStop(1, 'rgba(201, 156, 87, 0.1)');

  ctx.fillStyle = lineGrad;
  ctx.fillRect(0, topH - 2, CANVAS_W, 2);
  ctx.fillRect(0, CANVAS_H - botH, CANVAS_W, 2);

  // Subtle brass diamond centerpieces
  traceDiamond(ctx, CENTER_X, topH - 1, 9, 5);
  ctx.fillStyle = '#f4d28c';
  ctx.fill();
  traceDiamond(ctx, CENTER_X, CANVAS_H - botH + 1, 8, 4.5);
  ctx.fill();
}

function drawTitleBanner(ctx, state) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let titleY = 98;
  if (state.bossName) {
    const label = state.bossName.toUpperCase();
    ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
    const w = Math.max(120, Math.min(340, ctx.measureText(label).width + 32));
    traceRoundedRect(ctx, CENTER_X - w / 2, 66, w, 20, 4);
    ctx.fillStyle = 'rgba(22, 16, 26, 0.92)';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(201, 156, 87, 0.72)';
    ctx.stroke();

    ctx.fillStyle = '#f4d28c';
    ctx.fillText(label, CENTER_X, 76);
    titleY = 104;
  }

  // Main title
  const titleText = (state.title || 'FRAPPE CRITIQUE').toUpperCase();
  ctx.font = '700 22px "Palatino Linotype", "Book Antiqua", Georgia, serif';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
  ctx.fillText(titleText, CENTER_X, titleY + 2);
  ctx.fillStyle = '#fff1cf';
  ctx.fillText(titleText, CENTER_X, titleY);

  if (state.subtitle) {
    ctx.font = '500 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#d6bc8a';
    ctx.fillText(state.subtitle, CENTER_X, titleY + 22);
  }
}

function drawTimerBar(ctx, x, y, w, h, ratio, markRatio = null, markLabel = '') {
  const r = clamp01(ratio);
  traceRoundedRect(ctx, x, y, w, h, 3);
  ctx.fillStyle = 'rgba(10, 8, 15, 0.9)';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(201, 156, 87, 0.6)';
  ctx.stroke();

  if (r > 0.005) {
    const fg = ctx.createLinearGradient(x, 0, x + w, 0);
    if (r < 0.25) {
      fg.addColorStop(0, '#a82e24');
      fg.addColorStop(1, '#ff7d6b');
    } else {
      fg.addColorStop(0, '#8f4f22');
      fg.addColorStop(0.6, '#e5ad55');
      fg.addColorStop(1, '#fff0c4');
    }
    ctx.fillStyle = fg;
    ctx.fillRect(x + 2, y + 2, Math.max(2, (w - 4) * r), h - 4);
  }

  if (markRatio !== null) {
    const mx = x + w * clamp01(markRatio);
    ctx.beginPath();
    ctx.moveTo(mx, y - 4);
    ctx.lineTo(mx, y + h + 4);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#ffd97a';
    ctx.stroke();
    traceDiamond(ctx, mx, y - 6, 4.5, 4.5);
    ctx.fillStyle = '#ffd97a';
    ctx.fill();
    if (markLabel) {
      ctx.font = '700 9px ui-monospace, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#f4d28c';
      ctx.fillText(markLabel, mx, y + h + 6);
    }
  }
}

function drawStrikeMode(ctx, state, quiet) {
  const cx = CENTER_X;
  const cy = CENTER_Y;
  const rBase = 36;
  const rMax = 128;
  const toR = (p) => rBase + clamp01(p) * (rMax - rBase);

  const rp = clamp01(state.ringProgress);
  const currentR = toR(rp);
  const inPerfect = rp >= STRIKE_PERFECT_MIN && rp <= STRIKE_PERFECT_MAX;
  const inGood = rp >= STRIKE_GOOD_MIN && rp <= STRIKE_GOOD_MAX;

  // Outer engraved compass dial
  ctx.beginPath();
  ctx.arc(cx, cy, rMax + 10, 0, Math.PI * 2);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(201, 156, 87, 0.32)';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, rMax + 10, 0, Math.PI * 2);
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(244, 210, 140, 0.14)';
  ctx.stroke();

  // 12 compass tick marks
  ctx.strokeStyle = 'rgba(244, 210, 140, 0.45)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12;
    const len = i % 3 === 0 ? 11 : 6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (rMax + 2), cy + Math.sin(a) * (rMax + 2));
    ctx.lineTo(cx + Math.cos(a) * (rMax + 2 + len), cy + Math.sin(a) * (rMax + 2 + len));
    ctx.stroke();
  }

  // Soft obsidian dial face
  ctx.beginPath();
  ctx.arc(cx, cy, rMax, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8, 6, 14, 0.6)';
  ctx.fill();

  // Good timing zone annulus
  const gInner = toR(STRIKE_GOOD_MIN);
  const gOuter = toR(STRIKE_GOOD_MAX);
  ctx.beginPath();
  ctx.arc(cx, cy, (gInner + gOuter) * 0.5, 0, Math.PI * 2);
  ctx.lineWidth = gOuter - gInner;
  ctx.strokeStyle = 'rgba(201, 156, 87, 0.12)';
  ctx.stroke();

  // Golden sweet-spot band
  const pInner = toR(STRIKE_PERFECT_MIN);
  const pOuter = toR(STRIKE_PERFECT_MAX);
  ctx.beginPath();
  ctx.arc(cx, cy, (pInner + pOuter) * 0.5, 0, Math.PI * 2);
  ctx.lineWidth = pOuter - pInner;
  ctx.strokeStyle = inPerfect && !quiet
    ? 'rgba(255, 224, 130, 0.34)'
    : 'rgba(244, 210, 140, 0.22)';
  ctx.stroke();

  // Dual concentric target rings delimiting sweet spot
  ctx.beginPath();
  ctx.arc(cx, cy, pOuter, 0, Math.PI * 2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = inPerfect ? '#fff2be' : 'rgba(255, 217, 122, 0.88)';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, pInner, 0, Math.PI * 2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = inPerfect ? '#fff2be' : 'rgba(255, 217, 122, 0.88)';
  ctx.stroke();

  // Subtle dashed outer limit for good band
  ctx.beginPath();
  ctx.arc(cx, cy, gOuter, 0, Math.PI * 2);
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(124, 232, 219, 0.38)';
  ctx.stroke();

  // Contracting molten ring
  const ringCol = inPerfect ? '#fff3c4' : inGood ? '#7ce8db' : rp < STRIKE_GOOD_MIN ? '#ff725e' : '#f4a852';
  ctx.beginPath();
  ctx.arc(cx, cy, currentR, 0, Math.PI * 2);
  ctx.lineWidth = inPerfect ? 11 : 8;
  ctx.strokeStyle = inPerfect
    ? 'rgba(255, 217, 122, 0.42)'
    : inGood
      ? 'rgba(110, 228, 190, 0.28)'
      : 'rgba(232, 128, 56, 0.28)';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, currentR, 0, Math.PI * 2);
  ctx.lineWidth = inPerfect ? 4.5 : 3.5;
  ctx.strokeStyle = ringCol;
  ctx.stroke();

  // Center glowing key medallion
  const pulse = !quiet && inPerfect ? 1 + Math.sin(state.clock * 22) * 0.05 : 1;
  const medR = 32 * pulse;
  ctx.beginPath();
  ctx.arc(cx, cy, medR + 4, 0, Math.PI * 2);
  ctx.fillStyle = inPerfect ? 'rgba(255, 217, 122, 0.26)' : 'rgba(201, 156, 87, 0.14)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, medR, 0, Math.PI * 2);
  ctx.fillStyle = inPerfect ? '#2d1c10' : '#120e1a';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = inPerfect ? '#fff2be' : '#e5b867';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, medR - 4, 0, Math.PI * 2);
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(244, 210, 140, 0.45)';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 18px "Palatino Linotype", Georgia, serif';
  ctx.fillStyle = inPerfect ? '#fff7d9' : '#f4d28c';
  ctx.fillText('ESP', cx, cy - 5);

  ctx.font = '700 9px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillStyle = inPerfect ? '#ffd97a' : '#a89f93';
  ctx.fillText('TAP', cx, cy + 12);

  drawTimerBar(ctx, CENTER_X - 160, 404, 320, 10, rp);
}

function drawClashMode(ctx, state, quiet) {
  const cx = CENTER_X;
  const p = clamp01(state.progress);
  const popScale = quiet ? 1 : 1 + state.pop * 0.08;

  // Crossed glowing blade emblem above the bar
  const bx = cx;
  const by = 192;
  const tilt = quiet ? 0 : Math.sin(state.clock * 28) * 0.04 * (0.4 + p * 0.6);

  ctx.save();
  ctx.translate(bx, by);
  ctx.scale(popScale, popScale);

  // Left hero blade (molten gold)
  ctx.save();
  ctx.rotate(-0.56 + tilt);
  ctx.fillStyle = '#fff0c4';
  ctx.beginPath();
  ctx.moveTo(-46, -3);
  ctx.lineTo(36, -1.5);
  ctx.lineTo(48, 0);
  ctx.lineTo(36, 1.5);
  ctx.lineTo(-46, 3);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c99c57';
  ctx.fillRect(-30, -10, 5, 20);
  ctx.fillRect(-48, -2.5, 18, 5);
  ctx.restore();

  // Right boss blade (crimson steel)
  ctx.save();
  ctx.rotate(0.56 - tilt);
  ctx.fillStyle = '#ff9482';
  ctx.beginPath();
  ctx.moveTo(46, -3);
  ctx.lineTo(-36, -1.5);
  ctx.lineTo(-48, 0);
  ctx.lineTo(-36, 1.5);
  ctx.lineTo(46, 3);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#9e2e2c';
  ctx.fillRect(25, -10, 5, 20);
  ctx.fillRect(30, -2.5, 18, 5);
  ctx.restore();

  // Clash core flare
  const flareR = quiet ? 10 : 12 + state.pop * 8 + Math.sin(state.clock * 20) * 2;
  const flare = ctx.createRadialGradient(0, 0, 1, 0, 0, flareR * 1.9);
  flare.addColorStop(0, '#fff9df');
  flare.addColorStop(0.45, 'rgba(255, 206, 102, 0.72)');
  flare.addColorStop(1, 'rgba(255, 120, 48, 0)');
  ctx.fillStyle = flare;
  ctx.beginPath();
  ctx.arc(0, 0, flareR * 1.9, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Wide horizontal tug-of-war obsidian/brass gauge
  const gw = 508;
  const gh = 34;
  const gx = cx - gw / 2;
  const gy = 250;

  // Outer brass bezel
  traceRoundedRect(ctx, gx - 5, gy - 5, gw + 10, gh + 10, 6);
  ctx.fillStyle = '#09070e';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#c99c57';
  ctx.stroke();

  // Inner track
  ctx.fillStyle = '#120e19';
  ctx.fillRect(gx, gy, gw, gh);

  const splitX = gx + gw * p;

  // Hero molten gold side
  const goldGrad = ctx.createLinearGradient(gx, 0, splitX, 0);
  goldGrad.addColorStop(0, '#6e2d18');
  goldGrad.addColorStop(0.55, '#d98f32');
  goldGrad.addColorStop(1, '#fff1bf');
  ctx.fillStyle = goldGrad;
  ctx.fillRect(gx, gy, Math.max(0, splitX - gx), gh);

  // Crimson boss surge side
  const bossGrad = ctx.createLinearGradient(splitX, 0, gx + gw, 0);
  bossGrad.addColorStop(0, '#ff685c');
  bossGrad.addColorStop(0.45, '#a8222a');
  bossGrad.addColorStop(1, '#430d15');
  ctx.fillStyle = bossGrad;
  ctx.fillRect(splitX, gy, Math.max(0, gx + gw - splitX), gh);

  // Subtle horizontal bevel highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fillRect(gx, gy + 2, gw, 5);

  // Threshold marker (65% GOOD)
  const goodX = gx + gw * CLASH_GOOD_THRESHOLD;
  ctx.strokeStyle = 'rgba(255, 240, 190, 0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(goodX, gy - 6);
  ctx.lineTo(goodX, gy + gh + 6);
  ctx.stroke();
  traceDiamond(ctx, goodX, gy - 9, 5, 5);
  ctx.fillStyle = '#ffd97a';
  ctx.fill();

  // Clash boundary spark seam + ticks
  ctx.strokeStyle = '#fff9df';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(splitX, gy - 8);
  ctx.lineTo(splitX, gy + gh + 8);
  ctx.stroke();

  if (!quiet) {
    ctx.strokeStyle = '#ffd97a';
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 6; i++) {
      const a = state.clock * 9 + (i * Math.PI) / 3;
      const len = 10 + ((i + Math.floor(state.clock * 14)) % 3) * 5;
      ctx.beginPath();
      ctx.moveTo(splitX + Math.cos(a) * 4, gy + gh / 2 + Math.sin(a) * 4);
      ctx.lineTo(splitX + Math.cos(a) * len, gy + gh / 2 + Math.sin(a) * len);
      ctx.stroke();
    }
  }

  // Labels above track
  ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
  ctx.textBaseline = 'bottom';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f4d28c';
  ctx.fillText('VOLONTÉ', gx, gy - 9);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ff9482';
  ctx.fillText('ASSAUT', gx + gw, gy - 9);

  // Percentage + prompt below
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const pct = Math.round(p * 100);
  ctx.font = '800 18px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillStyle = p >= CLASH_GOOD_THRESHOLD ? '#fff0bd' : '#f4d28c';
  ctx.fillText(`${pct}%`, cx, gy + gh + 28);

  // Key badge pill
  const pillW = 196;
  const pillH = 38;
  const pillX = cx - pillW / 2;
  const pillY = 342;
  ctx.save();
  ctx.translate(cx, pillY + pillH / 2);
  ctx.scale(popScale, popScale);
  traceRoundedRect(ctx, -pillW / 2, -pillH / 2, pillW, pillH, 5);
  ctx.fillStyle = 'rgba(72, 34, 18, 0.92)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#ffd97a';
  ctx.stroke();

  ctx.font = '800 14px "Palatino Linotype", Georgia, serif';
  ctx.fillStyle = '#fff3cf';
  ctx.fillText('MARTELER  ESP / TAP', 0, 1);
  ctx.restore();

  drawTimerBar(ctx, cx - 180, 404, 360, 10, state.ringProgress);
}

function drawSequenceMode(ctx, state, quiet) {
  const list = Array.isArray(state.steps) && state.steps.length > 0 ? state.steps : DEFAULT_STEPS;
  const n = list.length;
  const spacing = n <= 3 ? 142 : Math.min(136, Math.floor(420 / Math.max(1, n - 1)));
  const startX = CENTER_X - ((n - 1) * spacing) / 2;
  const cy = CENTER_Y + 4;

  // Connecting rune conduits between medallions
  for (let i = 0; i < n - 1; i++) {
    const x1 = startX + i * spacing + 42;
    const x2 = startX + (i + 1) * spacing - 42;
    const done = i < state.stepIndex;

    ctx.beginPath();
    ctx.moveTo(x1, cy);
    ctx.lineTo(x2, cy);
    ctx.lineWidth = done ? 5 : 3;
    ctx.strokeStyle = done ? 'rgba(110, 228, 190, 0.35)' : 'rgba(201, 156, 87, 0.25)';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x1, cy);
    ctx.lineTo(x2, cy);
    ctx.lineWidth = done ? 2 : 1.5;
    ctx.strokeStyle = done ? '#7ce8db' : 'rgba(201, 156, 87, 0.5)';
    ctx.stroke();

    // Mid diamond node
    traceDiamond(ctx, (x1 + x2) / 2, cy, 5, 5);
    ctx.fillStyle = done ? '#6ee4be' : '#4a3d2d';
    ctx.fill();
  }

  // Medallions
  for (let i = 0; i < n; i++) {
    const mx = startX + i * spacing;
    const glyph = list[i];
    const done = i < state.stepIndex;
    const active = i === state.stepIndex && state.phase === 'running';
    const r = active ? 44 : 38;
    const pulse = active && !quiet ? 1 + Math.sin(state.clock * 14) * 0.06 + state.pop * 0.08 : 1;

    ctx.save();
    ctx.translate(mx, cy);
    ctx.scale(pulse, pulse);

    if (active && !quiet) {
      // Expanding golden pulse halo
      const haloPhase = (state.clock * 1.9) % 1;
      tracePolygon(ctx, 0, 0, r + 6 + haloPhase * 18, 6, 0);
      ctx.lineWidth = 2;
      ctx.strokeStyle = `rgba(255, 217, 122, ${(1 - haloPhase) * 0.65})`;
      ctx.stroke();
    }

    // Hexagonal engraved medallion
    tracePolygon(ctx, 0, 0, r + 4, 6, 0);
    ctx.fillStyle = done
      ? 'rgba(110, 228, 190, 0.2)'
      : active
        ? 'rgba(244, 210, 140, 0.22)'
        : 'rgba(12, 10, 18, 0.55)';
    ctx.fill();

    tracePolygon(ctx, 0, 0, r, 6, 0);
    ctx.fillStyle = done ? '#122c28' : active ? '#2b1b12' : '#100d18';
    ctx.fill();
    ctx.lineWidth = active ? 3 : 2;
    ctx.strokeStyle = done ? '#6ee4be' : active ? '#ffd97a' : 'rgba(201, 156, 87, 0.45)';
    ctx.stroke();

    // Inner hairline hex
    tracePolygon(ctx, 0, 0, r - 6, 6, 0);
    ctx.lineWidth = 1;
    ctx.strokeStyle = done
      ? 'rgba(124, 232, 219, 0.55)'
      : active
        ? 'rgba(255, 240, 190, 0.6)'
        : 'rgba(201, 156, 87, 0.22)';
    ctx.stroke();

    // Step index tag above
    ctx.font = '700 9px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = done ? '#6ee4be' : active ? '#ffd97a' : '#80766c';
    ctx.fillText(`0${i + 1}`, 0, -r + 14);

    // Key glyph
    ctx.font = glyph.length > 2
      ? '800 18px "Palatino Linotype", Georgia, serif'
      : '800 24px "Palatino Linotype", Georgia, serif';
    ctx.fillStyle = done ? '#b8ffef' : active ? '#fff6d8' : '#b7ad9f';
    ctx.fillText(glyph, 0, 4);

    // Small check mark badge when done
    if (done) {
      ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#6ee4be';
      ctx.fillText('OK', 0, r - 14);
    } else if (active) {
      ctx.font = '700 9px ui-monospace, Menlo, Consolas, monospace';
      ctx.fillStyle = '#f4d28c';
      ctx.fillText('TAP', 0, r - 14);
    }

    ctx.restore();
  }

  // Footer instruction & timer with PARFAIT diamond threshold
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#d6bc8a';
  ctx.fillText('ENCHAÎNEZ LES RUNES DANS L’ORDRE', CENTER_X, 338);

  drawTimerBar(ctx, CENTER_X - 180, 368, 360, 11, state.ringProgress, SEQ_PERFECT_RATIO, 'PARFAIT');
}

function drawResolutionStamp(ctx, state, quiet) {
  const meta = GRADE_META[state.grade] || GRADE_META.miss;
  const cx = CENTER_X;
  const cy = CENTER_Y + 6;
  const scale = quiet ? 1 : 1 + Math.min(0.28, state.pop * 0.24);

  ctx.save();
  ctx.translate(cx, cy);

  // Subtle celebratory rays behind banner when !quiet
  if (!quiet && state.grade !== 'miss') {
    const rayAlpha = Math.max(0.08, 0.28 * state.pop + 0.08);
    ctx.strokeStyle = state.grade === 'perfect'
      ? `rgba(255, 224, 130, ${rayAlpha})`
      : `rgba(110, 228, 190, ${rayAlpha})`;
    ctx.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + state.clock * 0.2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 110, Math.sin(a) * 44);
      ctx.lineTo(Math.cos(a) * 235, Math.sin(a) * 86);
      ctx.stroke();
    }
  }

  ctx.scale(scale, scale);

  // Diagonal engraved ribbon stamp
  const bw = 468;
  const bh = 86;
  traceRoundedRect(ctx, -bw / 2, -bh / 2, bw, bh, 6);
  ctx.fillStyle = meta.bg;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = meta.edge;
  ctx.stroke();

  traceRoundedRect(ctx, -bw / 2 + 6, -bh / 2 + 6, bw - 12, bh - 12, 3);
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255, 244, 214, 0.4)';
  ctx.stroke();

  traceDiamond(ctx, -bw / 2 + 24, 0, 7, 7);
  ctx.fillStyle = meta.edge;
  ctx.fill();
  traceDiamond(ctx, bw / 2 - 24, 0, 7, 7);
  ctx.fill();

  const label = state.grade === 'perfect' ? `${meta.label} · ${meta.sub}` : meta.label;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = state.grade === 'perfect'
    ? '800 22px "Palatino Linotype", Georgia, serif'
    : '800 30px "Palatino Linotype", Georgia, serif';

  ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
  ctx.fillText(label, 0, state.grade === 'perfect' ? -6 : -4);
  ctx.fillStyle = meta.core;
  ctx.fillText(label, 0, state.grade === 'perfect' ? -8 : -6);

  ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillStyle = meta.color;
  const subText = state.grade === 'perfect' ? 'PUISSANCE MAXIMALE' : meta.sub;
  ctx.fillText(subText, 0, 22);

  ctx.restore();
}

export function drawQteOverlay(ctx, qteState, quiet = false) {
  if (!ctx || !qteState || qteState.phase === 'idle') return;

  ctx.save();
  try {
    if (!quiet && qteState.shake > 0.01) {
      const mag = qteState.shake * 7;
      const sx = Math.sin(qteState.clock * 73) * mag;
      const sy = Math.cos(qteState.clock * 61) * mag * 0.7;
      ctx.translate(sx, sy);
    }

    drawBackdropAndLetterbox(ctx, qteState, quiet);
    drawTitleBanner(ctx, qteState);

    if (qteState.phase === 'resolved') {
      drawResolutionStamp(ctx, qteState, quiet);
    } else if (qteState.kind === 'clash') {
      drawClashMode(ctx, qteState, quiet);
    } else if (qteState.kind === 'sequence') {
      drawSequenceMode(ctx, qteState, quiet);
    } else {
      drawStrikeMode(ctx, qteState, quiet);
    }
  } finally {
    ctx.restore();
  }
}
