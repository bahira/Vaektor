// Native VÆKTOR Procedural PBR Texture Generator (zero dependencies, zero DOM/Canvas!).
// Generates deterministic RGBA8 Uint8Array { width, height, albedo, normal, orm } sets
// where ORM packs R=AO, G=Roughness, B=Metallic, A=255. Works identically in Node & WebGL2.

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix, iy, seed) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth(t) { return t * t * (3 - 2 * t); }
function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
function u8(x) { return Math.round(clamp01(x) * 255); }

// Tileable value noise with integer period (seamless wrap across texture edges!)
function tileNoise(u, v, period, seed) {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = smooth(x - x0);
  const fy = smooth(y - y0);
  const ix0 = ((x0 % period) + period) % period;
  const iy0 = ((y0 % period) + period) % period;
  const ix1 = (ix0 + 1) % period;
  const iy1 = (iy0 + 1) % period;
  const n00 = hash2(ix0, iy0, seed);
  const n10 = hash2(ix1, iy0, seed);
  const n01 = hash2(ix0, iy1, seed);
  const n11 = hash2(ix1, iy1, seed);
  const nx0 = n00 + (n10 - n00) * fx;
  const nx1 = n01 + (n11 - n01) * fx;
  return nx0 + (nx1 - nx0) * fy;
}

function tileFbm(u, v, basePeriod, octaves, seed) {
  let sum = 0, amp = 0.5, norm = 0, p = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += amp * tileNoise(u, v, p, seed + o * 97);
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / (norm || 1);
}

// Compute seamless Sobel tangent-space normal map from scalar heightfield [0,1]
function heightToNormalRGBA(height, size, strength = 2.5) {
  const out = new Uint8Array(size * size * 4);
  const sample = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1), t = sample(x, y - 1), tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y), r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1), b = sample(x, y + 1), br = sample(x + 1, y + 1);
      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const inv = 1 / Math.hypot(dx, dy, dz);
      const o = (y * size + x) * 4;
      out[o] = u8(-dx * inv * 0.5 + 0.5);
      out[o + 1] = u8(-dy * inv * 0.5 + 0.5);
      out[o + 2] = u8(dz * inv * 0.5 + 0.5);
      out[o + 3] = 255;
    }
  }
  return out;
}

export const PBR_TEXTURE_KINDS = Object.freeze([
  'brushed-titanium',
  'carbon-weave',
  'wet-asphalt',
  'concrete-panel',
  'woven-cloth',
  'checker-grid',
  'pebbles-dome',
  'zellige-glaze',
  'riso-halftone',
  'chamfer-clay',
  'terrazzo-marble',
  'anisotropic-weave',
]);

// Periodic toroidal Voronoi cell query (100% seamless wrap across [0,1]^2)
function tileVoronoi(u, v, gridN, seed, jitter = 0.78) {
  const x = u * gridN;
  const y = v * gridN;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  let d1 = 1e9, d2 = 1e9;
  let id = 0, ox = 0, oy = 0, cellX = 0, cellY = 0;
  for (let dy = -1; dy <= 1; dy++) {
    const cy = (((iy + dy) % gridN) + gridN) % gridN;
    for (let dx = -1; dx <= 1; dx++) {
      const cx = (((ix + dx) % gridN) + gridN) % gridN;
      const px = dx + 0.5 + (hash2(cx, cy, seed) - 0.5) * jitter;
      const py = dy + 0.5 + (hash2(cx, cy, seed + 17) - 0.5) * jitter;
      const vx = fx - px;
      const vy = fy - py;
      const d = Math.hypot(vx, vy);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        id = hash2(cx, cy, seed + 53);
        ox = vx;
        oy = vy;
        cellX = cx;
        cellY = cy;
      } else if (d < d2) {
        d2 = d;
      }
    }
  }
  return { d1, d2, edge: d2 - d1, id, ox, oy, cellX, cellY };
}

