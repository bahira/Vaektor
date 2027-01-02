// CHRONO AETHER — Real-Time Secondary Motion, Wave Ripples, Physical Era Lighting & Thin-Film Optics
// Zero external URLs, zero CDN, zero Three.js, 100% Node-safe (no window/document/WebGL required).
// Zero per-frame heap allocations in stepBanners, stepRipples, and packRippleRGBA.

import { loadPhysicsXl, stepVerletBatchJS } from '../engine/xl-physics.mjs';
import { createWaveField, splatWaveImpulse, stepWaveField, loadCraftXl } from '../engine/sim-kernels.mjs';
import { computeSunPosition, kelvinToRGB, computeRayleighMieSky, ev100ToExposure } from '../engine/color-lighting.mjs';
import { evalThinFilmRGB } from '../engine/shader-craft.mjs';

export const BANNER_COUNT = 4;
export const NODES_PER_BANNER = 6;
export const RIPPLE_SIZE = 48;

const TOTAL_NODES = BANNER_COUNT * NODES_PER_BANNER;
const SEGS_PER_BANNER = NODES_PER_BANNER - 1;
const TOTAL_SEGS = BANNER_COUNT * SEGS_PER_BANNER;
const RIPPLE_BYTES = RIPPLE_SIZE * RIPPLE_SIZE * 4;
const DEFAULT_FLOOR_Y = -10.0;
const EV100_REF = 11.0;
const EV100_REF_SCALE = 1 / ev100ToExposure(EV100_REF);

const BANNER_SPECS = Object.freeze([
  Object.freeze({ id: 'sanctuary_west', kind: 'sanctuary', restLength: 0.42, gravity: -9.2, phase: 0.0, windMul: 1.0, wakeMul: 0.15 }),
  Object.freeze({ id: 'sanctuary_east', kind: 'sanctuary', restLength: 0.42, gravity: -9.2, phase: 1.7, windMul: 1.06, wakeMul: 0.15 }),
  Object.freeze({ id: 'epoch_port', kind: 'pennant', restLength: 0.36, gravity: -3.2, phase: 3.1, windMul: 1.32, wakeMul: 1.0 }),
  Object.freeze({ id: 'epoch_starboard', kind: 'pennant', restLength: 0.36, gravity: -3.2, phase: 4.5, windMul: 1.28, wakeMul: 1.0 }),
]);

const ERA_LIGHTING_PROFILES = Object.freeze({
  '1000': Object.freeze({
    dayOfYear: 172,
    baseHour: 10.6,
    latDeg: 38.0,
    lonDeg: 2.0,
    kelvin: 5800,
    turbidity: 2.1,
    ev100: 11.2,
    fogDensity: 0.011,
    keyStrength: 1.45,
    ambientStrength: 0.42,
    skyFloor: Object.freeze([0.08, 0.14, 0.28]),
    horizonTint: Object.freeze([0.78, 0.84, 0.94]),
    skyMix: 0.18,
  }),
  '600': Object.freeze({
    dayOfYear: 268,
    baseHour: 17.5,
    latDeg: 46.5,
    lonDeg: 0.0,
    kelvin: 4200,
    turbidity: 3.4,
    ev100: 10.7,
    fogDensity: 0.022,
    keyStrength: 1.12,
    ambientStrength: 0.38,
    skyFloor: Object.freeze([0.10, 0.16, 0.26]),
    horizonTint: Object.freeze([0.64, 0.68, 0.78]),
    skyMix: 0.34,
  }),
  '1999': Object.freeze({
    dayOfYear: 312,
    baseHour: 18.2,
    latDeg: 41.0,
    lonDeg: 0.0,
    kelvin: 3200,
    turbidity: 5.2,
    ev100: 10.4,
    fogDensity: 0.026,
    keyStrength: 0.98,
    ambientStrength: 0.34,
    skyFloor: Object.freeze([0.06, 0.14, 0.13]),
    horizonTint: Object.freeze([0.52, 0.48, 0.36]),
    skyMix: 0.42,
  }),
  'inf': Object.freeze({
    dayOfYear: 15,
    baseHour: 16.4,
    latDeg: 52.0,
    lonDeg: 0.0,
    kelvin: 8600,
    turbidity: 1.5,
    ev100: 10.9,
    fogDensity: 0.016,
    keyStrength: 0.88,
    ambientStrength: 0.48,
    skyFloor: Object.freeze([0.08, 0.18, 0.42]),
    horizonTint: Object.freeze([0.28, 0.46, 0.76]),
    skyMix: 0.58,
  }),
  'ruin': Object.freeze({
    dayOfYear: 345,
    baseHour: 16.6,
    latDeg: 34.0,
    lonDeg: 0.0,
    kelvin: 2100,
    turbidity: 7.4,
    ev100: 10.1,
    fogDensity: 0.032,
    keyStrength: 1.28,
    ambientStrength: 0.28,
    skyFloor: Object.freeze([0.14, 0.05, 0.04]),
    horizonTint: Object.freeze([0.62, 0.24, 0.14]),
    skyMix: 0.46,
  }),
});

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function clampByte(v) {
  const n = Math.round(v);
  return n < 0 ? 0 : n > 255 ? 255 : n;
}

