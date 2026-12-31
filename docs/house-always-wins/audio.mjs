// Zero-dependency procedural Web Audio cinema score, SFX & stylized character voice lines for THE HOUSE ALWAYS WINS.
// Strictly user-gesture gated; never throws in headless or audio-less environments.

const VOICE_CUES = [
  { id: 'v01', t: 0.5,  url: './assets/haw-vo/01-gorrak-blackout.mp3', pan:  0.15, gain: 0.92 },
  { id: 'v02', t: 5.4,  url: './assets/haw-vo/02-vexis-entry.mp3',     pan:  0.38, gain: 0.88 },
  { id: 'v03', t: 11.0, url: './assets/haw-vo/03-kaelen-core.mp3',     pan: -0.35, gain: 0.92 },
  { id: 'v04', t: 27.0, url: './assets/haw-vo/04-vexis-lock.mp3',      pan:  0.38, gain: 0.90 },
  { id: 'v05', t: 33.8, url: './assets/haw-vo/05-kaelen-enough.mp3',   pan: -0.35, gain: 0.98 },
  { id: 'v06', t: 43.2, url: './assets/haw-vo/06-gorrak-barcrash.mp3', pan:  0.15, gain: 0.94 },
  { id: 'v07', t: 48.5, url: './assets/haw-vo/07-kaelen-epilogue.mp3', pan: -0.35, gain: 0.92 },
];

