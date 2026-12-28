// Secret of Levier-IA · Chapter I: Awakening of the Sanctuary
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
import { buildManaWorld, getZoneName, getClimateAt, getWalkHeight, ARCADE_PORTALS } from './world.mjs';
import { mountPortalReturnButton, buildPortalUrl } from '../engine/portal-bridge.mjs';
import { evalSE3CameraSpline, lookAtPose } from '../engine/camera-director.mjs';
import { createManaFX } from './fx.mjs';
import { createRingMenu } from './ring-menu.mjs';
import { createStoryManager } from './story.mjs';
import { createCombatSystem, WEAPONS } from './combat.mjs';
import { createOpeningCutscene } from './cutscene.mjs';
import { OVERWORLD_PORTALS, INTERIOR_DEFS, createInteriorManager } from './interiors.mjs';
import { createTacticsSystem } from './tactics.mjs';
import { createMultiplayerSystem } from './multiplayer.mjs';
import { createMinimap } from './minimap.mjs';
import { createWeatherSystem } from './weather.mjs';
import { createSummonSystem, SUMMON_DEFS } from './summons.mjs';
import { createQuestSystem, MAIN_QUEST_STAGES } from './quests.mjs';
import { WEAPON_SKINS, WEAPON_SKILLS, WEAPON_PASSIVES, getWeaponRank, getUnlockedSkills } from './weapons.mjs';

const params = new URLSearchParams(location.search);
const sceneParam = params.get('scene') || '';
const coopParam = params.get('coop') || '';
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
  if (th) th.textContent = 'Left stick: Move · ATK (hold: Charge / Chain) · TACT: Sphere · PAR: Parry · ROLL: Dodge · RING: Swipe 3D';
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

// HD-2D Post-Processing: Render + Subtle Bloom + 5-tap Vertical Tilt-Shift DoF + Chromatic Punch + Grading + Fade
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
    uChroma: { value: 0.0 },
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
    uniform float uChroma;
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
      if (uChroma > 0.0005) {
        float cr = texture2D(tDiffuse, vUv + vec2(uChroma, 0.0)).r;
        float cb = texture2D(tDiffuse, vUv - vec2(uChroma, 0.0)).b;
        col.r = mix(col.r, cr, 0.85);
        col.b = mix(col.b, cb, 0.85);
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
const origBg = new THREE.Color('#c4dfd4');
const origFog = scene.fog;
const interiors = createInteriorManager(scene, './assets/levier-ia/');
const fx = createManaFX(scene, popupLayer);
const ring = createRingMenu(scene);
const tactics = createTacticsSystem(scene);
const multiplayer = createMultiplayerSystem(scene, './assets/levier-ia/');
const minimap = createMinimap($('minimapCanvas'));
const weather = createWeatherSystem(scene);
const summons = createSummonSystem(scene, './assets/levier-ia/');
const quests = createQuestSystem();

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
  activeModal: null,
  minimapAcc: 0,
  trapCd: 0,
};

// Input state + strict edge-case cleanup (hoisted above openModal/openTactics/openGameOverModal)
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

const RETURN_POS_KEY = 'vaektor_levier_return_pos';
const portal = mountPortalReturnButton({
  gameId: 'secret-of-levier-ia',
  defaultReturn: 'arcade.html',
  label: '← Arcade',
  position: 'top-left',
});
function dockPortalPill() {
  const pill = document.querySelector('[data-vaektor-portal-return="secret-of-levier-ia"]');
  const row = document.querySelector('.top-left-row');
  if (pill && row && pill.parentElement !== row) {
    row.insertBefore(pill, row.firstChild);
  }
}
dockPortalPill();

const emittedPortalEvents = new Set();
function emitPortalEvent(dedupKey, event) {
  if (dedupKey && emittedPortalEvents.has(dedupKey)) return null;
  if (dedupKey) emittedPortalEvents.add(dedupKey);
  try {
    return portal.emit(event);
  } catch {
    return null;
  }
}

function saveReturnPosition(portalId) {
  const ld = combat.getLeader();
  const payload = JSON.stringify({
    x: +ld.x.toFixed(3),
    z: +ld.z.toFixed(3),
    interiorId: interiors.getActiveId() || null,
    portalId: portalId || null,
    savedAt: Date.now(),
  });
  try { sessionStorage.setItem(RETURN_POS_KEY, payload); } catch {}
  try { localStorage.setItem(RETURN_POS_KEY, payload); } catch {}
}

function consumeReturnPosition() {
  if (params.get('fresh') === '1' || sceneParam) return null;
  let raw = null;
  try { raw = sessionStorage.getItem(RETURN_POS_KEY); } catch {}
  if (!raw) {
    try { raw = localStorage.getItem(RETURN_POS_KEY); } catch {}
  }
  if (!raw) return null;
  try { sessionStorage.removeItem(RETURN_POS_KEY); } catch {}
  try { localStorage.removeItem(RETURN_POS_KEY); } catch {}
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const x = Number(parsed.x);
    const z = Number(parsed.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    if (Math.abs(x) > 52 || z < -42 || z > 48) return null;
    return {
      x,
      z,
      interiorId: typeof parsed.interiorId === 'string' && INTERIOR_DEFS[parsed.interiorId] ? parsed.interiorId : null,
      portalId: typeof parsed.portalId === 'string' ? parsed.portalId : null,
    };
  } catch {
    return null;
  }
}

const arcadeTransition = {
  active: false,
  elapsed: 0,
  duration: 0.35,
  targetUrl: '',
  poses: null,
  portal: null,
};

function enterArcadePortal(ap) {
  if (!ap || arcadeTransition.active) return false;
  let targetUrl = '';
  try {
    targetUrl = buildPortalUrl(ap.href, { portal: ap.portal, returnUrl: 'secret-of-levier-ia.html' });
  } catch {
    showToast('Arcade portal URL rejected', 2.2);
    return false;
  }
  clearAllInputs();
  closeModals();
  closeTactics();
  ring.open(false);
  updateRingLabel();
  combat.saveToStorage();
  saveReturnPosition(ap.id);
  audio.sfxDoorPortal?.();

  const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  if (reducedMotion) {
    window.location.href = targetUrl;
    return true;
  }

  const py = getWalkHeight(ap.x, ap.z);
  const startPose = lookAtPose(
    [camera.position.x, camera.position.y, camera.position.z],
    [state.camLook.x, state.camLook.y, state.camLook.z]
  );
  const midEye = [
    camera.position.x * 0.45 + ap.x * 0.55,
    camera.position.y * 0.45 + (py + 2.35) * 0.55,
    camera.position.z * 0.45 + (ap.z + 3.4) * 0.55,
  ];
  const midPose = lookAtPose(midEye, [ap.x, py + 1.35, ap.z]);
  const endPose = lookAtPose([ap.x, py + 1.45, ap.z + 1.25], [ap.x, py + 1.3, ap.z]);

  arcadeTransition.active = true;
  arcadeTransition.elapsed = 0;
  arcadeTransition.duration = 0.35;
  arcadeTransition.targetUrl = targetUrl;
  arcadeTransition.poses = [startPose, midPose, endPose];
  arcadeTransition.portal = ap;
  fx.portalFlash(ap.x, py, ap.z, ap.color);
  showToast(`Entering ${ap.label}…`, 1.4);
  return true;
}

const isOverlayBlocking = () =>
  arcadeTransition.active ||
  Boolean(state.activeModal) ||
  tactics.isOpen() ||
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
  $('banterSpeaker').textContent = `${beat.speaker}: `;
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
  onObjectiveChange: (obj) => renderObjectiveUI(quests.getTrackedObjective(obj)),
  onBarrierBreak: () => showToast('Arcane Barrier shattered! Sanctuary open', 3.4),
}, { isTouch: isCoarse });
renderObjectiveUI(quests.getTrackedObjective(story.getObjective()));

const combat = createCombatSystem(scene, world, fx, audio, story, './assets/levier-ia/');
combat.setTacticsHook(tactics);
combat.setQuestHook(quests);
combat.setRoomClamp((x, z, r) => interiors.clampPos(x, z, r, combat.hero.dungeonSwitches[0] && combat.hero.dungeonSwitches[1]));

function syncChestVisuals() {
  const opened = combat.hero.openedChests || [];
  world.setChestOpened(opened.includes('main'));
  for (const ec of world.extraChests || []) {
    world.setExtraChestOpened(ec.id, opened.includes(ec.id));
  }
  interiors.setDungeonChestOpened('dungeon1', Boolean(combat.hero.dungeonChests?.dungeon1 || opened.includes('dungeon1')));
  interiors.setDungeonChestOpened('dungeon2', Boolean(combat.hero.dungeonChests?.dungeon2 || opened.includes('dungeon2')));
}

if (params.get('fresh') !== '1' && !['opening', 'prologue', 'victory', 'gameover', 'summon'].includes(sceneParam)) combat.loadFromStorage();
syncChestVisuals();
if (combat.hero.tundraCrystalLit && world.tundraCrystal) {
  world.tundraCrystal.material.emissive.set('#46f5e6');
  world.tundraCrystal.material.emissiveIntensity = 1.4;
}
world.setSSS(state.sss);
combat.setSSS(state.sss);
combat.setHitboxes(state.hitboxes);

multiplayer.setCallbacks({
  peerJoin: (name) => {
    showToast(`Co-op: ${name} joined!`, 2.6);
    story.triggerBanter('coopJoin');
    if (state.activeModal === 'coop') renderCoopModal();
  },
  remoteHit: (msg) => {
    const activeRoom = interiors.getActiveId() || 'overworld';
    if (msg.room !== activeRoom) return;
    const pool = combat.getActiveEnemies();
    const tgt = pool[msg.enemyIdx];
    if (tgt && tgt.alive) {
      combat.damageRoomEnemy(tgt, Math.max(8, Math.round(msg.dmg || 16)), camera, false, 1.0);
    }
  },
});

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function openVictoryModal(rankInfo) {
  const ov = $('victoryOverlay');
  if (!ov) return;
  closeModals();
  closeTactics();
  combat.saveToStorage();
  world.setSanctuaryPurified?.(true);
  $('rankBadge').textContent = rankInfo.rank;
  $('rankLabel').textContent = rankInfo.label;
  $('vTime').textContent = formatTime(story.state.elapsed);
  $('vCombo').textContent = `x${combat.getCombo().maxCombo}`;
  $('vLv').textContent = `Lv.${combat.hero.lv}`;
  $('vSe3').textContent = state.totalSe3.toLocaleString('en-US');
  ov.classList.add('open');
}

function openGameOverModal() {
  clearAllInputs();
  closeModals();
  closeTactics();
  ring.open(false);
  updateRingLabel();
  document.body.classList.add('gameover-open');
  $('gameOverOverlay')?.classList.add('open');
}

function closeGameOverModal() {
  document.body.classList.remove('gameover-open');
  $('gameOverOverlay')?.classList.remove('open');
}

let prologueFinishing = false;
function finishPrologue(skipped = false) {
  if (prologueFinishing) return;
  prologueFinishing = true;
  combat.exitPrologueMode();
  document.body.classList.remove('in-prologue');
  quests.setMainStage(1);
  if (interiors.isIndoors()) exitInterior({ x: 0, z: 25.0 });
  combat.teleportZone('village');
  syncChestVisuals();
  combat.saveToStorage();
  renderObjectiveUI(quests.getTrackedObjective(story.getObjective()));
  state.camPos.set(0, 5.8, 36.2);
  state.camLook.set(0, 1.4, 23.0);
  if (!skipped) {
    emitPortalEvent('prologue_complete', { type: 'complete', score: 200, label: 'Prologue: Celestial Citadel' });
    fx.barrierShatter(0, 1.2, 24.5);
    audio.sfxBarrierShatter();
    story.triggerPrologueShatter(() => {
      showToast('Levier Hamlet · Chapter I (Lv.1)', 2.8);
    });
  } else {
    showToast('Levier Hamlet · Chapter I (Lv.1)', 2.4);
    if (!story.state.introPlayed) story.startIntro();
  }
  setTimeout(() => { prologueFinishing = false; }, 250);
}

