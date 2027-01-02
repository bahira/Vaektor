// CHRONO AETHER — Pillar 07: Zero-Dependency SE(3) Rigid-Body Physics &
// Support-Graph Structural Destruction (Node + Browser ESM, zero external deps).
// When lower supports are shattered, upper structures automatically detach via
// BFS support-graph propagation, fall under gravity with angular tumble
// (quaternion derivative dq/dt = 0.5 * omega * q), bounce off y = 0, and
// dynamically remove intact collision obstacles so paths & NavMesh open live!

function normQuat(q) {
  const l = Math.hypot(q[0], q[1], q[2], q[3]);
  if (!(l > 1e-8) || !Number.isFinite(l)) { q[0] = 0; q[1] = 0; q[2] = 0; q[3] = 1; return; }
  const inv = 1 / l;
  q[0] *= inv; q[1] *= inv; q[2] *= inv; q[3] *= inv;
}

function stepQuat(q, wx, wy, wz, dt) {
  const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
  const hdt = 0.5 * dt;
  // dq/dt = 0.5 * (omega, 0) * q
  q[0] += hdt * (wx * qw + wy * qz - wz * qy);
  q[1] += hdt * (wy * qw + wz * qx - wx * qz);
  q[2] += hdt * (wz * qw + wx * qy - wy * qx);
  q[3] += hdt * (-wx * qx - wy * qy - wz * qz);
  normQuat(q);
}

