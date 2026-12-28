// Zero-dependency browser-and-Node-safe Audio Mixer for VÆKTOR Arcade.
// Inspired by Amber Vigil's Mixer: music <-> voice ducking, capped SFX pool,
// optional MP3 URLs (never blindly fetching missing files by default) with
// procedural Web Audio fallback tones, and en/fr/ja/zh language routing.

export const SUPPORTED_AUDIO_LANGS = Object.freeze(['en', 'fr', 'ja', 'zh']);

const VALID_VOICE_MODES = new Set(['auto', 'off', ...SUPPORTED_AUDIO_LANGS]);

function clamp01(value, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, n));
}

function normalizeLang(lang, fallback = 'en') {
  const code = typeof lang === 'string' ? lang.trim().toLowerCase().slice(0, 2) : '';
  return SUPPORTED_AUDIO_LANGS.includes(code) ? code : fallback;
}

function normalizeVoiceMode(mode, fallback = 'auto') {
  const val = typeof mode === 'string' ? mode.trim().toLowerCase() : '';
  if (val === 'auto' || val === 'off') return val;
  const code = val.slice(0, 2);
  return VALID_VOICE_MODES.has(code) ? code : fallback;
}

const PROCEDURAL_SFX_PRESETS = Object.freeze({
  hover: { freq: 520, endFreq: 660, duration: 0.045, type: 'sine', volume: 0.08 },
  click: { freq: 380, endFreq: 210, duration: 0.06, type: 'triangle', volume: 0.14 },
  token: { freq: 880, endFreq: 1320, duration: 0.14, type: 'sine', volume: 0.18 },
  portal: { freq: 330, endFreq: 740, duration: 0.24, type: 'triangle', volume: 0.18 },
  questReady: { freq: 587.33, endFreq: 880, duration: 0.22, type: 'triangle', volume: 0.2 },
  rankUp: { freq: 523.25, endFreq: 1046.5, duration: 0.28, type: 'sawtooth', volume: 0.14 },
  error: { freq: 190, endFreq: 120, duration: 0.16, type: 'sawtooth', volume: 0.14 },
  fanfare: { freq: 523.25, endFreq: 783.99, duration: 0.26, type: 'triangle', volume: 0.18 },
});

function defaultAudioFactory(url) {
  if (typeof globalThis.Audio === 'function') {
    return new globalThis.Audio(url);
  }
  return null;
}

function defaultAudioContextFactory() {
  const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
  return typeof Ctor === 'function' ? new Ctor() : null;
}

function defaultHiddenCheck() {
  try {
    return typeof globalThis.document !== 'undefined' && Boolean(globalThis.document.hidden);
  } catch {
    return false;
  }
}

function defaultNow() {
  if (globalThis.performance && typeof globalThis.performance.now === 'function') {
    return globalThis.performance.now();
  }
  return Date.now();
}

export class ArcadeAudioMixer {
  constructor(opts = {}) {
    const cfg = opts && typeof opts === 'object' ? opts : {};
    const rawSettings = cfg.settings && typeof cfg.settings === 'object' ? cfg.settings : cfg;

    this.settings = {
      muted: Boolean(rawSettings.muted),
      music: clamp01(rawSettings.music, 0.45),
      fx: clamp01(rawSettings.fx, 0.75),
      voice: normalizeVoiceMode(rawSettings.voice, 'auto'),
      lang: normalizeLang(rawSettings.lang, 'en'),
    };

    this.duckRatio = clamp01(cfg.duckRatio, 0.4);
    this.voiceCooldownMs = Math.max(0, Number(cfg.voiceCooldownMs ?? 4500) || 4500);
    this.sfxPoolLimit = Math.max(1, Math.min(16, Math.floor(Number(cfg.sfxPoolLimit ?? 4) || 4)));
    this.basePath = typeof cfg.basePath === 'string' ? cfg.basePath : '';
    this.resolveUnlistedUrls = Boolean(cfg.resolveUnlistedUrls);
    this.useProceduralFallback = cfg.useProceduralFallback !== false;

    this.tracks = cfg.tracks && typeof cfg.tracks === 'object' ? { ...cfg.tracks } : {};
    this.sfx = cfg.sfx && typeof cfg.sfx === 'object' ? { ...cfg.sfx } : {};
    this.voices = cfg.voices && typeof cfg.voices === 'object' ? { ...cfg.voices } : {};

    this._audioFactory = typeof cfg.audioFactory === 'function' ? cfg.audioFactory : defaultAudioFactory;
    this._audioContextFactory = typeof cfg.audioContextFactory === 'function'
      ? cfg.audioContextFactory
      : defaultAudioContextFactory;
    this._isHidden = typeof cfg.isHidden === 'function' ? cfg.isHidden : defaultHiddenCheck;
    this._now = typeof cfg.now === 'function' ? cfg.now : defaultNow;

    this.unlocked = false;
    this.music = null;
    this.track = '';
    this.vo = null;
    this.activeVoiceLang = null;
    this.lastVoice = -Infinity;
    this.pool = new Map();
    this._ctx = null;
    this._voiceActive = false;
    this._playedTones = 0;
  }

