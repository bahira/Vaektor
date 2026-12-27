// Iconic Secret of Mana 3D Ring Command positioned via certified vaektor.wasm batched SE(3) exp().
// Supports interactive touch/mouse drag spin with inertial momentum, slot snap, and direct tap selection.
import * as THREE from '../vendor/three.module.js';
import { batchExp } from './se3.mjs';

export const RING_ITEMS = [
  { id: 'fire', label: 'Exploder', sub: 'Fire Agent · 12 MP', color: '#ff6a2b', glyph: '🔥', mp: 12 },
  { id: 'heal', label: 'Cure Water', sub: 'Heal Mentor · 10 MP', color: '#32e6d8', glyph: '💧', mp: 10 },
  { id: 'wind', label: 'Cyclone', sub: 'RAG Stream · 14 MP', color: '#45f08f', glyph: '🌪', mp: 14 },
  { id: 'lucent', label: 'Lucent Beam', sub: 'XENO Flare · 20 MP', color: '#ffe46b', glyph: '✨', mp: 20 },
  { id: 'candy', label: 'Candy', sub: '+65% HP', color: '#ff8ec8', glyph: '🍬', item: 'candy' },
  { id: 'walnut', label: 'Faerie Walnut', sub: '+55% MP', color: '#9ee8ff', glyph: '🌰', item: 'walnut' },
  { id: 'vera', label: 'Vera Root', sub: 'RISK → 0', color: '#7dffb2', glyph: '🌿', item: 'veraRoot' },
  { id: 'elixir', label: 'Royal Elixir', sub: '100% HP/MP', color: '#ffe878', glyph: '🧪', item: 'elixir' },
  { id: 'tactic', label: 'AI Tactics', sub: 'Balanced / Aggro / Support', color: '#b89cff', glyph: '🧭' },
  { id: 'weapon', label: 'Weapon', sub: 'Blade / Spear / Chakram', color: '#f5cb5c', glyph: '⚔' },
  { id: 'skill',  label: 'Weapon Skill', sub: 'Signature Technique', color: '#7af5ff', glyph: '⚡' },
  { id: 'summon', label: 'Summon', sub: 'Guardian (100% Gauge)', color: '#ffe478', glyph: '🌟' },
];

const N = RING_ITEMS.length;
const SLOT_STEP = (Math.PI * 2) / N;

function makeEmblemTex(item) {
  const c = document.createElement('canvas');
  c.width = 160; c.height = 160;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 160, 160);

  const bg = g.createRadialGradient(80, 58, 8, 80, 80, 70);
  bg.addColorStop(0, '#fff7dc');
  bg.addColorStop(0.24, item.color);
  bg.addColorStop(0.76, '#231b2c');
  bg.addColorStop(1, '#100d15');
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

  g.save();
  g.shadowColor = 'rgba(0, 0, 0, 0.85)';
  g.shadowBlur = 10;
  g.shadowOffsetY = 2;
  g.font = 'bold 58px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.fillText(item.glyph, 80, 84);
  g.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function nearestIndexForAngle(angle) {
  const raw = Math.round(-angle / SLOT_STEP);
  return ((raw % N) + N) % N;
}