export function generatePBRTextureSet(kind = 'brushed-titanium', size = 256, seed = 42) {
  const S = Math.max(8, Math.min(1024, Math.floor(size)));
  const count = S * S;
  const albedo = new Uint8Array(count * 4);
  const orm = new Uint8Array(count * 4);
  const height = new Float32Array(count);
  const rng = mulberry32(seed);
  let normalStrength = 2.6;

  // Precompute smoothed row-streak table for satin brushed metal (no harsh zebra banding!)
  const rawStreak = new Float32Array(S);
  for (let i = 0; i < S; i++) rawStreak[i] = rng();
  const rowStreak = new Float32Array(S);
  for (let i = 0; i < S; i++) {
    rowStreak[i] = 0.25 * rawStreak[(i - 1 + S) % S] + 0.5 * rawStreak[i] + 0.25 * rawStreak[(i + 1) % S];
  }

  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const idx = y * S + x;
      const o = idx * 4;
      let r = 0.5, g = 0.5, b = 0.5;
      let ao = 1.0, rough = 0.5, metal = 0.0, h = 0.5;

      if (kind === 'brushed-titanium') {
        const streak = 0.55 * rowStreak[y] + 0.45 * tileNoise(u, v, 8, seed + 11);
        const fine = tileNoise(u, v, 24, seed + 29);
        const panel = (x % (S >> 1) < 2 || y % (S >> 1) < 2) ? 0.0 : 1.0;
        const seamAO = panel < 0.5 ? 0.52 : 1.0;
        h = (0.50 + (streak - 0.5) * 0.14 + (fine - 0.5) * 0.05) * (panel < 0.5 ? 0.62 : 1.0);
        const lum = (0.64 + (streak - 0.5) * 0.09 + (fine - 0.5) * 0.04) * (0.68 + 0.32 * seamAO);
        r = lum * 0.96; g = lum * 0.98; b = lum * 1.03;
        ao = seamAO;
        rough = clamp01(0.22 + (1 - streak) * 0.16 + (1 - seamAO) * 0.30);
        metal = panel < 0.5 ? 0.42 : 0.92;
        normalStrength = 0.55;
      } else if (kind === 'carbon-weave') {
        const cells = 16;
        const cu = (u * cells) % 1;
        const cv = (v * cells) % 1;
        const gx = Math.floor(u * cells);
        const gy = Math.floor(v * cells);
        const over = ((gx + gy) & 1) === 0;
        const dome = over ? Math.sin(cu * Math.PI) : Math.sin(cv * Math.PI);
        const strand = over ? Math.sin(cv * Math.PI * 2) * 0.04 : Math.sin(cu * Math.PI * 2) * 0.04;
        h = clamp01(0.42 + dome * 0.24 + strand);
        const base = 0.055 + dome * 0.075 + (over ? 0.022 : 0.0);
        r = base * 0.95; g = base * 0.98; b = base * 1.08;
        ao = 0.72 + dome * 0.28;
        rough = clamp01(0.20 + (1 - dome) * 0.26);
        metal = 0.48 + dome * 0.24;
        normalStrength = 0.65;
      } else if (kind === 'wet-asphalt') {
        const grain = tileFbm(u, v, 8, 3, seed + 5);
        const pud = smooth(clamp01((tileFbm(u, v, 3, 2, seed + 77) - 0.46) * 2.8));
        const grit = tileNoise(u, v, 32, seed + 131);
        // Subtle architectural basalt slab seams; puddles are flat in height & glossy via roughness!
        const tx = Math.abs(((u * 4) % 1) - 0.5);
        const ty = Math.abs(((v * 4) % 1) - 0.5);
        const seam = (tx > 0.490 || ty > 0.490) ? 0.0 : 1.0;
        h = (0.50 + (grain - 0.5) * 0.14 + (grit - 0.5) * 0.05) * (1 - pud * 0.75) + 0.50 * (pud * 0.75);
        h = seam < 0.5 ? h - 0.18 : h;
        const dark = (0.045 + grain * 0.045 + grit * 0.015) * (1 - pud * 0.36) * (0.55 + 0.45 * seam);
        r = dark * 0.96; g = dark * 1.0; b = dark * 1.12;
        ao = (0.82 + grain * 0.18) * (0.62 + 0.38 * seam);
        rough = clamp01((0.60 - pud * 0.52) * (0.88 + grit * 0.12) + (1 - seam) * 0.25);
        metal = 0.12 + pud * 0.28;
        normalStrength = 0.55;
      } else if (kind === 'concrete-panel') {
        const fbm = tileFbm(u, v, 6, 4, seed + 33);
        const pore = tileNoise(u, v, 32, seed + 51);
        const su = (u * 2) % 1;
        const sv = (v * 4) % 1;
        const groove = (su < 0.020 || su > 0.980 || sv < 0.024 || sv > 0.976) ? 0.0 : 1.0;
        const bx = Math.min(su, 1 - su), by = Math.min(sv, 1 - sv);
        const bolt = (bx > 0.06 && bx < 0.095 && by > 0.10 && by < 0.145) ? 0.35 : 1.0;
        h = clamp01((0.48 + (fbm - 0.5) * 0.18 + (pore - 0.5) * 0.06) * (0.58 + 0.42 * groove) * (0.72 + 0.28 * bolt));
        const lum = (0.14 + fbm * 0.12 + pore * 0.03) * (0.56 + 0.44 * groove) * (0.65 + 0.35 * bolt);
        r = lum * 0.97; g = lum * 0.98; b = lum * 1.04;
        ao = groove < 0.5 ? 0.48 : (bolt < 0.5 ? 0.58 : (0.80 + fbm * 0.20));
        rough = clamp01(0.68 + (1 - fbm) * 0.20);
        metal = 0.08;
        normalStrength = 0.95;
      } else if (kind === 'woven-cloth') {
        const threads = 64;
        const tu = Math.sin(u * Math.PI * 2 * threads);
        const tv = Math.sin(v * Math.PI * 2 * threads);
        const macro = tileFbm(u, v, 4, 3, seed + 21);
        const wave = 0.5 + 0.25 * tu + 0.25 * tv;
        const trimBand = (v < 0.070 || v > 0.930 || u < 0.045 || u > 0.955) ? 1.0 : 0.0;
        const stripe = ((v > 0.086 && v < 0.104) || (v > 0.896 && v < 0.914)) ? 1.0 : 0.0;
        h = clamp01(0.46 + (wave - 0.5) * 0.10 + (macro - 0.5) * 0.12 + trimBand * 0.08);
        if (trimBand > 0.5 || stripe > 0.5) {
          // Royal woven gold embroidery trim
          r = 0.84 * (0.90 + 0.10 * wave);
          g = 0.62 * (0.90 + 0.10 * wave);
          b = 0.20 * (0.90 + 0.10 * wave);
          rough = 0.30;
          metal = 0.82;
        } else {
          // Deep crimson samurai/royal silk banner
          r = (0.50 + macro * 0.16) * (0.92 + 0.08 * wave);
          g = (0.032 + macro * 0.022) * (0.92 + 0.08 * wave);
          b = (0.075 + macro * 0.032) * (0.92 + 0.08 * wave);
          rough = 0.68 + (1 - wave) * 0.12;
          metal = 0.06;
        }
        ao = 0.86 + wave * 0.14;
        normalStrength = 0.42;
      } else if (kind === 'pebbles-dome') {
        // 3-scale seamless river pebbles with dome heightfield, mortar AO & damp sheen
        const c1 = tileVoronoi(u, v, 6, seed + 101, 0.72);
        const c2 = tileVoronoi(u, v, 10, seed + 211, 0.76);
        const c3 = tileVoronoi(u, v, 16, seed + 307, 0.80);
        const grain = tileFbm(u, v, 12, 3, seed + 409);
        const dome1 = smooth(clamp01((c1.edge - 0.035) * 4.2)) * Math.sqrt(clamp01(1 - c1.d1 * c1.d1 * 2.1));
        const dome2 = smooth(clamp01((c2.edge - 0.05) * 4.6)) * Math.sqrt(clamp01(1 - c2.d1 * c2.d1 * 2.4)) * 0.68;
        const dome3 = smooth(clamp01((c3.edge - 0.06) * 5.0)) * Math.sqrt(clamp01(1 - c3.d1 * c3.d1 * 2.6)) * 0.42;
        let pH = dome1, pId = c1.id;
        if (dome2 > pH) { pH = dome2; pId = c2.id * 0.73 + 0.19; }
        if (dome3 > pH) { pH = dome3; pId = c3.id * 0.59 + 0.37; }
        const inStone = pH > 0.04;
        h = clamp01(0.12 + pH * 0.82 + (grain - 0.5) * 0.06);
        if (inStone) {
          const tint = pId;
          const warm = 0.24 + tint * 0.34;
          const moss = hash2(c1.cellX, c1.cellY, seed + 503) > 0.82 && pH < 0.32 ? 0.35 : 0.0;
          r = clamp01((warm * 0.96 + (grain - 0.5) * 0.08) * (1 - moss) + 0.18 * moss);
          g = clamp01((warm * (0.88 + 0.10 * Math.sin(tint * 12.0)) + (grain - 0.5) * 0.07) * (1 - moss) + 0.30 * moss);
          b = clamp01((warm * (0.78 + 0.18 * Math.cos(tint * 9.0)) + (grain - 0.5) * 0.06) * (1 - moss) + 0.16 * moss);
          ao = 0.42 + 0.58 * smooth(clamp01(pH * 1.4));
          rough = clamp01(0.24 + (1 - pH) * 0.34 + grain * 0.14);
          metal = 0.04;
        } else {
          const sand = 0.12 + grain * 0.08;
          r = sand * 0.92; g = sand * 0.86; b = sand * 0.76;
          ao = 0.28 + grain * 0.12;
          rough = 0.90;
          metal = 0.0;
        }
        normalStrength = 2.1;
      } else if (kind === 'zellige-glaze') {
        // Moroccan geometric 8-point star + cross glazed ceramic mosaic with crazing crackle
        const cells = 4;
        const gx = Math.floor(u * cells);
        const gy = Math.floor(v * cells);
        const su = (u * cells) % 1 - 0.5;
        const sv = (v * cells) % 1 - 0.5;
        const ax = Math.abs(su), ay = Math.abs(sv);
        const rx = (ax + ay) * 0.70710678;
        const starDist = Math.max(Math.max(ax, ay), rx);
        const starR = 0.31;
        const isStar = starDist < starR;
        const edgeDist = isStar ? (starR - starDist) : Math.min(starDist - starR, Math.min(0.5 - ax, 0.5 - ay));
        const grout = edgeDist < 0.022;
        const bevel = smooth(clamp01((edgeDist - 0.022) / 0.045));
        const c1 = tileFbm(u, v, 16, 2, seed + 613);
        const c2 = tileFbm(u, v, 24, 2, seed + 719);
        const crack = Math.pow(clamp01(1 - Math.abs(c1 * 2 - 1) * 5.2), 2.0) * 0.25;
        const tileHash = hash2(gx + (isStar ? 13 : 0), gy + (isStar ? 29 : 0), seed + 827);
        const micro = (c2 - 0.5) * 0.08;
        if (grout) {
          h = 0.20 + micro * 0.2;
          r = 0.72 + micro; g = 0.68 + micro; b = 0.60 + micro;
          ao = 0.44;
          rough = 0.88;
          metal = 0.0;
        } else {
          h = clamp01(0.45 + bevel * 0.44 + (c2 - 0.5) * 0.04 - crack * 0.12);
          if (isStar) {
            if (tileHash < 0.35) { r = 0.06; g = 0.22; b = 0.56; }      // Fez cobalt
            else if (tileHash < 0.70) { r = 0.05; g = 0.38; b = 0.31; } // Emerald glaze
            else { r = 0.78; g = 0.56; b = 0.18; }                      // Saffron ochre
          } else {
            r = 0.86; g = 0.84; b = 0.78;                               // Bone ivory cross
          }
          const pool = 0.76 + 0.24 * bevel;
          r = clamp01(r * pool + micro - crack * 0.18);
          g = clamp01(g * pool + micro - crack * 0.16);
          b = clamp01(b * pool + micro - crack * 0.12);
          ao = 0.62 + 0.38 * bevel;
          rough = clamp01(0.14 + (1 - bevel) * 0.16 + crack * 0.45 + c2 * 0.08);
          metal = isStar ? 0.08 : 0.03;
        }
        normalStrength = 1.6;
      } else if (kind === 'riso-halftone') {
        // Seamless integer-sheared 45-deg dual-ink risograph halftone on warm uncoated paper
        const freq = 24;
        const rotU = (u + v) * freq;
        const rotV = (u - v) * freq;
        const fu = rotU - Math.floor(rotU) - 0.5;
        const fv = rotV - Math.floor(rotV) - 0.5;
        const distA = Math.hypot(fu, fv);
        const ru2 = (u + v) * freq + 0.37;
        const rv2 = (u - v) * freq + 0.19;
        const distB = Math.hypot(ru2 - Math.floor(ru2) - 0.5, rv2 - Math.floor(rv2) - 0.5);
        const paper = tileFbm(u, v, 10, 3, seed + 907);
        const fiber = tileNoise(u, v, 48, seed + 997);
        const wear = tileFbm(u, v, 8, 2, seed + 1019);
        const toneA = clamp01(0.16 + 0.34 * (0.5 + 0.5 * Math.sin(u * Math.PI * 2)) * (0.65 + 0.35 * Math.cos(v * Math.PI * 2)));
        const toneB = clamp01(0.14 + 0.32 * (0.5 + 0.5 * Math.cos((u - v) * Math.PI * 2)));
        const dotA = smooth(clamp01((toneA - distA) * 9.0)) * (0.72 + 0.28 * wear);
        const dotB = smooth(clamp01((toneB - distB) * 9.0)) * (0.70 + 0.30 * (1 - wear * 0.6));
        // Overprint subtractive mix on warm cream cotton stock
        const baseR = 0.94 + (paper - 0.5) * 0.05 + (fiber - 0.5) * 0.03;
        const baseG = 0.91 + (paper - 0.5) * 0.05 + (fiber - 0.5) * 0.03;
        const baseB = 0.84 + (paper - 0.5) * 0.04 + (fiber - 0.5) * 0.025;
        // Vermilion ink + Prussian teal multiply blend
        r = baseR * (1 - dotA * 0.12) * (1 - dotB * 0.78);
        g = baseG * (1 - dotA * 0.70) * (1 - dotB * 0.42);
        b = baseB * (1 - dotA * 0.66) * (1 - dotB * 0.16);
        h = clamp01(0.50 + (paper - 0.5) * 0.18 + (fiber - 0.5) * 0.10 - (dotA + dotB) * 0.025);
        ao = 0.92 + paper * 0.08;
        rough = clamp01(0.80 + (1 - paper) * 0.12 - (dotA + dotB) * 0.04);
        metal = 0.0;
        normalStrength = 0.48;
      } else if (kind === 'chamfer-clay') {
        // Hand-pressed terracotta clay tiles with chamfered bevels & thumbprint ridge whorls
        const cols = 4, rows = 4;
        const rowIdx = Math.floor(v * rows);
        const suRaw = u * cols + (rowIdx & 1) * 0.5;
        const gx = ((Math.floor(suRaw) % cols) + cols) % cols;
        const su = suRaw - Math.floor(suRaw);
        const sv = (v * rows) - rowIdx;
        const dx = Math.min(su, 1 - su);
        const dy = Math.min(sv, 1 - sv);
        const edge = Math.min(dx, dy);
        const cornerChamfer = (dx + dy) * 0.68;
        const sdf = Math.min(edge, cornerChamfer);
        const seam = sdf < 0.028;
        const bevel = smooth(clamp01((sdf - 0.028) / 0.11));
        const tx = su - 0.5 + (hash2(gx, rowIdx, seed + 1103) - 0.5) * 0.18;
        const ty = sv - 0.5 + (hash2(gx, rowIdx, seed + 1151) - 0.5) * 0.18;
        const ang = hash2(gx, rowIdx, seed + 1193) * Math.PI * 2;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const ex = (tx * ca - ty * sa) * 1.45;
        const ey = (tx * sa + ty * ca) * 2.1;
        const er = Math.hypot(ex, ey);
        const thumbDip = Math.exp(-er * er * 8.5) * 0.16;
        const whorl = Math.sin(er * 44.0) * Math.exp(-er * er * 9.5) * 0.025;
        const grit = tileFbm(u, v, 10, 3, seed + 1229);
        const speck = tileNoise(u, v, 32, seed + 1283);
        const tileVar = (hash2(gx, rowIdx, seed + 1319) - 0.5) * 0.10;
        if (seam) {
          h = 0.18 + grit * 0.06;
          r = 0.24 + grit * 0.06; g = 0.17 + grit * 0.05; b = 0.13 + grit * 0.04;
          ao = 0.42;
          rough = 0.92;
          metal = 0.0;
        } else {
          h = clamp01(0.36 + bevel * 0.50 - thumbDip + whorl + (grit - 0.5) * 0.08 + (speck - 0.5) * 0.03);
          const soot = 0.84 + 0.16 * bevel - thumbDip * 0.35;
          r = clamp01((0.68 + tileVar + (grit - 0.5) * 0.09) * soot);
          g = clamp01((0.36 + tileVar * 0.6 + (grit - 0.5) * 0.06) * soot);
          b = clamp01((0.23 + tileVar * 0.4 + (grit - 0.5) * 0.05) * soot);
          ao = clamp01(0.56 + 0.44 * bevel - thumbDip * 0.8);
          rough = clamp01(0.72 + (1 - bevel) * 0.14 + (1 - grit) * 0.10);
          metal = 0.0;
        }
        normalStrength = 1.5;
      } else if (kind === 'terrazzo-marble') {
        // Toroidal honed cement matrix with multi-scale angular veined marble chips & brass flecks
        const binderNoise = tileFbm(u, v, 12, 3, seed + 1409);
        const ch1 = tileVoronoi(u, v, 8, seed + 1481, 0.82);
        const ch2 = tileVoronoi(u, v, 14, seed + 1553, 0.84);
        const hit1 = ch1.id > 0.36 && ch1.d1 < 0.34 && ch1.edge > 0.09;
        const hit2 = !hit1 && ch2.id > 0.50 && ch2.d1 < 0.30 && ch2.edge > 0.11;
        const chip = hit1 ? ch1 : (hit2 ? ch2 : null);
        if (chip) {
          const cid = chip.id;
          const veinAng = hash2(chip.cellX, chip.cellY, seed + 1607) * Math.PI;
          const proj = chip.ox * Math.cos(veinAng) + chip.oy * Math.sin(veinAng);
          const vein = Math.pow(0.5 + 0.5 * Math.sin(proj * 18.0 + cid * 19.0 + binderNoise * 2.2), 3.0);
          if (cid > 0.92) {
            // Honed brass mineral fleck
            r = 0.82; g = 0.64; b = 0.28;
            rough = 0.18; metal = 0.88; h = 0.56;
          } else if (cid > 0.72) {
            // Terracotta rust marble
            r = 0.64 + vein * 0.14; g = 0.28 + vein * 0.16; b = 0.20 + vein * 0.12;
            rough = 0.24 + (1 - vein) * 0.08; metal = 0.02; h = 0.55;
          } else if (cid > 0.54) {
            // Sage serpentine marble
            r = 0.26 + vein * 0.18; g = 0.38 + vein * 0.20; b = 0.32 + vein * 0.15;
            rough = 0.22 + (1 - vein) * 0.10; metal = 0.02; h = 0.54;
          } else {
            // Charcoal basalt veined chip
            r = 0.16 + vein * 0.26; g = 0.17 + vein * 0.26; b = 0.19 + vein * 0.28;
            rough = 0.20 + (1 - vein) * 0.10; metal = 0.04; h = 0.545;
          }
          const rim = smooth(clamp01((chip.edge - 0.09) * 14.0));
          h += (rim - 1.0) * 0.03 + (binderNoise - 0.5) * 0.015;
          ao = 0.88 + 0.12 * rim;
        } else {
          const speck = tileNoise(u, v, 48, seed + 1693) > 0.92 ? -0.10 : 0.0;
          const base = 0.83 + (binderNoise - 0.5) * 0.08 + speck;
          r = clamp01(base); g = clamp01(base * 0.975); b = clamp01(base * 0.925);
          h = 0.49 + (binderNoise - 0.5) * 0.04;
          ao = 0.93 + binderNoise * 0.07;
          rough = clamp01(0.42 + (1 - binderNoise) * 0.16);
          metal = 0.0;
        }
        normalStrength = 0.52;
      } else if (kind === 'anisotropic-weave') {
        // Fine diagonal satin twill weave with directional warp/weft anisotropy sheen (seamless integer periods)
        const threads = 32;
        const gx = Math.floor(u * threads);
        const gy = Math.floor(v * threads);
        const fu = (u * threads) % 1;
        const fv = (v * threads) % 1;
        const isWarp = ((gx + gy) & 3) === 0;
        const arch = isWarp ? Math.sin(fu * Math.PI) : Math.sin(fv * Math.PI);
        const px = isWarp ? 48 : 12;
        const py = isWarp ? 12 : 48;
        const fx0 = u * px, fy0 = v * py;
        const ix0 = Math.floor(fx0), iy0 = Math.floor(fy0);
        const wx = smooth(fx0 - ix0), wy = smooth(fy0 - iy0);
        const x0 = ((ix0 % px) + px) % px, x1 = (x0 + 1) % px;
        const y0 = ((iy0 % py) + py) % py, y1 = (y0 + 1) % py;
        const fs = seed + (isWarp ? 1777 : 1831);
        const n00 = hash2(x0, y0, fs), n10 = hash2(x1, y0, fs);
        const n01 = hash2(x0, y1, fs), n11 = hash2(x1, y1, fs);
        const fiber = (n00 + (n10 - n00) * wx) * (1 - wy) + (n01 + (n11 - n01) * wx) * wy;
        const sheen = isWarp
          ? 0.78 + 0.22 * Math.sin(fv * Math.PI * 2)
          : 0.78 + 0.22 * Math.sin(fu * Math.PI * 2);
        const macro = tileFbm(u, v, 4, 3, seed + 1901);
        h = clamp01(0.36 + arch * 0.46 + (fiber - 0.5) * 0.12 + (macro - 0.5) * 0.08);
        if (isWarp) {
          // Warm champagne-gold silk float thread
          const lum = (0.72 + 0.22 * arch + (fiber - 0.5) * 0.12) * sheen;
          r = lum * 0.98; g = lum * 0.80; b = lum * 0.46;
          rough = clamp01(0.22 + (1 - arch) * 0.20 + (1 - fiber) * 0.08);
          metal = 0.58 + arch * 0.18;
        } else {
          // Deep midnight-indigo weft thread
          const lum = (0.14 + 0.14 * arch + (macro - 0.5) * 0.05) * sheen;
          r = lum * 0.78; g = lum * 0.94; b = lum * 1.45;
          rough = clamp01(0.46 + (1 - arch) * 0.22);
          metal = 0.14 + arch * 0.10;
        }
        ao = 0.64 + 0.36 * arch;
        normalStrength = 0.88;
      } else {
        // 'checker-grid' — calibrated spatial reference floor
        const cx = Math.floor(u * 8);
        const cy = Math.floor(v * 8);
        const light = ((cx + cy) & 1) === 0;
        const border = Math.abs(((u * 8) % 1) - 0.5) > 0.47 || Math.abs(((v * 8) % 1) - 0.5) > 0.47;
        h = border ? 0.35 : 0.65;
        const base = light ? 0.48 : 0.14;
        r = border ? 0.04 : base;
        g = border ? 0.45 : base * 1.02;
        b = border ? 0.36 : base * 1.08;
        ao = border ? 0.58 : 0.96;
        rough = light ? 0.38 : 0.56;
        metal = border ? 0.65 : 0.12;
        normalStrength = 0.85;
      }

      height[idx] = h;
      albedo[o] = u8(r); albedo[o + 1] = u8(g); albedo[o + 2] = u8(b); albedo[o + 3] = 255;
      orm[o] = u8(ao); orm[o + 1] = u8(rough); orm[o + 2] = u8(metal); orm[o + 3] = 255;
    }
  }

  const normal = heightToNormalRGBA(height, S, normalStrength);
  return { width: S, height: S, albedo, normal, orm };
}

