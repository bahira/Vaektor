// Zero-dependency Node.js image I/O for ImgToVÆKTOR (PNG/PPM/BMP native + optional PIL fallback).
// Security-hardened: dimension/pixel/inflate limits, mkdtemp isolation, strict base64 vs file separation.

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const MAX_DIM = 16384;
const MAX_PIXELS = 64_000_000;
const PNG_SIG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const VALID_PNG_DEPTHS = Object.freeze({
  0: [1, 2, 4, 8, 16],
  2: [8, 16],
  3: [1, 2, 4, 8],
  4: [8, 16],
  6: [8, 16],
});

function assertImageDimensions(width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError(`Invalid image dimensions: ${width}x${height}`);
  }
  if (width > MAX_DIM || height > MAX_DIM || width * height > MAX_PIXELS) {
    throw new RangeError(`Image dimensions exceed safety limit: ${width}x${height} (max ${MAX_DIM}px edge, ${MAX_PIXELS} pixels)`);
  }
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function isPNG(bytes) {
  if (bytes.length < 8) return false;
  for (let i = 0; i < 8; i++) if (bytes[i] !== PNG_SIG[i]) return false;
  return true;
}

export function decodePNG(input) {
  const bytes = input instanceof Uint8Array
    ? input
    : new Uint8Array(input.buffer ?? input, input.byteOffset ?? 0, input.byteLength ?? input.length);
  if (!isPNG(bytes)) throw new Error('Invalid PNG signature');

  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  let width = 0, height = 0, bitDepth = 8, colorType = 6, interlace = 0;
  let seenIhdr = false;
  let palette = null;
  let trns = null;
  const idatParts = [];

  while (offset + 8 <= bytes.length) {
    const len = dv.getUint32(offset, false);
    const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
    const dataStart = offset + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > bytes.length) throw new Error(`Truncated PNG chunk: ${type}`);
    const chunk = bytes.subarray(dataStart, dataEnd);

    if (type === 'IHDR') {
      if (chunk.length !== 13) throw new Error(`Invalid IHDR chunk length: ${chunk.length}`);
      const cdv = new DataView(chunk.buffer, chunk.byteOffset, chunk.byteLength);
      width = cdv.getUint32(0, false);
      height = cdv.getUint32(4, false);
      bitDepth = chunk[8];
      colorType = chunk[9];
      const compression = chunk[10];
      const filter = chunk[11];
      interlace = chunk[12];
      assertImageDimensions(width, height);
      if (compression !== 0 || filter !== 0) throw new Error('Unsupported PNG compression/filter method');
      if (interlace !== 0) throw new Error('Interlaced (Adam7) PNG is not supported natively');
      const allowed = VALID_PNG_DEPTHS[colorType];
      if (!allowed) throw new Error(`Unsupported PNG color type: ${colorType}`);
      if (!allowed.includes(bitDepth)) {
        throw new Error(`Invalid PNG bit depth ${bitDepth} for color type ${colorType}`);
      }
      seenIhdr = true;
    } else if (type === 'PLTE') {
      palette = chunk;
    } else if (type === 'tRNS') {
      trns = chunk;
    } else if (type === 'IDAT') {
      idatParts.push(chunk);
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }

  if (!seenIhdr || idatParts.length === 0) {
    throw new Error('Malformed PNG: missing IHDR or IDAT');
  }
  if (colorType === 3 && (!palette || palette.length === 0 || palette.length % 3 !== 0)) {
    throw new Error('Indexed PNG missing valid PLTE chunk');
  }

  const chMap = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
  const channels = chMap[colorType];
  const bitsPerPixel = channels * bitDepth;
  const bpp = Math.max(1, Math.floor(bitsPerPixel / 8));
  const stride = Math.ceil((width * bitsPerPixel) / 8);
  const expectedRaw = (stride + 1) * height;
  if (expectedRaw > MAX_PIXELS * 8 + height) {
    throw new RangeError(`PNG decoded byte size exceeds limit: ${expectedRaw}`);
  }

  const totalIdat = idatParts.reduce((s, p) => s + p.length, 0);
  const packed = new Uint8Array(totalIdat);
  let pos = 0;
  for (const p of idatParts) { packed.set(p, pos); pos += p.length; }

  // Strict maxOutputLength blocks deflate zip-bombs
  const raw = zlib.inflateSync(packed, { maxOutputLength: expectedRaw });
  if (raw.length < expectedRaw) {
    throw new Error(`PNG decompressed buffer too short: got ${raw.length}, expected ${expectedRaw}`);
  }

  const scan = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const srcOff = y * (stride + 1) + 1;
    const dstOff = y * stride;
    const prevOff = (y - 1) * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[srcOff + x];
      const a = x >= bpp ? scan[dstOff + x - bpp] : 0;
      const b = y > 0 ? scan[prevOff + x] : 0;
      const c = (x >= bpp && y > 0) ? scan[prevOff + x - bpp] : 0;
      let out;
      if (f === 0) out = val;
      else if (f === 1) out = (val + a) & 0xff;
      else if (f === 2) out = (val + b) & 0xff;
      else if (f === 3) out = (val + ((a + b) >> 1)) & 0xff;
      else if (f === 4) out = (val + paeth(a, b, c)) & 0xff;
      else throw new Error(`Invalid PNG filter byte: ${f}`);
      scan[dstOff + x] = out;
    }
  }

  const rgba = new Uint8ClampedArray(width * height * 4);
  const trnsGray = (colorType === 0 && trns && trns.length >= 2) ? ((trns[0] << 8) | trns[1]) : -1;
  const trnsR = (colorType === 2 && trns && trns.length >= 6) ? ((trns[0] << 8) | trns[1]) : -1;
  const trnsG = (colorType === 2 && trns && trns.length >= 6) ? ((trns[2] << 8) | trns[3]) : -1;
  const trnsB = (colorType === 2 && trns && trns.length >= 6) ? ((trns[4] << 8) | trns[5]) : -1;

  if (bitDepth < 8) {
    const mask = (1 << bitDepth) - 1;
    const scale = 255 / mask;
    for (let y = 0; y < height; y++) {
      const rowOff = y * stride;
      for (let x = 0; x < width; x++) {
        const bitPos = x * bitDepth;
        const byteVal = scan[rowOff + (bitPos >> 3)];
        const shift = 8 - bitDepth - (bitPos & 7);
        const v = (byteVal >> shift) & mask;
        const d = (y * width + x) * 4;
        if (colorType === 0) {
          const g = Math.round(v * scale);
          rgba[d] = g; rgba[d + 1] = g; rgba[d + 2] = g;
          rgba[d + 3] = (v === trnsGray) ? 0 : 255;
        } else {
          const pOff = v * 3;
          rgba[d] = palette[pOff] ?? 0;
          rgba[d + 1] = palette[pOff + 1] ?? 0;
          rgba[d + 2] = palette[pOff + 2] ?? 0;
          rgba[d + 3] = (trns && v < trns.length) ? trns[v] : 255;
        }
      }
    }
  } else {
    const bytesPerSample = bitDepth / 8;
    const readSample = (off) => (bytesPerSample === 2 ? ((scan[off] << 8) | scan[off + 1]) : scan[off]);
    for (let i = 0; i < width * height; i++) {
      const s = i * bpp;
      const d = i * 4;
      if (colorType === 6) {
        rgba[d] = scan[s];
        rgba[d + 1] = scan[s + bytesPerSample];
        rgba[d + 2] = scan[s + 2 * bytesPerSample];
        rgba[d + 3] = scan[s + 3 * bytesPerSample];
      } else if (colorType === 2) {
        const rw = readSample(s), gw = readSample(s + bytesPerSample), bw = readSample(s + 2 * bytesPerSample);
        rgba[d] = scan[s];
        rgba[d + 1] = scan[s + bytesPerSample];
        rgba[d + 2] = scan[s + 2 * bytesPerSample];
        rgba[d + 3] = (rw === trnsR && gw === trnsG && bw === trnsB) ? 0 : 255;
      } else if (colorType === 0) {
        const vw = readSample(s);
        const v = scan[s];
        rgba[d] = v; rgba[d + 1] = v; rgba[d + 2] = v;
        rgba[d + 3] = (vw === trnsGray) ? 0 : 255;
      } else if (colorType === 4) {
        const v = scan[s];
        rgba[d] = v; rgba[d + 1] = v; rgba[d + 2] = v;
        rgba[d + 3] = scan[s + bytesPerSample];
      } else if (colorType === 3) {
        const idx = scan[s];
        const pOff = idx * 3;
        rgba[d] = palette[pOff] ?? 0;
        rgba[d + 1] = palette[pOff + 1] ?? 0;
        rgba[d + 2] = palette[pOff + 2] ?? 0;
        rgba[d + 3] = (trns && idx < trns.length) ? trns[idx] : 255;
      }
    }
  }

  return { width, height, data: rgba };
}

