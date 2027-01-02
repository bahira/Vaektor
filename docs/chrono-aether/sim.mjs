// CHRONO AETHER — Pure Node + Browser Simulation Core
// Powered by VÆKTOR v3.13.0:
//   - vaektor.wasm (FP64 SE(3) exp/log) + vaektor-xl-simd.wasm (2,048 zero-copy Pyrefly/spell swarm)
//   - world-graph.mjs (4 interconnected time eras)
//   - camera-director.mjs (SE(3) B-spline sweeps & CinemaScope cutscenes)
//   - skeletal-rig.mjs (articulated SE(3) FK hero rigs)
//   - rpg-systems.mjs (breakable boss parts, D->SSS Style Rank, evolving Gunblade WXP)
//   - vkp1-codec.mjs (compressed battle replay)
//   - ed25519-receipt.mjs (RFC 8032 Ed25519 signed victory chronicle receipt!)

import { loadXlSimd } from '../engine/xl-simd.mjs';
import { loadChronoXl, stepChronoSwarmJS } from '../engine/chrono-xl.mjs';
import { createWorldSpec, sampleBiomeAt, clampToWalkable } from '../engine/world-graph.mjs';
import { lookAtPose, evalSE3CameraSpline, createShotTrack, evalCutsceneDirector } from '../engine/camera-director.mjs';
import { createSkeleton, evaluateRig } from '../engine/skeletal-rig.mjs';
import {
  createSpringDamperSE3,
  stepSpringDamperSE3,
  applyHitstopAndTimeScale,
} from '../engine/anim-graph.mjs';
import { minimumJerkSE3 } from '../engine/se3-control.mjs';
import {
  createTargetParts,
  resolveTacticalStrike,
  evalStyleRank,
  evalWeaponProgression,
  createQuestState,
  applyQuestEvent,
} from '../engine/rpg-systems.mjs';
import { encodeVkp1Replay, decodeVkp1Replay } from '../engine/vkp1-codec.mjs';
import { sha256Hex, signSe3Receipt, verifySe3Receipt } from '../engine/ed25519-receipt.mjs';
import {
  createDestructibleWorld,
  hitDestructible,
  stepDestruction,
  getActiveDestructibleObstacles,
} from './destruction.mjs';
import {
  ERA_ORDER,
  ERAS,
  RUIN_PHASE_PALETTE,
  ELEMENT_RGB,
  MATERIA_CATALOG,
  JUNCTION_SPELLS,
  ESPER_CATALOG,
  SPHERE_GRID_NODES,
  HERO_TEMPLATES,
  DUAL_TECHS,
  TRIPLE_TECHS,
  ATE_EVENTS,
  NPCS_BY_ERA,
  INTERACTABLES_BY_ERA,
  ENCOUNTERS,
  ZONES,
  SKY_ISLANDS,
  SKY_DISCOVERIES,
  WORLD_LIMIT,
  WORLD_ROUTES,
  sampleWorldHeight,
  MAIN_CHAPTERS,
  SIDE_QUESTS,
  CUTSCENES,
} from './story-data.mjs';
import {
  STATUS_EFFECTS,
  NEGATIVE_STATUS_IDS,
  ITEMS_CATALOG,
  MATERIALS_CATALOG,
  EQUIPMENT_CATALOG,
  STARTER_HERO_EQUIPMENT,
  FORGE_RECIPES,
  BESTIARY_CATALOG,
  resolveBestiaryId,
  CAMP_SCENES,
  ENDINGS_CATALOG,
} from './rpg-catalog.mjs';

const ERA_PRIMARY_ZONE = Object.freeze({
  '1000': 'zeal_plaza',
  '600': 'mist_village',
  '1999': 'midgar_slums',
  'inf': 'end_of_time',
});
const CHAPTER_NUMBER_BY_ID = Object.freeze(
  Object.fromEntries(MAIN_CHAPTERS.map((c) => [c.id, c.number]))
);
const SKY_LIMIT = WORLD_LIMIT;
const SKY_MAX_SPEED = 24.0;
const SKY_TURBO_SPEED = 36.0;
const SKY_FOOT_SPEED = 8.4;
const SKY_FOOT_SPRINT = 13.0;
const SKY_ACCEL = 32.0;
const SKY_DRAG = 3.2;
const SKY_DOCK_RADIUS = 11.5;
const ZONE_EXIT_RADIUS = 2.8;
const ZONE_INTERACT_RADIUS = 2.9;
const ZONE_CHEST_TOTAL = 14;
const HURT_VOICE_COOLDOWN = 2.5;

const MAX_SWARM_COUNT = 2048;
const MIN_SWARM_COUNT = 256;
const SWARM_COUNT = MAX_SWARM_COUNT;
const INV_TWO_PI = 1 / (Math.PI * 2);
const TWO_PI = Math.PI * 2;
const PI = Math.PI;
const HALF_PI = Math.PI * 0.5;
const FAST_SIN_B = 4 / Math.PI;
const FAST_SIN_C = -4 / (Math.PI * Math.PI);
const FAST_SIN_P = 0.225;
const INV_9_5 = 1 / 9.5;
const INV_5_8 = 1 / 5.8;
const CHRONICLE_SAVE_KEY = 'chrono_aether_chronicle_v1';
const REPLAY_FRAME_DURATION = 0.55;
const VALID_ELEMENTS = new Set(['fire', 'ice', 'lightning', 'holy', 'chrono', 'aether']);
const WALK_CLAMP_OPTS = { radius: 0.8 };
const SPHERE_GRID_BY_ID = new Map(SPHERE_GRID_NODES.map((n) => [n.id, n]));
const jsPackTmp = new Float64Array(7);
const PARRY_DURATION = 0.9;
const LIMIT_READY_COOLDOWN = 4.0;
const RIPPLE_CAP = 16;
const CAM_TELEPORT_SNAP_DIST = 12.0;
const CAM_EXPLORE_SPRING_OPTS = Object.freeze({ stiffness: 110, damping: 21.0 });
const CAM_SKY_SPRING_OPTS = Object.freeze({ stiffness: 72, damping: 17.0 });

// Branchless fast sin (max error < 0.0011) for zero-libm 2048-particle swarm updates
function fastSin(x) {
  let t = x - Math.floor((x + PI) * INV_TWO_PI) * TWO_PI;
  let y = FAST_SIN_B * t + FAST_SIN_C * t * (t < 0 ? -t : t);
  return FAST_SIN_P * (y * (y < 0 ? -y : y) - y) + y;
}

const STARTER_INVENTORY = Object.freeze({
  potion: 5,
  hi_potion: 2,
  ether: 2,
  phoenix_down: 2,
  remedy: 1,
  elixir: 1,
});

const STARTER_MATERIALS = Object.freeze({
  aether_shard: 2,
  magitek_core: 1,
  chrono_brass: 2,
  fayth_tear: 1,
  void_ember: 0,
});

const FALLBACK_OMEGA_ENCOUNTER = Object.freeze({
  id: 'omega_sentinel',
  name: 'Omega Sentinel EX',
  era: 'inf',
  isBoss: true,
  isSuperboss: true,
  xp: 2400,
  wxp: 500,
  sphereGain: 8,
  enemies: [
    {
      id: 'omega_sentinel',
      kind: 'boss',
      enemyActor: 'sentinel',
      name: 'OMEGA SENTINEL EX',
      title: 'Timeless Superboss',
      maxHp: 14000,
      str: 68,
      def: 26,
      spd: 36,
      weak: 'chrono',
      drawSpell: 'ultima',
      x: 0.0,
      z: -4.2,
      scale: 1.5,
      parts: [
        { id: 'omega_core', name: 'Aether Reactor Core', hpPct: 0.24, hitBase: 88, critBase: 20, dmgMul: 1.35, effect: 'Disables Wave Cannon', offset: [0.0, 2.8, 0.2] },
        { id: 'omega_shield', name: 'Chrono Barrier Ring', hpPct: 0.22, hitBase: 90, critBase: 18, dmgMul: 1.25, effect: 'Lowers barrier DEF', offset: [-3.0, 2.4, -0.3] },
        { id: 'omega_cannon', name: 'Void Particle Cannon', hpPct: 0.20, hitBase: 86, critBase: 22, dmgMul: 1.3, effect: 'Stops Omega Flare', offset: [3.0, 2.4, -0.3] },
      ],
    },
  ],
});

function createInitialBestiary() {
  const b = {};
  for (const id of Object.keys(BESTIARY_CATALOG)) {
    b[id] = { seen: false, defeated: 0, scanned: false };
  }
  return b;
}

function createInitialHeroEquipment() {
  return {
    cael: { ...STARTER_HERO_EQUIPMENT.cael },
    lyra: { ...STARTER_HERO_EQUIPMENT.lyra },
    vivi: { ...STARTER_HERO_EQUIPMENT.vivi },
    garnet: { ...STARTER_HERO_EQUIPMENT.garnet },
  };
}

function createStarterOwnedEquipment() {
  const set = new Set();
  for (const slots of Object.values(STARTER_HERO_EQUIPMENT)) {
    if (slots.weapon) set.add(slots.weapon);
    if (slots.armor) set.add(slots.armor);
    if (slots.accessory) set.add(slots.accessory);
  }
  return set;
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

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
    const sh = Math.sin(half), ch = Math.cos(half);
    const inv = 1 / th, inv2 = inv * inv;
    hs = sh * inv; cw = ch;
    B = (2 * sh * sh) * inv2;
    C = (th - 2 * sh * ch) * (inv2 * inv);
  }
  const cx1 = py * rz - pz * ry, cy1 = pz * rx - px * rz, cz1 = px * ry - py * rx;
  const cx2 = py * cz1 - pz * cy1, cy2 = pz * cx1 - px * cz1, cz2 = px * cy1 - py * cx1;
  out7[0] = cw; out7[1] = px * hs; out7[2] = py * hs; out7[3] = pz * hs;
  out7[4] = rx + B * cx1 + C * cx2;
  out7[5] = ry + B * cy1 + C * cy2;
  out7[6] = rz + B * cz1 + C * cz2;
  return out7;
}

function jsPack32(twists, scales, out, count) {
  const tmp = jsPackTmp;
  for (let i = 0; i < count; i++) {
    const ti = i * 6;
    jsSe3Exp(twists[ti], twists[ti + 1], twists[ti + 2], twists[ti + 3], twists[ti + 4], twists[ti + 5], tmp);
    const oi = i * 8;
    out[oi] = tmp[1]; out[oi + 1] = tmp[2]; out[oi + 2] = tmp[3]; out[oi + 3] = tmp[0];
    out[oi + 4] = tmp[4]; out[oi + 5] = tmp[5]; out[oi + 6] = tmp[6]; out[oi + 7] = scales[i];
  }
  return out.subarray(0, count * 8);
}

// Inverse left-Jacobian mapping so exp(rho, phi) places each Pyrefly/shard at exact (tx, ty, tz)
function writeTwistExact(twists, i, tx, ty, tz, px, py, pz) {
  const th2 = px * px + py * py + pz * pz;
  const th = Math.sqrt(th2);
  let D;
  if (th < 1e-3) {
    D = 1 / 12 + th2 / 720;
  } else {
    const half = th * 0.5;
    const sh = Math.sin(half);
    D = Math.abs(sh) < 1e-5 ? (1 / 12) : (1 - (th * Math.cos(half)) / (2 * sh)) / th2;
  }
  const cx1 = py * tz - pz * ty, cy1 = pz * tx - px * tz, cz1 = px * ty - py * tx;
  const cx2 = py * cz1 - pz * cy1, cy2 = pz * cx1 - px * cz1, cz2 = px * cy1 - py * cx1;
  const o = i * 6;
  twists[o] = tx - 0.5 * cx1 + D * cx2;
  twists[o + 1] = ty - 0.5 * cy1 + D * cy2;
  twists[o + 2] = tz - 0.5 * cz1 + D * cz2;
  twists[o + 3] = px; twists[o + 4] = py; twists[o + 5] = pz;
}

// Zero-allocation canonical camera pose builders & exact SE(3) geodesic spline helpers
function canonQuatInto(w, x, y, z, out, oo) {
  const n = Math.hypot(w, x, y, z);
  if (!(n > 1e-15) || !Number.isFinite(n)) {
    out[oo] = 1; out[oo + 1] = 0; out[oo + 2] = 0; out[oo + 3] = 0;
    return;
  }
  const inv = 1 / n;
  w *= inv; x *= inv; y *= inv; z *= inv;
  if (w < 0 || (w === 0 && (x < 0 || (x === 0 && (y < 0 || (y === 0 && z < 0)))))) {
    w = -w; x = -x; y = -y; z = -z;
  }
  out[oo] = w === 0 ? 0 : w;
  out[oo + 1] = x === 0 ? 0 : x;
  out[oo + 2] = y === 0 ? 0 : y;
  out[oo + 3] = z === 0 ? 0 : z;
}

function lookAtPoseInto(ex, ey, ez, tx, ty, tz, out) {
  let zx = ex - tx, zy = ey - ty, zz = ez - tz;
  let zl = Math.hypot(zx, zy, zz);
  if (!(zl > 1e-12) || !Number.isFinite(zl)) { zx = 0; zy = 0; zz = 1; zl = 1; }
  const invZ = 1 / zl;
  zx *= invZ; zy *= invZ; zz *= invZ;

  // up = (0, 1, 0): up x z = (zz, 0, -zx)
  let xx = zz, xy = 0, xz = -zx;
  let xl = Math.hypot(xx, xy, xz);
  if (xl < 1e-8) {
    // Collinear up vector guard matching camera-director.mjs
    if (Math.abs(zz) < 0.9) {
      // (0, 0, -1) x z = (zy, -zx, 0)
      xx = zy; xy = -zx; xz = 0;
    } else {
      // (1, 0, 0) x z = (0, -zz, zy)
      xx = 0; xy = -zz; xz = zy;
    }
    xl = Math.hypot(xx, xy, xz) || 1;
  }
  const invX = 1 / xl;
  xx *= invX; xy *= invX; xz *= invX;

  // yAxis = z x xAxis
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  const m00 = xx, m01 = yx, m02 = zx;
  const m10 = xy, m11 = yy, m12 = zy;
  const m20 = xz, m21 = yz, m22 = zz;
  const trace = m00 + m11 + m22;
  let qw, qx, qy, qz;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1.0);
    qw = 0.25 / s; qx = (m21 - m12) * s; qy = (m02 - m20) * s; qz = (m10 - m01) * s;
  } else if (m00 > m11 && m00 > m22) {
    const s = 2.0 * Math.sqrt(1.0 + m00 - m11 - m22);
    qw = (m21 - m12) / s; qx = 0.25 * s; qy = (m01 + m10) / s; qz = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = 2.0 * Math.sqrt(1.0 + m11 - m00 - m22);
    qw = (m02 - m20) / s; qx = (m01 + m10) / s; qy = 0.25 * s; qz = (m12 + m21) / s;
  } else {
    const s = 2.0 * Math.sqrt(1.0 + m22 - m00 - m11);
    qw = (m10 - m01) / s; qx = (m02 + m20) / s; qy = (m12 + m21) / s; qz = 0.25 * s;
  }
  canonQuatInto(qw, qx, qy, qz, out, 0);
  out[4] = ex; out[5] = ey; out[6] = ez;
  return out;
}

function se3Spline2Into(p0, p0Off, p1, p1Off, u, out, relBuf, xiBuf, expBuf, tmpBuf) {
  if (u <= 0) {
    canonQuatInto(p0[p0Off], p0[p0Off + 1], p0[p0Off + 2], p0[p0Off + 3], out, 0);
    out[4] = p0[p0Off + 4]; out[5] = p0[p0Off + 5]; out[6] = p0[p0Off + 6];
    return out;
  }
  if (u >= 1) {
    canonQuatInto(p1[p1Off], p1[p1Off + 1], p1[p1Off + 2], p1[p1Off + 3], out, 0);
    out[4] = p1[p1Off + 4]; out[5] = p1[p1Off + 5]; out[6] = p1[p1Off + 6];
    return out;
  }

  // Exact Kim-Kim-Shin 2-pose cubic B-spline weight: b2 = (1 + 3u + 3u^2 - 2u^3) / 6
  const u2 = u * u;
  const b2 = (1 + 3 * u + 3 * u2 - 2 * u2 * u) / 6;

  // Normalize p0 into tmpBuf
  canonQuatInto(p0[p0Off], p0[p0Off + 1], p0[p0Off + 2], p0[p0Off + 3], tmpBuf, 0);
  const p0w = tmpBuf[0], p0x = tmpBuf[1], p0y = tmpBuf[2], p0z = tmpBuf[3];
  const p0tx = p0[p0Off + 4], p0ty = p0[p0Off + 5], p0tz = p0[p0Off + 6];

  // p0^-1 rotation is (p0w, -p0x, -p0y, -p0z)
  const iw = p0w, ix = -p0x, iy = -p0y, iz = -p0z;
  const p1w = p1[p1Off], p1x = p1[p1Off + 1], p1y = p1[p1Off + 2], p1z = p1[p1Off + 3];

  // rel = p0^-1 * p1
  const rw = iw * p1w - ix * p1x - iy * p1y - iz * p1z;
  const rx = iw * p1x + ix * p1w + iy * p1z - iz * p1y;
  const ry = iw * p1y - ix * p1z + iy * p1w + iz * p1x;
  const rz = iw * p1z + ix * p1y - iy * p1x + iz * p1w;
  canonQuatInto(rw, rx, ry, rz, relBuf, 0);

  // Translation delta rotated by p0^-1
  const dx = p1[p1Off + 4] - p0tx, dy = p1[p1Off + 5] - p0ty, dz = p1[p1Off + 6] - p0tz;
  const qx2 = 2 * (iy * dz - iz * dy);
  const qy2 = 2 * (iz * dx - ix * dz);
  const qz2 = 2 * (ix * dy - iy * dx);
  const rtx = dx + iw * qx2 + (iy * qz2 - iz * qy2);
  const rty = dy + iw * qy2 + (iz * qx2 - ix * qz2);
  const rtz = dz + iw * qz2 + (ix * qy2 - iy * qx2);

  // xi = b2 * log(rel)
  const lw = relBuf[0], lx = relBuf[1], ly = relBuf[2], lz = relBuf[3];
  const lv = Math.hypot(lx, ly, lz);
  const th = 2 * Math.atan2(lv, lw);
  let wx, wy, wz;
  if (lv < 1e-8) {
    const k = 2 - (lv * lv) / 3;
    wx = lx * k; wy = ly * k; wz = lz * k;
  } else {
    const k = th / lv;
    wx = lx * k; wy = ly * k; wz = lz * k;
  }
  const th2 = th * th;
  const invC = th < 1e-5
    ? (1 / 12 + th2 / 720 + (th2 * th2) / 30240)
    : (1 - (th * Math.cos(th * 0.5)) / (2 * Math.sin(th * 0.5))) / th2;
  const c1x = wy * rtz - wz * rty, c1y = wz * rtx - wx * rtz, c1z = wx * rty - wy * rtx;
  const c2x = wy * c1z - wz * c1y, c2y = wz * c1x - wx * c1z, c2z = wx * c1y - wy * c1x;
  xiBuf[0] = (rtx - 0.5 * c1x + invC * c2x) * b2;
  xiBuf[1] = (rty - 0.5 * c1y + invC * c2y) * b2;
  xiBuf[2] = (rtz - 0.5 * c1z + invC * c2z) * b2;
  xiBuf[3] = wx * b2; xiBuf[4] = wy * b2; xiBuf[5] = wz * b2;

  // expBuf = exp(xi)
  jsSe3Exp(xiBuf[0], xiBuf[1], xiBuf[2], xiBuf[3], xiBuf[4], xiBuf[5], expBuf);
  canonQuatInto(expBuf[0], expBuf[1], expBuf[2], expBuf[3], expBuf, 0);

  // out = p0 * expBuf (safe when out === p0)
  const ew = expBuf[0], ex = expBuf[1], ey = expBuf[2], ez = expBuf[3];
  const etx = expBuf[4], ety = expBuf[5], etz = expBuf[6];
  const otx2 = 2 * (p0y * etz - p0z * ety);
  const oty2 = 2 * (p0z * etx - p0x * etz);
  const otz2 = 2 * (p0x * ety - p0y * etx);
  const fw = p0w * ew - p0x * ex - p0y * ey - p0z * ez;
  const fx = p0w * ex + p0x * ew + p0y * ez - p0z * ey;
  const fy = p0w * ey - p0x * ez + p0y * ew + p0z * ex;
  const fz = p0w * ez + p0x * ey - p0y * ex + p0z * ew;
  canonQuatInto(fw, fx, fy, fz, out, 0);
  out[4] = p0tx + etx + p0w * otx2 + (p0y * otz2 - p0z * oty2);
  out[5] = p0ty + ety + p0w * oty2 + (p0z * otx2 - p0x * otz2);
  out[6] = p0tz + etz + p0w * otz2 + (p0x * oty2 - p0y * otx2);
  return out;
}

function buildHeroSkeleton() {
  return createSkeleton([
    { name: 'root', parent: -1, restPose: [1, 0, 0, 0, 0, 0.92, 0] },
    { name: 'torso', parent: 0, restPose: [1, 0, 0, 0, 0, 0.14, 0] },
    { name: 'head', parent: 1, restPose: [1, 0, 0, 0, 0, 0.62, 0] },
    { name: 'arm_l', parent: 1, restPose: [1, 0, 0, 0, -0.34, 0.34, 0] },
    { name: 'arm_r', parent: 1, restPose: [1, 0, 0, 0, 0.34, 0.34, 0] },
    { name: 'leg_l', parent: 0, restPose: [1, 0, 0, 0, -0.15, -0.02, 0] },
    { name: 'leg_r', parent: 0, restPose: [1, 0, 0, 0, 0.15, -0.02, 0] },
  ]);
}

function createDioramaWorld() {
  return createWorldSpec({
    bounds: { minX: -12.6, maxX: 12.6, minZ: -11.4, maxZ: 11.4 },
    biomes: [
      { id: 'sanctuary', name: 'Sanctuary Courtyard', climate: 'temperate', surface: 'stone', rect: [-14, 14, -14, 14], priority: 1, baseHeight: 0 },
    ],
    hillAmp: 0,
  });
}

function makeInitialHero(tpl) {
  return {
    id: tpl.id,
    name: tpl.name,
    title: tpl.title,
    lineage: tpl.lineage,
    accent: tpl.accent,
    cloakColor: tpl.cloakColor.slice(),
    armorColor: tpl.armorColor.slice(),
    hairColor: tpl.hairColor.slice(),
    weaponType: tpl.weaponType,
    baseStats: { ...tpl.baseStats },
    hp: tpl.baseStats.maxHp,
    mp: tpl.baseStats.maxMp,
    limit: 35,
    hasted: false,
    slowed: false,
    materia: tpl.defaultMateria.slice(), // [magicId, supportId] linked pair
    esper: tpl.defaultEsper,
    junction: { ...tpl.defaultJunction },
    skills: tpl.skills.slice(),
    wxp: 0,
    ct: 20,
    atkAnim: 0,
    hurtAnim: 0,
    statuses: {},
    bonus: { str: 0, mag: 0, vit: 0, spd: 0, maxHp: 0, maxMp: 0 },
  };
}

function normalizeRngSeed(seed) {
  if (seed === undefined || seed === null) return null;
  const n = Number(seed);
  if (Number.isFinite(n)) return (n >>> 0) || 0xC4EA37E1;
  const s = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 0xC4EA37E1;
}