function finiteOr(v, fallback) {
  return Number.isFinite(v) ? v : fallback;
}

function safeResolveDefaultWasmUrl(relPath) {
  try {
    return new URL(relPath, import.meta.url);
  } catch {
    return relPath;
  }
}

export function createChronoFxSim(opts = {}) {
  let physicsXl = null;
  let craftXl = null;
  let physicsXlActive = false;
  let craftXlActive = false;
  let rippleEnergy = 0;
  let activeEraKelvin = ERA_LIGHTING_PROFILES['1000'].kelvin;
  let stepCount = 0;
  let simTime = 0;

  // Pre-allocated Verlet cloth ribbon buffers (4 banners x 6 nodes = 24 nodes, 20 segments).
  const px = new Float32Array(TOTAL_NODES);
  const py = new Float32Array(TOTAL_NODES);
  const pz = new Float32Array(TOTAL_NODES);
  const ox = new Float32Array(TOTAL_NODES);
  const oy = new Float32Array(TOTAL_NODES);
  const oz = new Float32Array(TOTAL_NODES);
  const ax = new Float32Array(TOTAL_NODES);
  const ay = new Float32Array(TOTAL_NODES);
  const az = new Float32Array(TOTAL_NODES);

  const positions = new Float32Array(TOTAL_NODES * 3);
  const segPitch = new Float32Array(TOTAL_SEGS);
  const segYaw = new Float32Array(TOTAL_SEGS);
  const segRoll = new Float32Array(TOTAL_SEGS);
  const segAngles = new Float32Array(TOTAL_SEGS * 3);

  // Initialize banners draped cleanly in resting configuration anchored at (0, 0, 0).
  for (let b = 0; b < BANNER_COUNT; b++) {
    const spec = BANNER_SPECS[b];
    const base = b * NODES_PER_BANNER;
    for (let n = 0; n < NODES_PER_BANNER; n++) {
      const idx = base + n;
      const isPennant = spec.kind === 'pennant';
      const x = isPennant ? 0.0 : n * 0.025;
      const y = isPennant ? -n * spec.restLength * 0.25 : -n * spec.restLength;
      const z = isPennant ? -n * spec.restLength * 0.96 : n * 0.04;
      px[idx] = x;
      py[idx] = y;
      pz[idx] = z;
      ox[idx] = x;
      oy[idx] = y;
      oz[idx] = z;
      const p3 = idx * 3;
      positions[p3] = x;
      positions[p3 + 1] = y;
      positions[p3 + 2] = z;
    }
  }

  // Reused per-banner subarray view descriptors (zero GC on every stepBanners call).
  const banners = new Array(BANNER_COUNT);
  for (let b = 0; b < BANNER_COUNT; b++) {
    const spec = BANNER_SPECS[b];
    const nOff = b * NODES_PER_BANNER;
    const sOff = b * SEGS_PER_BANNER;
    banners[b] = {
      id: spec.id,
      kind: spec.kind,
      restLength: spec.restLength,
      px: px.subarray(nOff, nOff + NODES_PER_BANNER),
      py: py.subarray(nOff, nOff + NODES_PER_BANNER),
      pz: pz.subarray(nOff, nOff + NODES_PER_BANNER),
      positions: positions.subarray(nOff * 3, (nOff + NODES_PER_BANNER) * 3),
      segPitch: segPitch.subarray(sOff, sOff + SEGS_PER_BANNER),
      segYaw: segYaw.subarray(sOff, sOff + SEGS_PER_BANNER),
      segRoll: segRoll.subarray(sOff, sOff + SEGS_PER_BANNER),
      segAngles: segAngles.subarray(sOff * 3, (sOff + SEGS_PER_BANNER) * 3),
    };
  }

  const bannerFrame = {
    bannerCount: BANNER_COUNT,
    nodesPerBanner: NODES_PER_BANNER,
    totalNodes: TOTAL_NODES,
    totalSegs: TOTAL_SEGS,
    px,
    py,
    pz,
    positions,
    segPitch,
    segYaw,
    segRoll,
    segAngles,
    banners,
  };

  // Pre-allocated 48x48 wave field and default RGBA packing buffer.
  const waveField = createWaveField(RIPPLE_SIZE, RIPPLE_SIZE);
  const internalRippleRGBA = new Uint8Array(RIPPLE_BYTES);
  // Seed neutral flat [128, 128, 0, 128] immediately.
  for (let i = 0; i < RIPPLE_BYTES; i += 4) {
    internalRippleRGBA[i] = 128;
    internalRippleRGBA[i + 1] = 128;
    internalRippleRGBA[i + 2] = 0;
    internalRippleRGBA[i + 3] = 128;
  }

  async function initXl({ physicsXlUrl, craftXlUrl, physicsXlBytes, craftXlBytes } = {}) {
    const physSrc = physicsXlBytes ?? physicsXlUrl ?? opts.physicsXlBytes ?? opts.physicsXlUrl ?? safeResolveDefaultWasmUrl('../vaektor-physics-xl.wasm');
    const craftSrc = craftXlBytes ?? craftXlUrl ?? opts.craftXlBytes ?? opts.craftXlUrl ?? safeResolveDefaultWasmUrl('../vaektor-craft-xl.wasm');

    try {
      physicsXl = await loadPhysicsXl(physSrc);
      physicsXlActive = Boolean(physicsXl && physicsXl.backend === 'xl-simd128');
    } catch {
      physicsXl = null;
      physicsXlActive = false;
    }

    try {
      craftXl = await loadCraftXl(craftSrc);
      craftXlActive = Boolean(craftXl && craftXl.backend === 'xl-simd128');
    } catch {
      craftXl = null;
      craftXlActive = false;
    }

    return {
      physicsXlActive,
      craftXlActive,
      physicsBackend: physicsXl ? physicsXl.backend : 'js',
      craftBackend: craftXl ? craftXl.backend : 'js',
    };
  }

  function stepBanners(dt, windX = 0.6, windZ = 0.25, speed = 0) {
    const safeDt = clamp(finiteOr(dt, 1 / 60), 0.0, 0.05);
    const wx = finiteOr(windX, 0.6);
    const wz = finiteOr(windZ, 0.25);
    const spd = Math.max(0.0, finiteOr(speed, 0.0));
    const t = simTime + safeDt;
    simTime = t;
    stepCount += 1;

    const windMag = Math.hypot(wx, wz) + spd * 0.4;

    // 1. Populate per-node aerodynamic & gravity accelerations (zero allocation).
    for (let b = 0; b < BANNER_COUNT; b++) {
      const spec = BANNER_SPECS[b];
      const base = b * NODES_PER_BANNER;
      const bPhase = spec.phase;
      const wMul = spec.windMul;
      const wakeZ = -spd * 1.45 * spec.wakeMul;

      for (let n = 0; n < NODES_PER_BANNER; n++) {
        const idx = base + n;
        if (n === 0) {
          ax[idx] = 0.0;
          ay[idx] = 0.0;
          az[idx] = 0.0;
          continue;
        }
        const frac = n / (NODES_PER_BANNER - 1);
        const wave1 = Math.sin(t * (3.6 + 0.35 * b) - n * 0.92 + bPhase);
        const wave2 = Math.cos(t * (6.1 + 0.4 * b) - n * 1.45 + bPhase * 1.7);
        const gust = 0.72 + 0.38 * Math.sin(t * 1.35 + bPhase * 0.8);
        const flutter = (0.35 + 0.85 * frac) * (0.45 + 0.45 * Math.min(2.5, windMag));

        ax[idx] = (wx * wMul * gust * (2.6 + 2.4 * frac)) + wave1 * 1.65 * flutter + wave2 * 0.55 * flutter;
        ay[idx] = spec.gravity + wave2 * 0.72 * flutter;
        az[idx] = (wz * wMul * gust * (2.6 + 2.4 * frac)) + wakeZ * (0.65 + 0.55 * frac) + wave1 * 0.85 * flutter;
      }
    }

    // 2. Verlet integration via XL SIMD128 kernel when active or pure-JS fallback.
    if (safeDt > 0.0) {
      if (physicsXlActive && physicsXl) {
        physicsXl.stepVerlet(px, py, pz, ox, oy, oz, ax, ay, az, TOTAL_NODES, safeDt, 0.96, DEFAULT_FLOOR_Y);
      } else {
        stepVerletBatchJS(px, py, pz, ox, oy, oz, ax, ay, az, TOTAL_NODES, safeDt, 0.96, DEFAULT_FLOOR_Y);
      }
    }

    // 3. Distance constraints + pinned root node 0 (3 Gauss-Seidel iterations).
    for (let b = 0; b < BANNER_COUNT; b++) {
      const spec = BANNER_SPECS[b];
      const base = b * NODES_PER_BANNER;
      const restLen = spec.restLength;

      for (let iter = 0; iter < 3; iter++) {
        px[base] = 0.0;
        py[base] = 0.0;
        pz[base] = 0.0;

        for (let n = 0; n < SEGS_PER_BANNER; n++) {
          const i0 = base + n;
          const i1 = i0 + 1;
          let dx = px[i1] - px[i0];
          let dy = py[i1] - py[i0];
          let dz = pz[i1] - pz[i0];
          const dist = Math.hypot(dx, dy, dz);
          if (!Number.isFinite(dist) || dist < 1e-6) {
            dx = 0.0;
            dy = -restLen;
            dz = 0.0;
            px[i1] = px[i0];
            py[i1] = py[i0] - restLen;
            pz[i1] = pz[i0];
            continue;
          }
          const diff = (dist - restLen) / dist;
          if (n === 0) {
            px[i1] -= dx * diff;
            py[i1] -= dy * diff;
            pz[i1] -= dz * diff;
          } else {
            const half = diff * 0.5;
            px[i0] += dx * half;
            py[i0] += dy * half;
            pz[i0] += dz * half;
            px[i1] -= dx * half;
            py[i1] -= dy * half;
            pz[i1] -= dz * half;
          }
        }
      }

      px[base] = 0.0;
      py[base] = 0.0;
      pz[base] = 0.0;
      ox[base] = 0.0;
      oy[base] = 0.0;
      oz[base] = 0.0;

      // 4. Write reused flat positions and segment pitch/yaw/roll views.
      for (let n = 0; n < NODES_PER_BANNER; n++) {
        const idx = base + n;
        const p3 = idx * 3;
        const nx = Number.isFinite(px[idx]) ? px[idx] : 0.0;
        const ny = Number.isFinite(py[idx]) ? py[idx] : -n * restLen;
        const nz = Number.isFinite(pz[idx]) ? pz[idx] : 0.0;
        px[idx] = nx;
        py[idx] = ny;
        pz[idx] = nz;
        positions[p3] = nx;
        positions[p3 + 1] = ny;
        positions[p3 + 2] = nz;
      }

      const sBase = b * SEGS_PER_BANNER;
      const rollAmp = Math.min(0.75, 0.14 + windMag * 0.22);
      for (let s = 0; s < SEGS_PER_BANNER; s++) {
        const i0 = base + s;
        const i1 = i0 + 1;
        const dx = px[i1] - px[i0];
        const dy = py[i1] - py[i0];
        const dz = pz[i1] - pz[i0];
        const horiz = Math.hypot(dx, dz);
        const pitch = Math.atan2(horiz, -dy);
        const yaw = Math.atan2(dx, dz);
        const roll = Math.sin(t * (4.4 + b * 0.3) - s * 1.15 + spec.phase) * rollAmp * ((s + 1) / SEGS_PER_BANNER);
        const sIdx = sBase + s;
        const s3 = sIdx * 3;
        segPitch[sIdx] = Number.isFinite(pitch) ? pitch : 0.0;
        segYaw[sIdx] = Number.isFinite(yaw) ? yaw : 0.0;
        segRoll[sIdx] = Number.isFinite(roll) ? roll : 0.0;
        segAngles[s3] = segPitch[sIdx];
        segAngles[s3 + 1] = segYaw[sIdx];
        segAngles[s3 + 2] = segRoll[sIdx];
      }
    }

    return bannerFrame;
  }

  function splatRipple(u, v, radius = 0.06, strength = 0.65) {
    splatWaveImpulse(waveField, u, v, radius, strength);
  }

  function stepRipples(dt) {
    const safeDt = clamp(finiteOr(dt, 1 / 60), 0.0, 0.05);
    stepCount += 1;

    if (craftXlActive && craftXl) {
      const scaled = 0.42 * Math.min(1.5, safeDt * 60.0);
      const c2 = Math.min(0.48, scaled * scaled);
      craftXl.stepWave(waveField.prev, waveField.curr, waveField.next, RIPPLE_SIZE, RIPPLE_SIZE, c2, 0.992);
      const tmp = waveField.prev;
      waveField.prev = waveField.curr;
      waveField.curr = waveField.next;
      waveField.next = tmp;
      waveField.time += safeDt;
    } else {
      stepWaveField(waveField, safeDt, { damping: 0.992, waveSpeed: 0.42 });
    }

    const curr = waveField.curr;
    const total = RIPPLE_SIZE * RIPPLE_SIZE;
    let sumSq = 0.0;
    for (let i = 0; i < total; i++) {
      const v = curr[i];
      if (Number.isFinite(v)) sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / total);
    rippleEnergy = Number.isFinite(rms) ? clamp(rms * 4.0, 0.0, 10.0) : 0.0;
    return rippleEnergy;
  }

  function packRippleRGBA(outUint8) {
    const dst = outUint8 || internalRippleRGBA;
    if (dst.length < RIPPLE_BYTES) {
      throw new RangeError(`packRippleRGBA requires at least ${RIPPLE_BYTES} bytes, got ${dst.length}`);
    }
    const w = RIPPLE_SIZE;
    const h = RIPPLE_SIZE;
    const curr = waveField.curr;
    const slopeScale = 2.8;

    for (let y = 0; y < h; y++) {
      const yUp = y > 0 ? y - 1 : 0;
      const yDn = y + 1 < h ? y + 1 : h - 1;
      const row = y * w;
      const rowUp = yUp * w;
      const rowDn = yDn * w;

      for (let x = 0; x < w; x++) {
        const xL = x > 0 ? x - 1 : 0;
        const xR = x + 1 < w ? x + 1 : w - 1;

        const hC = curr[row + x];
        const hL = curr[row + xL];
        const hR = curr[row + xR];
        const hU = curr[rowUp + x];
        const hD = curr[rowDn + x];

        const dhdx = (hR - hL) * 0.5;
        const dhdy = (hD - hU) * 0.5;
        const nx = -dhdx * slopeScale;
        const ny = -dhdy * slopeScale;
        const invLen = 1.0 / Math.hypot(nx, ny, 1.0);

        const lap = hL + hR + hU + hD - 4.0 * hC;
        const crestRaw = Math.max(0.0, -lap * 2.2) + Math.max(0.0, Math.abs(hC) - 0.12) * 1.4;

        const o = (row + x) * 4;
        dst[o] = clampByte(nx * invLen * 127.0 + 128.0);
        dst[o + 1] = clampByte(ny * invLen * 127.0 + 128.0);
        dst[o + 2] = clampByte(crestRaw * 255.0);
        dst[o + 3] = clampByte(hC * 63.5 + 128.0);
      }
    }
    return dst;
  }

  function computeEraLighting(eraId, t = 0) {
    const key = Object.prototype.hasOwnProperty.call(ERA_LIGHTING_PROFILES, eraId) ? eraId : '1000';
    const prof = ERA_LIGHTING_PROFILES[key];
    const time = finiteOr(t, 0.0);
    const hourDrift = Math.sin(time * 0.04) * 0.22;
    const sun = computeSunPosition({
      dayOfYear: prof.dayOfYear,
      hour: prof.baseHour + hourDrift,
      latDeg: prof.latDeg,
      lonDeg: prof.lonDeg,
    });

    const kelvin = prof.kelvin + Math.sin(time * 0.09) * (key === 'ruin' ? 140 : 80);
    activeEraKelvin = kelvin;
    const sunRgb = kelvinToRGB(kelvin);
    const rawSky = computeRayleighMieSky([0.0, 0.72, 0.69], sun.dir, { turbidity: prof.turbidity });
    const rawHoriz = computeRayleighMieSky([0.62, 0.08, 0.78], sun.dir, { turbidity: prof.turbidity });

    const skyRgb = [
      finiteOr(rawSky[0] * (1 - prof.skyMix) + prof.skyFloor[0] * prof.skyMix, prof.skyFloor[0]),
      finiteOr(rawSky[1] * (1 - prof.skyMix) + prof.skyFloor[1] * prof.skyMix, prof.skyFloor[1]),
      finiteOr(rawSky[2] * (1 - prof.skyMix) + prof.skyFloor[2] * prof.skyMix, prof.skyFloor[2]),
    ];
    const horizonRgb = [
      finiteOr(rawHoriz[0] * (1 - prof.skyMix) + prof.horizonTint[0] * prof.skyMix, prof.horizonTint[0]),
      finiteOr(rawHoriz[1] * (1 - prof.skyMix) + prof.horizonTint[1] * prof.skyMix, prof.horizonTint[1]),
      finiteOr(rawHoriz[2] * (1 - prof.skyMix) + prof.horizonTint[2] * prof.skyMix, prof.horizonTint[2]),
    ];
    const exposure = clamp(ev100ToExposure(prof.ev100) * EV100_REF_SCALE, 0.25, 4.0);

    return {
      kelvin,
      sunRgb: [finiteOr(sunRgb[0], 1), finiteOr(sunRgb[1], 1), finiteOr(sunRgb[2], 1)],
      skyRgb,
      horizonRgb,
      sunDir: [finiteOr(sun.dir[0], 0.45), finiteOr(sun.dir[1], 0.6), finiteOr(sun.dir[2], -0.65)],
      exposure,
      fogDensity: prof.fogDensity,
      keyStrength: prof.keyStrength,
      ambientStrength: prof.ambientStrength,
    };
  }

  function evalThinFilmCrystalColor(angleCos, thicknessNm = 420) {
    const rgb = evalThinFilmRGB(angleCos, thicknessNm);
    return [
      finiteOr(rgb[0], 0.5),
      finiteOr(rgb[1], 0.5),
      finiteOr(rgb[2], 0.5),
    ];
  }

  function getRippleSize() {
    return RIPPLE_SIZE;
  }

  function getFxState() {
    return {
      physicsXlActive,
      craftXlActive,
      rippleEnergy,
      bannerCount: BANNER_COUNT,
      nodesPerBanner: NODES_PER_BANNER,
      activeEraKelvin,
      stepCount,
    };
  }

  return {
    initXl,
    stepBanners,
    splatRipple,
    stepRipples,
    packRippleRGBA,
    computeEraLighting,
    evalThinFilmCrystalColor,
    getRippleSize,
    getFxState,
  };
}
