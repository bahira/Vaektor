// VÆKTOR HoloStack-3D: 8-Ray Bounded Isotropic Distance Tomography,
// Watertight Pinched-Seam 360° Manifold, Despeckled Silhouettes, and
// 6-Neighbor Hidden-Face-Culled 3D Voxel-Tomo reconstruction (zero external deps).
// Uses exact-capacity pre-allocated TypedArrays (zero GC churn) + optional XL WASM32 SIMD128 acceleration.

import { createMesh, computeSmoothNormals, computeTangents } from '../mesh-ops.mjs';
import { clamp, resampleRGBA, analyzeImage } from './analyzer.mjs';
import { getHoloStackAccelerator } from './xl-holostack.mjs';

const POPCOUNT6 = new Uint8Array(64);
for (let i = 0; i < 64; i++) {
  let c = 0, v = i;
  while (v) { c += v & 1; v >>>= 1; }
  POPCOUNT6[i] = c;
}

function spanScale(w, h, srcAspect = null) {
  const aspect = Number.isFinite(srcAspect) && srcAspect > 0 ? srcAspect : (w / Math.max(1, h));
  return aspect >= 1
    ? { halfW: 1.0, halfH: 1.0 / aspect }
    : { halfW: aspect, halfH: 1.0 };
}

function createTypedMeshBuf(vertCap, idxCap) {
  const vc = Math.max(0, vertCap);
  const ic = Math.max(0, idxCap);
  return {
    positions: new Float32Array(vc * 3),
    normals: new Float32Array(vc * 3),
    uvs: new Float32Array(vc * 2),
    colors: new Float32Array(vc * 3),
    sliceT: new Float32Array(vc),
    indices: vc > 65535 ? new Uint32Array(ic) : new Uint16Array(ic),
    vCur: 0,
    iCur: 0,
  };
}

function writeVert(b, x, y, z, nx, ny, nz, u, v, r, g, bl, sliceT = 0) {
  const id = b.vCur++;
  const nl = Math.hypot(nx, ny, nz);
  if (nl > 1e-6) {
    nx /= nl;
    ny /= nl;
    nz /= nl;
  } else {
    nx = 0;
    ny = 0;
    nz = 1;
  }
  const o3 = id * 3;
  const o2 = id * 2;
  b.positions[o3] = x;
  b.positions[o3 + 1] = y;
  b.positions[o3 + 2] = z;
  b.normals[o3] = nx;
  b.normals[o3 + 1] = ny;
  b.normals[o3 + 2] = nz;
  b.uvs[o2] = u;
  b.uvs[o2 + 1] = v;
  b.colors[o3] = r;
  b.colors[o3 + 1] = g;
  b.colors[o3 + 2] = bl;
  b.sliceT[id] = sliceT;
  return id;
}

function writeTri(b, a, c, d) {
  const i = b.iCur;
  b.indices[i] = a;
  b.indices[i + 1] = c;
  b.indices[i + 2] = d;
  b.iCur = i + 3;
}

function finalizeHoloMesh(b, smoothVertStart = 0, smoothVertEnd = 0, smoothIdxCount = 0) {
  const vCount = b.vCur;
  const iCount = b.iCur;
  const positions = vCount * 3 === b.positions.length ? b.positions : b.positions.subarray(0, vCount * 3);
  const normals = vCount * 3 === b.normals.length ? b.normals : b.normals.subarray(0, vCount * 3);
  const uvs = vCount * 2 === b.uvs.length ? b.uvs : b.uvs.subarray(0, vCount * 2);
  const colors = vCount * 3 === b.colors.length ? b.colors : b.colors.subarray(0, vCount * 3);
  const sliceT = vCount === b.sliceT.length ? b.sliceT : b.sliceT.subarray(0, vCount);
  const indices = iCount === b.indices.length ? b.indices : b.indices.subarray(0, iCount);

  if (smoothIdxCount > 0 && smoothVertEnd > smoothVertStart) {
    const subIdx = indices.subarray(0, smoothIdxCount);
    const sm = computeSmoothNormals(positions, subIdx);
    for (let v = smoothVertStart; v < smoothVertEnd; v++) {
      const o = v * 3;
      const nx = sm[o], ny = sm[o + 1], nz = sm[o + 2];
      const l = Math.hypot(nx, ny, nz);
      if (l > 1e-6) {
        normals[o] = nx / l;
        normals[o + 1] = ny / l;
        normals[o + 2] = nz / l;
      }
    }
  }

  const tangents = computeTangents(positions, normals, uvs, indices);
  const mesh = createMesh({ positions, normals, uvs, tangents, indices });
  mesh.colors = colors;
  mesh.sliceT = sliceT;
  return mesh;
}

