// VÆKTOR Megascans Vault — Zero-Three.js Raw WebGL2 HDR Photogrammetry Showcase
// Integrates: megascans-loader.mjs + frustum-cull.mjs (INT8 BVH) + xl-simd.mjs (WASM32 SIMD128)
//             + ed25519-receipt.mjs (RFC 8032) + exporters.mjs (GLB / Unity C# / Godot 4 / HTML)

import {
  createGL2,
  createOrbitCamera,
  createPostFX,
  createLineBatch,
  compileProgram,
  uploadTextureRGBA,
} from '../vaektor-gl2.mjs';
import { computeSmoothNormals, computeTangents } from '../engine/mesh-ops.mjs';
import {
  buildQuantizedBVH,
  cullBVHFrustum,
  createHiZPyramid,
  rasterizeOccludersToHiZ,
  cullBVHFrustumAndHiZ,
} from '../engine/frustum-cull.mjs';
import { LOOK_PRESETS, evaluateVisualOracle } from '../engine/visual-oracle.mjs';
import {
  CAPSULE_BODY_SHADE_GLSL,
  fitRigCapsules,
  packCapsuleBuffer,
} from '../engine/render-passes.mjs';
import {
  buildMeshletClusters,
  cullMeshletClusters,
} from '../engine/meshlet-clusters.mjs';
import { createWebGPUMeshletCuller } from '../engine/webgpu-meshlets.mjs';
import { loadXlSimd } from '../engine/xl-simd.mjs';
import { signSe3Receipt, verifySe3Receipt, sha256Hex } from '../engine/ed25519-receipt.mjs';
import {
  classifyMegascansFiles,
  parseMegascansMetadata,
  extractZipEntries,
  flipNormalMapY,
  heightToNormalMap,
  deriveRoughnessAndAOFromAlbedo,
  packMegascansORM,
  parseFabGLB,
} from '../engine/megascans-loader.mjs';
import {
  exportGLB,
  exportUnityCSharp,
  exportGodotGDScript,
  exportRaySynapseTS,
  generateVaektorHTML,
} from '../engine/img-to-vaektor/exporters.mjs';

// ---------------------------------------------------------------------------
// Biome Definitions (MIT-safe bespoke 512px WebP scans processed via megascans-loader)
// ---------------------------------------------------------------------------
const BIOMES = {
  basalt: {
    id: 'basalt',
    kicker: '01 · ICELANDIC VOLCANIC SCAN · 0-THREE.JS WEBGL2 HDR',
    title: 'Basalt Caldera Monolith',
    meta: 'Hexagonal volcanic spires · Emerald moss crevices · Rain puddle SSR · INT8 BVH',
    albedoUrl: './megascans-vault/textures/basalt_albedo.webp',
    roughnessBase: 0.56,
    roughnessRange: 0.36,
    aoStrength: 1.15,
    metalMode: 'none',
    metalnessBase: 0.04,
    normalStrength: 3.1,
    sunColor: [1.42, 0.96, 0.66],
    sunAzim: 0.85,
    sunElev: 0.34,
    skyTop: [0.03, 0.06, 0.11],
    skyHorizon: [0.26, 0.18, 0.16],
    fogCol: [0.09, 0.09, 0.11],
    fogDensity: 0.018,
    rimCol: [1.15, 0.36, 0.10],
    accentEmissive: [1.65, 0.42, 0.08],
    grade: 'cinematic',
    exposure: 1.18,
    wetness: 0.45,
    uvScaleGround: 11.0,
    uvScaleHero: 2.2,
    scatterTint: [0.88, 0.90, 0.92],
  },
  slate: {
    id: 'slate',
    kicker: '02 · ANCIENT NORDIC SCAN · 0-THREE.JS WEBGL2 HDR',
    title: 'Nordic Sanctum Obelisk',
    meta: 'Carved weathered slate flagstones · Golden lichen · Cool twilight rim · XL SIMD128',
    albedoUrl: './megascans-vault/textures/slate_albedo.webp',
    roughnessBase: 0.62,
    roughnessRange: 0.32,
    aoStrength: 1.1,
    metalMode: 'none',
    metalnessBase: 0.03,
    normalStrength: 2.8,
    sunColor: [0.96, 1.12, 1.36],
    sunAzim: -0.95,
    sunElev: 0.40,
    skyTop: [0.025, 0.06, 0.13],
    skyHorizon: [0.18, 0.26, 0.36],
    fogCol: [0.08, 0.11, 0.16],
    fogDensity: 0.017,
    rimCol: [0.28, 0.76, 1.15],
    accentEmissive: [0.28, 1.05, 1.55],
    grade: 'cool',
    exposure: 1.22,
    wetness: 0.55,
    uvScaleGround: 10.0,
    uvScaleHero: 1.9,
    scatterTint: [0.92, 0.94, 0.96],
  },
  sandstone: {
    id: 'sandstone',
    kicker: '03 · ERODED DESERT STRATA · 0-THREE.JS WEBGL2 HDR',
    title: 'Crimson Canyon Arch',
    meta: 'Layered red-ochre sandstone · Terracotta quartz dust · Golden-hour Mie haze',
    albedoUrl: './megascans-vault/textures/sandstone_albedo.webp',
    roughnessBase: 0.78,
    roughnessRange: 0.24,
    aoStrength: 1.05,
    metalMode: 'none',
    metalnessBase: 0.0,
    normalStrength: 2.9,
    sunColor: [1.55, 1.08, 0.64],
    sunAzim: 1.15,
    sunElev: 0.26,
    skyTop: [0.06, 0.13, 0.29],
    skyHorizon: [0.54, 0.32, 0.20],
    fogCol: [0.26, 0.16, 0.12],
    fogDensity: 0.014,
    rimCol: [1.1, 0.58, 0.22],
    accentEmissive: [1.35, 0.72, 0.24],
    grade: 'warm',
    exposure: 1.12,
    wetness: 0.06,
    uvScaleGround: 9.0,
    uvScaleHero: 2.0,
    scatterTint: [1.0, 0.90, 0.82],
  },
  concrete: {
    id: 'concrete',
    kicker: '04 · INDUSTRIAL PHOTOGRAMMETRY · 0-THREE.JS WEBGL2 HDR',
    title: 'Brutalist Copper Foundry',
    meta: 'Ribbed concrete · Oxidized verdigris copper patina · Riveted metalness map',
    albedoUrl: './megascans-vault/textures/concrete_albedo.webp',
    roughnessBase: 0.60,
    roughnessRange: 0.34,
    aoStrength: 1.15,
    metalMode: 'copper-patina',
    metalnessBase: 0.08,
    normalStrength: 3.0,
    sunColor: [1.28, 1.08, 0.86],
    sunAzim: 0.52,
    sunElev: 0.48,
    skyTop: [0.03, 0.07, 0.09],
    skyHorizon: [0.17, 0.23, 0.25],
    fogCol: [0.08, 0.10, 0.11],
    fogDensity: 0.017,
    rimCol: [0.18, 0.92, 0.74],
    accentEmissive: [1.45, 0.52, 0.14],
    grade: 'cyber',
    exposure: 1.18,
    wetness: 0.38,
    uvScaleGround: 10.5,
    uvScaleHero: 1.6,
    scatterTint: [0.92, 0.96, 0.94],
  },
};

// ---------------------------------------------------------------------------
// Seeded PRNG
// ---------------------------------------------------------------------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x, z, oct = 4) {
  let v = 0, amp = 0.5, freq = 1;
  for (let i = 0; i < oct; i++) {
    v += amp * vnoise(x * freq, z * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return v;
}

function terrainHeight(x, z) {
  const r = Math.hypot(x, z);
  const flatCenter = Math.max(0, Math.min(1, (r - 5.5) / 6.5));
  const sCurve = flatCenter * flatCenter * (3 - 2 * flatCenter);
  const rim = Math.max(0, (r - 13.5) * 0.13);
  const waves = (fbm(x * 0.09 + 4.2, z * 0.09 - 1.7, 4) - 0.48) * 1.9;
  const micro = (fbm(x * 0.40, z * 0.40, 2) - 0.5) * 0.14;
  return (waves + micro) * sCurve + rim * (0.55 + 0.75 * vnoise(x * 0.075, z * 0.075));
}

// ---------------------------------------------------------------------------
// Procedural Mesh Builders (Clean UVs, Smooth Normals, Tangents)
// ---------------------------------------------------------------------------
function mergeGeoList(parts) {
  let vTot = 0, iTot = 0;
  for (const p of parts) {
    vTot += p.positions.length / 3;
    iTot += p.indices.length;
  }
  const positions = new Float32Array(vTot * 3);
  const uvs = new Float32Array(vTot * 2);
  const indices = vTot > 65535 ? new Uint32Array(iTot) : new Uint16Array(iTot);
  let vo = 0, io = 0;
  for (const p of parts) {
    const vc = p.positions.length / 3;
    positions.set(p.positions, vo * 3);
    uvs.set(p.uvs, vo * 2);
    for (let k = 0; k < p.indices.length; k++) indices[io + k] = p.indices[k] + vo;
    vo += vc;
    io += p.indices.length;
  }
  const normals = computeSmoothNormals(positions, indices);
  const tangents = computeTangents(positions, normals, uvs, indices);
  return { positions, normals, uvs, tangents, indices };
}

function makePrismColumn(cx, cz, baseY, height, rBot, rTop, sides, yaw = 0, bevelTop = 0.08, disp = 0.04, rings = 5) {
  const pos = [];
  const uv = [];
  const idx = [];
  for (let ry = 0; ry <= rings; ry++) {
    const t = ry / rings;
    const y = baseY + t * height;
    const bevel = ry === rings ? (1 - bevelTop) : 1.0;
    const r = (rBot + (rTop - rBot) * t) * bevel;
    for (let s = 0; s <= sides; s++) {
      const a = yaw + (s / sides) * Math.PI * 2;
      const n = (hash2(s * 3.1 + cx * 7.3, ry * 2.7 + cz * 5.9) - 0.5) * disp * (ry === 0 ? 0.2 : 1.0);
      const rr = r + n;
      pos.push(cx + Math.cos(a) * rr, y, cz + Math.sin(a) * rr);
      uv.push((s / sides) * Math.max(1, Math.round(rBot * 3.5)), t * Math.max(1, height * 0.45));
    }
  }
  const row = sides + 1;
  for (let ry = 0; ry < rings; ry++) {
    for (let s = 0; s < sides; s++) {
      const a = ry * row + s;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  // Top cap
  const topCenter = pos.length / 3;
  pos.push(cx, baseY + height + height * 0.025, cz);
  uv.push(0.5, 0.5);
  const topRing = rings * row;
  for (let s = 0; s < sides; s++) {
    idx.push(topCenter, topRing + s + 1, topRing + s);
  }
  return { positions: new Float32Array(pos), uvs: new Float32Array(uv), indices: new Uint16Array(idx) };
}

function makeBoxPart(cx, cy, cz, sx, sy, sz, bevel = 0.0, rotY = 0) {
  const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
  const c = Math.cos(rotY), s = Math.sin(rotY);
  const faces = [
    { n: [0, 0, 1],  v: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]], u: sx, vScale: sy },
    { n: [0, 0, -1], v: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]], u: sx, vScale: sy },
    { n: [1, 0, 0],  v: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]], u: sz, vScale: sy },
    { n: [-1, 0, 0], v: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]], u: sz, vScale: sy },
    { n: [0, 1, 0],  v: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]], u: sx, vScale: sz },
    { n: [0, -1, 0], v: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]], u: sx, vScale: sz },
  ];
  const pos = [], uv = [], idx = [];
  let vi = 0;
  for (const f of faces) {
    for (let k = 0; k < 4; k++) {
      let lx = f.v[k][0], ly = f.v[k][1], lz = f.v[k][2];
      if (bevel > 0 && ly > 0) { lx *= (1 - bevel); lz *= (1 - bevel); }
      const rx = lx * c + lz * s + cx;
      const rz = -lx * s + lz * c + cz;
      pos.push(rx, ly + cy, rz);
    }
    const us = Math.max(0.5, f.u * 0.45);
    const vs = Math.max(0.5, f.vScale * 0.45);
    uv.push(0, 0, us, 0, us, vs, 0, vs);
    idx.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
    vi += 4;
  }
  return { positions: new Float32Array(pos), uvs: new Float32Array(uv), indices: new Uint16Array(idx) };
}

