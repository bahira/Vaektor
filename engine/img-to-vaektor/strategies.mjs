// 3D Reconstruction Strategies & OCP/LSP Strategy Registry + Pareto Greedy Quad Merging.
// Single Responsibility: geometry synthesis only (zero image I/O, zero exporters, zero DOM).

import { createMesh, computeSmoothNormals, computeTangents } from '../mesh-ops.mjs';
import { clamp, resampleRGBA, analyzeImage } from './analyzer.mjs';
import { buildHoloStackMesh, buildVoxelTomoMesh } from './holostack.mjs';
import { buildArticulatedRigMesh } from './articulated-rig.mjs';
import { createRegistry } from './registry.mjs';

function makeVertexBuf() {
  return { pos: [], norm: [], uv: [], col: [], idx: [] };
}

function pushVert(b, x, y, z, nx, ny, nz, u, v, r, g, bl) {
  const id = b.pos.length / 3;
  b.pos.push(x, y, z);
  b.norm.push(nx, ny, nz);
  b.uv.push(u, v);
  b.col.push(r, g, bl);
  return id;
}

function pushQuad(b, i0, i1, i2, i3) {
  b.idx.push(i0, i1, i2, i0, i2, i3);
}

function addQuadUV(b, x0, y0, z0, u0, v0, x1, y1, z1, u1, v1, x2, y2, z2, u2, v2, x3, y3, z3, u3, v3, nx, ny, nz, r, g, bl) {
  const i0 = pushVert(b, x0, y0, z0, nx, ny, nz, u0, v0, r, g, bl);
  const i1 = pushVert(b, x1, y1, z1, nx, ny, nz, u1, v1, r, g, bl);
  const i2 = pushVert(b, x2, y2, z2, nx, ny, nz, u2, v2, r, g, bl);
  const i3 = pushVert(b, x3, y3, z3, nx, ny, nz, u3, v3, r, g, bl);
  pushQuad(b, i0, i1, i2, i3);
}

function addSideWallUV(b, x0, y0, z0, u0, v0, x1, y1, z1, u1, v1, x2, y2, z2, u2, v2, x3, y3, z3, u3, v3, nx, ny, nz, r, g, bl) {
  addQuadUV(b, x0, y0, z0, u0, v0, x1, y1, z1, u1, v1, x2, y2, z2, u2, v2, x3, y3, z3, u3, v3, nx, ny, nz, r, g, bl);
}

function finalizeMesh(b, smoothIndexRange = null) {
  const positions = new Float32Array(b.pos);
  const vCount = positions.length / 3;
  const indices = vCount > 65535 ? new Uint32Array(b.idx) : new Uint16Array(b.idx);
  const uvs = new Float32Array(b.uv);
  const colors = new Float32Array(b.col);
  const normals = new Float32Array(b.norm);

  // Smooth only requested index range (e.g. front heightfield cap) so skirt/back normals stay razor-sharp
  if (smoothIndexRange && smoothIndexRange.count > 0) {
    const subIdx = indices.subarray(smoothIndexRange.start, smoothIndexRange.start + smoothIndexRange.count);
    const sm = computeSmoothNormals(positions, subIdx);
    const vEnd = smoothIndexRange.vertEnd ?? vCount;
    const vStart = smoothIndexRange.vertStart ?? 0;
    for (let v = vStart; v < vEnd; v++) {
      const o = v * 3;
      normals[o] = sm[o];
      normals[o + 1] = sm[o + 1];
      normals[o + 2] = sm[o + 2];
    }
  }

  const tangents = computeTangents(positions, normals, uvs, indices);
  const mesh = createMesh({ positions, normals, uvs, tangents, indices });
  mesh.colors = colors;
  return mesh;
}

