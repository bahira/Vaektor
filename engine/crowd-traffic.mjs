// Reusable SE(3) urban crowd panic & vehicle traffic simulation module.
// Zero external dependencies. Computes exact orientations for all N agents in
// ONE batched expBatch call per step (yaw for grounded agents, full SO(3) tumble
// for shockwave-launched airborne vehicles).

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

function findNearestHazard(x, z, hazards) {
  let best = null;
  let bestDist = Infinity;
  for (let i = 0; i < hazards.length; i++) {
    const h = hazards[i];
    const hx = h.origin?.[0] ?? 0;
    const hz = h.origin?.[2] ?? 0;
    const d = Math.hypot(x - hx, z - hz);
    if (d < bestDist) {
      bestDist = d;
      best = { h, d, dx: x - hx, dz: z - hz };
    }
  }
  return best;
}

export function stepCrowdAgents(agents, dt, opts = {}) {
  if (!Array.isArray(agents)) throw new TypeError('Expected agents array');
  if (!Number.isFinite(dt) || dt < 0) throw new RangeError('Expected finite dt >= 0');
  const {
    hazards = [],
    bounds = 32,
    gravity = -9.81,
    floorY = 0,
    batch = null,
  } = opts;
  const n = agents.length;
  if (n === 0) {
    return { agents, poses: [], fleeingCount: 0, launchedCount: 0, maxSpeed: 0 };
  }

  const twists = batch ? batch.twists : new Float64Array(n * 6);
  const expOut = batch ? batch.poses : new Float64Array(n * 7);
  const isAirborneSpin = new Uint8Array(n);

  let fleeingCount = 0;
  let launchedCount = 0;
  let maxSpeed = 0;

  for (let i = 0; i < n; i++) {
    const a = agents[i];
    const p = a.pose;
    const isVeh = a.kind === 'vehicle';
    const near = hazards.length > 0 ? findNearestHazard(p[4], p[6], hazards) : null;

    if (!a.launched && isVeh && near) {
      const launchR = near.h.launchRadius ?? 0;
      const blast = near.h.blastImpulse ?? 0;
      if (launchR > 0 && blast > 0 && near.d < launchR) {
        const falloff = 1 - near.d / Math.max(1e-6, launchR);
        const inv = near.d > 1e-6 ? 1 / near.d : 0;
        const nx = near.d > 1e-6 ? near.dx * inv : 0;
        const nz = near.d > 1e-6 ? near.dz * inv : 1;
        a.launched = true;
        a.vel[0] = nx * blast * (0.65 + 0.55 * falloff);
        a.vel[1] = (4.5 + blast * 0.52) * (0.55 + 0.55 * falloff);
        a.vel[2] = nz * blast * (0.65 + 0.55 * falloff);
        a.angularVel[0] = nz * (2.6 + 2.5 * falloff);
        a.angularVel[1] = ((i % 2 ? 1 : -1) * 1.8) * (0.5 + falloff);
        a.angularVel[2] = -nx * (2.6 + 2.5 * falloff);
      }
    }

    if (a.launched) {
      launchedCount++;
      isAirborneSpin[i] = 1;
      a.vel[1] += gravity * dt;
      const o = i * 6;
      twists[o + 0] = 0;
      twists[o + 1] = 0;
      twists[o + 2] = 0;
      twists[o + 3] = a.angularVel[0] * dt;
      twists[o + 4] = a.angularVel[1] * dt;
      twists[o + 5] = a.angularVel[2] * dt;
      continue;
    }

    const baseSpeed = a.baseSpeed ?? (isVeh ? 7.5 : 1.6);
    if (isVeh) {
      const panicR = near?.h.panicRadius ?? 12;
      const braking = near && near.d < panicR;
      if (braking) fleeingCount++;
      const spd = braking ? baseSpeed * Math.max(0.15, (near.d / Math.max(1e-6, panicR)) * 0.65) : baseSpeed;
      const dir = a.dir >= 0 ? 1 : -1;
      if (a.laneAxis === 'x') {
        a.vel[0] = dir * spd;
        a.vel[1] = 0;
        a.vel[2] = 0;
        a.yaw = dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
        p[4] += a.vel[0] * dt;
        if (p[4] > bounds) p[4] -= bounds * 2;
        if (p[4] < -bounds) p[4] += bounds * 2;
        p[6] = a.laneOffset;
      } else {
        a.vel[0] = 0;
        a.vel[1] = 0;
        a.vel[2] = dir * spd;
        a.yaw = dir > 0 ? 0 : Math.PI;
        p[6] += a.vel[2] * dt;
        if (p[6] > bounds) p[6] -= bounds * 2;
        if (p[6] < -bounds) p[6] += bounds * 2;
        p[4] = a.laneOffset;
      }
      p[5] = floorY + (a.heightOffset ?? 0.36);
    } else {
      const panicR = near?.h.panicRadius ?? 15;
      const panicking = near && near.d < panicR;
      let targetYaw = a.yaw ?? 0;
      let spd = baseSpeed;
      if (panicking) {
        fleeingCount++;
        a.fleeing = true;
        targetYaw = near.d > 1e-6 ? Math.atan2(near.dx, near.dz) : (i * 0.77);
        spd = baseSpeed * 2.4;
      } else {
        a.fleeing = false;
      }
      let dyaw = targetYaw - (a.yaw ?? 0);
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      a.yaw = (a.yaw ?? 0) + dyaw * Math.min(1, dt * (panicking ? 6.0 : 2.5));
      a.vel[0] = Math.sin(a.yaw) * spd;
      a.vel[1] = 0;
      a.vel[2] = Math.cos(a.yaw) * spd;
      p[4] += a.vel[0] * dt;
      p[6] += a.vel[2] * dt;
      if (!panicking) {
        if (p[4] > bounds) p[4] = -bounds;
        if (p[4] < -bounds) p[4] = bounds;
        if (p[6] > bounds) p[6] = -bounds;
        if (p[6] < -bounds) p[6] = bounds;
      }
      p[5] = floorY + (a.heightOffset ?? 0.45);
    }

    const o = i * 6;
    twists[o + 0] = 0;
    twists[o + 1] = 0;
    twists[o + 2] = 0;
    twists[o + 3] = 0;
    twists[o + 4] = a.yaw;
    twists[o + 5] = 0;
  }

  // Single batched SE(3) exponential map for all N agents
  if (batch) {
    batch.run(n);
  } else {
    expBatch(twists, 0, expOut, 0, n);
  }

  const outPoses = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = agents[i];
    const p = a.pose;
    const o = i * 7;
    if (isAirborneSpin[i]) {
      const dq = mulQuat(
        expOut[o + 0], expOut[o + 1], expOut[o + 2], expOut[o + 3],
        p[0], p[1], p[2], p[3]
      );
      p[0] = dq[0]; p[1] = dq[1]; p[2] = dq[2]; p[3] = dq[3];
      p[4] += a.vel[0] * dt;
      p[5] += a.vel[1] * dt;
      p[6] += a.vel[2] * dt;
      const minY = floorY + (a.heightOffset ?? 0.36);
      if (p[5] <= minY) {
        p[5] = minY;
        if (Math.abs(a.vel[1]) > 0.6) {
          a.vel[1] = -a.vel[1] * 0.28;
          a.vel[0] *= 0.68;
          a.vel[2] *= 0.68;
          a.angularVel[0] *= 0.55;
          a.angularVel[1] *= 0.55;
          a.angularVel[2] *= 0.55;
        } else {
          a.vel[0] = 0; a.vel[1] = 0; a.vel[2] = 0;
          a.angularVel[0] = 0; a.angularVel[1] = 0; a.angularVel[2] = 0;
        }
      }
    } else {
      const uq = normalizeQuat([expOut[o + 0], expOut[o + 1], expOut[o + 2], expOut[o + 3]]);
      p[0] = uq[0]; p[1] = uq[1]; p[2] = uq[2]; p[3] = uq[3];
    }

    const spd = Math.hypot(a.vel[0], a.vel[1], a.vel[2]);
    if (spd > maxSpeed) maxSpeed = spd;
    outPoses[i] = Array.from(p);
  }

  return { agents, poses: outPoses, fleeingCount, launchedCount, maxSpeed };
}