/**
 * Iterative connected-component despeckler removing tiny floating debris islands
 * while always preserving at least the largest foreground component.
 */
function despeckleMask(mask, w, h, minPixels = 3) {
  const n = w * h;
  const visited = new Uint8Array(n);
  const queue = new Int32Array(n);
  const out = new Uint8Array(mask);
  let largestComp = null;
  let largestLen = 0;

  for (let start = 0; start < n; start++) {
    if (!mask[start] || visited[start]) continue;
    let head = 0, tail = 0;
    visited[start] = 1;
    queue[tail++] = start;
    while (head < tail) {
      const idx = queue[head++];
      const y = (idx / w) | 0;
      const x = idx - y * w;
      if (x > 0 && mask[idx - 1] && !visited[idx - 1]) { visited[idx - 1] = 1; queue[tail++] = idx - 1; }
      if (x + 1 < w && mask[idx + 1] && !visited[idx + 1]) { visited[idx + 1] = 1; queue[tail++] = idx + 1; }
      if (y > 0 && mask[idx - w] && !visited[idx - w]) { visited[idx - w] = 1; queue[tail++] = idx - w; }
      if (y + 1 < h && mask[idx + w] && !visited[idx + w]) { visited[idx + w] = 1; queue[tail++] = idx + w; }
    }
    if (tail > largestLen) {
      largestLen = tail;
      largestComp = queue.slice(0, tail);
    }
    if (tail < minPixels) {
      for (let k = 0; k < tail; k++) out[queue[k]] = 0;
    }
  }

  let fgCount = 0;
  for (let i = 0; i < n; i++) fgCount += out[i] ? 1 : 0;
  if (fgCount === 0 && largestComp && largestLen > 0) {
    for (let k = 0; k < largestLen; k++) out[largestComp[k]] = 1;
    fgCount = largestLen;
  }
  return { mask: out, fgCount };
}

/**
 * 8-Ray Bounded Isotropic Distance-to-Boundary Tomography field:
 * Eliminates horizontal staircase shelves by measuring foreground distance along 8 rays
 * (H/V + diagonals), pinching smoothly to 0 at every silhouette rim, followed by
 * 5-tap foreground-masked isotropic cross smoothing (zero air-gap bleeding).
 */
