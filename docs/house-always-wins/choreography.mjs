// VÆKTOR CHRONICLES — THE HOUSE ALWAYS WINS (Duel of the Obsidian Krayt)
// Pure-JS 52.0s 8-beat choreography, aspect-aware Director Cam & deterministic 6-DOF SE(3) prop physics.
// Zero DOM / WebGL / Node imports (isomorphic & directly unit-testable).

export const DURATION = 52.0;

export const BEATS = Object.freeze([
  Object.freeze({ id: 'blackout',       label: 'BLACKOUT',       start: 0.0,  end: 4.8,  accent: 'gold' }),
  Object.freeze({ id: 'crimson-dawn',   label: 'CRIMSON DAWN',   start: 4.8,  end: 10.5, accent: 'crimson' }),
  Object.freeze({ id: 'azure-ignition', label: 'AZURE IGNITION', start: 10.5, end: 15.5, accent: 'azure' }),
  Object.freeze({ id: 'first-clash',    label: 'FIRST CLASH',    start: 15.5, end: 21.5, accent: 'dual' }),
  Object.freeze({ id: 'duel-of-fates',  label: 'DUEL OF FATES',  start: 21.5, end: 26.0, accent: 'dual' }),
  Object.freeze({ id: 'saber-lock',     label: 'SABER LOCK',     start: 26.0, end: 33.5, accent: 'dual' }),
  Object.freeze({ id: 'force-clash',    label: 'FORCE CLASH',    start: 33.5, end: 42.5, accent: 'azure' }),
  Object.freeze({ id: 'bar-crash',      label: 'BAR CRASH',      start: 42.5, end: 48.2, accent: 'gold' }),
  Object.freeze({ id: 'epilogue',       label: 'EPILOGUE',       start: 48.2, end: 52.0, accent: 'azure' }),
]);

export const SUBTITLES = Object.freeze([
  { start: 0.5,  end: 4.4,  speaker: 'GORRAK', color: '#ffe2a6', text: 'Cut the lights… lock the vault doors!' },
  { start: 5.4,  end: 9.2,  speaker: 'VEXIS',  color: '#ff9c97', text: 'At last… a true Vanguard.' },
  { start: 11.0, end: 14.8, speaker: 'KAELEN', color: '#8ee3ff', text: "You're not leaving with the Chrono-Core." },
  { start: 27.0, end: 31.4, speaker: 'VEXIS',  color: '#ff9c97', text: 'Your blade trembles, knight. The house takes all.' },
  { start: 33.8, end: 36.2, speaker: 'KAELEN', color: '#8ee3ff', text: 'Enough!' },
  { start: 43.2, end: 46.8, speaker: 'GORRAK', color: '#ffe2a6', text: 'My bar! My vault! Stop them—!' },
  { start: 48.5, end: 51.6, speaker: 'KAELEN', color: '#8ee3ff', text: 'The house loses tonight, Gorrak.' },
]);

export const TITLE_CARD = Object.freeze({
  start: 0.25,
  end: 4.2,
  eyebrow: 'VÆKTOR CHRONICLES · RAW WEBGL2 HDR',
  title: 'THE HOUSE ALWAYS WINS',
  sub: 'DUEL OF THE OBSIDIAN KRAYT',
});

