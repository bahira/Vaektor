// Secret of Levier-IA · Chapitre I : L'Éveil du Sanctuaire
// Main loop, HD-2D Tilt-Shift DoF post-FX, touch-rotatable 3D SE(3) Ring, voiced dialogues & banter,
// dynamic zone lighting & spatial ambience, mobile portrait/landscape UX, edge-case hardening & QA handle.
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
import { createRingMenu } from './ring-menu.mjs';
import { createStoryManager } from './story.mjs';
import { createCombatSystem, WEAPONS } from './combat.mjs';
import { createOpeningCutscene } from './cutscene.mjs';

const params = new URLSearchParams(location.search);
const sceneParam = params.get('scene') || '';
const timeParam = params.get('t');
const hudHidden = params.get('hud') === '0';
const initSss = params.get('sss') !== '0';
const initHb = params.get('hitboxes') === '1';

const canvas = document.getElementById('gameCanvas');
const popupLayer = document.getElementById('popupLayer');
const $ = (id) => document.getElementById(id);

const isCoarse = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
if (isCoarse) {
  const th = $('titleHints');
  if (th) th.textContent = 'Joystick gauche : Déplacer · ATK (maintenir : Charge) · PAR : Parade · ROLL : Esquive · RING (glisser 3D) · Portrait : Swap';
}

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isCoarse ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#c4dfd4');

const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.3, 240);

// Sunlit Hiroo Isono Golden-Hour Lighting
const hemi = new THREE.HemisphereLight('#d9f5ff', '#4b7346', 1.15);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff0c4', 1.65);
sun.position.set(22, 34, 16);
scene.add(sun);

// HD-2D Post-Processing: Render + Subtle Bloom + 5-tap Vertical Tilt-Shift DoF + Golden/Twilight Grading + Fade
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.22, 0.46, 0.89
);
composer.addPass(bloom);