export function createDuelAudio() {
  let ctx = null;
  let master = null;
  let scoreGain = null;
  let scoreFilter = null;
  let voiceBus = null;
  let humOscA = null;
  let humOscB = null;
  let humGain = null;
  let muted = true;
  let unlocked = false;

  // Lazy-decoded voice buffers & active voice playback node
  const voiceBuffers = new Map();
  let voicesRequested = false;
  let activeVoice = null;

  // One-shot trigger tracking across timeline scrubbing
  const fired = new Set();
  let lastT = -1;
  let lastBeatPulse = -1;
  let lastLockCrack = -1;

  function stopActiveVoice() {
    if (activeVoice) {
      try { activeVoice.stop(); } catch {}
      activeVoice = null;
    }
    if (ctx && scoreGain) {
      scoreGain.gain.setTargetAtTime(0.28, ctx.currentTime, 0.14);
    }
  }

  function preloadVoices() {
    if (voicesRequested || !ctx) return;
    voicesRequested = true;
    for (const cue of VOICE_CUES) {
      fetch(cue.url)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((ab) => (ab && ctx ? ctx.decodeAudioData(ab) : null))
        .then((buf) => { if (buf) voiceBuffers.set(cue.id, buf); })
        .catch(() => {});
    }
  }

  function playVoice(cue) {
    if (!ctx || !voiceBus) return;
    const buf = voiceBuffers.get(cue.id);
    if (!buf) return;
    stopActiveVoice();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = cue.gain;
    if (typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = cue.pan;
      src.connect(g); g.connect(p); p.connect(voiceBus);
    } else {
      src.connect(g); g.connect(voiceBus);
    }
    scoreGain.gain.setTargetAtTime(0.13, ctx.currentTime, 0.08);
    activeVoice = src;
    src.onended = () => {
      if (activeVoice === src) {
        activeVoice = null;
        if (ctx && scoreGain) scoreGain.gain.setTargetAtTime(0.28, ctx.currentTime, 0.22);
      }
    };
    try { src.start(ctx.currentTime); } catch { activeVoice = null; }
  }

  function ensureInit() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.0;
      master.connect(ctx.destination);

      voiceBus = ctx.createGain();
      voiceBus.gain.value = 1.0;
      voiceBus.connect(master);

      // Adaptive cinema drone / minor pad
      scoreFilter = ctx.createBiquadFilter();
      scoreFilter.type = 'lowpass';
      scoreFilter.frequency.value = 280;
      scoreFilter.Q.value = 2.0;

      scoreGain = ctx.createGain();
      scoreGain.gain.value = 0.28;
      scoreFilter.connect(scoreGain);
      scoreGain.connect(master);

      for (const [f, type, det] of [[36.71, 'sawtooth', -4], [55.0, 'sawtooth', 5], [73.42, 'triangle', 0]]) {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = f;
        osc.detune.value = det;
        osc.connect(scoreFilter);
        osc.start();
      }

      // Dual-blade plasma hum bus
      const humFilter = ctx.createBiquadFilter();
      humFilter.type = 'bandpass';
      humFilter.frequency.value = 115;
      humFilter.Q.value = 3.2;

      humGain = ctx.createGain();
      humGain.gain.value = 0.0;
      humFilter.connect(humGain);
      humGain.connect(master);

      humOscA = ctx.createOscillator();
      humOscA.type = 'sawtooth';
      humOscA.frequency.value = 92;
      humOscA.connect(humFilter);
      humOscA.start();

      humOscB = ctx.createOscillator();
      humOscB.type = 'triangle';
      humOscB.frequency.value = 138;
      humOscB.connect(humFilter);
      humOscB.start();

      unlocked = true;
      preloadVoices();
      return true;
    } catch {
      ctx = null;
      return false;
    }
  }

  function playNoiseBurst(dur, freq, q, vol, endFreq = null) {
    if (!ctx) return;
    const now = ctx.currentTime;
    const len = Math.max(256, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) flt.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
    flt.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(flt); flt.connect(g); g.connect(master);
    src.start(now); src.stop(now + dur + 0.02);
  }

  function playIgnition(pitch = 1.0) {
    if (!ctx) return;
    const now = ctx.currentTime;
    playNoiseBurst(0.34, 2600 * pitch, 1.3, 0.36, 400 * pitch);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(62 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(220 * pitch, now + 0.13);
    osc.frequency.exponentialRampToValueAtTime(96 * pitch, now + 0.44);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.50);
    osc.connect(g); g.connect(master);
    osc.start(now); osc.stop(now + 0.52);
  }

  function playClash(power = 1.0) {
    if (!ctx) return;
    playNoiseBurst(0.24, 3400, 1.7, 0.44 * power, 640);
    const now = ctx.currentTime;
    // Sub punch + metallic plasma ring overtone
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'square';
    sub.frequency.setValueAtTime(175, now);
    sub.frequency.exponentialRampToValueAtTime(38, now + 0.28);
    sg.gain.setValueAtTime(0.28 * power, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
    sub.connect(sg); sg.connect(master);
    sub.start(now); sub.stop(now + 0.32);

    const ring = ctx.createOscillator();
    const rg = ctx.createGain();
    ring.type = 'triangle';
    ring.frequency.setValueAtTime(1180, now);
    ring.frequency.exponentialRampToValueAtTime(680, now + 0.22);
    rg.gain.setValueAtTime(0.11 * power, now);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    ring.connect(rg); rg.connect(master);
    ring.start(now); ring.stop(now + 0.26);
  }

  function playForceBoom() {
    if (!ctx) return;
    const now = ctx.currentTime;
    // Dual-layer sub-bass drop + resonant shockwave sweep
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(155, now);
    osc.frequency.exponentialRampToValueAtTime(26, now + 1.15);
    g.gain.setValueAtTime(0.58, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    osc.connect(g); g.connect(master);
    osc.start(now); osc.stop(now + 1.28);

    const harmonic = ctx.createOscillator();
    const hg = ctx.createGain();
    harmonic.type = 'triangle';
    harmonic.frequency.setValueAtTime(78, now);
    harmonic.frequency.exponentialRampToValueAtTime(22, now + 0.90);
    hg.gain.setValueAtTime(0.24, now);
    hg.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    harmonic.connect(hg); hg.connect(master);
    harmonic.start(now); harmonic.stop(now + 0.98);

    playNoiseBurst(0.75, 980, 0.75, 0.38, 140);
  }

  function playGlassBurst() {
    if (!ctx) return;
    playNoiseBurst(0.14, 5800 + Math.random() * 2400, 4.5, 0.14, 3400);
  }

  function playBrassHit(freq = 73.42, vol = 0.18, dur = 0.28) {
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, now);
    f.type = 'lowpass';
    f.frequency.setValueAtTime(1200, now);
    f.frequency.exponentialRampToValueAtTime(220, now + dur);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(f); f.connect(g); g.connect(master);
    osc.start(now); osc.stop(now + dur + 0.02);
  }

  return {
    unlock() {
      if (!ensureInit()) return false;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return true;
    },
    setMuted(nextMuted) {
      muted = Boolean(nextMuted);
      if (muted) {
        stopActiveVoice();
      } else {
        if (!ensureInit()) return true;
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      }
      if (ctx && master) {
        master.gain.setTargetAtTime(muted ? 0.0 : 0.44, ctx.currentTime, 0.06);
      }
      return muted;
    },
    isMuted: () => muted,
    isUnlocked: () => unlocked,
    tick(t, paused, state) {
      if (paused) {
        stopActiveVoice();
        return;
      }
      if (!ctx || muted || ctx.state !== 'running') return;
      if (t < lastT - 0.5 || t > lastT + 1.0) {
        fired.clear();
        lastBeatPulse = -1;
        lastLockCrack = -1;
        stopActiveVoice();
      }
      lastT = t;

      // Dynamic hum scaled by active blades
      const bladeAmt = Math.min(1, (state.kaelen.bladeIgnited + state.vexis.bladeAIgnited + state.vexis.bladeBIgnited) * 0.48);
      humGain.gain.setTargetAtTime(bladeAmt * 0.16, ctx.currentTime, 0.08);
      humOscA.frequency.setTargetAtTime(88 + state.clash.intensity * 18, ctx.currentTime, 0.08);
      humOscB.frequency.setTargetAtTime(132 + state.clash.lightning * 28, ctx.currentTime, 0.08);

      // Score intensity envelope
      const inDuel = t >= 15.5 && t < 42.5;
      scoreFilter.frequency.setTargetAtTime(inDuel ? 620 + state.clash.intensity * 420 : (t >= 4.8 && t < 15.5 ? 420 : 240), ctx.currentTime, 0.14);

      // Rhythmic ostinato during combat (D minor epic pulse)
      if (inDuel) {
        const beatIdx = Math.floor(t * 2.8);
        if (beatIdx !== lastBeatPulse) {
          lastBeatPulse = beatIdx;
          const notes = [73.42, 73.42, 87.31, 65.41, 73.42, 73.42, 98.0, 82.41];
          playBrassHit(notes[beatIdx % notes.length], 0.14, 0.24);
        }
      }

      // Stylized character voice cues (triggered once per window)
      for (const cue of VOICE_CUES) {
        if (t >= cue.t && t < cue.t + 0.8 && !fired.has(cue.id)) {
          if (voiceBuffers.has(cue.id)) {
            fired.add(cue.id);
            playVoice(cue);
          }
        }
      }

      // One-shot cinematic cues
      const once = (id, cond, fn) => {
        if (cond && !fired.has(id)) { fired.add(id); fn(); }
      };
      once('ignV1', t >= 8.75 && t < 9.3,  () => playIgnition(0.86));
      once('ignV2', t >= 9.55 && t < 10.1, () => playIgnition(0.94));
      once('ignK',  t >= 11.55 && t < 12.1,() => playIgnition(1.18));
      once('cl1',   t >= 16.0 && t < 16.6, () => playClash(1.0));
      once('cl2',   t >= 18.8 && t < 19.4, () => playClash(0.9));
      once('force', t >= 33.85 && t < 34.4,() => playForceBoom());
      once('gl1',   t >= 34.5 && t < 35.0, () => playGlassBurst());
      once('gl2',   t >= 35.2 && t < 35.7, () => playGlassBurst());
      once('gl3',   t >= 35.9 && t < 36.4, () => playGlassBurst());

      if (state.clash.lightning > 0.65) {
        const ck = Math.floor(t * 7.5);
        if (ck !== lastLockCrack) {
          lastLockCrack = ck;
          playNoiseBurst(0.08, 4200, 3.0, 0.08, 1200);
        }
      }
    },
  };
}
