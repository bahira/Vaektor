// Pure isomorphic ESM SHA-256, SHA-512, RFC 8032 Ed25519, and verifiable SE(3) receipts.
// Zero external dependencies, zero node: built-ins. Runnable in browsers, Node, Deno, and workers.

const U32_MASK = 0xffffffff;
const U64_MASK = 0xffffffffffffffffn;

// --- UTF-8 & Hex helpers (pure JS, no Buffer/TextEncoder dependency) ---

export function utf8Encode(str) {
  const s = String(str);
  const out = [];
  for (let i = 0; i < s.length; i++) {
    let code = s.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < s.length) {
      const next = s.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i++;
      } else {
        code = 0xfffd;
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      code = 0xfffd;
    }

    if (code <= 0x7f) {
      out.push(code);
    } else if (code <= 0x7ff) {
      out.push(0xc0 | (code >>> 6), 0x80 | (code & 0x3f));
    } else if (code <= 0xffff) {
      out.push(
        0xe0 | (code >>> 12),
        0x80 | ((code >>> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    } else {
      out.push(
        0xf0 | (code >>> 18),
        0x80 | ((code >>> 12) & 0x3f),
        0x80 | ((code >>> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    }
  }
  return Uint8Array.from(out);
}

function toBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (typeof input === 'string') return utf8Encode(input);
  if (ArrayBuffer.isView(input)) {
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  throw new TypeError('Expected Uint8Array, ArrayBuffer, or string');
}

function bytesToHex(bytes) {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function hexToBytes(hex, expectedLen = null) {
  if (typeof hex !== 'string') {
    throw new TypeError('Expected hex string');
  }
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) {
    throw new RangeError('Invalid hex string');
  }
  const len = hex.length / 2;
  if (expectedLen !== null && len !== expectedLen) {
    throw new RangeError(`Expected ${expectedLen}-byte hex string (${expectedLen * 2} chars), got ${hex.length}`);
  }
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function isHexString(value, expectedChars) {
  return typeof value === 'string' && value.length === expectedChars && /^[0-9a-fA-F]+$/.test(value);
}

function concatBytes(...arrays) {
  let total = 0;
  for (let i = 0; i < arrays.length; i++) total += arrays[i].length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (let i = 0; i < arrays.length; i++) {
    out.set(arrays[i], offset);
    offset += arrays[i].length;
  }
  return out;
}

// --- FIPS 180-4 SHA-256 ---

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

export function sha256Bytes(bytesInput) {
  const bytes = toBytes(bytesInput);
  const len = bytes.length;
  const bitLen = BigInt(len) * 8n;
  const paddedLen = Math.ceil((len + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[len] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Number((bitLen >> 32n) & 0xffffffffn), false);
  view.setUint32(paddedLen - 4, Number(bitLen & 0xffffffffn), false);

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

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0 & U32_MASK, false);
  outView.setUint32(4, h1 & U32_MASK, false);
  outView.setUint32(8, h2 & U32_MASK, false);
  outView.setUint32(12, h3 & U32_MASK, false);
  outView.setUint32(16, h4 & U32_MASK, false);
  outView.setUint32(20, h5 & U32_MASK, false);
  outView.setUint32(24, h6 & U32_MASK, false);
  outView.setUint32(28, h7 & U32_MASK, false);
  return out;
}

export function sha256Hex(input) {
  return bytesToHex(sha256Bytes(input));
}

// --- FIPS 180-4 SHA-512 (exact 64-bit BigInt) ---

const SHA512_K = [
  0x428a2f98d728ae22n, 0x7137449123ef65cdn, 0xb5c0fbcfec4d3b2fn, 0xe9b5dba58189dbbcn,
  0x3956c25bf348b538n, 0x59f111f1b605d019n, 0x923f82a4af194f9bn, 0xab1c5ed5da6d8118n,
  0xd807aa98a3030242n, 0x12835b0145706fben, 0x243185be4ee4b28cn, 0x550c7dc3d5ffb4e2n,
  0x72be5d74f27b896fn, 0x80deb1fe3b1696b1n, 0x9bdc06a725c71235n, 0xc19bf174cf692694n,
  0xe49b69c19ef14ad2n, 0xefbe4786384f25e3n, 0x0fc19dc68b8cd5b5n, 0x240ca1cc77ac9c65n,
  0x2de92c6f592b0275n, 0x4a7484aa6ea6e483n, 0x5cb0a9dcbd41fbd4n, 0x76f988da831153b5n,
  0x983e5152ee66dfabn, 0xa831c66d2db43210n, 0xb00327c898fb213fn, 0xbf597fc7beef0ee4n,
  0xc6e00bf33da88fc2n, 0xd5a79147930aa725n, 0x06ca6351e003826fn, 0x142929670a0e6e70n,
  0x27b70a8546d22ffcn, 0x2e1b21385c26c926n, 0x4d2c6dfc5ac42aedn, 0x53380d139d95b3dfn,
  0x650a73548baf63den, 0x766a0abb3c77b2a8n, 0x81c2c92e47edaee6n, 0x92722c851482353bn,
  0xa2bfe8a14cf10364n, 0xa81a664bbc423001n, 0xc24b8b70d0f89791n, 0xc76c51a30654be30n,
  0xd192e819d6ef5218n, 0xd69906245565a910n, 0xf40e35855771202an, 0x106aa07032bbd1b8n,
  0x19a4c116b8d2d0c8n, 0x1e376c085141ab53n, 0x2748774cdf8eeb99n, 0x34b0bcb5e19b48a8n,
  0x391c0cb3c5c95a63n, 0x4ed8aa4ae3418acbn, 0x5b9cca4f7763e373n, 0x682e6ff3d6b2b8a3n,
  0x748f82ee5defb2fcn, 0x78a5636f43172f60n, 0x84c87814a1f0ab72n, 0x8cc702081a6439ecn,
  0x90befffa23631e28n, 0xa4506cebde82bde9n, 0xbef9a3f7b2c67915n, 0xc67178f2e372532bn,
  0xca273eceea26619cn, 0xd186b8c721c0c207n, 0xeada7dd6cde0eb1en, 0xf57d4f7fee6ed178n,
  0x06f067aa72176fban, 0x0a637dc5a2c898a6n, 0x113f9804bef90daen, 0x1b710b35131c471bn,
  0x28db77f523047d84n, 0x32caab7b40c72493n, 0x3c9ebe0a15c9bebcn, 0x431d67c49c100d4cn,
  0x4cc5d4becb3e42b6n, 0x597f299cfc657e2an, 0x5fcb6fab3ad6faecn, 0x6c44198c4a475817n,
];

function rotr64(x, n) {
  return ((x >> n) | (x << (64n - n))) & U64_MASK;
}

export function sha512Bytes(bytesInput) {
  const bytes = toBytes(bytesInput);
  const len = bytes.length;
  const bitLen = BigInt(len) * 8n;
  const paddedLen = Math.ceil((len + 17) / 128) * 128;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[len] = 0x80;
  const view = new DataView(padded.buffer);
  view.setBigUint64(paddedLen - 16, bitLen >> 64n, false);
  view.setBigUint64(paddedLen - 8, bitLen & U64_MASK, false);

  let h0 = 0x6a09e667f3bcc908n;
  let h1 = 0xbb67ae8584caa73bn;
  let h2 = 0x3c6ef372fe94f82bn;
  let h3 = 0xa54ff53a5f1d36f1n;
  let h4 = 0x510e527fade682d1n;
  let h5 = 0x9b05688c2b3e6c1fn;
  let h6 = 0x1f83d9abfb41bd6bn;
  let h7 = 0x5be0cd19137e2179n;
  const w = new Array(80);

  for (let off = 0; off < paddedLen; off += 128) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getBigUint64(off + i * 8, false);
    }
    for (let i = 16; i < 80; i++) {
      const s0 = rotr64(w[i - 15], 1n) ^ rotr64(w[i - 15], 8n) ^ (w[i - 15] >> 7n);
      const s1 = rotr64(w[i - 2], 19n) ^ rotr64(w[i - 2], 61n) ^ (w[i - 2] >> 6n);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) & U64_MASK;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 80; i++) {
      const S1 = rotr64(e, 14n) ^ rotr64(e, 18n) ^ rotr64(e, 41n);
      const ch = (e & f) ^ ((~e & U64_MASK) & g);
      const temp1 = (h + S1 + ch + SHA512_K[i] + w[i]) & U64_MASK;
      const S0 = rotr64(a, 28n) ^ rotr64(a, 34n) ^ rotr64(a, 39n);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) & U64_MASK;
      h = g; g = f; f = e;
      e = (d + temp1) & U64_MASK;
      d = c; c = b; b = a;
      a = (temp1 + temp2) & U64_MASK;
    }
    h0 = (h0 + a) & U64_MASK;
    h1 = (h1 + b) & U64_MASK;
    h2 = (h2 + c) & U64_MASK;
    h3 = (h3 + d) & U64_MASK;
    h4 = (h4 + e) & U64_MASK;
    h5 = (h5 + f) & U64_MASK;
    h6 = (h6 + g) & U64_MASK;
    h7 = (h7 + h) & U64_MASK;
  }

  const out = new Uint8Array(64);
  const outView = new DataView(out.buffer);
  outView.setBigUint64(0, h0, false);
  outView.setBigUint64(8, h1, false);
  outView.setBigUint64(16, h2, false);
  outView.setBigUint64(24, h3, false);
  outView.setBigUint64(32, h4, false);
  outView.setBigUint64(40, h5, false);
  outView.setBigUint64(48, h6, false);
  outView.setBigUint64(56, h7, false);
  return out;
}

// --- RFC 8032 Ed25519 (pure BigInt mod p = 2^255 - 19) ---

const ED_P = (1n << 255n) - 19n;
const ED_L = (1n << 252n) + 27742317777372353535851937790883648493n;

function mod(a, m = ED_P) {
  const r = a % m;
  return r >= 0n ? r : r + m;
}

function modPow(base, exp, m = ED_P) {
  let result = 1n;
  let b = mod(base, m);
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % m;
    b = (b * b) % m;
    e >>= 1n;
  }
  return result;
}

function modInv(a, m = ED_P) {
  return modPow(a, m - 2n, m);
}

const ED_D = mod(-121665n * modInv(121666n));
const ED_D2 = mod(2n * ED_D);
const ED_SQRT_M1 = modPow(2n, (ED_P - 1n) >> 2n);

const ED_BASE_Y = mod(4n * modInv(5n));
const ED_BASE_X = (() => {
  const y2 = (ED_BASE_Y * ED_BASE_Y) % ED_P;
  const u = mod(y2 - 1n);
  const v = mod(ED_D * y2 + 1n);
  const x2 = mod(u * modInv(v));
  let x = modPow(x2, (ED_P + 3n) >> 3n);
  if ((x * x) % ED_P !== x2) x = (x * ED_SQRT_M1) % ED_P;
  if ((x & 1n) === 1n) x = ED_P - x;
  return x;
})();

const ED_IDENTITY = [0n, 1n, 1n, 0n];
const ED_BASE = [ED_BASE_X, ED_BASE_Y, 1n, (ED_BASE_X * ED_BASE_Y) % ED_P];

function pointAdd(p1, p2) {
  const [x1, y1, z1, t1] = p1;
  const [x2, y2, z2, t2] = p2;
  const A = mod((y1 - x1) * (y2 - x2));
  const B = mod((y1 + x1) * (y2 + x2));
  const C = mod(t1 * ED_D2 * t2);
  const D = mod(2n * z1 * z2);
  const E = mod(B - A);
  const F = mod(D - C);
  const G = mod(D + C);
  const H = mod(B + A);
  return [(E * F) % ED_P, (G * H) % ED_P, (F * G) % ED_P, (E * H) % ED_P];
}

function pointDouble(p) {
  const [x1, y1, z1] = p;
  const A = (x1 * x1) % ED_P;
  const B = (y1 * y1) % ED_P;
  const C = mod(2n * z1 * z1);
  const H = mod(A + B);
  const s = x1 + y1;
  const E = mod(H - ((s * s) % ED_P));
  const G = mod(A - B);
  const F = mod(C + G);
  return [(E * F) % ED_P, (G * H) % ED_P, (F * G) % ED_P, (E * H) % ED_P];
}

function scalarMul(point, scalar) {
  let result = ED_IDENTITY;
  let addend = point;
  let k = scalar;
  while (k > 0n) {
    if (k & 1n) result = pointAdd(result, addend);
    k >>= 1n;
    if (k > 0n) addend = pointDouble(addend);
  }
  return result;
}

function pointEqual(p1, p2) {
  return (
    (p1[0] * p2[2]) % ED_P === (p2[0] * p1[2]) % ED_P &&
    (p1[1] * p2[2]) % ED_P === (p2[1] * p1[2]) % ED_P
  );
}

function bytesToBigIntLE(bytes) {
  let out = 0n;
  for (let i = bytes.length - 1; i >= 0; i--) {
    out = (out << 8n) | BigInt(bytes[i]);
  }
  return out;
}

function bigIntToBytesLE32(n) {
  const out = new Uint8Array(32);
  let v = n;
  for (let i = 0; i < 32; i++) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return out;
}

function encodePoint(p) {
  const zInv = modInv(p[2]);
  const x = (p[0] * zInv) % ED_P;
  const y = (p[1] * zInv) % ED_P;
  const out = bigIntToBytesLE32(y);
  if ((x & 1n) === 1n) out[31] |= 0x80;
  return out;
}

function decodePoint(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length !== 32) return null;
  const sign = (bytes[31] >>> 7) & 1;
  const y = bytesToBigIntLE(bytes) & ((1n << 255n) - 1n);
  if (y >= ED_P) return null;
  const y2 = (y * y) % ED_P;
  const u = mod(y2 - 1n);
  const v = mod(ED_D * y2 + 1n);
  const x2 = mod(u * modInv(v));
  let x;
  if (x2 === 0n) {
    if (sign === 1) return null;
    x = 0n;
  } else {
    x = modPow(x2, (ED_P + 3n) >> 3n);
    if ((x * x) % ED_P !== x2) x = (x * ED_SQRT_M1) % ED_P;
    if ((x * x) % ED_P !== x2) return null;
    if (Number(x & 1n) !== sign) x = ED_P - x;
  }
  return [x, y, 1n, (x * y) % ED_P];
}

