// Browser-verbatim zero-dependency wrapper for CHRONO AETHER XL WASM32 SIMD128 kernels.
// Zero `node:` or `../release/` imports; enforces imports === 0 via empty `{}` instantiation.
// Provides zero-copy linear-memory views + exact pure-JS fallback when WASM is unavailable.

const INV_2PI = 1 / (Math.PI * 2);
const TWO_PI = Math.PI * 2;
const HALF_PI = Math.PI * 0.5;
const INV_5_8 = 1 / 5.8;
const INV_9_5 = 1 / 9.5;

function polySin(x) {
  const k = Math.floor(x * INV_2PI + 0.5);
  let r = x - k * TWO_PI;
  if (r > HALF_PI) r = Math.PI - r;
  else if (r < -HALF_PI) r = -Math.PI - r;
  const r2 = r * r;
  return r * (1.0 + r2 * (-0.16666667 + r2 * (0.0083333315 - r2 * 0.0001984090)));
}

export function stepChronoSwarmJS(params, out32, n, t, cx, cz, radMul, vortexN) {
  for (let i = 0; i < n; i++) {
    const po = i * 16;
    const baseAng = params[po];
    const rot = t * params[po + 11] + params[po + 12];
    let tx, ty, tz, sc;
    if (i < vortexN) {
      const ang = baseAng + t * params[po + 6];
      const sAng = polySin(ang);
      const cAng = polySin(ang + HALF_PI);
      const sVp = polySin(t * 2.0 + params[po + 8]);
      const rad = params[po + 7] * (0.4 + 0.6 * sVp);
      tx = cAng * rad;
      const yr = params[po + 9] + t * 2.4;
      ty = 0.6 + (yr - Math.floor(yr * INV_5_8) * 5.8);
      tz = -2.2 + sAng * rad;
      sc = params[po + 10];
    } else {
      const ang = baseAng + t * params[po + 1];
      const sAng = polySin(ang);
      const cAng = polySin(ang + HALF_PI);
      const rad = params[po + 2] * radMul;
      tx = cx + cAng * rad;
      const yr = params[po + 3] + t * params[po + 4];
      ty = (yr - Math.floor(yr * INV_9_5) * 9.5) + 0.4;
      tz = cz + sAng * rad;
      sc = params[po + 5];
    }
    const wx = rot * 0.35;
    const wy = rot;
    const wz = 0.2;
    const th2 = wx * wx + wy * wy + wz * wz;
    let halfS, qw;
    if (th2 < 0.01) {
      const th4 = th2 * th2;
      halfS = 0.5 - th2 * 0.0208333333 + th4 * 0.00026041667;
      qw = 1.0 - th2 * 0.125 + th4 * 0.0026041667;
    } else {
      const th = Math.sqrt(th2);
      const half = 0.5 * th;
      halfS = Math.sin(half) / th;
      qw = Math.cos(half);
    }
    const oo = i * 8;
    out32[oo] = wx * halfS;
    out32[oo + 1] = wy * halfS;
    out32[oo + 2] = wz * halfS;
    out32[oo + 3] = qw;
    out32[oo + 4] = tx;
    out32[oo + 5] = ty;
    out32[oo + 6] = tz;
    out32[oo + 7] = sc;
  }
  return out32.subarray(0, n * 8);
}

export function stepChronoDebrisJS(state, out32, n, dt, gravity, bounce, damp) {
  const hdt = 0.5 * dt;
  for (let i = 0; i < n; i++) {
    const so = i * 16;
    const life = state[so + 14] - dt;
    const oo = i * 8;
    if (life <= 0.0) {
      state[so + 14] = 0.0;
      out32[oo] = 0; out32[oo + 1] = 0; out32[oo + 2] = 0; out32[oo + 3] = 1;
      out32[oo + 4] = 0; out32[oo + 5] = -999; out32[oo + 6] = 0; out32[oo + 7] = 0;
    } else {
      let x = state[so], y = state[so + 1], z = state[so + 2];
      let vx = state[so + 3], vy = state[so + 4] - gravity * dt, vz = state[so + 5];
      let wx = state[so + 6], wy = state[so + 7], wz = state[so + 8];
      const qx = state[so + 9], qy = state[so + 10], qz = state[so + 11], qw = state[so + 12];
      const sc = state[so + 13];
      x += vx * dt;
      y += vy * dt;
      z += vz * dt;
      if (y < 0.16) {
        y = 0.16;
        vy = -vy * bounce;
        if (vy < 0.25 && vy > -0.25) vy = 0;
        vx *= damp; vz *= damp;
        wx *= 0.72; wy *= 0.72; wz *= 0.72;
      }
      let nqx = qx + hdt * (wx * qw + wy * qz - wz * qy);
      let nqy = qy + hdt * (wy * qw + wz * qx - wx * qz);
      let nqz = qz + hdt * (wz * qw + wx * qy - wy * qx);
      let nqw = qw + hdt * (-wx * qx - wy * qy - wz * qz);
      const qlen2 = nqx * nqx + nqy * nqy + nqz * nqz + nqw * nqw;
      if (qlen2 > 1e-6) {
        const invq = 1 / Math.sqrt(qlen2);
        nqx *= invq; nqy *= invq; nqz *= invq; nqw *= invq;
      } else {
        nqx = 0; nqy = 0; nqz = 0; nqw = 1;
      }
      state[so] = x; state[so + 1] = y; state[so + 2] = z;
      state[so + 3] = vx; state[so + 4] = vy; state[so + 5] = vz;
      state[so + 6] = wx; state[so + 7] = wy; state[so + 8] = wz;
      state[so + 9] = nqx; state[so + 10] = nqy; state[so + 11] = nqz; state[so + 12] = nqw;
      state[so + 14] = life;
      const fade = life < 0.7 ? life * 1.4285714 : 1.0;
      out32[oo] = nqx; out32[oo + 1] = nqy; out32[oo + 2] = nqz; out32[oo + 3] = nqw;
      out32[oo + 4] = x; out32[oo + 5] = y; out32[oo + 6] = z; out32[oo + 7] = sc * fade;
    }
  }
  return out32.subarray(0, n * 8);
}

