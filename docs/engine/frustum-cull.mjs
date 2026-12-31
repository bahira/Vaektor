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
    const len = Math.hypot(nx, ny, nz);
    if (len > 0) {
      const inv = 1 / len;
      planes[o] = nx * inv;
      planes[o + 1] = ny * inv;
      planes[o + 2] = nz * inv;
      planes[o + 3] = d * inv;
    }
  }
  return planes;
}

/**
 * Tests an axis-aligned bounding box [min, max] against 6 normalized frustum planes.
 * Returns 0 (OUTSIDE), 1 (INTERSECT), or 2 (INSIDE).
 */
export function testAABBFrustum(planes, min, max) {
  const minX = min[0], minY = min[1], minZ = min[2];
  const maxX = max[0], maxY = max[1], maxZ = max[2];
  let allInside = true;

  for (let i = 0; i < 24; i += 4) {
    const nx = planes[i];
    const ny = planes[i + 1];
    const nz = planes[i + 2];
    const d = planes[i + 3];

    const px = nx >= 0 ? maxX : minX;
    const py = ny >= 0 ? maxY : minY;
    const pz = nz >= 0 ? maxZ : minZ;
    if (nx * px + ny * py + nz * pz + d < 0) return FRUSTUM_OUTSIDE;

    const qx = nx >= 0 ? minX : maxX;
    const qy = ny >= 0 ? minY : maxY;
    const qz = nz >= 0 ? minZ : maxZ;
    if (nx * qx + ny * qy + nz * qz + d < 0) allInside = false;
  }

  return allInside ? FRUSTUM_INSIDE : FRUSTUM_INTERSECT;
}

/**
 * Tests a bounding sphere (center, radius) against 6 normalized frustum planes.
 * Returns 0 (OUTSIDE), 1 (INTERSECT), or 2 (INSIDE).
 */
export function testSphereFrustum(planes, center, radius) {
  if (radius < 0) return FRUSTUM_OUTSIDE;
  const cx = center[0], cy = center[1], cz = center[2];
  let allInside = true;

  for (let i = 0; i < 24; i += 4) {
    const dist = planes[i] * cx + planes[i + 1] * cy + planes[i + 2] * cz + planes[i + 3];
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
    const o = i * 6;
    const x0 = b.min[0], y0 = b.min[1], z0 = b.min[2];
    const x1 = b.max[0], y1 = b.max[1], z1 = b.max[2];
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
    0.5 * (rMinX + rMaxX),
    0.5 * (rMinY + rMaxY),
    0.5 * (rMinZ + rMaxZ),
  ]);
  const scale = new Float64Array(3);
  const invScale = new Float64Array(3);

  for (let a = 0; a < 3; a++) {
    const half = Math.max(center[a] - rootMin[a], rootMax[a] - center[a]);
    if (half > 0) {
      let s = half / 127;
      // Ensure [-127 * s, +127 * s] + center strictly covers [rootMin, rootMax] despite FP64 rounding.
      while (center[a] - 127 * s > rootMin[a] || center[a] + 127 * s < rootMax[a]) {
        s *= 1 + 4 * Number.EPSILON;
      }
      scale[a] = s;
      invScale[a] = 1 / s;
    } else {
      scale[a] = 0;
      invScale[a] = 0;
    }
  }

  function quantizeMin(val, axis) {
    const s = scale[axis];
    if (s === 0) return 0;
    const c = center[axis];
    let q = Math.max(-127, Math.min(127, Math.floor((val - c) * invScale[axis])));
    while (q > -127 && c + q * s > val) q--;
    return q;
  }

  function quantizeMax(val, axis) {
    const s = scale[axis];
    if (s === 0) return 0;
    const c = center[axis];
    let q = Math.max(-127, Math.min(127, Math.ceil((val - c) * invScale[axis])));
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
      const cx = 0.5 * (x0 + x1);
      const cy = 0.5 * (y0 + y1);
      const cz = 0.5 * (z0 + z1);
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
      return (flat[ao] + flat[ao + 3]) - (flat[bo2] + flat[bo2 + 3]);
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

  const c0 = 0.5 * (rootMin[0] + rootMax[0]);
  const c1 = 0.5 * (rootMin[1] + rootMax[1]);
  const c2 = 0.5 * (rootMin[2] + rootMax[2]);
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
