// VAEKTOR SE(3) browser bridge.
// Loads the freestanding zero-import release/vaektor.wasm (Float64 exp/log)
// and exposes a tiny synchronous API for Three.js pose generation.
// If WebAssembly is unavailable, falls back to the checked JS kernel.

const IN_BYTES = 131072;          // above the WASM stack [1024, 66560)
const OUT_BYTES = 131072 + 64;
const LOG_OUT_BYTES = 131072 + 128;
const JAC_OUT_BYTES = 131072 + 256; // 36 * 8 = 288 B -> [131328, 131616)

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

function mul3(a, b, out) {
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      out[3 * i + j] = a[3 * i] * b[j] + a[3 * i + 1] * b[3 + j] + a[3 * i + 2] * b[6 + j];
    }
  }
  return out;
}

function jacBlocksJS(p0, p1, p2, r0, r1, r2) {
  const th = Math.hypot(Math.hypot(p0, p1), p2), s = th * th;
  let B, c, e, d, f, g;
  if (th < 0.1) {
    const s2 = s * s, s3 = s2 * s, s4 = s2 * s2;
    B = 0.5 - s / 24 + s2 / 720 - s3 / 40320 + s4 / 3628800;
    c = 1 / 6 - s / 120 + s2 / 5040 - s3 / 362880 + s4 / 39916800;
    e = 1 / 24 - s / 720 + s2 / 40320 - s3 / 3628800 + s4 / 479001600;
    d = 1 / 24 - s / 360 + s2 / 13440 - s3 / 907200 + s4 / 95800320;
    f = 1 / 120 - s / 2520 + s2 / 120960 - s3 / 9979200 + s4 / 1245404160;
    g = 1 / 720 - s / 20160 + s2 / 1209600 - s3 / 119750400 + s4 / 17435658240;
  } else {
    const half = 0.5 * th, sh = Math.sin(half), ch = Math.cos(half);
    const cs = 1 - 2 * sh * sh, sn = 2 * sh * ch;
    B = (2 * sh * sh) / s;
    c = (th - sn) / (s * th);
    e = (s / 2 - 2 * sh * sh) / (s * s);
    d = (2 * sh * sh - 0.5 * th * sn) / (s * s);
    f = (th * cs + 2 * th - 3 * sn) / (2 * s * s * th);
    g = (s + th * sn - 8 * sh * sh) / (2 * s * s * s);
  }
  const A = [0, -p2, p1, p2, 0, -p0, -p1, p0, 0];
  const C = [0, -r2, r1, r2, 0, -r0, -r1, r0, 0];
  const dot = p0 * r0 + p1 * r1 + p2 * r2;
  const wx = -s * r0 - dot * p0, wy = -s * r1 - dot * p1, wz = -s * r2 - dot * p2;
  const H = [0, -wz, wy, wz, 0, -wx, -wy, wx, 0];
  const p = [p0, p1, p2], r = [r0, r1, r2];
  const inv = 0.5 - g * s * s, eQ = e - g * s;
  const J3 = new Float64Array(9), Q = new Float64Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const o = 3 * i + j, di = i === j ? 1 : 0, pp = p[i] * p[j], pr = p[i] * r[j] + r[i] * p[j];
    J3[o] = di + B * A[o] + c * (pp - s * di);
    Q[o] = inv * C[o] + c * (pr - 2 * dot * di) + eQ * H[o] - d * dot * A[o] - 2 * f * dot * (pp - s * di);
  }
  return { J3, Q, th, s, p, A };
}

function jacJS(rho, phi, out) {
  const res = out || new Float64Array(36);
  const { J3, Q } = jacBlocksJS(phi[0], phi[1], phi[2], rho[0], rho[1], rho[2]);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    res[r * 6 + c] = J3[3 * r + c];
    res[r * 6 + 3 + c] = Q[3 * r + c];
    res[(r + 3) * 6 + c] = 0;
    res[(r + 3) * 6 + 3 + c] = J3[3 * r + c];
  }
  return res;
}

function jacInvJS(rho, phi, out) {
  const res = out || new Float64Array(36);
  const { Q, th, s, p, A } = jacBlocksJS(phi[0], phi[1], phi[2], rho[0], rho[1], rho[2]);
  let D;
  if (th < 0.1) {
    D = 1 / 12 + s / 720 + (s * s) / 30240 + (s * s * s) / 1209600 + (s * s * s * s) / 47900160;
  } else {
    const half = 0.5 * th, sh = Math.sin(half), ch = Math.cos(half);
    if (Math.abs(sh) < 1e-12) return null;
    D = (1 - (half * ch) / sh) / s;
  }
  const Ji = new Float64Array(9);
  for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
    const di = a === b ? 1 : 0;
    Ji[3 * a + b] = di - 0.5 * A[3 * a + b] + D * (p[a] * p[b] - s * di);
  }
  const tmp = mul3(Ji, Q, new Float64Array(9));
  const T = mul3(tmp, Ji, new Float64Array(9));
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    res[r * 6 + c] = Ji[3 * r + c];
    res[r * 6 + 3 + c] = -T[3 * r + c];
    res[(r + 3) * 6 + c] = 0;
    res[(r + 3) * 6 + 3 + c] = Ji[3 * r + c];
  }
  return res;
}