/**
 * Load the freestanding 0-import CHRONO AETHER XL WASM32 SIMD128 binary.
 * Allocates both swarm & 6-DOF debris arenas together inside WASM linear memory.
 */
export async function loadChronoXl(wasmSource = './vaektor-chrono-xl.wasm') {
  let bytes;
  if (typeof wasmSource === 'string' || (typeof URL !== 'undefined' && wasmSource instanceof URL)) {
    const res = await fetch(wasmSource);
    if (!res.ok) throw new Error(`Failed to fetch Chrono XL WASM: HTTP ${res.status}`);
    bytes = new Uint8Array(await res.arrayBuffer());
  } else if (wasmSource instanceof ArrayBuffer) {
    bytes = new Uint8Array(wasmSource);
  } else if (ArrayBuffer.isView(wasmSource)) {
    bytes = new Uint8Array(wasmSource.buffer, wasmSource.byteOffset, wasmSource.byteLength);
  } else {
    throw new TypeError('loadChronoXl expects a URL, ArrayBuffer, or TypedArray');
  }

  // Empty import object strictly enforces the zero-import invariant at runtime.
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const exports = instance.exports;
  const memory = exports.memory;
  if (
    !memory ||
    typeof exports.xl_chrono_step_swarm_f32 !== 'function' ||
    typeof exports.xl_chrono_step_debris_f32 !== 'function'
  ) {
    throw new Error('Chrono XL WASM missing required exports');
  }

  function createArenas(maxSwarm = 2048, maxDebris = 256) {
    exports.xl_wasm_reset();
    const swParamsPtr = exports.xl_wasm_alloc(maxSwarm * 16 * 4);
    const swOutPtr = exports.xl_wasm_alloc(maxSwarm * 8 * 4);
    const dbStatePtr = exports.xl_wasm_alloc(maxDebris * 16 * 4);
    const dbOutPtr = exports.xl_wasm_alloc(maxDebris * 8 * 4);
    if (!swParamsPtr || !swOutPtr || !dbStatePtr || !dbOutPtr) {
      throw new Error('Chrono XL WASM linear-memory allocation failed');
    }

    let lastBuf = null;
    let swParams = null;
    let swOut = null;
    let dbState = null;
    let dbOut = null;

    function syncViews() {
      if (memory.buffer !== lastBuf) {
        lastBuf = memory.buffer;
        swParams = new Float32Array(lastBuf, swParamsPtr, maxSwarm * 16);
        swOut = new Float32Array(lastBuf, swOutPtr, maxSwarm * 8);
        dbState = new Float32Array(lastBuf, dbStatePtr, maxDebris * 16);
        dbOut = new Float32Array(lastBuf, dbOutPtr, maxDebris * 8);
      }
    }
    syncViews();

    return {
      maxSwarm,
      maxDebris,
      get swarmParams() { syncViews(); return swParams; },
      get swarmOut() { syncViews(); return swOut; },
      get debrisState() { syncViews(); return dbState; },
      get debrisOut() { syncViews(); return dbOut; },
      stepSwarm(n, t, cx, cz, radMul, vortexN) {
        const count = Math.max(0, Math.min(maxSwarm, n | 0));
        exports.xl_chrono_step_swarm_f32(
          swParamsPtr, swOutPtr, count, count * 16, count * 8,
          t, cx, cz, radMul, vortexN | 0,
        );
        syncViews();
        return swOut.subarray(0, count * 8);
      },
      stepDebris(n, dt, gravity = 19.0, bounce = 0.42, damp = 0.78) {
        const count = Math.max(0, Math.min(maxDebris, n | 0));
        exports.xl_chrono_step_debris_f32(
          dbStatePtr, dbOutPtr, count, count * 16, count * 8,
          dt, gravity, bounce, damp,
        );
        syncViews();
        return dbOut.subarray(0, count * 8);
      },
    };
  }

  return {
    wasmBytes: bytes.byteLength,
    zeroImport: true,
    hasSimd128: true,
    memory,
    exports,
    createArenas,
  };
}
