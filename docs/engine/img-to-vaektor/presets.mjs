// Built-in procedural preset images & OCP/LSP preset registry (Single Responsibility).
// Zero DOM / Node dependencies; isomorphic across Node and browsers.

import { createRegistry } from './registry.mjs';
import { clamp, clampByte } from './analyzer.mjs';

function blendPx(data, w, h, x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= w || y >= h || a <= 0) return;
  const i = (y * w + x) * 4;
  const sa = clamp(a, 0, 255) / 255;
  const da = data[i + 3] / 255;
  const oa = sa + da * (1 - sa);
  if (oa <= 1e-6) return;
  data[i] = clampByte((r * sa + data[i] * da * (1 - sa)) / oa);
  data[i + 1] = clampByte((g * sa + data[i + 1] * da * (1 - sa)) / oa);
  data[i + 2] = clampByte((b * sa + data[i + 2] * da * (1 - sa)) / oa);
  data[i + 3] = clampByte(oa * 255);
}

function normCoord(i, s) {
  return s > 1 ? (i / (s - 1)) * 2 - 1 : 0;
}

function validatePreset(item) {
  if (typeof item.name !== 'string' || !item.name.trim()) {
    throw new TypeError(`[preset] "${item.id}" requires non-empty string name`);
  }
  if (typeof item.suggestedMode !== 'string' || !item.suggestedMode.trim()) {
    throw new TypeError(`[preset] "${item.id}" requires suggestedMode string`);
  }
  if (typeof item.generate !== 'function') {
    throw new TypeError(`[preset] "${item.id}" requires generate(size) function`);
  }
}

export const presetRegistry = createRegistry('preset', validatePreset);

presetRegistry.register({
  id: 'neon-crest',
  name: 'Neon Crest',
  suggestedMode: 'extrude',
  defaultSegmentBackground: true,
  generate(s) {
    const data = new Uint8ClampedArray(s * s * 4);
    for (let y = 0; y < s; y++) {
      const ny = normCoord(y, s);
      for (let x = 0; x < s; x++) {
        const nx = normCoord(x, s);
        const ax = Math.abs(nx);
        const r = Math.hypot(nx, ny);
        const hex = Math.max(ax * 0.866 + Math.abs(ny) * 0.5, Math.abs(ny));
        const inWing = ax > 0.36 && ax < 0.86 && Math.abs(ny + ax * 0.38 - 0.14) < 0.24 - ax * 0.12;
        const inCrest = hex < 0.72 && (ny < 0.64 || ax < 0.45);
        const inCrown = ax < 0.42 && ny < -0.25 && ny > -0.82 && Math.abs(ny + 0.58 - ax * 0.7) < 0.2;
        if (!inCrest && !inWing && !inCrown) continue;

        let R = 28, G = 34, B = 48;
        const bevel = clamp(1 - Math.abs(hex - 0.62) * 5.0, 0, 1);
        const plate = Math.sin(nx * 14) * Math.cos(ny * 10) * 0.5 + 0.5;
        R += bevel * 85 + plate * 20;
        G += bevel * 96 + plate * 24;
        B += bevel * 120 + plate * 34;

        if (inWing) {
          R = 235 * (1 - ax * 0.3) + 25;
          G = 72 + (1 - Math.abs(ny)) * 45;
          B = 22 + plate * 18;
        }
        if (Math.abs(ny + 0.04) < 0.16 && ax < 0.52) {
          R = 14; G = 18; B = 26;
          if (Math.abs(ny + 0.03 - ax * 0.18) < 0.055 && ax > 0.09 && ax < 0.44) {
            R = 18; G = 238; B = 255;
          }
        }
        if (r < 0.23 && ny > 0.1) {
          const core = clamp(1 - r / 0.23, 0, 1);
          R = 255;
          G = 235 * core + 88 * (1 - core);
          B = 190 * core + 16 * (1 - core);
        }
        if (ax < 0.065 && ny > -0.68 && ny < 0.58) {
          R = 248; G = 186; B = 68;
        }
        blendPx(data, s, s, x, y, R, G, B, 255);
      }
    }
    return { width: s, height: s, data };
  },
});

