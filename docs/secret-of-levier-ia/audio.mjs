// Zero-dependency Web Audio engine: Mana Sanctuary OST (ducking) + 4 JP spell voices + SNES-inspired SFX.
export function createManaAudio(baseUrl = './assets/levier-ia/') {
  let ctx = null;
  let master = null;
  let ostGain = null;
  let sfxGain = null;
  let ostBuffer = null;
  let ostSource = null;
  const voices = {};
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
        master.gain.value = 0.85;
        master.connect(ctx.destination);
        ostGain = ctx.createGain();
        ostGain.gain.value = 0.36;
        ostGain.connect(master);
        sfxGain = ctx.createGain();
        sfxGain.gain.value = 0.72;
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
    const [ost, slash, heal, fire, lucent] = await Promise.all([
      fetchBuf('ost-levier-sanctuary.mp3'),
      fetchBuf('voice-yoann-slash.mp3'),
      fetchBuf('voice-romain-heal.mp3'),
      fetchBuf('voice-romain-fire.mp3'),
      fetchBuf('voice-romain-lucent.mp3'),
    ]);
    ostBuffer = ost;
    if (slash) voices.slash = slash;
    if (heal) voices.heal = heal;
    if (fire) voices.fire = fire;
    if (lucent) voices.lucent = lucent;
    if (enabled && ostBuffer && !ostSource) startOST();
  }

  function startOST() {
    if (!ctx || !ostBuffer || ostSource) return;
    const src = ctx.createBufferSource();
    src.buffer = ostBuffer;
    src.loop = true;
    src.connect(ostGain);
    src.start(0);
    ostSource = src;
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
    ostGain.gain.cancelScheduledValues(now);
    ostGain.gain.setTargetAtTime(0.15, now, 0.04); // 0.42x ducking
    src.onended = () => {
      voiceActive = Math.max(0, voiceActive - 1);
      if (voiceActive === 0 && ctx) {
        ostGain.gain.setTargetAtTime(enabled ? 0.36 : 0.0, ctx.currentTime, 0.18);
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
    isEnabled: () => enabled,
    setEnabled(on) {
      enabled = Boolean(on);
      if (!ctx) return;
      const now = ctx.currentTime;
      master.gain.setTargetAtTime(enabled ? 0.85 : 0.0, now, 0.04);
      if (enabled && ostBuffer && !ostSource) startOST();
    },
    playVoice,
    sfxSwing(power = 1) {
      noiseBurst(0.14, 2400 + power * 600, 0.16);
      tone(520 + power * 120, 180, 0.13, 'sawtooth', 0.08);
    },
    sfxHit(crit = false) {
      noiseBurst(0.11, crit ? 3200 : 1400, crit ? 0.24 : 0.17);
      tone(crit ? 220 : 155, 52, 0.16, 'square', crit ? 0.16 : 0.11);
      if (crit) tone(880, 1320, 0.18, 'triangle', 0.11, 0.02);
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
    sfxRingMove() {
      tone(660, 740, 0.06, 'sine', 0.08);
    },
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
    sfxChest() {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(f, f, 0.28, 'triangle', 0.13, i * 0.08));
    },
    sfxLevelUp() {
      [392, 523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach((f, i) => tone(f, f, i === 6 ? 0.65 : 0.18, 'triangle', 0.12, i * 0.075));
    },
  };
}
