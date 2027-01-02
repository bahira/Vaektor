// CHRONO AETHER — Browser UI Controller (Zero CDN, Zero Three.js)
// Wires sim.mjs, renderer.mjs, audio.mjs, classic Royal-Blue FF windows,
// interactive SVG Sphere Grid, Linked Materia, Draw & Junction, Espers,
// FFX CTB timeline preview w/ ▲+N/▼-N deltas, FFVIII multi-step Gunblade
// Trigger ring, click-to-move, touch D-pad, diegetic labels, Quest tracker,
// Director/Orbit camera toggle, Save/Load Chronicle, VKP1 Replay & Ed25519 Receipt.

import { createChronoSim } from './sim.mjs';
import { createChronoRenderer } from './renderer.mjs';
import { createChronoAudio, isSoundOccluded } from './audio.mjs';
import { buildZoneNavMesh, findPathAStar } from './navmesh.mjs';
import { getActiveDestructibleObstacles } from './destruction.mjs';
import { getReturnUrl, recordGameEvent, postPortalEvent } from '../engine/portal-bridge.mjs';
import { buildGrainDataURI } from '../engine/craft-tokens.mjs';
import * as storyData from './story-data.mjs';
import {
  ERA_ORDER,
  ERAS,
  ZONES,
  SKY_ISLANDS,
  SKY_DISCOVERIES,
  WORLD_LIMIT,
  sampleWorldHeight,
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
import {
  STATUS_EFFECTS,
  ITEMS_CATALOG,
  EQUIPMENT_CATALOG,
  FORGE_RECIPES,
  BESTIARY_CATALOG,
} from './rpg-catalog.mjs';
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
  if (rw.gil) parts.push(`${rw.gil} G`);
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

function formatStatBonus(stats) {
  if (!stats || typeof stats !== 'object') return '';
  const parts = [];
  for (const [k, v] of Object.entries(stats)) {
    if (!v) continue;
    const sign = v > 0 ? '+' : '';
    parts.push(`${k.toUpperCase()} ${sign}${v}`);
  }
  return parts.join(' · ');
}

function normalizeStatuses(entity) {
  const raw = entity?.statuses || entity?.statusEffects;
  if (!raw) return [];
  const out = [];
  if (raw instanceof Set) {
    raw.forEach((id) => { if (id) out.push({ id: String(id), turns: 0 }); });
  } else if (Array.isArray(raw)) {
    for (let i = 0; i < raw.length; i++) {
      const e = raw[i];
      if (!e) continue;
      if (typeof e === 'string') out.push({ id: e, turns: 0 });
      else if (e.id && (e.turns === undefined || e.turns > 0)) out.push({ id: String(e.id), turns: Number(e.turns || 0) });
    }
  } else if (typeof raw === 'object') {
    for (const [id, val] of Object.entries(raw)) {
      if (!val) continue;
      if (typeof val === 'number') { if (val > 0) out.push({ id, turns: val }); }
      else out.push({ id, turns: Number(val.turns || 0) });
    }
  }
  return out;
}

function buildStatusSig(entity) {
  const list = normalizeStatuses(entity);
  if (list.length === 0) return '';
  let s = '';
  for (let i = 0; i < list.length; i++) s += `${list[i].id}:${list[i].turns},`;
  return s;
}

function renderStatusChipsHtml(entity) {
  const list = normalizeStatuses(entity);
  if (list.length === 0) return '';
  return `<div class="status-row">${list.map(({ id, turns }) => {
    const def = STATUS_EFFECTS?.[id];
    const lbl = def?.shortLabel || id.slice(0, 4).toUpperCase();
    const color = def?.color || '#38bdf8';
    const posCls = def?.positive === false ? 'neg' : 'pos';
    const tip = escapeHtml(def ? `${def.name}: ${def.desc}` : id);
    const turnTxt = turns > 0 ? ` ${turns}` : '';
    return `<span class="status-chip ${posCls}" style="border-color:${color};color:${color};background:linear-gradient(180deg, rgba(15,23,42,0.92), rgba(4,10,28,0.94))" title="${tip}">${escapeHtml(lbl)}${turnTxt}</span>`;
  }).join('')}</div>`;
}

function getInventoryCount(st, itemId) {
  const inv = st?.inventory;
  if (!inv) return 0;
  if (inv instanceof Map) return Math.max(0, Number(inv.get(itemId) || 0));
  return Math.max(0, Number(inv[itemId] || 0));
}

function getOwnedEquipSet(st) {
  const raw = st?.ownedEquipment;
  if (raw instanceof Set) return raw;
  if (Array.isArray(raw)) return new Set(raw);
  return new Set();
}

function getMaterialCount(st, matId) {
  const raw = st?.materials;
  if (!raw) return 0;
  if (raw instanceof Map) return Math.max(0, Number(raw.get(matId) || 0));
  return Math.max(0, Number(raw[matId] || 0));
}

function formatMaterialName(matId) {
  return String(matId || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function getActiveParryWindow(st) {
  const pw = st?.battle?.parryWindow || st?.parryWindow;
  if (pw && pw.active && !pw.resolved) return pw;
  return null;
}

function resolveBestiaryPortrait(id) {
  const raw = String(id || '').toLowerCase();
  if (raw.includes('lavos')) return './assets/ca-lavos-front.png';
  if (raw.includes('magitek') || raw.includes('shinra') || raw.includes('walker') || raw.includes('omega')) return './assets/ca-magitek-front.png';
  if (raw.includes('wraith')) return './assets/ca-wraith-front.png';
  if (raw.includes('sentinel')) return './assets/ca-sentinel-front.png';
  if (raw.includes('bahamut')) return './assets/ca-bahamut-front.png';
  return './assets/ca-sentinel-front.png';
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
    zone: p.get('zone'),
    mode: p.get('mode'),
    battle: p.get('battle'),
    hudOff: p.get('hud') === '0' || p.get('hud') === 'false',
    hasPortal: p.has('portal') || p.has('return'),
  };
}

async function boot() {
  const params = parseParams();
  if (params.hudOff) document.body.classList.add('hud-qa-hidden');
  try {
    const grainUri = buildGrainDataURI('film', 0.03, 180);
    document.documentElement.style.setProperty('--ca-grain', `url("${grainUri}")`);
  } catch { /* ignore grain init errors */ }
  if (params.hasPortal) {
    const back = $('hudBack');
    if (back) back.href = getReturnUrl('./index.html');
  }

  const canvas = $('glCanvas');
  const renderer = createChronoRenderer(canvas);
  const sim = await createChronoSim({
    wasmUrl: './vaektor.wasm',
    xlWasmUrl: './vaektor-xl-simd.wasm',
    chronoXlWasmUrl: './vaektor-chrono-xl.wasm',
  });
  const audio = createChronoAudio();

  function safeSfx(name) {
    try {
      if (audio && typeof audio.sfx === 'function') audio.sfx(name);
    } catch { /* ignore audio errors */ }
  }

  function playFoleySafe(kind, opts) {
    try {
      if (audio && typeof audio.playFoley === 'function') audio.playFoley(kind, opts);
    } catch { /* ignore foley errors */ }
  }

  function triggerHitstopDuckSafe(ms) {
    try {
      if (audio && typeof audio.triggerHitstopDuck === 'function') audio.triggerHitstopDuck(ms);
    } catch { /* ignore duck errors */ }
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
    if (st.openingAssault?.active) return 'battle';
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
    const msQ = $('msBtnQuality');
    if (msQ) msQ.textContent = `QUALITY: ${next.toUpperCase()}`;
    const tdQ = $('tdQuality');
    if (tdQ) tdQ.textContent = next.toUpperCase();
    const tdSimd = $('tdSimd');
    if (tdSimd) {
      const cnt = (sim.swarmCount || SWARM_BUDGET[next]).toLocaleString();
      tdSimd.textContent = sim.usingChronoXl ? `XL SIMD128+6DOF (${cnt})` : (sim.usingXlSimd ? `SIMD128 (${cnt})` : `JS (${cnt})`);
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
  const initialZone = params.zone && ZONES[params.zone] ? params.zone : undefined;
  const initialEra = (initialZone && ZONES[initialZone].eraId) || params.era || (params.battle === 'boss' ? 'inf' : '1000');
  await renderer.initAssets(
    (msg) => {
      if (bootStatusEl) bootStatusEl.textContent = msg;
    },
    { initialEra, initialZone, initialBattle: params.battle }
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
  let stickX = 0, stickZ = 0, stickSprint = false, stickPointerId = null;
  let settingsOpen = false;
  let mobileMenuOpen = false;
  let moveTarget = null; // { x, z } for click-to-move
  let lastSwarm = sim.initialSwarm;
  let partyMenuOpen = false;
  let partyTab = 'materia';
  let questMenuOpen = false;
  let questTab = 'chronicle';
  let shopMenuOpen = false;
  let shopTab = 'shop';
  let itemDrawerOpen = false;
  let selectedCodexIdx = 0;
  let selectedHeroId = 'cael';
  let ctbPreview = null;
  let lastMode = 'title';
  let lastMusicMode = '';
  let lastWeatherSig = '';
  let victoryAudioPlayed = false;
  let prevPartsBroken = 0;
  let prevSummonActive = false;
  let prevPreemptiveShown = false;
  let lastCmdSig = '';
  let lastPartySig = '';
  let lastEnemySig = '';
  let lastCtbSig = '';
  let lastItemDrawerSig = '';
  let lastTopHudSig = '';
  let lastSkyHudSig = '';
  let lastBannerSig = '';
  let lastAteSig = '';
  let lastTelemetrySig = '';
  let lastEndingSig = '';
  let lastReceiptSig = '';
  let lastPromptText = '';
  let lastSkyPromptText = '';
  let lastPopupHtml = '';
  let lastLogText = '';
  let lastDialogueBeatKey = '';
  let lastDialogueChoicesSig = '';
  let currentDialogueVoiceId = '';
  let dialogueWaveTimer = null;
  const VALID_GRADES = ['agx', 'aces', 'astral'];
  const GRADE_KEY = 'chronoAether.colorGrade';
  const GRADE_SHORT_LABELS = { agx: 'AgX', aces: 'ACES', astral: 'Astral' };
  const GRADE_LABELS = { agx: 'AgX Filmic', aces: 'Classic ACES', astral: 'Astral' };
  const VALID_BVH_CLIPS = ['victory_flourish', 'walk', 'sprint', 'dialogue_expressive', 'campfire_warm', 'guard_ready'];
  const reducedMotionMq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  function loadSavedColorGrade() {
    try {
      const raw = window.localStorage?.getItem(GRADE_KEY);
      return VALID_GRADES.includes(raw) ? raw : 'agx';
    } catch {
      return 'agx';
    }
  }
  function saveColorGrade(mode) {
    try {
      window.localStorage?.setItem(GRADE_KEY, mode);
    } catch { /* ignore blocked storage */ }
  }
  let currentColorGrade = loadSavedColorGrade();
  function applyColorGrade(mode, { persist = true, silent = false } = {}) {
    const next = VALID_GRADES.includes(mode) ? mode : 'agx';
    currentColorGrade = next;
    if (typeof renderer.setColorGrade === 'function') {
      try { renderer.setColorGrade(next); } catch { /* ignore */ }
    }
    document.querySelectorAll('#colorGradeRow [data-grade], #msColorGradeRow [data-grade]').forEach((btn) => {
      const on = btn.dataset.grade === next;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const tdCg = $('tdColorGrade');
    if (tdCg) tdCg.textContent = GRADE_SHORT_LABELS[next] || next;
    if (persist) saveColorGrade(next);
    if (!silent) {
      audio.unlock();
      playFoleySafe('ui_tick', { gain: 0.5 });
      showToast(`Color Grade: ${GRADE_LABELS[next] || next}`, 1500);
    }
    return next;
  }
  applyColorGrade(currentColorGrade, { persist: false, silent: true });

  const VALID_MOODS = ['storm-gold', 'cyber-rain', 'solar-foundry', 'astral-void'];
  const MOOD_KEY = 'chronoAether.atmosMood';
  const MOOD_LABELS = {
    'storm-gold': 'Storm Gold',
    'cyber-rain': 'Cyber Rain',
    'solar-foundry': 'Solar Foundry',
    'astral-void': 'Astral Void',
  };
  function loadSavedAtmosMood() {
    try {
      const raw = window.localStorage?.getItem(MOOD_KEY);
      return VALID_MOODS.includes(raw) ? raw : 'storm-gold';
    } catch {
      return 'storm-gold';
    }
  }
  function saveAtmosMood(id) {
    try {
      window.localStorage?.setItem(MOOD_KEY, id);
    } catch { /* ignore blocked storage */ }
  }
  let currentAtmosMood = loadSavedAtmosMood();
  function applyAtmosMood(id, { persist = true, silent = false } = {}) {
    const next = VALID_MOODS.includes(id) ? id : 'storm-gold';
    currentAtmosMood = next;
    if (typeof renderer.setAtmosphereMood === 'function') {
      try { renderer.setAtmosphereMood(next); } catch { /* ignore */ }
    }
    document.querySelectorAll('#atmosMoodRow [data-mood], #msAtmosMoodRow [data-mood]').forEach((btn) => {
      const on = btn.dataset.mood === next;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const tdAm = $('tdAtmosMood');
    if (tdAm) tdAm.textContent = MOOD_LABELS[next] || next;
    if (persist) saveAtmosMood(next);
    if (!silent) {
      audio.unlock();
      playFoleySafe('ui_tick', { gain: 0.5 });
      showToast(`Atmosphere: ${MOOD_LABELS[next] || next}`, 1500);
    }
    return next;
  }
  applyAtmosMood(currentAtmosMood, { persist: false, silent: true });

  function exportHeroBvhFile(clipName = 'victory_flourish') {
    const clip = VALID_BVH_CLIPS.includes(clipName) ? clipName : 'victory_flourish';
    if (typeof renderer.exportHeroBvh !== 'function') {
      showToast('BVH export unavailable', 1800);
      return '';
    }
    let bvh = '';
    try {
      bvh = String(renderer.exportHeroBvh(clip) || '');
    } catch {
      bvh = '';
    }
    if (!bvh || !bvh.includes('HIERARCHY')) {
      safeSfx('cancel');
      showToast(`BVH export failed (${clip})`, 1800);
      return '';
    }
    try {
      const blob = new Blob([bvh], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `chrono_aether_hero_${clip}.bvh`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      playFoleySafe('ui_tick', { gain: 0.65 });
      showToast(`Exported chrono_aether_hero_${clip}.bvh (${bvh.length.toLocaleString()} B)`, 2400);
    } catch {
      safeSfx('cancel');
      showToast('BVH download blocked', 1800);
    }
    return bvh;
  }

  let lastVoiceEventSig = '';
  let voiceCaptionHideTimer = null;
  let voiceCaptionFadeTimer = null;
  let diegeticActiveCount = 0;
  let prevStaggeredMap = new Set();
  let lastAudioEraId = sim.state.eraId || '1000';
  let lastHitstopTotalMs = Number(sim.state.hitstopTotalMs || 0);
  let lastAudioIntensity = -1;
  let lastIntensitySyncMs = 0;
  let impactFlash = 0;
  let lastVignetteKind = '';
  let lastImpactOpacity = '0';
  let cachedMotionScoreText = '—';
  const diegeticPool = new Map();

  function triggerBattleFx() {
    try { renderer.triggerBattleTransition?.(); } catch { /* ignore */ }
    safeSfx('battleTransition');
  }

  let navCacheKey = '';
  let navCache = null;
  let navPath = [];
  let footstepDist = 0;
  let lastStepX = 0;
  let lastStepZ = 0;
  let lastStepZone = '';

  function getActiveNavMesh(zone) {
    if (!zone) return null;
    const dVer = sim.state.destructibles?.version ?? 0;
    const key = `${zone.id}:${dVer}`;
    if (navCache && navCacheKey === key) return navCache;
    navCacheKey = key;
    const dynObs = sim.state.destructibles ? getActiveDestructibleObstacles(sim.state.destructibles) : [];
    navCache = buildZoneNavMesh(zone, dynObs, 1.0, 0.72);
    return navCache;
  }

  function resolveAcousticZoneKey(st) {
    if (st.mode === 'sky_map') return 'sky';
    const z = st.zoneId ? ZONES[st.zoneId] : null;
    if (z?.groundStyle === 'cathedral' || z?.groundStyle === 'farplane' || z?.groundStyle === 'altar') return 'cathedral';
    if (z?.groundStyle === 'reactor' || z?.groundStyle === 'slums') return 'reactor';
    if (z?.groundStyle === 'mist') return 'mist';
    if (z?.groundStyle === 'deck') return 'sky';
    return 'plaza';
  }

  function syncMusic() {
    const desired = resolveDesiredMusicMode(sim.state);
    if (desired && desired !== lastMusicMode) {
      lastMusicMode = desired;
      setMusicModeSafe(desired);
    }
    if (typeof audio.setAcousticEnvironment === 'function') {
      audio.setAcousticEnvironment(resolveAcousticZoneKey(sim.state));
    }
  }

  function syncWeather() {
    const st = sim.state;
    let mode = 'pyreflies';
    if (st.ruinPhase) mode = 'embers';
    else if (st.mode === 'sky_map') mode = 'wind';
    else if (st.zoneId && ZONES[st.zoneId]?.weather) mode = ZONES[st.zoneId].weather;
    else if (st.eraId === '600') mode = 'rain';
    else if (st.eraId === '1999') mode = 'embers';
    else if (st.eraId === '1000') mode = 'petals';
    const sig = `${st.mode}|${st.zoneId}|${st.ruinPhase ? 1 : 0}|${mode}`;
    if (sig !== lastWeatherSig) {
      lastWeatherSig = sig;
      try { renderer.setWeatherMode?.(mode); } catch { /* ignore */ }
    }
  }

  const elMinimap = $('zoneMinimap');
  const minimapCtx = elMinimap ? elMinimap.getContext('2d') : null;
  const elMinimapLabel = $('minimapLabel');

  // Cached 148x148 World Map continent radar backdrop (computed once from sampleWorldHeight!)
  let worldMapBgCanvas = null;
  function getWorldMapBgCanvas(W, H) {
    if (worldMapBgCanvas && worldMapBgCanvas.width === W && worldMapBgCanvas.height === H) return worldMapBgCanvas;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    const img = g.createImageData(W, H);
    const d = img.data;
    for (let py = 0; py < H; py++) {
      const z = (py / (H - 1)) * 2 * WORLD_LIMIT - WORLD_LIMIT;
      for (let px = 0; px < W; px++) {
        const x = (px / (W - 1)) * 2 * WORLD_LIMIT - WORLD_LIMIT;
        const h = sampleWorldHeight(x, z);
        let r, gr, b;
        if (h < -0.6) { r = 10; gr = 42; b = 96; }
        else if (h < 0.05) { r = 20; gr = 92; b = 136; }
        else if (h < 0.45) { r = 180; gr = 160; b = 110; }
        else if (x < -10 && z < -10) { r = 56; gr = 64; b = 62; }
        else if (x > 14 && z < -14) { r = 46; gr = 32; b = 68; }
        else if (h > 5.4) { r = 228; gr = 236; b = 246; }
        else if (h > 3.6) { r = 98; gr = 96; b = 94; }
        else if (x > 12 && z > -6) { r = 40; gr = 86; b = 74; }
        else { r = 52; gr = 122; b = 52; }
        const idx = (py * W + px) * 4;
        d[idx] = r; d[idx + 1] = gr; d[idx + 2] = b; d[idx + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    worldMapBgCanvas = c;
    return c;
  }

  function renderMinimap() {
    if (!minimapCtx) return;
    const st = sim.state;
    const wrap = $('minimapWrap');
    const show = st.mode === 'explore' || st.mode === 'sky_map';
    if (wrap) wrap.classList.toggle('hidden', !show);
    if (!show) return;
    const W = elMinimap.width, H = elMinimap.height;

    if (st.mode === 'sky_map') {
      const bg = getWorldMapBgCanvas(W, H);
      minimapCtx.drawImage(bg, 0, 0);
      const wx = (x) => ((x + WORLD_LIMIT) / (2 * WORLD_LIMIT)) * W;
      const wz = (z) => ((z + WORLD_LIMIT) / (2 * WORLD_LIMIT)) * H;

      // 4 Major Cities
      for (const isl of SKY_ISLANDS) {
        minimapCtx.fillStyle = isl.color;
        minimapCtx.strokeStyle = '#0f172a';
        minimapCtx.lineWidth = 1.2;
        minimapCtx.beginPath();
        minimapCtx.arc(wx(isl.x), wz(isl.z), 4.6, 0, Math.PI * 2);
        minimapCtx.fill(); minimapCtx.stroke();
      }
      // 5 Discoveries
      const found = getFoundDiscoveriesSet(st);
      for (const d of SKY_DISCOVERIES) {
        const dx = wx(d.x), dz = wz(d.z);
        minimapCtx.fillStyle = found.has(d.id) ? '#67e8f9' : '#fde047';
        minimapCtx.beginPath();
        minimapCtx.moveTo(dx, dz - 3.6); minimapCtx.lineTo(dx + 3.6, dz);
        minimapCtx.lineTo(dx, dz + 3.6); minimapCtx.lineTo(dx - 3.6, dz);
        minimapCtx.closePath(); minimapCtx.fill();
      }
      // Live Merchant & Pirate Traffic
      for (const tr of (st.worldTraffic || [])) {
        minimapCtx.fillStyle = tr.kind === 'pirate' ? '#fb7185' : '#e2e8f0';
        minimapCtx.beginPath();
        minimapCtx.arc(wx(tr.x), wz(tr.z), tr.kind === 'pirate' ? 2.8 : 2.1, 0, Math.PI * 2);
        minimapCtx.fill();
      }
      // Parked Epoch marker when exploring on foot
      if (st.worldTravelMode === 'foot') {
        minimapCtx.fillStyle = '#fbbf24';
        minimapCtx.fillRect(wx(st.parkedShipX) - 2.5, wz(st.parkedShipZ) - 2.5, 5, 5);
      }
      // Oriented Player / Epoch Arrow
      const px = wx(st.shipX ?? 0), pz = wz(st.shipZ ?? 0);
      const yaw = st.shipYaw || 0;
      minimapCtx.save();
      minimapCtx.translate(px, pz);
      minimapCtx.rotate(-yaw + Math.PI);
      minimapCtx.fillStyle = '#ffffff';
      minimapCtx.strokeStyle = '#0f172a';
      minimapCtx.lineWidth = 1.2;
      minimapCtx.beginPath();
      minimapCtx.moveTo(0, -5.6); minimapCtx.lineTo(4.0, 4.2);
      minimapCtx.lineTo(0, 2.0); minimapCtx.lineTo(-4.0, 4.2);
      minimapCtx.closePath(); minimapCtx.fill(); minimapCtx.stroke();
      minimapCtx.restore();
      if (elMinimapLabel) elMinimapLabel.textContent = st.worldTravelMode === 'foot' ? 'WORLD MAP · FOOT' : 'WORLD MAP · EPOCH';
      return;
    }

    const zone = st.zoneId ? ZONES[st.zoneId] : null;
    if (!zone) return;
    const wb = zone.walkBounds || { xMin: -20, xMax: 20, zMin: -20, zMax: 20 };
    const pad = 10;
    const spanX = Math.max(4, wb.xMax - wb.xMin);
    const spanZ = Math.max(4, wb.zMax - wb.zMin);
    const sc = Math.min((W - pad * 2) / spanX, (H - pad * 2) / spanZ);
    const ox = (W - spanX * sc) * 0.5;
    const oz = (H - spanZ * sc) * 0.5;
    const mx = (x) => ox + (x - wb.xMin) * sc;
    const mz = (z) => oz + (z - wb.zMin) * sc;

    minimapCtx.clearRect(0, 0, W, H);
    minimapCtx.fillStyle = 'rgba(8, 18, 48, 0.90)';
    minimapCtx.fillRect(0, 0, W, H);

    // Subtle zone surface silhouette
    minimapCtx.fillStyle = zone.groundStyle === 'deck'
      ? 'rgba(146, 82, 34, 0.42)'
      : zone.groundStyle === 'mist'
      ? 'rgba(71, 85, 105, 0.42)'
      : zone.groundStyle === 'reactor' || zone.groundStyle === 'slums'
      ? 'rgba(16, 185, 129, 0.16)'
      : 'rgba(148, 163, 184, 0.18)';
    minimapCtx.strokeStyle = 'rgba(253, 224, 71, 0.38)';
    minimapCtx.lineWidth = 1;
    minimapCtx.fillRect(ox, oz, spanX * sc, spanZ * sc);
    minimapCtx.strokeRect(ox, oz, spanX * sc, spanZ * sc);

    // Water / canal / reactor core features
    if (zone.groundStyle === 'mist') {
      minimapCtx.fillStyle = 'rgba(56, 189, 248, 0.32)';
      minimapCtx.fillRect(ox, mz(-4.2), spanX * sc, 5.4 * sc);
      minimapCtx.fillStyle = 'rgba(203, 213, 225, 0.45)';
      minimapCtx.fillRect(mx(-3.8), mz(-4.4), 7.6 * sc, 5.8 * sc);
    } else if (zone.groundStyle === 'reactor') {
      minimapCtx.fillStyle = 'rgba(16, 185, 129, 0.45)';
      minimapCtx.beginPath();
      minimapCtx.arc(mx(0), mz(-1.0), 4.2 * sc, 0, Math.PI * 2);
      minimapCtx.fill();
    } else if (zone.groundStyle === 'zeal') {
      minimapCtx.fillStyle = 'rgba(56, 189, 248, 0.25)';
      minimapCtx.fillRect(mx(-16.4), oz, 4.2 * sc, spanZ * sc);
      minimapCtx.fillRect(mx(12.2), oz, 4.2 * sc, spanZ * sc);
    }

    // Obstacles / Building footprints
    if (Array.isArray(zone.obstacles)) {
      minimapCtx.fillStyle = 'rgba(203, 193, 175, 0.34)';
      minimapCtx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
      minimapCtx.lineWidth = 1;
      for (const o of zone.obstacles) {
        if ((o.r || 1) >= 2.7 && !(zone.groundStyle === 'zeal' && o.x === 0 && o.z === -1)) {
          const rs = Math.max(4, (o.r || 2) * sc * 1.65);
          minimapCtx.fillRect(mx(o.x) - rs * 0.5, mz(o.z) - rs * 0.5, rs, rs);
          minimapCtx.strokeRect(mx(o.x) - rs * 0.5, mz(o.z) - rs * 0.5, rs, rs);
        } else {
          minimapCtx.beginPath();
          minimapCtx.arc(mx(o.x), mz(o.z), Math.max(2, (o.r || 1) * sc), 0, Math.PI * 2);
          minimapCtx.fill();
        }
      }
    }

    // Exits (cyan / gold sky)
    for (const ex of (zone.exits || [])) {
      minimapCtx.fillStyle = ex.kind === 'sky' ? '#fbbf24' : '#38bdf8';
      minimapCtx.beginPath();
      minimapCtx.arc(mx(ex.x), mz(ex.z), 4.2, 0, Math.PI * 2);
      minimapCtx.fill();
    }

    // Chests (gold squares) & Draw Points (sky diamonds)
    minimapCtx.fillStyle = '#fde047';
    for (const ch of (zone.chests || [])) {
      if (st.openedChests.has(ch.id)) continue;
      minimapCtx.fillRect(mx(ch.x) - 2.5, mz(ch.z) - 2.5, 5, 5);
    }
    minimapCtx.fillStyle = '#67e8f9';
    for (const dp of (zone.drawPoints || [])) {
      if (st.drainedPoints.has(dp.id)) continue;
      const x = mx(dp.x), z = mz(dp.z);
      minimapCtx.beginPath();
      minimapCtx.moveTo(x, z - 3.5); minimapCtx.lineTo(x + 3.5, z);
      minimapCtx.lineTo(x, z + 3.5); minimapCtx.lineTo(x - 3.5, z);
      minimapCtx.closePath(); minimapCtx.fill();
    }

    // Landmarks (tiny soft white dots)
    minimapCtx.fillStyle = 'rgba(224, 242, 254, 0.72)';
    for (const lm of (zone.landmarks || [])) {
      minimapCtx.beginPath();
      minimapCtx.arc(mx(lm.x), mz(lm.z), 2.1, 0, Math.PI * 2);
      minimapCtx.fill();
    }

    // Patrolling NPCs (green dots)
    minimapCtx.fillStyle = '#4ade80';
    for (const npc of (zone.npcs || [])) {
      const rt = st.npcRuntime?.[npc.id];
      minimapCtx.beginPath();
      minimapCtx.arc(mx(rt ? rt.x : npc.x), mz(rt ? rt.z : npc.z), 2.8, 0, Math.PI * 2);
      minimapCtx.fill();
    }

    // Patrolling field enemy (crimson dot)
    if (zone.encounterId && zone.enemyPos && !st.defeatedEncounters.has(zone.encounterId)) {
      const er = st.enemyRuntime;
      minimapCtx.fillStyle = '#fb7185';
      minimapCtx.beginPath();
      minimapCtx.arc(mx(er ? er.x : zone.enemyPos[0]), mz(er ? er.z : zone.enemyPos[1]), 3.5, 0, Math.PI * 2);
      minimapCtx.fill();
    }

    // Oriented Player Arrow
    const px = mx(st.playerX), pz = mz(st.playerZ);
    const yaw = st.playerYaw || 0;
    minimapCtx.save();
    minimapCtx.translate(px, pz);
    minimapCtx.rotate(-yaw + Math.PI);
    minimapCtx.fillStyle = '#ffffff';
    minimapCtx.strokeStyle = '#0f172a';
    minimapCtx.lineWidth = 1.2;
    minimapCtx.beginPath();
    minimapCtx.moveTo(0, -5.2);
    minimapCtx.lineTo(3.8, 4.0);
    minimapCtx.lineTo(0, 1.8);
    minimapCtx.lineTo(-3.8, 4.0);
    minimapCtx.closePath();
    minimapCtx.fill();
    minimapCtx.stroke();
    minimapCtx.restore();

    if (elMinimapLabel) elMinimapLabel.textContent = zone.name.toUpperCase();
  }

  function resetBattleHudSigs() {
    lastCmdSig = '';
    lastPartySig = '';
    lastEnemySig = '';
    lastCtbSig = '';
    lastItemDrawerSig = '';
    prevStaggeredMap.clear();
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
    const msC = $('msBtnCamera');
    if (msC) msC.textContent = `CAM: ${isOrbit ? 'ORBIT 360°' : 'DIRECTOR'}`;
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
      if (step > 12.0) { dx *= 12.0 / step; dz *= 12.0 / step; }
      const wb = ZONES[sim.state.zoneId]?.walkBounds;
      const xLo = wb ? wb.xMin : -21.0, xHi = wb ? wb.xMax : 21.0;
      const zLo = wb ? wb.zMin : -21.0, zHi = wb ? wb.zMax : 21.0;
      x = Math.max(xLo, Math.min(xHi, x + dx));
      z = Math.max(zLo, Math.min(zHi, z + dz));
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
    if (sim.state.mode !== 'explore' || partyMenuOpen || questMenuOpen || shopMenuOpen || mobileMenuOpen || settingsOpen) return;
    if (typeof renderer.getCameraMode === 'function' && renderer.getCameraMode() === 'orbit') return;
    audio.unlock();
    if (sim.state.dialogue) {
      handleInteract();
      return;
    }
    const pt = screenToFloorXZ(e.clientX, e.clientY);
    if (pt) {
      const zone = sim.state.zoneId ? ZONES[sim.state.zoneId] : null;
      const nav = getActiveNavMesh(zone);
      if (nav) {
        const wps = findPathAStar(nav, sim.state.playerX, sim.state.playerZ, pt.x, pt.z);
        if (wps.length > 0) {
          navPath = wps.map(([wx, wz]) => ({ x: wx, z: wz }));
          moveTarget = navPath[0];
        } else {
          navPath = [];
          moveTarget = pt;
        }
      } else {
        navPath = [];
        moveTarget = pt;
      }
      safeSfx('cursor');
    }
  });

  // Multi-touch 360° analog virtual thumbstick + right-hand circular action cluster
  const stickEl = $('touchStick');
  const knobEl = $('touchKnob');
  function resetStick() {
    stickX = 0; stickZ = 0; stickSprint = false; stickPointerId = null;
    if (knobEl) knobEl.style.transform = 'translate3d(0px, 0px, 0px)';
    stickEl?.classList.remove('active', 'sprint');
  }
  function updateStickFromEvent(e) {
    if (!stickEl || !knobEl) return;
    const rect = stickEl.getBoundingClientRect();
    const maxR = Math.max(24, rect.width * 0.36);
    const rawX = e.clientX - (rect.left + rect.width * 0.5);
    const rawY = e.clientY - (rect.top + rect.height * 0.5);
    const dist = Math.hypot(rawX, rawY);
    const clamped = Math.min(dist, maxR);
    const ang = dist > 1e-4 ? Math.atan2(rawY, rawX) : 0;
    const ox = Math.cos(ang) * clamped;
    const oy = Math.sin(ang) * clamped;
    knobEl.style.transform = `translate3d(${ox.toFixed(1)}px, ${oy.toFixed(1)}px, 0px)`;
    const norm = clamped / maxR;
    if (norm < 0.12) {
      stickX = 0; stickZ = 0; stickSprint = false;
      stickEl.classList.remove('sprint');
    } else {
      stickX = Math.cos(ang) * norm;
      stickZ = Math.sin(ang) * norm;
      stickSprint = norm >= 0.78;
      stickEl.classList.toggle('sprint', stickSprint);
    }
  }
  if (stickEl) {
    stickEl.addEventListener('pointerdown', (e) => {
      if (stickPointerId !== null) return;
      e.preventDefault(); e.stopPropagation();
      audio.unlock();
      moveTarget = null; navPath = [];
      stickPointerId = e.pointerId;
      stickEl.classList.add('active');
      try { stickEl.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
      updateStickFromEvent(e);
    });
    stickEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== stickPointerId) return;
      e.preventDefault();
      updateStickFromEvent(e);
    });
    const onStickEnd = (e) => {
      if (stickPointerId !== null && e.pointerId !== stickPointerId) return;
      resetStick();
    };
    stickEl.addEventListener('pointerup', onStickEnd);
    stickEl.addEventListener('pointercancel', onStickEnd);
    stickEl.addEventListener('lostpointercapture', onStickEnd);
  }
  $('btnTouchPrimary')?.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    audio.unlock();
    if (sim.state.mode === 'sky_map') {
      if (typeof sim.toggleWorldLanding === 'function') {
        const res = sim.toggleWorldLanding();
        safeSfx(res?.ok ? 'era' : 'cancel');
        if (res?.ok) showToast(res.mode === 'foot' ? 'Landed — On Foot!' : 'Boarded Epoch-Invincible!');
        else if (res?.reason === 'INVALID_TERRAIN') showToast('Fly over flat green land to land!');
        renderUI();
      }
    } else if (sim.state.mode === 'explore') {
      runFieldSlash();
    }
  });
  $('btnTouchInteract')?.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    audio.unlock();
    handleInteract();
  });

  function handleInteract() {
    if (partyMenuOpen || questMenuOpen || shopMenuOpen) return;
    if (sim.state.mode === 'sky_map') {
      if (typeof sim.trySkyInteract === 'function') {
        const sr = sim.trySkyInteract();
        if (sr?.kind === 'discovery') {
          safeSfx('chest');
          try { if (typeof audio.playDiscoveryHarp === 'function') audio.playDiscoveryHarp({ gain: 0.14 }); } catch { /* ignore */ }
          showToast(`Sky Discovery: ${sr.name || 'Landmark Found'}!`);
        }
        else if (sr?.kind === 'dock') { safeSfx('era'); syncMusic(); }
        else safeSfx('cursor');
      } else if (typeof sim.tryInteract === 'function') {
        const sr = sim.tryInteract();
        if (sr?.kind === 'dock' || sr?.kind === 'gate') { safeSfx('era'); syncMusic(); }
        else if (sr?.kind === 'discovery') {
          safeSfx('chest');
          try { if (typeof audio.playDiscoveryHarp === 'function') audio.playDiscoveryHarp({ gain: 0.14 }); } catch { /* ignore */ }
        }
        else if (sr?.kind === 'chest') { safeSfx('chest'); playFoleySafe('chest_clasp', { gain: 0.72 }); }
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
    if (r.kind === 'gate' || r.kind === 'exit' || r.kind === 'sky') { safeSfx('era'); syncMusic(); syncWeather(); }
    else if (r.kind === 'chest') { safeSfx('chest'); playFoleySafe('chest_clasp', { gain: 0.72 }); showToast('Relic acquired!'); }
    else if (r.kind === 'draw') { safeSfx('magic'); showToast(`Drew ${r.item?.amount || ''} ${JUNCTION_SPELLS[r.item?.spell]?.name || r.item?.spell || 'Spell'}!`); }
    else if (r.kind === 'building_action') {
      if (r.action === 'forge') {
        shopTab = 'forge';
        toggleShopMenu(true);
        safeSfx('confirm');
        showToast(`${r.landmark?.label || 'Forge'} opened!`);
      } else if (r.action === 'shop') {
        shopTab = 'shop';
        toggleShopMenu(true);
        safeSfx('confirm');
        showToast(`${r.landmark?.label || 'Shop'} opened!`);
      } else if (r.action === 'inn') {
        safeSfx('save');
        showToast(`${r.landmark?.label || 'Inn'} — Party fully rested!`);
      }
    }
    else if (r.kind === 'landmark') { safeSfx(r.landmark?.chime ? 'save' : 'cursor'); showToast(r.landmark?.label || 'Landmark inspected'); }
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
    const shipX = st.shipX ?? st.airship?.x ?? st.skyShip?.x ?? st.playerX ?? 0;
    const shipZ = st.shipZ ?? st.airship?.z ?? st.skyShip?.z ?? st.playerZ ?? 0;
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
    if (shopMenuOpen) toggleShopMenu(false);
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
    // Title Screen Enter/Space quick launch into Cold-Open Action Breach!
    if (sim.state.mode === 'title' && renderer.isReady() && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      launchOpeningBreach();
      return;
    }
    // Skip cold-open assault cleanly with Escape
    if (sim.state.openingAssault?.active && e.code === 'Escape') {
      e.preventDefault();
      skipOpeningBreach();
      return;
    }
    // Dialogue beat advancement takes top priority
    const activeDlg = getActiveDialogueState(sim.state);
    if (activeDlg && !partyMenuOpen && !questMenuOpen && !shopMenuOpen && (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyE')) {
      e.preventDefault();
      advanceDialogueBeat();
      return;
    }
    if (sim.state.mode === 'battle' && getActiveParryWindow(sim.state) && (e.code === 'Space' || e.code === 'KeyR')) {
      e.preventDefault();
      fireParry();
      return;
    }
    if (sim.state.mode === 'battle' && sim.state.battle?.triggerWindow && (e.code === 'Space' || e.code === 'KeyR' || e.code === 'Enter')) {
      e.preventDefault();
      const res = sim.fireTriggerInput();
      if (res.active) safeSfx(res.hit ? 'gunblade' : 'slash');
      return;
    }
    if (e.code === 'KeyE' && (sim.state.mode === 'explore' || sim.state.mode === 'sky_map') && !partyMenuOpen && !questMenuOpen && !shopMenuOpen) {
      handleInteract();
    }
    if (e.code === 'KeyC' && sim.state.mode === 'explore' && !partyMenuOpen && !questMenuOpen && !shopMenuOpen && !activeDlg) {
      e.preventDefault();
      openCampfire();
    }
    if (e.code === 'KeyF' && sim.state.mode === 'sky_map' && !partyMenuOpen && !questMenuOpen && !shopMenuOpen) {
      e.preventDefault();
      if (typeof sim.toggleWorldLanding === 'function') {
        const res = sim.toggleWorldLanding();
        safeSfx(res?.ok ? 'era' : 'cancel');
        if (res?.ok) showToast(res.mode === 'foot' ? 'Landed — Exploring World Map On Foot!' : 'Boarded Epoch-Invincible!');
        else if (res?.reason === 'INVALID_TERRAIN') showToast('Fly over flat green land to land!');
        renderUI();
      }
      return;
    }
    if (e.code === 'KeyF' && sim.state.mode !== 'title' && sim.state.mode !== 'battle') {
      e.preventDefault();
      if (partyMenuOpen) togglePartyMenu(false);
      if (questMenuOpen) toggleQuestMenu(false);
      toggleShopMenu();
    }
    if ((e.code === 'KeyP' || e.code === 'Tab') && sim.state.mode !== 'title') {
      e.preventDefault();
      if (questMenuOpen) toggleQuestMenu(false);
      if (shopMenuOpen) toggleShopMenu(false);
      togglePartyMenu();
    }
    if (e.code === 'KeyJ' && sim.state.mode !== 'title') {
      e.preventDefault();
      if (partyMenuOpen) togglePartyMenu(false);
      if (shopMenuOpen) toggleShopMenu(false);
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
      if (mobileMenuOpen) setMobileMenu(false);
      else if (settingsOpen) setSettingsOpen(false);
      else if (itemDrawerOpen) toggleItemDrawer(false);
      else if (shopMenuOpen) toggleShopMenu(false);
      else if (questMenuOpen) toggleQuestMenu(false);
      else if (partyMenuOpen) togglePartyMenu(false);
    }
    // Battle Command Keyboard Shortcuts [1]–[6]
    if (sim.state.mode === 'battle' && !partyMenuOpen && !questMenuOpen && !shopMenuOpen && !itemDrawerOpen && !sim.state.battle?.triggerWindow && !getActiveParryWindow(sim.state) && sim.state.battle?.turnActor?.side === 'hero') {
      const m = /^(?:Digit|Numpad)([1-6])$/.exec(e.code);
      if (m) {
        const idx = Number(m[1]) - 1;
        const btns = $('commandDeck')?.querySelectorAll('.cmd-btn');
        const target = btns && btns[idx];
        if (target && !target.disabled) {
          e.preventDefault();
          target.click();
          return;
        }
      }
    }
    if (e.code === 'KeyQ' && sim.state.mode === 'explore' && !partyMenuOpen && !questMenuOpen && !shopMenuOpen && !activeDlg) {
      e.preventDefault();
      runFieldSlash();
      return;
    }
    if (e.code === 'KeyI') {
      $('telemetryDrawer').classList.toggle('open');
      $('btnInfo').classList.toggle('active', $('telemetryDrawer').classList.contains('open'));
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));

  function setSettingsOpen(force) {
    settingsOpen = typeof force === 'boolean' ? force : !settingsOpen;
    $('settingsPopover')?.classList.toggle('hidden', !settingsOpen);
    $('btnSettings')?.classList.toggle('active', settingsOpen);
    $('btnSettings')?.setAttribute('aria-expanded', settingsOpen ? 'true' : 'false');
  }
  function setMobileMenu(force) {
    mobileMenuOpen = typeof force === 'boolean' ? force : !mobileMenuOpen;
    if (mobileMenuOpen) { resetStick(); setSettingsOpen(false); }
    $('mobileMenuSheet')?.classList.toggle('hidden', !mobileMenuOpen);
    $('mobileMenuBackdrop')?.classList.toggle('hidden', !mobileMenuOpen);
    $('btnMobileMenu')?.setAttribute('aria-expanded', mobileMenuOpen ? 'true' : 'false');
  }
  function syncAudioVoiceUi() {
    const muted = audio.isMuted();
    const ba = $('btnAudio');
    if (ba) { ba.classList.toggle('active', !muted); ba.textContent = muted ? '♪ MUTED' : '♪ MUSIC ON'; }
    const bma = $('btnMobileAudio');
    if (bma) { bma.classList.toggle('active', !muted); bma.textContent = muted ? '🔇' : '♪'; }
    const msa = $('msBtnAudio');
    if (msa) msa.textContent = muted ? '🔇 MUSIC: OFF' : '♪ MUSIC: ON';
    const voOn = typeof audio.isVoiceEnabled === 'function' ? audio.isVoiceEnabled() : true;
    const bv = $('btnVoice');
    if (bv) { bv.classList.toggle('vo-on', voOn); bv.textContent = voOn ? 'JP VO' : 'VO OFF'; }
    const msv = $('msBtnVoice');
    if (msv) msv.textContent = voOn ? 'JP VO: ON' : 'JP VO: OFF';
  }
  function toggleAudio() {
    audio.unlock();
    audio.setMuted(!audio.isMuted());
    syncAudioVoiceUi();
  }
  function toggleVoice() {
    audio.unlock();
    if (typeof audio.setVoiceEnabled === 'function' && typeof audio.isVoiceEnabled === 'function') {
      const next = !audio.isVoiceEnabled();
      audio.setVoiceEnabled(next);
      syncAudioVoiceUi();
      showToast(next ? 'Japanese Voice-Over: ON' : 'Japanese Voice-Over: OFF', 1500);
    }
  }
  syncAudioVoiceUi();
  $('btnAudio')?.addEventListener('click', toggleAudio);
  $('btnMobileAudio')?.addEventListener('click', toggleAudio);
  $('btnVoice')?.addEventListener('click', toggleVoice);
  $('btnSettings')?.addEventListener('click', (e) => { e.stopPropagation(); audio.unlock(); playFoleySafe('ui_tick', { gain: 0.45 }); setSettingsOpen(); });
  document.addEventListener('pointerdown', (e) => {
    if (!settingsOpen) return;
    if (e.target.closest('#settingsPopover') || e.target.closest('#btnSettings')) return;
    setSettingsOpen(false);
  });
  $('colorGradeRow')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-grade]');
    if (!btn) return;
    applyColorGrade(btn.dataset.grade);
  });
  $('msColorGradeRow')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-grade]');
    if (!btn) return;
    applyColorGrade(btn.dataset.grade);
  });
  $('atmosMoodRow')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-mood]');
    if (!btn) return;
    applyAtmosMood(btn.dataset.mood);
  });
  $('msAtmosMoodRow')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-mood]');
    if (!btn) return;
    applyAtmosMood(btn.dataset.mood);
  });
  $('bvhClipSelect')?.addEventListener('change', (e) => {
    const msSel = $('msBvhClipSelect');
    if (msSel) msSel.value = e.target.value;
    audio.unlock();
    playFoleySafe('ui_tick', { gain: 0.4 });
  });
  $('msBvhClipSelect')?.addEventListener('change', (e) => {
    const sel = $('bvhClipSelect');
    if (sel) sel.value = e.target.value;
    audio.unlock();
    playFoleySafe('ui_tick', { gain: 0.4 });
  });
  $('btnExportBvh')?.addEventListener('click', () => {
    audio.unlock();
    exportHeroBvhFile($('bvhClipSelect')?.value || 'victory_flourish');
  });
  $('msBtnExportBvh')?.addEventListener('click', () => {
    audio.unlock();
    exportHeroBvhFile($('msBvhClipSelect')?.value || $('bvhClipSelect')?.value || 'victory_flourish');
  });
  $('btnMobileMenu')?.addEventListener('click', () => { audio.unlock(); playFoleySafe('ui_tick', { gain: 0.45 }); setMobileMenu(); });
  $('btnCloseMobileMenu')?.addEventListener('click', () => setMobileMenu(false));
  $('mobileMenuBackdrop')?.addEventListener('click', () => setMobileMenu(false));
  $('msBtnParty')?.addEventListener('click', () => { setMobileMenu(false); if (questMenuOpen) toggleQuestMenu(false); if (shopMenuOpen) toggleShopMenu(false); togglePartyMenu(true); });
  $('msBtnShop')?.addEventListener('click', () => { setMobileMenu(false); if (partyMenuOpen) togglePartyMenu(false); if (questMenuOpen) toggleQuestMenu(false); toggleShopMenu(true); });
  $('msBtnQuests')?.addEventListener('click', () => { setMobileMenu(false); if (partyMenuOpen) togglePartyMenu(false); if (shopMenuOpen) toggleShopMenu(false); toggleQuestMenu(true); });
  $('msBtnCamp')?.addEventListener('click', () => { setMobileMenu(false); openCampfire(); });
  $('msBtnWorld')?.addEventListener('click', () => { setMobileMenu(false); boardOrToggleSkyMap(); });
  $('msBtnQuality')?.addEventListener('click', () => $('btnQuality')?.click());
  $('msBtnCamera')?.addEventListener('click', () => $('btnCamMode')?.click());
  $('msBtnVoice')?.addEventListener('click', toggleVoice);
  $('msBtnAudio')?.addEventListener('click', toggleAudio);
  $('msBtnInfo')?.addEventListener('click', () => { setMobileMenu(false); $('btnInfo')?.click(); });
  $('msEraRow')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-era]');
    if (!btn) return;
    setMobileMenu(false);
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
  $('btnSky')?.addEventListener('click', boardOrToggleSkyMap);
  $('btnQuests')?.addEventListener('click', () => {
    if (partyMenuOpen) togglePartyMenu(false);
    if (shopMenuOpen) toggleShopMenu(false);
    toggleQuestMenu();
  });
  $('btnCamp')?.addEventListener('click', () => openCampfire());
  $('btnShop')?.addEventListener('click', () => {
    if (partyMenuOpen) togglePartyMenu(false);
    if (questMenuOpen) toggleQuestMenu(false);
    toggleShopMenu();
  });
  $('btnCloseShop')?.addEventListener('click', () => toggleShopMenu(false));
  $('btnCloseQuest')?.addEventListener('click', () => toggleQuestMenu(false));
  $('btnChallengeOmega')?.addEventListener('click', () => launchSuperboss());
  $('btnBoardAirship')?.addEventListener('click', () => boardOrToggleSkyMap());
  $('btnNewGamePlus')?.addEventListener('click', () => startNgPlus());
  $('parryOverlay')?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    fireParry();
  });
  $('skyPrompt')?.addEventListener('click', () => { audio.unlock(); handleInteract(); });
  $('btnWorldLand')?.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.unlock();
    if (typeof sim.toggleWorldLanding === 'function') {
      const res = sim.toggleWorldLanding();
      safeSfx(res?.ok ? 'era' : 'cancel');
      if (res?.ok) showToast(res.mode === 'foot' ? 'Landed — Exploring World Map On Foot!' : 'Boarded Epoch-Invincible!');
      else if (res?.reason === 'INVALID_TERRAIN') showToast('Fly over flat green land to land!');
      renderUI();
    }
  });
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
    setSettingsOpen(false);
    $('telemetryDrawer').classList.toggle('open');
    $('btnInfo').classList.toggle('active', $('telemetryDrawer').classList.contains('open'));
  });
  $('btnParty').addEventListener('click', () => {
    if (questMenuOpen) toggleQuestMenu(false);
    if (shopMenuOpen) toggleShopMenu(false);
    togglePartyMenu();
  });
  $('btnCloseParty').addEventListener('click', () => togglePartyMenu(false));
  $('btnInteract').addEventListener('click', () => { audio.unlock(); handleInteract(); });
  $('btnFieldSlash')?.addEventListener('click', () => { runFieldSlash(); });
  $('btnSkipIntro')?.addEventListener('click', () => { skipOpeningBreach(); });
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

  function runFieldSlash() {
    if (sim.state.mode !== 'explore' || sim.state.openingAssault?.active) return;
    audio.unlock();
    if (typeof sim.fieldSlash !== 'function') return;
    const res = sim.fieldSlash();
    if (res.enemyAmbush) {
      triggerBattleFx();
      safeSfx('gunblade');
      showToast('PREEMPTIVE AMBUSH! (-14% Enemy HP)');
      syncMusic();
      renderUI();
      return;
    }
    if (res.hit) {
      const z = sim.state.zoneId ? ZONES[sim.state.zoneId] : null;
      const occ = isSoundOccluded(res.x ?? sim.state.playerX, res.z ?? sim.state.playerZ, sim.state.playerX, sim.state.playerZ, z?.obstacles || []);
      audio.playSpatialSfx?.('break', { x: res.x ?? sim.state.playerX, y: 1.0, z: res.z ?? sim.state.playerZ, occluded: occ });
      navCacheKey = ''; // Force dynamic NavMesh rebuild!
      if (res.collapsed > 0) showToast(`Structure collapsed! (+${res.gil} G)`);
    } else {
      safeSfx('slash');
    }
  }

  function launchOpeningBreach() {
    audio.unlock(); safeSfx('era'); safeSfx('gunblade');
    victoryAudioPlayed = false;
    prevPartsBroken = 0; prevSummonActive = false; prevPreemptiveShown = false; moveTarget = null;
    resetBattleHudSigs();
    stopReplayIfActive();
    if (typeof sim.startOpeningAssault === 'function') {
      sim.startOpeningAssault();
    } else {
      sim.startNewChronicle();
    }
    $('titleOverlay').classList.add('hidden');
    setMusicModeSafe('battle');
    emitPortal('play', { score: 100 });
    renderUI();
  }

  function skipOpeningBreach() {
    if (!sim.state.openingAssault?.active) return;
    audio.unlock();
    if (typeof sim.skipOpeningAssault === 'function') sim.skipOpeningAssault();
    triggerBattleFx();
    syncMusic();
    renderUI();
  }

  $('btnNewGame').addEventListener('click', () => { launchOpeningBreach(); });

  $('btnWorldMapQuick')?.addEventListener('click', () => {
    audio.unlock(); safeSfx('era');
    victoryAudioPlayed = false;
    prevPartsBroken = 0; prevSummonActive = false; prevPreemptiveShown = false; moveTarget = null;
    resetBattleHudSigs();
    stopReplayIfActive();
    sim.startNewChronicle();
    sim.state.activeCutscene = null;
    sim.state.pendingAte = null;
    sim.enterSkyMap('zeal_plaza');
    $('titleOverlay').classList.add('hidden');
    syncMusic();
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

  // Shop / Forge tabs & modal
  $('shopTabs')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-stab]');
    if (!btn) return;
    playFoleySafe('ui_tick', { gain: 0.45 });
    shopTab = btn.dataset.stab;
    renderShopModal();
  });

  function openCampfire() {
    if (sim.state.mode !== 'explore') return;
    audio.unlock();
    moveTarget = null;
    if (partyMenuOpen) togglePartyMenu(false);
    if (questMenuOpen) toggleQuestMenu(false);
    if (shopMenuOpen) toggleShopMenu(false);
    if (typeof sim.restAtCamp !== 'function') {
      showToast('Campfire unavailable');
      return;
    }
    const res = sim.restAtCamp();
    safeSfx('campfire');
    if (res?.ok !== false) {
      showToast('Rested by the fireside — HP & MP restored!');
    }
    syncMusic();
    renderUI();
  }

  function launchSuperboss() {
    audio.unlock();
    if (typeof sim.startSuperboss !== 'function') {
      showToast('Omega Sentinel EX unavailable');
      return;
    }
    victoryAudioPlayed = false;
    prevPartsBroken = 0; prevSummonActive = false; prevPreemptiveShown = false; moveTarget = null;
    itemDrawerOpen = false;
    if (questMenuOpen) toggleQuestMenu(false);
    if (partyMenuOpen) togglePartyMenu(false);
    if (shopMenuOpen) toggleShopMenu(false);
    $('titleOverlay')?.classList.add('hidden');
    $('victoryOverlay')?.classList.add('hidden');
    $('defeatOverlay')?.classList.add('hidden');
    resetBattleHudSigs();
    stopReplayIfActive();
    const res = sim.startSuperboss();
    if (res?.ok === false) {
      showToast(res.reason || 'Cannot challenge Omega Sentinel EX');
      return;
    }
    safeSfx('era');
    showToast('SUPERBOSS: OMEGA SENTINEL EX!');
    syncMusic();
    renderUI();
  }

  function startNgPlus() {
    audio.unlock();
    if (typeof sim.startNewGamePlus !== 'function') {
      showToast('New Game+ unavailable');
      return;
    }
    victoryAudioPlayed = false;
    prevPartsBroken = 0; prevSummonActive = false; prevPreemptiveShown = false; moveTarget = null;
    itemDrawerOpen = false;
    lastEndingSig = '';
    lastTopHudSig = '';
    resetBattleHudSigs();
    stopReplayIfActive();
    $('victoryOverlay')?.classList.add('hidden');
    $('defeatOverlay')?.classList.add('hidden');
    $('titleOverlay')?.classList.add('hidden');
    const res = sim.startNewGamePlus();
    safeSfx('era');
    const cycle = res?.newGamePlusCount ?? sim.state.newGamePlusCount ?? 1;
    showToast(`New Game+ Cycle ${cycle} — Gear, Materia & Bestiary carried over!`, 3200);
    syncMusic();
    renderUI();
  }

  function fireParry() {
    const pw = getActiveParryWindow(sim.state);
    if (!pw) return;
    if (typeof sim.triggerParryInput !== 'function') return;
    const res = sim.triggerParryInput();
    safeSfx(res?.hit ? 'parry' : 'cancel');
    if (res?.perfect) showToast('⚡ PERFECT PARRY! −80% DMG · +LB!', 1800);
    else if (res?.hit) showToast('⚡ PARRY! −50% DMG!', 1500);
    else showToast('Parry mistimed!', 1100);
    renderUI();
  }

  function toggleShopMenu(force) {
    shopMenuOpen = typeof force === 'boolean' ? force : !shopMenuOpen;
    $('shopOverlay')?.classList.toggle('hidden', !shopMenuOpen);
    safeSfx(shopMenuOpen ? 'confirm' : 'cancel');
    if (shopMenuOpen) { moveTarget = null; renderShopModal(); }
  }

  function renderShopModal() {
    if (!shopMenuOpen) return;
    document.querySelectorAll('#shopTabs button').forEach((b) => b.classList.toggle('active', b.dataset.stab === shopTab));
    const st = sim.state;
    const gil = Math.max(0, Number(st.gil ?? 0));
    const gilEl = $('shopGilBadge');
    if (gilEl) gilEl.textContent = `${gil.toLocaleString()} GIL`;
    const body = $('shopBody');
    if (!body) return;

    const ownedEq = getOwnedEquipSet(st);
    const shopData = typeof sim.getShopData === 'function' ? sim.getShopData() : null;

    if (shopTab === 'shop') {
      const itemsList = Array.isArray(shopData?.items) && shopData.items.length > 0
        ? shopData.items
        : Object.values(ITEMS_CATALOG || {});
      const equipList = Array.isArray(shopData?.equipment) && shopData.equipment.length > 0
        ? shopData.equipment
        : Object.values(EQUIPMENT_CATALOG || {}).filter((e) => Number(e.price || 0) > 0);
      const canBuy = typeof sim.buyItem === 'function';

      const renderShopCard = (entry, isEquip) => {
        const price = Math.max(0, Number(entry.price || 0));
        const qty = isEquip ? (ownedEq.has(entry.id) ? 1 : 0) : getInventoryCount(st, entry.id);
        const alreadyOwned = isEquip && ownedEq.has(entry.id);
        const afford = gil >= price;
        const cat = isEquip ? (entry.slot || 'gear') : 'item';
        const statTxt = isEquip ? formatStatBonus(entry.stats) : '';
        const btnLabel = alreadyOwned ? 'OWNED' : (canBuy ? 'BUY' : 'LOCKED');
        return `<div class="shop-card ${alreadyOwned ? 'owned' : ''}">
          <div class="shop-card-head">
            <span class="shop-card-name">${escapeHtml(entry.name || entry.id)}</span>
            <span class="shop-cat-tag ${escapeHtml(cat)}">${escapeHtml(cat)}${entry.heroId ? ` · ${escapeHtml(entry.heroId.toUpperCase())}` : ''}</span>
          </div>
          ${statTxt ? `<div class="shop-card-stats">${escapeHtml(statTxt)}</div>` : ''}
          <div class="shop-card-desc">${escapeHtml(entry.desc || '')}</div>
          <div class="shop-card-foot">
            <div><span class="shop-price">${price.toLocaleString()} G</span>${qty > 0 ? `<span class="shop-owned">${isEquip ? 'Owned' : `×${qty}`}</span>` : ''}</div>
            <button class="hud-pill sm" data-buy="${escapeHtml(entry.id)}" ${!canBuy || alreadyOwned || !afford ? 'disabled' : ''}>${btnLabel}</button>
          </div>
        </div>`;
      };

      body.innerHTML = `
        <div class="ff-section-title">MOG-IX Traveling Emporium — Consumables</div>
        <div class="shop-grid">${itemsList.map((it) => renderShopCard(it, false)).join('')}</div>
        <div class="ff-section-title" style="margin-top:12px">Weapons, Armor &amp; Relics</div>
        <div class="shop-grid">${equipList.map((eq) => renderShopCard(eq, true)).join('')}</div>`;
      body.querySelectorAll('[data-buy]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.buy;
          if (typeof sim.buyItem !== 'function') return;
          const res = sim.buyItem(id);
          if (res?.ok !== false) {
            safeSfx('buy');
            const label = ITEMS_CATALOG?.[id]?.name || EQUIPMENT_CATALOG?.[id]?.name || id;
            showToast(`Purchased ${label}!`, 1600);
            lastTopHudSig = '';
          } else {
            safeSfx('cancel');
            showToast(res?.reason || 'Cannot buy item', 1600);
          }
          renderShopModal();
          renderUI();
        });
      });
    } else if (shopTab === 'forge') {
      const recipes = Array.isArray(shopData?.recipes) && shopData.recipes.length > 0
        ? shopData.recipes
        : Object.values(FORGE_RECIPES || {});
      const matKeys = new Set(Object.keys(st.materials || {}));
      recipes.forEach((r) => {
        const mats = r.materials || {};
        Object.keys(mats).forEach((m) => matKeys.add(m));
      });
      const canForge = typeof sim.forgeRecipe === 'function';

      body.innerHTML = `
        <div class="ff-section-title">Melchior-Cid's Forge — Craft Ultimate Relics</div>
        <div class="forge-mat-bar">
          ${Array.from(matKeys).map((mk) => `<span class="stock-pill">${escapeHtml(formatMaterialName(mk))} <b>${getMaterialCount(st, mk)}</b></span>`).join('') || '<span class="mini-note">Defeat enemies to gather rare forge materials.</span>'}
        </div>
        <div class="shop-grid">
          ${recipes.map((r) => {
            const outId = r.resultId || r.outputId || r.itemId || r.id;
            const outGear = EQUIPMENT_CATALOG?.[outId] || ITEMS_CATALOG?.[outId];
            const costGil = Math.max(0, Number(r.gilCost ?? r.gil ?? r.price ?? 0));
            const mats = r.materials || {};
            const matEntries = Object.entries(mats);
            const hasGil = gil >= costGil;
            const hasAllMats = matEntries.every(([mk, need]) => getMaterialCount(st, mk) >= Number(need || 0));
            const alreadyForged = Boolean(outGear && EQUIPMENT_CATALOG?.[outId] && ownedEq.has(outId));
            const statTxt = outGear?.stats ? formatStatBonus(outGear.stats) : '';
            const btnLabel = alreadyForged ? 'FORGED' : (canForge ? 'FORGE' : 'LOCKED');
            return `<div class="shop-card ${alreadyForged ? 'owned' : ''}">
              <div class="shop-card-head">
                <span class="shop-card-name">${escapeHtml(r.name || outGear?.name || r.id)}</span>
                <span class="shop-cat-tag weapon">${escapeHtml(outGear?.slot || 'forge')}</span>
              </div>
              ${statTxt ? `<div class="shop-card-stats">${escapeHtml(statTxt)}</div>` : ''}
              <div class="shop-card-desc">${escapeHtml(r.desc || outGear?.desc || '')}</div>
              <div class="forge-reqs">
                <span class="forge-req ${hasGil ? 'ok' : 'miss'}">${costGil.toLocaleString()} G</span>
                ${matEntries.map(([mk, need]) => {
                  const have = getMaterialCount(st, mk);
                  const ok = have >= Number(need || 0);
                  return `<span class="forge-req ${ok ? 'ok' : 'miss'}">${escapeHtml(formatMaterialName(mk))} ${have}/${need}</span>`;
                }).join('')}
              </div>
              <div class="shop-card-foot">
                <span class="mini-note" style="margin:0">${outGear?.passive ? `Passive: ${escapeHtml(outGear.passive)}` : ''}</span>
                <button class="hud-pill sm" data-forge="${escapeHtml(r.id)}" ${!canForge || alreadyForged || !hasGil || !hasAllMats ? 'disabled' : ''}>${btnLabel}</button>
              </div>
            </div>`;
          }).join('')}
        </div>`;
      body.querySelectorAll('[data-forge]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const rid = btn.dataset.forge;
          if (typeof sim.forgeRecipe !== 'function') return;
          const res = sim.forgeRecipe(rid);
          if (res?.ok !== false) {
            safeSfx('forge');
            showToast(`Forged ${res?.name || FORGE_RECIPES?.[rid]?.name || rid}!`, 2200);
            lastTopHudSig = '';
          } else {
            safeSfx('cancel');
            showToast(res?.reason || 'Insufficient Gil or materials', 1800);
          }
          renderShopModal();
          renderUI();
        });
      });
    } else if (shopTab === 'equip') {
      const heroes = st.heroes || [];
      const hero = sim.getHeroById(selectedHeroId) || heroes[0];
      const hs = hero ? sim.computeHeroStats(hero) : { maxHp: 0, maxMp: 0, str: 0, mag: 0, vit: 0, spd: 0 };
      const eqSlots = st.heroEquipment?.[hero?.id] || {};
      const canEquip = typeof sim.equipGear === 'function';
      const slots = ['weapon', 'armor', 'accessory'];

      body.innerHTML = `
        <div class="hero-strip">${heroes.map((h) => {
          const hst = sim.computeHeroStats(h);
          return `<button class="hero-chip ${h.id === hero?.id ? 'selected' : ''}" data-ehid="${h.id}">
            <div class="hc-port">${heroPortraitSvg(h.id, h.accent)}</div>
            <div class="hc-meta">
              <div class="hc-name">${escapeHtml(h.name)}</div>
              <div class="hc-stats">HP ${hst.maxHp} · STR ${hst.str} · MAG ${hst.mag}</div>
            </div>
          </button>`;
        }).join('')}</div>
        <div class="equip-stat-bar">
          <span>${escapeHtml(hero?.name || '')}</span>
          <span>MAX HP <b>${hs.maxHp}</b></span>
          <span>MAX MP <b>${hs.maxMp}</b></span>
          <span>STR <b>${hs.str}</b></span>
          <span>MAG <b>${hs.mag}</b></span>
          <span>VIT <b>${hs.vit}</b></span>
          <span>SPD <b>${hs.spd}</b></span>
        </div>
        <div class="equip-grid">
          ${slots.map((slot) => {
            const curId = eqSlots[slot] || '';
            const curGear = curId ? EQUIPMENT_CATALOG?.[curId] : null;
            const options = Object.values(EQUIPMENT_CATALOG || {}).filter((g) => {
              if (g.slot !== slot) return false;
              if (g.heroId && g.heroId !== hero?.id) return false;
              return ownedEq.has(g.id) || g.id === curId;
            });
            return `<div class="equip-slot-card">
              <div class="equip-slot-label">${slot}</div>
              <select class="ff-select" data-eqslot="${slot}" ${!canEquip ? 'disabled' : ''}>
                <option value="">— Unequipped —</option>
                ${options.map((g) => `<option value="${escapeHtml(g.id)}" ${g.id === curId ? 'selected' : ''}>${escapeHtml(g.name)} (${escapeHtml(formatStatBonus(g.stats) || 'Special')})</option>`).join('')}
              </select>
              <div class="shop-card-stats">${curGear ? escapeHtml(formatStatBonus(curGear.stats) || 'Special effect') : 'No bonus equipped'}</div>
              ${curGear?.passive ? `<div class="equip-passive">✦ ${escapeHtml(curGear.passive)}</div>` : ''}
              <div class="shop-card-desc">${curGear ? escapeHtml(curGear.desc || '') : 'Acquire gear in MOG Shop or Melchior’s Forge.'}</div>
            </div>`;
          }).join('')}
        </div>`;
      body.querySelectorAll('[data-ehid]').forEach((el) => {
        el.addEventListener('click', () => {
          selectedHeroId = el.dataset.ehid;
          safeSfx('cursor');
          renderShopModal();
        });
      });
      body.querySelectorAll('[data-eqslot]').forEach((sel) => {
        sel.addEventListener('change', () => {
          if (typeof sim.equipGear !== 'function') return;
          const res = sim.equipGear(hero.id, sel.dataset.eqslot, sel.value || null);
          if (res?.ok !== false) {
            safeSfx('confirm');
            lastPartySig = '';
          } else {
            safeSfx('cancel');
            showToast(res?.reason || 'Cannot equip item', 1500);
          }
          renderShopModal();
        });
      });
    }
  }

  // Quest Journal tabs & modal
  $('questTabs')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-qtab]');
    if (!btn) return;
    playFoleySafe('ui_tick', { gain: 0.45 });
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
        </div>
        <div class="ch-hero-card" style="margin-top:10px;border-color:rgba(244,63,94,0.68);background:linear-gradient(155deg,rgba(136,19,55,0.34),rgba(15,23,42,0.88))">
          <div class="ch-meta-row">
            <div>
              <div class="serif" style="font-size:15px;font-weight:800;color:#ffe4e6">Hidden Superboss — Omega Sentinel EX</div>
              <div style="font-size:11px;color:#fecdd3">14,000 HP · Breakable Core, Shield &amp; Cannon · Ultimate Forge drops</div>
            </div>
            <button id="btnQuestOmegaInner" class="btn-primary" style="padding:7px 13px;font-size:11px;background:linear-gradient(135deg,#fb7185,#e11d48);color:#fff;border-color:#ffe4e6">Challenge Omega Sentinel EX</button>
          </div>
        </div>`;
      body.querySelector('#btnQuestOmegaInner')?.addEventListener('click', () => launchSuperboss());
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
    } else if (questTab === 'bestiary') {
      const liveBestiary = (typeof sim.getBestiary === 'function' ? sim.getBestiary() : null) || st.bestiary || {};
      const entries = Object.values(BESTIARY_CATALOG || {});
      body.innerHTML = `
        <div class="ff-section-title">Bestiary — Scanned Weaknesses, Drops &amp; Battle Records</div>
        <div class="bestiary-grid">
          ${entries.map((entry) => {
            const rec = liveBestiary[entry.id] || st.bestiary?.[entry.id] || {};
            const seen = Number(rec.seen || 0);
            const defeated = Number(rec.defeated || 0);
            const scanned = Boolean(rec.scanned);
            const weakList = Array.isArray(entry.weak) ? entry.weak : (entry.weak ? [entry.weak] : []);
            const dropsList = Array.isArray(entry.drops) ? entry.drops : (entry.drops ? [entry.drops] : []);
            const showDetails = scanned || defeated > 0;
            return `<div class="bestiary-card ${scanned ? 'scanned' : ''} ${defeated > 0 ? 'defeated' : ''}">
              <div class="bestiary-top">
                <div class="bestiary-port"><img src="${resolveBestiaryPortrait(entry.id)}" alt="${escapeHtml(entry.name)}" decoding="async" /></div>
                <div class="bestiary-meta">
                  <div class="bestiary-name">${escapeHtml(entry.name || entry.id)}</div>
                  <div class="bestiary-sub">${escapeHtml(entry.era || '—')} · HP ${Number(entry.hp || 0).toLocaleString()}</div>
                  <div class="bestiary-sub" style="color:#cbd5e1">Seen: ${seen} · Defeated: ${defeated}</div>
                </div>
                <span class="bestiary-badge ${scanned ? 'ok' : ''}">${scanned ? 'SCANNED' : defeated > 0 ? 'SLAIN' : 'UNSEEN'}</span>
              </div>
              <div class="weak-row">
                <span>Weak:</span>
                ${showDetails
                  ? (weakList.length ? weakList.map((w) => `<span class="weak-chip">${escapeHtml(w)}</span>`).join('') : '<span style="color:#94a3b8">None</span>')
                  : '<span style="color:#64748b">Use SCAN in battle</span>'}
              </div>
              <div style="font-size:10px;color:#a7f3d0;font-weight:700">Drops: ${showDetails ? (dropsList.map((d) => escapeHtml(formatMaterialName(typeof d === 'string' ? d : d?.id || d?.name || ''))).join(', ') || 'None') : '???'}</div>
              <div class="bestiary-lore">${showDetails ? escapeHtml(entry.lore || '') : 'Analyze or defeat this foe to archive its memory.'}</div>
            </div>`;
          }).join('') || '<div class="mini-note">No bestiary entries cataloged.</div>'}
        </div>`;
    } else if (questTab === 'codex') {
      const codexRaw = storyData.WORLD_CODEX;
      const entries = Array.isArray(codexRaw)
        ? codexRaw
        : (codexRaw && typeof codexRaw === 'object' ? Object.values(codexRaw) : []);
      if (entries.length === 0) {
        body.innerHTML = '<div class="mini-note">World Codex entries are still being transcribed.</div>';
        return;
      }
      const safeIdx = Math.max(0, Math.min(entries.length - 1, selectedCodexIdx));
      const cur = entries[safeIdx];
      body.innerHTML = `
        <div class="ff-section-title">World Codex — Philosophy &amp; Memory of the Sevenfold Crystal</div>
        <div class="codex-layout">
          <div class="codex-list">
            ${entries.map((e, idx) => `<button class="codex-item ${idx === safeIdx ? 'active' : ''}" data-cidx="${idx}">
              <span>${escapeHtml(e.title || e.id || `Entry ${idx + 1}`)}</span>
              <small>${escapeHtml(e.category || e.subtitle || e.era || 'Archive')}</small>
            </button>`).join('')}
          </div>
          <div class="codex-reader">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <span class="ch-badge">${escapeHtml((cur.category || 'ARCHIVE').toUpperCase())}</span>
              ${cur.era ? `<span style="font-size:10px;color:#93c5fd;font-weight:700">${escapeHtml(cur.era)}</span>` : ''}
            </div>
            <div class="serif" style="font-size:20px;font-weight:800;color:#fef08a">${escapeHtml(cur.title || cur.id)}</div>
            ${cur.epigraph || cur.quote ? `<div class="codex-epigraph">“${escapeHtml(String(cur.epigraph || cur.quote).replace(/^[“"]+|[”"]+$/g, ''))}”</div>` : ''}
            <div class="codex-body">${escapeHtml(cur.body || cur.text || cur.content || cur.summary || '')}</div>
          </div>
        </div>`;
      body.querySelectorAll('[data-cidx]').forEach((b) => {
        b.addEventListener('click', () => {
          selectedCodexIdx = Number(b.dataset.cidx);
          safeSfx('cursor');
          renderQuestModal();
        });
      });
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
    playFoleySafe('ui_tick', { gain: 0.45 });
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

  function toggleItemDrawer(force) {
    itemDrawerOpen = typeof force === 'boolean' ? force : !itemDrawerOpen;
    const el = $('battleItemDrawer');
    if (el) el.classList.toggle('hidden', !itemDrawerOpen);
    lastCmdSig = '';
    lastItemDrawerSig = '';
    if (itemDrawerOpen) renderItemDrawer();
    else if (el) el.innerHTML = '';
  }

  function renderItemDrawer() {
    const el = $('battleItemDrawer');
    if (!el || !itemDrawerOpen) return;
    const st = sim.state;
    const b = st.battle;
    if (!b || st.mode !== 'battle') {
      itemDrawerOpen = false;
      el.classList.add('hidden');
      return;
    }
    const activeHeroes = st.activeIds.map((id) => sim.getHeroById(id)).filter(Boolean);
    const ownedItems = Object.values(ITEMS_CATALOG || {}).filter((it) => getInventoryCount(st, it.id) > 0);
    const activeTurnHeroId = b.turnActor?.side === 'hero' ? b.turnActor.id : activeHeroes[0]?.id;
    const sig = ownedItems.map((it) => `${it.id}:${getInventoryCount(st, it.id)}`).join(',') + '|' + activeHeroes.map((h) => `${h.id}:${h.hp}`).join(',');
    if (sig === lastItemDrawerSig) return;
    lastItemDrawerSig = sig;

    el.innerHTML = `
      <div class="bid-head">
        <span>BATTLE ITEMS — SELECT TARGET</span>
        <button id="btnCloseItemDrawer" class="hud-pill sm" style="height:22px;padding:0 7px">✕</button>
      </div>
      <div class="bid-list">
        ${ownedItems.length === 0
          ? '<div class="mini-note" style="margin:4px 0">No usable items in satchel.</div>'
          : ownedItems.map((it) => {
            const qty = getInventoryCount(st, it.id);
            const targets = activeHeroes.map((h) => {
              const ko = h.hp <= 0;
              return `<button class="bid-tbtn ${ko ? 'ko' : ''}" data-useitem="${escapeHtml(it.id)}" data-usetarget="${escapeHtml(h.id)}">${escapeHtml(h.name.split('-')[0])}${ko ? ' KO' : ''}</button>`;
            }).join('');
            return `<div class="bid-row">
              <div class="bid-info">
                <div class="bid-name">${escapeHtml(it.name)} <span class="bid-qty">×${qty}</span></div>
                <div class="bid-desc">${escapeHtml(it.desc || '')}</div>
              </div>
              <div class="bid-targets">${targets}</div>
            </div>`;
          }).join('')}
      </div>`;

    el.querySelector('#btnCloseItemDrawer')?.addEventListener('click', () => {
      safeSfx('cancel');
      toggleItemDrawer(false);
    });
    el.querySelectorAll('[data-useitem]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.unlock();
        const itemId = btn.dataset.useitem;
        const targetId = btn.dataset.usetarget || activeTurnHeroId;
        if (typeof sim.useItem !== 'function') return;
        const res = sim.useItem(itemId, targetId);
        if (res?.ok !== false) {
          safeSfx('item');
          const nm = ITEMS_CATALOG?.[itemId]?.name || itemId;
          const th = sim.getHeroById(targetId)?.name || targetId;
          showToast(`Used ${nm} on ${th}!`, 1700);
          toggleItemDrawer(false);
        } else {
          safeSfx('cancel');
          showToast(res?.reason || 'Cannot use item', 1400);
        }
        resetBattleHudSigs();
        renderUI();
      });
    });
  }

  function performScan() {
    const b = sim.state.battle;
    if (!b || typeof sim.scanEnemy !== 'function') return;
    const idx = b.selectedEnemyIdx ?? 0;
    const res = sim.scanEnemy(idx);
    safeSfx('magic');
    const en = b.enemies[idx] || b.enemies[0];
    const best = BESTIARY_CATALOG?.[en?.id] || BESTIARY_CATALOG?.[res?.id];
    const weak = res?.weak || best?.weak || en?.weak || [];
    const drops = res?.drops || best?.drops || [];
    const weakStr = Array.isArray(weak) && weak.length ? weak.join(', ').toUpperCase() : (typeof weak === 'string' && weak ? weak.toUpperCase() : 'None');
    const dropStr = Array.isArray(drops) && drops.length ? drops.map((d) => formatMaterialName(typeof d === 'string' ? d : d?.id || d?.name || '')).join(', ') : '';
    const lore = res?.lore || best?.lore || '';
    const msg = `SCAN ${en?.name || 'Enemy'}: Weak [${weakStr}]${dropStr ? ` · Drops: ${dropStr}` : ''}${lore ? ` — ${lore.slice(0, 72)}${lore.length > 72 ? '…' : ''}` : ''}`;
    showToast(msg, 4200);
    lastEnemySig = '';
    renderBattleHud();
  }

  function renderBattleHud() {
    const b = sim.state.battle;
    if (!b) return;

    if (b.preemptive && !prevPreemptiveShown) {
      prevPreemptiveShown = true;
      showToast('PREEMPTIVE STRIKE! +40% Limit & First Turn!', 2600);
    }

    renderCtbRibbon();

    // Detect fresh enemy Stagger / Break transition for crisp SFX
    for (let i = 0; i < b.enemies.length; i++) {
      const en = b.enemies[i];
      if (!en) continue;
      const key = `${en.id}:${i}`;
      const isStag = Boolean(en.staggered);
      if (isStag && !prevStaggeredMap.has(key)) {
        prevStaggeredMap.add(key);
        safeSfx('stagger');
      } else if (!isStag && prevStaggeredMap.has(key)) {
        prevStaggeredMap.delete(key);
      }
    }

    // Boss / Enemy Status, Stagger Gauge, Scanned Weaknesses & Breakable Parts (signature-gated)
    const mainEnemy = b.enemies[b.selectedEnemyIdx] || b.enemies[0];
    if (mainEnemy) {
      const staggerVal = Math.max(0, Math.min(100, Math.round(Number(mainEnemy.stagger || 0))));
      const isStaggered = Boolean(mainEnemy.staggered);
      const enStatusSig = buildStatusSig(mainEnemy);
      const scanned = Boolean(sim.state.bestiary?.[mainEnemy.id]?.scanned);
      let enemySig = `${b.selectedEnemyIdx}|${b.selectedPartIdx}|${b.preemptive ? 1 : 0}|${mainEnemy.name}:${mainEnemy.hp}/${mainEnemy.maxHp}|st:${staggerVal}:${isStaggered ? 1 : 0}|s:${enStatusSig}|sc:${scanned ? 1 : 0}|`;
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
        const stPct = isStaggered ? 100 : staggerVal;
        const staggerHtml = `<div class="stagger-wrap">
          <div class="stagger-head ${isStaggered ? 'broken' : ''}">
            <span>${isStaggered ? 'BREAK! 1.8×' : `STAGGER ${staggerVal}%`}</span>
            <span>${isStaggered ? `${Math.max(1, Number(mainEnemy.staggerTurns || 1))} TURN` : '100% BREAK'}</span>
          </div>
          <div class="stagger-track"><div class="stagger-fill ${isStaggered ? 'broken' : ''}" style="width:${stPct}%"></div></div>
        </div>`;
        const statusHtml = renderStatusChipsHtml(mainEnemy);
        let weakHtml = '';
        if (scanned) {
          const bDef = BESTIARY_CATALOG?.[mainEnemy.id];
          const weakArr = Array.isArray(bDef?.weak) ? bDef.weak : (Array.isArray(mainEnemy.weak) ? mainEnemy.weak : []);
          if (weakArr.length > 0) {
            weakHtml = `<div class="weak-row"><span>WEAK:</span>${weakArr.map((w) => `<span class="weak-chip">${escapeHtml(w)}</span>`).join('')}</div>`;
          }
        }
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
          ${staggerHtml}${statusHtml}${weakHtml}${enemyTabs}${partsHtml}`;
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

    // 3-Hero Party Deck (signature-gated incl. status chips so portraits never flicker!)
    const activeTurnId = b.turnActor?.side === 'hero' ? b.turnActor.id : null;
    let partySig = `${activeTurnId || ''}|`;
    const partySnapshots = [];
    for (let i = 0; i < sim.state.activeIds.length; i++) {
      const id = sim.state.activeIds[i];
      const h = sim.getHeroById(id);
      const st = sim.computeHeroStats(h);
      partySig += `${id}:${h.hp}/${st.maxHp}:${h.mp}/${st.maxMp}:${h.limit}:${h.hasted ? 1 : 0}:${buildStatusSig(h)}|`;
      partySnapshots.push({ h, st });
    }
    if (partySig !== lastPartySig) {
      lastPartySig = partySig;
      $('partyDeck').innerHTML = partySnapshots.map(({ h, st }) => {
        const hpPct = Math.max(0, Math.round((h.hp / st.maxHp) * 100));
        const mpPct = Math.max(0, Math.round((h.mp / st.maxMp) * 100));
        const isTurn = h.id === activeTurnId;
        const statusChips = renderStatusChipsHtml(h);
        return `<div class="hero-card ${isTurn ? 'turn' : ''} ${h.hp <= 0 ? 'ko' : ''}">
          <div class="hc-top">
            <div class="hc-mini-port">${heroPortraitSvg(h.id, h.accent)}</div>
            <div class="hc-info">
              <div class="hc-title-row"><span>${h.name}</span><span class="badge-rank">${h.hasted ? 'HASTE' : ''}</span></div>
              <div class="stat-line">HP <b>${h.hp}</b><div class="bar-s"><div class="fill-hp" style="width:${hpPct}%"></div></div></div>
              <div class="stat-line">MP <b>${h.mp}</b><div class="bar-s"><div class="fill-mp" style="width:${mpPct}%"></div></div></div>
              <div class="stat-line">LB <b>${h.limit}%</b><div class="bar-s"><div class="fill-lb ${h.limit >= 100 ? 'full' : ''}" style="width:${h.limit}%"></div></div></div>
              ${statusChips}
            </div>
          </div>
        </div>`;
      }).join('');
    }

    // Refresh item drawer if open
    if (itemDrawerOpen) renderItemDrawer();

    // Command Deck — guard rebuild with signature so hover state & clicks never flicker!
    const cmd = $('commandDeck');
    const hero = activeTurnId ? sim.getHeroById(activeTurnId) : null;
    const totalItems = Object.keys(ITEMS_CATALOG || {}).reduce((acc, id) => acc + getInventoryCount(sim.state, id), 0);
    const hasParry = Boolean(getActiveParryWindow(sim.state));
    const cmdSig = JSON.stringify({
      activeTurnId,
      trig: Boolean(b.triggerWindow),
      parry: hasParry,
      mp: hero?.mp,
      limit: hero?.limit,
      mat: hero?.materia,
      act: sim.state.activeIds,
      res: sim.state.reserveId,
      selE: b.selectedEnemyIdx,
      items: totalItems,
      drawer: itemDrawerOpen,
    });
    if (cmdSig === lastCmdSig) return;
    lastCmdSig = cmdSig;

    if (!activeTurnId || b.triggerWindow || hasParry) {
      if (itemDrawerOpen) toggleItemDrawer(false);
      const waitTxt = hasParry
        ? '⚡ INCOMING — PARRY [SPACE / R]!'
        : b.triggerWindow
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
    const canUseItems = typeof sim.useItem === 'function';
    const canScan = typeof sim.scanEnemy === 'function';

    const skillBtns = hero.skills.map((sk, idx) => {
      const disabled = (sk.mp > hero.mp) || (sk.limitCost && hero.limit < sk.limitCost);
      const cls = sk.limitCost ? 'cmd-btn limit' : 'cmd-btn';
      const kBadge = idx < 6 ? `<span class="cmd-key">${idx + 1}</span>` : '';
      return `<button class="${cls}" ${disabled ? 'disabled' : ''} data-act="skill" data-sk="${sk.id}" data-kind="${sk.kind || ''}" data-ct="${sk.ctCost || 1}" data-delay="${sk.delayAmt || 0}" title="${sk.desc}">${kBadge}${sk.name}${sk.mp ? ` <small>${sk.mp}</small>` : sk.limitCost ? ' <small>LB</small>' : ''}</button>`;
    }).join('');

    cmd.innerHTML = `
      <div class="cmd-head"><span><span class="gloved-hand">☞</span> ${hero.name.toUpperCase()} — COMMAND</span>${b.preemptive ? '<span class="preemp-badge">FIRST STRIKE</span>' : ''}</div>
      <div class="cmd-grid">
        ${skillBtns}
        <button class="cmd-btn magic" ${hero.mp < (mat0?.mp || 10) ? 'disabled' : ''} data-act="materia" data-haste="${mat0?.haste ? '1' : '0'}" data-ct="${mat1?.id === 'swift_cast' ? 0.7 : 1.0}" title="${mat0?.desc}">
          <span class="cmd-key">5</span>${mat0?.spell || 'Magic'} <small>${mat1?.name === 'All' ? 'ALL' : mat0?.mp}</small>
        </button>
        <button class="cmd-btn item ${itemDrawerOpen ? 'open' : ''}" ${!canUseItems ? 'disabled' : ''} data-act="items" data-ct="0.65" title="Use healing, MP, cure, or buff items"><span class="cmd-key">6</span>ITEMS <small>${totalItems}</small></button>
        <button class="cmd-btn scan" ${!canScan ? 'disabled' : ''} data-act="scan" data-ct="0.4" title="Analyze enemy weaknesses, drops & lore">SCAN</button>
        <button class="cmd-btn draw" data-act="draw" data-ct="0.85">Draw Stock</button>
        ${dualTech ? `<button class="cmd-btn tech" data-act="dual" data-tech="${dualTech.id}" data-delay="${dualTech.delayAmt || 0}" data-ct="1.0" title="${dualTech.desc}">Dual: ${dualTech.name.replace(/\s+Slash$/i, '')}</button>` : ''}
        ${tripleTech ? `<button class="cmd-btn triple" data-act="triple" data-tech="${tripleTech.id}" data-ct="1.15" title="${tripleTech.desc}">Triple: Sevenfold</button>` : ''}
        <button class="cmd-btn swap" data-act="swap" data-ct="0.1">⇄ ${sim.getHeroById(sim.state.reserveId).name}</button>
      </div>`;

    cmd.querySelectorAll('button[data-act]').forEach((btn) => {
      btn.addEventListener('mouseenter', () => {
        const act = btn.dataset.act;
        if (act === 'items' || act === 'scan') {
          ctbPreview = { actorId: hero.id, ctCost: Number(btn.dataset.ct || 0.5) };
          renderCtbRibbon();
          return;
        }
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
        if (act === 'items') {
          safeSfx('cursor');
          toggleItemDrawer();
          return;
        }
        if (act === 'scan') {
          toggleItemDrawer(false);
          performScan();
          return;
        }
        toggleItemDrawer(false);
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
  const elParryOverlay = $('parryOverlay');
  const elParryRing = $('parryRing');
  const elTdVaektor = $('tdVaektor');
  const elTdWorker = $('tdWorker');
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
  const elTdRigMs = $('tdRigMs');
  const elTdNgPlus = $('tdNgPlus');
  const elImpactVignette = $('impactVignette');
  const elStackChronoXl = $('stackChronoXl');
  const elStackPhysicsXl = $('stackPhysicsXl');
  const elStackCraftXl = $('stackCraftXl');
  const elSpChronoXl = $('spChronoXl');
  const elSpPhysicsXl = $('spPhysicsXl');
  const elSpCraftXl = $('spCraftXl');
  const elTdMotionScore = $('tdMotionScore');
  const elTdSurfaceLight = $('tdSurfaceLight');
  const elTdMusicSpring = $('tdMusicSpring');
  const elTdColorGrade = $('tdColorGrade');
  const elTdAtmosMood = $('tdAtmosMood');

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
    if ((st.mode !== 'explore' && st.mode !== 'sky_map') || partyMenuOpen || questMenuOpen || shopMenuOpen) {
      hideAllDiegetic();
      return;
    }
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    diegeticStamp++;
    diegeticActiveCount = 0;

    if (st.mode === 'sky_map') {
      const shipX = st.shipX ?? st.airship?.x ?? st.skyShip?.x ?? st.playerX ?? 0;
      const shipZ = st.shipZ ?? st.airship?.z ?? st.skyShip?.z ?? st.playerZ ?? 0;
      const shipState = { playerX: shipX, playerZ: shipZ };
      for (let i = 0; i < SKY_ISLANDS.length; i++) {
        const isl = SKY_ISLANDS[i];
        updateDiegeticNode(`sky_isl:${isl.id}`, isl.x, 8.2, isl.z, `${isl.name} · ${isl.year}`, '⚓', 'sky-island', isl.radius + 6.5, w, h, shipState);
      }
      const found = getFoundDiscoveriesSet(st);
      for (let i = 0; i < SKY_DISCOVERIES.length; i++) {
        const d = SKY_DISCOVERIES[i];
        const isFound = found.has(d.id);
        const dist = Math.hypot(shipX - d.x, shipZ - d.z);
        if (isFound || dist < 68) {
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
        const eRt = st.enemyRuntime;
        const exPos = eRt ? [eRt.x, eRt.z] : (zone.enemyPos || ERAS[st.eraId]?.encounterPos || [3.6, -2.2]);
        updateDiegeticNode('enemy', exPos[0], 2.85, exPos[1], enc?.name || zone.enemyActor || 'Enemy', '⚔', 'enemy', 4.6, w, h, st);
      }
      if (Array.isArray(zone.chests)) {
        for (let i = 0; i < zone.chests.length; i++) {
          const ch = zone.chests[i];
          if (!st.openedChests.has(ch.id)) {
            updateDiegeticNode(`chest:${ch.id}`, ch.x, 1.45, ch.z, ch.label, '◆', 'chest', 3.4, w, h, st);
          }
        }
      }
      if (Array.isArray(zone.drawPoints)) {
        for (let i = 0; i < zone.drawPoints.length; i++) {
          const dp = zone.drawPoints[i];
          if (!st.drainedPoints.has(dp.id)) {
            const spName = JUNCTION_SPELLS[dp.spell]?.name || dp.spell;
            updateDiegeticNode(`draw:${dp.id}`, dp.x, 1.8, dp.z, dp.label || `Draw: ${spName}`, '◈', 'draw', 3.4, w, h, st);
          }
        }
      }
      if (Array.isArray(zone.landmarks)) {
        for (let i = 0; i < zone.landmarks.length; i++) {
          const lm = zone.landmarks[i];
          if (Math.hypot(st.playerX - lm.x, st.playerZ - lm.z) < 8.5) {
            updateDiegeticNode(`lm:${lm.id}`, lm.x, 2.15, lm.z, lm.label, '✦', 'draw', 3.2, w, h, st);
          }
        }
      }
      if (Array.isArray(zone.npcs)) {
        for (let i = 0; i < zone.npcs.length; i++) {
          const npc = zone.npcs[i];
          const rt = st.npcRuntime?.[npc.id];
          updateDiegeticNode(`npc:${npc.id || i}`, rt ? rt.x : npc.x, 2.35, rt ? rt.z : npc.z, npc.name, '●', 'npc', 3.4, w, h, st);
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
    if (!active) {
      lastSkyHudSig = '';
      lastSkyPromptText = '';
      return;
    }

    const yaw = st.shipYaw ?? st.airship?.yaw ?? st.skyShip?.yaw ?? st.playerYaw ?? 0;
    const spd = Math.round((st.shipSpeed ?? st.airship?.speed ?? st.skyShip?.speed ?? 0) * 6);
    const near = findNearestSkyIsland(st);
    const found = getFoundDiscoveriesSet(st);
    const modeStr = st.worldTravelMode === 'foot' ? 'ON FOOT' : 'AIRSHIP';
    const hdgStr = formatCompassHeading(yaw);
    const spdStr = `${spd} kt`;
    const nearStr = near ? `${near.island.name} (${Math.round(near.dist)}m)` : '—';
    const foundStr = `${found.size} / ${SKY_DISCOVERIES.length}`;
    const skySig = `${modeStr}|${hdgStr}|${spdStr}|${nearStr}|${foundStr}`;
    if (skySig !== lastSkyHudSig) {
      lastSkyHudSig = skySig;
      const mEl = $('skyModeBadge');
      if (mEl) mEl.textContent = modeStr;
      const hEl = $('skyHeading');
      if (hEl) hEl.textContent = hdgStr;
      const sEl = $('skySpeed');
      if (sEl) sEl.textContent = spdStr;
      const nEl = $('skyNearest');
      if (nEl) nEl.textContent = nearStr;
      const fEl = $('skyFoundCount');
      if (fEl) fEl.textContent = foundStr;
      const lb = $('btnWorldLand');
      if (lb) lb.innerHTML = st.worldTravelMode === 'foot' ? '[F] Board<small>Epoch Airship</small>' : '[F] Land<small>Explore Foot</small>';
    }

    const pEl = $('skyPrompt');
    if (pEl) {
      let promptTxt = '';
      if (typeof sim.getSkyPrompt === 'function') promptTxt = sim.getSkyPrompt() || '';
      else if (typeof sim.getNearbyPrompt === 'function') promptTxt = sim.getNearbyPrompt() || '';
      if (!promptTxt && near && near.dist < near.island.radius + 5.5) {
        promptTxt = `[E] Enter ${near.island.name} (${near.island.year})`;
      } else if (!promptTxt) {
        const shipX = st.shipX ?? st.airship?.x ?? st.skyShip?.x ?? st.playerX ?? 0;
        const shipZ = st.shipZ ?? st.airship?.z ?? st.skyShip?.z ?? st.playerZ ?? 0;
        const nearDisc = SKY_DISCOVERIES.find((d) => !found.has(d.id) && Math.hypot(shipX - d.x, shipZ - d.z) < d.discoverRadius + 3);
        if (nearDisc) promptTxt = '[E] Scan Uncharted Sky-Signal!';
      }
      if (promptTxt !== lastSkyPromptText) {
        lastSkyPromptText = promptTxt;
        if (promptTxt) { pEl.textContent = promptTxt; pEl.classList.remove('hidden'); }
        else pEl.classList.add('hidden');
      }
    }
  }

  function renderVictoryEnding(st) {
    const card = $('vicEndingCard');
    if (!card) return;
    const raw = typeof sim.getEndingResult === 'function' ? sim.getEndingResult() : null;
    const endingId = raw?.id || st.endingId || 'sevenfold_balance';
    const endingsMap = storyData.ENDINGS && typeof storyData.ENDINGS === 'object' ? storyData.ENDINGS : {};
    const def = raw || endingsMap[endingId] || null;
    const ngCount = Number(st.newGamePlusCount || 0);
    const sig = `${endingId}|${ngCount}|${def?.title || ''}`;
    if (sig === lastEndingSig) return;
    lastEndingSig = sig;
    if (!def) {
      card.classList.add('hidden');
      return;
    }
    const badgeLabel = endingId === 'dawn_of_scars'
      ? 'TRUE ENDING'
      : endingId === 'quiet_mercy'
        ? 'BITTERSWEET ENDING'
        : 'BALANCED ENDING';
    const ngTag = ngCount > 0 ? ` · NG+ CYCLE ${ngCount}` : '';
    const eyebrow = $('vicEyebrow');
    if (eyebrow) eyebrow.textContent = `${badgeLabel}${ngTag} · ${def.title ? String(def.title).toUpperCase() : 'CHRONICLE COMPLETE'}`;
    card.innerHTML = `
      <span class="vic-ending-badge">${badgeLabel}${ngTag}</span>
      <div class="vic-ending-title serif">${escapeHtml(def.title || endingId)}</div>
      ${def.subtitle ? `<div class="vic-ending-sub">${escapeHtml(def.subtitle)}</div>` : ''}
      ${def.summary ? `<div class="vic-ending-summary">${escapeHtml(def.summary)}</div>` : ''}
      ${def.epilogue ? `<div class="vic-ending-epilogue">${escapeHtml(def.epilogue)}</div>` : ''}`;
    card.classList.remove('hidden');
  }

  function renderUI() {
    const st = sim.state;
    const era = ERAS[st.eraId] || ERAS['1000'];
    const zone = st.zoneId ? ZONES[st.zoneId] : null;
    const isTitle = st.mode === 'title';
    const isExplore = st.mode === 'explore';
    const isSky = st.mode === 'sky_map';
    const isBattle = st.mode === 'battle';

    // Battle Iris Transition on mode entry
    if (isBattle && lastMode !== 'battle') {
      triggerBattleFx();
    }

    let eraTitleTxt = '';
    let eraSubTxt = '';
    if (isSky) {
      eraTitleTxt = 'WORLD MAP · Sevenfold Sea';
      eraSubTxt = st.worldTravelMode === 'foot'
        ? 'On Foot · [F] Board Epoch · [Shift] Sprint'
        : 'Epoch-Invincible · [Shift] Turbo · [F] Land';
    } else if (zone) {
      eraTitleTxt = `${era.year} · ${zone.name}`;
      eraSubTxt = st.ruinPhase ? 'WORLD OF RUIN · Angelic Apotheosis' : (zone.subtitle || era.subtitle);
    } else {
      eraTitleTxt = `${era.year} · ${era.name}`;
      eraSubTxt = st.ruinPhase ? 'WORLD OF RUIN · Angelic Apotheosis' : era.subtitle;
    }

    const gilVal = Math.max(0, Number(st.gil ?? 0));
    const objTxt = (isExplore || isSky) && typeof sim.getQuestObjective === 'function' ? (sim.getQuestObjective() || '') : '';
    const topSig = `${st.mode}|${eraTitleTxt}|${eraSubTxt}|${st.styleRank}|${st.sphereLevels}|${gilVal}|${st.eraId}|${objTxt}`;
    if (topSig !== lastTopHudSig) {
      lastTopHudSig = topSig;
      $('eraTitle').textContent = eraTitleTxt;
      $('eraSub').textContent = eraSubTxt;
      $('rankBadge').textContent = st.styleRank;
      $('slvlBadge').textContent = `S.Lv ${st.sphereLevels}`;
      const gilEl = $('gilBadge');
      if (gilEl) gilEl.textContent = `${gilVal.toLocaleString()} G`;
      $('gilHudPill')?.classList.toggle('hidden', isTitle);
      $('btnCamp')?.classList.toggle('hidden', !isExplore);
      $('btnShop')?.classList.toggle('hidden', isTitle || isBattle);

      $('titleOverlay')?.classList.toggle('hidden', !isTitle);
      document.body.classList.toggle('mode-sky_map', isSky);
      document.body.classList.toggle('mode-explore', isExplore);
      document.body.classList.toggle('mode-battle', isBattle);
      document.querySelectorAll('#eraDial [data-era], #msEraRow [data-era]').forEach((b) => b.classList.toggle('active', b.dataset.era === st.eraId));

      $('exploreHud').classList.toggle('hidden', !isExplore);
      $('battleHud').classList.toggle('hidden', !isBattle);
      $('btnSky')?.classList.toggle('hidden', isTitle || isBattle);
      $('btnQuests')?.classList.toggle('hidden', isTitle);
      const skyBtn = $('btnSky');
      if (skyBtn) {
        skyBtn.innerHTML = isSky
          ? '↓ TOWN<span class="hide-sm"> [M]</span>'
          : '🌍 WORLD<span class="hide-sm"> [M]</span>';
        skyBtn.classList.toggle('active', isSky);
      }
      const msWorld = $('msBtnWorld');
      if (msWorld) msWorld.textContent = isSky ? '↓ RETURN TOWN' : '🌍 3D WORLD';
      const msCamp = $('msBtnCamp');
      if (msCamp) msCamp.classList.toggle('hidden', !isExplore);
      const msShop = $('msBtnShop');
      if (msShop) msShop.classList.toggle('hidden', isTitle || isBattle);
      const touchPrim = $('btnTouchPrimary');
      if (touchPrim) {
        touchPrim.innerHTML = isSky
          ? (st.worldTravelMode === 'foot' ? '✈<small>BOARD</small>' : '↓<small>LAND</small>')
          : '⚔<small>SLASH</small>';
      }

      const qPill = $('questPill');
      if (qPill) {
        if (objTxt) {
          $('questText').textContent = objTxt;
          qPill.classList.remove('hidden');
        } else {
          qPill.classList.add('hidden');
        }
      }
    }

    if (isExplore) {
      const prompt = sim.getNearbyPrompt() || '';
      if (prompt !== lastPromptText) {
        lastPromptText = prompt;
        const pb = $('promptPill');
        if (prompt) { pb.textContent = prompt; pb.classList.remove('hidden'); }
        else pb.classList.add('hidden');
      }
    }

    // Mobile analog controls visibility (active in both explore & sky_map)
    const tcEl = $('touchControls');
    if (tcEl) {
      const showTouch = (isExplore || isSky) && !partyMenuOpen && !questMenuOpen && !shopMenuOpen && !mobileMenuOpen && !getActiveDialogueState(st) && !st.openingAssault?.active;
      tcEl.classList.toggle('hidden', !showTouch);
      if (!showTouch && stickPointerId !== null) resetStick();
      const hasPrompt = isExplore ? Boolean(lastPromptText) : (isSky ? Boolean(lastSkyPromptText) : false);
      $('btnTouchInteract')?.classList.toggle('ready', hasPrompt);
    }

    // Skies of Arcadia overworld HUD
    renderSkyHud(st);

    // Cinematic Voiced Dialogue & Cutscene Overlay
    renderDialogueOverlay(st);

    // Battle / Field Japanese Voice Shout Banner
    updateVoiceCaption(st);

    // FFIX Active Time Event toast (explore only, signature-gated)
    const ateBox = $('ateToast');
    if (st.pendingAte && isExplore && !partyMenuOpen && !questMenuOpen && !shopMenuOpen && !getActiveDialogueState(st)) {
      const ateSig = `${st.pendingAte.id || st.pendingAte.title}|${st.pendingAte.text}`;
      if (ateSig !== lastAteSig) {
        lastAteSig = ateSig;
        ateBox.classList.remove('hidden');
        $('ateTitle').textContent = st.pendingAte.title;
        $('ateText').textContent = `${st.pendingAte.speaker}: “${st.pendingAte.text}”`;
        $('ateChoices').innerHTML = st.pendingAte.choices.map((c, i) => `<button class="ate-btn" data-ate="${i}">${escapeHtml(c.label)}</button>`).join('');
        $('ateChoices').querySelectorAll('[data-ate]').forEach((b) => {
          b.addEventListener('click', () => {
            sim.resolveAteChoice(Number(b.dataset.ate));
            safeSfx('confirm');
            lastAteSig = '';
            renderUI();
          });
        });
      }
    } else if (lastAteSig !== '' || !ateBox.classList.contains('hidden')) {
      lastAteSig = '';
      ateBox.classList.add('hidden');
    }

    // CinemaScope Attack Banner + Letterbox Bars (signature-gated)
    const ban = $('cutsceneBanner');
    const isOpening = Boolean(st.openingAssault?.active);
    $('btnSkipIntro')?.classList.toggle('hidden', !isOpening);
    const scopeOn = Boolean(isOpening || st.mode === 'title' || st.cutsceneBanner || st.cutsceneTrack || st.summonTimer > 0);
    const banSig = `${scopeOn ? 1 : 0}|${st.cutsceneBanner?.title || ''}|${st.cutsceneBanner?.name || ''}|${st.cutsceneBanner?.color || ''}`;
    if (banSig !== lastBannerSig) {
      lastBannerSig = banSig;
      document.body.classList.toggle('scope-active', scopeOn);
      if (st.cutsceneBanner) {
        ban.classList.remove('hidden');
        $('banSub').textContent = st.cutsceneBanner.title;
        $('banMain').textContent = st.cutsceneBanner.name;
        $('banMain').style.color = st.cutsceneBanner.color;
      } else {
        ban.classList.add('hidden');
      }
    }

    // Safe audio triggers for Summon & Part Break detected via sim state
    const summonActive = (st.summonTimer || 0) > 0;
    if (summonActive && !prevSummonActive) safeSfx('summon');
    prevSummonActive = summonActive;
    const pbNow = st.stats?.partsBroken || 0;
    if (pbNow > prevPartsBroken) safeSfx('break');
    prevPartsBroken = pbNow;

    if (isBattle) renderBattleHud();
    else {
      if (itemDrawerOpen) toggleItemDrawer(false);
      resetBattleHudSigs();
    }

    // Victory / Defeat overlays
    if (st.mode === 'victory') {
      $('victoryOverlay').classList.remove('hidden');
      renderVictoryEnding(st);
      const rc = st.victoryReceipt;
      const rcSig = `${st.styleRank}|${st.stats.turnsTaken}|${st.stats.crits}|${st.stats.partsBroken}|${st.stats.maxHit}|${st.receiptValid ? 1 : 0}|${rc?.signature_hex || ''}|${st.replayBytes ? st.replayBytes.length : 0}`;
      if (rcSig !== lastReceiptSig) {
        lastReceiptSig = rcSig;
        $('vicRank').textContent = st.styleRank;
        $('vicTurns').textContent = String(st.stats.turnsTaken);
        $('vicCrits').textContent = String(st.stats.crits);
        $('vicParts').textContent = `${st.stats.partsBroken} / 3`;
        $('vicMax').textContent = String(st.stats.maxHit);
        const safeSig = escapeHtml(String(rc?.signature_hex || '').slice(0, 22));
        const safeSha = escapeHtml(String(rc?.receipt_sha256 || '').slice(0, 18));
        const safeSeed = escapeHtml(String(st.rngSeed ?? '—'));
        $('vicReceipt').innerHTML = rc
          ? `<div class="rc-badge ${st.receiptValid ? 'ok' : 'invalid'}">${st.receiptValid ? '✓ Ed25519 + SHA-256 SELF-ATTESTED' : '✗ RECEIPT INVALID'}</div>
             <div class="rc-hash">sig: ${safeSig}… · sha256: ${safeSha}…</div>
             <div class="rc-hash">VKP1 replay: ${st.replayBytes ? st.replayBytes.length : 0} B · seed: ${safeSeed}</div>`
          : '';
      }
      if (!victoryAudioPlayed) { victoryAudioPlayed = true; safeSfx('fanfare'); emitPortal('victory', { score: 600, styleRank: st.styleRank }); }
    } else if (st.mode === 'defeat') {
      $('defeatOverlay').classList.remove('hidden');
    } else {
      lastEndingSig = '';
      lastReceiptSig = '';
    }

    syncReplayUi();
    syncCameraModeUi();

    // Synchronize Studio-Mastered OST, Shatter Transition, Era Chime & living zone weather cleanly!
    if (st.mode !== lastMode) {
      if (lastMode !== 'battle' && st.mode === 'battle') {
        triggerBattleFx();
      }
      lastMode = st.mode;
    }
    if (st.eraId && st.eraId !== lastAudioEraId) {
      if (st.mode !== 'title' && lastAudioEraId) {
        playFoleySafe('era_chime', { gain: 0.55 });
      }
      lastAudioEraId = st.eraId;
    }
    syncMusic();
    syncWeather();
  }

  // Handle query params for quick inspection
  if (params.battle === 'boss') {
    $('titleOverlay').classList.add('hidden');
    sim.startBossShowcase();
  } else if (params.mode === 'sky_map') {
    $('titleOverlay').classList.add('hidden');
    sim.startNewChronicle();
    sim.state.activeCutscene = null;
    sim.state.pendingAte = null;
    sim.enterSkyMap('zeal_plaza');
  } else if (params.zone && ZONES[params.zone]) {
    $('titleOverlay').classList.add('hidden');
    sim.startNewChronicle();
    sim.enterZone(params.zone);
    sim.state.activeCutscene = null;
    sim.state.pendingAte = null;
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
    if (!partyMenuOpen && !questMenuOpen && !shopMenuOpen && !mobileMenuOpen && (sim.state.mode === 'explore' || sim.state.mode === 'sky_map') && !getActiveDialogueState(sim.state)) {
      if (keys.has('KeyA') || keys.has('ArrowLeft')) moveX -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) moveX += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) moveZ -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) moveZ += 1;
      if (moveX === 0 && moveZ === 0 && (stickX !== 0 || stickZ !== 0)) {
        moveX = stickX; moveZ = stickZ;
      }

      if (moveX === 0 && moveZ === 0 && moveTarget) {
        const dx = moveTarget.x - sim.state.playerX;
        const dz = moveTarget.z - sim.state.playerZ;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.52) {
          if (navPath.length > 1) {
            navPath.shift();
            moveTarget = navPath[0];
          } else {
            navPath = [];
            moveTarget = null;
          }
        } else {
          moveX = dx / dist;
          moveZ = dz / dist;
        }
      }
    }

    const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') || stickSprint;
    lastSwarm = sim.step(dt, { moveX, moveZ, sprint });

    // Pillar 09: Sync 3D spatial listener + surface-aware footsteps!
    const stNow = sim.state;
    if (typeof audio.updateListener === 'function') {
      if (stNow.mode === 'sky_map') audio.updateListener(stNow.shipX, stNow.shipAlt || 4.8, stNow.shipZ, stNow.shipYaw || 0);
      else audio.updateListener(stNow.playerX, 1.6, stNow.playerZ, stNow.playerYaw || 0);
    }
    if (stNow.mode === 'explore' && stNow.moving && typeof audio.playFootstep === 'function') {
      if (stNow.zoneId !== lastStepZone) {
        lastStepZone = stNow.zoneId; lastStepX = stNow.playerX; lastStepZ = stNow.playerZ; footstepDist = 0;
      } else {
        const stepD = Math.hypot(stNow.playerX - lastStepX, stNow.playerZ - lastStepZ);
        lastStepX = stNow.playerX; lastStepZ = stNow.playerZ;
        if (stepD < 2.0) footstepDist += stepD;
        if (footstepDist >= (sprint ? 1.55 : 1.25)) {
          footstepDist = 0;
          const surf = stNow.surfaceKind || 'stone';
          audio.playFootstep(surf, sprint);
        }
      }
    }
    renderer.render(sim, lastSwarm);

    // Hitstop / Parry / Stagger edge transition: one-shot foley + music duck + #impactVignette flash
    const hsTotal = Number(stNow.hitstopTotalMs || 0);
    const hsRem = Number(stNow.hitstopRemaining || 0);
    if (hsTotal < lastHitstopTotalMs) {
      lastHitstopTotalMs = hsTotal;
    } else if (hsTotal > lastHitstopTotalMs) {
      const deltaMs = hsTotal - lastHitstopTotalMs;
      lastHitstopTotalMs = hsTotal;
      const impKind = String(stNow.lastImpactKind || 'crit');
      const duckMs = Math.min(240, Math.max(45, hsRem > 0 ? hsRem * 1000 : deltaMs));
      triggerHitstopDuckSafe(duckMs);
      if (impKind === 'parry') playFoleySafe('parry_clang', { gain: 0.78 });
      else if (impKind === 'stagger') playFoleySafe('stagger_shatter', { gain: 0.82 });
      else if (impKind === 'part_break') playFoleySafe('stagger_shatter', { gain: 0.68 });
      else if (impKind === 'limit' || impKind === 'summon') playFoleySafe('gunblade_ring', { gain: 0.85 });
      else if (impKind === 'ambush') playFoleySafe('gunblade_ring', { gain: 0.75 });
      else playFoleySafe('gunblade_ring', { gain: 0.70 });
      lastVignetteKind = impKind;
      impactFlash = 1.0;
    }
    if (elImpactVignette) {
      if (reducedMotionMq?.matches) {
        impactFlash = 0;
        if (lastImpactOpacity !== '0') {
          elImpactVignette.style.opacity = '0';
          lastImpactOpacity = '0';
        }
      } else {
        if (hsRem > 0) {
          const pin = Math.min(1, 0.78 + (hsRem / 0.14) * 0.22);
          if (pin > impactFlash) impactFlash = pin;
          const k = String(stNow.lastImpactKind || lastVignetteKind || 'crit');
          if (k !== lastVignetteKind) lastVignetteKind = k;
        } else if (impactFlash > 0) {
          impactFlash = Math.max(0, impactFlash - dt * 3.4);
        }
        const nextOp = impactFlash > 0.01 ? impactFlash.toFixed(2) : '0';
        if (nextOp !== lastImpactOpacity) {
          if (nextOp !== '0') {
            const c =
              lastVignetteKind === 'parry' ? 'rgba(56, 189, 248, 0.72)' :
              lastVignetteKind === 'stagger' || lastVignetteKind === 'part_break' ? 'rgba(250, 204, 21, 0.76)' :
              lastVignetteKind === 'limit' || lastVignetteKind === 'summon' ? 'rgba(167, 139, 250, 0.78)' :
              lastVignetteKind === 'ambush' ? 'rgba(251, 113, 133, 0.76)' :
              'rgba(253, 230, 138, 0.68)';
            elImpactVignette.style.setProperty('--impact-color', c);
          }
          elImpactVignette.style.opacity = nextOp;
          lastImpactOpacity = nextOp;
        }
      }
    }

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

    // Active Parry Ring animation (zero innerHTML thrash!)
    const pw = sim.state.mode === 'battle' ? getActiveParryWindow(sim.state) : null;
    if (pw && elParryOverlay && elParryRing) {
      elParryOverlay.classList.remove('hidden');
      const dur = Math.max(0.1, Number(pw.duration || 0.7));
      const pFrac = Math.min(1, Math.max(0, Number(pw.t || 0) / dur));
      const pSize = 186 - pFrac * 114;
      elParryRing.style.width = `${pSize.toFixed(1)}px`;
      elParryRing.style.height = `${pSize.toFixed(1)}px`;
      const inParrySweet = pFrac >= 0.45 && pFrac <= 0.85;
      elParryRing.classList.toggle('sweet', inParrySweet);
    } else if (elParryOverlay && !elParryOverlay.classList.contains('hidden')) {
      elParryOverlay.classList.add('hidden');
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
    if (uiAccum >= 0.085) {
      uiAccum = 0;
      renderMinimap();
      const cs = renderer.getCullStats();
      const ps = typeof renderer.getPerfStats === 'function' ? renderer.getPerfStats() : null;
      const swarmCnt = (sim.swarmCount || SWARM_BUDGET[currentQuality]).toLocaleString();
      const vText = sim.usingVaektorWasm ? 'FP64 WASM' : 'FP64 JS';
      const wText = ps?.workerActive ? 'ON (Pool)' : 'SYNC';
      const sText = sim.usingChronoXl ? `XL SIMD128+6DOF (${swarmCnt})` : (sim.usingXlSimd ? `SIMD128 (${swarmCnt})` : `JS (${swarmCnt})`);
      const cText = `${cs.visibleProps} / ${cs.totalProps}`;
      const nText = `${cs.culledNodes} culled`;
      const stText = `${sim.state.styleRank} (${sim.state.styleScore})`;
      const fpsText = ps?.fps > 0 ? ps.fps.toFixed(1) : '—';
      const fmText = ps?.frameMs > 0 ? `${ps.frameMs.toFixed(1)} ms` : '— ms';
      const drText = ps ? `${ps.drawCalls} / ${ps.tris.toLocaleString()}` : '0 / 0';
      const qText = (ps?.quality || currentQuality).toUpperCase();
      const actText = ps ? `${ps.actorsLoaded} / ${ps.actorsTotal}` : '0 / 7';
      const rigText = ps?.actorsRigMsAvg > 0 ? `${ps.actorsRigMsAvg.toFixed(0)} ms` : '— ms';
      const ngText = String(sim.state.newGamePlusCount || 0);
      const tel = typeof sim.getTelemetry === 'function' ? sim.getTelemetry() : null;
      const fx = typeof renderer.getFxState === 'function' ? renderer.getFxState() : null;
      const chronoOn = Boolean(sim.usingChronoXl);
      const physOn = Boolean(fx?.physicsXlActive);
      const craftOn = Boolean(fx?.craftXlActive);
      if (cachedMotionScoreText === '—' && typeof renderer.getMotionAudit === 'function') {
        try {
          const audit = renderer.getMotionAudit();
          if (audit && Number.isFinite(audit.minScore)) {
            cachedMotionScoreText = audit.allScore100 ? '100/100' : `${Math.round(audit.minScore)}/100`;
          }
        } catch { /* ignore audit error */ }
      }
      const mi = Number.isFinite(tel?.musicIntensity) ? tel.musicIntensity : Number(sim.state.musicIntensity || 0);
      if (typeof audio.setIntensity === 'function' && (lastAudioIntensity < 0 || (ts - lastIntensitySyncMs >= 120 && Math.abs(mi - lastAudioIntensity) > 0.02))) {
        lastAudioIntensity = mi;
        lastIntensitySyncMs = ts;
        try { audio.setIntensity(mi); } catch { /* ignore */ }
      }
      const surfKind = tel?.surfaceKind || sim.state.surfaceKind || 'marble';
      const kelvin = Number.isFinite(fx?.activeEraKelvin) && fx.activeEraKelvin > 0 ? `${Math.round(fx.activeEraKelvin)}K` : '—K';
      const surfLightText = `${surfKind} · ${kelvin}`;
      const springOn = tel ? Boolean(tel.cameraSpringActive) : true;
      const musicSpringText = `${Math.round(Math.max(0, Math.min(1, mi)) * 100)}% · ${springOn ? 'SE(3)' : 'OFF'}`;
      const cgShort = GRADE_SHORT_LABELS[currentColorGrade] || currentColorGrade;
      const moodLabel = MOOD_LABELS[currentAtmosMood] || currentAtmosMood;
      const tSig = `${vText}|${wText}|${sText}|${cText}|${nText}|${sim.state.eraId}|${stText}|${fpsText}|${fmText}|${drText}|${qText}|${actText}|${rigText}|${ngText}|${chronoOn ? 1 : 0}${physOn ? 1 : 0}${craftOn ? 1 : 0}|${cachedMotionScoreText}|${surfLightText}|${musicSpringText}|${cgShort}|${moodLabel}`;
      if (tSig !== lastTelemetrySig) {
        lastTelemetrySig = tSig;
        elTdVaektor.textContent = vText;
        if (elTdWorker) elTdWorker.textContent = wText;
        elTdSimd.textContent = sText;
        elTdCull.textContent = cText;
        elTdNodes.textContent = nText;
        elTdEra.textContent = sim.state.eraId;
        elTdStyle.textContent = stText;
        if (elTdFps) elTdFps.textContent = fpsText;
        if (elTdFrameMs) elTdFrameMs.textContent = fmText;
        if (elTdDraws) elTdDraws.textContent = drText;
        if (elTdQuality) elTdQuality.textContent = qText;
        if (elTdActors) elTdActors.textContent = actText;
        if (elTdRigMs) elTdRigMs.textContent = rigText;
        if (elTdNgPlus) elTdNgPlus.textContent = ngText;
        if (elStackChronoXl) { elStackChronoXl.classList.toggle('on', chronoOn); elStackChronoXl.classList.toggle('off', !chronoOn); }
        if (elStackPhysicsXl) { elStackPhysicsXl.classList.toggle('on', physOn); elStackPhysicsXl.classList.toggle('off', !physOn); }
        if (elStackCraftXl) { elStackCraftXl.classList.toggle('on', craftOn); elStackCraftXl.classList.toggle('off', !craftOn); }
        if (elSpChronoXl) { elSpChronoXl.classList.toggle('on', chronoOn); elSpChronoXl.classList.toggle('off', !chronoOn); }
        if (elSpPhysicsXl) { elSpPhysicsXl.classList.toggle('on', physOn); elSpPhysicsXl.classList.toggle('off', !physOn); }
        if (elSpCraftXl) { elSpCraftXl.classList.toggle('on', craftOn); elSpCraftXl.classList.toggle('off', !craftOn); }
        if (elTdMotionScore) elTdMotionScore.textContent = cachedMotionScoreText;
        if (elTdSurfaceLight) elTdSurfaceLight.textContent = surfLightText;
        if (elTdMusicSpring) elTdMusicSpring.textContent = musicSpringText;
        if (elTdColorGrade) elTdColorGrade.textContent = cgShort;
        if (elTdAtmosMood) elTdAtmosMood.textContent = moodLabel;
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
    openShop(tab = 'shop') { shopTab = tab; toggleShopMenu(true); },
    closeShop() { toggleShopMenu(false); },
    restCamp() { openCampfire(); },
    startOmega() { launchSuperboss(); },
    startNgPlus() { startNgPlus(); },
    boardSky() { boardOrToggleSkyMap(); },
    shiftEra(id) { sim.shiftEra(id); syncMusic(); renderUI(); },
    setCameraMode(mode) { setCamMode(mode); },
    setQuality(q) { applyQuality(q, { silent: true }); },
    toggleReplay() { toggleReplay(); },
    toggleVoice() { toggleVoice(); },
    openMobileMenu(open) { setMobileMenu(open); },
    setSettingsOpen(open) { setSettingsOpen(open); },
    getMotionAudit: () => (typeof renderer.getMotionAudit === 'function' ? renderer.getMotionAudit() : null),
    exportHeroBvh: (clip = 'victory_flourish') => (typeof renderer.exportHeroBvh === 'function' ? renderer.exportHeroBvh(clip) : ''),
    setColorGrade: (mode) => applyColorGrade(mode),
    setAtmosphereMood: (id) => applyAtmosMood(id),
    getAtmosphereMood: () => currentAtmosMood,
    enterWorldMap() { $('titleOverlay').classList.add('hidden'); sim.enterSkyMap('zeal_plaza'); syncMusic(); renderUI(); },
    getFxState: () => (typeof renderer.getFxState === 'function' ? renderer.getFxState() : null),
    triggerHitstopDemo: (ms = 90, kind = 'parry') => { if (typeof sim.triggerHitstop === 'function') sim.triggerHitstop(ms, kind, 0.28); },
    runVisualOracle() { return typeof renderer.runVisualOracle === 'function' ? renderer.runVisualOracle(sim, lastSwarm) : null; },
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
