// Zero-build playable game controller for NARUTO VS SON GOKU — VÆKTOR CLASH.
// Backed by certified freestanding zero-import vaektor.wasm (11 054 B).
import { initVaektorSE3, getBackend } from './se3.mjs';
import { compilePoses } from './poses.mjs';
import { MAX_HP } from './fighter.mjs';
import { Match } from './sim.mjs';
import { AI } from './ai.mjs';
import { Input } from './input.mjs';
import { AudioSys } from './audio.mjs';
import { View } from './view.mjs';
import { emptyButtons } from './types.mjs';
import { mountPortalReturnButton } from '../engine/portal-bridge.mjs';

const DT = 1 / 60;
const params = new URLSearchParams(window.location.search);
const portal = mountPortalReturnButton({
  gameId: 'naruto-vs-goku',
  defaultReturn: 'arcade.html',
  label: '← Arcade',
  position: 'bottom-left',
});
let matchReported = false;
const PORTRAIT = { naruto: './assets/nvg-naruto.webp', goku: './assets/nvg-goku.webp' };
const FORM_NAMES = { naruto: ['', 'KURAMA MODE'], goku: ['', 'SUPER SAIYAN', 'SUPER SAIYAN BLUE'] };

// Boot certified vaektor.wasm FIRST so every pose, geodesic screw & 2-bone IK runs on real WASM!
await initVaektorSE3('./vaektor.wasm');
compilePoses();

const stageEl = document.getElementById('stage');
const view = new View(stageEl);
const input = new Input();
const audio = new AudioSys();

const state = {
  screen: 'title',
  mode: 'cpu',
  picks: ['naruto', 'goku'],
  selectStep: 0,
  level: 1,
  paused: false,
  sss: params.get('sss') !== '0',
  hitboxes: params.get('hitboxes') === '1',
  time: 0,
  acc: 0,
  last: performance.now(),
  fps: 60,
  koFlash: 0,
  ghost: [1, 1],
  ghostHold: [0, 0],
  announce: null,
  cut: null,
  move: null,
};
view.setSSS(state.sss);
view.setHitboxes(state.hitboxes);

let sim = null;
let ais = [null, null];
const neutral = emptyButtons();

// DOM helpers
const $ = (id) => document.getElementById(id);
const screens = ['scrTitle', 'scrMode', 'scrSelect', 'scrDiff', 'scrPause', 'scrResult'];

function setScreen(name) {
  state.screen = name;
  for (const id of screens) $(id).classList.toggle('hidden', id !== {
    title: 'scrTitle', mode: 'scrMode', select: 'scrSelect',
    difficulty: 'scrDiff', pause: 'scrPause', result: 'scrResult',
  }[name]);
  const inFight = name === 'fight' || name === 'pause' || name === 'result';
  $('hud').classList.toggle('hidden', !inFight || state.mode === 'demo' || params.get('hud') === '0');
  const showTouch = inFight && name === 'fight' && state.mode !== 'demo' && ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth <= 820) && params.get('hud') !== '0';
  $('touchPad').classList.toggle('hidden', !showTouch);
  document.body.classList.toggle('in-touch-fight', showTouch);
  $('fabBar').classList.toggle('hidden', params.get('hud') === '0');
}

function startMatch(cfg) {
  matchReported = false;
  state.mode = cfg.mode;
  state.picks = [...cfg.chars];
  sim = new Match(cfg);
  view.setMatch(sim);
  ais = [
    cfg.mode === 'demo' ? new AI(2) : null,
    cfg.mode === 'demo' ? new AI(2) : cfg.mode === 'cpu' ? new AI(cfg.level) : null,
  ];
  state.ghost = [1, 1];
  state.ghostHold = [0, 0];
  state.announce = null;
  state.cut = null;
  state.move = null;
  state.koFlash = 0;
  state.paused = false;
  state.acc = 0;

  for (let i = 0; i < 2; i++) {
    const c = cfg.chars[i];
    $('por' + i).style.backgroundImage = `url(${PORTRAIT[c]})`;
    $('por' + i).style.backgroundPosition = c === 'naruto' ? '48% 14%' : '42% 16%';
    $('nm' + i).textContent = sim.f[i].def.name;
  }
}

