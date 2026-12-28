// Zero-dependency browser-and-Node-safe 0-mul IEEE-754 Valuation-Window RBF Pre-Filters
// and 64-bit BITBUCKET Dual-Bound Index with Phase-3 MSD Entropy Auto-Tuner.
// Ported from bahira/xeno-algebraic-jewels (MIT License).

const _f32Buf = new ArrayBuffer(4);
const _f32View = new Float32Array(_f32Buf);
const _u32View = new Uint32Array(_f32Buf);

function popcnt32(v) {
  v = v >>> 0;
  v -= (v >>> 1) & 0x55555555;
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

function float32BitsUp1Ulp(x) {
  _f32View[0] = x;
  let u = _u32View[0] & 0x7fffffff;
  if (u < 0x7f800000) u += 1; // nextafterf(|x|, +inf) in IEEE-754 monotonic bit order
  return u;
}

function ensureFloat32Array(x) {
  if (x instanceof Float32Array) return x;
  return Float32Array.from(x);
}

// --- 0-Mul Certified Valuation-Window RBF Pre-Filter ---
// Filters x where exp(-x^2) >= tau with 0 false negatives.
// mode='ieee-order' (default): exact IEEE-754 monotonic bit-order integer compare.
// mode='dyadic': pure 8-bit exponent window compare.
export function valuationRbfPrefilterF32(x, tau, opts = {}) {
  const f32 = ensureFloat32Array(x);
  const n = f32.length;
  const mode = opts.mode === 'dyadic' ? 'dyadic' : 'ieee-order';
  const keepMask = opts.outMask && opts.outMask.length >= n ? opts.outMask : new Uint8Array(n);
  if (n === 0) {
    return { keepMask, keptCount: 0, prunedCount: 0, prunedPct: 0, uCut: 0, eCut: 0, mode };
  }

  const bits = new Uint32Array(f32.buffer, f32.byteOffset, n);

  if (tau <= 0 || Number.isNaN(tau)) {
    keepMask.fill(1, 0, n);
    return { keepMask, keptCount: n, prunedCount: 0, prunedPct: 0, uCut: 0x7f800000, eCut: 0xff, mode };
  }

  let kept = 0;
  if (tau > 1) {
    // Only NaN can escape rejection (conservative 0 FN)
    for (let i = 0; i < n; i++) {
      const u = bits[i] & 0x7fffffff;
      const keep = u > 0x7f800000 ? 1 : 0;
      keepMask[i] = keep;
      kept += keep;
    }
    const pruned = n - kept;
    return { keepMask, keptCount: kept, prunedCount: pruned, prunedPct: (100 * pruned) / n, uCut: 0, eCut: 0, mode };
  }

  if (tau === 1) {
    // In IEEE-754 float64, exp(-x^2) rounds to 1.0 whenever |x| <= sqrt(eps/2) ~ 1.0537e-8.
    const epsCut = float32BitsUp1Ulp(Math.sqrt(Number.EPSILON * 0.5));
    const eEpsCut = Math.min(0xff, ((epsCut >>> 23) & 0xff) + 1);
    if (mode === 'dyadic') {
      for (let i = 0; i < n; i++) {
        const u = bits[i] & 0x7fffffff;
        const keep = (u >>> 23) < eEpsCut || u > 0x7f800000 ? 1 : 0;
        keepMask[i] = keep;
        kept += keep;
      }
    } else {
      for (let i = 0; i < n; i++) {
        const u = bits[i] & 0x7fffffff;
        const keep = u <= epsCut || u > 0x7f800000 ? 1 : 0;
        keepMask[i] = keep;
        kept += keep;
      }
    }
    const pruned = n - kept;
    return { keepMask, keptCount: kept, prunedCount: pruned, prunedPct: (100 * pruned) / n, uCut: epsCut, eCut: eEpsCut, mode };
  }

  const xt = Math.sqrt(-Math.log(tau));
  const uCut = float32BitsUp1Ulp(xt);
  const eCut = Math.min(0xff, ((uCut >>> 23) & 0xff) + 1);

  if (mode === 'dyadic') {
    for (let i = 0; i < n; i++) {
      const u = bits[i] & 0x7fffffff;
      const e = u >>> 23;
      const keep = e < eCut || u > 0x7f800000 ? 1 : 0;
      keepMask[i] = keep;
      kept += keep;
    }
  } else {
    for (let i = 0; i < n; i++) {
      const u = bits[i] & 0x7fffffff;
      const keep = u <= uCut || u > 0x7f800000 ? 1 : 0;
      keepMask[i] = keep;
      kept += keep;
    }
  }

  const pruned = n - kept;
  return {
    keepMask,
    keptCount: kept,
    prunedCount: pruned,
    prunedPct: (100 * pruned) / n,
    uCut,
    eCut,
    mode,
  };
}

// Generalized Gaussian kernel pre-filter: exp(-d^2 / (2 * sigma^2)) >= tau (0 FN).
export function valuationGaussianPrefilterF32(dist, sigma, tau, opts = {}) {
  if (!(sigma > 0) || !Number.isFinite(sigma)) {
    throw new RangeError('valuationGaussianPrefilterF32: sigma must be positive and finite');
  }
  const f32 = ensureFloat32Array(dist);
  const n = f32.length;
  const mode = opts.mode === 'dyadic' ? 'dyadic' : 'ieee-order';
  const keepMask = opts.outMask && opts.outMask.length >= n ? opts.outMask : new Uint8Array(n);
  if (n === 0) {
    return { keepMask, keptCount: 0, prunedCount: 0, prunedPct: 0, uCut: 0, eCut: 0, mode, dCut: 0 };
  }
  if (tau <= 0 || Number.isNaN(tau)) {
    keepMask.fill(1, 0, n);
    return { keepMask, keptCount: n, prunedCount: 0, prunedPct: 0, uCut: 0x7f800000, eCut: 0xff, mode, dCut: Infinity };
  }
  if (tau > 1) {
    return { ...valuationRbfPrefilterF32(f32, tau, opts), dCut: 0 };
  }
  if (tau === 1) {
    const dCut = sigma * Math.sqrt(Number.EPSILON);
    const uCut = float32BitsUp1Ulp(dCut);
    const eCut = Math.min(0xff, ((uCut >>> 23) & 0xff) + 1);
    const bits = new Uint32Array(f32.buffer, f32.byteOffset, n);
    let kept = 0;
    if (mode === 'dyadic') {
      for (let i = 0; i < n; i++) {
        const u = bits[i] & 0x7fffffff;
        const keep = (u >>> 23) < eCut || u > 0x7f800000 ? 1 : 0;
        keepMask[i] = keep; kept += keep;
      }
    } else {
      for (let i = 0; i < n; i++) {
        const u = bits[i] & 0x7fffffff;
        const keep = u <= uCut || u > 0x7f800000 ? 1 : 0;
        keepMask[i] = keep; kept += keep;
      }
    }
    const pruned = n - kept;
    return { keepMask, keptCount: kept, prunedCount: pruned, prunedPct: (100 * pruned) / n, uCut, eCut, mode, dCut };
  }

  const dCut = sigma * Math.sqrt(-2.0 * Math.log(tau));
  const uCut = float32BitsUp1Ulp(dCut);
  const eCut = Math.min(0xff, ((uCut >>> 23) & 0xff) + 1);
  const bits = new Uint32Array(f32.buffer, f32.byteOffset, n);

  let kept = 0;
  if (mode === 'dyadic') {
    for (let i = 0; i < n; i++) {
      const u = bits[i] & 0x7fffffff;
      const keep = (u >>> 23) < eCut || u > 0x7f800000 ? 1 : 0;
      keepMask[i] = keep;
      kept += keep;
    }
  } else {
    for (let i = 0; i < n; i++) {
      const u = bits[i] & 0x7fffffff;
      const keep = u <= uCut || u > 0x7f800000 ? 1 : 0;
      keepMask[i] = keep;
      kept += keep;
    }
  }

  const pruned = n - kept;
  return {
    keepMask,
    keptCount: kept,
    prunedCount: pruned,
    prunedPct: (100 * pruned) / n,
    uCut,
    eCut,
    mode,
    dCut,
  };
}

// --- 64-bit BITBUCKET Dual-Bound Index & Phase-3 MSD Entropy Auto-Tuner ---

function clampInt(v, maxVal) {
  if (v <= 0) return 0;
  if (v >= maxVal) return maxVal;
  return Math.floor(v);
}

// Encodes an SE(3) pose [qw, qx, qy, qz, tx, ty, tz] modulo q ~ -q into a 64-bit signature { hi, lo }.
// Layout: hi = [qx:11 | qy:11 | qz:10], lo = [tx:11 | ty:11 | tz:10].
export function encodePoseBitSignature64(pose, bounds = {}) {
  const tMin = bounds.tMin ?? [-10, -10, -10];
  const tMax = bounds.tMax ?? [10, 10, 10];
  let qw = pose[0], qx = pose[1], qy = pose[2], qz = pose[3];
  const norm = Math.hypot(qw, qx, qy, qz) || 1;
  qw /= norm; qx /= norm; qy /= norm; qz /= norm;
  // Canonical Z_2 sign (q ~ -q)
  if (
    qw < 0 ||
    (qw === 0 && (qx < 0 || (qx === 0 && (qy < 0 || (qy === 0 && qz < 0)))))
  ) {
    qx = -qx; qy = -qy; qz = -qz;
  }
  const qxb = clampInt((qx + 1) * 0.5 * 2048, 2047);
  const qyb = clampInt((qy + 1) * 0.5 * 2048, 2047);
  const qzb = clampInt((qz + 1) * 0.5 * 1024, 1023);
  const hi = ((qxb << 21) | (qyb << 10) | qzb) >>> 0;

  const txb = clampInt(((pose[4] - tMin[0]) / Math.max(1e-9, tMax[0] - tMin[0])) * 2048, 2047);
  const tyb = clampInt(((pose[5] - tMin[1]) / Math.max(1e-9, tMax[1] - tMin[1])) * 2048, 2047);
  const tzb = clampInt(((pose[6] - tMin[2]) / Math.max(1e-9, tMax[2] - tMin[2])) * 1024, 1023);
  const lo = ((txb << 21) | (tyb << 10) | tzb) >>> 0;

  return { hi, lo };
}

function normalizeCodePair(c) {
  if (typeof c === 'bigint') {
    const u = BigInt.asUintN(64, c);
    return { hi: Number(u >> 32n) >>> 0, lo: Number(u & 0xffffffffn) >>> 0 };
  }
  return { hi: c.hi >>> 0, lo: c.lo >>> 0 };
}

function buildBlockMeta(hiArr, loArr, start, end) {
  let andHi = 0xffffffff;
  let andLo = 0xffffffff;
  let orHi = 0;
  let orLo = 0;
  const count = end - start;
  const half = count * 0.5;
  let majHi = 0;
  let majLo = 0;

  for (let i = start; i < end; i++) {
    const h = hiArr[i];
    const l = loArr[i];
    andHi = (andHi & h) >>> 0;
    andLo = (andLo & l) >>> 0;
    orHi = (orHi | h) >>> 0;
    orLo = (orLo | l) >>> 0;
  }

  for (let b = 0; b < 32; b++) {
    const mask = (1 << b) >>> 0;
    let cH = 0;
    let cL = 0;
    for (let i = start; i < end; i++) {
      if (hiArr[i] & mask) cH++;
      if (loArr[i] & mask) cL++;
    }
    if (cH >= half) majHi = (majHi | mask) >>> 0;
    if (cL >= half) majLo = (majLo | mask) >>> 0;
  }

  let rH = 0;
  for (let i = start; i < end; i++) {
    const d = popcnt32((hiArr[i] ^ majHi) >>> 0) + popcnt32((loArr[i] ^ majLo) >>> 0);
    if (d > rH) rH = d;
  }

  return { andHi, andLo, orHi, orLo, majHi, majLo, rH };
}

export function createBitbucketIndex(codes, opts = {}) {
  const n = codes.length;
  if (n === 0) throw new RangeError('createBitbucketIndex: expected non-empty code array');
  const chunkSize = Math.max(1, Math.trunc(opts.chunkSize ?? 64));
  const superPageChunks = Math.max(1, Math.trunc(opts.superPageChunks ?? 16));
  const sortMsd = opts.sortMsd !== false;

  const pairs = new Array(n);
  for (let i = 0; i < n; i++) {
    const p = normalizeCodePair(codes[i]);
    pairs[i] = { hi: p.hi, lo: p.lo, orig: i };
  }
  if (sortMsd) {
    pairs.sort((a, b) => (a.hi !== b.hi ? a.hi - b.hi : a.lo - b.lo));
  }

  const hi = new Uint32Array(n);
  const lo = new Uint32Array(n);
  const origIndex = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    hi[i] = pairs[i].hi;
    lo[i] = pairs[i].lo;
    origIndex[i] = pairs[i].orig;
  }

  const nChunks = Math.ceil(n / chunkSize);
  const chunks = new Array(nChunks);
  for (let c = 0; c < nChunks; c++) {
    const start = c * chunkSize;
    const end = Math.min(n, start + chunkSize);
    chunks[c] = { start, end, ...buildBlockMeta(hi, lo, start, end) };
  }

  const nSp = Math.ceil(nChunks / superPageChunks);
  const superPages = new Array(nSp);
  for (let s = 0; s < nSp; s++) {
    const cStart = s * superPageChunks;
    const cEnd = Math.min(nChunks, cStart + superPageChunks);
    const start = chunks[cStart].start;
    const end = chunks[cEnd - 1].end;
    superPages[s] = { cStart, cEnd, start, end, ...buildBlockMeta(hi, lo, start, end) };
  }

  return { n, chunkSize, superPageChunks, nChunks, nSp, hi, lo, origIndex, chunks, superPages };
}

