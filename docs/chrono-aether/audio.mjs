// CHRONO AETHER — Hybrid Symphonic OST, Japanese Voice-Over & Web Audio Synthesizer
// Dual-deck crossfading MP3 OST playback (with graceful procedural WebAudio fallback),
// cached single-channel Japanese VO playback with automatic smooth OST ducking,
// plus algorithmic stereo concert-hall reverb, DynamicsCompressor master bus,
// warm detuned string pads, choir formants, pipe organ drawbars, brass, reeds,
// harps, clockwork percussion, and layered SFX. 100% Node-safe.

import {
  createFoleySynth,
  FOLEY_PRESETS,
  generateHallImpulse as generateFoleyHallImpulse,
} from '../engine/foley-synth.mjs';
import {
  createDynamicMusicDirector,
  synthesizeKarplusStrong,
  synthesizeModalBar,
  computeBinauralPan,
  MUSIC_SCALES,
} from '../engine/music-dsp.mjs';

const OST_TRACKS = {
  title: './assets/ost/01-prelude-sevenfold.mp3',
  prelude: './assets/ost/01-prelude-sevenfold.mp3',
  zeal: './assets/ost/02-zeal-lindblum.mp3',
  sky: './assets/ost/03-epoch-sky-sea.mp3',
  mist: './assets/ost/04-mist-elegy.mp3',
  magitek: './assets/ost/05-mako-ash.mp3',
  battle: './assets/ost/06-clash-of-eras.mp3',
  farplane: './assets/ost/07-hollow-architect.mp3',
  ruin: './assets/ost/07-hollow-architect.mp3',
  boss: './assets/ost/07-hollow-architect.mp3',
  victory: './assets/ost/08-victory-dawn.mp3',
};

const SYNTH_MODE_MAP = {
  title: 'zeal',
  prelude: 'zeal',
  zeal: 'zeal',
  sky: 'zeal',
  mist: 'mist',
  magitek: 'magitek',
  farplane: 'farplane',
  battle: 'battle',
  ruin: 'ruin',
  boss: 'ruin',
  victory: 'zeal',
};

const OST_CROSSFADE_MS = 1100;
const OST_DUCK_RATIO = 0.38;
const OST_DUCK_DOWN_MS = 180;
const OST_DUCK_UP_MS = 420;
const DEFAULT_MUSIC_VOLUME = 0.72;
const DEFAULT_VOICE_VOLUME = 0.95;

function clamp01(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function resolveVoiceUrl(voiceId) {
  const raw = String(voiceId || '').trim();
  if (!raw) return '';
  if (/^(https?:\/\/|\/|\.\/|\.\.\/)/.test(raw)) return raw;
  return raw.toLowerCase().endsWith('.mp3')
    ? `./assets/voice/${raw}`
    : `./assets/voice/${raw}.mp3`;
}

function resolveOstUrl(modeOrUrl) {
  const key = String(modeOrUrl || '').trim();
  if (!key) return null;
  if (OST_TRACKS[key]) return { mode: key, url: OST_TRACKS[key] };
  if (/^(https?:\/\/|\/|\.\/|\.\.\/)/.test(key) || /\.(mp3|ogg|m4a|wav)$/i.test(key)) {
    return { mode: key, url: key };
  }
  return null;
}

const SCALES = {
  zeal: [261.63, 293.66, 329.63, 369.99, 392.00, 440.00, 493.88, 523.25],     // C Lydian
  mist: [220.00, 246.94, 261.63, 293.66, 329.63, 369.99, 392.00, 440.00],     // A Dorian
  magitek: [196.00, 220.00, 233.08, 261.63, 293.66, 311.13, 349.23, 392.00],  // G Minor
  farplane: [261.63, 311.13, 349.23, 392.00, 466.16, 523.25, 622.25, 698.46], // C Minor9
  battle: [293.66, 329.63, 349.23, 440.00, 466.16, 523.25, 587.33, 659.25],   // D Minor
  ruin: [220.00, 233.08, 277.18, 293.66, 329.63, 349.23, 415.30, 440.00],     // A Phrygian Dominant
};

const TEMPO_MS = {
  zeal: 245,
  mist: 285,
  magitek: 190,
  farplane: 320,
  battle: 155,
  ruin: 170,
};

// Chord voicings per mode (4-bar cycles, 8 steps per bar = 32-step phrases)
const ZEAL_CHORDS = [
  { bass: 130.81, pad: [261.63, 329.63, 392.00, 493.88, 587.33], arp: [261.63, 329.63, 392.00, 493.88, 587.33, 739.99, 659.25, 587.33] }, // Cmaj9(#11)
  { bass: 146.83, pad: [293.66, 369.99, 440.00, 523.25, 659.25], arp: [293.66, 369.99, 440.00, 659.25, 739.99, 659.25, 587.33, 440.00] }, // D9
  { bass: 164.81, pad: [246.94, 329.63, 392.00, 493.88, 587.33], arp: [329.63, 392.00, 493.88, 587.33, 739.99, 783.99, 659.25, 493.88] }, // Em9
  { bass: 123.47, pad: [246.94, 293.66, 369.99, 440.00, 523.25], arp: [246.94, 293.66, 369.99, 440.00, 587.33, 739.99, 587.33, 392.00] }, // Bm7/G shimmer
];
const ZEAL_FLUTE = [
  { s: 0, f: 783.99, d: 0.72 }, { s: 4, f: 739.99, d: 0.44 }, { s: 6, f: 659.25, d: 0.48 },
  { s: 8, f: 587.33, d: 0.90 }, { s: 12, f: 659.25, d: 0.44 }, { s: 14, f: 739.99, d: 0.48 },
  { s: 16, f: 987.77, d: 0.72 }, { s: 20, f: 880.00, d: 0.45 }, { s: 22, f: 783.99, d: 0.50 },
  { s: 24, f: 739.99, d: 0.85 }, { s: 28, f: 659.25, d: 0.46 }, { s: 30, f: 587.33, d: 0.62 },
];

const MIST_CHORDS = [
  { bass: 110.00, pad: [220.00, 261.63, 329.63, 392.00], box: [440.00, 523.25, 659.25, 783.99, 659.25, 587.33, 523.25, 493.88] }, // Am9
  { bass: 92.50,  pad: [185.00, 220.00, 293.66, 369.99], box: [369.99, 440.00, 587.33, 659.25, 739.99, 659.25, 587.33, 440.00] }, // D/F#
  { bass: 82.41,  pad: [164.81, 246.94, 293.66, 392.00], box: [392.00, 493.88, 587.33, 659.25, 587.33, 493.88, 440.00, 392.00] }, // Em7
  { bass: 98.00,  pad: [196.00, 246.94, 293.66, 369.99], box: [392.00, 493.88, 587.33, 739.99, 659.25, 587.33, 493.88, 440.00] }, // Gmaj7
];
const MIST_REED = [
  { s: 2, f: 523.25, d: 0.78 }, { s: 6, f: 493.88, d: 0.56 },
  { s: 8, f: 440.00, d: 0.95 }, { s: 13, f: 369.99, d: 0.52 }, { s: 15, f: 392.00, d: 0.48 },
  { s: 18, f: 493.88, d: 0.76 }, { s: 22, f: 587.33, d: 0.62 },
  { s: 24, f: 659.25, d: 0.92 }, { s: 29, f: 587.33, d: 0.50 }, { s: 31, f: 493.88, d: 0.54 },
];

const MAGITEK_CHORDS = [
  { bass: 98.00,  pad: [196.00, 233.08, 293.66, 349.23], lead: [392.00, 466.16, 523.25, 466.16] }, // Gm7
  { bass: 77.78,  pad: [155.56, 233.08, 293.66, 311.13], lead: [392.00, 349.23, 311.13, 392.00] }, // Eb
  { bass: 65.41,  pad: [130.81, 196.00, 233.08, 311.13], lead: [466.16, 523.25, 587.33, 523.25] }, // Cm7
  { bass: 73.42,  pad: [146.83, 220.00, 293.66, 369.99], lead: [587.33, 523.25, 466.16, 440.00] }, // D7
];

const FARPLANE_CHORDS = [
  { bass: 65.41,  pad: [196.00, 233.08, 311.13, 392.00, 466.16], glass: [523.25, 622.25, 783.99, 932.33, 783.99, 622.25, 587.33, 523.25] }, // Cm9
  { bass: 51.91,  pad: [155.56, 207.65, 261.63, 311.13, 392.00], glass: [415.30, 523.25, 622.25, 783.99, 698.46, 622.25, 523.25, 415.30] }, // Abmaj7
  { bass: 87.31,  pad: [174.61, 207.65, 261.63, 311.13, 392.00], glass: [349.23, 415.30, 523.25, 622.25, 698.46, 622.25, 523.25, 466.16] }, // Fm9
  { bass: 98.00,  pad: [196.00, 261.63, 293.66, 349.23, 466.16], glass: [392.00, 523.25, 587.33, 698.46, 783.99, 698.46, 587.33, 493.88] }, // G7sus4
];

const BATTLE_CHORDS = [
  { bass: 73.42, pad: [293.66, 349.23, 440.00], riff: [293.66, 349.23, 440.00, 349.23, 587.33, 440.00, 523.25, 440.00] }, // Dm
  { bass: 58.27, pad: [233.08, 293.66, 349.23], riff: [233.08, 293.66, 349.23, 466.16, 440.00, 349.23, 293.66, 349.23] }, // Bb
  { bass: 65.41, pad: [261.63, 329.63, 392.00], riff: [261.63, 329.63, 392.00, 523.25, 440.00, 392.00, 329.63, 392.00] }, // C
  { bass: 55.00, pad: [220.00, 277.18, 329.63], riff: [220.00, 277.18, 329.63, 440.00, 523.25, 440.00, 349.23, 329.63] }, // A7
];
const BATTLE_BRASS = [
  { s: 0, f: [440.00, 587.33], d: 0.24 }, { s: 3, f: [523.25, 659.25], d: 0.16 },
  { s: 5, f: [440.00, 587.33], d: 0.26 }, { s: 8, f: [466.16, 587.33], d: 0.30 },
  { s: 12, f: [440.00, 698.46], d: 0.22 }, { s: 14, f: [523.25, 659.25], d: 0.20 },
  { s: 16, f: [523.25, 783.99], d: 0.28 }, { s: 20, f: [587.33, 880.00], d: 0.28 },
  { s: 24, f: [554.37, 659.25], d: 0.24 }, { s: 27, f: [440.00, 554.37], d: 0.22 },
  { s: 30, f: [440.00, 659.25], d: 0.24 },
];

const RUIN_CHORDS = [
  { bass: 55.00, organ: [110.00, 164.81, 220.00, 277.18, 329.63], choir: [220.00, 277.18, 329.63, 440.00], toc: [440.00, 554.37, 659.25, 554.37, 698.46, 659.25, 554.37, 440.00] }, // A maj (Phrygian Dom I)
  { bass: 58.27, organ: [116.54, 174.61, 233.08, 293.66, 349.23], choir: [233.08, 293.66, 349.23, 466.16], toc: [466.16, 587.33, 698.46, 587.33, 554.37, 466.16, 440.00, 349.23] }, // Bb (bII Neapolitan)
  { bass: 73.42, organ: [146.83, 220.00, 293.66, 349.23, 440.00], choir: [220.00, 293.66, 349.23, 415.30], toc: [587.33, 698.46, 659.25, 587.33, 554.37, 466.16, 440.00, 415.30] }, // Dm / G#dim tension
  { bass: 82.41, organ: [110.00, 164.81, 207.65, 293.66, 329.63], choir: [164.81, 246.94, 329.63, 415.30], toc: [659.25, 554.37, 466.16, 440.00, 415.30, 349.23, 329.63, 277.18] }, // E7b9 / A pedal
];

const VOWEL_FORMANTS = {
  ah: [{ f: 730, q: 4.5, g: 0.9 }, { f: 1120, q: 5.5, g: 0.6 }, { f: 2480, q: 6.0, g: 0.28 }],
  oh: [{ f: 450, q: 5.0, g: 0.95 }, { f: 820, q: 6.0, g: 0.55 }, { f: 2400, q: 7.0, g: 0.2 }],
  ee: [{ f: 310, q: 5.5, g: 0.85 }, { f: 2250, q: 6.5, g: 0.45 }, { f: 2950, q: 7.0, g: 0.25 }],
};

// Deterministic PRNG for repeatable, clean reverb impulse & noise buffers
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SURFACE_ALIASES = Object.freeze({
  stone: 'marble',
  marble: 'marble',
  grass: 'grass',
  earth: 'grass',
  water: 'water',
  puddle: 'water',
  wood: 'wood',
  deck: 'wood',
  metal: 'metal',
  mako: 'metal',
  crystal: 'crystal',
  astral: 'crystal',
});

function resolveSurface(surface = 'stone') {
  const key = String(surface || 'stone').trim().toLowerCase();
  return SURFACE_ALIASES[key] || 'marble';
}

function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function fillAudioBuffer(buf, ch, data, offset = 0, scale = 1) {
  if (offset === 0 && scale === 1 && typeof buf.copyToChannel === 'function') {
    buf.copyToChannel(data, ch);
    return;
  }
  const dest = buf.getChannelData(ch);
  const end = Math.min(dest.length - offset, data.length);
  for (let i = 0; i < end; i++) {
    dest[offset + i] = data[i] * scale;
  }
}

function createHallImpulse(ctx, seconds = 2.65, preDelaySec = 0.018) {
  const sr = Number.isFinite(ctx.sampleRate) && ctx.sampleRate > 0 ? ctx.sampleRate : 48000;
  const ir = generateFoleyHallImpulse(sr, seconds, 3.2, 0xCA37A1E);
  const preDelay = Math.max(0, Math.floor(sr * Math.max(0, Number(preDelaySec) || 0)));
  const length = Math.max(1, preDelay + ir.left.length);
  const buffer = ctx.createBuffer(2, length, ir.sampleRate);
  // Scale 0.85 normalized engine IR by 0.56 (~0.48 peak) for conservative ConvolverNode headroom
  fillAudioBuffer(buffer, 0, ir.left, preDelay, 0.56);
  fillAudioBuffer(buffer, 1, ir.right, preDelay, 0.56);
  return buffer;
}

function createNoiseBuffer(ctx, seconds = 2.0) {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  const rand = mulberry32(0x1337C0DE);
  for (let i = 0; i < length; i++) data[i] = rand() * 2 - 1;
  return buffer;
}

// ---------------------------------------------------------------------------
// Pillar 09: 3D Spatial Audio, Acoustic Zone Reverb, Occlusion & Footsteps
// 100% native Web Audio API, 100% Node-safe (zero FFmpeg/external deps needed).
// ---------------------------------------------------------------------------

export const ACOUSTIC_ZONES = Object.freeze({
  plaza:     { decay: 1.55, wet: 0.24, cutoff: 6800, preDelay: 0.014 },
  mist:      { decay: 2.35, wet: 0.36, cutoff: 3800, preDelay: 0.020 },
  cathedral: { decay: 4.10, wet: 0.56, cutoff: 5200, preDelay: 0.032 },
  reactor:   { decay: 2.95, wet: 0.44, cutoff: 4200, preDelay: 0.018 },
  sky:       { decay: 0.90, wet: 0.14, cutoff: 9500, preDelay: 0.008 },
});

export function isSoundOccluded(sx, sz, lx, lz, obstacles = []) {
  if (!Array.isArray(obstacles) || obstacles.length === 0) return false;
  const dx = lx - sx;
  const dz = lz - sz;
  const len2 = dx * dx + dz * dz;
  if (len2 < 0.01) return false;
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    const r = (o.r || 1.0) * 0.85;
    const t = Math.max(0.05, Math.min(0.95, ((o.x - sx) * dx + (o.z - sz) * dz) / len2));
    const px = sx + dx * t;
    const pz = sz + dz * t;
    const ex = px - o.x;
    const ez = pz - o.z;
    if (ex * ex + ez * ez < r * r) return true;
  }
  return false;
}

