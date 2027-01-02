// VÆKTOR Geometry Pro Toolkit (zero dependencies, zero node:/release imports, Node + Browser ESM).
// Clean-room MH-021..030 & NH-021..030 computational geometry primitives for VÆKTOR meshes:
// { positions: Float32Array|number[], indices: Uint32Array|Uint16Array|number[], normals?, uvs? }.
// Strictly deterministic: zero Math.random() calls anywhere in this module.

const EPS = 1e-12;
const BARY_EPS = 1e-9;

function isFinite3(x, y, z) {
  return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z);
}

function normalize3(x, y, z, fx = 0, fy = 1, fz = 0) {
  const len = Math.hypot(x, y, z);
  if (len > EPS && Number.isFinite(len)) {
    const inv = 1 / len;
    return [x * inv, y * inv, z * inv];
  }
  return [fx, fy, fz];
}

function cross3(ax, ay, az, bx, by, bz) {
  return [
    ay * bz - az * by,
    az * bx - ax * bz,
    ax * by - ay * bx,
  ];
}

function dot3(ax, ay, az, bx, by, bz) {
  return ax * bx + ay * by + az * bz;
}

function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sanitizeMesh(mesh) {
  if (!mesh || !mesh.positions) {
    return {
      positions: new Float32Array(0),
      indices: new Uint32Array(0),
      normals: null,
      uvs: null,
      vCount: 0,
      triCount: 0,
    };
  }
  const positions = mesh.positions instanceof Float32Array
    ? mesh.positions
    : new Float32Array(mesh.positions);
  const vCount = Math.floor(positions.length / 3);
  const indices = mesh.indices
    ? (mesh.indices instanceof Uint32Array ? mesh.indices : new Uint32Array(mesh.indices))
    : new Uint32Array(0);
  const triCount = Math.floor(indices.length / 3);
  const normals = mesh.normals && mesh.normals.length >= vCount * 3
    ? (mesh.normals instanceof Float32Array ? mesh.normals : new Float32Array(mesh.normals))
    : null;
  const uvs = mesh.uvs && mesh.uvs.length >= vCount * 2
    ? (mesh.uvs instanceof Float32Array ? mesh.uvs : new Float32Array(mesh.uvs))
    : null;
  return { positions, indices, normals, uvs, vCount, triCount };
}

function validTriIndices(indices, t, vCount) {
  const o = t * 3;
  const a = indices[o];
  const b = indices[o + 1];
  const c = indices[o + 2];
  if (a >= vCount || b >= vCount || c >= vCount) return null;
  return [a, b, c];
}

function computeNormalsInternal(positions, indices) {
  const vCount = Math.floor(positions.length / 3);
  const normals = new Float32Array(vCount * 3);
  const triCount = Math.floor(indices.length / 3);
  for (let t = 0; t < triCount; t++) {
    const o = t * 3;
    const i0 = indices[o];
    const i1 = indices[o + 1];
    const i2 = indices[o + 2];
    if (i0 >= vCount || i1 >= vCount || i2 >= vCount) continue;
    const a = i0 * 3;
    const b = i1 * 3;
    const c = i2 * 3;
    const ax = positions[a], ay = positions[a + 1], az = positions[a + 2];
    const bx = positions[b], by = positions[b + 1], bz = positions[b + 2];
    const cx = positions[c], cy = positions[c + 1], cz = positions[c + 2];
    if (!isFinite3(ax, ay, az) || !isFinite3(bx, by, bz) || !isFinite3(cx, cy, cz)) continue;
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    if (!isFinite3(nx, ny, nz)) continue;
    normals[a] += nx; normals[a + 1] += ny; normals[a + 2] += nz;
    normals[b] += nx; normals[b + 1] += ny; normals[b + 2] += nz;
    normals[c] += nx; normals[c + 1] += ny; normals[c + 2] += nz;
  }
  for (let v = 0; v < vCount; v++) {
    const o = v * 3;
    const len = Math.hypot(normals[o], normals[o + 1], normals[o + 2]);
    if (len > EPS && Number.isFinite(len)) {
      const inv = 1 / len;
      normals[o] *= inv;
      normals[o + 1] *= inv;
      normals[o + 2] *= inv;
    } else {
      normals[o] = 0;
      normals[o + 1] = 1;
      normals[o + 2] = 0;
    }
  }
  return normals;
}

// Accepts either array of [x,y,z] vectors OR flat packed array/TypedArray of xyz triples.
function toPointList(input) {
  const out = [];
  if (!input || input.length === 0) return out;
  const first = input[0];
  if (Array.isArray(first) || ArrayBuffer.isView(first)) {
    for (let i = 0; i < input.length; i++) {
      const p = input[i];
      if (!p || p.length < 3) continue;
      const x = Number(p[0]), y = Number(p[1]), z = Number(p[2]);
      if (isFinite3(x, y, z)) out.push([x, y, z]);
    }
  } else {
    const count = Math.floor(input.length / 3);
    for (let i = 0; i < count; i++) {
      const o = i * 3;
      const x = Number(input[o]), y = Number(input[o + 1]), z = Number(input[o + 2]);
      if (isFinite3(x, y, z)) out.push([x, y, z]);
    }
  }
  return out;
}

function quantKey(x, y, z, invEps) {
  const qx = Math.round(x * invEps);
  const qy = Math.round(y * invEps);
  const qz = Math.round(z * invEps);
  return `${qx},${qy},${qz}`;
}

function edgePosKey(ka, kb) {
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
}

// ---------------------------------------------------------------------------
// 1. Möller–Trumbore ray-triangle intersection (MH-021)
// ---------------------------------------------------------------------------
export function rayTriangleIntersectMT(orig, dir, v0, v1, v2, options = {}) {
  if (!orig || !dir || !v0 || !v1 || !v2) return null;
  const ox = orig[0], oy = orig[1], oz = orig[2];
  const dx = dir[0], dy = dir[1], dz = dir[2];
  const x0 = v0[0], y0 = v0[1], z0 = v0[2];
  const x1 = v1[0], y1 = v1[1], z1 = v1[2];
  const x2 = v2[0], y2 = v2[1], z2 = v2[2];
  if (!isFinite3(ox, oy, oz) || !isFinite3(dx, dy, dz) ||
      !isFinite3(x0, y0, z0) || !isFinite3(x1, y1, z1) || !isFinite3(x2, y2, z2)) {
    return null;
  }
  const cullBackface = Boolean(options?.cullBackface);
  const maxT = options?.maxT !== undefined ? options.maxT : Infinity;
  if (Number.isNaN(maxT) || maxT < 0) return null;

  const e1x = x1 - x0, e1y = y1 - y0, e1z = z1 - z0;
  const e2x = x2 - x0, e2y = y2 - y0, e2z = z2 - z0;
  const hx = dy * e2z - dz * e2y;
  const hy = dz * e2x - dx * e2z;
  const hz = dx * e2y - dy * e2x;
  const a = e1x * hx + e1y * hy + e1z * hz;

  if (cullBackface) {
    if (a < EPS) return null;
  } else if (Math.abs(a) < EPS) {
    return null;
  }

  const f = 1 / a;
  const sx = ox - x0, sy = oy - y0, sz = oz - z0;
  const u = f * (sx * hx + sy * hy + sz * hz);
  if (u < -BARY_EPS || u > 1 + BARY_EPS) return null;

  const qx = sy * e1z - sz * e1y;
  const qy = sz * e1x - sx * e1z;
  const qz = sx * e1y - sy * e1x;
  const v = f * (dx * qx + dy * qy + dz * qz);
  if (v < -BARY_EPS || u + v > 1 + BARY_EPS) return null;

  const t = f * (e2x * qx + e2y * qy + e2z * qz);
  if (!Number.isFinite(t) || t < 1e-9 || t > maxT) return null;

  const cu = Math.max(0, Math.min(1, u));
  const cv = Math.max(0, Math.min(1 - cu, v));
  return {
    hit: true,
    t,
    u: cu,
    v: cv,
    point: [ox + dx * t, oy + dy * t, oz + dz * t],
  };
}

// ---------------------------------------------------------------------------
// 2. SAH-binned / median-split flat array BVH (MH-022)
// ---------------------------------------------------------------------------
function surfaceAreaAABB(minX, minY, minZ, maxX, maxY, maxZ) {
  const dx = Math.max(0, maxX - minX);
  const dy = Math.max(0, maxY - minY);
  const dz = Math.max(0, maxZ - minZ);
  return 2 * (dx * dy + dy * dz + dz * dx);
}

export function buildMeshBVH(mesh, options = {}) {
  const { positions, indices, vCount, triCount: rawTriCount } = sanitizeMesh(mesh);
  const maxLeafTris = Math.max(1, Math.floor(options?.maxLeafTris ?? 4));
  if (rawTriCount === 0 || vCount === 0) {
    return {
      nodes: [],
      triIndices: new Uint32Array(0),
      triCount: 0,
      bounds: { min: [0, 0, 0], max: [0, 0, 0] },
      depth: 0,
    };
  }

  const valid = [];
  for (let t = 0; t < rawTriCount; t++) {
    const o = t * 3;
    const i0 = indices[o], i1 = indices[o + 1], i2 = indices[o + 2];
    if (i0 >= vCount || i1 >= vCount || i2 >= vCount) continue;
    const a = i0 * 3, b = i1 * 3, c = i2 * 3;
    const ax = positions[a], ay = positions[a + 1], az = positions[a + 2];
    const bx = positions[b], by = positions[b + 1], bz = positions[b + 2];
    const cx = positions[c], cy = positions[c + 1], cz = positions[c + 2];
    if (!isFinite3(ax, ay, az) || !isFinite3(bx, by, bz) || !isFinite3(cx, cy, cz)) continue;
    valid.push(t);
  }

  const n = valid.length;
  if (n === 0) {
    return {
      nodes: [],
      triIndices: new Uint32Array(0),
      triCount: 0,
      bounds: { min: [0, 0, 0], max: [0, 0, 0] },
      depth: 0,
    };
  }

  const triIndices = new Uint32Array(valid);
  const tMinX = new Float64Array(n);
  const tMinY = new Float64Array(n);
  const tMinZ = new Float64Array(n);
  const tMaxX = new Float64Array(n);
  const tMaxY = new Float64Array(n);
  const tMaxZ = new Float64Array(n);
  const tCenX = new Float64Array(n);
  const tCenY = new Float64Array(n);
  const tCenZ = new Float64Array(n);

  // Map original tri index -> local slot for O(1) lookup during partitioning
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    order[i] = i;
    const o = triIndices[i] * 3;
    const a = indices[o] * 3, b = indices[o + 1] * 3, c = indices[o + 2] * 3;
    const ax = positions[a], ay = positions[a + 1], az = positions[a + 2];
    const bx = positions[b], by = positions[b + 1], bz = positions[b + 2];
    const cx = positions[c], cy = positions[c + 1], cz = positions[c + 2];
    tMinX[i] = Math.min(ax, bx, cx);
    tMinY[i] = Math.min(ay, by, cy);
    tMinZ[i] = Math.min(az, bz, cz);
    tMaxX[i] = Math.max(ax, bx, cx);
    tMaxY[i] = Math.max(ay, by, cy);
    tMaxZ[i] = Math.max(az, bz, cz);
    tCenX[i] = (ax + bx + cx) / 3;
    tCenY[i] = (ay + by + cy) / 3;
    tCenZ[i] = (az + bz + cz) / 3;
  }

  const nodes = [];
  const BINS = 8;
  const binCount = new Int32Array(BINS);
  const binMinX = new Float64Array(BINS);
  const binMinY = new Float64Array(BINS);
  const binMinZ = new Float64Array(BINS);
  const binMaxX = new Float64Array(BINS);
  const binMaxY = new Float64Array(BINS);
  const binMaxZ = new Float64Array(BINS);
  const prefCount = new Int32Array(BINS);
  const prefArea = new Float64Array(BINS);
  const suffCount = new Int32Array(BINS);
  const suffArea = new Float64Array(BINS);

  let maxDepth = 0;

  function buildNode(start, count, depth) {
    if (depth > maxDepth) maxDepth = depth;
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let cMinX = Infinity, cMinY = Infinity, cMinZ = Infinity;
    let cMaxX = -Infinity, cMaxY = -Infinity, cMaxZ = -Infinity;
    for (let i = start; i < start + count; i++) {
      const slot = order[i];
      if (tMinX[slot] < minX) minX = tMinX[slot];
      if (tMinY[slot] < minY) minY = tMinY[slot];
      if (tMinZ[slot] < minZ) minZ = tMinZ[slot];
      if (tMaxX[slot] > maxX) maxX = tMaxX[slot];
      if (tMaxY[slot] > maxY) maxY = tMaxY[slot];
      if (tMaxZ[slot] > maxZ) maxZ = tMaxZ[slot];
      if (tCenX[slot] < cMinX) cMinX = tCenX[slot];
      if (tCenY[slot] < cMinY) cMinY = tCenY[slot];
      if (tCenZ[slot] < cMinZ) cMinZ = tCenZ[slot];
      if (tCenX[slot] > cMaxX) cMaxX = tCenX[slot];
      if (tCenY[slot] > cMaxY) cMaxY = tCenY[slot];
      if (tCenZ[slot] > cMaxZ) cMaxZ = tCenZ[slot];
    }

    const nodeIdx = nodes.length;
    const node = {
      minX, minY, minZ,
      maxX, maxY, maxZ,
      left: -1,
      right: -1,
      triStart: start,
      triCount: count,
      isLeaf: true,
    };
    nodes.push(node);

    if (count <= maxLeafTris || depth >= 64) {
      return nodeIdx;
    }

    // Choose split via binned SAH across all 3 axes; fallback to median on longest extent.
    const parentArea = surfaceAreaAABB(minX, minY, minZ, maxX, maxY, maxZ);
    let bestCost = count; // leaf cost
    let bestAxis = -1;
    let bestSplitVal = 0;

    const cMin = [cMinX, cMinY, cMinZ];
    const cMax = [cMaxX, cMaxY, cMaxZ];
    const cens = [tCenX, tCenY, tCenZ];

    if (parentArea > EPS) {
      for (let axis = 0; axis < 3; axis++) {
        const span = cMax[axis] - cMin[axis];
        if (span <= 1e-12) continue;
        binCount.fill(0);
        for (let b = 0; b < BINS; b++) {
          binMinX[b] = Infinity; binMinY[b] = Infinity; binMinZ[b] = Infinity;
          binMaxX[b] = -Infinity; binMaxY[b] = -Infinity; binMaxZ[b] = -Infinity;
        }
        const scale = BINS / span;
        const cArr = cens[axis];
        const base = cMin[axis];
        for (let i = start; i < start + count; i++) {
          const slot = order[i];
          let b = Math.floor((cArr[slot] - base) * scale);
          if (b < 0) b = 0;
          else if (b >= BINS) b = BINS - 1;
          binCount[b]++;
          if (tMinX[slot] < binMinX[b]) binMinX[b] = tMinX[slot];
          if (tMinY[slot] < binMinY[b]) binMinY[b] = tMinY[slot];
          if (tMinZ[slot] < binMinZ[b]) binMinZ[b] = tMinZ[slot];
          if (tMaxX[slot] > binMaxX[b]) binMaxX[b] = tMaxX[slot];
          if (tMaxY[slot] > binMaxY[b]) binMaxY[b] = tMaxY[slot];
          if (tMaxZ[slot] > binMaxZ[b]) binMaxZ[b] = tMaxZ[slot];
        }

        let rMinX = Infinity, rMinY = Infinity, rMinZ = Infinity;
        let rMaxX = -Infinity, rMaxY = -Infinity, rMaxZ = -Infinity;
        let rCnt = 0;
        for (let b = 0; b < BINS - 1; b++) {
          if (binCount[b] > 0) {
            rCnt += binCount[b];
            if (binMinX[b] < rMinX) rMinX = binMinX[b];
            if (binMinY[b] < rMinY) rMinY = binMinY[b];
            if (binMinZ[b] < rMinZ) rMinZ = binMinZ[b];
            if (binMaxX[b] > rMaxX) rMaxX = binMaxX[b];
            if (binMaxY[b] > rMaxY) rMaxY = binMaxY[b];
            if (binMaxZ[b] > rMaxZ) rMaxZ = binMaxZ[b];
          }
          prefCount[b] = rCnt;
          prefArea[b] = rCnt > 0 ? surfaceAreaAABB(rMinX, rMinY, rMinZ, rMaxX, rMaxY, rMaxZ) : 0;
        }

        rMinX = Infinity; rMinY = Infinity; rMinZ = Infinity;
        rMaxX = -Infinity; rMaxY = -Infinity; rMaxZ = -Infinity;
        rCnt = 0;
        for (let b = BINS - 1; b > 0; b--) {
          if (binCount[b] > 0) {
            rCnt += binCount[b];
            if (binMinX[b] < rMinX) rMinX = binMinX[b];
            if (binMinY[b] < rMinY) rMinY = binMinY[b];
            if (binMinZ[b] < rMinZ) rMinZ = binMinZ[b];
            if (binMaxX[b] > rMaxX) rMaxX = binMaxX[b];
            if (binMaxY[b] > rMaxY) rMaxY = binMaxY[b];
            if (binMaxZ[b] > rMaxZ) rMaxZ = binMaxZ[b];
          }
          suffCount[b - 1] = rCnt;
          suffArea[b - 1] = rCnt > 0 ? surfaceAreaAABB(rMinX, rMinY, rMinZ, rMaxX, rMaxY, rMaxZ) : 0;
        }

        for (let b = 0; b < BINS - 1; b++) {
          if (prefCount[b] === 0 || suffCount[b] === 0) continue;
          const cost = 0.5 + (prefArea[b] * prefCount[b] + suffArea[b] * suffCount[b]) / parentArea;
          if (cost < bestCost) {
            bestCost = cost;
            bestAxis = axis;
            bestSplitVal = base + ((b + 1) / BINS) * span;
          }
        }
      }
    }

    let mid = start;
    if (bestAxis !== -1) {
      const cArr = cens[bestAxis];
      let lo = start;
      let hi = start + count - 1;
      while (lo <= hi) {
        if (cArr[order[lo]] < bestSplitVal) {
          lo++;
        } else {
          const tmp = order[lo];
          order[lo] = order[hi];
          order[hi] = tmp;
          hi--;
        }
      }
      mid = lo;
    }

    // Fallback to median split if SAH did not split cleanly
    if (mid <= start || mid >= start + count) {
      const extX = cMaxX - cMinX;
      const extY = cMaxY - cMinY;
      const extZ = cMaxZ - cMinZ;
      const axis = extX >= extY && extX >= extZ ? 0 : (extY >= extZ ? 1 : 2);
      const cArr = cens[axis];
      const slice = order.subarray(start, start + count);
      slice.sort((ia, ib) => cArr[ia] - cArr[ib]);
      mid = start + (count >> 1);
    }

    const leftCount = mid - start;
    const rightCount = count - leftCount;
    if (leftCount === 0 || rightCount === 0) {
      return nodeIdx;
    }

    node.isLeaf = false;
    node.triStart = 0;
    node.triCount = 0;
    node.left = buildNode(start, leftCount, depth + 1);
    node.right = buildNode(mid, rightCount, depth + 1);
    return nodeIdx;
  }

  buildNode(0, n, 1);

  // Reorder triIndices into final partitioned leaf order
  const orderedTriIndices = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    orderedTriIndices[i] = triIndices[order[i]];
  }

  const root = nodes[0];
  return {
    nodes,
    triIndices: orderedTriIndices,
    triCount: n,
    bounds: {
      min: [root.minX, root.minY, root.minZ],
      max: [root.maxX, root.maxY, root.maxZ],
    },
    depth: maxDepth,
  };
}

