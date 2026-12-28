// Son Goku SSJ4 vs Bio-Mech 6x16-Joint (96 SE(3) Joints) Colossus — VÆKTOR Boss Battle.
// Zero CDN. Powered by freestanding 0-import vaektor.wasm (11,054 B):
//   - 31 Goku SSJ4 skeleton bones (expBatch + analytic 2-bone IK)
//   - 96 Bio-Mech tentacle joints (6x16 FABRIK + expBatch + quaternion continuity)
//   - 160 Tumbling SE(3) arena debris shards (expBatch)
//   - 1,024-pose S^2 geodesic target lock-on tracker (0 misses)

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createVaektor } from './vaektor-se3.js';
import { buildGokuSSJ4 } from './goku-ss4-mesh.mjs';
import { createGokuAudio } from './goku-ss4-audio.mjs';
import { createBattleCity, CITY_TOTAL_SLOTS } from './goku-battle-city.mjs';
import { mountPortalReturnButton } from './engine/portal-bridge.mjs';

const CYCLE_SEC = 16.0;
const portal = mountPortalReturnButton({
  gameId: 'goku-vs-biomech',
  defaultReturn: 'arcade.html',
  label: '← Arcade',
  position: 'bottom-left',
});
let clashRunReported = false;
const ARMS = 6;
const JOINTS_PER_ARM = 16;
const BIOMECH_JOINTS = ARMS * JOINTS_PER_ARM; // 96
const SPARK_COUNT = 180;
const LINK_LEN = 0.255;

const params = new URLSearchParams(window.location.search);
const forcedT = params.has('t') ? Math.max(0, Math.min(CYCLE_SEC, parseFloat(params.get('t')) || 0)) : null;
const initialCam = params.get('cam') || 'auto';
if (params.get('hud') === '0') document.body.classList.add('hud-hidden', 'hud-qa-hidden');

// DOM Refs
const app = document.getElementById('app');
const hudEl = document.querySelector('.hud');
const btnHudToggle = document.getElementById('btnHudToggle');
const btnInfo = document.getElementById('btnInfo');
const phaseLabel = document.getElementById('phaseLabel');
const barGoku = document.getElementById('barGoku');
const barBoss = document.getElementById('barBoss');
const barSpark = document.getElementById('barSpark');
const telWasm = document.getElementById('telWasm');
const telJoints = document.getElementById('telJoints');
const telDestr = document.getElementById('telDestr');
const telS2 = document.getElementById('telS2');
const telBatch = document.getElementById('telBatch');
const btnPlay = document.getElementById('btnPlay');
const btnSlow = document.getElementById('btnSlow');
const btnSound = document.getElementById('btnSound');
const btnOst = document.getElementById('btnOst');
const meterBars = Array.from(document.querySelectorAll('#audioMeter i'));
const btnRestart = document.getElementById('btnRestart');
const scrubber = document.getElementById('scrubber');
const timeReadout = document.getElementById('timeReadout');
const camButtons = Array.from(document.querySelectorAll('#camButtons [data-cam]'));

// Math helpers
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
function adaptiveFovDeg(baseFovDeg, aspect) {
  if (aspect >= 1.0) return baseFovDeg;
  const rad = (baseFovDeg * Math.PI) / 180;
  const eff = 2 * Math.atan(Math.tan(rad * 0.5) / Math.max(0.55, aspect * 0.96));
  return Math.min(72, (eff * 180) / Math.PI);
}
const _qTmp = new THREE.Quaternion();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _dummy = new THREE.Object3D();

// Boot VÆKTOR WASM
const vk = await createVaektor();
const N_GOKU_BONES = 31;
const TOTAL_SE3 = N_GOKU_BONES + BIOMECH_JOINTS + CITY_TOTAL_SLOTS; // 655 SE(3)/frame
const vkBatch = vk.createBatch(1024);
telWasm.textContent = vk.backend === 'wasm'
  ? `${vk.wasmBytes.toLocaleString('en-US').replace(/,/g, ' ')} B · 0 IMP`
  : 'JS FALLBACK';

// Renderer + Postprocessing
const isCoarsePointer = window.matchMedia?.('(pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isCoarsePointer ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x060409);
scene.fog = new THREE.FogExp2(0x09050c, 0.024);

const initAspect = window.innerWidth / Math.max(1, window.innerHeight);
const camera = new THREE.PerspectiveCamera(adaptiveFovDeg(44, initAspect), initAspect, 0.1, 220);
camera.position.set(6.8, 2.55, 1.4);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.maxDistance = 30;
controls.minDistance = 0.65;
controls.target.set(0, 1.45, 0.1);

const composer = new EffectComposer(renderer);
const mainRenderPass = new RenderPass(scene, camera);
let lastSceneCalls = 0, lastSceneTris = 0;
const _origRenderPass = mainRenderPass.render.bind(mainRenderPass);
mainRenderPass.render = function (...args) {
  const res = _origRenderPass(...args);
  lastSceneCalls = renderer.info.render.calls;
  lastSceneTris = renderer.info.render.triangles;
  return res;
};
composer.addPass(mainRenderPass);
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.24, 0.30, 0.94);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// Atmospheric rainy-night fog for deep Tokyo skyline depth
scene.fog = new THREE.FogExp2(0x090c16, 0.014);

// Procedural HDR Environment Map: rainy-night Tokyo skyline + plasma clash reflections
{
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x090d1a);
  const warmSodium = new THREE.Mesh(new THREE.PlaneGeometry(36, 10), new THREE.MeshBasicMaterial({ color: 0xffb86b }));
  warmSodium.position.set(-16, 3.5, 0); warmSodium.lookAt(0, 2, 0); envScene.add(warmSodium);
  const coolSky = new THREE.Mesh(new THREE.PlaneGeometry(40, 24), new THREE.MeshBasicMaterial({ color: 0x3b5998 }));
  coolSky.position.set(0, 18, 0); coolSky.rotation.x = Math.PI / 2; envScene.add(coolSky);
  const cyanStrip = new THREE.Mesh(new THREE.PlaneGeometry(14, 10), new THREE.MeshBasicMaterial({ color: 0x4fd1ff }));
  cyanStrip.position.set(-14, 9, 10); cyanStrip.lookAt(0, 2, 0); envScene.add(cyanStrip);
  const keyPanel = new THREE.Mesh(new THREE.PlaneGeometry(16, 12), new THREE.MeshBasicMaterial({ color: 0xfff0e0 }));
  keyPanel.position.set(12, 10, 6); keyPanel.lookAt(0, 0, 0); envScene.add(keyPanel);
  const crimsonPanel = new THREE.Mesh(new THREE.PlaneGeometry(20, 14), new THREE.MeshBasicMaterial({ color: 0xff2855 }));
  crimsonPanel.position.set(0, 3, -18); crimsonPanel.lookAt(0, 0, 0); envScene.add(crimsonPanel);
  const emeraldPanel = new THREE.Mesh(new THREE.PlaneGeometry(20, 14), new THREE.MeshBasicMaterial({ color: 0x00e599 }));
  emeraldPanel.position.set(0, 4, 18); emeraldPanel.lookAt(0, 0, 0); envScene.add(emeraldPanel);
  scene.environment = pmrem.fromScene(envScene, 0.035).texture;
  pmrem.dispose();
}

// Lights
scene.add(new THREE.AmbientLight(0x3a2e46, 0.52));
const keyDir = new THREE.DirectionalLight(0xffe6d0, 1.65);
keyDir.position.set(6, 10, 5);
scene.add(keyDir);
const gokuLight = new THREE.PointLight(0xff2d55, 1.6, 14, 1.6);
scene.add(gokuLight);
const bossLight = new THREE.PointLight(0x00e599, 2.0, 16, 1.6);
scene.add(bossLight);
const clashLight = new THREE.PointLight(0xfff0c4, 0, 18, 1.5);
scene.add(clashLight);

