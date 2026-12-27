// Particles (native engine/particles.mjs SoA pool) + 3D Mana Spell & Chapter I FX + camera shake / hit-stop hooks.
import * as THREE from '../vendor/three.module.js';
import { createParticleSystem, emitParticleBurst, stepParticleSystem } from '../engine/particles.mjs';

export function createManaFX(scene, popupLayer) {
  const MAX_P = 960;
  const sys = createParticleSystem({ maxParticles: MAX_P, seed: 2027 });

  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(MAX_P * 3);
  const pCol = new Float32Array(MAX_P * 3);
  const pSize = new Float32Array(MAX_P);
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  pGeo.setAttribute('aSize', new THREE.BufferAttribute(pSize, 1));

  const pMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 color;
      attribute float aSize;
      varying vec3 vColor;
      void main() {
        vColor = color;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * (340.0 / max(-mv.z, 0.5)), 2.0, 44.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
        if (d > 1.0) discard;
        float glow = pow(1.0 - d, 1.8);
        gl_FragColor = vec4(vColor * glow * 1.4, glow);
      }
    `,
  });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  scene.add(points);

  const activeEffects = [];
  const moteTimer = { acc: 0 };
  const mistTimer = { acc: 0 };
  let shakeAmp = 0;
  let shakeT = 0;
  let hitStopT = 0;
  let chromaAmp = 0;

  function spawnMeshFx(mesh, life, updateFn) {
    scene.add(mesh);
    activeEffects.push({ mesh, age: 0, life, update: updateFn });
  }

  function spawnPopup(worldPos, text, color = '#fff7d6', camera, big = false) {
    if (!popupLayer || !camera) return;
    const v = worldPos.clone().project(camera);
    if (v.z > 1) return;
    const x = (v.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-v.y * 0.5 + 0.5) * window.innerHeight;
    const el = document.createElement('div');
    el.className = big ? 'dmg-pop big' : 'dmg-pop';
    el.textContent = text;
    el.style.left = `${x.toFixed(1)}px`;
    el.style.top = `${y.toFixed(1)}px`;
    el.style.color = color;
    popupLayer.appendChild(el);
    setTimeout(() => el.remove(), 960);
  }

  function addShake(amp = 0.28, dur = 0.2) {
    shakeAmp = Math.max(shakeAmp, amp);
    shakeT = Math.max(shakeT, dur);
  }

  function addHitStop(dur = 0.045) {
    hitStopT = Math.max(hitStopT, dur);
  }

  return {
    sys,
    burst(origin, opts = {}) {
      emitParticleBurst(sys, { origin, ...opts });
    },
    screenShake: addShake,
    hitStop: addHitStop,
    triggerChroma(strength = 0.008) { chromaAmp = Math.max(chromaAmp, strength); },
    consumeChroma(rawDt) {
      if (chromaAmp <= 0.0002) { chromaAmp = 0; return 0; }
      const val = chromaAmp;
      chromaAmp = Math.max(0, chromaAmp - rawDt * 0.036);
      return val;
    },
    partBreakBurst(x, y, z) {
      addHitStop(0.085);
      addShake(0.55, 0.36);
      chromaAmp = Math.max(chromaAmp, 0.012);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.6, 0.14, 8, 28),
        new THREE.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      ring.rotation.x = Math.PI * 0.5;
      ring.position.set(x, y + 1.6, z);
      spawnMeshFx(ring, 0.48, (fx, k) => {
        fx.mesh.scale.setScalar(1 + k * 5.2);
        fx.mesh.material.opacity = (1 - k) * 0.95;
      });
      emitParticleBurst(sys, {
        origin: [x, y + 1.6, z], count: 48, direction: [0, 1, 0], spread: 1.8,
        speedMin: 3.2, speedMax: 8.5, lifeMin: 0.4, lifeMax: 0.9,
        sizeMin: 0.14, sizeMax: 0.36, colorStart: [1, 0.92, 0.45], colorEnd: [1, 0.25, 0.4], alpha: 1,
      });
    },
    levelUpPillar(x, y, z) {
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1, 1.5, 11, 20, 1, true),
        new THREE.MeshBasicMaterial({ color: '#ffe985', transparent: true, opacity: 0.62, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      col.position.set(x, y + 5.5, z);
      spawnMeshFx(col, 0.95, (fx, k) => {
        fx.mesh.scale.set(1 + k * 0.5, 1, 1 + k * 0.5);
        fx.mesh.material.opacity = (1 - k) * 0.62;
      });
      emitParticleBurst(sys, {
        origin: [x, y + 0.5, z], count: 40, direction: [0, 1, 0], spread: 0.8,
        speedMin: 2.5, speedMax: 6.5, lifeMin: 0.5, lifeMax: 1.1,
        sizeMin: 0.12, sizeMax: 0.28, colorStart: [1, 0.95, 0.55], colorEnd: [0.35, 1, 0.85], alpha: 1,
      });
    },
    chainFlash(x, y, z, color = '#6ef7ff') {
      chromaAmp = Math.max(chromaAmp, 0.008);
      const star = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.95, 0),
        new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      star.position.set(x, y + 1.25, z);
      spawnMeshFx(star, 0.3, (fx, k) => {
        fx.mesh.rotation.y += 0.32;
        fx.mesh.rotation.x += 0.2;
        fx.mesh.scale.setScalar(1 + k * 1.9);
        fx.mesh.material.opacity = (1 - k) * 0.9;
      });
    },
    portalFlash(x, y, z, color = '#5ef5eb') {
      const sp = new THREE.Mesh(
        new THREE.TorusGeometry(0.9, 0.12, 8, 28),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      sp.rotation.x = Math.PI * 0.5;
      sp.position.set(x, y + 0.5, z);
      spawnMeshFx(sp, 0.5, (fx, k) => {
        fx.mesh.position.y += 0.08;
        fx.mesh.scale.setScalar(1 + k * 2.4);
        fx.mesh.material.opacity = (1 - k) * 0.9;
      });
    },
    consumeHitStop(rawDt) {
      if (hitStopT > 0) {
        hitStopT = Math.max(0, hitStopT - rawDt);
        return true;
      }
      return false;
    },
    getShakeOffset() {
      if (shakeT <= 0) return [0, 0, 0];
      const s = shakeAmp * Math.min(1, shakeT * 7.5);
      return [
        (Math.random() - 0.5) * 2 * s,
        (Math.random() - 0.5) * 1.4 * s,
        (Math.random() - 0.5) * s,
      ];
    },
    clearAll() {
      for (const fx of activeEffects) {
        scene.remove(fx.mesh);
        fx.mesh.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) o.material.dispose();
        });
      }
      activeEffects.length = 0;
      shakeAmp = 0;
      shakeT = 0;
      hitStopT = 0;
      if (popupLayer) popupLayer.innerHTML = '';
    },
    footDust(x, y, z, surface = 'grass') {
      const col = surface === 'wood'
        ? [0.85, 0.72, 0.48]
        : surface === 'stone'
          ? [0.82, 0.86, 0.88]
          : [0.76, 0.92, 0.56];
      emitParticleBurst(sys, {
        origin: [x, y + 0.08, z], count: 4, direction: [0, 1, 0], spread: 1.25,
        speedMin: 0.45, speedMax: 1.35, lifeMin: 0.22, lifeMax: 0.42,
        sizeMin: 0.08, sizeMax: 0.16, colorStart: col, colorEnd: [0.95, 0.95, 0.85],
        alpha: 0.55,
      });
    },
    dashAfterimage(x, y, z, color = '#5ef5eb') {
      const g = new THREE.RingGeometry(0.32, 0.62, 20);
      g.rotateX(-Math.PI * 0.5);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 0.68, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      m.position.set(x, y + 0.35, z);
      spawnMeshFx(m, 0.28, (fx, k) => {
        fx.mesh.scale.setScalar(1.0 + k * 0.85);
        fx.mesh.material.opacity = (1.0 - k) * 0.68;
      });
    },
    parryShieldDome(x, y, z) {
      const g = new THREE.IcosahedronGeometry(1.18, 1);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
        color: '#ffe985', wireframe: true, transparent: true, opacity: 0.78,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      m.position.set(x, y + 1.05, z);
      spawnMeshFx(m, 0.32, (fx, k) => {
        fx.mesh.rotation.y += 0.22;
        fx.mesh.scale.setScalar(0.92 + k * 0.32);
        fx.mesh.material.opacity = (1.0 - k) * 0.78;
      });
    },
    castSigil(x, y, z, color = '#4af5e8') {
      const grp = new THREE.Group();
      const outer = new THREE.Mesh(
        new THREE.RingGeometry(1.05, 1.24, 32).rotateX(-Math.PI * 0.5),
        new THREE.MeshBasicMaterial({
          color, transparent: true, opacity: 0.88, side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending, depthWrite: false,
        })
      );
      const inner = new THREE.Mesh(
        new THREE.RingGeometry(0.45, 0.62, 6).rotateX(-Math.PI * 0.5),
        new THREE.MeshBasicMaterial({
          color: '#fff1a6', transparent: true, opacity: 0.82, side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending, depthWrite: false,
        })
      );
      grp.add(outer, inner);
      grp.position.set(x, y + 0.08, z);
      spawnMeshFx(grp, 0.72, (fx, k) => {
        fx.mesh.rotation.y += 0.14;
        const s = 0.85 + Math.sin(k * Math.PI) * 0.38;
        fx.mesh.scale.setScalar(s);
        fx.mesh.children[0].material.opacity = (1.0 - k * 0.9) * 0.88;
        fx.mesh.children[1].material.opacity = (1.0 - k * 0.9) * 0.82;
      });
    },
    golemStompWave(x, y, z) {
      const g = new THREE.RingGeometry(0.65, 1.12, 32);
      g.rotateX(-Math.PI * 0.5);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
        color: '#ffb85c', transparent: true, opacity: 0.88, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      m.position.set(x, y + 0.1, z);
      spawnMeshFx(m, 0.48, (fx, k) => {
        fx.mesh.scale.setScalar(0.8 + k * 3.1);
        fx.mesh.material.opacity = (1.0 - k) * 0.88;
      });
      addShake(0.26, 0.22);
    },
    slashArc(pos, yaw, color = '#6ef7ff', scale = 1.0) {
      const geo = new THREE.RingGeometry(0.9 * scale, 1.88 * scale, 22, 1, -1.2, 2.4);
      geo.rotateX(-Math.PI * 0.5);
      const mat = new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 0.92, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(pos.x, pos.y + 1.05, pos.z);
      m.rotation.y = yaw;
      spawnMeshFx(m, 0.24, (fx, k) => {
        fx.mesh.rotation.y += 0.28;
        fx.mesh.scale.setScalar(1.0 + k * 0.35);
        fx.mesh.material.opacity = (1.0 - k) * 0.92;
      });
    },
    parryRing(x, y, z) {
      const rGeo = new THREE.RingGeometry(0.55, 0.92, 32);
      rGeo.rotateX(-Math.PI * 0.5);
      const m = new THREE.Mesh(rGeo, new THREE.MeshBasicMaterial({
        color: '#fff19a', transparent: true, opacity: 0.95, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      m.position.set(x, y + 1.05, z);
      spawnMeshFx(m, 0.36, (fx, k) => {
        fx.mesh.scale.setScalar(0.8 + k * 2.5);
        fx.mesh.material.opacity = (1.0 - k) * 0.95;
      });
      const sGeo = new THREE.TorusGeometry(1.1, 0.08, 8, 28);
      const sMesh = new THREE.Mesh(sGeo, new THREE.MeshBasicMaterial({
        color: '#5ef2ff', transparent: true, opacity: 0.9,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      sMesh.position.set(x, y + 1.15, z);
      spawnMeshFx(sMesh, 0.34, (fx, k) => {
        fx.mesh.scale.setScalar(0.75 + k * 1.6);
        fx.mesh.material.opacity = (1.0 - k) * 0.9;
      });
      emitParticleBurst(sys, {
        origin: [x, y + 1.1, z], count: 36, spread: Math.PI,
        speedMin: 3.0, speedMax: 8.5, lifeMin: 0.2, lifeMax: 0.55,
        sizeMin: 0.14, sizeMax: 0.28, colorStart: [1.0, 0.98, 0.6], colorEnd: [0.35, 0.95, 1.0],
      });
      addShake(0.32, 0.18);
      addHitStop(0.055);
    },
    swapSwirl(x, y, z, color = '#4af5e8') {
      const grp = new THREE.Group();
      for (let i = 0; i < 2; i++) {
        const g = new THREE.TorusGeometry(0.75 + i * 0.35, 0.055, 8, 26);
        g.rotateX(Math.PI * 0.5);
        const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
          color, transparent: true, opacity: 0.85,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        mesh.position.y = 0.4 + i * 0.85;
        grp.add(mesh);
      }
      grp.position.set(x, y, z);
      spawnMeshFx(grp, 0.42, (fx, k) => {
        fx.mesh.rotation.y += 0.32;
        fx.mesh.scale.setScalar(0.85 + k * 0.75);
        fx.mesh.children.forEach((c) => { c.material.opacity = (1.0 - k) * 0.85; });
      });
      emitParticleBurst(sys, {
        origin: [x, y + 0.9, z], count: 22, direction: [0, 1, 0], spread: 1.0,
        speedMin: 1.5, speedMax: 4.5, lifeMin: 0.25, lifeMax: 0.55,
        sizeMin: 0.12, sizeMax: 0.24, colorStart: [1.0, 0.95, 0.6], colorEnd: [0.25, 0.95, 0.95],
      });
    },
    sealBeam(x, y, z, color = '#48f5e6') {
      const geo = new THREE.CylinderGeometry(0.55, 1.35, 22, 20, 1, true);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 0.88, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      m.position.set(x, y + 10.5, z);
      spawnMeshFx(m, 1.25, (fx, k) => {
        const s = 1.0 + Math.sin(k * Math.PI) * 0.35 - k * 0.3;
        fx.mesh.scale.set(s, 1.0, s);
        fx.mesh.material.opacity = (1.0 - k * k) * 0.9;
      });
      const rGeo = new THREE.RingGeometry(1.1, 1.55, 32);
      rGeo.rotateX(-Math.PI * 0.5);
      const r = new THREE.Mesh(rGeo, new THREE.MeshBasicMaterial({
        color: '#ffe878', transparent: true, opacity: 0.9, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      r.position.set(x, y + 0.15, z);
      spawnMeshFx(r, 1.15, (fx, k) => {
        fx.mesh.scale.setScalar(1.0 + k * 2.1);
        fx.mesh.material.opacity = (1.0 - k) * 0.9;
      });
      emitParticleBurst(sys, {
        origin: [x, y + 1.2, z], count: 64, direction: [0, 1, 0], spread: 0.75,
        speedMin: 2.5, speedMax: 7.5, lifeMin: 0.5, lifeMax: 1.2,
        sizeMin: 0.16, sizeMax: 0.34, colorStart: [0.35, 1.0, 0.96], colorEnd: [1.0, 0.92, 0.45],
      });
      addShake(0.24, 0.35);
    },
    barrierShatter(x, y, z) {
      const grp = new THREE.Group();
      for (let i = 0; i < 18; i++) {
        const s = 0.35 + Math.random() * 0.55;
        const m = new THREE.Mesh(
          new THREE.OctahedronGeometry(s, 0),
          new THREE.MeshBasicMaterial({
            color: i % 2 === 0 ? '#5ef5ff' : '#ffe88a',
            transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false,
          })
        );
        const vx = (Math.random() - 0.5) * 9.5;
        const vy = 1.5 + Math.random() * 6.0;
        const vz = (Math.random() - 0.5) * 6.5;
        m.position.set((Math.random() - 0.5) * 6.2, 0.8 + Math.random() * 3.6, 0);
        m.userData = { vx, vy, vz };
        grp.add(m);
      }
      grp.position.set(x, y, z);
      spawnMeshFx(grp, 1.25, (fx, k) => {
        const dtS = 0.016;
        fx.mesh.children.forEach((c) => {
          c.position.x += c.userData.vx * dtS;
          c.position.y += (c.userData.vy - k * 8.0) * dtS;
          c.position.z += c.userData.vz * dtS;
          c.rotation.x += 0.14;
          c.rotation.y += 0.18;
          c.material.opacity = (1.0 - k) * 0.92;
        });
      });
      emitParticleBurst(sys, {
        origin: [x, y + 2.2, z], count: 96, spread: Math.PI,
        speedMin: 3.0, speedMax: 10.5, lifeMin: 0.45, lifeMax: 1.2,
        sizeMin: 0.18, sizeMax: 0.42, colorStart: [0.4, 0.98, 1.0], colorEnd: [1.0, 0.92, 0.45],
      });
      addShake(0.45, 0.55);
    },
    crystalNova(x, y, z, color = '#68ffaa') {
      const sGeo = new THREE.IcosahedronGeometry(1.1, 1);
      const s = new THREE.Mesh(sGeo, new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 0.85, wireframe: true,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      s.position.set(x, y + 1.4, z);
      spawnMeshFx(s, 0.68, (fx, k) => {
        fx.mesh.rotation.y += 0.18;
        fx.mesh.scale.setScalar(0.6 + k * 3.8);
        fx.mesh.material.opacity = (1.0 - k) * 0.85;
      });
      emitParticleBurst(sys, {
        origin: [x, y + 1.2, z], count: 56, spread: Math.PI,
        speedMin: 2.6, speedMax: 7.5, lifeMin: 0.35, lifeMax: 0.9,
        sizeMin: 0.15, sizeMax: 0.34, colorStart: [0.45, 1.0, 0.72], colorEnd: [1.0, 0.32, 0.52],
      });
      addShake(0.32, 0.28);
    },
    dangerRing(x, y, z, radius, duration = 0.72, color = '#ff3344') {
      const geo = new THREE.RingGeometry(radius * 0.78, radius, 36);
      geo.rotateX(-Math.PI * 0.5);
      const mat = new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false,
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y + 0.08, z);
      spawnMeshFx(m, duration, (fx, k) => {
        const pulse = 0.65 + 0.35 * Math.sin(k * 24.0);
        fx.mesh.material.opacity = (0.35 + 0.55 * k) * pulse;
        fx.mesh.scale.setScalar(0.88 + 0.14 * k);
      });
    },
    healColumn(x, y, z) {
      const geo = new THREE.CylinderGeometry(1.15, 1.55, 5.2, 20, 1, true);
      const mat = new THREE.MeshBasicMaterial({
        color: '#46f5e6', transparent: true, opacity: 0.58,
        side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y + 2.5, z);
      spawnMeshFx(m, 0.95, (fx, k) => {
        fx.mesh.rotation.y += 0.16;
        fx.mesh.scale.set(1.0 + k * 0.4, 1.0 + k * 0.2, 1.0 + k * 0.4);
        fx.mesh.material.opacity = (1.0 - k) * 0.62;
      });
      emitParticleBurst(sys, {
        origin: [x, y + 0.4, z], count: 44, direction: [0, 1, 0], spread: 0.85,
        speedMin: 2.2, speedMax: 5.0, lifeMin: 0.5, lifeMax: 1.15,
        sizeMin: 0.14, sizeMax: 0.28, colorStart: [0.3, 1.0, 0.92], colorEnd: [0.9, 1.0, 0.95],
      });
    },
    fireExplosion(x, y, z, radius = 3.2) {
      const sGeo = new THREE.SphereGeometry(radius * 0.55, 20, 14);
      const sMat = new THREE.MeshBasicMaterial({
        color: '#ff6a1a', transparent: true, opacity: 0.9,
        blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const s = new THREE.Mesh(sGeo, sMat);
      s.position.set(x, y + 1.0, z);
      spawnMeshFx(s, 0.55, (fx, k) => {
        fx.mesh.scale.setScalar(0.5 + k * 1.9);
        fx.mesh.material.opacity = (1.0 - k) * 0.92;
      });
      const rGeo = new THREE.RingGeometry(radius * 0.3, radius * 0.45, 32);
      rGeo.rotateX(-Math.PI * 0.5);
      const rMat = new THREE.MeshBasicMaterial({
        color: '#ffd24c', transparent: true, opacity: 0.9, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const r = new THREE.Mesh(rGeo, rMat);
      r.position.set(x, y + 0.12, z);
      spawnMeshFx(r, 0.52, (fx, k) => {
        fx.mesh.scale.setScalar(0.6 + k * 2.1);
        fx.mesh.material.opacity = (1.0 - k) * 0.85;
      });
      emitParticleBurst(sys, {
        origin: [x, y + 0.9, z], count: 72, spread: Math.PI,
        speedMin: 2.5, speedMax: 7.5, lifeMin: 0.35, lifeMax: 0.95,
        sizeMin: 0.18, sizeMax: 0.42, colorStart: [1.0, 0.85, 0.25], colorEnd: [1.0, 0.18, 0.06],
      });
      if (radius >= 3.2) addShake(0.28, 0.25);
    },
    windCyclone(x, y, z) {
      const grp = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const g = new THREE.TorusGeometry(0.9 + i * 0.55, 0.09, 8, 28);
        g.rotateX(Math.PI * 0.5);
        const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
          color: i === 1 ? '#b2ffda' : '#32e088', transparent: true, opacity: 0.78,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        m.position.y = 0.5 + i * 0.9;
        grp.add(m);
      }
      grp.position.set(x, y, z);
      spawnMeshFx(grp, 0.9, (fx, k) => {
        fx.mesh.rotation.y += 0.34;
        fx.mesh.scale.setScalar(0.8 + k * 1.15);
        fx.mesh.children.forEach((c) => { c.material.opacity = (1.0 - k) * 0.78; });
      });
      emitParticleBurst(sys, {
        origin: [x, y + 0.7, z], count: 52, direction: [0, 1, 0], spread: 1.1,
        speedMin: 2.2, speedMax: 6.2, lifeMin: 0.45, lifeMax: 1.0,
        sizeMin: 0.14, sizeMax: 0.3, colorStart: [0.35, 1.0, 0.65], colorEnd: [0.9, 1.0, 0.9],
      });
    },
    lucentBeam(x, y, z) {
      const grp = new THREE.Group();
      const core = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.72, 24, 20, 1, true),
        new THREE.MeshBasicMaterial({
          color: '#fff6b8', transparent: true, opacity: 0.62,
          side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
        })
      );
      const outer = new THREE.Mesh(
        new THREE.CylinderGeometry(1.15, 1.85, 24, 24, 1, true),
        new THREE.MeshBasicMaterial({
          color: '#ffd95e', transparent: true, opacity: 0.28,
          side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
        })
      );
      grp.add(core, outer);
      grp.position.set(x, y + 11.5, z);
      spawnMeshFx(grp, 0.85, (fx, k) => {
        const s = 1.0 - k * 0.45;
        fx.mesh.scale.set(s, 1.0, s);
        fx.mesh.children[0].material.opacity = (1.0 - k * k) * 0.62;
        fx.mesh.children[1].material.opacity = (1.0 - k * k) * 0.28;
      });
      const sigGeo = new THREE.RingGeometry(1.9, 2.35, 36);
      sigGeo.rotateX(-Math.PI * 0.5);
      const sig = new THREE.Mesh(sigGeo, new THREE.MeshBasicMaterial({
        color: '#ffe57f', transparent: true, opacity: 0.9, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      sig.position.set(x, y + 0.12, z);
      spawnMeshFx(sig, 0.85, (fx, k) => {
        fx.mesh.rotation.z += 0.12;
        fx.mesh.scale.setScalar(1.0 + k * 0.85);
        fx.mesh.material.opacity = (1.0 - k) * 0.9;
      });
      emitParticleBurst(sys, {
        origin: [x, y + 1.0, z], count: 80, spread: Math.PI,
        speedMin: 2.0, speedMax: 8.0, lifeMin: 0.45, lifeMax: 1.15,
        sizeMin: 0.16, sizeMax: 0.36, colorStart: [1.0, 0.98, 0.65], colorEnd: [0.65, 0.9, 1.0],
      });
      addShake(0.38, 0.32);
    },
    popup: spawnPopup,
    update(t, dt, heroPos) {
      if (shakeT > 0) {
        shakeT = Math.max(0, shakeT - dt);
        if (shakeT <= 0) shakeAmp = 0;
      }

      // Ambient golden Mana motes drifting across the forest & sanctuary
      moteTimer.acc += dt;
      if (moteTimer.acc > 0.14 && heroPos) {
        moteTimer.acc = 0;
        const inSanctuary = heroPos.z < -8;
        emitParticleBurst(sys, {
          origin: [
            heroPos.x + (Math.random() - 0.5) * 20,
            heroPos.y + (inSanctuary ? 1.2 + Math.random() * 6.0 : 0.5 + Math.random() * 4.5),
            heroPos.z + (Math.random() - 0.5) * 20,
          ],
          count: inSanctuary ? 3 : 2,
          direction: inSanctuary ? [0.25, -0.5, 0.2] : [0, 1, 0],
          spread: 1.0,
          speedMin: 0.25, speedMax: inSanctuary ? 1.15 : 0.85,
          lifeMin: 1.8, lifeMax: 3.4,
          sizeMin: 0.12, sizeMax: inSanctuary ? 0.28 : 0.24,
          colorStart: inSanctuary ? [1.0, 0.96, 0.62] : [1.0, 0.92, 0.52],
          colorEnd: inSanctuary ? [0.42, 1.0, 0.82] : [0.45, 1.0, 0.88],
          alpha: 0.88,
        });
      }

      // Gentle waterfall / river bank mist on the west bend of the river
      mistTimer.acc += dt;
      if (mistTimer.acc > 0.26) {
        mistTimer.acc = 0;
        emitParticleBurst(sys, {
          origin: [-14.2 + Math.random() * 2.4, 0.15, 10.6 + Math.random() * 2.4],
          count: 2,
          direction: [0.5, 1.0, 0],
          spread: 0.7,
          speedMin: 0.3, speedMax: 0.9,
          lifeMin: 1.2, lifeMax: 2.2,
          sizeMin: 0.32, sizeMax: 0.58,
          colorStart: [0.85, 0.98, 1.0], colorEnd: [0.55, 0.9, 0.92],
          alpha: 0.45,
        });
      }

      stepParticleSystem(sys, dt, {
        gravity: [0, -1.6, 0],
        drag: 0.96,
        turbulence: 1.25,
        time: t,
      });

      let n = 0;
      const pk = sys.packed;
      for (let i = 0; i < sys.maxParticles; i++) {
        if (!sys.alive[i]) continue;
        const o8 = i * 8;
        pPos[n * 3] = pk[o8];
        pPos[n * 3 + 1] = pk[o8 + 1];
        pPos[n * 3 + 2] = pk[o8 + 2];
        pSize[n] = pk[o8 + 3];
        pCol[n * 3] = pk[o8 + 4];
        pCol[n * 3 + 1] = pk[o8 + 5];
        pCol[n * 3 + 2] = pk[o8 + 6];
        n++;
      }
      pGeo.setDrawRange(0, n);
      pGeo.attributes.position.needsUpdate = true;
      pGeo.attributes.color.needsUpdate = true;
      pGeo.attributes.aSize.needsUpdate = true;

      for (let i = activeEffects.length - 1; i >= 0; i--) {
        const fx = activeEffects[i];
        fx.age += dt;
        const k = Math.min(1, fx.age / fx.life);
        fx.update(fx, k);
        if (fx.age >= fx.life) {
          scene.remove(fx.mesh);
          fx.mesh.traverse((o) => {
            if (o.geometry) o.geometry.dispose();
            if (o.material) o.material.dispose();
          });
          activeEffects.splice(i, 1);
        }
      }
    },
  };
}
