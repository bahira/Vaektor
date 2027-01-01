// CHRONO AETHER — Browser UI Controller (Zero CDN, Zero Three.js)
// Wires sim.mjs, renderer.mjs, audio.mjs, classic Royal-Blue FF windows,
// interactive SVG Sphere Grid, Linked Materia, Draw & Junction, Espers,
// FFX CTB timeline preview w/ ▲+N/▼-N deltas, FFVIII multi-step Gunblade
// Trigger ring, click-to-move, touch D-pad, diegetic labels, Quest tracker,
// Director/Orbit camera toggle, Save/Load Chronicle, VKP1 Replay & Ed25519 Receipt.

import { createChronoSim } from './sim.mjs';
import { createChronoRenderer } from './renderer.mjs';
import { createChronoAudio } from './audio.mjs';
import { getReturnUrl, recordGameEvent, postPortalEvent } from '../engine/portal-bridge.mjs';
import {
  ERA_ORDER,
  ERAS,
  ZONES,
  SKY_ISLANDS,
  SKY_DISCOVERIES,
  MAIN_CHAPTERS,
  SIDE_QUESTS,
  CUTSCENES,
  HERO_TEMPLATES,
  MATERIA_CATALOG,
  JUNCTION_SPELLS,
  ESPER_CATALOG,
  SPHERE_GRID_NODES,
  DUAL_TECHS,
  TRIPLE_TECHS,
  NPCS_BY_ERA,
  INTERACTABLES_BY_ERA,
  ENCOUNTERS,
} from './story-data.mjs';
import { VOICE_MANIFEST, getVoiceEntry } from './voice-manifest.mjs';

const $ = (id) => document.getElementById(id);

const KNOWN_PORTRAITS = new Set([
  'cael', 'lyra', 'vivi', 'garnet', 'melchior', 'mog', 'lavos',
  'sentinel', 'wraith', 'magitek', 'bahamut',
]);

const SPEAKER_DISPLAY = {
  cael: 'Cael',
  lyra: 'Lyra',
  vivi: 'Vivi-Lucca',
  garnet: 'Garnet-Locke',
  melchior: 'Melchior-Cid',
  mog: 'MOG-IX',
  lavos: 'Lavos-Sin',
  sentinel: 'Zeal Sentinel',
  wraith: 'Farplane Wraith',
  magitek: 'Magitek Armor',
  bahamut: 'Bahamut',
};

const TOTAL_CHESTS = Object.values(ZONES || {}).reduce((acc, z) => acc + (z.chests?.length || 0), 0) || 14;

function resolveActorId(actorId, speaker) {
  const raw = String(actorId || '').toLowerCase().trim();
  if (KNOWN_PORTRAITS.has(raw)) return raw;
  const sp = String(speaker || '').toLowerCase();
  for (const id of KNOWN_PORTRAITS) {
    if (sp.includes(id)) return id;
  }
  return 'cael';
}

