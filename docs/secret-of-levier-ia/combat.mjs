// Combat, playable Yoann <-> Romain swap, Perfect Parry, combo system, Runic Seal interactions,
// 2-phase Boss Vespera (incl. destructible Crystal Orbs), projectiles & certified vaektor.wasm SE(3) poses.
import * as THREE from '../vendor/three.module.js';
import { testHitboxPair } from '../engine/hitboxes.mjs';
import { batchExp } from './se3.mjs';
import { createBillboardEntity, loadSpriteTex } from './sprites.mjs';
import { getWalkHeight, clampWorldPos, getSurfaceType } from './world.mjs';

export const WEAPONS = [
  { id: 'sword', name: 'Lame Levier', range: 2.85, dmgMul: 1.0, arcColor: '#6ef7ff', icon: '⚔' },
  { id: 'spear', name: 'Lance Cloudflare', range: 3.75, dmgMul: 1.15, arcColor: '#7dffb2', icon: '🔱' },
  { id: 'chakram', name: 'Chakram XENO', range: 3.25, dmgMul: 0.95, arcColor: '#ffda59', icon: '❂', ranged: true },
];

export function createCombatSystem(scene, world, fx, audio, story, assetsDir = './assets/levier-ia/') {
  const heroTex = loadSpriteTex(assetsDir + 'yoann.webp');
  const mageTex = loadSpriteTex(assetsDir + 'romain.webp');
  const rabiteTex = loadSpriteTex(assetsDir + 'rabite.webp');
  const golemTex = loadSpriteTex(assetsDir + 'golem.webp');
  const bossTex = loadSpriteTex(assetsDir + 'boss-mantis.webp');

  const entityGroup = new THREE.Group();
  scene.add(entityGroup);

  const hitboxGroup = new THREE.Group();
  hitboxGroup.visible = false;
  scene.add(hitboxGroup);

  // Party[0]: Yoann (Fondateur, melee + parry) — sprite faces RIGHT by default
  const heroEnt = createBillboardEntity(heroTex, 2.28, 1.0, {
    sssStrength: 0.48, sssColor: '#ffd470', shadowRadius: 0.82, breath: 0.024,
  });
  entityGroup.add(heroEnt.group);
  const hero = {
    id: 'yoann',
    name: 'Yoann',
    defaultFacesRight: true,
    x: 0.6, y: 0, z: 25.2,
    yaw: Math.PI, flip: 0,
    hp: 190, maxHp: 190, mp: 60, maxMp: 60,
    lv: 1, exp: 0, expNext: 80, gold: 0,
    candy: 3, walnut: 2,
    stamina: 100, chargeT: 0, chargeTier: 0, charging: false,
    weaponIdx: 0, unlockedAll: false,
    attackT: 0, attackComboParity: 0, dodgeT: 0, parryT: 0, parryCd: 0, invulnT: 0, flashT: 0,
    hopY: 0, leanZ: 0, shear: 0, castT: 0, aiCd: 0, stepAcc: 0, dashTrailAcc: 0,
    ent: heroEnt,
    hb: { type: 'capsule', halfHeight: 0.72, radius: 0.56 },
    lastReadyChime: true,
  };

  // Party[1]: Romain (COO & FDE, ranged arcane bolts + 3-bolt XENO burst) — sprite faces LEFT by default
  const mageEnt = createBillboardEntity(mageTex, 2.15, 1.0, {
    sssStrength: 0.52, sssColor: '#69f7ea', shadowRadius: 0.76, breath: 0.022,
  });
  // 2 Orbiting glowing 3D XENO Arcane Orbs flanking Romain
  const romainOrbitGroup = new THREE.Group();
  romainOrbitGroup.position.y = 1.25;
  const orbitOrbGeo = new THREE.OctahedronGeometry(0.16, 1);
  const orbitOrbs = [0, 1].map((i) => {
    const mat = new THREE.MeshBasicMaterial({
      color: i === 0 ? '#5ef5eb' : '#ffe878', transparent: true, opacity: 0.92,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const m = new THREE.Mesh(orbitOrbGeo, mat);
    romainOrbitGroup.add(m);
    return m;
  });
  mageEnt.group.add(romainOrbitGroup);
  entityGroup.add(mageEnt.group);
  const mage = {
    id: 'romain',
    name: 'Romain',
    defaultFacesRight: false,
    x: -2.0, y: 0, z: 25.4,
    yaw: Math.PI, flip: 1,
    hp: 150, maxHp: 150, mp: 90, maxMp: 90,
    stamina: 100, chargeT: 0, chargeTier: 0, charging: false,
    attackT: 0, attackComboParity: 0, dodgeT: 0, parryT: 0, parryCd: 0, invulnT: 0, flashT: 0,
    hopY: 0, leanZ: 0, shear: 0, spellCd: 1.5, healCd: 0, castT: 0, aiCd: 0, stepAcc: 0, dashTrailAcc: 0,
    ent: mageEnt,
    hb: { type: 'capsule', halfHeight: 0.65, radius: 0.5 },
    lastReadyChime: true,
  };

  const party = [hero, mage];
  let leaderIdx = 0;
  const getLeader = () => party[leaderIdx];
  const getFollower = () => party[1 - leaderIdx];

  // Combo state
  let combo = 0;
  let maxCombo = 0;
  let comboTimer = 0;

  // Enemies: 6 Rabites (River approach / Meadow), 3 Moss Golems (Ruins), 1 Boss Vespera (Sanctuary)
  const enemies = [];
  const crystalOrbs = [];

  function spawnEnemy(type, x, z) {
    const isBoss = type === 'boss';
    const isGolem = type === 'golem';
    const tex = isBoss ? bossTex : isGolem ? golemTex : rabiteTex;
    const h = isBoss ? 6.15 : isGolem ? 3.05 : 1.08;
    const asp = isBoss ? 4 / 3 : 1.0;
    const sssColor = isBoss ? '#6ef7a0' : isGolem ? '#5cf2ff' : '#ffd870';
    const ent = createBillboardEntity(tex, h, asp, {
      sssStrength: isBoss ? 0.68 : isGolem ? 0.45 : 0.58,
      sssColor,
      shadowRadius: isBoss ? 2.45 : isGolem ? 1.15 : 0.52,
      breath: isBoss ? 0.016 : isGolem ? 0.02 : 0.032,
    });
    const y = getWalkHeight(x, z);
    ent.group.position.set(x, y, z);
    entityGroup.add(ent.group);
    const maxHp = isBoss ? 760 : isGolem ? 175 : 54;
    enemies.push({
      type, isBoss, x, y, z, homeX: x, homeZ: z,
      hp: maxHp, maxHp,
      state: 'idle', stateT: 0.8 + Math.random() * 1.4,
      atkCd: isBoss ? 2.1 : 1.6, flashT: 0, hitStun: 0,
      hopPhase: Math.random() * Math.PI * 2,
      flip: 0, alive: true, respawnT: 0, enraged: false,
      expReward: isBoss ? 360 : isGolem ? 58 : 24,
      goldReward: isBoss ? 600 : isGolem ? 48 : 16,
      radius: isBoss ? 1.85 : isGolem ? 1.1 : 0.58,
      hb: isBoss
        ? { type: 'capsule', halfHeight: 1.45, radius: 1.75 }
        : isGolem
          ? { type: 'capsule', halfHeight: 0.95, radius: 1.02 }
          : { type: 'sphere', radius: 0.62 },
      ent,
    });
  }

  // Approach Meadow Rabites (cleanly on sunny grass flanks, clear of cottages, Alric & bridge!)
  [[-5.6, 17.6], [5.8, 17.4], [-3.8, 16.0], [4.0, 16.2], [-8.8, 16.8], [8.8, 16.6]].forEach(([x, z]) => spawnEnemy('rabite', x, z));
  // Ruins Moss Golems guarding Runic Seals (balanced framing, clear sightline to both seals!)
  [[-5.0, 1.4], [5.2, -0.4], [-4.8, -6.2]].forEach(([x, z]) => spawnEnemy('golem', x, z));
  // Sanctuary Boss: Vespera
  spawnEnemy('boss', 0, -23.0);

  const boss = enemies.find((e) => e.isBoss);
  // Phase 2 Crimson-Emerald Storm Halo orbiting behind Vespera when enraged
  const vesperaHalo = new THREE.Group();
  vesperaHalo.position.set(0, 3.0, -0.35);
  const vhOuter = new THREE.Mesh(
    new THREE.TorusGeometry(2.65, 0.08, 8, 44),
    new THREE.MeshBasicMaterial({
      color: '#ff4d7a', transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false,
    })
  );
  const vhInner = new THREE.Mesh(
    new THREE.TorusGeometry(1.95, 0.055, 8, 36),
    new THREE.MeshBasicMaterial({
      color: '#5dffaa', transparent: true, opacity: 0.78,
      blending: THREE.AdditiveBlending, depthWrite: false,
    })
  );
  vhInner.rotation.x = 0.55;
  vesperaHalo.add(vhOuter, vhInner);
  vesperaHalo.visible = false;
  boss.ent.group.add(vesperaHalo);

  const projectiles = [];
  const pendingHazards = [];
  const batchTwists = new Float64Array(64 * 6);
  const batchPoses = new Float64Array(64 * 7);

  // Hitbox debug wireframes
  const hbMeshes = [];
  const hbWireMatHero = new THREE.MeshBasicMaterial({ color: '#00f5b5', wireframe: true, transparent: true, opacity: 0.7 });
  const hbWireMatEnemy = new THREE.MeshBasicMaterial({ color: '#ff3b5c', wireframe: true, transparent: true, opacity: 0.65 });
  const hbWireMatAtk = new THREE.MeshBasicMaterial({ color: '#ffd94a', wireframe: true, transparent: true, opacity: 0.85 });

  function getDebugMesh(idx, rad, mat) {
    if (!hbMeshes[idx]) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), mat);
      hitboxGroup.add(m);
      hbMeshes[idx] = m;
    }
    const m = hbMeshes[idx];
    m.material = mat;
    m.scale.setScalar(rad);
    m.visible = true;
    return m;
  }

  let sssEnabled = true;
  let victoryTriggered = false;
  let gameOver = false;
  let onMessage = () => {};
  let onVictory = () => {};
  let onBossEnter = () => {};
  let onBossPhase2 = () => {};
  let onOrbDestroyed = () => {};
  let onChestOpened = () => {};
  let onGameOver = () => {};

  function clearProjectiles() {
    while (projectiles.length) {
      const pr = projectiles.pop();
      entityGroup.remove(pr.mesh);
      pr.mesh.geometry.dispose();
      pr.mesh.material.dispose();
    }
  }

  function spawnCrystalOrbs() {
    const coords = [[-5.6, -21.0], [5.6, -21.0]];
    for (const [cx, cz] of coords) {
      const cy = getWalkHeight(cx, cz);
      const geo = new THREE.OctahedronGeometry(0.68, 0);
      const mat = new THREE.MeshStandardMaterial({
        color: '#6effb8', emissive: '#1bd67a', emissiveIntensity: 1.5,
        roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.92,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(cx, cy + 1.55, cz);
      entityGroup.add(mesh);
      crystalOrbs.push({
        x: cx, y: cy + 1.55, z: cz, hp: 55, alive: true, mesh,
        hb: { type: 'sphere', radius: 0.95 },
      });
    }
  }

  function clearCrystalOrbs() {
    while (crystalOrbs.length) {
      const o = crystalOrbs.pop();
      entityGroup.remove(o.mesh);
      o.mesh.geometry.dispose();
      o.mesh.material.dispose();
    }
  }

  function spawnProjectile(from, tx, tz, color, speed, dmg, friendly = true, radius = 0.45, life = 1.8) {
    const dx = tx - from.x, dz = tz - from.z;
    const dl = Math.hypot(dx, dz) || 1;
    const ux = dx / dl, uz = dz / dl;
    const sx = from.x + ux * 1.05;
    const sz = from.z + uz * 1.05;
    const sy = from.y + 1.28;
    const geo = new THREE.IcosahedronGeometry(radius, 1);
    const mat = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(sx, sy, sz);
    entityGroup.add(mesh);
    projectiles.push({
      x: sx, y: sy, z: sz,
      vx: ux * speed, vz: uz * speed,
      dmg, friendly, radius, life, age: 0, mesh,
      hb: { type: 'sphere', radius },
    });
  }

  function gainExp(amount, gold, camera) {
    hero.exp += amount;
    hero.gold += gold;
    const ld = getLeader();
    if (hero.exp >= hero.expNext) {
      hero.exp -= hero.expNext;
      hero.lv++;
      hero.expNext = Math.floor(hero.expNext * 1.45);
      hero.maxHp += 35; hero.hp = hero.maxHp;
      hero.maxMp += 15; hero.mp = hero.maxMp;
      mage.maxHp += 25; mage.hp = mage.maxHp;
      mage.maxMp += 18; mage.mp = mage.maxMp;
      audio.sfxLevelUp();
      fx.healColumn(ld.x, ld.y, ld.z);
      fx.popup(new THREE.Vector3(ld.x, ld.y + 2.6, ld.z), `LEVEL UP! Lv.${hero.lv}`, '#ffe866', camera, true);
      onMessage(`Niveau ${hero.lv} ! PV & PM restaurés`);
    }
  }

  function addCombo() {
    combo++;
    comboTimer = 3.8;
    if (combo > maxCombo) maxCombo = combo;
  }

  function damageEnemy(en, rawDmg, camera, isCrit = false) {
    if (!en.alive) return;
    addCombo();
    const comboMul = 1.0 + Math.min(0.45, combo * 0.045);
    const dmg = Math.max(1, Math.round(rawDmg * comboMul));
    en.hp -= dmg;
    en.flashT = 0.14;
    en.hitStun = en.isBoss ? 0.06 : 0.24;

    const ld = getLeader();
    const dx = en.x - ld.x, dz = en.z - ld.z;
    const dl = Math.hypot(dx, dz) || 1;
    const kb = en.isBoss ? 0.22 : 1.02;
    const [nx, nz] = clampWorldPos(en.x + (dx / dl) * kb, en.z + (dz / dl) * kb, en.radius, story.isBarrierOpen());
    en.x = nx; en.z = nz;

    audio.sfxHit(isCrit);
    if (isCrit) {
      fx.screenShake(0.24, 0.14);
      fx.hitStop(0.042);
    }
    fx.burst([en.x, en.y + 0.9, en.z], {
      count: isCrit ? 30 : 14, speedMin: 2.0, speedMax: isCrit ? 6.8 : 4.2,
      lifeMin: 0.25, lifeMax: 0.65, sizeMin: 0.12, sizeMax: 0.28,
      colorStart: isCrit ? [1.0, 0.94, 0.35] : [0.5, 0.95, 1.0],
      colorEnd: isCrit ? [1.0, 0.35, 0.1] : [1.0, 0.85, 0.4],
    });
    fx.popup(
      new THREE.Vector3(en.x, en.y + (en.isBoss ? 4.2 : 1.9), en.z),
      isCrit ? `${dmg}!` : `${dmg}`,
      isCrit ? '#ffe44d' : '#ffffff',
      camera,
      isCrit
    );

    if (en.hp <= 0) {
      en.alive = false;
      en.ent.group.visible = false;
      en.respawnT = en.isBoss ? 9999 : 26.0;
      fx.fireExplosion(en.x, en.y, en.z, en.isBoss ? 5.2 : 1.9);
      gainExp(en.expReward, en.goldReward, camera);
      if (en.isBoss && !victoryTriggered) {
        victoryTriggered = true;
        clearCrystalOrbs();
        audio.setTrack('sanctuary');
        audio.sfxVictoryFanfare();
        story.triggerEpilogue(() => onVictory(story.computeRank(maxCombo, hero.lv)));
      }
    }
  }

  function damageLeader(rawDmg, camera) {
    const ld = getLeader();
    if (ld.invulnT > 0 || ld.dodgeT > 0 || gameOver) return;
    if (ld.parryT > 0) {
      // Perfect melee parry!
      audio.sfxParry();
      audio.playVoice('yoannParry', 0.96);
      fx.parryRing(ld.x, ld.y, ld.z);
      ld.stamina = 100;
      ld.invulnT = 0.45;
      story.addParry();
      fx.popup(new THREE.Vector3(ld.x, ld.y + 2.5, ld.z), 'PARRY!', '#fff19a', camera, true);
      return;
    }
    const dmg = Math.max(1, Math.round(rawDmg));
    ld.hp = Math.max(0, ld.hp - dmg);
    ld.flashT = 0.22;
    ld.invulnT = 0.55;
    combo = 0;
    comboTimer = 0;
    story.addDamageTaken(dmg);
    audio.sfxHit(false);
    fx.screenShake(0.28, 0.16);
    fx.popup(new THREE.Vector3(ld.x, ld.y + 2.3, ld.z), `-${dmg}`, '#ff5d6c', camera, true);
    if (ld.hp <= 0) {
      const other = getFollower();
      if (other.hp > 0) {
        swapLeader(camera, true);
        onMessage(`${ld.name} blessé ! ${other.name} prend le relais.`);
      } else {
        gameOver = true;
        onMessage('KO — Défaite du duo');
        onGameOver();
      }
    }
  }

  function swapLeader(camera, forced = false) {
    const other = getFollower();
    if (!forced && other.hp <= 0) {
      onMessage(`${other.name} est KO !`);
      return false;
    }
    leaderIdx = 1 - leaderIdx;
    const ld = getLeader();
    audio.sfxSwap();
    fx.swapSwirl(ld.x, ld.y, ld.z, ld.id === 'romain' ? '#4af5e8' : '#ffd866');
    if (camera) {
      fx.popup(new THREE.Vector3(ld.x, ld.y + 2.5, ld.z), ld.name.toUpperCase(), ld.id === 'romain' ? '#5ef5eb' : '#ffe878', camera);
    }
    onMessage(`Leader actif : ${ld.name}${ld.id === 'romain' ? ' (Orbes Arcaniques)' : ' (Lame & Parade)'}`);
    return true;
  }

  function performParry() {
    const ld = getLeader();
    if (gameOver || ld.parryCd > 0) return false;
    ld.parryT = 0.34;
    ld.parryCd = 0.72;
    ld.invulnT = Math.max(ld.invulnT, 0.18);
    audio.sfxSwing(1.2);
    fx.slashArc(ld, ld.yaw, '#fff19a', 0.92);
    fx.parryShieldDome(ld.x, ld.y, ld.z);
    return true;
  }

  function performAttack(camera) {
    if (gameOver) return;
    const ld = getLeader();

    // Romain: ranged Arcane Bolts & charged 3-bolt XENO Burst!
    if (ld.id === 'romain') {
      const power = ld.stamina >= 99 ? (1.0 + ld.chargeTier * 0.55) : Math.max(0.4, ld.stamina / 100);
      const isBurst = ld.chargeTier >= 1;
      const baseDmg = (24 + hero.lv * 6) * power;
      audio.sfxArcaneBolt();
      if (isBurst) {
        audio.playVoice('fire', 0.78);
        fx.castSigil(ld.x, ld.y, ld.z, '#ffe066');
      }
      let aimA = ld.yaw;
      let bestD = 14;
      for (const en of enemies) {
        if (!en.alive) continue;
        const d = Math.hypot(en.x - ld.x, en.z - ld.z);
        if (d < bestD) { bestD = d; aimA = Math.atan2(en.x - ld.x, en.z - ld.z); }
      }
      const nBolts = isBurst ? 3 : 1;
      for (let k = 0; k < nBolts; k++) {
        const a = aimA + (k - (nBolts - 1) * 0.5) * 0.24;
        spawnProjectile(ld, ld.x + Math.sin(a) * 14, ld.z + Math.cos(a) * 14, isBurst ? '#ffe066' : '#4af5e8', 15.5, baseDmg, true, isBurst ? 0.48 : 0.38, 1.35);
      }
      ld.castT = 0.28;
      ld.stamina = Math.max(0, ld.stamina - (isBurst ? 65 : 28));
      ld.chargeT = 0; ld.chargeTier = 0; ld.lastReadyChime = false;
      ld.attackT = 0.2;
      return;
    }

    // Yoann: melee combo + alternating slash arc + charge lunge shear + Chakram boomerang
    const wp = WEAPONS[hero.weaponIdx];
    const power = ld.stamina >= 99 ? (1.0 + ld.chargeTier * 0.72) : Math.max(0.28, ld.stamina / 100);
    const isCrit = ld.chargeTier >= 1 || ld.stamina >= 99;
    const baseDmg = (24 + hero.lv * 6) * wp.dmgMul * power;
    ld.attackComboParity = 1 - ld.attackComboParity;
    ld.shear = (ld.attackComboParity ? 1 : -1) * (0.28 + ld.chargeTier * 0.14);

    audio.sfxSwing(ld.chargeTier + 1);
    if (ld.chargeTier >= 1) audio.playVoice('slash', 0.9);
    fx.slashArc(ld, ld.yaw + (ld.attackComboParity ? 0.38 : -0.38), wp.arcColor, 0.98 + ld.chargeTier * 0.36);

    if (wp.ranged) {
      spawnProjectile(ld, ld.x + Math.sin(ld.yaw) * 11, ld.z + Math.cos(ld.yaw) * 11, wp.arcColor, 14.5, baseDmg * 0.85, true, 0.52, 0.85);
    }

    const atkPos = [ld.x + Math.sin(ld.yaw) * (wp.range * 0.52), ld.y + 1.0, ld.z + Math.cos(ld.yaw) * (wp.range * 0.52)];
    const atkPose = [1, 0, 0, 0, atkPos[0], atkPos[1], atkPos[2]];
    const atkHb = { type: 'sphere', radius: wp.range * 0.65 + ld.chargeTier * 0.48 };

    for (const en of enemies) {
      if (!en.alive) continue;
      if (testHitboxPair(atkHb, atkPose, en.hb, [1, 0, 0, 0, en.x, en.y + 0.9, en.z]).hit) {
        damageEnemy(en, baseDmg * (0.9 + Math.random() * 0.25), camera, isCrit);
      }
    }

    // Also allow meleeing destructible Crystal Orbs!
    for (const orb of crystalOrbs) {
      if (!orb.alive) continue;
      if (testHitboxPair(atkHb, atkPose, orb.hb, [1, 0, 0, 0, orb.x, orb.y, orb.z]).hit) {
        damageOrb(orb, baseDmg, camera);
      }
    }

    // Slash flowering bushes for Candy / Walnut / Gold
    for (const bs of world.bushes) {
      if (!bs.alive) continue;
      if (Math.hypot(bs.x - atkPos[0], bs.z - atkPos[2]) < atkHb.radius + bs.radius) {
        bs.alive = false;
        bs.mesh.visible = false;
        bs.respawnT = 22;
        fx.burst([bs.x, bs.y, bs.z], {
          count: 16, colorStart: [0.35, 0.95, 0.35], colorEnd: [0.85, 0.95, 0.3],
          speedMin: 1.5, speedMax: 4.5, lifeMin: 0.35, lifeMax: 0.8, sizeMin: 0.14, sizeMax: 0.26,
        });
        const r = Math.random();
        if (r < 0.32) { hero.candy++; fx.popup(new THREE.Vector3(bs.x, bs.y + 0.9, bs.z), '+1 Bonbon', '#ff8ec8', camera); }
        else if (r < 0.55) { hero.walnut++; fx.popup(new THREE.Vector3(bs.x, bs.y + 0.9, bs.z), '+1 Noix Fée', '#9ee8ff', camera); }
        else { hero.gold += 10; fx.popup(new THREE.Vector3(bs.x, bs.y + 0.9, bs.z), '+10 G', '#ffe066', camera); }
      }
    }

    ld.stamina = 0;
    ld.chargeT = 0;
    ld.chargeTier = 0;
    ld.lastReadyChime = false;
    ld.attackT = 0.24;
  }

  function damageOrb(orb, dmg, camera) {
    orb.hp -= dmg;
    fx.burst([orb.x, orb.y, orb.z], { count: 16, colorStart: [0.4, 1.0, 0.78], colorEnd: [1.0, 0.95, 0.45] });
    if (orb.hp <= 0) {
      orb.alive = false;
      orb.mesh.visible = false;
      fx.crystalNova(orb.x, orb.y - 0.8, orb.z, '#5ef5e8');
      onOrbDestroyed();
      if (boss && boss.alive) {
        damageEnemy(boss, 95, camera, true);
        onMessage('Cristal détruit ! Vespera subit le contrecoup !');
      }
    }
  }

  function castSpell(id, camera) {
    if (gameOver) return false;
    const ld = getLeader();
    if (id === 'candy') {
      if (hero.candy <= 0) { onMessage('Plus de Bonbon ! Coupez des buissons.'); return false; }
      hero.candy--;
      const amt = Math.round(ld.maxHp * 0.65);
      ld.hp = Math.min(ld.maxHp, ld.hp + amt);
      audio.sfxHeal();
      fx.healColumn(ld.x, ld.y, ld.z);
      fx.popup(new THREE.Vector3(ld.x, ld.y + 2.5, ld.z), `+${amt} HP`, '#7dffb2', camera, true);
      return true;
    }
    if (id === 'walnut') {
      if (hero.walnut <= 0) { onMessage('Plus de Noix Fée !'); return false; }
      hero.walnut--;
      const hmp = Math.round(hero.maxMp * 0.55);
      const mmp = Math.round(mage.maxMp * 0.55);
      hero.mp = Math.min(hero.maxMp, hero.mp + hmp);
      mage.mp = Math.min(mage.maxMp, mage.mp + mmp);
      audio.sfxHeal();
      fx.popup(new THREE.Vector3(ld.x, ld.y + 2.5, ld.z), `+${mmp} MP`, '#8be9ff', camera, true);
      return true;
    }
    if (id === 'weapon') {
      hero.weaponIdx = (hero.weaponIdx + 1) % WEAPONS.length;
      audio.sfxRingSelect();
      onMessage(`Arme équipée : ${WEAPONS[hero.weaponIdx].name}`);
      return true;
    }

    let target = null, bestD = 18;
    for (const en of enemies) {
      if (!en.alive) continue;
      const d = Math.hypot(en.x - ld.x, en.z - ld.z);
      if (d < bestD) { bestD = d; target = en; }
    }
    const tx = target ? target.x : ld.x + Math.sin(ld.yaw) * 4.5;
    const tz = target ? target.z : ld.z + Math.cos(ld.yaw) * 4.5;
    const ty = getWalkHeight(tx, tz);

    if (id === 'heal') {
      if (mage.mp < 10) { onMessage('PM insuffisants pour Cure Water (10 PM)'); return false; }
      mage.mp -= 10; mage.castT = 0.6;
      const amt = 90 + hero.lv * 18;
      hero.hp = Math.min(hero.maxHp, hero.hp + amt);
      mage.hp = Math.min(mage.maxHp, mage.hp + amt);
      audio.playVoice('heal', 0.92);
      audio.sfxHeal();
      fx.castSigil(mage.x, mage.y, mage.z, '#46f5e6');
      fx.healColumn(hero.x, hero.y, hero.z);
      fx.healColumn(mage.x, mage.y, mage.z);
      fx.popup(new THREE.Vector3(ld.x, ld.y + 2.6, ld.z), `+${amt} HP`, '#46f5e6', camera, true);
      return true;
    }
    if (id === 'fire') {
      if (mage.mp < 12) { onMessage('PM insuffisants pour Exploder (12 PM)'); return false; }
      mage.mp -= 12; mage.castT = 0.6;
      audio.playVoice('fire', 0.92);
      audio.sfxFire();
      fx.castSigil(mage.x, mage.y, mage.z, '#ff7b38');
      fx.fireExplosion(tx, ty, tz, 3.8);
      for (const en of enemies) {
        if (!en.alive) continue;
        if (Math.hypot(en.x - tx, en.z - tz) < 4.4 + en.radius) damageEnemy(en, 92 + hero.lv * 18, camera, true);
      }
      return true;
    }
    if (id === 'wind') {
      if (mage.mp < 14) { onMessage('PM insuffisants pour Cyclone (14 PM)'); return false; }
      mage.mp -= 14; mage.castT = 0.6;
      audio.sfxWind();
      fx.castSigil(mage.x, mage.y, mage.z, '#45f08f');
      fx.windCyclone(tx, ty, tz);
      for (const en of enemies) {
        if (!en.alive) continue;
        if (Math.hypot(en.x - tx, en.z - tz) < 5.0 + en.radius) damageEnemy(en, 82 + hero.lv * 16, camera, true);
      }
      return true;
    }
    if (id === 'lucent') {
      if (mage.mp < 20) { onMessage('PM insuffisants pour Lucent Beam (20 PM)'); return false; }
      mage.mp -= 20; mage.castT = 0.75;
      audio.playVoice('lucent', 0.95);
      audio.sfxLucent();
      fx.castSigil(mage.x, mage.y, mage.z, '#ffe46b');
      fx.lucentBeam(tx, ty, tz);
      for (const en of enemies) {
        if (!en.alive) continue;
        if (Math.hypot(en.x - tx, en.z - tz) < 5.2 + en.radius) damageEnemy(en, 145 + hero.lv * 28, camera, true);
      }
      return true;
    }
    return false;
  }

  function igniteSeal(idx) {
    const s = world.seals[idx];
    if (!s || s.active) return false;
    world.setSealActive(idx, true);
    audio.sfxSealActivate();
    fx.sealBeam(s.x, s.y, s.z, '#48f5e6');
    const ok = story.activateSeal(idx);
    if (story.isBarrierOpen()) {
      world.setBarrierOpen(true);
      audio.sfxBarrierShatter();
      fx.barrierShatter(0, 1.4, -11.35);
    }
    return ok;
  }

  function interact(camera) {
    const ld = getLeader();
    // 1. Maître Alric NPC
    if (Math.hypot(ld.x - world.elderPos.x, ld.z - world.elderPos.z) < 3.4) {
      story.talkElder();
      return true;
    }
    // 1b. Ancient Lore Stele
    if (world.stelePos && Math.hypot(ld.x - world.stelePos.x, ld.z - world.stelePos.z) < 3.2) {
      audio.sfxStele();
      fx.burst([world.stelePos.x, getWalkHeight(world.stelePos.x, world.stelePos.z) + 1.5, world.stelePos.z], {
        count: 26, direction: [0, 1, 0], spread: 0.85, speedMin: 1.4, speedMax: 3.6,
        colorStart: [0.35, 1.0, 0.96], colorEnd: [1.0, 0.94, 0.52], sizeMin: 0.12, sizeMax: 0.24,
      });
      story.readLoreStele();
      return true;
    }
    // 2. Runic Seal Pillars
    for (let i = 0; i < world.seals.length; i++) {
      const s = world.seals[i];
      if (!s.active && Math.hypot(ld.x - s.x, ld.z - s.z) < 3.5) {
        igniteSeal(i);
        return true;
      }
    }
    // 3. Mana Shrine heal station
    if (Math.hypot(ld.x - world.shrinePos.x, ld.z - world.shrinePos.z) < 3.6) {
      hero.hp = hero.maxHp; hero.mp = hero.maxMp;
      mage.hp = mage.maxHp; mage.mp = mage.maxMp;
      audio.sfxHeal();
      fx.healColumn(ld.x, ld.y, ld.z);
      fx.popup(new THREE.Vector3(ld.x, ld.y + 2.6, ld.z), 'RESTAURÉ 100%', '#46f5e6', camera, true);
      onMessage('Pierre Mana : Équipe entièrement soignée !');
      return true;
    }
    // 4. Painted Treasure Chest
    if (Math.hypot(ld.x - world.chestPos.x, ld.z - world.chestPos.z) < 3.4 && !world.chestOpened) {
      world.setChestOpened(true);
      hero.unlockedAll = true;
      hero.candy += 3;
      hero.walnut += 3;
      hero.gold += 250;
      audio.sfxChest();
      fx.burst([world.chestPos.x, getWalkHeight(world.chestPos.x, world.chestPos.z) + 0.8, world.chestPos.z], {
        count: 42, direction: [0, 1, 0], spread: 0.9, speedMin: 2.0, speedMax: 5.8,
        colorStart: [1.0, 0.95, 0.4], colorEnd: [0.4, 1.0, 0.9], sizeMin: 0.16, sizeMax: 0.34,
      });
      onMessage('Coffre ouvert : +3 Bonbons, +3 Noix Fée, +250 G !');
      onChestOpened();
      return true;
    }
    return false;
  }

  function teleportZone(zone) {
    pendingHazards.length = 0;
    clearProjectiles();
    if (zone === 'village' || zone === 'meadow') {
      hero.x = 0; hero.z = 25.0; mage.x = -2.1; mage.z = 25.6;
    } else if (zone === 'bridge') {
      hero.x = 0; hero.z = 12.8; mage.x = -1.7; mage.z = 14.0;
    } else if (zone === 'ruins') {
      hero.x = 0; hero.z = 2.6; mage.x = -2.2; mage.z = 3.8;
    } else if (zone === 'boss') {
      world.setSealActive(0, true);
      world.setSealActive(1, true);
      world.setBarrierOpen(true);
      story.state.seals = [true, true];
      story.state.barrierBroken = true;
      story.state.act = 3;
      hero.x = 0.5; hero.z = -16.8; mage.x = -2.5; mage.z = -16.6;
      audio.setTrack('boss');
    }
    hero.y = getWalkHeight(hero.x, hero.z);
    mage.y = getWalkHeight(mage.x, mage.z);
  }

  function reviveCheckpoint() {
    gameOver = false;
    pendingHazards.length = 0;
    clearProjectiles();
    fx.clearAll();
    hero.hp = hero.maxHp; hero.mp = hero.maxMp; hero.stamina = 100; hero.chargeT = 0; hero.chargeTier = 0; hero.invulnT = 1.6;
    mage.hp = mage.maxHp; mage.mp = mage.maxMp; mage.stamina = 100; mage.chargeT = 0; mage.chargeTier = 0; mage.invulnT = 1.6;
    const ld = getLeader();
    if (ld.z < -11.5 && boss && boss.alive) {
      boss.hp = boss.maxHp;
      boss.enraged = false;
      vesperaHalo.visible = false;
      clearCrystalOrbs();
      hero.x = 0.5; hero.z = -15.8; mage.x = -2.5; mage.z = -15.8;
      hero.y = getWalkHeight(hero.x, hero.z);
      mage.y = getWalkHeight(mage.x, mage.z);
    }
    onMessage('Duo restauré ! En garde !');
  }

  function restart() {
    leaderIdx = 0;
    combo = 0; maxCombo = 0; comboTimer = 0;
    hero.lv = 1; hero.exp = 0; hero.expNext = 80; hero.gold = 0;
    hero.candy = 3; hero.walnut = 2; hero.weaponIdx = 0; hero.unlockedAll = false;
    hero.maxHp = 190; hero.hp = 190; hero.maxMp = 60; hero.mp = 60;
    hero.stamina = 100; hero.chargeT = 0; hero.chargeTier = 0; hero.charging = false; hero.shear = 0;
    mage.maxHp = 150; mage.hp = 150; mage.maxMp = 90; mage.mp = 90;
    mage.stamina = 100; mage.chargeT = 0; mage.chargeTier = 0; mage.charging = false; mage.shear = 0;
    gameOver = false; victoryTriggered = false;
    pendingHazards.length = 0;
    clearProjectiles();
    clearCrystalOrbs();
    fx.clearAll();
    vesperaHalo.visible = false;
    world.setSealActive(0, false);
    world.setSealActive(1, false);
    world.setBarrierOpen(false);
    world.setSanctuaryPurified?.(false);
    world.setChestOpened(false);
    story.reset();
    audio.setTrack('sanctuary');
    teleportZone('village');
    for (const en of enemies) {
      en.alive = true; en.hp = en.maxHp; en.x = en.homeX; en.z = en.homeZ;
      en.y = getWalkHeight(en.x, en.z); en.enraged = false; en.state = 'idle'; en.hitStun = 0; en.flashT = 0;
      en.ent.group.visible = true;
    }
  }

  function getPromptInfo(isTouch = false) {
    const ld = getLeader();
    if (Math.hypot(ld.x - world.elderPos.x, ld.z - world.elderPos.z) < 3.4) {
      return { label: isTouch ? 'Parler à Maître Alric' : '[E] Parler à Maître Alric', shortTag: 'ALRIC' };
    }
    if (world.stelePos && Math.hypot(ld.x - world.stelePos.x, ld.z - world.stelePos.z) < 3.2) {
      return { label: isTouch ? 'Lire la Stèle des Anciens' : '[E] Lire la Stèle des Anciens', shortTag: 'STÈLE' };
    }
    for (let i = 0; i < world.seals.length; i++) {
      const s = world.seals[i];
      if (!s.active && Math.hypot(ld.x - s.x, ld.z - s.z) < 3.5) {
        return { label: isTouch ? `Activer ${s.label}` : `[E] Activer ${s.label}`, shortTag: 'SCEAU' };
      }
    }
    if (Math.hypot(ld.x - world.shrinePos.x, ld.z - world.shrinePos.z) < 3.6) {
      return { label: isTouch ? 'Pierre Mana · Soigner 100%' : '[E] Pierre Mana · Soigner 100%', shortTag: 'SOIN' };
    }
    if (!world.chestOpened && Math.hypot(ld.x - world.chestPos.x, ld.z - world.chestPos.z) < 3.4) {
      return { label: isTouch ? 'Ouvrir le coffre' : '[E] Ouvrir le coffre', shortTag: 'COFFRE' };
    }
    return null;
  }

  return {
    hero, mage, party, enemies, boss, projectiles, crystalOrbs, pendingHazards,
    getLeader,
    getLeaderIdx: () => leaderIdx,
    getCombo: () => ({ combo, maxCombo, timer: comboTimer }),
    swapLeader,
    performParry,
    activateSeal: igniteSeal,
    setCallbacks({ message, victory, bossEnter, bossPhase2, orbDestroyed, chestOpened, onGameOver: goCb }) {
      if (message) onMessage = message;
      if (victory) onVictory = victory;
      if (bossEnter) onBossEnter = bossEnter;
      if (bossPhase2) onBossPhase2 = bossPhase2;
      if (orbDestroyed) onOrbDestroyed = orbDestroyed;
      if (chestOpened) onChestOpened = chestOpened;
      if (goCb) onGameOver = goCb;
    },
    setSSS(on) {
      sssEnabled = Boolean(on);
      const mul = sssEnabled ? 1.0 : 0.0;
      heroEnt.mat.uniforms.uSssStrength.value = 0.48 * mul;
      mageEnt.mat.uniforms.uSssStrength.value = 0.52 * mul;
      for (const en of enemies) {
        const base = en.isBoss ? 0.68 : en.type === 'golem' ? 0.45 : 0.58;
        en.ent.mat.uniforms.uSssStrength.value = base * mul;
      }
    },
    setHitboxes(on) { hitboxGroup.visible = Boolean(on); },
    isGameOver: () => gameOver,
    setGameOverDemo() { gameOver = true; onGameOver(); },
    isVictory: () => victoryTriggered,
    teleportZone,
    performAttack,
    castSpell,
    interact,
    reviveCheckpoint,
    restart,
    queueTestHazard(radius = 3.5, delay = 0.55, dmg = 28) {
      const ld = getLeader();
      pendingHazards.push({ t: delay, x: ld.x, y: ld.y, z: ld.z, radius, dmg, isGolem: false });
      fx.dangerRing(ld.x, ld.y, ld.z, radius, delay, '#ff3355');
    },
    getPromptInfo,
    getPrompt(isTouch = false) {
      const info = getPromptInfo(isTouch);
      return info ? info.label : '';
    },
    update(t, dt, moveX, moveZ, holdAtk, dodgePressed, parryPressed, camera, combatActive = true) {
      if (comboTimer > 0) {
        comboTimer -= dt;
        if (comboTimer <= 0) combo = 0;
      }

      const ld = getLeader();
      const fl = getFollower();
      const barrierOpen = story.isBarrierOpen();

      // Active leader stamina regeneration & charge tiers
      const stamRate = ld.id === 'romain' ? 88 : 78;
      if (ld.stamina < 100) {
        ld.stamina = Math.min(100, ld.stamina + dt * stamRate);
        if (ld.stamina >= 100 && !ld.lastReadyChime) {
          ld.lastReadyChime = true;
          audio.sfxStaminaReady();
        }
      }
      if (holdAtk && ld.stamina >= 99 && !gameOver) {
        ld.charging = true;
        ld.chargeT += dt;
        const newTier = ld.chargeT >= 1.65 ? 3 : ld.chargeT >= 1.0 ? 2 : ld.chargeT >= 0.42 ? 1 : 0;
        if (newTier > ld.chargeTier) {
          ld.chargeTier = newTier;
          audio.sfxChargeTier(newTier);
          fx.burst([ld.x, ld.y + 0.9, ld.z], {
            count: 20, colorStart: [1.0, 0.95, 0.4], colorEnd: [0.3, 0.95, 1.0],
            speedMin: 1.8, speedMax: 4.5, lifeMin: 0.3, lifeMax: 0.65, sizeMin: 0.14, sizeMax: 0.28,
          });
        }
      } else if (ld.charging) {
        ld.charging = false;
        performAttack(camera);
      }

      for (const p of party) {
        if (p.invulnT > 0) p.invulnT -= dt;
        if (p.flashT > 0) p.flashT -= dt;
        if (p.attackT > 0) p.attackT -= dt;
        if (p.dodgeT > 0) p.dodgeT -= dt;
        if (p.parryT > 0) p.parryT -= dt;
        if (p.parryCd > 0) p.parryCd -= dt;
        if (p.castT > 0) p.castT -= dt;
        p.shear *= Math.pow(0.015, dt);
      }

      if (parryPressed && !gameOver) performParry();

      if (dodgePressed && ld.dodgeT <= 0 && !gameOver) {
        ld.dodgeT = 0.28;
        ld.dashTrailAcc = 0;
        ld.shear = (ld.flip ? -1 : 1) * 0.34;
        audio.sfxDodge();
        fx.burst([ld.x, ld.y + 0.3, ld.z], {
          count: 14, colorStart: ld.id === 'romain' ? [0.35, 0.98, 1.0] : [0.95, 0.95, 0.85],
          colorEnd: [0.6, 0.9, 0.8], speedMin: 1.0, speedMax: 3.0, lifeMin: 0.25, lifeMax: 0.5, sizeMin: 0.16, sizeMax: 0.28,
        });
      }

      if (ld.dodgeT > 0) {
        ld.dashTrailAcc += dt;
        if (ld.dashTrailAcc >= 0.065) {
          ld.dashTrailAcc = 0;
          fx.dashAfterimage(ld.x, ld.y, ld.z, ld.id === 'romain' ? '#4af5e8' : '#ffe878');
        }
      }

      // Leader movement + surface-aware footsteps & dust
      const baseSpeed = ld.id === 'romain' ? 8.1 : 7.6;
      const speed = ld.dodgeT > 0 ? 15.8 : ld.charging ? 3.8 : baseSpeed;
      const mLen = Math.hypot(moveX, moveZ);
      const isMoving = !gameOver && mLen > 0.05;
      if (isMoving) {
        const nx = moveX / Math.max(1, mLen);
        const nz = moveZ / Math.max(1, mLen);
        const [cx, cz] = clampWorldPos(ld.x + nx * speed * dt, ld.z + nz * speed * dt, 0.65, barrierOpen);
        ld.x = cx; ld.z = cz;
        ld.yaw = Math.atan2(nx, nz);
        if (Math.abs(nx) > 0.12) {
          ld.flip = ld.defaultFacesRight ? (nx < 0 ? 1 : 0) : (nx > 0 ? 1 : 0);
        }
        ld.hopY = Math.abs(Math.sin(t * 13.0)) * 0.18;
        ld.leanZ = -nx * 0.09;
        ld.stepAcc += dt;
        if (ld.stepAcc >= (ld.dodgeT > 0 ? 0.12 : 0.28) && combatActive) {
          ld.stepAcc = 0;
          const surf = getSurfaceType(ld.x, ld.z);
          fx.footDust(ld.x, ld.y, ld.z, surf);
          audio.sfxStep(surf);
        }
      } else {
        ld.hopY *= 0.78;
        ld.leanZ *= 0.82;
        ld.stepAcc = 0.2;
      }
      ld.y = getWalkHeight(ld.x, ld.z);

      // Boss arena entry triggers pre-boss confrontation + boss OST crossfade
      if (combatActive && barrierOpen && ld.z < -12.3 && boss && boss.alive && !story.state.bossIntroPlayed && !gameOver) {
        audio.setTrack('boss');
        onBossEnter();
        story.triggerBossIntro();
      }

      // Companion follow AI + smart support
      const targetFx = ld.x - Math.sin(ld.yaw) * 2.2 + (ld.id === 'romain' ? 1.3 : -1.3);
      const targetFz = ld.z - Math.cos(ld.yaw) * 2.2 + 0.9;
      const dfx = targetFx - fl.x, dfz = targetFz - fl.z;
      const dfDist = Math.hypot(dfx, dfz);
      if (dfDist > 0.4) {
        const ms = Math.min(7.5, dfDist * 2.6);
        const [cfx, cfz] = clampWorldPos(fl.x + (dfx / dfDist) * ms * dt, fl.z + (dfz / dfDist) * ms * dt, 0.55, barrierOpen);
        fl.x = cfx; fl.z = cfz;
        if (Math.abs(dfx) > 0.1) {
          fl.flip = fl.defaultFacesRight ? (dfx < 0 ? 1 : 0) : (dfx > 0 ? 1 : 0);
        }
      }
      fl.y = getWalkHeight(fl.x, fl.z);

      // Mana regen (faster when Romain is active!)
      mage.mp = Math.min(mage.maxMp, mage.mp + dt * (ld.id === 'romain' ? 5.8 : 2.6));
      if (mage.healCd > 0) mage.healCd -= dt;

      // Auto-heal leader below 45% HP (only during active combat)
      if (combatActive && !gameOver && ld.hp < ld.maxHp * 0.45 && mage.mp >= 10 && mage.healCd <= 0) {
        mage.healCd = 8.5;
        castSpell('heal', camera);
      }
      // Companion auto-attack nearest enemy (paused during title/dialogue/ring)
      fl.aiCd -= dt;
      if (combatActive && fl.aiCd <= 0 && !gameOver) {
        let best = null, bd = 11.5;
        for (const en of enemies) {
          if (!en.alive) continue;
          const d = Math.hypot(en.x - fl.x, en.z - fl.z);
          if (d < bd) { bd = d; best = en; }
        }
        if (best) {
          fl.aiCd = fl.id === 'romain' ? 2.4 : 2.1;
          fl.castT = 0.35;
          spawnProjectile(fl, best.x, best.z, fl.id === 'romain' ? '#4af5e8' : '#ffd866', 11.8, 16 + hero.lv * 4, true, 0.36, 1.4);
        } else {
          fl.aiCd = 0.5;
        }
      }

      // Tick deterministic dt-based pending AoE hazards (PAUSES cleanly during Ring Command & dialogue!)
      if (combatActive && !gameOver) {
        for (let i = pendingHazards.length - 1; i >= 0; i--) {
          const hz = pendingHazards[i];
          if (hz.owner && !hz.owner.alive) {
            pendingHazards.splice(i, 1);
            continue;
          }
          hz.t -= dt;
          if (hz.t <= 0) {
            if (hz.isGolem) fx.golemStompWave(hz.x, hz.y, hz.z);
            else fx.fireExplosion(hz.x, hz.y, hz.z, Math.max(2.4, hz.radius * 0.85));
            const cur = getLeader();
            if (Math.hypot(cur.x - hz.x, cur.z - hz.z) < hz.radius) damageLeader(hz.dmg, camera);
            pendingHazards.splice(i, 1);
          }
        }
      }

      // Enemies & 2-phase Boss Vespera AI
      for (const en of enemies) {
        if (!en.alive) {
          en.respawnT -= dt;
          if (!en.isBoss && en.respawnT <= 0) {
            en.alive = true; en.hp = en.maxHp;
            en.x = en.homeX; en.z = en.homeZ;
            en.y = getWalkHeight(en.x, en.z);
            en.ent.group.visible = true;
          }
          continue;
        }
        if (en.flashT > 0) en.flashT -= dt;
        if (en.hitStun > 0) { en.hitStun -= dt; continue; }
        if (en.atkCd > 0) en.atkCd -= dt;

        const dx = ld.x - en.x, dz = ld.z - en.z;
        const dist = Math.hypot(dx, dz);
        const aggroR = en.isBoss ? 14.5 : en.type === 'golem' ? 10.0 : 8.5;

        // Boss Phase 2 Enraged transition at < 55% HP!
        if (combatActive && en.isBoss && !en.enraged && en.hp < en.maxHp * 0.55) {
          en.enraged = true;
          vesperaHalo.visible = true;
          fx.crystalNova(en.x, en.y, en.z, '#ff4d7a');
          spawnCrystalOrbs();
          onMessage('Phase 2 ! Vespera invoque des Cristaux — brisez-les !');
          onBossPhase2();
        }

        if (combatActive && dist < aggroR && !gameOver) {
          en.flip = dx > 0 ? 1 : 0;
          if (en.isBoss) {
            if (dist > 3.6) {
              const spd = en.enraged ? 4.9 : 3.5;
              const [cx, cz] = clampWorldPos(en.x + (dx / dist) * spd * dt, en.z + (dz / dist) * spd * dt, en.radius, true);
              en.x = cx; en.z = Math.min(cz, -13.8);
            }
            if (en.atkCd <= 0) {
              en.atkCd = en.enraged ? 1.95 : 2.85;
              if (Math.random() < 0.55) {
                const count = en.enraged ? 6 : 4;
                const baseA = Math.atan2(dx, dz);
                for (let k = 0; k < count; k++) {
                  const a = baseA + (k - (count - 1) * 0.5) * (en.enraged ? 0.34 : 0.28);
                  spawnProjectile(en, en.x + Math.sin(a) * 14, en.z + Math.cos(a) * 14, en.enraged ? '#ff5c8a' : '#5dff9e', en.enraged ? 10.8 : 8.2, 22, false, 0.55, 1.9);
                }
                fx.dangerRing(en.x, en.y, en.z, 4.0, 0.55, '#ff3355');
              } else {
                const spots = en.enraged ? [[ld.x, ld.z], [ld.x + 2.8, ld.z - 2.0]] : [[ld.x, ld.z]];
                spots.forEach(([sx, sz]) => {
                  const sy = getWalkHeight(sx, sz);
                  fx.dangerRing(sx, sy, sz, 3.1, 0.72, '#ff3355');
                  pendingHazards.push({ t: 0.72, x: sx, y: sy, z: sz, radius: 3.1, dmg: 28, isGolem: false, owner: en });
                });
              }
            }
          } else {
            const stopD = en.type === 'golem' ? 2.3 : 1.3;
            const spd = en.type === 'golem' ? 2.4 : 3.2;
            if (dist > stopD) {
              const [cx, cz] = clampWorldPos(en.x + (dx / dist) * spd * dt, en.z + (dz / dist) * spd * dt, en.radius, barrierOpen);
              en.x = cx; en.z = cz;
            } else if (en.atkCd <= 0) {
              en.atkCd = en.type === 'golem' ? 2.4 : 1.8;
              if (en.type === 'golem') {
                const sx = en.x, sz = en.z, sy = en.y;
                fx.dangerRing(sx, sy, sz, 3.1, 0.65, '#ff5533');
                pendingHazards.push({ t: 0.65, x: sx, y: sy, z: sz, radius: 3.1, dmg: 20, isGolem: true, owner: en });
              } else {
                damageLeader(10, camera);
              }
            }
          }
        } else {
          en.stateT -= dt;
          if (en.stateT <= 0) {
            en.stateT = 1.6 + Math.random() * 2.2;
            en.patrolAng = Math.random() * Math.PI * 2;
          }
          const tx = en.homeX + Math.cos(en.patrolAng || 0) * 1.6;
          const tz = en.homeZ + Math.sin(en.patrolAng || 0) * 1.6;
          const pdx = tx - en.x, pdz = tz - en.z;
          const pd = Math.hypot(pdx, pdz);
          if (pd > 0.2) {
            const [cx, cz] = clampWorldPos(en.x + (pdx / pd) * 1.1 * dt, en.z + (pdz / pd) * 1.1 * dt, en.radius, en.isBoss ? true : barrierOpen);
            en.x = cx; en.z = en.isBoss ? Math.min(cz, -13.8) : cz;
            en.flip = pdx > 0 ? 1 : 0;
          }
        }
        en.y = getWalkHeight(en.x, en.z);
      }

      // Animate floating Crystal Orbs & Vespera Phase 2 Storm Halo
      for (const orb of crystalOrbs) {
        if (!orb.alive) continue;
        orb.mesh.rotation.y += dt * 2.4;
        orb.mesh.position.y = orb.y + Math.sin(t * 3.2 + orb.x) * 0.22;
      }
      if (vesperaHalo.visible) {
        vhOuter.rotation.z = t * 1.1;
        vhInner.rotation.y = -t * 1.9;
        vhInner.rotation.x = 0.55 + Math.sin(t * 2.2) * 0.25;
      }

      // Animate Romain's 2 orbiting 3D XENO Arcane Orbs
      const orbSpin = mage.castT > 0 || mage.chargeTier > 0 ? 5.6 : 2.1;
      const orbRad = mage.castT > 0 || mage.chargeTier > 0 ? 1.12 : 0.88;
      romainOrbitGroup.rotation.y += dt * orbSpin;
      orbitOrbs.forEach((o, i) => {
        const a = i * Math.PI;
        o.position.set(Math.cos(a) * orbRad, Math.sin(t * 3.4 + a) * 0.16, Math.sin(a) * orbRad);
        o.rotation.y += dt * 3.5;
        const sc = mage.castT > 0 || mage.chargeTier > 0 ? 1.38 : 1.0;
        o.scale.setScalar(sc);
      });

      // Projectiles update + Perfect Parry reflection + SE(3) hitbox checks
      for (let i = projectiles.length - 1; i >= 0; i--) {
        const pr = projectiles[i];
        pr.age += dt;
        pr.x += pr.vx * dt;
        pr.z += pr.vz * dt;
        pr.y = getWalkHeight(pr.x, pr.z) + 1.05;
        pr.mesh.position.set(pr.x, pr.y, pr.z);
        pr.mesh.rotation.y += 10 * dt;
        let hit = false;
        const pPose = [1, 0, 0, 0, pr.x, pr.y, pr.z];
        if (pr.friendly) {
          for (const en of enemies) {
            if (!en.alive) continue;
            if (testHitboxPair(pr.hb, pPose, en.hb, [1, 0, 0, 0, en.x, en.y + 0.9, en.z]).hit) {
              damageEnemy(en, pr.dmg, camera, false);
              hit = true;
              break;
            }
          }
          if (!hit) {
            for (const orb of crystalOrbs) {
              if (!orb.alive) continue;
              if (testHitboxPair(pr.hb, pPose, orb.hb, [1, 0, 0, 0, orb.x, orb.y, orb.z]).hit) {
                damageOrb(orb, pr.dmg, camera);
                hit = true;
                break;
              }
            }
          }
        } else if (testHitboxPair(pr.hb, pPose, ld.hb, [1, 0, 0, 0, ld.x, ld.y + 0.9, ld.z]).hit) {
          if (ld.parryT > 0) {
            pr.friendly = true;
            pr.vx = -pr.vx * 1.45;
            pr.vz = -pr.vz * 1.45;
            pr.dmg = Math.round(pr.dmg * 2.2);
            pr.age = 0;
            pr.mesh.material.color.set('#ffe866');
            ld.stamina = 100;
            ld.invulnT = 0.35;
            story.addParry();
            audio.sfxParry();
            audio.playVoice('yoannParry', 0.96);
            fx.parryRing(ld.x, ld.y, ld.z);
            fx.popup(new THREE.Vector3(ld.x, ld.y + 2.5, ld.z), 'PARRY!', '#fff19a', camera, true);
          } else {
            damageLeader(pr.dmg, camera);
            hit = true;
          }
        }
        if (hit || pr.age >= pr.life) {
          entityGroup.remove(pr.mesh);
          pr.mesh.geometry.dispose();
          pr.mesh.material.dispose();
          projectiles.splice(i, 1);
        }
      }

      // Batched LOCAL SE(3) pose evaluation via certified vaektor.wasm
      let count = 0;
      const pushLocalTwist = (hop, yaw, lean) => {
        const o = count * 6;
        batchTwists[o] = 0; batchTwists[o + 1] = hop; batchTwists[o + 2] = 0;
        batchTwists[o + 3] = 0; batchTwists[o + 4] = yaw; batchTwists[o + 5] = lean;
        count++;
      };
      const camYaw = camera ? Math.atan2(camera.position.x - ld.x, camera.position.z - ld.z) : 0;
      pushLocalTwist(leaderIdx === 0 ? hero.hopY : Math.sin(t * 2.8) * 0.05, camYaw * 0.25, hero.leanZ);
      pushLocalTwist(leaderIdx === 1 ? mage.hopY : Math.sin(t * 2.8 + 1.0) * 0.08, camYaw * 0.25, mage.castT > 0 ? 0.06 : mage.leanZ);
      const aliveEnemies = enemies.filter((e) => e.alive);
      for (const en of aliveEnemies) {
        const hop = en.type === 'rabite' ? Math.abs(Math.sin(t * 5.2 + en.hopPhase)) * 0.26
          : en.isBoss ? Math.sin(t * 2.0) * 0.2 : 0;
        const yaw = camera ? Math.atan2(camera.position.x - en.x, camera.position.z - en.z) * 0.22 : 0;
        pushLocalTwist(hop, yaw, en.flashT > 0 ? 0.14 : 0);
      }
      batchExp(batchTwists, count, batchPoses);

      const applyIdx = (ent, idx, wx, wy, wz) => {
        const p = idx * 7;
        ent.group.position.set(wx + batchPoses[p + 4], wy + batchPoses[p + 5], wz + batchPoses[p + 6]);
        ent.mesh.quaternion.set(batchPoses[p + 1], batchPoses[p + 2], batchPoses[p + 3], batchPoses[p]);
      };
      applyIdx(heroEnt, 0, hero.x, hero.y, hero.z);
      const hRunSq = (leaderIdx === 0 && isMoving) ? Math.sin(t * 26.0) * 0.055 : 0;
      const hAtkSq = hero.attackT > 0 ? 0.09 : 0;
      heroEnt.mat.uniforms.uTime.value = t;
      heroEnt.mat.uniforms.uFlip.value = hero.flip;
      heroEnt.mat.uniforms.uSquash.value.set(1.0 + hRunSq + hAtkSq, 1.0 - hRunSq - hAtkSq * 0.65);
      heroEnt.mat.uniforms.uShear.value = hero.shear;
      heroEnt.mat.uniforms.uFloatY.value = hero.dodgeT > 0 ? 0.18 : 0.0;
      heroEnt.mat.uniforms.uFlash.value = hero.flashT > 0 ? 0.75 : 0;
      heroEnt.mat.uniforms.uAuraStrength.value = hero.parryT > 0 ? 0.95 : hero.chargeTier > 0 ? (0.45 + hero.chargeTier * 0.32) : hero.attackT > 0 ? 0.35 : 0;
      heroEnt.mat.uniforms.uAuraColor.value.set(
        hero.parryT > 0 ? '#fff19a' : hero.chargeTier >= 3 ? '#ff9d2b' : hero.chargeTier >= 2 ? '#ffe44d' : '#5ef2ff'
      );

      applyIdx(mageEnt, 1, mage.x, mage.y, mage.z);
      const mRunSq = (leaderIdx === 1 && isMoving) ? Math.sin(t * 26.0) * 0.045 : 0;
      mageEnt.mat.uniforms.uTime.value = t;
      mageEnt.mat.uniforms.uFlip.value = mage.flip;
      mageEnt.mat.uniforms.uSquash.value.set(1.0 + mRunSq, 1.0 - mRunSq + (mage.castT > 0 ? 0.06 : 0));
      mageEnt.mat.uniforms.uShear.value = mage.shear;
      mageEnt.mat.uniforms.uFloatY.value = mage.castT > 0 ? 0.24 + Math.sin(t * 8.0) * 0.06 : 0.06 + Math.sin(t * 2.4) * 0.04;
      mageEnt.mat.uniforms.uFlash.value = mage.flashT > 0 ? 0.75 : 0;
      mageEnt.mat.uniforms.uAuraStrength.value = mage.castT > 0 || mage.chargeTier > 0 ? 0.75 : mage.parryT > 0 ? 0.9 : 0.0;
      mageEnt.mat.uniforms.uAuraColor.value.set(mage.chargeTier > 0 ? '#ffe44d' : '#46f5e6');

      aliveEnemies.forEach((en, i) => {
        applyIdx(en.ent, 2 + i, en.x, en.y, en.z);
        en.ent.mat.uniforms.uTime.value = t;
        en.ent.mat.uniforms.uFlip.value = en.flip;
        if (en.type === 'rabite') {
          const hopWave = Math.cos(t * 10.4 + en.hopPhase * 2.0);
          en.ent.mat.uniforms.uSquash.value.set(1.0 + hopWave * 0.08, 1.0 - hopWave * 0.09);
        } else if (en.isBoss) {
          const wingBeat = Math.sin(t * (en.enraged ? 5.5 : 3.2)) * 0.045;
          en.ent.mat.uniforms.uSquash.value.set(1.0 + wingBeat, 1.0 - wingBeat * 0.6);
          en.ent.mat.uniforms.uFloatY.value = 0.22 + Math.sin(t * 2.0) * 0.16;
          en.ent.mat.uniforms.uShear.value = Math.sin(t * 1.4) * 0.08;
        } else {
          // Golem heavy stomp squash on telegraph
          const stomp = en.atkCd > 0 && en.atkCd < 0.45 ? 0.07 : 0;
          en.ent.mat.uniforms.uSquash.value.set(1.0 + stomp, 1.0 - stomp);
        }
        en.ent.mat.uniforms.uFlash.value = en.flashT > 0 ? 0.85 : 0;
        const bossTelegraph = en.isBoss && en.atkCd > 0 && en.atkCd < 0.5 ? 0.55 : 0;
        en.ent.mat.uniforms.uAuraStrength.value = en.isBoss ? Math.max(en.enraged ? 0.78 : 0.28, bossTelegraph) : 0;
        en.ent.mat.uniforms.uAuraColor.value.set(en.enraged ? '#ff4466' : bossTelegraph > 0 ? '#ffe078' : '#66ffaa');
      });

      if (hitboxGroup.visible) {
        for (const m of hbMeshes) m.visible = false;
        let hi = 0;
        getDebugMesh(hi++, 0.65, hbWireMatHero).position.set(ld.x, ld.y + 0.9, ld.z);
        aliveEnemies.forEach((en) => {
          getDebugMesh(hi++, en.radius, hbWireMatEnemy).position.set(en.x, en.y + 0.95, en.z);
        });
        if (ld.attackT > 0 && ld.id === 'yoann') {
          const wp = WEAPONS[hero.weaponIdx];
          getDebugMesh(hi++, wp.range * 0.65, hbWireMatAtk).position.set(
            ld.x + Math.sin(ld.yaw) * wp.range * 0.52,
            ld.y + 1.0,
            ld.z + Math.cos(ld.yaw) * wp.range * 0.52
          );
        }
      }
    },
  };
}