function startPrologue() {
  audio.unlock();
  prologueFinishing = false;
  state.started = true;
  applyUIState();
  document.body.classList.add('in-prologue');
  enterInterior('prologue');
  combat.enterPrologueMode();
  quests.setMainStage(0);
  renderObjectiveUI(quests.getTrackedObjective(story.getObjective()));
  showToast('PROLOGUE · Celestial Aether Citadel (Lv.50)', 3.2);
  story.triggerPrologueIntro();
}

function triggerSummon(force = false) {
  if (summons.isActive()) return false;
  if (!force && combat.hero.summonGauge < 100) {
    showToast(`Summon Gauge: ${Math.floor(combat.hero.summonGauge)}/100%`, 1.8);
    audio.sfxError();
    return false;
  }
  const ld = combat.getLeader();
  const sId = combat.hero.unlockedSummons.includes(combat.hero.activeSummon) ? combat.hero.activeSummon : 'phoenix';
  const pool = combat.getActiveEnemies().filter((e) => e.alive);
  pool.sort((a, b) => Math.hypot(a.x - ld.x, a.z - ld.z) - Math.hypot(b.x - ld.x, b.z - ld.z));
  const tgt = pool[0] ? { x: pool[0].x, y: pool[0].y, z: pool[0].z } : { x: ld.x, y: ld.y, z: ld.z - 4.0 };
  combat.hero.summonGauge = 0;
  closeModals();
  ring.open(false);
  updateRingLabel();
  audio.sfxSummonCall();
  showToast(`🌟 ${SUMMON_DEFS[sId]?.name || sId} — ${SUMMON_DEFS[sId]?.title || ''} !`, 2.6);
  return summons.invoke(sId, ld, tgt, {
    onImpact: (def, cx, cy, cz) => {
      fx.fireExplosion(cx, cy, cz, 6.2);
      fx.screenShake(0.65, 0.42);
      fx.triggerChroma?.(0.015);
      const dmg = def.dmgBase * (combat.isPrologueMode() ? 2.4 : 1.0);
      for (const en of combat.getActiveEnemies()) {
        if (!en.alive) continue;
        if (Math.hypot(en.x - cx, en.z - cz) < 12.0 + en.radius) {
          combat.damageRoomEnemy(en, dmg, camera, true, 1.0);
          if (def.stunSec) en.hitStun = Math.max(en.hitStun || 0, def.stunSec);
        }
      }
      if (def.healPct) {
        const hAmt = Math.round(combat.hero.maxHp * def.healPct);
        const mAmt = Math.round(combat.mage.maxHp * def.healPct);
        combat.hero.hp = Math.min(combat.hero.maxHp, combat.hero.hp + hAmt);
        combat.mage.hp = Math.min(combat.mage.maxHp, combat.mage.hp + mAmt);
        fx.healColumn(ld.x, ld.y, ld.z);
      }
      if (def.mpRestore) {
        combat.hero.mp = combat.hero.maxMp;
        combat.mage.mp = combat.mage.maxMp;
      }
      if (def.resetRisk) combat.hero.risk = 0;
      if (!combat.isPrologueMode()) combat.grantWeaponXp('both', 18, camera);
    },
  });
}

combat.setCallbacks({
  message: (msg) => showToast(msg, 2.8),
  bossEnter: () => { quests.setMainStage(3); renderObjectiveUI(quests.getTrackedObjective(story.getObjective())); showToast('Vespera · Sovereign of the Sanctuary', 3.0); },
  bossPhase2: () => story.triggerBanter('bossPhase2'),
  bossDefeated: (info) => {
    const isVespera = info?.id === 'vespera';
    emitPortalEvent(`boss_${info?.id || 'unknown'}`, {
      type: 'boss_defeated',
      bossDefeated: true,
      won: isVespera,
      score: (isVespera ? 1000 : 850) + (info?.maxCombo || 0) * 20 + (info?.lv || 1) * 30,
      label: isVespera ? 'Vespera · Sovereign of the Sanctuary' : 'Obsidian Archon · Catacombs III',
    });
  },
  orbDestroyed: () => story.triggerBanter('orbBreak'),
  chestOpened: () => story.triggerBanter('chestLoot'),
  onGameOver: () => openGameOverModal(),
  onPrologueComplete: () => finishPrologue(false),
  victory: (rankInfo) => {
    quests.setMainStage(5);
    emitPortalEvent('chapter1_win', {
      type: 'win',
      won: true,
      score: 1200 + combat.getCombo().maxCombo * 25 + combat.hero.lv * 50,
      label: `Chapter I Victory · Rank ${rankInfo?.rank || 'A'}`,
    });
    openVictoryModal(rankInfo);
  },
});

function getRingAffordability() {
  const ld = combat.getLeader();
  return {
    fire: combat.mage.mp >= 12,
    heal: combat.mage.mp >= 10,
    wind: combat.mage.mp >= 14,
    lucent: combat.mage.mp >= 20,
    candy: combat.hero.candy > 0,
    walnut: combat.hero.walnut > 0,
    vera: combat.hero.veraRoot > 0,
    elixir: combat.hero.elixir > 0,
    tactic: true,
    weapon: true,
    skill: (ld.id === 'romain' ? combat.mage.mp : combat.hero.mp) >= 10,
    summon: combat.hero.summonGauge >= 100,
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
  $('ringSub').textContent = it.item ? `${it.sub} · x${combat.hero[it.item] ?? 0}` : it.sub;
  bar.classList.add('open');
}

ring.setOnSlotChange(() => {
  audio.sfxRingSnap();
  navigator.vibrate?.(8);
  updateRingLabel();
});

// --- Interiors & 3-Floor Catacombs Transitions ---
function enterInterior(id) {
  const def = interiors.enter(id);
  if (!def) return false;
  closeModals();
  closeTactics();
  ring.open(false);
  updateRingLabel();
  world.worldGroup.visible = false;
  combat.setRoomMode(id, def.spawn);
  scene.background.set(def.bg);
  scene.fog = new THREE.FogExp2(def.fog, def.isPrologue ? 0.010 : def.isDungeon ? 0.014 : 0.016);
  sun.color.set(def.sunCol);
  sun.intensity = def.sunInt;
  hemi.color.set(def.hemiSky);
  hemi.groundColor.set(def.hemiGnd);
  hemi.intensity = def.hemiInt || (def.isDungeon ? 1.85 : 1.35);
  bloom.strength = def.bloom;
  hd2dPass.uniforms.uTintColor.value.set(def.tint);
  hd2dPass.uniforms.uTintMix.value = def.tintMix;
  audio.setEnvironment(def.env);
  audio.sfxDoorPortal();
  syncChestVisuals();
  fx.portalFlash(def.spawn[0], 0, def.spawn[1], def.sunCol);
  multiplayer.syncAriaRoom(combat.getLeader());
  state.camPos.set(def.spawn[0] * 0.6, 6.2, def.spawn[1] + 9.2);
  state.camLook.set(0, 1.4, def.spawn[1] - 6.0);
  state.lastZone = def.name;
  combat.hero.discoveredZones.add(def.name);
  showToast(def.name, 2.5);
  if (id === 'forge') story.triggerBanter('enterForge');
  else if (id === 'inn') story.triggerBanter('enterInn');
  else if (id === 'dungeon1') story.triggerBanter('enterDungeon');
  return true;
}

function computeOverworldCamGoal(ld, curClimate, isPortrait) {
  const inBoss = ld.z < -11.5 && curClimate === 'temperate';
  const inVillage = ld.z > 21.5 && curClimate === 'temperate';
  const dist = isPortrait ? (inBoss ? 15.6 : 14.0) : (inBoss ? 13.4 : inVillage ? 11.4 : 11.2);
  const elev = isPortrait ? 7.6 : (inBoss ? 5.6 : inVillage ? 5.5 : 5.8);
  const centerBias = Math.max(0, 1 - Math.abs(ld.x) / 18);
  const camX = ld.x * (1 - 0.12 * centerBias);
  const lookX = ld.x * (1 - 0.24 * centerBias);
  return {
    goalPos: new THREE.Vector3(camX, ld.y + elev, ld.z + dist),
    goalLook: new THREE.Vector3(lookX, ld.y + (inBoss ? 2.8 : 1.4), ld.z - (inBoss ? 4.4 : 2.0)),
  };
}

function snapOverworldCamera() {
  const ld = combat.getLeader();
  const isPortrait = window.innerHeight > window.innerWidth;
  const curClimate = getClimateAt(ld.x, ld.z);
  const { goalPos, goalLook } = computeOverworldCamGoal(ld, curClimate, isPortrait);
  state.camPos.copy(goalPos);
  state.camLook.copy(goalLook);
  camera.position.copy(goalPos);
  camera.lookAt(goalLook);
}

function exitInterior(returnOverride = null) {
  const prev = interiors.exit();
  if (!prev && !returnOverride) return false;
  closeModals();
  closeTactics();
  document.body.classList.remove('in-prologue');
  world.worldGroup.visible = true;
  scene.background.copy(origBg);
  scene.fog = origFog;
  sun.color.set('#fff0c4');
  sun.intensity = 1.65;
  hemi.color.set('#d9f5ff');
  hemi.groundColor.set('#4b7346');
  bloom.strength = 0.22;
  hd2dPass.uniforms.uTintMix.value = 0.0;
  audio.setEnvironment('overworld');
  const rp = returnOverride || prev?.returnPortal || { x: 0, z: 25.0 };
  combat.setRoomMode(null, [rp.x, rp.z]);
  audio.sfxDoorPortal();
  fx.portalFlash(rp.x, combat.getLeader().y, rp.z, '#5ef5eb');
  multiplayer.syncAriaRoom(combat.getLeader());
  snapOverworldCamera();
  state.lastZone = '';
  return true;
}

// --- Vagrant Story Battle Sphere Tactics & Chain-Timing (!) ---
function closeTactics() {
  tactics.close();
  document.body.classList.remove('tactics-open');
}

function renderTacticsOverlay() {
  const data = tactics.getOverlayData(combat.getLeader(), combat.hero.risk, camera);
  if (!data) { closeTactics(); return; }
  $('tactEnemyName').textContent = data.enemyName;
  $('tactEnemyHp').textContent = `HP ${data.enemyHp}/${data.enemyMaxHp} · ${data.distance.toFixed(1)}m`;
  $('tactRiskInfo').textContent = `RISK ${combat.hero.risk} · +${Math.min(35, Math.round(combat.hero.risk * 0.35))}% CRIT`;
  const wrap = $('tactParts');
  wrap.innerHTML = '';
  data.parts.forEach((p) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `tact-part${p.selected ? ' sel' : ''}${p.broken ? ' broken' : ''}`;
    const hpPct = Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100));
    btn.innerHTML = `
      <div class="tp-name"><span>${p.name}</span><span>${p.broken ? 'BROKEN' : `x${p.dmgMul.toFixed(2)}`}</span></div>
      <div class="tp-stats">HIT ${p.hitPct}% · CRIT ${p.critPct}%</div>
      <div class="tp-eff">${p.effect}</div>
      <div class="tp-bar"><div style="width:${hpPct}%"></div></div>
    `;
    btn.addEventListener('click', () => {
      tactics.selectPart(p.idx);
      audio.sfxRingSnap();
      renderTacticsOverlay();
    });
    wrap.appendChild(btn);
  });
}

function openTactics() {
  if (cutscene.isActive() || isOverlayBlocking() || story.isDialogueOpen()) return false;
  closeModals();
  ring.open(false);
  updateRingLabel();
  const ok = tactics.open(combat.getLeader(), combat.getActiveEnemies(), WEAPONS[combat.hero.weaponIdx].range);
  if (!ok) {
    showToast('No target within Battle Sphere range', 1.8);
    audio.sfxError();
    return false;
  }
  clearAllInputs();
  audio.sfxTacticsOpen();
  document.body.classList.add('tactics-open');
  renderTacticsOverlay();
  return true;
}

