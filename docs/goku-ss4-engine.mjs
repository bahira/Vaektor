// Son Goku SSJ4 — Ultra-Optimized WebGL2 Engine, Crater Battlefield & ×10 Kamehameha VFX.
// Zero per-frame heap allocations in tick(). Drives the entire 31-bone hierarchical rig
// via a SINGLE batched FP64 WASM call (vaektor_se3_exp_batch) per frame + analytic 2-bone IK
// so hands ALWAYS lock precisely onto the Kamehameha sphere and boots stay planted on the floor.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createVaektor } from './vaektor-se3.js';
import { buildGokuSSJ4 } from './goku-ss4-mesh.mjs';
import { createGokuAudio } from './goku-ss4-audio.mjs';

// ---------------------------------------------------------------------------
// URL Params for deterministic QA / preview captures
// ---------------------------------------------------------------------------
const params = new URLSearchParams(window.location.search);
const qaTimeRaw = params.get('t');
const qaLockedTime = qaTimeRaw !== null && Number.isFinite(parseFloat(qaTimeRaw)) ? parseFloat(qaTimeRaw) : null;
const initialMode = params.get('mode') === 'blue' ? 'blue' : 'crimson';
const initialCam = ['auto', 'hero', 'close', 'front', 'side'].includes(params.get('cam')) ? params.get('cam') : 'auto';
const hideHud = params.get('hud') === '0' || params.get('preview') === '1';
if (hideHud) document.body.classList.add('hud-hidden');

// ---------------------------------------------------------------------------
// Palettes (×10 Crimson SSJ4 vs Classic Blue Kamehameha)
// ---------------------------------------------------------------------------
const PALETTES = {
  crimson: {
    label: '×10 CRIMSON',
    jp: '十倍かめはめ波 · ×10 KAMEHAMEHA',
    core: new THREE.Color(1.0, 0.92, 0.78),
    inner: new THREE.Color(1.0, 0.08, 0.16),
    mid: new THREE.Color(0.88, 0.02, 0.12),
    outer: new THREE.Color(1.0, 0.30, 0.02),
    aura: new THREE.Color(0.95, 0.08, 0.14),
    auraGold: new THREE.Color(1.0, 0.62, 0.08),
    bolt: new THREE.Color(1.0, 0.88, 0.42),
    skyGlow: new THREE.Color(0.82, 0.08, 0.16),
    accentHex: '#ff385c',
    lightHex: 0xff2842,
  },
  blue: {
    label: 'CLASSIC BLUE',
    jp: 'かめはめ波 · CLASSIC KAMEHAMEHA',
    core: new THREE.Color(0.88, 0.98, 1.0),
    inner: new THREE.Color(0.05, 0.72, 1.0),
    mid: new THREE.Color(0.02, 0.28, 1.0),
    outer: new THREE.Color(0.28, 0.08, 1.0),
    aura: new THREE.Color(0.95, 0.14, 0.20),
    auraGold: new THREE.Color(1.0, 0.68, 0.14),
    bolt: new THREE.Color(0.62, 0.94, 1.0),
    skyGlow: new THREE.Color(0.08, 0.56, 1.0),
    accentHex: '#28d7ff',
    lightHex: 0x24cbff,
  },
};

let activeMode = initialMode;
let activeCamPreset = initialCam;
let energy = 1.15;
let bloomStrength = 0.68;
let speed = 1.0;
let autoLoop = qaLockedTime === null;
let userOrbitOverride = false;
let userOverrideAt = -999;

// ---------------------------------------------------------------------------
// Renderer & Scene
// ---------------------------------------------------------------------------
const app = document.getElementById('app');
const width0 = window.innerWidth;
const height0 = window.innerHeight;
const dpr = Math.min(window.devicePixelRatio || 1, 1.75);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', alpha: false });
renderer.setPixelRatio(dpr);
renderer.setSize(width0, height0);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.94;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = false;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x0b050d, 0.020);

const camera = new THREE.PerspectiveCamera(40, width0 / height0, 0.1, 220);
camera.position.set(2.55, 1.55, 3.25);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0.05, 1.15, 0.35);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.minDistance = 1.1;
controls.maxDistance = 18;
controls.maxPolarAngle = Math.PI * 0.51;
controls.enablePan = true;
controls.addEventListener('start', () => {
  userOrbitOverride = true;
  userOverrideAt = performance.now();
  if (activeCamPreset === 'auto') {
    setCamPresetUI('free');
  }
});

// ---------------------------------------------------------------------------
// Audio Engine & WASM SE(3) Batch Setup
// ---------------------------------------------------------------------------
const audio = createGokuAudio();
const vk = await createVaektor('./vaektor.wasm');
const goku = buildGokuSSJ4();
scene.add(goku.root);

const N_BONES = goku.boneList.length;
const vkBatch = vk.createBatch(64);
const boneIdx = {};
for (let i = 0; i < N_BONES; i++) {
  const b = goku.boneList[i];
  const shortName = b.name.replace(/^bone_/, '');
  boneIdx[shortName] = i;
}

// Dynamic scene point lights (no shadow map cost!)
const orbLight = new THREE.PointLight(PALETTES[activeMode].lightHex, 1.2, 9, 1.8);
scene.add(orbLight);
const beamLight = new THREE.PointLight(PALETTES[activeMode].lightHex, 0, 18, 1.6);
scene.add(beamLight);
const ambientLight = new THREE.AmbientLight(0x3a283c, 0.55);
scene.add(ambientLight);
const keyDirLight = new THREE.DirectionalLight(0xffe2c4, 1.4);
keyDirLight.position.set(5, 9, 6);
scene.add(keyDirLight);
const rimDirLight = new THREE.DirectionalLight(0xff3852, 0.9);
rimDirLight.position.set(-6, 4, -7);
scene.add(rimDirLight);

// ---------------------------------------------------------------------------
// Apocalyptic Storm Sky Dome + Distant Mesa Silhouette
// ---------------------------------------------------------------------------
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  uniforms: {
    uTime: { value: 0 },
    uCharge: { value: 0 },
    uFire: { value: 0 },
    uGlowColor: { value: PALETTES[activeMode].skyGlow.clone() },
  },
  vertexShader: `
    varying vec3 vDir;
    void main() {
      vDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    varying vec3 vDir;
    uniform float uTime;
    uniform float uCharge;
    uniform float uFire;
    uniform vec3 uGlowColor;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                 mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    float fbm(vec2 p) {
      float v = 0.0, a = 0.5;
      for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.05; a *= 0.5; }
      return v;
    }

    void main() {
      vec3 d = normalize(vDir);
      float h = clamp(d.y, -0.2, 1.0);
      vec3 zenith = vec3(0.008, 0.006, 0.022);
      vec3 mid = vec3(0.036, 0.015, 0.048);
      vec3 hor = mix(vec3(0.14, 0.038, 0.062), uGlowColor * 0.24, 0.35 + 0.35 * uFire);

      vec3 col = mix(hor, mid, smoothstep(-0.02, 0.24, h));
      col = mix(col, zenith, smoothstep(0.24, 0.80, h));

      // Swirling dark apocalyptic tempest clouds with dramatic lit rims
      if (d.y > -0.04) {
        vec2 cuv = d.xz / (d.y + 0.22);
        float c1 = fbm(cuv * 1.3 + vec2(uTime * 0.03, -uTime * 0.02));
        float c2 = fbm(cuv * 2.9 - vec2(uTime * 0.05, uTime * 0.04));
        float clouds = smoothstep(0.42, 0.82, c1 * 0.65 + c2 * 0.35);
        vec3 cloudDark = vec3(0.025, 0.012, 0.032);
        vec3 cloudRim = uGlowColor * 0.30 * (0.4 + 0.6 * uFire);
        vec3 cloudLit = mix(cloudDark, cloudRim, smoothstep(0.55, 0.90, c2));
        col = mix(col, cloudLit, clouds * smoothstep(-0.04, 0.20, d.y) * 0.72);
      }

      // Dramatic directional Kamehameha sky glow downrange (+Z)
      float flashAngle = max(dot(d, normalize(vec3(0.0, 0.08, 1.0))), 0.0);
      float burst = pow(flashAngle, 5.0) * (0.06 + uFire * 0.42);
      col += uGlowColor * burst;

      // Subtle horizon silhouette rim behind Goku
      float sunH = exp(-pow((d.y - 0.06) * 8.0, 2.0));
      col += uGlowColor * sunH * (0.07 + uCharge * 0.12 + uFire * 0.18);

      // Crisp Dragon Ball jagged mountain mesa silhouettes around the horizon
      float ang = atan(d.x, d.z);
      float ridge = 0.026 + 0.048 * fbm(vec2(ang * 5.5, 1.7)) + 0.026 * abs(sin(ang * 9.0 + 0.4));
      if (d.y < ridge) {
        float edgeGlow = smoothstep(ridge - 0.008, ridge, d.y);
        vec3 rock = vec3(0.014, 0.008, 0.016) + uGlowColor * edgeGlow * (0.08 + uFire * 0.22);
        col = mix(col, rock, smoothstep(ridge, ridge - 0.004, d.y));
      }

      gl_FragColor = vec4(col, 1.0);
    }
  `,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(130, 48, 28), skyMat);
scene.add(sky);

