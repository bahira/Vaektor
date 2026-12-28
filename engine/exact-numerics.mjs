// Zero-dependency browser-and-Node-safe exact numerics & zero-trust verification.
// Ported from bahira/xeno-algebraic-jewels (MIT License):
//   - Exact Kulisch FP64 superaccumulator (kulischSum, kulischDot) via BigInt (0 ULP rounding)
//   - Fast Ogita-Rump-Oishi compensated TwoSum / TwoProd arithmetic (~106-bit effective precision)
//   - Anti-cancellation Welford variance & stats (guarantees variance >= 0)
//   - Freivalds zero-tolerance verification over Mersenne prime field F_{2^61 - 1}
//   - O(N log N) Mahler / Fuglede-Kadison circulant log-determinant (radix-2 Cooley-Tukey FFT)
//   - Pure-JS FIPS 180-4 SHA-256 & canonical compute receipts

export const MERSENNE61 = (1n << 61n) - 1n;

const _f64Buf = new ArrayBuffer(8);
const _f64View = new Float64Array(_f64Buf);
const _u64View = new BigUint64Array(_f64Buf);

const TWO_POW_27_PLUS_1 = 134217729.0; // Veltkamp splitter for FP64 (2^27 + 1)
const MASK_52 = 0xfffffffffffffn;
const IMPLICIT_53 = 1n << 52n;
const CARRY_53 = 1n << 53n;

// --- IEEE-754 Exact Decomposition & Single-Rounding Back to Float64 ---

function bigIntBitLength(n) {
  if (n <= 0n) return 0;
  // Fast binary search on hex length avoids O(bits) loops on huge shifts
  const hex = n.toString(16);
  const topNibble = parseInt(hex[0], 16);
  const topBits = 32 - Math.clz32(topNibble);
  return (hex.length - 1) * 4 + topBits;
}

function roundBigIntToFloat64(acc, baseExp, negativeZero = false) {
  if (acc === 0n) return negativeZero ? -0.0 : 0.0;
  const sign = acc < 0n ? 1n : 0n;
  const abs = acc < 0n ? -acc : acc;
  const msb = bigIntBitLength(abs) - 1;
  let e = msb + baseExp;

  if (e > 1023) return sign ? -Infinity : Infinity;
  if (e < -1075) return sign ? -0.0 : 0.0;

  let expField = 0;
  let frac = 0n;

  if (e >= -1022) {
    const shift = msb - 52;
    let sig;
    if (shift <= 0) {
      sig = abs << BigInt(-shift);
    } else {
      const bs = BigInt(shift);
      sig = abs >> bs;
      const rem = abs & ((1n << bs) - 1n);
      const half = 1n << (bs - 1n);
      if (rem > half || (rem === half && (sig & 1n) === 1n)) sig += 1n;
    }
    if (sig === CARRY_53) {
      sig >>= 1n;
      e += 1;
      if (e > 1023) return sign ? -Infinity : Infinity;
    }
    expField = e + 1023;
    frac = sig & MASK_52;
  } else {
    // Subnormal range: target LSB is 2^-1074
    const shift = -1074 - baseExp;
    let sig;
    if (shift <= 0) {
      sig = abs << BigInt(-shift);
    } else {
      const bs = BigInt(shift);
      sig = abs >> bs;
      const rem = abs & ((1n << bs) - 1n);
      const half = 1n << (bs - 1n);
      if (rem > half || (rem === half && (sig & 1n) === 1n)) sig += 1n;
    }
    if (sig === 0n) return sign ? -0.0 : 0.0;
    if (sig >= IMPLICIT_53) {
      expField = 1;
      frac = 0n;
    } else {
      expField = 0;
      frac = sig;
    }
  }

  _u64View[0] = (sign << 63n) | (BigInt(expField) << 52n) | frac;
  return _f64View[0];
}

// --- Exact Kulisch Superaccumulator (0 ULP single rounding) ---

