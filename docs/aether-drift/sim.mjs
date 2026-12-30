// AETHER DRIFT · SE(3) Orbital Interceptor — Pure Node-Safe Simulation & Gameplay Core
// Integrates: vaektor.wasm (FP64 SE(3)), vaektor-xl-simd.wasm (2,048 zero-copy swarm/shards),
// hitboxes.mjs, particles.mjs, rpg-systems.mjs (D->SSS + destructible boss pylons),
// vkp1-codec.mjs (instant ghost replay), and exact-numerics.mjs (FIPS 180-4 SHA-256 receipt).

import { loadXlSimd } from '../engine/xl-simd.mjs';
import { testSphereSphere } from '../engine/hitboxes.mjs';
import { createParticleSystem, emitParticleBurst, stepParticleSystem } from '../engine/particles.mjs';
import { createTargetParts, evalStyleRank } from '../engine/rpg-systems.mjs';
import { encodeVkp1Replay, decodeVkp1Replay } from '../engine/vkp1-codec.mjs';
import { createComputeReceipt } from '../engine/exact-numerics.mjs';

const SWARM_COUNT = 2048;
const SHARD_SLOT_START = 1664; // Slots 0..1663 = ambient orbital sentinels; 1664..2047 = live shatter debris
const MAX_SHARDS = SWARM_COUNT - SHARD_SLOT_START;
const ARCH_COUNT = 12;
const ARCH_SPACING = 28;
const CORRIDOR_X = 8.4;
const CORRIDOR_Y = 4.6;
const BOSS_TRIGGER_TIME = 34;
const BOSS_TRIGGER_KILLS = 12;
const REPLAY_SAMPLE_HZ = 20;
const REPLAY_MAX_SAMPLES = 1800; // 90 seconds @ 20 Hz

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// Pure-JS SE(3) exp fallback (exact match to release/vaektor.wasm twist layout [rho, phi])
function jsSe3Exp(rx, ry, rz, px, py, pz, out7) {
  const th2 = px * px + py * py + pz * pz;
  const th = Math.sqrt(th2);
  let B, C, hs, cw;
  if (th < 1e-4) {
    B = 0.5 - th2 / 24 + (th2 * th2) / 720;
    C = 1 / 6 - th2 / 120 + (th2 * th2) / 5040;
    hs = 0.5 - th2 / 48 + (th2 * th2) / 3840;
    cw = 1 - 0.125 * th2;
  } else {
    const half = 0.5 * th;
    const sh = Math.sin(half);
    const ch = Math.cos(half);
    const invTh = 1 / th;
    const invTh2 = invTh * invTh;
    hs = sh * invTh;
    cw = ch;
    B = (2 * sh * sh) * invTh2;
    C = (th - 2 * sh * ch) * (invTh2 * invTh);
  }
  const cx1 = py * rz - pz * ry;
  const cy1 = pz * rx - px * rz;
  const cz1 = px * ry - py * rx;
  const cx2 = py * cz1 - pz * cy1;
  const cy2 = pz * cx1 - px * cz1;
  const cz2 = px * cy1 - py * cx1;
  out7[0] = cw;
  out7[1] = px * hs;
  out7[2] = py * hs;
  out7[3] = pz * hs;
  out7[4] = rx + B * cx1 + C * cx2;
  out7[5] = ry + B * cy1 + C * cy2;
  out7[6] = rz + B * cz1 + C * cz2;
  return out7;
}

// Pure-JS fallback pack32 matching vaektor-xl-simd.wasm output [qx, qy, qz, qw, tx, ty, tz, scale]
function jsPack32(twists, scales, out, count) {
  const tmp = new Float64Array(7);
  for (let i = 0; i < count; i++) {
    const ti = i * 6;
    jsSe3Exp(twists[ti], twists[ti + 1], twists[ti + 2], twists[ti + 3], twists[ti + 4], twists[ti + 5], tmp);
    const oi = i * 8;
    out[oi] = tmp[1];
    out[oi + 1] = tmp[2];
    out[oi + 2] = tmp[3];
    out[oi + 3] = tmp[0];
    out[oi + 4] = tmp[4];
    out[oi + 5] = tmp[5];
    out[oi + 6] = tmp[6];
    out[oi + 7] = scales[i];
  }
  return out.subarray(0, count * 8);
}

// Inverse left-Jacobian mapping so exp(rho, phi) lands at exact world position (tx, ty, tz)
function writeTwistExact(twists, i, tx, ty, tz, px, py, pz) {
  const th2 = px * px + py * py + pz * pz;
  const th = Math.sqrt(th2);
  let D;
  if (th < 1e-3) {
    D = 1 / 12 + th2 / 720;
  } else {
    const half = 0.5 * th;
    D = (1 - (half * Math.cos(half)) / Math.sin(half)) / th2;
  }
  const ax = py * tz - pz * ty;
  const ay = pz * tx - px * tz;
  const az = px * ty - py * tx;
  const bx = py * az - pz * ay;
  const by = pz * ax - px * az;
  const bz = px * ay - py * ax;
  const ti = i * 6;
  twists[ti] = tx - 0.5 * ax + D * bx;
  twists[ti + 1] = ty - 0.5 * ay + D * by;
  twists[ti + 2] = tz - 0.5 * az + D * bz;
  twists[ti + 3] = px;
  twists[ti + 4] = py;
  twists[ti + 5] = pz;
}

function nowMs() {
  return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
}

async function tryLoadVaektorWasm(opts) {
  try {
    let bytes = opts.vaektorWasmBytes || null;
    if (!bytes && typeof fetch === 'function' && opts.wasmUrl) {
      const res = await fetch(opts.wasmUrl);
      if (res.ok) bytes = new Uint8Array(await res.arrayBuffer());
    }
    if (!bytes) return null;
    const { instance } = await WebAssembly.instantiate(bytes, {});
    const exp = instance.exports;
    if (exp && exp.memory && typeof exp.vaektor_se3_exp === 'function') {
      return {
        bytes: bytes.byteLength,
        memory: exp.memory,
        exp: exp.vaektor_se3_exp,
      };
    }
  } catch {
    // Graceful JS fallback
  }
  return null;
}