export function createChronoAudio() {
  let ctx = null;
  let master = null;
  let comp = null;
  let dryBus = null;
  let wetBus = null;
  let reverb = null;
  let wetFilter = null;
  let musicBus = null;
  let musicFilter = null;
  let inMusicTick = false;
  let shimmerDelayL = null;
  let shimmerDelayR = null;
  let shimmerFeedbackL = null;
  let shimmerFeedbackR = null;
  let shimmerFilter = null;
  let shimmerSend = null;
  let noiseBuf = null;

  let muted = false;
  let mode = 'zeal';
  let musicMode = 'zeal';
  let timer = null;
  let step = 0;
  const TARGET_MASTER = 0.42;

  // ---- Dynamic Music Director, Foley Synth & Spatial State (100% Node-safe) ----
  const foleySynth = createFoleySynth({ seed: 0xCA37A1E, maxVoices: 10, masterGain: 0.45 });
  const musicDirector = createDynamicMusicDirector({ intensity: 0.2, stemNames: ['bed', 'perc', 'lead', 'brass'] });
  let intensity = 0.2;
  let lastFoley = 'none';
  let lastSurface = 'marble';
  let hitstopDuckActive = false;
  let hitstopDuckUntilMs = 0;
  let hitstopDuckTimer = null;
  let hitstopDuckFactor = 1.0;
  let hitstopDuckFrom = 1.0;
  let hitstopDuckTo = 1.0;
  let hitstopDuckStartMs = 0;
  let hitstopDuckDurMs = 0;
  let listenerPos = { x: 0, y: 1.6, z: 0, yaw: Math.PI };
  const stingerCache = new Map();
  let lastFadeStepMs = 0;

  // ---- Hybrid HTMLAudioElement OST & Voice-Over State (100% Node-safe) ----
  const hasHtmlAudio = typeof window !== 'undefined' && typeof Audio !== 'undefined';
  let musicVolume = DEFAULT_MUSIC_VOLUME;
  let voiceVolume = DEFAULT_VOICE_VOLUME;
  let voiceEnabled = true;

  let ostActive = false;
  let ostBlockedByAutoplay = false;
  let ostToken = 0;
  let activeDeckIdx = -1;
  const failedOstUrls = new Set();

  let duckFactor = 1.0;
  let duckFrom = 1.0;
  let duckTo = 1.0;
  let duckStartMs = 0;
  let duckDurMs = 0;

  let animFrameId = null;
  let animTimerId = null;
  let disposed = false;

  const decks = hasHtmlAudio ? [createDeck(), createDeck()] : [];

  const voiceCache = new Map();
  let activeVoice = null;
  let voiceToken = 0;

  function createDeck() {
    const el = new Audio();
    el.preload = 'auto';
    el.loop = true;
    el.volume = 0;
    const deck = {
      el,
      mode: null,
      url: null,
      token: 0,
      fadeWeight: 0,
      fadeFrom: 0,
      fadeTo: 0,
      fadeStartMs: 0,
      fadeDurMs: 0,
      onError: null,
    };
    deck.onError = () => {
      if (disposed || !deck.url) return;
      const failedUrl = deck.url;
      failedOstUrls.add(failedUrl);
      if (deck.token === ostToken) {
        ostActive = false;
        ostBlockedByAutoplay = false;
        activeDeckIdx = -1;
        deck.fadeWeight = 0;
        deck.fadeFrom = 0;
        deck.fadeTo = 0;
        deck.fadeDurMs = 0;
        try {
          deck.el.pause();
          deck.el.volume = 0;
        } catch {
          // Ignore pause/volume errors
        }
        // Seamlessly fall back to procedural WebAudio synthesizer
        if (ctx && !timer) startLoop();
      }
    };
    try {
      el.addEventListener('error', deck.onError);
    } catch {
      // Ignore if environment lacks addEventListener
    }
    return deck;
  }

  function applyDeckVolume(deck) {
    if (!deck || !deck.el) return;
    const targetVol = muted ? 0 : clamp01(deck.fadeWeight * musicVolume * duckFactor * hitstopDuckFactor);
    try {
      deck.el.muted = muted;
      deck.el.volume = targetVol;
    } catch {
      // Ignore volume assignment errors on restricted environments
    }
  }

  function applyAllDeckVolumes() {
    for (const d of decks) applyDeckVolume(d);
  }

  function cancelFadeTick() {
    if (animFrameId != null) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
    if (animTimerId != null) {
      clearTimeout(animTimerId);
      animTimerId = null;
    }
  }

  function scheduleFadeTick() {
    if (disposed || !hasHtmlAudio || animFrameId != null || animTimerId != null) return;
    if (typeof requestAnimationFrame === 'function') {
      animFrameId = requestAnimationFrame(() => {
        animFrameId = null;
        stepAudioFades();
      });
    } else {
      animTimerId = setTimeout(() => {
        animTimerId = null;
        stepAudioFades();
      }, 16);
    }
  }

  function stepAudioFades() {
    if (disposed || !hasHtmlAudio) return;
    const tNow = nowMs();
    const dtSec = lastFadeStepMs > 0 ? Math.min(0.2, Math.max(0, (tNow - lastFadeStepMs) / 1000)) : 0.016;
    lastFadeStepMs = tNow;
    musicDirector.step(dtSec);
    let busy = false;

    // Smooth OST ducking envelope
    if (duckDurMs > 0) {
      const u = Math.min(1, Math.max(0, (tNow - duckStartMs) / duckDurMs));
      const ease = u * u * (3 - 2 * u);
      duckFactor = duckFrom + (duckTo - duckFrom) * ease;
      if (u >= 1) {
        duckFactor = duckTo;
        duckDurMs = 0;
      } else {
        busy = true;
      }
    } else {
      duckFactor = duckTo;
    }

    // Smooth hitstop impact duck recovery envelope
    if (hitstopDuckDurMs > 0) {
      const u = Math.min(1, Math.max(0, (tNow - hitstopDuckStartMs) / hitstopDuckDurMs));
      const ease = u * u * (3 - 2 * u);
      hitstopDuckFactor = hitstopDuckFrom + (hitstopDuckTo - hitstopDuckFrom) * ease;
      if (u >= 1) {
        hitstopDuckFactor = hitstopDuckTo;
        hitstopDuckDurMs = 0;
      } else {
        busy = true;
      }
    } else {
      hitstopDuckFactor = hitstopDuckTo;
    }

    // Dual-deck crossfade envelopes
    for (const d of decks) {
      if (d.fadeDurMs > 0) {
        const u = Math.min(1, Math.max(0, (tNow - d.fadeStartMs) / d.fadeDurMs));
        const ease = u * u * (3 - 2 * u);
        d.fadeWeight = d.fadeFrom + (d.fadeTo - d.fadeFrom) * ease;
        if (u >= 1) {
          d.fadeWeight = d.fadeTo;
          d.fadeDurMs = 0;
          if (d.fadeTo === 0) {
            try { d.el.pause(); } catch { /* ignore */ }
          }
        } else {
          busy = true;
        }
      } else {
        d.fadeWeight = d.fadeTo;
      }
      applyDeckVolume(d);
    }

    if (busy) scheduleFadeTick();
  }

  function setDuckTarget(target, durMs) {
    if (!hasHtmlAudio) return;
    const next = Math.max(OST_DUCK_RATIO, Math.min(1.0, target));
    if (Math.abs(duckTo - next) < 0.001 && Math.abs(duckFactor - next) < 0.001) return;
    duckFrom = duckFactor;
    duckTo = next;
    duckStartMs = nowMs();
    duckDurMs = Math.max(16, durMs);
    scheduleFadeTick();
  }

  function startDeckFade(deck, toWeight, durMs) {
    deck.fadeFrom = deck.fadeWeight;
    deck.fadeTo = clamp01(toWeight);
    deck.fadeStartMs = nowMs();
    if (durMs <= 0) {
      deck.fadeWeight = deck.fadeTo;
      deck.fadeDurMs = 0;
      applyDeckVolume(deck);
      if (deck.fadeTo === 0) {
        try { deck.el.pause(); } catch { /* ignore */ }
      }
    } else {
      deck.fadeDurMs = durMs;
      scheduleFadeTick();
    }
  }

  function stopVoice({ restoreDuck = true } = {}) {
    voiceToken++;
    if (activeVoice) {
      const { el, onEnd, onErr } = activeVoice;
      activeVoice = null;
      try {
        if (onEnd) el.removeEventListener('ended', onEnd);
        if (onErr) el.removeEventListener('error', onErr);
      } catch {
        // Ignore listener removal errors
      }
      try {
        el.pause();
        el.currentTime = 0;
      } catch {
        // Ignore pause/seek errors
      }
    }
    if (restoreDuck) {
      setDuckTarget(1.0, OST_DUCK_UP_MS);
    }
  }

  function playVoice(voiceId, opts = {}) {
    if (disposed || !hasHtmlAudio || !voiceEnabled || muted) {
      stopVoice({ restoreDuck: true });
      return false;
    }
    const url = resolveVoiceUrl(voiceId);
    if (!url) {
      stopVoice({ restoreDuck: true });
      return false;
    }

    // Single-channel clean interruption (defer duck restore so back-to-back clips stay smoothly ducked)
    stopVoice({ restoreDuck: false });

    let entry = voiceCache.get(voiceId);
    if (!entry) {
      const el = new Audio(url);
      el.preload = 'auto';
      el.loop = false;
      entry = { el, url, failed: false };
      voiceCache.set(voiceId, entry);
    }
    if (entry.failed) {
      setDuckTarget(1.0, OST_DUCK_UP_MS);
      if (typeof opts.onError === 'function') opts.onError(new Error('Voice clip previously failed to load'));
      return false;
    }

    const myToken = ++voiceToken;
    const { el } = entry;
    const volScale = opts.volume != null ? clamp01(opts.volume) : 1;
    try {
      el.muted = muted;
      el.volume = muted ? 0 : clamp01(voiceVolume * volScale);
      el.currentTime = 0;
    } catch {
      // Ignore seek/volume errors on unloaded audio
    }

    const cleanup = () => {
      if (myToken !== voiceToken) return;
      stopVoice({ restoreDuck: true });
    };

    const onEnd = () => {
      if (myToken !== voiceToken) return;
      cleanup();
      if (typeof opts.onEnd === 'function') opts.onEnd();
    };

    const onErr = (err) => {
      if (myToken !== voiceToken) return;
      entry.failed = true;
      cleanup();
      if (typeof opts.onError === 'function') opts.onError(err);
    };

    activeVoice = { el, onEnd, onErr, voiceId, volScale };
    try {
      el.addEventListener('ended', onEnd);
      el.addEventListener('error', onErr);
    } catch {
      // Ignore listener errors
    }

    // Smoothly duck OST volume to 0.38 × targetOstVol while voice plays
    setDuckTarget(OST_DUCK_RATIO, OST_DUCK_DOWN_MS);

    let playResult = null;
    try {
      playResult = el.play();
    } catch (err) {
      cleanup();
      if (typeof opts.onError === 'function') opts.onError(err);
      return false;
    }

    if (playResult && typeof playResult.then === 'function') {
      playResult.catch((err) => {
        if (myToken !== voiceToken) return;
        const name = err && err.name;
        if (name !== 'AbortError' && name !== 'NotAllowedError') {
          entry.failed = true;
        }
        cleanup();
        if (typeof opts.onError === 'function') opts.onError(err);
      });
    }
    return true;
  }

  function playOstTrack(modeOrUrl, opts = {}) {
    const resolved = resolveOstUrl(modeOrUrl);
    if (!resolved) return false;

    const { mode: trackMode, url } = resolved;
    const isVictory = trackMode === 'victory' || /08-victory-dawn\.mp3$/i.test(url);
    const loop = opts.loop != null ? Boolean(opts.loop) : !isVictory;
    const fadeMs = opts.fadeMs != null ? Math.max(0, Number(opts.fadeMs) || 0) : OST_CROSSFADE_MS;

    if (disposed || !hasHtmlAudio || decks.length < 2) return false;

    if (failedOstUrls.has(url)) {
      ostActive = false;
      if (ctx && !timer) startLoop();
      return false;
    }

    const currentDeck = activeDeckIdx >= 0 ? decks[activeDeckIdx] : null;
    if (currentDeck && currentDeck.url === url && !opts.restart) {
      currentDeck.el.loop = loop;
      if (!currentDeck.el.paused && !currentDeck.el.ended) {
        if (currentDeck.fadeTo < 1) startDeckFade(currentDeck, 1, fadeMs);
        ostActive = true;
        ostBlockedByAutoplay = false;
        return true;
      }
      // Same track was paused (e.g., blocked by autoplay) — retry play in place
      const retryToken = ++ostToken;
      currentDeck.token = retryToken;
      let p = null;
      try { p = currentDeck.el.play(); } catch { p = null; }
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (retryToken !== ostToken || disposed) return;
          ostActive = true;
          ostBlockedByAutoplay = false;
          startDeckFade(currentDeck, 1, Math.min(fadeMs, 450));
        }).catch((err) => {
          if (retryToken !== ostToken || disposed) return;
          const name = err && err.name;
          if (name === 'AbortError') return;
          if (name === 'NotAllowedError') {
            ostBlockedByAutoplay = true;
            ostActive = false;
            return;
          }
          failedOstUrls.add(url);
          ostActive = false;
          if (ctx && !timer) startLoop();
        });
      }
      return true;
    }

    const nextIdx = activeDeckIdx === 0 ? 1 : 0;
    const outDeck = activeDeckIdx >= 0 ? decks[activeDeckIdx] : null;
    const inDeck = decks[nextIdx];
    const myToken = ++ostToken;

    inDeck.mode = trackMode;
    inDeck.url = url;
    inDeck.token = myToken;
    inDeck.el.loop = loop;
    inDeck.el.muted = muted;

    try {
      if (inDeck.el.getAttribute('src') !== url) {
        inDeck.el.src = url;
        inDeck.el.load();
      }
      inDeck.el.currentTime = 0;
    } catch {
      // Ignore src/seek edge cases
    }

    inDeck.fadeWeight = 0;
    inDeck.fadeFrom = 0;
    inDeck.fadeTo = 0;
    inDeck.fadeDurMs = 0;
    applyDeckVolume(inDeck);

    // Start crossfade immediately; if play fails/errors, revert cleanly to synth
    if (outDeck && outDeck !== inDeck) {
      startDeckFade(outDeck, 0, fadeMs);
    }

    let playPromise = null;
    try {
      playPromise = inDeck.el.play();
    } catch (err) {
      const name = err && err.name;
      if (name === 'NotAllowedError') {
        ostBlockedByAutoplay = true;
        ostActive = false;
        activeDeckIdx = nextIdx;
        return false;
      }
      failedOstUrls.add(url);
      ostActive = false;
      if (ctx && !timer) startLoop();
      return false;
    }

    activeDeckIdx = nextIdx;
    ostActive = true;
    ostBlockedByAutoplay = false;
    startDeckFade(inDeck, 1, fadeMs);

    if (playPromise && typeof playPromise.then === 'function') {
      playPromise.then(() => {
        if (myToken !== ostToken || disposed) return;
        ostActive = true;
        ostBlockedByAutoplay = false;
      }).catch((err) => {
        if (myToken !== ostToken || disposed) return;
        const name = err && err.name;
        if (name === 'AbortError') return;
        if (name === 'NotAllowedError') {
          ostBlockedByAutoplay = true;
          ostActive = false;
          startDeckFade(inDeck, 0, 0);
          return;
        }
        failedOstUrls.add(url);
        ostActive = false;
        startDeckFade(inDeck, 0, 0);
        if (outDeck && outDeck !== inDeck && outDeck.url && !failedOstUrls.has(outDeck.url)) {
          // Restore previous working OST? Prefer clean synth fallback for the requested mode
          try { outDeck.el.pause(); } catch { /* ignore */ }
        }
        activeDeckIdx = -1;
        if (ctx && !timer) startLoop();
      });
    }

    return true;
  }

  function ensureGraph() {
    if (ctx) return true;
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();

    // Master gain & gentle DynamicsCompressor to keep lush chords crisp and clip-free
    master = ctx.createGain();
    master.gain.value = muted ? 0 : TARGET_MASTER;

    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 3.2;
    comp.attack.value = 0.012;
    comp.release.value = 0.22;

    dryBus = ctx.createGain();
    dryBus.gain.value = 0.80;

    wetBus = ctx.createGain();
    wetBus.gain.value = 0.36;

    reverb = ctx.createConvolver();
    reverb.buffer = createHallImpulse(ctx, 2.65, 0.018);

    wetFilter = ctx.createBiquadFilter();
    wetFilter.type = 'lowpass';
    wetFilter.frequency.value = 5400;
    wetFilter.Q.value = 0.5;

    // Dedicated music filter & bus so intensity shifts and hitstop ducks never dull crisp SFX/foley
    musicFilter = ctx.createBiquadFilter();
    musicFilter.type = 'lowpass';
    musicFilter.frequency.value = 1800 + intensity * 14200;
    musicFilter.Q.value = 0.65;

    musicBus = ctx.createGain();
    musicBus.gain.value = 1.0;

    // Subtle stereo dotted-delay shimmer bus for harps, glass chimes, magic & summons
    shimmerSend = ctx.createGain();
    shimmerSend.gain.value = 0.30;

    shimmerFilter = ctx.createBiquadFilter();
    shimmerFilter.type = 'lowpass';
    shimmerFilter.frequency.value = 3600;

    shimmerDelayL = ctx.createDelay(1.0);
    shimmerDelayR = ctx.createDelay(1.0);
    shimmerDelayL.delayTime.value = 0.28;
    shimmerDelayR.delayTime.value = 0.42;

    shimmerFeedbackL = ctx.createGain();
    shimmerFeedbackR = ctx.createGain();
    shimmerFeedbackL.gain.value = 0.28;
    shimmerFeedbackR.gain.value = 0.24;

    const panL = makePanner(-0.62);
    const panR = makePanner(0.62);

    shimmerSend.connect(shimmerFilter);
    shimmerFilter.connect(shimmerDelayL);
    shimmerFilter.connect(shimmerDelayR);
    shimmerDelayL.connect(shimmerFeedbackL);
    shimmerFeedbackL.connect(shimmerDelayR);
    shimmerDelayR.connect(shimmerFeedbackR);
    shimmerFeedbackR.connect(shimmerDelayL);
    shimmerDelayL.connect(panL);
    shimmerDelayR.connect(panR);
    panL.connect(dryBus);
    panR.connect(dryBus);
    panL.connect(reverb);
    panR.connect(reverb);

    musicFilter.connect(musicBus);
    musicBus.connect(comp);
    dryBus.connect(comp);
    reverb.connect(wetFilter);
    wetFilter.connect(wetBus);
    wetBus.connect(comp);
    comp.connect(master);
    master.connect(ctx.destination);

    noiseBuf = createNoiseBuffer(ctx, 2.0);
    return true;
  }

  function clampHz(hz) {
    const nyq = ((ctx && ctx.sampleRate) || 44100) * 0.45;
    return Math.min(Math.max(20, Number.isFinite(hz) ? hz : 440), nyq);
  }

  function makePanner(pan = 0) {
    if (ctx && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      return p;
    }
    const g = ctx.createGain();
    g.gain.value = 1;
    return g;
  }

  function route(node, { pan = 0, wet = 0.35, shimmer = 0 } = {}) {
    if (!ctx || !dryBus) return;
    const p = makePanner(pan);
    node.connect(p);
    p.connect(inMusicTick && musicFilter ? musicFilter : dryBus);
    if (wet > 0 && reverb) {
      const w = ctx.createGain();
      w.gain.value = wet;
      p.connect(w);
      w.connect(reverb);
    }
    if (shimmer > 0 && shimmerSend) {
      const sh = ctx.createGain();
      sh.gain.value = shimmer;
      p.connect(sh);
      sh.connect(shimmerSend);
    }
  }

  function unlock() {
    const ok = ensureGraph();
    if (ok && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (ok && !timer) startLoop();
    // Retry OST playback if it was deferred solely due to browser autoplay policy.
    // Never touch or interrupt an already-playing OST deck or HTMLAudioElement voice clip.
    if (hasHtmlAudio && ostBlockedByAutoplay && !ostActive && musicMode) {
      playOstTrack(musicMode);
    }
    return ok;
  }

  function canPlay() {
    return Boolean(ctx && !muted && master && dryBus);
  }

  // ---- Core Musical Voice Primitives ----

  function playTone(freq, dur, type = 'triangle', gainAmt = 0.14, delay = 0, endFreq = null, opts = {}) {
    if (!canPlay()) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    const f0 = Math.max(28, freq);
    osc.frequency.setValueAtTime(f0, now);
    if (endFreq != null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(28, endFreq), now + Math.max(0.015, dur));
    }
    const atk = opts.attack ?? 0.012;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainAmt, now + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    if (opts.filterFreq) {
      const flt = ctx.createBiquadFilter();
      flt.type = opts.filterType || 'lowpass';
      flt.frequency.setValueAtTime(clampHz(opts.filterFreq), now);
      if (opts.filterEnd) flt.frequency.exponentialRampToValueAtTime(clampHz(Math.max(40, opts.filterEnd)), now + dur);
      flt.Q.value = opts.q ?? 0.9;
      osc.connect(flt);
      flt.connect(g);
    } else {
      osc.connect(g);
    }

    route(g, { pan: opts.pan ?? 0, wet: opts.wet ?? 0.28, shimmer: opts.shimmer ?? 0 });
    osc.start(now);
    osc.stop(now + dur + 0.04);
  }

  // Warm detuned string pad section with sweeping low-pass filter envelope
  function playStringPad(freqs, dur, opts = {}) {
    if (!canPlay()) return;
    const now = ctx.currentTime + (opts.delay ?? 0);
    const gainAmt = (opts.gain ?? 0.065) / Math.max(1, Math.sqrt(freqs.length));
    const atk = opts.attack ?? 0.38;
    const rel = opts.release ?? 0.65;
    const total = dur + rel;
    const cutStart = opts.cutoff ?? 420;
    const cutPeak = opts.filterPeak ?? 1550;

    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.Q.value = opts.q ?? 0.7;
    flt.frequency.setValueAtTime(clampHz(cutStart), now);
    flt.frequency.linearRampToValueAtTime(clampHz(cutPeak), now + Math.min(dur * 0.55, atk + 0.35));
    flt.frequency.exponentialRampToValueAtTime(clampHz(Math.max(180, cutStart * 0.95)), now + total);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gainAmt, now + atk);
    env.gain.setValueAtTime(gainAmt * 0.92, now + Math.max(atk + 0.02, dur));
    env.gain.exponentialRampToValueAtTime(0.0001, now + total);

    flt.connect(env);
    route(env, { pan: opts.pan ?? 0, wet: opts.wet ?? 0.68, shimmer: opts.shimmer ?? 0.08 });

    const detunes = [-8.5, 0, 8.5];
    freqs.forEach((f, idx) => {
      const fBase = Math.max(36, f);
      detunes.forEach((d, di) => {
        if (di === 1 && freqs.length > 4) return; // keep voice count lean on huge chords
        const osc = ctx.createOscillator();
        osc.type = di === 1 ? 'triangle' : 'sawtooth';
        osc.frequency.setValueAtTime(fBase, now);
        osc.detune.setValueAtTime(d + (idx % 2 ? 1.5 : -1.5), now);
        const vg = ctx.createGain();
        vg.gain.value = di === 1 ? 0.45 : 0.32;
        osc.connect(vg);
        vg.connect(flt);
        osc.start(now);
        osc.stop(now + total + 0.05);
      });
    });
  }

  // Harp / Celesta / Music-box / Glass Harp plucked voice
  function playPluck(freq, dur, opts = {}) {
    if (!canPlay()) return;
    const now = ctx.currentTime + (opts.delay ?? 0);
    const f = Math.max(40, freq);
    const gainAmt = opts.gain ?? 0.08;
    const style = opts.style || 'harp'; // 'harp' | 'celesta' | 'musicbox' | 'glass'

    const bus = ctx.createGain();
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(clampHz(style === 'harp' ? f * 7.5 : f * 9.0), now);
    flt.frequency.exponentialRampToValueAtTime(clampHz(Math.max(320, f * 1.6)), now + Math.min(dur, 0.55));
    flt.Q.value = style === 'glass' ? 1.4 : 0.6;
    bus.connect(flt);

    const osc1 = ctx.createOscillator();
    const g1 = ctx.createGain();
    osc1.type = style === 'harp' ? 'triangle' : 'sine';
    osc1.frequency.setValueAtTime(f, now);
    g1.gain.setValueAtTime(0.0001, now);
    g1.gain.linearRampToValueAtTime(gainAmt, now + (style === 'glass' ? 0.018 : 0.006));
    g1.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc1.connect(g1);
    g1.connect(bus);

    const osc2 = ctx.createOscillator();
    const g2 = ctx.createGain();
    osc2.type = 'sine';
    const ratio = style === 'celesta' ? 4.0 : style === 'musicbox' ? 3.01 : style === 'glass' ? 2.756 : 2.0;
    osc2.frequency.setValueAtTime(f * ratio, now);
    const ovGain = style === 'musicbox' ? 0.42 : style === 'celesta' ? 0.28 : style === 'glass' ? 0.22 : 0.24;
    g2.gain.setValueAtTime(0.0001, now);
    g2.gain.linearRampToValueAtTime(gainAmt * ovGain, now + 0.005);
    g2.gain.exponentialRampToValueAtTime(0.0001, now + dur * (style === 'musicbox' ? 0.72 : 0.48));
    osc2.connect(g2);
    g2.connect(bus);

    route(flt, { pan: opts.pan ?? 0, wet: opts.wet ?? 0.52, shimmer: opts.shimmer ?? 0.22 });
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + dur + 0.04);
    osc2.stop(now + dur + 0.04);
  }

  // Airy Flute or Oboe-like Reed melody voice with expressive vibrato
  function playReed(freq, dur, opts = {}) {
    if (!canPlay()) return;
    const now = ctx.currentTime + (opts.delay ?? 0);
    const f = Math.max(80, freq);
    const kind = opts.kind || 'flute'; // 'flute' | 'oboe'
    const gainAmt = opts.gain ?? 0.07;
    const atk = kind === 'flute' ? 0.07 : 0.055;
    const rel = 0.16;

    const osc = ctx.createOscillator();
    osc.type = kind === 'flute' ? 'sine' : 'sawtooth';
    osc.frequency.setValueAtTime(f, now);

    // Subtle vibrato LFO fading in gently
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = kind === 'flute' ? 5.2 : 5.6;
    lfoGain.gain.setValueAtTime(0.1, now);
    lfoGain.gain.linearRampToValueAtTime(f * (kind === 'flute' ? 0.0065 : 0.0085), now + Math.min(0.28, dur * 0.5));
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const flt = ctx.createBiquadFilter();
    if (kind === 'oboe') {
      flt.type = 'bandpass';
      flt.frequency.setValueAtTime(clampHz(Math.min(2200, Math.max(700, f * 2.2))), now);
      flt.Q.value = 2.6;
    } else {
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(clampHz(Math.max(1200, f * 3.0)), now);
      flt.Q.value = 0.7;
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gainAmt, now + atk);
    env.gain.setValueAtTime(gainAmt * 0.85, now + Math.max(atk + 0.02, dur * 0.85));
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur + rel);

    osc.connect(flt);
    flt.connect(env);

    // Soft breath noise transient for airy flute realism
    if (kind === 'flute' && noiseBuf) {
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(clampHz(Math.min(3600, f * 2.5)), now);
      bp.Q.value = 3.2;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, now);
      ng.gain.linearRampToValueAtTime(gainAmt * 0.24, now + 0.035);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + Math.min(0.28, dur * 0.55));
      nSrc.connect(bp);
      bp.connect(ng);
      ng.connect(env);
      nSrc.start(now, (f % 1.0) * 0.7, Math.min(0.32, dur));
    }

    route(env, { pan: opts.pan ?? 0.14, wet: opts.wet ?? 0.58, shimmer: opts.shimmer ?? 0.12 });
    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + rel + 0.05);
    lfo.stop(now + dur + rel + 0.05);
  }

  // Heroic orchestral brass (horns / trumpets) with snappy filter bloom
  function playBrass(freq, dur, opts = {}) {
    if (!canPlay()) return;
    const now = ctx.currentTime + (opts.delay ?? 0);
    const f = Math.max(55, freq);
    const gainAmt = opts.gain ?? 0.09;
    const atk = opts.attack ?? 0.028;
    const rel = opts.release ?? 0.14;

    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.Q.value = opts.q ?? 1.1;
    flt.frequency.setValueAtTime(clampHz(Math.max(240, f * 1.15)), now);
    flt.frequency.linearRampToValueAtTime(clampHz(Math.min(5800, f * (opts.brightness ?? 5.5))), now + atk + 0.045);
    flt.frequency.exponentialRampToValueAtTime(clampHz(Math.max(300, f * 2.1)), now + dur + rel);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gainAmt, now + atk);
    env.gain.setValueAtTime(gainAmt * 0.84, now + Math.max(atk + 0.02, dur * 0.86));
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur + rel);

    flt.connect(env);
    route(env, { pan: opts.pan ?? 0, wet: opts.wet ?? 0.44, shimmer: opts.shimmer ?? 0 });

    [-6, 0, 6].forEach((d, i) => {
      const osc = ctx.createOscillator();
      osc.type = i === 1 ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(f, now);
      osc.detune.setValueAtTime(d, now);
      const vg = ctx.createGain();
      vg.gain.value = i === 1 ? 0.52 : 0.22;
      osc.connect(vg);
      vg.connect(flt);
      osc.start(now);
      osc.stop(now + dur + rel + 0.05);
    });
  }

  // Baroque cathedral pipe organ (drawbars + 5th + mixture ranks)
  function playOrganChord(freqs, dur, opts = {}) {
    if (!canPlay()) return;
    const now = ctx.currentTime + (opts.delay ?? 0);
    const gainAmt = (opts.gain ?? 0.075) / Math.max(1, Math.sqrt(freqs.length));
    const atk = opts.attack ?? 0.035;
    const rel = opts.release ?? 0.36;

    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(clampHz(opts.cutoff ?? 2850), now);
    flt.Q.value = 0.8;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gainAmt, now + atk);
    env.gain.setValueAtTime(gainAmt * 0.90, now + Math.max(atk + 0.02, dur));
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur + rel);

    flt.connect(env);
    route(env, { pan: opts.pan ?? 0, wet: opts.wet ?? 0.72, shimmer: 0.05 });

    const stops = [
      { mult: 1.0, type: 'sawtooth', amp: 0.38, det: -3 },
      { mult: 2.0, type: 'triangle', amp: 0.28, det: 3 },
      { mult: 3.0, type: 'sine', amp: 0.14, det: 0 }, // Twelfth / fifth mixture
      { mult: 0.5, type: 'sine', amp: 0.28, det: 0 }, // 16' pedal sub-rank
    ];
    for (const f of freqs) {
      for (const st of stops) {
        const osc = ctx.createOscillator();
        osc.type = st.type;
        osc.frequency.setValueAtTime(Math.max(32, f * st.mult), now);
        osc.detune.setValueAtTime(st.det, now);
        const sg = ctx.createGain();
        sg.gain.value = st.amp;
        osc.connect(sg);
        sg.connect(flt);
        osc.start(now);
        osc.stop(now + dur + rel + 0.05);
      }
    }
  }

  // Cathedral / angelic choir formant pad
  function playChoirPad(freqs, dur, opts = {}) {
    if (!canPlay()) return;
    const now = ctx.currentTime + (opts.delay ?? 0);
    const vowel = VOWEL_FORMANTS[opts.vowel || 'ah'] || VOWEL_FORMANTS.ah;
    const gainAmt = (opts.gain ?? 0.07) / Math.max(1, Math.sqrt(freqs.length));
    const atk = opts.attack ?? 0.35;
    const rel = opts.release ?? 0.55;
    const total = dur + rel;

    const inBus = ctx.createGain();
    const outEnv = ctx.createGain();
    outEnv.gain.setValueAtTime(0.0001, now);
    outEnv.gain.linearRampToValueAtTime(gainAmt, now + atk);
    outEnv.gain.setValueAtTime(gainAmt * 0.90, now + Math.max(atk + 0.02, dur));
    outEnv.gain.exponentialRampToValueAtTime(0.0001, now + total);

    for (const fm of vowel) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(clampHz(fm.f), now);
      bp.Q.value = fm.q;
      const fg = ctx.createGain();
      fg.gain.value = fm.g;
      inBus.connect(bp);
      bp.connect(fg);
      fg.connect(outEnv);
    }

    route(outEnv, { pan: opts.pan ?? 0, wet: opts.wet ?? 0.78, shimmer: 0.14 });

    freqs.forEach((f, idx) => {
      [-9, 9].forEach((det) => {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(Math.max(55, f), now);
        osc.detune.setValueAtTime(det + (idx - 1) * 1.6, now);
        const g = ctx.createGain();
        g.gain.value = 0.36;
        osc.connect(g);
        g.connect(inBus);
        osc.start(now);
        osc.stop(now + total + 0.05);
      });
    });
  }

  // Punchy analog / electric JRPG bass
  function playBass(freq, dur, opts = {}) {
    if (!canPlay()) return;
    const now = ctx.currentTime + (opts.delay ?? 0);
    const f = Math.max(32, freq);
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    osc.type = opts.type || 'sawtooth';
    sub.type = 'triangle';
    osc.frequency.setValueAtTime(f, now);
    sub.frequency.setValueAtTime(f, now);

    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.Q.value = opts.q ?? 2.2;
    flt.frequency.setValueAtTime(clampHz(opts.peak ?? Math.max(420, f * 7.2)), now);
    flt.frequency.exponentialRampToValueAtTime(clampHz(Math.max(95, opts.cutoff ?? f * 2.1)), now + Math.min(dur, 0.20));

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(opts.gain ?? 0.14, now + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    const sg = ctx.createGain();
    sg.gain.value = 0.55;
    osc.connect(flt);
    sub.connect(sg);
    sg.connect(flt);
    flt.connect(env);
    route(env, { pan: 0, wet: opts.wet ?? 0.14 });

    osc.start(now);
    sub.start(now);
    osc.stop(now + dur + 0.03);
    sub.stop(now + dur + 0.03);
  }

  // Filtered noise burst helper (for snares, hi-hats, sword whoosh, shatter, roars)
  function playNoiseBurst(dur, opts = {}) {
    if (!canPlay() || !noiseBuf) return;
    const now = ctx.currentTime + (opts.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const flt = ctx.createBiquadFilter();
    flt.type = opts.filterType || 'bandpass';
    flt.frequency.setValueAtTime(clampHz(opts.freq ?? 1600), now);
    if (opts.endFreq != null) {
      flt.frequency.exponentialRampToValueAtTime(clampHz(Math.max(40, opts.endFreq)), now + dur);
    }
    flt.Q.value = opts.q ?? 1.2;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(opts.gain ?? 0.12, now + (opts.attack ?? 0.005));
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(flt);
    flt.connect(env);
    route(env, { pan: opts.pan ?? 0, wet: opts.wet ?? 0.25, shimmer: opts.shimmer ?? 0 });
    const offset = opts.offset ?? ((now * 1.73) % 1.1);
    src.start(now, offset, dur + 0.04);
  }

  // ---- Synthesized Percussion Kit ----

  function playKick(delay = 0, gain = 0.22, fStart = 148, fEnd = 42, dur = 0.20) {
    if (!canPlay()) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(fStart, now);
    osc.frequency.exponentialRampToValueAtTime(fEnd, now + 0.085);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gain, now + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(env);
    route(env, { pan: 0, wet: 0.10 });
    osc.start(now);
    osc.stop(now + dur + 0.03);
    // Subtle beater click
    playNoiseBurst(0.018, { delay, freq: 2400, filterType: 'bandpass', q: 1.4, gain: gain * 0.22, wet: 0.05 });
  }

  function playSnare(delay = 0, gain = 0.14, dur = 0.15) {
    playNoiseBurst(dur, { delay, freq: 2300, endFreq: 1100, filterType: 'bandpass', q: 0.85, gain, wet: 0.34, pan: -0.05 });
    playTone(195, 0.075, 'triangle', gain * 0.52, delay, 118, { wet: 0.16 });
  }

  function playHiHat(delay = 0, gain = 0.048, open = false) {
    playNoiseBurst(open ? 0.19 : 0.045, {
      delay,
      freq: open ? 6800 : 7800,
      filterType: 'highpass',
      q: 0.9,
      gain,
      wet: open ? 0.32 : 0.12,
      pan: 0.24,
    });
  }

  function playTimpani(freq, delay = 0, gain = 0.24, dur = 0.92) {
    if (!canPlay()) return;
    const now = ctx.currentTime + delay;
    const f = Math.max(42, freq);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f * 1.48, now);
    osc.frequency.exponentialRampToValueAtTime(f, now + 0.085);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gain, now + 0.010);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(env);
    route(env, { pan: -0.18, wet: 0.65 });
    osc.start(now);
    osc.stop(now + dur + 0.05);
    // Warm kettle overtone
    playTone(f * 1.5, dur * 0.42, 'triangle', gain * 0.28, delay, f * 1.42, { wet: 0.45, pan: -0.18 });
    // Mallet thump
    playNoiseBurst(0.045, { delay, freq: 380, filterType: 'lowpass', gain: gain * 0.35, wet: 0.28, pan: -0.18 });
  }

  function playClockTick(delay = 0, gain = 0.06, accent = false) {
    const pan = accent ? -0.45 : 0.45;
    playTone(accent ? 1980 : 2640, accent ? 0.036 : 0.024, 'square', gain * 0.38, delay, accent ? 1120 : 1480, {
      filterType: 'bandpass',
      filterFreq: accent ? 2600 : 3400,
      q: 3.8,
      pan,
      wet: 0.20,
    });
    playNoiseBurst(0.018, { delay, freq: accent ? 3800 : 5200, filterType: 'highpass', gain: gain * 0.45, pan, wet: 0.14 });
  }

  // ---- Era-Adaptive Procedural Sequencer ----

  function tick() {
    if (!ctx || muted || ostActive || ctx.state !== 'running') return;
    const stepSec = (TEMPO_MS[mode] || 245) / 1000;
    const stemGains = musicDirector.step(stepSec);
    if (musicBus && !hitstopDuckActive) {
      const presence = 0.78 + 0.28 * (0.45 * (stemGains.lead ?? 0) + 0.35 * (stemGains.perc ?? 0) + 0.20 * (stemGains.brass ?? 0));
      if (typeof musicBus.gain.setTargetAtTime === 'function') {
        musicBus.gain.setTargetAtTime(presence, ctx.currentTime, 0.12);
      } else {
        musicBus.gain.value = presence;
      }
    }
    inMusicTick = true;
    try {
    const s = step++;
    const p = s % 32;
    const bar = Math.floor(p / 8);
    const beat = p % 8;

    if (mode === 'zeal') {
      const ch = ZEAL_CHORDS[bar];
      // Warm bass & detuned Lydian string pad bloom on each bar
      if (beat === 0) {
        playStringPad(ch.pad, 1.95, { gain: 0.062, attack: 0.42, release: 0.85, cutoff: 460, filterPeak: 1750, wet: 0.72 });
        playBass(ch.bass, 1.65, { type: 'triangle', gain: 0.085, cutoff: 260, peak: 480, wet: 0.30 });
      }
      // Shimmering cascading harp + occasional high celesta sparkle
      const n = ch.arp[beat];
      playPluck(n, 0.88, {
        style: 'harp',
        gain: beat === 0 ? 0.072 : 0.056,
        pan: (beat % 2 === 0 ? -0.35 : 0.35) * ((beat % 4) / 3 + 0.3),
        wet: 0.56,
        shimmer: 0.30,
      });
      if (beat === 3 || beat === 6) {
        playPluck(n * 2, 0.65, { style: 'celesta', gain: 0.032, pan: beat === 3 ? 0.45 : -0.45, wet: 0.65, shimmer: 0.38 });
      }
      // Airy flute counter-melody
      const fl = ZEAL_FLUTE.find((x) => x.s === p);
      if (fl) playReed(fl.f, fl.d, { kind: 'flute', gain: 0.060, pan: 0.12, wet: 0.64 });

    } else if (mode === 'mist') {
      const ch = MIST_CHORDS[bar];
      // Warm cello drone & soft Dorian strings
      if (beat === 0) {
        playStringPad(ch.pad, 2.25, { gain: 0.068, attack: 0.52, release: 0.90, cutoff: 340, filterPeak: 1180, wet: 0.74 });
        playBass(ch.bass, 2.1, { type: 'sawtooth', gain: 0.068, cutoff: 240, peak: 380, q: 1.0, wet: 0.42 });
      }
      // Mysterious delicate music-box chimes
      const n = ch.box[beat];
      playPluck(n, 0.95, {
        style: beat % 3 === 0 ? 'musicbox' : 'celesta',
        gain: 0.048,
        pan: Math.sin(p * 0.9) * 0.52,
        wet: 0.62,
        shimmer: 0.25,
      });
      // Gentle oboe-like reed motif
      const rd = MIST_REED.find((x) => x.s === p);
      if (rd) playReed(rd.f, rd.d, { kind: 'oboe', gain: 0.048, pan: -0.18, wet: 0.66 });

    } else if (mode === 'magitek') {
      const ch = MAGITEK_CHORDS[bar];
      // Low industrial turbine pad
      if (beat === 0) {
        playStringPad(ch.pad, 1.55, { gain: 0.052, attack: 0.18, release: 0.45, cutoff: 320, filterPeak: 920, q: 1.4, wet: 0.48 });
      }
      // Pulsing analog synth bass (driving 8th-note energy)
      const bassOct = beat % 2 === 1 ? 2 : 1;
      playBass(ch.bass * bassOct, 0.16, {
        type: 'sawtooth',
        gain: beat % 2 === 0 ? 0.115 : 0.072,
        cutoff: 240,
        peak: beat % 4 === 0 ? 1150 : 620,
        q: 3.4,
        wet: 0.16,
      });
      // Crisp metallic clockwork ticks
      playClockTick(0, beat % 2 === 0 ? 0.068 : 0.044, beat % 4 === 0);
      if (beat === 0 || beat === 4) playKick(0, 0.14, 128, 44, 0.16);
      if (beat === 2 || beat === 6) playHiHat(0, 0.036, beat === 6);
      // Resonant Mako lead on accented beats
      if (beat % 2 === 0) {
        const lf = ch.lead[beat >> 1];
        playTone(lf, 0.34, 'sawtooth', 0.055, 0, null, {
          filterType: 'lowpass',
          filterFreq: 1950,
          filterEnd: 680,
          q: 3.6,
          pan: beat % 4 === 0 ? -0.22 : 0.22,
          wet: 0.44,
          shimmer: 0.18,
        });
      }

    } else if (mode === 'farplane') {
      const ch = FARPLANE_CHORDS[bar];
      // Sweeping shimmer string pads & ethereal distant choir
      if (beat === 0) {
        playStringPad(ch.pad, 2.55, { gain: 0.068, attack: 0.72, release: 1.25, cutoff: 360, filterPeak: 1480, wet: 0.82, shimmer: 0.20 });
        playBass(ch.bass, 2.4, { type: 'sine', gain: 0.09, cutoff: 220, peak: 340, wet: 0.42 });
        if (bar % 2 === 0) {
          playChoirPad(ch.pad.slice(1, 4), 2.1, { vowel: 'oh', gain: 0.042, attack: 0.80, release: 1.1, wet: 0.86 });
        }
      }
      // Celestial glass harp arpeggio
      playPluck(ch.glass[beat], 1.35, {
        style: 'glass',
        gain: beat === 0 ? 0.058 : 0.044,
        pan: (beat % 2 === 0 ? -0.46 : 0.46),
        wet: 0.74,
        shimmer: 0.42,
      });

    } else if (mode === 'battle') {
      const ch = BATTLE_CHORDS[bar];
      // Driving JRPG bassline + string ostinato
      const bassFreq = ch.bass * (beat % 2 === 1 ? 2 : 1);
      playBass(bassFreq, 0.135, {
        type: 'sawtooth',
        gain: beat % 2 === 0 ? 0.115 : 0.088,
        cutoff: 320,
        peak: beat % 4 === 0 ? 1280 : 780,
        q: 1.8,
        wet: 0.12,
      });
      // Staccato string ostinato
      playTone(ch.riff[beat], 0.14, 'sawtooth', 0.044, 0, null, {
        attack: 0.008,
        filterType: 'lowpass',
        filterFreq: 2100,
        filterEnd: 780,
        pan: beat % 2 === 0 ? -0.32 : 0.32,
        wet: 0.34,
      });
      // Pad anchor per bar
      if (beat === 0) {
        playStringPad(ch.pad, 1.15, { gain: 0.042, attack: 0.10, release: 0.35, cutoff: 650, filterPeak: 1900, wet: 0.45 });
      }
      // Heroic brass fanfare motif
      const br = BATTLE_BRASS.find((x) => x.s === p);
      if (br) {
        br.f.forEach((f, idx) => {
          playBrass(f, br.d, { gain: idx === 0 ? 0.058 : 0.048, pan: idx === 0 ? -0.14 : 0.14, wet: 0.40 });
        });
      }
      // Full synthesized percussion kit
      if (beat === 0 || beat === 3 || beat === 4) playKick(0, 0.21);
      if (beat === 2 || beat === 6 || (bar === 3 && beat === 7)) playSnare(0, bar === 3 && beat === 7 ? 0.16 : 0.125);
      playHiHat(0, beat % 2 === 0 ? 0.044 : 0.030, beat === 6);

    } else if (mode === 'ruin') {
      const ch = RUIN_CHORDS[bar];
      // Baroque pipe-organ monumental chords + choir formant pad + booming timpani!
      if (beat === 0) {
        playOrganChord(ch.organ, 1.26, { gain: 0.095, cutoff: 3100, wet: 0.78 });
        playChoirPad(ch.choir, 1.20, { vowel: bar % 2 === 0 ? 'ah' : 'oh', gain: 0.068, attack: 0.22, release: 0.45, wet: 0.82 });
        playTimpani(ch.bass * 2, 0, 0.22, 0.96);
      } else if (beat === 4) {
        playOrganChord(ch.organ.slice(1), 0.62, { gain: 0.068, cutoff: 2650, wet: 0.72 });
        playTimpani(ch.bass * 2.5, 0, 0.16, 0.65);
      }
      // Menacing pedal bass
      playBass(ch.bass * (beat % 2 === 1 ? 2 : 1), 0.15, {
        type: 'sawtooth',
        gain: 0.105,
        cutoff: 280,
        peak: 860,
        wet: 0.25,
      });
      // Dramatic baroque toccata arpeggio lead
      playTone(ch.toc[beat], 0.18, 'square', 0.038, 0, null, {
        attack: 0.008,
        filterType: 'lowpass',
        filterFreq: 2400,
        filterEnd: 920,
        pan: beat % 2 === 0 ? -0.38 : 0.38,
        wet: 0.56,
      });
      // War-drum punctuation
      if (beat === 0 || beat === 6) playKick(0, 0.18, 120, 38, 0.24);
      if (beat === 2 || beat === 6 || (bar === 3 && beat === 7)) playSnare(0, 0.105, 0.18);
    }
    } finally {
      inMusicTick = false;
    }
  }

  function startLoop() {
    if (timer) clearInterval(timer);
    const ms = TEMPO_MS[mode] || 245;
    timer = setInterval(tick, ms);
  }

  function setMusicMode(nextMode, opts = {}) {
    const key = String(nextMode || 'zeal').trim();
    const mappedSynth = SYNTH_MODE_MAP[key] || (SCALES[key] ? key : 'zeal');
    const changedMusic = key !== musicMode;
    musicMode = OST_TRACKS[key] ? key : mappedSynth;

    if (mappedSynth !== mode) {
      mode = mappedSynth;
      step = 0;
      if (timer) startLoop();
    }

    if (hasHtmlAudio && (changedMusic || opts.force || !ostActive)) {
      playOstTrack(musicMode, opts);
    }
  }

  function setMode(nextMode) {
    setMusicMode(nextMode);
  }

  // ---- Layered Combat Foley & UI SFX ----

  function sfx(name) {
    if (!unlock() || muted) return;
    switch (name) {
      case 'cursor':
        playPluck(880, 0.075, { style: 'celesta', gain: 0.075, wet: 0.20, shimmer: 0 });
        playTone(660, 0.042, 'triangle', 0.055, 0, 780, { wet: 0.12 });
        break;

      case 'confirm':
        playPluck(587.33, 0.18, { style: 'celesta', gain: 0.095, pan: -0.15, wet: 0.38, shimmer: 0.14 });
        playPluck(880.00, 0.28, { style: 'celesta', gain: 0.10, delay: 0.05, pan: 0.15, wet: 0.46, shimmer: 0.20 });
        playTone(1174.66, 0.22, 'sine', 0.05, 0.08, null, { wet: 0.50 });
        break;

      case 'cancel':
        playTone(392.00, 0.11, 'triangle', 0.085, 0, 261.63, { wet: 0.22 });
        playTone(261.63, 0.14, 'sine', 0.075, 0.04, 196.00, { wet: 0.26 });
        break;

      case 'slash':
        // Blade whoosh + steel harmonic ring + impact thump
        playNoiseBurst(0.14, { freq: 3800, endFreq: 780, filterType: 'bandpass', q: 1.5, gain: 0.19, pan: -0.2, wet: 0.28 });
        playTone(980, 0.11, 'sawtooth', 0.10, 0, 240, { filterFreq: 3200, filterEnd: 420, wet: 0.26 });
        playTone(2240, 0.16, 'sine', 0.055, 0.02, 1680, { wet: 0.42 });
        playKick(0.02, 0.15, 160, 52, 0.12);
        break;

      case 'gunblade':
        // 1. Metallic chamber lock click
        playClockTick(0, 0.14, true);
        playTone(1720, 0.038, 'square', 0.06, 0.012, 920, { filterType: 'bandpass', filterFreq: 2400, q: 3.0, wet: 0.18 });
        // 2. Blade whip
        playNoiseBurst(0.09, { delay: 0.02, freq: 4400, endFreq: 1200, filterType: 'bandpass', q: 1.4, gain: 0.15, wet: 0.22 });
        // 3. Resonant trigger ignition crack
        playNoiseBurst(0.24, { delay: 0.048, freq: 2600, endFreq: 320, filterType: 'lowpass', q: 1.6, gain: 0.28, wet: 0.46 });
        playTone(1320, 0.22, 'sawtooth', 0.16, 0.048, 220, { filterFreq: 4800, filterEnd: 480, wet: 0.42 });
        playTone(2640, 0.18, 'triangle', 0.10, 0.052, 660, { wet: 0.48 });
        // 4. Heavy sub-bass punch
        playKick(0.05, 0.30, 195, 36, 0.28);
        break;

      case 'magic':
        // Crystalline shimmer chord + sweeping resonant vortex
        playNoiseBurst(0.45, { freq: 480, endFreq: 3800, filterType: 'bandpass', q: 3.2, gain: 0.11, wet: 0.68, shimmer: 0.26 });
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
          playPluck(f, 0.56, {
            style: 'glass',
            gain: 0.068,
            delay: i * 0.042,
            pan: (i - 2) * 0.26,
            wet: 0.72,
            shimmer: 0.38,
          });
        });
        playTone(261.63, 0.48, 'sine', 0.10, 0, 523.25, { wet: 0.52 });
        break;

      case 'heal':
        // Ascending angelic harp glissando + warm glowing choir breath
        playChoirPad([523.25, 659.25, 783.99], 0.85, { vowel: 'ah', gain: 0.055, attack: 0.14, release: 0.55, wet: 0.78 });
        [523.25, 587.33, 659.25, 783.99, 987.77, 1046.5, 1318.5, 1567.98].forEach((f, i) => {
          playPluck(f, 0.62, {
            style: 'harp',
            gain: 0.065,
            delay: i * 0.048,
            pan: -0.5 + i * 0.14,
            wet: 0.72,
            shimmer: 0.34,
          });
        });
        break;

      case 'break':
        // Heavy metallic glass shatter + seismic low boom
        playTimpani(58, 0, 0.30, 0.85);
        playKick(0, 0.28, 175, 32, 0.36);
        playNoiseBurst(0.42, { freq: 5200, endFreq: 1400, filterType: 'highpass', q: 1.2, gain: 0.22, wet: 0.62 });
        [1480, 1940, 2380, 2790, 3260, 1720, 2110].forEach((f, i) => {
          playPluck(f, 0.34 + (i % 3) * 0.11, {
            style: 'musicbox',
            gain: 0.062,
            delay: 0.015 + i * 0.022,
            pan: (i % 2 === 0 ? -1 : 1) * (0.25 + (i % 4) * 0.18),
            wet: 0.64,
            shimmer: 0.20,
          });
        });
        playTone(330, 0.38, 'sawtooth', 0.14, 0, 62, { filterFreq: 1800, filterEnd: 220, wet: 0.42 });
        break;

      case 'tech':
        // Triumphant rising harmonic chord + starry shimmer
        playBrass(261.63, 0.45, { gain: 0.09, delay: 0.06, pan: -0.22, wet: 0.56 });
        playBrass(392.00, 0.45, { gain: 0.09, delay: 0.08, pan: 0.22, wet: 0.56 });
        [392.00, 523.25, 659.25, 783.99, 987.77, 1046.5, 1318.5].forEach((f, i) => {
          playPluck(f, 0.58, {
            style: 'celesta',
            gain: 0.082,
            delay: i * 0.045,
            pan: (i - 3) * 0.22,
            wet: 0.68,
            shimmer: 0.36,
          });
        });
        playNoiseBurst(0.32, { delay: 0.12, freq: 3400, endFreq: 7200, filterType: 'highpass', gain: 0.075, wet: 0.65, shimmer: 0.30 });
        break;

      case 'summon':
        // Deep celestial dragon-horn resonance + seismic sub roar + radiant choir swell
        playNoiseBurst(1.15, { freq: 180, endFreq: 980, filterType: 'lowpass', q: 2.2, gain: 0.20, attack: 0.18, wet: 0.72 });
        playTimpani(65.41, 0, 0.30, 1.35);
        playKick(0.08, 0.28, 118, 28, 0.55);
        [65.41, 98.00, 130.81, 196.00].forEach((f, i) => {
          playBrass(f, 1.35, { gain: i < 2 ? 0.105 : 0.075, attack: 0.16, release: 0.65, brightness: 4.2, pan: (i - 1.5) * 0.25, wet: 0.78 });
        });
        playChoirPad([261.63, 329.63, 392.00, 523.25], 1.45, { vowel: 'ah', gain: 0.095, attack: 0.32, release: 0.85, delay: 0.12, wet: 0.85 });
        [1046.5, 1318.5, 1567.98, 2093.0].forEach((f, i) => {
          playPluck(f, 0.95, { style: 'glass', gain: 0.055, delay: 0.42 + i * 0.07, pan: (i - 1.5) * 0.35, wet: 0.80, shimmer: 0.45 });
        });
        break;

      case 'chest':
        // Classic sparkling discovery jingle
        [
          [587.33, 0.00], [659.25, 0.07], [739.99, 0.14], [880.00, 0.21],
          [1174.66, 0.29], [1479.98, 0.36],
        ].forEach(([f, d], i) => {
          playPluck(f, i >= 4 ? 0.68 : 0.28, {
            style: i >= 4 ? 'celesta' : 'musicbox',
            gain: i >= 4 ? 0.10 : 0.082,
            delay: d,
            pan: -0.35 + i * 0.14,
            wet: 0.62,
            shimmer: 0.32,
          });
        });
        playStringPad([293.66, 440.00, 587.33], 0.55, { delay: 0.28, gain: 0.055, attack: 0.06, release: 0.45, wet: 0.65 });
        break;

      case 'era':
        // Chrono-warp reverse-envelope shimmer
        [261.63, 329.63, 392.00, 493.88, 587.33].forEach((f, i) => {
          playTone(f * 0.82, 0.62, 'triangle', 0.065, i * 0.03, f * 1.64, {
            attack: 0.42,
            pan: (i - 2) * 0.26,
            wet: 0.78,
            shimmer: 0.40,
          });
        });
        playNoiseBurst(0.68, { freq: 320, endFreq: 4800, filterType: 'bandpass', q: 2.0, gain: 0.13, attack: 0.40, wet: 0.74, shimmer: 0.30 });
        playPluck(1046.5, 0.95, { style: 'glass', gain: 0.09, delay: 0.56, wet: 0.84, shimmer: 0.48 });
        playPluck(1567.98, 0.95, { style: 'celesta', gain: 0.07, delay: 0.62, wet: 0.84, shimmer: 0.48 });
        break;

      case 'parry':
        // Crisp metallic katana/gunblade spark chime + resonant harmonic ring
        playKick(0, 0.14, 210, 68, 0.09);
        playNoiseBurst(0.05, { freq: 5800, endFreq: 2400, filterType: 'bandpass', q: 1.8, gain: 0.20, pan: -0.1, wet: 0.28 });
        playTone(1880, 0.055, 'square', 0.065, 0, 1240, { filterType: 'bandpass', filterFreq: 3200, q: 3.4, wet: 0.24 });
        // Bright steel spark chimes
        [2637.02, 3951.07, 5274.04].forEach((f, i) => {
          playPluck(f, 0.42 + i * 0.08, {
            style: 'musicbox',
            gain: 0.072 - i * 0.012,
            delay: i * 0.008,
            pan: (i - 1) * 0.32,
            wet: 0.62,
            shimmer: 0.34,
          });
        });
        // Resonant harmonic blade ring
        playTone(1760.0, 0.68, 'sine', 0.072, 0.006, 1748.0, { attack: 0.004, pan: -0.18, wet: 0.72, shimmer: 0.28 });
        playTone(1767.5, 0.64, 'sine', 0.060, 0.006, 1756.0, { attack: 0.004, pan: 0.18, wet: 0.72, shimmer: 0.28 });
        playTone(880.0, 0.52, 'triangle', 0.048, 0.01, 872.0, { attack: 0.005, wet: 0.58 });
        break;

      case 'stagger':
        // Crystalline glass shatter + deep sub-bass drop
        playTone(138.0, 0.68, 'sine', 0.28, 0, 34.0, { attack: 0.006, wet: 0.22 });
        playTimpani(54.0, 0.01, 0.28, 0.92);
        playKick(0, 0.26, 185, 34, 0.34);
        playNoiseBurst(0.36, { freq: 4400, endFreq: 1500, filterType: 'highpass', q: 1.3, gain: 0.22, wet: 0.64, shimmer: 0.22 });
        playNoiseBurst(0.24, { delay: 0.055, freq: 6200, endFreq: 2100, filterType: 'bandpass', q: 1.6, gain: 0.14, pan: 0.28, wet: 0.58 });
        [1580, 2040, 2490, 2960, 3420, 3890, 1820, 2710].forEach((f, i) => {
          playPluck(f, 0.30 + (i % 3) * 0.12, {
            style: i % 2 === 0 ? 'glass' : 'musicbox',
            gain: 0.060,
            delay: 0.012 + i * 0.022,
            pan: (i % 2 === 0 ? -1 : 1) * (0.22 + (i % 4) * 0.19),
            wet: 0.68,
            shimmer: 0.32,
          });
        });
        playTone(440.0, 0.42, 'sawtooth', 0.11, 0, 82.0, { filterFreq: 2200, filterEnd: 240, wet: 0.46 });
        break;

      case 'item':
        // Sparkling ascending celesta/bell arpeggio
        playTone(523.25, 0.42, 'sine', 0.058, 0, null, { attack: 0.02, wet: 0.54 });
        [523.25, 659.25, 783.99, 987.77, 1046.50, 1318.51, 1567.98].forEach((f, i) => {
          playPluck(f, i >= 5 ? 0.62 : 0.36, {
            style: i >= 5 ? 'musicbox' : 'celesta',
            gain: 0.066 + (i === 6 ? 0.018 : 0),
            delay: i * 0.046,
            pan: -0.45 + i * 0.15,
            wet: 0.68,
            shimmer: 0.38,
          });
        });
        playNoiseBurst(0.26, { delay: 0.24, freq: 6200, endFreq: 9000, filterType: 'highpass', q: 1.0, gain: 0.052, wet: 0.72, shimmer: 0.36 });
        break;

      case 'forge':
        // Heavy anvil hammer strike + glowing metallic sizzle
        playKick(0, 0.28, 190, 42, 0.22);
        playNoiseBurst(0.06, { freq: 1400, endFreq: 320, filterType: 'lowpass', q: 1.2, gain: 0.26, wet: 0.26 });
        // Resonant iron anvil inharmonic partials
        [
          { f: 587.33, g: 0.11, d: 0.85, pan: -0.10 },
          { f: 1174.66, g: 0.09, d: 0.92, pan: 0.12 },
          { f: 1732.0, g: 0.078, d: 0.78, pan: -0.22 },
          { f: 2410.0, g: 0.062, d: 0.66, pan: 0.24 },
          { f: 3190.0, g: 0.048, d: 0.54, pan: -0.15 },
        ].forEach((p) => {
          playTone(p.f, p.d, 'triangle', p.g, 0.004, p.f * 0.996, { attack: 0.003, pan: p.pan, wet: 0.64, shimmer: 0.20 });
        });
        // Glowing quench sizzle + flying spark ticks
        playNoiseBurst(0.62, { delay: 0.09, freq: 4800, endFreq: 2200, filterType: 'bandpass', q: 1.1, gain: 0.12, attack: 0.035, pan: 0.14, wet: 0.48 });
        playNoiseBurst(0.45, { delay: 0.14, freq: 7200, filterType: 'highpass', q: 0.9, gain: 0.055, attack: 0.04, pan: -0.18, wet: 0.54 });
        [2960, 3520, 4186].forEach((f, i) => {
          playPluck(f, 0.16, { style: 'musicbox', gain: 0.042, delay: 0.08 + i * 0.065, pan: (i % 2 === 0 ? -0.38 : 0.38), wet: 0.45 });
        });
        break;

      case 'buy':
        // Bright cheerful brass coin chime
        playNoiseBurst(0.025, { freq: 5400, filterType: 'highpass', q: 1.4, gain: 0.075, wet: 0.18 });
        playPluck(987.77, 0.26, { style: 'musicbox', gain: 0.095, delay: 0, pan: -0.16, wet: 0.44, shimmer: 0.22 });
        playTone(987.77, 0.12, 'triangle', 0.065, 0, null, { attack: 0.004, pan: -0.12, wet: 0.28 });
        playPluck(1318.51, 0.54, { style: 'celesta', gain: 0.11, delay: 0.072, pan: 0.16, wet: 0.58, shimmer: 0.32 });
        playTone(1318.51, 0.38, 'triangle', 0.068, 0.072, null, { attack: 0.004, pan: 0.12, wet: 0.42 });
        playPluck(1975.53, 0.48, { style: 'musicbox', gain: 0.058, delay: 0.092, pan: 0.28, wet: 0.62, shimmer: 0.34 });
        playPluck(2637.02, 0.42, { style: 'glass', gain: 0.042, delay: 0.115, pan: -0.22, wet: 0.66, shimmer: 0.36 });
        break;

      case 'campfire':
        // Warm acoustic harp pluck + soft crackling ember
        playNoiseBurst(0.95, { freq: 240, endFreq: 140, filterType: 'lowpass', q: 0.8, gain: 0.055, attack: 0.22, wet: 0.42 });
        [196.00, 293.66, 369.99, 440.00, 493.88].forEach((f, i) => {
          playPluck(f, 1.15, {
            style: 'harp',
            gain: 0.072 - i * 0.006,
            delay: i * 0.078,
            pan: -0.32 + i * 0.16,
            wet: 0.72,
            shimmer: 0.22,
          });
        });
        [0.06, 0.24, 0.49, 0.71].forEach((t, i) => {
          playNoiseBurst(0.022, {
            delay: t,
            freq: 2800 + i * 520,
            filterType: 'bandpass',
            q: 2.8,
            gain: 0.048 - (i % 2) * 0.012,
            pan: (i % 2 === 0 ? -0.34 : 0.34),
            wet: 0.30,
          });
        });
        break;

      case 'battleTransition':
        // Dramatic sweeping glass/time-warp whoosh
        playNoiseBurst(0.76, { freq: 220, endFreq: 4800, filterType: 'bandpass', q: 2.2, gain: 0.18, attack: 0.34, wet: 0.72, shimmer: 0.32 });
        playNoiseBurst(0.38, { delay: 0.36, freq: 5200, endFreq: 680, filterType: 'bandpass', q: 1.4, gain: 0.20, wet: 0.68 });
        [293.66, 349.23, 440.00, 523.25].forEach((f, i) => {
          playTone(f * 0.78, 0.56, 'sawtooth', 0.048, i * 0.024, f * 1.18, {
            attack: 0.30,
            filterFreq: 640,
            filterEnd: 3200,
            q: 1.8,
            pan: (i - 1.5) * 0.28,
            wet: 0.66,
            shimmer: 0.26,
          });
        });
        [1318.51, 1567.98, 2093.0, 2637.02, 3135.96].forEach((f, i) => {
          playPluck(f, 0.44, {
            style: 'glass',
            gain: 0.062,
            delay: 0.24 + i * 0.036,
            pan: (i % 2 === 0 ? -1 : 1) * (0.28 + i * 0.12),
            wet: 0.76,
            shimmer: 0.40,
          });
        });
        playTimpani(73.42, 0.40, 0.24, 0.78);
        playKick(0.40, 0.24, 155, 38, 0.28);
        break;

      case 'fanfare': {
        // Classic triumphant brass victory fanfare with harmonized chords, snare roll & harp flourish!
        // Intro snare roll
        for (let i = 0; i < 6; i++) {
          playSnare(i * 0.048, 0.055 + i * 0.009, 0.06);
        }
        const phrase = [
          // Triplet pickup + sustained heroic C
          { t: 0.00, d: 0.11, chord: [523.25, 392.00, 261.63] },
          { t: 0.12, d: 0.11, chord: [523.25, 392.00, 261.63] },
          { t: 0.24, d: 0.11, chord: [523.25, 392.00, 261.63] },
          { t: 0.36, d: 0.30, chord: [523.25, 392.00, 329.63, 130.81], timp: 130.81 },
          // Classic bVI (Ab) -> bVII (Bb) -> I (C)!
          { t: 0.70, d: 0.30, chord: [415.30, 311.13, 207.65, 103.83], timp: 103.83 },
          { t: 1.04, d: 0.30, chord: [466.16, 349.23, 233.08, 116.54], timp: 116.54 },
          { t: 1.38, d: 0.19, chord: [523.25, 392.00, 329.63, 261.63] },
          { t: 1.58, d: 0.12, chord: [466.16, 349.23, 293.66] },
          { t: 1.72, d: 0.92, chord: [523.25, 392.00, 329.63, 261.63, 130.81], timp: 130.81, crash: true },
        ];
        for (const ev of phrase) {
          ev.chord.forEach((f, idx) => {
            playBrass(f, ev.d, {
              delay: ev.t,
              gain: idx === 0 ? 0.085 : 0.060,
              brightness: ev.crash ? 6.0 : 5.0,
              pan: (idx % 2 === 0 ? -0.18 : 0.18),
              wet: 0.54,
            });
          });
          if (ev.timp) playTimpani(ev.timp, ev.t, 0.22, ev.crash ? 1.2 : 0.45);
          if (ev.crash) {
            playNoiseBurst(1.15, { delay: ev.t, freq: 5200, filterType: 'highpass', gain: 0.13, wet: 0.72 });
            playStringPad([261.63, 329.63, 392.00, 523.25], 0.95, { delay: ev.t, gain: 0.072, attack: 0.08, release: 0.75, wet: 0.72 });
            [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((hf, hi) => {
              playPluck(hf, 0.80, { style: 'harp', gain: 0.06, delay: ev.t + 0.04 + hi * 0.055, pan: -0.45 + hi * 0.18, wet: 0.72, shimmer: 0.36 });
            });
          }
        }
        break;
      }

      default:
        playPluck(523.25, 0.20, { style: 'celesta', gain: 0.075, wet: 0.35 });
    }
  }

  function victoryFanfare(opts = {}) {
    if (opts && opts.useOst) {
      setMusicMode('victory');
      return;
    }
    sfx('fanfare');
  }

  let activeAcousticZone = 'plaza';
  const acousticBuffers = new Map();

  function setAcousticEnvironment(zoneKey) {
    const key = ACOUSTIC_ZONES[zoneKey] ? zoneKey : 'plaza';
    activeAcousticZone = key;
    if (!ctx || !reverb || !wetBus || !wetFilter) return false;
    const cfg = ACOUSTIC_ZONES[key];
    try {
      if (!acousticBuffers.has(key)) {
        acousticBuffers.set(key, createHallImpulse(ctx, cfg.decay, cfg.preDelay));
      }
      reverb.buffer = acousticBuffers.get(key);
      applyDynamicMix(0.25);
      return true;
    } catch { return false; }
  }

  function applyDynamicMix(tau = 0.16) {
    if (!ctx || !wetBus || !wetFilter) return;
    const cfg = ACOUSTIC_ZONES[activeAcousticZone] || ACOUSTIC_ZONES.plaza;
    const targetWet = Math.max(0.08, Math.min(0.85, cfg.wet * (1.12 - intensity * 0.34)));
    const targetDry = 0.78 + intensity * 0.20;
    const targetWetCutoff = Math.max(900, Math.min(18000, cfg.cutoff * (0.72 + intensity * 0.45)));
    const targetMusicCutoff = clampHz(1800 + intensity * 14200);
    const now = ctx.currentTime;
    const applyParam = (param, val) => {
      if (!param) return;
      if (typeof param.setTargetAtTime === 'function') param.setTargetAtTime(val, now, tau);
      else param.value = val;
    };
    applyParam(wetBus.gain, targetWet);
    if (dryBus) applyParam(dryBus.gain, targetDry);
    applyParam(wetFilter.frequency, targetWetCutoff);
    if (musicFilter && !hitstopDuckActive) {
      applyParam(musicFilter.frequency, targetMusicCutoff);
    }
  }

  function setIntensity(level) {
    const v = clamp01(level);
    intensity = v;
    musicDirector.setIntensity(v);
    if (ctx) {
      try { applyDynamicMix(0.16); } catch { /* ignore headless param errors */ }
    }
    return intensity;
  }

  function triggerHitstopDuck(ms = 75) {
    const raw = Number(ms);
    const durMs = Number.isFinite(raw) ? Math.max(0, Math.min(600, raw)) : 75;
    if (hitstopDuckTimer != null) {
      clearTimeout(hitstopDuckTimer);
      hitstopDuckTimer = null;
    }
    if (durMs <= 0) {
      hitstopDuckActive = false;
      hitstopDuckUntilMs = 0;
      hitstopDuckFactor = 1.0;
      hitstopDuckFrom = 1.0;
      hitstopDuckTo = 1.0;
      hitstopDuckDurMs = 0;
      applyAllDeckVolumes();
      if (ctx && musicBus && musicFilter) {
        const now = ctx.currentTime;
        const baseCutoff = clampHz(1800 + intensity * 14200);
        try {
          musicBus.gain.cancelScheduledValues?.(now);
          musicFilter.frequency.cancelScheduledValues?.(now);
          if (typeof musicBus.gain.setTargetAtTime === 'function') {
            musicBus.gain.setTargetAtTime(1.0, now, 0.05);
            musicFilter.frequency.setTargetAtTime(baseCutoff, now, 0.06);
          } else {
            musicBus.gain.value = 1.0;
            musicFilter.frequency.value = baseCutoff;
          }
        } catch { /* ignore headless AudioParam errors */ }
      }
      return false;
    }

    hitstopDuckActive = true;
    hitstopDuckUntilMs = nowMs() + durMs;
    hitstopDuckFactor = 0.28;
    hitstopDuckFrom = 0.28;
    hitstopDuckTo = 0.28;
    hitstopDuckDurMs = 0;
    applyAllDeckVolumes();

    if (ctx && musicBus && musicFilter) {
      const now = ctx.currentTime;
      const durSec = durMs / 1000;
      const baseCutoff = clampHz(1800 + intensity * 14200);
      const duckCutoff = clampHz(Math.max(420, baseCutoff * 0.22));
      try {
        musicBus.gain.cancelScheduledValues?.(now);
        musicFilter.frequency.cancelScheduledValues?.(now);
        if (typeof musicBus.gain.setTargetAtTime === 'function') {
          musicBus.gain.setTargetAtTime(0.28, now, 0.008);
          musicBus.gain.setTargetAtTime(1.0, now + durSec * 0.45, Math.max(0.055, durSec * 0.55));
          musicFilter.frequency.setTargetAtTime(duckCutoff, now, 0.008);
          musicFilter.frequency.setTargetAtTime(baseCutoff, now + durSec * 0.45, Math.max(0.06, durSec * 0.6));
        } else {
          musicBus.gain.value = 0.28;
          musicFilter.frequency.value = duckCutoff;
        }
      } catch { /* ignore headless AudioParam errors */ }
    }

    hitstopDuckTimer = setTimeout(() => {
      hitstopDuckTimer = null;
      hitstopDuckActive = false;
      hitstopDuckUntilMs = 0;
      if (disposed) return;
      if (hasHtmlAudio) {
        hitstopDuckFrom = hitstopDuckFactor;
        hitstopDuckTo = 1.0;
        hitstopDuckStartMs = nowMs();
        hitstopDuckDurMs = 160;
        scheduleFadeTick();
      } else {
        hitstopDuckFactor = 1.0;
        hitstopDuckFrom = 1.0;
        hitstopDuckTo = 1.0;
        hitstopDuckDurMs = 0;
      }
    }, Math.round(durMs));
    if (hitstopDuckTimer && typeof hitstopDuckTimer.unref === 'function') {
      hitstopDuckTimer.unref();
    }
    return true;
  }

  function updateListener(x = 0, y = 1.6, z = 0, yaw = Math.PI) {
    const lx = Number.isFinite(x) ? x : 0;
    const ly = Number.isFinite(y) ? y : 1.6;
    const lz = Number.isFinite(z) ? z : 0;
    const lyaw = Number.isFinite(yaw) ? yaw : Math.PI;
    listenerPos = { x: lx, y: ly, z: lz, yaw: lyaw };
    if (!ctx || !ctx.listener) return;
    const L = ctx.listener;
    const fx = Math.sin(lyaw);
    const fz = Math.cos(lyaw);
    try {
      if (L.positionX) {
        const now = ctx.currentTime;
        L.positionX.setValueAtTime(lx, now);
        L.positionY.setValueAtTime(ly, now);
        L.positionZ.setValueAtTime(lz, now);
        L.forwardX.setValueAtTime(fx, now);
        L.forwardY.setValueAtTime(0, now);
        L.forwardZ.setValueAtTime(fz, now);
        L.upX.setValueAtTime(0, now);
        L.upY.setValueAtTime(1, now);
        L.upZ.setValueAtTime(0, now);
      } else if (typeof L.setPosition === 'function') {
        L.setPosition(lx, ly, lz);
        L.setOrientation?.(fx, 0, fz, 0, 1, 0);
      }
    } catch { /* ignore headless AudioListener errors */ }
  }

  function computeSpatialPan(opts = {}) {
    if (!opts || Number.isFinite(opts.pan)) return null;
    const hasDelta = Number.isFinite(opts.dx) || Number.isFinite(opts.dz);
    const hasCoords = Number.isFinite(opts.x) || Number.isFinite(opts.z)
      || Number.isFinite(opts.listenerX) || Number.isFinite(opts.listenerZ);
    if (!hasDelta && !hasCoords) return null;

    const lx = Number.isFinite(opts.listenerX) ? opts.listenerX : listenerPos.x;
    const ly = Number.isFinite(opts.listenerY) ? opts.listenerY : listenerPos.y;
    const lz = Number.isFinite(opts.listenerZ) ? opts.listenerZ : listenerPos.z;
    const yaw = Number.isFinite(opts.listenerYaw) ? opts.listenerYaw : listenerPos.yaw;
    const dx = hasDelta ? (Number.isFinite(opts.dx) ? opts.dx : 0) : ((Number.isFinite(opts.x) ? opts.x : 0) - lx);
    const dy = Number.isFinite(opts.dy) ? opts.dy : ((Number.isFinite(opts.y) ? opts.y : ly) - ly);
    const dz = hasDelta ? (Number.isFinite(opts.dz) ? opts.dz : 0) : ((Number.isFinite(opts.z) ? opts.z : 0) - lz);

    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    // Right-hand basis: forward (sin yaw, 0, cos yaw) × up (0, 1, 0) = (-cos yaw, 0, sin yaw)
    const rx = -fz;
    const rz = fx;
    const rightProj = dx * rx + dz * rz;
    const fwdProj = dx * fx + dz * fz;
    const dist = Math.max(0.5, Math.hypot(dx, dy, dz));
    const azimuthRad = (dx === 0 && dz === 0) ? 0 : Math.atan2(rightProj, fwdProj);
    const b = computeBinauralPan(azimuthRad, dist, {
      refDist: Number.isFinite(opts.refDist) ? opts.refDist : 2.8,
      maxDist: Number.isFinite(opts.maxDist) ? opts.maxDist : 55,
    });
    const sum = b.leftGain + b.rightGain;
    const pan = sum > 1e-5 ? Math.max(-1, Math.min(1, (b.rightGain - b.leftGain) / sum)) : 0;
    return { ...b, pan };
  }

  function playSpatialSfx(name, opts = {}) {
    if (!ctx || muted || !dryBus) return false;
    const occluded = Boolean(opts.occluded);
    const hasForcedPan = Number.isFinite(opts.pan);
    const binaural = hasForcedPan ? null : computeSpatialPan(opts);
    const now = ctx.currentTime;
    try {
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      const baseCut = binaural ? clampHz(binaural.lpfHz) : 16000;
      filt.frequency.value = occluded ? Math.min(780, baseCut) : baseCut;
      const wetG = ctx.createGain();
      wetG.gain.value = occluded ? 0.12 : 0.34;
      filt.connect(dryBus);
      filt.connect(wetG);
      if (reverb) wetG.connect(reverb);

      let dest = filt;
      if (binaural && typeof ctx.createChannelMerger === 'function' && typeof ctx.createDelay === 'function') {
        const gL = ctx.createGain();
        const gR = ctx.createGain();
        gL.gain.value = binaural.leftGain;
        gR.gain.value = binaural.rightGain;
        const itdSec = Math.min(0.01, Math.abs(binaural.itdMs) / 1000);
        const merger = ctx.createChannelMerger(2);
        const input = ctx.createGain();
        input.gain.value = 1;
        if (itdSec > 0.00002) {
          const delay = ctx.createDelay(0.02);
          delay.delayTime.value = itdSec;
          if (binaural.itdMs >= 0) {
            input.connect(delay);
            delay.connect(gL);
            input.connect(gR);
          } else {
            input.connect(gL);
            input.connect(delay);
            delay.connect(gR);
          }
        } else {
          input.connect(gL);
          input.connect(gR);
        }
        gL.connect(merger, 0, 0);
        gR.connect(merger, 0, 1);
        merger.connect(filt);
        dest = input;
      } else {
        const panner = makePanner(hasForcedPan ? opts.pan : (binaural ? binaural.pan : 0));
        panner.connect(filt);
        dest = panner;
      }

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      if (name === 'break') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(165 + Math.random() * 45, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.18);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.28, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.connect(gain); gain.connect(dest);
        osc.start(now); osc.stop(now + 0.24);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(name === 'step' ? 140 : 420, now);
        osc.frequency.exponentialRampToValueAtTime(80, now + 0.09);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.14, now + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        osc.connect(gain); gain.connect(dest);
        osc.start(now); osc.stop(now + 0.13);
      }
      return true;
    } catch { return false; }
  }

  function playFootstep(surface = 'stone', sprinting = false) {
    const surf = resolveSurface(surface);
    lastSurface = surf;
    if (!ctx || muted || !dryBus) return false;
    const now = ctx.currentTime;
    try {
      const jit = 0.88 + Math.random() * 0.24;
      const sprintBoost = sprinting ? 1.12 : 1.0;
      const vol = sprinting ? 0.105 : 0.066;
      const atk = sprinting ? 0.003 : 0.006;

      if (surf === 'wood') {
        // Hollow wooden deck thud + dry heel knock
        playTone(158 * jit * sprintBoost, 0.072, 'triangle', vol * 0.95, 0, 62, {
          attack: atk, filterType: 'bandpass', filterFreq: 330 * jit, q: 3.0, wet: 0.14,
        });
        playNoiseBurst(0.026, { freq: 680 * jit, endFreq: 260, filterType: 'bandpass', q: 2.2, gain: vol * 0.72, attack: atk, wet: 0.10 });
      } else if (surf === 'grass') {
        // Soft grass/earth brush + muted low heel cushion
        playTone(88 * jit, 0.075, 'sine', vol * 0.58, 0, 46, {
          attack: 0.010, filterType: 'lowpass', filterFreq: 760 * jit, wet: 0.06,
        });
        playNoiseBurst(0.095, { freq: 1150 * jit * sprintBoost, endFreq: 520, filterType: 'bandpass', q: 0.9, gain: vol * 0.85, attack: 0.012, wet: 0.05 });
      } else if (surf === 'water') {
        // Water splash shimmer driven by koi-splash preset contour
        const splash = FOLEY_PRESETS['koi-splash'];
        playTone(320 * jit * sprintBoost, 0.095, 'sine', vol * 0.75, 0, 128, {
          attack: atk, filterType: 'bandpass', filterFreq: splash.cutoffHz * jit * 1.4, q: splash.q, wet: 0.34, shimmer: 0.10,
        });
        playTone(620 * jit, 0.055, 'sine', vol * 0.36, 0.014, 980 * jit, { attack: 0.006, wet: 0.38, shimmer: 0.14 });
        playNoiseBurst(0.14, { freq: 1850 * jit, endFreq: 950, filterType: 'bandpass', q: 1.3, gain: vol * 0.92, attack: 0.008, wet: 0.34, shimmer: 0.12 });
      } else if (surf === 'metal') {
        // Metallic deck clank with inharmonic steel partials + crisp scuff
        playTone(410 * jit * sprintBoost, 0.085, 'square', vol * 0.42, 0, 290, {
          attack: 0.002, filterType: 'bandpass', filterFreq: 1450 * jit, q: 4.2, wet: 0.22,
        });
        playTone(1190 * jit, 0.095, 'triangle', vol * 0.34, 0.002, 860, {
          attack: 0.002, filterType: 'bandpass', filterFreq: 2100 * jit, q: 3.6, wet: 0.24,
        });
        playNoiseBurst(0.065, { freq: 3200 * jit, endFreq: 1400, filterType: 'bandpass', q: 2.0, gain: vol * 0.68, attack: 0.002, wet: 0.20 });
      } else if (surf === 'crystal') {
        // Crystalline astral step with glass-modal overtone ping
        playTone(1180 * jit * sprintBoost, 0.16, 'sine', vol * 0.46, 0, 1140 * jit, {
          attack: 0.003, wet: 0.42, shimmer: 0.24,
        });
        playTone(1180 * 2.32 * jit, 0.11, 'sine', vol * 0.26, 0.004, null, {
          attack: 0.003, wet: 0.48, shimmer: 0.26,
        });
        playNoiseBurst(0.032, { freq: 4600 * jit, filterType: 'highpass', q: 1.4, gain: vol * 0.38, attack: 0.003, wet: 0.36, shimmer: 0.18 });
      } else {
        // Crisp marble/stone heel tap
        playTone(235 * jit * sprintBoost, 0.056, 'triangle', vol * 0.88, 0, 88, {
          attack: atk, filterType: 'bandpass', filterFreq: 720 * jit, q: 2.4, wet: 0.18,
        });
        playNoiseBurst(0.028, { freq: 2100 * jit * sprintBoost, endFreq: 980, filterType: 'bandpass', q: 3.2, gain: vol * 0.72, attack: 0.002, wet: 0.16 });
      }
      return true;
    } catch { return false; }
  }

  // ---- Cached Procedural AudioBuffer Stingers (Karplus-Strong & Modal Bar) ----

  function getStingerBuffer(cacheKey, renderFn) {
    if (!ctx) return null;
    if (stingerCache.has(cacheKey)) return stingerCache.get(cacheKey);
    const sr = Number.isFinite(ctx.sampleRate) && ctx.sampleRate > 0 ? ctx.sampleRate : 48000;
    const samples = renderFn(sr);
    if (!samples || !samples.length) return null;
    const buf = ctx.createBuffer(1, samples.length, sr);
    fillAudioBuffer(buf, 0, samples, 0, 1);
    if (stingerCache.size >= 32) {
      const oldestKey = stingerCache.keys().next().value;
      stingerCache.delete(oldestKey);
    }
    stingerCache.set(cacheKey, buf);
    return buf;
  }

  function playStingerBuffer(cacheKey, renderFn, opts = {}) {
    if (!canPlay()) return false;
    try {
      const buf = getStingerBuffer(cacheKey, renderFn);
      if (!buf) return false;
      const now = ctx.currentTime + Math.max(0, Number(opts.delay) || 0);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const g = ctx.createGain();
      g.gain.value = Math.max(0, Math.min(1.5, Number.isFinite(opts.gain) ? opts.gain : 0.24));
      src.connect(g);
      route(g, {
        pan: Number.isFinite(opts.pan) ? opts.pan : 0,
        wet: Number.isFinite(opts.wet) ? opts.wet : 0.58,
        shimmer: Number.isFinite(opts.shimmer) ? opts.shimmer : 0.24,
      });
      src.start(now);
      return true;
    } catch { return false; }
  }

  function playDiscoveryHarp(opts = {}) {
    lastFoley = opts.foleyTag || 'discovery_harp';
    if (!canPlay()) return false;
    const scaleName = opts.scale && MUSIC_SCALES[opts.scale] ? opts.scale : 'lydian';
    const scale = MUSIC_SCALES[scaleName];
    const rootMidi = Number.isFinite(opts.rootMidi) ? Math.round(opts.rootMidi) : 60;
    const strumSec = Number.isFinite(opts.strumSec) ? Math.max(0.02, opts.strumSec) : 0.055;
    const gain = Number.isFinite(opts.gain) ? opts.gain : 0.14;
    const spatial = computeSpatialPan(opts);
    const basePan = Number.isFinite(opts.pan) ? opts.pan : (spatial ? spatial.pan : 0);
    const notes = [0, 2, 3, 4, 6].map((idx) => midiToHz(rootMidi + scale[idx % scale.length] + (idx >= scale.length ? 12 : 0)));
    let played = false;
    notes.forEach((freq, i) => {
      const fKey = `ks:${Math.round(freq * 10)}:${scaleName}`;
      const ok = playStingerBuffer(
        fKey,
        (sr) => synthesizeKarplusStrong(freq, 0.92, { sampleRate: sr, damping: 0.9965, seed: 700 + i * 31 }),
        {
          delay: i * strumSec,
          gain: gain * (i === notes.length - 1 ? 1.15 : 0.92),
          pan: Math.max(-1, Math.min(1, basePan + (i - 2) * 0.22)),
          wet: 0.65,
          shimmer: 0.36,
        },
      );
      if (ok) played = true;
    });
    return played;
  }

  function playEraBell(opts = {}) {
    lastFoley = opts.foleyTag || 'era_chime';
    if (!canPlay()) return false;
    const freq = Number.isFinite(opts.freq) && opts.freq > 20 ? opts.freq : 440;
    const dur = Number.isFinite(opts.durationSec) ? Math.max(0.2, Math.min(3.5, opts.durationSec)) : 1.45;
    const material = opts.material || 'brass';
    const gain = Number.isFinite(opts.gain) ? opts.gain : 0.22;
    const spatial = computeSpatialPan(opts);
    const pan = Number.isFinite(opts.pan) ? opts.pan : (spatial ? spatial.pan : 0);
    const key1 = `mb:${material}:${Math.round(freq * 10)}:${Math.round(dur * 10)}`;
    const ok1 = playStingerBuffer(
      key1,
      (sr) => synthesizeModalBar(freq, dur, { sampleRate: sr, material }),
      { gain, pan: Math.max(-1, pan - 0.14), wet: 0.72, shimmer: 0.28 },
    );
    const key2 = `mb:glass:${Math.round(freq * 15)}:${Math.round(dur * 8)}`;
    const ok2 = playStingerBuffer(
      key2,
      (sr) => synthesizeModalBar(freq * 1.5, dur * 0.8, { sampleRate: sr, material: 'glass' }),
      { delay: 0.045, gain: gain * 0.52, pan: Math.min(1, pan + 0.18), wet: 0.78, shimmer: 0.34 },
    );
    return ok1 || ok2;
  }

  function playFoley(kind, opts = {}) {
    const k = String(kind || 'ui_tick').trim();
    lastFoley = k;

    // Optional ambient bed hook for continuous airship hum
    if (k === 'airship_hum' && opts.continuous != null) {
      if (foleySynth.isSupported) {
        foleySynth.setBed('wind-bed', opts.continuous ? (opts.level ?? 0.28) : 0);
        foleySynth.setBed('chladni-drone', opts.continuous ? (opts.level ?? 0.18) : 0);
      }
      if (!opts.continuous) return foleySynth.isSupported;
    }

    if (k !== 'airship_hum' ? (!unlock() || muted) : !canPlay()) return false;
    const spatial = computeSpatialPan(opts);
    const pan = Number.isFinite(opts.pan) ? opts.pan : (spatial ? spatial.pan : 0);
    const gainScale = Number.isFinite(opts.gain) ? Math.max(0.05, Math.min(2.0, opts.gain)) : 1.0;

    switch (k) {
      case 'gunblade_ring': {
        const sw = FOLEY_PRESETS['switch-click'];
        const gp = FOLEY_PRESETS['glass-ping'];
        playNoiseBurst(sw.decayMs / 1000, { freq: sw.cutoffHz, filterType: sw.filterType, q: sw.q, gain: 0.14 * gainScale, pan, wet: sw.reverbSend });
        playTone(1760, 0.38, 'sawtooth', 0.08 * gainScale, 0.015, 660, { filterType: 'bandpass', filterFreq: 3200, q: 2.8, pan, wet: 0.44 });
        playTone(gp.baseFreq, 0.62, 'sine', 0.072 * gainScale, 0.02, gp.baseFreq * 0.992, { attack: 0.004, pan: Math.max(-1, pan - 0.18), wet: gp.reverbSend, shimmer: 0.26 });
        playTone(gp.baseFreq * 1.006, 0.58, 'sine', 0.055 * gainScale, 0.02, gp.baseFreq * 0.998, { attack: 0.004, pan: Math.min(1, pan + 0.18), wet: gp.reverbSend, shimmer: 0.26 });
        playKick(0.018, 0.18 * gainScale, 190, 44, 0.18);
        return true;
      }

      case 'stagger_shatter': {
        const crack = FOLEY_PRESETS['ceramic-crack'];
        playKick(0, 0.24 * gainScale, 180, 34, 0.30);
        playNoiseBurst(crack.decayMs / 1000 * 2.2, { freq: crack.cutoffHz, endFreq: 900, filterType: crack.filterType, q: crack.q, gain: 0.22 * gainScale, pan, wet: 0.56 });
        const okGlass = playStingerBuffer(
          'mb:glass:1480:7',
          (sr) => synthesizeModalBar(1480, 0.68, { sampleRate: sr, material: 'glass' }),
          { delay: 0.01, gain: 0.18 * gainScale, pan: Math.max(-1, pan - 0.22), wet: 0.68, shimmer: 0.30 },
        );
        const okCer = playStingerBuffer(
          'mb:ceramic:980:6',
          (sr) => synthesizeModalBar(980, 0.56, { sampleRate: sr, material: 'ceramic' }),
          { delay: 0.032, gain: 0.16 * gainScale, pan: Math.min(1, pan + 0.24), wet: 0.62, shimmer: 0.24 },
        );
        return okGlass || okCer || true;
      }

      case 'parry_clang': {
        const sw = FOLEY_PRESETS['switch-click'];
        playNoiseBurst(sw.decayMs / 1000 * 1.4, { freq: 5200, endFreq: 2100, filterType: 'bandpass', q: 2.2, gain: 0.19 * gainScale, pan, wet: 0.30 });
        playStingerBuffer(
          'mb:brass:1760:7',
          (sr) => synthesizeModalBar(1760, 0.72, { sampleRate: sr, material: 'brass' }),
          { gain: 0.20 * gainScale, pan, wet: 0.66, shimmer: 0.32 },
        );
        playTone(2637.02, 0.44, 'sine', 0.062 * gainScale, 0.008, 2610, { attack: 0.003, pan: Math.max(-1, pan - 0.28), wet: 0.64, shimmer: 0.28 });
        playTone(3951.07, 0.34, 'sine', 0.044 * gainScale, 0.012, 3920, { attack: 0.003, pan: Math.min(1, pan + 0.28), wet: 0.68, shimmer: 0.32 });
        return true;
      }

      case 'ui_tick': {
        const sw = FOLEY_PRESETS['switch-click'];
        playNoiseBurst(sw.decayMs / 1000, { freq: sw.cutoffHz, filterType: sw.filterType, q: sw.q, gain: 0.085 * gainScale, pan, wet: sw.reverbSend });
        playTone(sw.baseFreq, 0.032, 'triangle', 0.052 * gainScale, 0, sw.baseFreq * 0.42, { attack: 0.002, pan, wet: 0.10 });
        return true;
      }

      case 'chest_clasp': {
        const sw = FOLEY_PRESETS['switch-click'];
        const tine = FOLEY_PRESETS['music-box-tine'];
        playNoiseBurst(sw.decayMs / 1000, { freq: sw.cutoffHz * 0.85, filterType: sw.filterType, q: sw.q, gain: 0.11 * gainScale, pan, wet: 0.16 });
        playTone(tine.baseFreq * 0.75, 0.14, 'triangle', 0.072 * gainScale, 0.024, tine.baseFreq * 0.5, { attack: 0.004, pan, wet: 0.28 });
        playDiscoveryHarp({ scale: 'pentatonicMajor', rootMidi: 62, strumSec: 0.048, gain: 0.11 * gainScale, pan, foleyTag: 'chest_clasp' });
        return true;
      }

      case 'era_chime': {
        const drone = FOLEY_PRESETS['chladni-drone'];
        const lyd = MUSIC_SCALES.lydian;
        const rootHz = Number.isFinite(opts.freq) && opts.freq > 20 ? opts.freq : midiToHz(69 + lyd[0]);
        playEraBell({ freq: rootHz, material: 'brass', durationSec: 1.5, gain: 0.20 * gainScale, pan, foleyTag: 'era_chime' });
        playTone(drone.baseFreq, 1.15, 'triangle', 0.062 * gainScale, 0, drone.baseFreq * 1.002, {
          attack: 0.14, filterType: drone.filterType, filterFreq: drone.cutoffHz, q: drone.q, pan, wet: drone.reverbSend, shimmer: 0.20,
        });
        return true;
      }

      case 'airship_hum': {
        const wind = FOLEY_PRESETS['wind-bed'];
        const drone = FOLEY_PRESETS['chladni-drone'];
        playTone(drone.baseFreq * 0.5, 0.85, 'triangle', 0.055 * gainScale, 0, drone.baseFreq * 0.52, {
          attack: 0.18, filterType: 'lowpass', filterFreq: 380, q: 1.8, pan, wet: 0.36,
        });
        playNoiseBurst(0.9, { freq: wind.cutoffHz, endFreq: wind.cutoffHz * 1.4, filterType: wind.filterType, q: wind.q, gain: 0.075 * gainScale, attack: 0.22, pan, wet: 0.44 });
        return true;
      }

      default:
        if (Object.prototype.hasOwnProperty.call(FOLEY_PRESETS, k)) {
          return foleySynth.trigger(k, opts);
        }
        return false;
    }
  }

  function getAudioState() {
    const activeDuck = hitstopDuckActive && nowMs() < hitstopDuckUntilMs;
    if (hitstopDuckActive && !activeDuck) {
      hitstopDuckActive = false;
      hitstopDuckUntilMs = 0;
    }
    const dirState = musicDirector.getState();
    return {
      muted,
      mode,
      musicMode,
      ostActive,
      ostBlockedByAutoplay,
      voiceEnabled,
      musicVolume,
      voiceVolume,
      acousticZone: activeAcousticZone,
      intensity,
      directorIntensity: dirState.intensity,
      stemGains: dirState.gains,
      lastFoley,
      lastSurface,
      hitstopDuckActive: activeDuck,
      ctxState: ctx ? ctx.state : 'uninitialized',
    };
  }

  return {
    unlock,
    setMode,
    setMusicMode,
    playOstTrack,
    playVoice,
    stopVoice,
    victoryFanfare,
    sfx,
    playFoley,
    playDiscoveryHarp,
    playEraBell,
    setIntensity,
    triggerHitstopDuck,
    getAudioState,
    setAcousticEnvironment,
    getAcousticEnvironment: () => activeAcousticZone,
    updateListener,
    playSpatialSfx,
    playFootstep,
    setVoiceEnabled(enabled) {
      voiceEnabled = Boolean(enabled);
      if (!voiceEnabled) stopVoice({ restoreDuck: true });
    },
    isVoiceEnabled: () => voiceEnabled,
    setMusicVolume(v) {
      musicVolume = clamp01(v);
      applyAllDeckVolumes();
    },
    getMusicVolume: () => musicVolume,
    setVoiceVolume(v) {
      voiceVolume = clamp01(v);
      if (activeVoice && activeVoice.el) {
        try {
          activeVoice.el.volume = muted ? 0 : clamp01(voiceVolume * (activeVoice.volScale ?? 1));
        } catch {
          // Ignore volume errors
        }
      }
    },
    getVoiceVolume: () => voiceVolume,
    getMusicMode: () => musicMode,
    isOstActive: () => ostActive,
    setMuted(m) {
      muted = Boolean(m);
      foleySynth.setMuted(muted);
      if (master && ctx) {
        const target = muted ? 0 : TARGET_MASTER;
        if (typeof master.gain.setTargetAtTime === 'function') {
          master.gain.setTargetAtTime(target, ctx.currentTime, 0.02);
        } else {
          master.gain.value = target;
        }
      }
      applyAllDeckVolumes();
      if (activeVoice && activeVoice.el) {
        try {
          activeVoice.el.muted = muted;
          activeVoice.el.volume = muted ? 0 : clamp01(voiceVolume * (activeVoice.volScale ?? 1));
        } catch {
          // Ignore mute/volume errors
        }
      }
    },
    isMuted: () => muted,
    dispose() {
      disposed = true;
      cancelFadeTick();
      if (hitstopDuckTimer != null) {
        clearTimeout(hitstopDuckTimer);
        hitstopDuckTimer = null;
      }
      hitstopDuckActive = false;
      hitstopDuckUntilMs = 0;
      foleySynth.dispose();
      stingerCache.clear();
      stopVoice({ restoreDuck: false });
      for (const entry of voiceCache.values()) {
        try {
          entry.el.pause();
          entry.el.removeAttribute('src');
          entry.el.load();
        } catch {
          // Ignore teardown errors
        }
      }
      voiceCache.clear();
      for (const d of decks) {
        try {
          if (d.onError) d.el.removeEventListener('error', d.onError);
          d.el.pause();
          d.el.removeAttribute('src');
          d.el.load();
        } catch {
          // Ignore teardown errors
        }
      }
      ostActive = false;
      activeDeckIdx = -1;
      if (timer) clearInterval(timer);
      timer = null;
      try {
        if (shimmerFeedbackL) shimmerFeedbackL.disconnect();
        if (shimmerFeedbackR) shimmerFeedbackR.disconnect();
        if (shimmerSend) shimmerSend.disconnect();
        if (musicFilter) musicFilter.disconnect();
        if (musicBus) musicBus.disconnect();
        if (dryBus) dryBus.disconnect();
        if (wetBus) wetBus.disconnect();
        if (reverb) reverb.disconnect();
        if (comp) comp.disconnect();
        if (master) master.disconnect();
      } catch {
        // Ignore teardown disconnect errors
      }
      if (ctx) ctx.close().catch(() => {});
      ctx = null;
      master = null;
      comp = null;
      dryBus = null;
      wetBus = null;
      reverb = null;
      wetFilter = null;
      musicBus = null;
      musicFilter = null;
      inMusicTick = false;
      shimmerDelayL = null;
      shimmerDelayR = null;
      shimmerFeedbackL = null;
      shimmerFeedbackR = null;
      shimmerFilter = null;
      shimmerSend = null;
      noiseBuf = null;
    },
  };
}