function executeTacticalStrike() {
  const sel = tactics.getSelectedTarget();
  if (!sel) { closeTactics(); return false; }
  const { enemy: en, part } = sel;
  const ld = combat.getLeader();
  const riskHitPen = Math.min(28, combat.hero.risk * 0.28);
  const riskCritBon = Math.min(35, combat.hero.risk * 0.35);
  const hitPct = Math.max(38, Math.min(99, part.hitBase - riskHitPen + (part.broken ? 10 : 0)));
  const critPct = Math.max(5, Math.min(95, part.critBase + riskCritBon));
  closeTactics();
  if (Math.random() * 100 > hitPct) {
    fx.popup(new THREE.Vector3(en.x, en.y + 2.5, en.z), 'DODGED', '#c0c8d8', camera);
    audio.sfxError();
    return false;
  }
  const isCrit = Math.random() * 100 <= critPct;
  const wp = WEAPONS[combat.hero.weaponIdx];
  const baseDmg = (34 + combat.hero.lv * 8) * wp.dmgMul;
  combat.damageRoomEnemy(en, baseDmg, camera, isCrit, part.dmgMul);
  if (!part.broken) {
    part.hp -= Math.round(baseDmg * part.dmgMul);
    if (part.hp <= 0) {
      part.hp = 0;
      part.broken = true;
      en.hitStun = Math.max(en.hitStun || 0, 1.35);
      combat.grantShards(1);
      combat.grantWeaponXp('both', 22, camera);
      if (quests.onPartBreak()) { audio.sfxQuestComplete?.(); showToast('Side quest ready: Tactical Surgeon!', 2.8); }
      fx.partBreakBurst(en.x, en.y, en.z);
      audio.sfxPartBreak();
      story.triggerBanter('partBreak');
      fx.popup(new THREE.Vector3(en.x, en.y + 3.4, en.z), `BROKEN: ${part.name}! +1 Shard`, '#ffe066', camera, true);
      showToast(`Part broken: ${part.name} · +1 Shard!`, 2.8);
    }
  }
  tactics.openChainWindow(Math.min(3, Math.floor(combat.getCombo().combo / 2)));
  return true;
}

function tryTriggerChainHit() {
  const ab = tactics.tryChainInput();
  if (!ab) return false;
  const ld = combat.getLeader();
  const pool = combat.getActiveEnemies().filter((e) => e.alive);
  if (!pool.length) return false;
  pool.sort((a, b) => Math.hypot(a.x - ld.x, a.z - ld.z) - Math.hypot(b.x - ld.x, b.z - ld.z));
  const tgt = pool[0];
  audio.sfxChainHit(ab.step);
  fx.chainFlash(tgt.x, tgt.y, tgt.z, ab.color);
  fx.popup(new THREE.Vector3(ld.x, ld.y + 2.9, ld.z), `CHAIN ${ab.step}! ${ab.name}`, ab.color, camera, true);
  const dmg = (28 + combat.hero.lv * 7) * ab.dmgMul;
  if (ab.aoe) {
    for (const en of pool) {
      if (Math.hypot(en.x - ld.x, en.z - ld.z) < 8.5) {
        combat.damageRoomEnemy(en, dmg, camera, Boolean(ab.guaranteeCrit), 1.0);
      }
    }
  } else {
    combat.damageRoomEnemy(tgt, dmg, camera, Boolean(ab.guaranteeCrit), 1.0);
  }
  if (ab.healPct > 0) {
    const hAmt = Math.round(ld.maxHp * ab.healPct);
    ld.hp = Math.min(ld.maxHp, ld.hp + hAmt);
    fx.popup(new THREE.Vector3(ld.x, ld.y + 2.1, ld.z), `+${hAmt} HP`, '#7dffb2', camera);
  }
  tactics.openChainWindow(Math.min(3, ab.step));
  return true;
}

// --- 6 Glass-Obsidian RPG Modals (Arsenal, Quests, Map, Co-op, Forge, Inn) ---
function closeModals() {
  state.activeModal = null;
  document.body.classList.remove('modal-open');
  ['forgeModal', 'innModal', 'mapModal', 'coopModal', 'arsenalModal', 'questsModal'].forEach((id) => $(id)?.classList.remove('open'));
}

function renderForgeModal() {
  const h = combat.hero;
  $('forgeEcon').textContent = `Borin · ${h.gold} Gold · ${h.shards} Shard(s)`;
  const wWrap = $('forgeWeapons');
  wWrap.innerHTML = '';
  WEAPONS.forEach((wp, i) => {
    const lv = h.weaponLevels[i] || 1;
    const costG = lv * 90, costS = lv;
    const card = document.createElement('div');
    card.className = 'rm-card';
    card.innerHTML = `<strong>${wp.icon} ${wp.name} · Lv.${lv}</strong><span>DMG +${(lv - 1) * 28}% · ${lv >= 5 ? 'MAX' : `${costG} Gold, ${costS} Shard`}</span>`;
    const btn = document.createElement('button');
    btn.className = 'rm-btn primary';
    btn.type = 'button';
    btn.textContent = lv >= 5 ? 'MAX' : 'Forge';
    btn.disabled = lv >= 5 || h.gold < costG || h.shards < costS;
    btn.addEventListener('click', () => {
      const res = combat.upgradeWeapon(i);
      showToast(res.msg, 2.2);
      if (res.ok) {
        if (quests.onForge()) { audio.sfxQuestComplete?.(); showToast('Side quest ready: Founder\'s Temper!', 2.8); }
        combat.saveToStorage();
      }
      renderForgeModal();
    });
    card.appendChild(btn);
    wWrap.appendChild(card);
  });

  const aWrap = $('forgeArmor');
  aWrap.innerHTML = '';
  const aCostG = (h.armorTier + 1) * 120, aCostS = h.armorTier + 1;
  const aCard = document.createElement('div');
  aCard.className = 'rm-card';
  aCard.innerHTML = `<strong>🛡 Levier Armor · Tier ${h.armorTier}/3</strong><span>-${h.armorTier * 14}% damage · +${h.armorTier * 40} HP</span>`;
  const aBtn = document.createElement('button');
  aBtn.className = 'rm-btn primary';
  aBtn.type = 'button';
  aBtn.textContent = h.armorTier >= 3 ? 'MYTHIC' : `Reinforce (${aCostG} Gold, ${aCostS} Shard)`;
  aBtn.disabled = h.armorTier >= 3 || h.gold < aCostG || h.shards < aCostS;
  aBtn.addEventListener('click', () => {
    const res = combat.craftArmor();
    showToast(res.msg, 2.4);
    if (res.ok) {
      if (quests.onForge()) { audio.sfxQuestComplete?.(); showToast('Side quest ready: Founder\'s Temper!', 2.8); }
      combat.saveToStorage();
    }
    renderForgeModal();
  });
  aCard.appendChild(aBtn);
  aWrap.appendChild(aCard);

  const rWrap = $('forgeRelics');
  rWrap.innerHTML = '';
  [
    ['none', 'None'],
    ['blade', 'Solar Blade (+22% DMG)'],
    ['aegis', 'Aegis (-15% DMG)'],
    ['sage', 'Sage Seal (+MP)'],
  ].forEach(([id, label]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `rm-btn${h.relicId === id ? ' active' : ''}`;
    b.textContent = label;
    b.addEventListener('click', () => {
      combat.equipRelic(id);
      combat.saveToStorage();
      renderForgeModal();
    });
    rWrap.appendChild(b);
  });
}

function renderInnModal() {
  const h = combat.hero;
  $('innEcon').textContent = `Lyra · ${h.gold} Gold · ${h.shards} Shard(s) · RISK ${h.risk}`;
  const sWrap = $('innShop');
  sWrap.innerHTML = '';
  [
    ['candy', 'Candy (+65% HP)', 35, h.candy],
    ['walnut', 'Faerie Walnut (+55% MP)', 45, h.walnut],
    ['veraRoot', 'Vera Root (RISK→0)', 55, h.veraRoot],
    ['elixir', 'Royal Elixir (100%)', 140, h.elixir],
  ].forEach(([kind, label, price, owned]) => {
    const card = document.createElement('div');
    card.className = 'rm-card';
    card.innerHTML = `<strong>${label}</strong><span>Owned: x${owned} · ${price} Gold</span>`;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'rm-btn primary';
    b.textContent = `Buy (${price} Gold)`;
    b.disabled = h.gold < price;
    b.addEventListener('click', () => {
      const res = combat.buyItem(kind);
      showToast(res.msg, 2.0);
      if (res.ok) combat.saveToStorage();
      renderInnModal();
    });
    card.appendChild(b);
    sWrap.appendChild(card);
  });

  const bWrap = $('innBounties');
  bWrap.innerHTML = '';
  h.bounties.forEach((bn) => {
    const have = h.bestiary[bn.id] || 0;
    const card = document.createElement('div');
    card.className = 'rm-card';
    card.innerHTML = `<strong>${bn.label}</strong><span>${have}/${bn.need} · +${bn.rewardGold} Gold, +${bn.rewardShards} Shard</span>`;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'rm-btn';
    b.textContent = bn.claimed ? 'Claimed ✓' : have >= bn.need ? 'Claim!' : 'In Progress';
    b.disabled = bn.claimed || have < bn.need;
    b.addEventListener('click', () => {
      const res = combat.claimBounty(bn.id);
      showToast(res.msg, 2.5);
      if (res.ok) {
        emitPortalEvent(`bounty_${bn.id}`, { type: 'complete', score: bn.rewardGold || 150, label: `Bounty: ${bn.label}` });
        combat.saveToStorage();
      }
      renderInnModal();
    });
    card.appendChild(b);
    bWrap.appendChild(card);
  });
}

function renderArsenalModal() {
  const h = combat.hero;
  const isPro = combat.isPrologueMode();
  const wrap = $('arsenalWeapons');
  wrap.innerHTML = '';
  [
    { key: 'yoann', title: '⚔ Yoann · Levier Blade', wxp: h.yoannWxp, skin: h.yoannSkin, skillIdx: h.yoannSkillIdx },
    { key: 'romain', title: '✦ Romain · XENO Scepter', wxp: h.romainWxp, skin: h.romainSkin, skillIdx: h.romainSkillIdx },
  ].forEach((row) => {
    const rk = getWeaponRank(isPro ? 600 : row.wxp);
    const card = document.createElement('div');
    card.className = 'rm-card';
    card.innerHTML = `<strong>${row.title} — Mastery Lv.${rk.rank}/5</strong><span>WXP: ${rk.wxp}${rk.isMax ? ' (MAX)' : `/${rk.nextMin}`} (${rk.pct}%)</span><div class="ars-bar"><div style="width:${rk.pct}%"></div></div>`;

    const skinSec = document.createElement('div');
    skinSec.className = 'rm-row';
    skinSec.style.marginTop = '4px';
    WEAPON_SKINS.forEach((sk) => {
      const locked = rk.rank < sk.reqRank && !isPro;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `rm-btn${row.skin === sk.id ? ' active' : ''}`;
      b.disabled = locked;
      b.innerHTML = `<span class="swatch" style="background:${sk.blade}"></span>${sk.name}${locked ? ` (Lv.${sk.reqRank})` : ''}`;
      b.addEventListener('click', () => {
        if (combat.setWeaponSkin(row.key, sk.id)) {
          combat.saveToStorage();
          showToast(`Skin: ${sk.name}`, 1.8);
          renderArsenalModal();
        }
      });
      skinSec.appendChild(b);
    });
    card.appendChild(skinSec);

    const skillSec = document.createElement('div');
    skillSec.className = 'rm-row';
    skillSec.style.marginTop = '6px';
    (WEAPON_SKILLS[row.key] || []).forEach((sk, idx) => {
      const locked = rk.rank < sk.reqRank && !isPro;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `rm-btn${row.skillIdx === idx ? ' active' : ''}`;
      b.disabled = locked;
      b.textContent = locked ? `🔒 ${sk.name} (Lv.${sk.reqRank})` : `⚡ ${sk.name} (${sk.mp} MP)`;
      b.title = sk.desc;
      b.addEventListener('click', () => {
        if (combat.selectWeaponSkill(row.key, idx)) {
          combat.saveToStorage();
          showToast(`Active skill [1]: ${sk.name}`, 1.8);
          renderArsenalModal();
        }
      });
      skillSec.appendChild(b);
    });
    card.appendChild(skillSec);

    const pDiv = document.createElement('div');
    pDiv.className = 'ars-passives';
    (WEAPON_PASSIVES[row.key] || []).forEach((p) => {
      const t = document.createElement('span');
      t.className = `ars-tag${p.rank <= rk.rank ? '' : ' lock'}`;
      t.textContent = `${p.rank <= rk.rank ? '✓' : '🔒'} Lv.${p.rank} ${p.name}`;
      t.title = p.desc;
      pDiv.appendChild(t);
    });
    card.appendChild(pDiv);
    wrap.appendChild(card);
  });

  const sWrap = $('arsenalSummons');
  sWrap.innerHTML = '';
  Object.values(SUMMON_DEFS).forEach((def) => {
    const unlocked = h.unlockedSummons.includes(def.id) || isPro;
    const card = document.createElement('div');
    card.className = 'rm-card';
    card.innerHTML = `<strong>${def.name}</strong><span>${unlocked ? def.desc : 'Unlock via quests / boss'}</span>`;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `rm-btn${h.activeSummon === def.id ? ' active' : ''}`;
    b.disabled = !unlocked;
    b.textContent = h.activeSummon === def.id ? 'Equipped ✓' : unlocked ? 'Select' : 'Locked';
    b.addEventListener('click', () => {
      h.activeSummon = def.id;
      audio.sfxRingSnap();
      combat.saveToStorage();
      renderArsenalModal();
    });
    card.appendChild(b);
    sWrap.appendChild(card);
  });
  const gPct = Math.floor(h.summonGauge);
  $('arsenalGaugeTxt').textContent = `Summon Gauge: ${gPct}%`;
  const invBtn = $('btnArsenalInvoke');
  if (invBtn) {
    invBtn.disabled = gPct < 100 || summons.isActive();
    invBtn.textContent = gPct >= 100 ? '🌟 Summon!' : `Gauge ${gPct}%`;
  }
}

