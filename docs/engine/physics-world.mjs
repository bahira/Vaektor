// VÆKTOR Physics, Navigation, Crowd & XPBD Simulation Engine.
// Zero `node:` imports, zero `../release/` imports, zero external deps, zero `Math.random()`.
// Fully deterministic, NaN-guarded, browser-verbatim ES module.

const EPS = 1e-8;
const MAX_SUBSTEPS = 32;
const MAX_ITERS = 64;
const MAX_WORLD_DT = 0.1;
const MAX_STEP_DT = 0.05;

function clamp(v, lo, hi) {
  if (!(v === v)) return lo;
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

function finiteOr(v, fallback) {
  return Number.isFinite(v) ? v : fallback;
}

function vec3Copy(v, fallback = [0, 0, 0]) {
  if (!v || v.length < 3) return [fallback[0], fallback[1], fallback[2]];
  return [
    finiteOr(Number(v[0]), fallback[0]),
    finiteOr(Number(v[1]), fallback[1]),
    finiteOr(Number(v[2]), fallback[2]),
  ];
}

function quatNormalize(q) {
  const w = finiteOr(q[0], 1);
  const x = finiteOr(q[1], 0);
  const y = finiteOr(q[2], 0);
  const z = finiteOr(q[3], 0);
  const len = Math.hypot(w, x, y, z);
  if (len <= EPS) return [1, 0, 0, 0];
  const inv = 1 / len;
  return [w * inv, x * inv, y * inv, z * inv];
}

function quatRotateVec(q, v) {
  const qw = q[0], qx = q[1], qy = q[2], qz = q[3];
  const vx = v[0], vy = v[1], vz = v[2];
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  return [
    vx + qw * tx + (qy * tz - qz * ty),
    vy + qw * ty + (qz * tx - qx * tz),
    vz + qw * tz + (qx * ty - qy * tx),
  ];
}

function quatRotateInvVec(q, v) {
  return quatRotateVec([q[0], -q[1], -q[2], -q[3]], v);
}

function vec3Normalize(v, fallback = [0, 1, 0]) {
  const x = finiteOr(v[0], 0);
  const y = finiteOr(v[1], 0);
  const z = finiteOr(v[2], 0);
  const len = Math.hypot(x, y, z);
  if (len <= EPS) return [fallback[0], fallback[1], fallback[2]];
  const inv = 1 / len;
  return [x * inv, y * inv, z * inv];
}

function vec3Dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function vec3Cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function orthoUnit(axis) {
  const a = vec3Normalize(axis, [0, 1, 0]);
  const ref = Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  return vec3Normalize(vec3Cross(a, ref), [1, 0, 0]);
}

function signedAngleAroundAxis(u, v, axis) {
  const c = vec3Cross(u, v);
  const s = vec3Dot(c, axis);
  const d = clamp(vec3Dot(u, v), -1, 1);
  return Math.atan2(s, d);
}

function rotateAroundAxis(v, axis, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const kdv = vec3Dot(axis, v);
  const kxv = vec3Cross(axis, v);
  return [
    v[0] * c + kxv[0] * s + axis[0] * kdv * (1 - c),
    v[1] * c + kxv[1] * s + axis[1] * kdv * (1 - c),
    v[2] * c + kxv[2] * s + axis[2] * kdv * (1 - c),
  ];
}

// ---------------------------------------------------------------------------
// 1. Spatial Hash Grid 3D
// ---------------------------------------------------------------------------

/**
 * Create a deterministic 3D spatial hash grid for broadphase radius queries.
 */
export function createSpatialHashGrid3D(cellSize = 2.0) {
  const cs = Number.isFinite(cellSize) && cellSize > 1e-6 ? cellSize : 2.0;
  const inv = 1 / cs;
  const buckets = new Map();
  const items = new Map();

  function keyOf(cx, cy, cz) {
    return `${cx},${cy},${cz}`;
  }

  function cellRange(v, r) {
    const lo = Math.floor((v - r) * inv);
    const hi = Math.floor((v + r) * inv);
    if (hi - lo > 64) {
      const mid = Math.floor(v * inv);
      return [mid - 32, mid + 32];
    }
    return [lo, hi];
  }

  function removeFromBuckets(entry) {
    for (let i = 0; i < entry.keys.length; i++) {
      const k = entry.keys[i];
      const bucket = buckets.get(k);
      if (!bucket) continue;
      const idx = bucket.indexOf(entry.id);
      if (idx !== -1) bucket.splice(idx, 1);
      if (bucket.length === 0) buckets.delete(k);
    }
  }

  return {
    cellSize: cs,
    insert(id, x, y, z, r = 0) {
      if (
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        !Number.isFinite(z)
      ) {
        return;
      }
      const rad = Math.max(0, finiteOr(r, 0));
      const existing = items.get(id);
      if (existing) removeFromBuckets(existing);

      const [x0, x1] = cellRange(x, rad);
      const [y0, y1] = cellRange(y, rad);
      const [z0, z1] = cellRange(z, rad);
      const keys = [];
      for (let cx = x0; cx <= x1; cx++) {
        for (let cy = y0; cy <= y1; cy++) {
          for (let cz = z0; cz <= z1; cz++) {
            const k = keyOf(cx, cy, cz);
            keys.push(k);
            let b = buckets.get(k);
            if (!b) {
              b = [];
              buckets.set(k, b);
            }
            b.push(id);
          }
        }
      }
      items.set(id, { id, x, y, z, r: rad, keys });
    },
    queryRadius(x, y, z, r = 0) {
      if (
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        !Number.isFinite(z)
      ) {
        return [];
      }
      const rad = Math.max(0, finiteOr(r, 0));
      const [x0, x1] = cellRange(x, rad);
      const [y0, y1] = cellRange(y, rad);
      const [z0, z1] = cellRange(z, rad);
      const seen = new Set();
      const out = [];
      for (let cx = x0; cx <= x1; cx++) {
        for (let cy = y0; cy <= y1; cy++) {
          for (let cz = z0; cz <= z1; cz++) {
            const bucket = buckets.get(keyOf(cx, cy, cz));
            if (!bucket) continue;
            for (let i = 0; i < bucket.length; i++) {
              const id = bucket[i];
              if (seen.has(id)) continue;
              seen.add(id);
              const it = items.get(id);
              if (!it) continue;
              const dx = it.x - x;
              const dy = it.y - y;
              const dz = it.z - z;
              const sumR = rad + it.r;
              if (dx * dx + dy * dy + dz * dz <= sumR * sumR) {
                out.push(id);
              }
            }
          }
        }
      }
      out.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      return out;
    },
    clear() {
      buckets.clear();
      items.clear();
    },
    size() {
      return items.size;
    },
  };
}

// ---------------------------------------------------------------------------
// 2. Rigid Body World, Contacts, Joints & Snapshots
// ---------------------------------------------------------------------------

/**
 * Create a deterministic rigid-body physics world.
 */
export function createRigidBodyWorld({ gravity = [0, -9.81, 0], floorY = 0 } = {}) {
  return {
    gravity: vec3Copy(gravity, [0, -9.81, 0]),
    floorY: floorY === null ? null : finiteOr(floorY, 0),
    bodies: [],
    bodyMap: new Map(),
    distanceJoints: [],
    hingeJoints: [],
    time: 0,
    _nextId: 0,
  };
}

/**
 * Add a sphere or box rigid body to the world.
 */
export function addRigidBody(world, opts = {}) {
  const {
    id = undefined,
    shape = 'sphere',
    pos = [0, 1, 0],
    vel = [0, 0, 0],
    radius = 0.5,
    halfExtents = [0.5, 0.5, 0.5],
    mass = 1,
    restitution = 0.35,
    friction = 0.5,
    isStatic = false,
  } = opts;

  const bodyId = id !== undefined && id !== null ? id : `body_${world._nextId++}`;
  const validShape = shape === 'box' ? 'box' : 'sphere';
  const staticFlag = Boolean(isStatic || !(Number.isFinite(mass) && mass > 0));
  const m = staticFlag ? 0 : Math.max(1e-6, mass);
  const he = vec3Copy(halfExtents, [0.5, 0.5, 0.5]);
  he[0] = Math.max(1e-4, Math.abs(he[0]));
  he[1] = Math.max(1e-4, Math.abs(he[1]));
  he[2] = Math.max(1e-4, Math.abs(he[2]));

  const body = {
    id: bodyId,
    shape: validShape,
    pos: vec3Copy(pos, [0, 1, 0]),
    vel: vec3Copy(vel, [0, 0, 0]),
    force: [0, 0, 0],
    quat: quatNormalize(opts.quat || [1, 0, 0, 0]),
    angVel: vec3Copy(opts.angVel || [0, 0, 0], [0, 0, 0]),
    radius: Math.max(1e-4, finiteOr(radius, 0.5)),
    halfExtents: he,
    mass: m,
    invMass: staticFlag ? 0 : 1 / m,
    restitution: clamp(restitution, 0, 1),
    friction: clamp(friction, 0, 2),
    isStatic: staticFlag,
  };

  if (world.bodyMap.has(bodyId)) {
    const idx = world.bodies.findIndex((b) => b.id === bodyId);
    if (idx !== -1) world.bodies[idx] = body;
  } else {
    world.bodies.push(body);
  }
  world.bodyMap.set(bodyId, body);
  return body;
}

/**
 * Resolve sphere-sphere collision (positional separation + normal/friction impulse).
 */
export function resolveSphereSphereContact(a, b) {
  if (!a || !b || !a.pos || !b.pos) {
    return { hit: false, normal: [0, 1, 0], depth: 0, impulse: 0 };
  }
  const dx = finiteOr(b.pos[0], 0) - finiteOr(a.pos[0], 0);
  const dy = finiteOr(b.pos[1], 0) - finiteOr(a.pos[1], 0);
  const dz = finiteOr(b.pos[2], 0) - finiteOr(a.pos[2], 0);
  const dist = Math.hypot(dx, dy, dz);
  const rA = Math.max(0, finiteOr(a.radius, 0.5));
  const rB = Math.max(0, finiteOr(b.radius, 0.5));
  const rSum = rA + rB;
  const depth = rSum - dist;

  let nx = 0, ny = 1, nz = 0;
  if (dist > EPS) {
    const inv = 1 / dist;
    nx = dx * inv;
    ny = dy * inv;
    nz = dz * inv;
  }
  if (depth <= 0) {
    return { hit: false, normal: [nx, ny, nz], depth: 0, impulse: 0 };
  }

  const wA = a.isStatic ? 0 : finiteOr(a.invMass, a.mass > 0 ? 1 / a.mass : 1);
  const wB = b.isStatic ? 0 : finiteOr(b.invMass, b.mass > 0 ? 1 / b.mass : 1);
  const wSum = wA + wB;

  if (wSum > 0) {
    const sepA = depth * (wA / wSum);
    const sepB = depth * (wB / wSum);
    a.pos[0] -= nx * sepA;
    a.pos[1] -= ny * sepA;
    a.pos[2] -= nz * sepA;
    b.pos[0] += nx * sepB;
    b.pos[1] += ny * sepB;
    b.pos[2] += nz * sepB;
  }

  let impulse = 0;
  if (wSum > 0 && a.vel && b.vel) {
    const rvx = finiteOr(b.vel[0], 0) - finiteOr(a.vel[0], 0);
    const rvy = finiteOr(b.vel[1], 0) - finiteOr(a.vel[1], 0);
    const rvz = finiteOr(b.vel[2], 0) - finiteOr(a.vel[2], 0);
    const vn = rvx * nx + rvy * ny + rvz * nz;
    if (vn < 0) {
      const e = Math.min(clamp(a.restitution ?? 0.35, 0, 1), clamp(b.restitution ?? 0.35, 0, 1));
      impulse = (-(1 + e) * vn) / wSum;
      a.vel[0] -= nx * impulse * wA;
      a.vel[1] -= ny * impulse * wA;
      a.vel[2] -= nz * impulse * wA;
      b.vel[0] += nx * impulse * wB;
      b.vel[1] += ny * impulse * wB;
      b.vel[2] += nz * impulse * wB;

      // Coulomb tangent friction
      const txRaw = rvx - vn * nx;
      const tyRaw = rvy - vn * ny;
      const tzRaw = rvz - vn * nz;
      const tLen = Math.hypot(txRaw, tyRaw, tzRaw);
      if (tLen > EPS) {
        const tx = txRaw / tLen;
        const ty = tyRaw / tLen;
        const tz = tzRaw / tLen;
        const mu = Math.sqrt(
          Math.max(0, finiteOr(a.friction, 0.5)) * Math.max(0, finiteOr(b.friction, 0.5))
        );
        const jt = clamp(-tLen / wSum, -impulse * mu, impulse * mu);
        a.vel[0] -= tx * jt * wA;
        a.vel[1] -= ty * jt * wA;
        a.vel[2] -= tz * jt * wA;
        b.vel[0] += tx * jt * wB;
        b.vel[1] += ty * jt * wB;
        b.vel[2] += tz * jt * wB;
      }
    }
  }

  return { hit: true, normal: [nx, ny, nz], depth, impulse };
}

/**
 * Resolve oriented/axis-aligned box contacts against Hessian plane `dot(n, p) = planeD`.
 */
export function resolveBoxPlaneContacts(body, planeNormal = [0, 1, 0], planeD = 0) {
  if (!body || !body.pos) {
    return { hit: false, contacts: [], maxDepth: 0 };
  }
  const n = vec3Normalize(planeNormal, [0, 1, 0]);
  const d = finiteOr(planeD, 0);
  const he = body.halfExtents || [body.radius ?? 0.5, body.radius ?? 0.5, body.radius ?? 0.5];
  const hx = Math.max(1e-4, finiteOr(he[0], 0.5));
  const hy = Math.max(1e-4, finiteOr(he[1], 0.5));
  const hz = Math.max(1e-4, finiteOr(he[2], 0.5));
  const q = body.quat ? quatNormalize(body.quat) : [1, 0, 0, 0];

  const contacts = [];
  let maxDepth = 0;

  for (let sx = -1; sx <= 1; sx += 2) {
    for (let sy = -1; sy <= 1; sy += 2) {
      for (let sz = -1; sz <= 1; sz += 2) {
        const local = [sx * hx, sy * hy, sz * hz];
        const rot = quatRotateVec(q, local);
        const wx = body.pos[0] + rot[0];
        const wy = body.pos[1] + rot[1];
        const wz = body.pos[2] + rot[2];
        const sd = wx * n[0] + wy * n[1] + wz * n[2] - d;
        if (sd < 0) {
          const depth = -sd;
          if (depth > maxDepth) maxDepth = depth;
          contacts.push({ point: [wx, wy, wz], depth, normal: [n[0], n[1], n[2]] });
        }
      }
    }
  }

  if (contacts.length === 0) {
    return { hit: false, contacts: [], maxDepth: 0 };
  }

  const w = body.isStatic ? 0 : finiteOr(body.invMass, body.mass > 0 ? 1 / body.mass : 1);
  if (w > 0) {
    body.pos[0] += n[0] * maxDepth;
    body.pos[1] += n[1] * maxDepth;
    body.pos[2] += n[2] * maxDepth;

    if (body.vel) {
      const vn = vec3Dot(body.vel, n);
      if (vn < 0) {
        const e = Math.abs(vn) < 0.15 ? 0 : clamp(body.restitution ?? 0.35, 0, 1);
        const jn = -(1 + e) * vn;
        body.vel[0] += n[0] * jn;
        body.vel[1] += n[1] * jn;
        body.vel[2] += n[2] * jn;

        const tvx = body.vel[0] - vec3Dot(body.vel, n) * n[0];
        const tvy = body.vel[1] - vec3Dot(body.vel, n) * n[1];
        const tvz = body.vel[2] - vec3Dot(body.vel, n) * n[2];
        const tLen = Math.hypot(tvx, tvy, tvz);
        if (tLen > EPS) {
          const mu = clamp(body.friction ?? 0.5, 0, 2);
          const jt = Math.min(tLen, jn * mu);
          const scale = jt / tLen;
          body.vel[0] -= tvx * scale;
          body.vel[1] -= tvy * scale;
          body.vel[2] -= tvz * scale;
        }
      }
      if (body.angVel) {
        body.angVel[0] *= 0.85;
        body.angVel[1] *= 0.85;
        body.angVel[2] *= 0.85;
      }
    }
  }

  return { hit: true, contacts, maxDepth };
}

function resolveBoxBoxContact(a, b) {
  const ha = a.halfExtents, hb = b.halfExtents;
  const dx = b.pos[0] - a.pos[0];
  const dy = b.pos[1] - a.pos[1];
  const dz = b.pos[2] - a.pos[2];
  const ox = ha[0] + hb[0] - Math.abs(dx);
  const oy = ha[1] + hb[1] - Math.abs(dy);
  const oz = ha[2] + hb[2] - Math.abs(dz);
  if (ox <= 0 || oy <= 0 || oz <= 0) return false;

  let nx = 0, ny = 0, nz = 0, depth = ox;
  if (ox <= oy && ox <= oz) {
    nx = dx < 0 ? -1 : 1;
    depth = ox;
  } else if (oy <= oz) {
    ny = dy < 0 ? -1 : 1;
    depth = oy;
  } else {
    nz = dz < 0 ? -1 : 1;
    depth = oz;
  }
  applyGenericContact(a, b, nx, ny, nz, depth);
  return true;
}

function resolveSphereBoxContact(sphere, box) {
  const h = box.halfExtents;
  const cx = clamp(sphere.pos[0], box.pos[0] - h[0], box.pos[0] + h[0]);
  const cy = clamp(sphere.pos[1], box.pos[1] - h[1], box.pos[1] + h[1]);
  const cz = clamp(sphere.pos[2], box.pos[2] - h[2], box.pos[2] + h[2]);
  const dx = cx - sphere.pos[0];
  const dy = cy - sphere.pos[1];
  const dz = cz - sphere.pos[2];
  const d2 = dx * dx + dy * dy + dz * dz;
  const r = sphere.radius;
  if (d2 >= r * r) return false;

  if (d2 > EPS * EPS) {
    const d = Math.sqrt(d2);
    applyGenericContact(sphere, box, dx / d, dy / d, dz / d, r - d);
  } else {
    const lx = sphere.pos[0] - box.pos[0];
    const ly = sphere.pos[1] - box.pos[1];
    const lz = sphere.pos[2] - box.pos[2];
    const px = h[0] - Math.abs(lx);
    const py = h[1] - Math.abs(ly);
    const pz = h[2] - Math.abs(lz);
    if (px <= py && px <= pz) {
      applyGenericContact(sphere, box, lx < 0 ? 1 : -1, 0, 0, px + r);
    } else if (py <= pz) {
      applyGenericContact(sphere, box, 0, ly < 0 ? 1 : -1, 0, py + r);
    } else {
      applyGenericContact(sphere, box, 0, 0, lz < 0 ? 1 : -1, pz + r);
    }
  }
  return true;
}

function applyGenericContact(a, b, nx, ny, nz, depth) {
  const wA = a.isStatic ? 0 : a.invMass;
  const wB = b.isStatic ? 0 : b.invMass;
  const wSum = wA + wB;
  if (wSum <= 0) return;

  const sepA = depth * (wA / wSum);
  const sepB = depth * (wB / wSum);
  a.pos[0] -= nx * sepA; a.pos[1] -= ny * sepA; a.pos[2] -= nz * sepA;
  b.pos[0] += nx * sepB; b.pos[1] += ny * sepB; b.pos[2] += nz * sepB;

  const rvx = b.vel[0] - a.vel[0];
  const rvy = b.vel[1] - a.vel[1];
  const rvz = b.vel[2] - a.vel[2];
  const vn = rvx * nx + rvy * ny + rvz * nz;
  if (vn < 0) {
    const e = Math.min(a.restitution, b.restitution);
    const j = (-(1 + e) * vn) / wSum;
    a.vel[0] -= nx * j * wA; a.vel[1] -= ny * j * wA; a.vel[2] -= nz * j * wA;
    b.vel[0] += nx * j * wB; b.vel[1] += ny * j * wB; b.vel[2] += nz * j * wB;
  }
}

/**
 * Add an XPBD distance constraint between two bodies in the world.
 */
export function addDistanceJoint(world, idA, idB, restLength = null, { compliance = 0 } = {}) {
  const a = world.bodyMap.get(idA);
  const b = world.bodyMap.get(idB);
  if (!a || !b) {
    throw new Error(`addDistanceJoint: missing body (${idA}, ${idB})`);
  }
  const dist = Math.hypot(
    b.pos[0] - a.pos[0],
    b.pos[1] - a.pos[1],
    b.pos[2] - a.pos[2]
  );
  const joint = {
    id: `dj_${world.distanceJoints.length}`,
    a: idA,
    b: idB,
    restLength: restLength === null || restLength === undefined ? dist : Math.max(0, finiteOr(restLength, dist)),
    compliance: Math.max(0, finiteOr(compliance, 0)),
    lambda: 0,
  };
  world.distanceJoints.push(joint);
  return joint;
}

/**
 * Add a hinge joint anchored at world point `anchor` with axis and angular limits.
 */
export function addHingeJoint(
  world,
  idA,
  idB,
  anchor,
  axis = [0, 1, 0],
  { minAngle = -Math.PI, maxAngle = Math.PI } = {}
) {
  const a = world.bodyMap.get(idA);
  const b = world.bodyMap.get(idB);
  if (!a || !b) {
    throw new Error(`addHingeJoint: missing body (${idA}, ${idB})`);
  }
  const anc = vec3Copy(anchor, [
    0.5 * (a.pos[0] + b.pos[0]),
    0.5 * (a.pos[1] + b.pos[1]),
    0.5 * (a.pos[2] + b.pos[2]),
  ]);
  const ax = vec3Normalize(axis, [0, 1, 0]);
  const localA = quatRotateInvVec(a.quat, [anc[0] - a.pos[0], anc[1] - a.pos[1], anc[2] - a.pos[2]]);
  const localB = quatRotateInvVec(b.quat, [anc[0] - b.pos[0], anc[1] - b.pos[1], anc[2] - b.pos[2]]);

  const relB = [b.pos[0] - anc[0], b.pos[1] - anc[1], b.pos[2] - anc[2]];
  const proj = vec3Dot(relB, ax);
  const perp = [relB[0] - ax[0] * proj, relB[1] - ax[1] * proj, relB[2] - ax[2] * proj];
  const refDir = Math.hypot(perp[0], perp[1], perp[2]) > EPS ? vec3Normalize(perp) : orthoUnit(ax);

  const joint = {
    id: `hj_${world.hingeJoints.length}`,
    a: idA,
    b: idB,
    anchor: anc,
    axis: ax,
    localA,
    localB,
    refDir,
    minAngle: finiteOr(minAngle, -Math.PI),
    maxAngle: finiteOr(maxAngle, Math.PI),
    angle: 0,
  };
  if (joint.minAngle > joint.maxAngle) {
    const tmp = joint.minAngle;
    joint.minAngle = joint.maxAngle;
    joint.maxAngle = tmp;
  }
  world.hingeJoints.push(joint);
  return joint;
}

function solveDistanceJoints(world, h) {
  const joints = world.distanceJoints;
  const h2 = h * h;
  for (let i = 0; i < joints.length; i++) {
    const j = joints[i];
    const a = world.bodyMap.get(j.a);
    const b = world.bodyMap.get(j.b);
    if (!a || !b) continue;
    const wA = a.isStatic ? 0 : a.invMass;
    const wB = b.isStatic ? 0 : b.invMass;
    const alpha = j.compliance / Math.max(1e-12, h2);
    const wSum = wA + wB + alpha;
    if (wSum <= EPS) continue;

    const dx = b.pos[0] - a.pos[0];
    const dy = b.pos[1] - a.pos[1];
    const dz = b.pos[2] - a.pos[2];
    const dist = Math.hypot(dx, dy, dz);
    let nx = 1, ny = 0, nz = 0;
    if (dist > EPS) {
      nx = dx / dist;
      ny = dy / dist;
      nz = dz / dist;
    }
    const C = dist - j.restLength;
    const dl = (-C - alpha * j.lambda) / wSum;
    if (!Number.isFinite(dl)) continue;
    j.lambda += dl;
    a.pos[0] -= nx * dl * wA;
    a.pos[1] -= ny * dl * wA;
    a.pos[2] -= nz * dl * wA;
    b.pos[0] += nx * dl * wB;
    b.pos[1] += ny * dl * wB;
    b.pos[2] += nz * dl * wB;
  }
}

function solveHingeJoints(world) {
  const joints = world.hingeJoints;
  for (let i = 0; i < joints.length; i++) {
    const j = joints[i];
    const a = world.bodyMap.get(j.a);
    const b = world.bodyMap.get(j.b);
    if (!a || !b) continue;
    const wA = a.isStatic ? 0 : a.invMass;
    const wB = b.isStatic ? 0 : b.invMass;
    const wSum = wA + wB;
    if (wSum <= 0) continue;

    const rA = quatRotateVec(a.quat, j.localA);
    const rB = quatRotateVec(b.quat, j.localB);
    const pAx = a.pos[0] + rA[0];
    const pAy = a.pos[1] + rA[1];
    const pAz = a.pos[2] + rA[2];
    const pBx = b.pos[0] + rB[0];
    const pBy = b.pos[1] + rB[1];
    const pBz = b.pos[2] + rB[2];

    const ex = pBx - pAx;
    const ey = pBy - pAy;
    const ez = pBz - pAz;
    const sA = wA / wSum;
    const sB = wB / wSum;
    a.pos[0] += ex * sA; a.pos[1] += ey * sA; a.pos[2] += ez * sA;
    b.pos[0] -= ex * sB; b.pos[1] -= ey * sB; b.pos[2] -= ez * sB;

    // Update current anchor estimate and enforce hinge plane + angular limits on body B relative to anchor
    const ancX = a.pos[0] + rA[0];
    const ancY = a.pos[1] + rA[1];
    const ancZ = a.pos[2] + rA[2];
    j.anchor = [ancX, ancY, ancZ];

    if (wB > 0) {
      const rel = [b.pos[0] - ancX, b.pos[1] - ancY, b.pos[2] - ancZ];
      const axial = vec3Dot(rel, j.axis);
      // Remove out-of-plane drift if axis originally lay perpendicular to arm
      const perp = [
        rel[0] - j.axis[0] * axial,
        rel[1] - j.axis[1] * axial,
        rel[2] - j.axis[2] * axial,
      ];
      const pLen = Math.hypot(perp[0], perp[1], perp[2]);
      if (pLen > EPS) {
        const dir = [perp[0] / pLen, perp[1] / pLen, perp[2] / pLen];
        const ang = signedAngleAroundAxis(j.refDir, dir, j.axis);
        j.angle = ang;
        if (ang < j.minAngle || ang > j.maxAngle) {
          const targetAng = clamp(ang, j.minAngle, j.maxAngle);
          const clampedDir = rotateAroundAxis(j.refDir, j.axis, targetAng);
          b.pos[0] = ancX + j.axis[0] * axial + clampedDir[0] * pLen;
          b.pos[1] = ancY + j.axis[1] * axial + clampedDir[1] * pLen;
          b.pos[2] = ancZ + j.axis[2] * axial + clampedDir[2] * pLen;
          j.angle = targetAng;
        }
      }
    }
  }
}

function bodyBoundRadius(body) {
  if (body.shape === 'box') {
    const h = body.halfExtents;
    return Math.hypot(h[0], h[1], h[2]);
  }
  return body.radius;
}

/**
 * Step the rigid-body world forward deterministically.
 */
export function stepRigidBodyWorld(
  world,
  dt = 1 / 60,
  { substeps = 2, jointIterations = 4 } = {}
) {
  const bodies = world.bodies;
  if (!Number.isFinite(dt) || dt <= 0) {
    return { steps: 0, contacts: 0, kineticEnergy: auditPhysicsEnergy(world).kinetic };
  }
  const safeDt = clamp(dt, 0, MAX_WORLD_DT);
  const nSub = Math.max(1, Math.min(MAX_SUBSTEPS, substeps | 0));
  const nJoint = Math.max(0, Math.min(MAX_ITERS, jointIterations | 0));
  const h = safeDt / nSub;
  const g = world.gravity;
  const hasJoints = world.distanceJoints.length > 0 || world.hingeJoints.length > 0;
  let totalContacts = 0;

  for (let s = 0; s < nSub; s++) {
    const prePos = hasJoints ? new Array(bodies.length) : null;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (b.isStatic || b.invMass <= 0) continue;
      if (prePos) prePos[i] = [b.pos[0], b.pos[1], b.pos[2]];

      b.vel[0] += (g[0] + b.force[0] * b.invMass) * h;
      b.vel[1] += (g[1] + b.force[1] * b.invMass) * h;
      b.vel[2] += (g[2] + b.force[2] * b.invMass) * h;

      b.pos[0] += b.vel[0] * h;
      b.pos[1] += b.vel[1] * h;
      b.pos[2] += b.vel[2] * h;

      const wx = b.angVel[0], wy = b.angVel[1], wz = b.angVel[2];
      if (wx !== 0 || wy !== 0 || wz !== 0) {
        const [qw, qx, qy, qz] = b.quat;
        const hh = 0.5 * h;
        b.quat = quatNormalize([
          qw + hh * (-wx * qx - wy * qy - wz * qz),
          qx + hh * (wx * qw + wy * qz - wz * qy),
          qy + hh * (wy * qw + wz * qx - wx * qz),
          qz + hh * (wz * qw + wx * qy - wy * qx),
        ]);
      }
    }

    if (hasJoints && nJoint > 0) {
      for (let dj = 0; dj < world.distanceJoints.length; dj++) {
        world.distanceJoints[dj].lambda = 0;
      }
      for (let it = 0; it < nJoint; it++) {
        solveDistanceJoints(world, h);
        solveHingeJoints(world);
      }
      const invH = 1 / h;
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        if (b.isStatic || b.invMass <= 0 || !prePos[i]) continue;
        b.vel[0] = (b.pos[0] - prePos[i][0]) * invH;
        b.vel[1] = (b.pos[1] - prePos[i][1]) * invH;
        b.vel[2] = (b.pos[2] - prePos[i][2]) * invH;
      }
    }

    // Floor contacts
    if (world.floorY !== null && Number.isFinite(world.floorY)) {
      const fy = world.floorY;
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        if (b.isStatic || b.invMass <= 0) continue;
        if (b.shape === 'box') {
          const res = resolveBoxPlaneContacts(b, [0, 1, 0], fy);
          if (res.hit) totalContacts += res.contacts.length;
        } else {
          const pen = fy + b.radius - b.pos[1];
          if (pen > 0) {
            totalContacts += 1;
            b.pos[1] = fy + b.radius;
            if (b.vel[1] < 0) {
              const e = Math.abs(b.vel[1]) < 0.15 ? 0 : b.restitution;
              const jn = -(1 + e) * b.vel[1];
              b.vel[1] += jn;
              const hSpd = Math.hypot(b.vel[0], b.vel[2]);
              if (hSpd > EPS) {
                const jt = Math.min(hSpd, jn * b.friction);
                const k = (hSpd - jt) / hSpd;
                b.vel[0] *= k;
                b.vel[2] *= k;
              }
            }
          }
        }
      }
    }

    // Pairwise body contacts (broadphase spatial hash when N > 24, deterministic pair ordering)
    const pairs = [];
    if (bodies.length > 24) {
      let maxR = 0.5;
      for (let i = 0; i < bodies.length; i++) {
        const r = bodyBoundRadius(bodies[i]);
        if (r > maxR) maxR = r;
      }
      const grid = createSpatialHashGrid3D(Math.max(1.0, maxR * 2));
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        grid.insert(i, b.pos[0], b.pos[1], b.pos[2], bodyBoundRadius(b));
      }
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        const hits = grid.queryRadius(b.pos[0], b.pos[1], b.pos[2], bodyBoundRadius(b));
        for (let k = 0; k < hits.length; k++) {
          const j = hits[k];
          if (j > i) pairs.push([i, j]);
        }
      }
    } else {
      for (let i = 0; i < bodies.length; i++) {
        for (let j = i + 1; j < bodies.length; j++) {
          pairs.push([i, j]);
        }
      }
    }

    for (let p = 0; p < pairs.length; p++) {
      const a = bodies[pairs[p][0]];
      const b = bodies[pairs[p][1]];
      if (a.isStatic && b.isStatic) continue;
      if (a.shape === 'sphere' && b.shape === 'sphere') {
        if (resolveSphereSphereContact(a, b).hit) totalContacts += 1;
      } else if (a.shape === 'box' && b.shape === 'box') {
        if (resolveBoxBoxContact(a, b)) totalContacts += 1;
      } else if (a.shape === 'sphere' && b.shape === 'box') {
        if (resolveSphereBoxContact(a, b)) totalContacts += 1;
      } else {
        if (resolveSphereBoxContact(b, a)) totalContacts += 1;
      }
    }

    // Finiteness guard
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      for (let k = 0; k < 3; k++) {
        if (!Number.isFinite(b.pos[k])) b.pos[k] = 0;
        if (!Number.isFinite(b.vel[k])) b.vel[k] = 0;
        if (!Number.isFinite(b.angVel[k])) b.angVel[k] = 0;
      }
      b.quat = quatNormalize(b.quat);
    }
    world.time += h;
  }

  for (let i = 0; i < bodies.length; i++) {
    bodies[i].force[0] = 0;
    bodies[i].force[1] = 0;
    bodies[i].force[2] = 0;
  }

  const energy = auditPhysicsEnergy(world);
  return { steps: nSub, contacts: totalContacts, kineticEnergy: energy.kinetic };
}