// ---------------------------------------------------------------------------
// 3. BVH raycast (MH-023)
// ---------------------------------------------------------------------------
function rayAABBDist(ox, oy, oz, dx, dy, dz, node, maxT) {
  let tMin = 0;
  let tMax = maxT;

  if (Math.abs(dx) < 1e-18) {
    if (ox < node.minX || ox > node.maxX) return Infinity;
  } else {
    const inv = 1 / dx;
    let t0 = (node.minX - ox) * inv;
    let t1 = (node.maxX - ox) * inv;
    if (t0 > t1) { const tmp = t0; t0 = t1; t1 = tmp; }
    if (t0 > tMin) tMin = t0;
    if (t1 < tMax) tMax = t1;
    if (tMin > tMax) return Infinity;
  }

  if (Math.abs(dy) < 1e-18) {
    if (oy < node.minY || oy > node.maxY) return Infinity;
  } else {
    const inv = 1 / dy;
    let t0 = (node.minY - oy) * inv;
    let t1 = (node.maxY - oy) * inv;
    if (t0 > t1) { const tmp = t0; t0 = t1; t1 = tmp; }
    if (t0 > tMin) tMin = t0;
    if (t1 < tMax) tMax = t1;
    if (tMin > tMax) return Infinity;
  }

  if (Math.abs(dz) < 1e-18) {
    if (oz < node.minZ || oz > node.maxZ) return Infinity;
  } else {
    const inv = 1 / dz;
    let t0 = (node.minZ - oz) * inv;
    let t1 = (node.maxZ - oz) * inv;
    if (t0 > t1) { const tmp = t0; t0 = t1; t1 = tmp; }
    if (t0 > tMin) tMin = t0;
    if (t1 < tMax) tMax = t1;
    if (tMin > tMax) return Infinity;
  }

  return tMin;
}

export function raycastMeshBVH(bvh, mesh, orig, dir, options = {}) {
  const miss = {
    hit: false,
    t: Infinity,
    triIndex: -1,
    u: 0,
    v: 0,
    point: null,
    normal: null,
    visited: 0,
  };
  if (!bvh || !bvh.nodes || bvh.nodes.length === 0 || !orig || !dir) return miss;
  const ox = orig[0], oy = orig[1], oz = orig[2];
  const dx = dir[0], dy = dir[1], dz = dir[2];
  if (!isFinite3(ox, oy, oz) || !isFinite3(dx, dy, dz)) return miss;
  if (Math.hypot(dx, dy, dz) < EPS) return miss;

  const { positions, indices, vCount } = sanitizeMesh(mesh);
  const cullBackface = Boolean(options?.cullBackface);
  let bestT = options?.maxT !== undefined ? options.maxT : Infinity;
  if (Number.isNaN(bestT) || bestT < 0) return miss;

  const nodes = bvh.nodes;
  const triIndices = bvh.triIndices;
  const rootDist = rayAABBDist(ox, oy, oz, dx, dy, dz, nodes[0], bestT);
  if (!Number.isFinite(rootDist)) return { ...miss, visited: 1 };

  const stack = [0];
  let visited = 0;
  let bestTri = -1;
  let bestU = 0;
  let bestV = 0;
  let bestPt = null;
  let bestNorm = null;

  const oVec = [ox, oy, oz];
  const dVec = [dx, dy, dz];
  const v0 = [0, 0, 0];
  const v1 = [0, 0, 0];
  const v2 = [0, 0, 0];

  while (stack.length > 0) {
    const ni = stack.pop();
    const node = nodes[ni];
    visited++;
    if (node.isLeaf) {
      const end = node.triStart + node.triCount;
      for (let i = node.triStart; i < end; i++) {
        const triIdx = triIndices[i];
        const o = triIdx * 3;
        const i0 = indices[o], i1 = indices[o + 1], i2 = indices[o + 2];
        if (i0 >= vCount || i1 >= vCount || i2 >= vCount) continue;
        const a = i0 * 3, b = i1 * 3, c = i2 * 3;
        v0[0] = positions[a]; v0[1] = positions[a + 1]; v0[2] = positions[a + 2];
        v1[0] = positions[b]; v1[1] = positions[b + 1]; v1[2] = positions[b + 2];
        v2[0] = positions[c]; v2[1] = positions[c + 1]; v2[2] = positions[c + 2];
        const res = rayTriangleIntersectMT(oVec, dVec, v0, v1, v2, { cullBackface, maxT: bestT });
        if (res && res.t < bestT) {
          bestT = res.t;
          bestTri = triIdx;
          bestU = res.u;
          bestV = res.v;
          bestPt = res.point;
          const e1x = v1[0] - v0[0], e1y = v1[1] - v0[1], e1z = v1[2] - v0[2];
          const e2x = v2[0] - v0[0], e2y = v2[1] - v0[1], e2z = v2[2] - v0[2];
          const cr = cross3(e1x, e1y, e1z, e2x, e2y, e2z);
          bestNorm = normalize3(cr[0], cr[1], cr[2]);
        }
      }
    } else {
      const l = node.left;
      const r = node.right;
      const dl = rayAABBDist(ox, oy, oz, dx, dy, dz, nodes[l], bestT);
      const dr = rayAABBDist(ox, oy, oz, dx, dy, dz, nodes[r], bestT);
      if (Number.isFinite(dl) && Number.isFinite(dr)) {
        // Push farther child first so nearer child is popped first
        if (dl < dr) {
          stack.push(r, l);
        } else {
          stack.push(l, r);
        }
      } else if (Number.isFinite(dl)) {
        stack.push(l);
      } else if (Number.isFinite(dr)) {
        stack.push(r);
      }
    }
  }

  if (bestTri === -1) {
    return { ...miss, visited };
  }
  return {
    hit: true,
    t: bestT,
    triIndex: bestTri,
    u: bestU,
    v: bestV,
    point: bestPt,
    normal: bestNorm,
    visited,
  };
}

// ---------------------------------------------------------------------------
// 12. Closest point on triangle (NH-021; defined early for GJK & BVH distance)
// ---------------------------------------------------------------------------
export function closestPointOnTriangle(p, a, b, c) {
  if (!p || !a || !b || !c) {
    return { point: [0, 0, 0], distSq: Infinity, bary: [1, 0, 0] };
  }
  const px = p[0], py = p[1], pz = p[2];
  const ax = a[0], ay = a[1], az = a[2];
  const bx = b[0], by = b[1], bz = b[2];
  const cx = c[0], cy = c[1], cz = c[2];
  if (!isFinite3(px, py, pz) || !isFinite3(ax, ay, az) ||
      !isFinite3(bx, by, bz) || !isFinite3(cx, cy, cz)) {
    return { point: [0, 0, 0], distSq: Infinity, bary: [1, 0, 0] };
  }

  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;

  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) {
    const dx = px - ax, dy = py - ay, dz = pz - az;
    return { point: [ax, ay, az], distSq: dx * dx + dy * dy + dz * dz, bary: [1, 0, 0] };
  }

  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) {
    const dx = px - bx, dy = py - by, dz = pz - bz;
    return { point: [bx, by, bz], distSq: dx * dx + dy * dy + dz * dz, bary: [0, 1, 0] };
  }

  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const denom = d1 - d3;
    const v = denom > 1e-24 ? d1 / denom : 0;
    const qx = ax + v * abx, qy = ay + v * aby, qz = az + v * abz;
    const dx = px - qx, dy = py - qy, dz = pz - qz;
    return { point: [qx, qy, qz], distSq: dx * dx + dy * dy + dz * dz, bary: [1 - v, v, 0] };
  }

  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) {
    const dx = px - cx, dy = py - cy, dz = pz - cz;
    return { point: [cx, cy, cz], distSq: dx * dx + dy * dy + dz * dz, bary: [0, 0, 1] };
  }

  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const denom = d2 - d6;
    const w = denom > 1e-24 ? d2 / denom : 0;
    const qx = ax + w * acx, qy = ay + w * acy, qz = az + w * acz;
    const dx = px - qx, dy = py - qy, dz = pz - qz;
    return { point: [qx, qy, qz], distSq: dx * dx + dy * dy + dz * dz, bary: [1 - w, 0, w] };
  }

  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) {
    const denom = (d4 - d3) + (d5 - d6);
    const w = denom > 1e-24 ? (d4 - d3) / denom : 0;
    const qx = bx + w * (cx - bx), qy = by + w * (cy - by), qz = bz + w * (cz - bz);
    const dx = px - qx, dy = py - qy, dz = pz - qz;
    return { point: [qx, qy, qz], distSq: dx * dx + dy * dy + dz * dz, bary: [0, 1 - w, w] };
  }

  const sum = va + vb + vc;
  if (sum <= 1e-24) {
    // Degenerate collinear/coincident triangle: fall back to closest of 3 segments/vertices.
    let best = { point: [ax, ay, az], distSq: apx * apx + apy * apy + apz * apz, bary: [1, 0, 0] };
    const segs = [
      [ax, ay, az, bx, by, bz, 0, 1],
      [ax, ay, az, cx, cy, cz, 0, 2],
      [bx, by, bz, cx, cy, cz, 1, 2],
    ];
    for (const [sx0, sy0, sz0, sx1, sy1, sz1, i0, i1] of segs) {
      const ex = sx1 - sx0, ey = sy1 - sy0, ez = sz1 - sz0;
      const el2 = ex * ex + ey * ey + ez * ez;
      const t = el2 > 1e-24
        ? Math.max(0, Math.min(1, ((px - sx0) * ex + (py - sy0) * ey + (pz - sz0) * ez) / el2))
        : 0;
      const qx = sx0 + t * ex, qy = sy0 + t * ey, qz = sz0 + t * ez;
      const dsq = (px - qx) ** 2 + (py - qy) ** 2 + (pz - qz) ** 2;
      if (dsq < best.distSq) {
        const bary = [0, 0, 0];
        bary[i0] = 1 - t;
        bary[i1] = t;
        best = { point: [qx, qy, qz], distSq: dsq, bary };
      }
    }
    return best;
  }

  const denom = 1 / sum;
  const v = vb * denom;
  const w = vc * denom;
  const u = 1 - v - w;
  const qx = ax + abx * v + acx * w;
  const qy = ay + aby * v + acy * w;
  const qz = az + abz * v + acz * w;
  const dx = px - qx, dy = py - qy, dz = pz - qz;
  return {
    point: [qx, qy, qz],
    distSq: dx * dx + dy * dy + dz * dz,
    bary: [u, v, w],
  };
}

// ---------------------------------------------------------------------------
// 4. GJK distance / intersection (MH-024)
// ---------------------------------------------------------------------------
function supportPoint(pts, dx, dy, dz) {
  let bestIdx = 0;
  let bestDot = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const d = p[0] * dx + p[1] * dy + p[2] * dz;
    if (d > bestDot) {
      bestDot = d;
      bestIdx = i;
    }
  }
  return pts[bestIdx];
}

function minkowskiSupport(ptsA, ptsB, dx, dy, dz) {
  const a = supportPoint(ptsA, dx, dy, dz);
  const b = supportPoint(ptsB, -dx, -dy, -dz);
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

const ORIGIN = [0, 0, 0];

function pointOutsideOfPlane(p, a, b, c, d) {
  const n = cross3(b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]);
  const signP = dot3(p[0] - a[0], p[1] - a[1], p[2] - a[2], n[0], n[1], n[2]);
  const signD = dot3(d[0] - a[0], d[1] - a[1], d[2] - a[2], n[0], n[1], n[2]);
  if (Math.abs(signD) < 1e-18) return false;
  return signP * signD < 0;
}

// Reduces simplex to the smallest feature realizing the closest point to the origin.
function reduceSimplexToOrigin(simplex) {
  const n = simplex.length;
  if (n === 1) {
    const a = simplex[0];
    return {
      simplex: [a],
      closest: [a[0], a[1], a[2]],
      distSq: a[0] * a[0] + a[1] * a[1] + a[2] * a[2],
      containsOrigin: false,
    };
  }
  if (n === 2) {
    const a = simplex[0], b = simplex[1];
    const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
    const ab2 = abx * abx + aby * aby + abz * abz;
    if (ab2 <= 1e-24) {
      return {
        simplex: [a],
        closest: [a[0], a[1], a[2]],
        distSq: a[0] * a[0] + a[1] * a[1] + a[2] * a[2],
        containsOrigin: false,
      };
    }
    const t = -(a[0] * abx + a[1] * aby + a[2] * abz) / ab2;
    if (t <= 0) {
      return {
        simplex: [a],
        closest: [a[0], a[1], a[2]],
        distSq: a[0] * a[0] + a[1] * a[1] + a[2] * a[2],
        containsOrigin: false,
      };
    }
    if (t >= 1) {
      return {
        simplex: [b],
        closest: [b[0], b[1], b[2]],
        distSq: b[0] * b[0] + b[1] * b[1] + b[2] * b[2],
        containsOrigin: false,
      };
    }
    const cx = a[0] + t * abx, cy = a[1] + t * aby, cz = a[2] + t * abz;
    return {
      simplex: [a, b],
      closest: [cx, cy, cz],
      distSq: cx * cx + cy * cy + cz * cz,
      containsOrigin: false,
    };
  }
  if (n === 3) {
    const a = simplex[0], b = simplex[1], c = simplex[2];
    const cp = closestPointOnTriangle(ORIGIN, a, b, c);
    const keep = [];
    if (cp.bary[0] > 1e-12) keep.push(a);
    if (cp.bary[1] > 1e-12) keep.push(b);
    if (cp.bary[2] > 1e-12) keep.push(c);
    if (keep.length === 0) keep.push(a);
    return {
      simplex: keep,
      closest: cp.point,
      distSq: cp.distSq,
      containsOrigin: cp.distSq <= 1e-18,
    };
  }
  // Tetrahedron (n === 4)
  const [a, b, c, d] = simplex;
  const faces = [
    [a, b, c, d],
    [a, c, d, b],
    [a, d, b, c],
    [b, d, c, a],
  ];
  let outsideAny = false;
  let bestDistSq = Infinity;
  let bestPt = null;
  let bestKeep = null;

  for (let i = 0; i < 4; i++) {
    const [f0, f1, f2, opp] = faces[i];
    if (pointOutsideOfPlane(ORIGIN, f0, f1, f2, opp)) {
      outsideAny = true;
      const cp = closestPointOnTriangle(ORIGIN, f0, f1, f2);
      if (cp.distSq < bestDistSq) {
        bestDistSq = cp.distSq;
        bestPt = cp.point;
        const keep = [];
        if (cp.bary[0] > 1e-12) keep.push(f0);
        if (cp.bary[1] > 1e-12) keep.push(f1);
        if (cp.bary[2] > 1e-12) keep.push(f2);
        if (keep.length === 0) keep.push(f0);
        bestKeep = keep;
      }
    }
  }
  if (!outsideAny) {
    return { simplex: [a, b, c, d], closest: [0, 0, 0], distSq: 0, containsOrigin: true };
  }
  return {
    simplex: bestKeep,
    closest: bestPt,
    distSq: bestDistSq,
    containsOrigin: bestDistSq <= 1e-18,
  };
}

