// VÆKTOR Procedural Music & Audio DSP Engine — zero-dependency isomorphic ESM.
// Isomorphic runtime: no Node built-ins, no release WASM deps, no external deps or CDN URLs,
// and fully deterministic via seeded mulberry32 PRNG.

const TWO_PI = Math.PI * 2;
const SPEED_OF_SOUND_MS = 343;
const HEAD_RADIUS_M = 0.0875;
const EPS = 1e-6;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function mulberry32(seed = 1337) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function safeSampleRate(sr) {
  const n = Number(sr);
  return Number.isFinite(n) && n >= 1000 ? Math.round(n) : 48000;
}

function safeLen(samples) {
  return samples && typeof samples.length === 'number' ? samples.length : 0;
}

function safeSample(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function pickWeighted(rng, items, weights) {
  let total = 0;
  for (let i = 0; i < weights.length; i++) total += weights[i];
  if (total <= 0) return items[0];
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

function fadeEdges(buf, sampleRate, attackSec = 0.004, releaseSec = 0.01) {
  const n = buf.length;
  if (n === 0) return buf;
  const att = Math.min(n, Math.max(0, Math.round(attackSec * sampleRate)));
  const rel = Math.min(n, Math.max(0, Math.round(releaseSec * sampleRate)));
  for (let i = 0; i < att; i++) buf[i] *= i / att;
  for (let i = 0; i < rel; i++) buf[n - 1 - i] *= i / rel;
  return buf;
}

// ---------------------------------------------------------------------------
// 1. MUSIC_SCALES
// ---------------------------------------------------------------------------

export const MUSIC_SCALES = Object.freeze({
  major: Object.freeze([0, 2, 4, 5, 7, 9, 11]),
  minor: Object.freeze([0, 2, 3, 5, 7, 8, 10]),
  dorian: Object.freeze([0, 2, 3, 5, 7, 9, 10]),
  phrygian: Object.freeze([0, 1, 3, 5, 7, 8, 10]),
  lydian: Object.freeze([0, 2, 4, 6, 7, 9, 11]),
  mixolydian: Object.freeze([0, 2, 4, 5, 7, 9, 10]),
  pentatonicMajor: Object.freeze([0, 2, 4, 7, 9]),
  pentatonicMinor: Object.freeze([0, 3, 5, 7, 10]),
  hirajoshi: Object.freeze([0, 2, 3, 7, 8]),
  insen: Object.freeze([0, 1, 5, 7, 10]),
  wholeTone: Object.freeze([0, 2, 4, 6, 8, 10]),
  chromatic: Object.freeze([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]),
});

// ---------------------------------------------------------------------------
// 2. midiToFreq & noteToMidi
// ---------------------------------------------------------------------------

const NOTE_BASE_OFFSETS = Object.freeze({
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
});

export function midiToFreq(midi) {
  const m = Number(midi);
  if (!Number.isFinite(m)) return 0;
  return 440 * Math.pow(2, (m - 69) / 12);
}

export function noteToMidi(note) {
  if (typeof note === 'number' && Number.isFinite(note)) {
    return Math.round(note);
  }
  if (typeof note !== 'string') {
    throw new TypeError(`Invalid note: ${String(note)}`);
  }
  const match = note.trim().match(/^([A-Ga-g])([#b♯♭]*)(-?\d+)$/);
  if (!match) {
    throw new RangeError(`Unrecognized note name: "${note}"`);
  }
  const letter = match[1].toUpperCase();
  const accidentals = match[2];
  const octave = parseInt(match[3], 10);
  let semitone = NOTE_BASE_OFFSETS[letter];
  for (let i = 0; i < accidentals.length; i++) {
    const ch = accidentals[i];
    if (ch === '#' || ch === '♯') semitone += 1;
    else if (ch === 'b' || ch === '♭') semitone -= 1;
  }
  return (octave + 1) * 12 + semitone;
}

// ---------------------------------------------------------------------------
// 3. quantizeToScale
// ---------------------------------------------------------------------------

export function quantizeToScale(midi, rootMidi = 60, scaleId = 'hirajoshi') {
  const m = Number.isFinite(Number(midi)) ? Number(midi) : 60;
  const root = Number.isFinite(Number(rootMidi)) ? Math.round(Number(rootMidi)) : 60;
  const scale = MUSIC_SCALES[scaleId] || MUSIC_SCALES.hirajoshi;
  const baseOct = Math.floor((m - root) / 12);
  let best = root + baseOct * 12 + scale[0];
  let bestDist = Infinity;
  for (let oct = baseOct - 1; oct <= baseOct + 1; oct++) {
    for (let i = 0; i < scale.length; i++) {
      const candidate = root + oct * 12 + scale[i];
      const dist = Math.abs(candidate - m);
      if (dist < bestDist) {
        bestDist = dist;
        best = candidate;
      }
    }
  }
  return Math.round(best);
}

// ---------------------------------------------------------------------------
// 4. generateEuclideanRhythm (Bjorklund algorithm)
// ---------------------------------------------------------------------------

export function generateEuclideanRhythm(pulses, steps, rotation = 0) {
  const n = Math.max(0, Math.floor(Number(steps) || 0));
  if (n === 0) return new Uint8Array(0);
  const p = clamp(Math.round(Number(pulses) || 0), 0, n);
  const out = new Uint8Array(n);
  if (p === 0) return out;
  if (p === n) {
    out.fill(1);
    return out;
  }

  let front = Array.from({ length: p }, () => [1]);
  let back = Array.from({ length: n - p }, () => [0]);

  while (back.length > 1) {
    const pairCount = Math.min(front.length, back.length);
    const nextFront = [];
    for (let i = 0; i < pairCount; i++) {
      nextFront.push(front[i].concat(back[i]));
    }
    const leftover = front.length > pairCount ? front.slice(pairCount) : back.slice(pairCount);
    front = nextFront;
    back = leftover;
  }

  const flat = [];
  for (let i = 0; i < front.length; i++) {
    for (let j = 0; j < front[i].length; j++) flat.push(front[i][j]);
  }
  for (let i = 0; i < back.length; i++) {
    for (let j = 0; j < back[i].length; j++) flat.push(back[i][j]);
  }

  const rawRot = Math.round(Number(rotation) || 0);
  const rot = ((rawRot % n) + n) % n;
  for (let i = 0; i < n; i++) {
    out[(i + rot) % n] = flat[i];
  }
  return out;
}

// ---------------------------------------------------------------------------
// 5. generateMarkovMelody
// ---------------------------------------------------------------------------

export function generateMarkovMelody({
  scale = 'pentatonicMinor',
  rootMidi = 60,
  length = 16,
  seed = 42,
} = {}) {
  const n = Math.max(0, Math.floor(Number(length) || 0));
  if (n === 0) return [];
  const rng = mulberry32(seed);
  const intervals = MUSIC_SCALES[scale] || MUSIC_SCALES.pentatonicMinor;
  const root = Number.isFinite(Number(rootMidi)) ? Math.round(Number(rootMidi)) : 60;

  // Build two-octave scale pitch pool plus upper tonic.
  const pitches = [];
  for (let oct = 0; oct < 2; oct++) {
    for (let i = 0; i < intervals.length; i++) {
      pitches.push(root + oct * 12 + intervals[i]);
    }
  }
  pitches.push(root + 24);
  const maxIdx = pitches.length - 1;
  const tonicUpper = intervals.length;

  const deltas = [-3, -2, -1, 0, 1, 2, 3];
  const durationPool = [0.5, 1.0, 1.5, 2.0];
  const durationWeights = [0.32, 0.44, 0.14, 0.1];

  const events = [];
  let idx = rng() < 0.7 ? 0 : Math.min(maxIdx, Math.floor(intervals.length * 0.5));
  let prevDir = 1;

  for (let step = 0; step < n; step++) {
    if (step > 0) {
      if (step === n - 1) {
        // Resolve toward tonic (low or octave).
        idx = Math.abs(idx - tonicUpper) < idx ? tonicUpper : 0;
      } else {
        const weights = deltas.map((d) => {
          const next = idx + d;
          if (next < 0 || next > maxIdx) return 0;
          let w = d === 0 ? 0.8 : Math.abs(d) === 1 ? 2.8 : Math.abs(d) === 2 ? 1.3 : 0.45;
          // Mild directional inertia and pull back from extremes.
          if (Math.sign(d) === prevDir && d !== 0) w *= 1.25;
          if (idx <= 1 && d > 0) w *= 1.5;
          if (idx >= maxIdx - 1 && d < 0) w *= 1.5;
          if (next % intervals.length === 0) w *= 1.2;
          return w;
        });
        const delta = pickWeighted(rng, deltas, weights);
        const nextIdx = clamp(idx + delta, 0, maxIdx);
        if (nextIdx !== idx) prevDir = Math.sign(nextIdx - idx);
        idx = nextIdx;
      }
    }
    const midi = pitches[idx];
    const durationBeats = step === n - 1
      ? Math.max(1.0, pickWeighted(rng, durationPool, [0, 0.4, 0.2, 0.4]))
      : pickWeighted(rng, durationPool, durationWeights);
    const beatAccent = step % 4 === 0 ? 0.14 : step % 2 === 0 ? 0.05 : 0;
    const velocity = clamp(0.48 + beatAccent + rng() * 0.3, 0.25, 0.98);
    events.push({
      step,
      midi,
      freq: midiToFreq(midi),
      durationBeats,
      velocity,
    });
  }
  return events;
}

// ---------------------------------------------------------------------------
// 6. generateChordProgression
// ---------------------------------------------------------------------------

const ROMAN_UPPER = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const ROMAN_LOWER = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii'];

function buildTriad(rootMidi, intervals, degree) {
  const len = intervals.length;
  const i0 = ((degree % len) + len) % len;
  const s0 = intervals[i0];
  const step2 = len >= 6 ? 2 : 1;
  const step4 = len >= 6 ? 4 : Math.min(len - 1, 3);

  const raw1 = intervals[(i0 + step2) % len];
  const raw2 = intervals[(i0 + step4) % len];
  const p0 = rootMidi + s0;
  let p1 = rootMidi + raw1 + (i0 + step2 >= len ? 12 : 0);
  let p2 = rootMidi + raw2 + (i0 + step4 >= len ? 12 : 0);
  while (p1 <= p0) p1 += 12;
  while (p2 <= p1) p2 += 12;

  const third = (p1 - p0) % 12;
  const fifth = (p2 - p0) % 12;
  let numeral = ROMAN_UPPER[i0] || String(i0 + 1);
  if (third === 4 && fifth === 7) numeral = ROMAN_UPPER[i0] || String(i0 + 1);
  else if (third === 3 && fifth === 7) numeral = ROMAN_LOWER[i0] || String(i0 + 1);
  else if (third === 3 && fifth === 6) numeral = `${ROMAN_LOWER[i0] || String(i0 + 1)}°`;
  else if (third === 4 && fifth === 8) numeral = `${ROMAN_UPPER[i0] || String(i0 + 1)}+`;
  else numeral = third < 4 ? (ROMAN_LOWER[i0] || String(i0 + 1)) : (ROMAN_UPPER[i0] || String(i0 + 1));

  return { midis: [p0, p1, p2], numeral };
}

const HARMONIC_NEXT_7 = Object.freeze([
  [1, 2, 3, 4, 5, 6], // I
  [4, 6, 3],          // ii
  [5, 3, 1],          // iii
  [4, 1, 0, 6],       // IV
  [0, 5],             // V
  [3, 1, 4, 2],       // vi
  [0, 5],             // vii°
]);

const HARMONIC_WEIGHTS_7 = Object.freeze([
  [1.1, 0.7, 2.2, 1.8, 1.6, 0.5],
  [2.5, 0.6, 0.8],
  [2.2, 1.5, 0.9],
  [2.2, 1.0, 1.4, 0.5],
  [3.0, 0.9],
  [2.0, 1.6, 1.1, 0.7],
  [3.0, 0.8],
]);

export function generateChordProgression({
  rootMidi = 60,
  scale = 'minor',
  bars = 4,
  seed = 7,
} = {}) {
  const count = Math.max(0, Math.floor(Number(bars) || 0));
  if (count === 0) return [];
  const rng = mulberry32(seed);
  const intervals = MUSIC_SCALES[scale] || MUSIC_SCALES.minor;
  const root = Number.isFinite(Number(rootMidi)) ? Math.round(Number(rootMidi)) : 60;
  const len = intervals.length;

  const progression = [];
  let degree = 0;
  for (let bar = 0; bar < count; bar++) {
    if (bar > 0) {
      if (len === 7) {
        if (count >= 4 && bar === count - 1) {
          degree = rng() < 0.75 ? 4 : 0;
        } else {
          degree = pickWeighted(rng, HARMONIC_NEXT_7[degree], HARMONIC_WEIGHTS_7[degree]);
        }
      } else {
        const candidates = [];
        const weights = [];
        for (let d = 0; d < len; d++) {
          if (d === degree && len > 1) continue;
          candidates.push(d);
          weights.push(d === 0 ? 2.0 : 1.0);
        }
        degree = candidates.length > 0 ? pickWeighted(rng, candidates, weights) : 0;
      }
    }
    const { midis, numeral } = buildTriad(root, intervals, degree);
    progression.push({
      bar,
      degree,
      numeral,
      midis,
      freqs: midis.map(midiToFreq),
    });
  }
  return progression;
}

// ---------------------------------------------------------------------------
// 7. synthesizeKarplusStrong
// ---------------------------------------------------------------------------

export function synthesizeKarplusStrong(
  freq,
  durationSec = 1.0,
  { sampleRate = 48000, damping = 0.996, seed = 11 } = {},
) {
  const sr = safeSampleRate(sampleRate);
  const n = Math.max(1, Math.round(Math.max(0, Number(durationSec) || 0) * sr));
  const out = new Float32Array(n);
  const f = clamp(Number(freq) || 220, 20, sr * 0.45);
  const damp = clamp(Number.isFinite(Number(damping)) ? Number(damping) : 0.996, 0.5, 0.9999);
  const rng = mulberry32(seed);

  // Half-sample delay accounted for by the 2-point averaging filter;
  // remainder fractional delay handled by a first-order unit-gain allpass.
  const exactDelay = Math.max(2.0, sr / f - 0.5);
  const bufLen = Math.max(2, Math.floor(exactDelay));
  const frac = clamp(exactDelay - bufLen, 0, 0.999);
  const eta = (1 - frac) / (1 + frac);

  const ring = new Float32Array(bufLen);
  let mean = 0;
  let prevNoise = 0;
  for (let i = 0; i < bufLen; i++) {
    const white = rng() * 2 - 1;
    // Slight pluck lowpass to warm the initial burst.
    const val = 0.55 * white + 0.45 * prevNoise;
    prevNoise = white;
    ring[i] = val;
    mean += val;
  }
  mean /= bufLen;
  let peak = 0;
  for (let i = 0; i < bufLen; i++) {
    ring[i] -= mean;
    const a = Math.abs(ring[i]);
    if (a > peak) peak = a;
  }
  const scale = peak > EPS ? 0.9 / peak : 1.0;
  for (let i = 0; i < bufLen; i++) ring[i] *= scale;

  let readIdx = 0;
  let prevSample = ring[bufLen - 1];
  let apIn = 0;
  let apOut = 0;

  for (let i = 0; i < n; i++) {
    const cur = ring[readIdx];
    out[i] = cur;
    const avg = 0.5 * (cur + prevSample) * damp;
    prevSample = cur;
    const tuned = eta * avg + apIn - eta * apOut;
    apIn = avg;
    apOut = tuned;
    ring[readIdx] = tuned;
    readIdx += 1;
    if (readIdx >= bufLen) readIdx = 0;
  }

  return fadeEdges(out, sr, 0.0005, 0.008);
}

// ---------------------------------------------------------------------------
// 8. synthesizeFMVoice
// ---------------------------------------------------------------------------

export function synthesizeFMVoice(
  freq,
  durationSec = 0.6,
  { sampleRate = 48000, ratio = 2.0, modIndex = 3.0, attackSec = 0.005, decaySec = 0.45 } = {},
) {
  const sr = safeSampleRate(sampleRate);
  const dur = Math.max(0, Number(durationSec) || 0);
  const n = Math.max(1, Math.round(dur * sr));
  const out = new Float32Array(n);
  const fc = clamp(Number(freq) || 220, 10, sr * 0.45);
  const fm = fc * Math.max(0, Number.isFinite(Number(ratio)) ? Number(ratio) : 2.0);
  const idx0 = Math.max(0, Number.isFinite(Number(modIndex)) ? Number(modIndex) : 3.0);
  const att = Math.max(0, Number.isFinite(Number(attackSec)) ? Number(attackSec) : 0.005);
  const dec = Math.max(0.005, Number.isFinite(Number(decaySec)) ? Number(decaySec) : 0.45);
  const tauAmp = dec / 3.2;
  const tauMod = dec / 4.2;

  const dc = TWO_PI * fc / sr;
  const dm = TWO_PI * fm / sr;
  let cPhase = 0;
  let mPhase = 0;

  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let env;
    let modEnv;
    if (att > 0 && t < att) {
      env = t / att;
      modEnv = env;
    } else {
      const td = Math.max(0, t - att);
      env = Math.exp(-td / tauAmp);
      modEnv = Math.exp(-td / tauMod);
    }
    const val = Math.sin(cPhase + (idx0 * modEnv) * Math.sin(mPhase)) * env * 0.8;
    out[i] = val;
    cPhase += dc;
    mPhase += dm;
    if (cPhase >= TWO_PI) cPhase -= TWO_PI;
    if (mPhase >= TWO_PI) mPhase -= TWO_PI;
  }

  return fadeEdges(out, sr, 0.001, 0.006);
}

// ---------------------------------------------------------------------------
// 9. computeBinauralPan
// ---------------------------------------------------------------------------

export function computeBinauralPan(
  azimuthRad,
  distance = 1,
  { refDist = 1, maxDist = 25 } = {},
) {
  const az = Number.isFinite(Number(azimuthRad)) ? Number(azimuthRad) : 0;
  const rDist = Math.max(EPS, Number.isFinite(Number(refDist)) ? Number(refDist) : 1);
  const mDist = Math.max(rDist + EPS, Number.isFinite(Number(maxDist)) ? Number(maxDist) : 25);
  const d = clamp(Number.isFinite(Number(distance)) ? Number(distance) : rDist, rDist, mDist);

  const sinAz = Math.sin(az);
  const panAngle = (sinAz + 1) * 0.25 * Math.PI;
  const attenuation = clamp(rDist / d, 0, 1);
  const leftGain = Math.cos(panAngle) * attenuation;
  const rightGain = Math.sin(panAngle) * attenuation;

  // Woodworth spherical-head ITD model: positive ms means source is right (left ear delayed).
  const theta = Math.asin(clamp(Math.abs(sinAz), 0, 1));
  const itdSec = (HEAD_RADIUS_M / SPEED_OF_SOUND_MS) * (theta + Math.sin(theta));
  const itdMs = (sinAz >= 0 ? 1 : -1) * itdSec * 1000;

  // Air-absorption lowpass cutoff decreases smoothly with normalized distance.
  const normD = clamp((d - rDist) / (mDist - rDist), 0, 1);
  const lpfHz = 20000 * Math.pow(1200 / 20000, normD);

  return { leftGain, rightGain, itdMs, attenuation, lpfHz };
}

// ---------------------------------------------------------------------------
// 10. encodeWavPCM16
// ---------------------------------------------------------------------------

function writeAscii(bytes, offset, str) {
  for (let i = 0; i < str.length; i++) {
    bytes[offset + i] = str.charCodeAt(i) & 0x7f;
  }
}

export function encodeWavPCM16(left, right = null, sampleRate = 48000) {
  const sr = Math.max(1, Math.round(Number(sampleRate) || 48000));
  const frameCount = safeLen(left);
  const hasRight = right !== null && right !== undefined && typeof right.length === 'number';
  const channels = hasRight ? 2 : 1;
  const bitsPerSample = 16;
  const bytesPerSample = 2;
  const blockAlign = channels * bytesPerSample;
  const byteRate = sr * blockAlign;
  const dataBytes = frameCount * blockAlign;

  const out = new Uint8Array(44 + dataBytes);
  const view = new DataView(out.buffer);

  writeAscii(out, 0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(out, 8, 'WAVE');
  writeAscii(out, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(out, 36, 'data');
  view.setUint32(40, dataBytes, true);

  let pos = 44;
  for (let i = 0; i < frameCount; i++) {
    const sl = clamp(safeSample(left[i]), -1, 1);
    const il = clamp(Math.round(sl < 0 ? sl * 0x8000 : sl * 0x7fff), -32768, 32767);
    view.setInt16(pos, il, true);
    pos += 2;
    if (hasRight) {
      const rr = i < right.length ? safeSample(right[i]) : 0;
      const srVal = clamp(rr, -1, 1);
      const ir = clamp(Math.round(srVal < 0 ? srVal * 0x8000 : srVal * 0x7fff), -32768, 32767);
      view.setInt16(pos, ir, true);
      pos += 2;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 11. applyBiquadFilterPCM (RBJ Audio EQ Cookbook, TDF-II)
// ---------------------------------------------------------------------------

export function applyBiquadFilterPCM(
  samples,
  { type = 'lowpass', freq = 1000, q = 0.707, gainDb = 0, sampleRate = 48000 } = {},
) {
  const n = safeLen(samples);
  const out = new Float32Array(n);
  if (n === 0) return out;

  const sr = safeSampleRate(sampleRate);
  const fc = clamp(Number(freq) || 1000, 1, sr * 0.499);
  const Q = Math.max(0.001, Number.isFinite(Number(q)) ? Number(q) : 0.707);
  const gDb = Number.isFinite(Number(gainDb)) ? Number(gainDb) : 0;
  const A = Math.pow(10, gDb / 40);
  const w0 = TWO_PI * fc / sr;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * Q);
  const sqrtA2Alpha = 2 * Math.sqrt(A) * alpha;

  let b0; let b1; let b2; let a0; let a1; let a2;
  switch (type) {
    case 'highpass':
      b0 = (1 + cosW0) * 0.5;
      b1 = -(1 + cosW0);
      b2 = (1 + cosW0) * 0.5;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
      break;
    case 'bandpass':
      b0 = alpha;
      b1 = 0;
      b2 = -alpha;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
      break;
    case 'notch':
      b0 = 1;
      b1 = -2 * cosW0;
      b2 = 1;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
      break;
    case 'allpass':
      b0 = 1 - alpha;
      b1 = -2 * cosW0;
      b2 = 1 + alpha;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
      break;
    case 'peaking':
      b0 = 1 + alpha * A;
      b1 = -2 * cosW0;
      b2 = 1 - alpha * A;
      a0 = 1 + alpha / A;
      a1 = -2 * cosW0;
      a2 = 1 - alpha / A;
      break;
    case 'lowshelf':
      b0 = A * ((A + 1) - (A - 1) * cosW0 + sqrtA2Alpha);
      b1 = 2 * A * ((A - 1) - (A + 1) * cosW0);
      b2 = A * ((A + 1) - (A - 1) * cosW0 - sqrtA2Alpha);
      a0 = (A + 1) + (A - 1) * cosW0 + sqrtA2Alpha;
      a1 = -2 * ((A - 1) + (A + 1) * cosW0);
      a2 = (A + 1) + (A - 1) * cosW0 - sqrtA2Alpha;
      break;
    case 'highshelf':
      b0 = A * ((A + 1) + (A - 1) * cosW0 + sqrtA2Alpha);
      b1 = -2 * A * ((A - 1) + (A + 1) * cosW0);
      b2 = A * ((A + 1) + (A - 1) * cosW0 - sqrtA2Alpha);
      a0 = (A + 1) - (A - 1) * cosW0 + sqrtA2Alpha;
      a1 = 2 * ((A - 1) - (A + 1) * cosW0);
      a2 = (A + 1) - (A - 1) * cosW0 - sqrtA2Alpha;
      break;
    case 'lowpass':
    default:
      b0 = (1 - cosW0) * 0.5;
      b1 = 1 - cosW0;
      b2 = (1 - cosW0) * 0.5;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
      break;
  }

  const invA0 = 1 / a0;
  const nb0 = b0 * invA0;
  const nb1 = b1 * invA0;
  const nb2 = b2 * invA0;
  const na1 = a1 * invA0;
  const na2 = a2 * invA0;

  let z1 = 0;
  let z2 = 0;
  for (let i = 0; i < n; i++) {
    const x = safeSample(samples[i]);
    const y = nb0 * x + z1;
    z1 = nb1 * x - na1 * y + z2;
    z2 = nb2 * x - na2 * y;
    out[i] = y;
  }
  return out;
}

// ---------------------------------------------------------------------------
// 12. applySoftLimiterPCM
// ---------------------------------------------------------------------------

export function applySoftLimiterPCM(samples, { drive = 1.0, ceiling = 0.95 } = {}) {
  const n = safeLen(samples);
  const out = new Float32Array(n);
  if (n === 0) return out;

  const ceilRaw = Number.isFinite(Number(ceiling)) ? Math.abs(Number(ceiling)) : 0.95;
  if (ceilRaw <= 0) return out;
  const drv = Math.max(EPS, Number.isFinite(Number(drive)) ? Number(drive) : 1.0);

  // Guard IEEE-754 float32 upward rounding so |out[i]| <= ceilRaw holds strictly.
  let maxF32 = Math.fround(ceilRaw);
  while (maxF32 > ceilRaw && maxF32 > 0) {
    maxF32 = Math.fround(maxF32 * (1 - 1.1920929e-7));
  }
  const invCeil = drv / ceilRaw;

  for (let i = 0; i < n; i++) {
    const x = safeSample(samples[i]);
    const y = ceilRaw * Math.tanh(x * invCeil);
    const yf = Math.fround(y);
    out[i] = yf > maxF32 ? maxF32 : yf < -maxF32 ? -maxF32 : yf;
  }
  return out;
}

// ---------------------------------------------------------------------------
// 13. measureAudioLoudness
// ---------------------------------------------------------------------------

export function measureAudioLoudness(samples, sampleRate = 48000) {
  const n = safeLen(samples);
  if (n === 0) {
    return {
      peakDb: -120,
      rmsDb: -120,
      lufsApprox: -120,
      crestFactorDb: 0,
      clippingSamples: 0,
    };
  }
  const sr = safeSampleRate(sampleRate);
  let peak = 0;
  let sumSq = 0;
  let clippingSamples = 0;
  for (let i = 0; i < n; i++) {
    const s = safeSample(samples[i]);
    const a = Math.abs(s);
    if (a > peak) peak = a;
    if (a >= 1.0) clippingSamples += 1;
    sumSq += s * s;
  }
  const rms = Math.sqrt(sumSq / n);
  const peakDb = 20 * Math.log10(Math.max(peak, EPS));
  const rmsDb = 20 * Math.log10(Math.max(rms, EPS));

  // BS.1770 approximate K-weighting: +4 dB high-shelf + 38 Hz RLB high-pass.
  const kShelf = applyBiquadFilterPCM(samples, {
    type: 'highshelf',
    freq: 1681.97,
    q: 0.7072,
    gainDb: 4.0,
    sampleRate: sr,
  });
  const kWeighted = applyBiquadFilterPCM(kShelf, {
    type: 'highpass',
    freq: 38.135,
    q: 0.5003,
    sampleRate: sr,
  });
  let kSumSq = 0;
  for (let i = 0; i < n; i++) {
    const ks = kWeighted[i];
    kSumSq += ks * ks;
  }
  const lufsApprox = -0.691 + 10 * Math.log10(Math.max(kSumSq / n, 1e-12));
  const crestFactorDb = Math.max(0, peakDb - rmsDb);

  return { peakDb, rmsDb, lufsApprox, crestFactorDb, clippingSamples };
}

// ---------------------------------------------------------------------------
// 15. synthesizeModalBar
// ---------------------------------------------------------------------------

const MODAL_MATERIALS = Object.freeze({
  wood: Object.freeze({
    ratios: Object.freeze([1.0, 2.756, 5.404, 8.933]),
    amps: Object.freeze([1.0, 0.45, 0.22, 0.1]),
    decayMults: Object.freeze([1.0, 2.2, 4.0, 6.5]),
    baseDecay: 0.28,
    malletNoise: 0.15,
  }),
  brass: Object.freeze({
    ratios: Object.freeze([1.0, 2.0, 2.756, 4.07, 5.404, 6.81]),
    amps: Object.freeze([0.8, 0.65, 0.5, 0.35, 0.22, 0.14]),
    decayMults: Object.freeze([0.55, 0.75, 1.0, 1.5, 2.2, 3.0]),
    baseDecay: 0.9,
    malletNoise: 0.06,
  }),
  glass: Object.freeze({
    ratios: Object.freeze([1.0, 2.32, 4.25, 6.63, 9.38]),
    amps: Object.freeze([0.9, 0.42, 0.28, 0.16, 0.08]),
    decayMults: Object.freeze([0.45, 0.9, 1.6, 2.6, 3.8]),
    baseDecay: 0.85,
    malletNoise: 0.04,
  }),
  ceramic: Object.freeze({
    ratios: Object.freeze([1.0, 2.58, 4.72, 7.19, 10.4]),
    amps: Object.freeze([0.85, 0.5, 0.3, 0.18, 0.09]),
    decayMults: Object.freeze([0.8, 1.4, 2.4, 3.8, 5.2]),
    baseDecay: 0.42,
    malletNoise: 0.12,
  }),
});

export function synthesizeModalBar(
  freq,
  durationSec = 1.2,
  { sampleRate = 48000, material = 'wood' } = {},
) {
  const sr = safeSampleRate(sampleRate);
  const n = Math.max(1, Math.round(Math.max(0, Number(durationSec) || 0) * sr));
  const out = new Float32Array(n);
  const f0 = clamp(Number(freq) || 440, 20, sr * 0.45);
  const spec = MODAL_MATERIALS[material] || MODAL_MATERIALS.wood;
  const rng = mulberry32(Math.round(f0 * 100) + material.charCodeAt(0) * 31);

  const nyquist = sr * 0.48;
  const modes = [];
  for (let m = 0; m < spec.ratios.length; m++) {
    const mf = f0 * spec.ratios[m];
    if (mf >= nyquist) continue;
    modes.push({
      dw: TWO_PI * mf / sr,
      amp: spec.amps[m],
      decay: Math.exp(-1 / (sr * Math.max(0.01, spec.baseDecay / spec.decayMults[m]))),
      env: 1.0,
      phase: 0,
    });
  }

  let peak = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let sum = 0;
    for (let m = 0; m < modes.length; m++) {
      const md = modes[m];
      sum += md.amp * md.env * Math.sin(md.phase);
      md.phase += md.dw;
      md.env *= md.decay;
    }
    if (t < 0.012) {
      sum += (rng() * 2 - 1) * spec.malletNoise * Math.exp(-t / 0.0025);
    }
    out[i] = sum;
    const a = Math.abs(sum);
    if (a > peak) peak = a;
  }

  if (peak > EPS) {
    const gain = 0.85 / peak;
    for (let i = 0; i < n; i++) out[i] *= gain;
  }
  return fadeEdges(out, sr, 0.001, 0.01);
}

// ---------------------------------------------------------------------------
// 16. computeAcousticRayOcclusion (3D segment-AABB slab test)
// ---------------------------------------------------------------------------

function unpackVec3(v) {
  if (Array.isArray(v) || ArrayBuffer.isView(v)) {
    return [Number(v[0]) || 0, Number(v[1]) || 0, Number(v[2]) || 0];
  }
  if (v && typeof v === 'object') {
    return [Number(v.x) || 0, Number(v.y) || 0, Number(v.z) || 0];
  }
  return [0, 0, 0];
}

function unpackAABB(box) {
  if (!box) return null;
  if (Array.isArray(box) || ArrayBuffer.isView(box)) {
    return {
      min: [Number(box[0]) || 0, Number(box[1]) || 0, Number(box[2]) || 0],
      max: [Number(box[3]) || 0, Number(box[4]) || 0, Number(box[5]) || 0],
      absorptionDb: 6,
    };
  }
  if (typeof box === 'object') {
    const absorptionDb = Number.isFinite(Number(box.absorptionDb)) ? Math.abs(Number(box.absorptionDb)) : 6;
    if (box.min && box.max) {
      return { min: unpackVec3(box.min), max: unpackVec3(box.max), absorptionDb };
    }
    return {
      min: [Number(box.minX) || 0, Number(box.minY) || 0, Number(box.minZ) || 0],
      max: [Number(box.maxX) || 0, Number(box.maxY) || 0, Number(box.maxZ) || 0],
      absorptionDb,
    };
  }
  return null;
}

function segmentIntersectsAABB(p0, dir, min, max) {
  let tMin = EPS;
  let tMax = 1 - EPS;
  for (let axis = 0; axis < 3; axis++) {
    const lo = Math.min(min[axis], max[axis]);
    const hi = Math.max(min[axis], max[axis]);
    const d = dir[axis];
    if (Math.abs(d) < 1e-12) {
      if (p0[axis] < lo || p0[axis] > hi) return false;
    } else {
      const invD = 1 / d;
      let t1 = (lo - p0[axis]) * invD;
      let t2 = (hi - p0[axis]) * invD;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tMin) tMin = t1;
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return false;
    }
  }
  return true;
}

export function computeAcousticRayOcclusion(src, listener, aabbs = []) {
  const p0 = unpackVec3(src);
  const p1 = unpackVec3(listener);
  const dir = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const distSq = dir[0] * dir[0] + dir[1] * dir[1] + dir[2] * dir[2];
  if (distSq < 1e-12 || !Array.isArray(aabbs) || aabbs.length === 0) {
    return { occluded: false, hitCount: 0, attenuationDb: 0, cutoffHz: 20000 };
  }

  let hitCount = 0;
  let totalLossDb = 0;
  for (let i = 0; i < aabbs.length; i++) {
    const box = unpackAABB(aabbs[i]);
    if (!box) continue;
    if (segmentIntersectsAABB(p0, dir, box.min, box.max)) {
      hitCount += 1;
      totalLossDb += box.absorptionDb;
    }
  }

  if (hitCount === 0) {
    return { occluded: false, hitCount: 0, attenuationDb: 0, cutoffHz: 20000 };
  }
  const attenuationDb = -Math.min(48, totalLossDb);
  const cutoffHz = Math.max(250, Math.round(20000 * Math.pow(0.32, Math.min(hitCount, 6))));
  return { occluded: true, hitCount, attenuationDb, cutoffHz };
}

// ---------------------------------------------------------------------------
// 17. generateLFO
// ---------------------------------------------------------------------------

export function generateLFO(
  length,
  { freqHz = 2, sampleRate = 48000, shape = 'sine', phase = 0 } = {},
) {
  const n = Math.max(0, Math.floor(Number(length) || 0));
  const out = new Float32Array(n);
  if (n === 0) return out;
  const sr = safeSampleRate(sampleRate);
  const f = Number.isFinite(Number(freqHz)) ? Number(freqHz) : 2;
  const phaseCycles = (Number.isFinite(Number(phase)) ? Number(phase) : 0) / TWO_PI;
  const inc = f / sr;

  for (let i = 0; i < n; i++) {
    let p = (i * inc + phaseCycles) % 1;
    if (p < 0) p += 1;
    switch (shape) {
      case 'triangle':
        out[i] = 1 - 4 * Math.abs(Math.round(p - 0.25) - (p - 0.25));
        break;
      case 'square':
        out[i] = p < 0.5 ? 1 : -1;
        break;
      case 'saw':
        out[i] = 2 * p - 1;
        break;
      case 'sine':
      default:
        out[i] = Math.sin(TWO_PI * p);
        break;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 18. computeSpectrumDFT (Hann-windowed radix-2 FFT with general DFT fallback)
// ---------------------------------------------------------------------------

function radix2FFT(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = -TWO_PI / len;
    const wLenRe = Math.cos(ang);
    const wLenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vr = re[i + j + half];
        const vi = im[i + j + half];
        const vRe = vr * wRe - vi * wIm;
        const vIm = vr * wIm + vi * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextRe = wRe * wLenRe - wIm * wLenIm;
        wIm = wRe * wLenIm + wIm * wLenRe;
        wRe = nextRe;
      }
    }
  }
}

export function computeSpectrumDFT(samples, { fftSize = 256, sampleRate = 48000 } = {}) {
  const sr = safeSampleRate(sampleRate);
  const N = Math.max(2, Math.floor(Number(fftSize) || 256));
  const bins = Math.floor(N / 2) + 1;
  const freqs = new Float32Array(bins);
  const magnitudes = new Float32Array(bins);
  for (let k = 0; k < bins; k++) freqs[k] = (k * sr) / N;

  const srcLen = safeLen(samples);
  if (srcLen === 0) {
    return { freqs, magnitudes, peakFreqHz: 0, centroidHz: 0 };
  }

  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const copyLen = Math.min(srcLen, N);
  const denom = N > 1 ? N - 1 : 1;
  for (let i = 0; i < copyLen; i++) {
    const hann = 0.5 * (1 - Math.cos((TWO_PI * i) / denom));
    re[i] = safeSample(samples[i]) * hann;
  }

  const isPow2 = (N & (N - 1)) === 0;
  if (isPow2) {
    radix2FFT(re, im);
  } else {
    const outRe = new Float64Array(bins);
    const outIm = new Float64Array(bins);
    for (let k = 0; k < bins; k++) {
      let sRe = 0;
      let sIm = 0;
      const w = (-TWO_PI * k) / N;
      for (let i = 0; i < copyLen; i++) {
        const ang = w * i;
        sRe += re[i] * Math.cos(ang);
        sIm += re[i] * Math.sin(ang);
      }
      outRe[k] = sRe;
      outIm[k] = sIm;
    }
    for (let k = 0; k < bins; k++) {
      re[k] = outRe[k];
      im[k] = outIm[k];
    }
  }

  // Compensate for Hann coherent gain (0.5) and single-sided folding (x2).
  let peakIdx = 0;
  let peakMag = 0;
  let magSum = 0;
  let weightedSum = 0;
  for (let k = 0; k < bins; k++) {
    const raw = Math.hypot(re[k], im[k]);
    const scale = k === 0 || (N % 2 === 0 && k === bins - 1) ? 2 / N : 4 / N;
    const mag = raw * scale;
    magnitudes[k] = mag;
    magSum += mag;
    weightedSum += freqs[k] * mag;
    if (k > 0 && mag > peakMag) {
      peakMag = mag;
      peakIdx = k;
    }
  }

  let peakFreqHz = 0;
  if (peakMag > EPS) {
    if (peakIdx > 1 && peakIdx < bins - 1) {
      const mL = Math.log(Math.max(magnitudes[peakIdx - 1], 1e-12));
      const mC = Math.log(Math.max(magnitudes[peakIdx], 1e-12));
      const mR = Math.log(Math.max(magnitudes[peakIdx + 1], 1e-12));
      const curv = mL - 2 * mC + mR;
      const delta = Math.abs(curv) > 1e-12 ? clamp(0.5 * (mL - mR) / curv, -0.5, 0.5) : 0;
      peakFreqHz = ((peakIdx + delta) * sr) / N;
    } else {
      peakFreqHz = freqs[peakIdx];
    }
  } else if (magnitudes[0] > EPS) {
    peakFreqHz = 0;
  }

  const centroidHz = magSum > EPS ? weightedSum / magSum : 0;
  return { freqs, magnitudes, peakFreqHz, centroidHz };
}

// ---------------------------------------------------------------------------
// 19. applyStereoChorusPCM
// ---------------------------------------------------------------------------

export function applyStereoChorusPCM(
  samples,
  { sampleRate = 48000, rateHz = 0.8, depthMs = 4, mix = 0.45 } = {},
) {
  const n = safeLen(samples);
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  if (n === 0) return { left, right };

  const sr = safeSampleRate(sampleRate);
  const rate = Math.max(0.01, Number.isFinite(Number(rateHz)) ? Number(rateHz) : 0.8);
  const dMs = clamp(Number.isFinite(Number(depthMs)) ? Number(depthMs) : 4, 0, 25);
  const wet = clamp(Number.isFinite(Number(mix)) ? Number(mix) : 0.45, 0, 1);
  const dry = 1 - wet;

  const baseDelayMs = Math.max(8, dMs * 2 + 4);
  const baseSamples = (baseDelayMs * sr) / 1000;
  const depthSamples = (dMs * sr) / 1000;
  const maxDelay = Math.ceil(baseSamples + depthSamples) + 4;
  const buf = new Float32Array(maxDelay);

  const lfoL = generateLFO(n, { freqHz: rate, sampleRate: sr, shape: 'sine', phase: 0 });
  const lfoR = generateLFO(n, { freqHz: rate, sampleRate: sr, shape: 'sine', phase: Math.PI * 0.5 });

  let writeIdx = 0;
  const readFrac = (delaySamp) => {
    let pos = writeIdx - delaySamp;
    while (pos < 0) pos += maxDelay;
    const i0 = Math.floor(pos) % maxDelay;
    const i1 = (i0 + 1) % maxDelay;
    const frac = pos - Math.floor(pos);
    return buf[i0] * (1 - frac) + buf[i1] * frac;
  };

  for (let i = 0; i < n; i++) {
    const x = safeSample(samples[i]);
    buf[writeIdx] = x;
    const wetL = readFrac(baseSamples + lfoL[i] * depthSamples);
    const wetR = readFrac(baseSamples + lfoR[i] * depthSamples);
    left[i] = dry * x + wet * wetL;
    right[i] = dry * x + wet * wetR;
    writeIdx += 1;
    if (writeIdx >= maxDelay) writeIdx = 0;
  }

  return { left, right };
}

// ---------------------------------------------------------------------------
// 20. synthesizeChiptuneFanfarePCM
// ---------------------------------------------------------------------------

const CHIPTUNE_PRESETS = Object.freeze({
  victory: Object.freeze({
    durationSec: 1.45,
    lead: Object.freeze([
      [0.0, 0.11, 72, 0.25], [0.12, 0.11, 72, 0.25], [0.24, 0.11, 72, 0.25],
      [0.36, 0.22, 72, 0.5], [0.6, 0.18, 68, 0.5], [0.8, 0.18, 70, 0.5],
      [1.0, 0.42, 72, 0.5],
    ]),
    bass: Object.freeze([
      [0.0, 0.34, 48], [0.36, 0.22, 48], [0.6, 0.18, 44], [0.8, 0.18, 46], [1.0, 0.42, 48],
    ]),
    arpChord: Object.freeze([72, 76, 79, 84]),
    arpStart: 0.98,
    arpEnd: 1.42,
    arpStepSec: 0.032,
  }),
  levelup: Object.freeze({
    durationSec: 1.1,
    lead: Object.freeze([
      [0.0, 0.09, 60, 0.25], [0.09, 0.09, 64, 0.25], [0.18, 0.09, 67, 0.25],
      [0.27, 0.09, 72, 0.25], [0.36, 0.09, 76, 0.5], [0.45, 0.09, 79, 0.5],
      [0.54, 0.5, 84, 0.5],
    ]),
    bass: Object.freeze([
      [0.0, 0.27, 48], [0.27, 0.27, 55], [0.54, 0.5, 60],
    ]),
    arpChord: Object.freeze([60, 64, 67, 71, 72, 76]),
    arpStart: 0.54,
    arpEnd: 1.06,
    arpStepSec: 0.028,
  }),
  crit: Object.freeze({
    durationSec: 0.65,
    lead: Object.freeze([
      [0.0, 0.06, 84, 0.125], [0.06, 0.06, 88, 0.125], [0.12, 0.12, 91, 0.25],
      [0.24, 0.36, 96, 0.5],
    ]),
    bass: Object.freeze([
      [0.0, 0.12, 55], [0.12, 0.12, 60], [0.24, 0.36, 48],
    ]),
    arpChord: Object.freeze([76, 79, 84, 88, 91]),
    arpStart: 0.24,
    arpEnd: 0.62,
    arpStepSec: 0.022,
  }),
});

function renderPulseNote(left, right, sr, startSec, durSec, freq, duty, gain, pan) {
  const s0 = Math.max(0, Math.floor(startSec * sr));
  const len = Math.max(1, Math.floor(durSec * sr));
  const s1 = Math.min(left.length, s0 + len);
  const inc = freq / sr;
  const gL = gain * Math.cos((pan + 1) * 0.25 * Math.PI);
  const gR = gain * Math.sin((pan + 1) * 0.25 * Math.PI);
  let phase = 0;
  for (let i = s0; i < s1; i++) {
    const local = (i - s0) / len;
    const env = local < 0.05 ? local / 0.05 : Math.exp(-(local - 0.05) * 3.1);
    const wave = phase < duty ? 1 : -1;
    const val = wave * env;
    left[i] += val * gL;
    right[i] += val * gR;
    phase += inc;
    if (phase >= 1) phase -= 1;
  }
}

function renderSteppedTriangleNote(left, right, sr, startSec, durSec, freq, gain) {
  const s0 = Math.max(0, Math.floor(startSec * sr));
  const len = Math.max(1, Math.floor(durSec * sr));
  const s1 = Math.min(left.length, s0 + len);
  const inc = freq / sr;
  let phase = 0;
  for (let i = s0; i < s1; i++) {
    const local = (i - s0) / len;
    const env = local < 0.04 ? local / 0.04 : local > 0.85 ? (1 - local) / 0.15 : 1;
    // 4-bit quantized triangle resembling classic NES triangle channel.
    const tri = 4 * Math.abs(phase - 0.5) - 1;
    const qTri = Math.round(tri * 7) / 7;
    const val = qTri * env * gain;
    left[i] += val;
    right[i] += val;
    phase += inc;
    if (phase >= 1) phase -= 1;
  }
}

export function synthesizeChiptuneFanfarePCM(
  preset = 'victory',
  { sampleRate = 48000 } = {},
) {
  const sr = safeSampleRate(sampleRate);
  const resolved = Object.prototype.hasOwnProperty.call(CHIPTUNE_PRESETS, preset) ? preset : 'victory';
  const cfg = CHIPTUNE_PRESETS[resolved];
  const n = Math.max(1, Math.round(cfg.durationSec * sr));
  const left = new Float32Array(n);
  const right = new Float32Array(n);

  for (let i = 0; i < cfg.lead.length; i++) {
    const [st, dur, midi, duty] = cfg.lead[i];
    renderPulseNote(left, right, sr, st, dur, midiToFreq(midi), duty, 0.34, -0.22);
    // Subtle octave-shifted harmony shimmer on slightly opposite pan.
    renderPulseNote(left, right, sr, st, dur, midiToFreq(midi + 4), 0.25, 0.12, 0.32);
  }
  for (let i = 0; i < cfg.bass.length; i++) {
    const [st, dur, midi] = cfg.bass[i];
    renderSteppedTriangleNote(left, right, sr, st, dur, midiToFreq(midi), 0.32);
  }
  let arpT = cfg.arpStart;
  let arpIdx = 0;
  while (arpT < cfg.arpEnd) {
    const midi = cfg.arpChord[arpIdx % cfg.arpChord.length];
    const pan = arpIdx % 2 === 0 ? 0.55 : -0.55;
    renderPulseNote(left, right, sr, arpT, cfg.arpStepSec * 0.96, midiToFreq(midi), 0.125, 0.16, pan);
    arpT += cfg.arpStepSec;
    arpIdx += 1;
  }

  const limL = applySoftLimiterPCM(left, { drive: 1.0, ceiling: 0.92 });
  const limR = applySoftLimiterPCM(right, { drive: 1.0, ceiling: 0.92 });
  fadeEdges(limL, sr, 0.002, 0.015);
  fadeEdges(limR, sr, 0.002, 0.015);
  return { left: limL, right: limR, sampleRate: sr, durationSec: n / sr, preset: resolved };
}

// ---------------------------------------------------------------------------
// 21. createDynamicMusicDirector
// ---------------------------------------------------------------------------

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / Math.max(EPS, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function createDynamicMusicDirector({
  intensity = 0,
  stemNames = ['bed', 'perc', 'lead', 'brass'],
} = {}) {
  const names = Array.isArray(stemNames) && stemNames.length > 0
    ? stemNames.map((s) => String(s))
    : ['bed', 'perc', 'lead', 'brass'];

  const computeTargets = (level) => {
    const targets = {};
    const count = names.length;
    for (let i = 0; i < count; i++) {
      if (i === 0) {
        targets[names[i]] = 1;
      } else {
        const start = (i / count) * 0.85;
        const end = Math.min(1, start + 0.3);
        targets[names[i]] = smoothstep(start, end, level);
      }
    }
    return targets;
  };

  let targetIntensity = clamp(Number.isFinite(Number(intensity)) ? Number(intensity) : 0, 0, 1);
  let currentIntensity = targetIntensity;
  let elapsedSec = 0;
  let targetGains = computeTargets(targetIntensity);
  const currentGains = { ...targetGains };

  return {
    setIntensity(v) {
      targetIntensity = clamp(Number.isFinite(Number(v)) ? Number(v) : 0, 0, 1);
      targetGains = computeTargets(targetIntensity);
      return targetIntensity;
    },
    getStemGains() {
      const copy = {};
      for (let i = 0; i < names.length; i++) copy[names[i]] = currentGains[names[i]];
      return copy;
    },
    step(dt) {
      const delta = Math.max(0, Number.isFinite(Number(dt)) ? Number(dt) : 0);
      elapsedSec += delta;
      const alpha = 1 - Math.exp(-delta * 4.5);
      currentIntensity += (targetIntensity - currentIntensity) * alpha;
      for (let i = 0; i < names.length; i++) {
        const k = names[i];
        currentGains[k] += (targetGains[k] - currentGains[k]) * alpha;
      }
      return this.getStemGains();
    },
    getState() {
      return {
        intensity: currentIntensity,
        targetIntensity,
        elapsedSec,
        stemNames: [...names],
        gains: this.getStemGains(),
        targetGains: { ...targetGains },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// 22. synthesizeFormantVowel
// ---------------------------------------------------------------------------

const VOWEL_FORMANTS = Object.freeze({
  a: Object.freeze([
    { f: 730, bw: 90, g: 1.0 },
    { f: 1090, bw: 110, g: 0.5 },
    { f: 2440, bw: 170, g: 0.28 },
  ]),
  e: Object.freeze([
    { f: 530, bw: 60, g: 1.0 },
    { f: 1840, bw: 100, g: 0.6 },
    { f: 2480, bw: 120, g: 0.28 },
  ]),
  i: Object.freeze([
    { f: 270, bw: 60, g: 1.0 },
    { f: 2290, bw: 90, g: 0.45 },
    { f: 3010, bw: 150, g: 0.25 },
  ]),
  o: Object.freeze([
    { f: 570, bw: 70, g: 1.0 },
    { f: 840, bw: 80, g: 0.5 },
    { f: 2410, bw: 120, g: 0.2 },
  ]),
  u: Object.freeze([
    { f: 300, bw: 65, g: 1.0 },
    { f: 870, bw: 90, g: 0.35 },
    { f: 2240, bw: 120, g: 0.12 },
  ]),
});

export function synthesizeFormantVowel(
  vowel = 'a',
  freq = 180,
  durationSec = 0.5,
  { sampleRate = 48000 } = {},
) {
  const sr = safeSampleRate(sampleRate);
  const n = Math.max(1, Math.round(Math.max(0, Number(durationSec) || 0) * sr));
  const f0 = clamp(Number(freq) || 180, 50, sr * 0.25);
  const key = typeof vowel === 'string' ? vowel.toLowerCase() : 'a';
  const formants = VOWEL_FORMANTS[key] || VOWEL_FORMANTS.a;

  // Band-limited glottal harmonic pulse train with gentle 5.2 Hz vibrato.
  const maxHarm = Math.max(1, Math.min(28, Math.floor((sr * 0.42) / f0)));
  const source = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const vib = 1 + 0.008 * Math.sin(TWO_PI * 5.2 * t);
    phase += (TWO_PI * f0 * vib) / sr;
    if (phase >= TWO_PI) phase -= TWO_PI;
    let s = 0;
    for (let h = 1; h <= maxHarm; h++) {
      s += Math.sin(phase * h) / Math.pow(h, 0.85);
    }
    source[i] = s / Math.sqrt(maxHarm);
  }

  const out = new Float32Array(n);
  for (let k = 0; k < formants.length; k++) {
    const { f, bw, g } = formants[k];
    if (f >= sr * 0.48) continue;
    const band = applyBiquadFilterPCM(source, {
      type: 'bandpass',
      freq: f,
      q: Math.max(0.5, f / bw),
      sampleRate: sr,
    });
    for (let i = 0; i < n; i++) out[i] += band[i] * g;
  }

  let peak = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(out[i]);
    if (a > peak) peak = a;
  }
  if (peak > EPS) {
    const gain = 0.78 / peak;
    for (let i = 0; i < n; i++) out[i] *= gain;
  }
  return fadeEdges(out, sr, 0.025, 0.04);
}

// ---------------------------------------------------------------------------
// 23. applyBitcrushPCM
// ---------------------------------------------------------------------------

export function applyBitcrushPCM(samples, { bits = 6, downsample = 4 } = {}) {
  const n = safeLen(samples);
  const out = new Float32Array(n);
  if (n === 0) return out;
  const b = clamp(Math.round(Number.isFinite(Number(bits)) ? Number(bits) : 6), 1, 24);
  const ds = Math.max(1, Math.round(Number.isFinite(Number(downsample)) ? Number(downsample) : 4));
  const step = 2 / Math.pow(2, b);

  let held = 0;
  for (let i = 0; i < n; i++) {
    if (i % ds === 0) {
      const s = clamp(safeSample(samples[i]), -1, 1);
      held = clamp(Math.round(s / step) * step, -1, 1);
    }
    out[i] = held;
  }
  return out;
}

// ---------------------------------------------------------------------------
// 24. decodeWavHeader
// ---------------------------------------------------------------------------

function readAscii(bytes, offset, len) {
  let s = '';
  for (let i = 0; i < len; i++) s += String.fromCharCode(bytes[offset + i]);
  return s;
}

export function decodeWavHeader(bytes) {
  const empty = {
    valid: false,
    audioFormat: 0,
    channels: 0,
    sampleRate: 0,
    bitsPerSample: 0,
    dataOffset: 0,
    dataBytes: 0,
    durationSec: 0,
  };
  if (!bytes) return empty;
  let u8;
  if (bytes instanceof Uint8Array) {
    u8 = bytes;
  } else if (ArrayBuffer.isView(bytes)) {
    u8 = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  } else if (bytes instanceof ArrayBuffer) {
    u8 = new Uint8Array(bytes);
  } else {
    return empty;
  }
  if (u8.byteLength < 44) return empty;
  if (readAscii(u8, 0, 4) !== 'RIFF' || readAscii(u8, 8, 4) !== 'WAVE') return empty;

  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let offset = 12;
  let hasFmt = false;
  let hasData = false;
  let audioFormat = 0;
  let channels = 0;
  let sampleRate = 0;
  let byteRate = 0;
  let bitsPerSample = 0;
  let dataOffset = 0;
  let dataBytes = 0;

  while (offset + 8 <= u8.byteLength) {
    const chunkId = readAscii(u8, offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);
    const payloadOffset = offset + 8;
    if (chunkId === 'fmt ' && chunkSize >= 16 && payloadOffset + 16 <= u8.byteLength) {
      audioFormat = view.getUint16(payloadOffset, true);
      channels = view.getUint16(payloadOffset + 2, true);
      sampleRate = view.getUint32(payloadOffset + 4, true);
      byteRate = view.getUint32(payloadOffset + 8, true);
      bitsPerSample = view.getUint16(payloadOffset + 14, true);
      hasFmt = true;
    } else if (chunkId === 'data') {
      dataOffset = payloadOffset;
      dataBytes = chunkSize;
      hasData = true;
      break;
    }
    const advance = 8 + chunkSize + (chunkSize & 1);
    if (offset + advance <= offset) break;
    offset += advance;
  }

  const valid = hasFmt
    && hasData
    && channels > 0
    && sampleRate > 0
    && bitsPerSample > 0
    && dataOffset + dataBytes <= u8.byteLength;
  if (!valid) return empty;

  const denom = byteRate > 0 ? byteRate : channels * (bitsPerSample / 8) * sampleRate;
  const durationSec = denom > 0 ? dataBytes / denom : 0;

  return {
    valid: true,
    audioFormat,
    channels,
    sampleRate,
    bitsPerSample,
    dataOffset,
    dataBytes,
    durationSec,
  };
}

// ---------------------------------------------------------------------------
// 14. renderAdaptiveCuePCM
// ---------------------------------------------------------------------------

const CUE_CONFIGS = Object.freeze({
  calm: Object.freeze({
    scale: 'hirajoshi',
    rootMidi: 62,
    bpm: 72,
    pulses: 4,
    steps: 12,
    fmRatio: 1.0,
    fmIndex: 0.9,
    padGain: 0.24,
    pluckGain: 0.36,
    percGain: 0.0,
  }),
  tension: Object.freeze({
    scale: 'phrygian',
    rootMidi: 48,
    bpm: 104,
    pulses: 5,
    steps: 16,
    fmRatio: 1.5,
    fmIndex: 2.6,
    padGain: 0.2,
    pluckGain: 0.26,
    percGain: 0.25,
  }),
  battle: Object.freeze({
    scale: 'minor',
    rootMidi: 45,
    bpm: 138,
    pulses: 7,
    steps: 16,
    fmRatio: 2.0,
    fmIndex: 3.8,
    padGain: 0.16,
    pluckGain: 0.32,
    percGain: 0.42,
  }),
  victory: Object.freeze({
    scale: 'lydian',
    rootMidi: 60,
    bpm: 124,
    pulses: 6,
    steps: 12,
    fmRatio: 2.0,
    fmIndex: 1.8,
    padGain: 0.22,
    pluckGain: 0.38,
    percGain: 0.18,
  }),
  mystery: Object.freeze({
    scale: 'insen',
    rootMidi: 53,
    bpm: 84,
    pulses: 3,
    steps: 10,
    fmRatio: 3.0,
    fmIndex: 1.4,
    padGain: 0.2,
    pluckGain: 0.34,
    percGain: 0.06,
  }),
});

function addMonoPanned(left, right, buf, startIdx, panGainL, panGainR) {
  const maxN = left.length;
  const end = Math.min(maxN, startIdx + buf.length);
  for (let i = Math.max(0, startIdx), j = Math.max(0, -startIdx); i < end; i++, j++) {
    const s = buf[j];
    left[i] += s * panGainL;
    right[i] += s * panGainR;
  }
}

export function renderAdaptiveCuePCM(
  cueId = 'calm',
  { durationSec = 2.0, sampleRate = 48000, seed = 42 } = {},
) {
  const sr = safeSampleRate(sampleRate);
  const resolved = Object.prototype.hasOwnProperty.call(CUE_CONFIGS, cueId) ? cueId : 'calm';
  const cfg = CUE_CONFIGS[resolved];
  const dur = Math.max(0.05, Number.isFinite(Number(durationSec)) ? Number(durationSec) : 2.0);
  const n = Math.max(1, Math.round(dur * sr));
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  const rng = mulberry32(seed);

  const chords = generateChordProgression({
    rootMidi: cfg.rootMidi - 12,
    scale: cfg.scale,
    bars: Math.max(2, Math.ceil(dur / 1.5)),
    seed: (seed ^ 0x9e37) >>> 0,
  });
  const melody = generateMarkovMelody({
    scale: cfg.scale,
    rootMidi: cfg.rootMidi,
    length: Math.max(8, Math.ceil((dur * cfg.bpm) / 30)),
    seed: (seed ^ 0x51a7) >>> 0,
  });
  const rhythm = generateEuclideanRhythm(cfg.pulses, cfg.steps, 0);

  // Pad / drone layer from chord progression.
  const barDur = dur / chords.length;
  for (let b = 0; b < chords.length; b++) {
    const chord = chords[b];
    const startIdx = Math.floor(b * barDur * sr);
    for (let v = 0; v < chord.freqs.length; v++) {
      const voice = synthesizeFMVoice(chord.freqs[v], barDur * 1.12, {
        sampleRate: sr,
        ratio: cfg.fmRatio,
        modIndex: cfg.fmIndex,
        attackSec: Math.min(0.18, barDur * 0.25),
        decaySec: barDur * 1.1,
      });
      const az = ((v / Math.max(1, chord.freqs.length - 1)) * 2 - 1) * 0.7;
      const pan = computeBinauralPan(az, 1.4);
      const gain = cfg.padGain / chord.freqs.length;
      addMonoPanned(left, right, voice, startIdx, pan.leftGain * gain, pan.rightGain * gain);
    }
  }

  // Melodic layer: plucked Karplus-Strong or glassy modal bar (mystery).
  const stepSec = 30 / cfg.bpm; // eighth-note grid
  const totalSteps = Math.max(1, Math.floor(dur / stepSec));
  for (let s = 0; s < totalSteps; s++) {
    if (!rhythm[s % rhythm.length]) continue;
    const ev = melody[s % melody.length];
    const noteDur = Math.min(dur - s * stepSec + 0.05, Math.max(0.28, stepSec * 2.2));
    if (noteDur <= 0.02) continue;
    const voice = resolved === 'mystery'
      ? synthesizeModalBar(ev.freq, noteDur, { sampleRate: sr, material: 'glass' })
      : synthesizeKarplusStrong(ev.freq, noteDur, {
        sampleRate: sr,
        damping: resolved === 'battle' ? 0.992 : 0.996,
        seed: (seed + s * 17) >>> 0,
      });
    const az = Math.sin(s * 0.9) * 0.65;
    const pan = computeBinauralPan(az, 1.2);
    const gain = cfg.pluckGain * ev.velocity;
    addMonoPanned(left, right, voice, Math.floor(s * stepSec * sr), pan.leftGain * gain, pan.rightGain * gain);
  }

  // Synthesized percussive pulse layer (tension / battle / victory / mystery).
  if (cfg.percGain > 0) {
    for (let s = 0; s < totalSteps; s++) {
      const hit = rhythm[s % rhythm.length];
      if (!hit && s % 4 !== 0) continue;
      const startIdx = Math.floor(s * stepSec * sr);
      const hitLen = Math.min(n - startIdx, Math.floor(0.09 * sr));
      if (hitLen <= 0) continue;
      const isKick = s % 4 === 0;
      let kickPhase = 0;
      for (let i = 0; i < hitLen; i++) {
        const t = i / sr;
        let sample;
        if (isKick) {
          const fSweep = 52 + 120 * Math.exp(-t * 42);
          kickPhase += (TWO_PI * fSweep) / sr;
          sample = Math.sin(kickPhase) * Math.exp(-t * 24);
        } else {
          sample = (rng() * 2 - 1) * Math.exp(-t * 58);
        }
        const g = cfg.percGain * (isKick ? 1.0 : 0.55) * sample;
        left[startIdx + i] += g;
        right[startIdx + i] += g;
      }
    }
  }

  // Subtle stereo chorus for calm/victory/mystery depth.
  let outL = left;
  let outR = right;
  if (resolved === 'calm' || resolved === 'mystery' || resolved === 'victory') {
    const chL = applyStereoChorusPCM(left, { sampleRate: sr, rateHz: 0.65, depthMs: 3.0, mix: 0.22 });
    const chR = applyStereoChorusPCM(right, { sampleRate: sr, rateHz: 0.65, depthMs: 3.0, mix: 0.22 });
    outL = chL.left;
    outR = chR.right;
  }

  const limL = applySoftLimiterPCM(outL, { drive: 1.0, ceiling: 0.95 });
  const limR = applySoftLimiterPCM(outR, { drive: 1.0, ceiling: 0.95 });
  fadeEdges(limL, sr, 0.01, 0.025);
  fadeEdges(limR, sr, 0.01, 0.025);
  return { left: limL, right: limR, sampleRate: sr, durationSec: n / sr, cueId: resolved };
}