const hd2dPass = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
    uWarmth: { value: 0.09 },
    uVignette: { value: 0.22 },
    uDof: { value: 1.0 },
    uTintColor: { value: new THREE.Color('#1a5c54') },
    uTintMix: { value: 0.0 },
    uFade: { value: 1.0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uWarmth;
    uniform float uVignette;
    uniform float uDof;
    uniform vec3 uTintColor;
    uniform float uTintMix;
    uniform float uFade;
    varying vec2 vUv;
    void main() {
      float topBlur = smoothstep(0.72, 1.0, vUv.y);
      float botBlur = smoothstep(0.28, 0.0, vUv.y);
      float blurAmt = max(topBlur, botBlur) * 2.8 * uDof;
      vec3 col;
      if (blurAmt > 0.04) {
        vec2 px = vec2(blurAmt / max(uResolution.x, 1.0), blurAmt / max(uResolution.y, 1.0));
        col  = texture2D(tDiffuse, vUv).rgb * 0.36;
        col += texture2D(tDiffuse, vUv + vec2( px.x,  px.y * 0.6)).rgb * 0.16;
        col += texture2D(tDiffuse, vUv + vec2(-px.x,  px.y * 0.6)).rgb * 0.16;
        col += texture2D(tDiffuse, vUv + vec2( px.x * 0.5, -px.y)).rgb * 0.16;
        col += texture2D(tDiffuse, vUv + vec2(-px.x * 0.5, -px.y)).rgb * 0.16;
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
      }
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(lum), col, 1.12);
      col *= vec3(1.0 + uWarmth * 0.52, 1.0 + uWarmth * 0.14, 1.0 - uWarmth * 0.22);
      if (uTintMix > 0.001) {
        vec3 tinted = mix(col, col * uTintColor * 2.15 + uTintColor * 0.12, 0.85);
        col = mix(col, tinted, uTintMix);
      }
      vec2 d = vUv - 0.5;
      float vig = 1.0 - dot(d, d) * uVignette * 2.1;
      col *= clamp(vig, 0.72, 1.0) * clamp(uFade, 0.0, 1.0);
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

// State
const state = {
  started: Boolean(sceneParam),
  sss: initSss,
  hitboxes: initHb,
  hud: !hudHidden,
  fps: 60,
  lastZone: '',
  toastT: 0,
  banterT: 0,
  fpsFrames: 0,
  fpsT: 0,
  totalSe3: 0,
  camPos: new THREE.Vector3(0, 6.4, -7.6),
  camLook: new THREE.Vector3(0, 4.6, -24.5),
  time: 0,
  freeExplore: false,
};

const isOverlayBlocking = () =>
  $('victoryOverlay')?.classList.contains('open') ||
  $('gameOverOverlay')?.classList.contains('open');

function showToast(text, dur = 2.6) {
  const el = $('toast');
  if (!el) return;
  if (state.banterT > 0 && dur < 3.0) return;
  if (state.banterT > 0) {
    state.banterT = 0;
    $('banterToast')?.classList.remove('show');
  }
  el.textContent = text;
  el.classList.add('show');
  state.toastT = dur;
}

function showBanterUI(beat) {
  const el = $('banterToast');
  if (!el || !beat) return;
  // Clear transient zone toast so banter never overlaps it
  state.toastT = 0;
  $('toast')?.classList.remove('show');
  $('banterPortrait').src = beat.portrait;
  $('banterSpeaker').textContent = `${beat.speaker}\u00a0:\u00a0`;
  $('banterText').textContent = beat.text;
  el.classList.add('show');
  state.banterT = 4.2;
  audio.sfxBannerWhisper();
  if (beat.voice) audio.playDialogueVoice(beat.voice, 0.92);
}

function renderDialogueUI(line) {
  const box = $('dialogueBox');
  if (!box) return;
  document.body.classList.toggle('dialogue-open', Boolean(line));
  if (!line) {
    box.classList.remove('show');
    audio.stopDialogueVoice();
    return;
  }
  $('dlgPortrait').src = line.portrait;
  $('dlgPortrait').alt = line.speaker;
  $('dlgSpeaker').textContent = line.speaker;
  $('dlgRole').textContent = line.role || '';
  $('dlgVoiceTag')?.classList.toggle('show', Boolean(line.voice));
  $('dlgText').textContent = '';
  box.classList.add('show');
  if (line.voice) audio.playDialogueVoice(line.voice, 0.96);
  else audio.stopDialogueVoice();
}

function renderObjectiveUI(obj) {
  if (!obj) return;
  const actEl = $('questAct');
  const txtEl = $('questText');
  if (actEl) actEl.textContent = obj.act;
  if (txtEl) txtEl.textContent = obj.text;
}

const story = createStoryManager({
  onDialogueChange: (line) => renderDialogueUI(line),
  onDialogueTick: (partial) => {
    const el = $('dlgText');
    if (el) el.textContent = partial;
  },
  onBanter: (beat) => showBanterUI(beat),
  onObjectiveChange: (obj) => renderObjectiveUI(obj),
  onBarrierBreak: () => showToast('Barrière Arcanique brisée ! Sanctuaire ouvert', 3.4),
}, { isTouch: isCoarse });
renderObjectiveUI(story.getObjective());

const combat = createCombatSystem(scene, world, fx, audio, story, './assets/levier-ia/');
world.setSSS(state.sss);
combat.setSSS(state.sss);
combat.setHitboxes(state.hitboxes);

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function openVictoryModal(rankInfo) {
  const ov = $('victoryOverlay');
  if (!ov) return;
  world.setSanctuaryPurified?.(true);
  $('rankBadge').textContent = rankInfo.rank;
  $('rankLabel').textContent = rankInfo.label;
  $('vTime').textContent = formatTime(story.state.elapsed);
  $('vCombo').textContent = `x${combat.getCombo().maxCombo}`;
  $('vLv').textContent = `Lv.${combat.hero.lv}`;
  $('vSe3').textContent = state.totalSe3.toLocaleString('fr-FR');
  ov.classList.add('open');
}

function openGameOverModal() {
  clearAllInputs();
  ring.open(false);
  updateRingLabel();
  document.body.classList.add('gameover-open');
  $('gameOverOverlay')?.classList.add('open');
}

function closeGameOverModal() {
  document.body.classList.remove('gameover-open');
  $('gameOverOverlay')?.classList.remove('open');
}

combat.setCallbacks({
  message: (msg) => showToast(msg, 2.8),
  bossEnter: () => showToast('Vespera · Souveraine du Sanctuaire', 3.0),
  bossPhase2: () => story.triggerBanter('bossPhase2'),
  orbDestroyed: () => story.triggerBanter('orbBreak'),
  chestOpened: () => story.triggerBanter('chestLoot'),
  onGameOver: () => openGameOverModal(),
  victory: (rankInfo) => openVictoryModal(rankInfo),
});

function getRingAffordability() {
  return {
    fire: combat.mage.mp >= 12,
    heal: combat.mage.mp >= 10,
    wind: combat.mage.mp >= 14,
    lucent: combat.mage.mp >= 20,
    candy: combat.hero.candy > 0,
    walnut: combat.hero.walnut > 0,
    weapon: true,
  };
}

function updateRingLabel() {
  const bar = $('ringInfo');
  const open = ring.isOpen();
  document.body.classList.toggle('ring-open', open);
  if (!bar) return;
  if (!open) {
    bar.classList.remove('open');
    return;
  }
  const it = ring.getSelected();
  $('ringName').textContent = it.label;
  $('ringSub').textContent = it.item ? `${it.sub} · x${it.item === 'candy' ? combat.hero.candy : combat.hero.walnut}` : it.sub;
  bar.classList.add('open');
}

ring.setOnSlotChange(() => {
  audio.sfxRingSnap();
  navigator.vibrate?.(8);
  updateRingLabel();
});

const cutscene = createOpeningCutscene({
  camera,
  world,
  fx,
  audio,
  hd2dPass,
  lights: { sun, hemi },
  bloom,
  ui: {
    mural: $('openingMural'),
    progress: $('openingProgress'),
    shotTag: $('openingTechTag'),
    credit: $('openingCredit'),
    chapterCard: $('openingChapterCard'),
    subtitle: $('openingSubtitle'),
  },
  onComplete: ({ endPos, endLook }) => {
    state.camPos.set(endPos[0], endPos[1], endPos[2]);
    state.camLook.set(endLook[0], endLook[1], endLook[2]);
    showToast('Hameau de Levier', 2.2);
    if (!story.state.introPlayed) story.startIntro();
  },
});

// Handle URL scene hooks
if (sceneParam === 'opening') {
  combat.teleportZone('village');
  if (timeParam !== null && timeParam !== '') {
    cutscene.seek(parseFloat(timeParam));
  } else {
    cutscene.start();
  }
} else if (sceneParam === 'village' || sceneParam === 'meadow') {
  combat.teleportZone('village');
  story.startIntro();
} else if (sceneParam === 'bridge') {
  combat.teleportZone('bridge');
  story.state.introPlayed = true;
} else if (sceneParam === 'ruins') {
  combat.teleportZone('ruins');
  story.state.introPlayed = true;
  story.state.elderTalked = true;
  renderObjectiveUI(story.getObjective());
} else if (sceneParam === 'boss') {
  combat.teleportZone('boss');
  story.state.introPlayed = true;
  story.state.bossIntroPlayed = true;
  renderObjectiveUI(story.getObjective());
} else if (sceneParam === 'ring') {
  combat.teleportZone('ruins');
  story.state.introPlayed = true;
  ring.open(true);
  updateRingLabel();
} else if (sceneParam === 'victory') {
  combat.teleportZone('boss');
  story.state.introPlayed = true;
  story.state.bossIntroPlayed = true;
  story.state.act = 4;
  story.state.elapsed = 112;
  openVictoryModal(story.computeRank(12, 3));
} else if (sceneParam === 'gameover') {
  combat.teleportZone('boss');
  story.state.introPlayed = true;
  story.state.bossIntroPlayed = true;
  combat.setGameOverDemo();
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

function startGame(skipOpening = false) {
  audio.unlock();
  state.started = true;
  applyUIState();
  if (!skipOpening && !story.state.introPlayed && !sceneParam) {
    combat.teleportZone('village');
    cutscene.start();
    return;
  }
  showToast('Chapitre I · Hameau de Levier', 2.4);
  if (!story.state.introPlayed) story.startIntro();
}

$('btnStart').addEventListener('click', () => startGame(false));
$('btnSkipIntro')?.addEventListener('click', () => startGame(true));
$('btnCutsceneSkip')?.addEventListener('click', () => { audio.unlock(); cutscene.skip(); });
$('btnReplayOpening')?.addEventListener('click', () => {
  audio.unlock();
  $('victoryOverlay')?.classList.remove('open');
  closeGameOverModal();
  combat.teleportZone('village');
  cutscene.start();
});
$('btnRestart')?.addEventListener('click', () => {
  closeGameOverModal();
  combat.restart();
  state.totalSe3 = 0;
  state.freeExplore = false;
  $('victoryOverlay')?.classList.remove('open');
  showToast('Nouvelle partie · Chapitre I', 2.4);
  story.startIntro();
});
$('btnExplore')?.addEventListener('click', () => {
  state.freeExplore = true;
  $('victoryOverlay')?.classList.remove('open');
  showToast('Exploration libre du Sanctuaire', 2.4);
});
$('btnRetryZone')?.addEventListener('click', () => {
  audio.unlock();
  closeGameOverModal();
  combat.reviveCheckpoint();
});
$('btnRetryAll')?.addEventListener('click', () => {
  audio.unlock();
  closeGameOverModal();
  combat.restart();
  state.totalSe3 = 0;
  state.freeExplore = false;
  showToast('Nouvelle partie · Chapitre I', 2.4);
  story.startIntro();
});

// Dialogue controls (including tap-anywhere backdrop!)
$('dlgNext')?.addEventListener('click', () => { audio.unlock(); story.advanceDialogue(); });
$('dlgSkip')?.addEventListener('click', () => { audio.unlock(); story.skipDialogue(); });
$('dialogueBackdrop')?.addEventListener('click', () => { audio.unlock(); story.advanceDialogue(); });
$('dialogueBox')?.addEventListener('click', (e) => {
  if (e.target.closest('button')) return;
  audio.unlock();
  story.advanceDialogue();
});

// Tappable interact prompt banner
$('interactPrompt')?.addEventListener('click', () => {
  audio.unlock();
  if (!cutscene.isActive() && !story.isDialogueOpen() && !ring.isOpen() && !isOverlayBlocking()) {
    combat.interact(camera);
  }
});

// Click party cards to swap active hero (Yoann <-> Romain)
$('cardYoann')?.addEventListener('click', () => {
  audio.unlock();
  if (cutscene.isActive() || isOverlayBlocking() || story.isDialogueOpen()) return;
  if (combat.getLeaderIdx() !== 0) combat.swapLeader(camera);
});
$('cardRomain')?.addEventListener('click', () => {
  audio.unlock();
  if (cutscene.isActive() || isOverlayBlocking() || story.isDialogueOpen()) return;
  if (combat.getLeaderIdx() !== 1) combat.swapLeader(camera);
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
  if (cutscene.isActive() || isOverlayBlocking() || story.isDialogueOpen()) return;
  if (!state.started) startGame(true);
  const next = !ring.isOpen();
  ring.open(next);
  if (next) audio.sfxRingOpen();
  updateRingLabel();
});
$('btnHud').addEventListener('click', () => {
  state.hud = !state.hud;
  applyUIState();
});

// Ring bar click controls
function tryCastSelectedRing() {
  const it = ring.getSelected();
  if (combat.castSpell(it.id, camera)) {
    audio.sfxRingSelect();
    ring.open(false);
    updateRingLabel();
  } else {
    audio.sfxError();
  }
}
$('ringPrev').addEventListener('click', () => { ring.step(-1); audio.sfxRingMove(); updateRingLabel(); });
$('ringNext').addEventListener('click', () => { ring.step(1); audio.sfxRingMove(); updateRingLabel(); });
$('ringCast').addEventListener('click', tryCastSelectedRing);
$('ringClose')?.addEventListener('click', () => { ring.open(false); updateRingLabel(); });

// Input state + strict edge-case cleanup
const keys = {};
let atkHoldBtn = false;
let atkPointerId = null;
let dodgeQueued = false;
let parryQueued = false;
let joyX = 0, joyY = 0;
let joyId = null, joyCx = 0, joyCy = 0;
let ringPointerId = null;

function clearAllInputs() {
  for (const k of Object.keys(keys)) keys[k] = false;
  atkHoldBtn = false;
  atkPointerId = null;
  dodgeQueued = false;
  parryQueued = false;
  joyId = null;
  joyX = 0;
  joyY = 0;
  if ($('joyKnob')) $('joyKnob').style.transform = 'translate(0, 0)';
  $('joyZone')?.classList.remove('active');
  if (ringPointerId !== null) {
    ringPointerId = null;
    ring.endDrag();
  }
}
window.addEventListener('blur', clearAllInputs);
document.addEventListener('visibilitychange', () => { if (document.hidden) clearAllInputs(); });

// Interactive touch & mouse drag/tap/wheel on #gameCanvas for 3D SE(3) Ring Command
canvas.addEventListener('pointerdown', (e) => {
  if (!ring.isOpen() || cutscene.isActive() || isOverlayBlocking()) return;
  audio.unlock();
  ringPointerId = e.pointerId;
  canvas.setPointerCapture?.(e.pointerId);
  ring.beginDrag(e.clientX, e.clientY);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== ringPointerId || !ring.isOpen()) return;
  ring.moveDrag(e.clientX, e.clientY);
});
const finishRingPointer = (e) => {
  if (e.pointerId !== ringPointerId) return;
  ringPointerId = null;
  const { wasDrag } = ring.endDrag();
  if (!wasDrag && ring.isOpen()) {
    const hit = ring.hitTest(e.clientX, e.clientY);
    if (hit) {
      if (hit.isSelected) {
        tryCastSelectedRing();
      } else {
        ring.selectIndex(hit.index);
        audio.sfxRingMove();
        updateRingLabel();
      }
    } else {
      ring.open(false);
      updateRingLabel();
    }
  }
};
canvas.addEventListener('pointerup', finishRingPointer);
canvas.addEventListener('pointercancel', (e) => {
  if (e.pointerId === ringPointerId) {
    ringPointerId = null;
    ring.endDrag();
  }
});
canvas.addEventListener('wheel', (e) => {
  if (!ring.isOpen()) return;
  e.preventDefault();
  ring.spinBy(e.deltaY * 0.004);
  updateRingLabel();
}, { passive: false });

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;

  // 1. Cutscene key isolation (only Space/Enter/Escape skip!)
  if (cutscene.isActive()) {
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
      audio.unlock();
      cutscene.skip();
    }
    return;
  }
  // 2. Game Over guard
  if (combat.isGameOver()) {
    if (e.code === 'KeyR' || e.code === 'Enter') {
      audio.unlock();
      closeGameOverModal();
      combat.reviveCheckpoint();
    }
    return;
  }
  // 3. Victory modal guard
  if ($('victoryOverlay')?.classList.contains('open')) return;

  if (!state.started && (e.code === 'Enter' || e.code === 'Space')) {
    startGame();
    return;
  }
  audio.unlock();
  if (story.isDialogueOpen()) {
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyE') story.advanceDialogue();
    else if (e.code === 'Escape') story.skipDialogue();
    return;
  }
  if (ring.isOpen()) {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') { ring.step(-1); audio.sfxRingMove(); updateRingLabel(); }
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') { ring.step(1); audio.sfxRingMove(); updateRingLabel(); }
    else if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyJ') tryCastSelectedRing();
    else if (e.code === 'Escape' || e.code === 'Tab' || e.code === 'KeyQ' || e.code === 'KeyK') {
      ring.open(false);
      updateRingLabel();
    }
    return;
  }
  if (e.code === 'Tab' || e.code === 'KeyQ') { ring.open(true); audio.sfxRingOpen(); updateRingLabel(); }
  else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyK') { dodgeQueued = true; }
  else if (e.code === 'KeyF') { parryQueued = true; }
  else if (e.code === 'KeyC') { combat.swapLeader(camera); }
  else if (e.code === 'KeyE') { combat.interact(camera); }
  else if (e.code === 'KeyH') { state.hitboxes = !state.hitboxes; combat.setHitboxes(state.hitboxes); applyUIState(); }
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (cutscene.isActive() || combat.isGameOver() || isOverlayBlocking()) return;
  if (!ring.isOpen() && !story.isDialogueOpen() && (e.code === 'Space' || e.code === 'KeyJ') && !combat.getLeader().charging && state.started) {
    combat.performAttack(camera);
  }
});