export function gjkIntersect(vertsA, vertsB, options = {}) {
  const ptsA = toPointList(vertsA);
  const ptsB = toPointList(vertsB);
  const maxIter = Math.max(1, Math.floor(options?.maxIter ?? 32));
  if (ptsA.length === 0 || ptsB.length === 0) {
    return { intersecting: false, simplex: [], iterations: 0, closestDistance: Infinity };
  }

  let cax = 0, cay = 0, caz = 0;
  for (let i = 0; i < ptsA.length; i++) { cax += ptsA[i][0]; cay += ptsA[i][1]; caz += ptsA[i][2]; }
  cax /= ptsA.length; cay /= ptsA.length; caz /= ptsA.length;
  let cbx = 0, cby = 0, cbz = 0;
  for (let i = 0; i < ptsB.length; i++) { cbx += ptsB[i][0]; cby += ptsB[i][1]; cbz += ptsB[i][2]; }
  cbx /= ptsB.length; cby /= ptsB.length; cbz /= ptsB.length;

  let dx = cbx - cax, dy = cby - cay, dz = cbz - caz;
  if (Math.hypot(dx, dy, dz) < 1e-12) { dx = 1; dy = 0; dz = 0; }

  let simplex = [minkowskiSupport(ptsA, ptsB, dx, dy, dz)];
  let state = reduceSimplexToOrigin(simplex);
  simplex = state.simplex;
  if (state.distSq <= 1e-18) {
    return { intersecting: true, simplex, iterations: 1, closestDistance: 0 };
  }

  for (let iter = 1; iter <= maxIter; iter++) {
    dx = -state.closest[0];
    dy = -state.closest[1];
    dz = -state.closest[2];
    const dLenSq = dx * dx + dy * dy + dz * dz;
    if (dLenSq <= 1e-18) {
      return { intersecting: true, simplex, iterations: iter, closestDistance: 0 };
    }

    const p = minkowskiSupport(ptsA, ptsB, dx, dy, dz);
    // Reject if support point is already in simplex
    let dup = false;
    for (let i = 0; i < simplex.length; i++) {
      const s = simplex[i];
      if ((p[0] - s[0]) ** 2 + (p[1] - s[1]) ** 2 + (p[2] - s[2]) ** 2 <= 1e-18) {
        dup = true;
        break;
      }
    }
    if (dup) {
      return {
        intersecting: false,
        simplex,
        iterations: iter,
        closestDistance: Math.sqrt(Math.max(0, state.distSq)),
      };
    }

    // Distance termination: gap = dot(p - closest, dir) = dot(p, dir) + ||dir||^2
    const gap = p[0] * dx + p[1] * dy + p[2] * dz + dLenSq;
    if (gap <= 1e-10 * Math.max(1, dLenSq)) {
      return {
        intersecting: false,
        simplex,
        iterations: iter,
        closestDistance: Math.sqrt(Math.max(0, state.distSq)),
      };
    }

    simplex.push(p);
    state = reduceSimplexToOrigin(simplex);
    simplex = state.simplex;
    if (state.containsOrigin || state.distSq <= 1e-18) {
      return { intersecting: true, simplex, iterations: iter, closestDistance: 0 };
    }
  }

  return {
    intersecting: false,
    simplex,
    iterations: maxIter,
    closestDistance: Math.sqrt(Math.max(0, state.distSq)),
  };
}

// ---------------------------------------------------------------------------
// 5. EPA penetration depth and normal (MH-025)
// ---------------------------------------------------------------------------
function makeEPAFace(verts, i0, i1, i2, interior) {
  const a = verts[i0], b = verts[i1], c = verts[i2];
  let cr = cross3(b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]);
  let len = Math.hypot(cr[0], cr[1], cr[2]);
  if (len <= 1e-14) return null;
  let nx = cr[0] / len, ny = cr[1] / len, nz = cr[2] / len;
  let idx1 = i1, idx2 = i2;
  // Orient outward away from interior point
  const side = nx * (interior[0] - a[0]) + ny * (interior[1] - a[1]) + nz * (interior[2] - a[2]);
  if (side > 0) {
    nx = -nx; ny = -ny; nz = -nz;
    idx1 = i2; idx2 = i1;
  }
  const dist = nx * a[0] + ny * a[1] + nz * a[2];
  return { i0, i1: idx1, i2: idx2, normal: [nx, ny, nz], dist };
}

function inflateSimplexToTetra(ptsA, ptsB, rawSimplex) {
  const verts = [];
  const pushUnique = (pt) => {
    for (let i = 0; i < verts.length; i++) {
      const v = verts[i];
      if ((pt[0] - v[0]) ** 2 + (pt[1] - v[1]) ** 2 + (pt[2] - v[2]) ** 2 <= 1e-16) {
        return false;
      }
    }
    verts.push([pt[0], pt[1], pt[2]]);
    return true;
  };
  for (let i = 0; i < rawSimplex.length && verts.length < 4; i++) {
    const s = rawSimplex[i];
    const p = Array.isArray(s) || ArrayBuffer.isView(s) ? s : s?.p;
    if (p && p.length >= 3 && isFinite3(p[0], p[1], p[2])) pushUnique(p);
  }

  const dirs = [
    [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
    [1, 1, 1], [-1, 1, -1], [1, -1, -1], [-1, -1, 1],
  ];
  let di = 0;
  while (verts.length < 4 && di < dirs.length) {
    if (verts.length === 2) {
      const e = [verts[1][0] - verts[0][0], verts[1][1] - verts[0][1], verts[1][2] - verts[0][2]];
      const ref = Math.abs(e[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      const perp = cross3(e[0], e[1], e[2], ref[0], ref[1], ref[2]);
      if (Math.hypot(perp[0], perp[1], perp[2]) > 1e-12) {
        if (pushUnique(minkowskiSupport(ptsA, ptsB, perp[0], perp[1], perp[2]))) continue;
        if (pushUnique(minkowskiSupport(ptsA, ptsB, -perp[0], -perp[1], -perp[2]))) continue;
      }
    } else if (verts.length === 3) {
      const a = verts[0], b = verts[1], c = verts[2];
      const n = cross3(b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]);
      if (Math.hypot(n[0], n[1], n[2]) > 1e-12) {
        if (pushUnique(minkowskiSupport(ptsA, ptsB, n[0], n[1], n[2]))) continue;
        if (pushUnique(minkowskiSupport(ptsA, ptsB, -n[0], -n[1], -n[2]))) continue;
      }
    }
    const d = dirs[di++];
    pushUnique(minkowskiSupport(ptsA, ptsB, d[0], d[1], d[2]));
  }
  return verts;
}

export function epaPenetration(vertsA, vertsB, simplex, options = {}) {
  const ptsA = toPointList(vertsA);
  const ptsB = toPointList(vertsB);
  const maxIter = Math.max(1, Math.floor(options?.maxIter ?? 32));
  const tol = Number.isFinite(options?.tol) && options.tol > 0 ? options.tol : 1e-5;
  if (ptsA.length === 0 || ptsB.length === 0 || !simplex || simplex.length === 0) {
    return { normal: [0, 1, 0], depth: 0, iterations: 0, converged: false };
  }

  const verts = inflateSimplexToTetra(ptsA, ptsB, simplex);
  if (verts.length < 4) {
    return { normal: [0, 1, 0], depth: 0, iterations: 0, converged: false };
  }

  const interior = [
    0.25 * (verts[0][0] + verts[1][0] + verts[2][0] + verts[3][0]),
    0.25 * (verts[0][1] + verts[1][1] + verts[2][1] + verts[3][1]),
    0.25 * (verts[0][2] + verts[1][2] + verts[2][2] + verts[3][2]),
  ];

  // Verify non-degenerate volume
  const vol6 = Math.abs(dot3(
    verts[1][0] - verts[0][0], verts[1][1] - verts[0][1], verts[1][2] - verts[0][2],
    ...cross3(
      verts[2][0] - verts[0][0], verts[2][1] - verts[0][1], verts[2][2] - verts[0][2],
      verts[3][0] - verts[0][0], verts[3][1] - verts[0][1], verts[3][2] - verts[0][2],
    ),
  ));
  if (vol6 <= 1e-14) {
    return { normal: [0, 1, 0], depth: 0, iterations: 0, converged: false };
  }

  let faces = [
    makeEPAFace(verts, 0, 1, 2, interior),
    makeEPAFace(verts, 0, 2, 3, interior),
    makeEPAFace(verts, 0, 3, 1, interior),
    makeEPAFace(verts, 1, 3, 2, interior),
  ].filter(Boolean);

  if (faces.length < 4) {
    return { normal: [0, 1, 0], depth: 0, iterations: 0, converged: false };
  }

  let bestFace = faces[0];
  let iter = 0;

  for (iter = 1; iter <= maxIter; iter++) {
    let minIdx = 0;
    let minDist = faces[0].dist;
    for (let i = 1; i < faces.length; i++) {
      if (faces[i].dist < minDist) {
        minDist = faces[i].dist;
        minIdx = i;
      }
    }
    bestFace = faces[minIdx];
    const fn = bestFace.normal;
    const p = minkowskiSupport(ptsA, ptsB, fn[0], fn[1], fn[2]);
    const sDist = dot3(p[0], p[1], p[2], fn[0], fn[1], fn[2]);

    if (sDist - minDist <= tol) {
      return {
        normal: [fn[0], fn[1], fn[2]],
        depth: Math.max(0, minDist),
        iterations: iter,
        converged: true,
      };
    }

    // Collect faces visible from p and extract directed horizon edges
    const remaining = [];
    const edgeCounts = new Map();
    const edgeDir = new Map();
    let visibleCount = 0;

    const addEdge = (a, b) => {
      const k = a < b ? `${a}|${b}` : `${b}|${a}`;
      edgeCounts.set(k, (edgeCounts.get(k) || 0) + 1);
      if (!edgeDir.has(k)) edgeDir.set(k, [a, b]);
      else edgeDir.set(k, null);
    };

    for (let i = 0; i < faces.length; i++) {
      const f = faces[i];
      const va = verts[f.i0];
      const view = dot3(f.normal[0], f.normal[1], f.normal[2], p[0] - va[0], p[1] - va[1], p[2] - va[2]);
      if (view > 1e-10) {
        visibleCount++;
        addEdge(f.i0, f.i1);
        addEdge(f.i1, f.i2);
        addEdge(f.i2, f.i0);
      } else {
        remaining.push(f);
      }
    }

    if (visibleCount === 0) {
      return {
        normal: [fn[0], fn[1], fn[2]],
        depth: Math.max(0, minDist),
        iterations: iter,
        converged: false,
      };
    }

    const pIdx = verts.length;
    verts.push(p);
    let added = 0;
    for (const [k, cnt] of edgeCounts.entries()) {
      if (cnt === 1) {
        const edge = edgeDir.get(k);
        if (!edge) continue;
        const nf = makeEPAFace(verts, edge[0], edge[1], pIdx, interior);
        if (nf) {
          remaining.push(nf);
          added++;
        }
      }
    }

    if (added === 0 || remaining.length < 4) {
      return {
        normal: [fn[0], fn[1], fn[2]],
        depth: Math.max(0, minDist),
        iterations: iter,
        converged: false,
      };
    }
    faces = remaining;
  }

  let best = faces[0];
  for (let i = 1; i < faces.length; i++) {
    if (faces[i].dist < best.dist) best = faces[i];
  }
  return {
    normal: [best.normal[0], best.normal[1], best.normal[2]],
    depth: Math.max(0, best.dist),
    iterations: maxIter,
    converged: false,
  };
}

// ---------------------------------------------------------------------------
// 6. 3D Convex Hull — Quickhull / incremental horizon (MH-026)
// ---------------------------------------------------------------------------
export function computeConvexHull3D(points) {
  const empty = {
    positions: new Float32Array(0),
    indices: new Uint32Array(0),
    vertexCount: 0,
    triCount: 0,
    volume: 0,
  };
  const raw = toPointList(points);
  if (raw.length < 4) return empty;

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i];
    if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
    if (p[2] < minZ) minZ = p[2]; if (p[2] > maxZ) maxZ = p[2];
  }
  const scale = Math.max(1, maxX - minX, maxY - minY, maxZ - minZ);
  const dedupEps = 1e-9 * scale;
  const invDedup = 1 / dedupEps;
  const planeEps = 1e-8 * scale;

  // Deterministic spatial dedup
  const pts = [];
  const seen = new Map();
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i];
    const cx = Math.floor(p[0] * invDedup);
    const cy = Math.floor(p[1] * invDedup);
    const cz = Math.floor(p[2] * invDedup);
    let dup = false;
    for (let dx = -1; dx <= 1 && !dup; dx++) {
      for (let dy = -1; dy <= 1 && !dup; dy++) {
        for (let dz = -1; dz <= 1 && !dup; dz++) {
          const list = seen.get(`${cx + dx},${cy + dy},${cz + dz}`);
          if (!list) continue;
          for (let j = 0; j < list.length; j++) {
            const q = pts[list[j]];
            if ((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2 <= dedupEps * dedupEps) {
              dup = true;
              break;
            }
          }
        }
      }
    }
    if (!dup) {
      const idx = pts.length;
      pts.push(p);
      const key = `${cx},${cy},${cz}`;
      let list = seen.get(key);
      if (!list) { list = []; seen.set(key, list); }
      list.push(idx);
    }
  }
  if (pts.length < 4) return empty;

  // Find 6 axis extremes for initial tetrahedron
  const ext = [0, 0, 0, 0, 0, 0];
  for (let i = 1; i < pts.length; i++) {
    if (pts[i][0] < pts[ext[0]][0]) ext[0] = i;
    if (pts[i][0] > pts[ext[1]][0]) ext[1] = i;
    if (pts[i][1] < pts[ext[2]][1]) ext[2] = i;
    if (pts[i][1] > pts[ext[3]][1]) ext[3] = i;
    if (pts[i][2] < pts[ext[4]][2]) ext[4] = i;
    if (pts[i][2] > pts[ext[5]][2]) ext[5] = i;
  }

  let i0 = ext[0], i1 = ext[1], maxDistSq = -1;
  for (let a = 0; a < 6; a++) {
    for (let b = a + 1; b < 6; b++) {
      const pa = pts[ext[a]], pb = pts[ext[b]];
      const d = (pa[0] - pb[0]) ** 2 + (pa[1] - pb[1]) ** 2 + (pa[2] - pb[2]) ** 2;
      if (d > maxDistSq) { maxDistSq = d; i0 = ext[a]; i1 = ext[b]; }
    }
  }
  if (maxDistSq <= dedupEps * dedupEps) return empty;

  // Farthest from line (i0, i1)
  const p0 = pts[i0], p1 = pts[i1];
  const lx = p1[0] - p0[0], ly = p1[1] - p0[1], lz = p1[2] - p0[2];
  const lLenSq = lx * lx + ly * ly + lz * lz;
  let i2 = -1;
  maxDistSq = -1;
  for (let i = 0; i < pts.length; i++) {
    if (i === i0 || i === i1) continue;
    const cr = cross3(pts[i][0] - p0[0], pts[i][1] - p0[1], pts[i][2] - p0[2], lx, ly, lz);
    const d = (cr[0] * cr[0] + cr[1] * cr[1] + cr[2] * cr[2]) / lLenSq;
    if (d > maxDistSq) { maxDistSq = d; i2 = i; }
  }
  if (i2 < 0 || maxDistSq <= dedupEps * dedupEps) return empty;

  // Farthest from plane (i0, i1, i2)
  const p2 = pts[i2];
  const triN = normalize3(...cross3(lx, ly, lz, p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]));
  let i3 = -1;
  let maxPlaneDist = -1;
  for (let i = 0; i < pts.length; i++) {
    if (i === i0 || i === i1 || i === i2) continue;
    const d = Math.abs(dot3(pts[i][0] - p0[0], pts[i][1] - p0[1], pts[i][2] - p0[2], triN[0], triN[1], triN[2]));
    if (d > maxPlaneDist) { maxPlaneDist = d; i3 = i; }
  }
  if (i3 < 0 || maxPlaneDist <= planeEps) return empty;

  const p3 = pts[i3];
  const center = [
    0.25 * (p0[0] + p1[0] + p2[0] + p3[0]),
    0.25 * (p0[1] + p1[1] + p2[1] + p3[1]),
    0.25 * (p0[2] + p1[2] + p2[2] + p3[2]),
  ];

  const makeFace = (a, b, c) => {
    const va = pts[a], vb = pts[b], vc = pts[c];
    let cr = cross3(vb[0] - va[0], vb[1] - va[1], vb[2] - va[2], vc[0] - va[0], vc[1] - va[1], vc[2] - va[2]);
    const len = Math.hypot(cr[0], cr[1], cr[2]);
    if (len <= 1e-16) return null;
    let nx = cr[0] / len, ny = cr[1] / len, nz = cr[2] / len;
    let ib = b, ic = c;
    if (nx * (center[0] - va[0]) + ny * (center[1] - va[1]) + nz * (center[2] - va[2]) > 0) {
      nx = -nx; ny = -ny; nz = -nz;
      ib = c; ic = b;
    }
    return { a, b: ib, c: ic, n: [nx, ny, nz], d: nx * va[0] + ny * va[1] + nz * va[2] };
  };

  let faces = [
    makeFace(i0, i1, i2),
    makeFace(i0, i2, i3),
    makeFace(i0, i3, i1),
    makeFace(i1, i3, i2),
  ].filter(Boolean);

  const used = new Uint8Array(pts.length);
  used[i0] = used[i1] = used[i2] = used[i3] = 1;

  // Deterministic global Quickhull: always pick the point farthest outside any active face.
  const maxSteps = pts.length * 4;
  for (let step = 0; step < maxSteps; step++) {
    let bestPt = -1;
    let bestDist = planeEps;
    for (let i = 0; i < pts.length; i++) {
      if (used[i]) continue;
      const p = pts[i];
      let maxD = -Infinity;
      for (let f = 0; f < faces.length; f++) {
        const fc = faces[f];
        const d = fc.n[0] * p[0] + fc.n[1] * p[1] + fc.n[2] * p[2] - fc.d;
        if (d > maxD) maxD = d;
      }
      if (maxD <= planeEps) {
        used[i] = 1; // Interior or coplanar; discard permanently
      } else if (maxD > bestDist) {
        bestDist = maxD;
        bestPt = i;
      }
    }
    if (bestPt === -1) break;
    used[bestPt] = 1;
    const apex = pts[bestPt];

    const kept = [];
    const edgeCount = new Map();
    const edgeDir = new Map();
    const addEdge = (u, v) => {
      const k = u < v ? `${u}|${v}` : `${v}|${u}`;
      edgeCount.set(k, (edgeCount.get(k) || 0) + 1);
      if (!edgeDir.has(k)) edgeDir.set(k, [u, v]);
    };

    for (let f = 0; f < faces.length; f++) {
      const fc = faces[f];
      const d = fc.n[0] * apex[0] + fc.n[1] * apex[1] + fc.n[2] * apex[2] - fc.d;
      if (d > planeEps) {
        addEdge(fc.a, fc.b);
        addEdge(fc.b, fc.c);
        addEdge(fc.c, fc.a);
      } else {
        kept.push(fc);
      }
    }

    // Verify horizon forms a clean simple boundary (every horizon edge has count 1, max count 2)
    let validHorizon = true;
    const horizon = [];
    for (const [k, cnt] of edgeCount.entries()) {
      if (cnt > 2) { validHorizon = false; break; }
      if (cnt === 1) horizon.push(edgeDir.get(k));
    }
    if (!validHorizon || horizon.length < 3) continue;

    const newFaces = [];
    for (let h = 0; h < horizon.length; h++) {
      const [u, v] = horizon[h];
      const nf = makeFace(u, v, bestPt);
      if (nf) newFaces.push(nf);
    }
    if (newFaces.length < 3) continue;
    faces = kept.concat(newFaces);
  }

  // Compact referenced vertices
  const remap = new Int32Array(pts.length).fill(-1);
  const outPos = [];
  const outIdx = new Uint32Array(faces.length * 3);
  let outVerts = 0;
  let signedVol6 = 0;

  for (let f = 0; f < faces.length; f++) {
    const fc = faces[f];
    const verts = [fc.a, fc.b, fc.c];
    for (let k = 0; k < 3; k++) {
      const orig = verts[k];
      if (remap[orig] === -1) {
        remap[orig] = outVerts++;
        outPos.push(pts[orig][0], pts[orig][1], pts[orig][2]);
      }
      outIdx[f * 3 + k] = remap[orig];
    }
    const va = pts[fc.a], vb = pts[fc.b], vc = pts[fc.c];
    const ax = va[0] - center[0], ay = va[1] - center[1], az = va[2] - center[2];
    const bx = vb[0] - center[0], by = vb[1] - center[1], bz = vb[2] - center[2];
    const cx = vc[0] - center[0], cy = vc[1] - center[1], cz = vc[2] - center[2];
    signedVol6 += dot3(ax, ay, az, ...cross3(bx, by, bz, cx, cy, cz));
  }

  return {
    positions: new Float32Array(outPos),
    indices: outIdx,
    vertexCount: outVerts,
    triCount: faces.length,
    volume: Math.abs(signedVol6) / 6,
  };
}

