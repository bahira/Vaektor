// Image normalization, area-box resampling, segmentation, heightfield & PBR map synthesis.
// Single Responsibility + Interface Segregation: zero dependency on mesh builders or exporters.

import { getHoloStackAccelerator } from './xl-holostack.mjs';

const MAX_DIM = 16384;
const MAX_PIXELS = 64_000_000;

export function clamp(v, lo, hi) {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : (v > hi ? hi : v);
}

export function clampByte(v) {
  if (!Number.isFinite(v)) return 0;
  return v <= 0 ? 0 : (v >= 255 ? 255 : Math.round(v));
}

export function toHex(r, g, b) {
  const h = (n) => clampByte(n).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

export function luma(r, g, b) {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

export function sat(r, g, b) {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  return mx > 0 ? (mx - mn) / mx : 0;
}

export function slugifyName(str) {
  return String(str || 'img-to-vaektor')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'img-to-vaektor';
}

function assertDims(w, h) {
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1) {
    throw new RangeError(`Invalid image dimensions: ${w}x${h}`);
  }
  if (w > MAX_DIM || h > MAX_DIM || w * h > MAX_PIXELS) {
    throw new RangeError(`Image dimensions exceed limit: ${w}x${h} (max ${MAX_DIM}px edge, ${MAX_PIXELS} pixels)`);
  }
}

function median(arr) {
  const s = arr.slice().sort((a, b) => a - b);
  return s[s.length >> 1] ?? 0;
}

export function imageSourceToRGBA(source, maxDim = 256) {
  if (!source) throw new TypeError('imageSourceToRGBA requires an image source');
  const limit = Number.isFinite(maxDim) && maxDim > 0 ? Math.max(1, Math.round(maxDim)) : 0;

  if (source.width !== undefined && source.height !== undefined && source.data !== undefined) {
    const w = source.width;
    const h = source.height;
    assertDims(w, h);
    let view;
    if (source.data instanceof Uint8ClampedArray) {
      view = source.data;
    } else if (ArrayBuffer.isView(source.data)) {
      view = new Uint8ClampedArray(source.data.buffer, source.data.byteOffset, source.data.byteLength);
    } else if (Array.isArray(source.data)) {
      view = Uint8ClampedArray.from(source.data);
    } else {
      throw new TypeError('source.data must be a TypedArray or Array');
    }
    const needed = w * h * 4;
    if (view.length < needed) {
      throw new RangeError(`RGBA buffer too short: got ${view.length}, need ${needed}`);
    }
    const longest = Math.max(w, h);
    if (limit > 0 && longest > limit) {
      const scale = limit / longest;
      // Avoid allocating a full-size copy before downsampling large images
      const srcSlice = view.length === needed ? view : view.subarray(0, needed);
      return resampleRGBA(
        { width: w, height: h, data: srcSlice },
        Math.max(1, Math.round(w * scale)),
        Math.max(1, Math.round(h * scale)),
      );
    }
    return {
      width: w,
      height: h,
      data: view.length === needed ? new Uint8ClampedArray(view) : new Uint8ClampedArray(view.subarray(0, needed)),
    };
  }

  if (typeof document !== 'undefined') {
    const srcW = source.naturalWidth || source.videoWidth || source.width;
    const srcH = source.naturalHeight || source.videoHeight || source.height;
    assertDims(srcW, srcH);
    const scale = limit > 0 ? Math.min(1, limit / Math.max(srcW, srcH)) : 1;
    const w = Math.max(1, Math.round(srcW * scale));
    const h = Math.max(1, Math.round(srcH * scale));
    const cvs = document.createElement('canvas');
    cvs.width = w;
    cvs.height = h;
    const ctx = cvs.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas 2D context unavailable for image normalization');
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(source, 0, 0, w, h);
    const id = ctx.getImageData(0, 0, w, h);
    return { width: w, height: h, data: new Uint8ClampedArray(id.data) };
  }
  throw new TypeError('Unsupported image source (expected { width, height, data } RGBA or browser image element)');
}

export function resampleRGBA(image, targetW, targetH) {
  assertDims(image.width, image.height);
  const sw = image.width;
  const sh = image.height;
  const src = image.data;
  const tw = Math.max(1, Math.round(Number.isFinite(targetW) ? targetW : sw));
  const th = Math.max(1, Math.round(Number.isFinite(targetH) ? targetH : sh));
  assertDims(tw, th);
  if (sw === tw && sh === th) {
    return { width: tw, height: th, data: new Uint8ClampedArray(src) };
  }
  const out = new Uint8ClampedArray(tw * th * 4);
  const scaleX = sw / tw;
  const scaleY = sh / th;

  // Precompute horizontal span LUT once (eliminates W*H Math.floor/Math.min calls)
  const xStart = new Int32Array(tw);
  const xEnd = new Int32Array(tw);
  const x0f = new Float32Array(tw);
  const x1f = new Float32Array(tw);
  for (let x = 0; x < tw; x++) {
    const x0 = x * scaleX;
    const x1 = Math.min(sw, (x + 1) * scaleX);
    x0f[x] = x0;
    x1f[x] = x1;
    xStart[x] = x0 | 0;
    const last = Math.floor(Math.max(x0, x1 - 1e-6));
    xEnd[x] = last >= sw ? sw - 1 : last;
  }

  // Fast 2x2 bilinear branch when upsampling or 1:1 per axis
  if (scaleX <= 1.0 && scaleY <= 1.0) {
    const bx0 = new Int32Array(tw);
    const bx1 = new Int32Array(tw);
    const bfx = new Float32Array(tw);
    for (let x = 0; x < tw; x++) {
      const gx = (x + 0.5) * scaleX - 0.5;
      const cx = gx < 0 ? 0 : (gx > sw - 1 ? sw - 1 : gx);
      const i0 = cx | 0;
      bx0[x] = i0;
      bx1[x] = i0 + 1 < sw ? i0 + 1 : i0;
      bfx[x] = cx - i0;
    }
    for (let y = 0; y < th; y++) {
      const gy = (y + 0.5) * scaleY - 0.5;
      const cy = gy < 0 ? 0 : (gy > sh - 1 ? sh - 1 : gy);
      const y0 = cy | 0;
      const y1 = y0 + 1 < sh ? y0 + 1 : y0;
      const fy = cy - y0;
      const ify = 1 - fy;
      const row0 = y0 * sw * 4;
      const row1 = y1 * sw * 4;
      const dRow = y * tw * 4;
      for (let x = 0; x < tw; x++) {
        const fx = bfx[x];
        const ifx = 1 - fx;
        const w00 = ifx * ify, w10 = fx * ify, w01 = ifx * fy, w11 = fx * fy;
        const i0 = bx0[x] * 4, i1 = bx1[x] * 4;
        const o00 = row0 + i0, o10 = row0 + i1, o01 = row1 + i0, o11 = row1 + i1;
        const a00 = src[o00 + 3] * w00, a10 = src[o10 + 3] * w10, a01 = src[o01 + 3] * w01, a11 = src[o11 + 3] * w11;
        const sa = a00 + a10 + a01 + a11;
        const di = dRow + x * 4;
        if (sa > 1e-4) {
          const invA = 1 / sa;
          out[di] = clampByte((src[o00] * a00 + src[o10] * a10 + src[o01] * a01 + src[o11] * a11) * invA);
          out[di + 1] = clampByte((src[o00 + 1] * a00 + src[o10 + 1] * a10 + src[o01 + 1] * a01 + src[o11 + 1] * a11) * invA);
          out[di + 2] = clampByte((src[o00 + 2] * a00 + src[o10 + 2] * a10 + src[o01 + 2] * a01 + src[o11 + 2] * a11) * invA);
          out[di + 3] = clampByte(sa);
        }
      }
    }
    return { width: tw, height: th, data: out };
  }

  for (let y = 0; y < th; y++) {
    const y0 = y * scaleY;
    const y1 = Math.min(sh, (y + 1) * scaleY);
    const iy0 = y0 | 0;
    const lastY = Math.floor(Math.max(y0, y1 - 1e-6));
    const iy1 = lastY >= sh ? sh - 1 : lastY;
    const dRow = y * tw * 4;
    for (let x = 0; x < tw; x++) {
      const ix0 = xStart[x];
      const ix1 = xEnd[x];
      const px0 = x0f[x];
      const px1 = x1f[x];
      let sr = 0, sg = 0, sb = 0, sa = 0, wt = 0;
      for (let sy = iy0; sy <= iy1; sy++) {
        const wy = (sy + 1 < y1 ? sy + 1 : y1) - (sy > y0 ? sy : y0);
        if (wy <= 0) continue;
        const sRow = sy * sw;
        for (let sx = ix0; sx <= ix1; sx++) {
          const wx = (sx + 1 < px1 ? sx + 1 : px1) - (sx > px0 ? sx : px0);
          if (wx <= 0) continue;
          const wgt = wx * wy;
          const si = (sRow + sx) * 4;
          const a = src[si + 3] * (1 / 255) * wgt;
          sr += src[si] * a;
          sg += src[si + 1] * a;
          sb += src[si + 2] * a;
          sa += a;
          wt += wgt;
        }
      }
      const di = dRow + x * 4;
      if (sa > 1e-6) {
        const invSa = 1 / sa;
        out[di] = clampByte(sr * invSa);
        out[di + 1] = clampByte(sg * invSa);
        out[di + 2] = clampByte(sb * invSa);
        out[di + 3] = clampByte((sa / (wt > 1e-6 ? wt : 1e-6)) * 255);
      }
    }
  }
  return { width: tw, height: th, data: out };
}

export function analyzeImage(image, opts = {}) {
  assertDims(image.width, image.height);
  const w = image.width;
  const h = image.height;
  const data = image.data;
  const n = w * h;
  const alphaThreshold = clamp(opts.alphaThreshold ?? 32, 0, 255);
  const bgThreshold = clamp(opts.bgThreshold ?? 34, 0, 442);
  const segBg = opts.segmentBackground ?? true;
  const invertDepth = Boolean(opts.invertDepth);
  const smoothPasses = clamp(Math.round(Number.isFinite(opts.smoothPasses) ? opts.smoothPasses : 1), 0, 6);

  let minAlpha = 255;
  for (let i = 0; i < n; i++) {
    const a = data[i * 4 + 3];
    if (a < minAlpha) minAlpha = a;
  }

  const hasAlpha = minAlpha < 248;
  const mask = new Uint8Array(n);
  let fgCount = 0;
  let bgColor = null;
  let isEmpty = false;

  if (hasAlpha) {
    for (let i = 0; i < n; i++) {
      if (data[i * 4 + 3] >= alphaThreshold) { mask[i] = 1; fgCount++; }
    }
    // Preserve real sparse alpha sprites; only flag empty when zero pixels pass alpha threshold
    if (fgCount === 0) {
      isEmpty = true;
    }
  } else if (segBg && w >= 4 && h >= 4) {
    const br = [], bg = [], bb = [];
    const stride = Math.max(1, Math.floor(Math.min(w, h) / 12));
    for (let x = 0; x < w; x += stride) {
      for (const y of [0, h - 1]) {
        const o = (y * w + x) * 4;
        br.push(data[o]); bg.push(data[o + 1]); bb.push(data[o + 2]);
      }
    }
    for (let y = stride; y < h - 1; y += stride) {
      for (const x of [0, w - 1]) {
        const o = (y * w + x) * 4;
        br.push(data[o]); bg.push(data[o + 1]); bb.push(data[o + 2]);
      }
    }
    const mr = median(br), mg = median(bg), mb = median(bb);
    let borderMad = 0;
    for (let k = 0; k < br.length; k++) borderMad += Math.hypot(br[k] - mr, bg[k] - mg, bb[k] - mb);
    borderMad /= Math.max(1, br.length);
    if (borderMad < 38) {
      bgColor = [mr, mg, mb];
      for (let i = 0; i < n; i++) {
        const o = i * 4;
        if (Math.hypot(data[o] - mr, data[o + 1] - mg, data[o + 2] - mb) >= bgThreshold) {
          mask[i] = 1; fgCount++;
        }
      }
    }
    // Only apply heuristic fallback when opaque auto-cutout removed nearly everything
    if (fgCount < Math.max(4, n * 0.04)) {
      mask.fill(1);
      fgCount = n;
      bgColor = null;
    }
  } else {
    mask.fill(1);
    fgCount = n;
  }

  // Build dominant palette strictly from foreground pixels (never polluted by removed BG)
  let lumSum = 0;
  let lumSq = 0;
  const hist = new Map();
  const lumArr = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const r = data[o], g = data[o + 1], b = data[o + 2];
    const lv = luma(r, g, b);
    lumArr[i] = lv;
    if (!mask[i]) continue;
    lumSum += lv;
    lumSq += lv * lv;
    const bucket = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const prev = hist.get(bucket);
    if (prev) { prev.count++; prev.r += r; prev.g += g; prev.b += b; }
    else hist.set(bucket, { count: 1, r, g, b });
  }

  const sortedBuckets = Array.from(hist.values()).sort((a, b) => b.count - a.count);
  const paletteRgb = [];
  for (const b of sortedBuckets) {
    const cr = b.r / b.count, cg = b.g / b.count, cb = b.b / b.count;
    if (!paletteRgb.some((p) => Math.hypot(p[0] - cr, p[1] - cg, p[2] - cb) < 34)) {
      paletteRgb.push([cr, cg, cb]);
    }
    if (paletteRgb.length >= 5) break;
  }
  const palette = paletteRgb.map(([r, g, b]) => toHex(r, g, b));
  if (palette.length === 0) palette.push('#808080');

  const heightMap = new Float32Array(n);
  if (!isEmpty && fgCount > 0) {
    // First compute content signal (luminance + saturation + edge) to gate radial prior
    const content = new Float32Array(n);
    let cMin = Infinity, cMax = -Infinity;
    for (let y = 0; y < h; y++) {
      const ym = y > 0 ? y - 1 : 0;
      const yp = y < h - 1 ? y + 1 : h - 1;
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!mask[i]) continue;
        const o = i * 4;
        const lv = lumArr[i];
        const sv = sat(data[o], data[o + 1], data[o + 2]);
        const xm = x > 0 ? x - 1 : 0;
        const xp = x < w - 1 ? x + 1 : w - 1;
        const edge = Math.min(1, Math.hypot(lumArr[y * w + xp] - lumArr[y * w + xm], lumArr[yp * w + x] - lumArr[ym * w + x]) * 1.4);
        const cv = lv * 0.58 + sv * 0.22 + edge * 0.06;
        content[i] = cv;
        if (cv < cMin) cMin = cv;
        if (cv > cMax) cMax = cv;
      }
    }

    const contentSpan = cMax > cMin ? (cMax - cMin) : 0;
    // Prevent solid flat-color or 1x1 images from turning into radial cones
    const radialW = contentSpan > 1e-3 ? 0.14 * clamp(contentSpan * 3, 0, 1) : 0;
    const cx = (w - 1) * 0.5;
    const cy = (h - 1) * 0.5;
    const invCx = cx > 0 ? 1 / cx : 0;
    const invCy = cy > 0 ? 1 / cy : 0;
    let hMin = Infinity, hMax = -Infinity;

    for (let y = 0; y < h; y++) {
      const ny = (y - cy) * invCy;
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!mask[i]) continue;
        const nx = (x - cx) * invCx;
        const radial = Math.max(0, 1 - Math.hypot(nx, ny) * 0.70710678);
        let hv = content[i] + radial * radialW;
        if (invertDepth) hv = 1 - hv;
        heightMap[i] = hv;
        if (hv < hMin) hMin = hv;
        if (hv > hMax) hMax = hv;
      }
    }

    const span = hMax - hMin;
    if (span > 1e-4) {
      for (let i = 0; i < n; i++) {
        if (mask[i]) heightMap[i] = clamp((heightMap[i] - hMin) / span, 0, 1);
      }
      if (smoothPasses > 0) {
        const tmp = new Float32Array(n);
        for (let p = 0; p < smoothPasses; p++) {
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              const i = y * w + x;
              if (!mask[i]) { tmp[i] = 0; continue; }
              let sum = heightMap[i] * 2, wt = 2;
              if (x > 0 && mask[i - 1]) { sum += heightMap[i - 1]; wt++; }
              if (x < w - 1 && mask[i + 1]) { sum += heightMap[i + 1]; wt++; }
              tmp[i] = sum / wt;
            }
          }
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              const i = y * w + x;
              if (!mask[i]) { heightMap[i] = 0; continue; }
              let sum = tmp[i] * 2, wt = 2;
              if (y > 0 && mask[i - w]) { sum += tmp[i - w]; wt++; }
              if (y < h - 1 && mask[i + w]) { sum += tmp[i + w]; wt++; }
              heightMap[i] = sum / wt;
            }
          }
        }
      }
    } else {
      // Uniform flat image stays flat (0) instead of noisy micro-gradient amplification
      heightMap.fill(0);
    }
  }

  const avgLum = fgCount > 0 ? lumSum / fgCount : 0;
  const contrast = Math.sqrt(fgCount > 0 ? Math.max(0, lumSq / fgCount - avgLum * avgLum) : 0);

  return {
    width: w,
    height: h,
    aspect: w / Math.max(1, h),
    hasAlpha,
    isEmpty,
    bgColor,
    foregroundRatio: fgCount / Math.max(1, n),
    avgLuminance: avgLum,
    contrast,
    palette,
    mask,
    heightMap,
  };
}