function expandSeed(seed32) {
  if (!(seed32 instanceof Uint8Array) || seed32.length !== 32) {
    throw new RangeError('Ed25519 seed must be a 32-byte Uint8Array');
  }
  const h = sha512Bytes(seed32);
  const scalarBytes = h.slice(0, 32);
  scalarBytes[0] &= 248;
  scalarBytes[31] &= 127;
  scalarBytes[31] |= 64;
  return {
    scalar: bytesToBigIntLE(scalarBytes),
    prefix: h.slice(32, 64),
  };
}

export function ed25519PublicKeyFromSeed(seed32) {
  const { scalar } = expandSeed(seed32);
  return encodePoint(scalarMul(ED_BASE, scalar));
}

export function ed25519Sign(messageBytes, seed32) {
  const msg = toBytes(messageBytes);
  const { scalar, prefix } = expandSeed(seed32);
  const pub = encodePoint(scalarMul(ED_BASE, scalar));
  const r = bytesToBigIntLE(sha512Bytes(concatBytes(prefix, msg))) % ED_L;
  const rBytes = encodePoint(scalarMul(ED_BASE, r));
  const k = bytesToBigIntLE(sha512Bytes(concatBytes(rBytes, pub, msg))) % ED_L;
  const S = (r + k * scalar) % ED_L;
  return concatBytes(rBytes, bigIntToBytesLE32(S));
}

