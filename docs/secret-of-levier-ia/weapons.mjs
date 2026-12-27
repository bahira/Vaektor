// Signature evolving weapons (Levier Blade & XENO Scepter):
// Mastery Lv.1..5, unlockable Evolution Skins, Active Weapon Skills, Passives,
// pixel-locked sprite shader enchantment, tiny star-glint sprites, and attack-only crescent slash arcs.
import * as THREE from '../vendor/three.module.js';

export const WXP_THRESHOLDS = [0, 60, 160, 320, 550];

export const WEAPON_SKINS = [
  { id: 'steel',    name: 'Forged Steel',    reqRank: 1, blade: '#9be7ff', edge: '#e6faff', hilt: '#f5cb5c', aura: '#6ef7ff', glow: 0.35 },
  { id: 'emerald',  name: 'Runic Emerald',   reqRank: 2, blade: '#4df5a7', edge: '#d8ffec', hilt: '#5ef5eb', aura: '#4df5a7', glow: 0.55 },
  { id: 'solar',    name: 'Imperial Solar',  reqRank: 3, blade: '#ffd95e', edge: '#fff7cc', hilt: '#ff8a38', aura: '#ffe066', glow: 0.72 },
  { id: 'obsidian', name: 'Obsidian',        reqRank: 4, blade: '#c47dff', edge: '#ffd2f4', hilt: '#3b334f', aura: '#b87dff', glow: 0.85 },
  { id: 'astral',   name: 'Astral XENO',     reqRank: 5, blade: '#7af5ff', edge: '#ffffff', hilt: '#ffe478', aura: '#7af5ff', glow: 1.0  },
];

export const WEAPON_SKILLS = {
  yoann: [
    { id: 'aegis_break',   name: 'Aegis Break',     reqRank: 1, mp: 10, dmgMul: 1.65, radius: 3.8, hits: 1, color: '#6ef7ff', desc: 'Guard-breaking thrust (+Stun).' },
    { id: 'emerald_whirl', name: 'Emerald Whirl',   reqRank: 2, mp: 16, dmgMul: 1.35, radius: 5.2, hits: 2, color: '#4df5a7', desc: 'Double spinning AoE slash.' },
    { id: 'levier_judge',  name: 'Levier Judgment', reqRank: 3, mp: 22, dmgMul: 2.35, radius: 4.8, hits: 1, color: '#ffe066', desc: 'Solar blade crushing the core.' },
    { id: 'omni_xeno',     name: 'XENO Omnislash',  reqRank: 5, mp: 30, dmgMul: 1.05, radius: 6.4, hits: 5, color: '#7af5ff', desc: '5 astral strikes, guaranteed CRIT!' },
  ],
  romain: [
    { id: 'prism_nova',   name: 'Prismatic Nova',   reqRank: 1, mp: 12, dmgMul: 1.55, radius: 5.0, hits: 1, color: '#69f7ea', desc: 'Instant arcane shockwave.' },
    { id: 'aegis_dome',   name: 'Aegis Dome',       reqRank: 2, mp: 16, dmgMul: 0.8,  radius: 5.8, hits: 1, color: '#4df5a7', healPct: 0.35, riskDrop: 40, desc: 'Heal +35% HP & RISK −40.' },
    { id: 'ether_meteor', name: 'Aether Meteor',    reqRank: 3, mp: 24, dmgMul: 2.55, radius: 6.2, hits: 1, color: '#ff8a38', desc: 'Colossal falling star impact.' },
    { id: 'singularity',  name: 'XENO Singularity', reqRank: 5, mp: 32, dmgMul: 1.25, radius: 7.4, hits: 4, color: '#c47dff', desc: '4 gravity pulses + CRIT.' },
  ],
};

