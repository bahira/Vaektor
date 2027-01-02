// Reusable SE(3) rigid-body fracture, shockwave impulse, and debris simulation module.
// Zero external dependencies. Uses a single batched expBatch call per step
// (supporting either a zero-alloc WASM batch or release/index.mjs JS fallback).

import { expBatch } from '../release/index.mjs';
import { normalizeQuat } from './se3-ops.mjs';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mulQuat(aw, ax, ay, az, bw, bx, by, bz) {
  return normalizeQuat([
    aw * bw - ax * bx - ay * by - az * bz,
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
  ]);
}

function applyRadialImpulse(vel, angVel, pos, wave, rngScale = 1.0) {
  const ox = wave.origin?.[0] ?? 0;
  const oy = wave.origin?.[1] ?? 0;
  const oz = wave.origin?.[2] ?? 0;
  const radius = wave.radius ?? 14;
  const impulse = wave.impulse ?? 14;
  const upwardBias = wave.upwardBias ?? 5.5;
  const dx = pos[0] - ox;
  const dy = pos[1] - oy;
  const dz = pos[2] - oz;
  const dist = Math.hypot(dx, dy, dz);
  if (dist >= radius) return false;
  const falloff = 1 - dist / Math.max(1e-6, radius);
  const inv = dist > 1e-6 ? 1 / dist : 0;
  const nx = dist > 1e-6 ? dx * inv : 0;
  const ny = dist > 1e-6 ? dy * inv : 1;
  const nz = dist > 1e-6 ? dz * inv : 0;
  vel[0] += nx * impulse * falloff;
  vel[1] += (ny * impulse * 0.55 + upwardBias) * falloff;
  vel[2] += nz * impulse * falloff;
  angVel[0] += (nz * impulse * 0.35 + (rngScale - 0.5) * 2.0) * falloff;
  angVel[1] += ((rngScale - 0.5) * 3.0) * falloff;
  angVel[2] += (-nx * impulse * 0.35 + (rngScale - 0.5) * 2.0) * falloff;
  return true;
}

export function createFractureField(seeds, opts = {}) {
  if (!Array.isArray(seeds)) throw new TypeError('Expected array of body seeds');
  const {
    blastOrigin = [0, 0, 0],
    blastRadius = 12,
    blastImpulse = 14,
    upwardBias = 5.5,
    angularImpulse = 6.0,
    seed = 42,
  } = opts;
  const rng = mulberry32(seed);
  const wave = { origin: blastOrigin, radius: blastRadius, impulse: blastImpulse, upwardBias };

  return seeds.map((s) => {
    const pos = s.pos ?? [0, 0, 0];
    const q = s.quat ? normalizeQuat(s.quat) : Float64Array.of(1, 0, 0, 0);
    const pose = Float64Array.of(q[0], q[1], q[2], q[3], pos[0], pos[1], pos[2]);
    const vel = Float64Array.of(s.vel?.[0] ?? 0, s.vel?.[1] ?? 0, s.vel?.[2] ?? 0);
    const angularVel = Float64Array.of(
      s.angularVel?.[0] ?? 0,
      s.angularVel?.[1] ?? 0,
      s.angularVel?.[2] ?? 0
    );
    const radius = Number.isFinite(s.radius) ? Math.max(0, s.radius) : 0.35;
    const restitution = Number.isFinite(s.restitution) ? Math.max(0, Math.min(1, s.restitution)) : 0.32;
    let grounded = Boolean(s.grounded);

    if (blastImpulse > 0) {
      const hit = applyRadialImpulse(vel, angularVel, pos, wave, rng());
      if (hit) {
        angularVel[0] += (rng() - 0.5) * angularImpulse;
        angularVel[1] += (rng() - 0.5) * angularImpulse;
        angularVel[2] += (rng() - 0.5) * angularImpulse;
        grounded = false;
      }
    }
    return { pose, vel, angularVel, radius, restitution, grounded };
  });
}