function spanScale(w, h, srcAspect = null) {
  const aspect = Number.isFinite(srcAspect) && srcAspect > 0 ? srcAspect : (w / Math.max(1, h));
  return aspect >= 1
    ? { halfW: 1.0, halfH: 1.0 / aspect }
    : { halfW: aspect, halfH: 1.0 };
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / Math.max(1e-6, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * 2-pass Chamfer distance-to-silhouette field inside binary foreground mask.
 * Returns Float32Array(w*h) where 0 = background, >=1 = interior distance in pixels.
 */
function computeMaskDistance(mask, w, h) {
  const dist = new Float32Array(w * h);
  const INF = 1e6;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i]) { dist[i] = 0; continue; }
      const onEdge = x === 0 || y === 0 || x === w - 1 || y === h - 1
        || !mask[i - 1] || !mask[i + 1] || !mask[i - w] || !mask[i + w];
      dist[i] = onEdge ? 1 : INF;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      let d = dist[i];
      if (x > 0 && dist[i - 1] + 1 < d) d = dist[i - 1] + 1;
      if (y > 0 && dist[i - w] + 1 < d) d = dist[i - w] + 1;
      if (x > 0 && y > 0 && dist[i - w - 1] + 1.414 < d) d = dist[i - w - 1] + 1.414;
      if (x < w - 1 && y > 0 && dist[i - w + 1] + 1.414 < d) d = dist[i - w + 1] + 1.414;
      dist[i] = d;
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (!mask[i]) continue;
      let d = dist[i];
      if (x < w - 1 && dist[i + 1] + 1 < d) d = dist[i + 1] + 1;
      if (y < h - 1 && dist[i + w] + 1 < d) d = dist[i + w] + 1;
      if (x < w - 1 && y < h - 1 && dist[i + w + 1] + 1.414 < d) d = dist[i + w + 1] + 1.414;
      if (x > 0 && y < h - 1 && dist[i + w - 1] + 1.414 < d) d = dist[i + w - 1] + 1.414;
      dist[i] = d;
    }
  }
  return dist;
}

/**
 * Deterministic 2D greedy rectangle meshing over coplanar cells sharing the same key.
 * Preserves exact silhouette and corner UVs while eliminating redundant interior quads.
 */
export function emitGreedyRects(w, h, keyFn, emitRect) {
  const visited = new Uint8Array(w * h);
  const keys = new Int32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) keys[y * w + x] = keyFn(x, y);
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (visited[idx]) continue;
      const k = keys[idx];
      if (k < 0) continue;

      let rw = 1;
      while (x + rw < w && !visited[idx + rw] && keys[idx + rw] === k) rw++;

      let rh = 1;
      outer: while (y + rh < h) {
        const row = (y + rh) * w + x;
        for (let dx = 0; dx < rw; dx++) {
          if (visited[row + dx] || keys[row + dx] !== k) break outer;
        }
        rh++;
      }

      for (let dy = 0; dy < rh; dy++) {
        const row = (y + dy) * w + x;
        for (let dx = 0; dx < rw; dx++) visited[row + dx] = 1;
      }
      emitRect(x, y, x + rw, y + rh, k);
    }
  }
}

function avgRectColor(data, w, x0, y0, x1, y1) {
  let sr = 0, sg = 0, sb = 0, count = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const o = (y * w + x) * 4;
      sr += data[o]; sg += data[o + 1]; sb += data[o + 2];
      count++;
    }
  }
  const inv = count > 0 ? 1 / (count * 255) : 0;
  return [sr * inv, sg * inv, sb * inv];
}

function buildEmptyProxyCard(img, opts) {
  return buildPbrCardMesh(img, null, { ...opts, thickness: Math.max(0.02, opts.thickness) });
}

