// VÆKTOR Color Science, Physical Lighting, Tonemapping, IBL & Image Metrics Library.
// Zero Node built-ins, zero WASM release imports, zero external deps or CDN URLs, deterministic math only.
// Node + Browser ESM safe. All exported outputs are finite and cleanly bounded.

const PI = Math.PI;
const TWO_PI = Math.PI * 2;
const DEG_TO_RAD = Math.PI / 180;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

const SH_Y0 = 0.28209479177387814; // 1 / (2 * sqrt(pi))
const SH_Y1 = 0.4886025119029199;  // sqrt(3 / (4 * pi))
const SH_Y2_XY = 1.0925484305920792; // 0.5 * sqrt(15 / pi)
const SH_Y2_Z = 0.31539156525252005; // 0.25 * sqrt(5 / pi)
const SH_Y2_X2Y2 = 0.5462742152960396; // 0.25 * sqrt(15 / pi)

// Ramamoorthi-Hanrahan (2001) cosine-lobe SH band constants * basis constants.
const SH_IRR_A0 = PI * SH_Y0;              // 0.8862269254527579
const SH_IRR_A1 = (2 * PI / 3) * SH_Y1;    // 1.0233267079464883
const SH_IRR_A2_XY = (PI / 4) * SH_Y2_XY;  // 0.8580855308097834
const SH_IRR_A2_Z = (PI / 4) * SH_Y2_Z;    // 0.24770795610037568
const SH_IRR_A2_X2Y2 = (PI / 4) * SH_Y2_X2Y2; // 0.4290427654048917

// AgX inset/outset matrices (row-major; matches GLSL column-major literals below).
const AGX_INSET = [
  0.842479062253094, 0.0784335999999992, 0.0792237451477643,
  0.0423282422610123, 0.878468636469772, 0.0791661274605434,
  0.0423756549057051, 0.0784336, 0.879142973793104,
];

const AGX_OUTSET = [
  1.19687900512017, -0.0980208811401368, -0.0990297440797205,
  -0.0528968517574562, 1.15190312990417, -0.0989611768448433,
  -0.0529716355144438, -0.0980434501171241, 1.15107367264116,
];

const AGX_MIN_EV = -12.47393;
const AGX_MAX_EV = 4.026069;

// Machado et al. (2009) severity-1.0 linear-RGB color vision deficiency matrices (row-major).
const CVD_MATRICES = {
  protanopia: [
    0.152286, 1.052583, -0.204868,
    0.114503, 0.786281, 0.099216,
    -0.003882, -0.048116, 1.051998,
  ],
  deuteranopia: [
    0.367322, 0.860646, -0.227968,
    0.280085, 0.672501, 0.047413,
    -0.011820, 0.042940, 0.968881,
  ],
  tritanopia: [
    1.255528, -0.076749, -0.178779,
    -0.078411, 0.930809, 0.147602,
    0.004733, 0.691367, 0.303900,
  ],
  normal: [
    1, 0, 0,
    0, 1, 0,
    0, 0, 1,
  ],
};

function finite(v, fallback = 0) {
  return Number.isFinite(v) ? v : fallback;
}

function clamp(v, lo, hi) {
  const x = Number.isFinite(v) ? v : lo;
  return x < lo ? lo : x > hi ? hi : x;
}

function clamp01(v) {
  return clamp(v, 0, 1);
}