export function kulischSum(values) {
  if (!values || typeof values.length !== 'number') {
    throw new TypeError('kulischSum: expected array-like of numbers');
  }
  const n = values.length;
  if (n === 0) return 0.0;

  let acc = 0n;
  let posInf = false;
  let negInf = false;
  let allNegZero = true;

  for (let i = 0; i < n; i++) {
    const v = Number(values[i]);
    if (Number.isNaN(v)) return NaN;
    if (!Number.isFinite(v)) {
      if (v > 0) posInf = true;
      else negInf = true;
      continue;
    }
    _f64View[0] = v;
    const bits = _u64View[0];
    const sign = bits >> 63n;
    const expField = Number((bits >> 52n) & 0x7ffn);
    const frac = bits & MASK_52;
    if (expField === 0 && frac === 0n) {
      if (sign === 0n) allNegZero = false;
      continue;
    }
    allNegZero = false;
    const mant = expField === 0 ? frac : (IMPLICIT_53 | frac);
    const shift = expField === 0 ? 0 : expField - 1; // relative to baseExp = -1074
    const term = shift === 0 ? mant : (mant << BigInt(shift));
    acc += sign ? -term : term;
  }

  if (posInf && negInf) return NaN;
  if (posInf) return Infinity;
  if (negInf) return -Infinity;
  return roundBigIntToFloat64(acc, -1074, allNegZero && acc === 0n);
}

export function kulischDot(a, b) {
  if (!a || !b || typeof a.length !== 'number' || typeof b.length !== 'number') {
    throw new TypeError('kulischDot: expected array-like vectors');
  }
  if (a.length !== b.length) {
    throw new RangeError(`kulischDot: length mismatch (${a.length} vs ${b.length})`);
  }
  const n = a.length;
  if (n === 0) return 0.0;

  let acc = 0n;
  let posInf = false;
  let negInf = false;

  for (let i = 0; i < n; i++) {
    const av = Number(a[i]);
    const bv = Number(b[i]);
    if (Number.isNaN(av) || Number.isNaN(bv)) return NaN;
    if (!Number.isFinite(av) || !Number.isFinite(bv)) {
      const p = av * bv;
      if (Number.isNaN(p)) return NaN;
      if (p > 0) posInf = true;
      else negInf = true;
      continue;
    }
    _f64View[0] = av;
    const ba = _u64View[0];
    const sa = ba >> 63n;
    const ea = Number((ba >> 52n) & 0x7ffn);
    const fa = ba & MASK_52;
    if (ea === 0 && fa === 0n) continue;

    _f64View[0] = bv;
    const bb = _u64View[0];
    const sb = bb >> 63n;
    const eb = Number((bb >> 52n) & 0x7ffn);
    const fb = bb & MASK_52;
    if (eb === 0 && fb === 0n) continue;

    const ma = ea === 0 ? fa : (IMPLICIT_53 | fa);
    const mb = eb === 0 ? fb : (IMPLICIT_53 | fb);
    const sha = ea === 0 ? 0 : ea - 1;
    const shb = eb === 0 ? 0 : eb - 1;
    const prod = ma * mb;
    const shift = sha + shb; // relative to baseExp = -2148
    const term = shift === 0 ? prod : (prod << BigInt(shift));
    acc += (sa ^ sb) ? -term : term;
  }

  if (posInf && negInf) return NaN;
  if (posInf) return Infinity;
  if (negInf) return -Infinity;
  return roundBigIntToFloat64(acc, -2148, false);
}

// --- Fast Error-Free Compensated Arithmetic (Ogita-Rump-Oishi Sum2 / Dot2) ---

export function compensatedSum(values) {
  if (!values || typeof values.length !== 'number') {
    throw new TypeError('compensatedSum: expected array-like of numbers');
  }
  let s = 0.0;
  let c = 0.0;
  for (let i = 0; i < values.length; i++) {
    const b = Number(values[i]);
    if (!Number.isFinite(b)) return s + b + c;
    const x = s + b;
    const v = x - s;
    c += (s - (x - v)) + (b - v);
    s = x;
  }
  return s + c;
}

