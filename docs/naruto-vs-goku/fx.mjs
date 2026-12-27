// SSS-Rank Combat VFX: volumetric fBM plasma Beams + Mach cones, swirling chakra Balls (Rasengan/Kamehameha),
// wind-vortex Rasenshuriken, multi-shell fBM Auras, jagged Lightning Sparks, particle ring buffer & rings.
import * as THREE from 'three';

const MAX = 3200;
const isMob = () => /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.innerWidth <= 820;

function radialTex(star = false) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.78)');
  grd.addColorStop(0.6, 'rgba(255,255,255,0.18)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  if (star) {
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      g.save(); g.translate(64, 64); g.rotate((i * Math.PI) / 4);
      const l = i % 2 === 0 ? 62 : 34;
      const lg = g.createLinearGradient(-l, 0, l, 0);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(0.5, 'rgba(255,255,255,1)');
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = lg; g.fillRect(-l, -2.5, l * 2, 5);
      g.restore();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export const TEX = { glow: radialTex(false), star: radialTex(true) };
const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

export class FX {
  constructor() {
    this.group = new THREE.Group();
    this.pos = new Float32Array(MAX * 3);
    this.col = new Float32Array(MAX * 4);
    this.size = new Float32Array(MAX);
    this.vel = new Float32Array(MAX * 3);
    this.life = new Float32Array(MAX);
    this.maxLife = new Float32Array(MAX);
    this.grav = new Float32Array(MAX);
    this.drag = new Float32Array(MAX);
    this.size0 = new Float32Array(MAX);
    this.alpha0 = new Float32Array(MAX);
    this.cursor = 0;
    this.budget = isMob() ? 0.55 : 1.0;
    this.activeMax = isMob() ? 1600 : MAX;
    this.ringGeo = new THREE.RingGeometry(0.92, 1, 64);
    this.rings = [];
    this.sprites = [];
    this.lights = [];
    this.tmpC = new THREE.Color();

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('pcolor', new THREE.BufferAttribute(this.col, 4));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } },
      vertexShader: `attribute float size; attribute vec4 pcolor; varying vec4 vC; uniform float uScale;
        void main(){ vC = pcolor; vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_PointSize = size * uScale / max(0.1,-mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec4 vC;
        void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(vC.rgb * (0.9 + 0.6 * a), a * vC.a); }`,
      ...ADD,
    });
    this.pts = new THREE.Points(g, this.mat);
    this.pts.frustumCulled = false;
    this.group.add(this.pts);

    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 10, 1.5);
      this.group.add(l);
      this.lights.push({ l, life: 0, max: 1, i: 0 });
    }
  }

  setViewport(heightPx, fovDeg) {
    this.mat.uniforms.uScale.value = heightPx / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  p(x, y, z, vx, vy, vz, life, size, color, gravity = 0, drag = 0, alpha = 1) {
    if (this.budget < 1 && Math.random() > this.budget) return;
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.activeMax;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life; this.maxLife[i] = life; this.grav[i] = gravity; this.drag[i] = drag;
    this.size0[i] = size; this.alpha0[i] = alpha;
    this.tmpC.set(color);
    this.col[i * 4] = this.tmpC.r; this.col[i * 4 + 1] = this.tmpC.g; this.col[i * 4 + 2] = this.tmpC.b; this.col[i * 4 + 3] = alpha;
  }

  burst(x, y, z, color, n, speed, life, size, gravity = -6, up = 0) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = (Math.random() - 0.5) * Math.PI;
      const s = speed * (0.35 + Math.random() * 0.65);
      this.p(x, y, z, Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s + up, Math.sin(a) * Math.cos(e) * s * 0.6, life * (0.5 + Math.random() * 0.5), size * (0.5 + Math.random()), color, gravity, 2.5);
    }
  }

  dust(x, y, z, n, color = 0xd6c3a5, spread = 0.5) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      this.p(x + Math.cos(a) * spread * Math.random(), y + 0.05, z + Math.sin(a) * 0.3, Math.cos(a) * (1 + Math.random() * 2), 0.4 + Math.random() * 1.2, Math.sin(a) * 0.6, 0.5 + Math.random() * 0.5, 0.25 + Math.random() * 0.3, color, -0.5, 2.5, 0.35);
    }
  }

  ring(x, y, z, color, r0, r1, life, flat = false, alpha = 1) {
    const softA = Math.min(0.42, alpha * 0.44);
    const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, ...ADD, opacity: softA }));
    m.position.set(x, y, z);
    if (flat) m.rotation.x = -Math.PI / 2;
    this.group.add(m);
    this.rings.push({ m, life, max: life, r0, r1, a: softA });
  }

  flash(x, y, z, color, size, life, star = false, grow = 0.6) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: star ? TEX.star : TEX.glow, color, ...ADD, depthTest: false }));
    s.position.set(x, y, z);
    this.group.add(s);
    this.sprites.push({ s, life, max: life, size, grow, a: 1 });
  }

  light(x, y, z, color, intensity, life) {
    let best = this.lights[0];
    for (const l of this.lights) if (l.life < best.life) best = l;
    best.l.color.set(color); best.l.position.set(x, y, z);
    best.life = life; best.max = life; best.i = intensity;
  }

  update(dt) {
    for (let i = 0; i < this.activeMax; i++) {
      if (this.life[i] <= 0) continue;
      const l = (this.life[i] -= dt);
      if (l <= 0) { this.size[i] = 0; this.col[i * 4 + 3] = 0; continue; }
      const k = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i * 3] *= k; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * k + this.grav[i] * dt; this.vel[i * 3 + 2] *= k;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (this.pos[i * 3 + 1] < 0.02) { this.pos[i * 3 + 1] = 0.02; this.vel[i * 3 + 1] *= -0.3; }
      const u = l / this.maxLife[i];
      this.size[i] = this.size0[i] * (0.3 + 0.7 * u);
      this.col[i * 4 + 3] = this.alpha0[i] * Math.min(1, u * 2);
    }
    const g = this.pts.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.pcolor.needsUpdate = true;
    g.attributes.size.needsUpdate = true;

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      const u = 1 - Math.max(0, r.life / r.max);
      const e = 1 - Math.pow(1 - u, 3);
      r.m.scale.setScalar(r.r0 + (r.r1 - r.r0) * e);
      r.m.material.opacity = r.a * (1 - u);
      if (r.life <= 0) { this.group.remove(r.m); r.m.material.dispose(); this.rings.splice(i, 1); }
    }
    for (let i = this.sprites.length - 1; i >= 0; i--) {
      const s = this.sprites[i];
      s.life -= dt;
      const u = 1 - Math.max(0, s.life / s.max);
      s.s.scale.setScalar(s.size * (1 + s.grow * u));
      s.s.material.opacity = 1 - u * u;
      if (s.life <= 0) { this.group.remove(s.s); s.s.material.dispose(); this.sprites.splice(i, 1); }
    }
    for (const l of this.lights) {
      l.life = Math.max(0, l.life - dt);
      l.l.intensity = l.i * (l.life / l.max);
    }
  }

  clear() {
    this.life.fill(0); this.size.fill(0);
    for (const r of this.rings) this.group.remove(r.m);
    for (const s of this.sprites) this.group.remove(s.s);
    this.rings.length = 0; this.sprites.length = 0;
  }
}

