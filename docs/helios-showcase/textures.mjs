// Procedural 512x512 mipmapped RGBA8 PBR texture generator for HELIOS-IX.
// Zero network fetches, zero external assets, deterministic seeded synthesis.

const TEX_SIZE = 512;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2i(ix, iy, seed) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Tileable value noise with integer period so all textures wrap seamlessly.
function valueNoiseTile(u, v, period, seed) {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const i0 = ((x0 % period) + period) % period;
  const j0 = ((y0 % period) + period) % period;
  const i1 = (i0 + 1) % period;
  const j1 = (j0 + 1) % period;
  const n00 = hash2i(i0, j0, seed);
  const n10 = hash2i(i1, j0, seed);
  const n01 = hash2i(i0, j1, seed);
  const n11 = hash2i(i1, j1, seed);
  return lerp(lerp(n00, n10, sx), lerp(n01, n11, sx), sy);
}

function fbmTile(u, v, basePeriod, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let p = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoiseTile(u, v, p, seed + o * 101);
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / norm;
}

function ridgeFbmTile(u, v, basePeriod, octaves, seed) {
  let sum = 0;
  let amp = 0.55;
  let norm = 0;
  let p = basePeriod;
  for (let o = 0; o < octaves; o++) {
    const n = valueNoiseTile(u, v, p, seed + o * 173);
    const r = 1.0 - Math.abs(n * 2.0 - 1.0);
    sum += amp * r * r;
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / norm;
}

// Tileable cellular F2-F1 edge distance for sharp crinkled foil facets.
function voronoiCreaseTile(u, v, cells, seed) {
  const x = u * cells;
  const y = v * cells;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let d1 = 1e9;
  let d2 = 1e9;
  let id = 0;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = (((ix + ox) % cells) + cells) % cells;
      const cy = (((iy + oy) % cells) + cells) % cells;
      const px = ix + ox + 0.15 + 0.70 * hash2i(cx, cy, seed);
      const py = iy + oy + 0.15 + 0.70 * hash2i(cx, cy, seed + 37);
      const dx = px - x;
      const dy = py - y;
      const d = Math.hypot(dx, dy);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        id = hash2i(cx, cy, seed + 91);
      } else if (d < d2) {
        d2 = d;
      }
    }
  }
  return { d1, edge: d2 - d1, id };
}

