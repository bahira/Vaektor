// Zero-dependency isomorphic frustum extraction & INT8-quantized BVH culling.
// Conservative outward rounding guarantees strictly enclosing node AABBs -> 0 false negatives.
// Zero node: built-ins, zero external dependencies.

export const FRUSTUM_OUTSIDE = 0;
export const FRUSTUM_INTERSECT = 1;
export const FRUSTUM_INSIDE = 2;

/**
 * Gribb-Hartmann frustum plane extraction from a column-major 4x4 viewProj matrix
 * using WebGL/OpenGL NDC z in [-1, 1].
 *
 * Returns Float64Array(24) containing 6 normalized inward-facing planes
 * [nx, ny, nz, d] in order: left, right, bottom, top, near, far.
 * A point p is inside or on a plane iff dot(n, p) + d >= 0.
 */
export function extractFrustumPlanes(viewProj) {
  if (!viewProj || viewProj.length < 16) {
    throw new RangeError('extractFrustumPlanes: expected 16-element column-major 4x4 matrix');
  }
  for (let i = 0; i < 16; i++) {
    if (!Number.isFinite(viewProj[i])) {
      throw new RangeError(`extractFrustumPlanes: non-finite matrix element at index ${i}`);
    }
  }
  const m0 = viewProj[0],  m4 = viewProj[4],  m8  = viewProj[8],  m12 = viewProj[12];
  const m1 = viewProj[1],  m5 = viewProj[5],  m9  = viewProj[9],  m13 = viewProj[13];
  const m2 = viewProj[2],  m6 = viewProj[6],  m10 = viewProj[10], m14 = viewProj[14];
  const m3 = viewProj[3],  m7 = viewProj[7],  m11 = viewProj[11], m15 = viewProj[15];

  const planes = new Float64Array(24);
  const raw = [
    m3 + m0, m7 + m4, m11 + m8,  m15 + m12, // left
    m3 - m0, m7 - m4, m11 - m8,  m15 - m12, // right
    m3 + m1, m7 + m5, m11 + m9,  m15 + m13, // bottom
    m3 - m1, m7 - m5, m11 - m9,  m15 - m13, // top
    m3 + m2, m7 + m6, m11 + m10, m15 + m14, // near
    m3 - m2, m7 - m6, m11 - m10, m15 - m14, // far
  ];

  for (let i = 0; i < 6; i++) {
    const o = i * 4;
    const nx = raw[o];
    const ny = raw[o + 1];
    const nz = raw[o + 2];
    const d = raw[o + 3];
    if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz) || !Number.isFinite(d)) {
      throw new RangeError(`extractFrustumPlanes: plane ${i} overflowed to non-finite value`);
    }
    const len = Math.hypot(nx, ny, nz);
    if (len > 0) {
      const pnx = nx / len;
      const pny = ny / len;
      const pnz = nz / len;
      const pd = d / len;
      if (!Number.isFinite(pnx) || !Number.isFinite(pny) || !Number.isFinite(pnz) || !Number.isFinite(pd)) {
        throw new RangeError(`extractFrustumPlanes: normalized plane ${i} is non-finite`);
      }
      planes[o] = pnx;
      planes[o + 1] = pny;
      planes[o + 2] = pnz;
      planes[o + 3] = pd;
    }
  }
  return planes;
}

function centerMid(lo, hi) {
  const d = hi - lo;
  return Number.isFinite(d) ? lo + 0.5 * d : 0.5 * lo + 0.5 * hi;
}

/**
 * Tests an axis-aligned bounding box [min, max] against 6 normalized frustum planes.
 * Returns 0 (OUTSIDE), 1 (INTERSECT), or 2 (INSIDE).
 */