function getPortraitUrl(actorId, speaker) {
  return `./assets/ca-${resolveActorId(actorId, speaker)}-front.png`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatCompassHeading(yawRad) {
  const degRaw = ((-Number(yawRad || 0) * 180) / Math.PI) % 360;
  const deg = (degRaw + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const card = dirs[Math.round(deg / 45) % 8];
  return `${card} ${String(Math.round(deg)).padStart(3, '0')}°`;
}

function formatRewardSummary(rw) {
  if (!rw || typeof rw !== 'object') return '';
  const parts = [];
  if (rw.sphereLevels) parts.push(`+${rw.sphereLevels} S.Lv`);
  if (rw.spell) parts.push(`${rw.amount || 1}× ${JUNCTION_SPELLS[rw.spell]?.name || rw.spell}`);
  if (rw.gp) parts.push(`${rw.gp} GP`);
  if (rw.wxp) parts.push(`+${rw.wxp} WXP`);
  if (rw.limit) parts.push(`+${rw.limit}% LB`);
  if (rw.healFull) parts.push('Full Heal');
  if (rw.partyBonus) {
    for (const [k, v] of Object.entries(rw.partyBonus)) {
      parts.push(`+${v} ${k.toUpperCase()}`);
    }
  }
  return parts.join(' · ');
}

function heroPortraitSvg(heroId, accent) {
  const imgMap = {
    cael: './assets/ca-cael-front.png',
    lyra: './assets/ca-lyra-front.png',
    vivi: './assets/ca-vivi-front.png',
    garnet: './assets/ca-garnet-front.png',
  };
  const src = imgMap[heroId] || imgMap.cael;
  return `<div class="port-frame" style="border-color:${accent};background:radial-gradient(circle at 50% 35%, ${accent}44, rgba(4,10,30,0.94))">
    <img src="${src}" alt="${heroId}" class="port-img" decoding="async" />
  </div>`;
}

function parseParams() {
  const p = new URLSearchParams(window.location.search || '');
  return {
    era: p.get('era'),
    battle: p.get('battle'),
    hudOff: p.get('hud') === '0' || p.get('hud') === 'false',
    hasPortal: p.has('portal') || p.has('return'),
  };
}

async function boot() {
  const params = parseParams();
  if (params.hudOff) document.body.classList.add('hud-qa-hidden');
  if (params.hasPortal) {
    const back = $('hudBack');
    if (back) back.href = getReturnUrl('./index.html');
  }

  const canvas = $('glCanvas');
  const renderer = createChronoRenderer(canvas);
  const sim = await createChronoSim({
    wasmUrl: './vaektor.wasm',
    xlWasmUrl: './vaektor-xl-simd.wasm',
  });
  const audio = createChronoAudio();

  function safeSfx(name) {
    try {
      if (audio && typeof audio.sfx === 'function') audio.sfx(name);
    } catch { /* ignore audio errors */ }
  }

  function safePlayVoice(voiceId) {
    if (!voiceId) return;
    try {
      if (audio && typeof audio.playVoice === 'function') {
        audio.unlock?.();
        audio.playVoice(voiceId);
      }
    } catch { /* ignore voice playback errors */ }
  }

  function setMusicModeSafe(modeKey) {
    try {
      if (audio && typeof audio.setMusicMode === 'function') audio.setMusicMode(modeKey);
      else if (audio && typeof audio.setMode === 'function') audio.setMode(modeKey);
    } catch { /* ignore music errors */ }
  }

  function resolveDesiredMusicMode(st) {
    if (st.mode === 'title') return 'title';
    if (st.mode === 'sky_map') return 'sky';
    if (st.mode === 'victory') return 'victory';
    if (st.mode === 'battle') {
      if (st.ruinPhase) return 'ruin';
      const zone = st.zoneId ? ZONES[st.zoneId] : null;
      const encId = st.battle?.encounterId || zone?.encounterId || ERAS[st.eraId]?.encounterId;
      const enc = encId ? ENCOUNTERS[encId] : null;
      const isBoss = Boolean(st.battle?.isBoss || enc?.isBoss || st.eraId === 'inf' || st.zoneId === 'end_of_time');
      return isBoss ? 'farplane' : 'battle';
    }
    const zone = st.zoneId ? ZONES[st.zoneId] : null;
    return zone?.musicMode || ERAS[st.eraId]?.musicMode || 'zeal';
  }

  const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;
  const QUALITY_ORDER = ['ultra', 'high', 'perf'];
  const SWARM_BUDGET = { ultra: 2048, high: 1280, perf: 640 };
  let currentQuality = isCoarsePointer ? 'high' : 'ultra';

  function resize() {
    const cap = currentQuality === 'perf' ? 1.0 : currentQuality === 'high' ? 1.5 : 2.0;
    const dpr = Math.min(window.devicePixelRatio || 1, isCoarsePointer ? Math.min(cap, 1.5) : cap);
    renderer.resize(window.innerWidth, window.innerHeight, dpr);
  }

  function applyQuality(q, { silent = false } = {}) {
    const next = QUALITY_ORDER.includes(q) ? q : 'ultra';
    currentQuality = next;
    if (typeof renderer.setQuality === 'function') renderer.setQuality(next);
    if (typeof sim.setSwarmBudget === 'function') sim.setSwarmBudget(SWARM_BUDGET[next]);
    const btn = $('btnQuality');
    if (btn) {
      btn.textContent = next.toUpperCase();
      btn.classList.remove('qual-ultra', 'qual-high', 'qual-perf');
      btn.classList.add(`qual-${next}`);
      btn.setAttribute('aria-label', `Graphics Quality: ${next.toUpperCase()}`);
    }
    const tdQ = $('tdQuality');
    if (tdQ) tdQ.textContent = next.toUpperCase();
    const tdSimd = $('tdSimd');
    if (tdSimd) {
      const cnt = (sim.swarmCount || SWARM_BUDGET[next]).toLocaleString();
      tdSimd.textContent = sim.usingXlSimd ? `SIMD128 (${cnt})` : `JS (${cnt})`;
    }
    if (!silent) {
      showToast(`Quality: ${next.toUpperCase()} (${SWARM_BUDGET[next]} Pyreflies)`, 1600);
    }
  }

  applyQuality(currentQuality, { silent: true });
  resize();
  window.addEventListener('resize', resize);

  const bootStatusEl = $('bootStatus');
  const titleBtnsEl = $('titleActions');
  const initialEra = params.era || (params.battle === 'boss' ? 'inf' : '1000');
  await renderer.initAssets(
    (msg) => {
      if (bootStatusEl) bootStatusEl.textContent = msg;
    },
    { initialEra, initialBattle: params.battle }
  );
  if (bootStatusEl) bootStatusEl.classList.add('hidden');
  if (titleBtnsEl) titleBtnsEl.classList.remove('hidden');

  // Toast helper
  let toastTimer = null;
  function showToast(msg, durationMs = 2400) {
    const el = $('toastBanner');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), durationMs);
  }

  // Input & UI state
  const keys = new Set();
  const dpadDirs = new Set();
  let moveTarget = null; // { x, z } for click-to-move
  let lastSwarm = sim.initialSwarm;
  let partyMenuOpen = false;
  let partyTab = 'materia';
  let questMenuOpen = false;
  let questTab = 'chronicle';
  let selectedHeroId = 'cael';
  let ctbPreview = null;
  let lastMode = 'title';
  let lastMusicMode = '';
  let victoryAudioPlayed = false;
  let prevPartsBroken = 0;
  let prevSummonActive = false;
  let prevPreemptiveShown = false;
  let lastCmdSig = '';
  let lastPartySig = '';
  let lastEnemySig = '';
  let lastCtbSig = '';
  let lastPopupHtml = '';
  let lastLogText = '';
  let lastDialogueBeatKey = '';
  let lastDialogueChoicesSig = '';
  let currentDialogueVoiceId = '';
  let dialogueWaveTimer = null;
  let lastVoiceEventSig = '';
  let voiceCaptionHideTimer = null;
  let voiceCaptionFadeTimer = null;
  let diegeticActiveCount = 0;
  const diegeticPool = new Map();

  function syncMusic() {
    const desired = resolveDesiredMusicMode(sim.state);
    if (desired && desired !== lastMusicMode) {
      lastMusicMode = desired;
      setMusicModeSafe(desired);
    }
  }

  function resetBattleHudSigs() {
    lastCmdSig = '';
    lastPartySig = '';
    lastEnemySig = '';
    lastCtbSig = '';
  }

  $('btnQuality')?.addEventListener('click', () => {
    audio.unlock();
    safeSfx('cursor');
    const idx = QUALITY_ORDER.indexOf(currentQuality);
    const next = QUALITY_ORDER[(idx + 1) % QUALITY_ORDER.length];
    applyQuality(next);
  });

  function syncCameraModeUi() {
    const mode = typeof renderer.getCameraMode === 'function' ? renderer.getCameraMode() : 'director';
    const isOrbit = mode === 'orbit';
    const btn = $('btnCamMode');
    if (btn) {
      btn.textContent = isOrbit ? 'ORBIT 360°' : 'DIRECTOR';
      btn.classList.toggle('orbit-on', isOrbit);
    }
    const hint = $('orbitHint');
    if (hint) hint.classList.toggle('hidden', !isOrbit);
  }

  function setCamMode(nextMode) {
    if (typeof renderer.setCameraMode === 'function') {
      renderer.setCameraMode(nextMode);
    }
    if (nextMode === 'orbit') moveTarget = null;
    syncCameraModeUi();
  }

  $('btnCamMode')?.addEventListener('click', () => {
    audio.unlock();
    safeSfx('cursor');
    const cur = typeof renderer.getCameraMode === 'function' ? renderer.getCameraMode() : 'director';
    const next = cur === 'orbit' ? 'director' : 'orbit';
    setCamMode(next);
    showToast(next === 'orbit' ? 'Orbit 360° Camera — Drag to rotate, scroll to zoom' : 'Director Camera active', 1800);
  });

  // Ground click-to-move using iterative screen->world inversion via renderer.projectToScreen
  function screenToFloorXZ(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const tx = clientX - rect.left;
    const ty = clientY - rect.top;
    let x = sim.state.playerX;
    let z = sim.state.playerZ;
    const eps = 0.25;
    for (let iter = 0; iter < 5; iter++) {
      const p0 = renderer.projectToScreen(x, 0, z);
      const px = renderer.projectToScreen(x + eps, 0, z);
      const pz = renderer.projectToScreen(x, 0, z + eps);
      if (!p0 || !px || !pz) return null;
      const ex = tx - p0.x;
      const ey = ty - p0.y;
      if (Math.hypot(ex, ey) < 2.0) break;
      const j00 = (px.x - p0.x) / eps;
      const j10 = (px.y - p0.y) / eps;
      const j01 = (pz.x - p0.x) / eps;
      const j11 = (pz.y - p0.y) / eps;
      const det = j00 * j11 - j01 * j10;
      if (Math.abs(det) < 1e-4) break;
      let dx = (j11 * ex - j01 * ey) / det;
      let dz = (-j10 * ex + j00 * ey) / det;
      const step = Math.hypot(dx, dz);
      if (step > 8.0) { dx *= 8.0 / step; dz *= 8.0 / step; }
      x = Math.max(-12.2, Math.min(12.2, x + dx));
      z = Math.max(-11.0, Math.min(11.0, z + dz));
    }
    return { x, z };
  }

  let canvasDown = null;
  canvas.addEventListener('pointerdown', (e) => {
    canvasDown = { x: e.clientX, y: e.clientY, t: performance.now() };
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!canvasDown) return;
    const dist = Math.hypot(e.clientX - canvasDown.x, e.clientY - canvasDown.y);
    const dt = performance.now() - canvasDown.t;
    canvasDown = null;
    if (dist > 8 || dt > 380) return; // Drag gesture, not click
    if (sim.state.mode !== 'explore' || partyMenuOpen) return;
    if (typeof renderer.getCameraMode === 'function' && renderer.getCameraMode() === 'orbit') return;
    audio.unlock();
    if (sim.state.dialogue) {
      handleInteract();
      return;
    }
    const pt = screenToFloorXZ(e.clientX, e.clientY);
    if (pt) {
      moveTarget = pt;
      safeSfx('cursor');
    }
  });

  // Compact mobile touch D-pad bindings
  const dpadEl = $('touchDpad');
  if (dpadEl) {
    dpadEl.querySelectorAll('[data-dir]').forEach((btn) => {
      const dir = btn.dataset.dir;
      const start = (e) => {
        e.preventDefault();
        audio.unlock();
        moveTarget = null;
        dpadDirs.add(dir);
        btn.classList.add('held');
      };
      const stop = () => {
        dpadDirs.delete(dir);
        btn.classList.remove('held');
      };
      btn.addEventListener('pointerdown', start);
      btn.addEventListener('pointerup', stop);
      btn.addEventListener('pointercancel', stop);
      btn.addEventListener('pointerleave', stop);
    });
  }
  $('dpadAction')?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    handleInteract();
  });

  function handleInteract() {
    if (partyMenuOpen || questMenuOpen) return;
    if (sim.state.mode === 'sky_map') {
      if (typeof sim.trySkyInteract === 'function') {
        const sr = sim.trySkyInteract();
        if (sr?.kind === 'discovery') { safeSfx('chest'); showToast(`Sky Discovery: ${sr.name || 'Landmark Found'}!`); }
        else if (sr?.kind === 'dock') { safeSfx('era'); syncMusic(); }
        else safeSfx('cursor');
      } else if (typeof sim.tryInteract === 'function') {
        const sr = sim.tryInteract();
        if (sr?.kind === 'dock' || sr?.kind === 'gate') { safeSfx('era'); syncMusic(); }
        else if (sr?.kind === 'discovery' || sr?.kind === 'chest') safeSfx('chest');
        else if (sr) safeSfx('cursor');
      } else {
        const nearIsl = findNearestSkyIsland(sim.state);
        if (nearIsl && nearIsl.dist < 10) dockAtIsland(nearIsl.island);
      }
      renderUI();
      return;
    }
    if (sim.state.mode !== 'explore') return;
    moveTarget = null;
    const r = sim.tryInteract();
    if (!r) return;
    if (r.kind === 'gate' || r.kind === 'exit' || r.kind === 'sky') { safeSfx('era'); syncMusic(); }
    else if (r.kind === 'chest') { safeSfx('chest'); showToast('Relic acquired!'); }
    else if (r.kind === 'draw') { safeSfx('magic'); showToast(`Drew ${r.item?.amount || ''} ${JUNCTION_SPELLS[r.item?.spell]?.name || r.item?.spell || 'Spell'}!`); }
    else if (r.kind === 'battle') { safeSfx('confirm'); syncMusic(); }
    else safeSfx('cursor');
    renderUI();
  }

  function advanceDialogueBeat(choiceIdx = null) {
    const st = sim.state;
    const active = getActiveDialogueState(st);
    if (!active) return;
    if (choiceIdx !== null && Array.isArray(active.beat.choices) && active.beat.choices.length > 0) {
      if (typeof sim.chooseCutsceneOption === 'function') sim.chooseCutsceneOption(choiceIdx);
      else if (typeof sim.selectDialogueChoice === 'function') sim.selectDialogueChoice(choiceIdx);
      else if (typeof sim.advanceCutscene === 'function') sim.advanceCutscene(choiceIdx);
      else sim.tryInteract?.();
      safeSfx('confirm');
      renderUI();
      return;
    }
    // If beat requires a choice, don't skip past it via generic Enter/Click
    if (Array.isArray(active.beat.choices) && active.beat.choices.length > 0) return;
    if (typeof sim.advanceCutscene === 'function') sim.advanceCutscene();
    else sim.tryInteract?.();
    safeSfx('cursor');
    renderUI();
  }

  function findNearestSkyIsland(st) {
    const shipX = st.airship?.x ?? st.skyShip?.x ?? st.playerX ?? 0;
    const shipZ = st.airship?.z ?? st.skyShip?.z ?? st.playerZ ?? 0;
    let best = null;
    for (const isl of SKY_ISLANDS) {
      const dist = Math.hypot(shipX - isl.x, shipZ - isl.z);
      if (!best || dist < best.dist) best = { island: isl, dist };
    }
    return best;
  }

  function boardOrToggleSkyMap() {
    if (sim.state.mode === 'battle' || sim.state.mode === 'title') return;
    audio.unlock();
    moveTarget = null;
    if (questMenuOpen) toggleQuestMenu(false);
    if (partyMenuOpen) togglePartyMenu(false);
    if (sim.state.activeCutscene) sim.state.activeCutscene = null;
    if (sim.state.dialogue) sim.state.dialogue = null;
    if (sim.state.mode === 'sky_map') {
      if (typeof sim.exitSkyMap === 'function') sim.exitSkyMap();
      else if (typeof sim.enterZone === 'function') sim.enterZone(sim.state.zoneId || 'zeal_plaza');
      else sim.shiftEra(sim.state.eraId || '1000');
      safeSfx('era');
      showToast('Returned to surface');
    } else {
      if (typeof sim.enterSkyMap === 'function') sim.enterSkyMap();
      else if (typeof sim.boardAirship === 'function') sim.boardAirship();
      else if (typeof sim.openSkyMap === 'function') sim.openSkyMap();
      else {
        sim.state.mode = 'sky_map';
        showToast('Epoch-Invincible airborne — Sail the Sky-Sea!');
      }
      safeSfx('era');
    }
    syncMusic();
    renderUI();
  }

  function dockAtIsland(isl) {
    if (!isl) return;
    audio.unlock();
    moveTarget = null;
    if (typeof sim.dockIsland === 'function') sim.dockIsland(isl.id);
    else if (typeof sim.enterZone === 'function') sim.enterZone(isl.zoneId);
    else {
      const zone = ZONES[isl.zoneId];
      if (zone?.eraId === 'inf') { sim.shiftEra('inf'); }
      else if (zone?.eraId) sim.shiftEra(zone.eraId);
    }
    safeSfx('era');
    showToast(`Docked at ${isl.name} (${isl.year})`);
    syncMusic();
    renderUI();
  }

  function jumpToZone(zone) {
    if (!zone) return;
    audio.unlock();
    moveTarget = null;
    stopReplayIfActive();
    if (questMenuOpen) toggleQuestMenu(false);
    if (typeof sim.enterZone === 'function') {
      sim.enterZone(zone.id);
    } else if (zone.id === 'end_of_time') {
      prevPartsBroken = 0; prevSummonActive = false; prevPreemptiveShown = false;
      sim.startBossShowcase();
    } else if (zone.eraId) {
      sim.shiftEra(zone.eraId);
    }
    safeSfx('era');
    showToast(`${zone.name}`);
    syncMusic();
    renderUI();
  }

  window.addEventListener('keydown', (e) => {
    keys.add(e.code);
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      moveTarget = null;
    }
    // Dialogue beat advancement takes top priority
    const activeDlg = getActiveDialogueState(sim.state);
    if (activeDlg && !partyMenuOpen && !questMenuOpen && (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyE')) {
      e.preventDefault();
      advanceDialogueBeat();
      return;
    }
    if (sim.state.mode === 'battle' && sim.state.battle?.triggerWindow && (e.code === 'Space' || e.code === 'KeyR' || e.code === 'Enter')) {
      e.preventDefault();
      const res = sim.fireTriggerInput();
      if (res.active) safeSfx(res.hit ? 'gunblade' : 'slash');
      return;
    }
    if (e.code === 'KeyE' && (sim.state.mode === 'explore' || sim.state.mode === 'sky_map') && !partyMenuOpen && !questMenuOpen) {
      handleInteract();
    }
    if ((e.code === 'KeyP' || e.code === 'Tab') && sim.state.mode !== 'title') {
      e.preventDefault();
      if (questMenuOpen) toggleQuestMenu(false);
      togglePartyMenu();
    }
    if (e.code === 'KeyJ' && sim.state.mode !== 'title') {
      e.preventDefault();
      if (partyMenuOpen) togglePartyMenu(false);
      toggleQuestMenu();
    }
    if (e.code === 'KeyM' && sim.state.mode !== 'battle' && sim.state.mode !== 'title') {
      e.preventDefault();
      boardOrToggleSkyMap();
    }
    if (e.code === 'KeyV') {
      toggleVoice();
    }
    if (e.code === 'Escape') {
      if (questMenuOpen) toggleQuestMenu(false);
      else if (partyMenuOpen) togglePartyMenu(false);
    }
    if (e.code === 'KeyI') {
      $('telemetryDrawer').classList.toggle('open');
      $('btnInfo').classList.toggle('active', $('telemetryDrawer').classList.contains('open'));
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));

  function toggleAudio() {
    audio.unlock();
    audio.setMuted(!audio.isMuted());
    $('btnAudio').classList.toggle('active', !audio.isMuted());
  }
  function toggleVoice() {
    audio.unlock();
    if (typeof audio.setVoiceEnabled === 'function' && typeof audio.isVoiceEnabled === 'function') {
      const next = !audio.isVoiceEnabled();
      audio.setVoiceEnabled(next);
      const btn = $('btnVoice');
      if (btn) {
        btn.classList.toggle('vo-on', next);
        btn.textContent = next ? 'JP VO' : 'VO OFF';
      }
      showToast(next ? 'Japanese Voice-Over: ON' : 'Japanese Voice-Over: OFF', 1500);
    }
  }
  $('btnAudio').classList.add('active');
  $('btnAudio').addEventListener('click', toggleAudio);
  $('btnVoice')?.addEventListener('click', toggleVoice);
  $('btnSky')?.addEventListener('click', boardOrToggleSkyMap);
  $('btnQuests')?.addEventListener('click', () => {
    if (partyMenuOpen) togglePartyMenu(false);
    toggleQuestMenu();
  });
  $('btnCloseQuest')?.addEventListener('click', () => toggleQuestMenu(false));
  $('btnBoardAirship')?.addEventListener('click', () => boardOrToggleSkyMap());
  $('skyPrompt')?.addEventListener('click', () => { audio.unlock(); handleInteract(); });
  $('skyDockBar')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-island]');
    if (!btn) return;
    const isl = SKY_ISLANDS.find((x) => x.id === btn.dataset.island);
    if (isl) dockAtIsland(isl);
  });
  $('btnDlgReplay')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (currentDialogueVoiceId) {
      safePlayVoice(currentDialogueVoiceId);
      pulseDialogueWave(2600);
    }
  });
  $('btnDlgContinue')?.addEventListener('click', (e) => {
    e.stopPropagation();
    advanceDialogueBeat();
  });
  $('dialogueOverlay')?.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    advanceDialogueBeat();
  });
  $('btnInfo').addEventListener('click', () => {
    $('telemetryDrawer').classList.toggle('open');
    $('btnInfo').classList.toggle('active', $('telemetryDrawer').classList.contains('open'));
  });
  $('btnParty').addEventListener('click', () => {
    if (questMenuOpen) toggleQuestMenu(false);
    togglePartyMenu();
  });
  $('btnCloseParty').addEventListener('click', () => togglePartyMenu(false));
  $('btnInteract').addEventListener('click', () => { audio.unlock(); handleInteract(); });
  $('promptPill').addEventListener('click', () => { audio.unlock(); handleInteract(); });

  // Save / Load Chronicle in Party modal header
  $('btnSaveChronicle')?.addEventListener('click', () => {
    audio.unlock();
    if (typeof sim.saveChronicle !== 'function') { showToast('Save unavailable'); return; }
    const res = sim.saveChronicle();
    if (res?.ok) {
      safeSfx('confirm');
      showToast(`Chronicle saved (${res.bytes || 0} B · SHA-256 ${(res.sha256 || '').slice(0, 8)}…)`);
    } else {
      safeSfx('cancel');
      showToast(`Save failed: ${res?.reason || 'UNKNOWN'}`);
    }
  });
  $('btnLoadChronicle')?.addEventListener('click', () => {
    audio.unlock();
    if (typeof sim.loadChronicle !== 'function') { showToast('Load unavailable'); return; }
    const res = sim.loadChronicle();
    if (res?.ok) {
      safeSfx('era');
      moveTarget = null;
      resetBattleHudSigs();
      prevPartsBroken = sim.state.stats?.partsBroken || 0;
      prevSummonActive = (sim.state.summonTimer || 0) > 0;
      prevPreemptiveShown = Boolean(sim.state.battle?.preemptive);
      syncMusic();
      showToast(`Chronicle restored · ${res.eraId || sim.state.eraId} AD`);
      renderPartyModal();
      renderUI();
    } else {
      safeSfx('cancel');
      showToast(`Load failed: ${res?.reason || 'NO SAVE FOUND'}`);
    }
  });

  function emitPortal(type, extra = {}) {
    if (params.hudOff) return;
    try {
      recordGameEvent('chrono-aether', { type, ...extra });
      postPortalEvent('chrono-aether', { type, ...extra });
    } catch { /* ignore */ }
  }

  function stopReplayIfActive() {
    if (sim.state.replaying && typeof sim.stopReplay === 'function') {
      sim.stopReplay();
    }
  }

  $('btnNewGame').addEventListener('click', () => {
    audio.unlock(); safeSfx('confirm');
    victoryAudioPlayed = false;
    prevPartsBroken = 0; prevSummonActive = false; prevPreemptiveShown = false; moveTarget = null;
    resetBattleHudSigs();
    stopReplayIfActive();
    sim.startNewChronicle();
    if (typeof sim.startCutscene === 'function') sim.startCutscene('ch1_zeal_opening');
    $('titleOverlay').classList.add('hidden');
    syncMusic();
    emitPortal('play', { score: 100 });
    renderUI();
  });

  $('btnBossQuick').addEventListener('click', () => {
    audio.unlock(); safeSfx('era');
    victoryAudioPlayed = false;
    prevPartsBroken = 0; prevSummonActive = false; prevPreemptiveShown = false; moveTarget = null;
    resetBattleHudSigs();
    stopReplayIfActive();
    sim.startBossShowcase();
    $('titleOverlay').classList.add('hidden');
    syncMusic();
    renderUI();
  });

  $('btnRetry').addEventListener('click', () => {
    safeSfx('confirm');
    victoryAudioPlayed = false;
    prevPartsBroken = 0; prevSummonActive = false; prevPreemptiveShown = false; moveTarget = null;
    resetBattleHudSigs();
    stopReplayIfActive();
    sim.startBossShowcase();
    $('victoryOverlay').classList.add('hidden');
    $('defeatOverlay').classList.add('hidden');
    syncMusic();
    renderUI();
  });
  $('btnReturnChronicle').addEventListener('click', () => {
    safeSfx('confirm');
    stopReplayIfActive();
    $('victoryOverlay').classList.add('hidden');
    $('defeatOverlay').classList.add('hidden');
    sim.startNewChronicle();
    moveTarget = null;
    syncMusic();
    renderUI();
  });

  // Victory Debrief: WATCH VKP1 REPLAY toggle
  function toggleReplay() {
    audio.unlock();
    if (sim.state.replaying) {
      if (typeof sim.stopReplay === 'function') sim.stopReplay();
      safeSfx('cancel');
      showToast('VKP1 replay stopped', 1500);
    } else if (typeof sim.startReplay === 'function') {
      const res = sim.startReplay();
      if (res?.ok) {
        setCamMode('director');
        safeSfx('era');
        showToast(`Replaying VKP1 (${res.count || 0} SE(3) poses · ${(res.duration || 0).toFixed(1)}s)`);
      } else {
        safeSfx('cancel');
        showToast(`No VKP1 replay available (${res?.reason || 'empty'})`);
      }
    }
    syncReplayUi();
  }
  $('btnWatchReplay')?.addEventListener('click', toggleReplay);
  $('btnStopReplayPill')?.addEventListener('click', toggleReplay);

  function syncReplayUi() {
    const active = Boolean(sim.state.replaying);
    $('replayPill')?.classList.toggle('hidden', !active);
    $('victoryOverlay')?.classList.toggle('replaying', active);
    const btn = $('btnWatchReplay');
    if (btn) {
      btn.textContent = active ? 'STOP REPLAY' : 'WATCH VKP1 REPLAY';
      btn.classList.toggle('active', active);
    }
  }

  // Victory Debrief: EXPORT ED25519 RECEIPT download
  $('btnExportReceipt')?.addEventListener('click', () => {
    audio.unlock();
    const rc = sim.state.victoryReceipt;
    if (!rc) {
      safeSfx('cancel');
      showToast('No Ed25519 receipt minted yet');
      return;
    }
    try {
      const json = JSON.stringify(rc, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'chrono-aether-receipt.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      safeSfx('confirm');
      showToast('Exported chrono-aether-receipt.json');
    } catch {
      safeSfx('cancel');
      showToast('Receipt export failed');
    }
  });

  // Era shift buttons
  $('eraDial').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-era]');
    if (!btn) return;
    audio.unlock(); safeSfx('era');
    moveTarget = null;
    stopReplayIfActive();
    if (btn.dataset.era === 'inf') {
      prevPartsBroken = 0; prevSummonActive = false; prevPreemptiveShown = false;
      sim.startBossShowcase();
    } else {
      sim.shiftEra(btn.dataset.era);
    }
    syncMusic();
    renderUI();
  });

  // Quest Journal tabs & modal
  $('questTabs')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-qtab]');
    if (!btn) return;
    safeSfx('cursor');
    questTab = btn.dataset.qtab;
    renderQuestModal();
  });

  function toggleQuestMenu(force) {
    questMenuOpen = typeof force === 'boolean' ? force : !questMenuOpen;
    $('questOverlay')?.classList.toggle('hidden', !questMenuOpen);
    safeSfx(questMenuOpen ? 'confirm' : 'cancel');
    if (questMenuOpen) { moveTarget = null; renderQuestModal(); }
  }

  function getSideQuestStatus(sq) {
    const st = sim.state;
    const completed = st.completedSideQuests || st.quest?.completedSideQuests || st.quest?.claimed || [];
    const active = st.activeSideQuests || st.quest?.activeSideQuests || [];
    const has = (col, id) => (col instanceof Set ? col.has(id) : Array.isArray(col) ? col.includes(id) : Boolean(col?.[id]));
    if (has(completed, sq.id)) return 'completed';
    if (has(active, sq.id) || st.quest?.trackedId === sq.id) return 'active';
    return 'available';
  }

  function getFoundDiscoveriesSet(st) {
    const raw = st.discoveredSkyLandmarks || st.skyDiscoveries || st.quest?.discoveredLandmarks || st.quest?.skyDiscoveries;
    if (raw instanceof Set) return raw;
    if (Array.isArray(raw)) return new Set(raw);
    return new Set();
  }

  function getBondScore(st, heroId) {
    const raw = st.bonds?.[heroId] ?? st.affinity?.[heroId] ?? st.quest?.bonds?.[heroId];
    if (typeof raw === 'number') return Math.max(0, Math.min(100, Math.round(raw)));
    const isAct = st.activeIds?.includes(heroId);
    const base = heroId === 'cael' ? 68 : heroId === 'lyra' ? 62 : heroId === 'vivi' ? 54 : 50;
    const bonus = (isAct ? 12 : 0) + Math.min(20, (st.stats?.turnsTaken || 0) * 2 + (st.openedChests?.size || 0) * 3);
    return Math.min(100, base + bonus);
  }

  function getBondTier(val) {
    if (val >= 85) return 'Kindred';
    if (val >= 65) return 'Sworn';
    if (val >= 40) return 'Steadfast';
    return 'Awakening';
  }

  function renderQuestModal() {
    if (!questMenuOpen) return;
    document.querySelectorAll('#questTabs button').forEach((b) => b.classList.toggle('active', b.dataset.qtab === questTab));
    const body = $('questBody');
    if (!body) return;
    const st = sim.state;

    if (questTab === 'chronicle') {
      const chIdx = Math.max(0, Math.min(MAIN_CHAPTERS.length - 1,
        typeof st.chapterIdx === 'number'
          ? st.chapterIdx
          : MAIN_CHAPTERS.findIndex((c) => c.zoneId === st.zoneId || c.era === st.eraId)
      ));
      const cur = MAIN_CHAPTERS[chIdx] || MAIN_CHAPTERS[0];
      const liveObj = (typeof sim.getQuestObjective === 'function' ? sim.getQuestObjective() : '') || cur.objective;
      body.innerHTML = `
        <div class="ch-hero-card">
          <div class="ch-meta-row">
            <span class="ch-badge">CHAPTER ${cur.number} / ${MAIN_CHAPTERS.length}</span>
            <span style="font-size:10.5px;color:#93c5fd;font-weight:700">${escapeHtml(cur.subtitle)}</span>
          </div>
          <div class="serif" style="font-size:19px;font-weight:700;color:#fef08a;margin-top:2px">${escapeHtml(cur.title)}</div>
          <div class="ch-theme">“${escapeHtml(cur.theme)}”</div>
          <div class="ch-summary">${escapeHtml(cur.summary)}</div>
          <div class="ch-obj">◆ Current Objective: ${escapeHtml(liveObj)}</div>
        </div>
        <div class="mini-head">Chronicle Chapters</div>
        <div class="ch-timeline">
          ${MAIN_CHAPTERS.map((ch, idx) => {
            const cls = idx === chIdx ? 'current' : idx < chIdx ? 'done' : '';
            const marker = idx === chIdx ? '▶ ' : idx < chIdx ? '✓ ' : '';
            return `<div class="ch-step ${cls}"><strong>${marker}${escapeHtml(ch.title)}</strong><span>${escapeHtml(ch.subtitle)}</span></div>`;
          }).join('')}
        </div>`;
    } else if (questTab === 'side') {
      body.innerHTML = `
        <div class="ff-section-title">Emotional Side Quests — Echoes Across Four Eras</div>
        <div class="sq-grid">
          ${SIDE_QUESTS.map((sq) => {
            const status = getSideQuestStatus(sq);
            const rewardTxt = formatRewardSummary(sq.reward);
            const btnLabel = status === 'completed' ? 'COMPLETED' : status === 'active' ? 'TRACK / GO' : 'START / GO';
            return `<div class="sq-card ${status}">
              <div class="sq-head">
                <div class="sq-title serif">${escapeHtml(sq.title)}</div>
                <span class="sq-status ${status}">${status}</span>
              </div>
              <div class="sq-meta">${escapeHtml(sq.character)} · ${escapeHtml(sq.era)}</div>
              <div class="sq-desc">${escapeHtml(sq.summary)}</div>
              <div class="sq-clue">Clue: ${escapeHtml(sq.objective)}</div>
              <div class="sq-foot">
                <span class="sq-reward">Reward: ${escapeHtml(rewardTxt)}</span>
                <button class="hud-pill sm" data-sqid="${sq.id}" ${status === 'completed' ? 'disabled' : ''}>${btnLabel}</button>
              </div>
            </div>`;
          }).join('')}
        </div>`;
      body.querySelectorAll('[data-sqid]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const sq = SIDE_QUESTS.find((x) => x.id === btn.dataset.sqid);
          if (!sq) return;
          if (typeof sim.startSideQuest === 'function') sim.startSideQuest(sq.id);
          else if (st.quest) st.quest.trackedId = sq.id;
          const zone = ZONES[sq.zoneId];
          if (zone) jumpToZone(zone);
          else renderQuestModal();
        });
      });
    } else if (questTab === 'sky') {
      const found = getFoundDiscoveriesSet(st);
      const chestsOpened = st.openedChests?.size ?? st.quest?.openedChests?.length ?? 0;
      const curZoneId = st.zoneId || '';
      const zonesList = Object.values(ZONES || {});
      body.innerHTML = `
        <div class="sky-summary-bar">
          <div class="sky-stat-card"><span>Sky Discoveries</span><b>${found.size} / ${SKY_DISCOVERIES.length}</b></div>
          <div class="sky-stat-card"><span>Treasures Opened</span><b>${chestsOpened} / ${TOTAL_CHESTS}</b></div>
          <div class="sky-stat-card"><span>Current Vessel</span><b style="font-size:13px">${st.mode === 'sky_map' ? 'AIRBORNE' : 'DOCKED'}</b></div>
        </div>
        <div class="mini-head">Skies of Arcadia Landmarks</div>
        <div class="disc-grid">
          ${SKY_DISCOVERIES.map((d) => {
            const isFound = found.has(d.id);
            return `<div class="disc-card ${isFound ? 'found' : ''}">
              <strong><span>${isFound ? '✦ ' : '◇ '}${isFound ? escapeHtml(d.name) : 'Uncharted Signal'}</span><small style="color:#93c5fd">${isFound ? 'FOUND' : `(${d.x}, ${d.z})`}</small></strong>
              <div style="color:#cbd5e1;font-size:10.5px;line-height:1.35">${isFound ? escapeHtml(d.lore) : 'Sail the Epoch-Invincible across the cloud-sea to reveal this hidden wonder.'}</div>
              <div style="color:#a7f3d0;font-size:9.5px;margin-top:3px;font-weight:700">${escapeHtml(formatRewardSummary(d.reward))}</div>
            </div>`;
          }).join('')}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:6px">
          <div class="mini-head" style="margin:0">Era Map Quick-Jump</div>
          <button id="btnQuestBoardSky" class="btn-primary" style="padding:6px 12px;font-size:11px">✈ Board Airship / Sky-Sea</button>
        </div>
        <div class="zone-jump-grid">
          ${zonesList.map((z) => {
            const isCur = curZoneId === z.id;
            const eraYear = ERAS[z.eraId]?.year || z.eraId;
            return `<button class="zone-jump-btn ${isCur ? 'current' : ''}" data-zjump="${z.id}">
              <span>${escapeHtml(z.name)}</span>
              <small>${escapeHtml(eraYear)}${z.musicMode === 'sky' ? ' · Airship' : ''}</small>
            </button>`;
          }).join('')}
        </div>`;
      body.querySelector('#btnQuestBoardSky')?.addEventListener('click', () => boardOrToggleSkyMap());
      body.querySelectorAll('[data-zjump]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const z = ZONES[btn.dataset.zjump];
          if (z) jumpToZone(z);
        });
      });
    } else if (questTab === 'bonds') {
      body.innerHTML = `
        <div class="ff-section-title">Party Affinity &amp; Bonds — Shaped by Your Choices</div>
        <div class="bond-grid">
          ${(st.heroes || HERO_TEMPLATES).map((h) => {
            const val = getBondScore(st, h.id);
            const tier = getBondTier(val);
            const esp = ESPER_CATALOG[h.esper];
            return `<div class="bond-card">
              <div class="bond-port">${heroPortraitSvg(h.id, h.accent || '#7dd3fc')}</div>
              <div class="bond-info">
                <div class="bond-head"><span>${escapeHtml(h.name)}</span><span class="bond-tier">${tier}</span></div>
                <div class="bond-sub">${escapeHtml(h.title)}${esp ? ` · Esper: ${escapeHtml(esp.name)}` : ''}</div>
                <div class="bond-track"><div class="bond-fill" style="width:${val}%"></div></div>
                <div class="bond-val"><span>Affinity</span><b>${val} / 100</b></div>
              </div>
            </div>`;
          }).join('')}
        </div>`;
    }
  }

  // Trigger Ring click/tap
  $('triggerOverlay').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const res = sim.fireTriggerInput();
    if (res.active) safeSfx(res.hit ? 'gunblade' : 'slash');
    renderUI();
  });

  // Party Menu tabs
  $('partyTabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (!btn) return;
    safeSfx('cursor');
    partyTab = btn.dataset.tab;
    renderPartyModal();
  });

  function togglePartyMenu(force) {
    partyMenuOpen = typeof force === 'boolean' ? force : !partyMenuOpen;
    $('partyModal').classList.toggle('hidden', !partyMenuOpen);
    safeSfx(partyMenuOpen ? 'confirm' : 'cancel');
    if (partyMenuOpen) { moveTarget = null; renderPartyModal(); }
  }

  function renderPartyModal() {
    if (!partyMenuOpen) return;
    document.querySelectorAll('#partyTabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === partyTab));
    const heroStrip = $('partyHeroStrip');
    heroStrip.innerHTML = sim.state.heroes.map((h) => {
      const st = sim.computeHeroStats(h);
      const isAct = sim.state.activeIds.includes(h.id);
      return `<button class="hero-chip ${h.id === selectedHeroId ? 'selected' : ''}" data-hid="${h.id}">
        <div class="hc-port">${heroPortraitSvg(h.id, h.accent)}</div>
        <div class="hc-meta">
          <div class="hc-name">${h.name} ${isAct ? '<span class="tag-act">ACT</span>' : '<span class="tag-res">RES</span>'}</div>
          <div class="hc-sub">${h.title}</div>
          <div class="hc-stats">HP ${h.hp}/${st.maxHp} · STR ${st.str} · MAG ${st.mag} · SPD ${st.spd}</div>
        </div>
      </button>`;
    }).join('');
    heroStrip.querySelectorAll('[data-hid]').forEach((el) => {
      el.addEventListener('click', () => { selectedHeroId = el.dataset.hid; safeSfx('cursor'); renderPartyModal(); });
    });

    const body = $('partyBody');
    const hero = sim.getHeroById(selectedHeroId);
    const hs = sim.computeHeroStats(hero);
    const esp = ESPER_CATALOG[hero.esper];

    if (partyTab === 'materia') {
      const m0 = MATERIA_CATALOG[hero.materia[0]];
      const m1 = MATERIA_CATALOG[hero.materia[1]];
      body.innerHTML = `
        <div class="ff-section-title">FFVII Linked Materia Slots — Active Weapon Aura: <span style="color:${m0?.color}">${m0?.name}</span></div>
        <div class="materia-link-row">
          <div class="mat-slot"><span class="mat-orb" style="background:${m0?.color}"></span><div><strong>${m0?.name}</strong><br><small>${m0?.spell} (${m0?.mp} MP) — ${m0?.desc}</small></div></div>
          <div class="mat-link-bar">═══</div>
          <div class="mat-slot"><span class="mat-orb" style="background:${m1?.color}"></span><div><strong>${m1?.name}</strong><br><small>Support — ${m1?.desc}</small></div></div>
        </div>
        <div class="ff-grid-2">
          <div>
            <div class="mini-head">Magic Materia (Slot 1)</div>
            <div class="chip-grid">${sim.state.ownedMateria.filter((id) => MATERIA_CATALOG[id].kind === 'magic').map((id) => {
              const m = MATERIA_CATALOG[id];
              return `<button class="ff-choice ${hero.materia[0] === id ? 'on' : ''}" data-mslot="0" data-mid="${id}"><span class="dot" style="background:${m.color}"></span>${m.name}</button>`;
            }).join('')}</div>
          </div>
          <div>
            <div class="mini-head">Support Materia (Slot 2 · Linked)</div>
            <div class="chip-grid">${sim.state.ownedMateria.filter((id) => MATERIA_CATALOG[id].kind === 'support').map((id) => {
              const m = MATERIA_CATALOG[id];
              return `<button class="ff-choice ${hero.materia[1] === id ? 'on' : ''}" data-mslot="1" data-mid="${id}"><span class="dot" style="background:${m.color}"></span>${m.name}</button>`;
            }).join('')}</div>
          </div>
        </div>`;
      body.querySelectorAll('[data-mslot]').forEach((b) => {
        b.addEventListener('click', () => {
          sim.setMateriaSlot(hero.id, Number(b.dataset.mslot), b.dataset.mid);
          safeSfx('confirm'); renderPartyModal();
        });
      });
    } else if (partyTab === 'junction') {
      const stockList = Object.entries(JUNCTION_SPELLS);
      body.innerHTML = `
        <div class="ff-section-title">FFVIII Draw &amp; Junction — ${hero.name} (STR ${hs.str} · MAG ${hs.mag} · VIT ${hs.vit} · SPD ${hs.spd})</div>
        <div class="junc-grid">
          ${['str', 'mag', 'vit', 'spd'].map((slot) => `
            <label class="junc-row">
              <span class="junc-lbl">${slot.toUpperCase()}</span>
              <select class="ff-select" data-jslot="${slot}">
                <option value="">— Empty —</option>
                ${stockList.map(([id, sp]) => `<option value="${id}" ${hero.junction[slot] === id ? 'selected' : ''}>${sp.name} (×${sim.state.spellStock[id] || 0})</option>`).join('')}
              </select>
            </label>`).join('')}
        </div>
        <div class="mini-head" style="margin-top:10px">Current Draw Stock</div>
        <div class="stock-row">${stockList.map(([id, sp]) => `<span class="stock-pill">${sp.name} <b>${sim.state.spellStock[id] || 0}</b></span>`).join('')}</div>`;
      body.querySelectorAll('[data-jslot]').forEach((sel) => {
        sel.addEventListener('change', () => {
          sim.setJunctionSlot(hero.id, sel.dataset.jslot, sel.value || null);
          safeSfx('confirm'); renderPartyModal();
        });
      });
    } else if (partyTab === 'sphere') {
      const lines = [];
      for (const n of SPHERE_GRID_NODES) {
        for (const tid of n.links) {
          const t = SPHERE_GRID_NODES.find((x) => x.id === tid);
          if (!t) continue;
          const lit = sim.state.unlockedNodes.has(n.id) && sim.state.unlockedNodes.has(t.id);
          lines.push(`<line x1="${n.x}" y1="${n.y}" x2="${t.x}" y2="${t.y}" stroke="${lit ? '#38bdf8' : 'rgba(148,163,184,0.35)'}" stroke-width="${lit ? 3.2 : 1.8}"/>`);
        }
      }
      const nodesSvg = SPHERE_GRID_NODES.map((n) => {
        const owned = sim.state.unlockedNodes.has(n.id);
        const adj = !owned && Array.from(sim.state.unlockedNodes).some((uId) => {
          const u = SPHERE_GRID_NODES.find((x) => x.id === uId);
          return (u && u.links.includes(n.id)) || n.links.includes(uId);
        });
        const fill = owned ? '#38bdf8' : adj ? '#facc15' : '#1e293b';
        return `<g class="sg-node ${adj ? 'can-buy' : ''}" data-nid="${n.id}" style="cursor:${adj ? 'pointer' : 'default'}">
          <circle cx="${n.x}" cy="${n.y}" r="${n.ability ? 12 : 9}" fill="${fill}" stroke="#e2e8f0" stroke-width="1.5"/>
          <text x="${n.x}" y="${n.y + 22}" text-anchor="middle" fill="${owned ? '#bae6fd' : adj ? '#fef08a' : '#94a3b8'}" font-size="9.5" font-weight="700">${n.label} (${n.cost})</text>
        </g>`;
      }).join('');
      body.innerHTML = `
        <div class="ff-section-title">FFX Interactive Sphere Grid — Available S.Lv: <span style="color:#fde047">${sim.state.sphereLevels}</span></div>
        <svg class="sg-svg" viewBox="0 0 500 305">${lines.join('')}${nodesSvg}</svg>
        <div class="mini-note">Click any glowing gold node to activate it with Sphere Levels! Unlocked bonuses strengthen the entire party.</div>`;
      body.querySelectorAll('[data-nid]').forEach((g) => {
        g.addEventListener('click', () => {
          const res = sim.unlockSphereNode(g.dataset.nid);
          safeSfx(res.ok ? 'confirm' : 'cancel');
          renderPartyModal();
        });
      });
    } else if (partyTab === 'espers') {
      body.innerHTML = `
        <div class="ff-section-title">FFVI Espers &amp; FFX Live Party Formation</div>
        <div class="mini-head">Equipped Esper: <strong style="color:${esp?.color}">${esp?.name}</strong> (${esp?.summonTitle})</div>
        <div class="esper-grid">${sim.state.ownedEspers.map((id) => {
          const e = ESPER_CATALOG[id];
          return `<button class="esper-card ${hero.esper === id ? 'on' : ''}" data-eid="${id}">
            <strong style="color:${e.color}">${e.name}</strong>
            <small>${e.summonTitle}</small>
            <span>${e.desc}</span>
          </button>`;
        }).join('')}</div>
        <div class="mini-head" style="margin-top:10px">Swap Active Hero with Reserve (${sim.getHeroById(sim.state.reserveId).name})</div>
        <div class="chip-grid">${sim.state.activeIds.map((aid, idx) => {
          const h = sim.getHeroById(aid);
          return `<button class="ff-choice" data-swapidx="${idx}">Swap ${h.name} ⇄ ${sim.getHeroById(sim.state.reserveId).name}</button>`;
        }).join('')}</div>`;
      body.querySelectorAll('[data-eid]').forEach((b) => {
        b.addEventListener('click', () => { sim.equipEsper(hero.id, b.dataset.eid); safeSfx('confirm'); renderPartyModal(); });
      });
      body.querySelectorAll('[data-swapidx]').forEach((b) => {
        b.addEventListener('click', () => { sim.swapActiveHero(Number(b.dataset.swapidx)); safeSfx('era'); renderPartyModal(); });
      });
    }
  }

  // Dedicated zero-latency CTB ribbon renderer with green ▲+N / red ▼-N shift badges
  function renderCtbRibbon() {
    if (!sim.state.battle) return;
    const timeline = sim.computeCtbTimeline(ctbPreview);
    const hasPrev = Boolean(ctbPreview);
    let sig = hasPrev ? '1|' : '0|';
    for (let i = 0; i < timeline.length; i++) {
      const e = timeline[i];
      sig += `${e.side}:${e.name}:${e.accent}:${Number(e.deltaSlots || 0)}|`;
    }
    if (sig === lastCtbSig) return;
    lastCtbSig = sig;
    $('ctbRibbon').innerHTML = `<span class="ctb-tag">CTB</span>` + timeline.map((entry, idx) => {
      const d = Number(entry.deltaSlots || 0);
      const shiftCls = hasPrev && d > 0 ? 'shift-up' : hasPrev && d < 0 ? 'shift-down' : '';
      const deltaBadge = hasPrev && d !== 0
        ? `<span class="ctb-delta ${d > 0 ? 'up' : 'down'}">${d > 0 ? `▲+${d}` : `▼${d}`}</span>`
        : '';
      return `<span class="ctb-slot ${entry.side} ${idx === 0 ? 'now' : ''} ${shiftCls}" style="border-color:${entry.accent}">
        <span>${entry.name.split('-')[0]}</span>${deltaBadge}
      </span>`;
    }).join('');
  }

  function renderBattleHud() {
    const b = sim.state.battle;
    if (!b) return;

    if (b.preemptive && !prevPreemptiveShown) {
      prevPreemptiveShown = true;
      showToast('PREEMPTIVE STRIKE! +40% Limit & First Turn!', 2600);
    }

    renderCtbRibbon();

    // Boss / Enemy Status & Breakable Parts Bar (memoized to prevent DOM churn)
    const mainEnemy = b.enemies[b.selectedEnemyIdx] || b.enemies[0];
    if (mainEnemy) {
      let enemySig = `${b.selectedEnemyIdx}|${b.selectedPartIdx}|${b.preemptive ? 1 : 0}|${mainEnemy.name}:${mainEnemy.hp}/${mainEnemy.maxHp}|`;
      if (b.enemies.length > 1) {
        for (let i = 0; i < b.enemies.length; i++) {
          const e = b.enemies[i];
          enemySig += `e${i}:${e.hp > 0 ? 1 : 0}:${e.name}|`;
        }
      }
      if (mainEnemy.parts && mainEnemy.parts.length > 0) {
        for (let i = 0; i < mainEnemy.parts.length; i++) {
          const p = mainEnemy.parts[i];
          enemySig += `p${i}:${p.hp}/${p.maxHp}:${p.broken ? 1 : 0}|`;
        }
      }
      if (enemySig !== lastEnemySig) {
        lastEnemySig = enemySig;
        const pct = Math.max(0, Math.round((mainEnemy.hp / mainEnemy.maxHp) * 100));
        let partsHtml = '';
        if (mainEnemy.parts && mainEnemy.parts.length > 0) {
          partsHtml = `<div class="boss-parts">${mainEnemy.parts.map((p, idx) => {
            const pp = Math.max(0, Math.round((p.hp / p.maxHp) * 100));
            return `<button class="part-pill ${p.broken ? 'broken' : ''} ${b.selectedPartIdx === idx ? 'sel' : ''}" data-pidx="${idx}">
              ${p.broken ? '✕ ' : '◈ '}${p.name} <b>${p.broken ? 'BROKEN' : pp + '%'}</b>
            </button>`;
          }).join('')}</div>`;
        }
        const enemyTabs = b.enemies.length > 1
          ? `<div class="enemy-tabs">${b.enemies.map((e, i) => e.hp > 0 ? `<button class="e-tab ${i === b.selectedEnemyIdx ? 'sel' : ''}" data-eidx="${i}">${e.name}</button>` : '').join('')}</div>`
          : '';
        const preemp = b.preemptive ? `<span class="preemp-badge">PREEMPTIVE</span>` : '';
        const epEl = $('enemyPanel');
        epEl.innerHTML = `
          <div class="ep-head"><strong>${mainEnemy.name}</strong>${preemp}<span>${mainEnemy.hp} / ${mainEnemy.maxHp} HP</span></div>
          <div class="hp-track"><div class="hp-fill enemy" style="width:${pct}%"></div></div>
          ${enemyTabs}${partsHtml}`;
        epEl.querySelectorAll('[data-eidx]').forEach((el) => {
          el.addEventListener('click', () => { b.selectedEnemyIdx = Number(el.dataset.eidx); b.selectedPartIdx = 0; safeSfx('cursor'); renderBattleHud(); });
        });
        epEl.querySelectorAll('[data-pidx]').forEach((el) => {
          el.addEventListener('click', () => { b.selectedPartIdx = Number(el.dataset.pidx); safeSfx('cursor'); renderBattleHud(); });
        });
      }
    }

    // Battle Log strip (only write when changed)
    const logTxt = sim.state.battleLog[sim.state.battleLog.length - 1] || '';
    if (logTxt !== lastLogText) {
      lastLogText = logTxt;
      $('battleLog').textContent = logTxt;
    }

    // 3-Hero Party Deck (memoized so portraits never flicker or refetch every 140ms!)
    const activeTurnId = b.turnActor?.side === 'hero' ? b.turnActor.id : null;
    let partySig = `${activeTurnId || ''}|`;
    const partySnapshots = [];
    for (let i = 0; i < sim.state.activeIds.length; i++) {
      const id = sim.state.activeIds[i];
      const h = sim.getHeroById(id);
      const st = sim.computeHeroStats(h);
      partySig += `${id}:${h.hp}/${st.maxHp}:${h.mp}/${st.maxMp}:${h.limit}:${h.hasted ? 1 : 0}|`;
      partySnapshots.push({ h, st });
    }
    if (partySig !== lastPartySig) {
      lastPartySig = partySig;
      $('partyDeck').innerHTML = partySnapshots.map(({ h, st }) => {
        const hpPct = Math.max(0, Math.round((h.hp / st.maxHp) * 100));
        const mpPct = Math.max(0, Math.round((h.mp / st.maxMp) * 100));
        const isTurn = h.id === activeTurnId;
        return `<div class="hero-card ${isTurn ? 'turn' : ''} ${h.hp <= 0 ? 'ko' : ''}">
          <div class="hc-top">
            <div class="hc-mini-port">${heroPortraitSvg(h.id, h.accent)}</div>
            <div class="hc-info">
              <div class="hc-title-row"><span>${h.name}</span><span class="badge-rank">${h.hasted ? 'HASTE' : ''}</span></div>
              <div class="stat-line">HP <b>${h.hp}</b><div class="bar-s"><div class="fill-hp" style="width:${hpPct}%"></div></div></div>
              <div class="stat-line">MP <b>${h.mp}</b><div class="bar-s"><div class="fill-mp" style="width:${mpPct}%"></div></div></div>
              <div class="stat-line">LB <b>${h.limit}%</b><div class="bar-s"><div class="fill-lb ${h.limit >= 100 ? 'full' : ''}" style="width:${h.limit}%"></div></div></div>
            </div>
          </div>
        </div>`;
      }).join('');
    }

    // Command Deck — guard rebuild with signature so hover state & clicks never flicker!
    const cmd = $('commandDeck');
    const hero = activeTurnId ? sim.getHeroById(activeTurnId) : null;
    const cmdSig = JSON.stringify({
      activeTurnId,
      trig: Boolean(b.triggerWindow),
      mp: hero?.mp,
      limit: hero?.limit,
      mat: hero?.materia,
      act: sim.state.activeIds,
      res: sim.state.reserveId,
      selE: b.selectedEnemyIdx,
    });
    if (cmdSig === lastCmdSig) return;
    lastCmdSig = cmdSig;

    if (!activeTurnId || b.triggerWindow) {
      const waitTxt = b.triggerWindow
        ? ((b.triggerWindow.totalHits || 1) > 1
          ? `RENZOKUKEN · HIT ${(b.triggerWindow.hitIndex || 0) + 1} / ${b.triggerWindow.totalHits}!`
          : 'PRESS [SPACE] / TAP RING!')
        : 'OPPONENT ACTING...';
      cmd.innerHTML = `<div class="cmd-wait">${waitTxt}</div>`;
      return;
    }

    const mat0 = MATERIA_CATALOG[hero.materia[0]];
    const mat1 = MATERIA_CATALOG[hero.materia[1]];
    const dualTech = DUAL_TECHS.find((t) => t.heroes.every((hid) => sim.state.activeIds.includes(hid)));
    const tripleTech = TRIPLE_TECHS.find((t) => t.heroes.every((hid) => sim.state.activeIds.includes(hid)));

    const skillBtns = hero.skills.map((sk) => {
      const disabled = (sk.mp > hero.mp) || (sk.limitCost && hero.limit < sk.limitCost);
      const cls = sk.limitCost ? 'cmd-btn limit' : 'cmd-btn';
      return `<button class="${cls}" ${disabled ? 'disabled' : ''} data-act="skill" data-sk="${sk.id}" data-kind="${sk.kind || ''}" data-ct="${sk.ctCost || 1}" data-delay="${sk.delayAmt || 0}" title="${sk.desc}">${sk.name}${sk.mp ? ` <small>${sk.mp}</small>` : sk.limitCost ? ' <small>LB</small>' : ''}</button>`;
    }).join('');

    cmd.innerHTML = `
      <div class="cmd-head"><span><span class="gloved-hand">☞</span> ${hero.name.toUpperCase()} — COMMAND</span>${b.preemptive ? '<span class="preemp-badge">FIRST STRIKE</span>' : ''}</div>
      <div class="cmd-grid">
        ${skillBtns}
        <button class="cmd-btn magic" ${hero.mp < (mat0?.mp || 10) ? 'disabled' : ''} data-act="materia" data-haste="${mat0?.haste ? '1' : '0'}" data-ct="${mat1?.id === 'swift_cast' ? 0.7 : 1.0}" title="${mat0?.desc}">
          ${mat0?.spell || 'Magic'} <small>${mat1?.name === 'All' ? 'ALL' : mat0?.mp}</small>
        </button>
        <button class="cmd-btn draw" data-act="draw" data-ct="0.85">Draw Stock</button>
        ${dualTech ? `<button class="cmd-btn tech" data-act="dual" data-tech="${dualTech.id}" data-delay="${dualTech.delayAmt || 0}" data-ct="1.0" title="${dualTech.desc}">Dual: ${dualTech.name}</button>` : ''}
        ${tripleTech ? `<button class="cmd-btn triple" data-act="triple" data-tech="${tripleTech.id}" data-ct="1.15" title="${tripleTech.desc}">Triple: Sevenfold</button>` : ''}
        <button class="cmd-btn swap" data-act="swap" data-ct="0.1">⇄ ${sim.getHeroById(sim.state.reserveId).name}</button>
      </div>`;

    cmd.querySelectorAll('button[data-act]').forEach((btn) => {
      btn.addEventListener('mouseenter', () => {
        const act = btn.dataset.act;
        const selEnemy = b.enemies[b.selectedEnemyIdx] || b.enemies[0];
        const ctCost = Number(btn.dataset.ct || 1.0);
        const delayAmt = Number(btn.dataset.delay || 0);
        if (act === 'skill' && (btn.dataset.sk === 'time_warp' || btn.dataset.kind === 'haste')) {
          ctbPreview = { actorId: hero.id, ctCost, type: 'time_warp', slowEnemies: true };
        } else if (act === 'materia' && btn.dataset.haste === '1') {
          ctbPreview = { actorId: hero.id, ctCost, type: 'haste' };
        } else if (delayAmt > 0) {
          ctbPreview = { actorId: hero.id, ctCost, delayAmt, targetId: selEnemy?.id };
        } else {
          ctbPreview = { actorId: hero.id, ctCost };
        }
        renderCtbRibbon();
      });
      btn.addEventListener('mouseleave', () => {
        ctbPreview = null;
        renderCtbRibbon();
      });
      btn.addEventListener('click', () => {
        audio.unlock();
        ctbPreview = null;
        const act = btn.dataset.act;
        let res;
        if (act === 'skill') res = sim.executeHeroAction({ kind: 'skill', skillId: btn.dataset.sk });
        else if (act === 'materia') res = sim.executeHeroAction({ kind: 'materia' });
        else if (act === 'draw') res = sim.executeHeroAction({ kind: 'draw' });
        else if (act === 'dual') res = sim.executeHeroAction({ kind: 'dual_tech', techId: btn.dataset.tech });
        else if (act === 'triple') res = sim.executeHeroAction({ kind: 'triple_tech', techId: btn.dataset.tech });
        else if (act === 'swap') res = sim.executeHeroAction({ kind: 'swap', activeIdx: sim.state.activeIds.indexOf(hero.id) });

        if (res?.awaitingTrigger) safeSfx('cursor');
        else if (act === 'skill' && btn.dataset.kind === 'summon') { /* summon SFX fired cleanly by renderUI state transition */ }
        else if (act === 'skill' && btn.dataset.kind === 'heal') safeSfx('heal');
        else if (act === 'dual' || act === 'triple') safeSfx('tech');
        else if (act === 'materia') safeSfx(MATERIA_CATALOG[hero.materia[0]]?.heal ? 'heal' : 'magic');
        else safeSfx('confirm');
        lastCmdSig = '';
        renderUI();
      });
    });
  }

  const elDiegeticLayer = $('diegeticLayer');
  const elPopupLayer = $('popupLayer');
  const elTriggerOverlay = $('triggerOverlay');
  const elTriggerCounter = $('triggerCounter');
  const elTriggerRing = $('triggerRing');
  const elTdVaektor = $('tdVaektor');
  const elTdSimd = $('tdSimd');
  const elTdCull = $('tdCull');
  const elTdNodes = $('tdNodes');
  const elTdEra = $('tdEra');
  const elTdStyle = $('tdStyle');
  const elTdFps = $('tdFps');
  const elTdFrameMs = $('tdFrameMs');
  const elTdDraws = $('tdDraws');
  const elTdQuality = $('tdQuality');
  const elTdActors = $('tdActors');

  function hideAllDiegetic() {
    if (diegeticActiveCount === 0) return;
    diegeticPool.forEach((rec) => {
      if (rec.vis) {
        rec.el.style.display = 'none';
        rec.vis = false;
      }
    });
    diegeticActiveCount = 0;
  }

  let diegeticStamp = 0;
  function updateDiegeticNode(key, x, y, z, label, ico, cls, nearDist, w, h, st) {
    const sp = renderer.projectToScreen(x, y, z);
    let rec = diegeticPool.get(key);
    if (!sp || sp.x < -60 || sp.x > w + 60 || sp.y < 36 || sp.y > h - 46) {
      if (rec && rec.vis) {
        rec.el.style.display = 'none';
        rec.vis = false;
      }
      return;
    }
    const d = Math.hypot(st.playerX - x, st.playerZ - z);
    const isNear = d < nearDist;
    const fullCls = isNear ? `dieg-tag ${cls} near` : `dieg-tag ${cls}`;
    const op = isNear ? '1' : Math.max(0.32, Math.min(0.88, 1.15 - d * 0.042)).toFixed(2);
    if (!rec) {
      const el = document.createElement('div');
      const icoSpan = document.createElement('span');
      icoSpan.className = 'dieg-ico';
      icoSpan.textContent = ico;
      const lblSpan = document.createElement('span');
      lblSpan.textContent = label;
      el.appendChild(icoSpan);
      el.appendChild(lblSpan);
      el.className = fullCls;
      elDiegeticLayer.appendChild(el);
      rec = { el, icoSpan, lblSpan, cls: fullCls, ico, label, op: '', vis: true, tx: '', stamp: diegeticStamp };
      diegeticPool.set(key, rec);
    } else {
      if (!rec.vis) {
        rec.el.style.display = 'inline-flex';
        rec.vis = true;
      }
      if (rec.cls !== fullCls) { rec.el.className = fullCls; rec.cls = fullCls; }
      if (rec.ico !== ico) { rec.icoSpan.textContent = ico; rec.ico = ico; }
      if (rec.label !== label) { rec.lblSpan.textContent = label; rec.label = label; }
    }
    if (rec.op !== op) { rec.el.style.opacity = op; rec.op = op; }
    const tx = `translate3d(${sp.x.toFixed(1)}px,${sp.y.toFixed(1)}px,0) translate(-50%,-100%)`;
    if (rec.tx !== tx) { rec.el.style.transform = tx; rec.tx = tx; }
    rec.stamp = diegeticStamp;
    diegeticActiveCount++;
  }

  function renderDiegeticLabels() {
    if (!elDiegeticLayer) return;
    const st = sim.state;
    if ((st.mode !== 'explore' && st.mode !== 'sky_map') || partyMenuOpen || questMenuOpen) {
      hideAllDiegetic();
      return;
    }
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    diegeticStamp++;
    diegeticActiveCount = 0;

    if (st.mode === 'sky_map') {
      const shipX = st.airship?.x ?? st.skyShip?.x ?? st.playerX ?? 0;
      const shipZ = st.airship?.z ?? st.skyShip?.z ?? st.playerZ ?? 0;
      const shipState = { playerX: shipX, playerZ: shipZ };
      for (let i = 0; i < SKY_ISLANDS.length; i++) {
        const isl = SKY_ISLANDS[i];
        updateDiegeticNode(`sky_isl:${isl.id}`, isl.x, 4.2, isl.z, `${isl.name} · ${isl.year}`, '⚓', 'sky-island', isl.radius + 4.5, w, h, shipState);
      }
      const found = getFoundDiscoveriesSet(st);
      for (let i = 0; i < SKY_DISCOVERIES.length; i++) {
        const d = SKY_DISCOVERIES[i];
        const isFound = found.has(d.id);
        const dist = Math.hypot(shipX - d.x, shipZ - d.z);
        if (isFound || dist < 26) {
          updateDiegeticNode(
            `sky_disc:${d.id}`,
            d.x,
            3.0,
            d.z,
            isFound ? d.name : '??? Signal',
            isFound ? '✦' : '◈',
            'sky-disc',
            d.discoverRadius + 2,
            w,
            h,
            shipState
          );
        }
      }
      diegeticPool.forEach((rec) => {
        if (rec.vis && rec.stamp !== diegeticStamp) {
          rec.el.style.display = 'none';
          rec.vis = false;
        }
      });
      return;
    }

    const zone = st.zoneId ? ZONES[st.zoneId] : null;
    if (zone) {
      if (Array.isArray(zone.exits)) {
        for (let i = 0; i < zone.exits.length; i++) {
          const ex = zone.exits[i];
          const isSky = ex.to === 'epoch_deck' || ex.to === 'sky_map' || /epoch|airship|sky/i.test(ex.label || '');
          updateDiegeticNode(`exit:${ex.id || i}`, ex.x, 2.9, ex.z, ex.label, isSky ? '✈' : '✦', 'gate', 3.4, w, h, st);
        }
      }
      if (zone.encounterId && !st.defeatedEncounters.has(zone.encounterId)) {
        const enc = ENCOUNTERS[zone.encounterId];
        const exPos = zone.enemyPos || ERAS[st.eraId]?.encounterPos || [3.6, -2.2];
        updateDiegeticNode('enemy', exPos[0], 2.85, exPos[1], enc?.name || zone.enemyActor || 'Enemy', '⚔', 'enemy', 3.8, w, h, st);
      }
      if (Array.isArray(zone.chests)) {
        for (let i = 0; i < zone.chests.length; i++) {
          const ch = zone.chests[i];
          if (!st.openedChests.has(ch.id)) {
            updateDiegeticNode(`chest:${ch.id}`, ch.x, 1.45, ch.z, ch.label, '◆', 'chest', 2.8, w, h, st);
          }
        }
      }
      if (Array.isArray(zone.drawPoints)) {
        for (let i = 0; i < zone.drawPoints.length; i++) {
          const dp = zone.drawPoints[i];
          if (!st.drainedPoints.has(dp.id)) {
            const spName = JUNCTION_SPELLS[dp.spell]?.name || dp.spell;
            updateDiegeticNode(`draw:${dp.id}`, dp.x, 1.8, dp.z, dp.label || `Draw: ${spName}`, '◈', 'draw', 2.8, w, h, st);
          }
        }
      }
      if (Array.isArray(zone.npcs)) {
        for (let i = 0; i < zone.npcs.length; i++) {
          const npc = zone.npcs[i];
          updateDiegeticNode(`npc:${npc.id || i}`, npc.x, 2.35, npc.z, npc.name, '●', 'npc', 3.0, w, h, st);
        }
      }
      diegeticPool.forEach((rec) => {
        if (rec.vis && rec.stamp !== diegeticStamp) {
          rec.el.style.display = 'none';
          rec.vis = false;
        }
      });
      return;
    }

    const era = ERAS[st.eraId];
    if (!era) {
      hideAllDiegetic();
      return;
    }

    const nextEra = ERAS[ERA_ORDER[(ERA_ORDER.indexOf(st.eraId) + 1) % ERA_ORDER.length]];
    updateDiegeticNode('gate', era.gatePos[0], 3.1, era.gatePos[1], `${nextEra.year} Gate`, '✦', 'gate', 3.4, w, h, st);

    if (era.encounterId && !st.defeatedEncounters.has(era.encounterId)) {
      const enc = ENCOUNTERS[era.encounterId];
      updateDiegeticNode('enemy', era.encounterPos[0], 2.85, era.encounterPos[1], enc?.name || 'Enemy', '⚔', 'enemy', 3.8, w, h, st);
    }

    const interactables = INTERACTABLES_BY_ERA[st.eraId];
    if (interactables) {
      for (let i = 0; i < interactables.length; i++) {
        const it = interactables[i];
        if (it.kind === 'chest' && !st.openedChests.has(it.id)) {
          updateDiegeticNode(`chest:${it.id}`, it.x, 1.45, it.z, it.label, '◆', 'chest', 2.8, w, h, st);
        } else if (it.kind === 'draw' && !st.drainedPoints.has(it.id)) {
          const spName = JUNCTION_SPELLS[it.spell]?.name || it.spell;
          updateDiegeticNode(`draw:${it.id}`, it.x, 1.8, it.z, `Draw: ${spName}`, '◈', 'draw', 2.8, w, h, st);
        }
      }
    }

    const npcs = NPCS_BY_ERA[st.eraId];
    if (npcs) {
      for (let i = 0; i < npcs.length; i++) {
        const npc = npcs[i];
        updateDiegeticNode(`npc:${npc.id || i}`, npc.x, 2.35, npc.z, npc.name, '●', 'npc', 3.0, w, h, st);
      }
    }

    // Hide any pooled nodes that were not rendered this frame (e.g. era switch, opened chest)
    diegeticPool.forEach((rec) => {
      if (rec.vis && rec.stamp !== diegeticStamp) {
        rec.el.style.display = 'none';
        rec.vis = false;
      }
    });
  }

  function pulseDialogueWave(ms = 2400) {
    const wave = $('dlgWave');
    if (!wave) return;
    wave.classList.add('speaking');
    if (dialogueWaveTimer) clearTimeout(dialogueWaveTimer);
    dialogueWaveTimer = setTimeout(() => wave.classList.remove('speaking'), ms);
  }

  function getActiveDialogueState(st) {
    const src = st.activeCutscene || st.dialogue;
    if (!src) return null;
    if (Array.isArray(src.beats) && src.beats.length > 0) {
      const idx = Math.max(0, Math.min(src.beats.length - 1, src.idx || 0));
      const rawBeat = src.beats[idx];
      if (!rawBeat) return null;
      const vo = rawBeat.voiceId ? (getVoiceEntry(rawBeat.voiceId) || VOICE_MANIFEST[rawBeat.voiceId]) : null;
      const actorId = resolveActorId(rawBeat.actorId || vo?.speaker, rawBeat.speaker);
      return {
        key: `${src.id || 'cs'}|${idx}|${rawBeat.voiceId || ''}|${rawBeat.en || rawBeat.text || ''}`,
        beat: {
          speaker: rawBeat.speaker || vo?.speaker || SPEAKER_DISPLAY[actorId] || 'Narrator',
          actorId,
          title: rawBeat.title || rawBeat.role || '',
          jp: rawBeat.jp || vo?.jp || '',
          en: rawBeat.en || rawBeat.text || vo?.en || '',
          voiceId: rawBeat.voiceId || '',
          choices: Array.isArray(rawBeat.choices) ? rawBeat.choices : null,
        },
      };
    }
    const idx = src.idx || 0;
    const rawLine = Array.isArray(src.lines) ? (src.lines[idx] || '') : (src.en || src.text || '');
    const vo = src.voiceId ? (getVoiceEntry(src.voiceId) || VOICE_MANIFEST[src.voiceId]) : null;
    const actorId = resolveActorId(src.actorId || vo?.speaker, src.speaker);
    return {
      key: `dlg|${actorId}|${idx}|${src.voiceId || ''}|${rawLine}`,
      beat: {
        speaker: src.speaker || SPEAKER_DISPLAY[actorId] || 'Narrator',
        actorId,
        title: src.title || src.role || '',
        jp: src.jp || vo?.jp || '',
        en: rawLine || vo?.en || '',
        voiceId: src.voiceId || '',
        choices: Array.isArray(src.choices) ? src.choices : null,
      },
    };
  }

  function renderDialogueOverlay(st) {
    const overlay = $('dialogueOverlay');
    if (!overlay) return;
    const active = getActiveDialogueState(st);
    if (!active) {
      overlay.classList.add('hidden');
      lastDialogueBeatKey = '';
      lastDialogueChoicesSig = '';
      currentDialogueVoiceId = '';
      return;
    }
    overlay.classList.remove('hidden');
    const { beat } = active;
    const isNewBeat = active.key !== lastDialogueBeatKey;
    if (isNewBeat) {
      lastDialogueBeatKey = active.key;
      const pWrap = $('dlgPortraitWrap');
      const pImg = $('dlgPortrait');
      const pUrl = getPortraitUrl(beat.actorId, beat.speaker);
      if (pImg && pImg.getAttribute('src') !== pUrl) pImg.setAttribute('src', pUrl);
      if (pWrap) pWrap.classList.toggle('is-boss', beat.actorId === 'lavos' || beat.actorId === 'bahamut');
      $('dlgSpeaker').textContent = beat.speaker;
      const titleEl = $('dlgTitle');
      if (titleEl) {
        titleEl.textContent = beat.title || '';
        titleEl.classList.toggle('hidden', !beat.title);
      }
      const jpEl = $('dlgJp');
      if (jpEl) {
        jpEl.textContent = beat.jp ? `「${beat.jp}」` : '';
        jpEl.classList.toggle('hidden', !beat.jp);
      }
      $('dlgText').textContent = beat.en || '';
      currentDialogueVoiceId = beat.voiceId || '';
      const replayBtn = $('btnDlgReplay');
      if (replayBtn) replayBtn.classList.toggle('hidden', !currentDialogueVoiceId);
      const waveEl = $('dlgWave');
      if (waveEl) waveEl.classList.toggle('hidden', !currentDialogueVoiceId);
      if (currentDialogueVoiceId) {
        safePlayVoice(currentDialogueVoiceId);
        pulseDialogueWave(2600);
      }
    }

    const choicesEl = $('dlgChoices');
    const contBtn = $('btnDlgContinue');
    const choicesSig = beat.choices ? beat.choices.map((c) => c.label).join('|') : '';
    if (choicesSig !== lastDialogueChoicesSig) {
      lastDialogueChoicesSig = choicesSig;
      if (beat.choices && beat.choices.length > 0) {
        choicesEl.classList.remove('hidden');
        contBtn?.classList.add('hidden');
        choicesEl.innerHTML = beat.choices.map((c, i) => `<button class="dlg-choice-btn" type="button" data-dchoice="${i}">${escapeHtml(c.label)}</button>`).join('');
        choicesEl.querySelectorAll('[data-dchoice]').forEach((b) => {
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            advanceDialogueBeat(Number(b.dataset.dchoice));
          });
        });
      } else {
        choicesEl.classList.add('hidden');
        choicesEl.innerHTML = '';
        contBtn?.classList.remove('hidden');
      }
    }
  }

  function updateVoiceCaption(st) {
    const capEl = $('voiceCaption');
    if (!capEl) return;
    const ev = st.lastVoiceEvent;
    if (!ev || !ev.voiceId) return;
    const sig = `${ev.voiceId}|${ev.seq ?? ev.ts ?? ev.id ?? ''}`;
    if (sig === lastVoiceEventSig) return;
    lastVoiceEventSig = sig;

    const vo = getVoiceEntry(ev.voiceId) || VOICE_MANIFEST[ev.voiceId];
    const actorId = resolveActorId(ev.actorId || ev.speaker || vo?.speaker, ev.speaker || vo?.speaker);
    const speakerName = ev.speakerName || SPEAKER_DISPLAY[actorId] || ev.speaker || 'Hero';
    const jpText = ev.jp || vo?.jp || '';
    const enText = ev.en || vo?.en || '';

    safePlayVoice(ev.voiceId);

    const avaWrap = $('vcAvaWrap');
    const avaImg = $('vcAva');
    if (avaImg) avaImg.setAttribute('src', getPortraitUrl(actorId, speakerName));
    if (avaWrap) avaWrap.classList.toggle('is-boss', actorId === 'lavos' || actorId === 'bahamut');
    $('vcSpeaker').textContent = speakerName;
    $('vcJp').textContent = jpText ? `「${jpText}」` : '';
    $('vcEn').textContent = enText;

    capEl.classList.remove('hidden', 'fading');
    // Force reflow so fade-in restarts smoothly on rapid shouts
    void capEl.offsetWidth;
    capEl.classList.add('show');

    if (voiceCaptionFadeTimer) clearTimeout(voiceCaptionFadeTimer);
    if (voiceCaptionHideTimer) clearTimeout(voiceCaptionHideTimer);
    voiceCaptionFadeTimer = setTimeout(() => {
      capEl.classList.remove('show');
      capEl.classList.add('fading');
    }, 3200);
    voiceCaptionHideTimer = setTimeout(() => {
      capEl.classList.add('hidden');
      capEl.classList.remove('fading');
    }, 3520);
  }

  function renderSkyHud(st) {
    const hud = $('skyHud');
    if (!hud) return;
    const active = st.mode === 'sky_map';
    hud.classList.toggle('hidden', !active);
    if (!active) return;

    const yaw = st.airship?.yaw ?? st.skyShip?.yaw ?? st.playerYaw ?? 0;
    const spd = Math.round((st.airship?.speed ?? st.skyShip?.speed ?? 0) * 12);
    const near = findNearestSkyIsland(st);
    const found = getFoundDiscoveriesSet(st);

    const hEl = $('skyHeading');
    if (hEl) hEl.textContent = formatCompassHeading(yaw);
    const sEl = $('skySpeed');
    if (sEl) sEl.textContent = `${spd} kt`;
    const nEl = $('skyNearest');
    if (nEl) nEl.textContent = near ? `${near.island.name} (${Math.round(near.dist)}m)` : '—';
    const fEl = $('skyFoundCount');
    if (fEl) fEl.textContent = `${found.size} / ${SKY_DISCOVERIES.length}`;

    const pEl = $('skyPrompt');
    if (pEl) {
      let promptTxt = '';
      if (typeof sim.getSkyPrompt === 'function') promptTxt = sim.getSkyPrompt() || '';
      else if (typeof sim.getNearbyPrompt === 'function') promptTxt = sim.getNearbyPrompt() || '';
      if (!promptTxt && near && near.dist < near.island.radius + 5.5) {
        promptTxt = `[E] Dock at ${near.island.name} (${near.island.year})`;
      } else if (!promptTxt) {
        const shipX = st.airship?.x ?? st.skyShip?.x ?? st.playerX ?? 0;
        const shipZ = st.airship?.z ?? st.skyShip?.z ?? st.playerZ ?? 0;
        const nearDisc = SKY_DISCOVERIES.find((d) => !found.has(d.id) && Math.hypot(shipX - d.x, shipZ - d.z) < d.discoverRadius + 3);
        if (nearDisc) promptTxt = '[E] Scan Uncharted Sky-Signal!';
      }
      if (promptTxt) { pEl.textContent = promptTxt; pEl.classList.remove('hidden'); }
      else pEl.classList.add('hidden');
    }
  }

  function renderUI() {
    const st = sim.state;
    const era = ERAS[st.eraId] || ERAS['1000'];
    const zone = st.zoneId ? ZONES[st.zoneId] : null;
    if (st.mode === 'sky_map') {
      $('eraTitle').textContent = 'SKY-SEA · Epoch-Invincible';
      $('eraSub').textContent = 'Above the Four Eras · Sail & Discover Landmarks';
    } else if (zone) {
      $('eraTitle').textContent = `${era.year} · ${zone.name}`;
      $('eraSub').textContent = st.ruinPhase ? 'WORLD OF RUIN · Angelic Apotheosis' : (zone.subtitle || era.subtitle);
    } else {
      $('eraTitle').textContent = `${era.year} · ${era.name}`;
      $('eraSub').textContent = st.ruinPhase ? 'WORLD OF RUIN · Angelic Apotheosis' : era.subtitle;
    }
    $('rankBadge').textContent = st.styleRank;
    $('slvlBadge').textContent = `S.Lv ${st.sphereLevels}`;

    document.querySelectorAll('#eraDial [data-era]').forEach((b) => b.classList.toggle('active', b.dataset.era === st.eraId));

    const isTitle = st.mode === 'title';
    const isExplore = st.mode === 'explore';
    const isSky = st.mode === 'sky_map';
    const isBattle = st.mode === 'battle';
    $('exploreHud').classList.toggle('hidden', !isExplore);
    $('battleHud').classList.toggle('hidden', !isBattle);
    $('btnSky')?.classList.toggle('hidden', isTitle || isBattle);
    $('btnQuests')?.classList.toggle('hidden', isTitle);
    const skyBtn = $('btnSky');
    if (skyBtn) {
      skyBtn.innerHTML = isSky
        ? '↓ LAND<span class="hide-sm"> [M]</span>'
        : '✈ SKY<span class="hide-sm"> [M]</span>';
      skyBtn.classList.toggle('active', isSky);
    }

    // Compact Quest Objective tracker pill
    const qPill = $('questPill');
    if (qPill) {
      const obj = typeof sim.getQuestObjective === 'function' ? sim.getQuestObjective() : '';
      if ((isExplore || isSky) && obj) {
        $('questText').textContent = obj;
        qPill.classList.remove('hidden');
      } else {
        qPill.classList.add('hidden');
      }
    }

    if (isExplore) {
      const prompt = sim.getNearbyPrompt();
      const pb = $('promptPill');
      if (prompt) { pb.textContent = prompt; pb.classList.remove('hidden'); }
      else pb.classList.add('hidden');
    }

    // Skies of Arcadia overworld HUD
    renderSkyHud(st);

    // Cinematic Voiced Dialogue & Cutscene Overlay
    renderDialogueOverlay(st);

    // Battle / Field Japanese Voice Shout Banner
    updateVoiceCaption(st);

    // FFIX Active Time Event toast (explore only)
    const ateBox = $('ateToast');
    if (st.pendingAte && isExplore && !partyMenuOpen && !questMenuOpen && !getActiveDialogueState(st)) {
      ateBox.classList.remove('hidden');
      $('ateTitle').textContent = st.pendingAte.title;
      $('ateText').textContent = `${st.pendingAte.speaker}: “${st.pendingAte.text}”`;
      $('ateChoices').innerHTML = st.pendingAte.choices.map((c, i) => `<button class="ate-btn" data-ate="${i}">${c.label}</button>`).join('');
      $('ateChoices').querySelectorAll('[data-ate]').forEach((b) => {
        b.addEventListener('click', () => {
          sim.resolveAteChoice(Number(b.dataset.ate));
          safeSfx('confirm');
          renderUI();
        });
      });
    } else {
      ateBox.classList.add('hidden');
    }

    // CinemaScope Attack Banner + Letterbox Bars
    const ban = $('cutsceneBanner');
    const scopeOn = Boolean(st.cutsceneBanner || st.cutsceneTrack || st.summonTimer > 0);
    document.body.classList.toggle('scope-active', scopeOn);
    if (st.cutsceneBanner) {
      ban.classList.remove('hidden');
      $('banSub').textContent = st.cutsceneBanner.title;
      $('banMain').textContent = st.cutsceneBanner.name;
      $('banMain').style.color = st.cutsceneBanner.color;
    } else {
      ban.classList.add('hidden');
    }

    // Safe audio triggers for Summon & Part Break detected via sim state
    const summonActive = (st.summonTimer || 0) > 0;
    if (summonActive && !prevSummonActive) safeSfx('summon');
    prevSummonActive = summonActive;
    const pbNow = st.stats?.partsBroken || 0;
    if (pbNow > prevPartsBroken) safeSfx('break');
    prevPartsBroken = pbNow;

    if (isBattle) renderBattleHud();
    else resetBattleHudSigs();

    // Victory / Defeat overlays
    if (st.mode === 'victory') {
      $('victoryOverlay').classList.remove('hidden');
      $('vicRank').textContent = st.styleRank;
      $('vicTurns').textContent = String(st.stats.turnsTaken);
      $('vicCrits').textContent = String(st.stats.crits);
      $('vicParts').textContent = `${st.stats.partsBroken} / 3`;
      $('vicMax').textContent = String(st.stats.maxHit);
      const rc = st.victoryReceipt;
      $('vicReceipt').innerHTML = rc
        ? `<div class="rc-badge ${st.receiptValid ? 'ok' : ''}">✓ Ed25519 + SHA-256 VERIFIED</div>
           <div class="rc-hash">sig: ${rc.signature_hex.slice(0, 22)}… · sha256: ${rc.receipt_sha256.slice(0, 18)}…</div>
           <div class="rc-hash">VKP1 replay: ${st.replayBytes ? st.replayBytes.length : 0} B</div>`
        : '';
      if (!victoryAudioPlayed) { victoryAudioPlayed = true; safeSfx('fanfare'); emitPortal('victory', { score: 600, styleRank: st.styleRank }); }
    } else if (st.mode === 'defeat') {
      $('defeatOverlay').classList.remove('hidden');
    }

    syncReplayUi();
    syncCameraModeUi();

    // Synchronize Studio-Mastered OST for EVERY mode/zone cleanly!
    if (st.mode !== lastMode) lastMode = st.mode;
    syncMusic();
  }

  // Handle query params for quick inspection
  if (params.battle === 'boss') {
    $('titleOverlay').classList.add('hidden');
    sim.startBossShowcase();
  } else if (params.era && ERAS[params.era]) {
    $('titleOverlay').classList.add('hidden');
    sim.startNewChronicle();
    sim.shiftEra(params.era);
  }
  renderUI();

  let lastTs = performance.now();
  let uiAccum = 0;

  function frame(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;

    let moveX = 0, moveZ = 0;
    if (!partyMenuOpen && !questMenuOpen && (sim.state.mode === 'explore' || sim.state.mode === 'sky_map') && !getActiveDialogueState(sim.state)) {
      if (keys.has('KeyA') || keys.has('ArrowLeft') || dpadDirs.has('left')) moveX -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight') || dpadDirs.has('right')) moveX += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp') || dpadDirs.has('up')) moveZ -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown') || dpadDirs.has('down')) moveZ += 1;

      if (moveX === 0 && moveZ === 0 && moveTarget) {
        const dx = moveTarget.x - sim.state.playerX;
        const dz = moveTarget.z - sim.state.playerZ;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.45) {
          moveTarget = null;
        } else {
          moveX = dx / dist;
          moveZ = dz / dist;
        }
      }
    }

    lastSwarm = sim.step(dt, { moveX, moveZ });
    renderer.render(sim, lastSwarm);

    // FFVIII Gunblade Trigger Ring + Multi-Step Renzokuken Counter animation
    const tw = sim.state.battle?.triggerWindow;
    if (tw) {
      elTriggerOverlay.classList.remove('hidden');
      const frac = Math.min(1, tw.t / tw.duration);
      const shrink = 180 - frac * 116;
      elTriggerRing.style.width = `${shrink}px`;
      elTriggerRing.style.height = `${shrink}px`;
      const inSweet = tw.t >= tw.sweetStart && tw.t <= tw.sweetEnd;
      elTriggerRing.classList.toggle('sweet', inSweet);
      if (elTriggerCounter) {
        const total = tw.totalHits || 1;
        if (total > 1) {
          const idx = Math.min(total, (tw.hitIndex || 0) + 1);
          const landed = tw.hitsLanded ? ` · ${tw.hitsLanded}✓` : '';
          elTriggerCounter.textContent = `HIT ${idx} / ${total}!${landed}`;
          elTriggerCounter.classList.remove('hidden');
        } else {
          elTriggerCounter.classList.add('hidden');
        }
      }
    } else if (!elTriggerOverlay.classList.contains('hidden')) {
      elTriggerOverlay.classList.add('hidden');
      if (elTriggerCounter) elTriggerCounter.classList.add('hidden');
    }

    // Floating 3D-projected damage popups + click-to-move ground reticle (0 DOM writes when idle!)
    const popups = sim.state.popups;
    const hasReticle = sim.state.mode === 'explore' && Boolean(moveTarget);
    if (popups.length === 0 && !hasReticle) {
      if (lastPopupHtml !== '') {
        elPopupLayer.innerHTML = '';
        lastPopupHtml = '';
      }
    } else {
      let popHtml = '';
      for (let i = 0; i < popups.length; i++) {
        const p = popups[i];
        const sp = renderer.projectToScreen(p.x, p.y, p.z);
        if (!sp) continue;
        const op = Math.max(0, Math.min(1, p.life / 0.45));
        popHtml += `<div class="dmg-pop ${p.size}" style="left:${sp.x.toFixed(1)}px;top:${sp.y.toFixed(1)}px;color:${p.color};opacity:${op.toFixed(2)}">${p.text}</div>`;
      }
      if (hasReticle) {
        const rp = renderer.projectToScreen(moveTarget.x, 0.08, moveTarget.z);
        if (rp) popHtml += `<div class="move-reticle" style="left:${rp.x.toFixed(1)}px;top:${rp.y.toFixed(1)}px"></div>`;
      }
      if (popHtml !== lastPopupHtml) {
        elPopupLayer.innerHTML = popHtml;
        lastPopupHtml = popHtml;
      }
    }

    // Persistent pooled diegetic world labels (transform: translate3d only!)
    renderDiegeticLabels();

    uiAccum += dt;
    if (uiAccum >= 0.14) {
      uiAccum = 0;
      const cs = renderer.getCullStats();
      const ps = typeof renderer.getPerfStats === 'function' ? renderer.getPerfStats() : null;
      const swarmCnt = (sim.swarmCount || SWARM_BUDGET[currentQuality]).toLocaleString();
      elTdVaektor.textContent = sim.usingVaektorWasm ? 'FP64 WASM' : 'FP64 JS';
      elTdSimd.textContent = sim.usingXlSimd ? `SIMD128 (${swarmCnt})` : `JS (${swarmCnt})`;
      elTdCull.textContent = `${cs.visibleProps} / ${cs.totalProps}`;
      elTdNodes.textContent = `${cs.culledNodes} culled`;
      elTdEra.textContent = sim.state.eraId;
      elTdStyle.textContent = `${sim.state.styleRank} (${sim.state.styleScore})`;
      if (ps) {
        if (elTdFps) elTdFps.textContent = ps.fps > 0 ? ps.fps.toFixed(1) : '—';
        if (elTdFrameMs) elTdFrameMs.textContent = ps.frameMs > 0 ? `${ps.frameMs.toFixed(1)} ms` : '— ms';
        if (elTdDraws) elTdDraws.textContent = `${ps.drawCalls} / ${ps.tris.toLocaleString()}`;
        if (elTdQuality) elTdQuality.textContent = (ps.quality || currentQuality).toUpperCase();
        if (elTdActors) elTdActors.textContent = `${ps.actorsLoaded} / ${ps.actorsTotal}`;
      }
      if (sim.state.mode === 'battle' || sim.state.mode === 'explore' || sim.state.mode === 'sky_map' || sim.state.mode === 'victory') renderUI();
    }

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Clean debug/QA handle
  window.__chronoAether = {
    sim,
    renderer,
    openParty(tab = 'sphere') { partyTab = tab; togglePartyMenu(true); },
    closeParty() { togglePartyMenu(false); },
    openQuests(tab = 'chronicle') { questTab = tab; toggleQuestMenu(true); },
    closeQuests() { toggleQuestMenu(false); },
    boardSky() { boardOrToggleSkyMap(); },
    shiftEra(id) { sim.shiftEra(id); syncMusic(); renderUI(); },
    setCameraMode(mode) { setCamMode(mode); },
    setQuality(q) { applyQuality(q, { silent: true }); },
    toggleReplay() { toggleReplay(); },
    toggleVoice() { toggleVoice(); },
    startBoss() { $('titleOverlay').classList.add('hidden'); resetBattleHudSigs(); sim.startBossShowcase(); syncMusic(); renderUI(); },
    triggerWin() {
      if (sim.state.battle?.enemies[0]) {
        sim.state.battle.enemies[0].hp = 10;
        sim.executeHeroAction({ kind: 'skill', skillId: 'gunblade_strike', skipTrigger: true, triggerHit: true });
        renderUI();
      }
    },
    getStats: () => ({
      ...sim.getTelemetry(),
      quality: currentQuality,
      cull: renderer.getCullStats(),
      perfStats: typeof renderer.getPerfStats === 'function' ? renderer.getPerfStats() : null,
    }),
  };
}

boot().catch((err) => {
  console.error('[CHRONO-AETHER] Boot failed:', err);
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;inset:20px;background:#450a0a;color:#fee2e2;padding:20px;border-radius:10px;font-family:monospace;z-index:99;';
  el.textContent = `Boot Error: ${err.message}`;
  document.body.appendChild(el);
});
