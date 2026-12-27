// Final Fantasy-style Grand Guardian Summons:
// Ignis-Solaris (Phoenix), Léviathan-XENO (Sea Dragon), Valkyrie-Astrale (6-Wing Seraph + 12 SE(3) spears!).
import * as THREE from '../vendor/three.module.js';
import { createBillboardEntity, loadSpriteTex } from './sprites.mjs';
import { batchExp } from './se3.mjs';

export const SUMMON_DEFS = {
  phoenix: {
    id: 'phoenix', name: 'Ignis-Solaris', title: 'Renaissance Solaire',
    file: 'summon-phoenix.webp', color: '#ff9d3b', tint: '#5c1f08',
    dmgBase: 360, healPct: 0.6, desc: 'Flammes solaires AoE + Soin 60% HP & Résurrection',
  },
  leviathan: {
    id: 'leviathan', name: 'Léviathan-XENO', title: 'Raz-de-Marée Runique',
    file: 'summon-leviathan.webp', color: '#46f5e6', tint: '#0a3a4a',
    dmgBase: 410, mpRestore: true, stunSec: 2.2, desc: 'Vague abyssale AoE + Stun 2.2s + 100% MP',
  },
  valkyrie: {
    id: 'valkyrie', name: 'Valkyrie-Astrale', title: 'Pluie des 12 Lances SE(3)',
    file: 'summon-valkyrie.webp', color: '#ffe478', tint: '#281e42',
    dmgBase: 520, breakPart: true, resetRisk: true, desc: '12 lances géométriques · Brise-Partie & RISK → 0',
  },
};