function mulberry32(seed) {
  let state = (seed >>> 0) || 0x6d2b79f5;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalize3(x, y, z, fallback = [0, 1, 0]) {
  const fx = finite(x, 0);
  const fy = finite(y, 0);
  const fz = finite(z, 0);
  const len = Math.hypot(fx, fy, fz);
  if (len <= 1e-12) return [fallback[0], fallback[1], fallback[2]];
  const inv = 1 / len;
  return [fx * inv, fy * inv, fz * inv];
}

function radicalInverse(index, base) {
  const b = Math.max(2, Math.floor(finite(base, 2)));
  let i = Math.max(0, Math.floor(finite(index, 0)));
  let f = 1 / b;
  let r = 0;
  while (i > 0) {
    r += f * (i % b);
    i = Math.floor(i / b);
    f /= b;
  }
  return r;
}

function parseHexColor(input) {
  const raw = String(input).trim().replace(/^#/, '');
  if (raw.length === 3 || raw.length === 4) {
    const r = parseInt(raw[0] + raw[0], 16);
    const g = parseInt(raw[1] + raw[1], 16);
    const b = parseInt(raw[2] + raw[2], 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return [0, 0, 0];
    return [r / 255, g / 255, b / 255];
  }
  if (raw.length === 6 || raw.length === 8) {
    const r = parseInt(raw.slice(0, 2), 16);
    const g = parseInt(raw.slice(2, 4), 16);
    const b = parseInt(raw.slice(4, 6), 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return [0, 0, 0];
    return [r / 255, g / 255, b / 255];
  }
  return [0, 0, 0];
}

function parseColorToSrgb(color) {
  if (typeof color === 'string') return parseHexColor(color);
  if (Array.isArray(color) || ArrayBuffer.isView(color)) {
    return [clamp01(color[0]), clamp01(color[1]), clamp01(color[2])];
  }
  if (color && typeof color === 'object') {
    return [clamp01(color.r), clamp01(color.g), clamp01(color.b)];
  }
  return [0, 0, 0];
}

function rgbToHex(r, g, b) {
  const toByte = (v) => Math.round(clamp01(v) * 255).toString(16).padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

function detectImageScaleAndStride(buf, width, height) {
  const w = Math.max(0, Math.floor(finite(width, 0)));
  const h = Math.max(0, Math.floor(finite(height, 0)));
  const pixels = w * h;
  const len = buf ? buf.length : 0;
  let stride = 4;
  if (pixels > 0) {
    const ratio = len / pixels;
    if (ratio >= 4) stride = 4;
    else if (ratio >= 3) stride = 3;
    else stride = 1;
  }
  const isFloat = buf instanceof Float32Array || buf instanceof Float64Array;
  let scale = isFloat ? 1 : (1 / 255);
  if (!isFloat && !ArrayBuffer.isView(buf) && len > 0) {
    let maxV = 0;
    const cap = Math.min(len, 4096);
    for (let i = 0; i < cap; i++) {
      if (buf[i] > maxV) maxV = buf[i];
    }
    scale = maxV > 1 ? (1 / 255) : 1;
  }
  return { w, h, pixels, stride, scale, isFloat };
}

function agxContrastPoly(x) {
  const v = clamp01(x);
  const x2 = v * v;
  const x4 = x2 * x2;
  return (
    15.5 * x4 * x2
    - 40.14 * x4 * v
    + 31.96 * x4
    - 6.868 * x2 * v
    + 0.4298 * x2
    + 0.1191 * v
    - 0.00232
  );
}

function mat3MulVec(m, x, y, z) {
  return [
    m[0] * x + m[1] * y + m[2] * z,
    m[3] * x + m[4] * y + m[5] * z,
    m[6] * x + m[7] * y + m[8] * z,
  ];
}

function oklabToLinearRgbRaw(L, a, b) {
  const fl = finite(L, 0);
  const fa = finite(a, 0);
  const fb = finite(b, 0);

  const l_ = fl + 0.3963377774 * fa + 0.2158037573 * fb;
  const m_ = fl - 0.1055613458 * fa - 0.0638541728 * fb;
  const s_ = fl - 0.0894841775 * fa - 1.2914855480 * fb;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ];
}

function inUnitGamut(rgb) {
  return (
    rgb[0] >= 0 && rgb[0] <= 1
    && rgb[1] >= 0 && rgb[1] <= 1
    && rgb[2] >= 0 && rgb[2] <= 1
  );
}

function fitOklchToSrgb(L, C, hDeg) {
  const rad = finite(hDeg, 0) * DEG_TO_RAD;
  const cosH = Math.cos(rad);
  const sinH = Math.sin(rad);
  const cTarget = Math.max(0, finite(C, 0));
  const fullLin = oklabToLinearRgbRaw(L, cTarget * cosH, cTarget * sinH);
  if (inUnitGamut(fullLin)) {
    return {
      C: cTarget,
      rgb: [linearToSrgb(fullLin[0]), linearToSrgb(fullLin[1]), linearToSrgb(fullLin[2])],
    };
  }
  let lo = 0;
  let hi = cTarget;
  for (let i = 0; i < 16; i++) {
    const mid = 0.5 * (lo + hi);
    const lin = oklabToLinearRgbRaw(L, mid * cosH, mid * sinH);
    if (inUnitGamut(lin)) lo = mid;
    else hi = mid;
  }
  const bestLin = oklabToLinearRgbRaw(L, lo * cosH, lo * sinH);
  return {
    C: lo,
    rgb: [linearToSrgb(bestLin[0]), linearToSrgb(bestLin[1]), linearToSrgb(bestLin[2])],
  };
}

function makeBasis(nx, ny, nz) {
  const up = Math.abs(ny) < 0.999 ? [0, 1, 0] : [1, 0, 0];
  const tx = up[1] * nz - up[2] * ny;
  const ty = up[2] * nx - up[0] * nz;
  const tz = up[0] * ny - up[1] * nx;
  const t = normalize3(tx, ty, tz, [1, 0, 0]);
  const bx = ny * t[2] - nz * t[1];
  const by = nz * t[0] - nx * t[2];
  const bz = nx * t[1] - ny * t[0];
  return [t, [bx, by, bz], [nx, ny, nz]];
}

function sampleGGXHalfVector(xi1, xi2, roughness) {
  const a = roughness * roughness;
  const a2 = a * a;
  const phi = TWO_PI * xi1;
  const denom = 1 + (a2 - 1) * xi2;
  const cosTheta = Math.sqrt(clamp01((1 - xi2) / Math.max(1e-12, denom)));
  const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));
  return [Math.cos(phi) * sinTheta, Math.sin(phi) * sinTheta, cosTheta];
}

function geometrySchlickGGXIBL(noV, noL, roughness) {
  const a = roughness * roughness;
  const k = 0.5 * a;
  const g1V = noV / Math.max(1e-6, noV * (1 - k) + k);
  const g1L = noL / Math.max(1e-6, noL * (1 - k) + k);
  return g1V * g1L;
}

// ============================================================================
// MH-051..060
// ============================================================================

/**
 * Exact IEC 61966-2-1 piecewise transfer from encoded sRGB [0, 1] to linear RGB [0, 1].
 */
export function srgbToLinear(c) {
  const v = clamp01(c);
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

/**
 * Exact IEC 61966-2-1 piecewise transfer from linear RGB [0, 1] to encoded sRGB [0, 1].
 */
export function linearToSrgb(c) {
  const v = clamp01(c);
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

/**
 * Convert RGB to Björn Ottosson OKLab [L, a, b].
 * Defaults to `{ srgb = true }` (treats input as encoded sRGB [0, 1]) so it pairs with `oklabToRgb`.
 */
export function rgbToOklab(r, g, b, { srgb = true } = {}) {
  const lr = srgb ? srgbToLinear(r) : Math.max(0, finite(r, 0));
  const lg = srgb ? srgbToLinear(g) : Math.max(0, finite(g, 0));
  const lb = srgb ? srgbToLinear(b) : Math.max(0, finite(b, 0));

  const l = 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb;
  const m = 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb;
  const s = 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb;

  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  return [
    0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_,
  ];
}

/**
 * Convert Björn Ottosson OKLab [L, a, b] to RGB [r, g, b].
 * Defaults to `{ srgb = true, clamp = true }` (returns encoded sRGB in [0, 1]).
 */
export function oklabToRgb(L, a, b, { srgb = true, clamp: doClamp = true } = {}) {
  const lin = oklabToLinearRgbRaw(L, a, b);
  let r = lin[0];
  let g = lin[1];
  let bl = lin[2];
  if (doClamp) {
    r = clamp01(r);
    g = clamp01(g);
    bl = clamp01(bl);
  }
  if (srgb) {
    return [linearToSrgb(r), linearToSrgb(g), linearToSrgb(bl)];
  }
  return [finite(r, 0), finite(g, 0), finite(bl, 0)];
}

/**
 * Convert cylindrical OKLCH (L, C, hue in degrees) to RGB [r, g, b].
 */
export function oklchToRgb(L, C, hDeg, opts = {}) {
  const c = Math.max(0, finite(C, 0));
  const rad = finite(hDeg, 0) * DEG_TO_RAD;
  return oklabToRgb(L, c * Math.cos(rad), c * Math.sin(rad), opts);
}

/**
 * WCAG 2.1 contrast ratio in [1, 21] from two hex strings or normalized sRGB [r, g, b] arrays/objects.
 */
export function contrastRatioWCAG(hexOrRgbA, hexOrRgbB) {
  const a = parseColorToSrgb(hexOrRgbA);
  const b = parseColorToSrgb(hexOrRgbB);
  const lumA = 0.2126 * srgbToLinear(a[0]) + 0.7152 * srgbToLinear(a[1]) + 0.0722 * srgbToLinear(a[2]);
  const lumB = 0.2126 * srgbToLinear(b[0]) + 0.7152 * srgbToLinear(b[1]) + 0.0722 * srgbToLinear(b[2]);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return clamp((lighter + 0.05) / (darker + 0.05), 1, 21);
}

/**
 * Audit all unordered color pairs in an array or object map palette against WCAG 2.1 AA/AAA thresholds.
 */
export function auditPaletteContrast(palette) {
  const entries = [];
  if (Array.isArray(palette)) {
    for (let i = 0; i < palette.length; i++) {
      entries.push({ key: String(i), color: palette[i] });
    }
  } else if (palette && typeof palette === 'object') {
    const keys = Object.keys(palette);
    for (let i = 0; i < keys.length; i++) {
      entries.push({ key: keys[i], color: palette[keys[i]] });
    }
  }

  const pairs = [];
  const failing = [];
  let minRatio = entries.length >= 2 ? Infinity : 21;

  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const ratio = contrastRatioWCAG(entries[i].color, entries[j].color);
      const wcagAA = ratio >= 4.5;
      const wcagAAA = ratio >= 7.0;
      const pair = {
        a: entries[i].key,
        b: entries[j].key,
        colorA: entries[i].color,
        colorB: entries[j].color,
        ratio,
        wcagAA,
        wcagAAA,
        wcagAALarge: ratio >= 3.0,
      };
      pairs.push(pair);
      if (ratio < minRatio) minRatio = ratio;
      if (!wcagAA) failing.push(pair);
    }
  }

  return {
    pairs,
    minRatio,
    wcagAA: minRatio >= 4.5,
    wcagAAA: minRatio >= 7.0,
    failing,
  };
}

/**
 * Narkowicz (2015) ACES filmic tonemap curve on linear HDR RGB, returning linear [0, 1] RGB.
 */
export function acesFilmicTonemap(r, g, b) {
  const map = (x) => {
    const v = Math.max(0, finite(x, 0));
    const num = v * (2.51 * v + 0.03);
    const den = v * (2.43 * v + 0.59) + 0.14;
    return clamp01(num / den);
  };
  return [map(r), map(g), map(b)];
}

/**
 * Troy Sobotka AgX tonemap transform on linear HDR Rec.709/sRGB RGB, returning linear [0, 1] RGB.
 * Optional `punch` adjusts AgX power/saturation look (1.0 = exact base AgX).
 */
export function agxTonemap(r, g, b, { punch = 1.0 } = {}) {
  const cr = Math.max(0, finite(r, 0));
  const cg = Math.max(0, finite(g, 0));
  const cb = Math.max(0, finite(b, 0));
  const p = clamp(punch, 0.2, 4.0);

  let v = mat3MulVec(AGX_INSET, cr, cg, cb);
  const evRange = AGX_MAX_EV - AGX_MIN_EV;
  for (let i = 0; i < 3; i++) {
    const lg = clamp(Math.log2(Math.max(v[i], 1e-10)), AGX_MIN_EV, AGX_MAX_EV);
    v[i] = Math.max(0, agxContrastPoly((lg - AGX_MIN_EV) / evRange));
  }

  if (Math.abs(p - 1.0) > 1e-6) {
    v[0] = Math.pow(v[0], p);
    v[1] = Math.pow(v[1], p);
    v[2] = Math.pow(v[2], p);
    const luma = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
    const sat = clamp(1.0 + 0.35 * (p - 1.0), 0.2, 2.0);
    v[0] = Math.max(0, luma + sat * (v[0] - luma));
    v[1] = Math.max(0, luma + sat * (v[1] - luma));
    v[2] = Math.max(0, luma + sat * (v[2] - luma));
  }

  const out = mat3MulVec(AGX_OUTSET, v[0], v[1], v[2]);
  return [
    clamp01(Math.pow(Math.max(0, out[0]), 2.2)),
    clamp01(Math.pow(Math.max(0, out[1]), 2.2)),
    clamp01(Math.pow(Math.max(0, out[2]), 2.2)),
  ];
}

/**
 * GLSL ES 3.00 Troy Sobotka AgX tonemapping chunk (`vec3 vkAgXTonemap(vec3 col)`).
 */
export const AGX_TONEMAP_GLSL = /* glsl */ `
vec3 _vkAgXContrastPoly(vec3 x) {
  vec3 v = clamp(x, 0.0, 1.0);
  vec3 x2 = v * v;
  vec3 x4 = x2 * x2;
  return 15.5 * x4 * x2
    - 40.14 * x4 * v
    + 31.96 * x4
    - 6.868 * x2 * v
    + 0.4298 * x2
    + 0.1191 * v
    - 0.00232;
}

// Troy Sobotka AgX base tonemap (linear Rec.709/sRGB HDR -> linear [0, 1]).
vec3 vkAgXTonemap(vec3 col) {
  const mat3 agxInset = mat3(
    0.842479062253094, 0.0423282422610123, 0.0423756549057051,
    0.0784335999999992, 0.878468636469772, 0.0784336,
    0.0792237451477643, 0.0791661274605434, 0.879142973793104
  );
  const mat3 agxOutset = mat3(
    1.19687900512017, -0.0528968517574562, -0.0529716355144438,
    -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
    -0.0990297440797205, -0.0989611768448433, 1.15107367264116
  );
  const float minEv = -12.47393;
  const float maxEv = 4.026069;

  vec3 v = agxInset * max(col, vec3(0.0));
  v = clamp(log2(max(v, vec3(1e-10))), minEv, maxEv);
  v = (v - minEv) / (maxEv - minEv);
  v = max(_vkAgXContrastPoly(v), vec3(0.0));
  v = agxOutset * v;
  return clamp(pow(max(v, vec3(0.0)), vec3(2.2)), 0.0, 1.0);
}
`;

/**
 * Planckian blackbody color-temperature approximation (1000..40000 K) -> sRGB [0, 1].
 */
export function kelvinToRGB(kelvin) {
  const t = clamp(kelvin, 1000, 40000) / 100;
  let r;
  let g;
  let b;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(Math.max(1, t)) - 161.1195681661;
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(Math.max(1, t - 10)) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(Math.max(1, t - 60), -0.1332047592);
    g = 288.1221695283 * Math.pow(Math.max(1, t - 60), -0.0755148492);
    b = 255;
  }
  return [clamp01(r / 255), clamp01(g / 255), clamp01(b / 255)];
}

/**
 * Solar azimuth, elevation, and Y-up unit direction vector (North=-Z, East=+X, Up=+Y).
 */
export function computeSunPosition({ dayOfYear = 172, hour = 12, latDeg = 48.85, lonDeg = 2.35 } = {}) {
  const doy = clamp(dayOfYear, 1, 366);
  const hr = finite(hour, 12);
  const lat = clamp(latDeg, -89.999, 89.999) * DEG_TO_RAD;
  const lon = clamp(lonDeg, -180, 180);

  const gamma = (TWO_PI / 365) * (doy - 1 + (hr - 12) / 24);
  const eqTime = 229.18 * (
    0.000075
    + 0.001868 * Math.cos(gamma)
    - 0.032077 * Math.sin(gamma)
    - 0.014615 * Math.cos(2 * gamma)
    - 0.040849 * Math.sin(2 * gamma)
  );
  const decl = (
    0.006918
    - 0.399912 * Math.cos(gamma)
    + 0.070257 * Math.sin(gamma)
    - 0.006758 * Math.cos(2 * gamma)
    + 0.000907 * Math.sin(2 * gamma)
    - 0.002697 * Math.cos(3 * gamma)
    + 0.00148 * Math.sin(3 * gamma)
  );

  const trueSolarTimeMin = ((hr * 60 + eqTime + 4 * lon) % 1440 + 1440) % 1440;
  const hourAngleRad = (trueSolarTimeMin / 4 - 180) * DEG_TO_RAD;

  const sinEl = clamp(
    Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(hourAngleRad),
    -1,
    1,
  );
  const elevationRad = Math.asin(sinEl);
  const cosEl = Math.cos(elevationRad);

  const sinAz = -Math.cos(decl) * Math.sin(hourAngleRad);
  const cosAz = Math.sin(decl) * Math.cos(lat) - Math.cos(decl) * Math.sin(lat) * Math.cos(hourAngleRad);
  let azimuthRad = Math.atan2(sinAz, cosAz);
  if (azimuthRad < 0) azimuthRad += TWO_PI;

  const dir = normalize3(
    cosEl * Math.sin(azimuthRad),
    sinEl,
    -cosEl * Math.cos(azimuthRad),
    [0, 1, 0],
  );

  return {
    azimuthRad,
    elevationRad,
    dir,
    isDay: elevationRad > 0,
  };
}

/**
 * Project an environment direction callback `sampleDirFn(dir)` onto 9 RGB real spherical harmonics
 * (`Float32Array(27)`) using deterministic Fibonacci sphere quadrature.
 */
export function projectEnvToSH9(sampleDirFn, { samples = 64 } = {}) {
  const out = new Float32Array(27);
  if (typeof sampleDirFn !== 'function') return out;
  const n = Math.max(1, Math.floor(finite(samples, 64)));
  const weight = (4 * PI) / n;

  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const rad = Math.sqrt(Math.max(0, 1 - y * y));
    const phi = GOLDEN_ANGLE * i;
    const x = Math.cos(phi) * rad;
    const z = Math.sin(phi) * rad;
    const rgb = sampleDirFn([x, y, z]);
    const r = Math.max(0, finite(rgb && rgb[0], 0));
    const g = Math.max(0, finite(rgb && rgb[1], 0));
    const b = Math.max(0, finite(rgb && rgb[2], 0));

    const b0 = SH_Y0;
    const b1 = SH_Y1 * y;
    const b2 = SH_Y1 * z;
    const b3 = SH_Y1 * x;
    const b4 = SH_Y2_XY * x * y;
    const b5 = SH_Y2_XY * y * z;
    const b6 = SH_Y2_Z * (3 * z * z - 1);
    const b7 = SH_Y2_XY * x * z;
    const b8 = SH_Y2_X2Y2 * (x * x - y * y);
    const basis = [b0, b1, b2, b3, b4, b5, b6, b7, b8];

    for (let k = 0; k < 9; k++) {
      const w = basis[k] * weight;
      const o = k * 3;
      out[o] += r * w;
      out[o + 1] += g * w;
      out[o + 2] += b * w;
    }
  }
  return out;
}