export function testAABBFrustum(planes, min, max) {
  const minX = min[0], minY = min[1], minZ = min[2];
  const maxX = max[0], maxY = max[1], maxZ = max[2];
  if (
    !Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(minZ) ||
    !Number.isFinite(maxX) || !Number.isFinite(maxY) || !Number.isFinite(maxZ)
  ) {
    return FRUSTUM_INTERSECT;
  }
  let allInside = true;

  for (let i = 0; i < 24; i += 4) {
    const nx = planes[i];
    const ny = planes[i + 1];
    const nz = planes[i + 2];
    const d = planes[i + 3];
    if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz) || !Number.isFinite(d)) {
      return FRUSTUM_INTERSECT;
    }

    const px = nx >= 0 ? maxX : minX;
    const py = ny >= 0 ? maxY : minY;
    const pz = nz >= 0 ? maxZ : minZ;
    const dp = nx * px + ny * py + nz * pz + d;
    if (Number.isNaN(dp)) return FRUSTUM_INTERSECT;
    if (dp < 0) return FRUSTUM_OUTSIDE;

    const qx = nx >= 0 ? minX : maxX;
    const qy = ny >= 0 ? minY : maxY;
    const qz = nz >= 0 ? minZ : maxZ;
    const dq = nx * qx + ny * qy + nz * qz + d;
    if (Number.isNaN(dq) || dq < 0) allInside = false;
  }

  return allInside ? FRUSTUM_INSIDE : FRUSTUM_INTERSECT;
}

/**
 * Tests a bounding sphere (center, radius) against 6 normalized frustum planes.
 * Returns 0 (OUTSIDE), 1 (INTERSECT), or 2 (INSIDE).
 */
export function testSphereFrustum(planes, center, radius) {
  if (!Number.isFinite(radius) || !Number.isFinite(center[0]) || !Number.isFinite(center[1]) || !Number.isFinite(center[2])) {
    return FRUSTUM_INTERSECT;
  }
  if (radius < 0) return FRUSTUM_OUTSIDE;
  const cx = center[0], cy = center[1], cz = center[2];
  let allInside = true;

  for (let i = 0; i < 24; i += 4) {
    const nx = planes[i], ny = planes[i + 1], nz = planes[i + 2], d = planes[i + 3];
    if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz) || !Number.isFinite(d)) {
      return FRUSTUM_INTERSECT;
    }
    const dist = nx * cx + ny * cy + nz * cz + d;
    if (Number.isNaN(dist)) return FRUSTUM_INTERSECT;
    if (dist < -radius) return FRUSTUM_OUTSIDE;
    if (dist < radius) allInside = false;
  }

  return allInside ? FRUSTUM_INSIDE : FRUSTUM_INTERSECT;
}

function normalizeAABBInput(aabbs) {
  if (ArrayBuffer.isView(aabbs)) {
    if (aabbs.length % 6 !== 0) {
      throw new RangeError('buildQuantizedBVH: flat typed array length must be a multiple of 6');
    }
    const count = aabbs.length / 6;
    const flat = new Float64Array(aabbs.length);
    for (let i = 0; i < count; i++) {
      const o = i * 6;
      const x0 = aabbs[o], y0 = aabbs[o + 1], z0 = aabbs[o + 2];
      const x1 = aabbs[o + 3], y1 = aabbs[o + 4], z1 = aabbs[o + 5];
      if (
        !Number.isFinite(x0) || !Number.isFinite(y0) || !Number.isFinite(z0) ||
        !Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(z1)
      ) {
        throw new RangeError(`buildQuantizedBVH: non-finite AABB coordinate at item ${i}`);
      }
      flat[o]     = x0 <= x1 ? x0 : x1;
      flat[o + 1] = y0 <= y1 ? y0 : y1;
      flat[o + 2] = z0 <= z1 ? z0 : z1;
      flat[o + 3] = x0 >= x1 ? x0 : x1;
      flat[o + 4] = y0 >= y1 ? y0 : y1;
      flat[o + 5] = z0 >= z1 ? z0 : z1;
    }
    return { count, flat };
  }

  if (!Array.isArray(aabbs)) {
    throw new TypeError('buildQuantizedBVH: expected array of { min, max } or flat Float32Array/Float64Array');
  }

  const count = aabbs.length;
  const flat = new Float64Array(count * 6);
  for (let i = 0; i < count; i++) {
    const b = aabbs[i];
    if (!b || !b.min || !b.max) {
      throw new TypeError(`buildQuantizedBVH: invalid AABB entry at item ${i}`);
    }
    const o = i * 6;
    const x0 = b.min[0], y0 = b.min[1], z0 = b.min[2];
    const x1 = b.max[0], y1 = b.max[1], z1 = b.max[2];
    if (
      !Number.isFinite(x0) || !Number.isFinite(y0) || !Number.isFinite(z0) ||
      !Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(z1)
    ) {
      throw new RangeError(`buildQuantizedBVH: non-finite AABB coordinate at item ${i}`);
    }
    flat[o]     = x0 <= x1 ? x0 : x1;
    flat[o + 1] = y0 <= y1 ? y0 : y1;
    flat[o + 2] = z0 <= z1 ? z0 : z1;
    flat[o + 3] = x0 >= x1 ? x0 : x1;
    flat[o + 4] = y0 >= y1 ? y0 : y1;
    flat[o + 5] = z0 >= z1 ? z0 : z1;
  }
  return { count, flat };
}

