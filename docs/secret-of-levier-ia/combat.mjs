// Combat, playable Yoann <-> Romain swap, Perfect Parry, combo system, Runic Seal interactions,
// 2-phase Boss Vespera (incl. destructible Crystal Orbs), projectiles & certified vaektor.wasm SE(3) poses.
import * as THREE from '../vendor/three.module.js';
import { testHitboxPair } from '../engine/hitboxes.mjs';
import { batchExp } from './se3.mjs';
import { createBillboardEntity, loadSpriteTex } from './sprites.mjs';
import { getWalkHeight, clampWorldPos, getSurfaceType } from './world.mjs';
import { getWeaponRank, getWeaponSkin, getUnlockedSkills, getPassiveMultipliers, createWeaponVisuals, WEAPON_SKILLS } from './weapons.mjs';

export const WEAPONS = [
  { id: 'sword', name: 'Levier Blade', range: 2.85, dmgMul: 1.0, arcColor: '#6ef7ff', icon: '⚔' },
  { id: 'spear', name: 'Cloudflare Spear', range: 3.75, dmgMul: 1.15, arcColor: '#7dffb2', icon: '🔱' },
  { id: 'chakram', name: 'XENO Chakram', range: 3.25, dmgMul: 0.95, arcColor: '#ffda59', icon: '❂', ranged: true },
];