function buildBasaltMonument() {
  const parts = [
    makePrismColumn(0, 0, -0.1, 4.1, 0.92, 0.72, 6, 0.2, 0.14, 0.08),
    makePrismColumn(0.95, 0.35, -0.1, 2.85, 0.62, 0.50, 6, 0.5, 0.12, 0.06),
    makePrismColumn(-0.88, 0.42, -0.1, 2.35, 0.58, 0.48, 6, 0.1, 0.10, 0.06),
    makePrismColumn(0.42, -0.82, -0.1, 3.35, 0.64, 0.52, 6, 0.7, 0.14, 0.07),
    makePrismColumn(-0.62, -0.68, -0.1, 1.95, 0.56, 0.45, 6, 0.3, 0.11, 0.05),
    makePrismColumn(1.48, -0.45, -0.1, 1.45, 0.50, 0.44, 6, 0.9, 0.10, 0.05),
    makePrismColumn(-1.42, -0.15, -0.1, 1.25, 0.48, 0.42, 6, 0.4, 0.10, 0.05),
    makePrismColumn(0.05, 1.08, -0.1, 1.65, 0.52, 0.44, 6, 0.6, 0.12, 0.05),
  ];
  return mergeGeoList(parts);
}

function buildNordicMonument() {
  const parts = [
    makeBoxPart(0, 0.16, 0, 4.2, 0.32, 4.2, 0.03, 0),
    makeBoxPart(0, 0.46, 0, 3.1, 0.30, 3.1, 0.04, 0),
    makePrismColumn(0, 0, 0.55, 3.65, 0.68, 0.38, 4, Math.PI * 0.25, 0.25, 0.02),
    // Flank monolith pillars
    makeBoxPart(-1.55, 1.15, -1.35, 0.52, 1.95, 0.52, 0.05, 0.06),
    makeBoxPart(1.55, 1.35, -1.35, 0.52, 2.35, 0.52, 0.05, -0.04),
    makeBoxPart(0, 2.48, -1.35, 3.85, 0.42, 0.64, 0.04, 0),
    makeBoxPart(-1.45, 0.72, 1.25, 0.48, 1.05, 0.48, 0.08, 0.12),
    makeBoxPart(1.45, 0.62, 1.25, 0.48, 0.85, 0.48, 0.08, -0.18),
  ];
  return mergeGeoList(parts);
}