function handleEvent(e) {
  view.handle(e, sim);
  switch (e.k) {
    case 'sfx': audio.play(e.name); break;
    case 'round': state.announce = { text: e.text, t0: state.time, kind: e.phase }; break;
    case 'super':
      state.cut = { who: e.who, name: e.name, t0: state.time };
      audio.play('super');
      audio.playVoice(sim.f[e.who].def.id === 'naruto' ? 'naruto_ult' : 'goku_charge', true);
      break;
    case 'move': {
      const f = sim.f[e.who];
      if (e.name.length > 3 && e.name === e.name.toUpperCase()) state.move = { who: e.who, name: e.name, t0: state.time };
      if (f.def.id === 'naruto') {
        if (e.name === 'RASENGAN') audio.playVoice('naruto_rasengan');
        else if (e.name === 'SHADOW CLONE STRIKE') audio.playVoice('naruto_clone');
      } else {
        if (e.name === 'KAMEHAMEHA') audio.playVoice('goku_charge');
        else if (e.name === 'INSTANT TRANSMISSION') audio.playVoice('goku_parry');
      }
      if (e.name === 'KAMEHAMEHA' || e.name === 'SUPER KAMEHAMEHA') {
        audio.play('beam');
        if (e.name === 'SUPER KAMEHAMEHA') setTimeout(() => audio.playVoice('goku_blast', true), 650);
      } else if (e.name === 'RASENGAN' || e.name === 'RASENSHURIKEN') {
        audio.play('whoosh');
      }
      break;
    }
    case 'transform':
      audio.playVoice(sim.f[e.who].def.id === 'naruto' ? 'naruto_kurama' : 'goku_overdrive', true);
      break;
    case 'ko':
      state.koFlash = 1;
      state.ghostHold[e.who] = 1;
      break;
    case 'hit':
      state.ghostHold[1 - e.who] = 0.6;
      break;
    case 'boom':
      audio.play('explode');
      break;
  }
}

function updateHud(dt) {
  if (!sim) return;
  state.fps += (1 / Math.max(dt, 1e-3) - state.fps) * 0.06;
  for (let i = 0; i < 2; i++) {
    const f = sim.f[i];
    const hp = f.hp / MAX_HP;
    state.ghostHold[i] = Math.max(0, state.ghostHold[i] - dt);
    if (state.ghostHold[i] === 0 || state.ghost[i] < hp) state.ghost[i] = Math.max(hp, state.ghost[i] - dt * 0.45);
    $('hp' + i).style.transform = `scaleX(${hp})`;
    $('gh' + i).style.transform = `scaleX(${state.ghost[i]})`;
    $('ki' + i).style.transform = `scaleX(${f.ki / 100})`;
    $('kiw' + i).style.opacity = f.ki >= 100 ? '1' : '0';
    $('fm' + i).textContent = FORM_NAMES[f.def.id][f.form] || '';
    const cb = $('cb' + i);
    cb.style.opacity = f.combo >= 2 ? '1' : '0';
    if (f.combo >= 2) {
      $('cn' + i).textContent = `${f.combo} HITS`;
      $('cd' + i).textContent = `${Math.round(f.comboDmg)} DMG`;
    }
    for (let k = 0; k < 2; k++) {
      $('pip' + i + k).classList.toggle('won', k < sim.wins[i]);
    }
  }
  $('timer').textContent = sim.cfg.mode === 'training' ? '∞' : String(Math.ceil(sim.timer / 60)).padStart(2, '0');
  $('fpsVal').textContent = `${Math.round(state.fps)} FPS · ${getBackend().toUpperCase()}`;
  $('dimBg').style.opacity = sim.superT ? '1' : '0';

  const an = $('ann');
  if (state.announce) {
    const a = state.time - state.announce.t0;
    const dur = (state.announce.kind === 'roundEnd' || state.announce.kind === 'matchEnd') ? 2.5 : 1.4;
    const op = a > dur ? 0 : Math.min(1, a / 0.12) * Math.min(1, (dur - a) / 0.25);
    an.style.opacity = String(Math.max(0, op));
    $('annText').textContent = state.announce.text;
    $('annText').style.color = state.announce.kind === 'fight' ? '#fde047' : state.announce.kind === 'ko' ? '#fb7185' : '#ffffff';
  } else an.style.opacity = '0';

  const cut = $('cutIn');
  if (state.cut) {
    const a = state.time - state.cut.t0;
    const on = a < 1.2;
    const x = !on ? -120 : a < 0.18 ? -120 * (1 - a / 0.18) ** 3 : a < 0.95 ? 0 : 120 * ((a - 0.95) / 0.25) ** 2;
    cut.style.opacity = on ? '1' : '0';
    cut.style.transform = `translateX(${x}vw) skewX(-12deg)`;
    if (on) {
      const c = state.picks[state.cut.who];
      $('cutImg').style.backgroundImage = `url(${PORTRAIT[c]})`;
      $('cutName').textContent = state.cut.name;
    }
  } else cut.style.opacity = '0';

  const mv = $('moveCall');
  if (state.move) {
    const a = state.time - state.move.t0;
    const on = a < 1.05;
    mv.style.opacity = on ? String(Math.min(1, a / 0.08) * Math.min(1, (1.05 - a) / 0.28)) : '0';
    $('moveCallText').textContent = state.move.name;
    $('moveCallText').style.color = state.move.who === 0 ? '#fdba74' : '#fef08a';
  } else mv.style.opacity = '0';

  state.koFlash = Math.max(0, state.koFlash - dt * 1.6);
}

