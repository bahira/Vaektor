// Signature evolving weapons (Lame Levier & Sceptre XENO):
// Mastery Lv.1..5, unlockable Evolution Skins, Active Weapon Skills, Passives, and animated 3D attachments.
import * as THREE from '../vendor/three.module.js';

export const WXP_THRESHOLDS = [0, 60, 160, 320, 550];

export const WEAPON_SKINS = [
  { id: 'steel',    name: 'Acier Forgé',      reqRank: 1, blade: '#9be7ff', edge: '#e6faff', hilt: '#f5cb5c', aura: '#6ef7ff', glow: 0.35 },
  { id: 'emerald',  name: 'Émeraude Runique', reqRank: 2, blade: '#4df5a7', edge: '#d8ffec', hilt: '#5ef5eb', aura: '#4df5a7', glow: 0.55 },
  { id: 'solar',    name: 'Solaire Impérial', reqRank: 3, blade: '#ffd95e', edge: '#fff7cc', hilt: '#ff8a38', aura: '#ffe066', glow: 0.72 },
  { id: 'obsidian', name: 'Obsidienne',       reqRank: 4, blade: '#c47dff', edge: '#ffd2f4', hilt: '#3b334f', aura: '#b87dff', glow: 0.85 },
  { id: 'astral',   name: 'XENO Astral',      reqRank: 5, blade: '#7af5ff', edge: '#ffffff', hilt: '#ffe478', aura: '#7af5ff', glow: 1.0  },
];

export const WEAPON_SKILLS = {
  yoann: [
    { id: 'aegis_break', name: 'Brise-Égide',         reqRank: 1, mp: 10, dmgMul: 1.65, radius: 3.8, hits: 1, color: '#6ef7ff', desc: 'Estoc brisant la garde (+Stun).' },
    { id: 'emerald_whirl', name: 'Tourbillon Émeraude', reqRank: 2, mp: 16, dmgMul: 1.35, radius: 5.2, hits: 2, color: '#4df5a7', desc: 'Double rotation AoE tout autour.' },
    { id: 'levier_judge', name: 'Jugement Levier',     reqRank: 3, mp: 22, dmgMul: 2.35, radius: 4.8, hits: 1, color: '#ffe066', desc: 'Lame solaire écrasant le cœur.' },
    { id: 'omni_xeno', name: 'Omnislash XENO',         reqRank: 5, mp: 30, dmgMul: 1.05, radius: 6.4, hits: 5, color: '#7af5ff', desc: '5 frappes astrales garanties CRIT !' },
  ],
  romain: [
    { id: 'prism_nova', name: 'Nova Prismatique',  reqRank: 1, mp: 12, dmgMul: 1.55, radius: 5.0, hits: 1, color: '#69f7ea', desc: 'Onde arcanique instantanée.' },
    { id: 'aegis_dome', name: "Dôme d'Égide",      reqRank: 2, mp: 16, dmgMul: 0.8,  radius: 5.8, hits: 1, color: '#4df5a7', healPct: 0.35, riskDrop: 40, desc: 'Soin +35% HP & RISK −40.' },
    { id: 'ether_meteor', name: "Météore d'Éther", reqRank: 3, mp: 24, dmgMul: 2.55, radius: 6.2, hits: 1, color: '#ff8a38', desc: 'Chute stellaire colossale.' },
    { id: 'singularity', name: 'Singularité XENO', reqRank: 5, mp: 32, dmgMul: 1.25, radius: 7.4, hits: 4, color: '#c47dff', desc: '4 impulsions gravitiques + CRIT.' },
  ],
};