// ---------------------------------------------------------------------------
// Volcanic Shattered Crater Arena (NO cheap sci-fi grid!)
// ---------------------------------------------------------------------------
function craterHeight(x, z) {
  const r = Math.hypot(x, z);
  const flatCenter = THREE.MathUtils.smoothstep(r, 1.8, 7.5);
  const bowl = Math.pow(Math.max(0, r - 1.5) * 0.095, 1.75) * 0.36;
  const ridge = Math.sin(x * 0.28 + z * 0.19) * Math.cos(z * 0.24 - x * 0.15) * 0.48;
  const jagged = Math.abs(Math.sin(Math.atan2(z, x) * 7.0 + r * 0.22)) * 0.42 * THREE.MathUtils.smoothstep(r, 6.0, 20.0);
  // Keep blast trench slightly recessed forward along +Z
  const trench = Math.exp(-x * x * 0.28) * THREE.MathUtils.smoothstep(z, 0.8, 3.0) * 0.18;
  return (bowl + (ridge + jagged) * flatCenter) - trench * (1 - 0.4 * Math.exp(-z * 0.05));
}

const groundGeo = new THREE.PlaneGeometry(76, 76, 96, 96);
groundGeo.rotateX(-Math.PI / 2);
const gPos = groundGeo.attributes.position;
for (let i = 0; i < gPos.count; i++) {
  const x = gPos.getX(i);
  const z = gPos.getZ(i);
  gPos.setY(i, craterHeight(x, z));
}
groundGeo.computeVertexNormals();

const groundMat = new THREE.ShaderMaterial({
  uniforms: {
    uTime: { value: 0 },
    uCharge: { value: 0 },
    uFire: { value: 0 },
    uGlowColor: { value: PALETTES[activeMode].inner.clone() },
    uAuraColor: { value: PALETTES[activeMode].aura.clone() },
  },
  vertexShader: `
    varying vec3 vPosW;
    varying vec3 vNormalW;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vPosW = wp.xyz;
      vNormalW = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: `
    varying vec3 vPosW;
    varying vec3 vNormalW;
    uniform float uTime;
    uniform float uCharge;
    uniform float uFire;
    uniform vec3 uGlowColor;
    uniform vec3 uAuraColor;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5453); }
    vec2 hash2(vec2 p) {
      return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453);
    }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                 mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    float voronoiEdge(vec2 x) {
      vec2 n = floor(x);
      vec2 f = fract(x);
      float md1 = 8.0, md2 = 8.0;
      for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
          vec2 g = vec2(float(i), float(j));
          vec2 o = hash2(n + g);
          vec2 r = g + o - f;
          float d = dot(r, r);
          if (d < md1) { md2 = md1; md1 = d; }
          else if (d < md2) { md2 = d; }
        }
      }
      return sqrt(md2) - sqrt(md1);
    }

    void main() {
      vec2 p = vPosW.xz;
      float r = length(p);

      // Rich dark volcanic basalt rock
      float n1 = noise(p * 0.55);
      float n2 = noise(p * 2.1);
      float n3 = noise(p * 6.4);
      vec3 rockDark = vec3(0.022, 0.015, 0.022);
      vec3 rockMid = vec3(0.072, 0.044, 0.050);
      vec3 rockLit = vec3(0.145, 0.088, 0.082);
      vec3 rock = mix(rockDark, rockMid, n1 * 0.7 + n2 * 0.3);
      rock = mix(rock, rockLit, smoothstep(0.58, 0.92, n2 * 0.55 + n3 * 0.45));

      vec3 N = normalize(vNormalW);
      float ndl = clamp(dot(N, normalize(vec3(0.45, 0.78, 0.42))), 0.0, 1.0);
      vec3 col = rock * (0.45 + 0.85 * ndl);

      // Baked contact shadow grounding Goku's boots solidly
      float shadow = exp(-dot(p, p) * 1.45);
      col *= (1.0 - shadow * 0.68);

      // Authentic irregular Voronoi shattered-stone fissures concentrated around Goku!
      float edge1 = voronoiEdge(p * 0.85 + vec2(n1 * 0.45, n2 * 0.35));
      float edge2 = voronoiEdge(p * 2.15 + vec2(n2 * 0.25));
      float patchMask = smoothstep(0.40, 0.72, n1 * 0.7 + n2 * 0.3);
      float fissure = (smoothstep(0.065, 0.008, edge1) + smoothstep(0.045, 0.006, edge2) * 0.45)
        * smoothstep(7.2, 0.9, r) * (0.28 + 0.72 * patchMask);
      float kiHeat = 0.16 + uCharge * 0.65 + uFire * 0.88;
      col = mix(col, col * 0.22, smoothstep(0.10, 0.012, edge1) * smoothstep(10.0, 1.5, r) * 0.55);
      col += mix(uAuraColor, uGlowColor, uFire * 0.7) * fissure * kiHeat * 0.55;

      // Subtle dark Ki bounce glow under Goku
      col += uAuraColor * exp(-r * r * 0.28) * (0.03 + uCharge * 0.10 + uFire * 0.12);

      // Blazing scorched molten trench directly underneath the Kamehameha beam (+Z, smooth onset!)
      float zFade = smoothstep(-0.1, 2.2, vPosW.z) * smoothstep(30.0, 0.8, vPosW.z);
      float beamDistX = abs(vPosW.x);
      float trenchGlow = exp(-beamDistX * beamDistX * 0.95) * zFade;
      col += uGlowColor * trenchGlow * uFire * 0.45;
      col += vec3(1.0, 0.88, 0.70) * exp(-beamDistX * beamDistX * 4.2) * zFade * uFire * 0.26;

      // Atmospheric horizon fog blend
      float fogF = smoothstep(14.0, 38.0, r);
      col = mix(col, vec3(0.040, 0.016, 0.036), fogF);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
});
const ground = new THREE.Mesh(groundGeo, groundMat);
scene.add(ground);

// ---------------------------------------------------------------------------
// Instanced Levitating Crater Boulders (96 faceted rocks, 1 draw call!)
// ---------------------------------------------------------------------------
const ROCK_COUNT = 96;
const rockGeo = new THREE.DodecahedronGeometry(1, 0);
const rPosAttr = rockGeo.attributes.position;
for (let i = 0; i < rPosAttr.count; i++) {
  const vx = rPosAttr.getX(i), vy = rPosAttr.getY(i), vz = rPosAttr.getZ(i);
  const bump = 0.78 + 0.42 * Math.sin(vx * 3.1 + vy * 2.3) * Math.cos(vz * 2.7);
  rPosAttr.setXYZ(i, vx * bump, vy * bump * 0.78, vz * bump);
}
rockGeo.computeVertexNormals();
const rockMat = new THREE.MeshStandardMaterial({
  color: 0x2a1b1f, roughness: 0.92, metalness: 0.08, flatShading: true,
});
const rocks = new THREE.InstancedMesh(rockGeo, rockMat, ROCK_COUNT);
const rockMeta = [];
const dummyObj = new THREE.Object3D();
for (let i = 0; i < ROCK_COUNT; i++) {
  const isDebris = i < 42;
  const ang = (i * 2.399963) + (isDebris ? 0.4 : 1.2);
  let dist = isDebris ? 2.15 + (i % 11) * 0.45 : 6.8 + (i % 14) * 1.5;
  let x = Math.cos(ang) * dist;
  let z = Math.sin(ang) * dist;
  // Keep hero camera lane (+X/+Z close) and central beam corridor clear!
  if (Math.abs(x) < 1.55 && z > 0.2 && z < 16.0) x += (x >= 0 ? 1.85 : -1.85);
  if (x > 0.5 && x < 3.6 && z > 1.2 && z < 5.2) x = -x - 0.8;
  const baseY = craterHeight(x, z);
  const sc = isDebris ? 0.07 + ((i * 7) % 10) * 0.015 : 0.28 + ((i * 13) % 10) * 0.11;
  rockMeta.push({ x, z, baseY, sc, phase: i * 1.37, isDebris, rotS: 0.45 + (i % 7) * 0.22 });
  dummyObj.position.set(x, baseY + (isDebris ? 0.04 : sc * 0.35), z);
  dummyObj.rotation.set(i * 0.7, i * 1.3, i * 0.5);
  dummyObj.scale.setScalar(sc);
  dummyObj.updateMatrix();
  rocks.setMatrixAt(i, dummyObj.matrix);
}
rocks.instanceMatrix.needsUpdate = true;
scene.add(rocks);

// ---------------------------------------------------------------------------
// 3-Layer Rising SSJ4 Crimson-Gold Flame Aura Shell
// ---------------------------------------------------------------------------
const auraVert = `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vViewPos;
  uniform float uTime;
  uniform float uPower;
  void main() {
    vUv = uv;
    vec3 p = position;
    float sway = sin(p.y * 4.5 - uTime * 11.0 + p.x * 5.0) * 0.045 * uPower;
    p.x += sway * (0.2 + vUv.y);
    p.z += cos(p.y * 3.8 - uTime * 9.5 + p.z * 4.5) * 0.04 * uPower;
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 mv = viewMatrix * wp;
    vViewPos = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;
const auraFrag = `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vViewPos;
  uniform float uTime;
  uniform float uPower;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uLayerScale;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.07; a *= 0.5; }
    return v;
  }

  void main() {
    float y = vUv.y;
    float around = vUv.x * 6.2831853;
    float n1 = fbm(vec2(around * 2.2, y * 4.0 - uTime * (4.2 + uLayerScale * 1.8)));
    float n2 = fbm(vec2(around * 4.6 + 2.3, y * 7.8 - uTime * (7.5 + uLayerScale * 2.4)));
    float tongues = n1 * 0.6 + n2 * 0.4;

    float vMask = smoothstep(0.0, 0.16, y) * smoothstep(1.0, 0.28 + tongues * 0.35, y);
    float ndv = abs(dot(normalize(vNormalW), normalize(vViewPos)));
    // Strictly Fresnel silhouette edge flames so Goku's face, hair & fur stay 100% crisp!
    float rim = pow(clamp(1.0 - ndv, 0.0, 1.0), 2.8);
    float flame = smoothstep(0.36, 0.78, tongues) * vMask * rim * uPower;
    vec3 col = mix(uColorA, uColorB, smoothstep(0.45, 0.85, tongues * (1.1 - y * 0.45)));
    gl_FragColor = vec4(col * flame * 1.15, clamp(flame * 0.82, 0.0, 0.75));
  }