/**
 * Cast a swept sphere along `origin + t * delta` (`t in [0, 1]`) against spheres and optional floorY.
 */
export function sweptSphereCast(origin, delta, radius, spheres = [], { floorY = null } = {}) {
  const o = vec3Copy(origin, [0, 0, 0]);
  const d = vec3Copy(delta, [0, 0, 0]);
  const r = Math.max(0, finiteOr(radius, 0));
  const a = vec3Dot(d, d);
  let best = null;

  for (let i = 0; i < spheres.length; i++) {
    const s = spheres[i];
    if (!s) continue;
    const c = vec3Copy(s.pos || s.center, [0, 0, 0]);
    const R = r + Math.max(0, finiteOr(s.radius, 0));
    const mx = o[0] - c[0];
    const my = o[1] - c[1];
    const mz = o[2] - c[2];
    const cTerm = mx * mx + my * my + mz * mz - R * R;

    if (cTerm <= 0) {
      const n = vec3Normalize([mx, my, mz], [0, 1, 0]);
      best = {
        hit: true,
        t: 0,
        point: [o[0] - n[0] * r, o[1] - n[1] * r, o[2] - n[2] * r],
        normal: n,
        hitId: s.id !== undefined ? s.id : i,
      };
      break;
    }

    if (a <= EPS * EPS) continue;
    const bTerm = mx * d[0] + my * d[1] + mz * d[2];
    if (bTerm > 0) continue;
    const disc = bTerm * bTerm - a * cTerm;
    if (disc < 0) continue;
    const t = (-bTerm - Math.sqrt(disc)) / a;
    if (t >= 0 && t <= 1 && (!best || t < best.t)) {
      const cx = o[0] + t * d[0];
      const cy = o[1] + t * d[1];
      const cz = o[2] + t * d[2];
      const n = vec3Normalize([cx - c[0], cy - c[1], cz - c[2]], [0, 1, 0]);
      best = {
        hit: true,
        t,
        point: [cx - n[0] * r, cy - n[1] * r, cz - n[2] * r],
        normal: n,
        hitId: s.id !== undefined ? s.id : i,
      };
    }
  }

  if (floorY !== null && Number.isFinite(floorY)) {
    const fy = floorY;
    if (o[1] - r <= fy) {
      const candidate = {
        hit: true,
        t: 0,
        point: [o[0], fy, o[2]],
        normal: [0, 1, 0],
        hitId: '__floor__',
      };
      if (!best || 0 < best.t) best = candidate;
    } else if (d[1] < -EPS) {
      const t = (fy + r - o[1]) / d[1];
      if (t >= 0 && t <= 1 && (!best || t < best.t)) {
        best = {
          hit: true,
          t,
          point: [o[0] + t * d[0], fy, o[2] + t * d[2]],
          normal: [0, 1, 0],
          hitId: '__floor__',
        };
      }
    }
  }

  return best;
}