export const WEAPON_PASSIVES = {
  yoann: [
    { rank: 1, name: 'Keen Guard',     desc: 'Wider Parry window (+0.1s)' },
    { rank: 2, name: 'Razor Edge',     desc: '+18% Blade damage' },
    { rank: 3, name: 'Risk Mastery',   desc: '−25% incoming RISK buildup' },
    { rank: 4, name: 'Runic Siphon',   desc: '+4 MP on critical hit' },
    { rank: 5, name: 'Eternal Blade',  desc: '+15% permanent CRIT & astral sheen' },
  ],
  romain: [
    { rank: 1, name: 'Mana Flow',      desc: '+20% MP regeneration' },
    { rank: 2, name: 'Runic Echo',     desc: '+18% spell power' },
    { rank: 3, name: 'Overcharge',     desc: 'Orbs +1 radius & +20% speed' },
    { rank: 4, name: 'Time Master',    desc: 'Skill cooldowns −25%' },
    { rank: 5, name: 'Astral Harmony', desc: 'Summon gauge charges +35% faster' },
  ],
};

export function getWeaponRank(wxp = 0) {
  let rank = 1;
  for (let i = 1; i < WXP_THRESHOLDS.length; i++) {
    if (wxp >= WXP_THRESHOLDS[i]) rank = i + 1;
  }
  const curMin = WXP_THRESHOLDS[rank - 1];
  const nextMin = rank < 5 ? WXP_THRESHOLDS[rank] : WXP_THRESHOLDS[4];
  const pct = rank >= 5 ? 100 : Math.min(100, Math.round(((wxp - curMin) / Math.max(1, nextMin - curMin)) * 100));
  return { rank, wxp, curMin, nextMin, pct, isMax: rank >= 5 };
}

export function getWeaponSkin(skinId) {
  return WEAPON_SKINS.find((s) => s.id === skinId) || WEAPON_SKINS[0];
}

export function getUnlockedSkills(heroKey, rank) {
  return (WEAPON_SKILLS[heroKey] || []).filter((sk) => sk.reqRank <= rank);
}

export function getActivePassives(heroKey, rank) {
  return (WEAPON_PASSIVES[heroKey] || []).filter((p) => p.rank <= rank);
}

export function getPassiveMultipliers(yRank = 1, rRank = 1) {
  return {
    yoannDmgMul: 1 + (yRank >= 2 ? 0.18 : 0) + (yRank - 1) * 0.08,
    yoannCritBonus: yRank >= 5 ? 0.15 : 0,
    yoannRiskResist: yRank >= 3 ? 0.75 : 1.0,
    yoannParryBonus: yRank >= 1 ? 0.1 : 0,
    yoannCritMp: yRank >= 4 ? 4 : 0,
    romainDmgMul: 1 + (rRank >= 2 ? 0.18 : 0) + (rRank - 1) * 0.08,
    romainMpRegen: rRank >= 1 ? 1.2 : 1.0,
    summonChargeMul: rRank >= 5 ? 1.35 : 1.0,
  };
}

function makeStarGlintTex() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const cx = 32;
  const cy = 32;
  const rad = g.createRadialGradient(cx, cy, 0, cx, cy, 24);
  rad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  rad.addColorStop(0.28, 'rgba(255,255,255,0.65)');
  rad.addColorStop(0.7, 'rgba(255,255,255,0.08)');
  rad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  g.fillStyle = rad;
  g.fillRect(0, 0, 64, 64);

  g.fillStyle = 'rgba(255,255,255,0.95)';
  g.beginPath();
  g.moveTo(cx, 3);
  g.lineTo(cx + 3.5, cy - 3.5);
  g.lineTo(61, cy);
  g.lineTo(cx + 3.5, cy + 3.5);
  g.lineTo(cx, 61);
  g.lineTo(cx - 3.5, cy + 3.5);
  g.lineTo(3, cy);
  g.lineTo(cx - 3.5, cy - 3.5);
  g.closePath();
  g.fill();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeSlashArcTex() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 256);

  g.translate(128, 128);
  const start = -Math.PI * 0.62;
  const end = Math.PI * 0.28;
  const steps = 36;
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps;
    const t1 = (i + 1) / steps;
    const a0 = start + (end - start) * t0;
    const a1 = start + (end - start) * t1;
    const taper = Math.sin(t0 * Math.PI);
    const outerR = 112;
    const innerR = 112 - (6 + taper * 34);
    const grad = g.createRadialGradient(0, 0, innerR, 0, 0, outerR);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
    grad.addColorStop(0.55, `rgba(255,255,255,${(taper * 0.55).toFixed(3)})`);
    grad.addColorStop(0.88, `rgba(255,255,255,${(taper * 0.96).toFixed(3)})`);
    grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(0, 0, outerR, a0, a1 + 0.02);
    g.arc(0, 0, innerR, a1 + 0.02, a0, true);
    g.closePath();
    g.fill();
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Enhances Yoann's & Romain's painted weapons directly via pixel-locked shader uniforms
 * (zero duplicate floating 3D weapons), soft 4-point star-glint sprites, and an
 * attack/parry/skill-only crescent slash arc.
 */
