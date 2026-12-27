// Echoes of Mana · VÆKTOR Action RPG — main loop, HD-2D post-FX, camera, input, HUD & QA handle.
import * as THREE from '../vendor/three.module.js';
import { EffectComposer } from '../vendor/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from '../vendor/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from '../vendor/jsm/postprocessing/OutputPass.js';
import { initSE3, getBackend, getWasmBytes, getBatchCount, resetBatchCount } from './se3.mjs';
import { createManaAudio } from './audio.mjs';
import { buildManaWorld, getZoneName } from './world.mjs';
import { createManaFX } from './fx.mjs';
import { createRingMenu, RING_ITEMS } from './ring-menu.mjs';
import { createCombatSystem, WEAPONS } from './combat.mjs';

const params = new URLSearchParams(location.search);
const sceneParam = params.get('scene') || '';
const hudHidden = params.get('hud') === '0';
const initSss = params.get('sss') !== '0';
const initHb = params.get('hitboxes') === '1';

const canvas = document.getElementById('gameCanvas');
const popupLayer = document.getElementById('popupLayer');
const $ = (id) => document.getElementById(id);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const isCoarse = matchMedia('(pointer: coarse)').matches;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isCoarse ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#8ecbc2');

const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.3, 220);

// Sunlit Hiroo Isono Golden-Hour Lighting
const hemi = new THREE.HemisphereLight('#d9f5ff', '#4b7346', 1.15);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff0c4', 1.65);
sun.position.set(22, 34, 16);
scene.add(sun);

// HD-2D Post-Processing: Render + Subtle Bloom + Warm Sunlit ACES + Tilt-Shift Vignette
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.24, 0.48, 0.88
);
composer.addPass(bloom);

const hd2dPass = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null },
    uWarmth: { value: 0.08 },
    uVignette: { value: 0.24 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uWarmth;
    uniform float uVignette;
    varying vec2 vUv;
    void main() {
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      // Subtle golden sunlit vibrance
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(lum), col, 1.10);
      col *= vec3(1.0 + uWarmth * 0.5, 1.0 + uWarmth * 0.12, 1.0 - uWarmth * 0.22);
      vec2 d = vUv - 0.5;
      float vig = 1.0 - dot(d, d) * uVignette * 2.2;
      col *= clamp(vig, 0.72, 1.0);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
});
composer.addPass(hd2dPass);
composer.addPass(new OutputPass());

await initSE3('./vaektor.wasm');
const audio = createManaAudio('./assets/levier-ia/');
const world = buildManaWorld(scene, './assets/levier-ia/');
const fx = createManaFX(scene, popupLayer);
const ring = createRingMenu(scene);
const combat = createCombatSystem(scene, world, fx, audio, './assets/levier-ia/');

// State
const state = {
  started: Boolean(sceneParam),
  sss: initSss,
  hitboxes: initHb,
  hud: !hudHidden,
  fps: 60,
  lastZone: '',
  toastT: 0,
  fpsFrames: 0,
  fpsT: 0,
  camPos: new THREE.Vector3(0, 8.5, 32),
  camLook: new THREE.Vector3(0, 1.8, 18),
  time: 0,
};

world.setSSS(state.sss);
combat.setSSS(state.sss);
combat.setHitboxes(state.hitboxes);

function showToast(text, dur = 2.6) {
  const el = $('toast');
  if (!el) return;
  el.textContent = text;
  el.classList.add('show');
  state.toastT = dur;
}

combat.setCallbacks({
  message: (msg) => showToast(msg, 2.8),
  victory: () => {
    const v = $('victoryOverlay');
    if (v) v.classList.add('open');
  },
});

if (sceneParam === 'meadow') {
  combat.teleportZone('meadow');
} else if (sceneParam === 'ruins') {
  combat.teleportZone('ruins');
} else if (sceneParam === 'boss') {
  combat.teleportZone('boss');
} else if (sceneParam === 'ring') {
  combat.teleportZone('ruins');
  ring.open(true);
  updateRingLabel();
}

function applyUIState() {
  document.body.classList.toggle('hud-off', !state.hud);
  document.body.classList.toggle('on-title', !state.started);
  $('titleScreen').classList.toggle('hidden', state.started);
  $('btnSss').classList.toggle('on', state.sss);
  $('btnHb').classList.toggle('on', state.hitboxes);
  $('btnSound').classList.toggle('on', audio.isEnabled());
}
applyUIState();