function randomSeedHex32() {
  const bytes = new Uint8Array(32);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback when Web Crypto is unavailable (self-attested client receipt only).
  let s = (Date.now() ^ (performance?.now?.() * 1000 || 0) ^ 0x9E3779B9) >>> 0;
  for (let i = 0; i < 32; i++) {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    bytes[i] = ((t ^ (t >>> 14)) >>> 0) & 0xff;
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function createChronoSim(opts = {}) {
  const initialExplicitSeed = normalizeRngSeed(opts.seed);
  let rngSeed = initialExplicitSeed !== null
    ? initialExplicitSeed
    : (globalThis.crypto?.getRandomValues ? (globalThis.crypto.getRandomValues(new Uint32Array(1))[0] || 0xC4EA37E1) : 0xC4EA37E1);
  let rngState = rngSeed;
  const resetRng = (nextSeed = null) => {
    const norm = normalizeRngSeed(nextSeed);
    if (norm !== null) rngSeed = norm;
    else if (initialExplicitSeed !== null) rngSeed = initialExplicitSeed;
    rngState = rngSeed >>> 0;
    if (typeof state !== 'undefined' && state) state.rngSeed = rngSeed;
  };
  const nextRand = () => {
    rngState = (rngState + 0x6D2B79F5) >>> 0;
    let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  let vaektorExports = null;
  let xlBatch = null;
  let usingVaektorWasm = false;
  let usingXlSimd = false;

  try {
    let vBytes = opts.vaektorWasmBytes || null;
    if (!vBytes && opts.wasmUrl && typeof fetch === 'function') {
      const res = await fetch(opts.wasmUrl);
      if (res.ok) vBytes = new Uint8Array(await res.arrayBuffer());
    }
    if (vBytes) {
      const { instance } = await WebAssembly.instantiate(vBytes, {});
      vaektorExports = instance.exports;
      usingVaektorWasm = typeof vaektorExports.vaektor_se3_exp === 'function';
    }
  } catch { /* fallback to pure FP64 JS */ }

  let chronoXl = null;
  let chronoArenas = null;
  let usingChronoXl = false;

  try {
    const cxlSrc = opts.chronoXlWasmBytes || opts.chronoXlWasmUrl;
    if (cxlSrc) {
      chronoXl = await loadChronoXl(cxlSrc);
      chronoArenas = chronoXl.createArenas(MAX_SWARM_COUNT, 256);
      usingChronoXl = true;
    }
  } catch { /* fallback to xl-simd or JS */ }

  try {
    const xlSrc = opts.xlWasmBytes || opts.xlWasmUrl;
    if (xlSrc && !usingChronoXl) {
      const xl = await loadXlSimd(xlSrc);
      xlBatch = xl.createSwarmBatch(SWARM_COUNT);
      usingXlSimd = true;
    } else if (usingChronoXl) {
      usingXlSimd = true;
    }
  } catch { /* fallback to pure JS pack32 */ }

  let activeSwarmCount = MAX_SWARM_COUNT;
  const fallbackTwists = new Float32Array(MAX_SWARM_COUNT * 6);
  const fallbackScales = new Float32Array(MAX_SWARM_COUNT);
  const fallbackOut32 = new Float32Array(MAX_SWARM_COUNT * 8);
  const fallbackSwarmParams = new Float32Array(MAX_SWARM_COUNT * 16);

  // Precomputed flat Float32Arrays for zero-alloc swarm physics
  const swarmBaseAng = new Float32Array(MAX_SWARM_COUNT);
  const swarmVortexAngSpd = new Float32Array(MAX_SWARM_COUNT);
  const swarmVortexRadBase = new Float32Array(MAX_SWARM_COUNT);
  const swarmVortexYOff = new Float32Array(MAX_SWARM_COUNT);
  const swarmVortexScale = new Float32Array(MAX_SWARM_COUNT);
  const swarmVortexPhase = new Float32Array(MAX_SWARM_COUNT);
  const swarmAmbAngSpd = new Float32Array(MAX_SWARM_COUNT);
  const swarmAmbRad = new Float32Array(MAX_SWARM_COUNT);
  const swarmAmbYOff = new Float32Array(MAX_SWARM_COUNT);
  const swarmAmbYSpd = new Float32Array(MAX_SWARM_COUNT);
  const swarmAmbScale = new Float32Array(MAX_SWARM_COUNT);
  const swarmRotSpd = new Float32Array(MAX_SWARM_COUNT);
  const swarmRotOff = new Float32Array(MAX_SWARM_COUNT);

  const swarmParamsBuf = chronoArenas ? chronoArenas.swarmParams : fallbackSwarmParams;
  for (let i = 0; i < MAX_SWARM_COUNT; i++) {
    const a = ((i * 2654435761) >>> 0) / 4294967296;
    const b = ((i * 2246822519) >>> 0) / 4294967296;
    const c = ((i * 3266489917) >>> 0) / 4294967296;
    const d = ((i * 668265263) >>> 0) / 4294967296;
    swarmBaseAng[i] = a * TWO_PI;
    swarmVortexAngSpd[i] = 4.2 + b * 2.5;
    swarmVortexRadBase[i] = 1.0 + c * 5.2;
    swarmVortexYOff[i] = b * 6.0;
    swarmVortexScale[i] = 0.55 + d * 0.95;
    swarmVortexPhase[i] = d;
    swarmAmbAngSpd[i] = 0.04 + b * 0.08;
    swarmAmbRad[i] = 2.0 + c * 18.0;
    swarmAmbYOff[i] = d * 9.5;
    swarmAmbYSpd[i] = 0.35 + b * 0.55;
    swarmAmbScale[i] = 0.20 + b * 0.42;
    swarmRotSpd[i] = 0.8 + c * 2.0;
    swarmRotOff[i] = a * 6.28;
    const po = i * 16;
    swarmParamsBuf[po] = swarmBaseAng[i];
    swarmParamsBuf[po + 1] = swarmAmbAngSpd[i];
    swarmParamsBuf[po + 2] = swarmAmbRad[i];
    swarmParamsBuf[po + 3] = swarmAmbYOff[i];
    swarmParamsBuf[po + 4] = swarmAmbYSpd[i];
    swarmParamsBuf[po + 5] = swarmAmbScale[i];
    swarmParamsBuf[po + 6] = swarmVortexAngSpd[i];
    swarmParamsBuf[po + 7] = swarmVortexRadBase[i];
    swarmParamsBuf[po + 8] = swarmVortexPhase[i];
    swarmParamsBuf[po + 9] = swarmVortexYOff[i];
    swarmParamsBuf[po + 10] = swarmVortexScale[i];
    swarmParamsBuf[po + 11] = swarmRotSpd[i];
    swarmParamsBuf[po + 12] = swarmRotOff[i];
  }

  // Pre-allocated camera & spline scratch buffers (zero per-frame GC)
  const cameraPoseBuf = lookAtPoseInto(0, 7.6, 15.6, 0, 1.4, 2.0, new Float64Array(7));
  const desiredPoseBuf = new Float64Array(7);
  const modeBlendStartBuf = new Float64Array(7);
  const cameraSpring = createSpringDamperSE3(cameraPoseBuf);
  const hitstopInputBuf = { hitstopRemaining: 0, timeScale: 1 };
  const rippleEvents = new Array(RIPPLE_CAP);
  for (let i = 0; i < RIPPLE_CAP; i++) {
    rippleEvents[i] = { u: 0.5, v: 0.5, radius: 0.05, strength: 0, kind: 'none', t: 0 };
  }
  const splineRelBuf = new Float64Array(7);
  const splineXiBuf = new Float64Array(6);
  const splineExpBuf = new Float64Array(7);
  const splineTmpBuf = new Float64Array(7);

  // Pre-allocated palette blend output buffers (zero per-frame GC)
  const _palSkyTop = [0, 0, 0];
  const _palSkyHorizon = [0, 0, 0];
  const _palSkyBottom = [0, 0, 0];
  const _palSunDir = [0, 0, 0];
  const _palSunColor = [0, 0, 0];
  const _palAmbientColor = [0, 0, 0];
  const _palFogColor = [0, 0, 0];
  const _palPyreflyColor = [0, 0, 0];
  const _palPyreflyAlt = [0, 0, 0];
  const _paletteOut = {
    skyTop: _palSkyTop,
    skyHorizon: _palSkyHorizon,
    skyBottom: _palSkyBottom,
    sunDir: _palSunDir,
    sunColor: _palSunColor,
    ambientColor: _palAmbientColor,
    fogColor: _palFogColor,
    pyreflyColor: _palPyreflyColor,
    pyreflyAlt: _palPyreflyAlt,
  };
  let _paletteEraId = null;

  // Dirty-flagged hero stats cache
  let statsVersion = 0;
  const heroStatsCache = new Map();

  const world = createDioramaWorld();
  const heroSkeleton = buildHeroSkeleton();
  const heroTwistsBuf = new Float64Array(heroSkeleton.count * 6);
  const heroRigScratchMap = new Map();
  let decodedReplayBuffer = null;
  let decodedReplayCount = 0;

  const state = {
    mode: 'title', // 'title' | 'explore' | 'sky_map' | 'battle' | 'victory' | 'defeat'
    time: 0,
    eraId: '1000',
    zoneId: 'zeal_plaza',
    shipX: -28,
    shipZ: 32,
    shipYaw: 0.72,
    shipSpeed: 0,
    shipAlt: 5.2,
    worldTravelMode: 'airship', // 'airship' | 'foot'
    parkedShipX: -28,
    parkedShipZ: 32,
    skyTarget: null,
    skyGraceTimer: 0,
    worldTraffic: WORLD_ROUTES.map((r) => ({
      ...r,
      x: r.cx + Math.cos(r.phase) * r.rx,
      z: r.cz + Math.sin(r.phase) * r.rz,
      y: r.alt,
      yaw: 0,
    })),
    discoveredLandmarks: new Set(),
    revealedLandmarks: new Set(),
    inspectedLandmarks: new Set(),
    npcRuntime: {},
    enemyRuntime: null,
    destructibles: null,
    sprinting: false,
    seenCutscenes: new Set(),
    activeCutscene: null, // { id, beats, index, onComplete }
    chapter: 1,
    sideQuests: Object.fromEntries(SIDE_QUESTS.map((q) => [q.id, 'available'])),
    bonds: { cael: 1, lyra: 1, vivi: 1, garnet: 1 },
    lastVoiceEvent: null, // { id, voiceId, speaker, jp, en, seq }
    voiceSeq: 0,
    nearbyExit: null,
    moveTarget: null,
    playerX: 0,
    playerZ: 7.2,
    playerYaw: Math.PI,
    moving: false,
    trail: [{ x: 0, z: 7.2, yaw: Math.PI }, { x: 0, z: 8.4, yaw: Math.PI }, { x: 0, z: 9.6, yaw: Math.PI }],
    heroes: HERO_TEMPLATES.map(makeInitialHero),
    activeIds: ['cael', 'lyra', 'vivi'],
    reserveId: 'garnet',
    ownedMateria: ['fire', 'blizzard', 'thunder', 'cure', 'time', 'all', 'added_cut', 'hp_absorb', 'swift_cast'],
    ownedEspers: ['ifrit', 'phoenix', 'bahamut'],
    spellStock: { fira: 18, blizzara: 14, thundara: 18, haste: 12, curaga: 16, flare: 8, ultima: 4, fulllife: 6 },
    unlockedNodes: new Set(['sg_center']),
    sphereLevels: 4,
    gp: 120,
    gil: 800,
    inventory: { ...STARTER_INVENTORY },
    ownedEquipment: createStarterOwnedEquipment(),
    heroEquipment: createInitialHeroEquipment(),
    materials: { ...STARTER_MATERIALS },
    bestiary: createInitialBestiary(),
    parryWindow: null,
    campSceneIndex: 0,
    newGamePlusCount: 0,
    endingId: null,
    styleScore: 0,
    styleRank: 'D',
    openedChests: new Set(),
    drainedPoints: new Set(),
    seenAtes: new Set(),
    defeatedEncounters: new Set(),
    pendingAte: null,
    dialogue: null,
    quest: createQuestState({
      mainStages: ['Investigate 1000 AD', 'Break 600 AD Magitek', 'Draw 1999 AD Mako', 'Vanquish Lavos-Sin'],
      sideQuests: [
        { id: 'q_ate', eventType: 'ate', need: 2, rewardWxp: 80 },
        { id: 'q_draw', eventType: 'draw', need: 2, rewardWxp: 60 },
      ],
      initialSummons: ['phoenix', 'ifrit'],
    }),
    // Battle runtime state
    battle: null,
    // Visual / CinemaScope / Trigger state
    flash: 0,
    flashColor: [1.0, 0.92, 0.65],
    traumaShake: 0,
    hitStopTimer: 0,
    hitstopRemaining: 0,
    timeScale: 1,
    cameraRecoil: 0,
    lastImpactKind: 'none',
    hitstopTotalMs: 0,
    surfaceKind: 'marble',
    dialogueGesture: { active: false, speakerId: '', mood: 'none' },
    rippleEvents,
    rippleWriteIdx: 0,
    rippleReadIdx: 0,
    rippleCount: 0,
    musicIntensity: 0.18,
    openingAssault: null,
    fieldSlashVfx: null,
    spellVortexTimer: 0,
    spellVortexColor: [1.0, 0.85, 0.35],
    lastSpellElement: null,
    wingBreakBurstTimer: 0,
    brokenWingSide: null,
    summonTimer: 0,
    summonName: null,
    cutsceneBanner: null,
    cutsceneTrack: null,
    cutsceneTime: 0,
    cameraBlend: 0,
    cameraPose: cameraPoseBuf,
    popups: [],
    replayPoses: [],
    replayBytes: null,
    replaying: false,
    replayTime: 0,
    replayPosesDecoded: 0,
    victoryReceipt: null,
    receiptValid: false,
    rngSeed,
    battleActions: [],
    events: [],
    ruinPhase: false,
    ruinMix: 0,
    weaponProgress: evalWeaponProgression(0),
    battleLog: [],
    stats: { turnsTaken: 0, crits: 0, partsBroken: 0, techsUsed: 0, maxHit: 0 },
  };

  let lastHurtVoiceTime = -10;
  let lastLimitVoiceTime = -10;
  let shopGreeted = false;
  let pendingEnemyAttack = null;
  let lastCameraMode = state.mode;
  let lastCameraZone = state.zoneId;
  let lastDialogueCamActive = false;
  let modeBlendElapsed = 0;
  let modeBlendDuration = 0.55;
  let modeBlendActive = false;
  let footstepRippleAccum = 0;
  let _lastGestureKeyCutId = null;
  let _lastGestureKeyCutIdx = -1;
  let _lastGestureKeyAteId = null;
  let _lastGestureKeyDlgSpeaker = null;
  let _lastGestureKeyDlgIdx = -1;
  let _lastSwarmOut = fallbackOut32.subarray(0, activeSwarmCount * 8);

  function snapCameraSpringTo(pose) {
    cameraSpring.pose.set(pose);
    cameraSpring.velocity.fill(0);
  }

  function ensureFiniteUnitPose(pose) {
    let w = pose[0], x = pose[1], y = pose[2], z = pose[3];
    if (!Number.isFinite(w) || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      pose[0] = 1; pose[1] = 0; pose[2] = 0; pose[3] = 0;
    } else {
      const n = Math.hypot(w, x, y, z);
      if (!(n > 1e-12) || !Number.isFinite(n)) {
        pose[0] = 1; pose[1] = 0; pose[2] = 0; pose[3] = 0;
      } else {
        const inv = 1 / n;
        pose[0] = w * inv; pose[1] = x * inv; pose[2] = y * inv; pose[3] = z * inv;
      }
    }
    if (!Number.isFinite(pose[4])) pose[4] = 0;
    if (!Number.isFinite(pose[5])) pose[5] = 0;
    if (!Number.isFinite(pose[6])) pose[6] = 0;
    return pose;
  }

  function triggerHitstop(ms, kind = 'crit', slowMoScale = 1) {
    const msClamped = clamp(Number.isFinite(ms) ? ms : 0, 0, 180);
    const sec = msClamped * 0.001;
    if (sec > state.hitstopRemaining) state.hitstopRemaining = sec;
    state.hitStopTimer = state.hitstopRemaining;
    state.hitstopTotalMs += msClamped;
    const impactKind = typeof kind === 'string' && kind ? kind : 'crit';
    state.lastImpactKind = impactKind;
    let recoilTarget;
    if (impactKind === 'stagger') recoilTarget = 0.72;
    else if (impactKind === 'limit') recoilTarget = 0.78;
    else if (impactKind === 'summon') recoilTarget = 0.82;
    else if (impactKind === 'parry') recoilTarget = 0.58;
    else if (impactKind === 'part_break') recoilTarget = 0.68;
    else if (impactKind === 'ambush') recoilTarget = 0.62;
    else if (impactKind === 'crit') recoilTarget = 0.42;
    else recoilTarget = clamp(msClamped / 140, 0.12, 0.85);
    if (recoilTarget > state.cameraRecoil) state.cameraRecoil = recoilTarget;
    const ts = clamp(Number.isFinite(slowMoScale) ? slowMoScale : 1, 0.15, 1.0);
    if (ts < state.timeScale) state.timeScale = ts;
    return { ms: msClamped, kind: impactKind, timeScale: state.timeScale };
  }

  function resetImpactState(clearTotal = false) {
    state.hitStopTimer = 0;
    state.hitstopRemaining = 0;
    state.timeScale = 1;
    state.cameraRecoil = 0;
    state.lastImpactKind = 'none';
    if (clearTotal) state.hitstopTotalMs = 0;
  }

  function pushRipple(u, v, radius = 0.06, strength = 0.55, kind = 'step') {
    const slot = state.rippleEvents[state.rippleWriteIdx];
    slot.u = clamp(Number.isFinite(u) ? u : 0.5, 0.02, 0.98);
    slot.v = clamp(Number.isFinite(v) ? v : 0.5, 0.02, 0.98);
    slot.radius = clamp(Number.isFinite(radius) ? radius : 0.06, 0.015, 0.35);
    slot.strength = clamp(Number.isFinite(strength) ? strength : 0.5, -1.5, 1.5);
    slot.kind = typeof kind === 'string' && kind ? kind : 'step';
    slot.t = state.time;
    state.rippleWriteIdx = (state.rippleWriteIdx + 1) % RIPPLE_CAP;
    if (state.rippleCount < RIPPLE_CAP) {
      state.rippleCount += 1;
    } else {
      state.rippleReadIdx = (state.rippleReadIdx + 1) % RIPPLE_CAP;
    }
  }

  function pushWorldRipple(x, z, radius, strength, kind) {
    if (state.mode === 'sky_map') {
      const inv = 1 / (SKY_LIMIT * 2);
      pushRipple((x + SKY_LIMIT) * inv, (z + SKY_LIMIT) * inv, radius, strength, kind);
      return;
    }
    const b = ZONES[state.zoneId]?.walkBounds;
    const u = b ? (x - b.xMin) / Math.max(1, b.xMax - b.xMin) : (x + 24) / 48;
    const v = b ? (z - b.zMin) / Math.max(1, b.zMax - b.zMin) : (z + 24) / 48;
    pushRipple(u, v, radius, strength, kind);
  }

  function drainRippleEvents(cb) {
    let drained = 0;
    const hasCb = typeof cb === 'function';
    while (state.rippleCount > 0) {
      const slot = state.rippleEvents[state.rippleReadIdx];
      state.rippleReadIdx = (state.rippleReadIdx + 1) % RIPPLE_CAP;
      state.rippleCount -= 1;
      drained += 1;
      if (hasCb) cb(slot);
    }
    return drained;
  }

  function computeSurfaceKind() {
    if (state.mode === 'sky_map') {
      if (state.worldTravelMode === 'airship') return 'wood';
      const h = sampleWorldHeight(state.shipX, state.shipZ);
      if (h < 0.35) return 'water';
      if (h > 4.6) return 'crystal';
      return 'grass';
    }
    if (state.mode === 'battle' || state.mode === 'victory' || state.mode === 'defeat') {
      if (state.eraId === '1999') return 'metal';
      if (state.eraId === '600') return 'grass';
      if (state.eraId === 'inf') return state.ruinPhase ? 'crystal' : 'marble';
      return 'marble';
    }
    const zId = state.zoneId;
    const x = state.playerX;
    const z = state.playerZ;
    if (zId === 'epoch_deck') return 'wood';
    if (zId === 'zeal_plaza') {
      if (Math.hypot(x, z + 1.0) < 4.6) return 'water';
      if (Math.hypot(Math.abs(x) - 7.5, z + 13.2) < 3.2) return 'crystal';
      if (Math.abs(Math.abs(x) - 14.2) < 2.6 && Math.abs(z) < 2.2) return 'wood';
      return 'marble';
    }
    if (zId === 'mist_village') {
      if (Math.abs(x) <= 4.2 && Math.abs(z + 1.5) < 2.6) return 'wood';
      if (Math.abs(z + 1.5) < 4.2 && Math.abs(x) > 4.2) return 'water';
      return 'grass';
    }
    if (zId === 'esper_sanctuary') {
      if (Math.hypot(x, z + 0.6) < 4.5 || Math.hypot(x, z + 4.0) < 4.2) return 'water';
      if (Math.hypot(Math.abs(x) - 11.5, z + 4.0) < 3.4 || Math.hypot(x - 11.4, z + 11.2) < 3.4 || Math.hypot(x + 12.6, z + 11.4) < 3.2) return 'crystal';
      return 'marble';
    }
    if (zId === 'midgar_slums') {
      if (Math.hypot(x - 10.0, z + 3.2) < 2.8) return 'water';
      return 'metal';
    }
    if (zId === 'mako_core') {
      if (Math.hypot(Math.abs(x) - 11.2, z + 11.6) < 3.2) return 'crystal';
      return 'metal';
    }
    if (zId === 'farplane_steps') {
      if (Math.hypot(x, z + 2.0) < 4.2) return 'water';
      if (Math.hypot(Math.abs(x) - 10.5, z + 6.5) < 3.2 || Math.hypot(Math.abs(x) - 10.5, z - 4.5) < 3.2) return 'crystal';
      return 'marble';
    }
    if (zId === 'end_of_time') {
      if (Math.hypot(x, z) < 3.8) return 'crystal';
      return 'marble';
    }
    if (state.eraId === '1999') return 'metal';
    if (state.eraId === '600') return 'grass';
    return 'marble';
  }

  function updateDialogueGesture() {
    const ac = state.activeCutscene;
    const ate = state.pendingAte;
    const dlg = state.dialogue;
    const cutId = ac ? ac.id : null;
    const cutIdx = ac ? ac.index : -1;
    const ateId = ate ? ate.id : null;
    const dlgSpeaker = dlg ? dlg.speaker : null;
    const dlgIdx = dlg ? dlg.idx : -1;

    if (
      cutId === _lastGestureKeyCutId &&
      cutIdx === _lastGestureKeyCutIdx &&
      ateId === _lastGestureKeyAteId &&
      dlgSpeaker === _lastGestureKeyDlgSpeaker &&
      dlgIdx === _lastGestureKeyDlgIdx
    ) {
      return;
    }
    _lastGestureKeyCutId = cutId;
    _lastGestureKeyCutIdx = cutIdx;
    _lastGestureKeyAteId = ateId;
    _lastGestureKeyDlgSpeaker = dlgSpeaker;
    _lastGestureKeyDlgIdx = dlgIdx;

    const dg = state.dialogueGesture;
    if (ac) {
      const beat = ac.beats && ac.beats[ac.index];
      const rawSpeaker = beat?.actorId || beat?.speaker || 'narrator';
      dg.active = true;
      dg.speakerId = String(rawSpeaker).toLowerCase().replace(/[^a-z0-9_]+/g, '_');
      if (ac.id.startsWith('camp_')) dg.mood = 'warm';
      else if (/greet|welcome/i.test(ac.id)) dg.mood = 'greet';
      else if (
        (beat?.voiceId && /ruin|breach|ult|warn|urgent|omega|lavos/i.test(beat.voiceId)) ||
        /ruin|breach|warning|hurry|lavos|omega|core 0|collapse/i.test(beat?.en || '')
      ) dg.mood = 'urgent';
      else if (/thank|remember|heart|dawn|friend|warm|rest|peace/i.test(beat?.en || '')) dg.mood = 'warm';
      else dg.mood = 'explain';
      return;
    }
    if (ate) {
      dg.active = true;
      dg.speakerId = String(ate.speaker || 'ate').toLowerCase().replace(/[^a-z0-9_]+/g, '_');
      const txt = ate.text || '';
      if (/ruin|warning|break|before|spike|lavos/i.test(txt)) dg.mood = 'urgent';
      else if (/gift|friend|sleep|dawn|memories/i.test(txt)) dg.mood = 'warm';
      else dg.mood = 'explain';
      return;
    }
    if (dlg) {
      dg.active = true;
      dg.speakerId = String(dlg.speaker || 'npc').toLowerCase().replace(/[^a-z0-9_]+/g, '_');
      const line = (dlg.lines && dlg.lines[dlg.idx]) || '';
      if (/welcome|kupo|hello/i.test(line)) dg.mood = 'greet';
      else if (/lavos|hurry|blow|warning|danger|break/i.test(line)) dg.mood = 'urgent';
      else if (/warm|rest|thank|remember|heal|recover|dawn|peace|hearth/i.test(line)) dg.mood = 'warm';
      else dg.mood = 'explain';
      return;
    }
    dg.active = false;
    dg.speakerId = '';
    dg.mood = 'none';
  }

  function computeMusicIntensityTarget() {
    if (state.mode === 'title') return 0.18;
    if (state.mode === 'victory') return 0.42;
    if (state.mode === 'defeat') return 0.20;
    if (state.mode === 'battle' && state.battle) {
      let val = 0.62;
      if (state.battle.isBoss) val += 0.14;
      if (state.battle.isSuperboss) val += 0.08;
      if (state.ruinPhase) val += 0.16;
      if (state.summonTimer > 0) val += 0.12;
      const enemies = state.battle.enemies;
      for (let i = 0; i < enemies.length; i++) {
        if (enemies[i].hp > 0 && enemies[i].staggered) { val += 0.10; break; }
      }
      let lowHpRatio = 1.0;
      const activeIds = state.activeIds;
      for (let i = 0; i < activeIds.length; i++) {
        const h = getHeroById(activeIds[i]);
        if (!h) continue;
        const st = computeHeroStats(h);
        const r = st && st.maxHp > 0 ? h.hp / st.maxHp : 1;
        if (r < lowHpRatio) lowHpRatio = r;
      }
      if (lowHpRatio < 0.35) val += 0.12;
      else if (lowHpRatio < 0.55) val += 0.06;
      return clamp(val, 0, 1);
    }
    if (state.dialogue || state.activeCutscene || state.pendingAte) return 0.24;
    if (state.mode === 'sky_map') {
      let val = 0.36;
      if (state.moving) val += state.sprinting ? 0.16 : 0.08;
      if (findNearbyPirate(12.0)) val += 0.20;
      return clamp(val, 0, 1);
    }
    let val = 0.28;
    if (state.openingAssault?.active) val += 0.45;
    else if (state.moving) val += state.sprinting ? 0.10 : 0.05;
    const eRt = state.enemyRuntime;
    const zone = ZONES[state.zoneId];
    if (eRt && zone?.encounterId && !state.defeatedEncounters.has(zone.encounterId)) {
      if (Math.hypot(state.playerX - eRt.x, state.playerZ - eRt.z) < 8.0) val += 0.18;
    }
    return clamp(val, 0, 1);
  }

  function computeDesiredFollowPose(out, dialogueCamActive) {
    if (state.mode === 'title') {
      const a = state.time * 0.16;
      return lookAtPoseInto(
        Math.sin(a) * 14.5, 6.2 + Math.sin(a * 0.7) * 0.6, Math.cos(a) * 14.5,
        0, 1.8, -1.5,
        out
      );
    }
    if (state.mode === 'battle' || state.mode === 'victory' || state.mode === 'defeat') {
      const sway = Math.sin(state.time * 0.35) * 0.9;
      return lookAtPoseInto(5.8 + sway, 4.4, 10.6, 0, 1.65, -1.2, out);
    }
    if (state.mode === 'sky_map') {
      const isFoot = state.worldTravelMode === 'foot';
      const backDist = isFoot ? 9.5 : 18.0;
      const heightOff = isFoot ? 6.2 : 10.5;
      const bx = state.shipX - Math.sin(state.shipYaw) * backDist;
      const bz = state.shipZ - Math.cos(state.shipYaw) * backDist;
      return lookAtPoseInto(
        bx, state.shipAlt + heightOff, bz,
        state.shipX, state.shipAlt + 0.8, state.shipZ,
        out
      );
    }
    if (dialogueCamActive) {
      return lookAtPoseInto(
        state.playerX * 0.62 + 1.8, 5.4, state.playerZ + 6.4,
        state.playerX * 0.85, 1.35, state.playerZ - 0.8,
        out
      );
    }
    return lookAtPoseInto(
      state.playerX * 0.55, 7.6, state.playerZ + 9.2,
      state.playerX * 0.8, 1.1, state.playerZ - 1.2,
      out
    );
  }

  function getHeroEquippedGear(heroId) {
    return state.heroEquipment[heroId] || { weapon: null, armor: null, accessory: null };
  }

  function heroHasPassive(heroId, passiveId) {
    const eq = getHeroEquippedGear(heroId);
    for (const slot of ['weapon', 'armor', 'accessory']) {
      const gid = eq[slot];
      if (!gid) continue;
      const g = EQUIPMENT_CATALOG[gid];
      if (g && g.passive === passiveId) return true;
    }
    return false;
  }

  function hasStatus(unit, statusId) {
    if (!unit) return false;
    if (unit.statuses && unit.statuses[statusId] > 0) return true;
    if (statusId === 'haste' && unit.hasted) return true;
    if (statusId === 'slow' && unit.slowed) return true;
    if (statusId === 'stagger' && unit.staggered) return true;
    return false;
  }

  function applyStatus(unit, statusId, turns = 3, isHero = false) {
    if (!unit || !STATUS_EFFECTS[statusId]) return false;
    if (isHero && NEGATIVE_STATUS_IDS.includes(statusId) && statusId !== 'stagger' && heroHasPassive(unit.id, 'status_immune')) {
      return false;
    }
    if (!unit.statuses) unit.statuses = {};
    const prev = unit.statuses[statusId] || 0;
    unit.statuses[statusId] = Math.max(prev, turns);
    if (statusId === 'haste') {
      unit.hasted = true;
      unit.slowed = false;
      delete unit.statuses.slow;
      if (isHero) statsVersion++;
    } else if (statusId === 'slow') {
      unit.slowed = true;
      unit.hasted = false;
      delete unit.statuses.haste;
      if (isHero) statsVersion++;
    } else if (statusId === 'stagger') {
      unit.staggered = true;
      unit.staggerTurns = Math.max(unit.staggerTurns || 0, turns);
    }
    return true;
  }

  function clearStatus(unit, statusId, isHero = false) {
    if (!unit) return;
    if (unit.statuses) delete unit.statuses[statusId];
    if (statusId === 'haste') { unit.hasted = false; if (isHero) statsVersion++; }
    if (statusId === 'slow') { unit.slowed = false; if (isHero) statsVersion++; }
    if (statusId === 'stagger') { unit.staggered = false; unit.staggerTurns = 0; unit.stagger = 0; }
  }

  function clearNegativeStatuses(unit, isHero = false) {
    if (!unit) return;
    for (const sid of NEGATIVE_STATUS_IDS) {
      if (sid === 'stagger' && !isHero) continue;
      clearStatus(unit, sid, isHero);
    }
  }

  function applyAutoGearPassives(hero) {
    if (!hero) return;
    if (!hero.statuses) hero.statuses = {};
    if (heroHasPassive(hero.id, 'auto_haste')) applyStatus(hero, 'haste', 99, true);
    if (heroHasPassive(hero.id, 'auto_regen')) applyStatus(hero, 'regen', 99, true);
    if (heroHasPassive(hero.id, 'auto_protect') || heroHasPassive(hero.id, 'auto_shell_protect')) applyStatus(hero, 'protect', 99, true);
    if (heroHasPassive(hero.id, 'auto_shell') || heroHasPassive(hero.id, 'auto_shell_protect')) applyStatus(hero, 'shell', 99, true);
  }

  function addHeroLimit(hero, amount) {
    if (!hero || hero.hp <= 0) return;
    const prev = hero.limit;
    hero.limit = clamp(hero.limit + amount, 0, 100);
    if (prev < 100 && hero.limit >= 100 && state.time - lastLimitVoiceTime >= LIMIT_READY_COOLDOWN) {
      lastLimitVoiceTime = state.time;
      emitVoice('limit_ready', { speaker: hero.name });
    }
  }

  function tickUnitStatuses(unit, maxHp, isHero) {
    if (!unit || !unit.statuses) return;
    if (unit.statuses.regen > 0 && unit.hp > 0) {
      const heal = Math.max(1, Math.round(maxHp * 0.08));
      unit.hp = Math.min(maxHp, unit.hp + heal);
      if (isHero) addPopup(`+${heal} RGN`, 0, 2.1, 3.0, '#4ade80', 'sm');
      else addPopup(`+${heal} RGN`, unit.x, 2.8, unit.z, '#4ade80', 'sm');
    }
    if (unit.statuses.poison > 0 && unit.hp > 0) {
      const dmg = Math.max(1, Math.round(maxHp * 0.08));
      unit.hp = Math.max(1, unit.hp - dmg);
      if (isHero) addPopup(`-${dmg} PSN`, 0, 2.1, 3.0, '#c084fc', 'sm');
      else addPopup(`-${dmg} PSN`, unit.x, 2.8, unit.z, '#c084fc', 'sm');
    }
    for (const key of Object.keys(unit.statuses)) {
      const v = unit.statuses[key];
      if (v >= 90) continue; // permanent gear passive
      if (v <= 1) {
        clearStatus(unit, key, isHero);
      } else {
        unit.statuses[key] = v - 1;
        if (key === 'stagger') unit.staggerTurns = v - 1;
      }
    }
  }

  function emitEvent(type, data = {}) {
    state.events.push({ type, t: state.time, ...data });
    if (state.events.length > 60) state.events.shift();
  }

  function emitVoice(voiceId, meta = {}) {
    if (!voiceId) return null;
    state.voiceSeq += 1;
    const evt = {
      id: voiceId,
      voiceId,
      speaker: meta.speaker || null,
      jp: meta.jp || null,
      en: meta.en || null,
      seq: state.voiceSeq,
    };
    state.lastVoiceEvent = evt;
    emitEvent('voice', { voiceId, seq: state.voiceSeq });
    return evt;
  }

  function getCurrentZone() {
    return ZONES[state.zoneId] || ZONES.zeal_plaza;
  }

  function initZoneRuntime(zone) {
    const npcRt = {};
    if (zone && Array.isArray(zone.npcs)) {
      zone.npcs.forEach((npc, idx) => {
        npcRt[npc.id] = {
          x: npc.x,
          z: npc.z,
          yaw: Math.atan2(state.playerX - npc.x, state.playerZ - npc.z),
          moving: false,
          wpIdx: 0,
          waitTimer: 1.2 + idx * 0.5,
        };
      });
    }
    state.npcRuntime = npcRt;
    if (zone && zone.encounterId && Array.isArray(zone.enemyPos)) {
      state.enemyRuntime = {
        x: zone.enemyPos[0],
        z: zone.enemyPos[1],
        yaw: Math.atan2(state.playerX - zone.enemyPos[0], state.playerZ - zone.enemyPos[1]),
        moving: false,
        wpIdx: 0,
        waitTimer: 0.8,
      };
    } else {
      state.enemyRuntime = null;
    }
    state.destructibles = createDestructibleWorld(zone?.destructibles || []);
  }

  function fieldSlash() {
    if (state.mode !== 'explore') return { hit: false, collapsed: 0, gil: 0 };
    const cael = getHeroById('cael');
    if (cael) cael.atkAnim = 0.54;
    const yaw = state.playerYaw || 0;
    const dx = Math.sin(yaw);
    const dz = Math.cos(yaw);
    const zone = ZONES[state.zoneId];
    // Crisp forward micro-lunge on Gunblade slash
    const lunged = clampToZone(zone, state.playerX + dx * 0.52, state.playerZ + dz * 0.52);
    state.playerX = lunged[0];
    state.playerZ = lunged[1];
    state.fieldSlashVfx = { timer: 0.34, maxTimer: 0.34, x: state.playerX, z: state.playerZ, yaw };
    pushWorldRipple(state.playerX + dx * 1.4, state.playerZ + dz * 1.4, 0.075, 0.65, 'slash');

    const res = hitDestructible(state.destructibles, state.playerX, state.playerZ, 3.6, dx, dz);
    if (res.hit) {
      state.traumaShake = Math.max(state.traumaShake || 0, res.collapsed > 0 ? 0.58 : 0.36);
      if (res.gil > 0) {
        state.gil = (state.gil || 0) + res.gil;
        const msg = res.collapsed > 0 ? `COLLAPSE! +${res.gil} G` : `SMASH! +${res.gil} G`;
        addPopup(msg, res.x ?? state.playerX, 1.9, res.z ?? state.playerZ, '#fde047', res.collapsed > 0 ? 'lg' : 'md');
      }
      emitEvent('destructible_hit', { ...res, zoneId: state.zoneId });
    }

    // Active Field Ambush: slashing near a patrolling enemy triggers Preemptive Strike w/ -14% HP cleave!
    if (zone && zone.encounterId && state.enemyRuntime && !state.defeatedEncounters.has(zone.encounterId)) {
      const eRt = state.enemyRuntime;
      if (Math.hypot(state.playerX - eRt.x, state.playerZ - eRt.z) <= 4.2) {
        triggerHitstop(80, 'ambush');
        state.flash = 0.72;
        state.flashColor = [0.45, 0.92, 1.0];
        state.traumaShake = 0.65;
        addPopup('PREEMPTIVE AMBUSH!', eRt.x, 2.2, eRt.z, '#38bdf8', 'xl');
        startBattle(zone.encounterId, { preemptive: true, fieldStrikeBonus: 0.14 });
        return { ...res, enemyAmbush: true, encounterId: zone.encounterId };
      }
    }
    return res;
  }

  function clampToZone(zone, x, z) {
    const b = zone?.walkBounds;
    let cx, cz;
    if (b) {
      cx = clamp(x, b.xMin, b.xMax);
      cz = clamp(z, b.zMin, b.zMax);
    } else {
      const w = clampToWalkable(world, x, z, WALK_CLAMP_OPTS);
      cx = w[0]; cz = w[1];
    }
    const obs = zone?.obstacles;
    const dynObs = state.destructibles ? getActiveDestructibleObstacles(state.destructibles) : [];
    const allObs = dynObs.length > 0 ? (Array.isArray(obs) ? obs.concat(dynObs) : dynObs) : obs;
    if (Array.isArray(allObs) && allObs.length > 0) {
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < allObs.length; i++) {
          const o = allObs[i];
          const minDist = (o.r || 1.0) + 0.65;
          const dx = cx - o.x;
          const dz = cz - o.z;
          const d2 = dx * dx + dz * dz;
          if (d2 < minDist * minDist) {
            const d = Math.sqrt(d2);
            if (d > 1e-4) {
              cx = o.x + (dx / d) * minDist;
              cz = o.z + (dz / d) * minDist;
            } else {
              cx = o.x;
              cz = o.z + minDist;
            }
          }
        }
        if (b) {
          cx = clamp(cx, b.xMin, b.xMax);
          cz = clamp(cz, b.zMin, b.zMax);
        }
      }
    }
    return [cx, cz];
  }

  function findNearbyExit(zone) {
    const exits = zone?.exits || [];
    let best = null;
    let bestDist = ZONE_EXIT_RADIUS;
    for (const ex of exits) {
      const d = Math.hypot(state.playerX - ex.x, state.playerZ - ex.z);
      if (d < bestDist) {
        bestDist = d;
        best = ex;
      }
    }
    return best;
  }

  function findNearbySkyIsland() {
    let best = null;
    let bestDist = Infinity;
    for (const isl of SKY_ISLANDS) {
      const d = Math.hypot(state.shipX - isl.x, state.shipZ - isl.z);
      const rad = Math.max(SKY_DOCK_RADIUS, (isl.radius || 5) + 1.8);
      if (d < rad && d < bestDist) {
        bestDist = d;
        best = isl;
      }
    }
    return best;
  }

  function findNearbySkyDiscovery() {
    let best = null;
    let bestDist = Infinity;
    for (const disc of SKY_DISCOVERIES) {
      if (state.discoveredLandmarks.has(disc.id)) continue;
      const d = Math.hypot(state.shipX - disc.x, state.shipZ - disc.z);
      const rad = disc.discoverRadius || 5.5;
      if (d < rad && d < bestDist) {
        bestDist = d;
        best = disc;
      }
    }
    return best;
  }

  function findNearbyPirate(maxDist = 7.2) {
    if (state.skyGraceTimer > 0) return null;
    let best = null;
    let bestDist = maxDist;
    for (const tr of (state.worldTraffic || [])) {
      if (tr.kind !== 'pirate') continue;
      const d = Math.hypot(state.shipX - tr.x, state.shipZ - tr.z);
      if (d < bestDist) {
        bestDist = d;
        best = tr;
      }
    }
    return best;
  }

  function toggleWorldLanding() {
    if (state.mode !== 'sky_map') return { ok: false, reason: 'NOT_ON_WORLD_MAP' };
    if (state.worldTravelMode === 'airship') {
      const h = sampleWorldHeight(state.shipX, state.shipZ);
      if (h < 0.25 || h > 6.4) {
        addPopup('Find flat land to land!', state.shipX, Math.max(1.5, state.shipAlt), state.shipZ, '#fca5a5', 'md');
        return { ok: false, reason: 'INVALID_TERRAIN', height: h };
      }
      state.worldTravelMode = 'foot';
      state.parkedShipX = state.shipX;
      state.parkedShipZ = state.shipZ;
      state.shipAlt = h;
      state.shipSpeed = 0;
      state.skyTarget = null;
      addPopup('DISMOUNTED · ON FOOT', state.shipX, h + 2.4, state.shipZ, '#bae6fd', 'md');
      emitEvent('world_land', { x: state.shipX, z: state.shipZ, h });
      return { ok: true, mode: 'foot', height: h };
    }
    // Re-board parked Epoch-Invincible (or summon it if far)
    const dist = Math.hypot(state.shipX - state.parkedShipX, state.shipZ - state.parkedShipZ);
    if (dist > 14.0) {
      state.parkedShipX = state.shipX;
      state.parkedShipZ = state.shipZ;
    }
    state.worldTravelMode = 'airship';
    state.shipAlt = Math.max(4.6, sampleWorldHeight(state.shipX, state.shipZ) + 3.2);
    state.skyTarget = null;
    addPopup('BOARDED EPOCH', state.shipX, state.shipAlt + 2.2, state.shipZ, '#fde047', 'md');
    emitEvent('world_board', { x: state.shipX, z: state.shipZ });
    return { ok: true, mode: 'airship' };
  }

  function setSkyTarget(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) { state.skyTarget = null; return false; }
    state.skyTarget = { x: clamp(x, -SKY_LIMIT, SKY_LIMIT), z: clamp(z, -SKY_LIMIT, SKY_LIMIT) };
    return true;
  }

  function getSkyState() {
    return {
      shipX: state.shipX,
      shipZ: state.shipZ,
      shipYaw: state.shipYaw,
      shipSpeed: state.shipSpeed,
      shipAlt: state.shipAlt,
      worldTravelMode: state.worldTravelMode,
      parkedShipX: state.parkedShipX,
      parkedShipZ: state.parkedShipZ,
      traffic: state.worldTraffic,
      islands: SKY_ISLANDS,
      discoveries: SKY_DISCOVERIES.map((d) => ({
        ...d,
        discovered: state.discoveredLandmarks.has(d.id),
        revealed: state.revealedLandmarks.has(d.id) || state.discoveredLandmarks.has(d.id),
      })),
      nearbyIsland: findNearbySkyIsland(),
      nearbyDiscovery: findNearbySkyDiscovery(),
      nearbyPirate: findNearbyPirate(),
      discoveredCount: state.discoveredLandmarks.size,
      totalDiscoveries: SKY_DISCOVERIES.length,
    };
  }

  function startCutscene(cutsceneId, onComplete = null) {
    const beats = CUTSCENES[cutsceneId];
    if (!beats || beats.length === 0) return false;
    state.activeCutscene = {
      id: cutsceneId,
      beats,
      index: 0,
      onComplete: typeof onComplete === 'function' ? onComplete : null,
    };
    state.seenCutscenes.add(cutsceneId);
    state.dialogue = null;
    const first = beats[0];
    emitVoice(first.voiceId, first);
    emitEvent('cutscene_start', { id: cutsceneId });
    return true;
  }

  function startSideQuest(questId) {
    const q = SIDE_QUESTS.find((s) => s.id === questId);
    if (!q) return false;
    if (state.sideQuests[questId] && state.sideQuests[questId] !== 'available') return false;
    state.sideQuests[questId] = 'active';
    emitEvent('quest_start', { questId, title: q.title });
    return true;
  }

  function completeSideQuest(questId) {
    const q = SIDE_QUESTS.find((s) => s.id === questId);
    if (!q || state.sideQuests[questId] === 'completed') return false;
    state.sideQuests[questId] = 'completed';
    applyReward(q.reward || {});
    const charLower = (q.character || '').toLowerCase();
    for (const heroId of Object.keys(state.bonds)) {
      if (charLower.includes(heroId)) state.bonds[heroId] += 1;
    }
    addPopup(`QUEST CLEAR: ${q.title}`, state.playerX, 2.5, state.playerZ, '#fde047', 'lg');
    emitEvent('quest_complete', { questId, title: q.title });
    return true;
  }

  function advanceCutscene(choiceIdx = null) {
    const ac = state.activeCutscene;
    if (!ac) return null;
    const curBeat = ac.beats[ac.index];
    if (curBeat?.choices && curBeat.choices.length > 0 && choiceIdx !== null && choiceIdx !== undefined) {
      const ch = curBeat.choices[clamp(choiceIdx, 0, curBeat.choices.length - 1)];
      if (ch) {
        applyReward(ch.reward || {});
        if (curBeat.actorId && Object.prototype.hasOwnProperty.call(state.bonds, curBeat.actorId)) {
          state.bonds[curBeat.actorId] += 1;
        }
        emitEvent('cutscene_choice', { id: ac.id, choice: ch.label });
      }
    }
    ac.index += 1;
    if (ac.index < ac.beats.length) {
      const nextBeat = ac.beats[ac.index];
      emitVoice(nextBeat.voiceId, nextBeat);
      return { done: false, beat: nextBeat, index: ac.index, total: ac.beats.length };
    }
    const doneId = ac.id;
    const cb = ac.onComplete;
    state.activeCutscene = null;

    for (const sq of SIDE_QUESTS) {
      if (sq.startCutscene === doneId && state.sideQuests[sq.id] === 'available') {
        startSideQuest(sq.id);
      } else if (sq.endCutscene === doneId && state.sideQuests[sq.id] !== 'completed') {
        completeSideQuest(sq.id);
      }
    }
    for (const ch of MAIN_CHAPTERS) {
      if (ch.cutsceneId === doneId && ch.number > state.chapter) {
        state.chapter = ch.number;
      }
    }
    if (cb) cb(doneId);
    emitEvent('cutscene_end', { id: doneId });
    return { done: true, id: doneId };
  }

  function enterZone(zoneId, spawnOverride = null) {
    if (zoneId === 'sky_map') {
      return enterSkyMap(state.zoneId);
    }
    const zone = ZONES[zoneId];
    if (!zone) return false;
    state.zoneId = zoneId;
    state.eraId = zone.eraId;
    const sp = Array.isArray(spawnOverride) && spawnOverride.length >= 2 ? spawnOverride : zone.spawn;
    const [sx, sz] = clampToZone(zone, sp[0], sp[1]);
    state.playerX = sx;
    state.playerZ = sz;
    state.playerYaw = Math.PI;
    state.trail = [
      { x: state.playerX, z: state.playerZ, yaw: Math.PI },
      { x: state.playerX, z: state.playerZ + 1.0, yaw: Math.PI },
      { x: state.playerX, z: state.playerZ + 2.0, yaw: Math.PI },
    ];
    state.mode = 'explore';
    state.moveTarget = null;
    state.dialogue = null;
    state.cutsceneTrack = null;
    initZoneRuntime(zone);
    state.nearbyExit = findNearbyExit(zone);
    state.flash = 0.45;
    state.flashColor = [0.76, 0.90, 1.0];
    state.surfaceKind = computeSurfaceKind();
    pushRipple(0.5, 0.5, 0.24, 1.1, 'era_shift');

    const eraIdx = ERA_ORDER.indexOf(zone.eraId);
    if (eraIdx > state.quest.mainStageIdx) {
      state.quest = applyQuestEvent(state.quest, { type: 'main_advance', amount: eraIdx - state.quest.mainStageIdx }).state;
    }
    const chNum = zone.chapterId ? (CHAPTER_NUMBER_BY_ID[zone.chapterId] || 0) : 0;
    if (chNum > state.chapter) state.chapter = chNum;

    const entryChapter = MAIN_CHAPTERS.find((c) => c.zoneId === zoneId && c.cutsceneId && CUTSCENES[c.cutsceneId]);
    if (entryChapter && !state.seenCutscenes.has(entryChapter.cutsceneId)) {
      startCutscene(entryChapter.cutsceneId);
    }
    emitEvent('zone', { zoneId, eraId: state.eraId });
    return true;
  }

  function enterSkyMap(fromZoneId = null) {
    state.mode = 'sky_map';
    state.moveTarget = null;
    state.dialogue = null;
    state.activeCutscene = null;
    state.cutsceneTrack = null;
    state.nearbyExit = null;
    state.shipSpeed = 0;
    state.worldTravelMode = 'airship';
    state.skyTarget = null;
    state.skyGraceTimer = Math.max(state.skyGraceTimer, 6.0);

    if (fromZoneId) {
      const fromZone = ZONES[fromZoneId];
      const matchIsland = SKY_ISLANDS.find((isl) => isl.zoneId === fromZoneId)
        || (fromZone ? SKY_ISLANDS.find((isl) => ZONES[isl.zoneId]?.eraId === fromZone.eraId) : null);
      if (matchIsland) {
        const len = Math.hypot(matchIsland.x, matchIsland.z) || 1;
        state.shipX = clamp(matchIsland.x - (matchIsland.x / len) * 14.5, -SKY_LIMIT, SKY_LIMIT);
        state.shipZ = clamp(matchIsland.z - (matchIsland.z / len) * 14.5, -SKY_LIMIT, SKY_LIMIT);
        state.shipYaw = Math.atan2(-state.shipX, -state.shipZ);
      }
    }
    state.parkedShipX = state.shipX;
    state.parkedShipZ = state.shipZ;
    state.shipAlt = Math.max(5.0, sampleWorldHeight(state.shipX, state.shipZ) + 3.4);

    if (!state.seenCutscenes.has('sky_launch_voice')) {
      state.seenCutscenes.add('sky_launch_voice');
      const launchBeat = CUTSCENES.ch2_epoch_launch?.[0];
      emitVoice('story_ch2_garnet_sky', launchBeat || { speaker: 'Garnet-Locke' });
    }
    state.flash = 0.52;
    state.flashColor = [0.68, 0.88, 1.0];
    emitEvent('sky_enter', { fromZoneId });
    return true;
  }

  function dockAtIsland(islandId) {
    const isl = SKY_ISLANDS.find((i) => i.id === islandId || i.zoneId === islandId);
    if (!isl) return false;
    state.shipSpeed = 0;
    return enterZone(isl.zoneId);
  }

  function claimSkyDiscovery(discoveryId) {
    const disc = SKY_DISCOVERIES.find((d) => d.id === discoveryId);
    if (!disc || state.discoveredLandmarks.has(discoveryId)) {
      return { ok: false, reason: 'ALREADY_DISCOVERED_OR_MISSING' };
    }
    state.discoveredLandmarks.add(discoveryId);
    state.revealedLandmarks.add(discoveryId);
    applyReward(disc.reward || {});
    emitVoice(disc.voiceId || 'sky_discovery_ping', {
      speaker: 'Epoch Navigator',
      jp: disc.name,
      en: disc.lore,
    });
    addPopup(`CHARTED: ${disc.name}`, state.shipX, 2.8, state.shipZ, '#fde047', 'lg');
    emitEvent('sky_discovery', {
      id: discoveryId,
      name: disc.name,
      count: state.discoveredLandmarks.size,
      total: SKY_DISCOVERIES.length,
    });
    if (state.sideQuests.seven_skies === 'available') {
      startSideQuest('seven_skies');
    }
    if (state.discoveredLandmarks.size >= SKY_DISCOVERIES.length && state.sideQuests.seven_skies !== 'completed') {
      completeSideQuest('seven_skies');
    }
    return {
      ok: true,
      discovery: disc,
      count: state.discoveredLandmarks.size,
      total: SKY_DISCOVERIES.length,
    };
  }

  function getJournalData() {
    return {
      chapter: state.chapter,
      chapters: MAIN_CHAPTERS.map((c) => ({
        ...c,
        completed: c.number < state.chapter,
        current: c.number === state.chapter,
      })),
      sideQuests: SIDE_QUESTS.map((q) => ({
        ...q,
        status: state.sideQuests[q.id] || 'available',
      })),
      discoveries: SKY_DISCOVERIES.map((d) => ({
        ...d,
        discovered: state.discoveredLandmarks.has(d.id),
        revealed: state.revealedLandmarks.has(d.id) || state.discoveredLandmarks.has(d.id),
      })),
      discoveredCount: state.discoveredLandmarks.size,
      chestsOpened: state.openedChests.size,
      chestsTotal: ZONE_CHEST_TOTAL,
      bonds: { ...state.bonds },
    };
  }

  function addPopup(text, x, y, z, color = '#ffffff', size = 'md') {
    state.popups.push({ text, x, y, z, color, size, life: 1.35, maxLife: 1.35 });
  }

  function logBattle(msg) {
    state.battleLog.push(msg);
    if (state.battleLog.length > 6) state.battleLog.shift();
  }

  function getHeroById(id) {
    return state.heroes.find((h) => h.id === id) || state.heroes[0];
  }

  function computeHeroStats(hero) {
    if (!hero) return null;
    const j = hero.junction;
    const jStr = j.str, jMag = j.mag, jVit = j.vit, jSpd = j.spd;
    const sStr = jStr ? (state.spellStock[jStr] || 0) : 0;
    const sMag = jMag ? (state.spellStock[jMag] || 0) : 0;
    const sVit = jVit ? (state.spellStock[jVit] || 0) : 0;
    const sSpd = jSpd ? (state.spellStock[jSpd] || 0) : 0;
    const hb = hero.bonus;
    const unlockedSize = state.unlockedNodes.size;
    const eq = getHeroEquippedGear(hero.id);
    const eqW = eq.weapon, eqA = eq.armor, eqAcc = eq.accessory;

    let entry = heroStatsCache.get(hero.id);
    if (
      entry &&
      entry.version === statsVersion &&
      entry.hasted === hero.hasted &&
      entry.slowed === hero.slowed &&
      entry.esper === hero.esper &&
      entry.wxp === hero.wxp &&
      entry.unlockedSize === unlockedSize &&
      entry.eqW === eqW && entry.eqA === eqA && entry.eqAcc === eqAcc &&
      entry.jStr === jStr && entry.jMag === jMag && entry.jVit === jVit && entry.jSpd === jSpd &&
      entry.sStr === sStr && entry.sMag === sMag && entry.sVit === sVit && entry.sSpd === sSpd &&
      entry.bStr === hb.str && entry.bMag === hb.mag && entry.bVit === hb.vit &&
      entry.bSpd === hb.spd && entry.bHp === hb.maxHp && entry.bMp === hb.maxMp
    ) {
      return entry.stats;
    }

    const base = hero.baseStats;
    let str = base.str + hb.str;
    let mag = base.mag + hb.mag;
    let vit = base.vit + hb.vit;
    let spd = base.spd + hb.spd;
    let maxHp = base.maxHp + hb.maxHp;
    let maxMp = base.maxMp + hb.maxMp;

    // Equipped Gear bonuses (Weapon / Armor / Accessory)
    for (const gid of [eqW, eqA, eqAcc]) {
      if (!gid) continue;
      const g = EQUIPMENT_CATALOG[gid];
      if (g && g.stats) {
        const gs = g.stats;
        if (gs.str) str += gs.str;
        if (gs.mag) mag += gs.mag;
        if (gs.vit) vit += gs.vit;
        if (gs.spd) spd += gs.spd;
        if (gs.maxHp) maxHp += gs.maxHp;
        if (gs.maxMp) maxMp += gs.maxMp;
      }
    }

    // FFX Sphere Grid bonuses (O(1) Map lookup)
    for (const nodeId of state.unlockedNodes) {
      const node = SPHERE_GRID_BY_ID.get(nodeId);
      if (node && node.stat) {
        const ns = node.stat;
        if (ns.str) str += ns.str;
        if (ns.mag) mag += ns.mag;
        if (ns.vit) vit += ns.vit;
        if (ns.spd) spd += ns.spd;
        if (ns.maxHp) maxHp += ns.maxHp;
        if (ns.maxMp) maxMp += ns.maxMp;
      }
    }

    // FFVI Esper resonance
    const esper = ESPER_CATALOG[hero.esper];
    if (esper && esper.bonus) {
      const eb = esper.bonus;
      if (eb.str) str += eb.str;
      if (eb.mag) mag += eb.mag;
      if (eb.vit) vit += eb.vit;
      if (eb.spd) spd += eb.spd;
      if (eb.maxHp) maxHp += eb.maxHp;
    }

    // FFVIII Draw & Junction scaling
    if (jStr) {
      const sp = JUNCTION_SPELLS[jStr];
      if (sp) str += Math.round((sp.str || 0) * (12 + Math.min(100, Math.max(0, sStr)) * 0.65));
    }
    if (jMag) {
      const sp = JUNCTION_SPELLS[jMag];
      if (sp) mag += Math.round((sp.mag || 0) * (12 + Math.min(100, Math.max(0, sMag)) * 0.65));
    }
    if (jVit) {
      const sp = JUNCTION_SPELLS[jVit];
      if (sp) vit += Math.round((sp.vit || 0) * (12 + Math.min(100, Math.max(0, sVit)) * 0.65));
    }
    if (jSpd) {
      const sp = JUNCTION_SPELLS[jSpd];
      if (sp) spd += Math.round((sp.spd || 0) * (12 + Math.min(100, Math.max(0, sSpd)) * 0.65));
    }

    // Evolving Gunblade bonus for Cael
    if (hero.id === 'cael') {
      const wp = evalWeaponProgression(hero.wxp);
      str = Math.round(str * wp.multipliers.dmgMul);
    }

    if (hero.hasted) spd = Math.round(spd * 1.42);
    if (hero.slowed) spd = Math.round(spd * 0.68);
    str = Math.max(10, str);
    mag = Math.max(10, mag);
    vit = Math.max(8, vit);
    spd = Math.max(10, spd);

    if (!entry) {
      entry = {
        version: -1,
        hasted: false, slowed: false, esper: null, wxp: 0, unlockedSize: 0,
        eqW: null, eqA: null, eqAcc: null,
        jStr: null, jMag: null, jVit: null, jSpd: null,
        sStr: 0, sMag: 0, sVit: 0, sSpd: 0,
        bStr: 0, bMag: 0, bVit: 0, bSpd: 0, bHp: 0, bMp: 0,
        stats: { str, mag, vit, spd, maxHp, maxMp },
      };
      heroStatsCache.set(hero.id, entry);
    } else {
      const out = entry.stats;
      out.str = str; out.mag = mag; out.vit = vit; out.spd = spd; out.maxHp = maxHp; out.maxMp = maxMp;
    }
    entry.version = statsVersion;
    entry.hasted = hero.hasted;
    entry.slowed = hero.slowed;
    entry.esper = hero.esper;
    entry.wxp = hero.wxp;
    entry.unlockedSize = unlockedSize;
    entry.eqW = eqW; entry.eqA = eqA; entry.eqAcc = eqAcc;
    entry.jStr = jStr; entry.jMag = jMag; entry.jVit = jVit; entry.jSpd = jSpd;
    entry.sStr = sStr; entry.sMag = sMag; entry.sVit = sVit; entry.sSpd = sSpd;
    entry.bStr = hb.str; entry.bMag = hb.mag; entry.bVit = hb.vit;
    entry.bSpd = hb.spd; entry.bHp = hb.maxHp; entry.bMp = hb.maxMp;
    return entry.stats;
  }

  function setSwarmBudget(count) {
    const n = Number.isFinite(count) ? Math.round(count) : MAX_SWARM_COUNT;
    activeSwarmCount = clamp(n, MIN_SWARM_COUNT, MAX_SWARM_COUNT);
    return activeSwarmCount;
  }

  function getWeaponMateriaRgb(hero) {
    const m = MATERIA_CATALOG[hero.materia[0]];
    return m ? m.rgb : [0.28, 0.82, 1.0];
  }

  function addStyle(delta) {
    state.styleScore = clamp(state.styleScore + delta, 0, 260);
    state.styleRank = evalStyleRank(state.styleScore).rank;
  }

  function setSpellElement(el) {
    const valid = el && VALID_ELEMENTS.has(el) ? el : null;
    state.lastSpellElement = valid;
    if (valid && ELEMENT_RGB[valid]) {
      state.spellVortexColor = ELEMENT_RGB[valid].slice();
    }
    return valid;
  }

  function startNewChronicle() {
    state.mode = 'explore';
    state.eraId = '1000';
    state.zoneId = 'zeal_plaza';
    state.shipX = 0;
    state.shipZ = 0;
    state.shipYaw = 0;
    state.shipSpeed = 0;
    state.chapter = 1;
    state.activeCutscene = null;
    state.seenCutscenes = new Set();
    state.discoveredLandmarks = new Set();
    state.revealedLandmarks = new Set();
    state.sideQuests = Object.fromEntries(SIDE_QUESTS.map((q) => [q.id, 'available']));
    state.bonds = { cael: 1, lyra: 1, vivi: 1, garnet: 1 };
    state.nearbyExit = null;
    state.moveTarget = null;
    const startZone = ZONES.zeal_plaza;
    const startSp = startZone ? clampToZone(startZone, startZone.spawn[0], startZone.spawn[1]) : ERAS['1000'].spawn;
    state.playerX = startSp[0];
    state.playerZ = startSp[1];
    state.playerYaw = Math.PI;
    state.trail = [
      { x: state.playerX, z: state.playerZ, yaw: Math.PI },
      { x: state.playerX, z: state.playerZ + 1.0, yaw: Math.PI },
      { x: state.playerX, z: state.playerZ + 2.0, yaw: Math.PI },
    ];
    initZoneRuntime(startZone);
    state.battle = null;
    state.openingAssault = null;
    resetImpactState(true);
    footstepRippleAccum = 0;
    state.surfaceKind = computeSurfaceKind();
    state.fieldSlashVfx = null;
    state.ruinPhase = false;
    state.ruinMix = 0;
    state.lastSpellElement = null;
    state.wingBreakBurstTimer = 0;
    state.brokenWingSide = null;
    state.summonTimer = 0;
    state.summonName = null;
    state.replaying = false;
    state.replayTime = 0;
    state.replayPosesDecoded = 0;
    decodedReplayBuffer = null;
    decodedReplayCount = 0;
    state.victoryReceipt = null;
    state.receiptValid = false;
    state.replayBytes = null;
    state.replayPoses = [];
    state.dialogue = null;
    state.battleActions = [];
    resetRng();
    state.stats = { turnsTaken: 0, crits: 0, partsBroken: 0, techsUsed: 0, maxHit: 0 };
    triggerAte('ate_epoch_oath');
    emitEvent('start');
  }

  // Cold-Open Action Assault ("FFVII Bombing Mission" style immediate spectacle -> preemptive battle!)
  function startOpeningAssault() {
    startNewChronicle();
    state.pendingAte = null;
    state.activeCutscene = null;
    state.dialogue = null;
    state.playerX = 0;
    state.playerZ = 16.2;
    state.playerYaw = Math.PI;
    state.sprinting = true;
    state.moving = true;
    state.trail = [
      { x: 0, z: 16.2, yaw: Math.PI },
      { x: 0, z: 17.4, yaw: Math.PI },
      { x: 0, z: 18.6, yaw: Math.PI },
      { x: 0, z: 19.8, yaw: Math.PI },
    ];
    state.enemyRuntime = {
      x: 0.0,
      z: 4.2,
      yaw: 0,
      moving: false,
      wpIdx: 0,
      waitTimer: 99,
    };
    const cael = getHeroById('cael');
    if (cael) cael.limit = 85;
    state.openingAssault = {
      active: true,
      elapsed: 0,
      duration: 3.1,
      crateHit: false,
      battleTriggered: false,
    };
    state.cutsceneBanner = {
      title: 'MISSION 01 · 1000 AD · ZEAL BREACH',
      name: 'THE SEVENFOLD BREACH',
      color: '#fde047',
      timer: 3.0,
    };
    state.flash = 0.85;
    state.flashColor = [1.0, 0.92, 0.55];
    state.traumaShake = 0.82;
    state.spellVortexTimer = 3.0;
    state.spellVortexColor = [1.0, 0.86, 0.32];
    emitVoice('story_ch1_cael_oath', { speaker: 'Cael' });
    emitEvent('opening_assault', { eraId: '1000', zoneId: 'zeal_plaza' });
    return { ok: true };
  }

  function skipOpeningAssault() {
    if (!state.openingAssault?.active) return { ok: false };
    state.openingAssault.active = false;
    state.openingAssault.battleTriggered = true;
    state.sprinting = false;
    state.moving = false;
    state.playerX = 0;
    state.playerZ = 8.8;
    state.playerYaw = Math.PI;
    startBattle('zeal_sentinels', { preemptive: true, openingAssault: true });
    emitEvent('opening_battle_start', { skipped: true });
    return { ok: true };
  }

  function shiftEra(nextEraId) {
    if (!ERAS[nextEraId]) return false;
    state.eraId = nextEraId;
    state.zoneId = ERA_PRIMARY_ZONE[nextEraId] || 'zeal_plaza';
    const nextZone = ZONES[state.zoneId];
    state.moveTarget = null;
    state.nearbyExit = null;
    const sp = nextZone ? clampToZone(nextZone, nextZone.spawn[0], nextZone.spawn[1]) : ERAS[nextEraId].spawn;
    state.playerX = sp[0];
    state.playerZ = sp[1];
    state.playerYaw = Math.PI;
    state.trail = [
      { x: state.playerX, z: state.playerZ, yaw: Math.PI },
      { x: state.playerX, z: state.playerZ + 1.2, yaw: Math.PI },
      { x: state.playerX, z: state.playerZ + 2.4, yaw: Math.PI },
    ];
    initZoneRuntime(nextZone);
    state.flash = 0.72;
    state.flashColor = [0.68, 0.90, 1.0];
    state.surfaceKind = computeSurfaceKind();
    pushRipple(0.5, 0.5, 0.24, 1.1, 'era_shift');
    state.ruinPhase = false;
    const eraIdx = ERA_ORDER.indexOf(nextEraId);
    if (eraIdx > state.quest.mainStageIdx) {
      state.quest = applyQuestEvent(state.quest, { type: 'main_advance', amount: eraIdx - state.quest.mainStageIdx }).state;
    }
    const eraAte = ATE_EVENTS.find((a) => a.era === nextEraId && !state.seenAtes.has(a.id));
    if (eraAte) triggerAte(eraAte.id);
    emitEvent('era', { eraId: nextEraId, zoneId: state.zoneId });
    return true;
  }

  function triggerAte(ateId) {
    const ate = ATE_EVENTS.find((a) => a.id === ateId);
    if (!ate || state.seenAtes.has(ateId)) return false;
    state.pendingAte = ate;
    return true;
  }

  function resolveAteChoice(choiceIdx = 0) {
    const ate = state.pendingAte;
    if (!ate) return null;
    const ch = ate.choices[clamp(choiceIdx, 0, ate.choices.length - 1)];
    state.seenAtes.add(ate.id);
    state.pendingAte = null;
    applyReward(ch.reward || {});
    state.quest = applyQuestEvent(state.quest, { type: 'ate', id: ate.id }).state;
    emitEvent('ate_resolved', { id: ate.id, choice: ch.label });
    return ch;
  }

  function applyReward(r) {
    if (r.gp) state.gp += r.gp;
    if (r.sphereLevels) state.sphereLevels += r.sphereLevels;
    if (r.materia && !state.ownedMateria.includes(r.materia)) state.ownedMateria.push(r.materia);
    if (r.esper && !state.ownedEspers.includes(r.esper)) state.ownedEspers.push(r.esper);
    if (r.spell) { state.spellStock[r.spell] = Math.min(100, (state.spellStock[r.spell] || 0) + (r.amount || 8)); statsVersion++; }
    if (r.spell2) { state.spellStock[r.spell2] = Math.min(100, (state.spellStock[r.spell2] || 0) + (r.amount2 || 8)); statsVersion++; }
    if (r.wxp) {
      for (const h of state.heroes) h.wxp += r.wxp;
      state.weaponProgress = evalWeaponProgression(getHeroById('cael').wxp);
      statsVersion++;
    }
    if (r.partyBonus) {
      for (const h of state.heroes) {
        h.bonus.str += r.partyBonus.str || 0;
        h.bonus.mag += r.partyBonus.mag || 0;
      }
      statsVersion++;
    }
    if (r.limit) {
      for (const h of state.heroes) h.limit = clamp(h.limit + r.limit, 0, 100);
    }
    if (r.healFull) {
      for (const h of state.heroes) {
        const st = computeHeroStats(h);
        h.hp = st.maxHp;
        h.mp = st.maxMp;
      }
    }
  }

  function setMateriaSlot(heroId, slotIdx, materiaId) {
    const h = getHeroById(heroId);
    if (!h || !MATERIA_CATALOG[materiaId]) return false;
    if (!state.ownedMateria.includes(materiaId)) return false;
    h.materia[clamp(slotIdx, 0, 1)] = materiaId;
    statsVersion++;
    emitEvent('materia', { heroId, slotIdx, materiaId });
    return true;
  }

  function setJunctionSlot(heroId, statKey, spellId) {
    const h = getHeroById(heroId);
    if (!h || !['str', 'mag', 'vit', 'spd'].includes(statKey)) return false;
    if (spellId && !JUNCTION_SPELLS[spellId]) return false;
    h.junction[statKey] = spellId || null;
    statsVersion++;
    emitEvent('junction', { heroId, statKey, spellId });
    return true;
  }

  function equipEsper(heroId, esperId) {
    const h = getHeroById(heroId);
    if (!h || !ESPER_CATALOG[esperId] || !state.ownedEspers.includes(esperId)) return false;
    h.esper = esperId;
    statsVersion++;
    const st = computeHeroStats(h);
    h.hp = Math.min(h.hp, st.maxHp);
    emitEvent('esper', { heroId, esperId });
    return true;
  }

  function unlockSphereNode(nodeId) {
    const node = SPHERE_GRID_BY_ID.get(nodeId);
    if (!node || state.unlockedNodes.has(nodeId)) return { ok: false, reason: 'ALREADY_UNLOCKED_OR_MISSING' };
    if (state.sphereLevels < node.cost) return { ok: false, reason: 'INSUFFICIENT_SLVL' };
    // Must be adjacent to an already-unlocked node
    const connected = Array.from(state.unlockedNodes).some((uId) => {
      const u = SPHERE_GRID_BY_ID.get(uId);
      return (u && u.links.includes(nodeId)) || node.links.includes(uId);
    });
    if (!connected) return { ok: false, reason: 'NOT_ADJACENT' };
    state.sphereLevels -= node.cost;
    state.unlockedNodes.add(nodeId);
    statsVersion++;
    for (const h of state.heroes) {
      if (node.stat?.maxHp) h.hp += node.stat.maxHp;
      if (node.stat?.maxMp) h.mp += node.stat.maxMp;
    }
    emitEvent('sphere_unlock', { nodeId });
    return { ok: true, node };
  }

  function swapActiveHero(activeIdx, reserveId = state.reserveId) {
    const idx = clamp(activeIdx, 0, state.activeIds.length - 1);
    if (!HERO_TEMPLATES.some((t) => t.id === reserveId)) return false;
    if (state.activeIds.includes(reserveId)) return false;
    const outId = state.activeIds[idx];
    state.activeIds[idx] = reserveId;
    state.reserveId = outId;
    const incoming = getHeroById(reserveId);
    incoming.ct = 0; // FFX instant 0-cost swap!
    if (state.battle) logBattle(`SWAP! ${incoming.name} takes the field!`);
    emitEvent('swap', { outId, inId: reserveId });
    return true;
  }

  function isSideQuestReady(questId) {
    if (questId === 'seven_skies') return state.discoveredLandmarks.size >= SKY_DISCOVERIES.length;
    if (questId === 'furnace_children') return state.openedChests.has('chest_mc_capacitor');
    if (questId === 'unsent_letter') return state.zoneId === 'esper_sanctuary' || state.seenCutscenes.has('ch4_esper_revelation');
    if (questId === 'first_trigger') return state.stats.crits >= 1;
    return false;
  }

  function openChestItem(it) {
    state.openedChests.add(it.id);
    applyReward(it.reward || {});
    emitVoice('chest_rare', { speaker: it.label });
    addPopup('RELIC FOUND!', it.x, 1.8, it.z, '#fde047', 'lg');
    state.dialogue = {
      speaker: it.label,
      lines: ['Acquired Chrono Relic! Check PARTY menu to equip Materia, Esper, or Sphere Grid nodes.'],
      idx: 0,
    };
    emitEvent('chest', { id: it.id });
    return { kind: 'chest', item: it };
  }

  function drainDrawItem(it) {
    state.drainedPoints.add(it.id);
    state.spellStock[it.spell] = Math.min(100, (state.spellStock[it.spell] || 0) + (it.amount || 10));
    statsVersion++;
    state.quest = applyQuestEvent(state.quest, { type: 'draw', id: it.id }).state;
    addPopup(`+${it.amount} ${JUNCTION_SPELLS[it.spell]?.name || it.spell}`, it.x, 1.8, it.z, '#38bdf8', 'lg');
    emitEvent('draw', { id: it.id, spell: it.spell, amount: it.amount || 10 });
    return { kind: 'draw', item: it };
  }

  function tryInteract() {
    if (state.mode === 'sky_map') {
      const nearPirate = findNearbyPirate(8.0);
      if (nearPirate && state.worldTravelMode === 'airship') {
        state.skyGraceTimer = 14.0;
        startBattle('sky_pirate_ambush');
        return { kind: 'battle', encounterId: 'sky_pirate_ambush', pirate: nearPirate };
      }
      const nearDisc = findNearbySkyDiscovery();
      if (nearDisc) {
        const res = claimSkyDiscovery(nearDisc.id);
        return { kind: 'sky_discovery', ...res };
      }
      const nearIsl = findNearbySkyIsland();
      if (nearIsl) {
        dockAtIsland(nearIsl.id);
        return { kind: 'dock', island: nearIsl, zoneId: nearIsl.zoneId };
      }
      return null;
    }
    if (state.mode !== 'explore') return null;
    if (state.activeCutscene) {
      const stepRes = advanceCutscene();
      return { kind: 'cutscene_step', ...stepRes };
    }
    if (state.dialogue) {
      state.dialogue.idx += 1;
      if (state.dialogue.idx >= state.dialogue.lines.length) state.dialogue = null;
      return { kind: 'dialogue_step' };
    }

    const zone = ZONES[state.zoneId];
    if (zone) {
      // 1. Zone exits
      const ex = findNearbyExit(zone);
      if (ex) {
        if (ex.kind === 'sky' || ex.to === 'sky_map') {
          enterSkyMap(state.zoneId);
        } else {
          enterZone(ex.to);
        }
        return { kind: 'exit', exit: ex };
      }
      // 2. Zone chests & Draw Points
      for (const it of (zone.chests || [])) {
        if (!state.openedChests.has(it.id) && Math.hypot(state.playerX - it.x, state.playerZ - it.z) < ZONE_INTERACT_RADIUS) {
          return openChestItem(it);
        }
      }
      for (const it of (zone.drawPoints || [])) {
        if (!state.drainedPoints.has(it.id) && Math.hypot(state.playerX - it.x, state.playerZ - it.z) < ZONE_INTERACT_RADIUS) {
          return drainDrawItem(it);
        }
      }
      // 2b. Interactive Zone Landmarks & Functional Building Doors (Shop / Forge / Inn)
      for (const lm of (zone.landmarks || [])) {
        if (Math.hypot(state.playerX - lm.x, state.playerZ - lm.z) < 3.4) {
          state.inspectedLandmarks.add(lm.id);
          if (lm.healPct) {
            for (const h of state.heroes) {
              const st = computeHeroStats(h);
              h.hp = Math.min(st.maxHp, h.hp + Math.round(st.maxHp * lm.healPct));
              h.mp = Math.min(st.maxMp, h.mp + Math.round(st.maxMp * lm.healPct));
            }
            addPopup(`+${Math.round(lm.healPct * 100)}% HP/MP`, lm.x, 2.2, lm.z, '#4ade80', 'lg');
          } else {
            addPopup(lm.label, lm.x, 2.2, lm.z, '#bae6fd', 'md');
          }
          state.flash = 0.22;
          state.flashColor = [0.68, 0.90, 1.0];
          if (lm.action) {
            emitEvent('building_action', { action: lm.action, label: lm.label, zoneId: zone.id, landmark: lm });
            return { kind: 'building_action', action: lm.action, landmark: lm };
          }
          state.dialogue = {
            speaker: lm.label,
            role: zone.name,
            lines: [lm.lore],
            idx: 0,
          };
          emitEvent('landmark', { id: lm.id, zoneId: zone.id });
          return { kind: 'landmark', landmark: lm };
        }
      }
      // 3. Zone NPCs (prefer voiced cutscenes & side quests, using live patrol positions)
      for (const npc of (zone.npcs || [])) {
        const nRt = state.npcRuntime?.[npc.id];
        const nx = nRt ? nRt.x : npc.x;
        const nz = nRt ? nRt.z : npc.z;
        if (Math.hypot(state.playerX - nx, state.playerZ - nz) < ZONE_INTERACT_RADIUS) {
          const linkedSq = SIDE_QUESTS.find((q) => q.startCutscene === npc.cutsceneId);
          if (linkedSq && state.sideQuests[linkedSq.id] === 'active' && isSideQuestReady(linkedSq.id) && CUTSCENES[linkedSq.endCutscene]) {
            startCutscene(linkedSq.endCutscene);
            return { kind: 'npc', npc, cutsceneId: linkedSq.endCutscene };
          }
          if (npc.cutsceneId && CUTSCENES[npc.cutsceneId]) {
            startCutscene(npc.cutsceneId);
            return { kind: 'npc', npc, cutsceneId: npc.cutsceneId };
          }
          state.dialogue = { speaker: npc.name, role: npc.role, lines: npc.lines.slice(), idx: 0 };
          return { kind: 'npc', npc };
        }
      }
      // 4. Zone encounter trigger (live patrol position)
      if (zone.encounterId && zone.enemyPos && !state.defeatedEncounters.has(zone.encounterId)) {
        const eRt = state.enemyRuntime;
        const ex = eRt ? eRt.x : zone.enemyPos[0];
        const ez = eRt ? eRt.z : zone.enemyPos[1];
        if (Math.hypot(state.playerX - ex, state.playerZ - ez) < ZONE_INTERACT_RADIUS + 0.4) {
          startBattle(zone.encounterId);
          return { kind: 'battle', encounterId: zone.encounterId };
        }
      }
    }

    const era = ERAS[state.eraId];
    // Legacy fallback: 1. Chrono-Gate?
    if (Math.hypot(state.playerX - era.gatePos[0], state.playerZ - era.gatePos[1]) < 3.4) {
      const nextIdx = (ERA_ORDER.indexOf(state.eraId) + 1) % ERA_ORDER.length;
      shiftEra(ERA_ORDER[nextIdx]);
      return { kind: 'gate', eraId: ERA_ORDER[nextIdx] };
    }
    // 2. Encounter trigger?
    if (era.encounterId && !state.defeatedEncounters.has(era.encounterId)) {
      if (Math.hypot(state.playerX - era.encounterPos[0], state.playerZ - era.encounterPos[1]) < 3.6) {
        startBattle(era.encounterId);
        return { kind: 'battle', encounterId: era.encounterId };
      }
    }
    // 3. Chests & Draw Points
    const items = INTERACTABLES_BY_ERA[state.eraId] || [];
    for (const it of items) {
      if (Math.hypot(state.playerX - it.x, state.playerZ - it.z) < 2.8) {
        if (it.kind === 'chest' && !state.openedChests.has(it.id)) {
          return openChestItem(it);
        }
        if (it.kind === 'draw' && !state.drainedPoints.has(it.id)) {
          return drainDrawItem(it);
        }
      }
    }
    // 4. NPCs
    const npcs = NPCS_BY_ERA[state.eraId] || [];
    for (const npc of npcs) {
      if (Math.hypot(state.playerX - npc.x, state.playerZ - npc.z) < 3.0) {
        if (npc.cutsceneId && CUTSCENES[npc.cutsceneId]) {
          startCutscene(npc.cutsceneId);
          return { kind: 'npc', npc, cutsceneId: npc.cutsceneId };
        }
        state.dialogue = { speaker: npc.name, role: npc.role, lines: npc.lines.slice(), idx: 0 };
        return { kind: 'npc', npc };
      }
    }
    return null;
  }

  function isFlankOrBehindApproach(era) {
    if (!era || !era.encounterPos) return false;
    const [ex, ez] = era.encounterPos;
    const dx = state.playerX - ex;
    const dz = state.playerZ - ez;
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-3) return false;
    const facing = typeof era.encounterFacing === 'number'
      ? era.encounterFacing
      : Math.atan2(era.spawn[0] - ex, era.spawn[1] - ez);
    const fx = Math.sin(facing);
    const fz = Math.cos(facing);
    const dot = (dx / dist) * fx + (dz / dist) * fz;
    // dot < 0.25 => approached from flank or behind enemy's forward arc
    return dot < 0.25;
  }

  function startBattle(encounterId, battleOpts = {}) {
    const enc = ENCOUNTERS[encounterId] || (encounterId === 'omega_sentinel' ? FALLBACK_OMEGA_ENCOUNTER : null);
    if (!enc) return false;
    const era = ERAS[enc.era];
    const preemptive = typeof battleOpts.preemptive === 'boolean'
      ? battleOpts.preemptive
      : (state.mode === 'explore' && state.eraId === enc.era && isFlankOrBehindApproach(era));

    state.mode = 'battle';
    state.eraId = enc.era;
    state.ruinPhase = false;
    state.lastSpellElement = null;
    state.wingBreakBurstTimer = 0;
    state.brokenWingSide = null;
    state.summonTimer = 0;
    state.summonName = null;
    state.replaying = false;
    state.replayTime = 0;
    state.dialogue = null;
    state.activeCutscene = null;
    state.nearbyExit = null;
    state.parryWindow = null;
    pendingEnemyAttack = null;
    state.battleLog = [preemptive ? `PREEMPTIVE STRIKE! ${enc.name} caught off guard!` : `${enc.name} engages!`];
    if (battleOpts.fieldStrikeBonus > 0) {
      state.battleLog.push(`FIELD AMBUSH! -${Math.round(battleOpts.fieldStrikeBonus * 100)}% HP opening cleave!`);
    }
    if (battleOpts.openingAssault) {
      state.battleLog.push('BREACH ENGAGED! Press [1] Gunblade Trigger -> [SPACE] on the ring for 1.75× CRIT!');
    }
    state.replayPoses = [];
    state.battleActions = [];
    if (battleOpts.seed !== undefined) resetRng(battleOpts.seed);
    if (enc.id === 'omega_sentinel' || enc.isSuperboss) {
      emitVoice('omega_intro', { speaker: 'Omega Sentinel EX' });
    } else if (enc.isBoss) {
      emitVoice('lavos_intro', { speaker: 'Lavos-Sin' });
    }

    const fieldBonus = battleOpts.fieldStrikeBonus > 0 ? clamp(battleOpts.fieldStrikeBonus, 0, 0.4) : 0;
    const enemies = enc.enemies.map((e) => {
      const bId = resolveBestiaryId(e);
      if (state.bestiary[bId]) state.bestiary[bId].seen = true;
      const startHp = (!enc.isBoss && fieldBonus > 0)
        ? Math.max(1, e.maxHp - Math.round(e.maxHp * fieldBonus))
        : e.maxHp;
      return {
        ...e,
        bestiaryId: bId,
        hp: startHp,
        ct: preemptive ? 62 : 28,
        slowed: false,
        defBroken: false,
        stagger: 0,
        staggered: false,
        staggerTurns: 0,
        statuses: {},
        hurtAnim: 0,
        atkAnim: 0,
        parts: e.parts ? createTargetParts(e.maxHp, e.parts) : [],
      };
    });
    state.activeIds.forEach((id, idx) => {
      const h = getHeroById(id);
      if (preemptive) {
        h.ct = idx === 0 ? 0 : idx * 10;
        h.limit = clamp(h.limit + 40, 0, 100);
      } else {
        h.ct = h.id === 'cael' ? 4 : h.id === 'lyra' ? 14 : 22;
      }
      if (heroHasPassive(h.id, 'first_strike') && !preemptive) {
        h.ct = Math.max(0, h.ct - 10);
      }
      applyAutoGearPassives(h);
      h.atkAnim = 0; h.hurtAnim = 0;
    });

    if (fieldBonus > 0) {
      const cael = getHeroById('cael');
      if (cael) cael.limit = clamp(cael.limit + 20, 0, 100);
    }

    state.battle = {
      encounterId: enc.id,
      name: enc.name,
      isBoss: Boolean(enc.isBoss),
      isSuperboss: Boolean(enc.isSuperboss || enc.id === 'omega_sentinel'),
      isOpeningAssault: Boolean(battleOpts.openingAssault),
      preemptive,
      xp: enc.xp,
      wxp: enc.wxp,
      sphereGain: enc.sphereGain,
      enemies,
      selectedEnemyIdx: 0,
      selectedPartIdx: 0,
      turnActor: null, // { side: 'hero'|'enemy', id }
      enemyActTimer: 0,
      triggerWindow: null, // { heroId, action, t, duration, sweetStart, sweetEnd, hitIndex, totalHits, hitsLanded }
      chainStep: 0,
      risk: 0,
    };

    state.popups.length = 0;

    if (preemptive) {
      addPopup('PREEMPTIVE STRIKE!', 0, 2.9, 1.4, '#38bdf8', 'xl');
      state.cutsceneBanner = { title: 'PREEMPTIVE STRIKE', name: '+40% LIMIT · FIRST TURN', color: '#38bdf8', timer: 1.8 };
      state.flash = 0.52;
      state.flashColor = [0.35, 0.85, 1.0];
      emitEvent('preemptive', { encounterId });
    }

    // Smooth SE(3) sweep into battle camera
    state.cutsceneTrack = createShotTrack([
      {
        id: 'battle_intro',
        duration: 1.35,
        label: enc.isBoss ? 'APOTHEOSIS' : 'ENCOUNTER',
        subtitle: enc.name,
        keyframes: [
          { eye: [10.5, 6.2, 13.0], target: [0, 1.8, -1.5] },
          { eye: [6.4, 4.4, 10.6], target: [0, 1.6, -1.2] },
        ],
      },
    ]);
    state.cutsceneTime = 0;
    recordReplaySample();

    advanceToNextTurn();
    emitEvent('battle_start', { encounterId, preemptive });
    return true;
  }

  function startBossShowcase(battleOpts = {}) {
    shiftEra('inf');
    // Power up party generously for epic boss showcase while leaving all customization live
    state.sphereLevels = Math.max(state.sphereLevels, 6);
    state.spellStock.ultima = Math.max(state.spellStock.ultima, 18);
    state.spellStock.flare = Math.max(state.spellStock.flare, 20);
    statsVersion++;
    for (const h of state.heroes) {
      const st = computeHeroStats(h);
      h.hp = st.maxHp;
      h.mp = st.maxMp;
      h.limit = 100;
    }
    state.pendingAte = null;
    state.openingAssault = null;
    resetImpactState(true);
    state.fieldSlashVfx = null;
    return startBattle('lavos_sin_boss', { preemptive: false, ...(battleOpts?.seed !== undefined ? { seed: battleOpts.seed } : {}) });
  }

  function getAliveHeroes() {
    return state.activeIds.map(getHeroById).filter((h) => h.hp > 0);
  }

  function getAliveEnemies() {
    return state.battle ? state.battle.enemies.filter((e) => e.hp > 0) : [];
  }

  function runCtbSimulation(preview = null) {
    if (!state.battle) return [];
    const actors = [];
    for (const id of state.activeIds) {
      const h = getHeroById(id);
      if (h.hp <= 0) continue;
      const st = computeHeroStats(h);
      let spd = st.spd;
      let ct = h.ct;
      if (preview && (preview.type === 'haste' || preview.type === 'time_warp') && !h.hasted) spd *= 1.42;
      if (preview && preview.actorId === h.id && preview.ctCost) ct += 100 * preview.ctCost;
      actors.push({ side: 'hero', id: h.id, name: h.name, accent: h.accent, ct, spd, tickRate: 1 + spd * 0.04 });
    }
    for (const e of state.battle.enemies) {
      if (e.hp <= 0) continue;
      let spd = e.spd * (e.slowed ? 0.65 : 1.0);
      let ct = e.ct;
      if (preview && (preview.type === 'time_warp' || preview.slowEnemies) && !e.slowed) spd *= 0.65;
      if (preview && preview.delayAmt && (!preview.targetId || preview.targetId === e.id)) ct += preview.delayAmt;
      actors.push({ side: 'enemy', id: e.id, name: e.name, accent: '#f87171', ct, spd, tickRate: 1 + spd * 0.04 });
    }
    const order = [];
    const clones = actors.map((a) => ({ ...a }));
    for (let slot = 0; slot < 8 && clones.length > 0; slot++) {
      clones.sort((a, b) => (a.ct / a.tickRate) - (b.ct / b.tickRate));
      const next = clones[0];
      const dt = Math.max(0, next.ct);
      for (const c of clones) c.ct = Math.max(0, c.ct - dt);
      order.push({ side: next.side, id: next.id, name: next.name, accent: next.accent, slot });
      next.ct += 100 / Math.max(0.5, next.tickRate * 0.65);
    }
    return order;
  }

  function computeCtbTimeline(preview = null) {
    if (!state.battle) return [];
    const order = runCtbSimulation(preview);
    if (!preview) {
      return order.map((entry) => ({ ...entry, deltaSlots: 0 }));
    }
    const baseline = runCtbSimulation(null);
    const baseById = new Map();
    for (const entry of baseline) {
      if (!baseById.has(entry.id)) baseById.set(entry.id, []);
      baseById.get(entry.id).push(entry.slot);
    }
    const seenCount = new Map();
    return order.map((entry) => {
      const occ = seenCount.get(entry.id) || 0;
      seenCount.set(entry.id, occ + 1);
      const baseSlots = baseById.get(entry.id);
      const baseSlot = baseSlots && occ < baseSlots.length ? baseSlots[occ] : 8;
      // Positive deltaSlots = moved earlier/sooner; negative = pushed later
      return { ...entry, deltaSlots: baseSlot - entry.slot };
    });
  }

  function advanceToNextTurn() {
    if (!state.battle) return;
    const aliveE = getAliveEnemies();
    if (aliveE.length === 0) { finishVictory(); return; }
    const aliveH = getAliveHeroes();
    if (aliveH.length === 0) { state.mode = 'defeat'; return; }

    // Ensure selected enemy is alive
    if (!state.battle.enemies[state.battle.selectedEnemyIdx] || state.battle.enemies[state.battle.selectedEnemyIdx].hp <= 0) {
      state.battle.selectedEnemyIdx = state.battle.enemies.findIndex((e) => e.hp > 0);
      state.battle.selectedPartIdx = 0;
    }

    const tl = computeCtbTimeline();
    if (tl.length === 0) return;
    const first = tl[0];
    // Pull everyone's CT down proportionally so the winner sits at 0
    let minCt = Infinity;
    for (const id of state.activeIds) {
      const h = getHeroById(id);
      if (h.hp > 0) minCt = Math.min(minCt, h.ct);
    }
    for (const e of aliveE) minCt = Math.min(minCt, e.ct);
    if (Number.isFinite(minCt) && minCt > 0) {
      for (const id of state.activeIds) { const h = getHeroById(id); if (h.hp > 0) h.ct = Math.max(0, h.ct - minCt); }
      for (const e of aliveE) e.ct = Math.max(0, e.ct - minCt);
    }

    state.battle.turnActor = { side: first.side, id: first.id };
    if (first.side === 'hero') {
      const h = getHeroById(first.id);
      if (h) tickUnitStatuses(h, computeHeroStats(h).maxHp, true);
    } else if (first.side === 'enemy') {
      const en = aliveE.find((e) => e.id === first.id);
      if (en) tickUnitStatuses(en, en.maxHp, false);
      state.battle.enemyActTimer = 0.85;
    }
  }

  function checkBossPhaseTransition(enemy) {
    if (!enemy || enemy.kind !== 'boss' || state.ruinPhase) return;
    const halo = enemy.parts?.find((p) => p.id === 'halo_crown');
    if (enemy.hp <= enemy.maxHp * 0.5 || (halo && halo.broken)) {
      state.ruinPhase = true;
      state.flash = 1.0;
      state.traumaShake = 1.0;
      state.flashColor = [1.0, 0.25, 0.12];
      state.spellVortexTimer = 2.6;
      state.spellVortexColor = [1.0, 0.28, 0.08];
      logBattle('WORLD OF RUIN! Lavos-Sin sheds its halo — Apotheosis begins!');
      addPopup('WORLD OF RUIN!', enemy.x, 4.6, enemy.z, '#ff6b4a', 'xl');
      state.cutsceneTrack = createShotTrack([
        {
          id: 'ruin_shift',
          duration: 2.2,
          label: 'PHASE II · WORLD OF RUIN',
          subtitle: 'Lavos-Sin: Angelic Apotheosis',
          keyframes: [
            { eye: [-5.8, 3.0, 4.2], target: [enemy.x, 2.8, enemy.z] },
            { eye: [6.2, 5.2, 10.2], target: [0, 1.8, -1.6] },
          ],
        },
      ]);
      state.cutsceneTime = 0;
      emitVoice('lavos_ruin_phase', { speaker: 'Lavos-Sin' });
      emitEvent('phase_ruin');
    }
  }

  function applyDamageToEnemy(enemy, rawDmg, opts = {}) {
    const partIdx = opts.partIdx ?? -1;
    let part = null;
    if (enemy.parts && enemy.parts.length > 0 && partIdx >= 0 && enemy.parts[partIdx]) {
      part = enemy.parts[partIdx];
    }
    const defEff = enemy.defBroken ? enemy.def * 0.45 : enemy.def;
    const isWeak = Boolean(opts.element && opts.element === enemy.weak);
    const weakMul = isWeak ? 1.45 : 1.0;
    const critMul = opts.isCrit ? 1.75 : 1.0;
    const staggerMul = enemy.staggered ? 1.8 : 1.0;
    const dmg = Math.max(12, Math.round((rawDmg - defEff * 0.65) * weakMul * critMul * (opts.partMul || 1.0) * staggerMul));

    const wasAlive = enemy.hp > 0;
    enemy.hp = Math.max(0, enemy.hp - dmg);
    enemy.hurtAnim = 0.42;
    state.stats.maxHit = Math.max(state.stats.maxHit, dmg);
    if (opts.isCrit) state.stats.crits += 1;

    // Stagger / Break Gauge buildup (bosses require sustained pressure to stagger)
    let staggeredNow = false;
    if (wasAlive && enemy.hp > 0 && !enemy.staggered) {
      let sGain = 12;
      if (isWeak) sGain += 30;
      if (opts.isBreak || (opts.partMul && opts.partMul > 1.25)) sGain += 26;
      if (opts.isCrit) sGain += 16;
      if (opts.staggerBoost) sGain = Math.round(sGain * 1.35);
      if (enemy.kind === 'boss') sGain = Math.max(4, Math.round(sGain * 0.45));
      enemy.stagger = Math.min(100, (enemy.stagger || 0) + sGain);
      if (enemy.stagger >= 100) {
        enemy.stagger = 100;
        enemy.staggered = true;
        enemy.staggerTurns = 2;
        staggeredNow = true;
        if (!enemy.statuses) enemy.statuses = {};
        enemy.statuses.stagger = 2;
        enemy.ct += 70;
        state.traumaShake = Math.min(1.2, state.traumaShake + 0.45);
        triggerHitstop(90, 'stagger');
        pushWorldRipple(enemy.x, enemy.z, 0.16, 1.15, 'stagger');
        state.flash = Math.max(state.flash, 0.55);
        state.flashColor = [1.0, 0.85, 0.25];
        addStyle(28);
        addPopup('STAGGER! 1.8×', enemy.x, 3.8, enemy.z, '#facc15', 'xl');
        logBattle(`STAGGER! ${enemy.name}'s guard shattered (1.8× DMG)!`);
        emitVoice('vivi_stagger', { speaker: 'Vivi-Lucca' });
        emitEvent('stagger', { enemyId: enemy.id, name: enemy.name });
      }
    }

    // Track bestiary defeat & award material drop
    if (wasAlive && enemy.hp <= 0) {
      const bId = enemy.bestiaryId || resolveBestiaryId(enemy);
      if (state.bestiary[bId]) state.bestiary[bId].defeated += 1;
      const bEntry = BESTIARY_CATALOG[bId];
      if (bEntry && bEntry.drops && bEntry.drops.length > 0) {
        const dropId = bEntry.drops[Math.floor(nextRand() * bEntry.drops.length)];
        state.materials[dropId] = (state.materials[dropId] || 0) + 1;
        const mName = MATERIALS_CATALOG[dropId]?.name || dropId;
        addPopup(`+1 ${mName}`, enemy.x, 3.1, enemy.z, '#38bdf8', 'sm');
        logBattle(`Dropped ${mName}!`);
      }
    }

    let partBrokenNow = false;
    if (part && !part.broken) {
      const res = resolveTacticalStrike({
        atk: dmg * 0.65,
        def: 0,
        risk: state.battle.risk,
        part,
        chainStep: state.battle.chainStep,
        rollHit: 0.01,
        rollCrit: opts.isCrit ? 0.01 : 0.99,
      });
      part.hp = res.partHpAfter;
      if (res.newlyBroken) {
        part.broken = true;
        partBrokenNow = true;
        state.stats.partsBroken += 1;
        state.wingBreakBurstTimer = 1.6;
        state.brokenWingSide = part.id === 'wing_magitek' ? 'left' : part.id === 'wing_chrono' ? 'right' : 'halo';
        state.traumaShake = Math.min(1.2, state.traumaShake + 0.6);
        if (!staggeredNow) triggerHitstop(75, 'part_break');
        pushWorldRipple(enemy.x, enemy.z, 0.14, 1.0, 'part_break');
        addStyle(32);
        logBattle(`PART BREAK! ${part.name} shattered — ${part.effect}!`);
        addPopup(`BREAK! ${part.name}`, enemy.x + (part.offset[0] || 0), 3.6, enemy.z, '#facc15', 'lg');
        if (part.id === 'wing_chrono') {
          enemy.slowed = true;
          enemy.ct += 55;
        }
        if (enemy.kind === 'boss') {
          emitVoice('lavos_wing_break', { speaker: 'Lavos-Sin' });
        }
        emitEvent('part_break', { partId: part.id, side: state.brokenWingSide });
      }
    }

    if (!staggeredNow && !partBrokenNow) {
      if (opts.isCrit) {
        if (!opts.skipHitstop) triggerHitstop(45, 'crit');
        pushWorldRipple(enemy.x, enemy.z, 0.09, 0.82, 'crit');
      } else {
        pushWorldRipple(enemy.x, enemy.z, 0.06, 0.42, 'hit');
      }
    }

    const color = opts.isCrit ? '#fde047' : weakMul > 1 ? '#38bdf8' : '#ffffff';
    addPopup(`${dmg}${opts.isCrit ? '!' : ''}`, enemy.x + (nextRand() - 0.5) * 0.8, 2.3 + nextRand() * 0.6, enemy.z, color, opts.isCrit ? 'xl' : 'md');
    addStyle(opts.isCrit ? 22 : 12);
    checkBossPhaseTransition(enemy);
    return { dmg, partBrokenNow, defeated: enemy.hp <= 0 };
  }

  function recordReplaySample() {
    if (state.replayPoses.length >= 240) return;
    const p = state.cameraPose;
    state.replayPoses.push(Float64Array.from(p));
  }

  function executeHeroAction(action) {
    if (state.mode !== 'battle' || !state.battle || !state.battle.turnActor) return { ok: false, reason: 'NO_ACTIVE_TURN' };
    if (state.battle.turnActor.side !== 'hero') return { ok: false, reason: 'ENEMY_TURN' };
    const hero = getHeroById(state.battle.turnActor.id);
    if (!hero || hero.hp <= 0) return { ok: false, reason: 'HERO_KO' };

    // Handle Gunblade Trigger / Multi-Step Renzokuken chain start if requested
    if (action.kind === 'skill' && !action.skipTrigger) {
      const sk = hero.skills.find((s) => s.id === action.skillId);
      if (sk && sk.trigger && !state.battle.triggerWindow) {
        const isChain = sk.id === 'omnislash_rift' || (sk.triggerHits && sk.triggerHits > 1);
        const totalHits = isChain ? (sk.triggerHits || 3) : 1;
        state.battle.triggerWindow = {
          heroId: hero.id,
          action,
          t: 0,
          duration: 1.05,
          sweetStart: isChain ? 0.54 : 0.56,
          sweetEnd: 0.84,
          hitIndex: 0,
          totalHits,
          hitsLanded: 0,
        };
        return { ok: true, awaitingTrigger: true, totalHits };
      }
    }
    if (Array.isArray(state.battleActions) && state.battleActions.length < 512) {
      state.battleActions.push({
        t: Number(state.stats.turnsTaken || 0),
        actor: hero.id,
        kind: String(action.kind || ''),
        id: action.skillId || action.techId || action.itemId || null,
        enemyIdx: Number.isInteger(action.enemyIdx) ? action.enemyIdx : state.battle.selectedEnemyIdx,
      });
    }

    const isCrit = Boolean(action.triggerHit);
    const hs = computeHeroStats(hero);
    const b = state.battle;
    const targetEnemy = b.enemies[clamp(action.enemyIdx ?? b.selectedEnemyIdx, 0, b.enemies.length - 1)] || getAliveEnemies()[0];
    if (!targetEnemy) return { ok: false, reason: 'NO_TARGET' };
    const partIdx = action.partIdx ?? b.selectedPartIdx;

    let ctCost = 1.0;
    const supportId = hero.materia[1];
    const magicId = hero.materia[0];
    const magicMat = MATERIA_CATALOG[magicId];
    const hasStaggerBoost = heroHasPassive(hero.id, 'stagger_boost');
    const hasDualStrike = heroHasPassive(hero.id, 'dual_strike');
    const hasHealBoost = heroHasPassive(hero.id, 'heal_boost');
    const hasTriggerBoost = heroHasPassive(hero.id, 'trigger_boost');
    const heroSilenced = hasStatus(hero, 'silence');
    const heroBlinded = hasStatus(hero, 'blind');
    hero.atkAnim = 0.55;
    state.stats.turnsTaken += 1;

    if (action.kind === 'materia') {
      if (heroSilenced) {
        logBattle(`${hero.name} is Silenced!`);
        return { ok: false, reason: 'SILENCED' };
      }
      if (!magicMat) return { ok: false, reason: 'NO_MATERIA' };
      if (hero.mp < magicMat.mp) return { ok: false, reason: 'LOW_MP' };
      hero.mp -= magicMat.mp;
      if (supportId === 'swift_cast') ctCost = 0.70;
      const isAll = supportId === 'all' || magicMat.aoe;

      if (magicMat.heal) {
        const healAmt = Math.round(hs.mag * 4.8 * magicMat.power * (hasHealBoost ? 1.3 : 1.0));
        for (const id of state.activeIds) {
          const ally = getHeroById(id);
          const as = computeHeroStats(ally);
          ally.hp = Math.min(as.maxHp, ally.hp + healAmt);
        }
        setSpellElement('holy');
        state.spellVortexTimer = 1.0;
        addPopup(`+${healAmt}`, 0, 2.2, 3.2, '#4ade80', 'lg');
        logBattle(`${hero.name} casts ${magicMat.spell}${isAll ? ' [ALL]' : ''}! +${healAmt} HP!`);
      } else if (magicMat.haste) {
        for (const id of state.activeIds) applyStatus(getHeroById(id), 'haste', 4, true);
        statsVersion++;
        setSpellElement('chrono');
        state.spellVortexTimer = 1.0;
        logBattle(`${hero.name} casts Haste! Party CTB accelerated!`);
        addPopup('HASTE!', 0, 2.4, 3.2, '#c084fc', 'lg');
      } else {
        setSpellElement(magicMat.element || 'aether');
        const targets = isAll ? getAliveEnemies() : [targetEnemy];
        let totalDmg = 0;
        for (const en of targets) {
          const res = applyDamageToEnemy(en, hs.mag * 4.6 * magicMat.power * (isAll && targets.length > 1 ? 0.85 : 1.0), {
            element: magicMat.element, partIdx: en === targetEnemy ? partIdx : -1, isCrit, staggerBoost: hasStaggerBoost,
          });
          totalDmg += res.dmg;
        }
        if (supportId === 'hp_absorb') {
          const drain = Math.round(totalDmg * 0.30);
          hero.hp = Math.min(hs.maxHp, hero.hp + drain);
          addPopup(`+${drain}`, 0, 1.9, 3.0, '#34d399', 'sm');
        }
        if (supportId === 'added_cut' && targetEnemy.hp > 0) {
          applyDamageToEnemy(targetEnemy, hs.str * 2.2, { isCrit: false, staggerBoost: hasStaggerBoost });
          logBattle(`Added-Cut triggers a bonus slash!`);
        }
        state.spellVortexTimer = 1.1;
        state.spellVortexColor = magicMat.rgb;
        state.flash = 0.55;
        state.flashColor = magicMat.rgb;
        logBattle(`${hero.name} casts ${magicMat.spell}${isAll ? ' [ALL]' : ''}!`);
      }
    } else if (action.kind === 'draw') {
      const spId = targetEnemy.drawSpell || 'fira';
      const amt = 8 + Math.floor(hs.mag * 0.14);
      state.spellStock[spId] = Math.min(100, (state.spellStock[spId] || 0) + amt);
      statsVersion++;
      state.quest = applyQuestEvent(state.quest, { type: 'draw', id: spId }).state;
      addPopup(`DREW ${amt} ${JUNCTION_SPELLS[spId]?.name || spId}`, targetEnemy.x, 3.0, targetEnemy.z, '#38bdf8', 'lg');
      logBattle(`${hero.name} draws ${amt}× ${JUNCTION_SPELLS[spId]?.name || spId}!`);
      ctCost = 0.85;
    } else if (action.kind === 'dual_tech') {
      const tech = DUAL_TECHS.find((t) => t.id === action.techId);
      if (!tech) return { ok: false, reason: 'NO_TECH' };
      const hA = getHeroById(tech.heroes[0]);
      const hB = getHeroById(tech.heroes[1]);
      if (hA.mp < tech.mp * 0.5 || hB.mp < tech.mp * 0.5) return { ok: false, reason: 'LOW_MP' };
      hA.mp -= Math.round(tech.mp * 0.5);
      hB.mp -= Math.round(tech.mp * 0.5);
      state.stats.techsUsed += 1;
      setSpellElement(tech.element || 'aether');
      for (const en of getAliveEnemies()) {
        applyDamageToEnemy(en, (computeHeroStats(hA).str + computeHeroStats(hB).mag) * 2.8 * tech.power, {
          element: tech.element, isCrit: true, partMul: tech.partMul || 1.25, partIdx: en === targetEnemy ? partIdx : -1,
        });
        if (tech.delayAmt) en.ct += tech.delayAmt;
      }
      if (tech.healPct) {
        for (const id of state.activeIds) {
          const al = getHeroById(id);
          const as = computeHeroStats(al);
          al.hp = Math.min(as.maxHp, al.hp + Math.round(as.maxHp * tech.healPct));
        }
      }
      state.cutsceneBanner = { title: 'DUAL TECH', name: tech.name, color: tech.color, timer: 1.8 };
      state.spellVortexTimer = 1.5;
      state.flash = 0.8;
      state.flashColor = state.spellVortexColor.slice();
      emitVoice(`tech_${tech.id}`, { speaker: `${hA.name} & ${hB.name}` });
      logBattle(`DUAL TECH: ${tech.name}!`);
    } else if (action.kind === 'triple_tech') {
      const tech = TRIPLE_TECHS.find((t) => t.id === action.techId);
      if (!tech) return { ok: false, reason: 'NO_TECH' };
      for (const hid of tech.heroes) {
        const hh = getHeroById(hid);
        hh.mp = Math.max(0, hh.mp - Math.round(tech.mp / 3));
        hh.limit = Math.max(0, hh.limit - 25);
      }
      state.stats.techsUsed += 1;
      setSpellElement(tech.element || 'aether');
      const prevTripleHs = state.hitstopTotalMs;
      for (const en of getAliveEnemies()) {
        applyDamageToEnemy(en, hs.str * 6.5 * tech.power * 0.65 + hs.mag * 6.2 * tech.power * 0.45, {
          element: tech.element, isCrit: true, partMul: 1.55, partIdx: en === targetEnemy ? partIdx : -1, skipHitstop: true,
        });
      }
      if (state.hitstopTotalMs === prevTripleHs || state.lastImpactKind !== 'stagger') {
        triggerHitstop(85, 'limit');
      }
      pushRipple(0.5, 0.42, 0.22, 1.25, 'limit');
      if (tech.healPct) {
        for (const id of state.activeIds) {
          const al = getHeroById(id);
          const as = computeHeroStats(al);
          al.hp = Math.min(as.maxHp, al.hp + Math.round(as.maxHp * tech.healPct));
        }
      }
      state.cutsceneBanner = { title: 'TRIPLE TECH', name: tech.name, color: tech.color, timer: 2.3 };
      state.cutsceneTrack = createShotTrack([
        {
          id: 'triple_cutscene',
          duration: 1.8,
          label: 'TRIPLE TECH',
          subtitle: tech.name,
          keyframes: [
            { eye: [-6.8, 3.2, 7.6], target: [0, 1.8, -1.6] },
            { eye: [7.2, 4.8, 9.8], target: [0, 1.8, -1.6] },
          ],
        },
      ]);
      state.cutsceneTime = 0;
      state.spellVortexTimer = 2.1;
      state.spellVortexColor = [1.0, 0.90, 0.25];
      state.flash = 0.95;
      state.traumaShake = 0.85;
      state.flashColor = [1.0, 0.95, 0.65];
      emitVoice(`tech_${tech.id}`, { speaker: hero.name });
      logBattle(`TRIPLE TECH: ${tech.name}!`);
    } else if (action.kind === 'swap') {
      swapActiveHero(action.activeIdx ?? state.activeIds.indexOf(hero.id), action.reserveId ?? state.reserveId);
      ctCost = 0.1;
    } else {
      // Standard Skill / Limit / Summon
      const sk = hero.skills.find((s) => s.id === action.skillId) || hero.skills[0];
      if (heroSilenced && (sk.kind === 'magic' || sk.kind === 'heal' || sk.kind === 'haste')) {
        logBattle(`${hero.name} is Silenced and cannot cast ${sk.name}!`);
        return { ok: false, reason: 'SILENCED' };
      }
      if (sk.mp > 0) {
        if (hero.mp < sk.mp) return { ok: false, reason: 'LOW_MP' };
        hero.mp -= sk.mp;
      }
      if (sk.limitCost) {
        if (hero.limit < sk.limitCost) return { ok: false, reason: 'LOW_LIMIT' };
        hero.limit = 0;
      }
      ctCost = sk.ctCost ?? 1.0;

      if (sk.kind === 'summon') {
        const esp = ESPER_CATALOG[hero.esper] || ESPER_CATALOG.bahamut;
        state.summonTimer = 3.2;
        state.summonName = esp.name;
        state.spellVortexTimer = 2.6;
        setSpellElement(esp.element || 'aether');
        state.flash = 0.9;
        state.flashColor = [0.82, 0.62, 1.0];
        state.cutsceneBanner = { title: esp.name.toUpperCase(), name: esp.summonTitle, color: esp.color, timer: 2.6 };
        const summonVoice = hero.id === 'lyra' && esp.id === 'bahamut' ? 'lyra_bahamut_call' : `${hero.id}_${sk.id}`;
        emitVoice(summonVoice, { speaker: hero.name });
        const prevSummonHs = state.hitstopTotalMs;
        for (const en of getAliveEnemies()) {
          applyDamageToEnemy(en, hs.mag * 5.8 * esp.summonPower, { element: esp.element, isCrit: true, partMul: 1.45, partIdx: en === targetEnemy ? partIdx : -1, staggerBoost: hasStaggerBoost, skipHitstop: true });
        }
        if (state.hitstopTotalMs === prevSummonHs || state.lastImpactKind !== 'stagger') {
          triggerHitstop(85, 'summon');
        }
        pushRipple(0.5, 0.42, 0.22, 1.25, 'summon');
        if (esp.reviveParty) {
          for (const id of state.activeIds) {
            const al = getHeroById(id);
            const as = computeHeroStats(al);
            al.hp = as.maxHp;
          }
        }
        logBattle(`${hero.name} summons ${esp.name}: ${esp.summonTitle}!`);
        emitEvent('summon', { esperId: esp.id, name: esp.name });
      } else if (sk.kind === 'heal') {
        const amt = Math.round(hs.mag * 4.6 * (sk.power || 2.0) * (hasHealBoost ? 1.3 : 1.0));
        for (const id of state.activeIds) {
          const al = getHeroById(id);
          const as = computeHeroStats(al);
          al.hp = Math.min(as.maxHp, al.hp + amt);
          clearNegativeStatuses(al, true);
        }
        setSpellElement('holy');
        state.spellVortexTimer = 1.0;
        emitVoice(`${hero.id}_${sk.id}`, { speaker: hero.name });
        addPopup(`+${amt}`, 0, 2.2, 3.0, '#4ade80', 'lg');
        logBattle(`${hero.name} sings ${sk.name}! Party healed +${amt}!`);
      } else if (sk.kind === 'haste') {
        for (const id of state.activeIds) applyStatus(getHeroById(id), 'haste', 4, true);
        statsVersion++;
        for (const en of getAliveEnemies()) applyStatus(en, 'slow', 3, false);
        setSpellElement('chrono');
        state.spellVortexTimer = 1.2;
        emitVoice(`${hero.id}_${sk.id}`, { speaker: hero.name });
        addPopup('HASTE / SLOW', 0, 2.4, 2.0, '#c084fc', 'lg');
        logBattle(`${hero.name} casts Time-Warp! Party Hasted, Foes Slowed!`);
      } else {
        const hitsLanded = action.hitsLanded ?? (isCrit ? 1 : 0);
        const totalHits = action.totalHits ?? 1;
        const isChainLimit = sk.id === 'omnislash_rift' && totalHits > 1;
        const chainMul = isChainLimit ? (1 + hitsLanded * 0.32) : 1.0;
        const trigMul = (isCrit && hasTriggerBoost) ? 1.2 : 1.0;
        const baseAtk = (sk.kind === 'magic' ? hs.mag * 5.2 : hs.str * 4.4) * (sk.power || 1.0) * chainMul * trigMul;
        const targets = sk.aoe ? getAliveEnemies() : [targetEnemy];
        const hits = sk.hits || 1;
        const elem = sk.element || (hero.id === 'cael' ? magicMat?.element : null) || null;
        const isPhysical = sk.kind !== 'magic';
        emitVoice(`${hero.id}_${sk.id}`, { speaker: hero.name });
        if (elem) {
          setSpellElement(elem);
          if (sk.kind === 'magic' || sk.kind === 'limit' || sk.aoe) state.spellVortexTimer = Math.max(state.spellVortexTimer, 1.15);
        }
        const isLimitSkill = sk.kind === 'limit' || isChainLimit;
        const prevSkHs = state.hitstopTotalMs;
        if (isPhysical && heroBlinded && !isCrit && nextRand() < 0.35) {
          addPopup('BLIND MISS', targetEnemy.x, 3.0, targetEnemy.z, '#94a3b8', 'md');
          logBattle(`${hero.name}'s ${sk.name} missed due to Blind!`);
        } else {
          for (let hi = 0; hi < hits; hi++) {
            for (const en of targets) {
              if (en.hp <= 0) continue;
              applyDamageToEnemy(en, baseAtk / (hits > 1 ? 1.25 : 1.0), {
                element: elem,
                isCrit,
                isBreak: sk.kind === 'break',
                staggerBoost: hasStaggerBoost,
                partIdx: en === targetEnemy ? partIdx : -1,
                partMul: sk.partMul || 1.0,
                skipHitstop: isLimitSkill,
              });
              if (hasDualStrike && en.hp > 0 && isPhysical) {
                applyDamageToEnemy(en, baseAtk * 0.35, { element: elem, isCrit: false, staggerBoost: hasStaggerBoost });
              }
              if (sk.kind === 'break') en.defBroken = true;
              if (sk.kind === 'delay') en.ct += sk.delayAmt || 40;
            }
          }
        }
        if (sk.kind === 'steal') {
          const spId = targetEnemy.drawSpell || 'haste';
          state.spellStock[spId] = Math.min(100, (state.spellStock[spId] || 0) + 6);
          statsVersion++;
          addPopup(`STOLE ${JUNCTION_SPELLS[spId]?.name || spId}`, targetEnemy.x, 3.2, targetEnemy.z, '#34d399', 'md');
        }
        if (isLimitSkill) {
          if (state.hitstopTotalMs === prevSkHs || state.lastImpactKind !== 'stagger') {
            triggerHitstop(85, 'limit');
          }
          pushRipple(0.5, 0.42, 0.22, 1.25, 'limit');
        }
        if (isChainLimit) {
          state.traumaShake = Math.min(1.2, state.traumaShake + 0.55);
          state.flash = 0.92;
          state.flashColor = [1.0, 0.94, 0.55];
          state.spellVortexTimer = 1.8;
          state.cutsceneBanner = {
            title: 'OMNISLASH RIFT',
            name: hitsLanded === totalHits ? `PERFECT ${hitsLanded}/${totalHits} CHAIN!` : `${hitsLanded}/${totalHits} TRIGGER FINISHER`,
            color: '#fde047',
            timer: 1.6,
          };
          logBattle(`${hero.name} finishes ${sk.name} [${hitsLanded}/${totalHits} HITS]!`);
        } else if (isCrit) {
          state.flash = 0.72;
          state.flashColor = [1.0, 0.90, 0.45];
          state.cutsceneBanner = { title: 'RENZOKUKEN', name: 'TRIGGER CRITICAL!', color: '#fde047', timer: 1.0 };
          logBattle(`${hero.name} uses ${sk.name} [TRIGGER CRIT!]!`);
        } else {
          logBattle(`${hero.name} uses ${sk.name}!`);
        }
      }
    }

    addHeroLimit(hero, isCrit ? 28 : 16);
    hero.wxp += 22;
    statsVersion++;
    if (hero.id === 'cael') state.weaponProgress = evalWeaponProgression(hero.wxp);
    if (heroHasPassive(hero.id, 'first_strike')) ctCost *= 0.88;
    hero.ct += Math.round(100 * ctCost);
    b.chainStep = Math.min(4, b.chainStep + 1);
    b.risk = Math.min(100, b.risk + 8);
    recordReplaySample();
    advanceToNextTurn();
    return { ok: true, isCrit };
  }

  function fireTriggerInput() {
    const tw = state.battle?.triggerWindow;
    if (!tw) return { hit: false, active: false };
    const hit = tw.t >= tw.sweetStart && tw.t <= tw.sweetEnd;
    const totalHits = tw.totalHits || 1;
    const finishedIdx = tw.hitIndex || 0;

    if (hit) {
      tw.hitsLanded = (tw.hitsLanded || 0) + 1;
      emitVoice('cael_gunblade_crit', { speaker: 'Cael' });
      if (totalHits > 1) {
        const hero = getHeroById(tw.heroId);
        const hs = computeHeroStats(hero);
        const b = state.battle;
        const targetEnemy = b.enemies[clamp(tw.action.enemyIdx ?? b.selectedEnemyIdx, 0, b.enemies.length - 1)] || getAliveEnemies()[0];
        state.traumaShake = Math.min(1.2, state.traumaShake + 0.36);
        state.flash = Math.max(state.flash, 0.55);
        state.flashColor = [1.0, 0.92, 0.45];
        hero.atkAnim = 0.45;
        if (targetEnemy && targetEnemy.hp > 0) {
          const bonusMul = 1.0 + tw.hitsLanded * 0.22;
          applyDamageToEnemy(targetEnemy, hs.str * 1.45 * bonusMul, {
            element: 'aether',
            isCrit: true,
            partIdx: tw.action.partIdx ?? b.selectedPartIdx,
          });
          logBattle(`RENZOKUKEN HIT ${finishedIdx + 1}/${totalHits}!`);
        }
      }
    } else if (totalHits > 1) {
      const targetEnemy = state.battle.enemies[clamp(tw.action.enemyIdx ?? state.battle.selectedEnemyIdx, 0, state.battle.enemies.length - 1)];
      if (targetEnemy) addPopup('MISS', targetEnemy.x, 3.0, targetEnemy.z, '#94a3b8', 'md');
    }

    const hitsLanded = tw.hitsLanded || 0;
    const allEnemiesDown = getAliveEnemies().length === 0;
    if (finishedIdx + 1 < totalHits && !allEnemiesDown) {
      tw.hitIndex = finishedIdx + 1;
      tw.t = 0;
      tw.duration = Math.max(0.82, 1.02 - tw.hitIndex * 0.08);
      return { hit, active: true, hitIndex: finishedIdx, totalHits, hitsLanded, complete: false };
    }

    const saved = { ...tw.action, skipTrigger: true, triggerHit: hitsLanded > 0, hitsLanded, totalHits };
    state.battle.triggerWindow = null;
    if (allEnemiesDown) {
      state.stats.turnsTaken += 1;
      recordReplaySample();
      advanceToNextTurn();
    } else {
      executeHeroAction(saved);
    }
    return { hit, active: true, hitIndex: finishedIdx, totalHits, hitsLanded, complete: true };
  }

  function triggerParryInput() {
    const pw = state.parryWindow;
    if (!pw || !pw.active || pw.resolved) {
      return { hit: false, perfect: false, dmgMul: 1.0, active: false };
    }
    const ratio = pw.duration > 0 ? pw.t / pw.duration : 0;
    const hit = ratio >= 0.30 && ratio <= 0.88;
    const perfect = ratio >= 0.50 && ratio <= 0.74;
    const dmgMul = perfect ? 0.2 : hit ? 0.5 : 1.0;
    pw.resolved = true;
    pw.active = false;
    pw.perfect = perfect;
    pw.dmgMul = dmgMul;
    state.parryWindow = null;

    if (hit) {
      const bonusLimit = perfect ? 30 : 18;
      for (const id of state.activeIds) addHeroLimit(getHeroById(id), bonusLimit);
      addStyle(perfect ? 22 : 12);
      state.flash = Math.max(state.flash, perfect ? 0.65 : 0.4);
      if (perfect) triggerHitstop(75, 'parry', 0.28);
      pushWorldRipple(0, 3.0, perfect ? 0.15 : 0.10, perfect ? 1.05 : 0.65, 'parry');
      state.flashColor = [0.62, 0.92, 1.0];
      const parryVoice = state.activeIds.includes('garnet') && nextRand() < 0.45 ? 'garnet_parry' : 'cael_parry';
      emitVoice(parryVoice, { speaker: parryVoice === 'garnet_parry' ? 'Garnet-Locke' : 'Cael' });
      addPopup(perfect ? 'PERFECT PARRY!' : 'PARRY!', 0, 2.9, 3.0, '#38bdf8', 'xl');
      logBattle(perfect ? 'PERFECT PARRY! Incoming damage cut by 80%!' : 'PARRY! Incoming damage halved!');
      emitEvent('parry', { perfect, dmgMul });
    }

    const pending = pendingEnemyAttack;
    pendingEnemyAttack = null;
    if (pending && state.mode === 'battle' && state.battle) {
      const en = state.battle.enemies.find((e) => e.id === pending.enemyId && e.hp > 0);
      if (en) executeEnemyTurn(en, dmgMul);
      else advanceToNextTurn();
    }
    return { hit, perfect, dmgMul, active: true };
  }

  function executeEnemyTurn(enemy, parryDmgMul = 1.0) {
    const alive = getAliveHeroes();
    if (alive.length === 0) { state.mode = 'defeat'; return; }
    enemy.atkAnim = 0.6;
    const isBoss = enemy.kind === 'boss';
    const reactorAlive = enemy.parts?.some((p) => p.id === 'wing_magitek' && !p.broken);
    const pendulumAlive = enemy.parts?.some((p) => p.id === 'wing_chrono' && !p.broken);

    if (isBoss && state.ruinPhase) {
      const baseDmg = Math.round(enemy.str * (reactorAlive ? 2.45 : 1.75) * parryDmgMul);
      for (const h of alive) {
        const as = computeHeroStats(h);
        const shellMul = hasStatus(h, 'shell') ? 0.5 : 1.0;
        const taken = Math.max(12, Math.round((baseDmg - as.vit * 0.8) * shellMul));
        h.hp = Math.max(0, h.hp - taken);
        h.hurtAnim = 0.45;
        addHeroLimit(h, 22);
      }
      state.flash = 0.68;
      state.flashColor = [1.0, 0.25, 0.14];
      state.cutsceneBanner = { title: 'LAVOS-SIN', name: reactorAlive ? 'MAKO-MEGAFLARE' : 'HOLLOW NOVA', color: '#fb7185', timer: 1.4 };
      emitVoice('lavos_ultimate', { speaker: 'Lavos-Sin' });
      addPopup(`-${baseDmg}`, 0, 2.2, 3.0, '#fb7185', 'xl');
      logBattle(`Lavos-Sin unleashes ${reactorAlive ? 'Mako-Megaflare' : 'weakened Hollow Nova'}!`);
    } else if (isBoss && pendulumAlive && nextRand() < 0.45) {
      for (const h of alive) h.ct += 28;
      addPopup('TIME COMPRESSION', 0, 2.6, 2.0, '#c084fc', 'lg');
      logBattle(`Lavos-Sin casts Time Compression! Party delayed.`);
    } else {
      const victim = alive[Math.floor(nextRand() * alive.length)];
      const vs = computeHeroStats(victim);
      const protMul = hasStatus(victim, 'protect') ? 0.5 : 1.0;
      const taken = Math.max(8, Math.round((enemy.str * 2.2 - vs.vit * 0.7) * protMul * parryDmgMul));
      victim.hp = Math.max(0, victim.hp - taken);
      victim.hurtAnim = 0.42;
      addHeroLimit(victim, 18);
      if (state.time - lastHurtVoiceTime >= HURT_VOICE_COOLDOWN && parryDmgMul >= 1.0) {
        lastHurtVoiceTime = state.time;
        emitVoice(`${victim.id}_hurt`, { speaker: victim.name });
      }
      addPopup(`-${taken}`, 0, 2.0, 3.2, parryDmgMul < 1.0 ? '#38bdf8' : '#f87171', 'md');
      logBattle(`${enemy.name} strikes ${victim.name} for ${taken}${parryDmgMul < 1.0 ? ' (PARRIED!)' : ''}!`);
    }
    enemy.ct += 105;
    advanceToNextTurn();
  }

  function finishVictory() {
    const b = state.battle;
    if (!b) return;
    state.parryWindow = null;
    pendingEnemyAttack = null;
    state.defeatedEncounters.add(b.encounterId);
    state.sphereLevels += b.sphereGain || 2;
    state.gp += b.isBoss ? 500 : 120;
    state.gil += b.isSuperboss ? 2500 : b.isBoss ? 1200 : 280;
    for (const h of state.heroes) {
      h.wxp += b.wxp || 60;
      statsVersion++;
      const st = computeHeroStats(h);
      h.hp = Math.max(Math.round(st.maxHp * 0.5), h.hp);
    }
    state.weaponProgress = evalWeaponProgression(getHeroById('cael').wxp);

    // Encode VKP1 compressed SE(3) battle camera replay
    if (state.replayPoses.length >= 2) {
      const flat = new Float64Array(state.replayPoses.length * 7);
      state.replayPoses.forEach((p, i) => flat.set(p, i * 7));
      try {
        const encRes = encodeVkp1Replay(flat);
        state.replayBytes = encRes.bytes;
        decodeVkp1Replay(state.replayBytes); // sanity round-trip
      } catch { state.replayBytes = null; }
    }

    if (b.isBoss) {
      // Mint ephemeral self-attested RFC 8032 Ed25519 client receipt.
      // Threat model: binds this snapshot to a fresh ephemeral keypair (integrity check only, NOT server anti-cheat authority).
      const ending = getEndingResult();
      state.endingId = ending.id;
      const seedHex = randomSeedHex32();
      const payload = {
        game: 'CHRONO-AETHER',
        version: '1.0.0',
        engine: 'VAEKTOR-3.13.0',
        attestation: 'self-attested-client-receipt',
        rng_seed: state.rngSeed,
        actions_count: state.battleActions.length,
        boss: b.isSuperboss ? 'OMEGA-SENTINEL' : 'LAVOS-SIN',
        ending: ending.id,
        style_rank: state.styleRank,
        turns_taken: state.stats.turnsTaken,
        crits: state.stats.crits,
        parts_broken: state.stats.partsBroken,
        techs_used: state.stats.techsUsed,
        max_hit: state.stats.maxHit,
        replay_bytes: state.replayBytes ? state.replayBytes.length : 0,
      };
      state.victoryReceipt = signSe3Receipt(payload, seedHex);
      state.receiptValid = verifySe3Receipt(state.victoryReceipt).valid;
      state.mode = 'victory';
      if (b.isSuperboss) {
        emitVoice('omega_defeat', { speaker: 'Omega Sentinel EX' });
      } else if (ending.id === 'dawn_of_scars') {
        emitVoice('ending_true_dawn', { speaker: 'Cael' });
      } else {
        emitVoice('lavos_defeat', { speaker: 'Lavos-Sin' });
      }
      emitEvent('victory', { boss: true, superboss: Boolean(b.isSuperboss), endingId: ending.id, receiptValid: state.receiptValid });
    } else {
      const leadHeroId = state.activeIds[0] || 'cael';
      emitVoice(`${leadHeroId}_victory`, { speaker: getHeroById(leadHeroId)?.name || 'Cael' });
      addPopup('VICTORY!', 0, 2.8, 0, '#fde047', 'xl');
      state.battle = null;
      state.mode = 'explore';
      emitEvent('victory', { boss: false });
    }
  }

  // -------------------------------------------------------------------------
  // Deep JRPG Systems: Items, Scan, Shop, Gear, Forge, Camp, Superboss, NG+
  // -------------------------------------------------------------------------
  function useItem(itemId, targetHeroId = null) {
    const item = ITEMS_CATALOG[itemId];
    if (!item) return { ok: false, reason: 'UNKNOWN_ITEM' };
    const qty = state.inventory[itemId] || 0;
    if (qty <= 0) return { ok: false, reason: 'OUT_OF_STOCK' };

    const target = targetHeroId
      ? getHeroById(targetHeroId)
      : (state.battle?.turnActor?.side === 'hero' ? getHeroById(state.battle.turnActor.id) : getHeroById(state.activeIds[0]));
    if (!target) return { ok: false, reason: 'NO_TARGET' };
    const ts = computeHeroStats(target);
    let amount = 0;

    if (item.kind === 'heal_hp') {
      if (target.hp <= 0) return { ok: false, reason: 'TARGET_KO' };
      amount = Math.min(ts.maxHp - target.hp, item.power);
      target.hp += amount;
      addPopup(`+${amount} HP`, 0, 2.2, 3.0, '#4ade80', 'lg');
    } else if (item.kind === 'heal_hp_full') {
      if (target.hp <= 0) return { ok: false, reason: 'TARGET_KO' };
      amount = ts.maxHp - target.hp;
      target.hp = ts.maxHp;
      addPopup('MAX HP!', 0, 2.2, 3.0, '#4ade80', 'lg');
    } else if (item.kind === 'heal_mp') {
      amount = Math.min(ts.maxMp - target.mp, item.power);
      target.mp += amount;
      addPopup(`+${amount} MP`, 0, 2.2, 3.0, '#38bdf8', 'lg');
    } else if (item.kind === 'full_restore') {
      amount = ts.maxHp - target.hp;
      target.hp = ts.maxHp;
      target.mp = ts.maxMp;
      clearNegativeStatuses(target, true);
      addPopup('ELIXIR!', 0, 2.4, 3.0, '#fde047', 'lg');
    } else if (item.kind === 'revive') {
      const revived = target.hp <= 0;
      amount = Math.round(ts.maxHp * item.power);
      target.hp = revived ? amount : Math.min(ts.maxHp, target.hp + amount);
      addPopup('REVIVE!', 0, 2.4, 3.0, '#fef08a', 'xl');
    } else if (item.kind === 'cure_status') {
      clearNegativeStatuses(target, true);
      addPopup('ESUNA!', 0, 2.2, 3.0, '#34d399', 'lg');
    } else if (item.kind === 'party_haste') {
      for (const id of state.activeIds) {
        const h = getHeroById(id);
        applyStatus(h, 'haste', item.power || 3, true);
        applyStatus(h, 'regen', item.power || 3, true);
      }
      addPopup('PARTY HASTE+REGEN', 0, 2.4, 3.0, '#c084fc', 'lg');
    } else if (item.kind === 'hero_boost') {
      applyStatus(target, 'protect', 4, true);
      applyStatus(target, 'shell', 4, true);
      applyStatus(target, 'haste', 4, true);
      addHeroLimit(target, 40);
      addPopup('HERO BOOST!', 0, 2.5, 3.0, '#facc15', 'xl');
    }

    state.inventory[itemId] = qty - 1;
    const voiceId = itemId === 'phoenix_down' ? 'battle_phoenix_down' : 'lyra_item';
    emitVoice(voiceId, { speaker: itemId === 'phoenix_down' ? 'Lyra' : target.name });
    emitEvent('use_item', { itemId, targetId: target.id, amount });

    if (state.mode === 'battle' && state.battle) {
      logBattle(`${target.name} uses ${item.name}!`);
      if (state.battle.turnActor?.side === 'hero') {
        const acting = getHeroById(state.battle.turnActor.id);
        if (acting) acting.ct += 75;
        advanceToNextTurn();
      }
    }
    return { ok: true, item, targetId: target.id, amount, remaining: state.inventory[itemId] };
  }

  function scanEnemy(enemyIdx = 0) {
    if (!state.battle || !state.battle.enemies.length) {
      return { ok: false, reason: 'NO_BATTLE' };
    }
    const en = state.battle.enemies[clamp(enemyIdx, 0, state.battle.enemies.length - 1)] || getAliveEnemies()[0];
    if (!en) return { ok: false, reason: 'NO_ENEMY' };
    const bId = en.bestiaryId || resolveBestiaryId(en);
    if (!state.bestiary[bId]) state.bestiary[bId] = { seen: true, defeated: 0, scanned: true };
    else {
      state.bestiary[bId].seen = true;
      state.bestiary[bId].scanned = true;
    }
    const entry = BESTIARY_CATALOG[bId] || { id: bId, name: en.name, era: state.eraId, weak: en.weak, hp: en.maxHp, drops: [], lore: '' };
    addPopup(`SCANNED: WEAK ${String(en.weak || entry.weak || 'NONE').toUpperCase()}`, en.x, 3.2, en.z, '#38bdf8', 'md');
    logBattle(`SCAN: ${en.name} — Weak: ${en.weak || entry.weak || 'none'} | HP ${en.hp}/${en.maxHp}`);
    emitEvent('scan', { enemyId: bId, weak: en.weak || entry.weak });
    return {
      ok: true,
      id: bId,
      name: entry.name || en.name,
      weak: en.weak || entry.weak,
      hp: en.hp,
      maxHp: en.maxHp,
      stagger: en.stagger || 0,
      drops: entry.drops || [],
      lore: entry.lore || '',
      entry: { ...entry, ...state.bestiary[bId] },
    };
  }

  function buyItem(id) {
    if (!shopGreeted) {
      shopGreeted = true;
      emitVoice('shop_mog_welcome', { speaker: 'MOG-IX' });
    }
    const item = ITEMS_CATALOG[id];
    if (item) {
      if (state.gil < item.price) return { ok: false, reason: 'INSUFFICIENT_GIL' };
      state.gil -= item.price;
      state.inventory[id] = (state.inventory[id] || 0) + 1;
      emitEvent('buy', { kind: 'item', id, price: item.price, gil: state.gil });
      return { ok: true, kind: 'item', id, name: item.name, price: item.price, gil: state.gil, qty: state.inventory[id] };
    }
    const gear = EQUIPMENT_CATALOG[id];
    if (gear) {
      if (state.ownedEquipment.has(id)) return { ok: false, reason: 'ALREADY_OWNED' };
      if (state.gil < gear.price) return { ok: false, reason: 'INSUFFICIENT_GIL' };
      state.gil -= gear.price;
      state.ownedEquipment.add(id);
      emitEvent('buy', { kind: 'equipment', id, price: gear.price, gil: state.gil });
      return { ok: true, kind: 'equipment', id, name: gear.name, price: gear.price, gil: state.gil };
    }
    return { ok: false, reason: 'NOT_FOUND' };
  }

  function equipGear(heroId, slot, gearId) {
    const hero = getHeroById(heroId);
    if (!hero || hero.id !== heroId) return { ok: false, reason: 'UNKNOWN_HERO' };
    if (slot !== 'weapon' && slot !== 'armor' && slot !== 'accessory') {
      return { ok: false, reason: 'INVALID_SLOT' };
    }
    if (!state.heroEquipment[heroId]) {
      state.heroEquipment[heroId] = { weapon: null, armor: null, accessory: null };
    }
    if (gearId === null || gearId === undefined || gearId === '') {
      state.heroEquipment[heroId][slot] = null;
      statsVersion++;
      const stats = computeHeroStats(hero);
      hero.hp = Math.min(hero.hp, stats.maxHp);
      hero.mp = Math.min(hero.mp, stats.maxMp);
      emitEvent('equip', { heroId, slot, gearId: null });
      return { ok: true, heroId, slot, gearId: null, stats };
    }
    const gear = EQUIPMENT_CATALOG[gearId];
    if (!gear) return { ok: false, reason: 'UNKNOWN_GEAR' };
    if (gear.slot !== slot) return { ok: false, reason: 'SLOT_MISMATCH' };
    if (gear.heroId && gear.heroId !== heroId) return { ok: false, reason: 'HERO_MISMATCH' };
    if (!state.ownedEquipment.has(gearId)) return { ok: false, reason: 'NOT_OWNED' };
    state.heroEquipment[heroId][slot] = gearId;
    statsVersion++;
    applyAutoGearPassives(hero);
    const stats = computeHeroStats(hero);
    hero.hp = Math.min(hero.hp, stats.maxHp);
    hero.mp = Math.min(hero.mp, stats.maxMp);
    emitEvent('equip', { heroId, slot, gearId });
    return { ok: true, heroId, slot, gearId, stats };
  }

  function forgeRecipe(recipeId) {
    const recipe = FORGE_RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return { ok: false, reason: 'UNKNOWN_RECIPE' };
    if (state.ownedEquipment.has(recipe.outputId)) return { ok: false, reason: 'ALREADY_FORGED' };
    if (state.gil < recipe.gilCost) return { ok: false, reason: 'INSUFFICIENT_GIL' };
    for (const [matId, need] of Object.entries(recipe.materials || {})) {
      if ((state.materials[matId] || 0) < need) {
        return { ok: false, reason: 'MISSING_MATERIAL', material: matId, need, have: state.materials[matId] || 0 };
      }
    }
    state.gil -= recipe.gilCost;
    for (const [matId, need] of Object.entries(recipe.materials || {})) {
      state.materials[matId] = Math.max(0, (state.materials[matId] || 0) - need);
    }
    state.ownedEquipment.add(recipe.outputId);
    emitVoice('forge_melchior_craft', { speaker: 'Melchior-Cid' });
    addPopup(`FORGED: ${recipe.name}!`, state.playerX, 2.5, state.playerZ, '#facc15', 'lg');
    emitEvent('forge', { recipeId, outputId: recipe.outputId });
    return { ok: true, recipe, outputId: recipe.outputId, gear: EQUIPMENT_CATALOG[recipe.outputId], gil: state.gil };
  }

  function restAtCamp() {
    for (const h of state.heroes) {
      clearNegativeStatuses(h, true);
      const st = computeHeroStats(h);
      h.hp = st.maxHp;
      h.mp = st.maxMp;
      applyAutoGearPassives(h);
    }
    const idx = state.campSceneIndex % CAMP_SCENES.length;
    const camp = CAMP_SCENES[idx];
    state.campSceneIndex += 1;
    state.bonds.cael += 1;
    state.bonds.lyra += 1;

    let started = false;
    if (CUTSCENES[camp.id]) {
      started = startCutscene(camp.id);
    }
    if (!started) {
      state.activeCutscene = {
        id: camp.id,
        beats: [{ speaker: camp.speaker, voiceId: camp.voiceId, jp: camp.jp, en: camp.en }],
        index: 0,
        onComplete: null,
      };
      emitVoice(camp.voiceId, { speaker: camp.speaker, jp: camp.jp, en: camp.en });
    }
    const saved = saveChronicle();
    addPopup('HP/MP RESTORED', state.playerX, 2.5, state.playerZ, '#4ade80', 'lg');
    emitEvent('camp', { sceneId: camp.id, campSceneIndex: state.campSceneIndex });
    return { ok: true, sceneId: camp.id, scene: camp, saved };
  }

  function startSuperboss() {
    shiftEra('inf');
    statsVersion++;
    for (const h of state.heroes) {
      clearNegativeStatuses(h, true);
      const st = computeHeroStats(h);
      h.hp = st.maxHp;
      h.mp = st.maxMp;
      h.limit = 100;
    }
    state.pendingAte = null;
    if (state.bestiary.omega_sentinel) state.bestiary.omega_sentinel.seen = true;
    return startBattle('omega_sentinel', { preemptive: false });
  }

  function startNewGamePlus() {
    state.newGamePlusCount += 1;
    state.mode = 'explore';
    state.eraId = '1000';
    state.zoneId = 'zeal_plaza';
    state.shipX = 0;
    state.shipZ = 0;
    state.shipYaw = 0;
    state.shipSpeed = 0;
    state.chapter = 1;
    state.activeCutscene = null;
    state.seenCutscenes = new Set();
    state.discoveredLandmarks = new Set();
    state.revealedLandmarks = new Set();
    state.openedChests = new Set();
    state.drainedPoints = new Set();
    state.seenAtes = new Set();
    state.defeatedEncounters = new Set();
    state.sideQuests = Object.fromEntries(SIDE_QUESTS.map((q) => [q.id, 'available']));
    state.bonds = { cael: 1, lyra: 1, vivi: 1, garnet: 1 };
    state.nearbyExit = null;
    state.moveTarget = null;
    const startZone = ZONES.zeal_plaza;
    const startSp = startZone ? clampToZone(startZone, startZone.spawn[0], startZone.spawn[1]) : ERAS['1000'].spawn;
    state.playerX = startSp[0];
    state.playerZ = startSp[1];
    state.playerYaw = Math.PI;
    state.trail = [
      { x: state.playerX, z: state.playerZ, yaw: Math.PI },
      { x: state.playerX, z: state.playerZ + 1.0, yaw: Math.PI },
      { x: state.playerX, z: state.playerZ + 2.0, yaw: Math.PI },
    ];
    initZoneRuntime(startZone);
    state.battle = null;
    state.parryWindow = null;
    state.openingAssault = null;
    resetImpactState(true);
    footstepRippleAccum = 0;
    state.surfaceKind = computeSurfaceKind();
    state.fieldSlashVfx = null;
    pendingEnemyAttack = null;
    state.ruinPhase = false;
    state.ruinMix = 0;
    state.endingId = null;
    state.campSceneIndex = 0;
    state.replaying = false;
    state.replayTime = 0;
    state.replayPosesDecoded = 0;
    decodedReplayBuffer = null;
    decodedReplayCount = 0;
    state.victoryReceipt = null;
    state.receiptValid = false;
    state.replayBytes = null;
    state.replayPoses = [];
    state.dialogue = null;
    state.battleActions = [];
    resetRng();
    state.stats = { turnsTaken: 0, crits: 0, partsBroken: 0, techsUsed: 0, maxHit: 0 };
    statsVersion++;
    for (const h of state.heroes) {
      clearNegativeStatuses(h, true);
      const st = computeHeroStats(h);
      h.hp = st.maxHp;
      h.mp = st.maxMp;
      h.limit = 50;
      h.ct = 20;
      applyAutoGearPassives(h);
    }
    emitVoice('ngplus_echo', { speaker: 'Cael' });
    emitEvent('new_game_plus', { count: state.newGamePlusCount });
    return {
      ok: true,
      newGamePlusCount: state.newGamePlusCount,
      gil: state.gil,
      ownedEquipmentCount: state.ownedEquipment.size,
    };
  }

  function getBestiary() {
    return Object.values(BESTIARY_CATALOG).map((entry) => {
      const tracked = state.bestiary[entry.id] || { seen: false, defeated: 0, scanned: false };
      return {
        ...entry,
        seen: Boolean(tracked.seen),
        defeated: tracked.defeated || 0,
        scanned: Boolean(tracked.scanned),
      };
    });
  }

  function getShopData() {
    return {
      gil: state.gil,
      items: Object.values(ITEMS_CATALOG).map((it) => ({
        ...it,
        owned: state.inventory[it.id] || 0,
      })),
      equipment: Object.values(EQUIPMENT_CATALOG).map((eq) => ({
        ...eq,
        owned: state.ownedEquipment.has(eq.id),
      })),
      recipes: FORGE_RECIPES.map((r) => ({
        ...r,
        crafted: state.ownedEquipment.has(r.outputId),
        canCraft:
          !state.ownedEquipment.has(r.outputId) &&
          state.gil >= r.gilCost &&
          Object.entries(r.materials).every(([m, qty]) => (state.materials[m] || 0) >= qty),
      })),
      materials: { ...state.materials },
      materialsCatalog: MATERIALS_CATALOG,
      inventory: { ...state.inventory },
      ownedEquipment: Array.from(state.ownedEquipment),
      heroEquipment: {
        cael: { ...state.heroEquipment.cael },
        lyra: { ...state.heroEquipment.lyra },
        vivi: { ...state.heroEquipment.vivi },
        garnet: { ...state.heroEquipment.garnet },
      },
    };
  }

  function getEndingResult() {
    const bondSum = Object.values(state.bonds).reduce((acc, v) => acc + (v || 0), 0);
    const discoveries = state.discoveredLandmarks.size;
    const completedSq = Object.values(state.sideQuests).filter((s) => s === 'completed').length;
    const superbossDefeated = state.defeatedEncounters.has('omega_sentinel') || (state.bestiary.omega_sentinel?.defeated || 0) > 0;

    let id = 'quiet_mercy';
    if (superbossDefeated || (completedSq >= 3 && discoveries >= 4 && bondSum >= 7)) {
      id = 'dawn_of_scars';
    } else if (completedSq >= 1 || discoveries >= 2 || bondSum >= 5) {
      id = 'sevenfold_balance';
    }
    return {
      id,
      ...ENDINGS_CATALOG[id],
      metrics: { bondSum, discoveries, completedSq, superbossDefeated },
    };
  }

  function startReplay() {
    if (!state.replayBytes || state.replayBytes.length === 0) {
      return { ok: false, reason: 'NO_REPLAY' };
    }
    try {
      const decoded = decodeVkp1Replay(state.replayBytes);
      if (!decoded || decoded.count < 2) {
        return { ok: false, reason: 'REPLAY_TOO_SHORT' };
      }
      decodedReplayBuffer = decoded.poses;
      decodedReplayCount = decoded.count;
      state.replayPosesDecoded = decoded.count;
      state.replaying = true;
      state.replayTime = 0;
      const duration = Math.max(REPLAY_FRAME_DURATION, (decoded.count - 1) * REPLAY_FRAME_DURATION);
      emitEvent('replay_start', { count: decoded.count, duration });
      return { ok: true, count: decoded.count, duration, ratio: decoded.ratio };
    } catch (err) {
      return { ok: false, reason: 'DECODE_ERROR', message: err?.message || String(err) };
    }
  }

  function stopReplay() {
    state.replaying = false;
    state.replayTime = 0;
    emitEvent('replay_stop');
    return { ok: true };
  }

  function getQuestObjective() {
    if (state.mode === 'victory') return 'Chronicle Complete — Lavos-Sin Vanquished!';
    if (state.mode === 'defeat') return 'Fallen in Battle — Retry the Chronicle';
    if (state.mode === 'battle' && state.battle) {
      if (state.ruinPhase) return 'Phase II: Shatter Lavos-Sin in the World of Ruin!';
      if (state.battle.isBoss) return 'Break Lavos-Sin’s Wings & Halo Crown';
      return `Defeat ${state.battle.name}`;
    }
    if (state.eraId === '1000') {
      return state.defeatedEncounters.has('zeal_sentinels')
        ? 'Enter North Chrono-Gate → 600 AD Mist Bastion'
        : 'Defeat Clockwork Sentinels or enter Chrono-Gate → 600 AD';
    }
    if (state.eraId === '600') {
      return state.defeatedEncounters.has('mist_magitek')
        ? 'Enter North Chrono-Gate → 1999 AD Magitek Spire'
        : 'Break the Magitek Walker Mk.VI in Mist Bastion';
    }
    if (state.eraId === '1999') {
      return state.defeatedEncounters.has('reactor_guard')
        ? 'Cross Chrono-Gate → ∞ AD Farplane'
        : 'Draw Ultima/Flare & clear the Reactor Guard';
    }
    if (state.eraId === 'inf') {
      return state.defeatedEncounters.has('lavos_sin_boss')
        ? 'Chronicle Complete — Lavos-Sin Vanquished!'
        : 'Confront Lavos-Sin at the End of Time';
    }
    return state.quest.mainStages?.[state.quest.mainStageIdx] || 'Restore the Sevenfold Crystal';
  }

  function saveChronicle(storage) {
    const store = storage || (typeof globalThis !== 'undefined' ? globalThis.localStorage : null);
    if (!store || typeof store.setItem !== 'function') return { ok: false, reason: 'NO_STORAGE' };
    const payload = {
      version: 3,
      savedAt: Date.now(),
      eraId: state.eraId,
      zoneId: state.zoneId,
      shipX: state.shipX,
      shipZ: state.shipZ,
      shipYaw: state.shipYaw,
      chapter: state.chapter,
      sideQuests: { ...state.sideQuests },
      discoveredLandmarks: Array.from(state.discoveredLandmarks),
      bonds: { ...state.bonds },
      seenCutscenes: Array.from(state.seenCutscenes),
      playerX: state.playerX,
      playerZ: state.playerZ,
      playerYaw: state.playerYaw,
      activeIds: state.activeIds.slice(),
      reserveId: state.reserveId,
      ownedMateria: state.ownedMateria.slice(),
      ownedEspers: state.ownedEspers.slice(),
      spellStock: { ...state.spellStock },
      unlockedNodes: Array.from(state.unlockedNodes),
      sphereLevels: state.sphereLevels,
      gp: state.gp,
      gil: state.gil,
      inventory: { ...state.inventory },
      ownedEquipment: Array.from(state.ownedEquipment),
      heroEquipment: {
        cael: { ...state.heroEquipment.cael },
        lyra: { ...state.heroEquipment.lyra },
        vivi: { ...state.heroEquipment.vivi },
        garnet: { ...state.heroEquipment.garnet },
      },
      materials: { ...state.materials },
      bestiary: Object.fromEntries(
        Object.entries(state.bestiary).map(([k, v]) => [k, { seen: Boolean(v.seen), defeated: v.defeated || 0, scanned: Boolean(v.scanned) }])
      ),
      campSceneIndex: state.campSceneIndex,
      newGamePlusCount: state.newGamePlusCount,
      endingId: state.endingId,
      styleScore: state.styleScore,
      styleRank: state.styleRank,
      openedChests: Array.from(state.openedChests),
      drainedPoints: Array.from(state.drainedPoints),
      seenAtes: Array.from(state.seenAtes),
      defeatedEncounters: Array.from(state.defeatedEncounters),
      stats: { ...state.stats },
      heroes: state.heroes.map((h) => ({
        id: h.id,
        hp: h.hp,
        mp: h.mp,
        limit: h.limit,
        hasted: h.hasted,
        slowed: h.slowed,
        statuses: h.statuses ? { ...h.statuses } : {},
        materia: h.materia.slice(),
        esper: h.esper,
        junction: { ...h.junction },
        wxp: h.wxp,
        bonus: { ...h.bonus },
      })),
    };
    const json = JSON.stringify(payload);
    const hash = sha256Hex(json);
    const envelope = JSON.stringify({ payload, sha256: hash });
    store.setItem(CHRONICLE_SAVE_KEY, envelope);
    emitEvent('chronicle_saved', { sha256: hash });
    return { ok: true, key: CHRONICLE_SAVE_KEY, sha256: hash, bytes: envelope.length, savedAt: payload.savedAt };
  }

  function loadChronicle(storage) {
    const store = storage || (typeof globalThis !== 'undefined' ? globalThis.localStorage : null);
    if (!store || typeof store.getItem !== 'function') return { ok: false, reason: 'NO_STORAGE' };
    const raw = store.getItem(CHRONICLE_SAVE_KEY);
    if (!raw) return { ok: false, reason: 'NO_SAVE' };
    let envelope;
    try {
      envelope = JSON.parse(raw);
    } catch {
      return { ok: false, reason: 'CORRUPT_JSON' };
    }
    if (!envelope || !envelope.payload || typeof envelope.sha256 !== 'string') {
      return { ok: false, reason: 'INVALID_ENVELOPE' };
    }
    const expected = sha256Hex(JSON.stringify(envelope.payload));
    if (expected !== envelope.sha256) {
      return { ok: false, reason: 'HASH_MISMATCH', expected, got: envelope.sha256 };
    }
    const p = envelope.payload;
    if (ERAS[p.eraId]) state.eraId = p.eraId;
    if (typeof p.zoneId === 'string' && ZONES[p.zoneId]) {
      state.zoneId = p.zoneId;
    } else {
      state.zoneId = ERA_PRIMARY_ZONE[state.eraId] || 'zeal_plaza';
    }
    if (Number.isFinite(p.shipX)) state.shipX = clamp(p.shipX, -SKY_LIMIT, SKY_LIMIT);
    if (Number.isFinite(p.shipZ)) state.shipZ = clamp(p.shipZ, -SKY_LIMIT, SKY_LIMIT);
    if (Number.isFinite(p.shipYaw)) state.shipYaw = p.shipYaw;
    if (Number.isFinite(p.chapter)) state.chapter = clamp(Math.round(p.chapter), 1, MAIN_CHAPTERS.length);
    if (p.sideQuests && typeof p.sideQuests === 'object') {
      const nextSq = Object.fromEntries(SIDE_QUESTS.map((q) => [q.id, 'available']));
      for (const [k, v] of Object.entries(p.sideQuests)) {
        if (k in nextSq && (v === 'available' || v === 'active' || v === 'completed')) nextSq[k] = v;
      }
      state.sideQuests = nextSq;
    }
    if (Array.isArray(p.discoveredLandmarks)) {
      state.discoveredLandmarks = new Set(p.discoveredLandmarks);
      state.revealedLandmarks = new Set(p.discoveredLandmarks);
    }
    if (p.bonds && typeof p.bonds === 'object') {
      state.bonds = { ...state.bonds, ...p.bonds };
    }
    if (Array.isArray(p.seenCutscenes)) {
      state.seenCutscenes = new Set(p.seenCutscenes);
    }
    state.activeCutscene = null;
    state.nearbyExit = null;
    state.moveTarget = null;
    if (Number.isFinite(p.playerX)) state.playerX = p.playerX;
    if (Number.isFinite(p.playerZ)) state.playerZ = p.playerZ;
    if (Number.isFinite(p.playerYaw)) state.playerYaw = p.playerYaw;
    if (Array.isArray(p.activeIds) && p.activeIds.length === 3) state.activeIds = p.activeIds.slice();
    if (typeof p.reserveId === 'string') state.reserveId = p.reserveId;
    if (Array.isArray(p.ownedMateria)) state.ownedMateria = p.ownedMateria.slice();
    if (Array.isArray(p.ownedEspers)) state.ownedEspers = p.ownedEspers.slice();
    if (p.spellStock && typeof p.spellStock === 'object') state.spellStock = { ...p.spellStock };
    if (Array.isArray(p.unlockedNodes)) state.unlockedNodes = new Set(p.unlockedNodes);
    if (Number.isFinite(p.sphereLevels)) state.sphereLevels = p.sphereLevels;
    if (Number.isFinite(p.gp)) state.gp = p.gp;
    // v3 fields (backwards-compatible with v1 & v2)
    if (Number.isFinite(p.gil)) state.gil = p.gil;
    if (p.inventory && typeof p.inventory === 'object') {
      state.inventory = { ...STARTER_INVENTORY, ...p.inventory };
    }
    if (Array.isArray(p.ownedEquipment)) {
      state.ownedEquipment = new Set(p.ownedEquipment.filter((gid) => Boolean(EQUIPMENT_CATALOG[gid])));
    }
    if (p.heroEquipment && typeof p.heroEquipment === 'object') {
      const nextEq = createInitialHeroEquipment();
      for (const hid of ['cael', 'lyra', 'vivi', 'garnet']) {
        const sEq = p.heroEquipment[hid];
        if (sEq && typeof sEq === 'object') {
          nextEq[hid] = {
            weapon: sEq.weapon && EQUIPMENT_CATALOG[sEq.weapon] ? sEq.weapon : nextEq[hid].weapon,
            armor: sEq.armor && EQUIPMENT_CATALOG[sEq.armor] ? sEq.armor : nextEq[hid].armor,
            accessory: sEq.accessory && EQUIPMENT_CATALOG[sEq.accessory] ? sEq.accessory : null,
          };
        }
      }
      state.heroEquipment = nextEq;
    }
    if (p.materials && typeof p.materials === 'object') {
      state.materials = { ...STARTER_MATERIALS, ...p.materials };
    }
    if (p.bestiary && typeof p.bestiary === 'object') {
      const nextBest = createInitialBestiary();
      for (const [k, v] of Object.entries(p.bestiary)) {
        if (nextBest[k] && v && typeof v === 'object') {
          nextBest[k] = { seen: Boolean(v.seen), defeated: Number(v.defeated) || 0, scanned: Boolean(v.scanned) };
        }
      }
      state.bestiary = nextBest;
    }
    if (Number.isFinite(p.campSceneIndex)) state.campSceneIndex = Math.max(0, Math.round(p.campSceneIndex));
    if (Number.isFinite(p.newGamePlusCount)) state.newGamePlusCount = Math.max(0, Math.round(p.newGamePlusCount));
    if (typeof p.endingId === 'string' && ENDINGS_CATALOG[p.endingId]) state.endingId = p.endingId;
    else if (p.endingId === null) state.endingId = null;
    if (Number.isFinite(p.styleScore)) state.styleScore = p.styleScore;
    if (typeof p.styleRank === 'string') state.styleRank = p.styleRank;
    if (Array.isArray(p.openedChests)) state.openedChests = new Set(p.openedChests);
    if (Array.isArray(p.drainedPoints)) state.drainedPoints = new Set(p.drainedPoints);
    if (Array.isArray(p.seenAtes)) state.seenAtes = new Set(p.seenAtes);
    if (Array.isArray(p.defeatedEncounters)) state.defeatedEncounters = new Set(p.defeatedEncounters);
    if (p.stats && typeof p.stats === 'object') state.stats = { ...state.stats, ...p.stats };
    if (Array.isArray(p.heroes)) {
      for (const saved of p.heroes) {
        const h = getHeroById(saved.id);
        if (!h || h.id !== saved.id) continue;
        if (Number.isFinite(saved.hp)) h.hp = saved.hp;
        if (Number.isFinite(saved.mp)) h.mp = saved.mp;
        if (Number.isFinite(saved.limit)) h.limit = saved.limit;
        h.hasted = Boolean(saved.hasted);
        h.slowed = Boolean(saved.slowed);
        h.statuses = (saved.statuses && typeof saved.statuses === 'object') ? { ...saved.statuses } : {};
        if (Array.isArray(saved.materia)) h.materia = saved.materia.slice(0, 2);
        if (typeof saved.esper === 'string' && ESPER_CATALOG[saved.esper]) h.esper = saved.esper;
        if (saved.junction && typeof saved.junction === 'object') h.junction = { ...saved.junction };
        if (Number.isFinite(saved.wxp)) h.wxp = saved.wxp;
        if (saved.bonus && typeof saved.bonus === 'object') h.bonus = { ...h.bonus, ...saved.bonus };
      }
    }
    state.weaponProgress = evalWeaponProgression(getHeroById('cael').wxp);
    statsVersion++;
    state.mode = 'explore';
    state.battle = null;
    state.dialogue = null;
    state.pendingAte = null;
    state.replaying = false;
    state.replayTime = 0;
    state.ruinPhase = false;
    state.trail = [
      { x: state.playerX, z: state.playerZ, yaw: state.playerYaw },
      { x: state.playerX, z: state.playerZ + 1.2, yaw: state.playerYaw },
      { x: state.playerX, z: state.playerZ + 2.4, yaw: state.playerYaw },
    ];
    initZoneRuntime(ZONES[state.zoneId]);
    emitEvent('chronicle_loaded', { sha256: envelope.sha256, eraId: state.eraId });
    return { ok: true, sha256: envelope.sha256, eraId: state.eraId, savedAt: p.savedAt };
  }

  function step(dtRaw, input = {}) {
    const dt = clamp(dtRaw || 0.016, 0.001, 0.05);
    state.flash = Math.max(0, state.flash - dt * 1.9);
    state.traumaShake = Math.max(0, state.traumaShake - dt * 1.65);
    state.cameraRecoil = Math.max(0, state.cameraRecoil - dt * 3.2);
    state.spellVortexTimer = Math.max(0, state.spellVortexTimer - dt);
    state.wingBreakBurstTimer = Math.max(0, state.wingBreakBurstTimer - dt);
    state.summonTimer = Math.max(0, state.summonTimer - dt);
    if (state.summonTimer <= 0 && state.summonName) state.summonName = null;
    state.ruinMix += ((state.ruinPhase ? 1 : 0) - state.ruinMix) * Math.min(1, dt * 1.4);

    if (state.cutsceneBanner) {
      state.cutsceneBanner.timer -= dt;
      if (state.cutsceneBanner.timer <= 0) state.cutsceneBanner = null;
    }
    if (state.fieldSlashVfx) {
      state.fieldSlashVfx.timer -= dt;
      if (state.fieldSlashVfx.timer <= 0) state.fieldSlashVfx = null;
    }

    // Impact micro-freeze (hit-stop) & slow-mo time scale (never freezes VKP1 replay or UI/camera recoil!)
    let simDt = dt;
    let hsFrozen = false;
    if (!state.replaying) {
      hitstopInputBuf.hitstopRemaining = state.hitstopRemaining;
      hitstopInputBuf.timeScale = state.timeScale;
      const hsRes = applyHitstopAndTimeScale(dt, hitstopInputBuf);
      state.hitstopRemaining = hsRes.hitstopRemaining;
      state.hitStopTimer = hsRes.hitstopRemaining;
      simDt = hsRes.effectiveDt;
      hsFrozen = hsRes.frozen;
      if (hsRes.hitstopRemaining === 0 && state.timeScale < 1) {
        state.timeScale = Math.min(1, state.timeScale + dt * 2.4);
      }
    }
    state.time += simDt;

    let earlyOpeningBattle = null;
    if (simDt > 0) {
      // Cold-Open Action Assault choreography (sprinting trio -> column breach -> preemptive battle!)
      if (state.mode === 'explore' && state.openingAssault?.active) {
        const oa = state.openingAssault;
        oa.elapsed += simDt;
        const u = Math.min(1, oa.elapsed / oa.duration);
        const ease = 1 - Math.pow(1 - u, 2.2);
        state.moving = true;
        state.sprinting = true;
        state.playerX = Math.sin(u * Math.PI) * -0.45;
        state.playerZ = 16.2 - ease * 7.8;
        state.playerYaw = Math.PI;
        const head = state.trail[0];
        if (!head || Math.hypot(state.playerX - head.x, state.playerZ - head.z) > 0.25) {
          state.trail.unshift({ x: state.playerX, z: state.playerZ, yaw: Math.PI });
          if (state.trail.length > 24) state.trail.pop();
        }
        if (state.destructibles) stepDestruction(state.destructibles, simDt, chronoArenas);
        if (oa.elapsed >= 1.30 && !oa.crateHit) {
          oa.crateHit = true;
          const br = hitDestructible(state.destructibles, 6.8, 7.6, 2.2, 0.4, -0.9);
          state.traumaShake = Math.max(state.traumaShake || 0, 0.78);
          state.flash = Math.max(state.flash || 0, 0.58);
          state.flashColor = [1.0, 0.90, 0.42];
          pushWorldRipple(6.8, 7.6, 0.14, 1.0, 'breach');
          addPopup('BREACH IMPACT!', 6.8, 2.2, 7.6, '#fde047', 'lg');
          if (br.gil > 0) state.gil = (state.gil || 0) + br.gil;
          emitEvent('opening_breach_impact', { x: 6.8, z: 7.6, ...br });
        }
        if (oa.elapsed >= oa.duration && !oa.battleTriggered) {
          oa.active = false;
          oa.battleTriggered = true;
          state.sprinting = false;
          state.moving = false;
          startBattle('zeal_sentinels', { preemptive: true, openingAssault: true });
          emitEvent('opening_battle_start', { skipped: false });
          earlyOpeningBattle = { kind: 'opening_battle', encounterId: 'zeal_sentinels' };
        }
      } else {
        const popups = state.popups;
        if (popups.length > 0) {
          let writeIdx = 0;
          for (let i = 0; i < popups.length; i++) {
            const p = popups[i];
            p.life -= simDt;
            p.y += simDt * 0.9;
            if (p.life > 0) {
              if (writeIdx !== i) popups[writeIdx] = p;
              writeIdx++;
            }
          }
          if (writeIdx !== popups.length) popups.length = writeIdx;
        }

        const heroes = state.heroes;
        for (let i = 0; i < heroes.length; i++) {
          const h = heroes[i];
          if (h.atkAnim > 0) h.atkAnim = h.atkAnim > simDt ? h.atkAnim - simDt : 0;
          if (h.hurtAnim > 0) h.hurtAnim = h.hurtAnim > simDt ? h.hurtAnim - simDt : 0;
        }

        if (state.mode === 'explore' && !state.dialogue && !state.activeCutscene) {
          const mx = input.moveX || 0;
          const mz = input.moveZ || 0;
          const mag = Math.hypot(mx, mz);
          state.moving = mag > 0.08;
          state.sprinting = Boolean(input.sprint && state.moving);
          const zone = ZONES[state.zoneId];
          if (state.moving) {
            const speed = state.sprinting ? 9.4 : 6.2;
            const nx = state.playerX + (mx / Math.max(1, mag)) * speed * simDt;
            const nz = state.playerZ + (mz / Math.max(1, mag)) * speed * simDt;
            const clamped = clampToZone(zone, nx, nz);
            state.playerX = clamped[0];
            state.playerZ = clamped[1];
            state.playerYaw = Math.atan2(mx, mz);
            const head = state.trail[0];
            if (Math.hypot(state.playerX - head.x, state.playerZ - head.z) > 0.25) {
              state.trail.unshift({ x: state.playerX, z: state.playerZ, yaw: state.playerYaw });
              if (state.trail.length > 24) state.trail.pop();
            }
            footstepRippleAccum += simDt;
            const stepCadence = state.sprinting ? 0.26 : 0.38;
            if (footstepRippleAccum >= stepCadence) {
              footstepRippleAccum -= stepCadence;
              const sk = computeSurfaceKind();
              const sprintBoost = state.sprinting ? 1.35 : 1.0;
              if (sk === 'water') pushWorldRipple(state.playerX, state.playerZ, 0.065, 0.72 * sprintBoost, 'footstep_water');
              else if (sk === 'crystal') pushWorldRipple(state.playerX, state.playerZ, 0.055, 0.42 * sprintBoost, 'footstep_crystal');
              else if (sk === 'marble') pushWorldRipple(state.playerX, state.playerZ, 0.048, 0.32 * sprintBoost, 'footstep_marble');
              else pushWorldRipple(state.playerX, state.playerZ, 0.042, 0.18 * sprintBoost, 'footstep');
            }
          } else if (footstepRippleAccum > 0.25) {
            footstepRippleAccum = 0.25;
          }

          // Live NPC patrol loops (pause & smoothly turn toward player within 4.0m)
          if (zone && Array.isArray(zone.npcs)) {
            for (let i = 0; i < zone.npcs.length; i++) {
              const npc = zone.npcs[i];
              let rt = state.npcRuntime[npc.id];
              if (!rt) {
                rt = { x: npc.x, z: npc.z, yaw: 0, moving: false, wpIdx: 0, waitTimer: 1.0 };
                state.npcRuntime[npc.id] = rt;
              }
              const dPlayer = Math.hypot(state.playerX - rt.x, state.playerZ - rt.z);
              if (dPlayer < 4.0 || !Array.isArray(npc.patrol) || npc.patrol.length < 2) {
                rt.moving = false;
                const targetYaw = Math.atan2(state.playerX - rt.x, state.playerZ - rt.z);
                let dyaw = targetYaw - rt.yaw;
                while (dyaw > Math.PI) dyaw -= TWO_PI;
                while (dyaw < -Math.PI) dyaw += TWO_PI;
                rt.yaw += dyaw * Math.min(1, simDt * 6.0);
              } else if (rt.waitTimer > 0) {
                rt.waitTimer = Math.max(0, rt.waitTimer - simDt);
                rt.moving = false;
              } else {
                const wp = npc.patrol[rt.wpIdx % npc.patrol.length];
                const dx = wp[0] - rt.x;
                const dz = wp[1] - rt.z;
                const d = Math.hypot(dx, dz);
                if (d < 0.45) {
                  rt.wpIdx = (rt.wpIdx + 1) % npc.patrol.length;
                  rt.waitTimer = 1.6 + (i % 3) * 0.7;
                  rt.moving = false;
                } else {
                  const spd = npc.speed || 1.85;
                  const stepD = Math.min(d, spd * simDt);
                  const next = clampToZone(zone, rt.x + (dx / d) * stepD, rt.z + (dz / d) * stepD);
                  rt.x = next[0];
                  rt.z = next[1];
                  rt.yaw = Math.atan2(dx, dz);
                  rt.moving = true;
                }
              }
            }
          }

          // Live patrolling field enemy
          if (zone && zone.encounterId && zone.enemyPos && !state.defeatedEncounters.has(zone.encounterId)) {
            if (!state.enemyRuntime) {
              state.enemyRuntime = { x: zone.enemyPos[0], z: zone.enemyPos[1], yaw: 0, moving: false, wpIdx: 0, waitTimer: 0.6 };
            }
            const eRt = state.enemyRuntime;
            if (Array.isArray(zone.enemyPatrol) && zone.enemyPatrol.length >= 2) {
              if (eRt.waitTimer > 0) {
                eRt.waitTimer = Math.max(0, eRt.waitTimer - simDt);
                eRt.moving = false;
              } else {
                const wp = zone.enemyPatrol[eRt.wpIdx % zone.enemyPatrol.length];
                const dx = wp[0] - eRt.x;
                const dz = wp[1] - eRt.z;
                const d = Math.hypot(dx, dz);
                if (d < 0.5) {
                  eRt.wpIdx = (eRt.wpIdx + 1) % zone.enemyPatrol.length;
                  eRt.waitTimer = 0.85;
                  eRt.moving = false;
                } else {
                  const eSpd = 2.4;
                  const stepD = Math.min(d, eSpd * simDt);
                  eRt.x += (dx / d) * stepD;
                  eRt.z += (dz / d) * stepD;
                  eRt.yaw = Math.atan2(dx, dz);
                  eRt.moving = true;
                }
              }
            }
            if (Math.hypot(state.playerX - eRt.x, state.playerZ - eRt.z) < 1.75) {
              startBattle(zone.encounterId);
            }
          } else {
            state.enemyRuntime = null;
            const era = ERAS[state.eraId];
            if (!zone && era.encounterId && !state.defeatedEncounters.has(era.encounterId)) {
              if (Math.hypot(state.playerX - era.encounterPos[0], state.playerZ - era.encounterPos[1]) < 2.2) {
                startBattle(era.encounterId);
              }
            }
          }
          state.nearbyExit = zone ? findNearbyExit(zone) : null;
          if (state.destructibles) stepDestruction(state.destructibles, simDt, chronoArenas);
        } else {
          state.sprinting = false;
        }

        if (state.mode === 'sky_map') {
          if (state.skyGraceTimer > 0) state.skyGraceTimer = Math.max(0, state.skyGraceTimer - simDt);
          // Advance live Merchant Airships & Sky-Pirate Corsairs along world trade routes
          for (let i = 0; i < (state.worldTraffic || []).length; i++) {
            const tr = state.worldTraffic[i];
            const ang = state.time * tr.speed + tr.phase;
            const nx = tr.cx + Math.cos(ang) * tr.rx;
            const nz = tr.cz + Math.sin(ang) * tr.rz;
            const dx = -Math.sin(ang) * tr.rx;
            const dz = Math.cos(ang) * tr.rz;
            tr.x = nx;
            tr.z = nz;
            tr.y = tr.alt + Math.sin(state.time * 1.4 + tr.phase) * 0.35;
            tr.yaw = Math.atan2(dx, dz);
          }

          let mx = input.moveX || 0;
          let mz = input.moveZ || 0;
          if (mx === 0 && mz === 0 && state.skyTarget) {
            const dx = state.skyTarget.x - state.shipX;
            const dz = state.skyTarget.z - state.shipZ;
            const dist = Math.hypot(dx, dz);
            if (dist < 1.8) state.skyTarget = null;
            else { mx = dx / dist; mz = dz / dist; }
          } else if (mx !== 0 || mz !== 0) {
            state.skyTarget = null;
          }

          const mag = Math.hypot(mx, mz);
          state.moving = mag > 0.08;
          state.sprinting = Boolean(input.sprint && state.moving);
          const isFoot = state.worldTravelMode === 'foot';

          if (isFoot) {
            const spd = state.sprinting ? SKY_FOOT_SPRINT : SKY_FOOT_SPEED;
            if (state.moving) {
              const dirX = mx / Math.max(1, mag);
              const dirZ = mz / Math.max(1, mag);
              const targetYaw = Math.atan2(dirX, dirZ);
              let diff = targetYaw - state.shipYaw;
              while (diff > Math.PI) diff -= TWO_PI;
              while (diff < -Math.PI) diff += TWO_PI;
              state.shipYaw += diff * Math.min(1, simDt * 10.0);
              const candX = clamp(state.shipX + dirX * spd * simDt, -SKY_LIMIT, SKY_LIMIT);
              const candZ = clamp(state.shipZ + dirZ * spd * simDt, -SKY_LIMIT, SKY_LIMIT);
              const ch = sampleWorldHeight(candX, candZ);
              if (ch >= 0.18 && ch <= 6.2) {
                state.shipX = candX;
                state.shipZ = candZ;
                state.shipAlt = ch;
                state.shipSpeed = spd;
                footstepRippleAccum += simDt;
                const stepCadence = state.sprinting ? 0.26 : 0.38;
                if (footstepRippleAccum >= stepCadence) {
                  footstepRippleAccum -= stepCadence;
                  const sk = computeSurfaceKind();
                  pushWorldRipple(state.shipX, state.shipZ, sk === 'water' ? 0.065 : 0.045, sk === 'water' ? 0.72 : 0.22, sk === 'water' ? 'footstep_water' : 'footstep');
                }
              } else {
                state.shipSpeed = 0;
              }
            } else {
              state.shipSpeed = 0;
              state.shipAlt = Math.max(0.18, sampleWorldHeight(state.shipX, state.shipZ));
            }
          } else {
            const topSpd = state.sprinting ? SKY_TURBO_SPEED : SKY_MAX_SPEED;
            if (state.moving) {
              const dirX = mx / Math.max(1, mag);
              const dirZ = mz / Math.max(1, mag);
              const targetYaw = Math.atan2(dirX, dirZ);
              let diff = targetYaw - state.shipYaw;
              while (diff > Math.PI) diff -= TWO_PI;
              while (diff < -Math.PI) diff += TWO_PI;
              state.shipYaw += diff * Math.min(1, simDt * 6.5);
              state.shipSpeed = Math.min(topSpd, state.shipSpeed + SKY_ACCEL * (state.sprinting ? 1.5 : 1.0) * simDt);
              state.shipX = clamp(state.shipX + Math.sin(state.shipYaw) * state.shipSpeed * simDt, -SKY_LIMIT, SKY_LIMIT);
              state.shipZ = clamp(state.shipZ + Math.cos(state.shipYaw) * state.shipSpeed * simDt, -SKY_LIMIT, SKY_LIMIT);
            } else {
              state.shipSpeed = Math.max(0, state.shipSpeed - SKY_DRAG * SKY_MAX_SPEED * 0.25 * simDt);
              if (state.shipSpeed > 0.05) {
                state.shipX = clamp(state.shipX + Math.sin(state.shipYaw) * state.shipSpeed * simDt, -SKY_LIMIT, SKY_LIMIT);
                state.shipZ = clamp(state.shipZ + Math.cos(state.shipYaw) * state.shipSpeed * simDt, -SKY_LIMIT, SKY_LIMIT);
              }
            }
            const terrainH = sampleWorldHeight(state.shipX, state.shipZ);
            const targetAlt = Math.max(4.6, terrainH + 3.2);
            state.shipAlt += (targetAlt - state.shipAlt) * Math.min(1, simDt * 4.0);
            // Ambush when flying directly through a hostile Sky-Pirate Corsair
            if (state.skyGraceTimer <= 0) {
              const closePirate = findNearbyPirate(4.2);
              if (closePirate) {
                state.skyGraceTimer = 14.0;
                startBattle('sky_pirate_ambush');
              }
            }
          }

          // Auto-reveal sparkle when passing near undiscovered Sky-Sea landmarks
          for (const disc of SKY_DISCOVERIES) {
            if (!state.discoveredLandmarks.has(disc.id)) {
              const d = Math.hypot(state.shipX - disc.x, state.shipZ - disc.z);
              if (d < (disc.discoverRadius || 9.0) * 1.8 && !state.revealedLandmarks.has(disc.id)) {
                state.revealedLandmarks.add(disc.id);
                emitEvent('sky_reveal', { id: disc.id, name: disc.name });
              }
            }
          }
        }

        if (state.mode === 'battle' && state.battle) {
          const enemies = state.battle.enemies;
          for (let i = 0; i < enemies.length; i++) {
            const e = enemies[i];
            if (e.hurtAnim > 0) e.hurtAnim = e.hurtAnim > simDt ? e.hurtAnim - simDt : 0;
            if (e.atkAnim > 0) e.atkAnim = e.atkAnim > simDt ? e.atkAnim - simDt : 0;
          }
          if (state.battle.triggerWindow) {
            const tw = state.battle.triggerWindow;
            tw.t += simDt;
            if (tw.t >= tw.duration) {
              const totalHits = tw.totalHits || 1;
              const finishedIdx = tw.hitIndex || 0;
              if (finishedIdx + 1 < totalHits) {
                const targetEnemy = enemies[clamp(tw.action.enemyIdx ?? state.battle.selectedEnemyIdx, 0, enemies.length - 1)];
                if (targetEnemy) addPopup('MISS', targetEnemy.x, 3.0, targetEnemy.z, '#94a3b8', 'md');
                tw.hitIndex = finishedIdx + 1;
                tw.t = 0;
                tw.duration = Math.max(0.82, 1.02 - tw.hitIndex * 0.08);
              } else {
                const hitsLanded = tw.hitsLanded || 0;
                const saved = { ...tw.action, skipTrigger: true, triggerHit: hitsLanded > 0, hitsLanded, totalHits };
                state.battle.triggerWindow = null;
                executeHeroAction(saved);
              }
            }
          } else if (state.parryWindow && state.parryWindow.active) {
            const pw = state.parryWindow;
            pw.t += simDt;
            if (pw.t >= pw.duration) {
              pw.active = false;
              pw.resolved = true;
              const pendingId = pw.enemyId;
              state.parryWindow = null;
              pendingEnemyAttack = null;
              const en = enemies.find((e) => e.id === pendingId && e.hp > 0);
              if (en) executeEnemyTurn(en, 1.0);
              else advanceToNextTurn();
            }
          } else if (state.battle.turnActor?.side === 'enemy') {
            state.battle.enemyActTimer -= simDt;
            if (state.battle.enemyActTimer <= 0) {
              const en = enemies.find((e) => e.id === state.battle.turnActor.id && e.hp > 0);
              if (en) {
                pendingEnemyAttack = { enemyId: en.id };
                state.parryWindow = { active: true, t: 0, duration: PARRY_DURATION, enemyId: en.id, resolved: false };
              } else {
                advanceToNextTurn();
              }
            }
          }
        }
      }
    }

    // Per-zone surfaceKind, cached dialogueGesture, and smooth musicIntensity (zero allocs)
    state.surfaceKind = computeSurfaceKind();
    updateDialogueGesture();
    const targetIntensity = computeMusicIntensityTarget();
    state.musicIntensity = clamp(state.musicIntensity + (targetIntensity - state.musicIntensity) * Math.min(1, dt * 3.0), 0, 1);

    // SE(3) Camera Director evaluation (minimum-jerk mode transitions + spring-damper follow + VKP1 replay)
    const dialogueCamActive = state.mode === 'explore' && Boolean(state.dialogue || state.activeCutscene || state.pendingAte);
    if (state.replaying && decodedReplayBuffer && decodedReplayCount >= 2) {
      const totalDur = Math.max(REPLAY_FRAME_DURATION, (decodedReplayCount - 1) * REPLAY_FRAME_DURATION);
      state.replayTime = (state.replayTime + dt) % totalDur;
      const u = clamp(state.replayTime / REPLAY_FRAME_DURATION, 0, decodedReplayCount - 1);
      const i0 = Math.floor(u);
      const i1 = Math.min(decodedReplayCount - 1, i0 + 1);
      const alpha = u - i0;
      se3Spline2Into(
        decodedReplayBuffer, i0 * 7,
        decodedReplayBuffer, i1 * 7,
        alpha, cameraPoseBuf,
        splineRelBuf, splineXiBuf, splineExpBuf, splineTmpBuf
      );
      ensureFiniteUnitPose(cameraPoseBuf);
      snapCameraSpringTo(cameraPoseBuf);
      modeBlendActive = false;
      lastCameraMode = state.mode;
      lastDialogueCamActive = dialogueCamActive;
      lastCameraZone = state.zoneId;
    } else if (state.cutsceneTrack) {
      state.cutsceneTime += dt;
      const res = evalCutsceneDirector(state.cutsceneTrack, state.cutsceneTime);
      cameraPoseBuf.set(res.pose);
      ensureFiniteUnitPose(cameraPoseBuf);
      snapCameraSpringTo(cameraPoseBuf);
      modeBlendActive = false;
      lastCameraMode = state.mode;
      lastDialogueCamActive = dialogueCamActive;
      lastCameraZone = state.zoneId;
      if (res.finished) state.cutsceneTrack = null;
    } else {
      computeDesiredFollowPose(desiredPoseBuf, dialogueCamActive);
      ensureFiniteUnitPose(desiredPoseBuf);
      const modeChanged = state.mode !== lastCameraMode || dialogueCamActive !== lastDialogueCamActive;
      const zoneChanged = state.zoneId !== lastCameraZone;
      const dist = Math.hypot(
        desiredPoseBuf[4] - cameraSpring.pose[4],
        desiredPoseBuf[5] - cameraSpring.pose[5],
        desiredPoseBuf[6] - cameraSpring.pose[6]
      );

      if (dist > CAM_TELEPORT_SNAP_DIST || (zoneChanged && dist > CAM_TELEPORT_SNAP_DIST * 0.5)) {
        cameraPoseBuf.set(desiredPoseBuf);
        snapCameraSpringTo(desiredPoseBuf);
        modeBlendActive = false;
      } else if (modeChanged) {
        modeBlendStartBuf.set(cameraSpring.pose);
        ensureFiniteUnitPose(modeBlendStartBuf);
        if ((lastCameraMode === 'explore' && state.mode === 'battle') || (lastCameraMode === 'battle' && state.mode === 'explore')) {
          modeBlendDuration = 0.55;
        } else if (state.mode === 'victory' || state.mode === 'defeat' || lastCameraMode === 'victory' || lastCameraMode === 'defeat') {
          modeBlendDuration = 0.62;
        } else if (dialogueCamActive !== lastDialogueCamActive) {
          modeBlendDuration = 0.48;
        } else {
          modeBlendDuration = 0.58;
        }
        modeBlendElapsed = 0;
        modeBlendActive = true;
      }
      lastCameraMode = state.mode;
      lastDialogueCamActive = dialogueCamActive;
      lastCameraZone = state.zoneId;

      if (modeBlendActive) {
        modeBlendElapsed += dt;
        const u = clamp(modeBlendElapsed / modeBlendDuration, 0, 1);
        const mj = minimumJerkSE3(modeBlendStartBuf, desiredPoseBuf, u, modeBlendDuration);
        cameraPoseBuf.set(mj.pose);
        ensureFiniteUnitPose(cameraPoseBuf);
        snapCameraSpringTo(cameraPoseBuf);
        if (u >= 1) modeBlendActive = false;
      } else if (state.mode === 'explore' || state.mode === 'sky_map') {
        stepSpringDamperSE3(
          cameraSpring,
          desiredPoseBuf,
          dt,
          state.mode === 'sky_map' ? CAM_SKY_SPRING_OPTS : CAM_EXPLORE_SPRING_OPTS
        );
        ensureFiniteUnitPose(cameraSpring.pose);
        cameraPoseBuf.set(cameraSpring.pose);
      } else {
        cameraPoseBuf.set(desiredPoseBuf);
        snapCameraSpringTo(cameraPoseBuf);
      }
    }

    // Apply crisp transient recoil impulse directly to output buffer (never drifts spring state!)
    if (state.cameraRecoil > 0.001) {
      const r = state.cameraRecoil;
      const pulse = Math.sin(state.time * 52.0) * 0.25 + 0.75;
      cameraPoseBuf[5] += r * 0.14 * pulse;
      cameraPoseBuf[6] += r * 0.34;
    }

    if (earlyOpeningBattle) {
      return earlyOpeningBattle;
    }

    // Zero-copy fused XL WASM32 SIMD128 swarm kernel (NO redundant JS trig or V^-1 roundtrip!)
    const count = activeSwarmCount;
    if (!hsFrozen || _lastSwarmOut.length !== count * 8) {
      const vortex = state.spellVortexTimer > 0;
      const vortexN = vortex ? (count < 640 ? count : 640) : 0;
      const t = state.time;
      const swarmCx = state.mode === 'explore' ? state.playerX : 0;
      const swarmCz = state.mode === 'explore' ? state.playerZ : 0;
      const swarmRadMul = state.mode === 'explore' ? 1.65 : 1.0;

      if (chronoArenas) {
        _lastSwarmOut = chronoArenas.stepSwarm(count, t, swarmCx, swarmCz, swarmRadMul, vortexN);
      } else if (xlBatch) {
        _lastSwarmOut = stepChronoSwarmJS(fallbackSwarmParams, fallbackOut32, count, t, swarmCx, swarmCz, swarmRadMul, vortexN);
      } else {
        _lastSwarmOut = stepChronoSwarmJS(fallbackSwarmParams, fallbackOut32, count, t, swarmCx, swarmCz, swarmRadMul, vortexN);
      }
    }
    return _lastSwarmOut;
  }

  function evaluateHeroRig(hero, index, dt = 0) {
    const walkAmp = state.mode === 'explore' && state.moving ? 0.55 : 0;
    const phase = state.time * 8.5 + index * 1.4;
    const atkTilt = hero.atkAnim > 0 ? Math.sin(hero.atkAnim * Math.PI * 1.8) * 0.45 : 0;
    heroTwistsBuf.fill(0);
    // Subtle breathing / walking SE(3) joint twists
    heroTwistsBuf[1 * 6 + 3] = 0.06 + atkTilt; // torso pitch
    heroTwistsBuf[2 * 6 + 4] = Math.sin(state.time * 1.4 + index) * 0.08; // head sway
    heroTwistsBuf[3 * 6 + 3] = Math.sin(phase) * walkAmp - atkTilt * 0.4;
    heroTwistsBuf[4 * 6 + 3] = -Math.sin(phase) * walkAmp - atkTilt * 1.6;
    heroTwistsBuf[5 * 6 + 3] = -Math.sin(phase) * walkAmp;
    heroTwistsBuf[6 * 6 + 3] = Math.sin(phase) * walkAmp;
    let scratch = heroRigScratchMap.get(hero.id);
    if (!scratch) {
      const n = heroSkeleton.count;
      scratch = {
        worldPoses: new Float64Array(n * 7),
        skinPoses: new Float64Array(n * 7),
        skinDualQuats: new Float32Array(n * 8),
        deltaPoses: new Float64Array(n * 7),
        localFinal: new Float64Array(n * 7),
      };
      heroRigScratchMap.set(hero.id, scratch);
    }
    return evaluateRig(heroSkeleton, heroTwistsBuf, scratch);
  }

  function lerp3Into(a, b, m, dst) {
    dst[0] = a[0] + (b[0] - a[0]) * m;
    dst[1] = a[1] + (b[1] - a[1]) * m;
    dst[2] = a[2] + (b[2] - a[2]) * m;
  }

  function getActivePalette() {
    const era = ERAS[state.eraId] || ERAS['1000'];
    const m = state.ruinMix;
    if (m <= 0.01) return era;
    if (_paletteEraId !== state.eraId) {
      Object.assign(_paletteOut, era);
      _paletteOut.skyTop = _palSkyTop;
      _paletteOut.skyHorizon = _palSkyHorizon;
      _paletteOut.skyBottom = _palSkyBottom;
      _paletteOut.sunDir = _palSunDir;
      _paletteOut.sunColor = _palSunColor;
      _paletteOut.ambientColor = _palAmbientColor;
      _paletteOut.fogColor = _palFogColor;
      _paletteOut.pyreflyColor = _palPyreflyColor;
      _paletteOut.pyreflyAlt = _palPyreflyAlt;
      _paletteEraId = state.eraId;
    }
    lerp3Into(era.skyTop, RUIN_PHASE_PALETTE.skyTop, m, _palSkyTop);
    lerp3Into(era.skyHorizon, RUIN_PHASE_PALETTE.skyHorizon, m, _palSkyHorizon);
    lerp3Into(era.skyBottom, RUIN_PHASE_PALETTE.skyBottom, m, _palSkyBottom);
    lerp3Into(era.sunDir, RUIN_PHASE_PALETTE.sunDir, m, _palSunDir);
    lerp3Into(era.sunColor, RUIN_PHASE_PALETTE.sunColor, m, _palSunColor);
    lerp3Into(era.ambientColor, RUIN_PHASE_PALETTE.ambientColor, m, _palAmbientColor);
    lerp3Into(era.fogColor, RUIN_PHASE_PALETTE.fogColor, m, _palFogColor);
    lerp3Into(era.pyreflyColor, RUIN_PHASE_PALETTE.pyreflyColor, m, _palPyreflyColor);
    lerp3Into(era.pyreflyAlt, RUIN_PHASE_PALETTE.pyreflyAlt, m, _palPyreflyAlt);
    return _paletteOut;
  }

  function getNearbyPrompt() {
    if (state.mode === 'sky_map') {
      const nearPirate = state.worldTravelMode === 'airship' ? findNearbyPirate(8.0) : null;
      if (nearPirate) return `[E] Intercept ${nearPirate.name}!`;
      const nearDisc = findNearbySkyDiscovery();
      if (nearDisc) return `[E] Chart Discovery: ${nearDisc.name}`;
      const nearIsl = findNearbySkyIsland();
      if (nearIsl) return `[E] Enter ${nearIsl.name} (${nearIsl.year})`;
      if (state.worldTravelMode === 'foot') return '[F] Board Epoch-Invincible';
      const h = sampleWorldHeight(state.shipX, state.shipZ);
      if (h >= 0.25 && h <= 6.4) return '[F] Land & Explore On Foot';
      return null;
    }
    if (state.mode !== 'explore' || state.dialogue || state.activeCutscene) return null;
    const zone = ZONES[state.zoneId];
    if (zone) {
      const ex = findNearbyExit(zone);
      if (ex) return `[E] ${ex.label}`;
      for (const it of (zone.chests || [])) {
        if (!state.openedChests.has(it.id) && Math.hypot(state.playerX - it.x, state.playerZ - it.z) < ZONE_INTERACT_RADIUS) {
          return `[E] Open ${it.label}`;
        }
      }
      for (const it of (zone.drawPoints || [])) {
        if (!state.drainedPoints.has(it.id) && Math.hypot(state.playerX - it.x, state.playerZ - it.z) < ZONE_INTERACT_RADIUS) {
          return `[E] Draw from ${it.label}`;
        }
      }
      for (const lm of (zone.landmarks || [])) {
        if (Math.hypot(state.playerX - lm.x, state.playerZ - lm.z) < 3.4) {
          if (lm.action === 'forge') return `[E] Enter ${lm.label} (Forge)`;
          if (lm.action === 'shop') return `[E] Enter ${lm.label} (Shop)`;
          if (lm.action === 'inn') return `[E] Rest at ${lm.label} (Inn)`;
          return `[E] Inspect ${lm.label}`;
        }
      }
      for (const npc of (zone.npcs || [])) {
        const nRt = state.npcRuntime?.[npc.id];
        const nx = nRt ? nRt.x : npc.x;
        const nz = nRt ? nRt.z : npc.z;
        if (Math.hypot(state.playerX - nx, state.playerZ - nz) < ZONE_INTERACT_RADIUS) {
          return `[E] Speak with ${npc.name}`;
        }
      }
      if (zone.encounterId && zone.enemyPos && !state.defeatedEncounters.has(zone.encounterId)) {
        const eRt = state.enemyRuntime;
        const ex = eRt ? eRt.x : zone.enemyPos[0];
        const ez = eRt ? eRt.z : zone.enemyPos[1];
        if (Math.hypot(state.playerX - ex, state.playerZ - ez) < ZONE_INTERACT_RADIUS + 0.4) {
          return `[E] Engage ${ENCOUNTERS[zone.encounterId]?.name || zone.encounterId}`;
        }
      }
    }
    const era = ERAS[state.eraId];
    if (Math.hypot(state.playerX - era.gatePos[0], state.playerZ - era.gatePos[1]) < 3.4) {
      const nextEra = ERAS[ERA_ORDER[(ERA_ORDER.indexOf(state.eraId) + 1) % ERA_ORDER.length]];
      return `[E] Chrono-Gate → ${nextEra.year} ${nextEra.shortName}`;
    }
    if (era.encounterId && !state.defeatedEncounters.has(era.encounterId)) {
      if (Math.hypot(state.playerX - era.encounterPos[0], state.playerZ - era.encounterPos[1]) < 3.8) {
        return `[E] Engage ${ENCOUNTERS[era.encounterId].name}`;
      }
    }
    for (const it of (INTERACTABLES_BY_ERA[state.eraId] || [])) {
      if (Math.hypot(state.playerX - it.x, state.playerZ - it.z) < 2.8) {
        if (it.kind === 'chest' && !state.openedChests.has(it.id)) return `[E] Open ${it.label}`;
        if (it.kind === 'draw' && !state.drainedPoints.has(it.id)) return `[E] Draw from ${it.label}`;
      }
    }
    for (const npc of (NPCS_BY_ERA[state.eraId] || [])) {
      if (Math.hypot(state.playerX - npc.x, state.playerZ - npc.z) < 3.0) return `[E] Speak with ${npc.name}`;
    }
    return null;
  }

  // Initialize zone runtime & initial swarm tick
  initZoneRuntime(ZONES[state.zoneId]);
  const initialSwarm = step(0.016, {});

  return {
    state,
    get swarmCount() { return activeSwarmCount; },
    setSwarmBudget,
    usingVaektorWasm,
    usingXlSimd,
    usingChronoXl,
    chronoArenas,
    initialSwarm,
    step,
    startNewChronicle,
    startOpeningAssault,
    skipOpeningAssault,
    startBossShowcase,
    shiftEra,
    enterZone,
    enterSkyMap,
    toggleWorldLanding,
    setSkyTarget,
    sampleWorldHeight,
    dockAtIsland,
    claimSkyDiscovery,
    startCutscene,
    advanceCutscene,
    startSideQuest,
    completeSideQuest,
    getJournalData,
    getCurrentZone,
    getSkyState,
    emitVoice,
    tryInteract,
    fieldSlash,
    startBattle,
    executeHeroAction,
    fireTriggerInput,
    triggerParryInput,
    triggerHitstop,
    pushRipple,
    drainRippleEvents,
    useItem,
    scanEnemy,
    buyItem,
    equipGear,
    forgeRecipe,
    restAtCamp,
    startSuperboss,
    startNewGamePlus,
    getBestiary,
    getShopData,
    getEndingResult,
    resolveAteChoice,
    setMateriaSlot,
    setJunctionSlot,
    equipEsper,
    unlockSphereNode,
    swapActiveHero,
    computeHeroStats,
    computeCtbTimeline,
    getWeaponMateriaRgb,
    getActivePalette,
    getNearbyPrompt,
    getQuestObjective,
    saveChronicle,
    loadChronicle,
    startReplay,
    stopReplay,
    evaluateHeroRig,
    getHeroById,
    sampleGroundHeight: (x, z) => sampleBiomeAt(world, x, z).walkHeight,
    getTelemetry() {
      return {
        mode: state.mode,
        eraId: state.eraId,
        zoneId: state.zoneId,
        chapter: state.chapter,
        discoveredCount: state.discoveredLandmarks.size,
        voiceSeq: state.voiceSeq,
        styleRank: state.styleRank,
        styleScore: state.styleScore,
        usingVaektorWasm,
        usingXlSimd,
        usingChronoXl,
        swarmCount: activeSwarmCount,
        ruinPhase: state.ruinPhase,
        lastSpellElement: state.lastSpellElement,
        brokenWingSide: state.brokenWingSide,
        replaying: state.replaying,
        replayPosesDecoded: state.replayPosesDecoded,
        summonName: state.summonName,
        turnsTaken: state.stats.turnsTaken,
        partsBroken: state.stats.partsBroken,
        receiptValid: state.receiptValid,
        rngSeed: state.rngSeed,
        replayBytes: state.replayBytes ? state.replayBytes.length : 0,
        gil: state.gil,
        newGamePlusCount: state.newGamePlusCount,
        endingId: state.endingId,
        surfaceKind: state.surfaceKind,
        hitstopMs: Math.round(state.hitstopRemaining * 10000) / 10,
        timeScale: state.timeScale,
        cameraSpringActive: true,
        cameraRecoil: state.cameraRecoil,
        lastImpactKind: state.lastImpactKind,
        musicIntensity: state.musicIntensity,
        dialogueGestureMood: state.dialogueGesture.mood,
      };
    },
  };
}