// ---------------------------------------------------------------------------
// 1. Relief: smooth front heightfield (isolated normals) + crisp skirt + flat back
// ---------------------------------------------------------------------------
function buildReliefMesh(img, analysis, opts) {
  let rImg = img, rAna = analysis;
  const srcAspect = opts.srcAspect ?? (img.width / Math.max(1, img.height));
  if (img.width < 2 || img.height < 2) {
    const nw = Math.max(2, img.width), nh = Math.max(2, img.height);
    rImg = resampleRGBA(img, nw, nh);
    rAna = analyzeImage(rImg, { ...opts, smoothPasses: 0 });
  }
  const w = rImg.width, h = rImg.height, data = rImg.data, hm = rAna.heightMap;
  const depth = Math.max(0, opts.depthScale);
  const halfT = Math.max(0.005, opts.thickness * 0.5);
  const { halfW, halfH } = spanScale(w, h, srcAspect);
  const b = makeVertexBuf();

  const xAt = (x) => ((w > 1 ? x / (w - 1) : 0.5) - 0.5) * 2 * halfW;
  const yAt = (y) => (0.5 - (h > 1 ? y / (h - 1) : 0.5)) * 2 * halfH;
  const uAt = (x) => (w > 1 ? x / (w - 1) : 0.5);
  const vAt = (y) => (h > 1 ? y / (h - 1) : 0.5);

  // Front heightfield grid (smooth normals computed EXCLUSIVELY over these triangles)
  const frontIdx = new Int32Array(w * h);
  for (let y = 0; y < h; y++) {
    const v = vAt(y), py = yAt(y);
    for (let x = 0; x < w; x++) {
      const i = y * w + x, o = i * 4;
      frontIdx[i] = pushVert(b, xAt(x), py, halfT + hm[i] * depth, 0, 0, 1, uAt(x), v, data[o] / 255, data[o + 1] / 255, data[o + 2] / 255);
    }
  }
  const frontVertEnd = b.pos.length / 3;
  const frontIdxStart = b.idx.length;
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const a = y * w + x;
      pushQuad(b, frontIdx[a], frontIdx[a + w], frontIdx[a + w + 1], frontIdx[a + 1]);
    }
  }
  const frontIdxCount = b.idx.length - frontIdxStart;

  // Back flat grid (exact (0,0,-1) normals, never bent by skirt)
  const backIdx = new Int32Array(w * h);
  for (let y = 0; y < h; y++) {
    const v = vAt(y), py = yAt(y);
    for (let x = 0; x < w; x++) {
      const i = y * w + x, o = i * 4;
      backIdx[i] = pushVert(b, xAt(x), py, -halfT, 0, 0, -1, uAt(x), v, (data[o] / 255) * 0.55, (data[o + 1] / 255) * 0.55, (data[o + 2] / 255) * 0.55);
    }
  }
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const a = y * w + x;
      pushQuad(b, backIdx[a], backIdx[a + 1], backIdx[a + w + 1], backIdx[a + w]);
    }
  }

  // Dedicated duplicated perimeter skirt walls with exact flat outward normals & non-degenerate UVs
  const uvStep = Math.max(0.002, 0.5 / Math.max(w, h));
  const skirtQuad = (ax, ay, az, bx, by, bz, uA, vA, uB, vB, nx, ny, nz, o) => {
    const r = (data[o] / 255) * 0.72, g = (data[o + 1] / 255) * 0.72, bl = (data[o + 2] / 255) * 0.72;
    const ua2 = clamp(uA + (ny !== 0 ? 0 : uvStep), 0, 1);
    const va2 = clamp(vA + (nx !== 0 ? 0 : uvStep), 0, 1);
    addSideWallUV(
      b,
      ax, ay, -halfT, uA, vA,
      ax, ay, az, ua2, va2,
      bx, by, bz, uB, vB,
      bx, by, -halfT, uB, vB,
      nx, ny, nz, r, g, bl,
    );
  };
  for (let x = 0; x < w - 1; x++) {
    const t0 = x, t1 = x + 1;
    skirtQuad(xAt(t0), yAt(0), halfT + hm[t0] * depth, xAt(t1), yAt(0), halfT + hm[t1] * depth, uAt(t0), 0, uAt(t1), 0, 0, 1, 0, t0 * 4);
    const b0 = (h - 1) * w + x, b1 = b0 + 1;
    skirtQuad(xAt(x + 1), yAt(h - 1), halfT + hm[b1] * depth, xAt(x), yAt(h - 1), halfT + hm[b0] * depth, uAt(x + 1), 1, uAt(x), 1, 0, -1, 0, b0 * 4);
  }
  for (let y = 0; y < h - 1; y++) {
    const l0 = y * w, l1 = (y + 1) * w;
    skirtQuad(xAt(0), yAt(y + 1), halfT + hm[l1] * depth, xAt(0), yAt(y), halfT + hm[l0] * depth, 0, vAt(y + 1), 0, vAt(y), -1, 0, 0, l0 * 4);
    const r0 = y * w + (w - 1), r1 = r0 + w;
    skirtQuad(xAt(w - 1), yAt(y), halfT + hm[r0] * depth, xAt(w - 1), yAt(y + 1), halfT + hm[r1] * depth, 1, vAt(y), 1, vAt(y + 1), 1, 0, 0, r0 * 4);
  }

  return finalizeMesh(b, { start: frontIdxStart, count: frontIdxCount, vertStart: 0, vertEnd: frontVertEnd });
}