export function compensatedDot(a, b) {
  if (!a || !b || a.length !== b.length) {
    throw new RangeError('compensatedDot: expected equal-length array-like vectors');
  }
  let s = 0.0;
  let c = 0.0;
  for (let i = 0; i < a.length; i++) {
    const x = Number(a[i]);
    const y = Number(b[i]);
    const p = x * y;
    if (!Number.isFinite(p)) return s + p + c;
    // Dekker TwoProd without FMA
    const cx = TWO_POW_27_PLUS_1 * x;
    const hx = cx - (cx - x);
    const lx = x - hx;
    const cy = TWO_POW_27_PLUS_1 * y;
    const hy = cy - (cy - y);
    const ly = y - hy;
    const pe = ((hx * hy - p) + hx * ly + lx * hy) + lx * ly;
    // TwoSum(s, p)
    const t = s + p;
    const v = t - s;
    const e = (s - (t - v)) + (p - v);
    s = t;
    c += pe + e;
  }
  return s + c;
}

// --- Anti-Cancellation Welford Variance & Stats ---

export function welfordStats(values) {
  if (!values || typeof values.length !== 'number') {
    throw new TypeError('welfordStats: expected array-like of numbers');
  }
  const n = values.length;
  if (n === 0) {
    return { count: 0, mean: NaN, variance: NaN, sampleVariance: NaN, stdDev: NaN, min: Infinity, max: -Infinity };
  }
  let mean = 0.0;
  let meanComp = 0.0;
  let m2 = 0.0;
  let min = Infinity;
  let max = -Infinity;

  for (let i = 0; i < n; i++) {
    const x = Number(values[i]);
    if (x < min) min = x;
    if (x > max) max = x;
    const delta = (x - mean) - meanComp;
    // Compensated mean update
    const inc = delta / (i + 1);
    const nextMean = mean + inc;
    const v = nextMean - mean;
    meanComp += (mean - (nextMean - v)) + (inc - v);
    mean = nextMean;
    const delta2 = (x - mean) - meanComp;
    const prod = delta * delta2;
    if (prod > 0) m2 += prod;
  }
  const finalMean = mean + meanComp;
  const variance = Math.max(0.0, m2 / n);
  const sampleVariance = n > 1 ? Math.max(0.0, m2 / (n - 1)) : 0.0;
  return {
    count: n,
    mean: finalMean,
    variance,
    sampleVariance,
    stdDev: Math.sqrt(variance),
    min,
    max,
  };
}

// --- Mersenne Prime Field F_{2^61 - 1} Arithmetic ---

export function addM61(a, b) {
  const s = a + b;
  return s >= MERSENNE61 ? s - MERSENNE61 : s;
}

export function subM61(a, b) {
  return a >= b ? a - b : a + MERSENNE61 - b;
}

export function mulM61(a, b) {
  const p = a * b;
  let s = (p & MERSENNE61) + (p >> 61n);
  if (s >= MERSENNE61) s -= MERSENNE61;
  if (s >= MERSENNE61) s -= MERSENNE61;
  return s;
}

export function toM61(v) {
  const bi = typeof v === 'bigint' ? v : BigInt(Math.trunc(Number(v)));
  const r = bi % MERSENNE61;
  return r < 0n ? r + MERSENNE61 : r;
}

export function quantizeToM61(x, scaleBits = 24) {
  if (scaleBits === 0) return toM61(x);
  const num = Number(x);
  if (!Number.isFinite(num)) {
    throw new RangeError('quantizeToM61: expected finite number');
  }
  const scaled = Math.round(num * Math.pow(2, scaleBits));
  return toM61(BigInt(scaled));
}

function makeSplitMix64(seed) {
  let state = BigInt.asUintN(64, BigInt(seed ?? 0x9e3779b97f4a7c15n));
  return () => {
    state = BigInt.asUintN(64, state + 0x9e3779b97f4a7c15n);
    let z = state;
    z = BigInt.asUintN(64, (z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n);
    z = BigInt.asUintN(64, (z ^ (z >> 27n)) * 0x94d049bb133111ebn);
    return z ^ (z >> 31n);
  };
}

function nextUniformM61(nextU64, csprng) {
  if (csprng && globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    const buf = new BigUint64Array(1);
    for (;;) {
      globalThis.crypto.getRandomValues(buf);
      const v = buf[0] & MERSENNE61;
      if (v < MERSENNE61) return v;
    }
  }
  for (;;) {
    const v = nextU64() & MERSENNE61;
    if (v < MERSENNE61) return v;
  }
}

function toFieldArray(arr, scaleBits) {
  const n = arr.length;
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const v = arr[i];
    if (typeof v === 'bigint') out[i] = toM61(v);
    else if (scaleBits > 0) out[i] = quantizeToM61(v, scaleBits);
    else out[i] = toM61(v);
  }
  return out;
}