function boxBlurPassRGBA(src, w, h, radius) {
  const r = Math.max(1, radius | 0);
  const win = 2 * r + 1;
  const inv = 1 / win;
  const tmp = new Uint8Array(w * h * 4);
  const dst = new Uint8Array(w * h * 4);

  // Horizontal running-sum pass (clamp-to-edge)
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    let sr = 0, sg = 0, sb = 0, sa = 0;
    for (let k = -r; k <= r; k++) {
      const cx = k < 0 ? 0 : (k >= w ? w - 1 : k);
      const o = row + cx * 4;
      sr += src[o]; sg += src[o + 1]; sb += src[o + 2]; sa += src[o + 3];
    }
    for (let x = 0; x < w; x++) {
      const o = row + x * 4;
      tmp[o] = Math.round(sr * inv);
      tmp[o + 1] = Math.round(sg * inv);
      tmp[o + 2] = Math.round(sb * inv);
      tmp[o + 3] = Math.round(sa * inv);
      const xAdd = x + r + 1 >= w ? w - 1 : x + r + 1;
      const xSub = x - r < 0 ? 0 : x - r;
      const oa = row + xAdd * 4;
      const os = row + xSub * 4;
      sr += src[oa] - src[os];
      sg += src[oa + 1] - src[os + 1];
      sb += src[oa + 2] - src[os + 2];
      sa += src[oa + 3] - src[os + 3];
    }
  }

  // Vertical running-sum pass (clamp-to-edge)
  const stride = w * 4;
  for (let x = 0; x < w; x++) {
    const col = x * 4;
    let sr = 0, sg = 0, sb = 0, sa = 0;
    for (let k = -r; k <= r; k++) {
      const cy = k < 0 ? 0 : (k >= h ? h - 1 : k);
      const o = cy * stride + col;
      sr += tmp[o]; sg += tmp[o + 1]; sb += tmp[o + 2]; sa += tmp[o + 3];
    }
    for (let y = 0; y < h; y++) {
      const o = y * stride + col;
      dst[o] = Math.round(sr * inv);
      dst[o + 1] = Math.round(sg * inv);
      dst[o + 2] = Math.round(sb * inv);
      dst[o + 3] = Math.round(sa * inv);
      const yAdd = y + r + 1 >= h ? h - 1 : y + r + 1;
      const ySub = y - r < 0 ? 0 : y - r;
      const oa = yAdd * stride + col;
      const os = ySub * stride + col;
      sr += tmp[oa] - tmp[os];
      sg += tmp[oa + 1] - tmp[os + 1];
      sb += tmp[oa + 2] - tmp[os + 2];
      sa += tmp[oa + 3] - tmp[os + 3];
    }
  }
  return dst;
}