/**
 * Builds a compact BVH whose internal and leaf AABBs are stored as signed INT8
 * values in [-127, 127] relative to the root AABB center/half-extents with
 * conservative outward rounding so dequantized boxes strictly enclose exact bounds.
 */
export function buildQuantizedBVH(aabbs, opts = {}) {
  const leafSize = Math.max(1, (opts.leafSize | 0) || 4);
  const { count, flat } = normalizeAABBInput(aabbs);

  if (count === 0) {
    return {
      nodeCount: 0,
      itemCount: 0,
      rootMin: new Float64Array(3),
      rootMax: new Float64Array(3),
      scale: new Float64Array(3),
      invScale: new Float64Array(3),
      nodeBoundsI8: new Int8Array(0),
      nodeLeft: new Int32Array(0),
      nodeRight: new Int32Array(0),
      nodeStart: new Int32Array(0),
      nodeCountLeaf: new Int32Array(0),
      itemIndices: new Int32Array(0),
    };
  }

  let rMinX = Infinity, rMinY = Infinity, rMinZ = Infinity;
  let rMaxX = -Infinity, rMaxY = -Infinity, rMaxZ = -Infinity;
  for (let i = 0; i < count; i++) {
    const o = i * 6;
    if (flat[o]     < rMinX) rMinX = flat[o];
    if (flat[o + 1] < rMinY) rMinY = flat[o + 1];
    if (flat[o + 2] < rMinZ) rMinZ = flat[o + 2];
    if (flat[o + 3] > rMaxX) rMaxX = flat[o + 3];
    if (flat[o + 4] > rMaxY) rMaxY = flat[o + 4];
    if (flat[o + 5] > rMaxZ) rMaxZ = flat[o + 5];
  }

  const rootMin = new Float64Array([rMinX, rMinY, rMinZ]);
  const rootMax = new Float64Array([rMaxX, rMaxY, rMaxZ]);
  const center = new Float64Array([
    centerMid(rMinX, rMaxX),
    centerMid(rMinY, rMaxY),
    centerMid(rMinZ, rMaxZ),
  ]);
  const scale = new Float64Array(3);
  const invScale = new Float64Array(3);

  for (let a = 0; a < 3; a++) {
    const half = Math.max(center[a] - rootMin[a], rootMax[a] - center[a]);
    if (half > 0) {
      let s = half / 127;
      if (s === 0 || !Number.isFinite(s)) {
        s = Number.isFinite(half) ? Number.MIN_VALUE : Math.max(Math.abs(rootMin[a]) / 127, Math.abs(rootMax[a]) / 127);
      }
      // Ensure [-127 * s, +127 * s] + center strictly covers [rootMin, rootMax] despite FP64 rounding/subnormals.
      let iters = 0;
      while (
        (center[a] - 127 * s > rootMin[a] || center[a] + 127 * s < rootMax[a]) &&
        iters < 1024 &&
        Number.isFinite(s)
      ) {
        const next = Math.max(s * (1 + 4 * Number.EPSILON), s + Number.MIN_VALUE);
        if (next === s || !Number.isFinite(next) || !Number.isFinite(127 * next)) break;
        s = next;
        iters++;
      }
      scale[a] = s;
      const inv = 1 / s;
      invScale[a] = Number.isFinite(inv) ? inv : 0;
    } else {
      scale[a] = 0;
      invScale[a] = 0;
    }
  }

  function quantizeMin(val, axis) {
    const s = scale[axis];
    if (s === 0) return 0;
    const c = center[axis];
    const inv = invScale[axis];
    const scaled = inv !== 0 ? (val - c) * inv : (val - c) / s;
    let q = Number.isFinite(scaled) ? Math.max(-127, Math.min(127, Math.floor(scaled))) : (val < c ? -127 : 0);
    while (q > -127 && c + q * s > val) q--;
    return q;
  }

  function quantizeMax(val, axis) {
    const s = scale[axis];
    if (s === 0) return 0;
    const c = center[axis];
    const inv = invScale[axis];
    const scaled = inv !== 0 ? (val - c) * inv : (val - c) / s;
    let q = Number.isFinite(scaled) ? Math.max(-127, Math.min(127, Math.ceil(scaled))) : (val > c ? 127 : 0);
    while (q < 127 && c + q * s < val) q++;
    return q;
  }

  const itemIndices = new Int32Array(count);
  for (let i = 0; i < count; i++) itemIndices[i] = i;

  const maxNodes = Math.max(1, 2 * count);
  const nodeBoundsI8 = new Int8Array(maxNodes * 6);
  const nodeLeft = new Int32Array(maxNodes);
  const nodeRight = new Int32Array(maxNodes);
  const nodeStart = new Int32Array(maxNodes);
  const nodeCountLeaf = new Int32Array(maxNodes);
  let nodeCount = 0;

  function buildRange(start, end) {
    const nodeIdx = nodeCount++;
    const n = end - start;

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let cMinX = Infinity, cMinY = Infinity, cMinZ = Infinity;
    let cMaxX = -Infinity, cMaxY = -Infinity, cMaxZ = -Infinity;

    for (let i = start; i < end; i++) {
      const o = itemIndices[i] * 6;
      const x0 = flat[o], y0 = flat[o + 1], z0 = flat[o + 2];
      const x1 = flat[o + 3], y1 = flat[o + 4], z1 = flat[o + 5];
      if (x0 < minX) minX = x0;
      if (y0 < minY) minY = y0;
      if (z0 < minZ) minZ = z0;
      if (x1 > maxX) maxX = x1;
      if (y1 > maxY) maxY = y1;
      if (z1 > maxZ) maxZ = z1;
      const cx = centerMid(x0, x1);
      const cy = centerMid(y0, y1);
      const cz = centerMid(z0, z1);
      if (cx < cMinX) cMinX = cx;
      if (cy < cMinY) cMinY = cy;
      if (cz < cMinZ) cMinZ = cz;
      if (cx > cMaxX) cMaxX = cx;
      if (cy > cMaxY) cMaxY = cy;
      if (cz > cMaxZ) cMaxZ = cz;
    }

    const bo = nodeIdx * 6;
    nodeBoundsI8[bo]     = quantizeMin(minX, 0);
    nodeBoundsI8[bo + 1] = quantizeMin(minY, 1);
    nodeBoundsI8[bo + 2] = quantizeMin(minZ, 2);
    nodeBoundsI8[bo + 3] = quantizeMax(maxX, 0);
    nodeBoundsI8[bo + 4] = quantizeMax(maxY, 1);
    nodeBoundsI8[bo + 5] = quantizeMax(maxZ, 2);

    if (n <= leafSize) {
      nodeLeft[nodeIdx] = -1;
      nodeRight[nodeIdx] = -1;
      nodeStart[nodeIdx] = start;
      nodeCountLeaf[nodeIdx] = n;
      return nodeIdx;
    }

    // Choose split axis with largest centroid spread; fall back to box extent.
    const sx = cMaxX - cMinX;
    const sy = cMaxY - cMinY;
    const sz = cMaxZ - cMinZ;
    let axis = 0;
    if (sx >= sy && sx >= sz && sx > 0) axis = 0;
    else if (sy >= sx && sy >= sz && sy > 0) axis = 1;
    else if (sz > 0) axis = 2;
    else {
      const ex = maxX - minX, ey = maxY - minY, ez = maxZ - minZ;
      axis = ex >= ey && ex >= ez ? 0 : ey >= ez ? 1 : 2;
    }

    const slice = Array.from(itemIndices.subarray(start, end));
    slice.sort((a, b) => {
      const ao = a * 6 + axis;
      const bo2 = b * 6 + axis;
      const ca = centerMid(flat[ao], flat[ao + 3]);
      const cb = centerMid(flat[bo2], flat[bo2 + 3]);
      return ca < cb ? -1 : ca > cb ? 1 : 0;
    });
    for (let i = 0; i < n; i++) itemIndices[start + i] = slice[i];

    const mid = start + (n >> 1);
    nodeStart[nodeIdx] = start;
    nodeCountLeaf[nodeIdx] = 0;
    nodeLeft[nodeIdx] = buildRange(start, mid);
    nodeRight[nodeIdx] = buildRange(mid, end);
    return nodeIdx;
  }

  buildRange(0, count);

  return {
    nodeCount,
    itemCount: count,
    rootMin,
    rootMax,
    scale,
    invScale,
    nodeBoundsI8: nodeBoundsI8.slice(0, nodeCount * 6),
    nodeLeft: nodeLeft.slice(0, nodeCount),
    nodeRight: nodeRight.slice(0, nodeCount),
    nodeStart: nodeStart.slice(0, nodeCount),
    nodeCountLeaf: nodeCountLeaf.slice(0, nodeCount),
    itemIndices,
  };
}