export function bitbucketEntropyCertificate(index) {
  let sumSp = 0;
  for (let s = 0; s < index.nSp; s++) {
    const sp = index.superPages[s];
    sumSp += popcnt32((sp.orHi ^ sp.andHi) >>> 0) + popcnt32((sp.orLo ^ sp.andLo) >>> 0);
  }
  let sumCk = 0;
  for (let c = 0; c < index.nChunks; c++) {
    const ck = index.chunks[c];
    sumCk += popcnt32((ck.orHi ^ ck.andHi) >>> 0) + popcnt32((ck.orLo ^ ck.andLo) >>> 0);
  }
  const avgFreeBitsSp = sumSp / index.nSp;
  const avgFreeBitsChunk = sumCk / index.nChunks;
  const deltaHBits = avgFreeBitsSp - avgFreeBitsChunk;
  const uniformFloor = Math.max(0, 64.0 - Math.log2(Math.max(1, index.nChunks)));
  const recommendBB = avgFreeBitsChunk < uniformFloor - 3.0;
  return { avgFreeBitsSp, avgFreeBitsChunk, deltaHBits, uniformFloor, recommendBB };
}

function prepBitbucketWeights(weights64) {
  if (!weights64 || weights64.length !== 64) {
    throw new RangeError('bitbucketQueryAuto: expected 64-element weight vector');
  }
  // Convention: bit b=0..31 is lo (bit b), bit b=32..63 is hi (bit b-32).
  let base = 0;
  const absLo = new Float64Array(32);
  const absHi = new Float64Array(32);
  const wLo = new Float64Array(32);
  const wHi = new Float64Array(32);
  let targetLo = 0;
  let targetHi = 0;
  const allAbs = [];

  for (let b = 0; b < 32; b++) {
    const wl = Number(weights64[b]);
    const wh = Number(weights64[32 + b]);
    wLo[b] = wl;
    wHi[b] = wh;
    const al = Math.abs(wl);
    const ah = Math.abs(wh);
    absLo[b] = al;
    absHi[b] = ah;
    allAbs.push(al, ah);
    if (wl >= 0) { base += wl; targetLo = (targetLo | (1 << b)) >>> 0; }
    if (wh >= 0) { base += wh; targetHi = (targetHi | (1 << b)) >>> 0; }
  }
  allAbs.sort((a, b) => a - b); // ascending |w|
  const prefixAbs = new Float64Array(65);
  for (let i = 0; i < 64; i++) prefixAbs[i + 1] = prefixAbs[i] + allAbs[i];

  return { base, wLo, wHi, absLo, absHi, targetLo, targetHi, prefixAbs };
}

