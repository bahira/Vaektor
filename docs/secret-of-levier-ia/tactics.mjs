// Vagrant Story Battle Sphere targeting (3D SE(3) dome), breakable enemy parts,
// Chain-Timing (!) escalation window, and dynamic Style Rank (D -> SSS).
import * as THREE from '../vendor/three.module.js';
import { exp } from './se3.mjs';

export const ENEMY_PARTS = {
  boss: [
    { id: 'wings',  name: "Ailes d'Émeraude",  hitBase: 88, critBase: 16, dmgMul: 1.25, hpPct: 0.28, effect: 'Ralentit Vespera', yOff: 3.4, xOff: -1.4 },
    { id: 'scythe', name: "Faux d'Obsidienne", hitBase: 78, critBase: 20, dmgMul: 1.45, hpPct: 0.30, effect: 'Réduit ATK -35%', yOff: 2.3, xOff: 1.4 },
    { id: 'core',   name: 'Cœur du Sceau',     hitBase: 68, critBase: 32, dmgMul: 1.85, hpPct: 0.34, effect: 'Stun + Éclats',   yOff: 2.8, xOff: 0.0 },
  ],
  archon: [
    { id: 'shield', name: "Bouclier d'Égide",  hitBase: 92, critBase: 14, dmgMul: 1.2,  hpPct: 0.30, effect: 'Brise la Garde',  yOff: 2.5, xOff: 1.6 },
    { id: 'crown',  name: 'Couronne Runique',  hitBase: 76, critBase: 24, dmgMul: 1.5,  hpPct: 0.24, effect: 'Coupe la Magie',  yOff: 4.9, xOff: 0.0 },
    { id: 'heart',  name: "Cœur d'Obsidienne", hitBase: 62, critBase: 38, dmgMul: 2.1,  hpPct: 0.36, effect: 'CRIT + Explosion',yOff: 3.1, xOff: 0.0 },
  ],
  golem: [
    { id: 'body',   name: 'Armure de Mousse',  hitBase: 95, critBase: 10, dmgMul: 1.0,  hpPct: 0.55, effect: 'Cible sûre',      yOff: 1.3, xOff: 0.0 },
    { id: 'core',   name: 'Noyau Runique',     hitBase: 74, critBase: 28, dmgMul: 1.65, hpPct: 0.38, effect: 'CRIT + Éclats',   yOff: 2.0, xOff: 0.0 },
  ],
  wraith: [
    { id: 'body',   name: 'Spectre d\'Armure', hitBase: 94, critBase: 12, dmgMul: 1.05, hpPct: 0.55, effect: 'Cible sûre',      yOff: 1.3, xOff: 0.0 },
    { id: 'core',   name: 'Lanternes d\'Âme',  hitBase: 72, critBase: 30, dmgMul: 1.72, hpPct: 0.35, effect: 'CRIT + Drain MP', yOff: 2.2, xOff: 0.0 },
  ],
  rabite: [
    { id: 'body',   name: 'Corps',             hitBase: 98, critBase: 14, dmgMul: 1.15, hpPct: 1.0,  effect: 'Coup net',        yOff: 0.6, xOff: 0.0 },
  ],
};

export const CHAIN_ABILITIES = [
  { step: 1, name: 'Frappe Vive',     dmgMul: 1.25, healPct: 0,    color: '#6ef7ff' },
  { step: 2, name: 'Fureur Écarlate', dmgMul: 1.45, healPct: 0.08, color: '#ff6e7a' },
  { step: 3, name: 'Brise-Sceau',     dmgMul: 1.75, healPct: 0.0,  color: '#ffcf5c', aoe: true },
  { step: 4, name: 'OVERDRIVE XENO',  dmgMul: 2.10, healPct: 0.12, color: '#b87dff', guaranteeCrit: true, aoe: true },
];

