/*
MIT License

Copyright (c) 2026 SPEAR Lab contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/

import { mountPortalReturnButton } from '../../engine/portal-bridge.mjs';
import { createAudioMixer } from '../../engine/audio-mixer.mjs';
import {
  ARENA_WIDTH,
  ARENA_HEIGHT,
  TICK_DT,
  MATCH_DURATION_S,
  DASH_COOLDOWN,
  RIPOSTE_WINDOW,
  gear,
  forms,
  spells,
  weapons,
  trophyColors,
  terrainLabels,
  squadLabels,
  skinSlots,
  skinLimit,
  terrainPillars,
  worldGates,
  cryptEncounters,
  secretSigil,
  angleBetween,
  distance,
  walk,
  equip,
  makeGame,
  nearestWorldGate,
  canEnterSecret,
  stepWorld,
  tick,
  resultOf,
  duelObservation,
  normalizeAction,
  practiceAgent,
  tacticalPartner,
  simulateBracketMatch,
  emberZone,
  applySquadTerrain,
  weekConfig,
  ghostObservation,
  makeGhostPolicy,
  createSquadMatch,
  squadPads,
  assistPlayerAction,
  stepSquad,
  computeSquadOutcome,
  computeEarnedBadges,
} from './src/core/sim.mjs';
import {
  encodeSquadReplayVkp1,
  decodeSquadReplayVkp1,
  buildReplayUrl,
  parseReplayParam,
  encodeVkp1Replay,
  decodeVkp1Replay,
} from './src/core/vkp1-4v4.mjs';
import { createAshenNetClient } from './src/net/client-net.mjs';
import {
  createProgressionVault,
  createSkinStore,
  migrateLegacyLocalStorageSkins,
} from './src/storage/vault.mjs';
import { SUPPORTED_LANGS, t, detectLang } from './src/i18n/strings.mjs';

const $ = (id) => document.getElementById(id);

// --- Text diffing helper (icon-safe, zero innerHTML anywhere!) ---
function updateText(id, value) {
  const el = $(id);
  if (!el) return;
  const target = el.querySelector?.('[data-btn-label]') || el;
  if (target.textContent !== value) target.textContent = value;
}

// --- Modal & Options Tab Helpers ---
function closeAllModals() {
  for (const m of document.querySelectorAll('.game-modal')) {
    m.hidden = true;
  }
}

function isAnyModalOpen() {
  for (const m of document.querySelectorAll('.game-modal')) {
    if (!m.hidden) return true;
  }
  return false;
}

function openModal(id) {
  const target = $(id);
  if (!target) return;
  closeAllModals();
  const audioPop = $('audioPopover');
  if (audioPop) {
    audioPop.hidden = true;
    $('audioMenuBtn')?.setAttribute('aria-expanded', 'false');
  }
  target.hidden = false;
  if (id === 'modalArmory') syncArmoryCards();
  if (id === 'modalOptions') drawTorchComparison();
}

function setOptionsTab(name) {
  for (const btn of document.querySelectorAll('[data-opt-tab]')) {
    const active = btn.dataset.optTab === name;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  }
  for (const panelEl of document.querySelectorAll('[data-opt-panel]')) {
    const active = panelEl.dataset.optPanel === name;
    panelEl.classList.toggle('is-active', active);
    panelEl.hidden = !active;
  }
  if (name === 'lab') drawTorchComparison();
}

function syncArmoryCards() {
  for (const card of document.querySelectorAll('[data-armory-target][data-armory-value]')) {
    const selId = card.dataset.armoryTarget;
    const val = card.dataset.armoryValue;
    const sel = $(selId);
    if (!sel) continue;
    const opt = Array.from(sel.options ?? []).find((o) => o.value === val);
    const locked = Boolean(opt?.disabled);
    card.disabled = locked;
    card.classList.toggle('is-locked', locked);
    card.classList.toggle('is-selected', sel.value === val);
    card.setAttribute('aria-pressed', String(sel.value === val));
  }
}

// --- View State Machine: lobby | match | results ---
function setView(view) {
  if (document.body.dataset.view !== view) {
    document.body.dataset.view = view;
  }
  if (view === 'match' || view === 'results') {
    closeAllModals();
    const audioPop = $('audioPopover');
    if (audioPop) {
      audioPop.hidden = true;
      $('audioMenuBtn')?.setAttribute('aria-expanded', 'false');
    }
  }
}

// --- Mount & dock ← Arcade return button inside <header> ---
const portal = mountPortalReturnButton({
  gameId: 'ashen-veil',
  defaultReturn: '../../arcade.html',
  label: '← Arcade',
});
window.__ASHEN_PORTAL__ = portal;
window.__ASHEN_VKP1__ = {
  encodeVkp1Replay,
  decodeVkp1Replay,
  encodeSquadReplayVkp1,
  decodeSquadReplayVkp1,
};

function dockPortalButton() {
  const slot = $('portalSlot');
  const pill = document.querySelector('[data-vaektor-portal-return="ashen-veil"]');
  if (slot && pill) {
    slot.appendChild(pill);
    Object.assign(pill.style, {
      position: 'static',
      top: 'auto',
      left: 'auto',
      right: 'auto',
      bottom: 'auto',
      zIndex: 'auto',
      minHeight: '44px',
      flexShrink: '0',
    });
  }
}
dockPortalButton();

// --- Safe Service Worker registration (HTTP/HTTPS only) ---
if (
  typeof navigator !== 'undefined' &&
  'serviceWorker' in navigator &&
  (location.protocol === 'http:' || location.protocol === 'https:')
) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// --- Canvas setup with real DPR backing-store cap ---
const canvas = $('gameCanvas');
const ctx = canvas.getContext('2d');
const motionQuery = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;
const coarseQuery = globalThis.matchMedia?.('(pointer: coarse)') ?? null;
let dprCap = 1;

function syncCanvasDpr() {
  const coarse = Boolean(coarseQuery?.matches);
  dprCap = Math.min(globalThis.devicePixelRatio || 1, coarse ? 1.5 : 2);
  canvas.width = Math.round(ARENA_WIDTH * dprCap);
  canvas.height = Math.round(ARENA_HEIGHT * dprCap);
  if (canvas.dataset) canvas.dataset.dprCap = String(dprCap);
}
syncCanvasDpr();
coarseQuery?.addEventListener?.('change', syncCanvasDpr);

// --- Signed Progression Vault & IndexedDB Skin Store ---
const LANG_STORAGE_KEY = 'ashen-veil-lang';
const vault = createProgressionVault();
const skinStore = createSkinStore();

const DEFAULT_VAULT_DATA = {
  gp: 0,
  swordXP: 0,
  bowXP: 0,
  cryptSeals: 0,
  pactClears: 0,
  pveStyle: 'balanced',
  badges: { gold: false, silver: false, jade: false },
  trophy: 'none',
  weekly: {},
  ghost: [],
  ghostWeapon: 'sword',
  ftueDone: false,
  audio: { fx: 0.75, music: 0.45, soundOn: true, musicOn: true, hapticsOn: true },
};

function normalizeVaultData(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    gp: Math.max(0, Number(src.gp) || 0),
    swordXP: Math.max(0, Number(src.swordXP) || 0),
    bowXP: Math.max(0, Number(src.bowXP) || 0),
    cryptSeals: Math.max(0, Number(src.cryptSeals) || 0),
    pactClears: Math.max(0, Number(src.pactClears) || 0),
    pveStyle: ['balanced', 'warden', 'vanguard'].includes(src.pveStyle) ? src.pveStyle : 'balanced',
    badges: {
      gold: Boolean(src.badges?.gold),
      silver: Boolean(src.badges?.silver),
      jade: Boolean(src.badges?.jade),
    },
    trophy: ['none', 'gold', 'silver', 'jade'].includes(src.trophy) ? src.trophy : 'none',
    weekly: src.weekly && typeof src.weekly === 'object' ? { ...src.weekly } : {},
    ghost: Array.isArray(src.ghost) ? src.ghost.slice(0, 600) : [],
    ghostWeapon: src.ghostWeapon === 'bow' ? 'bow' : 'sword',
    ftueDone: Boolean(src.ftueDone),
    audio: {
      fx: Number.isFinite(src.audio?.fx) ? Math.max(0, Math.min(1, src.audio.fx)) : 0.75,
      music: Number.isFinite(src.audio?.music) ? Math.max(0, Math.min(1, src.audio.music)) : 0.45,
      soundOn: src.audio?.soundOn !== false,
      musicOn: src.audio?.musicOn !== false,
      hapticsOn: src.audio?.hapticsOn !== false,
    },
  };
}

const initialVaultCheck = vault.load();
let vaultTampered = Boolean(!initialVaultCheck.empty && initialVaultCheck.tampered);
let profile = initialVaultCheck.valid && initialVaultCheck.data
  ? normalizeVaultData(initialVaultCheck.data)
  : normalizeVaultData(DEFAULT_VAULT_DATA);

function saveProfile() {
  const res = vault.save(profile);
  vaultTampered = Boolean(res.tampered);
  renderProfileStrip();
  return res;
}

// --- Language / i18n ---
let currentLang = (() => {
  try {
    const stored = localStorage.getItem(LANG_STORAGE_KEY);
    if (SUPPORTED_LANGS.includes(stored)) return stored;
  } catch {
    // Ignore blocked storage.
  }
  return detectLang('fr');
})();

const tr = (key, vars) => t(currentLang, key, vars);

function applyLanguage(lang) {
  currentLang = SUPPORTED_LANGS.includes(lang) ? lang : 'fr';
  document.documentElement.lang = currentLang;
  try { localStorage.setItem(LANG_STORAGE_KEY, currentLang); } catch {}
  const sel = $('langSelect');
  if (sel && sel.value !== currentLang) sel.value = currentLang;

  updateText('play4v4', tr('lobby.play4v4'));
  updateText('play1v1', '1v1');
  updateText('play2v2', '2v2');
  updateText('playCrypt', tr('lobby.playCrypt'));
  updateText('playPact', tr('lobby.playPact'));
  updateText('weeklyStart', tr('lobby.playWeekly'));
  updateText('ghostStart', tr('lobby.playGhost'));
  updateText('playOnline', tr('lobby.playOnline'));
  updateText('playHub', tr('lobby.exploreHub'));
  const labBtn = $('openLabBtn');
  if (labBtn) {
    labBtn.setAttribute('aria-label', tr('lobby.lab'));
    labBtn.title = tr('lobby.lab');
  }
  updateText('ftueBtn', tr('lobby.tutorial'));
  updateText('heroTitle', tr('app.title').replace(/^Ashen Veil\s*·\s*/i, ''));
  updateText('heroSub', tr('lobby.subtitleHint'));

  updateText('lblWeapon', tr('loadout.weapon'));
  updateText('lblArmor', tr('loadout.armor'));
  updateText('lblForm', tr('loadout.form'));
  updateText('lblSpell', tr('loadout.spell'));
  updateText('lblGuard', tr('loadout.guard'));

  updateText('lblSfxVol', tr('audio.sfx'));
  updateText('lblMusicVol', tr('audio.music'));
  updateText('lblHapticsOn', tr('audio.haptics'));
  updateText('lblSoundOn', tr('audio.sfx'));
  updateText('lblMusicOn', tr('audio.music'));

  updateText('attack', tr('hud.attack'));
  updateText('dash', tr('hud.dash'));
  updateText('coverAlly', tr('cmd.cover'));
  updateText('focusAlly', tr('cmd.focus'));
  updateText('retreatAlly', tr('cmd.retreat'));
  updateText('ftueSkip', tr('ftue.skip'));

  updateText('resPlayAgain', tr('post.rematch'));
  updateText('resOpenVkp1', tr('post.shareReplay'));
  updateText('resLobby', tr('post.lobby'));

  updateText('hostRoom', tr('net.host'));
  updateText('joinRoom', tr('net.join'));
  updateText('startRoom', tr('net.start'));
  updateText('leaveRoom', tr('net.leave'));
  updateText('roomInvite', tr('net.invite'));
  updateText('advancedSummary', tr('lab.title'));

  const pill = document.querySelector('[data-vaektor-portal-return="ashen-veil"]');
  if (pill) pill.textContent = tr('app.backArcade');

  renderProfileStrip();
  updateFtueUI();
}

function renderProfileStrip() {
  let gp = profile.gp;
  let rank = 'D';
  try {
    const rawPortal = localStorage.getItem('vaektor_arcade_save');
    if (rawPortal) {
      const parsed = JSON.parse(rawPortal);
      if (Number.isFinite(parsed?.gp)) gp = Math.max(gp, Math.round(parsed.gp));
      if (typeof parsed?.styleRank?.rank === 'string') rank = parsed.styleRank.rank;
    }
  } catch {
    // Ignore storage issues.
  }
  updateText('gpStat', `GP · ${gp}`);
  updateText('rankStat', `Rang · ${rank}`);

  const setBadge = (id, unlocked, text) => {
    const el = $(id);
    if (!el) return;
    el.textContent = '◆';
    el.title = text;
    el.setAttribute('aria-label', text);
    el.classList.toggle('pill-locked', !unlocked);
  };
  setBadge('badgeGold', profile.badges.gold, tr('badge.gold'));
  setBadge('badgeSilver', profile.badges.silver, tr('badge.silver'));
  setBadge('badgeJade', profile.badges.jade, tr('badge.jade'));

  const vaultEl = $('vaultStat');
  if (vaultEl) {
    vaultEl.textContent = vaultTampered ? tr('lab.vaultTampered') : tr('lab.vaultOk');
    vaultEl.classList.toggle('pill-vault-ok', !vaultTampered);
    vaultEl.classList.toggle('pill-vault-warn', vaultTampered);
  }
}

// --- Audio Mixer + Procedural Gothic Synth (clears setInterval whenever muted/suspended/hidden!) ---
const mixer = createAudioMixer({
  lang: currentLang,
  fx: profile.audio.fx,
  music: profile.audio.music,
  muted: !profile.audio.soundOn && !profile.audio.musicOn,
  resolveUnlistedUrls: false,
});

function createDuelAudio() {
  let audio = null;
  let effects = null;
  let music = null;
  let timer = null;
  let nextBeat = 0;
  let beat = 0;
  let noise = null;
  let sfxEnabled = profile.audio.soundOn;
  let musicEnabled = profile.audio.musicOn;
  let fxGain = profile.audio.fx;
  let musicGain = profile.audio.music;
  const chords = [
    [55, 82.41, 130.81],
    [49, 73.42, 116.54],
    [58.27, 87.31, 138.59],
    [43.65, 65.41, 103.83],
  ];

  function stopTimer() {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  }

  function canRunMusic() {
    return Boolean(
      timer === null &&
      musicEnabled &&
      musicGain > 0 &&
      !document.hidden &&
      audio &&
      audio.state === 'running',
    );
  }

  function startTimer() {
    if (canRunMusic()) {
      timer = setInterval(schedule, 120);
    }
  }

  function note(destination, frequency, endFrequency, volume, start, duration, type = 'sine') {
    const oscillator = audio.createOscillator();
    const envelope = audio.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(endFrequency, start + duration);
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume), start + Math.min(0.03, duration / 4));
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(envelope).connect(destination);
    oscillator.start(start);
    oscillator.stop(start + duration);
  }

  function scrape(freq, volume, duration) {
    const source = audio.createBufferSource();
    source.buffer = noise;
    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const gain = audio.createGain();
    const start = audio.currentTime;
    gain.gain.setValueAtTime(Math.max(0.0001, volume), start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter).connect(gain).connect(effects);
    source.start(start);
    source.stop(start + duration);
  }

  function schedule() {
    if (!musicEnabled || musicGain <= 0 || document.hidden || !audio || audio.state !== 'running') {
      stopTimer();
      return;
    }
    const now = audio.currentTime;
    if (nextBeat < now) nextBeat = now + 0.05;
    while (nextBeat < now + 0.22) {
      const harmony = chords[Math.floor(beat / 4) % chords.length];
      if (beat % 4 === 0) {
        harmony.forEach((freq) => note(music, freq, freq, 0.031, nextBeat, 2.74, 'triangle'));
      }
      if (beat % 2 === 0) note(music, harmony[(beat / 2) % 3] * 4, harmony[(beat / 2) % 3] * 3.995, 0.014, nextBeat, 0.9);
      beat++;
      nextBeat += 0.74;
    }
  }

  function syncGains() {
    if (!audio) return;
    if (effects) effects.gain.value = sfxEnabled ? 0.55 * fxGain : 0;
    if (music) {
      music.gain.cancelScheduledValues(audio.currentTime);
      music.gain.value = musicEnabled ? 0.36 * musicGain : 0;
    }
  }

  function unlock() {
    mixer.unlock();
    if (document.hidden || (!sfxEnabled && !musicEnabled)) {
      stopTimer();
      return;
    }
    const AudioCtor = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AudioCtor) return;
    if (!audio) {
      audio = new AudioCtor();
      effects = audio.createGain();
      music = audio.createGain();
      syncGains();
      effects.connect(audio.destination);
      music.connect(audio.destination);
      noise = audio.createBuffer(1, Math.ceil(audio.sampleRate * 0.24), audio.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    syncGains();
    if (audio.state === 'suspended') {
      audio.resume().then(() => {
        if (!document.hidden && musicEnabled && musicGain > 0) {
          startTimer();
          schedule();
        }
      }).catch(() => {});
    } else if (musicEnabled && musicGain > 0) {
      startTimer();
    } else {
      stopTimer();
    }
  }

  const sounds = {
    step: [72, 45, 0.052, 0.095, 'sine', 650, 0.11],
    dash: [180, 50, 0.075, 0.16, 'triangle', 1300, 0.26],
    drawBow: [128, 195, 0.027, 0.12, 'sine', 650, 0.08],
    windSword: [80, 112, 0.025, 0.09, 'triangle', 460, 0.065],
    sword: [390, 125, 0.055, 0.12, 'triangle', 1800, 0.33],
    bow: [260, 84, 0.086, 0.15, 'triangle', 1050, 0.22],
    hit: [118, 31, 0.165, 0.21, 'triangle', 2100, 0.32],
    reflect: [320, 970, 0.11, 0.22, 'triangle', 2600, 0.24],
    block: [112, 37, 0.10, 0.20, 'triangle', 500, 0.35],
    cover: [240, 400, 0.085, 0.16, 'sine', 900, 0.22],
    cast: [240, 490, 0.11, 0.19, 'triangle', 1800, 0.22],
    magic: [153, 44, 0.13, 0.21, 'sine', 1150, 0.27],
    hurt: [94, 29, 0.13, 0.22, 'sine', 420, 0.32],
    warning: [82, 47, 0.079, 0.36, 'triangle'],
    perfect: [330, 660, 0.09, 0.29, 'sine'],
    riposte: [176, 59, 0.12, 0.22, 'triangle', 2300, 0.24],
    win: [164, 164, 0.08, 0.45, 'sine'],
    defeat: [110, 38, 0.08, 0.48, 'triangle'],
  };

  return {
    unlock,
    play(event) {
      if (!audio || !sfxEnabled || fxGain <= 0 || document.hidden || audio.state !== 'running') return;
      const sound = sounds[event];
      if (!sound) return;
      const [from, to, volume, duration, type, band, dust] = sound;
      note(effects, from, to, volume, audio.currentTime, duration, type);
      if (band) scrape(band, dust, Math.min(duration, 0.23));
      if (musicEnabled && musicGain > 0 && (event === 'hit' || event === 'hurt' || event === 'riposte')) {
        const now = audio.currentTime;
        music.gain.cancelScheduledValues(now);
        music.gain.setValueAtTime(0.14 * musicGain, now);
        music.gain.exponentialRampToValueAtTime(0.36 * musicGain, now + 0.2);
      }
      if (event === 'win') note(effects, 246.94, 246.94, 0.065, audio.currentTime + 0.13, 0.6, 'triangle');
    },
    setMuted(mute) {
      sfxEnabled = !mute;
      mixer.updateSettings({ muted: !sfxEnabled && !musicEnabled });
      syncGains();
      if (!sfxEnabled && !musicEnabled) stopTimer();
    },
    setMusic(enabled) {
      musicEnabled = enabled;
      mixer.updateSettings({ muted: !sfxEnabled && !musicEnabled });
      syncGains();
      if (enabled && musicGain > 0) startTimer();
      else stopTimer();
    },
    setVolumes({ fx, music: mv }) {
      if (fx !== undefined) fxGain = Math.max(0, Math.min(1, fx));
      if (mv !== undefined) musicGain = Math.max(0, Math.min(1, mv));
      mixer.setVolumes({ fx: fxGain, music: musicGain });
      syncGains();
      if (musicEnabled && musicGain > 0) startTimer();
      else stopTimer();
    },
    isMuted() { return !sfxEnabled && !musicEnabled; },
    suspend() {
      stopTimer();
      mixer.hush();
      if (audio) audio.suspend().catch(() => {});
    },
    close() {
      stopTimer();
      mixer.dispose();
      if (audio) audio.close().catch(() => {});
    },
  };
}

