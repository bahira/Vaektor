import test from 'node:test';
import assert from 'node:assert/strict';
import {
  // color-lighting
  srgbToLinear,
  linearToSrgb,
  rgbToOklab,
  oklabToRgb,
  oklchToRgb,
  contrastRatioWCAG,
  auditPaletteContrast,
  acesFilmicTonemap,
  agxTonemap,
  AGX_TONEMAP_GLSL,
  kelvinToRGB,
  computeSunPosition,
  projectEnvToSH9,
  evalSH9Irradiance,
  bakeBRDFIntegrationLUT,
  computeRayleighMieSky,
  simulateColorBlindness,
  extractDominantPaletteKMeans,
  generateOklchRamp,
  computeExposureEV100,
  ev100ToExposure,
  evalSchlickFresnel,
  iorToF0,
  PHYS_IOR_TABLE,
  computeSSIM,
  computePSNR,
  generateBlueNoise2D,
  computeHistogramLuma,
  bakePrefilteredSpecularMip,
  generateHaltonSequence,
  generateSobol2D,
  packNormalOctahedral,
  unpackNormalOctahedral,
  PBR_MATERIAL_LIBRARY,
  // music-dsp
  MUSIC_SCALES,
  midiToFreq,
  noteToMidi,
  quantizeToScale,
  generateEuclideanRhythm,
  generateMarkovMelody,
  generateChordProgression,
  synthesizeKarplusStrong,
  synthesizeFMVoice,
  computeBinauralPan,
  encodeWavPCM16,
  applyBiquadFilterPCM,
  applySoftLimiterPCM,
  measureAudioLoudness,
  renderAdaptiveCuePCM,
  synthesizeModalBar,
  computeAcousticRayOcclusion,
  generateLFO,
  computeSpectrumDFT,
  applyStereoChorusPCM,
  synthesizeChiptuneFanfarePCM,
  createDynamicMusicDirector,
  synthesizeFormantVowel,
  applyBitcrushPCM,
  decodeWavHeader,
} from './index.mjs';

test('color-lighting: sRGB, OKLab, and OKLCH round-trips (< 1e-5)', () => {
  for (const c of [0, 0.003, 0.04, 0.25, 0.5, 0.85, 1]) {
    assert.ok(Math.abs(linearToSrgb(srgbToLinear(c)) - c) < 1e-12);
    assert.ok(Math.abs(srgbToLinear(linearToSrgb(c)) - c) < 1e-12);
  }
  const samples = [
    [0, 0, 0],
    [1, 1, 1],
    [0.8, 0.2, 0.1],
    [0.15, 0.65, 0.9],
    [0.5, 0.5, 0.5],
  ];
  for (const [r, g, b] of samples) {
    const lab = rgbToOklab(r, g, b);
    const rt = oklabToRgb(lab[0], lab[1], lab[2]);
    assert.ok(Math.abs(rt[0] - r) < 1e-5);
    assert.ok(Math.abs(rt[1] - g) < 1e-5);
    assert.ok(Math.abs(rt[2] - b) < 1e-5);
    const C = Math.hypot(lab[1], lab[2]);
    const hDeg = (Math.atan2(lab[2], lab[1]) * 180) / Math.PI;
    const lchRt = oklchToRgb(lab[0], C, hDeg);
    assert.ok(Math.abs(lchRt[0] - r) < 1e-5);
    assert.ok(Math.abs(lchRt[1] - g) < 1e-5);
    assert.ok(Math.abs(lchRt[2] - b) < 1e-5);
  }
});

test('color-lighting: WCAG contrast, palette audit, AgX/ACES, and kelvinToRGB', () => {
  assert.ok(Math.abs(contrastRatioWCAG('#000000', '#ffffff') - 21) < 1e-9);
  const pal = auditPaletteContrast(['#050505', '#f5f5f5']);
  assert.equal(pal.wcagAA, true);
  assert.equal(pal.wcagAAA, true);
  assert.equal(pal.failing.length, 0);

  let prevAces = -1;
  let prevAgx = -1;
  for (const v of [0, 0.05, 0.25, 1, 4, 16]) {
    const ac = acesFilmicTonemap(v, v, v);
    const ag = agxTonemap(v, v, v, { punch: 1.1 });
    assert.ok(ac[0] >= 0 && ac[0] <= 1 && ac[0] >= prevAces);
    assert.ok(ag[0] >= 0 && ag[0] <= 1 && ag[0] >= prevAgx);
    prevAces = ac[0];
    prevAgx = ag[0];
  }
  assert.ok(AGX_TONEMAP_GLSL.includes('vec3 vkAgXTonemap'));

  const warm = kelvinToRGB(2000);
  const d65 = kelvinToRGB(6500);
  const cool = kelvinToRGB(20000);
  assert.ok(warm[0] > warm[2]);
  assert.ok(Math.abs(d65[0] - d65[2]) < 0.05);
  assert.ok(cool[2] > cool[0]);
});