`;

const auraGroup = new THREE.Group();
scene.add(auraGroup);
const auraLayers = [];
[
  { rBot: 0.72, rTop: 0.34, h: 2.35, y: 1.15, scale: 1.0 },
  { rBot: 0.96, rTop: 0.52, h: 2.75, y: 1.32, scale: 1.4 },
].forEach((cfg) => {
  const geo = new THREE.CylinderGeometry(cfg.rTop, cfg.rBot, cfg.h, 32, 16, true);
  const mat = new THREE.ShaderMaterial({
    vertexShader: auraVert,
    fragmentShader: auraFrag,
    uniforms: {
      uTime: { value: 0 },
      uPower: { value: 0.35 },
      uColorA: { value: PALETTES[activeMode].aura.clone() },
      uColorB: { value: PALETTES[activeMode].auraGold.clone() },
      uLayerScale: { value: cfg.scale },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.y = cfg.y;
  m.renderOrder = -1;
  auraGroup.add(m);
  auraLayers.push(mat);
});

// ---------------------------------------------------------------------------
// Palm-Locked Kamehameha Energy Orb + Corona
// ---------------------------------------------------------------------------
const glowTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grd.addColorStop(0.18, 'rgba(255,245,235,0.82)');
  grd.addColorStop(0.42, 'rgba(255,110,130,0.34)');
  grd.addColorStop(0.75, 'rgba(180,30,60,0.08)');
  grd.addColorStop(1.0, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();

const orbGroup = new THREE.Group();
scene.add(orbGroup);

const orbCore = new THREE.Mesh(
  new THREE.SphereGeometry(0.11, 24, 20),
  new THREE.MeshBasicMaterial({ color: 0xfff8f2 })
);
orbGroup.add(orbCore);

const orbShellMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  uniforms: {
    uTime: { value: 0 },
    uColorIn: { value: PALETTES[activeMode].inner.clone() },
    uColorOut: { value: PALETTES[activeMode].outer.clone() },
  },
  vertexShader: `
    varying vec3 vNormalW;
    varying vec3 vViewPos;
    varying vec3 vPos;
    uniform float uTime;
    void main() {
      vPos = position;
      float w = 1.0 + 0.08 * sin(position.x * 28.0 + uTime * 22.0) * cos(position.y * 28.0 - uTime * 19.0);
      vec4 wp = modelMatrix * vec4(position * w, 1.0);
      vNormalW = normalize(mat3(modelMatrix) * normal);
      vec4 mv = viewMatrix * wp;
      vViewPos = -mv.xyz;
      gl_Position = projectionMatrix * mv;
    }
  `,
  fragmentShader: `
    varying vec3 vNormalW;
    varying vec3 vViewPos;
    varying vec3 vPos;
    uniform float uTime;
    uniform vec3 uColorIn;
    uniform vec3 uColorOut;
    void main() {
      float ndv = abs(dot(normalize(vNormalW), normalize(vViewPos)));
      float fres = pow(1.0 - ndv, 2.0);
      float boil = sin(vPos.x * 22.0 + uTime * 18.0) * sin(vPos.y * 24.0 - uTime * 14.0) * 0.5 + 0.5;
      vec3 col = mix(uColorIn, uColorOut, fres * 0.8 + boil * 0.25);
      gl_FragColor = vec4(col * 0.95, clamp(0.28 + fres * 0.58, 0.0, 0.82));
    }
  `,
});
const orbShell = new THREE.Mesh(new THREE.SphereGeometry(0.16, 28, 22), orbShellMat);
orbGroup.add(orbShell);

const orbSpriteMat = new THREE.SpriteMaterial({
  map: glowTex,
  color: PALETTES[activeMode].inner.clone(),
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  transparent: true,
  opacity: 0.48,
});
const orbSprite = new THREE.Sprite(orbSpriteMat);
orbSprite.scale.set(0.9, 0.9, 1);
orbGroup.add(orbSprite);

// ---------------------------------------------------------------------------
// Colossal Multi-Layer Kamehameha Beam + Helical Ribbons + Mach Rings
// (beamGroup stays at scale 1,1,1 so head/rings/flare are never distorted!)
// ---------------------------------------------------------------------------
const beamGroup = new THREE.Group();
scene.add(beamGroup);

const BEAM_LEN = 26.0;

const beamVert = `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vViewPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 mv = viewMatrix * wp;
    vViewPos = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;
const beamFrag = `
  uniform float uTime;
  uniform float uIntensity;
  uniform vec3 uColor;
  uniform vec3 uCoreColor;
  uniform float uSpeed;
  uniform float uCoreMix;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vViewPos;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.04; a *= 0.5; }
    return v;
  }

  void main() {
    float along = vUv.y;
    float around = vUv.x * 6.2831853;
    float flow1 = fbm(vec2(around * 1.6, along * 11.0 - uTime * uSpeed));
    float flow2 = fbm(vec2(around * 3.4 + 2.1, along * 20.0 - uTime * uSpeed * 1.65));
    float ndv = abs(dot(normalize(vNormalW), normalize(vViewPos)));
    float body = mix(pow(ndv, 1.05), pow(1.0 - ndv, 1.35), uCoreMix);
    float endFade = smoothstep(0.0, 0.02, along) * smoothstep(1.0, 0.84, along);
    float alpha = (0.38 + 0.62 * flow1) * (0.45 + 0.55 * flow2) * body * endFade * min(uIntensity, 0.95);
    vec3 col = mix(uColor, uCoreColor, pow(flow2, 3.4) * 0.30 + (1.0 - step(0.1, uCoreMix)) * 0.55);
    gl_FragColor = vec4(col * (0.48 + 0.65 * flow1) * uIntensity, clamp(alpha, 0.0, 0.85));
  }
`;

const beamLayers = [
  { r0: 0.16, r1: 0.28, speed: 18, coreMix: 0.0, mul: 1.08, key: 'core' },
  { r0: 0.32, r1: 0.56, speed: 14, coreMix: 0.28, mul: 0.86, key: 'inner' },
  { r0: 0.52, r1: 0.88, speed: 11, coreMix: 0.56, mul: 0.62, key: 'mid' },
  { r0: 0.76, r1: 1.28, speed: 8.5, coreMix: 0.80, mul: 0.38, key: 'outer' },
].map((cfg) => {
  const geo = new THREE.CylinderGeometry(cfg.r1, cfg.r0, 1, 36, 1, true);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0, 0.5);
  const mat = new THREE.ShaderMaterial({
    vertexShader: beamVert,
    fragmentShader: beamFrag,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uColor: { value: PALETTES[activeMode][cfg.key].clone() },
      uCoreColor: { value: PALETTES[activeMode].core.clone() },
      uSpeed: { value: cfg.speed },
      uCoreMix: { value: cfg.coreMix },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  beamGroup.add(mesh);
  return { mesh, mat, mul: cfg.mul, key: cfg.key };
});

// Compact blazing Kamehameha cannon head at Goku's palms (UNSCALED!)
const beamHead = new THREE.Mesh(
  new THREE.SphereGeometry(0.28, 24, 20),
  new THREE.MeshBasicMaterial({ color: 0xfff8f0, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false })
);
beamHead.position.z = 0.14;
beamGroup.add(beamHead);

// 2 Counter-Rotating 3D Helical Plasma Ribbons erupting smoothly out of orb core (ZERO blunt stub!)
function createHelixMesh(turns = 5.5, radius = 0.44, tubeR = 0.036, phase = 0) {
  const pts = [];
  const segs = 128;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const ramp = Math.min(1, t / 0.10);
    const s = ramp * ramp * (3 - 2 * ramp);
    const a = t * Math.PI * 2 * turns + phase;
    const r = 0.03 + radius * s * (0.48 + t * 0.95);
    pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, t * 20.0));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 128, tubeR, 6, false);
}
const helixMat1 = new THREE.MeshBasicMaterial({ color: PALETTES[activeMode].inner.clone(), transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false });
const helixMat2 = new THREE.MeshBasicMaterial({ color: PALETTES[activeMode].outer.clone(), transparent: true, opacity: 0.66, blending: THREE.AdditiveBlending, depthWrite: false });
const helix1 = new THREE.Mesh(createHelixMesh(5.5, 0.52, 0.036, 0), helixMat1);
const helix2 = new THREE.Mesh(createHelixMesh(4.8, 0.66, 0.030, Math.PI), helixMat2);
beamGroup.add(helix1, helix2);

