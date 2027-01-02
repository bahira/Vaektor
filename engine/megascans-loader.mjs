// VÆKTOR — Zero-dependency Fab / Quixel Megascans loader, classifier & PBR packer.
// Pure isomorphic ESM: zero `node:` built-ins, zero external deps, zero `../release/` imports.
// Pairs directly with `docs/vaektor-gl2.mjs` createPBRTextureBundle() & createTexturedMesh(),
// and supports local client-side drop-in of user-downloaded Fab Megascans .zip/.glb/PBR folders.

import { computeSmoothNormals, computeTangents, computeMeshBounds } from './mesh-ops.mjs';

export const MEGASCANS_CHANNEL_PATTERNS = Object.freeze({
  albedo: /(?:^|[_\-. \/])(albedo|basecolor|base_color|diffuse|col|color|bc)(?:[_\-.]|$)/i,
  normal: /(?:^|[_\-. \/])(normal|normalgl|normaldx|nrm|nor|nm)(?:[_\-.]|$)/i,
  roughness: /(?:^|[_\-. \/])(roughness|rough|rgh)(?:[_\-.]|$)/i,
  gloss: /(?:^|[_\-. \/])(gloss|glossiness)(?:[_\-.]|$)/i,
  ao: /(?:^|[_\-. \/])(ao|ambientocclusion|ambient_occlusion|occlusion)(?:[_\-.]|$)/i,
  metalness: /(?:^|[_\-. \/])(metalness|metallic|metal|mtl|met)(?:[_\-.]|$)/i,
  displacement: /(?:^|[_\-. \/])(displacement|disp|height|hgt|bump)(?:[_\-.]|$)/i,
  opacity: /(?:^|[_\-. \/])(opacity|alpha|mask|cutout)(?:[_\-.]|$)/i,
  orm: /(?:^|[_\-. \/])(orm|arm|ordp|rma|mra|metallicroughness)(?:[_\-.]|$)/i,
});

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|tga|exr|bmp)$/i;
const MESH_EXT_RE = /\.(glb|gltf)$/i;
const LOD_RE = /(?:^|[_\-.])lod(\d+)(?:[_\-.]|$)/i;
const RES_RE = /(?:^|[_\-.])(1k|2k|4k|8k|512|1024|2048|4096)(?:[_\-.]|$)/i;

