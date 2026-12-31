// VÆKTOR CHRONICLES — THE HOUSE ALWAYS WINS (Interactive Duel Engine)
// Pure-JS isomorphic real-time combat simulation reusing choreography prop physics.
// Zero DOM / WebGL / Node imports (directly unit-testable in Node and browser).

import {
  BEATS,
  LAYOUT,
  evalBottles,
  evalTumblers,
  evalCards,
  evalScorches,
} from './choreography.mjs';

export const ARENA_BOUNDS = Object.freeze({
  minX: -2.35, // strictly avoids bar counter (x < -2.35) while inside [-2.4, 3.6]
  maxX: 3.6,
  minZ: -4.2,
  maxZ: 2.2,
  throneZ: -3.45,
  throneHalfW: 1.6,
});

export const STYLE_RANKS = Object.freeze(['D', 'C', 'B', 'A', 'S', 'SS', 'SSS']);

const PROP_BLAST_ORIGIN_T = 45.70;
const PROP_REST_T = 40.0;

const VO_CUES = Object.freeze({
  entry: '02-vexis-entry.mp3',
  firstClash: '03-kaelen-core.mp3',
  parry: '04-vexis-lock.mp3',
  push: '05-kaelen-enough.mp3',
  victory: '07-kaelen-epilogue.mp3',
  phase2: '08-vexis-taunt.mp3',
  highRank: '09-kaelen-retort.mp3',
  phase3: '10-gorrak-seal.mp3',
  defeat: '11-vexis-retreat.mp3',
});

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / Math.max(1e-6, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function clampArenaPos(x, z) {
  let nx = clamp(Number.isFinite(x) ? x : 0, ARENA_BOUNDS.minX, ARENA_BOUNDS.maxX);
  let nz = clamp(Number.isFinite(z) ? z : 0, ARENA_BOUNDS.minZ, ARENA_BOUNDS.maxZ);
  if (nz < ARENA_BOUNDS.throneZ && Math.abs(nx) < ARENA_BOUNDS.throneHalfW) {
    const pushZ = ARENA_BOUNDS.throneZ - nz;
    const pushX = ARENA_BOUNDS.throneHalfW - Math.abs(nx);
    if (pushZ <= pushX) {
      nz = ARENA_BOUNDS.throneZ;
    } else {
      nx = nx < 0 ? -ARENA_BOUNDS.throneHalfW : ARENA_BOUNDS.throneHalfW;
    }
  }
  return [nx, nz];
}

function styleRankFromScore(score) {
  if (score >= 950) return 'SSS';
  if (score >= 700) return 'SS';
  if (score >= 500) return 'S';
  if (score >= 340) return 'A';
  if (score >= 210) return 'B';
  if (score >= 100) return 'C';
  return 'D';
}

function setCallout(session, text, dur = 1.25) {
  session.callout = text;
  session.calloutTimer = dur;
}

function setVoiceCue(session, cue) {
  if (!cue) return;
  session.voiceCue = cue;
  session.voiceSeq++;
}

function addScorch(session, posX, posZ, yaw, len, col) {
  const [sx, sz] = clampArenaPos(posX, posZ);
  session.scorches.unshift({
    start: session.time,
    pos: [sx, 0.0, sz],
    yaw,
    len,
    col,
  });
  if (session.scorches.length > 6) {
    session.scorches.length = 6;
  }
}

export function createDuelSession() {
  const session = {
    time: 0,
    elapsed: 0,
    status: 'fighting',
    hitstop: 0,
    pushTriggerTime: null,
    scorches: [],
    strobe: 0,
    barStoolFire: 0,
    shockwave: 0,
    shockwaveOrigin: null,
    clashTimer: 0,
    clashPos: [0.0, 1.26, 0.15],
    clashIntensity: 0,
    lightning: 0,
    anamorphic: 0,
    traumaShake: 0,
    motionBlurAmt: 0,
    caBoost: 0,
    callout: 'DUEL START',
    calloutTimer: 1.4,
    voiceCue: VO_CUES.entry,
    voiceSeq: 1,
    combo: 0,
    maxCombo: 0,
    comboTimer: 0,
    styleScore: 0,
    styleRank: 'D',
    parries: 0,
    prevInput: { light: false, heavy: false, parry: false, dash: false, push: false },
    kaelen: null,
    vexis: null,
    gorrak: null,
    camSmooth: null,
  };
  return resetDuelSession(session);
}

export function resetDuelSession(session) {
  session.time = 0;
  session.elapsed = 0;
  session.status = 'fighting';
  session.hitstop = 0;
  session.pushTriggerTime = null;
  session.scorches = [];
  session.strobe = 0;
  session.barStoolFire = 0;
  session.shockwave = 0;
  session.shockwaveOrigin = null;
  session.clashTimer = 0;
  session.clashPos = [0.0, 1.26, 0.15];
  session.clashIntensity = 0;
  session.lightning = 0;
  session.anamorphic = 0;
  session.traumaShake = 0;
  session.motionBlurAmt = 0;
  session.caBoost = 0;
  session.callout = 'DUEL START';
  session.calloutTimer = 1.4;
  session.voiceCue = VO_CUES.entry;
  session.voiceSeq = (session.voiceSeq || 0) + 1;
  session.combo = 0;
  session.maxCombo = 0;
  session.comboTimer = 0;
  session.styleScore = 0;
  session.styleRank = 'D';
  session.parries = 0;
  session.prevInput = { light: false, heavy: false, parry: false, dash: false, push: false };

  session.kaelen = {
    x: -0.95,
    z: 0.42,
    vx: 0,
    vz: 0,
    yaw: 0.48,
    hp: 100,
    maxHp: 100,
    stamina: 100,
    maxStamina: 100,
    force: 60,
    maxForce: 100,
    action: 'idle', // idle | light | heavy | parry | dash | push | stagger
    actionTimer: 0,
    actionDur: 0,
    actionHitDone: false,
    comboStep: 0,
    comboWindow: 0,
    parryWindow: 0,
    guarding: false,
    iframeTimer: 0,
    hurtTimer: 0,
    bladeIgnited: 1.0,
    clipTime: 0,
  };

  session.vexis = {
    x: 1.15,
    z: -0.22,
    vx: 0,
    vz: 0,
    yaw: -0.52,
    hp: 260,
    maxHp: 260,
    posture: 0,
    maxPosture: 100,
    phase: 1,
    bladeBIgnited: 0.0,
    staffSpin: 0.0,
    action: 'strafe', // strafe | approach | telegraph | strike | flurry | stun | recoil
    actionTimer: 0,
    actionDur: 0,
    attackCooldown: 0.9,
    attackHitDone: false,
    attackType: 'slash', // slash | flurry | lunge
    strafeDir: 1,
    strafeTimer: 1.8,
    hurtTimer: 0,
    stunTimer: 0,
    clipTime: 0.4,
    phase2Triggered: false,
    phase3Triggered: false,
  };

  session.gorrak = {
    x: LAYOUT.throneX,
    y: LAYOUT.throneY - 0.19,
    z: LAYOUT.throneZ + 0.06,
    yaw: -0.20,
    clipTime: 0,
  };

  session.camSmooth = null;
  return session;
}

function triggerClash(session, midX, midZ, duration = 0.72, intensity = 1.0) {
  session.clashPos = [midX, 1.28, midZ];
  session.clashTimer = Math.max(session.clashTimer, duration);
  session.clashIntensity = Math.max(session.clashIntensity, intensity);
  session.lightning = Math.max(session.lightning, Math.min(1.0, intensity));
  session.anamorphic = Math.max(session.anamorphic, 0.72);
  session.traumaShake = Math.max(session.traumaShake, 0.48);
}

function applyDamageToVexis(session, hpDmg, postureDmg, knockback = 0.5, isHeavy = false) {
  const k = session.kaelen;
  const v = session.vexis;
  v.hp = Math.max(0, v.hp - hpDmg);
  v.posture = Math.min(v.maxPosture, v.posture + postureDmg);
  v.hurtTimer = Math.max(v.hurtTimer, isHeavy ? 0.30 : 0.18);

  const dx = v.x - k.x;
  const dz = v.z - k.z;
  const d = Math.hypot(dx, dz) || 1;
  v.vx += (dx / d) * knockback * 3.8;
  v.vz += (dz / d) * knockback * 3.8;

  session.combo += 1;
  session.comboTimer = 3.2;
  if (session.combo > session.maxCombo) session.maxCombo = session.combo;
  const prevRank = session.styleRank;
  session.styleScore = Math.min(1200, session.styleScore + (isHeavy ? 68 : 42) + session.combo * 8);
  session.styleRank = styleRankFromScore(session.styleScore);
  k.force = Math.min(k.maxForce, k.force + (isHeavy ? 14 : 9));

  if (session.combo === 3 && prevRank === 'D') {
    setVoiceCue(session, VO_CUES.firstClash);
  } else if ((session.styleRank === 'S' || session.styleRank === 'SS') && prevRank !== session.styleRank) {
    setVoiceCue(session, VO_CUES.highRank);
  }

  triggerClash(session, (k.x + v.x) * 0.5, (k.z + v.z) * 0.5, isHeavy ? 0.42 : 0.24, isHeavy ? 0.96 : 0.78);
  session.hitstop = Math.max(session.hitstop, isHeavy ? 0.075 : 0.042);

  if (v.posture >= v.maxPosture && v.stunTimer <= 0 && v.hp > 0) {
    v.posture = 0;
    v.action = 'stun';
    v.stunTimer = 1.65;
    v.actionTimer = 0;
    v.attackCooldown = 1.8;
    setCallout(session, 'POSTURE BROKEN!', 1.35);
    session.styleScore = Math.min(1200, session.styleScore + 120);
    session.styleRank = styleRankFromScore(session.styleScore);
  }

  // 3-Phase transitions
  const ratio = v.hp / v.maxHp;
  if (ratio < 0.65 && !v.phase2Triggered && v.hp > 0) {
    v.phase2Triggered = true;
    v.phase = 2;
    setCallout(session, 'PHASE II · DUAL STAFF', 1.65);
    setVoiceCue(session, VO_CUES.phase2);
    session.traumaShake = Math.max(session.traumaShake, 0.55);
  }
  if (ratio < 0.30 && !v.phase3Triggered && v.hp > 0) {
    v.phase3Triggered = true;
    v.phase = 3;
    setCallout(session, 'PHASE III · OVERDRIVE', 1.75);
    setVoiceCue(session, VO_CUES.phase3);
    session.traumaShake = Math.max(session.traumaShake, 0.68);
  }

  if (v.hp <= 0) {
    session.status = 'victory';
    v.action = 'stun';
    v.stunTimer = 99;
    session.clashTimer = 0.6;
    setCallout(session, 'VICTORY', 3.5);
    setVoiceCue(session, VO_CUES.victory);
  }
}

function applyDamageToKaelen(session, hpDmg) {
  const k = session.kaelen;
  const v = session.vexis;
  if (session.status !== 'fighting') return;
  if (k.iframeTimer > 0) return;

  // Perfect parry window -> Saber Lock clash!
  if (k.parryWindow > 0) {
    session.parries += 1;
    session.combo += 2;
    session.comboTimer = 3.8;
    if (session.combo > session.maxCombo) session.maxCombo = session.combo;
    session.styleScore = Math.min(1200, session.styleScore + 150);
    session.styleRank = styleRankFromScore(session.styleScore);
    k.stamina = Math.min(k.maxStamina, k.stamina + 28);
    k.force = Math.min(k.maxForce, k.force + 24);
    k.action = 'idle';
    k.actionTimer = 0;
    k.parryWindow = 0;

    v.posture = Math.min(v.maxPosture, v.posture + 40);
    v.action = 'recoil';
    v.actionTimer = 0;
    v.actionDur = 0.58;
    v.attackHitDone = true;
    v.attackCooldown = 1.05;
    const dx = v.x - k.x;
    const dz = v.z - k.z;
    const d = Math.hypot(dx, dz) || 1;
    v.vx += (dx / d) * 3.4;
    v.vz += (dz / d) * 3.4;

    triggerClash(session, (k.x + v.x) * 0.5, (k.z + v.z) * 0.5, 0.85, 1.0);
    session.hitstop = 0.11;
    session.caBoost = 0.0055;
    setCallout(session, 'PERFECT PARRY!', 1.3);
    setVoiceCue(session, session.parries % 2 === 1 ? VO_CUES.parry : VO_CUES.highRank);

    if (v.posture >= v.maxPosture) {
      v.posture = 0;
      v.action = 'stun';
      v.stunTimer = 1.85;
      setCallout(session, 'SABER LOCK · POSTURE BREAK!', 1.6);
    }
    return;
  }

  // Standard block reduces damage by 70%
  let finalDmg = hpDmg;
  if (k.guarding && k.stamina >= 10) {
    finalDmg = hpDmg * 0.30;
    k.stamina = Math.max(0, k.stamina - 16);
    triggerClash(session, (k.x + v.x) * 0.5, (k.z + v.z) * 0.5, 0.25, 0.65);
    setCallout(session, 'BLOCK', 0.6);
  } else {
    k.hurtTimer = 0.26;
    session.combo = 0;
    session.styleScore = Math.max(0, session.styleScore - 110);
    session.styleRank = styleRankFromScore(session.styleScore);
    session.traumaShake = Math.max(session.traumaShake, 0.52);
    session.caBoost = Math.max(session.caBoost, 0.006);
  }

  k.hp = Math.max(0, k.hp - finalDmg);
  if (k.hp <= 0) {
    session.status = 'defeat';
    setCallout(session, 'DEFEATED', 3.5);
    setVoiceCue(session, VO_CUES.defeat);
  }
}

function fireKineticPush(session) {
  const k = session.kaelen;
  const v = session.vexis;
  k.force = Math.max(0, k.force - 35);
  k.action = 'push';
  k.actionTimer = 0;
  k.actionDur = 0.48;
  k.actionHitDone = true;

  // Trigger authentic 6-DOF blast of the 36 bottles / 6 tumblers / 32 vault cards
  if (session.pushTriggerTime === null) {
    session.pushTriggerTime = session.time;
  }
  session.shockwave = 0.02;
  session.shockwaveOrigin = [k.x, 1.24, k.z];
  session.traumaShake = 0.68;
  session.caBoost = 0.008;
  session.anamorphic = 0.78;
  session.lightning = 0.65;
  session.motionBlurAmt = 0.62;

  const dx = v.x - k.x;
  const dz = v.z - k.z;
  const d = Math.hypot(dx, dz) || 1;
  const nx = dx / d;
  const nz = dz / d;
  const knockDist = d < 4.6 ? 2.15 : 0.85;
  const [tx, tz] = clampArenaPos(v.x + nx * knockDist, v.z + nz * knockDist);
  v.x = tx;
  v.z = tz;
  v.vx = nx * 4.5;
  v.vz = nz * 4.5;
  v.stunTimer = Math.max(v.stunTimer, 0.55);
  v.action = 'recoil';
  v.actionTimer = 0;
  v.actionDur = 0.55;
  addScorch(session, (k.x + v.x) * 0.5, (k.z + v.z) * 0.5, Math.atan2(nx, nz), 1.05, [0.36, 0.82, 1.0]);
  setCallout(session, 'KINETIC PUSH!', 1.35);
  setVoiceCue(session, VO_CUES.push);

  if (d < 5.2 && session.status === 'fighting') {
    applyDamageToVexis(session, 14, 28, 1.2, true);
  }
}

export function stepDuel(session, input = {}, rawDt = 0.016) {
  const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0.016, 0, 0.05);
  session.time += dt;

  // Decay visual feedback & callouts even during hitstop/end screens
  session.calloutTimer = Math.max(0, session.calloutTimer - dt);
  session.traumaShake = Math.max(0, session.traumaShake - dt * 1.45);
  session.clashTimer = Math.max(0, session.clashTimer - dt);
  session.clashIntensity = Math.max(0, session.clashIntensity - dt * 1.35);
  session.lightning = Math.max(0, session.lightning - dt * 1.65);
  session.anamorphic = Math.max(0, session.anamorphic - dt * 1.35);
  session.motionBlurAmt = Math.max(0, session.motionBlurAmt - dt * 2.2);
  session.caBoost = Math.max(0, session.caBoost - dt * 0.02);

  if (session.shockwave > 0) {
    session.shockwave += dt * 0.92;
    if (session.shockwave >= 1.0) session.shockwave = 0;
  }

  if (session.status !== 'fighting') {
    session.kaelen.clipTime += dt;
    session.vexis.clipTime += dt * 0.6;
    session.gorrak.clipTime += dt * 0.6;
    if (session.vexis.phase >= 3) {
      session.barStoolFire = Math.min(1.0, session.barStoolFire + dt * 0.6);
      session.strobe = 0.5 + 0.5 * Math.sin(session.time * Math.PI * 2.6);
    }
    return session;
  }

  session.elapsed += dt;
  if (session.hitstop > 0) {
    session.hitstop = Math.max(0, session.hitstop - dt);
    return session;
  }

  const k = session.kaelen;
  const v = session.vexis;
  const inLight = Boolean(input.light);
  const inHeavy = Boolean(input.heavy);
  const inParry = Boolean(input.parry);
  const inDash = Boolean(input.dash);
  const inPush = Boolean(input.push);

  const edgeLight = inLight && !session.prevInput.light;
  const edgeHeavy = inHeavy && !session.prevInput.heavy;
  const edgeParry = inParry && !session.prevInput.parry;
  const edgeDash = inDash && !session.prevInput.dash;
  const edgePush = inPush && !session.prevInput.push;

  session.prevInput.light = inLight;
  session.prevInput.heavy = inHeavy;
  session.prevInput.parry = inParry;
  session.prevInput.dash = inDash;
  session.prevInput.push = inPush;

  const moveX = clamp(Number(input.moveX) || 0, -1, 1);
  const moveZ = clamp(Number(input.moveZ) || 0, -1, 1);
  const moveLen = Math.hypot(moveX, moveZ);
  const mx = moveLen > 1 ? moveX / moveLen : moveX;
  const mz = moveLen > 1 ? moveZ / moveLen : moveZ;

  // Timers & regen
  k.iframeTimer = Math.max(0, k.iframeTimer - dt);
  k.parryWindow = Math.max(0, k.parryWindow - dt);
  k.hurtTimer = Math.max(0, k.hurtTimer - dt);
  k.comboWindow = Math.max(0, k.comboWindow - dt);
  v.hurtTimer = Math.max(0, v.hurtTimer - dt);
  v.stunTimer = Math.max(0, v.stunTimer - dt);

  if (session.comboTimer > 0) {
    session.comboTimer -= dt;
    if (session.comboTimer <= 0) session.combo = 0;
  }
  if (session.combo === 0 && session.styleScore > 0) {
    session.styleScore = Math.max(0, session.styleScore - dt * 18);
    session.styleRank = styleRankFromScore(session.styleScore);
  }

  k.stamina = Math.min(k.maxStamina, k.stamina + (k.guarding ? 8 : 26) * dt);
  k.force = Math.min(k.maxForce, k.force + 11 * dt);
  k.guarding = inParry && (k.action === 'idle' || k.action === 'parry');

  // Phase 2 dual-blade ignition ramp & Phase 3 strobe/fire
  const targetBladeB = v.phase >= 2 ? 1.0 : 0.0;
  v.bladeBIgnited = lerp(v.bladeBIgnited, targetBladeB, clamp(dt * 4.5, 0, 1));
  if (v.phase >= 3) {
    session.strobe = 0.5 + 0.5 * Math.sin(session.time * Math.PI * 2.6);
    session.barStoolFire = Math.min(1.0, session.barStoolFire + dt * 0.85);
  } else {
    session.strobe = 0.0;
  }

  // Trigger player actions (with generous cancel window out of idle / parry)
  const canAct = k.action === 'idle' || k.action === 'parry' || (k.action === 'light' && k.actionTimer > k.actionDur * 0.65);

  if (edgePush && k.force >= 35 && k.action !== 'dash') {
    fireKineticPush(session);
  } else if (edgeDash && k.stamina >= 18) {
    k.stamina -= 18;
    k.action = 'dash';
    k.actionTimer = 0;
    k.actionDur = 0.28;
    k.iframeTimer = 0.30;
    let dx = mx, dz = mz;
    if (Math.hypot(dx, dz) < 0.1) {
      const rx = k.x - v.x;
      const rz = k.z - v.z;
      const rd = Math.hypot(rx, rz) || 1;
      dx = rx / rd;
      dz = rz / rd;
    }
    k.vx = dx * 8.2;
    k.vz = dz * 8.2;
    session.motionBlurAmt = 0.92;
  } else if (edgeParry && canAct) {
    k.action = 'parry';
    k.actionTimer = 0;
    k.actionDur = 0.30;
    k.parryWindow = 0.22; // 220ms Perfect Parry window
    k.guarding = true;
  } else if (edgeHeavy && canAct && k.stamina >= 20) {
    k.stamina -= 20;
    k.action = 'heavy';
    k.actionTimer = 0;
    k.actionDur = 0.56;
    k.actionHitDone = false;
    k.comboStep = 0;
    session.motionBlurAmt = 0.85;
  } else if (edgeLight && canAct && k.stamina >= 8) {
    k.stamina -= 8;
    k.comboStep = (k.comboWindow > 0 && k.comboStep < 3) ? (k.comboStep + 1) : 1;
    k.comboWindow = 0.90;
    k.action = 'light';
    k.actionTimer = 0;
    k.actionDur = k.comboStep === 3 ? 0.42 : 0.32;
    k.actionHitDone = false;
    session.motionBlurAmt = 0.78;
  }

  // Advance Kaelen action & movement
  const distKV = Math.hypot(v.x - k.x, v.z - k.z) || 0.001;
  if (k.action === 'idle' || k.action === 'parry') {
    const moveSpeed = k.guarding ? 1.8 : 3.65;
    k.vx = lerp(k.vx, mx * moveSpeed, clamp(dt * 12, 0, 1));
    k.vz = lerp(k.vz, mz * moveSpeed, clamp(dt * 12, 0, 1));
  } else if (k.action === 'light' || k.action === 'heavy') {
    k.actionTimer += dt;
    const hitTime = k.action === 'heavy' ? 0.24 : 0.12;
    if (!k.actionHitDone && k.actionTimer >= hitTime) {
      k.actionHitDone = true;
      const reach = k.action === 'heavy' ? 2.55 : 2.30;
      const hitX = k.x + ((v.x - k.x) / distKV) * Math.min(distKV, 1.35);
      const hitZ = k.z + ((v.z - k.z) / distKV) * Math.min(distKV, 1.35);
      if (k.action === 'heavy') {
        addScorch(session, hitX, hitZ, Math.atan2(v.x - k.x, v.z - k.z), 1.18, [1.0, 0.40, 0.10]);
      }
      if (distKV <= reach) {
        if (k.action === 'heavy') {
          applyDamageToVexis(session, 26, 34, 0.85, true);
          setCallout(session, 'HEAVY CLEAVE', 0.85);
        } else {
          const stepDmg = k.comboStep === 3 ? 19 : (k.comboStep === 2 ? 14 : 11);
          const stepPos = k.comboStep === 3 ? 20 : 12;
          applyDamageToVexis(session, stepDmg, stepPos, k.comboStep === 3 ? 0.72 : 0.35, k.comboStep === 3);
        }
      } else {
        // Whiff slight forward lunge
        k.vx += ((v.x - k.x) / distKV) * 1.4;
        k.vz += ((v.z - k.z) / distKV) * 1.4;
      }
    }
    k.vx *= Math.exp(-dt * 8.5);
    k.vz *= Math.exp(-dt * 8.5);
    if (k.actionTimer >= k.actionDur) {
      k.action = 'idle';
      k.actionTimer = 0;
    }
  } else if (k.action === 'dash' || k.action === 'push') {
    k.actionTimer += dt;
    k.vx *= Math.exp(-dt * (k.action === 'dash' ? 5.5 : 8.5));
    k.vz *= Math.exp(-dt * (k.action === 'dash' ? 5.5 : 8.5));
    if (k.actionTimer >= k.actionDur) {
      k.action = 'idle';
      k.actionTimer = 0;
    }
  }
  if (k.action === 'parry') {
    k.actionTimer += dt;
    if (k.actionTimer >= k.actionDur && !k.guarding) {
      k.action = 'idle';
      k.actionTimer = 0;
    }
  }

  // Advance Vexis 3-Phase AI
  const dxVK = k.x - v.x;
  const dzVK = k.z - v.z;
  const dVK = Math.hypot(dxVK, dzVK) || 0.001;
  const dirX = dxVK / dVK;
  const dirZ = dzVK / dVK;

  if (v.stunTimer > 0) {
    v.action = 'stun';
    v.vx *= Math.exp(-dt * 7.5);
    v.vz *= Math.exp(-dt * 7.5);
    v.staffSpin += dt * 0.4;
  } else if (v.action === 'recoil') {
    v.actionTimer += dt;
    v.vx *= Math.exp(-dt * 6.5);
    v.vz *= Math.exp(-dt * 6.5);
    if (v.actionTimer >= v.actionDur) {
      v.action = 'strafe';
      v.actionTimer = 0;
    }
  } else if (v.action === 'telegraph') {
    v.actionTimer += dt;
    v.vx *= Math.exp(-dt * 9.0);
    v.vz *= Math.exp(-dt * 9.0);
    if (v.phase >= 2) v.staffSpin += dt * 7.0;
    if (v.actionTimer >= v.actionDur) {
      v.action = 'strike';
      v.actionTimer = 0;
      v.actionDur = v.attackType === 'flurry' ? 0.62 : 0.36;
      v.attackHitDone = false;
      v.vx = dirX * (v.attackType === 'lunge' ? 6.2 : 3.2);
      v.vz = dirZ * (v.attackType === 'lunge' ? 6.2 : 3.2);
      session.motionBlurAmt = Math.max(session.motionBlurAmt, 0.72);
    }
  } else if (v.action === 'strike') {
    v.actionTimer += dt;
    v.vx *= Math.exp(-dt * 5.8);
    v.vz *= Math.exp(-dt * 5.8);
    if (v.phase >= 2) v.staffSpin += dt * 10.5;
    const hitT = v.attackType === 'flurry' ? 0.16 : 0.10;
    if (!v.attackHitDone && v.actionTimer >= hitT) {
      v.attackHitDone = true;
      const reach = v.phase >= 2 ? 2.45 : 2.15;
      if (dVK <= reach) {
        const dmg = v.phase === 3 ? 19 : (v.phase === 2 ? 15 : 12);
        applyDamageToKaelen(session, dmg);
      }
    }
    if (v.actionTimer >= v.actionDur) {
      v.action = 'strafe';
      v.actionTimer = 0;
      v.attackCooldown = v.phase === 3 ? 0.85 : (v.phase === 2 ? 1.15 : 1.55);
    }
  } else {
    // Strafe / approach
    v.attackCooldown -= dt;
    v.strafeTimer -= dt;
    if (v.strafeTimer <= 0) {
      v.strafeDir = -v.strafeDir;
      v.strafeTimer = 1.4 + (Math.sin(session.time * 3.1) * 0.5 + 0.5) * 1.1;
    }
    const desiredDist = v.phase === 3 ? 1.65 : 1.95;
    const approach = dVK > desiredDist + 0.35 ? 1.0 : (dVK < desiredDist - 0.35 ? -0.5 : 0.0);
    const moveSpd = v.phase === 3 ? 2.9 : (v.phase === 2 ? 2.4 : 1.95);
    const sx = -dirZ * v.strafeDir * 0.78;
    const sz = dirX * v.strafeDir * 0.78;
    v.vx = lerp(v.vx, (dirX * approach + sx) * moveSpd, clamp(dt * 6.0, 0, 1));
    v.vz = lerp(v.vz, (dirZ * approach + sz) * moveSpd, clamp(dt * 6.0, 0, 1));
    if (v.phase >= 2) v.staffSpin += dt * (v.phase === 3 ? 5.6 : 3.8);

    if (v.attackCooldown <= 0 && dVK < 3.4) {
      v.action = 'telegraph';
      v.actionTimer = 0;
      if (v.phase === 1) {
        v.attackType = 'slash';
        v.actionDur = 0.56;
      } else if (v.phase === 2) {
        v.attackType = (Math.floor(session.time * 2) % 2 === 0) ? 'flurry' : 'slash';
        v.actionDur = 0.48;
      } else {
        v.attackType = (dVK > 2.2) ? 'lunge' : 'flurry';
        v.actionDur = 0.40;
      }
      setCallout(session, v.attackType === 'flurry' ? 'CRIMSON FLURRY!' : 'INCOMING STRIKE!', 0.55);
    }
  }

  // Integrate positions & clamp cleanly inside arena bounds
  [k.x, k.z] = clampArenaPos(k.x + k.vx * dt, k.z + k.vz * dt);
  [v.x, v.z] = clampArenaPos(v.x + v.vx * dt, v.z + v.vz * dt);

  // Soft fighter separation so they never occupy the exact same point
  const sepX = v.x - k.x;
  const sepZ = v.z - k.z;
  const sepD = Math.hypot(sepX, sepZ);
  if (sepD < 0.92) {
    const nx = sepD > 1e-4 ? sepX / sepD : 1;
    const nz = sepD > 1e-4 ? sepZ / sepD : 0;
    const push = (0.92 - sepD) * 0.5;
    [k.x, k.z] = clampArenaPos(k.x - nx * push, k.z - nz * push);
    [v.x, v.z] = clampArenaPos(v.x + nx * push, v.z + nz * push);
  }

  // Camera-readable 3/4 duel stance facing angles
  const kTargetYaw = clamp(Math.atan2(v.x - k.x, Math.max(0.75, (v.z - k.z) * 0.25 + 1.05)), -1.05, 1.05);
  const vTargetYaw = clamp(Math.atan2(k.x - v.x, Math.max(0.75, (k.z - v.z) * 0.25 + 1.05)), -1.05, 1.05);
  k.yaw = lerp(k.yaw, kTargetYaw, clamp(dt * 8.0, 0, 1));
  v.yaw = lerp(v.yaw, vTargetYaw, clamp(dt * 8.0, 0, 1));

  k.clipTime += dt * (k.action === 'light' || k.action === 'heavy' ? 1.75 : (moveLen > 0.15 ? 1.25 : 1.0));
  v.clipTime += dt * (v.action === 'strike' ? 1.70 : 1.15);
  session.gorrak.clipTime += dt * 0.65;

  return session;
}