// Unlock audio on first gesture
const unlockAudio = () => { audio.unlock(); };
window.addEventListener('pointerdown', unlockAudio, { once: false });
window.addEventListener('keydown', unlockAudio, { once: false });

// Wire UI buttons
$('scrTitle').addEventListener('click', () => { audio.unlock(); audio.play('ui'); setScreen('mode'); });
document.querySelectorAll('[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.unlock(); audio.play('ui');
    state.mode = btn.dataset.mode;
    state.selectStep = 0;
    if (state.mode === 'demo') {
      startMatch({ mode: 'demo', chars: ['naruto', 'goku'], level: 2, roundsToWin: 2 });
      setScreen('fight');
    } else {
      $('selectTitle').textContent = 'PLAYER 1 — CHOOSE';
      setScreen('select');
    }
  });
});
document.querySelectorAll('[data-char]').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.unlock(); audio.play('ui');
    const c = btn.dataset.char;
    if (state.selectStep === 0) {
      state.picks[0] = c;
      if (state.mode === 'cpu' || state.mode === 'versus') {
        state.selectStep = 1;
        $('selectTitle').textContent = state.mode === 'cpu' ? 'CPU OPPONENT — CHOOSE' : 'PLAYER 2 — CHOOSE';
      } else {
        state.picks[1] = c === 'naruto' ? 'goku' : 'naruto';
        startMatch({ mode: state.mode, chars: state.picks, level: state.level, roundsToWin: 2 });
        setScreen('fight');
      }
    } else {
      state.picks[1] = c;
      if (state.mode === 'cpu') setScreen('difficulty');
      else {
        startMatch({ mode: state.mode, chars: state.picks, level: state.level, roundsToWin: 2 });
        setScreen('fight');
      }
    }
  });
});
document.querySelectorAll('[data-diff]').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.unlock(); audio.play('ui');
    state.level = Number(btn.dataset.diff);
    startMatch({ mode: 'cpu', chars: state.picks, level: state.level, roundsToWin: 2 });
    setScreen('fight');
  });
});
$('btnPause').addEventListener('click', () => {
  if (state.screen === 'fight') { state.paused = true; setScreen('pause'); }
  else if (state.screen === 'pause') { state.paused = false; setScreen('fight'); }
});
$('btnResume').addEventListener('click', () => { state.paused = false; setScreen('fight'); });
$('btnRestart').addEventListener('click', () => {
  startMatch({ mode: state.mode, chars: state.picks, level: state.level, roundsToWin: 2 });
  setScreen('fight');
});
$('btnMenu').addEventListener('click', () => {
  startMatch({ mode: 'demo', chars: ['naruto', 'goku'], level: 2, roundsToWin: 2 });
  setScreen('title');
});
$('btnRematch').addEventListener('click', () => {
  startMatch({ mode: state.mode, chars: state.picks, level: state.level, roundsToWin: 2 });
  setScreen('fight');
});
$('btnBackMenu').addEventListener('click', () => {
  startMatch({ mode: 'demo', chars: ['naruto', 'goku'], level: 2, roundsToWin: 2 });
  setScreen('title');
});
$('btnSSS').addEventListener('click', () => {
  state.sss = !state.sss;
  view.setSSS(state.sss);
  $('btnSSS').classList.toggle('on', state.sss);
  $('chkSSS').checked = state.sss;
});
$('chkSSS').addEventListener('change', (e) => {
  state.sss = e.target.checked;
  view.setSSS(state.sss);
  $('btnSSS').classList.toggle('on', state.sss);
});
$('chkHit').addEventListener('change', (e) => {
  state.hitboxes = e.target.checked;
  view.setHitboxes(state.hitboxes);
});
$('chkMusic').addEventListener('change', (e) => audio.setMusic(e.target.checked));
$('chkVoice').addEventListener('change', (e) => audio.setVoices(e.target.checked));
$('rngVol').addEventListener('input', (e) => audio.setVolume(Number(e.target.value)));
$('selQual').addEventListener('change', (e) => view.stage.setQuality(e.target.value));
$('btnSSS').classList.toggle('on', state.sss);

