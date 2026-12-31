// SRP: Audio mixer + adaptive 3-layer gothic synth + dopamine SFX + haptics + lifecycle hush (zero DOM queries).
import { createAudioMixer } from '../../../../engine/audio-mixer.mjs';

const CHORDS = Object.freeze([
  [55, 82.41, 130.81],
  [49, 73.42, 116.54],
  [58.27, 87.31, 138.59],
  [43.65, 65.41, 103.83],
]);

const RANK_ROOTS = Object.freeze([220, 246.94, 261.63, 293.66, 329.63, 392.0, 440.0]);
const COMBO_PITCH_EVENTS = new Set(['hit', 'sword', 'bow']);
const ARP_PATTERN = Object.freeze([0, 1, 2, 1, 2, 0, 2, 1]);

const MUSIC_FILTER_MIN_HZ = 420;
const MUSIC_FILTER_MAX_HZ = 2200;
const MUSIC_BUS_BASE_GAIN = 0.36;
const EFFECTS_BUS_BASE_GAIN = 0.55;

const SOUNDS = Object.freeze({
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
});

const VIBRATIONS = Object.freeze({
  dash: 15,
  perfect: [12, 21, 12],
  reflect: [10, 14, 18],
  riposte: 32,
  hurt: [28, 22, 34],
  kill: [38, 18, 52],
  streak: [22, 16, 26, 16, 40],
  rankUp: [14, 18, 24, 18, 36],
  overdrive: [24, 14, 24, 14, 48, 20, 56],
  win: [20, 35, 45],
});

function clamp01(value, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, n));
}

function comboPitchScale(event, opts) {
  if (!COMBO_PITCH_EVENTS.has(event)) return 1;
  const combo = Number(opts?.combo);
  if (!Number.isFinite(combo) || combo <= 0) return 1;
  return 1 + Math.min(0.42, combo * 0.035);
}

function musicFilterCutoff(intensity) {
  return MUSIC_FILTER_MIN_HZ + (MUSIC_FILTER_MAX_HZ - MUSIC_FILTER_MIN_HZ) * clamp01(intensity);
}

export function duelVibration(event, impact, arena) {
  if (event !== 'hit') return VIBRATIONS[event];
  if (impact === 'riposte') return undefined;
  if (impact === 'bow') return arena === 'duel' ? 14 : [8, 8, 8];
  return arena === 'duel' ? [19, 7, 9] : 22;
}

