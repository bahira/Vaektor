// SOTA 5-Shot VOSTFR Opening Cutscene Director for Secret of Levier-IA · Chapitre I
// Combines a hand-painted Hiroo Isono watercolor prologue mural, certified vaektor.wasm
// Kim-Kim-Shin C^2 SE(3) Cubic B-Spline cinematography, 2.35:1 CinemaScope framing,
// dynamic golden-to-twilight color grading, and 4 studio-mastered Japanese neural voices.
import * as THREE from '../vendor/three.module.js';
import { lookAtPose, evalSE3Spline, applyPoseToObject3D } from './se3.mjs';

export const OPENING_DURATION = 27.5;

const SHOTS = [
  {
    id: 1,
    start: 0.0,
    end: 7.4,
    label: "L'Aube du Savoir",
    sub: "«\u00a0Depuis des siècles, l'Arbre Levier-IA éclaire la vallée d'une intelligence libre et souveraine.\u00a0»",
  },
  {
    id: 2,
    start: 7.4,
    end: 13.6,
    label: "L'Ombre sur le Sanctuaire",
    sub: "«\u00a0Mais Vespera a étendu son voile d'ombre, scellant le Sanctuaire derrière une barrière arcanique.\u00a0»",
  },
  {
    id: 3,
    start: 13.6,
    end: 18.2,
    label: 'Les Deux Sceaux',
    sub: "«\u00a0Seuls les deux Sceaux Runiques des Ruines du Savoir peuvent briser son emprise.\u00a0»",
  },
  {
    id: 4,
    start: 18.2,
    end: 23.6,
    label: 'La Vallée Vivante',
    sub: "Yoann\u00a0: «\u00a0En route, Romain\u00a0! Reprenons ensemble la lumière de l'Arbre Sacré\u00a0!\u00a0»",
  },
  {
    id: 5,
    start: 23.6,
    end: OPENING_DURATION,
    label: "Chapitre I : L'Éveil du Sanctuaire",
    sub: '',
  },
];

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function buildPaths(isPortrait) {
  const distMul = isPortrait ? 1.42 : 1.0;
  // Shot 2: Sweeping low heroic orbit inside the Sanctuary (north of barrier z=-11.35!)
  const shot2 = [
    lookAtPose([6.4 * (isPortrait ? 0.92 : 1.0), isPortrait ? 5.2 : 4.4, isPortrait ? -11.9 : -12.4], [0, isPortrait ? 4.2 : 3.8, -23.0]),
    lookAtPose([2.0 * (isPortrait ? 0.85 : 1.0), isPortrait ? 5.6 : 5.2, isPortrait ? -11.6 : -11.2], [0, isPortrait ? 4.1 : 3.9, -23.2]),
    lookAtPose([-5.0 * (isPortrait ? 0.9 : 1.0), isPortrait ? 5.8 : 5.6, isPortrait ? -11.9 : -12.4], [0, isPortrait ? 4.0 : 3.6, -23.0]),
  ];
  // Shot 3: Wide heroic vista showing BOTH Runic Seals (±6.8), Arcane Barrier, XPBD banners & Golems
  const shot3 = [
    lookAtPose([-4.2 * (isPortrait ? 0.9 : 1.0), 5.3, isPortrait ? 14.5 : 10.8], [0, 2.5, -5.0]),
    lookAtPose([0.0, 5.8, isPortrait ? 15.8 : 11.6], [0, 2.6, -6.5]),
    lookAtPose([4.2 * (isPortrait ? 0.9 : 1.0), 5.1, isPortrait ? 13.8 : 9.8], [0, 2.2, -4.5]),
  ];
  // Shot 4: North-facing poetic glide over Hameau cottages, hero trio, lantern bridge & sparkling river
  const shot4 = [
    lookAtPose([5.8 * (isPortrait ? 0.72 : 1.0), 4.6, 29.8], [0, 1.9, 17.0]),
    lookAtPose([1.8 * (isPortrait ? 0.55 : 1.0), 4.3, 32.0], [0, 1.8, 18.8]),
    lookAtPose([-1.6 * (isPortrait ? 0.45 : 1.0), 4.9, 33.8], [0.2, 1.7, 21.8]),
  ];
  // Shot 5: Seamless centered arrival directly into playable Hameau de Levier pose (all 3 chars framed!)
  const endDist = isPortrait ? 15.2 : 11.4;
  const endElev = isPortrait ? 7.6 : 5.5;
  const endX = isPortrait ? 0.25 : 0.53;
  const endLook = [isPortrait ? 0.4 : 0.43, 1.5, 25.2 - 2.0];
  const endPos = [endX, endElev, 25.2 + endDist];
  const shot5 = [
    lookAtPose([isPortrait ? -0.4 : -1.5, isPortrait ? 6.8 : 5.3, isPortrait ? 38.0 : 34.4], [0.3, 1.7, 23.6]),
    lookAtPose([0.0, endElev + 0.9, 25.2 + endDist + 1.4], [0.35, 1.65, 23.4]),
    lookAtPose(endPos, endLook),
  ];
  return { shot2, shot3, shot4, shot5, endPos, endLook };
}