// Mobile Virtual Joystick
const joyZone = $('joyZone');
const joyKnob = $('joyKnob');
joyZone?.addEventListener('pointerdown', (e) => {
  if (cutscene.isActive() || isOverlayBlocking()) return;
  audio.unlock();
  joyId = e.pointerId;
  joyZone.setPointerCapture?.(joyId);
  joyZone.classList.add('active');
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
    joyZone.classList.remove('active');
    if (joyKnob) joyKnob.style.transform = 'translate(0, 0)';
  }
};
joyZone?.addEventListener('pointerup', endJoy);
joyZone?.addEventListener('pointercancel', endJoy);

// Thumb-Arc Action Buttons with pointerCapture & guards
const mAtk = $('mAtk');
mAtk?.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (cutscene.isActive() || isOverlayBlocking() || story.isDialogueOpen() || ring.isOpen()) return;
  audio.unlock();
  atkPointerId = e.pointerId;
  mAtk.setPointerCapture?.(e.pointerId);
  atkHoldBtn = true;
});
const endAtk = (e) => {
  if (e.pointerId !== atkPointerId) return;
  const wasHold = atkHoldBtn;
  atkHoldBtn = false;
  atkPointerId = null;
  if (wasHold && !cutscene.isActive() && !isOverlayBlocking() && !combat.getLeader().charging && !ring.isOpen() && !story.isDialogueOpen()) {
    combat.performAttack(camera);
  }
};
mAtk?.addEventListener('pointerup', endAtk);
mAtk?.addEventListener('pointercancel', (e) => {
  if (e.pointerId === atkPointerId) { atkHoldBtn = false; atkPointerId = null; }
});
$('mDodge')?.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (cutscene.isActive() || isOverlayBlocking() || story.isDialogueOpen() || ring.isOpen()) return;
  audio.unlock(); dodgeQueued = true;
});
$('mParry')?.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (cutscene.isActive() || isOverlayBlocking() || story.isDialogueOpen() || ring.isOpen()) return;
  audio.unlock(); parryQueued = true;
});
$('mRing')?.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (cutscene.isActive() || isOverlayBlocking() || story.isDialogueOpen()) return;
  audio.unlock();
  ring.open(!ring.isOpen());
  if (ring.isOpen()) audio.sfxRingOpen();
  updateRingLabel();
});
$('mUse')?.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (cutscene.isActive() || isOverlayBlocking() || story.isDialogueOpen() || ring.isOpen()) return;
  audio.unlock(); combat.interact(camera);
});

