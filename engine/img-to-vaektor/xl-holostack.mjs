// Isomorphic zero-dependency WASM32 SIMD128 accelerator bridge for VÆKTOR HoloStack-3D.
// Compiled from xl/vaektor_holostack.xl -> docs/vaektor-xl-holostack.wasm (6.3 KB / 6,494 B, 0 imports).
// Zero `node:` or `../release/` imports; enforces imports === 0 via empty `{}` instantiation.

const POPCOUNT6 = new Uint8Array(64);
for (let i = 0; i < 64; i++) {
  let c = 0, v = i;
  while (v) { c += v & 1; v >>>= 1; }
  POPCOUNT6[i] = c;
}

const REQUIRED_EXPORTS = [
  'memory',
  'xl_wasm_reset',
  'xl_wasm_alloc',
  'xl_holostack_pbr_maps_u32',
  'xl_holostack_tomo_scan_f32',
  'xl_holostack_tomo_smooth_v_f32',
  'xl_holostack_voxel_fill_u32',
  'xl_holostack_voxel_cull6_u32',
];

function clamp(v, lo, hi) {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : (v > hi ? hi : v);
}

function spanScale(w, h, srcAspect = null) {
  const aspect = Number.isFinite(srcAspect) && srcAspect > 0 ? srcAspect : (w / Math.max(1, h));
  return aspect >= 1
    ? { halfW: 1.0, halfH: 1.0 / aspect }
    : { halfW: aspect, halfH: 1.0 };
}

let activeAccelerator = null;

/**
 * Register or clear the process-wide HoloStack-3D XL accelerator (DIP).
 */
export function setHoloStackAccelerator(accelerator) {
  if (accelerator !== null && accelerator !== undefined && typeof accelerator !== 'object') {
    throw new TypeError('setHoloStackAccelerator expects an accelerator object or null');
  }
  activeAccelerator = accelerator ?? null;
  return activeAccelerator;
}

export function getHoloStackAccelerator() {
  return activeAccelerator;
}

/**
 * Load the freestanding 0-import XL WASM32 SIMD128 HoloStack-3D binary.
 * Accepts a URL string (browser), URL object, ArrayBuffer, or TypedArray (Node.js).
 */