/**
 * Evaluate Ramamoorthi-Hanrahan (2001) diffuse irradiance `E(n)` (pi * L_const for constant radiance)
 * from a 27-float SH9 projection produced by `projectEnvToSH9`.
 */
export function evalSH9Irradiance(sh9, nx, ny, nz) {
  if (!sh9 || sh9.length < 27) return [0, 0, 0];
  const n = normalize3(nx, ny, nz, [0, 1, 0]);
  const x = n[0];
  const y = n[1];
  const z = n[2];

  const weights = [
    SH_IRR_A0,
    SH_IRR_A1 * y,
    SH_IRR_A1 * z,
    SH_IRR_A1 * x,
    SH_IRR_A2_XY * x * y,
    SH_IRR_A2_XY * y * z,
    SH_IRR_A2_Z * (3 * z * z - 1),
    SH_IRR_A2_XY * x * z,
    SH_IRR_A2_X2Y2 * (x * x - y * y),
  ];

  let r = 0;
  let g = 0;
  let b = 0;
  for (let k = 0; k < 9; k++) {
    const o = k * 3;
    const w = weights[k];
    r += finite(sh9[o], 0) * w;
    g += finite(sh9[o + 1], 0) * w;
    b += finite(sh9[o + 2], 0) * w;
  }
  return [Math.max(0, r), Math.max(0, g), Math.max(0, b)];
}

