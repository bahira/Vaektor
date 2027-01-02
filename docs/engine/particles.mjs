// Native VÆKTOR SoA Particle System (zero dependencies, zero DOM, zero per-frame alloc).
// Packs live particles directly into Float32Array(maxParticles * 8):
//   [x, y, z, size, r, g, b, alpha]  (32 B/particle for 1-call WebGL2 upload!)

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createParticleSystem({ maxParticles = 2048, seed = 1337 } = {}) {
  return {
    maxParticles,
    rng: mulberry32(seed),
    cursor: 0,
    activeCount: 0,
    pos: new Float32Array(maxParticles * 3),
    vel: new Float32Array(maxParticles * 3),
    age: new Float32Array(maxParticles),
    life: new Float32Array(maxParticles),
    size0: new Float32Array(maxParticles),
    size1: new Float32Array(maxParticles),
    col0: new Float32Array(maxParticles * 3),
    col1: new Float32Array(maxParticles * 3),
    alpha0: new Float32Array(maxParticles),
    alive: new Uint8Array(maxParticles),
    packed: new Float32Array(maxParticles * 8),
  };
}

export function emitParticleBurst(sys, {
  origin = [0, 1, 0],
  count = 64,
  direction = null,
  spread = Math.PI,
  speedMin = 1.2,
  speedMax = 4.5,
  lifeMin = 0.45,
  lifeMax = 1.4,
  sizeMin = 0.04,
  sizeMax = 0.14,
  sizeEndScale = 0.15,
  colorStart = [1.0, 0.72, 0.25],
  colorEnd = [1.0, 0.16, 0.28],
  alpha = 0.95,
  jitter = 0.08,
} = {}) {
  const rng = sys.rng;
  let dirX = 0, dirY = 1, dirZ = 0;
  if (direction) {
    const dl = Math.hypot(direction[0], direction[1], direction[2]) || 1;
    dirX = direction[0] / dl; dirY = direction[1] / dl; dirZ = direction[2] / dl;
  }
  const hasDir = Boolean(direction);

  for (let i = 0; i < count; i++) {
    const slot = sys.cursor;
    sys.cursor = (sys.cursor + 1) % sys.maxParticles;
    const o3 = slot * 3;

    sys.pos[o3] = origin[0] + (rng() - 0.5) * jitter;
    sys.pos[o3 + 1] = origin[1] + (rng() - 0.5) * jitter;
    sys.pos[o3 + 2] = origin[2] + (rng() - 0.5) * jitter;

    const spd = speedMin + rng() * (speedMax - speedMin);
    let vx, vy, vz;
    if (!hasDir || spread >= Math.PI * 0.99) {
      const z = rng() * 2 - 1;
      const phi = rng() * Math.PI * 2;
      const sr = Math.sqrt(Math.max(0, 1 - z * z));
      vx = sr * Math.cos(phi); vy = z; vz = sr * Math.sin(phi);
    } else {
      const cosAng = Math.cos(spread * rng());
      const sinAng = Math.sqrt(Math.max(0, 1 - cosAng * cosAng));
      const phi = rng() * Math.PI * 2;
      // Tangent basis around direction
      const refX = Math.abs(dirY) < 0.9 ? 0 : 1;
      const refY = Math.abs(dirY) < 0.9 ? 1 : 0;
      let tx = refY * dirZ, ty = -refX * dirZ, tz = refX * dirY - refY * dirX;
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl; ty /= tl; tz /= tl;
      const bx = dirY * tz - dirZ * ty, by = dirZ * tx - dirX * tz, bz = dirX * ty - dirY * tx;
      const cp = Math.cos(phi) * sinAng, sp = Math.sin(phi) * sinAng;
      vx = dirX * cosAng + tx * cp + bx * sp;
      vy = dirY * cosAng + ty * cp + by * sp;
      vz = dirZ * cosAng + tz * cp + bz * sp;
    }

    sys.vel[o3] = vx * spd;
    sys.vel[o3 + 1] = vy * spd;
    sys.vel[o3 + 2] = vz * spd;
    sys.age[slot] = 0;
    sys.life[slot] = lifeMin + rng() * (lifeMax - lifeMin);
    const sz = sizeMin + rng() * (sizeMax - sizeMin);
    sys.size0[slot] = sz;
    sys.size1[slot] = sz * sizeEndScale;
    sys.col0[o3] = colorStart[0]; sys.col0[o3 + 1] = colorStart[1]; sys.col0[o3 + 2] = colorStart[2];
    sys.col1[o3] = colorEnd[0]; sys.col1[o3 + 1] = colorEnd[1]; sys.col1[o3 + 2] = colorEnd[2];
    sys.alpha0[slot] = alpha;
    sys.alive[slot] = 1;
  }
}

