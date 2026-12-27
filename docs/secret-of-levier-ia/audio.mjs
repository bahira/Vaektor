// Zero-dependency Web Audio engine: Dual crossfading orchestral OSTs (Sanctuary <-> Boss) + 4 JP voices + rich RPG SFX.
export function createManaAudio(baseUrl = './assets/levier-ia/') {
  let ctx = null;
  let master = null;
  let ostBus = null;
  let sanctuaryGain = null;
  let bossGain = null;
  let sfxGain = null;
  const buffers = { sanctuary: null, boss: null };
  const sources = { sanctuary: null, boss: null };
  const voices = {};
  const narrations = {};
  let activeNarration = null;
  let currentTrack = 'sanctuary';
  let enabled = true;
  let loaded = false;
  let voiceActive = 0;

  async function ensureUnlocked() {
    if (!enabled) return false;
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.86;
        master.connect(ctx.destination);

        ostBus = ctx.createGain();
        ostBus.gain.value = 0.38;
        ostBus.connect(master);

        sanctuaryGain = ctx.createGain();
        sanctuaryGain.gain.value = currentTrack === 'sanctuary' ? 1.0 : 0.0;
        sanctuaryGain.connect(ostBus);

        bossGain = ctx.createGain();
        bossGain.gain.value = currentTrack === 'boss' ? 1.0 : 0.0;
        bossGain.connect(ostBus);

        sfxGain = ctx.createGain();
        sfxGain.gain.value = 0.74;
        sfxGain.connect(master);
      }
      if (ctx.state === 'suspended') await ctx.resume();
      if (!loaded) {
        loaded = true;
        loadBuffers().catch(() => {});
      }
      return true;
    } catch {
      return false;
    }
  }

  async function fetchBuf(file) {
    if (!ctx) return null;
    const res = await fetch(baseUrl + file);
    if (!res.ok) return null;
    const ab = await res.arrayBuffer();
    return ctx.decodeAudioData(ab);
  }

  async function loadBuffers() {
    const [ost, boss, slash, heal, fire, lucent, n1, n2, n3, n4] = await Promise.all([
      fetchBuf('ost-levier-sanctuary.mp3'),
      fetchBuf('ost-levier-boss.mp3'),
      fetchBuf('voice-yoann-slash.mp3'),
      fetchBuf('voice-romain-heal.mp3'),
      fetchBuf('voice-romain-fire.mp3'),
      fetchBuf('voice-romain-lucent.mp3'),
      fetchBuf('narration-1.mp3'),
      fetchBuf('narration-2.mp3'),
      fetchBuf('narration-3.mp3'),
      fetchBuf('narration-4.mp3'),
    ]);
    buffers.sanctuary = ost;
    buffers.boss = boss;
    if (slash) voices.slash = slash;
    if (heal) voices.heal = heal;
    if (fire) voices.fire = fire;
    if (lucent) voices.lucent = lucent;
    if (n1) narrations[1] = n1;
    if (n2) narrations[2] = n2;
    if (n3) narrations[3] = n3;
    if (n4) narrations[4] = n4;
    if (enabled) startTrack(currentTrack);
  }

  function startTrack(name) {
    if (!ctx || !buffers[name] || sources[name]) return;
    const src = ctx.createBufferSource();
    src.buffer = buffers[name];
    src.loop = true;
    src.connect(name === 'boss' ? bossGain : sanctuaryGain);
    src.start(0);
    sources[name] = src;
  }

  function setTrack(name) {
    if (name !== 'sanctuary' && name !== 'boss') return;
    currentTrack = name;
    if (!ctx) return;
    startTrack(name);
    const now = ctx.currentTime;
    sanctuaryGain.gain.cancelScheduledValues(now);
    bossGain.gain.cancelScheduledValues(now);
    sanctuaryGain.gain.setTargetAtTime(name === 'sanctuary' ? 1.0 : 0.0, now, 0.45);
    bossGain.gain.setTargetAtTime(name === 'boss' ? 1.0 : 0.0, now, 0.45);
  }

  function stopNarration() {
    if (activeNarration) {
      try { activeNarration.stop(); } catch {}
      activeNarration = null;
    }
    if (ctx && ostBus && voiceActive === 0) {
      ostBus.gain.cancelScheduledValues(ctx.currentTime);
      ostBus.gain.setTargetAtTime(enabled ? 0.38 : 0.0, ctx.currentTime, 0.25);
    }
  }

  function playNarration(index, vol = 0.96) {
    if (!enabled) return;
    const run = () => {
      if (!ctx || ctx.state !== 'running') return;
      const buf = narrations[index];
      if (!buf) return;
      stopNarration();
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const g = ctx.createGain();
      g.gain.value = vol;
      src.connect(g);
      g.connect(sfxGain);
      activeNarration = src;
      const now = ctx.currentTime;
      ostBus.gain.cancelScheduledValues(now);
      ostBus.gain.setTargetAtTime(0.15, now, 0.08); // ~0.39x ducking during Japanese VO
      src.onended = () => {
        if (activeNarration === src) activeNarration = null;
        if (!activeNarration && voiceActive === 0 && ctx) {
          ostBus.gain.setTargetAtTime(enabled ? 0.38 : 0.0, ctx.currentTime, 0.3);
        }
      };
      src.start(0);
    };
    if (ctx && narrations[index]) run();
    else {
      // Retry shortly if opening starts right as MP3s finish decoding
      setTimeout(run, 380);
    }
  }

  function playVoice(key, vol = 0.92) {
    if (!enabled || !ctx || ctx.state !== 'running') return;
    const buf = voices[key];
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g);
    g.connect(sfxGain);
    voiceActive++;
    const now = ctx.currentTime;
    ostBus.gain.cancelScheduledValues(now);
    ostBus.gain.setTargetAtTime(0.16, now, 0.04); // 0.42x ducking
    src.onended = () => {
      voiceActive = Math.max(0, voiceActive - 1);
      if (voiceActive === 0 && !activeNarration && ctx) {
        ostBus.gain.setTargetAtTime(enabled ? 0.38 : 0.0, ctx.currentTime, 0.2);
      }
    };
    src.start(0);
  }

  function tone(f0, f1, dur, type = 'triangle', vol = 0.16, delay = 0) {
    if (!enabled || !ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0008, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.014, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g);
    g.connect(sfxGain);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  function noiseBurst(dur, cutoff = 1800, vol = 0.18, delay = 0) {
    if (!enabled || !ctx || ctx.state !== 'running') return;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = cutoff;
    const g = ctx.createGain();
    const t = ctx.currentTime + delay;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filt); filt.connect(g); g.connect(sfxGain);
    src.start(t);
  }

  return {
    unlock: ensureUnlocked,
    setTrack,
    getTrack: () => currentTrack,
    isEnabled: () => enabled,
    setEnabled(on) {
      enabled = Boolean(on);
      if (!ctx) return;
      master.gain.setTargetAtTime(enabled ? 0.86 : 0.0, ctx.currentTime, 0.04);
      if (enabled) startTrack(currentTrack);
    },
    playVoice,
    playNarration,
    stopNarration,
    sfxCinematicSwell() {
      // Soft D-major warm swell + delicate harp shimmer
      [146.83, 220.0, 369.99, 440.0].forEach((f, i) => tone(f, f * 1.004, 2.2, i === 0 ? 'sine' : 'triangle', 0.055, i * 0.09));
      [587.33, 739.99, 880.0, 1174.66].forEach((f, i) => tone(f, f, 0.9, 'sine', 0.045, 0.35 + i * 0.14));
    },
    sfxShadowPulse() {
      tone(110, 36, 1.15, 'sine', 0.24);
      tone(164.81, 78, 0.85, 'sawtooth', 0.07);
      noiseBurst(0.45, 920, 0.18, 0.04);
      [622.25, 932.33, 1244.5].forEach((f, i) => tone(f, f * 0.96, 0.72, 'triangle', 0.06, i * 0.06));
    },
    sfxChapterChime() {
      [587.33, 880.0, 1174.66, 1479.98].forEach((f, i) => {
        tone(f, f, 1.25 - i * 0.12, 'triangle', 0.085, i * 0.11);
        tone(f * 2, f * 2, 0.65, 'sine', 0.032, i * 0.11 + 0.02);
      });
    },
    sfxSwing(power = 1) {
      noiseBurst(0.14, 2400 + power * 600, 0.16);
      tone(520 + power * 120, 180, 0.13, 'sawtooth', 0.08);
    },
    sfxArcaneBolt() {
      tone(660, 1320, 0.11, 'sine', 0.11);
      tone(990, 440, 0.14, 'triangle', 0.07, 0.03);
    },
    sfxHit(crit = false) {
      noiseBurst(0.11, crit ? 3200 : 1400, crit ? 0.24 : 0.17);
      tone(crit ? 220 : 155, 52, 0.16, 'square', crit ? 0.16 : 0.11);
      if (crit) tone(880, 1320, 0.18, 'triangle', 0.11, 0.02);
    },
    sfxParry() {
      tone(1046.5, 2093, 0.18, 'triangle', 0.18);
      tone(1568, 2637, 0.22, 'sine', 0.14, 0.02);
      noiseBurst(0.08, 4200, 0.2);
    },
    sfxSwap() {
      tone(440, 660, 0.1, 'triangle', 0.1);
      tone(660, 880, 0.12, 'sine', 0.09, 0.04);
    },
    sfxStaminaReady() {
      tone(784, 784, 0.09, 'sine', 0.09);
      tone(1046.5, 1046.5, 0.14, 'triangle', 0.08, 0.06);
    },
    sfxChargeTier(tier) {
      const f = 330 * Math.pow(1.26, tier);
      tone(f, f * 1.5, 0.22, 'triangle', 0.14);
      tone(f * 2, f * 2, 0.18, 'sine', 0.08, 0.04);
    },
    sfxRingOpen() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, f, 0.12, 'triangle', 0.09, i * 0.032));
    },
    sfxRingMove() { tone(660, 740, 0.06, 'sine', 0.08); },
    sfxRingSelect() {
      tone(784, 1175, 0.12, 'triangle', 0.12);
      tone(1568, 1568, 0.18, 'sine', 0.08, 0.05);
    },
    sfxHeal() {
      [523.25, 659.25, 783.99, 987.77, 1318.5].forEach((f, i) => tone(f, f * 1.02, 0.34, 'sine', 0.09, i * 0.065));
    },
    sfxFire() {
      noiseBurst(0.42, 950, 0.28);
      tone(180, 48, 0.38, 'sawtooth', 0.14);
      tone(420, 120, 0.28, 'triangle', 0.10, 0.04);
    },
    sfxWind() {
      noiseBurst(0.55, 2200, 0.18);
      tone(340, 760, 0.36, 'sine', 0.09);
      tone(680, 420, 0.26, 'triangle', 0.07, 0.18);
    },
    sfxLucent() {
      tone(1174, 587, 0.48, 'sine', 0.13);
      tone(1760, 1760, 0.42, 'triangle', 0.08, 0.05);
      noiseBurst(0.32, 3400, 0.16, 0.05);
    },
    sfxDodge() {
      noiseBurst(0.16, 1600, 0.14);
      tone(290, 520, 0.12, 'sine', 0.08);
    },
    sfxSealActivate() {
      [392, 523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(f, f, 0.42, 'triangle', 0.12, i * 0.08));
    },
    sfxBarrierShatter() {
      noiseBurst(0.65, 3600, 0.32);
      [880, 1318.5, 1760, 2093].forEach((f, i) => tone(f, f * 0.55, 0.5, 'sawtooth', 0.09, i * 0.05));
    },
    sfxDialogueBlip() {
      tone(580, 620, 0.04, 'triangle', 0.05);
    },
    sfxChest() {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(f, f, 0.28, 'triangle', 0.13, i * 0.08));
    },
    sfxLevelUp() {
      [392, 523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach((f, i) => tone(f, f, i === 6 ? 0.65 : 0.18, 'triangle', 0.12, i * 0.075));
    },
    sfxVictoryFanfare() {
      const seq = [[523.25,0,0.11],[523.25,0.12,0.11],[523.25,0.24,0.11],[523.25,0.36,0.28],[415.30,0.68,0.28],[466.16,0.98,0.28],[523.25,1.28,0.18],[466.16,1.46,0.10],[523.25,1.58,0.85]];
      seq.forEach(([f, off, d]) => {
        tone(f, f, d, 'triangle', 0.14, off);
        tone(f * 0.5, f * 0.5, d, 'sine', 0.11, off);
      });
    },
  };
}