// ---------------------------------------------------------------------------
// 2. Extrude: Smooth Beveled Sculptural Front + Greedy Flat Back + Greedy Silhouette Walls
// ---------------------------------------------------------------------------
function buildExtrudeMesh(img, analysis, opts) {
  const w = img.width, h = img.height, data = img.data, mask = analysis.mask, hm = analysis.heightMap;
  let fgCount = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i]) fgCount++;
  if (analysis.isEmpty || fgCount === 0) return buildEmptyProxyCard(img, opts);

  const depth = Math.max(0, opts.depthScale) * 0.48;
  const halfT = Math.max(0.005, opts.thickness * 0.5);
  const { halfW, halfH } = spanScale(w, h, opts.srcAspect);
  const cw = (2 * halfW) / w;
  const ch = (2 * halfH) / h;
  const xAt = (x) => -halfW + x * cw;
  const yAt = (y) => halfH - y * ch;
  const b = makeVertexBuf();

  const dist = computeMaskDistance(mask, w, h);
  const bevelPx = clamp(Math.min(w, h) * 0.09, 1.5, 5.5);

  const zCorner = (vx, vy) => {
    // Average neighboring foreground cell heights & Chamfer distances at grid corner (vx, vy)
    let sh = 0, sd = 0, cnt = 0;
    for (let dy = -1; dy <= 0; dy++) {
      const cy = vy + dy;
      if (cy < 0 || cy >= h) continue;
      for (let dx = -1; dx <= 0; dx++) {
        const cx = vx + dx;
        if (cx < 0 || cx >= w) continue;
        const ci = cy * w + cx;
        if (!mask[ci]) continue;
        sh += hm[ci]; sd += dist[ci]; cnt++;
      }
    }
    if (cnt === 0) return halfT;
    const avgH = sh / cnt;
    const avgD = sd / cnt;
    const bev = smoothstep(0, bevelPx, avgD);
    return halfT + bev * (depth * 0.24 + avgH * depth * 0.76);
  };

  // Pre-compute front vertex corner grid (shared vertices -> zero contour staircases!)
  const gw = w + 1;
  const fVert = new Int32Array(gw * (h + 1)).fill(-1);
  const fZ = new Float32Array(gw * (h + 1));

  const getFrontVert = (vx, vy) => {
    const vi = vy * gw + vx;
    if (fVert[vi] >= 0) return fVert[vi];
    let sr = 0, sg = 0, sb = 0, cnt = 0;
    for (let dy = -1; dy <= 0; dy++) {
      const cy = vy + dy;
      if (cy < 0 || cy >= h) continue;
      for (let dx = -1; dx <= 0; dx++) {
        const cx = vx + dx;
        if (cx < 0 || cx >= w) continue;
        const ci = cy * w + cx;
        if (!mask[ci]) continue;
        const o = ci * 4;
        sr += data[o]; sg += data[o + 1]; sb += data[o + 2]; cnt++;
      }
    }
    const z = zCorner(vx, vy);
    fZ[vi] = z;
    const inv = cnt > 0 ? 1 / (cnt * 255) : 0;
    fVert[vi] = pushVert(b, xAt(vx), yAt(vy), z, 0, 0, 1, vx / w, vy / h, sr * inv, sg * inv, sb * inv);
    return fVert[vi];
  };

  // 1. Front smooth beveled cap over foreground mask
  const frontIdxStart = b.idx.length;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      const i00 = getFrontVert(x, y);
      const i01 = getFrontVert(x, y + 1);
      const i11 = getFrontVert(x + 1, y + 1);
      const i10 = getFrontVert(x + 1, y);
      pushQuad(b, i00, i01, i11, i10);
    }
  }
  const frontVertEnd = b.pos.length / 3;
  const frontIdxCount = b.idx.length - frontIdxStart;

  // 2. Greedy-merged flat back cap at z = -halfT (exact corner UVs, quantized RGB vertex colors)
  const backZ = -halfT;
  emitGreedyRects(w, h, (x, y) => {
    const i = y * w + x;
    if (!mask[i]) return -1;
    const o = i * 4;
    return ((data[o] >> 5) << 6) | ((data[o + 1] >> 5) << 3) | (data[o + 2] >> 5);
  }, (x0, y0, x1, y1) => {
    const [r, g, bl] = avgRectColor(data, w, x0, y0, x1, y1);
    addQuadUV(
      b,
      xAt(x1), yAt(y0), backZ, x1 / w, y0 / h,
      xAt(x1), yAt(y1), backZ, x1 / w, y1 / h,
      xAt(x0), yAt(y1), backZ, x0 / w, y1 / h,
      xAt(x0), yAt(y0), backZ, x0 / w, y0 / h,
      0, 0, -1, r * 0.72, g * 0.72, bl * 0.72,
    );
  });

  // 3. Watertight silhouette perimeter walls (connect backZ -> smooth corner frontZ)
  const isFg = (x, y) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1;
  const uInset = 0.5 / w, vInset = 0.5 / h;
  const emitEdge = (ax, ay, bx, by, nx, ny, nz, cellX, cellY) => {
    const o = (cellY * w + cellX) * 4;
    const r = (data[o] / 255) * 0.80, g = (data[o + 1] / 255) * 0.80, bl = (data[o + 2] / 255) * 0.80;
    const zA = fZ[ay * gw + ax];
    const zB = fZ[by * gw + bx];
    const ua = clamp((cellX + 0.5) / w - uInset * 0.5, 0, 1);
    const ub = clamp((cellX + 0.5) / w + uInset * 0.5, 0, 1);
    const va = clamp((cellY + 0.5) / h - vInset * 0.5, 0, 1);
    const vb = clamp((cellY + 0.5) / h + vInset * 0.5, 0, 1);
    addSideWallUV(
      b,
      xAt(ax), yAt(ay), backZ, ua, va,
      xAt(ax), yAt(ay), zA, ua, vb,
      xAt(bx), yAt(by), zB, ub, vb,
      xAt(bx), yAt(by), backZ, ub, va,
      nx, ny, nz, r, g, bl,
    );
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      if (!isFg(x - 1, y)) emitEdge(x, y + 1, x, y, -1, 0, 0, x, y);
      if (!isFg(x + 1, y)) emitEdge(x + 1, y, x + 1, y + 1, 1, 0, 0, x, y);
      if (!isFg(x, y - 1)) emitEdge(x, y, x + 1, y, 0, 1, 0, x, y);
      if (!isFg(x, y + 1)) emitEdge(x + 1, y + 1, x, y + 1, 0, -1, 0, x, y);
    }
  }

  return finalizeMesh(b, { start: frontIdxStart, count: frontIdxCount, vertStart: 0, vertEnd: frontVertEnd });
}