export function computeTomographyField(mask, heightMap, w, h, opts = {}) {
  const xl = opts.xlAccelerator !== undefined ? opts.xlAccelerator : getHoloStackAccelerator();
  if (xl && typeof xl.computeTomography === 'function') {
    return xl.computeTomography(mask, heightMap, w, h, opts);
  }

  const maxChordRatio = clamp(Number(opts.maxChordRatio ?? 0.24), 0.06, 0.50);
  const depthRatio = clamp(Number(opts.depthRatio ?? 0.72), 0.15, 1.50);
  const smoothPasses = Math.max(0, Math.min(4, Math.floor(opts.smoothPasses ?? 2)));
  const { halfW, halfH } = spanScale(w, h, opts.srcAspect ?? null);
  const worldPerPx = (2.0 * halfW) / Math.max(1, w);
  const rMaxPx = Math.max(1.5, w * maxChordRatio);
  const maxR = Math.floor(rMaxPx) + 2;
  const n = w * h;

  const zRaw = new Float32Array(n);
  const runWidth = new Float32Array(n);

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const idx = row + x;
      if (!mask[idx]) continue;

      let dl = 0; while (dl < maxR && x > dl && mask[idx - dl - 1]) dl++;
      let dr = 0; while (dr < maxR && x + dr + 1 < w && mask[idx + dr + 1]) dr++;
      let du = 0; while (du < maxR && y > du && mask[idx - (du + 1) * w]) du++;
      let dd = 0; while (dd < maxR && y + dd + 1 < h && mask[idx + (dd + 1) * w]) dd++;
      let dul = 0; while (dul < maxR && x > dul && y > dul && mask[idx - (dul + 1) * w - (dul + 1)]) dul++;
      let ddr = 0; while (ddr < maxR && x + ddr + 1 < w && y + ddr + 1 < h && mask[idx + (ddr + 1) * w + (ddr + 1)]) ddr++;
      let dur = 0; while (dur < maxR && x + dur + 1 < w && y > dur && mask[idx - (dur + 1) * w + (dur + 1)]) dur++;
      let ddl = 0; while (ddl < maxR && x > ddl && y + ddl + 1 < h && mask[idx + (ddl + 1) * w - (ddl + 1)]) ddl++;

      const dh = dl < dr ? dl : dr;
      const dv = du < dd ? du : dd;
      const d1 = (dul < ddr ? dul : ddr) * 1.41421356;
      const d2 = (dur < ddl ? dur : ddl) * 1.41421356;
      let dIso = dh < dv ? dh : dv;
      if (d1 < dIso) dIso = d1;
      if (d2 < dIso) dIso = d2;

      const rh = 0.5 * (dl + dr + 1);
      const rv = 0.5 * (du + dd + 1);
      const r1 = 0.70710678 * (dul + ddr + 1);
      const r2 = 0.70710678 * (dur + ddl + 1);
      let rChord = rh < rv ? rh : rv;
      if (r1 < rChord) rChord = r1;
      if (r2 < rChord) rChord = r2;

      const rEff = rChord < rMaxPx ? rChord : rMaxPx;
      const rDenom = rEff > 1.0 ? rEff : 1.0;
      const t = clamp((dIso + 0.35) / rDenom, 0.0, 1.0);
      const oneMT = 1.0 - t;
      const dome = Math.sqrt(Math.max(0.0, 1.0 - oneMT * oneMT));
      const hm = clamp(heightMap ? heightMap[idx] : 0.5, 0.0, 1.0);
      const hMod = 0.92 + 0.16 * hm * t;

      zRaw[idx] = depthRatio * rEff * dome * hMod * worldPerPx;
      runWidth[idx] = 2.0 * rChord * worldPerPx;
    }
  }

  // 5-tap foreground-masked isotropic cross smoothing (4*center + L + R + U + D)
  let src = zRaw;
  let dst = new Float32Array(n);
  for (let p = 0; p < smoothPasses; p++) {
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = row + x;
        if (!mask[i]) { dst[i] = 0; continue; }
        let sum = src[i] * 4.0;
        let wt = 4.0;
        if (x > 0 && mask[i - 1]) { sum += src[i - 1]; wt += 1.0; }
        if (x + 1 < w && mask[i + 1]) { sum += src[i + 1]; wt += 1.0; }
        if (y > 0 && mask[i - w]) { sum += src[i - w]; wt += 1.0; }
        if (y + 1 < h && mask[i + w]) { sum += src[i + w]; wt += 1.0; }
        dst[i] = sum / wt;
      }
    }
    const tmp = src; src = dst; dst = tmp;
  }

  let maxZ = 0;
  for (let i = 0; i < n; i++) {
    if (mask[i] && src[i] > maxZ) maxZ = src[i];
  }

  return { zHalf: src, runWidth, maxZ, halfW, halfH };
}

