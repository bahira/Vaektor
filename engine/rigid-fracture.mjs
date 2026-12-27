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