function buildSandstoneArch() {
  const pos = [], uv = [], idx = [];
  const segsU = 38, segsV = 16;
  const majorR = 2.15;
  for (let i = 0; i <= segsU; i++) {
    const t = i / segsU;
    const phi = -0.12 + t * (Math.PI + 0.24);
    const cx = Math.cos(phi) * majorR;
    const cy = Math.sin(phi) * majorR * 1.18 - 0.12;
    const tx = -Math.sin(phi), ty = Math.cos(phi) * 1.18;
    const tLen = Math.hypot(tx, ty) || 1;
    const nx = ty / tLen, ny = -tx / tLen;
    const archW = 0.62 + 0.34 * Math.abs(Math.cos(phi)) + 0.12 * Math.sin(phi * 5.0);
    const archD = 0.78 + 0.26 * Math.abs(Math.cos(phi));
    for (let j = 0; j <= segsV; j++) {
      const s = j / segsV;
      const th = s * Math.PI * 2;
      const wobble = 1.0 + 0.16 * (fbm(t * 6.0, s * 4.0, 3) - 0.5) + 0.08 * Math.sin(cy * 5.5);
      const rx = Math.cos(th) * archW * wobble;
      const rz = Math.sin(th) * archD * wobble;
      pos.push(cx + nx * rx, cy + ny * rx, rz);
      uv.push(t * 3.8, s * 1.8);
    }
  }
  const row = segsV + 1;
  for (let i = 0; i < segsU; i++) {
    for (let j = 0; j < segsV; j++) {
      const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const arch = { positions: new Float32Array(pos), uvs: new Float32Array(uv), indices: new Uint16Array(idx) };
  return mergeGeoList([
    arch,
    makePrismColumn(-2.25, 0.2, -0.1, 1.35, 0.85, 0.62, 7, 0.3, 0.18, 0.12),
    makePrismColumn(2.15, -0.25, -0.1, 1.55, 0.90, 0.66, 7, 0.8, 0.18, 0.12),
  ]);
}

function buildBrutalistMonolith() {
  const parts = [
    makeBoxPart(0, 0.20, 0, 4.6, 0.40, 3.6, 0.02, 0),
    makeBoxPart(-0.95, 1.95, 0, 1.25, 3.50, 1.45, 0.02, 0),
    makeBoxPart(0.95, 2.30, 0, 1.25, 4.20, 1.45, 0.02, 0),
    makeBoxPart(0, 3.35, 0, 3.55, 0.78, 1.65, 0.03, 0),
    makeBoxPart(0, 1.05, 0.28, 2.85, 0.48, 0.75, 0.02, 0),
    makeBoxPart(-1.82, 1.25, -0.2, 0.45, 2.1, 2.05, 0.02, 0),
    makeBoxPart(1.82, 1.45, -0.2, 0.45, 2.5, 2.05, 0.02, 0),
  ];
  return mergeGeoList(parts);
}

function buildTerrainMesh(size = 84, segs = 96, uvScale = 10) {
  const pos = new Float32Array((segs + 1) * (segs + 1) * 3);
  const uv = new Float32Array((segs + 1) * (segs + 1) * 2);
  const idx = new Uint16Array(segs * segs * 6);
  let p = 0, u = 0;
  for (let z = 0; z <= segs; z++) {
    const fz = z / segs;
    const wz = (fz - 0.5) * size;
    for (let x = 0; x <= segs; x++) {
      const fx = x / segs;
      const wx = (fx - 0.5) * size;
      pos[p++] = wx;
      pos[p++] = terrainHeight(wx, wz);
      pos[p++] = wz;
      uv[u++] = fx * uvScale;
      uv[u++] = fz * uvScale;
    }
  }
  let k = 0;
  const row = segs + 1;
  for (let z = 0; z < segs; z++) {
    for (let x = 0; x < segs; x++) {
      const a = z * row + x;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      idx[k++] = a; idx[k++] = c; idx[k++] = b;
      idx[k++] = b; idx[k++] = c; idx[k++] = d;
    }
  }
  const normals = computeSmoothNormals(pos, idx);
  const tangents = computeTangents(pos, normals, uv, idx);
  return { positions: pos, normals, uvs: uv, tangents, indices: idx };
}

function buildScatterRockGeo() {
  // Low-profile organic faceted photogrammetry boulder (18 tris/inst, zero tall cones)
  const parts = [
    makePrismColumn(0, 0, -0.14, 0.42, 0.58, 0.34, 6, 0.22, 0.24, 0.16, 1),
  ];
  return mergeGeoList(parts);
}

// ---------------------------------------------------------------------------
// Shaders (Custom Raw WebGL2 HDR Cook-Torrance PBR + Rain Puddles + Channel Debug)
// ---------------------------------------------------------------------------
const SKY_VS = `#version 300 es
  out vec2 vUv;
  void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    vUv = p;
    gl_Position = vec4(p * 2.0 - 1.0, 0.9999, 1.0);
  }
`;

const SKY_FS = `#version 300 es
  precision highp float;
  in vec2 vUv;
  uniform mat4 uInvViewProj;
  uniform vec3 uCamPos;
  uniform vec3 uSunDir;
  uniform vec3 uSunCol;
  uniform vec3 uSkyTop;
  uniform vec3 uSkyHorizon;
  uniform float uTime;
  out vec4 fragColor;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    vec4 wp = uInvViewProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
    vec3 dir = normalize(wp.xyz / wp.w - uCamPos);
    float up = clamp(dir.y, -0.1, 1.0);
    float hBand = pow(1.0 - max(up, 0.0), 3.2);
    vec3 sky = mix(uSkyTop, uSkyHorizon, hBand);

    // Subtle wispy volumetric clouds
    if (dir.y > 0.02) {
      vec2 cuv = dir.xz / (dir.y + 0.22) * 1.4 + vec2(uTime * 0.008, uTime * 0.004);
      float c = noise(cuv) * 0.6 + noise(cuv * 2.3) * 0.3 + noise(cuv * 5.1) * 0.1;
      float cmask = smoothstep(0.46, 0.78, c) * smoothstep(0.02, 0.24, dir.y);
      sky = mix(sky, mix(uSkyHorizon * 1.25, uSunCol * 0.72, pow(max(dot(dir, uSunDir), 0.0), 2.5)), cmask * 0.42);
    }

    // Mie scattering + sun disk
    float sunDot = max(dot(dir, uSunDir), 0.0);
    sky += uSunCol * pow(sunDot, 8.0) * 0.32;
    sky += uSunCol * pow(sunDot, 96.0) * 1.15;
    sky += uSunCol * smoothstep(0.9988, 0.9996, sunDot) * 4.5;

    // Ground bounce below horizon
    if (dir.y < 0.0) sky = mix(sky, uSkyHorizon * 0.32, clamp(-dir.y * 6.0, 0.0, 1.0));
    fragColor = vec4(sky, 1.0);
  }
`;

const PBR_SHARED_FS = `
  const float PI = 3.14159265359;
  float distGGX(float NdotH, float r) {
    float a = r * r; float a2 = a * a;
    float d = NdotH * NdotH * (a2 - 1.0) + 1.0;
    return a2 / max(PI * d * d, 1e-5);
  }
  float geomSchlick(float NdotV, float r) {
    float k = ((r + 1.0) * (r + 1.0)) / 8.0;
    return NdotV / max(NdotV * (1.0 - k) + k, 1e-5);
  }
  vec3 fresnel(float cosT, vec3 F0) {
    return F0 + (1.0 - F0) * pow(clamp(1.0 - cosT, 0.0, 1.0), 5.0);
  }
`;

const PBR_VS = `#version 300 es
  layout(location = 0) in vec3 aPos;
  layout(location = 1) in vec3 aNorm;
  layout(location = 2) in vec2 aUv;
  layout(location = 3) in vec4 aTan;
  uniform mat4 uViewProj;
  uniform mat4 uModel;
  uniform float uUvScale;
  out vec3 vWorldPos;
  out vec3 vNormal;
  out vec4 vTangent;
  out vec2 vUv;
  void main() {
    vec4 wp = uModel * vec4(aPos, 1.0);
    vWorldPos = wp.xyz;
    vNormal = normalize(mat3(uModel) * aNorm);
    vTangent = vec4(normalize(mat3(uModel) * aTan.xyz), aTan.w);
    vUv = aUv * uUvScale;
    gl_Position = uViewProj * wp;
  }
`;

const PBR_INST_VS = `#version 300 es
  layout(location = 0) in vec3 aPos;
  layout(location = 1) in vec3 aNorm;
  layout(location = 2) in vec2 aUv;
  layout(location = 3) in vec4 aTan;
  layout(location = 4) in vec4 aQuat;     // qx, qy, qz, qw
  layout(location = 5) in vec4 aPosScale; // tx, ty, tz, scale
  uniform mat4 uViewProj;
  uniform float uUvScale;
  out vec3 vWorldPos;
  out vec3 vNormal;
  out vec4 vTangent;
  out vec2 vUv;
  vec3 qrot(vec4 q, vec3 v) {
    vec3 t = 2.0 * cross(q.xyz, v);
    return v + q.w * t + cross(q.xyz, t);
  }
  void main() {
    float sc = aPosScale.w;
    vec3 wp = qrot(aQuat, aPos * sc) + aPosScale.xyz;
    vWorldPos = wp;
    vNormal = normalize(qrot(aQuat, aNorm));
    vTangent = vec4(normalize(qrot(aQuat, aTan.xyz)), aTan.w);
    vUv = aUv * uUvScale;
    gl_Position = uViewProj * vec4(wp, 1.0);
  }
`;

const PBR_FS = `#version 300 es
  precision highp float;
  in vec3 vWorldPos;
  in vec3 vNormal;
  in vec4 vTangent;
  in vec2 vUv;

  uniform sampler2D uAlbedoMap;
  uniform sampler2D uNormalMap;
  uniform sampler2D uOrmMap;
  uniform vec3 uCamPos;
  uniform vec3 uSunDir;
  uniform vec3 uSunCol;
  uniform vec3 uSkyTop;
  uniform vec3 uSkyHorizon;
  uniform vec3 uFogCol;
  uniform float uFogDensity;
  uniform vec3 uRimCol;
  uniform vec3 uAccentPos;
  uniform vec3 uAccentCol;
  uniform vec3 uTint;
  uniform float uNormalScale;
  uniform float uFlipNormalY;
  uniform float uWetness;
  uniform float uIsGround;
  uniform int uViewMode;
  uniform float uSplitX;
  uniform float uViewportW;
  uniform float uTime;
  uniform int uCapCount;
  uniform vec4 uCapA[16];
  uniform vec4 uCapB[16];
  uniform float uCapShadeStrength;
  uniform vec3 uClusterCol;
  uniform float uUseClusterCol;

  out vec4 fragColor;
  ${PBR_SHARED_FS}
  ${CAPSULE_BODY_SHADE_GLSL}

  void main() {
    vec3 albedo = texture(uAlbedoMap, vUv).rgb * uTint;
    vec3 orm = texture(uOrmMap, vUv).rgb;
    float ao = orm.r;
    float rough = clamp(orm.g, 0.06, 0.98);
    float metal = clamp(orm.b, 0.0, 1.0);

    vec3 Ng = normalize(vNormal);
    vec3 T = normalize(vTangent.xyz - Ng * dot(Ng, vTangent.xyz) + vec3(1e-5, 0.0, 0.0));
    vec3 B = cross(Ng, T) * (vTangent.w == 0.0 ? 1.0 : vTangent.w);
    vec3 nm = texture(uNormalMap, vUv).xyz * 2.0 - 1.0;
    if (uFlipNormalY > 0.5) nm.y = -nm.y;
    nm.xy *= uNormalScale;
    vec3 N = normalize(mat3(T, B, Ng) * nm);

    // Rain / wetness puddles on horizontal surfaces
    float upness = clamp(Ng.y, 0.0, 1.0);
    float cavity = 1.0 - smoothstep(0.32, 0.86, ao);
    float puddleNoise = sin(vWorldPos.x * 0.42 + cos(vWorldPos.z * 0.37) * 1.4) * 0.5 + 0.5;
    float puddleMask = uIsGround * smoothstep(0.32, 0.68, puddleNoise + uWetness * 0.45 - 0.18) * smoothstep(0.65, 0.95, upness) * uWetness;
    float damp = uWetness * (0.28 + 0.45 * cavity + 0.27 * upness);
    albedo *= mix(1.0, 0.58, clamp(damp * 0.8 + puddleMask * 0.5, 0.0, 0.72));
    rough = mix(rough, max(0.14, rough * 0.45), damp * 0.65);
    rough = mix(rough, 0.045, puddleMask);
    // Subtle rain ripple on puddles
    if (puddleMask > 0.05) {
      vec3 rippleN = normalize(vec3(
        sin(vWorldPos.x * 9.0 + uTime * 3.1) * 0.015,
        1.0,
        cos(vWorldPos.z * 9.0 - uTime * 2.7) * 0.015
      ));
      N = normalize(mix(N, rippleN, puddleMask * 0.9));
    }

    vec3 V = normalize(uCamPos - vWorldPos);
    float NdotV = max(dot(N, V), 0.0);
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(V + L);
    float NdotL = max(dot(N, L), 0.0);
    float NdotH = max(dot(N, H), 0.0);

    vec3 F0 = mix(vec3(0.04), albedo, metal);
    float D = distGGX(NdotH, rough);
    float G = geomSchlick(NdotV, rough) * geomSchlick(NdotL, rough);
    vec3 F = fresnel(max(dot(H, V), 0.0), F0);
    vec3 spec = (D * G * F) / max(4.0 * NdotV * NdotL, 1e-4);
    vec3 kD = (1.0 - F) * (1.0 - metal);

    // Ground contact AO beneath the hero monument & deep crevices
    float radFade = mix(1.0, smoothstep(0.0, 3.6, length(vWorldPos.xz)) * 0.42 + 0.58, uIsGround);
    float sunVis = 0.25 + 0.75 * NdotL;
    vec3 direct = (kD * albedo / PI + min(spec, vec3(2.2))) * uSunCol * 2.15 * NdotL * mix(0.42, 1.0, ao);

    // Local biome accent point light illuminating hero crevices & foreground wet puddles
    vec3 aL = uAccentPos - vWorldPos;
    float aD2 = max(dot(aL, aL), 0.85);
    aL *= inversesqrt(aD2);
    vec3 aH = normalize(V + aL);
    float aNdl = max(dot(N, aL), 0.0);
    float aSpec = distGGX(max(dot(N, aH), 0.0), rough) * 0.28;
    vec3 accent = (kD * albedo / PI + min(vec3(aSpec), vec3(1.6))) * uAccentCol * (6.2 / (aD2 + 1.4)) * aNdl * mix(0.5, 1.0, ao);

    // Energy-conserved hemisphere + reflection IBL (rich dark crevices, zero chalky wash)
    vec3 R = reflect(-V, N);
    float rSky = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 iblDiff = mix(uFogCol * 0.22, mix(uSkyHorizon, uSkyTop, 0.55) * 0.38, clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
    vec3 iblSpec = mix(uSkyHorizon * 0.36, uSkyTop * 0.72 + uSunCol * 0.14, rSky) * 0.42 * (1.0 - rough * 0.82);
    // Crisp wet-stone & puddle sun glint (clamped for natural HDR bloom)
    iblSpec += uSunCol * pow(max(dot(R, L), 0.0), mix(18.0, 180.0, 1.0 - rough)) * (1.0 - rough) * 0.65;
    vec3 F_ibl = fresnel(NdotV, F0);
    vec3 ambient = ((1.0 - F_ibl) * (1.0 - metal) * albedo * iblDiff + F_ibl * iblSpec) * ao * radFade;

    // Analytical Capsule Body Shade (zero shadow map)
    float capVis = vaektorCapsuleShadow(vWorldPos, L, uCapA, uCapB, uCapCount, uCapShadeStrength);
    // Dramatic atmospheric rim highlight
    vec3 rim = uRimCol * pow(1.0 - NdotV, 4.2) * (0.16 + 0.38 * (1.0 - rough)) * sunVis;
    vec3 lit = ambient * mix(0.62, 1.0, capVis) + direct * capVis + accent + rim;

    // Exponential distance + height atmospheric fog
    float dist = length(uCamPos - vWorldPos);
    float hFactor = exp(-max(0.0, vWorldPos.y) * 0.14);
    float fogAmt = 1.0 - exp(-pow(dist * uFogDensity, 1.45) * (0.6 + 0.4 * hFactor));
    lit = mix(lit, mix(uFogCol, uSkyHorizon, 0.35), clamp(fogAmt, 0.0, 0.96));

    // Debug / split-screen material channel inspector
    vec3 outCol = lit;
    if (uViewMode == 2) {
      outCol = albedo;
    } else if (uViewMode == 3) {
      outCol = N * 0.5 + 0.5;
    } else if (uViewMode == 4) {
      outCol = vec3(ao, rough, metal);
    } else if (uViewMode == 1) {
      float fx = gl_FragCoord.x / max(uViewportW, 1.0);
      if (fx > uSplitX) {
        outCol = mix(N * 0.5 + 0.5, vec3(ao, rough, metal), step(0.5, fract(vUv.x * 0.5 + vUv.y * 0.5)));
      }
    } else if (uViewMode == 5) {
      float ndl = 0.38 + 0.62 * max(dot(N, L), 0.0);
      vec3 mc = uUseClusterCol > 0.5 ? uClusterCol : vec3(0.22, 0.25, 0.30);
      outCol = mc * ndl;
    }

    fragColor = vec4(outCol, 1.0);
  }
`;

// ---------------------------------------------------------------------------
// State & WebGL2 Setup
// ---------------------------------------------------------------------------
const canvas = document.getElementById('glCanvas');
const { gl, resize } = createGL2(canvas, { antialias: true });
const cam = createOrbitCamera(canvas, {
  yaw: 0.58,
  pitch: 0.28,
  dist: 10.5,
  target: [0, 1.65, 0],
  minDist: 3.2,
  maxDist: 38,
  minPitch: 0.05,
  maxPitch: 1.45,
});
let postFX = createPostFX(gl, {
  hdr: true,
  depthEffects: true,
  exposure: 1.18,
  bloomTight: 0.16,
  bloomWide: 0.11,
  threshold: 1.05,
  knee: 0.45,
  vignette: 0.22,
  ca: 0.0012,
});
const lineBatch = createLineBatch(gl, 65536);

const skyProg = compileProgram(gl, SKY_VS, SKY_FS);
const pbrProg = compileProgram(gl, PBR_VS, PBR_FS);
const pbrInstProg = compileProgram(gl, PBR_INST_VS, PBR_FS);

const skyVao = gl.createVertexArray();

const uSky = {
  invVP: gl.getUniformLocation(skyProg, 'uInvViewProj'),
  camPos: gl.getUniformLocation(skyProg, 'uCamPos'),
  sunDir: gl.getUniformLocation(skyProg, 'uSunDir'),
  sunCol: gl.getUniformLocation(skyProg, 'uSunCol'),
  skyTop: gl.getUniformLocation(skyProg, 'uSkyTop'),
  skyHorizon: gl.getUniformLocation(skyProg, 'uSkyHorizon'),
  time: gl.getUniformLocation(skyProg, 'uTime'),
};

function getPbrUniforms(prog) {
  return {
    viewProj: gl.getUniformLocation(prog, 'uViewProj'),
    model: gl.getUniformLocation(prog, 'uModel'),
    uvScale: gl.getUniformLocation(prog, 'uUvScale'),
    albedo: gl.getUniformLocation(prog, 'uAlbedoMap'),
    normal: gl.getUniformLocation(prog, 'uNormalMap'),
    orm: gl.getUniformLocation(prog, 'uOrmMap'),
    camPos: gl.getUniformLocation(prog, 'uCamPos'),
    sunDir: gl.getUniformLocation(prog, 'uSunDir'),
    sunCol: gl.getUniformLocation(prog, 'uSunCol'),
    skyTop: gl.getUniformLocation(prog, 'uSkyTop'),
    skyHorizon: gl.getUniformLocation(prog, 'uSkyHorizon'),
    fogCol: gl.getUniformLocation(prog, 'uFogCol'),
    fogDensity: gl.getUniformLocation(prog, 'uFogDensity'),
    rimCol: gl.getUniformLocation(prog, 'uRimCol'),
    accentPos: gl.getUniformLocation(prog, 'uAccentPos'),
    accentCol: gl.getUniformLocation(prog, 'uAccentCol'),
    tint: gl.getUniformLocation(prog, 'uTint'),
    normalScale: gl.getUniformLocation(prog, 'uNormalScale'),
    flipNormalY: gl.getUniformLocation(prog, 'uFlipNormalY'),
    wetness: gl.getUniformLocation(prog, 'uWetness'),
    isGround: gl.getUniformLocation(prog, 'uIsGround'),
    viewMode: gl.getUniformLocation(prog, 'uViewMode'),
    splitX: gl.getUniformLocation(prog, 'uSplitX'),
    viewportW: gl.getUniformLocation(prog, 'uViewportW'),
    time: gl.getUniformLocation(prog, 'uTime'),
    capCount: gl.getUniformLocation(prog, 'uCapCount'),
    capA: gl.getUniformLocation(prog, 'uCapA[0]'),
    capB: gl.getUniformLocation(prog, 'uCapB[0]'),
    capStr: gl.getUniformLocation(prog, 'uCapShadeStrength'),
    clusterCol: gl.getUniformLocation(prog, 'uClusterCol'),
    useClusterCol: gl.getUniformLocation(prog, 'uUseClusterCol'),
  };
}
const uPbr = getPbrUniforms(pbrProg);
const uInst = getPbrUniforms(pbrInstProg);

function uploadMeshGPU(mesh) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vCount = mesh.positions.length / 3;
  const uvs = mesh.uvs || new Float32Array(vCount * 2);
  const norm = mesh.normals || computeSmoothNormals(mesh.positions, mesh.indices);
  const tan = mesh.tangents || computeTangents(mesh.positions, norm, uvs, mesh.indices);

  const mkBuf = (loc, data, size) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    return b;
  };
  const bPos = mkBuf(0, mesh.positions, 3);
  const bNorm = mkBuf(1, norm, 3);
  const bUv = mkBuf(2, uvs, 2);
  const bTan = mkBuf(3, tan, 4);
  const bIdx = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bIdx);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  return {
    vao,
    idxCount: mesh.indices.length,
    idxType: mesh.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
    raw: { positions: mesh.positions, normals: norm, uvs, tangents: tan, indices: mesh.indices },
    dispose() {
      gl.deleteBuffer(bPos); gl.deleteBuffer(bNorm); gl.deleteBuffer(bUv);
      gl.deleteBuffer(bTan); gl.deleteBuffer(bIdx); gl.deleteVertexArray(vao);
    },
  };
}