// 10 Swept Tapered Anime Mach Shockwave Cones blasting forward down the beam barrel!
const RING_COUNT = 10;
const machGeo = new THREE.CylinderGeometry(0.42, 0.94, 0.62, 40, 1, true);
machGeo.rotateX(Math.PI / 2); // narrow blazing nose -> +Z, flared wake -> -Z
const machMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.AdditiveBlending,
  uniforms: {
    uColor: { value: PALETTES[activeMode].inner.clone() },
    uCore: { value: PALETTES[activeMode].core.clone() },
    uOpacity: { value: 0.46 },
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    varying vec2 vUv;
    uniform vec3 uColor;
    uniform vec3 uCore;
    uniform float uOpacity;
    void main() {
      // vUv.y = 1.0 is narrow leading edge (+Z), 0.0 is wide trailing wake (-Z)
      float lead = smoothstep(0.68, 0.92, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
      float wake = pow(vUv.y, 1.8) * 0.55;
      float alpha = (lead * 0.95 + wake) * smoothstep(1.0, 0.94, vUv.y) * uOpacity;
      vec3 col = mix(uColor, uCore, lead * 0.85);
      gl_FragColor = vec4(col * 1.15, clamp(alpha, 0.0, 0.88));
    }
  `,
});
const machRings = new THREE.InstancedMesh(machGeo, machMat, RING_COUNT);
beamGroup.add(machRings);

// Soft feathered radial-gradient muzzle shockwave disc (NO hard donut edge!)
const flareGeo = new THREE.PlaneGeometry(1.9, 1.9);
const flareMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.AdditiveBlending,
  uniforms: {
    uColor: { value: PALETTES[activeMode].inner.clone() },
    uOpacity: { value: 0.0 },
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    varying vec2 vUv;
    uniform vec3 uColor;
    uniform float uOpacity;
    void main() {
      float d = length(vUv - 0.5) * 2.0;
      float ring = exp(-pow((d - 0.46) * 5.2, 2.0));
      float center = exp(-d * d * 8.0) * 0.45;
      float mask = (ring + center) * smoothstep(1.0, 0.72, d);
      vec3 col = mix(uColor, vec3(1.0, 0.96, 0.92), center * 0.8);
      gl_FragColor = vec4(col * 1.1, mask * uOpacity);
    }
  `,
});
const muzzleFlare = new THREE.Mesh(flareGeo, flareMat);
muzzleFlare.position.z = 0.22;
beamGroup.add(muzzleFlare);

// ---------------------------------------------------------------------------
// Dynamic 3D Jagged SSJ4 Lightning Bolts (1 pre-allocated BufferGeometry!)
// ---------------------------------------------------------------------------
const BOLT_COUNT = 12;
const BOLT_SEGS = 9;
const boltVerts = new Float32Array(BOLT_COUNT * BOLT_SEGS * 2 * 3);
const boltGeo = new THREE.BufferGeometry();
boltGeo.setAttribute('position', new THREE.BufferAttribute(boltVerts, 3));
const boltMat = new THREE.LineBasicMaterial({
  color: PALETTES[activeMode].bolt.clone(),
  transparent: true,
  opacity: 0.92,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const bolts = new THREE.LineSegments(boltGeo, boltMat);
bolts.frustumCulled = false;
scene.add(bolts);

let boltSeed = 1337;
function randB() {
  boltSeed = (boltSeed * 1664525 + 1013904223) >>> 0;
  return boltSeed / 4294967296;
}

let lastBoltStep = -1;
function updateBolts(t, charge, fire, orbPos) {
  const active = charge > 0.08 || fire > 0.05;
  bolts.visible = active;
  if (!active) return;

  const step = Math.floor(t * 22);
  if (step === lastBoltStep) return;
  lastBoltStep = step;
  boltSeed = (step * 9973 + 42) >>> 0;

  let ptr = 0;
  for (let b = 0; b < BOLT_COUNT; b++) {
    const modeBeam = fire > 0.25 && b >= 6;
    const modeOrb = b >= 4 && b < 6;
    let sx, sy, sz, ex, ey, ez;

    if (modeBeam) {
      const zStart = 0.4 + randB() * 14.0;
      const a0 = randB() * Math.PI * 2;
      const r0 = 0.45 + randB() * 0.72;
      sx = orbPos.x + Math.cos(a0) * r0;
      sy = orbPos.y + Math.sin(a0) * r0;
      sz = orbPos.z + zStart;
      const a1 = a0 + (randB() - 0.5) * 1.4;
      const r1 = 0.65 + randB() * 1.05;
      ex = orbPos.x + Math.cos(a1) * r1;
      ey = orbPos.y + Math.sin(a1) * r1;
      ez = sz + 1.8 + randB() * 2.4;
    } else if (modeOrb) {
      const a0 = randB() * Math.PI * 2;
      const r = 0.16 + charge * 0.34;
      sx = orbPos.x + Math.cos(a0) * r;
      sy = orbPos.y + Math.sin(a0) * r;
      sz = orbPos.z + (randB() - 0.5) * 0.3;
      ex = orbPos.x - Math.cos(a0) * r * 1.1;
      ey = orbPos.y - Math.sin(a0) * r * 0.9;
      ez = orbPos.z + (randB() - 0.5) * 0.35;
    } else {
      const a0 = randB() * Math.PI * 2;
      const r0 = 0.38 + randB() * 0.52;
      sx = Math.cos(a0) * r0;
      sy = 0.15 + randB() * 0.95;
      sz = Math.sin(a0) * r0;
      const a1 = a0 + (randB() - 0.5) * 1.2;
      const r1 = 0.35 + randB() * 0.68;
      ex = Math.cos(a1) * r1;
      ey = sy + 0.55 + randB() * 0.85;
      sz = Math.sin(a0) * r0;
      ez = Math.sin(a1) * r1;
    }

    let px = sx, py = sy, pz = sz;
    const jitter = modeBeam ? 0.28 : 0.14;
    for (let s = 1; s <= BOLT_SEGS; s++) {
      const f = s / BOLT_SEGS;
      let nx = sx + (ex - sx) * f;
      let ny = sy + (ey - sy) * f;
      let nz = sz + (ez - sz) * f;
      if (s < BOLT_SEGS) {
        nx += (randB() - 0.5) * jitter;
        ny += (randB() - 0.5) * jitter;
        nz += (randB() - 0.5) * jitter;
      }
      boltVerts[ptr++] = px; boltVerts[ptr++] = py; boltVerts[ptr++] = pz;
      boltVerts[ptr++] = nx; boltVerts[ptr++] = ny; boltVerts[ptr++] = nz;
      px = nx; py = ny; pz = nz;
    }
  }
  boltGeo.attributes.position.needsUpdate = true;
  boltMat.opacity = Math.min(1.0, 0.38 + charge * 0.5 + fire * 0.6);

  // Trigger audio electric crackle on fierce flashes
  if (qaLockedTime === null && (charge > 0.35 || fire > 0.25) && randB() > 0.72) {
    audio.triggerLightningSnap(0.45 + charge * 0.4 + fire * 0.3);
  }
}

// ---------------------------------------------------------------------------
// GPU Particle System (3,200 inflow Ki sparks + roaring beam embers!)
// ---------------------------------------------------------------------------
const PCOUNT = 3200;
const pGeo = new THREE.BufferGeometry();
const pPos = new Float32Array(PCOUNT * 3);
const pSeed = new Float32Array(PCOUNT);
const pAux = new Float32Array(PCOUNT * 2);
for (let i = 0; i < PCOUNT; i++) {
  pSeed[i] = Math.random();
  pAux[i * 2] = Math.random() * Math.PI * 2;
  pAux[i * 2 + 1] = Math.random();
}
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
pGeo.setAttribute('aSeed', new THREE.BufferAttribute(pSeed, 1));
pGeo.setAttribute('aAux', new THREE.BufferAttribute(pAux, 2));

const pMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  uniforms: {
    uTime: { value: 0 },
    uCharge: { value: 0 },
    uFire: { value: 0 },
    uOrigin: { value: new THREE.Vector3(0, 1.1, 0.5) },
    uPixelRatio: { value: dpr },
    uColorA: { value: PALETTES[activeMode].inner.clone() },
    uColorB: { value: PALETTES[activeMode].auraGold.clone() },
  },
  vertexShader: `
    attribute float aSeed;
    attribute vec2 aAux;
    uniform float uTime;
    uniform float uCharge;
    uniform float uFire;
    uniform vec3 uOrigin;
    uniform float uPixelRatio;
    varying float vAlpha;
    varying float vMix;
    void main() {
      // Split: 35% rising SSJ4 aura embers around Goku, 65% Kamehameha inflow -> beam blast
      vec3 pos;
      float alpha;
      if (aAux.y < 0.36) {
        float life = fract(aSeed + uTime * (0.45 + aAux.y * 1.4));
        float ang = aAux.x + life * 3.8 + uTime * 1.2;
        float rad = (0.42 + 0.95 * aSeed) * (1.0 + uFire * 0.65);
        pos = vec3(cos(ang) * rad, life * 3.2, sin(ang) * rad);
        alpha = (1.0 - life) * (0.28 + uCharge * 0.55 + uFire * 0.55);
      } else {
        float inflow = fract(aSeed * 2.3 + uTime * (1.1 + aSeed * 1.4));
        float rIn = (1.0 - inflow) * 2.4 + 0.08;
        vec3 chargePos = uOrigin + vec3(
          cos(aAux.x + uTime * 3.0) * rIn,
          sin(aAux.x * 1.7 + uTime * 2.1) * rIn * 0.72,
          sin(aAux.x * 0.9 + aSeed * 6.0) * rIn * 0.8
        );
        float fly = fract(aSeed * 4.1 + uTime * (2.6 + aSeed * 2.8));
        float spread = 0.25 + fly * 1.95;
        vec3 firePos = uOrigin + vec3(
          cos(aAux.x + fly * 14.0) * spread,
          sin(aAux.x * 1.3 + fly * 11.0) * spread * 0.78,
          fly * 28.0
        );
        pos = mix(chargePos, firePos, uFire);
        alpha = mix(smoothstep(0.0, 0.2, inflow) * (1.0 - inflow * 0.6), 1.0 - fly, uFire)
          * (0.22 + uCharge * 0.62 + uFire * 0.78);
      }
      vec4 mv = modelViewMatrix * vec4(pos, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = (2.0 + 4.4 * aSeed) * uPixelRatio * (4.0 / max(1.0, -mv.z));
      vAlpha = alpha;
      vMix = aSeed;
    }
  `,
  fragmentShader: `
    varying float vAlpha;
    varying float vMix;
    uniform vec3 uColorA;
    uniform vec3 uColorB;
    void main() {
      vec2 c = gl_PointCoord - 0.5;
      float d = length(c);
      if (d > 0.5) discard;
      float glow = pow(1.0 - d * 2.0, 2.2);
      vec3 col = mix(uColorA, uColorB, vMix * 0.65);
      col = mix(col, vec3(1.0), pow(1.0 - d * 2.0, 4.0) * 0.5);
      gl_FragColor = vec4(col * 1.35, glow * vAlpha);
    }
  `,
});
const particles = new THREE.Points(pGeo, pMat);
particles.frustumCulled = false;
scene.add(particles);

