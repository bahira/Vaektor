// Pure JS SE(3) Playable Sprite Actor & Target-Drone Arena Session (zero DOM/WebGL/Node deps).
// Mirrors verbatim into docs/engine/img-to-vaektor/actor.mjs.

const STYLE_THRESHOLDS = [
  [0, 'D'],
  [2, 'C'],
  [5, 'B'],
  [9, 'A'],
  [14, 'S'],
  [20, 'SS'],
  [28, 'SSS'],
];

function clamp(v, lo, hi) {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : (v > hi ? hi : v);
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(a, b, t) {
  return a + wrapAngle(b - a) * clamp(t, 0, 1);
}

/**
 * Build a unit quaternion [w, x, y, z] from intrinsic YXZ Euler angles (yaw, pitch, roll).
 */
function eulerYXZToQuat(yaw, pitch, roll) {
  const hy = yaw * 0.5;
  const hp = pitch * 0.5;
  const hr = roll * 0.5;
  const cy = Math.cos(hy), sy = Math.sin(hy);
  const cp = Math.cos(hp), sp = Math.sin(hp);
  const cr = Math.cos(hr), sr = Math.sin(hr);
  // q = qY * qX * qZ
  const w = cy * cp * cr + sy * sp * sr;
  const x = cy * sp * cr + sy * cp * sr;
  const y = sy * cp * cr - cy * sp * sr;
  const z = cy * cp * sr - sy * sp * cr;
  const inv = 1 / Math.max(1e-12, Math.hypot(w, x, y, z));
  return [w * inv, x * inv, y * inv, z * inv];
}

function styleFromCombo(combo) {
  let rank = 'D';
  for (const [minC, label] of STYLE_THRESHOLDS) {
    if (combo >= minC) rank = label;
  }
  return rank;
}

function computeFootOffset(asset, targetHeight = 1.85) {
  const minY = asset?.bounds?.min?.[1];
  const maxY = asset?.bounds?.max?.[1];
  if (Number.isFinite(minY) && Number.isFinite(maxY) && maxY - minY > 0.05) {
    const s = targetHeight / (maxY - minY);
    return { scaleFactor: s, footY: -minY * s };
  }
  return { scaleFactor: 1.0, footY: 0.92 };
}

/**
 * Wraps any ImgToVÆKTOR asset into a responsive SE(3)-animated playable character.
 */
export function createSpriteActor(asset, opts = {}) {
  const floorY = Number.isFinite(opts.floorY) ? opts.floorY : -1.16;
  const arenaRadius = Number.isFinite(opts.arenaRadius) ? Math.max(2, opts.arenaRadius) : 7.2;
  const moveSpeed = Number.isFinite(opts.moveSpeed) ? opts.moveSpeed : 5.6;
  const jumpSpeed = Number.isFinite(opts.jumpSpeed) ? opts.jumpSpeed : 7.6;
  const gravity = Number.isFinite(opts.gravity) ? opts.gravity : 20.5;
  const dashSpeed = Number.isFinite(opts.dashSpeed) ? opts.dashSpeed : 13.8;
  const targetHeight = Number.isFinite(opts.targetHeight) ? opts.targetHeight : 1.9;

  let { scaleFactor, footY } = computeFootOffset(asset, targetHeight);
  let baseScale = Number.isFinite(opts.baseScale) ? opts.baseScale : scaleFactor;

  const state = {
    pos: [0, 0, 0],
    vel: [0, 0, 0],
    yaw: 0,
    grounded: true,
    jumpSquash: 0,
    walkPhase: 0,
    dashTimer: 0,
    dashCd: 0,
    dashDir: [0, 1],
    slashTimer: 0,
    slashDur: 0.28,
    slashCd: 0,
    comboStep: 0,
    comboWindow: 0,
    hitFlash: 0,
    afterimages: [],
    afterTimer: 0,
    time: 0,
    slashHitId: 0,
    rigClip: 'idle',
    rigTime: 0,
    pose: [1, 0, 0, 0, 0, floorY + footY, 0],
    scale: [baseScale, baseScale, baseScale],
    slashArc: { active: false, origin: [0, 0, 0], dir: [0, 0, 1], yaw: 0, progress: 0, comboStep: 0, hitId: 0 },
  };

  function swapAsset(newAsset) {
    const m = computeFootOffset(newAsset, targetHeight);
    scaleFactor = m.scaleFactor;
    footY = m.footY;
    baseScale = Number.isFinite(opts.baseScale) ? opts.baseScale : scaleFactor;
  }

  function step(rawDt, input = {}) {
    const dt = clamp(rawDt, 0, 0.05);
    const events = [];
    state.time += dt;

    if (state.dashCd > 0) state.dashCd = Math.max(0, state.dashCd - dt);
    if (state.slashCd > 0) state.slashCd = Math.max(0, state.slashCd - dt);
    if (state.comboWindow > 0) state.comboWindow = Math.max(0, state.comboWindow - dt);
    if (state.hitFlash > 0) state.hitFlash = Math.max(0, state.hitFlash - dt * 5.0);
    if (state.jumpSquash > 0) state.jumpSquash = Math.max(0, state.jumpSquash - dt * 4.5);

    let ix = Number.isFinite(input.moveX) ? input.moveX : 0;
    let iz = Number.isFinite(input.moveZ) ? input.moveZ : 0;
    const ilen = Math.hypot(ix, iz);
    if (ilen > 1) { ix /= ilen; iz /= ilen; }
    const hasMove = ilen > 0.05;

    if (hasMove) {
      const targetYaw = Math.atan2(ix, iz);
      state.yaw = lerpAngle(state.yaw, targetYaw, dt * (state.dashTimer > 0 ? 18 : 13));
    }

    // Dash trigger (SE(3) forward burst + afterimages)
    if (input.dash && state.dashCd <= 0) {
      state.dashTimer = 0.19;
      state.dashCd = 0.52;
      if (hasMove) {
        state.dashDir = [ix, iz];
      } else {
        state.dashDir = [Math.sin(state.yaw), Math.cos(state.yaw)];
      }
      state.yaw = Math.atan2(state.dashDir[0], state.dashDir[1]);
      state.vel[0] = state.dashDir[0] * dashSpeed;
      state.vel[2] = state.dashDir[1] * dashSpeed;
      state.vel[1] = Math.max(state.vel[1], 1.2);
      state.jumpSquash = 0.35;
      events.push('dash');
    }

    // Slash combo trigger (3-hit melee cleave with forward lunge)
    if (input.slash && state.slashCd <= 0) {
      state.comboStep = state.comboWindow > 0 ? ((state.comboStep % 3) + 1) : 1;
      state.slashDur = state.comboStep === 3 ? 0.34 : 0.25;
      state.slashTimer = state.slashDur;
      state.slashCd = state.comboStep === 3 ? 0.36 : 0.21;
      state.comboWindow = 0.65;
      state.slashHitId++;
      // Subtle forward SE(3) lunge on swing
      const lx = Math.sin(state.yaw);
      const lz = Math.cos(state.yaw);
      const lunge = state.comboStep === 3 ? 7.8 : 4.8;
      state.vel[0] += lx * lunge;
      state.vel[2] += lz * lunge;
      events.push('slash');
    }

    // Horizontal kinematics
    if (state.dashTimer > 0) {
      state.dashTimer = Math.max(0, state.dashTimer - dt);
      state.vel[0] = state.dashDir[0] * dashSpeed;
      state.vel[2] = state.dashDir[1] * dashSpeed;
      state.afterTimer -= dt;
      if (state.afterTimer <= 0) {
        state.afterTimer = 0.042;
        state.afterimages.push({
          pose: state.pose.slice(),
          scale: state.scale.slice(),
          life: 0.28,
          maxLife: 0.28,
        });
        if (state.afterimages.length > 4) state.afterimages.shift();
      }
    } else {
      const targetVx = ix * moveSpeed;
      const targetVz = iz * moveSpeed;
      const accel = state.grounded ? 14 : 7;
      const k = clamp(accel * dt, 0, 1);
      state.vel[0] += (targetVx - state.vel[0]) * k;
      state.vel[2] += (targetVz - state.vel[2]) * k;
    }

    // Jump & gravity
    if (input.jump && state.grounded) {
      state.vel[1] = jumpSpeed;
      state.grounded = false;
      state.jumpSquash = 0.45;
      events.push('jump');
    }
    state.vel[1] -= gravity * dt;

    // Integrate position & arena bounds
    state.pos[0] += state.vel[0] * dt;
    state.pos[1] += state.vel[1] * dt;
    state.pos[2] += state.vel[2] * dt;

    if (state.pos[1] <= 0) {
      if (!state.grounded && state.vel[1] < -2.5) {
        state.jumpSquash = 0.55;
      }
      state.pos[1] = 0;
      state.vel[1] = 0;
      state.grounded = true;
    }

    const r = Math.hypot(state.pos[0], state.pos[2]);
    if (r > arenaRadius) {
      const s = arenaRadius / r;
      state.pos[0] *= s;
      state.pos[2] *= s;
    }

    // Decay afterimages
    for (let i = state.afterimages.length - 1; i >= 0; i--) {
      state.afterimages[i].life -= dt;
      if (state.afterimages[i].life <= 0) state.afterimages.splice(i, 1);
    }

    // Procedural SE(3) locomotion bob / lean / slash cleave
    const hSpeed = Math.hypot(state.vel[0], state.vel[2]);
    if (state.grounded && hSpeed > 0.35) {
      state.walkPhase += dt * (4.5 + hSpeed * 1.45);
    } else {
      state.walkPhase += dt * 1.6;
    }
    const moveRatio = clamp(hSpeed / moveSpeed, 0, 1.4);
    const bobY = state.grounded
      ? (moveRatio > 0.1 ? Math.abs(Math.sin(state.walkPhase)) * 0.08 * moveRatio : Math.sin(state.time * 2.4) * 0.03)
      : 0;
    const roll = state.grounded ? Math.sin(state.walkPhase) * 0.065 * moveRatio : 0;
    let pitch = moveRatio * 0.13 + (state.dashTimer > 0 ? 0.34 : 0);
    let slashYaw = 0;
    let arcActive = false;
    let arcProgress = 0;

    if (state.slashTimer > 0) {
      state.slashTimer = Math.max(0, state.slashTimer - dt);
      arcProgress = 1 - state.slashTimer / Math.max(0.01, state.slashDur);
      const swing = Math.sin(arcProgress * Math.PI);
      const dirSign = state.comboStep === 2 ? -1 : 1;
      slashYaw = (arcProgress - 0.5) * 1.35 * dirSign;
      pitch += 0.22 * swing;
      arcActive = arcProgress >= 0.08 && arcProgress <= 0.88;
    }

    const q = eulerYXZToQuat(state.yaw + slashYaw, pitch, roll);
    const sy = baseScale * (1 - state.jumpSquash * 0.16 + (state.grounded ? 0 : clamp(state.vel[1] * 0.02, -0.08, 0.12)));
    const sxz = baseScale * Math.sqrt(baseScale / Math.max(0.01, sy));
    const worldY = floorY + footY * (sy / baseScale) + state.pos[1] + bobY;

    if (state.slashTimer > 0) {
      state.rigClip = 'combat';
      state.rigTime = arcProgress * 1.1;
    } else if (state.dashTimer > 0 || !state.grounded || hSpeed > 0.45) {
      state.rigClip = 'walk';
      state.rigTime += dt * (state.dashTimer > 0 ? 1.85 : clamp(0.75 + moveRatio * 0.65, 0.75, 1.5));
    } else {
      state.rigClip = 'idle';
      state.rigTime += dt;
    }

    state.pose = [q[0], q[1], q[2], q[3], state.pos[0], worldY, state.pos[2]];
    state.scale = [sxz, sy, sxz];

    const fx = Math.sin(state.yaw);
    const fz = Math.cos(state.yaw);
    state.slashArc = {
      active: arcActive,
      origin: [state.pos[0] + fx * 0.45, floorY + footY * 1.0 + state.pos[1] + 0.1, state.pos[2] + fz * 0.45],
      dir: [fx, 0, fz],
      yaw: state.yaw,
      progress: arcProgress,
      comboStep: state.comboStep,
      hitId: state.slashHitId,
    };

    return {
      pose: state.pose,
      scale: state.scale,
      pos: state.pos,
      vel: state.vel,
      yaw: state.yaw,
      grounded: state.grounded,
      dashing: state.dashTimer > 0,
      slashArc: state.slashArc,
      afterimages: state.afterimages,
      hitFlash: state.hitFlash,
      comboStep: state.comboStep,
      rigClip: state.rigClip,
      rigTime: state.rigTime,
      events,
    };
  }

  return {
    state,
    step,
    swapAsset,
    getFloorY: () => floorY,
    getArenaRadius: () => arenaRadius,
    getFootY: () => footY,
  };
}

/**
 * Self-contained combat arena with patrolling Sentinel target drones, hitstop,
 * sparks, score, D->SSS style rank, and escalating waves.
 */
export function createArenaSession(asset, opts = {}) {
  const floorY = Number.isFinite(opts.floorY) ? opts.floorY : -1.16;
  const arenaRadius = Number.isFinite(opts.arenaRadius) ? Math.max(3, opts.arenaRadius) : 7.2;
  const droneCount = Math.max(1, Math.round(opts.droneCount ?? 6));
  const actor = createSpriteActor(asset, { ...opts, floorY, arenaRadius });

  let rng = 0x51a7c3d1;
  const rand = () => {
    rng ^= rng << 13;
    rng ^= rng >>> 17;
    rng ^= rng << 5;
    return ((rng >>> 0) % 10000) / 10000;
  };

  const drones = [];
  const sparks = [];
  let wave = 1;
  let score = 0;
  let combo = 0;
  let comboTimer = 0;
  let kills = 0;
  let hitstop = 0;
  let shake = 0;
  let waveKills = 0;
  const killsPerWave = 5;
  let time = 0;

  function spawnDrone(idx) {
    const ang = (idx / droneCount) * Math.PI * 2 + rand() * 0.45;
    const rad = 3.2 + rand() * (arenaRadius - 4.0);
    const maxHp = 2 + Math.floor((wave - 1) * 0.6);
    return {
      id: idx,
      pos: [Math.cos(ang) * rad, floorY + 0.95 + rand() * 0.6, Math.sin(ang) * rad],
      vel: [0, 0, 0],
      yaw: ang + Math.PI,
      hp: maxHp,
      maxHp,
      radius: 0.62,
      phase: rand() * Math.PI * 2,
      hitFlash: 0,
      lastHitId: -1,
      alive: true,
      respawnTimer: 0,
    };
  }

  for (let i = 0; i < droneCount; i++) drones.push(spawnDrone(i));

  function emitSparks(origin, count, color, speed = 5.5) {
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const el = (rand() - 0.15) * 1.4;
      const spd = speed * (0.35 + rand() * 0.95);
      sparks.push({
        pos: [origin[0], origin[1], origin[2]],
        vel: [Math.cos(a) * Math.cos(el) * spd, Math.sin(el) * spd + 1.8, Math.sin(a) * Math.cos(el) * spd],
        life: 0.35 + rand() * 0.25,
        maxLife: 0.6,
        color,
      });
    }
    if (sparks.length > 140) sparks.splice(0, sparks.length - 140);
  }

  function reset() {
    actor.state.pos = [0, 0, 0];
    actor.state.vel = [0, 0, 0];
    actor.state.yaw = 0;
    actor.state.afterimages = [];
    actor.state.dashTimer = 0;
    actor.state.slashTimer = 0;
    actor.state.rigClip = 'idle';
    actor.state.rigTime = 0;
    wave = 1;
    score = 0;
    combo = 0;
    comboTimer = 0;
    kills = 0;
    waveKills = 0;
    hitstop = 0;
    shake = 0;
    sparks.length = 0;
    for (let i = 0; i < droneCount; i++) drones[i] = spawnDrone(i);
  }

  function step(rawDt, input = {}) {
    const dt = clamp(rawDt, 0, 0.05);
    time += dt;
    const events = [];

    if (shake > 0) shake = Math.max(0, shake - dt * 3.8);
    if (comboTimer > 0) {
      comboTimer = Math.max(0, comboTimer - dt);
      if (comboTimer <= 0) combo = 0;
    }

    // Brief impact hitstop freezes motion while preserving camera shake
    if (hitstop > 0) {
      hitstop = Math.max(0, hitstop - dt);
      return getSnapshot(events);
    }

    const aSnap = actor.step(dt, input);
    for (const ev of aSnap.events) events.push(ev);

    const ax = aSnap.pos[0];
    const ay = floorY + actor.getFootY() + aSnap.pos[1];
    const az = aSnap.pos[2];

    for (let i = 0; i < drones.length; i++) {
      const d = drones[i];
      if (!d.alive) {
        d.respawnTimer -= dt;
        if (d.respawnTimer <= 0) drones[i] = spawnDrone(i);
        continue;
      }
      if (d.hitFlash > 0) d.hitFlash = Math.max(0, d.hitFlash - dt * 4.5);

      // Gentle orbiting chase AI around hero
      const dx = ax - d.pos[0];
      const dz = az - d.pos[2];
      const dist = Math.max(0.001, Math.hypot(dx, dz));
      const nx = dx / dist;
      const nz = dz / dist;
      const targetSpd = dist > 2.3 ? (1.05 + wave * 0.14) : 0.25;
      const strafe = Math.sin(time * 0.9 + d.phase) * 0.85;
      d.vel[0] += (nx * targetSpd - nz * strafe - d.vel[0]) * clamp(dt * 3.2, 0, 1);
      d.vel[2] += (nz * targetSpd + nx * strafe - d.vel[2]) * clamp(dt * 3.2, 0, 1);

      d.pos[0] += d.vel[0] * dt;
      d.pos[2] += d.vel[2] * dt;
      d.pos[1] = floorY + 1.05 + Math.sin(time * 2.4 + d.phase) * 0.24;
      d.yaw += dt * (1.8 + (d.hitFlash > 0 ? 5.0 : 0));

      const dr = Math.hypot(d.pos[0], d.pos[2]);
      if (dr > arenaRadius - 0.5) {
        const s = (arenaRadius - 0.5) / dr;
        d.pos[0] *= s;
        d.pos[2] *= s;
      }

      // Slash hit check
      if (aSnap.slashArc.active && d.lastHitId !== aSnap.slashArc.hitId) {
        const reach = aSnap.comboStep === 3 ? 2.65 : 2.15;
        const sdx = d.pos[0] - ax;
        const sdz = d.pos[2] - az;
        const sDist = Math.hypot(sdx, sdz);
        const dot = sDist > 1e-4 ? (sdx * aSnap.slashArc.dir[0] + sdz * aSnap.slashArc.dir[2]) / sDist : 1;
        if (sDist <= reach + d.radius && dot >= -0.15) {
          d.lastHitId = aSnap.slashArc.hitId;
          const dmg = aSnap.comboStep === 3 ? 2 : 1;
          d.hp -= dmg;
          d.hitFlash = 1;
          d.vel[0] += aSnap.slashArc.dir[0] * (aSnap.comboStep === 3 ? 11 : 6.5);
          d.vel[2] += aSnap.slashArc.dir[2] * (aSnap.comboStep === 3 ? 11 : 6.5);
          combo++;
          comboTimer = 3.2;
          score += 100 * Math.max(1, Math.min(8, combo));
          hitstop = aSnap.comboStep === 3 ? 0.048 : 0.026;
          shake = Math.min(1, shake + (aSnap.comboStep === 3 ? 0.55 : 0.3));
          emitSparks(d.pos, aSnap.comboStep === 3 ? 16 : 9, [1.0, 0.55, 0.16], 6.4);
          events.push('hit');

          if (d.hp <= 0) {
            d.alive = false;
            d.respawnTimer = 2.0;
            kills++;
            waveKills++;
            score += 250 * wave;
            shake = Math.min(1, shake + 0.65);
            emitSparks(d.pos, 22, [0.16, 0.90, 1.0], 8.2);
            events.push('kill');
            if (waveKills >= killsPerWave) {
              waveKills = 0;
              wave++;
              score += 500;
              events.push('wave');
            }
          }
        }
      } else if (aSnap.dashing && dist < d.radius + 0.85 && d.hitFlash <= 0.1) {
        // Dash slam knockback + graze spark
        d.hp -= 1;
        d.hitFlash = 1;
        d.vel[0] += nx * -9.5;
        d.vel[2] += nz * -9.5;
        combo++;
        comboTimer = 3.0;
        score += 75;
        emitSparks([d.pos[0], ay * 0.5 + d.pos[1] * 0.5, d.pos[2]], 8, [0.16, 0.90, 1.0], 5.0);
        events.push('hit');
        if (d.hp <= 0) {
          d.alive = false;
          d.respawnTimer = 2.0;
          kills++;
          waveKills++;
          score += 250 * wave;
          events.push('kill');
          if (waveKills >= killsPerWave) {
            waveKills = 0;
            wave++;
            score += 500;
            events.push('wave');
          }
        }
      }
    }

    // Integrate sparks
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.life -= dt;
      if (s.life <= 0) { sparks.splice(i, 1); continue; }
      s.vel[1] -= 13.5 * dt;
      s.pos[0] += s.vel[0] * dt;
      s.pos[1] += s.vel[1] * dt;
      s.pos[2] += s.vel[2] * dt;
      if (s.pos[1] < floorY + 0.03) {
        s.pos[1] = floorY + 0.03;
        s.vel[1] *= -0.35;
      }
    }

    return getSnapshot(events);
  }

  function getSnapshot(events = []) {
    return {
      actorPose: actor.state.pose,
      actorScale: actor.state.scale,
      actorPos: actor.state.pos,
      actorYaw: actor.state.yaw,
      actorRigClip: actor.state.rigClip,
      actorRigTime: actor.state.rigTime,
      dashing: actor.state.dashTimer > 0,
      slashArc: actor.state.slashArc,
      afterimages: actor.state.afterimages,
      drones,
      sparks,
      score,
      combo,
      styleRank: styleFromCombo(combo),
      wave,
      kills,
      shake,
      hitstop,
      events,
    };
  }

  return {
    actor,
    drones,
    sparks,
    step,
    reset,
    swapAsset: (newAsset) => actor.swapAsset(newAsset),
    getSnapshot,
  };
}
