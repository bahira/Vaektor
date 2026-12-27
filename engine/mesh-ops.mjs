// Native VÆKTOR Polygon Mesh Toolkit (zero dependencies, Node + Browser ES module).
// Canonical struct: { positions: Float32Array, normals: Float32Array, uvs: Float32Array,
//                     tangents: Float32Array, indices: Uint32Array | Uint16Array }.

export function computeSmoothNormals(positions, indices, out = null) {
  const vCount = positions.length / 3;
  const normals = out && out.length === positions.length ? out : new Float32Array(positions.length);
  normals.fill(0);

  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i] * 3;
    const i1 = indices[i + 1] * 3;
    const i2 = indices[i + 2] * 3;
    const ax = positions[i1] - positions[i0];
    const ay = positions[i1 + 1] - positions[i0 + 1];
    const az = positions[i1 + 2] - positions[i0 + 2];
    const bx = positions[i2] - positions[i0];
    const by = positions[i2 + 1] - positions[i0 + 1];
    const bz = positions[i2 + 2] - positions[i0 + 2];
    const nx = ay * bz - az * by;
    const ny = az * bx - ax * bz;
    const nz = ax * by - ay * bx;
    normals[i0] += nx; normals[i0 + 1] += ny; normals[i0 + 2] += nz;
    normals[i1] += nx; normals[i1 + 1] += ny; normals[i1 + 2] += nz;
    normals[i2] += nx; normals[i2 + 1] += ny; normals[i2 + 2] += nz;
  }

  for (let v = 0; v < vCount; v++) {
    const o = v * 3;
    const len = Math.hypot(normals[o], normals[o + 1], normals[o + 2]);
    if (len > 1e-12) {
      const inv = 1 / len;
      normals[o] *= inv; normals[o + 1] *= inv; normals[o + 2] *= inv;
    } else {
      normals[o] = 0; normals[o + 1] = 1; normals[o + 2] = 0;
    }
  }
  return normals;
}

// Lengyel tangent-space basis (vec4: tx, ty, tz, handedness) for Cook-Torrance normal mapping
export function computeTangents(positions, normals, uvs, indices, out = null) {
  const vCount = positions.length / 3;
  const tan1 = new Float32Array(vCount * 3);
  const tan2 = new Float32Array(vCount * 3);

  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    const a3 = a * 3, b3 = b * 3, c3 = c * 3;
    const a2 = a * 2, b2 = b * 2, c2 = c * 2;
    const x1 = positions[b3] - positions[a3];
    const x2 = positions[c3] - positions[a3];
    const y1 = positions[b3 + 1] - positions[a3 + 1];
    const y2 = positions[c3 + 1] - positions[a3 + 1];
    const z1 = positions[b3 + 2] - positions[a3 + 2];
    const z2 = positions[c3 + 2] - positions[a3 + 2];
    const s1 = uvs[b2] - uvs[a2];
    const s2 = uvs[c2] - uvs[a2];
    const t1 = uvs[b2 + 1] - uvs[a2 + 1];
    const t2 = uvs[c2 + 1] - uvs[a2 + 1];
    const denom = s1 * t2 - s2 * t1;
    const r = Math.abs(denom) > 1e-10 ? 1 / denom : 0;
    const sdx = (t2 * x1 - t1 * x2) * r;
    const sdy = (t2 * y1 - t1 * y2) * r;
    const sdz = (t2 * z1 - t1 * z2) * r;
    const tdx = (s1 * x2 - s2 * x1) * r;
    const tdy = (s1 * y2 - s2 * y1) * r;
    const tdz = (s1 * z2 - s2 * z1) * r;

    tan1[a3] += sdx; tan1[a3 + 1] += sdy; tan1[a3 + 2] += sdz;
    tan1[b3] += sdx; tan1[b3 + 1] += sdy; tan1[b3 + 2] += sdz;
    tan1[c3] += sdx; tan1[c3 + 1] += sdy; tan1[c3 + 2] += sdz;
    tan2[a3] += tdx; tan2[a3 + 1] += tdy; tan2[a3 + 2] += tdz;
    tan2[b3] += tdx; tan2[b3 + 1] += tdy; tan2[b3 + 2] += tdz;
    tan2[c3] += tdx; tan2[c3 + 1] += tdy; tan2[c3 + 2] += tdz;
  }

  const tangents = out && out.length === vCount * 4 ? out : new Float32Array(vCount * 4);
  for (let v = 0; v < vCount; v++) {
    const o3 = v * 3, o4 = v * 4;
    const nx = normals[o3], ny = normals[o3 + 1], nz = normals[o3 + 2];
    const tx = tan1[o3], ty = tan1[o3 + 1], tz = tan1[o3 + 2];
    const dot = nx * tx + ny * ty + nz * tz;
    let ox = tx - nx * dot;
    let oy = ty - ny * dot;
    let oz = tz - nz * dot;
    const len = Math.hypot(ox, oy, oz);
    if (len > 1e-10) {
      const inv = 1 / len;
      ox *= inv; oy *= inv; oz *= inv;
    } else {
      // Fallback orthonormal tangent
      if (Math.abs(nx) < 0.9) {
        const l = Math.hypot(-nz, nx) || 1;
        ox = 0; oy = -nz / l; oz = ny / l;
      } else {
        const l = Math.hypot(-nz, ny) || 1;
        ox = -ny / l; oy = nx / l; oz = 0;
      }
      const l2 = Math.hypot(ox, oy, oz) || 1;
      ox /= l2; oy /= l2; oz /= l2;
    }
    // Handedness = sign((N x T) . B)
    const cx = ny * oz - nz * oy;
    const cy = nz * ox - nx * oz;
    const cz = nx * oy - ny * ox;
    const h = (cx * tan2[o3] + cy * tan2[o3 + 1] + cz * tan2[o3 + 2]) < 0 ? -1 : 1;
    tangents[o4] = ox; tangents[o4 + 1] = oy; tangents[o4 + 2] = oz; tangents[o4 + 3] = h;
  }
  return tangents;
}