function renderQuestsModal() {
  const trackedId = quests.getTrackedId();
  const mWrap = $('questsMain');
  mWrap.innerHTML = '';
  MAIN_QUEST_STAGES.forEach((st, idx) => {
    const cur = quests.getMainStage();
    const isCur = cur.id === st.id;
    const done = MAIN_QUEST_STAGES.indexOf(cur) > idx;
    const c = document.createElement('div');
    c.className = `q-card${done ? ' done' : isCur ? ' active' : ''}`;
    c.innerHTML = `<div class="q-info"><strong>${done ? '✓ ' : isCur ? '▸ ' : ''}${st.act} · ${st.title}</strong><span>${st.text}</span></div>`;
    if (isCur) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `rm-btn${trackedId === 'main' ? ' active' : ''}`;
      b.textContent = trackedId === 'main' ? 'Tracked ✓' : 'Track';
      b.addEventListener('click', () => { quests.trackQuest('main'); renderObjectiveUI(quests.getTrackedObjective(story.getObjective())); renderQuestsModal(); });
      c.appendChild(b);
    }
    mWrap.appendChild(c);
  });

  const sWrap = $('questsSide');
  sWrap.innerHTML = '';
  quests.getSideQuests().forEach((sq) => {
    const c = document.createElement('div');
    c.className = `q-card${sq.claimed ? ' done' : trackedId === sq.id ? ' active' : ''}`;
    c.innerHTML = `<div class="q-info"><strong>${sq.claimed ? '✓ ' : ''}${sq.title} (${sq.prog}/${sq.need})</strong><span>${sq.desc} · +${sq.rewardGold}G, +${sq.rewardShards} Shards, +${sq.rewardWxp} WXP${sq.unlockSummon ? ' · Leviathan-XENO' : ''}</span></div>`;
    const btns = document.createElement('div');
    btns.className = 'q-btns';
    if (!sq.claimed) {
      if (sq.done) {
        const cb = document.createElement('button');
        cb.type = 'button';
        cb.className = 'rm-btn primary';
        cb.textContent = 'Claim';
        cb.addEventListener('click', () => {
          const reward = quests.claimSideQuest(sq.id);
          if (reward) {
            combat.grantGold(reward.rewardGold);
            combat.grantShards(reward.rewardShards);
            combat.grantWeaponXp('both', reward.rewardWxp, camera);
            if (reward.unlockSummon) combat.unlockSummon(reward.unlockSummon);
            audio.sfxQuestComplete?.();
            emitPortalEvent(`quest_${sq.id}`, { type: 'complete', score: reward.rewardGold || 200, label: `Quest: ${reward.title}` });
            combat.saveToStorage();
            showToast(`Quest completed: ${reward.title}!`, 2.8);
            renderObjectiveUI(quests.getTrackedObjective(story.getObjective()));
            renderQuestsModal();
          }
        });
        btns.appendChild(cb);
      } else {
        const tb = document.createElement('button');
        tb.type = 'button';
        tb.className = `rm-btn${trackedId === sq.id ? ' active' : ''}`;
        tb.textContent = trackedId === sq.id ? 'Tracked ✓' : 'Track';
        tb.addEventListener('click', () => {
          quests.trackQuest(sq.id);
          renderObjectiveUI(quests.getTrackedObjective(story.getObjective()));
          renderQuestsModal();
        });
        btns.appendChild(tb);
      }
    }
    c.appendChild(btns);
    sWrap.appendChild(c);
  });
}

function renderMapModal() {
  const h = combat.hero;
  const ovWrap = $('mapOverworld');
  ovWrap.innerHTML = '';
  [
    ['village', 'Hamlet'],
    ['bridge', 'Bridge'],
    ['ruins', 'Ruins'],
    ['boss', 'Sanctuary'],
    ['desert', 'Ochre Desert'],
    ['tundra', 'Boreal Tundra'],
    ['volcano', 'Caldera'],
    ['storm', 'Storm Marsh'],
  ].forEach(([id, label]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'rm-btn';
    b.textContent = label;
    b.addEventListener('click', () => {
      if (combat.isPrologueMode()) combat.exitPrologueMode();
      if (interiors.isIndoors()) exitInterior();
      closeModals();
      combat.teleportZone(id);
      snapOverworldCamera();
      if (id === 'boss') { story.state.bossIntroPlayed = true; story.skipDialogue(); }
      showToast(`Fast travel: ${label}`, 2.0);
    });
    ovWrap.appendChild(b);
  });

  const inWrap = $('mapInteriors');
  inWrap.innerHTML = '';
  [
    ['forge', 'Forge'],
    ['inn', 'Inn'],
    ['archives', 'Archives'],
    ['dungeon1', 'Catacombs I'],
    ['dungeon2', 'Catacombs II'],
    ['dungeon3', 'Archon III'],
    ['prologue', 'Lv.50 Prologue'],
  ].forEach(([id, label]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `rm-btn${interiors.getActiveId() === id ? ' active' : ''}`;
    b.textContent = label;
    b.addEventListener('click', () => {
      if (id === 'prologue') startPrologue();
      else {
        if (combat.isPrologueMode()) combat.exitPrologueMode();
        enterInterior(id);
      }
    });
    inWrap.appendChild(b);
  });

  const beWrap = $('mapBestiary');
  beWrap.innerHTML = '';
  [
    ['rabite', 'Rabite'],
    ['golem', 'Golem'],
    ['wraith', 'Runic Wraith'],
    ['boss', 'Vespera'],
    ['archon', 'Obsidian Archon'],
  ].forEach(([k, label]) => {
    const c = document.createElement('div');
    c.className = 'rm-card';
    c.innerHTML = `<strong>${label}</strong><span>Defeated: ${h.bestiary[k] || 0}</span>`;
    beWrap.appendChild(c);
  });
  $('mapStatus').textContent = `${h.discoveredZones.size} zones · ${(h.openedChests || []).length} chests opened · ${h.dungeonCleared ? 'Catacombs cleared ✓' : 'Catacombs active'}`;
}

function renderCoopModal() {
  const st = multiplayer.getStatus();
  $('coopStatus').textContent =
    `ID: ${st.peerId} · Tab Peers: ${st.tabPeers} · AI Aria: ${st.ariaActive ? 'Active' : 'Off'} · Local 2P: ${st.local2P ? 'ON' : 'OFF'} · WebRTC: ${st.rtcConnected ? `Connected (${st.pingMs} ms)` : 'Ready'}`;
  $('btnCoopAria').classList.toggle('active', st.ariaActive);
  $('btnCoopAria').textContent = st.ariaActive ? 'Dismiss Aria (AI)' : 'Summon Aria (AI)';
  $('btnCoopLocal').classList.toggle('active', st.local2P);
  $('btnCoopLocal').textContent = st.local2P ? 'Local 2P: ON' : 'Local 2P (Arrows/Gamepad)';
}

function openModal(kind) {
  if (cutscene.isActive() || $('victoryOverlay')?.classList.contains('open') || $('gameOverOverlay')?.classList.contains('open')) return false;
  closeTactics();
  ring.open(false);
  updateRingLabel();
  closeModals();
  clearAllInputs();
  const map = {
    forge: ['forgeModal', renderForgeModal],
    inn: ['innModal', renderInnModal],
    map: ['mapModal', renderMapModal],
    coop: ['coopModal', renderCoopModal],
    arsenal: ['arsenalModal', renderArsenalModal],
    quests: ['questsModal', renderQuestsModal],
  };
  const entry = map[kind];
  if (!entry) return false;
  state.activeModal = kind;
  document.body.classList.add('modal-open');
  entry[1]();
  $(entry[0])?.classList.add('open');
  return true;
}

