// AETHER DRIFT · SE(3) Orbital Interceptor — Main Browser Controller
// Zero CDN, zero Three.js. Supports keyboard + touch-drag + thumb buttons + Gold Saucer portal hooks.

import { createAetherRenderer } from './renderer.mjs';
import { createAetherSim } from './sim.mjs';
import { createAetherAudio } from './audio.mjs';
import { getReturnUrl, recordGameEvent, postPortalEvent } from '../engine/portal-bridge.mjs';

const $ = (id) => document.getElementById(id);

function parseParams() {
  const p = new URLSearchParams(window.location.search || '');
  return {
    phase: p.get('phase') || null,
    lockedT: p.has('t') && Number.isFinite(parseFloat(p.get('t'))) ? parseFloat(p.get('t')) : null,
    hudOff: p.get('hud') === '0' || p.get('hud') === 'false',
    hasPortal: p.has('portal') || p.has('return'),
  };
}

async function boot() {
  const params = parseParams();
  if (params.hudOff) document.body.classList.add('hud-qa-hidden');

  if (params.hasPortal) {
    const back = $('hudBack');
    const txt = $('hudBackTxt');
    if (back) {
      back.href = getReturnUrl('./index.html');
      back.setAttribute('aria-label', 'Return to VÆKTOR Arcade');
    }
    if (txt) txt.textContent = 'ARCADE';
  }

  const canvas = $('glCanvas');
  const renderer = createAetherRenderer(canvas);
  const sim = await createAetherSim({
    wasmUrl: './vaektor.wasm',
    xlWasmUrl: './vaektor-xl-simd.wasm',
    seed: 20261230,
  });
  const audio = createAetherAudio();

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, window.matchMedia('(pointer: coarse)').matches ? 1.5 : 2.0);
    renderer.resize(window.innerWidth, window.innerHeight, dpr);
  }
  resize();
  window.addEventListener('resize', resize);

  // Input state (Keyboard + Touch)
  const keys = new Set();
  let touchMoveX = 0, touchMoveY = 0;
  let touchFire = false, touchBoost = false;
  let dragId = null, dragX0 = 0, dragY0 = 0;

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', ' '].includes(e.key)) {
      e.preventDefault();
    }
    keys.add(e.code);
    if (e.code === 'KeyH') document.body.classList.toggle('hud-hidden');
    if (e.code === 'KeyI') $('telemetryDrawer').classList.toggle('open');
    if (e.code === 'KeyM') toggleAudio();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));

  canvas.addEventListener('pointerdown', (e) => {
    audio.unlock();
    if (dragId === null && e.pointerType !== 'mouse') {
      dragId = e.pointerId;
      dragX0 = e.clientX;
      dragY0 = e.clientY;
    } else if (e.pointerType === 'mouse' && sim.getTelemetry().phase !== 'title') {
      touchFire = true;
    }
  });
  window.addEventListener('pointermove', (e) => {
    if (e.pointerId === dragId) {
      touchMoveX = Math.max(-1, Math.min(1, (e.clientX - dragX0) / 56));
      touchMoveY = Math.max(-1, Math.min(1, -(e.clientY - dragY0) / 56));
    }
  });
  const endPointer = (e) => {
    if (e.pointerId === dragId) { dragId = null; touchMoveX = 0; touchMoveY = 0; }
    if (e.pointerType === 'mouse') touchFire = false;
  };
  window.addEventListener('pointerup', endPointer);
  window.addEventListener('pointercancel', endPointer);

  const btnFire = $('btnFire');
  const btnBoost = $('btnBoost');
  btnFire.addEventListener('pointerdown', (e) => { e.stopPropagation(); audio.unlock(); touchFire = true; });
  btnFire.addEventListener('pointerup', () => { touchFire = false; });
  btnFire.addEventListener('pointercancel', () => { touchFire = false; });
  btnBoost.addEventListener('pointerdown', (e) => { e.stopPropagation(); audio.unlock(); touchBoost = true; });
  btnBoost.addEventListener('pointerup', () => { touchBoost = false; });
  btnBoost.addEventListener('pointercancel', () => { touchBoost = false; });

  function toggleAudio() {
    audio.unlock();
    audio.setMuted(!audio.isMuted());
    $('btnAudio').classList.toggle('active', !audio.isMuted());
  }
  $('btnAudio').classList.add('active');
  $('btnAudio').addEventListener('click', toggleAudio);
  $('btnHud').addEventListener('click', () => document.body.classList.toggle('hud-hidden'));
  $('btnInfo').addEventListener('click', () => {
    $('telemetryDrawer').classList.toggle('open');
    $('btnInfo').classList.toggle('active', $('telemetryDrawer').classList.contains('open'));
  });

  let victorySent = false;
  let lastPhase = 'title';

  function emitPortal(type, extra = {}) {
    if (params.hudOff) return;
    try {
      recordGameEvent('aether-drift', { type, ...extra });
      postPortalEvent('aether-drift', { type, ...extra });
    } catch {
      // Keep game loop isolated from storage/portal errors
    }
  }

  function startMission() {
    audio.unlock();
    victorySent = false;
    sim.start();
    $('titleOverlay').classList.add('hidden');
    $('debriefOverlay').classList.add('hidden');
    emitPortal('play', { score: 120 });
  }

  $('btnPlay').addEventListener('click', startMission);
  $('btnRestart').addEventListener('click', startMission);
  $('btnReplay').addEventListener('click', () => {
    if (sim.startReplay()) {
      $('debriefOverlay').classList.add('hidden');
    }
  });
  $('btnCopyReceipt').addEventListener('click', () => {
    const r = sim.getReceipt();
    if (!r) return;
    navigator.clipboard?.writeText(r.canonicalJson).then(() => {
      $('btnCopyReceipt').textContent = 'Copied!';
      setTimeout(() => { $('btnCopyReceipt').textContent = 'Copy Receipt'; }, 1400);
    }).catch(() => {});
  });

  function readInput() {
    let mx = touchMoveX, my = touchMoveY;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) my += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) my -= 1;
    const fire = touchFire || keys.has('Space') || keys.has('KeyJ') || keys.has('KeyZ');
    const boost = touchBoost || keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyK') || keys.has('KeyX');
    return { moveX: Math.max(-1, Math.min(1, mx)), moveY: Math.max(-1, Math.min(1, my)), fire, boost };
  }

  let fps = 0, frames = 0, fpsAcc = 0, lastNow = performance.now();

  function updateHud(t) {
    $('hudScore').textContent = String(t.score);
    $('hudCombo').textContent = `×${t.combo}`;
    $('hudRank').textContent = t.rank;
    $('hullFill').style.width = `${Math.max(0, Math.min(100, t.hull))}%`;
    $('boostFill').style.width = `${Math.max(0, Math.min(100, t.boostEnergy))}%`;

    const showBoss = t.bossActive && (t.phase === 'boss');
    $('bossBar').classList.toggle('show', showBoss);
    if (showBoss) {
      $('bossFill').style.width = `${Math.max(0, Math.min(100, (t.bossHp / t.bossMaxHp) * 100))}%`;
      const pips = $('pylonPips').children;
      const alive = t.bossPylonsAlive;
      for (let i = 0; i < pips.length; i++) {
        pips[i].classList.toggle('broken', i >= alive);
      }
    }

    if (t.phase === 'victory' || t.phase === 'gameover') {
      $('titleOverlay').classList.add('hidden');
      $('debriefOverlay').classList.remove('hidden');
      $('debriefEyebrow').textContent = t.phase === 'victory' ? 'AEGIS-ZERO Neutralized' : 'Hull Breached';
      $('debriefTitle').textContent = t.phase === 'victory' ? 'VICTORY' : 'SIGNAL LOST';
      $('dbScore').textContent = String(t.score);
      $('dbRank').textContent = t.rank;
      $('dbKills').textContent = String(t.kills);
      $('dbGates').textContent = String(t.gatesPassed);
      $('dbCombo').textContent = `×${t.maxCombo}`;
      $('dbVkp1').textContent = t.vkp1Frames >= 2 ? `${t.vkp1Ratio.toFixed(2)}×` : '--';
      $('dbReceipt').textContent = t.receiptSha256
        ? `SHA-256: ${t.receiptSha256.slice(0, 24)}…`
        : 'SHA-256: --';
      if (t.phase === 'victory' && !victorySent && lastPhase !== 'victory') {
        victorySent = true;
        emitPortal('boss_defeated', { score: t.score, won: true, bossDefeated: true, label: 'AEGIS-ZERO' });
      }
    } else if (t.phase === 'title') {
      $('titleOverlay').classList.remove('hidden');
      $('debriefOverlay').classList.add('hidden');
    } else {
      $('titleOverlay').classList.add('hidden');
      $('debriefOverlay').classList.add('hidden');
    }
    lastPhase = t.phase;

    const rStats = renderer.getStats();
    $('tmFps').textContent = fps > 0 ? `${Math.round(fps)}` : '--';
    $('tmDraw').textContent = `${rStats.drawCalls} / ${(rStats.triangles / 1000).toFixed(1)}k`;
    $('tmXl').textContent = t.xlSimd ? `${t.xlKernelUs.toFixed(0)} µs (0-copy)` : 'JS fallback';
    $('tmSwarm').textContent = String(t.swarmCount);
    $('tmWasm').textContent = t.vaektorWasmBytes > 0 ? `${t.vaektorWasmBytes} B` : 'JS fallback';
    $('tmVkp1').textContent = `${t.vkp1Frames}${t.vkp1Ratio > 1 ? ` (${t.vkp1Ratio}×)` : ''}`;
    $('tmHdr').textContent = rStats.hdr ? 'RGBA16F ACES' : 'RGBA8 ACES';
  }

  function advanceTo(targetSec, fire = true) {
    const dt = 1 / 60;
    const steps = Math.max(1, Math.min(240, Math.round(targetSec / dt)));
    let fs = null;
    for (let i = 0; i < steps; i++) {
      const mX = Math.sin(i * 0.05) * 0.35;
      const mY = Math.cos(i * 0.04) * 0.2;
      fs = sim.step(dt, { moveX: mX, moveY: mY, fire: fire && i % 4 === 0, boost: false });
    }
    return fs;
  }

  let paused = false;

  // Deterministic URL jump for QA screenshots
  if (params.phase) {
    sim.setPhase(params.phase);
    if (params.phase === 'victory') victorySent = true;
  }
  if (params.lockedT !== null) {
    paused = true;
    const fs = advanceTo(Math.min(params.lockedT, 4.0), params.phase === 'play' || params.phase === 'boss');
    renderer.render(fs || sim.getFrameState());
    updateHud(sim.getTelemetry());
  } else {
    renderer.render(sim.getFrameState());
    updateHud(sim.getTelemetry());
  }

  function tick(now) {
    if (paused) return;
    const rawDt = Math.max(0.001, (now - lastNow) * 0.001);
    lastNow = now;
    const dt = Math.min(0.05, rawDt);

    const fs = sim.step(dt, readInput());
    const evs = sim.consumeEvents();
    for (let i = 0; i < evs.length; i++) audio.handleEvent(evs[i]);
    audio.updateEngine(fs.boostFactor, fs.bossFactor > 0.5);

    renderer.render(fs);
    frames++; fpsAcc += rawDt;
    if (fpsAcc >= 0.35) { fps = frames / fpsAcc; frames = 0; fpsAcc = 0; }
    updateHud(sim.getTelemetry());
    requestAnimationFrame(tick);
  }

  if (!paused) requestAnimationFrame(tick);

  window.__aether = {
    ready: true,
    start: () => startMission(),
    setPhase: (ph) => {
      sim.setPhase(ph);
      if (ph === 'victory') victorySent = true;
      const fs = sim.step(1 / 60, { fire: true });
      renderer.render(fs);
      updateHud(sim.getTelemetry());
    },
    setTime: (tSec) => {
      paused = true;
      const fs = advanceTo(Math.max(0.05, Number(tSec) || 1.0), true);
      renderer.render(fs);
      updateHud(sim.getTelemetry());
    },
    triggerBoost: () => {
      const fs = sim.step(1 / 60, { boost: true });
      renderer.render(fs);
      updateHud(sim.getTelemetry());
    },
    triggerFire: () => {
      const fs = sim.step(1 / 60, { fire: true });
      renderer.render(fs);
      updateHud(sim.getTelemetry());
    },
    startReplay: () => sim.startReplay(),
    getTelemetry: () => ({ ...sim.getTelemetry(), ...renderer.getStats() }),
    getReceipt: () => sim.getReceipt(),
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => boot().catch((e) => console.error('[AETHER-DRIFT]', e)), { once: true });
} else {
  boot().catch((e) => console.error('[AETHER-DRIFT]', e));
}