function adaptDuelCamForPortrait(eye, target, fovRad, aspect) {
  if (aspect >= 1.05) return { eye, target, fovRad };
  const pf = clamp((1.05 - aspect) / 0.62, 0, 1);
  const dx = eye[0] - target[0];
  const dy = eye[1] - target[1];
  const dz = eye[2] - target[2];
  const pull = 1.0 + pf * 0.92;
  return {
    eye: [target[0] + dx * pull, target[1] + dy * (1.0 + pf * 0.22), target[2] + dz * pull],
    target: [target[0], target[1] - pf * 0.12, target[2]],
    fovRad: clamp(fovRad + pf * 0.38, 0.64, 1.24),
  };
}

export function evalDuelFrame(session, aspect = 16 / 9) {
  const k = session.kaelen;
  const v = session.vexis;
  const g = session.gorrak;
  const t = session.time;

  const midX = (k.x + v.x) * 0.5;
  const midZ = (k.z + v.z) * 0.5;
  const fighterSep = Math.hypot(v.x - k.x, v.z - k.z);

  // Dynamic over-the-shoulder / 3-quarter duel camera keeping both fighters framed
  const camDist = clamp(3.35 + fighterSep * 0.58, 3.65, 5.45);
  const desiredEye = [
    clamp(midX + (k.x - v.x) * 0.28, -2.15, 3.85),
    1.76 + fighterSep * 0.08,
    clamp(Math.max(k.z, v.z) + camDist, 2.35, 6.20),
  ];
  const desiredTarget = [midX, 1.26, midZ - 0.15];
  const fovBase = clamp(0.70 + fighterSep * 0.025, 0.70, 0.84);

  const adapted = adaptDuelCamForPortrait(desiredEye, desiredTarget, fovBase, aspect);

  // Pose synthesis
  let kClip = 'idle';
  let kOverrides = { headYaw: 0.0, torsoTwist: 0.08, rArmRaise: 0.10, lArmRaise: -0.18, legStride: 0.20 };
  let kAim = 0.28;
  if (k.action === 'light') {
    const sw = Math.sin(clamp(k.actionTimer / Math.max(0.01, k.actionDur), 0, 1) * Math.PI);
    kClip = 'combat';
    kOverrides = { headYaw: 0.0, torsoTwist: (k.comboStep % 2 === 0 ? -0.20 : 0.20) * sw, rArmRaise: 0.18 + sw * 0.22, lArmRaise: -0.16, legStride: 0.38 };
    kAim = 0.78 * sw;
  } else if (k.action === 'heavy') {
    const sw = Math.sin(clamp(k.actionTimer / Math.max(0.01, k.actionDur), 0, 1) * Math.PI);
    kClip = 'combat';
    kOverrides = { headYaw: 0.0, torsoTwist: 0.26 * sw, rArmRaise: 0.36 * sw, lArmRaise: -0.10, legStride: 0.44 };
    kAim = 0.90 * sw;
  } else if (k.action === 'parry' || k.guarding) {
    kClip = 'idle';
    kOverrides = { headYaw: 0.0, torsoTwist: 0.08, rArmRaise: 0.34, lArmRaise: -0.06, legStride: 0.24 };
    kAim = 0.95;
  } else if (k.action === 'push') {
    const sw = Math.sin(clamp(k.actionTimer / Math.max(0.01, k.actionDur), 0, 1) * Math.PI);
    kOverrides = { headYaw: 0.0, torsoTwist: 0.18, rArmRaise: 0.08, lArmRaise: 0.85 * sw, legStride: 0.34 };
  } else if (k.action === 'dash') {
    kClip = 'combat';
    kOverrides = { headYaw: 0.0, torsoTwist: 0.16, rArmRaise: -0.06, lArmRaise: -0.26, legStride: 0.50 };
  } else if (Math.hypot(k.vx, k.vz) > 0.45) {
    kClip = 'walk';
    kOverrides = { headYaw: 0.0, torsoTwist: 0.06, rArmRaise: 0.08, lArmRaise: -0.18, legStride: 0.28 };
  }

  let vClip = 'idle';
  let vOverrides = { headYaw: -0.06, torsoTwist: -0.10, rArmRaise: 0.16, lArmRaise: -0.18, legStride: 0.22 };
  let vAim = 0.25;
  if (v.action === 'telegraph') {
    vClip = 'combat';
    vOverrides = { headYaw: -0.08, torsoTwist: -0.22, rArmRaise: 0.42, lArmRaise: -0.10, legStride: 0.34 };
    vAim = 0.45;
  } else if (v.action === 'strike') {
    vClip = 'combat';
    const sw = Math.sin(clamp(v.actionTimer / Math.max(0.01, v.actionDur), 0, 1) * Math.PI);
    vOverrides = { headYaw: -0.06, torsoTwist: 0.20 * sw, rArmRaise: 0.18 - sw * 0.14, lArmRaise: -0.14, legStride: 0.42 };
    vAim = 0.88 * sw;
  } else if (v.action === 'stun') {
    vOverrides = { headYaw: -0.12, torsoTwist: -0.16, rArmRaise: -0.26, lArmRaise: -0.28, legStride: 0.12 };
  } else if (Math.hypot(v.vx, v.vz) > 0.45) {
    vClip = 'walk';
  }

  // Clamp clash height strictly <= 1.36 so faces remain unobstructed
  const clashY = clamp(session.clashPos[1], 1.10, 1.36);
  const clashPos = [
    session.clashTimer > 0 ? session.clashPos[0] : midX,
    clashY,
    session.clashTimer > 0 ? session.clashPos[2] : midZ,
  ];

  // Reuse choreography prop physics!
  // Before first Kinetic Push: all 36 bottles & 6 tumblers sit cleanly shelved; 0 cards airborne.
  // Once Kinetic Push fires: advance prop clock seamlessly from 45.70s!
  const propT = session.pushTriggerTime === null
    ? PROP_REST_T
    : PROP_BLAST_ORIGIN_T + (session.time - session.pushTriggerTime);
  const duelBottles = evalBottles(propT);
  const duelTumblers = evalTumblers(propT);
  const duelCards = evalCards(propT);

  const duelScorches = session.scorches.length > 0
    ? session.scorches.map((m) => {
        const age = Math.max(0, session.time - m.start);
        return { ...m, age, heat: Math.exp(-age * 0.16) };
      })
    : evalScorches(0);

  const beatIndex = v.phase === 3 ? 8 : (v.phase === 2 ? 5 : 3);
  const beatSrc = BEATS[beatIndex] || BEATS[3];
  const beat = {
    ...beatSrc,
    index: beatIndex,
    label: v.phase === 3 ? 'PHASE III · OVERDRIVE' : (v.phase === 2 ? 'PHASE II · DUAL STAFF' : 'PHASE I · INTERACTIVE DUEL'),
    progress: clamp(1 - v.hp / v.maxHp, 0, 1),
  };

  const forceGlowPos = session.shockwave > 0.01 && session.shockwaveOrigin
    ? session.shockwaveOrigin
    : (k.action === 'push' ? [k.x, 1.32, k.z] : null);

  return {
    t,
    beat,
    subtitle: null,
    titleAlpha: 0,
    finaleAlpha: 0,
    fadeBlack: 0,
    strobe: clamp(session.strobe, 0, 1),
    barStoolFire: clamp(session.barStoolFire, 0, 1),
    cam: {
      eye: adapted.eye,
      target: adapted.target,
      fovRad: adapted.fovRad,
      focusDist: Math.hypot(adapted.eye[0] - adapted.target[0], adapted.eye[1] - adapted.target[1], adapted.eye[2] - adapted.target[2]),
      aperture: 2.2,
      traumaShake: clamp(session.traumaShake, 0, 0.78),
      motionBlurAmt: clamp(session.motionBlurAmt, 0, 1),
      caBoost: clamp(session.caBoost, 0, 0.012),
    },
    kaelen: {
      visible: true,
      pos: [k.x, 0.0, k.z],
      yaw: k.yaw,
      clip: kClip,
      clipTime: k.clipTime,
      overrides: kOverrides,
      bladeIgnited: k.bladeIgnited,
      aimAtClash: kAim,
    },
    vexis: {
      visible: session.status !== 'victory' || t < session.time + 2.0,
      pos: [v.x, 0.0, v.z],
      yaw: v.yaw,
      clip: vClip,
      clipTime: v.clipTime,
      overrides: vOverrides,
      bladeAIgnited: session.status === 'victory' ? Math.max(0.0, 1.0 - smoothstep(0, 1, v.actionTimer)) : 1.0,
      bladeBIgnited: session.status === 'victory' ? 0.0 : clamp(v.bladeBIgnited, 0, 1),
      staffSpin: v.staffSpin,
      aimAtClash: vAim,
    },
    gorrak: {
      visible: true,
      pos: [g.x, g.y, g.z],
      yaw: g.yaw,
      clip: 'idle',
      clipTime: g.clipTime,
      overrides: {
        headYaw: clamp((midX - g.x) * 0.06, -0.20, 0.20),
        torsoTwist: 0.0,
        rArmRaise: v.phase === 3 ? -0.18 : -0.40,
        lArmRaise: v.phase === 3 ? -0.20 : -0.40,
        legStride: 0.0,
      },
    },
    clash: {
      pos: clashPos,
      intensity: clamp(session.clashIntensity, 0, 1),
      lightning: clamp(session.lightning, 0, 1),
      shockwave: clamp(session.shockwave, 0, 1),
      anamorphic: clamp(session.anamorphic, 0, 0.85),
      forceGlowPos,
    },
    duelBottles,
    duelTumblers,
    duelCards,
    duelScorches,
    hud: {
      kaelenHp: Math.round(k.hp),
      kaelenMaxHp: k.maxHp,
      kaelenStamina: Math.round(k.stamina),
      kaelenForce: Math.round(k.force),
      vexisHp: Math.round(v.hp),
      vexisMaxHp: v.maxHp,
      vexisPosture: Math.round(v.posture),
      vexisPhase: v.phase,
      combo: session.combo,
      maxCombo: session.maxCombo,
      styleRank: session.styleRank,
      parries: session.parries,
      clashTimer: Number(session.clashTimer.toFixed(3)),
      elapsed: Number(session.elapsed.toFixed(2)),
      status: session.status,
      callout: session.calloutTimer > 0 ? session.callout : '',
      voiceCue: session.voiceCue,
      voiceSeq: session.voiceSeq,
    },
  };
}
