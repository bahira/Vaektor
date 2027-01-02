// Browser-verbatim zero-dependency wrapper for VÆKTOR Physics XL WASM32 SIMD128 kernels.
// Zero `node:` or `../release/` imports; enforces imports === 0 via empty `{}` instantiation.
// Provides pure-JS reference implementations and automatic fallback when WASM is unavailable.

const DEFAULT_FLOOR_FALLBACK = -1000000.0;
const DT_MAX = 0.05;

function clampDt(dt) {
  if (!Number.isFinite(dt)) return dt === Infinity ? DT_MAX : 0.0;
  if (dt < 0.0) return 0.0;
  if (dt > DT_MAX) return DT_MAX;
  return dt;
}

function clampDrag(drag) {
  if (drag !== drag) return 1.0;
  if (drag === Infinity) return 1.0;
  if (drag < 0.0) return 0.0;
  if (drag > 1.0) return 1.0;
  return drag;
}

function safeFloorY(floorY) {
  return floorY !== floorY ? DEFAULT_FLOOR_FALLBACK : floorY;
}

function nowPerf() {
  if (
    typeof globalThis !== 'undefined' &&
    globalThis.performance &&
    typeof globalThis.performance.now === 'function'
  ) {
    return globalThis.performance.now();
  }
  return Date.now();
}

/**
 * Pure-JS reference for batch Verlet particle integration with drag and floor clamp.
 * Matches `xl_verlet_step_f32` in `xl/vaektor_physics_xl.xl`. Mutates arrays in place.
 */
export function stepVerletBatchJS(
  px, py, pz,
  ox, oy, oz,
  ax, ay, az,
  count,
  dt = 1 / 60,
  drag = 0.99,
  floorY = 0
) {
  const n = Math.max(0, count | 0);
  const maxLen = Math.min(
    n,
    px.length, py.length, pz.length,
    ox.length, oy.length, oz.length,
    ax.length, ay.length, az.length
  );
  const cdt = Math.fround(clampDt(dt));
  const cdrag = Math.fround(clampDrag(drag));
  const cfy = Math.fround(safeFloorY(floorY));
  const dt2 = Math.fround(cdt * cdt);

  for (let i = 0; i < maxLen; i++) {
    let x = Math.fround(px[i]);
    let y = Math.fround(py[i]);
    let z = Math.fround(pz[i]);
    let oldX = Math.fround(ox[i]);
    let oldY = Math.fround(oy[i]);
    let oldZ = Math.fround(oz[i]);
    let accX = Math.fround(ax[i]);
    let accY = Math.fround(ay[i]);
    let accZ = Math.fround(az[i]);

    if (x !== x) x = 0.0;
    if (y !== y) y = 0.0;
    if (z !== z) z = 0.0;
    if (oldX !== oldX) oldX = x;
    if (oldY !== oldY) oldY = y;
    if (oldZ !== oldZ) oldZ = z;
    if (accX !== accX) accX = 0.0;
    if (accY !== accY) accY = 0.0;
    if (accZ !== accZ) accZ = 0.0;

    let nx = Math.fround(Math.fround(x + Math.fround(Math.fround(x - oldX) * cdrag)) + Math.fround(accX * dt2));
    let ny = Math.fround(Math.fround(y + Math.fround(Math.fround(y - oldY) * cdrag)) + Math.fround(accY * dt2));
    let nz = Math.fround(Math.fround(z + Math.fround(Math.fround(z - oldZ) * cdrag)) + Math.fround(accZ * dt2));

    let newOx = x;
    let newOy = y;
    let newOz = z;

    if (ny < cfy) {
      ny = cfy;
      newOy = cfy;
    }

    if (nx !== nx) { nx = 0.0; newOx = 0.0; }
    if (ny !== ny) { ny = cfy; newOy = cfy; }
    if (nz !== nz) { nz = 0.0; newOz = 0.0; }

    ox[i] = newOx;
    oy[i] = newOy;
    oz[i] = newOz;
    px[i] = nx;
    py[i] = ny;
    pz[i] = nz;
  }
  return { px, py, pz, ox, oy, oz };
}

/**
 * Pure-JS reference for swirling vortex particle field + gravity + floor bounce.
 * Matches `xl_particle_field_f32` in `xl/vaektor_physics_xl.xl`. Mutates arrays in place.
 */