export async function loadHoloStackXl(wasmSource = './vaektor-xl-holostack.wasm') {
  let bytes;
  if (typeof wasmSource === 'string' || (typeof URL !== 'undefined' && wasmSource instanceof URL)) {
    const res = await fetch(wasmSource);
    if (!res.ok) throw new Error(`Failed to fetch HoloStack XL WASM: HTTP ${res.status}`);
    bytes = new Uint8Array(await res.arrayBuffer());
  } else if (wasmSource instanceof ArrayBuffer) {
    bytes = new Uint8Array(wasmSource);
  } else if (ArrayBuffer.isView(wasmSource)) {
    bytes = new Uint8Array(wasmSource.buffer, wasmSource.byteOffset, wasmSource.byteLength);
  } else {
    throw new TypeError('loadHoloStackXl expects a URL, ArrayBuffer, or TypedArray');
  }

  if (bytes.byteLength < 8) {
    throw new Error('Invalid HoloStack XL WASM binary');
  }

  // Empty import object strictly enforces the zero-import invariant at runtime.
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const exports = instance.exports;
  const memory = exports.memory;

  for (const sym of REQUIRED_EXPORTS) {
    if (!exports[sym]) {
      throw new Error(`HoloStack XL WASM missing required export: ${sym}`);
    }
  }

  let capN = 0;
  let capVolN = 0;
  let ptrs = null;
  let lastBuf = null;
  let views = null;

  function syncViews() {
    if (!ptrs) return;
    if (memory.buffer === lastBuf && views) return;
    lastBuf = memory.buffer;
    views = {
      rgbaU32: new Uint32Array(lastBuf, ptrs.rgba, capN),
      maskU32: new Uint32Array(lastBuf, ptrs.mask, capN),
      hmapF32: new Float32Array(lastBuf, ptrs.hmap, capN),
      normU32: new Uint32Array(lastBuf, ptrs.norm, capN),
      normU8: new Uint8Array(lastBuf, ptrs.norm, capN * 4),
      ormU32: new Uint32Array(lastBuf, ptrs.orm, capN),
      ormU8: new Uint8Array(lastBuf, ptrs.orm, capN * 4),
      depthU32: new Uint32Array(lastBuf, ptrs.depth, capN),
      depthU8: new Uint8Array(lastBuf, ptrs.depth, capN * 4),
      zAF32: new Float32Array(lastBuf, ptrs.zA, capN),
      zBF32: new Float32Array(lastBuf, ptrs.zB, capN),
      runWF32: new Float32Array(lastBuf, ptrs.runW, capN),
      occU32: capVolN > 0 ? new Uint32Array(lastBuf, ptrs.occ, capVolN) : null,
      faceU32: capVolN > 0 ? new Uint32Array(lastBuf, ptrs.face, capVolN) : null,
    };
  }

  function ensureArena(needN, needVolN = 0) {
    if (ptrs && needN <= capN && needVolN <= capVolN) {
      syncViews();
      return views;
    }
    capN = Math.max(capN, needN);
    capVolN = Math.max(capVolN, needVolN);
    exports.xl_wasm_reset();
    const b2 = capN * 4;
    const b3 = capVolN * 4;
    const alloc = (sz) => {
      if (sz === 0) return 0;
      const p = exports.xl_wasm_alloc(sz);
      if (!p) throw new Error(`HoloStack XL arena allocation failed (${sz} bytes)`);
      return p;
    };
    ptrs = {
      rgba: alloc(b2),
      mask: alloc(b2),
      hmap: alloc(b2),
      norm: alloc(b2),
      orm: alloc(b2),
      depth: alloc(b2),
      zA: alloc(b2),
      zB: alloc(b2),
      runW: alloc(b2),
      occ: alloc(b3),
      face: alloc(b3),
    };
    lastBuf = null;
    syncViews();
    return views;
  }

  function writeRGBA(dstU32, srcBytes, n) {
    if ((srcBytes.byteOffset & 3) === 0) {
      dstU32.set(new Uint32Array(srcBytes.buffer, srcBytes.byteOffset, n));
      return;
    }
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      dstU32[i] = (srcBytes[o] | (srcBytes[o + 1] << 8) | (srcBytes[o + 2] << 16) | (srcBytes[o + 3] << 24)) >>> 0;
    }
  }

  function writeMask(dstU32, mask, n) {
    for (let i = 0; i < n; i++) dstU32[i] = mask[i] ? 1 : 0;
  }

  /**
   * Compute PBR tangent-space normal, ORM (AO/Roughness/Metallic), and depthRGBA maps in WASM32 SIMD128.
   * Returns fresh Uint8ClampedArray copies owned by the caller.
   */
  function computePBRMaps(albedoRGBA, heightMap, w, h, opts = {}) {
    const n = w * h;
    const normalStrength = clamp(opts.normalStrength ?? 2.4, 0, 12);
    const baseRough = clamp(opts.roughness ?? 0.48, 0.05, 0.99);
    const baseMetal = clamp(opts.metallic ?? 0.16, 0, 1);

    const v = ensureArena(n, 0);
    writeRGBA(v.rgbaU32, albedoRGBA, n);
    if (heightMap instanceof Float32Array && heightMap.length >= n) {
      v.hmapF32.set(heightMap.subarray(0, n));
    } else {
      for (let i = 0; i < n; i++) v.hmapF32[i] = heightMap ? heightMap[i] : 0;
    }

    exports.xl_holostack_pbr_maps_u32(
      ptrs.rgba,
      ptrs.hmap,
      ptrs.norm,
      ptrs.orm,
      ptrs.depth,
      w,
      h,
      n,
      normalStrength,
      baseRough,
      baseMetal
    );
    syncViews();

    const len4 = n * 4;
    return {
      normal: new Uint8ClampedArray(views.normU8.subarray(0, len4)),
      orm: new Uint8ClampedArray(views.ormU8.subarray(0, len4)),
      depthRGBA: new Uint8ClampedArray(views.depthU8.subarray(0, len4)),
    };
  }

  /**
   * Compute anatomical Scanline Chord-Tomography + masked vertical smoothing in WASM32 SIMD128.
   */
  function computeTomography(mask, heightMap, w, h, opts = {}) {
    const n = w * h;
    const maxChordRatio = clamp(Number(opts.maxChordRatio ?? 0.24), 0.06, 0.50);
    const depthRatio = clamp(Number(opts.depthRatio ?? 0.72), 0.15, 1.50);
    const smoothPasses = Math.max(0, Math.min(4, Math.floor(opts.smoothPasses ?? 2)));
    const { halfW, halfH } = spanScale(w, h, opts.srcAspect ?? null);
    const worldPerPx = (2.0 * halfW) / Math.max(1, w);
    const rMaxPx = Math.max(1.5, w * maxChordRatio);

    const v = ensureArena(n, 0);
    writeMask(v.maskU32, mask, n);
    if (heightMap instanceof Float32Array && heightMap.length >= n) {
      v.hmapF32.set(heightMap.subarray(0, n));
    } else if (heightMap) {
      for (let i = 0; i < n; i++) v.hmapF32[i] = heightMap[i];
    } else {
      v.hmapF32.fill(0.5, 0, n);
    }

    exports.xl_holostack_tomo_scan_f32(
      ptrs.mask,
      ptrs.hmap,
      ptrs.zA,
      ptrs.runW,
      w,
      n,
      depthRatio,
      rMaxPx,
      worldPerPx
    );

    let srcPtr = ptrs.zA;
    let dstPtr = ptrs.zB;
    let outIsA = true;
    for (let p = 0; p < smoothPasses; p++) {
      exports.xl_holostack_tomo_smooth_v_f32(ptrs.mask, srcPtr, dstPtr, w, h, n);
      const tmp = srcPtr; srcPtr = dstPtr; dstPtr = tmp;
      outIsA = !outIsA;
    }
    syncViews();

    const zSrc = outIsA ? views.zAF32 : views.zBF32;
    const zHalf = new Float32Array(zSrc.subarray(0, n));
    const runWidth = new Float32Array(views.runWF32.subarray(0, n));
    let maxZ = 0;
    for (let i = 0; i < n; i++) {
      if (mask[i] && zHalf[i] > maxZ) maxZ = zHalf[i];
    }
    return { zHalf, runWidth, maxZ, halfW, halfH };
  }

  /**
   * 3D voxel occupancy extrusion + 6-neighbor hidden-face culling in WASM32.
   * Returns a zero-copy `faceMask` Uint32Array view directly inside WASM linear memory
   * (consume before the next call that resizes or overwrites the voxel arena).
   */
  function cullVoxels6(mask, zHalf, w, h, halfLayers, voxSize) {
    const n = w * h;
    const dLayers = halfLayers * 2 + 1;
    const volN = n * dLayers;

    const v = ensureArena(n, volN);
    writeMask(v.maskU32, mask, n);
    if (zHalf instanceof Float32Array && zHalf.length >= n) {
      v.hmapF32.set(zHalf.subarray(0, n));
    } else {
      for (let i = 0; i < n; i++) v.hmapF32[i] = zHalf[i];
    }

    exports.xl_holostack_voxel_fill_u32(
      ptrs.mask,
      ptrs.hmap,
      ptrs.occ,
      n,
      halfLayers,
      volN,
      voxSize
    );
    exports.xl_holostack_voxel_cull6_u32(
      ptrs.occ,
      ptrs.face,
      w,
      h,
      n,
      dLayers,
      volN
    );
    syncViews();

    const occ = views.occU32;
    const faceMask = views.faceU32.subarray(0, volN);
    let rawVolumeVoxels = 0;
    let surfaceVoxels = 0;
    let exposedFaces = 0;
    for (let i = 0; i < volN; i++) {
      if (occ[i]) {
        rawVolumeVoxels++;
        const fm = faceMask[i];
        if (fm) {
          surfaceVoxels++;
          exposedFaces += POPCOUNT6[fm & 63];
        }
      }
    }
    return { faceMask, rawVolumeVoxels, surfaceVoxels, exposedFaces };
  }

  return {
    wasmBytes: bytes.byteLength,
    zeroImport: true,
    hasSimd128: true,
    memory,
    exports,
    computePBRMaps,
    computeTomography,
    cullVoxels6,
  };
}