// Keyboard navigation shortcuts
window.addEventListener('keydown', (e) => {
  if (state.screen === 'title' && (e.code === 'Enter' || e.code === 'Space')) { e.preventDefault(); setScreen('mode'); }
  else if (state.screen === 'fight' && (e.code === 'Escape' || e.code === 'KeyP')) { state.paused = true; setScreen('pause'); }
  else if (state.screen === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) { state.paused = false; setScreen('fight'); }
});

// Mobile Virtual Touch Controls (analog stick + multi-touch action buttons)
const stick = $('touchStick');
const knob = $('stickKnob');
let stickPtr = null;
const updateStick = (e) => {
  const r = stick.getBoundingClientRect();
  const max = r.width * 0.34;
  let dx = e.clientX - (r.left + r.width / 2);
  let dy = e.clientY - (r.top + r.height / 2);
  const len = Math.hypot(dx, dy);
  if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
  knob.style.transform = `translate(${dx}px, ${dy}px)`;
  const dead = max * 0.32;
  input.setTouchButton(0, 'left', dx < -dead);
  input.setTouchButton(0, 'right', dx > dead);
  input.setTouchButton(0, 'up', dy < -dead);
  input.setTouchButton(0, 'down', dy > dead * 0.8);
};
stick.addEventListener('pointerdown', (e) => { e.preventDefault(); stick.setPointerCapture(e.pointerId); stickPtr = e.pointerId; updateStick(e); });
stick.addEventListener('pointermove', (e) => { if (stickPtr === e.pointerId) updateStick(e); });
const endStick = (e) => {
  if (stickPtr !== e.pointerId) return;
  stickPtr = null; knob.style.transform = 'translate(0,0)';
  input.setTouchButton(0, 'left', false); input.setTouchButton(0, 'right', false);
  input.setTouchButton(0, 'up', false); input.setTouchButton(0, 'down', false);
};
stick.addEventListener('pointerup', endStick);
stick.addEventListener('pointercancel', endStick);
document.querySelectorAll('[data-pad]').forEach((btn) => {
  const k = btn.dataset.pad;
  const down = (e) => { e.preventDefault(); btn.setPointerCapture(e.pointerId); btn.classList.add('active'); audio.unlock(); input.setTouchButton(0, k, true); };
  const up = (e) => { e.preventDefault(); btn.classList.remove('active'); input.setTouchButton(0, k, false); };
  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('lostpointercapture', up);
});

window.addEventListener('resize', () => view.stage.resize());

// Start background live AI vs AI match immediately!
startMatch({ mode: 'demo', chars: ['naruto', 'goku'], level: 2, roundsToWin: 2 });

