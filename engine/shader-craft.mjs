// VÆKTOR GLSL ES 3.00 Craft Shader Library & Pure-JS Reference Evaluators.
// Zero `node:` imports, zero `../release/` imports, zero external deps or WebGL context required.

const WAVELENGTHS_NM = [410, 460, 510, 560, 610, 670];
// Normalized spectral-to-RGB tristimulus weights summing cleanly per channel.
const SPECTRAL_R = [0.16, 0.02, 0.04, 0.30, 0.44, 0.34];
const SPECTRAL_G = [0.02, 0.14, 0.38, 0.38, 0.14, 0.02];
const SPECTRAL_B = [0.46, 0.44, 0.14, 0.02, 0.00, 0.00];

const BAYER4_MATRIX = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export const THIN_FILM_IRIDESCENCE_GLSL = /* glsl */ `
// 6-wavelength Snell thin-film interference (410, 460, 510, 560, 610, 670 nm).
vec3 vkThinFilmRGB(float cosTheta, float thicknessNm, float iorFilm) {
  float c0 = clamp(abs(cosTheta), 0.0, 1.0);
  float n1 = 1.0;
  float n2 = max(1.01, iorFilm);
  float sinT2 = max(0.0, (n1 * n1) / (n2 * n2) * (1.0 - c0 * c0));
  float cosT = sqrt(max(0.0, 1.0 - sinT2));
  float opd = 2.0 * n2 * max(0.0, thicknessNm) * cosT;
  float r0 = (n1 - n2) / (n1 + n2);
  float refl = clamp(r0 * r0 + (1.0 - r0 * r0) * pow(1.0 - c0, 5.0), 0.08, 0.96);

  const float w[6] = float[6](410.0, 460.0, 510.0, 560.0, 610.0, 670.0);
  const float wr[6] = float[6](0.16, 0.02, 0.04, 0.30, 0.44, 0.34);
  const float wg[6] = float[6](0.02, 0.14, 0.38, 0.38, 0.14, 0.02);
  const float wb[6] = float[6](0.46, 0.44, 0.14, 0.02, 0.00, 0.00);

  vec3 acc = vec3(0.0);
  const float TWO_PI = 6.28318530718;
  for (int i = 0; i < 6; i++) {
    float phase = TWO_PI * opd / w[i] + 3.14159265359;
    float I = clamp(0.5 + 0.5 * cos(phase), 0.0, 1.0);
    float spec = mix(0.25, 1.0, I);
    acc.r += wr[i] * spec;
    acc.g += wg[i] * spec;
    acc.b += wb[i] * spec;
  }
  return clamp(acc * (0.55 + 0.75 * refl), 0.0, 1.0);
}
`;

export const CHROMATIC_CAUSTICS_GLSL = /* glsl */ `
float _vkCausticHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float _vkVoronoiRidge(vec2 uv, float time) {
  vec2 gv = fract(uv) - 0.5;
  vec2 id = floor(uv);
  float d1 = 8.0;
  float d2 = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 offs = vec2(float(x), float(y));
      float h = _vkCausticHash(id + offs);
      vec2 pt = offs + 0.36 * sin(time * (0.7 + 0.5 * h) + vec2(h * 6.2831, h * 11.73));
      float d = length(pt - gv);
      if (d < d1) { d2 = d1; d1 = d; }
      else if (d < d2) { d2 = d; }
    }
  }
  float ridge = 1.0 - smoothstep(0.0, 0.28, d2 - d1);
  return ridge * ridge;
}

// Chromatic Voronoi caustic shimmer with RGB dispersion.
vec3 vkChromaticCaustics(vec2 uv, float time, float scale, float dispersion) {
  vec2 p = uv * max(0.5, scale);
  vec2 dir = normalize(vec2(0.8, 0.6));
  float off = dispersion * 0.12;
  float r = _vkVoronoiRidge(p + dir * off, time);
  float g = _vkVoronoiRidge(p, time + 0.08);
  float b = _vkVoronoiRidge(p - dir * off, time + 0.16);
  return vec3(r, g, b);
}
`;

