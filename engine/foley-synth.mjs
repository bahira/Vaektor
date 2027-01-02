// VÆKTOR Procedural Foley & Ambience Synthesizer — zero-dependency isomorphic ESM.
// Zero `node:` imports, zero `../release/` imports, zero external deps or CDN URLs.
// Browser + Node safe: guards AudioContext/webkitAudioContext and always catches resume().

function mulberry32(seed = 1337) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function freezePreset(obj) {
  return Object.freeze({ ...obj });
}

export const FOLEY_PRESETS = Object.freeze({
  'water-bed': freezePreset({
    kind: 'bed',
    baseFreq: 185,
    decayMs: 0,
    filterType: 'bandpass',
    cutoffHz: 420,
    q: 1.4,
    noiseMix: 0.92,
    reverbSend: 0.48,
    delaySend: 0.16,
    gain: 0.24,
    description: 'Continuous laminar water bed with warm resonant bandpass movement.',
  }),
  'wind-bed': freezePreset({
    kind: 'bed',
    baseFreq: 96,
    decayMs: 0,
    filterType: 'bandpass',
    cutoffHz: 310,
    q: 2.2,
    noiseMix: 0.98,
    reverbSend: 0.56,
    delaySend: 0.22,
    gain: 0.2,
    description: 'Slow sweeping pink-noise wind bed for open architectural exteriors.',
  }),
  'rain-bed': freezePreset({
    kind: 'bed',
    baseFreq: 320,
    decayMs: 0,
    filterType: 'highpass',
    cutoffHz: 1100,
    q: 0.75,
    noiseMix: 1.0,
    reverbSend: 0.42,
    delaySend: 0.14,
    gain: 0.18,
    description: 'High-shelf textured rainfall bed suited to glass and courtyard scenes.',
  }),
  'shortwave-bed': freezePreset({
    kind: 'bed',
    baseFreq: 1420,
    decayMs: 0,
    filterType: 'bandpass',
    cutoffHz: 1850,
    q: 6.5,
    noiseMix: 0.76,
    reverbSend: 0.34,
    delaySend: 0.44,
    gain: 0.15,
    description: 'Narrowband shortwave heterodyne static and distant carrier drift.',
  }),
  'switch-click': freezePreset({
    kind: 'transient',
    baseFreq: 1680,
    decayMs: 28,
    filterType: 'bandpass',
    cutoffHz: 2600,
    q: 3.1,
    noiseMix: 0.62,
    reverbSend: 0.08,
    delaySend: 0.0,
    gain: 0.52,
    description: 'Crisp tactile mechanical toggle click with short damped housing snap.',
  }),
  'ceramic-crack': freezePreset({
    kind: 'transient',
    baseFreq: 2150,
    decayMs: 115,
    filterType: 'bandpass',
    cutoffHz: 3400,
    q: 5.4,
    noiseMix: 0.78,
    reverbSend: 0.26,
    delaySend: 0.18,
    gain: 0.46,
    description: 'Brittle porcelain fracture burst for kintsugi and stoneware impacts.',
  }),
  'glass-ping': freezePreset({
    kind: 'modal',
    baseFreq: 1760,
    decayMs: 680,
    filterType: 'highpass',
    cutoffHz: 1200,
    q: 1.2,
    noiseMix: 0.08,
    reverbSend: 0.52,
    delaySend: 0.28,
    gain: 0.34,
    description: 'Clear harmonic glass ping with gentle hall tail.',
  }),
  'music-box-tine': freezePreset({
    kind: 'modal',
    baseFreq: 880,
    decayMs: 1250,
    filterType: 'lowpass',
    cutoffHz: 5200,
    q: 0.9,
    noiseMix: 0.05,
    reverbSend: 0.58,
    delaySend: 0.34,
    gain: 0.36,
    description: 'Plucked steel comb tine with bell-like overtone decay.',
  }),
  'chladni-drone': freezePreset({
    kind: 'bed',
    baseFreq: 146.83,
    decayMs: 0,
    filterType: 'lowpass',
    cutoffHz: 680,
    q: 3.4,
    noiseMix: 0.14,
    reverbSend: 0.68,
    delaySend: 0.38,
    gain: 0.22,
    description: 'Resonant brass-plate standing-wave harmonic drone.',
  }),
  'valve-crackle': freezePreset({
    kind: 'texture',
    baseFreq: 620,
    decayMs: 52,
    filterType: 'highpass',
    cutoffHz: 1650,
    q: 1.6,
    noiseMix: 0.94,
    reverbSend: 0.16,
    delaySend: 0.08,
    gain: 0.28,
    description: 'Warm vacuum-tube vinyl micro-crackle impulse.',
  }),
  'koi-splash': freezePreset({
    kind: 'impact',
    baseFreq: 340,
    decayMs: 360,
    filterType: 'bandpass',
    cutoffHz: 780,
    q: 1.9,
    noiseMix: 0.84,
    reverbSend: 0.5,
    delaySend: 0.22,
    gain: 0.42,
    description: 'Filtered droplet plop and spreading surface ripple splash.',
  }),
  'paper-brush': freezePreset({
    kind: 'texture',
    baseFreq: 980,
    decayMs: 240,
    filterType: 'bandpass',
    cutoffHz: 2150,
    q: 1.15,
    noiseMix: 0.96,
    reverbSend: 0.18,
    delaySend: 0.06,
    gain: 0.3,
    description: 'Dry sumi brush stroke dragging across cold-press washi fibers.',
  }),
});