function downsample2xRGBA(src, w, h) {
  const nw = Math.max(1, (w + 1) >> 1);
  const nh = Math.max(1, (h + 1) >> 1);
  const out = new Uint8Array(nw * nh * 4);
  for (let y = 0; y < nh; y++) {
    const y0 = Math.min(h - 1, y * 2);
    const y1 = Math.min(h - 1, y0 + 1);
    for (let x = 0; x < nw; x++) {
      const x0 = Math.min(w - 1, x * 2);
      const x1 = Math.min(w - 1, x0 + 1);
      const i00 = (y0 * w + x0) * 4;
      const i10 = (y0 * w + x1) * 4;
      const i01 = (y1 * w + x0) * 4;
      const i11 = (y1 * w + x1) * 4;
      const o = (y * nw + x) * 4;
      out[o] = (src[i00] + src[i10] + src[i01] + src[i11] + 2) >> 2;
      out[o + 1] = (src[i00 + 1] + src[i10 + 1] + src[i01 + 1] + src[i11 + 1] + 2) >> 2;
      out[o + 2] = (src[i00 + 2] + src[i10 + 2] + src[i01 + 2] + src[i11 + 2] + 2) >> 2;
      out[o + 3] = (src[i00 + 3] + src[i10 + 3] + src[i01 + 3] + src[i11 + 3] + 2) >> 2;
    }
  }
  return { data: out, width: nw, height: nh };
}