function pngChunk(type, payload) {
  const typeBytes = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBytes, payload]);
  const out = Buffer.allocUnsafe(12 + payload.length);
  out.writeUInt32BE(payload.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), 8 + payload.length);
  return out;
}

export function encodePNG(width, height, rgba) {
  assertImageDimensions(width, height);
  const stride = width * 4;
  if (!rgba || rgba.length < stride * height) {
    throw new RangeError(`RGBA buffer too short for ${width}x${height}`);
  }
  const raw = Buffer.allocUnsafe((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    const srcOff = y * stride;
    for (let i = 0; i < stride; i++) raw[y * (stride + 1) + 1 + i] = rgba[srcOff + i];
  }
  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const idat = zlib.deflateSync(raw, { level: 6 });
  return new Uint8Array(Buffer.concat([
    Buffer.from(PNG_SIG),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]));
}

export function decodePPM(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length < 7 || bytes[0] !== 0x50 || bytes[1] !== 0x36) throw new Error('Only binary P6 PPM is supported');
  let i = 2;
  const tokens = [];
  while (tokens.length < 3 && i < bytes.length) {
    while (i < bytes.length && bytes[i] <= 32) i++;
    if (bytes[i] === 0x23) {
      while (i < bytes.length && bytes[i] !== 10) i++;
      continue;
    }
    let s = '';
    while (i < bytes.length && bytes[i] > 32 && bytes[i] !== 0x23) s += String.fromCharCode(bytes[i++]);
    if (s) tokens.push(Number.parseInt(s, 10));
  }
  if (i < bytes.length && bytes[i] <= 32) i++;
  const [width, height, maxVal] = tokens;
  assertImageDimensions(width, height);
  if (maxVal !== 255) throw new Error(`Unsupported PPM maxVal: ${maxVal}`);
  const needed = width * height * 3;
  if (bytes.length - i < needed) {
    throw new Error(`Truncated PPM payload: got ${bytes.length - i}, expected ${needed}`);
  }
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    rgba[p * 4] = bytes[i + p * 3];
    rgba[p * 4 + 1] = bytes[i + p * 3 + 1];
    rgba[p * 4 + 2] = bytes[i + p * 3 + 2];
    rgba[p * 4 + 3] = 255;
  }
  return { width, height, data: rgba };
}