/**
 * Serialize a physics world to a deterministic plain JSON-safe snapshot.
 */
export function serializePhysicsSnapshot(world) {
  return {
    version: 1,
    gravity: [world.gravity[0], world.gravity[1], world.gravity[2]],
    floorY: world.floorY,
    time: world.time,
    nextId: world._nextId ?? world.bodies.length,
    bodies: world.bodies.map((b) => ({
      id: b.id,
      shape: b.shape,
      pos: [b.pos[0], b.pos[1], b.pos[2]],
      vel: [b.vel[0], b.vel[1], b.vel[2]],
      force: [b.force[0], b.force[1], b.force[2]],
      quat: [b.quat[0], b.quat[1], b.quat[2], b.quat[3]],
      angVel: [b.angVel[0], b.angVel[1], b.angVel[2]],
      radius: b.radius,
      halfExtents: [b.halfExtents[0], b.halfExtents[1], b.halfExtents[2]],
      mass: b.mass,
      invMass: b.invMass,
      restitution: b.restitution,
      friction: b.friction,
      isStatic: b.isStatic,
    })),
    distanceJoints: world.distanceJoints.map((j) => ({
      id: j.id,
      a: j.a,
      b: j.b,
      restLength: j.restLength,
      compliance: j.compliance,
      lambda: j.lambda,
    })),
    hingeJoints: world.hingeJoints.map((j) => ({
      id: j.id,
      a: j.a,
      b: j.b,
      anchor: [j.anchor[0], j.anchor[1], j.anchor[2]],
      axis: [j.axis[0], j.axis[1], j.axis[2]],
      localA: [j.localA[0], j.localA[1], j.localA[2]],
      localB: [j.localB[0], j.localB[1], j.localB[2]],
      refDir: [j.refDir[0], j.refDir[1], j.refDir[2]],
      minAngle: j.minAngle,
      maxAngle: j.maxAngle,
      angle: j.angle,
    })),
  };
}