function ensureFG(rgba, analysis, res, opts) {
  const srcAspect = opts.srcAspect ?? (rgba.width / Math.max(1, rgba.height));
  const scaled = resampleRGBA(rgba, res, res);
  const w = scaled.width, h = scaled.height;
  const n = w * h;
  const d = scaled.data;
  let hasAlpha = false;
  for (let i = 0; i < n; i++) {
    if (d[i * 4 + 3] < 248) { hasAlpha = true; break; }
  }
  const alphaThreshold = opts.alphaThreshold ?? (hasAlpha ? 72 : 32);
  const sub = analyzeImage(scaled, {
    segmentBackground: opts.segmentBackground ?? true,
    alphaThreshold,
    bgThreshold: opts.bgThreshold ?? 34,
  });

  let mask = sub.mask;
  let fgCount = 0;
  if (mask) {
    for (let i = 0; i < mask.length; i++) fgCount += mask[i] ? 1 : 0;
  }
  if (!mask || fgCount === 0) {
    mask = new Uint8Array(n).fill(1);
    fgCount = n;
  } else if (fgCount > 16) {
    const minIsland = Math.max(3, Math.floor(fgCount * 0.004));
    const clean = despeckleMask(mask, w, h, minIsland);
    mask = clean.mask;
    fgCount = clean.fgCount;
  }

  const backImg = opts.backImage ? resampleRGBA(opts.backImage, w, h) : null;
  return { img: scaled, backImg, w, h, mask, fgCount, heightMap: sub.heightMap, srcAspect };
}

function quantizeSlice(z, maxZ, slices) {
  if (maxZ <= 1e-6 || slices <= 1) return 0;
  const t = clamp(z / maxZ, -1, 1);
  const k = Math.max(1, Math.floor(slices * 0.5));
  return Math.round(t * k) / k;
}

/**
 * Strategy 'holostack': Watertight 360-degree pinched-seam isotropic manifold.
 * Shared z=0 perimeter seam ring zips front (+Z) and back (-Z) shells cleanly shut with
 * zero staircase shelves, zero Venetian-blind side gaps, and zero UV stretching.
 */