export function decodeBMP(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length < 54 || bytes[0] !== 0x42 || bytes[1] !== 0x4d) throw new Error('Invalid BMP signature');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const pixelOffset = dv.getUint32(10, true);
  const width = dv.getInt32(18, true);
  const rawHeight = dv.getInt32(22, true);
  if (rawHeight === 0 || rawHeight === -2147483648) throw new RangeError(`Invalid BMP height: ${rawHeight}`);
  const topDown = rawHeight < 0;
  const height = Math.abs(rawHeight);
  assertImageDimensions(width, height);
  const bpp = dv.getUint16(28, true);
  const comp = dv.getUint32(30, true);
  if ((bpp !== 24 && bpp !== 32) || comp !== 0) {
    throw new Error(`Unsupported BMP format: ${bpp} bpp, compression ${comp}`);
  }
  const bytesPerPx = bpp / 8;
  const rowSize = Math.floor((bpp * width + 31) / 32) * 4;
  if (pixelOffset < 54 || pixelOffset + height * rowSize > bytes.length) {
    throw new Error('Truncated or invalid BMP pixel offset/data');
  }
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const srcY = topDown ? y : (height - 1 - y);
    const rowOff = pixelOffset + srcY * rowSize;
    for (let x = 0; x < width; x++) {
      const s = rowOff + x * bytesPerPx;
      const d = (y * width + x) * 4;
      rgba[d + 2] = bytes[s];
      rgba[d + 1] = bytes[s + 1];
      rgba[d] = bytes[s + 2];
      rgba[d + 3] = bytesPerPx === 4 ? bytes[s + 3] : 255;
    }
  }
  return { width, height, data: rgba };
}