export function createSoundEngine({
  lang = 'fr',
  fx = 0.75,
  music = 0.45,
  soundOn = true,
  musicOn = true,
  hapticsOn = true,
  isHidden = () => Boolean(globalThis.document?.hidden),
  audioCtxFactory = () => {
    const Ctor = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    return Ctor ? new Ctor() : null;
  },
  vibrateFn = (pattern) => {
    try { globalThis.navigator?.vibrate?.(pattern); } catch {}
  },
  mixer: injectedMixer = null,
} = {}) {
  const mixer = injectedMixer ?? createAudioMixer({
    lang,
    fx,
    music,
    muted: !soundOn && !musicOn,
    resolveUnlistedUrls: false,
  });

  let ctx = null;
  let effects = null;
  let musicBus = null;
  let musicFilter = null;
  let noise = null;
  let timer = null;
  let nextBeat = 0;
  let beat = 0;
  let sfxEnabled = Boolean(soundOn);
  let musicEnabled = Boolean(musicOn);
  let hapticsEnabled = Boolean(hapticsOn);
  let fxGain = clamp01(fx, 0);
  let musicGain = clamp01(music, 0);
  let intensity = 0;
  let voiceDuck = false;

  function stopTimer() {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  }

  function canRunMusic() {
    return Boolean(timer === null && musicEnabled && musicGain > 0 && !isHidden() && ctx && ctx.state === 'running');
  }

  function updateMusicFilter(smooth = true) {
    const freqParam = musicFilter?.frequency;
    if (!freqParam) return;
    const target = musicFilterCutoff(intensity);
    const now = Number(ctx?.currentTime) || 0;
    if (smooth && typeof freqParam.setTargetAtTime === 'function') {
      freqParam.setTargetAtTime(target, now, 0.08);
    } else if (typeof freqParam.setValueAtTime === 'function') {
      freqParam.setValueAtTime(target, now);
    } else {
      freqParam.value = target;
    }
  }

  function duckMusic(floorRatio = 0.14, recoverSec = 0.2) {
    if (!musicEnabled || musicGain <= 0 || !musicBus?.gain) return;
    const now = Number(ctx?.currentTime) || 0;
    const gain = musicBus.gain;
    const target = Math.max(0.0001, MUSIC_BUS_BASE_GAIN * musicGain);
    gain.cancelScheduledValues?.(now);
    if (typeof gain.setValueAtTime === 'function') {
      gain.setValueAtTime(Math.max(0.0001, floorRatio * musicGain), now);
    } else {
      gain.value = Math.max(0.0001, floorRatio * musicGain);
    }
    gain.exponentialRampToValueAtTime?.(target, now + recoverSec);
  }

  function note(dest, f0, f1, vol, start, dur, type = 'sine', attackRatio = 0.25) {
    if (!ctx || !dest) return;
    const osc = ctx.createOscillator?.();
    const env = ctx.createGain?.();
    if (!osc || !env) return;
    const safeF0 = Math.max(1, Number(f0) || 1);
    const safeF1 = Math.max(1, Number(f1) || safeF0);
    const safeVol = Math.max(0.0001, Number(vol) || 0.0001);
    const safeDur = Math.max(0.02, Number(dur) || 0.05);
    const t0 = Math.max(0, Number(start) || 0);
    const atk = Math.min(0.03, safeDur * Math.max(0.04, Math.min(0.5, attackRatio)));

    osc.type = type;
    if (osc.frequency) {
      if (typeof osc.frequency.setValueAtTime === 'function') {
        osc.frequency.setValueAtTime(safeF0, t0);
      } else {
        osc.frequency.value = safeF0;
      }
      osc.frequency.exponentialRampToValueAtTime?.(safeF1, t0 + safeDur);
    }
    if (env.gain) {
      if (typeof env.gain.setValueAtTime === 'function') {
        env.gain.setValueAtTime(0.0001, t0);
      } else {
        env.gain.value = safeVol;
      }
      env.gain.exponentialRampToValueAtTime?.(safeVol, t0 + atk);
      env.gain.exponentialRampToValueAtTime?.(0.0001, t0 + safeDur);
    }
    osc.connect?.(env);
    env.connect?.(dest);
    osc.start?.(t0);
    osc.stop?.(t0 + safeDur);
  }

  function scrape(freq, vol, dur, { dest = effects, offset = 0, type = 'bandpass', q = 1.4 } = {}) {
    if (!ctx || !dest || !noise) return;
    const src = ctx.createBufferSource?.();
    const filter = ctx.createBiquadFilter?.();
    const gain = ctx.createGain?.();
    if (!src || !filter || !gain) return;
    const t0 = Math.max(0, (Number(ctx.currentTime) || 0) + offset);
    const safeDur = Math.max(0.02, Number(dur) || 0.05);
    const safeVol = Math.max(0.0001, Number(vol) || 0.0001);

    src.buffer = noise;
    filter.type = type;
    if (filter.frequency) filter.frequency.value = Math.max(20, Number(freq) || 1000);
    if (filter.Q) filter.Q.value = q;
    if (gain.gain) {
      if (typeof gain.gain.setValueAtTime === 'function') {
        gain.gain.setValueAtTime(safeVol, t0);
      } else {
        gain.gain.value = safeVol;
      }
      gain.gain.exponentialRampToValueAtTime?.(0.0001, t0 + safeDur);
    }
    src.connect?.(filter);
    filter.connect?.(gain);
    gain.connect?.(dest);
    src.start?.(t0);
    src.stop?.(t0 + safeDur);
  }

  function playSteelClang(now, accent = 1) {
    // Sekiro-style dual-inharmonic steel bell clang + crisp sparkle burst.
    note(effects, 880, 874, 0.13 * accent, now, 0.48, 'triangle', 0.04);
    note(effects, 892, 886, 0.07 * accent, now, 0.44, 'sine', 0.04);
    note(effects, 1318.5, 1310, 0.11 * accent, now, 0.56, 'sine', 0.04);
    note(effects, 2093, 2076, 0.08 * accent, now, 0.62, 'sine', 0.04);
    scrape(4200, 0.24 * accent, 0.14, { type: 'highpass', q: 1.0 });
    scrape(6400, 0.13 * accent, 0.21, { offset: 0.018, type: 'bandpass', q: 2.2 });
    duckMusic(0.11, 0.28);
  }

  function playKill(now) {
    // Deep cinematic sub-drop boom + dark cathedral bell harmonic + steel ring.
    note(effects, 110, 28, 0.30, now, 0.62, 'sine', 0.05);
    note(effects, 218, 56, 0.16, now, 0.24, 'triangle', 0.05);
    note(effects, 196, 194, 0.10, now + 0.02, 0.80, 'sine', 0.04);
    note(effects, 233.08, 231, 0.065, now + 0.025, 0.68, 'sine', 0.05);
    note(effects, 392, 389, 0.055, now + 0.03, 0.56, 'triangle', 0.04);
    note(effects, 1760, 1742, 0.06, now + 0.01, 0.48, 'sine', 0.04);
    scrape(1650, 0.28, 0.22, { type: 'bandpass', q: 1.2 });
    scrape(4800, 0.14, 0.18, { offset: 0.02, type: 'highpass', q: 0.9 });
    duckMusic(0.08, 0.42);
  }

  function playRiposte(now) {
    // Sharp brass stab + descending sub-punch + shimmer.
    note(effects, 150, 34, 0.24, now, 0.32, 'sine', 0.05);
    note(effects, 220, 218, 0.11, now, 0.24, 'sawtooth', 0.06);
    note(effects, 329.63, 327, 0.095, now, 0.26, 'sawtooth', 0.06);
    note(effects, 440, 436, 0.075, now + 0.01, 0.28, 'triangle', 0.05);
    note(effects, 1975.5, 1950, 0.06, now + 0.015, 0.38, 'sine', 0.04);
    scrape(3600, 0.18, 0.16, { offset: 0.01, type: 'highpass', q: 1.0 });
    duckMusic(0.10, 0.32);
  }

  function playRankUp(now, rankIndex) {
    const idx = Math.max(0, Math.min(RANK_ROOTS.length - 1, Number.isFinite(Number(rankIndex)) ? Math.floor(Number(rankIndex)) : 0));
    const root = RANK_ROOTS[idx];
    const sparkle = 1 + idx * 0.06;
    const triad = [root, root * 1.25, root * 1.5, root * 2];
    triad.forEach((freq, i) => {
      const start = now + i * 0.055;
      note(effects, freq, freq * 1.003, 0.085 * sparkle, start, 0.42 + idx * 0.04, 'triangle', 0.08);
      if (i >= 1 || idx >= 3) {
        note(effects, freq * 2, freq * 1.997, 0.032 + idx * 0.008, start, 0.48 + idx * 0.04, 'sine', 0.05);
      }
    });
    if (idx >= 3) {
      note(effects, root * 0.5, root * 0.5, 0.09, now, 0.52, 'sawtooth', 0.12);
    }
    if (idx >= 4) {
      note(effects, root * 2.5, root * 2.5, 0.045, now + 0.16, 0.65, 'sine', 0.06);
      note(effects, root * 3, root * 3, 0.04, now + 0.21, 0.70, 'sine', 0.06);
      scrape(5200 + idx * 350, 0.12, 0.22, { offset: 0.12, type: 'highpass', q: 1.0 });
    }
    duckMusic(0.18, 0.30);
  }

  function playStreak(now) {
    // Heroic brass fifth fanfare burst.
    note(effects, 293.66, 293.66, 0.11, now, 0.22, 'sawtooth', 0.08);
    note(effects, 440, 440, 0.10, now + 0.075, 0.26, 'sawtooth', 0.08);
    note(effects, 587.33, 587.33, 0.12, now + 0.15, 0.48, 'sawtooth', 0.07);
    note(effects, 293.66, 293.66, 0.09, now + 0.15, 0.52, 'triangle', 0.08);
    note(effects, 880, 878, 0.07, now + 0.18, 0.56, 'sine', 0.05);
    scrape(3800, 0.14, 0.18, { offset: 0.14, type: 'highpass', q: 1.1 });
    duckMusic(0.14, 0.34);
  }

  function playOverdrive(now) {
    // Massive rising power-swell + ringing golden chord shimmer.
    note(effects, 55, 110, 0.24, now, 0.45, 'sine', 0.35);
    note(effects, 110, 440, 0.11, now, 0.48, 'sawtooth', 0.45);
    note(effects, 220, 880, 0.09, now, 0.46, 'triangle', 0.42);
    const chordAt = now + 0.22;
    [440, 554.37, 659.25, 880, 1108.73].forEach((freq, i) => {
      note(effects, freq, freq * 1.002, 0.068 - i * 0.006, chordAt + i * 0.02, 0.85, i % 2 === 0 ? 'triangle' : 'sine', 0.08);
    });
    scrape(2800, 0.18, 0.38, { type: 'bandpass', q: 1.0 });
    scrape(5600, 0.16, 0.34, { offset: 0.20, type: 'highpass', q: 0.9 });
    duckMusic(0.08, 0.52);
  }

  function playWin(now) {
    // Rich multi-note gothic brass victory progression (Am -> F -> G -> A major resolution).
    const progression = [
      [0.00, 0.28, [164.81, 220.00, 329.63]],
      [0.18, 0.28, [174.61, 261.63, 349.23]],
      [0.36, 0.28, [196.00, 293.66, 392.00]],
      [0.56, 1.05, [110.00, 220.00, 277.18, 329.63, 440.00, 554.37]],
    ];
    for (const [offset, dur, freqs] of progression) {
      freqs.forEach((f, i) => {
        const type = i === 0 ? 'sawtooth' : (i % 2 === 0 ? 'sine' : 'triangle');
        const vol = i === 0 ? 0.065 : Math.max(0.036, 0.072 - i * 0.007);
        note(effects, f, f, vol, now + offset, dur, type, 0.10);
      });
    }
    scrape(4800, 0.10, 0.26, { offset: 0.55, type: 'highpass', q: 1.0 });
    duckMusic(0.16, 0.65);
  }

  function schedule() {
    if (!musicEnabled || musicGain <= 0 || isHidden() || !ctx || ctx.state !== 'running') {
      stopTimer();
      return;
    }
    const now = Number(ctx.currentTime) || 0;
    const layer1Dest = musicFilter ?? musicBus;
    if (nextBeat < now) nextBeat = now + 0.05;

    while (nextBeat < now + 0.22) {
      const harmony = CHORDS[Math.floor(beat / 4) % CHORDS.length];
      const stepDur = intensity >= 0.25
        ? Math.max(0.46, 0.74 - (intensity - 0.25) * 0.34)
        : 0.74;

      // Layer 1 (always on): dark gothic organ/cello chord bed through dynamic lowpass filter.
      if (beat % 4 === 0) {
        const bedDur = Math.max(1.85, stepDur * 3.7);
        harmony.forEach((f) => {
          note(layer1Dest, f, f, 0.032, nextBeat, bedDur, 'triangle', 0.18);
          note(layer1Dest, f * 2, f * 1.998, 0.011 + intensity * 0.012, nextBeat, bedDur * 0.92, 'sawtooth', 0.22);
        });
      }
      if (beat % 2 === 0) {
        const voiceFreq = harmony[(beat / 2) % 3] * 4;
        note(layer1Dest, voiceFreq, voiceFreq * 0.995, 0.014, nextBeat, stepDur * 1.22, 'sine', 0.12);
      }

      // Layer 2 (intensity >= 0.25): driving war-drum percussion + metallic anvil/rim ticks.
      if (intensity >= 0.25) {
        const l2 = Math.min(1, (intensity - 0.25) / 0.55);
        const kickVol = 0.055 + 0.065 * l2;
        note(musicBus, 108, 36, kickVol, nextBeat, 0.22, 'sine', 0.05);
        if (intensity >= 0.48 && beat % 2 === 1) {
          note(musicBus, 102, 34, kickVol * 0.72, nextBeat + stepDur * 0.5, 0.17, 'sine', 0.05);
        }

        const rimVol = 0.022 + 0.034 * l2;
        const rimOffset = stepDur * 0.5;
        note(musicBus, 1480, 960, rimVol, nextBeat + rimOffset, 0.06, 'triangle', 0.05);
        if (noise && ctx.createBiquadFilter) {
          scrape(2900 + l2 * 1400, rimVol * 1.8, 0.055, {
            dest: musicBus,
            offset: Math.max(0, nextBeat + rimOffset - now),
            type: 'bandpass',
            q: 2.8,
          });
        }
        if (intensity >= 0.70) {
          note(musicBus, 2120, 1340, rimVol * 0.65, nextBeat + stepDur * 0.25, 0.045, 'triangle', 0.05);
          note(musicBus, 1980, 1260, rimVol * 0.55, nextBeat + stepDur * 0.75, 0.045, 'triangle', 0.05);
        }
      }

      // Layer 3 (intensity >= 0.55): soaring gothic brass/bell arpeggio + sub-octave pulse.
      if (intensity >= 0.55) {
        const l3 = Math.min(1, (intensity - 0.55) / 0.45);
        const subPulse = harmony[0];
        note(musicBus, subPulse, subPulse * 0.985, 0.038 + 0.034 * l3, nextBeat, stepDur * 0.85, 'triangle', 0.08);
        note(musicBus, subPulse * 2, subPulse * 1.99, 0.018 + 0.016 * l3, nextBeat, stepDur * 0.45, 'sawtooth', 0.12);

        const arpCount = intensity >= 0.80 ? 4 : 2;
        for (let k = 0; k < arpCount; k++) {
          const stepAt = nextBeat + (stepDur / arpCount) * k;
          const chordTone = harmony[ARP_PATTERN[(beat * 2 + k) % ARP_PATTERN.length]];
          const arpFreq = chordTone * (k === arpCount - 1 && intensity >= 0.80 ? 8 : 4);
          note(musicBus, arpFreq, arpFreq * 1.001, 0.016 + 0.020 * l3, stepAt, stepDur * 0.62, 'sawtooth', 0.08);
          note(musicBus, arpFreq * 2, arpFreq * 1.998, 0.012 + 0.016 * l3, stepAt, stepDur * 0.75, 'sine', 0.05);
        }
      }

      beat++;
      nextBeat += stepDur;
    }
  }

  function startTimer() {
    if (canRunMusic()) timer = setInterval(schedule, 120);
  }

  function syncGains() {
    if (!ctx) return;
    if (effects?.gain) effects.gain.value = sfxEnabled ? EFFECTS_BUS_BASE_GAIN * fxGain : 0;
    if (musicBus?.gain) {
      musicBus.gain.cancelScheduledValues?.(Number(ctx.currentTime) || 0);
      musicBus.gain.value = musicEnabled ? MUSIC_BUS_BASE_GAIN * musicGain * (voiceDuck ? 0.28 : 1) : 0;
    }
    updateMusicFilter(true);
  }

  function unlock() {
    mixer.unlock?.();
    if (isHidden() || (!sfxEnabled && !musicEnabled)) {
      stopTimer();
      return;
    }
    if (!ctx) {
      ctx = audioCtxFactory();
      if (!ctx) return;
      effects = ctx.createGain?.() ?? null;
      musicBus = ctx.createGain?.() ?? null;
      musicFilter = ctx.createBiquadFilter?.() ?? null;
      if (musicFilter) {
        musicFilter.type = 'lowpass';
        if (musicFilter.Q) musicFilter.Q.value = 1.6;
        updateMusicFilter(false);
        musicFilter.connect?.(musicBus);
      }
      syncGains();
      effects?.connect?.(ctx.destination);
      musicBus?.connect?.(ctx.destination);
      if (typeof ctx.createBuffer === 'function' && ctx.sampleRate > 0) {
        noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.24), ctx.sampleRate);
        const samples = noise?.getChannelData?.(0);
        if (samples) {
          for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
        }
      }
    }
    syncGains();
    if (ctx.state === 'suspended') {
      ctx.resume?.().then(() => {
        if (!isHidden() && musicEnabled && musicGain > 0) {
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

  function play(event, opts = {}) {
    if (!ctx || !sfxEnabled || fxGain <= 0 || isHidden() || ctx.state !== 'running') return;
    const now = Number(ctx.currentTime) || 0;
    const spec = SOUNDS[event];

    if (spec && event !== 'win') {
      const [from, to, vol, dur, type, band, dust] = spec;
      const pitchScale = comboPitchScale(event, opts);
      note(effects, from * pitchScale, to * pitchScale, vol, now, dur, type);
      if (band) scrape(band * pitchScale, dust, Math.min(dur, 0.23));
    }

    if (event === 'hit') {
      const combo = Number(opts?.combo) || 0;
      if (combo >= 3) {
        const sparkPitch = 660 * comboPitchScale('hit', opts);
        note(effects, sparkPitch, sparkPitch * 0.85, 0.045, now, 0.11, 'sine', 0.05);
      }
      duckMusic(0.14, 0.2);
    } else if (event === 'hurt') {
      duckMusic(0.14, 0.2);
    } else if (event === 'perfect') {
      playSteelClang(now, 1.0);
    } else if (event === 'reflect') {
      playSteelClang(now, 0.92);
    } else if (event === 'kill') {
      playKill(now);
    } else if (event === 'riposte') {
      playRiposte(now);
    } else if (event === 'rankUp') {
      playRankUp(now, opts?.rankIndex);
    } else if (event === 'streak') {
      playStreak(now);
    } else if (event === 'overdrive') {
      playOverdrive(now);
    } else if (event === 'win') {
      playWin(now);
    }
  }

  function vibrate(event, impact, arena) {
    if (!hapticsEnabled) return;
    const pattern = duelVibration(event, impact, arena);
    if (pattern) vibrateFn(pattern);
  }

  function playSquadCue(cue, view) {
    if (!cue) return;
    const primary = cue.unit === view || cue.target === view;
    if (primary || cue.kind === 'reflect' || cue.kind === 'block') {
      play(cue.kind === 'hit' ? (cue.target === view ? 'hurt' : 'hit') : cue.kind);
    }
    if (primary && (cue.kind === 'hit' || cue.kind === 'dash')) {
      vibrate(cue.target === view ? 'hurt' : cue.kind, cue.source, 'squad');
    }
  }

  return {
    unlock,
    play,
    playSquadCue,
    vibrate,
    setIntensity(v) {
      intensity = clamp01(v, 0);
      updateMusicFilter(true);
    },
    setVoiceDucking(active) {
      voiceDuck = Boolean(active);
      syncGains();
    },
    setMuted(mute) {
      sfxEnabled = !mute;
      mixer.updateSettings?.({ muted: !sfxEnabled && !musicEnabled });
      syncGains();
      if (!sfxEnabled && !musicEnabled) stopTimer();
    },
    setMusic(enabled) {
      musicEnabled = Boolean(enabled);
      mixer.updateSettings?.({ muted: !sfxEnabled && !musicEnabled });
      syncGains();
      if (musicEnabled && musicGain > 0) startTimer();
      else stopTimer();
    },
    setHaptics(enabled) { hapticsEnabled = Boolean(enabled); },
    setVolumes({ fx: nextFx, music: nextMusic } = {}) {
      if (nextFx !== undefined) fxGain = clamp01(nextFx, 0);
      if (nextMusic !== undefined) musicGain = clamp01(nextMusic, 0);
      mixer.setVolumes?.({ fx: fxGain, music: musicGain });
      syncGains();
      if (musicEnabled && musicGain > 0) startTimer();
      else stopTimer();
    },
    isMuted() { return !sfxEnabled && !musicEnabled; },
    getState() {
      return {
        sfxEnabled,
        musicEnabled,
        hapticsEnabled,
        fxGain,
        musicGain,
        intensity,
        timerActive: timer !== null,
      };
    },
    suspend() {
      stopTimer();
      mixer.hush?.();
      if (ctx) ctx.suspend?.().catch(() => {});
    },
    close() {
      stopTimer();
      mixer.dispose?.();
      if (ctx) ctx.close?.().catch(() => {});
    },
  };
}