function heightToNormalRGBA(height, size, strength) {
  const out = new Uint8Array(size * size * 4);
  const at = (x, y) => height[(((y % size) + size) % size) * size + (((x % size) + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // 3x3 Sobel gradient with toroidal wrap
      const tl = at(x - 1, y - 1);
      const t = at(x, y - 1);
      const tr = at(x + 1, y - 1);
      const l = at(x - 1, y);
      const r = at(x + 1, y);
      const bl = at(x - 1, y + 1);
      const b = at(x, y + 1);
      const br = at(x + 1, y + 1);
      const gx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const gy = (bl + 2 * b + br) - (tl + 2 * t + tr);
      let nx = -gx * strength;
      let ny = -gy * strength;
      let nz = 1.0;
      const inv = 1.0 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;
      const i = (y * size + x) * 4;
      out[i] = Math.round(clamp01(nx * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round(clamp01(ny * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round(clamp01(nz * 0.5 + 0.5) * 255);
      out[i + 3] = 255;
    }
  }
  return out;
}

function toByte(v) {
  return Math.round(clamp01(v) * 255);
}

// ---------------------------------------------------------------------------
// 1. FLOOR: wet dark basalt/concrete hangar deck
//    albedo.rgba: RGB = sRGB color, A = puddle mask (0 dry .. 1 standing water)
//    rough.rgba:  R = roughness (0.72 dry, 0.06 puddle), G = metalness, B = AO, A = height
// ---------------------------------------------------------------------------
function buildFloorSet(size = TEX_SIZE) {
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const i4 = idx * 4;

      // 4x4 concrete/basalt slabs
      const sx = u * 4.0;
      const sy = v * 4.0;
      const slabX = Math.floor(sx);
      const slabY = Math.floor(sy);
      const fx = sx - slabX;
      const fy = sy - slabY;
      const edgeDist = Math.min(fx, 1 - fx, fy, 1 - fy);
      const slabTone = hash2i(slabX, slabY, 17) * 0.08 - 0.04;

      // Micro-grain & weathered aggregate
      const macro = fbmTile(u, v, 4, 4, 31);
      const micro = fbmTile(u, v, 32, 3, 97);
      const speck = hash2i(x, y, 211);
      const grain = (macro - 0.5) * 0.14 + (micro - 0.5) * 0.08 + (speck - 0.5) * 0.03;

      // Recessed expansion joints with bevel
      const jointMask = 1.0 - smoothstep(0.008, 0.022, edgeDist);
      const jointCore = 1.0 - smoothstep(0.002, 0.009, edgeDist);

      // Subtle painted amber/slate hazard strip along v ~ 0.11..0.16
      const inBand = v > 0.105 && v < 0.158;
      const inEdgeLine = (v > 0.092 && v <= 0.105) || (v >= 0.158 && v < 0.171);
      const chevron = ((u * 12.0 + v * 6.0) % 1.0) < 0.48;
      const wear = fbmTile(u, v, 16, 3, 401);
      const paintAlpha = (inBand && chevron ? 0.88 : inEdgeLine ? 0.55 : 0.0) * smoothstep(0.28, 0.55, wear + 0.18) * (1.0 - jointMask);

      // Recessed perforated steel drainage grate along u ~ 0.46..0.54
      const inDrainFrame = u > 0.455 && u < 0.545;
      const inDrainWell = u > 0.468 && u < 0.532;
      const slotY = (v * 36.0) % 1.0;
      const slotX = ((u - 0.468) / 0.064 * 4.0) % 1.0;
      const inSlot = inDrainWell && slotY > 0.24 && slotY < 0.76 && slotX > 0.16 && slotX < 0.84;
      const isGrateMetal = inDrainFrame && !inSlot;

      // Puddle heightfield — broad organic rain puddles pooling away from the grate
      const pField = fbmTile(u, v, 2, 5, 613) * 0.72 + fbmTile(u, v, 6, 3, 733) * 0.28;
      const puddleRaw = smoothstep(0.45, 0.58, pField + (1.0 - jointCore) * 0.04);
      const puddle = puddleRaw * (inDrainFrame ? 0.15 : 1.0) * (1.0 - jointCore * 0.5);
      const dampHalo = smoothstep(0.32, 0.49, pField) * (1.0 - puddle);

      // Base basalt dark concrete RGB (cool slate-charcoal so amber/cyan lights pop)
      let r = 0.088 + slabTone + grain * 0.18;
      let g = 0.095 + slabTone + grain * 0.19;
      let b = 0.112 + slabTone + grain * 0.22;

      // Subtle slate technical lane wash
      if (u > 0.41 && u < 0.59 && !inDrainFrame) {
        r *= 0.82; g *= 0.86; b *= 0.92;
      }

      // Painted amber / slate warning band
      if (paintAlpha > 0) {
        if (inBand) {
          r = lerp(r, 0.78, paintAlpha * 0.82);
          g = lerp(g, 0.52, paintAlpha * 0.82);
          b = lerp(b, 0.10, paintAlpha * 0.82);
        } else {
          r = lerp(r, 0.34, paintAlpha * 0.65);
          g = lerp(g, 0.38, paintAlpha * 0.65);
          b = lerp(b, 0.42, paintAlpha * 0.65);
        }
      }

      // Metal drain grate
      let metal = 0.0;
      let ao = 1.0 - jointCore * 0.72 - jointMask * 0.24;
      let h = 0.52 + grain * 0.18 - jointMask * 0.22 - jointCore * 0.25;

      if (inDrainFrame) {
        if (inSlot) {
          r = 0.015; g = 0.018; b = 0.022;
          metal = 0.15;
          ao = 0.16;
          h = 0.04;
        } else {
          const rib = inDrainWell ? 0.28 : 0.22;
          r = rib + (micro - 0.5) * 0.06;
          g = rib * 1.03 + (micro - 0.5) * 0.06;
          b = rib * 1.10 + (micro - 0.5) * 0.06;
          metal = 0.86;
          ao = 0.88;
          h = inDrainWell ? 0.48 : 0.56;
        }
      }

      // Wet darkening in damp halos and puddles
      const wetDark = 1.0 - puddle * 0.42 - dampHalo * 0.20;
      r *= wetDark;
      g *= wetDark;
      b *= wetDark;

      // Roughness: dry basalt 0.72 -> damp 0.38 -> mirror puddle 0.06
      let ro = 0.72 + (macro - 0.5) * 0.10;
      if (paintAlpha > 0) ro = lerp(ro, 0.44, paintAlpha);
      if (isGrateMetal) ro = 0.34 + (micro - 0.5) * 0.08;
      ro = lerp(ro, 0.36, dampHalo * 0.8);
      ro = lerp(ro, 0.06, puddle);

      // Smooth out height inside standing water puddles so reflection is mirror-flat
      h = lerp(h, 0.50, puddle * 0.92);
      height[idx] = h;

      albedo[i4] = toByte(r);
      albedo[i4 + 1] = toByte(g);
      albedo[i4 + 2] = toByte(b);
      albedo[i4 + 3] = toByte(puddle);

      rough[i4] = toByte(ro);
      rough[i4 + 1] = toByte(metal);
      rough[i4 + 2] = toByte(ao);
      rough[i4 + 3] = toByte(h);
    }
  }

  return {
    albedo,
    normal: heightToNormalRGBA(height, size, 5.2),
    rough,
  };
}

// ---------------------------------------------------------------------------
// 2. TITANIUM: brushed aerospace panels, recessed seams, countersunk rivets, wear
// ---------------------------------------------------------------------------
function buildTitaniumSet(size = TEX_SIZE) {
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  // Panel grid edges (asymmetric industrial paneling)
  const vSeams = [0.0, 0.32, 0.68, 1.0];
  const hSeams = [0.0, 0.50, 1.0];
  const panelEdgeDist = (val, seams) => {
    let minD = 1;
    for (let k = 0; k < seams.length; k++) {
      const d = Math.abs(val - seams[k]);
      if (d < minD) minD = d;
    }
    return minD;
  };
  const panelIdx = (val, seams) => {
    for (let k = 0; k < seams.length - 1; k++) {
      if (val >= seams[k] && val < seams[k + 1]) return k;
    }
    return 0;
  };

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const i4 = idx * 4;

      const px = panelIdx(u, vSeams);
      const py = panelIdx(v, hSeams);
      const pRand = hash2i(px, py, 307);

      const dV = panelEdgeDist(u, vSeams);
      const dH = panelEdgeDist(v, hSeams);
      const dMin = Math.min(dV, dH);

      const seam = 1.0 - smoothstep(0.0025, 0.009, dMin);
      const bevel = 1.0 - smoothstep(0.006, 0.022, dMin);
      const edgeWear = smoothstep(0.028, 0.008, dMin) * (0.45 + 0.55 * fbmTile(u, v, 24, 2, 521));

      // Fine anisotropic brushed grain along X (clean aerospace finish, minimal blotches)
      const brush1 = valueNoiseTile(u * 0.25, v, 64, 71);
      const brush2 = valueNoiseTile(u, v, 128, 83) * 0.40;
      const brush = (brush1 * 0.65 + brush2 * 0.35) - 0.5;

      // Subtle wear micro-scratches
      const scratchN = ridgeFbmTile(u * 1.0, v * 0.25, 8, 3, 919);
      const scratch = smoothstep(0.89, 0.97, scratchN) * 0.24;

      // Compact crisp machined titanium button rivets lining panel edges (positive dome, zero hollow donuts!)
      let rivetBump = 0;
      let rivetAO = 0;
      let rivetSpec = 0;
      const rivetSpacing = 1 / 16;
      const alongV = (u % rivetSpacing) / rivetSpacing;
      const alongH = (v % rivetSpacing) / rivetSpacing;
      const rEdgeOffset = 0.024;
      const rMax = 0.0052;
      if (Math.abs(dH - rEdgeOffset) < 0.009 && dV > 0.032) {
        const rd = Math.hypot((alongV - 0.5) * rivetSpacing, dH - rEdgeOffset);
        if (rd < rMax * 1.45) {
          if (rd < rMax) {
            const t = rd / rMax;
            rivetBump = Math.cos(t * Math.PI * 0.5) * 0.20;
            rivetSpec = 0.08 * (1.0 - t * t);
          } else {
            rivetAO = 0.14 * (1.0 - smoothstep(rMax, rMax * 1.45, rd));
          }
        }
      }
      if (Math.abs(dV - rEdgeOffset) < 0.009 && dH > 0.032) {
        const rd = Math.hypot(dV - rEdgeOffset, (alongH - 0.5) * rivetSpacing);
        if (rd < rMax * 1.45) {
          if (rd < rMax) {
            const t = rd / rMax;
            rivetBump = Math.max(rivetBump, Math.cos(t * Math.PI * 0.5) * 0.20);
            rivetSpec = Math.max(rivetSpec, 0.08 * (1.0 - t * t));
          } else {
            rivetAO = Math.max(rivetAO, 0.14 * (1.0 - smoothstep(rMax, rMax * 1.45, rd)));
          }
        }
      }

      const smudge = fbmTile(u, v, 4, 3, 443);
      const tone = 0.58 + (pRand - 0.5) * 0.10 + brush * 0.09 - (smudge - 0.5) * 0.04 + edgeWear * 0.12 + scratch * 0.08 + rivetSpec;
      const r = tone * 0.95;
      const g = tone * 0.98;
      const b = tone * 1.04;

      const ao = clamp01(1.0 - seam * 0.58 - bevel * 0.10 - rivetAO);
      const h = clamp01(0.58 + brush * 0.05 - seam * 0.34 - bevel * 0.05 + rivetBump - scratch * 0.05);
      const ro = clamp01(0.30 + (smudge - 0.5) * 0.08 - edgeWear * 0.08 + brush * 0.05 + seam * 0.26 - rivetSpec * 0.9);

      height[idx] = h;
      albedo[i4] = toByte(r);
      albedo[i4 + 1] = toByte(g);
      albedo[i4 + 2] = toByte(b);
      albedo[i4 + 3] = 255;

      rough[i4] = toByte(ro);
      rough[i4 + 1] = toByte(0.92 - seam * 0.30);
      rough[i4 + 2] = toByte(ao);
      rough[i4 + 3] = toByte(h);
    }
  }

  return {
    albedo,
    normal: heightToNormalRGBA(height, size, 4.2),
    rough,
  };
}

// ---------------------------------------------------------------------------
// 3. KAPTON: crinkled gold MLI thermal foil (Voronoi crease + ridge noise)
// ---------------------------------------------------------------------------
function buildKaptonSet(size = TEX_SIZE) {
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const i4 = idx * 4;

      const c1 = voronoiCreaseTile(u, v, 8, 131);
      const c2 = voronoiCreaseTile(u, v, 16, 277);
      const ridge = ridgeFbmTile(u, v, 6, 4, 593);
      const crinkle = (1.0 - smoothstep(0.0, 0.24, c1.edge)) * 0.55
        + (1.0 - smoothstep(0.0, 0.22, c2.edge)) * 0.30
        + ridge * 0.45;
      const h = clamp01(0.18 + 0.72 * (1.0 - Math.min(1.0, crinkle * 0.85)));
      const creaseDark = smoothstep(0.0, 0.14, Math.min(c1.edge, c2.edge));

      // Warm gold-amber-copper Kapton tint shifting gently per facet
      const tint = c1.id * 0.22 + c2.id * 0.10;
      const r = 0.94 + tint * 0.06;
      const g = 0.62 + tint * 0.32 - (1 - creaseDark) * 0.16;
      const b = 0.12 + tint * 0.14;

      const ro = clamp01(0.15 + (1 - creaseDark) * 0.18 + ridge * 0.08);
      const ao = clamp01(0.55 + 0.45 * creaseDark);

      height[idx] = h;
      albedo[i4] = toByte(r);
      albedo[i4 + 1] = toByte(g);
      albedo[i4 + 2] = toByte(b);
      albedo[i4 + 3] = 255;

      rough[i4] = toByte(ro);
      rough[i4 + 1] = toByte(0.97);
      rough[i4 + 2] = toByte(ao);
      rough[i4 + 3] = toByte(h);
    }
  }

  return {
    albedo,
    normal: heightToNormalRGBA(height, size, 9.5),
    rough,
  };
}