export function createMesh({ positions, indices, normals = null, uvs = null, tangents = null }) {
  const pos = positions instanceof Float32Array ? positions : new Float32Array(positions);
  const vCount = pos.length / 3;
  const idx = indices instanceof Uint32Array || indices instanceof Uint16Array
    ? indices
    : (vCount > 65535 ? new Uint32Array(indices) : new Uint16Array(indices));
  const uv = uvs instanceof Float32Array ? uvs : (uvs ? new Float32Array(uvs) : new Float32Array(vCount * 2));
  const norm = normals instanceof Float32Array ? normals : (normals ? new Float32Array(normals) : computeSmoothNormals(pos, idx));
  const tan = tangents instanceof Float32Array ? tangents : (tangents ? new Float32Array(tangents) : computeTangents(pos, norm, uv, idx));
  return { positions: pos, normals: norm, uvs: uv, tangents: tan, indices: idx };
}

export function computeMeshBounds(mesh) {
  const p = mesh.positions;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    if (x < minX) minX = x; if (y < minY) minY = y; if (z < minZ) minZ = z;
    if (x > maxX) maxX = x; if (y > maxY) maxY = y; if (z > maxZ) maxZ = z;
  }
  if (!Number.isFinite(minX)) {
    return { min: [0, 0, 0], max: [0, 0, 0], center: [0, 0, 0], radius: 0 };
  }
  const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5;
  let r2 = 0;
  for (let i = 0; i < p.length; i += 3) {
    const dx = p[i] - cx, dy = p[i + 1] - cy, dz = p[i + 2] - cz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > r2) r2 = d2;
  }
  return { min: [minX, minY, minZ], max: [maxX, maxY, maxZ], center: [cx, cy, cz], radius: Math.sqrt(r2) };
}

