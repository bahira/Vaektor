// Zero-allocation single-draw-call GPU particle weather & sky Aurora ribbon for all 6 climates.
import * as THREE from '../vendor/three.module.js';

const COUNT = 420;

function makeParticleTex() {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 32;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.75)');
  gr.addColorStop(0.7, 'rgba(255,255,255,0.2)');
  gr.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createWeatherSystem(scene) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(COUNT * 3);
  const vel = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 34;
    pos[i * 3 + 1] = Math.random() * 14;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 30;
    vel[i * 3] = (Math.random() - 0.5) * 0.6;
    vel[i * 3 + 1] = 0.5 + Math.random() * 1.2;
    vel[i * 3 + 2] = (Math.random() - 0.5) * 0.6;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));

  const mat = new THREE.PointsMaterial({
    color: '#fff6c8', map: makeParticleTex(), size: 0.30, transparent: true, opacity: 0.72,
    alphaTest: 0.01, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);

  // Shimmering Sky Aurora Borealis Curtain (visible in Tundra & Prologue Citadel)
  const auGeo = new THREE.PlaneGeometry(86, 18, 36, 4);
  const auMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColA: { value: new THREE.Color('#36f5d4') }, uColB: { value: new THREE.Color('#9f78ff') }, uOpacity: { value: 0.0 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.z += sin(uv.x * 7.0 + uTime * 0.7) * 2.8 + cos(uv.x * 13.0 - uTime * 0.45) * 1.2;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColA;
      uniform vec3 uColB;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float bands = 0.5 + 0.5 * sin(vUv.x * 22.0 + uTime * 1.1 + sin(vUv.x * 8.0) * 2.0);
        float vert = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.25, vUv.y);
        vec3 col = mix(uColA, uColB, vUv.x * 0.8 + 0.2 * sin(uTime * 0.4));
        float a = bands * vert * uOpacity;
        if (a < 0.01) discard;
        gl_FragColor = vec4(col, a);
      }
    `,
  });
  const aurora = new THREE.Mesh(auGeo, auMat);
  aurora.position.set(0, 14.5, -26);
  aurora.visible = false;
  scene.add(aurora);

  let lightning = 0;
  let nextBolt = 4.2;

  return {
    getLightningFlash: () => lightning,
    update(t, dt, climate, centerPos, isIndoors = false, onThunder = null) {
      if (lightning > 0) lightning = Math.max(0, lightning - dt * 3.8);
      if (!centerPos) return;

      const showAurora = climate === 'tundra' || climate === 'citadel';
      aurora.visible = showAurora;
      if (showAurora) {
        auMat.uniforms.uTime.value = t;
        auMat.uniforms.uOpacity.value = climate === 'citadel' ? 0.38 : 0.34;
        auMat.uniforms.uColA.value.set(climate === 'citadel' ? '#5ef5eb' : '#36f5c8');
        auMat.uniforms.uColB.value.set(climate === 'citadel' ? '#ffd96b' : '#b87dff');
        aurora.position.set(centerPos.x, climate === 'citadel' ? 11.5 : 15.0, centerPos.z - 22.0);
      }

      if (isIndoors && climate !== 'citadel') {
        points.visible = false;
        return;
      }
      points.visible = true;

      let vx = 0.25, vy = -0.35, vz = 0.1, col = '#fff6c8', sz = 0.25, op = 0.56;
      if (climate === 'desert') { vx = 6.2; vy = -0.3; vz = 1.4; col = '#ffd584'; sz = 0.28; op = 0.68; }
      else if (climate === 'tundra') { vx = 0.9; vy = -2.2; vz = 0.5; col = '#e8f7ff'; sz = 0.36; op = 0.85; }
      else if (climate === 'volcano') { vx = 0.4; vy = 2.8; vz = 0.2; col = '#ff6b2b'; sz = 0.34; op = 0.88; }
      else if (climate === 'storm') {
        vx = -3.4; vy = -15.5; vz = 0.8; col = '#9fd8ff'; sz = 0.30; op = 0.78;
        nextBolt -= dt;
        if (nextBolt <= 0) {
          nextBolt = 5.5 + Math.random() * 6.5;
          lightning = 0.85;
          onThunder?.();
        }
      } else if (climate === 'citadel') { vx = 0.15; vy = 1.1; vz = 0.15; col = '#ffe888'; sz = 0.36; op = 0.86; }

      mat.color.set(col);
      mat.size = sz;
      mat.opacity = op;

      const pa = geo.attributes.position.array;
      const cx = centerPos.x, cz = centerPos.z;
      for (let i = 0; i < COUNT; i++) {
        const j = i * 3;
        pa[j] += (vx + vel[j] * 0.45) * dt;
        pa[j + 1] += vy * (0.7 + (vel[j + 1] % 0.6)) * dt;
        pa[j + 2] += (vz + vel[j + 2] * 0.45) * dt;

        if (pa[j + 1] < 0.0) pa[j + 1] += 14.0;
        else if (pa[j + 1] > 14.0) pa[j + 1] -= 14.0;
        if (pa[j] < cx - 17.0) pa[j] += 34.0;
        else if (pa[j] > cx + 17.0) pa[j] -= 34.0;
        if (pa[j + 2] < cz - 15.0) pa[j + 2] += 30.0;
        else if (pa[j + 2] > cz + 15.0) pa[j] -= 30.0;
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}
