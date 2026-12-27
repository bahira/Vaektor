// SSS-Rank Sculpted Anime Fighters (Naruto & Son Goku) driven by VÆKTOR SE(3) rig.
// Features custom FighterZ 3-band Cel + Subsurface Scattering (SSS) ShaderMaterial,
// high-res CanvasTexture anime faces (whiskers, Kurama slit eyes, SSJ/SSB eyes, 悟 kanji),
// inverted-hull comic ink outlines, fluttering ribbons/sash, and dynamic energy bounce lighting.
import * as THREE from 'three';
import { NJ } from './rig.mjs';

const UP = new THREE.Vector3(0, 1, 0);

const SSS_CEL_VERT = `
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying vec3 vPosL;
  varying vec2 vUv;
  void main() {
    vPosL = position;
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPosW = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SSS_CEL_FRAG = `
  uniform vec3 uBaseColor;
  uniform vec3 uShadowColor;
  uniform vec3 uDeepColor;
  uniform vec3 uRimColor;
  uniform vec3 uSssColor;
  uniform float uSssStrength;
  uniform float uSssEnable;
  uniform float uSpecPower;
  uniform float uSpecStrength;
  uniform float uRimStrength;
  uniform float uEmissive;
  uniform vec3 uEmissiveColor;
  uniform float uClothFolds;
  uniform float uUseTex;
  uniform sampler2D uTexMap;
  uniform vec3 uKeyDir;
  uniform vec3 uBackDir;
  uniform vec3 uEnergyPos;
  uniform vec3 uEnergyCol;
  uniform float uEnergyStr;
  uniform float uTime;

  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying vec3 vPosL;
  varying vec2 vUv;

  void main() {
    vec3 N = normalize(vNormalW);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(cameraPosition - vPosW);
    vec3 L = normalize(uKeyDir);
    vec3 Lb = normalize(uBackDir);

    vec3 baseCol = uBaseColor;
    vec3 shCol = uShadowColor;
    vec3 dpCol = uDeepColor;
    if (uUseTex > 0.5) {
      vec4 tex = texture2D(uTexMap, vUv);
      baseCol = mix(baseCol, tex.rgb, tex.a);
      shCol = mix(shCol, tex.rgb * 0.72, tex.a);
      dpCol = mix(dpCol, tex.rgb * 0.45, tex.a);
    }

    float foldBias = 0.0;
    if (uClothFolds > 0.5) {
      float fold = sin(vUv.x * 28.0 + sin(vUv.y * 8.0) * 0.85) * 0.5 + 0.5;
      foldBias = (fold - 0.5) * 0.14;
    }

    // 3-band FighterZ cel terminator
    float ndl = dot(N, L) + foldBias;
    float litBand = smoothstep(0.04, 0.14, ndl);
    float deepBand = smoothstep(-0.48, -0.32, ndl);
    vec3 col = mix(dpCol, shCol, deepBand);
    col = mix(col, baseCol, litBand);

    // Physically inspired Subsurface Scattering (terminator warmth + backlit sunset translucency)
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 1.0 - ndv;
    if (uSssEnable > 0.5 && uSssStrength > 0.001) {
      float sssBand = smoothstep(-0.24, 0.06, ndl) * (1.0 - smoothstep(0.06, 0.34, ndl));
      vec3 backH1 = normalize(L + N * 0.42);
      vec3 backH2 = normalize(Lb + N * 0.42);
      float trans1 = pow(clamp(dot(V, -backH1), 0.0, 1.0), 2.8) * (0.35 + 0.65 * fresnel);
      float trans2 = pow(clamp(dot(V, -backH2), 0.0, 1.0), 2.6) * (0.45 + 0.55 * fresnel);
      col += uSssColor * uSssStrength * (sssBand * 0.34 + trans1 * 0.38 + trans2 * 0.65);
    }

    // Crisp anime specular / hair halo
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), uSpecPower);
    col += mix(uRimColor, vec3(1.0), 0.55) * smoothstep(0.56, 0.66, spec) * uSpecStrength * 0.62;

    // Warm sunset backlight razor rim
    float rim = smoothstep(0.68, 0.84, fresnel) * smoothstep(-0.15, 0.5, dot(N, Lb));
    col += uRimColor * rim * uRimStrength * 0.62;

    // Dynamic energy bounce + SSS translucency from Rasengan / Kamehameha / Rasenshuriken!
    if (uEnergyStr > 0.01) {
      vec3 toE = uEnergyPos - vPosW;
      float d = length(toE);
      vec3 Le = toE / max(d, 0.001);
      float atten = 1.0 / (1.0 + d * d * 0.42);
      float eEdge = smoothstep(0.54, 0.86, fresnel) * (0.25 + 0.75 * max(dot(N, Le), 0.0));
      col += uEnergyCol * eEdge * uEnergyStr * atten * 0.78;
      if (uSssEnable > 0.5 && uSssStrength > 0.001) {
        vec3 eBackH = normalize(Le + N * 0.45);
        float eSss = pow(clamp(dot(V, -eBackH), 0.0, 1.0), 2.4) * atten * uEnergyStr * 0.52;
        col += mix(uSssColor, uEnergyCol, 0.4) * uSssStrength * eSss;
      }
    }

    // Self-emissive glow (Kurama / SSJ / SSB / eyes)
    col += uEmissiveColor * uEmissive * (0.94 + 0.06 * sin(uTime * 14.0 + vPosW.y * 6.0));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const OUTLINE_MAT = new THREE.MeshBasicMaterial({ color: 0x10070a, side: THREE.BackSide });