function uploadInstancedMeshGPU(mesh, maxInstances) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const mkBuf = (loc, data, size) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    return b;
  };
  mkBuf(0, mesh.positions, 3);
  mkBuf(1, mesh.normals, 3);
  mkBuf(2, mesh.uvs, 2);
  mkBuf(3, mesh.tangents, 4);
  const bIdx = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bIdx);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

  const instBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
  gl.bufferData(gl.ARRAY_BUFFER, maxInstances * 32, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(4);
  gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, 0);
  gl.vertexAttribDivisor(4, 1);
  gl.enableVertexAttribArray(5);
  gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, 16);
  gl.vertexAttribDivisor(5, 1);
  gl.bindVertexArray(null);

  return {
    vao,
    instBuf,
    idxCount: mesh.indices.length,
    idxType: mesh.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
  };
}

// ---------------------------------------------------------------------------
// Textures & Biome Asset Cache
// ---------------------------------------------------------------------------
const offCanvas = document.createElement('canvas');
const offCtx = offCanvas.getContext('2d', { willReadFrequently: true });

function imageToRGBA(img, targetSize = 512) {
  const w = Math.min(targetSize, img.naturalWidth || img.width || 512);
  const h = Math.min(targetSize, img.naturalHeight || img.height || 512);
  offCanvas.width = w;
  offCanvas.height = h;
  offCtx.drawImage(img, 0, 0, w, h);
  const id = offCtx.getImageData(0, 0, w, h);
  return { width: w, height: h, data: new Uint8ClampedArray(id.data.buffer) };
}

function makeTextureSet(w, h, albedo, normal, orm) {
  return {
    width: w,
    height: h,
    albedoRaw: albedo,
    normalRaw: normal,
    ormRaw: orm,
    albedo: uploadTextureRGBA(gl, w, h, albedo, { srgb: true }),
    normal: uploadTextureRGBA(gl, w, h, normal, { srgb: false }),
    orm: uploadTextureRGBA(gl, w, h, orm, { srgb: false }),
    dispose() {
      gl.deleteTexture(this.albedo);
      gl.deleteTexture(this.normal);
      gl.deleteTexture(this.orm);
    },
  };
}

function createFallbackTexSet(rgb = [90, 92, 98]) {
  const w = 16, h = 16;
  const a = new Uint8ClampedArray(w * h * 4);
  const n = new Uint8ClampedArray(w * h * 4);
  const o = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    a[i * 4] = rgb[0]; a[i * 4 + 1] = rgb[1]; a[i * 4 + 2] = rgb[2]; a[i * 4 + 3] = 255;
    n[i * 4] = 128; n[i * 4 + 1] = 128; n[i * 4 + 2] = 255; n[i * 4 + 3] = 255;
    o[i * 4] = 255; o[i * 4 + 1] = 180; o[i * 4 + 2] = 0; o[i * 4 + 3] = 255;
  }
  return makeTextureSet(w, h, a, n, o);
}

const biomeTexCache = new Map();

async function loadBiomeTextures(biomeId) {
  if (biomeTexCache.has(biomeId)) return biomeTexCache.get(biomeId);
  const cfg = BIOMES[biomeId];
  const img = new Image();
  img.crossOrigin = 'anonymous';
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = reject;
    img.src = cfg.albedoUrl;
  });
  const alb = imageToRGBA(img, 512);
  const derived = deriveRoughnessAndAOFromAlbedo(alb.data, alb.width, alb.height, {
    roughnessBase: cfg.roughnessBase,
    roughnessRange: cfg.roughnessRange,
    aoStrength: cfg.aoStrength,
    metalMode: cfg.metalMode,
    metalnessBase: cfg.metalnessBase,
  });
  const nrm = heightToNormalMap(derived.heightMap, alb.width, alb.height, cfg.normalStrength);
  const orm = packMegascansORM(alb.width, alb.height, {
    ao: derived.ao,
    roughness: derived.roughness,
    metalness: derived.metalness,
  });
  const set = makeTextureSet(alb.width, alb.height, alb.data, nrm, orm);
  biomeTexCache.set(biomeId, set);
  return set;
}

// ---------------------------------------------------------------------------
// Scene Geometry + XL WASM32 SIMD128 + INT8 BVH Scatter Field
// ---------------------------------------------------------------------------
const MAX_INST = 8192;
const groundMesh = uploadMeshGPU(buildTerrainMesh(86, 96, 1.0));
function buildHeroBundle(geo, occluderBox, capsuleSpecs) {
  const meshlets = buildMeshletClusters(geo, { maxTris: 32 });
  const clusteredGeo = { ...geo, indices: meshlets.clusterIndices };
  const gpu = uploadMeshGPU(clusteredGeo);
  const capsules = packCapsuleBuffer(fitRigCapsules(capsuleSpecs));
  return { ...gpu, meshlets, occluderBox, capsules };
}
const heroGeos = {
  basalt: buildHeroBundle(buildBasaltMonument(),
    { min: [-1.2, 0, -1.0], max: [1.2, 3.8, 1.0] },
    [
      { a: [0, 0.2, 0], b: [0, 3.6, 0], radius: 0.85, softness: 0.32 },
      { a: [0.95, 0.2, 0.35], b: [0.95, 2.5, 0.35], radius: 0.56, softness: 0.28 },
      { a: [-0.88, 0.2, 0.42], b: [-0.88, 2.0, 0.42], radius: 0.52, softness: 0.28 },
      { a: [0.42, 0.2, -0.82], b: [0.42, 3.0, -0.82], radius: 0.58, softness: 0.28 },
    ]),
  slate: buildHeroBundle(buildNordicMonument(),
    { min: [-1.6, 0, -1.5], max: [1.6, 2.5, 0.6] },
    [
      { a: [0, 0.6, 0], b: [0, 3.9, 0], radius: 0.62, softness: 0.28 },
      { a: [-1.55, 0.3, -1.35], b: [-1.55, 2.1, -1.35], radius: 0.35, softness: 0.24 },
      { a: [1.55, 0.3, -1.35], b: [1.55, 2.4, -1.35], radius: 0.35, softness: 0.24 },
    ]),
  sandstone: buildHeroBundle(buildSandstoneArch(),
    { min: [-2.4, 0, -0.9], max: [2.4, 2.6, 0.9] },
    [
      { a: [-2.1, 0.2, 0], b: [-1.6, 2.3, 0], radius: 0.72, softness: 0.34 },
      { a: [2.1, 0.2, 0], b: [1.6, 2.3, 0], radius: 0.72, softness: 0.34 },
      { a: [-1.2, 2.3, 0], b: [1.2, 2.3, 0], radius: 0.58, softness: 0.32 },
    ]),
  concrete: buildHeroBundle(buildBrutalistMonolith(),
    { min: [-1.9, 0, -1.0], max: [1.9, 4.0, 1.0] },
    [
      { a: [-0.95, 0.2, 0], b: [-0.95, 3.6, 0], radius: 0.74, softness: 0.28 },
      { a: [0.95, 0.2, 0], b: [0.95, 4.2, 0], radius: 0.74, softness: 0.28 },
      { a: [-1.82, 0.2, -0.2], b: [-1.82, 2.2, -0.2], radius: 0.42, softness: 0.26 },
      { a: [1.82, 0.2, -0.2], b: [1.82, 2.6, -0.2], radius: 0.42, softness: 0.26 },
    ]),
};
const hiZPyramid = createHiZPyramid(64, 32);
const scatterGPU = uploadInstancedMeshGPU(buildScatterRockGeo(), MAX_INST);

// Scatter base parameters + conservative AABBs for INT8 BVH
const rng = mulberry32(20270101);
const scatterBase = new Float32Array(MAX_INST * 6); // x, y, z, yaw, pitch, scale
const scatterAABBs = new Float32Array(MAX_INST * 6);
const visiblePacked = new Float32Array(MAX_INST * 8);

for (let i = 0; i < MAX_INST; i++) {
  const ring = Math.pow(rng(), 0.72);
  const r = 8.2 + ring * 33.8;
  const ang = rng() * Math.PI * 2;
  const x = Math.cos(ang) * r;
  const z = Math.sin(ang) * r;
  const sc = (0.24 + rng() * 0.48) * (r > 20 ? 1.25 : 0.95);
  const y = terrainHeight(x, z) - 0.04 * sc;
  const yaw = (rng() * 2 - 1) * 2.75; // strictly away from +/-pi for V_y(yaw)^-1
  const pitch = 0;
  scatterBase[i * 6] = x;
  scatterBase[i * 6 + 1] = y;
  scatterBase[i * 6 + 2] = z;
  scatterBase[i * 6 + 3] = yaw;
  scatterBase[i * 6 + 4] = pitch;
  scatterBase[i * 6 + 5] = sc;

  const rad = 0.74 * sc;
  const h = 0.36 * sc;
  scatterAABBs[i * 6] = x - rad;
  scatterAABBs[i * 6 + 1] = y - 0.16 * sc;
  scatterAABBs[i * 6 + 2] = z - rad;
  scatterAABBs[i * 6 + 3] = x + rad;
  scatterAABBs[i * 6 + 4] = y + h;
  scatterAABBs[i * 6 + 5] = z + rad;
}