/**
 * Restore a rigid-body world from a serialized snapshot with exact numeric preservation.
 */
export function restorePhysicsSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') {
    throw new TypeError('restorePhysicsSnapshot: expected snapshot object');
  }
  const world = createRigidBodyWorld({
    gravity: snapshot.gravity,
    floorY: snapshot.floorY,
  });
  world.time = finiteOr(snapshot.time, 0);
  world._nextId = Number.isInteger(snapshot.nextId) ? snapshot.nextId : 0;

  const bodies = Array.isArray(snapshot.bodies) ? snapshot.bodies : [];
  for (let i = 0; i < bodies.length; i++) {
    const sb = bodies[i];
    const body = {
      id: sb.id,
      shape: sb.shape === 'box' ? 'box' : 'sphere',
      pos: [sb.pos[0], sb.pos[1], sb.pos[2]],
      vel: [sb.vel[0], sb.vel[1], sb.vel[2]],
      force: [sb.force[0], sb.force[1], sb.force[2]],
      quat: [sb.quat[0], sb.quat[1], sb.quat[2], sb.quat[3]],
      angVel: [sb.angVel[0], sb.angVel[1], sb.angVel[2]],
      radius: sb.radius,
      halfExtents: [sb.halfExtents[0], sb.halfExtents[1], sb.halfExtents[2]],
      mass: sb.mass,
      invMass: sb.invMass,
      restitution: sb.restitution,
      friction: sb.friction,
      isStatic: Boolean(sb.isStatic),
    };
    world.bodies.push(body);
    world.bodyMap.set(body.id, body);
  }

  const djs = Array.isArray(snapshot.distanceJoints) ? snapshot.distanceJoints : [];
  for (let i = 0; i < djs.length; i++) {
    const j = djs[i];
    world.distanceJoints.push({
      id: j.id,
      a: j.a,
      b: j.b,
      restLength: j.restLength,
      compliance: j.compliance,
      lambda: j.lambda,
    });
  }

  const hjs = Array.isArray(snapshot.hingeJoints) ? snapshot.hingeJoints : [];
  for (let i = 0; i < hjs.length; i++) {
    const j = hjs[i];
    world.hingeJoints.push({
      id: j.id,
      a: j.a,
      b: j.b,
      anchor: [j.anchor[0], j.anchor[1], j.anchor[2]],
      axis: [j.axis[0], j.axis[1], j.axis[2]],
      localA: [j.localA[0], j.localA[1], j.localA[2]],
      localB: [j.localB[0], j.localB[1], j.localB[2]],
      refDir: [j.refDir[0], j.refDir[1], j.refDir[2]],
      minAngle: j.minAngle,
      maxAngle: j.maxAngle,
      angle: j.angle,
    });
  }

  return world;
}

/**
 * Audit kinetic, potential, total energy, max speed, and finiteness of a world.
 */
export function auditPhysicsEnergy(world) {
  const g = world.gravity || [0, -9.81, 0];
  const fy = world.floorY !== null && Number.isFinite(world.floorY) ? world.floorY : 0;
  let kinetic = 0;
  let potential = 0;
  let maxSpeed = 0;
  let finite = true;

  for (let i = 0; i < world.bodies.length; i++) {
    const b = world.bodies[i];
    for (let k = 0; k < 3; k++) {
      if (!Number.isFinite(b.pos[k]) || !Number.isFinite(b.vel[k])) {
        finite = false;
      }
    }
    if (b.isStatic || b.invMass <= 0 || b.mass <= 0) continue;
    const v2 = b.vel[0] * b.vel[0] + b.vel[1] * b.vel[1] + b.vel[2] * b.vel[2];
    const spd = Math.sqrt(Math.max(0, v2));
    if (spd > maxSpeed) maxSpeed = spd;
    kinetic += 0.5 * b.mass * v2;
    potential += -b.mass * (g[0] * b.pos[0] + g[1] * (b.pos[1] - fy) + g[2] * b.pos[2]);
  }

  const total = kinetic + potential;
  if (!Number.isFinite(kinetic) || !Number.isFinite(potential) || !Number.isFinite(total)) {
    finite = false;
  }
  return { kinetic, potential, total, maxSpeed, finite };
}

// ---------------------------------------------------------------------------
// 3. Navigation Mesh Grid, A*, Funnel Smoothing & Flow Field 2D
// ---------------------------------------------------------------------------

class MinHeap {
  constructor() {
    this.nodes = [];
    this.keys = [];
  }
  get length() {
    return this.nodes.length;
  }
  push(node, key) {
    let i = this.nodes.length;
    this.nodes.push(node);
    this.keys.push(key);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p] < key || (this.keys[p] === key && this.nodes[p] <= node)) break;
      this.nodes[i] = this.nodes[p];
      this.keys[i] = this.keys[p];
      i = p;
    }
    this.nodes[i] = node;
    this.keys[i] = key;
  }
  pop() {
    const top = this.nodes[0];
    const lastN = this.nodes.pop();
    const lastK = this.keys.pop();
    const len = this.nodes.length;
    if (len > 0) {
      let i = 0;
      while (true) {
        const l = (i << 1) + 1;
        const r = l + 1;
        let sm = i;
        let smK = lastK;
        let smN = lastN;
        if (l < len && (this.keys[l] < smK || (this.keys[l] === smK && this.nodes[l] < smN))) {
          sm = l; smK = this.keys[l]; smN = this.nodes[l];
        }
        if (r < len && (this.keys[r] < smK || (this.keys[r] === smK && this.nodes[r] < smN))) {
          sm = r; smK = this.keys[r]; smN = this.nodes[r];
        }
        if (sm === i) break;
        this.nodes[i] = this.nodes[sm];
        this.keys[i] = this.keys[sm];
        i = sm;
      }
      this.nodes[i] = lastN;
      this.keys[i] = lastK;
    }
    return top;
  }
}

function parseGridCoord(pt, width) {
  if (typeof pt === 'number' && Number.isFinite(pt)) {
    const idx = pt | 0;
    return [idx % width, Math.floor(idx / width)];
  }
  if (Array.isArray(pt)) {
    return [Math.round(finiteOr(pt[0], -1)), Math.round(finiteOr(pt[1], -1))];
  }
  if (pt && typeof pt === 'object') {
    const x = pt.x ?? 0;
    const y = pt.y !== undefined ? pt.y : (pt.z ?? 0);
    return [Math.round(finiteOr(x, -1)), Math.round(finiteOr(y, -1))];
  }
  return [-1, -1];
}

/**
 * Build a 2D navigation grid representation from a walkable mask array.
 */
export function buildNavMeshFromGrid(walkable, width, height, { cellSize = 1 } = {}) {
  const w = Math.max(0, width | 0);
  const h = Math.max(0, height | 0);
  const cs = Number.isFinite(cellSize) && cellSize > 1e-6 ? cellSize : 1;
  const total = w * h;
  const mask = new Uint8Array(total);
  let walkableCount = 0;

  for (let i = 0; i < total; i++) {
    const v = walkable ? walkable[i] : 0;
    const ok = v === true || (typeof v === 'number' && Number.isFinite(v) && v > 0);
    mask[i] = ok ? 1 : 0;
    if (ok) walkableCount += 1;
  }

  return { width: w, height: h, cellSize: cs, walkable: mask, cellCount: total, walkableCount };
}

/**
 * 8-connected A* pathfinding on a nav grid with diagonal corner-cut prevention.
 */
export function findNavPathAStar(nav, start, goal) {
  if (!nav || nav.width <= 0 || nav.height <= 0) {
    return { path: [], cost: Infinity, visited: 0, found: false };
  }
  const { width: w, height: h, cellSize: cs, walkable } = nav;
  const [sx, sy] = parseGridCoord(start, w);
  const [gx, gy] = parseGridCoord(goal, w);
  if (
    sx < 0 || sx >= w || sy < 0 || sy >= h ||
    gx < 0 || gx >= w || gy < 0 || gy >= h
  ) {
    return { path: [], cost: Infinity, visited: 0, found: false };
  }
  const sIdx = sy * w + sx;
  const gIdx = gy * w + gx;
  if (!walkable[sIdx] || !walkable[gIdx]) {
    return { path: [], cost: Infinity, visited: 0, found: false };
  }
  if (sIdx === gIdx) {
    return { path: [[sx, sy]], cost: 0, visited: 1, found: true };
  }

  const total = w * h;
  const gScore = new Float64Array(total);
  gScore.fill(Infinity);
  const prev = new Int32Array(total);
  prev.fill(-1);
  const closed = new Uint8Array(total);
  const heap = new MinHeap();
  const SQRT2 = Math.SQRT2;

  const heuristic = (x, y) => {
    const dx = Math.abs(gx - x);
    const dy = Math.abs(gy - y);
    return cs * (Math.max(dx, dy) + (SQRT2 - 1) * Math.min(dx, dy));
  };

  gScore[sIdx] = 0;
  heap.push(sIdx, heuristic(sx, sy));
  let visited = 0;

  const dirs = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2],
  ];

  while (heap.length > 0) {
    const u = heap.pop();
    if (closed[u]) continue;
    closed[u] = 1;
    visited += 1;
    if (u === gIdx) break;

    const ux = u % w;
    const uy = (u / w) | 0;
    const gu = gScore[u];

    for (let d = 0; d < 8; d++) {
      const dx = dirs[d][0];
      const dy = dirs[d][1];
      const nx = ux + dx;
      const ny = uy + dy;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const v = ny * w + nx;
      if (closed[v] || !walkable[v]) continue;
      if (dx !== 0 && dy !== 0) {
        if (!walkable[uy * w + nx] || !walkable[ny * w + ux]) continue;
      }
      const ng = gu + dirs[d][2] * cs;
      if (ng < gScore[v]) {
        gScore[v] = ng;
        prev[v] = u;
        heap.push(v, ng + heuristic(nx, ny));
      }
    }
  }

  if (!Number.isFinite(gScore[gIdx])) {
    return { path: [], cost: Infinity, visited, found: false };
  }

  const path = [];
  let cur = gIdx;
  while (cur !== -1) {
    path.push([cur % w, (cur / w) | 0]);
    cur = prev[cur];
  }
  path.reverse();
  return { path, cost: gScore[gIdx], visited, found: true };
}

function gridLineWalkable(nav, ax, ay, bx, by) {
  const { width: w, height: h, walkable } = nav;
  let x = ax;
  let y = ay;
  const dx = Math.abs(bx - ax);
  const dy = Math.abs(by - ay);
  const sx = bx > ax ? 1 : bx < ax ? -1 : 0;
  const sy = by > ay ? 1 : by < ay ? -1 : 0;
  const steps = Math.max(1, Math.ceil((dx + dy) * 2));

  // Sample exact supercover cell crossings including orthogonal corner guards
  let prevX = Math.round(x);
  let prevY = Math.round(y);
  if (prevX < 0 || prevX >= w || prevY < 0 || prevY >= h || !walkable[prevY * w + prevX]) {
    return false;
  }
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const cx = Math.round(ax + (bx - ax) * t);
    const cy = Math.round(ay + (by - ay) * t);
    if (cx < 0 || cx >= w || cy < 0 || cy >= h || !walkable[cy * w + cx]) {
      return false;
    }
    if (cx !== prevX && cy !== prevY) {
      if (!walkable[prevY * w + cx] || !walkable[cy * w + prevX]) {
        return false;
      }
    }
    prevX = cx;
    prevY = cy;
  }
  return true;
}

/**
 * Smooth a grid path via obstacle-aware string-pulling / funnel line-of-sight pruning.
 */
export function smoothNavPathFunnel(nav, path) {
  if (!Array.isArray(path) || path.length === 0) return [];
  const w = nav?.width ?? 0;
  const pts = path.map((p) => parseGridCoord(p, Math.max(1, w)));
  if (pts.length <= 2 || !nav || w <= 0 || nav.height <= 0) {
    return pts.map((p) => [p[0], p[1]]);
  }

  const out = [pts[0]];
  let anchor = 0;
  while (anchor < pts.length - 1) {
    let furthest = anchor + 1;
    for (let j = pts.length - 1; j > anchor + 1; j--) {
      if (gridLineWalkable(nav, pts[anchor][0], pts[anchor][1], pts[j][0], pts[j][1])) {
        furthest = j;
        break;
      }
    }
    out.push(pts[furthest]);
    anchor = furthest;
  }
  return out;
}

/**
 * Build a 2D Dijkstra distance + smooth normalized vector flow field toward `(goalX, goalY)`.
 */
