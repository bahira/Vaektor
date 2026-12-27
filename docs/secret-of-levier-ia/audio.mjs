// Zero-dependency Web Audio engine: Dual crossfading orchestral OSTs, tiered priority decode,
// 4 opening narrations + 12 JP neural voices (combat + story), race-free pending slots,
// spatial procedural river/breeze/sanctuary ambience, and tactile RPG SFX.
export function createManaAudio(baseUrl = './assets/levier-ia/') {
  let ctx = null;
  let master = null;
  let ostBus = null;
  let sanctuaryGain = null;
  let bossGain = null;
  let sfxGain = null;
  let ambienceGain = null;
  let waterGain = null;
  let breezeGain = null;
  let humGain = null;
  let ambienceStarted = false;

  const buffers = { sanctuary: null, boss: null };
  const sources = { sanctuary: null, boss: null };
  const voices = {};
  const narrations = {};

  let activeNarration = null;
  let pendingNarration = null; // { index, vol, expiresAt }
  let activeDialogueVoice = null;
  let pendingDialogueVoice = null; // { key, vol, expiresAt }
  let currentTrack = 'sanctuary';
  let enabled = true;
  let loaded = false;
  let voiceActive = 0;

  function duckTarget() {
    if (activeNarration || activeDialogueVoice) return 0.15; // ~0.39x ducking
    if (voiceActive > 0) return 0.16; // ~0.42x ducking
    return enabled ? 0.38 : 0.0;
  }

  function applyOstDuck(tc = 0.12) {
    if (!ctx || !ostBus) return;
    const now = ctx.currentTime;
    ostBus.gain.cancelScheduledValues(now);
    ostBus.gain.setTargetAtTime(enabled ? duckTarget() : 0.0, now, tc);
  }

  function setupAmbience() {
    if (!ctx || ambienceStarted) return;
    ambienceStarted = true;
    ambienceGain = ctx.createGain();
    ambienceGain.gain.value = 0.24;
    ambienceGain.connect(master);

    // Looping 3-second soft pink/brown noise buffer shared by river water & meadow breeze
    const len = ctx.sampleRate * 3;
    const noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.045 * white) / 1.045;
      data[i] = Math.max(-1, Math.min(1, last * 2.8));
    }

    // River murmur (bandpass ~460 Hz)
    const waterSrc = ctx.createBufferSource();
    waterSrc.buffer = noiseBuf;
    waterSrc.loop = true;
    const waterFilt = ctx.createBiquadFilter();
    waterFilt.type = 'bandpass';
    waterFilt.frequency.value = 460;
    waterFilt.Q.value = 0.65;
    waterGain = ctx.createGain();
    waterGain.gain.value = 0.02;
    waterSrc.connect(waterFilt);
    waterFilt.connect(waterGain);
    waterGain.connect(ambienceGain);
    waterSrc.start(0);

    // Soft valley breeze (lowpass ~290 Hz)
    const breezeSrc = ctx.createBufferSource();
    breezeSrc.buffer = noiseBuf;
    breezeSrc.loop = true;
    const breezeFilt = ctx.createBiquadFilter();
    breezeFilt.type = 'lowpass';
    breezeFilt.frequency.value = 290;
    breezeGain = ctx.createGain();
    breezeGain.gain.value = 0.14;
    breezeSrc.connect(breezeFilt);
    breezeFilt.connect(breezeGain);
    breezeGain.connect(ambienceGain);
    breezeSrc.start(0);

    // Subtle crystalline sanctuary harmonic hum (quiet D4/A4 sine pair)
    const humOsc1 = ctx.createOscillator();
    const humOsc2 = ctx.createOscillator();
    humOsc1.type = 'sine';
    humOsc2.type = 'sine';
    humOsc1.frequency.value = 146.83;
    humOsc2.frequency.value = 220.0;
    humGain = ctx.createGain();
    humGain.gain.value = 0.0;
    humOsc1.connect(humGain);
    humOsc2.connect(humGain);
    humGain.connect(ambienceGain);
    humOsc1.start(0);
    humOsc2.start(0);
  }

  function handleVisibility() {
    if (!ctx) return;
    if (document.hidden) {
      if (ctx.state === 'running') ctx.suspend().catch(() => {});
    } else if (enabled && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibility);
  }

  async function ensureUnlocked() {
    if (!enabled) return false;
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.88;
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
        sfxGain.gain.value = 0.78;
        sfxGain.connect(master);

        setupAmbience();
      }
      if (ctx.state === 'suspended') await ctx.resume();
      if (!loaded) {
        loaded = true;
        loadTieredBuffers().catch(() => {});
      }
      return true;
    } catch {
      return false;
    }
  }

  async function fetchBuf(file) {
    if (!ctx) return null;
    try {
      const res = await fetch(baseUrl + file);
      if (!res.ok) return null;
      const ab = await res.arrayBuffer();
      return await ctx.decodeAudioData(ab);
    } catch {
      return null;
    }
  }

  function flushPendingNarration() {
    if (!pendingNarration) return;
    if (performance.now() > pendingNarration.expiresAt) {
      pendingNarration = null;
      return;
    }
    const { index, vol } = pendingNarration;
    if (narrations[index] && ctx && ctx.state === 'running') {
      pendingNarration = null;
      startNarrationBuffer(index, vol);
    }
  }

  function flushPendingDialogue() {
    if (!pendingDialogueVoice) return;
    if (performance.now() > pendingDialogueVoice.expiresAt) {
      pendingDialogueVoice = null;
      return;
    }
    const { key, vol } = pendingDialogueVoice;
    if (voices[key] && ctx && ctx.state === 'running') {
      pendingDialogueVoice = null;
      startDialogueBuffer(key, vol);
    }
  }

  async function loadTieredBuffers() {
    // Tier 1: Immediate Opening Cutscene + Village OST & Narrations
    const tier1 = [
      ['ost_sanc', 'ost-levier-sanctuary.mp3'],
      ['n1', 'narration-1.mp3'],
      ['n2', 'narration-2.mp3'],
      ['n3', 'narration-3.mp3'],
      ['n4', 'narration-4.mp3'],
    ];
    await Promise.all(tier1.map(async ([k, file]) => {
      const buf = await fetchBuf(file);
      if (!buf) return;
      if (k === 'ost_sanc') {
        buffers.sanctuary = buf;
        if (enabled && currentTrack === 'sanctuary') startTrack('sanctuary');
      } else {
        const idx = Number(k.slice(1));
        narrations[idx] = buf;
        flushPendingNarration();
      }
    }));

    // Tier 2: Boss OST + All 12 Combat & Story JP Voices (parallel non-blocking)
    const tier2 = [
      ['ost_boss', 'ost-levier-boss.mp3'],
      ['slash', 'voice-yoann-slash.mp3'],
      ['heal', 'voice-romain-heal.mp3'],
      ['fire', 'voice-romain-fire.mp3'],
      ['lucent', 'voice-romain-lucent.mp3'],
      ['alricIntro', 'voice-alric-intro.mp3'],
      ['yoannParry', 'voice-yoann-parry.mp3'],
      ['yoannReady', 'voice-yoann-ready.mp3'],
      ['romainReady', 'voice-romain-ready.mp3'],
      ['sealAwaken', 'voice-seal-awaken.mp3'],
      ['vesperaIntro', 'voice-vespera-intro.mp3'],
      ['vesperaPhase2', 'voice-vespera-phase2.mp3'],
      ['victoryEpilogue', 'voice-victory-epilogue.mp3'],
    ];
    await Promise.all(tier2.map(async ([k, file]) => {
      const buf = await fetchBuf(file);
      if (!buf) return;
      if (k === 'ost_boss') {
        buffers.boss = buf;
        if (enabled && currentTrack === 'boss') startTrack('boss');
      } else {
        voices[k] = buf;
        flushPendingDialogue();
      }
    }));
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
    pendingNarration = null;
    if (activeNarration) {
      try { activeNarration.stop(); } catch {}
      activeNarration = null;
    }
    applyOstDuck(0.25);
  }

  function startNarrationBuffer(index, vol) {
    if (!ctx || ctx.state !== 'running') return;
    const buf = narrations[index];
    if (!buf) return;
    if (activeNarration) {
      try { activeNarration.stop(); } catch {}
      activeNarration = null;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g);
    g.connect(sfxGain);
    activeNarration = src;
    applyOstDuck(0.08);
    src.onended = () => {
      if (activeNarration === src) activeNarration = null;
      applyOstDuck(0.3);
    };
    src.start(0);
  }

  function playNarration(index, vol = 0.96) {
    if (!enabled) return;
    if (ctx && ctx.state === 'running' && narrations[index]) {
      pendingNarration = null;
      startNarrationBuffer(index, vol);
    } else {
      pendingNarration = { index, vol, expiresAt: performance.now() + 2600 };
    }
  }

  function stopDialogueVoice() {
    pendingDialogueVoice = null;
    if (activeDialogueVoice) {
      try { activeDialogueVoice.stop(); } catch {}
      activeDialogueVoice = null;
    }
    applyOstDuck(0.22);
  }

  function startDialogueBuffer(key, vol) {
    if (!ctx || ctx.state !== 'running') return;
    const buf = voices[key];
    if (!buf) return;
    if (activeDialogueVoice) {
      try { activeDialogueVoice.stop(); } catch {}
      activeDialogueVoice = null;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g);
    g.connect(sfxGain);
    activeDialogueVoice = src;
    applyOstDuck(0.06);
    src.onended = () => {
      if (activeDialogueVoice === src) activeDialogueVoice = null;
      applyOstDuck(0.28);
    };
    src.start(0);
  }

  function playDialogueVoice(key, vol = 0.96) {
    if (!enabled || !key) return;
    if (ctx && ctx.state === 'running' && voices[key]) {
      pendingDialogueVoice = null;
      startDialogueBuffer(key, vol);
    } else {
      pendingDialogueVoice = { key, vol, expiresAt: performance.now() + 2600 };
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
    applyOstDuck(0.04);
    src.onended = () => {
      voiceActive = Math.max(0, voiceActive - 1);
      applyOstDuck(0.2);
    };
    src.start(0);
  }

  function updateAmbience(heroX = 0, heroZ = 25, inCutscene = false, inBoss = false) {
    if (!ctx || !ambienceStarted || !enabled) return;
    const now = ctx.currentTime;
    const riverZ = 12.2 + Math.sin(heroX * 0.12) * 1.4;
    const riverDist = Math.abs(heroZ - riverZ);
    const riverProx = Math.max(0, 1.0 - riverDist / 12.0);
    const inSanctuary = heroZ < -11.5;

    const targetWater = inCutscene ? 0.04 : (0.015 + riverProx * riverProx * 0.36);
    const targetBreeze = inBoss ? 0.08 : 0.15;
    const targetHum = inSanctuary ? (inBoss ? 0.12 : 0.08) : 0.0;

    waterGain.gain.setTargetAtTime(targetWater, now, 0.25);
    breezeGain.gain.setTargetAtTime(targetBreeze, now, 0.35);
    humGain.gain.setTargetAtTime(targetHum, now, 0.45);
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
      master.gain.setTargetAtTime(enabled ? 0.88 : 0.0, ctx.currentTime, 0.04);
      if (enabled) {
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        startTrack(currentTrack);
        applyOstDuck(0.15);
      } else {
        stopNarration();
        stopDialogueVoice();
      }
    },
    playVoice,
    playNarration,
    stopNarration,
    playDialogueVoice,
    stopDialogueVoice,
    updateAmbience,
    sfxStep(surface = 'grass') {
      if (surface === 'wood') {
        tone(175 + Math.random() * 35, 92, 0.055, 'triangle', 0.055);
        noiseBurst(0.045, 720, 0.045);
      } else if (surface === 'stone') {
        noiseBurst(0.04, 2100 + Math.random() * 400, 0.045);
        tone(280 + Math.random() * 40, 140, 0.04, 'sine', 0.032);
      } else {
        noiseBurst(0.06, 980 + Math.random() * 260, 0.036);
      }
    },
    sfxRingSnap() {
      tone(820, 1080, 0.042, 'sine', 0.085);
      tone(1480, 1320, 0.032, 'triangle', 0.04);
    },
    sfxError() {
      tone(190, 150, 0.09, 'sawtooth', 0.09);
      tone(160, 120, 0.11, 'sawtooth', 0.08, 0.085);
    },
    sfxBannerWhisper() {
      [587.33, 880.0, 1174.66].forEach((f, i) => tone(f, f * 1.01, 0.28, 'sine', 0.042, i * 0.055));
    },
    sfxStele() {
      [440.0, 659.25, 880.0, 1318.5].forEach((f, i) => tone(f, f, 0.72 - i * 0.08, 'triangle', 0.09, i * 0.09));
    },
    sfxCinematicSwell() {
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
    setEnvironment(env = 'overworld') {
      if (!ctx || !enabled) return;
      if (env === 'boss') {
        this.setTrack('boss');
      } else if (env === 'interior') {
        this.setTrack('sanctuary');
        [293.66, 369.99, 440, 587.33].forEach((f, i) => tone(f, f, 0.55, 'triangle', 0.07, i * 0.06));
      } else if (env === 'dungeon') {
        this.setTrack('sanctuary');
        tone(110, 108, 1.3, 'sawtooth', 0.05);
        tone(164.81, 162, 1.2, 'triangle', 0.06, 0.08);
        tone(261.63, 258, 0.9, 'sine', 0.045, 0.2);
      } else {
        this.setTrack('sanctuary');
      }
    },
    sfxChainHit(step = 1) {
      const base = 440 + step * 110;
      tone(base, base * 1.48, 0.16, 'triangle', 0.13);
      tone(base * 1.5, base * 2.0, 0.2, 'sine', 0.09, 0.03);
      noiseBurst(0.11, 2600 + step * 400, 0.16);
    },
    sfxTacticsOpen() {
      tone(330, 660, 0.22, 'sine', 0.10);
      tone(495, 990, 0.26, 'triangle', 0.07, 0.04);
    },
    sfxPartBreak() {
      noiseBurst(0.45, 2900, 0.34);
      [660, 880, 1320, 1760].forEach((f, i) => tone(f, f * 0.65, 0.36, 'sawtooth', 0.09, i * 0.045));
    },
    sfxForgeHammer() {
      noiseBurst(0.08, 4200, 0.24);
      tone(1480, 920, 0.42, 'sine', 0.12);
      tone(2220, 1980, 0.34, 'triangle', 0.07, 0.01);
      tone(180, 60, 0.2, 'triangle', 0.14);
    },
    sfxCoinPickup(idx = 0) {
      const f = 880 * Math.pow(1.06, idx % 10);
      tone(f, f * 1.33, 0.14, 'sine', 0.09);
    },
    sfxDoorPortal() {
      noiseBurst(0.28, 1200, 0.14);
      [392, 523.25, 659.25].forEach((f, i) => tone(f, f * 1.15, 0.32, 'sine', 0.08, i * 0.05));
    },
    sfxTrapHit() {
      noiseBurst(0.22, 1800, 0.28);
      tone(160, 52, 0.26, 'sawtooth', 0.15);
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