// ---------------------------------------------------------------------------
// 3. Depth Layers: anti-Z-fight thickness clamp + bridged risers (zero see-through holes)
// ---------------------------------------------------------------------------
function buildDepthLayersMesh(img, analysis, opts) {
  const w = img.width, h = img.height, data = img.data, mask = analysis.mask, hm = analysis.heightMap;
  let fgCount = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i]) fgCount++;
  if (analysis.isEmpty || fgCount === 0) return buildEmptyProxyCard(img, opts);

  const layers = clamp(Math.round(opts.layers ?? 4), 2, 8);
  const depth = Math.max(0.04, opts.depthScale * 1.15);
  const stepZ = depth / Math.max(1, layers - 1);
  // Guarantee slabs can never interpenetrate or Z-fight even at layers=8, low depthScale
  const thick = Math.min(Math.max(0.012, opts.thickness * 0.25), stepZ * 0.44);
  const { halfW, halfH } = spanScale(w, h, opts.srcAspect);
  const cw = (2 * halfW) / w;
  const ch = (2 * halfH) / h;
  const xAt = (x) => -halfW + x * cw;
  const yAt = (y) => halfH - y * ch;
  const b = makeVertexBuf();

  const layerMap = new Int32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    layerMap[i] = mask[i] ? Math.min(layers - 1, Math.floor(hm[i] * layers)) : -1;
  }
  const zTopOf = (ly) => (ly - (layers - 1) * 0.5) * stepZ + thick;
  const zBase = -((layers - 1) * 0.5) * stepZ - thick;

  // Greedy-merged front/back strata quads keyed by (layer, quantized RGB)
  emitGreedyRects(w, h, (x, y) => {
    const i = y * w + x;
    const ly = layerMap[i];
    if (ly < 0) return -1;
    const o = i * 4;
    return (ly << 9) | ((data[o] >> 5) << 6) | ((data[o + 1] >> 5) << 3) | (data[o + 2] >> 5);
  }, (x0, y0, x1, y1, key) => {
    const ly = key >> 9;
    const zF = zTopOf(ly);
    const zB = zBase;
    const [r, g, bl] = avgRectColor(data, w, x0, y0, x1, y1);
    addQuadUV(b, xAt(x0), yAt(y0), zF, x0 / w, y0 / h, xAt(x0), yAt(y1), zF, x0 / w, y1 / h, xAt(x1), yAt(y1), zF, x1 / w, y1 / h, xAt(x1), yAt(y0), zF, x1 / w, y0 / h, 0, 0, 1, r, g, bl);
    addQuadUV(b, xAt(x1), yAt(y0), zB, x1 / w, y0 / h, xAt(x1), yAt(y1), zB, x1 / w, y1 / h, xAt(x0), yAt(y1), zB, x0 / w, y1 / h, xAt(x0), yAt(y0), zB, x0 / w, y0 / h, 0, 0, -1, r * 0.65, g * 0.65, bl * 0.65);
  });

  // Solid connected risers down to lower neighbor layer (zero see-through cracks when orbiting!)
  const layerAt = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? -1 : layerMap[y * w + x];
  const uHalf = 0.5 / w, vHalf = 0.5 / h;
  for (let y = 0; y < h; y++) {
    const vc = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const ly = layerMap[i];
      if (ly < 0) continue;
      const zF = zTopOf(ly);
      const uc = (x + 0.5) / w;
      const o = i * 4;
      const sr = (data[o] / 255) * 0.80, sg = (data[o + 1] / 255) * 0.80, sb = (data[o + 2] / 255) * 0.80;

      const bridge = (nx, ny, emit) => {
        const nl = layerAt(nx, ny);
        if (nl >= ly) return;
        const zb = nl < 0 ? zBase : zTopOf(nl);
        emit(zb, zF);
      };
      bridge(x - 1, y, (za, zb) => addSideWallUV(b, xAt(x), yAt(y), za, uc, vc - vHalf, xAt(x), yAt(y + 1), za, uc, vc + vHalf, xAt(x), yAt(y + 1), zb, uc + uHalf, vc + vHalf, xAt(x), yAt(y), zb, uc + uHalf, vc - vHalf, -1, 0, 0, sr, sg, sb));
      bridge(x + 1, y, (za, zb) => addSideWallUV(b, xAt(x + 1), yAt(y), zb, uc, vc - vHalf, xAt(x + 1), yAt(y + 1), zb, uc, vc + vHalf, xAt(x + 1), yAt(y + 1), za, uc - uHalf, vc + vHalf, xAt(x + 1), yAt(y), za, uc - uHalf, vc - vHalf, 1, 0, 0, sr, sg, sb));
      bridge(x, y - 1, (za, zb) => addSideWallUV(b, xAt(x), yAt(y), za, uc - uHalf, vc, xAt(x), yAt(y), zb, uc - uHalf, vc + vHalf, xAt(x + 1), yAt(y), zb, uc + uHalf, vc + vHalf, xAt(x + 1), yAt(y), za, uc + uHalf, vc, 0, 1, 0, sr, sg, sb));
      bridge(x, y + 1, (za, zb) => addSideWallUV(b, xAt(x), yAt(y + 1), zb, uc - uHalf, vc, xAt(x), yAt(y + 1), za, uc - uHalf, vc - vHalf, xAt(x + 1), yAt(y + 1), za, uc + uHalf, vc - vHalf, xAt(x + 1), yAt(y + 1), zb, uc + uHalf, vc, 0, -1, 0, sr, sg, sb));
    }
  }

  return finalizeMesh(b, null);
}