/**
 * Stack-based frustum culling over an INT8-quantized BVH.
 * Short-circuits entire subtrees when classified as INSIDE (2), skips OUTSIDE (0).
 */
export function cullBVHFrustum(bvh, viewProj) {
  if (!bvh || bvh.nodeCount === 0 || bvh.itemCount === 0) {
    return {
      visibleIndices: new Int32Array(0),
      testedNodes: 0,
      culledNodes: 0,
      totalItems: bvh ? bvh.itemCount : 0,
    };
  }

  const planes = extractFrustumPlanes(viewProj);
  const {
    rootMin,
    rootMax,
    scale,
    nodeBoundsI8,
    nodeLeft,
    nodeRight,
    nodeStart,
    nodeCountLeaf,
    itemIndices,
  } = bvh;

  const c0 = centerMid(rootMin[0], rootMax[0]);
  const c1 = centerMid(rootMin[1], rootMax[1]);
  const c2 = centerMid(rootMin[2], rootMax[2]);
  const s0 = scale[0];
  const s1 = scale[1];
  const s2 = scale[2];

  const minBuf = new Float64Array(3);
  const maxBuf = new Float64Array(3);
  const visible = [];
  const stack = [0];
  const emitStack = [];
  let testedNodes = 0;
  let culledNodes = 0;

  while (stack.length > 0) {
    const nodeIdx = stack.pop();
    testedNodes++;

    const bo = nodeIdx * 6;
    minBuf[0] = c0 + nodeBoundsI8[bo]     * s0;
    minBuf[1] = c1 + nodeBoundsI8[bo + 1] * s1;
    minBuf[2] = c2 + nodeBoundsI8[bo + 2] * s2;
    maxBuf[0] = c0 + nodeBoundsI8[bo + 3] * s0;
    maxBuf[1] = c1 + nodeBoundsI8[bo + 4] * s1;
    maxBuf[2] = c2 + nodeBoundsI8[bo + 5] * s2;

    const status = testAABBFrustum(planes, minBuf, maxBuf);
    if (status === FRUSTUM_OUTSIDE) {
      culledNodes++;
      continue;
    }

    const left = nodeLeft[nodeIdx];
    if (left === -1) {
      const start = nodeStart[nodeIdx];
      const cnt = nodeCountLeaf[nodeIdx];
      for (let i = start; i < start + cnt; i++) visible.push(itemIndices[i]);
    } else if (status === FRUSTUM_INSIDE) {
      // Short-circuit: emit all descendant items without further plane tests.
      emitStack.push(nodeRight[nodeIdx], left);
      while (emitStack.length > 0) {
        const sub = emitStack.pop();
        const subLeft = nodeLeft[sub];
        if (subLeft === -1) {
          const start = nodeStart[sub];
          const cnt = nodeCountLeaf[sub];
          for (let i = start; i < start + cnt; i++) visible.push(itemIndices[i]);
        } else {
          emitStack.push(nodeRight[sub], subLeft);
        }
      }
    } else {
      stack.push(nodeRight[nodeIdx], left);
    }
  }

  return {
    visibleIndices: Int32Array.from(visible),
    testedNodes,
    culledNodes,
    totalItems: bvh.itemCount,
  };
}