presetRegistry.register({
  id: 'volcanic-island',
  name: 'Volcanic Island',
  suggestedMode: 'relief',
  defaultSegmentBackground: false,
  generate(s) {
    const data = new Uint8ClampedArray(s * s * 4);
    for (let y = 0; y < s; y++) {
      const ny = normCoord(y, s);
      for (let x = 0; x < s; x++) {
        const nx = normCoord(x, s);
        const r = Math.hypot(nx * 1.04, ny * 1.08);
        const ridge = Math.sin(Math.atan2(ny, nx) * 5 + r * 3.5) * 0.08
          + Math.sin(nx * 7.2 + ny * 4.1) * 0.05
          + Math.cos(nx * 12.7 - ny * 11.3) * 0.025;
        const h = clamp(1.02 - r * 1.18 + ridge, 0, 1);
        const caldera = r < 0.21 ? clamp((0.21 - r) / 0.21, 0, 1) : 0;

        let R, G, B;
        if (h < 0.28) {
          const t = h / 0.28;
          R = 8 + t * 18; G = 28 + t * 88; B = 64 + t * 110;
        } else if (h < 0.36) {
          const t = (h - 0.28) / 0.08;
          R = 140 * (1 - t) + 74 * t; G = 195 * (1 - t) + 64 * t; B = 205 * (1 - t) + 52 * t;
        } else if (h < 0.56) {
          const t = (h - 0.36) / 0.20;
          R = 32 + t * 38; G = 96 + t * 52 + ridge * 80; B = 42 + t * 12;
        } else if (h < 0.78) {
          const t = (h - 0.56) / 0.22;
          R = 72 + t * 54 + ridge * 90; G = 66 + t * 42 + ridge * 60; B = 64 + t * 36;
        } else {
          const t = (h - 0.78) / 0.22;
          R = 135 + t * 105; G = 78 + t * 32; B = 54 + t * 12;
        }
        const vein = Math.abs(Math.sin(Math.atan2(ny, nx) * 4 + r * 5.2)) < 0.09 && r > 0.16 && r < 0.58;
        if (caldera > 0.12 || vein) {
          const glow = caldera > 0.12 ? clamp(caldera * 1.4, 0, 1) : 0.78;
          R = R * (1 - glow) + 255 * glow;
          G = G * (1 - glow) + (110 + 135 * glow) * glow;
          B = B * (1 - glow) + (16 + 72 * glow * glow) * glow;
        }
        const shade = clamp(0.88 - (nx + ny) * 0.16, 0.65, 1.2);
        blendPx(data, s, s, x, y, R * shade, G * shade, B * shade, 255);
      }
    }
    return { width: s, height: s, data };
  },
});