function hash01(seed) {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function createDestructibleWorld(structures = []) {
  const blocks = [];
  const byId = new Map();
  for (let i = 0; i < structures.length; i++) {
    const s = structures[i];
    const blk = {
      id: s.id,
      kind: s.kind || 'crate', // 'crate' | 'stone' | 'mako'
      x: s.x ?? 0,
      y: s.y ?? 0.45,
      z: s.z ?? 0,
      sx: s.sx ?? 0.9,
      sy: s.sy ?? 0.9,
      sz: s.sz ?? 0.9,
      r: s.r ?? Math.max(s.sx ?? 0.9, s.sz ?? 0.9) * 0.62,
      color: s.color || (s.kind === 'stone' ? '#d8d0c0' : s.kind === 'mako' ? '#10b981' : '#8b5a2b'),
      supports: Array.isArray(s.supports) ? s.supports.slice() : [],
      rewardGil: s.rewardGil ?? (s.kind === 'mako' ? 40 : s.kind === 'stone' ? 30 : 20),
      hp: s.hp ?? 1,
      intact: true,
      falling: false,
      vx: 0, vy: 0, vz: 0,
      wx: 0, wy: 0, wz: 0,
      q: [0, 0, 0, 1],
      bounces: 0,
    };
    blocks.push(blk);
    byId.set(blk.id, blk);
  }
  return { blocks, byId, debris: [], version: 1, shatteredCount: 0, seed: 1 };
}

function spawnDebrisBurst(world, blk, dirX, dirZ, count = 7) {
  const dl = Math.hypot(dirX, dirZ) || 1;
  const nx = dirX / dl, nz = dirZ / dl;
  for (let i = 0; i < count; i++) {
    const sd = (world.seed++) * 1.37;
    const spreadX = (hash01(sd) - 0.5) * 4.8;
    const spreadZ = (hash01(sd + 3.1) - 0.5) * 4.8;
    const up = 2.8 + hash01(sd + 7.4) * 3.8;
    const sc = 0.16 + hash01(sd + 11.2) * 0.22;
    world.debris.push({
      kind: blk.kind,
      color: blk.color,
      x: blk.x + (hash01(sd + 1.9) - 0.5) * blk.sx * 0.7,
      y: Math.max(0.18, blk.y + (hash01(sd + 4.3) - 0.5) * blk.sy * 0.6),
      z: blk.z + (hash01(sd + 6.7) - 0.5) * blk.sz * 0.7,
      vx: nx * (2.6 + hash01(sd + 9.2) * 2.2) + spreadX,
      vy: up,
      vz: nz * (2.6 + hash01(sd + 12.1) * 2.2) + spreadZ,
      wx: (hash01(sd + 14.3) - 0.5) * 14,
      wy: (hash01(sd + 17.8) - 0.5) * 14,
      wz: (hash01(sd + 19.6) - 0.5) * 14,
      q: [0, 0, 0, 1],
      scale: sc,
      life: 3.4 + hash01(sd + 23.1) * 1.8,
      maxLife: 5.0,
    });
  }
  if (world.debris.length > 160) {
    world.debris.splice(0, world.debris.length - 160);
  }
}

function propagateSupportCollapse(world, impulseX, impulseZ) {
  const queue = [];
  for (let i = 0; i < world.blocks.length; i++) {
    const b = world.blocks[i];
    if (!b.intact || b.falling || b.supports.length === 0) continue;
    let supported = false;
    for (let s = 0; s < b.supports.length; s++) {
      const sup = world.byId.get(b.supports[s]);
      if (sup && sup.intact && !sup.falling) { supported = true; break; }
    }
    if (!supported) queue.push(b);
  }
  let collapsed = 0;
  while (queue.length > 0) {
    const blk = queue.shift();
    if (!blk.intact || blk.falling) continue;
    blk.falling = true;
    blk.vx = impulseX * 1.4 + (hash01(world.seed++) - 0.5) * 1.2;
    blk.vy = 1.6;
    blk.vz = impulseZ * 1.4 + (hash01(world.seed++) - 0.5) * 1.2;
    blk.wx = (hash01(world.seed++) - 0.5) * 5.2;
    blk.wy = (hash01(world.seed++) - 0.5) * 3.8;
    blk.wz = (hash01(world.seed++) - 0.5) * 5.2;
    collapsed++;
    world.version++;
    // Enqueue any blocks resting solely on this newly falling block!
    for (let i = 0; i < world.blocks.length; i++) {
      const up = world.blocks[i];
      if (!up.intact || up.falling || up.supports.length === 0) continue;
      if (!up.supports.includes(blk.id)) continue;
      let hasOther = false;
      for (let s = 0; s < up.supports.length; s++) {
        const sup = world.byId.get(up.supports[s]);
        if (sup && sup.intact && !sup.falling) { hasOther = true; break; }
      }
      if (!hasOther) queue.push(up);
    }
  }
  return collapsed;
}

export function hitDestructible(world, px, pz, reach = 3.2, dirX = 0, dirZ = -1) {
  if (!world || !Array.isArray(world.blocks)) return { hit: false, collapsed: 0, gil: 0 };
  let best = null;
  let bestScore = Infinity;
  for (let i = 0; i < world.blocks.length; i++) {
    const b = world.blocks[i];
    if (!b.intact || b.falling) continue;
    const d = Math.hypot(b.x - px, b.z - pz);
    if (d <= reach) {
      // Favor accessible lower support blocks so Gunblade slashes trigger structural collapses!
      const score = d + b.y * 0.45;
      if (score < bestScore) {
        bestScore = score;
        best = b;
      }
    }
  }
  if (!best) return { hit: false, collapsed: 0, gil: 0 };

  best.hp -= 1;
  if (best.hp > 0) {
    return { hit: true, shattered: false, block: best, collapsed: 0, gil: 0 };
  }

  best.intact = false;
  best.falling = false;
  world.shatteredCount++;
  world.version++;
  spawnDebrisBurst(world, best, dirX, dirZ, 8);
  const collapsed = propagateSupportCollapse(world, dirX, dirZ);
  return {
    hit: true,
    shattered: true,
    block: best,
    collapsed,
    gil: best.rewardGil + collapsed * 15,
    x: best.x, y: best.y, z: best.z,
  };
}

export function stepDestruction(world, dt, chronoArenas = null) {
  if (!world) return;
  const g = -18.0;
  const d = Math.min(0.05, Math.max(0.0, dt));
  if (d <= 0) return;

  // Step detaching/tumbling structural blocks
  for (let i = 0; i < world.blocks.length; i++) {
    const b = world.blocks[i];
    if (!b.intact || !b.falling) continue;
    b.vy += g * d;
    b.x += b.vx * d;
    b.y += b.vy * d;
    b.z += b.vz * d;
    stepQuat(b.q, b.wx, b.wy, b.wz, d);
    const floorY = b.sy * 0.5;
    if (b.y <= floorY) {
      b.y = floorY;
      b.vy = -b.vy * 0.32;
      b.vx *= 0.72;
      b.vz *= 0.72;
      b.wx *= 0.72;
      b.wz *= 0.72;
      b.bounces++;
      // Impact shatter once falling upper block slams down!
      if (b.bounces >= 1) {
        b.intact = false;
        b.falling = false;
        world.shatteredCount++;
        world.version++;
        spawnDebrisBurst(world, b, b.vx, b.vz, 6);
      }
    }
  }

  // Step tumbling debris shards (XL WASM32 SIMD128 zero-copy arena when loaded)
  const dn = world.debris.length;
  if (dn > 0 && chronoArenas && dn <= chronoArenas.maxDebris) {
    const buf = chronoArenas.debrisState;
    for (let i = 0; i < dn; i++) {
      const f = world.debris[i];
      const so = i * 16;
      buf[so] = f.x; buf[so + 1] = f.y; buf[so + 2] = f.z;
      buf[so + 3] = f.vx; buf[so + 4] = f.vy; buf[so + 5] = f.vz;
      buf[so + 6] = f.wx; buf[so + 7] = f.wy; buf[so + 8] = f.wz;
      buf[so + 9] = f.q[0]; buf[so + 10] = f.q[1]; buf[so + 11] = f.q[2]; buf[so + 12] = f.q[3];
      buf[so + 13] = f.scale; buf[so + 14] = f.life; buf[so + 15] = f.maxLife || 5.0;
    }
    chronoArenas.stepDebris(dn, d, 18.0, 0.34, 0.78);
    const out = chronoArenas.debrisState;
    let write = 0;
    for (let i = 0; i < dn; i++) {
      const so = i * 16;
      const life = out[so + 14];
      if (life <= 0) continue;
      const f = world.debris[i];
      f.x = out[so]; f.y = out[so + 1]; f.z = out[so + 2];
      f.vx = out[so + 3]; f.vy = out[so + 4]; f.vz = out[so + 5];
      f.wx = out[so + 6]; f.wy = out[so + 7]; f.wz = out[so + 8];
      f.q[0] = out[so + 9]; f.q[1] = out[so + 10]; f.q[2] = out[so + 11]; f.q[3] = out[so + 12];
      f.life = life;
      world.debris[write++] = f;
    }
    world.debris.length = write;
    return;
  }

  for (let i = dn - 1; i >= 0; i--) {
    const f = world.debris[i];
    f.life -= d;
    if (f.life <= 0) {
      world.debris.splice(i, 1);
      continue;
    }
    f.vy += g * d;
    f.x += f.vx * d;
    f.y += f.vy * d;
    f.z += f.vz * d;
    stepQuat(f.q, f.wx, f.wy, f.wz, d);
    const floorY = f.scale * 0.45;
    if (f.y < floorY) {
      f.y = floorY;
      f.vy = Math.abs(f.vy) > 0.6 ? -f.vy * 0.34 : 0;
      f.vx *= 0.78;
      f.vz *= 0.78;
      f.wx *= 0.75;
      f.wy *= 0.75;
      f.wz *= 0.75;
    }
  }
}

export function getActiveDestructibleObstacles(world) {
  if (!world || !Array.isArray(world.blocks)) return [];
  const out = [];
  for (let i = 0; i < world.blocks.length; i++) {
    const b = world.blocks[i];
    // Only intact ground-supported blocks act as solid movement/NavMesh obstacles
    if (b.intact && !b.falling && b.y < 1.2) {
      out.push({ x: b.x, z: b.z, r: b.r, id: b.id, isDestructible: true });
    }
  }
  return out;
}