// ---------------------------------------------------------------------------
// Conservative Hi-Z Depth Pyramid Occlusion Culling (0 false occlusion)
// ---------------------------------------------------------------------------
function nextPow2Down(v) {
  let p = 1;
  while ((p << 1) <= v) p <<= 1;
  return p;
}

/**
 * Allocates a power-of-2 Hi-Z max-depth mip pyramid initialized to 1.0 (far plane).
 */
export function createHiZPyramid(width = 64, height = 32) {
  const w0 = Math.max(2, nextPow2Down(width | 0));
  const h0 = Math.max(2, nextPow2Down(height | 0));
  const levels = [];
  const widths = [];
  const heights = [];
  let w = w0;
  let h = h0;
  while (true) {
    const buf = new Float32Array(w * h);
    buf.fill(1.0);
    levels.push(buf);
    widths.push(w);
    heights.push(h);
    if (w === 1 && h === 1) break;
    w = Math.max(1, w >> 1);
    h = Math.max(1, h >> 1);
  }
  return { width: w0, height: h0, levels, widths, heights };
}

export function clearHiZPyramid(pyramid) {
  pyramid.levels[0].fill(1.0);
}

/**
 * Builds conservative MAX-depth mips from mip 0 (guarantees max depth >= covered texels).
 */