export function stepFractureBodies(bodies, dt, opts = {}) {
  if (!Array.isArray(bodies)) throw new TypeError('Expected bodies array');
  if (!Number.isFinite(dt) || dt < 0) throw new RangeError('Expected finite dt >= 0');
  const {
    gravity = -9.81,
    drag = 0.06,
    floorY = 0,
    shockwaves = [],
    batch = null,
  } = opts;
  const n = bodies.length;
  if (n === 0) {
    return { bodies, poses: [], airborneCount: 0, maxSpeed: 0, kineticEnergy: 0 };
  }

  const twists = batch ? batch.twists : new Float64Array(n * 6);
  const posesOut = batch ? batch.poses : new Float64Array(n * 7);
  const damp = Math.max(0, 1 - drag * dt);

  for (let i = 0; i < n; i++) {
    const b = bodies[i];
    const p = b.pose;
    for (let k = 0; k < shockwaves.length; k++) {
      const w = shockwaves[k];
      if (applyRadialImpulse(b.vel, b.angularVel, [p[4], p[5], p[6]], w, ((i * 0.6180339) % 1))) {
        b.grounded = false;
      }
    }
    if (!b.grounded) {
      b.vel[1] += gravity * dt;
      b.vel[0] *= damp;
      b.vel[1] *= damp;
      b.vel[2] *= damp;
      b.angularVel[0] *= damp;
      b.angularVel[1] *= damp;
      b.angularVel[2] *= damp;
    }
    const o = i * 6;
    twists[o + 0] = 0;
    twists[o + 1] = 0;
    twists[o + 2] = 0;
    twists[o + 3] = b.angularVel[0] * dt;
    twists[o + 4] = b.angularVel[1] * dt;
    twists[o + 5] = b.angularVel[2] * dt;
  }

  // Single batched SE(3) exponential map for all N angular increments
  if (batch) {
    batch.run(n);
  } else {
    expBatch(twists, 0, posesOut, 0, n);
  }

  let airborneCount = 0;
  let maxSpeed = 0;
  let kineticEnergy = 0;
  const outPoses = new Array(n);

  for (let i = 0; i < n; i++) {
    const b = bodies[i];
    const p = b.pose;
    const o = i * 7;
    const dq = mulQuat(
      posesOut[o + 0], posesOut[o + 1], posesOut[o + 2], posesOut[o + 3],
      p[0], p[1], p[2], p[3]
    );
    p[0] = dq[0]; p[1] = dq[1]; p[2] = dq[2]; p[3] = dq[3];

    if (!b.grounded) {
      p[4] += b.vel[0] * dt;
      p[5] += b.vel[1] * dt;
      p[6] += b.vel[2] * dt;
      const minY = floorY + b.radius;
      if (p[5] <= minY) {
        p[5] = minY;
        if (Math.abs(b.vel[1]) > 0.35) {
          b.vel[1] = -b.vel[1] * b.restitution;
          b.vel[0] *= 0.72;
          b.vel[2] *= 0.72;
          b.angularVel[0] *= 0.62;
          b.angularVel[1] *= 0.62;
          b.angularVel[2] *= 0.62;
        } else {
          b.vel[0] = 0; b.vel[1] = 0; b.vel[2] = 0;
          b.angularVel[0] = 0; b.angularVel[1] = 0; b.angularVel[2] = 0;
          b.grounded = true;
        }
      }
    }

    const spd = Math.hypot(b.vel[0], b.vel[1], b.vel[2]);
    const wSpd = Math.hypot(b.angularVel[0], b.angularVel[1], b.angularVel[2]);
    if (!b.grounded) airborneCount++;
    if (spd > maxSpeed) maxSpeed = spd;
    kineticEnergy += 0.5 * (spd * spd + 0.1 * wSpd * wSpd);
    outPoses[i] = Array.from(p);
  }

  return { bodies, poses: outPoses, airborneCount, maxSpeed, kineticEnergy };
}