export function simulateCrowdFlow(opts = {}) {
  const {
    vehicles = 16,
    pedestrians = 32,
    hazards = [],
    dt = 0.05,
    steps = 20,
    bounds = 32,
    seed = 77,
  } = opts;
  if (!Number.isSafeInteger(vehicles) || vehicles < 0 || vehicles > 256) {
    throw new RangeError('vehicles must be integer in [0, 256]');
  }
  if (!Number.isSafeInteger(pedestrians) || pedestrians < 0 || pedestrians > 512) {
    throw new RangeError('pedestrians must be integer in [0, 512]');
  }
  if (!Number.isSafeInteger(steps) || steps < 0 || steps > 200) {
    throw new RangeError('steps must be integer in [0, 200]');
  }

  const rng = mulberry32(seed);
  const agents = [];

  for (let i = 0; i < vehicles; i++) {
    const isX = i % 2 === 1;
    const laneChoices = [-8.2, -6.2, 6.2, 8.2];
    const laneOffset = laneChoices[i % laneChoices.length];
    const dir = (i & 2) ? 1 : -1;
    const along = (rng() - 0.5) * bounds * 1.4;
    agents.push({
      kind: 'vehicle',
      laneAxis: isX ? 'x' : 'z',
      laneOffset,
      dir,
      baseSpeed: 6.5 + rng() * 4.5,
      yaw: isX ? (dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5) : (dir > 0 ? 0 : Math.PI),
      heightOffset: 0.36,
      launched: false,
      fleeing: false,
      pose: Float64Array.of(1, 0, 0, 0, isX ? along : laneOffset, 0.36, isX ? laneOffset : along),
      vel: Float64Array.of(0, 0, 0),
      angularVel: Float64Array.of(0, 0, 0),
    });
  }

  for (let i = 0; i < pedestrians; i++) {
    const side = (i % 2 === 0 ? -1 : 1) * (5.1 + rng() * 2.5);
    const zPos = (rng() - 0.5) * bounds * 1.1;
    const yaw = rng() * Math.PI * 2;
    agents.push({
      kind: 'pedestrian',
      baseSpeed: 1.4 + rng() * 0.9,
      yaw,
      heightOffset: 0.45,
      launched: false,
      fleeing: false,
      pose: Float64Array.of(1, 0, 0, 0, side, 0.45, zPos),
      vel: Float64Array.of(0, 0, 0),
      angularVel: Float64Array.of(0, 0, 0),
    });
  }

  let last = {
    poses: agents.map((a) => Array.from(a.pose)),
    fleeingCount: 0,
    launchedCount: 0,
    maxSpeed: 0,
  };
  for (let s = 0; s < steps; s++) {
    last = stepCrowdAgents(agents, dt, { hazards, bounds });
  }

  return {
    totalAgents: vehicles + pedestrians,
    vehicles,
    pedestrians,
    steps,
    dt,
    fleeingCount: last.fleeingCount,
    launchedCount: last.launchedCount,
    maxSpeed: last.maxSpeed,
    poses: last.poses,
  };
}
