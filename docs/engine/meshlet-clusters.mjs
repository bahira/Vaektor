// VÆKTOR Meshlet Clusters — Spatial Morton-ordered meshlet builder & 3-stage cluster culler
// (Frustum Sphere + Normal-Cone Backface + Optional Hi-Z Occlusion).
// Pairs with `docs/vaektor-webgpu-meshlets.wgsl` (@compute @workgroup_size(64)).
// Zero `node:` built-ins, zero external deps, zero `../release/` imports.

import { extractFrustumPlanes, testSphereFrustum, testAABBHiZ, FRUSTUM_OUTSIDE } from './frustum-cull.mjs';

function expandBits10(v) {
  let x = v & 0x3ff;
  x = (x | (x << 16)) & 0x030000ff;
  x = (x | (x << 8)) & 0x0300f00f;
  x = (x | (x << 4)) & 0x030c30c3;
  x = (x | (x << 2)) & 0x09249249;
  return x >>> 0;
}

function morton3D(x, y, z) {
  return (expandBits10(x) | (expandBits10(y) << 1) | (expandBits10(z) << 2)) >>> 0;
}

function hsvToRgb(h, s, v) {
  const f = (n) => {
    const k = (n + h * 6) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return [f(5), f(3), f(1)];
}

/**
 * Builds spatially coherent meshlet clusters with tight bounding spheres, AABBs,
 * and backface normal cones. Reorders triangle indices contiguously per cluster.
 */
export function buildMeshletClusters(mesh, opts = {}) {
  const maxTris = Math.max(4, Math.min(256, (opts.maxTris | 0) || 64));
  const pos = mesh.positions;
  const idx = mesh.indices;
  const totalTris = Math.floor(idx.length / 3);
  const vCount = Math.floor(pos.length / 3);

  if (totalTris === 0 || vCount === 0) {
    return {
      clusters: [],
      clusterCount: 0,
      totalTris: 0,
      maxTris,
      clusterIndices: new Uint16Array(0),
      bounds: { min: [0, 0, 0], max: [0, 0, 0] },
    };
  }

  let gMinX = Infinity, gMinY = Infinity, gMinZ = Infinity;
  let gMaxX = -Infinity, gMaxY = -Infinity, gMaxZ = -Infinity;
  const triCX = new Float32Array(totalTris);
  const triCY = new Float32Array(totalTris);
  const triCZ = new Float32Array(totalTris);
  const triNX = new Float32Array(totalTris);
  const triNY = new Float32Array(totalTris);
  const triNZ = new Float32Array(totalTris);

  for (let t = 0; t < totalTris; t++) {
    const i0 = idx[t * 3] * 3;
    const i1 = idx[t * 3 + 1] * 3;
    const i2 = idx[t * 3 + 2] * 3;
    const x0 = pos[i0], y0 = pos[i0 + 1], z0 = pos[i0 + 2];
    const x1 = pos[i1], y1 = pos[i1 + 1], z1 = pos[i1 + 2];
    const x2 = pos[i2], y2 = pos[i2 + 1], z2 = pos[i2 + 2];

    const cx = (x0 + x1 + x2) / 3;
    const cy = (y0 + y1 + y2) / 3;
    const cz = (z0 + z1 + z2) / 3;
    triCX[t] = cx; triCY[t] = cy; triCZ[t] = cz;
    if (cx < gMinX) gMinX = cx; if (cx > gMaxX) gMaxX = cx;
    if (cy < gMinY) gMinY = cy; if (cy > gMaxY) gMaxY = cy;
    if (cz < gMinZ) gMinZ = cz; if (cz > gMaxZ) gMaxZ = cz;

    const e1x = x1 - x0, e1y = y1 - y0, e1z = z1 - z0;
    const e2x = x2 - x0, e2y = y2 - y0, e2z = z2 - z0;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-8) {
      triNX[t] = nx / len;
      triNY[t] = ny / len;
      triNZ[t] = nz / len;
    } else {
      triNY[t] = 1;
    }
  }

  const invX = gMaxX > gMinX ? 1023 / (gMaxX - gMinX) : 0;
  const invY = gMaxY > gMinY ? 1023 / (gMaxY - gMinY) : 0;
  const invZ = gMaxZ > gMinZ ? 1023 / (gMaxZ - gMinZ) : 0;

  const order = new Uint32Array(totalTris);
  const codes = new Uint32Array(totalTris);
  for (let t = 0; t < totalTris; t++) {
    order[t] = t;
    const qx = Math.min(1023, Math.max(0, Math.floor((triCX[t] - gMinX) * invX)));
    const qy = Math.min(1023, Math.max(0, Math.floor((triCY[t] - gMinY) * invY)));
    const qz = Math.min(1023, Math.max(0, Math.floor((triCZ[t] - gMinZ) * invZ)));
    codes[t] = morton3D(qx, qy, qz);
  }
  const sortedTris = Array.from(order).sort((a, b) => codes[a] - codes[b]);

  const clusterIndices = idx instanceof Uint32Array || vCount > 65535
    ? new Uint32Array(totalTris * 3)
    : new Uint16Array(totalTris * 3);

  const clusters = [];
  for (let start = 0; start < totalTris; start += maxTris) {
    const end = Math.min(totalTris, start + maxTris);
    const triCount = end - start;
    const id = clusters.length;

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let ax = 0, ay = 0, az = 0;

    for (let k = start; k < end; k++) {
      const t = sortedTris[k];
      const v0 = idx[t * 3], v1 = idx[t * 3 + 1], v2 = idx[t * 3 + 2];
      clusterIndices[k * 3] = v0;
      clusterIndices[k * 3 + 1] = v1;
      clusterIndices[k * 3 + 2] = v2;

      for (const vi of [v0, v1, v2]) {
        const x = pos[vi * 3], y = pos[vi * 3 + 1], z = pos[vi * 3 + 2];
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      }
      ax += triNX[t];
      ay += triNY[t];
      az += triNZ[t];
    }

    const cx = 0.5 * (minX + maxX);
    const cy = 0.5 * (minY + maxY);
    const cz = 0.5 * (minZ + maxZ);
    let r2 = 0;
    for (let k = start; k < end; k++) {
      const t = sortedTris[k];
      for (let m = 0; m < 3; m++) {
        const vi = idx[t * 3 + m] * 3;
        const dx = pos[vi] - cx, dy = pos[vi + 1] - cy, dz = pos[vi + 2] - cz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > r2) r2 = d2;
      }
    }
    const radius = Math.sqrt(r2);

    const aLen = Math.hypot(ax, ay, az);
    let coneAxis = [0, 1, 0];
    let coneCutoff = 1.0; // >=1 disables backface rejection conservatively
    if (aLen > 1e-4) {
      coneAxis = [ax / aLen, ay / aLen, az / aLen];
      let minDot = 1.0;
      for (let k = start; k < end; k++) {
        const t = sortedTris[k];
        const d = triNX[t] * coneAxis[0] + triNY[t] * coneAxis[1] + triNZ[t] * coneAxis[2];
        if (d < minDot) minDot = d;
      }
      if (minDot > 0.05) {
        // sin(maxAngle) = sqrt(1 - cos^2); reject when dot(dirToCluster, axis) >= coneCutoff
        coneCutoff = Math.sqrt(Math.max(0, 1 - minDot * minDot));
      }
    }

    // Golden-ratio hue distribution for sharp visual cluster inspection
    const color = hsvToRgb((id * 0.61803398875) % 1.0, 0.72, 0.94);

    clusters.push({
      id,
      firstTri: start,
      triCount,
      firstIndex: start * 3,
      indexCount: triCount * 3,
      center: [cx, cy, cz],
      radius,
      min: [minX, minY, minZ],
      max: [maxX, maxY, maxZ],
      coneAxis,
      coneCutoff,
      color,
    });
  }

  return {
    clusters,
    clusterCount: clusters.length,
    totalTris,
    maxTris,
    clusterIndices,
    bounds: { min: [gMinX, gMinY, gMinZ], max: [gMaxX, gMaxY, gMaxZ] },
  };
}