function updateRingLabel() {
  const bar = $('ringInfo');
  if (!bar) return;
  if (!ring.isOpen()) {
    bar.classList.remove('open');
    return;
  }
  const it = ring.getSelected();
  $('ringName').textContent = it.label;
  $('ringSub').textContent = it.item ? `${it.sub} · x${it.item === 'candy' ? combat.hero.candy : combat.hero.walnut}` : it.sub;
  bar.classList.add('open');
}

function startGame() {
  audio.unlock();
  state.started = true;
  applyUIState();
  showToast('Prairie de Levier', 2.4);
}
$('btnStart').addEventListener('click', startGame);
$('btnRestart')?.addEventListener('click', () => {
  combat.restart();
  $('victoryOverlay')?.classList.remove('open');
  showToast('Nouvelle aventure !');
});

// Utility buttons
$('btnSss').addEventListener('click', () => {
  state.sss = !state.sss;
  world.setSSS(state.sss);
  combat.setSSS(state.sss);
  applyUIState();
});
$('btnHb').addEventListener('click', () => {
  state.hitboxes = !state.hitboxes;
  combat.setHitboxes(state.hitboxes);
  applyUIState();
});
$('btnSound').addEventListener('click', () => {
  audio.unlock();
  audio.setEnabled(!audio.isEnabled());
  applyUIState();
});
$('btnRing').addEventListener('click', () => {
  audio.unlock();
  if (!state.started) startGame();
  const next = !ring.isOpen();
  ring.open(next);
  if (next) audio.sfxRingOpen();
  updateRingLabel();
});
$('btnHud').addEventListener('click', () => {
  state.hud = !state.hud;
  applyUIState();
});

// Ring bar click controls (great on mobile!)
$('ringPrev').addEventListener('click', () => { ring.step(-1); audio.sfxRingMove(); updateRingLabel(); });
$('ringNext').addEventListener('click', () => { ring.step(1); audio.sfxRingMove(); updateRingLabel(); });
$('ringCast').addEventListener('click', () => {
  const it = ring.getSelected();
  if (combat.castSpell(it.id, camera)) {
    audio.sfxRingSelect();
    ring.open(false);
    updateRingLabel();
  }
});

// Keyboard + Virtual Touch Input
const keys = {};
let atkHoldBtn = false;
let dodgeQueued = false;
let joyX = 0, joyY = 0;

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (!state.started && (e.code === 'Enter' || e.code === 'Space')) {
    startGame();
    return;
  }
  audio.unlock();
  if (ring.isOpen()) {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') { ring.step(-1); audio.sfxRingMove(); updateRingLabel(); }
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') { ring.step(1); audio.sfxRingMove(); updateRingLabel(); }
    else if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyJ') {
      const it = ring.getSelected();
      combat.castSpell(it.id, camera);
      audio.sfxRingSelect();
      ring.open(false);
      updateRingLabel();
    } else if (e.code === 'Escape' || e.code === 'Tab' || e.code === 'KeyK') {
      ring.open(false);
      updateRingLabel();
    }
    return;
  }
  if (e.code === 'Tab' || e.code === 'KeyQ') { ring.open(true); audio.sfxRingOpen(); updateRingLabel(); }
  else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyK') { dodgeQueued = true; }
  else if (e.code === 'KeyE') { combat.interact(camera); }
  else if (e.code === 'KeyH') { state.hitboxes = !state.hitboxes; combat.setHitboxes(state.hitboxes); applyUIState(); }
  else if (e.code === 'KeyR' && combat.isGameOver()) { combat.restart(); }
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (!ring.isOpen() && (e.code === 'Space' || e.code === 'KeyJ') && !combat.hero.charging && state.started) {
    combat.performAttack(camera);
  }
});