// ---------------------------------------------------------------------------
// Post-Processing: Half-Res UnrealBloom + Anime Speedlines / Impact Grade
// ---------------------------------------------------------------------------
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(Math.max(1, Math.floor(width0 / 2)), Math.max(1, Math.floor(height0 / 2))),
  0.28,
  0.36,
  0.94
);
composer.addPass(bloomPass);

const gradePass = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uFire: { value: 0 },
    uImpact: { value: 0 },
    uGlowColor: { value: PALETTES[activeMode].inner.clone() },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uFire;
    uniform float uImpact;
    uniform vec3 uGlowColor;
    varying vec2 vUv;

    float hash(float n) { return fract(sin(n) * 43758.5453); }

    void main() {
      vec2 dir = vUv - 0.5;
      float r = length(dir);
      float ca = 0.0008 + uImpact * 0.0042 + uFire * 0.0016;
      vec3 col = vec3(
        texture2D(tDiffuse, vUv + dir * ca).r,
        texture2D(tDiffuse, vUv).g,
        texture2D(tDiffuse, vUv - dir * ca).b
      );

      // Subtle Dragon Ball anime radial speedlines around outer border during peak Fire!
      if (uFire > 0.08) {
        float ang = atan(dir.y, dir.x);
        float rays = floor((ang + 3.14159) * 32.0);
        float speedLine = smoothstep(0.90, 0.99, hash(rays + floor(uTime * 18.0) * 1.37));
        float edgeMask = smoothstep(0.32, 0.68, r);
        col += mix(vec3(1.0), uGlowColor, 0.45) * speedLine * edgeMask * uFire * 0.24;
      }

      // Cinematic vignette framing Goku & Kamehameha
      float vig = smoothstep(0.92, 0.26, r);
      col *= (0.80 + 0.24 * vig);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
});
composer.addPass(gradePass);
composer.addPass(new OutputPass());

// ---------------------------------------------------------------------------
// Pre-allocated Scratch Math (ZERO per-frame heap allocations!)
// ---------------------------------------------------------------------------
const DOWN_VEC = new THREE.Vector3(0, -1, 0);
const Z_VEC = new THREE.Vector3(0, 0, 1);
const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _v5 = new THREE.Vector3();
const _pL = new THREE.Vector3();
const _pR = new THREE.Vector3();
const _orbPos = new THREE.Vector3();
const _beamDir = new THREE.Vector3(0, 0.02, 1).normalize();
const _footTargetL = new THREE.Vector3(0.36, 0.08, 0.24);
const _footTargetR = new THREE.Vector3(-0.36, 0.08, -0.28);
const _armTargetL = new THREE.Vector3();
const _armTargetR = new THREE.Vector3();
const _armChargeL = new THREE.Vector3(-0.22, 1.02, -0.04);
const _armChargeR = new THREE.Vector3(-0.34, 0.90, -0.10);
const _armFireL = new THREE.Vector3(0.085, 1.15, 0.64);
const _armFireR = new THREE.Vector3(-0.085, 1.15, 0.64);
const _armIdleL = new THREE.Vector3(0.36, 0.90, 0.14);
const _armIdleR = new THREE.Vector3(-0.36, 0.90, 0.08);
const _poleArmL = new THREE.Vector3(0.65, -0.35, -0.35);
const _poleArmR = new THREE.Vector3(-0.65, -0.35, -0.45);
const _poleArmChargeL = new THREE.Vector3(0.55, -0.2, 0.65);
const _poleArmChargeR = new THREE.Vector3(-0.75, 0.1, -0.65);
const _poleLegL = new THREE.Vector3(0.28, 0.0, 1.0);
const _poleLegR = new THREE.Vector3(-0.28, 0.0, 1.0);
const _poleTmp = new THREE.Vector3();
const _q0 = new THREE.Quaternion();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _qParent = new THREE.Quaternion();
const _qInv = new THREE.Quaternion();
const _e0 = new THREE.Euler();
const _camPosT = new THREE.Vector3();
const _camLookT = new THREE.Vector3();

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
function easeOutCubic(x) {
  const t = Math.max(0, Math.min(1, x));
  return 1 - (1 - t) * (1 - t) * (1 - t);
}

// Write Quaternion -> shortest-arc SE(3) twist phi directly into batch buffer (0 allocs!)
function writeQuatTwist(idx, rx, ry, rz, q) {
  let w = q.w, x = q.x, y = q.y, z = q.z;
  if (w < 0) { w = -w; x = -x; y = -y; z = -z; }
  const v = Math.hypot(x, y, z);
  let px = 0, py = 0, pz = 0;
  if (v > 1e-10) {
    const k = (2 * Math.atan2(v, w)) / v;
    px = x * k; py = y * k; pz = z * k;
  }
  const o = idx * 6;
  const tw = vkBatch.twists;
  tw[o] = rx; tw[o + 1] = ry; tw[o + 2] = rz;
  tw[o + 3] = px; tw[o + 4] = py; tw[o + 5] = pz;
}

function writeEulerTwist(idx, rx, ry, rz, ex, ey, ez) {
  _e0.set(ex, ey, ez, 'YXZ');
  _q0.setFromEuler(_e0);
  writeQuatTwist(idx, rx, ry, rz, _q0);
}

// Apply solved SE(3) batch poses from WASM Float64Array onto Three.js skeleton
function applyBatchToSkeleton() {
  const p = vkBatch.poses;
  for (let i = 0; i < N_BONES; i++) {
    const b = goku.boneList[i];
    const r = b.userData.rest;
    const o = i * 7;
    b.quaternion.set(p[o + 1], p[o + 2], p[o + 3], p[o]);
    b.position.set(r.x + p[o + 4], r.y + p[o + 5], r.z + p[o + 6]);
  }
}

// Analytic 2-bone IK solver (0 allocations!) writing upper/lower bone local twists into vkBatch
function solveTwoBoneIK(upperBone, lowerBone, upIdx, loIdx, targetW, L1, L2, poleW) {
  upperBone.parent.getWorldQuaternion(_qParent);
  upperBone.getWorldPosition(_v0); // joint start S

  _v1.copy(targetW).sub(_v0); // S -> T
  let dist = _v1.length();
  const minD = Math.abs(L1 - L2) + 0.025;
  const maxD = L1 + L2 - 0.004;
  if (dist < 1e-6) { _v1.set(0, -1, 0); dist = minD; }
  else _v1.divideScalar(dist); // uDir
  const d = Math.max(minD, Math.min(maxD, dist));

  const cosA = Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

  // Orthonormal bend direction perpendicular to uDir
  const proj = poleW.dot(_v1);
  _v2.copy(poleW).addScaledVector(_v1, -proj);
  if (_v2.lengthSq() < 1e-6) _v2.set(0, 0, 1);
  else _v2.normalize();

  // Upper segment world direction
  _v3.copy(_v1).multiplyScalar(cosA).addScaledVector(_v2, sinA).normalize();
  // Elbow/knee world pos
  _v4.copy(_v0).addScaledVector(_v3, L1);
  // Lower segment world direction
  _v5.copy(_v0).addScaledVector(_v1, d).sub(_v4).normalize();

  _q1.setFromUnitVectors(DOWN_VEC, _v3);
  _qInv.copy(_qParent).invert();
  _q0.copy(_qInv).multiply(_q1);
  writeQuatTwist(upIdx, 0, 0, 0, _q0);

  _q2.setFromUnitVectors(DOWN_VEC, _v5);
  _qInv.copy(_q1).invert();
  _q0.copy(_qInv).multiply(_q2);
  writeQuatTwist(loIdx, 0, 0, 0, _q0);
}

// ---------------------------------------------------------------------------
// Timeline (10.5s: Battle Idle -> Charge -> Vacuum Inhale -> ×10 Blast -> Fade)
// ---------------------------------------------------------------------------
const CYCLE = 10.5;
function timelineAt(t) {
  const u = ((t % CYCLE) + CYCLE) % CYCLE;
  let charge = 0, thrust = 0, fire = 0, recoil = 0, inhale = 0;
  if (u < 0.30) {
    charge = smoothstep(0.0, 0.30, u) * 0.14;
  } else if (u < 3.12) {
    charge = 0.14 + 0.86 * smoothstep(0.30, 2.85, u);
  } else if (u < 3.35) {
    charge = 1.0;
    inhale = smoothstep(3.12, 3.30, u);
    thrust = easeOutCubic((u - 3.24) / 0.11) * 0.25;
  } else if (u < 3.60) {
    charge = 1.0;
    thrust = 0.25 + 0.75 * easeOutCubic((u - 3.35) / 0.25);
    fire = smoothstep(3.36, 3.56, u);
    recoil = Math.sin(((u - 3.35) / 0.25) * Math.PI);
  } else if (u < 7.35) {
    charge = 1.0 - smoothstep(3.60, 4.6, u) * 0.35;
    thrust = 1.0;
    const k = (u - 3.60) / 3.75;
    fire = 1.0 - Math.pow(k, 5.0) * 0.18;
    recoil = 0.28 + Math.exp(-Math.pow((k - 0.04) * 14, 2)) * 0.72 + Math.sin(u * 26.0) * 0.08;
  } else if (u < 9.35) {
    const k = (u - 7.35) / 2.0;
    thrust = 1.0 - smoothstep(0.10, 0.88, k);
    fire = Math.pow(1.0 - k, 2.1);
    charge = (1.0 - k) * 0.45;
    recoil = (1.0 - k) * 0.18;
  }
  return { u, charge, thrust, fire, recoil, inhale };
}

