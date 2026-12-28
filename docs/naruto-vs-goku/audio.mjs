// WebAudio engine: fighting SFX + screaming JP seiyuu voices + Symphonic-Metal OST w/ smart 0.44x ducking.
// Aligned with shared ArcadeAudioMixer state + visibilitychange/blur/pagehide hush.
import { createAudioMixer } from '../engine/audio-mixer.mjs';

const VOICE_FILES = {
  naruto_rasengan: './assets/nvg-naruto-rasengan-jp.mp3',
  naruto_clone: './assets/nvg-naruto-kagebunshin-jp.mp3',
  naruto_ult: './assets/nvg-naruto-rasenshuriken-jp.mp3',
  naruto_kurama: './assets/nvg-naruto-kurama-jp.mp3',
  goku_charge: './assets/kamehameha-charge-jp.mp3',
  goku_blast: './assets/kamehameha-blast-jp.mp3',
  goku_overdrive: './assets/goku-battle-overdrive-jp.mp3',
  goku_parry: './assets/goku-battle-parry-jp.mp3',
  goku_intro: './assets/goku-battle-intro-jp.mp3',
};
const OST_FILE = './assets/ost-ssj4-boss-battle.mp3';

export class AudioSys {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfxGain = null;
    this.voiceGain = null;
    this.musicGain = null;
    this.noiseBuf = null;
    this.voices = new Map();
    this.ostBuf = null;
    this.ostSrc = null;
    this.loaded = false;
    this.volume = 0.72;
    this.musicOn = true;
    this.voicesOn = true;
    this.lastVoiceAt = 0;
    this.mixer = createAudioMixer({
      music: 0.36,
      fx: 0.85,
      voice: 'ja',
      lang: 'ja',
      duckRatio: 0.44,
      resolveUnlistedUrls: false,
      useProceduralFallback: false,
    });
  }

  hush() {
    this.mixer.hush();
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
  }

  _tryResume() {
    if (!this.ctx || document.hidden) return;
    if (this.mixer.settings.muted || this.volume <= 0) return;
    if (typeof document.hasFocus === 'function' && !document.hasFocus()) return;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.volume;
      const comp = ctx.createDynamicsCompressor();
      this.master.connect(comp).connect(ctx.destination);
      this.sfxGain = ctx.createGain();
      this.sfxGain.gain.value = 0.85;
      this.sfxGain.connect(this.master);
      this.voiceGain = ctx.createGain();
      this.voiceGain.gain.value = this.voicesOn ? 1.05 : 0;
      this.voiceGain.connect(this.master);
      this.musicGain = ctx.createGain();
      this.musicGain.gain.value = this.musicOn ? 0.36 : 0;
      this.musicGain.connect(this.master);
      const len = ctx.sampleRate;
      this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      if (!this._visBound) {
        this._visBound = true;
        document.addEventListener('visibilitychange', () => {
          if (document.hidden) this.hush();
          else this._tryResume();
        });
        window.addEventListener('blur', () => this.hush());
        window.addEventListener('pagehide', () => this.hush());
        window.addEventListener('focus', () => this._tryResume());
      }
      void this.preload();
    }
    this.mixer.unlock();
    this._tryResume();
  }

  async preload() {
    if (this.loaded || !this.ctx) return;
    this.loaded = true;
    const decode = async (url) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        return await this.ctx.decodeAudioData(await res.arrayBuffer());
      } catch {
        return null;
      }
    };
    await Promise.all([
      ...Object.entries(VOICE_FILES).map(async ([k, url]) => {
        const buf = await decode(url);
        if (buf) this.voices.set(k, buf);
      }),
      decode(OST_FILE).then((buf) => {
        this.ostBuf = buf;
        if (this.musicOn && !this.ostSrc) this.startMusic();
      }),
    ]);
  }

  setVolume(v) {
    this.volume = v;
    this.mixer.setMuted(v <= 0);
    if (this.master) this.master.gain.value = v;
    if (v <= 0) this.hush();
    else this._tryResume();
  }

  setMusic(on) {
    this.musicOn = on;
    this.mixer.updateSettings({ music: on ? 0.36 : 0 });
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(on ? 0.36 : 0, this.ctx.currentTime, 0.06);
    }
    if (on && !this.ostSrc && this.ostBuf) this.startMusic();
  }

  setVoices(on) {
    this.voicesOn = on;
    this.mixer.updateSettings({ voice: on ? 'ja' : 'off' });
    if (this.voiceGain && this.ctx) {
      this.voiceGain.gain.setTargetAtTime(on ? 1.05 : 0, this.ctx.currentTime, 0.04);
    }
  }

  duck(dur = 1.6) {
    if (!this.musicGain || !this.ctx || !this.musicOn) return;
    const t = this.ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(t);
    this.musicGain.gain.setTargetAtTime(0.16, t, 0.04);
    this.musicGain.gain.setTargetAtTime(0.36, t + dur, 0.25);
  }

  playVoice(key, force = false) {
    if (!this.ctx || !this.voicesOn || !this.voiceGain) return;
    const buf = this.voices.get(key);
    if (!buf) return;
    const now = this.ctx.currentTime;
    if (!force && now - this.lastVoiceAt < 0.75) return;
    this.lastVoiceAt = now;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.voiceGain);
    src.start(now);
    this.duck(Math.min(3.4, buf.duration + 0.1));
  }

  startMusic() {
    if (!this.ctx || !this.ostBuf || this.ostSrc) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.ostBuf;
    src.loop = true;
    src.connect(this.musicGain);
    src.start(this.ctx.currentTime);
    this.ostSrc = src;
  }

  stopMusic() {
    if (this.ostSrc) {
      try { this.ostSrc.stop(); } catch { /* ignored */ }
      this.ostSrc = null;
    }
  }

  tone(type, f0, f1, dur, vol, delay = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.sfxGain);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  noise(dur, vol, f0, f1, type = 'bandpass', delay = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || !this.noiseBuf) return;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = 0.8;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.sfxGain);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.02);
  }

  play(name) {
    if (!this.ctx) return;
    switch (name) {
      case 'light': this.noise(0.08, 0.5, 2600, 800); this.tone('square', 330, 120, 0.07, 0.22); break;
      case 'heavy': this.noise(0.18, 0.85, 1500, 180); this.tone('sine', 170, 42, 0.22, 0.8); break;
      case 'block': this.tone('square', 1150, 700, 0.06, 0.18); this.noise(0.05, 0.3, 4200, 2000); break;
      case 'whoosh': this.noise(0.26, 0.32, 400, 2600); break;
      case 'dash': this.noise(0.18, 0.28, 800, 3200); break;
      case 'jump': this.noise(0.12, 0.14, 500, 1500); break;
      case 'land': this.tone('sine', 110, 48, 0.1, 0.4); this.noise(0.08, 0.2, 320, 120, 'lowpass'); break;
      case 'charge': this.tone('sawtooth', 190, 540, 0.26, 0.07); break;
      case 'beam': this.tone('sawtooth', 230, 170, 0.9, 0.22); this.tone('square', 115, 90, 0.9, 0.10); this.noise(0.9, 0.28, 1600, 500, 'lowpass'); break;
      case 'explode': this.noise(0.75, 0.92, 1000, 70, 'lowpass'); this.tone('sine', 95, 28, 0.65, 0.85); break;
      case 'teleport': this.tone('sine', 1500, 280, 0.18, 0.24); this.tone('sine', 300, 1700, 0.15, 0.2, 0.06); break;
      case 'super':
        for (const [i, f] of [220, 277, 330, 440, 660].entries()) this.tone('sawtooth', f, f * 1.5, 0.85, 0.09, i * 0.05);
        this.noise(0.8, 0.3, 300, 5000);
        break;
      case 'ko': this.noise(1.1, 0.95, 1200, 60, 'lowpass'); this.tone('sine', 70, 24, 1.1, 0.95); break;
      case 'transform':
        for (const [i, f] of [330, 440, 554, 660, 880, 1108].entries()) this.tone('square', f, f, 0.16, 0.1, i * 0.07);
        this.noise(0.9, 0.32, 200, 6000);
        break;
      case 'win': for (const [i, f] of [392, 523, 659, 784, 1047].entries()) this.tone('square', f, f, i === 4 ? 0.6 : 0.16, 0.12, i * 0.13); break;
      case 'fight': this.tone('square', 440, 880, 0.28, 0.22); this.noise(0.3, 0.25, 600, 4000); break;
      case 'deny': this.tone('square', 170, 110, 0.12, 0.14); break;
      case 'poof': this.noise(0.22, 0.32, 1600, 300); break;
      case 'ui': this.tone('square', 700, 900, 0.05, 0.1); break;
    }
  }
}