/**
 * Deterministic noise generator ('white' | 'pink' | 'brown'), clamped to [-1, 1].
 */
export function generateNoiseSamples(kind = 'brown', length = 44100, seed = 1337) {
  const n = Math.max(0, Math.floor(Number(length) || 0));
  const out = new Float32Array(n);
  if (n === 0) return out;
  const rng = mulberry32(seed);
  const mode = kind === 'white' || kind === 'pink' || kind === 'brown' ? kind : 'brown';

  if (mode === 'white') {
    for (let i = 0; i < n; i++) {
      out[i] = clamp(rng() * 2 - 1, -1, 1);
    }
    return out;
  }

  if (mode === 'pink') {
    // Paul Kellet's refined 7-state pinking filter
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < n; i++) {
      const white = rng() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
      out[i] = Number.isFinite(sample) ? clamp(sample, -1, 1) : 0;
    }
    return out;
  }

  // Brown (random-walk leaky integrator)
  let last = 0;
  for (let i = 0; i < n; i++) {
    const white = rng() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    const sample = last * 3.5;
    out[i] = Number.isFinite(sample) ? clamp(sample, -1, 1) : 0;
  }
  return out;
}

/**
 * Generates a smooth, exponentially decaying stereo hall impulse response.
 */
export function generateHallImpulse(sampleRate = 48000, durationSec = 2.6, decay = 3.2, seed = 4242) {
  const sr = Number.isFinite(sampleRate) && sampleRate > 0 ? Math.floor(sampleRate) : 48000;
  const dur = Number.isFinite(durationSec) && durationSec > 0 ? clamp(durationSec, 0.05, 12.0) : 2.6;
  const dec = Number.isFinite(decay) && decay > 0 ? clamp(decay, 0.1, 20.0) : 3.2;
  const len = Math.max(1, Math.floor(sr * dur));

  const left = new Float32Array(len);
  const right = new Float32Array(len);
  const rngL = mulberry32(seed);
  const rngR = mulberry32((seed ^ 0x9e3779b9) >>> 0);

  let lpL = 0;
  let lpR = 0;
  const invLen = 1 / len;
  for (let i = 0; i < len; i++) {
    const t = i * invLen;
    // Gentle onset ramp avoids clicking on convolution start.
    const attack = t < 0.008 ? t / 0.008 : 1.0;
    const env = attack * Math.exp(-dec * t);
    // Slight high-frequency damping over decay tail.
    const damp = 0.25 + 0.6 * (1 - t);
    const nL = rngL() * 2 - 1;
    const nR = rngR() * 2 - 1;
    lpL = lpL + damp * (nL - lpL);
    lpR = lpR + damp * (nR - lpR);
    left[i] = lpL * env;
    right[i] = lpR * env;
  }

  // Discrete early reflections for spatial depth
  const taps = [
    [0.011, 0.42, 0.18],
    [0.019, 0.16, 0.38],
    [0.029, 0.31, 0.24],
    [0.043, 0.22, 0.30],
    [0.057, 0.24, 0.19],
  ];
  for (let k = 0; k < taps.length; k++) {
    const idx = Math.floor(taps[k][0] * sr);
    if (idx > 0 && idx < len) {
      left[idx] += taps[k][1];
      right[idx] += taps[k][2];
    }
  }

  let peak = 1e-6;
  for (let i = 0; i < len; i++) {
    const al = Math.abs(left[i]);
    const ar = Math.abs(right[i]);
    if (al > peak) peak = al;
    if (ar > peak) peak = ar;
  }
  const norm = peak > 0.85 ? 0.85 / peak : 1.0;
  for (let i = 0; i < len; i++) {
    const vl = left[i] * norm;
    const vr = right[i] * norm;
    left[i] = Number.isFinite(vl) ? clamp(vl, -1, 1) : 0;
    right[i] = Number.isFinite(vr) ? clamp(vr, -1, 1) : 0;
  }

  return { left, right, sampleRate: sr, durationSec: dur };
}

