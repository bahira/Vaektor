// Zero-dependency procedural Web Audio cinema score, SFX & stylized character voice lines for THE HOUSE ALWAYS WINS (Director's Cut v4, 78.0s).
// Strictly user-gesture gated; never throws in headless or audio-less environments.

const VOICE_CUES = [
  { id: 'v01', t: 0.5,  url: './assets/haw-vo/01-gorrak-blackout.mp3', pan:  0.15, gain: 0.92 },
  { id: 'v02', t: 5.8,  url: './assets/haw-vo/02-vexis-entry.mp3',     pan:  0.38, gain: 0.88 },
  { id: 'v03', t: 12.0, url: './assets/haw-vo/03-kaelen-core.mp3',     pan: -0.35, gain: 0.92 },
  { id: 'v08', t: 25.2, url: './assets/haw-vo/08-vexis-taunt.mp3',     pan:  0.38, gain: 0.90 },
  { id: 'v09', t: 32.5, url: './assets/haw-vo/09-kaelen-retort.mp3',   pan: -0.35, gain: 0.94 },
  { id: 'v04', t: 38.6, url: './assets/haw-vo/04-vexis-lock.mp3',      pan:  0.38, gain: 0.90 },
  { id: 'v05', t: 45.8, url: './assets/haw-vo/05-kaelen-enough.mp3',   pan: -0.35, gain: 0.98 },
  { id: 'v10', t: 54.5, url: './assets/haw-vo/10-gorrak-seal.mp3',     pan:  0.15, gain: 0.94 },
  { id: 'v11', t: 61.8, url: './assets/haw-vo/11-vexis-retreat.mp3',   pan:  0.38, gain: 0.90 },
  { id: 'v06', t: 67.2, url: './assets/haw-vo/06-gorrak-barcrash.mp3', pan:  0.15, gain: 0.94 },
  { id: 'v07', t: 72.0, url: './assets/haw-vo/07-kaelen-epilogue.mp3', pan: -0.35, gain: 0.92 },
  { id: 'v12', t: 75.2, url: './assets/haw-vo/12-gorrak-defeat.mp3',   pan:  0.15, gain: 0.92 },
];

// Orchestral combat progression: Dm - Bb - Gm - A7
const CHORD_PROG = [
  { root: 36.71, pad: [73.42, 87.31, 110.00, 146.83], ost: [73.42, 73.42, 87.31, 73.42, 110.00, 73.42, 87.31, 73.42] }, // Dm
  { root: 29.14, pad: [58.27, 73.42, 87.31, 116.54],  ost: [58.27, 58.27, 73.42, 58.27, 87.31, 58.27, 73.42, 58.27] },  // Bb
  { root: 24.50, pad: [49.00, 58.27, 73.42, 98.00],   ost: [49.00, 49.00, 58.27, 49.00, 73.42, 49.00, 98.00, 73.42] },  // Gm
  { root: 27.50, pad: [55.00, 69.30, 82.41, 98.00],   ost: [55.00, 55.00, 69.30, 82.41, 98.00, 82.41, 69.30, 55.00] },  // A7
];