// ---------------------------------------------------------------------------
// 4. CARBON: 2x2 diagonal carbon-fiber twill weave
// ---------------------------------------------------------------------------
function buildCarbonSet(size = TEX_SIZE) {
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  const cells = 32;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const i4 = idx * 4;

      const cx = u * cells;
      const cy = v * cells;
      const ix = Math.floor(cx);
      const iy = Math.floor(cy);
      const fx = cx - ix;
      const fy = cy - iy;

      // 2x2 twill rule
      const isWarp = (((ix + iy) & 3) < 2);
      const along = isWarp ? fy : fx;
      const across = isWarp ? fx : fy;
      const arch = Math.sin(along * Math.PI);
      const crown = Math.sin(across * Math.PI);
      const strand = Math.sin(across * Math.PI * 10.0) * 0.08;
      const h = clamp01(0.28 + 0.54 * arch * (0.45 + 0.55 * crown) + strand * 0.35);

      const base = isWarp ? 0.125 + 0.075 * crown : 0.068 + 0.055 * crown;
      const sheen = strand * 0.09;
      const r = base + sheen;
      const g = base * 1.06 + sheen;
      const b = base * 1.18 + sheen;

      const ro = clamp01(isWarp ? 0.22 + (1 - crown) * 0.14 : 0.30 + (1 - crown) * 0.16);
      const ao = clamp01(0.55 + 0.45 * arch * crown);

      height[idx] = h;
      albedo[i4] = toByte(r);
      albedo[i4 + 1] = toByte(g);
      albedo[i4 + 2] = toByte(b);
      albedo[i4 + 3] = 255;

      rough[i4] = toByte(ro);
      rough[i4 + 1] = toByte(0.18);
      rough[i4 + 2] = toByte(ao);
      rough[i4 + 3] = toByte(h);
    }
  }

  return {
    albedo,
    normal: heightToNormalRGBA(height, size, 6.2),
    rough,
  };
}