function baseName(filePath) {
  const normalized = String(filePath).replace(/\\/g, '/');
  const idx = normalized.lastIndexOf('/');
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

function stripExt(name) {
  const idx = name.lastIndexOf('.');
  return idx > 0 ? name.slice(0, idx) : name;
}

function extractLodNumber(name) {
  const m = LOD_RE.exec(stripExt(name));
  return m ? parseInt(m[1], 10) : null;
}

function extractResRank(name) {
  const m = RES_RE.exec(stripExt(name));
  if (!m) return 0;
  const tok = m[1].toLowerCase();
  if (tok === '8k') return 8192;
  if (tok === '4k' || tok === '4096') return 4096;
  if (tok === '2k' || tok === '2048') return 2048;
  if (tok === '1k' || tok === '1024') return 1024;
  if (tok === '512') return 512;
  return 0;
}

function detectChannel(name) {
  const stem = stripExt(name);
  // Check ORM/packed maps first so "metallicRoughness" doesn't classify as metalness.
  const order = [
    'orm',
    'albedo',
    'normal',
    'roughness',
    'gloss',
    'ao',
    'metalness',
    'displacement',
    'opacity',
  ];
  for (const ch of order) {
    if (MEGASCANS_CHANNEL_PATTERNS[ch].test(stem)) return ch;
  }
  return null;
}

function pickBestFile(candidates, preferredLod = null) {
  if (!candidates || candidates.length === 0) return null;
  const sorted = candidates.slice().sort((a, b) => {
    const la = extractLodNumber(a);
    const lb = extractLodNumber(b);
    if (preferredLod !== null) {
      const aMatch = la === preferredLod ? 0 : 1;
      const bMatch = lb === preferredLod ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
    }
    const aLodScore = la === null ? 999 : la;
    const bLodScore = lb === null ? 999 : lb;
    if (aLodScore !== bLodScore) return aLodScore - bLodScore;
    // Prefer DirectX/OpenGL neutral or GL normal when tied; prefer PNG/WebP over JPG for lossless
    const ra = extractResRank(a);
    const rb = extractResRank(b);
    if (ra !== rb) return rb - ra;
    const aExt = /\.png$/i.test(a) ? 0 : /\.webp$/i.test(a) ? 1 : /\.jpe?g$/i.test(a) ? 2 : 3;
    const bExt = /\.png$/i.test(b) ? 0 : /\.webp$/i.test(b) ? 1 : /\.jpe?g$/i.test(b) ? 2 : 3;
    if (aExt !== bExt) return aExt - bExt;
    return a.localeCompare(b);
  });
  return sorted[0];
}

function inferAssetName(paths) {
  if (!paths.length) return 'unknown_asset';
  const stems = paths
    .map((p) => stripExt(baseName(p)))
    .filter((s) => s.length > 0 && !/^(metadata|manifest|asset|scene|preview|thumbnail)$/i.test(s));
  if (!stems.length) return 'megascans_asset';
  const cleaned = stems[0]
    .replace(/(?:[_\-.](?:1k|2k|4k|8k|512|1024|2048|4096))+$/i, '')
    .replace(/(?:[_\-.](?:lod\d+|high|mid|low|raw))+$/i, '')
    .replace(/(?:[_\-.](?:albedo|basecolor|base_color|diffuse|normal|normalgl|normaldx|nrm|roughness|gloss|ao|ambientocclusion|metalness|metallic|displacement|disp|height|opacity|orm|arm|ordp))+$/i, '')
    .replace(/(?:[_\-.](?:1k|2k|4k|8k|512|1024|2048|4096))+$/i, '')
    .replace(/(?:[_\-.](?:lod\d+))+$/i, '')
    .replace(/[_\-.]+$/g, '');
  return cleaned || stems[0];
}

/**
 * Classifies a list of file names (or File/entry objects with `.name`) following
 * Fab / Quixel Megascans naming conventions. Prefers LOD0 (or `opts.lod`) and .glb over .gltf.
 */
export function classifyMegascansFiles(fileNamesOrEntries, opts = {}) {
  const paths = [];
  for (const item of fileNamesOrEntries || []) {
    const raw = typeof item === 'string' ? item : (item && (item.webkitRelativePath || item.path || item.name)) || '';
    const norm = String(raw).replace(/\\/g, '/').trim();
    if (!norm || norm.endsWith('/') || norm.includes('__MACOSX/')) continue;
    const bn = baseName(norm);
    if (!bn || bn.startsWith('.')) continue;
    paths.push(norm);
  }

  let preferredLod = null;
  if (opts.lod !== undefined && opts.lod !== null && opts.lod !== '') {
    const parsed = typeof opts.lod === 'number'
      ? opts.lod
      : parseInt(String(opts.lod).replace(/^lod/i, ''), 10);
    if (Number.isInteger(parsed) && parsed >= 0) preferredLod = parsed;
  }

  const buckets = {
    albedo: [],
    normal: [],
    roughness: [],
    ao: [],
    metalness: [],
    displacement: [],
    opacity: [],
    orm: [],
    gloss: [],
  };
  const glbFiles = [];
  const gltfFiles = [];
  const binFiles = [];
  const metaFiles = [];
  const lodSet = new Set();
  const warnings = [];

  for (const p of paths) {
    const bn = baseName(p);
    const lodNum = extractLodNumber(bn);
    if (lodNum !== null) lodSet.add(`LOD${lodNum}`);

    if (/\.glb$/i.test(bn)) {
      glbFiles.push(p);
    } else if (/\.gltf$/i.test(bn)) {
      gltfFiles.push(p);
    } else if (/\.bin$/i.test(bn)) {
      binFiles.push(p);
    } else if (/\.json$/i.test(bn)) {
      metaFiles.push(p);
    } else if (IMAGE_EXT_RE.test(bn)) {
      const ch = detectChannel(bn);
      if (ch && buckets[ch]) {
        buckets[ch].push(p);
      }
      if (/normaldx/i.test(bn) || /_dx\b/i.test(stripExt(bn))) {
        warnings.push(`DirectX normal map detected (${bn}) — enable Flip Normal Y for OpenGL/WebGL2.`);
      }
      if (/\.(exr|tga)$/i.test(bn)) {
        warnings.push(`Format ${bn.slice(bn.lastIndexOf('.'))} is not natively decoded by browsers; prefer PNG/JPG/WebP.`);
      }
    }
  }

  const meshFile = pickBestFile(glbFiles, preferredLod);
  const gltfFile = pickBestFile(gltfFiles, preferredLod);
  const binFile = binFiles.length > 0 ? binFiles[0] : null;
  const metadataFile = metaFiles.sort((a, b) => {
    const am = /meta|asset|manifest/i.test(a) ? 0 : 1;
    const bm = /meta|asset|manifest/i.test(b) ? 0 : 1;
    return am !== bm ? am - bm : a.localeCompare(b);
  })[0] || null;

  const maps = {
    albedo: pickBestFile(buckets.albedo, preferredLod),
    normal: pickBestFile(buckets.normal, preferredLod),
    roughness: pickBestFile(buckets.roughness, preferredLod),
    ao: pickBestFile(buckets.ao, preferredLod),
    metalness: pickBestFile(buckets.metalness, preferredLod),
    displacement: pickBestFile(buckets.displacement, preferredLod),
    opacity: pickBestFile(buckets.opacity, preferredLod),
    orm: pickBestFile(buckets.orm, preferredLod),
    gloss: pickBestFile(buckets.gloss, preferredLod),
  };

  if (gltfFile && !meshFile && !binFile) {
    warnings.push('glTF file found without accompanying .bin buffer; embedded base64 URIs required or supply .glb.');
  }

  const lods = Array.from(lodSet).sort((a, b) => parseInt(a.slice(3), 10) - parseInt(b.slice(3), 10));
  const resolvedPreferredLod =
    (meshFile && extractLodNumber(baseName(meshFile)) !== null ? `LOD${extractLodNumber(baseName(meshFile))}` : null) ||
    (gltfFile && extractLodNumber(baseName(gltfFile)) !== null ? `LOD${extractLodNumber(baseName(gltfFile))}` : null) ||
    (preferredLod !== null ? `LOD${preferredLod}` : (lods[0] || 'LOD0'));

  let kind = 'unknown';
  if (meshFile || gltfFile) {
    kind = '3d-asset';
  } else if (maps.opacity && maps.albedo) {
    kind = 'decal';
  } else if (maps.albedo || maps.normal || maps.orm || maps.roughness || maps.displacement) {
    kind = 'surface';
  }

  return {
    assetName: inferAssetName(meshFile ? [meshFile] : (gltfFile ? [gltfFile] : Object.values(maps).filter(Boolean))),
    kind,
    preferredLod: resolvedPreferredLod,
    meshFile: meshFile || null,
    gltfFile: gltfFile || null,
    binFile,
    metadataFile,
    maps,
    lods,
    warnings,
    fileCount: paths.length,
    hasPbrMaps: Boolean(maps.albedo || maps.normal || maps.orm || maps.roughness || maps.ao || maps.metalness || maps.gloss),
    readyForPbrBundle: Boolean(maps.albedo || maps.normal || maps.orm || meshFile || gltfFile),
  };
}

/**
 * Safely extracts structured metadata from a Quixel Bridge / Fab Megascans JSON manifest.
 */
export function parseMegascansMetadata(jsonTextOrObj) {
  let obj = jsonTextOrObj;
  if (typeof jsonTextOrObj === 'string') {
    obj = JSON.parse(jsonTextOrObj);
  }
  if (!obj || typeof obj !== 'object') {
    throw new TypeError('parseMegascansMetadata: expected JSON string or object');
  }

  const metaArr = Array.isArray(obj.meta) ? obj.meta : [];
  const metaLookup = (key) => {
    const entry = metaArr.find((m) => m && String(m.key).toLowerCase() === key.toLowerCase());
    return entry ? entry.value : null;
  };

  const physicalSize = obj.physicalSize || metaLookup('physicalSize') || metaLookup('dimensions') || null;
  const texelDensity = obj.texelDensity || metaLookup('texelDensity') || null;
  const scanArea = obj.scanArea || metaLookup('scanArea') || null;

  const maps = Array.isArray(obj.maps)
    ? obj.maps.map((m) => (typeof m === 'string' ? m : (m && (m.type || m.name || m.uri)) || null)).filter(Boolean)
    : [];

  const lodList = Array.isArray(obj.lodList)
    ? obj.lodList.map((l) => (typeof l === 'string' ? l : (l && (l.name || l.uri || (l.lod !== undefined ? `LOD${l.lod}` : null))) || null)).filter(Boolean)
    : (Array.isArray(obj.lods) ? obj.lods.map(String) : []);

  return {
    id: String(obj.id || obj.assetId || obj.uuid || ''),
    name: String(obj.name || obj.title || obj.semanticTags?.name || obj.id || 'Megascans Asset'),
    semanticTags: obj.semanticTags || null,
    categories: Array.isArray(obj.categories) ? obj.categories.map(String) : [],
    physicalSize,
    texelDensity,
    scanArea,
    maps,
    lodList,
  };
}

// ---------------------------------------------------------------------------
// Zero-dependency ZIP extractor (method 0 stored + method 8 deflate-raw)
// ---------------------------------------------------------------------------
function toUint8Array(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  throw new TypeError('Expected ArrayBuffer or TypedArray');
}

function decodeUtf8(bytes) {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
  return out;
}

async function inflateRawBytes(compressed) {
  if (typeof DecompressionStream !== 'function') {
    throw new Error('DecompressionStream("deflate-raw") is not available in this runtime');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const writePromise = writer.write(compressed).then(() => writer.close());
  const readerPromise = new Response(ds.readable).arrayBuffer();
  const [, ab] = await Promise.all([writePromise, readerPromise]);
  return new Uint8Array(ab);
}

/**
 * Extracts entries from a ZIP archive (stored method 0 and DEFLATE method 8).
 * Skips directory entries and macOS `__MACOSX/` metadata files.
 * Returns Promise<Map<string, Uint8Array>>.
 */
export async function extractZipEntries(buffer) {
  const bytes = toUint8Array(buffer);
  if (bytes.byteLength < 22) {
    throw new RangeError('extractZipEntries: buffer too small to be a valid ZIP');
  }
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Locate End of Central Directory (EOCD) signature 0x06054b50 from tail
  const maxCommentSearch = Math.max(0, bytes.byteLength - 65557);
  let eocdOffset = -1;
  for (let i = bytes.byteLength - 22; i >= maxCommentSearch; i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('extractZipEntries: EOCD signature not found');
  }

  const totalEntries = dv.getUint16(eocdOffset + 10, true);
  const cdOffset = dv.getUint32(eocdOffset + 16, true);
  const entries = new Map();

  let cursor = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > bytes.byteLength || dv.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error(`extractZipEntries: corrupt central directory header at index ${i}`);
    }
    const method = dv.getUint16(cursor + 10, true);
    const compSize = dv.getUint32(cursor + 20, true);
    const nameLen = dv.getUint16(cursor + 28, true);
    const extraLen = dv.getUint16(cursor + 30, true);
    const commentLen = dv.getUint16(cursor + 32, true);
    const localOff = dv.getUint32(cursor + 42, true);

    const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + nameLen);
    const entryName = decodeUtf8(nameBytes).replace(/\\/g, '/');
    cursor += 46 + nameLen + extraLen + commentLen;

    if (!entryName || entryName.endsWith('/') || entryName.includes('__MACOSX/')) continue;
    const bn = baseName(entryName);
    if (!bn || bn.startsWith('.')) continue;

    if (localOff + 30 > bytes.byteLength || dv.getUint32(localOff, true) !== 0x04034b50) {
      throw new Error(`extractZipEntries: corrupt local file header for ${entryName}`);
    }
    const lNameLen = dv.getUint16(localOff + 26, true);
    const lExtraLen = dv.getUint16(localOff + 28, true);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > bytes.byteLength) {
      throw new Error(`extractZipEntries: truncated data for ${entryName}`);
    }
    const slice = bytes.subarray(dataStart, dataEnd);

    if (method === 0) {
      entries.set(entryName, slice.slice());
    } else if (method === 8) {
      const inflated = await inflateRawBytes(slice);
      entries.set(entryName, inflated);
    } else {
      throw new Error(`extractZipEntries: unsupported compression method ${method} for ${entryName}`);
    }
  }

  return entries;
}