export const DROP_FISHEYE_REFRACTION_GLSL = /* glsl */ `
// Spherical water/glass droplet refraction.
// Returns vec4(refractedOffset.xy, fresnel, insideMask).
vec4 vkDropRefract(vec2 localUv, float ior, float radius) {
  float rNorm = length(localUv) / max(1e-4, radius);
  if (rNorm >= 1.0) return vec4(0.0, 0.0, 0.0, 0.0);
  float z = sqrt(max(0.0, 1.0 - rNorm * rNorm));
  vec3 N = normalize(vec3(localUv / max(1e-4, radius), z));
  vec3 V = vec3(0.0, 0.0, 1.0);
  float eta = 1.0 / max(1.01, ior);
  vec3 R = refract(-V, N, eta);
  float f0 = pow((1.0 - ior) / (1.0 + ior), 2.0);
  float fresnel = f0 + (1.0 - f0) * pow(1.0 - clamp(N.z, 0.0, 1.0), 5.0);
  float mask = 1.0 - smoothstep(0.92, 1.0, rNorm);
  return vec4(R.xy * radius * 0.65 * mask, fresnel * mask, mask);
}
`;

export const HALFTONE_DITHER_GLSL = /* glsl */ `
// 45-degree rotated halftone dot mask.
float vkHalftone45(vec2 px, float lum, float cellPx) {
  float cell = max(2.0, cellPx);
  float s = 0.70710678118;
  vec2 rot = vec2(px.x * s - px.y * s, px.x * s + px.y * s);
  vec2 gv = fract(rot / cell) - 0.5;
  float dist = length(gv);
  float r = sqrt(clamp(1.0 - lum, 0.0, 1.0)) * 0.56;
  return 1.0 - smoothstep(r - 0.06, r + 0.06, dist);
}

// 4x4 ordered Bayer threshold in [0, 1).
float vkBayer4(vec2 px) {
  ivec2 p = ivec2(mod(floor(px), 4.0));
  int idx = p.y * 4 + p.x;
  const float m[16] = float[16](
     0.0,  8.0,  2.0, 10.0,
    12.0,  4.0, 14.0,  6.0,
     3.0, 11.0,  1.0,  9.0,
    15.0,  7.0, 13.0,  5.0
  );
  return m[idx] * 0.0625;
}
`;

export const INK_WASH_PAPER_GLSL = /* glsl */ `
float _vkPaperHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

// Cold-press paper fiber + grain tooth modulation.
float vkPaperGrain(vec2 uv, float time, float amount) {
  vec2 p = uv * 240.0 + vec2(time * 0.02, 0.0);
  float n1 = _vkPaperHash(floor(p));
  float n2 = _vkPaperHash(floor(vec2(p.x * 2.2, p.y * 0.45)));
  float fiber = mix(n1, n2, 0.42) * 2.0 - 1.0;
  return 1.0 + fiber * clamp(amount, 0.0, 0.4);
}

// Sumi ink-wash pigment pooling along edges and paper tooth.
vec3 vkInkWash(vec3 baseCol, float edge, float tooth) {
  float pool = clamp(edge, 0.0, 1.0);
  float dry = smoothstep(0.35, 0.92, tooth);
  vec3 pigment = mix(baseCol, baseCol * 0.46, pool * 0.72);
  return mix(pigment, mix(pigment, vec3(0.95, 0.92, 0.85), 0.14), dry * 0.25);
}
`;

export const BILINEAR_BLUR5_GLSL = /* glsl */ `
// 5-tap hardware-bilinear separable Gaussian blur (effective 9-tap support).
vec4 vkBilinearBlur5(sampler2D tex, vec2 uv, vec2 dirTexel) {
  vec4 sum = texture(tex, uv) * 0.2270270270;
  vec2 off1 = dirTexel * 1.3846153846;
  vec2 off2 = dirTexel * 3.2307692308;
  sum += texture(tex, uv + off1) * 0.3162162162;
  sum += texture(tex, uv - off1) * 0.3162162162;
  sum += texture(tex, uv + off2) * 0.0702702703;
  sum += texture(tex, uv - off2) * 0.0702702703;
  return sum;
}
`;