// ---------------------------------------------------------------------------
// 4. Voxel: Greedy-merged top & color-keyed bottom caps + exact xAt/yAt walls
// ---------------------------------------------------------------------------
function buildVoxelMesh(img, analysis, opts) {
  const maxVox = 48;
  const srcAspect = opts.srcAspect ?? (img.width / Math.max(1, img.height));
  let vImg = img, vAna = analysis;
  if (Math.max(img.width, img.height) > maxVox) {
    const scale = maxVox / Math.max(img.width, img.height);
    vImg = resampleRGBA(img, Math.max(1, Math.round(img.width * scale)), Math.max(1, Math.round(img.height * scale)));
    vAna = analyzeImage(vImg, { ...opts, smoothPasses: 0 });
  }
  const w = vImg.width, h = vImg.height, data = vImg.data, mask = vAna.mask, hm = vAna.heightMap;
  let fgCount = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i]) fgCount++;
  if (vAna.isEmpty || fgCount === 0) return buildEmptyProxyCard(img, opts);

  const { halfW, halfH } = spanScale(w, h, srcAspect);
  const cw = (2 * halfW) / w;
  const ch = (2 * halfH) / h;
  const xAt = (x) => -halfW + x * cw;
  const yAt = (y) => halfH - y * ch;
  const baseT = Math.max(Math.min(cw, ch) * 0.8, Math.max(0.01, opts.thickness));
  const levels = 8;
  const b = makeVertexBuf();

  const qMap = new Int32Array(w * h);
  for (let i = 0; i < w * h; i++) qMap[i] = mask[i] ? Math.round(hm[i] * levels) : -1;
  const zTopOfLv = (lv) => baseT * 0.5 + (lv / levels) * Math.max(0, opts.depthScale) * 1.1;
  const zBot = -baseT * 0.5;

  // Greedy-merged top caps keyed by (heightLevel, quantized RGB)
  emitGreedyRects(w, h, (x, y) => {
    const i = y * w + x;
    const lv = qMap[i];
    if (lv < 0) return -1;
    const o = i * 4;
    return (lv << 9) | ((data[o] >> 5) << 6) | ((data[o + 1] >> 5) << 3) | (data[o + 2] >> 5);
  }, (x0, y0, x1, y1, key) => {
    const zT = zTopOfLv(key >> 9);
    const [r, g, bl] = avgRectColor(data, w, x0, y0, x1, y1);
    addQuadUV(b, xAt(x0), yAt(y0), zT, x0 / w, y0 / h, xAt(x0), yAt(y1), zT, x0 / w, y1 / h, xAt(x1), yAt(y1), zT, x1 / w, y1 / h, xAt(x1), yAt(y0), zT, x1 / w, y0 / h, 0, 0, 1, r, g, bl);
  });

  // Greedy-merged bottom caps keyed by quantized RGB so untextured undersides stay crisp!
  emitGreedyRects(w, h, (x, y) => {
    const i = y * w + x;
    if (qMap[i] < 0) return -1;
    const o = i * 4;
    return ((data[o] >> 5) << 6) | ((data[o + 1] >> 5) << 3) | (data[o + 2] >> 5);
  }, (x0, y0, x1, y1) => {
    const [r, g, bl] = avgRectColor(data, w, x0, y0, x1, y1);
    addQuadUV(b, xAt(x1), yAt(y0), zBot, x1 / w, y0 / h, xAt(x1), yAt(y1), zBot, x1 / w, y1 / h, xAt(x0), yAt(y1), zBot, x0 / w, y1 / h, xAt(x0), yAt(y0), zBot, x0 / w, y0 / h, 0, 0, -1, r * 0.55, g * 0.55, bl * 0.55);
  });

  const zTopAt = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return -1e9;
    const lv = qMap[y * w + x];
    return lv < 0 ? -1e9 : zTopOfLv(lv);
  };
  const uHalf = 0.5 / w, vHalf = 0.5 / h;
  for (let y = 0; y < h; y++) {
    const vc = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const lv = qMap[i];
      if (lv < 0) continue;
      const uc = (x + 0.5) / w;
      const zT = zTopOfLv(lv);
      const o = i * 4;
      const r = data[o] / 255, g = data[o + 1] / 255, bl = data[o + 2] / 255;

      const nL = zTopAt(x - 1, y);
      if (nL < zT - 1e-4) addSideWallUV(b, xAt(x), yAt(y), Math.max(zBot, nL), uc, vc - vHalf, xAt(x), yAt(y + 1), Math.max(zBot, nL), uc, vc + vHalf, xAt(x), yAt(y + 1), zT, uc + uHalf, vc + vHalf, xAt(x), yAt(y), zT, uc + uHalf, vc - vHalf, -1, 0, 0, r * 0.78, g * 0.78, bl * 0.78);
      const nR = zTopAt(x + 1, y);
      if (nR < zT - 1e-4) addSideWallUV(b, xAt(x + 1), yAt(y), zT, uc, vc - vHalf, xAt(x + 1), yAt(y + 1), zT, uc, vc + vHalf, xAt(x + 1), yAt(y + 1), Math.max(zBot, nR), uc - uHalf, vc + vHalf, xAt(x + 1), yAt(y), Math.max(zBot, nR), uc - uHalf, vc - vHalf, 1, 0, 0, r * 0.88, g * 0.88, bl * 0.88);
      const nU = zTopAt(x, y - 1);
      if (nU < zT - 1e-4) addSideWallUV(b, xAt(x), yAt(y), Math.max(zBot, nU), uc - uHalf, vc, xAt(x), yAt(y), zT, uc - uHalf, vc + vHalf, xAt(x + 1), yAt(y), zT, uc + uHalf, vc + vHalf, xAt(x + 1), yAt(y), Math.max(zBot, nU), uc + uHalf, vc, 0, 1, 0, r * 0.94, g * 0.94, bl * 0.94);
      const nD = zTopAt(x, y + 1);
      if (nD < zT - 1e-4) addSideWallUV(b, xAt(x), yAt(y + 1), zT, uc - uHalf, vc, xAt(x), yAt(y + 1), Math.max(zBot, nD), uc - uHalf, vc - vHalf, xAt(x + 1), yAt(y + 1), Math.max(zBot, nD), uc + uHalf, vc - vHalf, xAt(x + 1), yAt(y + 1), zT, uc + uHalf, vc, 0, -1, 0, r * 0.70, g * 0.70, bl * 0.70);
    }
  }

  return finalizeMesh(b, null);
}

