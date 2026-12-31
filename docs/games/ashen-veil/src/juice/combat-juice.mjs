/**
 * Deterministic combat juice, style rank, overdrive, camera trauma,
 * post-FX envelopes, and bounded 2.5D VFX pools for Ashen Veil.
 *
 * Pure ES module: zero DOM, zero dependencies, deterministic Mulberry32 PRNG, zero external URLs.
 */

export const STYLE_RANKS = Object.freeze([
  Object.freeze({ id: 'D', label: 'CENDRE', min: 0, color: '#9c9288', glow: '#6a625c' }),
  Object.freeze({ id: 'C', label: 'BRAISE', min: 100, color: '#d99a62', glow: '#9d5d2e' }),
  Object.freeze({ id: 'B', label: 'FLAMME', min: 250, color: '#f2b85e', glow: '#c8712c' }),
  Object.freeze({ id: 'A', label: 'BRASIER', min: 450, color: '#ff8f52', glow: '#d14328' }),
  Object.freeze({ id: 'S', label: 'LÉGENDE', min: 700, color: '#ffd97a', glow: '#ff9d3b' }),
  Object.freeze({ id: 'SS', label: 'MYTHIQUE', min: 1000, color: '#a8f0e4', glow: '#4fd1c5' }),
  Object.freeze({ id: 'SSS', label: 'SOUVERAIN', min: 1400, color: '#fff3c4', glow: '#ff6e9c' }),
]);

const STYLE_RANK_STATES = Object.freeze(
  STYLE_RANKS.map((tier, index) => Object.freeze({ ...tier, index }))
);

const MAX_STYLE_POINTS = 1750;
const COMBO_WINDOW = 3.2;
const STREAK_WINDOW = 5.0;
const STYLE_GRACE_WINDOW = 1.65;
const OVERDRIVE_DRAIN_PER_SEC = 0.115;

const CAP_PARTICLES = 260;
const CAP_SHOCKWAVES = 24;
const CAP_DECALS = 20;
const CAP_AFTERIMAGES = 28;
const CAP_SLASHES = 18;
const CAP_CALLOUTS = 12;
const CAP_SOUL_ORBS = 24;

const SPELL_PALETTES = Object.freeze({
  ember: Object.freeze({ main: '#ff8744', core: '#fff1c1', hot: '#ff5228', decal: '#1d120e', smoke: '#3b2c26' }),
  fire: Object.freeze({ main: '#ff8744', core: '#fff1c1', hot: '#ff5228', decal: '#1d120e', smoke: '#3b2c26' }),
  arcane: Object.freeze({ main: '#a88cff', core: '#f2ecff', hot: '#7156ff', decal: '#161124', smoke: '#2d2542' }),
  frost: Object.freeze({ main: '#7ce8ff', core: '#f0fdff', hot: '#38bdf8', decal: '#111e26', smoke: '#263947' }),
  ice: Object.freeze({ main: '#7ce8ff', core: '#f0fdff', hot: '#38bdf8', decal: '#111e26', smoke: '#263947' }),
  storm: Object.freeze({ main: '#ffd966', core: '#ffffff', hot: '#7ce8db', decal: '#18181f', smoke: '#323540' }),
  lightning: Object.freeze({ main: '#ffd966', core: '#ffffff', hot: '#7ce8db', decal: '#18181f', smoke: '#323540' }),
  holy: Object.freeze({ main: '#ffe194', core: '#fffdf2', hot: '#ffad42', decal: '#211c12', smoke: '#3d3426' }),
  shadow: Object.freeze({ main: '#d870ff', core: '#ffe8ff', hot: '#8a2be2', decal: '#140e1c', smoke: '#271e36' }),
});

