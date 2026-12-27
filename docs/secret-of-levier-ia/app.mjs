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
import { OVERWORLD_PORTALS, INTERIOR_DEFS, createInteriorManager } from './interiors.mjs';
import { createTacticsSystem } from './tactics.mjs';
import { createMultiplayerSystem } from './multiplayer.mjs';
import { createMinimap } from './minimap.mjs';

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
  if (th) th.textContent = 'Joystick gauche : Déplacer · ATK (maintenir : Charge / Chain) · TACT : Sphère · PAR : Parade · ROLL : Esquive · RING : Glisser 3D';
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

const isOverlayBlocking = () =>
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
combat.setTacticsHook(tactics);
combat.setRoomClamp((x, z, r) => interiors.clampPos(x, z, r, combat.hero.dungeonSwitches[0] && combat.hero.dungeonSwitches[1]));
if (!sceneParam) combat.loadFromStorage();
world.setSSS(state.sss);
combat.setSSS(state.sss);
combat.setHitboxes(state.hitboxes);

multiplayer.setCallbacks({
  peerJoin: (name) => {
    showToast(`Co-op : ${name} a rejoint !`, 2.6);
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
  $('vSe3').textContent = state.totalSe3.toLocaleString('fr-FR');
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
    vera: combat.hero.veraRoot > 0,
    elixir: combat.hero.elixir > 0,
    tactic: true,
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
  scene.fog = new THREE.FogExp2(def.fog, def.isDungeon ? 0.022 : 0.016);
  sun.color.set(def.sunCol);
  sun.intensity = def.sunInt;
  hemi.color.set(def.hemiSky);
  hemi.groundColor.set(def.hemiGnd);
  bloom.strength = def.bloom;
  hd2dPass.uniforms.uTintColor.value.set(def.tint);
  hd2dPass.uniforms.uTintMix.value = def.tintMix;
  audio.setEnvironment(def.env);
  audio.sfxDoorPortal();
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

function exitInterior(returnOverride = null) {
  const prev = interiors.exit();
  if (!prev && !returnOverride) return false;
  closeModals();
  closeTactics();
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
  const ld = combat.getLeader();
  state.camPos.set(ld.x * 0.88, ld.y + 5.6, ld.z + 11.4);
  state.camLook.set(ld.x * 0.72, ld.y + 1.4, ld.z - 2.0);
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
      <div class="tp-name"><span>${p.name}</span><span>${p.broken ? 'BRISÉ' : `x${p.dmgMul.toFixed(2)}`}</span></div>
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
    showToast('Aucune cible à portée de la Sphère', 1.8);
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
    fx.popup(new THREE.Vector3(en.x, en.y + 2.5, en.z), 'ESQUIVÉ', '#c0c8d8', camera);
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
      fx.partBreakBurst(en.x, en.y, en.z);
      audio.sfxPartBreak();
      story.triggerBanter('partBreak');
      fx.popup(new THREE.Vector3(en.x, en.y + 3.4, en.z), `BRISÉ: ${part.name}! +1 Éclat`, '#ffe066', camera, true);
      showToast(`Partie brisée : ${part.name} · +1 Éclat !`, 2.8);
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

// --- 4 Glass-Obsidian RPG Modals ---
function closeModals() {
  state.activeModal = null;
  document.body.classList.remove('modal-open');
  ['forgeModal', 'innModal', 'mapModal', 'coopModal'].forEach((id) => $(id)?.classList.remove('open'));
}

function renderForgeModal() {
  const h = combat.hero;
  $('forgeEcon').textContent = `Borin · ${h.gold} Or · ${h.shards} Éclat(s)`;
  const wWrap = $('forgeWeapons');
  wWrap.innerHTML = '';
  WEAPONS.forEach((wp, i) => {
    const lv = h.weaponLevels[i] || 1;
    const costG = lv * 90, costS = lv;
    const card = document.createElement('div');
    card.className = 'rm-card';
    card.innerHTML = `<strong>${wp.icon} ${wp.name} · Lv.${lv}</strong><span>DMG +${(lv - 1) * 28}% · ${lv >= 5 ? 'MAX' : `${costG} Or, ${costS} Éclat`}</span>`;
    const btn = document.createElement('button');
    btn.className = 'rm-btn primary';
    btn.type = 'button';
    btn.textContent = lv >= 5 ? 'MAX' : 'Forger';
    btn.disabled = lv >= 5 || h.gold < costG || h.shards < costS;
    btn.addEventListener('click', () => {
      const res = combat.upgradeWeapon(i);
      showToast(res.msg, 2.2);
      if (res.ok) combat.saveToStorage();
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
  aCard.innerHTML = `<strong>🛡 Armure Levier · Rang ${h.armorTier}/3</strong><span>-${h.armorTier * 14}% dégâts · +${h.armorTier * 40} HP</span>`;
  const aBtn = document.createElement('button');
  aBtn.className = 'rm-btn primary';
  aBtn.type = 'button';
  aBtn.textContent = h.armorTier >= 3 ? 'MYTHIQUE' : `Renforcer (${aCostG} Or, ${aCostS} Éclat)`;
  aBtn.disabled = h.armorTier >= 3 || h.gold < aCostG || h.shards < aCostS;
  aBtn.addEventListener('click', () => {
    const res = combat.craftArmor();
    showToast(res.msg, 2.4);
    if (res.ok) combat.saveToStorage();
    renderForgeModal();
  });
  aCard.appendChild(aBtn);
  aWrap.appendChild(aCard);

  const rWrap = $('forgeRelics');
  rWrap.innerHTML = '';
  [
    ['none', 'Aucune'],
    ['blade', 'Lame Solaire (+22% DMG)'],
    ['aegis', 'Égide (-15% DMG)'],
    ['sage', 'Sceau du Sage (+MP)'],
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
  $('innEcon').textContent = `Lyra · ${h.gold} Or · ${h.shards} Éclat(s) · RISK ${h.risk}`;
  const sWrap = $('innShop');
  sWrap.innerHTML = '';
  [
    ['candy', 'Bonbon (+65% HP)', 35, h.candy],
    ['walnut', 'Noix Fée (+55% MP)', 45, h.walnut],
    ['veraRoot', 'Racine Véra (RISK→0)', 55, h.veraRoot],
    ['elixir', 'Élixir Royal (100%)', 140, h.elixir],
  ].forEach(([kind, label, price, owned]) => {
    const card = document.createElement('div');
    card.className = 'rm-card';
    card.innerHTML = `<strong>${label}</strong><span>En sac : x${owned} · ${price} Or</span>`;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'rm-btn primary';
    b.textContent = `Acheter (${price} Or)`;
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
    card.innerHTML = `<strong>${bn.label}</strong><span>${have}/${bn.need} · +${bn.rewardGold} Or, +${bn.rewardShards} Éclat</span>`;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'rm-btn';
    b.textContent = bn.claimed ? 'Validée ✓' : have >= bn.need ? 'Réclamer !' : 'En cours';
    b.disabled = bn.claimed || have < bn.need;
    b.addEventListener('click', () => {
      const res = combat.claimBounty(bn.id);
      showToast(res.msg, 2.5);
      if (res.ok) combat.saveToStorage();
      renderInnModal();
    });
    card.appendChild(b);
    bWrap.appendChild(card);
  });
}

function renderMapModal() {
  const h = combat.hero;
  const ovWrap = $('mapOverworld');
  ovWrap.innerHTML = '';
  [
    ['village', 'Hameau'],
    ['bridge', 'Pont'],
    ['ruins', 'Ruines'],
    ['boss', 'Sanctuaire'],
  ].forEach(([id, label]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'rm-btn';
    b.textContent = label;
    b.addEventListener('click', () => {
      if (interiors.isIndoors()) exitInterior();
      closeModals();
      combat.teleportZone(id);
      if (id === 'boss') { story.state.bossIntroPlayed = true; story.skipDialogue(); }
      showToast(`Voyage : ${label}`, 2.0);
    });
    ovWrap.appendChild(b);
  });

  const inWrap = $('mapInteriors');
  inWrap.innerHTML = '';
  [
    ['forge', 'Forge'],
    ['inn', 'Auberge'],
    ['archives', 'Archives'],
    ['dungeon1', 'Catacombes I'],
    ['dungeon2', 'Catacombes II'],
    ['dungeon3', 'Archonte III'],
  ].forEach(([id, label]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `rm-btn${interiors.getActiveId() === id ? ' active' : ''}`;
    b.textContent = label;
    b.addEventListener('click', () => enterInterior(id));
    inWrap.appendChild(b);
  });

  const beWrap = $('mapBestiary');
  beWrap.innerHTML = '';
  [
    ['rabite', 'Lapynx'],
    ['golem', 'Golem de Mousse'],
    ['wraith', 'Spectre Runique'],
    ['boss', 'Vespera'],
    ['archon', "Archonte d'Obsidienne"],
  ].forEach(([k, label]) => {
    const c = document.createElement('div');
    c.className = 'rm-card';
    c.innerHTML = `<strong>${label}</strong><span>Vaincus : ${h.bestiary[k] || 0}</span>`;
    beWrap.appendChild(c);
  });
  $('mapStatus').textContent = `${h.discoveredZones.size} zones découvertes · ${h.dungeonCleared ? 'Catacombes conquises ✓' : 'Catacombes en cours'}`;
}

function renderCoopModal() {
  const st = multiplayer.getStatus();
  $('coopStatus').textContent =
    `ID: ${st.peerId} · Pairs Onglet: ${st.tabPeers} · Aria IA: ${st.ariaActive ? 'Active' : 'Off'} · 2P Local: ${st.local2P ? 'ON' : 'OFF'} · WebRTC: ${st.rtcConnected ? `Connecté (${st.pingMs} ms)` : 'Prêt'}`;
  $('btnCoopAria').classList.toggle('active', st.ariaActive);
  $('btnCoopAria').textContent = st.ariaActive ? 'Renvoyer Aria (IA)' : 'Invoquer Aria (IA)';
  $('btnCoopLocal').classList.toggle('active', st.local2P);
  $('btnCoopLocal').textContent = st.local2P ? '2P Local : ON' : '2P Local (Flèches/Manette)';
}

function openModal(kind) {
  if (cutscene.isActive() || $('victoryOverlay')?.classList.contains('open') || $('gameOverOverlay')?.classList.contains('open')) return false;
  closeTactics();
  ring.open(false);
  updateRingLabel();
  closeModals();
  clearAllInputs();
  const map = { forge: ['forgeModal', renderForgeModal], inn: ['innModal', renderInnModal], map: ['mapModal', renderMapModal], coop: ['coopModal', renderCoopModal] };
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
      return { label: isTouch ? 'Sortir vers Levier' : '[E] Sortir vers Levier', shortTag: 'SORTIR', action: () => exitInterior() };
    }
    if (def.prevPos && Math.hypot(ld.x - def.prevPos[0], ld.z - def.prevPos[1]) < 2.4) {
      return { label: isTouch ? 'Étage précédent' : '[E] Étage précédent', shortTag: 'HAUT', action: () => enterInterior(def.prevId) };
    }
    if (def.nextPos && Math.hypot(ld.x - def.nextPos[0], ld.z - def.nextPos[1]) < 2.4) {
      return {
        label: isTouch ? 'Descendre à l’étage suivant' : '[E] Étage suivant',
        shortTag: 'BAS',
        action: () => {
          if (def.id === 'dungeon1' && !(combat.hero.dungeonSwitches[0] && combat.hero.dungeonSwitches[1])) {
            showToast('Activez les 2 interrupteurs de cristal !', 2.4);
            audio.sfxError();
            return false;
          }
          return enterInterior(def.nextId);
        },
      };
    }
    if (def.id === 'forge' && Math.hypot(ld.x - 1.2, ld.z + 2.6) < 3.6) {
      return { label: isTouch ? "Forge d'Éther · Borin" : "[E] Forge d'Éther · Borin", shortTag: 'FORGE', action: () => openModal('forge') };
    }
    if (def.id === 'inn' && (Math.hypot(ld.x - 0.4, ld.z + 4.3) < 3.8 || Math.hypot(ld.x, ld.z + 2.5) < 3.2)) {
      return { label: isTouch ? 'Auberge · Lyra & Primes' : '[E] Auberge · Lyra & Primes', shortTag: 'AUBERGE', action: () => openModal('inn') };
    }
    if (def.id === 'archives') {
      if (Math.hypot(ld.x - 2.4, ld.z + 2.8) < 3.4) {
        return { label: isTouch ? 'Orin · Carte & Bestiaire' : '[E] Orin · Carte & Bestiaire', shortTag: 'CARTE', action: () => openModal('map') };
      }
      if (Math.hypot(ld.x + 4.2, ld.z + 2.0) < 3.2) {
        return { label: isTouch ? 'Cristal Co-op' : '[E] Cristal Co-op', shortTag: 'CO-OP', action: () => openModal('coop') };
      }
    }
    if (def.id === 'dungeon1') {
      const swPos = [[-5.5, 0], [5.5, 0]];
      for (let i = 0; i < 2; i++) {
        if (!combat.hero.dungeonSwitches[i] && Math.hypot(ld.x - swPos[i][0], ld.z - swPos[i][1]) < 2.5) {
          return {
            label: isTouch ? `Activer Interrupteur ${i + 1}` : `[E] Activer Interrupteur ${i + 1}`,
            shortTag: 'SCEAU',
            action: () => {
              combat.hero.dungeonSwitches[i] = true;
              audio.sfxSealActivate();
              fx.sealBeam(swPos[i][0], 0, swPos[i][1], '#46f5c8');
              const both = combat.hero.dungeonSwitches[0] && combat.hero.dungeonSwitches[1];
              showToast(both ? 'Herse des Catacombes levée !' : `Interrupteur ${i + 1}/2 activé`, 2.5);
              return true;
            },
          };
        }
      }
      if (!combat.hero.dungeonChests.dungeon1 && Math.hypot(ld.x - 6.4, ld.z + 6.4) < 2.7) {
        return {
          label: isTouch ? 'Ouvrir Coffre Runique' : '[E] Ouvrir Coffre Runique',
          shortTag: 'COFFRE',
          action: () => {
            combat.hero.dungeonChests.dungeon1 = true;
            combat.grantGold(160); combat.grantShards(2); combat.hero.elixir++;
            audio.sfxChest();
            fx.levelUpPillar(6.4, 0, -6.4);
            showToast('Coffre : +160 Or, +2 Éclats, +1 Élixir !', 2.8);
            combat.saveToStorage();
            return true;
          },
        };
      }
    }
    if (def.id === 'dungeon2') {
      if (Math.hypot(ld.x, ld.z - 0.6) < 2.8) {
        return {
          label: isTouch ? 'Autel du Risque (Soin & RISK→0)' : '[E] Autel du Risque',
          shortTag: 'AUTEL',
          action: () => {
            combat.hero.risk = 0;
            combat.hero.hp = combat.hero.maxHp; combat.hero.mp = combat.hero.maxMp;
            combat.mage.hp = combat.mage.maxHp; combat.mage.mp = combat.mage.maxMp;
            audio.sfxHeal();
            fx.healColumn(0, 0, 0.6);
            showToast('Autel du Risque : 100% HP/MP & RISK → 0 !', 2.4);
            return true;
          },
        };
      }
      if (!combat.hero.dungeonChests.dungeon2 && Math.hypot(ld.x + 7.0, ld.z + 7.2) < 2.7) {
        return {
          label: isTouch ? 'Ouvrir Coffre Abyssal' : '[E] Coffre Abyssal',
          shortTag: 'COFFRE',
          action: () => {
            combat.hero.dungeonChests.dungeon2 = true;
            combat.grantGold(220); combat.grantShards(2); combat.hero.veraRoot += 2;
            audio.sfxChest();
            fx.levelUpPillar(-7.0, 0, -7.2);
            showToast('Coffre : +220 Or, +2 Éclats, +2 Racines Véra !', 2.8);
            combat.saveToStorage();
            return true;
          },
        };
      }
    }
    return null;
  }

  // Overworld portals (3 enterable buildings + Catacombs entrance)
  for (const p of OVERWORLD_PORTALS) {
    if (Math.hypot(ld.x - p.x, ld.z - p.z) < p.radius) {
      return {
        label: isTouch ? `Entrer : ${p.label}` : `[E] Entrer : ${p.label}`,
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
          label: isTouch ? `Ouvrir ${ec.label}` : `[E] Ouvrir ${ec.label}`,
          shortTag: 'COFFRE',
          action: () => {
            ec.opened = true;
            combat.grantGold(ec.gold); combat.grantShards(ec.shards);
            audio.sfxChest();
            fx.levelUpPillar(ec.x, ld.y, ec.z);
            if (ec.ent?.mat?.uniforms?.uAuraStrength) ec.ent.mat.uniforms.uAuraStrength.value = 0;
            showToast(`${ec.label} : +${ec.gold} Or, +${ec.shards} Éclats !`, 2.6);
            combat.saveToStorage();
            return true;
          },
        };
      }
    }
  }
  // Fast-travel camp crystal
  if (world.campCrystal && Math.hypot(ld.x - 19.0, ld.z - 21.5) < 3.0) {
    return { label: isTouch ? 'Cristal de Voyage' : '[E] Cristal de Voyage', shortTag: 'CARTE', action: () => openModal('map') };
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
} else if (sceneParam === 'gameplay') {
  combat.teleportZone('village');
  story.state.introPlayed = true;
  if (coopParam === 'join') showToast('Co-op multi-onglet connecté !', 2.4);
} else if (['forge', 'inn', 'archives', 'dungeon1', 'dungeon2', 'dungeon3'].includes(sceneParam)) {
  story.state.introPlayed = true;
  enterInterior(sceneParam);
} else if (sceneParam === 'tactics') {
  story.state.introPlayed = true;
  enterInterior('dungeon3');
  openTactics();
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
['forgeModal', 'innModal', 'mapModal', 'coopModal'].forEach((id) => {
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
  showToast('Partie sauvegardée localement !', 2.2);
});
$('btnResetSave')?.addEventListener('click', () => {
  combat.resetSave();
  showToast('Sauvegarde locale effacée', 2.2);
  renderMapModal();
});
$('btnCoopTab')?.addEventListener('click', () => multiplayer.openSecondTab());
$('btnCoopAria')?.addEventListener('click', () => {
  audio.unlock();
  const on = multiplayer.togglePhantomAlly(combat.getLeader());
  showToast(on ? 'Aria (Lame Astrale) invoquée !' : 'Aria renvoyée', 2.4);
  if (on) { audio.sfxSealActivate(); story.triggerBanter('coopJoin'); }
  renderCoopModal();
});
$('btnCoopLocal')?.addEventListener('click', () => {
  const on = multiplayer.toggleLocal2P();
  showToast(on ? 'Co-op 2P Local ON (Flèches / Entrée / Manette)' : 'Co-op 2P Local OFF', 2.8);
  renderCoopModal();
});
document.querySelectorAll('[data-emote]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const g = btn.getAttribute('data-emote');
    multiplayer.sendEmote(g, combat.getLeader());
    showToast(`Émote envoyée : ${g}`, 1.4);
  });
});
$('btnRtcOffer')?.addEventListener('click', async () => {
  try {
    $('rtcCodeBox').value = 'Génération WebRTC…';
    const code = await multiplayer.createOfferCode();
    $('rtcCodeBox').value = code;
    showToast('Offre WebRTC créée ! Copiez-la à votre allié', 2.8);
  } catch (err) {
    showToast(`Erreur WebRTC : ${err.message}`, 2.8);
  }
});
$('btnRtcAcceptOffer')?.addEventListener('click', async () => {
  try {
    const ans = await multiplayer.acceptOfferCode($('rtcCodeBox').value);
    $('rtcCodeBox').value = ans;
    showToast('Réponse générée ! Renvoyez-la à l’hôte', 2.8);
  } catch (err) {
    showToast(`Offre invalide : ${err.message}`, 2.8);
  }
});
$('btnRtcAcceptAnswer')?.addEventListener('click', async () => {
  try {
    await multiplayer.acceptAnswerCode($('rtcCodeBox').value);
    showToast('WebRTC P2P connecté !', 2.8);
    renderCoopModal();
  } catch (err) {
    showToast(`Réponse invalide : ${err.message}`, 2.8);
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
  $('heroHpTxt').textContent = `${h.hp}/${h.maxHp}`;
  $('heroMpFill').style.width = `${(h.mp / h.maxMp) * 100}%`;
  $('heroMpTxt').textContent = `${h.mp}`;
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
      $('chainText').textContent = `! ${ch.nextName.toUpperCase()} [${isCoarse ? 'ATK' : 'ESPACE'}]`;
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

  // Boss HP Bar (overworld Vespera OR Catacombs Floor 3 Obsidian Archon)
  const activeDef = interiors.getActive();
  const archon = activeDef?.id === 'dungeon3' ? combat.roomEnemies.find((e) => e.isArchon && e.alive) : null;
  const showVespera = !activeDef && combat.boss && combat.boss.alive && ld.z < -10.5 && story.isBarrierOpen();
  const showBoss = Boolean(showVespera || archon);
  $('bossBar').classList.toggle('show', showBoss);
  document.body.classList.toggle('boss-active', showBoss);
  if (archon) {
    const bn = document.querySelector('#bossBar .boss-name');
    if (bn) bn.textContent = "L'Archonte d'Obsidienne · Catacombes III";
    $('bossHpFill').style.width = `${Math.max(0, (archon.hp / archon.maxHp) * 100)}%`;
  } else if (showVespera) {
    const bn = document.querySelector('#bossBar .boss-name');
    if (bn) bn.textContent = 'Vespera · Souveraine du Sanctuaire Levier-IA';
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
  }),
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
  restart: () => {
    closeGameOverModal();
    closeModals();
    closeTactics();
    if (interiors.isIndoors()) exitInterior();
    $('victoryOverlay')?.classList.remove('open');
    combat.restart();
    tactics.reset();
    state.totalSe3 = 0;
  },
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
  if (state.trapCd > 0) state.trapCd -= rawDt;

  hd2dPass.uniforms.uChroma.value = fx.consumeChroma(rawDt);

  if (fx.consumeHitStop(rawDt)) {
    composer.render();
    return;
  }

  const csActive = cutscene.isActive();
  const dlgOpen = story.isDialogueOpen();
  const ringOpen = ring.isOpen();
  const tactOpen = tactics.isOpen();
  const timeScale = ringOpen || tactOpen ? 0.08 : dlgOpen || state.activeModal ? 0.16 : combat.isGameOver() ? 0.12 : 1.0;
  const dt = rawDt * timeScale;
  state.time += dt;

  resetBatchCount();

  let mx = joyX, mz = joyY;
  const p2Active = multiplayer.isLocal2P();
  if (keys.KeyA || (!p2Active && keys.ArrowLeft)) mx -= 1;
  if (keys.KeyD || (!p2Active && keys.ArrowRight)) mx += 1;
  if (keys.KeyW || (!p2Active && keys.ArrowUp)) mz -= 1;
  if (keys.KeyS || (!p2Active && keys.ArrowDown)) mz += 1;

  const active = state.started && !csActive && !ringOpen && !dlgOpen && !isOverlayBlocking();
  const holdAtk = active && (Boolean(keys.Space) || Boolean(keys.KeyJ) || atkHoldBtn);
  const p2Input = active ? multiplayer.pollLocal2P(keys) : null;
  combat.update(state.time, active ? dt : dt * 0.25, active ? mx : 0, active ? mz : 0, holdAtk, active && dodgeQueued, active && parryQueued, camera, active, p2Input);
  dodgeQueued = false;
  parryQueued = false;

  if (!csActive) story.update(rawDt, audio);
  const ld = combat.getLeader();
  const activeDef = interiors.getActive();
  const gateOpen = combat.hero.dungeonSwitches[0] && combat.hero.dungeonSwitches[1];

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
          showToast(both ? 'Herse des Catacombes levée !' : `Interrupteur ${i + 1}/2 activé`, 2.5);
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
    const obj = story.getObjective();
    world.update(state.time, rawDt * (ringOpen || tactOpen ? 0.25 : 1.0), camera.position, ld, obj?.target, state.started && !csActive && !dlgOpen && !ringOpen && !isOverlayBlocking() && state.hud);
  }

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

  // Spatial river/breeze/sanctuary ambience
  audio.updateAmbience(ld.x, ld.z, csActive || Boolean(activeDef), Boolean(!activeDef && ld.z < -11.5));

  // Zone change banner & non-blocking banter whispers (overworld)
  if (!activeDef && state.started && !csActive && !dlgOpen && !isOverlayBlocking()) {
    const zName = getZoneName(ld.z, ld.x);
    if (zName !== state.lastZone) {
      state.lastZone = zName;
      combat.hero.discoveredZones.add(zName);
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
    const isPortrait = window.innerHeight > window.innerWidth;
    if (activeDef) {
      const dist = isPortrait ? 13.8 : activeDef.id === 'dungeon3' ? 13.2 : 10.8;
      const elev = isPortrait ? 7.2 : activeDef.id === 'dungeon3' ? 5.8 : 5.4;
      const goalPos = new THREE.Vector3(ld.x * 0.72, elev, Math.min(activeDef.d * 0.5 + 6.5, ld.z + dist));
      const goalLook = new THREE.Vector3(ld.x * 0.48, activeDef.id === 'dungeon3' ? 2.4 : 1.4, ld.z - 3.6);
      state.camPos.lerp(goalPos, Math.min(1, rawDt * 7.5));
      state.camLook.lerp(goalLook, Math.min(1, rawDt * 8.5));
    } else {
      // Dynamic overworld zone lighting & atmospheric grading lerp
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
    }
    const [sx, sy, sz] = fx.getShakeOffset();
    camera.position.set(state.camPos.x + sx, state.camPos.y + sy, state.camPos.z + sz);
    camera.lookAt(state.camLook);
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
      });
    }
  }
}
requestAnimationFrame(loop);
