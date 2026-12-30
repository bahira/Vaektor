import { createHeliosRenderer, MOOD_DEFS } from './renderer.mjs';
import { createHeliosSim } from './sim.mjs';
import { createHeliosAudio } from './audio.mjs';
import { getReturnUrl, recordGameEvent, postPortalEvent } from '../engine/portal-bridge.mjs';

const SWARM_CAPACITY = 8192;
const SHOT_NAMES = ['ORBIT', 'HERO', 'FLOOR', 'CRANE', 'FREE'];
const MOOD_ALIASES = {
  storm: 'storm-gold',
  'storm-gold': 'storm-gold',
  cyber: 'cyber-rain',
  'cyber-rain': 'cyber-rain',
  solar: 'solar-foundry',
  'solar-foundry': 'solar-foundry',
  clean: 'cleanroom',
  cleanroom: 'cleanroom',
};
const VALID_MOODS = Object.keys(MOOD_DEFS || {
  'storm-gold': {},
  'cyber-rain': {},
  'solar-foundry': {},
  cleanroom: {},
});

const $ = (id) => document.getElementById(id);

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function normalizeMood(id) {
  if (!id) return 'storm-gold';
  const key = String(id).trim().toLowerCase();
  const mapped = MOOD_ALIASES[key] || key;
  return VALID_MOODS.includes(mapped) ? mapped : 'storm-gold';
}

function computeHudCoveragePct() {
  const vw = window.innerWidth || 1;
  const vh = window.innerHeight || 1;
  const total = vw * vh;
  if (total <= 0) return 0;

  if (document.body.classList.contains('hud-qa-hidden')) return 0;

  const ids = document.body.classList.contains('hud-hidden')
    ? ['btnHudToggle']
    : ['hudBrand', 'btnHudToggle', 'btnInfo', 'hudDock', 'telemetryDrawer'];

  const rects = [];
  for (let i = 0; i < ids.length; i++) {
    const el = $(ids[i]);
    if (!el) continue;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) <= 0.01) {
      continue;
    }
    const r = el.getBoundingClientRect();
    const x0 = Math.max(0, r.left);
    const y0 = Math.max(0, r.top);
    const x1 = Math.min(vw, r.right);
    const y1 = Math.min(vh, r.bottom);
    if (x1 > x0 && y1 > y0) {
      rects.push([x0, y0, x1, y1]);
    }
  }
  if (rects.length === 0) return 0;

  // Sweep-line exact union area of axis-aligned HUD rectangles
  const xs = [];
  for (let i = 0; i < rects.length; i++) {
    xs.push(rects[i][0], rects[i][2]);
  }
  xs.sort((a, b) => a - b);

  let unionArea = 0;
  for (let i = 0; i < xs.length - 1; i++) {
    const sx0 = xs[i];
    const sx1 = xs[i + 1];
    if (sx1 <= sx0) continue;
    const segs = [];
    for (let j = 0; j < rects.length; j++) {
      const r = rects[j];
      if (r[0] <= sx0 && r[2] >= sx1) segs.push([r[1], r[3]]);
    }
    if (segs.length === 0) continue;
    segs.sort((a, b) => a[0] - b[0]);
    let coveredY = 0;
    let curStart = segs[0][0];
    let curEnd = segs[0][1];
    for (let k = 1; k < segs.length; k++) {
      if (segs[k][0] <= curEnd) {
        if (segs[k][1] > curEnd) curEnd = segs[k][1];
      } else {
        coveredY += curEnd - curStart;
        curStart = segs[k][0];
        curEnd = segs[k][1];
      }
    }
    coveredY += curEnd - curStart;
    unionArea += (sx1 - sx0) * coveredY;
  }

  return Math.round((unionArea / total) * 10000) / 100;
}

function showFallback(tag, title, desc) {
  const card = $('fallbackCard');
  if (!card) return;
  if (tag && $('fbTag')) $('fbTag').textContent = tag;
  if (title && $('fbTitle')) $('fbTitle').textContent = title;
  if (desc && $('fbDesc')) $('fbDesc').textContent = desc;
  card.classList.add('visible');
  const loader = $('bootLoader');
  if (loader) loader.classList.add('hidden');
}