// ---------------------------------------------------------------------------
// Palette Switcher
// ---------------------------------------------------------------------------
function applyMode(mode) {
  activeMode = mode === 'blue' ? 'blue' : 'crimson';
  const pal = PALETTES[activeMode];
  orbLight.color.setHex(pal.lightHex);
  beamLight.color.setHex(pal.lightHex);
  skyMat.uniforms.uGlowColor.value.copy(pal.skyGlow);
  groundMat.uniforms.uGlowColor.value.copy(pal.inner);
  groundMat.uniforms.uAuraColor.value.copy(pal.aura);
  orbShellMat.uniforms.uColorIn.value.copy(pal.inner);
  orbShellMat.uniforms.uColorOut.value.copy(pal.outer);
  orbSpriteMat.color.copy(pal.inner);
  beamLayers.forEach((l) => {
    l.mat.uniforms.uColor.value.copy(pal[l.key]);
    l.mat.uniforms.uCoreColor.value.copy(pal.core);
  });
  helixMat1.color.copy(pal.inner);
  helixMat2.color.copy(pal.outer);
  machMat.uniforms.uColor.value.copy(pal.inner);
  machMat.uniforms.uCore.value.copy(pal.core);
  flareMat.uniforms.uColor.value.copy(pal.inner);
  boltMat.color.copy(pal.bolt);
  pMat.uniforms.uColorA.value.copy(pal.inner);
  pMat.uniforms.uColorB.value.copy(pal.auraGold);
  gradePass.uniforms.uGlowColor.value.copy(pal.inner);
  goku.sharedUniforms.uKiColor.value.copy(pal.inner);
  goku.sharedUniforms.uAuraColor.value.copy(pal.aura);

  document.body.dataset.mode = activeMode;
  const sub = document.getElementById('jpSub');
  if (sub) sub.textContent = pal.jp;
  document.querySelectorAll('[data-mode-btn]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.modeBtn === activeMode);
  });
}

// ---------------------------------------------------------------------------
// Pose Update (2-Pass Zero-Alloc Batch SE(3): Core/IK -> Single WASM Call)
// ---------------------------------------------------------------------------
function updateGokuPose(t, charge, thrust, fire, recoil, inhale) {
  const breathe = Math.sin(t * 2.4) * 0.014;
  const tremble = Math.sin(t * 36.0) * 0.012 * Math.max(charge, fire * 0.45);
  const chargeWeight = charge * (1.0 - thrust);

  // 1. Core torso / hips / head / jaw / tail / sash / mane twists
  const hipDrop = -0.06 - chargeWeight * 0.105 - fire * 0.075 + breathe * 0.4;
  const hipZ = thrust * 0.10 - recoil * 0.045;
  const hipYaw = -0.22 * chargeWeight + 0.06 * thrust;
  writeEulerTwist(boneIdx.hips, 0, hipDrop, hipZ, 0.08 * chargeWeight + 0.14 * thrust - 0.04 * recoil, hipYaw, -0.04 * chargeWeight);
  writeEulerTwist(boneIdx.spine, 0, 0, 0, 0.10 * chargeWeight + 0.16 * thrust + tremble, -0.24 * chargeWeight + 0.04 * thrust, -0.05 * chargeWeight);
  writeEulerTwist(boneIdx.chest, 0, 0, 0, 0.06 * chargeWeight + 0.12 * thrust - 0.04 * recoil, -0.20 * chargeWeight + 0.02 * thrust, 0);
  // Head counter-rotates sharply to keep eyes locked fiercely on the target (+Z)!
  writeEulerTwist(boneIdx.neck, 0, 0, 0, -0.04 * thrust, 0.30 * chargeWeight - 0.04 * thrust, 0);
  writeEulerTwist(boneIdx.head, 0, 0, 0, -0.06 * chargeWeight - 0.14 * thrust + breathe * 0.5, 0.38 * chargeWeight - 0.06 * thrust, 0.04 * chargeWeight);
  // Fierce screaming jaw open during "HAAAAA!!" (clenched grit during charge)
  const shout = Math.min(1, fire * 1.15 + inhale * 0.25);
  writeEulerTwist(boneIdx.jaw, 0, 0, 0, 0.06 + shout * 0.52, 0, 0);
  goku.updateMouth(shout);

  // Subtle deltoid flex raising shoulders during Kamehameha
  writeEulerTwist(boneIdx.shoulderL, 0, 0, 0, -0.08 * thrust, 0.14 * chargeWeight, 0.08 * chargeWeight + 0.06 * thrust);
  writeEulerTwist(boneIdx.shoulderR, 0, 0, 0, -0.08 * thrust, -0.14 * chargeWeight, -0.08 * chargeWeight - 0.06 * thrust);

  // Secondary hair mane whipping dramatically in Kamehameha back-blast wind!
  const wind = 0.08 + charge * 0.22 + fire * 0.48;
  const flutter = Math.sin(t * 24.0) * 0.08 * wind;
  writeEulerTwist(boneIdx.maneL, 0, 0, 0, -0.18 * wind + flutter, -0.12 * wind, 0.24 * wind);
  writeEulerTwist(boneIdx.maneR, 0, 0, 0, -0.18 * wind - flutter, 0.12 * wind, -0.24 * wind);
  writeEulerTwist(boneIdx.maneBack, 0, 0, 0, -0.28 * wind + flutter * 1.2, Math.sin(t * 15.0) * 0.06 * wind, 0);

  // Fluttering teal obi sash ribbons
  writeEulerTwist(boneIdx.sashL, 0, 0, 0, -0.35 * wind + Math.sin(t * 18.0) * 0.14, 0, 0.18 + Math.cos(t * 13.0) * 0.12);
  writeEulerTwist(boneIdx.sashR, 0, 0, 0, -0.28 * wind + Math.cos(t * 17.0) * 0.14, 0, -0.14 - Math.sin(t * 14.0) * 0.12);

  // 6-segment sinuous SSJ4 crimson fur tail
  for (let i = 0; i < 6; i++) {
    const sw1 = Math.sin(t * (2.6 + i * 0.35) + i * 0.75);
    const sw2 = Math.cos(t * (2.1 + i * 0.28) + i * 0.55);
    const amp = 0.08 + charge * 0.08 + fire * 0.14 + i * 0.015;
    writeEulerTwist(boneIdx['tail' + i], 0, 0, 0, sw1 * amp * 0.65 - 0.04 * fire, sw2 * amp * 0.9, sw1 * amp * 0.5);
  }

  // First WASM pass updates hips/spine/chest/shoulders world matrices for exact IK!
  vkBatch.run(N_BONES);
  applyBatchToSkeleton();
  goku.root.updateMatrixWorld(true);

  // 2. Analytic 2-bone IK -> exact planted feet + palm-locked Kamehameha arms!
  solveTwoBoneIK(goku.boneMap.thighL, goku.boneMap.shinL, boneIdx.thighL, boneIdx.shinL, _footTargetL, 0.44, 0.40, _poleLegL);
  solveTwoBoneIK(goku.boneMap.thighR, goku.boneMap.shinR, boneIdx.thighR, boneIdx.shinR, _footTargetR, 0.44, 0.40, _poleLegR);

  // Blend arm wrist targets smoothly: Idle -> Right-Hip Charge Cup -> Forward Parallel Blast!
  _armTargetL.copy(_armIdleL).lerp(_armChargeL, chargeWeight).lerp(_armFireL, thrust);
  _armTargetR.copy(_armIdleR).lerp(_armChargeR, chargeWeight).lerp(_armFireR, thrust);
  if (inhale > 0.001 && thrust < 0.3) {
    _armTargetL.x -= inhale * 0.04;
    _armTargetR.x += inhale * 0.04;
  }
  _armTargetL.y += tremble * 0.45;
  _armTargetR.y -= tremble * 0.45;

  _poleTmp.copy(_poleArmL).lerp(_poleArmChargeL, chargeWeight);
  solveTwoBoneIK(goku.boneMap.upperArmL, goku.boneMap.foreArmL, boneIdx.upperArmL, boneIdx.foreArmL, _armTargetL, 0.295, 0.265, _poleTmp);
  _poleTmp.copy(_poleArmR).lerp(_poleArmChargeR, chargeWeight);
  solveTwoBoneIK(goku.boneMap.upperArmR, goku.boneMap.foreArmR, boneIdx.upperArmR, boneIdx.foreArmR, _armTargetR, 0.295, 0.265, _poleTmp);

  // Keep boots flat on y=0 and cup hands smoothly around orb / splay palms on blast
  writeEulerTwist(boneIdx.footL, 0, 0, 0, 0.08 * thrust, -0.18, 0);
  writeEulerTwist(boneIdx.footR, 0, 0, 0, 0.06 * thrust, 0.28, 0);
  writeEulerTwist(boneIdx.handL, 0, 0, 0, -0.35 * thrust - 0.15 * chargeWeight, 0.3 * chargeWeight, -0.25 * thrust);
  writeEulerTwist(boneIdx.handR, 0, 0, 0, -0.35 * thrust + 0.15 * chargeWeight, -0.3 * chargeWeight, 0.25 * thrust);

  // Final single batched WASM SE(3) exp call driving all 31 bones simultaneously!
  const t0 = performance.now();
  vkBatch.run(N_BONES);
  const batchMs = performance.now() - t0;
  applyBatchToSkeleton();
  goku.root.updateMatrixWorld(true);
  return batchMs;
}

