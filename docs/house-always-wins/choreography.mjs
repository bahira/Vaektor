// VÆKTOR CHRONICLES — THE HOUSE ALWAYS WINS (Director's Cut)
// Pure-JS 78.0s 13-beat choreography, aspect-aware Director Cam & deterministic 6-DOF SE(3) prop physics.
// Zero DOM / WebGL / Node imports (isomorphic & directly unit-testable).

export const DURATION = 78.0;

export const BEATS = Object.freeze([
  Object.freeze({ id: 'blackout',       label: 'THE VAULT',       start: 0.0,  end: 5.0,  accent: 'gold' }),
  Object.freeze({ id: 'crimson-dawn',   label: 'CRIMSON DAWN',    start: 5.0,  end: 11.5, accent: 'crimson' }),
  Object.freeze({ id: 'azure-ignition', label: 'AZURE IGNITION',  start: 11.5, end: 17.0, accent: 'azure' }),
  Object.freeze({ id: 'first-clash',    label: 'FIRST CLASH',     start: 17.0, end: 23.5, accent: 'dual' }),
  Object.freeze({ id: 'barrage',        label: 'BARRAGE',         start: 23.5, end: 30.5, accent: 'dual' }),
  Object.freeze({ id: 'duel-of-fates',  label: 'DUEL OF FATES',   start: 30.5, end: 37.5, accent: 'dual' }),
  Object.freeze({ id: 'saber-lock',     label: 'SABER LOCK',      start: 37.5, end: 45.5, accent: 'dual' }),
  Object.freeze({ id: 'force-clash',    label: 'FORCE CLASH',     start: 45.5, end: 53.5, accent: 'azure' }),
  Object.freeze({ id: 'vault-breach',   label: 'VAULT BREACH',    start: 53.5, end: 60.0, accent: 'crimson' }),
  Object.freeze({ id: 'disarm',         label: 'DISARM & RECOIL', start: 60.0, end: 66.5, accent: 'dual' }),
  Object.freeze({ id: 'bar-crash',      label: 'BAR CRASH',       start: 66.5, end: 71.5, accent: 'gold' }),
  Object.freeze({ id: 'epilogue',       label: 'EPILOGUE',        start: 71.5, end: 75.5, accent: 'azure' }),
  Object.freeze({ id: 'finale',         label: 'FINALE',          start: 75.5, end: 78.0, accent: 'gold' }),
]);

export const SUBTITLES = Object.freeze([
  { start: 0.5,  end: 4.5,  speaker: 'GORRAK', color: '#ffe2a6', text: 'Cut the lights… lock the vault doors!' },
  { start: 5.8,  end: 10.2, speaker: 'VEXIS',  color: '#ff9c97', text: 'At last… a true Vanguard.' },
  { start: 12.0, end: 16.0, speaker: 'KAELEN', color: '#8ee3ff', text: "You're not leaving with the Chrono-Core." },
  { start: 25.2, end: 29.8, speaker: 'VEXIS',  color: '#ff9c97', text: 'Ten years in the rim, and that is all you learned?' },
  { start: 32.5, end: 36.6, speaker: 'KAELEN', color: '#8ee3ff', text: 'I learned never to bet against myself.' },
  { start: 38.6, end: 43.2, speaker: 'VEXIS',  color: '#ff9c97', text: 'Your blade trembles, knight. The house takes all.' },
  { start: 45.8, end: 47.9, speaker: 'KAELEN', color: '#8ee3ff', text: 'Enough!' },
  { start: 54.5, end: 58.6, speaker: 'GORRAK', color: '#ffe2a6', text: 'Kill him! Seal Sector Nine!' },
  { start: 61.8, end: 66.0, speaker: 'VEXIS',  color: '#ff9c97', text: "This isn't over, Vance. The syndicate never forgets." },
  { start: 67.2, end: 70.8, speaker: 'GORRAK', color: '#ffe2a6', text: 'My bar! My vault! Stop them—!' },
  { start: 72.0, end: 74.8, speaker: 'KAELEN', color: '#8ee3ff', text: 'The house loses tonight, Gorrak.' },
  { start: 75.2, end: 77.7, speaker: 'GORRAK', color: '#ffe2a6', text: 'Impossible… nobody beats the house…' },
]);

export const TITLE_CARD = Object.freeze({
  start: 0.25,
  end: 4.3,
  eyebrow: "VÆKTOR CHRONICLES · DIRECTOR'S CUT",
  title: 'THE HOUSE ALWAYS WINS',
  sub: 'DUEL OF THE OBSIDIAN KRAYT',
});

