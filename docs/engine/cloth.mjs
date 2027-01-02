// Native VÆKTOR XPBD Cloth Simulation Engine (zero dependencies, zero DOM).
// Supports structural/shear/bend distance constraints, aerodynamic wind drag/flutter,
// dynamic pin anchors, floor clamping, and exact SE(3) hitbox colliders (sphere/capsule/obb).

import { resolvePointHitbox } from './hitboxes.mjs';

export function recomputeClothNormals(cloth) {
  const p = cloth.positions;
  const n = cloth.normals;
  const idx = cloth.indices;
  n.fill(0);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const ax = p[b] - p[a], ay = p[b + 1] - p[a + 1], az = p[b + 2] - p[a + 2];
    const bx = p[c] - p[a], by = p[c + 1] - p[a + 1], bz = p[c + 2] - p[a + 2];
    const nx = ay * bz - az * by;
    const ny = az * bx - ax * bz;
    const nz = ax * by - ay * bx;
    n[a] += nx; n[a + 1] += ny; n[a + 2] += nz;
    n[b] += nx; n[b + 1] += ny; n[b + 2] += nz;
    n[c] += nx; n[c + 1] += ny; n[c + 2] += nz;
  }
  const vc = cloth.vertexCount;
  for (let v = 0; v < vc; v++) {
    const o = v * 3;
    const l = Math.hypot(n[o], n[o + 1], n[o + 2]);
    if (l > 1e-10) {
      const inv = 1 / l;
      n[o] *= inv; n[o + 1] *= inv; n[o + 2] *= inv;
    } else {
      n[o] = 0; n[o + 1] = 0; n[o + 2] = 1;
    }
  }
  return n;
}

export function createClothGrid({
  cols = 16,
  rows = 12,
  width = 1.8,
  height = 1.5,
  origin = [0, 2.2, 0],
  pins = 'top-row',
  compliance = 1e-4,
  bendCompliance = 6e-3,
  massPerVertex = 0.08,
} = {}) {
  const vx = cols + 1;
  const vy = rows + 1;
  const vCount = vx * vy;
  const positions = new Float32Array(vCount * 3);
  const prevPositions = new Float32Array(vCount * 3);
  const normals = new Float32Array(vCount * 3);
  const uvs = new Float32Array(vCount * 2);
  const invMass = new Float32Array(vCount);
  const pinIndices = [];

  const invM = 1 / Math.max(1e-4, massPerVertex);
  for (let r = 0; r < vy; r++) {
    const tv = r / rows;
    for (let c = 0; c < vx; c++) {
      const tu = c / cols;
      const i = r * vx + c;
      const o = i * 3;
      positions[o] = origin[0] + (tu - 0.5) * width;
      positions[o + 1] = origin[1] - tv * height;
      positions[o + 2] = origin[2];
      prevPositions[o] = positions[o];
      prevPositions[o + 1] = positions[o + 1];
      prevPositions[o + 2] = positions[o + 2];
      uvs[i * 2] = tu;
      uvs[i * 2 + 1] = 1 - tv;

      let pinned = false;
      if (Array.isArray(pins)) pinned = pins.includes(i);
      else if (pins === 'top-row') pinned = r === 0;
      else if (pins === 'top-corners') pinned = r === 0 && (c === 0 || c === cols);
      else if (pins === 'left-edge') pinned = c === 0;
      invMass[i] = pinned ? 0 : invM;
      if (pinned) pinIndices.push(i);
    }
  }

  const indices = new Uint16Array(cols * rows * 6);
  let k = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * vx + c;
      const b = a + 1;
      const d = a + vx;
      const e = d + 1;
      indices[k++] = a; indices[k++] = d; indices[k++] = b;
      indices[k++] = b; indices[k++] = d; indices[k++] = e;
    }
  }

  // Distance constraints: [a, b, restLen, compliance]
  const cA = [], cB = [], cRest = [], cComp = [];
  const addEdge = (a, b, comp) => {
    const oA = a * 3, oB = b * 3;
    const len = Math.hypot(positions[oB] - positions[oA], positions[oB + 1] - positions[oA + 1], positions[oB + 2] - positions[oA + 2]);
    cA.push(a); cB.push(b); cRest.push(len); cComp.push(comp);
  };
  for (let r = 0; r < vy; r++) {
    for (let c = 0; c < vx; c++) {
      const a = r * vx + c;
      if (c + 1 < vx) addEdge(a, a + 1, compliance);             // horizontal structural
      if (r + 1 < vy) addEdge(a, a + vx, compliance);            // vertical structural
      if (c + 1 < vx && r + 1 < vy) {
        addEdge(a, a + vx + 1, compliance * 1.4);                // shear diag 1
        addEdge(a + 1, a + vx, compliance * 1.4);                // shear diag 2
      }
      if (c + 2 < vx) addEdge(a, a + 2, bendCompliance);         // horizontal bend
      if (r + 2 < vy) addEdge(a, a + vx * 2, bendCompliance);    // vertical bend
    }
  }

  const cloth = {
    cols, rows, vx, vy,
    vertexCount: vCount,
    positions,
    prevPositions,
    normals,
    uvs,
    indices,
    invMass,
    pinIndices,
    constraintA: new Uint16Array(cA),
    constraintB: new Uint16Array(cB),
    constraintRest: new Float32Array(cRest),
    constraintCompliance: new Float32Array(cComp),
    constraintCount: cA.length,
    time: 0,
    maxStretch: 0,
    kineticEnergy: 0,
  };
  recomputeClothNormals(cloth);
  return cloth;
}