// ---------------------------------------------------------------------------
// 7. Garland–Heckbert QEM mesh simplification (MH-027)
// ---------------------------------------------------------------------------
class MinHeap {
  constructor() { this.items = []; }
  get size() { return this.items.length; }
  push(item) {
    const a = this.items;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].cost <= a[i].cost) break;
      const t = a[p]; a[p] = a[i]; a[i] = t;
      i = p;
    }
  }
  pop() {
    const a = this.items;
    if (a.length === 0) return null;
    const top = a[0];
    const last = a.pop();
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      const n = a.length;
      while (true) {
        const l = (i << 1) + 1;
        const r = l + 1;
        let s = i;
        if (l < n && a[l].cost < a[s].cost) s = l;
        if (r < n && a[r].cost < a[s].cost) s = r;
        if (s === i) break;
        const t = a[i]; a[i] = a[s]; a[s] = t;
        i = s;
      }
    }
    return top;
  }
}

function addPlaneQuadric(Q, off, nx, ny, nz, d, w) {
  Q[off]     += w * nx * nx;
  Q[off + 1] += w * nx * ny;
  Q[off + 2] += w * nx * nz;
  Q[off + 3] += w * nx * d;
  Q[off + 4] += w * ny * ny;
  Q[off + 5] += w * ny * nz;
  Q[off + 6] += w * ny * d;
  Q[off + 7] += w * nz * nz;
  Q[off + 8] += w * nz * d;
  Q[off + 9] += w * d * d;
}

function evalQuadric(q00, q01, q02, q03, q11, q12, q13, q22, q23, q33, x, y, z) {
  return (
    q00 * x * x + 2 * q01 * x * y + 2 * q02 * x * z + 2 * q03 * x +
    q11 * y * y + 2 * q12 * y * z + 2 * q13 * y +
    q22 * z * z + 2 * q23 * z + q33
  );
}

function computeEdgeCollapse(u, v, pos, Q) {
  const uo = u * 10, vo = v * 10;
  const q00 = Q[uo] + Q[vo];
  const q01 = Q[uo + 1] + Q[vo + 1];
  const q02 = Q[uo + 2] + Q[vo + 2];
  const q03 = Q[uo + 3] + Q[vo + 3];
  const q11 = Q[uo + 4] + Q[vo + 4];
  const q12 = Q[uo + 5] + Q[vo + 5];
  const q13 = Q[uo + 6] + Q[vo + 6];
  const q22 = Q[uo + 7] + Q[vo + 7];
  const q23 = Q[uo + 8] + Q[vo + 8];
  const q33 = Q[uo + 9] + Q[vo + 9];

  const ux = pos[u * 3], uy = pos[u * 3 + 1], uz = pos[u * 3 + 2];
  const vx = pos[v * 3], vy = pos[v * 3 + 1], vz = pos[v * 3 + 2];
  const mx = 0.5 * (ux + vx), my = 0.5 * (uy + vy), mz = 0.5 * (uz + vz);
  const edgeLen = Math.hypot(vx - ux, vy - uy, vz - uz);

  // Solve 3x3 symmetric linear system A x = -b
  const det =
    q00 * (q11 * q22 - q12 * q12) -
    q01 * (q01 * q22 - q12 * q02) +
    q02 * (q01 * q12 - q11 * q02);

  let bestX = mx, bestY = my, bestZ = mz;
  let bestErr = Math.max(0, evalQuadric(q00, q01, q02, q03, q11, q12, q13, q22, q23, q33, mx, my, mz));

  const eu = Math.max(0, evalQuadric(q00, q01, q02, q03, q11, q12, q13, q22, q23, q33, ux, uy, uz));
  if (eu < bestErr) { bestErr = eu; bestX = ux; bestY = uy; bestZ = uz; }
  const ev = Math.max(0, evalQuadric(q00, q01, q02, q03, q11, q12, q13, q22, q23, q33, vx, vy, vz));
  if (ev < bestErr) { bestErr = ev; bestX = vx; bestY = vy; bestZ = vz; }

  const normScale = Math.max(1, q00 * q11 * q22);
  if (Math.abs(det) > 1e-10 * normScale && Number.isFinite(det)) {
    const inv = 1 / det;
    const sx = (-q03 * (q11 * q22 - q12 * q12) + q01 * (q13 * q22 - q12 * q23) - q02 * (q13 * q12 - q11 * q23)) * inv;
    const sy = (q00 * (-q13 * q22 + q12 * q23) + q03 * (q01 * q22 - q12 * q02) + q02 * (-q01 * q23 + q13 * q02)) * inv;
    const sz = (q00 * (-q11 * q23 + q12 * q13) - q01 * (-q01 * q23 + q13 * q02) - q03 * (q01 * q12 - q11 * q02)) * inv;
    if (isFinite3(sx, sy, sz) && Math.hypot(sx - mx, sy - my, sz - mz) <= Math.max(2 * edgeLen, 1e-6)) {
      const es = Math.max(0, evalQuadric(q00, q01, q02, q03, q11, q12, q13, q22, q23, q33, sx, sy, sz));
      if (Number.isFinite(es) && es < bestErr) {
        bestErr = es; bestX = sx; bestY = sy; bestZ = sz;
      }
    }
  }

  return { cost: Number.isFinite(bestErr) ? bestErr : 0, x: bestX, y: bestY, z: bestZ };
}

export function simplifyMeshQEM(mesh, targetRatio = 0.5) {
  const { positions: inPos, indices: inIdx, vCount, triCount: rawTriCount } = sanitizeMesh(mesh);
  if (vCount === 0 || rawTriCount === 0) {
    return {
      positions: new Float32Array(0),
      indices: new Uint32Array(0),
      normals: new Float32Array(0),
      origTris: 0,
      outTris: 0,
      maxError: 0,
    };
  }

  // Copy valid non-degenerate triangles
  const pos = new Float64Array(vCount * 3);
  for (let i = 0; i < vCount * 3; i++) pos[i] = Number.isFinite(inPos[i]) ? inPos[i] : 0;

  const tris = [];
  for (let t = 0; t < rawTriCount; t++) {
    const o = t * 3;
    const a = inIdx[o], b = inIdx[o + 1], c = inIdx[o + 2];
    if (a >= vCount || b >= vCount || c >= vCount) continue;
    if (a === b || b === c || c === a) continue;
    if (!isFinite3(inPos[a * 3], inPos[a * 3 + 1], inPos[a * 3 + 2]) ||
        !isFinite3(inPos[b * 3], inPos[b * 3 + 1], inPos[b * 3 + 2]) ||
        !isFinite3(inPos[c * 3], inPos[c * 3 + 1], inPos[c * 3 + 2])) continue;
    tris.push(a, b, c);
  }
  const origTris = tris.length / 3;
  if (origTris === 0) {
    return {
      positions: new Float32Array(0),
      indices: new Uint32Array(0),
      normals: new Float32Array(0),
      origTris: 0,
      outTris: 0,
      maxError: 0,
    };
  }

  const ratio = Number.isFinite(targetRatio) ? Math.max(0, Math.min(1, targetRatio)) : 0.5;
  const targetTris = ratio >= 1 ? origTris : Math.max(ratio > 0 ? 4 : 0, Math.floor(origTris * ratio));
  if (origTris <= targetTris) {
    const outPos = new Float32Array(pos);
    const outIdx = new Uint32Array(tris);
    return {
      positions: outPos,
      indices: outIdx,
      normals: computeNormalsInternal(outPos, outIdx),
      origTris,
      outTris: origTris,
      maxError: 0,
    };
  }

  const triAlive = new Uint8Array(origTris).fill(1);
  const vertAlive = new Uint8Array(vCount).fill(1);
  const vertVersion = new Uint32Array(vCount);
  const vertTris = Array.from({ length: vCount }, () => new Set());
  const Q = new Float64Array(vCount * 10);
  const edgeUse = new Map();

  for (let t = 0; t < origTris; t++) {
    const a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2];
    vertTris[a].add(t);
    vertTris[b].add(t);
    vertTris[c].add(t);

    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
    const e1x = pos[b * 3] - ax, e1y = pos[b * 3 + 1] - ay, e1z = pos[b * 3 + 2] - az;
    const e2x = pos[c * 3] - ax, e2y = pos[c * 3 + 1] - ay, e2z = pos[c * 3 + 2] - az;
    const cr = cross3(e1x, e1y, e1z, e2x, e2y, e2z);
    const area2 = Math.hypot(cr[0], cr[1], cr[2]);
    if (area2 > EPS) {
      const nx = cr[0] / area2, ny = cr[1] / area2, nz = cr[2] / area2;
      const d = -(nx * ax + ny * ay + nz * az);
      const w = 0.5 * area2;
      addPlaneQuadric(Q, a * 10, nx, ny, nz, d, w);
      addPlaneQuadric(Q, b * 10, nx, ny, nz, d, w);
      addPlaneQuadric(Q, c * 10, nx, ny, nz, d, w);
    }

    const pairs = [[a, b, c], [b, c, a], [c, a, b]];
    for (const [u, v, opp] of pairs) {
      const k = u < v ? `${u}|${v}` : `${v}|${u}`;
      const prev = edgeUse.get(k);
      if (!prev) edgeUse.set(k, { u: Math.min(u, v), v: Math.max(u, v), count: 1, t, opp });
      else prev.count++;
    }
  }

  // Penalize open boundary edges with perpendicular constraint planes
  for (const e of edgeUse.values()) {
    if (e.count !== 1) continue;
    const { u, v, opp } = e;
    const ux = pos[u * 3], uy = pos[u * 3 + 1], uz = pos[u * 3 + 2];
    const ex = pos[v * 3] - ux, ey = pos[v * 3 + 1] - uy, ez = pos[v * 3 + 2] - uz;
    const eLen = Math.hypot(ex, ey, ez);
    if (eLen <= EPS) continue;
    const fx = pos[opp * 3] - ux, fy = pos[opp * 3 + 1] - uy, fz = pos[opp * 3 + 2] - uz;
    const fn = cross3(ex, ey, ez, fx, fy, fz);
    const bn = normalize3(...cross3(ex, ey, ez, fn[0], fn[1], fn[2]));
    const d = -(bn[0] * ux + bn[1] * uy + bn[2] * uz);
    const w = 50 * eLen;
    addPlaneQuadric(Q, u * 10, bn[0], bn[1], bn[2], d, w);
    addPlaneQuadric(Q, v * 10, bn[0], bn[1], bn[2], d, w);
  }

  const heap = new MinHeap();
  for (const e of edgeUse.values()) {
    const c = computeEdgeCollapse(e.u, e.v, pos, Q);
    heap.push({ cost: c.cost, x: c.x, y: c.y, z: c.z, u: e.u, v: e.v, vu: 0, vv: 0 });
  }

  let liveTris = origTris;
  let maxError = 0;

  const getNeighbors = (v) => {
    const nb = new Set();
    for (const t of vertTris[v]) {
      if (!triAlive[t]) continue;
      const a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2];
      if (a !== v) nb.add(a);
      if (b !== v) nb.add(b);
      if (c !== v) nb.add(c);
    }
    return nb;
  };

  while (liveTris > targetTris && heap.size > 0) {
    const entry = heap.pop();
    const { u, v, vu, vv, x, y, z, cost } = entry;
    if (!vertAlive[u] || !vertAlive[v] || u === v) continue;
    if (vertVersion[u] !== vu || vertVersion[v] !== vv) continue;

    // Gather shared triangles and incident triangles
    const shared = [];
    for (const t of vertTris[u]) {
      if (!triAlive[t]) continue;
      if (vertTris[v].has(t)) shared.push(t);
    }
    if (shared.length === 0) continue;

    // Link condition prevents non-manifold pinches on closed surfaces
    const nbU = getNeighbors(u);
    const nbV = getNeighbors(v);
    let commonCount = 0;
    for (const w of nbU) {
      if (w !== v && nbV.has(w)) commonCount++;
    }
    if (commonCount !== shared.length) continue;

    // Normal-flip guard on all surviving triangles incident to u or v
    let flip = false;
    const sharedSet = new Set(shared);
    const checkSet = (set, movingVert) => {
      for (const t of set) {
        if (!triAlive[t] || sharedSet.has(t)) continue;
        const a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2];
        const o0 = pos[a * 3], o1 = pos[a * 3 + 1], o2 = pos[a * 3 + 2];
        const p1 = [pos[b * 3] - o0, pos[b * 3 + 1] - o1, pos[b * 3 + 2] - o2];
        const p2 = [pos[c * 3] - o0, pos[c * 3 + 1] - o1, pos[c * 3 + 2] - o2];
        const oldN = cross3(p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
        const oldLen = Math.hypot(oldN[0], oldN[1], oldN[2]);
        if (oldLen <= 1e-16) continue;

        const na = a === movingVert ? [x, y, z] : [pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]];
        const nb = b === movingVert ? [x, y, z] : [pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]];
        const nc = c === movingVert ? [x, y, z] : [pos[c * 3], pos[c * 3 + 1], pos[c * 3 + 2]];
        const newN = cross3(nb[0] - na[0], nb[1] - na[1], nb[2] - na[2], nc[0] - na[0], nc[1] - na[1], nc[2] - na[2]);
        const newLen = Math.hypot(newN[0], newN[1], newN[2]);
        if (newLen <= 1e-16 || dot3(oldN[0], oldN[1], oldN[2], newN[0], newN[1], newN[2]) <= 0) {
          return true;
        }
      }
      return false;
    };
    if (checkSet(vertTris[u], u) || checkSet(vertTris[v], v)) flip = true;
    if (flip) continue;

    // Commit collapse: merge v into u
    for (let i = 0; i < shared.length; i++) {
      const t = shared[i];
      triAlive[t] = 0;
      liveTris--;
      const a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2];
      vertTris[a].delete(t);
      vertTris[b].delete(t);
      vertTris[c].delete(t);
    }

    for (const t of vertTris[v]) {
      if (!triAlive[t]) continue;
      if (tris[t * 3] === v) tris[t * 3] = u;
      if (tris[t * 3 + 1] === v) tris[t * 3 + 1] = u;
      if (tris[t * 3 + 2] === v) tris[t * 3 + 2] = u;
      vertTris[u].add(t);
    }
    vertTris[v].clear();
    vertAlive[v] = 0;

    pos[u * 3] = x;
    pos[u * 3 + 1] = y;
    pos[u * 3 + 2] = z;
    const uo = u * 10, vo = v * 10;
    for (let k = 0; k < 10; k++) Q[uo + k] += Q[vo + k];
    vertVersion[u]++;

    const geomErr = Math.sqrt(Math.max(0, cost));
    if (geomErr > maxError) maxError = geomErr;

    const newNb = getNeighbors(u);
    const vuNew = vertVersion[u];
    for (const w of newNb) {
      if (!vertAlive[w] || w === u) continue;
      const c = computeEdgeCollapse(u, w, pos, Q);
      heap.push({
        cost: c.cost, x: c.x, y: c.y, z: c.z,
        u, v: w, vu: vuNew, vv: vertVersion[w],
      });
    }
  }

  // Compact surviving vertices and triangles
  const remap = new Int32Array(vCount).fill(-1);
  const outPos = [];
  const outIdx = [];
  let nextVert = 0;
  for (let t = 0; t < origTris; t++) {
    if (!triAlive[t]) continue;
    const a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2];
    if (a === b || b === c || c === a) continue;
    const tri = [a, b, c];
    for (let k = 0; k < 3; k++) {
      const vi = tri[k];
      if (remap[vi] === -1) {
        remap[vi] = nextVert++;
        outPos.push(pos[vi * 3], pos[vi * 3 + 1], pos[vi * 3 + 2]);
      }
      outIdx.push(remap[vi]);
    }
  }

  const finalPos = new Float32Array(outPos);
  const finalIdx = new Uint32Array(outIdx);
  return {
    positions: finalPos,
    indices: finalIdx,
    normals: computeNormalsInternal(finalPos, finalIdx),
    origTris,
    outTris: finalIdx.length / 3,
    maxError,
  };
}