export const PSEUDO_HDR_BLOOM_GLSL = /* glsl */ `
// Encodes linear HDR [0..16] into UNORM8-safe [0..1] via sqrt compression.
vec3 vkPseudoHDREncode(vec3 lin) {
  return sqrt(clamp(lin, 0.0, 16.0) * 0.0625);
}

// Decodes UNORM8 pseudo-HDR [0..1] back to linear HDR [0..16].
vec3 vkPseudoHDRDecode(vec3 enc) {
  vec3 c = clamp(enc, 0.0, 1.0);
  return c * c * 16.0;
}
`;

export const SILHOUETTE_RIM_GLSL = /* glsl */ `
// Backlit silhouette rim mask suitable for paper-cutout & atmospheric subjects.
float vkSilhouetteRim(vec3 N, vec3 V, float power, float width) {
  float ndv = clamp(abs(dot(normalize(N), normalize(V))), 0.0, 1.0);
  float rim = pow(max(0.0, 1.0 - ndv), max(0.25, power));
  float w = clamp(width, 0.02, 0.98);
  return smoothstep(1.0 - w, 1.0, rim + (1.0 - ndv) * 0.35);
}
`;

export const PERIODIC_SHADOW_ATLAS_GLSL = /* glsl */ `
// Periodic tile wrapping inside a packed shadow/sprite atlas cell (half-texel safe).
vec2 vkWrapAtlasUv(vec2 uv, vec2 cellOrigin, vec2 cellSize) {
  vec2 safeSize = max(cellSize, vec2(1e-5));
  return cellOrigin + fract(uv) * safeSize;
}
`;

export const CRAFT_SHADER_SNIPPETS = Object.freeze({
  'thin-film-iridescence': Object.freeze({
    id: 'thin-film-iridescence',
    title: 'Thin-Film Iridescence (6-λ Snell)',
    glsl: THIN_FILM_IRIDESCENCE_GLSL,
    description: 'Physical 6-wavelength soap/oil/anodized interference at 410–670 nm.',
    uniforms: Object.freeze(['cosTheta', 'thicknessNm', 'iorFilm']),
  }),
  'chromatic-caustics': Object.freeze({
    id: 'chromatic-caustics',
    title: 'Chromatic Voronoi Caustics',
    glsl: CHROMATIC_CAUSTICS_GLSL,
    description: 'Animated F2−F1 Voronoi ridge caustics with RGB wavelength dispersion.',
    uniforms: Object.freeze(['uv', 'time', 'scale', 'dispersion']),
  }),
  'drop-fisheye-refraction': Object.freeze({
    id: 'drop-fisheye-refraction',
    title: 'Droplet Fisheye Refraction',
    glsl: DROP_FISHEYE_REFRACTION_GLSL,
    description: 'Spherical water/glass droplet refraction offset, Schlick Fresnel, and mask.',
    uniforms: Object.freeze(['localUv', 'ior', 'radius']),
  }),
  'halftone-dither': Object.freeze({
    id: 'halftone-dither',
    title: '45° Halftone & Bayer 4×4 Dither',
    glsl: HALFTONE_DITHER_GLSL,
    description: 'Print-grade rotated halftone dots paired with ordered 4×4 Bayer dithering.',
    uniforms: Object.freeze(['px', 'lum', 'cellPx']),
  }),
  'ink-wash-paper': Object.freeze({
    id: 'ink-wash-paper',
    title: 'Ink Wash & Cold-Press Paper Grain',
    glsl: INK_WASH_PAPER_GLSL,
    description: 'Directional paper tooth grain and sumi edge pigment pooling.',
    uniforms: Object.freeze(['uv', 'time', 'amount', 'edge', 'tooth']),
  }),
  'bilinear-blur5': Object.freeze({
    id: 'bilinear-blur5',
    title: '5-Tap Bilinear Gaussian Blur',
    glsl: BILINEAR_BLUR5_GLSL,
    description: 'Separable 5-tap hardware-bilinear blur approximating a 9-tap Gaussian.',
    uniforms: Object.freeze(['tex', 'uv', 'dirTexel']),
  }),
  'pseudo-hdr-bloom': Object.freeze({
    id: 'pseudo-hdr-bloom',
    title: 'Pseudo-HDR Bloom Codec (UNORM8)',
    glsl: PSEUDO_HDR_BLOOM_GLSL,
    description: 'Sqrt-compressed [0..16] HDR encoding for universal 8-bit FBO bloom chains.',
    uniforms: Object.freeze(['lin', 'enc']),
  }),
  'silhouette-rim': Object.freeze({
    id: 'silhouette-rim',
    title: 'Silhouette Backlight Rim',
    glsl: SILHOUETTE_RIM_GLSL,
    description: 'View-grazing backlight rim highlight tuned for layered silhouettes.',
    uniforms: Object.freeze(['N', 'V', 'power', 'width']),
  }),
  'periodic-shadow-atlas': Object.freeze({
    id: 'periodic-shadow-atlas',
    title: 'Periodic Shadow Atlas Wrap',
    glsl: PERIODIC_SHADOW_ATLAS_GLSL,
    description: 'Wraps local tile coordinates cleanly inside packed atlas sub-rectangles.',
    uniforms: Object.freeze(['uv', 'cellOrigin', 'cellSize']),
  }),
});

