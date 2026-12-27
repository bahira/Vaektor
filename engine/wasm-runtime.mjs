// Universal zero-import loader for release/vaektor.wasm (Node + Browser).
// Exposes scalar FP64 SE(3) kernels and zero-allocation typed-array batches.

const SCALAR_IN_BYTES = 131072; // safely above WASM stack [1024, 66560)
const SCALAR_OUT_BYTES = 131072 + 64;
const SCALAR_JAC_BYTES = 131072 + 128;
const BATCH_BASE_BYTES = 131072 + 512;

const isNode = typeof process !== 'undefined' && Boolean(process.versions?.node);

async function readWasmBytes(source) {
  if (source instanceof Uint8Array) return source;
  if (source instanceof ArrayBuffer) return new Uint8Array(source);
  const url = source instanceof URL ? source : new URL(source ?? '../release/vaektor.wasm', import.meta.url);
  if (url.protocol === 'file:' && isNode) {
    const fs = await import('node:fs/promises');
    const buf = await fs.readFile(url);
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  if (typeof source === 'string' && !/^https?:|^file:|^data:/.test(source) && isNode) {
    const fs = await import('node:fs/promises');
    const buf = await fs.readFile(source);
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch vaektor.wasm: HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

async function computeSha256(bytes) {
  if (isNode) {
    const crypto = await import('node:crypto');
    return crypto.createHash('sha256').update(bytes).digest('hex');
  }
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return null;
}

function checkLen(arr, expected, label) {
  if (!arr || arr.length < expected) {
    throw new RangeError(`${label}: expected at least ${expected} numbers`);
  }
}

export async function loadVaektorWasm(source) {
  const bytes = await readWasmBytes(source);
  const mod = await WebAssembly.compile(bytes);
  const imports = WebAssembly.Module.imports(mod);
  if (imports.length !== 0) {
    throw new Error(`vaektor.wasm must be zero-import, found ${imports.length} imports`);
  }
  const inst = await WebAssembly.instantiate(mod, {});
  const exports = inst.exports;
  const wasmSha256 = await computeSha256(bytes);
  const mem = () => new Float64Array(exports.memory.buffer);

  function exp(twist) {
    checkLen(twist, 6, 'twist');
    const f64 = mem();
    const o = SCALAR_IN_BYTES / 8;
    for (let i = 0; i < 6; i++) {
      const v = twist[i];
      if (!Number.isFinite(v)) throw new RangeError(`Nonfinite twist[${i}]`);
      f64[o + i] = v;
    }
    const rc = exports.vaektor_se3_exp(SCALAR_IN_BYTES, SCALAR_OUT_BYTES);
    if (rc !== 0) throw new RangeError(`vaektor_se3_exp failed (rc=${rc})`);
    const p = SCALAR_OUT_BYTES / 8;
    return Float64Array.from([
      f64[p], f64[p + 1], f64[p + 2], f64[p + 3], f64[p + 4], f64[p + 5], f64[p + 6],
    ]);
  }

  function log(pose) {
    checkLen(pose, 7, 'pose');
    const f64 = mem();
    const o = SCALAR_IN_BYTES / 8;
    for (let i = 0; i < 7; i++) {
      const v = pose[i];
      if (!Number.isFinite(v)) throw new RangeError(`Nonfinite pose[${i}]`);
      f64[o + i] = v;
    }
    const rc = exports.vaektor_se3_log(SCALAR_IN_BYTES, SCALAR_OUT_BYTES);
    if (rc !== 0) throw new RangeError(`vaektor_se3_log failed (rc=${rc})`);
    const p = SCALAR_OUT_BYTES / 8;
    return Float64Array.from([
      f64[p], f64[p + 1], f64[p + 2], f64[p + 3], f64[p + 4], f64[p + 5],
    ]);
  }

  function jacobian(twist) {
    checkLen(twist, 6, 'twist');
    const f64 = mem();
    const o = SCALAR_IN_BYTES / 8;
    for (let i = 0; i < 6; i++) {
      const v = twist[i];
      if (!Number.isFinite(v)) throw new RangeError(`Nonfinite twist[${i}]`);
      f64[o + i] = v;
    }
    const rc = exports.vaektor_se3_jacobian(SCALAR_IN_BYTES, SCALAR_JAC_BYTES);
    if (rc !== 0) throw new RangeError(`vaektor_se3_jacobian failed (rc=${rc})`);
    const p = SCALAR_JAC_BYTES / 8;
    return f64.slice(p, p + 36);
  }

  function jacobianInverse(twist) {
    checkLen(twist, 6, 'twist');
    const f64 = mem();
    const o = SCALAR_IN_BYTES / 8;
    for (let i = 0; i < 6; i++) {
      const v = twist[i];
      if (!Number.isFinite(v)) throw new RangeError(`Nonfinite twist[${i}]`);
      f64[o + i] = v;
    }
    const rc = exports.vaektor_se3_jacobian_inv(SCALAR_IN_BYTES, SCALAR_JAC_BYTES);
    if (rc !== 0) throw new RangeError(`vaektor_se3_jacobian_inv failed (rc=${rc})`);
    const p = SCALAR_JAC_BYTES / 8;
    return f64.slice(p, p + 36);
  }

  function createBatch(maxCount = 256) {
    if (!Number.isSafeInteger(maxCount) || maxCount < 1) {
      throw new RangeError('maxCount must be a positive integer');
    }
    const slotBytes = maxCount * 7 * 8;
    const inBytes = BATCH_BASE_BYTES;
    const outBytes = inBytes + slotBytes;
    const required = outBytes + slotBytes;
    if (exports.memory.buffer.byteLength < required) {
      throw new RangeError(`Batch size ${maxCount} exceeds WASM memory (${exports.memory.buffer.byteLength} B < ${required} B)`);
    }
    const twists = new Float64Array(exports.memory.buffer, inBytes, maxCount * 6);
    const poses = new Float64Array(exports.memory.buffer, outBytes, maxCount * 7);
    const logIn = new Float64Array(exports.memory.buffer, inBytes, maxCount * 7);
    const logOut = new Float64Array(exports.memory.buffer, outBytes, maxCount * 6);

    return {
      maxCount,
      twists,
      poses,
      logIn,
      logOut,
      expBatch(count) {
        if (!Number.isSafeInteger(count) || count < 0 || count > maxCount) {
          throw new RangeError(`Invalid batch count ${count} (max ${maxCount})`);
        }
        if (count === 0) return 0;
        const rc = exports.vaektor_se3_exp_batch(inBytes, outBytes, count);
        if (rc !== 0) throw new RangeError(`vaektor_se3_exp_batch failed (rc=${rc})`);
        return 0;
      },
      logBatch(count) {
        if (!Number.isSafeInteger(count) || count < 0 || count > maxCount) {
          throw new RangeError(`Invalid batch count ${count} (max ${maxCount})`);
        }
        if (count === 0) return 0;
        const rc = exports.vaektor_se3_log_batch(inBytes, outBytes, count);
        if (rc !== 0) throw new RangeError(`vaektor_se3_log_batch failed (rc=${rc})`);
        return 0;
      },
    };
  }

  return {
    backend: 'wasm',
    wasmBytes: bytes.byteLength,
    wasmMemoryBytes: exports.memory.buffer.byteLength,
    wasmSha256,
    zeroImport: true,
    exports,
    exp,
    log,
    jacobian,
    jacobianInverse,
    createBatch,
  };
}