// --- Contextual Prompt & Interact Dispatcher ---
function getActivePromptInfo(isTouch = false) {
  if (story.isDialogueOpen() || ring.isOpen() || isOverlayBlocking()) return null;
  const ld = combat.getLeader();
  const def = interiors.getActive();
  if (def) {
    if (def.exitPos && Math.hypot(ld.x - def.exitPos[0], ld.z - def.exitPos[1]) < 2.3) {
      return { label: isTouch ? 'Exit to Levier' : '[E] Exit to Levier', shortTag: 'EXIT', action: () => exitInterior() };
    }
    if (def.prevPos && Math.hypot(ld.x - def.prevPos[0], ld.z - def.prevPos[1]) < 2.4) {
      return { label: isTouch ? 'Previous Floor' : '[E] Previous Floor', shortTag: 'UP', action: () => enterInterior(def.prevId) };
    }
    if (def.nextPos && Math.hypot(ld.x - def.nextPos[0], ld.z - def.nextPos[1]) < 2.4) {
      return {
        label: isTouch ? 'Descend to Next Floor' : '[E] Next Floor',
        shortTag: 'BAS',
        action: () => {
          if (def.id === 'dungeon1' && !(combat.hero.dungeonSwitches[0] && combat.hero.dungeonSwitches[1])) {
            showToast('Activate both crystal switches!', 2.4);
            audio.sfxError();
            return false;
          }
          return enterInterior(def.nextId);
        },
      };
    }
    if (def.id === 'forge' && Math.hypot(ld.x - 1.2, ld.z + 2.6) < 3.6) {
      return { label: isTouch ? 'Aether Forge · Borin' : '[E] Aether Forge · Borin', shortTag: 'FORGE', action: () => openModal('forge') };
    }
    if (def.id === 'inn' && (Math.hypot(ld.x - 0.4, ld.z + 4.3) < 3.8 || Math.hypot(ld.x, ld.z + 2.5) < 3.2)) {
      return { label: isTouch ? 'Oak Inn · Lyra & Bounties' : '[E] Oak Inn · Lyra & Bounties', shortTag: 'INN', action: () => openModal('inn') };
    }
    if (def.id === 'archives') {
      if (Math.hypot(ld.x - 2.4, ld.z + 2.8) < 3.4) {
        return { label: isTouch ? 'Orin · Map & Bestiary' : '[E] Orin · Map & Bestiary', shortTag: 'MAP', action: () => openModal('map') };
      }
      if (Math.hypot(ld.x + 4.2, ld.z + 2.0) < 3.2) {
        return { label: isTouch ? 'Co-op Crystal' : '[E] Co-op Crystal', shortTag: 'CO-OP', action: () => openModal('coop') };
      }
    }
    if (def.id === 'dungeon1') {
      const swPos = [[-5.5, 0], [5.5, 0]];
      for (let i = 0; i < 2; i++) {
        if (!combat.hero.dungeonSwitches[i] && Math.hypot(ld.x - swPos[i][0], ld.z - swPos[i][1]) < 2.5) {
          return {
            label: isTouch ? `Activate Switch ${i + 1}` : `[E] Activate Switch ${i + 1}`,
            shortTag: 'SCEAU',
            action: () => {
              combat.hero.dungeonSwitches[i] = true;
              audio.sfxSealActivate();
              fx.sealBeam(swPos[i][0], 0, swPos[i][1], '#46f5c8');
              const both = combat.hero.dungeonSwitches[0] && combat.hero.dungeonSwitches[1];
              showToast(both ? 'Catacombs portcullis raised!' : `Switch ${i + 1}/2 activated`, 2.5);
              return true;
            },
          };
        }
      }
      if (!combat.hero.dungeonChests.dungeon1 && Math.hypot(ld.x - 6.4, ld.z + 6.4) < 2.7) {
        return {
          label: isTouch ? 'Open Runic Chest' : '[E] Open Runic Chest',
          shortTag: 'CHEST',
          action: () => {
            combat.markChestOpened('dungeon1');
            interiors.setDungeonChestOpened('dungeon1', true);
            combat.grantGold(160); combat.grantShards(2); combat.hero.elixir++;
            audio.sfxChest();
            fx.levelUpPillar(6.4, 0, -6.4);
            showToast('Chest: +160 Gold, +2 Shards, +1 Elixir!', 2.8);
            combat.saveToStorage();
            return true;
          },
        };
      }
    }
    if (def.id === 'dungeon2') {
      if (Math.hypot(ld.x, ld.z - 0.6) < 2.8) {
        return {
          label: isTouch ? 'Altar of Risk (Heal & RISK→0)' : '[E] Altar of Risk',
          shortTag: 'AUTEL',
          action: () => {
            combat.hero.risk = 0;
            combat.hero.hp = combat.hero.maxHp; combat.hero.mp = combat.hero.maxMp;
            combat.mage.hp = combat.mage.maxHp; combat.mage.mp = combat.mage.maxMp;
            audio.sfxHeal();
            fx.healColumn(0, 0, 0.6);
            showToast('Altar of Risk: 100% HP/MP & RISK → 0!', 2.4);
            return true;
          },
        };
      }
      if (!combat.hero.dungeonChests.dungeon2 && Math.hypot(ld.x + 7.0, ld.z + 7.2) < 2.7) {
        return {
          label: isTouch ? 'Open Abyssal Chest' : '[E] Abyssal Chest',
          shortTag: 'CHEST',
          action: () => {
            combat.markChestOpened('dungeon2');
            interiors.setDungeonChestOpened('dungeon2', true);
            combat.grantGold(220); combat.grantShards(2); combat.hero.veraRoot += 2;
            audio.sfxChest();
            fx.levelUpPillar(-7.0, 0, -7.2);
            showToast('Chest: +220 Gold, +2 Shards, +2 Vera Roots!', 2.8);
            combat.saveToStorage();
            return true;
          },
        };
      }
    }
    return null;
  }

  // Gold Saucer Arcade Promenade (pick closest portal within radius so adjacent prompts never conflict)
  let bestArcade = null;
  let bestArcadeDist = Infinity;
  for (const ap of ARCADE_PORTALS) {
    const d = Math.hypot(ld.x - ap.x, ld.z - ap.z);
    if (d < ap.radius && d < bestArcadeDist) {
      bestArcade = ap;
      bestArcadeDist = d;
    }
  }
  if (bestArcade) {
    return {
      label: isTouch ? `Enter: ${bestArcade.label}` : `[E] Enter: ${bestArcade.label}`,
      shortTag: bestArcade.shortTag,
      action: () => enterArcadePortal(bestArcade),
    };
  }
  // Overworld portals (3 enterable buildings + Catacombs entrance)
  for (const p of OVERWORLD_PORTALS) {
    if (Math.hypot(ld.x - p.x, ld.z - p.z) < p.radius) {
      return {
        label: isTouch ? `Enter: ${p.label}` : `[E] Enter: ${p.label}`,
        shortTag: p.shortTag,
        action: () => enterInterior(p.id),
      };
    }
  }
  // Extra bonus chests in West Grove / East Camp
  if (world.extraChests) {
    for (const ec of world.extraChests) {
      if (!ec.opened && Math.hypot(ld.x - ec.x, ld.z - ec.z) < 3.0) {
        return {
          label: isTouch ? `Open ${ec.label}` : `[E] Open ${ec.label}`,
          shortTag: 'CHEST',
          action: () => {
            world.setExtraChestOpened(ec.id, true);
            combat.markChestOpened(ec.id);
            combat.grantGold(ec.gold); combat.grantShards(ec.shards);
            combat.grantWeaponXp('both', 18, camera);
            if (quests.onChest(ec.id)) {
              audio.sfxQuestComplete?.();
              showToast(`${ec.label}: Side quest ready!`, 2.8);
            } else {
              showToast(`${ec.label}: +${ec.gold} Gold, +${ec.shards} Shards!`, 2.6);
            }
            audio.sfxChest();
            fx.levelUpPillar(ec.x, ld.y, ec.z);
            combat.saveToStorage();
            return true;
          },
        };
      }
    }
  }
  // Tundra Boreal Crystal (unlocks Léviathan-XENO!)
  if (!combat.hero.tundraCrystalLit && world.tundraCrystal && Math.hypot(ld.x + 34.0, ld.z + 14.0) < 3.8) {
    return {
      label: isTouch ? 'Awaken Boreal Crystal' : '[E] Awaken Boreal Crystal',
      shortTag: 'CRISTAL',
      action: () => {
        combat.hero.tundraCrystalLit = true;
        world.tundraCrystal.material.emissive.set('#46f5e6');
        world.tundraCrystal.material.emissiveIntensity = 1.4;
        quests.onTundraCrystal();
        combat.unlockSummon('leviathan');
        audio.sfxSealActivate();
        fx.levelUpPillar(-34.0, ld.y, -14.0);
        showToast('Boreal Crystal awakened! Leviathan-XENO unlocked!', 3.2);
        combat.saveToStorage();
        return true;
      },
    };
  }
  // Fast-travel camp crystal
  if (world.campCrystal && Math.hypot(ld.x - 19.0, ld.z - 21.5) < 3.0) {
    return { label: isTouch ? 'Waystone' : '[E] Waystone', shortTag: 'MAP', action: () => openModal('map') };
  }
  const base = combat.getPromptInfo(isTouch);
  return base ? { ...base, action: () => combat.interact(camera) } : null;
}

function performInteract() {
  const info = getActivePromptInfo(isCoarse);
  if (info?.action) return info.action();
  return combat.interact(camera);
}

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
    showToast('Levier Hamlet', 2.2);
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
  snapOverworldCamera();
  story.startIntro();
} else if (sceneParam === 'bridge') {
  combat.teleportZone('bridge');
  snapOverworldCamera();
  story.state.introPlayed = true;
} else if (sceneParam === 'ruins') {
  combat.teleportZone('ruins');
  snapOverworldCamera();
  story.state.introPlayed = true;
  story.state.elderTalked = true;
  renderObjectiveUI(quests.getTrackedObjective(story.getObjective()));
} else if (['desert', 'tundra', 'volcano', 'storm'].includes(sceneParam)) {
  combat.teleportZone(sceneParam);
  snapOverworldCamera();
  story.state.introPlayed = true;
  renderObjectiveUI(quests.getTrackedObjective(story.getObjective()));
} else if (sceneParam === 'prologue') {
  story.state.introPlayed = true;
  startPrologue();
  story.skipDialogue();
} else if (sceneParam === 'arsenal') {
  combat.teleportZone('village');
  snapOverworldCamera();
  story.state.introPlayed = true;
  openModal('arsenal');
} else if (sceneParam === 'quests') {
  combat.teleportZone('village');
  snapOverworldCamera();
  story.state.introPlayed = true;
  openModal('quests');
} else if (sceneParam === 'summon') {
  combat.teleportZone('boss');
  snapOverworldCamera();
  story.state.introPlayed = true;
  story.state.bossIntroPlayed = true;
  combat.hero.activeSummon = 'valkyrie';
  combat.hero.unlockedSummons = ['phoenix', 'leviathan', 'valkyrie'];
  combat.hero.summonGauge = 100;
  triggerSummon(true);
} else if (sceneParam === 'boss') {
  combat.teleportZone('boss');
  snapOverworldCamera();
  story.state.introPlayed = true;
  story.state.bossIntroPlayed = true;
  renderObjectiveUI(story.getObjective());
} else if (sceneParam === 'ring') {
  combat.teleportZone('ruins');
  snapOverworldCamera();
  story.state.introPlayed = true;
  ring.open(true);
  updateRingLabel();
} else if (sceneParam === 'victory') {
  combat.teleportZone('boss');
  snapOverworldCamera();
  story.state.introPlayed = true;
  story.state.bossIntroPlayed = true;
  story.state.act = 4;
  story.state.elapsed = 112;
  openVictoryModal(story.computeRank(12, 3));
} else if (sceneParam === 'gameover') {
  combat.teleportZone('boss');
  snapOverworldCamera();
  story.state.introPlayed = true;
  story.state.bossIntroPlayed = true;
  combat.setGameOverDemo();
} else if (sceneParam === 'gameplay') {
  combat.teleportZone('village');
  snapOverworldCamera();
  story.state.introPlayed = true;
  if (coopParam === 'join') showToast('Multi-tab Co-op connected!', 2.4);
} else if (['forge', 'inn', 'archives', 'dungeon1', 'dungeon2', 'dungeon3'].includes(sceneParam)) {
  story.state.introPlayed = true;
  enterInterior(sceneParam);
} else if (sceneParam === 'tactics') {
  story.state.introPlayed = true;
  enterInterior('dungeon3');
  openTactics();
} else {
  const retPos = consumeReturnPosition();
  if (retPos) {
    story.state.introPlayed = true;
    state.started = true;
    if (retPos.interiorId) {
      enterInterior(retPos.interiorId);
      combat.setRoomMode(retPos.interiorId, [retPos.x, retPos.z]);
    } else {
      combat.setRoomMode(null, [retPos.x, retPos.z]);
      state.lastZone = getZoneName(retPos.z, retPos.x);
      snapOverworldCamera();
    }
    const matchedPortal = ARCADE_PORTALS.find((p) => p.id === retPos.portalId);
    showToast(matchedPortal ? `Returned from ${matchedPortal.label}` : 'Welcome back to Levier Hamlet', 2.4);
  }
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
  showToast('Chapter I · Levier Hamlet', 2.4);
  if (!story.state.introPlayed) story.startIntro();
}