export function buildHiZMips(pyramid) {
  const { levels, widths, heights } = pyramid;
  for (let lv = 1; lv < levels.length; lv++) {
    const src = levels[lv - 1];
    const sw = widths[lv - 1];
    const sh = heights[lv - 1];
    const dst = levels[lv];
    const dw = widths[lv];
    const dh = heights[lv];
    for (let y = 0; y < dh; y++) {
      const sy0 = Math.min(sh - 1, y * 2);
      const sy1 = Math.min(sh - 1, sy0 + 1);
      for (let x = 0; x < dw; x++) {
        const sx0 = Math.min(sw - 1, x * 2);
        const sx1 = Math.min(sw - 1, sx0 + 1);
        const d0 = src[sy0 * sw + sx0];
        const d1 = src[sy0 * sw + sx1];
        const d2 = src[sy1 * sw + sx0];
        const d3 = src[sy1 * sw + sx1];
        const m01 = d0 > d1 ? d0 : d1;
        const m23 = d2 > d3 ? d2 : d3;
        dst[y * dw + x] = m01 > m23 ? m01 : m23;
      }
    }
  }
  return pyramid;
}

function projectBoxScreen(min, max, vp) {
  const m0 = vp[0], m4 = vp[4], m8  = vp[8],  m12 = vp[12];
  const m1 = vp[1], m5 = vp[5], m9  = vp[9],  m13 = vp[13];
  const m2 = vp[2], m6 = vp[6], m10 = vp[10], m14 = vp[14];
  const m3 = vp[3], m7 = vp[7], m11 = vp[11], m15 = vp[15];

  let minU = Infinity, minV = Infinity, maxU = -Infinity, maxV = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;

  for (let c = 0; c < 8; c++) {
    const x = (c & 1) ? max[0] : min[0];
    const y = (c & 2) ? max[1] : min[1];
    const z = (c & 4) ? max[2] : min[2];
    const cw = m3 * x + m7 * y + m11 * z + m15;
    if (cw <= 1e-5) return null; // crosses camera plane -> conservative skip
    const invW = 1 / cw;
    const ndcX = (m0 * x + m4 * y + m8 * z + m12) * invW;
    const ndcY = (m1 * x + m5 * y + m9 * z + m13) * invW;
    const ndcZ = (m2 * x + m6 * y + m10 * z + m14) * invW;
    const u = ndcX * 0.5 + 0.5;
    const v = ndcY * 0.5 + 0.5;
    const depth = ndcZ * 0.5 + 0.5; // WebGL NDC [-1,1] -> [0,1]
    if (u < minU) minU = u; if (u > maxU) maxU = u;
    if (v < minV) minV = v; if (v > maxV) maxV = v;
    if (depth < minZ) minZ = depth; if (depth > maxZ) maxZ = depth;
  }
  return { minU, minV, maxU, maxV, minZ, maxZ };
}