export function buildFlowField2D(costs, width, height, goalX, goalY) {
  const w = Math.max(0, width | 0);
  const h = Math.max(0, height | 0);
  const total = w * h;
  const dist = new Float32Array(total);
  const dirX = new Float32Array(total);
  const dirY = new Float32Array(total);
  dist.fill(Infinity);

  const gx = goalX | 0;
  const gy = goalY | 0;
  if (w === 0 || h === 0 || gx < 0 || gx >= w || gy < 0 || gy >= h) {
    return { width: w, height: h, dist, dirX, dirY };
  }
  const gIdx = gy * w + gx;
  const gCost = costs ? costs[gIdx] : 1;
  if (!(gCost > 0 && Number.isFinite(gCost))) {
    return { width: w, height: h, dist, dirX, dirY };
  }

  const done = new Uint8Array(total);
  const heap = new MinHeap();
  dist[gIdx] = 0;
  heap.push(gIdx, 0);

  while (heap.length > 0) {
    const u = heap.pop();
    if (done[u]) continue;
    done[u] = 1;
    const ux = u % w;
    const uy = (u / w) | 0;
    const du = dist[u];

    const relax = (v) => {
      if (done[v]) return;
      const c = costs ? costs[v] : 1;
      if (!(c > 0 && Number.isFinite(c))) return;
      const nd = du + c;
      if (nd < dist[v]) {
        dist[v] = nd;
        heap.push(v, nd);
      }
    };
    if (ux > 0) relax(u - 1);
    if (ux + 1 < w) relax(u + 1);
    if (uy > 0) relax(u - w);
    if (uy + 1 < h) relax(u + w);
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const dc = dist[idx];
      if (!Number.isFinite(dc) || idx === gIdx) continue;
      const dl = x > 0 && Number.isFinite(dist[idx - 1]) ? dist[idx - 1] : dc;
      const dr = x + 1 < w && Number.isFinite(dist[idx + 1]) ? dist[idx + 1] : dc;
      const du = y > 0 && Number.isFinite(dist[idx - w]) ? dist[idx - w] : dc;
      const dd = y + 1 < h && Number.isFinite(dist[idx + w]) ? dist[idx + w] : dc;
      const fx = dl - dr;
      const fy = du - dd;
      const len = Math.hypot(fx, fy);
      if (len > EPS) {
        dirX[idx] = fx / len;
        dirY[idx] = fy / len;
      } else {
        // Fallback: step directly toward lowest walkable neighbor
        let bestD = dc;
        let bx = 0, by = 0;
        if (x > 0 && dist[idx - 1] < bestD) { bestD = dist[idx - 1]; bx = -1; by = 0; }
        if (x + 1 < w && dist[idx + 1] < bestD) { bestD = dist[idx + 1]; bx = 1; by = 0; }
        if (y > 0 && dist[idx - w] < bestD) { bestD = dist[idx - w]; bx = 0; by = -1; }
        if (y + 1 < h && dist[idx + w] < bestD) { bestD = dist[idx + w]; bx = 0; by = 1; }
        dirX[idx] = bx;
        dirY[idx] = by;
      }
    }
  }

  return { width: w, height: h, dist, dirX, dirY };
}

// ---------------------------------------------------------------------------
// 4. ORCA Reciprocal Velocity Obstacle Avoidance (2D XZ / XY)
// ---------------------------------------------------------------------------

function dot2(ax, ay, bx, by) { return ax * bx + ay * by; }
function det2(ax, ay, bx, by) { return ax * by - ay * bx; }

function linearProgram1(lines, lineNo, radius, optX, optY, dirOpt, result) {
  const line = lines[lineNo];
  const dotP = dot2(line.px, line.py, line.dx, line.dy);
  const disc = dotP * dotP + radius * radius - dot2(line.px, line.py, line.px, line.py);
  if (disc < 0) return false;
  const sqrtD = Math.sqrt(disc);
  let tLeft = -dotP - sqrtD;
  let tRight = -dotP + sqrtD;

  for (let i = 0; i < lineNo; i++) {
    const denom = det2(line.dx, line.dy, lines[i].dx, lines[i].dy);
    const numer = det2(lines[i].dx, lines[i].dy, line.px - lines[i].px, line.py - lines[i].py);
    if (Math.abs(denom) <= EPS) {
      if (numer < 0) return false;
      continue;
    }
    const t = numer / denom;
    if (denom >= 0) {
      if (t < tRight) tRight = t;
    } else {
      if (t > tLeft) tLeft = t;
    }
    if (tLeft > tRight) return false;
  }

  let t;
  if (dirOpt) {
    t = dot2(optX, optY, line.dx, line.dy) > 0 ? tRight : tLeft;
  } else {
    t = dot2(line.dx, line.dy, optX - line.px, optY - line.py);
    if (t < tLeft) t = tLeft;
    else if (t > tRight) t = tRight;
  }
  result[0] = line.px + t * line.dx;
  result[1] = line.py + t * line.dy;
  return true;
}

function linearProgram2(lines, radius, optX, optY, dirOpt, result) {
  if (dirOpt) {
    result[0] = optX * radius;
    result[1] = optY * radius;
  } else if (dot2(optX, optY, optX, optY) > radius * radius) {
    const l = Math.hypot(optX, optY);
    result[0] = (optX / l) * radius;
    result[1] = (optY / l) * radius;
  } else {
    result[0] = optX;
    result[1] = optY;
  }

  for (let i = 0; i < lines.length; i++) {
    if (det2(lines[i].dx, lines[i].dy, lines[i].px - result[0], lines[i].py - result[1]) > 0) {
      const tx = result[0], ty = result[1];
      if (!linearProgram1(lines, i, radius, optX, optY, dirOpt, result)) {
        result[0] = tx;
        result[1] = ty;
        return i;
      }
    }
  }
  return lines.length;
}

function linearProgram3(lines, beginLine, radius, result) {
  let distance = 0;
  for (let i = beginLine; i < lines.length; i++) {
    if (det2(lines[i].dx, lines[i].dy, lines[i].px - result[0], lines[i].py - result[1]) > distance) {
      const proj = [];
      for (let j = 0; j < i; j++) {
        const denom = det2(lines[i].dx, lines[i].dy, lines[j].dx, lines[j].dy);
        let px, py;
        if (Math.abs(denom) <= EPS) {
          if (dot2(lines[i].dx, lines[i].dy, lines[j].dx, lines[j].dy) > 0) continue;
          px = 0.5 * (lines[i].px + lines[j].px);
          py = 0.5 * (lines[i].py + lines[j].py);
        } else {
          const t = det2(lines[j].dx, lines[j].dy, lines[i].px - lines[j].px, lines[i].py - lines[j].py) / denom;
          px = lines[i].px + t * lines[i].dx;
          py = lines[i].py + t * lines[i].dy;
        }
        const dx = lines[j].dx - lines[i].dx;
        const dy = lines[j].dy - lines[i].dy;
        const l = Math.hypot(dx, dy);
        if (l <= EPS) continue;
        proj.push({ px, py, dx: dx / l, dy: dy / l });
      }
      const tx = result[0], ty = result[1];
      const optX = -lines[i].dy;
      const optY = lines[i].dx;
      if (linearProgram2(proj, radius, optX, optY, true, result) < proj.length) {
        result[0] = tx;
        result[1] = ty;
      }
      distance = det2(lines[i].dx, lines[i].dy, lines[i].px - result[0], lines[i].py - result[1]);
    }
  }
}

/**
 * Advance agents using reciprocal velocity obstacles (ORCA). Supports 2D `[x,y]` and 3D XZ `[x,y,z]` agents.
 */
export function stepORCAAgents(
  agents,
  dt = 1 / 60,
  { neighborDist = 3, maxSpeed = 4, timeHorizon = 2.0 } = {}
) {
  if (!Array.isArray(agents) || agents.length === 0) return agents || [];
  const safeDt = clamp(dt, 0, MAX_STEP_DT);
  const invTau = 1 / Math.max(0.05, finiteOr(timeHorizon, 2.0));
  const nDist = Math.max(0, finiteOr(neighborDist, 3));
  const nDist2 = nDist * nDist;
  const globalMaxSpeed = Math.max(0, finiteOr(maxSpeed, 4));
  const n = agents.length;

  const newVelX = new Float64Array(n);
  const newVelY = new Float64Array(n);

  const get2D = (arr) => (arr.length >= 3 ? [finiteOr(arr[0], 0), finiteOr(arr[2], 0)] : [finiteOr(arr[0], 0), finiteOr(arr[1], 0)]);

  for (let i = 0; i < n; i++) {
    const a = agents[i];
    const [ax, ay] = get2D(a.pos);
    const [avx, avy] = get2D(a.vel || [0, 0, 0]);
    const [apx, apy] = get2D(a.prefVel || a.vel || [0, 0, 0]);
    const ra = Math.max(0.01, finiteOr(a.radius, 0.35));
    const aMax = Math.max(0, finiteOr(a.maxSpeed, globalMaxSpeed));
    const lines = [];

    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const b = agents[j];
      const [bx, by] = get2D(b.pos);
      const rpx = bx - ax;
      const rpy = by - ay;
      const distSq = rpx * rpx + rpy * rpy;
      if (distSq > nDist2) continue;

      const [bvx, bvy] = get2D(b.vel || [0, 0, 0]);
      const rvx = avx - bvx;
      const rvy = avy - bvy;
      const combR = ra + Math.max(0.01, finiteOr(b.radius, 0.35));
      const combRSq = combR * combR;

      let ldx = 0, ldy = 0, ux = 0, uy = 0;
      if (distSq > combRSq) {
        const wx = rvx - invTau * rpx;
        const wy = rvy - invTau * rpy;
        const wLenSq = wx * wx + wy * wy;
        const dotP = wx * rpx + wy * rpy;
        if (dotP < 0 && dotP * dotP > combRSq * wLenSq) {
          const wLen = Math.sqrt(Math.max(EPS * EPS, wLenSq));
          const uwx = wx / wLen;
          const uwy = wy / wLen;
          ldx = uwy;
          ldy = -uwx;
          const mag = combR * invTau - wLen;
          ux = uwx * mag;
          uy = uwy * mag;
        } else {
          const leg = Math.sqrt(Math.max(0, distSq - combRSq));
          if (det2(rpx, rpy, wx, wy) > 0) {
            ldx = (rpx * leg - rpy * combR) / distSq;
            ldy = (rpx * combR + rpy * leg) / distSq;
          } else {
            ldx = -(rpx * leg + rpy * combR) / distSq;
            ldy = -(-rpx * combR + rpy * leg) / distSq;
          }
          const dotV = rvx * ldx + rvy * ldy;
          ux = dotV * ldx - rvx;
          uy = dotV * ldy - rvy;
        }
      } else {
        const invDt = 1 / Math.max(safeDt, 1e-3);
        const wx = rvx - invDt * rpx;
        const wy = rvy - invDt * rpy;
        const wLen = Math.hypot(wx, wy);
        let uwx, uwy;
        if (wLen > EPS) {
          uwx = wx / wLen;
          uwy = wy / wLen;
        } else {
          // Deterministic separation when exactly coincident
          const ang = (i < j ? 0 : Math.PI) + ((i + j) * 0.7853981633974483);
          uwx = Math.cos(ang);
          uwy = Math.sin(ang);
        }
        ldx = uwy;
        ldy = -uwx;
        const mag = combR * invDt - wLen;
        ux = uwx * mag;
        uy = uwy * mag;
      }

      lines.push({
        px: avx + 0.5 * ux,
        py: avy + 0.5 * uy,
        dx: ldx,
        dy: ldy,
      });
    }

    const res = [0, 0];
    const fail = linearProgram2(lines, aMax, apx, apy, false, res);
    if (fail < lines.length) {
      linearProgram3(lines, fail, aMax, res);
    }
    newVelX[i] = Number.isFinite(res[0]) ? res[0] : 0;
    newVelY[i] = Number.isFinite(res[1]) ? res[1] : 0;
  }

  for (let i = 0; i < n; i++) {
    const a = agents[i];
    const nvx = newVelX[i];
    const nvy = newVelY[i];
    if (a.pos.length >= 3) {
      if (!a.vel) a.vel = [0, 0, 0];
      a.vel[0] = nvx;
      a.vel[2] = nvy;
      a.pos[0] = finiteOr(a.pos[0], 0) + nvx * safeDt;
      a.pos[1] = finiteOr(a.pos[1], 0) + finiteOr(a.vel[1], 0) * safeDt;
      a.pos[2] = finiteOr(a.pos[2], 0) + nvy * safeDt;
    } else {
      if (!a.vel) a.vel = [0, 0];
      a.vel[0] = nvx;
      a.vel[1] = nvy;
      a.pos[0] = finiteOr(a.pos[0], 0) + nvx * safeDt;
      a.pos[1] = finiteOr(a.pos[1], 0) + nvy * safeDt;
    }
  }
  return agents;
}

// ---------------------------------------------------------------------------
// 5. Kinematic Character Controller (Capsule + Step-Up + Slope Limit + Slide)
// ---------------------------------------------------------------------------

/**
 * Create a kinematic capsule character controller.
 */