export const FINALE_CARD = Object.freeze({
  start: 75.6,
  end: 78.0,
  eyebrow: "VÆKTOR CHRONICLES · DIRECTOR'S CUT",
  title: 'THE HOUSE ALWAYS WINS',
  sub: 'FIN',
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

// Deterministic 36 PBR glass liquor bottles arranged on 3 backlit bar tiers
const BOTTLE_COLORS = [
  [0.52, 0.24, 0.06], // aged whiskey amber
  [0.08, 0.34, 0.16], // emerald absinthe
  [0.36, 0.05, 0.08], // dark ruby wine
  [0.07, 0.16, 0.36], // midnight cobalt gin
  [0.64, 0.36, 0.10], // spiced cognac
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
      // Blast timing starts at 45.95s (FORCE CLASH shockwave) through 47.10s
      const blastT = 45.95 + hash01(i * 13 + 7) * 1.15;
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

// 6 crystal whiskey tumblers seated on barTop (y = 1.155, spread along z in [-3.5, 0.3])
const TUMBLER_SPECS = (() => {
  const arr = [];
  const colors = [
    [0.72, 0.46, 0.16], // amber neat pour
    [0.80, 0.85, 0.90], // clear cut crystal
    [0.64, 0.34, 0.10], // smoked rye
    [0.82, 0.86, 0.92], // clear rocks glass
    [0.76, 0.50, 0.18], // spiced reserve
    [0.78, 0.82, 0.88], // frosted tumbler
  ];
  for (let i = 0; i < 6; i++) {
    const x = LAYOUT.barX + 0.55 + (hash01(i * 5 + 9) - 0.5) * 0.32;
    const zBase = -3.5 + (i / 5) * 3.8;
    const z = clamp(zBase + (hash01(i * 7 + 19) - 0.5) * 0.18, -3.5, 0.3);
    const rad = 0.042 + hash01(i * 11 + 21) * 0.008;
    const h = 0.094;
    const blastT = 45.85 + hash01(i * 17 + 3) * 0.95; // 45.85s..46.80s
    const vx = 2.2 + hash01(i * 19 + 5) * 4.4;
    const vy = 1.4 + hash01(i * 23 + 7) * 2.8;
    const vz = (hash01(i * 29 + 11) - 0.45) * 5.0;
    const spinAxis = [hash01(i * 31 + 13) - 0.5, hash01(i * 37 + 17) - 0.5, hash01(i * 41 + 19) - 0.5];
    const spinRate = 6.5 + hash01(i * 43 + 23) * 10.5;
    arr.push({
      id: i,
      home: [x, 1.155, z],
      rad,
      h,
      color: colors[i % colors.length],
      blastT,
      vel: [vx, vy, vz],
      spinAxis,
      spinRate,
    });
  }
  return arr;
})();

export function evalTumblers(t) {
  const g = 11.8;
  const out = new Array(TUMBLER_SPECS.length);
  for (let i = 0; i < TUMBLER_SPECS.length; i++) {
    const gSpec = TUMBLER_SPECS[i];
    if (t < gSpec.blastT) {
      out[i] = {
        pos: gSpec.home,
        quat: [0, 0, 0, 1],
        scale: [gSpec.rad, gSpec.h, gSpec.rad],
        color: gSpec.color,
        blasted: false,
      };
      continue;
    }
    const dt = t - gSpec.blastT;
    const x = gSpec.home[0] + gSpec.vel[0] * (1 - Math.exp(-dt * 0.62)) / 0.62;
    const z = clamp(gSpec.home[2] + gSpec.vel[2] * (1 - Math.exp(-dt * 0.66)) / 0.66, -4.8, 4.5);
    const yFree = gSpec.home[1] + gSpec.vel[1] * dt - 0.5 * g * dt * dt;
    const restY = gSpec.rad * 0.95;
    let y = yFree;
    let spinAng = dt * gSpec.spinRate;
    if (yFree <= restY) {
      const disc = Math.sqrt(gSpec.vel[1] * gSpec.vel[1] + 2 * g * Math.max(0.01, gSpec.home[1] - restY));
      const tHit = (gSpec.vel[1] + disc) / g;
      const dt2 = dt - tHit;
      const vBounce = disc * 0.30;
      const y2 = restY + vBounce * dt2 - 0.5 * g * dt2 * dt2;
      if (y2 > restY) {
        y = y2;
        spinAng = tHit * gSpec.spinRate + dt2 * gSpec.spinRate * 0.48;
      } else {
        y = restY;
        const settle = Math.min(1, dt2 * 2.4);
        const baseQ = quatFromAxisAngle(
          Math.cos(i * 2.1), 0, Math.sin(i * 2.1),
          lerp(tHit * gSpec.spinRate, Math.PI * 0.5, settle)
        );
        out[i] = {
          pos: [clamp(x, -4.4, 4.4), y, z],
          quat: baseQ,
          scale: [gSpec.rad, gSpec.h, gSpec.rad],
          color: gSpec.color,
          blasted: true,
        };
        continue;
      }
    }
    const q = quatFromAxisAngle(gSpec.spinAxis[0], gSpec.spinAxis[1], gSpec.spinAxis[2], spinAng);
    out[i] = {
      pos: [clamp(x, -4.5, 4.5), y, z],
      quat: q,
      scale: [gSpec.rad, gSpec.h, gSpec.rad],
      color: gSpec.color,
      blasted: true,
    };
  }
  return out;
}

// 32 gold-foil, crimson & obsidian vault cards scattered by FORCE CLASH
const CARD_SPECS = (() => {
  const arr = [];
  for (let i = 0; i < 32; i++) {
    arr.push({
      id: i,
      origin: [LAYOUT.throneX + (hash01(i * 3) - 0.5) * 2.2, 0.92 + hash01(i * 5) * 0.55, LAYOUT.throneZ + 0.9 + (hash01(i * 7) - 0.5) * 1.4],
      blastT: 45.75 + hash01(i * 11) * 0.95, // 45.75s..46.70s
      vel: [(hash01(i * 13) - 0.45) * 6.5, 2.2 + hash01(i * 17) * 3.4, 1.4 + hash01(i * 19) * 5.2],
      swirlFreq: 2.2 + hash01(i * 23) * 3.0,
      swirlAmp: 0.45 + hash01(i * 29) * 0.65,
      spinRate: 4.5 + hash01(i * 31) * 9.0,
      color: (i % 3 === 0) ? [0.76, 0.58, 0.24] : ((i % 3 === 1) ? [0.46, 0.09, 0.12] : [0.16, 0.18, 0.22]),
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

// 6 persistent cooling molten blade scorches on wet basalt floor
export function evalScorches(t) {
  const marks = [
    { start: 18.0, pos: [-0.25, 0.0,  0.32], yaw:  0.40, len: 1.15, col: [1.0, 0.42, 0.08] },
    { start: 26.5, pos: [-1.85, 0.0, -0.30], yaw: -0.32, len: 1.30, col: [1.0, 0.28, 0.08] },
    { start: 33.2, pos: [ 0.58, 0.0, -0.22], yaw: -0.72, len: 1.38, col: [1.0, 0.32, 0.08] },
    { start: 46.4, pos: [-0.75, 0.0, -0.45], yaw:  1.10, len: 0.95, col: [0.40, 0.82, 1.0] },
    { start: 56.2, pos: [ 1.05, 0.0, -1.65], yaw:  0.62, len: 1.28, col: [1.0, 0.22, 0.09] },
    { start: 64.0, pos: [-2.35, 0.0, -0.50], yaw: -0.18, len: 1.24, col: [1.0, 0.46, 0.12] },
  ];
  return marks
    .filter((m) => t >= m.start)
    .map((m) => {
      const age = t - m.start;
      const heat = Math.exp(-age * 0.16);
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
  const pull = 1.0 + portraitFactor * 0.94;
  return {
    eye: [target[0] + dx * pull, target[1] + dy * (1.0 + portraitFactor * 0.24), target[2] + dz * pull],
    target: [target[0], target[1] - portraitFactor * 0.14, target[2]],
    fovRad: clamp(fovRad + portraitFactor * 0.38, 0.58, 1.24),
  };
}

export function evaluateTimeline(rawT, aspect = 16 / 9) {
  const t = clamp(rawT, 0, DURATION);
  const beat = getBeatAt(t);
  const subtitle = getSubtitleAt(t);

  // Default character positions (Kaelen left-front, Vexis right-mid, Gorrak center-right throne)
  let kaelen = {
    pos: [-1.18, 0.0, 0.92],
    yaw: 0.42,
    clip: 'idle',
    clipTime: t,
    overrides: { headYaw: 0.0, torsoTwist: 0.08, rArmRaise: -0.06, lArmRaise: -0.24, legStride: 0.14 },
    bladeIgnited: 0.0,
    aimAtClash: 0.0,
    visible: true,
  };
  let vexis = {
    pos: [4.35, 0.0, -1.78],
    yaw: -0.48,
    clip: 'idle',
    clipTime: t + 0.7,
    overrides: { headYaw: -0.06, torsoTwist: -0.06, rArmRaise: -0.04, lArmRaise: -0.22, legStride: 0.10 },
    bladeAIgnited: 0.0,
    bladeBIgnited: 0.0,
    staffSpin: 0.0,
    aimAtClash: 0.0,
    visible: true,
  };
  let gorrak = {
    pos: [LAYOUT.throneX, LAYOUT.throneY - 0.19, LAYOUT.throneZ + 0.06],
    yaw: -0.20,
    clip: 'idle',
    clipTime: t * 0.65,
    overrides: { headYaw: 0.0, torsoTwist: 0.0, rArmRaise: -0.42, lArmRaise: -0.42, legStride: 0.0 },
    visible: true,
  };

  let clashPos = [0.0, 1.32, 0.30];
  let clashIntensity = 0.0;
  let lightningIntensity = 0.0;
  let anamorphicIntensity = 0.0;
  let shockwave = 0.0;
  let motionBlurAmt = 0.0;
  let caBoost = 0.0;
  let traumaShake = 0.0;
  let barStoolFire = 0.0;
  let strobe = 0.0;
  let forceGlowPos = null;

  // Camera defaults
  let eye = [0.15, 2.05, 5.25];
  let target = [0.25, 1.35, -1.6];
  let fovRad = 0.76;
  let focusDist = 5.4;
  let aperture = 1.8;

  if (beat.id === 'blackout') {
    // 0.0 - 5.0: THE VAULT
    const k = smoothstep(0, 1, beat.progress);
    gorrak.overrides = {
      headYaw: Math.sin(t * 1.1) * 0.08,
      torsoTwist: Math.sin(t * 0.7) * 0.03,
      rArmRaise: -0.42 + Math.sin(t * 1.6) * 0.04,
      lArmRaise: -0.42 + Math.cos(t * 1.5) * 0.04,
      legStride: 0.0,
    };
    kaelen.pos = [-1.95, 0.0, 2.25];
    kaelen.yaw = 0.42;
    vexis.visible = false;
    vexis.pos = [4.95, 0.0, -2.25];
    eye = lerp3([-0.25, 2.15, 3.85], [0.55, 1.85, 2.65], k);
    target = [0.95, 1.62, -2.75];
    fovRad = 0.76;
    focusDist = 5.4;
    aperture = 2.0;
  } else if (beat.id === 'crimson-dawn') {
    // 5.0 - 11.5: CRIMSON DAWN (Vexis steps in, double crimson ignition ~9.5s / ~10.3s)
    const k = smoothstep(0, 1, beat.progress);
    const stepIn = smoothstep(0.05, 0.72, beat.progress);
    vexis.pos = lerp3([4.45, 0.0, -1.98], [2.25, 0.0, -0.52], stepIn);
    vexis.yaw = -0.46;
    vexis.clip = stepIn < 0.96 ? 'walk' : 'idle';
    vexis.clipTime = t * 1.1;
    vexis.overrides = {
      headYaw: -0.05,
      torsoTwist: -0.08,
      rArmRaise: lerp(-0.14, 0.16, smoothstep(0.55, 0.85, beat.progress)),
      lArmRaise: -0.26,
      legStride: 0.12,
    };
    vexis.bladeAIgnited = smoothstep(9.55, 10.10, t);
    vexis.bladeBIgnited = smoothstep(10.35, 10.90, t);
    anamorphicIntensity = Math.max(
      Math.sin(smoothstep(9.55, 10.15, t) * Math.PI) * 0.75,
      Math.sin(smoothstep(10.35, 10.95, t) * Math.PI) * 0.85
    );
    kaelen.pos = [-1.55, 0.0, 1.25];
    kaelen.yaw = 0.44;
    eye = lerp3([1.45, 1.56, 2.35], [0.75, 1.48, 2.85], k);
    target = lerp3([3.45, 1.42, -1.85], [2.25, 1.28, -0.68], k);
    fovRad = 0.70;
    focusDist = 4.6;
    aperture = 2.0;
    if (t > 9.5 && t < 10.75) traumaShake = 0.14;
  } else if (beat.id === 'azure-ignition') {
    // 11.5 - 17.0: AZURE IGNITION (Kaelen ignites azure blade ~12.65s)
    const k = smoothstep(0, 1, beat.progress);
    kaelen.pos = lerp3([-1.55, 0.0, 1.18], [-0.95, 0.0, 0.68], k);
    kaelen.yaw = 0.40;
    kaelen.overrides = {
      headYaw: 0.0,
      torsoTwist: 0.10,
      rArmRaise: lerp(-0.12, 0.24, smoothstep(12.4, 13.2, t)),
      lArmRaise: -0.22,
      legStride: 0.18,
    };
    kaelen.bladeIgnited = smoothstep(12.65, 13.20, t);
    vexis.pos = lerp3([2.25, 0.0, -0.52], [1.22, 0.0, -0.18], k * 0.75);
    vexis.yaw = -0.48;
    vexis.bladeAIgnited = 1.0;
    vexis.bladeBIgnited = 1.0;
    vexis.overrides = { headYaw: -0.06, torsoTwist: -0.10, rArmRaise: 0.18, lArmRaise: -0.22, legStride: 0.20 };
    anamorphicIntensity = Math.sin(smoothstep(12.65, 13.40, t) * Math.PI) * 0.78;
    gorrak.overrides = { headYaw: -0.10, torsoTwist: -0.04, rArmRaise: -0.40, lArmRaise: -0.40, legStride: 0.0 };
    eye = lerp3([-2.15, 1.60, 3.55], [-0.15, 1.56, 4.45], k);
    target = lerp3([-0.55, 1.38, 0.35], [0.22, 1.30, -0.35], k);
    fovRad = 0.72;
    focusDist = 4.2;
    aperture = 1.9;
    if (t > 12.6 && t < 13.35) traumaShake = 0.16;
  } else if (beat.id === 'first-clash') {
    // 17.0 - 23.5: FIRST CLASH (clash hits ~17.6s, ~20.4s; clashPos.y <= 1.36)
    const k = beat.progress;
    const hitPulse = Math.max(0, Math.sin(clamp((t - 17.3) / 1.3, 0, 1) * Math.PI));
    const hit2 = Math.max(0, Math.sin(clamp((t - 20.1) / 1.2, 0, 1) * Math.PI));
    const swing = Math.sin((t - 17.0) * 2.5);
    kaelen.pos = [-0.78 + hitPulse * 0.08, 0.0, 0.34];
    kaelen.yaw = 0.44;
    kaelen.clip = 'combat';
    kaelen.clipTime = t * 1.15;
    kaelen.bladeIgnited = 1.0;
    kaelen.aimAtClash = smoothstep(17.2, 17.8, t);
    kaelen.overrides = { headYaw: 0.0, torsoTwist: 0.12 + swing * 0.06, rArmRaise: 0.04, lArmRaise: -0.10, legStride: 0.36 };

    vexis.pos = [0.76 - hitPulse * 0.06, 0.0, 0.02];
    vexis.yaw = -0.48;
    vexis.clip = 'combat';
    vexis.clipTime = t * 1.22;
    vexis.bladeAIgnited = 1.0;
    vexis.bladeBIgnited = 1.0;
    vexis.aimAtClash = smoothstep(17.2, 17.8, t);
    vexis.overrides = { headYaw: -0.08, torsoTwist: -0.12 - swing * 0.06, rArmRaise: 0.22, lArmRaise: -0.14, legStride: 0.34 };

    clashPos = [0.06 + swing * 0.06, 1.28 + Math.cos(t * 4.1) * 0.04, 0.42];
    clashIntensity = Math.max(0.42, hitPulse * 0.88 + hit2 * 0.72);
    lightningIntensity = clamp(clashIntensity * 0.90, 0, 1);
    anamorphicIntensity = clamp(0.35 + hitPulse * 0.42, 0, 0.78);
    motionBlurAmt = 0.80;
    traumaShake = clamp(hitPulse * 0.44 + hit2 * 0.34, 0, 0.60);
    gorrak.overrides = { headYaw: -0.12, torsoTwist: -0.04, rArmRaise: -0.34, lArmRaise: -0.36, legStride: 0.0 };

    eye = lerp3([-0.35, 1.58, 4.65], [0.22, 1.54, 4.05], smoothstep(0, 1, k));
    target = [0.08, 1.30, -0.35];
    fovRad = 0.72;
    focusDist = 4.1;
    aperture = 1.5;
  } else if (beat.id === 'barrage') {
    // 23.5 - 30.5: BARRAGE (bar-side footwork, Vexis staff spin, low slash scorch @ 26.5s; clashPos.y <= 1.36)
    const k = beat.progress;
    const barShift = smoothstep(0.0, 0.45, k) * (1.0 - smoothstep(0.82, 1.0, k) * 0.35);
    const flurry = Math.sin((t - 23.5) * 4.2);
    const lowHit = Math.max(0, Math.sin(clamp((t - 24.8) / 1.1, 0, 1) * Math.PI));
    const scorchBeat = Math.max(0, Math.sin(clamp((t - 26.2) / 1.0, 0, 1) * Math.PI));

    kaelen.pos = [lerp(-0.78, -1.72, barShift) + flurry * 0.06, 0.0, lerp(0.34, 0.12, barShift)];
    kaelen.yaw = 0.46;
    kaelen.clip = 'combat';
    kaelen.clipTime = t * 1.48;
    kaelen.bladeIgnited = 1.0;
    kaelen.aimAtClash = 0.92;
    kaelen.overrides = { headYaw: 0.0, torsoTwist: 0.14 * flurry, rArmRaise: -0.18 + flurry * 0.04, lArmRaise: -0.14, legStride: 0.42 };

    vexis.pos = [lerp(0.76, -0.26, barShift) - flurry * 0.05, 0.0, lerp(0.02, -0.22, barShift)];
    vexis.yaw = -0.52;
    vexis.clip = 'combat';
    vexis.clipTime = t * 1.62;
    vexis.bladeAIgnited = 1.0;
    vexis.bladeBIgnited = 1.0;
    vexis.staffSpin = (t - 23.5) * 6.4;
    vexis.aimAtClash = 0.80;
    vexis.overrides = { headYaw: -0.06, torsoTwist: -0.15 * flurry, rArmRaise: 0.10 - flurry * 0.06, lArmRaise: -0.16, legStride: 0.44 };

    clashPos = [lerp(0.06, -0.98, barShift) + flurry * 0.08, 1.18 + Math.sin(t * 4.6) * 0.05 - scorchBeat * 0.08, lerp(0.42, 0.14, barShift)];
    clashIntensity = clamp(0.56 + Math.abs(flurry) * 0.24 + lowHit * 0.25 + scorchBeat * 0.28, 0, 1.0);
    lightningIntensity = clamp(0.48 + scorchBeat * 0.38, 0, 0.95);
    anamorphicIntensity = 0.42 + scorchBeat * 0.28;
    motionBlurAmt = 0.92;
    traumaShake = clamp(0.24 + lowHit * 0.22 + scorchBeat * 0.28, 0, 0.56);
    gorrak.overrides = { headYaw: -0.16, torsoTwist: -0.06, rArmRaise: -0.34, lArmRaise: -0.36, legStride: 0.0 };

    eye = lerp3([0.62, 1.54, 4.18], [-0.15, 1.48, 3.85], smoothstep(0, 1, k));
    target = lerp3([-0.25, 1.26, -0.20], [-1.25, 1.22, -0.45], barShift);
    fovRad = 0.74;
    focusDist = 4.0;
    aperture = 1.6;
  } else if (beat.id === 'duel-of-fates') {
    // 30.5 - 37.5: DUEL OF FATES (360° elliptical orbital sweep safely inside cantina walls; clashPos.y <= 1.36)
    const k = beat.progress;
    const sweep = Math.sin((t - 30.5) * 3.1);
    const shift = Math.sin((t - 30.5) * 1.15);
    const orbitAng = lerp(-Math.PI * 0.15, Math.PI * 1.85, smoothstep(0, 1, k));
    const backFactor = Math.max(0, -Math.cos(orbitAng)); // 1 when sweeping behind combatants toward throne

    kaelen.pos = [-0.76 + shift * 0.24, 0.0, 0.26 + Math.cos(t * 1.2) * 0.14];
    kaelen.yaw = 0.42 + shift * 0.06;
    kaelen.clip = 'combat';
    kaelen.clipTime = t * 1.55;
    kaelen.bladeIgnited = 1.0;
    kaelen.aimAtClash = 0.90;
    kaelen.overrides = { headYaw: 0.0, torsoTwist: 0.16 * sweep, rArmRaise: 0.04 + sweep * 0.06, lArmRaise: -0.10, legStride: 0.44 };

    vexis.pos = [0.76 + shift * 0.26, 0.0, -0.06 + Math.cos(t * 1.2) * 0.14];
    vexis.yaw = -0.48 + shift * 0.06;
    vexis.clip = 'combat';
    vexis.clipTime = t * 1.65;
    vexis.bladeAIgnited = 1.0;
    vexis.bladeBIgnited = 1.0;
    vexis.staffSpin = (t - 30.5) * 5.2;
    vexis.aimAtClash = 0.84;
    vexis.overrides = { headYaw: -0.07, torsoTwist: -0.16 * sweep, rArmRaise: 0.22 - sweep * 0.08, lArmRaise: -0.16, legStride: 0.42 };

    clashPos = [0.06 + shift * 0.24, 1.27 + sweep * 0.06, 0.34 + Math.cos(t * 1.2) * 0.14];
    clashIntensity = 0.58 + Math.abs(sweep) * 0.28;
    lightningIntensity = 0.52 + Math.abs(sweep) * 0.32;
    anamorphicIntensity = 0.44;
    motionBlurAmt = 0.94;
    traumaShake = 0.26 + Math.abs(sweep) * 0.16;

    const orbitCenterX = 0.35;
    const orbitCenterZ = -0.25;
    const rx = 2.85;
    const rz = 2.45;
    eye = [
      orbitCenterX + Math.sin(orbitAng) * rx,
      1.66 + backFactor * 0.58 + Math.sin(k * Math.PI) * 0.14,
      orbitCenterZ + Math.cos(orbitAng) * rz,
    ];
    target = [shift * 0.20, 1.28, 0.05];
    fovRad = 0.74;
    focusDist = Math.hypot(eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]);
    aperture = 1.8;
  } else if (beat.id === 'saber-lock') {
    // 37.5 - 45.5: SABER LOCK (hero close-up X-cross blades, centered for BOTH 16:9 & 390x844)
    const k = beat.progress;
    const tremble = Math.sin(t * 28.0) * 0.010;
    kaelen.pos = [-0.52, 0.0, 0.24];
    kaelen.yaw = 0.28;
    kaelen.clip = 'idle';
    kaelen.bladeIgnited = 1.0;
    kaelen.aimAtClash = 1.0;
    kaelen.overrides = { headYaw: 0.0, torsoTwist: 0.06, rArmRaise: 0.38 + tremble, lArmRaise: -0.14, legStride: 0.22 };

    vexis.pos = [0.80, 0.0, 0.14];
    vexis.yaw = -0.46;
    vexis.clip = 'idle';
    vexis.bladeAIgnited = 1.0;
    vexis.bladeBIgnited = 1.0;
    vexis.aimAtClash = 1.0;
    vexis.overrides = { headYaw: -0.08, torsoTwist: -0.12, rArmRaise: 0.36 - tremble, lArmRaise: -0.16, legStride: 0.22 };

    clashPos = [0.00 + tremble * 0.5, 1.54 + Math.sin(t * 17.0) * 0.018, 0.38];
    clashIntensity = 0.76 + Math.sin(t * 22.0) * 0.08;
    lightningIntensity = 0.90;
    anamorphicIntensity = 0.46;
    traumaShake = 0.09;
    gorrak.overrides = { headYaw: -0.10, torsoTwist: -0.04, rArmRaise: -0.36, lArmRaise: -0.38, legStride: 0.0 };

    const drift = (k - 0.5) * 0.34;
    target = [0.10, 1.42, 0.14];
    eye = [0.10 + drift * 0.48, 1.60, 3.74 - Math.sin(k * Math.PI) * 0.16];
    fovRad = 0.64;
    focusDist = 3.55;
    aperture = 1.9;
  } else if (beat.id === 'force-clash') {
    // 45.5 - 53.5: FORCE CLASH (shockwave @ 45.85s blasts 36 bottles + 32 vault cards + 6 tumblers)
    const k = beat.progress;
    const pushK = smoothstep(45.6, 47.1, t);
    const waveAge = t - 45.85;
    shockwave = waveAge >= 0 ? clamp(waveAge / 1.85, 0, 1) : 0;
    const recoil = smoothstep(45.9, 48.2, t);
    kaelen.pos = lerp3([-0.52, 0.0, 0.24], [-2.12, 0.0, 1.25], recoil);
    kaelen.yaw = 0.46;
    kaelen.bladeIgnited = 1.0;
    kaelen.overrides = {
      headYaw: 0.0,
      torsoTwist: 0.18,
      rArmRaise: 0.14,
      lArmRaise: lerp(-0.12, 0.85, pushK * (1 - smoothstep(48.2, 51.5, t))),
      legStride: 0.34,
    };

    vexis.pos = lerp3([0.80, 0.0, 0.14], [2.75, 0.0, -0.72], recoil);
    vexis.yaw = -0.50;
    vexis.bladeAIgnited = 1.0;
    vexis.bladeBIgnited = 1.0;
    vexis.overrides = { headYaw: -0.08, torsoTwist: -0.16, rArmRaise: 0.10, lArmRaise: lerp(-0.20, 0.18, pushK), legStride: 0.28 };

    clashPos = [-0.15, 1.36, 0.25];
    forceGlowPos = [-1.45, 1.35, 0.92];
    clashIntensity = Math.max(0.0, 1.0 - smoothstep(45.7, 46.8, t)) * 0.75;
    lightningIntensity = clamp(Math.max(0, 1 - waveAge * 0.7), 0, 1) * 0.62;
    anamorphicIntensity = shockwave > 0 && shockwave < 0.75 ? (1 - shockwave) * 0.62 : 0.16;
    caBoost = shockwave > 0 && shockwave < 0.7 ? Math.sin(shockwave * Math.PI) * 0.0080 : 0.0;
    traumaShake = waveAge >= 0 && waveAge < 1.8 ? Math.exp(-waveAge * 1.45) * 0.70 : 0.05;
    motionBlurAmt = shockwave > 0 && shockwave < 0.8 ? 0.55 : 0.0;
    gorrak.overrides = { headYaw: 0.0, torsoTwist: 0.0, rArmRaise: -0.22, lArmRaise: -0.22, legStride: 0.0 };

    eye = lerp3([-0.25, 1.72, 5.45], [0.15, 1.96, 6.45], smoothstep(0, 1, k));
    target = [-0.15, 1.44, -1.55];
    fovRad = 0.82;
    focusDist = 6.0;
    aperture = 1.2;
  } else if (beat.id === 'vault-breach') {
    // 53.5 - 60.0: VAULT BREACH (emergency crimson strobe 0..1, throne-dais counter-lock; clashPos.y <= 1.36)
    const k = beat.progress;
    const lockEnv = smoothstep(53.5, 54.0, t) * (1.0 - smoothstep(59.4, 60.0, t));
    strobe = lockEnv * (0.5 + 0.5 * Math.sin((t - 53.5) * Math.PI * 2.6));
    const lunge = Math.max(0, Math.sin(clamp((t - 54.9) / 1.4, 0, 1) * Math.PI));
    const swing = Math.sin((t - 53.5) * 3.0);

    kaelen.pos = lerp3([-1.55, 0.0, 0.90], [0.05, 0.0, -0.78], smoothstep(0.0, 0.48, k));
    kaelen.yaw = 0.72;
    kaelen.clip = k < 0.42 ? 'combat' : 'idle';
    kaelen.clipTime = t * 1.35;
    kaelen.bladeIgnited = 1.0;
    kaelen.aimAtClash = smoothstep(54.2, 55.2, t);
    kaelen.overrides = { headYaw: 0.0, torsoTwist: 0.12 + swing * 0.05, rArmRaise: 0.06, lArmRaise: -0.12, legStride: 0.34 };

    vexis.pos = lerp3([2.35, 0.0, -0.95], [1.18, 0.0, -1.35], smoothstep(0.0, 0.48, k));
    vexis.yaw = -0.68;
    vexis.clip = k < 0.42 ? 'combat' : 'idle';
    vexis.clipTime = t * 1.42;
    vexis.bladeAIgnited = 1.0;
    vexis.bladeBIgnited = 1.0;
    vexis.aimAtClash = smoothstep(54.2, 55.2, t);
    vexis.overrides = { headYaw: -0.06, torsoTwist: -0.14 - swing * 0.05, rArmRaise: 0.20, lArmRaise: -0.16, legStride: 0.30 };

    clashPos = [0.68 + swing * 0.05, 1.28 + Math.cos(t * 3.8) * 0.04, -0.92];
    clashIntensity = clamp(0.55 + lunge * 0.35 + Math.abs(swing) * 0.14, 0, 1.0);
    lightningIntensity = clamp(0.52 + lunge * 0.38, 0, 0.95);
    anamorphicIntensity = 0.42 + strobe * 0.22;
    motionBlurAmt = 0.65;
    traumaShake = clamp(0.16 + lunge * 0.32, 0, 0.50);
    gorrak.overrides = { headYaw: -0.08, torsoTwist: 0.04, rArmRaise: -0.18, lArmRaise: -0.22, legStride: 0.0 };

    eye = lerp3([2.65, 1.62, 2.55], [1.55, 1.56, 3.05], smoothstep(0, 1, k));
    target = [0.85, 1.32, -1.65];
    fovRad = 0.74;
    focusDist = 4.4;
    aperture = 1.7;
  } else if (beat.id === 'disarm') {
    // 60.0 - 66.5: DISARM & RECOIL (Kaelen drives Vexis toward bar stools, barStoolFire ignites @ t >= 62.5)
    const k = beat.progress;
    barStoolFire = t >= 62.5 ? smoothstep(62.5, 63.8, t) : 0.0;
    const drive = smoothstep(0.0, 0.62, k);
    const recoilBump = Math.max(0, Math.sin(clamp((t - 62.2) / 1.1, 0, 1) * Math.PI));

    kaelen.pos = lerp3([-0.15, 0.0, -0.25], [-0.88, 0.0, 0.62], drive);
    kaelen.yaw = lerp(0.52, -0.24, drive);
    kaelen.clip = k < 0.7 ? 'combat' : 'idle';
    kaelen.clipTime = t * 1.25;
    kaelen.bladeIgnited = 1.0;
    kaelen.aimAtClash = 0.65 * (1 - smoothstep(63.2, 65.5, t));
    kaelen.overrides = { headYaw: 0.0, torsoTwist: 0.14, rArmRaise: 0.12 + recoilBump * 0.10, lArmRaise: -0.18, legStride: 0.30 };

    vexis.pos = lerp3([1.05, 0.0, -1.10], [-1.72, 0.0, -0.30], drive);
    vexis.yaw = lerp(-0.58, 0.62, drive);
    vexis.clip = k < 0.75 ? 'combat' : 'idle';
    vexis.clipTime = t * 1.32;
    vexis.bladeAIgnited = 1.0;
    vexis.bladeBIgnited = 1.0 - smoothstep(62.6, 63.4, t) * 0.85;
    vexis.aimAtClash = 0.50 * (1 - smoothstep(63.2, 65.0, t));
    vexis.overrides = { headYaw: -0.06, torsoTwist: -0.18, rArmRaise: -0.10 + recoilBump * 0.16, lArmRaise: -0.22, legStride: 0.28 };

    clashPos = [-1.32, 1.22, 0.02];
    clashIntensity = recoilBump * 0.68;
    lightningIntensity = recoilBump * 0.55;
    anamorphicIntensity = 0.24 + recoilBump * 0.32;
    traumaShake = recoilBump * 0.34;
    motionBlurAmt = recoilBump * 0.48;
    gorrak.overrides = { headYaw: -0.18, torsoTwist: -0.06, rArmRaise: -0.30, lArmRaise: -0.32, legStride: 0.0 };

    eye = lerp3([1.35, 1.62, 4.15], [0.85, 1.68, 4.55], smoothstep(0, 1, k));
    target = [-1.38, 1.24, -0.45];
    fovRad = 0.76;
    focusDist = 4.6;
    aperture = 1.6;
  } else if (beat.id === 'bar-crash') {
    // 66.5 - 71.5: BAR CRASH (Vexis retreats into rainy neon alley & extinguishes blades)
    const k = beat.progress;
    barStoolFire = 1.0;
    kaelen.pos = lerp3([-1.15, 0.0, 0.78], [-1.55, 0.0, 0.96], smoothstep(0, 1, k));
    kaelen.yaw = 0.82;
    kaelen.bladeIgnited = 1.0;
    kaelen.overrides = { headYaw: 0.0, torsoTwist: 0.06, rArmRaise: 0.06, lArmRaise: -0.26, legStride: 0.18 };

    const exitK = smoothstep(66.6, 70.6, t);
    vexis.pos = lerp3([-0.25, 0.0, -0.58], [4.95, 0.0, -2.25], exitK);
    vexis.yaw = 1.62;
    vexis.clip = 'walk';
    vexis.clipTime = t * 1.45;
    vexis.bladeAIgnited = 1.0 - smoothstep(68.8, 70.0, t);
    vexis.bladeBIgnited = 1.0 - smoothstep(68.6, 69.8, t);
    vexis.visible = t < 70.9;
    gorrak.overrides = { headYaw: -0.14, torsoTwist: -0.05, rArmRaise: -0.28, lArmRaise: -0.30, legStride: 0.0 };

    eye = lerp3([1.85, 1.70, 4.95], [0.65, 1.74, 5.15], smoothstep(0, 1, k));
    target = lerp3([-0.85, 1.28, -1.05], [1.65, 1.32, -1.85], smoothstep(0.15, 0.95, k));
    fovRad = 0.78;
    focusDist = 5.6;
    aperture = 1.4;
    traumaShake = Math.sin(clamp((t - 67.2) / 1.2, 0, 1) * Math.PI) * 0.20;
  } else if (beat.id === 'epilogue') {
    // 71.5 - 75.5: EPILOGUE (Kaelen approaches Gorrak & extinguishes blade)
    const k = beat.progress;
    barStoolFire = 1.0;
    kaelen.pos = lerp3([-1.35, 0.0, 0.88], [-0.45, 0.0, -0.45], smoothstep(0, 0.82, k));
    kaelen.yaw = 2.05;
    kaelen.clip = k < 0.74 ? 'walk' : 'idle';
    kaelen.bladeIgnited = 1.0 - smoothstep(73.1, 74.6, t);
    kaelen.overrides = { headYaw: 0.0, torsoTwist: 0.0, rArmRaise: -0.08, lArmRaise: -0.28, legStride: 0.10 };
    vexis.visible = false;
    gorrak.overrides = { headYaw: -0.12, torsoTwist: -0.04, rArmRaise: -0.40, lArmRaise: -0.40, legStride: 0.0 };

    eye = lerp3([-2.15, 1.66, 2.55], [-1.25, 1.58, 1.95], smoothstep(0, 1, k));
    target = [0.95, 1.38, -2.55];
    fovRad = 0.74;
    focusDist = 4.6;
    aperture = 1.8;
  } else {
    // 75.5 - 78.0: FINALE (slow silhouette pull-back + FINALE_CARD + fade-to-black)
    const k = smoothstep(0, 1, beat.progress);
    barStoolFire = 1.0;
    kaelen.pos = [-0.45, 0.0, -0.45];
    kaelen.yaw = 2.05;
    kaelen.clip = 'idle';
    kaelen.bladeIgnited = 0.0;
    kaelen.overrides = { headYaw: 0.0, torsoTwist: 0.0, rArmRaise: -0.12, lArmRaise: -0.28, legStride: 0.04 };
    vexis.visible = false;
    gorrak.overrides = { headYaw: -0.10, torsoTwist: -0.04, rArmRaise: -0.42, lArmRaise: -0.42, legStride: 0.0 };

    eye = lerp3([-1.25, 1.58, 1.95], [-1.65, 1.88, 4.45], k);
    target = [0.85, 1.38, -2.45];
    fovRad = lerp(0.74, 0.80, k);
    focusDist = lerp(4.6, 6.2, k);
    aperture = 2.0;
  }

  const adapted = adaptForPortrait(eye, target, fovRad, aspect);
  const titleAlpha = (t >= TITLE_CARD.start && t <= TITLE_CARD.end)
    ? smoothstep(TITLE_CARD.start, TITLE_CARD.start + 0.55, t) * (1 - smoothstep(TITLE_CARD.end - 0.65, TITLE_CARD.end, t))
    : 0;
  const finaleAlpha = t >= FINALE_CARD.start ? smoothstep(FINALE_CARD.start, 77.6, t) : 0;
  const fadeBlack = smoothstep(76.7, 78.0, t);

  return {
    t,
    beat,
    subtitle,
    titleAlpha,
    finaleAlpha,
    fadeBlack,
    strobe,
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