export function buildHoloStackMesh(image, analysis, opts = {}) {
  const res = clamp(Math.floor(opts.resolution ?? 72), 24, 128);
  const slices = clamp(Math.floor(opts.slices ?? 16), 4, 48);
  const { img, backImg, w, h, mask, fgCount, heightMap, srcAspect } = ensureFG(image, analysis, res, opts);
  const { zHalf, maxZ, halfW, halfH } = computeTomographyField(mask, heightMap, w, h, {
    ...opts,
    srcAspect,
  });
  const n = w * h;
  const effMaxZ = Math.max(0.012, maxZ);

  // Identify 8-connected background seam ring bordering foreground silhouette
  const seamMask = new Uint8Array(n);
  let seamCount = 0;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      if (mask[i]) continue;
      let hit = false;
      for (let dy = -1; dy <= 1 && !hit; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        const nrow = ny * w;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          if (mask[nrow + nx]) { hit = true; break; }
        }
      }
      if (hit) {
        seamMask[i] = 1;
        seamCount++;
      }
    }
  }

  // Exact-capacity pre-pass over all 2x2 cells in (mask || seamMask) with >= 1 foreground corner
  let quadCount = 0;
  for (let y = 0; y + 1 < h; y++) {
    const row = y * w;
    for (let x = 0; x + 1 < w; x++) {
      const i00 = row + x, i10 = i00 + 1, i01 = i00 + w, i11 = i01 + 1;
      const allSolid = (mask[i00] || seamMask[i00]) && (mask[i10] || seamMask[i10]) &&
                       (mask[i01] || seamMask[i01]) && (mask[i11] || seamMask[i11]);
      if (!allSolid) continue;
      if (mask[i00] || mask[i10] || mask[i01] || mask[i11]) quadCount++;
    }
  }
  const fallbackExtra = quadCount === 0 ? 3 : 0;
  const b = createTypedMeshBuf(fgCount * 2 + seamCount + fallbackExtra, quadCount * 12 + fallbackExtra);

  const frontId = new Int32Array(n).fill(-1);
  const backId = new Int32Array(n).fill(-1);
  const imgData = img.data;
  const backData = backImg ? backImg.data : null;
  const invW = 1.0 / w;
  const invH = 1.0 / h;
  const spanX = 2.0 * halfW;
  const spanY = 2.0 * halfH;
  const cellStepX = spanX * invW;
  const cellStepY = spanY * invH;

  // Front shell interior vertices (+Z)
  for (let y = 0; y < h; y++) {
    const py = halfH - (y + 0.5) * invH * spanY;
    const vUv = (y + 0.5) * invH;
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      if (!mask[i]) continue;
      const z = zHalf[i];
      const o = i * 4;
      const px = (x + 0.5) * invW * spanX - halfW;
      const uUv = (x + 0.5) * invW;
      frontId[i] = writeVert(
        b,
        px, py, z,
        0, 0, 1,
        uUv, vUv,
        imgData[o] / 255, imgData[o + 1] / 255, imgData[o + 2] / 255,
        quantizeSlice(z, effMaxZ, slices)
      );
    }
  }

  // Back shell interior vertices (-Z): optional backImage or dorsal-shaded mirrored photo
  for (let y = 0; y < h; y++) {
    const py = halfH - (y + 0.5) * invH * spanY;
    const vUv = (y + 0.5) * invH;
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      if (!mask[i]) continue;
      const z = -zHalf[i];
      const o = i * 4;
      let r, g, bl;
      if (backData) {
        r = backData[o] / 255;
        g = backData[o + 1] / 255;
        bl = backData[o + 2] / 255;
      } else {
        r = clamp((imgData[o] / 255) * 0.64 + 0.03, 0, 1);
        g = clamp((imgData[o + 1] / 255) * 0.66 + 0.04, 0, 1);
        bl = clamp((imgData[o + 2] / 255) * 0.74 + 0.06, 0, 1);
      }
      const px = (x + 0.5) * invW * spanX - halfW;
      const uUv = backData ? (1.0 - (x + 0.5) * invW) : (x + 0.5) * invW;
      backId[i] = writeVert(b, px, py, z, 0, 0, -1, uUv, vUv, r, g, bl, quantizeSlice(z, effMaxZ, slices));
    }
  }

  // Shared z=0 pinched seam vertices pulled 0.38 cell toward foreground neighbors (watertight, zero halo)
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      if (!seamMask[i]) continue;
      let sx = 0, sy = 0, cnt = 0;
      let bestIdx = -1, bestDist = 99;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        const nrow = ny * w;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          const ni = nrow + nx;
          if (!mask[ni]) continue;
          sx += dx; sy += dy; cnt++;
          const dist = dx * dx + dy * dy;
          if (dist < bestDist) { bestDist = dist; bestIdx = ni; }
        }
      }
      if (bestIdx < 0) continue;
      const invCnt = 1.0 / cnt;
      const px = (x + 0.5) * invW * spanX - halfW + sx * invCnt * 0.38 * cellStepX;
      const py = halfH - (y + 0.5) * invH * spanY - sy * invCnt * 0.38 * cellStepY;
      const bx = bestIdx % w;
      const by = (bestIdx / w) | 0;
      const uUv = (bx + 0.5) * invW;
      const vUv = (by + 0.5) * invH;
      const o = bestIdx * 4;
      const r = imgData[o] / 255 * 0.85;
      const g = imgData[o + 1] / 255 * 0.86;
      const bl = imgData[o + 2] / 255 * 0.90;
      const vId = writeVert(b, px, py, 0.0, 0, 0, 1, uUv, vUv, r, g, bl, 0.0);
      frontId[i] = vId;
      backId[i] = vId;
    }
  }
  const allVertEnd = b.vCur;

  // Front shell quads (CCW outward +Z)
  for (let y = 0; y + 1 < h; y++) {
    const row = y * w;
    for (let x = 0; x + 1 < w; x++) {
      const i00 = row + x, i10 = i00 + 1, i01 = i00 + w, i11 = i01 + 1;
      if (!(mask[i00] || mask[i10] || mask[i01] || mask[i11])) continue;
      const f00 = frontId[i00], f10 = frontId[i10], f01 = frontId[i01], f11 = frontId[i11];
      if (f00 < 0 || f10 < 0 || f01 < 0 || f11 < 0) continue;
      writeTri(b, f00, f01, f11);
      writeTri(b, f00, f11, f10);
    }
  }
  // Back shell quads (CCW outward -Z)
  for (let y = 0; y + 1 < h; y++) {
    const row = y * w;
    for (let x = 0; x + 1 < w; x++) {
      const i00 = row + x, i10 = i00 + 1, i01 = i00 + w, i11 = i01 + 1;
      if (!(mask[i00] || mask[i10] || mask[i01] || mask[i11])) continue;
      const b00 = backId[i00], b10 = backId[i10], b01 = backId[i01], b11 = backId[i11];
      if (b00 < 0 || b10 < 0 || b01 < 0 || b11 < 0) continue;
      writeTri(b, b00, b11, b01);
      writeTri(b, b00, b10, b11);
    }
  }
  const shellIdxCount = b.iCur;

  // Fallback for isolated single-pixel images so geometry remains valid
  if (b.iCur === 0 && allVertEnd > 0) {
    const cx = b.positions[0], cy = b.positions[1], cz = b.positions[2];
    const d = Math.max(0.02, halfW * 0.04);
    const v0 = writeVert(b, cx - d, cy - d, cz, 0, 0, 1, 0, 0, 1, 1, 1, 0);
    const v1 = writeVert(b, cx + d, cy - d, cz, 0, 0, 1, 1, 0, 1, 1, 1, 0);
    const v2 = writeVert(b, cx, cy + d, cz, 0, 0, 1, 0.5, 1, 1, 1, 1, 0);
    writeTri(b, v0, v1, v2);
  }

  const mesh = finalizeHoloMesh(b, 0, allVertEnd, shellIdxCount);
  mesh.holostackMeta = {
    technique: 'isotropic-pinched-holostack',
    slices,
    maxZ: Number(effMaxZ.toFixed(4)),
    resolution: res,
    seamVertices: seamCount,
  };
  return mesh;
}

