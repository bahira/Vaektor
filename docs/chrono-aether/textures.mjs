// CHRONO AETHER — Deterministic Painterly Procedural PBR Texture Generator
// Combines VÆKTOR's native procedural-textures.mjs with hand-crafted classic Squaresoft
// cobblestone, mossy sanctuary stone, brass clockwork, and Farplane obsidian rune textures.

import { generatePBRTextureSet } from '../engine/procedural-textures.mjs';

function hash2(ix, iy, seed) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function tileNoise(u, v, period, seed) {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const i0 = ((x0 % period) + period) % period;
  const i1 = (i0 + 1) % period;
  const j0 = ((y0 % period) + period) % period;
  const j1 = (j0 + 1) % period;
  const n00 = hash2(i0, j0, seed);
  const n10 = hash2(i1, j0, seed);
  const n01 = hash2(i0, j1, seed);
  const n11 = hash2(i1, j1, seed);
  return (n00 + (n10 - n00) * sx) + ((n01 + (n11 - n01) * sx) - (n00 + (n10 - n00) * sx)) * sy;
}

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function u8(v) { return Math.round(clamp01(v) * 255); }

function heightToNormal(height, size, strength = 2.0) {
  const out = new Uint8Array(size * size * 4);
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1))) * strength;
      const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1))) * strength;
      const dz = 1.0;
      const inv = 1 / Math.hypot(dx, dy, dz);
      const o = (y * size + x) * 4;
      out[o] = u8(-dx * inv * 0.5 + 0.5);
      out[o + 1] = u8(-dy * inv * 0.5 + 0.5);
      out[o + 2] = u8(dz * inv * 0.5 + 0.5);
      out[o + 3] = 255;
    }
  }
  return out;
}

export function generateCobblestoneSet(size = 256, seed = 1000) {
  const S = size;
  const albedo = new Uint8Array(S * S * 4);
  const orm = new Uint8Array(S * S * 4);
  const height = new Float32Array(S * S);

  const tiles = 6;
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const row = Math.floor(v * tiles);
      const offU = (u * tiles + (row & 1 ? 0.5 : 0)) % tiles;
      const col = Math.floor(offU);
      const fu = offU - col;
      const fv = v * tiles - row;
      const edge = Math.min(fu, 1 - fu, fv, 1 - fv);
      const mortar = edge < 0.065 ? edge / 0.065 : 1.0;
      const cellVar = hash2(col, row, seed);
      const grain = tileNoise(u, v, 16, seed + 17) * 0.55 + tileNoise(u, v, 32, seed + 53) * 0.45;
      const h = (0.35 + cellVar * 0.22 + grain * 0.25) * (0.35 + 0.65 * mortar);
      const idx = y * S + x;
      height[idx] = h;
      const o = idx * 4;
      const moss = mortar < 0.85 ? (1 - mortar) * 0.42 * tileNoise(u, v, 10, seed + 91) : 0;
      const lum = (0.48 + cellVar * 0.16 + grain * 0.14) * (0.48 + 0.52 * mortar);
      albedo[o] = u8(lum * (1 - moss) * 1.02 + moss * 0.22);
      albedo[o + 1] = u8(lum * (1 - moss) * 0.98 + moss * 0.50);
      albedo[o + 2] = u8(lum * (1 - moss) * 0.90 + moss * 0.26);
      albedo[o + 3] = 255;

      orm[o] = u8(0.45 + 0.55 * mortar);
      orm[o + 1] = u8(0.58 + (1 - grain) * 0.22 + (1 - mortar) * 0.18);
      orm[o + 2] = u8(0.06);
      orm[o + 3] = 255;
    }
  }
  return { width: S, height: S, albedo, normal: heightToNormal(height, S, 1.8), orm };
}

export function generateBrassGearSet(size = 256, seed = 1999) {
  const S = size;
  const albedo = new Uint8Array(S * S * 4);
  const orm = new Uint8Array(S * S * 4);
  const height = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const fine = tileNoise(u, v, 24, seed + 7);
      const streak = tileNoise(u, v * 0.25, 12, seed + 29);
      const dx = Math.abs(((u * 4) % 1) - 0.5);
      const dy = Math.abs(((v * 4) % 1) - 0.5);
      const rivet = Math.hypot(dx - 0.38, dy - 0.38) < 0.06 ? 1.0 : 0.0;
      const seam = (dx > 0.48 || dy > 0.48) ? 0.0 : 1.0;
      const h = clamp01(0.48 + (streak - 0.5) * 0.18 + rivet * 0.28 - (1 - seam) * 0.25);
      const idx = y * S + x;
      height[idx] = h;
      const o = idx * 4;
      const patina = clamp01((fine - 0.58) * 1.8) * (1 - seam * 0.5);
      const lum = (0.74 + (streak - 0.5) * 0.16 + rivet * 0.14) * (0.58 + 0.42 * seam);
      albedo[o] = u8(lum * 0.96 * (1 - patina) + 0.18 * patina);
      albedo[o + 1] = u8(lum * 0.72 * (1 - patina) + 0.54 * patina);
      albedo[o + 2] = u8(lum * 0.32 * (1 - patina) + 0.44 * patina);
      albedo[o + 3] = 255;

      orm[o] = u8(0.5 + 0.5 * seam);
      orm[o + 1] = u8(0.24 + patina * 0.48 + (1 - streak) * 0.12);
      orm[o + 2] = u8(0.88 - patina * 0.45);
      orm[o + 3] = 255;
    }
  }
  return { width: S, height: S, albedo, normal: heightToNormal(height, S, 1.4), orm };
}

export function generateFarplaneRuneSet(size = 256, seed = 7777) {
  const S = size;
  const albedo = new Uint8Array(S * S * 4);
  const orm = new Uint8Array(S * S * 4);
  const height = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const cx = (u - 0.5) * 2;
      const cy = (v - 0.5) * 2;
      const r = Math.hypot(cx, cy);
      const ang = Math.atan2(cy, cx);
      const ring = Math.exp(-Math.pow((r - 0.62) * 18, 2)) + Math.exp(-Math.pow((r - 0.34) * 22, 2));
      const spoke = Math.exp(-Math.pow(Math.sin(ang * 4.0) * 10, 2)) * (r > 0.2 && r < 0.75 ? 1 : 0);
      const rune = clamp01(ring + spoke * 0.75);
      const grain = tileNoise(u, v, 14, seed + 13);
      const idx = y * S + x;
      height[idx] = clamp01(0.45 + grain * 0.22 - rune * 0.20);
      const o = idx * 4;
      albedo[o] = u8(0.10 + grain * 0.08 + rune * 0.72);
      albedo[o + 1] = u8(0.08 + grain * 0.08 + rune * 0.58);
      albedo[o + 2] = u8(0.18 + grain * 0.12 + rune * 0.24);
      albedo[o + 3] = 255;

      orm[o] = u8(0.75 + 0.25 * (1 - rune));
      orm[o + 1] = u8(0.22 + (1 - rune) * 0.20);
      orm[o + 2] = u8(0.32 + rune * 0.65);
      orm[o + 3] = 255;
    }
  }
  return { width: S, height: S, albedo, normal: heightToNormal(height, S, 1.5), orm };
}

export function createGameTextureLibrary() {
  return {
    cobble: generateCobblestoneSet(256, 1000),
    brass: generateBrassGearSet(256, 1999),
    rune: generateFarplaneRuneSet(256, 7777),
    metal: generatePBRTextureSet('brushed-titanium', 128, 42),
    cloth: generatePBRTextureSet('woven-cloth', 128, 99),
  };
}