export async function createVaektor(wasmUrl = './vaektor.wasm') {
  let backend = 'wasm';
  let exp = expJS;
  let log = logJS;
  let jacobian = jacJS;
  let jacobianInverse = jacInvJS;
  let wasmExports = null;
  let wasmBytes = 0;
  let zeroImport = false;
  let mem = null;

  try {
    const res = await fetch(wasmUrl, { cache: 'no-store' });
    if (!res.ok) throw new Error(`vaektor.wasm HTTP ${res.status}`);
    const bytes = await res.arrayBuffer();
    wasmBytes = bytes.byteLength;
    const mod = await WebAssembly.compile(bytes);
    zeroImport = WebAssembly.Module.imports(mod).length === 0;
    if (!zeroImport) throw new Error('vaektor.wasm must be zero-import');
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
    jacobian = (rho, phi, out) => {
      const o = IN_BYTES / 8;
      mem[o] = rho[0]; mem[o + 1] = rho[1]; mem[o + 2] = rho[2];
      mem[o + 3] = phi[0]; mem[o + 4] = phi[1]; mem[o + 5] = phi[2];
      const rc = wasmExports.vaektor_se3_jacobian(IN_BYTES, JAC_OUT_BYTES);
      if (rc !== 0) return null;
      const dst = out || new Float64Array(36);
      const p = JAC_OUT_BYTES / 8;
      for (let i = 0; i < 36; i++) dst[i] = mem[p + i];
      return dst;
    };
    jacobianInverse = (rho, phi, out) => {
      const o = IN_BYTES / 8;
      mem[o] = rho[0]; mem[o + 1] = rho[1]; mem[o + 2] = rho[2];
      mem[o + 3] = phi[0]; mem[o + 4] = phi[1]; mem[o + 5] = phi[2];
      const rc = wasmExports.vaektor_se3_jacobian_inv(IN_BYTES, JAC_OUT_BYTES);
      if (rc !== 0) return null;
      const dst = out || new Float64Array(36);
      const p = JAC_OUT_BYTES / 8;
      for (let i = 0; i < 36; i++) dst[i] = mem[p + i];
      return dst;
    };
  } catch (err) {
    backend = 'js-fallback';
    console.warn('[vaektor] WASM unavailable, using JS fallback:', err.message);
  }

  let nextBatchBytes = IN_BYTES + 1024; // safely past scalar scratch [131072, 131616)

  const createBatch = (maxCount = 64) => {
    const batchInBytes = (nextBatchBytes + 7) & ~7;
    const twistsLen = maxCount * 6;
    const posesLen = maxCount * 7;
    const batchOutBytes = batchInBytes + twistsLen * 8;
    const requiredBytes = batchOutBytes + posesLen * 8;
    const useWasm = Boolean(
      wasmExports &&
      typeof wasmExports.vaektor_se3_exp_batch === 'function' &&
      wasmExports.memory.buffer.byteLength >= requiredBytes
    );
    if (useWasm) nextBatchBytes = requiredBytes;
    const twists = useWasm
      ? new Float64Array(wasmExports.memory.buffer, batchInBytes, twistsLen)
      : new Float64Array(twistsLen);
    const poses = useWasm
      ? new Float64Array(wasmExports.memory.buffer, batchOutBytes, posesLen)
      : new Float64Array(posesLen);

    const run = (count) => {
      const n = Math.min(Math.max(0, count | 0), maxCount);
      if (n === 0) return 0;
      if (useWasm) {
        const rc = wasmExports.vaektor_se3_exp_batch(batchInBytes, batchOutBytes, n);
        if (rc === 0) {
          state.calls += n;
          return 0;
        }
      }
      for (let i = 0; i < n; i++) {
        const ti = i * 6;
        const pi = i * 7;
        const rx = twists[ti], ry = twists[ti + 1], rz = twists[ti + 2];
        const x = twists[ti + 3], y = twists[ti + 4], z = twists[ti + 5];
        const theta = Math.hypot(x, y, z);
        const s = theta * theta;
        let B, C, k, ch;
        if (theta < 1e-4) {
          B = 0.5 - s / 24 + (s * s) / 720;
          C = 1 / 6 - s / 120 + (s * s) / 5040;
          k = 0.5 - s / 48 + (s * s) / 3840;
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
        poses[pi] = ch;
        poses[pi + 1] = x * k;
        poses[pi + 2] = y * k;
        poses[pi + 3] = z * k;
        poses[pi + 4] = rx + B * ax + C * bx;
        poses[pi + 5] = ry + B * ay + C * by;
        poses[pi + 6] = rz + B * az + C * bz;
      }
      state.calls += n;
      return 0;
    };

    // Reads poses[0..n*7) and writes twists[0..n*6) with zero extra memory
    const runLog = (count) => {
      const n = Math.min(Math.max(0, count | 0), maxCount);
      if (n === 0) return 0;
      if (useWasm && typeof wasmExports.vaektor_se3_log_batch === 'function') {
        const rc = wasmExports.vaektor_se3_log_batch(batchOutBytes, batchInBytes, n);
        if (rc === 0) {
          state.calls += n;
          return 0;
        }
      }
      for (let i = 0; i < n; i++) {
        const pi = i * 7, ti = i * 6;
        const res = logJS([
          poses[pi], poses[pi + 1], poses[pi + 2], poses[pi + 3],
          poses[pi + 4], poses[pi + 5], poses[pi + 6],
        ]);
        for (let j = 0; j < 6; j++) twists[ti + j] = res[j];
      }
      state.calls += n;
      return 0;
    };

    return { twists, poses, maxCount, useWasm, run, runLog };
  };

  const state = {
    backend,
    wasmBytes,
    zeroImport,
    memoryBytes: wasmExports ? wasmExports.memory.buffer.byteLength : 0,
    calls: 0,
    exp,
    log,
    jacobian,
    jacobianInverse,
    createBatch,
  };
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