const audio = createDuelAudio();

// --- External WebP Materials (zero embedded base64!) ---
const materials = {};
for (const name of ['basalte', 'mur', 'pilier', 'ambre', 'ethere']) {
  const img = new Image();
  img.src = `./assets/${name}.webp`;
  materials[name] = img;
}
const bg = new Image();
bg.src = './assets/bg.webp';
const photoArena = new Image();
photoArena.src = './assets/photoArena.webp';
const bossArt = new Image();
bossArt.src = './assets/bossArt.webp';
const squadArt = new Image();
squadArt.src = './assets/squadArt.webp';

// --- Fresnel-Schlick WASM kernel (MIT, SPEAR Lab) with JS fallback ---
const fresnelBytecode = 'AGFzbQEAAAABCwJgAXwBfGABfAF8AwIBAAcJAQVzcGVhcgAAClgBVgBEexSuR+F6pD9EuB6F61G47j9EAAAAAAAA8D8gAKFEAAAAAAAA8D8gAKGiokQAAAAAAADwPyAAoUQAAAAAAADwPyAAoaKiRAAAAAAAAPA/IAChoqAL';

function fresnelJS(cosine) {
  const complement = 1 - cosine;
  const squared = complement * complement;
  return 0.04 + 0.96 * squared * squared * complement;
}

let fresnelKernel = fresnelJS;
try {
  const bytes = Uint8Array.from(atob(fresnelBytecode), (char) => char.charCodeAt(0));
  fresnelKernel = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports.spear;
} catch {
  fresnelKernel = fresnelJS;
}

const fresnelSteps = 1024;
const fresnelLut = Float64Array.from({ length: fresnelSteps + 1 }, (_, index) => fresnelKernel(index / fresnelSteps));
function sampleFresnel(cosine) {
  return fresnelLut[(Math.max(0, Math.min(1, cosine)) * fresnelSteps + 0.5) | 0];
}

function fogDensity(depth) {
  const opticalDepth = 1.2 * depth;
  return 1 - Math.exp(-(opticalDepth * opticalDepth));
}

function bakeOptics() {
  const layer = document.createElement('canvas');
  layer.width = ARENA_WIDTH;
  layer.height = ARENA_HEIGHT;
  const light = layer.getContext('2d');
  const haze = light.createLinearGradient(0, 110, 0, 337);
  for (let step = 0; step <= 8; step++) {
    const height = step / 8;
    const taper = Math.sin(Math.PI * height);
    haze.addColorStop(height, `rgba(133,153,207,${0.22 * taper * fogDensity(1.4 - height)})`);
  }
  light.fillStyle = haze;
  light.fillRect(0, 110, 768, 227);
  let seed = 734;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 540; i++) {
    const y = 199 + random() * 313;
    const depth = (y - 199) / 313;
    const lamp = [134, 384, 634][i % 3];
    const x = lamp + (random() - 0.5) * (60 + 190 * depth);
    const spread = 1 - Math.min(1, Math.abs(x - lamp) / (30 + 95 * depth));
    const reflectance = sampleFresnel(0.12 + 0.78 * depth);
    light.globalAlpha = spread * reflectance * (0.19 + random() * 0.57);
    light.fillStyle = lamp === 384 ? '#cbc2fa' : '#ffc28b';
    light.fillRect(x, y, (0.5 + depth * 9) * random(), 0.45 + depth * 0.65);
  }
  return layer;
}
const opticsLayer = bakeOptics();

let reliefLayer = null;
function bakeRelief(texture) {
  const layer = document.createElement('canvas');
  layer.width = 384;
  layer.height = 144;
  const g = layer.getContext('2d');
  for (let row = 0; row < 6; row++) {
    const width = (219 + row * 17) / 2;
    const left = 192 - width * 1.5;
    for (let col = 0; col < 3; col++) {
      g.drawImage(texture, 0, (row % 4) * 32, texture.naturalWidth, 64, left + col * width, row * 23, width + 0.5, 23.5);
    }
  }
  const source = g.getImageData(0, 0, 384, 144).data;
  const light = g.createImageData(384, 144);
  const heightAt = (i) => 0.2126 * source[i] + 0.7152 * source[i + 1] + 0.0722 * source[i + 2];
  for (let y = 1; y < 137; y++) {
    for (let x = 1; x < 383; x++) {
      const i = (y * 384 + x) * 4;
      const nx = (heightAt(i - 4) - heightAt(i + 4)) / 65;
      const ny = (heightAt(i - 1536) - heightAt(i + 1536)) / 65;
      const inverseLength = 1 / Math.hypot(nx, ny, 1);
      let shine = 0;
      for (const lamp of [67, 317]) {
        const dx = lamp - x;
        const dy = -12 - y;
        const length = Math.hypot(dx, dy, 36);
        const diffuse = (nx * dx + ny * dy + 36) * inverseLength / length;
        const fresnel = sampleFresnel(Math.min(1, inverseLength * 0.55));
        shine += (diffuse - 36 / length + fresnel * 0.48) * 3200 / (length * length);
      }
      const fade = Math.min(1, y / 12, (137 - y) / 18);
      light.data[i] = shine >= 0 ? 255 : 12;
      light.data[i + 1] = shine >= 0 ? 168 : 10;
      light.data[i + 2] = shine >= 0 ? 98 : 16;
      light.data[i + 3] = Math.min(130, Math.abs(shine) * 420) * fade;
    }
  }
  g.putImageData(light, 0, 0);
  return layer;
}

// --- Static OffscreenCanvas architecture cache ---
const pillars = [
  [83, 206, 58, 148],
  [225, 183, 44, 112],
  [543, 183, 44, 112],
  [685, 206, 58, 148],
  [103, 480, 78, 191],
  [665, 480, 78, 191],
];
const arenaCache = new WeakMap();
const foregroundCache = new WeakMap();
const arenaGrade = new WeakMap();

function panel(c, points, fill, stroke) {
  c.beginPath();
  c.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) c.lineTo(...points[i]);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  if (stroke) {
    c.lineWidth = 1;
    c.strokeStyle = stroke;
    c.stroke();
  }
}

function oval(c, x, y, rx, ry, fill, stroke) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.lineWidth = 1; c.strokeStyle = stroke; c.stroke(); }
}

function ellipse(x, y, rx, ry, color) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function polygon(points, fill, stroke) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.4; ctx.stroke(); }
}

function pillar(c, material, index) {
  const [x, y, width, height] = pillars[index];
  oval(c, x, y - 2, width * 0.55, 11, '#080a15ab');
  if (material.naturalWidth) c.drawImage(material, x - width / 2, y - height, width, height);
}

function torch(c, x, y, time, index, light) {
  const lift = 2 + Math.sin(time * 3.1 + index) * 3;
  oval(c, x, y + 17, 27, 8, '#de82571d');
  if (light.naturalWidth) c.drawImage(light, x - 44, y - 50, 88, 77);
  panel(c, [[x - 8, y + 5], [x + 8, y + 5], [x + 4, y + 11], [x - 4, y + 11]], '#563748', '#b48871');
  panel(c, [[x - 5, y + 4], [x - 6, y - 5], [x - 2, y - 10], [x + 2, y - 17 - lift], [x + 6, y - 5], [x + 4, y + 4]], '#ff9b62');
  panel(c, [[x - 3, y + 4], [x - 2, y - 7], [x + 1, y - 11 - lift], [x + 4, y + 3]], '#ffd29a');
}

function paintArchitecture(c, mats) {
  const { basalte, mur } = mats;
  c.fillStyle = '#0d1120';
  c.fillRect(0, 0, 768, 512);
  for (let i = 0; i < 3; i++) {
    if (mur.naturalWidth) c.drawImage(mur, i * 256, 43, 256, 141);
  }
  panel(c, [[0, 181], [768, 181], [768, 190], [0, 190]], '#29263a', '#746066');
  panel(c, [[0, 187], [768, 187], [768, 512], [0, 512]], '#232435');
  for (let row = 0; row < 6; row++) {
    const y = 182 + row * 46;
    const width = 219 + row * 17;
    const left = 384 - width * 1.5;
    for (let col = 0; col < 3; col++) {
      if (basalte.naturalWidth) {
        c.drawImage(basalte, 0, (row % 4) * 32, basalte.naturalWidth, 64, left + col * width, y, width + 1, 47);
      }
    }
  }
  panel(c, [[0, 438], [85, 352], [98, 355], [44, 512], [0, 512]], '#161b2b', '#624f62');
  panel(c, [[768, 438], [683, 352], [670, 355], [724, 512], [768, 512]], '#161b2b', '#624f62');
  oval(c, 384, 304, 118, 54, '#101a3025', '#8f6878');
  oval(c, 384, 304, 106, 47, null, '#a98b8c');
  oval(c, 384, 304, 92, 39, null, '#6b5b78');
  for (let i = 0; i < 12; i++) {
    const angle = (i * Math.PI) / 6;
    const x = 384 + Math.cos(angle) * 109;
    const y = 304 + Math.sin(angle) * 49;
    panel(c, [[x, y - 3], [x + 6, y], [x, y + 3], [x - 6, y]], '#9a7685');
  }
  panel(c, [[384, 270], [422, 304], [384, 338], [346, 304]], '#21253d80', '#c099ad');
  panel(c, [[384, 284], [406, 304], [384, 324], [362, 304]], '#48395570', '#9a729f');
  for (const [x, y] of [[134, 184], [634, 184]]) {
    panel(c, [[x - 26, y - 120], [x + 26, y - 120], [x + 24, y - 17], [x, y - 4], [x - 24, y - 17]], '#3f2940', '#9b6f7d');
    panel(c, [[x, y - 98], [x + 13, y - 70], [x, y - 57], [x - 13, y - 70]], '#91616b', '#c18c7b');
  }
  panel(c, [[321, 181], [321, 102], [343, 73], [384, 59], [425, 73], [447, 102], [447, 181]], '#0b1022', '#8a7488');
  panel(c, [[337, 179], [337, 113], [352, 89], [384, 75], [416, 89], [431, 113], [431, 179]], '#171934', '#564a69');
  const rim = [[321, 177], [321, 103], [345, 75], [384, 61], [424, 75], [447, 103], [447, 177]];
  const inset = [[337, 177], [337, 113], [353, 90], [384, 77], [415, 90], [431, 113], [431, 177]];
  for (let i = 0; i < rim.length - 1; i++) {
    panel(c, [rim[i], rim[i + 1], inset[i + 1], inset[i]], i < 3 ? '#544254' : '#30263b', '#916f80');
  }
  for (const x of [65, 703]) {
    panel(c, [[x - 22, 116], [x - 15, 84], [x, 68], [x + 15, 84], [x + 22, 116], [x + 20, 164], [x - 20, 164]], '#171522', '#756074');
    panel(c, [[x - 6, 151], [x, 91], [x + 6, 151]], '#2d253e', '#543b57');
  }
  oval(c, 384, 311, 118, 51, null, '#423241');
  oval(c, 384, 311, 114, 49, null, '#a47673');
}

function drawCachedArenaLayer(c, mats, cache, ready, paint) {
  let cached = cache.get(mats);
  if (!cached && ready) {
    cached = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(768, 512) : document.createElement('canvas');
    cached.width = 768;
    cached.height = 512;
    const layer = cached.getContext('2d');
    if (layer) {
      paint(layer, mats);
      cache.set(mats, cached);
    } else {
      cached = null;
    }
  }
  if (cached) c.drawImage(cached, 0, 0);
  else paint(c, mats);
}

function paintGroundLayer(c, mats) {
  paintArchitecture(c, mats);
  const { pilier, ambre, ethere } = mats;
  if (ethere.naturalWidth) {
    c.drawImage(ethere, 301, 48, 166, 165);
    c.drawImage(ethere, 282, 196, 204, 76);
  }
  if (ambre.naturalWidth) {
    c.drawImage(ambre, 44, 167, 180, 83);
    c.drawImage(ambre, 544, 167, 180, 83);
  }
  panel(c, [[374, 130], [394, 130], [461, 296], [312, 296]], '#ba8dfb0c');
  panel(c, [[380, 133], [389, 133], [427, 292], [345, 292]], '#ba8dfb0e');
  for (let i = 0; i < 4; i++) pillar(c, pilier, i);
}

function drawArenaGround(c, mats, time) {
  const { basalte, mur, pilier, ambre, ethere } = mats;
  drawCachedArenaLayer(
    c,
    mats,
    arenaCache,
    basalte.naturalWidth && mur.naturalWidth && pilier.naturalWidth && ambre.naturalWidth && ethere.naturalWidth,
    paintGroundLayer,
  );
  const angle = (Math.floor(time * 2) % 12) * Math.PI / 6;
  const x = 384 + Math.cos(angle) * 109;
  const y = 304 + Math.sin(angle) * 49;
  panel(c, [[x, y - 3], [x + 6, y], [x, y + 3], [x - 6, y]], '#edc6ab');
  for (const tx of [134, 634]) torch(c, tx, 182, time, tx, ambre);
  const float = Math.sin(time * 1.3) * 4;
  panel(c, [[384, 104 + float], [398, 129 + float], [384, 151 + float], [370, 129 + float]], '#755597', '#d1add5');
  panel(c, [[384, 104 + float], [385, 129 + float], [384, 151 + float], [370, 129 + float]], '#a47fbb', '#ebcedc');
}

function drawArenaForeground(c, mats, time) {
  drawCachedArenaLayer(c, mats, foregroundCache, mats.pilier.naturalWidth, (layer, m) => {
    pillar(layer, m.pilier, 4);
    pillar(layer, m.pilier, 5);
  });
  torch(c, 91, 429, time, 1, mats.ambre);
  torch(c, 677, 429, time, 2, mats.ambre);
}

function paintRelief(c, texture, time) {
  if (!texture.naturalWidth) return;
  reliefLayer ??= bakeRelief(texture);
  c.save();
  c.globalAlpha = 0.85 + Math.sin(time * 5) * 0.12;
  c.drawImage(reliefLayer, 0, 182, 768, 288);
  c.restore();
}

function paintOptics(c, offset, time) {
  c.save();
  c.drawImage(opticsLayer, offset * 0.32 + Math.sin(time * 0.64) * 3, 0);
  c.restore();
}

function paintArenaGrade(c) {
  let layer = arenaGrade.get(c);
  if (!layer) {
    layer = c.createRadialGradient(384, 320, 125, 384, 285, 490);
    layer.addColorStop(0, '#06091200');
    layer.addColorStop(0.68, '#080d1821');
    layer.addColorStop(1, '#05060caa');
    arenaGrade.set(c, layer);
  }
  c.fillStyle = layer;
  c.fillRect(0, 0, 768, 512);
}

// --- 3D Torch Lab ---
const torchFaces = [];
function addTorchRings(rings, color, sides = 8) {
  for (let ring = 1; ring < rings.length; ring++) {
    const [a, ra, oa = 0] = rings[ring - 1];
    const [b, rb, ob = 0] = rings[ring];
    for (let i = 0; i < sides; i++) {
      const angle = (i * 2 * Math.PI) / sides;
      const next = ((i + 1) * 2 * Math.PI) / sides;
      const vertex = (radius, y, theta, offset) => [Math.cos(theta) * radius + offset, y, Math.sin(theta) * radius];
      torchFaces.push({
        points: [vertex(ra, a, angle, oa), vertex(ra, a, next, oa), vertex(rb, b, next, ob), vertex(rb, b, angle, ob)],
        normal: [Math.cos((angle + next) / 2), Math.sin((angle + next) / 2)],
        color,
      });
    }
  }
}
addTorchRings([[-60, 8], [-54, 10], [-49, 7], [5, 5], [14, 8]], 'wood');
addTorchRings([[7, 8], [14, 13], [20, 16], [22, 12], [20, 10]], 'metal');
addTorchRings([[20, 7], [29, 10], [39, 7, 2], [59, 0, 7]], 'flame', 6);

function torchRed(kelvin) {
  const scaled = Math.max(kelvin * 0.01, 65.829964) - 60;
  return Math.min(255, 329.698727 * Math.exp(-0.133205 * Math.log(scaled))) * 0.003922;
}

function drawTorchComparison() {
  const previewEl = $('torchPreview');
  const spriteEl = $('torchSprite');
  if (!previewEl || !spriteEl) return;
  const heat = Number($('torchHeat').value) / 100;
  const angle = (Number($('torchAngle').value) * Math.PI) / 180;
  const preview = previewEl.getContext('2d');
  const sprite = spriteEl.getContext('2d');
  for (const g of [preview, sprite]) {
    g.fillStyle = '#14121d';
    g.fillRect(0, 0, 260, 210);
  }
  const red = Math.min(255, Math.round(torchRed(2200 + heat * 4800) * 255));
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const faces = torchFaces.map((face) => {
    let depth = 0;
    const points = face.points.map(([x, y, z]) => {
      const u = x * cos + z * sin;
      const v = z * cos - x * sin;
      depth += v;
      const scale = 360 / (350 - v);
      return [130 + u * scale * 1.43, 107 - (y - v * 0.35) * scale * 1.38];
    });
    const [nx, nz] = face.normal;
    const facing = nz * cos - nx * sin;
    const lit = Math.max(0, (nx * cos + nz * sin) * -0.6 + facing * 0.6);
    const rim = sampleFresnel(Math.abs(facing));
    const color = face.color === 'flame'
      ? [red, 117 + heat * 116 + lit * 25, 40 + heat * 160]
      : face.color === 'metal'
        ? [53 + lit * 113 + rim * 44, 47 + lit * 76 + rim * 30, 55 + lit * 48 + rim * 24]
        : [42 + lit * 75, 26 + lit * 42, 25 + lit * 26];
    return { points, depth, fill: `rgb(${color.map(Math.round).join(',')})` };
  });
  faces.sort((a, b) => a.depth - b.depth);
  for (const { points, fill } of faces) panel(preview, points, fill);
  sprite.save();
  sprite.translate(130, 143);
  sprite.scale(3.05, 3.05);
  torch(sprite, 0, 0, 1.5, 1, materials.ambre);
  sprite.restore();
}

// --- IndexedDB Custom Skins (migrated from legacy localStorage!) ---
const customSkins = new Map();
let skinRequest = 0;

function validSkinDimensions(width, height) {
  return (width === 192 && height === 192) || (width === 768 && height === 768) || (width === 1536 && height === 768);
}

async function loadSkinImage(src) {
  const image = new Image();
  image.src = src;
  await image.decode();
  if (!validSkinDimensions(image.naturalWidth, image.naturalHeight)) {
    throw new Error('Dimensions attendues : 192 × 192, 768 × 768 ou 1536 × 768 px.');
  }
  return image;
}

function describeSkin(slot) {
  const backend = skinStore.backend === 'indexeddb' ? 'IndexedDB' : 'Mémoire';
  updateText('skinStatus', `${slot} · ${customSkins.has(slot) ? 'Skin personnalisé actif' : 'Skin d’origine'} (${backend})`);
}