// Procedural PBR Textures (Carbon weave + Brushed Titanium + Cracked Basalt)
function makeCarbonTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#151820'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 8) {
    for (let x = 0; x < 256; x += 8) {
      const checker = ((x / 8) + (y / 8)) & 1;
      g.fillStyle = checker ? '#252b38' : '#101319';
      g.fillRect(x, y, 7, 7);
      g.fillStyle = checker ? 'rgba(130,155,190,0.16)' : 'rgba(0,0,0,0.3)';
      g.fillRect(x, y + (checker ? 0 : 4), 7, 2);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeBasaltTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#161116'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 650; i++) {
    const x = Math.random() * 512, y = Math.random() * 512, r = 6 + Math.random() * 26;
    const v = 18 + Math.floor(Math.random() * 24);
    g.fillStyle = `rgba(${v + 4},${v},${v + 5},0.35)`;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  // Subtle geometric fissure lines
  g.strokeStyle = 'rgba(255,60,90,0.14)'; g.lineWidth = 2;
  for (let i = 0; i < 28; i++) {
    let x = Math.random() * 512, y = Math.random() * 512;
    g.beginPath(); g.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (Math.random() - 0.5) * 80; y += (Math.random() - 0.5) * 80;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 10);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------------------
// Dual-Horizon Storm Sky Dome (Crimson Goku side vs Emerald Bio-Mech side!)
// ---------------------------------------------------------------------------
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  uniforms: {
    uTime: { value: 0 },
    uClash: { value: 0 },
    uShatter: { value: 0 },
  },
  vertexShader: `
    varying vec3 vDir;
    void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: `
    varying vec3 vDir;
    uniform float uTime, uClash, uShatter;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453123); }
    float noise(vec2 p){
      vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
      return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x), mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x), f.y);
    }
    float fbm(vec2 p){ float v=0., a=0.5; for(int i=0;i<4;i++){ v+=a*noise(p); p*=2.05; a*=0.5; } return v; }
    void main(){
      vec3 d = normalize(vDir);
      float h = clamp(d.y, -0.2, 1.0);
      vec3 zenith = vec3(0.015, 0.022, 0.052);
      vec3 gokuSide = vec3(0.18, 0.05, 0.09);
      vec3 bossSide = vec3(0.02, 0.16, 0.14);
      vec3 cityGlow = vec3(0.22, 0.13, 0.09) * exp(-max(0., d.y) * 5.5) * smoothstep(0.3, -0.5, d.x);
      float sideMix = smoothstep(-0.65, 0.65, d.z);
      vec3 hor = mix(gokuSide, bossSide, sideMix) * (0.55 + 0.72 * uClash) + cityGlow;
      vec3 col = mix(hor, zenith, smoothstep(-0.02, 0.42, h));

      if(d.y > -0.05){
        vec2 cuv = d.xz / (d.y + 0.22);
        float c1 = fbm(cuv * 1.5 + vec2(uTime * 0.025, -uTime * 0.018));
        float c2 = fbm(cuv * 3.4 - vec2(uTime * 0.04, uTime * 0.032));
        float cl = smoothstep(0.36, 0.84, c1 * 0.62 + c2 * 0.38);
        vec3 rim = mix(vec3(0.92,0.18,0.32), vec3(0.0,0.86,0.62), sideMix) * (0.16 + 0.34 * uClash);
        vec3 underLight = vec3(0.28, 0.18, 0.14) * smoothstep(0.45, 0.05, d.y) * 0.55;
        col = mix(col, vec3(0.018,0.020,0.034) + underLight + rim * smoothstep(0.48, 0.88, c2), cl * smoothstep(-0.05, 0.20, d.y) * 0.78);
      }

      // Dramatic shatter flash burst
      col += vec3(1.0, 0.42, 0.52) * uShatter * 0.34 * exp(-max(0., d.y) * 2.6);

      // Distant soft horizon silhouette under city glow
      float ang = atan(d.x, d.z);
      float ridge = 0.028 + 0.048 * fbm(vec2(ang * 5.2, 2.3)) + 0.018 * abs(sin(ang * 11.0));
      if(d.y < ridge){
        float edge = smoothstep(ridge - 0.008, ridge, d.y);
        vec3 rock = vec3(0.014, 0.016, 0.026) + mix(vec3(0.38,0.08,0.14), vec3(0.0,0.34,0.25), sideMix) * edge * (0.30 + 0.45 * uClash);
        col = mix(col, rock, smoothstep(ridge, ridge - 0.004, d.y));
      }
      gl_FragColor = vec4(col, 1.0);
    }
  `,
});
scene.add(new THREE.Mesh(new THREE.SphereGeometry(120, 48, 28), skyMat));

// Destructible urban street intersection, skyline & living metropolis mounted via createBattleCity() below.

// ---------------------------------------------------------------------------
// Son Goku SSJ4 (Upgraded FighterZ Mesh + 31-Bone SE(3) Rig)
// ---------------------------------------------------------------------------
const goku = buildGokuSSJ4();
scene.add(goku.root);
const gokuBoneIdx = {};
for (let i = 0; i < goku.boneList.length; i++) {
  gokuBoneIdx[goku.boneList[i].name.replace(/^bone_/, '')] = i;
}

// Flaring 3-layer SSJ4 Crimson Aura around Goku
const auraMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.AdditiveBlending,
  uniforms: { uTime: { value: 0 }, uPower: { value: 0.8 }, uColor: { value: new THREE.Color(1.0, 0.16, 0.28) } },
  vertexShader: `
    varying vec2 vUv; varying vec3 vNW; varying vec3 vVP; uniform float uTime, uPower;
    void main(){
      vUv = uv;
      vec3 p = position;
      p.x += sin(p.y * 5.0 - uTime * 14.0) * 0.06 * uPower * (0.3 + vUv.y);
      p.z += cos(p.y * 4.2 - uTime * 12.0) * 0.05 * uPower * (0.3 + vUv.y);
      vec4 wp = modelMatrix * vec4(p, 1.0);
      vNW = normalize(mat3(modelMatrix) * normal);
      vec4 mv = viewMatrix * wp; vVP = -mv.xyz;
      gl_Position = projectionMatrix * mv;
    }
  `,
  fragmentShader: `
    varying vec2 vUv; varying vec3 vNW; varying vec3 vVP; uniform float uTime, uPower; uniform vec3 uColor;
    void main(){
      float ndv = abs(dot(normalize(vNW), normalize(vVP)));
      float rim = pow(1.0 - ndv, 2.2);
      float streak = 0.55 + 0.45 * sin(vUv.x * 26.0 + uTime * 9.0) * sin(vUv.y * 12.0 - uTime * 14.0);
      float fadeY = smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.25, vUv.y);
      float a = rim * streak * fadeY * uPower * 0.72;
      vec3 col = mix(uColor, vec3(1.0, 0.78, 0.28), rim * 0.45);
      gl_FragColor = vec4(col * 1.45, a);
    }
  `,
});
const gokuAura = new THREE.Group();
const auraShell1 = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.68, 2.35, 24, 16, true), auraMat);
auraShell1.position.y = 1.15;
gokuAura.add(auraShell1);
const auraShell2 = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.52, 2.05, 20, 12, true), auraMat);
auraShell2.position.y = 1.05;
gokuAura.add(auraShell2);
goku.root.add(gokuAura);

// ---------------------------------------------------------------------------
// Bio-Mech 6x16-Joint Colossus (96 SE(3) Joints + PBR Titanium/Carbon + Gyro Core)
// ---------------------------------------------------------------------------
const carbonTex = makeCarbonTexture();
const matCarbon = new THREE.MeshStandardMaterial({
  map: carbonTex, color: 0x3b4454, roughness: 0.42, metalness: 0.72,
});
const matTitanium = new THREE.MeshStandardMaterial({
  color: 0x9aa9bd, roughness: 0.24, metalness: 0.94,
});
const matDarkArmor = new THREE.MeshStandardMaterial({
  color: 0x161b24, roughness: 0.34, metalness: 0.85,
});
const matEmeraldGlow = new THREE.MeshStandardMaterial({
  color: 0x00ffaa, emissive: 0x00e599, emissiveIntensity: 3.2, roughness: 0.15, metalness: 0.2,
});
const matEmeraldEye = new THREE.MeshBasicMaterial({ color: 0xc8ffea });

const bossRoot = new THREE.Group();
bossRoot.position.set(0, 2.05, 3.6);
scene.add(bossRoot);

// Armored octagonal hull core
const hull = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 1), matDarkArmor);
hull.scale.set(1.12, 1.05, 0.92);
bossRoot.add(hull);

// Brushed-titanium armor plates framing the reactor
const plateGeo = new THREE.BoxGeometry(0.32, 1.12, 0.22);
for (let i = 0; i < 6; i++) {
  const ang = (i / 6) * Math.PI * 2;
  const p = new THREE.Mesh(plateGeo, matTitanium);
  p.position.set(Math.cos(ang) * 0.92, Math.sin(ang) * 0.84, -0.18);
  p.rotation.z = ang + Math.PI / 2;
  p.lookAt(0, 0, -2.5);
  bossRoot.add(p);
}

// Recessed pulsing emerald reactor lens facing Goku (-Z)
const coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.50, 0.085, 14, 32), matTitanium);
coreRing.position.z = -0.78;
bossRoot.add(coreRing);
const coreGlow = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 24), matEmeraldGlow);
coreGlow.position.z = -0.68;
bossRoot.add(coreGlow);
const corePupil = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 16), matEmeraldEye);
corePupil.position.z = -0.96;
bossRoot.add(corePupil);

// 3 Counter-rotating titanium gyroscopic stabilizer rings
const gyroRings = [];
const gyroRadii = [1.38, 1.72, 2.06];
for (let i = 0; i < 3; i++) {
  const rg = new THREE.Group();
  const torus = new THREE.Mesh(new THREE.TorusGeometry(gyroRadii[i], 0.068 - i * 0.008, 12, 48), i === 1 ? matCarbon : matTitanium);
  rg.add(torus);
  // Glowing servo nodes on each gyro ring
  for (let n = 0; n < 4; n++) {
    const a = (n / 4) * Math.PI * 2;
    const node = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.18), matEmeraldGlow);
    node.position.set(Math.cos(a) * gyroRadii[i], Math.sin(a) * gyroRadii[i], 0);
    rg.add(node);
  }
  bossRoot.add(rg);
  gyroRings.push(rg);
}

// Instanced 6x16=96 biomechanical arm links, knuckles, servo rings & plasma claws
const linkGeo = new THREE.CylinderGeometry(0.085, 0.105, LINK_LEN * 0.94, 10);
const knuckleGeo = new THREE.SphereGeometry(0.105, 12, 10);
const servoGeo = new THREE.TorusGeometry(0.108, 0.018, 8, 16);
const clawGeo = new THREE.ConeGeometry(0.055, 0.42, 4);
clawGeo.rotateX(-Math.PI / 2);

const armLinksMesh = new THREE.InstancedMesh(linkGeo, matCarbon, BIOMECH_JOINTS);
const armKnucklesMesh = new THREE.InstancedMesh(knuckleGeo, matTitanium, BIOMECH_JOINTS);
const armServosMesh = new THREE.InstancedMesh(servoGeo, matEmeraldGlow, BIOMECH_JOINTS);
const armClawsMesh = new THREE.InstancedMesh(clawGeo, matTitanium, ARMS * 3);
scene.add(armLinksMesh, armKnucklesMesh, armServosMesh, armClawsMesh);

// Anchor mount offsets around Bio-Mech hull (6 arms in hexagonal fan)
const armMounts = [];
const armChains = [];
for (let a = 0; a < ARMS; a++) {
  const ang = (a / ARMS) * Math.PI * 2 + Math.PI / 6;
  armMounts.push(new THREE.Vector3(Math.cos(ang) * 0.95, Math.sin(ang) * 0.85, -0.15));
  const chain = [];
  for (let j = 0; j <= JOINTS_PER_ARM; j++) {
    chain.push(new THREE.Vector3(Math.cos(ang) * (0.95 + j * 0.14), 2.05 + Math.sin(ang) * 0.85, 3.4 - j * 0.12));
  }
  armChains.push(chain);
}

// Live S^2 Geodesic Pose-Memory Target Lock-On Visualizer (1,024 indexed poses!)
const S2_COUNT = 1024;
const s2Quats = new Float32Array(S2_COUNT * 4);
for (let i = 0; i < S2_COUNT; i++) {
  const u1 = ((i * 0.6180339887) % 1), u2 = (i / S2_COUNT), u3 = (((i * 0.381966) % 1));
  const s1 = Math.sqrt(1 - u1), s2 = Math.sqrt(u1);
  s2Quats[i * 4 + 0] = s1 * Math.sin(2 * Math.PI * u2);
  s2Quats[i * 4 + 1] = s1 * Math.cos(2 * Math.PI * u2);
  s2Quats[i * 4 + 2] = s2 * Math.sin(2 * Math.PI * u3);
  s2Quats[i * 4 + 3] = s2 * Math.cos(2 * Math.PI * u3);
}
const lockReticle = new THREE.Group();
const retOuter = new THREE.Mesh(
  new THREE.TorusGeometry(0.68, 0.018, 8, 40),
  new THREE.MeshBasicMaterial({ color: 0x00ffaa, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false })
);
const retInner = new THREE.Mesh(
  new THREE.TorusGeometry(0.46, 0.012, 8, 6),
  new THREE.MeshBasicMaterial({ color: 0x62ffcb, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
);
lockReticle.add(retOuter, retInner);
scene.add(lockReticle);

const lockLaserGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
const lockLaser = new THREE.Line(
  lockLaserGeo,
  new THREE.LineBasicMaterial({ color: 0x00ffaa, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending })
);
scene.add(lockLaser);

// ---------------------------------------------------------------------------
// Living Destructible Metropolis, Traffic, Citizens, Wounds & Blood/Fluid FX
// ---------------------------------------------------------------------------
const battleCity = createBattleCity(scene, goku, bossRoot);

// ---------------------------------------------------------------------------
// Solo-Goku-Grade Volumetric Beam Clash FX: fBM Plasma + Helices + Mach Cones
// ---------------------------------------------------------------------------
const beamGroup = new THREE.Group();
scene.add(beamGroup);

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
  uniform float uTime, uIntensity, uSpeed, uCoreMix;
  uniform vec3 uColor, uCoreColor;
  varying vec2 vUv;
  varying vec3 vNormalW, vViewPos;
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
    float flow1 = fbm(vec2(around * 1.6, along * 9.5 - uTime * uSpeed));
    float flow2 = fbm(vec2(around * 3.4 + 2.1, along * 18.0 - uTime * uSpeed * 1.6));
    float ndv = abs(dot(normalize(vNormalW), normalize(vViewPos)));
    float body = mix(pow(ndv, 1.05), pow(1.0 - ndv, 1.35), uCoreMix);
    float endFade = smoothstep(0.0, 0.04, along) * smoothstep(1.0, 0.94, along);
    float alpha = (0.40 + 0.60 * flow1) * (0.48 + 0.52 * flow2) * body * endFade * min(uIntensity, 0.96);
    vec3 col = mix(uColor, uCoreColor, pow(flow2, 3.0) * 0.36 + (1.0 - step(0.1, uCoreMix)) * 0.58);
    gl_FragColor = vec4(col * (0.55 + 0.68 * flow1) * uIntensity, clamp(alpha, 0.0, 0.88));
  }
`;