// ---------------------------------------------------------------------------
// 5. FABRIC: woven technical warning banner (XPBD cloth + backlit SSS)
//    albedo.a stores SSS translucency weight (amber brighter than obsidian)
// ---------------------------------------------------------------------------
function buildFabricSet(size = TEX_SIZE) {
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const i4 = idx * 4;

      // Ripstop cross-hatch weave
      const w1 = Math.sin(u * Math.PI * 192.0) * 0.5 + 0.5;
      const w2 = Math.sin(v * Math.PI * 192.0) * 0.5 + 0.5;
      const ripX = Math.abs((u * 16.0) % 1.0 - 0.5) < 0.04 ? 0.18 : 0.0;
      const ripY = Math.abs((v * 24.0) % 1.0 - 0.5) < 0.04 ? 0.18 : 0.0;
      const weave = 0.40 + 0.28 * (w1 * 0.5 + w2 * 0.5) + Math.max(ripX, ripY);

      const wear = (fbmTile(u, v, 8, 3, 881) - 0.5) * 0.08;
      const border = u < 0.055 || u > 0.945;
      const rail = (u > 0.095 && u < 0.115) || (u > 0.885 && u < 0.905);
      const topChev = v > 0.025 && v < 0.135;
      const botChev = v > 0.82 && v < 0.955;
      const stripe = ((u * 6.0 + v * 8.5) % 1.0) < 0.50;
      const fineDash = ((u * 18.0) % 1.0) < 0.62;
      const stitchH = Math.abs(v - 0.15) < 0.004 || Math.abs(v - 0.80) < 0.004 || Math.abs(v - 0.56) < 0.004;

      let r = 0.095;
      let g = 0.112;
      let b = 0.138;
      let sss = 0.24;

      if (topChev || botChev) {
        if (stripe) {
          r = 0.90; g = 0.58; b = 0.09;
          sss = 0.94;
        } else {
          r = 0.065; g = 0.072; b = 0.088;
          sss = 0.15;
        }
      } else if (v > 0.22 && v < 0.236 && u > 0.15 && u < 0.85 && fineDash) {
        // Fine technical slate-white datum rule
        r = 0.66; g = 0.72; b = 0.79;
        sss = 0.58;
      } else if (v > 0.28 && v < 0.305 && u > 0.16 && u < 0.84) {
        // Clean amber warning accent bar
        r = 0.90; g = 0.58; b = 0.10;
        sss = 0.92;
      } else if (v > 0.34 && v < 0.44 && u > 0.16 && u < 0.84) {
        // Bold aerospace amber emblem field with crisp horizontal center slot & chevron ticks
        const innerCut = v > 0.376 && v < 0.404 && u > 0.24 && u < 0.76;
        const sidePip = u > 0.16 && u < 0.205;
        if (innerCut) {
          r = 0.075; g = 0.088; b = 0.11;
          sss = 0.16;
        } else if (sidePip) {
          r = 0.78; g = 0.82; b = 0.86;
          sss = 0.68;
        } else {
          r = 0.92; g = 0.60; b = 0.11;
          sss = 0.95;
        }
      } else if (v > 0.47 && v < 0.49 && u > 0.16 && u < 0.56) {
        // Subtle technical telemetry block (crisp slate-white segmented bar)
        const seg = ((u * 20.0) % 1.0) < 0.72;
        if (seg) {
          r = 0.62; g = 0.69; b = 0.76;
          sss = 0.52;
        }
      } else if (v > 0.47 && v < 0.49 && u > 0.62 && u < 0.84) {
        // Tiny restrained cyan telemetry indicator (replaces giant flat green bar)
        r = 0.16; g = 0.74; b = 0.92;
        sss = 0.88;
      } else if (v > 0.61 && v < 0.628 && u > 0.16 && u < 0.84 && ((u * 14.0) % 1.0) < 0.78) {
        // Secondary technical stencil dashed rule
        r = 0.48; g = 0.54; b = 0.62;
        sss = 0.42;
      } else if (v > 0.68 && v < 0.75 && u > 0.16 && u < 0.84) {
        // Bold segmented stencil block in muted industrial amber-ochre
        const bar = ((u * 10.0) % 1.0) < 0.68;
        if (bar && Math.abs(v - 0.715) < 0.022) {
          r = 0.76; g = 0.48; b = 0.09;
          sss = 0.78;
        }
      }

      if (rail && v > 0.15 && v < 0.80) {
        r = lerp(r, 0.36, 0.65);
        g = lerp(g, 0.40, 0.65);
        b = lerp(b, 0.46, 0.65);
      }
      if (stitchH) {
        r *= 0.55; g *= 0.55; b *= 0.55;
      }
      if (border) {
        r = 0.055; g = 0.062; b = 0.078;
        sss = 0.10;
      }

      r = clamp01(r + wear);
      g = clamp01(g + wear);
      b = clamp01(b + wear);

      height[idx] = clamp01(weave);
      albedo[i4] = toByte(r);
      albedo[i4 + 1] = toByte(g);
      albedo[i4 + 2] = toByte(b);
      albedo[i4 + 3] = toByte(sss);

      rough[i4] = toByte(0.78 + (0.5 - weave) * 0.14);
      rough[i4 + 1] = 0;
      rough[i4 + 2] = toByte(0.72 + weave * 0.28);
      rough[i4 + 3] = toByte(weave);
    }
  }

  return {
    albedo,
    normal: heightToNormalRGBA(height, size, 3.6),
    rough,
  };
}