export function createCombatSystem(scene, world, fx, audio, story, assetsDir = './assets/levier-ia/') {
  const heroTex = loadSpriteTex(assetsDir + 'yoann.webp');
  const mageTex = loadSpriteTex(assetsDir + 'romain.webp');
  const rabiteTex = loadSpriteTex(assetsDir + 'rabite.webp');
  const golemTex = loadSpriteTex(assetsDir + 'golem.webp');
  const bossTex = loadSpriteTex(assetsDir + 'boss-mantis.webp');
  const wraithTex = loadSpriteTex(assetsDir + 'dungeon-wraith.webp');
  const archonTex = loadSpriteTex(assetsDir + 'archon-boss.webp');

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
    lv: 1, exp: 0, expNext: 80, gold: 120,
    shards: 2, candy: 3, walnut: 2, veraRoot: 2, elixir: 1,
    risk: 0, weaponLevels: [1, 1, 1], armorTier: 0, relicId: 'none',
    yoannWxp: 0, romainWxp: 0,
    yoannSkin: 'steel', romainSkin: 'steel',
    yoannSkillIdx: 0, romainSkillIdx: 0,
    summonGauge: 35, activeSummon: 'phoenix', unlockedSummons: ['phoenix'],
    openedChests: [], prologueDone: false, tundraCrystalLit: false,
    tacticsMode: 'balanced',
    bestiary: { rabite: 0, golem: 0, wraith: 0, boss: 0, archon: 0 },
    bounties: [
      { id: 'rabite', label: 'Rabite Hunt', need: 4, rewardGold: 140, rewardShards: 1, claimed: false },
      { id: 'golem',  label: 'Ruins Golems', need: 2, rewardGold: 220, rewardShards: 2, claimed: false },
      { id: 'archon', label: 'Obsidian Archon', need: 1, rewardGold: 500, rewardShards: 3, claimed: false },
    ],
    discoveredZones: new Set(['Levier Hamlet']),
    dungeonSwitches: [false, false],
    dungeonChests: { dungeon1: false, dungeon2: false },
    dungeonCleared: false,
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
  // 2 Orbiting sleek glowing 3D XENO Arcane Orbs flanking Romain
  const romainOrbitGroup = new THREE.Group();
  romainOrbitGroup.position.y = 1.25;
  const orbitOrbGeo = new THREE.SphereGeometry(0.085, 12, 10);
  const orbitOrbs = [0, 1].map((i) => {
    const mat = new THREE.MeshBasicMaterial({
      color: i === 0 ? '#5ef5eb' : '#ffe878', transparent: true, opacity: 0.90,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const m = new THREE.Mesh(orbitOrbGeo, mat);
    romainOrbitGroup.add(m);
    return m;
  });
  mageEnt.group.add(romainOrbitGroup);
  entityGroup.add(mageEnt.group);
  const weaponVisuals = createWeaponVisuals(heroEnt, mageEnt);
  weaponVisuals.setOrbitOrbs(orbitOrbs);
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
  let prologueMode = false;
  let prologueSnapshot = null;
  let questHook = null;
  const getLeader = () => party[leaderIdx];
  const getFollower = () => party[1 - leaderIdx];

  // Combo state
  let combo = 0;
  let maxCombo = 0;
  let comboTimer = 0;

  // Enemies: 6 Rabites (River approach / Meadow), 3 Moss Golems (Ruins), 1 Boss Vespera (Sanctuary)
  const enemies = [];
  const crystalOrbs = [];

  function spawnEnemy(type, x, z, opts = {}) {
    const isBoss = type === 'boss';
    const isGolem = type === 'golem';
    const isWraith = type === 'wraith';
    const tex = isBoss ? bossTex : isGolem ? golemTex : isWraith ? wraithTex : rabiteTex;
    const h = isBoss ? 6.15 : isGolem ? 3.05 : isWraith ? 2.55 : 1.08;
    const asp = isBoss ? 4 / 3 : 1.0;
    const sssColor = opts.sssColor || (isBoss ? '#6ef7a0' : isGolem ? '#5cf2ff' : isWraith ? '#c47dff' : '#ffd870');
    const ent = createBillboardEntity(tex, h, asp, {
      sssStrength: isBoss ? 0.68 : isGolem ? 0.5 : isWraith ? 0.58 : 0.58,
      sssColor,
      shadowRadius: isBoss ? 2.45 : isGolem ? 1.15 : isWraith ? 0.9 : 0.52,
      breath: isBoss ? 0.016 : isGolem ? 0.02 : isWraith ? 0.026 : 0.032,
    });
    const y = getWalkHeight(x, z);
    ent.group.position.set(x, y, z);
    entityGroup.add(ent.group);
    const maxHp = Math.round((isBoss ? 760 : isGolem ? 175 : isWraith ? 135 : 54) * (opts.hpMul || 1.0));
    enemies.push({
      type, isBoss, x, y, z, homeX: x, homeZ: z,
      hp: maxHp, maxHp,
      baseSss: isBoss ? 0.68 : isGolem ? 0.5 : isWraith ? 0.58 : 0.58,
      state: 'idle', stateT: 0.8 + Math.random() * 1.4,
      atkCd: isBoss ? 2.1 : 1.6, flashT: 0, hitStun: 0,
      hopPhase: Math.random() * Math.PI * 2,
      flip: 0, alive: true, respawnT: 0, enraged: false,
      expReward: opts.expReward || (isBoss ? 360 : isGolem ? 58 : isWraith ? 64 : 24),
      goldReward: opts.goldReward || (isBoss ? 600 : isGolem ? 48 : isWraith ? 52 : 16),
      radius: isBoss ? 1.85 : isGolem ? 1.1 : isWraith ? 0.76 : 0.58,
      hb: isBoss
        ? { type: 'capsule', halfHeight: 1.45, radius: 1.75 }
        : isGolem
          ? { type: 'capsule', halfHeight: 0.95, radius: 1.02 }
          : { type: 'sphere', radius: isWraith ? 0.8 : 0.62 },
      ent,
    });
  }

  // Approach Meadow Rabites (cleanly on sunny grass flanks, clear of cottages, Alric & bridge!)
  [[-5.6, 17.6], [5.8, 17.4], [-3.8, 16.0], [4.0, 16.2], [-8.8, 16.8], [8.8, 16.6]].forEach(([x, z]) => spawnEnemy('rabite', x, z));
  // Ruins Moss Golems guarding Runic Seals (balanced framing, clear sightline to both seals!)
  [[-5.0, 1.4], [5.2, -0.4], [-4.8, -6.2]].forEach(([x, z]) => spawnEnemy('golem', x, z));
  // Outer Climate Biome Enemies (Desert, Tundra, Volcano, Storm)
  spawnEnemy('golem',  34, 24, { sssColor: '#ffbe55', hpMul: 1.25 });
  spawnEnemy('rabite', 39, 20, { sssColor: '#ffd584', hpMul: 1.2 });
  spawnEnemy('rabite', 36, 28, { sssColor: '#ffd584', hpMul: 1.2 });
  spawnEnemy('wraith', -36, -11, { sssColor: '#8ae8ff', hpMul: 1.3 });
  spawnEnemy('golem',  -38, -16, { sssColor: '#8ae8ff', hpMul: 1.35 });
  spawnEnemy('wraith', -32, -8,  { sssColor: '#a8f2ff', hpMul: 1.25 });
  spawnEnemy('golem',  -34, 24, { sssColor: '#ff622b', hpMul: 1.4 });
  spawnEnemy('wraith', -38, 28, { sssColor: '#ff7b47', hpMul: 1.3 });
  spawnEnemy('wraith', -31, 27, { sssColor: '#ff5522', hpMul: 1.3 });
  spawnEnemy('wraith', 35, -13, { sssColor: '#74c8ff', hpMul: 1.35 });
  spawnEnemy('wraith', 39, -15, { sssColor: '#9ad8ff', hpMul: 1.35 });
  spawnEnemy('golem',  36, -18, { sssColor: '#5ea8e8', hpMul: 1.4 });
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
  let prologueEnded = false;
  let onMessage = () => {};
  let onVictory = () => {};
  let onBossEnter = () => {};
  let onBossPhase2 = () => {};
  let onBossDefeated = () => {};
  let onOrbDestroyed = () => {};
  let onChestOpened = () => {};
  let onGameOver = () => {};
  let onPrologueComplete = () => {};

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
      onMessage(`Level ${hero.lv}! HP & MP restored`);
    }
  }

  function addCombo() {
    combo++;
    comboTimer = 3.8;
    if (combo > maxCombo) maxCombo = combo;
  }

  // Physical magnetic loot orbs spawned by defeated enemies & broken parts
  const lootDrops = [];
  let lootCount = 0;
  function spawnLootOrb(x, y, z, kind = 'gold', value = 25) {
    const color = kind === 'shard' ? '#c47dff' : kind === 'mana' ? '#46f5e6' : '#ffe066';
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(kind === 'shard' ? 0.34 : 0.26, 0),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    mesh.position.set(x, y + 0.8, z);
    entityGroup.add(mesh);
    lootDrops.push({
      x, y: y + 0.8, z, vy: 4.5 + Math.random() * 2.0,
      vx: (Math.random() - 0.5) * 3.2, vz: (Math.random() - 0.5) * 3.2,
      kind, value, age: 0, mesh,
    });
  }

  let activeRoomId = null;
  let roomEnemies = [];
  let tacticsHook = null;
  let roomClampFn = null;
  const roomEnemyGroup = new THREE.Group();
  roomEnemyGroup.visible = false;
  scene.add(roomEnemyGroup);

  function markChestOpened(id) {
    if (!id) return;
    if (!hero.openedChests.includes(id)) hero.openedChests.push(id);
    if (id === 'dungeon1') hero.dungeonChests.dungeon1 = true;
    if (id === 'dungeon2') hero.dungeonChests.dungeon2 = true;
  }

  function saveToStorage() {
    if (prologueMode) return; // Never overwrite real save with temporary Lv.50 prologue stats!
    try {
      localStorage.setItem('levier_ia_save_v3', JSON.stringify({
        lv: hero.lv, exp: hero.exp, gold: hero.gold, shards: hero.shards,
        candy: hero.candy, walnut: hero.walnut, veraRoot: hero.veraRoot, elixir: hero.elixir,
        weaponLevels: hero.weaponLevels, armorTier: hero.armorTier, relicId: hero.relicId,
        yoannWxp: hero.yoannWxp, romainWxp: hero.romainWxp,
        yoannSkin: hero.yoannSkin, romainSkin: hero.romainSkin,
        yoannSkillIdx: hero.yoannSkillIdx, romainSkillIdx: hero.romainSkillIdx,
        unlockedSummons: hero.unlockedSummons, activeSummon: hero.activeSummon,
        summonGauge: Math.round(hero.summonGauge),
        openedChests: hero.openedChests, dungeonChests: hero.dungeonChests,
        prologueDone: hero.prologueDone, tundraCrystalLit: hero.tundraCrystalLit,
        bestiary: hero.bestiary, dungeonCleared: hero.dungeonCleared,
        discoveredZones: Array.from(hero.discoveredZones),
        claimedBounties: hero.bounties.filter((b) => b.claimed).map((b) => b.id),
        quests: questHook?.serialize?.() || null,
      }));
    } catch {}
  }

  function unlockSummon(id) {
    if (!id || hero.unlockedSummons.includes(id)) return false;
    hero.unlockedSummons.push(id);
    onMessage(`New Summon unlocked: ${id.toUpperCase()}!`);
    return true;
  }

  function grantWeaponXp(who, amt, camera) {
    const targets = who === 'both' ? ['yoann', 'romain'] : [who || getLeader().id];
    for (const k of targets) {
      const field = k === 'romain' ? 'romainWxp' : 'yoannWxp';
      const prevRank = getWeaponRank(hero[field]).rank;
      hero[field] = Math.min(999, (hero[field] || 0) + amt);
      const nextRank = getWeaponRank(hero[field]).rank;
      if (nextRank > prevRank) {
        const skin = getWeaponSkin(nextRank >= 5 ? 'astral' : nextRank === 4 ? 'obsidian' : nextRank === 3 ? 'solar' : nextRank === 2 ? 'emerald' : 'steel');
        const ld = getLeader();
        audio.sfxWeaponRankUp?.();
        fx.levelUpPillar?.(ld.x, ld.y, ld.z);
        story.triggerBanter?.('weaponMasteryUp');
        if (camera) {
          fx.popup(new THREE.Vector3(ld.x, ld.y + 3.0, ld.z), `${k === 'romain' ? 'SCEPTER' : 'BLADE'} MASTERY Lv.${nextRank}!`, '#7af5ff', camera, true);
        }
        onMessage(`${k === 'romain' ? 'XENO Scepter' : 'Levier Blade'} → Mastery Lv.${nextRank} · Skin ${skin.name} unlocked!`);
      }
    }
  }

  function addSummonGauge(amt) {
    const yR = getWeaponRank(hero.yoannWxp).rank;
    const rR = getWeaponRank(hero.romainWxp).rank;
    const mult = getPassiveMultipliers(yR, rR);
    hero.summonGauge = Math.min(100, hero.summonGauge + amt * mult.summonChargeMul);
  }

  function setWeaponSkin(who, skinId) {
    const skin = getWeaponSkin(skinId);
    const rank = getWeaponRank(who === 'romain' ? hero.romainWxp : hero.yoannWxp).rank;
    if (rank < skin.reqRank && !prologueMode) return false;
    if (who === 'romain') hero.romainSkin = skin.id;
    else hero.yoannSkin = skin.id;
    audio.sfxRingSelect?.();
    return true;
  }

  function selectWeaponSkill(who, idx) {
    const key = who === 'romain' ? 'romain' : 'yoann';
    const rank = getWeaponRank(key === 'romain' ? hero.romainWxp : hero.yoannWxp).rank;
    const sk = (WEAPON_SKILLS[key] || [])[idx];
    if (!sk || (sk.reqRank > rank && !prologueMode)) return false;
    if (key === 'romain') hero.romainSkillIdx = idx;
    else hero.yoannSkillIdx = idx;
    audio.sfxRingSnap?.();
    return true;
  }

  function enterPrologueMode() {
    if (!prologueSnapshot) {
      prologueSnapshot = {
        lv: hero.lv, exp: hero.exp, expNext: hero.expNext,
        maxHp: hero.maxHp, hp: hero.hp, maxMp: hero.maxMp, mp: hero.mp,
        yoannWxp: hero.yoannWxp, romainWxp: hero.romainWxp,
        yoannSkin: hero.yoannSkin, romainSkin: hero.romainSkin,
        yoannSkillIdx: hero.yoannSkillIdx, romainSkillIdx: hero.romainSkillIdx,
        summonGauge: hero.summonGauge, activeSummon: hero.activeSummon,
        unlockedSummons: hero.unlockedSummons.slice(),
        mageMaxHp: mage.maxHp, mageHp: mage.hp, mageMaxMp: mage.maxMp, mageMp: mage.mp,
        risk: hero.risk, combo, maxCombo,
      };
    }
    prologueMode = true;
    prologueEnded = false;
    gameOver = false;
    hero.lv = 50;
    hero.maxHp = 2450; hero.hp = 2450;
    hero.maxMp = 380; hero.mp = 380;
    mage.maxHp = 1980; mage.hp = 1980;
    mage.maxMp = 620; mage.mp = 620;
    hero.yoannWxp = 600; hero.romainWxp = 600;
    hero.yoannSkin = 'astral'; hero.romainSkin = 'astral';
    hero.yoannSkillIdx = 3; hero.romainSkillIdx = 3;
    hero.summonGauge = 100;
    hero.unlockedSummons = ['phoenix', 'leviathan', 'valkyrie'];
    hero.activeSummon = 'valkyrie';
    hero.risk = 0;
  }

  function exitPrologueMode() {
    if (!prologueMode && !prologueSnapshot) return;
    const s = prologueSnapshot;
    prologueMode = false;
    prologueSnapshot = null;
    hero.prologueDone = true;
    if (s) {
      hero.lv = s.lv; hero.exp = s.exp; hero.expNext = s.expNext;
      hero.maxHp = s.maxHp; hero.hp = s.maxHp;
      hero.maxMp = s.maxMp; hero.mp = s.maxMp;
      hero.yoannWxp = s.yoannWxp; hero.romainWxp = s.romainWxp;
      hero.yoannSkin = s.yoannSkin; hero.romainSkin = s.romainSkin;
      hero.yoannSkillIdx = s.yoannSkillIdx; hero.romainSkillIdx = s.romainSkillIdx;
      hero.summonGauge = s.summonGauge; hero.activeSummon = s.activeSummon;
      hero.unlockedSummons = s.unlockedSummons;
      mage.maxHp = s.mageMaxHp; mage.hp = s.mageMaxHp;
      mage.maxMp = s.mageMaxMp; mage.mp = s.mageMaxMp;
      hero.risk = 0;
      combo = 0; maxCombo = s.maxCombo;
    }
    gameOver = false;
  }

  function spawnRoomEnemies(roomId) {
    while (roomEnemies.length) {
      const re = roomEnemies.pop();
      roomEnemyGroup.remove(re.ent.group);
    }
    const defs = roomId === 'dungeon1'
      ? [{ type: 'wraith', x: -3.2, z: -2.0 }, { type: 'wraith', x: 3.4, z: -3.2 }, { type: 'golem', x: 0, z: -6.8 }]
      : roomId === 'dungeon2'
        ? [{ type: 'wraith', x: -4.6, z: -2.4 }, { type: 'wraith', x: 4.6, z: -2.4 }, { type: 'golem', x: 0, z: -7.5 }]
        : roomId === 'dungeon3'
          ? [{ type: 'archon', x: 0, z: -5.2 }]
          : roomId === 'prologue'
            ? [
                { type: 'wraith', x: -5.5, z: -2.5, hp: 900, sssColor: '#7af5ff' },
                { type: 'wraith', x: 5.5, z: -2.5, hp: 900, sssColor: '#7af5ff' },
                { type: 'archon', x: 0, z: -6.2, hp: 6500, isArchonPrime: true, sssColor: '#ffe478' },
              ]
            : [];
    for (const d of defs) {
      const isArchon = d.type === 'archon';
      const isGolem = d.type === 'golem';
      const tex = isArchon ? archonTex : isGolem ? golemTex : wraithTex;
      const h = d.isArchonPrime ? 6.45 : isArchon ? 5.65 : isGolem ? 3.05 : 2.55;
      const ent = createBillboardEntity(tex, h, 1.0, {
        sssStrength: isArchon ? 0.78 : 0.56,
        sssColor: d.sssColor || (isArchon ? '#64ffd8' : isGolem ? '#5cf2ff' : '#c47dff'),
        shadowRadius: isArchon ? 2.35 : 1.05,
        breath: isArchon ? 0.018 : 0.025,
      });
      ent.group.position.set(d.x, 0, d.z);
      roomEnemyGroup.add(ent.group);
      const maxHp = d.hp || (isArchon ? 920 : isGolem ? 210 : 120);
      roomEnemies.push({
        type: d.type, isBoss: isArchon, isArchon, isArchonPrime: Boolean(d.isArchonPrime), inRoom: roomId,
        x: d.x, y: 0, z: d.z, homeX: d.x, homeZ: d.z,
        hp: maxHp, maxHp, state: 'idle', stateT: 1.0, atkCd: isArchon ? 1.9 : 1.8,
        flashT: 0, hitStun: 0, hopPhase: Math.random() * 6, flip: 0, alive: true, respawnT: 9999,
        expReward: d.isArchonPrime ? 0 : isArchon ? 520 : isGolem ? 75 : 48,
        goldReward: d.isArchonPrime ? 0 : isArchon ? 800 : isGolem ? 65 : 42,
        radius: isArchon ? 1.9 : isGolem ? 1.08 : 0.75,
        hb: { type: 'sphere', radius: isArchon ? 2.0 : isGolem ? 1.05 : 0.8 },
        ent,
      });
    }
  }

  function damageEnemy(en, rawDmg, camera, isCrit = false, partMul = 1.0) {
    if (!en.alive) return;
    addCombo();
    const ld = getLeader();
    const yRank = getWeaponRank(hero.yoannWxp).rank;
    const rRank = getWeaponRank(hero.romainWxp).rank;
    const passives = getPassiveMultipliers(yRank, rRank);
    const wLv = hero.weaponLevels[hero.weaponIdx] || 1;
    const wBonus = 1 + (wLv - 1) * 0.28 + (hero.relicId === 'blade' ? 0.22 : 0);
    const pDmgMul = ld.id === 'romain' ? passives.romainDmgMul : passives.yoannDmgMul;
    const riskCritBonus = Math.min(0.45, hero.risk * 0.0045) + (ld.id === 'yoann' ? passives.yoannCritBonus : 0);
    const actualCrit = isCrit || Math.random() < (0.08 + riskCritBonus);
    const riskDmgMul = 1 + hero.risk * 0.004;
    const comboMul = 1.0 + Math.min(0.45, combo * 0.045);
    const prolScale = prologueMode ? 9.5 : 1.0;
    const dmg = Math.max(1, Math.round(rawDmg * wBonus * pDmgMul * riskDmgMul * comboMul * partMul * prolScale * (actualCrit ? 1.3 : 1.0)));
    en.hp -= dmg;
    en.flashT = 0.14;
    en.hitStun = en.isBoss || en.isArchon ? 0.06 : 0.24;
    hero.risk = Math.min(100, hero.risk + (actualCrit ? 8 : 5));
    tacticsHook?.addStyle(actualCrit ? 11 : 6);
    if (actualCrit && ld.id === 'yoann' && passives.yoannCritMp > 0) {
      hero.mp = Math.min(hero.maxMp, hero.mp + passives.yoannCritMp);
    }
    if (!prologueMode) {
      grantWeaponXp(ld.id, actualCrit ? 8 : 4, camera);
      addSummonGauge(actualCrit ? 8 : 5);
    }

    const dx = en.x - ld.x, dz = en.z - ld.z;
    const dl = Math.hypot(dx, dz) || 1;
    const kb = en.isBoss || en.isArchon ? 0.2 : 0.95;
    if (activeRoomId && roomClampFn) {
      const [nx, nz] = roomClampFn(en.x + (dx / dl) * kb, en.z + (dz / dl) * kb, en.radius);
      en.x = nx; en.z = nz;
    } else {
      const [nx, nz] = clampWorldPos(en.x + (dx / dl) * kb, en.z + (dz / dl) * kb, en.radius, story.isBarrierOpen());
      en.x = nx; en.z = nz;
    }

    audio.sfxHit(actualCrit);
    if (actualCrit) {
      fx.screenShake(0.24, 0.14);
      fx.hitStop(0.042);
      fx.triggerChroma?.(0.007);
    }
    fx.burst([en.x, en.y + 0.9, en.z], {
      count: actualCrit ? 30 : 14, speedMin: 2.0, speedMax: actualCrit ? 6.8 : 4.2,
      lifeMin: 0.25, lifeMax: 0.65, sizeMin: 0.12, sizeMax: 0.28,
      colorStart: actualCrit ? [1.0, 0.94, 0.35] : [0.5, 0.95, 1.0],
      colorEnd: actualCrit ? [1.0, 0.35, 0.1] : [1.0, 0.85, 0.4],
    });
    fx.popup(
      new THREE.Vector3(en.x, en.y + (en.isBoss || en.isArchon ? 4.2 : 1.9), en.z),
      actualCrit ? `${dmg}!` : `${dmg}`,
      actualCrit ? '#ffe44d' : '#ffffff',
      camera,
      actualCrit
    );

    if (prologueMode && en.isArchonPrime && !prologueEnded && en.hp <= en.maxHp * 0.45) {
      prologueEnded = true;
      onPrologueComplete();
    }

    if (en.hp <= 0) {
      en.alive = false;
      en.ent.group.visible = false;
      en.respawnT = en.isBoss || en.isArchon || en.inRoom ? 9999 : 26.0;
      const bKey = en.isArchon ? 'archon' : en.isBoss ? 'boss' : en.type;
      if (!prologueMode && hero.bestiary[bKey] !== undefined) hero.bestiary[bKey]++;
      fx.fireExplosion(en.x, en.y, en.z, en.isBoss || en.isArchon ? 5.2 : 1.9);
      if (!prologueMode) {
        spawnLootOrb(en.x, en.y, en.z, 'gold', en.goldReward);
        if (en.type === 'golem' || en.type === 'wraith' || en.isBoss || en.isArchon) {
          spawnLootOrb(en.x + 0.6, en.y, en.z - 0.4, 'shard', en.isArchon ? 3 : 1);
        } else if (Math.random() < 0.35) {
          spawnLootOrb(en.x - 0.4, en.y, en.z + 0.3, 'mana', 18);
        }
        grantWeaponXp(ld.id, 16, camera);
        addSummonGauge(10);
        gainExp(en.expReward, 0, camera);
      }
      if (en.isArchonPrime) {
        if (!prologueEnded) { prologueEnded = true; onPrologueComplete(); }
      } else if (en.isArchon && !hero.dungeonCleared) {
        hero.dungeonCleared = true;
        unlockSummon('valkyrie');
        audio.sfxVictoryFanfare();
        fx.levelUpPillar?.(en.x, en.y, en.z);
        onBossDefeated({ id: 'archon', name: 'Obsidian Archon', lv: hero.lv, maxCombo });
        onMessage('Obsidian Archon defeated! +3 Shards · Astral Valkyrie Summon unlocked!');
        saveToStorage();
      } else if (en.isBoss && !en.isArchon && !victoryTriggered) {
        victoryTriggered = true;
        unlockSummon('valkyrie');
        clearCrystalOrbs();
        audio.setTrack('sanctuary');
        audio.sfxVictoryFanfare();
        onBossDefeated({ id: 'vespera', name: 'Vespera', lv: hero.lv, maxCombo });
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
      addSummonGauge(10);
      story.addParry();
      fx.popup(new THREE.Vector3(ld.x, ld.y + 2.5, ld.z), 'PARRY!', '#fff19a', camera, true);
      return;
    }
    const yRank = getWeaponRank(hero.yoannWxp).rank;
    const rRank = getWeaponRank(hero.romainWxp).rank;
    const passives = getPassiveMultipliers(yRank, rRank);
    const armorMul = Math.max(0.45, 1 - hero.armorTier * 0.14 - (hero.relicId === 'aegis' ? 0.15 : 0));
    const riskVuln = 1 + hero.risk * 0.004 * passives.yoannRiskResist;
    const dmg = Math.max(1, Math.round(rawDmg * armorMul * riskVuln));
    ld.hp = Math.max(0, ld.hp - dmg);
    ld.flashT = 0.22;
    ld.invulnT = 0.55;
    combo = 0;
    comboTimer = 0;
    tacticsHook?.penalizeStyle?.(18);
    story.addDamageTaken(dmg);
    audio.sfxHit(false);
    fx.screenShake(0.28, 0.16);
    fx.triggerChroma?.(0.006);
    fx.popup(new THREE.Vector3(ld.x, ld.y + 2.3, ld.z), `-${dmg}`, '#ff5d6c', camera, true);
    if (ld.hp <= 0) {
      if (prologueMode) {
        ld.hp = Math.round(ld.maxHp * 0.35);
        return;
      }
      const other = getFollower();
      if (other.hp > 0) {
        swapLeader(camera, true);
        onMessage(`${ld.name} is down! ${other.name} takes the lead.`);
      } else {
        gameOver = true;
        onMessage('KO — The duo has fallen');
        onGameOver();
      }
    }
  }

  function swapLeader(camera, forced = false) {
    const other = getFollower();
    if (!forced && other.hp <= 0) {
      onMessage(`${other.name} is KO!`);
      return false;
    }
    leaderIdx = 1 - leaderIdx;
    const ld = getLeader();
    audio.sfxSwap();
    fx.swapSwirl(ld.x, ld.y, ld.z, ld.id === 'romain' ? '#4af5e8' : '#ffd866');
    if (camera) {
      fx.popup(new THREE.Vector3(ld.x, ld.y + 2.5, ld.z), ld.name.toUpperCase(), ld.id === 'romain' ? '#5ef5eb' : '#ffe878', camera);
    }
    onMessage(`Active leader: ${ld.name}${ld.id === 'romain' ? ' (Arcane Orbs)' : ' (Blade & Parry)'}`);
    return true;
  }

  function performParry() {
    const ld = getLeader();
    if (gameOver || ld.parryCd > 0) return false;
    const yRank = getWeaponRank(hero.yoannWxp).rank;
    const passives = getPassiveMultipliers(yRank, getWeaponRank(hero.romainWxp).rank);
    ld.parryT = 0.34 + passives.yoannParryBonus;
    ld.parryCd = 0.72;
    ld.invulnT = Math.max(ld.invulnT, 0.18);
    audio.sfxSwing(1.2);
    fx.slashArc(ld, ld.yaw, '#fff19a', 0.92);
    fx.parryShieldDome(ld.x, ld.y, ld.z);
    return true;
  }

  function castWeaponSkill(camera) {
    if (gameOver) return false;
    const ld = getLeader();
    const isRomain = ld.id === 'romain';
    const rank = getWeaponRank(isRomain ? hero.romainWxp : hero.yoannWxp).rank;
    const unlocked = getUnlockedSkills(ld.id, prologueMode ? 5 : rank);
    if (!unlocked.length) return false;
    const rawIdx = isRomain ? hero.romainSkillIdx : hero.yoannSkillIdx;
    const sk = (WEAPON_SKILLS[ld.id] || [])[rawIdx] || unlocked[unlocked.length - 1];
    if (!sk || (sk.reqRank > rank && !prologueMode)) return false;
    const mpPool = isRomain ? mage : hero;
    if (mpPool.mp < sk.mp) {
      onMessage(`Not enough MP for ${sk.name} (${sk.mp} MP)`);
      return false;
    }
    mpPool.mp -= sk.mp;
    audio.sfxWeaponSkill?.(sk.reqRank);
    fx.popup(new THREE.Vector3(ld.x, ld.y + 2.8, ld.z), `⚡ ${sk.name.toUpperCase()}`, sk.color, camera, true);
    if (isRomain) {
      mage.castT = 0.85;
      fx.castSigil(ld.x, ld.y, ld.z, sk.color);
      fx.lucentBeam(ld.x, ld.y, ld.z);
    } else {
      weaponVisuals.triggerSwing(1, 1.0);
      fx.slashArc(ld, ld.yaw, sk.color, 1.55);
      ld.shear = (ld.flip ? -1 : 1) * 0.42;
    }
    if (sk.healPct) {
      const hAmt = Math.round(hero.maxHp * sk.healPct);
      const mAmt = Math.round(mage.maxHp * sk.healPct);
      hero.hp = Math.min(hero.maxHp, hero.hp + hAmt);
      mage.hp = Math.min(mage.maxHp, mage.hp + mAmt);
      fx.healColumn(ld.x, ld.y, ld.z);
    }
    if (sk.riskDrop) hero.risk = Math.max(0, hero.risk - sk.riskDrop);
    const hitPool = activeRoomId ? roomEnemies : enemies;
    const baseDmg = (34 + hero.lv * 7) * sk.dmgMul;
    for (let h = 0; h < (sk.hits || 1); h++) {
      for (const en of hitPool) {
        if (!en.alive) continue;
        if (Math.hypot(en.x - ld.x, en.z - ld.z) <= sk.radius + en.radius) {
          damageEnemy(en, baseDmg, camera, sk.reqRank >= 5 || h === 0, 1.0);
        }
      }
    }
    if (!prologueMode) {
      grantWeaponXp(ld.id, 6, camera);
      addSummonGauge(12);
    }
    fx.screenShake(0.32, 0.2);
    fx.triggerChroma?.(0.01);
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
      const aimPool = activeRoomId ? roomEnemies : enemies;
      for (const en of aimPool) {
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
    weaponVisuals.triggerSwing(ld.attackComboParity, ld.chargeTier * 0.25);

    audio.sfxSwing(ld.chargeTier + 1);
    if (ld.chargeTier >= 1) audio.playVoice('slash', 0.9);
    fx.slashArc(ld, ld.yaw + (ld.attackComboParity ? 0.38 : -0.38), wp.arcColor, 0.98 + ld.chargeTier * 0.36);

    if (wp.ranged) {
      spawnProjectile(ld, ld.x + Math.sin(ld.yaw) * 11, ld.z + Math.cos(ld.yaw) * 11, wp.arcColor, 14.5, baseDmg * 0.85, true, 0.52, 0.85);
    }

    const atkPos = [ld.x + Math.sin(ld.yaw) * (wp.range * 0.52), ld.y + 1.0, ld.z + Math.cos(ld.yaw) * (wp.range * 0.52)];
    const atkPose = [1, 0, 0, 0, atkPos[0], atkPos[1], atkPos[2]];
    const atkHb = { type: 'sphere', radius: wp.range * 0.65 + ld.chargeTier * 0.48 };

    let connected = false;
    const hitPool = activeRoomId ? roomEnemies : enemies;
    for (const en of hitPool) {
      if (!en.alive) continue;
      if (testHitboxPair(atkHb, atkPose, en.hb, [1, 0, 0, 0, en.x, en.y + 0.9, en.z]).hit) {
        damageEnemy(en, baseDmg * (0.9 + Math.random() * 0.25), camera, isCrit);
        connected = true;
      }
    }
    if (connected) tacticsHook?.openChainWindow(Math.min(3, Math.floor(combo / 2)));

    // Also allow meleeing destructible Crystal Orbs (overworld boss only)!
    if (!activeRoomId) {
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
        if (r < 0.32) { hero.candy++; fx.popup(new THREE.Vector3(bs.x, bs.y + 0.9, bs.z), '+1 Candy', '#ff8ec8', camera); }
        else if (r < 0.55) { hero.walnut++; fx.popup(new THREE.Vector3(bs.x, bs.y + 0.9, bs.z), '+1 Walnut', '#9ee8ff', camera); }
        else { hero.gold += 10; fx.popup(new THREE.Vector3(bs.x, bs.y + 0.9, bs.z), '+10 G', '#ffe066', camera); }
        }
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
        onMessage('Crystal shattered! Vespera takes recoil damage!');
      }
    }
  }

  function castSpell(id, camera) {
    if (gameOver) return false;
    const ld = getLeader();
    if (id === 'candy') {
      if (hero.candy <= 0) { onMessage('No Candy left! Cut bushes to find more.'); return false; }
      hero.candy--;
      const amt = Math.round(ld.maxHp * 0.65);
      ld.hp = Math.min(ld.maxHp, ld.hp + amt);
      audio.sfxHeal();
      fx.healColumn(ld.x, ld.y, ld.z);
      fx.popup(new THREE.Vector3(ld.x, ld.y + 2.5, ld.z), `+${amt} HP`, '#7dffb2', camera, true);
      return true;
    }
    if (id === 'walnut') {
      if (hero.walnut <= 0) { onMessage('No Faerie Walnuts left!'); return false; }
      hero.walnut--;
      const hmp = Math.round(hero.maxMp * 0.55);
      const mmp = Math.round(mage.maxMp * 0.55);
      hero.mp = Math.min(hero.maxMp, hero.mp + hmp);
      mage.mp = Math.min(mage.maxMp, mage.mp + mmp);
      audio.sfxHeal();
      fx.popup(new THREE.Vector3(ld.x, ld.y + 2.5, ld.z), `+${mmp} MP`, '#8be9ff', camera, true);
      return true;
    }
    if (id === 'vera') return useVeraRoot(camera);
    if (id === 'elixir') return useElixir(camera);
    if (id === 'tactic') { cycleTacticsMode(); return true; }
    if (id === 'weapon') {
      hero.weaponIdx = (hero.weaponIdx + 1) % WEAPONS.length;
      audio.sfxRingSelect();
      onMessage(`Equipped weapon: ${WEAPONS[hero.weaponIdx].name}`);
      return true;
    }

    const hitPool = activeRoomId ? roomEnemies : enemies;
    let target = null, bestD = 18;
    for (const en of hitPool) {
      if (!en.alive) continue;
      const d = Math.hypot(en.x - ld.x, en.z - ld.z);
      if (d < bestD) { bestD = d; target = en; }
    }
    const tx = target ? target.x : ld.x + Math.sin(ld.yaw) * 4.5;
    const tz = target ? target.z : ld.z + Math.cos(ld.yaw) * 4.5;
    const ty = activeRoomId ? 0 : getWalkHeight(tx, tz);

    if (id === 'heal') {
      if (mage.mp < 10) { onMessage('Not enough MP for Cure Water (10 MP)'); return false; }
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
      if (mage.mp < 12) { onMessage('Not enough MP for Exploder (12 MP)'); return false; }
      mage.mp -= 12; mage.castT = 0.6;
      audio.playVoice('fire', 0.92);
      audio.sfxFire();
      fx.castSigil(mage.x, mage.y, mage.z, '#ff7b38');
      fx.fireExplosion(tx, ty, tz, 3.8);
      for (const en of hitPool) {
        if (!en.alive) continue;
        if (Math.hypot(en.x - tx, en.z - tz) < 4.4 + en.radius) damageEnemy(en, 92 + hero.lv * 18, camera, true);
      }
      return true;
    }
    if (id === 'wind') {
      if (mage.mp < 14) { onMessage('Not enough MP for Cyclone (14 MP)'); return false; }
      mage.mp -= 14; mage.castT = 0.6;
      audio.sfxWind();
      fx.castSigil(mage.x, mage.y, mage.z, '#45f08f');
      fx.windCyclone(tx, ty, tz);
      for (const en of hitPool) {
        if (!en.alive) continue;
        if (Math.hypot(en.x - tx, en.z - tz) < 5.0 + en.radius) damageEnemy(en, 82 + hero.lv * 16, camera, true);
      }
      return true;
    }
    if (id === 'lucent') {
      if (mage.mp < 20) { onMessage('Not enough MP for Lucent Beam (20 MP)'); return false; }
      mage.mp -= 20; mage.castT = 0.75;
      audio.playVoice('lucent', 0.95);
      audio.sfxLucent();
      fx.castSigil(mage.x, mage.y, mage.z, '#ffe46b');
      fx.lucentBeam(tx, ty, tz);
      for (const en of hitPool) {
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
      fx.popup(new THREE.Vector3(ld.x, ld.y + 2.6, ld.z), 'RESTORED 100%', '#46f5e6', camera, true);
      onMessage('Mana Stone: Party fully healed!');
      return true;
    }
    // 4. Painted Treasure Chest
    if (Math.hypot(ld.x - world.chestPos.x, ld.z - world.chestPos.z) < 3.4 && !world.chestOpened) {
      world.setChestOpened(true);
      markChestOpened('main');
      hero.unlockedAll = true;
      hero.candy += 3;
      hero.walnut += 3;
      hero.gold += 250;
      audio.sfxChest();
      fx.burst([world.chestPos.x, getWalkHeight(world.chestPos.x, world.chestPos.z) + 0.8, world.chestPos.z], {
        count: 42, direction: [0, 1, 0], spread: 0.9, speedMin: 2.0, speedMax: 5.8,
        colorStart: [1.0, 0.95, 0.4], colorEnd: [0.4, 1.0, 0.9], sizeMin: 0.16, sizeMax: 0.34,
      });
      onMessage('Chest opened: +3 Candy, +3 Walnuts, +250G!');
      onChestOpened();
      saveToStorage();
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
    } else if (zone === 'desert') {
      hero.x = 33.0; hero.z = 24.0; mage.x = 30.8; mage.z = 24.8;
    } else if (zone === 'tundra') {
      hero.x = -32.0; hero.z = -11.0; mage.x = -29.8; mage.z = -10.2;
    } else if (zone === 'volcano') {
      hero.x = -32.0; hero.z = 23.0; mage.x = -29.8; mage.z = 23.8;
    } else if (zone === 'storm') {
      hero.x = 34.0; hero.z = -10.0; mage.x = 31.8; mage.z = -9.2;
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
    onMessage('Duo restored! En garde!');
  }

  function restart() {
    if (prologueMode || prologueSnapshot) {
      prologueMode = false;
      prologueSnapshot = null;
    }
    leaderIdx = 0;
    combo = 0; maxCombo = 0; comboTimer = 0;
    hero.lv = 1; hero.exp = 0; hero.expNext = 80; hero.gold = 120; hero.shards = 2;
    hero.candy = 3; hero.walnut = 2; hero.veraRoot = 2; hero.elixir = 1; hero.risk = 0;
    hero.weaponIdx = 0; hero.unlockedAll = false;
    hero.yoannWxp = 0; hero.romainWxp = 0;
    hero.yoannSkin = 'steel'; hero.romainSkin = 'steel';
    hero.yoannSkillIdx = 0; hero.romainSkillIdx = 0;
    hero.summonGauge = 35; hero.activeSummon = 'phoenix'; hero.unlockedSummons = ['phoenix'];
    hero.openedChests = []; hero.tundraCrystalLit = false;
    hero.dungeonSwitches = [false, false];
    hero.dungeonChests = { dungeon1: false, dungeon2: false };
    hero.dungeonCleared = false;
    hero.maxHp = 190; hero.hp = 190; hero.maxMp = 60; hero.mp = 60;
    hero.stamina = 100; hero.chargeT = 0; hero.chargeTier = 0; hero.charging = false; hero.shear = 0;
    mage.maxHp = 150; mage.hp = 150; mage.maxMp = 90; mage.mp = 90;
    mage.stamina = 100; mage.chargeT = 0; mage.chargeTier = 0; mage.charging = false; mage.shear = 0;
    gameOver = false; victoryTriggered = false; prologueEnded = false;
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
    for (const ec of world.extraChests || []) world.setExtraChestOpened?.(ec.id, false);
    questHook?.reset?.();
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
      return { label: isTouch ? 'Talk to Master Alric' : '[E] Talk to Master Alric', shortTag: 'ALRIC' };
    }
    if (world.stelePos && Math.hypot(ld.x - world.stelePos.x, ld.z - world.stelePos.z) < 3.2) {
      return { label: isTouch ? 'Read Ancient Stele' : '[E] Read Ancient Stele', shortTag: 'STELE' };
    }
    for (let i = 0; i < world.seals.length; i++) {
      const s = world.seals[i];
      if (!s.active && Math.hypot(ld.x - s.x, ld.z - s.z) < 3.5) {
        return { label: isTouch ? `Activate ${s.label}` : `[E] Activate ${s.label}`, shortTag: 'SEAL' };
      }
    }
    if (Math.hypot(ld.x - world.shrinePos.x, ld.z - world.shrinePos.z) < 3.6) {
      return { label: isTouch ? 'Mana Stone · Heal 100%' : '[E] Mana Stone · Heal 100%', shortTag: 'HEAL' };
    }
    if (!world.chestOpened && Math.hypot(ld.x - world.chestPos.x, ld.z - world.chestPos.z) < 3.4) {
      return { label: isTouch ? 'Open Chest' : '[E] Open Chest', shortTag: 'CHEST' };
    }
    return null;
  }

  function useVeraRoot(camera) {
    if (hero.veraRoot <= 0) { onMessage('No Vera Root left!'); return false; }
    hero.veraRoot--; hero.risk = 0;
    audio.sfxHeal();
    const ld = getLeader();
    fx.popup(new THREE.Vector3(ld.x, ld.y + 2.3, ld.z), 'RISK → 0', '#7dffb2', camera, true);
    return true;
  }
  function useElixir(camera) {
    if (hero.elixir <= 0) { onMessage('No Royal Elixir left!'); return false; }
    hero.elixir--;
    hero.hp = hero.maxHp; hero.mp = hero.maxMp;
    mage.hp = mage.maxHp; mage.mp = mage.maxMp; hero.risk = 0;
    audio.sfxHeal();
    const ld = getLeader();
    fx.levelUpPillar?.(ld.x, ld.y, ld.z);
    fx.popup(new THREE.Vector3(ld.x, ld.y + 2.4, ld.z), '100% HP/MP', '#ffe878', camera, true);
    return true;
  }
  function cycleTacticsMode() {
    const order = ['balanced', 'aggro', 'support'];
    const labels = { balanced: 'Balanced', aggro: 'Aggressive', support: 'Heal & Support' };
    hero.tacticsMode = order[(order.indexOf(hero.tacticsMode) + 1) % order.length];
    onMessage(`AI Tactics: ${labels[hero.tacticsMode]}`);
    return hero.tacticsMode;
  }

  return {
    hero, mage, party, enemies, boss, projectiles, crystalOrbs, pendingHazards, roomEnemies, lootDrops,
    getLeader,
    getLeaderIdx: () => leaderIdx,
    getCombo: () => ({ combo, maxCombo, timer: comboTimer }),
    getActiveEnemies: () => (activeRoomId ? roomEnemies : enemies),
    swapLeader,
    performParry,
    activateSeal: igniteSeal,
    setTacticsHook(t) { tacticsHook = t; },
    setQuestHook(q) { questHook = q; },
    grantWeaponXp,
    addSummonGauge,
    castWeaponSkill,
    enterPrologueMode,
    exitPrologueMode,
    isPrologueMode: () => prologueMode,
    setWeaponSkin,
    selectWeaponSkill,
    markChestOpened,
    unlockSummon,
    setRoomClamp(fn) { roomClampFn = fn; },
    setRoomMode(roomId, spawnPos) {
      pendingHazards.length = 0;
      clearProjectiles();
      activeRoomId = roomId;
      roomEnemyGroup.visible = Boolean(roomId);
      if (roomId) {
        spawnRoomEnemies(roomId);
      } else {
        while (roomEnemies.length) {
          const re = roomEnemies.pop();
          roomEnemyGroup.remove(re.ent.group);
        }
      }
      if (spawnPos) {
        hero.x = spawnPos[0]; hero.z = spawnPos[1]; hero.y = roomId ? 0 : getWalkHeight(hero.x, hero.z);
        mage.x = spawnPos[0] - 1.5; mage.z = spawnPos[1] + 0.4; mage.y = roomId ? 0 : getWalkHeight(mage.x, mage.z);
      }
    },
    damageRoomEnemy(en, dmg, camera, isCrit = false, partMul = 1.0) { damageEnemy(en, dmg, camera, isCrit, partMul); },
    damageHeroDirect(dmg, camera) { damageLeader(dmg, camera); },
    grantGold(g) { hero.gold += g; },
    grantShards(s) { hero.shards += s; },
    useVeraRoot,
    useElixir,
    cycleTacticsMode,
    upgradeWeapon(idx) {
      const lv = hero.weaponLevels[idx] || 1;
      if (lv >= 5) return { ok: false, msg: 'Max level (Lv.5)' };
      const goldCost = lv * 90;
      const shardCost = lv;
      if (hero.gold < goldCost || hero.shards < shardCost) return { ok: false, msg: `Required: ${goldCost} Gold · ${shardCost} Shard(s)` };
      hero.gold -= goldCost; hero.shards -= shardCost;
      hero.weaponLevels[idx] = lv + 1;
      audio.sfxForgeHammer?.();
      fx.levelUpPillar?.(hero.x, hero.y, hero.z);
      return { ok: true, msg: `${WEAPONS[idx].name} → Lv.${lv + 1} (+28% DMG)` };
    },
    craftArmor() {
      if (hero.armorTier >= 3) return { ok: false, msg: 'Mythic Armor already forged' };
      const goldCost = (hero.armorTier + 1) * 120;
      const shardCost = hero.armorTier + 1;
      if (hero.gold < goldCost || hero.shards < shardCost) return { ok: false, msg: `Required: ${goldCost} Gold · ${shardCost} Shard(s)` };
      hero.gold -= goldCost; hero.shards -= shardCost;
      hero.armorTier++;
      hero.maxHp += 40; hero.hp = hero.maxHp;
      audio.sfxForgeHammer?.();
      return { ok: true, msg: `Armor Tier ${hero.armorTier} (-${hero.armorTier * 14}% damage, +40 HP)` };
    },
    equipRelic(id) {
      hero.relicId = id;
      audio.sfxSealActivate();
      return { ok: true, msg: `Equipped relic: ${id}` };
    },
    buyItem(kind) {
      const prices = { candy: [35, 'candy', 'Candy'], walnut: [45, 'walnut', 'Faerie Walnut'], veraRoot: [55, 'veraRoot', 'Vera Root'], elixir: [140, 'elixir', 'Royal Elixir'] };
      const p = prices[kind];
      if (!p) return { ok: false, msg: 'Unknown item' };
      if (hero.gold < p[0]) return { ok: false, msg: `Not enough Gold (${p[0]})` };
      hero.gold -= p[0]; hero[p[1]]++;
      audio.sfxCoinPickup?.(2);
      return { ok: true, msg: `Bought +1 ${p[2]}!` };
    },
    restAtInn() {
      hero.hp = hero.maxHp; hero.mp = hero.maxMp;
      mage.hp = mage.maxHp; mage.mp = mage.maxMp;
      hero.risk = 0;
      audio.sfxHeal();
      return { ok: true, msg: 'Peaceful rest: HP/MP 100%, RISK → 0!' };
    },
    claimBounty(id) {
      const b = hero.bounties.find((x) => x.id === id);
      if (!b || b.claimed) return { ok: false, msg: 'Bounty unavailable' };
      const have = hero.bestiary[id] || 0;
      if (have < b.need) return { ok: false, msg: `Progress: ${have}/${b.need}` };
      b.claimed = true; hero.gold += b.rewardGold; hero.shards += b.rewardShards;
      audio.sfxVictoryFanfare();
      return { ok: true, msg: `Bounty claimed! +${b.rewardGold} Gold, +${b.rewardShards} Shard(s)` };
    },
    saveToStorage,
    loadFromStorage() {
      try {
        const raw = localStorage.getItem('levier_ia_save_v3') || localStorage.getItem('levier_ia_save_v2');
        if (!raw) return false;
        const d = JSON.parse(raw);
        if (typeof d.gold === 'number') hero.gold = d.gold;
        if (typeof d.shards === 'number') hero.shards = d.shards;
        if (typeof d.candy === 'number') hero.candy = d.candy;
        if (typeof d.walnut === 'number') hero.walnut = d.walnut;
        if (typeof d.veraRoot === 'number') hero.veraRoot = d.veraRoot;
        if (typeof d.elixir === 'number') hero.elixir = d.elixir;
        if (typeof d.lv === 'number' && d.lv > hero.lv) { hero.lv = d.lv; hero.maxHp = 190 + (d.lv - 1) * 32; hero.hp = hero.maxHp; }
        if (Array.isArray(d.weaponLevels)) hero.weaponLevels = d.weaponLevels;
        if (typeof d.armorTier === 'number') hero.armorTier = d.armorTier;
        if (typeof d.relicId === 'string') hero.relicId = d.relicId;
        if (typeof d.yoannWxp === 'number') hero.yoannWxp = d.yoannWxp;
        if (typeof d.romainWxp === 'number') hero.romainWxp = d.romainWxp;
        if (typeof d.yoannSkin === 'string') hero.yoannSkin = d.yoannSkin;
        if (typeof d.romainSkin === 'string') hero.romainSkin = d.romainSkin;
        if (typeof d.yoannSkillIdx === 'number') hero.yoannSkillIdx = d.yoannSkillIdx;
        if (typeof d.romainSkillIdx === 'number') hero.romainSkillIdx = d.romainSkillIdx;
        if (Array.isArray(d.unlockedSummons) && d.unlockedSummons.length) hero.unlockedSummons = d.unlockedSummons;
        if (typeof d.activeSummon === 'string') hero.activeSummon = d.activeSummon;
        if (typeof d.summonGauge === 'number') hero.summonGauge = Math.min(100, Math.max(0, d.summonGauge));
        if (Array.isArray(d.openedChests)) hero.openedChests = d.openedChests.slice();
        if (d.dungeonChests && typeof d.dungeonChests === 'object') Object.assign(hero.dungeonChests, d.dungeonChests);
        if (d.prologueDone) hero.prologueDone = true;
        if (d.tundraCrystalLit) hero.tundraCrystalLit = true;
        if (d.bestiary) Object.assign(hero.bestiary, d.bestiary);
        if (d.dungeonCleared) hero.dungeonCleared = true;
        if (Array.isArray(d.discoveredZones)) d.discoveredZones.forEach((z) => hero.discoveredZones.add(z));
        if (Array.isArray(d.claimedBounties)) hero.bounties.forEach((b) => { if (d.claimedBounties.includes(b.id)) b.claimed = true; });
        if (d.quests && questHook?.deserialize) questHook.deserialize(d.quests);
        return true;
      } catch { return false; }
    },
    resetSave() {
      try {
        localStorage.removeItem('levier_ia_save_v3');
        localStorage.removeItem('levier_ia_save_v2');
      } catch {}
    },
    setCallbacks({ message, victory, bossEnter, bossPhase2, bossDefeated, orbDestroyed, chestOpened, onGameOver: goCb, onPrologueComplete: proCb }) {
      if (message) onMessage = message;
      if (victory) onVictory = victory;
      if (bossEnter) onBossEnter = bossEnter;
      if (bossPhase2) onBossPhase2 = bossPhase2;
      if (bossDefeated) onBossDefeated = bossDefeated;
      if (orbDestroyed) onOrbDestroyed = orbDestroyed;
      if (chestOpened) onChestOpened = chestOpened;
      if (goCb) onGameOver = goCb;
      if (proCb) onPrologueComplete = proCb;
    },
    setSSS(on) {
      sssEnabled = Boolean(on);
      const mul = sssEnabled ? 1.0 : 0.0;
      heroEnt.mat.uniforms.uSssStrength.value = 0.48 * mul;
      mageEnt.mat.uniforms.uSssStrength.value = 0.52 * mul;
      for (const en of enemies) {
        const base = en.baseSss ?? (en.isBoss ? 0.68 : en.type === 'golem' ? 0.5 : 0.58);
        en.ent.mat.uniforms.uSssStrength.value = base * mul;
      }
      for (const en of roomEnemies) {
        const base = en.isArchon ? 0.78 : en.type === 'golem' ? 0.45 : 0.56;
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
    update(t, dt, moveX, moveZ, holdAtk, dodgePressed, parryPressed, camera, combatActive = true, local2PInput = null) {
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
        const [cx, cz] = activeRoomId && roomClampFn
          ? roomClampFn(ld.x + nx * speed * dt, ld.z + nz * speed * dt, 0.65)
          : clampWorldPos(ld.x + nx * speed * dt, ld.z + nz * speed * dt, 0.65, barrierOpen);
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
          const surf = activeRoomId ? 'stone' : getSurfaceType(ld.x, ld.z);
          fx.footDust(ld.x, ld.y, ld.z, surf);
          audio.sfxStep(surf);
        }
      } else {
        ld.hopY *= 0.78;
        ld.leanZ *= 0.82;
        ld.stepAcc = 0.2;
      }
      ld.y = activeRoomId ? 0 : getWalkHeight(ld.x, ld.z);

      // Boss arena entry triggers pre-boss confrontation + boss OST crossfade (overworld only)
      if (!activeRoomId && combatActive && barrierOpen && ld.z < -12.3 && boss && boss.alive && !story.state.bossIntroPlayed && !gameOver) {
        audio.setTrack('boss');
        onBossEnter();
        story.triggerBossIntro();
      }

      // Companion follow AI + Local 2P override + smart support
      const activeEnemies = activeRoomId ? roomEnemies : enemies;
      if (local2PInput && combatActive && !gameOver) {
        const l2Len = Math.hypot(local2PInput.mx, local2PInput.mz);
        if (l2Len > 0.05) {
          const lnx = local2PInput.mx / Math.max(1, l2Len);
          const lnz = local2PInput.mz / Math.max(1, l2Len);
          const spd2 = fl.dodgeT > 0 ? 14.8 : 7.6;
          const [cfx, cfz] = activeRoomId && roomClampFn
            ? roomClampFn(fl.x + lnx * spd2 * dt, fl.z + lnz * spd2 * dt, 0.55)
            : clampWorldPos(fl.x + lnx * spd2 * dt, fl.z + lnz * spd2 * dt, 0.55, barrierOpen);
          fl.x = cfx; fl.z = cfz;
          fl.yaw = Math.atan2(lnx, lnz);
          if (Math.abs(lnx) > 0.1) fl.flip = fl.defaultFacesRight ? (lnx < 0 ? 1 : 0) : (lnx > 0 ? 1 : 0);
          fl.hopY = Math.abs(Math.sin(t * 13.0)) * 0.16;
          fl.leanZ = -lnx * 0.08;
        } else {
          fl.hopY *= 0.78;
          fl.leanZ *= 0.82;
        }
        if (local2PInput.roll && fl.dodgeT <= 0) {
          fl.dodgeT = 0.28;
          audio.sfxDodge();
        }
        if (local2PInput.parry && fl.parryCd <= 0) {
          fl.parryT = 0.34; fl.parryCd = 0.72;
          fx.parryShieldDome(fl.x, fl.y, fl.z);
        }
        fl.aiCd -= dt;
        if (local2PInput.atk && fl.aiCd <= 0) {
          fl.aiCd = 0.38; fl.castT = 0.26;
          let aimA = fl.yaw, bd = 14;
          for (const en of activeEnemies) {
            if (!en.alive) continue;
            const d = Math.hypot(en.x - fl.x, en.z - fl.z);
            if (d < bd) { bd = d; aimA = Math.atan2(en.x - fl.x, en.z - fl.z); }
          }
          spawnProjectile(fl, fl.x + Math.sin(aimA) * 12, fl.z + Math.cos(aimA) * 12, fl.id === 'romain' ? '#4af5e8' : '#ffd866', 13.8, 22 + hero.lv * 5, true, 0.38, 1.35);
          audio.sfxArcaneBolt();
        }
      } else {
        const targetFx = ld.x - Math.sin(ld.yaw) * 2.2 + (ld.id === 'romain' ? 1.3 : -1.3);
        const targetFz = ld.z - Math.cos(ld.yaw) * 2.2 + 0.9;
        const dfx = targetFx - fl.x, dfz = targetFz - fl.z;
        const dfDist = Math.hypot(dfx, dfz);
        if (dfDist > 0.4) {
          const ms = Math.min(7.5, dfDist * 2.6);
          const [cfx, cfz] = activeRoomId && roomClampFn
            ? roomClampFn(fl.x + (dfx / dfDist) * ms * dt, fl.z + (dfz / dfDist) * ms * dt, 0.55)
            : clampWorldPos(fl.x + (dfx / dfDist) * ms * dt, fl.z + (dfz / dfDist) * ms * dt, 0.55, barrierOpen);
          fl.x = cfx; fl.z = cfz;
          if (Math.abs(dfx) > 0.1) {
            fl.flip = fl.defaultFacesRight ? (dfx < 0 ? 1 : 0) : (dfx > 0 ? 1 : 0);
          }
        }
      }
      fl.y = activeRoomId ? 0 : getWalkHeight(fl.x, fl.z);

      // Mana regen (faster when Romain is active, boosted by weapon passive!)
      const yRankCur = getWeaponRank(hero.yoannWxp).rank;
      const rRankCur = getWeaponRank(hero.romainWxp).rank;
      const passivesCur = getPassiveMultipliers(yRankCur, rRankCur);
      mage.mp = Math.min(mage.maxMp, mage.mp + dt * (ld.id === 'romain' ? 5.8 : 2.6) * passivesCur.romainMpRegen);
      hero.mp = Math.min(hero.maxMp, hero.mp + dt * (prologueMode ? 6.0 : 1.1));
      if (mage.healCd > 0) mage.healCd -= dt;

      // Auto-heal leader (threshold tuned by tacticsMode, only during active combat)
      const healThresh = hero.tacticsMode === 'support' ? 0.70 : 0.45;
      if (combatActive && !gameOver && ld.hp < ld.maxHp * healThresh && mage.mp >= 10 && mage.healCd <= 0) {
        mage.healCd = hero.tacticsMode === 'support' ? 6.5 : 8.5;
        castSpell('heal', camera);
      }
      // Companion auto-attack nearest enemy (paused during title/dialogue/ring or local2P)
      if (!local2PInput) {
        fl.aiCd -= dt;
        const holdForSupport = hero.tacticsMode === 'support' && mage.mp < 20;
        if (combatActive && !holdForSupport && fl.aiCd <= 0 && !gameOver) {
          let best = null, bd = 11.5;
          for (const en of activeEnemies) {
            if (!en.alive) continue;
            const d = Math.hypot(en.x - fl.x, en.z - fl.z);
            if (d < bd) { bd = d; best = en; }
          }
          if (best) {
            fl.aiCd = hero.tacticsMode === 'aggro' ? 1.35 : (fl.id === 'romain' ? 2.4 : 2.1);
            fl.castT = 0.35;
            spawnProjectile(fl, best.x, best.z, fl.id === 'romain' ? '#4af5e8' : '#ffd866', 11.8, 16 + hero.lv * 4, true, 0.36, 1.4);
          } else {
            fl.aiCd = 0.5;
          }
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

      // Enemies & 2-phase Boss Vespera AI (overworld only)
      if (!activeRoomId) for (const en of enemies) {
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
          onMessage('Phase 2! Vespera summons Crystals — shatter them!');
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
        pr.y = (activeRoomId ? 0 : getWalkHeight(pr.x, pr.z)) + 1.05;
        pr.mesh.position.set(pr.x, pr.y, pr.z);
        pr.mesh.rotation.y += 10 * dt;
        let hit = false;
        const pPose = [1, 0, 0, 0, pr.x, pr.y, pr.z];
        if (pr.friendly) {
          for (const en of activeEnemies) {
            if (!en.alive) continue;
            if (testHitboxPair(pr.hb, pPose, en.hb, [1, 0, 0, 0, en.x, en.y + 0.9, en.z]).hit) {
              damageEnemy(en, pr.dmg, camera, false);
              if (getLeader().id === 'romain') tacticsHook?.openChainWindow(Math.min(3, Math.floor(combo / 2)));
              hit = true;
              break;
            }
          }
          if (!hit && !activeRoomId) {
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
      weaponVisuals.update(t, dt, hero, mage, hero.yoannSkin, hero.romainSkin, prologueMode ? 5 : yRankCur, prologueMode ? 5 : rRankCur);

      aliveEnemies.forEach((en, i) => {
        applyIdx(en.ent, 2 + i, en.x, en.y, en.z);
        en.ent.mat.uniforms.uTime.value = t;
        en.ent.mat.uniforms.uFlip.value = en.flip;
        if (en.type === 'rabite') {
          const hopWave = Math.cos(t * 10.4 + en.hopPhase * 2.0);
          en.ent.mat.uniforms.uSquash.value.set(1.0 + hopWave * 0.08, 1.0 - hopWave * 0.09);
        } else if (en.type === 'wraith') {
          en.ent.mat.uniforms.uFloatY.value = 0.22 + Math.sin(t * 3.0 + en.hopPhase) * 0.14;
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
        (activeRoomId ? roomEnemies.filter((e) => e.alive) : aliveEnemies).forEach((en) => {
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

      // Hide overworld enemies when inside a building or dungeon floor
      for (const en of enemies) {
        en.ent.group.visible = !activeRoomId && en.alive;
      }

      // Step & animate dungeon room enemies (Wraiths, Golems, Obsidian Archon)
      if (activeRoomId && roomEnemies.length) {
        for (const re of roomEnemies) {
          if (!re.alive) continue;
          if (re.flashT > 0) re.flashT -= dt;
          if (re.hitStun > 0) re.hitStun -= dt;
          if (re.atkCd > 0) re.atkCd -= dt;
          const dx = ld.x - re.x, dz = ld.z - re.z;
          const d = Math.hypot(dx, dz) || 1;
          re.flip = dx < 0 ? 1 : 0;
          if (combatActive && !gameOver && re.hitStun <= 0 && d < (re.isArchon ? 16 : 11)) {
            const stopD = re.isArchon ? 3.2 : 1.9;
            const spd = re.isArchon ? 2.4 : re.type === 'wraith' ? 3.1 : 2.1;
            if (d > stopD) {
              const nx = re.x + (dx / d) * spd * dt;
              const nz = re.z + (dz / d) * spd * dt;
              const [cx, cz] = roomClampFn ? roomClampFn(nx, nz, re.radius) : [nx, nz];
              re.x = cx; re.z = cz;
            } else if (re.atkCd <= 0) {
              re.atkCd = re.isArchon ? 2.0 : 2.2;
              damageLeader(re.isArchon ? 26 : re.type === 'golem' ? 18 : 14, camera);
            }
          }
          re.ent.group.position.set(re.x, 0, re.z);
          re.ent.mat.uniforms.uTime.value = t;
          re.ent.mat.uniforms.uFlip.value = re.flip;
          re.ent.mat.uniforms.uFlash.value = re.flashT > 0 ? 0.85 : 0;
          re.ent.mat.uniforms.uFloatY.value = re.isArchon ? 0.25 + Math.sin(t * 2.2) * 0.18 : re.type === 'wraith' ? 0.14 + Math.sin(t * 3.0 + re.hopPhase) * 0.1 : 0;
          if (camera) re.ent.mesh.rotation.y = Math.atan2(camera.position.x - re.x, camera.position.z - re.z) * 0.22;
        }
      }

      // Passive companion/room RISK decay & Magnetic Loot Orbs
      if (hero.risk > 0 && !combatActive) hero.risk = Math.max(0, hero.risk - dt * 10);
      for (let i = lootDrops.length - 1; i >= 0; i--) {
        const l = lootDrops[i];
        l.age += dt;
        l.vy -= 14 * dt;
        l.x += l.vx * dt; l.z += l.vz * dt; l.y += l.vy * dt;
        const floorY = activeRoomId ? 0.35 : getWalkHeight(l.x, l.z) + 0.35;
        if (l.y < floorY) { l.y = floorY; l.vy = Math.abs(l.vy) * 0.35; l.vx *= 0.6; l.vz *= 0.6; }
        const dx = ld.x - l.x, dy = (ld.y + 0.9) - l.y, dz = ld.z - l.z;
        const d = Math.hypot(dx, dy, dz);
        if (l.age > 0.35 && d < 6.5) {
          const pull = Math.min(18, 8 + (6.5 - d) * 2.5);
          l.x += (dx / Math.max(d, 0.05)) * pull * dt;
          l.y += (dy / Math.max(d, 0.05)) * pull * dt;
          l.z += (dz / Math.max(d, 0.05)) * pull * dt;
        }
        l.mesh.position.set(l.x, l.y, l.z);
        l.mesh.rotation.y = t * 4.5 + i;
        if (d < 1.05 || l.age > 12) {
          if (d < 1.05) {
            if (l.kind === 'gold') { hero.gold += l.value; fx.popup(new THREE.Vector3(ld.x, ld.y + 2.2, ld.z), `+${l.value} Gold`, '#ffe066', camera); }
            else if (l.kind === 'shard') { hero.shards += l.value; fx.popup(new THREE.Vector3(ld.x, ld.y + 2.4, ld.z), `+${l.value} Shard`, '#d59bff', camera, true); }
            else { ld.mp = Math.min(ld.maxMp, ld.mp + l.value); fx.popup(new THREE.Vector3(ld.x, ld.y + 2.2, ld.z), `+${l.value} MP`, '#5ef5eb', camera); }
            audio.sfxCoinPickup?.(lootCount++);
          }
          entityGroup.remove(l.mesh);
          l.mesh.geometry.dispose();
          l.mesh.material.dispose();
          lootDrops.splice(i, 1);
        }
      }
    },
  };
}