// ---------------------------------------------------------------------------
// Visual Energy, Crater Boulders, Aura & Camera Director
// ---------------------------------------------------------------------------
let lastBatchMs = 0;
function updateScene(t, u, charge, thrust, fire, recoil, inhale) {
  // Exact palm-locked Kamehameha energy midpoint directly from articulated palm anchors!
  goku.palmAnchorL.getWorldPosition(_pL);
  goku.palmAnchorR.getWorldPosition(_pR);
  _orbPos.copy(_pL).add(_pR).multiplyScalar(0.5);
  _orbPos.z += 0.04 + fire * 0.24;

  // Update shared anime cel shader uniforms (restrained so dark hair stays jet-black!)
  const uG = goku.sharedUniforms;
  uG.uTime.value = t;
  uG.uKiPos.value.copy(_orbPos);
  uG.uKiStrength.value = (0.14 + charge * 0.42 + fire * 0.52) * energy;
  uG.uAuraStrength.value = (0.12 + charge * 0.30 + fire * 0.38) * energy;

  // Tight palm-locked Energy Orb (shows 5-finger hands cradling the miniature sun!)
  const pulse = 0.90 + 0.14 * Math.sin(t * 22.0) + 0.06 * Math.cos(t * 37.0);
  const squeeze = 1.0 - inhale * 0.30;
  const orbR = (0.28 + charge * 0.92 + fire * 0.42) * squeeze * pulse * Math.min(1.20, 0.72 + energy * 0.28);
  orbGroup.visible = charge > 0.03 || fire > 0.02;
  orbGroup.position.copy(_orbPos);
  orbCore.scale.setScalar(orbR);
  orbShell.scale.setScalar(orbR * 1.15);
  orbShellMat.uniforms.uTime.value = t;
  orbSprite.scale.setScalar(orbR * 3.1 + fire * 0.45);
  orbSpriteMat.opacity = Math.min(0.42, 0.20 + charge * 0.18 + fire * 0.10);

  orbLight.position.copy(_orbPos);
  orbLight.intensity = (0.4 + charge * 2.1 + fire * 2.8) * energy;

  // Colossal Kamehameha Beam (beamGroup stays 1,1,1 so head/rings/flare are crisp world units!)
  const beamOn = fire > 0.008;
  beamGroup.visible = beamOn;
  if (beamOn) {
    beamGroup.position.copy(_orbPos);
    beamGroup.quaternion.setFromUnitVectors(Z_VEC, _beamDir);
    beamGroup.scale.set(1, 1, 1);
    const len = BEAM_LEN * (0.18 + 0.82 * easeOutCubic(fire));
    const width = (0.48 + 0.72 * easeOutCubic(fire)) * (0.75 + energy * 0.22);

    for (let i = 0; i < beamLayers.length; i++) {
      const bl = beamLayers[i];
      bl.mesh.scale.set(width, width, len);
      bl.mat.uniforms.uTime.value = t;
      bl.mat.uniforms.uIntensity.value = fire * bl.mul * Math.min(1.25, 0.68 + energy * 0.32);
    }

    const headSc = 0.72 + fire * 0.58 + Math.sin(t * 28.0) * 0.10;
    beamHead.scale.setScalar(headSc);
    helix1.scale.set(width, width, len / 20.0);
    helix2.scale.set(width, width, len / 20.0);
    helix1.rotation.z = t * 11.5;
    helix2.rotation.z = -t * 9.2;
    helixMat1.opacity = Math.min(0.85, fire * 0.72);
    helixMat2.opacity = Math.min(0.75, fire * 0.58);

    // Expanding Mach shockwave cones shooting forward in clean world coordinates!
    for (let i = 0; i < RING_COUNT; i++) {
      const phase = (i / RING_COUNT + t * 1.9) % 1.0;
      const z = 1.25 + phase * Math.min(len * 0.80, 18.0);
      const sc = (0.48 + phase * 0.92) * width;
      dummyObj.position.set(0, 0, z);
      dummyObj.rotation.set(0, 0, t * 4.0 + i);
      dummyObj.scale.set(sc, sc, 1.0);
      dummyObj.updateMatrix();
      machRings.setMatrixAt(i, dummyObj.matrix);
    }
    machRings.instanceMatrix.needsUpdate = true;

    flareMat.uniforms.uOpacity.value = Math.min(0.55, fire * 0.44);
    const fs = (0.78 + fire * 0.48 + Math.sin(t * 32.0) * 0.08) * width;
    muzzleFlare.scale.set(fs, fs, 1);

    beamLight.position.set(_orbPos.x, _orbPos.y + 0.5, _orbPos.z + 5.0);
    beamLight.intensity = fire * 3.8 * energy;
  } else {
    beamLight.intensity = 0;
  }

  // Rising SSJ4 Aura Flame Shells (strictly crisp rim silhouette!)
  const auraPow = (0.42 + charge * 0.85 + fire * 1.05) * (0.76 + energy * 0.24);
  for (let i = 0; i < auraLayers.length; i++) {
    auraLayers[i].uniforms.uTime.value = t;
    auraLayers[i].uniforms.uPower.value = auraPow * (1 - i * 0.22);
  }

  // 3D Dynamic Lightning Bolts
  updateBolts(t, charge, fire, _orbPos);

  // GPU Particles
  pMat.uniforms.uTime.value = t;
  pMat.uniforms.uCharge.value = charge;
  pMat.uniforms.uFire.value = fire;
  pMat.uniforms.uOrigin.value.copy(_orbPos);

  // Levitating crater debris rocks rising under Ki pressure!
  for (let i = 0; i < ROCK_COUNT; i++) {
    const rm = rockMeta[i];
    if (!rm.isDebris) continue;
    const lift = (charge * 0.72 + fire * 1.25) * (0.5 + 0.5 * Math.sin(rm.phase * 1.7));
    const bob = Math.sin(t * 2.2 + rm.phase) * 0.12 * (charge + fire);
    const blastPush = fire * Math.max(0, Math.sin(rm.phase)) * 0.45;
    dummyObj.position.set(
      rm.x + (rm.x > 0 ? 1 : -1) * blastPush,
      rm.baseY + 0.05 + lift * 1.4 + bob,
      rm.z + blastPush * 1.2
    );
    dummyObj.rotation.set(t * rm.rotS + rm.phase, t * rm.rotS * 0.7, rm.phase);
    dummyObj.scale.setScalar(rm.sc);
    dummyObj.updateMatrix();
    rocks.setMatrixAt(i, dummyObj.matrix);
  }
  rocks.instanceMatrix.needsUpdate = true;

  // Sky & Ground uniforms
  skyMat.uniforms.uTime.value = t;
  skyMat.uniforms.uCharge.value = charge;
  skyMat.uniforms.uFire.value = fire;
  groundMat.uniforms.uTime.value = t;
  groundMat.uniforms.uCharge.value = charge;
  groundMat.uniforms.uFire.value = fire;

  // Post-processing (restrained cinematic bloom!)
  bloomPass.strength = Math.min(0.42, bloomStrength * (0.34 + fire * 0.16 + inhale * 0.10));
  gradePass.uniforms.uTime.value = t;
  gradePass.uniforms.uFire.value = fire;
  gradePass.uniforms.uImpact.value = Math.min(1, recoil * 0.55);
}

// ---------------------------------------------------------------------------
// Camera Director (Choreographed Cinema + Instant Presets + OrbitControls)
// ---------------------------------------------------------------------------
function getPresetPose(preset, u, charge, fire) {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  const portraitBoost = aspect < 0.9 ? (1.0 / Math.max(0.45, aspect)) * 0.72 : 1.0;

  if (preset === 'hero') {
    if (fire > 0.25) {
      // FighterZ supershot: Goku heroically on right third, colossal beam tearing diagonally left!
      _camPosT.set(4.15 * portraitBoost, 1.56, 3.15 * portraitBoost);
      _camLookT.set(0.0, 1.24, aspect < 0.9 ? 1.15 : 1.75);
      return aspect < 0.9 ? 58 : 45;
    }
    _camPosT.set(2.35 * portraitBoost, 1.38, 3.25 * portraitBoost);
    _camLookT.set(-0.08, 1.12, 0.08);
    return aspect < 0.9 ? 50 : 40;
  }
  if (preset === 'close') {
    _camPosT.set(0.55, 1.56, 1.42);
    _camLookT.set(-0.04, 1.44, 0.02);
    return 33;
  }
  if (preset === 'front') {
    _camPosT.set(2.25 * portraitBoost, 1.28, 4.65 * portraitBoost);
    _camLookT.set(-0.05, 1.22, 0.45);
    return aspect < 0.9 ? 52 : 42;
  }
  if (preset === 'side') {
    _camPosT.set(5.15 * portraitBoost, 1.40, 2.25);
    _camLookT.set(0.0, 1.18, 2.35);
    return aspect < 0.9 ? 56 : 46;
  }
  // Auto Cinema Director
  if (u < 3.12) {
    const k = u / 3.12;
    const ang = 0.55 - k * 0.95;
    const rad = 3.35 - k * 0.78;
    _camPosT.set(Math.sin(ang) * rad, 1.32 + Math.sin(k * Math.PI) * 0.22, Math.cos(ang) * rad);
    _camLookT.set(-0.12 * k, 1.18 + k * 0.06, 0.02);
    return 38 - k * 3;
  }
  if (u < 3.36) {
    _camPosT.set(0.95, 1.44, 2.15);
    _camLookT.set(-0.06, 1.34, 0.12);
    return 34;
  }
  if (u < 7.45) {
    const k = Math.min(1, (u - 3.36) / 3.8);
    _camPosT.set(3.25 + Math.sin(k * 1.4) * 0.75, 1.36 + k * 0.38, 3.25 + k * 0.85);
    _camLookT.set(-0.05, 1.20, 1.85 + k * 1.3);
    return 46 - k * 3;
  }
  _camPosT.set(2.45, 1.42, 3.35);
  _camLookT.set(0.0, 1.15, 0.25);
  return 40;
}