presetRegistry.register({
  id: 'cyber-emblem',
  name: 'Cyber Shrine',
  suggestedMode: 'depth-layers',
  defaultSegmentBackground: false,
  generate(s) {
    const data = new Uint8ClampedArray(s * s * 4);
    for (let y = 0; y < s; y++) {
      const ny = normCoord(y, s);
      for (let x = 0; x < s; x++) {
        const nx = normCoord(x, s);
        const sky = clamp((ny + 1) * 0.5, 0, 1);
        let R = 14 + sky * 62;
        let G = 16 + sky * 32;
        let B = 42 + sky * 78;

        const dm = Math.hypot(nx - 0.02, ny + 0.24);
        if (dm < 0.42) {
          const m = clamp(1 - dm / 0.42, 0, 1);
          R = 255; G = 162 + m * 82; B = 104 + m * 102;
        } else if (dm < 0.65) {
          const h = Math.pow(1 - (dm - 0.42) / 0.23, 2) * 0.45;
          R += 255 * h; G += 105 * h; B += 70 * h;
        }
        const mt = 0.26 - Math.abs(nx * 0.65) - Math.sin(nx * 9.0) * 0.08 + Math.cos(nx * 4.5) * 0.05;
        if (ny > mt) { R = 24; G = 22; B = 48; }
        if (ny > 0.44) {
          const wave = Math.sin(ny * 58 + nx * 6) * 0.5 + 0.5;
          const refGlow = Math.exp(-nx * nx * 6.5) * wave * 0.65;
          R = 16 + refGlow * 238; G = 24 + refGlow * 124; B = 46 + refGlow * 86;
        }
        const ax = Math.abs(nx);
        const pillar = Math.abs(ax - 0.34) < 0.055 && ny > -0.18 && ny < 0.72;
        const lintelTop = ny > -0.32 - ax * ax * 0.14 && ny < -0.20 - ax * ax * 0.12 && ax < 0.68;
        const lintelMid = ny > -0.08 && ny < 0.01 && ax < 0.54;
        const plaque = ax < 0.075 && ny > -0.24 && ny < -0.05;
        if (pillar || lintelTop || lintelMid) {
          R = 238; G = 52; B = 28;
          if (lintelTop && ny < -0.26 - ax * ax * 0.14) { R = 28; G = 22; B = 30; }
        }
        if (plaque) { R = 24; G = 20; B = 26; }
        if (ax < 0.032 && ny > -0.20 && ny < -0.09) { R = 250; G = 212; B = 104; }
        blendPx(data, s, s, x, y, R, G, B, 255);
      }
    }
    return { width: s, height: s, data };
  },
});

presetRegistry.register({
  id: 'orbital-relic',
  name: 'Orbital Relic',
  suggestedMode: 'voxel',
  defaultSegmentBackground: true,
  generate(s) {
    const data = new Uint8ClampedArray(s * s * 4);
    const g = 16;
    const rows = [
      '.......CC.......',
      '......CWWC......',
      '......CWWC......',
      '.....BWWWWB.....',
      '.....BGOOGB.....',
      '....BBGWWGBB....',
      '..BBBSBWWBSBBB..',
      '.BWWBSBWWBSBWWB.',
      'BWWBSBBWWBBSBWWB',
      'BOBSBBWWWWBBSBOB',
      'BO.B.BWWWWB.B.OB',
      '.....BSSSSB.....',
      '....O.BSSB.O....',
      '....Y..OO..Y....',
      '.......YY.......',
      '.......CC.......',
    ];
    const pal = {
      C: [34, 211, 238, 255],
      W: [232, 240, 248, 255],
      B: [58, 76, 108, 255],
      S: [110, 128, 152, 255],
      G: [20, 28, 44, 255],
      O: [255, 92, 28, 255],
      Y: [255, 226, 98, 255],
    };
    for (let y = 0; y < s; y++) {
      const gy = Math.min(g - 1, Math.floor((y / s) * g));
      for (let x = 0; x < s; x++) {
        const gx = Math.min(g - 1, Math.floor((x / s) * g));
        const c = pal[rows[gy][gx]];
        if (!c) continue;
        const fx = ((x / s) * g) % 1;
        const fy = ((y / s) * g) % 1;
        const shade = (fx < 0.1 || fy < 0.1) ? 1.09 : ((fx > 0.9 || fy > 0.9) ? 0.86 : 1.0);
        blendPx(data, s, s, x, y, c[0] * shade, c[1] * shade, c[2] * shade, c[3]);
      }
    }
    return { width: s, height: s, data };
  },
});

export const IMG_TO_VAEKTOR_PRESETS = presetRegistry.ids();

export function registerPreset(preset) {
  return presetRegistry.register(preset);
}

export function listPresets() {
  return presetRegistry.list();
}

export function createPresetImage(preset = 'neon-crest', size = 96, registry = presetRegistry) {
  const s = clamp(Math.round(Number.isFinite(size) ? size : 96), 24, 256);
  const def = registry.get(preset) ?? registry.get('neon-crest') ?? registry.list()[0];
  if (!def) throw new RangeError('No presets registered');
  const img = def.generate(s);
  return {
    width: img.width,
    height: img.height,
    data: img.data,
    name: def.name,
    suggestedMode: def.suggestedMode,
    defaultSegmentBackground: def.defaultSegmentBackground !== false,
  };
}