// ---------------------------------------------------------------------------
// 8. Spatial-hash vertex welding (MH-028)
// ---------------------------------------------------------------------------
export function weldMeshVertices(mesh, epsilon = 1e-5) {
  const { positions, indices, vCount, triCount } = sanitizeMesh(mesh);
  if (vCount === 0) {
    return {
      positions: new Float32Array(0),
      indices: new Uint32Array(0),
      normals: new Float32Array(0),
      origVerts: 0,
      outVerts: 0,
      weldedCount: 0,
    };
  }
  const eps = Number.isFinite(epsilon) && epsilon > 0 ? epsilon : 1e-5;
  const epsSq = eps * eps;
  const invEps = 1 / eps;
  const grid = new Map();
  const remap = new Int32Array(vCount).fill(-1);
  const outPos = [];
  let outVerts = 0;

  for (let v = 0; v < vCount; v++) {
    const o = v * 3;
    const x = positions[o], y = positions[o + 1], z = positions[o + 2];
    if (!isFinite3(x, y, z)) continue;
    const cx = Math.floor(x * invEps);
    const cy = Math.floor(y * invEps);
    const cz = Math.floor(z * invEps);
    let found = -1;
    for (let dx = -1; dx <= 1 && found === -1; dx++) {
      for (let dy = -1; dy <= 1 && found === -1; dy++) {
        for (let dz = -1; dz <= 1 && found === -1; dz++) {
          const bucket = grid.get(`${cx + dx},${cy + dy},${cz + dz}`);
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            const ov = bucket[i];
            const oo = ov * 3;
            const ddx = x - outPos[oo];
            const ddy = y - outPos[oo + 1];
            const ddz = z - outPos[oo + 2];
            if (ddx * ddx + ddy * ddy + ddz * ddz <= epsSq) {
              found = ov;
              break;
            }
          }
        }
      }
    }
    if (found !== -1) {
      remap[v] = found;
    } else {
      const nv = outVerts++;
      remap[v] = nv;
      outPos.push(x, y, z);
      const key = `${cx},${cy},${cz}`;
      let bucket = grid.get(key);
      if (!bucket) { bucket = []; grid.set(key, bucket); }
      bucket.push(nv);
    }
  }

  const outIdx = [];
  for (let t = 0; t < triCount; t++) {
    const o = t * 3;
    const a = indices[o], b = indices[o + 1], c = indices[o + 2];
    if (a >= vCount || b >= vCount || c >= vCount) continue;
    const na = remap[a], nb = remap[b], nc = remap[c];
    if (na < 0 || nb < 0 || nc < 0) continue;
    if (na === nb || nb === nc || nc === na) continue;
    outIdx.push(na, nb, nc);
  }

  const finalPos = new Float32Array(outPos);
  const finalIdx = new Uint32Array(outIdx);
  return {
    positions: finalPos,
    indices: finalIdx,
    normals: computeNormalsInternal(finalPos, finalIdx),
    origVerts: vCount,
    outVerts,
    weldedCount: vCount - outVerts,
  };
}

// ---------------------------------------------------------------------------
// 9. Signed volume, surface area, centroid, closure hint (MH-029)
// ---------------------------------------------------------------------------
export function computeMeshVolumeAndCentroid(mesh) {
  const { positions, indices, vCount, triCount } = sanitizeMesh(mesh);
  if (vCount === 0 || triCount === 0) {
    return {
      signedVolume: 0,
      volume: 0,
      surfaceArea: 0,
      centroid: [0, 0, 0],
      isClosedHint: false,
    };
  }

  let rx = 0, ry = 0, rz = 0, validVerts = 0;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let v = 0; v < vCount; v++) {
    const o = v * 3;
    const x = positions[o], y = positions[o + 1], z = positions[o + 2];
    if (!isFinite3(x, y, z)) continue;
    rx += x; ry += y; rz += z; validVerts++;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  if (validVerts === 0) {
    return { signedVolume: 0, volume: 0, surfaceArea: 0, centroid: [0, 0, 0], isClosedHint: false };
  }
  rx /= validVerts; ry /= validVerts; rz /= validVerts;

  let signedVolume = 0;
  let surfaceArea = 0;
  let wcx = 0, wcy = 0, wcz = 0;
  let acx = 0, acy = 0, acz = 0;
  let validTris = 0;
  const idxDirEdges = new Map();

  const addDir = (map, kFrom, kTo) => {
    const fwd = `${kFrom}>${kTo}`;
    const rev = `${kTo}>${kFrom}`;
    const revCnt = map.get(rev) || 0;
    if (revCnt > 0) {
      if (revCnt === 1) map.delete(rev);
      else map.set(rev, revCnt - 1);
    } else {
      map.set(fwd, (map.get(fwd) || 0) + 1);
    }
  };

  for (let t = 0; t < triCount; t++) {
    const tri = validTriIndices(indices, t, vCount);
    if (!tri) continue;
    const [i0, i1, i2] = tri;
    if (i0 === i1 || i1 === i2 || i2 === i0) continue;
    const a = i0 * 3, b = i1 * 3, c = i2 * 3;
    const ax0 = positions[a], ay0 = positions[a + 1], az0 = positions[a + 2];
    const bx0 = positions[b], by0 = positions[b + 1], bz0 = positions[b + 2];
    const cx0 = positions[c], cy0 = positions[c + 1], cz0 = positions[c + 2];
    if (!isFinite3(ax0, ay0, az0) || !isFinite3(bx0, by0, bz0) || !isFinite3(cx0, cy0, cz0)) continue;

    const ax = ax0 - rx, ay = ay0 - ry, az = az0 - rz;
    const bx = bx0 - rx, by = by0 - ry, bz = bz0 - rz;
    const cx = cx0 - rx, cy = cy0 - ry, cz = cz0 - rz;
    const cr = cross3(bx - ax, by - ay, bz - az, cx - ax, cy - ay, cz - az);
    const area = 0.5 * Math.hypot(cr[0], cr[1], cr[2]);
    if (area <= 1e-16) continue;

    validTris++;
    surfaceArea += area;
    const tmx = (ax + bx + cx) / 3;
    const tmy = (ay + by + cy) / 3;
    const tmz = (az + bz + cz) / 3;
    acx += area * tmx; acy += area * tmy; acz += area * tmz;

    const tetVol = dot3(ax, ay, az, ...cross3(bx, by, bz, cx, cy, cz)) / 6;
    signedVolume += tetVol;
    wcx += tetVol * 0.25 * (ax + bx + cx);
    wcy += tetVol * 0.25 * (ay + by + cy);
    wcz += tetVol * 0.25 * (az + bz + cz);

    addDir(idxDirEdges, i0, i1);
    addDir(idxDirEdges, i1, i2);
    addDir(idxDirEdges, i2, i0);
  }

  let isClosedHint = validTris > 0 && idxDirEdges.size === 0;
  if (validTris > 0 && !isClosedHint) {
    // Retry with position-quantized half-edges so split-normal closed boxes detect as closed.
    const scale = Math.max(1, maxX - minX, maxY - minY, maxZ - minZ);
    const invEps = 1 / (1e-5 * scale);
    const posDirEdges = new Map();
    for (let t = 0; t < triCount; t++) {
      const tri = validTriIndices(indices, t, vCount);
      if (!tri) continue;
      const [i0, i1, i2] = tri;
      const a = i0 * 3, b = i1 * 3, c = i2 * 3;
      const ax0 = positions[a], ay0 = positions[a + 1], az0 = positions[a + 2];
      const bx0 = positions[b], by0 = positions[b + 1], bz0 = positions[b + 2];
      const cx0 = positions[c], cy0 = positions[c + 1], cz0 = positions[c + 2];
      if (!isFinite3(ax0, ay0, az0) || !isFinite3(bx0, by0, bz0) || !isFinite3(cx0, cy0, cz0)) continue;
      const cr = cross3(bx0 - ax0, by0 - ay0, bz0 - az0, cx0 - ax0, cy0 - ay0, cz0 - az0);
      if (0.5 * Math.hypot(cr[0], cr[1], cr[2]) <= 1e-16) continue;
      const k0 = quantKey(ax0, ay0, az0, invEps);
      const k1 = quantKey(bx0, by0, bz0, invEps);
      const k2 = quantKey(cx0, cy0, cz0, invEps);
      if (k0 === k1 || k1 === k2 || k2 === k0) continue;
      addDir(posDirEdges, k0, k1);
      addDir(posDirEdges, k1, k2);
      addDir(posDirEdges, k2, k0);
    }
    isClosedHint = posDirEdges.size === 0;
  }

  let centroid;
  if (Math.abs(signedVolume) > 1e-12) {
    centroid = [rx + wcx / signedVolume, ry + wcy / signedVolume, rz + wcz / signedVolume];
  } else if (surfaceArea > 1e-12) {
    centroid = [rx + acx / surfaceArea, ry + acy / surfaceArea, rz + acz / surfaceArea];
  } else {
    centroid = [rx, ry, rz];
  }

  return {
    signedVolume,
    volume: Math.abs(signedVolume),
    surfaceArea,
    centroid,
    isClosedHint,
  };
}

// ---------------------------------------------------------------------------
// 10. Deterministic hemisphere raycast vertex AO (MH-030)
// ---------------------------------------------------------------------------
export function computeVertexAO(mesh, options = {}) {
  const { positions, indices, normals: inNormals, vCount } = sanitizeMesh(mesh);
  if (vCount === 0) return new Float32Array(0);
  const rays = Math.max(0, Math.floor(options?.rays ?? 12));
  const radius = Number.isFinite(options?.radius) && options.radius > 0 ? options.radius : 1.0;
  const seed = (options?.seed ?? 42) | 0;
  const ao = new Float32Array(vCount);
  ao.fill(1);
  if (rays === 0 || indices.length < 3) return ao;

  const normals = inNormals || computeNormalsInternal(positions, indices);
  const bvh = buildMeshBVH(mesh);
  if (bvh.triCount === 0) return ao;

  // Deterministic Fibonacci hemisphere sample directions in local (+Z) tangent space
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const localDirs = [];
  for (let i = 0; i < rays; i++) {
    const z = (i + 0.5) / rays;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    const phi = i * goldenAngle;
    localDirs.push([r * Math.cos(phi), r * Math.sin(phi), z]);
  }

  const bias = Math.max(1e-4, radius * 1e-3);
  const orig = [0, 0, 0];
  const dir = [0, 0, 0];

  for (let v = 0; v < vCount; v++) {
    const o = v * 3;
    const px = positions[o], py = positions[o + 1], pz = positions[o + 2];
    if (!isFinite3(px, py, pz)) continue;
    let nx = normals[o], ny = normals[o + 1], nz = normals[o + 2];
    if (!isFinite3(nx, ny, nz) || Math.hypot(nx, ny, nz) < EPS) {
      nx = 0; ny = 1; nz = 0;
    } else {
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv; ny *= inv; nz *= inv;
    }

    const rng = mulberry32(seed ^ Math.imul(v + 1, 0x9e3779b1));
    const twist = rng() * Math.PI * 2;
    const ct = Math.cos(twist), st = Math.sin(twist);

    const ref = Math.abs(nz) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const t0 = normalize3(...cross3(ref[0], ref[1], ref[2], nx, ny, nz));
    const b0 = cross3(nx, ny, nz, t0[0], t0[1], t0[2]);
    // Apply deterministic azimuthal twist
    const tx = ct * t0[0] + st * b0[0];
    const ty = ct * t0[1] + st * b0[1];
    const tz = ct * t0[2] + st * b0[2];
    const bx = -st * t0[0] + ct * b0[0];
    const by = -st * t0[1] + ct * b0[1];
    const bz = -st * t0[2] + ct * b0[2];

    orig[0] = px + nx * bias;
    orig[1] = py + ny * bias;
    orig[2] = pz + nz * bias;

    let occ = 0;
    for (let r = 0; r < rays; r++) {
      const ld = localDirs[r];
      dir[0] = ld[0] * tx + ld[1] * bx + ld[2] * nx;
      dir[1] = ld[0] * ty + ld[1] * by + ld[2] * ny;
      dir[2] = ld[0] * tz + ld[1] * bz + ld[2] * nz;
      const res = raycastMeshBVH(bvh, mesh, orig, dir, { maxT: radius, cullBackface: false });
      if (res.hit) {
        occ += Math.max(0, 1 - res.t / radius);
      }
    }
    ao[v] = Math.max(0, Math.min(1, 1 - occ / rays));
  }

  return ao;
}