test('color-lighting: sun position, SH9 constant env, BRDF LUT, sky, and specular mip', () => {
  const noon = computeSunPosition({ dayOfYear: 172, hour: 12, latDeg: 48.85, lonDeg: 2.35 });
  assert.equal(noon.isDay, true);
  assert.ok(noon.elevationRad > 0);
  const dirLen = Math.hypot(noon.dir[0], noon.dir[1], noon.dir[2]);
  assert.ok(Math.abs(dirLen - 1) < 1e-6);

  const night = computeSunPosition({ dayOfYear: 172, hour: 0, latDeg: 48.85, lonDeg: 2.35 });
  assert.equal(night.isDay, false);

  const sh9 = projectEnvToSH9(() => [1, 0.5, 0.25], { samples: 64 });
  assert.equal(sh9.length, 27);
  const irr = evalSH9Irradiance(sh9, 0, 1, 0);
  assert.ok(Math.abs(irr[0] - Math.PI) < 0.02);
  assert.ok(Math.abs(irr[1] - 0.5 * Math.PI) < 0.02);
  assert.ok(Math.abs(irr[2] - 0.25 * Math.PI) < 0.02);

  const lut = bakeBRDFIntegrationLUT(16);
  assert.equal(lut.size, 16);
  assert.equal(lut.data.length, 16 * 16 * 2);
  for (let i = 0; i < lut.data.length; i++) {
    assert.ok(Number.isFinite(lut.data[i]) && lut.data[i] >= 0 && lut.data[i] <= 1);
  }

  const zenith = computeRayleighMieSky([0, 1, 0], noon.dir);
  assert.ok(zenith[2] > zenith[0]);
  const mip = bakePrefilteredSpecularMip(() => [0.2, 0.4, 0.8], 8, 0.25);
  assert.equal(mip.width, 8);
  assert.equal(mip.height, 8);
  assert.equal(mip.data.length, 8 * 8 * 4);
  assert.ok(Math.abs(mip.data[2] - 0.8) < 1e-3);
});