export function simulateFractureBurst(opts = {}) {
  const {
    count = 32,
    origin = [0, 2, 0],
    spread = 2.5,
    blastOrigin = [0, 1, 0],
    blastRadius = 14,
    blastImpulse = 16,
    dt = 0.05,
    steps = 20,
    gravity = -9.81,
    floorY = 0,
    seed = 42,
  } = opts;
  if (!Number.isSafeInteger(count) || count < 1 || count > 512) {
    throw new RangeError('count must be integer in [1, 512]');
  }
  if (!Number.isSafeInteger(steps) || steps < 0 || steps > 200) {
    throw new RangeError('steps must be integer in [0, 200]');
  }

  const rng = mulberry32(seed);
  const seeds = [];
  for (let i = 0; i < count; i++) {
    seeds.push({
      pos: [
        origin[0] + (rng() - 0.5) * 2 * spread,
        Math.max(floorY + 0.35, origin[1] + (rng() - 0.5) * spread),
        origin[2] + (rng() - 0.5) * 2 * spread,
      ],
      radius: 0.25 + rng() * 0.35,
      restitution: 0.22 + rng() * 0.28,
    });
  }

  const bodies = createFractureField(seeds, {
    blastOrigin,
    blastRadius,
    blastImpulse,
    seed: seed ^ 0x9e3779b9,
  });

  let last = {
    poses: bodies.map((b) => Array.from(b.pose)),
    airborneCount: bodies.filter((b) => !b.grounded).length,
    maxSpeed: Math.max(...bodies.map((b) => Math.hypot(b.vel[0], b.vel[1], b.vel[2]))),
    kineticEnergy: 0,
  };
  for (let s = 0; s < steps; s++) {
    last = stepFractureBodies(bodies, dt, { gravity, floorY });
  }

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const p of last.poses) {
    if (p[4] < minX) minX = p[4];
    if (p[5] < minY) minY = p[5];
    if (p[6] < minZ) minZ = p[6];
    if (p[4] > maxX) maxX = p[4];
    if (p[5] > maxY) maxY = p[5];
    if (p[6] > maxZ) maxZ = p[6];
  }

  return {
    count,
    steps,
    dt,
    airborneCount: last.airborneCount,
    groundedCount: count - last.airborneCount,
    maxSpeed: last.maxSpeed,
    finalKineticEnergy: last.kineticEnergy,
    poses: last.poses,
    bounds: { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] },
  };
}

