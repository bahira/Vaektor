// SSS-Rank Sunset Temple 3D Arena — zero external CDNs, procedural PBR stone floor (albedo + Sobel normal + roughness puddles),
// volumetric sunset god-ray shafts, swaying backlit SSS crimson banners, Torii gate, braziers, scorch decals & EffectComposer bloom.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FX } from './fx.mjs';

export const FOV = 38;
const isMobileDevice = () => /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.innerWidth <= 820;

const FinalShader = {
  uniforms: { tDiffuse: { value: null }, uAberr: { value: 0.008 }, uVig: { value: 0.92 }, uFlash: { value: 0 }, uTime: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uAberr; uniform float uVig; uniform float uFlash; uniform float uTime; varying vec2 vUv;
    float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
    void main(){
      vec2 c = vUv - 0.5; float d = dot(c,c); vec2 off = c * d * uAberr;
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, 1.16);
      // subtle warm sunset highlights & cool violet shadows
      col += vec3(0.014, 0.005, -0.004) * smoothstep(0.45, 0.95, l);
      col *= 1.0 - d * uVig;
      col = mix(col, vec3(1.0), uFlash);
      col += (hash12(gl_FragCoord.xy + fract(uTime)) - 0.5) * (1.0 / 255.0);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

function makeTempleFloorPBR() {
  const S = 512;
  const cAlb = document.createElement('canvas'); cAlb.width = cAlb.height = S;
  const gA = cAlb.getContext('2d');
  const cH = document.createElement('canvas'); cH.width = cH.height = S;
  const gH = cH.getContext('2d');
  const cR = document.createElement('canvas'); cR.width = cR.height = S;
  const gR = cR.getContext('2d');

  gA.fillStyle = '#4e4138'; gA.fillRect(0, 0, S, S);
  gH.fillStyle = '#909090'; gH.fillRect(0, 0, S, S);
  gR.fillStyle = '#b8b8b8'; gR.fillRect(0, 0, S, S);

  const n = 4, cell = S / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const shade = 78 + ((i * 37 + j * 53) % 28);
    gA.fillStyle = `rgb(${shade + 22},${shade + 6},${shade - 6})`;
    gA.fillRect(i * cell + 3, j * cell + 3, cell - 6, cell - 6);
    gH.fillStyle = '#d4d4d4';
    gH.fillRect(i * cell + 3, j * cell + 3, cell - 6, cell - 6);
    const rough = 128 + ((i * 29 + j * 71) % 64);
    gR.fillStyle = `rgb(${rough},${rough},${rough})`;
    gR.fillRect(i * cell + 3, j * cell + 3, cell - 6, cell - 6);

    for (let k = 0; k < 48; k++) {
      const rx = i * cell + Math.random() * cell;
      const ry = j * cell + Math.random() * cell;
      const light = Math.random() < 0.5;
      gA.fillStyle = light ? 'rgba(255,220,180,0.06)' : 'rgba(18,12,16,0.09)';
      gA.fillRect(rx, ry, 2 + Math.random() * 14, 2 + Math.random() * 6);
    }
  }
  // Golden inlaid hairline seams
  gA.strokeStyle = 'rgba(22,14,12,0.88)'; gA.lineWidth = 4;
  gH.strokeStyle = '#303030'; gH.lineWidth = 5;
  for (let i = 0; i <= n; i++) {
    gA.beginPath(); gA.moveTo(i * cell, 0); gA.lineTo(i * cell, S); gA.stroke();
    gA.beginPath(); gA.moveTo(0, i * cell); gA.lineTo(S, i * cell); gA.stroke();
    gH.beginPath(); gH.moveTo(i * cell, 0); gH.lineTo(i * cell, S); gH.stroke();
    gH.beginPath(); gH.moveTo(0, i * cell); gH.lineTo(S, i * cell); gH.stroke();
  }
  // Glossy damp reflection pools (dark roughness spots)
  for (let p = 0; p < 5; p++) {
    const px = Math.random() * S, py = Math.random() * S, pr = 36 + Math.random() * 58;
    const gr = gR.createRadialGradient(px, py, 6, px, py, pr);
    gr.addColorStop(0, 'rgba(32,32,32,0.92)');
    gr.addColorStop(1, 'rgba(180,180,180,0)');
    gR.fillStyle = gr; gR.beginPath(); gR.arc(px, py, pr, 0, Math.PI * 2); gR.fill();
  }

  // Convert height canvas -> Sobel tangent-space normal texture
  const hData = gH.getImageData(0, 0, S, S).data;
  const cN = document.createElement('canvas'); cN.width = cN.height = S;
  const gN = cN.getContext('2d');
  const nImg = gN.createImageData(S, S);
  const samp = (x, y) => hData[(((y + S) % S) * S + ((x + S) % S)) * 4] / 255;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (samp(x + 1, y) - samp(x - 1, y)) * 1.4;
    const dy = (samp(x, y + 1) - samp(x, y - 1)) * 1.4;
    const inv = 1 / Math.hypot(dx, dy, 1);
    const o = (y * S + x) * 4;
    nImg.data[o] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
    nImg.data[o + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
    nImg.data[o + 2] = Math.round((inv * 0.5 + 0.5) * 255);
    nImg.data[o + 3] = 255;
  }
  gN.putImageData(nImg, 0, 0);

  const setup = (canvas, srgb = false) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(9, 14);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: setup(cAlb, true), normalMap: setup(cN, false), roughnessMap: setup(cR, false) };
}