// ---------------------------------------------------------------------------
// Pixel / PBR Map Processing Helpers
// ---------------------------------------------------------------------------
function readChannelByte(buf, pxIndex, totalPixels, channelOffset, fallback) {
  if (!buf) return fallback;
  if (buf.length === totalPixels) return buf[pxIndex];
  if (buf.length >= totalPixels * 4) return buf[pxIndex * 4 + channelOffset];
  if (buf.length >= totalPixels * 3) return buf[pxIndex * 3 + Math.min(channelOffset, 2)];
  return fallback;
}

/**
 * Converts between DirectX (-Y) and OpenGL (+Y) tangent-space normal maps by inverting G.
 */
export function flipNormalMapY(rgba, width, height) {
  const n = width * height * 4;
  if (!rgba || rgba.length < n) {
    throw new RangeError(`flipNormalMapY: expected at least ${n} bytes`);
  }
  const out = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i += 4) {
    out[i] = rgba[i];
    out[i + 1] = 255 - rgba[i + 1];
    out[i + 2] = rgba[i + 2];
    out[i + 3] = rgba[i + 3];
  }
  return out;
}

/**
 * Computes a tileable Sobel tangent-space OpenGL (+Y) normal map from a height/displacement
 * buffer (grayscale `W*H` or RGBA `W*H*4`, using luminance if RGB).
 */