// Exact room layout constants (shared between main.mjs and physics)
export const LAYOUT = Object.freeze({
  floorY: 0.0,
  barX: -4.15,
  barZ: -1.6,
  shelfX: -4.95,
  throneX: 1.55,
  throneZ: -3.25,
  throneY: 0.38,
  doorX: 4.75,
  doorZ: -2.05,
  blastDoorX: 2.85,
  blastDoorZ: -5.45,
  stoolFirePos: [-2.65, 0.72, -0.35],
});

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerp3(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / Math.max(1e-6, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function hash01(seed) {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function quatFromAxisAngle(ax, ay, az, ang) {
  const len = Math.hypot(ax, ay, az) || 1;
  const h = ang * 0.5;
  const s = Math.sin(h) / len;
  return [ax * s, ay * s, az * s, Math.cos(h)]; // [qx,qy,qz,qw]
}

export function getBeatAt(t) {
  const tt = clamp(t, 0, DURATION - 1e-4);
  for (let i = 0; i < BEATS.length; i++) {
    const b = BEATS[i];
    if (tt >= b.start && tt < b.end) return { ...b, index: i, progress: (tt - b.start) / (b.end - b.start) };
  }
  const last = BEATS[BEATS.length - 1];
  return { ...last, index: BEATS.length - 1, progress: 1 };
}

export function getSubtitleAt(t) {
  for (const s of SUBTITLES) {
    if (t >= s.start && t <= s.end) {
      const fadeIn = smoothstep(s.start, s.start + 0.28, t);
      const fadeOut = 1 - smoothstep(s.end - 0.32, s.end, t);
      return { ...s, alpha: fadeIn * fadeOut };
    }
  }
  return null;
}

// Deterministic 36 PBR bottles arranged on 3 backlit bar tiers
const BOTTLE_COLORS = [
  [0.95, 0.14, 0.22], // ruby
  [0.14, 0.72, 1.00], // cyan
  [0.16, 0.92, 0.44], // emerald
  [1.00, 0.56, 0.10], // amber
  [0.84, 0.20, 0.96], // plasma magenta
];

const BOTTLE_SPECS = (() => {
  const arr = [];
  const tiers = [1.56, 2.18, 2.80];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 12; c++) {
      const i = r * 12 + c;
      const z = -4.35 + c * 0.44 + (hash01(i * 3 + 1) - 0.5) * 0.08;
      const x = LAYOUT.shelfX + 0.22 + (hash01(i * 5 + 2) - 0.5) * 0.10;
      const h = 0.26 + hash01(i * 7 + 3) * 0.13;
      const rad = 0.045 + hash01(i * 11 + 4) * 0.015;
      const col = BOTTLE_COLORS[(i + r * 2) % BOTTLE_COLORS.length];
      // Blast timing starts at 34.0s (FORCE CLASH) through 35.6s
      const blastT = 33.95 + hash01(i * 13 + 7) * 1.15;
      const vx = 2.6 + hash01(i * 17 + 11) * 5.8;
      const vy = 1.6 + hash01(i * 19 + 13) * 3.8;
      const vz = (hash01(i * 23 + 17) - 0.38) * 6.4;
      const spinAxis = [hash01(i * 29) - 0.5, hash01(i * 31) - 0.5, hash01(i * 37) - 0.5];
      const spinRate = 5.0 + hash01(i * 41) * 11.0;
      arr.push({
        id: i, home: [x, tiers[r] + h * 0.5, z], h, rad, color: col,
        blastT, vel: [vx, vy, vz], spinAxis, spinRate,
      });
    }
  }
  return arr;
})();

export function getBottleCount() {
  return BOTTLE_SPECS.length;
}

export function evalBottles(t) {
  const g = 11.8;
  const out = new Array(BOTTLE_SPECS.length);
  for (let i = 0; i < BOTTLE_SPECS.length; i++) {
    const b = BOTTLE_SPECS[i];
    if (t < b.blastT) {
      out[i] = {
        pos: b.home,
        quat: [0, 0, 0, 1],
        scale: [b.rad, b.h, b.rad],
        color: b.color,
        blasted: false,
      };
      continue;
    }
    const dt = t - b.blastT;
    const x = b.home[0] + b.vel[0] * (1 - Math.exp(-dt * 0.58)) / 0.58;
    const z = clamp(b.home[2] + b.vel[2] * (1 - Math.exp(-dt * 0.62)) / 0.62, -4.9, 4.6);
    // Analytic ballistic arc with 1 damped floor bounce & resting roll on side
    const yFree = b.home[1] + b.vel[1] * dt - 0.5 * g * dt * dt;
    const restY = b.rad * 0.95;
    let y = yFree;
    let spinAng = dt * b.spinRate;
    if (yFree <= restY) {
      // Solve impact time roughly via quadratic for single crisp bounce
      const disc = Math.sqrt(b.vel[1] * b.vel[1] + 2 * g * Math.max(0.01, b.home[1] - restY));
      const tHit = (b.vel[1] + disc) / g;
      const dt2 = dt - tHit;
      const vBounce = disc * 0.34;
      const y2 = restY + vBounce * dt2 - 0.5 * g * dt2 * dt2;
      if (y2 > restY) {
        y = y2;
        spinAng = tHit * b.spinRate + dt2 * b.spinRate * 0.45;
      } else {
        y = restY;
        const settle = Math.min(1, dt2 * 2.2);
        // Lay flat on basalt floor (90 deg tilt)
        const baseQ = quatFromAxisAngle(
          Math.cos(i * 1.7), 0, Math.sin(i * 1.7),
          lerp(tHit * b.spinRate, Math.PI * 0.5, settle)
        );
        out[i] = {
          pos: [clamp(x, -4.4, 4.4), y, z],
          quat: baseQ,
          scale: [b.rad, b.h, b.rad],
          color: b.color,
          blasted: true,
        };
        continue;
      }
    }
    const q = quatFromAxisAngle(b.spinAxis[0], b.spinAxis[1], b.spinAxis[2], spinAng);
    out[i] = {
      pos: [clamp(x, -4.5, 4.5), y, z],
      quat: q,
      scale: [b.rad, b.h, b.rad],
      color: b.color,
      blasted: true,
    };
  }
  return out;
}

// 32 Gold-Foil & Crimson Sabacc/Vault cards scattered by FORCE CLASH
const CARD_SPECS = (() => {
  const arr = [];
  for (let i = 0; i < 32; i++) {
    arr.push({
      id: i,
      origin: [LAYOUT.throneX + (hash01(i * 3) - 0.5) * 2.2, 0.92 + hash01(i * 5) * 0.55, LAYOUT.throneZ + 0.9 + (hash01(i * 7) - 0.5) * 1.4],
      blastT: 33.75 + hash01(i * 11) * 0.95,
      vel: [(hash01(i * 13) - 0.45) * 6.5, 2.2 + hash01(i * 17) * 3.4, 1.4 + hash01(i * 19) * 5.2],
      swirlFreq: 2.2 + hash01(i * 23) * 3.0,
      swirlAmp: 0.45 + hash01(i * 29) * 0.65,
      spinRate: 4.5 + hash01(i * 31) * 9.0,
      color: (i % 3 === 0) ? [1.0, 0.78, 0.24] : ((i % 3 === 1) ? [0.95, 0.16, 0.24] : [0.22, 0.85, 1.0]),
    });
  }
  return arr;
})();

export function evalCards(t) {
  const out = [];
  for (let i = 0; i < CARD_SPECS.length; i++) {
    const c = CARD_SPECS[i];
    if (t < c.blastT) continue;
    const dt = t - c.blastT;
    const drag = (1 - Math.exp(-dt * 0.95)) / 0.95;
    const x = c.origin[0] + c.vel[0] * drag + Math.sin(dt * c.swirlFreq + i) * c.swirlAmp * Math.min(1, dt);
    const z = c.origin[2] + c.vel[2] * drag + Math.cos(dt * c.swirlFreq * 0.85 + i) * c.swirlAmp * Math.min(1, dt);
    const y = Math.max(0.018, c.origin[1] + c.vel[1] * drag - 0.95 * dt * (dt * 0.36));
    const landed = y <= 0.02;
    const q = landed
      ? quatFromAxisAngle(0, 1, 0, i * 1.1)
      : quatFromAxisAngle(Math.sin(i), 0.7, Math.cos(i), dt * c.spinRate);
    out.push({ pos: [clamp(x, -4.5, 4.4), y, clamp(z, -4.6, 4.6)], quat: q, color: c.color, landed });
  }
  return out;
}

// Persistent cooling molten blade scorches on wet basalt floor
export function evalScorches(t) {
  const marks = [
    { start: 16.4, pos: [-0.25, 0.0, 0.32], yaw: 0.4,  len: 1.15, col: [1.0, 0.42, 0.08] },
    { start: 22.8, pos: [0.55,  0.0, -0.20], yaw: -0.7, len: 1.35, col: [1.0, 0.28, 0.08] },
    { start: 34.4, pos: [-0.75, 0.0, -0.45], yaw: 1.1,  len: 0.95, col: [0.40, 0.82, 1.0] },
    { start: 44.2, pos: [-2.45, 0.0, -0.55], yaw: -0.2, len: 1.25, col: [1.0, 0.46, 0.12] },
  ];
  return marks
    .filter((m) => t >= m.start)
    .map((m) => {
      const age = t - m.start;
      const heat = Math.exp(-age * 0.22);
      return { ...m, age, heat };
    });
}

// Aspect-aware Director Cam (automatically expands distance & vertical breathing room on portrait viewports!)
function adaptForPortrait(eye, target, fovRad, aspect) {
  if (aspect >= 1.05) return { eye, target, fovRad };
  const portraitFactor = clamp((1.05 - aspect) / 0.62, 0, 1);
  const dx = eye[0] - target[0];
  const dy = eye[1] - target[1];
  const dz = eye[2] - target[2];
  const pull = 1.0 + portraitFactor * 0.78;
  return {
    eye: [target[0] + dx * pull, target[1] + dy * (1.0 + portraitFactor * 0.22), target[2] + dz * pull],
    target: [target[0], target[1] - portraitFactor * 0.14, target[2]],
    fovRad: clamp(fovRad + portraitFactor * 0.34, 0.58, 1.22),
  };
}

export function evaluateTimeline(rawT, aspect = 16 / 9) {
  const t = clamp(rawT, 0, DURATION);
  const beat = getBeatAt(t);
  const subtitle = getSubtitleAt(t);

  // Default character positions (Kaelen left-front, Vexis right-mid, Gorrak center-right throne)
  let kaelen = {
    pos: [-1.18, 0.0, 0.92],
    yaw: 0.72,
    clip: 'idle',
    clipTime: t,
    overrides: { headYaw: 0.12, torsoTwist: 0.08, rArmRaise: 0.18, lArmRaise: 0.08, legStride: 0.14 },
    bladeIgnited: 0.0,
    aimAtClash: 0.0,
    visible: true,
  };
  let vexis = {
    pos: [4.35, 0.0, -1.78],
    yaw: -0.78,
    clip: 'idle',
    clipTime: t + 0.7,
    overrides: { headYaw: -0.05, torsoTwist: -0.04, rArmRaise: 0.22, lArmRaise: 0.12, legStride: 0.10 },
    bladeAIgnited: 0.0,
    bladeBIgnited: 0.0,
    staffSpin: 0.0,
    aimAtClash: 0.0,
    visible: true,
  };
  let gorrak = {
    pos: [LAYOUT.throneX, LAYOUT.throneY - 0.12, LAYOUT.throneZ + 0.08],
    yaw: -0.22,
    clip: 'idle',
    clipTime: t * 0.65,
    overrides: { headYaw: 0.0, torsoTwist: 0.0, rArmRaise: 0.16, lArmRaise: 0.16, legStride: 0.0 },
    visible: true,
  };

  let clashPos = [0.0, 1.38, 0.25];
  let clashIntensity = 0.0;
  let lightningIntensity = 0.0;
  let anamorphicIntensity = 0.0;
  let shockwave = 0.0;
  let motionBlurAmt = 0.0;
  let caBoost = 0.0;
  let traumaShake = 0.0;
  let barStoolFire = 0.0;
  let forceGlowPos = null;

  // Camera defaults
  let eye = [0.15, 2.05, 5.25];
  let target = [0.25, 1.35, -1.6];
  let fovRad = 0.76;
  let focusDist = 5.4;
  let aperture = 1.8;

  if (beat.id === 'blackout') {
    const k = smoothstep(0, 1, beat.progress);
    gorrak.overrides = {
      headYaw: Math.sin(t * 1.1) * 0.10,
      torsoTwist: Math.sin(t * 0.7) * 0.04,
      rArmRaise: 0.22 + Math.sin(t * 1.8) * 0.05,
      lArmRaise: 0.22 + Math.cos(t * 1.6) * 0.05,
      legStride: 0.0,
    };
    kaelen.pos = [-1.95, 0.0, 2.25];
    kaelen.yaw = 0.52;
    vexis.visible = false;
    vexis.pos = [4.95, 0.0, -2.25];
    eye = lerp3([-0.25, 2.15, 3.85], [0.55, 1.85, 2.65], k);
    target = [0.95, 1.62, -2.75];
    fovRad = 0.76;
    focusDist = 5.4;
    aperture = 2.0;
  } else if (beat.id === 'crimson-dawn') {
    const k = smoothstep(0, 1, beat.progress);
    const stepIn = smoothstep(0.05, 0.75, beat.progress);
    vexis.pos = lerp3([4.45, 0.0, -1.98], [2.25, 0.0, -0.52], stepIn);
    vexis.yaw = -0.68;
    vexis.clip = stepIn < 0.96 ? 'walk' : 'idle';
    vexis.clipTime = t * 1.1;
    vexis.overrides = { headYaw: -0.06, torsoTwist: -0.08, rArmRaise: lerp(0.18, 0.56, smoothstep(0.55, 0.85, beat.progress)), lArmRaise: 0.14, legStride: 0.12 };
    vexis.bladeAIgnited = smoothstep(8.7, 9.25, t);
    vexis.bladeBIgnited = smoothstep(9.5, 10.05, t);
    anamorphicIntensity = Math.max(
      Math.sin(smoothstep(8.7, 9.3, t) * Math.PI) * 0.75,
      Math.sin(smoothstep(9.5, 10.1, t) * Math.PI) * 0.85
    );
    kaelen.pos = [-1.55, 0.0, 1.25];
    kaelen.yaw = 0.65;
    eye = lerp3([1.45, 1.56, 2.35], [0.75, 1.48, 2.85], k);
    target = lerp3([3.45, 1.42, -1.85], [2.25, 1.28, -0.68], k);
    fovRad = 0.70;
    focusDist = 4.6;
    aperture = 2.0;
    if (t > 8.65 && t < 9.85) traumaShake = 0.14;
  } else if (beat.id === 'azure-ignition') {
    const k = smoothstep(0, 1, beat.progress);
    kaelen.pos = lerp3([-1.55, 0.0, 1.18], [-0.95, 0.0, 0.68], k);
    kaelen.yaw = 0.64;
    kaelen.overrides = {
      headYaw: 0.12, torsoTwist: 0.12,
      rArmRaise: lerp(0.16, 0.68, smoothstep(11.3, 12.1, t)),
      lArmRaise: 0.22, legStride: 0.18,
    };
    kaelen.bladeIgnited = smoothstep(11.5, 12.05, t);
    vexis.pos = lerp3([2.25, 0.0, -0.52], [1.22, 0.0, -0.18], k * 0.75);
    vexis.yaw = -0.78;
    vexis.bladeAIgnited = 1.0;
    vexis.bladeBIgnited = 1.0;
    vexis.overrides = { headYaw: -0.10, torsoTwist: -0.12, rArmRaise: 0.52, lArmRaise: 0.20, legStride: 0.20 };
    anamorphicIntensity = Math.sin(smoothstep(11.5, 12.25, t) * Math.PI) * 0.78;
    gorrak.overrides = { headYaw: -0.18, torsoTwist: -0.05, rArmRaise: 0.22, lArmRaise: 0.20, legStride: 0.0 };
    eye = lerp3([-2.15, 1.60, 3.55], [-0.15, 1.56, 4.45], k);
    target = lerp3([-0.55, 1.38, 0.35], [0.22, 1.30, -0.35], k);
    fovRad = 0.72;
    focusDist = 4.2;
    aperture = 1.9;
    if (t > 11.45 && t < 12.2) traumaShake = 0.16;
  } else if (beat.id === 'first-clash') {
    const k = beat.progress;
    const hitPulse = Math.max(0, Math.sin(clamp((t - 16.0) / 1.4, 0, 1) * Math.PI));
    const hit2 = Math.max(0, Math.sin(clamp((t - 18.8) / 1.2, 0, 1) * Math.PI));
    const swing = Math.sin((t - 15.5) * 2.5);
    kaelen.pos = [-0.72 + hitPulse * 0.10, 0.0, 0.36];
    kaelen.yaw = 0.72;
    kaelen.clip = 'combat';
    kaelen.clipTime = t * 1.15;
    kaelen.bladeIgnited = 1.0;
    kaelen.aimAtClash = smoothstep(15.7, 16.3, t);
    kaelen.overrides = { headYaw: 0.18, torsoTwist: 0.20 + swing * 0.10, rArmRaise: 0.86, lArmRaise: 0.44, legStride: 0.42 };

    vexis.pos = [0.76 - hitPulse * 0.08, 0.0, -0.04];
    vexis.yaw = -0.78;
    vexis.clip = 'combat';
    vexis.clipTime = t * 1.22;
    vexis.bladeAIgnited = 1.0;
    vexis.bladeBIgnited = 1.0;
    vexis.aimAtClash = smoothstep(15.7, 16.3, t);
    vexis.overrides = { headYaw: -0.18, torsoTwist: -0.20 - swing * 0.12, rArmRaise: 0.84, lArmRaise: 0.38, legStride: 0.38 };

    clashPos = [0.04 + swing * 0.08, 1.44 + Math.cos(t * 4.1) * 0.08, 0.22];
    clashIntensity = Math.max(0.40, hitPulse * 0.88 + hit2 * 0.72);
    lightningIntensity = clamp(clashIntensity * 0.90, 0, 1);
    anamorphicIntensity = clamp(0.35 + hitPulse * 0.45, 0, 0.82);
    motionBlurAmt = 0.80;
    traumaShake = clamp(hitPulse * 0.48 + hit2 * 0.38, 0, 0.65);
    gorrak.overrides = { headYaw: -0.24, torsoTwist: -0.06, rArmRaise: 0.28, lArmRaise: 0.25, legStride: 0.0 };

    eye = lerp3([-0.35, 1.58, 4.65], [0.22, 1.54, 4.05], smoothstep(0, 1, k));
    target = [0.08, 1.32, -0.35];
    fovRad = 0.72;
    focusDist = 4.1;
    aperture = 1.5;
  } else if (beat.id === 'duel-of-fates') {
    const k = beat.progress;
    const sweep = Math.sin((t - 21.5) * 3.1);
    const shift = Math.sin((t - 21.5) * 1.15);
    kaelen.pos = [-0.74 + shift * 0.38, 0.0, 0.28 + Math.cos(t * 1.2) * 0.22];
    kaelen.yaw = 0.68 + shift * 0.14;
    kaelen.clip = 'combat';
    kaelen.clipTime = t * 1.55;
    kaelen.bladeIgnited = 1.0;
    kaelen.aimAtClash = 0.90;
    kaelen.overrides = { headYaw: 0.14, torsoTwist: 0.26 * sweep, rArmRaise: 0.88 + sweep * 0.18, lArmRaise: 0.46, legStride: 0.50 };

    vexis.pos = [0.78 + shift * 0.38, 0.0, -0.10 + Math.cos(t * 1.2) * 0.22];
    vexis.yaw = -0.74 + shift * 0.12;
    vexis.clip = 'combat';
    vexis.clipTime = t * 1.65;
    vexis.bladeAIgnited = 1.0;
    vexis.bladeBIgnited = 1.0;
    vexis.staffSpin = (t - 21.5) * 5.2;
    vexis.aimAtClash = 0.84;
    vexis.overrides = { headYaw: -0.14, torsoTwist: -0.28 * sweep, rArmRaise: 0.84 - sweep * 0.18, lArmRaise: 0.36, legStride: 0.48 };

    clashPos = [0.02 + shift * 0.38, 1.40 + sweep * 0.16, 0.14 + Math.cos(t * 1.2) * 0.22];
    clashIntensity = 0.58 + Math.abs(sweep) * 0.28;
    lightningIntensity = 0.52 + Math.abs(sweep) * 0.32;
    anamorphicIntensity = 0.46;
    motionBlurAmt = 0.95;
    traumaShake = 0.28 + Math.abs(sweep) * 0.18;

    // Dramatic sweeping 3/4 orbit around the duelists
    const camAng = lerp(-0.48, 0.54, smoothstep(0, 1, k));
    eye = [Math.sin(camAng) * 4.25, 1.66 + Math.sin(k * Math.PI) * 0.24, Math.cos(camAng) * 4.25];
    target = [shift * 0.30, 1.32, -0.25];
    fovRad = 0.72;
    focusDist = 4.2;
    aperture = 1.8;
  } else if (beat.id === 'saber-lock') {
    const k = beat.progress;
    const tremble = Math.sin(t * 28.0) * 0.012;
    kaelen.pos = [-0.66, 0.0, 0.22];
    kaelen.yaw = 0.58;
    kaelen.clip = 'idle';
    kaelen.bladeIgnited = 1.0;
    kaelen.aimAtClash = 1.0;
    kaelen.overrides = { headYaw: 0.20, torsoTwist: 0.14, rArmRaise: 0.48 + tremble, lArmRaise: 0.28, legStride: 0.22 };

    vexis.pos = [0.66, 0.0, 0.16];
    vexis.yaw = -0.58;
    vexis.clip = 'idle';
    vexis.bladeAIgnited = 1.0;
    vexis.bladeBIgnited = 1.0;
    vexis.aimAtClash = 1.0;
    vexis.overrides = { headYaw: -0.20, torsoTwist: -0.14, rArmRaise: 0.46 - tremble, lArmRaise: 0.26, legStride: 0.22 };

    clashPos = [0.0 + tremble * 0.5, 1.76 + Math.sin(t * 17.0) * 0.02, 0.34];
    clashIntensity = 0.72 + Math.sin(t * 22.0) * 0.08;
    lightningIntensity = 0.92;
    anamorphicIntensity = 0.48;
    traumaShake = 0.10;
    gorrak.overrides = { headYaw: -0.16, torsoTwist: -0.04, rArmRaise: 0.26, lArmRaise: 0.22, legStride: 0.0 };

    // Crisp cinema two-shot diagonal X-cross framing!
    const drift = (k - 0.5) * 0.42;
    eye = [drift, 1.62, 3.45 - Math.sin(k * Math.PI) * 0.18];
    target = [0.0, 1.44, 0.10];
    fovRad = 0.62;
    focusDist = 3.35;
    aperture = 1.9;
  } else if (beat.id === 'force-clash') {
    const k = beat.progress;
    const pushK = smoothstep(33.6, 35.1, t);
    const waveAge = t - 33.85;
    shockwave = waveAge >= 0 ? clamp(waveAge / 1.85, 0, 1) : 0;
    const recoil = smoothstep(33.9, 36.2, t);
    kaelen.pos = lerp3([-0.76, 0.0, 0.18], [-2.18, 0.0, 1.25], recoil);
    kaelen.yaw = 0.68;
    kaelen.bladeIgnited = 1.0;
    kaelen.overrides = { headYaw: 0.12, torsoTwist: 0.28, rArmRaise: 0.56, lArmRaise: lerp(0.45, 1.25, pushK * (1 - smoothstep(36.2, 39.5, t))), legStride: 0.36 };

    vexis.pos = lerp3([0.76, 0.0, 0.12], [2.75, 0.0, -0.72], recoil);
    vexis.yaw = -0.72;
    vexis.bladeAIgnited = 1.0;
    vexis.bladeBIgnited = 1.0;
    vexis.overrides = { headYaw: -0.10, torsoTwist: -0.26, rArmRaise: 0.42, lArmRaise: 0.72 * pushK, legStride: 0.30 };

    clashPos = [-0.15, 1.34, 0.25];
    forceGlowPos = [-1.45, 1.35, 0.92];
    clashIntensity = Math.max(0.0, 1.0 - smoothstep(33.7, 34.8, t)) * 0.75;
    lightningIntensity = clamp(Math.max(0, 1 - waveAge * 0.7), 0, 1) * 0.62;
    anamorphicIntensity = shockwave > 0 && shockwave < 0.75 ? (1 - shockwave) * 0.65 : 0.18;
    caBoost = shockwave > 0 && shockwave < 0.7 ? Math.sin(shockwave * Math.PI) * 0.0085 : 0.0;
    traumaShake = waveAge >= 0 && waveAge < 1.8 ? Math.exp(-waveAge * 1.45) * 0.75 : 0.06;
    motionBlurAmt = shockwave > 0 && shockwave < 0.8 ? 0.55 : 0.0;
    gorrak.overrides = { headYaw: 0.0, torsoTwist: 0.0, rArmRaise: 0.34, lArmRaise: 0.34, legStride: 0.0 };

    eye = lerp3([-0.25, 1.72, 5.45], [0.15, 1.96, 6.45], smoothstep(0, 1, k));
    target = [-0.15, 1.44, -1.55];
    fovRad = 0.82;
    focusDist = 6.0;
    aperture = 1.2;
  } else if (beat.id === 'bar-crash') {
    const k = beat.progress;
    barStoolFire = smoothstep(43.2, 44.4, t);
    kaelen.pos = [-1.75, 0.0, 1.02];
    kaelen.yaw = 0.52;
    kaelen.bladeIgnited = 1.0;
    kaelen.overrides = { headYaw: 0.12, torsoTwist: 0.08, rArmRaise: 0.42, lArmRaise: 0.16, legStride: 0.18 };
    // Vexis retreats into glowing doorway & vanishes in smoke by 46.8s
    const exitK = smoothstep(42.8, 46.8, t);
    vexis.pos = lerp3([2.75, 0.0, -0.72], [4.95, 0.0, -2.25], exitK);
    vexis.yaw = 1.65;
    vexis.clip = 'walk';
    vexis.bladeAIgnited = 1.0 - smoothstep(45.5, 46.6, t);
    vexis.bladeBIgnited = 1.0 - smoothstep(45.5, 46.6, t);
    vexis.visible = t < 47.2;
    gorrak.overrides = { headYaw: -0.32, torsoTwist: -0.08, rArmRaise: 0.28, lArmRaise: 0.24, legStride: 0.0 };

    eye = lerp3([1.85, 1.70, 4.95], [0.65, 1.74, 5.15], smoothstep(0, 1, k));
    target = [-1.95, 1.28, -1.45];
    fovRad = 0.78;
    focusDist = 5.6;
    aperture = 1.4;
    traumaShake = Math.sin(clamp((t - 44.5) / 1.2, 0, 1) * Math.PI) * 0.20;
  } else {
    // epilogue (48.2 -> 52.0)
    const k = beat.progress;
    barStoolFire = 1.0;
    kaelen.pos = lerp3([-1.35, 0.0, 0.88], [-0.45, 0.0, -0.45], smoothstep(0, 0.8, k));
    kaelen.yaw = 2.05;
    kaelen.clip = k < 0.72 ? 'walk' : 'idle';
    kaelen.bladeIgnited = 1.0 - smoothstep(49.8, 51.3, t);
    kaelen.overrides = { headYaw: -0.10, torsoTwist: 0.0, rArmRaise: 0.34, lArmRaise: 0.08, legStride: 0.10 };
    vexis.visible = false;
    gorrak.overrides = { headYaw: -0.22, torsoTwist: -0.06, rArmRaise: 0.20, lArmRaise: 0.18, legStride: 0.0 };

    eye = lerp3([-2.15, 1.66, 2.55], [-1.25, 1.58, 1.95], smoothstep(0, 1, k));
    target = [0.95, 1.38, -2.55];
    fovRad = 0.74;
    focusDist = 4.6;
    aperture = 1.8;
  }

  const adapted = adaptForPortrait(eye, target, fovRad, aspect);
  const titleAlpha = (t >= TITLE_CARD.start && t <= TITLE_CARD.end)
    ? smoothstep(TITLE_CARD.start, TITLE_CARD.start + 0.55, t) * (1 - smoothstep(TITLE_CARD.end - 0.65, TITLE_CARD.end, t))
    : 0;

  return {
    t,
    beat,
    subtitle,
    titleAlpha,
    cam: {
      eye: adapted.eye,
      target: adapted.target,
      fovRad: adapted.fovRad,
      focusDist,
      aperture,
      traumaShake,
      motionBlurAmt,
      caBoost,
    },
    kaelen,
    vexis,
    gorrak,
    clash: {
      pos: clashPos,
      intensity: clashIntensity,
      lightning: lightningIntensity,
      anamorphic: anamorphicIntensity,
      shockwave,
      forceGlowPos,
    },
    barStoolFire,
  };
}