async function hydrateSkinsFromStore() {
  try {
    const mig = await migrateLegacyLocalStorageSkins(globalThis.localStorage, skinStore);
    if (mig.migrated.length > 0) {
      updateText('skinStatus', tr('skins.migrated', { count: mig.migrated.length }));
    }
  } catch {
    // Safe fallback if storage is unavailable.
  }
  for (const slot of skinSlots) {
    try {
      const stored = await skinStore.get(slot);
      if (typeof stored === 'string' && stored.startsWith('data:image/png;base64,')) {
        const img = await loadSkinImage(stored);
        customSkins.set(slot, img);
      }
    } catch {
      // Ignore corrupt skin record.
    }
  }
  describeSkin($('skinPlayer').value);
}

$('skinPlayer').onchange = () => describeSkin($('skinPlayer').value);
$('skinFile').onchange = async (event) => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  const slot = $('skinPlayer').value;
  const request = ++skinRequest;
  const tell = (msg) => {
    if (request === skinRequest && $('skinPlayer').value === slot) updateText('skinStatus', `${slot} · ${msg}`);
  };
  try {
    if (file.size > skinLimit) throw new Error('Le PNG dépasse 700 Kio.');
    const header = new DataView(await file.slice(0, 24).arrayBuffer());
    if (
      header.byteLength < 24 ||
      header.getUint32(0) !== 0x89504e47 ||
      header.getUint32(4) !== 0x0d0a1a0a ||
      header.getUint32(12) !== 0x49484452
    ) {
      throw new Error('Choisis un fichier PNG valide.');
    }
    if (!validSkinDimensions(header.getUint32(16), header.getUint32(20))) {
      throw new Error('Dimensions attendues : 192 × 192, 768 × 768 ou 1536 × 768 px.');
    }
    const src = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(new Blob([file], { type: 'image/png' }));
    });
    const image = await loadSkinImage(src);
    if (request !== skinRequest) return;
    customSkins.set(slot, image);
    await skinStore.set(slot, src);
    tell(tr('skins.saved', { slot }));
  } catch (err) {
    tell(err instanceof Error && /^(Dimensions attendues|Le PNG dépasse|Choisis un fichier PNG)/.test(err.message)
      ? err.message
      : tr('err.skinInvalid'));
  }
};

$('skinClear').onclick = async () => {
  ++skinRequest;
  const slot = $('skinPlayer').value;
  customSkins.delete(slot);
  await skinStore.delete(slot);
  updateText('skinStatus', tr('skins.removed', { slot }));
};

$('skinTemplate').onclick = async () => {
  try {
    await squadArt.decode();
    const preview = document.createElement('canvas');
    preview.width = preview.height = 768;
    preview.getContext('2d').drawImage(squadArt, 0, 0);
    const link = document.createElement('a');
    link.href = preview.toDataURL('image/png');
    link.download = 'Ashen_Veil_Modele_Skin_4v4.png';
    link.click();
  } catch {
    updateText('skinStatus', 'Impossible d’exporter le modèle PNG.');
  }
};

$('skinTemplate32').onclick = async () => {
  try {
    await squadArt.decode();
    const preview = document.createElement('canvas');
    preview.width = 1536;
    preview.height = 768;
    const pen = preview.getContext('2d');
    const legacyCells = [0, 0, 0, 1, 1, 2, 3, 3, 4, 4, 4, 5, 5, 5, 0, 0, 6, 6, 6, 6, 0, 1, 2, 3, 0, 4, 4, 5, 0, 7, 7, 0];
    for (const [index, cell] of legacyCells.entries()) {
      pen.drawImage(squadArt, (cell % 4) * 192, Math.floor(cell / 4) * 192, 192, 192, (index % 8) * 192, Math.floor(index / 8) * 192, 192, 192);
    }
    preview.toBlob((blob) => {
      if (!blob) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'Ashen_Veil_Modele_32.png';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    });
  } catch {
    updateText('skinStatus', 'Impossible d’exporter le modèle PNG.');
  }
};

// --- Duel Review, Frame Metrics & Replay ---
const labels = {
  dash: 'Esquive',
  perfect: 'Esquive parfaite',
  riposte: 'Riposte',
  hit: 'Coup réussi',
  hurt: 'Coup encaissé',
  win: 'Victoire',
  defeat: 'Défaite',
};
const markers = {
  cover: 'Demande de couverture',
  intercept: 'Interception du Veilleur',
  reflect: 'Orbe déviée',
  block: 'Orbe bloquée',
  perfect: 'Esquive parfaite',
  riposte: 'Riposte',
  hurt: 'Dégâts subis',
  win: 'Victoire',
  defeat: 'Défaite',
};
const vibrations = { dash: 15, perfect: [12, 21, 12], riposte: 32, hurt: [28, 22, 34], win: [20, 35, 45] };
function duelVibration(event, impact, arena) {
  if (event !== 'hit') return vibrations[event];
  if (impact === 'riposte') return undefined;
  if (impact === 'bow') return arena === 'duel' ? 14 : [8, 8, 8];
  return arena === 'duel' ? [19, 7, 9] : 22;
}

function createDuelReview() {
  let events = [];
  let path = [];
  let mistakes = [];
  let ghost = [];
  let ghostMistakes = [];
  let mode;
  let ghostMode;
  let nextSample = 0;
  return {
    restart(previousMode) {
      if (path.length >= 2) { ghost = path; ghostMistakes = mistakes; ghostMode = previousMode; }
      events = []; path = []; mistakes = []; nextSample = 0;
    },
    record(g) {
      if (!g.started) return;
      mode = g.mode;
      if (g.hero.hp > 0 && g.boss.hp > 0 && g.roundTime >= nextSample && path.length < 1200) {
        path.push({ time: g.roundTime, x: g.hero.x, y: g.hero.y });
        nextSample = g.roundTime + 0.1;
      }
      for (const cue of g.cues) {
        if (!Object.hasOwn(labels, cue)) continue;
        events.push({ time: g.roundTime, label: labels[cue] });
        if (cue === 'hurt' && mistakes.length < 100) mistakes.push({ time: g.roundTime, x: g.hero.x, y: g.hero.y });
        if (events.length > 100) events.shift();
      }
    },
    text() { return events.slice(-8).map((ev) => `${ev.time.toFixed(1).replace('.', ',')} s · ${ev.label}`).join('\n'); },
    mistakeAt(clock, arena = mode) { return arena === ghostMode ? ghostMistakes.find((ev) => Math.abs(clock - ev.time) < 0.23) : undefined; },
    ghostAt(clock, arena = mode) {
      if (arena !== ghostMode || ghost.length < 2 || clock > ghost.at(-1).time) return null;
      let start = 0;
      let end = ghost.length - 1;
      while (end - start > 1) {
        const idx = (start + end) >> 1;
        if (ghost[idx].time <= clock) start = idx;
        else end = idx;
      }
      const a = ghost[start];
      const b = ghost[end];
      const mix = Math.max(0, Math.min(1, (clock - a.time) / (b.time - a.time)));
      return { x: a.x + (b.x - a.x) * mix, y: a.y + (b.y - a.y) * mix };
    },
  };
}

function createFrameMetrics() {
  const intervals = new Float32Array(240);
  let full = 0;
  let cursor = 0;
  let previous;
  return {
    reset() { full = 0; cursor = 0; previous = undefined; },
    note(timestamp) {
      if (previous !== undefined) {
        const duration = timestamp - previous;
        if (duration > 0) {
          intervals[cursor] = duration;
          cursor = (cursor + 1) % intervals.length;
          full = Math.min(full + 1, intervals.length);
        }
      }
      previous = timestamp;
    },
    label() {
      if (full < 15) return 'Mesure en cours…';
      const values = intervals.slice(0, full);
      const mean = values.reduce((sum, v) => sum + v, 0) / full;
      values.sort();
      const p95 = values[Math.ceil(full * 0.95) - 1];
      return `${Math.round(1000 / mean)} FPS · p95 ${p95.toFixed(1)} ms`;
    },
  };
}

function replaySnapshot(g) {
  return {
    ...g,
    hero: { ...g.hero },
    boss: { ...g.boss },
    coverActor: g.coverActor ? { ...g.coverActor } : undefined,
    effects: g.effects.map((e) => ({ ...e })),
    arrows: g.arrows.map((a) => ({ ...a })),
    cues: [],
  };
}

function createDuelReplay() {
  let frames = [];
  let events = [];
  let archive = { frames: [], events: [] };
  let next = 0;
  return {
    record(g) {
      if (!g.started) return;
      const time = g.roundTime;
      const marked = g.cues.some((cue) => Object.hasOwn(markers, cue));
      const last = frames.at(-1);
      if ((time >= next || marked) && last?.roundTime !== time) {
        frames.push(replaySnapshot(g));
        if (frames.length > 1200) frames.shift();
        next = time + 1 / 20;
      }
      for (const cue of g.cues) {
        if (Object.hasOwn(markers, cue)) events.push({ time, label: markers[cue] });
      }
      while (events.length && (events[0].time < frames[0].roundTime || events.length > 120)) events.shift();
    },
    restart() {
      if (frames.length > 1) archive = { frames, events };
      frames = []; events = []; next = 0;
    },
    session() { return frames.length > 1 ? { frames, events } : archive; },
  };
}

function replayFrameAt(frames, time) {
  let low = 0;
  let high = frames.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (frames[mid].roundTime <= time) low = mid;
    else high = mid - 1;
  }
  return frames[low];
}

// --- Camera projections ---
const cameraPresets = {
  classic: { x: 1, y: 1 },
  low: { x: 1.04, y: 0.86 },
  high: { x: 0.96, y: 1.05 },
};
let cameraMode = 'classic';
function setDuelProjection(c, mode) {
  const { x, y } = cameraPresets[mode] ?? cameraPresets.classic;
  c.translate(384 * (1 - x), 256 * (1 - y));
  c.scale(x, y);
}
function unprojectDuelPoint(x, y, mode) {
  const preset = cameraPresets[mode] ?? cameraPresets.classic;
  return { x: 384 + (x - 384) / preset.x, y: 256 + (y - 256) / preset.y };
}

// --- Game Runtime State ---
let game = makeGame('duel');
game.hero.swordXP = profile.swordXP;
game.hero.bowXP = profile.bowXP;
const review = createDuelReview();
const replay = createDuelReplay();
const metrics = createFrameMetrics();
const keys = new Set();
let touch = { x: 0, y: 0 };
let attack = 0;
let dash = 0;
let casting = false;
let castBuffer = 0;
let pressParry = false;
let pressCover = false;
let aim;
let targetCommand = null;
let companionCommand = null;
let impactFreeze = 0;
let recoil = 0;
let stepTravel = 0;
let practiceSpeed = 1;
let stickRadius = 0.35;
let nextMetrics = 0;
let agentWait = 0;
let agentAction = {};
let actionTrace = null;
const maxTraceFrames = 7200;

let playback = null;
let squadReplayState = null; // decoded AV2 squad replay playback
let clipFrames = [];
let clipPlayback = null;
let clipRecord = null;
let arenaMatch = null;
let partnerPolicy = null;
let queueTimer = null;
let tournament = null;
let bonusMatch = null;
let ghostSamples = [];
let lastResultsContext = null;

// --- Interactive 30s FTUE Tutorial ---
const FTUE_STEPS = ['move', 'parry', 'dash', 'attack'];
let ftueActive = false;
let ftueIndex = 0;

function updateFtueUI() {
  const banner = $('ftueBanner');
  if (!banner) return;
  banner.hidden = !ftueActive;
  if (!ftueActive) return;
  const labelsFtue = [tr('ftue.step1'), tr('ftue.step2'), tr('ftue.step3'), tr('ftue.step4')];
  for (let i = 0; i < 4; i++) {
    const el = $(`ftueStep${i}`);
    if (!el) continue;
    el.textContent = labelsFtue[i];
    el.classList.toggle('active', i === ftueIndex);
    el.classList.toggle('done', i < ftueIndex);
  }
}

function advanceFtue(eventKind) {
  if (!ftueActive) return;
  if (FTUE_STEPS[ftueIndex] !== eventKind) return;
  ftueIndex += 1;
  audio.play('perfect');
  if (ftueIndex >= FTUE_STEPS.length) {
    ftueActive = false;
    profile.ftueDone = true;
    saveProfile();
    updateText('matchSubbar', tr('ftue.done'));
  }
  updateFtueUI();
}

function startFtueTutorial() {
  ftueActive = true;
  ftueIndex = 0;
  startLocalMatch('1v1');
  updateFtueUI();
}

function skipFtue() {
  ftueActive = false;
  profile.ftueDone = true;
  saveProfile();
  updateFtueUI();
}

// --- Loadout helpers ---
function getSelectedLoadout() {
  return {
    weapon: $('weapon').value,
    armor: $('armor').value,
    form: $('form').value,
    spell: $('spell').value,
    guard: $('guard').value,
    skin: $('skin').value,
  };
}

function selectedTrophy() {
  const name = $('trophySkin').value;
  if (name === 'jade' && profile.badges.jade) return 'jade';
  if ((name === 'gold' || name === 'silver') && profile.badges[name]) return name;
  return 'none';
}

function syncPveStyles() {
  const sel = $('pveStyle');
  const access = { balanced: true, warden: profile.cryptSeals > 0, vanguard: profile.pactClears > 0 };
  if (!access[profile.pveStyle]) profile.pveStyle = 'balanced';
  for (const option of sel.options ?? []) option.disabled = !access[option.value];
  sel.value = profile.pveStyle;
}

function syncTrophyOptions() {
  const sel = $('trophySkin');
  for (const opt of sel.options ?? []) {
    if (opt.value === 'none') opt.disabled = false;
    else opt.disabled = !profile.badges[opt.value];
  }
  if (profile.trophy !== 'none' && !profile.badges[profile.trophy]) profile.trophy = 'none';
  sel.value = profile.trophy;
  syncArmoryCards();
}

function feedback(event) {
  audio.play(event);
  if (event === 'win' || event === 'defeat') {
    if (game.tournamentRound === undefined && !game.cryptWon && !game._portalOutcomeEmitted && !arenaMatch?.squad) {
      game._portalOutcomeEmitted = true;
      const won = event === 'win';
      const isBoss = Boolean(won && game.mode === 'crypt');
      const gp = won ? (isBoss ? 45 : 25) : 5;
      profile.gp += gp;
      saveProfile();
      portal.emit({
        type: won ? (isBoss ? 'boss_defeated' : 'win') : 'loss',
        won,
        bossDefeated: isBoss,
        score: won ? 250 + Math.round(Math.max(0, game.hero.hp) * 3) : 40,
        gp,
        label: won ? (game.mode === 'duel' ? 'Duel IA remporté' : 'Veilleur vaincu') : 'Défaite',
      });
      if (!arenaMatch?.partner && game.tournamentRound === undefined && game.cryptStage === undefined && !game.secretCrypt && !game.pact) {
        showResultsOverlay({
          title: won ? tr('post.victory') : tr('post.defeat'),
          subtitle: game.mode === 'duel' ? tr('mode.1v1') : tr('mode.crypt'),
          durationS: game.roundTime,
          deflections: 0,
          intercepts: 0,
          gpEarned: gp,
          mvp: won ? tr('hud.you') : 'IA',
          badges: [],
          mode: 'duel',
        });
      }
    }
  }
  const quiet = motionQuery?.matches || $('calmEffects').checked;
  const hitEvent = event === 'hit' || event === 'hurt' || event === 'riposte' || event === 'block' || event === 'reflect';
  if (event === 'hit' || event === 'riposte') {
    const impact = game.hero.riposte > 0 ? 'riposte' : game.hero.weapon;
    if (!quiet) {
      impactFreeze = Math.max(impactFreeze, { bow: 0.025, sword: 0.055, magic: 0.04, riposte: 0.075 }[impact] ?? 0.04);
      recoil = Math.max(recoil, { bow: 1.6, sword: 3.5, magic: 2.7, riposte: 4.2 }[impact] ?? 2);
    }
    if ($('hapticsOn').checked) {
      const vib = duelVibration(event, impact, game.mode);
      if (vib) navigator.vibrate?.(vib);
    }
  } else if (hitEvent) {
    if (!quiet && event === 'hurt') recoil = Math.max(recoil, 4);
    if ($('hapticsOn').checked) {
      const vib = duelVibration(event, null, game.mode);
      if (vib) navigator.vibrate?.(vib);
    }
  }
}

function playSquadCue(cue, view) {
  if (cue.unit !== view && cue.target !== view) return;
  const received = cue.target === view;
  audio.play(cue.kind === 'hit' ? (received ? 'hurt' : cue.source ?? 'hit') : cue.kind);
  const weight = cue.kind === 'hit' ? (received ? 2.5 : cue.source === 'sword' ? 1.8 : 1.05)
    : cue.kind === 'reflect' ? 1.55
      : cue.kind === 'block' ? 1.15 : 0;
  if (weight && !$('calmEffects').checked && !motionQuery?.matches) recoil = Math.max(recoil, weight);
  if (weight && $('hapticsOn').checked) {
    navigator.vibrate?.(cue.kind === 'reflect' ? [11, 16, 15] : received ? 19 : 10);
  }
}