function upsampleBilinearRGBA(src, sw, sh, dw, dh) {
  const out = new Uint8Array(dw * dh * 4);
  const sxScale = sw / dw;
  const syScale = sh / dh;
  for (let y = 0; y < dh; y++) {
    const fy = (y + 0.5) * syScale - 0.5;
    const y0 = Math.max(0, Math.min(sh - 1, Math.floor(fy)));
    const y1 = Math.min(sh - 1, y0 + 1);
    const wy = clamp01(fy - y0);
    for (let x = 0; x < dw; x++) {
      const fx = (x + 0.5) * sxScale - 0.5;
      const x0 = Math.max(0, Math.min(sw - 1, Math.floor(fx)));
      const x1 = Math.min(sw - 1, x0 + 1);
      const wx = clamp01(fx - x0);
      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      const w00 = (1 - wx) * (1 - wy);
      const w10 = wx * (1 - wy);
      const w01 = (1 - wx) * wy;
      const w11 = wx * wy;
      const o = (y * dw + x) * 4;
      out[o] = Math.round(src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11);
      out[o + 1] = Math.round(src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11);
      out[o + 2] = Math.round(src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11);
      out[o + 3] = Math.round(src[i00 + 3] * w00 + src[i10 + 3] * w10 + src[i01 + 3] * w01 + src[i11 + 3] * w11);
    }
  }
  return out;
}