// Resize handler
window.addEventListener('resize', () => {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloom.resolution.set(w, h);
  hd2dPass.uniforms.uResolution.value.set(w, h);
});

// Zone atmosphere colors for dynamic grading lerp
const tintBoss = new THREE.Color('#1f5a4f');
const tintPurified = new THREE.Color('#fff2cc');
const tintRuins = new THREE.Color('#2a5c62');
const RING_CIRCUMFERENCE = 219.9;

function updateHUD() {
  const h = combat.hero, m = combat.mage;
  const ld = combat.getLeader();
  const lIdx = combat.getLeaderIdx();
  $('cardYoann').classList.toggle('leader', lIdx === 0);
  $('cardRomain').classList.toggle('leader', lIdx === 1);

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
  const mStFill = $('mageStaminaFill');
  if (mStFill) {
    mStFill.style.width = `${m.stamina}%`;
    mStFill.classList.toggle('ready', m.stamina >= 99);
  }

  // Mobile radial stamina / charge ring around ATK button
  const atkRing = $('mAtkRingFill');
  if (atkRing) {
    const pct = Math.max(0, Math.min(1, ld.stamina / 100));
    atkRing.style.strokeDashoffset = `${(RING_CIRCUMFERENCE * (1 - pct)).toFixed(1)}`;
  }
  if (mAtk) {
    mAtk.classList.toggle('charge-1', ld.chargeTier === 1);
    mAtk.classList.toggle('charge-2', ld.chargeTier === 2);
    mAtk.classList.toggle('charge-3', ld.chargeTier >= 3);
  }

  // Combo Badge
  const { combo } = combat.getCombo();
  const cEl = $('comboBadge');
  if (cEl) {
    cEl.classList.toggle('show', combo >= 2);
    if (combo >= 2) cEl.textContent = `${combo} HIT · x${(1 + Math.min(0.45, combo * 0.045)).toFixed(2)}`;
  }

  // Tappable interact prompt & glowing contextual mobile ACT button
  const pInfo = (story.isDialogueOpen() || ring.isOpen() || isOverlayBlocking()) ? null : combat.getPromptInfo(isCoarse);
  const prEl = $('interactPrompt');
  const mUse = $('mUse');
  if (pInfo) {
    prEl.textContent = pInfo.label;
    prEl.classList.add('show');
    if (mUse) { mUse.textContent = pInfo.shortTag; mUse.classList.add('ready'); }
  } else {
    prEl.classList.remove('show');
    if (mUse) { mUse.textContent = 'ACT'; mUse.classList.remove('ready'); }
  }

  // Boss HP Bar
  const showBoss = combat.boss && combat.boss.alive && ld.z < -10.5 && story.isBarrierOpen();
  $('bossBar').classList.toggle('show', showBoss);
  document.body.classList.toggle('boss-active', showBoss);
  if (showBoss) {
    $('bossHpFill').style.width = `${Math.max(0, (combat.boss.hp / combat.boss.maxHp) * 100)}%`;
  }

  $('telPill').textContent = `${Math.round(state.fps)} FPS · ${getBackend().toUpperCase()} · ${getBatchCount()} SE(3)/F`;
}