function makeTanhCurve(drive = 2.0, samples = 1024) {
  const curve = new Float32Array(samples);
  const norm = Math.tanh(drive) || 1;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = clamp(Math.tanh(drive * x) / norm, -1, 1);
  }
  return curve;
}

/**
 * Pure-data DSP graph specification + runnable Web Audio snippet.
 */
export function buildFoleyGraphSpec(presetId = 'switch-click') {
  const resolvedId = Object.prototype.hasOwnProperty.call(FOLEY_PRESETS, presetId)
    ? presetId
    : 'switch-click';
  const preset = FOLEY_PRESETS[resolvedId];
  const nodes = [
    'Source (Oscillator / Seeded NoiseBuffer)',
    `BiquadFilter (${preset.filterType} @ ${preset.cutoffHz}Hz, Q=${preset.q})`,
    'EnvelopeGain',
    'WaveShaper (2x oversampled tanh saturation)',
    'Convolver (3s stereo hall IR)',
    'StereoFeedbackDelay (L 190ms / R 270ms)',
    'DynamicsCompressor',
    'MasterGain',
    'Destination',
  ];
  const graph = {
    presetId: resolvedId,
    sampleRate: 48000,
    filter: {
      type: preset.filterType,
      frequency: preset.cutoffHz,
      Q: preset.q,
    },
    waveshaper: {
      curve: 'tanh',
      drive: 2.0,
      oversample: '2x',
    },
    convolver: {
      durationSec: 3.0,
      decay: 3.2,
      send: preset.reverbSend,
    },
    delay: {
      leftSec: 0.19,
      rightSec: 0.27,
      feedback: 0.34,
      send: preset.delaySend,
    },
    compressor: {
      threshold: -16,
      knee: 20,
      ratio: 4,
      attack: 0.004,
      release: 0.18,
    },
    edges: [
      ['source', 'filter'],
      ['filter', 'envelope'],
      ['envelope', 'waveshaper'],
      ['waveshaper', 'compressor'],
      ['envelope', 'convolver'],
      ['convolver', 'compressor'],
      ['envelope', 'stereoDelay'],
      ['stereoDelay', 'compressor'],
      ['compressor', 'masterGain'],
      ['masterGain', 'destination'],
    ],
  };

  const codeSnippet = `// VÆKTOR procedural foley rig (${resolvedId}) — zero-CDN Web Audio
const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
const ctx = AC ? new AC() : null;
if (ctx) {
  await ctx.resume().catch(() => {});
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 20; comp.ratio.value = 4;
  comp.attack.value = 0.004; comp.release.value = 0.18;

  const shaper = ctx.createWaveShaper();
  shaper.oversample = '2x';
  const curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) {
    const x = (i * 2) / 1023 - 1;
    curve[i] = Math.tanh(2.0 * x) / Math.tanh(2.0);
  }
  shaper.curve = curve;

  const convolver = ctx.createConvolver();
  const irLen = Math.floor(ctx.sampleRate * 3.0);
  const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    let s = (4242 ^ (ch * 0x9e3779b9)) >>> 0;
    for (let i = 0; i < irLen; i++) {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      const n = (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
      d[i] = n * Math.exp(-3.2 * (i / irLen)) * 0.4;
    }
  }
  convolver.buffer = ir;

  const dL = ctx.createDelay(1.0); const dR = ctx.createDelay(1.0);
  dL.delayTime.value = 0.19; dR.delayTime.value = 0.27;
  const fbL = ctx.createGain(); const fbR = ctx.createGain();
  fbL.gain.value = 0.34; fbR.gain.value = 0.34;
  dL.connect(fbL); fbL.connect(dR); dR.connect(fbR); fbR.connect(dL);
  const merge = ctx.createChannelMerger(2);
  dL.connect(merge, 0, 0); dR.connect(merge, 0, 1);

  const wetR = ctx.createGain(); wetR.gain.value = ${preset.reverbSend};
  const wetD = ctx.createGain(); wetD.gain.value = ${preset.delaySend};
  shaper.connect(comp);
  convolver.connect(wetR); wetR.connect(comp);
  merge.connect(wetD); wetD.connect(comp);
  comp.connect(ctx.destination);
}`;

  return { presetId: resolvedId, preset, nodes, graph, codeSnippet };
}