/**
 * Bake split-sum GGX BRDF integration lookup table (`size * size * 2` [scale, bias] in [0, 1]).
 * Axis U = NoV, Axis V = roughness.
 */
export function bakeBRDFIntegrationLUT(size = 32) {
  const s = Math.max(2, Math.floor(finite(size, 32)));
  const data = new Float32Array(s * s * 2);
  const sampleCount = 128;

  for (let y = 0; y < s; y++) {
    const roughness = clamp((y + 0.5) / s, 1e-3, 1.0);
    for (let x = 0; x < s; x++) {
      const noV = clamp((x + 0.5) / s, 1e-4, 1.0);
      const vx = Math.sqrt(Math.max(0, 1 - noV * noV));
      const vz = noV;
      let accA = 0;
      let accB = 0;

      for (let i = 0; i < sampleCount; i++) {
        const xi1 = i / sampleCount;
        const xi2 = radicalInverse(i, 2);
        const h = sampleGGXHalfVector(xi1, xi2, roughness);
        const voH = Math.max(0, vx * h[0] + vz * h[2]);
        const lz = 2 * voH * h[2] - vz;
        const noL = Math.max(0, lz);
        const noH = Math.max(0, h[2]);
        if (noL > 0 && noH > 0) {
          const g = geometrySchlickGGXIBL(noV, noL, roughness);
          const gVis = (g * voH) / Math.max(1e-6, noH * noV);
          const fc = Math.pow(1 - voH, 5);
          accA += (1 - fc) * gVis;
          accB += fc * gVis;
        }
      }

      const idx = (y * s + x) * 2;
      data[idx] = clamp01(accA / sampleCount);
      data[idx + 1] = clamp01(accB / sampleCount);
    }
  }
  return { size: s, data };
}

/**
 * Physically grounded single-scattering Rayleigh + Henyey-Greenstein Mie sky radiance [r, g, b].
 */
export function computeRayleighMieSky(dir, sunDir, { turbidity = 2.2 } = {}) {
  const d = normalize3(dir && dir[0], dir && dir[1], dir && dir[2], [0, 1, 0]);
  const s = normalize3(sunDir && sunDir[0], sunDir && sunDir[1], sunDir && sunDir[2], [0, 0.5, 0.866]);
  const turb = clamp(turbidity, 1.0, 10.0);

  const cosTheta = clamp(d[0] * s[0] + d[1] * s[1] + d[2] * s[2], -1, 1);
  const phaseR = (3 / (16 * PI)) * (1 + cosTheta * cosTheta);
  const g = 0.76;
  const g2 = g * g;
  const phaseM = ((1 - g2) / (4 * PI)) / Math.pow(Math.max(1e-3, 1 + g2 - 2 * g * cosTheta), 1.5);

  // Normalized Rayleigh optical scattering ratios (strongest at blue wavelengths).
  const betaR = [0.21, 0.49, 1.0];
  const betaM = 0.08 * (turb - 0.8);

  const viewY = Math.max(0.0, d[1]);
  const sunY = s[1];
  const viewAirmass = 1 / (viewY + 0.12);
  const sunAirmass = 1 / (Math.max(0.0, sunY) + 0.10);

  // Transmittance through atmosphere along sun path produces warm amber/crimson sunsets.
  const sunExtR = Math.exp(-betaR[0] * 0.34 * sunAirmass - betaM * 0.09 * sunAirmass);
  const sunExtG = Math.exp(-betaR[1] * 0.34 * sunAirmass - betaM * 0.09 * sunAirmass);
  const sunExtB = Math.exp(-betaR[2] * 0.34 * sunAirmass - betaM * 0.09 * sunAirmass);

  const viewWeight = 1 - Math.exp(-0.28 * viewAirmass);
  const dayFactor = clamp01((sunY + 0.18) / 0.28);
  const sunIntensity = 4.2 * dayFactor;

  const rayR = betaR[0] * phaseR * 3.8 * viewWeight;
  const rayG = betaR[1] * phaseR * 3.8 * viewWeight;
  const rayB = betaR[2] * phaseR * 3.8 * viewWeight;

  const mieTerm = betaM * phaseM * 0.65 * viewWeight;
  const horizonGlow = Math.exp(-viewY * 6.5) * 0.32 * (0.6 + 0.4 * Math.max(0, cosTheta)) * dayFactor;

  // Crisp subtle solar aureole when looking toward the visible sun.
  const sunMask = clamp01((sunY + 0.03) / 0.08);
  const disc = Math.pow(Math.max(0, cosTheta), 96) * 2.5 * sunMask;

  // Smooth ground attenuation below horizon + subtle twilight/night residual sky.
  const groundFade = d[1] >= 0 ? 1 : clamp01(1 + d[1] * 2.5) * 0.35 + 0.08;
  const nightR = 0.008;
  const nightG = 0.012;
  const nightB = 0.028;

  const outR = (sunIntensity * sunExtR * (rayR + mieTerm + disc) + horizonGlow * sunExtR + nightR) * groundFade;
  const outG = (sunIntensity * sunExtG * (rayG + mieTerm + disc) + horizonGlow * sunExtG * 0.88 + nightG) * groundFade;
  const outB = (sunIntensity * sunExtB * (rayB + mieTerm + disc) + horizonGlow * sunExtB * 0.72 + nightB) * groundFade;

  return [
    Math.max(0, finite(outR, 0)),
    Math.max(0, finite(outG, 0)),
    Math.max(0, finite(outB, 0)),
  ];
}

/**
 * Simulate color vision deficiency (`protanopia`, `deuteranopia`, `tritanopia`) in linear RGB
 * using Machado et al. (2009) severity-1.0 matrices, returning encoded sRGB [0, 1].
 */