export function generatePBRMapsFromImage(image, heightMap, opts = {}) {
  assertDims(image.width, image.height);
  const w = image.width;
  const h = image.height;
  const src = image.data;
  const n = w * h;
  const normalStrength = clamp(opts.normalStrength ?? 2.4, 0, 12);
  const baseRough = clamp(opts.roughness ?? 0.48, 0.05, 0.99);
  const baseMetal = clamp(opts.metallic ?? 0.16, 0, 1);
  const alphaThreshold = clamp(opts.alphaThreshold ?? 32, 0, 255);

  // Dilate foreground RGB & height 2 passes into transparent pixels to prevent black mip halos & edge normal spikes
  const valid = new Uint8Array(n);
  const colWork = new Uint8ClampedArray(n * 4);
  const hWork = new Float32Array(n);
  let hasTransparent = false;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    colWork[o] = src[o];
    colWork[o + 1] = src[o + 1];
    colWork[o + 2] = src[o + 2];
    colWork[o + 3] = 255;
    hWork[i] = heightMap[i];
    if (src[o + 3] >= alphaThreshold) valid[i] = 1;
    else hasTransparent = true;
  }

  if (hasTransparent) {
    const nextValid = new Uint8Array(valid);
    for (let pass = 0; pass < 3; pass++) {
      let changed = false;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          if (valid[i]) continue;
          let sr = 0, sg = 0, sb = 0, sh = 0, cnt = 0;
          if (x > 0 && valid[i - 1]) { const o = (i - 1) * 4; sr += colWork[o]; sg += colWork[o + 1]; sb += colWork[o + 2]; sh += hWork[i - 1]; cnt++; }
          if (x < w - 1 && valid[i + 1]) { const o = (i + 1) * 4; sr += colWork[o]; sg += colWork[o + 1]; sb += colWork[o + 2]; sh += hWork[i + 1]; cnt++; }
          if (y > 0 && valid[i - w]) { const o = (i - w) * 4; sr += colWork[o]; sg += colWork[o + 1]; sb += colWork[o + 2]; sh += hWork[i - w]; cnt++; }
          if (y < h - 1 && valid[i + w]) { const o = (i + w) * 4; sr += colWork[o]; sg += colWork[o + 1]; sb += colWork[o + 2]; sh += hWork[i + w]; cnt++; }
          if (cnt > 0) {
            const o = i * 4;
            colWork[o] = clampByte(sr / cnt);
            colWork[o + 1] = clampByte(sg / cnt);
            colWork[o + 2] = clampByte(sb / cnt);
            hWork[i] = sh / cnt;
            nextValid[i] = 1;
            changed = true;
          }
        }
      }
      valid.set(nextValid);
      if (!changed) break;
    }
  }

  const albedo = colWork;
  const xl = opts.xlAccelerator !== undefined ? opts.xlAccelerator : getHoloStackAccelerator();
  if (xl && typeof xl.computePBRMaps === 'function') {
    const res = xl.computePBRMaps(albedo, hWork, w, h, {
      normalStrength,
      roughness: baseRough,
      metallic: baseMetal,
    });
    const depthRGBA = res.depthRGBA;
    if (hasTransparent) {
      for (let i = 0; i < n; i++) {
        const dv = clampByte(heightMap[i] * 255);
        const o = i * 4;
        depthRGBA[o] = dv;
        depthRGBA[o + 1] = dv;
        depthRGBA[o + 2] = dv;
        depthRGBA[o + 3] = 255;
      }
    }
    return { width: w, height: h, albedo, normal: res.normal, orm: res.orm, depthRGBA };
  }

  const normal = new Uint8ClampedArray(n * 4);
  const orm = new Uint8ClampedArray(n * 4);
  const depthRGBA = new Uint8ClampedArray(n * 4);

  const sampleH = (x, y) => hWork[clamp(y, 0, h - 1) * w + clamp(x, 0, w - 1)];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const o = i * 4;
      const r = albedo[o], g = albedo[o + 1], b = albedo[o + 2];

      const tl = sampleH(x - 1, y - 1), tc = sampleH(x, y - 1), tr = sampleH(x + 1, y - 1);
      const ml = sampleH(x - 1, y),     mc = sampleH(x, y),     mr = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1), bc = sampleH(x, y + 1), br = sampleH(x + 1, y + 1);
      const dX = ((tr + 2 * mr + br) - (tl + 2 * ml + bl)) * 0.125 * normalStrength;
      const dY = ((bl + 2 * bc + br) - (tl + 2 * tc + tr)) * 0.125 * normalStrength;
      // Top-down UV convention (v=0 top -> +Y, B=(0,-1,0)): ny must be -dY so uphill lighting matches geometry!
      let nx = -dX, ny = -dY, nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      normal[o] = clampByte((nx * 0.5 + 0.5) * 255);
      normal[o + 1] = clampByte((ny * 0.5 + 0.5) * 255);
      normal[o + 2] = clampByte((Math.max(0.05, nz) * 0.5 + 0.5) * 255);
      normal[o + 3] = 255;

      const meanH = (tl + tc + tr + ml + mc + mr + bl + bc + br) / 9;
      const cavity = clamp(0.86 + (mc - meanH) * 1.4, 0.38, 1.0);
      const lv = luma(r, g, b);
      const sv = sat(r, g, b);
      const edgeMag = clamp(Math.hypot(dX, dY), 0, 1);
      const rough = clamp(baseRough - lv * 0.18 + edgeMag * 0.24 - sv * 0.08, 0.12, 0.94);
      const metal = clamp(baseMetal + (sv > 0.35 && lv > 0.45 ? 0.25 : 0) + (lv > 0.72 && sv < 0.2 ? 0.28 : 0), 0.0, 0.95);
      orm[o] = clampByte(cavity * 255);
      orm[o + 1] = clampByte(rough * 255);
      orm[o + 2] = clampByte(metal * 255);
      orm[o + 3] = 255;

      const dv = clampByte(heightMap[i] * 255);
      depthRGBA[o] = dv; depthRGBA[o + 1] = dv; depthRGBA[o + 2] = dv; depthRGBA[o + 3] = 255;
    }
  }

  return { width: w, height: h, albedo, normal, orm, depthRGBA };
}