// ---------------------------------------------------------------------------
// 11. Best-fit shelf UV rectangle packer (MH-031)
// ---------------------------------------------------------------------------
export function packRectanglesShelf(rects, options = {}) {
  if (!rects || rects.length === 0) {
    return { width: 0, height: 0, placements: [], efficiency: 0, overflow: false };
  }
  const maxWidth = Math.max(1, Math.floor(options?.maxWidth ?? 1024));
  const padding = Number.isFinite(options?.padding) && options.padding >= 0 ? options.padding : 2;

  const items = rects.map((r, index) => {
    const rw = Number(r?.w ?? r?.width ?? 0);
    const rh = Number(r?.h ?? r?.height ?? 0);
    const w = Number.isFinite(rw) && rw > 0 ? rw : 0;
    const h = Number.isFinite(rh) && rh > 0 ? rh : 0;
    return { index, id: r?.id !== undefined ? r.id : index, w, h };
  });

  // Sort tallest first (BFDH), ties widest first then original index for determinism
  items.sort((a, b) => (b.h - a.h) || (b.w - a.w) || (a.index - b.index));

  const shelves = [];
  const placements = new Array(items.length);
  let overflow = false;
  let totalArea = 0;
  let usedW = 0;
  let usedH = 0;

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.w === 0 || it.h === 0) {
      placements[it.index] = { id: it.id, index: it.index, x: 0, y: 0, w: it.w, h: it.h };
      continue;
    }

    if (it.w > maxWidth) overflow = true;

    let bestShelf = -1;
    let bestWaste = Infinity;
    for (let s = 0; s < shelves.length; s++) {
      const sh = shelves[s];
      if (it.h <= sh.height && sh.cursorX + it.w <= maxWidth) {
        const waste = maxWidth - (sh.cursorX + it.w);
        if (waste < bestWaste) {
          bestWaste = waste;
          bestShelf = s;
        }
      }
    }

    let x, y;
    if (bestShelf !== -1) {
      const sh = shelves[bestShelf];
      x = sh.cursorX;
      y = sh.y;
      sh.cursorX += it.w + padding;
    } else {
      const last = shelves.length > 0 ? shelves[shelves.length - 1] : null;
      y = last ? last.y + last.height + padding : 0;
      x = 0;
      shelves.push({ y, height: it.h, cursorX: it.w + padding });
    }

    placements[it.index] = { id: it.id, index: it.index, x, y, w: it.w, h: it.h };
    totalArea += it.w * it.h;
    if (x + it.w > usedW) usedW = x + it.w;
    if (y + it.h > usedH) usedH = y + it.h;
  }

  const atlasArea = usedW * usedH;
  return {
    width: usedW,
    height: usedH,
    placements,
    efficiency: atlasArea > 0 ? Math.min(1, totalArea / atlasArea) : 0,
    overflow,
  };
}

// ---------------------------------------------------------------------------
// 13. Branch-and-bound BVH closest-point query (NH-022)
// ---------------------------------------------------------------------------
function pointAABBDistSq(px, py, pz, node) {
  let d = 0;
  if (px < node.minX) d += (node.minX - px) ** 2;
  else if (px > node.maxX) d += (px - node.maxX) ** 2;
  if (py < node.minY) d += (node.minY - py) ** 2;
  else if (py > node.maxY) d += (py - node.maxY) ** 2;
  if (pz < node.minZ) d += (node.minZ - pz) ** 2;
  else if (pz > node.maxZ) d += (pz - node.maxZ) ** 2;
  return d;
}

export function distanceToMeshBVH(bvh, mesh, point) {
  const empty = { distance: Infinity, point: null, triIndex: -1, bary: [0, 0, 0] };
  if (!bvh || !bvh.nodes || bvh.nodes.length === 0 || !point) return empty;
  const px = point[0], py = point[1], pz = point[2];
  if (!isFinite3(px, py, pz)) return empty;

  const { positions, indices, vCount } = sanitizeMesh(mesh);
  const nodes = bvh.nodes;
  const triIndices = bvh.triIndices;

  let bestDistSq = Infinity;
  let bestPt = null;
  let bestTri = -1;
  let bestBary = [0, 0, 0];

  const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0];
  const stack = [{ idx: 0, distSq: pointAABBDistSq(px, py, pz, nodes[0]) }];

  while (stack.length > 0) {
    const item = stack.pop();
    if (item.distSq >= bestDistSq) continue;
    const node = nodes[item.idx];
    if (node.isLeaf) {
      const end = node.triStart + node.triCount;
      for (let i = node.triStart; i < end; i++) {
        const triIdx = triIndices[i];
        const o = triIdx * 3;
        const i0 = indices[o], i1 = indices[o + 1], i2 = indices[o + 2];
        if (i0 >= vCount || i1 >= vCount || i2 >= vCount) continue;
        a[0] = positions[i0 * 3]; a[1] = positions[i0 * 3 + 1]; a[2] = positions[i0 * 3 + 2];
        b[0] = positions[i1 * 3]; b[1] = positions[i1 * 3 + 1]; b[2] = positions[i1 * 3 + 2];
        c[0] = positions[i2 * 3]; c[1] = positions[i2 * 3 + 1]; c[2] = positions[i2 * 3 + 2];
        const res = closestPointOnTriangle(point, a, b, c);
        if (res.distSq < bestDistSq) {
          bestDistSq = res.distSq;
          bestPt = res.point;
          bestTri = triIdx;
          bestBary = res.bary;
        }
      }
    } else {
      const l = node.left, r = node.right;
      const dl = pointAABBDistSq(px, py, pz, nodes[l]);
      const dr = pointAABBDistSq(px, py, pz, nodes[r]);
      if (dl < dr) {
        if (dr < bestDistSq) stack.push({ idx: r, distSq: dr });
        if (dl < bestDistSq) stack.push({ idx: l, distSq: dl });
      } else {
        if (dl < bestDistSq) stack.push({ idx: l, distSq: dl });
        if (dr < bestDistSq) stack.push({ idx: r, distSq: dr });
      }
    }
  }

  return {
    distance: Number.isFinite(bestDistSq) ? Math.sqrt(Math.max(0, bestDistSq)) : Infinity,
    point: bestPt,
    triIndex: bestTri,
    bary: bestBary,
  };
}

// ---------------------------------------------------------------------------
// 14. Laplacian / Taubin shrink-free mesh smoothing (NH-023)
// ---------------------------------------------------------------------------
export function laplacianSmoothMesh(mesh, options = {}) {
  const { positions, indices, vCount, triCount } = sanitizeMesh(mesh);
  if (vCount === 0) {
    return { positions: new Float32Array(0), indices: new Uint32Array(0), normals: new Float32Array(0) };
  }
  const iterations = Math.max(0, Math.floor(options?.iterations ?? 2));
  const lambda = Number.isFinite(options?.lambda) ? options.lambda : 0.45;
  const mu = Number.isFinite(options?.mu) ? options.mu : -0.47;

  const cur = new Float32Array(positions);
  for (let v = 0; v < vCount; v++) {
    const o = v * 3;
    if (!isFinite3(cur[o], cur[o + 1], cur[o + 2])) {
      cur[o] = 0; cur[o + 1] = 0; cur[o + 2] = 0;
    }
  }
  const outIdx = new Uint32Array(indices);
  if (iterations === 0 || triCount === 0) {
    return { positions: cur, indices: outIdx, normals: computeNormalsInternal(cur, outIdx) };
  }

  const adj = Array.from({ length: vCount }, () => new Set());
  const edgeCounts = new Map();
  const addEdge = (a, b) => {
    adj[a].add(b);
    adj[b].add(a);
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    edgeCounts.set(k, (edgeCounts.get(k) || 0) + 1);
  };

  for (let t = 0; t < triCount; t++) {
    const tri = validTriIndices(outIdx, t, vCount);
    if (!tri) continue;
    const [a, b, c] = tri;
    if (a === b || b === c || c === a) continue;
    addEdge(a, b);
    addEdge(b, c);
    addEdge(c, a);
  }

  const isBoundary = new Uint8Array(vCount);
  for (const [k, cnt] of edgeCounts.entries()) {
    if (cnt === 1) {
      const sep = k.indexOf('|');
      isBoundary[Number(k.slice(0, sep))] = 1;
      isBoundary[Number(k.slice(sep + 1))] = 1;
    }
  }

  const adjArr = adj.map((s) => Array.from(s));
  const tmp = new Float32Array(cur.length);

  const smoothPass = (src, dst, weight) => {
    for (let v = 0; v < vCount; v++) {
      const o = v * 3;
      const nb = adjArr[v];
      if (isBoundary[v] || nb.length === 0) {
        dst[o] = src[o]; dst[o + 1] = src[o + 1]; dst[o + 2] = src[o + 2];
        continue;
      }
      let mx = 0, my = 0, mz = 0;
      for (let i = 0; i < nb.length; i++) {
        const no = nb[i] * 3;
        mx += src[no]; my += src[no + 1]; mz += src[no + 2];
      }
      const inv = 1 / nb.length;
      const lx = mx * inv - src[o];
      const ly = my * inv - src[o + 1];
      const lz = mz * inv - src[o + 2];
      dst[o] = src[o] + weight * lx;
      dst[o + 1] = src[o + 1] + weight * ly;
      dst[o + 2] = src[o + 2] + weight * lz;
    }
  };

  for (let it = 0; it < iterations; it++) {
    smoothPass(cur, tmp, lambda);
    if (mu !== 0) {
      smoothPass(tmp, cur, mu);
    } else {
      cur.set(tmp);
    }
  }

  return {
    positions: cur,
    indices: outIdx,
    normals: computeNormalsInternal(cur, outIdx),
  };
}

// ---------------------------------------------------------------------------
// 15. Silhouette edge extraction (NH-024)
// ---------------------------------------------------------------------------
export function extractSilhouetteEdges(mesh, viewPos) {
  const { positions, indices, vCount, triCount } = sanitizeMesh(mesh);
  if (vCount === 0 || triCount === 0 || !viewPos || !isFinite3(viewPos[0], viewPos[1], viewPos[2])) {
    return { edges: new Uint32Array(0), edgeCount: 0 };
  }

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let v = 0; v < vCount; v++) {
    const o = v * 3;
    const x = positions[o], y = positions[o + 1], z = positions[o + 2];
    if (!isFinite3(x, y, z)) continue;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const scale = Math.max(1, maxX - minX, maxY - minY, maxZ - minZ);
  const invEps = 1 / (1e-5 * scale);
  const vKeys = new Array(vCount);
  for (let v = 0; v < vCount; v++) {
    const o = v * 3;
    if (isFinite3(positions[o], positions[o + 1], positions[o + 2])) {
      vKeys[v] = quantKey(positions[o], positions[o + 1], positions[o + 2], invEps);
    }
  }

  // Track position-keyed undirected edges so split-normal cubes still extract silhouette edges
  const edgeMap = new Map();
  const vx = viewPos[0], vy = viewPos[1], vz = viewPos[2];

  for (let t = 0; t < triCount; t++) {
    const tri = validTriIndices(indices, t, vCount);
    if (!tri) continue;
    const [a, b, c] = tri;
    if (!vKeys[a] || !vKeys[b] || !vKeys[c]) continue;
    const pa = a * 3, pb = b * 3, pc = c * 3;
    const ax = positions[pa], ay = positions[pa + 1], az = positions[pa + 2];
    const e1x = positions[pb] - ax, e1y = positions[pb + 1] - ay, e1z = positions[pb + 2] - az;
    const e2x = positions[pc] - ax, e2y = positions[pc + 1] - ay, e2z = positions[pc + 2] - az;
    const n = cross3(e1x, e1y, e1z, e2x, e2y, e2z);
    if (Math.hypot(n[0], n[1], n[2]) <= EPS) continue;
    const cx = (ax + positions[pb] + positions[pc]) / 3;
    const cy = (ay + positions[pb + 1] + positions[pc + 1]) / 3;
    const cz = (az + positions[pb + 2] + positions[pc + 2]) / 3;
    const front = dot3(n[0], n[1], n[2], vx - cx, vy - cy, vz - cz) > 0;

    const pairs = [[a, b], [b, c], [c, a]];
    for (const [u, v] of pairs) {
      if (vKeys[u] === vKeys[v]) continue;
      const k = edgePosKey(vKeys[u], vKeys[v]);
      let rec = edgeMap.get(k);
      if (!rec) {
        rec = { u, v, hasFront: false, hasBack: false };
        edgeMap.set(k, rec);
      }
      if (front) rec.hasFront = true;
      else rec.hasBack = true;
    }
  }

  const out = [];
  for (const rec of edgeMap.values()) {
    if (rec.hasFront && rec.hasBack) {
      out.push(rec.u, rec.v);
    }
  }
  return { edges: new Uint32Array(out), edgeCount: out.length / 2 };
}

// ---------------------------------------------------------------------------
// 16. LOD chain generation (NH-025)
// ---------------------------------------------------------------------------
export function generateLODChain(mesh, ratios = [1.0, 0.5, 0.25]) {
  const clean = sanitizeMesh(mesh);
  const ratioList = Array.isArray(ratios) && ratios.length > 0 ? ratios : [1.0, 0.5, 0.25];
  const baseNormals = clean.normals || computeNormalsInternal(clean.positions, clean.indices);
  const chain = [];

  for (let level = 0; level < ratioList.length; level++) {
    const r = Number.isFinite(ratioList[level]) ? Math.max(0, Math.min(1, ratioList[level])) : 1;
    if (r >= 1) {
      const m = {
        positions: new Float32Array(clean.positions),
        indices: new Uint32Array(clean.indices),
        normals: new Float32Array(baseNormals),
      };
      chain.push({ level, ratio: r, mesh: m, triCount: Math.floor(m.indices.length / 3) });
    } else {
      const simp = simplifyMeshQEM(clean, r);
      const m = { positions: simp.positions, indices: simp.indices, normals: simp.normals };
      chain.push({ level, ratio: r, mesh: m, triCount: simp.outTris });
    }
  }
  return chain;
}

// ---------------------------------------------------------------------------
// 17. PCA Oriented Bounding Box via 3×3 Jacobi eigendecomposition (NH-026)
// ---------------------------------------------------------------------------
function jacobiEigen3x3(cov) {
  const A = [
    [cov[0], cov[1], cov[2]],
    [cov[1], cov[3], cov[4]],
    [cov[2], cov[4], cov[5]],
  ];
  const V = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];

  const trace = Math.abs(A[0][0]) + Math.abs(A[1][1]) + Math.abs(A[2][2]);
  const tol = 1e-14 * Math.max(1, trace);

  for (let iter = 0; iter < 50; iter++) {
    let p = 0, q = 1;
    let maxOff = Math.abs(A[0][1]);
    if (Math.abs(A[0][2]) > maxOff) { maxOff = Math.abs(A[0][2]); p = 0; q = 2; }
    if (Math.abs(A[1][2]) > maxOff) { maxOff = Math.abs(A[1][2]); p = 1; q = 2; }
    if (maxOff <= tol) break;

    const app = A[p][p], aqq = A[q][q], apq = A[p][q];
    const tau = (aqq - app) / (2 * apq);
    const t = tau >= 0 ? 1 / (tau + Math.hypot(1, tau)) : -1 / (-tau + Math.hypot(1, tau));
    const c = 1 / Math.hypot(1, t);
    const s = t * c;

    A[p][p] = app - t * apq;
    A[q][q] = aqq + t * apq;
    A[p][q] = 0;
    A[q][p] = 0;

    const r = 3 - p - q;
    const arp = A[r][p], arq = A[r][q];
    A[r][p] = A[p][r] = c * arp - s * arq;
    A[r][q] = A[q][r] = s * arp + c * arq;

    for (let i = 0; i < 3; i++) {
      const vip = V[i][p], viq = V[i][q];
      V[i][p] = c * vip - s * viq;
      V[i][q] = s * vip + c * viq;
    }
  }

  const pairs = [0, 1, 2].map((k) => ({
    val: A[k][k],
    vec: normalize3(V[0][k], V[1][k], V[2][k], k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0),
  }));
  pairs.sort((a, b) => b.val - a.val);

  const ax0 = pairs[0].vec;
  let ax1 = pairs[1].vec;
  // Re-orthogonalize for machine-precision frame
  const d01 = dot3(ax0[0], ax0[1], ax0[2], ax1[0], ax1[1], ax1[2]);
  ax1 = normalize3(ax1[0] - d01 * ax0[0], ax1[1] - d01 * ax0[1], ax1[2] - d01 * ax0[2], 0, 1, 0);
  const ax2 = normalize3(...cross3(ax0[0], ax0[1], ax0[2], ax1[0], ax1[1], ax1[2]), 0, 0, 1);
  return [ax0, ax1, ax2];
}