export function simulateColorBlindness(r, g, b, mode = 'deuteranopia') {
  const mat = CVD_MATRICES[mode] || CVD_MATRICES.normal;
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);
  const sim = mat3MulVec(mat, lr, lg, lb);
  return [linearToSrgb(sim[0]), linearToSrgb(sim[1]), linearToSrgb(sim[2])];
}

/**
 * Extract dominant colors from an RGBA image using deterministic seeded K-Means++ in OKLab space.
 */
export function extractDominantPaletteKMeans(rgba, width, height, { k = 5, iterations = 8, seed = 42 } = {}) {
  if (!rgba || rgba.length === 0) return [];
  const { pixels, stride, scale } = detectImageScaleAndStride(rgba, width, height);
  if (pixels === 0) return [];

  const maxSamples = 4096;
  const step = Math.max(1, Math.floor(pixels / maxSamples));
  const samples = [];
  const labs = [];

  for (let p = 0; p < pixels; p += step) {
    const base = p * stride;
    if (base + (stride >= 3 ? 2 : 0) >= rgba.length) break;
    const a = stride === 4 ? finite(rgba[base + 3], 255) * scale : 1;
    if (a < 0.05) continue;
    const r = clamp01(rgba[base] * scale);
    const g = stride >= 3 ? clamp01(rgba[base + 1] * scale) : r;
    const b = stride >= 3 ? clamp01(rgba[base + 2] * scale) : r;
    samples.push([r, g, b]);
    labs.push(rgbToOklab(r, g, b));
  }

  if (samples.length === 0) return [];

  const targetK = clamp(Math.floor(finite(k, 5)), 1, samples.length);
  const iters = Math.max(1, Math.floor(finite(iterations, 8)));
  const rng = mulberry32(seed);

  // Deterministic K-Means++ centroid seeding.
  const centroids = [];
  const firstIdx = Math.floor(rng() * samples.length);
  centroids.push([labs[firstIdx][0], labs[firstIdx][1], labs[firstIdx][2]]);

  const distSq = new Float64Array(samples.length);
  while (centroids.length < targetK) {
    let total = 0;
    for (let i = 0; i < labs.length; i++) {
      let best = Infinity;
      const li = labs[i];
      for (let c = 0; c < centroids.length; c++) {
        const ce = centroids[c];
        const d0 = li[0] - ce[0];
        const d1 = li[1] - ce[1];
        const d2 = li[2] - ce[2];
        const d = d0 * d0 + d1 * d1 + d2 * d2;
        if (d < best) best = d;
      }
      distSq[i] = best;
      total += best;
    }
    if (total <= 1e-12) {
      const idx = Math.floor(rng() * samples.length);
      centroids.push([labs[idx][0], labs[idx][1], labs[idx][2]]);
      continue;
    }
    let pick = rng() * total;
    let chosen = samples.length - 1;
    for (let i = 0; i < samples.length; i++) {
      pick -= distSq[i];
      if (pick <= 0) {
        chosen = i;
        break;
      }
    }
    centroids.push([labs[chosen][0], labs[chosen][1], labs[chosen][2]]);
  }

  const assign = new Uint16Array(samples.length);
  const counts = new Uint32Array(targetK);
  const sums = new Float64Array(targetK * 3);

  for (let iter = 0; iter < iters; iter++) {
    counts.fill(0);
    sums.fill(0);
    for (let i = 0; i < labs.length; i++) {
      const li = labs[i];
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let c = 0; c < targetK; c++) {
        const ce = centroids[c];
        const d0 = li[0] - ce[0];
        const d1 = li[1] - ce[1];
        const d2 = li[2] - ce[2];
        const d = d0 * d0 + d1 * d1 + d2 * d2;
        if (d < bestDist) {
          bestDist = d;
          bestIdx = c;
        }
      }
      assign[i] = bestIdx;
      counts[bestIdx]++;
      const o = bestIdx * 3;
      sums[o] += li[0];
      sums[o + 1] += li[1];
      sums[o + 2] += li[2];
    }
    for (let c = 0; c < targetK; c++) {
      if (counts[c] > 0) {
        const inv = 1 / counts[c];
        const o = c * 3;
        centroids[c][0] = sums[o] * inv;
        centroids[c][1] = sums[o + 1] * inv;
        centroids[c][2] = sums[o + 2] * inv;
      } else {
        const fallback = Math.floor(rng() * samples.length);
        centroids[c][0] = labs[fallback][0];
        centroids[c][1] = labs[fallback][1];
        centroids[c][2] = labs[fallback][2];
      }
    }
  }

  const rgbSums = new Float64Array(targetK * 3);
  counts.fill(0);
  for (let i = 0; i < samples.length; i++) {
    const c = assign[i];
    counts[c]++;
    const o = c * 3;
    rgbSums[o] += samples[i][0];
    rgbSums[o + 1] += samples[i][1];
    rgbSums[o + 2] += samples[i][2];
  }

  const palette = [];
  for (let c = 0; c < targetK; c++) {
    if (counts[c] === 0) continue;
    const inv = 1 / counts[c];
    const o = c * 3;
    const r = clamp01(rgbSums[o] * inv);
    const g = clamp01(rgbSums[o + 1] * inv);
    const b = clamp01(rgbSums[o + 2] * inv);
    palette.push({
      rgb: [r, g, b],
      hex: rgbToHex(r, g, b),
      weight: counts[c] / samples.length,
    });
  }
  palette.sort((a, b) => b.weight - a.weight);
  return palette;
}

// ============================================================================
// NH-051..060
// ============================================================================

/**
 * Generate a perceptually uniform light -> dark OKLCH tonal ramp from `baseHex`.
 */
export function generateOklchRamp(baseHex, steps = 9) {
  const n = Math.max(2, Math.floor(finite(steps, 9)));
  const srgb = parseHexColor(baseHex);
  const lab = rgbToOklab(srgb[0], srgb[1], srgb[2]);
  const baseC = Math.hypot(lab[1], lab[2]);
  let baseH = Math.atan2(lab[2], lab[1]) / DEG_TO_RAD;
  if (baseH < 0) baseH += 360;

  const lMax = 0.96;
  const lMin = 0.16;
  const out = [];

  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const L = lMax + (lMin - lMax) * t;
    // Taper chroma cleanly at light/dark ends while preserving midtone vibrancy.
    const env = Math.sin(clamp01(t * 0.88 + 0.06) * PI);
    const desiredC = baseC * (0.28 + 0.82 * env);
    const fitted = fitOklchToSrgb(L, desiredC, baseH);
    out.push({
      step: i,
      L,
      C: fitted.C,
      h: baseH,
      hex: rgbToHex(fitted.rgb[0], fitted.rgb[1], fitted.rgb[2]),
      rgb: fitted.rgb,
    });
  }
  return out;
}

/**
 * Compute camera exposure value EV100 from f-stop aperture, shutter speed (seconds), and ISO.
 */
export function computeExposureEV100(aperture = 4, shutterSec = 1 / 60, iso = 100) {
  const N = Math.max(1e-4, finite(aperture, 4));
  const t = Math.max(1e-7, finite(shutterSec, 1 / 60));
  const s = Math.max(1e-4, finite(iso, 100));
  return Math.log2(((N * N) / t) * (100 / s));
}

/**
 * Convert EV100 to linear exposure multiplier `1 / (1.2 * 2^ev100)`.
 */
export function ev100ToExposure(ev100) {
  const ev = finite(ev100, 0);
  return 1 / (1.2 * Math.pow(2, clamp(ev, -30, 30)));
}

/**
 * Evaluate Schlick Fresnel approximation `f0 + (1 - f0) * (1 - cosTheta)^5`.
 */
