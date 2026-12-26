// VAEKTOR SE(3) browser bridge.
// Loads the freestanding zero-import release/vaektor.wasm (Float64 exp/log)
// and exposes a tiny synchronous API for Three.js pose generation.
// If WebAssembly is unavailable, falls back to the checked JS kernel.

const IN_BYTES = 131072;          // above the WASM stack [1024, 66560)
const OUT_BYTES = 131072 + 64;
const LOG_OUT_BYTES = 131072 + 128;

function expJS(rho, phi) {
  const [rx, ry, rz] = rho;
  const [x, y, z] = phi;
  const theta = Math.hypot(x, y, z);
  const s = theta * theta;
  let B, C, k, ch;
  if (theta < 1e-4) {
    B = 0.5 - s / 24 + s * s / 720;
    C = 1 / 6 - s / 120 + s * s / 5040;
    k = 0.5 - s / 48 + s * s / 3840;
    ch = 1 - 0.125 * s;
  } else {
    const half = 0.5 * theta;
    const sh = Math.sin(half);
    ch = Math.cos(half);
    B = (2 * sh * sh) / s;
    C = (theta - 2 * sh * ch) / (s * theta);
    k = sh / theta;
  }
  const ax = y * rz - z * ry;
  const ay = z * rx - x * rz;
  const az = x * ry - y * rx;
  const bx = y * az - z * ay;
  const by = z * ax - x * az;
  const bz = x * ay - y * ax;
  return [
    ch, x * k, y * k, z * k,
    rx + B * ax + C * bx, ry + B * ay + C * by, rz + B * az + C * bz,
  ];
}

function logJS(pose) {
  const [qw, qx, qy, qz, tx, ty, tz] = pose;
  const mag = Math.max(Math.abs(qw), Math.abs(qx), Math.abs(qy), Math.abs(qz));
  if (!(mag > 0)) throw new RangeError('zero quaternion');
  let w = qw / mag, x = qx / mag, y = qy / mag, z = qz / mag;
  const n = Math.hypot(w, x, y, z);
  if (!(n > 0)) throw new RangeError('zero quaternion');
  w /= n; x /= n; y /= n; z /= n;
  // Canonical half-turn sign matching release/vaektor.c and vaektor_noalloc.cjs
  if (w < 0 || (w === 0 && (x < 0 || (x === 0 && (y < 0 || (y === 0 && z < 0)))))) {
    w = -w; x = -x; y = -y; z = -z;
  }
  const v = Math.hypot(x, y, z);
  const theta = 2 * Math.atan2(v, w);
  const s = theta * theta;
  const f = v < 1e-8 ? 2 : theta / v;
  const px = x * f, py = y * f, pz = z * f;
  const D = theta < 1e-2 ? 1 / 12 + s / 720 + s * s / 30240 : (1 - 0.5 * f * w) / s;
  const ax = py * tz - pz * ty;
  const ay = pz * tx - px * tz;
  const az = px * ty - py * tx;
  const bx = py * az - pz * ay;
  const by = pz * ax - px * az;
  const bz = px * ay - py * ax;
  return [tx - 0.5 * ax + D * bx, ty - 0.5 * ay + D * by, tz - 0.5 * az + D * bz, px, py, pz];
}

export async function createVaektor(wasmUrl = './vaektor.wasm') {
  let backend = 'wasm';
  let exp = expJS;
  let log = logJS;
  let wasmExports = null;
  let mem = null;

  try {
    const res = await fetch(wasmUrl, { cache: 'no-store' });
    if (!res.ok) throw new Error(`vaektor.wasm HTTP ${res.status}`);
    const bytes = await res.arrayBuffer();
    const mod = await WebAssembly.compile(bytes);
    if (WebAssembly.Module.imports(mod).length !== 0) throw new Error('vaektor.wasm must be zero-import');
    const inst = await WebAssembly.instantiate(mod, {});
    wasmExports = inst.exports;
    mem = new Float64Array(wasmExports.memory.buffer);
    exp = (rho, phi) => {
      const o = IN_BYTES / 8;
      mem[o] = rho[0]; mem[o + 1] = rho[1]; mem[o + 2] = rho[2];
      mem[o + 3] = phi[0]; mem[o + 4] = phi[1]; mem[o + 5] = phi[2];
      const rc = wasmExports.vaektor_se3_exp(IN_BYTES, OUT_BYTES);
      if (rc !== 0) return null;
      const p = OUT_BYTES / 8;
      return [mem[p], mem[p + 1], mem[p + 2], mem[p + 3], mem[p + 4], mem[p + 5], mem[p + 6]];
    };
    log = (pose) => {
      const o = IN_BYTES / 8;
      for (let i = 0; i < 7; i++) mem[o + i] = pose[i];
      const rc = wasmExports.vaektor_se3_log(IN_BYTES, LOG_OUT_BYTES);
      if (rc !== 0) return null;
      const p = LOG_OUT_BYTES / 8;
      return [mem[p], mem[p + 1], mem[p + 2], mem[p + 3], mem[p + 4], mem[p + 5]];
    };
  } catch (err) {
    backend = 'js-fallback';
    console.warn('[vaektor] WASM unavailable, using JS fallback:', err.message);
  }

  const state = { backend, calls: 0, exp, log };
  return state;
}

export function quatToTwist(q) {
  // Three.js Quaternion -> shortest-arc SE(3) rotation vector phi (axis * angle).
  const mag = Math.max(Math.abs(q.w), Math.abs(q.x), Math.abs(q.y), Math.abs(q.z));
  if (!(mag > 0)) return [0, 0, 0];
  let w = q.w / mag, x = q.x / mag, y = q.y / mag, z = q.z / mag;
  const n = Math.hypot(w, x, y, z);
  w /= n; x /= n; y /= n; z /= n;
  if (w < 0) { w = -w; x = -x; y = -y; z = -z; }
  const v = Math.hypot(x, y, z);
  if (v < 1e-12) return [0, 0, 0];
  const angle = 2 * Math.atan2(v, w);
  const k = angle / v;
  return [x * k, y * k, z * k];
}