const bvhByCount = new Map();
function getBVH(count) {
  if (!bvhByCount.has(count)) {
    bvhByCount.set(count, buildQuantizedBVH(scatterAABBs.subarray(0, count * 6), { leafSize: 16 }));
  }
  return bvhByCount.get(count);
}

// XL WASM32 SIMD128 kernel init
let xlSimd = null;
let xlBatch = null;
let allPacked = new Float32Array(MAX_INST * 8);

function fillJsPacked(count, t) {
  for (let i = 0; i < count; i++) {
    const bo = i * 6;
    const x = scatterBase[bo], y = scatterBase[bo + 1], z = scatterBase[bo + 2];
    const yaw = scatterBase[bo + 3] + Math.sin(t * 0.15 + i * 0.01) * 0.0;
    const pitch = scatterBase[bo + 4];
    const sc = scatterBase[bo + 5];
    const cy = Math.cos(yaw * 0.5), sy = Math.sin(yaw * 0.5);
    const cp = Math.cos(pitch * 0.5), sp = Math.sin(pitch * 0.5);
    const oo = i * 8;
    // qx, qy, qz, qw
    allPacked[oo] = sp * cy;
    allPacked[oo + 1] = cp * sy;
    allPacked[oo + 2] = -sp * sy;
    allPacked[oo + 3] = cp * cy;
    allPacked[oo + 4] = x;
    allPacked[oo + 5] = y;
    allPacked[oo + 6] = z;
    allPacked[oo + 7] = sc;
  }
  return allPacked;
}

function fillXlPacked(count) {
  if (!xlBatch) return fillJsPacked(count, 0);
  const tw = xlBatch.twists;
  const sc = xlBatch.scales;
  for (let i = 0; i < count; i++) {
    const bo = i * 6;
    const to = i * 6;
    const x = scatterBase[bo];
    const y = scatterBase[bo + 1];
    const z = scatterBase[bo + 2];
    const yaw = scatterBase[bo + 3];
    // Exact closed-form V_y(yaw)^-1 so xl_se3_exp_pack32_f32 places every boulder at exact (x,y,z)
    const h = yaw * 0.5;
    const cotH = Math.abs(yaw) < 1e-4 ? 1.0 : h / Math.tan(h);
    tw[to]     = cotH * x + h * z;
    tw[to + 1] = y;
    tw[to + 2] = -h * x + cotH * z;
    tw[to + 3] = 0;
    tw[to + 4] = yaw;
    tw[to + 5] = 0;
    sc[i] = scatterBase[bo + 5];
  }
  return xlBatch.expPack32(count);
}

let lastWasmUs = 0;
let wasmActive = false;

async function initXlSimd() {
  try {
    xlSimd = await loadXlSimd('./vaektor-xl-simd.wasm');
    xlBatch = xlSimd.createSwarmBatch(MAX_INST);
    const t0 = performance.now();
    const res = fillXlPacked(state.instanceCount);
    lastWasmUs = (performance.now() - t0) * 1000;
    allPacked.set(res);
    wasmActive = true;
    document.getElementById('wasmModeBadge').textContent = 'XL SIMD128';
  } catch {
    const t0 = performance.now();
    fillJsPacked(state.instanceCount, 0);
    lastWasmUs = (performance.now() - t0) * 1000;
    wasmActive = false;
    document.getElementById('wasmModeBadge').textContent = 'JS FALLBACK';
  }
}

// ---------------------------------------------------------------------------
// Interactive State
// ---------------------------------------------------------------------------
const state = {
  biomeId: 'basalt',
  lookId: 'biome',
  viewMode: 0,
  contactShadows: true,
  capsuleShade: true,
  hiZCulling: true,
  wgslCull: false,
  meshletBackend: 'cpu',
  hiZOccludedNodes: 0,
  meshletStats: { visibleCount: 0, totalClusters: 0, coneCulled: 0, cullPct: 0, backend: 'cpu' },
  lastOracle: null,
  splitX: 0.5,
  wetness: BIOMES.basalt.wetness,
  normalScale: 1.35,
  flipNormalY: false,
  sunAzim: BIOMES.basalt.sunAzim,
  sunElev: BIOMES.basalt.sunElev,
  instanceCount: 4096,
  bvhOverlay: false,
  autoOrbit: true,
  ultraQuality: true,
  dropTarget: 'surface', // 'surface' | 'hero' | 'scatter'
  activeTex: createFallbackTexSet([72, 76, 82]),
  customHeroTex: null,
  customHeroMesh: null,
  customScatterTex: null,
  customAssetName: null,
  customAssetInfo: null,
  lastReceipt: null,
  fps: 60,
  visibleCount: 0,
  testedNodes: 0,
  culledNodes: 0,
  culledPct: 0,
};

// Collapse drawer by default on mobile so 3D stage stays unobstructed
const drawer = document.getElementById('inspectorDrawer');
if (window.innerWidth < 960) drawer.classList.add('collapsed');

const IDENT_MAT4 = new Float32Array([
  1, 0, 0, 0,
  0, 1, 0, 0,
  0, 0, 1, 0,
  0, 0, 0, 1,
]);

function getActiveLightingCfg() {
  const base = BIOMES[state.biomeId];
  if (state.lookId && state.lookId !== 'biome' && LOOK_PRESETS[state.lookId]) {
    const lk = LOOK_PRESETS[state.lookId];
    return {
      ...base,
      sunColor: lk.sunColor,
      skyTop: lk.skyTop,
      skyHorizon: lk.skyHorizon,
      fogCol: lk.fogCol,
      fogDensity: lk.fogDensity,
      rimCol: lk.rimCol,
      accentEmissive: lk.accentEmissive,
      grade: lk.grade,
      exposure: lk.exposure,
      bloomTight: lk.bloomTight,
      bloomWide: lk.bloomWide,
    };
  }
  return base;
}

function applyLookPreset(lookId) {
  state.lookId = lookId;
  document.querySelectorAll('[data-look]').forEach((b) => b.classList.toggle('active', b.dataset.look === lookId));
  const cfg = lookId === 'biome' ? BIOMES[state.biomeId] : LOOK_PRESETS[lookId];
  if (!cfg) return;
  state.sunAzim = cfg.sunAzim;
  state.sunElev = cfg.sunElev;
  state.wetness = cfg.wetness;
  document.getElementById('wetSlider').value = String(cfg.wetness);
  document.getElementById('wetVal').textContent = cfg.wetness.toFixed(2);
  document.getElementById('sunSlider').value = String(cfg.sunAzim);
  document.getElementById('sunVal').textContent = `${Math.round(cfg.sunAzim * 180 / Math.PI)}°`;
  document.getElementById('elevSlider').value = String(cfg.sunElev);
  document.getElementById('elevVal').textContent = `${Math.round(cfg.sunElev * 180 / Math.PI)}°`;
}

function setBiome(biomeId) {
  if (!BIOMES[biomeId]) return;
  state.biomeId = biomeId;
  const cfg = BIOMES[biomeId];
  state.wetness = cfg.wetness;
  state.sunAzim = cfg.sunAzim;
  state.sunElev = cfg.sunElev;
  document.getElementById('wetSlider').value = String(cfg.wetness);
  document.getElementById('wetVal').textContent = cfg.wetness.toFixed(2);
  document.getElementById('sunSlider').value = String(cfg.sunAzim);
  document.getElementById('sunVal').textContent = `${Math.round(cfg.sunAzim * 180 / Math.PI)}°`;
  document.getElementById('elevSlider').value = String(cfg.sunElev);
  document.getElementById('elevVal').textContent = `${Math.round(cfg.sunElev * 180 / Math.PI)}°`;
  document.getElementById('capKicker').textContent = cfg.kicker;
  document.getElementById('capTitle').textContent = cfg.title;
  document.getElementById('capMeta').textContent = cfg.meta;

  document.querySelectorAll('[data-biome]').forEach((b) => {
    b.classList.toggle('active', b.dataset.biome === biomeId);
  });

  loadBiomeTextures(biomeId).then((set) => {
    if (state.biomeId === biomeId) {
      state.activeTex = set;
      if (!state.customAssetName) {
        document.getElementById('assetStatus').innerHTML =
          `Active: <strong>${cfg.title}</strong> (MIT-safe scan)<br>LOD: LOD0 · Maps: <strong>A · N · R · AO · M</strong> · 512px`;
      }
    }
  }).catch(() => {});
}

// ---------------------------------------------------------------------------
// Fab / Quixel Megascans Client-Side Drop-In Loader
// ---------------------------------------------------------------------------
async function decodeImageBytesToRGBA(bytes, mime = 'image/png', maxDim = 1024) {
  const blob = new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = url;
    });
    return imageToRGBA(img, maxDim);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function guessMime(name) {
  if (/\.webp$/i.test(name)) return 'image/webp';
  if (/\.jpe?g$/i.test(name)) return 'image/jpeg';
  return 'image/png';
}

async function applyMegascansData(entriesMap, fileNames, metaObj = null) {
  const cls = classifyMegascansFiles(fileNames);
  const label = metaObj?.name || cls.assetName || 'Custom Fab Asset';
  const chList = [];

  // 1. Optional GLB hero mesh
  let parsedGlb = null;
  if (cls.meshFile && entriesMap.has(cls.meshFile)) {
    parsedGlb = parseFabGLB(entriesMap.get(cls.meshFile), { targetSize: 3.8 });
    if (state.customHeroMesh) state.customHeroMesh.dispose();
    const cBox = { min: parsedGlb.bounds.min, max: parsedGlb.bounds.max };
    state.customHeroMesh = buildHeroBundle(parsedGlb, cBox, [cBox]);
  }

  // 2. Decode available PBR maps
  const loadMap = async (path) => {
    if (!path || !entriesMap.has(path)) return null;
    return decodeImageBytesToRGBA(entriesMap.get(path), guessMime(path), 1024);
  };

  let alb = await loadMap(cls.maps.albedo);
  if (!alb && parsedGlb?.textures?.albedo) {
    alb = await decodeImageBytesToRGBA(parsedGlb.textures.albedo.bytes, parsedGlb.textures.albedo.mimeType, 1024);
  }
  let nrm = await loadMap(cls.maps.normal);
  if (!nrm && parsedGlb?.textures?.normal) {
    nrm = await decodeImageBytesToRGBA(parsedGlb.textures.normal.bytes, parsedGlb.textures.normal.mimeType, 1024);
  }
  const rgh = await loadMap(cls.maps.roughness);
  const gls = await loadMap(cls.maps.gloss);
  const ao = await loadMap(cls.maps.ao);
  const met = await loadMap(cls.maps.metalness);
  const disp = await loadMap(cls.maps.displacement);
  const preOrm = await loadMap(cls.maps.orm);

  let builtTexSet = null;
  if (alb || nrm || preOrm || rgh || gls || ao || met || disp) {
    const base = alb || nrm || preOrm || rgh || gls || ao || met || disp;
    const w = base.width, h = base.height;
    const albedoData = alb ? alb.data : new Uint8ClampedArray(w * h * 4).fill(180);
    if (alb) chList.push('A');

    let normalData;
    if (nrm && nrm.width === w && nrm.height === h) {
      normalData = state.flipNormalY ? flipNormalMapY(nrm.data, w, h) : nrm.data;
      chList.push('N');
    } else if (disp && disp.width === w && disp.height === h) {
      normalData = heightToNormalMap(disp.data, w, h, 2.8);
      chList.push('N(disp)');
    } else {
      const drv = deriveRoughnessAndAOFromAlbedo(albedoData, w, h);
      normalData = heightToNormalMap(drv.heightMap, w, h, 2.4);
      chList.push('N(drv)');
    }

    const ormData = packMegascansORM(w, h, {
      orm: preOrm && preOrm.width === w ? preOrm.data : null,
      ao: ao && ao.width === w ? ao.data : null,
      roughness: rgh && rgh.width === w ? rgh.data : null,
      gloss: gls && gls.width === w ? gls.data : null,
      metalness: met && met.width === w ? met.data : null,
    });
    if (preOrm) chList.push('ORM');
    if (ao) chList.push('AO');
    if (rgh) chList.push('R');
    if (gls) chList.push('G');
    if (met) chList.push('M');

    builtTexSet = makeTextureSet(w, h, albedoData, normalData, ormData);

    if (state.dropTarget === 'scatter') {
      if (state.customScatterTex) state.customScatterTex.dispose();
      state.customScatterTex = builtTexSet;
    } else if (state.dropTarget === 'hero' || parsedGlb) {
      if (state.customHeroTex) state.customHeroTex.dispose();
      state.customHeroTex = builtTexSet;
    } else {
      state.activeTex = builtTexSet;
    }
  }

  state.customAssetName = label;
  state.customAssetInfo = {
    name: label,
    kind: cls.kind,
    lod: cls.preferredLod,
    channels: chList,
    triCount: parsedGlb ? parsedGlb.triCount : null,
    warnings: cls.warnings,
  };

  document.getElementById('assetStatus').innerHTML =
    `Loaded: <strong>${label}</strong><br>` +
    `${cls.kind} · ${cls.preferredLod}` +
    (parsedGlb ? ` · ${parsedGlb.triCount.toLocaleString()} tris` : '') +
    (chList.length ? `<br>Maps: <strong>${chList.join(' · ')}</strong>` : '');

  return state.customAssetInfo;
}