function clipPolyHalfPlane(poly, nx, ny, rhs) {
  if (poly.length === 0) return [];
  const out = [];
  const eps = 1e-9;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = nx * a[0] + ny * a[1] - rhs;
    const db = nx * b[0] + ny * b[1] - rhs;
    const inA = da <= eps;
    const inB = db <= eps;
    if (inA && inB) {
      out.push(b);
    } else if (inA && !inB) {
      const denom = da - db;
      if (Math.abs(denom) > 1e-12) {
        const t = da / denom;
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    } else if (!inA && inB) {
      const denom = da - db;
      if (Math.abs(denom) > 1e-12) {
        const t = da / denom;
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
      out.push(b);
    }
  }
  return out;
}

function polyAreaCentroid(poly) {
  const n = poly.length;
  if (n < 3) return { area: 0, centroid: [0, 0] };
  let a2 = 0, cx = 0, cy = 0;
  for (let i = 0; i < n; i++) {
    const p0 = poly[i];
    const p1 = poly[(i + 1) % n];
    const cr = p0[0] * p1[1] - p1[0] * p0[1];
    a2 += cr;
    cx += (p0[0] + p1[0]) * cr;
    cy += (p0[1] + p1[1]) * cr;
  }
  if (Math.abs(a2) < 1e-12) {
    let sx = 0, sy = 0;
    for (let i = 0; i < n; i++) { sx += poly[i][0]; sy += poly[i][1]; }
    return { area: 0, centroid: [sx / n, sy / n] };
  }
  const area = Math.abs(a2) * 0.5;
  return { area, centroid: [cx / (3 * a2), cy / (3 * a2)] };
}

function edgeKey(a, b) {
  const q = (v) => Math.round(v * 100000);
  const ka = `${q(a[0])},${q(a[1])}`;
  const kb = `${q(b[0])},${q(b[1])}`;
  return ka < kb ? { key: `${ka}|${kb}`, flipped: false } : { key: `${kb}|${ka}`, flipped: true };
}

/**
 * Deterministic UV Voronoi fracture using Sutherland-Hodgman half-plane clipping.
 * Emits convex shards, shared jagged kintsugi seams, and BFS molten-seam propagation order.
 */
export function fractureVoronoiUV({
  width = 1,
  height = 1,
  seedPoints = 8,
  jitter = 0.03,
  seed = 42,
  impactUV = null,
} = {}) {
  const W = Number.isFinite(width) && width > 0 ? width : 1;
  const H = Number.isFinite(height) && height > 0 ? height : 1;
  const rng = mulberry32(seed);
  const safeJitter = Number.isFinite(jitter) && jitter >= 0 ? jitter : 0;

  let sites = [];
  if (Array.isArray(seedPoints) && seedPoints.length > 0) {
    sites = seedPoints.map((pt, idx) => {
      const u = Number.isFinite(pt[0]) ? Math.max(0, Math.min(W, pt[0])) : (idx + 0.5) / seedPoints.length * W;
      const v = Number.isFinite(pt[1]) ? Math.max(0, Math.min(H, pt[1])) : 0.5 * H;
      return [u, v];
    });
  } else {
    const count = Math.max(1, Math.min(64, Math.floor(Number.isFinite(seedPoints) ? seedPoints : 8)));
    for (let i = 0; i < count; i++) {
      // Stratified golden-angle + jitter distribution avoids degenerate slivers
      const r = Math.sqrt((i + 0.5) / count) * 0.44;
      const th = i * 2.3999632297 + rng() * 0.45;
      const u = Math.max(W * 0.04, Math.min(W * 0.96, W * (0.5 + Math.cos(th) * r + (rng() - 0.5) * 0.14)));
      const v = Math.max(H * 0.04, Math.min(H * 0.96, H * (0.5 + Math.sin(th) * r + (rng() - 0.5) * 0.14)));
      sites.push([u, v]);
    }
  }

  // Deterministic deduplication nudge for coincident seed sites
  for (let i = 0; i < sites.length; i++) {
    for (let j = i + 1; j < sites.length; j++) {
      if (Math.hypot(sites[j][0] - sites[i][0], sites[j][1] - sites[i][1]) < 1e-4) {
        sites[j][0] = Math.min(W, sites[j][0] + 1e-3 * (j + 1));
        sites[j][1] = Math.min(H, sites[j][1] + 0.7e-3 * (j + 1));
      }
    }
  }

  const baseRect = [[0, 0], [W, 0], [W, H], [0, H]];
  const cells = [];
  const edgeMap = new Map();
  const minDim = Math.min(W, H);

  for (let i = 0; i < sites.length; i++) {
    const si = sites[i];
    let poly = baseRect.map((p) => [p[0], p[1]]);
    for (let j = 0; j < sites.length; j++) {
      if (i === j) continue;
      const sj = sites[j];
      const nx = sj[0] - si[0];
      const ny = sj[1] - si[1];
      if (nx * nx + ny * ny < 1e-12) continue;
      const mx = (si[0] + sj[0]) * 0.5;
      const my = (si[1] + sj[1]) * 0.5;
      const rhs = nx * mx + ny * my;
      poly = clipPolyHalfPlane(poly, nx, ny, rhs);
      if (poly.length < 3) break;
    }

    // Deduplicate near-identical consecutive vertices
    const clean = [];
    for (let k = 0; k < poly.length; k++) {
      const cur = poly[k];
      const prev = clean[clean.length - 1];
      if (!prev || Math.hypot(cur[0] - prev[0], cur[1] - prev[1]) > 1e-6) {
        clean.push(cur);
      }
    }
    if (clean.length > 2 && Math.hypot(clean[0][0] - clean[clean.length - 1][0], clean[0][1] - clean[clean.length - 1][1]) <= 1e-6) {
      clean.pop();
    }

    const { area, centroid } = polyAreaCentroid(clean);
    cells.push({
      id: i,
      site: [si[0], si[1]],
      polygon: clean,
      centroid,
      area,
      neighbors: [],
      bfsDepth: -1,
    });

    for (let k = 0; k < clean.length; k++) {
      const a = clean[k];
      const b = clean[(k + 1) % clean.length];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-6) continue;
      const ek = edgeKey(a, b);
      const entry = edgeMap.get(ek.key);
      if (!entry) {
        edgeMap.set(ek.key, {
          a: ek.flipped ? [b[0], b[1]] : [a[0], a[1]],
          b: ek.flipped ? [a[0], a[1]] : [b[0], b[1]],
          cellA: i,
          cellB: -1,
        });
      } else if (entry.cellB === -1 && entry.cellA !== i) {
        entry.cellB = i;
      }
    }
  }

  // Extract shared interior edges & perturb deterministically into jagged kintsugi seams
  const edges = [];
  const adj = cells.map(() => []);
  let eIdx = 0;
  for (const raw of edgeMap.values()) {
    if (raw.cellB === -1) continue;
    const dx = raw.b[0] - raw.a[0];
    const dy = raw.b[1] - raw.a[1];
    const segLen = Math.hypot(dx, dy);
    if (segLen < 1e-6) continue;
    const nx = -dy / segLen;
    const ny = dx / segLen;
    const edgeRng = mulberry32((seed ^ Math.imul(raw.cellA + 1, 73856093) ^ Math.imul(raw.cellB + 1, 19349663)) >>> 0);
    const amp = safeJitter * minDim;
    const segs = amp > 0 ? 4 : 1;
    const points = [];
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const env = (s === 0 || s === segs) ? 0 : Math.sin(t * Math.PI);
      const off = env * (edgeRng() - 0.5) * 2 * amp;
      points.push([
        Math.max(0, Math.min(W, raw.a[0] + dx * t + nx * off)),
        Math.max(0, Math.min(H, raw.a[1] + dy * t + ny * off)),
      ]);
    }
    let length = 0;
    for (let s = 1; s < points.length; s++) {
      length += Math.hypot(points[s][0] - points[s - 1][0], points[s][1] - points[s - 1][1]);
    }
    const mid = points[Math.floor(points.length / 2)];
    edges.push({
      id: eIdx,
      a: [raw.a[0], raw.a[1]],
      b: [raw.b[0], raw.b[1]],
      cellA: raw.cellA,
      cellB: raw.cellB,
      mid: [mid[0], mid[1]],
      length,
      points,
    });
    if (!adj[raw.cellA].includes(raw.cellB)) adj[raw.cellA].push(raw.cellB);
    if (!adj[raw.cellB].includes(raw.cellA)) adj[raw.cellB].push(raw.cellA);
    eIdx++;
  }

  // Pick impact seed cell (default cell 0 or closest to impactUV)
  let startCell = 0;
  if (Array.isArray(impactUV) && Number.isFinite(impactUV[0]) && Number.isFinite(impactUV[1])) {
    let bestD = Infinity;
    for (let i = 0; i < cells.length; i++) {
      const d = Math.hypot(cells[i].site[0] - impactUV[0], cells[i].site[1] - impactUV[1]);
      if (d < bestD) { bestD = d; startCell = i; }
    }
  }

  // Deterministic BFS molten-seam propagation order
  const visited = new Uint8Array(cells.length);
  const bfsOrder = [];
  const queue = [];
  const enqueue = (cid, depth) => {
    if (visited[cid]) return;
    visited[cid] = 1;
    cells[cid].bfsDepth = depth;
    queue.push(cid);
  };
  if (cells.length > 0) {
    enqueue(startCell, 0);
    while (queue.length > 0) {
      const cur = queue.shift();
      bfsOrder.push(cur);
      const nb = adj[cur].slice().sort((a, b) => a - b);
      cells[cur].neighbors = nb;
      for (let k = 0; k < nb.length; k++) {
        enqueue(nb[k], cells[cur].bfsDepth + 1);
      }
    }
    for (let i = 0; i < cells.length; i++) {
      if (!visited[i]) {
        enqueue(i, 0);
        while (queue.length > 0) {
          const cur = queue.shift();
          bfsOrder.push(cur);
          const nb = adj[cur].slice().sort((a, b) => a - b);
          cells[cur].neighbors = nb;
          for (let k = 0; k < nb.length; k++) enqueue(nb[k], cells[cur].bfsDepth + 1);
        }
      }
    }
  }

  // Annotate each edge with its BFS propagation rank based on earlier-visited incident cell
  const rankByCell = new Int32Array(cells.length);
  for (let r = 0; r < bfsOrder.length; r++) rankByCell[bfsOrder[r]] = r;
  edges.sort((e1, e2) => {
    const r1 = Math.min(rankByCell[e1.cellA], rankByCell[e1.cellB]);
    const r2 = Math.min(rankByCell[e2.cellA], rankByCell[e2.cellB]);
    return r1 !== r2 ? r1 - r2 : e1.id - e2.id;
  });

  return {
    cells,
    edges,
    bfsOrder,
    totalEdges: edges.length,
  };
}