export function createCharacterController({
  pos = [0, 0, 0],
  radius = 0.35,
  height = 1.8,
  stepHeight = 0.35,
  maxSlopeDeg = 46,
} = {}) {
  const r = Math.max(0.05, finiteOr(radius, 0.35));
  const h = Math.max(r * 2, finiteOr(height, 1.8));
  const slopeDeg = clamp(maxSlopeDeg, 0, 89);
  return {
    pos: vec3Copy(pos, [0, 0, 0]),
    vel: [0, 0, 0],
    radius: r,
    height: h,
    stepHeight: Math.max(0, finiteOr(stepHeight, 0.35)),
    maxSlopeDeg: slopeDeg,
    minGroundNormalY: Math.cos((slopeDeg * Math.PI) / 180),
    grounded: false,
  };
}

function getBoxBounds(col) {
  if (col.min && col.max) {
    return [col.min, col.max];
  }
  const c = col.center || col.pos || [0, 0, 0];
  const he = col.halfExtents || [0.5, 0.5, 0.5];
  return [
    [c[0] - he[0], c[1] - he[1], c[2] - he[2]],
    [c[0] + he[0], c[1] + he[1], c[2] + he[2]],
  ];
}

function resolveCapsuleCollider(pos, radius, height, col) {
  const p0y = pos[1] + radius;
  const p1y = pos[1] + height - radius;

  if (col.type === 'plane' || (!col.type && col.normal)) {
    const n = col.normal ? vec3Normalize(col.normal, [0, 1, 0]) : [0, 1, 0];
    const d = col.d !== undefined ? finiteOr(col.d, 0) : finiteOr(col.y, 0);
    // Check optional horizontal bounds
    if (col.bounds) {
      const [bmin, bmax] = getBoxBounds(col.bounds);
      if (pos[0] < bmin[0] - radius || pos[0] > bmax[0] + radius || pos[2] < bmin[2] - radius || pos[2] > bmax[2] + radius) {
        return null;
      }
    }
    const sd0 = pos[0] * n[0] + p0y * n[1] + pos[2] * n[2] - d;
    const sd1 = pos[0] * n[0] + p1y * n[1] + pos[2] * n[2] - d;
    const minSd = Math.min(sd0, sd1);
    if (minSd < radius) {
      return { normal: n, depth: radius - minSd, topY: null };
    }
    return null;
  }

  if (col.type === 'sphere') {
    const c = col.center || col.pos || [0, 0, 0];
    const sy = clamp(c[1], p0y, p1y);
    const dx = pos[0] - c[0];
    const dy = sy - c[1];
    const dz = pos[2] - c[2];
    const dist = Math.hypot(dx, dy, dz);
    const sumR = radius + Math.max(0, finiteOr(col.radius, 0.5));
    if (dist < sumR) {
      const n = dist > EPS ? [dx / dist, dy / dist, dz / dist] : [0, 1, 0];
      return { normal: n, depth: sumR - dist, topY: c[1] + (col.radius ?? 0.5) };
    }
    return null;
  }

  // Default: AABB / box collider
  const [bmin, bmax] = getBoxBounds(col);
  const cx = clamp(pos[0], bmin[0], bmax[0]);
  const cz = clamp(pos[2], bmin[2], bmax[2]);
  const closestSegY = clamp(0.5 * (bmin[1] + bmax[1]), p0y, p1y);
  const cy = clamp(closestSegY, bmin[1], bmax[1]);
  const testSegY = clamp(cy, p0y, p1y);

  const dx = pos[0] - cx;
  const dy = testSegY - cy;
  const dz = pos[2] - cz;
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 >= radius * radius) return null;

  if (d2 > EPS * EPS) {
    const d = Math.sqrt(d2);
    return { normal: [dx / d, dy / d, dz / d], depth: radius - d, topY: bmax[1] };
  }
  // Inside box: push out along shallowest axis
  const penX = Math.min(pos[0] - bmin[0], bmax[0] - pos[0]);
  const penY = Math.min(pos[1] + height - bmin[1], bmax[1] - pos[1]);
  const penZ = Math.min(pos[2] - bmin[2], bmax[2] - pos[2]);
  if (penY <= penX && penY <= penZ) {
    const up = bmax[1] - pos[1] <= pos[1] + height - bmin[1];
    return { normal: [0, up ? 1 : -1, 0], depth: penY + radius * 0.01, topY: bmax[1] };
  }
  if (penX <= penZ) {
    return { normal: [pos[0] - bmin[0] < bmax[0] - pos[0] ? -1 : 1, 0, 0], depth: penX + radius, topY: bmax[1] };
  }
  return { normal: [0, 0, pos[2] - bmin[2] < bmax[2] - pos[2] ? -1 : 1], depth: penZ + radius, topY: bmax[1] };
}

/**
 * Move a character controller by `wishDelta` against colliders with step-up, slope limit, and slide.
 */
export function moveCharacter(cc, wishDelta, colliders = [], dt = 1 / 60) {
  const safeDt = Math.max(0, finiteOr(dt, 1 / 60));
  const delta = vec3Copy(wishDelta, [0, 0, 0]);
  const startY = cc.pos[1];
  cc.pos[0] += delta[0];
  cc.pos[1] += delta[1];
  cc.pos[2] += delta[2];

  let grounded = false;
  let hitSlope = false;
  let steppedUp = false;
  let slideCount = 0;

  for (let pass = 0; pass < 4; pass++) {
    let anyHit = false;
    for (let i = 0; i < colliders.length; i++) {
      const col = colliders[i];
      if (!col) continue;
      const hit = resolveCapsuleCollider(cc.pos, cc.radius, cc.height, col);
      if (!hit || hit.depth <= 0) continue;

      const n = hit.normal;
      // Attempt step-up on vertical obstacle whose top is within stepHeight
      if (
        hit.topY !== null &&
        Math.abs(n[1]) < cc.minGroundNormalY &&
        hit.topY > startY + 1e-4 &&
        hit.topY - startY <= cc.stepHeight + 1e-4
      ) {
        const testPos = [cc.pos[0], hit.topY, cc.pos[2]];
        let blocked = false;
        for (let j = 0; j < colliders.length; j++) {
          if (j === i || !colliders[j]) continue;
          const h2 = resolveCapsuleCollider(testPos, cc.radius, cc.height, colliders[j]);
          if (h2 && h2.depth > 1e-3 && Math.abs(h2.normal[1]) < cc.minGroundNormalY) {
            blocked = true;
            break;
          }
        }
        if (!blocked) {
          cc.pos[1] = hit.topY;
          grounded = true;
          steppedUp = true;
          anyHit = true;
          continue;
        }
      }

      anyHit = true;
      slideCount += 1;
      cc.pos[0] += n[0] * hit.depth;
      cc.pos[1] += n[1] * hit.depth;
      cc.pos[2] += n[2] * hit.depth;

      if (n[1] >= cc.minGroundNormalY) {
        grounded = true;
      } else if (n[1] > 0.05) {
        hitSlope = true;
        // Prevent upward creep along steep slopes
        if (cc.pos[1] > startY + Math.max(0, delta[1])) {
          cc.pos[1] = startY + Math.max(0, delta[1]);
        }
      }
    }
    if (!anyHit) break;
  }

  cc.grounded = grounded;
  if (safeDt > 0) {
    // Only record non-NaN velocity estimate if desired by caller
    for (let k = 0; k < 3; k++) {
      if (!Number.isFinite(cc.pos[k])) cc.pos[k] = 0;
    }
  }
  return {
    pos: [cc.pos[0], cc.pos[1], cc.pos[2]],
    grounded,
    hitSlope,
    steppedUp,
    slideCount,
  };
}

// ---------------------------------------------------------------------------
// 6. Buoyancy, Rope Chain XPBD, Ballistic Arc, Vehicle, Explosion, Triggers, Damage, Soft Body
// ---------------------------------------------------------------------------

/**
 * Create a buoyancy fluid volume descriptor.
 */
export function createBuoyancyVolume({
  surfaceY = 0,
  density = 1000,
  drag = 1.5,
  bounds = null,
} = {}) {
  const vol = {
    surfaceY: finiteOr(surfaceY, 0),
    density: Math.max(0, finiteOr(density, 1000)),
    drag: Math.max(0, finiteOr(drag, 1.5)),
    bounds: bounds
      ? { min: vec3Copy(bounds.min, [-Infinity, -Infinity, -Infinity]), max: vec3Copy(bounds.max, [Infinity, Infinity, Infinity]) }
      : null,
  };
  vol.apply = (body, dt = 1 / 60) => applyBuoyancy(body, vol, dt);
  return vol;
}

/**
 * Apply Archimedes buoyancy force + fluid drag from `volume` to `body`.
 */
export function applyBuoyancy(body, volume, dt = 1 / 60) {
  if (!body || !volume || body.isStatic || body.invMass <= 0) {
    return { submerged: 0, buoyantForce: 0, dragForce: [0, 0, 0] };
  }
  if (volume.bounds) {
    const { min, max } = volume.bounds;
    if (
      body.pos[0] < min[0] || body.pos[0] > max[0] ||
      body.pos[1] < min[1] || body.pos[1] > max[1] ||
      body.pos[2] < min[2] || body.pos[2] > max[2]
    ) {
      return { submerged: 0, buoyantForce: 0, dragForce: [0, 0, 0] };
    }
  }
  const halfH = body.shape === 'box' ? body.halfExtents[1] : body.radius;
  const fullH = Math.max(1e-4, halfH * 2);
  const bottom = body.pos[1] - halfH;
  const submerged = clamp((volume.surfaceY - bottom) / fullH, 0, 1);
  if (submerged <= 0) {
    return { submerged: 0, buoyantForce: 0, dragForce: [0, 0, 0] };
  }

  const bodyVol =
    body.shape === 'box'
      ? 8 * body.halfExtents[0] * body.halfExtents[1] * body.halfExtents[2]
      : (4 / 3) * Math.PI * body.radius * body.radius * body.radius;
  const buoyantForce = volume.density * bodyVol * submerged * 9.81;
  const dragScale = volume.drag * submerged;
  const dragForce = [
    -dragScale * body.vel[0],
    -dragScale * body.vel[1],
    -dragScale * body.vel[2],
  ];

  const safeDt = clamp(dt, 0, MAX_STEP_DT);
  if (safeDt > 0) {
    body.vel[1] += buoyantForce * body.invMass * safeDt;
    const damp = Math.exp(-dragScale * body.invMass * safeDt);
    body.vel[0] *= damp;
    body.vel[1] *= damp;
    body.vel[2] *= damp;
  }

  return { submerged, buoyantForce, dragForce };
}

/**
 * Create an XPBD rope/chain state from an array of 3D points.
 */
export function createRopeChainXPBD(
  points,
  { segmentLength = null, fixedFirst = true, fixedLast = false, compliance = 0 } = {}
) {
  const pts = Array.isArray(points) && points.length >= 2 ? points : [[0, 2, 0], [0, 1, 0]];
  const count = pts.length;
  const pos = new Float64Array(count * 3);
  const prevPos = new Float64Array(count * 3);
  const vel = new Float64Array(count * 3);
  const invMass = new Float64Array(count);
  const restLengths = new Float64Array(count - 1);

  for (let i = 0; i < count; i++) {
    const p = vec3Copy(pts[i], [0, 0, 0]);
    pos[i * 3] = p[0];
    pos[i * 3 + 1] = p[1];
    pos[i * 3 + 2] = p[2];
    prevPos[i * 3] = p[0];
    prevPos[i * 3 + 1] = p[1];
    prevPos[i * 3 + 2] = p[2];
    const pinned = (fixedFirst && i === 0) || (fixedLast && i === count - 1);
    invMass[i] = pinned ? 0 : 1;
  }

  for (let i = 0; i < count - 1; i++) {
    const dx = pos[(i + 1) * 3] - pos[i * 3];
    const dy = pos[(i + 1) * 3 + 1] - pos[i * 3 + 1];
    const dz = pos[(i + 1) * 3 + 2] - pos[i * 3 + 2];
    const autoLen = Math.hypot(dx, dy, dz);
    restLengths[i] =
      segmentLength !== null && segmentLength !== undefined
        ? Math.max(0, finiteOr(segmentLength, autoLen))
        : autoLen;
  }

  return {
    count,
    pos,
    prevPos,
    vel,
    invMass,
    restLengths,
    segmentLength: segmentLength !== null ? finiteOr(segmentLength, restLengths[0]) : restLengths[0],
    compliance: Math.max(0, finiteOr(compliance, 0)),
  };
}

/**
 * Step an XPBD rope chain forward with distance constraints.
 */