export async function createAetherSim(opts = {}) {
  const seed = (opts.seed ?? 20261230) >>> 0;
  let rng = mulberry32(seed);

  const vaektorCore = await tryLoadVaektorWasm(opts);

  let xlInfo = { wasmBytes: 0, xlSimd: false };
  let xlBatch = null;
  const jsTwists = new Float32Array(SWARM_COUNT * 6);
  const jsScales = new Float32Array(SWARM_COUNT);
  const jsOut32 = new Float32Array(SWARM_COUNT * 8);

  try {
    const xlSource = opts.xlWasmBytes || opts.xlWasmUrl || null;
    if (xlSource) {
      const xl = await loadXlSimd(xlSource);
      xlBatch = xl.createSwarmBatch(SWARM_COUNT);
      xlInfo = { wasmBytes: xl.wasmBytes, xlSimd: true };
    }
  } catch {
    xlBatch = null;
  }

  // Ambient orbital sentinel swarm parameters (slots 0..SHARD_SLOT_START-1)
  const ambAngle = new Float32Array(SHARD_SLOT_START);
  const ambRad = new Float32Array(SHARD_SLOT_START);
  const ambZ = new Float32Array(SHARD_SLOT_START);
  const ambSpeed = new Float32Array(SHARD_SLOT_START);
  const ambScale = new Float32Array(SHARD_SLOT_START);
  const initRng = mulberry32(seed ^ 0x51a7b3);
  for (let i = 0; i < SHARD_SLOT_START; i++) {
    ambAngle[i] = initRng() * Math.PI * 2;
    ambRad[i] = 10.5 + initRng() * 19.0;
    ambZ[i] = -165 + initRng() * 185;
    ambSpeed[i] = (0.42 + initRng() * 0.95) * (i % 2 === 0 ? 1 : -1);
    ambScale[i] = 0.76 + initRng() * 0.92;
  }

  // Rigid-body explosion fracture shards (slots SHARD_SLOT_START..SWARM_COUNT-1)
  const shards = new Array(MAX_SHARDS);
  for (let i = 0; i < MAX_SHARDS; i++) {
    shards[i] = { active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0, life: 0, maxLife: 1, scale: 0 };
  }
  let shardCursor = 0;

  const particles = createParticleSystem({ maxParticles: 1024, seed: seed ^ 0x9e37 });
  let particleCount = 0;

  const state = {
    phase: 'title',
    time: 0,
    runTime: 0,
    score: 0,
    styleScore: 0,
    combo: 1,
    maxCombo: 1,
    kills: 0,
    gatesPassed: 0,
    scrollZ: 0,
    hitStop: 0,
    shake: 0,
    damageFlash: 0,
    xlKernelUs: 0,
    events: [],
    player: {
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      roll: 0,
      pitch: 0,
      yaw: 0,
      hull: 100,
      maxHull: 100,
      boostEnergy: 100,
      boostTimer: 0,
      boostCooldown: 0,
      fireCooldown: 0,
      hitFlash: 0,
      invuln: 0,
      alive: true,
      pose: new Float64Array([1, 0, 0, 0, 0, 0, 0]),
    },
    gates: [],
    enemies: [],
    bolts: [],
    arches: [],
    boss: {
      active: false,
      x: 0,
      y: 0.4,
      z: -38,
      hp: 600,
      maxHp: 600,
      shieldUp: true,
      hitFlash: 0,
      fireTimer: 1.4,
      scale: 1.15,
      pose: new Float64Array([1, 0, 0, 0, 0, 0.4, -38]),
      pylons: [],
    },
    camera: {
      eye: [0, 3.1, 10.6],
      target: [0, 0.5, -18],
      up: [0, 1, 0],
      fovDeg: 58,
    },
    replay: {
      samples: [],
      accum: 0,
      encoded: null,
      decoded: null,
      playhead: 0,
      ratio: 1,
      rawBytes: 0,
      encodedBytes: 0,
    },
    receipt: null,
    spawnGateZ: -38,
    spawnEnemyTimer: 1.1,
    nextId: 1,
  };

  function pushEvent(type, payload = {}) {
    state.events.push({ type, ...payload });
    if (state.events.length > 32) state.events.shift();
  }

  function spawnShatterShards(x, y, z, count = 12, speed = 15, baseScale = 1.0) {
    for (let i = 0; i < count; i++) {
      const s = shards[shardCursor];
      shardCursor = (shardCursor + 1) % MAX_SHARDS;
      const az = rng() * Math.PI * 2;
      const el = (rng() - 0.5) * Math.PI;
      const spd = speed * (0.45 + rng() * 0.9);
      s.active = true;
      s.x = x; s.y = y; s.z = z;
      s.vx = Math.cos(az) * Math.cos(el) * spd;
      s.vy = Math.sin(el) * spd + 1.5;
      s.vz = Math.sin(az) * Math.cos(el) * spd + 10.0;
      s.rx = rng() * Math.PI; s.ry = rng() * Math.PI; s.rz = rng() * Math.PI;
      s.wx = (rng() - 0.5) * 11; s.wy = (rng() - 0.5) * 11; s.wz = (rng() - 0.5) * 11;
      s.life = 0;
      s.maxLife = 0.85 + rng() * 0.8;
      s.scale = baseScale * (0.75 + rng() * 0.85);
    }
  }

  function initArches() {
    state.arches = [];
    for (let i = 0; i < ARCH_COUNT; i++) {
      state.arches.push({ z: 16 - i * ARCH_SPACING });
    }
  }

  function spawnGate(z) {
    state.gates.push({
      id: state.nextId++,
      x: (rng() - 0.5) * 9.5,
      y: (rng() - 0.5) * 4.4,
      z,
      rot: rng() * Math.PI * 2,
      passed: false,
    });
  }

  function spawnEnemy(z = -95, x = null, y = null) {
    const px = x !== null ? x : (rng() - 0.5) * 13.0;
    const py = y !== null ? y : (rng() - 0.5) * 6.0;
    state.enemies.push({
      id: state.nextId++,
      baseX: px,
      baseY: py,
      x: px,
      y: py,
      z,
      hp: 32,
      maxHp: 32,
      scale: 1.05,
      phase: rng() * Math.PI * 2,
      speed: 22 + rng() * 11,
      fireTimer: 1.0 + rng() * 1.4,
      hitFlash: 0,
      pose: new Float64Array([1, 0, 0, 0, px, py, z]),
    });
  }

  function setupBoss() {
    const parts = createTargetParts(600, [
      { id: 'pylon_nw', name: 'NW Shield Pylon', hpPct: 0.2, offset: [-5.8, 3.6, 0] },
      { id: 'pylon_ne', name: 'NE Shield Pylon', hpPct: 0.2, offset: [5.8, 3.6, 0] },
      { id: 'pylon_sw', name: 'SW Shield Pylon', hpPct: 0.2, offset: [-5.8, -3.6, 0] },
      { id: 'pylon_se', name: 'SE Shield Pylon', hpPct: 0.2, offset: [5.8, -3.6, 0] },
    ]);
    state.boss = {
      active: true,
      x: 0,
      y: 0.4,
      z: -36,
      hp: 600,
      maxHp: 600,
      shieldUp: true,
      hitFlash: 0,
      fireTimer: 1.2,
      scale: 1.15,
      pose: new Float64Array([1, 0, 0, 0, 0, 0.4, -36]),
      pylons: parts.map((p, idx) => ({
        ...p,
        angle: (idx / 4) * Math.PI * 2 + Math.PI * 0.25,
        radius: 6.4,
        x: 0,
        y: 0,
        z: -36,
        hitFlash: 0,
        pose: new Float64Array([1, 0, 0, 0, 0, 0, -36]),
      })),
    };
    state.enemies = [];
    pushEvent('boss_spawn');
  }

  function finalizeRun(won) {
    state.phase = won ? 'victory' : 'gameover';
    if (won) {
      state.score += 2500;
      state.styleScore += 65;
    }
    const rankInfo = evalStyleRank(state.styleScore);
    // Encode recorded player trajectory via VKP1 codec & verify round-trip
    if (state.replay.samples.length >= 2) {
      const flat = new Float64Array(state.replay.samples.length * 7);
      for (let i = 0; i < state.replay.samples.length; i++) {
        flat.set(state.replay.samples[i], i * 7);
      }
      const enc = encodeVkp1Replay(flat, { delta: true });
      const dec = decodeVkp1Replay(enc.bytes);
      state.replay.encoded = enc;
      state.replay.decoded = dec;
      state.replay.rawBytes = enc.rawBytes;
      state.replay.encodedBytes = enc.encodedBytes;
      state.replay.ratio = enc.ratio;
    }
    const summary = {
      score: Math.round(state.score),
      rank: rankInfo.rank,
      kills: state.kills,
      gates: state.gatesPassed,
      maxCombo: state.maxCombo,
      bossDefeated: Boolean(won),
      vkp1Frames: state.replay.samples.length,
      vkp1Bytes: state.replay.encodedBytes,
      vkp1Ratio: Number(state.replay.ratio.toFixed(2)),
      durationSec: Number(state.runTime.toFixed(2)),
    };
    state.receipt = createComputeReceipt('vaektor-aether-drift-run', summary);
    pushEvent(won ? 'victory' : 'gameover', { score: summary.score, rank: summary.rank });
  }

  function reset(newPhase = 'play') {
    rng = mulberry32(seed);
    state.phase = newPhase;
    state.time = 0;
    state.runTime = 0;
    state.score = 0;
    state.styleScore = 0;
    state.combo = 1;
    state.maxCombo = 1;
    state.kills = 0;
    state.gatesPassed = 0;
    state.scrollZ = 0;
    state.hitStop = 0;
    state.shake = 0;
    state.damageFlash = 0;
    state.events = [];
    state.gates = [];
    state.enemies = [];
    state.bolts = [];
    state.receipt = null;
    state.replay.samples = [];
    state.replay.accum = 0;
    state.replay.encoded = null;
    state.replay.decoded = null;
    state.replay.playhead = 0;
    state.replay.ratio = 1;
    state.replay.rawBytes = 0;
    state.replay.encodedBytes = 0;

    state.player.x = 0; state.player.y = 0; state.player.z = 0;
    state.player.vx = 0; state.player.vy = 0;
    state.player.roll = 0; state.player.pitch = 0; state.player.yaw = 0;
    state.player.hull = 100;
    state.player.boostEnergy = 100;
    state.player.boostTimer = 0;
    state.player.boostCooldown = 0;
    state.player.fireCooldown = 0;
    state.player.hitFlash = 0;
    state.player.invuln = 0;
    state.player.alive = true;
    jsSe3Exp(0, 0, 0, 0, 0, 0, state.player.pose);

    state.boss.active = false;
    state.boss.pylons = [];
    for (let i = 0; i < MAX_SHARDS; i++) shards[i].active = false;

    initArches();
    // Seed initial corridor gates and enemies for instant action on frame 1
    spawnGate(-26);
    spawnGate(-60);
    spawnGate(-94);
    state.spawnGateZ = -126;
    spawnEnemy(-34, -3.4, 1.4);
    spawnEnemy(-44, 3.6, -1.0);
    spawnEnemy(-58, 0.2, 2.2);
    state.spawnEnemyTimer = 1.6;

    if (newPhase === 'boss') setupBoss();
    updateSwarm(0);
  }

  function firePlayerBolts(targetPos = null) {
    const p = state.player;
    const speed = 135;
    for (const side of [-1, 1]) {
      const bx = p.x + side * 1.15;
      const by = p.y - 0.14;
      const bz = p.z - 1.5;
      let vx = 0, vy = 0, vz = -speed;
      if (targetPos) {
        const dx = targetPos[0] - bx;
        const dy = targetPos[1] - by;
        const dz = targetPos[2] - bz;
        if (dz < -4) {
          const len = Math.hypot(dx, dy, dz) || 1;
          // Gentle auto-aim assist cone
          if (Math.abs(dx / dz) < 0.42 && Math.abs(dy / dz) < 0.42) {
            vx = (dx / len) * speed;
            vy = (dy / len) * speed;
            vz = (dz / len) * speed;
          }
        }
      }
      state.bolts.push({ x: bx, y: by, z: bz, vx, vy, vz, life: 1.4, fromPlayer: true, dmg: 20 });
    }
    p.fireCooldown = 0.11;
    pushEvent('fire');
  }

  function findAimAssistTarget() {
    let best = null;
    let bestD2 = 1400;
    const px = state.player.x, py = state.player.y;
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.z > -3 || e.z < -95) continue;
      const d2 = (e.x - px) ** 2 + (e.y - py) ** 2 + (e.z * 0.15) ** 2;
      if (d2 < bestD2) { bestD2 = d2; best = [e.x, e.y, e.z]; }
    }
    if (state.boss.active) {
      for (let i = 0; i < state.boss.pylons.length; i++) {
        const pyObj = state.boss.pylons[i];
        if (pyObj.broken) continue;
        const d2 = (pyObj.x - px) ** 2 + (pyObj.y - py) ** 2;
        if (d2 < bestD2) { bestD2 = d2; best = [pyObj.x, pyObj.y, pyObj.z]; }
      }
      if (!best) best = [state.boss.x, state.boss.y, state.boss.z];
    }
    return best;
  }

  function damagePlayer(amount) {
    const p = state.player;
    if (p.invuln > 0 || p.boostTimer > 0 || !p.alive) return;
    p.hull = Math.max(0, p.hull - amount);
    p.hitFlash = 0.35;
    p.invuln = 0.55;
    state.damageFlash = 0.95;
    state.shake = Math.max(state.shake, 0.55);
    state.combo = 1;
    emitParticleBurst(particles, { origin: [p.x, p.y, p.z], count: 24, speedMin: 4, speedMax: 12, colorStart: [1, 0.4, 0.2], colorEnd: [0.4, 0.08, 0.05], lifeMin: 0.2, lifeMax: 0.5, sizeMin: 0.18, sizeMax: 0.42 });
    pushEvent('player_hit', { hull: p.hull });
    if (p.hull <= 0) {
      p.alive = false;
      spawnShatterShards(p.x, p.y, p.z, 32, 18, 1.3);
      finalizeRun(false);
    }
  }

  function updateSwarm(dt) {
    const twists = xlBatch ? xlBatch.twists : jsTwists;
    const scales = xlBatch ? xlBatch.scales : jsScales;
    const t = state.time;
    const fwdSpeed = state.phase === 'replay' ? 18 : (state.player.boostTimer > 0 ? 68 : 42);

    // Ambient orbital corridor sentinels
    for (let i = 0; i < SHARD_SLOT_START; i++) {
      const a = ambAngle[i] + t * ambSpeed[i] * 0.22;
      const r = ambRad[i];
      let z = ambZ[i] + state.scrollZ * 0.55;
      z = ((z + 180) % 200 + 200) % 200 - 180;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r * 0.72;
      writeTwistExact(twists, i, x, y, z, 0, Math.atan2(-Math.cos(a), Math.sin(a)), a * 0.4);
      scales[i] = ambScale[i];
    }

    // Active rigid-body explosion fracture shards
    for (let i = 0; i < MAX_SHARDS; i++) {
      const s = shards[i];
      const slot = SHARD_SLOT_START + i;
      if (!s.active) {
        writeTwistExact(twists, slot, 0, -900, 0, 0, 0, 0);
        scales[slot] = 0;
        continue;
      }
      if (dt > 0) {
        s.life += dt;
        if (s.life >= s.maxLife) {
          s.active = false;
          writeTwistExact(twists, slot, 0, -900, 0, 0, 0, 0);
          scales[slot] = 0;
          continue;
        }
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += (s.vz + fwdSpeed * 0.35) * dt;
        s.vy -= 2.2 * dt;
        s.rx += s.wx * dt;
        s.ry += s.wy * dt;
        s.rz += s.wz * dt;
      }
      const fade = 1 - Math.pow(s.life / s.maxLife, 2);
      writeTwistExact(twists, slot, s.x, s.y, s.z, s.rx, s.ry, s.rz);
      scales[slot] = s.scale * fade;
    }

    const t0 = nowMs();
    const out = xlBatch ? xlBatch.expPack32(SWARM_COUNT) : jsPack32(jsTwists, jsScales, jsOut32, SWARM_COUNT);
    state.xlKernelUs = (nowMs() - t0) * 1000;
    return out;
  }

  let latestSwarmView = null;

  function step(dt, input = {}) {
    const safeDt = Math.min(0.05, Math.max(0, Number.isFinite(dt) ? dt : 0));
    state.time += safeDt;

    if (state.hitStop > 0) {
      state.hitStop = Math.max(0, state.hitStop - safeDt);
      particleCount = stepParticleSystem(particles, safeDt * 0.25, { gravity: [0, 0, 0], drag: 0.96, time: state.time });
      latestSwarmView = updateSwarm(0);
      return getFrameState();
    }

    state.shake = Math.max(0, state.shake - safeDt * 2.2);
    state.damageFlash = Math.max(0, state.damageFlash - safeDt * 2.5);

    const p = state.player;
    p.hitFlash = Math.max(0, p.hitFlash - safeDt);
    p.invuln = Math.max(0, p.invuln - safeDt);
    p.fireCooldown = Math.max(0, p.fireCooldown - safeDt);
    p.boostCooldown = Math.max(0, p.boostCooldown - safeDt);

    // Replay mode plays back decoded VKP1 pose stream with orbital camera
    if (state.phase === 'replay' && state.replay.decoded && state.replay.decoded.count > 0) {
      const dec = state.replay.decoded;
      state.replay.playhead = (state.replay.playhead + safeDt * REPLAY_SAMPLE_HZ) % Math.max(1, dec.count);
      const idx = Math.floor(state.replay.playhead) * 7;
      p.pose.set(dec.poses.subarray(idx, idx + 7));
      p.x = p.pose[4]; p.y = p.pose[5]; p.z = p.pose[6];
      p.alive = true;
      state.scrollZ += 42 * safeDt;
      for (const a of state.arches) {
        a.z += 42 * safeDt;
        if (a.z > 22) a.z -= ARCH_COUNT * ARCH_SPACING;
      }
      const oa = state.time * 0.55;
      state.camera.eye = [p.x + Math.sin(oa) * 9.5, p.y + 3.2, p.z + Math.cos(oa) * 9.5];
      state.camera.target = [p.x, p.y, p.z - 2.0];
      state.camera.fovDeg = 54;
      particleCount = stepParticleSystem(particles, safeDt, { gravity: [0, 0, 0], drag: 0.94, time: state.time });
      latestSwarmView = updateSwarm(safeDt);
      return getFrameState();
    }

    const active = state.phase === 'play' || state.phase === 'boss';
    const isTitle = state.phase === 'title';

    if (active) state.runTime += safeDt;

    // Movement input (autopilot swoop during title showcase)
    let ix = clamp(input.moveX || 0, -1, 1);
    let iy = clamp(input.moveY || 0, -1, 1);
    if (isTitle) {
      ix = Math.sin(state.time * 0.72) * 0.55;
      iy = Math.cos(state.time * 0.53) * 0.36;
    }

    if (active && input.boost && p.boostCooldown <= 0 && p.boostEnergy >= 25) {
      p.boostTimer = 0.55;
      p.boostCooldown = 1.65;
      p.boostEnergy = Math.max(0, p.boostEnergy - 32);
      state.shake = Math.max(state.shake, 0.22);
      pushEvent('boost');
    }
    if (p.boostTimer > 0) {
      p.boostTimer = Math.max(0, p.boostTimer - safeDt);
    } else {
      p.boostEnergy = Math.min(100, p.boostEnergy + safeDt * 18);
    }

    const speed = p.boostTimer > 0 ? 68 : 42;
    state.scrollZ += speed * safeDt;

    // Smooth corridor steering
    const targetVx = ix * (p.boostTimer > 0 ? 18 : 13.5);
    const targetVy = iy * (p.boostTimer > 0 ? 13 : 9.8);
    const lerpK = 1 - Math.exp(-safeDt * 10);
    p.vx += (targetVx - p.vx) * lerpK;
    p.vy += (targetVy - p.vy) * lerpK;
    p.x = clamp(p.x + p.vx * safeDt, -CORRIDOR_X, CORRIDOR_X);
    p.y = clamp(p.y + p.vy * safeDt, -CORRIDOR_Y, CORRIDOR_Y);

    // Geodesic banking + barrel-roll twist mapped via SE(3) exp
    const rollSpin = p.boostTimer > 0 ? (1 - p.boostTimer / 0.55) * Math.PI * 2 : 0;
    p.roll = clamp(-p.vx * 0.055, -0.72, 0.72) + rollSpin;
    p.pitch = clamp(p.vy * 0.042, -0.45, 0.45);
    p.yaw = clamp(-p.vx * 0.018, -0.25, 0.25);
    jsSe3Exp(p.x, p.y, p.z, p.pitch, p.yaw, p.roll, p.pose);
    // Guarantee exact world coordinates
    p.pose[4] = p.x; p.pose[5] = p.y; p.pose[6] = p.z;

    // Engine afterburner trail particles
    if (p.alive && safeDt > 0) {
      for (const s of [-1, 1]) {
        emitParticleBurst(particles, {
          origin: [p.x + s * 0.44, p.y - 0.02, p.z + 1.58],
          count: 1,
          speedMin: 6,
          speedMax: 12,
          colorStart: p.boostTimer > 0 ? [0.45, 1.0, 1.0] : [0.22, 0.85, 1.0],
          colorEnd: [0.06, 0.24, 0.8],
          lifeMin: 0.14,
          lifeMax: 0.24,
          sizeMin: p.boostTimer > 0 ? 0.24 : 0.14,
          sizeMax: p.boostTimer > 0 ? 0.36 : 0.22,
          alpha: 0.9,
        });
      }
    }

    // Firing
    if (active && input.fire && p.fireCooldown <= 0 && p.alive) {
      firePlayerBolts(findAimAssistTarget());
    } else if (isTitle && Math.sin(state.time * 2.2) > 0.85 && p.fireCooldown <= 0) {
      firePlayerBolts(null);
    }

    // Arches scrolling
    for (const a of state.arches) {
      a.z += speed * safeDt;
      if (a.z > 22) a.z -= ARCH_COUNT * ARCH_SPACING;
    }

    // Gates scrolling & pass check via hitboxes.mjs
    state.spawnGateZ += speed * safeDt;
    if (state.spawnGateZ > -96) {
      spawnGate(state.spawnGateZ - 36);
      state.spawnGateZ -= 36;
    }
    for (let i = state.gates.length - 1; i >= 0; i--) {
      const g = state.gates[i];
      g.z += speed * safeDt;
      g.rot += safeDt * 0.65;
      if (active && !g.passed && Math.abs(g.z - p.z) < 2.2) {
        const hit = testSphereSphere(1.4, p.pose, 3.1, [1, 0, 0, 0, g.x, g.y, g.z]);
        if (hit && hit.hit) {
          g.passed = true;
          state.gatesPassed++;
          state.combo = Math.min(12, state.combo + 1);
          state.maxCombo = Math.max(state.maxCombo, state.combo);
          state.score += 150 * state.combo;
          state.styleScore += 10 + state.combo;
          p.boostEnergy = Math.min(100, p.boostEnergy + 35);
          emitParticleBurst(particles, { origin: [g.x, g.y, g.z], count: 28, speedMin: 6, speedMax: 16, colorStart: [0.35, 1.0, 1.0], colorEnd: [0.1, 0.4, 1.0], lifeMin: 0.25, lifeMax: 0.6, sizeMin: 0.16, sizeMax: 0.42 });
          pushEvent('gate', { combo: state.combo, score: state.score });
        }
      }
      if (g.z > 18) state.gates.splice(i, 1);
    }

    // Enemy spawning & movement
    if (state.phase === 'play') {
      state.spawnEnemyTimer -= safeDt;
      if (state.spawnEnemyTimer <= 0 && state.enemies.length < 7) {
        spawnEnemy(-98);
        state.spawnEnemyTimer = Math.max(0.75, 1.65 - state.runTime * 0.018);
      }
      if (state.runTime >= BOSS_TRIGGER_TIME || state.kills >= BOSS_TRIGGER_KILLS) {
        state.phase = 'boss';
        setupBoss();
      }
    }

    for (let i = state.enemies.length - 1; i >= 0; i--) {
      const e = state.enemies[i];
      e.hitFlash = Math.max(0, e.hitFlash - safeDt);
      e.z += e.speed * safeDt;
      e.x = clamp(e.baseX + Math.sin(state.time * 1.9 + e.phase) * 2.8, -CORRIDOR_X, CORRIDOR_X);
      e.y = clamp(e.baseY + Math.cos(state.time * 1.5 + e.phase) * 1.6, -CORRIDOR_Y, CORRIDOR_Y);
      jsSe3Exp(e.x, e.y, e.z, Math.sin(state.time * 2 + e.phase) * 0.15, 0, Math.cos(state.time * 2 + e.phase) * 0.25, e.pose);
      e.pose[4] = e.x; e.pose[5] = e.y; e.pose[6] = e.z;

      if (active && e.z > -62 && e.z < -8) {
        e.fireTimer -= safeDt;
        if (e.fireTimer <= 0) {
          const dx = p.x - e.x, dy = p.y - e.y, dz = p.z - e.z;
          const len = Math.hypot(dx, dy, dz) || 1;
          state.bolts.push({ x: e.x, y: e.y, z: e.z + 1.0, vx: (dx / len) * 34, vy: (dy / len) * 34, vz: (dz / len) * 34, life: 2.8, fromPlayer: false, dmg: 14 });
          e.fireTimer = 1.9 + rng() * 1.2;
        }
      }
      if (active && Math.abs(e.z - p.z) < 2.2) {
        const hit = testSphereSphere(1.2, p.pose, 1.35, e.pose);
        if (hit && hit.hit) {
          damagePlayer(20);
          spawnShatterShards(e.x, e.y, e.z, 12, 16, 1.0);
          state.enemies.splice(i, 1);
          continue;
        }
      }
      if (e.z > 14) state.enemies.splice(i, 1);
    }

    // Boss AEGIS-ZERO update
    if (state.boss.active) {
      const b = state.boss;
      b.hitFlash = Math.max(0, b.hitFlash - safeDt);
      b.x = Math.sin(state.time * 0.55) * 3.8;
      b.y = 0.4 + Math.cos(state.time * 0.72) * 1.3;
      jsSe3Exp(b.x, b.y, b.z, Math.sin(state.time * 0.8) * 0.14, state.time * 0.5, state.time * 0.25, b.pose);
      b.pose[4] = b.x; b.pose[5] = b.y; b.pose[6] = b.z;

      let alivePylons = 0;
      for (const pyObj of b.pylons) {
        if (pyObj.broken) continue;
        alivePylons++;
        pyObj.hitFlash = Math.max(0, pyObj.hitFlash - safeDt);
        pyObj.angle += safeDt * 0.78;
        pyObj.x = b.x + Math.cos(pyObj.angle) * pyObj.radius;
        pyObj.y = b.y + Math.sin(pyObj.angle) * pyObj.radius * 0.68;
        pyObj.z = b.z + 2.4;
        jsSe3Exp(pyObj.x, pyObj.y, pyObj.z, 0, state.time * 1.8, pyObj.angle, pyObj.pose);
        pyObj.pose[4] = pyObj.x; pyObj.pose[5] = pyObj.y; pyObj.pose[6] = pyObj.z;
      }
      b.shieldUp = alivePylons > 0;

      if (active) {
        b.fireTimer -= safeDt;
        if (b.fireTimer <= 0) {
          const shots = b.shieldUp ? 2 : 3;
          for (let s = 0; s < shots; s++) {
            const ox = (s - (shots - 1) * 0.5) * 2.2;
            const dx = (p.x + ox) - b.x, dy = p.y - b.y, dz = p.z - b.z;
            const len = Math.hypot(dx, dy, dz) || 1;
            state.bolts.push({ x: b.x, y: b.y, z: b.z + 2.6, vx: (dx / len) * 38, vy: (dy / len) * 38, vz: (dz / len) * 38, life: 3.0, fromPlayer: false, dmg: 16 });
          }
          b.fireTimer = b.shieldUp ? 1.55 : 1.05;
        }
      }
    }

    // Plasma bolts movement & hit detection
    for (let i = state.bolts.length - 1; i >= 0; i--) {
      const bl = state.bolts[i];
      bl.life -= safeDt;
      bl.x += bl.vx * safeDt;
      bl.y += bl.vy * safeDt;
      bl.z += bl.vz * safeDt;
      if (bl.life <= 0 || bl.z < -120 || bl.z > 24) {
        state.bolts.splice(i, 1);
        continue;
      }
      const bPose = [1, 0, 0, 0, bl.x, bl.y, bl.z];
      let hitSomething = false;

      if (bl.fromPlayer) {
        for (let j = state.enemies.length - 1; j >= 0; j--) {
          const e = state.enemies[j];
          const res = testSphereSphere(0.75, bPose, 1.55, e.pose);
          if (res && res.hit) {
            e.hp -= bl.dmg;
            e.hitFlash = 0.14;
            emitParticleBurst(particles, { origin: [bl.x, bl.y, bl.z], count: 10, speedMin: 5, speedMax: 14, colorStart: [1, 0.78, 0.3], colorEnd: [1, 0.25, 0.1], lifeMin: 0.18, lifeMax: 0.38, sizeMin: 0.12, sizeMax: 0.26 });
            if (e.hp <= 0) {
              state.kills++;
              state.combo = Math.min(12, state.combo + 1);
              state.maxCombo = Math.max(state.maxCombo, state.combo);
              state.score += 200 * state.combo;
              state.styleScore += 14 + state.combo;
              state.hitStop = 0.025;
              state.shake = Math.max(state.shake, 0.28);
              spawnShatterShards(e.x, e.y, e.z, 14, 18, 1.05);
              emitParticleBurst(particles, { origin: [e.x, e.y, e.z], count: 32, speedMin: 6, speedMax: 22, colorStart: [1, 0.85, 0.35], colorEnd: [1, 0.2, 0.08], lifeMin: 0.28, lifeMax: 0.65, sizeMin: 0.22, sizeMax: 0.56 });
              state.enemies.splice(j, 1);
              pushEvent('kill', { kills: state.kills, score: state.score, combo: state.combo });
            }
            hitSomething = true;
            break;
          }
        }
        if (!hitSomething && state.boss.active) {
          const b = state.boss;
          for (const pyObj of b.pylons) {
            if (pyObj.broken) continue;
            const res = testSphereSphere(0.75, bPose, 1.75, pyObj.pose);
            if (res && res.hit) {
              pyObj.hp = Math.max(0, pyObj.hp - bl.dmg);
              pyObj.hitFlash = 0.14;
              emitParticleBurst(particles, { origin: [bl.x, bl.y, bl.z], count: 12, speedMin: 5, speedMax: 15, colorStart: [0.35, 0.95, 1], colorEnd: [1, 0.4, 0.1], lifeMin: 0.2, lifeMax: 0.42, sizeMin: 0.14, sizeMax: 0.3 });
              if (pyObj.hp <= 0) {
                pyObj.broken = true;
                state.score += 600 * state.combo;
                state.styleScore += 28;
                state.hitStop = 0.04;
                state.shake = Math.max(state.shake, 0.52);
                spawnShatterShards(pyObj.x, pyObj.y, pyObj.z, 26, 20, 1.25);
                emitParticleBurst(particles, { origin: [pyObj.x, pyObj.y, pyObj.z], count: 42, speedMin: 8, speedMax: 24, colorStart: [1, 0.82, 0.3], colorEnd: [1, 0.18, 0.06], lifeMin: 0.35, lifeMax: 0.8, sizeMin: 0.25, sizeMax: 0.65 });
                pushEvent('pylon_break', { id: pyObj.id });
              }
              hitSomething = true;
              break;
            }
          }
          if (!hitSomething) {
            const res = testSphereSphere(0.75, bPose, 3.1, b.pose);
            if (res && res.hit) {
              const effDmg = b.shieldUp ? Math.max(4, Math.round(bl.dmg * 0.32)) : bl.dmg * 2.2;
              b.hp = Math.max(0, b.hp - effDmg);
              b.hitFlash = 0.12;
              state.score += Math.round(effDmg * 2);
              emitParticleBurst(particles, { origin: [bl.x, bl.y, bl.z], count: 8, speedMin: 4, speedMax: 12, colorStart: b.shieldUp ? [0.3, 0.9, 1] : [1, 0.72, 0.22], colorEnd: [1, 0.2, 0.08], lifeMin: 0.15, lifeMax: 0.35, sizeMin: 0.14, sizeMax: 0.3 });
              if (b.hp <= 0) {
                b.active = false;
                state.hitStop = 0.05;
                state.shake = 0.85;
                spawnShatterShards(b.x, b.y, b.z, 84, 28, 1.65);
                emitParticleBurst(particles, { origin: [b.x, b.y, b.z], count: 96, speedMin: 10, speedMax: 32, colorStart: [1, 0.95, 0.5], colorEnd: [1, 0.2, 0.05], lifeMin: 0.4, lifeMax: 1.2, sizeMin: 0.3, sizeMax: 0.95 });
                finalizeRun(true);
              }
              hitSomething = true;
            }
          }
        }
      } else if (active) {
        const res = testSphereSphere(0.65, bPose, 1.15, p.pose);
        if (res && res.hit) {
          damagePlayer(bl.dmg);
          hitSomething = true;
        }
      }

      if (hitSomething) state.bolts.splice(i, 1);
    }

    // Record player SE(3) pose @ 20 Hz for instant VKP1 replay (guard live phase after finalizeRun)
    if ((state.phase === 'play' || state.phase === 'boss') && p.alive) {
      state.replay.accum += safeDt;
      const interval = 1 / REPLAY_SAMPLE_HZ;
      if (state.replay.accum >= interval && state.replay.samples.length < REPLAY_MAX_SAMPLES) {
        state.replay.accum -= interval;
        state.replay.samples.push(new Float64Array(p.pose));
      }
    }

    // Dynamic chase camera with subtle banking follow & screen shake
    const sx = state.shake > 0 ? (rng() - 0.5) * state.shake * 0.9 : 0;
    const sy = state.shake > 0 ? (rng() - 0.5) * state.shake * 0.9 : 0;
    const camZ = p.boostTimer > 0 ? 11.4 : 10.2;
    const targetFov = p.boostTimer > 0 ? 70 : (state.phase === 'boss' ? 62 : 57);
    state.camera.eye = [p.x * 0.62 + sx, p.y * 0.55 + 2.85 + sy, camZ];
    state.camera.target = [p.x * 0.45, p.y * 0.42 + 0.35, -24];
    state.camera.fovDeg += (targetFov - state.camera.fovDeg) * (1 - Math.exp(-safeDt * 8));

    particleCount = stepParticleSystem(particles, safeDt, { gravity: [0, 0, 0], drag: 0.94, time: state.time });
    latestSwarmView = updateSwarm(safeDt);
    return getFrameState();
  }

  function getFrameState() {
    const lights = [];
    if (state.player.alive) {
      lights.push({ pos: [state.player.x, state.player.y, state.player.z + 1.8], col: [0.35, 1.4, 2.2], rad: 16 });
    }
    if (state.boss.active) {
      lights.push({ pos: [state.boss.x, state.boss.y, state.boss.z + 3], col: [2.8, 0.85, 0.35], rad: 38 });
    }
    for (let i = 0; i < state.gates.length && lights.length < 5; i++) {
      const g = state.gates[i];
      if (!g.passed && g.z < 4 && g.z > -48) {
        lights.push({ pos: [g.x, g.y, g.z], col: [0.35, 1.5, 2.0], rad: 22 });
      }
    }
    for (let i = 0; i < state.bolts.length && lights.length < 6; i++) {
      const bl = state.bolts[i];
      lights.push({ pos: [bl.x, bl.y, bl.z], col: bl.fromPlayer ? [0.4, 1.6, 2.4] : [2.4, 0.5, 0.2], rad: 12 });
    }

    return {
      time: state.time,
      phase: state.phase,
      camera: state.camera,
      player: state.player,
      gates: state.gates,
      enemies: state.enemies,
      bolts: state.bolts,
      arches: state.arches,
      boss: state.boss,
      lights,
      swarm: { count: SWARM_COUNT, data: latestSwarmView },
      particles: { count: particleCount, data: particles.packed },
      boostFactor: state.player.boostTimer > 0 ? Math.min(1, state.player.boostTimer / 0.4) : 0,
      bossFactor: state.boss.active ? 1 : 0,
      damageFlash: state.damageFlash,
      exposure: state.phase === 'boss' ? 1.08 : 1.04,
    };
  }

  function startReplay() {
    if (!state.replay.decoded || state.replay.decoded.count < 2) return false;
    state.phase = 'replay';
    state.replay.playhead = 0;
    return true;
  }

  function consumeEvents() {
    if (state.events.length === 0) return [];
    const out = state.events.slice();
    state.events.length = 0;
    return out;
  }

  function getTelemetry() {
    const rankInfo = evalStyleRank(state.styleScore);
    return {
      phase: state.phase,
      score: Math.round(state.score),
      rank: rankInfo.rank,
      styleScore: state.styleScore,
      combo: state.combo,
      maxCombo: state.maxCombo,
      kills: state.kills,
      gatesPassed: state.gatesPassed,
      hull: Math.round(state.player.hull),
      boostEnergy: Math.round(state.player.boostEnergy),
      bossActive: state.boss.active,
      bossHp: state.boss.active ? Math.round(state.boss.hp) : 0,
      bossMaxHp: state.boss.maxHp,
      bossPylonsAlive: state.boss.pylons.filter((x) => !x.broken).length,
      swarmCount: SWARM_COUNT,
      xlSimd: xlInfo.xlSimd,
      xlWasmBytes: xlInfo.wasmBytes,
      xlKernelUs: Number(state.xlKernelUs.toFixed(1)),
      vaektorWasmBytes: vaektorCore ? vaektorCore.bytes : 0,
      vkp1Frames: state.replay.samples.length,
      vkp1RawBytes: state.replay.rawBytes,
      vkp1EncodedBytes: state.replay.encodedBytes,
      vkp1Ratio: Number(state.replay.ratio.toFixed(2)),
      receiptSha256: state.receipt ? state.receipt.receiptSha256 : null,
      runTime: Number(state.runTime.toFixed(2)),
    };
  }

  function setPhase(ph) {
    if (ph === 'boss') {
      reset('boss');
    } else if (ph === 'victory') {
      if (state.replay.samples.length < 4) {
        for (let i = 0; i < 40; i++) {
          const p7 = new Float64Array(7);
          jsSe3Exp(Math.sin(i * 0.25) * 4, Math.cos(i * 0.2) * 2, 0, 0.05, 0, Math.sin(i * 0.25) * -0.4, p7);
          state.replay.samples.push(p7);
        }
      }
      state.kills = Math.max(state.kills, 12);
      state.gatesPassed = Math.max(state.gatesPassed, 6);
      state.maxCombo = Math.max(state.maxCombo, 6);
      state.score = Math.max(state.score, 6400);
      state.styleScore = Math.max(state.styleScore, 145);
      finalizeRun(true);
    } else if (ph === 'gameover') {
      finalizeRun(false);
    } else if (ph === 'replay') {
      startReplay();
    } else {
      reset(ph);
    }
  }

  // Initialize deterministic starting scene
  reset('title');

  return {
    step,
    reset,
    start: () => reset('play'),
    setPhase,
    startReplay,
    consumeEvents,
    getFrameState,
    getTelemetry,
    getReceipt: () => state.receipt,
    getReplay: () => state.replay.encoded,
    _state: state,
  };
}