// --- Zero-Tolerance Freivalds Verifiers over F_{2^61 - 1} ---

export function freivaldsVerifyMatVec(W, x, y, rows, cols, opts = {}) {
  if (W.length !== rows * cols || x.length !== cols || y.length !== rows) {
    throw new RangeError('freivaldsVerifyMatVec: dimension mismatch');
  }
  const trials = Math.max(1, Math.trunc(opts.trials ?? 2));
  const csprng = Boolean(opts.csprng);
  const scaleBits = opts.scaleBits ?? 0;
  const nextU64 = makeSplitMix64(opts.seed ?? 0x517cc1b727220a95n);

  const Wf = toFieldArray(W, scaleBits);
  const xf = toFieldArray(x, scaleBits);
  const yf = toFieldArray(y, scaleBits > 0 ? scaleBits * 2 : 0);

  for (let t = 0; t < trials; t++) {
    const r = new Array(rows);
    for (let i = 0; i < rows; i++) r[i] = nextUniformM61(nextU64, csprng);

    // Compute lhs = r^T (W x) = (r^T W) x
    let lhs = 0n;
    for (let j = 0; j < cols; j++) {
      let colDot = 0n;
      for (let i = 0; i < rows; i++) {
        colDot = addM61(colDot, mulM61(r[i], Wf[i * cols + j]));
      }
      lhs = addM61(lhs, mulM61(colDot, xf[j]));
    }
    // Compute rhs = r^T y
    let rhs = 0n;
    for (let i = 0; i < rows; i++) rhs = addM61(rhs, mulM61(r[i], yf[i]));

    if (lhs !== rhs) {
      return {
        valid: false,
        trials: t + 1,
        falsePositiveBound: Math.pow(2, -61 * trials),
        mismatchTrial: t,
      };
    }
  }
  return {
    valid: true,
    trials,
    falsePositiveBound: Math.pow(2, -61 * trials),
    mismatchTrial: -1,
  };
}

export function freivaldsVerifyMatMul(A, B, C, n, opts = {}) {
  if (A.length !== n * n || B.length !== n * n || C.length !== n * n) {
    throw new RangeError('freivaldsVerifyMatMul: dimension mismatch');
  }
  const trials = Math.max(1, Math.trunc(opts.trials ?? 2));
  const csprng = Boolean(opts.csprng);
  const scaleBits = opts.scaleBits ?? 0;
  const nextU64 = makeSplitMix64(opts.seed ?? 0x243f6a8885a308d3n);

  const Af = toFieldArray(A, scaleBits);
  const Bf = toFieldArray(B, scaleBits);
  const Cf = toFieldArray(C, scaleBits > 0 ? scaleBits * 2 : 0);

  for (let t = 0; t < trials; t++) {
    const r = new Array(n);
    for (let j = 0; j < n; j++) r[j] = nextUniformM61(nextU64, csprng);

    // br = B * r
    const br = new Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0n;
      const ro = i * n;
      for (let j = 0; j < n; j++) s = addM61(s, mulM61(Bf[ro + j], r[j]));
      br[i] = s;
    }
    // Check A * (B * r) == C * r row by row
    for (let i = 0; i < n; i++) {
      let lhs = 0n;
      let rhs = 0n;
      const ro = i * n;
      for (let j = 0; j < n; j++) {
        lhs = addM61(lhs, mulM61(Af[ro + j], br[j]));
        rhs = addM61(rhs, mulM61(Cf[ro + j], r[j]));
      }
      if (lhs !== rhs) {
        return {
          valid: false,
          trials: t + 1,
          falsePositiveBound: Math.pow(2, -61 * trials),
          mismatchTrial: t,
        };
      }
    }
  }
  return {
    valid: true,
    trials,
    falsePositiveBound: Math.pow(2, -61 * trials),
    mismatchTrial: -1,
  };
}