function cullVoxels6JS(mask, zHalf, w, h, halfLayers, voxSize) {
  const n = w * h;
  const dLayers = halfLayers * 2 + 1;
  const volN = n * dLayers;
  const occ = new Uint8Array(volN);
  const faceMask = new Uint8Array(volN);

  const minZ = voxSize * 0.45;
  let rawVolumeVoxels = 0;
  for (let xy = 0; xy < n; xy++) {
    if (!mask[xy]) continue;
    const zh = zHalf[xy] > minZ ? zHalf[xy] : minZ;
    let lSpan = Math.floor(zh / voxSize + 0.5);
    if (lSpan > halfLayers) lSpan = halfLayers;
    for (let dz = -lSpan; dz <= lSpan; dz++) {
      occ[(dz + halfLayers) * n + xy] = 1;
      rawVolumeVoxels++;
    }
  }

  let surfaceVoxels = 0;
  let exposedFaces = 0;
  for (let zi = 0; zi < dLayers; zi++) {
    const zBase = zi * n;
    for (let y = 0; y < h; y++) {
      const yBase = zBase + y * w;
      for (let x = 0; x < w; x++) {
        const idx = yBase + x;
        if (!occ[idx]) continue;
        let fm = 0;
        if (zi + 1 >= dLayers || !occ[idx + n]) fm |= 1;  // +Z
        if (zi === 0 || !occ[idx - n]) fm |= 2;            // -Z
        if (x + 1 >= w || !occ[idx + 1]) fm |= 4;          // +X
        if (x === 0 || !occ[idx - 1]) fm |= 8;             // -X
        if (y === 0 || !occ[idx - w]) fm |= 16;            // +Y (image y-1)
        if (y + 1 >= h || !occ[idx + w]) fm |= 32;         // -Y (image y+1)
        if (fm) {
          faceMask[idx] = fm;
          surfaceVoxels++;
          exposedFaces += POPCOUNT6[fm];
        }
      }
    }
  }
  return { faceMask, rawVolumeVoxels, surfaceVoxels, exposedFaces };
}

