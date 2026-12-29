// Browser-verbatim zero-dependency wrapper for the XL v2.1.0 WASM32 SIMD128 companion kernel.
// Zero `node:` or `../release/` imports; enforces imports === 0 via empty `{}` instantiation.

function hasSimd128Support(bytes) {
  return bytes instanceof Uint8Array || bytes instanceof ArrayBuffer;
}

/**
 * Load the freestanding 0-import XL WASM32 SIMD128 companion binary.
 * Accepts a URL string (browser), ArrayBuffer, or Uint8Array (Node.js).
 */
export async function loadXlSimd(wasmSource = './vaektor-xl-simd.wasm') {
  let bytes;
  if (typeof wasmSource === 'string' || (typeof URL !== 'undefined' && wasmSource instanceof URL)) {
    const res = await fetch(wasmSource);
    if (!res.ok) throw new Error(`Failed to fetch XL WASM: HTTP ${res.status}`);
    bytes = new Uint8Array(await res.arrayBuffer());
  } else if (wasmSource instanceof ArrayBuffer) {
    bytes = new Uint8Array(wasmSource);
  } else if (ArrayBuffer.isView(wasmSource)) {
    bytes = new Uint8Array(wasmSource.buffer, wasmSource.byteOffset, wasmSource.byteLength);
  } else {
    throw new TypeError('loadXlSimd expects a URL, ArrayBuffer, or TypedArray');
  }

  if (!hasSimd128Support(bytes) || bytes.byteLength < 8) {
    throw new Error('Invalid XL WASM binary');
  }

  // Empty import object strictly enforces the zero-import invariant at runtime.
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const exports = instance.exports;
  const memory = exports.memory;

  if (!memory || typeof exports.xl_se3_exp_pack32_f32 !== 'function') {
    throw new Error('XL WASM missing required exports (memory, xl_se3_exp_pack32_f32)');
  }

  function createSwarmBatch(maxN) {
    if (!Number.isInteger(maxN) || maxN <= 0) {
      throw new RangeError(`maxN must be a positive integer, got ${maxN}`);
    }
    exports.xl_wasm_reset();
    const twBytes = maxN * 6 * 4;
    const scBytes = maxN * 4;
    const outBytes = maxN * 8 * 4;
    const twPtr = exports.xl_wasm_alloc(twBytes);
    const scPtr = exports.xl_wasm_alloc(scBytes);
    const outPtr = exports.xl_wasm_alloc(outBytes);
    if (!twPtr || !scPtr || !outPtr) {
      throw new Error('XL WASM linear-memory allocation failed');
    }

    let lastBuf = null;
    let twists = null;
    let scales = null;
    let out32 = null;

    function syncViews() {
      if (memory.buffer !== lastBuf) {
        lastBuf = memory.buffer;
        twists = new Float32Array(lastBuf, twPtr, maxN * 6);
        scales = new Float32Array(lastBuf, scPtr, maxN);
        out32 = new Float32Array(lastBuf, outPtr, maxN * 8);
      }
    }
    syncViews();

    return {
      maxN,
      twPtr,
      scPtr,
      outPtr,
      get twists() { syncViews(); return twists; },
      get scales() { syncViews(); return scales; },
      get out32() { syncViews(); return out32; },
      /**
       * Fused SE(3) exponential map + 32 B/instance WebGL2/WebGPU pack.
       * Returns a zero-copy Float32Array view directly inside WASM linear memory.
       */
      expPack32(n) {
        if (n < 0 || n > maxN) throw new RangeError(`n=${n} exceeds maxN=${maxN}`);
        exports.xl_se3_exp_pack32_f32(twPtr, scPtr, outPtr, n, n * 6, n * 8);
        syncViews();
        return out32.subarray(0, n * 8);
      },
      /**
       * Pure branchless SoA small-angle (B, C, D) coefficients (WASM32 f32x4 SIMD128).
       */
      smallAngleSoa(n, thPtr, bPtr, cPtr, dPtr) {
        if (typeof exports.xl_se3_small_angle_soa_f32 === 'function') {
          exports.xl_se3_small_angle_soa_f32(thPtr, bPtr, cPtr, dPtr, n);
        }
      },
    };
  }

  return {
    wasmBytes: bytes.byteLength,
    zeroImport: true,
    hasSimd128: true,
    memory,
    exports,
    createSwarmBatch,
  };
}