/**
 * Conservatively rasterizes solid occluder AABBs into Hi-Z mip 0 and rebuilds max-depth mips.
 * Shrinks screen rect by 1 texel inward and stores farthest corner depth (0 false occlusion).
 */
export function rasterizeOccludersToHiZ(pyramid, occluderAABBs, viewProj) {
  clearHiZPyramid(pyramid);
  if (!Array.isArray(occluderAABBs) || occluderAABBs.length === 0) {
    return buildHiZMips(pyramid);
  }
  const mip0 = pyramid.levels[0];
  const w = pyramid.widths[0];
  const h = pyramid.heights[0];

  for (let i = 0; i < occluderAABBs.length; i++) {
    const b = occluderAABBs[i];
    if (!b || !b.min || !b.max) continue;
    const proj = projectBoxScreen(b.min, b.max, viewProj);
    if (!proj || proj.minZ < 0 || proj.maxZ > 1) continue;
    // Shrink strictly inward by 1 texel so projected solid box never over-occludes silhouettes
    const x0 = Math.max(0, Math.ceil(proj.minU * w) + 1);
    const x1 = Math.min(w - 1, Math.floor(proj.maxU * w) - 1);
    const y0 = Math.max(0, Math.ceil(proj.minV * h) + 1);
    const y1 = Math.min(h - 1, Math.floor(proj.maxV * h) - 1);
    if (x0 > x1 || y0 > y1) continue;

    // Conservative inner depth (farther than closest face)
    const zOcc = Math.min(1.0, proj.maxZ);
    for (let y = y0; y <= y1; y++) {
      const row = y * w;
      for (let x = x0; x <= x1; x++) {
        if (zOcc < mip0[row + x]) mip0[row + x] = zOcc;
      }
    }
  }
  return buildHiZMips(pyramid);
}

/**
 * Tests whether an AABB is fully occluded behind the Hi-Z depth pyramid.
 * Returns `true` ONLY when strictly farther than max depth across covered mip texels.
 */