// --- View 3: Post-Match Results Overlay ---
function formatClock(sec) {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function showResultsOverlay(info) {
  lastResultsContext = info;
  updateText('resultsTitle', info.title);
  updateText('resultsSubtitle', info.subtitle || '');
  updateText('resTime', formatClock(info.durationS || 0));
  updateText('resDeflections', String(info.deflections ?? 0));
  updateText('resIntercepts', String(info.intercepts ?? 0));
  updateText('resGp', `+${info.gpEarned ?? 0}`);
  updateText('resMvp', info.mvp || 'J1');
  const box = $('resultsBadges');
  box.replaceChildren();
  for (const badge of info.badges || []) {
    const span = document.createElement('span');
    span.className = `pill pill-${badge}`;
    span.textContent = `◆ ${tr(`badge.${badge}`)}`;
    box.appendChild(span);
  }
  setView('results');
}

// --- Online WebSocket Client ---
let onlineSnapshot = null;
const net = createAshenNetClient({
  onStatus({ state, message, serverOnline, pingMs }) {
    const pillEl = $('serverPill');
    if (pillEl) {
      if (state === 'checking') {
        pillEl.textContent = tr('net.checking');
        pillEl.className = 'pill pill-offline';
      } else if (serverOnline) {
        pillEl.textContent = pingMs ? `PvP · ${pingMs} ms` : 'PvP en ligne';
        pillEl.className = 'pill pill-online';
      } else {
        pillEl.textContent = tr('net.offline');
        pillEl.className = 'pill pill-offline';
      }
    }
    const enableOnline = Boolean(serverOnline);
    for (const id of ['playOnline', 'networkQueue', 'hostRoom', 'joinRoom']) {
      const btn = $(id);
      if (btn) btn.disabled = !enableOnline;
    }
    updateText('networkStatus', message || (enableOnline ? 'Serveur PvP prêt.' : 'Serveur PvP hors ligne — Mode Local/IA disponible'));
  },
  onPing(ms) {
    updateText('lobbyPing', `${ms} ms`);
    const hp = $('hudPing');
    if (hp) {
      hp.hidden = false;
      hp.textContent = `${ms} ms`;
    }
  },
  onReconnectCountdown(sec, active) {
    const banner = $('reconnectBanner');
    if (!banner) return;
    banner.hidden = !active;
    if (active) updateText('reconnectText', tr('net.reconnecting', { sec }));
  },
  onRoom(room, seat) {
    const inRoom = Boolean(room?.code);
    const isHost = Boolean(
      room?.isHost ||
      (seat?.label && room?.hostLabel === seat.label) ||
      room?.seats?.some?.((s) => s.label === seat?.label && s.host),
    );
    const count = room?.seats?.length ?? room?.players?.length ?? 1;
    const max = room?.maxHumans ?? (room?.mode === '1v1' ? 2 : room?.mode === '2v2' ? 4 : 8);
    $('roomInvite').hidden = !inRoom;
    $('startRoom').hidden = !inRoom || !isHost || room?.status === 'playing';
    $('leaveRoom').hidden = !inRoom;
    if (room?.code) $('roomCode').value = room.code;
    updateText(
      'networkStatus',
      tr('net.roomStatus', {
        code: room?.code || '------',
        label: seat?.label || 'J1',
        count,
        max,
      }),
    );
  },
  onMatchStart(msg) {
    stopAllPlayback();
    const viewLabel = msg.label || net.seat?.label || 'J1';
    const mode = ['1v1', '2v2', '4v4'].includes(msg.mode) ? msg.mode : '4v4';
    const match = createSquadMatch({
      mode,
      variant: msg.variant || 'standard',
      view: viewLabel,
      practice: false,
      insignia: selectedTrophy(),
    });
    game = makeGame('duel');
    game.started = true;
    game.hero = match.fighters.find((f) => f.label === viewLabel) ?? match.fighters[0];
    arenaMatch = { main: game, squad: match, online: true, format: mode, done: false };
    onlineSnapshot = null;
    clipFrames = [];
    setView('match');
    $('hudPing').hidden = false;
    updateText('matchSubbar', tr('loadout.locked'));
  },
  onSnapshot(decoded) {
    onlineSnapshot = decoded;
    if (!arenaMatch?.online) return;
    const sq = arenaMatch.squad;
    sq.time = decoded.time;
    sq.result = decoded.result;
    sq.deflections = decoded.deflections;
    sq.intercepts = decoded.intercepts;
    sq.combos = decoded.combos;
    sq.shots = decoded.shots;
    if (Array.isArray(decoded.fighters)) sq.fighters = decoded.fighters;
    if (Array.isArray(decoded.cues)) {
      for (const cue of decoded.cues) playSquadCue(cue, sq.view);
    }
    if (decoded.result !== null && !sq.bonusRecorded) {
      arenaMatch.done = true;
      recordSquadOutcome(sq);
    }
  },
  onEvent(ev) {
    if (ev.event === 'loadout_locked') updateText('matchSubbar', tr('net.loadoutLocked'));
    if (ev.event === 'afk_bot') updateText('matchSubbar', tr('net.afkBot'));
  },
  onError(err) {
    updateText('networkStatus', err?.message || tr('err.network'));
  },
});

// --- Drawing helpers ---
function lightDistanceSquared(x, y, lx, ly) {
  const dx = x - lx;
  const dy = y - ly;
  return dx * dx + dy * dy;
}
function amberAt(x, y) {
  const nearest = Math.min(
    lightDistanceSquared(x, y, 134, 181),
    lightDistanceSquared(x, y, 634, 181),
    lightDistanceSquared(x, y, 91, 429),
    lightDistanceSquared(x, y, 677, 429),
  );
  return Math.max(0, 1 - Math.sqrt(nearest) / 230);
}
function armorLight(x, y, angle) {
  const amber = amberAt(x, y);
  const dx = (x - 384) * 1.15;
  const dy = (y - 270) * 0.8;
  const violet = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) / 265);
  const incidence = 0.25 + 0.75 * Math.abs(Math.sin(angle));
  const glint = sampleFresnel(incidence) * Math.max(amber, violet);
  return {
    face: `rgb(${29 + Math.round(46 * amber + 30 * violet)},${26 + Math.round(21 * amber + 14 * violet)},${42 + Math.round(8 * amber + 59 * violet)})`,
    rim: `rgb(${136 + Math.round(90 * amber + 24 * violet + 30 * glint)},${105 + Math.round(55 * amber + 29 * violet + 18 * glint)},${109 + Math.round(12 * amber + 88 * violet + 22 * glint)})`,
    floor: `rgba(${amber > violet ? '240,149,88' : '154,105,234'},${Math.max(amber, violet) * 0.17})`,
  };
}
function limb(a, b, width, base, light) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy) || 1;
  const x = (dy / length) * width;
  const y = (-dx / length) * width;
  polygon([[a[0] + x, a[1] + y], [b[0] + x * 0.73, b[1] + y * 0.73], [b[0] - x * 0.73, b[1] - y * 0.73], [a[0] - x, a[1] - y]], base, '#151321');
  polygon([a, [a[0] + x * 0.75, a[1] + y * 0.75], [b[0] + x * 0.57, b[1] + y * 0.57], b], light);
}
function zone(w, impact) {
  ctx.beginPath();
  if ((w.shape ?? w.kind) === 'burst') ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
  else { ctx.moveTo(w.x, w.y); ctx.arc(w.x, w.y, w.radius, w.angle - 0.59, w.angle + 0.59); ctx.closePath(); }
  const contrast = $('contrastOn').checked;
  ctx.fillStyle = impact ? '#ff713caa' : contrast ? '#ffb6006b' : '#ed48324f';
  ctx.fill();
  ctx.lineWidth = contrast ? 3 : 2;
  ctx.strokeStyle = contrast ? '#fff299' : '#ff9a58';
  ctx.stroke();
}
function foreground(backdrop) {
  if (!backdrop.naturalWidth) return;
  const edges = [[0, 372], [35, 362], [50, 389], [93, 407], [147, 450], [225, 482], [280, 512]];
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(...edges[0]);
  for (let i = 1; i < edges.length; i++) ctx.lineTo(...edges[i]);
  ctx.lineTo(0, 512);
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(backdrop, 0, 0, 768, 512);
  ctx.restore();
}
function squadPerspective(unit) { return 0.78 + (unit.y - 190) / 1080; }
function drawSquadShadows(fighters) {
  for (const unit of fighters) {
    if (unit.hp <= 0) continue;
    const scale = squadPerspective(unit);
    const lamp = unit.x < 384 ? 134 : 634;
    const direction = angleBetween({ x: lamp, y: 181 }, unit);
    const amber = amberAt(unit.x, unit.y);
    ctx.save();
    ctx.translate(unit.x, unit.y + 3);
    ctx.rotate(direction * 0.48);
    for (let layer = 3; layer >= 0; layer--) {
      ellipse((14 + layer * 2) * scale, 0, (25 + layer * 5 + amber * 13) * scale, (4 + layer * 1.3) * scale, '#09071226');
    }
    ctx.restore();
    ellipse(unit.x, unit.y + 2, 19 * scale, 5 * scale, '#0c081196');
  }
}

const spriteStride = new WeakMap();
function characterWalkFrame(unit, clock) {
  const prev = spriteStride.get(unit);
  const stride = prev ? prev.stride + Math.min(15, Math.hypot(unit.x - prev.x, unit.y - prev.y)) : 0;
  spriteStride.set(unit, { x: unit.x, y: unit.y, stride, clock });
  return unit.moving ? Math.floor(stride / 11) % 4 : 1;
}

function drawSquadActor(unit, clock, depth = false) {
  const art = unit.human ? (customSkins.get(unit.label) ?? squadArt) : squadArt;
  if (!validSkinDimensions(art.naturalWidth, art.naturalHeight)) return false;
  const bow = unit.weapon === 'bow';
  const scale = squadPerspective(unit);
  let row = bow ? 2 : 0;
  let frameIdx = characterWalkFrame(unit, clock);
  if (unit.flinch || unit.parryLeft || unit.pending || unit.poseStrike || unit.castPose) {
    row++;
    frameIdx = unit.flinch ? 3 : unit.parryLeft ? (bow ? 0 : 2) : unit.pending ? (bow && unit.pending.wait < 0.075 ? 1 : 0) :
      unit.castPose ? (bow ? 1 : 0) : unit.poseStrike > 0.075 ? (bow ? 2 : 1) : 0;
  }
  if (!depth) ellipse(unit.x, unit.y + 2, 23 * scale, 6, '#0c0811b0');
  ctx.save();
  ctx.translate(unit.x, unit.y);
  ctx.scale((Math.cos(unit.angle) < 0 ? -1 : 1) * scale, scale);
  const quiet = motionQuery?.matches || $('calmEffects').checked;
  if (!quiet) {
    const stride = unit.moving ? Math.sin(clock * 28 + (unit.slot ?? 0)) * 1.6 : Math.sin(clock * 3.6 + (unit.slot ?? 0)) * 0.32;
    const wound = (unit.flinch || 0) / 0.16;
    const release = (unit.poseStrike || 0) / 0.18;
    const windup = unit.pending ? 1 - unit.pending.wait / weapons[unit.weapon].windup : 0;
    const dashPhase = (unit.dashLeft || 0) / 0.16;
    ctx.translate(dashPhase * 9 + release * 5 - wound * 6, stride);
    ctx.rotate(-wound * 0.15 + dashPhase * 0.19 + release * 0.15 - windup * 0.12);
    ctx.scale(1 + dashPhase * 0.08 + wound * 0.06, 1 - dashPhase * 0.09 - wound * 0.032);
  }
  if (art.naturalWidth === 1536) {
    const phase = (left, total, count) => Math.min(count - 1, Math.floor(Math.max(0, 1 - left / total) * count));
    let index = unit.moving ? 2 + (Math.floor(clock * 13) % 6) : Math.floor(clock * 2) % 2;
    if (unit.pending) index = 8 + phase(unit.pending.wait, weapons[unit.weapon].windup, 3);
    if (unit.poseStrike) index = 11 + phase(unit.poseStrike, 0.18, 5);
    if (unit.parryLeft) index = 16 + phase(unit.parryLeft, unit.guard === 'shield' ? 0.24 : 0.13, 5);
    if (unit.dashLeft) index = 21 + phase(unit.dashLeft, 0.16, 4);
    if (unit.castPose) index = 25 + phase(unit.castPose, 0.22, 4);
    if (unit.flinch) index = 29 + phase(unit.flinch, 0.16, 3);
    ctx.drawImage(art, (index % 8) * 192, Math.floor(index / 8) * 192, 192, 192, -49, -97, 109, 109);
  } else if (art.naturalWidth === 192) {
    ctx.drawImage(art, -49, -97, 109, 109);
  } else {
    ctx.drawImage(art, frameIdx * 192, row * 192, 192, 192, -49, -97, 109, 109);
  }
  ctx.restore();
  return true;
}

function actor(unit, boss, round) {
  const form = boss ? { width: 1.42, height: 1.36 } : forms[unit.form];
  const duel = round.mode === 'duel';
  const obsidian = !boss && unit.skin === 'obsidian';
  const armor = boss ? { width: 16, color: duel ? '#694059' : '#832a40', edge: '#ff9a56' } : gear[unit.armor];
  const stride = unit.moving ? Math.sin(round.clock * 17) : 0;
  const facing = Math.cos(unit.angle) < 0 ? -1 : 1;
  const isPlate = unit.armor === 'plate' || boss;
  const surface = obsidian ? armorLight(unit.x, unit.y, unit.angle) : null;
  const metal = surface?.face ?? armor.color;
  const attackPose = unit.strike?.weapon ?? unit.weapon;
  const preparingSword = (boss && unit.warning) || unit.strike?.weapon === 'sword';
  const swing = preparingSword ? 0.88 : Math.min(1, (unit.attack || 0) / (attackPose === 'bow' ? 0.47 : 0.35));
  const reaction = (unit.flinch || 0) / 0.13;
  const drop = unit.dashLeft ? 8 : Math.abs(stride) * 2 + reaction * 3;
  const perspective = 0.80 + (unit.y - 190) / 650;
  if (surface) ellipse(unit.x, unit.y - 1, 45 * perspective, 13 * perspective, surface.floor);
  for (let layer = 3; layer >= 0; layer--) {
    ellipse(unit.x - 9 - layer * 3, unit.y + 3 + layer * 2, (boss ? 33 : 24) * perspective + layer * 4, 5 + layer * 2, '#09061024');
  }
  ellipse(unit.x, unit.y, (boss ? 26 : 19) * perspective, 5, '#090610a8');
  if (!boss) {
    ctx.beginPath();
    ctx.ellipse(unit.x, unit.y, 21 * perspective, 7, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#8ae4bc9c';
    ctx.lineWidth = 1.45;
    ctx.stroke();
  }
  if (boss && !duel && bossArt.naturalWidth === 640) {
    const f = unit.warning ? 2 : Math.floor(round.clock * (unit.moving ? 11 : 5)) % 4;
    ctx.save();
    ctx.translate(unit.x, unit.y);
    ctx.scale(facing * perspective, perspective);
    ctx.drawImage(bossArt, f * 160, 0, 160, 160, -66, -118, 132, 132);
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.translate(unit.x, unit.y);
  ctx.scale(form.width * facing * perspective, form.height * perspective);
  if (reaction && !motionQuery?.matches) ctx.rotate(-reaction * 0.15);
  const hip = [0, -23 + drop];
  const neck = [2, -52 + drop];
  const leftShoulder = [-10, -46 + drop];
  const rightShoulder = [11, -46 + drop];
  const farFoot = [-8 - stride * 10, -4];
  const nearFoot = [8 + stride * 10, -2];
  const leftKnee = [-7 - stride * 6, -13 + drop * 0.4];
  const rightKnee = [8 + stride * 6, -13 + drop * 0.4];
  const elbow = [16 + stride * 3 + swing * 2, -36 + drop];
  const hand = [19 + stride * 3 + swing * 10, -29 + drop - swing * 11];
  const trim = surface ? surface.rim : boss && duel ? '#ee9c79' : isPlate ? '#dfc08a' : '#a8d3b6';
  polygon([[-9, -51 + drop], [-21, -42 + drop], [-25 - stride * 5, -11], [-13 - stride * 5, -5], [9, -18], [8, -45 + drop]], obsidian ? '#342144' : '#22283c', '#14121b');
  limb([-5, hip[1]], leftKnee, 5, '#3f394b', '#706071');
  limb(leftKnee, farFoot, 4.8, '#262234', '#5e5268');
  limb([6, hip[1]], rightKnee, 5.5, '#4a3a4a', '#786373');
  limb(rightKnee, nearFoot, 5, '#262234', '#635469');
  limb(leftShoulder, [-16, -36 + drop], 5, '#3a3343', '#6a5869');
  polygon([[-armor.width, -43 + drop], [-7, -49 + drop], [8, -49 + drop], [armor.width, -43 + drop], [9, -26 + drop], [-9, -26 + drop]], metal, '#1d1b28');
  polygon([[-7, -45 + drop], [0, -39 + drop], [8, -45 + drop], [7, -36 + drop], [0, -31 + drop], [-7, -36 + drop]], trim, '#2a2637');
  limb(rightShoulder, elbow, 5, metal, isPlate ? '#7d8496' : '#76a291');
  limb(elbow, hand, 4, '#3b3141', trim);
  ellipse(neck[0], neck[1] - 5, 7, 9, '#866047');
  polygon([[-6, -61 + drop], [-2, -66 + drop], [7, -65 + drop], [11, -59 + drop], [9, -51 + drop], [4, -53 + drop], [-5, -52 + drop]], obsidian ? '#392f40' : '#403848', trim);
  ellipse(6, -56 + drop, 1.6, 0.85, obsidian ? '#e3b2ff' : '#f4d2ad');
  ctx.translate(...hand);
  if (attackPose === 'bow') {
    ctx.rotate(-0.13 + stride * 0.06);
    ctx.beginPath();
    ctx.arc(-5, 0, 19, -1.23, 1.23);
    ctx.strokeStyle = '#d8a761';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(1, -18);
    ctx.lineTo(1 - (unit.strike ? 8 : swing * 4), 0);
    ctx.lineTo(1, 18);
    ctx.strokeStyle = '#f4e4b7';
    ctx.lineWidth = 1;
    ctx.stroke();
  } else {
    ctx.rotate(swing ? 1.15 - swing * 2.4 : -0.39 + stride * 0.11);
    polygon([[0, -3], [30, -4], [39, 0], [30, 4], [0, 3]], obsidian ? '#5e426e' : '#8499b3', obsidian ? '#d7b085' : '#ede4cd');
    polygon([[-3, -7], [1, -7], [3, 6], [-2, 7]], '#b88954', '#473043');
  }
  ctx.restore();
}

// Ultra-slim 4v4 marker pills (zero giant stacked IA A1 rectangles!)
function drawSquadMarkers(match) {
  ctx.save();
  ctx.textAlign = 'center';
  const viewUnit = match.fighters.find((u) => u.label === (match.view ?? 'J1'));
  const view = cameraPresets[cameraMode] ?? cameraPresets.classic;
  const visible = match.fighters.filter((u) => u.hp > 0);
  for (const unit of visible) {
    const isPlayer = unit === viewUnit;
    const isLocked = viewUnit?.locked === unit.label;
    const sameTeam = unit.team === (viewUnit?.team ?? 0);
    const tone = isPlayer || isLocked ? '#ffe7a0' : sameTeam ? '#7ce8db' : '#ff9c8a';
    const baseX = 384 + (unit.x - 384) * view.x;
    const baseY = 256 + (unit.y - 256) * view.y;
    const y = baseY - 76 * view.y;
    const hpRatio = Math.max(0, Math.min(1, unit.hp / (unit.maxHp || 100)));

    // Foot ring with team color
    ctx.strokeStyle = isPlayer ? (trophyColors[match.insignia] ?? tone) : tone;
    ctx.lineWidth = isPlayer || isLocked ? 2.4 : 1.1;
    ctx.setLineDash(sameTeam ? [] : [4, 3]);
    ctx.beginPath();
    ctx.ellipse(baseX, baseY, (isPlayer ? 24 : 18) * view.x, 6.5 * view.y, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (isPlayer || isLocked) {
      const fullLabel = isPlayer
        ? `${match.insignia && match.insignia !== 'none' ? '◆ ' : ''}${tr('hud.you')} · ${unit.label}`
        : `${tr('hud.target')} · ${unit.label}`;
      ctx.font = 'bold 11px system-ui';
      const w = Math.ceil(ctx.measureText(fullLabel).width) + 14;
      const x = Math.max(w / 2 + 4, Math.min(764 - w / 2, baseX));
      ctx.fillStyle = '#0e1019eb';
      ctx.fillRect(x - w / 2, y - 13, w, 17);
      ctx.strokeStyle = tone;
      ctx.lineWidth = 1.4;
      ctx.strokeRect(x - w / 2, y - 13, w, 17);
      ctx.fillStyle = tone;
      ctx.fillText(fullLabel, x, y - 1);
      ctx.fillStyle = '#2d2a38';
      ctx.fillRect(x - w / 2, y + 5, w, 3);
      ctx.fillStyle = tone;
      ctx.fillRect(x - w / 2, y + 5, w * hpRatio, 3);
    } else {
      // Ultra-slim role pill (tiny dot/glyph) + 3px HP bar + team border
      const barW = 28;
      const x = Math.max(barW / 2 + 4, Math.min(764 - barW / 2, baseX));
      ctx.fillStyle = '#0d101ad8';
      ctx.fillRect(x - barW / 2, y - 1, barW, 5);
      ctx.strokeStyle = tone;
      ctx.lineWidth = 0.9;
      ctx.strokeRect(x - barW / 2, y - 1, barW, 5);
      ctx.fillStyle = tone;
      ctx.fillRect(x - barW / 2 + 1, y, (barW - 2) * hpRatio, 3);
      const roleGlyph = unit.weapon === 'bow' ? '◈' : '▪';
      ctx.font = 'bold 9px system-ui';
      ctx.fillStyle = tone;
      ctx.fillText(roleGlyph, x, y - 4);
    }
  }
  ctx.restore();
}

function lightRibbon(x, y, angle, inner, outer, spread, reach, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';
  ctx.strokeStyle = outer;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, reach, -spread, spread);
  ctx.stroke();
  ctx.strokeStyle = inner;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(1, 0, reach - 1, -spread * 0.92, spread * 0.92);
  ctx.stroke();
  ctx.restore();
}

function impactStreaks(x, y, heading, phase, tone, count) {
  ctx.save();
  ctx.globalAlpha = Math.max(0, 1 - phase);
  ctx.strokeStyle = tone;
  ctx.lineWidth = 1.35;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const angle = heading + (i / Math.max(1, count - 1) - 0.5) * 2.25;
    const length = (11 + (i % 4) * 7) * phase + 4;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const tail = length - (1 - phase) * (5 + (i % 3) * 3);
    ctx.moveTo(x + tail * dx, y + tail * dy * 0.74);
    ctx.lineTo(x + length * dx, y + length * dy * 0.74);
  }
  ctx.stroke();
  ctx.restore();
}

function drawCombatReadiness(unit, quiet) {
  if (unit.pending && unit.weapon === 'sword') {
    const phase = 1 - unit.pending.wait / weapons.sword.windup;
    const arc = Math.acos(0.62);
    ctx.save();
    ctx.globalAlpha = 0.18 + phase * 0.31;
    ctx.strokeStyle = '#ffc36e';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(unit.x, unit.y, weapons.sword.reach, unit.pending.angle - arc, unit.pending.angle + arc);
    ctx.stroke();
    ctx.restore();
  }
  if (unit.parryLeft) {
    const shield = unit.guard === 'shield';
    lightRibbon(unit.x, unit.y - 24, unit.angle, '#fdf9ea', shield ? '#cd9c49' : '#549abb', shield ? 1.12 : 0.62, 29, quiet ? 0.43 : 0.72);
  }
  if (unit.castPose) {
    const colors = spells[unit.castKind] ?? spells.arcane;
    const progress = 1 - unit.castPose / 0.22;
    const x = unit.x + Math.cos(unit.angle) * 21;
    const y = unit.y - 32 + Math.sin(unit.angle) * 13;
    ctx.save();
    ctx.globalAlpha = (1 - progress) * (quiet ? 0.46 : 0.78);
    ellipse(x, y, 12 + progress * 12, 8 + progress * 8, `${colors.color}55`);
    ellipse(x, y, 4, 4, colors.core);
    ctx.restore();
  }
}

function drawGuardImpact(effect, quiet) {
  const progress = 1 - effect.life / 0.32;
  const shield = effect.style === 'shield';
  const tone = shield ? '#e7b752' : effect.style === 'cover' ? '#63dcc8' : '#76c8ff';
  lightRibbon(effect.x, effect.y, effect.angle, '#fffbec', tone, shield ? 1.32 : 0.70, 18 + progress * 24, (1 - progress) * (quiet ? 0.55 : 0.95));
  if (!quiet) impactStreaks(effect.x, effect.y, effect.angle + Math.PI, progress, tone, shield ? 5 : 9);
}

function drawDashWake(effect, quiet) {
  if (quiet) return;
  const phase = 1 - effect.life / 0.22;
  ctx.save();
  ctx.translate(effect.x, effect.y + 1);
  ctx.rotate(effect.angle * 0.65);
  for (let i = 0; i < 3; i++) {
    ctx.globalAlpha = (1 - phase) * (0.43 - i * 0.10);
    ellipse(-i * 10 - phase * 16, 0, 12 + i * 4 + phase * 11, 3 + i * 1.4, '#ceb49566');
  }
  ctx.restore();
}

function sparks(effect) {
  const time = 1 - effect.life / 0.58;
  if (time > 0.55) return;
  const tint = effect.source === 'enemy' ? '#ff816c' : effect.source === 'bow' ? '#b1e4fa' : '#ffc171';
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4 + effect.x * 0.009;
    const radius = 9 + time * (15 + i * 2);
    ellipse(effect.x + Math.cos(angle) * radius, effect.y + Math.sin(angle) * radius, Math.max(0.25, 2.8 - time * 2.55), 1, i % 2 ? tint : '#ffedbb');
  }
}