/**
 * Browser + Node safe procedural Web Audio foley synthesizer.
 */
export function createFoleySynth({ seed = 1337, maxVoices = 12, masterGain = 0.55 } = {}) {
  const AC = typeof globalThis !== 'undefined'
    ? (globalThis.AudioContext || globalThis.webkitAudioContext || null)
    : null;
  const capVoices = Math.max(1, Math.floor(Number(maxVoices) || 12));
  const baseMaster = clamp(Number.isFinite(masterGain) ? masterGain : 0.55, 0, 1);

  let ctx = null;
  let masterNode = null;
  let dryBus = null;
  let reverbBus = null;
  let delayL = null;
  let delayR = null;
  let delaySendBus = null;
  let noiseBuffers = null;
  let unlocked = false;
  let muted = false;
  let disposed = false;
  let voiceSeq = 0;

  const activeVoices = [];
  const beds = new Map();

  function ensureGraph() {
    if (!AC || disposed) return null;
    if (ctx) return ctx;
    try {
      ctx = new AC();
      masterNode = ctx.createGain();
      masterNode.gain.value = muted ? 0 : baseMaster;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 20;
      comp.ratio.value = 4;
      comp.attack.value = 0.004;
      comp.release.value = 0.18;

      const shaper = ctx.createWaveShaper();
      shaper.curve = makeTanhCurve(2.0, 1024);
      shaper.oversample = '2x';

      dryBus = ctx.createGain();
      dryBus.gain.value = 0.9;
      dryBus.connect(shaper);
      shaper.connect(comp);

      // Seeded stereo hall convolver (2.6s)
      const irData = generateHallImpulse(ctx.sampleRate || 48000, 2.6, 3.2, seed + 2905);
      const irBuf = ctx.createBuffer(2, irData.left.length, irData.sampleRate);
      irBuf.copyToChannel(irData.left, 0);
      irBuf.copyToChannel(irData.right, 1);
      const convolver = ctx.createConvolver();
      convolver.buffer = irBuf;
      reverbBus = ctx.createGain();
      reverbBus.gain.value = 0.65;
      reverbBus.connect(convolver);
      convolver.connect(comp);

      // Stereo cross-feedback delay
      delaySendBus = ctx.createGain();
      delaySendBus.gain.value = 0.55;
      delayL = ctx.createDelay(1.0);
      delayR = ctx.createDelay(1.0);
      delayL.delayTime.value = 0.19;
      delayR.delayTime.value = 0.27;
      const fbL = ctx.createGain();
      const fbR = ctx.createGain();
      fbL.gain.value = 0.34;
      fbR.gain.value = 0.34;
      const dampLP = ctx.createBiquadFilter();
      dampLP.type = 'lowpass';
      dampLP.frequency.value = 3200;
      const merger = ctx.createChannelMerger(2);

      delaySendBus.connect(delayL);
      delayL.connect(fbL);
      fbL.connect(dampLP);
      dampLP.connect(delayR);
      delayR.connect(fbR);
      fbR.connect(delayL);
      delayL.connect(merger, 0, 0);
      delayR.connect(merger, 0, 1);
      merger.connect(comp);

      comp.connect(masterNode);
      masterNode.connect(ctx.destination);

      // Pre-bake 2s looping noise buffers
      const nLen = Math.floor((ctx.sampleRate || 48000) * 2);
      noiseBuffers = {};
      for (const kind of ['white', 'pink', 'brown']) {
        const buf = ctx.createBuffer(1, nLen, ctx.sampleRate || 48000);
        buf.copyToChannel(generateNoiseSamples(kind, nLen, seed + kind.length * 97), 0);
        noiseBuffers[kind] = buf;
      }
      return ctx;
    } catch {
      ctx = null;
      return null;
    }
  }

  function pruneVoices() {
    if (!ctx) {
      activeVoices.length = 0;
      return;
    }
    const now = ctx.currentTime;
    for (let i = activeVoices.length - 1; i >= 0; i--) {
      if (activeVoices[i].endAt <= now) {
        try { activeVoices[i].cleanup(); } catch { /* noop */ }
        activeVoices.splice(i, 1);
      }
    }
  }

  function enforceVoiceCap() {
    pruneVoices();
    while (activeVoices.length >= capVoices) {
      const oldest = activeVoices.shift();
      if (oldest) {
        try { oldest.stop(); } catch { /* noop */ }
        try { oldest.cleanup(); } catch { /* noop */ }
      }
    }
  }

  function pickNoiseKind(presetId) {
    if (presetId === 'rain-bed' || presetId === 'valve-crackle') return 'white';
    if (presetId === 'water-bed' || presetId === 'koi-splash') return 'brown';
    return 'pink';
  }

  async function unlock() {
    if (disposed || !AC) return false;
    const ac = ensureGraph();
    if (!ac) return false;
    try {
      await ac.resume().catch(() => {});
      unlocked = ac.state === 'running' || ac.state === 'suspended' || true;
      return unlocked;
    } catch {
      return false;
    }
  }

  function trigger(presetId, opts = {}) {
    if (disposed || !AC) return false;
    const preset = FOLEY_PRESETS[presetId];
    if (!preset) return false;
    const ac = ensureGraph();
    if (!ac) return false;
    if (ac.state === 'suspended') {
      ac.resume().catch(() => {});
    }
    if (muted) return false;

    enforceVoiceCap();
    const now = ac.currentTime;
    const gainScale = clamp(Number.isFinite(opts.gain) ? opts.gain : 1.0, 0, 2.0);
    const pitchMul = clamp(Number.isFinite(opts.pitch) ? opts.pitch : 1.0, 0.2, 4.0);
    const baseFreq = clamp(Number.isFinite(opts.freq) ? opts.freq : preset.baseFreq * pitchMul, 24, 16000);
    const decaySec = clamp((Number.isFinite(opts.decayMs) ? opts.decayMs : (preset.decayMs || 280)) / 1000, 0.015, 6.0);
    const level = clamp(preset.gain * gainScale, 0, 1.2);

    const filter = ac.createBiquadFilter();
    filter.type = preset.filterType;
    filter.frequency.setValueAtTime(clamp(preset.cutoffHz * pitchMul, 40, 18000), now);
    filter.Q.setValueAtTime(clamp(preset.q, 0.1, 24), now);

    const env = ac.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(Math.max(0.0002, level), now + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, now + decaySec);

    const stopNodes = [];
    const disconnectNodes = [filter, env];

    const nMix = clamp(preset.noiseMix, 0, 1);
    if (nMix > 0.01 && noiseBuffers) {
      const src = ac.createBufferSource();
      src.buffer = noiseBuffers[pickNoiseKind(presetId)];
      src.loop = true;
      const ng = ac.createGain();
      ng.gain.value = nMix;
      src.connect(ng);
      ng.connect(filter);
      const offset = ((voiceSeq++ * 0.173) % 1.5);
      src.start(now, offset);
      src.stop(now + decaySec + 0.03);
      stopNodes.push(src);
      disconnectNodes.push(src, ng);
    }

    if (nMix < 0.99) {
      const osc = ac.createOscillator();
      osc.type = preset.kind === 'modal' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(baseFreq, now);
      if (presetId === 'koi-splash') {
        osc.frequency.exponentialRampToValueAtTime(Math.max(60, baseFreq * 0.42), now + decaySec * 0.65);
      } else if (presetId === 'switch-click') {
        osc.frequency.exponentialRampToValueAtTime(Math.max(120, baseFreq * 0.35), now + decaySec);
      }
      const og = ac.createGain();
      og.gain.value = 1 - nMix * 0.7;
      osc.connect(og);
      og.connect(filter);
      osc.start(now);
      osc.stop(now + decaySec + 0.03);
      stopNodes.push(osc);
      disconnectNodes.push(osc, og);
    }

    filter.connect(env);
    env.connect(dryBus);

    if (preset.reverbSend > 0.001) {
      const rs = ac.createGain();
      rs.gain.value = clamp(preset.reverbSend, 0, 1);
      env.connect(rs);
      rs.connect(reverbBus);
      disconnectNodes.push(rs);
    }
    if (preset.delaySend > 0.001) {
      const ds = ac.createGain();
      ds.gain.value = clamp(preset.delaySend, 0, 1);
      env.connect(ds);
      ds.connect(delaySendBus);
      disconnectNodes.push(ds);
    }

    const cleanup = () => {
      for (const node of disconnectNodes) {
        try { node.disconnect(); } catch { /* noop */ }
      }
    };
    const stop = () => {
      for (const s of stopNodes) {
        try { s.stop(); } catch { /* noop */ }
      }
    };
    activeVoices.push({ endAt: now + decaySec + 0.05, stop, cleanup });
    return true;
  }

  function setBed(presetId, level = 0) {
    if (disposed || !AC) return false;
    const preset = FOLEY_PRESETS[presetId];
    if (!preset) return false;
    const clamped = clamp(Number.isFinite(level) ? level : 0, 0, 1.5);
    const existing = beds.get(presetId);

    if (clamped <= 0.001) {
      if (!existing) return true;
      const now = ctx ? ctx.currentTime : 0;
      try {
        existing.gain.gain.cancelScheduledValues(now);
        existing.gain.gain.setTargetAtTime(0, now, 0.06);
        for (const s of existing.sources) {
          try { s.stop(now + 0.28); } catch { /* noop */ }
        }
        setTimeout(() => {
          for (const node of existing.nodes) {
            try { node.disconnect(); } catch { /* noop */ }
          }
        }, 340);
      } catch { /* noop */ }
      beds.delete(presetId);
      return true;
    }

    const ac = ensureGraph();
    if (!ac) return false;
    if (ac.state === 'suspended') {
      ac.resume().catch(() => {});
    }
    const now = ac.currentTime;
    const targetGain = clamp(preset.gain * clamped, 0, 1.0);

    if (existing) {
      existing.gain.gain.cancelScheduledValues(now);
      existing.gain.gain.setTargetAtTime(targetGain, now, 0.08);
      return true;
    }

    const filter = ac.createBiquadFilter();
    filter.type = preset.filterType;
    filter.frequency.value = preset.cutoffHz;
    filter.Q.value = preset.q;

    const gainNode = ac.createGain();
    gainNode.gain.setValueAtTime(0.0001, now);
    gainNode.gain.setTargetAtTime(targetGain, now, 0.14);

    const lfo = ac.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = presetId === 'wind-bed' ? 0.09 : 0.16;
    const lfoDepth = ac.createGain();
    lfoDepth.gain.value = preset.cutoffHz * 0.22;
    lfo.connect(lfoDepth);
    lfoDepth.connect(filter.frequency);
    lfo.start(now);

    const sources = [lfo];
    const nodes = [filter, gainNode, lfo, lfoDepth];

    if (preset.noiseMix > 0.01 && noiseBuffers) {
      const nsrc = ac.createBufferSource();
      nsrc.buffer = noiseBuffers[pickNoiseKind(presetId)];
      nsrc.loop = true;
      const ng = ac.createGain();
      ng.gain.value = preset.noiseMix;
      nsrc.connect(ng);
      ng.connect(filter);
      nsrc.start(now);
      sources.push(nsrc);
      nodes.push(nsrc, ng);
    }

    if (preset.noiseMix < 0.99) {
      const osc = ac.createOscillator();
      osc.type = presetId === 'chladni-drone' ? 'triangle' : 'sine';
      osc.frequency.value = preset.baseFreq;
      const og = ac.createGain();
      og.gain.value = Math.max(0.05, 1 - preset.noiseMix);
      osc.connect(og);
      og.connect(filter);
      osc.start(now);
      sources.push(osc);
      nodes.push(osc, og);
    }

    filter.connect(gainNode);
    gainNode.connect(dryBus);
    if (preset.reverbSend > 0.001) {
      const rs = ac.createGain();
      rs.gain.value = preset.reverbSend;
      gainNode.connect(rs);
      rs.connect(reverbBus);
      nodes.push(rs);
    }
    if (preset.delaySend > 0.001) {
      const ds = ac.createGain();
      ds.gain.value = preset.delaySend;
      gainNode.connect(ds);
      ds.connect(delaySendBus);
      nodes.push(ds);
    }

    beds.set(presetId, { gain: gainNode, sources, nodes });
    return true;
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    if (masterNode && ctx) {
      const now = ctx.currentTime;
      masterNode.gain.cancelScheduledValues(now);
      masterNode.gain.setTargetAtTime(muted ? 0 : baseMaster, now, 0.03);
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const v of activeVoices) {
      try { v.stop(); } catch { /* noop */ }
      try { v.cleanup(); } catch { /* noop */ }
    }
    activeVoices.length = 0;
    for (const bed of beds.values()) {
      for (const s of bed.sources) {
        try { s.stop(); } catch { /* noop */ }
      }
      for (const node of bed.nodes) {
        try { node.disconnect(); } catch { /* noop */ }
      }
    }
    beds.clear();
    if (ctx && typeof ctx.close === 'function') {
      try { ctx.close().catch(() => {}); } catch { /* noop */ }
    }
    ctx = null;
    masterNode = null;
    dryBus = null;
    reverbBus = null;
    delaySendBus = null;
    delayL = null;
    delayR = null;
    noiseBuffers = null;
    unlocked = false;
  }

  function getActiveVoices() {
    pruneVoices();
    return activeVoices.length + beds.size;
  }

  return {
    get isSupported() { return Boolean(AC) && !disposed; },
    get isUnlocked() { return unlocked && !disposed; },
    unlock,
    trigger,
    setBed,
    setMuted,
    dispose,
    getActiveVoices,
  };
}