$('btnStart').addEventListener('click', () => {
  if (!story.state.introPlayed && !sceneParam && !combat.hero.prologueDone) startPrologue();
  else startGame(false);
});
$('btnOpening')?.addEventListener('click', () => startGame(false));
$('btnSkipIntro')?.addEventListener('click', () => startGame(true));
$('btnSkipPrologue')?.addEventListener('click', () => finishPrologue(true));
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
  document.body.classList.remove('in-prologue');
  combat.restart();
  syncChestVisuals();
  renderObjectiveUI(quests.getTrackedObjective(story.getObjective()));
  state.totalSe3 = 0;
  state.freeExplore = false;
  $('victoryOverlay')?.classList.remove('open');
  showToast('New Game · Chapter I', 2.4);
  story.startIntro();
});
$('btnExplore')?.addEventListener('click', () => {
  state.freeExplore = true;
  $('victoryOverlay')?.classList.remove('open');
  showToast('Free exploration of the Sanctuary', 2.4);
});
$('btnRetryZone')?.addEventListener('click', () => {
  audio.unlock();
  closeGameOverModal();
  combat.reviveCheckpoint();
});
$('btnRetryAll')?.addEventListener('click', () => {
  audio.unlock();
  closeGameOverModal();
  document.body.classList.remove('in-prologue');
  combat.restart();
  syncChestVisuals();
  renderObjectiveUI(quests.getTrackedObjective(story.getObjective()));
  state.totalSe3 = 0;
  state.freeExplore = false;
  showToast('New Game · Chapter I', 2.4);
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
    performInteract();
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
$('btnMenuMobile')?.addEventListener('click', () => {
  audio.unlock();
  if (!state.started) startGame(true);
  state.activeModal ? closeModals() : openModal('arsenal');
});
$('btnArsenal')?.addEventListener('click', () => {
  audio.unlock();
  if (!state.started) startGame(true);
  state.activeModal === 'arsenal' ? closeModals() : openModal('arsenal');
});
$('btnQuests')?.addEventListener('click', () => {
  audio.unlock();
  if (!state.started) startGame(true);
  state.activeModal === 'quests' ? closeModals() : openModal('quests');
});
$('questBox')?.addEventListener('click', () => {
  audio.unlock();
  if (!state.started || cutscene.isActive()) return;
  state.activeModal === 'quests' ? closeModals() : openModal('quests');
});
$('btnSkill')?.addEventListener('click', () => {
  audio.unlock();
  if (!cutscene.isActive() && !isOverlayBlocking() && !story.isDialogueOpen() && !ring.isOpen()) combat.castWeaponSkill(camera);
});
$('btnSummon')?.addEventListener('click', () => {
  audio.unlock();
  if (!cutscene.isActive() && !isOverlayBlocking() && !story.isDialogueOpen()) triggerSummon(false);
});
$('btnArsenalInvoke')?.addEventListener('click', () => { audio.unlock(); triggerSummon(false); });
$('btnMap')?.addEventListener('click', () => {
  audio.unlock();
  if (!state.started) startGame(true);
  state.activeModal === 'map' ? closeModals() : openModal('map');
});
$('btnCoop')?.addEventListener('click', () => {
  audio.unlock();
  if (!state.started) startGame(true);
  state.activeModal === 'coop' ? closeModals() : openModal('coop');
});
$('btnTact')?.addEventListener('click', () => {
  audio.unlock();
  if (!state.started) startGame(true);
  tactics.isOpen() ? closeTactics() : openTactics();
});
$('minimapWrap')?.addEventListener('click', () => {
  audio.unlock();
  if (!state.started || cutscene.isActive()) return;
  state.activeModal === 'map' ? closeModals() : openModal('map');
});
$('chainHud')?.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  audio.unlock();
  tryTriggerChainHit();
});
$('tactPrevEnemy')?.addEventListener('click', () => { tactics.cycleEnemy(-1); audio.sfxRingMove(); renderTacticsOverlay(); });
$('tactNextEnemy')?.addEventListener('click', () => { tactics.cycleEnemy(1); audio.sfxRingMove(); renderTacticsOverlay(); });
$('tactClose')?.addEventListener('click', () => closeTactics());
$('tactStrike')?.addEventListener('click', () => { audio.unlock(); executeTacticalStrike(); });