/**
 * 3-stage meshlet culling: Frustum Sphere -> Normal-Cone Backface -> Optional Hi-Z Occlusion.
 */
export function cullMeshletClusters(meshletSet, viewProj, camPos = [0, 0, 0], hiZPyramid = null, opts = {}) {
  const clusters = meshletSet?.clusters || [];
  const totalClusters = clusters.length;
  const totalTris = meshletSet?.totalTris || 0;
  if (totalClusters === 0) {
    return {
      visibleClusterIds: new Int32Array(0),
      visibleCount: 0,
      totalClusters: 0,
      visibleTris: 0,
      totalTris: 0,
      frustumCulled: 0,
      coneCulled: 0,
      hiZCulled: 0,
      cullPct: 0,
    };
  }

  const planes = extractFrustumPlanes(viewProj);
  const backfaceCull = opts.backfaceCull !== false;
  const cxCam = camPos[0] || 0, cyCam = camPos[1] || 0, czCam = camPos[2] || 0;

  const visible = [];
  let visibleTris = 0;
  let frustumCulled = 0;
  let coneCulled = 0;
  let hiZCulled = 0;

  for (let i = 0; i < totalClusters; i++) {
    const c = clusters[i];
    if (testSphereFrustum(planes, c.center, c.radius) === FRUSTUM_OUTSIDE) {
      frustumCulled++;
      continue;
    }
    if (backfaceCull && c.coneCutoff < 0.999) {
      const vx = c.center[0] - cxCam;
      const vy = c.center[1] - cyCam;
      const vz = c.center[2] - czCam;
      const dist = Math.hypot(vx, vy, vz);
      const dotAxis = vx * c.coneAxis[0] + vy * c.coneAxis[1] + vz * c.coneAxis[2];
      // Conservative sphere-offset cone rejection (0 false backface culling)
      if (dist > c.radius && dotAxis >= c.coneCutoff * dist + c.radius) {
        coneCulled++;
        continue;
      }
    }
    if (hiZPyramid && testAABBHiZ(hiZPyramid, c.min, c.max, viewProj, opts.hiZBias ?? 0.002)) {
      hiZCulled++;
      continue;
    }
    visible.push(c.id);
    visibleTris += c.triCount;
  }

  return {
    visibleClusterIds: Int32Array.from(visible),
    visibleCount: visible.length,
    totalClusters,
    visibleTris,
    totalTris,
    frustumCulled,
    coneCulled,
    hiZCulled,
    cullPct: totalClusters > 0 ? ((totalClusters - visible.length) / totalClusters) * 100 : 0,
  };
}