const beamGeo = (() => {
  const g = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true);
  g.rotateZ(-Math.PI / 2);
  return g;
})();

export class Beam {
  constructor() {
    this.group = new THREE.Group();
    this.mats = [];
    this.machRings = [];
    const shader = {
      vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uColor; uniform float uTime; uniform float uPower; uniform float uDir; uniform float uCore; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main(){
          float f = abs(dot(normalize(vN), normalize(vV)));
          float core = pow(f, 2.6);
          float turb = 0.72 + 0.28 * sin(vUv.y * 88.0 - uDir * uTime * 52.0 + sin(vUv.x * 25.13 + uTime * 14.0) * 1.8);
          float edge = smoothstep(0.0, 0.34, f);
          vec3 col = mix(uColor, vec3(0.96, 0.99, 1.0), core * uCore) * (0.42 + 0.65 * core) * turb * uPower;
          gl_FragColor = vec4(col * edge, 1.0);
        }`,
    };
    for (const [power, core] of [[0.72, 0.22], [0.85, 0.95], [0.12, 0.0]]) {
      const m = new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color(0x0ea5e9) }, uTime: { value: 0 }, uPower: { value: power }, uDir: { value: 1 }, uCore: { value: core } },
        ...shader, ...ADD,
      });
      this.mats.push(m);
      this.group.add(new THREE.Mesh(beamGeo, m));
    }
    this.muzzle = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, color: 0x38bdf8, opacity: 0.62, ...ADD, depthTest: false }));
    this.group.add(this.muzzle);
    // Volumetric Mach shock cones trailing along the beam
    const mGeo = new THREE.TorusGeometry(1.22, 0.06, 8, 28);
    mGeo.rotateY(Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const mr = new THREE.Mesh(mGeo, new THREE.MeshBasicMaterial({ color: 0x38bdf8, ...ADD, opacity: 0.55 }));
      this.machRings.push(mr);
      this.group.add(mr);
    }
    this.group.visible = false;
  }

  set(start, dir, len, radius, time, color, power) {
    this.group.visible = true;
    for (const m of this.mats) {
      const u = m.uniforms;
      if (m !== this.mats[1]) u.uColor.value.set(color);
      u.uTime.value = time; u.uDir.value = dir;
    }
    this.mats[0].uniforms.uPower.value = 0.68 * power;
    const [outer, inner, halo] = this.group.children;
    const pulse = 1 + 0.10 * Math.sin(time * 64);
    outer.position.set(start.x + (dir * len) / 2, start.y, start.z);
    outer.scale.set(len, radius * pulse, radius * pulse);
    inner.position.copy(outer.position);
    inner.scale.set(len, radius * 0.36, radius * 0.36);
    halo.position.copy(outer.position);
    halo.scale.set(len, radius * 1.95, radius * 1.95);
    this.muzzle.position.copy(start);
    this.muzzle.scale.setScalar(radius * (2.35 + Math.sin(time * 52) * 0.25));
    for (let i = 0; i < this.machRings.length; i++) {
      const dist = ((time * 18 + i * 2.8) % 10.5) + 0.4;
      const mr = this.machRings[i];
      mr.position.set(start.x + dir * dist, start.y, start.z);
      const sc = radius * (0.90 + (dist / 10.5) * 0.38);
      mr.scale.setScalar(sc);
      mr.material.color.set(color);
    }
  }
  hide() { this.group.visible = false; }
}

export class Ball {
  constructor(color) {
    this.group = new THREE.Group();
    this.rings = [];
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 } },
      vertexShader: `varying vec3 vP; varying vec3 vN; varying vec3 vV;
        void main(){ vP = position; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uColor; uniform float uTime; varying vec3 vP; varying vec3 vN; varying vec3 vV;
        void main(){
          vec3 n = normalize(vP);
          float a = atan(n.z, n.x);
          float b = asin(clamp(n.y, -1.0, 1.0));
          float swirl1 = sin(a * 6.0 + b * 10.0 - uTime * 20.0) * 0.5 + 0.5;
          float swirl2 = sin(a * 4.0 - b * 14.0 + uTime * 28.0) * 0.5 + 0.5;
          float core = pow(max(dot(normalize(vN), normalize(vV)), 0.0), 1.4);
          vec3 col = mix(uColor * 0.9, vec3(1.0), core * 0.42 + swirl1 * 0.34) * (1.0 + swirl2 * 0.28);
          gl_FragColor = vec4(col, 0.72 + 0.28 * core);
        }`,
      transparent: true,
    });
    this.group.add(new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), this.mat));
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(1.26 + i * 0.14, 0.036, 6, 40), new THREE.MeshBasicMaterial({ color: 0xe0f2fe, ...ADD }));
      this.group.add(r); this.rings.push(r);
    }
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, color, opacity: 0.48, ...ADD, depthTest: false }));
    this.group.add(this.halo);
    this.group.visible = false;
  }

  set(pos, radius, time, color) {
    this.group.visible = true;
    this.group.position.copy(pos);
    this.group.scale.setScalar(radius);
    this.mat.uniforms.uTime.value = time;
    if (color !== undefined) {
      this.mat.uniforms.uColor.value.set(color);
      this.halo.material.color.set(color);
    }
    this.rings[0].rotation.set(time * 11, time * 6, 0);
    this.rings[1].rotation.set(time * -9, 0, time * 13);
    this.rings[2].rotation.set(time * 5, time * -12, time * 7);
    this.halo.scale.setScalar(2.9 + Math.sin(time * 42) * 0.24);
  }
  hide() { this.group.visible = false; }
}

export class Aura {
  constructor() {
    this.group = new THREE.Group();
    this.power = 0;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0xfde047) }, uTime: { value: 0 }, uPower: { value: 0 } },
      vertexShader: `uniform float uTime; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main(){ vUv = uv; vec3 p = position;
          float w = sin(p.y*5.5 - uTime*11.0 + position.x*4.2)*0.055 + sin(p.y*9.5 - uTime*16.0 + position.z*5.4)*0.038;
          p.x += w*(0.3 + uv.y*1.65); p.z += w*(0.3 + uv.y*1.65);
          vec4 mv = modelViewMatrix * vec4(p,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uColor; uniform float uTime; uniform float uPower; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main(){
          float f = abs(dot(normalize(vN), normalize(vV)));
          float flame = 0.5 + 0.5 * sin(vUv.y * 22.0 - uTime * 19.0 + vUv.x * 28.0);
          float a = pow(1.0 - vUv.y, 1.55) * (0.16 + 0.82 * (1.0 - f)) * (0.55 + 0.45 * flame) * uPower * 0.44;
          vec3 col = mix(uColor, vec3(1.0), pow(1.0 - vUv.y, 6.0) * 0.45);
          gl_FragColor = vec4(col * a, 1.0);
        }`,
      side: THREE.DoubleSide, ...ADD,
    });
    for (const [r, h] of [[0.76, 2.75], [0.58, 2.35], [0.42, 1.95]]) {
      const g = new THREE.ConeGeometry(r, h, 24, 10, true);
      g.translate(0, h / 2, 0);
      const m = new THREE.Mesh(g, this.mat);
      m.renderOrder = 5;
      this.group.add(m);
    }
    this.group.visible = false;
  }

  set(color, target, dt, time) {
    this.power += (target - this.power) * Math.min(1, dt * 10);
    this.group.visible = this.power > 0.02;
    this.mat.uniforms.uPower.value = this.power * (0.9 + 0.1 * Math.sin(time * 30));
    this.mat.uniforms.uTime.value = time;
    this.mat.uniforms.uColor.value.set(color);
    this.group.scale.set(1, 0.85 + 0.25 * this.power, 1);
  }
}

export class Shuriken {
  constructor() {
    this.group = new THREE.Group();
    const blade = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, side: THREE.DoubleSide });
    const edge = new THREE.MeshBasicMaterial({ color: 0x38bdf8, ...ADD });
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group(); g.rotation.z = (i * Math.PI) / 2;
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.3, 0.03), blade); b.position.set(0.62, 0, 0); b.rotation.z = 0.12;
      const e = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.38, 0.01), edge); e.position.set(0.62, 0, 0); e.rotation.z = 0.12;
      g.add(b, e); this.group.add(g);
    }
    this.group.add(new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff })));
    this.group.add(new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.045, 6, 48), new THREE.MeshBasicMaterial({ color: 0xbae6fd, ...ADD })));
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, color: 0x38bdf8, ...ADD, depthTest: false }));
    this.halo.scale.setScalar(3.6); this.halo.material.opacity = 0.65;
    this.group.add(this.halo);
    this.group.visible = false;
  }
  set(x, y, time, scale = 1) {
    this.group.visible = true;
    this.group.position.set(x, y, 0.15);
    this.group.rotation.z = time * 32;
    this.group.scale.setScalar(scale * (1 + 0.06 * Math.sin(time * 50)));
  }
  hide() { this.group.visible = false; }
}

export class Sparks {
  constructor() {
    this.group = new THREE.Group();
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(8 * 6 * 3);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.mat = new THREE.LineBasicMaterial({ color: 0xe0f2fe, ...ADD });
    this.group.add(new THREE.LineSegments(this.geo, this.mat));
    this.group.visible = false;
  }
  update(x, y, color, on) {
    this.group.visible = on;
    if (!on) return;
    this.mat.color.set(color);
    let k = 0;
    for (let s = 0; s < 8; s++) {
      let px = x + (Math.random() - 0.5) * 0.9, py = y + 0.2 + Math.random() * 1.7, pz = (Math.random() - 0.5) * 0.6;
      const ang = Math.random() * Math.PI * 2;
      for (let i = 0; i < 3; i++) {
        const nx = px + Math.cos(ang) * 0.22 + (Math.random() - 0.5) * 0.25;
        const ny = py + (Math.random() - 0.3) * 0.35;
        const nz = pz + Math.sin(ang) * 0.22 + (Math.random() - 0.5) * 0.25;
        this.pos[k++] = px; this.pos[k++] = py; this.pos[k++] = pz;
        this.pos[k++] = nx; this.pos[k++] = ny; this.pos[k++] = nz;
        px = nx; py = ny; pz = nz;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
  }
}
