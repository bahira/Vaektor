// Combat, AI, enemies, boss Vespera, projectiles & SE(3) hitbox checks (native engine/hitboxes.mjs + vaektor.wasm batchExp).
import * as THREE from '../vendor/three.module.js';
import { testHitboxPair } from '../engine/hitboxes.mjs';
import { batchExp } from './se3.mjs';
import { createBillboardEntity, loadSpriteTex } from './sprites.mjs';
import { getWalkHeight, clampWorldPos } from './world.mjs';

export const WEAPONS = [
  { id: 'sword', name: 'Lame Levier', range: 2.8, dmgMul: 1.0, arcColor: '#6ef7ff', icon: '⚔' },
  { id: 'spear', name: 'Lance Cloudflare', range: 3.7, dmgMul: 1.15, arcColor: '#7dffb2', icon: '🔱' },
  { id: 'chakram', name: 'Chakram XENO', range: 3.2, dmgMul: 0.95, arcColor: '#ffda59', icon: '❂', ranged: true },
];

export function createCombatSystem(scene, world, fx, audio, assetsDir = './assets/levier-ia/') {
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

  // Build Hero (Aelion)
  const heroEnt = createBillboardEntity(heroTex, 2.25, 1.0, {
    sssStrength: 0.48, sssColor: '#ffd470', shadowRadius: 0.82,
  });
  entityGroup.add(heroEnt.group);
  const hero = {
    x: 0, y: 0, z: 22.8, vx: 0, vz: 0,
    yaw: Math.PI, flip: 0,
    hp: 180, maxHp: 180, mp: 60, maxMp: 60,
    lv: 1, exp: 0, expNext: 80, gold: 0,
    candy: 3, walnut: 2,
    stamina: 100, chargeT: 0, chargeTier: 0, charging: false,
    weaponIdx: 0, unlockedAll: false,
    attackT: 0, dodgeT: 0, invulnT: 0, flashT: 0,
    hopY: 0, leanZ: 0,
    ent: heroEnt,
    hb: { type: 'capsule', halfHeight: 0.72, radius: 0.56 },
    lastReadyChime: true,
  };

  // Build Companion (Lyra)
  const mageEnt = createBillboardEntity(mageTex, 2.1, 1.0, {
    sssStrength: 0.52, sssColor: '#69f7ea', shadowRadius: 0.76,
  });
  entityGroup.add(mageEnt.group);
  const mage = {
    x: -2.2, y: 0, z: 23.6, vx: 0, vz: 0,
    flip: 0, hp: 140, maxHp: 140, mp: 80, maxMp: 80,
    spellCd: 1.5, healCd: 0, flashT: 0, castT: 0,
    ent: mageEnt,
    hb: { type: 'capsule', halfHeight: 0.65, radius: 0.5 },
  };

  // Enemies: 6 Rabites (Meadow), 3 Moss Golems (Ruins), 1 Boss Vespera (Sanctuary)
  const enemies = [];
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
    });
    const y = getWalkHeight(x, z);
    ent.group.position.set(x, y, z);
    entityGroup.add(ent.group);
    const maxHp = isBoss ? 680 : isGolem ? 165 : 52;
    enemies.push({
      type, isBoss, x, y, z, homeX: x, homeZ: z,
      hp: maxHp, maxHp,
      state: 'idle', stateT: 0.8 + Math.random() * 1.4,
      atkCd: isBoss ? 2.0 : 1.6, flashT: 0, hitStun: 0,
      hopPhase: Math.random() * Math.PI * 2,
      flip: 0, alive: true, respawnT: 0, enraged: false,
      telegraph: null,
      expReward: isBoss ? 320 : isGolem ? 55 : 22,
      goldReward: isBoss ? 500 : isGolem ? 45 : 15,
      radius: isBoss ? 1.85 : isGolem ? 1.1 : 0.58,
      hb: isBoss
        ? { type: 'capsule', halfHeight: 1.45, radius: 1.75 }
        : isGolem
          ? { type: 'capsule', halfHeight: 0.95, radius: 1.02 }
          : { type: 'sphere', radius: 0.62 },
      ent,
    });
  }

  // Meadow Rabites
  [[-4.2, 18.2], [4.6, 17.6], [-2.0, 16.0], [2.4, 20.4], [-6.8, 22.8], [6.4, 22.0]].forEach(([x, z]) => spawnEnemy('rabite', x, z));
  // Ruins Moss Golems
  [[-3.8, 5.0], [4.2, -2.2], [-1.5, -6.2]].forEach(([x, z]) => spawnEnemy('golem', x, z));
  // Sanctuary Boss: Vespera, Souveraine de l'Arbre Mana
  spawnEnemy('boss', 0, -23.0);

  const boss = enemies.find((e) => e.isBoss);
  const projectiles = [];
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

  function spawnProjectile(from, tx, tz, color, speed, dmg, friendly = true, radius = 0.45, life = 1.8) {
    const dx = tx - from.x, dz = tz - from.z;
    const dl = Math.hypot(dx, dz) || 1;
    const geo = new THREE.IcosahedronGeometry(radius, 1);
    const mat = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(from.x, from.y + 1.05, from.z);
    entityGroup.add(mesh);
    projectiles.push({
      x: from.x, y: from.y + 1.05, z: from.z,
      vx: (dx / dl) * speed, vz: (dz / dl) * speed,
      dmg, friendly, radius, life, age: 0, mesh,
      hb: { type: 'sphere', radius },
    });
  }

  function gainExp(amount, gold, camera) {
    hero.exp += amount;
    hero.gold += gold;
    if (hero.exp >= hero.expNext) {
      hero.exp -= hero.expNext;
      hero.lv++;
      hero.expNext = Math.floor(hero.expNext * 1.45);
      hero.maxHp += 35; hero.hp = hero.maxHp;
      hero.maxMp += 15; hero.mp = hero.maxMp;
      mage.maxHp += 25; mage.hp = mage.maxHp;
      mage.maxMp += 18; mage.mp = mage.maxMp;
      audio.sfxLevelUp();
      fx.healColumn(hero.x, hero.y, hero.z);
      fx.popup(new THREE.Vector3(hero.x, hero.y + 2.6, hero.z), `LEVEL UP! Lv.${hero.lv}`, '#ffe866', camera, true);
      onMessage(`Niveau ${hero.lv} ! PV & PM restaurés`);
    }
  }

  function damageEnemy(en, rawDmg, camera, isCrit = false) {
    if (!en.alive) return;
    const dmg = Math.max(1, Math.round(rawDmg));
    en.hp -= dmg;
    en.flashT = 0.14;
    en.hitStun = en.isBoss ? 0.08 : 0.24;
    // Knockback
    const dx = en.x - hero.x, dz = en.z - hero.z;
    const dl = Math.hypot(dx, dz) || 1;
    const kb = en.isBoss ? 0.28 : 1.05;
    const [nx, nz] = clampWorldPos(en.x + (dx / dl) * kb, en.z + (dz / dl) * kb, en.radius);
    en.x = nx; en.z = nz;

    audio.sfxHit(isCrit);
    fx.burst([en.x, en.y + 0.9, en.z], {
      count: isCrit ? 28 : 14, speedMin: 2.0, speedMax: isCrit ? 6.5 : 4.2,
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
      fx.fireExplosion(en.x, en.y, en.z, en.isBoss ? 4.8 : 1.9);
      gainExp(en.expReward, en.goldReward, camera);
      if (en.isBoss && !victoryTriggered) {
        victoryTriggered = true;
        audio.sfxLevelUp();
        onMessage('VICTOIRE ! Yoann & Romain ont sauvé l’Arbre Levier-IA !');
        onVictory();
      }
    }
  }

  function damageHero(rawDmg, camera) {
    if (hero.invulnT > 0 || hero.dodgeT > 0 || gameOver) return;
    const dmg = Math.max(1, Math.round(rawDmg));
    hero.hp = Math.max(0, hero.hp - dmg);
    hero.flashT = 0.22;
    hero.invulnT = 0.55;
    audio.sfxHit(false);
    fx.popup(new THREE.Vector3(hero.x, hero.y + 2.3, hero.z), `-${dmg}`, '#ff5d6c', camera, true);
    if (hero.hp <= 0) {
      gameOver = true;
      onMessage('KO — Appuyez sur Recommencer ou [R]');
    }
  }

  function performAttack(camera) {
    if (gameOver) return;
    const wp = WEAPONS[hero.weaponIdx];
    const power = hero.stamina >= 99 ? (1.0 + hero.chargeTier * 0.72) : Math.max(0.28, hero.stamina / 100);
    const isCrit = hero.chargeTier >= 1 || hero.stamina >= 99;
    const baseDmg = (22 + hero.lv * 6) * wp.dmgMul * power;

    audio.sfxSwing(hero.chargeTier + 1);
    if (hero.chargeTier >= 1) audio.playVoice('slash', 0.9);
    fx.slashArc(hero, hero.yaw, wp.arcColor, 0.95 + hero.chargeTier * 0.35);

    // Chakram throws a glowing boomerang/orb projectile!
    if (wp.ranged) {
      const tx = hero.x + Math.sin(hero.yaw) * 10;
      const tz = hero.z + Math.cos(hero.yaw) * 10;
      spawnProjectile(hero, tx, tz, wp.arcColor, 14, baseDmg * 0.85, true, 0.52, 0.85);
    }

    // Native SE(3) Hitbox test (OBB/Sphere attack box vs Capsule/Sphere enemy hurtboxes)
    const atkPos = [hero.x + Math.sin(hero.yaw) * (wp.range * 0.52), hero.y + 1.0, hero.z + Math.cos(hero.yaw) * (wp.range * 0.52)];
    const atkPose = [1, 0, 0, 0, atkPos[0], atkPos[1], atkPos[2]];
    const atkHb = { type: 'sphere', radius: wp.range * 0.62 + hero.chargeTier * 0.45 };

    for (const en of enemies) {
      if (!en.alive) continue;
      const ePose = [1, 0, 0, 0, en.x, en.y + 0.9, en.z];
      const hit = testHitboxPair(atkHb, atkPose, en.hb, ePose);
      if (hit.hit) {
        damageEnemy(en, baseDmg * (0.9 + Math.random() * 0.25), camera, isCrit);
      }
    }

    // Slash bushes for Candy / Walnut / Gold!
    for (const bs of world.bushes) {
      if (!bs.alive) continue;
      const d = Math.hypot(bs.x - atkPos[0], bs.z - atkPos[2]);
      if (d < atkHb.radius + bs.radius) {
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

    hero.stamina = 0;
    hero.chargeT = 0;
    hero.chargeTier = 0;
    hero.lastReadyChime = false;
    hero.attackT = 0.24;
  }

  function castSpell(id, camera) {
    if (gameOver) return false;
    if (id === 'candy') {
      if (hero.candy <= 0) { onMessage('Plus de Bonbon ! Coupez des buissons.'); return false; }
      hero.candy--;
      const amt = Math.round(hero.maxHp * 0.6);
      hero.hp = Math.min(hero.maxHp, hero.hp + amt);
      audio.sfxHeal();
      fx.healColumn(hero.x, hero.y, hero.z);
      fx.popup(new THREE.Vector3(hero.x, hero.y + 2.5, hero.z), `+${amt} HP`, '#7dffb2', camera, true);
      return true;
    }
    if (id === 'walnut') {
      if (hero.walnut <= 0) { onMessage('Plus de Noix Fée !'); return false; }
      hero.walnut--;
      const hmp = Math.round(hero.maxMp * 0.5);
      const mmp = Math.round(mage.maxMp * 0.5);
      hero.mp = Math.min(hero.maxMp, hero.mp + hmp);
      mage.mp = Math.min(mage.maxMp, mage.mp + mmp);
      audio.sfxHeal();
      fx.popup(new THREE.Vector3(hero.x, hero.y + 2.5, hero.z), `+${hmp} MP`, '#8be9ff', camera, true);
      return true;
    }
    if (id === 'weapon') {
      hero.weaponIdx = (hero.weaponIdx + 1) % WEAPONS.length;
      audio.sfxRingSelect();
      onMessage(`Arme équipée : ${WEAPONS[hero.weaponIdx].name}`);
      return true;
    }

    // Nearest enemy target
    let target = null, bestD = 16;
    for (const en of enemies) {
      if (!en.alive) continue;
      const d = Math.hypot(en.x - hero.x, en.z - hero.z);
      if (d < bestD) { bestD = d; target = en; }
    }
    const tx = target ? target.x : hero.x + Math.sin(hero.yaw) * 4.5;
    const tz = target ? target.z : hero.z + Math.cos(hero.yaw) * 4.5;
    const ty = getWalkHeight(tx, tz);

    if (id === 'heal') {
      if (mage.mp < 10) { onMessage('PM insuffisants pour Cure Water (10 PM)'); return false; }
      mage.mp -= 10; mage.castT = 0.6;
      const amt = 85 + hero.lv * 18;
      hero.hp = Math.min(hero.maxHp, hero.hp + amt);
      mage.hp = Math.min(mage.maxHp, mage.hp + amt);
      audio.playVoice('heal', 0.92);
      audio.sfxHeal();
      fx.healColumn(hero.x, hero.y, hero.z);
      fx.healColumn(mage.x, mage.y, mage.z);
      fx.popup(new THREE.Vector3(hero.x, hero.y + 2.6, hero.z), `+${amt} HP`, '#46f5e6', camera, true);
      return true;
    }

    if (id === 'fire') {
      if (mage.mp < 12) { onMessage('PM insuffisants pour Exploder (12 PM)'); return false; }
      mage.mp -= 12; mage.castT = 0.6;
      audio.playVoice('fire', 0.92);
      audio.sfxFire();
      fx.fireExplosion(tx, ty, tz, 3.8);
      for (const en of enemies) {
        if (!en.alive) continue;
        if (Math.hypot(en.x - tx, en.z - tz) < 4.2 + en.radius) {
          damageEnemy(en, 88 + hero.lv * 18, camera, true);
        }
      }
      return true;
    }

    if (id === 'wind') {
      if (mage.mp < 14) { onMessage('PM insuffisants pour Cyclone (14 PM)'); return false; }
      mage.mp -= 14; mage.castT = 0.6;
      audio.sfxWind();
      fx.windCyclone(tx, ty, tz);
      for (const en of enemies) {
        if (!en.alive) continue;
        if (Math.hypot(en.x - tx, en.z - tz) < 4.8 + en.radius) {
          damageEnemy(en, 76 + hero.lv * 15, camera, true);
        }
      }
      return true;
    }

    if (id === 'lucent') {
      if (mage.mp < 20) { onMessage('PM insuffisants pour Lucent Beam (20 PM)'); return false; }
      mage.mp -= 20; mage.castT = 0.75;
      audio.playVoice('lucent', 0.95);
      audio.sfxLucent();
      fx.lucentBeam(tx, ty, tz);
      for (const en of enemies) {
        if (!en.alive) continue;
        if (Math.hypot(en.x - tx, en.z - tz) < 5.0 + en.radius) {
          damageEnemy(en, 138 + hero.lv * 26, camera, true);
        }
      }
      return true;
    }
    return false;
  }

  function interact(camera) {
    // Mana Shrine heal station
    const sd = Math.hypot(hero.x - world.shrinePos.x, hero.z - world.shrinePos.z);
    if (sd < 3.6) {
      hero.hp = hero.maxHp; hero.mp = hero.maxMp;
      mage.hp = mage.maxHp; mage.mp = mage.maxMp;
      audio.sfxHeal();
      fx.healColumn(hero.x, hero.y, hero.z);
      fx.popup(new THREE.Vector3(hero.x, hero.y + 2.6, hero.z), 'RESTAURÉ 100%', '#46f5e6', camera, true);
      onMessage('Pierre Mana : Équipe entièrement soignée !');
      return true;
    }
    // Treasure Chest
    const cd = Math.hypot(hero.x - world.chestPos.x, hero.z - world.chestPos.z);
    if (cd < 3.4 && !world.chestOpened) {
      world.chestOpened = true;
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
      return true;
    }
    return false;
  }

  function teleportZone(zone) {
    if (zone === 'meadow') { hero.x = 0; hero.z = 22.8; mage.x = -2.1; mage.z = 23.8; }
    else if (zone === 'ruins') { hero.x = 0; hero.z = 2.6; mage.x = -2.2; mage.z = 3.8; }
    else if (zone === 'boss') { hero.x = 0; hero.z = -16.8; mage.x = -2.4; mage.z = -16.0; }
    hero.y = getWalkHeight(hero.x, hero.z);
    mage.y = getWalkHeight(mage.x, mage.z);
  }

  function restart() {
    hero.hp = hero.maxHp; hero.mp = hero.maxMp; hero.stamina = 100; hero.chargeT = 0; hero.chargeTier = 0;
    mage.hp = mage.maxHp; mage.mp = mage.maxMp;
    gameOver = false; victoryTriggered = false;
    teleportZone('meadow');
    for (const en of enemies) {
      en.alive = true; en.hp = en.maxHp; en.x = en.homeX; en.z = en.homeZ;
      en.y = getWalkHeight(en.x, en.z); en.enraged = false; en.state = 'idle';
      en.ent.group.visible = true;
    }
  }

  return {
    hero, mage, enemies, boss, projectiles,
    setCallbacks({ message, victory }) { if (message) onMessage = message; if (victory) onVictory = victory; },
    setSSS(on) {
      sssEnabled = Boolean(on);
      const mul = sssEnabled ? 1.0 : 0.0;
      heroEnt.mat.uniforms.uSssStrength.value = 0.48 * mul;
      mageEnt.mat.uniforms.uSssStrength.value = 0.52 * mul;
      for (const en of enemies) {
        const base = en.isBoss ? 0.62 : en.type === 'golem' ? 0.45 : 0.58;
        en.ent.mat.uniforms.uSssStrength.value = base * mul;
      }
    },
    setHitboxes(on) { hitboxGroup.visible = Boolean(on); },
    isGameOver: () => gameOver,
    isVictory: () => victoryTriggered,
    teleportZone,
    performAttack,
    castSpell,
    interact,
    restart,
    getPrompt() {
      if (Math.hypot(hero.x - world.shrinePos.x, hero.z - world.shrinePos.z) < 3.6) return '[E] Pierre Mana · Soigner 100%';
      if (!world.chestOpened && Math.hypot(hero.x - world.chestPos.x, hero.z - world.chestPos.z) < 3.4) return '[E] Ouvrir le coffre';
      return '';
    },
    update(t, dt, moveX, moveZ, holdAtk, dodgePressed, camera) {
      // Hero stamina regeneration (Secret of Mana 0 -> 100%)
      if (hero.stamina < 100) {
        hero.stamina = Math.min(100, hero.stamina + dt * 76);
        if (hero.stamina >= 100 && !hero.lastReadyChime) {
          hero.lastReadyChime = true;
          audio.sfxStaminaReady();
        }
      }
      // Hold-to-charge tiers (Lv.1..3)
      if (holdAtk && hero.stamina >= 99 && !gameOver) {
        hero.charging = true;
        hero.chargeT += dt;
        const newTier = hero.chargeT >= 1.7 ? 3 : hero.chargeT >= 1.05 ? 2 : hero.chargeT >= 0.45 ? 1 : 0;
        if (newTier > hero.chargeTier) {
          hero.chargeTier = newTier;
          audio.sfxChargeTier(newTier);
          fx.burst([hero.x, hero.y + 0.9, hero.z], {
            count: 20, colorStart: [1.0, 0.95, 0.4], colorEnd: [0.3, 0.95, 1.0],
            speedMin: 1.8, speedMax: 4.5, lifeMin: 0.3, lifeMax: 0.65, sizeMin: 0.14, sizeMax: 0.28,
          });
        }
      } else if (hero.charging) {
        hero.charging = false;
        performAttack(camera);
      }

      if (hero.invulnT > 0) hero.invulnT -= dt;
      if (hero.flashT > 0) hero.flashT -= dt;
      if (hero.attackT > 0) hero.attackT -= dt;
      if (hero.dodgeT > 0) hero.dodgeT -= dt;

      if (dodgePressed && hero.dodgeT <= 0 && !gameOver) {
        hero.dodgeT = 0.28;
        audio.sfxDodge();
        fx.burst([hero.x, hero.y + 0.3, hero.z], {
          count: 14, colorStart: [0.95, 0.95, 0.85], colorEnd: [0.6, 0.9, 0.8],
          speedMin: 1.0, speedMax: 3.0, lifeMin: 0.25, lifeMax: 0.5, sizeMin: 0.16, sizeMax: 0.28,
        });
      }

      // Movement
      const speed = hero.dodgeT > 0 ? 15.2 : hero.charging ? 3.8 : 7.6;
      const mLen = Math.hypot(moveX, moveZ);
      if (!gameOver && mLen > 0.05) {
        const nx = moveX / Math.max(1, mLen);
        const nz = moveZ / Math.max(1, mLen);
        const [cx, cz] = clampWorldPos(hero.x + nx * speed * dt, hero.z + nz * speed * dt, 0.65);
        hero.x = cx; hero.z = cz;
        hero.yaw = Math.atan2(nx, nz);
        if (Math.abs(nx) > 0.12) hero.flip = nx < 0 ? 1 : 0; // yoann sprite faces right by default!
        hero.hopY = Math.abs(Math.sin(t * 13.0)) * 0.18;
        hero.leanZ = -nx * 0.09;
      } else {
        hero.hopY *= 0.78;
        hero.leanZ *= 0.82;
      }
      hero.y = getWalkHeight(hero.x, hero.z);

      // Romain companion follow AI + auto support
      const targetMx = hero.x - Math.sin(hero.yaw) * 2.2 - 1.3;
      const targetMz = hero.z - Math.cos(hero.yaw) * 2.2 + 0.9;
      const dmx = targetMx - mage.x, dmz = targetMz - mage.z;
      const dmDist = Math.hypot(dmx, dmz);
      if (dmDist > 0.4) {
        const ms = Math.min(7.4, dmDist * 2.6);
        const [cmx, cmz] = clampWorldPos(mage.x + (dmx / dmDist) * ms * dt, mage.z + (dmz / dmDist) * ms * dt, 0.55);
        mage.x = cmx; mage.z = cmz;
        if (Math.abs(dmx) > 0.1) mage.flip = dmx > 0 ? 1 : 0; // romain sprite faces left by default!
      }
      mage.y = getWalkHeight(mage.x, mage.z);
      if (mage.castT > 0) mage.castT -= dt;
      if (mage.healCd > 0) mage.healCd -= dt;
      mage.mp = Math.min(mage.maxMp, mage.mp + dt * 2.2); // gentle natural mana regen

      // Auto-heal hero below 45% HP
      if (!gameOver && hero.hp < hero.maxHp * 0.45 && mage.mp >= 10 && mage.healCd <= 0) {
        mage.healCd = 8.5;
        castSpell('heal', camera);
      }
      // Companion auto-bolt nearest enemy
      mage.spellCd -= dt;
      if (mage.spellCd <= 0 && !gameOver) {
        let best = null, bd = 11.5;
        for (const en of enemies) {
          if (!en.alive) continue;
          const d = Math.hypot(en.x - mage.x, en.z - mage.z);
          if (d < bd) { bd = d; best = en; }
        }
        if (best) {
          mage.spellCd = 2.6;
          mage.castT = 0.35;
          spawnProjectile(mage, best.x, best.z, '#4af5e8', 11.5, 16 + hero.lv * 4, true, 0.36, 1.4);
        } else {
          mage.spellCd = 0.5;
        }
      }

      // Enemy & Boss AI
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

        const dx = hero.x - en.x, dz = hero.z - en.z;
        const dist = Math.hypot(dx, dz);
        const aggroR = en.isBoss ? 14.5 : en.type === 'golem' ? 10.0 : 8.5;

        if (en.isBoss && !en.enraged && en.hp < en.maxHp * 0.5) {
          en.enraged = true;
          fx.fireExplosion(en.x, en.y, en.z, 4.5);
          onMessage('Vespera entre en rage ! Tempête de Mana !');
        }

        if (dist < aggroR && !gameOver) {
          en.flip = dx > 0 ? 1 : 0;
          if (en.isBoss) {
            if (dist > 3.6) {
              const spd = en.enraged ? 4.8 : 3.5;
              const [cx, cz] = clampWorldPos(en.x + (dx / dist) * spd * dt, en.z + (dz / dist) * spd * dt, en.radius);
              en.x = cx; en.z = cz;
            }
            if (en.atkCd <= 0) {
              en.atkCd = en.enraged ? 2.1 : 2.9;
              if (Math.random() < 0.55) {
                // Scythe wave radial barrage
                const count = en.enraged ? 6 : 4;
                const baseA = Math.atan2(dx, dz);
                for (let k = 0; k < count; k++) {
                  const a = baseA + (k - (count - 1) * 0.5) * 0.28;
                  spawnProjectile(en, en.x + Math.sin(a) * 14, en.z + Math.cos(a) * 14, '#5dff9e', en.enraged ? 10.5 : 8.2, 22, false, 0.55, 1.9);
                }
                fx.dangerRing(en.x, en.y, en.z, 4.0, 0.55, '#ff3355');
              } else {
                // Telegraphed ground slam around hero!
                const sx = hero.x, sz = hero.z, sy = hero.y;
                fx.dangerRing(sx, sy, sz, 3.2, 0.72, '#ff3355');
                setTimeout(() => {
                  if (!en.alive || gameOver) return;
                  fx.fireExplosion(sx, sy, sz, 2.8);
                  if (Math.hypot(hero.x - sx, hero.z - sz) < 3.2) damageHero(30, camera);
                }, 720);
              }
            }
          } else {
            const stopD = en.type === 'golem' ? 2.3 : 1.3;
            const spd = en.type === 'golem' ? 2.4 : 3.2;
            if (dist > stopD) {
              const [cx, cz] = clampWorldPos(en.x + (dx / dist) * spd * dt, en.z + (dz / dist) * spd * dt, en.radius);
              en.x = cx; en.z = cz;
            } else if (en.atkCd <= 0) {
              en.atkCd = en.type === 'golem' ? 2.4 : 1.8;
              if (en.type === 'golem') {
                const sx = en.x, sz = en.z, sy = en.y;
                fx.dangerRing(sx, sy, sz, 3.1, 0.65, '#ff5533');
                setTimeout(() => {
                  if (!en.alive || gameOver) return;
                  fx.fireExplosion(sx, sy, sz, 2.4);
                  if (Math.hypot(hero.x - sx, hero.z - sz) < 3.1) damageHero(20, camera);
                }, 650);
              } else {
                damageHero(10, camera);
              }
            }
          }
        } else {
          // Gentle patrol hop around home point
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
            const [cx, cz] = clampWorldPos(en.x + (pdx / pd) * 1.1 * dt, en.z + (pdz / pd) * 1.1 * dt, en.radius);
            en.x = cx; en.z = cz;
            en.flip = pdx > 0 ? 1 : 0;
          }
        }
        en.y = getWalkHeight(en.x, en.z);
      }

      // Projectiles update + SE(3) hitbox checks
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
        } else if (testHitboxPair(pr.hb, pPose, hero.hb, [1, 0, 0, 0, hero.x, hero.y + 0.9, hero.z]).hit) {
          damageHero(pr.dmg, camera);
          hit = true;
        }
        if (hit || pr.age >= pr.life) {
          entityGroup.remove(pr.mesh);
          pr.mesh.geometry.dispose();
          pr.mesh.material.dispose();
          projectiles.splice(i, 1);
        }
      }

      // Batched SE(3) Pose evaluation via certified vaektor.wasm (vaektor_se3_exp_batch)!
      let count = 0;
      const pushTwist = (rx, ry, rz, px, py, pz) => {
        const o = count * 6;
        batchTwists[o] = rx; batchTwists[o + 1] = ry; batchTwists[o + 2] = rz;
        batchTwists[o + 3] = px; batchTwists[o + 4] = py; batchTwists[o + 5] = pz;
        count++;
      };
      const camYaw = camera ? Math.atan2(camera.position.x - hero.x, camera.position.z - hero.z) : 0;
      pushTwist(hero.x, hero.y + hero.hopY, hero.z, 0, camYaw * 0.25, hero.leanZ);
      pushTwist(mage.x, mage.y + Math.sin(t * 2.8) * 0.08, mage.z, 0, camYaw * 0.25, mage.castT > 0 ? 0.06 : 0);
      const aliveEnemies = enemies.filter((e) => e.alive);
      for (const en of aliveEnemies) {
        const hop = en.type === 'rabite' ? Math.abs(Math.sin(t * 5.2 + en.hopPhase)) * 0.26
          : en.isBoss ? Math.sin(t * 2.6) * 0.16 : 0;
        const yaw = camera ? Math.atan2(camera.position.x - en.x, camera.position.z - en.z) * 0.22 : 0;
        pushTwist(en.x, en.y + hop, en.z, 0, yaw, en.flashT > 0 ? 0.14 : 0);
      }
      batchExp(batchTwists, count, batchPoses);

      // Apply WASM poses to sprite groups + uniforms
      const applyIdx = (ent, idx) => {
        const p = idx * 7;
        ent.group.position.set(batchPoses[p + 4], batchPoses[p + 5], batchPoses[p + 6]);
        ent.mesh.rotation.y = batchPoses[p + 2] * 2.0; // gentle billboard yaw
        ent.mesh.rotation.z = batchPoses[p + 3] * 2.0; // lean / hit recoil
      };
      applyIdx(heroEnt, 0);
      heroEnt.mat.uniforms.uTime.value = t;
      heroEnt.mat.uniforms.uFlip.value = hero.flip;
      heroEnt.mat.uniforms.uFlash.value = hero.flashT > 0 ? 0.75 : 0;
      heroEnt.mat.uniforms.uAuraStrength.value = hero.chargeTier > 0 ? (0.45 + hero.chargeTier * 0.32) : hero.attackT > 0 ? 0.35 : 0;
      heroEnt.mat.uniforms.uAuraColor.value.set(
        hero.chargeTier >= 3 ? '#ff9d2b' : hero.chargeTier >= 2 ? '#ffe44d' : '#5ef2ff'
      );

      applyIdx(mageEnt, 1);
      mageEnt.mat.uniforms.uTime.value = t;
      mageEnt.mat.uniforms.uFlip.value = mage.flip;
      mageEnt.mat.uniforms.uAuraStrength.value = mage.castT > 0 ? 0.75 : 0.0;
      mageEnt.mat.uniforms.uAuraColor.value.set('#46f5e6');

      aliveEnemies.forEach((en, i) => {
        applyIdx(en.ent, 2 + i);
        en.ent.mat.uniforms.uTime.value = t;
        en.ent.mat.uniforms.uFlip.value = en.flip;
        en.ent.mat.uniforms.uFlash.value = en.flashT > 0 ? 0.85 : 0;
        en.ent.mat.uniforms.uAuraStrength.value = en.isBoss ? (en.enraged ? 0.72 : 0.25) : 0;
        en.ent.mat.uniforms.uAuraColor.value.set(en.enraged ? '#ff4466' : '#66ffaa');
      });

      // Update wireframe hitbox debugger if enabled
      if (hitboxGroup.visible) {
        for (const m of hbMeshes) m.visible = false;
        let hi = 0;
        getDebugMesh(hi++, 0.65, hbWireMatHero).position.set(hero.x, hero.y + 0.9, hero.z);
        aliveEnemies.forEach((en) => {
          getDebugMesh(hi++, en.radius, hbWireMatEnemy).position.set(en.x, en.y + 0.95, en.z);
        });
        if (hero.attackT > 0) {
          const wp = WEAPONS[hero.weaponIdx];
          getDebugMesh(hi++, wp.range * 0.62, hbWireMatAtk).position.set(
            hero.x + Math.sin(hero.yaw) * wp.range * 0.52,
            hero.y + 1.0,
            hero.z + Math.cos(hero.yaw) * wp.range * 0.52
          );
        }
      }
    },
  };
}