export function stepRopeChain(
  rope,
  dt = 1 / 60,
  { gravity = [0, -9.81, 0], iterations = 8, damping = 0.99 } = {}
) {
  const safeDt = clamp(dt, 0, MAX_STEP_DT);
  if (safeDt <= 0) return rope;
  const g = vec3Copy(gravity, [0, -9.81, 0]);
  const damp = clamp(damping, 0, 1);
  const iters = Math.max(1, Math.min(MAX_ITERS, iterations | 0));
  const { count, pos, prevPos, vel, invMass, restLengths } = rope;
  const alpha = (rope.compliance || 0) / Math.max(1e-12, safeDt * safeDt);

  for (let i = 0; i < count; i++) {
    const o = i * 3;
    prevPos[o] = pos[o];
    prevPos[o + 1] = pos[o + 1];
    prevPos[o + 2] = pos[o + 2];
    if (invMass[i] <= 0) continue;
    vel[o] = (vel[o] + g[0] * safeDt) * damp;
    vel[o + 1] = (vel[o + 1] + g[1] * safeDt) * damp;
    vel[o + 2] = (vel[o + 2] + g[2] * safeDt) * damp;
    pos[o] += vel[o] * safeDt;
    pos[o + 1] += vel[o + 1] * safeDt;
    pos[o + 2] += vel[o + 2] * safeDt;
  }

  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < count - 1; i++) {
      const a = i * 3;
      const b = a + 3;
      const wA = invMass[i];
      const wB = invMass[i + 1];
      const wSum = wA + wB + alpha;
      if (wSum <= EPS) continue;
      const dx = pos[b] - pos[a];
      const dy = pos[b + 1] - pos[a + 1];
      const dz = pos[b + 2] - pos[a + 2];
      const dist = Math.hypot(dx, dy, dz);
      if (dist <= EPS) continue;
      const diff = (dist - restLengths[i]) / (dist * wSum);
      pos[a] += dx * diff * wA;
      pos[a + 1] += dy * diff * wA;
      pos[a + 2] += dz * diff * wA;
      pos[b] -= dx * diff * wB;
      pos[b + 1] -= dy * diff * wB;
      pos[b + 2] -= dz * diff * wB;
    }
  }

  const invDt = 1 / safeDt;
  for (let i = 0; i < count; i++) {
    const o = i * 3;
    if (invMass[i] <= 0) {
      vel[o] = 0; vel[o + 1] = 0; vel[o + 2] = 0;
      continue;
    }
    vel[o] = Number.isFinite(pos[o]) ? (pos[o] - prevPos[o]) * invDt : 0;
    vel[o + 1] = Number.isFinite(pos[o + 1]) ? (pos[o + 1] - prevPos[o + 1]) * invDt : 0;
    vel[o + 2] = Number.isFinite(pos[o + 2]) ? (pos[o + 2] - prevPos[o + 2]) * invDt : 0;
  }
  return rope;
}

/**
 * Compute closed-form ballistic launch velocity, flight time, and apex Y.
 */
export function computeBallisticArc(
  origin,
  target,
  speed,
  { gravity = 9.81, highArc = false } = {}
) {
  const o = vec3Copy(origin, [0, 0, 0]);
  const t = vec3Copy(target, [0, 0, 0]);
  const g = Math.abs(finiteOr(gravity, 9.81));
  const v = finiteOr(speed, 0);
  if (v <= 0 || g <= EPS) {
    return { solvable: false, velocity: [0, 0, 0], flightTime: 0, apexY: o[1] };
  }

  const dx = t[0] - o[0];
  const dy = t[1] - o[1];
  const dz = t[2] - o[2];
  const horiz = Math.hypot(dx, dz);
  const v2 = v * v;

  if (horiz <= EPS) {
    const disc = v2 - 2 * g * dy;
    if (disc < 0) return { solvable: false, velocity: [0, 0, 0], flightTime: 0, apexY: o[1] };
    const vy = dy >= 0 || highArc ? v : -v;
    const flightTime = (vy + (highArc || dy < 0 ? Math.sqrt(disc) : -Math.sqrt(disc))) / g;
    const apexY = vy > 0 ? o[1] + (vy * vy) / (2 * g) : Math.max(o[1], t[1]);
    return { solvable: true, velocity: [0, vy, 0], flightTime: Math.max(0, flightTime), apexY };
  }

  const disc = v2 * v2 - g * (g * horiz * horiz + 2 * dy * v2);
  if (disc < 0) {
    return { solvable: false, velocity: [0, 0, 0], flightTime: 0, apexY: o[1] };
  }
  const sqrtD = Math.sqrt(disc);
  const tanTheta = (v2 + (highArc ? sqrtD : -sqrtD)) / (g * horiz);
  const cosTheta = 1 / Math.sqrt(1 + tanTheta * tanTheta);
  const sinTheta = tanTheta * cosTheta;
  const vh = v * cosTheta;
  const vy = v * sinTheta;
  const invH = 1 / horiz;
  const flightTime = horiz / Math.max(EPS, vh);
  const apexY = vy > 0 ? o[1] + (vy * vy) / (2 * g) : Math.max(o[1], t[1]);

  return {
    solvable: true,
    velocity: [dx * invH * vh, vy, dz * invH * vh],
    flightTime,
    apexY,
  };
}

/**
 * Create a raycast spring-suspension vehicle.
 */
export function createSpringSuspensionVehicle({
  pos = [0, 1, 0],
  mass = 1200,
  wheelOffsets = [
    [-0.9, 0, 1.35],
    [0.9, 0, 1.35],
    [-0.9, 0, -1.35],
    [0.9, 0, -1.35],
  ],
  restLen = 0.45,
  stiffness = 24000,
  damping = 3200,
} = {}) {
  const offsets = wheelOffsets.map((o) => vec3Copy(o, [0, 0, 0]));
  return {
    pos: vec3Copy(pos, [0, 1, 0]),
    vel: [0, 0, 0],
    yaw: 0,
    pitch: 0,
    roll: 0,
    pitchVel: 0,
    rollVel: 0,
    mass: Math.max(1, finiteOr(mass, 1200)),
    restLen: Math.max(0.05, finiteOr(restLen, 0.45)),
    wheelRadius: 0.32,
    stiffness: Math.max(0, finiteOr(stiffness, 24000)),
    damping: Math.max(0, finiteOr(damping, 3200)),
    wheelOffsets: offsets,
    wheels: offsets.map((offset) => ({
      offset: [...offset],
      compression: 0,
      grounded: false,
      springForce: 0,
      contactY: 0,
    })),
  };
}

/**
 * Step a raycast spring-suspension vehicle. `groundY` can be a number or `(x, z) => y`.
 */
export function stepVehicleRaycast(
  veh,
  dt = 1 / 60,
  { groundY = 0, throttle = 0, steer = 0 } = {}
) {
  const safeDt = clamp(dt, 0, MAX_STEP_DT);
  if (safeDt <= 0) {
    return {
      pos: [...veh.pos],
      vel: [...veh.vel],
      groundedWheels: veh.wheels.filter((w) => w.grounded).length,
      yaw: veh.yaw,
      pitch: veh.pitch,
      roll: veh.roll,
    };
  }
  const thr = clamp(throttle, -1, 1);
  const str = clamp(steer, -1, 1);
  const invM = 1 / veh.mass;
  const sinY = Math.sin(veh.yaw);
  const cosY = Math.cos(veh.yaw);
  const sampleGround = typeof groundY === 'function' ? groundY : () => finiteOr(groundY, 0);

  let fy = -9.81 * veh.mass;
  let pitchTorque = 0;
  let rollTorque = 0;
  let groundedWheels = 0;

  for (let i = 0; i < veh.wheelOffsets.length; i++) {
    const off = veh.wheelOffsets[i];
    const lx = off[0], ly = off[1], lz = off[2];
    const wx = veh.pos[0] + cosY * lx + sinY * lz;
    const wz = veh.pos[2] - sinY * lx + cosY * lz;
    const wy = veh.pos[1] + ly - veh.pitch * lz + veh.roll * lx;
    const gy = finiteOr(sampleGround(wx, wz), 0);
    const maxReach = veh.restLen + veh.wheelRadius;
    const dist = wy - gy;
    const wState = veh.wheels[i];
    wState.contactY = gy;

    if (dist < maxReach) {
      const comp = clamp(maxReach - dist, 0, maxReach);
      const localVy = veh.vel[1] - veh.pitchVel * lz + veh.rollVel * lx;
      const springF = Math.max(0, veh.stiffness * comp - veh.damping * localVy);
      fy += springF;
      pitchTorque -= springF * lz;
      rollTorque += springF * lx;
      groundedWheels += 1;
      wState.grounded = true;
      wState.compression = comp / maxReach;
      wState.springForce = springF;
    } else {
      wState.grounded = false;
      wState.compression = 0;
      wState.springForce = 0;
    }
  }

  let fx = 0, fz = 0;
  if (groundedWheels > 0) {
    const traction = groundedWheels / Math.max(1, veh.wheelOffsets.length);
    const driveF = thr * veh.mass * 9.5 * traction;
    fx += sinY * driveF;
    fz += cosY * driveF;
    const fwdSpd = veh.vel[0] * sinY + veh.vel[2] * cosY;
    veh.yaw += str * clamp(fwdSpd * 0.25, -2.5, 2.5) * safeDt;
    // Lateral grip damping
    const latX = cosY, latZ = -sinY;
    const latSpd = veh.vel[0] * latX + veh.vel[2] * latZ;
    fx -= latX * latSpd * veh.mass * 4.5 * traction;
    fz -= latZ * latSpd * veh.mass * 4.5 * traction;
  }

  const drag = Math.exp(-0.35 * safeDt);
  veh.vel[0] = (veh.vel[0] + fx * invM * safeDt) * drag;
  veh.vel[1] = veh.vel[1] + fy * invM * safeDt;
  veh.vel[2] = (veh.vel[2] + fz * invM * safeDt) * drag;

  veh.pos[0] += veh.vel[0] * safeDt;
  veh.pos[1] += veh.vel[1] * safeDt;
  veh.pos[2] += veh.vel[2] * safeDt;

  const inertiaP = veh.mass * 2.2;
  const inertiaR = veh.mass * 1.1;
  veh.pitchVel = (veh.pitchVel + (pitchTorque / inertiaP) * safeDt) * Math.exp(-4.0 * safeDt);
  veh.rollVel = (veh.rollVel + (rollTorque / inertiaR) * safeDt) * Math.exp(-4.0 * safeDt);
  veh.pitch = clamp(veh.pitch + veh.pitchVel * safeDt, -0.5, 0.5);
  veh.roll = clamp(veh.roll + veh.rollVel * safeDt, -0.5, 0.5);

  const floorCenter = finiteOr(sampleGround(veh.pos[0], veh.pos[2]), 0) + 0.1;
  if (veh.pos[1] < floorCenter) {
    veh.pos[1] = floorCenter;
    if (veh.vel[1] < 0) veh.vel[1] = 0;
  }

  return {
    pos: [...veh.pos],
    vel: [...veh.vel],
    groundedWheels,
    yaw: veh.yaw,
    pitch: veh.pitch,
    roll: veh.roll,
  };
}

/**
 * Apply radial explosion impulse with configurable falloff exponent to dynamic bodies.
 */
export function applyExplosionImpulse(bodies, center, force, radius, { falloff = 1.0 } = {}) {
  if (!Array.isArray(bodies) || !Number.isFinite(force) || !Number.isFinite(radius) || radius <= 0) {
    return { affected: 0 };
  }
  const c = vec3Copy(center, [0, 0, 0]);
  const exp = Math.max(0, finiteOr(falloff, 1.0));
  let affected = 0;

  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (!b || b.isStatic || !b.pos || !b.vel) continue;
    const invM = finiteOr(b.invMass, b.mass > 0 ? 1 / b.mass : 0);
    if (invM <= 0) continue;
    const dx = b.pos[0] - c[0];
    const dy = b.pos[1] - c[1];
    const dz = b.pos[2] - c[2];
    const d = Math.hypot(dx, dy, dz);
    if (d >= radius) continue;

    const dir = d > EPS ? [dx / d, dy / d, dz / d] : [0, 1, 0];
    const t = clamp(1 - d / radius, 0, 1);
    const dv = force * Math.pow(t, exp) * invM;
    b.vel[0] += dir[0] * dv;
    b.vel[1] += dir[1] * dv;
    b.vel[2] += dir[2] * dv;
    affected += 1;
  }

  return { affected };
}

/**
 * Create a sphere or box trigger volume descriptor.
 */
export function createTriggerVolume({
  id = 'trigger_0',
  type = 'sphere',
  center = [0, 0, 0],
  radius = 1,
  halfExtents = [1, 1, 1],
} = {}) {
  return {
    id,
    type: type === 'box' || type === 'aabb' ? 'box' : 'sphere',
    center: vec3Copy(center, [0, 0, 0]),
    radius: Math.max(0, finiteOr(radius, 1)),
    halfExtents: vec3Copy(halfExtents, [1, 1, 1]).map((v) => Math.max(0, Math.abs(v))),
  };
}

function pointInTrigger(pt, tr) {
  const dx = pt[0] - tr.center[0];
  const dy = pt[1] - tr.center[1];
  const dz = pt[2] - tr.center[2];
  if (tr.type === 'box') {
    return (
      Math.abs(dx) <= tr.halfExtents[0] &&
      Math.abs(dy) <= tr.halfExtents[1] &&
      Math.abs(dz) <= tr.halfExtents[2]
    );
  }
  return dx * dx + dy * dy + dz * dz <= tr.radius * tr.radius;
}