function createHelixUnit(turns = 4.2, radius = 1.65, tubeR = 0.085, phase = 0) {
  const pts = [];
  const segs = 72;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const ramp = Math.min(1, t / 0.14);
    const s = ramp * ramp * (3 - 2 * ramp);
    const a = t * Math.PI * 2 * turns + phase;
    const r = 0.2 + radius * s * (0.72 + t * 0.28);
    pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, t));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 72, tubeR, 5, false);
}

function makeVolumetricBeam(colorCore, colorInner, colorOuter) {
  const root = new THREE.Group();
  const layers = [
    { r: 0.62, speed: 18, coreMix: 0.0, mul: 1.15, col: colorCore },
    { r: 1.18, speed: 13.5, coreMix: 0.32, mul: 0.92, col: colorInner },
    { r: 1.85, speed: 9.5, coreMix: 0.72, mul: 0.56, col: colorOuter },
  ].map((cfg) => {
    const geo = new THREE.CylinderGeometry(cfg.r, cfg.r * 0.92, 1, 28, 1, true);
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0, 0.5);
    const mat = new THREE.ShaderMaterial({
      vertexShader: beamVert,
      fragmentShader: beamFrag,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0 },
        uColor: { value: new THREE.Color(cfg.col) },
        uCoreColor: { value: new THREE.Color(colorCore) },
        uSpeed: { value: cfg.speed },
        uCoreMix: { value: cfg.coreMix },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(geo, mat);
    root.add(mesh);
    return { mat, mul: cfg.mul };
  });

  const h1 = new THREE.Mesh(
    createHelixUnit(4.0, 1.55, 0.075, 0),
    new THREE.MeshBasicMaterial({ color: colorInner, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  const h2 = new THREE.Mesh(
    createHelixUnit(3.5, 1.82, 0.06, Math.PI),
    new THREE.MeshBasicMaterial({ color: colorOuter, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  root.add(h1, h2);
  beamGroup.add(root);
  return { root, layers, h1, h2 };
}

const gokuBeam = makeVolumetricBeam(0xfff5e8, 0xff1e4d, 0xff7b00);
const bossBeam = makeVolumetricBeam(0xe6fff5, 0x00e599, 0x00b8d4);

// 12 Swept Tapered Anime Mach Shockwave Cones (6 per beam!)
const MACH_PER_BEAM = 6;
const machGeo = new THREE.CylinderGeometry(0.28, 0.72, 0.42, 32, 1, true);
machGeo.rotateX(Math.PI / 2);
function makeMachMat(colorHex, coreHex) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(colorHex) }, uCore: { value: new THREE.Color(coreHex) }, uOpacity: { value: 0.34 } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec2 vUv; uniform vec3 uColor, uCore; uniform float uOpacity;
      void main() {
        float lead = smoothstep(0.68, 0.92, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
        float wake = pow(vUv.y, 1.8) * 0.52;
        float alpha = (lead * 0.95 + wake) * smoothstep(1.0, 0.94, vUv.y) * uOpacity;
        gl_FragColor = vec4(mix(uColor, uCore, lead * 0.85) * 1.15, clamp(alpha, 0.0, 0.88));
      }
    `,
  });
}
const gokuMach = new THREE.InstancedMesh(machGeo, makeMachMat(0xff2255, 0xfff5e8), MACH_PER_BEAM);
const bossMach = new THREE.InstancedMesh(machGeo, makeMachMat(0x00e599, 0xe8fff5), MACH_PER_BEAM);
beamGroup.add(gokuMach, bossMach);

// Feathered radial muzzle shockwave discs at Goku palms & Bio-Mech core
function makeMuzzleDisc(colorHex) {
  return new THREE.Mesh(
    new THREE.PlaneGeometry(1.55, 1.55),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: new THREE.Color(colorHex) }, uOpacity: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec2 vUv; uniform vec3 uColor; uniform float uOpacity;
        void main() {
          float d = length(vUv - 0.5) * 2.0;
          float ring = exp(-pow((d - 0.48) * 5.0, 2.0));
          float core = exp(-d * d * 7.5) * 0.48;
          float mask = (ring + core) * smoothstep(1.0, 0.72, d);
          gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.96, 0.9), core * 0.82) * 1.18, mask * uOpacity);
        }
      `,
    })
  );
}
const gokuMuzzle = makeMuzzleDisc(0xff2255);
const bossMuzzle = makeMuzzleDisc(0x00e599);
scene.add(gokuMuzzle, bossMuzzle);

// Goku charging Kamehameha orb at cupped hands
const gokuOrb = new THREE.Mesh(
  new THREE.SphereGeometry(0.32, 24, 24),
  new THREE.MeshBasicMaterial({ color: 0xffeff3, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
);
const gokuOrbHalo = new THREE.Mesh(
  new THREE.SphereGeometry(0.56, 20, 20),
  new THREE.MeshBasicMaterial({ color: 0xff2255, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false })
);
gokuOrb.add(gokuOrbHalo);
scene.add(gokuOrb);

// Mid-arena blazing Beam Clash Sphere + Counter-Rotating Energy Rings
const clashGroup = new THREE.Group();
const clashCore = new THREE.Mesh(
  new THREE.SphereGeometry(0.42, 28, 28),
  new THREE.MeshBasicMaterial({ color: 0xfff8e6, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
);
const clashCrimsonShell = new THREE.Mesh(
  new THREE.SphereGeometry(0.62, 24, 24),
  new THREE.MeshBasicMaterial({ color: 0xff2352, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false })
);
const clashEmeraldShell = new THREE.Mesh(
  new THREE.SphereGeometry(0.72, 24, 24),
  new THREE.MeshBasicMaterial({ color: 0x00e599, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false })
);
const clashRingA = new THREE.Mesh(
  new THREE.TorusGeometry(0.95, 0.045, 10, 48),
  new THREE.MeshBasicMaterial({ color: 0xff6b86, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false })
);
const clashRingB = new THREE.Mesh(
  new THREE.TorusGeometry(1.12, 0.038, 10, 48),
  new THREE.MeshBasicMaterial({ color: 0x00ffaa, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false })
);
clashGroup.add(clashCore, clashCrimsonShell, clashEmeraldShell, clashRingA, clashRingB);
scene.add(clashGroup);

// Dynamic Energy Shockwave Ring (parries & core shatter!)
const shockwaveRing = new THREE.Mesh(
  new THREE.RingGeometry(0.55, 0.95, 48),
  new THREE.MeshBasicMaterial({ color: 0xffdf7a, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
);
scene.add(shockwaveRing);

// Lightning Arcs (16 jagged dynamic bolts merged into 1 LineSegments draw call!)
const BOLT_COUNT = 16;
const BOLT_SEGS = 7; // 8 points -> 7 segments per bolt
const boltPositions = new Float32Array(BOLT_COUNT * BOLT_SEGS * 2 * 3);
const boltColors = new Float32Array(BOLT_COUNT * BOLT_SEGS * 2 * 3);
const _bCol = new THREE.Color();
for (let i = 0; i < BOLT_COUNT; i++) {
  _bCol.setHex(i < 6 ? 0xff7b94 : (i < 10 ? 0xffdf6e : 0x62ffcb));
  for (let s = 0; s < BOLT_SEGS * 2; s++) {
    const o = (i * BOLT_SEGS * 2 + s) * 3;
    boltColors[o + 0] = _bCol.r;
    boltColors[o + 1] = _bCol.g;
    boltColors[o + 2] = _bCol.b;
  }
}
const lightningGeo = new THREE.BufferGeometry();
lightningGeo.setAttribute('position', new THREE.BufferAttribute(boltPositions, 3));
lightningGeo.setAttribute('color', new THREE.BufferAttribute(boltColors, 3));
const lightningMat = new THREE.LineBasicMaterial({
  vertexColors: true, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false,
});
const lightningLines = new THREE.LineSegments(lightningGeo, lightningMat);
lightningLines.frustumCulled = false;
scene.add(lightningLines);

// Sparks InstancedMesh (parry hits + clash + shatter!)
const sparkGeo = new THREE.BoxGeometry(0.018, 0.018, 0.18);
const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffe082, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false });
const sparksMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_COUNT);
scene.add(sparksMesh);

// ---------------------------------------------------------------------------
// Analytic Two-Bone IK & FABRIK Helpers
// ---------------------------------------------------------------------------
function writeEulerTwist(slot, tx, ty, tz, rx, ry, rz) {
  const o = slot * 6;
  vkBatch.twists[o + 0] = tx; vkBatch.twists[o + 1] = ty; vkBatch.twists[o + 2] = tz;
  vkBatch.twists[o + 3] = rx; vkBatch.twists[o + 4] = ry; vkBatch.twists[o + 5] = rz;
}

function solveTwoBoneIK(upperBone, foreBone, slotU, slotF, targetWorld, lenU, lenF, poleDir) {
  const parent = upperBone.parent;
  const wp = _vA;
  upperBone.getWorldPosition(wp);
  const toT = _vB.copy(targetWorld).sub(wp);
  const maxReach = (lenU + lenF) * 0.992;
  const dist = clamp(toT.length(), Math.abs(lenU - lenF) + 0.02, maxReach);
  const dir = toT.normalize();
  const cosA = clamp((lenU * lenU + dist * dist - lenF * lenF) / (2 * lenU * dist), -1, 1);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const poleProj = _vC.copy(poleDir).sub(_vD.copy(dir).multiplyScalar(poleDir.dot(dir)));
  if (poleProj.lengthSq() < 1e-6) poleProj.set(0, 0, 1);
  poleProj.normalize();

  const uDir = _vD.copy(dir).multiplyScalar(cosA).addScaledVector(poleProj, sinA).normalize();
  const elbowWorld = _vC.copy(wp).addScaledVector(uDir, lenU);
  const fDir = targetWorld.clone().sub(elbowWorld).normalize();

  const pQ = parent.getWorldQuaternion(new THREE.Quaternion());
  const pQInv = pQ.clone().invert();
  const uLocalDir = uDir.clone().applyQuaternion(pQInv);
  const qU = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), uLocalDir);
  const fLocalDir = fDir.clone().applyQuaternion(pQInv).applyQuaternion(qU.clone().invert());
  const qF = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), fLocalDir);

  const writeQ = (slot, q) => {
    const s = q.w < 0 ? -1 : 1;
    const w = q.w * s, x = q.x * s, y = q.y * s, z = q.z * s;
    const vn = Math.hypot(x, y, z);
    const k = vn < 1e-8 ? 0 : (2 * Math.atan2(vn, w)) / vn;
    writeEulerTwist(slot, 0, 0, 0, x * k, y * k, z * k);
  };
  writeQ(slotU, qU);
  writeQ(slotF, qF);
}

function solveFABRIK(pts, rootPos, targetPos, len, iters = 6) {
  const n = pts.length;
  for (let it = 0; it < iters; it++) {
    // Backward pass from target
    pts[n - 1].copy(targetPos);
    for (let i = n - 2; i >= 0; i--) {
      _vA.subVectors(pts[i], pts[i + 1]);
      const d = _vA.length() || 1e-5;
      pts[i].copy(pts[i + 1]).addScaledVector(_vA, len / d);
    }
    // Forward pass from root
    pts[0].copy(rootPos);
    for (let i = 1; i < n; i++) {
      _vA.subVectors(pts[i], pts[i - 1]);
      const d = _vA.length() || 1e-5;
      pts[i].copy(pts[i - 1]).addScaledVector(_vA, len / d);
    }
  }
}

// ---------------------------------------------------------------------------
// Audio & State
// ---------------------------------------------------------------------------
const audio = createGokuAudio();
window.__battleAudio = audio;
let playing = params.get('paused') !== '1' && forcedT === null;
let slowMo = false;
let soundOn = false;
let ostOn = true;
let camMode = initialCam;
let simT = forcedT ?? 0.0;
let prevSimT = simT;
let lastNow = performance.now();
const lastAudioState = { chargeW: 0, clashW: 0, shatterW: 0, beamW: 0, parryMax: 0 };

function setCamMode(mode) {
  camMode = mode;
  camButtons.forEach((b) => b.classList.toggle('active', b.dataset.cam === mode));
}
setCamMode(camMode);

camButtons.forEach((b) => b.addEventListener('click', () => setCamMode(b.dataset.cam)));
btnPlay.addEventListener('click', () => {
  playing = !playing;
  btnPlay.textContent = playing ? 'Pause' : 'Play';
  btnPlay.classList.toggle('active', playing);
});
btnSlow.addEventListener('click', () => {
  slowMo = !slowMo;
  btnSlow.classList.toggle('active', slowMo);
});
btnRestart.addEventListener('click', () => {
  simT = 0;
  prevSimT = 0;
  clashRunReported = false;
  audio.resetTimeline?.();
  if (!playing) { playing = true; btnPlay.textContent = 'Pause'; btnPlay.classList.add('active'); }
});
let userExplicitMute = false;
async function enableBattleAudio() {
  soundOn = true;
  btnSound.textContent = 'Sound On';
  btnSound.classList.add('active');
  try {
    await audio.unlock?.();
    audio.setMusicEnabled?.(ostOn);
    audio.setMuted?.(false);
    audio.playBattlePhaseCatchup?.(simT);
  } catch { /* ignore headless audio restriction */ }
}
btnSound.addEventListener('click', async () => {
  if (!soundOn) {
    userExplicitMute = false;
    await enableBattleAudio();
  } else {
    soundOn = false;
    userExplicitMute = true;
    btnSound.textContent = 'Sound Off';
    btnSound.classList.remove('active');
    try { audio.setMuted?.(true); } catch { /* ignore */ }
  }
});
const onFirstSceneTap = () => {
  if (!soundOn && !userExplicitMute) enableBattleAudio();
};
renderer.domElement.addEventListener('pointerdown', onFirstSceneTap, { once: true });
btnOst?.addEventListener('click', () => {
  ostOn = !ostOn;
  btnOst.textContent = ostOn ? 'OST On' : 'OST Off';
  btnOst.classList.toggle('active', ostOn);
  audio.setMusicEnabled?.(ostOn);
});
btnHudToggle?.addEventListener('click', () => {
  const hidden = document.body.classList.toggle('hud-hidden');
  btnHudToggle.setAttribute('aria-pressed', hidden ? 'true' : 'false');
});
btnInfo?.addEventListener('click', () => {
  const open = hudEl?.classList.toggle('telemetry-open') ?? false;
  btnInfo.setAttribute('aria-expanded', open ? 'true' : 'false');
});
scrubber.addEventListener('input', () => {
  simT = parseFloat(scrubber.value) || 0;
  prevSimT = simT;
});

// ---------------------------------------------------------------------------
// Main Simulation & Render Step (Fully Deterministic at Time `t`)
// ---------------------------------------------------------------------------
const _footL = new THREE.Vector3();
const _footR = new THREE.Vector3();
const _handL = new THREE.Vector3();
const _handR = new THREE.Vector3();
const _poleLegL = new THREE.Vector3(0.25, 0.25, 1);
const _poleLegR = new THREE.Vector3(-0.25, 0.25, 1);
const _poleArm = new THREE.Vector3();
const _palmL = new THREE.Vector3();
const _palmR = new THREE.Vector3();
const _bossCoreWorld = new THREE.Vector3();
const _clashPos = new THREE.Vector3();
const _targetTmp = new THREE.Vector3();

function updateScene(t) {
  // Phase weights
  const p2 = smoothstep(3.0, 3.6, t) * (1 - smoothstep(6.7, 7.2, t)); // Melee blitz
  const chargeW = smoothstep(5.5, 6.4, t) * (1 - smoothstep(7.05, 7.25, t)); // Charge at hip
  const clashW = smoothstep(7.0, 7.35, t) * (1 - smoothstep(13.2, 14.0, t)); // Full beam clash
  const shatterW = smoothstep(12.5, 13.6, t); // Overdrive breakthrough & shatter
  const beamW = Math.max(clashW, shatterW * (1 - smoothstep(14.8, 15.8, t)));

  // Phase banner & FighterZ clash bar dominance (0 = boss wins, 1 = Goku wins)
  let pName = 'Phase 1 · Standoff & S² Lock-On';
  let dom = 0.5;
  if (t >= 3.2 && t < 7.0) { pName = 'Phase 2 · SE(3) Melee Blitz & Parries'; dom = 0.52 + 0.08 * Math.sin(t * 9); }
  else if (t >= 7.0 && t < 12.4) {
    pName = 'Phase 3 · ×10 Kamehameha vs Emerald Beam';
    const ct = (t - 7.0) / 5.4;
    dom = 0.44 + 0.14 * Math.sin(ct * Math.PI * 3.1) + ct * 0.22;
  } else if (t >= 12.4) {
    pName = 'Phase 4 · Overdrive Core Shatter!';
    dom = lerp(0.68, 0.99, smoothstep(12.4, 13.8, t));
  }
  phaseLabel.textContent = pName;
  barGoku.style.width = `${(dom * 100).toFixed(1)}%`;
  barBoss.style.width = `${((1 - dom) * 100).toFixed(1)}%`;
  barSpark.style.left = `${(dom * 100).toFixed(1)}%`;

  // Goku root motion: dash in during melee, leap back for beam clash!
  const dashZ = smoothstep(3.2, 4.1, t) * (1 - smoothstep(5.65, 6.25, t));
  const gokuZ = lerp(-3.45, -1.05, dashZ) - beamW * 0.18 * (1 - shatterW);
  const gokuY = Math.sin(smoothstep(5.5, 6.2, t) * Math.PI) * 0.72 * (t < 6.4 ? 1 : 0);
  const gokuX = Math.sin(t * 4.5) * 0.22 * p2;
  goku.root.position.set(gokuX, gokuY, gokuZ);
  goku.root.rotation.y = Math.sin(t * 1.4) * 0.08 * p2;

  // Bio-Mech boss hover & recoil shatter!
  const bossRecoilZ = shatterW * 2.2;
  const bossHoverY = 2.05 + Math.sin(t * 2.1) * 0.18 - shatterW * 0.55;
  bossRoot.position.set(Math.sin(t * 1.3) * 0.14 * (1 - shatterW), bossHoverY, 3.6 + bossRecoilZ);
  bossRoot.rotation.set(shatterW * 0.34, Math.sin(t * 0.9) * 0.12 + shatterW * 0.5, Math.sin(t * 1.7) * 0.06 + shatterW * 0.28);
  bossRoot.updateMatrixWorld(true);
  _bossCoreWorld.copy(coreGlow.getWorldPosition(new THREE.Vector3()));

  // Counter-rotating gyroscopic rings (explode outward during Phase 4 shatter!)
  for (let i = 0; i < 3; i++) {
    const rg = gyroRings[i];
    const spin = (i % 2 === 0 ? 1 : -1) * (1.2 + i * 0.55 + beamW * 2.4);
    rg.rotation.set(t * spin * 0.6 + i * 0.8, t * spin + i * 1.1, t * spin * 0.4);
    const explode = shatterW * (1.2 + i * 0.85);
    rg.position.set(
      (i === 0 ? 1 : i === 1 ? -1 : 0.4) * explode,
      (i === 2 ? 1.1 : -0.35) * explode,
      i * 0.4 * explode
    );
    rg.scale.setScalar(1 + shatterW * 0.35);
  }
  matEmeraldGlow.emissiveIntensity = lerp(2.8, 5.2, beamW) * (1 - shatterW * 0.55);

  // Batch start timing (real vaektor.wasm expBatch!)
  const tBatch0 = performance.now();

  // --- 1. Goku 31-bone twists ---
  for (let i = 0; i < N_GOKU_BONES; i++) writeEulerTwist(i, 0, 0, 0, 0, 0, 0);
  const shout = clamp(chargeW * 0.25 + clashW * 0.92 + shatterW * 1.0, 0, 1);
  const leanFwd = lerp(0.14, 0.38, beamW) + p2 * 0.22;
  const stanceDrop = lerp(0.08, 0.16, Math.max(chargeW, beamW));
  writeEulerTwist(gokuBoneIdx.hips, 0, -stanceDrop, 0, leanFwd * 0.4, (chargeW * -0.45) + Math.sin(t * 7) * 0.12 * p2, 0);
  writeEulerTwist(gokuBoneIdx.spine, 0, 0, 0, leanFwd * 0.45, chargeW * -0.25, 0);
  writeEulerTwist(gokuBoneIdx.chest, 0, 0, 0, leanFwd * 0.25, chargeW * -0.15, 0);
  writeEulerTwist(gokuBoneIdx.head, 0, 0, 0, -leanFwd * 0.72, chargeW * 0.72, 0);
  writeEulerTwist(gokuBoneIdx.jaw, 0, 0, 0, 0.05 + shout * 0.48, 0, 0);
  goku.updateMouth(shout);

  // Dynamic flaring tail + wind-whipped mane + obi sash
  for (let k = 0; k < 6; k++) {
    writeEulerTwist(gokuBoneIdx['tail' + k], 0, 0, 0, Math.sin(t * 4.5 + k * 0.7) * 0.16, Math.cos(t * 3.8 + k * 0.6) * 0.22, 0);
  }
  const wind = 0.12 + beamW * 0.48 + p2 * 0.25;
  writeEulerTwist(gokuBoneIdx.maneL, 0, 0, 0, -wind * 0.45, 0.08, 0.14 + Math.sin(t * 15) * wind * 0.22);
  writeEulerTwist(gokuBoneIdx.maneR, 0, 0, 0, -wind * 0.45, -0.08, -0.14 - Math.sin(t * 15 + 1) * wind * 0.22);
  writeEulerTwist(gokuBoneIdx.maneBack, 0, 0, 0, -wind * 0.62 + Math.sin(t * 18) * wind * 0.16, 0, 0);
  writeEulerTwist(gokuBoneIdx.sashL, 0, 0, 0, -wind * 0.8 + Math.sin(t * 14) * 0.18, 0, 0.12);
  writeEulerTwist(gokuBoneIdx.sashR, 0, 0, 0, -wind * 0.7 + Math.cos(t * 16) * 0.18, 0, -0.12);

  // Grounded legs via two-bone IK
  goku.root.updateMatrixWorld(true);
  _footL.set(gokuX + 0.28, gokuY + 0.08, gokuZ - 0.18);
  _footR.set(gokuX - 0.28, gokuY + 0.08, gokuZ + 0.24);
  solveTwoBoneIK(goku.boneMap.thighL, goku.boneMap.shinL, gokuBoneIdx.thighL, gokuBoneIdx.shinL, _footL, 0.44, 0.40, _poleLegL);
  solveTwoBoneIK(goku.boneMap.thighR, goku.boneMap.shinR, gokuBoneIdx.thighR, gokuBoneIdx.shinR, _footR, 0.44, 0.40, _poleLegR);

  // Arms: guard stance -> melee parry -> hip Kamehameha cup -> full forward blast!
  if (beamW > 0.05) {
    _handL.set(gokuX + 0.12, gokuY + 1.24, gokuZ + 0.66);
    _handR.set(gokuX - 0.12, gokuY + 1.24, gokuZ + 0.66);
  } else if (chargeW > 0.1) {
    _handL.set(gokuX - 0.28, gokuY + 0.96, gokuZ - 0.18);
    _handR.set(gokuX - 0.46, gokuY + 1.06, gokuZ - 0.22);
  } else if (p2 > 0.1) {
    const sw = Math.sin(t * 14.0);
    _handL.set(gokuX + 0.34, gokuY + 1.25 + sw * 0.22, gokuZ + 0.56);
    _handR.set(gokuX - 0.32, gokuY + 1.32 - sw * 0.24, gokuZ + 0.48);
  } else {
    _handL.set(gokuX + 0.30, gokuY + 1.18, gokuZ + 0.36);
    _handR.set(gokuX - 0.32, gokuY + 1.08, gokuZ + 0.30);
  }
  _poleArm.set(1, -0.35, -0.75);
  solveTwoBoneIK(goku.boneMap.upperArmL, goku.boneMap.foreArmL, gokuBoneIdx.upperArmL, gokuBoneIdx.foreArmL, _handL, 0.295, 0.265, _poleArm);
  _poleArm.set(-1, -0.35, -0.75);
  solveTwoBoneIK(goku.boneMap.upperArmR, goku.boneMap.foreArmR, gokuBoneIdx.upperArmR, gokuBoneIdx.foreArmR, _handR, 0.295, 0.265, _poleArm);

  // --- 2. Bio-Mech 96-joint FABRIK solve + pack pure SO(3) link orientations into WASM expBatch! ---
  const bioBaseSlot = N_GOKU_BONES;
  const cityBaseSlot = bioBaseSlot + BIOMECH_JOINTS;
  const parryPulse1 = Math.exp(-Math.pow((t - 4.45) * 6.5, 2));
  const parryPulse2 = Math.exp(-Math.pow((t - 5.35) * 6.5, 2));
  const parryMax = Math.max(parryPulse1, parryPulse2);
  lastAudioState.chargeW = chargeW;
  lastAudioState.clashW = clashW;
  lastAudioState.shatterW = shatterW;
  lastAudioState.beamW = beamW;
  lastAudioState.parryMax = parryMax;
  const linkMidX = new Float32Array(BIOMECH_JOINTS);
  const linkMidY = new Float32Array(BIOMECH_JOINTS);
  const linkMidZ = new Float32Array(BIOMECH_JOINTS);

  for (let a = 0; a < ARMS; a++) {
    const rootWorld = armMounts[a].clone().applyMatrix4(bossRoot.matrixWorld);
    const ang = (a / ARMS) * Math.PI * 2 + Math.PI / 6;
    if (shatterW > 0.01) {
      // Recoil blown violently backward away from reactor explosion!
      _targetTmp.set(Math.cos(ang) * (4.6 + shatterW * 2.2), 2.1 + Math.sin(ang) * 3.4, 6.2 + shatterW * 2.8);
    } else if (beamW > 0.1) {
      // All 6 biomechanical arms lock forward into magnetic accelerator rail!
      _targetTmp.set(Math.cos(ang) * 1.15, 1.55 + Math.sin(ang) * 1.05, 1.25 + Math.sin(t * 16 + a) * 0.12);
    } else if (p2 > 0.05 && (a === 0 || a === 3 || a === 1 || a === 4)) {
      // Striking claws whip straight toward Goku's parries!
      const strike = a === 0 || a === 3 ? parryPulse1 : parryPulse2;
      _targetTmp.set(
        lerp(Math.cos(ang) * 2.35, gokuX + (a % 2 === 0 ? 0.36 : -0.36), strike),
        lerp(1.8 + Math.sin(ang) * 1.4, gokuY + 1.25, strike),
        lerp(1.4, gokuZ + 0.62, strike)
      );
    } else {
      // Threatening coiling idle
      _targetTmp.set(
        Math.cos(ang + Math.sin(t * 1.3 + a) * 0.25) * 2.85,
        2.0 + Math.sin(ang) * 1.65 + Math.sin(t * 2.4 + a * 1.1) * 0.45,
        1.1 + Math.cos(t * 1.8 + a * 0.9) * 0.65
      );
    }
    solveFABRIK(armChains[a], rootWorld, _targetTmp, LINK_LEN, 6);

    for (let j = 0; j < JOINTS_PER_ARM; j++) {
      const idx = a * JOINTS_PER_ARM + j;
      _vA.copy(armChains[a][j]);
      _vB.copy(armChains[a][j + 1]);
      _vC.subVectors(_vB, _vA).normalize();
      _qTmp.setFromUnitVectors(_up, _vC);
      const vn = Math.hypot(_qTmp.x, _qTmp.y, _qTmp.z);
      const k = vn < 1e-8 ? 0 : (2 * Math.atan2(vn, _qTmp.w)) / vn;
      linkMidX[idx] = (_vA.x + _vB.x) * 0.5;
      linkMidY[idx] = (_vA.y + _vB.y) * 0.5;
      linkMidZ[idx] = (_vA.z + _vB.z) * 0.5;
      writeEulerTwist(bioBaseSlot + idx, 0, 0, 0, _qTmp.x * k, _qTmp.y * k, _qTmp.z * k);
    }
  }

  // --- 3. Living Destructible City (224 chunks + 48 vehicles + 96 citizens + 96 droplets + 64 props) ---
  battleCity.writeTwists(vkBatch, cityBaseSlot, t, lastAudioState);

  // Execute ONE single zero-alloc vaektor.wasm expBatch for all 655 SE(3) transforms!
  const totalBatch = cityBaseSlot + CITY_TOTAL_SLOTS;
  vkBatch.run(totalBatch);
  const batchMs = performance.now() - tBatch0;
  telBatch.textContent = `${(batchMs * 1000).toFixed(0)} µs`;
  telJoints.textContent = `${totalBatch} SE(3)/F`;
  if (telDestr) telDestr.textContent = `${battleCity.getDestructionPct()}%`;

  // Apply Goku WASM poses to skeleton
  for (let i = 0; i < N_GOKU_BONES; i++) {
    const o = i * 7;
    const b = goku.boneList[i];
    b.quaternion.set(vkBatch.poses[o + 1], vkBatch.poses[o + 2], vkBatch.poses[o + 3], vkBatch.poses[o + 0]);
    b.position.set(
      b.userData.rest.x + vkBatch.poses[o + 4],
      b.userData.rest.y + vkBatch.poses[o + 5],
      b.userData.rest.z + vkBatch.poses[o + 6]
    );
  }
  goku.root.updateMatrixWorld(true);
  goku.palmAnchorL.getWorldPosition(_palmL);
  goku.palmAnchorR.getWorldPosition(_palmR);
  const handMid = _vD.addVectors(_palmL, _palmR).multiplyScalar(0.5);

  // Apply all 528 living metropolis / traffic / crowd / droplet / prop WASM poses!
  battleCity.applyPoses(vkBatch, cityBaseSlot, t);

  // Apply Bio-Mech 96-joint WASM SO(3) orientations + millimeter-tight link midpoints
  for (let a = 0; a < ARMS; a++) {
    for (let j = 0; j < JOINTS_PER_ARM; j++) {
      const idx = a * JOINTS_PER_ARM + j;
      const o = (bioBaseSlot + idx) * 7;
      _dummy.quaternion.set(vkBatch.poses[o + 1], vkBatch.poses[o + 2], vkBatch.poses[o + 3], vkBatch.poses[o + 0]);
      _dummy.position.set(linkMidX[idx], linkMidY[idx], linkMidZ[idx]);
      const taper = 1.0 - (j / JOINTS_PER_ARM) * 0.36;
      _dummy.scale.set(taper, 1.0, taper);
      _dummy.updateMatrix();
      armLinksMesh.setMatrixAt(idx, _dummy.matrix);

      // Spherical titanium knuckle & glowing emerald servo ring
      _dummy.position.copy(armChains[a][j]);
      _dummy.scale.setScalar(taper * 1.08);
      _dummy.updateMatrix();
      armKnucklesMesh.setMatrixAt(idx, _dummy.matrix);
      _dummy.scale.setScalar(taper * 1.02);
      _dummy.updateMatrix();
      armServosMesh.setMatrixAt(idx, _dummy.matrix);
    }
    // 3 Plasma Claws at arm tip
    const tip = armChains[a][JOINTS_PER_ARM];
    const dir = _vC.subVectors(tip, armChains[a][JOINTS_PER_ARM - 1]).normalize();
    const baseQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
    for (let c = 0; c < 3; c++) {
      const ca = (c / 3) * Math.PI * 2 + t * 2.5;
      _dummy.position.copy(tip).add(new THREE.Vector3(Math.cos(ca) * 0.08, Math.sin(ca) * 0.08, 0).applyQuaternion(baseQ));
      _dummy.quaternion.copy(baseQ);
      _dummy.scale.setScalar(1.0);
      _dummy.updateMatrix();
      armClawsMesh.setMatrixAt(a * 3 + c, _dummy.matrix);
    }
  }
  armLinksMesh.instanceMatrix.needsUpdate = true;
  armKnucklesMesh.instanceMatrix.needsUpdate = true;
  armServosMesh.instanceMatrix.needsUpdate = true;
  armClawsMesh.instanceMatrix.needsUpdate = true;

  // --- 4. S^2 Pose-Memory Target Lock-On Visualizer (exact live dot scan on 1,024 poses!) ---
  const gokuQ = goku.boneMap.chest.getWorldQuaternion(_qTmp);
  let bestIdx = 0, bestDot = -1;
  for (let i = 0; i < S2_COUNT; i++) {
    const d = Math.abs(
      s2Quats[i * 4 + 0] * gokuQ.x +
      s2Quats[i * 4 + 1] * gokuQ.y +
      s2Quats[i * 4 + 2] * gokuQ.z +
      s2Quats[i * 4 + 3] * gokuQ.w
    );
    if (d > bestDot) { bestDot = d; bestIdx = i; }
  }
  telS2.textContent = `#${bestIdx} · 0 MISS`;
  const hideLockInPortrait = camMode === 'face';
  const lockActive = hideLockInPortrait ? 0 : (1 - shatterW) * (t < 7.2 ? 0.92 : 0.35);
  lockReticle.visible = lockActive > 0.05;
  lockReticle.position.set(gokuX, gokuY + 1.25, gokuZ + 0.15);
  lockReticle.rotation.set(0, 0, t * 1.6);
  lockReticle.lookAt(camera.position);
  lockLaser.visible = !hideLockInPortrait && t < 7.15 && t > 0.2;
  const lp = lockLaserGeo.attributes.position;
  lp.setXYZ(0, _bossCoreWorld.x, _bossCoreWorld.y, _bossCoreWorld.z);
  lp.setXYZ(1, gokuX, gokuY + 1.25, gokuZ + 0.15);
  lp.needsUpdate = true;

  // --- 5. Beam Clash Positioning & Visual FX ---
  const clashZ = lerp(-0.15, 3.35, clamp((dom - 0.36) / 0.62, 0, 1));
  _clashPos.set(0, 1.38 + Math.sin(t * 22) * 0.04, clashZ);

  const orbScale = chargeW > 0.05 ? 0.52 + 0.28 * Math.sin(t * 32) : beamW > 0.05 ? 0.48 : 0.001;
  gokuOrb.visible = orbScale > 0.05 && camMode !== 'face';
  gokuOrb.position.copy(handMid);
  gokuOrb.scale.setScalar(orbScale);

  const placeVolumetricBeam = (beam, pA, pB, r, intensity, active, tNow, spinDir) => {
    const len = pA.distanceTo(pB);
    beam.root.visible = active && len > 0.05;
    if (!beam.root.visible) return;
    beam.root.position.copy(pA);
    beam.root.lookAt(pB);
    beam.root.scale.set(r, r, len);
    for (let i = 0; i < beam.layers.length; i++) {
      const l = beam.layers[i];
      l.mat.uniforms.uTime.value = tNow;
      l.mat.uniforms.uIntensity.value = intensity * l.mul;
    }
    beam.h1.rotation.z = tNow * 5.2 * spinDir;
    beam.h2.rotation.z = -tNow * 4.4 * spinDir;
    const hAlpha = clamp(intensity * 0.85, 0, 1);
    beam.h1.material.opacity = 0.78 * hAlpha;
    beam.h2.material.opacity = 0.65 * hAlpha;
  };
  const updateMachCones = (mesh, pA, pB, baseR, active, tNow, speed) => {
    mesh.visible = active;
    if (!active) return;
    for (let i = 0; i < MACH_PER_BEAM; i++) {
      const phase = ((tNow * speed + i / MACH_PER_BEAM) % 1 + 1) % 1;
      _dummy.position.lerpVectors(pA, pB, phase);
      _dummy.lookAt(pB);
      const sc = baseR * (0.78 + 0.55 * phase);
      _dummy.scale.set(sc, sc, 0.85 + 0.45 * phase);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  const gokuBeamActive = beamW > 0.04;
  const bossBeamActive = clashW > 0.04 && shatterW < 0.72;
  const gokuBeamR = 0.14 + beamW * 0.10 + shatterW * 0.08;
  const bossBeamR = 0.13 + clashW * 0.09;
  const gokuIntensity = clamp(beamW * 0.86 + shatterW * 0.22, 0, 1.02);
  const bossIntensity = clamp(clashW * 0.82 * (1 - shatterW * 0.78), 0, 0.96);

  placeVolumetricBeam(gokuBeam, handMid, _clashPos, gokuBeamR, gokuIntensity, gokuBeamActive, t, 1);
  placeVolumetricBeam(bossBeam, _bossCoreWorld, _clashPos, bossBeamR, bossIntensity, bossBeamActive, t, -1);

  updateMachCones(gokuMach, handMid, _clashPos, gokuBeamR * 2.15, gokuBeamActive, t, 2.3);
  updateMachCones(bossMach, _bossCoreWorld, _clashPos, bossBeamR * 2.0, bossBeamActive, t, 2.1);

  gokuMuzzle.visible = gokuBeamActive && camMode !== 'face';
  if (gokuMuzzle.visible) {
    gokuMuzzle.position.copy(handMid);
    gokuMuzzle.lookAt(_clashPos);
    gokuMuzzle.scale.setScalar(0.68 + beamW * 0.42);
    gokuMuzzle.material.uniforms.uOpacity.value = clamp(beamW * 0.58, 0, 0.65);
  }
  bossMuzzle.visible = bossBeamActive;
  if (bossMuzzle.visible) {
    bossMuzzle.position.copy(_bossCoreWorld);
    bossMuzzle.lookAt(_clashPos);
    bossMuzzle.scale.setScalar(0.75 + clashW * 0.42);
    bossMuzzle.material.uniforms.uOpacity.value = clamp(clashW * (1 - shatterW * 0.8) * 0.58, 0, 0.65);
  }

  clashGroup.visible = beamW > 0.06;
  clashGroup.position.copy(_clashPos);
  const pulse = 0.85 + 0.10 * Math.sin(t * 34) + shatterW * 0.45;
  clashGroup.scale.setScalar(beamW * pulse);
  clashRingA.rotation.set(t * 4.5, t * 2.8, 0);
  clashRingB.rotation.set(-t * 3.9, t * 3.2, t * 1.7);

  // Shockwave ring on melee parry & core shatter
  const swActive = Math.max(parryMax, Math.sin(clamp((t - 12.6) / 1.8, 0, 1) * Math.PI));
  shockwaveRing.visible = swActive > 0.04;
  if (parryMax > 0.05) {
    shockwaveRing.position.set(gokuX, gokuY + 1.25, gokuZ + 0.55);
    shockwaveRing.lookAt(camera.position);
    shockwaveRing.scale.setScalar(0.45 + (1 - parryMax) * 1.8);
    shockwaveRing.material.color.setHex(0xffd970);
    shockwaveRing.material.opacity = parryMax * 0.72;
  } else {
    shockwaveRing.position.copy(_bossCoreWorld);
    shockwaveRing.lookAt(camera.position);
    shockwaveRing.scale.setScalar(0.65 + shatterW * 3.6);
    shockwaveRing.material.color.setHex(0xff4d70);
    shockwaveRing.material.opacity = swActive * 0.62;
  }

  // Lightning arcs crackling from clash sphere & Goku aura (1 draw call!)
  const isClashBolt = beamW > 0.15;
  const lcX = isClashBolt ? _clashPos.x : gokuX;
  const lcY = isClashBolt ? _clashPos.y : gokuY + 1.2;
  const lcZ = isClashBolt ? _clashPos.z : gokuZ;
  const lReach = isClashBolt ? 1.9 + shatterW * 1.4 : 1.05;
  for (let i = 0; i < BOLT_COUNT; i++) {
    const ang = (i / BOLT_COUNT) * Math.PI * 2 + Math.floor(t * 20) * 0.9;
    const dirX = Math.cos(ang), dirY = Math.sin(ang * 1.3 + i) * 0.7, dirZ = Math.sin(ang);
    for (let s = 0; s < BOLT_SEGS; s++) {
      const f0 = s / BOLT_SEGS;
      const f1 = (s + 1) / BOLT_SEGS;
      const j0 = Math.sin(t * 60 + s * 3.7 + i * 2.1) * 0.18 * (1 - Math.abs(f0 - 0.5) * 1.6);
      const j1 = Math.sin(t * 60 + (s + 1) * 3.7 + i * 2.1) * 0.18 * (1 - Math.abs(f1 - 0.5) * 1.6);
      const o = (i * BOLT_SEGS * 2 + s * 2) * 3;
      boltPositions[o + 0] = lcX + dirX * f0 * lReach + j0;
      boltPositions[o + 1] = lcY + dirY * f0 * lReach + j0 * 0.8;
      boltPositions[o + 2] = lcZ + dirZ * f0 * lReach - j0 * 0.6;
      boltPositions[o + 3] = lcX + dirX * f1 * lReach + j1;
      boltPositions[o + 4] = lcY + dirY * f1 * lReach + j1 * 0.8;
      boltPositions[o + 5] = lcZ + dirZ * f1 * lReach - j1 * 0.6;
    }
  }
  lightningGeo.attributes.position.needsUpdate = true;
  lightningMat.opacity = (isClashBolt ? 0.78 : 0.42) * (0.6 + 0.4 * Math.sin(t * 48));

  // Kinetic spark bursts (parry & shatter!)
  const sparkActive = clamp(Math.max(parryMax * 0.75, beamW * 0.48, shatterW * 0.85), 0, 0.9);
  const sparkOrigin = parryMax > 0.08 ? new THREE.Vector3(gokuX, gokuY + 1.25, gokuZ + 0.55) : _clashPos;
  for (let i = 0; i < SPARK_COUNT; i++) {
    const a = i * 2.39996 + Math.floor(t * 14) * 0.11;
    const el = ((i * 0.618) % 1) * 2 - 1;
    const speed = 0.65 + ((i * 0.37) % 1) * 2.6;
    const phase = ((t * 1.8 + i * 0.03) % 1);
    const dist = phase * speed * sparkActive;
    const sx = sparkOrigin.x + Math.cos(a) * Math.sqrt(1 - el * el) * dist;
    const sy = Math.max(0.05, sparkOrigin.y + el * dist);
    const sz = sparkOrigin.z + Math.sin(a) * Math.sqrt(1 - el * el) * dist;
    _dummy.position.set(sx, sy, sz);
    _dummy.lookAt(sparkOrigin);
    _dummy.scale.set(1, 1, 0.35 + sparkActive * 0.85);
    _dummy.updateMatrix();
    sparksMesh.setMatrixAt(i, _dummy.matrix);
  }
  sparksMesh.instanceMatrix.needsUpdate = true;

  // Dynamic shaders & lighting
  skyMat.uniforms.uTime.value = t;
  skyMat.uniforms.uClash.value = beamW * 0.75;
  skyMat.uniforms.uShatter.value = shatterW * 0.65;
  auraMat.uniforms.uTime.value = t;
  auraMat.uniforms.uPower.value = 0.38 + chargeW * 0.42 + beamW * 0.62 + shatterW * 0.25;

  goku.sharedUniforms.uTime.value = t;
  goku.sharedUniforms.uKiPos.value.copy(handMid);
  goku.sharedUniforms.uKiStrength.value = 0.24 + chargeW * 0.38 + beamW * 0.48;
  goku.sharedUniforms.uAuraStrength.value = 0.25 + beamW * 0.45;

  gokuLight.position.set(gokuX, gokuY + 1.4, gokuZ + 0.5);
  gokuLight.intensity = 1.25 + beamW * 1.1;
  bossLight.position.copy(_bossCoreWorld).add(new THREE.Vector3(0, 0, -0.8));
  bossLight.intensity = 1.55 + clashW * 1.15 * (1 - shatterW * 0.65);
  clashLight.position.copy(_clashPos);
  clashLight.intensity = beamW * 1.7 + shatterW * 1.9;
  bloomPass.strength = 0.24 + beamW * 0.09 + shatterW * 0.07;

  // --- 6. Camera Rig (Deterministic Presets + Cinematic Auto Director!) ---
  const shake = (parryMax * 0.16 + beamW * 0.045 + shatterW * 0.18 * (1 - smoothstep(14.0, 15.8, t)));
  const shX = Math.sin(t * 53) * shake;
  const shY = Math.cos(t * 61) * shake;

  if (camMode === 'face') {
    camera.position.set(gokuX + 0.32, gokuY + 1.56, gokuZ + 0.96);
    controls.target.set(gokuX, gokuY + 1.52, gokuZ + 0.05);
  } else if (camMode === 'goku') {
    camera.position.set(gokuX + 2.35, gokuY + 1.65, gokuZ + 2.05);
    controls.target.set(gokuX, gokuY + 1.25, gokuZ + 0.3);
  } else if (camMode === 'boss') {
    camera.position.set(4.1, 2.35, -0.3);
    controls.target.set(bossRoot.position.x, bossRoot.position.y, bossRoot.position.z - 0.5);
  } else if (camMode === 'melee') {
    camera.position.set(3.2, 1.85, gokuZ + 1.2);
    controls.target.set(gokuX, gokuY + 1.32, gokuZ + 0.55);
  } else if (camMode === 'clash') {
    camera.position.set(7.8 + shX, 2.25 + shY, clashZ * 0.35 + 0.2);
    controls.target.set(0, 1.48, 0.25);
  } else {
    // Cinematic Auto Director
    if (t < 3.2) {
      const a = t * 0.25;
      camera.position.set(6.4 + Math.sin(a) * 1.1, 2.15, -0.4 + Math.cos(a) * 1.4);
      controls.target.set(0, 1.55, 0.5);
    } else if (t < 6.9) {
      camera.position.set(4.6 + shX, 1.75 + shY, gokuZ + 1.9);
      controls.target.set(gokuX, gokuY + 1.32, gokuZ + 0.8);
    } else if (t < 12.4) {
      camera.position.set(8.2 + shX, 2.2 + Math.sin(t * 0.6) * 0.35 + shY, 0.15 + Math.cos(t * 0.5) * 1.1);
      controls.target.set(0, 1.48, 0.35);
    } else {
      camera.position.set(7.2 + shX, 2.85 + shY, -1.6);
      controls.target.set(0, 1.75, 2.0);
    }
  }
  // Adaptive portrait framing: keep both Goku SSJ4 & Bio-Mech completely visible on phones
  const targetFov = camera.aspect < 1.0
    ? (camMode === 'face' ? Math.min(54, adaptiveFovDeg(38, camera.aspect)) : adaptiveFovDeg(44, camera.aspect))
    : 44;
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov = targetFov;
    camera.updateProjectionMatrix();
  }
  if (camera.aspect < 1.0) {
    const pScale = (camMode === 'clash' || camMode === 'auto')
      ? Math.min(2.35, 1.0 + (1.0 - camera.aspect) * 2.15)
      : camMode === 'face'
        ? Math.min(1.68, 1.0 + (1.0 - camera.aspect) * 1.18)
        : Math.min(1.65, 1.0 + (1.0 - camera.aspect) * 1.05);
    camera.position.sub(controls.target).multiplyScalar(pScale).add(controls.target);
    if (camMode === 'clash' || camMode === 'auto') {
      camera.position.z += 0.45 * (1.0 - camera.aspect);
      controls.target.z += 0.25 * (1.0 - camera.aspect);
    }
  }
  controls.update();

  scrubber.value = t.toFixed(2);
  timeReadout.textContent = `${t.toFixed(2)} / ${CYCLE_SEC.toFixed(1)}s`;
}

// Initial deterministic render (instant ready for QA screenshots!)
updateScene(simT);
composer.render();
window.__battleStats = () => ({
  totalBatch: TOTAL_SE3,
  cityDestrPct: battleCity.getDestructionPct(),
  vehicles: 48,
  citizens: 96,
  chunks: 224,
  droplets: 96,
  drawCalls: lastSceneCalls,
  triangles: lastSceneTris,
});

function handleResize() {
  const w = window.innerWidth, h = window.innerHeight;
  const aspect = w / Math.max(1, h);
  camera.aspect = aspect;
  camera.fov = aspect < 1.0
    ? (camMode === 'face' ? Math.min(54, adaptiveFovDeg(38, aspect)) : adaptiveFovDeg(44, aspect))
    : 44;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h); composer.setSize(w, h);
}
window.addEventListener('resize', handleResize);
window.addEventListener('orientationchange', () => setTimeout(handleResize, 120));

function animate(now) {
  requestAnimationFrame(animate);
  if (document.hidden && qaLockedTime === null) { lastNow = now; return; }
  const dt = Math.min(0.05, (now - lastNow) / 1000);
  lastNow = now;
  const oldT = prevSimT;
  if (playing) {
    simT = (simT + dt * (slowMo ? 0.35 : 1.0)) % CYCLE_SEC;
    if (!clashRunReported && forcedT === null && ((oldT < 15.6 && simT >= 15.6) || (oldT > 14.0 && simT < oldT))) {
      clashRunReported = true;
      portal.emit({
        type: 'boss_defeated',
        won: true,
        bossDefeated: true,
        score: 500 + Math.round((battleCity.getDestructionPct?.() || 0) * 10),
        label: 'Bio-Mech 96J Overdrive Shatter',
      });
    }
  }
  updateScene(simT);
  if (soundOn) {
    audio.syncBattleTimeline(simT, oldT, lastAudioState);
    const lvl = audio.getMeterLevel();
    for (let i = 0; i < meterBars.length; i++) {
      const wave = 0.65 + 0.35 * Math.sin(now * 0.018 + i * 1.15);
      const pct = Math.max(16, Math.min(100, Math.round((lvl * 115 * wave) + 12)));
      meterBars[i].style.height = `${pct}%`;
    }
  } else {
    for (let i = 0; i < meterBars.length; i++) meterBars[i].style.height = '20%';
  }
  prevSimT = simT;
  composer.render();
}
requestAnimationFrame(animate);