function scoreCode(prep, h, l) {
  let s = 0;
  for (let b = 0; b < 32; b++) {
    const m = (1 << b) >>> 0;
    if (l & m) s += prep.wLo[b];
    if (h & m) s += prep.wHi[b];
  }
  return s;
}

function blockDualUpperBound(blk, prep) {
  // 1. Bitmask AND/OR upper bound
  let ubBitmask = 0;
  for (let b = 0; b < 32; b++) {
    const m = (1 << b) >>> 0;
    const wl = prep.wLo[b];
    if (wl >= 0) { if (blk.orLo & m) ubBitmask += wl; }
    else { if (blk.andLo & m) ubBitmask += wl; }
    const wh = prep.wHi[b];
    if (wh >= 0) { if (blk.orHi & m) ubBitmask += wh; }
    else { if (blk.andHi & m) ubBitmask += wh; }
  }

  // 2. Disagree upper bound from majority centroid & Hamming radius
  const diffLo = (blk.majLo ^ prep.targetLo) >>> 0;
  const diffHi = (blk.majHi ^ prep.targetHi) >>> 0;
  const dist = popcnt32(diffLo) + popcnt32(diffHi);
  const minDisagree = Math.max(0, dist - blk.rH);
  const ubDisagree = prep.base - prep.prefixAbs[minDisagree];

  return ubBitmask < ubDisagree ? ubBitmask : ubDisagree;
}

