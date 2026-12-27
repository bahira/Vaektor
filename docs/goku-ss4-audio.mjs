// Son Goku SSJ4 — Maxed-Out Japanese Voice & Cinema Web Audio SFX Engine.
// Zero external dependencies. Decodes studio-mastered neural Japanese voice MP3s (ja-JP-KeitaNeural)
// and looping Symphonic-Metal Boss OST with graceful SpeechSynthesis (ja-JP) and formant fallback.

const VOICE_URLS = {
  chargeBlue: './assets/kamehameha-charge-jp.mp3',
  chargeCrimson: './assets/juubai-charge-jp.mp3',
  blast: './assets/kamehameha-blast-jp.mp3',
  battleIntro: './assets/goku-battle-intro-jp.mp3',
  battleParry: './assets/goku-battle-parry-jp.mp3',
  battleOverdrive: './assets/goku-battle-overdrive-jp.mp3',
};
const OST_URL = './assets/ost-ssj4-boss-battle.mp3';

function makeSoftClipCurve(amount = 1.6, samples = 1024) {
  const curve = new Float32Array(samples);
  const norm = Math.tanh(amount);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * amount) / norm;
  }
  return curve;
}

function makeNoiseBuffer(ctx, durationSec = 2.0, pink = true) {
  const len = Math.floor(ctx.sampleRate * durationSec);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    if (!pink) {
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    } else {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.14;
        b6 = white * 0.115926;
      }
    }
  }
  return buf;
}