/**
 * Evaluate trigger volumes against entities and classify entered/stayed/exited transitions.
 */
export function evaluateTriggers(triggers = [], entities = [], prevInsideMap = new Map()) {
  const insideMap = new Map();
  const entered = [];
  const stayed = [];
  const exited = [];

  for (let i = 0; i < triggers.length; i++) {
    const tr = triggers[i];
    if (!tr) continue;
    const prevSet =
      prevInsideMap instanceof Map
        ? prevInsideMap.get(tr.id) || new Set()
        : new Set(prevInsideMap?.[tr.id] || []);
    const curSet = new Set();

    for (let j = 0; j < entities.length; j++) {
      const ent = entities[j];
      if (!ent) continue;
      const p = vec3Copy(ent.pos || ent.center, [0, 0, 0]);
      if (pointInTrigger(p, tr)) {
        curSet.add(ent.id);
        if (prevSet.has(ent.id)) stayed.push({ triggerId: tr.id, entityId: ent.id });
        else entered.push({ triggerId: tr.id, entityId: ent.id });
      }
    }
    for (const oldId of prevSet) {
      if (!curSet.has(oldId)) exited.push({ triggerId: tr.id, entityId: oldId });
    }
    insideMap.set(tr.id, curSet);
  }

  return { entered, stayed, exited, insideMap };
}

/**
 * Compute reduced-mass impact impulse, damage, and critical flag.
 */
export function computeImpactDamage(
  relSpeed,
  massA = 1,
  massB = 1,
  { threshold = 2.5, scale = 1.0, criticalThreshold = 15.0 } = {}
) {
  const spd = Math.max(0, finiteOr(relSpeed, 0));
  const infA = massA === Infinity || massA <= 0;
  const infB = massB === Infinity || massB <= 0;
  let mEff = 0;
  if (infA && infB) mEff = 0;
  else if (infA) mEff = Math.max(0, finiteOr(massB, 1));
  else if (infB) mEff = Math.max(0, finiteOr(massA, 1));
  else mEff = (massA * massB) / (massA + massB);

  const impulse = mEff * spd;
  const excess = Math.max(0, spd - finiteOr(threshold, 2.5));
  const damage = excess > 0 ? excess * Math.sqrt(Math.max(0, mEff)) * Math.max(0, finiteOr(scale, 1.0)) : 0;
  const critical = damage > 0 && spd >= finiteOr(criticalThreshold, 15.0);
  return { damage, impulse, critical };
}

function initTetraState(state) {
  const pos = state.pos;
  const vertCount = (pos.length / 3) | 0;
  if (!state.prevPos || state.prevPos.length !== pos.length) {
    state.prevPos = new Float64Array(pos.length);
  }
  if (!state.vel || state.vel.length !== pos.length) {
    state.vel = new Float64Array(pos.length);
  }
  if (!state.invMass || state.invMass.length !== vertCount) {
    state.invMass = new Float64Array(vertCount);
    state.invMass.fill(1);
  }
  const tets = state.tets || [];
  const tetCount = (tets.length / 4) | 0;
  if (!state.restVolumes || state.restVolumes.length !== tetCount) {
    const rv = new Float64Array(tetCount);
    for (let t = 0; t < tetCount; t++) {
      const i0 = tets[t * 4] * 3;
      const i1 = tets[t * 4 + 1] * 3;
      const i2 = tets[t * 4 + 2] * 3;
      const i3 = tets[t * 4 + 3] * 3;
      const e1 = [pos[i1] - pos[i0], pos[i1 + 1] - pos[i0 + 1], pos[i1 + 2] - pos[i0 + 2]];
      const e2 = [pos[i2] - pos[i0], pos[i2 + 1] - pos[i0 + 1], pos[i2 + 2] - pos[i0 + 2]];
      const e3 = [pos[i3] - pos[i0], pos[i3 + 1] - pos[i0 + 1], pos[i3 + 2] - pos[i0 + 2]];
      rv[t] = vec3Dot(e1, vec3Cross(e2, e3)) / 6;
    }
    state.restVolumes = rv;
  }
  if (!state.edges || !state.edgeRestLengths) {
    const edgeSet = new Set();
    const edges = [];
    const lens = [];
    const pairs = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
    for (let t = 0; t < tetCount; t++) {
      for (let p = 0; p < 6; p++) {
        let a = tets[t * 4 + pairs[p][0]];
        let b = tets[t * 4 + pairs[p][1]];
        if (a > b) { const tmp = a; a = b; b = tmp; }
        const key = `${a}:${b}`;
        if (edgeSet.has(key)) continue;
        edgeSet.add(key);
        edges.push(a, b);
        const ia = a * 3, ib = b * 3;
        lens.push(Math.hypot(pos[ib] - pos[ia], pos[ib + 1] - pos[ia + 1], pos[ib + 2] - pos[ia + 2]));
      }
    }
    state.edges = new Int32Array(edges);
    state.edgeRestLengths = new Float64Array(lens);
  }
}

/**
 * Step a volume-preserving tetrahedral XPBD soft body with edge cohesion and floor clamping.
 */
export function stepSoftBodyTetraXPBD(
  state,
  dt = 1 / 60,
  { iterations = 4, stiffness = 0.85, floorY = 0, gravity = -9.81 } = {}
) {
  if (!state || !state.pos || !state.tets) {
    throw new TypeError('stepSoftBodyTetraXPBD: expected { pos, tets } state');
  }
  initTetraState(state);
  const safeDt = clamp(dt, 0, MAX_STEP_DT);
  if (safeDt <= 0) return state;

  const { pos, prevPos, vel, invMass, tets, restVolumes, edges, edgeRestLengths } = state;
  const vertCount = (pos.length / 3) | 0;
  const tetCount = (tets.length / 4) | 0;
  const edgeCount = (edges.length / 2) | 0;
  const iters = Math.max(1, Math.min(MAX_ITERS, iterations | 0));
  const stiff = clamp(stiffness, 0, 1);
  const g = finiteOr(gravity, -9.81);
  const fy = floorY === null ? -Infinity : finiteOr(floorY, 0);

  for (let i = 0; i < vertCount; i++) {
    const o = i * 3;
    prevPos[o] = pos[o];
    prevPos[o + 1] = pos[o + 1];
    prevPos[o + 2] = pos[o + 2];
    if (invMass[i] <= 0) continue;
    vel[o + 1] += g * safeDt;
    pos[o] += vel[o] * safeDt;
    pos[o + 1] += vel[o + 1] * safeDt;
    pos[o + 2] += vel[o + 2] * safeDt;
  }

  for (let it = 0; it < iters; it++) {
    // Edge distance constraints
    for (let e = 0; e < edgeCount; e++) {
      const aIdx = edges[e * 2];
      const bIdx = edges[e * 2 + 1];
      const wA = invMass[aIdx];
      const wB = invMass[bIdx];
      const wSum = wA + wB;
      if (wSum <= EPS) continue;
      const a = aIdx * 3;
      const b = bIdx * 3;
      const dx = pos[b] - pos[a];
      const dy = pos[b + 1] - pos[a + 1];
      const dz = pos[b + 2] - pos[a + 2];
      const len = Math.hypot(dx, dy, dz);
      if (len <= EPS) continue;
      const corr = ((len - edgeRestLengths[e]) / (len * wSum)) * stiff;
      pos[a] += dx * corr * wA;
      pos[a + 1] += dy * corr * wA;
      pos[a + 2] += dz * corr * wA;
      pos[b] -= dx * corr * wB;
      pos[b + 1] -= dy * corr * wB;
      pos[b + 2] -= dz * corr * wB;
    }

    // Volume-preserving tetrahedral constraints
    for (let t = 0; t < tetCount; t++) {
      const aIdx = tets[t * 4];
      const bIdx = tets[t * 4 + 1];
      const cIdx = tets[t * 4 + 2];
      const dIdx = tets[t * 4 + 3];
      const w0 = invMass[aIdx], w1 = invMass[bIdx], w2 = invMass[cIdx], w3 = invMass[dIdx];
      const i0 = aIdx * 3, i1 = bIdx * 3, i2 = cIdx * 3, i3 = dIdx * 3;

      const e1x = pos[i1] - pos[i0], e1y = pos[i1 + 1] - pos[i0 + 1], e1z = pos[i1 + 2] - pos[i0 + 2];
      const e2x = pos[i2] - pos[i0], e2y = pos[i2 + 1] - pos[i0 + 1], e2z = pos[i2 + 2] - pos[i0 + 2];
      const e3x = pos[i3] - pos[i0], e3y = pos[i3 + 1] - pos[i0 + 1], e3z = pos[i3 + 2] - pos[i0 + 2];

      const g1x = e2y * e3z - e2z * e3y, g1y = e2z * e3x - e2x * e3z, g1z = e2x * e3y - e2y * e3x;
      const g2x = e3y * e1z - e3z * e1y, g2y = e3z * e1x - e3x * e1z, g2z = e3x * e1y - e3y * e1x;
      const g3x = e1y * e2z - e1z * e2y, g3y = e1z * e2x - e1x * e2z, g3z = e1x * e2y - e1y * e2x;
      const g0x = -(g1x + g2x + g3x);
      const g0y = -(g1y + g2y + g3y);
      const g0z = -(g1z + g2z + g3z);

      const C = (e1x * g1x + e1y * g1y + e1z * g1z) - 6 * restVolumes[t];
      const denom =
        w0 * (g0x * g0x + g0y * g0y + g0z * g0z) +
        w1 * (g1x * g1x + g1y * g1y + g1z * g1z) +
        w2 * (g2x * g2x + g2y * g2y + g2z * g2z) +
        w3 * (g3x * g3x + g3y * g3y + g3z * g3z);
      if (denom <= 1e-12) continue;

      const s = (-C / denom) * stiff;
      pos[i0] += g0x * w0 * s; pos[i0 + 1] += g0y * w0 * s; pos[i0 + 2] += g0z * w0 * s;
      pos[i1] += g1x * w1 * s; pos[i1 + 1] += g1y * w1 * s; pos[i1 + 2] += g1z * w1 * s;
      pos[i2] += g2x * w2 * s; pos[i2 + 1] += g2y * w2 * s; pos[i2 + 2] += g2z * w2 * s;
      pos[i3] += g3x * w3 * s; pos[i3 + 1] += g3y * w3 * s; pos[i3 + 2] += g3z * w3 * s;
    }

    // Floor clamp
    if (Number.isFinite(fy)) {
      for (let i = 0; i < vertCount; i++) {
        const o = i * 3;
        if (pos[o + 1] < fy) {
          pos[o + 1] = fy;
          prevPos[o] = prevPos[o] + (pos[o] - prevPos[o]) * 0.2;
          prevPos[o + 2] = prevPos[o + 2] + (pos[o + 2] - prevPos[o + 2]) * 0.2;
        }
      }
    }
  }

  const invDt = 1 / safeDt;
  for (let i = 0; i < vertCount; i++) {
    const o = i * 3;
    if (invMass[i] <= 0) {
      vel[o] = 0; vel[o + 1] = 0; vel[o + 2] = 0;
      continue;
    }
    vel[o] = Number.isFinite(pos[o]) ? (pos[o] - prevPos[o]) * invDt : 0;
    vel[o + 1] = Number.isFinite(pos[o + 1]) ? (pos[o + 1] - prevPos[o + 1]) * invDt : 0;
    vel[o + 2] = Number.isFinite(pos[o + 2]) ? (pos[o + 2] - prevPos[o + 2]) * invDt : 0;
  }

  // Record current volume drift for diagnostics
  const volumes = new Float64Array(tetCount);
  let maxDrift = 0;
  for (let t = 0; t < tetCount; t++) {
    const i0 = tets[t * 4] * 3;
    const i1 = tets[t * 4 + 1] * 3;
    const i2 = tets[t * 4 + 2] * 3;
    const i3 = tets[t * 4 + 3] * 3;
    const e1 = [pos[i1] - pos[i0], pos[i1 + 1] - pos[i0 + 1], pos[i1 + 2] - pos[i0 + 2]];
    const e2 = [pos[i2] - pos[i0], pos[i2 + 1] - pos[i0 + 1], pos[i2 + 2] - pos[i0 + 2]];
    const e3 = [pos[i3] - pos[i0], pos[i3 + 1] - pos[i0 + 1], pos[i3 + 2] - pos[i0 + 2]];
    const v = vec3Dot(e1, vec3Cross(e2, e3)) / 6;
    volumes[t] = v;
    const drift = Math.abs(v - restVolumes[t]);
    if (drift > maxDrift) maxDrift = drift;
  }
  state.volumes = volumes;
  state.volumeDrift = maxDrift;
  return state;
}