/**
 * Packs meshlet bounds, normal cones, and draw args matching `docs/vaektor-webgpu-meshlets.wgsl`.
 */
export function packMeshletBuffersForGPU(meshletSet) {
  const clusters = meshletSet?.clusters || [];
  const n = clusters.length;
  const boundsAndCones = new Float32Array(n * 8);
  const drawArgs = new Uint32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const c = clusters[i];
    const f = i * 8;
    boundsAndCones[f] = c.center[0];
    boundsAndCones[f + 1] = c.center[1];
    boundsAndCones[f + 2] = c.center[2];
    boundsAndCones[f + 3] = c.radius;
    boundsAndCones[f + 4] = c.coneAxis[0];
    boundsAndCones[f + 5] = c.coneAxis[1];
    boundsAndCones[f + 6] = c.coneAxis[2];
    boundsAndCones[f + 7] = c.coneCutoff;

    const u = i * 4;
    drawArgs[u] = c.indexCount;
    drawArgs[u + 1] = c.firstIndex;
    drawArgs[u + 2] = c.triCount;
    drawArgs[u + 3] = c.id;
  }
  return { count: n, boundsAndCones, drawArgs };
}

/**
 * Computes conservative normal-cone backface culling metadata per meshlet cluster.
 * Accepts either a cluster array or a full meshletSet returned by buildMeshletClusters().
 * Returns Array<{ axis: [x,y,z], cutoff: number, apex: [x,y,z] }>.
 */