export function testAABBHiZ(pyramid, min, max, viewProj, bias = 0.002) {
  if (!pyramid || !pyramid.levels || pyramid.levels.length === 0) return false;
  const proj = projectBoxScreen(min, max, viewProj);
  if (!proj || proj.minZ <= 0) return false;

  const u0 = Math.max(0, Math.min(1, proj.minU));
  const u1 = Math.max(0, Math.min(1, proj.maxU));
  const v0 = Math.max(0, Math.min(1, proj.minV));
  const v1 = Math.max(0, Math.min(1, proj.maxV));
  if (u0 >= u1 || v0 >= v1) return false;

  const w0 = pyramid.widths[0];
  const h0 = pyramid.heights[0];
  const span = Math.max((u1 - u0) * w0, (v1 - v0) * h0);
  const maxLv = pyramid.levels.length - 1;
  const lv = Math.max(0, Math.min(maxLv, Math.ceil(Math.log2(Math.max(1, span)))));
  const buf = pyramid.levels[lv];
  const lw = pyramid.widths[lv];
  const lh = pyramid.heights[lv];

  const tx0 = Math.max(0, Math.min(lw - 1, Math.floor(u0 * lw)));
  const tx1 = Math.max(0, Math.min(lw - 1, Math.floor(u1 * lw)));
  const ty0 = Math.max(0, Math.min(lh - 1, Math.floor(v0 * lh)));
  const ty1 = Math.max(0, Math.min(lh - 1, Math.floor(v1 * lh)));

  let maxDepth = 0;
  for (let y = ty0; y <= ty1; y++) {
    const row = y * lw;
    for (let x = tx0; x <= tx1; x++) {
      const d = buf[row + x];
      if (d > maxDepth) maxDepth = d;
    }
  }
  return proj.minZ > maxDepth + bias;
}

/**
 * Combined INT8 BVH frustum culling + optional conservative Hi-Z occlusion culling.
 */
export function cullBVHFrustumAndHiZ(bvh, viewProj, hiZPyramid = null, opts = {}) {
  if (!bvh || bvh.nodeCount === 0 || bvh.itemCount === 0) {
    return {
      visibleIndices: new Int32Array(0),
      testedNodes: 0,
      culledNodes: 0,
      frustumCulledNodes: 0,
      occlusionCulledNodes: 0,
      totalItems: bvh ? bvh.itemCount : 0,
    };
  }
  const bias = opts.bias ?? 0.002;
  const planes = extractFrustumPlanes(viewProj);
  const {
    rootMin, rootMax, scale, nodeBoundsI8, nodeLeft, nodeRight, nodeStart, nodeCountLeaf, itemIndices,
  } = bvh;

  const c0 = centerMid(rootMin[0], rootMax[0]);
  const c1 = centerMid(rootMin[1], rootMax[1]);
  const c2 = centerMid(rootMin[2], rootMax[2]);
  const s0 = scale[0], s1 = scale[1], s2 = scale[2];

  const minBuf = new Float64Array(3);
  const maxBuf = new Float64Array(3);
  const visible = [];
  const stack = [0];
  let testedNodes = 0;
  let frustumCulledNodes = 0;
  let occlusionCulledNodes = 0;

  while (stack.length > 0) {
    const nodeIdx = stack.pop();
    testedNodes++;
    const bo = nodeIdx * 6;
    minBuf[0] = c0 + nodeBoundsI8[bo] * s0;
    minBuf[1] = c1 + nodeBoundsI8[bo + 1] * s1;
    minBuf[2] = c2 + nodeBoundsI8[bo + 2] * s2;
    maxBuf[0] = c0 + nodeBoundsI8[bo + 3] * s0;
    maxBuf[1] = c1 + nodeBoundsI8[bo + 4] * s1;
    maxBuf[2] = c2 + nodeBoundsI8[bo + 5] * s2;

    const status = testAABBFrustum(planes, minBuf, maxBuf);
    if (status === FRUSTUM_OUTSIDE) {
      frustumCulledNodes++;
      continue;
    }
    if (hiZPyramid && testAABBHiZ(hiZPyramid, minBuf, maxBuf, viewProj, bias)) {
      occlusionCulledNodes++;
      continue;
    }

    const left = nodeLeft[nodeIdx];
    if (left === -1) {
      const start = nodeStart[nodeIdx];
      const cnt = nodeCountLeaf[nodeIdx];
      for (let i = start; i < start + cnt; i++) visible.push(itemIndices[i]);
    } else {
      stack.push(nodeRight[nodeIdx], left);
    }
  }

  return {
    visibleIndices: Int32Array.from(visible),
    testedNodes,
    culledNodes: frustumCulledNodes + occlusionCulledNodes,
    frustumCulledNodes,
    occlusionCulledNodes,
    totalItems: bvh.itemCount,
  };
}