function combatMeter(c, x, y, width, title, hp, shownHp, maxHp, color) {
  c.fillStyle = '#11101be8';
  c.fillRect(x, y, width, 40);
  c.strokeStyle = '#8f6e53';
  c.lineWidth = 1;
  c.strokeRect(x, y, width, 40);
  c.textAlign = 'left';
  c.font = 'bold 13px system-ui';
  c.fillStyle = '#f4e6cc';
  c.fillText(title, x + 10, y + 16);
  c.textAlign = 'right';
  c.font = '12px system-ui';
  c.fillText(`${hp}/${maxHp}`, x + width - 10, y + 16);
  c.fillStyle = '#32232f';
  c.fillRect(x + 10, y + 24, width - 20, 6);
  c.fillStyle = '#e8a176';
  c.fillRect(x + 10, y + 24, ((width - 20) * Math.max(0, shownHp)) / maxHp, 6);
  c.fillStyle = color;
  c.fillRect(x + 10, y + 24, ((width - 20) * Math.max(0, hp)) / maxHp, 6);
}

function drawCombatHUD(c, hero, boss, duel, minimal = false) {
  if (!minimal) {
    combatMeter(c, 16, 14, 218, 'Héros', hero.hp, hero.shownHp, 100, '#75ac93');
    combatMeter(c, 534, 14, 218, duel ? 'Champion' : 'Veilleur', boss.hp, boss.shownHp, boss.maxHp, '#d37972');
  }
  c.textAlign = 'center';
  if (hero.riposte > 0) {
    c.font = 'bold 13px system-ui';
    c.fillStyle = '#aaf3e2';
    c.fillText(tr('hud.riposte'), 384, 68);
    c.fillRect(319, 75, (130 * hero.riposte) / RIPOSTE_WINDOW, 3);
  }
  const dashProgress = Math.max(0, 1 - hero.dash / DASH_COOLDOWN);
  c.fillStyle = '#232637';
  c.fillRect(24, 60, 100, 3);
  c.fillStyle = hero.dash ? '#a69ab3' : '#aaf3e2';
  c.fillRect(24, 60, 100 * dashProgress, 3);
  if (boss.warning) {
    c.font = 'bold 13px system-ui';
    c.fillStyle = '#ffd491';
    c.fillText(boss.warning.orb ? 'ORBE · PARE' : boss.warning.charge ? 'CHARGE' : boss.warning.kind === 'burst' ? 'ONDE' : 'TAILLE', 384, 42);
  }
}

function paintBonusTerrain(squad) {
  if (squad.variant === 'bridge') {
    ctx.fillStyle = '#091018bb';
    ctx.fillRect(108, 185, 544, 93);
    ctx.fillRect(108, 374, 544, 68);
    ctx.strokeStyle = '#e1cda4';
    ctx.beginPath();
    ctx.moveTo(108, 278); ctx.lineTo(652, 278);
    ctx.moveTo(108, 374); ctx.lineTo(652, 374);
    ctx.stroke();
  }
  if (squad.variant === 'pillars') {
    for (const p of terrainPillars) {
      ellipse(p.x, p.y, 29, 15, '#111018ad');
      ctx.fillStyle = '#423b42';
      ctx.fillRect(p.x - 16, p.y - 52, 32, 50);
      ctx.fillStyle = '#767079';
      ctx.fillRect(p.x - 12, p.y - 51, 7, 47);
      ellipse(p.x, p.y - 52, 16, 8, '#655b65');
    }
  }
  if (squad.variant === 'embers') {
    const hazard = emberZone(squad.time);
    const warning = squad.time % 12 >= 8 && squad.time % 12 < 10;
    ellipse(hazard.x, hazard.y, 61, 61, warning ? '#bd461a60' : '#79342124');
  }
}

function paintSecretSigil() {
  ellipse(secretSigil.x, secretSigil.y, 17, 8, '#70e1c15e');
  ctx.fillStyle = '#b2f4db';
  ctx.font = 'bold 15px system-ui';
  ctx.fillText('ᛟ', secretSigil.x - 5, secretSigil.y + 3);
}