export function bitbucketQueryAuto(index, weights64, opts = {}) {
  const beta = opts.beta ?? 1.0;
  const deltaCut = opts.deltaCut ?? 32.0;
  const forceMode = opts.forceMode ?? 'auto';
  const prep = prepBitbucketWeights(weights64);
  const entropyCert = bitbucketEntropyCertificate(index);
  const useBB = forceMode === 'bb' ? true : (forceMode === 'scan' ? false : entropyCert.recommendBB);

  if (!useBB) {
    let bestScore = -Infinity;
    let bestPos = 0;
    for (let i = 0; i < index.n; i++) {
      const s = scoreCode(prep, index.hi[i], index.lo[i]);
      if (s > bestScore) { bestScore = s; bestPos = i; }
    }
    const cutoff = deltaCut > 0 && beta > 0 ? bestScore - deltaCut / beta : -Infinity;
    let w = 0;
    for (let i = 0; i < index.n; i++) {
      const s = scoreCode(prep, index.hi[i], index.lo[i]);
      if (s >= cutoff) w += Math.exp(beta * (s - bestScore));
    }
    return {
      bestIdx: index.origIndex[bestPos],
      maxScore: bestScore,
      logZ: w > 0 ? beta * bestScore + Math.log(w) : beta * bestScore,
      chunksOpened: index.nChunks,
      chunksTotal: index.nChunks,
      usedBB: false,
      entropyCert,
    };
  }

  // Dual-bound branch-and-bound: Pass 1 (exact argmax), Pass 2 (exact truncated logZ)
  const chunkUb = new Float64Array(index.nChunks);
  const order = new Int32Array(index.nChunks);
  for (let c = 0; c < index.nChunks; c++) {
    chunkUb[c] = blockDualUpperBound(index.chunks[c], prep);
    order[c] = c;
  }
  order.sort((a, b) => chunkUb[b] - chunkUb[a]);

  let bestScore = -Infinity;
  let bestPos = 0;
  let chunksOpened = 0;
  for (let k = 0; k < index.nChunks; k++) {
    const c = order[k];
    if (chunkUb[c] < bestScore - 1e-12) break;
    chunksOpened++;
    const ck = index.chunks[c];
    for (let i = ck.start; i < ck.end; i++) {
      const s = scoreCode(prep, index.hi[i], index.lo[i]);
      if (s > bestScore) { bestScore = s; bestPos = i; }
    }
  }

  const cutoff = deltaCut > 0 && beta > 0 ? bestScore - deltaCut / beta : -Infinity;
  let w = 0;
  for (let k = 0; k < index.nChunks; k++) {
    const c = order[k];
    if (chunkUb[c] < cutoff - 1e-12) break;
    const ck = index.chunks[c];
    for (let i = ck.start; i < ck.end; i++) {
      const s = scoreCode(prep, index.hi[i], index.lo[i]);
      if (s >= cutoff) w += Math.exp(beta * (s - bestScore));
    }
  }

  return {
    bestIdx: index.origIndex[bestPos],
    maxScore: bestScore,
    logZ: w > 0 ? beta * bestScore + Math.log(w) : beta * bestScore,
    chunksOpened,
    chunksTotal: index.nChunks,
    usedBB: true,
    entropyCert,
  };
}