export function ed25519Verify(messageBytes, sig64, pub32) {
  try {
    const msg = toBytes(messageBytes);
    if (!(sig64 instanceof Uint8Array) || sig64.length !== 64) return false;
    if (!(pub32 instanceof Uint8Array) || pub32.length !== 32) return false;
    const rBytes = sig64.subarray(0, 32);
    const sBytes = sig64.subarray(32, 64);
    const S = bytesToBigIntLE(sBytes);
    if (S >= ED_L) return false;
    const A = decodePoint(pub32);
    if (!A) return false;
    const R = decodePoint(rBytes);
    if (!R) return false;
    const k = bytesToBigIntLE(sha512Bytes(concatBytes(rBytes, pub32, msg))) % ED_L;
    const lhs = scalarMul(ED_BASE, S);
    const rhs = pointAdd(R, scalarMul(A, k));
    return pointEqual(lhs, rhs);
  } catch {
    return false;
  }
}

// --- Canonical JSON (deterministic sorted-key compact JSON) ---

class RawNumber {
  constructor(raw) {
    this.raw = raw;
  }
}

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

export function canonicalJson(value) {
  if (value === null) return 'null';
  if (value instanceof RawNumber) return value.raw;
  const t = typeof value;
  if (t === 'boolean') return value ? 'true' : 'false';
  if (t === 'number') {
    if (!Number.isFinite(value)) {
      throw new RangeError(`canonicalJson: non-finite number ${value}`);
    }
    return JSON.stringify(Object.is(value, -0) ? 0 : value);
  }
  if (t === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    const parts = new Array(value.length);
    for (let i = 0; i < value.length; i++) {
      if (value[i] === undefined) {
        throw new TypeError(`canonicalJson: undefined array element at index ${i}`);
      }
      parts[i] = canonicalJson(value[i]);
    }
    return `[${parts.join(',')}]`;
  }
  if (isPlainObject(value)) {
    const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
    const parts = new Array(keys.length);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      parts[i] = `${JSON.stringify(k)}:${canonicalJson(value[k])}`;
    }
    return `{${parts.join(',')}}`;
  }
  throw new TypeError(`canonicalJson: unsupported value type ${t}`);
}