export function createSummonSystem(scene, assetsDir = './assets/levier-ia/') {
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);

  const entities = {};
  for (const def of Object.values(SUMMON_DEFS)) {
    const tex = loadSpriteTex(assetsDir + def.file);
    const ent = createBillboardEntity(tex, 8.2, 1.0, {
      sssStrength: 0.85, sssColor: def.color, shadowRadius: 0.01, shadowOpacity: 0.0, breath: 0.018,
      transparent: true, depthWrite: false, alphaTest: 0.08,
    });
    ent.group.visible = false;
    root.add(ent.group);
    entities[def.id] = ent;
  }

  // Grand rotating invocation magic circle on the ground
  const circleGroup = new THREE.Group();
  const cOuter = new THREE.Mesh(
    new THREE.RingGeometry(4.4, 4.9, 64),
    new THREE.MeshBasicMaterial({ color: '#ffe478', transparent: true, opacity: 0.82, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  cOuter.rotation.x = -Math.PI * 0.5;
  const cInner = new THREE.Mesh(
    new THREE.RingGeometry(2.6, 2.85, 48),
    new THREE.MeshBasicMaterial({ color: '#69f7ea', transparent: true, opacity: 0.72, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  cInner.rotation.x = -Math.PI * 0.5;
  const cDisc = new THREE.Mesh(
    new THREE.CircleGeometry(4.4, 36),
    new THREE.MeshBasicMaterial({ color: '#ffcf5c', transparent: true, opacity: 0.16, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  cDisc.rotation.x = -Math.PI * 0.5;
  circleGroup.add(cOuter, cInner, cDisc);
  root.add(circleGroup);

  // 12 SE(3)-animated celestial spears for Valkyrie-Astrale
  const spearGroup = new THREE.Group();
  spearGroup.visible = false;
  const spearMat = new THREE.MeshBasicMaterial({ color: '#ffe878', transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false });
  const spears = Array.from({ length: 12 }, () => {
    const m = new THREE.Mesh(new THREE.ConeGeometry(0.14, 2.6, 6), spearMat);
    spearGroup.add(m);
    return m;
  });
  root.add(spearGroup);
  const spearTwists = new Float64Array(12 * 6);
  const spearPoses = new Float64Array(12 * 7);

  let active = null; // { id, def, t, dur, cx, cy, cz, impacted, onImpact, onDone }

  return {
    isActive: () => Boolean(active),
    getActiveDef: () => (active ? active.def : null),
    invoke(id, leader, targetPos, { onImpact, onDone } = {}) {
      if (active) return false;
      const def = SUMMON_DEFS[id] || SUMMON_DEFS.phoenix;
      const cx = targetPos ? targetPos.x : leader.x;
      const cy = targetPos ? targetPos.y : leader.y;
      const cz = targetPos ? targetPos.z : leader.z - 2.6;
      active = { id: def.id, def, t: 0, dur: 2.35, cx, cy, cz, impacted: false, onImpact, onDone };
      root.visible = true;
      for (const [k, ent] of Object.entries(entities)) ent.group.visible = k === def.id;
      cOuter.material.color.set(def.color);
      cDisc.material.color.set(def.color);
      circleGroup.position.set(cx, cy + 0.14, cz);
      spearGroup.visible = def.id === 'valkyrie';
      spearGroup.position.set(cx, cy, cz);
      return true;
    },
    getCameraOverride(basePos, baseLook) {
      if (!active) return null;
      const k = Math.min(1, active.t / 0.55);
      const out = active.t > 1.75 ? Math.max(0, 1 - (active.t - 1.75) / 0.6) : 1;
      const w = Math.sin(Math.min(1, k) * Math.PI * 0.5) * out;
      const goalPos = new THREE.Vector3(active.cx + Math.sin(active.t * 0.9) * 2.0, active.cy + 5.1, active.cz + 12.6);
      const goalLook = new THREE.Vector3(active.cx, active.cy + 4.3, active.cz - 1.2);
      return {
        pos: new THREE.Vector3().lerpVectors(basePos, goalPos, w),
        look: new THREE.Vector3().lerpVectors(baseLook, goalLook, w),
        tint: active.def.tint,
        tintMix: 0.28 * w,
      };
    },
    update(rawDt, camPos) {
      if (!active) return;
      active.t += rawDt;
      const p = active.t / active.dur;
      const fadeIn = Math.min(1, active.t / 0.35);
      const fadeOut = active.t > 1.75 ? Math.max(0, 1 - (active.t - 1.75) / 0.6) : 1;
      const alpha = fadeIn * fadeOut;

      const ent = entities[active.id];
      if (ent) {
        ent.group.position.set(active.cx, active.cy + 2.15 + Math.sin(active.t * 3.0) * 0.25 + (1 - fadeIn) * 2.2, active.cz - 2.6);
        ent.mat.uniforms.uOpacity.value = alpha;
        ent.mat.uniforms.uTime.value = active.t;
        ent.mat.uniforms.uAuraColor.value.set(active.def.color);
        ent.mat.uniforms.uAuraStrength.value = 0.6 + Math.sin(active.t * 10) * 0.25;
        if (camPos) ent.mesh.rotation.y = Math.atan2(camPos.x - active.cx, camPos.z - active.cz) * 0.25;
      }

      circleGroup.rotation.y = active.t * 2.1;
      cOuter.scale.setScalar(0.6 + fadeIn * 0.52);
      cOuter.material.opacity = alpha * 0.85;
      cInner.material.opacity = alpha * 0.72;
      cDisc.material.opacity = alpha * 0.22;

      if (active.id === 'valkyrie') {
        const drop = active.t < 0.85 ? 0 : Math.min(1, (active.t - 0.85) / 0.35);
        for (let i = 0; i < 12; i++) {
          const a = (i * Math.PI * 2) / 12 + active.t * 1.4;
          const r = 4.6 * (1 - drop * 0.75);
          const o = i * 6;
          spearTwists[o] = Math.cos(a) * r;
          spearTwists[o + 1] = 6.2 * (1 - drop * 0.92);
          spearTwists[o + 2] = Math.sin(a) * r;
          spearTwists[o + 3] = Math.PI * 0.82;
          spearTwists[o + 4] = a;
          spearTwists[o + 5] = 0;
        }
        batchExp(spearTwists, 12, spearPoses);
        for (let i = 0; i < 12; i++) {
          const po = i * 7;
          spears[i].position.set(spearPoses[po + 4], spearPoses[po + 5], spearPoses[po + 6]);
          spears[i].quaternion.set(spearPoses[po + 1], spearPoses[po + 2], spearPoses[po + 3], spearPoses[po]);
        }
        spearMat.opacity = alpha * 0.95;
      }

      if (!active.impacted && active.t >= 1.05) {
        active.impacted = true;
        active.onImpact?.(active.def, active.cx, active.cy, active.cz);
      }
      if (p >= 1) {
        const done = active.onDone;
        const def = active.def;
        active = null;
        root.visible = false;
        done?.(def);
      }
    },
  };
}