export function createWeaponVisuals(heroEnt, mageEnt) {
  const starTex = makeStarGlintTex();
  const slashTex = makeSlashArcTex();

  // Attack / Parry / Skill-only crescent slash arc around Yoann (hidden when idle)
  const slashMat = new THREE.MeshBasicMaterial({
    map: slashTex,
    color: '#9be7ff',
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const slashMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 2.35), slashMat);
  slashMesh.position.set(0.0, 1.42, 0.22);
  slashMesh.renderOrder = 6;
  slashMesh.visible = false;
  heroEnt.group.add(slashMesh);

  // Subtle 4-point star glint locked to Yoann's painted sword tip (tracks mesh flip/squash/shear)
  const bladeGlintMat = new THREE.SpriteMaterial({
    map: starTex,
    color: '#e6faff',
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const bladeTipGlint = new THREE.Sprite(bladeGlintMat);
  bladeTipGlint.renderOrder = 7;
  bladeTipGlint.visible = false;
  heroEnt.mesh.add(bladeTipGlint);

  // Subtle 4-point star glint locked to Romain's painted scepter crystal
  const staffGlintMat = new THREE.SpriteMaterial({
    map: starTex,
    color: '#e6faff',
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const staffOrbGlint = new THREE.Sprite(staffGlintMat);
  staffOrbGlint.renderOrder = 7;
  staffOrbGlint.visible = false;
  mageEnt.mesh.add(staffOrbGlint);

  // Activate pixel-locked shader weapon enchantment modes on both hero billboards
  heroEnt.mat.uniforms.uWeaponMode.value = 1.0;
  mageEnt.mat.uniforms.uWeaponMode.value = 2.0;

  let swingT = 0;
  let swingParity = 0;
  let skillFlare = 0;
  let orbitOrbsRef = null;

  return {
    setOrbitOrbs(orbs) {
      orbitOrbsRef = orbs;
    },
    triggerSwing(parity = 0, flare = 0) {
      swingT = 0.28;
      swingParity = parity;
      skillFlare = Math.max(skillFlare, flare);
    },
    update(t, dt, hero, mage, ySkinId, rSkinId, yRank, rRank) {
      const ys = getWeaponSkin(ySkinId);
      const rs = getWeaponSkin(rSkinId);
      if (swingT > 0) swingT = Math.max(0, swingT - dt);
      if (skillFlare > 0) skillFlare = Math.max(0, skillFlare - dt * 1.8);

      // 1. Pixel-locked shader enchantment on Yoann's painted Levier Blade
      const yUni = heroEnt.mat.uniforms;
      yUni.uWeaponMode.value = 1.0;
      yUni.uWeaponSkinCol.value.set(ys.blade);
      yUni.uWeaponEdgeCol.value.set(ys.edge);
      yUni.uWeaponGlow.value = 0.25 + (yRank - 1) * 0.14 + skillFlare * 0.45 + (swingT > 0 ? 0.35 : 0);

      // 2. Pixel-locked shader enchantment on Romain's painted XENO Scepter crystal
      const rUni = mageEnt.mat.uniforms;
      rUni.uWeaponMode.value = 2.0;
      rUni.uWeaponSkinCol.value.set(rs.blade);
      rUni.uWeaponEdgeCol.value.set(rs.edge);
      rUni.uWeaponGlow.value = 0.22 + (rRank - 1) * 0.14 + (mage.castT > 0 ? 0.45 : 0) + skillFlare * 0.35;

      // Tint Romain's sleek orbiting spheres with active skin colors
      if (orbitOrbsRef && orbitOrbsRef.length >= 2) {
        orbitOrbsRef[0].material.color.set(rs.blade);
        orbitOrbsRef[1].material.color.set(rs.hilt);
      }

      // 3. Attack / Parry / Skill-ONLY crescent slash arc (invisible when idle)
      const showSlash = swingT > 0 || hero.parryT > 0 || skillFlare > 0.05;
      slashMesh.visible = showSlash;
      if (showSlash) {
        const side = hero.flip ? -1 : 1;
        slashMat.color.set(hero.parryT > 0 ? '#fff4a8' : ys.blade);
        const arcScale = 0.92 + (yRank - 1) * 0.04 + skillFlare * 0.12;
        if (swingT > 0) {
          const k = 1 - swingT / 0.28;
          slashMat.opacity = Math.sin(k * Math.PI) * (0.86 + skillFlare * 0.12);
          slashMesh.scale.set(side * arcScale, arcScale * (swingParity ? -1 : 1), 1);
          slashMesh.rotation.set(0.22, side * 0.18, (swingParity ? 1 : -1) * (-0.95 + k * 2.15) * side);
          slashMesh.position.set(side * 0.22, 1.42 + hero.hopY * 0.35, 0.26);
        } else if (hero.parryT > 0) {
          slashMat.opacity = 0.65;
          slashMesh.scale.set(side * 0.78, 0.78, 1);
          slashMesh.rotation.set(0, 0, side * 0.15 + Math.sin(t * 14) * 0.06);
          slashMesh.position.set(side * 0.42, 1.42, 0.28);
        } else {
          slashMat.opacity = Math.min(0.85, skillFlare * 0.75);
          slashMesh.scale.set(side * arcScale * 1.08, arcScale * 1.08, 1);
          slashMesh.rotation.set(0.3, 0, t * 7.5 * side);
          slashMesh.position.set(0, 1.42, 0.26);
        }
      }

      // 4. Tiny 4-point star glints locked onto actual painted weapon tips
      const showBladeGlint = yRank >= 3 || swingT > 0 || skillFlare > 0.05;
      bladeTipGlint.visible = showBladeGlint;
      if (showBladeGlint) {
        const sideY = hero.flip > 0.5 ? -1 : 1;
        bladeTipGlint.position.set(sideY * 0.88, 1.91, 0.08);
        bladeGlintMat.color.set(ys.edge);
        const pulse = 0.72 + 0.28 * Math.sin(t * 5.2);
        const s = 0.24 + Math.min(0.22, (yRank - 3) * 0.05 + skillFlare * 0.14 + (swingT > 0 ? 0.12 : 0));
        bladeTipGlint.scale.set(s * pulse, s * pulse, 1);
        bladeGlintMat.opacity = Math.min(0.92, (0.38 + (yRank >= 5 ? 0.28 : 0) + skillFlare * 0.35 + (swingT > 0 ? 0.35 : 0)) * pulse);
      }

      const showStaffGlint = rRank >= 2 || mage.castT > 0 || skillFlare > 0.05;
      staffOrbGlint.visible = showStaffGlint;
      if (showStaffGlint) {
        const sideR = mage.flip > 0.5 ? 1 : -1;
        staffOrbGlint.position.set(sideR * 0.50, 1.88, 0.08);
        staffGlintMat.color.set(rs.edge);
        const pulse = 0.75 + 0.25 * Math.sin(t * 4.6 + 1.2);
        const s = 0.28 + Math.min(0.24, (rRank - 2) * 0.04 + (mage.castT > 0 ? 0.16 : 0) + skillFlare * 0.12);
        staffOrbGlint.scale.set(s * pulse, s * pulse, 1);
        staffGlintMat.opacity = Math.min(0.95, (0.42 + (rRank >= 4 ? 0.26 : 0) + (mage.castT > 0 ? 0.35 : 0) + skillFlare * 0.28) * pulse);
      }
    },
  };
}