// Minimal JSON parser that preserves exact numeric lexemes (e.g. "0.0" vs "0")
// so externally produced xl.mind.se3.receipt.v1 JSON strings verify verbatim.
function parseJsonPreservingNumbers(src) {
  let pos = 0;
  const len = src.length;

  function skipWs() {
    while (pos < len) {
      const c = src.charCodeAt(pos);
      if (c === 32 || c === 9 || c === 10 || c === 13) pos++;
      else break;
    }
  }

  function parseString() {
    const start = pos;
    pos++;
    while (pos < len) {
      const c = src.charCodeAt(pos++);
      if (c === 92) {
        pos++;
      } else if (c === 34) {
        return JSON.parse(src.slice(start, pos));
      }
    }
    throw new SyntaxError('Unterminated JSON string');
  }

  function parseNumber() {
    const start = pos;
    if (src[pos] === '-') pos++;
    while (pos < len && src.charCodeAt(pos) >= 48 && src.charCodeAt(pos) <= 57) pos++;
    if (pos < len && src[pos] === '.') {
      pos++;
      while (pos < len && src.charCodeAt(pos) >= 48 && src.charCodeAt(pos) <= 57) pos++;
    }
    if (pos < len && (src[pos] === 'e' || src[pos] === 'E')) {
      pos++;
      if (pos < len && (src[pos] === '+' || src[pos] === '-')) pos++;
      while (pos < len && src.charCodeAt(pos) >= 48 && src.charCodeAt(pos) <= 57) pos++;
    }
    const raw = src.slice(start, pos);
    const num = Number(raw);
    if (!Number.isFinite(num)) {
      throw new SyntaxError(`Invalid JSON number: ${raw}`);
    }
    return new RawNumber(raw);
  }

  function parseValue() {
    skipWs();
    if (pos >= len) throw new SyntaxError('Unexpected end of JSON');
    const c = src[pos];
    if (c === '{') {
      pos++;
      const obj = {};
      skipWs();
      if (src[pos] === '}') {
        pos++;
        return obj;
      }
      while (true) {
        skipWs();
        if (src[pos] !== '"') throw new SyntaxError('Expected object key string');
        const key = parseString();
        skipWs();
        if (src[pos] !== ':') throw new SyntaxError('Expected colon in object');
        pos++;
        obj[key] = parseValue();
        skipWs();
        if (src[pos] === '}') {
          pos++;
          return obj;
        }
        if (src[pos] !== ',') throw new SyntaxError('Expected comma or closing brace');
        pos++;
      }
    }
    if (c === '[') {
      pos++;
      const arr = [];
      skipWs();
      if (src[pos] === ']') {
        pos++;
        return arr;
      }
      while (true) {
        arr.push(parseValue());
        skipWs();
        if (src[pos] === ']') {
          pos++;
          return arr;
        }
        if (src[pos] !== ',') throw new SyntaxError('Expected comma or closing bracket');
        pos++;
      }
    }
    if (c === '"') return parseString();
    if (c === 't' && src.slice(pos, pos + 4) === 'true') {
      pos += 4;
      return true;
    }
    if (c === 'f' && src.slice(pos, pos + 5) === 'false') {
      pos += 5;
      return false;
    }
    if (c === 'n' && src.slice(pos, pos + 4) === 'null') {
      pos += 4;
      return null;
    }
    if (c === '-' || (c >= '0' && c <= '9')) return parseNumber();
    throw new SyntaxError(`Unexpected token '${c}' at position ${pos}`);
  }

  const val = parseValue();
  skipWs();
  if (pos !== len) throw new SyntaxError(`Trailing data at position ${pos}`);
  return val;
}