function buildSmoothColorBuffer(srcData, mask, w, h) {
  const n = w * h;
  const out = new Float32Array(n * 3);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      const o4 = i * 4;
      const o3 = i * 3;
      const cr = srcData[o4], cg = srcData[o4 + 1], cb = srcData[o4 + 2];
      if (!mask[i]) { out[o3] = cr / 255; out[o3 + 1] = cg / 255; out[o3 + 2] = cb / 255; continue; }
      let sr = 0, sg = 0, sb = 0, wt = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          const ni = ny * w + nx;
          if (!mask[ni] || (dx === 0 && dy === 0)) continue;
          const no = ni * 4;
          const dr = srcData[no] - cr, dg = srcData[no + 1] - cg, db = srcData[no + 2] - cb;
          // Edge-preserving bilateral weight keeps neon visors/blades crisp while calming static
          const dist2 = dr * dr + dg * dg + db * db;
          const wgt = dist2 < 2800 ? 1.0 : 0.12;
          sr += srcData[no] * wgt;
          sg += srcData[no + 1] * wgt;
          sb += srcData[no + 2] * wgt;
          wt += wgt;
        }
      }
      if (wt > 0) {
        out[o3] = (0.68 * cr + 0.32 * (sr / wt)) / 255;
        out[o3 + 1] = (0.68 * cg + 0.32 * (sg / wt)) / 255;
        out[o3 + 2] = (0.68 * cb + 0.32 * (sb / wt)) / 255;
      } else {
        out[o3] = cr / 255; out[o3 + 1] = cg / 255; out[o3 + 2] = cb / 255;
      }
    }
  }
  return out;
}

/**
 * Strategy 'voxel-tomo': Hollow-culled 3D anatomical voxel stack with 6-neighbor hidden-face culling,
 * despeckled silhouette, isotropic depth field, and bilateral color smoothing.
 */