function uploadRGBA(gl, data, size, anisoExt, maxAniso) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  if (anisoExt && maxAniso > 1) {
    gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
  }
  gl.generateMipmap(gl.TEXTURE_2D);
  return tex;
}

export function createProceduralTextures(gl) {
  const anisoExt =
    gl.getExtension('EXT_texture_filter_anisotropic') ||
    gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic') ||
    gl.getExtension('MOZ_EXT_texture_filter_anisotropic');
  const maxAniso = anisoExt ? Math.min(8, gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1) : 1;

  // Deterministic texture generation (seed uses mulberry32 for consistency if needed)
  void mulberry32(0x48454C49);

  const floorRaw = buildFloorSet(TEX_SIZE);
  const tiRaw = buildTitaniumSet(TEX_SIZE);
  const kapRaw = buildKaptonSet(TEX_SIZE);
  const carbRaw = buildCarbonSet(TEX_SIZE);
  const fabRaw = buildFabricSet(TEX_SIZE);

  const pack = (raw, clampT = false) => {
    const t = {
      albedo: uploadRGBA(gl, raw.albedo, TEX_SIZE, anisoExt, maxAniso),
      normal: uploadRGBA(gl, raw.normal, TEX_SIZE, anisoExt, maxAniso),
      rough: uploadRGBA(gl, raw.rough, TEX_SIZE, anisoExt, maxAniso),
    };
    if (clampT) {
      for (const tex of [t.albedo, t.normal, t.rough]) {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      }
    }
    return t;
  };

  const sets = {
    floor: pack(floorRaw, false),
    titanium: pack(tiRaw, false),
    kapton: pack(kapRaw, false),
    carbon: pack(carbRaw, false),
    fabric: pack(fabRaw, true),
    size: TEX_SIZE,
    maxAniso,
    dispose() {
      for (const k of ['floor', 'titanium', 'kapton', 'carbon', 'fabric']) {
        const s = sets[k];
        gl.deleteTexture(s.albedo);
        gl.deleteTexture(s.normal);
        gl.deleteTexture(s.rough);
      }
    },
  };

  gl.bindTexture(gl.TEXTURE_2D, null);
  return sets;
}