// Mobile Virtual Joystick
const joyZone = $('joyZone');
const joyKnob = $('joyKnob');
let joyId = null;
let joyCx = 0, joyCy = 0;
joyZone?.addEventListener('pointerdown', (e) => {
  audio.unlock();
  joyId = e.pointerId;
  joyZone.setPointerCapture(joyId);
  const r = joyZone.getBoundingClientRect();
  joyCx = r.left + r.width * 0.5;
  joyCy = r.top + r.height * 0.5;
  moveJoy(e.clientX, e.clientY);
});
function moveJoy(cx, cy) {
  const dx = cx - joyCx, dy = cy - joyCy;
  const maxR = 40;
  const d = Math.hypot(dx, dy);
  const cl = Math.min(d, maxR);
  const nx = d > 0 ? dx / d : 0;
  const ny = d > 0 ? dy / d : 0;
  joyX = nx * (cl / maxR);
  joyY = ny * (cl / maxR);
  if (joyKnob) joyKnob.style.transform = `translate(${nx * cl}px, ${ny * cl}px)`;
}
joyZone?.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) moveJoy(e.clientX, e.clientY); });
const endJoy = (e) => {
  if (e.pointerId === joyId) {
    joyId = null; joyX = 0; joyY = 0;
    if (joyKnob) joyKnob.style.transform = 'translate(0, 0)';
  }
};
joyZone?.addEventListener('pointerup', endJoy);
joyZone?.addEventListener('pointercancel', endJoy);

$('mAtk')?.addEventListener('pointerdown', (e) => { e.preventDefault(); audio.unlock(); atkHoldBtn = true; });
$('mAtk')?.addEventListener('pointerup', () => {
  if (atkHoldBtn && !combat.hero.charging && !ring.isOpen()) combat.performAttack(camera);
  atkHoldBtn = false;
});
$('mAtk')?.addEventListener('pointercancel', () => { atkHoldBtn = false; });
$('mDodge')?.addEventListener('pointerdown', (e) => { e.preventDefault(); audio.unlock(); dodgeQueued = true; });
$('mRing')?.addEventListener('pointerdown', (e) => {
  e.preventDefault(); audio.unlock();
  ring.open(!ring.isOpen());
  if (ring.isOpen()) audio.sfxRingOpen();
  updateRingLabel();
});
$('mUse')?.addEventListener('pointerdown', (e) => { e.preventDefault(); audio.unlock(); combat.interact(camera); });

// Resize handler
window.addEventListener('resize', () => {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloom.resolution.set(w, h);
});

// HUD Updater
function updateHUD() {
  const h = combat.hero, m = combat.mage;
  $('heroHpFill').style.width = `${(h.hp / h.maxHp) * 100}%`;
  $('heroHpTxt').textContent = `${h.hp}/${h.maxHp}`;
  $('heroMpFill').style.width = `${(h.mp / h.maxMp) * 100}%`;
  $('heroMpTxt').textContent = `${h.mp}`;
  $('heroLv').textContent = `Lv.${h.lv}`;
  $('heroWpn').textContent = `${WEAPONS[h.weaponIdx].icon} ${WEAPONS[h.weaponIdx].name}`;
  const stFill = $('staminaFill');
  stFill.style.width = `${h.stamina}%`;
  stFill.classList.toggle('ready', h.stamina >= 99);
  stFill.classList.toggle('charge', h.chargeTier >= 1);
  $('staminaTxt').textContent = h.chargeTier > 0 ? `CH.${h.chargeTier}` : `${Math.round(h.stamina)}%`;

  $('mageHpFill').style.width = `${(m.hp / m.maxHp) * 100}%`;
  $('mageHpTxt').textContent = `${m.hp}/${m.maxHp}`;
  $('mageMpFill').style.width = `${(m.mp / m.maxMp) * 100}%`;
  $('mageMpTxt').textContent = `${Math.floor(m.mp)}`;

  const prompt = combat.getPrompt();
  const prEl = $('interactPrompt');
  if (prompt) { prEl.textContent = prompt; prEl.classList.add('show'); }
  else prEl.classList.remove('show');

  // Boss HP Bar
  const showBoss = combat.boss && combat.boss.alive && h.z < -10.5;
  $('bossBar').classList.toggle('show', showBoss);
  document.body.classList.toggle('boss-active', showBoss);
  if (showBoss) {
    $('bossHpFill').style.width = `${Math.max(0, (combat.boss.hp / combat.boss.maxHp) * 100)}%`;
  }

  // Telemetry pill
  $('telPill').textContent = `${Math.round(state.fps)} FPS · ${getBackend().toUpperCase()} · ${getBatchCount()} SE(3)/F`;
}