export function createGokuAudio() {
  let ctx = null;
  let masterGain = null;
  let analyser = null;
  let meterBins = null;
  let muted = false;
  let volume = 1.0;
  let musicEnabled = true;
  let musicVolume = 0.58;
  let duckUntil = 0;
  let unlocked = false;
  let busesReady = false;
  let loadPromise = null;
  let activeVoiceSource = null;

  const buffers = {
    chargeBlue: null,
    chargeCrimson: null,
    blast: null,
    battleIntro: null,
    battleParry: null,
    battleOverdrive: null,
    ost: null,
  };
  let noisePink = null;
  let noiseWhite = null;

  // Continuous SFX & OST music bus nodes
  let auraGain = null, auraLP = null, auraOsc1 = null, auraOsc2 = null, auraWindGain = null, auraWindBP = null;
  let chargeGain = null, chargeOsc1 = null, chargeOsc2 = null, chargeLfo = null, chargeLfoGain = null, chargeBP = null;
  let beamGain = null, beamLP = null, beamFormant = null, beamDroneGain = null, beamOsc1 = null, beamOsc2 = null;
  let trenchGain = null, trenchLP = null, trenchOsc = null;
  let musicSource = null, musicGain = null, musicFilter = null;

  // Timeline crossing guards (solo + boss battle)
  let chargeVoiceFired = false;
  let vacuumDipFired = false;
  let blastVoiceFired = false;
  let crack1Fired = false;
  let crack2Fired = false;
  let pillarFired = false;
  let archFired = false;
  let monolithFired = false;
  let battleIntroFired = false;
  let battleParry1Fired = false;
  let battleParry2Fired = false;
  let battleChargeFired = false;
  let battleBlastFired = false;
  let battleOverdriveFired = false;
  let lastSnapAt = 0;

  async function fetchAndDecode(url) {
    if (!ctx) return null;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      return await ctx.decodeAudioData(arr);
    } catch {
      return null;
    }
  }

  function startMusicIfReady() {
    if (!ctx || !buffers.ost || musicSource || !masterGain) return;
    if (!musicGain) {
      musicFilter = ctx.createBiquadFilter();
      musicFilter.type = 'lowpass';
      musicFilter.frequency.value = 18000;
      musicFilter.Q.value = 0.7;
      musicGain = ctx.createGain();
      musicGain.gain.value = (musicEnabled && !muted) ? musicVolume : 0;
      musicFilter.connect(musicGain);
      musicGain.connect(masterGain);
    }
    try {
      const src = ctx.createBufferSource();
      src.buffer = buffers.ost;
      src.loop = true;
      src.connect(musicFilter);
      src.start();
      musicSource = src;
    } catch { /* ignore */ }
  }

  function preloadBuffers() {
    if (!ctx || loadPromise) return loadPromise;
    loadPromise = Promise.all([
      fetchAndDecode(VOICE_URLS.chargeBlue).then((b) => { buffers.chargeBlue = b; }),
      fetchAndDecode(VOICE_URLS.chargeCrimson).then((b) => { buffers.chargeCrimson = b; }),
      fetchAndDecode(VOICE_URLS.blast).then((b) => { buffers.blast = b; }),
      fetchAndDecode(VOICE_URLS.battleIntro).then((b) => { buffers.battleIntro = b; }),
      fetchAndDecode(VOICE_URLS.battleParry).then((b) => { buffers.battleParry = b; }),
      fetchAndDecode(VOICE_URLS.battleOverdrive).then((b) => { buffers.battleOverdrive = b; }),
      fetchAndDecode(OST_URL).then((b) => { buffers.ost = b; startMusicIfReady(); }),
    ]);
    return loadPromise;
  }

  function ensureContext() {
    if (ctx) return ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    ctx = new AudioCtx({ latencyHint: 'interactive' });

    // Mastering chain: Master Gain -> Soft Clipper -> Broadcast Compressor -> Analyser -> Out
    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : volume;

    const clipper = ctx.createWaveShaper();
    clipper.curve = makeSoftClipCurve(1.45);
    clipper.oversample = '2x';

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.knee.value = 12;
    comp.ratio.value = 8;
    comp.attack.value = 0.003;
    comp.release.value = 0.18;

    analyser = ctx.createAnalyser();
    analyser.fftSize = 64;
    analyser.smoothingTimeConstant = 0.72;
    meterBins = new Uint8Array(analyser.frequencyBinCount);

    masterGain.connect(clipper);
    clipper.connect(comp);
    comp.connect(analyser);
    analyser.connect(ctx.destination);

    noisePink = makeNoiseBuffer(ctx, 2.5, true);
    noiseWhite = makeNoiseBuffer(ctx, 1.5, false);

    initContinuousBuses();
    preloadBuffers();
    if (!ensureContext._visBound) {
      ensureContext._visBound = true;
      document.addEventListener('visibilitychange', () => {
        if (!ctx) return;
        if (document.hidden) {
          if (ctx.state === 'running') ctx.suspend().catch(() => {});
        } else if (!muted && ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
      });
    }
    return ctx;
  }

  function initContinuousBuses() {
    if (!ctx || busesReady) return;
    busesReady = true;

    // 1. SSJ4 Primal Aura Bed (sub-bass hum + filtered wind howl)
    auraGain = ctx.createGain();
    auraGain.gain.value = 0;
    auraLP = ctx.createBiquadFilter();
    auraLP.type = 'lowpass';
    auraLP.frequency.value = 180;
    auraLP.Q.value = 3.2;

    auraOsc1 = ctx.createOscillator();
    auraOsc1.type = 'sawtooth';
    auraOsc1.frequency.value = 44;
    const o1g = ctx.createGain(); o1g.gain.value = 0.24;

    auraOsc2 = ctx.createOscillator();
    auraOsc2.type = 'triangle';
    auraOsc2.frequency.value = 66.5;
    const o2g = ctx.createGain(); o2g.gain.value = 0.30;

    auraOsc1.connect(o1g); o1g.connect(auraLP);
    auraOsc2.connect(o2g); o2g.connect(auraLP);
    auraLP.connect(auraGain);
    auraGain.connect(masterGain);

    const auraWindSrc = ctx.createBufferSource();
    auraWindSrc.buffer = noisePink;
    auraWindSrc.loop = true;
    auraWindBP = ctx.createBiquadFilter();
    auraWindBP.type = 'bandpass';
    auraWindBP.frequency.value = 420;
    auraWindBP.Q.value = 0.9;
    auraWindGain = ctx.createGain();
    auraWindGain.gain.value = 0;
    auraWindSrc.connect(auraWindBP);
    auraWindBP.connect(auraWindGain);
    auraWindGain.connect(masterGain);

    // 2. Ki Charge Turbine Riser
    chargeGain = ctx.createGain();
    chargeGain.gain.value = 0;
    chargeBP = ctx.createBiquadFilter();
    chargeBP.type = 'bandpass';
    chargeBP.frequency.value = 480;
    chargeBP.Q.value = 2.8;

    chargeOsc1 = ctx.createOscillator();
    chargeOsc1.type = 'sawtooth';
    chargeOsc1.frequency.value = 160;
    chargeOsc2 = ctx.createOscillator();
    chargeOsc2.type = 'triangle';
    chargeOsc2.frequency.value = 322;

    chargeLfo = ctx.createOscillator();
    chargeLfo.type = 'sine';
    chargeLfo.frequency.value = 7;
    chargeLfoGain = ctx.createGain();
    chargeLfoGain.gain.value = 26;
    chargeLfo.connect(chargeLfoGain);
    chargeLfoGain.connect(chargeOsc1.frequency);
    chargeLfoGain.connect(chargeOsc2.frequency);

    const cg1 = ctx.createGain(); cg1.gain.value = 0.16;
    const cg2 = ctx.createGain(); cg2.gain.value = 0.22;
    chargeOsc1.connect(cg1); cg1.connect(chargeBP);
    chargeOsc2.connect(cg2); cg2.connect(chargeBP);
    chargeBP.connect(chargeGain);
    chargeGain.connect(masterGain);

    // 3. Sustained Plasma Beam Roar (dual formant noise + harmonic beam drone)
    beamGain = ctx.createGain();
    beamGain.gain.value = 0;

    const beamNoiseSrc = ctx.createBufferSource();
    beamNoiseSrc.buffer = noisePink;
    beamNoiseSrc.loop = true;

    beamLP = ctx.createBiquadFilter();
    beamLP.type = 'lowpass';
    beamLP.frequency.value = 360;
    beamLP.Q.value = 1.6;

    beamFormant = ctx.createBiquadFilter();
    beamFormant.type = 'bandpass';
    beamFormant.frequency.value = 1480;
    beamFormant.Q.value = 2.2;

    const roarG = ctx.createGain(); roarG.gain.value = 0.85;
    const screamG = ctx.createGain(); screamG.gain.value = 0.42;

    beamNoiseSrc.connect(beamLP); beamLP.connect(roarG); roarG.connect(beamGain);
    beamNoiseSrc.connect(beamFormant); beamFormant.connect(screamG); screamG.connect(beamGain);

    beamDroneGain = ctx.createGain();
    beamDroneGain.gain.value = 0;
    beamOsc1 = ctx.createOscillator();
    beamOsc1.type = 'sawtooth';
    beamOsc1.frequency.value = 78;
    beamOsc2 = ctx.createOscillator();
    beamOsc2.type = 'sawtooth';
    beamOsc2.frequency.value = 117.6;
    const bdLP = ctx.createBiquadFilter();
    bdLP.type = 'lowpass';
    bdLP.frequency.value = 580;
    const b1g = ctx.createGain(); b1g.gain.value = 0.22;
    const b2g = ctx.createGain(); b2g.gain.value = 0.16;
    beamOsc1.connect(b1g); b1g.connect(bdLP);
    beamOsc2.connect(b2g); b2g.connect(bdLP);
    bdLP.connect(beamDroneGain);
    beamDroneGain.connect(masterGain);

    beamGain.connect(masterGain);

    // 4. Continuous Seismic Trench Grind Bus (34 Hz sub-osc + tearing rock noise)
    trenchGain = ctx.createGain();
    trenchGain.gain.value = 0;
    trenchLP = ctx.createBiquadFilter();
    trenchLP.type = 'lowpass';
    trenchLP.frequency.value = 140;
    trenchLP.Q.value = 2.4;

    trenchOsc = ctx.createOscillator();
    trenchOsc.type = 'sawtooth';
    trenchOsc.frequency.value = 34;
    const tOscG = ctx.createGain(); tOscG.gain.value = 0.28;

    const trenchNoise = ctx.createBufferSource();
    trenchNoise.buffer = noisePink;
    trenchNoise.loop = true;
    const tNoiseBP = ctx.createBiquadFilter();
    tNoiseBP.type = 'bandpass';
    tNoiseBP.frequency.value = 195;
    tNoiseBP.Q.value = 1.2;
    const tNoiseG = ctx.createGain(); tNoiseG.gain.value = 0.65;

    trenchOsc.connect(tOscG); tOscG.connect(trenchLP);
    trenchNoise.connect(tNoiseBP); tNoiseBP.connect(tNoiseG); tNoiseG.connect(trenchLP);
    trenchLP.connect(trenchGain);
    trenchGain.connect(masterGain);

    auraOsc1.start();
    auraOsc2.start();
    auraWindSrc.start();
    chargeOsc1.start();
    chargeOsc2.start();
    chargeLfo.start();
    beamNoiseSrc.start();
    beamOsc1.start();
    beamOsc2.start();
    trenchOsc.start();
    trenchNoise.start();
  }

  function stopActiveVoice() {
    if (activeVoiceSource) {
      try { activeVoiceSource.stop(); } catch { /* already stopped */ }
      activeVoiceSource = null;
    }
    if (typeof window.speechSynthesis !== 'undefined') {
      try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
    }
  }

  function speakFallbackJP(text, rate = 0.85, pitch = 0.72) {
    if (muted || typeof window.speechSynthesis === 'undefined') return false;
    try {
      const utt = new SpeechSynthesisUtterance(text);
      utt.lang = 'ja-JP';
      utt.rate = rate;
      utt.pitch = pitch;
      utt.volume = Math.min(1, volume);
      const voices = window.speechSynthesis.getVoices();
      const jp = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('ja'));
      if (jp) utt.voice = jp;
      window.speechSynthesis.speak(utt);
      return true;
    } catch {
      return false;
    }
  }

  function playFormantSyllable(f1, f2, f0, dur, gainVal, startDelay = 0) {
    if (!ctx || muted) return;
    const now = ctx.currentTime + startDelay;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(f0 * 0.92, now);
    osc.frequency.exponentialRampToValueAtTime(f0 * 1.08, now + dur * 0.85);

    const filt1 = ctx.createBiquadFilter();
    filt1.type = 'bandpass'; filt1.frequency.value = f1; filt1.Q.value = 5.0;
    const filt2 = ctx.createBiquadFilter();
    filt2.type = 'bandpass'; filt2.frequency.value = f2; filt2.Q.value = 6.5;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filt1); filt1.connect(g);
    osc.connect(filt2); filt2.connect(g);
    g.connect(masterGain);

    osc.start(now);
    osc.stop(now + dur + 0.04);
  }

  function playVoiceBuffer(buf, gainVal = 1.35, rate = 1.0) {
    if (!ctx || !buf || muted || ctx.state !== 'running') return false;
    stopActiveVoice();
    // Smoothly duck the OST while the Japanese voice line cuts through!
    duckUntil = ctx.currentTime + (buf.duration / rate) + 0.12;
    if (musicGain) {
      musicGain.gain.setTargetAtTime(musicEnabled && !muted ? musicVolume * 0.46 : 0, ctx.currentTime, 0.05);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gainVal;
    src.connect(g);
    g.connect(masterGain);
    src.onended = () => { if (activeVoiceSource === src) activeVoiceSource = null; };
    src.start();
    activeVoiceSource = src;
    return true;
  }

  function playVoiceKey(key, gainVal = 1.45, rate = 1.0) {
    if (muted || !ctx || ctx.state !== 'running') return false;
    return playVoiceBuffer(buffers[key], gainVal, rate);
  }

  function triggerMetalParry(intensity = 1.0) {
    if (!ctx || muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const amp = Math.max(0.3, Math.min(1.5, intensity));
    // Inharmonic titanium clang partials
    [720, 1485, 2240, 3410].forEach((freq, idx) => {
      const o = ctx.createOscillator();
      o.type = idx % 2 === 0 ? 'triangle' : 'square';
      o.frequency.setValueAtTime(freq, now);
      o.frequency.exponentialRampToValueAtTime(freq * 0.88, now + 0.38);
      const gn = ctx.createGain();
      gn.gain.setValueAtTime(0.001, now);
      gn.gain.linearRampToValueAtTime(0.22 * amp / (idx + 1), now + 0.004);
      gn.gain.exponentialRampToValueAtTime(0.0001, now + 0.34 - idx * 0.04);
      o.connect(gn); gn.connect(masterGain);
      o.start(now); o.stop(now + 0.42);
    });
    // Crisp white-noise spark transient
    const spark = ctx.createBufferSource();
    spark.buffer = noiseWhite;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 3200;
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.001, now);
    sg.gain.linearRampToValueAtTime(0.45 * amp, now + 0.003);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    spark.connect(hp); hp.connect(sg); sg.connect(masterGain);
    spark.start(now); spark.stop(now + 0.16);
  }

  function playChargeVoice(mode) {
    if (muted || !ctx || ctx.state !== 'running') return;
    const key = mode === 'crimson' ? 'chargeCrimson' : 'chargeBlue';
    if (playVoiceBuffer(buffers[key], 1.45, 1.0)) return;
    if (!speakFallbackJP(mode === 'crimson' ? '十倍…かめ…はめ…' : 'かー…めー…はー…めー…', 0.80, 0.72)) {
      // Pure Web Audio formant fallback: KA - ME - HA - ME
      playFormantSyllable(730, 1090, 145, 0.32, 0.38, 0.0);
      playFormantSyllable(530, 1840, 165, 0.30, 0.38, 0.58);
      playFormantSyllable(760, 1140, 188, 0.34, 0.42, 1.15);
      playFormantSyllable(540, 1900, 215, 0.38, 0.45, 1.72);
    }
  }

  function playBlastVoice() {
    if (muted || !ctx || ctx.state !== 'running') return;
    if (playVoiceBuffer(buffers.blast, 1.65, 1.0)) return;
    if (!speakFallbackJP('波ぁぁぁぁぁっ！！', 0.65, 0.82)) {
      playFormantSyllable(820, 1280, 245, 1.55, 0.52, 0.0);
    }
  }

  function triggerBlastImpact() {
    if (!ctx || muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // 1. Sub-bass 808 seismic shock drop
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(125, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 0.72);
    const subG = ctx.createGain();
    subG.gain.setValueAtTime(0.001, now);
    subG.gain.linearRampToValueAtTime(0.95, now + 0.015);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    sub.connect(subG); subG.connect(masterGain);
    sub.start(now); sub.stop(now + 1.0);

    // 2. Supersonic blast ignition crack (white noise + high-impact resonant filter)
    const crack = ctx.createBufferSource();
    crack.buffer = noiseWhite;
    const cFilt = ctx.createBiquadFilter();
    cFilt.type = 'bandpass';
    cFilt.frequency.setValueAtTime(2600, now);
    cFilt.frequency.exponentialRampToValueAtTime(240, now + 0.55);
    cFilt.Q.value = 0.8;
    const cG = ctx.createGain();
    cG.gain.setValueAtTime(0.001, now);
    cG.gain.linearRampToValueAtTime(0.88, now + 0.008);
    cG.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
    crack.connect(cFilt); cFilt.connect(cG); cG.connect(masterGain);
    crack.start(now); crack.stop(now + 0.9);

    // 3. Harmonic plasma lock chime
    const chime = ctx.createOscillator();
    chime.type = 'triangle';
    chime.frequency.setValueAtTime(620, now);
    chime.frequency.exponentialRampToValueAtTime(1240, now + 0.09);
    chime.frequency.exponentialRampToValueAtTime(310, now + 0.65);
    const chG = ctx.createGain();
    chG.gain.setValueAtTime(0.001, now);
    chG.gain.linearRampToValueAtTime(0.32, now + 0.02);
    chG.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
    chime.connect(chG); chG.connect(masterGain);
    chime.start(now); chime.stop(now + 0.7);
  }

  function triggerLightningSnap(strength = 0.7) {
    if (!ctx || muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (now - lastSnapAt < 0.085) return;
    lastSnapAt = now;

    const src = ctx.createBufferSource();
    src.buffer = noiseWhite;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2600 + Math.random() * 4400, now);
    bp.Q.value = 3.2;

    const g = ctx.createGain();
    const amp = 0.22 * Math.min(1.4, strength);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);
    // Double micro-crack
    g.gain.setValueAtTime(amp * 0.65, now + 0.052);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

    src.connect(bp); bp.connect(g); g.connect(masterGain);
    src.start(now); src.stop(now + 0.12);
  }

  function triggerVacuumDip() {
    if (!ctx || muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.22);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g); g.connect(masterGain);
    osc.start(now); osc.stop(now + 0.25);
  }

  function triggerGroundCrack(strength = 0.8) {
    if (!ctx || muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const amp = Math.min(1.2, strength);

    // Resonant low-mid stone fracture groan
    const src = ctx.createBufferSource();
    src.buffer = noisePink;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(160, now);
    bp.frequency.exponentialRampToValueAtTime(520, now + 0.08);
    bp.frequency.exponentialRampToValueAtTime(85, now + 0.42);
    bp.Q.value = 2.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.55 * amp, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    src.connect(bp); bp.connect(g); g.connect(masterGain);
    src.start(now); src.stop(now + 0.52);

    // Staggered gravel crackle pops
    for (let i = 0; i < 4; i++) {
      const dt = 0.04 + i * 0.065 + Math.random() * 0.03;
      const pSrc = ctx.createBufferSource();
      pSrc.buffer = noiseWhite;
      const pBP = ctx.createBiquadFilter();
      pBP.type = 'bandpass';
      pBP.frequency.value = 900 + Math.random() * 1400;
      pBP.Q.value = 2.2;
      const pG = ctx.createGain();
      pG.gain.setValueAtTime(0.0001, now + dt);
      pG.gain.linearRampToValueAtTime(0.18 * amp, now + dt + 0.004);
      pG.gain.exponentialRampToValueAtTime(0.0001, now + dt + 0.06);
      pSrc.connect(pBP); pBP.connect(pG); pG.connect(masterGain);
      pSrc.start(now + dt); pSrc.stop(now + dt + 0.08);
    }
  }

  function triggerStructureShatter(strength = 1.0, pitchScale = 1.0) {
    if (!ctx || muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const amp = Math.min(1.3, strength);

    // Sub-bass masonry punch
    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(110 * pitchScale, now);
    sub.frequency.exponentialRampToValueAtTime(30, now + 0.38);
    const subG = ctx.createGain();
    subG.gain.setValueAtTime(0.001, now);
    subG.gain.linearRampToValueAtTime(0.65 * amp, now + 0.01);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    sub.connect(subG); subG.connect(masterGain);
    sub.start(now); sub.stop(now + 0.46);

    // Sharp stone shear transient
    const crack = ctx.createBufferSource();
    crack.buffer = noiseWhite;
    const cLP = ctx.createBiquadFilter();
    cLP.type = 'bandpass';
    cLP.frequency.setValueAtTime(1850 * pitchScale, now);
    cLP.frequency.exponentialRampToValueAtTime(220, now + 0.42);
    cLP.Q.value = 1.1;
    const cG = ctx.createGain();
    cG.gain.setValueAtTime(0.001, now);
    cG.gain.linearRampToValueAtTime(0.62 * amp, now + 0.005);
    cG.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    crack.connect(cLP); cLP.connect(cG); cG.connect(masterGain);
    crack.start(now); crack.stop(now + 0.50);

    // 5 staggered rock-debris tumble clacks
    for (let i = 0; i < 5; i++) {
      const dt = 0.09 + i * 0.09 + Math.random() * 0.06;
      const dSrc = ctx.createBufferSource();
      dSrc.buffer = noisePink;
      const dBP = ctx.createBiquadFilter();
      dBP.type = 'bandpass';
      dBP.frequency.value = (420 + Math.random() * 780) * pitchScale;
      dBP.Q.value = 3.0;
      const dG = ctx.createGain();
      dG.gain.setValueAtTime(0.0001, now + dt);
      dG.gain.linearRampToValueAtTime(0.24 * amp * (1 - i * 0.12), now + dt + 0.005);
      dG.gain.exponentialRampToValueAtTime(0.0001, now + dt + 0.09);
      dSrc.connect(dBP); dBP.connect(dG); dG.connect(masterGain);
      dSrc.start(now + dt); dSrc.stop(now + dt + 0.11);
    }
  }

  function triggerMonolithDetonation(strength = 1.25) {
    if (!ctx || muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const amp = Math.min(1.4, strength);

    // Massive seismic sub-drop (96 Hz -> 22 Hz over 1.4s)
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(96, now);
    sub.frequency.exponentialRampToValueAtTime(22, now + 1.38);
    const subG = ctx.createGain();
    subG.gain.setValueAtTime(0.001, now);
    subG.gain.linearRampToValueAtTime(0.95 * amp, now + 0.02);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 1.55);
    sub.connect(subG); subG.connect(masterGain);
    sub.start(now); sub.stop(now + 1.6);

    // Wide explosion roar
    const boom = ctx.createBufferSource();
    boom.buffer = noisePink;
    const bLP = ctx.createBiquadFilter();
    bLP.type = 'lowpass';
    bLP.frequency.setValueAtTime(3200, now);
    bLP.frequency.exponentialRampToValueAtTime(140, now + 1.45);
    bLP.Q.value = 1.0;
    const bG = ctx.createGain();
    bG.gain.setValueAtTime(0.001, now);
    bG.gain.linearRampToValueAtTime(0.88 * amp, now + 0.015);
    bG.gain.exponentialRampToValueAtTime(0.001, now + 1.65);
    boom.connect(bLP); bLP.connect(bG); bG.connect(masterGain);
    boom.start(now); boom.stop(now + 1.7);

    // Crumbling rockfall tail
    for (let i = 0; i < 6; i++) {
      const dt = 0.25 + i * 0.16 + Math.random() * 0.09;
      const rSrc = ctx.createBufferSource();
      rSrc.buffer = noisePink;
      const rBP = ctx.createBiquadFilter();
      rBP.type = 'bandpass';
      rBP.frequency.value = 260 + Math.random() * 680;
      rBP.Q.value = 2.0;
      const rG = ctx.createGain();
      rG.gain.setValueAtTime(0.0001, now + dt);
      rG.gain.linearRampToValueAtTime(0.26 * amp * (1 - i * 0.11), now + dt + 0.008);
      rG.gain.exponentialRampToValueAtTime(0.0001, now + dt + 0.15);
      rSrc.connect(rBP); rBP.connect(rG); rG.connect(masterGain);
      rSrc.start(now + dt); rSrc.stop(now + dt + 0.18);
    }
  }

  function resetDestructionFlags() {
    crack1Fired = false;
    crack2Fired = false;
    pillarFired = false;
    archFired = false;
    monolithFired = false;
  }

  function syncTimeline(u, prevU, mode, charge, thrust, fire, recoil, energy, destrPower = 1.25) {
    if (!ctx || !busesReady) return;
    const now = ctx.currentTime;
    const running = ctx.state === 'running' && !muted;

    if (u < prevU - 1.0) {
      chargeVoiceFired = false;
      vacuumDipFired = false;
      blastVoiceFired = false;
      resetDestructionFlags();
    }

    if (running) {
      if (!chargeVoiceFired && prevU < 0.22 && u >= 0.22) {
        chargeVoiceFired = true;
        playChargeVoice(mode);
      }
      if (!crack1Fired && prevU < 1.35 && u >= 1.35) {
        crack1Fired = true;
        triggerGroundCrack(0.62 * Math.min(1.4, destrPower));
      }
      if (!crack2Fired && prevU < 2.45 && u >= 2.45) {
        crack2Fired = true;
        triggerGroundCrack(0.88 * Math.min(1.4, destrPower));
      }
      if (!vacuumDipFired && prevU < 3.08 && u >= 3.08) {
        vacuumDipFired = true;
        triggerVacuumDip();
      }
      if (!blastVoiceFired && prevU < 3.30 && u >= 3.30) {
        blastVoiceFired = true;
        playBlastVoice();
        triggerBlastImpact();
      }
      if (!pillarFired && prevU < 3.46 && u >= 3.46) {
        pillarFired = true;
        triggerStructureShatter(0.75 * Math.min(1.3, destrPower * 0.8), 1.1);
      }
      if (!archFired && prevU < 3.55 && u >= 3.55) {
        archFired = true;
        triggerStructureShatter(1.0 * Math.min(1.3, destrPower * 0.85), 0.92);
      }
      if (!monolithFired && prevU < 3.74 && u >= 3.74) {
        monolithFired = true;
        triggerMonolithDetonation(1.25 * Math.min(1.3, destrPower * 0.85));
      }
    }

    const eScale = Math.min(1.5, Math.max(0.4, energy));
    const isDip = u > 3.08 && u < 3.30;
    const dipMul = isDip ? 0.22 : 1.0;

    // Continuous SSJ4 Aura Hum + Wind
    const auraLvl = (0.14 + charge * 0.26 + fire * 0.22) * eScale * dipMul;
    auraGain.gain.setTargetAtTime(running ? auraLvl : 0, now, 0.06);
    auraLP.frequency.setTargetAtTime(160 + charge * 260 + fire * 340, now, 0.08);
    auraWindGain.gain.setTargetAtTime(running ? (0.06 + charge * 0.18 + fire * 0.28) * eScale * dipMul : 0, now, 0.08);
    auraWindBP.frequency.setTargetAtTime(360 + charge * 480 + fire * 620, now, 0.08);

    // Rising Ki Charge Riser
    const riserLvl = Math.max(0, charge * (1 - fire * 0.92)) * 0.34 * eScale * dipMul;
    chargeGain.gain.setTargetAtTime(running ? riserLvl : 0, now, 0.05);
    chargeOsc1.frequency.setTargetAtTime(145 + charge * 360 + thrust * 240, now, 0.06);
    chargeOsc2.frequency.setTargetAtTime(290 + charge * 740 + thrust * 460, now, 0.06);
    chargeBP.frequency.setTargetAtTime(420 + charge * 1800, now, 0.06);
    chargeLfo.frequency.setTargetAtTime(6 + charge * 20, now, 0.08);

    // Sustained Kamehameha Beam Roar
    const beamLvl = fire * 0.85 * eScale;
    beamGain.gain.setTargetAtTime(running ? beamLvl : 0, now, 0.04);
    beamLP.frequency.setTargetAtTime(240 + fire * 240 + recoil * 180, now, 0.05);
    beamFormant.frequency.setTargetAtTime((mode === 'crimson' ? 1180 : 1520) + fire * 980, now, 0.05);
    beamDroneGain.gain.setTargetAtTime(running ? fire * 0.42 * eScale : 0, now, 0.05);
    beamOsc1.frequency.setTargetAtTime((mode === 'crimson' ? 68 : 82) + recoil * 14, now, 0.04);
    beamOsc2.frequency.setTargetAtTime((mode === 'crimson' ? 102 : 123) + recoil * 22, now, 0.04);

    // Continuous Seismic Trench Grind Bus
    if (trenchGain && trenchLP && trenchOsc) {
      const tLvl = fire * Math.min(1, energy) * Math.min(1.4, destrPower) * 0.48;
      trenchGain.gain.setTargetAtTime(running ? tLvl : 0, now, 0.06);
      trenchLP.frequency.setTargetAtTime(110 + fire * 180 + recoil * 90, now, 0.06);
      trenchOsc.frequency.setTargetAtTime(32 + fire * 10 + recoil * 6, now, 0.05);
    }

    // Symphonic-Metal OST Bus (smooth duck recovery + vacuum dip filter sweep)
    if (musicGain && musicFilter) {
      const ducked = now < duckUntil ? 0.46 : 1.0;
      const targetGain = (running && musicEnabled) ? musicVolume * ducked * (isDip ? 0.52 : 1.0) : 0;
      musicGain.gain.setTargetAtTime(targetGain, now, 0.08);
      musicFilter.frequency.setTargetAtTime(isDip ? 900 : (fire > 0.2 ? 19000 : 12000), now, 0.09);
    }
  }

  function resetBattleFlags() {
    battleIntroFired = false;
    battleParry1Fired = false;
    battleParry2Fired = false;
    battleChargeFired = false;
    battleBlastFired = false;
    battleOverdriveFired = false;
  }

  function syncBattleTimeline(t, prevT, { chargeW = 0, clashW = 0, shatterW = 0, beamW = 0, parryMax = 0 } = {}) {
    if (!ctx || !busesReady) return;
    const now = ctx.currentTime;
    const running = ctx.state === 'running' && !muted;

    if (t < prevT - 1.0) resetBattleFlags();

    if (running) {
      if (!battleIntroFired && prevT < 0.20 && t >= 0.20) {
        battleIntroFired = true;
        playVoiceKey('battleIntro', 1.58, 1.0);
      }
      if (!battleParry1Fired && prevT < 4.35 && t >= 4.35) {
        battleParry1Fired = true;
        triggerMetalParry(1.15);
        playVoiceKey('battleParry', 1.65, 1.0);
      }
      if (!battleParry2Fired && prevT < 5.05 && t >= 5.05) {
        battleParry2Fired = true;
        triggerMetalParry(1.25);
      }
      if (!battleChargeFired && prevT < 5.15 && t >= 5.15) {
        battleChargeFired = true;
        playVoiceKey('chargeCrimson', 1.68, 1.0);
      }
      if (!battleBlastFired && prevT < 7.05 && t >= 7.05) {
        battleBlastFired = true;
        playVoiceKey('blast', 1.85, 1.0);
        triggerBlastImpact();
      }
      if (!battleOverdriveFired && prevT < 12.40 && t >= 12.40) {
        battleOverdriveFired = true;
        playVoiceKey('battleOverdrive', 1.80, 1.0);
        triggerMonolithDetonation(1.25);
      }
    }

    // Continuous battle energy beds
    const auraLvl = (0.12 + chargeW * 0.22 + beamW * 0.26 + shatterW * 0.16);
    auraGain.gain.setTargetAtTime(running ? auraLvl : 0, now, 0.06);
    auraLP.frequency.setTargetAtTime(170 + beamW * 380, now, 0.08);
    auraWindGain.gain.setTargetAtTime(running ? (0.05 + beamW * 0.24 + shatterW * 0.18) : 0, now, 0.08);

    const riserLvl = chargeW * (1 - beamW * 0.9) * 0.34;
    chargeGain.gain.setTargetAtTime(running ? riserLvl : 0, now, 0.05);
    chargeOsc1.frequency.setTargetAtTime(160 + chargeW * 380, now, 0.05);
    chargeOsc2.frequency.setTargetAtTime(320 + chargeW * 740, now, 0.05);

    const beamLvl = beamW * 0.72;
    beamGain.gain.setTargetAtTime(running ? beamLvl : 0, now, 0.05);
    beamLP.frequency.setTargetAtTime(260 + beamW * 320 + parryMax * 200, now, 0.05);
    beamFormant.frequency.setTargetAtTime(1240 + clashW * 520 + shatterW * 420, now, 0.05);
    beamDroneGain.gain.setTargetAtTime(running ? beamW * 0.34 : 0, now, 0.06);

    if (trenchGain && trenchLP && trenchOsc) {
      trenchGain.gain.setTargetAtTime(running ? (clashW * 0.32 + shatterW * 0.45) : 0, now, 0.06);
    }

    // OST bus dynamic ducking + opening brightness with combat intensity
    if (musicGain && musicFilter) {
      const ducked = now < duckUntil ? 0.46 : 1.0;
      const targetGain = (running && musicEnabled) ? musicVolume * ducked : 0;
      musicGain.gain.setTargetAtTime(targetGain, now, 0.08);
      musicFilter.frequency.setTargetAtTime(beamW > 0.15 || shatterW > 0.1 ? 20000 : 14500, now, 0.10);
    }
  }

  async function unlock() {
    ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      try { await ctx.resume(); } catch { /* ignore */ }
    }
    await preloadBuffers();
    startMusicIfReady();
    unlocked = ctx.state === 'running';
    return unlocked;
  }

  function triggerManualSequence(mode) {
    chargeVoiceFired = false;
    vacuumDipFired = false;
    blastVoiceFired = false;
    resetDestructionFlags();
    if (ctx && ctx.state === 'running' && !muted) {
      chargeVoiceFired = true;
      playChargeVoice(mode);
    }
  }

  function triggerImmediateBlast() {
    chargeVoiceFired = true;
    vacuumDipFired = true;
    blastVoiceFired = true;
    if (ctx && ctx.state === 'running' && !muted) {
      playBlastVoice();
      triggerBlastImpact();
    }
  }

  function setMuted(val) {
    muted = Boolean(val);
    if (muted) stopActiveVoice();
    if (ctx && masterGain) {
      masterGain.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.03);
    }
    if (ctx && musicGain) {
      musicGain.gain.setTargetAtTime((muted || !musicEnabled) ? 0 : musicVolume, ctx.currentTime, 0.05);
    }
  }

  function setMusicEnabled(val) {
    musicEnabled = Boolean(val);
    if (ctx && musicGain) {
      musicGain.gain.setTargetAtTime((musicEnabled && !muted) ? musicVolume : 0, ctx.currentTime, 0.06);
    }
    if (musicEnabled) startMusicIfReady();
  }

  function setMusicVolume(v) {
    musicVolume = Math.max(0, Math.min(1, Number(v) || 0));
    if (ctx && musicGain && musicEnabled && !muted) {
      musicGain.gain.setTargetAtTime(musicVolume, ctx.currentTime, 0.05);
    }
  }

  function setVolume(v) {
    volume = Math.max(0, Math.min(1, Number(v) || 0));
    if (ctx && masterGain && !muted) {
      masterGain.gain.setTargetAtTime(volume, ctx.currentTime, 0.03);
    }
  }

  function getMeterLevel() {
    if (!analyser || !meterBins || muted || !ctx || ctx.state !== 'running') return 0;
    analyser.getByteFrequencyData(meterBins);
    let sum = 0;
    for (let i = 0; i < meterBins.length; i++) sum += meterBins[i];
    return Math.min(1, (sum / (meterBins.length * 255)) * 2.2);
  }

  function getStatus() {
    return {
      unlocked: Boolean(ctx && ctx.state === 'running'),
      muted,
      volume,
      musicEnabled,
      musicVolume,
      ostLoaded: Boolean(buffers.ost),
      voiceLoaded: Boolean(buffers.blast && (buffers.chargeCrimson || buffers.chargeBlue)),
      battleVoicesLoaded: Boolean(buffers.battleIntro && buffers.battleParry && buffers.battleOverdrive),
      state: ctx ? ctx.state : 'uninitialized',
    };
  }

  const resetAll = () => {
    chargeVoiceFired = false;
    vacuumDipFired = false;
    blastVoiceFired = false;
    resetDestructionFlags();
    resetBattleFlags();
  };

  function playBattlePhaseCatchup(t) {
    if (!ctx || !busesReady || muted || ctx.state !== 'running') return false;
    resetBattleFlags();
    if (t >= 12.40) {
      battleIntroFired = battleParry1Fired = battleParry2Fired = battleChargeFired = battleBlastFired = battleOverdriveFired = true;
      return playVoiceKey('battleOverdrive', 1.80, 1.0);
    }
    if (t >= 7.05) {
      battleIntroFired = battleParry1Fired = battleParry2Fired = battleChargeFired = battleBlastFired = true;
      return playVoiceKey('blast', 1.85, 1.0);
    }
    if (t >= 5.15) {
      battleIntroFired = battleParry1Fired = battleParry2Fired = battleChargeFired = true;
      return playVoiceKey('chargeCrimson', 1.68, 1.0);
    }
    if (t >= 4.20) {
      battleIntroFired = battleParry1Fired = true;
      return playVoiceKey('battleParry', 1.65, 1.0);
    }
    battleIntroFired = true;
    return playVoiceKey('battleIntro', 1.58, 1.0);
  }

  return {
    unlock,
    syncTimeline,
    syncBattleTimeline,
    playBattlePhaseCatchup,
    triggerManualSequence,
    triggerImmediateBlast,
    triggerLightningSnap,
    triggerGroundCrack,
    triggerStructureShatter,
    triggerMonolithDetonation,
    triggerMetalParry,
    setMuted,
    setMusicEnabled,
    setMusicVolume,
    setVolume,
    getMeterLevel,
    getStatus,
    resetFlags: resetAll,
    resetTimeline: resetAll,
  };
}