function drawWorldHub(world, ambient) {
  const hero = world.hero;
  const active = nearestWorldGate(hero);
  for (const gate of worldGates) {
    const selected = gate === active;
    ellipse(gate.x, gate.y + 7, 28, 10, selected ? '#e9c38065' : '#9473ce40');
    ctx.save();
    ctx.strokeStyle = selected ? '#ffe2a1' : '#a889df';
    ctx.lineWidth = selected ? 3 : 1.5;
    ctx.beginPath();
    ctx.ellipse(gate.x, gate.y - 20, 22, 32, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = 'bold 13px system-ui';
    ctx.fillStyle = '#15111eea';
    ctx.fillRect(gate.x - 62, gate.y - 74, 124, 22);
    ctx.fillStyle = selected ? '#ffe2a1' : '#e4d1ff';
    ctx.fillText(gate.label, gate.x, gate.y - 58);
    ctx.restore();
  }
  drawSquadShadows([hero]);
  if (!drawSquadActor(hero, world.clock, true)) actor(hero, false, world);
  drawArenaForeground(ctx, materials, ambient);
  $('worldEnter').hidden = !active;
  updateText('matchSubbar', active ? `${active.label} · G` : tr('mode.hub'));
}

function updateBonusControls(state, squad) {
  const cover = $('coverTarget');
  const view = squad?.fighters.find((u) => u.label === squad.view);
  $('companionControls').hidden = !view;
  $('focusAlly').disabled = !view?.locked;
  const party = view ? squad.fighters.filter((u) => u.team === view.team && u !== view && u.hp > 0).map((u) => u.label) : [];
  if (cover.dataset && cover.dataset.party !== party.join('|')) {
    const previous = cover.value;
    cover.replaceChildren(new Option('Moi', 'self'), ...party.map((l) => new Option(l, l)));
    cover.value = party.includes(previous) ? previous : 'self';
    cover.dataset.party = party.join('|');
  }
  $('cryptSecret').hidden = !canEnterSecret(state);
  $('ghostStart').disabled = !profile.ghost.length;
  const week = weekConfig();
  const score = profile.weekly[week.key];
  updateText(
    'bonusStatus',
    state.secretCrypt
      ? (state.cryptWon ? 'Gardien de jade vaincu' : 'Passage dissimulé')
      : `${week.key} · ${terrainLabels[week.variant]}${score ? ` · ${score.time} s` : ''}`,
  );
}

// --- Main Render Loop ---
function render(gameState = game, replaySquad = null, opts = {}) {
  const attract = Boolean(opts?.attract);
  const g = gameState;
  ctx.setTransform(dprCap, 0, 0, dprCap, 0, 0);
  ctx.fillStyle = '#0b090f';
  ctx.fillRect(0, 0, 768, 512);
  ctx.save();
  setDuelProjection(ctx, attract ? 'classic' : cameraMode);

  const duel = g.mode === 'duel';
  const quiet = motionQuery?.matches || $('calmEffects').checked;
  const ambientTime = quiet ? 0 : g.clock;
  const squad = replaySquad ?? (arenaMatch?.main === g ? arenaMatch.squad : null);
  if (!attract) {
    $('lockTarget').hidden = $('squadCover').hidden = !squad;
    $('parryDrill').hidden = Boolean(squad || g.hub || playback);
  }

  const depth = Boolean(squad && $('squadDepth').value !== 'off');
  const photo = duel && $('scenery').value === 'photo' && photoArena.naturalWidth;
  const optics = duel && $('optics').value === 'on';
  const parallax = depth && !quiet ? Math.max(-17, Math.min(17, (g.hero.x - 384) * 0.08))
    : optics && !quiet ? Math.max(-12, Math.min(12, (g.hero.x - 384) * 0.044)) : 0;
  const foregroundLift = depth && !quiet ? Math.max(-6, Math.min(6, (g.hero.y - 304) * 0.055)) : 0;

  if (photo) ctx.drawImage(photoArena, 0, 0, 768, 512);
  else if (duel) drawArenaGround(ctx, materials, ambientTime);
  else if (bg.naturalWidth) ctx.drawImage(bg, 0, 0, 768, 512);
  if (duel && !photo && $('relief').value === 'on') paintRelief(ctx, materials.basalte, ambientTime);
  if (optics || depth) paintOptics(ctx, parallax, ambientTime);
  if (duel) paintArenaGrade(ctx);
  if (squad) paintBonusTerrain(squad);
  if (!attract) {
    if (g.cryptStage === 1 && g.cryptWon) paintSecretSigil();
    if (!replaySquad) updateBonusControls(g, squad);

    $('cryptNext').hidden = !g.cryptWon || Boolean(playback);
    $('pactNext').hidden = !(g.pactStage === 0 && g.boss.hp === 0 && !playback);
    if (g.cryptWon) {
      updateText('cryptNext', !g.secretCrypt && g.cryptStage < cryptEncounters.length - 1 ? 'Suivant · +30 PV' : 'Colisée');
    }
    $('worldReturn').hidden = Boolean(g.hub);
  }

  if (g.hub) {
    drawWorldHub(g, ambientTime);
    ctx.restore();
    updateText('hudScoreA', `S ${profile.cryptSeals}`);
    updateText('hudClock', 'HUB');
    updateText('hudScoreB', `P ${profile.pactClears}`);
    return;
  }
  $('worldEnter').hidden = true;

  if (depth && squad) drawSquadShadows(squad.fighters);
  const particleCount = motionQuery?.matches ? 0 : 14;
  for (let i = 0; i < particleCount; i++) {
    const x = (i * 179 + g.clock * (7 + (i % 4))) % 768;
    const y = 500 - (i * 87 + g.clock * (12 + (i % 5))) % 500;
    ellipse(x, y, i % 3 === 0 ? 1.4 : 0.7, 0.8, i % 3 === 0 ? '#ffc673a6' : '#cd835a70');
  }

  const partner = arenaMatch?.main === g && !arenaMatch.final ? arenaMatch.partner : null;
  const { hero, boss } = g;
  const renderFighters = squad
    ? (arenaMatch?.online && !replaySquad ? (net.getInterpolatedState()?.fighters ?? squad.fighters) : squad.fighters)
    : null;
  const effects = squad ? squad.effects : partner ? g.effects.concat(partner.effects) : g.effects;
  const arrows = squad ? squad.shots : partner ? g.arrows.concat(partner.arrows) : g.arrows;

  ctx.save();
  if (!playback && recoil > 0 && !quiet) {
    ctx.translate(Math.sin(g.clock * 150) * recoil, Math.sin(g.clock * 100) * recoil * 0.55);
  }
  if ($('ghostOn').checked) {
    const gh = review.ghostAt(g.roundTime, g.mode);
    if (gh) ellipse(gh.x, gh.y, 13, 6, '#9cd0ed64');
    const ms = review.mistakeAt(g.roundTime, g.mode);
    if (ms) ellipse(ms.x, ms.y, 19, 9, '#f0807869');
  }
  if (hero.weapon === 'bow' && $('bowRangeOn').checked) {
    ctx.beginPath();
    ctx.arc(hero.x, hero.y, 330, 0, Math.PI * 2);
    ctx.strokeStyle = '#91d5f599';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  if (boss.warning) {
    zone(boss.warning, false);
    const total = boss.warning.duration ?? (boss.warning.kind === 'burst' ? 0.82 : duel ? 0.49 : 0.64);
    const progress = Math.min(1, Math.max(0, 1 - boss.timer / total));
    zone({ ...boss.warning, radius: boss.warning.radius * progress }, false);
  }
  for (const effect of effects) {
    if (effect.kind === 'impact') {
      const progress = 1 - effect.life / 0.24;
      zone({ ...effect, radius: effect.radius * Math.max(0.2, progress) }, true);
    } else if (effect.kind === 'perfect') {
      ctx.beginPath();
      ctx.ellipse(effect.x, effect.y, 24 + (1 - effect.life / 0.55) * 32, 12 + (1 - effect.life / 0.55) * 14, 0, 0, Math.PI * 2);
      ctx.strokeStyle = '#aaf3e2';
      ctx.lineWidth = (3 * effect.life) / 0.55;
      ctx.stroke();
    } else if (effect.kind === 'trail') {
      ellipse(effect.x, effect.y, 16, 9, '#b6daed45');
    } else if (effect.kind === 'dashWake') {
      drawDashWake(effect, quiet);
    }
  }

  const cast = squad
    ? renderFighters.map((unit) => ({ unit, hostile: unit.team === 1, round: g }))
    : [{ unit: hero, hostile: false, round: g }, { unit: boss, hostile: true, round: g }];
  if (g.pact && g.coverActor) cast.push({ unit: g.coverActor, hostile: false, round: g });
  else if (partner) cast.push({ unit: partner.hero, hostile: false, round: partner }, { unit: partner.boss, hostile: true, round: partner });
  cast.sort((a, b) => a.unit.y - b.unit.y);
  for (const { unit, hostile, round } of cast) {
    if (unit.hp <= 0) continue;
    if (!squad || !drawSquadActor(unit, round.clock, depth)) actor(unit, hostile && !squad, round);
    if (squad) drawCombatReadiness(unit, quiet);
    else if (unit.parryLeft) ellipse(unit.x, unit.y, 22, 7, unit.guard === 'shield' ? '#ffd77aac' : '#7affedac');
  }

  for (const arrow of arrows) {
    if (arrow.kind) {
      const spell = spells[arrow.kind] ?? spells.arcane;
      const y = arrow.y - 24;
      const hostile = squad ? arrow.team !== hero.team : arrow.hostile;
      const hue = arrow.reflected ? '#a4ffee' : hostile ? '#ff816b' : spell.color;
      ctx.save();
      ctx.translate(arrow.x, y);
      ctx.rotate(Math.atan2(arrow.dy, arrow.dx));
      ctx.lineCap = 'round';
      ctx.strokeStyle = `${hue}44`;
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(quiet ? -17 : -32, 0);
      ctx.lineTo(0, 0);
      ctx.stroke();
      ctx.strokeStyle = hue;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-19, 0);
      ctx.lineTo(0, 0);
      ctx.stroke();
      if (arrow.kind === 'arcane') panel(ctx, [[-8, 0], [0, -5], [8, 0], [0, 5]], spell.core, hue);
      else { ellipse(0, 0, 8, 6, hue); ellipse(1, 0, 4, 3, spell.core); }
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.moveTo(arrow.x, arrow.y - 25);
      ctx.lineTo(arrow.x - 19 * arrow.dx, arrow.y - 25 - 19 * arrow.dy);
      ctx.strokeStyle = '#ffe0a1';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }

  for (const effect of effects) {
    if (effect.kind === 'spellBlast') {
      const spec = spells[effect.spell] ?? spells.ember;
      const progress = 1 - effect.life / 0.42;
      const radius = spec.radius * (0.2 + 0.8 * progress) * (squad ? 0.48 : 1);
      ctx.save();
      ctx.globalAlpha = ((1 - progress) ** 2) * (quiet ? 0.52 : 0.85);
      ctx.strokeStyle = spec.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(effect.x, effect.y, radius, radius * 0.57, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (effect.kind === 'guardImpact') {
      drawGuardImpact(effect, quiet);
    } else if (effect.kind === 'slash') {
      const phase = 1 - Math.min(1, effect.life / (squad ? 0.13 : 0.18));
      lightRibbon(effect.x, effect.y - 24, effect.angle + (phase - 0.45) * 0.54, '#fff2cb', '#d39145', 0.69, 57 + phase * 12, (1 - phase) * (quiet ? 0.55 : 0.91));
    } else if (effect.kind === 'hit') {
      if (squad && !effect.primary) continue;
      const progress = 1 - effect.life / (squad ? 0.38 : 0.58);
      if (squad) {
        if (!quiet) impactStreaks(effect.x, effect.y, effect.angle, progress, effect.source === 'magic' ? '#9fc6ff' : '#ffcf88', 8);
      } else if (!quiet) sparks(effect);
      const y = effect.y - (quiet ? 0 : (squad ? 11 : 24) * progress);
      const x = effect.x + (squad && !quiet ? Math.cos(effect.angle) * 15 * progress : 0);
      ctx.textAlign = 'center';
      ctx.font = `bold ${squad ? (progress < 0.15 ? 20 : 17) : (progress < 0.15 ? 23 : 20)}px system-ui`;
      ctx.fillStyle = '#170f22';
      ctx.fillText(`−${effect.value}`, x + 1, y + 1);
      ctx.fillStyle = effect.source === 'enemy' ? '#ff978b' : effect.source === 'bow' || effect.source === 'riposte' ? '#bceaff' : '#ffe3a4';
      ctx.fillText(`−${effect.value}`, x, y);
    }
  }
  ctx.restore();

  if (duel && !photo) {
    ctx.save();
    ctx.translate(-parallax, foregroundLift);
    drawArenaForeground(ctx, materials, ambientTime);
    ctx.restore();
  } else if (!duel) {
    foreground(bg);
  }
  ctx.restore();

  if (squad) {
    if (attract) return;
    const viewSquad = { ...squad, fighters: renderFighters };
    drawSquadMarkers(viewSquad);
    const alive = [0, 1].map((tm) => renderFighters.filter((u) => u.team === tm && u.hp > 0).length);
    updateText('hudScoreA', `A ${alive[0]}`);
    updateText('hudClock', formatClock(Math.max(0, MATCH_DURATION_S - squad.time)));
    updateText('hudScoreB', `${alive[1]} B`);
    const vUnit = renderFighters.find((u) => u.label === squad.view) ?? renderFighters[0];
    if (vUnit) {
      updateText('parry', vUnit.parryCooldown > 0.05 ? `${vUnit.parryCooldown.toFixed(1)}s` : tr('hud.parry'));
      updateText('cast', vUnit.spellCooldown > 0.05 ? `${vUnit.spellCooldown.toFixed(1)}s` : tr('hud.cast'));
      updateText('lockTarget', vUnit.locked ? vUnit.locked : tr('hud.lock'));
      updateText('squadCover', vUnit.coverCooldown > 0.05 ? `${Math.ceil(vUnit.coverCooldown)}s` : tr('hud.cover'));
      updateText('matchSubbar', `${vUnit.label} · ${vUnit.hp}/100 PV${arenaMatch?.online ? ' · PvP' : ''}`);
    }
    return;
  }

  drawCombatHUD(ctx, hero, boss, duel, $('minimalOn').checked);
  updateText('hudScoreA', `H ${Math.max(0, Math.round(hero.hp))}`);
  updateText('hudClock', formatClock(g.roundTime));
  updateText('hudScoreB', `${Math.max(0, Math.round(boss.hp))} B`);
  updateText('parry', hero.parryCooldown > 0.05 ? `${hero.parryCooldown.toFixed(1)}s` : tr('hud.parry'));
  updateText('cast', hero.spellCooldown > 0.05 ? `${hero.spellCooldown.toFixed(1)}s` : tr('hud.cast'));
  updateText('inventoryStats', `${gear[hero.armor].label} · ${hero.weapon === 'sword' ? tr('loadout.sword') : tr('loadout.bow')} · +${gear[hero.armor].guard} déf.`);
  if (!g.started) {
    updateText('matchSubbar', duel ? 'Bouge ou frappe pour engager' : 'Engage le Veilleur');
  } else if (g.pactMessage) {
    updateText('matchSubbar', g.pactMessage);
  } else {
    updateText('matchSubbar', `${Math.max(0, Math.round(hero.hp))}/100 PV · ${hero.dash ? 'Esquive…' : 'Prêt'}`);
  }
}

// --- Match Start / Stop / Mode Controllers ---
function stopAllPlayback() {
  playback = null;
  squadReplayState = null;
  clipPlayback = null;
  $('replayControls').hidden = true;
  $('squadReplayClose').hidden = true;
  if (clipRecord) {
    const rec = clipRecord;
    clipRecord = null;
    if (rec.recorder.state !== 'inactive') rec.recorder.stop();
    for (const track of rec.stream.getTracks()) track.stop();
  }
}

function leaveArena() {
  if (net.isInMatch || net.isConnected) net.leave();
  if (queueTimer !== null) { clearTimeout(queueTimer); queueTimer = null; }
  arenaMatch = null;
  onlineSnapshot = null;
  $('queueJoin').disabled = false;
  $('queueLeave').disabled = true;
  $('partnerOrderLabel').hidden = true;
  $('hudPing').hidden = true;
}

function restart(mode) {
  review.restart(game.mode);
  replay.restart();
  stopAllPlayback();
  updateText('duelLog', 'Aucun événement.');
  clipFrames = [];
  companionCommand = null;
  game = makeGame(mode === 'hub' ? 'duel' : mode);
  game.hub = mode === 'hub';
  $('arenaMode').value = mode;
  if (game.hub) Object.assign(game.hero, { x: 384, y: 376 });
  actionTrace = null;
  targetCommand = null;
  game.difficulty = $('difficulty').value;
  game.drill = tournament?.running ? '' : $('drill').value;
  agentWait = 0;
  castBuffer = 0;
  Object.assign(game.hero, { swordXP: profile.swordXP, bowXP: profile.bowXP });
  attack = 0; dash = 0; casting = false; impactFreeze = 0; recoil = 0; stepTravel = 0;
  for (const slot of ['form', 'armor', 'weapon', 'skin']) equip(game.hero, slot, $(slot).value);
  aim = undefined;
}

function startLocalMatch(mode = '4v4') {
  if (tournament?.running) return;
  audio.unlock();
  leaveArena();
  stopAllPlayback();
  const sel = getSelectedLoadout();
  if (mode === '1v1') {
    $('queueFormat').value = 'solo';
    restart('duel');
    arenaMatch = { main: game, partner: null, squad: null, format: 'solo', pilot: $('controlMode').value, decision: 0, action: {}, final: false, done: false };
    setView('match');
    return;
  }
  if (mode === '2v2') {
    $('queueFormat').value = 'duo';
    restart('duel');
    const partner = makeGame('duel');
    partner.difficulty = game.difficulty;
    partner.hero.weapon = 'bow';
    Object.assign(partner.hero, { x: 220, y: 235 });
    Object.assign(partner.boss, { x: 546, y: 215, hp: 115, maxHp: 115, shownHp: 115 });
    Object.assign(game.boss, { x: 523, y: 390, hp: 115, maxHp: 115, shownHp: 115 });
    arenaMatch = { main: game, partner, squad: null, format: 'duo', pilot: $('controlMode').value, decision: 0, action: {}, final: false, done: false };
    $('partnerOrderLabel').hidden = false;
    $('partnerOrder').value = 'auto';
    setView('match');
    return;
  }
  // 4v4 Squad
  $('queueFormat').value = 'squad';
  restart('duel');
  const squad = createSquadMatch({
    mode: '4v4',
    practice: $('squadPractice').checked,
    variant: $('arenaVariant').value,
    seed: Math.floor(Date.now() % 100000) || 1,
    view: 'J1',
    insignia: selectedTrophy(),
    loadouts: { J1: sel },
  });
  Object.assign(squad.fighters[0], { swordXP: profile.swordXP, bowXP: profile.bowXP });
  game.hero = squad.fighters[0];
  game.started = true;
  arenaMatch = { main: game, partner: null, squad, format: 'squad', pilot: 'human', decision: 0, action: {}, final: false, done: false };
  $('queueJoin').disabled = true;
  $('queueLeave').disabled = false;
  setView('match');
}

function startWeekly() {
  startLocalMatch('4v4');
  const squad = arenaMatch?.squad;
  if (!squad) return;
  const cfg = weekConfig();
  squad.weekly = cfg.key;
  applySquadTerrain(squad, cfg.variant);
  Object.assign(squad.fighters[0], { weapon: cfg.bow ? 'bow' : 'sword', armor: cfg.bow ? 'tunic' : 'plate', form: cfg.bow ? 'light' : 'broad' });
  if (cfg.bow) {
    squad.fighters[2].weapon = 'bow';
    squad.fighters[6].weapon = 'bow';
  }
  updateText('matchSubbar', `${tr('mode.weekly')} · ${cfg.key}`);
}

function startGhost() {
  if (!profile.ghost.length) return;
  startLocalMatch('4v4');
  const squad = arenaMatch?.squad;
  if (!squad) return;
  squad.ghost = true;
  squad.policies = { J3: makeGhostPolicy(profile.ghost, squad.policies?.J3) };
  squad.fighters[4].weapon = profile.ghostWeapon === 'bow' ? 'bow' : 'sword';
  updateText('matchSubbar', tr('mode.ghost'));
}

function startCrypt(stage = 0) {
  audio.unlock();
  leaveArena();
  const hp = game.cryptStage === stage - 1 ? Math.min(100, game.hero.hp + 30) : 100;
  restart('crypt');
  const enc = cryptEncounters[stage];
  game.cryptStage = stage;
  game.hero.pveStyle = profile.pveStyle;
  game.drill = enc.pattern ?? '';
  Object.assign(game.hero, { hp, shownHp: hp });
  Object.assign(game.boss, { x: enc.x, y: enc.y, hp: enc.hp, maxHp: enc.hp, shownHp: enc.hp });
  setView('match');
}

function enterSecret(retry = false) {
  if (!retry && !canEnterSecret(game)) return;
  leaveArena();
  restart('crypt');
  game.secretCrypt = true;
  game.hero.pveStyle = profile.pveStyle;
  game.drill = 'burst';
  Object.assign(game.boss, { x: 503, y: 332, hp: 145, maxHp: 145, shownHp: 145, timer: 0.75 });
  setView('match');
}

function startPact(stage = 0) {
  audio.unlock();
  leaveArena();
  startLocalMatch('2v2');
  const ally = arenaMatch.partner.hero;
  game.pact = true;
  game.pactStage = stage;
  game.hero.pveStyle = profile.pveStyle;
  game.coverActor = ally;
  const hp = stage === 0 ? 54 : 81;
  Object.assign(game.boss, { x: 500, y: 360, hp, maxHp: hp, shownHp: hp, timer: stage === 0 ? 0.65 : 0.38 });
  Object.assign(ally, { x: 278, y: 326 });
  game.pactMessage = stage === 0 ? 'Épreuve 1/2 · Pare (E) ou Couvre (C).' : 'Épreuve 2/2 · Orbes plus rapides.';
  game.started = true;
  setView('match');
}

function startHub() {
  audio.unlock();
  leaveArena();
  restart('hub');
  setView('match');
}

function startParryDrill() {
  audio.unlock();
  leaveArena();
  restart('duel');
  game.trainingParry = true;
  Object.assign(game.boss, { x: 420, y: 360, hp: 54, maxHp: 54, shownHp: 54, timer: 0.25 });
  game.started = true;
  setView('match');
}

function enterWorldGate() {
  if (!game.hub || playback) return;
  const gate = nearestWorldGate(game.hero);
  if (!gate) return;
  if (gate.id === 'crypt') startCrypt(0);
  else if (gate.id === 'pact') startPact(0);
  else if (gate.id === 'arena') startLocalMatch('4v4');
}

// --- P0 FIXED Outcome & Badge Recording ---
function recordSquadOutcome(squad) {
  if (squad.bonusRecorded) return;
  squad.bonusRecorded = true;
  const playerFighter = squad.fighters.find((u) => u.label === squad.view) ?? squad.fighters[0];
  const playerTeam = playerFighter?.team ?? 0;
  const outcome = computeSquadOutcome(squad, playerTeam);
  const prevBadges = { ...profile.badges };
  const nextBadges = computeEarnedBadges(squad, playerFighter, prevBadges);
  const newlyEarned = Object.keys(nextBadges).filter((k) => nextBadges[k] && !prevBadges[k]);
  profile.badges = nextBadges;

  if (squad.weekly && outcome.won) {
    const res = { time: Math.round(squad.time * 10) / 10, parries: playerFighter?.personalDeflections ?? 0 };
    const prev = profile.weekly[squad.weekly];
    profile.weekly[squad.weekly] = {
      time: Math.min(prev?.time ?? Infinity, res.time),
      parries: Math.max(prev?.parries ?? 0, res.parries),
    };
  }
  if (!squad.weekly && !squad.ghost && ghostSamples.length >= 20) {
    profile.ghost = ghostSamples.slice();
    profile.ghostWeapon = playerFighter?.weapon === 'bow' ? 'bow' : 'sword';
  }
  const gpEarned = outcome.won ? (outcome.bossDefeated ? 60 : 35) : outcome.draw ? 15 : 10;
  profile.gp += gpEarned;
  syncTrophyOptions();
  saveProfile();

  portal.emit({
    type: outcome.won ? (outcome.bossDefeated ? 'boss_defeated' : 'win') : outcome.draw ? 'draw' : 'loss',
    won: outcome.won,
    bossDefeated: outcome.bossDefeated,
    score: (outcome.won ? 400 : outcome.draw ? 200 : 100) + (squad.deflections || 0) * 30 + (squad.intercepts || 0) * 20,
    gp: gpEarned,
    label: squad.weekly ? 'Défi hebdo 4v4' : squad.ghost ? 'Fantôme 4v4' : 'Arène 4v4',
  });

  // Compute simple MVP by remaining HP + deflections
  const mvpUnit = squad.fighters
    .slice()
    .sort((a, b) => (b.hp + (b.personalDeflections ?? 0) * 25) - (a.hp + (a.personalDeflections ?? 0) * 25))[0];

  showResultsOverlay({
    title: outcome.draw ? tr('post.draw') : outcome.won ? tr('post.victory') : tr('post.defeat'),
    subtitle: tr('post.stats', {
      deflections: squad.deflections || 0,
      combos: squad.combos || 0,
      intercepts: squad.intercepts || 0,
    }),
    durationS: squad.time,
    deflections: playerFighter?.personalDeflections ?? squad.deflections ?? 0,
    intercepts: squad.intercepts ?? 0,
    gpEarned,
    mvp: mvpUnit?.label || 'J1',
    badges: newlyEarned,
    mode: squad.weekly ? 'weekly' : squad.ghost ? 'ghost' : '4v4',
  });
}

function recordCryptVictory() {
  if (game.secretCrypt && game.boss.hp <= 0 && !game.cryptWon) {
    game.cryptWon = true;
    game._portalOutcomeEmitted = true;
    profile.badges.jade = true;
    profile.gp += 65;
    syncTrophyOptions();
    saveProfile();
    portal.emit({ type: 'boss_defeated', won: true, bossDefeated: true, score: 500 + Math.round(Math.max(0, game.hero.hp) * 5), gp: 65, label: 'Gardien de jade vaincu' });
    showResultsOverlay({
      title: tr('post.victory'),
      subtitle: tr('badge.jadeDesc'),
      durationS: game.roundTime,
      deflections: 0,
      intercepts: 0,
      gpEarned: 65,
      mvp: tr('hud.you'),
      badges: ['jade'],
      mode: 'crypt',
    });
    return;
  }
  if (game.cryptStage === undefined || game.boss.hp > 0 || game.cryptWon) return;
  game.cryptWon = true;
  game._portalOutcomeEmitted = true;
  const isFinal = game.cryptStage === cryptEncounters.length - 1;
  const gp = isFinal ? 55 : 25;
  profile.gp += gp;
  if (isFinal) profile.cryptSeals += 1;
  syncPveStyles();
  saveProfile();
  portal.emit({
    type: isFinal ? 'boss_defeated' : 'win',
    won: true,
    bossDefeated: isFinal,
    score: (isFinal ? 450 : 200) + Math.round(Math.max(0, game.hero.hp) * 3),
    gp,
    label: isFinal ? 'Crypte complétée (Sceau)' : `Crypte étage ${game.cryptStage + 1}`,
  });
}

function stepArenaMatch(match, spell) {
  if (match.done) return;
  const secondary = match.partner;
  if (secondary && match.main.pact && match.main.cover > 0) {
    const { hero, boss } = match.main;
    const angle = angleBetween(hero, boss);
    const ally = secondary.hero;
    const dx = hero.x + Math.cos(angle) * 36 - ally.x;
    const dy = hero.y + Math.sin(angle) * 36 - ally.y;
    walk(ally, dx, dy, Math.min(5, Math.hypot(dx, dy)));
  }
  if (secondary && !match.main.pact && !match.final && !resultOf(secondary)) {
    if (match.decision-- <= 0) {
      const snap = duelObservation(secondary);
      const proposed = partnerPolicy ? partnerPolicy(snap) : tacticalPartner(snap, $('partnerOrder').value);
      match.action = normalizeAction(proposed, spell);
      match.decision = Math.round(60 / (Number($('agentRate').value) || 15)) - 1;
    }
    tick(secondary, match.action, TICK_DT);
  }
  const primaryResult = resultOf(match.main);
  const secondaryResult = match.main.pact ? primaryResult : secondary ? resultOf(secondary) : 0;
  if (!primaryResult || (secondary && !match.final && !secondaryResult)) return;
  if (!secondary || match.final || primaryResult === secondaryResult) {
    match.done = true;
    const won = primaryResult === 1;
    const isPactBoss = Boolean(won && match.main.pactStage === 1);
    if (isPactBoss) { profile.pactClears += 1; syncPveStyles(); }
    const gp = won ? (isPactBoss ? 50 : 30) : 5;
    profile.gp += gp;
    saveProfile();
    $('partnerOrderLabel').hidden = true;
    $('queueJoin').disabled = false;
    if (!match.main._portalOutcomeEmitted) {
      match.main._portalOutcomeEmitted = true;
      portal.emit({
        type: won ? (isPactBoss ? 'boss_defeated' : 'win') : 'loss',
        won,
        bossDefeated: isPactBoss,
        score: won ? 300 + Math.round(Math.max(0, match.main.hero.hp) * 3) : 50,
        gp,
        label: match.main.pact ? 'Épreuve du pacte' : 'Duo 2v2',
      });
    }
    showResultsOverlay({
      title: won ? tr('post.victory') : tr('post.defeat'),
      subtitle: match.main.pact ? tr('mode.pact') : tr('mode.2v2'),
      durationS: match.main.roundTime,
      deflections: 0,
      intercepts: 0,
      gpEarned: gp,
      mvp: won ? tr('hud.you') : 'IA',
      badges: [],
      mode: match.main.pact ? 'pact' : '2v2',
    });
    return;
  }
  match.lanes = [primaryResult, secondaryResult];
  $('partnerOrderLabel').hidden = true;
  const survivor = primaryResult === 1 ? match.main.hero : secondary.hero;
  const enemy = primaryResult === 1 ? secondary.boss : match.main.boss;
  game = makeGame('duel');
  game.difficulty = match.main.difficulty;
  Object.assign(game.hero, survivor, { strike: null, dodgeThreat: null, dashLeft: 0 });
  Object.assign(game.boss, enemy, { warning: null, flinch: 0, pushX: 0, pushY: 0, timer: 0.7 });
  match.main = game;
  match.final = true;
  actionTrace = null;
  replay.restart();
}

// --- Replay & VKP1 4v4 ---
function recordSquadReplay(squad) {
  if (!squad || typeof squad.time !== 'number') return;
  const lastFrame = clipFrames.at(-1);
  if (lastFrame && squad.time <= lastFrame.time + 0.049 && (squad.result === null || lastFrame.result !== null)) return;
  const { fighters, shots, effects, time, result, view, variant, insignia } = squad;
  clipFrames.push({
    time,
    result,
    view,
    variant,
    insignia,
    fighters: fighters.map(({ markedBy, buffer, ...unit }) => ({ ...unit, pending: unit.pending ? { ...unit.pending } : null })),
    shots: shots.map(({ source, ...shot }) => ({ ...shot })),
    effects: effects.map((e) => ({ ...e })),
  });
  while (clipFrames.length > 240) clipFrames.shift();
}

function recordCombatAction(input) {
  if (actionTrace && actionTrace.frames.length >= maxTraceFrames) return;
  if (!actionTrace) actionTrace = { version: 1, hz: 60, initial: replaySnapshot(game), frames: [] };
  const { armor, form, skin, weapon } = game.hero;
  actionTrace.frames.push({ input, armor, form, skin, weapon });
}

function seekReplay(time) {
  if (!playback) return;
  const { frames, events } = playback;
  playback.time = Math.max(frames[0].roundTime ?? frames[0].time ?? 0, Math.min(time, frames.at(-1).roundTime ?? frames.at(-1).time ?? 0));
  $('replayTime').value = String(playback.time);
  const marker = events.findLast((ev) => (ev.time ?? ev.t ?? 0) <= playback.time + 0.005);
  updateText('replayLabel', `${playback.time.toFixed(2)} s${marker ? ` · ${marker.label || marker.kind}` : ''}`);
}

function openReplay(session) {
  if (!session?.frames?.length) {
    updateText('vkp1Status', tr('replay.tooShort'));
    return;
  }
  stopAllPlayback();
  keys.clear();
  attack = 0; dash = 0; casting = false; aim = undefined;
  playback = { ...session, time: session.frames[0].roundTime ?? session.frames[0].time ?? 0, running: true };
  $('replayControls').hidden = false;
  $('replayTime').min = String(playback.time);
  $('replayTime').max = String(session.frames.at(-1).roundTime ?? session.frames.at(-1).time ?? 0);
  updateText('playReplay', tr('replay.pause'));
  seekReplay(playback.time);
  setView('match');
}

function openSquadReplay(decoded) {
  if (!decoded?.frames?.length) return;
  stopAllPlayback();
  squadReplayState = {
    decoded,
    time: 0,
    running: true,
    duration: Math.max(0.05, (decoded.frameCount - 1) * (decoded.dt || 0.05)),
  };
  $('replayControls').hidden = false;
  $('replayTime').min = '0';
  $('replayTime').max = String(squadReplayState.duration);
  updateText('playReplay', tr('replay.pause'));
  setView('match');
}

function encodeCurrentReplayVkp1() {
  if (clipFrames.length >= 2) {
    const enc = encodeSquadReplayVkp1(clipFrames, {
      mode: arenaMatch?.squad?.mode ?? '4v4',
      variant: arenaMatch?.squad?.variant ?? $('arenaVariant').value,
      result: arenaMatch?.squad?.result ?? null,
    });
    return enc;
  }
  const session = replay.session();
  if (session.frames.length >= 2) {
    const dualFrames = session.frames.map((f) => ({
      time: f.roundTime,
      fighters: [
        { label: 'Héros', team: 0, weapon: f.hero.weapon, armor: f.hero.armor, form: f.hero.form, x: f.hero.x, y: f.hero.y, angle: f.hero.angle, hp: f.hero.hp },
        { label: 'Boss', team: 1, weapon: 'sword', armor: 'plate', form: 'broad', x: f.boss.x, y: f.boss.y, angle: f.boss.angle, hp: f.boss.hp },
      ],
    }));
    return encodeSquadReplayVkp1(dualFrames, { mode: 'duel', events: session.events });
  }
  return null;
}

function exportVkp1ToBox() {
  try {
    const enc = encodeCurrentReplayVkp1();
    if (!enc) {
      updateText('vkp1Status', tr('replay.tooShort'));
      return null;
    }
    $('vkp1Data').value = enc.envelope;
    updateText('vkp1Status', tr('replay.encoded', { frames: enc.frameCount, bytes: enc.encodedBytes, ratio: enc.ratio.toFixed(2) }));
    return enc;
  } catch (err) {
    updateText('vkp1Status', err?.message || tr('err.replayInvalid'));
    return null;
  }
}

function importVkp1FromString(raw) {
  try {
    const dec = decodeSquadReplayVkp1(raw);
    if (dec.legacy) {
      const tpl = replaySnapshot(game);
      const frames = dec.frames.map((f, i) => ({
        ...tpl,
        roundTime: f.time ?? i * 0.05,
        hero: { ...tpl.hero, ...f.fighters[0] },
        boss: { ...tpl.boss, ...f.fighters[1] },
        effects: [],
        arrows: [],
        cues: [],
      }));
      openReplay({ frames, events: [] });
    } else {
      openSquadReplay(dec);
    }
    updateText('vkp1Status', tr('replay.decoded', { frames: dec.frameCount, fighters: dec.fighterCount }));
  } catch (err) {
    updateText('vkp1Status', err?.message || tr('err.replayInvalid'));
  }
}

async function copyReplayShareLink() {
  const enc = encodeCurrentReplayVkp1();
  if (!enc) {
    updateText('vkp1Status', tr('replay.tooShort'));
    return;
  }
  const url = buildReplayUrl(`${location.origin}${location.pathname}`, enc.envelope);
  $('vkp1Data').value = enc.envelope;
  try {
    await navigator.clipboard.writeText(url);
    updateText('vkp1Status', tr('replay.copied'));
  } catch {
    updateText('vkp1Status', url.slice(0, 120) + '…');
  }
}

function exportActionsJson() {
  if (!actionTrace?.frames?.length) {
    updateText('duelLog', tr('replay.tooShort'));
    return;
  }
  const url = URL.createObjectURL(new Blob([JSON.stringify(actionTrace)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'ashen-duel-actions.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

// --- Tournament ---
function renderTournament() {
  const matches = $('tournamentMatches');
  matches.replaceChildren();
  if (tournament) {
    for (const m of tournament.matches) {
      const row = document.createElement('li');
      row.textContent = `${m.label} · ${m.players.join(' / ')}${m.winner ? ` · ${m.winner}` : ''}`;
      matches.append(row);
    }
  }
  $('tournamentFight').disabled = !tournament || tournament.closed || tournament.running;
  $('tournamentFight').textContent = tournament?.stage === 1 ? 'Jouer la finale' : 'Jouer la demi-finale';
  $('tournamentRegister').disabled = Boolean(tournament && !tournament.closed);
  $('tournamentCancel').disabled = !tournament || tournament.closed;
}

$('tournamentForm').onsubmit = (ev) => {
  ev.preventDefault();
  if (tournament && !tournament.closed) return;
  const name = $('entrantName').value.trim().slice(0, 28);
  if (!name) return;
  const entrants = ['Veilleur cendré', 'Sentinelle de basalte', 'Champion du Colisée'];
  const winner = simulateBracketMatch(entrants[1], entrants[2]);
  tournament = {
    name,
    mode: $('entrantPilot').value,
    stage: 0,
    closed: false,
    running: false,
    matches: [
      { label: 'Demi-finale 1', players: [name, entrants[0]] },
      { label: 'Demi-finale 2 · simulée', players: [entrants[1], entrants[2]], winner },
      { label: 'Finale', players: ['Vainqueur demi-finale 1', winner] },
    ],
  };
  updateText('tournamentStatus', 'Inscription validée.');
  renderTournament();
};
$('tournamentFight').onclick = () => {
  if (!tournament || tournament.closed || tournament.running) return;
  leaveArena();
  stopAllPlayback();
  $('controlMode').value = tournament.mode;
  restart('duel');
  tournament.running = true;
  game.tournamentRound = tournament.stage;
  const hp = tournament.stage === 0 ? 130 : 165;
  Object.assign(game.boss, { hp, maxHp: hp, shownHp: hp });
  setView('match');
  renderTournament();
};
$('tournamentCancel').onclick = () => {
  if (!tournament || tournament.closed) return;
  tournament.closed = true;
  tournament.running = false;
  delete game.tournamentRound;
  renderTournament();
};

function recordTournamentResult(g) {
  if (!tournament?.running || g.tournamentRound !== tournament.stage || (g.hero.hp && g.boss.hp)) return;
  const won = g.boss.hp <= 0;
  const match = tournament.matches[tournament.stage === 0 ? 0 : 2];
  match.winner = match.players[won ? 0 : 1];
  tournament.running = false;
  delete g.tournamentRound;
  if (tournament.stage === 0) {
    tournament.matches[2].players[0] = match.winner;
    if (!won) {
      tournament.matches[2].label = 'Finale · simulée';
      tournament.matches[2].winner = simulateBracketMatch(...tournament.matches[2].players);
    }
  }
  if (won && tournament.stage === 0) tournament.stage = 1;
  else tournament.closed = true;
  updateText('tournamentStatus', !won ? 'Éliminé.' : tournament.closed ? 'Tournoi remporté !' : 'Qualifié pour la finale !');
  renderTournament();
}

// --- Input: Keyboard, Pointer, Touch Pad ---
const pressed = (...codes) => Number(codes.some((c) => keys.has(c)));
function handleKey(event, down) {
  const code = event.code;
  if (code === 'Escape' && down && !event.repeat && isAnyModalOpen()) {
    event.preventDefault();
    closeAllModals();
    return;
  }
  if (document.body.dataset.view !== 'match' || isAnyModalOpen()) return;
  if (down && (playback || squadReplayState || event.target.matches?.('select,input,textarea'))) return;
  if ((code === 'KeyT' || code === 'Escape') && arenaMatch?.squad && down && !event.repeat) {
    event.preventDefault();
    targetCommand = code === 'KeyT' ? { lock: true } : { unlock: true };
    return;
  }
  if (code === 'KeyG' && down && !event.repeat && (game.hub || canEnterSecret(game))) {
    event.preventDefault();
    if (game.hub) enterWorldGate();
    else enterSecret();
    return;
  }
  if (!['KeyW', 'KeyZ', 'KeyA', 'KeyQ', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyF', 'KeyE', 'KeyC', 'ShiftLeft', 'ShiftRight'].includes(code)) return;
  event.preventDefault();
  if (down) {
    audio.unlock();
    keys.add(code);
    if (!event.repeat) {
      if (code === 'Space') { attack = 0.16; advanceFtue('attack'); }
      if (code === 'KeyF') casting = true;
      if (code === 'KeyE') { pressParry = true; advanceFtue('parry'); }
      if (code === 'KeyC') pressCover = true;
      if (code === 'ShiftLeft' || code === 'ShiftRight') { dash = 0.14; advanceFtue('dash'); }
      if (['KeyW', 'KeyZ', 'KeyA', 'KeyQ', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
        advanceFtue('move');
      }
    }
  } else {
    keys.delete(code);
  }
}
window.addEventListener('keydown', (e) => handleKey(e, true));
window.addEventListener('keyup', (e) => handleKey(e, false));

const pad = $('pad');
let joystick = null;
let stickOrigin = null;
function releaseStick() {
  joystick = null;
  stickOrigin = null;
  touch = { x: 0, y: 0 };
  Object.assign(pad.style, { left: '', top: '', bottom: '' });
  $('knob').style.transform = '';
}
function startStick(event, owner, origin) {
  if (joystick !== null) return;
  audio.unlock();
  event.preventDefault();
  joystick = event.pointerId;
  stickOrigin = origin;
  owner.setPointerCapture(event.pointerId);
  movePad(event);
}
function movePad(event) {
  if (joystick !== event.pointerId || !stickOrigin) return;
  const dx = event.clientX - stickOrigin.x;
  const dy = event.clientY - stickOrigin.y;
  const length = Math.hypot(dx, dy);
  const radius = Math.max(18, pad.getBoundingClientRect().width * stickRadius);
  const mag = Math.max(0, Math.min(1, (length / radius - 0.12) / 0.88));
  touch = length ? { x: (dx / length) * mag, y: (dy / length) * mag } : { x: 0, y: 0 };
  $('knob').style.transform = `translate(${touch.x * 28}px,${touch.y * 28}px)`;
  if (mag > 0.25) advanceFtue('move');
}
pad.onpointerdown = (ev) => {
  if (playback || squadReplayState || $('controlMode').value === 'agent') return;
  const r = pad.getBoundingClientRect();
  startStick(ev, pad, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
};
canvas.onpointerdown = (ev) => {
  if (document.body.dataset.view !== 'match' || isAnyModalOpen()) return;
  if (playback || squadReplayState || $('controlMode').value === 'agent') return;
  audio.unlock();
  const rect = canvas.getBoundingClientRect();
  if (ev.pointerType === 'touch' && $('stickMode').value === 'floating' && ev.clientX < rect.left + rect.width * 0.38 && ev.clientY > rect.top + rect.height * 0.52) {
    startStick(ev, canvas, { x: ev.clientX, y: ev.clientY });
    return;
  }
  aim = unprojectDuelPoint(((ev.clientX - rect.left) * 768) / rect.width, ((ev.clientY - rect.top) * 512) / rect.height, cameraMode);
  const squad = arenaMatch?.squad;
  if (squad) {
    const selected = squad.fighters
      .filter((u) => u.hp > 0 && u.team !== game.hero.team)
      .sort((a, b) => Math.hypot(a.x - aim.x, a.y - 48 - aim.y) - Math.hypot(b.x - aim.x, b.y - 48 - aim.y))[0];
    if (selected && Math.hypot(selected.x - aim.x, selected.y - 48 - aim.y) < (ev.pointerType === 'touch' ? 42 : 31)) {
      targetCommand = { pick: selected.label };
      if (ev.pointerType === 'touch') return;
    }
    if (ev.pointerType === 'touch') return;
  }
  attack = 0.24;
  advanceFtue('attack');
};
for (const node of [canvas, pad]) {
  node.onpointermove = movePad;
  node.onlostpointercapture = (ev) => { if (ev.pointerId === joystick) releaseStick(); };
  node.onpointercancel = node.onlostpointercapture;
}

// Uniform action button binding (touch acts immediately on pointerdown, click avoids double-fire)
for (const [id, fn] of [
  ['attack', () => { attack = 0.17; advanceFtue('attack'); }],
  ['cast', () => { casting = true; }],
  ['dash', () => { dash = 0.14; advanceFtue('dash'); }],
  ['parry', () => { pressParry = true; advanceFtue('parry'); }],
  ['squadCover', () => { pressCover = true; }],
  ['lockTarget', () => { targetCommand = { lock: true }; }],
]) {
  const btn = $(id);
  btn.onpointerdown = (ev) => {
    audio.unlock();
    if (ev.pointerType === 'touch' && !playback && !squadReplayState && $('controlMode').value === 'human') fn();
  };
  btn.onclick = (ev) => {
    audio.unlock();
    if (ev?.pointerType !== 'touch' && !playback && !squadReplayState) fn();
  };
}

// --- Lobby & HUD Controls ---
$('langSelect').onchange = () => applyLanguage($('langSelect').value);
$('audioMenuBtn').onclick = () => {
  const pop = $('audioPopover');
  const next = pop.hidden;
  pop.hidden = !next;
  $('audioMenuBtn').setAttribute('aria-expanded', String(next));
};
$('openLabBtn').onclick = () => openModal('modalOptions');
$('openOptionsMenu')?.addEventListener('click', () => openModal('modalOptions'));
$('openOnlineModal')?.addEventListener('click', () => {
  openModal('modalOnline');
  net.probeHealth(false).catch(() => {});
});
$('openModesModal')?.addEventListener('click', () => openModal('modalModes'));
$('openArmoryModal')?.addEventListener('click', () => openModal('modalArmory'));

for (const el of document.querySelectorAll('[data-close-modal]')) {
  el.addEventListener('click', closeAllModals);
}
for (const btn of document.querySelectorAll('[data-opt-tab]')) {
  btn.addEventListener('click', () => setOptionsTab(btn.dataset.optTab));
}
for (const card of document.querySelectorAll('[data-armory-target][data-armory-value]')) {
  card.addEventListener('click', () => {
    const sel = $(card.dataset.armoryTarget);
    if (!sel || card.disabled) return;
    sel.value = card.dataset.armoryValue;
    sel.dispatchEvent(new Event('change'));
    syncArmoryCards();
  });
}

$('ftueBtn').onclick = startFtueTutorial;
$('ftueSkip').onclick = skipFtue;

$('sfxVolume').value = String(Math.round(profile.audio.fx * 100));
$('musicVolume').value = String(Math.round(profile.audio.music * 100));
updateText('sfxVolumeVal', `${Math.round(profile.audio.fx * 100)}%`);
updateText('musicVolumeVal', `${Math.round(profile.audio.music * 100)}%`);
$('soundOn').checked = profile.audio.soundOn;
$('musicOn').checked = profile.audio.musicOn;
$('hapticsOn').checked = profile.audio.hapticsOn;

$('sfxVolume').oninput = () => {
  const v = Number($('sfxVolume').value) / 100;
  profile.audio.fx = v;
  updateText('sfxVolumeVal', `${Math.round(v * 100)}%`);
  audio.setVolumes({ fx: v });
};
$('musicVolume').oninput = () => {
  const v = Number($('musicVolume').value) / 100;
  profile.audio.music = v;
  updateText('musicVolumeVal', `${Math.round(v * 100)}%`);
  audio.setVolumes({ music: v });
};
$('soundOn').onchange = () => { profile.audio.soundOn = $('soundOn').checked; audio.setMuted(!profile.audio.soundOn); audio.unlock(); saveProfile(); };
$('musicOn').onchange = () => { profile.audio.musicOn = $('musicOn').checked; audio.setMusic(profile.audio.musicOn); audio.unlock(); saveProfile(); };
$('hapticsOn').onchange = () => { profile.audio.hapticsOn = $('hapticsOn').checked; saveProfile(); };
$('hudMuteBtn').onclick = () => {
  const muteNow = !audio.isMuted();
  profile.audio.soundOn = !muteNow;
  profile.audio.musicOn = !muteNow;
  $('soundOn').checked = !muteNow;
  $('musicOn').checked = !muteNow;
  audio.setMuted(muteNow);
  audio.setMusic(!muteNow);
  if (!muteNow) audio.unlock();
  updateText('hudMuteBtn', muteNow ? '🔇' : '🔊');
  saveProfile();
};

// Primary lobby play CTAs
$('play4v4').onclick = () => {
  if (!profile.ftueDone) {
    ftueActive = true;
    ftueIndex = 0;
    updateFtueUI();
  }
  startLocalMatch('4v4');
};
$('play1v1').onclick = () => startLocalMatch('1v1');
$('play2v2').onclick = () => startLocalMatch('2v2');
$('playHub').onclick = startHub;
$('playCrypt').onclick = () => startCrypt(0);
$('playPact').onclick = () => startPact(0);
$('weeklyStart').onclick = startWeekly;
$('ghostStart').onclick = startGhost;
$('parryDrill').onclick = startParryDrill;

$('playOnline').onclick = async () => {
  audio.unlock();
  await net.joinQueue($('onlineFormat').value, getSelectedLoadout());
};
$('networkQueue').onclick = async () => {
  audio.unlock();
  await net.joinQueue($('onlineFormat').value, getSelectedLoadout());
};
$('hostRoom').onclick = async () => {
  audio.unlock();
  await net.createRoom(getSelectedLoadout(), $('onlineFormat').value, $('onlineTeam').value);
};
$('joinRoom').onclick = async () => {
  audio.unlock();
  await net.joinRoom($('roomCode').value, getSelectedLoadout(), $('onlineTeam').value);
};
$('startRoom').onclick = () => net.startRoom();
$('leaveRoom').onclick = () => { net.leave(); $('roomInvite').hidden = true; $('startRoom').hidden = true; $('leaveRoom').hidden = true; };
$('roomInvite').onclick = async () => {
  if (!net.room?.code) return;
  const u = new URL(location.href);
  u.search = '';
  u.searchParams.set('salon', net.room.code);
  u.searchParams.set('equipe', $('onlineTeam').value);
  try { await navigator.clipboard.writeText(u.href); updateText('networkStatus', tr('net.inviteCopied')); }
  catch { updateText('networkStatus', u.href); }
};
$('reconnectCancel').onclick = () => { net.leave(); $('reconnectBanner').hidden = true; };

// Match context & HUD buttons
$('btnPauseLobby').onclick = () => { leaveArena(); stopAllPlayback(); setView('lobby'); };
$('hudResetBtn').onclick = () => {
  if (arenaMatch?.online) return;
  if (arenaMatch?.squad?.weekly) return startWeekly();
  if (arenaMatch?.squad?.ghost) return startGhost();
  if (arenaMatch?.squad) return startLocalMatch('4v4');
  if (arenaMatch?.partner) return startLocalMatch(game.pact ? '2v2' : '2v2');
  if (game.secretCrypt) return enterSecret(true);
  if (game.cryptStage !== undefined) return startCrypt(game.cryptStage);
  if (game.trainingParry) return startParryDrill();
  startLocalMatch(game.hub ? '4v4' : '1v1');
};
$('worldEnter').onclick = enterWorldGate;
$('worldReturn').onclick = startHub;
$('cryptNext').onclick = () => {
  if (!game.cryptWon) return;
  if (game.secretCrypt || game.cryptStage + 1 >= cryptEncounters.length) startHub();
  else startCrypt(game.cryptStage + 1);
};
$('cryptSecret').onclick = () => enterSecret(false);
$('pactNext').onclick = () => { if (game.pactStage === 0 && game.boss.hp === 0) startPact(1); };

$('coverAlly').onclick = () => {
  const lbl = $('coverTarget').value;
  companionCommand = { cover: true, protect: lbl === 'self' ? undefined : lbl };
};
$('focusAlly').onclick = () => { companionCommand = { order: 'focus' }; };
$('retreatAlly').onclick = () => { companionCommand = { order: 'retreat' }; };

// Loadout bindings (only before match start; never hot-swap online!)
for (const slot of ['form', 'armor', 'weapon', 'skin']) {
  $(slot).onchange = () => { if (!arenaMatch?.squad && !arenaMatch?.online) equip(game.hero, slot, $(slot).value); };
}
$('pveStyle').onchange = () => { profile.pveStyle = $('pveStyle').value; syncPveStyles(); saveProfile(); };
$('trophySkin').onchange = () => {
  profile.trophy = selectedTrophy();
  saveProfile();
  if (arenaMatch?.squad && !arenaMatch.online) arenaMatch.squad.insignia = profile.trophy;
};
$('cameraMode').onchange = () => { cameraMode = $('cameraMode').value; };
$('practiceSpeed').onchange = () => { practiceSpeed = Number($('practiceSpeed').value) || 1; };
$('stickSensitivity').onchange = () => { stickRadius = Number($('stickSensitivity').value) || 0.35; };
$('stickMode').onchange = releaseStick;
$('contrastOn').onchange = () => document.body.classList.toggle('high-contrast', $('contrastOn').checked);
$('minimalOn').onchange = () => document.body.classList.toggle('minimal-hud', $('minimalOn').checked);
$('frameStats').onchange = () => { $('performanceLabel').hidden = !$('frameStats').checked; metrics.reset(); };
$('torchAngle').oninput = drawTorchComparison;
$('torchHeat').oninput = drawTorchComparison;
$('torchLab').ontoggle = () => { if ($('torchLab').open) drawTorchComparison(); };

// Replay & VKP1 buttons
$('openReplay').onclick = () => openReplay(replay.session());
$('pactHighlight').onclick = () => {
  const session = replay.session();
  const marker = session.events.findLast((ev) => ['Orbe déviée', 'Interception du Veilleur', 'Orbe bloquée'].includes(ev.label));
  if (!marker) return;
  const frames = session.frames.filter((f) => f.roundTime >= marker.time - 2 && f.roundTime <= marker.time + 2);
  if (frames.length > 1) openReplay({ frames, events: session.events });
};
$('closeReplay').onclick = () => { stopAllPlayback(); if (!arenaMatch) setView('lobby'); };
$('squadReplayClose').onclick = stopAllPlayback;
$('replayTime').oninput = () => {
  const tVal = Number($('replayTime').value);
  if (squadReplayState) squadReplayState.time = tVal;
  else seekReplay(tVal);
};
$('playReplay').onclick = () => {
  if (squadReplayState) {
    squadReplayState.running = !squadReplayState.running;
    updateText('playReplay', squadReplayState.running ? tr('replay.pause') : tr('replay.play'));
    return;
  }
  if (!playback) return;
  if (!playback.running && playback.time >= (playback.frames.at(-1).roundTime ?? 0)) seekReplay(playback.frames[0].roundTime ?? 0);
  playback.running = !playback.running;
  updateText('playReplay', playback.running ? tr('replay.pause') : tr('replay.play'));
};
$('nextReplayEvent').onclick = () => {
  if (!playback) return;
  const m = playback.events.find((ev) => ev.time > playback.time + 0.01);
  if (m) seekReplay(m.time);
};
$('squadReplay').onclick = () => {
  if (clipFrames.length < 2) { updateText('vkp1Status', tr('replay.tooShort')); return; }
  clipPlayback = { frames: clipFrames.slice(), start: null };
  $('squadReplayClose').hidden = false;
  setView('match');
};
$('squadExport').onclick = () => {
  if (clipPlayback || clipFrames.length < 2) { updateText('vkp1Status', tr('replay.tooShort')); return; }
  const out = document.createElement('canvas');
  out.width = 540; out.height = 960;
  if (!globalThis.MediaRecorder || !out.captureStream) { updateText('vkp1Status', tr('replay.videoUnsupported')); return; }
  try {
    const stream = out.captureStream(25);
    const mime = ['video/mp4', 'video/webm;codecs=vp8', 'video/webm'].find((tp) => MediaRecorder.isTypeSupported(tp));
    const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    const chunks = [];
    recorder.ondataavailable = (ev) => { if (ev.data.size) chunks.push(ev.data); };
    recorder.onstop = () => {
      if (!chunks.length) return;
      const type = recorder.mimeType || 'video/webm';
      const url = URL.createObjectURL(new Blob(chunks, { type }));
      const link = document.createElement('a');
      link.href = url; link.download = `ashen-4v4-vertical.${type.includes('mp4') ? 'mp4' : 'webm'}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    };
    clipRecord = { pen: out.getContext('2d'), recorder, stream };
    clipPlayback = { frames: clipFrames.slice(), start: null };
    $('squadReplayClose').hidden = false;
    setView('match');
    recorder.start();
  } catch {
    stopAllPlayback();
    updateText('vkp1Status', tr('replay.videoUnsupported'));
  }
};
$('exportVkp1').onclick = exportVkp1ToBox;
$('importVkp1').onclick = () => importVkp1FromString($('vkp1Data').value);
$('copyReplayUrl').onclick = copyReplayShareLink;
$('exportActions').onclick = exportActionsJson;

// Local queue controls in Advanced Drawer
$('queueJoin').onclick = () => {
  const fmt = $('queueFormat').value;
  $('queueJoin').disabled = true;
  $('queueLeave').disabled = false;
  queueTimer = setTimeout(() => {
    queueTimer = null;
    startLocalMatch(fmt === 'solo' ? '1v1' : fmt === 'duo' ? '2v2' : '4v4');
  }, 250);
};
$('queueLeave').onclick = () => { leaveArena(); setView('lobby'); };

// Results Overlay buttons
$('resPlayAgain').onclick = () => {
  const mode = lastResultsContext?.mode || '4v4';
  if (mode === 'weekly') startWeekly();
  else if (mode === 'ghost') startGhost();
  else if (mode === 'crypt') startCrypt(0);
  else if (mode === 'pact') startPact(0);
  else if (mode === '2v2') startLocalMatch('2v2');
  else if (mode === '1v1' || mode === 'duel') startLocalMatch('1v1');
  else startLocalMatch('4v4');
};
$('resOpenVkp1').onclick = () => {
  const enc = exportVkp1ToBox();
  if (enc) importVkp1FromString(enc.envelope);
};
$('resCopyReplayLink').onclick = copyReplayShareLink;
$('resExportActions').onclick = exportActionsJson;
$('resLobby').onclick = () => { leaveArena(); stopAllPlayback(); setView('lobby'); };

// --- Audio & Input Lifecycle Hygiene (stops interval & pauses network inputs when hidden!) ---
document.addEventListener('visibilitychange', () => {
  metrics.reset();
  if (document.hidden) {
    audio.suspend();
    keys.clear();
    attack = 0; dash = 0; casting = false; aim = undefined;
    releaseStick();
  }
});
window.addEventListener('blur', () => {
  audio.suspend();
  keys.clear();
  attack = 0; dash = 0; casting = false;
  releaseStick();
});
window.addEventListener('pagehide', () => audio.suspend());

// --- Live Silent Attract Mode for Title Screen ---
const ATTRACT_VARIANTS = ['standard', 'embers', 'pillars'];
let attractSeed = 77;
let attractGame = makeGame('duel');
let attractSquad = createSquadMatch({
  mode: '4v4',
  variant: 'standard',
  seed: attractSeed,
  practice: true,
  randomizePositions: true,
});
let attractElapsed = 0;
let attractResetTimer = 0;

// --- Main 60 Hz Fixed-Step Simulation & Render Loop ---
let last = performance.now();
let elapsed = 0;

function frame(now) {
  if (document.hidden) {
    last = now;
    requestAnimationFrame(frame);
    return;
  }
  const delta = Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = now;

  if (document.body.dataset.view === 'lobby') {
    const quiet = Boolean(motionQuery?.matches || $('calmEffects').checked);
    if (!quiet) {
      attractElapsed += delta;
      attractGame.clock += delta;
      while (attractElapsed >= TICK_DT) {
        if (attractSquad.result === null) {
          stepSquad(attractSquad, {}, [], 'arcane', TICK_DT, {});
        } else {
          attractResetTimer += TICK_DT;
          if (attractResetTimer >= 1.8) {
            attractResetTimer = 0;
            attractSeed += 1;
            const nextVar = ATTRACT_VARIANTS[attractSeed % ATTRACT_VARIANTS.length];
            attractSquad = createSquadMatch({
              mode: '4v4',
              variant: nextVar,
              seed: attractSeed,
              practice: true,
              randomizePositions: true,
            });
          }
        }
        attractElapsed -= TICK_DT;
      }
    }
    attractGame.hero = attractSquad.fighters[0] ?? attractGame.hero;
    render(attractGame, attractSquad, { attract: true });
    requestAnimationFrame(frame);
    return;
  }

  if (squadReplayState) {
    const sr = squadReplayState;
    if (sr.running) {
      sr.time += delta;
      if (sr.time >= sr.duration) { sr.time = sr.duration; sr.running = false; updateText('playReplay', tr('replay.play')); }
      $('replayTime').value = String(sr.time);
    }
    const idx = Math.min(sr.decoded.frames.length - 1, Math.max(0, Math.floor(sr.time / (sr.decoded.dt || 0.05))));
    const rf = sr.decoded.frames[idx];
    const sq = {
      mode: sr.decoded.mode,
      variant: sr.decoded.variant,
      time: rf.time,
      result: sr.decoded.result,
      view: rf.fighters[0]?.label ?? 'J1',
      insignia: 'none',
      fighters: rf.fighters,
      shots: [],
      effects: [],
    };
    render({ ...game, mode: 'duel', hub: false, clock: rf.time, hero: rf.fighters[0] }, sq);
    updateText('replayLabel', `VKP1 4v4 · ${sr.time.toFixed(2)} / ${sr.duration.toFixed(2)} s`);
    requestAnimationFrame(frame);
    return;
  }

  if (clipPlayback) {
    clipPlayback.start ??= now;
    const cTime = clipPlayback.frames[0].time + (now - clipPlayback.start) / 1000;
    const shot = clipPlayback.frames.findLast((item) => item.time <= cTime) ?? clipPlayback.frames[0];
    const heroUnit = shot.fighters.find((u) => u.label === shot.view) ?? shot.fighters[0];
    render({ ...game, mode: 'duel', hub: false, clock: shot.time, hero: heroUnit }, shot);
    if (clipRecord) {
      const out = clipRecord.pen;
      out.fillStyle = '#111018'; out.fillRect(0, 0, 540, 960);
      out.drawImage(canvas, 0, 300, 540, 360);
      out.fillStyle = '#f4ded0'; out.font = 'bold 38px Georgia'; out.textAlign = 'center';
      out.fillText('ASHEN VEIL', 270, 232);
      out.font = '22px system-ui'; out.fillText('Colisée · 4v4', 270, 735);
    }
    if (cTime >= clipPlayback.frames.at(-1).time + 0.1) stopAllPlayback();
    requestAnimationFrame(frame);
    return;
  }

  if (playback) {
    if (playback.running) {
      seekReplay(playback.time + delta);
      if (playback.time >= (playback.frames.at(-1).roundTime ?? 0)) {
        playback.running = false;
        updateText('playReplay', tr('replay.play'));
      }
    }
    render(replayFrameAt(playback.frames, playback.time));
    requestAnimationFrame(frame);
    return;
  }

  if (impactFreeze > 0) {
    impactFreeze = Math.max(0, impactFreeze - delta);
    render();
    requestAnimationFrame(frame);
    return;
  }

  elapsed += delta * practiceSpeed;
  if ($('frameStats').checked) {
    metrics.note(now);
    if (now >= nextMetrics) {
      updateText('performanceLabel', metrics.label());
      nextMetrics = now + 600;
    }
  }

  while (elapsed >= TICK_DT) {
    const x = pressed('KeyD', 'ArrowRight') - pressed('KeyQ', 'KeyA', 'ArrowLeft') + touch.x;
    const y = pressed('KeyS', 'ArrowDown') - pressed('KeyW', 'KeyZ', 'ArrowUp') + touch.y;

    if (game.hub) {
      stepWorld(game, x, y, TICK_DT);
      pressParry = false; pressCover = false; casting = false; castBuffer = 0; attack = 0; dash = 0;
      elapsed -= TICK_DT;
      continue;
    }

    const { hero } = game;
    const { swordXP, bowXP, x: beforeX, y: beforeY } = hero;
    const canAttack = hero.attack <= TICK_DT && hero.dashLeft <= TICK_DT;
    const canDash = hero.dash <= TICK_DT;
    if (casting) castBuffer = 0.16;
    const spellBefore = hero.spellCooldown;
    const spell = arenaMatch?.squad?.weekly ? 'arcane' : $('spell').value;
    const human = normalizeAction(
      {
        x, y,
        attack: attack > 0 || keys.has('Space'),
        dash: dash > 0 || Boolean(pressed('ShiftLeft', 'ShiftRight')),
        cast: castBuffer > 0 || keys.has('KeyF'),
        parry: pressParry,
        guard: $('guard').value,
        cover: pressCover,
        aim,
      },
      spell,
    );

    const squad = arenaMatch?.squad;
    if (squad) {
      if (arenaMatch.online) {
        recoil = Math.max(0, recoil - 0.75);
        // Send sanitized input ONLY — never loadout, paused automatically when document.hidden!
        net.sendInput({
          x: human.x,
          y: human.y,
          attack: human.attack,
          parry: Boolean(human.parry),
          guard: $('guard').value,
          dash: human.dash,
          cast: Boolean(human.cast),
          spell,
          aim: human.aim,
          lock: targetCommand?.lock ? 'next' : targetCommand?.unlock ? 'clear' : targetCommand?.pick,
          command: companionCommand?.order || (companionCommand?.cover ? 'cover' : undefined),
          protect: companionCommand?.protect,
        });
        targetCommand = null; companionCommand = null;
        pressParry = false; pressCover = false; casting = false; castBuffer = 0; attack = 0; dash = 0;
        elapsed -= TICK_DT;
        continue;
      }

      if (squad.result === null) {
        const command = { ...human, ...targetCommand, ...companionCommand };
        const assisted = assistPlayerAction(squad, command, $('assistMode').value);
        stepSquad(squad, assisted, squadPads(), spell, TICK_DT, squad.weekly ? { J1: assisted } : null);
        // Record ghost behavior samples during non-weekly, non-ghost local 4v4
        if (!squad.weekly && !squad.ghost && $('assistMode').value === 'off' && ghostSamples.length < 600 && Math.floor(squad.time * 5) > ghostSamples.length) {
          const u = squad.fighters[0];
          const tgt = squad.fighters.filter((e) => e.hp > 0 && e.team !== u.team).sort((a, b) => distance(u, a) - distance(u, b))[0];
          if (tgt && u.hp > 0) {
            const ang = angleBetween(u, tgt);
            const dx = Math.cos(ang);
            const dy = Math.sin(ang);
            ghostSamples.push({
              ...ghostObservation(u, tgt, squad),
              forward: command.x * dx + command.y * dy,
              side: command.y * dx - command.x * dy,
              attack: command.attack,
              dash: command.dash,
              cast: command.cast,
              parry: command.parry,
            });
          }
        }
        recordSquadReplay(squad);
        for (const cue of squad.cues) playSquadCue(cue, squad.view);
        if (squad.result !== null) recordSquadOutcome(squad);
      }
      companionCommand = null; targetCommand = null;
      recoil = Math.max(0, recoil - 0.75);
      game.clock = squad.time;
      pressParry = false; pressCover = false; casting = false;
      castBuffer = hero.spellCooldown > spellBefore ? 0 : Math.max(0, castBuffer - TICK_DT);
      attack = canAttack && hero.attack > TICK_DT ? 0 : Math.max(0, attack - TICK_DT);
      dash = canDash && hero.dash > TICK_DT ? 0 : Math.max(0, dash - TICK_DT);
      if (!attack) aim = undefined;
      elapsed -= TICK_DT;
      continue;
    }

    if ($('controlMode').value === 'agent') {
      if (agentWait-- <= 0) {
        agentAction = normalizeAction(practiceAgent(duelObservation(game)), spell);
        agentWait = Math.round(60 / (Number($('agentRate').value) || 15)) - 1;
      }
    }
    const input = $('controlMode').value === 'agent' ? agentAction : human;
    if (game.hero.hp > 0 && game.boss.hp > 0 && (game.started || input.x || input.y || input.attack || input.cast || input.dash)) {
      recordCombatAction(input);
    }
    tick(game, input, TICK_DT);
    recordCryptVictory();
    pressParry = false; pressCover = false; casting = false;
    castBuffer = game.hero.spellCooldown > spellBefore ? 0 : Math.max(0, castBuffer - TICK_DT);
    recordTournamentResult(game);
    if (arenaMatch) stepArenaMatch(arenaMatch, spell);
    recoil = Math.max(0, recoil - 0.75);
    for (const ev of game.cues) feedback(ev);
    review.record(game);
    replay.record(game);
    if (game.cues.length) updateText('duelLog', review.text() || 'Aucun événement.');
    if (hero.moving && !hero.dashLeft) {
      stepTravel += Math.hypot(hero.x - beforeX, hero.y - beforeY);
      if (stepTravel >= 29) { audio.play('step'); stepTravel -= 29; }
    }
    attack = canAttack && !hero.dashLeft ? 0 : Math.max(0, attack - TICK_DT);
    dash = canDash ? 0 : Math.max(0, dash - TICK_DT);
    if (!attack) aim = undefined;
    if (hero.swordXP !== swordXP || hero.bowXP !== bowXP) {
      profile.swordXP = hero.swordXP;
      profile.bowXP = hero.bowXP;
      saveProfile();
    }
    elapsed -= TICK_DT;
    if (impactFreeze > 0) { elapsed = 0; break; }
  }

  render();
  requestAnimationFrame(frame);
}

// --- Public Replay API hook ---
window.__ASHEN_REPLAY_API__ = {
  getSession: () => replay.session(),
  openSession: (s) => openReplay(s),
  getSquadFrames: () => clipFrames.slice(),
  openSquadReplay: (enc) => importVkp1FromString(enc),
  makeTemplate: () => replaySnapshot(game),
  pausePlayback: () => {
    if (playback) playback.running = false;
    if (squadReplayState) squadReplayState.running = false;
  },
};

// --- Bootstrap ---
syncPveStyles();
syncTrophyOptions();
syncArmoryCards();
applyLanguage(currentLang);
hydrateSkinsFromStore();
drawTorchComparison();

// Single /health probe on boot (2000 ms timeout, zero retry spam!)
net.probeHealth(false).catch(() => {});

// Auto-handle ?replay= share link or ?salon= invite link
try {
  const replayParam = parseReplayParam(location.search);
  if (replayParam) {
    importVkp1FromString(replayParam);
  } else {
    const params = new URLSearchParams(location.search);
    const code = params.get('salon');
    if (/^[A-Z0-9]{6}$/i.test(code ?? '')) {
      $('roomCode').value = code.toUpperCase();
      if (params.get('equipe') === 'B') $('onlineTeam').value = 'B';
    }
  }
} catch {
  // Ignore malformed query parameters.
}

requestAnimationFrame(frame);