export function evalSchlickFresnel(cosTheta, f0) {
  const c = clamp01(cosTheta);
  const base = clamp01(f0);
  return clamp01(base + (1 - base) * Math.pow(1 - c, 5));
}

/**
 * Convert dielectric index of refraction (IOR) to normal-incidence reflectance `F0 = ((n-1)/(n+1))^2`.
 */
export function iorToF0(ior) {
  const n = Math.max(1e-4, finite(ior, 1.5));
  const r = (n - 1) / (n + 1);
  return clamp01(r * r);
}

/**
 * Frozen physical index-of-refraction (IOR) reference table at visible light (~589 nm).
 * Metallic entries store the real refractive index `n`.
 */
export const PHYS_IOR_TABLE = Object.freeze({
  vacuum: 1.0,
  air: 1.000293,
  water: 1.333,
  ice: 1.31,
  milk: 1.35,
  ethanol: 1.361,
  cornea: 1.376,
  silicone: 1.404,
  oliveOil: 1.47,
  acrylic: 1.49,
  glass: 1.52,
  quartz: 1.544,
  amber: 1.55,
  emerald: 1.58,
  ruby: 1.77,
  sapphire: 1.77,
  diamond: 2.417,
  gold: 0.47,
  silver: 0.135,
  copper: 0.46,
  aluminum: 1.39,
  titanium: 2.16,
});

/**
 * Compute structural similarity index (SSIM) over normalized luminance of two equal-sized images.
 * Returns `{ ssim, meanA, meanB }` with `ssim === 1.0` for identical images.
 */
export function computeSSIM(imgA, imgB, width, height) {
  if (!imgA || !imgB || imgA.length === 0 || imgB.length === 0) {
    return { ssim: 1.0, meanA: 0, meanB: 0 };
  }
  const infoA = detectImageScaleAndStride(imgA, width, height);
  const infoB = detectImageScaleAndStride(imgB, width, height);
  const w = infoA.w;
  const h = infoA.h;
  const pixels = w * h;
  if (pixels === 0) return { ssim: 1.0, meanA: 0, meanB: 0 };

  const lumA = new Float64Array(pixels);
  const lumB = new Float64Array(pixels);
  let meanA = 0;
  let meanB = 0;
  let exactSame = true;

  for (let p = 0; p < pixels; p++) {
    const oA = p * infoA.stride;
    const oB = p * infoB.stride;
    const ya = infoA.stride >= 3
      ? (0.2126 * imgA[oA] + 0.7152 * imgA[oA + 1] + 0.0722 * imgA[oA + 2]) * infoA.scale
      : imgA[oA] * infoA.scale;
    const yb = infoB.stride >= 3
      ? (0.2126 * imgB[oB] + 0.7152 * imgB[oB + 1] + 0.0722 * imgB[oB + 2]) * infoB.scale
      : imgB[oB] * infoB.scale;
    const ca = clamp01(ya);
    const cb = clamp01(yb);
    lumA[p] = ca;
    lumB[p] = cb;
    meanA += ca;
    meanB += cb;
    if (ca !== cb) exactSame = false;
  }

  meanA /= pixels;
  meanB /= pixels;
  if (exactSame) return { ssim: 1.0, meanA, meanB };

  const C1 = 0.01 * 0.01;
  const C2 = 0.03 * 0.03;
  const win = Math.min(8, w, h);
  const step = Math.max(1, Math.min(4, win));

  let acc = 0;
  let windows = 0;

  for (let y0 = 0; y0 <= h - win; y0 += step) {
    for (let x0 = 0; x0 <= w - win; x0 += step) {
      let muA = 0;
      let muB = 0;
      const n = win * win;
      for (let dy = 0; dy < win; dy++) {
        const row = (y0 + dy) * w + x0;
        for (let dx = 0; dx < win; dx++) {
          muA += lumA[row + dx];
          muB += lumB[row + dx];
        }
      }
      muA /= n;
      muB /= n;

      let varA = 0;
      let varB = 0;
      let cov = 0;
      for (let dy = 0; dy < win; dy++) {
        const row = (y0 + dy) * w + x0;
        for (let dx = 0; dx < win; dx++) {
          const da = lumA[row + dx] - muA;
          const db = lumB[row + dx] - muB;
          varA += da * da;
          varB += db * db;
          cov += da * db;
        }
      }
      const denomN = n > 1 ? (n - 1) : 1;
      varA /= denomN;
      varB /= denomN;
      cov /= denomN;

      const num = (2 * muA * muB + C1) * (2 * cov + C2);
      const den = (muA * muA + muB * muB + C1) * (varA + varB + C2);
      acc += num / den;
      windows++;
    }
  }

  const ssim = windows > 0 ? clamp(acc / windows, -1, 1) : 1.0;
  return { ssim, meanA, meanB };
}

/**
 * Compute Peak Signal-to-Noise Ratio (dB) between two flat image buffers (`Infinity` when identical).
 */
export function computePSNR(imgA, imgB) {
  if (!imgA || !imgB) return Infinity;
  const n = Math.min(imgA.length, imgB.length);
  if (n === 0) return Infinity;

  const isFloat = (
    imgA instanceof Float32Array || imgA instanceof Float64Array
    || imgB instanceof Float32Array || imgB instanceof Float64Array
  );
  let maxPeak = isFloat ? 1.0 : 255.0;
  if (!isFloat && !ArrayBuffer.isView(imgA) && !ArrayBuffer.isView(imgB)) {
    let maxV = 0;
    const cap = Math.min(n, 4096);
    for (let i = 0; i < cap; i++) {
      if (imgA[i] > maxV) maxV = imgA[i];
      if (imgB[i] > maxV) maxV = imgB[i];
    }
    maxPeak = maxV > 1 ? 255.0 : 1.0;
  }

  let sse = 0;
  for (let i = 0; i < n; i++) {
    const d = finite(imgA[i], 0) - finite(imgB[i], 0);
    sse += d * d;
  }
  const mse = sse / n;
  if (mse <= 0) return Infinity;
  return 10 * Math.log10((maxPeak * maxPeak) / mse);
}

/**
 * Generate a tileable deterministic 2D blue-noise rank field (`size * size` values in [0, 1])
 * using toroidal void-and-cluster optimization.
 */