async function decodeViaPythonPIL(filePath) {
  const script = [
    'import sys, json',
    'from PIL import Image',
    `Image.MAX_IMAGE_PIXELS = ${MAX_PIXELS}`,
    'im = Image.open(sys.argv[1]).convert("RGBA")',
    `if im.width > ${MAX_DIM} or im.height > ${MAX_DIM}: raise ValueError("Image too large")`,
    'meta = json.dumps([im.width, im.height]).encode()',
    'sys.stdout.buffer.write(len(meta).to_bytes(4, "little"))',
    'sys.stdout.buffer.write(meta)',
    'sys.stdout.buffer.write(im.tobytes())',
  ].join('\n');
  const { stdout } = await execFileAsync('python3', ['-c', script, filePath], {
    encoding: 'buffer',
    maxBuffer: 64 * 1024 * 1024,
    timeout: 15000,
  });
  if (!stdout || stdout.length < 4) throw new Error('PIL decoder returned empty output');
  const hdrLen = stdout.readUInt32LE(0);
  if (4 + hdrLen > stdout.length) throw new Error('PIL decoder returned truncated header');
  const [width, height] = JSON.parse(stdout.subarray(4, 4 + hdrLen).toString('utf8'));
  assertImageDimensions(width, height);
  const raw = stdout.subarray(4 + hdrLen);
  if (raw.length < width * height * 4) throw new Error('PIL decoder returned truncated pixel buffer');
  return { width, height, data: new Uint8ClampedArray(raw.subarray(0, width * height * 4)) };
}

// ---------------------------------------------------------------------------
// OCP/LSP Image Decoder Registry
// ---------------------------------------------------------------------------
const decoderEntries = [];

export function registerImageDecoder(decoder) {
  if (!decoder || typeof decoder !== 'object') throw new TypeError('[imageDecoder] must be an object');
  if (typeof decoder.id !== 'string' || !decoder.id.trim()) throw new TypeError('[imageDecoder] requires id');
  if (typeof decoder.canDecode !== 'function') throw new TypeError('[imageDecoder] requires canDecode(bytes, ext)');
  if (typeof decoder.decode !== 'function') throw new TypeError('[imageDecoder] requires decode(bytes, filePath)');
  const id = decoder.id.trim();
  const idx = decoderEntries.findIndex((d) => d.id === id);
  const frozen = Object.freeze({ priority: decoder.priority ?? 50, ...decoder, id });
  if (idx >= 0) decoderEntries[idx] = frozen;
  else decoderEntries.push(frozen);
  decoderEntries.sort((a, b) => a.priority - b.priority);
  return frozen;
}

export function unregisterImageDecoder(id) {
  const idx = decoderEntries.findIndex((d) => d.id === id);
  if (idx < 0) return false;
  decoderEntries.splice(idx, 1);
  return true;
}

export function listImageDecoders() {
  return Object.freeze(decoderEntries.slice());
}