export function createDuelAudio() {
  let ctx = null;
  let master = null;
  let scoreGain = null;
  let scoreFilter = null;
  let padGain = null;
  let padOscs = [];
  let droneRootOsc = null;
  let voiceBus = null;
  let rainGain = null;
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
  let lastChordIdx = -1;
  let lastLockCrack = -1;
  let lastWhoosh = -1;
  let lastAlarmPulse = -1;

  function connectPanned(node, pan, dest) {
    if (typeof ctx.createStereoPanner === 'function' && pan !== 0) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      node.connect(p);
      p.connect(dest);
    } else {
      node.connect(dest);
    }
  }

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
    src.connect(g);
    connectPanned(g, cue.pan, voiceBus);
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
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return false;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.0;
      master.connect(ctx.destination);

      voiceBus = ctx.createGain();
      voiceBus.gain.value = 1.0;
      voiceBus.connect(master);

      // Adaptive cinema drone & orchestral Dm-Bb-Gm-A7 pad bus
      scoreFilter = ctx.createBiquadFilter();
      scoreFilter.type = 'lowpass';
      scoreFilter.frequency.value = 260;
      scoreFilter.Q.value = 1.8;

      scoreGain = ctx.createGain();
      scoreGain.gain.value = 0.28;
      scoreFilter.connect(scoreGain);
      scoreGain.connect(master);

      droneRootOsc = ctx.createOscillator();
      droneRootOsc.type = 'sawtooth';
      droneRootOsc.frequency.value = 36.71;
      droneRootOsc.detune.value = -4;
      droneRootOsc.connect(scoreFilter);
      droneRootOsc.start();

      for (const [f, type, det] of [[55.0, 'sawtooth', 5], [73.42, 'triangle', 0]]) {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = f;
        osc.detune.value = det;
        osc.connect(scoreFilter);
        osc.start();
      }

      // Dedicated chord pad layer swells smoothly during combat (17.0..66.5s)
      const padFilter = ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.value = 540;
      padFilter.Q.value = 0.9;

      padGain = ctx.createGain();
      padGain.gain.value = 0.0;
      padFilter.connect(padGain);
      padGain.connect(scoreGain);

      const chord0 = CHORD_PROG[0].pad;
      padOscs = chord0.map((freq, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx < 2 ? 'sawtooth' : 'triangle';
        osc.frequency.value = freq;
        osc.detune.value = (idx % 2 === 0 ? -7 : 7);
        const og = ctx.createGain();
        og.gain.value = idx === 0 ? 0.26 : 0.16;
        osc.connect(og);
        og.connect(padFilter);
        osc.start();
        return osc;
      });

      // Continuous subtle filtered rain ambience bed
      const rainLen = Math.floor(ctx.sampleRate * 3.0);
      const rainBuf = ctx.createBuffer(1, rainLen, ctx.sampleRate);
      const rainData = rainBuf.getChannelData(0);
      let lp = 0;
      for (let i = 0; i < rainLen; i++) {
        const w = Math.random() * 2 - 1;
        lp = lp * 0.86 + w * 0.14;
        rainData[i] = lp * 1.6 + w * 0.12;
      }
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = rainBuf;
      rainSrc.loop = true;

      const rainHp = ctx.createBiquadFilter();
      rainHp.type = 'highpass';
      rainHp.frequency.value = 260;

      const rainLp = ctx.createBiquadFilter();
      rainLp.type = 'lowpass';
      rainLp.frequency.value = 1650;

      rainGain = ctx.createGain();
      rainGain.gain.value = 0.04;
      rainSrc.connect(rainHp);
      rainHp.connect(rainLp);
      rainLp.connect(rainGain);
      rainGain.connect(master);
      rainSrc.start();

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

  function playNoiseBurst(dur, freq, q, vol, endFreq = null, pan = 0) {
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
    src.connect(flt);
    flt.connect(g);
    connectPanned(g, pan, master);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  function playThunder() {
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 3.2;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      lp = lp * 0.96 + w * 0.04;
      data[i] = lp * 2.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(240, now);
    flt.frequency.exponentialRampToValueAtTime(68, now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.42, now + 0.14);
    g.gain.exponentialRampToValueAtTime(0.18, now + 0.75);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(master);
    src.start(now);
    src.stop(now + dur + 0.05);

    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(64, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 1.8);
    sg.gain.setValueAtTime(0.001, now);
    sg.gain.linearRampToValueAtTime(0.24, now + 0.12);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 1.9);
    sub.connect(sg);
    sg.connect(master);
    sub.start(now);
    sub.stop(now + 1.95);
  }

  function playWhoosh(pan = 0, pitch = 1.0) {
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 0.28;
    playNoiseBurst(dur, 420 * pitch, 2.1, 0.14, 150 * pitch, pan);
    const osc = ctx.createOscillator();
    const flt = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(104 * pitch, now);
    osc.frequency.linearRampToValueAtTime(168 * pitch, now + dur * 0.35);
    osc.frequency.exponentialRampToValueAtTime(76 * pitch, now + dur);
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(220 * pitch, now);
    flt.Q.value = 2.4;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.09, now + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(flt);
    flt.connect(g);
    connectPanned(g, pan, master);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function playAlarmPulse() {
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 0.36;
    const osc = ctx.createOscillator();
    const flt = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(490, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + dur);
    flt.type = 'lowpass';
    flt.frequency.value = 640;
    flt.Q.value = 1.8;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.055, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(flt);
    flt.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + dur + 0.02);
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
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.52);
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
    sub.connect(sg);
    sg.connect(master);
    sub.start(now);
    sub.stop(now + 0.32);

    const ring = ctx.createOscillator();
    const rg = ctx.createGain();
    ring.type = 'triangle';
    ring.frequency.setValueAtTime(1180, now);
    ring.frequency.exponentialRampToValueAtTime(680, now + 0.22);
    rg.gain.setValueAtTime(0.11 * power, now);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    ring.connect(rg);
    rg.connect(master);
    ring.start(now);
    ring.stop(now + 0.26);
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
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 1.28);

    const harmonic = ctx.createOscillator();
    const hg = ctx.createGain();
    harmonic.type = 'triangle';
    harmonic.frequency.setValueAtTime(78, now);
    harmonic.frequency.exponentialRampToValueAtTime(22, now + 0.90);
    hg.gain.setValueAtTime(0.24, now);
    hg.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    harmonic.connect(hg);
    hg.connect(master);
    harmonic.start(now);
    harmonic.stop(now + 0.98);

    playNoiseBurst(0.75, 980, 0.75, 0.38, 140);
  }

  function playGlassBurst() {
    if (!ctx) return;
    playNoiseBurst(0.14, 5800 + Math.random() * 2400, 4.5, 0.14, 3400, (Math.random() - 0.5) * 0.9);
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
    f.frequency.setValueAtTime(1250, now);
    f.frequency.exponentialRampToValueAtTime(220, now + dur);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(f);
    f.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + dur + 0.02);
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
        lastChordIdx = -1;
        lastLockCrack = -1;
        lastWhoosh = -1;
        lastAlarmPulse = -1;
        stopActiveVoice();
      }
      lastT = t;

      const kIgn = state?.kaelen?.bladeIgnited ?? 0;
      const vAIgn = state?.vexis?.bladeAIgnited ?? 0;
      const vBIgn = state?.vexis?.bladeBIgnited ?? 0;
      const clashInt = state?.clash?.intensity ?? 0;
      const clashLight = state?.clash?.lightning ?? 0;

      // Dynamic hum scaled by active blades
      const bladeAmt = Math.min(1, (kIgn + vAIgn + vBIgn) * 0.48);
      humGain.gain.setTargetAtTime(bladeAmt * 0.16, ctx.currentTime, 0.08);
      humOscA.frequency.setTargetAtTime(88 + clashInt * 18, ctx.currentTime, 0.08);
      humOscB.frequency.setTargetAtTime(132 + clashLight * 28, ctx.currentTime, 0.08);

      // Subtle continuous filtered rain ambience (lifts gently in opening & alley epilogue)
      const rainTarget = (t < 5.0 || t >= 66.5) ? 0.068 : 0.036;
      rainGain.gain.setTargetAtTime(rainTarget, ctx.currentTime, 0.4);

      // Score intensity envelope across 78.0s 13-beat arc
      const inDuel = t >= 17.0 && t < 66.5;
      const filterFreq = inDuel
        ? 640 + clashInt * 420
        : (t >= 5.0 && t < 17.0 ? 420 : (t >= 75.5 ? 200 : 260));
      scoreFilter.frequency.setTargetAtTime(filterFreq, ctx.currentTime, 0.14);

      // Orchestral Dm-Bb-Gm-A7 pad swell + brass ostinato during combat (17.0..66.5s)
      if (inDuel) {
        const chordIdx = Math.floor((t - 17.0) / 3.2) % CHORD_PROG.length;
        const chord = CHORD_PROG[chordIdx];
        if (chordIdx !== lastChordIdx) {
          lastChordIdx = chordIdx;
          droneRootOsc.frequency.setTargetAtTime(chord.root, ctx.currentTime, 0.18);
          for (let i = 0; i < padOscs.length; i++) {
            padOscs[i].frequency.setTargetAtTime(chord.pad[i], ctx.currentTime, 0.16);
          }
        }
        padGain.gain.setTargetAtTime(0.42 + clashInt * 0.18, ctx.currentTime, 0.25);

        const beatIdx = Math.floor((t - 17.0) * 2.8);
        if (beatIdx !== lastBeatPulse) {
          lastBeatPulse = beatIdx;
          const note = chord.ost[beatIdx % chord.ost.length];
          const strong = beatIdx % 4 === 0 ? 0.16 : 0.125;
          playBrassHit(note, strong, 0.24);
        }
      } else {
        if (lastChordIdx !== 0) {
          lastChordIdx = 0;
          droneRootOsc.frequency.setTargetAtTime(CHORD_PROG[0].root, ctx.currentTime, 0.35);
        }
        padGain.gain.setTargetAtTime(t >= 5.0 && t < 17.0 ? 0.14 : 0.0, ctx.currentTime, 0.35);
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
      once('thunder0', t >= 0.2 && t < 1.0,    () => playThunder());
      once('ignV1',    t >= 9.6 && t < 10.2,   () => playIgnition(0.86));
      once('ignV2',    t >= 10.4 && t < 11.0,  () => playIgnition(0.94));
      once('ignK',     t >= 12.7 && t < 13.3,  () => playIgnition(1.18));
      once('cl1',      t >= 17.6 && t < 18.2,  () => playClash(1.0));
      once('cl2',      t >= 20.4 && t < 21.0,  () => playClash(0.92));
      once('cl3',      t >= 25.0 && t < 25.6,  () => playClash(0.95));
      once('cl4',      t >= 32.0 && t < 32.6,  () => playClash(1.05));
      once('force',    t >= 45.85 && t < 46.45,() => playForceBoom());
      once('gl1',      t >= 46.5 && t < 47.0,  () => playGlassBurst());
      once('gl2',      t >= 47.15 && t < 47.65,() => playGlassBurst());
      once('gl3',      t >= 47.8 && t < 48.3,  () => playGlassBurst());
      once('gl4',      t >= 48.45 && t < 48.95,() => playGlassBurst());
      once('cl5',      t >= 55.2 && t < 55.8,  () => playClash(1.0));

      // Doppler blade swing whooshes during barrage, duel-of-fates, and vault-breach
      const inWhooshBeat = (t >= 23.5 && t < 30.5) || (t >= 30.5 && t < 37.5) || (t >= 53.5 && t < 60.0);
      if (inWhooshBeat) {
        const wIdx = Math.floor(t * 1.45);
        if (wIdx !== lastWhoosh) {
          lastWhoosh = wIdx;
          const pan = (wIdx % 2 === 0 ? -0.45 : 0.45);
          const pitch = 0.88 + (wIdx % 3) * 0.14;
          playWhoosh(pan, pitch);
        }
      }

      // Emergency muted pulse alarm during vault-breach (53.5..60.0)
      if (t >= 53.5 && t < 60.0) {
        const aIdx = Math.floor((t - 53.5) / 0.82);
        if (aIdx !== lastAlarmPulse) {
          lastAlarmPulse = aIdx;
          playAlarmPulse();
        }
      }

      // Crackling lock arcs
      if (clashLight > 0.65) {
        const ck = Math.floor(t * 7.5);
        if (ck !== lastLockCrack) {
          lastLockCrack = ck;
          playNoiseBurst(0.08, 4200, 3.0, 0.08, 1200);
        }
      }
    },
  };
}