export function mergeMeshes(meshes, transforms = null) {
  let totalVerts = 0, totalIdx = 0;
  for (const m of meshes) {
    totalVerts += m.positions.length / 3;
    totalIdx += m.indices.length;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const tangents = new Float32Array(totalVerts * 4);
  const indices = totalVerts > 65535 ? new Uint32Array(totalIdx) : new Uint16Array(totalIdx);

  let vOff = 0, iOff = 0;
  for (let k = 0; k < meshes.length; k++) {
    const m = meshes[k];
    const vc = m.positions.length / 3;
    const xf = transforms?.[k] ?? null; // optional { translate: [x,y,z], scale: [x,y,z] } or pose [qw,qx,qy,qz,tx,ty,tz]
    if (!xf) {
      positions.set(m.positions, vOff * 3);
      normals.set(m.normals, vOff * 3);
      tangents.set(m.tangents, vOff * 4);
    } else if (Array.isArray(xf) || ArrayBuffer.isView(xf)) {
      const [qw, qx, qy, qz, tx, ty, tz] = xf;
      const rot = (x, y, z, out, o) => {
        const ix = qw * x + qy * z - qz * y;
        const iy = qw * y + qz * x - qx * z;
        const iz = qw * z + qx * y - qy * x;
        const iw = -qx * x - qy * y - qz * z;
        out[o] = ix * qw + iw * -qx + iy * -qz - iz * -qy;
        out[o + 1] = iy * qw + iw * -qy + iz * -qx - ix * -qz;
        out[o + 2] = iz * qw + iw * -qz + ix * -qy - iy * -qx;
      };
      for (let v = 0; v < vc; v++) {
        const s3 = v * 3, d3 = (vOff + v) * 3;
        const s4 = v * 4, d4 = (vOff + v) * 4;
        rot(m.positions[s3], m.positions[s3 + 1], m.positions[s3 + 2], positions, d3);
        positions[d3] += tx; positions[d3 + 1] += ty; positions[d3 + 2] += tz;
        rot(m.normals[s3], m.normals[s3 + 1], m.normals[s3 + 2], normals, d3);
        rot(m.tangents[s4], m.tangents[s4 + 1], m.tangents[s4 + 2], tangents, d4);
        tangents[d4 + 3] = m.tangents[s4 + 3];
      }
    } else {
      const [tx, ty, tz] = xf.translate ?? [0, 0, 0];
      const [sx, sy, sz] = xf.scale ?? [1, 1, 1];
      for (let v = 0; v < vc; v++) {
        const s3 = v * 3, d3 = (vOff + v) * 3;
        positions[d3] = m.positions[s3] * sx + tx;
        positions[d3 + 1] = m.positions[s3 + 1] * sy + ty;
        positions[d3 + 2] = m.positions[s3 + 2] * sz + tz;
        const nx = m.normals[s3] / sx, ny = m.normals[s3 + 1] / sy, nz = m.normals[s3 + 2] / sz;
        const nl = Math.hypot(nx, ny, nz) || 1;
        normals[d3] = nx / nl; normals[d3 + 1] = ny / nl; normals[d3 + 2] = nz / nl;
      }
      tangents.set(m.tangents, vOff * 4);
    }
    uvs.set(m.uvs, vOff * 2);
    for (let i = 0; i < m.indices.length; i++) indices[iOff + i] = m.indices[i] + vOff;
    vOff += vc;
    iOff += m.indices.length;
  }
  return { positions, normals, uvs, tangents, indices };
}

// Midpoint triangle subdivision (4x triangles per level) with smooth normal/tangent recomputation
export function subdivideMesh(mesh, levels = 1) {
  let cur = mesh;
  for (let lv = 0; lv < levels; lv++) {
    const pArr = Array.from(cur.positions);
    const uvArr = Array.from(cur.uvs);
    const edgeCache = new Map();
    const outIdx = [];
    const getMid = (a, b) => {
      const lo = a < b ? a : b;
      const hi = a < b ? b : a;
      const key = `${lo}:${hi}`;
      let idx = edgeCache.get(key);
      if (idx !== undefined) return idx;
      idx = pArr.length / 3;
      pArr.push(
        (pArr[a * 3] + pArr[b * 3]) * 0.5,
        (pArr[a * 3 + 1] + pArr[b * 3 + 1]) * 0.5,
        (pArr[a * 3 + 2] + pArr[b * 3 + 2]) * 0.5
      );
      uvArr.push(
        (uvArr[a * 2] + uvArr[b * 2]) * 0.5,
        (uvArr[a * 2 + 1] + uvArr[b * 2 + 1]) * 0.5
      );
      edgeCache.set(key, idx);
      return idx;
    };
    const srcIdx = cur.indices;
    for (let i = 0; i < srcIdx.length; i += 3) {
      const a = srcIdx[i], b = srcIdx[i + 1], c = srcIdx[i + 2];
      const ab = getMid(a, b), bc = getMid(b, c), ca = getMid(c, a);
      outIdx.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
    }
    cur = createMesh({ positions: pArr, uvs: uvArr, indices: outIdx });
  }
  return cur;
}

export function buildUVSphere(radius = 0.5, segsU = 28, segsV = 18) {
  const pos = [], norm = [], uv = [], idx = [];
  for (let y = 0; y <= segsV; y++) {
    const v = y / segsV;
    const phi = v * Math.PI;
    const sy = Math.cos(phi), sr = Math.sin(phi);
    for (let x = 0; x <= segsU; x++) {
      const u = x / segsU;
      const theta = u * Math.PI * 2;
      const nx = Math.cos(theta) * sr;
      const ny = sy;
      const nz = Math.sin(theta) * sr;
      pos.push(nx * radius, ny * radius, nz * radius);
      norm.push(nx, ny, nz);
      uv.push(u, 1 - v);
    }
  }
  const stride = segsU + 1;
  for (let y = 0; y < segsV; y++) {
    for (let x = 0; x < segsU; x++) {
      const a = y * stride + x;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
  }
  return createMesh({ positions: pos, normals: norm, uvs: uv, indices: idx });
}

export function buildTorus(majorR = 1.2, minorR = 0.14, segsU = 48, segsV = 18) {
  const pos = [], norm = [], uv = [], idx = [];
  for (let j = 0; j <= segsV; j++) {
    const v = j / segsV;
    const phi = v * Math.PI * 2;
    const cp = Math.cos(phi), sp = Math.sin(phi);
    for (let i = 0; i <= segsU; i++) {
      const u = i / segsU;
      const th = u * Math.PI * 2;
      const ct = Math.cos(th), st = Math.sin(th);
      const r = majorR + minorR * cp;
      pos.push(r * ct, r * st, minorR * sp);
      norm.push(cp * ct, cp * st, sp);
      uv.push(u * 4, v);
    }
  }
  const stride = segsU + 1;
  for (let j = 0; j < segsV; j++) {
    for (let i = 0; i < segsU; i++) {
      const a = j * stride + i, b = a + stride;
      idx.push(a, a + 1, b + 1, a, b + 1, b);
    }
  }
  return createMesh({ positions: pos, normals: norm, uvs: uv, indices: idx });
}

export function buildGrid(width = 16, depth = 16, segsX = 16, segsZ = 16, uvTile = 6) {
  const pos = [], norm = [], uv = [], idx = [];
  for (let z = 0; z <= segsZ; z++) {
    const vz = z / segsZ;
    for (let x = 0; x <= segsX; x++) {
      const vx = x / segsX;
      pos.push((vx - 0.5) * width, 0, (vz - 0.5) * depth);
      norm.push(0, 1, 0);
      uv.push(vx * uvTile, vz * uvTile);
    }
  }
  const stride = segsX + 1;
  for (let z = 0; z < segsZ; z++) {
    for (let x = 0; x < segsX; x++) {
      const a = z * stride + x, b = a + stride;
      idx.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
  return createMesh({ positions: pos, normals: norm, uvs: uv, indices: idx });
}

// Capsule aligned along +Y centered at origin (total height = 2*halfHeight + 2*radius)
export function buildCapsule(radius = 0.25, halfHeight = 0.4, segsR = 20, segsCap = 8) {
  const pos = [], norm = [], uv = [], idx = [];
  const rings = [];
  // Top hemisphere (+Y -> 0)
  for (let i = 0; i <= segsCap; i++) {
    const t = i / segsCap;
    const phi = t * Math.PI * 0.5;
    rings.push({ y: halfHeight + Math.cos(phi) * radius, r: Math.sin(phi) * radius, ny: Math.cos(phi), nr: Math.sin(phi), v: 0.5 + 0.5 * (1 - t) * 0.5 });
  }
  // Bottom hemisphere (0 -> -Y)
  for (let i = 0; i <= segsCap; i++) {
    const t = i / segsCap;
    const phi = Math.PI * 0.5 + t * Math.PI * 0.5;
    rings.push({ y: -halfHeight + Math.cos(phi) * radius, r: Math.sin(phi) * radius, ny: Math.cos(phi), nr: Math.sin(phi), v: 0.25 * (1 - t) });
  }
  for (let j = 0; j < rings.length; j++) {
    const ring = rings[j];
    for (let i = 0; i <= segsR; i++) {
      const u = i / segsR;
      const th = u * Math.PI * 2;
      const ct = Math.cos(th), st = Math.sin(th);
      pos.push(ct * ring.r, ring.y, st * ring.r);
      norm.push(ct * ring.nr, ring.ny, st * ring.nr);
      uv.push(u, (j / (rings.length - 1)));
    }
  }
  const stride = segsR + 1;
  for (let j = 0; j < rings.length - 1; j++) {
    for (let i = 0; i < segsR; i++) {
      const a = j * stride + i, b = a + stride;
      idx.push(a, a + 1, b + 1, a, b + 1, b);
    }
  }
  return createMesh({ positions: pos, normals: norm, uvs: uv, indices: idx });
}

export function buildBoxMesh(sx = 1, sy = 1, sz = 1, uvTile = 1) {
  const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
  const faces = [
    { n: [0, 0, 1], p: [[-hx,-hy,hz],[hx,-hy,hz],[hx,hy,hz],[-hx,hy,hz]] },
    { n: [0, 0, -1], p: [[hx,-hy,-hz],[-hx,-hy,-hz],[-hx,hy,-hz],[hx,hy,-hz]] },
    { n: [1, 0, 0], p: [[hx,-hy,hz],[hx,-hy,-hz],[hx,hy,-hz],[hx,hy,hz]] },
    { n: [-1, 0, 0], p: [[-hx,-hy,-hz],[-hx,-hy,hz],[-hx,hy,hz],[-hx,hy,-hz]] },
    { n: [0, 1, 0], p: [[-hx,hy,hz],[hx,hy,hz],[hx,hy,-hz],[-hx,hy,-hz]] },
    { n: [0, -1, 0], p: [[-hx,-hy,-hz],[hx,-hy,-hz],[hx,-hy,hz],[-hx,-hy,hz]] },
  ];
  const pos = [], norm = [], uv = [], idx = [];
  for (let f = 0; f < 6; f++) {
    const face = faces[f];
    const base = f * 4;
    const fuv = [[0,0],[uvTile,0],[uvTile,uvTile],[0,uvTile]];
    for (let k = 0; k < 4; k++) {
      pos.push(...face.p[k]);
      norm.push(...face.n);
      uv.push(...fuv[k]);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return createMesh({ positions: pos, normals: norm, uvs: uv, indices: idx });
}

export function exportOBJ(mesh, name = 'vaektor_mesh') {
  const lines = [`# VÆKTOR Mesh`, `o ${name}`];
  const p = mesh.positions, uv = mesh.uvs, n = mesh.normals, idx = mesh.indices;
  for (let i = 0; i < p.length; i += 3) lines.push(`v ${p[i].toFixed(6)} ${p[i + 1].toFixed(6)} ${p[i + 2].toFixed(6)}`);
  for (let i = 0; i < uv.length; i += 2) lines.push(`vt ${uv[i].toFixed(6)} ${uv[i + 1].toFixed(6)}`);
  for (let i = 0; i < n.length; i += 3) lines.push(`vn ${n[i].toFixed(6)} ${n[i + 1].toFixed(6)} ${n[i + 2].toFixed(6)}`);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] + 1, b = idx[i + 1] + 1, c = idx[i + 2] + 1;
    lines.push(`f ${a}/${a}/${a} ${b}/${b}/${b} ${c}/${c}/${c}`);
  }
  return lines.join('\n') + '\n';
}

export function parseOBJ(text) {
  const rawV = [], rawVT = [], rawVN = [];
  const outP = [], outUV = [], outN = [], outIdx = [];
  const cache = new Map();
  let hasN = false;

  const lines = String(text).split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line[0] === '#') continue;
    const parts = line.split(/\s+/);
    const tag = parts[0];
    if (tag === 'v') {
      rawV.push(Number(parts[1]), Number(parts[2]), Number(parts[3]));
    } else if (tag === 'vt') {
      rawVT.push(Number(parts[1]), Number(parts[2] ?? 0));
    } else if (tag === 'vn') {
      rawVN.push(Number(parts[1]), Number(parts[2]), Number(parts[3]));
      hasN = true;
    } else if (tag === 'f' && parts.length >= 4) {
      const faceVerts = [];
      for (let i = 1; i < parts.length; i++) {
        const key = parts[i];
        let vIdx = cache.get(key);
        if (vIdx === undefined) {
          const [viStr, tiStr, niStr] = key.split('/');
          let vi = parseInt(viStr, 10);
          vi = vi < 0 ? (rawV.length / 3 + vi) : (vi - 1);
          vIdx = outP.length / 3;
          outP.push(rawV[vi * 3] ?? 0, rawV[vi * 3 + 1] ?? 0, rawV[vi * 3 + 2] ?? 0);
          if (tiStr) {
            let ti = parseInt(tiStr, 10);
            ti = ti < 0 ? (rawVT.length / 2 + ti) : (ti - 1);
            outUV.push(rawVT[ti * 2] ?? 0, rawVT[ti * 2 + 1] ?? 0);
          } else {
            outUV.push(0, 0);
          }
          if (niStr && hasN) {
            let ni = parseInt(niStr, 10);
            ni = ni < 0 ? (rawVN.length / 3 + ni) : (ni - 1);
            outN.push(rawVN[ni * 3] ?? 0, rawVN[ni * 3 + 1] ?? 1, rawVN[ni * 3 + 2] ?? 0);
          }
          cache.set(key, vIdx);
        }
        faceVerts.push(vIdx);
      }
      for (let i = 1; i + 1 < faceVerts.length; i++) {
        outIdx.push(faceVerts[0], faceVerts[i], faceVerts[i + 1]);
      }
    }
  }
  return createMesh({
    positions: outP,
    uvs: outUV,
    normals: hasN && outN.length === outP.length ? outN : null,
    indices: outIdx,
  });
}