export function buildVoxelTomoMesh(image, analysis, opts = {}) {
  const res = clamp(Math.floor(opts.resolution ?? 52), 16, 72);
  const zLayers = clamp(Math.floor(opts.zLayers ?? 20), 6, 36);
  const { img, backImg, w, h, mask, heightMap, srcAspect } = ensureFG(image, analysis, res, opts);
  const { zHalf, maxZ, halfW, halfH } = computeTomographyField(mask, heightMap, w, h, {
    ...opts,
    srcAspect,
  });

  const voxSize = (2.0 * halfW) / w;
  const effMaxZ = Math.max(voxSize * 0.5, maxZ);
  const halfLayers = Math.max(1, Math.min(Math.floor(zLayers * 0.5), Math.ceil(effMaxZ / voxSize)));
  const D = halfLayers * 2 + 1;
  const n = w * h;

  const xl = opts.xlAccelerator !== undefined ? opts.xlAccelerator : getHoloStackAccelerator();
  const cull = (xl && typeof xl.cullVoxels6 === 'function')
    ? xl.cullVoxels6(mask, zHalf, w, h, halfLayers, voxSize)
    : cullVoxels6JS(mask, zHalf, w, h, halfLayers, voxSize);
  const { faceMask, rawVolumeVoxels, surfaceVoxels, exposedFaces } = cull;

  const frontRGB = buildSmoothColorBuffer(img.data, mask, w, h);
  const backRGB = backImg ? buildSmoothColorBuffer(backImg.data, mask, w, h) : null;

  const b = createTypedMeshBuf(exposedFaces * 4, exposedFaces * 6);
  const shellPos = new Float32Array(surfaceVoxels * 3);
  const shellCol = new Uint8Array(surfaceVoxels * 3);
  const shellSliceT = new Float32Array(surfaceVoxels);
  const hs = voxSize * 0.5;
  const invW = 1.0 / w;
  const invH = 1.0 / h;
  const invHalfLayers = 1.0 / Math.max(1, halfLayers);

  const faceDefs = [
    { bit: 1,  d: [0, 0, 1],  c: [[-hs,-hs,hs],[hs,-hs,hs],[hs,hs,hs],[-hs,hs,hs]], shade: 1.00 },
    { bit: 2,  d: [0, 0, -1], c: [[hs,-hs,-hs],[-hs,-hs,-hs],[-hs,hs,-hs],[hs,hs,-hs]], shade: 0.72 },
    { bit: 4,  d: [1, 0, 0],  c: [[hs,-hs,hs],[hs,-hs,-hs],[hs,hs,-hs],[hs,hs,hs]], shade: 0.86 },
    { bit: 8,  d: [-1, 0, 0], c: [[-hs,-hs,-hs],[-hs,-hs,hs],[-hs,hs,hs],[-hs,hs,-hs]], shade: 0.82 },
    { bit: 16, d: [0, 1, 0],  c: [[-hs,hs,hs],[hs,hs,hs],[hs,hs,-hs],[-hs,hs,-hs]], shade: 0.96 },
    { bit: 32, d: [0, -1, 0], c: [[-hs,-hs,-hs],[hs,-hs,-hs],[hs,-hs,hs],[-hs,-hs,hs]], shade: 0.64 },
  ];

  let sCur = 0;
  for (let zi = 0; zi < D; zi++) {
    const dz = zi - halfLayers;
    const cz = dz * voxSize;
    const st = clamp(dz * invHalfLayers, -1, 1);
    const isBack = dz < 0;
    const useBack = isBack && backRGB !== null;
    const dorsal = isBack && !backRGB ? 0.68 : 1.0;
    const dorsalB = isBack && !backRGB ? 0.78 : 1.0;
    const zBase = zi * n;

    for (let y = 0; y < h; y++) {
      const cy = halfH - (y + 0.5) * voxSize;
      const vUv = (y + 0.5) * invH;
      const rowOff = y * w;
      const yBase = zBase + rowOff;

      for (let x = 0; x < w; x++) {
        const fm = faceMask[yBase + x];
        if (!fm) continue;

        const cx = -halfW + (x + 0.5) * voxSize;
        const uUv = (x + 0.5) * invW;
        const pix = (rowOff + x) * 3;
        const src = useBack ? backRGB : frontRGB;
        const r = clamp(src[pix] * dorsal, 0, 1);
        const g = clamp(src[pix + 1] * dorsal, 0, 1);
        const bl = clamp(src[pix + 2] * dorsalB, 0, 1);

        const s3 = sCur * 3;
        shellPos[s3] = cx;
        shellPos[s3 + 1] = cy;
        shellPos[s3 + 2] = cz;
        shellCol[s3] = Math.round(r * 255);
        shellCol[s3 + 1] = Math.round(g * 255);
        shellCol[s3 + 2] = Math.round(bl * 255);
        shellSliceT[sCur] = st;
        sCur++;

        for (let f = 0; f < 6; f++) {
          const fd = faceDefs[f];
          if (!(fm & fd.bit)) continue;
          const [dx, dy, dzz] = fd.d;
          const fr = r * fd.shade, fg = g * fd.shade, fbl = bl * fd.shade;
          const base = b.vCur;
          const corners = fd.c;
          for (let k = 0; k < 4; k++) {
            const corner = corners[k];
            writeVert(b, cx + corner[0], cy + corner[1], cz + corner[2], dx, dy, dzz, uUv, vUv, fr, fg, fbl, st);
          }
          writeTri(b, base, base + 1, base + 2);
          writeTri(b, base, base + 2, base + 3);
        }
      }
    }
  }

  const mesh = finalizeHoloMesh(b);
  mesh.voxels = {
    count: sCur,
    rawVolumeVoxels,
    voxelSize: voxSize,
    positions: shellPos,
    colors: shellCol,
    sliceT: shellSliceT,
  };
  mesh.holostackMeta = {
    technique: 'voxel-tomo-3d',
    slices: D,
    maxZ: Number(effMaxZ.toFixed(4)),
    resolution: res,
    culledInteriorVoxels: Math.max(0, rawVolumeVoxels - sCur),
  };
  return mesh;
}
