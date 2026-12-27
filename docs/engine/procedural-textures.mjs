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
]);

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