export function heightToNormalMap(heightRgbaOrGray, width, height, strength = 2.4) {
  const count = width * height;
  const h = new Float32Array(count);
  const isGray = heightRgbaOrGray.length === count;
  const isRgb = heightRgbaOrGray.length === count * 3;
  for (let i = 0; i < count; i++) {
    if (isGray) {
      h[i] = heightRgbaOrGray[i] / 255;
    } else if (isRgb) {
      const o = i * 3;
      h[i] = (0.299 * heightRgbaOrGray[o] + 0.587 * heightRgbaOrGray[o + 1] + 0.114 * heightRgbaOrGray[o + 2]) / 255;
    } else {
      const o = i * 4;
      h[i] = (0.299 * heightRgbaOrGray[o] + 0.587 * heightRgbaOrGray[o + 1] + 0.114 * heightRgbaOrGray[o + 2]) / 255;
    }
  }

  const out = new Uint8ClampedArray(count * 4);
  const wm = width;
  const hm = height;
  const at = (x, y) => h[((y + hm) % hm) * wm + ((x + wm) % wm)];

  for (let y = 0; y < hm; y++) {
    for (let x = 0; x < wm; x++) {
      const tl = at(x - 1, y - 1);
      const t = at(x, y - 1);
      const tr = at(x + 1, y - 1);
      const l = at(x - 1, y);
      const r = at(x + 1, y);
      const bl = at(x - 1, y + 1);
      const b = at(x, y + 1);
      const br = at(x + 1, y + 1);

      // OpenGL tangent-space: +X right, +Y up (row index grows downward so negate dy)
      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
      let nx = -dx * strength;
      let ny = dy * strength;
      let nz = 1.0;
      const inv = 1.0 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;

      const o = (y * wm + x) * 4;
      out[o] = Math.round((nx * 0.5 + 0.5) * 255);
      out[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[o + 3] = 255;
    }
  }
  return out;
}

/**
 * Derives physical micro-cavity AO, roughness, height/displacement, and optional metalness
 * estimate from a flat-lit photogrammetry albedo image.
 */
export function deriveRoughnessAndAOFromAlbedo(albedoRgba, width, height, opts = {}) {
  const count = width * height;
  const lum = new Float32Array(count);
  let meanLum = 0;
  for (let i = 0; i < count; i++) {
    const o = i * 4;
    const l = (0.299 * albedoRgba[o] + 0.587 * albedoRgba[o + 1] + 0.114 * albedoRgba[o + 2]) / 255;
    lum[i] = l;
    meanLum += l;
  }
  meanLum /= Math.max(1, count);

  const roughBase = opts.roughnessBase ?? 0.68;
  const roughRange = opts.roughnessRange ?? 0.34;
  const aoStrength = opts.aoStrength ?? 1.0;
  const metalMode = opts.metalMode || 'none'; // 'none' | 'copper-patina'

  const heightMap = new Uint8ClampedArray(count);
  const ao = new Uint8ClampedArray(count);
  const roughness = new Uint8ClampedArray(count);
  const metalness = new Uint8ClampedArray(count);

  for (let y = 0; y < height; y++) {
    const ym = ((y - 1 + height) % height) * width;
    const yc = y * width;
    const yp = ((y + 1) % height) * width;
    for (let x = 0; x < width; x++) {
      const xm = (x - 1 + width) % width;
      const xp = (x + 1) % width;
      const i = yc + x;
      const l = lum[i];

      // Local contrast for cavity detection & micro-roughness
      const avg = 0.25 * (lum[yc + xm] + lum[yc + xp] + lum[ym + x] + lum[yp + x]);
      const diff = l - avg;
      const hVal = Math.max(0, Math.min(1, 0.5 + (l - meanLum) * 1.15 + diff * 1.6));
      heightMap[i] = Math.round(hVal * 255);

      // Crevices (negative local contrast + dark albedo) receive stronger occlusion
      const cavity = Math.max(0, Math.min(1, 1.0 - Math.max(0, (meanLum - l) * 1.35 + Math.max(0, -diff) * 2.8) * aoStrength));
      ao[i] = Math.round(Math.max(0.22, cavity) * 255);

      const o = i * 4;
      const r = albedoRgba[o] / 255;
      const g = albedoRgba[o + 1] / 255;
      const b = albedoRgba[o + 2] / 255;

      let rough = roughBase + (0.5 - hVal) * roughRange + Math.abs(diff) * 0.45;
      let metal = opts.metalnessBase ?? 0.0;

      if (metalMode === 'copper-patina') {
        // Teal/verdigris oxidized copper plates vs bare concrete
        const tealness = Math.max(0, Math.min(1, (Math.min(g, b) - r) * 4.2));
        if (tealness > 0.14) {
          // Patinated copper is partially metallic with sharper specular breakup
          metal = Math.min(0.88, 0.35 + tealness * 0.55);
          rough = Math.max(0.24, Math.min(0.68, 0.52 - tealness * 0.18 + (0.5 - hVal) * 0.25));
        } else if (l < 0.24) {
          // Dark iron rivets & recessed steel seams
          metal = 0.65;
          rough = 0.38;
        }
      }

      roughness[i] = Math.round(Math.max(0.08, Math.min(0.96, rough)) * 255);
      metalness[i] = Math.round(Math.max(0, Math.min(1, metal)) * 255);
    }
  }

  return { heightMap, ao, roughness, metalness };
}

/**
 * Packs optional AO, Roughness (or inverted Gloss), and Metalness channels into an
 * ORM RGBA buffer (R=AO, G=Roughness, B=Metalness, A=255) ready for `createPBRTextureBundle`.
 */
export function packMegascansORM(width, height, channels = {}) {
  const count = width * height;
  const out = new Uint8ClampedArray(count * 4);
  const preOrm = channels.orm || null;
  const aoBuf = channels.ao || null;
  const roughBuf = channels.roughness || null;
  const glossBuf = channels.gloss || null;
  const metalBuf = channels.metalness || null;
  const defaultRough = channels.defaultRoughness !== undefined
    ? Math.max(0, Math.min(255, Math.round(channels.defaultRoughness * 255)))
    : 180;
  const defaultMetal = channels.defaultMetalness !== undefined
    ? Math.max(0, Math.min(255, Math.round(channels.defaultMetalness * 255)))
    : 0;

  for (let i = 0; i < count; i++) {
    const o = i * 4;
    let r = preOrm ? readChannelByte(preOrm, i, count, 0, 255) : 255;
    let g = preOrm ? readChannelByte(preOrm, i, count, 1, defaultRough) : defaultRough;
    let b = preOrm ? readChannelByte(preOrm, i, count, 2, defaultMetal) : defaultMetal;

    if (aoBuf) r = readChannelByte(aoBuf, i, count, 0, r);
    if (roughBuf) g = readChannelByte(roughBuf, i, count, 1, g);
    else if (glossBuf) g = 255 - readChannelByte(glossBuf, i, count, 1, 255 - g);
    if (metalBuf) b = readChannelByte(metalBuf, i, count, 2, b);

    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
    out[o + 3] = 255;
  }
  return out;
}

/**
 * Centers a mesh horizontally (X/Z = 0), grounds minY to 0, and uniformly scales
 * its largest bounding extent to `targetExtent`.
 */
export function normalizeMeshToUnitBounds(mesh, targetExtent = 2.4) {
  const pos = mesh.positions;
  const vCount = (pos.length / 3) | 0;
  if (vCount === 0) return mesh;

  const b0 = computeMeshBounds({ positions: pos });
  const cx = 0.5 * (b0.min[0] + b0.max[0]);
  const cz = 0.5 * (b0.min[2] + b0.max[2]);
  const minY = b0.min[1];
  const sx = b0.max[0] - b0.min[0];
  const sy = b0.max[1] - b0.min[1];
  const sz = b0.max[2] - b0.min[2];
  const maxDim = Math.max(sx, sy, sz, 1e-6);
  const scale = targetExtent / maxDim;

  const outPos = new Float32Array(pos.length);
  for (let i = 0; i < vCount; i++) {
    const o = i * 3;
    outPos[o] = (pos[o] - cx) * scale;
    outPos[o + 1] = (pos[o + 1] - minY) * scale;
    outPos[o + 2] = (pos[o + 2] - cz) * scale;
  }

  const b1 = computeMeshBounds({ positions: outPos });
  const normalized = { ...mesh, positions: outPos };
  normalized.bounds = {
    ...b1,
    size: [b1.max[0] - b1.min[0], b1.max[1] - b1.min[1], b1.max[2] - b1.min[2]],
  };
  return normalized;
}

// ---------------------------------------------------------------------------
// Headless Multi-Primitive GLB 2.0 Parser (extracts PBR textures & tangents)
// ---------------------------------------------------------------------------
const COMP_SIZES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_COUNTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

function readComp(dv, off, compType, norm) {
  switch (compType) {
    case 5120: { const v = dv.getInt8(off); return norm ? Math.max(-1, v / 127) : v; }
    case 5121: { const v = dv.getUint8(off); return norm ? v / 255 : v; }
    case 5122: { const v = dv.getInt16(off, true); return norm ? Math.max(-1, v / 32767) : v; }
    case 5123: { const v = dv.getUint16(off, true); return norm ? v / 65535 : v; }
    case 5125: return dv.getUint32(off, true);
    case 5126: return dv.getFloat32(off, true);
    default: throw new Error(`Unsupported glTF componentType: ${compType}`);
  }
}

function readAccessor(gltf, binBytes, idx) {
  const acc = gltf.accessors && gltf.accessors[idx];
  if (!acc) return null;
  const bv = gltf.bufferViews && gltf.bufferViews[acc.bufferView];
  if (!bv) return null;
  const cSize = COMP_SIZES[acc.componentType];
  const nComp = TYPE_COUNTS[acc.type];
  const stride = bv.byteStride || cSize * nComp;
  const start = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const dv = new DataView(binBytes.buffer, binBytes.byteOffset, binBytes.byteLength);
  const out = new Float32Array(acc.count * nComp);
  const norm = Boolean(acc.normalized);
  for (let i = 0; i < acc.count; i++) {
    let off = start + i * stride;
    for (let k = 0; k < nComp; k++) {
      out[i * nComp + k] = readComp(dv, off, acc.componentType, norm);
      off += cSize;
    }
  }
  return { data: out, count: acc.count, components: nComp, componentType: acc.componentType };
}

function mat4Identity() {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

function mat4Mul(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r] * b0 + a[4 + r] * b1 + a[8 + r] * b2 + a[12 + r] * b3;
    }
  }
  return out;
}