function snapCamera(preset) {
  activeCamPreset = preset;
  userOrbitOverride = false;
  setCamPresetUI(preset);
  const { u, charge, fire } = timelineAt(elapsed);
  const fov = getPresetPose(preset === 'free' ? 'hero' : preset, u, charge, fire);
  camera.position.copy(_camPosT);
  controls.target.copy(_camLookT);
  camera.fov = fov;
  camera.updateProjectionMatrix();
  controls.update();
}

function setCamPresetUI(preset) {
  document.querySelectorAll('[data-cam-btn]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.camBtn === preset);
  });
}

// ---------------------------------------------------------------------------
// UI Wiring
// ---------------------------------------------------------------------------
const backendEl = document.getElementById('backend');
const bonesEl = document.getElementById('bones');
const fpsEl = document.getElementById('fps');
const batchUsEl = document.getElementById('batchUs');
const audioBtn = document.getElementById('audioBtn');
const audioLabel = document.getElementById('audioLabel');
const meterBars = Array.from(document.querySelectorAll('.meter i'));
const statusEl = document.getElementById('statusPill');

if (backendEl) backendEl.textContent = vk.backend.toUpperCase();
if (bonesEl) bonesEl.textContent = String(N_BONES);

async function ensureAudioUnlocked() {
  const ok = await audio.unlock();
  if (audioBtn) audioBtn.classList.toggle('on', ok && !audio.getStatus().muted);
  if (audioLabel) audioLabel.textContent = ok && !audio.getStatus().muted ? 'VOICE JP · MAX' : 'ENABLE AUDIO';
}

function triggerSequence() {
  ensureAudioUnlocked().then(() => audio.triggerManualSequence(activeMode));
  userOrbitOverride = false;
  autoLoop = true;
  const loopBtn = document.getElementById('loopBtn');
  if (loopBtn) loopBtn.classList.add('active');
  elapsed = 0.20;
  prevU = 0.19;
  audio.resetFlags();
}

document.getElementById('fireBtn')?.addEventListener('click', triggerSequence);
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    triggerSequence();
  } else if (e.code === 'KeyM') {
    toggleMute();
  }
});

async function toggleMute() {
  const st = audio.getStatus();
  if (!st.unlocked) {
    await ensureAudioUnlocked();
    audio.setMuted(false);
  } else {
    audio.setMuted(!st.muted);
  }
  const nowSt = audio.getStatus();
  if (audioBtn) audioBtn.classList.toggle('on', nowSt.unlocked && !nowSt.muted);
  if (audioLabel) {
    audioLabel.textContent = nowSt.muted ? 'MUTED' : (nowSt.unlocked ? 'VOICE JP · MAX' : 'ENABLE AUDIO');
  }
}
audioBtn?.addEventListener('click', toggleMute);

// Unlock automatically on first user gesture anywhere on canvas
const firstGesture = () => {
  ensureAudioUnlocked();
  window.removeEventListener('pointerdown', firstGesture);
};
window.addEventListener('pointerdown', firstGesture, { passive: true });

document.querySelectorAll('[data-mode-btn]').forEach((btn) => {
  btn.addEventListener('click', () => {
    applyMode(btn.dataset.modeBtn);
    ensureAudioUnlocked();
  });
});
document.querySelectorAll('[data-cam-btn]').forEach((btn) => {
  btn.addEventListener('click', () => snapCamera(btn.dataset.camBtn));
});
const loopBtn = document.getElementById('loopBtn');
loopBtn?.addEventListener('click', () => {
  autoLoop = !autoLoop;
  loopBtn.classList.toggle('active', autoLoop);
});
const fxBtn = document.getElementById('fxBtn');
const fxPop = document.getElementById('fxPop');
fxBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  fxPop?.classList.toggle('open');
});
window.addEventListener('click', (e) => {
  if (fxPop && !fxPop.contains(e.target) && e.target !== fxBtn) fxPop.classList.remove('open');
});

const bindSlider = (id, outId, cb) => {
  const el = document.getElementById(id);
  const out = document.getElementById(outId);
  el?.addEventListener('input', () => {
    const val = parseFloat(el.value);
    cb(val);
    if (out) out.textContent = val.toFixed(2);
  });
};
bindSlider('energy', 'energyV', (v) => { energy = v; });
bindSlider('bloom', 'bloomV', (v) => { bloomStrength = v; });
bindSlider('speed', 'speedV', (v) => { speed = v; });
bindSlider('volume', 'volumeV', (v) => { audio.setVolume(v); });

// Apply initial URL mode & camera
applyMode(activeMode);

// ---------------------------------------------------------------------------
// Main Render Loop
// ---------------------------------------------------------------------------
let elapsed = qaLockedTime !== null ? qaLockedTime : 0.25;
let prevU = ((elapsed % CYCLE) + CYCLE) % CYCLE;
let lastPerf = performance.now();
let fpsAcc = 0;
let fpsFrames = 0;
let lastHudTick = 0;

if (qaLockedTime !== null) {
  const tl = timelineAt(elapsed);
  updateGokuPose(elapsed, tl.charge, tl.thrust, tl.fire, tl.recoil, tl.inhale);
  updateScene(elapsed, tl.u, tl.charge, tl.thrust, tl.fire, tl.recoil, tl.inhale);
  snapCamera(initialCam === 'auto' ? 'hero' : initialCam);
} else if (initialCam !== 'auto') {
  snapCamera(initialCam);
} else {
  snapCamera('auto');
}

// Debug / QA handle
window.__goku = {
  get backend() { return vk.backend; },
  get bones() { return N_BONES; },
  get batchUs() { return lastBatchMs * 1000; },
  get calls() { return vk.calls; },
  get mode() { return activeMode; },
  get audioStatus() { return audio.getStatus(); },
  setMode: applyMode,
  setCamera: snapCamera,
  setTime: (t) => { elapsed = t; },
  triggerSequence,
  scene,
  camera,
  controls,
  goku,
};

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloomPass.setSize(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
});

function tick() {
  requestAnimationFrame(tick);
  const now = performance.now();
  const dt = Math.min(0.05, Math.max(0.001, (now - lastPerf) / 1000));
  lastPerf = now;

  if (qaLockedTime === null && autoLoop) {
    elapsed += dt * speed;
  } else if (qaLockedTime === null) {
    // Subtle alive breathing when paused
    elapsed += dt * 0.08;
  }

  const tl = timelineAt(elapsed);
  lastBatchMs = updateGokuPose(elapsed, tl.charge, tl.thrust, tl.fire, tl.recoil, tl.inhale);
  updateScene(elapsed, tl.u, tl.charge, tl.thrust, tl.fire, tl.recoil, tl.inhale);

  if (qaLockedTime === null) {
    audio.syncTimeline(tl.u, prevU, activeMode, tl.charge, tl.thrust, tl.fire, tl.recoil, energy);
  }
  prevU = tl.u;

  // Smooth Camera Director (yields immediately when user drags!)
  if (qaLockedTime === null && activeCamPreset === 'auto' && !userOrbitOverride) {
    const fov = getPresetPose('auto', tl.u, tl.charge, tl.fire);
    const kLerp = 1 - Math.exp(-dt * (tl.u > 3.30 && tl.u < 3.65 ? 12.0 : 3.4));
    camera.position.lerp(_camPosT, kLerp);
    controls.target.lerp(_camLookT, kLerp);
    camera.fov += (fov - camera.fov) * kLerp;
    camera.updateProjectionMatrix();
  }

  // Dynamic damped blast camera shake
  if (tl.fire > 0.05 && qaLockedTime === null) {
    const sh = (tl.fire * 0.024 + tl.recoil * 0.042) * energy;
    camera.position.x += (Math.sin(now * 0.061) + Math.cos(now * 0.037)) * sh;
    camera.position.y += (Math.cos(now * 0.053) + Math.sin(now * 0.029)) * sh * 0.7;
  }

  controls.update();
  composer.render();

  // Throttled HUD updates (10 Hz -> zero layout thrash!)
  fpsAcc += 1 / dt;
  fpsFrames++;
  if (now - lastHudTick > 100) {
    lastHudTick = now;
    if (fpsEl) fpsEl.textContent = String(Math.min(120, Math.round(fpsAcc / Math.max(1, fpsFrames))));
    fpsAcc = 0; fpsFrames = 0;
    if (batchUsEl) batchUsEl.textContent = lastBatchMs > 0 ? (lastBatchMs * 1000).toFixed(0) : '<100';
    if (statusEl) {
      if (tl.fire > 0.25) {
        statusEl.textContent = activeMode === 'crimson' ? '×10 KAMEHAMEHA!!' : 'KAMEHAMEHA!!';
        statusEl.dataset.state = 'fire';
      } else if (tl.charge > 0.20) {
        statusEl.textContent = 'KA·ME·HA·ME...';
        statusEl.dataset.state = 'charge';
      } else {
        statusEl.textContent = 'READY';
        statusEl.dataset.state = 'idle';
      }
    }
    const lvl = audio.getMeterLevel();
    for (let i = 0; i < meterBars.length; i++) {
      const hPct = Math.max(18, Math.min(100, (lvl * (1.2 - i * 0.14) + Math.sin(now * 0.015 + i) * 0.12) * 100));
      meterBars[i].style.height = (audio.getStatus().unlocked && !audio.getStatus().muted ? hPct : 20) + '%';
    }
  }
}

tick();