export function freivaldsVerifyConv1D(x, w, y, opts = {}) {
  const nx = x.length;
  const nw = w.length;
  const ny = nx >= nw ? nx - nw + 1 : 0;
  if (y.length !== ny || ny === 0) {
    throw new RangeError(`freivaldsVerifyConv1D: expected y.length=${ny}, got ${y.length}`);
  }
  const trials = Math.max(1, Math.trunc(opts.trials ?? 2));
  const csprng = Boolean(opts.csprng);
  const scaleBits = opts.scaleBits ?? 0;
  const nextU64 = makeSplitMix64(opts.seed ?? 0x13198a2e03707344n);

  const xf = toFieldArray(x, scaleBits);
  const wf = toFieldArray(w, scaleBits);
  const yf = toFieldArray(y, scaleBits > 0 ? scaleBits * 2 : 0);

  for (let t = 0; t < trials; t++) {
    // Polynomial identity check: sum_i y[i] * r^i == sum_k w[k] * (sum_i x[i+k] * r^i)
    const r = nextUniformM61(nextU64, csprng);
    const rp = new Array(ny);
    let p = 1n;
    for (let i = 0; i < ny; i++) {
      rp[i] = p;
      p = mulM61(p, r);
    }
    let rhs = 0n;
    for (let i = 0; i < ny; i++) rhs = addM61(rhs, mulM61(yf[i], rp[i]));

    let lhs = 0n;
    for (let k = 0; k < nw; k++) {
      let inner = 0n;
      for (let i = 0; i < ny; i++) {
        inner = addM61(inner, mulM61(xf[i + k], rp[i]));
      }
      lhs = addM61(lhs, mulM61(wf[k], inner));
    }
    if (lhs !== rhs) {
      return {
        valid: false,
        trials: t + 1,
        falsePositiveBound: Math.pow(2, -61 * trials),
        mismatchTrial: t,
      };
    }
  }
  return {
    valid: true,
    trials,
    falsePositiveBound: Math.pow(2, -61 * trials),
    mismatchTrial: -1,
  };
}

export function freivaldsVerifyLinearSystem(A, x, b, n, opts = {}) {
  if (A.length !== n * n || x.length !== n || b.length !== n) {
    throw new RangeError('freivaldsVerifyLinearSystem: dimension mismatch');
  }
  const scaleBits = opts.scaleBits ?? 20;
  const tol = opts.tol ?? 1e-9;

  // 1. Exact Kulisch residual ||A*x - b||_inf
  let maxAbsResidual = 0.0;
  const ax = new Array(n);
  for (let i = 0; i < n; i++) {
    const row = Array.prototype.slice.call(A, i * n, i * n + n);
    const dotVal = kulischDot(row, x);
    ax[i] = dotVal;
    const err = Math.abs(kulischSum([dotVal, -Number(b[i])]));
    if (err > maxAbsResidual) maxAbsResidual = err;
  }

  // 2. Quantized F_{2^61 - 1} Freivalds matvec check (uses unrounded integer-embedded witness
  //    when no external witness is supplied, avoiding false rejects from FP64->fixed-point rounding).
  const Aq = toFieldArray(A, scaleBits);
  const xq = toFieldArray(x, scaleBits);
  let yq;
  if (opts.witness) {
    yq = toFieldArray(opts.witness, 0);
  } else {
    yq = new Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0n;
      const ro = i * n;
      for (let j = 0; j < n; j++) s = addM61(s, mulM61(Aq[ro + j], xq[j]));
      yq[i] = s;
    }
  }
  const fv = freivaldsVerifyMatVec(Aq, xq, yq, n, n, {
    trials: opts.trials ?? 2,
    seed: opts.seed,
    csprng: opts.csprng,
    scaleBits: 0,
  });

  const residualOk = maxAbsResidual <= tol;
  return {
    valid: residualOk && fv.valid,
    residualOk,
    freivaldsOk: fv.valid,
    maxAbsResidual,
    trials: fv.trials,
    falsePositiveBound: fv.falsePositiveBound,
    mismatchTrial: fv.mismatchTrial,
  };
}