export function computeOBBFromPoints(points) {
  const pts = toPointList(points);
  if (pts.length === 0) {
    return {
      center: [0, 0, 0],
      axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
      halfExtents: [0, 0, 0],
      volume: 0,
    };
  }

  let mx = 0, my = 0, mz = 0;
  for (let i = 0; i < pts.length; i++) {
    mx += pts[i][0]; my += pts[i][1]; mz += pts[i][2];
  }
  const invN = 1 / pts.length;
  mx *= invN; my *= invN; mz *= invN;

  let c00 = 0, c01 = 0, c02 = 0, c11 = 0, c12 = 0, c22 = 0;
  for (let i = 0; i < pts.length; i++) {
    const dx = pts[i][0] - mx;
    const dy = pts[i][1] - my;
    const dz = pts[i][2] - mz;
    c00 += dx * dx; c01 += dx * dy; c02 += dx * dz;
    c11 += dy * dy; c12 += dy * dz; c22 += dz * dz;
  }
  const axes = jacobiEigen3x3([c00 * invN, c01 * invN, c02 * invN, c11 * invN, c12 * invN, c22 * invN]);

  const mins = [Infinity, Infinity, Infinity];
  const maxs = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pts.length; i++) {
    const dx = pts[i][0] - mx;
    const dy = pts[i][1] - my;
    const dz = pts[i][2] - mz;
    for (let k = 0; k < 3; k++) {
      const p = dx * axes[k][0] + dy * axes[k][1] + dz * axes[k][2];
      if (p < mins[k]) mins[k] = p;
      if (p > maxs[k]) maxs[k] = p;
    }
  }

  const halfExtents = [
    0.5 * (maxs[0] - mins[0]),
    0.5 * (maxs[1] - mins[1]),
    0.5 * (maxs[2] - mins[2]),
  ];
  const off = [
    0.5 * (maxs[0] + mins[0]),
    0.5 * (maxs[1] + mins[1]),
    0.5 * (maxs[2] + mins[2]),
  ];
  const center = [
    mx + off[0] * axes[0][0] + off[1] * axes[1][0] + off[2] * axes[2][0],
    my + off[0] * axes[0][1] + off[1] * axes[1][1] + off[2] * axes[2][1],
    mz + off[0] * axes[0][2] + off[1] * axes[1][2] + off[2] * axes[2][2],
  ];

  return {
    center,
    axes,
    halfExtents,
    volume: 8 * halfExtents[0] * halfExtents[1] * halfExtents[2],
  };
}

// ---------------------------------------------------------------------------
// 18. Conservative SAT triangle-AABB surface voxelization (NH-027)
// ---------------------------------------------------------------------------
function triBoxOverlap(cx, cy, cz, hx, hy, hz, v0, v1, v2) {
  const t0x = v0[0] - cx, t0y = v0[1] - cy, t0z = v0[2] - cz;
  const t1x = v1[0] - cx, t1y = v1[1] - cy, t1z = v1[2] - cz;
  const t2x = v2[0] - cx, t2y = v2[1] - cy, t2z = v2[2] - cz;

  // Box axis tests
  if (Math.min(t0x, t1x, t2x) > hx || Math.max(t0x, t1x, t2x) < -hx) return false;
  if (Math.min(t0y, t1y, t2y) > hy || Math.max(t0y, t1y, t2y) < -hy) return false;
  if (Math.min(t0z, t1z, t2z) > hz || Math.max(t0z, t1z, t2z) < -hz) return false;

  const ex0 = t1x - t0x, ey0 = t1y - t0y, ez0 = t1z - t0z;
  const ex1 = t2x - t1x, ey1 = t2y - t1y, ez1 = t2z - t1z;
  const ex2 = t0x - t2x, ey2 = t0y - t2y, ez2 = t0z - t2z;

  // 9 edge x axis cross-product separating axes
  const edges = [
    [ex0, ey0, ez0],
    [ex1, ey1, ez1],
    [ex2, ey2, ez2],
  ];
  for (let i = 0; i < 3; i++) {
    const [ex, ey, ez] = edges[i];
    // Axis (0, -ez, ey)
    let p0 = -ez * t0y + ey * t0z;
    let p1 = -ez * t1y + ey * t1z;
    let p2 = -ez * t2y + ey * t2z;
    let r = Math.abs(ez) * hy + Math.abs(ey) * hz;
    if (Math.min(p0, p1, p2) > r || Math.max(p0, p1, p2) < -r) return false;
    // Axis (ez, 0, -ex)
    p0 = ez * t0x - ex * t0z;
    p1 = ez * t1x - ex * t1z;
    p2 = ez * t2x - ex * t2z;
    r = Math.abs(ez) * hx + Math.abs(ex) * hz;
    if (Math.min(p0, p1, p2) > r || Math.max(p0, p1, p2) < -r) return false;
    // Axis (-ey, ex, 0)
    p0 = -ey * t0x + ex * t0y;
    p1 = -ey * t1x + ex * t1y;
    p2 = -ey * t2x + ex * t2y;
    r = Math.abs(ey) * hx + Math.abs(ex) * hy;
    if (Math.min(p0, p1, p2) > r || Math.max(p0, p1, p2) < -r) return false;
  }

  // Triangle plane test
  const n = cross3(ex0, ey0, ez0, ex1, ey1, ez1);
  const d = dot3(n[0], n[1], n[2], t0x, t0y, t0z);
  const r = Math.abs(n[0]) * hx + Math.abs(n[1]) * hy + Math.abs(n[2]) * hz;
  return Math.abs(d) <= r;
}

export function voxelizeMeshSurface(mesh, options = {}) {
  const { positions, indices, vCount, triCount } = sanitizeMesh(mesh);
  const empty = {
    dims: [0, 0, 0],
    voxels: new Uint8Array(0),
    bounds: { min: [0, 0, 0], max: [0, 0, 0] },
    occupiedCount: 0,
  };
  if (vCount === 0 || triCount === 0) return empty;

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let v = 0; v < vCount; v++) {
    const o = v * 3;
    const x = positions[o], y = positions[o + 1], z = positions[o + 2];
    if (!isFinite3(x, y, z)) continue;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  if (!isFinite3(minX, minY, minZ) || !isFinite3(maxX, maxY, maxZ)) return empty;

  const res = Math.max(1, Math.min(256, Math.floor(options?.resolution ?? 16)));
  const extX = Math.max(0, maxX - minX);
  const extY = Math.max(0, maxY - minY);
  const extZ = Math.max(0, maxZ - minZ);
  const maxExt = Math.max(extX, extY, extZ);
  if (maxExt <= 1e-12) {
    return {
      dims: [1, 1, 1],
      voxels: new Uint8Array([1]),
      bounds: { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] },
      occupiedCount: 1,
    };
  }

  const voxelSize = maxExt / res;
  const nx = Math.max(1, Math.min(res, Math.ceil(extX / voxelSize)));
  const ny = Math.max(1, Math.min(res, Math.ceil(extY / voxelSize)));
  const nz = Math.max(1, Math.min(res, Math.ceil(extZ / voxelSize)));
  const voxels = new Uint8Array(nx * ny * nz);
  const half = voxelSize * 0.5 + 1e-7 * maxExt;
  const invSize = 1 / voxelSize;
  let occupiedCount = 0;

  const v0 = [0, 0, 0], v1 = [0, 0, 0], v2 = [0, 0, 0];
  for (let t = 0; t < triCount; t++) {
    const tri = validTriIndices(indices, t, vCount);
    if (!tri) continue;
    const a = tri[0] * 3, b = tri[1] * 3, c = tri[2] * 3;
    v0[0] = positions[a]; v0[1] = positions[a + 1]; v0[2] = positions[a + 2];
    v1[0] = positions[b]; v1[1] = positions[b + 1]; v1[2] = positions[b + 2];
    v2[0] = positions[c]; v2[1] = positions[c + 1]; v2[2] = positions[c + 2];
    if (!isFinite3(v0[0], v0[1], v0[2]) || !isFinite3(v1[0], v1[1], v1[2]) || !isFinite3(v2[0], v2[1], v2[2])) {
      continue;
    }

    const i0 = Math.max(0, Math.min(nx - 1, Math.floor((Math.min(v0[0], v1[0], v2[0]) - minX) * invSize)));
    const i1 = Math.max(0, Math.min(nx - 1, Math.floor((Math.max(v0[0], v1[0], v2[0]) - minX) * invSize)));
    const j0 = Math.max(0, Math.min(ny - 1, Math.floor((Math.min(v0[1], v1[1], v2[1]) - minY) * invSize)));
    const j1 = Math.max(0, Math.min(ny - 1, Math.floor((Math.max(v0[1], v1[1], v2[1]) - minY) * invSize)));
    const k0 = Math.max(0, Math.min(nz - 1, Math.floor((Math.min(v0[2], v1[2], v2[2]) - minZ) * invSize)));
    const k1 = Math.max(0, Math.min(nz - 1, Math.floor((Math.max(v0[2], v1[2], v2[2]) - minZ) * invSize)));

    for (let z = k0; z <= k1; z++) {
      const cz = minZ + (z + 0.5) * voxelSize;
      for (let y = j0; y <= j1; y++) {
        const cy = minY + (y + 0.5) * voxelSize;
        for (let x = i0; x <= i1; x++) {
          const idx = x + nx * (y + ny * z);
          if (voxels[idx]) continue;
          const cx = minX + (x + 0.5) * voxelSize;
          if (triBoxOverlap(cx, cy, cz, half, half, half, v0, v1, v2)) {
            voxels[idx] = 1;
            occupiedCount++;
          }
        }
      }
    }
  }

  return {
    dims: [nx, ny, nz],
    voxels,
    bounds: {
      min: [minX, minY, minZ],
      max: [minX + nx * voxelSize, minY + ny * voxelSize, minZ + nz * voxelSize],
    },
    occupiedCount,
  };
}

// ---------------------------------------------------------------------------
// 19. Naive Surface Nets isosurface extractor (NH-028)
// ---------------------------------------------------------------------------
const SN_CORNERS = [
  [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
  [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
];
const SN_EDGES = [
  [0, 1], [2, 3], [4, 5], [6, 7],
  [0, 2], [1, 3], [4, 6], [5, 7],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

export function extractSurfaceNetsFromField(field, nx, ny, nz, iso = 0) {
  const empty = {
    positions: new Float32Array(0),
    indices: new Uint32Array(0),
    normals: new Float32Array(0),
    vertexCount: 0,
    triCount: 0,
  };
  const ix = Math.floor(nx), iy = Math.floor(ny), iz = Math.floor(nz);
  if (!field || ix < 2 || iy < 2 || iz < 2 || field.length < ix * iy * iz || !Number.isFinite(iso)) {
    return empty;
  }

  const fIdx = (x, y, z) => x + ix * (y + iy * z);
  const cellVert = new Int32Array(ix * iy * iz).fill(-1);
  const outPos = [];
  const corners = new Float64Array(8);

  // Step 1: place one dual vertex per sign-changing cell at mean of edge crossings
  for (let z = 0; z < iz - 1; z++) {
    for (let y = 0; y < iy - 1; y++) {
      for (let x = 0; x < ix - 1; x++) {
        let mask = 0;
        let finite = true;
        for (let c = 0; c < 8; c++) {
          const [dx, dy, dz] = SN_CORNERS[c];
          const val = field[fIdx(x + dx, y + dy, z + dz)];
          if (!Number.isFinite(val)) { finite = false; break; }
          corners[c] = val;
          if (val < iso) mask |= (1 << c);
        }
        if (!finite || mask === 0 || mask === 255) continue;

        let sx = 0, sy = 0, sz = 0, cnt = 0;
        for (let e = 0; e < 12; e++) {
          const [c0, c1] = SN_EDGES[e];
          const in0 = (mask >> c0) & 1;
          const in1 = (mask >> c1) & 1;
          if (in0 === in1) continue;
          const v0 = corners[c0], v1 = corners[c1];
          const denom = v1 - v0;
          const t = Math.abs(denom) > 1e-18 ? Math.max(0, Math.min(1, (iso - v0) / denom)) : 0.5;
          const p0 = SN_CORNERS[c0], p1 = SN_CORNERS[c1];
          sx += p0[0] + t * (p1[0] - p0[0]);
          sy += p0[1] + t * (p1[1] - p0[1]);
          sz += p0[2] + t * (p1[2] - p0[2]);
          cnt++;
        }
        if (cnt === 0) continue;
        cellVert[fIdx(x, y, z)] = outPos.length / 3;
        outPos.push(x + sx / cnt, y + sy / cnt, z + sz / cnt);
      }
    }
  }

  // Step 2: emit quads across sign-changing interior grid edges with outward winding (field < iso inside)
  const outIdx = [];
  const emitQuad = (c0, c1, c2, c3, flip) => {
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) return;
    if (!flip) {
      outIdx.push(c0, c1, c2, c0, c2, c3);
    } else {
      outIdx.push(c0, c2, c1, c0, c3, c2);
    }
  };

  for (let z = 0; z < iz; z++) {
    for (let y = 0; y < iy; y++) {
      for (let x = 0; x < ix; x++) {
        const va = field[fIdx(x, y, z)];
        if (!Number.isFinite(va)) continue;
        const inA = va < iso;

        // Edge along +X
        if (x < ix - 1 && y >= 1 && y < iy - 1 && z >= 1 && z < iz - 1) {
          const vb = field[fIdx(x + 1, y, z)];
          if (Number.isFinite(vb) && (vb < iso) !== inA) {
            emitQuad(
              cellVert[fIdx(x, y, z)],
              cellVert[fIdx(x, y - 1, z)],
              cellVert[fIdx(x, y - 1, z - 1)],
              cellVert[fIdx(x, y, z - 1)],
              !inA,
            );
          }
        }
        // Edge along +Y
        if (y < iy - 1 && x >= 1 && x < ix - 1 && z >= 1 && z < iz - 1) {
          const vb = field[fIdx(x, y + 1, z)];
          if (Number.isFinite(vb) && (vb < iso) !== inA) {
            emitQuad(
              cellVert[fIdx(x, y, z)],
              cellVert[fIdx(x, y, z - 1)],
              cellVert[fIdx(x - 1, y, z - 1)],
              cellVert[fIdx(x - 1, y, z)],
              !inA,
            );
          }
        }
        // Edge along +Z
        if (z < iz - 1 && x >= 1 && x < ix - 1 && y >= 1 && y < iy - 1) {
          const vb = field[fIdx(x, y, z + 1)];
          if (Number.isFinite(vb) && (vb < iso) !== inA) {
            emitQuad(
              cellVert[fIdx(x, y, z)],
              cellVert[fIdx(x - 1, y, z)],
              cellVert[fIdx(x - 1, y - 1, z)],
              cellVert[fIdx(x, y - 1, z)],
              !inA,
            );
          }
        }
      }
    }
  }

  const positions = new Float32Array(outPos);
  const indices = new Uint32Array(outIdx);
  return {
    positions,
    indices,
    normals: computeNormalsInternal(positions, indices),
    vertexCount: positions.length / 3,
    triCount: indices.length / 3,
  };
}

// ---------------------------------------------------------------------------
// 20. Twist-free Bishop / parallel-transport tube along spline (NH-029)
// ---------------------------------------------------------------------------
function rotateVecRodrigues(v, axis, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const kdv = dot3(axis[0], axis[1], axis[2], v[0], v[1], v[2]);
  const kxv = cross3(axis[0], axis[1], axis[2], v[0], v[1], v[2]);
  return [
    v[0] * c + kxv[0] * s + axis[0] * kdv * (1 - c),
    v[1] * c + kxv[1] * s + axis[1] * kdv * (1 - c),
    v[2] * c + kxv[2] * s + axis[2] * kdv * (1 - c),
  ];
}

export function generateTubeAlongSpline(points, options = {}) {
  const empty = {
    positions: new Float32Array(0),
    normals: new Float32Array(0),
    uvs: new Float32Array(0),
    indices: new Uint32Array(0),
  };
  const raw = toPointList(points);
  const closed = Boolean(options?.closed);
  const radius = Number.isFinite(options?.radius) && options.radius > 0 ? options.radius : 0.1;
  const radialSegs = Math.max(3, Math.floor(options?.radialSegs ?? 8));

  // Filter consecutive duplicate points
  const pts = [];
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i];
    if (pts.length > 0) {
      const prev = pts[pts.length - 1];
      if (Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]) <= 1e-10) continue;
    }
    pts.push(p);
  }
  if (closed && pts.length > 1) {
    const first = pts[0], last = pts[pts.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1], first[2] - last[2]) <= 1e-10) {
      pts.pop();
    }
  }
  const n = pts.length;
  if (n < (closed ? 3 : 2)) return empty;

  const tangents = new Array(n);
  const arcLen = new Float64Array(n + (closed ? 1 : 0));
  for (let i = 0; i < n; i++) {
    const prev = i === 0 ? (closed ? pts[n - 1] : pts[0]) : pts[i - 1];
    const next = i === n - 1 ? (closed ? pts[0] : pts[n - 1]) : pts[i + 1];
    tangents[i] = normalize3(next[0] - prev[0], next[1] - prev[1], next[2] - prev[2], 0, 1, 0);
    if (i > 0) {
      arcLen[i] = arcLen[i - 1] + Math.hypot(
        pts[i][0] - pts[i - 1][0],
        pts[i][1] - pts[i - 1][1],
        pts[i][2] - pts[i - 1][2],
      );
    }
  }
  if (closed) {
    arcLen[n] = arcLen[n - 1] + Math.hypot(
      pts[0][0] - pts[n - 1][0],
      pts[0][1] - pts[n - 1][1],
      pts[0][2] - pts[n - 1][2],
    );
  }
  const totalLen = Math.max(EPS, arcLen[closed ? n : n - 1]);

  // Parallel transport (Bishop) frames
  const N = new Array(n);
  const ref = Math.abs(tangents[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  N[0] = normalize3(...cross3(tangents[0][0], tangents[0][1], tangents[0][2], ref[0], ref[1], ref[2]), 1, 0, 0);

  const transport = (nPrev, tPrev, tCurr) => {
    const cr = cross3(tPrev[0], tPrev[1], tPrev[2], tCurr[0], tCurr[1], tCurr[2]);
    const sinA = Math.hypot(cr[0], cr[1], cr[2]);
    const cosA = dot3(tPrev[0], tPrev[1], tPrev[2], tCurr[0], tCurr[1], tCurr[2]);
    let rot;
    if (sinA > 1e-10) {
      const axis = [cr[0] / sinA, cr[1] / sinA, cr[2] / sinA];
      rot = rotateVecRodrigues(nPrev, axis, Math.atan2(sinA, cosA));
    } else if (cosA < 0) {
      rot = [-nPrev[0], -nPrev[1], -nPrev[2]];
    } else {
      rot = [nPrev[0], nPrev[1], nPrev[2]];
    }
    const d = dot3(rot[0], rot[1], rot[2], tCurr[0], tCurr[1], tCurr[2]);
    return normalize3(rot[0] - d * tCurr[0], rot[1] - d * tCurr[1], rot[2] - d * tCurr[2], nPrev[0], nPrev[1], nPrev[2]);
  };

  for (let i = 1; i < n; i++) {
    N[i] = transport(N[i - 1], tangents[i - 1], tangents[i]);
  }

  // Distribute residual holonomy twist evenly across closed loop
  if (closed) {
    const nEnd = transport(N[n - 1], tangents[n - 1], tangents[0]);
    const b0 = cross3(tangents[0][0], tangents[0][1], tangents[0][2], N[0][0], N[0][1], N[0][2]);
    const twist = Math.atan2(
      dot3(nEnd[0], nEnd[1], nEnd[2], b0[0], b0[1], b0[2]),
      dot3(nEnd[0], nEnd[1], nEnd[2], N[0][0], N[0][1], N[0][2]),
    );
    for (let i = 1; i < n; i++) {
      N[i] = rotateVecRodrigues(N[i], tangents[i], -twist * (arcLen[i] / totalLen));
    }
  }

  const ringCount = closed ? n + 1 : n;
  const stride = radialSegs + 1;
  const positions = new Float32Array(ringCount * stride * 3);
  const normals = new Float32Array(ringCount * stride * 3);
  const uvs = new Float32Array(ringCount * stride * 2);

  for (let i = 0; i < ringCount; i++) {
    const pi = i % n;
    const p = pts[pi];
    const T = tangents[pi];
    const Nr = N[pi];
    const B = cross3(T[0], T[1], T[2], Nr[0], Nr[1], Nr[2]);
    const vCoord = arcLen[i] / totalLen;
    for (let j = 0; j < stride; j++) {
      const uCoord = j / radialSegs;
      const angle = (j % radialSegs) / radialSegs * Math.PI * 2;
      const ca = Math.cos(angle), sa = Math.sin(angle);
      const nx = ca * Nr[0] + sa * B[0];
      const ny = ca * Nr[1] + sa * B[1];
      const nz = ca * Nr[2] + sa * B[2];
      const vi = i * stride + j;
      positions[vi * 3] = p[0] + radius * nx;
      positions[vi * 3 + 1] = p[1] + radius * ny;
      positions[vi * 3 + 2] = p[2] + radius * nz;
      normals[vi * 3] = nx;
      normals[vi * 3 + 1] = ny;
      normals[vi * 3 + 2] = nz;
      uvs[vi * 2] = uCoord;
      uvs[vi * 2 + 1] = vCoord;
    }
  }

  const indices = new Uint32Array((ringCount - 1) * radialSegs * 6);
  let k = 0;
  for (let i = 0; i < ringCount - 1; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + j + 1;
      const d = i * stride + j + 1;
      // Verified outward winding: (d - a) x (c - a) = B x T = +N
      indices[k++] = a; indices[k++] = d; indices[k++] = c;
      indices[k++] = a; indices[k++] = c; indices[k++] = b;
    }
  }

  return { positions, normals, uvs, indices };
}