// Public QA / Automation API
window.__mana = {
  getStats: () => ({
    backend: getBackend(),
    wasmBytes: getWasmBytes(),
    sss: state.sss,
    hitboxes: state.hitboxes,
    started: state.started,
    ringOpen: ring.isOpen(),
    zone: getZoneName(combat.hero.z),
    fps: Math.round(state.fps),
    hp: [combat.hero.hp, combat.mage.hp],
    bossHp: combat.boss ? combat.boss.hp : 0,
    se3BatchPerFrame: getBatchCount(),
    weapon: WEAPONS[combat.hero.weaponIdx].id,
  }),
  start: startGame,
  teleportZone: (z) => { state.started = true; applyUIState(); combat.teleportZone(z); },
  openRing: (on) => { ring.open(on); updateRingLabel(); },
  castSpell: (id) => combat.castSpell(id, camera),
  setSSS: (on) => { state.sss = Boolean(on); world.setSSS(state.sss); combat.setSSS(state.sss); applyUIState(); },
  setHitboxes: (on) => { state.hitboxes = Boolean(on); combat.setHitboxes(state.hitboxes); applyUIState(); },
  triggerAttack: () => combat.performAttack(camera),
};
window.__levier = window.__mana;

// Main Loop
let lastT = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const rawDt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;

  state.fpsFrames++;
  state.fpsT += rawDt;
  if (state.fpsT >= 0.45) {
    state.fps = state.fpsFrames / state.fpsT;
    state.fpsFrames = 0;
    state.fpsT = 0;
  }

  if (state.toastT > 0) {
    state.toastT -= rawDt;
    if (state.toastT <= 0) $('toast')?.classList.remove('show');
  }

  const timeScale = ring.isOpen() ? 0.08 : 1.0;
  const dt = rawDt * timeScale;
  state.time += dt;

  resetBatchCount();

  // Compute movement
  let mx = joyX, mz = joyY;
  if (keys.KeyA || keys.ArrowLeft) mx -= 1;
  if (keys.KeyD || keys.ArrowRight) mx += 1;
  if (keys.KeyW || keys.ArrowUp) mz -= 1;
  if (keys.KeyS || keys.ArrowDown) mz += 1;

  const active = state.started && !ring.isOpen();
  const holdAtk = active && (Boolean(keys.Space) || Boolean(keys.KeyJ) || atkHoldBtn);
  combat.update(state.time, active ? dt : dt * 0.25, active ? mx : 0, active ? mz : 0, holdAtk, active && dodgeQueued, camera);
  dodgeQueued = false;

  world.update(state.time, rawDt * (ring.isOpen() ? 0.25 : 1.0), camera.position);
  fx.update(state.time, rawDt * (ring.isOpen() ? 0.2 : 1.0), combat.hero);
  ring.update(rawDt, combat.hero, camera);

  // Zone change banner
  if (state.started) {
    const zName = getZoneName(combat.hero.z);
    if (zName !== state.lastZone) {
      state.lastZone = zName;
      showToast(zName, 2.4);
    }
  }

  // Camera choreography (title pan over Sacred Mana Tree vs adaptive HD-2D gameplay camera)
  const isPortrait = window.innerHeight > window.innerWidth;
  if (!state.started) {
    const tx = Math.sin(state.time * 0.22) * 3.8;
    const ty = 6.2 + Math.sin(state.time * 0.35) * 0.4;
    const tz = isPortrait ? -5.8 : -9.8;
    state.camPos.lerp(new THREE.Vector3(tx, ty, tz), 0.08);
    state.camLook.lerp(new THREE.Vector3(0, 5.2, -26.5), 0.08);
  } else {
    const h = combat.hero;
    const inBoss = h.z < -12;
    const dist = isPortrait ? (inBoss ? 14.5 : 13.8) : (inBoss ? 11.4 : 10.6);
    const elev = isPortrait ? 7.4 : (inBoss ? 5.2 : 5.8);
    const goalPos = new THREE.Vector3(h.x * 0.92, h.y + elev, h.z + dist);
    const goalLook = new THREE.Vector3(h.x * 0.75, h.y + (inBoss ? 3.2 : 1.35), h.z - (inBoss ? 5.5 : 1.5));
    state.camPos.lerp(goalPos, Math.min(1, rawDt * 7.5));
    state.camLook.lerp(goalLook, Math.min(1, rawDt * 8.5));
  }
  camera.position.copy(state.camPos);
  camera.lookAt(state.camLook);

  composer.render();
  if (state.started) updateHUD();
}
requestAnimationFrame(loop);