export const WEAPON_PASSIVES = {
  yoann: [
    { rank: 1, name: 'Garde Vive',       desc: 'Fenêtre Parade élargie (+0.1s)' },
    { rank: 2, name: 'Fil Acéré',        desc: '+18% dégâts de Lame' },
    { rank: 3, name: 'Maîtrise du Risque', desc: '−25% pénalité de RISK reçu' },
    { rank: 4, name: 'Siphon Runique',   desc: '+4 MP par frappe critique' },
    { rank: 5, name: 'Lame Éternelle',   desc: '+15% CRIT permanent & éclat astral' },
  ],
  romain: [
    { rank: 1, name: 'Flux Mana',        desc: '+20% régénération PM' },
    { rank: 2, name: 'Écho Runique',     desc: '+18% puissance magique' },
    { rank: 3, name: 'Surcharge',        desc: 'Orbes +1 rayon & +20% vitesse' },
    { rank: 4, name: 'Maître du Temps',  desc: 'Cooldown compétences −25%' },
    { rank: 5, name: 'Harmonie Astrale', desc: 'Jauge Invocation +35% plus vite' },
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

/**
 * Mounts sculpted, evolving, animated 3D weapon attachments directly onto Yoann & Romain billboards.
 * Same signature weapons stay equipped while visually evolving through skins + floating shards + mandala rings!
 */
export function createWeaponVisuals(heroEnt, mageEnt) {
  // --- Yoann's evolving 3D Lame Levier ---
  const bladePivot = new THREE.Group();
  bladePivot.position.set(0.45, 1.05, 0.28);
  heroEnt.group.add(bladePivot);

  const gripMat = new THREE.MeshStandardMaterial({ color: '#4a3220', roughness: 0.75 });
  const hiltMat = new THREE.MeshStandardMaterial({ color: '#f5cb5c', roughness: 0.3, metalness: 0.85, emissive: '#593b0a', emissiveIntensity: 0.4 });
  const bladeMat = new THREE.MeshBasicMaterial({ color: '#9be7ff', transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false });
  const edgeMat = new THREE.MeshBasicMaterial({ color: '#e6faff', transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false });

  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.34, 6), gripMat);
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.075, 0.1), hiltMat);
  guard.position.y = 0.19;
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.28, 0.03), bladeMat);
  blade.position.y = 0.86;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.28, 4), edgeMat);
  tip.position.y = 1.62;
  tip.rotation.y = Math.PI * 0.25;
  const core = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.18, 0.042), edgeMat);
  core.position.y = 0.86;

  // Floating evolution shards around Yoann's blade (visible Rank >= 3)
  const shardGroup = new THREE.Group();
  shardGroup.position.y = 0.9;
  const shards = [0, 1, 2].map((i) => {
    const sm = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), edgeMat);
    const a = (i * Math.PI * 2) / 3;
    sm.position.set(Math.cos(a) * 0.32, Math.sin(a) * 0.18, Math.sin(a) * 0.22);
    shardGroup.add(sm);
    return sm;
  });
  bladePivot.add(grip, guard, blade, tip, core, shardGroup);

  // --- Romain's evolving 3D Sceptre XENO mandala ring & astral prisms ---
  const staffHalo = new THREE.Group();
  staffHalo.position.set(0, 1.38, 0.08);
  mageEnt.group.add(staffHalo);

  const haloMat = new THREE.MeshBasicMaterial({ color: '#69f7ea', transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false });
  const crownMat = new THREE.MeshBasicMaterial({ color: '#ffe478', transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false });
  const mandala = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.024, 6, 42), haloMat);
  mandala.rotation.x = Math.PI * 0.5;
  const crown = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.026, 6, 28), crownMat);
  crown.position.y = 0.96;
  crown.rotation.x = Math.PI * 0.5;
  const prisms = [0, 1, 2].map((i) => {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), i === 2 ? crownMat : haloMat);
    const a = (i * Math.PI * 2) / 3;
    m.position.set(Math.cos(a) * 1.12, 0.1, Math.sin(a) * 1.12);
    staffHalo.add(m);
    return m;
  });
  staffHalo.add(mandala, crown);

  let swingT = 0;
  let swingParity = 0;
  let skillFlare = 0;

  return {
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

      // Update Yoann blade appearance
      bladeMat.color.set(ys.blade);
      edgeMat.color.set(ys.edge);
      hiltMat.color.set(ys.hilt);
      hiltMat.emissive.set(ys.aura);
      bladeMat.opacity = 0.65 + ys.glow * 0.3 + skillFlare * 0.25;
      const side = hero.flip ? -1 : 1;
      bladePivot.position.set(side * 0.52, 1.05 + hero.hopY * 0.5, 0.26);

      if (hero.parryT > 0) {
        bladePivot.rotation.set(0.1, 0, side * 0.2);
      } else if (swingT > 0) {
        const k = 1 - swingT / 0.28;
        const arc = (swingParity ? 1 : -1) * (-1.35 + k * 2.95) * side;
        bladePivot.rotation.set(0.45, arc * 0.4, arc);
      } else {
        bladePivot.rotation.set(0.12, 0, side * (-0.52 + Math.sin(t * 2.8) * 0.08));
      }
      const bScale = 0.88 + (yRank - 1) * 0.08 + skillFlare * 0.25;
      bladePivot.scale.setScalar(bScale);
      shardGroup.visible = yRank >= 3;
      if (shardGroup.visible) {
        shardGroup.rotation.y = t * (2.6 + skillFlare * 5);
        shards.forEach((s, i) => { s.rotation.x = t * 3 + i; });
      }

      // Update Romain evolving Sceptre XENO mandala & astral crown
      haloMat.color.set(rs.blade);
      crownMat.color.set(rs.hilt);
      mandala.visible = rRank >= 2;
      crown.visible = rRank >= 4;
      prisms[2].visible = rRank >= 3;
      staffHalo.rotation.y = t * (1.4 + (mage.castT > 0 ? 3.2 : 0) + skillFlare * 4);
      const rScale = 0.9 + (rRank - 1) * 0.06 + (mage.castT > 0 ? 0.14 : 0);
      staffHalo.scale.setScalar(rScale);
      prisms.forEach((p, i) => { p.position.y = Math.sin(t * 3.6 + i * 2.1) * 0.14; });
    },
  };
}