  _ensureContext() {
    if (this._ctx) return this._ctx;
    try {
      this._ctx = this._audioContextFactory();
    } catch {
      this._ctx = null;
    }
    return this._ctx;
  }

  _resolveUrl(map, key, lang = null) {
    if (lang && map[lang] && typeof map[lang] === 'object' && typeof map[lang][key] === 'string') {
      return map[lang][key];
    }
    if (typeof map[key] === 'string' && map[key]) {
      return map[key];
    }
    if (this.resolveUnlistedUrls) {
      const prefix = this.basePath ? (this.basePath.endsWith('/') ? this.basePath : `${this.basePath}/`) : 'assets/';
      return `${prefix}${lang ? `${lang}${key}` : key}.mp3`;
    }
    return null;
  }

  _syncMusicVolume() {
    if (!this.music) return;
    this.music.volume = this.getEffectiveMusicVolume();
  }

  unlock() {
    this.unlocked = true;
    const ctx = this._ensureContext();
    if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      try {
        Promise.resolve(ctx.resume()).catch(() => {});
      } catch {
        // Ignore autoplay rejection
      }
    }
    return this.unlocked;
  }

  isDucked() {
    return this._voiceActive;
  }

  getEffectiveMusicVolume() {
    if (this.settings.muted) return 0;
    return clamp01(this.settings.music * (this._voiceActive ? this.duckRatio : 1), 0);
  }

  getSettings() {
    return {
      ...this.settings,
      duckRatio: this.duckRatio,
      unlocked: this.unlocked,
      ducked: this._voiceActive,
      track: this.track,
      activeVoiceLang: this.activeVoiceLang,
      playedTones: this._playedTones,
    };
  }

  updateSettings(patch = {}) {
    if (!patch || typeof patch !== 'object') return this.getSettings();
    if (patch.muted !== undefined) this.settings.muted = Boolean(patch.muted);
    if (patch.music !== undefined) this.settings.music = clamp01(patch.music, this.settings.music);
    if (patch.fx !== undefined) this.settings.fx = clamp01(patch.fx, this.settings.fx);
    if (patch.lang !== undefined) this.settings.lang = normalizeLang(patch.lang, this.settings.lang);
    if (patch.voice !== undefined) this.settings.voice = normalizeVoiceMode(patch.voice, this.settings.voice);

    if (this.settings.muted) {
      this.hush();
    } else {
      this._syncMusicVolume();
    }
    return this.getSettings();
  }

  setMuted(muted) {
    return this.updateSettings({ muted: Boolean(muted) });
  }

  setLang(lang) {
    return this.updateSettings({ lang });
  }

  setVolumes(vols = {}) {
    const patch = {};
    if (vols.music !== undefined) patch.music = vols.music;
    if (vols.fx !== undefined) patch.fx = vols.fx;
    if (vols.voice !== undefined) patch.voice = vols.voice;
    return this.updateSettings(patch);
  }

  playTone(opts = {}) {
    if (!this.unlocked || this.settings.muted || this._isHidden()) return false;
    const ctx = this._ensureContext();
    if (!ctx || typeof ctx.createOscillator !== 'function' || typeof ctx.createGain !== 'function') {
      return false;
    }
    const freq = Math.max(20, Number(opts.freq ?? 440) || 440);
    const endFreq = opts.endFreq !== undefined && opts.endFreq !== null ? Math.max(20, Number(opts.endFreq) || freq) : null;
    const duration = Math.max(0.015, Number(opts.duration ?? 0.14) || 0.14);
    const type = typeof opts.type === 'string' ? opts.type : 'triangle';
    const gainPeak = Math.max(0.0001, clamp01(opts.volume ?? 0.2, 0.2) * this.settings.fx);
    const delay = Math.max(0, Number(opts.delay ?? 0) || 0);

    try {
      const start = (Number(ctx.currentTime) || 0) + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (endFreq !== null && typeof osc.frequency.exponentialRampToValueAtTime === 'function') {
        osc.frequency.exponentialRampToValueAtTime(endFreq, start + duration);
      }
      gain.gain.setValueAtTime(0.0001, start);
      if (typeof gain.gain.exponentialRampToValueAtTime === 'function') {
        gain.gain.exponentialRampToValueAtTime(gainPeak, start + Math.min(0.018, duration * 0.25));
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      } else {
        gain.gain.value = gainPeak;
      }
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
      this._playedTones += 1;
      return true;
    } catch {
      return false;
    }
  }

  playCue(name) {
    if (name === 'fanfare') {
      const a = this.playTone({ freq: 523.25, duration: 0.12, type: 'triangle', volume: 0.16, delay: 0 });
      const b = this.playTone({ freq: 659.25, duration: 0.12, type: 'triangle', volume: 0.16, delay: 0.1 });
      const c = this.playTone({ freq: 783.99, duration: 0.24, type: 'triangle', volume: 0.18, delay: 0.2 });
      return a || b || c;
    }
    const preset = PROCEDURAL_SFX_PRESETS[name] || PROCEDURAL_SFX_PRESETS.click;
    return this.playTone(preset);
  }

  sound(key, volume = 0.7, pitch = 1) {
    if (!this.unlocked || this.settings.muted || this._isHidden()) {
      return { played: false, mode: 'suppressed' };
    }
    const url = this._resolveUrl(this.sfx, key);
    if (url) {
      let list = this.pool.get(key);
      if (!list) {
        list = [];
        this.pool.set(key, list);
      }
      let audio = list.find((a) => a.paused || a.ended);
      if (!audio) {
        if (list.length >= this.sfxPoolLimit) {
          return { played: false, mode: 'pool-full' };
        }
        audio = this._audioFactory(url);
        if (audio) list.push(audio);
      }
      if (audio) {
        audio.currentTime = 0;
        audio.volume = clamp01(volume * this.settings.fx, 0);
        audio.playbackRate = Math.max(0.25, Math.min(4, Number(pitch) || 1));
        if (typeof audio.play === 'function') {
          try {
            Promise.resolve(audio.play()).catch(() => {
              if (this.useProceduralFallback) this.playCue(key);
            });
          } catch {
            if (this.useProceduralFallback) this.playCue(key);
          }
        }
        return { played: true, mode: 'audio', url };
      }
    }

    if (this.useProceduralFallback) {
      const preset = PROCEDURAL_SFX_PRESETS[key];
      const ok = this.playTone(
        preset
          ? { ...preset, freq: preset.freq * (Number(pitch) || 1), volume: Math.min(0.3, preset.volume * clamp01(volume, 0.7)) }
          : { freq: 440 * (Number(pitch) || 1), endFreq: 260 * (Number(pitch) || 1), duration: 0.09, type: 'triangle', volume: Math.min(0.22, 0.18 * clamp01(volume, 0.7)) },
      );
      return { played: ok, mode: 'procedural' };
    }
    return { played: false, mode: 'none' };
  }

  score(key, urlOverride = null) {
    if (!this.unlocked) {
      this.music?.pause?.();
      return { active: false, mode: 'locked', track: this.track, volume: 0, ducked: this._voiceActive };
    }
    if (this.settings.muted) {
      this.music?.pause?.();
      return { active: false, mode: 'muted', track: this.track, volume: 0, ducked: this._voiceActive };
    }
    if (this._isHidden()) {
      this.music?.pause?.();
      return { active: false, mode: 'hidden', track: this.track, volume: 0, ducked: this._voiceActive };
    }

    const url = typeof urlOverride === 'string' && urlOverride ? urlOverride : this._resolveUrl(this.tracks, key);
    if (!url) {
      this.track = key || '';
      return { active: false, mode: 'procedural', track: this.track, volume: this.getEffectiveMusicVolume(), ducked: this._voiceActive };
    }

    if (key !== this.track || !this.music) {
      this.music?.pause?.();
      const el = this._audioFactory(url);
      if (!el) {
        return { active: false, mode: 'procedural', track: key || '', volume: this.getEffectiveMusicVolume(), ducked: this._voiceActive };
      }
      el.loop = true;
      this.music = el;
      this.track = key;
    }

    const effVol = this.getEffectiveMusicVolume();
    this.music.volume = effVol;
    if (this.music.paused !== false && typeof this.music.play === 'function') {
      try {
        Promise.resolve(this.music.play()).catch(() => {});
      } catch {
        // Ignore playback rejection
      }
    }
    return { active: true, mode: 'audio', track: this.track, volume: effVol, ducked: this._voiceActive };
  }

  endVoice() {
    this._voiceActive = false;
    this.activeVoiceLang = null;
    if (this.vo) {
      const current = this.vo;
      this.vo = null;
      current.pause?.();
    }
    this._syncMusicVolume();
  }

  voice(id, forceOrOpts = false) {
    const opts = typeof forceOrOpts === 'object' && forceOrOpts !== null ? forceOrOpts : { force: Boolean(forceOrOpts) };
    const force = Boolean(opts.force);
    if (this.settings.muted || !this.unlocked || this.settings.voice === 'off' || this._isHidden()) {
      return { played: false, reason: 'SUPPRESSED' };
    }
    const now = this._now();
    if (!force && now - this.lastVoice < this.voiceCooldownMs) {
      return { played: false, reason: 'COOLDOWN' };
    }

    const lang = this.settings.voice === 'auto' ? this.settings.lang : normalizeLang(this.settings.voice, this.settings.lang);
    const url = typeof opts.url === 'string' && opts.url ? opts.url : this._resolveUrl(this.voices, id, lang);
    if (!url) {
      return { played: false, reason: 'NO_URL', lang };
    }

    this.lastVoice = now;
    this.vo?.pause?.();
    const audio = this._audioFactory(url);
    if (!audio) {
      return { played: false, reason: 'NO_AUDIO', lang };
    }

    this.vo = audio;
    this.activeVoiceLang = lang;
    this._voiceActive = true;
    audio.volume = clamp01(opts.volume ?? 0.8, 0.8);
    this._syncMusicVolume();

    const finish = () => {
      if (this.vo === audio) {
        this._voiceActive = false;
        this.activeVoiceLang = null;
        this.vo = null;
        this._syncMusicVolume();
      }
    };
    audio.onended = finish;
    audio.onerror = finish;

    if (typeof audio.play === 'function') {
      try {
        Promise.resolve(audio.play()).catch(finish);
      } catch {
        finish();
      }
    }
    return { played: true, lang, url, duckedVolume: this.getEffectiveMusicVolume() };
  }

  hush() {
    this.music?.pause?.();
    this.endVoice();
    for (const list of this.pool.values()) {
      for (const a of list) a.pause?.();
    }
  }

  dispose() {
    this.hush();
    this.pool.clear();
    if (this._ctx && typeof this._ctx.close === 'function') {
      try {
        Promise.resolve(this._ctx.close()).catch(() => {});
      } catch {
        // Ignore close errors
      }
    }
    this._ctx = null;
    this.music = null;
    this.track = '';
  }
}

export function createAudioMixer(opts = {}) {
  return new ArcadeAudioMixer(opts);
}