// ---------------------------------------------------------------------------
// 5. PBR Card: Ultra-low-tri 12-triangle textured slab
// ---------------------------------------------------------------------------
function buildPbrCardMesh(img, _analysis, opts) {
  const { halfW, halfH } = spanScale(img.width, img.height, opts.srcAspect);
  const halfT = Math.max(0.015, opts.thickness * 0.5);
  const b = makeVertexBuf();
  const c = 0.94, e = 0.35;
  addQuadUV(b, -halfW, halfH, halfT, 0, 0, -halfW, -halfH, halfT, 0, 1, halfW, -halfH, halfT, 1, 1, halfW, halfH, halfT, 1, 0, 0, 0, 1, 1, 1, 1);
  addQuadUV(b, halfW, halfH, -halfT, 1, 0, halfW, -halfH, -halfT, 1, 1, -halfW, -halfH, -halfT, 0, 1, -halfW, halfH, -halfT, 0, 0, 0, 0, -1, c, c, c);
  addSideWallUV(b, -halfW, halfH, -halfT, 0, 0, -halfW, -halfH, -halfT, 0, 1, -halfW, -halfH, halfT, 0.02, 1, -halfW, halfH, halfT, 0.02, 0, -1, 0, 0, e, e, e);
  addSideWallUV(b, halfW, halfH, halfT, 0.98, 0, halfW, -halfH, halfT, 0.98, 1, halfW, -halfH, -halfT, 1, 1, halfW, halfH, -halfT, 1, 0, 1, 0, 0, e, e, e);
  addSideWallUV(b, -halfW, halfH, -halfT, 0, 0, -halfW, halfH, halfT, 0, 0.02, halfW, halfH, halfT, 1, 0.02, halfW, halfH, -halfT, 1, 0, 0, 1, 0, e, e, e);
  addSideWallUV(b, -halfW, -halfH, halfT, 0, 0.98, -halfW, -halfH, -halfT, 0, 1, halfW, -halfH, -halfT, 1, 1, halfW, -halfH, halfT, 1, 0.98, 0, -1, 0, e, e, e);
  return finalizeMesh(b, null);
}