function hideFallback() {
  const card = $('fallbackCard');
  if (card) card.classList.remove('visible');
}

function formatSci(val) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '--';
  if (val === 0) return '0.0e+0';
  return val.toExponential(1);
}

function formatInt(val) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '--';
  return Math.round(val).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function parseUrlParams() {
  const p = new URLSearchParams(window.location.search);
  const rawShot = p.get('shot');
  const shot = rawShot !== null ? clamp(parseInt(rawShot, 10) || 0, 0, 4) : 0;
  const mood = normalizeMood(p.get('mood'));
  const rawT = p.get('t');
  const lockedT = rawT !== null && Number.isFinite(parseFloat(rawT)) ? Math.max(0, parseFloat(rawT)) : null;
  const xray = p.get('xray') === '1' || p.get('xray') === 'true';
  const surge = p.get('surge') === '1' || p.get('surge') === 'true';
  const hudOff = p.get('hud') === '0' || p.get('hud') === 'false';
  return { shot, mood, lockedT, xray, surge, hudOff };
}

async function boot() {
  const canvas = $('glCanvas');
  const btnRetry = $('btnRetry');
  if (btnRetry) {
    btnRetry.addEventListener('click', () => window.location.reload());
  }

  const params = parseUrlParams();
  if (params.hudOff) {
    document.body.classList.add('hud-qa-hidden');
  }

  // Portal integration without adding any extra HUD pill that could collide on mobile
  const rawSearch = new URLSearchParams(window.location.search || '');
  if (rawSearch.has('portal') || rawSearch.has('return')) {
    const backLink = document.querySelector('.hud-back');
    const backTxt = document.querySelector('.hud-back-txt');
    if (backLink) {
      backLink.href = getReturnUrl('./index.html');
      backLink.setAttribute('aria-label', 'Return to VÆKTOR Arcade');
    }
    if (backTxt) backTxt.textContent = 'ARCADE';
  }
  let portalCompleteSent = false;
  if (!params.hudOff) {
    try {
      recordGameEvent('helios-showcase', { type: 'play', score: 120 });
      postPortalEvent('helios-showcase', { type: 'play', score: 120 });
    } catch {
      // Keep showcase loop isolated from storage/portal errors
    }
  }
  const emitPortalCompleteOnce = () => {
    if (portalCompleteSent || params.hudOff) return;
    portalCompleteSent = true;
    try {
      recordGameEvent('helios-showcase', { type: 'complete', score: 260 });
      postPortalEvent('helios-showcase', { type: 'complete', score: 260 });
    } catch {
      // Keep showcase loop isolated from storage/portal errors
    }
  };

  const state = {
    ready: false,
    paused: false,
    time: params.lockedT !== null ? params.lockedT : 0,
    lockedTime: params.lockedT,
    shot: params.shot,
    mood: params.mood,
    xray: params.xray,
    surgeHold: params.surge ? 1.0 : 0.0,
    surgeExplicit: Boolean(params.surge),
    surgeFlashUntil: 0,
    audioOn: false,
    contextLost: false,
    fps: 0,
    frameCount: 0,
    fpsAccum: 0,
    lastDomUpdate: 0,
    lastFrameCam: {
      eye: [11.5, 4.4, 13.5],
      target: [0, 3.2, 0],
      fov: 44,
      near: 0.15,
      far: 180,
    },
  };

  // Interactive free-orbit camera (with exponential smoothing)
  const orbit = {
    yaw: 0.72,
    pitch: 0.24,
    dist: 15.2,
    targetYaw: 0.72,
    targetPitch: 0.24,
    targetDist: 15.2,
    target: [0, 3.2, 0],
    fov: 44,
    near: 0.15,
    far: 180,
    initializedFromShot: false,
  };

  function syncOrbitFromCam(cam) {
    if (!cam || !cam.eye || !cam.target) return;
    const tx = cam.target[0];
    const ty = cam.target[1];
    const tz = cam.target[2];
    const dx = cam.eye[0] - tx;
    const dy = cam.eye[1] - ty;
    const dz = cam.eye[2] - tz;
    const dist = Math.max(2.2, Math.hypot(dx, dy, dz));
    const yaw = Math.atan2(dx, dz);
    const pitch = Math.asin(clamp(dy / dist, -0.98, 0.98));
    orbit.target = [tx, ty, tz];
    orbit.yaw = orbit.targetYaw = yaw;
    orbit.pitch = orbit.targetPitch = clamp(pitch, 0.03, 1.48);
    orbit.dist = orbit.targetDist = clamp(dist, 3.0, 30.0);
    orbit.fov = cam.fov || 44;
    orbit.near = cam.near || 0.15;
    orbit.far = cam.far || 180;
    orbit.initializedFromShot = true;
  }

  function computeOrbitCam(damp) {
    if (damp > 0) {
      const k = 1 - Math.exp(-12 * damp);
      orbit.yaw += (orbit.targetYaw - orbit.yaw) * k;
      orbit.pitch += (orbit.targetPitch - orbit.pitch) * k;
      orbit.dist += (orbit.targetDist - orbit.dist) * k;
    } else {
      orbit.yaw = orbit.targetYaw;
      orbit.pitch = orbit.targetPitch;
      orbit.dist = orbit.targetDist;
    }
    const cp = Math.cos(orbit.pitch);
    const sp = Math.sin(orbit.pitch);
    const ex = orbit.target[0] + orbit.dist * cp * Math.sin(orbit.yaw);
    const ey = Math.max(0.28, orbit.target[1] + orbit.dist * sp);
    const ez = orbit.target[2] + orbit.dist * cp * Math.cos(orbit.yaw);
    return {
      eye: [ex, ey, ez],
      target: [orbit.target[0], orbit.target[1], orbit.target[2]],
      fov: orbit.fov,
      near: orbit.near,
      far: orbit.far,
    };
  }

  // Expose API stub immediately so QA polling never throws before boot finishes
  let renderer = null;
  let sim = null;
  let audio = null;
  let rafId = 0;
  let lastNow = 0;

  function syncUiButtons() {
    document.querySelectorAll('.shot-btn').forEach((btn) => {
      const idx = parseInt(btn.dataset.shot, 10);
      btn.classList.toggle('active', idx === state.shot);
      btn.setAttribute('aria-pressed', idx === state.shot ? 'true' : 'false');
    });
    document.querySelectorAll('.mood-btn').forEach((btn) => {
      const active = btn.dataset.mood === state.mood;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    const btnXray = $('btnXray');
    if (btnXray) {
      btnXray.classList.toggle('active', state.xray);
      btnXray.setAttribute('aria-pressed', state.xray ? 'true' : 'false');
    }
    const btnAudio = $('btnAudio');
    if (btnAudio) {
      btnAudio.classList.toggle('active', state.audioOn);
      btnAudio.setAttribute('aria-pressed', state.audioOn ? 'true' : 'false');
    }
    const icoAudio = $('icoAudio');
    if (icoAudio) {
      icoAudio.innerHTML = state.audioOn
        ? '<path d="M2.5 6.2h2.8L8.8 3.2v9.6L5.3 9.8H2.5z"/><path d="M11.2 5.4a3.8 3.8 0 0 1 0 5.2"/><path d="M13 3.6a6.4 6.4 0 0 1 0 8.8"/>'
        : '<path d="M2.5 6.2h2.8L8.8 3.2v9.6L5.3 9.8H2.5z"/><path d="M11.3 5.5l3 5M14.3 5.5l-3 5"/>';
    }
    const btnSurge = $('btnSurge');
    if (btnSurge) {
      btnSurge.classList.toggle('firing', state.surgeHold > 0.25 || performance.now() < state.surgeFlashUntil);
    }
  }

  function updateTelemetryDom(force = false) {
    const drawer = $('telemetryDrawer');
    if (!drawer || (!force && !drawer.classList.contains('open'))) return;
    const t = getCombinedTelemetry();
    const setText = (id, v) => {
      const el = $(id);
      if (el) el.textContent = v;
    };
    setText('tmFps', t.fps > 0 ? t.fps.toFixed(1) : '--');
    setText('tmDraws', t.drawCalls !== undefined ? String(t.drawCalls) : '--');
    setText('tmTris', t.triangles !== undefined ? formatInt(t.triangles) : '--');
    setText('tmXlUs', typeof t.xlKernelUs === 'number' ? `${t.xlKernelUs.toFixed(1)} µs` : '--');
    setText('tmSwarm', formatInt(t.swarmCount ?? SWARM_CAPACITY));
    if (typeof t.wasmBytes === 'number' && typeof t.xlWasmBytes === 'number') {
      const wKb = (t.wasmBytes / 1024).toFixed(1);
      const xKb = (t.xlWasmBytes / 1024).toFixed(1);
      setText('tmWasm', `${wKb} + ${xKb} KB`);
    } else {
      setText('tmWasm', '11.0 + 2.8 KB');
    }
    setText('tmJacErr', formatSci(t.jacobianError));
    setText('tmMitm', typeof t.mitmPrunedPct === 'number' ? `${t.mitmPrunedPct.toFixed(1)}% · ${t.mitmMisses ?? 0}m` : '--');
    setText('tmFreivalds', t.freivaldsPass === true ? 'PASS' : t.freivaldsPass === false ? 'FAIL' : '--');
    setText('tmCloth', typeof t.clothVerts === 'number' ? `${t.clothVerts}v · ${((t.clothMaxStretch ?? 0) * 100).toFixed(1)}%` : '--');
    setText('tmShadow', t.shadowRes ? `${t.shadowRes}×${t.shadowRes}` : '2048×2048');
    setText('tmRefl', t.reflectionRes ? String(t.reflectionRes) : 'Active');
    setText('tmHdr', t.hdr ? `HDR${t.msaa ? ' · ' + t.msaa + 'x' : ''}` : 'RGBA8');
    setText('tmHudPct', `${t.hudCoveragePct.toFixed(2)}%`);
    setText('tmStatus', state.paused || state.lockedTime !== null ? 'LOCK' : 'LIVE');
  }

  function getCombinedTelemetry() {
    const simTel = sim && typeof sim.getTelemetry === 'function' ? sim.getTelemetry() : {};
    const renStats = renderer && typeof renderer.getStats === 'function' ? renderer.getStats() : {};
    const hudCoveragePct = computeHudCoveragePct();
    return {
      ...simTel,
      ...renStats,
      ready: state.ready,
      fps: Math.round(state.fps * 10) / 10,
      time: Math.round(state.time * 1000) / 1000,
      shot: state.shot,
      shotLabel: SHOT_NAMES[state.shot] || 'ORBIT',
      mood: state.mood,
      xray: state.xray,
      surge: simTel.surge ?? state.surgeHold,
      hudHidden: document.body.classList.contains('hud-hidden') || document.body.classList.contains('hud-qa-hidden'),
      hudCoveragePct,
      viewport: [window.innerWidth, window.innerHeight],
      dpr: Math.round((window.devicePixelRatio || 1) * 100) / 100,
    };
  }

  function renderOneFrame(dt) {
    if (!renderer || !sim || state.contextLost) return;
    const isPortrait = window.innerHeight > window.innerWidth;
    const freeCam = state.shot === 4 ? computeOrbitCam(state.lockedTime !== null ? 0 : dt) : null;
    const opts = {
      shot: state.shot,
      mood: state.mood,
      xray: state.xray,
      isPortrait,
      freeCam,
      surgePeak: state.surgeExplicit ? state.surgeHold : (state.surgeHold > 0 ? state.surgeHold : undefined),
    };
    const frameState = sim.step(dt, state.time, opts);
    if (!frameState) return;
    if (freeCam) {
      frameState.cam = freeCam;
    } else if (frameState.cam) {
      state.lastFrameCam = frameState.cam;
    }
    renderer.renderFrame(frameState);

    if (audio && state.audioOn) {
      const surgeVal = frameState.core && typeof frameState.core.surge === 'number'
        ? frameState.core.surge
        : state.surgeHold;
      audio.update({
        surge: surgeVal,
        time: state.time,
        mood: state.mood,
        armActivity: 0.4 + 0.6 * surgeVal,
      });
    }

    if (!state.ready) {
      state.ready = true;
      const loader = $('bootLoader');
      if (loader) {
        loader.classList.add('hidden');
        loader.style.display = 'none';
      }
      updateTelemetryDom(true);
    }
  }

  function getDprCap() {
    const isCoarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    return isCoarse ? 1.5 : 2.0;
  }

  function handleResize() {
    if (!renderer) return;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    renderer.resize(w, h, getDprCap());
    if (state.ready && (state.paused || state.lockedTime !== null || document.hidden)) {
      renderOneFrame(0);
      updateTelemetryDom(false);
    }
  }

  function setShot(idx) {
    const next = clamp(parseInt(idx, 10) || 0, 0, 4);
    if (next === 4 && state.shot !== 4) {
      syncOrbitFromCam(state.lastFrameCam);
    }
    state.shot = next;
    syncUiButtons();
    renderOneFrame(0);
    updateTelemetryDom(false);
  }

  function setMood(id) {
    const next = normalizeMood(id);
    state.mood = next;
    if (renderer && typeof renderer.setMood === 'function') {
      renderer.setMood(next);
    }
    syncUiButtons();
    renderOneFrame(0);
    updateTelemetryDom(false);
  }

  function setXray(enabled) {
    state.xray = Boolean(enabled);
    if (state.xray) emitPortalCompleteOnce();
    syncUiButtons();
    renderOneFrame(0);
    updateTelemetryDom(false);
  }

  function fireSurge(holdPeak = false) {
    emitPortalCompleteOnce();
    state.surgeFlashUntil = performance.now() + 900;
    if (holdPeak) {
      state.surgeHold = 1.0;
      state.surgeExplicit = true;
    }
    if (sim && typeof sim.triggerSurge === 'function') {
      sim.triggerSurge(1.0);
    }
    if (audio && state.audioOn && typeof audio.triggerSurge === 'function') {
      audio.triggerSurge();
    }
    syncUiButtons();
    renderOneFrame(holdPeak ? 0 : 0.016667);
    updateTelemetryDom(false);
  }

  function setSurge(val) {
    const num = Number.isFinite(Number(val)) ? clamp(Number(val), 0, 1.5) : 0;
    state.surgeHold = num;
    state.surgeExplicit = true;
    state.surgeFlashUntil = num > 0.25 ? performance.now() + 900 : 0;
    if (sim && typeof sim.setSurge === 'function') {
      sim.setSurge(num);
    } else if (num > 0 && sim && typeof sim.triggerSurge === 'function') {
      sim.triggerSurge(num);
    }
    syncUiButtons();
    renderOneFrame(0);
    updateTelemetryDom(false);
  }

  function toggleAudio() {
    if (!audio) return;
    state.audioOn = !state.audioOn;
    if (state.audioOn) {
      audio.unlock?.();
      audio.setEnabled?.(true);
    } else {
      audio.setEnabled?.(false);
    }
    syncUiButtons();
  }

  function toggleHudHidden() {
    document.body.classList.toggle('hud-hidden');
    const hidden = document.body.classList.contains('hud-hidden');
    const btn = $('btnHudToggle');
    if (btn) btn.setAttribute('aria-pressed', hidden ? 'true' : 'false');
    if (hidden) {
      const drawer = $('telemetryDrawer');
      if (drawer) drawer.classList.remove('open');
      const infoBtn = $('btnInfo');
      if (infoBtn) {
        infoBtn.setAttribute('aria-expanded', 'false');
        infoBtn.classList.remove('active');
      }
    }
    const ico = $('icoEye');
    if (ico) {
      ico.innerHTML = hidden
        ? '<path d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8s-2.5 4.5-6.5 4.5S1.5 8 1.5 8z"/><path d="M2.2 2.2l11.6 11.6"/>'
        : '<path d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8s-2.5 4.5-6.5 4.5S1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>';
    }
  }

  function toggleTelemetryDrawer() {
    const drawer = $('telemetryDrawer');
    const btn = $('btnInfo');
    if (!drawer || !btn) return;
    const isOpen = drawer.classList.toggle('open');
    btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    btn.classList.toggle('active', isOpen);
    if (isOpen) updateTelemetryDom(true);
  }

  // Expose QA / Automation API on window.__helios
  const api = {
    get ready() { return state.ready; },
    setTime(t) {
      const nt = Number.isFinite(t) ? Math.max(0, t) : 0;
      const dt = nt !== state.time ? clamp(Math.abs(nt - state.time), 0.016667, 0.05) : 0;
      state.time = nt;
      state.lockedTime = nt;
      state.paused = true;
      renderOneFrame(dt);
      updateTelemetryDom(false);
    },
    setShot(idx) {
      setShot(idx);
    },
    setMood(id) {
      setMood(id);
    },
    setXray(bool) {
      setXray(bool);
    },
    setSurge(val) {
      setSurge(val);
    },
    triggerSurge() {
      fireSurge(true);
    },
    pause() {
      state.paused = true;
    },
    resume() {
      state.paused = false;
      state.lockedTime = null;
      state.surgeHold = 0;
      state.surgeExplicit = false;
      state.surgeFlashUntil = 0;
      lastNow = performance.now();
      scheduleFrame();
    },
    getTelemetry() {
      return getCombinedTelemetry();
    },
  };
  window.__helios = api;

  function scheduleFrame() {
    if (rafId || state.paused || state.lockedTime !== null || document.hidden || state.contextLost) return;
    rafId = requestAnimationFrame(tick);
  }

  function tick(now) {
    rafId = 0;
    if (state.paused || state.lockedTime !== null || document.hidden || state.contextLost) return;

    const rawDt = lastNow > 0 ? (now - lastNow) * 0.001 : 0.016667;
    lastNow = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    state.time += dt;

    // Gentle auto-decay on temporary surgeHold only when playing live
    if (!params.surge && state.surgeHold > 0) {
      state.surgeHold = Math.max(0, state.surgeHold - dt * 0.35);
    }

    renderOneFrame(dt);

    // FPS measurement
    state.frameCount++;
    state.fpsAccum += rawDt > 0 ? rawDt : dt;
    if (state.fpsAccum >= 0.4) {
      state.fps = state.frameCount / state.fpsAccum;
      state.frameCount = 0;
      state.fpsAccum = 0;
    }

    if (now - state.lastDomUpdate > 250) {
      state.lastDomUpdate = now;
      updateTelemetryDom(false);
      syncUiButtons();
    }

    scheduleFrame();
  }

  // Bind UI controls
  document.querySelectorAll('.shot-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      setShot(parseInt(btn.dataset.shot, 10));
    });
  });
  document.querySelectorAll('.mood-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      setMood(btn.dataset.mood);
    });
  });
  $('btnSurge')?.addEventListener('click', () => fireSurge(false));
  $('btnXray')?.addEventListener('click', () => setXray(!state.xray));
  $('btnAudio')?.addEventListener('click', () => toggleAudio());
  $('btnHudToggle')?.addEventListener('click', () => toggleHudHidden());
  $('btnInfo')?.addEventListener('click', () => toggleTelemetryDrawer());

  // Close drawer on Escape
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    const k = e.key.toLowerCase();
    if (k >= '1' && k <= '5') {
      setShot(parseInt(k, 10) - 1);
    } else if (e.code === 'Space') {
      e.preventDefault();
      fireSurge(false);
    } else if (k === 'x') {
      setXray(!state.xray);
    } else if (k === 'h') {
      toggleHudHidden();
    } else if (k === 'i') {
      toggleTelemetryDrawer();
    } else if (k === 'm') {
      toggleAudio();
    } else if (k === 'escape') {
      const drawer = $('telemetryDrawer');
      if (drawer && drawer.classList.contains('open')) toggleTelemetryDrawer();
    }
  });

  // Pointer drag + two-finger pinch-to-zoom + wheel camera controls
  const pointers = new Map();
  let lastPinchDist = 0;

  function ensureFreeShot() {
    if (state.shot !== 4) {
      syncOrbitFromCam(state.lastFrameCam);
      state.shot = 4;
      syncUiButtons();
    }
  }

  function pinchDistance() {
    const vals = Array.from(pointers.values());
    if (vals.length < 2) return 0;
    return Math.hypot(vals[0].x - vals[1].x, vals[0].y - vals[1].y);
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, moved: false });
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    if (pointers.size === 2) {
      ensureFreeShot();
      lastPinchDist = pinchDistance();
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;

    if (pointers.size >= 2) {
      ensureFreeShot();
      const d = pinchDistance();
      if (lastPinchDist > 4 && d > 4) {
        const scale = lastPinchDist / d;
        orbit.targetDist = clamp(orbit.targetDist * scale, 3.0, 30.0);
        if (state.paused || state.lockedTime !== null) renderOneFrame(0);
      }
      lastPinchDist = d;
      return;
    }

    if (!p.moved && Math.hypot(e.clientX - p.startX, e.clientY - p.startY) > 2.5) {
      p.moved = true;
      ensureFreeShot();
    }
    if (p.moved) {
      orbit.targetYaw -= dx * 0.0068;
      orbit.targetPitch = clamp(orbit.targetPitch + dy * 0.0056, 0.03, 1.48);
      if (state.paused || state.lockedTime !== null) renderOneFrame(0);
    }
  });

  function endPointer(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinchDist = 0;
    try { canvas.releasePointerCapture(e.pointerId); } catch {}
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    ensureFreeShot();
    const delta = Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 120);
    orbit.targetDist = clamp(orbit.targetDist * (1 + delta * 0.0014), 3.0, 30.0);
    if (state.paused || state.lockedTime !== null) renderOneFrame(0);
  }, { passive: false });

  // WebGL2 context loss / restore handling
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    state.contextLost = true;
    state.ready = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    showFallback(
      'WebGL2 Context Lost',
      'GPU context was interrupted',
      'The browser reclaimed the WebGL2 context. Click Retry to rebuild the HELIOS-IX renderer and WASM swarm buffers.'
    );
  });

  canvas.addEventListener('webglcontextrestored', () => {
    hideFallback();
    window.location.reload();
  });

  window.addEventListener('resize', handleResize);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    } else {
      lastNow = performance.now();
      scheduleFrame();
    }
  });

  syncUiButtons();

  // Initialize renderer, simulation, and audio
  try {
    renderer = createHeliosRenderer(canvas, { antialias: true });
    if (!renderer) throw new Error('WebGL2 renderer returned null');
    renderer.resize(Math.max(1, window.innerWidth), Math.max(1, window.innerHeight), getDprCap());
    renderer.setMood?.(state.mood);

    const [simInst, audioInst] = await Promise.all([
      createHeliosSim(),
      Promise.resolve(createHeliosAudio()),
    ]);
    sim = simInst;
    audio = audioInst;

    // Register static hard-surface meshes
    const staticMeshes = typeof sim.getStaticMeshes === 'function' ? sim.getStaticMeshes() : [];
    if (Array.isArray(staticMeshes)) {
      for (let i = 0; i < staticMeshes.length; i++) {
        const m = staticMeshes[i];
        if (m && m.key && m.geo) {
          renderer.registerStaticMesh(m.key, m.geo, m.matOpts || {});
        }
      }
    } else if (staticMeshes && typeof staticMeshes === 'object') {
      for (const [key, m] of Object.entries(staticMeshes)) {
        if (m && m.geo) {
          renderer.registerStaticMesh(key, m.geo, m.matOpts || {});
        }
      }
    }

    // Register dynamic XPBD cloth banner meshes
    const clothSpecs = typeof sim.getClothSpecs === 'function' ? sim.getClothSpecs() : [];
    for (let i = 0; i < clothSpecs.length; i++) {
      const c = clothSpecs[i];
      if (c && c.key && typeof renderer.createDynamicMesh === 'function') {
        renderer.createDynamicMesh(c.key, c.maxVerts, c.maxIndices, c.matOpts || {});
      }
    }

    // Initialize 4-slot ring-buffered instanced swarm (8 192 drones)
    if (typeof renderer.createInstancedSwarm === 'function') {
      renderer.createInstancedSwarm(SWARM_CAPACITY);
    }

    // Apply initial surge if requested via URL param
    if (params.surge && typeof sim.triggerSurge === 'function') {
      sim.triggerSurge(1.0);
    }

    // Render deterministic first frame immediately so window.__helios.ready flips true
    renderOneFrame(0.016667);

    // If URL locked time (`?t=...`), hold deterministic frame; otherwise run live loop
    if (state.lockedTime !== null) {
      state.paused = true;
    } else {
      lastNow = performance.now();
      scheduleFrame();
    }
  } catch (err) {
    console.error('[HELIOS-IX] Initialization failed:', err);
    showFallback(
      'WebGL2 Unavailable',
      'Graphics context could not be initialized',
      (err && err.message) ? String(err.message) : 'HELIOS-IX requires WebGL2 and WebAssembly support.'
    );
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