export class Stage3D {
  constructor(container) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.1, 300);
    this.fx = new FX();
    this.trauma = 0;
    this.zoom = 1;
    this.sssOn = true;
    this.quality = isMobileDevice() ? 'medium' : 'high';
    this.onQuality = null;
    this.slowFor = 0;
    this.camPos = new THREE.Vector3(0, 1.75, 9.2);
    this.camLook = new THREE.Vector3(0, 1.2, 0);
    this.flames = [];
    this.flameLights = [];
    this.bannerMats = [];
    this.banners = [];
    this.scorchDecals = [];
    this.godRays = [];
    this.backdrop = null;
    this.time = 0;
    this.w = 1; this.h = 1;

    this.renderer = new THREE.WebGLRenderer({ antialias: !isMobileDevice(), powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = !isMobileDevice();
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x160a1c);
    this.scene.fog = new THREE.FogExp2(0x28102b, 0.017);
    this.build();
    this.scene.add(this.fx.group);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(isMobileDevice() ? 160 : 320, isMobileDevice() ? 160 : 320), 0.30, 0.42, 0.94);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.final = new ShaderPass(FinalShader);
    this.composer.addPass(this.final);
    this.resize();
  }

  build() {
    const S = this.scene;
    S.add(new THREE.HemisphereLight(0xffe0c4, 0x452236, 1.28));
    const key = new THREE.DirectionalLight(0xffe0b8, 2.05);
    key.position.set(-5, 11, 8);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera;
    sc.left = -15; sc.right = 15; sc.top = 9; sc.bottom = -5; sc.near = 1; sc.far = 45;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.03;
    S.add(key);
    const rim = new THREE.DirectionalLight(0xff7e38, 1.35);
    rim.position.set(2, 5, -10);
    S.add(rim);

    // High-res PBR temple floor
    const pbr = makeTempleFloorPBR();
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(70, 120),
      new THREE.MeshStandardMaterial({ ...pbr, color: 0xffeede, roughness: 0.85, metalness: 0.14, normalScale: new THREE.Vector2(0.85, 0.85) }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    S.add(floor);

    for (const [r0, r1, op] of [[3.15, 3.32, 0.56], [5.55, 5.66, 0.38], [8.95, 9.04, 0.24]]) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(r0, r1, 72),
        new THREE.MeshBasicMaterial({ color: 0xffa63a, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.014;
      S.add(ring);
    }

    // Sunset arena backdrop
    const map = new THREE.TextureLoader().load('./assets/nvg-arena.jpg');
    map.colorSpace = THREE.SRGBColorSpace;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(104, 58), new THREE.MeshBasicMaterial({ map, fog: false, color: 0xefe2ee }));
    back.position.set(0, 1.2, -46);
    this.backdrop = back;
    S.add(back);

    // Volumetric sunset god-ray shafts radiating from horizon sun
    const shaftMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uCol: { value: new THREE.Color(0xffa458) } },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `uniform float uTime; uniform vec3 uCol; varying vec2 vUv;
        void main(){
          float horiz = sin(vUv.x * 3.14159);
          float vert = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
          float flick = 0.8 + 0.2 * sin(uTime * 1.4 + vUv.x * 8.0);
          float a = horiz * horiz * vert * flick * 0.085;
          gl_FragColor = vec4(uCol * a, a);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    for (let i = 0; i < 4; i++) {
      const ray = new THREE.Mesh(new THREE.PlaneGeometry(8 + i * 2, 34), shaftMat);
      ray.position.set((i - 1.5) * 6.5, 9.5, -26 - i * 1.8);
      ray.rotation.z = (i - 1.5) * 0.28;
      this.godRays.push(ray);
      S.add(ray);
    }

    // Carved stone columns & swaying SSS crimson banners
    const stone = new THREE.MeshStandardMaterial({ color: 0x8e7c6d, roughness: 0.88, metalness: 0.08, flatShading: true });
    const stoneDark = new THREE.MeshStandardMaterial({ color: 0x5c4d46, roughness: 0.92, metalness: 0.10, flatShading: true });
    const red = new THREE.MeshStandardMaterial({ color: 0x9b1c1c, roughness: 0.56, metalness: 0.08 });

    const column = (x, z, h, r = 0.55, broken = false) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r, h, 12), stone);
      m.position.set(x, h / 2, z); m.castShadow = m.receiveShadow = true; S.add(m);
      const b = new THREE.Mesh(new THREE.BoxGeometry(r * 2.6, 0.36, r * 2.6), stoneDark);
      b.position.set(x, 0.18, z); b.receiveShadow = true; S.add(b);
      if (!broken) {
        const t = new THREE.Mesh(new THREE.BoxGeometry(r * 2.4, 0.32, r * 2.4), stoneDark);
        t.position.set(x, h + 0.16, z); S.add(t);
      }
    };
    for (const [x, z, h, r, br] of [
      [-7.5, -7, 4.8, 0.6, false], [-3.6, -10.5, 5.4, 0.6, true], [3.6, -9.5, 5.8, 0.6, false], [8, -7.5, 4.4, 0.6, true],
      [-12.5, -5, 3.6, 0.7, true], [13, -6, 5.2, 0.7, false], [-15, -9, 6.5, 0.8, false], [16, -10, 6.0, 0.8, true],
    ]) column(x, z, h, r, br);

    // Boundary pillars + glowing rune rings + backlit SSS crimson silk banners
    const makeBannerMat = () => {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uSssEnable: { value: 1.0 } },
        vertexShader: `uniform float uTime; varying vec2 vUv; varying vec3 vN;
          void main(){
            vUv=uv; vec3 p=position;
            float wave = sin(p.y*2.4 - uTime*3.6) * (1.0 - uv.y) * 0.24;
            p.z += wave; p.x += cos(p.y*1.8 - uTime*2.8) * (1.0 - uv.y) * 0.08;
            vN = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0);
          }`,
        fragmentShader: `uniform float uSssEnable; varying vec2 vUv; varying vec3 vN;
          void main(){
            vec3 base = mix(vec3(0.45,0.03,0.08), vec3(0.76,0.09,0.14), vUv.y);
            float trim = step(vUv.x, 0.08) + step(0.92, vUv.x) + step(vUv.y, 0.06);
            vec3 col = mix(base, vec3(0.92,0.68,0.22), clamp(trim, 0.0, 1.0));
            // Sunset backlit subsurface glow through thin silk banner!
            float sss = uSssEnable * pow(max(0.0, 1.0 - abs(vN.z)), 1.6) * 0.42;
            col += vec3(1.0, 0.24, 0.14) * sss;
            gl_FragColor = vec4(col, 1.0);
          }`,
        side: THREE.DoubleSide,
      });
      this.bannerMats.push(mat);
      return mat;
    };

    for (const sx of [-1, 1]) {
      column(sx * 10.6, 0, 5.5, 0.62);
      const rune = new THREE.Mesh(new THREE.TorusGeometry(0.67, 0.04, 8, 32), new THREE.MeshBasicMaterial({ color: 0xffb347 }));
      rune.rotation.x = Math.PI / 2; rune.position.set(sx * 10.6, 2.25, 0); S.add(rune);
      const ban = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 3.2, 4, 12), makeBannerMat());
      ban.position.set(sx * 8.6, 3.4, -7.2);
      this.banners.push(ban); S.add(ban);
    }

    // Torii gate
    for (const px of [-4.4, 4.4]) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 7.2, 14), red);
      m.position.set(px, 3.6, -14); m.castShadow = true; S.add(m);
    }
    const beam1 = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.52, 0.72), red);
    beam1.position.set(0, 7.2, -14);
    const beam2 = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.36, 0.52), red);
    beam2.position.set(0, 6.05, -14);
    S.add(beam1, beam2);

    // Rocks
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(rockGeo, i % 2 ? stone : stoneDark);
      const side = i % 2 ? 1 : -1;
      m.position.set(side * (11.5 + Math.random() * 6), 0.2, -9 + Math.random() * 7);
      m.scale.set(0.5 + Math.random() * 1.3, 0.4 + Math.random() * 1.1, 0.5 + Math.random() * 1.2);
      m.rotation.set(Math.random() * 3, Math.random() * 3, 0);
      m.castShadow = m.receiveShadow = true; S.add(m);
    }

    // Braziers with glowing flames
    for (const [x, z] of [[-6.6, -4.4], [6.6, -4.4]]) {
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.26, 0.92, 12), stoneDark);
      bowl.position.set(x, 0.46, z); bowl.castShadow = true; S.add(bowl);
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 12), new THREE.MeshBasicMaterial({ color: 0xffa63d }));
      flame.position.set(x, 1.18, z); S.add(flame); this.flames.push(flame);
      const pl = new THREE.PointLight(0xff8a3d, 15, 10, 1.7);
      pl.position.set(x, 1.55, z); S.add(pl); this.flameLights.push(pl);
    }

    // Reusable impact scorch decal pool
    const scCanvas = document.createElement('canvas'); scCanvas.width = scCanvas.height = 128;
    const sg = scCanvas.getContext('2d');
    const gr = sg.createRadialGradient(64, 64, 4, 64, 64, 62);
    gr.addColorStop(0, 'rgba(8,4,4,0.78)');
    gr.addColorStop(0.55, 'rgba(24,10,8,0.45)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    sg.fillStyle = gr; sg.fillRect(0, 0, 128, 128);
    this.scorchTex = new THREE.CanvasTexture(scCanvas);
  }

  addScorch(x, radius = 1.4) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(radius * 2, radius * 1.4),
      new THREE.MeshBasicMaterial({ map: this.scorchTex, transparent: true, opacity: 0.72, depthWrite: false }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.018, (Math.random() - 0.5) * 0.4);
    this.scene.add(m);
    this.scorchDecals.push(m);
    if (this.scorchDecals.length > 10) {
      const old = this.scorchDecals.shift();
      this.scene.remove(old); old.geometry.dispose(); old.material.dispose();
    }
  }

  setSSS(on) {
    this.sssOn = Boolean(on);
    for (const m of this.bannerMats) m.uniforms.uSssEnable.value = on ? 1.0 : 0.0;
  }

  setQuality(q, notify = true) {
    if (this.quality === q) return;
    this.quality = q;
    this.renderer.shadowMap.enabled = q === 'high' && !isMobileDevice();
    const res = q === 'high' ? 320 : q === 'medium' ? 180 : 96;
    this.bloom.setSize(res, res);
    this.slowFor = 0;
    this.resize();
    if (notify) this.onQuality?.(q);
  }

  autoQuality(fps, dt) {
    if (this.quality === 'low') return;
    if (fps < 36) this.slowFor += dt;
    else this.slowFor = Math.max(0, this.slowFor - dt * 0.5);
    if (this.slowFor > 3.0) this.setQuality('low');
  }

  resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.w = w; this.h = h;
    const dpr = window.devicePixelRatio || 1;
    const mob = isMobileDevice();
    const maxPr = this.quality === 'high' ? (mob ? 1.5 : 1.75) : this.quality === 'medium' ? 1.3 : 1;
    const pr = Math.min(dpr, maxPr);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    const portrait = w / h < 0.9;
    this.camera.fov = portrait ? 52 : FOV;
    this.camera.updateProjectionMatrix();
    if (this.backdrop) this.backdrop.position.z = portrait ? -22 : -46;
    this.fx.setViewport(h * pr, this.camera.fov);
  }

  shake(amp) {
    this.trauma = Math.min(1, this.trauma + amp);
  }

  update(dt, c) {
    this.time += dt;
    const t = this.time;
    const aspect = this.w / this.h;
    const tanV = Math.tan((this.camera.fov * Math.PI) / 360);
    const portrait = aspect < 0.9;
    const margin = portrait ? 2.35 : 2.1;
    const want = (c.spread / 2 + margin) / (tanV * aspect);
    let z = Math.min(portrait ? 24 : 26, Math.max(6.0, want));
    let px = c.mid, py = 1.62 + c.top * 0.28, ly = 1.15 + c.top * 0.4, lx = c.mid;
    if (c.ko) z *= 0.86;
    z *= this.zoom;
    if (c.cine) {
      z = 4.4; px = c.cine.x + c.cine.dir * 1.6; py = 1.48; lx = c.cine.x + c.cine.dir * 0.45; ly = 1.25;
    }
    const k = 1 - Math.exp(-dt * (c.cine ? 9 : 5.5));
    this.camPos.x += (px - this.camPos.x) * k;
    this.camPos.y += (py - this.camPos.y) * k;
    this.camPos.z += (z - this.camPos.z) * k;
    this.camLook.x += (lx - this.camLook.x) * k;
    this.camLook.y += (ly - this.camLook.y) * k;
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    const s = this.trauma * this.trauma * 0.45;
    this.camera.position.set(
      this.camPos.x + Math.sin(t * 91) * s,
      this.camPos.y + Math.sin(t * 77 + 1.3) * s * 0.8,
      this.camPos.z + Math.sin(t * 63 + 2.1) * s * 0.4,
    );
    this.camera.lookAt(this.camLook.x + Math.sin(t * 83 + 0.7) * s * 0.5, this.camLook.y + Math.sin(t * 97) * s * 0.5, 0);

    for (const m of this.bannerMats) m.uniforms.uTime.value = t;
    for (const r of this.godRays) r.material.uniforms.uTime.value = t;

    for (let i = 0; i < this.flames.length; i++) {
      const f = this.flames[i];
      f.scale.set(1 + Math.sin(t * 17 + i) * 0.16, 1.32 + Math.sin(t * 23 + i * 2) * 0.3, 1 + Math.cos(t * 19) * 0.16);
      this.flameLights[i].intensity = 14 + Math.sin(t * 21 + i) * 3;
      if (Math.random() < dt * 36) this.fx.p(f.position.x, 1.25, f.position.z, (Math.random() - 0.5) * 0.6, 1.2 + Math.random() * 1.6, (Math.random() - 0.5) * 0.4, 0.95, 0.14, 0xffa040, 0.5, 0.4, 0.9);
    }
    if (Math.random() < dt * 20) this.fx.p((Math.random() - 0.5) * 28, Math.random() * 0.5, -6 + Math.random() * 9, (Math.random() - 0.5) * 0.5, 0.35 + Math.random() * 0.5, 0, 3.8, 0.08, 0xffc070, 0, 0, 0.55);
    this.fx.update(dt);
  }

  render(flash = 0) {
    if (this.quality === 'low') {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.final.uniforms.uFlash.value = flash;
    this.final.uniforms.uTime.value = this.time;
    this.composer.render();
  }

  dispose() {
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