test('color-lighting: color blindness, KMeans, OKLCH ramp, exposure, Fresnel/IOR, metrics, sampling, octahedral, PBR library', () => {
  const cb = simulateColorBlindness(1, 0.2, 0.1, 'deuteranopia');
  assert.equal(cb.length, 3);
  assert.ok(cb.every((x) => Number.isFinite(x) && x >= 0 && x <= 1));

  // Deterministic 4x4 2-color image for KMeans & histogram
  const img = new Uint8Array(4 * 4 * 4);
  for (let i = 0; i < 16; i++) {
    const red = i < 10;
    img[i * 4] = red ? 220 : 20;
    img[i * 4 + 1] = red ? 40 : 120;
    img[i * 4 + 2] = red ? 30 : 240;
    img[i * 4 + 3] = 255;
  }
  const dom = extractDominantPaletteKMeans(img, 4, 4, { k: 2, iterations: 8, seed: 42 });
  assert.equal(dom.length, 2);
  assert.ok(Math.abs(dom[0].weight + dom[1].weight - 1) < 1e-6);

  const ramp = generateOklchRamp('#3b82f6', 9);
  assert.equal(ramp.length, 9);
  for (let i = 1; i < ramp.length; i++) {
    assert.ok(ramp[i].L < ramp[i - 1].L);
  }

  const ev = computeExposureEV100(4, 1 / 60, 100);
  assert.ok(Number.isFinite(ev) && ev100ToExposure(ev) > 0);
  assert.ok(Math.abs(iorToF0(1.5) - 0.04) < 1e-12);
  assert.ok(Math.abs(evalSchlickFresnel(0, 0.04) - 1) < 1e-12);
  assert.ok(PHYS_IOR_TABLE.water > 1.3 && PHYS_IOR_TABLE.diamond > 2.4);

  const ssimSame = computeSSIM(img, img, 4, 4);
  assert.equal(ssimSame.ssim, 1);
  assert.equal(computePSNR(img, img), Infinity);
  const imgMod = img.slice();
  imgMod[0] = 200;
  assert.ok(Number.isFinite(computePSNR(img, imgMod)) && computePSNR(img, imgMod) > 0);

  const bn = generateBlueNoise2D(16, 1337);
  assert.equal(bn.length, 256);
  const hist = computeHistogramLuma(img, 4, 4, 32);
  assert.equal(hist.bins.length, 32);
  assert.ok(hist.p50 >= hist.p01 && hist.p99 >= hist.p50);

  const halton = generateHaltonSequence(64);
  const sobol = generateSobol2D(64);
  assert.equal(halton.length, 128);
  assert.equal(sobol.length, 128);
  assert.equal(sobol[0], 0);
  assert.equal(sobol[1], 0);
  assert.equal(sobol[2], 0.5);
  assert.equal(sobol[3], 0.5);

  const dirs = [
    [0, 0, 1],
    [0, 0, -1],
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [1 / Math.SQRT2, 1 / Math.SQRT2, 0],
    [-0.5773502691896258, 0.5773502691896258, -0.5773502691896258],
  ];
  for (const [nx, ny, nz] of dirs) {
    const [u, v] = packNormalOctahedral(nx, ny, nz);
    const rt = unpackNormalOctahedral(u, v);
    const err = Math.hypot(rt[0] - nx, rt[1] - ny, rt[2] - nz);
    assert.ok(err < 1e-6, `octahedral err=${err}`);
  }

  assert.equal(Object.keys(PBR_MATERIAL_LIBRARY).length, 24);
  assert.equal(Object.isFrozen(PBR_MATERIAL_LIBRARY), true);
});

test('music-dsp: scales, pitch conversion, Euclidean rhythm, Markov melody, and chords', () => {
  assert.equal(Object.keys(MUSIC_SCALES).length, 12);
  assert.equal(noteToMidi('A4'), 69);
  assert.equal(noteToMidi('C#3'), 49);
  assert.equal(midiToFreq(69), 440);
  const q = quantizeToScale(62, 60, 'hirajoshi');
  assert.equal(Number.isInteger(q), true);
  assert.ok(MUSIC_SCALES.hirajoshi.includes(((q - 60) % 12 + 12) % 12));

  const euc = generateEuclideanRhythm(5, 12, 0);
  assert.equal(euc.length, 12);
  assert.equal(euc.reduce((a, b) => a + b, 0), 5);

  const mel1 = generateMarkovMelody({ scale: 'pentatonicMinor', rootMidi: 60, length: 16, seed: 42 });
  const mel2 = generateMarkovMelody({ scale: 'pentatonicMinor', rootMidi: 60, length: 16, seed: 42 });
  assert.equal(mel1.length, 16);
  assert.deepEqual(mel1, mel2);

  const chords = generateChordProgression({ rootMidi: 60, scale: 'minor', bars: 4, seed: 7 });
  assert.equal(chords.length, 4);
  assert.ok(chords[0].midis.length >= 3);
});