function makeShared() {
  return {
    uKeyDir: { value: new THREE.Vector3(-0.42, 0.72, 0.56).normalize() },
    uBackDir: { value: new THREE.Vector3(0.22, 0.42, -0.88).normalize() },
    uEnergyPos: { value: new THREE.Vector3(0, 1.2, 0.5) },
    uEnergyCol: { value: new THREE.Color(0x38bdf8) },
    uEnergyStr: { value: 0.0 },
    uSssEnable: { value: 1.0 },
    uTime: { value: 0 },
  };
}

function makeCelMat(shared, baseHex, opts = {}) {
  const base = new THREE.Color(baseHex);
  const sh = opts.shadow ? new THREE.Color(opts.shadow) : base.clone().multiplyScalar(0.58).lerp(new THREE.Color('#2a1220'), 0.22);
  const dp = opts.deep ? new THREE.Color(opts.deep) : base.clone().multiplyScalar(0.32).lerp(new THREE.Color('#180814'), 0.35);
  return new THREE.ShaderMaterial({
    vertexShader: SSS_CEL_VERT,
    fragmentShader: SSS_CEL_FRAG,
    uniforms: {
      ...shared,
      uBaseColor: { value: base },
      uShadowColor: { value: sh },
      uDeepColor: { value: dp },
      uRimColor: { value: new THREE.Color(opts.rim || '#ffb067') },
      uSssColor: { value: new THREE.Color(opts.sssCol || '#ff4e28') },
      uSssStrength: { value: opts.sss ?? 0.0 },
      uSpecPower: { value: opts.specPow ?? 26 },
      uSpecStrength: { value: opts.specStr ?? 0.22 },
      uRimStrength: { value: opts.rimStr ?? 0.58 },
      uEmissive: { value: opts.emissive ?? 0.0 },
      uEmissiveColor: { value: new THREE.Color(opts.emissiveCol || baseHex) },
      uClothFolds: { value: opts.clothFolds ?? 0.0 },
      uUseTex: { value: opts.tex ? 1.0 : 0.0 },
      uTexMap: { value: opts.tex || null },
    },
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
}

// High-res Kanji 悟 chest emblem texture for Son Goku's gi
function makeGoKanjiTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#fffdf8';
  g.beginPath(); g.arc(128, 128, 112, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#120e12';
  g.lineWidth = 10;
  g.stroke();
  g.fillStyle = '#120e12';
  g.font = '900 156px "Noto Sans CJK JP", "Hiragino Sans", "Yu Gothic", serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('悟', 128, 134);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Engraved Uzumaki spiral crest for Naruto's Shippuden jacket back
function makeUzumakiTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#d81b2a';
  g.beginPath(); g.arc(128, 128, 114, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#1c0608';
  g.lineWidth = 12;
  g.beginPath();
  for (let a = 0; a < Math.PI * 4.4; a += 0.12) {
    const r = a * 7.4;
    const x = 128 + Math.cos(a) * r;
    const y = 128 + Math.sin(a) * r;
    if (a === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// High-res Alpha-Masked Anime Eye Texture (per character & form!)
function makeEyeTex(isRightEye, style) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 160;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 160);
  g.save();
  if (!isRightEye) { g.translate(256, 0); g.scale(-1, 1); }

  // Bold white sclera
  g.beginPath();
  g.moveTo(24, 62);
  g.lineTo(228, 36);
  g.lineTo(216, 116);
  g.lineTo(36, 122);
  g.closePath();
  g.fillStyle = '#fafcff';
  g.fill();
  g.clip();

  // Upper lid shadow
  const sh = g.createLinearGradient(0, 32, 0, 82);
  sh.addColorStop(0, 'rgba(28, 18, 34, 0.34)');
  sh.addColorStop(1, 'rgba(28, 18, 34, 0)');
  g.fillStyle = sh; g.fillRect(0, 30, 256, 60);

  const irisColors = {
    naruto0: ['#60a5fa', '#2563eb', '#1e3a8a'],
    naruto1: ['#ff4d24', '#dc2626', '#450a0a'],
    goku0:   ['#374151', '#111827', '#030712'],
    goku1:   ['#5eead4', '#14b8a6', '#0f766e'],
    goku2:   ['#7dd3fc', '#0ea5e9', '#0369a1'],
  }[style] || ['#38bdf8', '#0284c7', '#082f49'];

  const cx = 112, cy = 82;
  const ig = g.createRadialGradient(cx, cy + 10, 4, cx, cy, 42);
  ig.addColorStop(0, irisColors[0]);
  ig.addColorStop(0.55, irisColors[1]);
  ig.addColorStop(1, irisColors[2]);
  g.fillStyle = ig;
  g.beginPath(); g.ellipse(cx, cy, 38, 42, 0, 0, Math.PI * 2); g.fill();

  // Pupil (vertical slit for Kurama mode!)
  g.fillStyle = '#07050a';
  g.beginPath();
  if (style === 'naruto1') g.ellipse(cx, cy, 7, 36, 0, 0, Math.PI * 2);
  else g.ellipse(cx, cy, 13, 14, 0, 0, Math.PI * 2);
  g.fill();

  // Catchlights
  g.fillStyle = '#ffffff';
  g.beginPath(); g.ellipse(cx - 14, cy - 15, 8, 6, -0.3, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(cx + 12, cy + 13, 4, 0, Math.PI * 2); g.fill();
  g.restore();

  // Sharp comic upper lash
  g.save();
  if (!isRightEye) { g.translate(256, 0); g.scale(-1, 1); }
  g.beginPath();
  g.moveTo(16, 60);
  g.quadraticCurveTo(120, 26, 236, 30);
  g.lineTo(226, 52);
  g.quadraticCurveTo(124, 46, 30, 74);
  g.closePath();
  g.fillStyle = '#0e070a';
  g.fill();
  g.restore();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Brushed steel Konoha headband plate texture
function makeKonohaPlateTex() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 256, 128);
  bg.addColorStop(0, '#9aa5b5'); bg.addColorStop(0.5, '#eef3f8'); bg.addColorStop(1, '#7c8899');
  g.fillStyle = bg; g.fillRect(0, 0, 256, 128);
  // Rivets
  g.fillStyle = '#475569';
  for (const [rx, ry] of [[20, 24], [20, 104], [236, 24], [236, 104]]) {
    g.beginPath(); g.arc(rx, ry, 7, 0, Math.PI * 2); g.fill();
  }
  // Engraved Konoha leaf swirl
  g.strokeStyle = '#1e293b'; g.lineWidth = 7; g.lineCap = 'round';
  g.beginPath();
  for (let a = 0; a < Math.PI * 3.1; a += 0.14) {
    const r = 6 + a * 3.8;
    const x = 126 + Math.cos(a) * r, y = 66 + Math.sin(a) * r;
    if (a === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.stroke();
  g.beginPath(); g.moveTo(158, 52); g.lineTo(188, 36); g.lineTo(164, 72); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function part(group, geo, mat, p = [0, 0, 0], s = [1, 1, 1], r = [0, 0, 0], outline = 0.04) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(p[0], p[1], p[2]);
  m.scale.set(s[0], s[1], s[2]);
  m.rotation.set(r[0], r[1], r[2]);
  m.castShadow = true;
  group.add(m);
  if (outline > 0) {
    const o = new THREE.Mesh(geo, OUTLINE_MAT);
    o.scale.setScalar(1 + outline);
    m.add(o);
  }
  return m;
}

function spike(group, mat, dir, len, rad, center, out = 0.05) {
  const d = new THREE.Vector3(dir[0], dir[1], dir[2]).normalize();
  const g = new THREE.ConeGeometry(rad, len, 7);
  g.translate(0, len / 2, 0);
  const m = new THREE.Mesh(g, mat);
  m.position.set(center[0] + d.x * 0.09, center[1] + d.y * 0.09, center[2] + d.z * 0.09);
  m.quaternion.setFromUnitVectors(UP, d);
  m.castShadow = true;
  group.add(m);
  if (out > 0) {
    const o = new THREE.Mesh(g, OUTLINE_MAT);
    o.scale.setScalar(1 + out);
    m.add(o);
  }
  return m;
}

const sph = (r) => new THREE.SphereGeometry(r, 20, 16);
const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 8, 16);
const cyl = (r, h) => new THREE.CylinderGeometry(r, r, h, 16);
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const tor = (r, t) => new THREE.TorusGeometry(r, t, 8, 22);

const LOOKS = {
  naruto: { skin: '#f7c59a', skinSss: '#ff4824', hair: '#facc15', top: '#1d1e26', top2: '#f97316', pants: '#f97316', accent: '#1e3a8a', boots: '#16171d' },
  goku:   { skin: '#f2b78a', skinSss: '#ff4824', hair: '#181a24', top: '#f97316', top2: '#1d4ed8', pants: '#f97316', accent: '#1d4ed8', boots: '#1d4ed8' },
};

export class FighterView {
  constructor(char, ghost = false) {
    this.char = char;
    this.ghost = ghost;
    this.root = new THREE.Group();
    this.joints = [];
    this.mats = {};
    this.shared = makeShared();
    this.hairSets = [];
    this.bodyMats = [];
    this.tails = null;
    this.eyeMats = { L: null, R: null };
    this.eyeTexSets = {};
    this.hitboxGroup = new THREE.Group();
    this.hitboxGroup.visible = false;
    this.root.add(this.hitboxGroup);

    const L = LOOKS[char];
    for (let j = 0; j < NJ; j++) {
      const g = new THREE.Group();
      this.joints.push(g);
      this.root.add(g);
    }
    const J = this.joints;
    const M = (name, hex, opts = {}, body = false) => {
      const mt = ghost
        ? new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0.45, depthWrite: false })
        : makeCelMat(this.shared, hex, opts);
      this.mats[name] = mt;
      if (body && !ghost) this.bodyMats.push(mt);
      return mt;
    };
    const ol = ghost ? 0 : 0.036;

    const skin = M('skin', L.skin, { shadow: '#c57750', deep: '#824124', sss: 0.78, sssCol: L.skinSss, specPow: 28, specStr: 0.14, rimStr: 0.56 });
    const top = M('top', L.top, { sss: char === 'goku' ? 0.46 : 0.14, sssCol: char === 'goku' ? '#ff6a18' : '#8088a8', clothFolds: 1.0, rimStr: 0.62 }, true);
    const top2 = M('top2', L.top2, { sss: char === 'naruto' ? 0.46 : 0.25, sssCol: char === 'naruto' ? '#ff6a18' : '#38bdf8', clothFolds: 1.0 }, true);
    const pants = M('pants', L.pants, { sss: 0.44, sssCol: '#ff6a18', clothFolds: 1.0 }, true);
    const accent = M('accent', L.accent, { sss: 0.28, sssCol: '#38bdf8', clothFolds: 0.8 });
    const boots = M('boots', L.boots, { specPow: 44, specStr: 0.42, rimStr: 0.55 });
    const white = M('white', '#f4f4f0', { sss: 0.32, sssCol: '#ffd8a8', clothFolds: 0.5 });
    const dark = M('dark', '#1a1b24', { specPow: 32, specStr: 0.25 });
    const hair = M('hair', L.hair, { sss: char === 'naruto' ? 0.52 : 0.08, sssCol: '#ffb703', specPow: 48, specStr: 0.62, rimStr: 0.72, doubleSide: true });
    const metal = M('metal', '#cbd5e1', { specPow: 64, specStr: 0.85, rimStr: 0.85 });
    const red = M('red', '#dc2626', { sss: 0.45, sssCol: '#ff1e3a' });
    const olive = M('olive', '#6b6b3a', { sss: 0.12 });

    // Pelvis + belt / fluttering obi sash
    part(J[0], sph(0.175), pants, [0, -0.02, 0], [1.08, 0.82, 0.90], [0, 0, 0], ol);
    part(J[0], tor(0.142, 0.038), char === 'naruto' ? dark : accent, [0, 0.06, 0], [1, 0.84, 1], [Math.PI / 2, 0, 0], ol);
    if (char === 'goku') {
      const sash = new THREE.Group();
      sash.position.set(0.115, -0.02, 0.03);
      part(sash, box(0.03, 0.26, 0.065), accent, [0, -0.07, 0.03], [1, 1, 1], [0, 0, 0.28], ol * 0.5);
      part(sash, box(0.03, 0.21, 0.06), accent, [0, -0.05, -0.05], [1, 1, 1], [0, 0, 0.14], ol * 0.5);
      J[0].add(sash);
      this.tails = sash;
    }

    // Abdomen
    part(J[1], cap(0.152, 0.04), char === 'naruto' ? top2 : pants, [0, 0.06, 0], [1.02, 1, 0.82], [0, 0, 0], ol);
    if (char === 'naruto') part(J[1], box(0.014, 0.22, 0.02), white, [0.15, 0.06, 0], [1, 1, 1], [0, 0, 0], 0);

    // Chest + shoulders + emblems
    part(J[2], cap(0.195, 0.04), top, [0, 0.1, 0], [1.14, 1, 0.84], [0, 0, 0], ol);
    part(J[2], cyl(0.052, 0.12), skin, [0, 0.3, 0], [1, 1, 1], [0, 0, 0], ol);
    part(J[2], sph(0.082), top, [0, 0.19, -0.215], [1.06, 0.84, 0.92], [0, 0, 0], ol);
    part(J[2], sph(0.082), top, [0, 0.19, 0.215], [1.06, 0.84, 0.92], [0, 0, 0], ol);

    if (char === 'naruto') {
      // Ribbed white collar + red Uzumaki spiral crest
      part(J[2], tor(0.088, 0.044), white, [0, 0.285, 0], [1, 1, 1], [Math.PI / 2, 0, 0], ol);
      if (!ghost) {
        const uzuTex = makeUzumakiTex();
        const uzuMat = new THREE.MeshBasicMaterial({ map: uzuTex, transparent: true });
        part(J[2], new THREE.CircleGeometry(0.072, 24), uzuMat, [-0.192, 0.12, 0], [1, 1, 1], [0, -Math.PI / 2, 0], 0);
        part(J[2], new THREE.CircleGeometry(0.042, 20), uzuMat, [0.198, 0.13, 0.095], [1, 1, 1], [0, Math.PI / 2 - 0.35, 0], 0);
      }
      // Subtle jacket trim
      part(J[2], box(0.016, 0.28, 0.022), white, [0.192, 0.09, 0], [1, 1, 1], [0, 0, 0], 0);
    } else {
      // Goku blue undershirt V-neck + crisp 悟 kanji emblem
      part(J[2], box(0.022, 0.16, 0.13), top2, [0.172, 0.19, 0], [1, 1, 1], [0, 0, -0.35], 0);
      if (!ghost) {
        const goTex = makeGoKanjiTex();
        const goMat = new THREE.MeshBasicMaterial({ map: goTex, transparent: true });
        part(J[2], new THREE.CircleGeometry(0.048, 22), goMat, [0.204, 0.145, 0.105], [1, 1, 1], [0, Math.PI / 2 - 0.25, 0], 0);
        part(J[2], new THREE.CircleGeometry(0.088, 24), goMat, [-0.196, 0.14, 0], [1, 1, 1], [0, -Math.PI / 2, 0], 0);
      }
    }

    // Head + Sculpted Face (nose, ears, brow, anime eyes)
    const H = J[3];
    const hc = [0, 0.17, 0];
    part(H, sph(0.15), skin, hc, [1.02, 1.05, 0.94], [0, 0, 0], ol);
    part(H, sph(0.022), skin, [0.145, 0.152, 0], [1.1, 0.78, 0.65], [0, 0, -0.25], 0); // nose tip
    part(H, sph(0.03), skin, [0, 0.16, 0.142], [1, 1.05, 0.55], [0, 0, 0], 0); // ear R
    part(H, sph(0.03), skin, [0, 0.16, -0.142], [1, 1.05, 0.55], [0, 0, 0], 0); // ear L

    if (!ghost) {
      const styles = char === 'naruto' ? ['naruto0', 'naruto1'] : ['goku0', 'goku1', 'goku2'];
      for (const st of styles) {
        this.eyeTexSets[st] = { L: makeEyeTex(false, st), R: makeEyeTex(true, st) };
      }
      const initSet = this.eyeTexSets[styles[0]];
      this.eyeMats.L = new THREE.MeshBasicMaterial({ map: initSet.L, transparent: true, alphaTest: 0.08, polygonOffset: true, polygonOffsetFactor: -2 });
      this.eyeMats.R = new THREE.MeshBasicMaterial({ map: initSet.R, transparent: true, alphaTest: 0.08, polygonOffset: true, polygonOffsetFactor: -2 });
      part(H, new THREE.PlaneGeometry(0.072, 0.048), this.eyeMats.R, [0.136, 0.184, 0.064], [1, 1, 1], [0, Math.PI / 2 - 0.38, -0.05], 0);
      part(H, new THREE.PlaneGeometry(0.072, 0.048), this.eyeMats.L, [0.136, 0.184, -0.064], [1, 1, 1], [0, Math.PI / 2 + 0.38, 0.05], 0);
    }

    // Determined eyebrows + mouth
    for (const s of [1, -1]) {
      part(H, box(0.014, 0.015, 0.076), char === 'naruto' ? hair : dark, [0.142, 0.224, 0.065 * s], [1, 1, 1], [s * -0.28, s * 0.42, 0], 0);
    }
    part(H, box(0.008, 0.007, 0.044), dark, [0.145, 0.102, 0], [1, 1, 1], [0, 0, 0], 0);

    if (char === 'naruto') {
      // Iconic 3×2 cheek whisker marks
      for (const s of [1, -1]) for (let i = 0; i < 3; i++) {
        part(H, box(0.005, 0.006, 0.052), dark, [0.095, 0.12 + i * 0.02, 0.118 * s], [1, 1, 1], [0, -0.92 * s, 0], 0);
      }
      // Konoha headband + engraved brushed-steel plate + fluttering dual tails
      part(H, tor(0.148, 0.022), accent, [0, 0.238, 0], [1, 0.96, 1], [Math.PI / 2, 0, 0], ol);
      if (!ghost) {
        const plateMat = new THREE.MeshStandardMaterial({ map: makeKonohaPlateTex(), roughness: 0.25, metalness: 0.85 });
        part(H, box(0.014, 0.052, 0.096), plateMat, [0.148, 0.238, 0], [1, 1, 1], [0, 0, 0], 0);
      } else {
        part(H, box(0.014, 0.052, 0.096), metal, [0.148, 0.238, 0], [1, 1, 1], [0, 0, 0], 0);
      }
      const tails = new THREE.Group();
      tails.position.set(-0.148, 0.238, 0);
      part(tails, box(0.26, 0.034, 0.009), accent, [-0.13, -0.02, 0.022], [1, 1, 1], [0, 0.16, 0.32], 0);
      part(tails, box(0.21, 0.034, 0.009), accent, [-0.105, -0.05, -0.022], [1, 1, 1], [0, -0.22, 0.56], 0);
      H.add(tails);
      this.tails = tails;

      const set = new THREE.Group();
      H.add(set);
      part(set, new THREE.SphereGeometry(0.155, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), hair, [hc[0] - 0.03, hc[1] + 0.024, hc[2]], [1, 0.88, 1], [0, 0, 0], ghost ? 0 : 0.042);
      const dirs = [
        [0, 1, 0], [0.35, 0.95, 0], [-0.35, 0.95, 0], [0, 0.95, 0.4], [0, 0.95, -0.4],
        [-0.55, 0.8, 0.25], [-0.55, 0.8, -0.25], [-0.82, 0.55, 0], [-0.85, 0.25, 0.36],
        [-0.85, 0.25, -0.36], [-0.15, 0.75, 0.62], [-0.15, 0.75, -0.62], [0.36, 0.95, 0.32],
        [0.36, 0.95, -0.32], [-0.35, 0.55, 0.72], [-0.35, 0.55, -0.72],
      ];
      for (const d of dirs) spike(set, hair, d, d[0] > 0.2 ? 0.10 : 0.165 + (d[1] > 0.9 ? 0.045 : 0), 0.06, hc, ghost ? 0 : 0.045);
      this.hairSets = [[set]];
    } else {
      const base = new THREE.Group(), ssj = new THREE.Group(), ssb = new THREE.Group();
      H.add(base, ssj, ssb);
      part(base, new THREE.SphereGeometry(0.155, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), hair, [hc[0] - 0.03, hc[1] + 0.024, hc[2]], [1, 0.88, 1], [0, 0, 0], ghost ? 0 : 0.042);
      const bdirs = [
        [-0.2, 0.9, 0.78], [-0.2, 0.9, -0.78], [-0.6, 0.72, 0.52], [-0.6, 0.72, -0.52],
        [-0.96, 0.35, 0.3], [-0.96, 0.35, -0.3], [0.12, 0.95, 0.32], [0.12, 0.95, -0.32],
        [-0.35, 0.45, 0.88], [-0.35, 0.45, -0.88], [-1, 0.05, 0], [0.32, 0.95, 0], [0.22, 0.9, 0.5], [0.22, 0.9, -0.5],
      ];
      for (const d of bdirs) spike(base, hair, d, 0.22, 0.064, hc, ghost ? 0 : 0.045);

      const udirs = [
        [0, 1, 0], [0.32, 0.95, 0.14], [-0.32, 0.95, -0.14], [0, 0.9, 0.42], [0, 0.9, -0.42],
        [-0.46, 0.85, 0.24], [-0.46, 0.85, -0.24], [-0.72, 0.72, 0], [-0.64, 0.45, 0.55],
        [-0.64, 0.45, -0.55], [0.32, 0.92, -0.3], [0.46, 0.8, 0.3], [0.12, 0.78, 0.6], [0.12, 0.78, -0.6],
      ];
      const gold = ghost ? hair : makeCelMat(this.shared, '#fde047', { shadow: '#ca8a04', deep: '#854d0e', rim: '#fef9c3', sss: 0.72, sssCol: '#ffb703', emissive: 0.38, emissiveCol: '#f59e0b', specPow: 52, specStr: 0.7, doubleSide: true });
      const blue = ghost ? hair : makeCelMat(this.shared, '#38bdf8', { shadow: '#0284c7', deep: '#075985', rim: '#e0f2fe', sss: 0.76, sssCol: '#00f5ff', emissive: 0.48, emissiveCol: '#0ea5e9', specPow: 56, specStr: 0.75, doubleSide: true });
      part(ssj, new THREE.SphereGeometry(0.155, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), gold, [hc[0] - 0.03, hc[1] + 0.024, hc[2]], [1, 0.88, 1], [0, 0, 0], ghost ? 0 : 0.042);
      part(ssb, new THREE.SphereGeometry(0.155, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), blue, [hc[0] - 0.03, hc[1] + 0.024, hc[2]], [1, 0.88, 1], [0, 0, 0], ghost ? 0 : 0.042);
      for (const d of udirs) {
        const len = d[1] > 0.9 ? 0.32 : 0.25;
        spike(ssj, gold, d, len, 0.064, hc, ghost ? 0 : 0.045);
        spike(ssb, blue, d, len, 0.064, hc, ghost ? 0 : 0.045);
      }
      this.hairSets = [[base], [ssj], [ssb]];
    }

    // Arms
    for (const [arm, fore, hand] of [[4, 5, 6], [7, 8, 9]]) {
      const up = char === 'naruto' ? top : skin;
      part(J[arm], cap(char === 'naruto' ? 0.068 : 0.08, 0.17), up, [0, -0.14, 0], [1, 1, 1], [0, 0, 0], ol);
      part(J[fore], cap(char === 'naruto' ? 0.062 : 0.072, 0.15), char === 'naruto' ? top2 : skin, [0, -0.12, 0], [1, 1, 1], [0, 0, 0], ol);
      if (char === 'naruto') part(J[fore], cyl(0.065, 0.045), dark, [0, -0.225, 0], [1, 1, 1], [0, 0, 0], ol);
      else {
        part(J[fore], cyl(0.07, 0.068), accent, [0, -0.2, 0], [1, 1, 1], [0, 0, 0], ol);
        part(J[arm], cyl(0.083, 0.055), accent, [0, -0.035, 0], [1, 1, 1], [0, 0, 0], ol);
      }
      part(J[hand], sph(0.06), skin, [0, -0.045, 0], [1, 1.08, 1], [0, 0, 0], ol);
    }

    // Legs
    for (const [thigh, shin, foot, s] of [[10, 11, 12, -1], [13, 14, 15, 1]]) {
      part(J[thigh], cap(char === 'naruto' ? 0.09 : 0.102, 0.27), pants, [0, -0.22, 0], [1, 1, 1], [0, 0, 0], ol);
      if (char === 'naruto') {
        part(J[thigh], cyl(0.092, 0.045), white, [0, -0.31, 0], [1, 1, 1], [0, 0, 0], 0);
        if (s > 0) part(J[thigh], box(0.09, 0.12, 0.05), olive, [0, -0.2, 0.095], [1, 1, 1], [0, 0, 0], ol);
        part(J[shin], cap(0.074, 0.27), pants, [0, -0.2, 0], [1, 1, 1], [0, 0, 0], ol);
        part(J[shin], cyl(0.09, 0.07), pants, [0, -0.36, 0], [1, 1, 1], [0, 0, 0], ol);
        part(J[shin], cyl(0.052, 0.07), white, [0, -0.42, 0], [1, 1, 1], [0, 0, 0], 0);
        part(J[foot], box(0.24, 0.052, 0.098), boots, [0.06, 0, 0], [1, 1, 1], [0, 0, 0], ol);
        part(J[foot], box(0.05, 0.036, 0.092), skin, [0.185, -0.004, 0], [1, 1, 1], [0, 0, 0], 0);
      } else {
        part(J[shin], cap(0.104, 0.16), pants, [0, -0.14, 0], [1, 1, 1], [0, 0, 0], ol);
        part(J[shin], cyl(0.074, 0.24), boots, [0, -0.32, 0], [1, 1, 1], [0, 0, 0], ol);
        part(J[shin], cyl(0.078, 0.022), red, [0, -0.21, 0], [1, 1, 1], [0, 0, 0], 0);
        part(J[foot], box(0.255, 0.06, 0.102), boots, [0.06, 0, 0], [1, 1, 1], [0, 0, 0], ol);
        part(J[foot], box(0.05, 0.04, 0.096), red, [0.19, -0.004, 0], [1, 1, 1], [0, 0, 0], 0);
      }
    }

    // Optional wireframe SE(3) hurtbox cage
    const hbGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.64, 1.72, 0.64));
    const hbLine = new THREE.LineSegments(hbGeo, new THREE.LineBasicMaterial({ color: char === 'naruto' ? 0xfb923c : 0x38bdf8, transparent: true, opacity: 0.78 }));
    hbLine.position.y = 0.86;
    this.hitboxGroup.add(hbLine);

    if (ghost) this.root.traverse((o) => { o.castShadow = false; });
    this.setForm(0);
  }

  setSSS(on) {
    this.shared.uSssEnable.value = on ? 1.0 : 0.0;
  }

  setShowHitbox(on) {
    this.hitboxGroup.visible = Boolean(on);
  }

  setEnergyLight(pos, color, strength) {
    this.shared.uEnergyPos.value.copy(pos);
    this.shared.uEnergyCol.value.set(color);
    this.shared.uEnergyStr.value = strength;
  }

  setForm(form) {
    this.hairSets.forEach((sets, i) => sets.forEach((g) => (g.visible = this.char === 'naruto' ? i === 0 : i === form)));
    if (this.ghost) return;
    if (this.char === 'naruto') {
      const eyeSet = this.eyeTexSets[form > 0 ? 'naruto1' : 'naruto0'];
      if (this.eyeMats.L && eyeSet) { this.eyeMats.L.map = eyeSet.L; this.eyeMats.R.map = eyeSet.R; this.eyeMats.L.needsUpdate = this.eyeMats.R.needsUpdate = true; }
      const h = this.mats.hair;
      h.uniforms.uBaseColor.value.set(form > 0 ? '#ff8c1a' : '#facc15');
      h.uniforms.uEmissive.value = form > 0 ? 0.58 : 0.0;
      h.uniforms.uEmissiveColor.value.set('#ff4500');
      for (const m of this.bodyMats) {
        m.uniforms.uEmissive.value = form > 0 ? 0.34 : 0.0;
        m.uniforms.uEmissiveColor.value.set('#ff5500');
      }
    } else {
      const key = form === 1 ? 'goku1' : form === 2 ? 'goku2' : 'goku0';
      const eyeSet = this.eyeTexSets[key];
      if (this.eyeMats.L && eyeSet) { this.eyeMats.L.map = eyeSet.L; this.eyeMats.R.map = eyeSet.R; this.eyeMats.L.needsUpdate = this.eyeMats.R.needsUpdate = true; }
      for (const m of this.bodyMats) {
        m.uniforms.uEmissive.value = form === 2 ? 0.14 : form === 1 ? 0.08 : 0.0;
        m.uniforms.uEmissiveColor.value.set(form === 2 ? '#38bdf8' : '#fde047');
      }
    }
  }

  apply(world, x, y, facing, shake = 0) {
    this.root.position.set(x + shake, y, 0);
    this.root.scale.set(facing, 1, 1);
    for (let j = 0; j < NJ; j++) {
      const o = j * 7;
      const g = this.joints[j];
      g.position.set(world[o + 4], world[o + 5], world[o + 6]);
      g.quaternion.set(world[o + 1], world[o + 2], world[o + 3], world[o]);
    }
  }

  jointWorld(world, j, x, y, facing, out, lx = 0, ly = 0) {
    const o = j * 7;
    return out.set(x + facing * (world[o + 4] + lx), y + world[o + 5] + ly, world[o + 6]);
  }

  tick(time) {
    this.shared.uTime.value = time;
    if (this.tails) {
      this.tails.rotation.y = Math.sin(time * 7.2) * 0.28;
      this.tails.rotation.z = Math.sin(time * 5.4) * 0.14;
    }
  }

  dispose() {
    this.root.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
  }
}
