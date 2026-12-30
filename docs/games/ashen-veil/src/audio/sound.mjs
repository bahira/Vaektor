// SRP: Audio mixer + procedural gothic synth + haptics + lifecycle hush (zero DOM queries).
import { createAudioMixer } from '../../../../engine/audio-mixer.mjs';

const CHORDS = Object.freeze([
  [55, 82.41, 130.81],
  [49, 73.42, 116.54],
  [58.27, 87.31, 138.59],
  [43.65, 65.41, 103.83],
]);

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
  riposte: 32,
  hurt: [28, 22, 34],
  win: [20, 35, 45],
});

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
  let noise = null;
  let timer = null;
  let nextBeat = 0;
  let beat = 0;
  let sfxEnabled = Boolean(soundOn);
  let musicEnabled = Boolean(musicOn);
  let hapticsEnabled = Boolean(hapticsOn);
  let fxGain = Math.max(0, Math.min(1, Number(fx) || 0));
  let musicGain = Math.max(0, Math.min(1, Number(music) || 0));

  function stopTimer() {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  }

  function canRunMusic() {
    return Boolean(timer === null && musicEnabled && musicGain > 0 && !isHidden() && ctx && ctx.state === 'running');
  }

  function note(dest, f0, f1, vol, start, dur, type = 'sine') {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, start);
    osc.frequency.exponentialRampToValueAtTime(f1, start + dur);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0001, vol), start + Math.min(0.03, dur / 4));
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(env).connect(dest);
    osc.start(start);
    osc.stop(start + dur);
  }

  function scrape(freq, vol, dur) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    const t0 = ctx.currentTime;
    gain.gain.setValueAtTime(Math.max(0.0001, vol), t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(effects);
    src.start(t0);
    src.stop(t0 + dur);
  }

  function schedule() {
    if (!musicEnabled || musicGain <= 0 || isHidden() || !ctx || ctx.state !== 'running') {
      stopTimer();
      return;
    }
    const now = ctx.currentTime;
    if (nextBeat < now) nextBeat = now + 0.05;
    while (nextBeat < now + 0.22) {
      const harmony = CHORDS[Math.floor(beat / 4) % CHORDS.length];
      if (beat % 4 === 0) harmony.forEach((f) => note(musicBus, f, f, 0.031, nextBeat, 2.74, 'triangle'));
      if (beat % 2 === 0) note(musicBus, harmony[(beat / 2) % 3] * 4, harmony[(beat / 2) % 3] * 3.995, 0.014, nextBeat, 0.9);
      beat++;
      nextBeat += 0.74;
    }
  }

  function startTimer() {
    if (canRunMusic()) timer = setInterval(schedule, 120);
  }

  function syncGains() {
    if (!ctx) return;
    if (effects) effects.gain.value = sfxEnabled ? 0.55 * fxGain : 0;
    if (musicBus) {
      musicBus.gain.cancelScheduledValues(ctx.currentTime);
      musicBus.gain.value = musicEnabled ? 0.36 * musicGain : 0;
    }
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
      effects = ctx.createGain();
      musicBus = ctx.createGain();
      syncGains();
      effects.connect(ctx.destination);
      musicBus.connect(ctx.destination);
      noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.24), ctx.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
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

  function play(event) {
    if (!ctx || !sfxEnabled || fxGain <= 0 || isHidden() || ctx.state !== 'running') return;
    const spec = SOUNDS[event];
    if (!spec) return;
    const [from, to, vol, dur, type, band, dust] = spec;
    note(effects, from, to, vol, ctx.currentTime, dur, type);
    if (band) scrape(band, dust, Math.min(dur, 0.23));
    if (musicEnabled && musicGain > 0 && (event === 'hit' || event === 'hurt' || event === 'riposte')) {
      const now = ctx.currentTime;
      musicBus.gain.cancelScheduledValues(now);
      musicBus.gain.setValueAtTime(0.14 * musicGain, now);
      musicBus.gain.exponentialRampToValueAtTime(0.36 * musicGain, now + 0.2);
    }
    if (event === 'win') note(effects, 246.94, 246.94, 0.065, ctx.currentTime + 0.13, 0.6, 'triangle');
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
      if (nextFx !== undefined) fxGain = Math.max(0, Math.min(1, Number(nextFx) || 0));
      if (nextMusic !== undefined) musicGain = Math.max(0, Math.min(1, Number(nextMusic) || 0));
      mixer.setVolumes?.({ fx: fxGain, music: musicGain });
      syncGains();
      if (musicEnabled && musicGain > 0) startTimer();
      else stopTimer();
    },
    isMuted() { return !sfxEnabled && !musicEnabled; },
    getState() { return { sfxEnabled, musicEnabled, hapticsEnabled, fxGain, musicGain, timerActive: timer !== null }; },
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