function buildDefaultPinTethers(cloth) {
  if (!cloth.pinIndices || cloth.pinIndices.length === 0) return [];
  const p = cloth.positions;
  const w = cloth.invMass;
  const vc = cloth.vertexCount;
  const tethers = [];
  for (let i = 0; i < vc; i++) {
    if (w[i] === 0) continue;
    const oV = i * 3;
    let bestPin = -1;
    let bestD2 = Infinity;
    for (let k = 0; k < cloth.pinIndices.length; k++) {
      const pi = cloth.pinIndices[k];
      const oP = pi * 3;
      const dx = p[oV] - p[oP];
      const dy = p[oV + 1] - p[oP + 1];
      const dz = p[oV + 2] - p[oP + 2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestPin = pi;
      }
    }
    const restDist = Math.sqrt(bestD2);
    if (bestPin >= 0 && Number.isFinite(restDist) && restDist > 1e-9) {
      tethers.push([i, bestPin, restDist]);
    }
  }
  return tethers;
}

export function stepCloth(cloth, dt, opts = {}) {
  const safeDt = Math.max(1e-4, Math.min(0.05, dt));
  const substeps = Math.max(1, Math.min(8, opts.substeps ?? 4));
  const h = safeDt / substeps;
  const h2 = h * h;
  const gravity = opts.gravity ?? [0, -9.81, 0];
  const wind = opts.wind ?? [0, 0, 0];
  const windGust = opts.windGust ?? 0;
  const damping = Math.max(0.90, Math.min(1.0, opts.damping ?? 0.992));
  const aeroDrag = opts.aeroDrag ?? 0.35;
  const floorY = opts.floorY ?? -Infinity;
  const colliders = opts.colliders ?? [];
  const colliderMargin = opts.colliderMargin ?? 0.04;
  const pinTargets = opts.pinTargets ?? null;
  const maxStretch = opts.maxStretch === Infinity
    ? Infinity
    : (Number.isFinite(opts.maxStretch) && opts.maxStretch > 0 ? opts.maxStretch : 1.25);
  const tetherOpt = opts.pinTethers;
  let activeTethers = null;
  if (tetherOpt !== false && Number.isFinite(maxStretch)) {
    if (Array.isArray(tetherOpt)) {
      activeTethers = tetherOpt;
    } else if (cloth.pinIndices && cloth.pinIndices.length > 0) {
      if (!cloth._pinTethers) cloth._pinTethers = buildDefaultPinTethers(cloth);
      activeTethers = cloth._pinTethers;
    }
  }

  const p = cloth.positions;
  const pp = cloth.prevPositions;
  const n = cloth.normals;
  const w = cloth.invMass;
  const vc = cloth.vertexCount;
  const cc = cloth.constraintCount;
  const cA = cloth.constraintA;
  const cB = cloth.constraintB;
  const cRest = cloth.constraintRest;
  const cComp = cloth.constraintCompliance;
  const lambdas = new Float32Array(cc);

  for (let s = 0; s < substeps; s++) {
    cloth.time += h;
    lambdas.fill(0);

    // Optional dynamic pin targets
    if (pinTargets) {
      for (const [idx, pos] of pinTargets) {
        const o = idx * 3;
        p[o] = pp[o] = pos[0];
        p[o + 1] = pp[o + 1] = pos[1];
        p[o + 2] = pp[o + 2] = pos[2];
      }
    }

    const gust = windGust > 0 ? Math.sin(cloth.time * 3.1) * windGust + Math.cos(cloth.time * 5.7) * windGust * 0.45 : 0;

    // 1. Verlet integration + aerodynamic normal flutter
    for (let i = 0; i < vc; i++) {
      if (w[i] === 0) continue;
      const o = i * 3;
      const vx = (p[o] - pp[o]) * damping;
      const vy = (p[o + 1] - pp[o + 1]) * damping;
      const vz = (p[o + 2] - pp[o + 2]) * damping;
      pp[o] = p[o]; pp[o + 1] = p[o + 1]; pp[o + 2] = p[o + 2];

      // Local gust variation across cloth sheet
      const localGust = gust * (0.65 + 0.35 * Math.sin(p[o] * 2.4 + p[o + 1] * 1.9 + cloth.time * 4.2));
      const wx = wind[0] + localGust * 0.55;
      const wy = wind[1] + localGust * 0.12;
      const wz = wind[2] + localGust;

      // Relative airflow projected onto vertex normal -> authentic billowing cloth ripples!
      const nx = n[o], ny = n[o + 1], nz = n[o + 2];
      const relX = wx - vx / h, relY = wy - vy / h, relZ = wz - vz / h;
      const vDotN = (relX * nx + relY * ny + relZ * nz) * aeroDrag;
      const fx = nx * vDotN;
      const fy = ny * vDotN;
      const fz = nz * vDotN;

      p[o] += vx + (gravity[0] + fx * w[i]) * h2;
      p[o + 1] += vy + (gravity[1] + fy * w[i]) * h2;
      p[o + 2] += vz + (gravity[2] + fz * w[i]) * h2;
    }

    // 2. XPBD distance constraint projection (structural + shear + bend)
    for (let c = 0; c < cc; c++) {
      const a = cA[c], b = cB[c];
      const wA = w[a], wB = w[b];
      const wSum = wA + wB;
      if (!(wSum > 0) || !Number.isFinite(wSum)) continue;
      const oA = a * 3, oB = b * 3;
      const dx = p[oB] - p[oA], dy = p[oB + 1] - p[oA + 1], dz = p[oB + 2] - p[oA + 2];
      const len = Math.hypot(dx, dy, dz);
      // Guard zero-length / degenerate edges against division by zero / NaN
      if (!(len > 1e-9) || !Number.isFinite(len)) continue;
      const rest = cRest[c];
      if (!Number.isFinite(rest)) continue;
      const C = len - rest;
      const alphaTilde = cComp[c] / h2;
      const denom = wSum + alphaTilde;
      if (!(denom > 1e-12) || !Number.isFinite(denom)) continue;
      const dl = (-C - alphaTilde * lambdas[c]) / denom;
      if (!Number.isFinite(dl)) continue;
      lambdas[c] += dl;
      const invLen = dl / len;
      if (wA > 0) { p[oA] -= dx * invLen * wA; p[oA + 1] -= dy * invLen * wA; p[oA + 2] -= dz * invLen * wA; }
      if (wB > 0) { p[oB] += dx * invLen * wB; p[oB + 1] += dy * invLen * wB; p[oB + 2] += dz * invLen * wB; }
    }

    // 2b. Optional long-range pin tethers preventing super-elastic stretch under strong gusts
    if (activeTethers && activeTethers.length > 0) {
      for (let t = 0; t < activeTethers.length; t++) {
        const spec = activeTethers[t];
        const vi = Array.isArray(spec) ? spec[0] : (spec.vertex ?? spec.a);
        const pi = Array.isArray(spec) ? spec[1] : (spec.pin ?? spec.b);
        const baseDist = Array.isArray(spec) ? spec[2] : (spec.maxDist ?? spec.restDist);
        if (vi < 0 || vi >= vc || pi < 0 || pi >= vc || w[vi] === 0) continue;
        if (!Number.isFinite(baseDist) || baseDist <= 1e-9) continue;
        const limit = Array.isArray(spec) || spec.maxDist === undefined ? baseDist * maxStretch : baseDist;
        const oV = vi * 3, oP = pi * 3;
        const dx = p[oV] - p[oP], dy = p[oV + 1] - p[oP + 1], dz = p[oV + 2] - p[oP + 2];
        const d = Math.hypot(dx, dy, dz);
        if (!(d > 1e-9) || !Number.isFinite(d) || d <= limit) continue;
        const sc = limit / d;
        p[oV] = p[oP] + dx * sc;
        p[oV + 1] = p[oP + 1] + dy * sc;
        p[oV + 2] = p[oP + 2] + dz * sc;
      }
    }

    // 3. Exact SE(3) hitbox colliders & floor clamp
    for (let i = 0; i < vc; i++) {
      if (w[i] === 0) continue;
      const o = i * 3;
      if (p[o + 1] < floorY) p[o + 1] = floorY;
      for (let k = 0; k < colliders.length; k++) {
        const col = colliders[k];
        const fixed = resolvePointHitbox([p[o], p[o + 1], p[o + 2]], col.hitbox, col.pose, colliderMargin);
        if (fixed) {
          p[o] = fixed[0]; p[o + 1] = fixed[1]; p[o + 2] = fixed[2];
        }
      }
    }
  }

  recomputeClothNormals(cloth);

  // Telemetry
  let maxStretchOut = 0;
  for (let c = 0; c < cc; c++) {
    const a = cA[c] * 3, b = cB[c] * 3;
    const len = Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]);
    if (!Number.isFinite(len)) continue;
    const st = Math.abs(len - cRest[c]) / Math.max(1e-6, cRest[c]);
    if (st > maxStretchOut) maxStretchOut = st;
  }
  let ke = 0;
  for (let i = 0; i < vc; i++) {
    if (w[i] === 0) continue;
    const o = i * 3;
    const vx = (p[o] - pp[o]) / h, vy = (p[o + 1] - pp[o + 1]) / h, vz = (p[o + 2] - pp[o + 2]) / h;
    ke += 0.5 * (1 / w[i]) * (vx * vx + vy * vy + vz * vz);
  }
  cloth.maxStretch = maxStretchOut;
  cloth.kineticEnergy = ke;
  return { maxStretch: maxStretchOut, kineticEnergy: ke, time: cloth.time };
}