/**
 * Pure-JS 6-wavelength Snell thin-film interference evaluator mirroring vkThinFilmRGB().
 * Returns [r, g, b] in [0, 1].
 */
export function evalThinFilmRGB(cosTheta, thicknessNm = 420, iorFilm = 1.38) {
  const c0 = clamp(Math.abs(Number.isFinite(cosTheta) ? cosTheta : 1), 0, 1);
  const n1 = 1.0;
  const n2 = Math.max(1.01, Number.isFinite(iorFilm) ? iorFilm : 1.38);
  const thick = Math.max(0, Number.isFinite(thicknessNm) ? thicknessNm : 420);
  const sinT2 = Math.max(0, ((n1 * n1) / (n2 * n2)) * (1 - c0 * c0));
  const cosT = Math.sqrt(Math.max(0, 1 - sinT2));
  const opd = 2 * n2 * thick * cosT;
  const r0 = (n1 - n2) / (n1 + n2);
  const refl = clamp(r0 * r0 + (1 - r0 * r0) * Math.pow(1 - c0, 5), 0.08, 0.96);

  let r = 0;
  let g = 0;
  let b = 0;
  const twoPi = Math.PI * 2;
  for (let i = 0; i < 6; i++) {
    const phase = (twoPi * opd) / WAVELENGTHS_NM[i] + Math.PI;
    const I = clamp(0.5 + 0.5 * Math.cos(phase), 0, 1);
    const spec = 0.25 + 0.75 * I;
    r += SPECTRAL_R[i] * spec;
    g += SPECTRAL_G[i] * spec;
    b += SPECTRAL_B[i] * spec;
  }
  const scale = 0.55 + 0.75 * refl;
  return [clamp(r * scale, 0, 1), clamp(g * scale, 0, 1), clamp(b * scale, 0, 1)];
}

/**
 * Pure-JS 4x4 ordered Bayer threshold mirroring vkBayer4(). Returns value in [0, 1).
 */
export function evalBayer4(x, y) {
  const xi = ((Math.floor(Number.isFinite(x) ? x : 0) % 4) + 4) % 4;
  const yi = ((Math.floor(Number.isFinite(y) ? y : 0) % 4) + 4) % 4;
  return BAYER4_MATRIX[yi * 4 + xi] * 0.0625;
}