export function stepParticleSystem(sys, dt, {
  gravity = [0, -3.5, 0],
  drag = 0.985,
  turbulence = 0.0,
  time = 0,
  floorY = -Infinity,
  restitution = 0.42,
  forces = [], // [{ origin: [x,y,z], strength, radius }] (+ repulse, - attract)
} = {}) {
  const safeDt = Math.max(0, Math.min(0.05, dt));
  const dragPow = Math.pow(Math.max(0, Math.min(1, drag)), safeDt * 60);
  const pos = sys.pos, vel = sys.vel;
  const age = sys.age, life = sys.life, alive = sys.alive;
  const size0 = sys.size0, size1 = sys.size1;
  const col0 = sys.col0, col1 = sys.col1, alpha0 = sys.alpha0;
  const packed = sys.packed;
  let active = 0;

  for (let i = 0; i < sys.maxParticles; i++) {
    if (!alive[i]) continue;
    const na = age[i] + safeDt;
    if (na >= life[i]) {
      alive[i] = 0;
      continue;
    }
    age[i] = na;
    const o3 = i * 3;
    let vx = vel[o3] * dragPow + gravity[0] * safeDt;
    let vy = vel[o3 + 1] * dragPow + gravity[1] * safeDt;
    let vz = vel[o3 + 2] * dragPow + gravity[2] * safeDt;

    if (turbulence > 0) {
      const px = pos[o3], py = pos[o3 + 1], pz = pos[o3 + 2];
      vx += Math.sin(py * 1.9 + time * 2.1 + i * 0.13) * turbulence * safeDt;
      vy += Math.cos(pz * 1.7 - time * 1.7 + i * 0.17) * turbulence * 0.6 * safeDt;
      vz += Math.sin(px * 2.1 + time * 1.9 + i * 0.11) * turbulence * safeDt;
    }

    for (let f = 0; f < forces.length; f++) {
      const fc = forces[f];
      const dx = pos[o3] - fc.origin[0];
      const dy = pos[o3 + 1] - fc.origin[1];
      const dz = pos[o3 + 2] - fc.origin[2];
      const d = Math.hypot(dx, dy, dz);
      const rad = fc.radius ?? 6.0;
      if (d > 1e-4 && d < rad) {
        const fall = (1 - d / rad) * fc.strength * safeDt / d;
        vx += dx * fall; vy += dy * fall; vz += dz * fall;
      }
    }

    let px = pos[o3] + vx * safeDt;
    let py = pos[o3 + 1] + vy * safeDt;
    let pz = pos[o3 + 2] + vz * safeDt;
    if (py < floorY) {
      py = floorY;
      vy = Math.abs(vy) * restitution;
      vx *= 0.78; vz *= 0.78;
    }

    pos[o3] = px; pos[o3 + 1] = py; pos[o3 + 2] = pz;
    vel[o3] = vx; vel[o3 + 1] = vy; vel[o3 + 2] = vz;

    const u = na / life[i];
    const sz = size0[i] + (size1[i] - size0[i]) * u;
    const fade = Math.min(1, u * 10.0) * (1 - u * u);
    const o8 = active * 8;
    packed[o8] = px;
    packed[o8 + 1] = py;
    packed[o8 + 2] = pz;
    packed[o8 + 3] = sz;
    packed[o8 + 4] = col0[o3] + (col1[o3] - col0[o3]) * u;
    packed[o8 + 5] = col0[o3 + 1] + (col1[o3 + 1] - col0[o3 + 1]) * u;
    packed[o8 + 6] = col0[o3 + 2] + (col1[o3 + 2] - col0[o3 + 2]) * u;
    packed[o8 + 7] = alpha0[i] * fade;
    active++;
  }

  sys.activeCount = active;
  return active;
}

/**
 * Applies an analytic divergence-free 3D curl-noise velocity field (curl of smooth
 * trigonometric vector potential) to all alive particles. Zero allocations, deterministic.
 */