function nodeLocalMatrix(node) {
  if (Array.isArray(node.matrix) && node.matrix.length === 16) return new Float32Array(node.matrix);
  const t = node.translation || [0, 0, 0];
  const r = node.rotation || [0, 0, 0, 1];
  const s = node.scale || [1, 1, 1];
  const x = r[0], y = r[1], z = r[2], w = r[3];
  const xx = x * x * 2, yy = y * y * 2, zz = z * z * 2;
  const xy = x * y * 2, xz = x * z * 2, yz = y * z * 2;
  const wx = w * x * 2, wy = w * y * 2, wz = w * z * 2;
  return new Float32Array([
    (1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0,
    (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0,
    (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ]);
}

function sniffMime(bytes) {
  if (!bytes || bytes.length < 4) return 'application/octet-stream';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) return 'image/webp';
  return 'application/octet-stream';
}

function extractGlbImage(gltf, binBytes, texInfo) {
  if (!texInfo || !binBytes || !gltf.textures || !gltf.images) return null;
  const tex = gltf.textures[texInfo.index];
  if (!tex || tex.source === undefined) return null;
  const img = gltf.images[tex.source];
  if (!img || img.bufferView === undefined || !gltf.bufferViews) return null;
  const bv = gltf.bufferViews[img.bufferView];
  if (!bv) return null;
  const off = bv.byteOffset || 0;
  const len = bv.byteLength || 0;
  if (len <= 0 || off + len > binBytes.byteLength) return null;
  const bytes = binBytes.slice(off, off + len);
  return { bytes, mimeType: img.mimeType || sniffMime(bytes) };
}

/**
 * Parses a binary glTF 2.0 (.glb) Fab/Megascans mesh, merges all scene node primitives
 * with full transform hierarchy, computes smooth normals & tangents, normalizes bounds
 * to `opts.targetSize` (default 2.4, grounded at minY = 0), and extracts embedded PBR maps.
 */
export function parseFabGLB(buffer, opts = {}) {
  const bytes = toUint8Array(buffer);
  if (bytes.byteLength < 12) throw new Error('parseFabGLB: buffer too small');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('parseFabGLB: invalid GLB magic');
  if (dv.getUint32(4, true) !== 2) throw new Error('parseFabGLB: unsupported glTF version (expected 2)');

  let off = 12;
  let gltf = null;
  let binBytes = null;
  while (off + 8 <= bytes.byteLength) {
    const chunkLen = dv.getUint32(off, true);
    const chunkType = dv.getUint32(off + 4, true);
    const dataStart = off + 8;
    const dataEnd = Math.min(bytes.byteLength, dataStart + chunkLen);
    if (chunkType === 0x4e4f534a) {
      gltf = JSON.parse(decodeUtf8(bytes.subarray(dataStart, dataEnd)));
    } else if (chunkType === 0x004e4942) {
      binBytes = bytes.subarray(dataStart, dataEnd);
    }
    off = dataStart + chunkLen;
  }
  if (!gltf) throw new Error('parseFabGLB: missing JSON chunk');
  if (!binBytes) throw new Error('parseFabGLB: missing BIN chunk');

  const nodes = Array.isArray(gltf.nodes) ? gltf.nodes : [];
  const meshes = Array.isArray(gltf.meshes) ? gltf.meshes : [];
  const visited = [];

  function walkNode(nodeIdx, parentMat) {
    const node = nodes[nodeIdx];
    if (!node) return;
    const world = mat4Mul(parentMat, nodeLocalMatrix(node));
    if (node.mesh !== undefined && meshes[node.mesh]) {
      visited.push({ mesh: meshes[node.mesh], world });
    }
    if (Array.isArray(node.children)) {
      for (const ch of node.children) walkNode(ch, world);
    }
  }

  const sceneIdx = gltf.scene !== undefined ? gltf.scene : 0;
  const scene = gltf.scenes && gltf.scenes[sceneIdx];
  if (scene && Array.isArray(scene.nodes) && scene.nodes.length > 0) {
    for (const ni of scene.nodes) walkNode(ni, mat4Identity());
  } else {
    for (let i = 0; i < meshes.length; i++) visited.push({ mesh: meshes[i], world: mat4Identity() });
  }

  const posParts = [];
  const normParts = [];
  const uvParts = [];
  const idxParts = [];
  let totalVerts = 0;
  let totalIndices = 0;
  let hasAllNormals = true;
  let primaryMatIdx = -1;

  for (const { mesh, world } of visited) {
    const prims = Array.isArray(mesh.primitives) ? mesh.primitives : [];
    for (const prim of prims) {
      if (prim.mode !== undefined && prim.mode !== 4) continue; // TRIANGLES only
      const attrs = prim.attributes || {};
      if (attrs.POSITION === undefined) continue;
      const pAcc = readAccessor(gltf, binBytes, attrs.POSITION);
      if (!pAcc || pAcc.count === 0) continue;

      if (primaryMatIdx < 0 && prim.material !== undefined) primaryMatIdx = prim.material;

      const vc = pAcc.count;
      const pOut = new Float32Array(vc * 3);
      for (let i = 0; i < vc; i++) {
        const x = pAcc.data[i * 3], y = pAcc.data[i * 3 + 1], z = pAcc.data[i * 3 + 2];
        pOut[i * 3] = world[0] * x + world[4] * y + world[8] * z + world[12];
        pOut[i * 3 + 1] = world[1] * x + world[5] * y + world[9] * z + world[13];
        pOut[i * 3 + 2] = world[2] * x + world[6] * y + world[10] * z + world[14];
      }

      const nAcc = attrs.NORMAL !== undefined ? readAccessor(gltf, binBytes, attrs.NORMAL) : null;
      let nOut = null;
      if (nAcc && nAcc.count === vc) {
        nOut = new Float32Array(vc * 3);
        for (let i = 0; i < vc; i++) {
          const x = nAcc.data[i * 3], y = nAcc.data[i * 3 + 1], z = nAcc.data[i * 3 + 2];
          let nx = world[0] * x + world[4] * y + world[8] * z;
          let ny = world[1] * x + world[5] * y + world[9] * z;
          let nz = world[2] * x + world[6] * y + world[10] * z;
          const len = Math.hypot(nx, ny, nz) || 1;
          nOut[i * 3] = nx / len;
          nOut[i * 3 + 1] = ny / len;
          nOut[i * 3 + 2] = nz / len;
        }
      } else {
        hasAllNormals = false;
      }

      const uvAcc = attrs.TEXCOORD_0 !== undefined ? readAccessor(gltf, binBytes, attrs.TEXCOORD_0) : null;
      const uvOut = new Float32Array(vc * 2);
      if (uvAcc && uvAcc.count === vc) {
        uvOut.set(uvAcc.data.subarray(0, vc * 2));
      }

      let iOut;
      if (prim.indices !== undefined) {
        const iAcc = readAccessor(gltf, binBytes, prim.indices);
        iOut = new Uint32Array(iAcc.count);
        for (let i = 0; i < iAcc.count; i++) iOut[i] = iAcc.data[i] + totalVerts;
      } else {
        iOut = new Uint32Array(vc);
        for (let i = 0; i < vc; i++) iOut[i] = totalVerts + i;
      }

      posParts.push(pOut);
      normParts.push(nOut);
      uvParts.push(uvOut);
      idxParts.push(iOut);
      totalVerts += vc;
      totalIndices += iOut.length;
    }
  }

  if (totalVerts === 0 || totalIndices === 0) {
    throw new Error('parseFabGLB: GLB contains no triangle primitives');
  }

  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = totalVerts <= 65535 ? new Uint16Array(totalIndices) : new Uint32Array(totalIndices);
  let normals = hasAllNormals ? new Float32Array(totalVerts * 3) : null;

  let vOff = 0;
  let iOff = 0;
  for (let k = 0; k < posParts.length; k++) {
    const p = posParts[k];
    const vc = (p.length / 3) | 0;
    positions.set(p, vOff * 3);
    uvs.set(uvParts[k], vOff * 2);
    if (normals && normParts[k]) normals.set(normParts[k], vOff * 3);
    indices.set(idxParts[k], iOff);
    vOff += vc;
    iOff += idxParts[k].length;
  }

  if (!normals) normals = computeSmoothNormals(positions, indices);
  const tangents = computeTangents(positions, normals, uvs, indices);

  let meshObj = { positions, normals, uvs, tangents, indices };
  const rawBounds = computeMeshBounds(meshObj);
  if (opts.normalize !== false) {
    meshObj = normalizeMeshToUnitBounds(meshObj, opts.targetSize ?? 2.4);
  } else {
    meshObj.bounds = rawBounds;
  }

  const gMat = (primaryMatIdx >= 0 && gltf.materials && gltf.materials[primaryMatIdx])
    || (gltf.materials && gltf.materials[0]) || null;
  const pbr = (gMat && gMat.pbrMetallicRoughness) || {};

  const textures = {
    albedo: extractGlbImage(gltf, binBytes, pbr.baseColorTexture),
    normal: extractGlbImage(gltf, binBytes, gMat && gMat.normalTexture),
    metallicRoughness: extractGlbImage(gltf, binBytes, pbr.metallicRoughnessTexture),
    occlusion: extractGlbImage(gltf, binBytes, gMat && gMat.occlusionTexture),
  };

  return {
    ...meshObj,
    rawBounds,
    vertCount: totalVerts,
    triCount: (totalIndices / 3) | 0,
    hasSourceNormals: hasAllNormals,
    textures,
    pbrFactors: {
      baseColorFactor: Array.isArray(pbr.baseColorFactor) ? pbr.baseColorFactor.slice(0, 4) : [1, 1, 1, 1],
      metallicFactor: pbr.metallicFactor !== undefined ? pbr.metallicFactor : 0.0,
      roughnessFactor: pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : 0.72,
    },
    gltfMeta: {
      generator: (gltf.asset && gltf.asset.generator) || '',
      meshCount: meshes.length,
      nodeCount: nodes.length,
      imageCount: (gltf.images && gltf.images.length) || 0,
      materialCount: (gltf.materials && gltf.materials.length) || 0,
    },
  };
}

/**
 * Headless-safe inspector for Fab / Quixel Megascans bundles.
 * Accepts `{ files?: string[], metadataJson?: string, zipBytes?: Uint8Array, glbBytes?: Uint8Array, lod?: string }`.
 */
export async function inspectFabMegascansBundle(input = {}) {
  let fileList = Array.isArray(input.files) ? input.files.slice() : [];
  let metadata = null;
  let glbStats = null;
  let zipEntryCount = 0;

  let zipEntries = null;
  if (input.zipBytes) {
    zipEntries = await extractZipEntries(input.zipBytes);
    zipEntryCount = zipEntries.size;
    fileList = Array.from(zipEntries.keys());
  }

  const classification = classifyMegascansFiles(fileList, { lod: input.lod });

  if (input.metadataJson) {
    try {
      metadata = parseMegascansMetadata(input.metadataJson);
    } catch (err) {
      classification.warnings.push(`Invalid metadata JSON: ${err.message}`);
    }
  } else if (zipEntries && classification.metadataFile && zipEntries.has(classification.metadataFile)) {
    try {
      metadata = parseMegascansMetadata(decodeUtf8(zipEntries.get(classification.metadataFile)));
    } catch (err) {
      classification.warnings.push(`Invalid embedded metadata JSON: ${err.message}`);
    }
  }

  const glbBuf = input.glbBytes || (zipEntries && classification.meshFile ? zipEntries.get(classification.meshFile) : null);
  if (glbBuf) {
    try {
      const parsed = parseFabGLB(glbBuf, { normalize: false });
      glbStats = {
        vertCount: parsed.vertCount,
        triCount: parsed.triCount,
        bounds: parsed.bounds,
        embeddedTextures: {
          albedo: Boolean(parsed.textures.albedo),
          normal: Boolean(parsed.textures.normal),
          metallicRoughness: Boolean(parsed.textures.metallicRoughness),
          occlusion: Boolean(parsed.textures.occlusion),
        },
        pbrFactors: parsed.pbrFactors,
        gltfMeta: parsed.gltfMeta,
      };
      if (classification.kind === 'unknown') classification.kind = '3d-asset';
      classification.readyForPbrBundle = true;
    } catch (err) {
      classification.warnings.push(`GLB parse failed: ${err.message}`);
    }
  }

  const activeChannels = Object.entries(classification.maps)
    .filter(([, v]) => Boolean(v))
    .map(([k]) => k);

  return {
    ...classification,
    activeChannels,
    zipEntryCount,
    metadata,
    glbStats,
    licenseNote: 'Fab Standard License: load user-downloaded Megascans assets locally client-side; do not redistribute raw files inside MIT repos.',
  };
}

function unwrapTexMap(map, fallbackW, fallbackH) {
  if (!map) return null;
  if (map instanceof Uint8Array || map instanceof Uint8ClampedArray) {
    const px = fallbackW * fallbackH;
    if (px > 0 && map.length >= px) {
      const ch = map.length >= px * 4 ? 4 : (map.length >= px * 3 ? 3 : 1);
      return { data: map, width: fallbackW, height: fallbackH, channels: ch };
    }
    return null;
  }
  if (map.data && (map.data instanceof Uint8Array || map.data instanceof Uint8ClampedArray)) {
    const w = Math.max(1, (map.width ?? fallbackW) | 0);
    const h = Math.max(1, (map.height ?? fallbackH) | 0);
    const px = w * h;
    const ch = map.data.length >= px * 4 ? 4 : (map.data.length >= px * 3 ? 3 : 1);
    return { data: map.data, width: w, height: h, channels: ch };
  }
  return null;
}

function sampleTexBilinear(tex, u, v, fallback) {
  if (!tex) return fallback;
  const { data, width, height, channels } = tex;
  const uu = ((u % 1) + 1) % 1;
  const vv = ((v % 1) + 1) % 1;
  const fx = uu * width;
  const fy = vv * height;
  const x0 = Math.floor(fx) % width;
  const y0 = Math.floor(fy) % height;
  const x1 = (x0 + 1) % width;
  const y1 = (y0 + 1) % height;
  const tx = fx - Math.floor(fx);
  const ty = fy - Math.floor(fy);

  const readPx = (x, y) => {
    const o = (y * width + x) * channels;
    if (channels === 1) {
      const g = data[o] / 255;
      return [g, g, g];
    }
    return [data[o] / 255, data[o + 1] / 255, data[o + 2] / 255];
  };

  const c00 = readPx(x0, y0);
  const c10 = readPx(x1, y0);
  const c01 = readPx(x0, y1);
  const c11 = readPx(x1, y1);
  const out = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const a = c00[k] + (c10[k] - c00[k]) * tx;
    const b = c01[k] + (c11[k] - c01[k]) * tx;
    out[k] = a + (b - a) * ty;
  }
  return out;
}

/**
 * Generates a deterministic sphere-lit software PBR material preview swatch.
 * Uses albedo, tangent-space normal, and packed ORM (or standalone AO/roughness/metalness).
 */
export function generateMaterialPreviewSwatch(pbrSet = {}, { size = 64 } = {}) {
  const s = Math.max(8, Math.min(512, Math.round(Number(size) || 64)));
  const rgba = new Uint8Array(s * s * 4);
  const defW = Math.max(1, (pbrSet?.width ?? pbrSet?.albedo?.width ?? pbrSet?.normal?.width ?? pbrSet?.orm?.width ?? 1) | 0);
  const defH = Math.max(1, (pbrSet?.height ?? pbrSet?.albedo?.height ?? pbrSet?.normal?.height ?? pbrSet?.orm?.height ?? 1) | 0);

  const albedoMap = unwrapTexMap(pbrSet?.albedo, defW, defH);
  const normalMap = unwrapTexMap(pbrSet?.normal, defW, defH);
  const ormMap = unwrapTexMap(pbrSet?.orm, defW, defH);
  const aoMap = unwrapTexMap(pbrSet?.ao, defW, defH);
  const roughMap = unwrapTexMap(pbrSet?.roughness, defW, defH);
  const metalMap = unwrapTexMap(pbrSet?.metalness, defW, defH);

  // Calibrated 3-point studio light rig (key, cool fill, warm rim)
  const norm3 = (x, y, z) => {
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  };
  const keyDir = norm3(0.58, 0.62, 0.54);
  const fillDir = norm3(-0.72, 0.25, 0.45);
  const rimDir = norm3(-0.25, 0.55, -0.78);
  const keyCol = [1.45, 1.36, 1.24];
  const fillCol = [0.34, 0.44, 0.60];
  const rimCol = [0.48, 0.64, 0.88];
  const radius = 0.86;
  const PI = Math.PI;

  const srgbEncode = (c) => {
    const x = Math.max(0, Math.min(1, c));
    return x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
  };
  const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

  for (let py = 0; py < s; py++) {
    const ny = 1 - ((py + 0.5) / s) * 2;
    for (let px = 0; px < s; px++) {
      const nx = ((px + 0.5) / s) * 2 - 1;
      const sx = nx / radius;
      const sy = ny / radius;
      const r2 = sx * sx + sy * sy;
      const o = (py * s + px) * 4;

      if (r2 > 1) {
        // Subtle radial studio backdrop
        const bg = 0.045 + 0.045 * Math.max(0, 1 - Math.sqrt(r2) * 0.55) + 0.02 * (0.5 + 0.5 * ny);
        rgba[o] = Math.round(Math.min(255, bg * 235));
        rgba[o + 1] = Math.round(Math.min(255, bg * 245));
        rgba[o + 2] = Math.round(Math.min(255, bg * 265));
        rgba[o + 3] = 255;
        continue;
      }

      const sz = Math.sqrt(Math.max(0, 1 - r2));
      const u = 0.5 + Math.atan2(sx, sz) / (2 * PI);
      const v = 0.5 - Math.asin(Math.max(-1, Math.min(1, sy))) / PI;

      const albSrgb = sampleTexBilinear(albedoMap, u, v, [0.72, 0.72, 0.75]);
      const albedo = [toLinear(albSrgb[0]), toLinear(albSrgb[1]), toLinear(albSrgb[2])];

      const ormSample = sampleTexBilinear(ormMap, u, v, [1.0, 0.5, 0.0]);
      const ao = aoMap ? sampleTexBilinear(aoMap, u, v, [1.0, 1.0, 1.0])[0] : ormSample[0];
      const rough = Math.max(0.05, Math.min(1.0, roughMap ? sampleTexBilinear(roughMap, u, v, [0.5, 0.5, 0.5])[0] : ormSample[1]));
      const metal = Math.max(0.0, Math.min(1.0, metalMap ? sampleTexBilinear(metalMap, u, v, [0.0, 0.0, 0.0])[0] : ormSample[2]));

      // Tangent-space frame on unit sphere
      const tLen = Math.hypot(sz, sx) || 1;
      const tx = sz / tLen, ty = 0, tz = -sx / tLen;
      const bx = sy * tz - sz * ty;
      const by = sz * tx - sx * tz;
      const bz = sx * ty - sy * tx;

      const nTex = sampleTexBilinear(normalMap, u, v, [0.5, 0.5, 1.0]);
      const tnX = nTex[0] * 2 - 1;
      const tnY = nTex[1] * 2 - 1;
      const tnZ = nTex[2] * 2 - 1;
      const N = norm3(
        tx * tnX + bx * tnY + sx * tnZ,
        ty * tnX + by * tnY + sy * tnZ,
        tz * tnX + bz * tnY + sz * tnZ,
      );

      const nDotV = Math.max(1e-4, N[2]); // camera at +Z
      const f0 = [
        0.04 + (albedo[0] - 0.04) * metal,
        0.04 + (albedo[1] - 0.04) * metal,
        0.04 + (albedo[2] - 0.04) * metal,
      ];
      const a = rough * rough;
      const a2 = a * a;
      const k = ((rough + 1) * (rough + 1)) * 0.125;

      const evalLight = (L, col) => {
        const nDotL = Math.max(0, N[0] * L[0] + N[1] * L[1] + N[2] * L[2]);
        if (nDotL <= 0) return [0, 0, 0];
        const H = norm3(L[0], L[1], L[2] + 1);
        const nDotH = Math.max(0, N[0] * H[0] + N[1] * H[1] + N[2] * H[2]);
        const hDotV = Math.max(0, H[2]);
        const dDen = nDotH * nDotH * (a2 - 1) + 1;
        const D = a2 / Math.max(PI * dDen * dDen, 1e-6);
        const G = (nDotV / Math.max(nDotV * (1 - k) + k, 1e-6)) * (nDotL / Math.max(nDotL * (1 - k) + k, 1e-6));
        const fres = Math.pow(Math.max(0, 1 - hDotV), 5);
        return [0, 1, 2].map((c) => {
          const F = f0[c] + (1 - f0[c]) * fres;
          const spec = (D * G * F) / Math.max(4 * nDotV * nDotL, 1e-4);
          const diff = (1 - F) * (1 - metal) * albedo[c] / PI;
          return (diff + spec) * col[c] * nDotL;
        });
      };

      const lk = evalLight(keyDir, keyCol);
      const lf = evalLight(fillDir, fillCol);
      const lr = evalLight(rimDir, rimCol);
      const rimEdge = Math.pow(Math.max(0, 1 - nDotV), 3.0) * 0.18;

      for (let c = 0; c < 3; c++) {
        const lin = (albedo[c] * (0.08 + 0.04 * N[1]) * (1 - 0.35 * metal) + rimEdge * rimCol[c]) * ao
          + lk[c] + lf[c] + lr[c];
        // ACES-like filmic rolloff + sRGB encode
        const tm = (lin * (2.51 * lin + 0.03)) / (lin * (2.43 * lin + 0.59) + 0.14);
        rgba[o + c] = Math.round(srgbEncode(tm) * 255);
      }
      rgba[o + 3] = 255;
    }
  }

  return { width: s, height: s, rgba };
}