export function generateBlueNoise2D(size = 32, seed = 1337) {
  const s = Math.max(1, Math.min(64, Math.floor(finite(size, 32))));
  const n = s * s;
  const out = new Float32Array(n);
  if (n === 1) {
    out[0] = 0.5;
    return out;
  }

  const rng = mulberry32(seed);
  const sigma = 1.5;
  const inv2Sig2 = 1 / (2 * sigma * sigma);
  const radius = Math.min(Math.floor(s / 2), 4);
  const kLen = 2 * radius + 1;
  const kernel = new Float64Array(kLen * kLen);
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      kernel[(dy + radius) * kLen + (dx + radius)] = Math.exp(-(dx * dx + dy * dy) * inv2Sig2);
    }
  }

  function addEnergy(energy, idx, sign) {
    const px = idx % s;
    const py = (idx - px) / s;
    for (let dy = -radius; dy <= radius; dy++) {
      let yy = py + dy;
      if (yy < 0) yy += s;
      else if (yy >= s) yy -= s;
      const row = yy * s;
      const kRow = (dy + radius) * kLen;
      for (let dx = -radius; dx <= radius; dx++) {
        let xx = px + dx;
        if (xx < 0) xx += s;
        else if (xx >= s) xx -= s;
        energy[row + xx] += sign * kernel[kRow + (dx + radius)];
      }
    }
  }

  function findTightestCluster(binary, energy) {
    let bestIdx = 0;
    let bestE = -Infinity;
    for (let i = 0; i < n; i++) {
      if (binary[i] === 1 && energy[i] > bestE) {
        bestE = energy[i];
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function findLargestVoid(binary, energy) {
    let bestIdx = 0;
    let bestE = Infinity;
    for (let i = 0; i < n; i++) {
      if (binary[i] === 0 && energy[i] < bestE) {
        bestE = energy[i];
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  const initBinary = new Uint8Array(n);
  const initEnergy = new Float64Array(n);
  const initCount = Math.max(1, Math.min(n - 1, Math.floor(n * 0.1)));

  // Initial deterministic seed pattern.
  let placed = 0;
  while (placed < initCount) {
    const idx = Math.floor(rng() * n);
    if (initBinary[idx] === 0) {
      initBinary[idx] = 1;
      addEnergy(initEnergy, idx, 1);
      placed++;
    }
  }

  // Relax initial pattern: move tightest cluster point into largest void.
  const maxRelax = Math.min(n, 256);
  for (let step = 0; step < maxRelax; step++) {
    const clusterIdx = findTightestCluster(initBinary, initEnergy);
    initBinary[clusterIdx] = 0;
    addEnergy(initEnergy, clusterIdx, -1);
    const voidIdx = findLargestVoid(initBinary, initEnergy);
    initBinary[voidIdx] = 1;
    addEnergy(initEnergy, voidIdx, 1);
    if (voidIdx === clusterIdx) break;
  }

  const ranks = new Uint32Array(n);

  // Phase 1: remove tightest cluster points down to rank 0.
  const p1Bin = new Uint8Array(initBinary);
  const p1Energy = new Float64Array(initEnergy);
  for (let r = initCount - 1; r >= 0; r--) {
    const cIdx = findTightestCluster(p1Bin, p1Energy);
    p1Bin[cIdx] = 0;
    addEnergy(p1Energy, cIdx, -1);
    ranks[cIdx] = r;
  }

  // Phase 2: fill largest voids up to floor(n / 2).
  const p2Bin = new Uint8Array(initBinary);
  const p2Energy = new Float64Array(initEnergy);
  const half = Math.floor(n / 2);
  let r = initCount;
  while (r < half) {
    const vIdx = findLargestVoid(p2Bin, p2Energy);
    p2Bin[vIdx] = 1;
    addEnergy(p2Energy, vIdx, 1);
    ranks[vIdx] = r++;
  }

  // Phase 3: invert remaining majority pixels and remove tightest clusters of zeros.
  const invBin = new Uint8Array(n);
  const invEnergy = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (p2Bin[i] === 0) {
      invBin[i] = 1;
      addEnergy(invEnergy, i, 1);
    }
  }
  while (r < n) {
    const cIdx = findTightestCluster(invBin, invEnergy);
    invBin[cIdx] = 0;
    addEnergy(invEnergy, cIdx, -1);
    ranks[cIdx] = r++;
  }

  const denom = n > 1 ? (n - 1) : 1;
  for (let i = 0; i < n; i++) {
    out[i] = ranks[i] / denom;
  }
  return out;
}

/**
 * Compute luminance histogram (`bins` count), interpolated percentiles (`p01`, `p50`, `p99`),
 * and clipped shadow/highlight fractions in [0, 1].
 */
export function computeHistogramLuma(rgba, width, height, bins = 64) {
  const numBins = Math.max(2, Math.floor(finite(bins, 64)));
  const hist = new Uint32Array(numBins);
  if (!rgba || rgba.length === 0) {
    return { bins: hist, p01: 0, p50: 0, p99: 0, clippedLow: 0, clippedHigh: 0 };
  }
  const { pixels, stride, scale } = detectImageScaleAndStride(rgba, width, height);
  if (pixels === 0) {
    return { bins: hist, p01: 0, p50: 0, p99: 0, clippedLow: 0, clippedHigh: 0 };
  }

  let lowCount = 0;
  let highCount = 0;
  let valid = 0;
  for (let p = 0; p < pixels; p++) {
    const base = p * stride;
    if (base >= rgba.length) break;
    const y = stride >= 3
      ? clamp01((0.2126 * rgba[base] + 0.7152 * rgba[base + 1] + 0.0722 * rgba[base + 2]) * scale)
      : clamp01(rgba[base] * scale);
    const bi = Math.min(numBins - 1, Math.floor(y * numBins));
    hist[bi]++;
    if (y <= 1 / 255) lowCount++;
    if (y >= 254 / 255) highCount++;
    valid++;
  }

  if (valid === 0) {
    return { bins: hist, p01: 0, p50: 0, p99: 0, clippedLow: 0, clippedHigh: 0 };
  }

  const percentile = (q) => {
    const target = clamp01(q) * valid;
    let acc = 0;
    for (let i = 0; i < numBins; i++) {
      const c = hist[i];
      if (acc + c >= target) {
        const frac = c > 0 ? (target - acc) / c : 0;
        return clamp01((i + frac) / numBins);
      }
      acc += c;
    }
    return 1;
  };

  return {
    bins: hist,
    p01: percentile(0.01),
    p50: percentile(0.5),
    p99: percentile(0.99),
    clippedLow: lowCount / valid,
    clippedHigh: highCount / valid,
  };
}

/**
 * Prefilter an equirectangular HDR environment callback `envFn(dir)` with GGX importance sampling.
 * Returns `{ width, height, data: Float32Array }` (linear RGBA, `width = height = size`).
 */
export function bakePrefilteredSpecularMip(envFn, size = 16, roughness = 0.25) {
  const s = Math.max(1, Math.floor(finite(size, 16)));
  const r = clamp(roughness, 0, 1);
  const data = new Float32Array(s * s * 4);
  if (typeof envFn !== 'function') return { width: s, height: s, data };

  const sampleCount = r <= 1e-4 ? 1 : 32;
  for (let py = 0; py < s; py++) {
    const v = (py + 0.5) / s;
    const theta = v * PI;
    const sinTheta = Math.sin(theta);
    const cosTheta = Math.cos(theta);
    for (let px = 0; px < s; px++) {
      const u = (px + 0.5) / s;
      const phi = (u - 0.5) * TWO_PI;
      const nx = sinTheta * Math.cos(phi);
      const ny = cosTheta;
      const nz = sinTheta * Math.sin(phi);
      const o = (py * s + px) * 4;

      if (sampleCount === 1) {
        const col = envFn([nx, ny, nz]);
        data[o] = Math.max(0, finite(col && col[0], 0));
        data[o + 1] = Math.max(0, finite(col && col[1], 0));
        data[o + 2] = Math.max(0, finite(col && col[2], 0));
        data[o + 3] = 1;
        continue;
      }

      const [t, b, n] = makeBasis(nx, ny, nz);
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let totalWeight = 0;
      for (let i = 0; i < sampleCount; i++) {
        const hLocal = sampleGGXHalfVector(i / sampleCount, radicalInverse(i, 2), Math.max(1e-3, r));
        const hx = t[0] * hLocal[0] + b[0] * hLocal[1] + n[0] * hLocal[2];
        const hy = t[1] * hLocal[0] + b[1] * hLocal[1] + n[1] * hLocal[2];
        const hz = t[2] * hLocal[0] + b[2] * hLocal[1] + n[2] * hLocal[2];
        // V == N assumption (Karis 2013 split-sum approximation).
        const voH = Math.max(0, hx * nx + hy * ny + hz * nz);
        const lx = 2 * voH * hx - nx;
        const ly = 2 * voH * hy - ny;
        const lz = 2 * voH * hz - nz;
        const noL = Math.max(0, lx * nx + ly * ny + lz * nz);
        if (noL > 0) {
          const col = envFn([lx, ly, lz]);
          accR += Math.max(0, finite(col && col[0], 0)) * noL;
          accG += Math.max(0, finite(col && col[1], 0)) * noL;
          accB += Math.max(0, finite(col && col[2], 0)) * noL;
          totalWeight += noL;
        }
      }
      if (totalWeight > 0) {
        const inv = 1 / totalWeight;
        data[o] = accR * inv;
        data[o + 1] = accG * inv;
        data[o + 2] = accB * inv;
      }
      data[o + 3] = 1;
    }
  }
  return { width: s, height: s, data };
}

/**
 * Generate an interleaved 2D Halton low-discrepancy sequence (`Float32Array(count * 2)` in [0, 1)).
 */
export function generateHaltonSequence(count = 64, baseX = 2, baseY = 3) {
  const n = Math.max(0, Math.floor(finite(count, 64)));
  const out = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    out[i * 2] = radicalInverse(i + 1, baseX);
    out[i * 2 + 1] = radicalInverse(i + 1, baseY);
  }
  return out;
}

/**
 * Generate an interleaved 2D Sobol sequence (`Float32Array(count * 2)` in [0, 1))
 * using Joe & Kuo direction numbers (dim 0: Van der Corput; dim 1: s=1, a=0, m_1=1).
 */
export function generateSobol2D(count = 64) {
  const n = Math.max(0, Math.floor(finite(count, 64)));
  const out = new Float32Array(n * 2);
  if (n === 0) return out;

  const v0 = new Uint32Array(32);
  const v1 = new Uint32Array(32);
  v0[0] = 0x80000000;
  v1[0] = 0x80000000;
  for (let k = 1; k < 32; k++) {
    v0[k] = (0x80000000 >>> k) >>> 0;
    v1[k] = (v1[k - 1] ^ (v1[k - 1] >>> 1)) >>> 0;
  }

  let x = 0;
  let y = 0;
  const inv2Pow32 = 1 / 4294967296;
  for (let i = 0; i < n; i++) {
    out[i * 2] = (x >>> 0) * inv2Pow32;
    out[i * 2 + 1] = (y >>> 0) * inv2Pow32;
    // Rightmost zero bit of `i` determines direction vector index for Gray-code transition.
    let c = 0;
    let val = i;
    while ((val & 1) === 1 && c < 31) {
      val >>>= 1;
      c++;
    }
    x = (x ^ v0[c]) >>> 0;
    y = (y ^ v1[c]) >>> 0;
  }
  return out;
}

/**
 * Encode a 3D unit normal onto [0, 1]^2 using octahedral mapping (Cigolle et al. 2014).
 */
export function packNormalOctahedral(nx, ny, nz) {
  const n = normalize3(nx, ny, nz, [0, 0, 1]);
  const invL1 = 1 / Math.max(1e-12, Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2]));
  let ox = n[0] * invL1;
  let oy = n[1] * invL1;
  if (n[2] < 0) {
    const tx = (1 - Math.abs(oy)) * (ox >= 0 ? 1 : -1);
    const ty = (1 - Math.abs(ox)) * (oy >= 0 ? 1 : -1);
    ox = tx;
    oy = ty;
  }
  return [clamp01(ox * 0.5 + 0.5), clamp01(oy * 0.5 + 0.5)];
}

/**
 * Decode an octahedral UV coordinate in [0, 1]^2 back to a unit 3D normal `[nx, ny, nz]`.
 */
export function unpackNormalOctahedral(u, v) {
  let ox = clamp01(u) * 2 - 1;
  let oy = clamp01(v) * 2 - 1;
  const oz = 1 - Math.abs(ox) - Math.abs(oy);
  if (oz < 0) {
    const tx = (1 - Math.abs(oy)) * (ox >= 0 ? 1 : -1);
    const ty = (1 - Math.abs(ox)) * (oy >= 0 ? 1 : -1);
    ox = tx;
    oy = ty;
  }
  return normalize3(ox, oy, oz, [0, 0, 1]);
}

function matPreset(albedoHex, roughness, metallic, ior, f0, sheen, clearcoat, sss) {
  return Object.freeze({ albedoHex, roughness, metallic, ior, f0, sheen, clearcoat, sss });
}

/**
 * Frozen library of 24 physically measured dielectric and metal PBR material presets.
 */
export const PBR_MATERIAL_LIBRARY = Object.freeze({
  // Dielectrics (16)
  plaster: matPreset('#e6e1d6', 0.88, 0.0, 1.50, iorToF0(1.50), 0.0, 0.0, 0.0),
  concrete: matPreset('#8f8d88', 0.90, 0.0, 1.50, iorToF0(1.50), 0.0, 0.0, 0.0),
  granite: matPreset('#757370', 0.62, 0.0, 1.54, iorToF0(1.54), 0.0, 0.0, 0.0),
  marble: matPreset('#ede9e2', 0.18, 0.0, 1.50, iorToF0(1.50), 0.0, 0.25, 0.12),
  oak: matPreset('#8c6239', 0.58, 0.0, 1.52, iorToF0(1.52), 0.0, 0.0, 0.0),
  walnut: matPreset('#5a3c28', 0.42, 0.0, 1.52, iorToF0(1.52), 0.0, 0.15, 0.0),
  linen: matPreset('#dfd8c8', 0.92, 0.0, 1.48, iorToF0(1.48), 0.65, 0.0, 0.0),
  velvet: matPreset('#5c1f2e', 0.95, 0.0, 1.46, iorToF0(1.46), 1.0, 0.0, 0.0),
  leather: matPreset('#5c3a24', 0.48, 0.0, 1.50, iorToF0(1.50), 0.15, 0.20, 0.0),
  rubber: matPreset('#242629', 0.78, 0.0, 1.52, iorToF0(1.52), 0.0, 0.0, 0.0),
  carPaint: matPreset('#9c1c1c', 0.18, 0.15, 1.52, iorToF0(1.52), 0.0, 1.0, 0.0),
  glass: matPreset('#eef6f8', 0.02, 0.0, 1.52, iorToF0(1.52), 0.0, 0.0, 0.0),
  water: matPreset('#cfe8f2', 0.01, 0.0, 1.333, iorToF0(1.333), 0.0, 0.0, 0.0),
  skin: matPreset('#d8a484', 0.46, 0.0, 1.40, iorToF0(1.40), 0.15, 0.0, 0.65),
  jade: matPreset('#4d8c6a', 0.16, 0.0, 1.66, iorToF0(1.66), 0.0, 0.35, 0.45),
  porcelain: matPreset('#f2eee8', 0.12, 0.0, 1.54, iorToF0(1.54), 0.0, 0.90, 0.15),
  // Metals (8)
  gold: matPreset('#f5c55a', 0.18, 1.0, 0.47, 0.94, 0.0, 0.0, 0.0),
  silver: matPreset('#f0f0ec', 0.12, 1.0, 0.135, 0.97, 0.0, 0.0, 0.0),
  copper: matPreset('#d98766', 0.22, 1.0, 0.46, 0.85, 0.0, 0.0, 0.0),
  brass: matPreset('#d4af5c', 0.26, 1.0, 0.52, 0.82, 0.0, 0.0, 0.0),
  bronze: matPreset('#a67547', 0.34, 1.0, 0.85, 0.68, 0.0, 0.0, 0.0),
  iron: matPreset('#6e7276', 0.42, 1.0, 2.86, 0.56, 0.0, 0.0, 0.0),
  titanium: matPreset('#a2a5ab', 0.30, 1.0, 2.16, 0.54, 0.0, 0.0, 0.0),
  aluminum: matPreset('#dcdde0', 0.20, 1.0, 1.39, 0.91, 0.0, 0.0, 0.0),
});