export function applyCurlNoiseFieldToParticles(sys, dt, { strength = 2.0, freq = 0.5, time = 0 } = {}) {
  const safeDt = Math.max(0, Math.min(0.1, Number(dt) || 0));
  if (!sys || !sys.alive || safeDt === 0) return 0;
  const f = Number.isFinite(Number(freq)) ? Number(freq) : 0.5;
  const s = Number.isFinite(Number(strength)) ? Number(strength) : 2.0;
  const t = Number.isFinite(Number(time)) ? Number(time) : 0;
  const scale = s * safeDt;
  const pos = sys.pos;
  const vel = sys.vel;
  const alive = sys.alive;
  const n = sys.maxParticles | 0;
  let updated = 0;

  for (let i = 0; i < n; i++) {
    if (!alive[i]) continue;
    const o3 = i * 3;
    const x = pos[o3] * f;
    const y = pos[o3 + 1] * f;
    const z = pos[o3 + 2] * f;

    // Normalized derivatives of Psi = (sin(y+0.7t)cos(z-0.5t), sin(z+0.6t)cos(x-0.4t), sin(x+0.5t)cos(y-0.3t))
    // Omitting the common scalar factor f preserves div(curl(Psi)) === 0 while bounding amplitude by 2*strength.
    const dPsiZ_dy = -Math.sin(x + 0.5 * t) * Math.sin(y - 0.3 * t);
    const dPsiY_dz = Math.cos(z + 0.6 * t) * Math.cos(x - 0.4 * t);
    const dPsiX_dz = -Math.sin(y + 0.7 * t) * Math.sin(z - 0.5 * t);
    const dPsiZ_dx = Math.cos(x + 0.5 * t) * Math.cos(y - 0.3 * t);
    const dPsiY_dx = -Math.sin(z + 0.6 * t) * Math.sin(x - 0.4 * t);
    const dPsiX_dy = Math.cos(y + 0.7 * t) * Math.cos(z - 0.5 * t);

    vel[o3] += (dPsiZ_dy - dPsiY_dz) * scale;
    vel[o3 + 1] += (dPsiX_dz - dPsiZ_dx) * scale;
    vel[o3 + 2] += (dPsiY_dx - dPsiX_dy) * scale;
    updated++;
  }
  return updated;
}

/**
 * Applies a right-hand swirling vortex tangential acceleration around (center, axis)
 * to all alive particles. Zero allocations, singularity-safe core falloff.
 */
export function applyVortexForce(sys, center = [0, 0, 0], axis = [0, 1, 0], strength = 5.0, dt = 1 / 60) {
  const safeDt = Math.max(0, Math.min(0.1, Number(dt) || 0));
  if (!sys || !sys.alive || safeDt === 0) return 0;
  const cx = Number(center?.[0]) || 0;
  const cy = Number(center?.[1]) || 0;
  const cz = Number(center?.[2]) || 0;
  const rawAx = Number(axis?.[0]) || 0;
  const rawAy = Number(axis?.[1]) || 0;
  const rawAz = Number(axis?.[2]) || 0;
  const aLen = Math.hypot(rawAx, rawAy, rawAz);
  const ax = aLen > 1e-8 ? rawAx / aLen : 0;
  const ay = aLen > 1e-8 ? rawAy / aLen : 1;
  const az = aLen > 1e-8 ? rawAz / aLen : 0;
  const s = Number.isFinite(Number(strength)) ? Number(strength) : 5.0;
  const pos = sys.pos;
  const vel = sys.vel;
  const alive = sys.alive;
  const n = sys.maxParticles | 0;
  let updated = 0;

  for (let i = 0; i < n; i++) {
    if (!alive[i]) continue;
    const o3 = i * 3;
    const dx = pos[o3] - cx;
    const dy = pos[o3 + 1] - cy;
    const dz = pos[o3 + 2] - cz;
    const axial = dx * ax + dy * ay + dz * az;
    const rx = dx - ax * axial;
    const ry = dy - ay * axial;
    const rz = dz - az * axial;
    const rLen = Math.hypot(rx, ry, rz);
    if (rLen <= 1e-4) continue;

    // Tangent t = axis x normalize(r_perp)
    const invR = 1 / rLen;
    const tx = (ay * rz - az * ry) * invR;
    const ty = (az * rx - ax * rz) * invR;
    const tz = (ax * ry - ay * rx) * invR;
    const mag = (s * safeDt) / (1 + rLen * 0.25);

    vel[o3] += tx * mag;
    vel[o3 + 1] += ty * mag;
    vel[o3 + 2] += tz * mag;
    updated++;
  }
  return updated;
}
