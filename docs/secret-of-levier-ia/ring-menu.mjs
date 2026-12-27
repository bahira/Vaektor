// Iconic Secret of Mana 3D Ring Command positioned via certified vaektor.wasm SE(3) exp().
import * as THREE from '../vendor/three.module.js';
import { exp as se3Exp, applyPoseToObject3D } from './se3.mjs';

export const RING_ITEMS = [
  { id: 'fire', label: 'Exploder', sub: 'Agent Feu · 12 MP', color: '#ff6a2b', glyph: '🔥', mp: 12 },
  { id: 'heal', label: 'Cure Water', sub: 'Mentor Soin · 10 MP', color: '#32e6d8', glyph: '💧', mp: 10 },
  { id: 'wind', label: 'Cyclone', sub: 'Flux RAG · 14 MP', color: '#45f08f', glyph: '🌪', mp: 14 },
  { id: 'lucent', label: 'Lucent Beam', sub: 'Éclat XENO · 20 MP', color: '#ffe46b', glyph: '✨', mp: 20 },
  { id: 'candy', label: 'Bonbon', sub: '+60% HP', color: '#ff8ec8', glyph: '🍬', item: 'candy' },
  { id: 'walnut', label: 'Noix Fée', sub: '+50% MP', color: '#9ee8ff', glyph: '🌰', item: 'walnut' },
  { id: 'weapon', label: 'Arme', sub: 'Lame / Lance / Chakram', color: '#f5cb5c', glyph: '⚔' },
];

function makeEmblemTex(item) {
  const c = document.createElement('canvas');
  c.width = 160; c.height = 160;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 160, 160);

  // Outer gilded ring
  const bg = g.createRadialGradient(80, 62, 10, 80, 80, 70);
  bg.addColorStop(0, '#fff7dc');
  bg.addColorStop(0.32, item.color);
  bg.addColorStop(0.88, '#1b1620');
  bg.addColorStop(1, '#120f16');
  g.fillStyle = bg;
  g.beginPath();
  g.arc(80, 80, 64, 0, Math.PI * 2);
  g.fill();

  g.strokeStyle = '#ffdf78';
  g.lineWidth = 8;
  g.stroke();

  g.strokeStyle = '#704c18';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(80, 80, 56, 0, Math.PI * 2);
  g.stroke();

  g.font = 'bold 58px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.fillText(item.glyph, 80, 84);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRingMenu(scene) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  // Golden arcane halo ring underneath icons
  const haloGeo = new THREE.TorusGeometry(2.15, 0.045, 8, 48);
  haloGeo.rotateX(Math.PI * 0.5);
  const haloMat = new THREE.MeshBasicMaterial({
    color: '#ffe078', transparent: true, opacity: 0.72,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const halo = new THREE.Mesh(haloGeo, haloMat);
  group.add(halo);

  const sprites = RING_ITEMS.map((item) => {
    const mat = new THREE.SpriteMaterial({ map: makeEmblemTex(item), transparent: true, depthTest: false });
    const sp = new THREE.Sprite(mat);
    sp.renderOrder = 20;
    group.add(sp);
    return sp;
  });

  let open = false;
  let openT = 0; // 0 -> 1
  let selected = 0;
  let rotAngle = 0;
  let targetRot = 0;

  return {
    isOpen: () => open,
    getSelected: () => RING_ITEMS[selected],
    getIndex: () => selected,
    open(on) {
      open = Boolean(on);
      if (open) group.visible = true;
    },
    step(dir) {
      selected = (selected + dir + RING_ITEMS.length) % RING_ITEMS.length;
      targetRot = -(selected / RING_ITEMS.length) * Math.PI * 2;
      return RING_ITEMS[selected];
    },
    selectIndex(idx) {
      selected = ((idx % RING_ITEMS.length) + RING_ITEMS.length) % RING_ITEMS.length;
      targetRot = -(selected / RING_ITEMS.length) * Math.PI * 2;
      return RING_ITEMS[selected];
    },
    update(dt, heroPos, camera) {
      const targetOpen = open ? 1 : 0;
      openT += (targetOpen - openT) * Math.min(1, dt * 14);
      if (openT < 0.02 && !open) {
        group.visible = false;
        return;
      }
      group.visible = true;

      // Shortest angular diff
      let diff = targetRot - rotAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      rotAngle += diff * Math.min(1, dt * 16);

      // Anchor centered slightly above hero
      group.position.set(heroPos.x, heroPos.y + 1.55, heroPos.z);
      const radius = 2.15 * openT;
      halo.scale.setScalar(Math.max(0.05, openT));
      haloMat.opacity = 0.72 * openT;

      const camYaw = camera ? Math.atan2(camera.position.x - heroPos.x, camera.position.z - heroPos.z) : 0;

      for (let i = 0; i < RING_ITEMS.length; i++) {
        const ang = (i / RING_ITEMS.length) * Math.PI * 2 + rotAngle + camYaw;
        const rx = Math.sin(ang) * radius;
        const rz = Math.cos(ang) * radius;
        const ry = Math.cos(ang - camYaw) * -0.45 * openT + 0.35 * openT;
        // Compute pose via certified vaektor.wasm SE(3) exp()!
        const pose = se3Exp([rx, ry, rz], [0, ang * 0.25, 0]);
        applyPoseToObject3D(sprites[i], pose);
        const isSel = i === selected;
        const s = (isSel ? 1.05 : 0.72) * openT;
        sprites[i].scale.set(s, s, 1);
        sprites[i].material.opacity = openT * (isSel ? 1.0 : 0.82);
      }
    },
  };
}