const WEAPON_SLASH_PROFILES = Object.freeze({
  sword: Object.freeze({ radius: 42, arc: 1.85 }),
  blade: Object.freeze({ radius: 44, arc: 1.9 }),
  greatsword: Object.freeze({ radius: 56, arc: 2.3 }),
  axe: Object.freeze({ radius: 48, arc: 2.15 }),
  halberd: Object.freeze({ radius: 60, arc: 2.0 }),
  spear: Object.freeze({ radius: 58, arc: 0.95 }),
  dagger: Object.freeze({ radius: 30, arc: 1.55 }),
  bow: Object.freeze({ radius: 34, arc: 1.2 }),
  staff: Object.freeze({ radius: 40, arc: 1.7 }),
  arcane: Object.freeze({ radius: 44, arc: 2.0 }),
});

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function createMulberry32(seed) {
  let a = seed >>> 0;
  return function nextRand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getRankIndexForPoints(points) {
  let idx = 0;
  for (let i = STYLE_RANKS.length - 1; i >= 0; i -= 1) {
    if (points >= STYLE_RANKS[i].min) {
      idx = i;
      break;
    }
  }
  return idx;
}

function computeNextProgress(points, rankIndex) {
  if (rankIndex >= STYLE_RANKS.length - 1) return 1;
  const curMin = STYLE_RANKS[rankIndex].min;
  const nextMin = STYLE_RANKS[rankIndex + 1].min;
  return clamp((points - curMin) / (nextMin - curMin), 0, 1);
}

function getSpellPalette(spell) {
  if (!spell) return SPELL_PALETTES.arcane;
  const key = String(spell).toLowerCase();
  return SPELL_PALETTES[key] || SPELL_PALETTES.arcane;
}

function getWeaponSlashProfile(weapon) {
  if (!weapon) return WEAPON_SLASH_PROFILES.sword;
  const key = String(weapon).toLowerCase();
  return WEAPON_SLASH_PROFILES[key] || WEAPON_SLASH_PROFILES.sword;
}

/**
 * Pool helper that keeps active items dense inside `active` (never exceeding `cap`),
 * recycles expired objects via `free`, and overwrites the shortest-remaining-life
 * entry in-place when full so memory stays strictly bounded.
 */
function acquireSlot(active, free, cap, factory) {
  if (active.length < cap) {
    const obj = free.length > 0 ? free.pop() : factory();
    active.push(obj);
    return obj;
  }
  let victimIdx = 0;
  let minLife = active[0].life;
  for (let i = 1; i < active.length; i += 1) {
    if (active[i].life < minLife) {
      minLife = active[i].life;
      victimIdx = i;
    }
  }
  return active[victimIdx];
}

function recycleAt(active, free, index) {
  const lastIdx = active.length - 1;
  const item = active[index];
  if (index !== lastIdx) {
    active[index] = active[lastIdx];
  }
  active.pop();
  free.push(item);
}

function makeParticle() {
  return {
    x: 0, y: 0, z: 0,
    vx: 0, vy: 0, vz: 0,
    size: 2, life: 0, maxLife: 0.5,
    color: '#ffd97a', core: '#fffdf2',
    drag: 0.04, gravity: 480, bounce: 0.45,
    kind: 'spark',
  };
}

function makeShockwave() {
  return {
    x: 0, y: 0, rx: 4, maxR: 48,
    life: 0, maxLife: 0.35,
    color: '#ffd97a', width: 2.5, ring: 1,
  };
}

function makeDecal() {
  return {
    x: 0, y: 0, radius: 24,
    life: 0, maxLife: 6,
    color: '#18110e', hotColor: '#ff7034',
    kind: 'scorch',
  };
}

function makeAfterimage() {
  return {
    x: 0, y: 0, angle: 0, facing: 1,
    weapon: 'sword', life: 0, maxLife: 0.22,
    color: '#7ce8db', team: 0,
  };
}

function makeSlash() {
  return {
    x: 0, y: 0, angle: 0,
    life: 0, maxLife: 0.18,
    radius: 42, arc: 1.85, dir: 1,
    color: '#ffbe6b', core: '#fff8e1',
    weapon: 'sword',
  };
}

function makeCallout() {
  return {
    x: 0, y: 0, vy: -34,
    text: '', sub: '',
    color: '#ffd97a', life: 0, maxLife: 1.1,
    scale: 1,
  };
}

function makeSoulOrb() {
  return {
    x: 0, y: 0, vx: 0, vy: 0,
    targetX: 384, targetY: 256,
    life: 0, maxLife: 0.9,
    color: '#a8f0e4',
  };
}

export function createCombatJuice({ seed = 1337, onRankUp = null, onOverdrive = null } = {}) {
  let rand = createMulberry32(seed);
  const initialSeed = seed >>> 0;

  // Bounded active pools & object free-lists (zero GC thrash)
  const particles = [];
  const freeParticles = [];
  const shockwaves = [];
  const freeShockwaves = [];
  const decals = [];
  const freeDecals = [];
  const afterimages = [];
  const freeAfterimages = [];
  const slashes = [];
  const freeSlashes = [];
  const callouts = [];
  const freeCallouts = [];
  const soulOrbs = [];
  const freeSoulOrbs = [];

  // Internal envelopes & timers
  let simTime = 0;
  let trauma = 0;
  let kickX = 0;
  let kickY = 0;
  let zoomTarget = 1;
  let slowmoFactor = 0.42;
  let styleGraceTimer = 0;
  let lowHpStrength = 0;
  let slashDir = 1;
  let stepResult = { timeScale: 1, hitstopActive: false };

  // Public state object returned by getState() (mutated in-place for 60 FPS rendering)
  const state = {
    // Combo & Style
    combo: 0,
    peakCombo: 0,
    comboTimer: 0,
    comboPop: 0,
    stylePoints: 0,
    styleRank: STYLE_RANK_STATES[0],
    styleNextProgress: 0,
    rankPop: 0,
    peakRank: STYLE_RANK_STATES[0],
    streak: 0,
    streakTimer: 0,
    overdrive: 0,
    overdriveActive: false,
    intensity: 0,

    // Camera & PostFX
    shakeX: 0,
    shakeY: 0,
    shakeRot: 0,
    zoom: 1,
    impactFlash: 0,
    flashColor: '#fff3d4',
    chroma: 0,
    speedLines: 0,
    letterbox: 0,
    lowHpPulse: 0,
    hitstop: 0,
    slowmo: 0,
    timeScale: 1,

    // Bounded pools
    particles,
    shockwaves,
    decals,
    afterimages,
    slashes,
    callouts,
    soulOrbs,
  };

  function range(min, max) {
    return min + rand() * (max - min);
  }

  function addTrauma(amount, dirX = 0, dirY = 0, kickMag = 0) {
    trauma = clamp(trauma + amount, 0, 1);
    if (kickMag > 0) {
      kickX = clamp(kickX + dirX * kickMag, -12, 12);
      kickY = clamp(kickY + dirY * kickMag, -10, 10);
    }
  }

  function bumpZoom(target) {
    zoomTarget = clamp(Math.max(zoomTarget, target), 1.0, 1.06);
  }

  function bumpFlash(alpha, color) {
    if (alpha >= state.impactFlash * 0.85) {
      state.flashColor = color;
    }
    state.impactFlash = clamp(Math.max(state.impactFlash, alpha), 0, 1);
  }

  function spawnParticle(
    x, y, z, vx, vy, vz, size, maxLife, color, core, drag, gravity, bounce, kind
  ) {
    const p = acquireSlot(particles, freeParticles, CAP_PARTICLES, makeParticle);
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.size = size;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.color = color;
    p.core = core;
    p.drag = drag;
    p.gravity = gravity;
    p.bounce = bounce;
    p.kind = kind;
  }

  function spawnShockwave(x, y, maxR, maxLife, color, width = 2.6, ring = 1) {
    const s = acquireSlot(shockwaves, freeShockwaves, CAP_SHOCKWAVES, makeShockwave);
    s.x = x;
    s.y = y;
    s.rx = Math.max(4, maxR * 0.14);
    s.maxR = maxR;
    s.life = maxLife;
    s.maxLife = maxLife;
    s.color = color;
    s.width = width;
    s.ring = ring;
  }

  function spawnDecal(x, y, radius, maxLife, color, hotColor, kind) {
    const d = acquireSlot(decals, freeDecals, CAP_DECALS, makeDecal);
    d.x = x;
    d.y = y;
    d.radius = radius;
    d.life = maxLife;
    d.maxLife = maxLife;
    d.color = color;
    d.hotColor = hotColor;
    d.kind = kind;
  }

  function spawnAfterimage(x, y, angle, facing, weapon, color, team, maxLife = 0.24) {
    const a = acquireSlot(afterimages, freeAfterimages, CAP_AFTERIMAGES, makeAfterimage);
    a.x = x;
    a.y = y;
    a.angle = angle;
    a.facing = facing;
    a.weapon = weapon;
    a.life = maxLife;
    a.maxLife = maxLife;
    a.color = color;
    a.team = team;
  }

  function spawnSlash(x, y, angle, radius, arc, dir, color, core, weapon, maxLife = 0.18) {
    const s = acquireSlot(slashes, freeSlashes, CAP_SLASHES, makeSlash);
    s.x = x;
    s.y = y;
    s.angle = angle;
    s.life = maxLife;
    s.maxLife = maxLife;
    s.radius = radius;
    s.arc = arc;
    s.dir = dir;
    s.color = color;
    s.core = core;
    s.weapon = weapon;
  }

  function spawnCallout(x, y, text, sub = '', color = '#ffd97a', scale = 1, maxLife = 1.05, vy = -34) {
    if (!text) return;
    const c = acquireSlot(callouts, freeCallouts, CAP_CALLOUTS, makeCallout);
    c.x = x;
    c.y = y;
    c.vy = vy;
    c.text = text;
    c.sub = sub;
    c.color = color;
    c.life = maxLife;
    c.maxLife = maxLife;
    c.scale = scale;
  }

  function spawnSoulOrb(x, y, targetX, targetY, color = '#a8f0e4') {
    const o = acquireSlot(soulOrbs, freeSoulOrbs, CAP_SOUL_ORBS, makeSoulOrb);
    const a = range(0, Math.PI * 2);
    const spd = range(95, 220);
    o.x = x;
    o.y = y;
    o.vx = Math.cos(a) * spd;
    o.vy = Math.sin(a) * spd - range(20, 65);
    o.targetX = targetX;
    o.targetY = targetY;
    const life = range(0.55, 1.05);
    o.life = life;
    o.maxLife = life;
    o.color = color;
  }

  function spawnSparkBurst(x, y, count, baseAngle, spread, minSpd, maxSpd, color, core, size = 2.6, z = 12) {
    for (let i = 0; i < count; i += 1) {
      const a = baseAngle + range(-spread * 0.5, spread * 0.5);
      const spd = range(minSpd, maxSpd);
      spawnParticle(
        x + range(-3, 3),
        y + range(-3, 3),
        z + range(0, 6),
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        range(70, 175),
        range(size * 0.65, size * 1.35),
        range(0.42, 0.78),
        color,
        core,
        0.035,
        range(560, 780),
        range(0.38, 0.58),
        'spark'
      );
    }
  }

  function spawnEmberBurst(x, y, count, color, core, z = 8, maxSpd = 140) {
    for (let i = 0; i < count; i += 1) {
      const a = range(0, Math.PI * 2);
      const spd = range(22, maxSpd);
      spawnParticle(
        x + range(-6, 6),
        y + range(-6, 6),
        z + range(0, 10),
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        range(55, 160),
        range(1.8, 3.6),
        range(0.42, 0.95),
        color,
        core,
        0.05,
        range(140, 260),
        range(0.3, 0.5),
        'ember'
      );
    }
  }

  function spawnSmokeBurst(x, y, count, color, spreadR = 14, maxSpd = 68) {
    for (let i = 0; i < count; i += 1) {
      const a = range(0, Math.PI * 2);
      const spd = range(10, maxSpd);
      spawnParticle(
        x + range(-spreadR, spreadR),
        y + range(-spreadR * 0.6, spreadR * 0.6),
        range(2, 12),
        Math.cos(a) * spd,
        Math.sin(a) * spd * 0.65,
        range(18, 52),
        range(6, 13),
        range(0.45, 0.92),
        color,
        color,
        0.07,
        -22,
        0,
        'smoke'
      );
    }
  }

  function spawnRingParticle(x, y, color, core, size = 10, maxLife = 0.28) {
    spawnParticle(x, y, 10, 0, 0, 0, size, maxLife, color, core, 0, 0, 0, 'ring');
  }

  function addComboAndStyle(comboInc, styleGain, overdriveGain, x, y, quietCallouts = false) {
    if (comboInc > 0) {
      state.combo += comboInc;
      state.comboTimer = COMBO_WINDOW;
      state.comboPop = 1;
      if (state.combo > state.peakCombo) {
        state.peakCombo = state.combo;
      }
    }

    if (styleGain > 0) {
      const prevRank = state.styleRank;
      const comboMult = 1 + Math.min(0.8, state.combo * 0.045);
      const odMult = state.overdriveActive ? 1.25 : 1;
      state.stylePoints = clamp(
        state.stylePoints + styleGain * comboMult * odMult,
        0,
        MAX_STYLE_POINTS
      );
      styleGraceTimer = STYLE_GRACE_WINDOW;

      const nextIdx = getRankIndexForPoints(state.stylePoints);
      state.styleRank = STYLE_RANK_STATES[nextIdx];
      state.styleNextProgress = computeNextProgress(state.stylePoints, nextIdx);

      if (nextIdx > prevRank.index) {
        state.rankPop = 1.0;
        if (nextIdx > state.peakRank.index) {
          state.peakRank = state.styleRank;
        }
        bumpFlash(0.16 + nextIdx * 0.025, state.styleRank.color);
        state.speedLines = Math.max(state.speedLines, 0.22 + nextIdx * 0.07);
        spawnShockwave(x, y, 52 + nextIdx * 8, 0.36, state.styleRank.color, 2.8, 1);
        if (!quietCallouts) {
          spawnCallout(
            x,
            y - 52,
            `${state.styleRank.id} · ${state.styleRank.label}`,
            '',
            state.styleRank.color,
            1.08 + nextIdx * 0.04,
            1.15,
            -38
          );
        }
        if (typeof onRankUp === 'function') {
          onRankUp(state.styleRank, prevRank);
        }
      }
    }

    if (overdriveGain > 0 && !state.overdriveActive) {
      state.overdrive = clamp(state.overdrive + overdriveGain, 0, 1);
      if (state.overdrive >= 1) {
        state.overdriveActive = true;
        state.speedLines = Math.max(state.speedLines, 0.9);
        state.chroma = Math.max(state.chroma, 0.72);
        state.letterbox = Math.max(state.letterbox, 0.55);
        bumpFlash(0.42, '#ffd97a');
        bumpZoom(1.055);
        addTrauma(0.55);
        spawnShockwave(x, y, 130, 0.5, '#ffd97a', 4.2, 1);
        spawnShockwave(x, y, 92, 0.38, '#fff6d6', 2.4, 2);
        spawnEmberBurst(x, y, 18, '#ffd97a', '#fffef0', 14, 190);
        if (!quietCallouts) {
          spawnCallout(x, y - 64, 'OVERDRIVE!', 'EMBRASURE', '#ffd97a', 1.32, 1.35, -36);
        }
        if (typeof onOverdrive === 'function') {
          onOverdrive(state);
        }
      }
    }

    updateIntensityInstant();
  }

  function updateIntensityInstant() {
    const target = clamp(
      (state.stylePoints / 1200) * 0.65 +
      (state.combo / 16) * 0.25 +
      (state.overdriveActive ? 0.35 : 0) +
      trauma * 0.15,
      0,
      1
    );
    if (target > state.intensity) {
      state.intensity = clamp(state.intensity + (target - state.intensity) * 0.45, 0, 1);
    }
  }

  function clearPool(active, free) {
    while (active.length > 0) {
      free.push(active.pop());
    }
  }

  function reset() {
    rand = createMulberry32(initialSeed);
    simTime = 0;
    trauma = 0;
    kickX = 0;
    kickY = 0;
    zoomTarget = 1;
    slowmoFactor = 0.42;
    styleGraceTimer = 0;
    lowHpStrength = 0;
    slashDir = 1;

    state.combo = 0;
    state.peakCombo = 0;
    state.comboTimer = 0;
    state.comboPop = 0;
    state.stylePoints = 0;
    state.styleRank = STYLE_RANK_STATES[0];
    state.styleNextProgress = 0;
    state.rankPop = 0;
    state.peakRank = STYLE_RANK_STATES[0];
    state.streak = 0;
    state.streakTimer = 0;
    state.overdrive = 0;
    state.overdriveActive = false;
    state.intensity = 0;

    state.shakeX = 0;
    state.shakeY = 0;
    state.shakeRot = 0;
    state.zoom = 1;
    state.impactFlash = 0;
    state.flashColor = '#fff3d4';
    state.chroma = 0;
    state.speedLines = 0;
    state.letterbox = 0;
    state.lowHpPulse = 0;
    state.hitstop = 0;
    state.slowmo = 0;
    state.timeScale = 1;

    clearPool(particles, freeParticles);
    clearPool(shockwaves, freeShockwaves);
    clearPool(decals, freeDecals);
    clearPool(afterimages, freeAfterimages);
    clearPool(slashes, freeSlashes);
    clearPool(callouts, freeCallouts);
    clearPool(soulOrbs, freeSoulOrbs);
  }

  function step(rawDt, quiet = false) {
    const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0, 0, 0.05);
    simTime += dt;

    // Hitstop & slowmo envelopes (quiet suppresses all time distortion & camera FX)
    let hitstopActive = false;
    if (quiet) {
      state.hitstop = 0;
      state.slowmo = 0;
      state.timeScale = 1;
      trauma = 0;
      kickX = 0;
      kickY = 0;
      zoomTarget = 1;
      state.zoom = 1;
      state.shakeX = 0;
      state.shakeY = 0;
      state.shakeRot = 0;
      state.impactFlash = 0;
      state.chroma = 0;
      state.speedLines = 0;
      state.letterbox = 0;
    } else {
      if (state.hitstop > 0) {
        state.hitstop = Math.max(0, state.hitstop - dt);
        hitstopActive = true;
      }
      if (state.slowmo > 0) {
        state.slowmo = Math.max(0, state.slowmo - dt);
      }
      let targetTimeScale = 1;
      if (hitstopActive) {
        targetTimeScale = 0.22;
      } else if (state.slowmo > 0) {
        const blend = clamp(state.slowmo / 0.22, 0, 1);
        targetTimeScale = 1 - (1 - slowmoFactor) * blend;
      }
      targetTimeScale = clamp(targetTimeScale, 0.22, 1.0);
      const scaleRate = hitstopActive ? 28 : 12;
      state.timeScale = clamp(
        state.timeScale + (targetTimeScale - state.timeScale) * Math.min(1, dt * scaleRate),
        0.22,
        1.0
      );
      if (hitstopActive) {
        state.timeScale = 0.22;
      }

      // Trauma & directional kick decay
      trauma = Math.max(0, trauma - dt * 1.95);
      const kickDecay = Math.exp(-dt * 18);
      kickX *= kickDecay;
      kickY *= kickDecay;

      const shake = trauma * trauma;
      const oscX = Math.sin(simTime * 57.3) * 0.65 + Math.cos(simTime * 91.7) * 0.35;
      const oscY = Math.cos(simTime * 63.1) * 0.65 + Math.sin(simTime * 83.9) * 0.35;
      const oscR = Math.sin(simTime * 43.7) * 0.7 + Math.cos(simTime * 71.3) * 0.3;
      state.shakeX = oscX * shake * 11.5 + kickX;
      state.shakeY = oscY * shake * 9.5 + kickY;
      state.shakeRot = oscR * shake * 0.022;

      // Zoom spring toward target, target decays toward 1.0
      zoomTarget = 1 + (zoomTarget - 1) * Math.exp(-dt * 6.5);
      zoomTarget = clamp(zoomTarget, 1.0, 1.06);
      state.zoom = clamp(
        state.zoom + (zoomTarget - state.zoom) * Math.min(1, dt * 14),
        1.0,
        1.06
      );

      // PostFX envelopes
      state.impactFlash = Math.max(0, state.impactFlash - dt * 3.8);
      state.chroma = Math.max(0, state.chroma - dt * 2.9);
      state.speedLines = Math.max(0, state.speedLines - dt * 2.1);
      state.letterbox = Math.max(0, state.letterbox - dt * 1.15);
    }

    // Low HP heartbeat pulse
    if (lowHpStrength > 0.001) {
      const beat = Math.max(0, Math.sin(simTime * 7.2));
      const echo = Math.max(0, Math.sin(simTime * 7.2 - 1.15)) * 0.55;
      const wave = 0.25 + 0.75 * Math.min(1, beat * beat + echo * echo);
      state.lowHpPulse = clamp(lowHpStrength * wave, 0, 1);
    } else {
      state.lowHpPulse = Math.max(0, state.lowHpPulse - dt * 3.5);
    }

    // Spring pop decays
    state.comboPop = Math.max(0, state.comboPop - dt * 4.5);
    state.rankPop = Math.max(0, state.rankPop - dt * 3.4);

    // Combo timer
    if (state.comboTimer > 0) {
      state.comboTimer = Math.max(0, state.comboTimer - dt);
      if (state.comboTimer === 0) {
        state.combo = 0;
      }
    }

    // Streak timer
    if (state.streakTimer > 0) {
      state.streakTimer = Math.max(0, state.streakTimer - dt);
      if (state.streakTimer === 0) {
        state.streak = 0;
      }
    }

    // Style decay after grace period
    if (styleGraceTimer > 0) {
      styleGraceTimer = Math.max(0, styleGraceTimer - dt);
    } else if (state.stylePoints > 0) {
      const decayRate = 18 + state.styleRank.index * 11;
      state.stylePoints = Math.max(0, state.stylePoints - decayRate * dt);
      const nextIdx = getRankIndexForPoints(state.stylePoints);
      state.styleRank = STYLE_RANK_STATES[nextIdx];
      state.styleNextProgress = computeNextProgress(state.stylePoints, nextIdx);
    }

    // Overdrive drain
    if (state.overdriveActive) {
      state.overdrive = Math.max(0, state.overdrive - OVERDRIVE_DRAIN_PER_SEC * dt);
      if (state.overdrive === 0) {
        state.overdriveActive = false;
      }
    }

    // Adaptive music/FX intensity smoothing
    const targetIntensity = clamp(
      (state.stylePoints / 1200) * 0.65 +
      (state.combo / 16) * 0.25 +
      (state.overdriveActive ? 0.35 : 0) +
      trauma * 0.15,
      0,
      1
    );
    state.intensity = clamp(
      state.intensity + (targetIntensity - state.intensity) * Math.min(1, dt * 4.2),
      0,
      1
    );

    const effDt = quiet ? dt : dt * state.timeScale;

    // Update 2.5D particles
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life -= effDt;
      if (p.life <= 0) {
        recycleAt(particles, freeParticles, i);
        continue;
      }
      if (p.kind !== 'ring') {
        const dragFactor = p.drag > 0 ? Math.pow(Math.max(0, 1 - p.drag), effDt * 60) : 1;
        p.vx *= dragFactor;
        p.vy *= dragFactor;
        p.x += p.vx * effDt;
        p.y += p.vy * effDt;
        p.vz -= p.gravity * effDt;
        p.z += p.vz * effDt;
        if (p.z < 0) {
          p.z = 0;
          if (p.bounce > 0 && p.vz < -12) {
            p.vz = -p.vz * p.bounce;
            p.vx *= 0.78;
            p.vy *= 0.78;
          } else {
            p.vz = 0;
            p.vx *= 0.66;
            p.vy *= 0.66;
          }
        }
      }
    }

    // Update shockwaves
    for (let i = shockwaves.length - 1; i >= 0; i -= 1) {
      const s = shockwaves[i];
      s.life -= effDt;
      if (s.life <= 0) {
        recycleAt(shockwaves, freeShockwaves, i);
        continue;
      }
      const t = 1 - s.life / s.maxLife;
      const easeOut = 1 - (1 - t) * (1 - t) * (1 - t);
      s.rx = Math.max(4, s.maxR * easeOut);
    }

    // Update decals
    for (let i = decals.length - 1; i >= 0; i -= 1) {
      const d = decals[i];
      d.life -= effDt;
      if (d.life <= 0) {
        recycleAt(decals, freeDecals, i);
      }
    }

    // Update afterimages
    for (let i = afterimages.length - 1; i >= 0; i -= 1) {
      const a = afterimages[i];
      a.life -= effDt;
      if (a.life <= 0) {
        recycleAt(afterimages, freeAfterimages, i);
      }
    }

    // Update slashes
    for (let i = slashes.length - 1; i >= 0; i -= 1) {
      const s = slashes[i];
      s.life -= effDt;
      if (s.life <= 0) {
        recycleAt(slashes, freeSlashes, i);
      }
    }

    // Update callouts (use real dt so UI text stays snappy even in slowmo)
    for (let i = callouts.length - 1; i >= 0; i -= 1) {
      const c = callouts[i];
      c.life -= dt;
      if (c.life <= 0) {
        recycleAt(callouts, freeCallouts, i);
        continue;
      }
      c.y += c.vy * dt;
      c.vy *= Math.pow(0.92, dt * 60);
    }

    // Update homing soul orbs with tangential curl
    for (let i = soulOrbs.length - 1; i >= 0; i -= 1) {
      const o = soulOrbs[i];
      o.life -= effDt;
      if (o.life <= 0) {
        recycleAt(soulOrbs, freeSoulOrbs, i);
        continue;
      }
      const age = 1 - o.life / o.maxLife;
      const dx = o.targetX - o.x;
      const dy = o.targetY - o.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (age > 0.16 && dist < 14) {
        spawnSparkBurst(o.x, o.y, 2, 0, Math.PI * 2, 20, 75, o.color, '#ffffff', 1.9, 10);
        recycleAt(soulOrbs, freeSoulOrbs, i);
        continue;
      }
      const tx = dx / dist;
      const ty = dy / dist;
      const pull = (260 + age * 1100);
      const curlSign = (i % 2 === 0 ? 1 : -1);
      const curl = curlSign * (1 - age) * 240;
      o.vx += (tx * pull - ty * curl) * effDt;
      o.vy += (ty * pull + tx * curl) * effDt;
      const damp = Math.pow(0.92, effDt * 60);
      o.vx *= damp;
      o.vy *= damp;
      o.x += o.vx * effDt;
      o.y += o.vy * effDt;
    }

    stepResult.timeScale = state.timeScale;
    stepResult.hitstopActive = hitstopActive;
    return stepResult;
  }

  function onHit({
    x = 384,
    y = 256,
    angle = 0,
    value = 10,
    source = 'sword',
    isPlayer = false,
    isCrit = false,
    team = 0,
    quietCallouts = false,
  } = {}) {
    const heavy = isCrit || value >= 22 || source === 'riposte' || source === 'greatsword';
    const baseColor = isCrit ? '#ffd97a' : (team === 1 ? '#ff8b72' : '#ffcf7d');
    const coreColor = '#fff9e6';
    const sparkCount = heavy ? 14 : 8;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);

    spawnSparkBurst(x, y, sparkCount, angle, 1.45, heavy ? 150 : 95, heavy ? 340 : 230, baseColor, coreColor, heavy ? 3.0 : 2.3, 14);
    spawnSparkBurst(x, y, 3, angle + Math.PI, 0.9, 60, 140, baseColor, coreColor, 2.0, 12);
    spawnRingParticle(x, y, baseColor, coreColor, heavy ? 22 : 14, 0.2);
    spawnShockwave(x, y, heavy ? 54 : 34, 0.24, baseColor, heavy ? 3.0 : 2.0, 1);

    if (isCrit || heavy) {
      addTrauma(isPlayer ? 0.42 : 0.26, dx, dy, isPlayer ? 4.5 : 2.2);
      state.hitstop = Math.max(state.hitstop, isPlayer ? 0.052 : 0.028);
      bumpFlash(isPlayer ? 0.2 : 0.1, baseColor);
      bumpZoom(isPlayer ? 1.028 : 1.012);
      state.chroma = Math.max(state.chroma, isPlayer ? 0.28 : 0.1);
      if (isPlayer) {
        state.speedLines = Math.max(state.speedLines, 0.34);
      }
      if (!quietCallouts && isCrit && isPlayer) {
        spawnCallout(x, y - 34, 'CRITIQUE!', `${Math.round(value)}`, '#ffd97a', 1.12, 0.85, -42);
      }
    } else {
      addTrauma(isPlayer ? 0.22 : 0.13, dx, dy, isPlayer ? 2.4 : 1.2);
      state.hitstop = Math.max(state.hitstop, isPlayer ? 0.026 : 0.012);
      bumpFlash(isPlayer ? 0.09 : 0.04, '#fff2d1');
      if (isPlayer) {
        bumpZoom(1.01);
      }
    }

    if (isPlayer) {
      const styleGain = (isCrit ? 52 : 30) + Math.min(35, value * 0.9);
      const odGain = isCrit ? 0.11 : 0.062;
      addComboAndStyle(1, styleGain, odGain, x, y, quietCallouts);
    }
  }

  function onParry({
    x = 384,
    y = 256,
    angle = 0,
    perfect = false,
    reflect = false,
    isPlayer = false,
    quietCallouts = false,
  } = {}) {
    const color = reflect ? '#a8f0e4' : (perfect ? '#fff0a6' : '#d6e7f5');
    const core = '#ffffff';
    spawnSparkBurst(x, y, perfect ? 20 : 12, angle, Math.PI * 1.4, 140, perfect ? 380 : 250, color, core, perfect ? 3.2 : 2.5, 16);
    spawnShockwave(x, y, perfect ? 78 : 48, 0.34, color, perfect ? 3.8 : 2.4, 1);
    spawnRingParticle(x, y, color, core, perfect ? 28 : 18, 0.24);

    if (perfect) {
      spawnShockwave(x, y, 108, 0.44, '#7ce8db', 2.0, 2);
      spawnDecal(x, y, 36, 4.5, '#192b2a', '#7ce8db', 'rune');
      addTrauma(0.56, Math.cos(angle), Math.sin(angle), 5.0);
      state.hitstop = Math.max(state.hitstop, isPlayer ? 0.085 : 0.045);
      bumpFlash(0.32, color);
      bumpZoom(1.04);
      state.chroma = Math.max(state.chroma, 0.46);
      state.speedLines = Math.max(state.speedLines, 0.56);
    } else {
      addTrauma(0.28, Math.cos(angle), Math.sin(angle), 2.5);
      state.hitstop = Math.max(state.hitstop, isPlayer ? 0.036 : 0.02);
      bumpFlash(0.14, color);
    }

    if (!quietCallouts && (isPlayer || perfect)) {
      const label = reflect ? 'RENVOI!' : (perfect ? 'PARADE PARFAITE!' : 'PARADE');
      spawnCallout(x, y - 42, label, '', color, perfect ? 1.24 : 0.98, 1.0, -40);
    }

    if (isPlayer) {
      addComboAndStyle(
        1,
        reflect ? 115 : (perfect ? 95 : 42),
        reflect ? 0.22 : (perfect ? 0.18 : 0.08),
        x,
        y,
        quietCallouts
      );
    }
  }

  function onRiposte({
    x = 384,
    y = 256,
    angle = 0,
    isPlayer = false,
    quietCallouts = false,
  } = {}) {
    const color = '#ffd97a';
    const core = '#fffef0';
    spawnSparkBurst(x, y, 24, angle, 1.7, 190, 440, color, core, 3.4, 16);
    spawnEmberBurst(x, y, 10, '#ff8f52', core, 12, 160);
    spawnShockwave(x, y, 92, 0.4, color, 4.0, 1);
    spawnShockwave(x, y, 60, 0.28, '#ff7340', 2.4, 2);
    spawnRingParticle(x, y, color, core, 30, 0.24);
    spawnDecal(x, y, 30, 5.2, '#1e130d', '#ff8f52', 'scorch');

    addTrauma(0.68, Math.cos(angle), Math.sin(angle), 6.5);
    state.hitstop = Math.max(state.hitstop, isPlayer ? 0.095 : 0.05);
    bumpFlash(0.38, '#ffe9a8');
    bumpZoom(1.048);
    state.chroma = Math.max(state.chroma, 0.52);
    state.speedLines = Math.max(state.speedLines, 0.68);

    if (!quietCallouts) {
      spawnCallout(x, y - 48, 'RIPOSTE!', 'COUP FATAL', '#ffd97a', 1.28, 1.15, -42);
    }

    if (isPlayer) {
      addComboAndStyle(2, 130, 0.24, x, y, quietCallouts);
    }
  }

  function onDash({
    x = 384,
    y = 256,
    angle = 0,
    facing = 1,
    weapon = 'sword',
    team = 0,
    color = '#7ce8db',
  } = {}) {
    spawnAfterimage(x, y, angle, facing, weapon, color, team, 0.24);
    spawnSmokeBurst(x, y, 3, '#45484f', 8, 52);
    spawnSparkBurst(x, y, 4, angle + Math.PI, 0.75, 45, 130, color, '#f5ffff', 2.0, 6);
    spawnShockwave(x, y, 26, 0.22, color, 1.6, 1);
  }

  function onCast({
    x = 384,
    y = 256,
    angle = 0,
    spell = 'arcane',
  } = {}) {
    const pal = getSpellPalette(spell);
    spawnDecal(x, y, 28, 2.8, pal.decal, pal.main, 'rune');
    spawnShockwave(x, y, 42, 0.34, pal.main, 2.2, 1);
    spawnEmberBurst(x, y, 8, pal.main, pal.core, 10, 110);
    spawnSparkBurst(x, y, 5, angle, 0.65, 80, 175, pal.main, pal.core, 2.2, 18);
    bumpFlash(0.08, pal.main);
  }

  function onSpellBlast({
    x = 384,
    y = 256,
    spell = 'ember',
    radius = 59,
  } = {}) {
    const pal = getSpellPalette(spell);
    const r = clamp(radius, 24, 180);
    spawnDecal(x, y, r * 0.68, 6.5, pal.decal, pal.hot, 'scorch');
    spawnShockwave(x, y, r * 1.15, 0.42, pal.main, 3.6, 1);
    spawnShockwave(x, y, r * 0.76, 0.28, pal.core, 2.0, 2);
    spawnSmokeBurst(x, y, 9, pal.smoke, r * 0.25, 85);
    spawnEmberBurst(x, y, 14, pal.main, pal.core, 10, 185);
    spawnSparkBurst(x, y, 12, 0, Math.PI * 2, 110, 290, pal.hot, pal.core, 2.7, 14);
    spawnRingParticle(x, y, pal.main, pal.core, r * 0.45, 0.26);

    addTrauma(0.38);
    bumpFlash(0.18, pal.main);
    bumpZoom(1.02);
    state.chroma = Math.max(state.chroma, 0.22);
  }

  function onKill({
    x = 384,
    y = 256,
    killerX = 384,
    killerY = 256,
    label = '',
    isPlayerKill = false,
    isFinal = false,
    online = false,
    quietCallouts = false,
  } = {}) {
    const orbColor = isPlayerKill ? '#a8f0e4' : '#ff9a7a';
    const blastColor = isFinal ? '#ffd97a' : (isPlayerKill ? '#ff9f5a' : '#ff6b5e');

    spawnDecal(x, y, isFinal ? 52 : 38, 8.5, '#120d0c', blastColor, 'crater');
    spawnShockwave(x, y, isFinal ? 148 : 96, 0.52, blastColor, 4.4, 1);
    spawnShockwave(x, y, isFinal ? 102 : 64, 0.36, '#fff6dc', 2.4, 2);
    spawnSparkBurst(x, y, isFinal ? 28 : 20, 0, Math.PI * 2, 140, 380, blastColor, '#fffdf2', 3.4, 16);
    spawnEmberBurst(x, y, isFinal ? 18 : 12, '#ff8f52', '#fff1c1', 12, 200);
    spawnSmokeBurst(x, y, 10, '#2a2220', 18, 92);

    const orbCount = isFinal ? 10 : 7;
    for (let i = 0; i < orbCount; i += 1) {
      spawnSoulOrb(x + range(-10, 10), y + range(-10, 10), killerX, killerY, orbColor);
    }

    addTrauma(isFinal ? 0.92 : 0.65);
    bumpFlash(isFinal ? 0.52 : 0.34, blastColor);
    bumpZoom(isFinal ? 1.06 : 1.042);
    state.chroma = Math.max(state.chroma, isFinal ? 0.78 : 0.48);
    state.speedLines = Math.max(state.speedLines, isFinal ? 0.92 : 0.62);

    if (isFinal) {
      state.letterbox = Math.max(state.letterbox, 0.95);
    }

    // NEVER trigger slowmo or hitstop during online matches
    if (!online) {
      state.hitstop = Math.max(state.hitstop, isFinal ? 0.11 : 0.075);
      slowmoFactor = isFinal ? 0.34 : 0.48;
      state.slowmo = Math.max(state.slowmo, isFinal ? 0.95 : 0.42);
    }

    let streakText = '';
    if (isPlayerKill) {
      state.streak = state.streakTimer > 0 ? state.streak + 1 : 1;
      state.streakTimer = STREAK_WINDOW;
      if (state.streak === 2) streakText = 'DOUBLE KO!';
      else if (state.streak === 3) streakText = 'TRIPLE KO!';
      else if (state.streak >= 4) streakText = 'RAMPAGE!';
      else streakText = 'EXÉCUTION!';

      addComboAndStyle(1, isFinal ? 220 : 140, isFinal ? 0.36 : 0.26, x, y, quietCallouts);
    }

    if (!quietCallouts) {
      const mainText = label || streakText || (isFinal ? 'VICTOIRE!' : 'ÉLIMINÉ');
      const subText = label && streakText ? streakText : (isFinal ? 'EXÉCUTION FINALE' : '');
      spawnCallout(x, y - 54, mainText, subText, blastColor, isFinal ? 1.42 : 1.24, 1.35, -36);
    }
  }

  function onHurt({
    x = 384,
    y = 256,
    value = 10,
    hpRatio = 1,
  } = {}) {
    const sev = clamp(value / 28, 0.25, 1.0);
    const kickDir = x < 384 ? 1 : -1;
    addTrauma(0.32 + sev * 0.42, kickDir, -0.35, 5.5 + sev * 4.5);
    bumpFlash(0.24 + sev * 0.24, '#e03535');
    state.chroma = Math.max(state.chroma, 0.34 + sev * 0.36);
    state.hitstop = Math.max(state.hitstop, 0.032 + sev * 0.025);

    spawnSparkBurst(x, y, 9, kickDir > 0 ? 0 : Math.PI, 1.3, 90, 240, '#ff4d4d', '#ffd6d6', 2.6, 14);
    spawnShockwave(x, y, 40, 0.26, '#e03535', 2.6, 1);

    // Partial style point loss on taking damage
    if (state.stylePoints > 0) {
      const drop = Math.min(state.stylePoints, 45 + state.styleRank.index * 22 + value * 1.4);
      state.stylePoints = Math.max(0, state.stylePoints - drop);
      const nextIdx = getRankIndexForPoints(state.stylePoints);
      state.styleRank = STYLE_RANK_STATES[nextIdx];
      state.styleNextProgress = computeNextProgress(state.stylePoints, nextIdx);
    }

    if (hpRatio > 0 && hpRatio <= 0.25) {
      lowHpStrength = clamp(0.45 + ((0.25 - hpRatio) / 0.25) * 0.55, 0.45, 1.0);
      state.lowHpPulse = Math.max(state.lowHpPulse, lowHpStrength);
    } else {
      lowHpStrength = 0;
    }
  }

  function onSlash({
    x = 384,
    y = 256,
    angle = 0,
    weapon = 'sword',
    color = '#ffbe6b',
    isPlayer = false,
  } = {}) {
    const profile = getWeaponSlashProfile(weapon);
    slashDir = -slashDir;
    const core = isPlayer ? '#fffdf0' : '#f2ece1';
    spawnSlash(x, y, angle, profile.radius, profile.arc, slashDir, color, core, weapon, weapon === 'greatsword' ? 0.22 : 0.17);
    if (isPlayer) {
      spawnSparkBurst(
        x + Math.cos(angle) * (profile.radius * 0.72),
        y + Math.sin(angle) * (profile.radius * 0.72),
        3,
        angle,
        0.9,
        55,
        135,
        color,
        core,
        1.8,
        14
      );
    }
  }

  function getState() {
    return state;
  }

  function getSummary() {
    return {
      combo: state.combo,
      peakCombo: state.peakCombo,
      stylePoints: Math.round(state.stylePoints),
      peakRankId: state.peakRank.id,
      peakRankLabel: state.peakRank.label,
      streak: state.streak,
      overdriveActive: state.overdriveActive,
    };
  }

  return {
    reset,
    step,
    onHit,
    onParry,
    onRiposte,
    onDash,
    onCast,
    onSpellBlast,
    onKill,
    onHurt,
    onSlash,
    getState,
    getSummary,
  };
}