function wrapAngleDiff(target, cur) {
  let d = target - cur;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function createRingMenu(scene) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  // Golden arcane halo ring underneath icons
  const haloGeo = new THREE.TorusGeometry(2.15, 0.05, 8, 56);
  haloGeo.rotateX(Math.PI * 0.5);
  const haloMat = new THREE.MeshBasicMaterial({
    color: '#ffe078', transparent: true, opacity: 0.78,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const halo = new THREE.Mesh(haloGeo, haloMat);
  group.add(halo);

  // Crisp glowing selection ring framing the active front icon (never obscures hero!)
  const markerGeo = new THREE.TorusGeometry(0.68, 0.055, 8, 32);
  const markerMat = new THREE.MeshBasicMaterial({
    color: '#fff4a8', transparent: true, opacity: 0.95,
    blending: THREE.AdditiveBlending, depthTest: false,
  });
  const marker = new THREE.Mesh(markerGeo, markerMat);
  marker.renderOrder = 21;
  group.add(marker);

  const sprites = RING_ITEMS.map((item) => {
    const mat = new THREE.SpriteMaterial({ map: makeEmblemTex(item), transparent: true, depthTest: false });
    const sp = new THREE.Sprite(mat);
    sp.renderOrder = 20;
    group.add(sp);
    return sp;
  });

  // Zero-GC preallocated buffers for batched WASM SE(3) evaluation
  const twists = new Float64Array(N * 6);
  const poses = new Float64Array(N * 7);
  const tmpVec = new THREE.Vector3();

  let open = false;
  let openT = 0;
  let selected = 0;
  let rotAngle = 0;
  let targetRot = 0;
  let angVel = 0;
  let animTime = 0;

  let dragging = false;
  let dragMoved = false;
  let lastX = 0;
  let lastY = 0;
  let lastMoveT = 0;
  let lastSnapIdx = 0;
  let dragAccumPx = 0;
  let onSlotChange = null;

  let centerScreen = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 };
  let slotScreens = [];

  function notifyIfChanged(idx, force = false) {
    if (force || idx !== lastSnapIdx) {
      lastSnapIdx = idx;
      selected = idx;
      if (onSlotChange) onSlotChange(RING_ITEMS[idx], idx);
    }
  }

  function snapToNearest() {
    const idx = nearestIndexForAngle(rotAngle);
    selected = idx;
    targetRot = -idx * SLOT_STEP;
    notifyIfChanged(idx, false);
  }

  return {
    isOpen: () => open,
    getSelected: () => RING_ITEMS[selected],
    getIndex: () => selected,
    setOnSlotChange(fn) { onSlotChange = fn; },
    getScreenSlots: () => slotScreens.slice(),
    open(on) {
      const next = Boolean(on);
      if (next && !open) {
        dragging = false;
        angVel = 0;
        lastSnapIdx = selected;
        targetRot = -selected * SLOT_STEP;
        group.visible = true;
      }
      open = next;
      if (!open) {
        dragging = false;
        angVel = 0;
      }
    },
    step(dir) {
      selected = (selected + dir + N) % N;
      lastSnapIdx = selected;
      angVel = 0;
      targetRot = -selected * SLOT_STEP;
      return RING_ITEMS[selected];
    },
    selectIndex(idx) {
      selected = ((idx % N) + N) % N;
      lastSnapIdx = selected;
      angVel = 0;
      targetRot = -selected * SLOT_STEP;
      return RING_ITEMS[selected];
    },
    beginDrag(clientX, clientY) {
      if (!open) return;
      dragging = true;
      dragMoved = false;
      dragAccumPx = 0;
      lastX = clientX;
      lastY = clientY;
      lastMoveT = performance.now();
      angVel = 0;
    },
    moveDrag(clientX, clientY) {
      if (!open || !dragging) return false;
      const now = performance.now();
      const dt = Math.max(0.008, (now - lastMoveT) / 1000);
      const dx = clientX - lastX;
      const dy = clientY - lastY;
      dragAccumPx += Math.hypot(dx, dy);
      if (dragAccumPx > 10) dragMoved = true;

      // Hybrid thumb swipe (horizontal dx) + subtle orbital angle delta around ring center
      const swipeDelta = dx * 0.0115;
      const a0 = Math.atan2(lastY - centerScreen.y, lastX - centerScreen.x);
      const a1 = Math.atan2(clientY - centerScreen.y, clientX - centerScreen.x);
      let orbitDelta = wrapAngleDiff(a1, a0);
      if (Math.abs(orbitDelta) > 0.6) orbitDelta = 0;
      const dRad = swipeDelta * 0.78 + orbitDelta * 0.22;

      rotAngle += dRad;
      targetRot = rotAngle;
      angVel = Math.max(-14, Math.min(14, dRad / dt));

      lastX = clientX;
      lastY = clientY;
      lastMoveT = now;

      const idx = nearestIndexForAngle(rotAngle);
      notifyIfChanged(idx, false);
      return true;
    },
    endDrag() {
      if (!dragging) return { wasDrag: false };
      dragging = false;
      const wasDrag = dragMoved;
      if (!wasDrag) {
        angVel = 0;
      } else if (Math.abs(angVel) < 0.75) {
        angVel = 0;
        snapToNearest();
      }
      return { wasDrag };
    },
    spinBy(deltaRad) {
      if (!open) return;
      rotAngle += deltaRad;
      angVel = 0;
      snapToNearest();
    },
    hitTest(clientX, clientY) {
      if (!open || !slotScreens.length) return null;
      let best = null;
      let bestD = Infinity;
      for (const s of slotScreens) {
        const d = Math.hypot(clientX - s.x, clientY - s.y);
        const hitR = Math.max(38, s.r);
        if (d <= hitR && d < bestD) {
          bestD = d;
          best = s;
        }
      }
      return best ? { index: best.idx, id: best.id, isSelected: best.isSelected } : null;
    },
    update(dt, heroPos, camera, affordability = null) {
      animTime += dt;
      const targetOpen = open ? 1 : 0;
      openT += (targetOpen - openT) * Math.min(1, dt * 14);
      if (openT < 0.02 && !open) {
        group.visible = false;
        slotScreens = [];
        return;
      }
      group.visible = true;

      // Inertial momentum + gentle snap when released
      if (!dragging) {
        if (Math.abs(angVel) > 0.45) {
          rotAngle += angVel * dt;
          angVel *= Math.pow(0.06, dt);
          const idx = nearestIndexForAngle(rotAngle);
          notifyIfChanged(idx, false);
          if (Math.abs(angVel) <= 0.45) {
            angVel = 0;
            snapToNearest();
          }
        } else {
          const diff = wrapAngleDiff(targetRot, rotAngle);
          rotAngle += diff * Math.min(1, dt * 16);
        }
      }

      const isPortrait = window.innerHeight > window.innerWidth;
      const baseRadius = isPortrait ? 2.38 : 2.18;
      group.position.set(heroPos.x, heroPos.y + (isPortrait ? 1.85 : 1.55), heroPos.z);
      const radius = baseRadius * openT;
      halo.scale.setScalar((radius / 2.15) || 0.05);
      haloMat.opacity = 0.78 * openT;

      const camYaw = camera ? Math.atan2(camera.position.x - heroPos.x, camera.position.z - heroPos.z) : 0;

      // Pack all 7 ring twists for single zero-GC batched WASM SE(3) evaluation
      for (let i = 0; i < N; i++) {
        const ang = i * SLOT_STEP + rotAngle + camYaw;
        const rx = Math.sin(ang) * radius;
        const rz = Math.cos(ang) * radius;
        const ry = Math.cos(ang - camYaw) * (isPortrait ? -0.56 : -0.45) * openT + 0.35 * openT;
        const o = i * 6;
        twists[o] = rx;
        twists[o + 1] = ry;
        twists[o + 2] = rz;
        twists[o + 3] = 0;
        twists[o + 4] = ang * 0.25;
        twists[o + 5] = 0;
      }
      batchExp(twists, N, poses);

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (camera) {
        tmpVec.copy(group.position).project(camera);
        centerScreen = {
          x: (tmpVec.x * 0.5 + 0.5) * vw,
          y: (-tmpVec.y * 0.5 + 0.5) * vh,
        };
      }

      const nextScreens = [];
      for (let i = 0; i < N; i++) {
        const p = i * 7;
        const sp = sprites[i];
        sp.position.set(poses[p + 4], poses[p + 5], poses[p + 6]);
        sp.quaternion.set(poses[p + 1], poses[p + 2], poses[p + 3], poses[p]);

        const isSel = i === selected;
        const item = RING_ITEMS[i];
        const canAfford = !affordability || affordability[item.id] !== false;
        const sBase = isSel ? (isPortrait ? 1.24 : 1.12) : (isPortrait ? 0.84 : 0.74);
        const s = sBase * openT;
        sp.scale.set(s, s, 1);
        const op = openT * (isSel ? 1.0 : 0.84) * (canAfford ? 1.0 : 0.48);
        sp.material.opacity = op;

        if (isSel) {
          marker.position.copy(sp.position);
          if (camera) marker.quaternion.copy(camera.quaternion);
          const pulse = 1.0 + Math.sin(animTime * 6.5) * 0.06;
          marker.scale.setScalar(s * 0.88 * pulse);
          markerMat.opacity = 0.92 * openT;
        }

        if (camera) {
          tmpVec.copy(sp.position).add(group.position).project(camera);
          nextScreens.push({
            idx: i,
            id: item.id,
            x: (tmpVec.x * 0.5 + 0.5) * vw,
            y: (-tmpVec.y * 0.5 + 0.5) * vh,
            r: (isPortrait ? 46 : 40) * (isSel ? 1.2 : 1.0),
            isSelected: isSel,
          });
        }
      }
      slotScreens = nextScreens;
    },
  };
}