/**
 * Pure-JS box/mip-pyramid blur fallback for RGBA8 buffers.
 * Avoids Safari-hazardous Canvas2D `ctx.filter = 'blur(...)'`.
 */
export function generateMipBlurRGBA(srcRgba, width, height, radius = 2) {
  const w = width | 0;
  const h = height | 0;
  if (!srcRgba || w <= 0 || h <= 0 || srcRgba.length < w * h * 4) {
    throw new RangeError('generateMipBlurRGBA: invalid RGBA buffer or dimensions');
  }
  const len = w * h * 4;
  const r = Math.max(0, Math.floor(Number.isFinite(radius) ? radius : 0));
  const src = srcRgba instanceof Uint8Array
    ? (srcRgba.length === len ? srcRgba : srcRgba.subarray(0, len))
    : Uint8Array.from(srcRgba.slice ? srcRgba.slice(0, len) : Array.prototype.slice.call(srcRgba, 0, len));
  if (r === 0) return new Uint8Array(src);

  // Pyramid downsample for large radii (fast + Gaussian-like without filter API)
  const levels = [];
  let cur = { data: src, width: w, height: h };
  let effR = r;
  while (effR >= 4 && levels.length < 3 && Math.min(cur.width, cur.height) >= 8) {
    levels.push({ width: cur.width, height: cur.height });
    cur = downsample2xRGBA(cur.data, cur.width, cur.height);
    effR *= 0.5;
  }

  const passR = Math.max(1, Math.round(effR));
  let blurred = boxBlurPassRGBA(cur.data, cur.width, cur.height, passR);
  blurred = boxBlurPassRGBA(blurred, cur.width, cur.height, passR);

  let bw = cur.width, bh = cur.height;
  for (let i = levels.length - 1; i >= 0; i--) {
    const lv = levels[i];
    blurred = upsampleBilinearRGBA(blurred, bw, bh, lv.width, lv.height);
    bw = lv.width;
    bh = lv.height;
  }
  return blurred;
}