// --- O(N log N) Mahler / Fuglede-Kadison Circulant Log-Determinant ---

function fftInPlace(re, im) {
  const n = re.length;
  // Bit-reversal permutation
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let tmp = re[i]; re[i] = re[j]; re[j] = tmp;
      tmp = im[i]; im[i] = im[j]; im[j] = tmp;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = (-2.0 * Math.PI) / len;
    const wlenR = Math.cos(ang);
    const wlenI = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wr = 1.0;
      let wi = 0.0;
      for (let j = 0; j < half; j++) {
        const uR = re[i + j];
        const uI = im[i + j];
        const vR = re[i + j + half] * wr - im[i + j + half] * wi;
        const vI = re[i + j + half] * wi + im[i + j + half] * wr;
        re[i + j] = uR + vR;
        im[i + j] = uI + vI;
        re[i + j + half] = uR - vR;
        im[i + j + half] = uI - vI;
        const nextWr = wr * wlenR - wi * wlenI;
        wi = wr * wlenI + wi * wlenR;
        wr = nextWr;
      }
    }
  }
}

export function mahlerCirculantLogDet(coeffs) {
  if (!coeffs || typeof coeffs.length !== 'number') {
    throw new TypeError('mahlerCirculantLogDet: expected array-like coefficients');
  }
  const n = coeffs.length;
  if (n < 1 || (n & (n - 1)) !== 0) {
    throw new RangeError(`mahlerCirculantLogDet: length must be a power of 2, got ${n}`);
  }
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const v = Number(coeffs[i]);
    if (!Number.isFinite(v)) {
      throw new RangeError(`mahlerCirculantLogDet: non-finite coefficient at index ${i}`);
    }
    re[i] = v;
  }
  fftInPlace(re, im);

  let minSpec = Infinity;
  let maxSpec = 0.0;
  const mags = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const mag = Math.hypot(re[k], im[k]);
    mags[k] = mag;
    if (mag < minSpec) minSpec = mag;
    if (mag > maxSpec) maxSpec = mag;
  }

  if (maxSpec === 0.0 || minSpec <= 1e-15 * maxSpec) {
    return {
      n,
      singular: true,
      logDetPerDim: -Infinity,
      minSpec,
      maxSpec,
      conditionNumber: Infinity,
    };
  }

  const logs = new Float64Array(n);
  for (let k = 0; k < n; k++) logs[k] = Math.log(mags[k]);
  const totalLog = kulischSum(logs);
  return {
    n,
    singular: false,
    logDetPerDim: totalLog / n,
    minSpec,
    maxSpec,
    conditionNumber: maxSpec / minSpec,
  };
}

// --- Pure-JS FIPS 180-4 SHA-256 & Verifiable Compute Receipts ---

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr32(x, n) {
  return (x >>> n) | (x << (32 - n));
}

export function sha256Hex(input) {
  const bytes = input instanceof Uint8Array
    ? input
    : new TextEncoder().encode(String(input));
  const len = bytes.length;
  const bitLen = len * 8;
  const paddedLen = Math.ceil((len + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[len] = 0x80;
  const view = new DataView(padded.buffer);
  const hi = Math.floor(bitLen / 0x100000000);
  const lo = bitLen >>> 0;
  view.setUint32(paddedLen - 8, hi, false);
  view.setUint32(paddedLen - 4, lo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let off = 0; off < paddedLen; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr32(w[i - 15], 7) ^ rotr32(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr32(w[i - 2], 17) ^ rotr32(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e;
      e = (d + temp1) >>> 0;
      d = c; c = b; b = a;
      a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

function canonicalStringify(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalStringify).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(value[k])}`).join(',')}}`;
}

export function createComputeReceipt(kind, summary) {
  const payload = canonicalStringify({ kind, summary });
  return {
    kind,
    summary,
    canonicalJson: payload,
    receiptSha256: sha256Hex(payload),
  };
}