// ---------------------------------------------------------------------------
// 21. UV stretch & area distortion metrics (NH-030)
// ---------------------------------------------------------------------------
export function computeUVStretchMetrics(mesh) {
  const { positions, indices, uvs, vCount, triCount } = sanitizeMesh(mesh);
  if (vCount === 0 || triCount === 0 || !uvs) {
    return { meanStretch: 0, maxStretch: 0, areaDistortion: 0, zeroAreaTris: triCount };
  }

  const records = [];
  let totalArea3D = 0;
  let totalArea2D = 0;
  let zeroAreaTris = 0;

  for (let t = 0; t < triCount; t++) {
    const tri = validTriIndices(indices, t, vCount);
    if (!tri) { zeroAreaTris++; continue; }
    const [i0, i1, i2] = tri;
    const p0x = positions[i0 * 3], p0y = positions[i0 * 3 + 1], p0z = positions[i0 * 3 + 2];
    const p1x = positions[i1 * 3], p1y = positions[i1 * 3 + 1], p1z = positions[i1 * 3 + 2];
    const p2x = positions[i2 * 3], p2y = positions[i2 * 3 + 1], p2z = positions[i2 * 3 + 2];
    const s0 = uvs[i0 * 2], t0 = uvs[i0 * 2 + 1];
    const s1 = uvs[i1 * 2], t1 = uvs[i1 * 2 + 1];
    const s2 = uvs[i2 * 2], t2 = uvs[i2 * 2 + 1];

    if (!isFinite3(p0x, p0y, p0z) || !isFinite3(p1x, p1y, p1z) || !isFinite3(p2x, p2y, p2z) ||
        !Number.isFinite(s0) || !Number.isFinite(t0) ||
        !Number.isFinite(s1) || !Number.isFinite(t1) ||
        !Number.isFinite(s2) || !Number.isFinite(t2)) {
      zeroAreaTris++;
      continue;
    }

    const q1x = p1x - p0x, q1y = p1y - p0y, q1z = p1z - p0z;
    const q2x = p2x - p0x, q2y = p2y - p0y, q2z = p2z - p0z;
    const cr = cross3(q1x, q1y, q1z, q2x, q2y, q2z);
    const area3D = 0.5 * Math.hypot(cr[0], cr[1], cr[2]);

    const du1 = s1 - s0, dv1 = t1 - t0;
    const du2 = s2 - s0, dv2 = t2 - t0;
    const detUV = du1 * dv2 - du2 * dv1;
    const area2D = 0.5 * Math.abs(detUV);

    if (area3D <= EPS || area2D <= EPS) {
      zeroAreaTris++;
      continue;
    }

    const inv = 1 / detUV;
    const ssx = (q1x * dv2 - q2x * dv1) * inv;
    const ssy = (q1y * dv2 - q2y * dv1) * inv;
    const ssz = (q1z * dv2 - q2z * dv1) * inv;
    const stx = (q2x * du1 - q1x * du2) * inv;
    const sty = (q2y * du1 - q1y * du2) * inv;
    const stz = (q2z * du1 - q1z * du2) * inv;

    const a = ssx * ssx + ssy * ssy + ssz * ssz;
    const b = ssx * stx + ssy * sty + ssz * stz;
    const c = stx * stx + sty * sty + stz * stz;
    const l2 = Math.sqrt(Math.max(0, 0.5 * (a + c)));
    const disc = Math.sqrt(Math.max(0, (a - c) * (a - c) + 4 * b * b));
    const linf = Math.sqrt(Math.max(0, 0.5 * ((a + c) + disc)));

    records.push({ area3D, area2D, l2, linf });
    totalArea3D += area3D;
    totalArea2D += area2D;
  }

  if (records.length === 0 || totalArea3D <= EPS || totalArea2D <= EPS) {
    return { meanStretch: 0, maxStretch: 0, areaDistortion: 0, zeroAreaTris };
  }

  const uvScale = Math.sqrt(totalArea2D / totalArea3D);
  let meanStretch = 0;
  let maxStretch = 0;
  let areaDistortion = 0;

  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    const w = r.area3D / totalArea3D;
    const sL2 = r.l2 * uvScale;
    const sLinf = r.linf * uvScale;
    meanStretch += w * sL2;
    if (sLinf > maxStretch) maxStretch = sLinf;
    const areaRatio = (r.area3D / totalArea3D) / (r.area2D / totalArea2D);
    areaDistortion += w * Math.abs(areaRatio - 1);
  }

  return { meanStretch, maxStretch, areaDistortion, zeroAreaTris };
}

// ---------------------------------------------------------------------------
// 22. Binary STL export (NH-031)
// ---------------------------------------------------------------------------
export function exportSTLBinary(mesh, options = {}) {
  const { positions, indices, vCount, triCount } = sanitizeMesh(mesh);
  const headerStr = String(options?.header ?? 'VAEKTOR Geometry Pro');

  const validTris = [];
  for (let t = 0; t < triCount; t++) {
    const tri = validTriIndices(indices, t, vCount);
    if (!tri) continue;
    const [i0, i1, i2] = tri;
    if (i0 === i1 || i1 === i2 || i2 === i0) continue;
    const a = i0 * 3, b = i1 * 3, c = i2 * 3;
    const ax = positions[a], ay = positions[a + 1], az = positions[a + 2];
    const bx = positions[b], by = positions[b + 1], bz = positions[b + 2];
    const cx = positions[c], cy = positions[c + 1], cz = positions[c + 2];
    if (!isFinite3(ax, ay, az) || !isFinite3(bx, by, bz) || !isFinite3(cx, cy, cz)) continue;
    const cr = cross3(bx - ax, by - ay, bz - az, cx - ax, cy - ay, cz - az);
    if (cr[0] === 0 && cr[1] === 0 && cr[2] === 0) continue;
    validTris.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  }

  const outTriCount = validTris.length / 9;
  const buf = new Uint8Array(84 + outTriCount * 50);
  const maxHeaderBytes = Math.min(80, headerStr.length);
  for (let i = 0; i < maxHeaderBytes; i++) {
    buf[i] = headerStr.charCodeAt(i) & 0x7f;
  }

  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  dv.setUint32(80, outTriCount, true);

  let off = 84;
  for (let t = 0; t < outTriCount; t++) {
    const b = t * 9;
    const ax = validTris[b], ay = validTris[b + 1], az = validTris[b + 2];
    const bx = validTris[b + 3], by = validTris[b + 4], bz = validTris[b + 5];
    const cx = validTris[b + 6], cy = validTris[b + 7], cz = validTris[b + 8];
    const n = normalize3(...cross3(bx - ax, by - ay, bz - az, cx - ax, cy - ay, cz - az), 0, 1, 0);
    dv.setFloat32(off, n[0], true);
    dv.setFloat32(off + 4, n[1], true);
    dv.setFloat32(off + 8, n[2], true);
    dv.setFloat32(off + 12, ax, true);
    dv.setFloat32(off + 16, ay, true);
    dv.setFloat32(off + 20, az, true);
    dv.setFloat32(off + 24, bx, true);
    dv.setFloat32(off + 28, by, true);
    dv.setFloat32(off + 32, bz, true);
    dv.setFloat32(off + 36, cx, true);
    dv.setFloat32(off + 40, cy, true);
    dv.setFloat32(off + 44, cz, true);
    dv.setUint16(off + 48, 0, true);
    off += 50;
  }
  return buf;
}

// ---------------------------------------------------------------------------
// 23. Bounds-checked binary STL parser (NH-032)
// ---------------------------------------------------------------------------
export function parseSTLBinary(bytes) {
  let u8;
  if (bytes instanceof ArrayBuffer) {
    u8 = new Uint8Array(bytes);
  } else if (ArrayBuffer.isView(bytes)) {
    u8 = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  } else {
    throw new TypeError('parseSTLBinary: expected ArrayBuffer or TypedArray');
  }
  if (u8.byteLength < 84) {
    throw new RangeError(`parseSTLBinary: buffer too short (${u8.byteLength} < 84 bytes)`);
  }

  let header = '';
  for (let i = 0; i < 80; i++) {
    const ch = u8[i];
    if (ch === 0) break;
    header += String.fromCharCode(ch);
  }
  header = header.trimEnd();

  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const triCount = dv.getUint32(80, true);
  const maxTris = Math.floor((u8.byteLength - 84) / 50);
  if (triCount > maxTris) {
    throw new RangeError(
      `parseSTLBinary: truncated buffer for ${triCount} triangles (need ${84 + triCount * 50}, have ${u8.byteLength})`,
    );
  }

  const positions = new Float32Array(triCount * 9);
  const normals = new Float32Array(triCount * 9);
  const indices = new Uint32Array(triCount * 3);

  let off = 84;
  for (let t = 0; t < triCount; t++) {
    const nx = dv.getFloat32(off, true);
    const ny = dv.getFloat32(off + 4, true);
    const nz = dv.getFloat32(off + 8, true);
    const ax = dv.getFloat32(off + 12, true);
    const ay = dv.getFloat32(off + 16, true);
    const az = dv.getFloat32(off + 20, true);
    const bx = dv.getFloat32(off + 24, true);
    const by = dv.getFloat32(off + 28, true);
    const bz = dv.getFloat32(off + 32, true);
    const cx = dv.getFloat32(off + 36, true);
    const cy = dv.getFloat32(off + 40, true);
    const cz = dv.getFloat32(off + 44, true);
    off += 50;

    let fnx = nx, fny = ny, fnz = nz;
    if (!isFinite3(fnx, fny, fnz) || Math.hypot(fnx, fny, fnz) < EPS) {
      if (isFinite3(ax, ay, az) && isFinite3(bx, by, bz) && isFinite3(cx, cy, cz)) {
        [fnx, fny, fnz] = normalize3(...cross3(bx - ax, by - ay, bz - az, cx - ax, cy - ay, cz - az), 0, 1, 0);
      } else {
        fnx = 0; fny = 1; fnz = 0;
      }
    }

    const pOff = t * 9;
    positions[pOff] = ax; positions[pOff + 1] = ay; positions[pOff + 2] = az;
    positions[pOff + 3] = bx; positions[pOff + 4] = by; positions[pOff + 5] = bz;
    positions[pOff + 6] = cx; positions[pOff + 7] = cy; positions[pOff + 8] = cz;

    normals[pOff] = fnx; normals[pOff + 1] = fny; normals[pOff + 2] = fnz;
    normals[pOff + 3] = fnx; normals[pOff + 4] = fny; normals[pOff + 5] = fnz;
    normals[pOff + 6] = fnx; normals[pOff + 7] = fny; normals[pOff + 8] = fnz;

    const iOff = t * 3;
    indices[iOff] = iOff;
    indices[iOff + 1] = iOff + 1;
    indices[iOff + 2] = iOff + 2;
  }

  return { positions, normals, indices, triCount, header };
}