// Optional deterministic URL scene presets for instant showcase / QA inspection
const sceneParam = params.get('scene');
if (params.get('mode') === 'cpu') {
  startMatch({ mode: 'cpu', chars: ['naruto', 'goku'], level: 1, roundsToWin: 2 });
  setScreen('fight');
} else if (sceneParam === 'select') {
  setScreen('select');
} else if (sceneParam === 'clash') {
  startMatch({ mode: 'cpu', chars: ['naruto', 'goku'], level: 2, roundsToWin: 2 });
  sim.phase = 'fight';
  sim.f[0].x = -2.25; sim.f[1].x = 2.25;
  sim.f[0].facing = 1; sim.f[1].facing = -1;
  sim.f[0].setForm(1, sim); sim.f[1].setForm(1, sim);
  sim.f[0].ki = 72; sim.f[1].ki = 86;
  sim.f[0].startMove('sp1', sim); sim.f[0].t = 18; sim.f[0].animF = 18;
  sim.f[1].startMove('sp1', sim); sim.f[1].t = 24; sim.f[1].animF = 24;
  sim.f[0].updatePose(); sim.f[1].updatePose();
  view.stage.fx.clear();
  view.update(0.016, sim, 1.2);
  setScreen('fight');
} else {
  setScreen('title');
}

// Public QA/debug handle
window.__nvg = {
  getStats: () => ({
    backend: getBackend(),
    wasmBytes: 11054,
    sss: state.sss,
    hitboxes: state.hitboxes,
    screen: state.screen,
    phase: sim?.phase,
    fps: Math.round(state.fps),
    forms: sim ? [sim.f[0].form, sim.f[1].form] : [0, 0],
    hp: sim ? [sim.f[0].hp, sim.f[1].hp] : [0, 0],
  }),
  setScreen,
  setSSS: (on) => { state.sss = Boolean(on); view.setSSS(state.sss); },
  setHitboxes: (on) => { state.hitboxes = Boolean(on); view.setHitboxes(state.hitboxes); },
  triggerMove: (who, moveId) => {
    if (!sim) return;
    sim.phase = 'fight';
    sim.f[who].startMove(moveId, sim);
  },
  setForm: (who, form) => { if (sim) sim.f[who].setForm(form, sim); },
};

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - state.last) / 1000);
  state.last = now;
  if (document.hidden || !sim) return;

  if (!state.paused) {
    const scale = sim.slowT > 0 ? 0.25 : 1;
    state.acc += dt * scale;
    let steps = 0;
    const single = sim.cfg.mode !== 'versus';
    while (state.acc >= DT && steps < 5) {
      input.poll(single, sim.frame);
      const in0 = ais[0] ? ais[0].think(sim.f[0], sim.f[1], sim) : input.get(0);
      const in1 = ais[1] ? ais[1].think(sim.f[1], sim.f[0], sim) : sim.cfg.mode === 'cpu' ? neutral : input.get(1);
      sim.step([in0, in1]);
      for (const e of sim.events) handleEvent(e);
      sim.events.length = 0;
      state.acc -= DT;
      steps++;
    }
    if (steps === 5) state.acc = 0;
    state.time += dt;
    view.update(dt, sim, state.time);
    view.stage.render(state.koFlash > 0.6 ? (state.koFlash - 0.6) * 2 : 0);
    updateHud(dt);
    view.stage.autoQuality(state.fps, dt);

    if (sim.phase === 'matchEnd' && state.screen === 'fight' && state.mode !== 'demo') {
      const w = sim.matchWinner;
      $('resTitle').textContent = w < 0 ? 'DRAW' : state.mode === 'cpu' ? (w === 0 ? 'VICTORY' : 'DEFEAT') : `PLAYER ${w + 1} WINS`;
      $('resSub').textContent = w >= 0 ? `${sim.f[w].def.name} wins the battle` : 'Draw match';
      if (!matchReported) {
        matchReported = true;
        if (state.mode === 'cpu' && w === 0) {
          portal.emit({
            type: 'boss_defeated',
            won: true,
            bossDefeated: true,
            score: Math.round(sim.f[0].hp * 10 + sim.wins[0] * 250 + state.level * 150),
            label: `Defeated ${sim.f[1].def.name} (Lv ${state.level + 1})`,
          });
        } else if (state.mode === 'versus' && w >= 0) {
          portal.emit({
            type: 'win',
            won: true,
            score: Math.round(sim.f[w].hp * 10 + 200),
            label: `Versus win: ${sim.f[w].def.name}`,
          });
        } else {
          portal.emit({
            type: 'complete',
            won: false,
            score: Math.round(sim.f[0].hp * 5),
            label: `${state.mode} match ended`,
          });
        }
      }
      setScreen('result');
    }
  }
}
requestAnimationFrame(frame);
