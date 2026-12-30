// AETHER DRIFT · SE(3) Orbital Interceptor — Zero-Asset Procedural Web Audio Synth
// Auto-hushes on blur/visibilitychange and handles locked AudioContext cleanly.

export function createAetherAudio() {
  let ctx = null;
  let master = null;
  let droneOsc = null;
  let droneGain = null;
  let muted = false;
  let started = false;

  const PENTATONIC = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25, 783.99, 880.00, 1046.50, 1174.66];

  function ensure() {
    if (muted || typeof window === 'undefined') return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.28;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (!started && ctx) {
      started = true;
      droneOsc = ctx.createOscillator();
      droneGain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 180;
      droneOsc.type = 'sawtooth';
      droneOsc.frequency.value = 55;
      droneGain.gain.value = 0.045;
      droneOsc.connect(filter);
      filter.connect(droneGain);
      droneGain.connect(master);
      droneOsc.start();
    }
    return ctx;
  }

  function tone(f0, f1, dur, type = 'triangle', vol = 0.14) {
    const c = ensure();
    if (!c || muted) return;
    const t = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  function setMuted(m) {
    muted = Boolean(m);
    if (master && ctx) {
      master.gain.setTargetAtTime(muted ? 0 : 0.28, ctx.currentTime, 0.03);
    }
  }

  function hush() {
    if (master && ctx) {
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
    }
  }

  function updateEngine(boostFactor = 0, bossActive = false) {
    if (!droneOsc || !droneGain || !ctx || muted) return;
    const baseFreq = bossActive ? 62 : 52;
    droneOsc.frequency.setTargetAtTime(baseFreq + boostFactor * 44, ctx.currentTime, 0.06);
    droneGain.gain.setTargetAtTime(0.04 + boostFactor * 0.05, ctx.currentTime, 0.06);
  }

  function handleEvent(ev) {
    if (muted || !ev) return;
    switch (ev.type) {
      case 'fire':
        tone(820, 210, 0.09, 'sawtooth', 0.07);
        break;
      case 'boost':
        tone(180, 620, 0.36, 'sawtooth', 0.14);
        tone(90, 260, 0.42, 'sine', 0.16);
        break;
      case 'gate': {
        const f = PENTATONIC[Math.min(PENTATONIC.length - 1, Math.max(0, (ev.combo || 1) - 1))];
        tone(f, f * 1.02, 0.22, 'triangle', 0.15);
        tone(f * 1.5, f * 1.5, 0.18, 'sine', 0.08);
        break;
      }
      case 'kill':
        tone(190, 48, 0.24, 'square', 0.16);
        tone(540, 120, 0.14, 'sawtooth', 0.09);
        break;
      case 'pylon_break':
        tone(280, 42, 0.45, 'square', 0.20);
        tone(680, 220, 0.32, 'triangle', 0.14);
        break;
      case 'boss_spawn':
        tone(110, 92, 0.55, 'sawtooth', 0.18);
        setTimeout(() => tone(110, 82, 0.65, 'sawtooth', 0.18), 260);
        break;
      case 'player_hit':
        tone(140, 38, 0.28, 'sawtooth', 0.22);
        break;
      case 'victory': {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
          setTimeout(() => tone(f, f, idx === 3 ? 0.72 : 0.22, 'triangle', 0.14), idx * 120);
        });
        break;
      }
      default:
        break;
    }
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('blur', hush);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) hush();
      else if (master && ctx && !muted) master.gain.setTargetAtTime(0.28, ctx.currentTime, 0.05);
    });
  }

  return {
    unlock: ensure,
    setMuted,
    isMuted: () => muted,
    updateEngine,
    handleEvent,
    hush,
  };
}