// --- Verifiable SE(3) Receipts (vaektor.se3.receipt.v1 & xl.mind.se3.receipt.v1) ---

export const VAEKTOR_SE3_SCHEMA = 'vaektor.se3.receipt.v1';
export const XL_MIND_SE3_SCHEMA = 'xl.mind.se3.receipt.v1';

const EXCLUDED_DIGEST_KEYS_VAEKTOR = new Set([
  'receipt_sha256',
  'signature_hex',
  'signature_alg',
  'public_key_hex',
  'signature',
]);

const EXCLUDED_DIGEST_KEYS_XL = new Set([
  'receipt_sha256',
  'signature',
]);

/**
 * Signs an SE(3) receipt using Ed25519 over the raw 32-byte SHA-256 digest of
 * the canonical JSON body (excluding digest and signature fields).
 *
 * Compatible with both `vaektor.se3.receipt.v1` (flat signature fields) and
 * `xl.mind.se3.receipt.v1` (nested `signature: { alg, public_key_hex, signature_hex }`).
 */
export function signSe3Receipt(payload, seedHex, opts = {}) {
  if (!isPlainObject(payload)) {
    throw new TypeError('signSe3Receipt: payload must be a plain object');
  }
  const seed = hexToBytes(seedHex, 32);
  const schema = opts.schema || payload.schema || VAEKTOR_SE3_SCHEMA;
  if (schema !== VAEKTOR_SE3_SCHEMA && schema !== XL_MIND_SE3_SCHEMA) {
    throw new RangeError(`signSe3Receipt: unsupported schema "${schema}"`);
  }

  const excluded = schema === XL_MIND_SE3_SCHEMA
    ? EXCLUDED_DIGEST_KEYS_XL
    : EXCLUDED_DIGEST_KEYS_VAEKTOR;

  const unsigned = {};
  for (const key of Object.keys(payload)) {
    if (!excluded.has(key) && payload[key] !== undefined) {
      unsigned[key] = payload[key];
    }
  }
  unsigned.schema = schema;

  const digestBytes = sha256Bytes(utf8Encode(canonicalJson(unsigned)));
  const digestHex = bytesToHex(digestBytes);
  const pubHex = bytesToHex(ed25519PublicKeyFromSeed(seed));
  const sigHex = bytesToHex(ed25519Sign(digestBytes, seed));

  if (schema === XL_MIND_SE3_SCHEMA) {
    return {
      ...unsigned,
      receipt_sha256: digestHex,
      signature: {
        alg: 'ed25519',
        public_key_hex: pubHex,
        signature_hex: sigHex,
      },
    };
  }

  return {
    ...unsigned,
    receipt_sha256: digestHex,
    signature_alg: 'ed25519',
    public_key_hex: pubHex,
    signature_hex: sigHex,
  };
}