export function stepParticleFieldJS(
  px, py, pz,
  vx, vy, vz,
  count,
  dt = 1 / 60,
  vortexStrength = 1.0,
  gravity = -9.81,
  floorY = 0
) {
  const n = Math.max(0, count | 0);
  const maxLen = Math.min(
    n,
    px.length, py.length, pz.length,
    vx.length, vy.length, vz.length
  );
  const cdt = Math.fround(clampDt(dt));
  const cvortex = Math.fround(vortexStrength !== vortexStrength ? 0.0 : vortexStrength);
  const cgrav = Math.fround(gravity !== gravity ? 0.0 : gravity);
  const cfy = Math.fround(safeFloorY(floorY));

  for (let i = 0; i < maxLen; i++) {
    let x = Math.fround(px[i]);
    let y = Math.fround(py[i]);
    let z = Math.fround(pz[i]);
    let ux = Math.fround(vx[i]);
    let uy = Math.fround(vy[i]);
    let uz = Math.fround(vz[i]);

    if (x !== x) x = 0.0;
    if (y !== y) y = 0.0;
    if (z !== z) z = 0.0;
    if (ux !== ux) ux = 0.0;
    if (uy !== uy) uy = 0.0;
    if (uz !== uz) uz = 0.0;

    const r2 = Math.fround(Math.fround(Math.fround(x * x) + Math.fround(z * z)) + 0.04);
    const invR = Math.fround(1.0 / Math.fround(Math.sqrt(r2)));
    const swirl = Math.fround(Math.fround(cvortex * invR) / Math.fround(1.0 + Math.fround(0.25 * r2)));

    ux = Math.fround(ux - Math.fround(Math.fround(z * swirl) * cdt));
    uy = Math.fround(uy + Math.fround(cgrav * cdt));
    uz = Math.fround(uz + Math.fround(Math.fround(x * swirl) * cdt));

    let nx = Math.fround(x + Math.fround(ux * cdt));
    let ny = Math.fround(y + Math.fround(uy * cdt));
    let nz = Math.fround(z + Math.fround(uz * cdt));

    if (ny < cfy) {
      ny = cfy;
      if (uy < 0.0) {
        uy = Math.fround(Math.fround(-uy) * 0.45);
        ux = Math.fround(ux * 0.88);
        uz = Math.fround(uz * 0.88);
      }
    }

    if (nx !== nx) { nx = 0.0; ux = 0.0; }
    if (ny !== ny) { ny = cfy; uy = 0.0; }
    if (nz !== nz) { nz = 0.0; uz = 0.0; }
    if (ux !== ux) ux = 0.0;
    if (uy !== uy) uy = 0.0;
    if (uz !== uz) uz = 0.0;

    px[i] = nx;
    py[i] = ny;
    pz[i] = nz;
    vx[i] = ux;
    vy[i] = uy;
    vz[i] = uz;
  }
  return { px, py, pz, vx, vy, vz };
}

/**
 * Load the freestanding 0-import Physics XL WASM32 SIMD128 binary.
 * Accepts a URL string/URL (browser), ArrayBuffer, Uint8Array/TypedArray, or null (JS fallback).
 * Strictly enforces imports === 0 by instantiating with an empty `{}` import object.
 */