async function handleFileList(files) {
  const entriesMap = new Map();
  let metaObj = null;
  for (const file of files) {
    const ab = await file.arrayBuffer();
    const bytes = new Uint8Array(ab);
    const name = file.webkitRelativePath || file.name;
    if (/\.zip$/i.test(file.name)) {
      const zipEntries = await extractZipEntries(bytes);
      for (const [k, v] of zipEntries.entries()) {
        entriesMap.set(k, v);
        if (/\.json$/i.test(k) && !metaObj) {
          try { metaObj = parseMegascansMetadata(new TextDecoder().decode(v)); } catch {}
        }
      }
    } else {
      entriesMap.set(name, bytes);
      if (/\.json$/i.test(file.name) && !metaObj) {
        try { metaObj = parseMegascansMetadata(new TextDecoder().decode(bytes)); } catch {}
      }
    }
  }
  if (entriesMap.size === 0) return null;
  return applyMegascansData(entriesMap, Array.from(entriesMap.keys()), metaObj);
}

// ---------------------------------------------------------------------------
// Modal: Ed25519 Signed Receipt & 1-Click Export
// ---------------------------------------------------------------------------
const modalBackdrop = document.getElementById('modalBackdrop');
const modalTitle = document.getElementById('modalTitle');
const modalBody = document.getElementById('modalBody');

function openModal(title, htmlNodeOrHtml) {
  modalTitle.textContent = title;
  modalBody.innerHTML = '';
  if (typeof htmlNodeOrHtml === 'string') modalBody.innerHTML = htmlNodeOrHtml;
  else modalBody.appendChild(htmlNodeOrHtml);
  modalBackdrop.classList.add('open');
}
function closeModal() { modalBackdrop.classList.remove('open'); }
document.getElementById('modalCloseBtn').onclick = closeModal;
modalBackdrop.addEventListener('click', (e) => { if (e.target === modalBackdrop) closeModal(); });

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getActiveHeroRaw() {
  return state.customHeroMesh ? state.customHeroMesh.raw : heroGeos[state.biomeId].raw;
}

function getActiveExportAsset() {
  const hero = getActiveHeroRaw();
  const tex = state.customHeroTex || state.activeTex;
  return {
    name: state.customAssetName || `vaektor-${state.biomeId}-monolith`,
    mode: 'pbr-card',
    width: tex.width,
    height: tex.height,
    positions: hero.positions,
    normals: hero.normals,
    uvs: hero.uvs,
    tangents: hero.tangents,
    indices: hero.indices,
    mesh: {
      positions: hero.positions,
      normals: hero.normals,
      uvs: hero.uvs,
      tangents: hero.tangents,
      indices: hero.indices,
    },
    textures: {
      width: tex.width,
      height: tex.height,
      albedo: tex.albedoRaw,
      normal: tex.normalRaw,
      orm: tex.ormRaw,
    },
  };
}

async function signCurrentReceipt() {
  const payload = {
    showcase: 'vaektor-megascans-vault',
    biome: state.biomeId,
    asset: state.customAssetName || BIOMES[state.biomeId].title,
    instances: state.instanceCount,
    visibleCount: state.visibleCount,
    culledPct: Number(state.culledPct.toFixed(2)),
    testedNodes: state.testedNodes,
    wasmSimd128: wasmActive,
    wasmPackUs: Number(lastWasmUs.toFixed(2)),
    wetness: state.wetness,
    flipNormalY: state.flipNormalY,
    timestamp: new Date().toISOString(),
  };
  const seedHex = sha256Hex(`vaektor-megascans-vault:${state.biomeId}:${state.instanceCount}`);
  const receipt = signSe3Receipt(payload, seedHex);
  const verify = verifySe3Receipt(receipt);
  state.lastReceipt = { receipt, verify };
  return state.lastReceipt;
}

function runVisualOracle() {
  renderFrame(performance.now(), false);
  const w = canvas.width;
  const h = canvas.height;
  const px = new Uint8Array(w * h * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const items = [];
  const sampleN = Math.min(state.instanceCount, 256);
  for (let i = 0; i < sampleN; i++) {
    const bo = i * 6;
    const sc = scatterBase[bo + 5];
    items.push({
      id: `rock_${i}`,
      x: scatterBase[bo],
      z: scatterBase[bo + 2],
      minY: scatterBase[bo + 1] - 0.14 * sc,
      maxY: scatterBase[bo + 1] + 0.28 * sc,
    });
  }
  const report = evaluateVisualOracle({
    rgba: px,
    width: w,
    height: h,
    items,
    groundY: terrainHeight,
  });
  state.lastOracle = report;
  return report;
}

document.getElementById('oracleBtn').onclick = () => {
  const report = runVisualOracle();
  const wrap = document.createElement('div');
  wrap.style.cssText = 'display:flex;flex-direction:column;gap:8px;';
  const badge = document.createElement('div');
  badge.style.cssText = `font-family:var(--mono);font-size:0.7rem;color:${report.ok ? 'var(--ok)' : 'var(--accent-hi)'};`;
  badge.textContent = `VISUAL ORACLE: ${report.ok ? 'PASS' : 'WARN'} · codes: ${report.codes.length ? report.codes.join(', ') : 'NONE'}`;
  const pre = document.createElement('pre');
  pre.textContent = JSON.stringify(report, null, 2);
  wrap.append(badge, pre);
  openModal('VISUAL ORACLE PHOTOMETRY & GROUNDING', wrap);
};

document.getElementById('receiptBtn').onclick = async () => {
  const { receipt, verify } = await signCurrentReceipt();
  const pre = document.createElement('pre');
  pre.textContent = JSON.stringify({ verified: verify.valid, schema: receipt.schema, receipt }, null, 2);
  const wrap = document.createElement('div');
  wrap.style.cssText = 'display:flex;flex-direction:column;gap:8px;';
  const badge = document.createElement('div');
  badge.style.cssText = 'font-family:var(--mono);font-size:0.7rem;color:var(--ok);';
  badge.textContent = `RFC 8032 Ed25519 VERIFIED: ${verify.valid ? 'PASS' : 'FAIL'} · sig ${String(receipt.signature || '').slice(0, 20)}…`;
  const copyBtn = document.createElement('button');
  copyBtn.className = 'chip-btn primary';
  copyBtn.textContent = 'Copy Receipt JSON';
  copyBtn.style.justifyContent = 'center';
  copyBtn.onclick = () => navigator.clipboard?.writeText(pre.textContent);
  wrap.append(badge, pre, copyBtn);
  openModal('ED25519 SCENE RECEIPT', wrap);
};

document.getElementById('exportBtn').onclick = () => {
  const wrap = document.createElement('div');
  wrap.style.cssText = 'display:flex;flex-direction:column;gap:8px;';
  const note = document.createElement('div');
  note.style.cssText = 'font-size:0.75rem;color:var(--muted);';
  note.textContent = 'Export the active photogrammetry hero mesh + PBR textures directly in your browser (zero server upload).';
  const grid = document.createElement('div');
  grid.className = 'grid-2';

  const makeExpBtn = (label, fn) => {
    const b = document.createElement('button');
    b.className = 'chip-btn';
    b.style.cssText = 'justify-content:center;height:34px;';
    b.textContent = label;
    b.onclick = fn;
    return b;
  };

  grid.append(
    makeExpBtn('Download .GLB', () => {
      const asset = getActiveExportAsset();
      const glb = exportGLB(asset.mesh, { textures: asset.textures });
      downloadBlob(new Blob([glb], { type: 'model/gltf-binary' }), `${asset.name}.glb`);
    }),
    makeExpBtn('Unity C# (.cs)', () => {
      const asset = getActiveExportAsset();
      const cs = exportUnityCSharp(asset, { className: 'VaektorMegascansAsset' });
      downloadBlob(new Blob([cs], { type: 'text/plain' }), `${asset.name}.cs`);
    }),
    makeExpBtn('Godot 4 (.gd)', () => {
      const asset = getActiveExportAsset();
      const gd = exportGodotGDScript(asset, { className: 'VaektorMegascansAsset' });
      downloadBlob(new Blob([gd], { type: 'text/plain' }), `${asset.name}.gd`);
    }),
    makeExpBtn('RaySynapse (.ts)', () => {
      const asset = getActiveExportAsset();
      const lk = state.lookId !== 'biome' ? state.lookId : 'golden';
      const ts = exportRaySynapseTS(asset, { name: asset.name, look: lk });
      downloadBlob(new Blob([ts], { type: 'text/typescript' }), `${asset.name}.ts`);
    }),
    makeExpBtn('Standalone .HTML', () => {
      const asset = getActiveExportAsset();
      const html = generateVaektorHTML(asset);
      downloadBlob(new Blob([html], { type: 'text/html' }), `${asset.name}.html`);
    }),
  );

  wrap.append(note, grid);
  openModal('1-CLICK ENGINE EXPORT', wrap);
};

// ---------------------------------------------------------------------------
// UI Event Bindings
// ---------------------------------------------------------------------------
document.querySelectorAll('[data-biome]').forEach((btn) => {
  btn.onclick = () => setBiome(btn.dataset.biome);
});
document.querySelectorAll('[data-view]').forEach((btn) => {
  btn.onclick = () => {
    state.viewMode = Number(btn.dataset.view);
    document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('active', b === btn));
    document.getElementById('splitRow').style.display = state.viewMode === 1 ? 'grid' : 'none';
    updateSplitDivider();
  };
});
document.querySelectorAll('[data-count]').forEach((btn) => {
  btn.onclick = () => {
    state.instanceCount = Number(btn.dataset.count);
    document.querySelectorAll('[data-count]').forEach((b) => b.classList.toggle('active', b === btn));
    const t0 = performance.now();
    if (wasmActive) allPacked.set(fillXlPacked(state.instanceCount));
    else fillJsPacked(state.instanceCount, 0);
    lastWasmUs = (performance.now() - t0) * 1000;
  };
});
document.querySelectorAll('[data-target]').forEach((btn) => {
  btn.onclick = () => {
    state.dropTarget = btn.dataset.target;
    document.querySelectorAll('[data-target]').forEach((b) => b.classList.toggle('active', b === btn));
  };
});