registerImageDecoder({
  id: 'png',
  priority: 10,
  canDecode: (bytes, ext) => isPNG(bytes) || ext === '.png',
  decode: (bytes) => decodePNG(bytes),
});
registerImageDecoder({
  id: 'bmp',
  priority: 20,
  canDecode: (bytes, ext) => (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) || ext === '.bmp',
  decode: (bytes) => decodeBMP(bytes),
});
registerImageDecoder({
  id: 'ppm',
  priority: 30,
  canDecode: (bytes, ext) => (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x36) || ext === '.ppm',
  decode: (bytes) => decodePPM(bytes),
});
registerImageDecoder({
  id: 'pil-fallback',
  priority: 100,
  canDecode: (bytes) => bytes.length > 0,
  decode: async (bytes, filePath) => {
    if (filePath) return decodeViaPythonPIL(filePath);
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vaektor-img-'));
    try {
      const tmp = path.join(tmpDir, 'input.img');
      await fs.writeFile(tmp, bytes);
      return await decodeViaPythonPIL(tmp);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  },
});

async function dispatchDecode(bytes, ext, filePath) {
  let lastErr = null;
  for (const dec of decoderEntries) {
    if (!dec.canDecode(bytes, ext)) continue;
    try {
      return await dec.decode(bytes, filePath);
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`Could not decode ${filePath || 'image buffer'} with registered decoders (${decoderEntries.map((d) => d.id).join(', ')}): ${lastErr?.message ?? 'no matching decoder'}`);
}

/**
 * Strictly memory-only base64 / data-URL decoder. NEVER reads local files.
 */
export async function decodeBase64ImageRGBA(b64OrDataUrl) {
  if (typeof b64OrDataUrl !== 'string' || b64OrDataUrl.trim().length === 0) {
    throw new TypeError('decodeBase64ImageRGBA expects a non-empty base64 or data URL string');
  }
  const trimmed = b64OrDataUrl.trim();
  let ext = '.bin';
  let payload = trimmed;
  if (trimmed.startsWith('data:')) {
    const comma = trimmed.indexOf(',');
    if (comma === -1) throw new Error('Invalid data URL: missing comma separator');
    const header = trimmed.slice(0, comma);
    if (!/;base64$/i.test(header)) throw new Error('Only base64-encoded image data URLs are supported');
    const mimeMatch = /^data:image\/([a-z0-9+.-]+);base64$/i.exec(header);
    if (mimeMatch) ext = `.${mimeMatch[1].toLowerCase().replace('jpeg', 'jpg')}`;
    payload = trimmed.slice(comma + 1);
  }
  const compact = payload.replace(/\s+/g, '');
  if (compact.length < 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(compact) || compact.length % 4 !== 0) {
    throw new Error('Invalid base64 image payload');
  }
  const bytes = new Uint8Array(Buffer.from(compact, 'base64'));
  return dispatchDecode(bytes, ext, null);
}

/**
 * Strictly file-path loader.
 */
export async function loadImageFileRGBA(filePathInput) {
  if (typeof filePathInput !== 'string' || filePathInput.trim().length === 0) {
    throw new TypeError('loadImageFileRGBA expects a non-empty file path');
  }
  const filePath = path.resolve(filePathInput.trim());
  const bytes = new Uint8Array(await fs.readFile(filePath));
  const ext = path.extname(filePath).toLowerCase();
  return dispatchDecode(bytes, ext, filePath);
}

export async function loadImageRGBA(input) {
  if (typeof input !== 'string' || input.trim().length === 0) {
    throw new TypeError('loadImageRGBA expects a file path, data URL, or base64 string');
  }
  const trimmed = input.trim();
  if (trimmed.startsWith('data:')) return decodeBase64ImageRGBA(trimmed);
  const compact = trimmed.replace(/\s+/g, '');
  const looksLikeBase64 = compact.length >= 64
    && compact.length % 4 === 0
    && /^[A-Za-z0-9+/]+={0,2}$/.test(compact)
    && !/\.(png|jpe?g|webp|gif|bmp|ppm|svg|xyz)$/i.test(compact);
  if (looksLikeBase64) return decodeBase64ImageRGBA(trimmed);
  return loadImageFileRGBA(trimmed);
}

export const RIGMESH_ASSET_PRESETS = Object.freeze({
  'vanguard-sentinel': Object.freeze({
    name: 'Vanguard Sentinel',
    front: 'docs/assets/rig-vanguard-front.png',
    back: 'docs/assets/rig-vanguard-back.png',
    skeletonType: 'humanoid',
    suggestedMode: 'articulated',
  }),
  'aurelia-seraph': Object.freeze({
    name: 'AURELIA Seraph',
    front: 'docs/assets/rig-aurelia-front.png',
    back: 'docs/assets/rig-aurelia-back.png',
    skeletonType: 'winged',
    suggestedMode: 'articulated',
  }),
  'titan-ix': Object.freeze({
    name: 'TITAN-IX',
    front: 'docs/assets/rig-titan-front.png',
    back: 'docs/assets/rig-titan-back.png',
    skeletonType: 'mech',
    suggestedMode: 'articulated',
  }),
  'fenrir-07': Object.freeze({
    name: 'FENRIR-07',
    front: 'docs/assets/rig-fenrir-side.png',
    back: null,
    skeletonType: 'quadruped',
    suggestedMode: 'articulated',
  }),
});

export const RIGMESH_ASSET_PRESET_IDS = Object.freeze(Object.keys(RIGMESH_ASSET_PRESETS));