// Public QA / Automation API
window.__levier = {
  getStats: () => ({
    backend: getBackend(),
    wasmBytes: getWasmBytes(),
    sss: state.sss,
    hitboxes: state.hitboxes,
    started: state.started,
    leader: combat.getLeader().id,
    lv: combat.hero.lv,
    dialogueOpen: story.isDialogueOpen(),
    seals: story.state.seals.slice(),
    barrierOpen: story.isBarrierOpen(),
    steleRead: story.state.steleRead,
    act: story.state.act,
    combo: combat.getCombo(),
    track: audio.getTrack(),
    ringOpen: ring.isOpen(),
    ringSelected: ring.getSelected().id,
    gameOver: combat.isGameOver(),
    zone: getZoneName(combat.getLeader().z),
    fps: Math.round(state.fps),
    hp: [combat.hero.hp, combat.mage.hp],
    bossHp: combat.boss ? combat.boss.hp : 0,
    bossEnraged: combat.boss ? combat.boss.enraged : false,
    bossPos: combat.boss ? [
      +combat.boss.ent.group.position.x.toFixed(2),
      +combat.boss.ent.group.position.y.toFixed(2),
      +combat.boss.ent.group.position.z.toFixed(2),
    ] : null,
    camPos: [+camera.position.x.toFixed(2), +camera.position.y.toFixed(2), +camera.position.z.toFixed(2)],
    cutscene: {
      active: cutscene.isActive(),
      shot: cutscene.getShot(),
      time: +cutscene.getTime().toFixed(2),
      duration: cutscene.duration,
    },
    se3BatchPerFrame: getBatchCount(),
    totalSe3: state.totalSe3,
    weapon: WEAPONS[combat.hero.weaponIdx].id,
  }),
  start: (skipOpening = false) => startGame(skipOpening),
  playOpening: () => {
    state.started = true;
    applyUIState();
    combat.teleportZone('village');
    cutscene.start();
  },
  seekOpening: (sec) => {
    state.started = true;
    applyUIState();
    combat.teleportZone('village');
    cutscene.seek(sec);
  },
  skipOpening: () => cutscene.skip(),
  advanceDialogue: () => story.advanceDialogue(),
  skipDialogue: () => story.skipDialogue(),
  readLoreStele: () => story.readLoreStele(),
  swapLeader: () => combat.swapLeader(camera),
  teleportZone: (z) => {
    if (cutscene.isActive()) cutscene.skip();
    state.started = true;
    applyUIState();
    combat.teleportZone(z);
    if (z === 'boss') {
      story.state.bossIntroPlayed = true;
      story.skipDialogue();
    }
    renderObjectiveUI(story.getObjective());
  },
  activateSeal: (i) => combat.activateSeal(i),
  openRing: (on) => { ring.open(on); updateRingLabel(); },
  ringSpin: (rad) => { ring.spinBy(rad); updateRingLabel(); },
  getRingSlots: () => ring.getScreenSlots(),
  getRingSelected: () => ring.getSelected(),
  castSpell: (id) => combat.castSpell(id, camera),
  triggerBanter: (id) => story.triggerBanter(id),
  setSSS: (on) => { state.sss = Boolean(on); world.setSSS(state.sss); combat.setSSS(state.sss); applyUIState(); },
  setHitboxes: (on) => { state.hitboxes = Boolean(on); combat.setHitboxes(state.hitboxes); applyUIState(); },
  triggerAttack: () => combat.performAttack(camera),
  triggerParry: () => combat.performParry(),
  queueTestHazard: (r, d, dmg) => combat.queueTestHazard(r, d, dmg),
  triggerGameOverDemo: () => combat.setGameOverDemo(),
  reviveCheckpoint: () => { closeGameOverModal(); combat.reviveCheckpoint(); },
  triggerVictoryDemo: () => {
    story.state.act = 4;
    story.state.elapsed = Math.max(story.state.elapsed, 94);
    openVictoryModal(story.computeRank(Math.max(8, combat.getCombo().maxCombo), combat.hero.lv));
  },
  restart: () => { closeGameOverModal(); $('victoryOverlay')?.classList.remove('open'); combat.restart(); state.totalSe3 = 0; },
};
window.__mana = window.__levier;