test('music-dsp: synthesis, binaural pan, WAV round-trip, biquad 8 types, soft limiter, and loudness', () => {
  const sr = 24000;
  const ks = synthesizeKarplusStrong(440, 0.25, { sampleRate: sr });
  const fm = synthesizeFMVoice(440, 0.25, { sampleRate: sr });
  assert.ok(ks.length > 0 && ks.every(Number.isFinite));
  assert.ok(fm.length > 0 && fm.every(Number.isFinite));

  const pan = computeBinauralPan(Math.PI / 4, 3);
  assert.ok(pan.rightGain >= 0 && pan.leftGain >= 0 && pan.lpfHz > 0);

  const wav = encodeWavPCM16(fm, ks, sr);
  const hdr = decodeWavHeader(wav);
  assert.equal(hdr.valid, true);
  assert.equal(hdr.channels, 2);
  assert.equal(hdr.sampleRate, sr);
  assert.equal(hdr.bitsPerSample, 16);
  assert.equal(decodeWavHeader(new Uint8Array(4)).valid, false);

  const types = ['lowpass', 'highpass', 'bandpass', 'notch', 'allpass', 'peaking', 'lowshelf', 'highshelf'];
  for (const type of types) {
    const out = applyBiquadFilterPCM(fm, { type, freq: 1000, q: 1.0, gainDb: 3, sampleRate: sr });
    assert.equal(out.length, fm.length);
    assert.ok(out.every(Number.isFinite));
  }

  const hot = new Float32Array([5, -5, 100, -100, 0.2]);
  const ceiling = 0.85;
  const lim = applySoftLimiterPCM(hot, { drive: 2.0, ceiling });
  for (let i = 0; i < lim.length; i++) {
    assert.ok(Math.abs(lim[i]) <= ceiling, `sample ${lim[i]} exceeded ceiling ${ceiling}`);
  }
  const loud = measureAudioLoudness(fm, sr);
  assert.ok(Number.isFinite(loud.peakDb) && Number.isFinite(loud.rmsDb) && Number.isFinite(loud.lufsApprox));
});

test('music-dsp: adaptive cues, modal bar, acoustic occlusion, LFO, DFT 440Hz, chorus, fanfares, director, formants, bitcrush', () => {
  const sr = 24000;
  for (const cueId of ['calm', 'tension', 'battle', 'victory', 'mystery']) {
    const cue = renderAdaptiveCuePCM(cueId, { durationSec: 0.25, sampleRate: sr, seed: 42 });
    assert.equal(cue.cueId, cueId);
    assert.ok(cue.left.length > 0 && cue.right.length > 0);
    assert.ok(cue.left.every(Number.isFinite) && cue.right.every(Number.isFinite));
  }

  const bar = synthesizeModalBar(330, 0.2, { sampleRate: sr, material: 'brass' });
  assert.ok(bar.length > 0 && bar.some((v) => Math.abs(v) > 0.01));

  const occ = computeAcousticRayOcclusion(
    [0, 1, 0],
    [10, 1, 0],
    [{ min: [4, 0, -1], max: [6, 2, 1] }],
  );
  assert.equal(occ.occluded, true);
  assert.equal(occ.hitCount, 1);

  const lfo = generateLFO(128, { freqHz: 2, sampleRate: sr, shape: 'triangle' });
  assert.equal(lfo.length, 128);
  assert.ok(lfo.every((v) => v >= -1 && v <= 1));

  // Pure 440 Hz sine DFT check
  const sine = new Float32Array(2048);
  const dftSr = 48000;
  for (let i = 0; i < sine.length; i++) sine[i] = Math.sin((2 * Math.PI * 440 * i) / dftSr);
  const spec = computeSpectrumDFT(sine, { fftSize: 1024, sampleRate: dftSr });
  const binWidth = dftSr / 1024;
  assert.ok(Math.abs(spec.peakFreqHz - 440) < binWidth, `peak=${spec.peakFreqHz}`);

  const chorus = applyStereoChorusPCM(sine.subarray(0, 512), { sampleRate: dftSr });
  assert.equal(chorus.left.length, 512);
  assert.equal(chorus.right.length, 512);

  for (const preset of ['victory', 'levelup', 'crit']) {
    const fan = synthesizeChiptuneFanfarePCM(preset, { sampleRate: sr });
    assert.equal(fan.preset, preset);
    assert.ok(fan.left.length > 0 && fan.left.some((v) => Math.abs(v) > 0.01));
  }

  const dir = createDynamicMusicDirector({ intensity: 0, stemNames: ['bed', 'perc', 'lead', 'brass'] });
  assert.ok(dir.getStemGains().bed > 0);
  dir.setIntensity(1);
  for (let i = 0; i < 60; i++) dir.step(0.05);
  assert.ok(dir.getStemGains().brass > 0.5);

  const vow = synthesizeFormantVowel('a', 180, 0.2, { sampleRate: sr });
  assert.ok(vow.length > 0 && vow.every(Number.isFinite));

  const bc = applyBitcrushPCM(sine.subarray(0, 64), { bits: 6, downsample: 4 });
  assert.equal(bc.length, 64);
  assert.equal(bc[0], bc[1]);
  assert.equal(bc[1], bc[3]);
});
