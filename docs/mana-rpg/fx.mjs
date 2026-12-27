// Particles (native engine/particles.mjs SoA pool) + 3D Mana Spell & Combat FX + floating damage numbers.
import * as THREE from '../vendor/three.module.js';
import { createParticleSystem, emitParticleBurst, stepParticleSystem } from '../engine/particles.mjs';

export function createManaFX(scene, popupLayer) {
  const MAX_P = 768;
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
        gl_PointSize = clamp(aSize * (340.0 / max(-mv.z, 0.5)), 2.0, 42.0);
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
    setTimeout(() => el.remove(), 920);
  }

  return {
    sys,
    burst(origin, opts = {}) {
      emitParticleBurst(sys, { origin, ...opts });
    },
    slashArc(pos, yaw, color = '#6ef7ff', scale = 1.0) {
      const geo = new THREE.RingGeometry(0.9 * scale, 1.85 * scale, 22, 1, -1.2, 2.4);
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
      const geo = new THREE.CylinderGeometry(1.15, 2.1, 24, 24, 1, true);
      const mat = new THREE.MeshBasicMaterial({
        color: '#fff08a', transparent: true, opacity: 0.92,
        side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y + 11.5, z);
      spawnMeshFx(m, 0.85, (fx, k) => {
        const s = 1.0 - k * 0.55;
        fx.mesh.scale.set(s, 1.0, s);
        fx.mesh.material.opacity = (1.0 - k * k) * 0.95;
      });
      const sigGeo = new THREE.RingGeometry(1.9, 2.35, 36);
      sigGeo.rotateX(-Math.PI * 0.5);
      const sig = new THREE.Mesh(sigGeo, new THREE.MeshBasicMaterial({
        color: '#ffe57f', transparent: true, opacity: 0.92, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      sig.position.set(x, y + 0.12, z);
      spawnMeshFx(sig, 0.85, (fx, k) => {
        fx.mesh.rotation.z += 0.12;
        fx.mesh.scale.setScalar(1.0 + k * 0.85);
        fx.mesh.material.opacity = (1.0 - k) * 0.92;
      });
      emitParticleBurst(sys, {
        origin: [x, y + 1.0, z], count: 80, spread: Math.PI,
        speedMin: 2.0, speedMax: 8.0, lifeMin: 0.45, lifeMax: 1.15,
        sizeMin: 0.16, sizeMax: 0.36, colorStart: [1.0, 0.98, 0.65], colorEnd: [0.65, 0.9, 1.0],
      });
    },
    popup: spawnPopup,
    update(t, dt, heroPos) {
      // Ambient golden Mana motes drifting across the forest & sanctuary
      moteTimer.acc += dt;
      if (moteTimer.acc > 0.14 && heroPos) {
        moteTimer.acc = 0;
        emitParticleBurst(sys, {
          origin: [
            heroPos.x + (Math.random() - 0.5) * 20,
            heroPos.y + 0.5 + Math.random() * 4.5,
            heroPos.z + (Math.random() - 0.5) * 20,
          ],
          count: 2,
          direction: [0, 1, 0],
          spread: 1.0,
          speedMin: 0.25, speedMax: 0.85,
          lifeMin: 1.8, lifeMax: 3.4,
          sizeMin: 0.12, sizeMax: 0.24,
          colorStart: [1.0, 0.92, 0.52], colorEnd: [0.45, 1.0, 0.88],
          alpha: 0.85,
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