// Main Loop
let lastT = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  if (document.hidden && timeParam === null) { lastT = now; return; }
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
  if (state.banterT > 0) {
    state.banterT -= rawDt;
    if (state.banterT <= 0) $('banterToast')?.classList.remove('show');
  }

  if (fx.consumeHitStop(rawDt)) {
    composer.render();
    return;
  }

  const csActive = cutscene.isActive();
  const dlgOpen = story.isDialogueOpen();
  const ringOpen = ring.isOpen();
  const timeScale = ringOpen ? 0.08 : dlgOpen ? 0.2 : combat.isGameOver() ? 0.12 : 1.0;
  const dt = rawDt * timeScale;
  state.time += dt;

  resetBatchCount();

  let mx = joyX, mz = joyY;
  if (keys.KeyA || keys.ArrowLeft) mx -= 1;
  if (keys.KeyD || keys.ArrowRight) mx += 1;
  if (keys.KeyW || keys.ArrowUp) mz -= 1;
  if (keys.KeyS || keys.ArrowDown) mz += 1;

  const active = state.started && !csActive && !ringOpen && !dlgOpen && !isOverlayBlocking();
  const holdAtk = active && (Boolean(keys.Space) || Boolean(keys.KeyJ) || atkHoldBtn);
  combat.update(state.time, active ? dt : dt * 0.25, active ? mx : 0, active ? mz : 0, holdAtk, active && dodgeQueued, active && parryQueued, camera, active);
  dodgeQueued = false;
  parryQueued = false;

  if (!csActive) story.update(rawDt, audio);
  const ld = combat.getLeader();
  const obj = story.getObjective();
  world.update(state.time, rawDt * (ringOpen ? 0.25 : 1.0), camera.position, ld, obj?.target, state.started && !csActive && !dlgOpen && !ringOpen && !isOverlayBlocking() && state.hud);
  fx.update(state.time, rawDt * (ringOpen ? 0.2 : 1.0), ld);
  ring.update(rawDt, ld, camera, ringOpen ? getRingAffordability() : null);

  // Spatial river/breeze/sanctuary ambience
  audio.updateAmbience(ld.x, ld.z, csActive, ld.z < -11.5);

  // Zone change banner & non-blocking banter whispers
  if (state.started && !csActive && !dlgOpen && !isOverlayBlocking()) {
    const zName = getZoneName(ld.z);
    if (zName !== state.lastZone) {
      state.lastZone = zName;
      showToast(zName, 2.3);
    }
    if (ld.z < 16.5 && ld.z > 9.4) story.triggerBanter('bridgeEnter');
    if (ld.z < 8.5 && ld.z > -9.0) story.triggerBanter('ruinsEnter');
  }

  // Camera choreography & Dynamic Zone Color Grading
  if (csActive) {
    if (sceneParam === 'opening' && timeParam !== null && timeParam !== '') {
      cutscene.seek(parseFloat(timeParam), false);
    } else {
      cutscene.update(rawDt);
    }
  } else {
    // Dynamic zone lighting & atmospheric grading lerp
    const inBoss = ld.z < -11.5;
    const inRuins = !inBoss && ld.z < 9.4;
    const purified = story.state.act === 4;
    const targetSun = purified ? 1.85 : inBoss ? 1.25 : inRuins ? 1.48 : 1.65;
    const targetHemi = purified ? 1.32 : inBoss ? 0.96 : 1.15;
    const targetBloom = purified ? 0.34 : inBoss ? (combat.boss?.enraged ? 0.36 : 0.28) : 0.22;
    const targetTintMix = purified ? 0.12 : inBoss ? (combat.boss?.enraged ? 0.26 : 0.16) : inRuins ? 0.08 : 0.0;
    const lerpK = Math.min(1, rawDt * 2.2);
    sun.intensity += (targetSun - sun.intensity) * lerpK;
    hemi.intensity += (targetHemi - hemi.intensity) * lerpK;
    bloom.strength += (targetBloom - bloom.strength) * lerpK;
    hd2dPass.uniforms.uTintMix.value += (targetTintMix - hd2dPass.uniforms.uTintMix.value) * lerpK;
    hd2dPass.uniforms.uTintColor.value.lerp(purified ? tintPurified : inBoss ? tintBoss : tintRuins, lerpK);

    const isPortrait = window.innerHeight > window.innerWidth;
    if (!state.started) {
      const tx = Math.sin(state.time * 0.22) * 2.8;
      const ty = 6.2 + Math.sin(state.time * 0.35) * 0.35;
      const tz = isPortrait ? -5.8 : -7.6;
      state.camPos.lerp(new THREE.Vector3(tx, ty, tz), 0.08);
      state.camLook.lerp(new THREE.Vector3(0, 4.6, -24.5), 0.08);
    } else {
      const inVillage = ld.z > 21.5;
      const dist = isPortrait ? (inBoss ? 15.6 : 14.0) : (inBoss ? 13.4 : inVillage ? 11.4 : 11.2);
      const elev = isPortrait ? 7.6 : (inBoss ? 5.6 : inVillage ? 5.5 : 5.8);
      const goalPos = new THREE.Vector3(ld.x * 0.88, ld.y + elev, ld.z + dist);
      const goalLook = new THREE.Vector3(ld.x * 0.72, ld.y + (inBoss ? 2.8 : 1.4), ld.z - (inBoss ? 4.4 : 2.0));
      state.camPos.lerp(goalPos, Math.min(1, rawDt * 7.5));
      state.camLook.lerp(goalLook, Math.min(1, rawDt * 8.5));
    }
    const [sx, sy, sz] = fx.getShakeOffset();
    camera.position.set(state.camPos.x + sx, state.camPos.y + sy, state.camPos.z + sz);
    camera.lookAt(state.camLook);
  }
  state.totalSe3 += getBatchCount();

  composer.render();
  if (state.started && !csActive) updateHUD();
}
requestAnimationFrame(loop);
