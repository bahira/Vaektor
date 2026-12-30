// HELIOS-IX · Procedural Zero-Asset Web Audio Synthesizer
// Strictly silent until unlock() / setEnabled(true) is called from a user gesture.
// Zero network fetches, zero external assets, Node-safe when AudioContext is absent.

export function createHeliosAudio() {
  let ctx = null;
  let master = null;
  let enabled = false;
  let unlocked = false;
  let initialized = false;

  let rainGain = null;
  let rainFilter = null;
  let droneOscA = null;
  let droneOscB = null;
  let droneOscC = null;
  let droneFilter = null;
  let droneGain = null;
  let servoOsc = null;
  let servoGain = null;
  let noiseBuf = null;
  let lastSurgeAt = -10;

  function ensureContext() {
    if (initialized) return Boolean(ctx);
    const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (typeof Ctor !== 'function') return false;
    try {
      ctx = new Ctor();
    } catch {
      return false;
    }

    master = ctx.createGain();
    master.gain.value = 0.0;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 12;
    limiter.ratio.value = 6;
    limiter.attack.value = 0.005;
    limiter.release.value = 0.18;
    master.connect(limiter);
    limiter.connect(ctx.destination);

    // Deterministic 3-second noise buffer for rain + surge blasts
    const len = Math.floor(ctx.sampleRate * 3.0);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    let seed = 0x5f3759df;
    let last = 0;
    for (let i = 0; i < len; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const w = (seed / 2147483648) - 1.0;
      // Mild pink-tilt smoothing for softer metallic rain
      last = last * 0.62 + w * 0.38;
      ch[i] = Math.max(-1, Math.min(1, last * 1.9));
    }

    // 1. Rain-on-hangar-metal filtered noise bed
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = noiseBuf;
    rainSrc.loop = true;

    const rainHP = ctx.createBiquadFilter();
    rainHP.type = 'highpass';
    rainHP.frequency.value = 680;
    rainHP.Q.value = 0.6;

    rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 2150;
    rainFilter.Q.value = 0.72;

    rainGain = ctx.createGain();
    rainGain.gain.value = 0.0;

    rainSrc.connect(rainHP);
    rainHP.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(master);
    rainSrc.start();

    // 2. Deep harmonic magnetic core sub-bass drone
    droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 185;
    droneFilter.Q.value = 2.6;

    droneGain = ctx.createGain();
    droneGain.gain.value = 0.0;

    droneOscA = ctx.createOscillator();
    droneOscA.type = 'sine';
    droneOscA.frequency.value = 48.0;

    droneOscB = ctx.createOscillator();
    droneOscB.type = 'triangle';
    droneOscB.frequency.value = 72.18;

    droneOscC = ctx.createOscillator();
    droneOscC.type = 'sine';
    droneOscC.frequency.value = 144.3;
    const oscCGain = ctx.createGain();
    oscCGain.gain.value = 0.22;

    droneOscA.connect(droneFilter);
    droneOscB.connect(droneFilter);
    droneOscC.connect(oscCGain);
    oscCGain.connect(droneFilter);
    droneFilter.connect(droneGain);
    droneGain.connect(master);

    droneOscA.start();
    droneOscB.start();
    droneOscC.start();

    // 3. Soft servo actuator hum
    servoOsc = ctx.createOscillator();
    servoOsc.type = 'sawtooth';
    servoOsc.frequency.value = 118.0;

    const servoBP = ctx.createBiquadFilter();
    servoBP.type = 'bandpass';
    servoBP.frequency.value = 290;
    servoBP.Q.value = 3.2;

    servoGain = ctx.createGain();
    servoGain.gain.value = 0.0;

    servoOsc.connect(servoBP);
    servoBP.connect(servoGain);
    servoGain.connect(master);
    servoOsc.start();

    initialized = true;
    return true;
  }

  function unlock() {
    if (!ensureContext()) return false;
    unlocked = true;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return true;
  }

  function setEnabled(next) {
    enabled = Boolean(next);
    if (enabled) {
      if (!unlock()) {
        enabled = false;
        return false;
      }
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0.42, now, 0.14);
      rainGain.gain.setTargetAtTime(0.11, now, 0.25);
      droneGain.gain.setTargetAtTime(0.24, now, 0.25);
      servoGain.gain.setTargetAtTime(0.032, now, 0.25);
    } else if (ctx && master) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0.0, now, 0.10);
    }
    return enabled;
  }

  function update(state = {}) {
    if (!enabled || !unlocked || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const surge = Math.max(0, Math.min(1.5, Number(state.surge ?? 0)));
    const t = Number(state.time ?? 0);
    const mood = state.mood || 'storm-gold';
    const armActivity = Math.max(0, Math.min(1, Number(state.armActivity ?? 0.5)));

    const rainTarget = mood === 'cyber-rain' ? 0.15 : mood === 'cleanroom' ? 0.025 : mood === 'solar-foundry' ? 0.06 : 0.11;
    rainGain.gain.setTargetAtTime(rainTarget, now, 0.25);
    rainFilter.frequency.setTargetAtTime(mood === 'cyber-rain' ? 2600 : 2050 + Math.sin(t * 0.45) * 180, now, 0.2);

    const basePitch = mood === 'solar-foundry' ? 52.0 : mood === 'cleanroom' ? 60.0 : 48.0;
    const pitchLift = surge * 18.0 + Math.sin(t * 0.7) * 0.6;
    droneOscA.frequency.setTargetAtTime(basePitch + pitchLift * 0.5, now, 0.09);
    droneOscB.frequency.setTargetAtTime((basePitch + pitchLift * 0.5) * 1.503, now, 0.09);
    droneOscC.frequency.setTargetAtTime((basePitch + pitchLift) * 3.0, now, 0.09);
    droneFilter.frequency.setTargetAtTime(175 + surge * 520, now, 0.08);
    droneGain.gain.setTargetAtTime(0.22 + surge * 0.18, now, 0.08);

    servoOsc.frequency.setTargetAtTime(112 + armActivity * 46 + surge * 55, now, 0.12);
    servoGain.gain.setTargetAtTime(0.022 + armActivity * 0.032 + surge * 0.025, now, 0.12);
  }

  function triggerSurge() {
    if (!enabled || !unlocked || !ctx || !noiseBuf || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (now - lastSurgeAt < 0.22) return;
    lastSurgeAt = now;

    // 1. Sub-bass magnetic shockwave drop
    const boom = ctx.createOscillator();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(148, now);
    boom.frequency.exponentialRampToValueAtTime(32, now + 0.95);
    const boomG = ctx.createGain();
    boomG.gain.setValueAtTime(0.001, now);
    boomG.gain.linearRampToValueAtTime(0.55, now + 0.02);
    boomG.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
    boom.connect(boomG);
    boomG.connect(master);
    boom.start(now);
    boom.stop(now + 1.2);

    // 2. Plasma arc noise sweep
    const nSrc = ctx.createBufferSource();
    nSrc.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(380, now);
    bp.frequency.exponentialRampToValueAtTime(3400, now + 0.14);
    bp.frequency.exponentialRampToValueAtTime(460, now + 1.05);
    bp.Q.value = 1.8;
    const nG = ctx.createGain();
    nG.gain.setValueAtTime(0.001, now);
    nG.gain.linearRampToValueAtTime(0.36, now + 0.03);
    nG.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
    nSrc.connect(bp);
    bp.connect(nG);
    nG.connect(master);
    nSrc.start(now);
    nSrc.stop(now + 1.2);

    // 3. Harmonic plasma ring shimmer
    const chime = ctx.createOscillator();
    chime.type = 'triangle';
    chime.frequency.setValueAtTime(384, now);
    chime.frequency.exponentialRampToValueAtTime(288, now + 0.9);
    const cG = ctx.createGain();
    cG.gain.setValueAtTime(0.001, now);
    cG.gain.linearRampToValueAtTime(0.11, now + 0.04);
    cG.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
    chime.connect(cG);
    cG.connect(master);
    chime.start(now);
    chime.stop(now + 1.1);
  }

  return {
    unlock,
    setEnabled,
    update,
    triggerSurge,
    isEnabled: () => enabled,
  };
}