// Modal controls
document.querySelectorAll('[data-close-modal]').forEach((el) => el.addEventListener('click', closeModals));
document.querySelectorAll('[data-open-modal]').forEach((el) => {
  el.addEventListener('click', () => {
    audio.unlock();
    openModal(el.getAttribute('data-open-modal'));
  });
});
['forgeModal', 'innModal', 'mapModal', 'coopModal', 'arsenalModal', 'questsModal'].forEach((id) => {
  $(id)?.addEventListener('click', (e) => { if (e.target.id === id) closeModals(); });
});
$('btnInnRest')?.addEventListener('click', () => {
  audio.unlock();
  const res = combat.restAtInn();
  showToast(res.msg, 2.5);
  combat.saveToStorage();
  renderInnModal();
});
$('btnSaveGame')?.addEventListener('click', () => {
  combat.saveToStorage();
  audio.sfxSealActivate();
  showToast('Game saved locally!', 2.2);
});
$('btnResetSave')?.addEventListener('click', () => {
  combat.resetSave();
  showToast('Local save cleared', 2.2);
  renderMapModal();
});
$('btnCoopTab')?.addEventListener('click', () => multiplayer.openSecondTab());
$('btnCoopAria')?.addEventListener('click', () => {
  audio.unlock();
  const on = multiplayer.togglePhantomAlly(combat.getLeader());
  showToast(on ? 'Aria (Astral Blade) summoned!' : 'Aria dismissed', 2.4);
  if (on) { audio.sfxSealActivate(); story.triggerBanter('coopJoin'); }
  renderCoopModal();
});
$('btnCoopLocal')?.addEventListener('click', () => {
  const on = multiplayer.toggleLocal2P();
  showToast(on ? 'Local 2P Co-op ON (Arrows / Enter / Gamepad)' : 'Local 2P Co-op OFF', 2.8);
  renderCoopModal();
});
document.querySelectorAll('[data-emote]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const g = btn.getAttribute('data-emote');
    multiplayer.sendEmote(g, combat.getLeader());
    showToast(`Emote sent: ${g}`, 1.4);
  });
});
$('btnRtcOffer')?.addEventListener('click', async () => {
  try {
    $('rtcCodeBox').value = 'Generating WebRTC…';
    const code = await multiplayer.createOfferCode();
    $('rtcCodeBox').value = code;
    showToast('WebRTC Offer created! Copy it to your ally', 2.8);
  } catch (err) {
    showToast(`WebRTC Error: ${err.message}`, 2.8);
  }
});
$('btnRtcAcceptOffer')?.addEventListener('click', async () => {
  try {
    const ans = await multiplayer.acceptOfferCode($('rtcCodeBox').value);
    $('rtcCodeBox').value = ans;
    showToast('Answer generated! Send it back to the host', 2.8);
  } catch (err) {
    showToast(`Invalid offer: ${err.message}`, 2.8);
  }
});
$('btnRtcAcceptAnswer')?.addEventListener('click', async () => {
  try {
    await multiplayer.acceptAnswerCode($('rtcCodeBox').value);
    showToast('WebRTC P2P connected!', 2.8);
    renderCoopModal();
  } catch (err) {
    showToast(`Invalid answer: ${err.message}`, 2.8);
  }
});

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
  const ok = it.id === 'skill'
    ? combat.castWeaponSkill(camera)
    : it.id === 'summon'
      ? triggerSummon(false)
      : combat.castSpell(it.id, camera);
  if (ok) {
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

// Input listeners bound to hoisted state above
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
  // 4. RPG Modal guard
  if (state.activeModal) {
    if (e.code === 'Escape') closeModals();
    return;
  }
  // 5. Tactics Battle Sphere controls
  if (tactics.isOpen()) {
    if (e.code === 'Escape' || e.code === 'KeyV' || e.code === 'KeyT') closeTactics();
    else if (e.code === 'ArrowLeft' || e.code === 'KeyA') { tactics.cycleEnemy(-1); audio.sfxRingMove(); renderTacticsOverlay(); }
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') { tactics.cycleEnemy(1); audio.sfxRingMove(); renderTacticsOverlay(); }
    else if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyJ') executeTacticalStrike();
    else if (e.code === 'ArrowUp' || e.code === 'KeyW') { const sel = tactics.getSelectedTarget(); if (sel) { tactics.selectPart(sel.partIdx - 1); audio.sfxRingSnap(); renderTacticsOverlay(); } }
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') { const sel = tactics.getSelectedTarget(); if (sel) { tactics.selectPart(sel.partIdx + 1); audio.sfxRingSnap(); renderTacticsOverlay(); } }
    return;
  }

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
  if ((e.code === 'Space' || e.code === 'KeyJ') && tactics.getChainState().active) {
    if (tryTriggerChainHit()) return;
  }
  if (e.code === 'Tab' || e.code === 'KeyQ') { ring.open(true); audio.sfxRingOpen(); updateRingLabel(); }
  else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyK') { dodgeQueued = true; }
  else if (e.code === 'KeyF') { parryQueued = true; }
  else if (e.code === 'KeyC') { combat.swapLeader(camera); }
  else if (e.code === 'KeyE') { performInteract(); }
  else if (e.code === 'KeyM') { openModal('map'); }
  else if (e.code === 'KeyU') { openModal('arsenal'); }
  else if (e.code === 'KeyL') { openModal('quests'); }
  else if (e.code === 'Digit1') { combat.castWeaponSkill(camera); }
  else if (e.code === 'KeyG') { triggerSummon(false); }
  else if (e.code === 'KeyV' || e.code === 'KeyT') { openTactics(); }
  else if (e.code === 'KeyH') { state.hitboxes = !state.hitboxes; combat.setHitboxes(state.hitboxes); applyUIState(); }
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (cutscene.isActive() || combat.isGameOver() || isOverlayBlocking()) return;
  if (!ring.isOpen() && !story.isDialogueOpen() && (e.code === 'Space' || e.code === 'KeyJ') && !combat.getLeader().charging && state.started) {
    if (tactics.getChainState().active && tryTriggerChainHit()) return;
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
  if (tactics.getChainState().active && tryTriggerChainHit()) return;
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
$('mSkill')?.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (cutscene.isActive() || isOverlayBlocking() || story.isDialogueOpen() || ring.isOpen()) return;
  audio.unlock(); combat.castWeaponSkill(camera);
});
$('mRing')?.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (cutscene.isActive() || isOverlayBlocking() || story.isDialogueOpen()) return;
  audio.unlock();
  ring.open(!ring.isOpen());
  if (ring.isOpen()) audio.sfxRingOpen();
  updateRingLabel();
});
$('mTact')?.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (cutscene.isActive() || story.isDialogueOpen()) return;
  audio.unlock();
  tactics.isOpen() ? closeTactics() : openTactics();
});
$('mUse')?.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (cutscene.isActive() || isOverlayBlocking() || story.isDialogueOpen() || ring.isOpen()) return;
  audio.unlock(); performInteract();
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
  $('heroHpTxt').textContent = `${Math.round(h.hp)}/${h.maxHp}`;
  $('heroMpFill').style.width = `${(h.mp / h.maxMp) * 100}%`;
  $('heroMpTxt').textContent = `${Math.floor(h.mp)}`;
  $('heroLv').textContent = `Lv.${h.lv}`;
  const wLv = h.weaponLevels[h.weaponIdx] || 1;
  $('heroWpn').textContent = `${WEAPONS[h.weaponIdx].icon} ${WEAPONS[h.weaponIdx].name}${wLv > 1 ? ` +${wLv - 1}` : ''}`;
  const econEl = $('heroEcon');
  if (econEl) econEl.textContent = `${h.gold}G · ✦${h.shards}`;
  const riskFill = $('riskFill');
  if (riskFill) riskFill.style.width = `${Math.min(100, h.risk)}%`;
  const riskTxt = $('riskTxt');
  if (riskTxt) riskTxt.textContent = `R${h.risk}`;
  const stFill = $('staminaFill');
  stFill.style.width = `${h.stamina}%`;
  stFill.classList.toggle('ready', h.stamina >= 99);
  stFill.classList.toggle('charge', h.chargeTier >= 1);
  $('staminaTxt').textContent = h.chargeTier > 0 ? `CH.${h.chargeTier}` : `${Math.round(h.stamina)}%`;

  $('mageHpFill').style.width = `${(m.hp / m.maxHp) * 100}%`;
  $('mageHpTxt').textContent = `${Math.round(m.hp)}/${m.maxHp}`;
  $('mageMpFill').style.width = `${(m.mp / m.maxMp) * 100}%`;
  $('mageMpTxt').textContent = `${Math.floor(m.mp)}`;
  const mStFill = $('mageStaminaFill');
  if (mStFill) {
    mStFill.style.width = `${m.stamina}%`;
    mStFill.classList.toggle('ready', m.stamina >= 99);
  }

  // Evolving Weapon Mastery Rank badges & WXP progress bars
  const isPro = combat.isPrologueMode();
  const yRk = getWeaponRank(isPro ? 600 : h.yoannWxp);
  const rRk = getWeaponRank(isPro ? 600 : h.romainWxp);
  if ($('yoannRank')) $('yoannRank').textContent = `M.${yRk.rank}`;
  if ($('romainRank')) $('romainRank').textContent = `M.${rRk.rank}`;
  if ($('yoannWxpFill')) $('yoannWxpFill').style.width = `${yRk.pct}%`;
  if ($('romainWxpFill')) $('romainWxpFill').style.width = `${rRk.pct}%`;

  // Climate Pill & Weapon Skill / Summon Quick Action Strip
  const activeDef = interiors.getActive();
  const curClimate = activeDef?.id === 'prologue' ? 'citadel' : activeDef ? 'temperate' : getClimateAt(ld.x, ld.z);
  const clEl = $('climatePill');
  if (clEl) {
    const clMap = {
      temperate: '🌿 Temperate', desert: '☀ Desert', tundra: '❄ Tundra',
      volcano: '🌋 Caldera', storm: '⛈ Storms', citadel: '✨ Citadel',
    };
    clEl.textContent = clMap[curClimate] || '🌿 Temperate';
    clEl.className = curClimate === 'temperate' ? '' : curClimate;
  }
  const btnSk = $('btnSkill');
  if (btnSk) {
    const sKey = ld.id === 'romain' ? 'romain' : 'yoann';
    const skIdx = ld.id === 'romain' ? h.romainSkillIdx : h.yoannSkillIdx;
    const sk = (WEAPON_SKILLS[sKey] || [])[skIdx] || WEAPON_SKILLS[sKey][0];
    btnSk.textContent = sk ? `⚡ ${sk.name.split(' ')[0]} [1] · ${sk.mp}` : '⚡ SKILL [1]';
  }
  const btnSum = $('btnSummon');
  if (btnSum) {
    const gPct = Math.floor(h.summonGauge);
    btnSum.classList.toggle('ready', gPct >= 100 && !summons.isActive());
    btnSum.textContent = gPct >= 100 ? '🌟 SUMMON [G]!' : `🌟 SUMMON [G] · ${gPct}%`;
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

  // Combo Badge & Style Rank Badge
  const { combo } = combat.getCombo();
  const cEl = $('comboBadge');
  if (cEl) {
    cEl.classList.toggle('show', combo >= 2);
    if (combo >= 2) cEl.textContent = `${combo} HIT · x${(1 + Math.min(0.45, combo * 0.045)).toFixed(2)}`;
  }
  const sr = tactics.getStyleRank();
  const sEl = $('styleBadge');
  if (sEl) {
    sEl.classList.toggle('show', sr.score >= 8);
    if (sr.score >= 8) {
      $('styleRankChar').textContent = sr.rank;
      $('styleLbl').textContent = `STYLE ${sr.score}`;
    }
  }

  // Chain-Timing (!) HUD
  const ch = tactics.getChainState();
  const chEl = $('chainHud');
  if (chEl) {
    chEl.classList.toggle('show', ch.active && !isOverlayBlocking());
    chEl.classList.toggle('sweet', ch.inSweetSpot);
    if (ch.active) {
      $('chainText').textContent = `! ${ch.nextName.toUpperCase()} [${isCoarse ? 'ATK' : 'SPACE'}]`;
      $('chainBarFill').style.width = `${Math.max(0, (1 - ch.progress) * 100)}%`;
    }
  }

  // Tappable interact prompt & glowing contextual mobile ACT button
  const pInfo = getActivePromptInfo(isCoarse);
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

  // Boss HP Bar (overworld Vespera, Catacombs Floor 3 Obsidian Archon, OR Prologue Archonte Prime)
  const archon = (activeDef?.id === 'dungeon3' || activeDef?.id === 'prologue')
    ? combat.roomEnemies.find((e) => e.isArchon && e.alive)
    : null;
  const showVespera = !activeDef && combat.boss && combat.boss.alive && ld.z < -10.5 && story.isBarrierOpen();
  const showBoss = Boolean(showVespera || archon);
  $('bossBar').classList.toggle('show', showBoss);
  document.body.classList.toggle('boss-active', showBoss);
  if (archon) {
    const bn = document.querySelector('#bossBar .boss-name');
    if (bn) bn.textContent = archon.isArchonPrime ? 'Archon Prime · Celestial Citadel (Lv.50)' : 'Obsidian Archon · Catacombs III';
    $('bossHpFill').style.width = `${Math.max(0, (archon.hp / archon.maxHp) * 100)}%`;
  } else if (showVespera) {
    const bn = document.querySelector('#bossBar .boss-name');
    if (bn) bn.textContent = 'Vespera · Sovereign of the Levier-IA Sanctuary';
    $('bossHpFill').style.width = `${Math.max(0, (combat.boss.hp / combat.boss.maxHp) * 100)}%`;
  }

  const mmz = $('minimapZone');
  if (mmz) mmz.textContent = activeDef ? activeDef.name : getZoneName(ld.z, ld.x);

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
    location: interiors.getActiveId() || 'overworld',
    dungeonFloor: interiors.getActive()?.floor || 0,
    zone: interiors.getActive()?.name || getZoneName(combat.getLeader().z, combat.getLeader().x),
    climate: interiors.getActiveId() === 'prologue' ? 'citadel' : interiors.isIndoors() ? 'temperate' : getClimateAt(combat.getLeader().x, combat.getLeader().z),
    prologueMode: combat.isPrologueMode(),
    summonGauge: Math.round(combat.hero.summonGauge),
    summonActive: summons.isActive(),
    unlockedSummons: combat.hero.unlockedSummons.slice(),
    openedChests: (combat.hero.openedChests || []).slice(),
    mainChestTex: world.chestEnt.mat.uniforms.uMap.value?.source?.data?.src || '',
    yoannRank: getWeaponRank(combat.hero.yoannWxp).rank,
    romainRank: getWeaponRank(combat.hero.romainWxp).rank,
    risk: combat.hero.risk,
    styleRank: tactics.getStyleRank().rank,
    gold: combat.hero.gold,
    shards: combat.hero.shards,
    coopPeers: multiplayer.getPeersCount(),
    tacticsOpen: tactics.isOpen(),
    activeModal: state.activeModal,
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
    arcadePortals: ARCADE_PORTALS.map((p) => ({ id: p.id, x: p.x, z: p.z, radius: p.radius, href: p.href, portal: p.portal })),
    returnPosKey: RETURN_POS_KEY,
    portalTransitionActive: arcadeTransition.active,
  }),
  enterArcadePortal: (id) => {
    const ap = ARCADE_PORTALS.find((p) => p.id === id);
    return ap ? enterArcadePortal(ap) : false;
  },
  start: (skipOpening = false) => startGame(skipOpening),
  playOpening: () => {
    exitInterior();
    state.started = true;
    applyUIState();
    combat.teleportZone('village');
    cutscene.start();
  },
  seekOpening: (sec) => {
    exitInterior();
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
    if (interiors.isIndoors()) exitInterior();
    state.started = true;
    applyUIState();
    combat.teleportZone(z);
    snapOverworldCamera();
    if (z === 'boss') {
      story.state.bossIntroPlayed = true;
      story.skipDialogue();
    }
    renderObjectiveUI(story.getObjective());
  },
  enterInterior: (id) => {
    if (cutscene.isActive()) cutscene.skip();
    state.started = true;
    applyUIState();
    return enterInterior(id);
  },
  exitInterior: () => exitInterior(),
  enterDungeon: (floor = 1) => {
    if (cutscene.isActive()) cutscene.skip();
    state.started = true;
    applyUIState();
    return enterInterior('dungeon' + floor);
  },
  openTactics: () => openTactics(),
  selectTacticPart: (idx) => { tactics.selectPart(idx); renderTacticsOverlay(); },
  executeTacticalStrike: () => executeTacticalStrike(),
  openModal: (kind) => { state.started = true; applyUIState(); return openModal(kind); },
  closeModals: () => closeModals(),
  summonCoopAlly: () => multiplayer.togglePhantomAlly(combat.getLeader()),
  toggleLocal2P: () => multiplayer.toggleLocal2P(),
  sendEmote: (g = '👋') => multiplayer.sendEmote(g, combat.getLeader()),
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
  startPrologue: () => startPrologue(),
  finishPrologue: (skip = true) => finishPrologue(skip),
  castWeaponSkill: () => combat.castWeaponSkill(camera),
  triggerSummon: (force = true) => triggerSummon(force),
  selectSummon: (id) => {
    combat.hero.activeSummon = id;
    if (!combat.hero.unlockedSummons.includes(id)) combat.hero.unlockedSummons.push(id);
  },
  grantWeaponXp: (who = 'both', amt = 100) => combat.grantWeaponXp(who, amt, camera),
  setWeaponSkin: (who, id) => combat.setWeaponSkin(who, id),
  openChestDemo: (id = 'main') => {
    if (id === 'main') {
      world.setChestOpened(true);
      combat.markChestOpened('main');
      combat.grantGold(250);
    } else if (id === 'dungeon1' || id === 'dungeon2') {
      combat.markChestOpened(id);
      interiors.setDungeonChestOpened(id, true);
      combat.grantGold(160);
    } else {
      world.setExtraChestOpened(id, true);
      combat.markChestOpened(id);
      quests.onChest(id);
      combat.grantGold(240);
    }
    combat.saveToStorage();
    return combat.hero.openedChests.slice();
  },
  teleportClimate: (c) => {
    if (combat.isPrologueMode()) combat.exitPrologueMode();
    if (interiors.isIndoors()) exitInterior();
    state.started = true;
    applyUIState();
    combat.teleportZone(c);
    renderObjectiveUI(quests.getTrackedObjective(story.getObjective()));
  },
  restart: () => {
    closeGameOverModal();
    closeModals();
    closeTactics();
    document.body.classList.remove('in-prologue');
    if (interiors.isIndoors()) exitInterior();
    $('victoryOverlay')?.classList.remove('open');
    combat.restart();
    syncChestVisuals();
    renderObjectiveUI(quests.getTrackedObjective(story.getObjective()));
    tactics.reset();
    state.totalSe3 = 0;
  },
};
window.__mana = window.__levier;