function updateSplitDivider() {
  const el = document.getElementById('splitDivider');
  if (state.viewMode === 1) {
    el.style.display = 'block';
    el.style.left = `${(state.splitX * 100).toFixed(1)}%`;
  } else {
    el.style.display = 'none';
  }
}

document.getElementById('splitSlider').oninput = (e) => {
  state.splitX = Number(e.target.value);
  document.getElementById('splitVal').textContent = `${Math.round(state.splitX * 100)}%`;
  updateSplitDivider();
};
document.getElementById('wetSlider').oninput = (e) => {
  state.wetness = Number(e.target.value);
  document.getElementById('wetVal').textContent = state.wetness.toFixed(2);
};
document.getElementById('normSlider').oninput = (e) => {
  state.normalScale = Number(e.target.value);
  document.getElementById('normVal').textContent = state.normalScale.toFixed(2);
};
document.getElementById('sunSlider').oninput = (e) => {
  state.sunAzim = Number(e.target.value);
  document.getElementById('sunVal').textContent = `${Math.round(state.sunAzim * 180 / Math.PI)}°`;
};
document.getElementById('elevSlider').oninput = (e) => {
  state.sunElev = Number(e.target.value);
  document.getElementById('elevVal').textContent = `${Math.round(state.sunElev * 180 / Math.PI)}°`;
};
document.querySelectorAll('[data-look]').forEach((btn) => {
  btn.onclick = () => applyLookPreset(btn.dataset.look);
});
document.getElementById('contactShadowToggle').onchange = (e) => { state.contactShadows = e.target.checked; };
document.getElementById('capsuleShadeToggle').onchange = (e) => { state.capsuleShade = e.target.checked; };
let wgslCuller = null;
let wgslCullBusy = false;
let lastWgslResult = null;
async function setWgslCull(enabled) {
  state.wgslCull = Boolean(enabled);
  const el = document.getElementById('wgslCullToggle');
  if (el) el.checked = state.wgslCull;
  if (!state.wgslCull) {
    state.meshletBackend = 'cpu';
    lastWgslResult = null;
    return 'cpu';
  }
  if (!wgslCuller) {
    wgslCuller = await createWebGPUMeshletCuller({ wgslUrl: './vaektor-webgpu-meshlets.wgsl' });
  }
  state.meshletBackend = wgslCuller.backend;
  const cell = document.getElementById('telMeshlets');
  if (!wgslCuller.available) {
    if (cell) cell.title = `WebGPU unavailable (${wgslCuller.reason || 'fallback'}) — running CPU meshlet cull`;
    console.info(`[Megascans Vault] WebGPU unavailable (${wgslCuller.reason || 'fallback'}) — using CPU meshlet cull`);
  } else {
    if (cell) cell.title = 'WebGPU WGSL meshlet compute backend active (@workgroup_size(64))';
    console.info('[Megascans Vault] WebGPU WGSL meshlet compute backend active (@workgroup_size(64))');
  }
  return state.meshletBackend;
}
document.getElementById('hiZToggle').onchange = (e) => { state.hiZCulling = e.target.checked; };
document.getElementById('wgslCullToggle').onchange = (e) => { setWgslCull(e.target.checked); };
document.getElementById('flipNormalToggle').onchange = (e) => { state.flipNormalY = e.target.checked; };
document.getElementById('bvhOverlayToggle').onchange = (e) => { state.bvhOverlay = e.target.checked; };
document.getElementById('autoOrbitToggle').onchange = (e) => { state.autoOrbit = e.target.checked; };
document.getElementById('drawerToggleBtn').onclick = () => drawer.classList.toggle('collapsed');
document.getElementById('closeDrawerBtn').onclick = () => drawer.classList.add('collapsed');
document.getElementById('resetCamBtn').onclick = () => {
  cam.setView(0.58, 0.28, 10.5, [0, 1.65, 0]);
  cam.resetDrag();
};
document.getElementById('qualityBtn').onclick = (e) => {
  state.ultraQuality = !state.ultraQuality;
  e.target.textContent = state.ultraQuality ? 'HDR: ULTRA' : 'HDR: 60 FPS';
};

const fileInput = document.getElementById('fileInput');
document.getElementById('topImportBtn').onclick = () => fileInput.click();
document.getElementById('dropZone').onclick = () => fileInput.click();
fileInput.onchange = async (e) => {
  if (e.target.files?.length) await handleFileList(e.target.files);
  fileInput.value = '';
};

const dropOverlay = document.getElementById('dropOverlay');
let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragDepth++;
  dropOverlay.classList.add('active');
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('dragleave', (e) => {
  e.preventDefault();
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropOverlay.classList.remove('active');
});
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  dragDepth = 0;
  dropOverlay.classList.remove('active');
  if (e.dataTransfer?.files?.length) await handleFileList(e.dataTransfer.files);
});

// ---------------------------------------------------------------------------
// Render Loop
// ---------------------------------------------------------------------------
function bindPbrUniforms(u, cfg, tex, sunDir, uvScale, isGround, w, capsules = null) {
  gl.uniformMatrix4fv(u.viewProj, false, cam.viewProj);
  if (u.model) gl.uniformMatrix4fv(u.model, false, IDENT_MAT4);
  gl.uniform1f(u.uvScale, uvScale);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex.albedo); gl.uniform1i(u.albedo, 0);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex.normal); gl.uniform1i(u.normal, 1);
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tex.orm); gl.uniform1i(u.orm, 2);
  gl.uniform3fv(u.camPos, cam.eye);
  gl.uniform3fv(u.sunDir, sunDir);
  gl.uniform3fv(u.sunCol, cfg.sunColor);
  gl.uniform3fv(u.skyTop, cfg.skyTop);
  gl.uniform3fv(u.skyHorizon, cfg.skyHorizon);
  gl.uniform3fv(u.fogCol, cfg.fogCol);
  gl.uniform1f(u.fogDensity, cfg.fogDensity);
  gl.uniform3fv(u.rimCol, cfg.rimCol);
  gl.uniform3f(u.accentPos, 0.0, 1.35, 1.1);
  gl.uniform3fv(u.accentCol, cfg.accentEmissive);
  gl.uniform3fv(u.tint, isGround > 0.5 ? [1, 1, 1] : cfg.scatterTint);
  gl.uniform1f(u.normalScale, state.normalScale);
  gl.uniform1f(u.flipNormalY, state.flipNormalY ? 1.0 : 0.0);
  gl.uniform1f(u.wetness, state.wetness);
  gl.uniform1f(u.isGround, isGround);
  gl.uniform1i(u.viewMode, state.viewMode);
  gl.uniform1f(u.splitX, state.splitX);
  gl.uniform1f(u.viewportW, w);
  gl.uniform1f(u.time, elapsedSec);
  if (capsules && state.capsuleShade && capsules.count > 0) {
    gl.uniform1i(u.capCount, capsules.count);
    gl.uniform4fv(u.capA, capsules.capA);
    gl.uniform4fv(u.capB, capsules.capB);
    gl.uniform1f(u.capStr, isGround > 0.5 ? 0.68 : 0.42);
  } else {
    gl.uniform1i(u.capCount, 0);
  }
  gl.uniform1f(u.useClusterCol, 0.0);
}

let elapsedSec = 0;
let lastFrameMs = performance.now();
let fpsAccum = 0, fpsFrames = 0;
let orbitYaw = 0.58;