export const STYLE_RANKS = ['D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];

export function createTacticsSystem(scene) {
  // 3D Geodesic Battle Sphere dome + 2 counter-rotating SE(3) rings
  const domeGroup = new THREE.Group();
  domeGroup.visible = false;
  scene.add(domeGroup);

  const wireGeo = new THREE.IcosahedronGeometry(1.0, 1);
  const wireMat = new THREE.MeshBasicMaterial({
    color: '#f5cb5c', wireframe: true, transparent: true, opacity: 0.34,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const wireMesh = new THREE.Mesh(wireGeo, wireMat);

  const ringA = new THREE.Mesh(
    new THREE.TorusGeometry(1.0, 0.015, 6, 48),
    new THREE.MeshBasicMaterial({ color: '#5ef5eb', transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  ringA.rotation.x = Math.PI * 0.5;
  const ringB = new THREE.Mesh(
    new THREE.TorusGeometry(1.0, 0.012, 6, 48),
    new THREE.MeshBasicMaterial({ color: '#ffe478', transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  ringB.rotation.y = Math.PI * 0.35;

  const marker = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.28, 0),
    new THREE.MeshBasicMaterial({ color: '#ffcf5c', transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthTest: false })
  );
  marker.renderOrder = 25;
  marker.visible = false;
  scene.add(marker);

  domeGroup.add(wireMesh, ringA, ringB);

  let open = false;
  let radius = 4.5;
  let inRange = [];
  let enemyIdx = 0;
  let partIdx = 0;

  // Chain timing state
  let chainActive = false;
  let chainT = 0;
  let chainDur = 0.48;
  let chainStep = 0;
  let chainConsumed = false;

  // Style rank meter
  let styleScore = 0;
  let styleDecayT = 0;

  const tmpVec = new THREE.Vector3();

  function ensureEnemyParts(en) {
    if (!en) return [];
    if (!en.parts) {
      const tpl = ENEMY_PARTS[en.type] || ENEMY_PARTS.rabite;
      en.parts = tpl.map((p) => ({
        ...p,
        maxHp: Math.max(18, Math.round(en.maxHp * p.hpPct)),
        hp: Math.max(18, Math.round(en.maxHp * p.hpPct)),
        broken: false,
      }));
    }
    return en.parts;
  }

  return {
    isOpen: () => open,
    ensureEnemyParts,
    open(leader, enemies, range = 5.5) {
      radius = Math.max(3.6, range * 1.45);
      inRange = enemies
        .filter((e) => e.alive && Math.hypot(e.x - leader.x, e.z - leader.z) <= radius + e.radius)
        .sort((a, b) => Math.hypot(a.x - leader.x, a.z - leader.z) - Math.hypot(b.x - leader.x, b.z - leader.z));
      if (!inRange.length) {
        // Fallback: allow scanning closest alive enemy even slightly beyond range
        const closest = enemies.filter((e) => e.alive).sort((a, b) => Math.hypot(a.x - leader.x, a.z - leader.z) - Math.hypot(b.x - leader.x, b.z - leader.z))[0];
        if (closest) {
          inRange = [closest];
          radius = Math.max(radius, Math.hypot(closest.x - leader.x, closest.z - leader.z) + closest.radius + 0.5);
        }
      }
      enemyIdx = 0;
      partIdx = 0;
      open = inRange.length > 0;
      domeGroup.visible = open;
      marker.visible = open;
      if (open) ensureEnemyParts(inRange[0]);
      return open;
    },
    close() {
      open = false;
      domeGroup.visible = false;
      marker.visible = false;
    },
    cycleEnemy(dir = 1) {
      if (!inRange.length) return;
      enemyIdx = (enemyIdx + dir + inRange.length) % inRange.length;
      partIdx = 0;
      ensureEnemyParts(inRange[enemyIdx]);
    },
    selectPart(idx) {
      const en = inRange[enemyIdx];
      if (!en) return;
      const parts = ensureEnemyParts(en);
      partIdx = ((idx % parts.length) + parts.length) % parts.length;
    },
    getSelectedTarget() {
      const en = inRange[enemyIdx];
      if (!en || !en.alive) return null;
      const parts = ensureEnemyParts(en);
      const part = parts[Math.min(partIdx, parts.length - 1)];
      return { enemy: en, part, partIdx, parts, enemyIdx, enemyCount: inRange.length };
    },
    getOverlayData(leader, risk, camera) {
      if (!open || !inRange.length) return null;
      const en = inRange[enemyIdx];
      if (!en || !en.alive) return null;
      const parts = ensureEnemyParts(en);
      const riskHitPenalty = Math.min(28, risk * 0.28);
      const riskCritBonus = Math.min(35, risk * 0.35);
      const mapped = parts.map((p, idx) => {
        const hitPct = Math.max(38, Math.min(99, Math.round(p.hitBase - riskHitPenalty + (p.broken ? 10 : 0))));
        const critPct = Math.max(5, Math.min(95, Math.round(p.critBase + riskCritBonus)));
        let sx = window.innerWidth * 0.5, sy = window.innerHeight * 0.4;
        if (camera) {
          tmpVec.set(en.x + p.xOff, en.y + p.yOff, en.z).project(camera);
          sx = (tmpVec.x * 0.5 + 0.5) * window.innerWidth;
          sy = (-tmpVec.y * 0.5 + 0.5) * window.innerHeight;
        }
        return { ...p, idx, selected: idx === partIdx, hitPct, critPct, screenX: sx, screenY: sy };
      });
      return {
        enemyName: en.isArchon ? "L'Archonte d'Obsidienne" : en.isBoss ? 'Vespera' : en.type === 'golem' ? 'Golem de Mousse' : en.type === 'wraith' ? 'Spectre Runique' : 'Lapynx',
        enemyHp: en.hp, enemyMaxHp: en.maxHp,
        parts: mapped,
        selectedIdx: partIdx,
        distance: Math.hypot(en.x - leader.x, en.z - leader.z),
      };
    },

    // --- Chain-Timing (!) ---
    openChainWindow(step = 0) {
      chainActive = true;
      chainT = 0;
      chainConsumed = false;
      chainStep = Math.min(CHAIN_ABILITIES.length - 1, step);
    },
    tryChainInput() {
      if (!chainActive || chainConsumed) return null;
      if (chainT >= 0.06 && chainT <= 0.44) {
        chainConsumed = true;
        chainActive = false;
        const ability = CHAIN_ABILITIES[Math.min(CHAIN_ABILITIES.length - 1, chainStep)];
        this.addStyle(18 + ability.step * 6);
        return ability;
      }
      return null;
    },
    resetChain() {
      chainActive = false;
      chainConsumed = false;
      chainStep = 0;
    },
    getChainState() {
      if (!chainActive) return { active: false, progress: 0, inSweetSpot: false, nextName: '' };
      const ab = CHAIN_ABILITIES[Math.min(CHAIN_ABILITIES.length - 1, chainStep)];
      return {
        active: true,
        progress: Math.min(1, chainT / chainDur),
        inSweetSpot: chainT >= 0.06 && chainT <= 0.44,
        nextName: ab.name,
        color: ab.color,
      };
    },

    // --- Style Rank (D -> SSS) ---
    addStyle(pts) {
      styleScore = Math.min(100, styleScore + pts);
      styleDecayT = 3.2;
    },
    penalizeStyle(pts = 20) {
      styleScore = Math.max(0, styleScore - pts);
    },
    getStyleRank() {
      const idx = Math.min(STYLE_RANKS.length - 1, Math.floor(styleScore / 15));
      return { rank: STYLE_RANKS[idx], score: Math.round(styleScore), idx };
    },
    reset() {
      this.close();
      this.resetChain();
      styleScore = 0;
      styleDecayT = 0;
    },

    update(t, rawDt, leader) {
      if (chainActive) {
        chainT += rawDt;
        if (chainT >= chainDur) {
          chainActive = false;
        }
      }
      if (styleDecayT > 0) {
        styleDecayT -= rawDt;
      } else if (styleScore > 0) {
        styleScore = Math.max(0, styleScore - rawDt * 7.5);
      }

      if (!open || !leader) return;
      // Rotate Battle Sphere dome using vaektor.wasm SE(3) exp()
      const pose = exp([0, 0, 0], [0.0, t * 0.45, 0]);
      domeGroup.position.set(leader.x, leader.y + 0.9, leader.z);
      domeGroup.scale.setScalar(radius);
      wireMesh.quaternion.set(pose[1], pose[2], pose[3], pose[0]);
      ringA.rotation.z = -t * 1.1;
      ringB.rotation.x = t * 0.9;

      const sel = this.getSelectedTarget();
      if (sel) {
        marker.visible = true;
        marker.position.set(sel.enemy.x + sel.part.xOff, sel.enemy.y + sel.part.yOff + Math.sin(t * 7.0) * 0.14, sel.enemy.z);
        marker.rotation.y = t * 4.5;
        marker.material.color.set(sel.part.broken ? '#888888' : '#ffcf5c');
      } else {
        this.close();
      }
    },
  };
}