/**
 * Verifies a `vaektor.se3.receipt.v1` or `xl.mind.se3.receipt.v1` receipt.
 * Accepts either a parsed object or a raw JSON string (preserving exact numeric
 * lexemes such as `0.0` vs `0` for cross-language canonical digest parity).
 */
export function verifySe3Receipt(receiptInput) {
  let receipt;
  if (typeof receiptInput === 'string') {
    try {
      receipt = parseJsonPreservingNumbers(receiptInput);
    } catch (err) {
      return {
        valid: false,
        schema: null,
        digestValid: false,
        signatureValid: null,
        reason: `invalid JSON: ${err.message}`,
        computedSha256: null,
      };
    }
  } else {
    receipt = receiptInput;
  }

  if (!isPlainObject(receipt)) {
    return {
      valid: false,
      schema: null,
      digestValid: false,
      signatureValid: null,
      reason: 'receipt must be a plain object',
      computedSha256: null,
    };
  }

  const schema = typeof receipt.schema === 'string' ? receipt.schema : null;
  if (schema !== VAEKTOR_SE3_SCHEMA && schema !== XL_MIND_SE3_SCHEMA) {
    return {
      valid: false,
      schema,
      digestValid: false,
      signatureValid: null,
      reason: `unsupported schema: ${JSON.stringify(schema)}`,
      computedSha256: null,
    };
  }

  const excluded = schema === XL_MIND_SE3_SCHEMA
    ? EXCLUDED_DIGEST_KEYS_XL
    : EXCLUDED_DIGEST_KEYS_VAEKTOR;

  const unsigned = {};
  for (const key of Object.keys(receipt)) {
    if (!excluded.has(key) && receipt[key] !== undefined) {
      unsigned[key] = receipt[key];
    }
  }

  let computedBytes;
  let computedSha256;
  try {
    computedBytes = sha256Bytes(utf8Encode(canonicalJson(unsigned)));
    computedSha256 = bytesToHex(computedBytes);
  } catch (err) {
    return {
      valid: false,
      schema,
      digestValid: false,
      signatureValid: null,
      reason: `canonical JSON digest failed: ${err.message}`,
      computedSha256: null,
    };
  }

  const recordedDigest = receipt.receipt_sha256;
  if (!isHexString(recordedDigest, 64)) {
    return {
      valid: false,
      schema,
      digestValid: false,
      signatureValid: null,
      reason: 'receipt_sha256 must be 64 hex chars',
      computedSha256,
    };
  }

  const digestValid = recordedDigest.toLowerCase() === computedSha256;

  // Locate signature material for either schema format
  let signatureValid = null;
  let sigReason = null;

  if (schema === XL_MIND_SE3_SCHEMA) {
    if (Object.prototype.hasOwnProperty.call(receipt, 'signature')) {
      const sigObj = receipt.signature;
      if (!isPlainObject(sigObj)) {
        signatureValid = false;
        sigReason = 'signature must be a plain object';
      } else if (sigObj.alg !== 'ed25519') {
        signatureValid = false;
        sigReason = `unsupported signature.alg: ${JSON.stringify(sigObj.alg)}`;
      } else if (!isHexString(sigObj.public_key_hex, 64)) {
        signatureValid = false;
        sigReason = 'signature.public_key_hex must be 64 hex chars';
      } else if (!isHexString(sigObj.signature_hex, 128)) {
        signatureValid = false;
        sigReason = 'signature.signature_hex must be 128 hex chars';
      } else {
        const pub = hexToBytes(sigObj.public_key_hex, 32);
        const sig = hexToBytes(sigObj.signature_hex, 64);
        signatureValid = ed25519Verify(computedBytes, sig, pub);
        if (!signatureValid) sigReason = 'ed25519 signature verification failed';
      }
    }
  } else {
    const hasAnySigField =
      Object.prototype.hasOwnProperty.call(receipt, 'signature_hex') ||
      Object.prototype.hasOwnProperty.call(receipt, 'public_key_hex') ||
      Object.prototype.hasOwnProperty.call(receipt, 'signature_alg');
    if (hasAnySigField) {
      if (receipt.signature_alg !== undefined && receipt.signature_alg !== 'ed25519') {
        signatureValid = false;
        sigReason = `unsupported signature_alg: ${JSON.stringify(receipt.signature_alg)}`;
      } else if (!isHexString(receipt.public_key_hex, 64)) {
        signatureValid = false;
        sigReason = 'public_key_hex must be 64 hex chars';
      } else if (!isHexString(receipt.signature_hex, 128)) {
        signatureValid = false;
        sigReason = 'signature_hex must be 128 hex chars';
      } else {
        const pub = hexToBytes(receipt.public_key_hex, 32);
        const sig = hexToBytes(receipt.signature_hex, 64);
        signatureValid = ed25519Verify(computedBytes, sig, pub);
        if (!signatureValid) sigReason = 'ed25519 signature verification failed';
      }
    }
  }

  let reason = null;
  if (!digestValid) reason = 'receipt_sha256 mismatch';
  else if (signatureValid === false) reason = sigReason;

  return {
    valid: digestValid && signatureValid !== false,
    schema,
    digestValid,
    signatureValid,
    reason,
    computedSha256,
  };
}

/**
 * Signs an arbitrary canonical JSON artifact manifest with Ed25519 over its SHA-256
 * digest and immediately verifies the resulting signature using the module's pure-JS helpers.
 */
export function signAndVerifyArtifactBundle(manifest, seedBytes) {
  if (!isPlainObject(manifest)) {
    throw new TypeError('signAndVerifyArtifactBundle: manifest must be a plain object');
  }
  const seed = typeof seedBytes === 'string'
    ? hexToBytes(seedBytes, 32)
    : toBytes(seedBytes);
  if (!(seed instanceof Uint8Array) || seed.length !== 32) {
    throw new RangeError('signAndVerifyArtifactBundle: seedBytes must be 32 bytes (or 64 hex chars)');
  }

  const digestBytes = sha256Bytes(utf8Encode(canonicalJson(manifest)));
  const digestHex = bytesToHex(digestBytes);
  const publicKey = ed25519PublicKeyFromSeed(seed);
  const signature = ed25519Sign(digestBytes, seed);
  const verified = ed25519Verify(digestBytes, signature, publicKey);

  return {
    manifest,
    signatureHex: bytesToHex(signature),
    publicKeyHex: bytesToHex(publicKey),
    digestHex,
    verified,
  };
}