function renderFrame(nowMs, scheduleNext = true) {
  const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) * 0.001));
  lastFrameMs = nowMs;
  elapsedSec += dt;
  fpsAccum += dt;
  fpsFrames++;
  if (fpsAccum >= 0.45) {
    state.fps = Math.round(fpsFrames / fpsAccum);
    fpsAccum = 0;
    fpsFrames = 0;
  }

  const aspect = resize();
  const width = canvas.width;
  const height = canvas.height;

  if (state.autoOrbit && !cam.userDragged) {
    orbitYaw += dt * 0.14;
    cam.setView(orbitYaw, 0.27 + Math.sin(elapsedSec * 0.22) * 0.05, 10.6, [0, 1.7, 0]);
  }
  cam.update(aspect);

  const cfg = getActiveLightingCfg();
  const ce = Math.cos(state.sunElev);
  const sunDir = [Math.cos(state.sunAzim) * ce, Math.sin(state.sunElev), Math.sin(state.sunAzim) * ce];
  const hero = state.customHeroMesh || heroGeos[state.biomeId];

  // INT8 BVH + optional Hi-Z Depth Pyramid Occlusion Culling
  const bvh = getBVH(state.instanceCount);
  let cull;
  if (state.hiZCulling && hero.occluderBox) {
    rasterizeOccludersToHiZ(hiZPyramid, [hero.occluderBox], cam.viewProj);
    cull = cullBVHFrustumAndHiZ(bvh, cam.viewProj, hiZPyramid);
  } else {
    const fc = cullBVHFrustum(bvh, cam.viewProj);
    cull = { ...fc, frustumCulledNodes: fc.culledNodes, occlusionCulledNodes: 0 };
  }
  state.hiZOccludedNodes = cull.occlusionCulledNodes;
  const visIdx = cull.visibleIndices;
  const visCount = visIdx.length;
  state.visibleCount = visCount;
  state.testedNodes = cull.testedNodes;
  state.culledNodes = cull.culledNodes;
  state.culledPct = state.instanceCount > 0 ? ((state.instanceCount - visCount) / state.instanceCount) * 100 : 0;

  for (let i = 0; i < visCount; i++) {
    const src = visIdx[i] * 8;
    const dst = i * 8;
    visiblePacked[dst] = allPacked[src];
    visiblePacked[dst + 1] = allPacked[src + 1];
    visiblePacked[dst + 2] = allPacked[src + 2];
    visiblePacked[dst + 3] = allPacked[src + 3];
    visiblePacked[dst + 4] = allPacked[src + 4];
    visiblePacked[dst + 5] = allPacked[src + 5];
    visiblePacked[dst + 6] = allPacked[src + 6];
    visiblePacked[dst + 7] = allPacked[src + 7];
  }

  // Render to HDR PostFX framebuffer
  postFX.begin(width, height);
  gl.enable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  gl.clearColor(cfg.fogCol[0], cfg.fogCol[1], cfg.fogCol[2], 1.0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  // 1. Atmospheric Sky Dome
  gl.depthMask(false);
  gl.useProgram(skyProg);
  gl.bindVertexArray(skyVao);
  gl.uniformMatrix4fv(uSky.invVP, false, cam.invViewProj);
  gl.uniform3fv(uSky.camPos, cam.eye);
  gl.uniform3fv(uSky.sunDir, sunDir);
  gl.uniform3fv(uSky.sunCol, cfg.sunColor);
  gl.uniform3fv(uSky.skyTop, cfg.skyTop);
  gl.uniform3fv(uSky.skyHorizon, cfg.skyHorizon);
  gl.uniform1f(uSky.time, elapsedSec);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.depthMask(true);

  // 2. Ground Displacement Terrain (with Analytical Capsule Body Shade from Hero Monument)
  gl.useProgram(pbrProg);
  bindPbrUniforms(uPbr, cfg, state.activeTex, sunDir, cfg.uvScaleGround, 1.0, width, hero.capsules);
  gl.bindVertexArray(groundMesh.vao);
  gl.drawElements(gl.TRIANGLES, groundMesh.idxCount, groundMesh.idxType, 0);

  // 3. Hero Photogrammetry Monument (Spatial Meshlet Cluster Culling + optional WebGPU WGSL + Debug Mode 5)
  const heroTex = state.customHeroTex || state.activeTex;
  if (state.wgslCull && wgslCuller?.available && hero.meshlets && !wgslCullBusy) {
    wgslCullBusy = true;
    const refHero = hero.meshlets;
    const vpCopy = Float32Array.from(cam.viewProj);
    const eyeCopy = [cam.eye[0], cam.eye[1], cam.eye[2]];
    wgslCuller.cull(refHero, vpCopy, eyeCopy, { backfaceCull: true })
      .then((res) => { lastWgslResult = { ref: refHero, res }; })
      .catch(() => { lastWgslResult = null; })
      .finally(() => { wgslCullBusy = false; });
  }
  const mlCull = (state.wgslCull && wgslCuller?.available && lastWgslResult && lastWgslResult.ref === hero.meshlets)
    ? lastWgslResult.res
    : cullMeshletClusters(hero.meshlets, cam.viewProj, cam.eye, null, { backfaceCull: true });
  const activeBackend = mlCull.backend === 'webgpu' ? 'wgsl' : 'cpu';
  state.meshletStats = {
    visibleCount: mlCull.visibleCount,
    totalClusters: mlCull.totalClusters,
    coneCulled: mlCull.coneCulled ?? 0,
    cullPct: mlCull.cullPct,
    backend: activeBackend,
  };
  bindPbrUniforms(uPbr, cfg, heroTex, sunDir, state.customHeroMesh ? 1.0 : cfg.uvScaleHero, 0.0, width, hero.capsules);
  gl.bindVertexArray(hero.vao);
  if (state.viewMode === 5 && hero.meshlets) {
    gl.uniform1f(uPbr.useClusterCol, 1.0);
    const idxBytes = hero.idxType === gl.UNSIGNED_INT ? 4 : 2;
    for (let i = 0; i < mlCull.visibleClusterIds.length; i++) {
      const c = hero.meshlets.clusters[mlCull.visibleClusterIds[i]];
      gl.uniform3fv(uPbr.clusterCol, c.color);
      gl.drawElements(gl.TRIANGLES, c.indexCount, hero.idxType, c.firstIndex * idxBytes);
    }
    gl.uniform1f(uPbr.useClusterCol, 0.0);
  } else {
    gl.drawElements(gl.TRIANGLES, hero.idxCount, hero.idxType, 0);
  }

  // 4. Instanced Photogrammetry Scatter Field (culled by INT8 BVH)
  if (visCount > 0) {
    gl.useProgram(pbrInstProg);
    const scTex = state.customScatterTex || state.activeTex;
    bindPbrUniforms(uInst, cfg, scTex, sunDir, 1.4, 0.0, width);
    gl.bindBuffer(gl.ARRAY_BUFFER, scatterGPU.instBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, visiblePacked.subarray(0, visCount * 8));
    gl.bindVertexArray(scatterGPU.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, scatterGPU.idxCount, scatterGPU.idxType, 0, visCount);
  }

  // 5. Optional INT8 BVH Wireframe Overlay
  if (state.bvhOverlay) {
    lineBatch.clear();
    const maxBoxes = Math.min(visCount, 260);
    for (let i = 0; i < maxBoxes; i++) {
      const o = visIdx[i] * 6;
      lineBatch.box(
        scatterAABBs[o], scatterAABBs[o + 1], scatterAABBs[o + 2],
        scatterAABBs[o + 3], scatterAABBs[o + 4], scatterAABBs[o + 5],
        0.0, 0.90, 0.60, 0.52,
      );
    }
    // Root BVH outer envelope in accent orange
    lineBatch.box(
      bvh.rootMin[0], bvh.rootMin[1], bvh.rootMin[2],
      bvh.rootMax[0], bvh.rootMax[1], bvh.rootMax[2],
      1.0, 0.30, 0.0, 0.72,
    );
    lineBatch.draw(cam, false);
  }

  // 6. Screen-Space Contact Shadows + HDR Bloom + ACES Filmic Tone Mapping
  postFX.end({
    cam,
    grade: cfg.grade,
    exposure: cfg.exposure,
    bloomTight: state.ultraQuality ? (cfg.bloomTight ?? 0.16) : 0.10,
    bloomWide: state.ultraQuality ? (cfg.bloomWide ?? 0.11) : 0.06,
    contactShadows: {
      enabled: state.contactShadows && state.viewMode === 0,
      sunDir,
      maxDist: 0.72,
      thickness: 0.015,
      strength: 0.56,
      bias: 0.0007,
    },
  });

  // Update DOM HUD telemetry
  document.getElementById('hudFps').textContent = `${state.fps} FPS`;
  document.getElementById('hudVis').textContent = `${visCount}/${state.instanceCount}`;
  document.getElementById('hudCull').textContent = `${state.culledPct.toFixed(1)}% CULLED`;
  document.getElementById('telVis').textContent = `${visCount} / ${state.instanceCount}`;
  document.getElementById('telCull').textContent = `${state.culledPct.toFixed(1)}%` + (state.hiZOccludedNodes > 0 ? ` (${state.hiZOccludedNodes}h)` : '');
  document.getElementById('telMeshlets').textContent = `${state.meshletStats.visibleCount}/${state.meshletStats.totalClusters} · ${state.meshletStats.backend.toUpperCase()}`;
  document.getElementById('telWasm').textContent = `${lastWasmUs.toFixed(1)} µs`;

  if (scheduleNext) requestAnimationFrame(renderFrame);
}

// ---------------------------------------------------------------------------
// Synthetic Fab .zip self-test + deterministic QA hook
// ---------------------------------------------------------------------------
async function testSyntheticFabZip() {
  const geo = buildBrutalistMonolith();
  const glb = exportGLB(geo, {
    textures: {
      width: 4,
      height: 4,
      albedo: new Uint8ClampedArray(4 * 4 * 4).map((_, i) => (i % 4 === 3 ? 255 : (i % 4 === 0 ? 225 : 130))),
    },
  });
  const enc = new TextEncoder();
  const metaRaw = enc.encode(JSON.stringify({ id: 'fab_qa_01', name: 'QA Fab Megascans Monolith' }));
  const files = [
    { name: 'QA_Monolith_LOD0.glb', data: new Uint8Array(glb) },
    { name: 'metadata.json', data: metaRaw },
  ];
  const local = [], cd = [];
  let off = 0;
  for (const f of files) {
    const nb = enc.encode(f.name);
    const lfh = new Uint8Array(30 + nb.length);
    const ldv = new DataView(lfh.buffer);
    ldv.setUint32(0, 0x04034b50, true); ldv.setUint16(4, 20, true);
    ldv.setUint32(18, f.data.length, true); ldv.setUint32(22, f.data.length, true);
    ldv.setUint16(26, nb.length, true); lfh.set(nb, 30);
    const cdh = new Uint8Array(46 + nb.length);
    const cdv = new DataView(cdh.buffer);
    cdv.setUint32(0, 0x02014b50, true); cdv.setUint16(4, 20, true); cdv.setUint16(6, 20, true);
    cdv.setUint32(20, f.data.length, true); cdv.setUint32(24, f.data.length, true);
    cdv.setUint16(28, nb.length, true); cdv.setUint32(42, off, true); cdh.set(nb, 46);
    local.push(lfh, f.data); cd.push(cdh); off += lfh.length + f.data.length;
  }
  const cdLen = cd.reduce((s, x) => s + x.length, 0);
  const eocd = new Uint8Array(22);
  const edv = new DataView(eocd.buffer);
  edv.setUint32(0, 0x06054b50, true); edv.setUint16(8, files.length, true);
  edv.setUint16(10, files.length, true); edv.setUint32(12, cdLen, true); edv.setUint32(16, off, true);
  const zip = new Uint8Array(off + cdLen + 22);
  let p = 0;
  for (const part of local) { zip.set(part, p); p += part.length; }
  for (const part of cd) { zip.set(part, p); p += part.length; }
  zip.set(eocd, p);

  const fileObj = new File([zip], 'QA_Fab_Megascans.zip', { type: 'application/zip' });
  state.dropTarget = 'hero';
  return handleFileList([fileObj]);
}

window.__megascansVault = {
  setBiome: async (id) => {
    setBiome(id);
    const tex = await loadBiomeTextures(id);
    state.activeTex = tex;
    return true;
  },
  setViewMode: (m) => {
    state.viewMode = Number(m);
    document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('active', Number(b.dataset.view) === state.viewMode));
    document.getElementById('splitRow').style.display = state.viewMode === 1 ? 'grid' : 'none';
    updateSplitDivider();
  },
  setWetness: (w) => {
    state.wetness = Number(w);
    document.getElementById('wetSlider').value = String(state.wetness);
    document.getElementById('wetVal').textContent = state.wetness.toFixed(2);
  },
  setInstanceCount: (n) => {
    state.instanceCount = Number(n);
    document.querySelectorAll('[data-count]').forEach((b) => b.classList.toggle('active', Number(b.dataset.count) === state.instanceCount));
    if (wasmActive) allPacked.set(fillXlPacked(state.instanceCount));
    else fillJsPacked(state.instanceCount, 0);
  },
  setBvhOverlay: (v) => {
    state.bvhOverlay = Boolean(v);
    document.getElementById('bvhOverlayToggle').checked = state.bvhOverlay;
  },
  setAutoOrbit: (v) => {
    state.autoOrbit = Boolean(v);
    document.getElementById('autoOrbitToggle').checked = state.autoOrbit;
  },
  setDrawerOpen: (v) => {
    drawer.classList.toggle('collapsed', !v);
  },
  setCamera: (yaw, pitch, dist, target = [0, 1.7, 0]) => {
    orbitYaw = yaw;
    state.autoOrbit = false;
    document.getElementById('autoOrbitToggle').checked = false;
    cam.setView(yaw, pitch, dist, target);
  },
  setLookPreset: (id) => applyLookPreset(id),
  setContactShadows: (v) => { state.contactShadows = Boolean(v); document.getElementById('contactShadowToggle').checked = state.contactShadows; },
  setCapsuleShade: (v) => { state.capsuleShade = Boolean(v); document.getElementById('capsuleShadeToggle').checked = state.capsuleShade; },
  setHiZCulling: (v) => { state.hiZCulling = Boolean(v); document.getElementById('hiZToggle').checked = state.hiZCulling; },
  setWgslCull,
  runVisualOracle,
  testSyntheticFabZip,
  signReceipt: signCurrentReceipt,
  getTelemetry: () => ({
    biome: state.biomeId,
    lookId: state.lookId,
    instanceCount: state.instanceCount,
    visibleCount: state.visibleCount,
    culledPct: state.culledPct,
    testedNodes: state.testedNodes,
    culledNodes: state.culledNodes,
    hiZOccludedNodes: state.hiZOccludedNodes,
    meshletStats: state.meshletStats,
    wasmActive,
    wasmUs: lastWasmUs,
    fps: state.fps,
    customAsset: state.customAssetInfo,
    receiptVerified: state.lastReceipt ? state.lastReceipt.verify.valid : null,
    oracleOk: state.lastOracle ? state.lastOracle.ok : null,
  }),
};

// Boot
(async function boot() {
  fillJsPacked(MAX_INST, 0);
  await Promise.all([
    initXlSimd(),
    loadBiomeTextures('basalt').then((set) => { state.activeTex = set; }),
  ]);
  setBiome('basalt');
  requestAnimationFrame(renderFrame);
})();