// ---------------------------------------------------------------------------
// OCP/LSP Mesh Strategy Registry
// ---------------------------------------------------------------------------
function validateStrategy(item) {
  if (typeof item.label !== 'string' || !item.label.trim()) {
    throw new TypeError(`[meshStrategy] "${item.id}" requires non-empty string label`);
  }
  if (typeof item.build !== 'function') {
    throw new TypeError(`[meshStrategy] "${item.id}" requires build(image, analysis, opts) function`);
  }
}

export const meshStrategyRegistry = createRegistry('meshStrategy', validateStrategy);

meshStrategyRegistry
  .register({ id: 'relief', label: 'Relief', defaultSegmentBackground: false, build: buildReliefMesh })
  .register({ id: 'extrude', label: 'Extrude', defaultSegmentBackground: true, build: buildExtrudeMesh })
  .register({ id: 'depth-layers', label: 'Layers', defaultSegmentBackground: false, build: buildDepthLayersMesh })
  .register({ id: 'voxel', label: 'Voxel', defaultSegmentBackground: true, build: buildVoxelMesh })
  .register({ id: 'pbr-card', label: 'Card', defaultSegmentBackground: false, build: buildPbrCardMesh })
  .register({ id: 'holostack', label: 'HoloStack 360°', defaultSegmentBackground: true, build: buildHoloStackMesh })
  .register({ id: 'voxel-tomo', label: 'Voxel-Tomo 3D', defaultSegmentBackground: true, build: buildVoxelTomoMesh })
  .register({ id: 'articulated', label: 'RigMesh 3D', defaultSegmentBackground: true, build: buildArticulatedRigMesh });

export const IMG_TO_VAEKTOR_MODES = meshStrategyRegistry.ids();

export function registerMeshStrategy(strategy) {
  return meshStrategyRegistry.register(strategy);
}

export function listMeshStrategies() {
  return meshStrategyRegistry.list();
}

export function buildImageMesh(image, analysis, opts = {}, registry = meshStrategyRegistry) {
  const mode = opts.mode || 'relief';
  const strategy = registry.get(mode) ?? registry.get('relief');
  if (!strategy) throw new RangeError(`Unknown mesh strategy "${mode}" and no fallback "relief" registered`);
  return strategy.build(image, analysis, opts);
}