export function computeMeshletBoundingCones(mesh, clusters) {
  const isSet = clusters && !Array.isArray(clusters) && Array.isArray(clusters.clusters);
  const list = Array.isArray(clusters) ? clusters : (isSet ? clusters.clusters : []);
  const pos = mesh?.positions || [];
  const idx = (isSet && clusters.clusterIndices?.length) ? clusters.clusterIndices : (mesh?.indices || []);
  const vCount = Math.floor(pos.length / 3);
  const out = [];

  for (let i = 0; i < list.length; i++) {
    const c = list[i] || {};
    const firstIdx = c.firstIndex !== undefined ? (c.firstIndex | 0) : ((c.firstTri | 0) * 3);
    const triCount = c.triCount !== undefined
      ? Math.max(0, c.triCount | 0)
      : (c.indexCount !== undefined ? Math.max(0, Math.floor(c.indexCount / 3)) : 0);

    let ax = 0, ay = 0, az = 0;
    let cxSum = 0, cySum = 0, czSum = 0;
    let validTris = 0;
    const triNormals = [];
    const triPts = [];

    for (let t = 0; t < triCount; t++) {
      const base = firstIdx + t * 3;
      if (base + 2 >= idx.length) break;
      const i0 = idx[base];
      const i1 = idx[base + 1];
      const i2 = idx[base + 2];
      if (i0 >= vCount || i1 >= vCount || i2 >= vCount) continue;

      const x0 = pos[i0 * 3], y0 = pos[i0 * 3 + 1], z0 = pos[i0 * 3 + 2];
      const x1 = pos[i1 * 3], y1 = pos[i1 * 3 + 1], z1 = pos[i1 * 3 + 2];
      const x2 = pos[i2 * 3], y2 = pos[i2 * 3 + 1], z2 = pos[i2 * 3 + 2];

      const e1x = x1 - x0, e1y = y1 - y0, e1z = z1 - z0;
      const e2x = x2 - x0, e2y = y2 - y0, e2z = z2 - z0;
      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;
      const nLen = Math.hypot(nx, ny, nz);
      if (nLen <= 1e-8) continue;

      const unx = nx / nLen, uny = ny / nLen, unz = nz / nLen;
      ax += unx; ay += uny; az += unz;
      triNormals.push(unx, uny, unz);
      triPts.push(x0, y0, z0);
      cxSum += (x0 + x1 + x2) / 3;
      cySum += (y0 + y1 + y2) / 3;
      czSum += (z0 + z1 + z2) / 3;
      validTris++;
    }

    const center = Array.isArray(c.center) && c.center.length === 3
      ? [c.center[0], c.center[1], c.center[2]]
      : (validTris > 0 ? [cxSum / validTris, cySum / validTris, czSum / validTris] : [0, 0, 0]);

    const aLen = Math.hypot(ax, ay, az);
    if (validTris === 0 || aLen <= 1e-6) {
      const fb = Array.isArray(c.coneAxis) && c.coneAxis.length === 3 ? c.coneAxis : [0, 1, 0];
      const fl = Math.hypot(fb[0], fb[1], fb[2]) || 1;
      out.push({
        axis: [fb[0] / fl, fb[1] / fl, fb[2] / fl],
        cutoff: c.coneCutoff !== undefined ? c.coneCutoff : 1.0,
        apex: [center[0], center[1], center[2]],
      });
      continue;
    }

    const axis = [ax / aLen, ay / aLen, az / aLen];
    let minDot = 1.0;
    for (let t = 0; t < validTris; t++) {
      const o = t * 3;
      const d = triNormals[o] * axis[0] + triNormals[o + 1] * axis[1] + triNormals[o + 2] * axis[2];
      if (d < minDot) minDot = d;
    }

    let cutoff = 1.0;
    let apex = [center[0], center[1], center[2]];
    if (minDot > 0.05) {
      cutoff = Math.sqrt(Math.max(0, 1 - minDot * minDot));
      // Place apex behind all triangle planes along -axis so dot(apex - p_t, n_t) <= 0
      let maxT = -Infinity;
      for (let t = 0; t < validTris; t++) {
        const o = t * 3;
        const denom = axis[0] * triNormals[o] + axis[1] * triNormals[o + 1] + axis[2] * triNormals[o + 2];
        if (denom > 0.05) {
          const distPlane = (center[0] - triPts[o]) * triNormals[o]
            + (center[1] - triPts[o + 1]) * triNormals[o + 1]
            + (center[2] - triPts[o + 2]) * triNormals[o + 2];
          const tVal = distPlane / denom;
          if (tVal > maxT) maxT = tVal;
        }
      }
      if (Number.isFinite(maxT)) {
        apex = [
          center[0] - axis[0] * maxT,
          center[1] - axis[1] * maxT,
          center[2] - axis[2] * maxT,
        ];
      }
    }

    out.push({ axis, cutoff, apex });
  }

  return out;
}