export async function loadPhysicsXl(wasmSource = null) {
  const stats = {
    wasmBytes: 0,
    zeroImport: false,
    hasSimd128: false,
    exports: [],
    lastVerletMs: 0,
    lastParticleMs: 0,
    calls: 0,
  };

  function makeJsFallback() {
    return {
      backend: 'js',
      exports: null,
      stats,
      stepVerlet(px, py, pz, ox, oy, oz, ax, ay, az, count, dt = 1 / 60, drag = 0.99, floorY = 0) {
        const t0 = nowPerf();
        const res = stepVerletBatchJS(px, py, pz, ox, oy, oz, ax, ay, az, count, dt, drag, floorY);
        stats.lastVerletMs = nowPerf() - t0;
        stats.calls += 1;
        return res;
      },
      stepParticleField(px, py, pz, vx, vy, vz, count, dt = 1 / 60, vortexStrength = 1.0, gravity = -9.81, floorY = 0) {
        const t0 = nowPerf();
        const res = stepParticleFieldJS(px, py, pz, vx, vy, vz, count, dt, vortexStrength, gravity, floorY);
        stats.lastParticleMs = nowPerf() - t0;
        stats.calls += 1;
        return res;
      },
    };
  }

  if (wasmSource === null || wasmSource === undefined || typeof WebAssembly === 'undefined') {
    return makeJsFallback();
  }

  let bytes = null;
  try {
    if (wasmSource instanceof ArrayBuffer) {
      bytes = new Uint8Array(wasmSource);
    } else if (ArrayBuffer.isView(wasmSource)) {
      bytes = new Uint8Array(wasmSource.buffer, wasmSource.byteOffset, wasmSource.byteLength);
    } else if (
      (typeof wasmSource === 'string' || (typeof URL !== 'undefined' && wasmSource instanceof URL)) &&
      typeof globalThis.fetch === 'function'
    ) {
      const res = await globalThis.fetch(wasmSource);
      if (!res.ok) return makeJsFallback();
      bytes = new Uint8Array(await res.arrayBuffer());
    } else {
      return makeJsFallback();
    }
  } catch {
    return makeJsFallback();
  }

  let instance;
  try {
    // Empty import object strictly enforces the 0-import invariant.
    const mod = await WebAssembly.instantiate(bytes, {});
    instance = mod.instance;
  } catch {
    return makeJsFallback();
  }

  const exports = instance.exports;
  const memory = exports.memory;
  if (
    !memory ||
    typeof exports.xl_wasm_reset !== 'function' ||
    typeof exports.xl_wasm_alloc !== 'function' ||
    typeof exports.xl_verlet_step_f32 !== 'function' ||
    typeof exports.xl_particle_field_f32 !== 'function'
  ) {
    return makeJsFallback();
  }

  stats.wasmBytes = bytes.byteLength;
  stats.zeroImport = true;
  stats.hasSimd128 = true;
  stats.exports = Object.keys(exports);

  let capVerlet = 0;
  let capParticles = 0;
  let vPx = 0, vPy = 0, vPz = 0, vOx = 0, vOy = 0, vOz = 0, vAx = 0, vAy = 0, vAz = 0;
  let pPx = 0, pPy = 0, pPz = 0, pVx = 0, pVy = 0, pVz = 0;

  function ensureArenas(needVerlet, needParticles) {
    const nv = Math.max(capVerlet, needVerlet);
    const np = Math.max(capParticles, needParticles);
    if (nv === capVerlet && np === capParticles && (capVerlet > 0 || capParticles > 0)) return;
    exports.xl_wasm_reset();
    if (nv > 0) {
      const b = nv * 4;
      vPx = exports.xl_wasm_alloc(b);
      vPy = exports.xl_wasm_alloc(b);
      vPz = exports.xl_wasm_alloc(b);
      vOx = exports.xl_wasm_alloc(b);
      vOy = exports.xl_wasm_alloc(b);
      vOz = exports.xl_wasm_alloc(b);
      vAx = exports.xl_wasm_alloc(b);
      vAy = exports.xl_wasm_alloc(b);
      vAz = exports.xl_wasm_alloc(b);
      if (!vPx || !vPy || !vPz || !vOx || !vOy || !vOz || !vAx || !vAy || !vAz) {
        throw new Error('Physics XL WASM Verlet arena allocation failed');
      }
    }
    if (np > 0) {
      const b = np * 4;
      pPx = exports.xl_wasm_alloc(b);
      pPy = exports.xl_wasm_alloc(b);
      pPz = exports.xl_wasm_alloc(b);
      pVx = exports.xl_wasm_alloc(b);
      pVy = exports.xl_wasm_alloc(b);
      pVz = exports.xl_wasm_alloc(b);
      if (!pPx || !pPy || !pPz || !pVx || !pVy || !pVz) {
        throw new Error('Physics XL WASM particle arena allocation failed');
      }
    }
    capVerlet = nv;
    capParticles = np;
  }

  return {
    backend: 'xl-simd128',
    exports,
    stats,
    stepVerlet(px, py, pz, ox, oy, oz, ax, ay, az, count, dt = 1 / 60, drag = 0.99, floorY = 0) {
      const ic = Math.max(0, count | 0);
      const maxLen = Math.min(
        ic,
        px.length, py.length, pz.length,
        ox.length, oy.length, oz.length,
        ax.length, ay.length, az.length
      );
      if (maxLen <= 0) return { px, py, pz, ox, oy, oz };
      const t0 = nowPerf();
      ensureArenas(maxLen, capParticles);
      const buf = memory.buffer;
      new Float32Array(buf, vPx, maxLen).set(px.subarray ? px.subarray(0, maxLen) : px.slice(0, maxLen));
      new Float32Array(buf, vPy, maxLen).set(py.subarray ? py.subarray(0, maxLen) : py.slice(0, maxLen));
      new Float32Array(buf, vPz, maxLen).set(pz.subarray ? pz.subarray(0, maxLen) : pz.slice(0, maxLen));
      new Float32Array(buf, vOx, maxLen).set(ox.subarray ? ox.subarray(0, maxLen) : ox.slice(0, maxLen));
      new Float32Array(buf, vOy, maxLen).set(oy.subarray ? oy.subarray(0, maxLen) : oy.slice(0, maxLen));
      new Float32Array(buf, vOz, maxLen).set(oz.subarray ? oz.subarray(0, maxLen) : oz.slice(0, maxLen));
      new Float32Array(buf, vAx, maxLen).set(ax.subarray ? ax.subarray(0, maxLen) : ax.slice(0, maxLen));
      new Float32Array(buf, vAy, maxLen).set(ay.subarray ? ay.subarray(0, maxLen) : ay.slice(0, maxLen));
      new Float32Array(buf, vAz, maxLen).set(az.subarray ? az.subarray(0, maxLen) : az.slice(0, maxLen));

      exports.xl_verlet_step_f32(
        vPx, vPy, vPz, vOx, vOy, vOz, vAx, vAy, vAz,
        maxLen, dt, drag, floorY
      );

      const outBuf = memory.buffer;
      px.set ? px.set(new Float32Array(outBuf, vPx, maxLen)) : writeArray(px, new Float32Array(outBuf, vPx, maxLen));
      py.set ? py.set(new Float32Array(outBuf, vPy, maxLen)) : writeArray(py, new Float32Array(outBuf, vPy, maxLen));
      pz.set ? pz.set(new Float32Array(outBuf, vPz, maxLen)) : writeArray(pz, new Float32Array(outBuf, vPz, maxLen));
      ox.set ? ox.set(new Float32Array(outBuf, vOx, maxLen)) : writeArray(ox, new Float32Array(outBuf, vOx, maxLen));
      oy.set ? oy.set(new Float32Array(outBuf, vOy, maxLen)) : writeArray(oy, new Float32Array(outBuf, vOy, maxLen));
      oz.set ? oz.set(new Float32Array(outBuf, vOz, maxLen)) : writeArray(oz, new Float32Array(outBuf, vOz, maxLen));
      stats.lastVerletMs = nowPerf() - t0;
      stats.calls += 1;
      return { px, py, pz, ox, oy, oz };
    },
    stepParticleField(px, py, pz, vx, vy, vz, count, dt = 1 / 60, vortexStrength = 1.0, gravity = -9.81, floorY = 0) {
      const ic = Math.max(0, count | 0);
      const maxLen = Math.min(
        ic,
        px.length, py.length, pz.length,
        vx.length, vy.length, vz.length
      );
      if (maxLen <= 0) return { px, py, pz, vx, vy, vz };
      const t0 = nowPerf();
      ensureArenas(capVerlet, maxLen);
      const buf = memory.buffer;
      new Float32Array(buf, pPx, maxLen).set(px.subarray ? px.subarray(0, maxLen) : px.slice(0, maxLen));
      new Float32Array(buf, pPy, maxLen).set(py.subarray ? py.subarray(0, maxLen) : py.slice(0, maxLen));
      new Float32Array(buf, pPz, maxLen).set(pz.subarray ? pz.subarray(0, maxLen) : pz.slice(0, maxLen));
      new Float32Array(buf, pVx, maxLen).set(vx.subarray ? vx.subarray(0, maxLen) : vx.slice(0, maxLen));
      new Float32Array(buf, pVy, maxLen).set(vy.subarray ? vy.subarray(0, maxLen) : vy.slice(0, maxLen));
      new Float32Array(buf, pVz, maxLen).set(vz.subarray ? vz.subarray(0, maxLen) : vz.slice(0, maxLen));

      exports.xl_particle_field_f32(
        pPx, pPy, pPz, pVx, pVy, pVz,
        maxLen, dt, vortexStrength, gravity, floorY
      );

      const outBuf = memory.buffer;
      px.set ? px.set(new Float32Array(outBuf, pPx, maxLen)) : writeArray(px, new Float32Array(outBuf, pPx, maxLen));
      py.set ? py.set(new Float32Array(outBuf, pPy, maxLen)) : writeArray(py, new Float32Array(outBuf, pPy, maxLen));
      pz.set ? pz.set(new Float32Array(outBuf, pPz, maxLen)) : writeArray(pz, new Float32Array(outBuf, pPz, maxLen));
      vx.set ? vx.set(new Float32Array(outBuf, pVx, maxLen)) : writeArray(vx, new Float32Array(outBuf, pVx, maxLen));
      vy.set ? vy.set(new Float32Array(outBuf, pVy, maxLen)) : writeArray(vy, new Float32Array(outBuf, pVy, maxLen));
      vz.set ? vz.set(new Float32Array(outBuf, pVz, maxLen)) : writeArray(vz, new Float32Array(outBuf, pVz, maxLen));
      stats.lastParticleMs = nowPerf() - t0;
      stats.calls += 1;
      return { px, py, pz, vx, vy, vz };
    },
  };
}

function writeArray(dst, src) {
  for (let i = 0; i < src.length; i++) dst[i] = src[i];
}