// Climate atmosphere grading tints
const tintDesert = new THREE.Color('#8a5a18');
const tintTundra = new THREE.Color('#2d6b8a');
const tintVolcano = new THREE.Color('#8a2810');
const tintStorm = new THREE.Color('#20345c');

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
  if (state.trapCd > 0) state.trapCd -= rawDt;

  hd2dPass.uniforms.uChroma.value = fx.consumeChroma(rawDt);

  if (fx.consumeHitStop(rawDt)) {
    composer.render();
    return;
  }

  if (arcadeTransition.active) {
    arcadeTransition.elapsed += rawDt;
    const t = Math.min(1, arcadeTransition.elapsed / arcadeTransition.duration);
    const u = t * (arcadeTransition.poses.length - 1);
    const pose = evalSE3CameraSpline(arcadeTransition.poses, u);
    const ex = pose[4], ey = pose[5], ez = pose[6];
    const fwX = 2 * (pose[1] * pose[3] + pose[0] * pose[2]);
    const fwY = 2 * (pose[2] * pose[3] - pose[0] * pose[1]);
    const fwZ = 1 - 2 * (pose[1] * pose[1] + pose[2] * pose[2]);
    camera.position.set(ex, ey, ez);
    camera.lookAt(ex - fwX, ey - fwY, ez - fwZ);
    if (t > 0.55) {
      hd2dPass.uniforms.uFade.value = Math.max(0, 1 - (t - 0.55) / 0.45);
    }
    composer.render();
    if (t >= 1) {
      const dest = arcadeTransition.targetUrl;
      arcadeTransition.active = false;
      window.location.href = dest;
    }
    return;
  }

  const csActive = cutscene.isActive();
  const dlgOpen = story.isDialogueOpen();
  const ringOpen = ring.isOpen();
  const tactOpen = tactics.isOpen();
  const sumActive = summons.isActive();
  const timeScale = sumActive ? 0.14 : ringOpen || tactOpen ? 0.08 : dlgOpen || state.activeModal ? 0.16 : combat.isGameOver() ? 0.12 : 1.0;
  const dt = rawDt * timeScale;
  state.time += dt;

  resetBatchCount();

  let mx = joyX, mz = joyY;
  const p2Active = multiplayer.isLocal2P();
  if (keys.KeyA || (!p2Active && keys.ArrowLeft)) mx -= 1;
  if (keys.KeyD || (!p2Active && keys.ArrowRight)) mx += 1;
  if (keys.KeyW || (!p2Active && keys.ArrowUp)) mz -= 1;
  if (keys.KeyS || (!p2Active && keys.ArrowDown)) mz += 1;

  const active = state.started && !csActive && !sumActive && !ringOpen && !dlgOpen && !isOverlayBlocking();
  const holdAtk = active && (Boolean(keys.Space) || Boolean(keys.KeyJ) || atkHoldBtn);
  const p2Input = active ? multiplayer.pollLocal2P(keys) : null;
  combat.update(state.time, active ? dt : dt * 0.25, active ? mx : 0, active ? mz : 0, holdAtk, active && dodgeQueued, active && parryQueued, camera, active, p2Input);
  dodgeQueued = false;
  parryQueued = false;

  if (!csActive) story.update(rawDt, audio);
  const ld = combat.getLeader();
  const activeDef = interiors.getActive();
  const gateOpen = combat.hero.dungeonSwitches[0] && combat.hero.dungeonSwitches[1];
  const curClimate = activeDef?.id === 'prologue' ? 'citadel' : activeDef ? 'temperate' : getClimateAt(ld.x, ld.z);
  const trackedObj = quests.getTrackedObjective(story.getObjective());

  if (activeDef) {
    interiors.update(state.time, dt, camera.position, combat.hero.dungeonSwitches, gateOpen);
    // Dungeon 1 auto-step crystal switches & spike traps
    if (active && activeDef.id === 'dungeon1') {
      const swPos = [[-5.5, 0], [5.5, 0]];
      for (let i = 0; i < 2; i++) {
        if (!combat.hero.dungeonSwitches[i] && Math.hypot(ld.x - swPos[i][0], ld.z - swPos[i][1]) < 1.5) {
          combat.hero.dungeonSwitches[i] = true;
          audio.sfxSealActivate();
          fx.sealBeam(swPos[i][0], 0, swPos[i][1], '#46f5c8');
          const both = combat.hero.dungeonSwitches[0] && combat.hero.dungeonSwitches[1];
          showToast(both ? 'Catacombs portcullis raised!' : `Switch ${i + 1}/2 activated`, 2.5);
        }
      }
      if (state.trapCd <= 0) {
        for (const tr of interiors.getActiveTraps()) {
          if (Math.hypot(ld.x - tr.x, ld.z - tr.z) < tr.r) {
            state.trapCd = 0.85;
            audio.sfxTrapHit();
            combat.damageHeroDirect(16, camera);
            break;
          }
        }
      }
    }
    // Dungeon 2 sweeping arcane beam
    if (active && activeDef.id === 'dungeon2' && state.trapCd <= 0) {
      const bm = interiors.getSweepingBeam();
      if (bm && Math.abs(ld.z - bm.z) < 0.85 && Math.abs(ld.x - bm.x) < bm.halfW) {
        state.trapCd = 0.9;
        audio.sfxTrapHit();
        combat.damageHeroDirect(18, camera);
      }
    }
  } else {
    world.update(state.time, rawDt * (ringOpen || tactOpen ? 0.25 : 1.0), camera.position, ld, trackedObj?.target || null, state.started && !csActive && !dlgOpen && !ringOpen && !isOverlayBlocking() && state.hud);
  }

  weather.update(state.time, rawDt, curClimate, ld, Boolean(activeDef), () => audio.sfxThunder());
  summons.update(rawDt, camera.position);
  tactics.update(state.time, rawDt, ld);
  fx.update(state.time, rawDt * (ringOpen || tactOpen ? 0.2 : 1.0), ld);
  ring.update(rawDt, ld, camera, ringOpen ? getRingAffordability() : null);

  // Multiplayer sync + AI Ally Aria callbacks
  const roomKey = activeDef?.id || 'overworld';
  multiplayer.update(
    state.time,
    active ? dt : rawDt * 0.2,
    ld,
    roomKey,
    combat.getActiveEnemies(),
    Boolean(activeDef),
    camera.position,
    (aria, tgt, dmg) => {
      combat.damageRoomEnemy(tgt, dmg, camera, false, 1.0);
      fx.slashArc({ x: aria.x, y: aria.y, z: aria.z }, Math.atan2(tgt.x - aria.x, tgt.z - aria.z), '#69f7ea', 0.82);
    },
    (aria, healAmt) => {
      ld.hp = Math.min(ld.maxHp, ld.hp + healAmt);
      audio.sfxHeal();
      fx.healColumn(ld.x, ld.y, ld.z);
      fx.popup(new THREE.Vector3(ld.x, ld.y + 2.4, ld.z), `Aria +${healAmt} HP`, '#69f7ea', camera);
    }
  );

  // Spatial river/breeze/sanctuary & dynamic climate ambience
  audio.updateAmbience(ld.x, ld.z, csActive || (Boolean(activeDef) && activeDef.id !== 'prologue'), Boolean(!activeDef && ld.z < -11.5), curClimate);

  // Zone change banner, climate OST crossfade & non-blocking banter whispers (overworld)
  if (!activeDef && state.started && !csActive && !dlgOpen && !isOverlayBlocking()) {
    const zName = getZoneName(ld.z, ld.x);
    if (zName !== state.lastZone) {
      state.lastZone = zName;
      combat.hero.discoveredZones.add(zName);
      showToast(zName, 2.3);
    }
    if (curClimate === 'desert') story.triggerBanter('enterDesert');
    else if (curClimate === 'tundra') story.triggerBanter('enterTundra');
    else if (curClimate === 'volcano') story.triggerBanter('enterVolcano');
    else if (curClimate === 'storm') story.triggerBanter('enterStorm');
    if (ld.z < 16.5 && ld.z > 9.4 && Math.abs(ld.x) < 18) story.triggerBanter('bridgeEnter');
    if (ld.z < 8.5 && ld.z > -9.0 && Math.abs(ld.x) < 18) story.triggerBanter('ruinsEnter');

    const inActiveBoss = ld.z < -11.5 && Math.abs(ld.x) <= 22 && story.isBarrierOpen() && combat.boss?.alive;
    if (!inActiveBoss) {
      if (curClimate !== 'temperate' && audio.getTrack() !== 'climates') audio.setTrack('climates');
      else if (curClimate === 'temperate' && audio.getTrack() === 'climates') audio.setTrack('sanctuary');
    }
  }

  // Camera choreography & Dynamic Zone/Climate Color Grading + Summon Cinematic
  if (csActive) {
    if (sceneParam === 'opening' && timeParam !== null && timeParam !== '') {
      cutscene.seek(parseFloat(timeParam), false);
    } else {
      cutscene.update(rawDt);
    }
  } else {
    const isPortrait = window.innerHeight > window.innerWidth;
    if (activeDef) {
      const dist = isPortrait ? 13.8 : activeDef.id === 'dungeon3' || activeDef.id === 'prologue' ? 13.4 : 10.8;
      const elev = isPortrait ? 7.2 : activeDef.id === 'dungeon3' || activeDef.id === 'prologue' ? 6.0 : 5.4;
      const goalPos = new THREE.Vector3(ld.x * 0.72, elev, Math.min(activeDef.d * 0.5 + 6.5, ld.z + dist));
      const goalLook = new THREE.Vector3(ld.x * 0.48, activeDef.id === 'dungeon3' || activeDef.id === 'prologue' ? 2.5 : 1.4, ld.z - 3.6);
      state.camPos.lerp(goalPos, Math.min(1, rawDt * 7.5));
      state.camLook.lerp(goalLook, Math.min(1, rawDt * 8.5));
    } else {
      // Dynamic overworld zone/climate lighting & atmospheric grading lerp
      const inBoss = ld.z < -11.5 && curClimate === 'temperate';
      const inRuins = !inBoss && ld.z < 9.4 && curClimate === 'temperate';
      const purified = story.state.act === 4 && curClimate === 'temperate';
      const flash = weather.getLightningFlash();
      const targetSun = (purified ? 1.85 : inBoss ? 1.25 : curClimate === 'desert' ? 1.9 : curClimate === 'tundra' ? 1.45 : curClimate === 'volcano' ? 1.35 : curClimate === 'storm' ? 0.95 : inRuins ? 1.48 : 1.65) + flash * 1.4;
      const targetHemi = purified ? 1.32 : inBoss ? 0.96 : curClimate === 'storm' ? 0.85 : 1.15;
      const targetBloom = purified ? 0.34 : inBoss ? (combat.boss?.enraged ? 0.36 : 0.28) : curClimate === 'volcano' ? 0.38 : 0.22;
      const targetTintMix = purified ? 0.12 : inBoss ? (combat.boss?.enraged ? 0.26 : 0.16) : curClimate !== 'temperate' ? 0.14 : inRuins ? 0.08 : 0.0;
      const targetTintCol = purified ? tintPurified : inBoss ? tintBoss : curClimate === 'desert' ? tintDesert : curClimate === 'tundra' ? tintTundra : curClimate === 'volcano' ? tintVolcano : curClimate === 'storm' ? tintStorm : tintRuins;
      const lerpK = Math.min(1, rawDt * 2.2);
      sun.intensity += (targetSun - sun.intensity) * lerpK;
      hemi.intensity += (targetHemi - hemi.intensity) * lerpK;
      bloom.strength += (targetBloom - bloom.strength) * lerpK;
      hd2dPass.uniforms.uTintMix.value += (targetTintMix - hd2dPass.uniforms.uTintMix.value) * lerpK;
      hd2dPass.uniforms.uTintColor.value.lerp(targetTintCol, lerpK);

      if (!state.started) {
        const tx = Math.sin(state.time * 0.22) * 2.8;
        const ty = 6.2 + Math.sin(state.time * 0.35) * 0.35;
        const tz = isPortrait ? -5.8 : -7.6;
        state.camPos.lerp(new THREE.Vector3(tx, ty, tz), 0.08);
        state.camLook.lerp(new THREE.Vector3(0, 4.6, -24.5), 0.08);
      } else {
        const { goalPos, goalLook } = computeOverworldCamGoal(ld, curClimate, isPortrait);
        state.camPos.lerp(goalPos, Math.min(1, rawDt * 7.5));
        state.camLook.lerp(goalLook, Math.min(1, rawDt * 8.5));
      }
    }

    const sCam = summons.getCameraOverride(state.camPos, state.camLook);
    const usePos = sCam ? sCam.pos : state.camPos;
    const useLook = sCam ? sCam.look : state.camLook;
    if (sCam) {
      hd2dPass.uniforms.uTintColor.value.set(sCam.tint);
      hd2dPass.uniforms.uTintMix.value = Math.max(hd2dPass.uniforms.uTintMix.value, sCam.tintMix);
    }
    const [sx, sy, sz] = fx.getShakeOffset();
    camera.position.set(usePos.x + sx, usePos.y + sy, usePos.z + sz);
    camera.lookAt(useLook);
  }
  state.totalSe3 += getBatchCount();

  composer.render();
  if (state.started && !csActive) {
    updateHUD();
    state.minimapAcc += rawDt;
    if (state.hud && state.minimapAcc >= 0.065) {
      state.minimapAcc = 0;
      minimap.draw({
        leader: ld,
        mage: combat.mage,
        enemies: combat.getActiveEnemies(),
        activeInterior: activeDef,
        coopPeers: multiplayer.getLivePeers(),
        aria: multiplayer.getAriaState(),
        seals: story.state.seals,
        chests: activeDef ? [] : [{ x: world.chestPos.x, z: world.chestPos.z, opened: world.chestOpened }, ...(world.extraChests || [])],
        questTarget: activeDef ? null : (trackedObj?.target || null),
      });
    }
  }
}
requestAnimationFrame(loop);