export function createOpeningCutscene({ camera, world, fx, audio, hd2dPass, lights, bloom, ui, onComplete }) {
  let active = false;
  let time = 0;
  let lastShotId = 0;
  let fired = {};
  let cachedPortrait = null;
  let paths = buildPaths(window.innerHeight > window.innerWidth);

  const tintShadow = new THREE.Color('#1a5c54');
  const tintDawn = new THREE.Color('#fff1cc');

  function ensurePaths() {
    const isPortrait = window.innerHeight > window.innerWidth;
    if (cachedPortrait !== isPortrait) {
      cachedPortrait = isPortrait;
      paths = buildPaths(isPortrait);
    }
    return paths;
  }

  function restoreDefaults() {
    if (hd2dPass) {
      hd2dPass.uniforms.uWarmth.value = 0.09;
      hd2dPass.uniforms.uVignette.value = 0.22;
      hd2dPass.uniforms.uDof.value = 1.0;
      hd2dPass.uniforms.uTintMix.value = 0.0;
      hd2dPass.uniforms.uFade.value = 1.0;
    }
    if (lights) {
      lights.sun.intensity = 1.65;
      lights.hemi.intensity = 1.15;
    }
    if (bloom) bloom.strength = 0.22;
    if (world?.barrierMesh?.material?.uniforms?.uOpacity) {
      world.barrierMesh.material.uniforms.uOpacity.value = 0.92;
    }
    if (ui.mural) ui.mural.style.opacity = '0';
    if (ui.credit) ui.credit.classList.remove('show');
    if (ui.chapterCard) ui.chapterCard.classList.remove('show');
    if (ui.subtitle) ui.subtitle.textContent = '';
    if (ui.progress) ui.progress.style.width = '0%';
    document.body.classList.remove('in-cutscene');
    document.body.classList.remove('letterbox-open');
  }

  function triggerOneShots(prevT, curT, playAudio = true) {
    const crossed = (key, ts) => !fired[key] && curT >= ts && prevT <= ts;
    if (crossed('swell', 0.05)) {
      fired.swell = true;
      if (playAudio) audio.sfxCinematicSwell();
    }
    if (crossed('n1', 0.45)) {
      fired.n1 = true;
      if (playAudio) audio.playNarration(1, 0.96);
    }
    if (crossed('n2', 7.85)) {
      fired.n2 = true;
      if (playAudio) audio.playNarration(2, 0.98);
    }
    if (crossed('shadowPulse', 9.2)) {
      fired.shadowPulse = true;
      if (playAudio) audio.sfxShadowPulse();
      fx.crystalNova(0, 1.2, -22.5, '#5dffaa');
      fx.screenShake(0.32, 0.36);
    }
    if (crossed('n3', 13.95)) {
      fired.n3 = true;
      if (playAudio) audio.playNarration(3, 0.98);
    }
    if (crossed('sealSpark', 15.1)) {
      fired.sealSpark = true;
      for (const s of world.seals) {
        fx.burst([s.x, s.y + 2.4, s.z], {
          count: 34, direction: [0, 1, 0], spread: 0.7,
          speedMin: 1.8, speedMax: 4.8, lifeMin: 0.5, lifeMax: 1.15,
          sizeMin: 0.14, sizeMax: 0.3,
          colorStart: [0.35, 1.0, 0.96], colorEnd: [1.0, 0.92, 0.48],
        });
      }
    }
    if (crossed('n4', 18.55)) {
      fired.n4 = true;
      if (playAudio) audio.playNarration(4, 1.0);
    }
    if (crossed('chapterChime', 23.95)) {
      fired.chapterChime = true;
      if (playAudio) audio.sfxChapterChime();
      fx.swapSwirl(0.6, 0.1, 25.2, '#ffe078');
      fx.swapSwirl(-2.0, 0.1, 25.4, '#4af5e8');
    }
  }

  function applyVisualState(curT) {
    const p = ensurePaths();
    const shot = SHOTS.find((s) => curT >= s.start && curT < s.end) || SHOTS[SHOTS.length - 1];
    lastShotId = shot.id;

    // Progress hairline
    if (ui.progress) {
      ui.progress.style.width = `${Math.min(100, (curT / OPENING_DURATION) * 100).toFixed(2)}%`;
    }
    if (ui.shotTag) {
      ui.shotTag.textContent = `${shot.label} · SE(3) B-SPLINE`;
    }

    // Fade from black at opening start
    const fadeIn = smoothstep(0.0, 0.95, curT);
    if (hd2dPass) hd2dPass.uniforms.uFade.value = fadeIn;

    // Mural visibility + smooth GPU Ken Burns drift during Shot 1 (cross-dissolves into 3D Sanctuary)
    if (ui.mural) {
      const mOp = 1.0 - smoothstep(6.2, 7.5, curT);
      ui.mural.style.opacity = mOp.toFixed(3);
      if (mOp > 0.01) {
        const k = Math.min(1, curT / 7.5);
        const sc = 1.03 + k * 0.075;
        const tx = -1.2 + k * 2.4;
        const ty = 0.8 - k * 1.6;
        ui.mural.style.transform = `scale(${sc.toFixed(4)}) translate(${tx.toFixed(2)}%, ${ty.toFixed(2)}%)`;
      }
    }

    // Shot 1 Credit ("LEVIER IA × VÆKTOR PRÉSENTE")
    if (ui.credit) {
      const showCredit = curT >= 0.9 && curT <= 5.8;
      ui.credit.classList.toggle('show', showCredit);
    }

    // Shot 5 Chapter I Title Card
    if (ui.chapterCard) {
      const showChap = curT >= 23.85 && curT <= 26.65;
      ui.chapterCard.classList.toggle('show', showChap);
    }

    // Letterbox glides open gracefully in the final 1.1s so gameplay starts without any cut
    document.body.classList.toggle('letterbox-open', curT >= 26.35);

    // Subtitle text
    if (ui.subtitle) {
      let txt = '';
      if (shot.id === 1 && curT >= 0.45 && curT <= 6.95) txt = shot.sub;
      else if (shot.id === 2 && curT >= 7.7 && curT <= 13.3) txt = shot.sub;
      else if (shot.id === 3 && curT >= 13.9 && curT <= 17.95) txt = shot.sub;
      else if (shot.id === 4 && curT >= 18.45 && curT <= 23.35) txt = shot.sub;
      ui.subtitle.textContent = txt;
    }

    // Camera choreography via certified vaektor.wasm Kim-Kim-Shin SE(3) Cubic B-Spline
    let camPose;
    if (shot.id === 1) {
      // Hold Sanctuary establishing pose beneath mural cross-dissolve
      camPose = evalSE3Spline(p.shot2, 0.0);
    } else if (shot.id === 2) {
      const k = smoothstep(shot.start, shot.end, curT);
      camPose = evalSE3Spline(p.shot2, k * (p.shot2.length - 1));
    } else if (shot.id === 3) {
      const k = smoothstep(shot.start, shot.end, curT);
      camPose = evalSE3Spline(p.shot3, k * (p.shot3.length - 1));
    } else if (shot.id === 4) {
      const k = smoothstep(shot.start, shot.end, curT);
      camPose = evalSE3Spline(p.shot4, k * (p.shot4.length - 1));
    } else {
      const k = smoothstep(shot.start, OPENING_DURATION - 0.5, curT);
      camPose = evalSE3Spline(p.shot5, k * (p.shot5.length - 1));
    }
    const [sx, sy, sz] = fx.getShakeOffset();
    applyPoseToObject3D(camera, camPose);
    camera.position.x += sx;
    camera.position.y += sy;
    camera.position.z += sz;

    // Dynamic Color Grading & Lighting mood shift (Golden Dawn -> Emerald Twilight -> Warm Sunlit)
    const twilightIn = smoothstep(7.0, 9.6, curT);
    const twilightOut = smoothstep(11.8, 15.2, curT);
    const twilight = twilightIn * (1.0 - twilightOut);
    if (hd2dPass) {
      hd2dPass.uniforms.uTintColor.value.copy(twilight > 0.01 ? tintShadow : tintDawn);
      hd2dPass.uniforms.uTintMix.value = twilight * 0.34;
      hd2dPass.uniforms.uWarmth.value = 0.09 + (1.0 - twilight) * 0.03;
      hd2dPass.uniforms.uVignette.value = 0.22 + twilight * 0.18;
      hd2dPass.uniforms.uDof.value = 1.0 + twilight * 0.25;
    }
    if (lights) {
      lights.sun.intensity = 1.65 - twilight * 0.76;
      lights.hemi.intensity = 1.15 - twilight * 0.3;
    }
    if (bloom) bloom.strength = 0.22 + twilight * 0.2;
    if (world?.barrierMesh?.material?.uniforms?.uOpacity) {
      const pulse = Math.sin(curT * 5.0) * 0.12;
      world.barrierMesh.material.uniforms.uOpacity.value = 0.88 + twilight * 0.2 + pulse * twilight;
    }
  }

  function finish(wasSkipped = false) {
    if (!active && !wasSkipped) return;
    active = false;
    audio.stopNarration();
    const p = ensurePaths();
    restoreDefaults();
    camera.position.set(p.endPos[0], p.endPos[1], p.endPos[2]);
    camera.lookAt(p.endLook[0], p.endLook[1], p.endLook[2]);
    if (onComplete) onComplete({ skipped: wasSkipped, endPos: p.endPos, endLook: p.endLook });
  }

  return {
    duration: OPENING_DURATION,
    isActive: () => active,
    getShot: () => lastShotId,
    getTime: () => time,
    start() {
      active = true;
      time = 0;
      lastShotId = 1;
      fired = {};
      document.body.classList.add('in-cutscene');
      document.body.classList.remove('letterbox-open');
      applyVisualState(0);
      triggerOneShots(0, 0.06, true);
    },
    seek(sec, withFx = true) {
      const clamped = Math.max(0, Math.min(OPENING_DURATION - 0.02, Number(sec) || 0));
      active = true;
      fired = {};
      time = clamped;
      document.body.classList.add('in-cutscene');
      document.body.classList.remove('letterbox-open');
      if (withFx) {
        if (clamped >= 7.4 && clamped < 13.6) {
          fx.crystalNova(0, 1.2, -22.5, '#5dffaa');
        } else if (clamped >= 13.6 && clamped < 18.2) {
          for (const s of world.seals) {
            fx.burst([s.x, s.y + 2.4, s.z], {
              count: 28, direction: [0, 1, 0], spread: 0.7,
              speedMin: 1.5, speedMax: 4.0, lifeMin: 0.6, lifeMax: 1.2,
              sizeMin: 0.14, sizeMax: 0.3,
              colorStart: [0.35, 1.0, 0.96], colorEnd: [1.0, 0.92, 0.48],
            });
          }
        }
      }
      applyVisualState(clamped);
    },
    skip() {
      if (!active) return;
      finish(true);
    },
    update(dt) {
      if (!active) return;
      const prev = time;
      time = Math.min(OPENING_DURATION, time + dt);
      triggerOneShots(prev, time, true);
      applyVisualState(time);
      if (time >= OPENING_DURATION) finish(false);
    },
  };
}
