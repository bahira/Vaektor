// CHRONO AETHER — Photorealistic Zero-Three.js Raw WebGL2 HDR Renderer (VÆKTOR v3.13.0)
// Features:
//   - Adaptive Quality Tiers (ULTRA / HIGH / PERF) with live MSAA/DoF/AO/Fog/Bloom/DPR control
//   - Instant-Boot Progressive Streaming (initial era panorama + visible cast -> background slices)
//   - Flush carved travertine/obsidian circular sanctuary terrace w/ beveled dark-bronze trim,
//     real planar panorama reflection, hairline metallic-gold leaf inlay & horizon mist
//   - Ornate multi-tiered fluted columns + flickering 2700K brazier embers & warm marble pools
//   - 11 Dual-View RigMesh-3D GPU-DQS Actors (ZERO placeholder geometric NPCs!) w/ live 26-bone wing flapping
//   - FFVII/VIII/IX/X Fixed-Camera Pre-Rendered Zones w/ transparent shadow-catcher & luminous ground pools
//   - Skies of Arcadia 3D Sky-Sea Overworld w/ procedural Epoch-Invincible airship, floating islands & beacons
//   - Physically calibrated skin/cloth/brushed-metal PBR, warm sun key + cool sky bounce, multi-lobe AO
//   - Soft optical camera-facing Gaussian bokeh Pyreflies driven by XL SIMD128 instances
//   - Zero per-frame GC allocations + cached static era architecture GPU uploads
//   - INT8 Quantized BVH Frustum Culling + live perf telemetry

import {
  createGL2,
  createPostFX,
  createInstancedMesh,
  createSkinnedRenderer,
  createPBRTextureBundle,
  createLineBatch,
  geoChamferBox,
  geoCylinder,
  geoTorusRing,
  geoOctaCore,
  geoSphere,
  mat4LookAt,
  mat4Perspective,
  mat4Mul,
  mat4Invert,
} from '../vaektor-gl2.mjs';
import {
  imgToVaektor,
  imageSourceToRGBA,
  sampleArticulatedPose,
  solveTwoBoneArmIK,
  groundRigStanceFoot,
  stepSpringBones,
  solveFootSlopeIK,
  loadHoloStackXl,
} from '../engine/img-to-vaektor.mjs';
import { evaluateRig } from '../engine/skeletal-rig.mjs';
import { buildQuantizedBVH, cullBVHFrustum } from '../engine/frustum-cull.mjs';
import { loadStaticGLB } from './glb-props.mjs';
import {
  PANO_VERT, PANO_FRAG,
  SANCTUARY_FLOOR_VERT, SANCTUARY_FLOOR_FRAG,
  CONE_VERT, CONE_FRAG,
  SABER_VERT, SABER_FRAG,
  FLARE_VERT, FLARE_FRAG,
  PORTAL_VERT, PORTAL_FRAG,
  SWARM_VERT, SWARM_FRAG,
  SHADOW_CATCHER_VERT, SHADOW_CATCHER_FRAG,
  SKY_SEA_VERT, SKY_SEA_FRAG,
  TRANSITION_VERT, TRANSITION_FRAG,
  WEATHER_VERT, WEATHER_FRAG,
  WORLD_TERRAIN_VERT, WORLD_TERRAIN_FRAG,
  WORLD_OCEAN_VERT, WORLD_OCEAN_FRAG,
  HELIOS_SKY_VERT, HELIOS_SKY_FRAG,
  HELIOS_PBR_VERT, HELIOS_PBR_FRAG,
  HELIOS_MIST_VERT, HELIOS_MIST_FRAG,
} from './shaders.mjs';
import {
  buildFoundryCathedralSet,
  buildChronoCorePedestal,
  buildChronoCoreAssembly,
  buildWorldMegastructureSet,
} from './helios-world.mjs';
import {
  ERAS,
  ZONES,
  SKY_ISLANDS,
  SKY_DISCOVERIES,
  sampleWorldHeight,
  getWorldMapProps,
  ENCOUNTERS,
  NPCS_BY_ERA,
  INTERACTABLES_BY_ERA,
  getEraProps,
  getZoneProps,
} from './story-data.mjs';
import {
  buildClockGearMesh,
  buildMakoPipeMesh,
  buildWorldTerrainMesh,
  buildGableRoofMesh,
  buildPedimentMesh,
  buildRibbedDomeMesh,
  buildStaircaseMesh,
  buildAwningMesh,
  buildWindmillBladeMesh,
  buildStoneBridgeMesh,
  buildSkyWhaleMesh,
  buildBellMesh,
  buildSdfCanopyMesh,
  buildSdfBoulderMesh,
  buildOrnateChestBaseMesh,
  buildOrnateChestLidMesh,
} from './geometry.mjs';
import { fitRigCapsules } from '../engine/render-passes.mjs';
import { evaluateVisualOracle } from '../engine/visual-oracle.mjs';
import { createChronoMotionDirector } from './motion-director.mjs';
import { createChronoFxSim, BANNER_COUNT, NODES_PER_BANNER } from './fx-sim.mjs';

function qWXYZFromYawInto(yaw, out) {
  const h = yaw * 0.5;
  out[0] = Math.cos(h); out[1] = 0; out[2] = Math.sin(h); out[3] = 0;
  return out;
}
function qXYZWFromEulerInto(rx, ry, rz, out) {
  const cx = Math.cos(rx * 0.5), sx = Math.sin(rx * 0.5);
  const cy = Math.cos(ry * 0.5), sy = Math.sin(ry * 0.5);
  const cz = Math.cos(rz * 0.5), sz = Math.sin(rz * 0.5);
  out[0] = sx * cy * cz + cx * sy * sz;
  out[1] = cx * sy * cz - sx * cy * sz;
  out[2] = cx * cy * sz + sx * sy * cz;
  out[3] = cx * cy * cz - sx * sy * sz;
  return out;
}
function qXYZWFromZToDirInto(dx, dy, dz, out) {
  const dot = dz;
  if (dot < -0.9999) {
    out[0] = 0; out[1] = 1; out[2] = 0; out[3] = 0;
    return out;
  }
  const cx = -dy, cy = dx, cz = 0;
  const qw = 1 + dot;
  const l = Math.hypot(cx, cy, cz, qw) || 1;
  out[0] = cx / l; out[1] = cy / l; out[2] = cz / l; out[3] = qw / l;
  return out;
}
function qAxisAngleXYZWInto(ax, ay, az, ang, out) {
  const h = ang * 0.5, s = Math.sin(h);
  out[0] = ax * s; out[1] = ay * s; out[2] = az * s; out[3] = Math.cos(h);
  return out;
}
function qMulXYZWInto(a, b, out) {
  const ax = a[0], ay = a[1], az = a[2], aw = a[3];
  const bx = b[0], by = b[1], bz = b[2], bw = b[3];
  out[0] = aw * bx + ax * bw + ay * bz - az * by;
  out[1] = aw * by - ax * bz + ay * bw + az * bx;
  out[2] = aw * bz + ax * by - ay * bx + az * bw;
  out[3] = aw * bw - ax * bx - ay * by - az * bz;
  return out;
}
function qRotateVecXYZWInto(vx, vy, vz, q, out) {
  const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  out[0] = vx + qw * tx + (qy * tz - qz * ty);
  out[1] = vy + qw * ty + (qz * tx - qx * tz);
  out[2] = vz + qw * tz + (qx * ty - qy * tx);
  return out;
}
function rotYVecInto(vx, vy, vz, yaw, out) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  out[0] = vx * c + vz * s;
  out[1] = vy;
  out[2] = -vx * s + vz * c;
  return out;
}
function norm3Into(x, y, z, out) {
  const l = Math.hypot(x, y, z) || 1;
  out[0] = x / l; out[1] = y / l; out[2] = z / l;
  return out;
}
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function hash01(seed) { const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
function hexToLinearRgbInto(hex, out) {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('#')) {
    out[0] = 0.95; out[1] = 0.85; out[2] = 0.45; return out;
  }
  const n = parseInt(hex.slice(1), 16);
  out[0] = Math.pow(((n >> 16) & 255) / 255, 2.2);
  out[1] = Math.pow(((n >> 8) & 255) / 255, 2.2);
  out[2] = Math.pow((n & 255) / 255, 2.2);
  return out;
}

function geoCylinderY(rTop = 0.5, rBot = 0.5, len = 1.0, segs = 18, caps = true, yOff = 0) {
  const g = geoCylinder(rTop, rBot, len, segs, caps, yOff);
  const p = g.positions, n = g.normals;
  for (let i = 0; i < p.length; i += 3) {
    const py = p[i + 1], pz = p[i + 2];
    p[i + 1] = pz; p[i + 2] = -py;
    const ny = n[i + 1], nz = n[i + 2];
    n[i + 1] = nz; n[i + 2] = -ny;
  }
  return g;
}

// Classical fluted marble column shaft with 16 concave architectural flutes (entasis taper)
function geoFlutedColumn(rTop = 0.31, rBot = 0.39, height = 4.15, flutes = 16, yRings = 4) {
  const segs = flutes * 4;
  const cols = segs + 1;
  const rows = yRings + 1;
  const pos = [];
  const norm = [];
  const uv = [];
  const idx = [];
  const halfH = height * 0.5;
  const fluteDepth = 0.032;

  for (let iy = 0; iy < rows; iy++) {
    const v = iy / yRings;
    const y = -halfH + v * height;
    // Subtle classical entasis curve
    const entasis = Math.sin(v * Math.PI) * 0.018;
    const rBase = rBot + (rTop - rBot) * v + entasis;
    // Softly fade flutes out at very top/bottom collars
    const fMask = Math.sin(Math.min(1, Math.max(0, v)) * Math.PI);
    const fAmp = fluteDepth * Math.min(1.0, fMask * 3.4);

    for (let ix = 0; ix < cols; ix++) {
      const u = ix / segs;
      const th = u * Math.PI * 2;
      const fPhase = (u * flutes) % 1;
      // Concave semicircular flute channel with crisp vertical fillet ridges
      const ridge = fPhase < 0.14 || fPhase > 0.86 ? 0.0 : Math.sin(((fPhase - 0.14) / 0.72) * Math.PI);
      const r = rBase - ridge * fAmp;
      const cx = Math.cos(th), sz = Math.sin(th);
      pos.push(cx * r, y, sz * r);

      // Analytical flute slope normal perturbation
      const dR = ridge > 0 ? (-Math.cos(((fPhase - 0.14) / 0.72) * Math.PI) * (fAmp * flutes * 2.2)) / Math.max(0.2, rBase) : 0;
      const tx = -sz, tz = cx;
      const nx = cx - tx * dR;
      const nz = sz - tz * dR;
      const ny = (rBot - rTop) / Math.max(0.1, height);
      const nl = Math.hypot(nx, ny, nz) || 1;
      norm.push(nx / nl, ny / nl, nz / nl);
      uv.push(u * 4.0, v * 2.0);
    }
  }
  for (let iy = 0; iy < yRings; iy++) {
    for (let ix = 0; ix < segs; ix++) {
      const a = iy * cols + ix;
      const b = a + cols;
      // Outward-facing CCW winding: (+Y) x (+Z) = +X at theta = 0
      idx.push(a, b + 1, a + 1, a, b, b + 1);
    }
  }
  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    uvs: new Float32Array(uv),
    indices: new Uint16Array(idx),
  };
}

// Ornate curved/tapered airship hull plating (+Z prow, -Z elevated sterncastle, smooth keel)
function geoAirshipHull(len = 6.6, beam = 2.25, depth = 1.18, segs = 12, rings = 10) {
  const pos = [];
  const norm = [];
  const uv = [];
  const idx = [];
  const cols = segs + 1;
  for (let ir = 0; ir <= rings; ir++) {
    const v = ir / rings; // 0 = stern (-Z), 1 = bow (+Z)
    const z = (v - 0.5) * len;
    // Proud swept bow taper + fuller midships + softly rounded stern
    const bowShape = v > 0.5 ? Math.pow(Math.max(0.0, 1.0 - (v - 0.5) * 2.0), 0.72) : Math.pow(Math.max(0.0, v * 2.0), 0.42);
    const halfW = beam * 0.5 * (0.04 + 0.96 * bowShape);
    const halfH = depth * 0.5 * (0.18 + 0.82 * Math.sin(Math.min(1, v) * Math.PI * 0.92 + 0.14));
    // Gentle sheer curve: prow and stern sweep gracefully upward like Skies of Arcadia galleons
    const sheerY = Math.pow((v - 0.45) * 1.9, 2.0) * 0.34;
    for (let is = 0; is <= segs; is++) {
      const u = is / segs;
      const th = u * Math.PI * 2;
      const cx = Math.cos(th);
      const sy = Math.sin(th);
      // Flatten upper deck lip slightly while sculpting a crisp boat keel below
      const yProf = sy > 0 ? Math.pow(sy, 0.75) * 0.72 : -Math.pow(-sy, 0.85) * 1.12;
      const x = cx * halfW * (sy > 0.2 ? 0.96 : 1.0);
      const y = yProf * halfH + sheerY;
      pos.push(x, y, z);
      const nx = cx;
      const ny = sy * (sy < 0 ? 1.15 : 0.9);
      const nz = v > 0.5 ? 0.42 * (v - 0.5) * 2.0 : -0.32 * (0.5 - v) * 2.0;
      const nl = Math.hypot(nx, ny, nz) || 1;
      norm.push(nx / nl, ny / nl, nz / nl);
      uv.push(u, v);
    }
  }
  for (let ir = 0; ir < rings; ir++) {
    for (let is = 0; is < segs; is++) {
      const a = ir * cols + is;
      const b = a + cols;
      idx.push(a, a + 1, b + 1, a, b + 1, b);
    }
  }
  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    uvs: new Float32Array(uv),
    indices: new Uint16Array(idx),
  };
}

// Gracefully curved billowing square-rigged canvas sail (double-sided for crisp sunlit shading)
function geoBillowSail(w = 3.65, h = 2.18, camber = 0.58, segX = 10, segY = 8) {
  const pos = [];
  const norm = [];
  const uv = [];
  const idx = [];
  const cols = segX + 1;
  const rows = segY + 1;
  for (let side = 0; side < 2; side++) {
    const base = pos.length / 3;
    const zSign = side === 0 ? 1 : -1;
    const zOff = zSign * 0.014;
    for (let iy = 0; iy < rows; iy++) {
      const v = iy / segY;
      const y = (v - 0.5) * h;
      const vBulge = Math.sin(v * Math.PI);
      const taper = 0.88 + 0.12 * (1.0 - Math.abs(v - 0.45));
      for (let ix = 0; ix < cols; ix++) {
        const u = ix / segX;
        const x = (u - 0.5) * w * taper;
        const uBulge = Math.sin(u * Math.PI);
        const z = camber * vBulge * (0.35 + 0.65 * uBulge) + zOff;
        pos.push(x, y, z);
        const dzdu = camber * vBulge * 0.65 * Math.PI * Math.cos(u * Math.PI) / Math.max(0.1, w);
        const dzdv = camber * (0.35 + 0.65 * uBulge) * Math.PI * Math.cos(v * Math.PI) / Math.max(0.1, h);
        const nx = -dzdu * zSign, ny = -dzdv * zSign, nz = zSign;
        const nl = Math.hypot(nx, ny, nz) || 1;
        norm.push(nx / nl, ny / nl, nz / nl);
        uv.push(u, v);
      }
    }
    for (let iy = 0; iy < segY; iy++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = base + iy * cols + ix;
        const b = a + cols;
        if (side === 0) idx.push(a, a + 1, b + 1, a, b + 1, b);
        else idx.push(a, b + 1, a + 1, a, b, b + 1);
      }
    }
  }
  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    uvs: new Float32Array(uv),
    indices: new Uint16Array(idx),
  };
}

// Sculpted curved Sky-Pirate Dagger blade (+Z from hilt to sharp swept tip)
function geoDaggerBlade(len = 0.58, w = 0.082, curve = 0.085, thick = 0.018) {
  const pos = [];
  const norm = [];
  const uv = [];
  const idx = [];
  const addTri = (a, b, c) => {
    const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
    const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
    let nx = aby * acz - abz * acy;
    let ny = abz * acx - abx * acz;
    let nz = abx * acy - aby * acx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const base = pos.length / 3;
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    uv.push(0, 0, 1, 0, 0.5, 1);
    idx.push(base, base + 1, base + 2);
  };
  const addQuad = (a, b, c, d) => { addTri(a, b, c); addTri(a, c, d); };
  const steps = 6;
  const rings = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const z = f * len;
    const cy = Math.sin(f * Math.PI * 0.85) * curve;
    const hw = w * 0.5 * (1.0 - f * 0.88);
    const ht = thick * 0.5 * (1.0 - f * 0.78);
    rings.push([
      [0, cy + hw, z],
      [-ht, cy, z],
      [0, cy - hw, z],
      [ht, cy, z],
    ]);
  }
  for (let i = 0; i < steps; i++) {
    const r0 = rings[i], r1 = rings[i + 1];
    for (let k = 0; k < 4; k++) {
      const kn = (k + 1) % 4;
      addQuad(r0[k], r0[kn], r1[kn], r1[k]);
    }
  }
  const b = rings[0];
  addQuad(b[0], b[3], b[2], b[1]);
  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    uvs: new Float32Array(uv),
    indices: new Uint16Array(idx),
  };
}

// Shallow flared bronze brazier bowl
function geoBrazierBowl(rRim = 0.42, rBase = 0.18, h = 0.28, segs = 18) {
  const g = geoCylinderY(rRim, rBase, h, segs, true, 0);
  return g;
}

// Compact swept V-wing silhouette for soaring gulls, lantern-moths & spirit wisps
function geoBirdWing(span = 0.52, chord = 0.20) {
  const pos = [];
  const norm = [];
  const uv = [];
  const idx = [];
  const addTri = (a, b, c) => {
    const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
    const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
    let nx = aby * acz - abz * acy;
    let ny = abz * acx - abx * acz;
    let nz = abx * acy - aby * acx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const base = pos.length / 3;
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    uv.push(0, 0, 1, 0, 0.5, 1);
    idx.push(base, base + 1, base + 2);
  };
  const nose = [0, 0.02, chord * 0.65];
  const tail = [0, 0, -chord * 0.7];
  const lw = [-span, 0.14, -chord * 0.18];
  const rw = [span, 0.14, -chord * 0.18];
  // Double-sided wings so birds never vanish from any viewing angle
  addTri(nose, lw, tail); addTri(nose, tail, lw);
  addTri(nose, tail, rw); addTri(nose, rw, tail);
  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    uvs: new Float32Array(uv),
    indices: new Uint16Array(idx),
  };
}

// Sculpted FFVIII-style beveled Gunblade blade (+Z from guard at z=0 to clipped tip at z=length).
// Edge width lies along Y (spine at -Y, razor edge at +Y); cross-section thickness along X.
function geoGunbladeBlade(length = 1.24, width = 0.115, thick = 0.026) {
  const pos = [];
  const norm = [];
  const uv = [];
  const idx = [];
  const addTri = (a, b, c, ua, ub, uc) => {
    const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
    const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
    let nx = aby * acz - abz * acy;
    let ny = abz * acx - abx * acz;
    let nz = abx * acy - aby * acx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const base = pos.length / 3;
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    uv.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
    idx.push(base, base + 1, base + 2);
  };
  const addQuad = (a, b, c, d, u0, u1, v0, v1) => {
    addTri(a, b, c, [u0, v0], [u1, v0], [u1, v1]);
    addTri(a, c, d, [u0, v0], [u1, v1], [u0, v1]);
  };
  // CCW profile ring in XY (looking from +Z toward origin) -> (dP/du) x (+Z) = outward normal!
  // 0: razor edge (+Y), 1: upper bevel (-X), 2: fuller groove (-X), 3: spine shoulder (-X),
  // 4: flat spine back (-Y), 5: spine shoulder (+X), 6: fuller groove (+X), 7: upper bevel (+X)
  const stations = [
    { z: 0.00, yEdge: width * 0.56, ySpine: -width * 0.44, tScale: 1.05 },
    { z: length * 0.14, yEdge: width * 0.52, ySpine: -width * 0.44, tScale: 1.00 },
    { z: length * 0.78, yEdge: width * 0.46, ySpine: -width * 0.40, tScale: 0.88 },
    { z: length * 0.90, yEdge: width * 0.34, ySpine: -width * 0.24, tScale: 0.62 },
    { z: length, yEdge: width * 0.03, ySpine: -width * 0.02, tScale: 0.12 },
  ];
  const makeRing = (st) => {
    const t = thick * 0.5 * st.tScale;
    const h = st.yEdge - st.ySpine;
    const yBevel = st.yEdge - h * 0.30;
    const yFuller = st.ySpine + h * 0.34;
    const yShld = st.ySpine + h * 0.14;
    return [
      [0, st.yEdge, st.z],           // 0 razor edge
      [-t, yBevel, st.z],            // 1 left bevel ridge
      [-t * 0.58, yFuller, st.z],    // 2 left recessed fuller
      [-t * 1.12, yShld, st.z],      // 3 left thick spine shoulder
      [-t * 0.68, st.ySpine, st.z],  // 4 spine back left
      [t * 0.68, st.ySpine, st.z],   // 5 spine back right
      [t * 1.12, yShld, st.z],       // 6 right thick spine shoulder
      [t * 0.58, yFuller, st.z],     // 7 right recessed fuller
      [t, yBevel, st.z],             // 8 right bevel ridge
    ];
  };
  const rings = stations.map(makeRing);
  const rc = rings[0].length;
  for (let s = 0; s < rings.length - 1; s++) {
    const r0 = rings[s], r1 = rings[s + 1];
    const v0 = s / (rings.length - 1), v1 = (s + 1) / (rings.length - 1);
    for (let k = 0; k < rc; k++) {
      const kn = (k + 1) % rc;
      addQuad(r0[k], r0[kn], r1[kn], r1[k], k / rc, (k + 1) / rc, v0, v1);
    }
  }
  // Base cap facing -Z (reversed winding) & tip cap facing +Z
  const bRing = rings[0];
  const bCtr = [0, 0, stations[0].z];
  for (let k = 0; k < rc; k++) {
    const kn = (k + 1) % rc;
    addTri(bCtr, bRing[kn], bRing[k], [0.5, 0.5], [kn / rc, 0], [k / rc, 0]);
  }
  const tRing = rings[rings.length - 1];
  const tCtr = [0, 0, stations[stations.length - 1].z];
  for (let k = 0; k < rc; k++) {
    const kn = (k + 1) % rc;
    addTri(tCtr, tRing[k], tRing[kn], [0.5, 0.5], [k / rc, 1], [kn / rc, 1]);
  }
  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    uvs: new Float32Array(uv),
    indices: new Uint16Array(idx),
  };
}

// Double-sided slightly cambered silk cloth ribbon segment oriented along +Z (width along X, faces ±Y)
const VERLET_BANNER_SEG_TRIS = 72;
function geoBannerSegment(width = 0.64, length = 0.62, thick = 0.016, camber = 0.020, segX = 6, segZ = 3) {
  const pos = [];
  const norm = [];
  const uv = [];
  const idx = [];
  const cols = segX + 1;
  const rows = segZ + 1;
  for (let side = 0; side < 2; side++) {
    const base = pos.length / 3;
    const ySign = side === 0 ? 1 : -1;
    const yOff = ySign * thick * 0.5;
    for (let iz = 0; iz < rows; iz++) {
      const v = iz / segZ;
      const z = (v - 0.5) * length;
      const zWave = Math.sin(v * Math.PI) * 0.012;
      for (let ix = 0; ix < cols; ix++) {
        const u = ix / segX;
        const x = (u - 0.5) * width;
        const y = camber * Math.sin(u * Math.PI) + zWave + yOff;
        pos.push(x, y, z);
        const dydu = (camber * Math.PI * Math.cos(u * Math.PI)) / Math.max(0.05, width);
        const dydv = (0.012 * Math.PI * Math.cos(v * Math.PI)) / Math.max(0.05, length);
        const nx = -dydu * ySign;
        const ny = ySign;
        const nz = -dydv * ySign;
        const nl = Math.hypot(nx, ny, nz) || 1;
        norm.push(nx / nl, ny / nl, nz / nl);
        uv.push(u, v);
      }
    }
    for (let iz = 0; iz < segZ; iz++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = base + iz * cols + ix;
        const b = a + cols;
        // Outward CCW winding: side 0 (+Y): (0,0,+dz) x (+dx,0,0) = +Y
        if (side === 0) idx.push(a, b, b + 1, a, b + 1, a + 1);
        else idx.push(a, b + 1, b, a, a + 1, b + 1);
      }
    }
  }
  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    uvs: new Float32Array(uv),
    indices: new Uint16Array(idx),
  };
}

function packInst(mesh, idx, qx, qy, qz, qw, px, py, pz, s, r, g, b, emissive = 0.0) {
  const o = idx * 12;
  if (o + 11 >= mesh.data.length) return;
  mesh.data[o] = qx; mesh.data[o + 1] = qy; mesh.data[o + 2] = qz; mesh.data[o + 3] = qw;
  mesh.data[o + 4] = px; mesh.data[o + 5] = py; mesh.data[o + 6] = pz; mesh.data[o + 7] = s;
  mesh.data[o + 8] = r; mesh.data[o + 9] = g; mesh.data[o + 10] = b; mesh.data[o + 11] = emissive;
}

function compileProg(gl, vsSrc, fsSrc, label) {
  const mk = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      gl.deleteShader(s);
      throw new Error(`[CHRONO-AETHER] Shader ${label}: ${log}`);
    }
    return s;
  };
  const prog = gl.createProgram();
  const vs = mk(gl.VERTEX_SHADER, vsSrc);
  const fs = mk(gl.FRAGMENT_SHADER, fsSrc);
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  gl.deleteShader(vs); gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(`[CHRONO-AETHER] Link ${label}: ${gl.getProgramInfoLog(prog)}`);
  }
  const u = {};
  const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(prog, i);
    if (info) {
      const k = info.name.replace(/\[0\]$/, '');
      u[k] = gl.getUniformLocation(prog, k);
    }
  }
  return { prog, u };
}

async function decodeImg(url) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  img.src = url;
  await img.decode();
  return img;
}

function uploadImageTex(gl, imgEl) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, imgEl);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  return tex;
}

// Physically calibrated PBR character definitions:
//   - Skin/cloth: roughness 0.78–0.84, metallic 0.02–0.04, soft normalStrength 0.32–0.38, muted rim
//   - Brushed boss/magitek metal: roughness 0.36–0.44, metallic 0.56–0.68
const CHAR_DEFS = [
  {
    id: 'cael', name: 'Cael', url: './assets/ca-cael-front.png', backUrl: './assets/ca-cael-back.png',
    skeletonType: 'humanoid', targetH: 1.92, res: 98, atlasH: 640,
    roughness: 0.78, metallic: 0.03, depthRatio: 0.72, maxChordRatio: 0.22, depthScale: 0.36, thickness: 0.14, normalStrength: 0.34,
    rimCol: [0.11, 0.18, 0.28], sss: 0.0, sssCol: [0.95, 0.44, 0.30], sheen: 0.04,
  },
  {
    id: 'lyra', name: 'Lyra', url: './assets/ca-lyra-front.png', backUrl: './assets/ca-lyra-back.png',
    skeletonType: 'humanoid', targetH: 1.82, res: 96, atlasH: 640,
    roughness: 0.80, metallic: 0.02, depthRatio: 0.72, maxChordRatio: 0.22, depthScale: 0.34, thickness: 0.14, normalStrength: 0.32,
    rimCol: [0.13, 0.24, 0.26], sss: 0.0, sssCol: [0.96, 0.46, 0.34], sheen: 0.04,
  },
  {
    id: 'vivi', name: 'Vivi-Lucca', url: './assets/ca-vivi-front.png', backUrl: './assets/ca-vivi-back.png',
    skeletonType: 'humanoid', targetH: 1.62, res: 96, atlasH: 640,
    roughness: 0.82, metallic: 0.03, depthRatio: 0.72, maxChordRatio: 0.22, depthScale: 0.38, thickness: 0.15, normalStrength: 0.36,
    rimCol: [0.27, 0.19, 0.08], sss: 0.0, sssCol: [0.90, 0.58, 0.24], sheen: 0.04,
  },
  {
    id: 'garnet', name: 'Garnet-Locke', url: './assets/ca-garnet-front.png', backUrl: './assets/ca-garnet-back.png',
    skeletonType: 'humanoid', targetH: 1.86, res: 96, atlasH: 640,
    roughness: 0.78, metallic: 0.04, depthRatio: 0.72, maxChordRatio: 0.22, depthScale: 0.35, thickness: 0.14, normalStrength: 0.34,
    rimCol: [0.11, 0.22, 0.18], sss: 0.0, sssCol: [0.94, 0.44, 0.30], sheen: 0.04,
  },
  {
    id: 'magitek', name: 'Magitek Vanguard', url: './assets/ca-magitek-front.png', backUrl: './assets/ca-magitek-back.png',
    skeletonType: 'humanoid', targetH: 2.38, res: 94, atlasH: 640,
    roughness: 0.42, metallic: 0.58, depthRatio: 0.76, maxChordRatio: 0.24, depthScale: 0.42, thickness: 0.16, normalStrength: 0.72,
    rimCol: [0.08, 0.26, 0.21], sss: 0.0, sssCol: [0.2, 0.8, 0.5], sheen: 0.04,
  },
  {
    id: 'lavos', name: 'Lavos-Sin', url: './assets/ca-lavos-front.png', backUrl: './assets/ca-lavos-back.png',
    skeletonType: 'winged', targetH: 3.45, res: 104, atlasH: 768,
    roughness: 0.38, metallic: 0.56, depthRatio: 0.76, maxChordRatio: 0.22, depthScale: 0.44, thickness: 0.16, normalStrength: 0.74,
    rimCol: [0.34, 0.21, 0.09], sss: 0.0, sssCol: [0.9, 0.3, 0.2], sheen: 0.05,
  },
  {
    id: 'bahamut', name: 'Bahamut-Chronos', url: './assets/ca-bahamut-front.png', backUrl: './assets/ca-bahamut-back.png',
    optional: true,
    skeletonType: 'winged', targetH: 4.85, res: 104, atlasH: 768,
    roughness: 0.36, metallic: 0.60, depthRatio: 0.76, maxChordRatio: 0.22, depthScale: 0.44, thickness: 0.16, normalStrength: 0.74,
    rimCol: [0.14, 0.43, 0.50], sss: 0.0, sssCol: [0.3, 0.78, 1.0], sheen: 0.06,
  },
  {
    id: 'melchior', name: 'Melchior-Cid', url: './assets/ca-melchior-front.png', backUrl: './assets/ca-melchior-back.png',
    skeletonType: 'humanoid', targetH: 1.94, res: 96, atlasH: 640,
    roughness: 0.80, metallic: 0.03, depthRatio: 0.72, maxChordRatio: 0.22, depthScale: 0.36, thickness: 0.14, normalStrength: 0.34,
    rimCol: [0.32, 0.22, 0.09], sss: 0.0, sssCol: [0.94, 0.46, 0.30], sheen: 0.04,
  },
  {
    id: 'mog', name: 'MOG-IX', url: './assets/ca-mog-front.png', backUrl: './assets/ca-mog-back.png',
    skeletonType: 'humanoid', targetH: 1.18, res: 96, atlasH: 640,
    roughness: 0.84, metallic: 0.02, depthRatio: 0.74, maxChordRatio: 0.22, depthScale: 0.38, thickness: 0.16, normalStrength: 0.32,
    rimCol: [0.38, 0.19, 0.31], sss: 0.0, sssCol: [0.98, 0.64, 0.74], sheen: 0.04,
  },
  {
    id: 'sentinel', name: 'Clockwork Sentinel', url: './assets/ca-sentinel-front.png', backUrl: './assets/ca-sentinel-back.png',
    skeletonType: 'humanoid', targetH: 2.28, res: 96, atlasH: 640,
    roughness: 0.38, metallic: 0.66, depthRatio: 0.76, maxChordRatio: 0.24, depthScale: 0.42, thickness: 0.16, normalStrength: 0.72,
    rimCol: [0.39, 0.28, 0.11], sss: 0.0, sssCol: [0.9, 0.6, 0.2], sheen: 0.04,
  },
  {
    id: 'wraith', name: 'Mist Wraith', url: './assets/ca-wraith-front.png', backUrl: './assets/ca-wraith-back.png',
    skeletonType: 'humanoid', targetH: 2.18, res: 96, atlasH: 640,
    roughness: 0.76, metallic: 0.18, depthRatio: 0.74, maxChordRatio: 0.23, depthScale: 0.38, thickness: 0.15, normalStrength: 0.42,
    rimCol: [0.25, 0.17, 0.45], sss: 0.0, sssCol: [0.6, 0.4, 0.9], sheen: 0.04,
  },
];

const CHAR_DEF_MAP = Object.fromEntries(CHAR_DEFS.map((d) => [d.id, d]));

const LEGACY_NPC_ACTOR_MAP = {
  esper_echo: 'wraith',
  barret_cid: 'melchior',
  keeper: 'lyra',
};

function resolveNpcActorId(npc) {
  if (!npc) return 'melchior';
  if (npc.actorId && CHAR_DEF_MAP[npc.actorId]) return npc.actorId;
  if (npc.id && CHAR_DEF_MAP[npc.id]) return npc.id;
  if (npc.id && LEGACY_NPC_ACTOR_MAP[npc.id]) return LEGACY_NPC_ACTOR_MAP[npc.id];
  return 'melchior';
}

function resolveEnemyActorId(en, zoneFallback) {
  if (en && en.enemyActor && CHAR_DEF_MAP[en.enemyActor]) return en.enemyActor;
  if (zoneFallback && CHAR_DEF_MAP[zoneFallback]) return zoneFallback;
  if (en && en.kind === 'boss') return 'lavos';
  return 'magitek';
}

const BG_URLS = {
  '1000': './assets/ca-bg-1000.jpg',
  '600': './assets/ca-bg-600.jpg',
  '1999': './assets/ca-bg-1999.jpg',
  'inf': './assets/ca-bg-inf.jpg',
  'ruin': './assets/ca-bg-ruin.jpg',
};

const FLOOR_THEME = {
  '1000': { base: [0.068, 0.076, 0.098], accent: [0.96, 0.68, 0.24], wet: 0.92 },
  '600':  { base: [0.060, 0.072, 0.098], accent: [0.22, 0.86, 0.92], wet: 0.94 },
  '1999': { base: [0.056, 0.068, 0.088], accent: [0.20, 0.94, 0.72], wet: 0.94 },
  'inf':  { base: [0.048, 0.050, 0.078], accent: [1.00, 0.72, 0.22], wet: 0.95 },
};

const ATMOS_MOODS = Object.freeze({
  'storm-gold': Object.freeze({
    id: 0,
    label: 'Storm Gold',
    zenith: new Float32Array([0.005, 0.010, 0.024]),
    horizon: new Float32Array([0.030, 0.048, 0.084]),
    keyCol: new Float32Array([2.25, 1.55, 0.90]),
    coreCol: new Float32Array([1.00, 0.56, 0.12]),
    fogCol: new Float32Array([0.014, 0.024, 0.048]),
    fogDensity: 0.015,
    rain: 0.82,
    storm: 0.85,
    exposure: 1.02,
    lightDir: new Float32Array([0.58, 0.48, 0.66]),
  }),
  'cyber-rain': Object.freeze({
    id: 1,
    label: 'Cyber Rain',
    zenith: new Float32Array([0.004, 0.012, 0.030]),
    horizon: new Float32Array([0.020, 0.064, 0.112]),
    keyCol: new Float32Array([1.55, 1.98, 2.38]),
    coreCol: new Float32Array([0.16, 0.88, 1.00]),
    fogCol: new Float32Array([0.010, 0.028, 0.058]),
    fogDensity: 0.017,
    rain: 1.0,
    storm: 0.95,
    exposure: 1.04,
    lightDir: new Float32Array([-0.45, 0.52, 0.72]),
  }),
  'solar-foundry': Object.freeze({
    id: 2,
    label: 'Solar Foundry',
    zenith: new Float32Array([0.026, 0.018, 0.028]),
    horizon: new Float32Array([0.145, 0.072, 0.048]),
    keyCol: new Float32Array([2.65, 1.72, 0.88]),
    coreCol: new Float32Array([1.00, 0.68, 0.20]),
    fogCol: new Float32Array([0.052, 0.032, 0.034]),
    fogDensity: 0.015,
    rain: 0.24,
    storm: 0.30,
    exposure: 1.05,
    lightDir: new Float32Array([0.72, 0.38, 0.58]),
  }),
  'astral-void': Object.freeze({
    id: 3,
    label: 'Astral Void',
    zenith: new Float32Array([0.004, 0.006, 0.020]),
    horizon: new Float32Array([0.030, 0.034, 0.076]),
    keyCol: new Float32Array([1.78, 1.88, 2.38]),
    coreCol: new Float32Array([0.42, 0.72, 1.00]),
    fogCol: new Float32Array([0.014, 0.018, 0.044]),
    fogDensity: 0.013,
    rain: 0.14,
    storm: 0.18,
    exposure: 1.08,
    lightDir: new Float32Array([0.28, 0.68, 0.68]),
  }),
});

const DRAW_SPELL_COLORS = {
  haste: [0.78, 0.42, 1.0],
  curaga: [0.24, 0.98, 0.56],
  ultima: [0.68, 0.92, 1.0],
  flare: [1.0, 0.38, 0.12],
  fira: [1.0, 0.40, 0.14],
  blizzara: [0.22, 0.84, 1.0],
  thundara: [1.0, 0.90, 0.22],
  fulllife: [1.0, 0.94, 0.58],
};

const ELEMENT_VFX = {
  fire: { primary: [1.0, 0.28, 0.06], secondary: [1.0, 0.72, 0.16], arcCount: 6, arcSegs: 6, arcAmp: 0.24, ringSegs: 32, style: 'fire' },
  ice: { primary: [0.20, 0.86, 1.0], secondary: [0.82, 0.96, 1.0], arcCount: 8, arcSegs: 4, arcAmp: 0.14, ringSegs: 6, style: 'ice' },
  lightning: { primary: [1.0, 0.92, 0.18], secondary: [0.24, 0.68, 1.0], arcCount: 10, arcSegs: 12, arcAmp: 0.54, ringSegs: 28, style: 'lightning' },
  holy: { primary: [1.0, 0.92, 0.62], secondary: [0.95, 0.98, 1.0], arcCount: 8, arcSegs: 5, arcAmp: 0.10, ringSegs: 36, style: 'holy' },
  chrono: { primary: [0.76, 0.32, 1.0], secondary: [1.0, 0.80, 0.24], arcCount: 6, arcSegs: 7, arcAmp: 0.18, ringSegs: 36, style: 'chrono' },
  aether: { primary: [0.86, 0.52, 1.0], secondary: [0.26, 0.94, 1.0], arcCount: 10, arcSegs: 9, arcAmp: 0.30, ringSegs: 36, style: 'aether' },
};

const RING_COORDS = [
  [-8.4, -6.6], [8.4, -6.6],
  [-10.9, -0.8], [10.9, -0.8],
  [-8.4, 5.2], [8.4, 5.2],
];

const QUALITY_TIERS = Object.freeze({
  ultra: Object.freeze({ name: 'ultra', samples: 4, ao: true, fog: true, dof: true, bloomTight: 0.22, bloomWide: 0.14, dprCap: 2.0 }),
  high:  Object.freeze({ name: 'high',  samples: 2, ao: true, fog: true, dof: false, bloomTight: 0.20, bloomWide: 0.10, dprCap: 1.5 }),
  perf:  Object.freeze({ name: 'perf',  samples: 0, ao: false, fog: false, dof: false, bloomTight: 0.14, bloomWide: 0.0, dprCap: 1.0 }),
});

// Zero-alloc helper: write bone rotation twist deltas (rx, ry, rz)
function addBoneRot(twists, idx, rx, ry, rz, n) {
  if (idx < 0 || idx >= n) return;
  const o = idx * 6;
  twists[o + 3] += rx;
  twists[o + 4] += ry;
  twists[o + 5] += rz;
}
function addBoneTrans(twists, idx, tx, ty, tz, n) {
  if (idx < 0 || idx >= n) return;
  const o = idx * 6;
  twists[o] += tx;
  twists[o + 1] += ty;
  twists[o + 2] += tz;
}

export function createChronoRenderer(canvas) {
  const isCoarse = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches);
  const { gl } = createGL2(canvas, { antialias: true, powerPreference: 'high-performance' });

  let qualityKey = isCoarse ? 'high' : 'ultra';
  let qCfg = QUALITY_TIERS[qualityKey];
  let post = createPostFX(gl, {
    samples: qCfg.samples,
    depthEffects: true,
    threshold: 1.08,
    knee: 0.36,
    bloomTight: qCfg.bloomTight,
    bloomWide: qCfg.bloomWide,
    exposure: 1.05,
  });
  const lines = createLineBatch(gl, 8192);
  const motionDirector = createChronoMotionDirector();
  const fxSim = createChronoFxSim();
  let motionReady = false;
  let motionTried = false;
  let colorGradeMode = 'agx';

  // Interactive 48x48 wave-field ripple texture (RG=normal, B=crest, A=height; neutral flat [128,128,0,128])
  const rippleSize = fxSim.getRippleSize();
  const rippleBuf = new Uint8Array(rippleSize * rippleSize * 4);
  for (let i = 0; i < rippleBuf.length; i += 4) {
    rippleBuf[i] = 128; rippleBuf[i + 1] = 128; rippleBuf[i + 2] = 0; rippleBuf[i + 3] = 128;
  }
  let rippleTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, rippleTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, rippleSize, rippleSize, 0, gl.RGBA, gl.UNSIGNED_BYTE, rippleBuf);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.bindTexture(gl.TEXTURE_2D, null);
  let rippleDirty = true;
  let rippleEnergy = 0;
  let rippleStrength = 0;
  const onRippleEvent = (a, b, c, d) => {
    if (a && typeof a === 'object') {
      fxSim.splatRipple(a.u, a.v, a.radius, a.strength);
    } else if (typeof a === 'number' && typeof b === 'number') {
      fxSim.splatRipple(a, b, c, d);
    }
    rippleDirty = true;
  };

  const pPano = compileProg(gl, PANO_VERT, PANO_FRAG, 'pano');
  const pFloor = compileProg(gl, SANCTUARY_FLOOR_VERT, SANCTUARY_FLOOR_FRAG, 'floor');

  // 3D World Map Continent Heightfield VAO (240m x 240m, 88x88 grid)
  const wmMesh = buildWorldTerrainMesh(sampleWorldHeight, 120, 88);
  const wmInter = new Float32Array((wmMesh.positions.length / 3) * 8);
  for (let i = 0; i < wmMesh.positions.length / 3; i++) {
    wmInter[i * 8] = wmMesh.positions[i * 3];
    wmInter[i * 8 + 1] = wmMesh.positions[i * 3 + 1];
    wmInter[i * 8 + 2] = wmMesh.positions[i * 3 + 2];
    wmInter[i * 8 + 3] = wmMesh.normals[i * 3];
    wmInter[i * 8 + 4] = wmMesh.normals[i * 3 + 1];
    wmInter[i * 8 + 5] = wmMesh.normals[i * 3 + 2];
    wmInter[i * 8 + 6] = wmMesh.uvs[i * 2];
    wmInter[i * 8 + 7] = wmMesh.uvs[i * 2 + 1];
  }
  const worldTerrainVao = gl.createVertexArray();
  gl.bindVertexArray(worldTerrainVao);
  const wmVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, wmVbo);
  gl.bufferData(gl.ARRAY_BUFFER, wmInter, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
  const wmEbo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wmEbo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, wmMesh.indices, gl.STATIC_DRAW);
  const worldTerrainIdxCount = wmMesh.indices.length;
  const worldTerrainIdxType = wmMesh.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
  gl.bindVertexArray(null);

  // World Map Animated Ocean plane at y = 0.0
  const worldOceanVao = gl.createVertexArray();
  gl.bindVertexArray(worldOceanVao);
  const woVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, woVbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    -155, 0, -155,  155, 0, -155,  155, 0, 155,  -155, 0, 155,
  ]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
  const woEbo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, woEbo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 2, 1, 0, 3, 2]), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  const pCone = compileProg(gl, CONE_VERT, CONE_FRAG, 'cone');
  const pSaber = compileProg(gl, SABER_VERT, SABER_FRAG, 'saber');
  const pFlare = compileProg(gl, FLARE_VERT, FLARE_FRAG, 'flare');
  const pPortal = compileProg(gl, PORTAL_VERT, PORTAL_FRAG, 'portal');
  const pSwarm = compileProg(gl, SWARM_VERT, SWARM_FRAG, 'swarm');
  const pShadowCatch = compileProg(gl, SHADOW_CATCHER_VERT, SHADOW_CATCHER_FRAG, 'shadowCatch');
  const pSkySea = compileProg(gl, SKY_SEA_VERT, SKY_SEA_FRAG, 'skySea');
  const pWorldTerrain = compileProg(gl, WORLD_TERRAIN_VERT, WORLD_TERRAIN_FRAG, 'worldTerrain');
  const pWorldOcean = compileProg(gl, WORLD_OCEAN_VERT, WORLD_OCEAN_FRAG, 'worldOcean');
  const pTransition = compileProg(gl, TRANSITION_VERT, TRANSITION_FRAG, 'transition');
  const pWeather = compileProg(gl, WEATHER_VERT, WEATHER_FRAG, 'weather');
  const pHeliosSky = compileProg(gl, HELIOS_SKY_VERT, HELIOS_SKY_FRAG, 'heliosSky');
  const pHeliosPbr = compileProg(gl, HELIOS_PBR_VERT, HELIOS_PBR_FRAG, 'heliosPbr');
  const pHeliosMist = compileProg(gl, HELIOS_MIST_VERT, HELIOS_MIST_FRAG, 'heliosMist');
  const emptyVao = gl.createVertexArray();

  // Helios-IX Atmosphere Mood & Zero-Alloc Static Hard-Surface VAOs
  let atmosMoodKey = 'storm-gold';
  function setAtmosphereMood(id) {
    const k = typeof id === 'string' ? id.toLowerCase() : 'storm-gold';
    atmosMoodKey = Object.prototype.hasOwnProperty.call(ATMOS_MOODS, k) ? k : 'storm-gold';
    return atmosMoodKey;
  }
  function getAtmosphereMood() {
    return atmosMoodKey;
  }

  const heliosVaos = [];
  function buildStaticPbrVao(geo) {
    const vCount = Math.floor(geo.positions.length / 3);
    const inter = new Float32Array(vCount * 8);
    for (let i = 0; i < vCount; i++) {
      const o = i * 8, p = i * 3, u = i * 2;
      inter[o] = geo.positions[p];
      inter[o + 1] = geo.positions[p + 1];
      inter[o + 2] = geo.positions[p + 2];
      inter[o + 3] = geo.normals[p];
      inter[o + 4] = geo.normals[p + 1];
      inter[o + 5] = geo.normals[p + 2];
      inter[o + 6] = geo.uvs[u];
      inter[o + 7] = geo.uvs[u + 1];
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, inter, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
    const ebo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    const entry = {
      vao,
      vbo,
      ebo,
      count: geo.indices.length,
      tris: Math.floor(geo.indices.length / 3),
      type: geo.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
      dispose() {
        try { gl.deleteVertexArray(vao); } catch { /* ignore */ }
        try { gl.deleteBuffer(vbo); } catch { /* ignore */ }
        try { gl.deleteBuffer(ebo); } catch { /* ignore */ }
      },
    };
    heliosVaos.push(entry);
    return entry;
  }

  const cathRaw = buildFoundryCathedralSet({ spanX: 14.5, zMin: -20.5, zMax: 14.5, archCount: 6, openFront: true });
  const cathedralVaos = {
    shell: buildStaticPbrVao(cathRaw.shell),
    titanium: buildStaticPbrVao(cathRaw.titanium),
    gold: buildStaticPbrVao(cathRaw.gold),
    lights: buildStaticPbrVao(cathRaw.lights),
  };
  const pedRaw = buildChronoCorePedestal({ scale: 1.0 });
  const pedestalVaos = {
    steel: buildStaticPbrVao(pedRaw.steel),
    titanium: buildStaticPbrVao(pedRaw.titanium),
    gold: buildStaticPbrVao(pedRaw.gold),
    glow: buildStaticPbrVao(pedRaw.glow),
  };
  const coreRaw = buildChronoCoreAssembly();
  const coreAssemblyVaos = {
    coreInner: buildStaticPbrVao(coreRaw.coreInner),
    coreShell: buildStaticPbrVao(coreRaw.coreShell),
    gimbalRingA: buildStaticPbrVao(coreRaw.gimbalRingA),
    gimbalRingB: buildStaticPbrVao(coreRaw.gimbalRingB),
    gimbalRingC: buildStaticPbrVao(coreRaw.gimbalRingC),
  };
  const megaRaw = buildWorldMegastructureSet();
  const worldMegaVaos = {
    spireSteel: buildStaticPbrVao(megaRaw.spireSteel),
    spireGlow: buildStaticPbrVao(megaRaw.spireGlow),
    orbitalArch: buildStaticPbrVao(megaRaw.orbitalArch),
  };

  const heliosModelBuf = new Float32Array(16);
  const heliosNormMatBuf = new Float32Array(9);
  const heliosCorePosBuf = new Float32Array([0.0, 2.95, -6.2]);
  const heliosTintWhite = new Float32Array([1.0, 1.0, 1.0]);
  const heliosTintTitanium = new Float32Array([0.92, 0.96, 1.04]);
  const heliosTintGold = new Float32Array([1.04, 0.96, 0.86]);

  function setHeliosTransform(px, py, pz, rx, ry, rz, s) {
    const cx = Math.cos(rx), sx = Math.sin(rx);
    const cy = Math.cos(ry), sy = Math.sin(ry);
    const cz = Math.cos(rz), sz = Math.sin(rz);
    // R = Ry * Rx * Rz (column-major)
    const r00 = cy * cz + sy * sx * sz;
    const r10 = cx * sz;
    const r20 = -sy * cz + cy * sx * sz;
    const r01 = -cy * sz + sy * sx * cz;
    const r11 = cx * cz;
    const r21 = sy * sz + cy * sx * cz;
    const r02 = sy * cx;
    const r12 = -sx;
    const r22 = cy * cx;
    heliosModelBuf[0] = r00 * s; heliosModelBuf[1] = r10 * s; heliosModelBuf[2] = r20 * s; heliosModelBuf[3] = 0;
    heliosModelBuf[4] = r01 * s; heliosModelBuf[5] = r11 * s; heliosModelBuf[6] = r21 * s; heliosModelBuf[7] = 0;
    heliosModelBuf[8] = r02 * s; heliosModelBuf[9] = r12 * s; heliosModelBuf[10] = r22 * s; heliosModelBuf[11] = 0;
    heliosModelBuf[12] = px;     heliosModelBuf[13] = py;     heliosModelBuf[14] = pz;      heliosModelBuf[15] = 1;
    heliosNormMatBuf[0] = r00; heliosNormMatBuf[1] = r10; heliosNormMatBuf[2] = r20;
    heliosNormMatBuf[3] = r01; heliosNormMatBuf[4] = r11; heliosNormMatBuf[5] = r21;
    heliosNormMatBuf[6] = r02; heliosNormMatBuf[7] = r12; heliosNormMatBuf[8] = r22;
  }

  function beginHeliosPbrPass(mood, t, coreSurge, fogScale = 1.0) {
    gl.useProgram(pHeliosPbr.prog);
    if (pHeliosPbr.u.uViewProj) gl.uniformMatrix4fv(pHeliosPbr.u.uViewProj, false, cam.viewProj);
    if (pHeliosPbr.u.uTime) gl.uniform1f(pHeliosPbr.u.uTime, t);
    if (pHeliosPbr.u.uCamPos) gl.uniform3fv(pHeliosPbr.u.uCamPos, cam.eye);
    if (pHeliosPbr.u.uLightDir) gl.uniform3fv(pHeliosPbr.u.uLightDir, mood.lightDir);
    if (pHeliosPbr.u.uKeyCol) gl.uniform3fv(pHeliosPbr.u.uKeyCol, mood.keyCol);
    if (pHeliosPbr.u.uSkyZenith) gl.uniform3fv(pHeliosPbr.u.uSkyZenith, mood.zenith);
    if (pHeliosPbr.u.uSkyHorizon) gl.uniform3fv(pHeliosPbr.u.uSkyHorizon, mood.horizon);
    if (pHeliosPbr.u.uFogCol) gl.uniform3fv(pHeliosPbr.u.uFogCol, mood.fogCol);
    if (pHeliosPbr.u.uFogDensity) gl.uniform1f(pHeliosPbr.u.uFogDensity, mood.fogDensity * fogScale);
    if (pHeliosPbr.u.uCorePos) gl.uniform3fv(pHeliosPbr.u.uCorePos, heliosCorePosBuf);
    if (pHeliosPbr.u.uCoreCol) gl.uniform3fv(pHeliosPbr.u.uCoreCol, mood.coreCol);
    if (pHeliosPbr.u.uCoreSurge) gl.uniform1f(pHeliosPbr.u.uCoreSurge, coreSurge);
  }

  function drawHeliosMesh(entry, matId, tintBuf) {
    if (pHeliosPbr.u.uModel) gl.uniformMatrix4fv(pHeliosPbr.u.uModel, false, heliosModelBuf);
    if (pHeliosPbr.u.uNormalMat) gl.uniformMatrix3fv(pHeliosPbr.u.uNormalMat, false, heliosNormMatBuf);
    if (pHeliosPbr.u.uMatId) gl.uniform1i(pHeliosPbr.u.uMatId, matId);
    if (pHeliosPbr.u.uTint) gl.uniform3fv(pHeliosPbr.u.uTint, tintBuf || heliosTintWhite);
    gl.bindVertexArray(entry.vao);
    gl.drawElements(gl.TRIANGLES, entry.count, entry.type, 0);
    frameDrawCalls++;
    frameTris += entry.tris;
  }

  function drawHeliosMistPlumes(mood, t, count = 26) {
    if (qualityKey === 'perf' || count <= 0) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(pHeliosMist.prog);
    if (pHeliosMist.u.uViewProj) gl.uniformMatrix4fv(pHeliosMist.u.uViewProj, false, cam.viewProj);
    if (pHeliosMist.u.uCamRight) gl.uniform3fv(pHeliosMist.u.uCamRight, camRightBuf);
    if (pHeliosMist.u.uCamUp) gl.uniform3fv(pHeliosMist.u.uCamUp, camUpBuf);
    if (pHeliosMist.u.uCorePos) gl.uniform3fv(pHeliosMist.u.uCorePos, heliosCorePosBuf);
    if (pHeliosMist.u.uTime) gl.uniform1f(pHeliosMist.u.uTime, t);
    if (pHeliosMist.u.uCoreCol) gl.uniform3fv(pHeliosMist.u.uCoreCol, mood.coreCol);
    if (pHeliosMist.u.uSkyHorizon) gl.uniform3fv(pHeliosMist.u.uSkyHorizon, mood.horizon);
    gl.bindVertexArray(emptyVao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
    frameDrawCalls++;
    frameTris += count * 2;
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  // Floor quad VAO spanning vast ±42m living town zones + classic sanctuary terrace
  const floorGeo = new Float32Array([
    -42.0, 0, -42.0, 0, 1, 0, 0, 0,
     42.0, 0, -42.0, 0, 1, 0, 1, 0,
     42.0, 0,  42.0, 0, 1, 0, 1, 1,
    -42.0, 0,  42.0, 0, 1, 0, 0, 1,
  ]);
  const floorVao = gl.createVertexArray();
  gl.bindVertexArray(floorVao);
  const floorVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, floorVbo);
  gl.bufferData(gl.ARRAY_BUFFER, floorGeo, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
  const floorEbo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, floorEbo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 2, 1, 0, 3, 2]), gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  // Transparent shadow-catcher quad at y = 0.005 for fixed-camera pre-rendered zones
  const shadowGeo = new Float32Array([
    -14.0, 0.005, -12.0, 0, 1, 0, 0, 0,
     14.0, 0.005, -12.0, 0, 1, 0, 1, 0,
     14.0, 0.005,  12.0, 0, 1, 0, 1, 1,
    -14.0, 0.005,  12.0, 0, 1, 0, 0, 1,
  ]);
  const shadowCatchVao = gl.createVertexArray();
  gl.bindVertexArray(shadowCatchVao);
  const scVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, scVbo);
  gl.bufferData(gl.ARRAY_BUFFER, shadowGeo, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
  const scEbo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, scEbo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 2, 1, 0, 3, 2]), gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  // Volumetric god-ray light cone geometry
  const cSegs = 24, cVerts = [], cIdx = [];
  for (let i = 0; i <= cSegs; i++) {
    const u = i / cSegs;
    const th = u * Math.PI * 2;
    const nx = Math.cos(th), nz = Math.sin(th);
    cVerts.push(nx, 0, nz, nx, 0, nz, u, 0);
    cVerts.push(nx, 0, nz, nx, 0, nz, u, 1);
  }
  for (let i = 0; i < cSegs; i++) {
    const a = i * 2;
    cIdx.push(a, a + 2, a + 3, a, a + 3, a + 1);
  }
  const coneVao = gl.createVertexArray();
  gl.bindVertexArray(coneVao);
  const cVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, cVbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(cVerts), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
  const cEbo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, cEbo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(cIdx), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  const coneIdxCount = cIdx.length;

  // Dynamic Plasma Saber quad VAO
  const saberVao = gl.createVertexArray();
  gl.bindVertexArray(saberVao);
  const saberVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, saberVbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(30), gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
  gl.bindVertexArray(null);
  const saberBuf = new Float32Array(30);

  // Shared unit quad VAO for Anamorphic Flare & Chrono-Gate Portal Vortex
  const flareVao = gl.createVertexArray();
  gl.bindVertexArray(flareVao);
  const flareVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, flareVbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  // Camera-facing Optical Bokeh Light Motes (billboard quad = 4 verts / 2 tris!)
  const bokehQuadPos = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]);
  const bokehQuadNorm = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const bokehQuadIdx = new Uint16Array([0, 1, 2, 0, 2, 3]);
  const swarmVao = gl.createVertexArray();
  gl.bindVertexArray(swarmVao);
  const sPos = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, sPos);
  gl.bufferData(gl.ARRAY_BUFFER, bokehQuadPos, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  const sNorm = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, sNorm);
  gl.bufferData(gl.ARRAY_BUFFER, bokehQuadNorm, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
  const swarmInstBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, swarmInstBuf);
  gl.bufferData(gl.ARRAY_BUFFER, 2048 * 32, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(2, 1);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, 16); gl.vertexAttribDivisor(3, 1);
  const swarmEbo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, swarmEbo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, bokehQuadIdx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  const swarmIdxCount = bokehQuadIdx.length;

  // Sunlit Classical Travertine/Marble Architectural & Living-World Instanced Meshes
  const ARCH_BASE = {
    colored: true, hdr: true, envMode: 3,
    sunCol: [1.65, 1.48, 1.24], keyDir: [0.36, 0.84, 0.40],
    fillCol: [0.62, 0.78, 1.05], fillDir: [-0.48, 0.34, -0.44],
    fogCol: [0.18, 0.20, 0.26], fogDensity: 0.016,
  };
  const pillarMesh = createInstancedMesh(gl, geoFlutedColumn(0.31, 0.39, 4.15, 16, 4), 96, { ...ARCH_BASE, detailMode: 6, metalness: 0.06, roughness: 0.56 });
  const basePlinthMesh = createInstancedMesh(gl, geoChamferBox(1.52, 0.28, 1.52, 0.06), 96, { ...ARCH_BASE, detailMode: 6, metalness: 0.10, roughness: 0.54 });
  const stepBaseMesh = createInstancedMesh(gl, geoCylinderY(0.46, 0.58, 0.24, 18, true, 0), 96, { ...ARCH_BASE, detailMode: 6, metalness: 0.14, roughness: 0.50 });
  const capitalRingMesh = createInstancedMesh(gl, geoCylinderY(0.56, 0.33, 0.32, 18, true, 0), 96, { ...ARCH_BASE, detailMode: 6, metalness: 0.18, roughness: 0.46 });
  const plinthMesh = createInstancedMesh(gl, geoChamferBox(1.22, 0.26, 1.22, 0.05), 96, { ...ARCH_BASE, detailMode: 6, metalness: 0.20, roughness: 0.44 });
  const brazierBowlMesh = createInstancedMesh(gl, geoBrazierBowl(0.42, 0.18, 0.28, 18), 48, { ...ARCH_BASE, detailMode: 0, metalness: 0.80, roughness: 0.28 });
  const brazierGemMesh = createInstancedMesh(gl, geoSphere(0.18, 10, 14), 64, { ...ARCH_BASE, detailMode: 5, metalness: 0.0, roughness: 0.1 });
  const haloRingMesh = createInstancedMesh(gl, geoTorusRing(1.85, 0.048, 48, 10), 48, { ...ARCH_BASE, detailMode: 5, metalness: 0.35, roughness: 0.18 });
  // Living Zone World Architecture, Multi-Story Townhouses, Cathedral, Clocktower, Refineries & Wildlife
  const archLintelMesh = createInstancedMesh(gl, geoChamferBox(5.6, 0.62, 1.28, 0.08), 24, { ...ARCH_BASE, detailMode: 6, metalness: 0.12, roughness: 0.48 });
  const treeTrunkMesh = createInstancedMesh(gl, geoCylinderY(0.18, 0.34, 2.8, 10, true, 0), 256, { ...ARCH_BASE, detailMode: 8, metalness: 0.02, roughness: 0.86 });
  const treeCanopyMesh = createInstancedMesh(gl, buildSdfCanopyMesh({ seed: 1.4, radius: 1.18, detail: 2 }), 640, { ...ARCH_BASE, detailMode: 0, metalness: 0.0, roughness: 0.92 });
  const sdfBoulderMesh = createInstancedMesh(gl, buildSdfBoulderMesh({ seed: 7.2, radius: 1.32, detail: 2 }), 128, { ...ARCH_BASE, detailMode: 7, metalness: 0.04, roughness: 0.78 });
  const crateDebrisMesh = createInstancedMesh(gl, geoChamferBox(1.0, 1.0, 1.0, 0.06), 192, { ...ARCH_BASE, detailMode: 8, metalness: 0.06, roughness: 0.76 });
  const stoneDebrisMesh = createInstancedMesh(gl, geoChamferBox(1.0, 1.0, 1.0, 0.05), 192, { ...ARCH_BASE, detailMode: 7, metalness: 0.08, roughness: 0.68 });
  const houseBodyMesh = createInstancedMesh(gl, geoChamferBox(3.6, 3.0, 3.4, 0.08), 96, { ...ARCH_BASE, detailMode: 7, metalness: 0.04, roughness: 0.74 });
  const houseRoofMesh = createInstancedMesh(gl, geoCylinderY(0.22, 2.95, 2.15, 4, true, 0), 64, { ...ARCH_BASE, detailMode: 8, metalness: 0.06, roughness: 0.64 });
  const houseWinMesh = createInstancedMesh(gl, geoChamferBox(0.56, 0.68, 0.10, 0.02), 180, { ...ARCH_BASE, detailMode: 5, metalness: 0.06, roughness: 0.12 });
  const gableRoofMesh = createInstancedMesh(gl, buildGableRoofMesh(4.6, 1.9, 4.4), 48, { ...ARCH_BASE, detailMode: 8, metalness: 0.06, roughness: 0.66 });
  const pedimentMesh = createInstancedMesh(gl, buildPedimentMesh(6.8, 1.5, 1.4), 12, { ...ARCH_BASE, detailMode: 7, metalness: 0.06, roughness: 0.56 });
  const ribbedDomeMesh = createInstancedMesh(gl, buildRibbedDomeMesh(3.2, 2.6, 28), 8, { ...ARCH_BASE, detailMode: 1, metalness: 0.68, roughness: 0.32 });
  const staircaseMesh = createInstancedMesh(gl, buildStaircaseMesh(4.8, 1.2, 2.6, 6), 12, { ...ARCH_BASE, detailMode: 7, metalness: 0.04, roughness: 0.68 });
  const awningMesh = createInstancedMesh(gl, buildAwningMesh(2.6, 0.65, 1.4), 24, { ...ARCH_BASE, detailMode: 0, metalness: 0.04, roughness: 0.78 });
  const windmillBladeMesh = createInstancedMesh(gl, buildWindmillBladeMesh(3.2), 16, { ...ARCH_BASE, detailMode: 8, metalness: 0.06, roughness: 0.76 });
  const stoneBridgeMesh = createInstancedMesh(gl, buildStoneBridgeMesh(7.6, 4.8, 0.9), 8, { ...ARCH_BASE, detailMode: 7, metalness: 0.04, roughness: 0.66 });
  const skyWhaleMesh = createInstancedMesh(gl, buildSkyWhaleMesh(), 4, { ...ARCH_BASE, detailMode: 0, metalness: 0.08, roughness: 0.62 });
  const bellMesh = createInstancedMesh(gl, buildBellMesh(), 6, { ...ARCH_BASE, detailMode: 0, metalness: 0.86, roughness: 0.26 });
  const bannerPoleMesh = createInstancedMesh(gl, geoCylinderY(0.055, 0.075, 4.4, 8, true, 0), 32, { ...ARCH_BASE, detailMode: 0, metalness: 0.68, roughness: 0.32 });
  const bannerClothMesh = createInstancedMesh(gl, geoChamferBox(0.86, 2.15, 0.05, 0.01), 32, { ...ARCH_BASE, detailMode: 0, metalness: 0.04, roughness: 0.78 });
  const verletBannerMesh = createInstancedMesh(gl, geoBannerSegment(0.64, 0.62, 0.016, 0.020, 6, 3), 24, { ...ARCH_BASE, detailMode: 0, metalness: 0.06, roughness: 0.68 });
  const heroBannerPoleMesh = createInstancedMesh(gl, geoCylinderY(0.048, 0.068, 4.45, 10, true, 0), 4, { ...ARCH_BASE, detailMode: 0, metalness: 0.78, roughness: 0.28 });
  const heroBannerBarMesh = createInstancedMesh(gl, geoCylinder(0.032, 0.032, 0.92, 8, true, 0), 4, { ...ARCH_BASE, detailMode: 0, metalness: 0.86, roughness: 0.22 });
  const gearMesh = createInstancedMesh(gl, buildClockGearMesh(2.4, 16), 24, { ...ARCH_BASE, detailMode: 0, metalness: 0.82, roughness: 0.28 });
  const pipeMesh = createInstancedMesh(gl, buildMakoPipeMesh(), 64, { ...ARCH_BASE, detailMode: 0, metalness: 0.76, roughness: 0.32 });
  const postMesh = createInstancedMesh(gl, geoCylinderY(0.09, 0.12, 1.15, 8, true, 0), 160, { ...ARCH_BASE, detailMode: 0, metalness: 0.34, roughness: 0.48 });
  const railBeamMesh = createInstancedMesh(gl, geoChamferBox(3.4, 0.11, 0.14, 0.02), 160, { ...ARCH_BASE, detailMode: 0, metalness: 0.42, roughness: 0.42 });
  const fountainBasinMesh = createInstancedMesh(gl, geoCylinderY(2.65, 2.25, 0.58, 24, true, 0), 12, { ...ARCH_BASE, detailMode: 6, metalness: 0.14, roughness: 0.40 });
  const monolithMesh = createInstancedMesh(gl, geoChamferBox(1.35, 3.6, 0.82, 0.08), 80, { ...ARCH_BASE, detailMode: 7, metalness: 0.22, roughness: 0.42 });
  const birdMesh = createInstancedMesh(gl, geoBirdWing(0.55, 0.22), 64, { ...ARCH_BASE, detailMode: 5, metalness: 0.05, roughness: 0.55 });
  const hiltMesh = createInstancedMesh(gl, geoCylinder(0.022, 0.028, 0.28, 12, true, 0.0), 2, { ...ARCH_BASE, detailMode: 0, metalness: 0.80, roughness: 0.34 });
  const gunbladeCylMesh = createInstancedMesh(gl, geoCylinder(0.044, 0.044, 0.11, 12, true, 0.0), 2, { ...ARCH_BASE, detailMode: 0, metalness: 0.90, roughness: 0.22 });
  const gunbladeGuardMesh = createInstancedMesh(gl, geoChamferBox(0.064, 0.132, 0.155, 0.012), 2, { ...ARCH_BASE, detailMode: 0, metalness: 0.88, roughness: 0.24 });
  const gunbladeBladeMesh = createInstancedMesh(gl, geoGunbladeBlade(1.08, 0.088, 0.024), 2, { ...ARCH_BASE, detailMode: 0, metalness: 0.92, roughness: 0.22 });
  const gunbladeCoreMesh = createInstancedMesh(gl, geoOctaCore(0.028), 2, { ...ARCH_BASE, detailMode: 5, metalness: 0.15, roughness: 0.10 });
  // Lyra: Ivory-Gold Armillary Crystal Summoner Staff
  const lyraStaffMesh = createInstancedMesh(gl, geoCylinder(0.013, 0.018, 1.68, 12, true, 0.0), 2, { ...ARCH_BASE, detailMode: 0, metalness: 0.22, roughness: 0.38 });
  const lyraCollarMesh = createInstancedMesh(gl, geoTorusRing(0.095, 0.010, 28, 10), 2, { ...ARCH_BASE, detailMode: 0, metalness: 0.90, roughness: 0.24 });
  const lyraOrbMesh = createInstancedMesh(gl, geoOctaCore(0.044), 2, { ...ARCH_BASE, detailMode: 5, metalness: 0.14, roughness: 0.08 });
  // Vivi: Antique-Bronze Arcane Clockwork Rod
  const viviRodMesh = createInstancedMesh(gl, geoCylinder(0.015, 0.020, 1.46, 12, true, 0.0), 2, { ...ARCH_BASE, detailMode: 0, metalness: 0.26, roughness: 0.44 });
  const viviGearMesh = createInstancedMesh(gl, geoTorusRing(0.088, 0.010, 24, 8), 2, { ...ARCH_BASE, detailMode: 0, metalness: 0.92, roughness: 0.26 });
  const viviGemMesh = createInstancedMesh(gl, geoOctaCore(0.044), 2, { ...ARCH_BASE, detailMode: 5, metalness: 0.12, roughness: 0.10 });
  // Garnet: Twin Curved Sky-Pirate Daggers
  const daggerHiltMesh = createInstancedMesh(gl, geoCylinder(0.016, 0.020, 0.16, 10, true, 0.0), 2, { ...ARCH_BASE, detailMode: 0, metalness: 0.72, roughness: 0.36 });
  const daggerGuardMesh = createInstancedMesh(gl, geoChamferBox(0.044, 0.095, 0.036, 0.008), 2, { ...ARCH_BASE, detailMode: 0, metalness: 0.88, roughness: 0.24 });
  const daggerBladeMesh = createInstancedMesh(gl, geoDaggerBlade(0.58, 0.082, 0.085, 0.018), 2, { ...ARCH_BASE, detailMode: 0, metalness: 0.95, roughness: 0.14 });
  const chestBaseMesh = createInstancedMesh(gl, buildOrnateChestBaseMesh(0.94, 0.44, 0.62), 8, { ...ARCH_BASE, detailMode: 1, metalness: 0.48, roughness: 0.36 });
  const chestLidMesh = createInstancedMesh(gl, buildOrnateChestLidMesh(0.96, 0.31, 0.64, 10), 8, { ...ARCH_BASE, detailMode: 1, metalness: 0.72, roughness: 0.28 });
  const crystalMesh = createInstancedMesh(gl, geoOctaCore(0.32), 64, { ...ARCH_BASE, detailMode: 0, metalness: 0.24, roughness: 0.12 });

  // Procedural Skies-of-Arcadia Ornate Multi-Deck Epoch-Invincible & 4 Architectural Floating Islands
  const SHIP_BASE = {
    colored: true, hdr: true, envMode: 3,
    sunCol: [1.95, 1.72, 1.38], keyDir: [0.46, 0.56, -0.68],
    fillCol: [0.60, 0.82, 1.18], fillDir: [-0.46, 0.36, 0.62],
    fogCol: [0.84, 0.88, 0.96], fogDensity: 0.0038,
  };
  const shipHullMesh = createInstancedMesh(gl, geoAirshipHull(6.6, 2.25, 1.18, 12, 10), 10, { ...SHIP_BASE, detailMode: 8, metalness: 0.08, roughness: 0.56 });
  const shipKeelMesh = createInstancedMesh(gl, geoChamferBox(0.92, 0.42, 6.8, 0.14), 16, { ...SHIP_BASE, detailMode: 8, metalness: 0.12, roughness: 0.62 });
  const shipDeckMesh = createInstancedMesh(gl, geoChamferBox(1.86, 0.14, 5.1, 0.04), 16, { ...SHIP_BASE, detailMode: 8, metalness: 0.06, roughness: 0.66 });
  const shipCabinMesh = createInstancedMesh(gl, geoChamferBox(1.56, 0.92, 1.92, 0.10), 16, { ...SHIP_BASE, detailMode: 1, metalness: 0.12, roughness: 0.50 });
  const shipMastMesh = createInstancedMesh(gl, geoCylinderY(0.065, 0.115, 4.35, 10, true, 0), 24, { ...SHIP_BASE, detailMode: 0, metalness: 0.22, roughness: 0.52 });
  const shipYardMesh = createInstancedMesh(gl, geoCylinder(0.045, 0.045, 3.85, 8, true, 0), 24, { ...SHIP_BASE, detailMode: 0, metalness: 0.26, roughness: 0.48 });
  const shipNestMesh = createInstancedMesh(gl, geoCylinderY(0.32, 0.22, 0.28, 12, true, 0), 16, { ...SHIP_BASE, detailMode: 0, metalness: 0.34, roughness: 0.46 });
  const shipSailMesh = createInstancedMesh(gl, geoBillowSail(3.65, 2.18, 0.58, 10, 8), 16, { ...SHIP_BASE, detailMode: 0, metalness: 0.02, roughness: 0.84 });
  const shipSailSmallMesh = createInstancedMesh(gl, geoBillowSail(2.55, 1.48, 0.42, 8, 6), 12, { ...SHIP_BASE, detailMode: 0, metalness: 0.02, roughness: 0.84 });
  const shipWingMesh = createInstancedMesh(gl, geoChamferBox(2.55, 0.14, 1.18, 0.04), 16, { ...SHIP_BASE, detailMode: 0, metalness: 0.58, roughness: 0.32 });
  const shipTurbineMesh = createInstancedMesh(gl, geoCylinder(0.38, 0.46, 1.92, 14, true, 0), 16, { ...SHIP_BASE, detailMode: 0, metalness: 0.86, roughness: 0.24 });
  const shipPropMesh = createInstancedMesh(gl, geoChamferBox(1.56, 0.15, 0.06, 0.02), 24, { ...SHIP_BASE, detailMode: 0, metalness: 0.88, roughness: 0.20 });
  const shipCrystalMesh = createInstancedMesh(gl, geoOctaCore(0.56), 16, { ...SHIP_BASE, detailMode: 5, metalness: 0.18, roughness: 0.08 });
  const shipStackMesh = createInstancedMesh(gl, geoCylinderY(0.28, 0.36, 1.85, 12, true, 0), 16, { ...SHIP_BASE, detailMode: 0, metalness: 0.72, roughness: 0.34 });
  const shipDomeMesh = createInstancedMesh(gl, geoSphere(1.0, 14, 16), 16, { ...SHIP_BASE, detailMode: 1, metalness: 0.68, roughness: 0.26 });
  const shipRingMesh = createInstancedMesh(gl, geoTorusRing(1.0, 0.085, 32, 8), 24, { ...SHIP_BASE, detailMode: 5, metalness: 0.62, roughness: 0.22 });
  const shipWindowMesh = createInstancedMesh(gl, geoChamferBox(0.30, 0.28, 0.08, 0.02), 16, { ...SHIP_BASE, detailMode: 5, metalness: 0.10, roughness: 0.10 });
  const islandRockMesh = createInstancedMesh(gl, geoOctaCore(3.8), 16, { ...SHIP_BASE, detailMode: 0, metalness: 0.06, roughness: 0.84 });
  const islandTopMesh = createInstancedMesh(gl, geoCylinderY(4.4, 3.5, 1.15, 12, true, 0), 12, { ...SHIP_BASE, detailMode: 0, metalness: 0.04, roughness: 0.78 });
  const islandSpireMesh = createInstancedMesh(gl, geoCylinderY(0.28, 1.05, 3.6, 10, true, 0), 16, { ...SHIP_BASE, detailMode: 0, metalness: 0.24, roughness: 0.48 });
  const islandTowerMesh = createInstancedMesh(gl, geoChamferBox(1.42, 4.4, 1.42, 0.08), 16, { ...SHIP_BASE, detailMode: 7, metalness: 0.08, roughness: 0.72 });

  const staticArchMeshes = [pillarMesh, basePlinthMesh, stepBaseMesh, capitalRingMesh, plinthMesh, brazierBowlMesh];
  const zonePropMeshes = [
    archLintelMesh, treeTrunkMesh, treeCanopyMesh, sdfBoulderMesh, crateDebrisMesh, stoneDebrisMesh, houseBodyMesh, houseRoofMesh, houseWinMesh,
    gableRoofMesh, pedimentMesh, ribbedDomeMesh, staircaseMesh, awningMesh, windmillBladeMesh,
    stoneBridgeMesh, skyWhaleMesh, bellMesh,
    bannerPoleMesh, bannerClothMesh, gearMesh, pipeMesh, postMesh, railBeamMesh, fountainBasinMesh, monolithMesh, birdMesh,
  ];
  const allInstMeshes = [...staticArchMeshes, ...zonePropMeshes, brazierGemMesh, haloRingMesh, chestBaseMesh, chestLidMesh, crystalMesh, verletBannerMesh, heroBannerPoleMesh, heroBannerBarMesh];
  const heroWeaponMeshes = [
    hiltMesh, gunbladeCylMesh, gunbladeGuardMesh, gunbladeBladeMesh, gunbladeCoreMesh,
    lyraStaffMesh, lyraCollarMesh, lyraOrbMesh,
    viviRodMesh, viviGearMesh, viviGemMesh,
    daggerHiltMesh, daggerGuardMesh, daggerBladeMesh,
  ];
  const skyInstMeshes = [
    shipHullMesh, shipKeelMesh, shipDeckMesh, shipCabinMesh, shipMastMesh, shipYardMesh, shipNestMesh,
    shipSailMesh, shipSailSmallMesh, shipWingMesh, shipTurbineMesh, shipPropMesh, shipCrystalMesh,
    shipStackMesh, shipDomeMesh, shipRingMesh, shipWindowMesh,
    islandRockMesh, islandTopMesh, islandSpireMesh, islandTowerMesh, verletBannerMesh,
  ];

  // Pre-build INT8 Quantized BVH per Era and per Living Zone
  const eraBvhCache = {};
  for (const eraId of Object.keys(ERAS)) {
    const props = getEraProps(eraId);
    const aabbs = props.map((p) => {
      const r = (p.radius || 1.4) * (p.scale || 1.0);
      const h = (p.height || 4.0) * (p.scale || 1.0);
      return { min: [p.x - r, p.y - 0.5, p.z - r], max: [p.x + r, p.y + h, p.z + r] };
    });
    eraBvhCache[eraId] = { props, bvh: buildQuantizedBVH(aabbs, { leafSize: 3 }) };
  }
  const zoneBvhCache = {};
  for (const zId of Object.keys(ZONES)) {
    const props = getZoneProps(zId);
    const aabbs = props.map((p) => {
      const r = (p.radius || 1.5) * (p.scale || 1.0);
      const h = (p.height || 4.0) * (p.scale || 1.0);
      return { min: [p.x - r, p.y - 0.5, p.z - r], max: [p.x + r, p.y + h, p.z + r] };
    });
    zoneBvhCache[zId] = { props, bvh: buildQuantizedBVH(aabbs, { leafSize: 4 }) };
  }
  const worldMapProps = getWorldMapProps();
  const worldMapBvhCache = {
    props: worldMapProps,
    bvh: buildQuantizedBVH(
      worldMapProps.map((p) => {
        const r = (p.radius || 2.0) * (p.scale || 1.0);
        const h = (p.height || 4.5) * (p.scale || 1.0);
        return { min: [p.x - r, p.y - 1.0, p.z - r], max: [p.x + r, p.y + h, p.z + r] };
      }),
      { leafSize: 6 }
    ),
  };
  const GROUND_STYLE_MAP = Object.freeze({ zeal: 0, deck: 1, mist: 2, cathedral: 3, slums: 4, reactor: 5, farplane: 6, altar: 7 });
  let camFollowX = 0, camFollowZ = 9.5, camFollowZoneId = '';
  let camBattleX = 3.6, camBattleY = 2.25, camBattleZ = 7.2, camBattleActive = false;

  // Camera state
  const cam = {
    eye: new Float32Array([0, 2.35, 8.2]),
    target: new Float32Array([0, 1.4, -1.0]),
    view: new Float32Array(16),
    proj: new Float32Array(16),
    viewProj: new Float32Array(16),
    invProj: new Float32Array(16),
    invViewProj: new Float32Array(16),
    near: 0.15,
    far: 90.0,
  };

  let cameraMode = 'director';
  let userZoom = 1.0;
  const orbit = { yaw: 0.22, pitch: 0.26, dist: 9.0, dragging: false, lastX: 0, lastY: 0, pointerId: null };
  const activePointers = new Map();
  let prevPinchDist = 0;

  function computePinchDist() {
    if (activePointers.size < 2) return 0;
    const it = activePointers.values();
    const a = it.next().value;
    const b = it.next().value;
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  function onPointerDown(e) {
    if (e.pointerType === 'touch') {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 2) {
        prevPinchDist = computePinchDist();
        orbit.dragging = false;
        orbit.pointerId = null;
        return;
      }
    }
    if (cameraMode !== 'orbit') return;
    orbit.dragging = true; orbit.lastX = e.clientX; orbit.lastY = e.clientY; orbit.pointerId = e.pointerId;
    canvas.style.cursor = 'grabbing';
    try { canvas.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
  }
  function onPointerMove(e) {
    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size >= 2) {
        const cur = computePinchDist();
        if (prevPinchDist > 12 && cur > 12) {
          const ratio = prevPinchDist / cur;
          if (cameraMode === 'orbit') orbit.dist = clamp(orbit.dist * ratio, 3.2, 24.0);
          else userZoom = clamp(userZoom * ratio, 0.72, 1.45);
        }
        prevPinchDist = cur;
        return;
      }
    }
    if (cameraMode !== 'orbit' || !orbit.dragging) return;
    if (orbit.pointerId !== null && e.pointerId !== orbit.pointerId) return;
    const dx = e.clientX - orbit.lastX;
    const dy = e.clientY - orbit.lastY;
    orbit.lastX = e.clientX; orbit.lastY = e.clientY;
    orbit.yaw -= dx * 0.0085;
    orbit.pitch = clamp(orbit.pitch + dy * 0.0065, 0.06, 1.38);
  }
  function onPointerUp(e) {
    if (e && activePointers.has(e.pointerId)) {
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) prevPinchDist = 0;
      if (cameraMode === 'orbit' && activePointers.size === 1) {
        const [remId, remPos] = activePointers.entries().next().value;
        orbit.dragging = true; orbit.pointerId = remId;
        orbit.lastX = remPos.x; orbit.lastY = remPos.y;
        return;
      }
    }
    if (!orbit.dragging) return;
    orbit.dragging = false; orbit.pointerId = null;
    if (cameraMode === 'orbit') canvas.style.cursor = 'grab';
  }
  function onWheel(e) {
    if (cameraMode !== 'orbit') return;
    e.preventDefault();
    orbit.dist = clamp(orbit.dist + e.deltaY * 0.008, 3.2, 24.0);
  }
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  function setCameraMode(mode) {
    const next = mode === 'orbit' ? 'orbit' : 'director';
    if (next === 'orbit' && cameraMode !== 'orbit') {
      const dx = cam.eye[0] - cam.target[0], dy = cam.eye[1] - cam.target[1], dz = cam.eye[2] - cam.target[2];
      const d = Math.hypot(dx, dy, dz) || 9.0;
      orbit.dist = clamp(d, 3.2, 24.0);
      orbit.yaw = Math.atan2(dx, dz);
      orbit.pitch = clamp(Math.asin(clamp(dy / d, -0.95, 0.95)), 0.06, 1.38);
    }
    cameraMode = next; orbit.dragging = false;
    canvas.style.cursor = cameraMode === 'orbit' ? 'grab' : '';
    return cameraMode;
  }
  function getCameraMode() { return cameraMode; }

  // =========================================================================
  // HOISTED ZERO-ALLOCATION PER-FRAME SCRATCH BUFFERS
  // =========================================================================
  const shadowsBuf = new Float32Array(80);
  const poolsBuf = new Float32Array(32);
  const poolColsBuf = new Float32Array(24);
  const pLightPosBuf = new Float32Array(12);
  const pLightColBuf = new Float32Array(12);
  const brazierPosBuf = new Float32Array(36);
  const brazierColBuf = new Float32Array(36);
  const walkBoundsBuf = new Float32Array([-20.5, 20.5, -20.5, 20.5]);
  const scorchesBuf = new Float32Array(16);
  const flareMatBuf = new Float32Array(16);
  const portalMatBuf = new Float32Array(16);
  const screenSizeBuf = new Float32Array(2);
  const camRightBuf = new Float32Array(3);
  const camUpBuf = new Float32Array(3);
  const skyShipPosBuf = new Float32Array(2);
  const panoTintBuf = new Float32Array([1, 1, 1]);
  const scorchColorBuf = new Float32Array([1.0, 0.85, 0.35]);
  const coneColBuf = new Float32Array([1.0, 0.88, 0.58]);
  const bladeCoreColBuf = new Float32Array([0.96, 0.99, 1.0]);
  const keyPosBuf = new Float32Array(3);
  const capLightDirBuf = new Float32Array(3);
  const csSunDirBuf = new Float32Array(3);
  const keyColBuf = new Float32Array(3);
  const fillPosBuf = new Float32Array(3);
  const fillColBuf = new Float32Array(3);
  const rimColBuf = new Float32Array(3);
  const poseBuf7 = new Float32Array(7);
  const tmpQ = new Float32Array(4);
  const tmpQ2 = new Float32Array(4);
  const tmpQ3 = new Float32Array(4);
  const tmpQ4 = new Float32Array(4);
  const tmpQShip = new Float32Array(4);
  const tmpQYaw = new Float32Array(4);
  const tmpQPitch = new Float32Array(4);
  const tmpQRoll = new Float32Array(4);
  const tmpQPart = new Float32Array(4);
  const tmpShipOff = new Float32Array(3);
  const tmpWakeA = new Float32Array(3);
  const tmpWakeB = new Float32Array(3);
  const tmpWakeC = new Float32Array(3);
  const tmpWakeD = new Float32Array(3);
  const tmpIslandCol = new Float32Array(3);
  const tmpDir = new Float32Array(3);
  const tmpDirL = new Float32Array(3);
  const tmpDir2H = new Float32Array(3);
  const tmpHand = new Float32Array(3);
  const tmpHandL = new Float32Array(3);
  const tmpFore = new Float32Array(3);
  const tmpForeL = new Float32Array(3);
  const ikTargetR = new Float64Array(3);
  const ikTargetL = new Float64Array(3);
  const ikPoleR = new Float64Array([-0.62, -0.68, -0.38]);
  const ikPoleL = new Float64Array([0.62, -0.68, -0.38]);
  const actorAnimStates = new Map();
  const tmpNpcCol = new Float32Array(3);
  const tmpArcA = new Float32Array(3);
  const tmpArcB = new Float32Array(3);
  const tmpSide = new Float32Array(3);
  const tmpApex = new Float32Array(3);
  const tmpPl1Pos = new Float32Array(3);
  const tmpPl1Col = new Float32Array(3);
  const tmpPl2Pos = new Float32Array(3);
  const tmpPl2Col = new Float32Array(3);
  const tmpEye = new Float32Array(3);
  const tmpTarget = new Float32Array(3);
  const kBladeS = new Float32Array(3);
  const kBladeE = new Float32Array(3);
  const prevBladeStart = new Float32Array(3);
  const prevBladeEnd = new Float32Array(3);
  let hasPrevBlade = false;
  let lastShipYaw = 0;
  let hasLastShipYaw = false;
  let shipBankSmooth = 0;

  const HERO_BATTLE_SLOTS = [[-2.45, 2.35, 0.52], [0.0, 3.05, 0.18], [2.45, 2.35, -0.48]];
  const HERO_TITLE_SLOTS = [['cael', 0.0, 1.5, 0.14], ['lyra', -1.85, 0.65, 0.34], ['vivi', 1.75, 0.70, -0.32]];
  const heroSlotsBuf = Array.from({ length: 4 }, () => ({ id: '', x: 0, z: 0, yaw: 0, clip: 'idle', hero: null }));
  const enemySlotsBuf = Array.from({ length: 6 }, () => ({ actorId: '', x: 0, y: 0, z: 0, yaw: 0, scaleMul: 1, clip: 'idle', en: null }));
  const fieldEnemyBuf = { active: false, actorId: '', x: 0, y: 0, z: 0, yaw: 0, scaleMul: 1, clip: 'idle', isBossEra: false };

  const postEndOpts = {
    cam,
    ao: { enabled: true, radius: 0.55, bias: 0.03, intensity: 1.08 },
    fog: {
      enabled: true, lightPos: new Float32Array([0, 5.2, -6.5]), lightColor: new Float32Array(3),
      color: new Float32Array(3), density: 0.01, heightFalloff: 0.44, baseHeight: 0.2, shafts: 0.26, scatterG: 0.58, time: 0,
    },
    dof: { enabled: false, focusDist: 8.6, aperture: 0.95, maxBlur: 1.6 },
    exposure: 1.05, bloomTight: 0.22, bloomWide: 0.14, ca: 0.0010,
    grade: { preset: 'neutral', contrast: 1.08, saturation: 1.10, vignette: 0.28 },
  };
  const drawStateOpts = {
    pose: poseBuf7, scale: 1, keyPos: keyPosBuf, keyCol: keyColBuf,
    fillPos: fillPosBuf, fillCol: fillColBuf, rimCol: rimColBuf,
    normalScale: 0.18, sss: 0, sssCol: [0.95, 0.44, 0.30], sheen: 0.04,
    wrapDiffuse: 0.44, albedoPreserve: 0.24,
    emissiveScale: 1.25, ambientSky: new Float32Array([0.62, 0.70, 0.84]),
    ambientGround: new Float32Array([0.36, 0.30, 0.24]), ambientStrength: 0.82,
  };

  // Zero-alloc scratch options for 51->20 certified motion sampling & actor anim contexts
  const motionOpts = {
    upperWeight: 1,
    lowerWeight: 1,
    skipRightArm: false,
    skipLeftArm: false,
    blendMode: 'add',
    rootOffsetOut: null,
    applyBreath: false,
    breathPhase: 0,
    loop: true,
  };
  const heroAnimCtx = {
    slotKey: '', x: 0, z: 0, yaw: 0,
    isBattle: false, isTitle: false, isVictory: false,
    isSprinting: false, isEnemy: false, atkAnim: 0,
    dialogueActive: false, dialogueMood: 'explain',
  };
  const npcAnimCtx = {
    slotKey: '', x: 0, z: 0, yaw: 0,
    isBattle: false, isTitle: false, isVictory: false,
    isSprinting: false, isEnemy: false, atkAnim: 0,
    dialogueActive: false, dialogueMood: 'explain',
  };
  const tmpBanMid = new Float32Array(3);
  const tmpBanP0 = new Float32Array(3);
  const tmpBanP1 = new Float32Array(3);
  const tmpBanDir = new Float32Array(3);

  // Mapped onto verified COLOR_GRADE_PRESETS keys in docs/vaektor-gl2.mjs
  const COLOR_GRADE_MODES = Object.freeze({
    agx: Object.freeze({
      preset: 'neutral',
      contrast: 1.08,
      saturation: 1.10,
      temperature: 0.0,
      tint: 0.0,
      vignette: 0.28,
    }),
    aces: Object.freeze({
      preset: 'kodak-2383',
      contrast: 1.14,
      saturation: 1.08,
      temperature: 0.06,
      tint: -0.01,
      vignette: 0.30,
    }),
    astral: Object.freeze({
      preset: 'nordic-slate',
      contrast: 1.10,
      saturation: 1.04,
      temperature: -0.10,
      tint: 0.03,
      vignette: 0.34,
    }),
  });

  function setColorGrade(mode) {
    const k = typeof mode === 'string' ? mode.toLowerCase() : 'agx';
    colorGradeMode = Object.prototype.hasOwnProperty.call(COLOR_GRADE_MODES, k) ? k : 'agx';
    return colorGradeMode;
  }
  function getColorGrade() {
    return colorGradeMode;
  }

  // Throttled zero-alloc physical era lighting cache (fxSim.computeEraLighting)
  const eraLightCache = {
    key: '',
    lastT: -100,
    kelvin: 5800,
    sunR: 1.0, sunG: 0.95, sunB: 0.91,
    skyR: 0.11, skyG: 0.20, skyB: 0.35,
    horR: 0.40, horG: 0.54, horB: 0.76,
    exposure: 0.87,
    fogDensity: 0.011,
    keyStrength: 1.45,
    ambientStrength: 0.42,
  };
  function updateEraLightCache(eraKey, t) {
    if (eraLightCache.key === eraKey && Math.abs(t - eraLightCache.lastT) < 0.25) return eraLightCache;
    const lit = fxSim.computeEraLighting(eraKey, t);
    eraLightCache.key = eraKey;
    eraLightCache.lastT = t;
    eraLightCache.kelvin = lit.kelvin;
    eraLightCache.sunR = lit.sunRgb[0]; eraLightCache.sunG = lit.sunRgb[1]; eraLightCache.sunB = lit.sunRgb[2];
    eraLightCache.skyR = lit.skyRgb[0]; eraLightCache.skyG = lit.skyRgb[1]; eraLightCache.skyB = lit.skyRgb[2];
    eraLightCache.horR = lit.horizonRgb[0]; eraLightCache.horG = lit.horizonRgb[1]; eraLightCache.horB = lit.horizonRgb[2];
    eraLightCache.exposure = lit.exposure;
    eraLightCache.fogDensity = lit.fogDensity;
    eraLightCache.keyStrength = lit.keyStrength;
    eraLightCache.ambientStrength = lit.ambientStrength;
    return eraLightCache;
  }

  let latestBannerFrame = null;
  const COL_BAN_COBALT = [0.14, 0.34, 0.80];
  const COL_BAN_CRIMSON = [0.72, 0.16, 0.20];
  const COL_BAN_TEAL = [0.14, 0.52, 0.50];
  const COL_BAN_INDIGO = [0.28, 0.20, 0.72];
  const COL_BAN_GOLD = [0.94, 0.76, 0.28];

  function packBannerChain(bannerIdx, ax, ay, az, qParent, baseScale, colMain, colTrim, isPennant, outCount) {
    if (!latestBannerFrame || bannerIdx < 0 || bannerIdx >= BANNER_COUNT) return outCount;
    const bn = latestBannerFrame.banners[bannerIdx];
    const segCount = NODES_PER_BANNER - 1;
    let count = outCount;
    for (let s = 0; s < segCount && count < 24; s++) {
      const lx0 = bn.px[s], ly0 = bn.py[s], lz0 = bn.pz[s];
      const lx1 = bn.px[s + 1], ly1 = bn.py[s + 1], lz1 = bn.pz[s + 1];
      if (qParent) {
        qRotateVecXYZWInto(lx0 * baseScale, ly0 * baseScale, lz0 * baseScale, qParent, tmpBanP0);
        qRotateVecXYZWInto(lx1 * baseScale, ly1 * baseScale, lz1 * baseScale, qParent, tmpBanP1);
      } else {
        tmpBanP0[0] = lx0 * baseScale; tmpBanP0[1] = ly0 * baseScale; tmpBanP0[2] = lz0 * baseScale;
        tmpBanP1[0] = lx1 * baseScale; tmpBanP1[1] = ly1 * baseScale; tmpBanP1[2] = lz1 * baseScale;
      }
      tmpBanMid[0] = ax + (tmpBanP0[0] + tmpBanP1[0]) * 0.5;
      tmpBanMid[1] = ay + (tmpBanP0[1] + tmpBanP1[1]) * 0.5;
      tmpBanMid[2] = az + (tmpBanP0[2] + tmpBanP1[2]) * 0.5;
      const dx = tmpBanP1[0] - tmpBanP0[0];
      const dy = tmpBanP1[1] - tmpBanP0[1];
      const dz = tmpBanP1[2] - tmpBanP0[2];
      norm3Into(dx, dy, dz, tmpBanDir);
      qXYZWFromZToDirInto(tmpBanDir[0], tmpBanDir[1], tmpBanDir[2], tmpQ3);
      const roll = bn.segRoll[s] + (isPennant ? Math.PI * 0.5 : 0.0);
      qAxisAngleXYZWInto(0, 0, 1, roll, tmpQ4);
      qMulXYZWInto(tmpQ3, tmpQ4, tmpQ);
      const segScale = baseScale * (isPennant ? (0.88 - s * 0.06) : (1.0 - s * 0.028));
      const isTrim = s === segCount - 1;
      const shade = 1.0 - s * 0.06;
      const colR = isTrim ? colTrim[0] : colMain[0] * shade;
      const colG = isTrim ? colTrim[1] : colMain[1] * shade;
      const colB = isTrim ? colTrim[2] : colMain[2] * Math.min(1.0, shade * 1.04);
      packInst(verletBannerMesh, count++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], tmpBanMid[0], tmpBanMid[1], tmpBanMid[2], segScale, colR, colG, colB, isTrim ? 0.14 : 0.04);
    }
    return count;
  }

  // Constant static colors (warm sunlit classical travertine / marble!)
  const COL_COL_LIGHT = [0.88, 0.84, 0.76];
  const COL_COL_1999 = [0.54, 0.56, 0.60];
  const COL_COL_INF = [0.44, 0.42, 0.52];
  const COL_BRONZE_BOWL = [0.64, 0.48, 0.24];
  const COL_GATE_PILLAR = [0.84, 0.80, 0.72];
  const COL_HILT = [0.18, 0.16, 0.16];
  const COL_GB_CYL = [0.36, 0.38, 0.42];
  const COL_GB_GUARD = [0.56, 0.44, 0.22];
  const COL_GB_BLADE = [0.56, 0.60, 0.66];
  const COL_CHEST_OPEN = [0.16, 0.12, 0.09];
  const COL_CHEST_SHUT = [0.22, 0.11, 0.05];
  const COL_LID_OPEN = [0.26, 0.24, 0.20];
  const COL_LID_SHUT = [0.64, 0.48, 0.20];
  const COL_WARN_BOSS = [1.0, 0.28, 0.18];
  const COL_WARN_MOB = [0.98, 0.62, 0.18];
  const COL_HALO_GOLD = [0.98, 0.78, 0.32];
  const COL_HALO_RUIN = [1.0, 0.32, 0.14];
  const COL_HALO_CYAN = [0.32, 0.86, 1.0];
  const COL_HALO_MINT = [0.20, 0.94, 0.64];
  const COL_HALO_DIM = [0.14, 0.13, 0.16];
  const COL_SHIP_MAHOGANY = [0.42, 0.16, 0.06];
  const COL_SHIP_WALNUT = [0.22, 0.09, 0.04];
  const COL_SHIP_TEAK = [0.56, 0.34, 0.16];
  const COL_SHIP_CABIN = [0.46, 0.20, 0.09];
  const COL_SHIP_MAST = [0.34, 0.20, 0.09];
  const COL_SHIP_SAIL = [0.96, 0.90, 0.76];
  const COL_SHIP_BRASS = [0.84, 0.64, 0.24];
  const COL_SHIP_PROW = [0.26, 0.88, 1.0];
  const COL_ISLAND_ROCK = [0.32, 0.30, 0.34];
  const COL_ISLAND_MOSS = [0.22, 0.48, 0.28];
  const COL_ISLAND_SPIRE = [0.84, 0.80, 0.70];
  const COL_PORTAL_A = [0.28, 0.92, 1.0];
  const COL_PORTAL_B = [1.0, 0.78, 0.24];
  const COL_WHITE = [1, 1, 1];
  const COL_CONE_SKY = [0.78, 0.88, 1.0];
  const COL_CONE_1000 = [1.0, 0.86, 0.56];
  const COL_CONE_RUIN = [1.0, 0.42, 0.16];
  const COL_SUMMON_CYAN = [0.26, 0.90, 1.0];
  const COL_SUMMON_GOLD = [1.0, 0.82, 0.30];
  const COL_FLARE_DEF = [1.0, 0.86, 0.54];
  const COL_BREAK_L = [0.18, 1.0, 0.65];
  const COL_BREAK_R = [0.80, 0.36, 1.0];
  const COL_BREAK_H = [1.0, 0.84, 0.28];
  const COL_SPARK_HOT = [1.0, 0.96, 0.78];
  const COL_LYRA_IVORY = [0.88, 0.84, 0.74];
  const COL_LYRA_GOLD = [0.74, 0.58, 0.22];
  const COL_LYRA_ORB = [0.30, 0.88, 0.96];
  const COL_VIVI_WOOD = [0.24, 0.13, 0.07];
  const COL_VIVI_BRASS = [0.64, 0.44, 0.16];
  const COL_VIVI_GEM = [0.94, 0.62, 0.18];
  const COL_DAGGER_STEEL = [0.86, 0.94, 0.96];
  const COL_DAGGER_GRIP = [0.22, 0.15, 0.10];
  const COL_DAGGER_EMERALD = [0.20, 0.92, 0.64];
  const COL_ZEAL_STONE = [0.88, 0.82, 0.68];
  const COL_ZEAL_GOLD = [0.96, 0.76, 0.26];
  const COL_ZEAL_MIST = [0.70, 0.90, 1.0];
  const COL_MIST_SLATE = [0.30, 0.30, 0.38];
  const COL_MIST_GLOW = [0.98, 0.72, 0.28];
  const COL_SPIRE_IRON = [0.28, 0.32, 0.36];
  const COL_SPIRE_TEAL = [0.16, 0.92, 0.88];
  const COL_FARP_OBSIDIAN = [0.18, 0.16, 0.26];
  const COL_FARP_GOLD = [0.98, 0.80, 0.32];
  const COL_AMBER_WIN = [1.0, 0.74, 0.26];
  const COL_WAKE_CYAN = [0.58, 0.92, 1.0];
  const COL_WAKE_GOLD = [1.0, 0.88, 0.62];
  const COL_TRANS_A = [0.18, 0.86, 1.0];
  const COL_TRANS_B = [1.0, 0.76, 0.26];

  // Weather & Battle Transition state
  const WEATHER_MODES = { clear: 0, rain: 1, embers: 2, pyreflies: 3, petals: 4, wind: 5 };
  let weatherMode = 'clear';
  let battleTransitionTimer = 0;
  const BATTLE_TRANSITION_DUR = 0.72;

  function setWeatherMode(kind) {
    weatherMode = Object.prototype.hasOwnProperty.call(WEATHER_MODES, kind) ? kind : 'clear';
    return weatherMode;
  }
  function triggerBattleTransition() {
    battleTransitionTimer = BATTLE_TRANSITION_DUR;
    return true;
  }

  // Off-Thread Transferable Rig Worker Pool (size 2 when Worker is supported)
  const RIG_POOL_SIZE = 2;
  let rigWorkers = [];
  let rigPoolInitTried = false;
  let rigPoolBroken = false;
  let rigWorkerActive = false;
  let rigNextId = 1;
  let rigRR = 0;
  let rigTotalMs = 0;
  let rigCount = 0;

  function initRigPool() {
    if (rigPoolInitTried || rigPoolBroken || disposed) return;
    rigPoolInitTried = true;
    if (typeof Worker === 'undefined') {
      rigPoolBroken = true;
      return;
    }
    try {
      const poolN = isCoarse ? 1 : RIG_POOL_SIZE;
      const workerUrl = new URL('./rig-worker.mjs', import.meta.url);
      for (let i = 0; i < poolN; i++) {
        const worker = new Worker(workerUrl, { type: 'module' });
        const slot = { worker, busy: 0, dead: false, pending: new Map() };
        worker.onmessage = (ev) => {
          const msg = ev && ev.data;
          if (!msg || typeof msg.id === 'undefined') return;
          const entry = slot.pending.get(msg.id);
          if (!entry) return;
          slot.pending.delete(msg.id);
          slot.busy = Math.max(0, slot.busy - 1);
          if (msg.ok) entry.resolve(msg);
          else entry.reject(new Error(msg.error || 'Rig worker error'));
        };
        worker.onerror = (err) => {
          slot.dead = true;
          slot.busy = 0;
          const reason = new Error(err?.message || 'Rig worker crashed');
          for (const entry of slot.pending.values()) entry.reject(reason);
          slot.pending.clear();
          if (!rigWorkers.some((w) => !w.dead)) {
            rigWorkerActive = false;
            rigPoolBroken = true;
          }
        };
        rigWorkers.push(slot);
      }
      rigWorkerActive = rigWorkers.length > 0;
    } catch {
      rigPoolBroken = true;
      rigWorkerActive = false;
      rigWorkers = [];
    }
  }

  function pickRigWorker() {
    let best = null;
    for (let i = 0; i < rigWorkers.length; i++) {
      const w = rigWorkers[(rigRR + i) % rigWorkers.length];
      if (w.dead) continue;
      if (!best || w.busy < best.busy) best = w;
    }
    rigRR++;
    return best;
  }

  function copyBufferForTransfer(rgba) {
    if (!rgba || !rgba.data) return { buf: null, w: 0, h: 0 };
    const src = rgba.data;
    const buf = (src.byteOffset === 0 && src.byteLength === src.buffer.byteLength)
      ? src.buffer
      : src.slice().buffer;
    return { buf, w: rgba.width, h: rgba.height };
  }

  function runRigInWorker(frontRgba, backRgba, opts) {
    if (rigPoolBroken || disposed) return Promise.reject(new Error('Worker unavailable'));
    initRigPool();
    const slot = pickRigWorker();
    if (!slot) return Promise.reject(new Error('No live rig workers'));
    const f = copyBufferForTransfer(frontRgba);
    const b = copyBufferForTransfer(backRgba);
    const transfers = [];
    if (f.buf) transfers.push(f.buf);
    if (b.buf) transfers.push(b.buf);
    const id = rigNextId++;
    return new Promise((resolve, reject) => {
      slot.busy++;
      slot.pending.set(id, { resolve, reject });
      try {
        slot.worker.postMessage({
          id,
          frontBuffer: f.buf,
          frontW: f.w,
          frontH: f.h,
          backBuffer: b.buf,
          backW: b.w,
          backH: b.h,
          opts,
        }, transfers);
      } catch (err) {
        slot.pending.delete(id);
        slot.busy = Math.max(0, slot.busy - 1);
        reject(err);
      }
    });
  }

  function hydrateWorkerAsset(res) {
    if (res.rig && res.rig.skeleton) {
      const sk = res.rig.skeleton;
      if (!(sk.nameToIndex instanceof Map)) {
        sk.nameToIndex = new Map(sk.nameToIndexEntries || []);
      }
    }
    return {
      mesh: { ...res.mesh, rig: res.rig },
      textures: res.textures,
      bounds: res.bounds,
      stats: res.stats,
      dualView: Boolean(res.dualView),
      rigMs: res.rigMs || 0,
    };
  }

  // Cached static architecture state
  let uploadedArchKey = '';
  let cachedPilN = 0, cachedBaseN = 0, cachedStepN = 0, cachedCapN = 0, cachedPlinN = 0, cachedBowlN = 0;

  // Streaming asset state
  let width = 1280, height = 720, lastCssW = 1280, lastCssH = 720, currentDpr = 1.0;
  let assetsReady = false;
  let xlActive = false;
  let xlRef = null;
  let disposed = false;
  let streamTimer = null;
  const bgTex = {};
  const bgPromises = new Map();
  const zoneBgTex = {};
  const zoneBgPromises = new Map();
  const actors = {};
  const actorPromises = new Map();
  const cullStats = { visibleProps: 0, totalProps: 0, culledNodes: 0, testedNodes: 0, lodReduced: 0 };

  function getActiveZone(sim) {
    if (!sim || !sim.state) return null;
    const zid = sim.state.zoneId;
    if (zid && ZONES[zid]) return ZONES[zid];
    return null;
  }

  function isSkyDiscovered(sim, discId) {
    const s = sim?.state;
    if (!s) return false;
    const sets = [s.discoveredLandmarks, s.skyDiscoveries, s.discoveredDiscoveries, s.foundDiscoveries];
    for (let i = 0; i < sets.length; i++) {
      const col = sets[i];
      if (!col) continue;
      if (typeof col.has === 'function' && col.has(discId)) return true;
      if (Array.isArray(col) && col.includes(discId)) return true;
    }
    return false;
  }

  // Live performance telemetry (smoothed)
  let fpsSmooth = 60;
  let frameMsSmooth = 16.6;
  let lastFrameTs = 0;
  let frameDrawCalls = 0;
  let frameTris = 0;

  function ensureEraBg(eraId) {
    const key = BG_URLS[eraId] ? eraId : '1000';
    if (bgTex[key]) return Promise.resolve(bgTex[key]);
    if (bgPromises.has(key)) return bgPromises.get(key);
    const p = (async () => {
      try {
        const img = await decodeImg(BG_URLS[key]);
        if (disposed) return null;
        const tex = uploadImageTex(gl, img);
        bgTex[key] = tex;
        return tex;
      } catch (err) {
        console.warn(`[CHRONO-AETHER] Failed panorama ${key} (${BG_URLS[key]}):`, err?.message || err);
        return null;
      } finally {
        bgPromises.delete(key);
      }
    })();
    bgPromises.set(key, p);
    return p;
  }

  function ensureZoneBg(zoneId) {
    const z = ZONES[zoneId];
    if (!z || !z.bgUrl) return Promise.resolve(null);
    if (zoneBgTex[zoneId]) return Promise.resolve(zoneBgTex[zoneId]);
    if (zoneBgPromises.has(zoneId)) return zoneBgPromises.get(zoneId);
    const p = (async () => {
      try {
        const img = await decodeImg(z.bgUrl);
        if (disposed) return null;
        const tex = uploadImageTex(gl, img);
        zoneBgTex[zoneId] = tex;
        return tex;
      } catch (err) {
        console.warn(`[CHRONO-AETHER] Failed zone scene ${zoneId} (${z.bgUrl}):`, err?.message || err);
        return null;
      } finally {
        zoneBgPromises.delete(zoneId);
      }
    })();
    zoneBgPromises.set(zoneId, p);
    return p;
  }

  function ensureActor(id) {
    if (actors[id]) return Promise.resolve(actors[id]);
    const def = CHAR_DEF_MAP[id];
    if (!def) return Promise.resolve(null);
    if (actorPromises.has(id)) return actorPromises.get(id);
    const p = (async () => {
      try {
        const frontEl = await decodeImg(def.url);
        if (disposed) return null;
        let backEl = null;
        if (def.backUrl) {
          try { backEl = await decodeImg(def.backUrl); } catch { backEl = null; }
        }
        if (disposed) return null;
        const rigOpts = {
          name: def.name,
          mode: 'articulated',
          skeletonType: def.skeletonType,
          resolution: def.res,
          atlasTileHeight: def.atlasH || 640,
          maxTexSize: 896,
          splitOrmChannels: false,
          roughness: def.roughness,
          metallic: def.metallic,
          depthRatio: def.depthRatio,
          maxChordRatio: def.maxChordRatio,
          depthScale: def.depthScale,
          thickness: def.thickness,
          normalStrength: def.normalStrength,
          bgThreshold: 24,
          segmentBackground: false,
        };
        let asset = null;
        let dualView = Boolean(backEl);
        let rigMs = 0;

        if (!rigPoolBroken && typeof Worker !== 'undefined') {
          try {
            const frontRgba = imageSourceToRGBA(frontEl, 896);
            const backRgba = backEl ? imageSourceToRGBA(backEl, 896) : null;
            const res = await runRigInWorker(frontRgba, backRgba, rigOpts);
            if (disposed) return null;
            asset = hydrateWorkerAsset(res);
            dualView = asset.dualView;
            rigMs = asset.rigMs;
          } catch {
            asset = null;
          }
        }

        if (!asset) {
          const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
          const rgba = imageSourceToRGBA(frontEl, 896);
          const backRgba = backEl ? imageSourceToRGBA(backEl, 896) : null;
          asset = imgToVaektor(rgba, {
            ...rigOpts,
            backImage: backRgba,
            xlAccelerator: xlRef,
          });
          rigMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
          dualView = Boolean(backRgba);
        }

        if (disposed) return null;
        if (rigMs > 0) { rigTotalMs += rigMs; rigCount++; }
        const m = asset.mesh;
        const hRaw = Math.max(0.1, asset.bounds.max[1] - asset.bounds.min[1]);
        const scale = def.targetH / hRaw;
        const groundY = -asset.bounds.min[1] * scale;
        const nBones = m.rig.boneCount;
        const entry = {
          def, asset, rig: m.rig, scale, groundY, tris: asset.stats.triangles,
          dualView,
          texBundle: createPBRTextureBundle(gl, asset.textures, { clamp: true }),
          skinned: createSkinnedRenderer(gl, m, Math.max(32, nBones)),
          poseOv: { headYaw: 0, torsoTwist: 0, rArmRaise: 0, lArmRaise: 0, legStride: 0 },
          scratch: { twists: new Float64Array(nBones * 6), bonePositions: new Float32Array(nBones * 3) },
          evalScratch: {
            worldPoses: new Float64Array(nBones * 7),
            skinPoses: new Float64Array(nBones * 7),
            skinDualQuats: new Float32Array(nBones * 8),
            deltaPoses: new Float64Array(nBones * 7),
            localFinal: new Float64Array(nBones * 7),
          },
        };
        actors[def.id] = entry;
        return entry;
      } catch (err) {
        if (!def.optional) console.warn(`[CHRONO-AETHER] Actor load error (${id}):`, err?.message || err);
        return null;
      } finally {
        actorPromises.delete(id);
      }
    })();
    actorPromises.set(id, p);
    return p;
  }

  const simreadyMeshes = {};
  const simreadyPromises = new Map();
  const SIMREADY_PROP_DEFS = [
    { id: 'crate_plywood', url: './assets/simready/crate_plywood_a04.glb' },
    { id: 'decor_candle', url: './assets/simready/decor_candle_n01.glb' },
    { id: 'altar_candles', url: './assets/simready/decor_candle_a01.glb' },
    { id: 'wood_urn', url: './assets/simready/kitchenware_jug_h01.glb' },
    { id: 'wood_table', url: './assets/simready/furniture_table_coffee_low_a01.glb' },
    { id: 'pallet_wood', url: './assets/simready/pallet_a01.glb' },
    { id: 'metal_barrier', url: './assets/simready/barrier_fence_metal_a02.glb' },
    { id: 'hvac_duct', url: './assets/simready/hvac_vent_system_straight_a01.glb' },
    { id: 'steel_beam', url: './assets/simready/structure_beam_a01.glb' },
    { id: 'steel_table', url: './assets/simready/table_metal_stainless_a03.glb' },
  ];
  const SIMREADY_DEF_MAP = Object.fromEntries(SIMREADY_PROP_DEFS.map((d) => [d.id, d]));
  const srPose7 = new Float32Array([1, 0, 0, 0, 0, 0, 0]);
  const srScale3 = new Float32Array([1, 1, 1]);
  const srLightState = {
    tint: new Float32Array([1, 1, 1]),
    emissive: new Float32Array([0, 0, 0]),
    emissiveScale: 0,
    ambientSky: new Float32Array([0.62, 0.70, 0.84]),
    ambientGround: new Float32Array([0.34, 0.30, 0.25]),
    ambientStrength: 0.92,
    keyPos: new Float32Array([6, 12, 10]),
    keyCol: new Float32Array([2.2, 2.0, 1.75]),
    fillPos: new Float32Array([-8, 7, 6]),
    fillCol: new Float32Array([0.85, 0.96, 1.18]),
    rimCol: new Float32Array([0.18, 0.22, 0.28]),
    normalScale: 0.92,
    wrapDiffuse: 0.16,
    albedoPreserve: 0.08,
  };

  function ensureSimReadyProp(id) {
    if (simreadyMeshes[id]) return Promise.resolve(simreadyMeshes[id]);
    if (simreadyPromises.has(id)) return simreadyPromises.get(id);
    const def = SIMREADY_DEF_MAP[id];
    if (!def) return Promise.resolve(null);
    const p = (async () => {
      try {
        const uploaded = await loadStaticGLB(gl, def.url);
        if (disposed) { uploaded.dispose(); return null; }
        simreadyMeshes[id] = uploaded;
        return uploaded;
      } catch (err) {
        console.warn(`[CHRONO-AETHER] Failed to load SimReady prop ${id}:`, err);
        return null;
      }
    })();
    simreadyPromises.set(id, p);
    return p;
  }

  function drawSimReadyProp(entry, pose7, scale3, eraId, theme, tint, emR = 0, emG = 0, emB = 0) {
    if (!entry) return;
    if (tint) { srLightState.tint[0] = tint[0]; srLightState.tint[1] = tint[1]; srLightState.tint[2] = tint[2]; }
    else { srLightState.tint[0] = 1; srLightState.tint[1] = 1; srLightState.tint[2] = 1; }
    srLightState.emissive[0] = emR; srLightState.emissive[1] = emG; srLightState.emissive[2] = emB;
    const tx = pose7[4], ty = pose7[5], tz = pose7[6];
    if (eraId === '1000') {
      srLightState.keyPos[0] = tx - 5.5; srLightState.keyPos[1] = ty + 8.5; srLightState.keyPos[2] = tz + 6.5;
      srLightState.keyCol[0] = 2.65; srLightState.keyCol[1] = 2.40; srLightState.keyCol[2] = 2.00;
      srLightState.ambientSky[0] = 0.72; srLightState.ambientSky[1] = 0.78; srLightState.ambientSky[2] = 0.90;
      srLightState.ambientGround[0] = 0.42; srLightState.ambientGround[1] = 0.36; srLightState.ambientGround[2] = 0.28;
      srLightState.ambientStrength = 1.05;
    } else if (eraId === '600') {
      srLightState.keyPos[0] = tx - 4.0; srLightState.keyPos[1] = ty + 8.0; srLightState.keyPos[2] = tz + 5.8;
      srLightState.keyCol[0] = 2.10; srLightState.keyCol[1] = 2.18; srLightState.keyCol[2] = 2.35;
      srLightState.ambientSky[0] = 0.62; srLightState.ambientSky[1] = 0.68; srLightState.ambientSky[2] = 0.84;
      srLightState.ambientGround[0] = 0.30; srLightState.ambientGround[1] = 0.30; srLightState.ambientGround[2] = 0.36;
      srLightState.ambientStrength = 1.0;
    } else if (eraId === '1999') {
      srLightState.keyPos[0] = tx + 3.5; srLightState.keyPos[1] = ty + 7.5; srLightState.keyPos[2] = tz + 5.5;
      srLightState.keyCol[0] = 1.55; srLightState.keyCol[1] = 1.85; srLightState.keyCol[2] = 1.82;
      srLightState.ambientSky[0] = 0.36; srLightState.ambientSky[1] = 0.50; srLightState.ambientSky[2] = 0.54;
      srLightState.ambientGround[0] = 0.16; srLightState.ambientGround[1] = 0.22; srLightState.ambientGround[2] = 0.24;
      srLightState.ambientStrength = 0.68;
    } else {
      srLightState.keyPos[0] = tx - 4.5; srLightState.keyPos[1] = ty + 8.0; srLightState.keyPos[2] = tz + 6.0;
      srLightState.keyCol[0] = 2.30; srLightState.keyCol[1] = 2.08; srLightState.keyCol[2] = 2.55;
      srLightState.ambientSky[0] = 0.62; srLightState.ambientSky[1] = 0.58; srLightState.ambientSky[2] = 0.84;
      srLightState.ambientGround[0] = 0.30; srLightState.ambientGround[1] = 0.24; srLightState.ambientGround[2] = 0.38;
      srLightState.ambientStrength = 0.98;
    }
    srLightState.keyCol[0] *= (0.84 + eraLightCache.sunR * 0.22);
    srLightState.keyCol[1] *= (0.84 + eraLightCache.sunG * 0.22);
    srLightState.keyCol[2] *= (0.84 + eraLightCache.sunB * 0.22);
    srLightState.fillPos[0] = tx + 6.0; srLightState.fillPos[1] = ty + 5.0; srLightState.fillPos[2] = tz - 4.5;
    srLightState.fillCol[0] = 0.85 + theme.accent[0] * 0.25;
    srLightState.fillCol[1] = 0.95 + theme.accent[1] * 0.25;
    srLightState.fillCol[2] = 1.15 + theme.accent[2] * 0.25;
    srLightState.rimCol[0] = theme.accent[0] * 0.28;
    srLightState.rimCol[1] = theme.accent[1] * 0.28;
    srLightState.rimCol[2] = theme.accent[2] * 0.28;
    entry.draw(cam, pose7, scale3, srLightState);
    frameDrawCalls += entry.primCount;
    frameTris += entry.totalTris;
  }

  function scheduleBackgroundQueue(queue) {
    if (disposed || !queue.length) return;
    const task = queue.shift();
    streamTimer = setTimeout(async () => {
      if (disposed) return;
      try {
        if (task.kind === 'bg') await ensureEraBg(task.id);
        else if (task.kind === 'zone') await ensureZoneBg(task.id);
        else await ensureActor(task.id);
      } catch { /* non-fatal background load */ }
      scheduleBackgroundQueue(queue);
    }, 28);
  }

  // Instant-Boot Progressive Streaming: boot zeal_plaza bg + primary visible cast first, then background slices!
  async function initAssets(onProgress = () => {}, opts = {}) {
    onProgress('Loading XL WASM32 SIMD128 Holostack…');
    try {
      xlRef = await loadHoloStackXl('./vaektor-xl-holostack.wasm');
      xlActive = Boolean(xlRef);
    } catch { xlActive = false; }

    // Non-blocking FX XL SIMD128 init (silent JS fallback if unavailable or slow)
    fxSim.initXl().catch(() => {});
    if (!motionTried) {
      motionTried = true;
      try {
        motionDirector.ensureBaked();
        motionReady = true;
      } catch {
        motionReady = false;
      }
    }

    const isBossBoot = opts.initialBattle === 'boss';
    const bootEra = (opts.initialEra && BG_URLS[opts.initialEra])
      ? opts.initialEra
      : (isBossBoot ? 'inf' : '1000');
    const bootZone = (opts.initialZone && ZONES[opts.initialZone])
      ? opts.initialZone
      : 'zeal_plaza';

    const bootActors = isBossBoot
      ? ['cael', 'lyra', 'vivi', 'lavos']
      : ['cael', 'lyra', 'vivi', 'melchior', 'mog'];
    if (opts.initialBattle && !isBossBoot && !bootActors.includes('magitek')) {
      bootActors.push('magitek');
    }

    onProgress(`Streaming ${isBossBoot ? bootEra : ZONES[bootZone].name} Scene…`);
    const zoneTask = ensureZoneBg(bootZone);
    const eraTask = ensureEraBg(bootEra);

    // Stream initial visible cast cleanly with progress messages
    const actorTasks = bootActors.map((id) => ensureActor(id));
    await Promise.all([zoneTask, eraTask]);
    for (let i = 0; i < bootActors.length; i++) {
      onProgress(`Rigging ${CHAR_DEF_MAP[bootActors[i]]?.name || bootActors[i]}…`);
      await actorTasks[i];
    }

    if (disposed) return;
    assetsReady = true;
    onProgress('READY');

    // Kick off all 7 CC-BY-4.0 SimReady GLB props concurrently (single shared shader program!)
    const bootPropIds = new Set((ZONES[bootZone]?.simreadyProps || []).map((p) => p.id));
    if (ZONES[bootZone]?.destructibles?.some((d) => d.kind === 'crate')) bootPropIds.add('crate_plywood');
    const prioritizedPropIds = [...bootPropIds];
    for (const def of SIMREADY_PROP_DEFS) {
      if (!bootPropIds.has(def.id)) prioritizedPropIds.push(def.id);
    }
    setTimeout(() => {
      if (disposed) return;
      for (const id of prioritizedPropIds) ensureSimReadyProp(id);
    }, 16);

    // Queue remaining scenes, era panoramas & RigMesh-3D cast in 28ms background slices
    const bgQueue = [];
    for (const zId of Object.keys(ZONES)) {
      if (!zoneBgTex[zId] && ZONES[zId].bgUrl) bgQueue.push({ kind: 'zone', id: zId });
    }
    for (const eraKey of Object.keys(BG_URLS)) {
      if (!bgTex[eraKey]) bgQueue.push({ kind: 'bg', id: eraKey });
    }
    for (const def of CHAR_DEFS) {
      if (!actors[def.id]) bgQueue.push({ kind: 'actor', id: def.id });
    }
    scheduleBackgroundQueue(bgQueue);
  }

  function resize(w, h, dpr = 1) {
    lastCssW = Math.max(2, w);
    lastCssH = Math.max(2, h);
    const cappedDpr = Math.min(dpr || 1, qCfg.dprCap);
    currentDpr = cappedDpr;
    width = Math.max(2, Math.floor(lastCssW * cappedDpr));
    height = Math.max(2, Math.floor(lastCssH * cappedDpr));
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
  }

  function setQuality(tier) {
    const k = QUALITY_TIERS[tier] ? tier : 'high';
    const nextCfg = QUALITY_TIERS[k];
    if (k === qualityKey) return qualityKey;
    const prevSamples = qCfg.samples;
    qualityKey = k;
    qCfg = nextCfg;
    if (prevSamples !== nextCfg.samples) {
      post.dispose();
      post = createPostFX(gl, {
        samples: nextCfg.samples,
        depthEffects: true,
        threshold: 1.08,
        knee: 0.36,
        bloomTight: nextCfg.bloomTight,
        bloomWide: nextCfg.bloomWide,
        exposure: 1.05,
      });
    }
    const devDpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    resize(lastCssW, lastCssH, Math.min(devDpr, nextCfg.dprCap));
    return qualityKey;
  }

  function getQuality() { return qualityKey; }

  function getPerfStats() {
    return {
      fps: Math.round(fpsSmooth * 10) / 10,
      frameMs: Math.round(frameMsSmooth * 10) / 10,
      drawCalls: frameDrawCalls,
      tris: frameTris,
      dpr: Math.round(currentDpr * 100) / 100,
      quality: qualityKey,
      actorsLoaded: Object.keys(actors).length,
      actorsTotal: CHAR_DEFS.length,
      simreadyLoaded: Object.keys(simreadyMeshes).length,
      simreadyTotal: SIMREADY_PROP_DEFS.length,
      workerActive: Boolean(rigWorkerActive && rigWorkers.some((w) => !w.dead)),
      actorsRigMsAvg: rigCount > 0 ? Math.round((rigTotalMs / rigCount) * 10) / 10 : 0,
    };
  }

  function getAnimState(slotKey, nBones) {
    let st = actorAnimStates.get(slotKey);
    if (!st || st.blendTwists.length !== nBones * 6) {
      st = {
        blendTwists: new Float64Array(nBones * 6),
        tmpIdleTwists: new Float64Array(nBones * 6),
        tmpWalkTwists: new Float64Array(nBones * 6),
        tmpIdleScratch: { twists: new Float64Array(nBones * 6), bonePositions: new Float32Array(nBones * 3) },
        tmpWalkScratch: { twists: new Float64Array(nBones * 6), bonePositions: new Float32Array(nBones * 3) },
        initialized: false,
        walkPhase: 0,
        moveWeight: 0,
        sprintWeight: 0,
        twoHandWeight: 0,
        turnBank: 0,
        prevX: 0,
        prevZ: 0,
        prevYaw: 0,
        lastT: 0,
        springState: {
          headPitch: 0, headPitchV: 0, headRoll: 0, headRollV: 0,
          capePitch: 0, capePitchV: 0, capeRoll: 0, capeRollV: 0,
          wingLag: 0, wingLagV: 0,
        },
      };
      actorAnimStates.set(slotKey, st);
    }
    return st;
  }

  // Hyper-realistic per-instance pose evaluator:
  //   - Smooth SE(3) crossfade blending (idle <-> walk <-> sprint <-> combat)
  //   - Ground-velocity-coupled walk cadence (zero foot-sliding)
  //   - Analytical 2-bone Arm IK for coherent 2-Handed (2H) & 1-Handed (1H) weapon grips
  //   - Stance-foot floor grounding (zero floating/sinking mid-stride)
  function sampleHeroicPose(entry, actorId, clip, t, animCtx = null) {
    const ov = entry.poseOv;
    const n = entry.rig.boneCount;
    const slotKey = animCtx?.slotKey || actorId;
    const st = getAnimState(slotKey, n);
    const sway = Math.sin(t * 1.45 + actorId.charCodeAt(0) * 0.7);
    const breath = Math.sin(t * 2.2 + actorId.charCodeAt(0));
    const isBattleMode = Boolean(animCtx?.isBattle);
    const isTitleMode = Boolean(animCtx?.isTitle);
    const isSprinting = Boolean(animCtx?.isSprinting);
    const atkAnim = animCtx?.atkAnim || 0;
    const wx = animCtx?.x ?? 0;
    const wz = animCtx?.z ?? 0;
    const wyaw = animCtx?.yaw ?? 0;

    let dt = 0.016;
    let ds = 0;
    let dYaw = 0;
    if (!st.initialized) {
      st.initialized = true;
      st.prevX = wx; st.prevZ = wz; st.prevYaw = wyaw; st.lastT = t;
      st.moveWeight = clip === 'walk' ? 1.0 : 0.0;
      st.sprintWeight = isSprinting ? 1.0 : 0.0;
      if (actorId === 'cael' || actorId === 'vivi') st.twoHandWeight = isBattleMode ? 1.0 : 0.0;
      else if (actorId === 'lyra') st.twoHandWeight = (isBattleMode || isTitleMode || clip !== 'walk') ? 1.0 : 0.0;
    } else {
      dt = clamp(t - st.lastT, 0.001, 0.06);
      ds = Math.hypot(wx - st.prevX, wz - st.prevZ);
      if (ds > 3.0) {
        ds = 0;
        dYaw = 0;
      } else {
        dYaw = wyaw - st.prevYaw;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      }
      st.prevX = wx; st.prevZ = wz; st.prevYaw = wyaw; st.lastT = t;
    }

    // Velocity-coupled walk cycle cadence (matches stride length 1:1 to eliminate foot-sliding)
    const strideLen = Math.max(0.65, entry.def.targetH * 0.88);
    if (clip === 'walk') {
      const speedMul = ds > 0.0005 ? clamp((ds / strideLen) * 1.05, 0.02, 0.25) : (dt * (isSprinting ? 1.38 : 1.0));
      st.walkPhase += speedMul;
    } else {
      st.walkPhase += dt * 0.25;
    }

    // Smooth state weight ramps
    const rampMove = 1 - Math.exp(-dt * 11.0);
    st.moveWeight += ((clip === 'walk' ? 1.0 : 0.0) - st.moveWeight) * rampMove;
    st.sprintWeight += ((isSprinting && clip === 'walk' ? 1.0 : 0.0) - st.sprintWeight) * (1 - Math.exp(-dt * 9.0));
    const targetBank = clamp(-(dYaw / Math.max(0.008, dt)) * 0.032, -0.18, 0.18) * st.moveWeight;
    st.turnBank += (targetBank - st.turnBank) * (1 - Math.exp(-dt * 10.0));

    let target2H = 0.0;
    if (actorId === 'cael' || actorId === 'vivi') target2H = isBattleMode ? 1.0 : 0.0;
    else if (actorId === 'lyra') target2H = (isBattleMode || isTitleMode || st.moveWeight < 0.35) ? 1.0 : 0.0;
    st.twoHandWeight += (target2H - st.twoHandWeight) * (1 - Math.exp(-dt * (isBattleMode ? 14.0 : 9.0)));

    // Build target twists smoothly by blending idle & walk (or combat during active strike)
    const isAttacking = clip === 'combat' || atkAnim > 0.02;
    const tw = entry.scratch.twists;
    if (isAttacking && actorId !== 'cael' && actorId !== 'lyra' && actorId !== 'vivi') {
      ov.headYaw = 0; ov.torsoTwist = 0; ov.rArmRaise = 0; ov.lArmRaise = 0; ov.legStride = 0;
      sampleArticulatedPose(entry.rig, 'combat', t, ov, entry.scratch);
    } else if (st.moveWeight > 0.01 && st.moveWeight < 0.99 && entry.def.skeletonType === 'humanoid') {
      ov.headYaw = actorId === 'cael' ? -0.05 + sway * 0.03 : sway * 0.04;
      ov.torsoTwist = actorId === 'cael' ? 0.10 : (actorId === 'lyra' ? -0.06 : 0.04);
      ov.rArmRaise = 0; ov.lArmRaise = 0; ov.legStride = 0;
      sampleArticulatedPose(entry.rig, 'idle', t, ov, st.tmpIdleScratch);
      ov.headYaw = 0; ov.torsoTwist = 0;
      sampleArticulatedPose(entry.rig, 'walk', st.walkPhase, ov, st.tmpWalkScratch);
      const iw = 1.0 - st.moveWeight;
      const itw = st.tmpIdleScratch.twists;
      const wtw = st.tmpWalkScratch.twists;
      for (let i = 0; i < n * 6; i++) tw[i] = itw[i] * iw + wtw[i] * st.moveWeight;
    } else if (st.moveWeight >= 0.5) {
      ov.headYaw = 0; ov.torsoTwist = 0; ov.rArmRaise = 0; ov.lArmRaise = 0; ov.legStride = 0;
      sampleArticulatedPose(entry.rig, 'walk', st.walkPhase, ov, entry.scratch);
    } else {
      if (actorId === 'cael') { ov.headYaw = -0.05 + sway * 0.03; ov.torsoTwist = 0.10; ov.legStride = 0.08; }
      else if (actorId === 'lyra') { ov.headYaw = 0.06 + sway * 0.04; ov.torsoTwist = -0.06; ov.legStride = -0.04; }
      else if (actorId === 'vivi') { ov.headYaw = -0.08 + Math.sin(t * 1.9) * 0.06; ov.torsoTwist = 0.05; ov.legStride = 0.06; }
      else if (actorId === 'garnet') { ov.headYaw = 0.05 + sway * 0.04; ov.torsoTwist = -0.08; ov.legStride = 0.12; }
      else { ov.headYaw = Math.sin(t * 1.1) * 0.08; ov.torsoTwist = 0; ov.legStride = 0.04; }
      ov.rArmRaise = 0; ov.lArmRaise = 0;
      sampleArticulatedPose(entry.rig, 'idle', t, ov, entry.scratch);
    }

    // Subtle per-actor idle & locomotion nuance
    if (st.moveWeight < 0.5 && !isAttacking) {
      if (actorId === 'cael') {
        addBoneRot(tw, 6, -0.10 + breath * 0.02, 0, -0.04, n);
        addBoneRot(tw, 7, -0.26 - breath * 0.02, 0, 0, n);
        addBoneRot(tw, 10, -0.20, -0.04, -0.08, n);
        addBoneRot(tw, 11, -0.34 + breath * 0.02, 0, 0, n);
      } else if (actorId === 'garnet') {
        addBoneTrans(tw, 0, 0, -0.018, 0, n);
        addBoneRot(tw, 1, 0.05, 0, 0, n);
        addBoneRot(tw, 6, -0.24, 0, -0.04, n);
        addBoneRot(tw, 7, -0.46, 0, 0, n);
        addBoneRot(tw, 10, -0.22, 0, 0.04, n);
        addBoneRot(tw, 11, -0.42, 0, 0, n);
        addBoneRot(tw, 14, 0.12, 0, 0, n);
        addBoneRot(tw, 17, 0.10, 0, 0, n);
      } else if (actorId === 'mog') {
        addBoneTrans(tw, 0, 0, Math.abs(Math.sin(t * 3.1)) * 0.032, 0, n);
        addBoneRot(tw, 6, -0.20, 0, -0.10 + Math.sin(t * 3.1) * 0.08, n);
        addBoneRot(tw, 10, -0.20, 0, 0.10 - Math.sin(t * 3.1) * 0.08, n);
      } else if (actorId === 'wraith') {
        addBoneTrans(tw, 0, 0, Math.sin(t * 1.9) * 0.055, 0, n);
        addBoneRot(tw, 1, 0.05, 0, Math.sin(t * 1.3) * 0.04, n);
      }
    }

    // Moderate skirt/robe stride + sprint athletic lean + turn-banking
    if (st.moveWeight > 0.05) {
      if (actorId === 'lyra' || actorId === 'vivi') {
        const dScale = 1.0 - st.moveWeight * 0.36;
        tw[13 * 6 + 3] *= dScale;
        tw[16 * 6 + 3] *= dScale;
        tw[14 * 6 + 3] *= (1.0 - st.moveWeight * 0.24);
        tw[17 * 6 + 3] *= (1.0 - st.moveWeight * 0.24);
      }
      if (st.sprintWeight > 0.02) {
        const sw = st.sprintWeight;
        addBoneRot(tw, 1, 0.16 * sw, 0, 0, n);
        addBoneRot(tw, 2, 0.12 * sw, 0, 0, n);
        addBoneRot(tw, 3, -0.10 * sw, 0, 0, n);
        addBoneRot(tw, 4, -0.14 * sw, 0, 0, n);
        addBoneRot(tw, 7, -0.34 * sw, 0, 0, n);
        addBoneRot(tw, 11, -0.34 * sw, 0, 0, n);
        addBoneRot(tw, 14, 0.18 * sw, 0, 0, n);
        addBoneRot(tw, 17, 0.18 * sw, 0, 0, n);
      }
      if (Math.abs(st.turnBank) > 0.002) {
        addBoneRot(tw, 0, 0, 0, st.turnBank, n);
        addBoneRot(tw, 1, 0, 0, st.turnBank * 0.65, n);
      }
    }

    // Garnet agile dual-dagger cross-slash in battle
    if (actorId === 'garnet' && atkAnim > 0.02) {
      const p = 1.0 - clamp(atkAnim / 0.68, 0, 1);
      const sw = Math.sin(p * Math.PI);
      addBoneRot(tw, 1, 0.14 * sw, Math.sin(p * Math.PI * 2) * 0.35, 0, n);
      addBoneRot(tw, 10, -1.25 * sw, -0.25 * sw, 0.45 * sw, n);
      addBoneRot(tw, 11, -0.35 * sw, 0, 0, n);
      addBoneRot(tw, 6, -0.95 * sw, 0.25 * sw, -0.42 * sw, n);
      addBoneRot(tw, 7, -0.40 * sw, 0, 0, n);
    }

    // Winged bosses/summons undulating 26-bone flap
    if (entry.def.skeletonType === 'winged' && n >= 26) {
      const speed = actorId === 'bahamut' ? 2.4 : 1.55;
      const amp = actorId === 'bahamut' ? 0.28 : 0.20;
      const wPh = t * speed;
      const w0 = Math.sin(wPh), w1 = Math.sin(wPh - 0.65), w2 = Math.sin(wPh - 1.25);
      const sweep = Math.cos(wPh) * 0.11;
      addBoneRot(tw, 20, 0, -0.06 + sweep, 0.08 + w0 * amp, n);
      addBoneRot(tw, 21, 0, sweep * 0.7, w1 * amp * 0.85, n);
      addBoneRot(tw, 22, 0, sweep * 0.45, w2 * amp * 1.05, n);
      addBoneRot(tw, 23, 0, 0.06 - sweep, -0.08 - w0 * amp, n);
      addBoneRot(tw, 24, 0, -sweep * 0.7, -w1 * amp * 0.85, n);
      addBoneRot(tw, 25, 0, -sweep * 0.45, -w2 * amp * 1.05, n);
    }

    // Certified 51->20 Human Motion Director layer (strictly humanoid, non-attacking, non-wraith)
    if (entry.def.skeletonType === 'humanoid' && !isAttacking && actorId !== 'wraith') {
      if (!motionTried) {
        motionTried = true;
        try {
          motionDirector.ensureBaked();
          motionReady = true;
        } catch {
          motionReady = false;
        }
      }
      if (motionReady) {
        const skipArms = st.twoHandWeight > 0.25;
        motionOpts.skipRightArm = skipArms;
        motionOpts.skipLeftArm = skipArms;
        motionOpts.blendMode = 'add';
        motionOpts.rootOffsetOut = null;
        motionOpts.loop = true;

        if (st.moveWeight > 0.08) {
          motionOpts.upperWeight = 0.45;
          motionOpts.lowerWeight = 0.50;
          motionOpts.applyBreath = false;
          const sprFrac = clamp(st.sprintWeight, 0.0, 1.0);
          const walkW = 0.38 * st.moveWeight * (1.0 - sprFrac);
          const sprW = 0.38 * st.moveWeight * sprFrac;
          if (walkW > 0.005) {
            motionDirector.sampleClipTwistsInto('walk', st.walkPhase * 0.90, tw, walkW, motionOpts);
          }
          if (sprW > 0.005) {
            motionDirector.sampleClipTwistsInto('sprint', st.walkPhase * 0.5333, tw, sprW, motionOpts);
          }
        } else if (animCtx?.isVictory && !animCtx?.isEnemy) {
          motionOpts.upperWeight = 0.72;
          motionOpts.lowerWeight = 0.35;
          motionOpts.applyBreath = false;
          motionDirector.sampleClipTwistsInto('victory_flourish', t, tw, 0.55, motionOpts);
        } else if (animCtx?.isBattle && st.moveWeight < 0.2) {
          motionOpts.upperWeight = 0.55;
          motionOpts.lowerWeight = 0.45;
          motionOpts.applyBreath = false;
          motionDirector.sampleClipTwistsInto('guard_ready', t, tw, 0.30, motionOpts);
        } else if ((animCtx?.dialogueActive || animCtx?.dialogueGesture?.active) && st.moveWeight < 0.2 && !animCtx?.isEnemy) {
          const mood = animCtx.dialogueMood || animCtx.dialogueGesture?.mood || 'explain';
          motionOpts.upperWeight = 0.85;
          motionOpts.lowerWeight = 0.35;
          motionOpts.applyBreath = true;
          motionOpts.breathPhase = t;
          motionDirector.sampleClipTwistsInto(mood === 'warm' ? 'campfire_warm' : 'dialogue_expressive', t, tw, 0.55, motionOpts);
        }
      }
    }

    // Temporal SE(3) twist damping for buttery transitions
    const dampRate = isAttacking ? 22.0 : 12.0;
    const alpha = 1 - Math.exp(-dt * dampRate);
    const bt = st.blendTwists;
    for (let i = 0; i < n * 6; i++) bt[i] += (tw[i] - bt[i]) * alpha;

    // Analytical 2-Bone Arm IK for coherent 2-Handed (2H) weapon grips!
    if (st.twoHandWeight > 0.02 && n >= 13 && entry.rig.skeleton) {
      const bwp = entry.rig.skeleton.bindWorldPoses;
      const chestY = bwp[2 * 7 + 5];
      const shW = Math.max(0.14, Math.abs(bwp[6 * 7 + 4] - bwp[10 * 7 + 4]) * 0.5);
      const L1 = Math.hypot(
        entry.rig.skeleton.restPoses[7 * 7 + 4],
        entry.rig.skeleton.restPoses[7 * 7 + 5],
        entry.rig.skeleton.restPoses[7 * 7 + 6],
      );
      const L2 = Math.hypot(
        entry.rig.skeleton.restPoses[8 * 7 + 4],
        entry.rig.skeleton.restPoses[8 * 7 + 5],
        entry.rig.skeleton.restPoses[8 * 7 + 6],
      );
      const reach = Math.max(0.28, (L1 + L2) * 0.86);
      const bob = breath * 0.014;
      if (actorId === 'cael') {
        if (atkAnim > 0.02) {
          // Full 3-phase 2H Gunblade overhead -> diagonal Renzokuken slash!
          const p = 1.0 - clamp(atkAnim / 0.72, 0, 1);
          let rx, ry, rz, lx, ly, lz;
          if (p < 0.34) {
            const k = p / 0.34, e = k * k * (3 - 2 * k);
            rx = -shW * 0.55 - e * 0.10; ry = chestY + 0.04 + e * 0.34; rz = reach * (0.48 - e * 0.14);
            lx = -shW * 0.18 - e * 0.24; ly = chestY - 0.06 + e * 0.30; lz = reach * (0.36 - e * 0.12);
          } else if (p < 0.62) {
            const k = (p - 0.34) / 0.28, e = 1 - Math.pow(1 - k, 3);
            rx = -shW * 0.65 + e * shW * 1.45; ry = chestY + 0.38 - e * 0.48; rz = reach * (0.34 + e * 0.38);
            lx = -shW * 0.42 + e * shW * 1.02; ly = chestY + 0.24 - e * 0.46; lz = reach * (0.24 + e * 0.36);
          } else {
            const k = (p - 0.62) / 0.38, e = k * k * (3 - 2 * k);
            rx = shW * 0.80 * (1 - e) - shW * 0.55 * e; ry = (chestY - 0.10) * (1 - e) + (chestY + 0.04) * e; rz = reach * (0.72 * (1 - e) + 0.52 * e);
            lx = shW * 0.60 * (1 - e) + shW * 0.08 * e; ly = (chestY - 0.22) * (1 - e) + (chestY - 0.08) * e; lz = reach * (0.60 * (1 - e) + 0.38 * e);
          }
          ikTargetR[0] = rx; ikTargetR[1] = ry; ikTargetR[2] = rz;
          ikTargetL[0] = lx; ikTargetL[1] = ly; ikTargetL[2] = lz;
        } else {
          // Iconic 2H diagonal Gunblade guard across torso
          ikTargetR[0] = -shW * 0.52; ikTargetR[1] = chestY + 0.04 + bob; ikTargetR[2] = reach * 0.52;
          ikTargetL[0] = shW * 0.08; ikTargetL[1] = chestY - 0.09 + bob; ikTargetL[2] = reach * 0.38;
        }
        solveTwoBoneArmIK(entry.rig, bt, entry.evalScratch, 'right', ikTargetR, ikPoleR, st.twoHandWeight);
        solveTwoBoneArmIK(entry.rig, bt, entry.evalScratch, 'left', ikTargetL, ikPoleL, st.twoHandWeight);
      } else if (actorId === 'lyra') {
        const inv = atkAnim > 0.02 ? Math.sin((1.0 - clamp(atkAnim / 0.72, 0, 1)) * Math.PI) : 0.0;
        // Graceful 2H diagonal Summoner Staff hold (lifts overhead during invocation!)
        ikTargetR[0] = -shW * 0.30; ikTargetR[1] = chestY + 0.08 + inv * 0.28 + bob; ikTargetR[2] = reach * (0.46 + inv * 0.14);
        ikTargetL[0] = shW * 0.34; ikTargetL[1] = chestY - 0.20 + inv * 0.22 + bob; ikTargetL[2] = reach * (0.40 + inv * 0.10);
        solveTwoBoneArmIK(entry.rig, bt, entry.evalScratch, 'right', ikTargetR, ikPoleR, st.twoHandWeight);
        solveTwoBoneArmIK(entry.rig, bt, entry.evalScratch, 'left', ikTargetL, ikPoleL, st.twoHandWeight);
      } else if (actorId === 'vivi') {
        const cast = atkAnim > 0.02 ? Math.sin((1.0 - clamp(atkAnim / 0.72, 0, 1)) * Math.PI) : 0.0;
        // 2H arcane channeling rod clasped forward
        ikTargetR[0] = -shW * 0.22; ikTargetR[1] = chestY + 0.04 + cast * 0.16 + bob; ikTargetR[2] = reach * (0.50 + cast * 0.28);
        ikTargetL[0] = shW * 0.24; ikTargetL[1] = chestY - 0.16 + cast * 0.12 + bob; ikTargetL[2] = reach * (0.44 + cast * 0.22);
        solveTwoBoneArmIK(entry.rig, bt, entry.evalScratch, 'right', ikTargetR, ikPoleR, st.twoHandWeight);
        solveTwoBoneArmIK(entry.rig, bt, entry.evalScratch, 'left', ikTargetL, ikPoleL, st.twoHandWeight);
      }
    }

    // Stance-foot grounding keeps the lowest planted foot firmly on the floor across every stride!
    if (entry.def.skeletonType === 'humanoid' && actorId !== 'wraith') {
      groundRigStanceFoot(entry.rig, bt, entry.evalScratch);
      // Slope / terrain / arched-bridge foot-adaptation IK (Pillar 05)
      if (animCtx && typeof animCtx.leftH === 'number' && typeof animCtx.rightH === 'number' && typeof animCtx.centerH === 'number') {
        solveFootSlopeIK(entry.rig, bt, entry.evalScratch, animCtx.leftH, animCtx.rightH, animCtx.centerH);
      }
    }

    // Spring-bone secondary motion (Pillar 05: delayed hair/cape/wing sway from velocity & turn rate!)
    if (st.springState) {
      const vx = dt > 0.001 ? ((wx - st.prevX) / dt) : 0;
      const vz = dt > 0.001 ? ((wz - st.prevZ) / dt) : 0;
      const yr = dt > 0.001 ? (dYaw / dt) : 0;
      const sp = stepSpringBones(st.springState, isSprinting ? 4.5 : (clip === 'walk' ? 2.2 : 0.2), isSprinting ? 4.5 : 0.0, yr, dt, {
        windX: Math.sin(t * 1.15) * 0.45,
        windZ: Math.cos(t * 0.92) * 0.35,
      });
      if (entry.def.skeletonType === 'humanoid') {
        addBoneRot(bt, 1, sp.capePitch * 0.22, 0, sp.capeRoll * 0.22, n);
        addBoneRot(bt, 2, sp.capePitch * 0.35, 0, sp.capeRoll * 0.30, n);
        addBoneRot(bt, 3, sp.headPitch * 0.45, 0, sp.headRoll * 0.50, n);
      } else if (entry.def.skeletonType === 'winged' && n >= 26) {
        addBoneRot(bt, 22, 0, 0, sp.wingLag * 0.65, n);
        addBoneRot(bt, 25, 0, 0, -sp.wingLag * 0.65, n);
      }
    }

    const ev = evaluateRig(entry.rig.skeleton, bt, entry.evalScratch);
    const bp = entry.scratch.bonePositions;
    const wp = ev.worldPoses;
    for (let i = 0; i < n; i++) {
      bp[i * 3] = wp[i * 7 + 4];
      bp[i * 3 + 1] = wp[i * 7 + 5];
      bp[i * 3 + 2] = wp[i * 7 + 6];
    }
    return { skinDualQuats: ev.skinDualQuats, bonePositions: bp, twoHandWeight: st.twoHandWeight };
  }

  function boneWorldPosInto(bonePositions, boneIdx, wx, wy, wz, yaw, scale, out) {
    if (!bonePositions || boneIdx * 3 + 2 >= bonePositions.length) {
      out[0] = wx; out[1] = wy + 1.15; out[2] = wz; return out;
    }
    rotYVecInto(
      bonePositions[boneIdx * 3] * scale,
      bonePositions[boneIdx * 3 + 1] * scale,
      bonePositions[boneIdx * 3 + 2] * scale,
      yaw,
      out,
    );
    out[0] += wx; out[1] += wy; out[2] += wz;
    return out;
  }

  function modelMatrixPosYawScaleInto(x, y, z, yaw, sx, sy, out) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    out[0] = c * sx; out[1] = 0; out[2] = -s * sx; out[3] = 0;
    out[4] = 0; out[5] = sy; out[6] = 0; out[7] = 0;
    out[8] = s; out[9] = 0; out[10] = c; out[11] = 0;
    out[12] = x; out[13] = y; out[14] = z; out[15] = 1;
    return out;
  }

  function updateCamFromSim(sim) {
    const t = sim.state.time;
    const shake = sim.state.traumaShake || 0;
    const sx = shake * shake * 0.16 * Math.sin(t * 53.0);
    const sy = shake * shake * 0.16 * Math.cos(t * 47.0);
    const summonOn = (sim.state.summonTimer || 0) > 0;
    const isSkyMap = sim.state.mode === 'sky_map';
    const isBattle = sim.state.mode === 'battle' || sim.state.mode === 'victory';
    const isTitle = sim.state.mode === 'title';
    const isExplore = !isBattle && !isTitle && !isSkyMap;
    const zone = isExplore ? getActiveZone(sim) : null;
    const fixedCam = zone && zone.fixedCamera ? zone.fixedCamera : null;
    let fovDeg = 44;

    if (cameraMode === 'orbit') {
      if (isSkyMap) {
        const shipX = Number.isFinite(sim.state.shipX) ? sim.state.shipX : 0;
        const shipZ = Number.isFinite(sim.state.shipZ) ? sim.state.shipZ : 0;
        tmpTarget[0] = shipX; tmpTarget[1] = 0.8; tmpTarget[2] = shipZ;
        fovDeg = 48;
      } else if (isTitle) {
        tmpTarget[0] = 0; tmpTarget[1] = 1.35; tmpTarget[2] = 0.8;
      } else if (isBattle) {
        tmpTarget[0] = 0; tmpTarget[1] = summonOn ? 2.15 : 1.55; tmpTarget[2] = -1.2;
      } else if (fixedCam) {
        tmpTarget[0] = fixedCam.target[0]; tmpTarget[1] = fixedCam.target[1]; tmpTarget[2] = fixedCam.target[2];
        fovDeg = fixedCam.fov || 44;
      } else {
        tmpTarget[0] = sim.state.playerX * 0.72; tmpTarget[1] = 1.25; tmpTarget[2] = sim.state.playerZ - 0.8;
      }
      const cp = Math.cos(orbit.pitch);
      tmpEye[0] = tmpTarget[0] + Math.sin(orbit.yaw) * cp * orbit.dist;
      tmpEye[1] = Math.max(0.45, tmpTarget[1] + Math.sin(orbit.pitch) * orbit.dist);
      tmpEye[2] = tmpTarget[2] + Math.cos(orbit.yaw) * cp * orbit.dist;
    } else if (isSkyMap) {
      const shipX = Number.isFinite(sim.state.shipX) ? sim.state.shipX : 0;
      const shipZ = Number.isFinite(sim.state.shipZ) ? sim.state.shipZ : 0;
      const shipYaw = Number.isFinite(sim.state.shipYaw) ? sim.state.shipYaw : 0;
      const isFoot = sim.state.worldTravelMode === 'foot';
      const alt = Number.isFinite(sim.state.shipAlt) ? sim.state.shipAlt : (isFoot ? sampleWorldHeight(shipX, shipZ) : 5.2);
      const fx = Math.sin(shipYaw), fz = Math.cos(shipYaw);
      const chaseD = (isFoot ? 11.5 : (sim.state.sprinting ? 23.0 : 19.5)) * userZoom;
      const chaseH = (isFoot ? 6.2 : 12.2) * (0.65 + 0.35 * userZoom);
      tmpEye[0] = shipX - fx * chaseD;
      tmpEye[1] = Math.max(alt + chaseH, sampleWorldHeight(tmpEye[0], tmpEye[2]) + 3.0);
      tmpEye[2] = shipZ - fz * chaseD;
      tmpTarget[0] = shipX + fx * (isFoot ? 2.5 : 8.5);
      tmpTarget[1] = alt + (isFoot ? 1.4 : 0.8);
      tmpTarget[2] = shipZ + fz * (isFoot ? 2.5 : 8.5);
      fovDeg = isFoot ? 46 : (sim.state.sprinting ? 56 : 50);
    } else if (sim.state.replaying && sim.state.cameraPose && sim.state.cameraPose.length >= 7) {
      const cp = sim.state.cameraPose;
      const qw = cp[0], qx = cp[1], qy = cp[2], qz = cp[3];
      const fx = -2 * (qx * qz + qw * qy);
      const fy = -2 * (qy * qz - qw * qx);
      const fz = -(1 - 2 * (qx * qx + qy * qy));
      tmpEye[0] = cp[4]; tmpEye[1] = Math.max(0.8, cp[5]); tmpEye[2] = cp[6];
      tmpTarget[0] = cp[4] + fx * 9.0; tmpTarget[1] = Math.max(0.5, cp[5] + fy * 9.0); tmpTarget[2] = cp[6] + fz * 9.0;
    } else if (isTitle) {
      camBattleActive = false;
      const isPortrait = lastCssH > 0 && (lastCssW / lastCssH) < 0.85;
      const sweep = Math.sin(t * 0.26);
      tmpEye[0] = sweep * (isPortrait ? 1.8 : 4.2);
      tmpEye[1] = (isPortrait ? 2.35 : 2.05) + Math.sin(t * 0.35) * 0.28;
      tmpEye[2] = (isPortrait ? 10.6 : 6.8) + Math.cos(t * 0.26) * (isPortrait ? 0.6 : 1.4);
      tmpTarget[0] = 0; tmpTarget[1] = isPortrait ? 1.55 : 1.42; tmpTarget[2] = -0.6;
      fovDeg = (isPortrait ? 52 : 42) + Math.sin(t * 0.3) * 2;
    } else if (isBattle) {
      if (summonOn) {
        const sp = 1.0 - clamp(sim.state.summonTimer / 3.2, 0, 1);
        tmpEye[0] = Math.sin(sp * Math.PI) * 1.45; tmpEye[1] = 2.15; tmpEye[2] = 10.6;
        tmpTarget[0] = 0; tmpTarget[1] = 2.45; tmpTarget[2] = -2.0;
        camBattleActive = false;
      } else {
        // Dynamic hero-turn + attack/trigger dolly-zoom battle camera
        const b = sim.state.battle;
        const activeId = b?.turnActor?.side === 'hero' ? b.turnActor.id : null;
        let goalX = 3.6, goalY = 2.25, goalZ = 7.2;
        if (activeId === 'cael') { goalX = -2.8; goalY = 2.05; goalZ = 6.9; }
        else if (activeId === 'lyra') { goalX = 3.5; goalY = 2.30; goalZ = 7.1; }
        else if (activeId === 'vivi') { goalX = 2.8; goalY = 1.90; goalZ = 6.7; }
        else if (activeId === 'garnet') { goalX = -2.4; goalY = 2.15; goalZ = 6.6; }
        let anyAtk = false;
        if (sim.state.heroes) {
          for (let i = 0; i < sim.state.heroes.length; i++) {
            if (sim.state.heroes[i].atkAnim > 0.05) { anyAtk = true; break; }
          }
        }
        const zoomIn = Boolean(b?.triggerWindow || anyAtk);
        if (zoomIn) { goalZ -= 1.45; fovDeg = 38; }
        if (!camBattleActive) {
          camBattleX = goalX; camBattleY = goalY; camBattleZ = goalZ;
          camBattleActive = true;
        } else {
          camBattleX += (goalX - camBattleX) * 0.10;
          camBattleY += (goalY - camBattleY) * 0.10;
          camBattleZ += (goalZ - camBattleZ) * 0.10;
        }
        tmpEye[0] = camBattleX + Math.sin(t * 0.28) * 0.22;
        tmpEye[1] = camBattleY;
        tmpEye[2] = camBattleZ;
        tmpTarget[0] = -0.2; tmpTarget[1] = 1.65; tmpTarget[2] = -1.2;
      }
    } else if (isExplore && sim.state.openingAssault?.active) {
      // Dramatic FFVII-style cold-open crane dive down behind the sprinting heroes!
      camBattleActive = false;
      const oa = sim.state.openingAssault;
      const u = clamp(oa.elapsed / Math.max(0.01, oa.duration), 0, 1);
      const ease = 1 - Math.pow(1 - u, 2.1);
      tmpEye[0] = 6.2 + (-2.2 - 6.2) * ease;
      tmpEye[1] = 10.2 + (2.7 - 10.2) * ease;
      tmpEye[2] = 22.0 + ((sim.state.playerZ + 5.8) - 22.0) * ease;
      tmpTarget[0] = 0; tmpTarget[1] = 1.55; tmpTarget[2] = 4.2;
      fovDeg = 54 - ease * 8;
    } else if (fixedCam) {
      camBattleActive = false;
      // Calibrated FFVII/VIII/IX/X fixed-camera pre-rendered scene view
      tmpEye[0] = fixedCam.eye[0]; tmpEye[1] = fixedCam.eye[1]; tmpEye[2] = fixedCam.eye[2];
      tmpTarget[0] = fixedCam.target[0]; tmpTarget[1] = fixedCam.target[1]; tmpTarget[2] = fixedCam.target[2];
      fovDeg = fixedCam.fov || 44;
    } else {
      camBattleActive = false;
      // Smooth 3rd-person follow camera across all 8 vast living 3D zones
      const zid = zone ? zone.id : '';
      if (zid !== camFollowZoneId) {
        camFollowZoneId = zid;
        camFollowX = sim.state.playerX;
        camFollowZ = sim.state.playerZ;
      } else {
        camFollowX += (sim.state.playerX - camFollowX) * 0.14;
        camFollowZ += (sim.state.playerZ - camFollowZ) * 0.14;
      }
      const isDeck = zid === 'epoch_deck';
      const spr = Boolean(sim.state.sprinting);
      tmpEye[0] = camFollowX * (isDeck ? 0.80 : 0.96);
      tmpEye[1] = ((isDeck ? 4.2 : 4.8) - (spr ? 0.35 : 0.0)) * (0.65 + 0.35 * userZoom);
      tmpEye[2] = camFollowZ + 9.4 * userZoom;
      tmpTarget[0] = camFollowX;
      tmpTarget[1] = 1.45;
      tmpTarget[2] = camFollowZ - 2.6;
      fovDeg = isDeck ? 48 : (spr ? 51 : 45);
    }

    cam.eye[0] = tmpEye[0] + sx; cam.eye[1] = tmpEye[1] + sy; cam.eye[2] = tmpEye[2];
    cam.target[0] = tmpTarget[0] + sx * 0.3; cam.target[1] = tmpTarget[1] + sy * 0.3; cam.target[2] = tmpTarget[2];

    const asp = width / Math.max(1, height);
    mat4LookAt(cam.eye, cam.target, [0, 1, 0], cam.view);
    mat4Perspective((fovDeg * Math.PI) / 180, asp, cam.near, isSkyMap ? 360.0 : cam.far, cam.proj);
    mat4Mul(cam.proj, cam.view, cam.viewProj);
    mat4Invert(cam.proj, cam.invProj);
    mat4Invert(cam.viewProj, cam.invViewProj);

    camRightBuf[0] = cam.view[0]; camRightBuf[1] = cam.view[4]; camRightBuf[2] = cam.view[8];
    camUpBuf[0] = cam.view[1]; camUpBuf[1] = cam.view[5]; camUpBuf[2] = cam.view[9];
  }

  function drawSaberQuad(p0x, p0y, p0z, p1x, p1y, p1z, p2x, p2y, p2z, p3x, p3y, p3z, color, coreColor, intensity, isTrail, time) {
    saberBuf[0] = p0x; saberBuf[1] = p0y; saberBuf[2] = p0z; saberBuf[3] = 0; saberBuf[4] = 0;
    saberBuf[5] = p1x; saberBuf[6] = p1y; saberBuf[7] = p1z; saberBuf[8] = 1; saberBuf[9] = 0;
    saberBuf[10] = p2x; saberBuf[11] = p2y; saberBuf[12] = p2z; saberBuf[13] = 1; saberBuf[14] = 1;
    saberBuf[15] = p0x; saberBuf[16] = p0y; saberBuf[17] = p0z; saberBuf[18] = 0; saberBuf[19] = 0;
    saberBuf[20] = p2x; saberBuf[21] = p2y; saberBuf[22] = p2z; saberBuf[23] = 1; saberBuf[24] = 1;
    saberBuf[25] = p3x; saberBuf[26] = p3y; saberBuf[27] = p3z; saberBuf[28] = 0; saberBuf[29] = 1;
    gl.useProgram(pSaber.prog);
    gl.bindVertexArray(saberVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, saberVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, saberBuf);
    gl.uniformMatrix4fv(pSaber.u.uViewProj, false, cam.viewProj);
    gl.uniform3fv(pSaber.u.uColor, color);
    gl.uniform3fv(pSaber.u.uCoreColor, coreColor);
    gl.uniform1f(pSaber.u.uIntensity, intensity);
    gl.uniform1f(pSaber.u.uIsTrail, isTrail ? 1.0 : 0.0);
    gl.uniform1f(pSaber.u.uTime, time);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false); gl.disable(gl.CULL_FACE);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    frameDrawCalls++; frameTris += 2;
    gl.enable(gl.CULL_FACE); gl.depthMask(true); gl.disable(gl.BLEND);
  }

  function drawSaberBlade(s, e, color, widthPx, intensity, time) {
    const ax = e[0] - s[0], ay = e[1] - s[1], az = e[2] - s[2];
    const ex = cam.eye[0] - (s[0] + e[0]) * 0.5;
    const ey = cam.eye[1] - (s[1] + e[1]) * 0.5;
    const ez = cam.eye[2] - (s[2] + e[2]) * 0.5;
    norm3Into(ay * ez - az * ey, az * ex - ax * ez, ax * ey - ay * ex, tmpSide);
    const hw = widthPx * 0.5;
    const sx = tmpSide[0] * hw, sy = tmpSide[1] * hw, sz = tmpSide[2] * hw;
    drawSaberQuad(
      s[0] - sx, s[1] - sy, s[2] - sz,
      s[0] + sx, s[1] + sy, s[2] + sz,
      e[0] + sx, e[1] + sy, e[2] + sz,
      e[0] - sx, e[1] - sy, e[2] - sz,
      color, bladeCoreColBuf, intensity, false, time,
    );
  }

  function drawLightCone(ax, ay, az, rTop, rBot, h, color, intensity, t) {
    tmpApex[0] = ax; tmpApex[1] = ay; tmpApex[2] = az;
    gl.useProgram(pCone.prog);
    gl.bindVertexArray(coneVao);
    gl.uniformMatrix4fv(pCone.u.uViewProj, false, cam.viewProj);
    gl.uniform3fv(pCone.u.uApex, tmpApex);
    gl.uniform1f(pCone.u.uRTop, rTop);
    gl.uniform1f(pCone.u.uRBot, rBot);
    gl.uniform1f(pCone.u.uHeight, h);
    gl.uniform3fv(pCone.u.uCamPos, cam.eye);
    gl.uniform3fv(pCone.u.uColor, color);
    gl.uniform1f(pCone.u.uIntensity, intensity);
    gl.uniform1f(pCone.u.uTime, t);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false); gl.disable(gl.CULL_FACE);
    gl.drawElements(gl.TRIANGLES, coneIdxCount, gl.UNSIGNED_SHORT, 0);
    frameDrawCalls++; frameTris += coneIdxCount / 3;
    gl.enable(gl.CULL_FACE); gl.depthMask(true); gl.disable(gl.BLEND);
  }

  function drawPortalDisc(x, y, z, yaw, radius, colorA, colorB, intensity, t) {
    gl.useProgram(pPortal.prog);
    gl.bindVertexArray(flareVao);
    gl.uniformMatrix4fv(pPortal.u.uViewProj, false, cam.viewProj);
    gl.uniformMatrix4fv(pPortal.u.uModel, false, modelMatrixPosYawScaleInto(x, y, z, yaw, radius, radius, portalMatBuf));
    gl.uniform1f(pPortal.u.uTime, t);
    gl.uniform3fv(pPortal.u.uColorA, colorA);
    gl.uniform3fv(pPortal.u.uColorB, colorB);
    gl.uniform1f(pPortal.u.uIntensity, intensity);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false); gl.disable(gl.CULL_FACE);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    frameDrawCalls++; frameTris += 2;
    gl.enable(gl.CULL_FACE); gl.depthMask(true); gl.disable(gl.BLEND);
  }

  function drawWeatherPass(t) {
    const modeIdx = WEATHER_MODES[weatherMode] || 0;
    if (modeIdx === 0) return;
    const count = modeIdx === 1
      ? (qualityKey === 'ultra' ? 420 : qualityKey === 'high' ? 280 : 160)
      : modeIdx === 5
      ? (qualityKey === 'ultra' ? 220 : qualityKey === 'high' ? 150 : 90)
      : (qualityKey === 'ultra' ? 220 : qualityKey === 'high' ? 150 : 85);
    gl.useProgram(pWeather.prog);
    gl.bindVertexArray(emptyVao);
    if (pWeather.u.uViewProj) gl.uniformMatrix4fv(pWeather.u.uViewProj, false, cam.viewProj);
    if (pWeather.u.uCamPos) gl.uniform3fv(pWeather.u.uCamPos, cam.eye);
    if (pWeather.u.uCamRight) gl.uniform3fv(pWeather.u.uCamRight, camRightBuf);
    if (pWeather.u.uCamUp) gl.uniform3fv(pWeather.u.uCamUp, camUpBuf);
    if (pWeather.u.uTime) gl.uniform1f(pWeather.u.uTime, t);
    if (pWeather.u.uMode) gl.uniform1i(pWeather.u.uMode, modeIdx);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false); gl.disable(gl.CULL_FACE);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
    frameDrawCalls++; frameTris += count * 2;
    gl.enable(gl.CULL_FACE); gl.depthMask(true); gl.disable(gl.BLEND);
  }

  function drawTransitionPass(t) {
    if (battleTransitionTimer <= 0.001) return;
    const prog = 1.0 - clamp(battleTransitionTimer / BATTLE_TRANSITION_DUR, 0, 1);
    gl.useProgram(pTransition.prog);
    gl.bindVertexArray(emptyVao);
    if (pTransition.u.uProgress) gl.uniform1f(pTransition.u.uProgress, prog);
    if (pTransition.u.uAspect) gl.uniform1f(pTransition.u.uAspect, width / Math.max(1, height));
    if (pTransition.u.uTime) gl.uniform1f(pTransition.u.uTime, t);
    if (pTransition.u.uColorA) gl.uniform3fv(pTransition.u.uColorA, COL_TRANS_A);
    if (pTransition.u.uColorB) gl.uniform3fv(pTransition.u.uColorB, COL_TRANS_B);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    frameDrawCalls++; frameTris += 1;
    gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.depthMask(true); gl.enable(gl.DEPTH_TEST);
  }

  function addLightning(ax, ay, az, bx, by, bz, seed, rgb, intensity, segs = 7, ampMul = 0.28) {
    if (intensity <= 0.02) return;
    let px = ax, py = ay, pz = az;
    for (let i = 1; i <= segs; i++) {
      const f = i / segs;
      const amp = (i < segs ? Math.sin(f * Math.PI) * ampMul : 0) * Math.max(0.35, intensity);
      const cx = ax + (bx - ax) * f + (hash01(seed + i * 7.1) - 0.5) * amp;
      const cy = ay + (by - ay) * f + (hash01(seed + i * 11.3) - 0.5) * amp;
      const cz = az + (bz - az) * f + (hash01(seed + i * 13.7) - 0.5) * amp;
      lines.seg(px, py, pz, cx, cy, cz, rgb[0], rgb[1], rgb[2], intensity * 0.95);
      px = cx; py = cy; pz = cz;
    }
  }

  function addShockRing(cx, cy, cz, radius, segs, rgb, alpha, yWave = 0, rot = 0) {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2 + rot;
      const a1 = ((i + 1) / segs) * Math.PI * 2 + rot;
      const w0 = yWave ? Math.sin(a0 * 6) * yWave : 0;
      const w1 = yWave ? Math.sin(a1 * 6) * yWave : 0;
      lines.seg(
        cx + Math.cos(a0) * radius, cy + w0, cz + Math.sin(a0) * radius,
        cx + Math.cos(a1) * radius, cy + w1, cz + Math.sin(a1) * radius,
        rgb[0], rgb[1], rgb[2], alpha,
      );
    }
  }

  function uploadStaticArchitecture(eraId, isExplore, gx, gz, theme) {
    const stoneRgb = eraId === 'inf' ? COL_COL_INF : eraId === '1999' ? COL_COL_1999 : COL_COL_LIGHT;
    let pilN = 0, baseN = 0, stepN = 0, capN = 0, plinN = 0, bowlN = 0;
    for (let i = 0; i < RING_COORDS.length; i++) {
      const [px, pz] = RING_COORDS[i];
      // Multi-tiered ornate fluted column + stepped base + capital + bronze brazier bowl
      packInst(basePlinthMesh, baseN++, 0, 0, 0, 1, px, 0.14, pz, 1.0, stoneRgb[0] * 0.94, stoneRgb[1] * 0.94, stoneRgb[2] * 0.94);
      packInst(stepBaseMesh, stepN++, 0, 0, 0, 1, px, 0.39, pz, 1.0, stoneRgb[0] * 1.02, stoneRgb[1] * 1.02, stoneRgb[2] * 1.02);
      packInst(pillarMesh, pilN++, 0, 0, 0, 1, px, 2.58, pz, 1.0, stoneRgb[0], stoneRgb[1], stoneRgb[2]);
      packInst(capitalRingMesh, capN++, 0, 0, 0, 1, px, 4.78, pz, 1.0, stoneRgb[0] * 1.04, stoneRgb[1] * 1.04, stoneRgb[2] * 1.04);
      packInst(plinthMesh, plinN++, 0, 0, 0, 1, px, 5.04, pz, 1.0, stoneRgb[0] * 0.96, stoneRgb[1] * 0.96, stoneRgb[2] * 0.96);
      packInst(brazierBowlMesh, bowlN++, 0, 0, 0, 1, px, 5.30, pz, 1.0, COL_BRONZE_BOWL[0], COL_BRONZE_BOWL[1], COL_BRONZE_BOWL[2]);
    }
    if (isExplore) {
      const gSide = 2.45;
      packInst(basePlinthMesh, baseN++, 0, 0, 0, 1, gx - gSide, 0.14, gz, 1.08, COL_GATE_PILLAR[0], COL_GATE_PILLAR[1], COL_GATE_PILLAR[2]);
      packInst(basePlinthMesh, baseN++, 0, 0, 0, 1, gx + gSide, 0.14, gz, 1.08, COL_GATE_PILLAR[0], COL_GATE_PILLAR[1], COL_GATE_PILLAR[2]);
      packInst(stepBaseMesh, stepN++, 0, 0, 0, 1, gx - gSide, 0.39, gz, 1.06, theme.accent[0] * 0.65, theme.accent[1] * 0.65, theme.accent[2] * 0.65);
      packInst(stepBaseMesh, stepN++, 0, 0, 0, 1, gx + gSide, 0.39, gz, 1.06, theme.accent[0] * 0.65, theme.accent[1] * 0.65, theme.accent[2] * 0.65);
      packInst(pillarMesh, pilN++, 0, 0, 0, 1, gx - gSide, 2.58, gz, 1.04, COL_GATE_PILLAR[0], COL_GATE_PILLAR[1], COL_GATE_PILLAR[2]);
      packInst(pillarMesh, pilN++, 0, 0, 0, 1, gx + gSide, 2.58, gz, 1.04, COL_GATE_PILLAR[0], COL_GATE_PILLAR[1], COL_GATE_PILLAR[2]);
      packInst(capitalRingMesh, capN++, 0, 0, 0, 1, gx - gSide, 4.78, gz, 1.04, theme.accent[0] * 0.68, theme.accent[1] * 0.68, theme.accent[2] * 0.68);
      packInst(capitalRingMesh, capN++, 0, 0, 0, 1, gx + gSide, 4.78, gz, 1.04, theme.accent[0] * 0.68, theme.accent[1] * 0.68, theme.accent[2] * 0.68);
      packInst(plinthMesh, plinN++, 0, 0, 0, 1, gx - gSide, 5.04, gz, 1.0, theme.accent[0] * 0.62, theme.accent[1] * 0.62, theme.accent[2] * 0.62);
      packInst(plinthMesh, plinN++, 0, 0, 0, 1, gx + gSide, 5.04, gz, 1.0, theme.accent[0] * 0.62, theme.accent[1] * 0.62, theme.accent[2] * 0.62);
    }
    basePlinthMesh.upload(baseN);
    stepBaseMesh.upload(stepN);
    pillarMesh.upload(pilN);
    capitalRingMesh.upload(capN);
    plinthMesh.upload(plinN);
    brazierBowlMesh.upload(bowlN);
    cachedBaseN = baseN; cachedStepN = stepN; cachedPilN = pilN; cachedCapN = capN; cachedPlinN = plinN; cachedBowlN = bowlN;
    uploadedArchKey = `${eraId}:${isExplore ? 1 : 0}`;
  }

  // Helper to draw any articulated GPU-DQS RigMesh-3D actor with calibrated warm-key / cool-sky PBR
  function drawActorEntry(entry, actorId, clip, animTime, wx, wy, wz, yaw, scaleMul, eraId, theme, summonOn, ruinTint = 0.0, isEnemy = false, animCtx = null) {
    if (!entry) return;
    const pose = sampleHeroicPose(entry, actorId, clip, animTime, animCtx);
    qWXYZFromYawInto(yaw, tmpQ);
    poseBuf7[0] = tmpQ[0]; poseBuf7[1] = tmpQ[1]; poseBuf7[2] = tmpQ[2]; poseBuf7[3] = tmpQ[3];
    poseBuf7[4] = wx; poseBuf7[5] = wy + entry.groundY * scaleMul; poseBuf7[6] = wz;

    keyPosBuf[0] = wx + (isEnemy ? 2.0 : -2.2);
    keyPosBuf[1] = isEnemy ? 4.4 : 3.8;
    keyPosBuf[2] = wz + 3.2;

    if (isEnemy) {
      keyColBuf[0] = 2.15 + ruinTint * 0.72;
      keyColBuf[1] = 1.92 - ruinTint * 0.45;
      keyColBuf[2] = 1.68 - ruinTint * 0.55;
      fillPosBuf[0] = wx - 2.6; fillPosBuf[1] = 2.8; fillPosBuf[2] = wz + 1.4;
      fillColBuf[0] = 0.72 + ruinTint * 0.50;
      fillColBuf[1] = 0.90 - ruinTint * 0.25;
      fillColBuf[2] = 1.18 - ruinTint * 0.45;
      drawStateOpts.ambientSky[0] = 0.54; drawStateOpts.ambientSky[1] = 0.56; drawStateOpts.ambientSky[2] = 0.78;
      drawStateOpts.ambientGround[0] = 0.28; drawStateOpts.ambientGround[1] = 0.24; drawStateOpts.ambientGround[2] = 0.34;
      drawStateOpts.ambientStrength = 0.78;
      drawStateOpts.normalScale = 0.42;
      drawStateOpts.wrapDiffuse = 0.28;
      drawStateOpts.albedoPreserve = 0.14;
      drawStateOpts.emissiveScale = 1.40;
    } else {
      if (eraId === '1000') {
        keyColBuf[0] = 2.02; keyColBuf[1] = 1.88; keyColBuf[2] = 1.66;
        drawStateOpts.ambientSky[0] = 0.60; drawStateOpts.ambientSky[1] = 0.68; drawStateOpts.ambientSky[2] = 0.80;
        drawStateOpts.ambientGround[0] = 0.36; drawStateOpts.ambientGround[1] = 0.31; drawStateOpts.ambientGround[2] = 0.25;
        drawStateOpts.ambientStrength = 0.82;
      } else if (eraId === 'inf') {
        keyColBuf[0] = 1.92; keyColBuf[1] = 1.76; keyColBuf[2] = 1.62;
        drawStateOpts.ambientSky[0] = 0.48; drawStateOpts.ambientSky[1] = 0.50; drawStateOpts.ambientSky[2] = 0.72;
        drawStateOpts.ambientGround[0] = 0.28; drawStateOpts.ambientGround[1] = 0.24; drawStateOpts.ambientGround[2] = 0.34;
        drawStateOpts.ambientStrength = 0.74;
      } else {
        keyColBuf[0] = 1.86; keyColBuf[1] = 1.78; keyColBuf[2] = 1.68;
        drawStateOpts.ambientSky[0] = 0.50; drawStateOpts.ambientSky[1] = 0.56; drawStateOpts.ambientSky[2] = 0.68;
        drawStateOpts.ambientGround[0] = 0.28; drawStateOpts.ambientGround[1] = 0.26; drawStateOpts.ambientGround[2] = 0.28;
        drawStateOpts.ambientStrength = 0.72;
      }
      fillPosBuf[0] = wx + 2.4; fillPosBuf[1] = 2.6; fillPosBuf[2] = wz - 1.8;
      fillColBuf[0] = 0.74 + theme.accent[0] * 0.16;
      fillColBuf[1] = 0.88 + theme.accent[1] * 0.16;
      fillColBuf[2] = 1.08 + theme.accent[2] * 0.16;
      drawStateOpts.normalScale = 0.18;
      drawStateOpts.wrapDiffuse = 0.44;
      drawStateOpts.albedoPreserve = 0.24;
      drawStateOpts.emissiveScale = 1.25;
    }

    // Subtle physical Kelvin era lighting harmony (never blows out or washes dark eras)
    keyColBuf[0] *= (0.86 + eraLightCache.sunR * 0.20);
    keyColBuf[1] *= (0.86 + eraLightCache.sunG * 0.20);
    keyColBuf[2] *= (0.86 + eraLightCache.sunB * 0.20);
    drawStateOpts.ambientSky[0] = drawStateOpts.ambientSky[0] * 0.84 + eraLightCache.skyR * 0.34;
    drawStateOpts.ambientSky[1] = drawStateOpts.ambientSky[1] * 0.84 + eraLightCache.skyG * 0.34;
    drawStateOpts.ambientSky[2] = drawStateOpts.ambientSky[2] * 0.84 + eraLightCache.skyB * 0.34;

    if (ruinTint > 0.2) { rimColBuf[0] = 1.0; rimColBuf[1] = 0.28; rimColBuf[2] = 0.14; }
    else if (summonOn && !isEnemy) { rimColBuf[0] = 0.34; rimColBuf[1] = 0.88; rimColBuf[2] = 1.0; }
    else { rimColBuf[0] = entry.def.rimCol[0]; rimColBuf[1] = entry.def.rimCol[1]; rimColBuf[2] = entry.def.rimCol[2]; }

    drawStateOpts.scale = entry.scale * scaleMul;
    drawStateOpts.sss = 0.0;
    drawStateOpts.sssCol = entry.def.sssCol;
    drawStateOpts.sheen = entry.def.sheen;
    if (qualityKey !== 'perf' && entry.rig) {
      if (!entry._localCapsules) {
        entry._localCapsules = fitRigCapsules(entry.rig, { maxCapsules: 8, radiusScale: 0.85 });
        entry._worldCaps = { count: entry._localCapsules.length, capA: new Float32Array(64), capB: new Float32Array(64) };
      }
      const lc = entry._localCapsules;
      const wc = entry._worldCaps;
      const scC = entry.scale * scaleMul;
      const cyC = Math.cos(yaw), syC = Math.sin(yaw);
      const rootY = wy + entry.groundY * scaleMul;
      for (let ci = 0; ci < lc.length; ci++) {
        const cap = lc[ci];
        const o = ci * 4;
        wc.capA[o] = (cap.a[0] * cyC + cap.a[2] * syC) * scC + wx;
        wc.capA[o + 1] = cap.a[1] * scC + rootY;
        wc.capA[o + 2] = (-cap.a[0] * syC + cap.a[2] * cyC) * scC + wz;
        wc.capA[o + 3] = Math.max(0.02, cap.radius * scC);
        wc.capB[o] = (cap.b[0] * cyC + cap.b[2] * syC) * scC + wx;
        wc.capB[o + 1] = cap.b[1] * scC + rootY;
        wc.capB[o + 2] = (-cap.b[0] * syC + cap.b[2] * cyC) * scC + wz;
        wc.capB[o + 3] = Math.max(0.08, cap.softness ?? 0.24);
      }
      capLightDirBuf[0] = keyPosBuf[0] - wx;
      capLightDirBuf[1] = keyPosBuf[1] - rootY;
      capLightDirBuf[2] = keyPosBuf[2] - wz;
      drawStateOpts.capsules = wc;
      drawStateOpts.capLightDir = capLightDirBuf;
      drawStateOpts.capShadeStrength = 0.28;
    } else {
      drawStateOpts.capsules = null;
    }
    entry.skinned.draw(cam, pose.skinDualQuats, entry.texBundle, drawStateOpts);
    frameDrawCalls++; frameTris += entry.tris;
    return pose;
  }

  // Skies of Arcadia 3D Sky-Sea Overworld renderer: endless cloud sea, floating islands, beacons & Epoch-Invincible!
  function renderSkyMap(sim, swarmOut, t) {
    const shipX = Number.isFinite(sim.state.shipX) ? sim.state.shipX : 0;
    const shipZ = Number.isFinite(sim.state.shipZ) ? sim.state.shipZ : 0;
    const shipYaw = Number.isFinite(sim.state.shipYaw) ? sim.state.shipYaw : 0;

    // Smooth banking roll from ship turn rate
    let yawDelta = 0;
    if (hasLastShipYaw) {
      yawDelta = shipYaw - lastShipYaw;
      while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
      while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
    }
    lastShipYaw = shipYaw;
    hasLastShipYaw = true;
    const targetBank = clamp(-yawDelta * 14.0, -0.34, 0.34);
    shipBankSmooth += (targetBank - shipBankSmooth) * 0.12;

    const isFootMode = sim.state.worldTravelMode === 'foot';
    const shipAlt = Number.isFinite(sim.state.shipAlt) ? sim.state.shipAlt : 5.0;
    const shipY = isFootMode
      ? (sampleWorldHeight(sim.state.parkedShipX ?? shipX, sim.state.parkedShipZ ?? shipZ) + 0.72)
      : (shipAlt + Math.sin(t * 1.45) * 0.24);
    const renderShipX = isFootMode ? (sim.state.parkedShipX ?? shipX) : shipX;
    const renderShipZ = isFootMode ? (sim.state.parkedShipZ ?? shipZ) : shipZ;
    const shipPitch = isFootMode ? 0.0 : Math.sin(t * 0.92) * 0.035;

    const mood = ATMOS_MOODS[atmosMoodKey] || ATMOS_MOODS['storm-gold'];
    // 1. Endless Helios-IX twilight storm sky dome & planet crescent
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.CULL_FACE);
    gl.useProgram(pSkySea.prog);
    if (pSkySea.u.uTime) gl.uniform1f(pSkySea.u.uTime, t);
    if (pSkySea.u.uShipYaw) gl.uniform1f(pSkySea.u.uShipYaw, shipYaw);
    if (pSkySea.u.uShipPos) {
      skyShipPosBuf[0] = shipX; skyShipPosBuf[1] = shipZ;
      gl.uniform2fv(pSkySea.u.uShipPos, skyShipPosBuf);
    }
    if (pSkySea.u.uCamPos) gl.uniform3fv(pSkySea.u.uCamPos, cam.eye);
    if (pSkySea.u.uInvViewProj) gl.uniformMatrix4fv(pSkySea.u.uInvViewProj, false, cam.invViewProj);
    if (pSkySea.u.uMoodId) gl.uniform1f(pSkySea.u.uMoodId, mood.id);
    if (pSkySea.u.uCoreCol) gl.uniform3fv(pSkySea.u.uCoreCol, mood.coreCol);
    if (pSkySea.u.uSkyHorizon) gl.uniform3fv(pSkySea.u.uSkyHorizon, mood.horizon);
    if (pSkySea.u.uKeyCol) gl.uniform3fv(pSkySea.u.uKeyCol, mood.keyCol);
    if (pSkySea.u.uHeliosAmt) gl.uniform1f(pSkySea.u.uHeliosAmt, 1.0);
    gl.bindVertexArray(emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    frameDrawCalls++; frameTris += 1;

    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.enable(gl.CULL_FACE);

    // 1b. REAL 3D World Map Continents Heightfield Terrain (240m x 240m) — Dark Obsidian/Zeal Leylines
    gl.useProgram(pWorldTerrain.prog);
    if (pWorldTerrain.u.uViewProj) gl.uniformMatrix4fv(pWorldTerrain.u.uViewProj, false, cam.viewProj);
    if (pWorldTerrain.u.uCamPos) gl.uniform3fv(pWorldTerrain.u.uCamPos, cam.eye);
    if (pWorldTerrain.u.uTime) gl.uniform1f(pWorldTerrain.u.uTime, t);
    if (pWorldTerrain.u.uCoreCol) gl.uniform3fv(pWorldTerrain.u.uCoreCol, mood.coreCol);
    if (pWorldTerrain.u.uFogColor) gl.uniform3fv(pWorldTerrain.u.uFogColor, mood.fogCol);
    if (pWorldTerrain.u.uKeyCol) gl.uniform3fv(pWorldTerrain.u.uKeyCol, mood.keyCol);
    gl.bindVertexArray(worldTerrainVao);
    gl.drawElements(gl.TRIANGLES, worldTerrainIdxCount, worldTerrainIdxType, 0);
    frameDrawCalls++; frameTris += Math.floor(worldTerrainIdxCount / 3);

    // 1c. Animated Mirror-Obsidian World Ocean at y = 0.0
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false); gl.disable(gl.CULL_FACE);
    gl.useProgram(pWorldOcean.prog);
    if (pWorldOcean.u.uViewProj) gl.uniformMatrix4fv(pWorldOcean.u.uViewProj, false, cam.viewProj);
    if (pWorldOcean.u.uCamPos) gl.uniform3fv(pWorldOcean.u.uCamPos, cam.eye);
    if (pWorldOcean.u.uTime) gl.uniform1f(pWorldOcean.u.uTime, t);
    if (pWorldOcean.u.uCoreCol) gl.uniform3fv(pWorldOcean.u.uCoreCol, mood.coreCol);
    if (pWorldOcean.u.uFogColor) gl.uniform3fv(pWorldOcean.u.uFogColor, mood.fogCol);
    if (pWorldOcean.u.uKeyCol) gl.uniform3fv(pWorldOcean.u.uKeyCol, mood.keyCol);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, rippleTex);
    if (pWorldOcean.u.uRippleTex) gl.uniform1i(pWorldOcean.u.uRippleTex, 2);
    if (pWorldOcean.u.uRippleStrength) gl.uniform1f(pWorldOcean.u.uRippleStrength, rippleStrength);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(worldOceanVao);
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
    frameDrawCalls++; frameTris += 2;
    gl.enable(gl.CULL_FACE); gl.depthMask(true); gl.disable(gl.BLEND);

    // 1d. Monumental Helios-IX Orbital Beacon Spires & Horizon Ring Arches over the World Map
    heliosCorePosBuf[0] = 0.0; heliosCorePosBuf[1] = 28.0; heliosCorePosBuf[2] = -18.0;
    beginHeliosPbrPass(mood, t, 0.25, 0.35);
    gl.enable(gl.CULL_FACE);
    for (let i = 0; i < SKY_ISLANDS.length; i++) {
      const isl = SKY_ISLANDS[i];
      const sOffX = isl.x + (i % 2 === 0 ? -5.8 : 5.8);
      const sOffZ = isl.z - 5.2;
      const sy = Math.max(0.0, sampleWorldHeight(sOffX, sOffZ)) - 0.5;
      setHeliosTransform(sOffX, sy, sOffZ, 0, i * 1.1, 0, 0.92);
      drawHeliosMesh(worldMegaVaos.spireSteel, 1, heliosTintWhite);
      drawHeliosMesh(worldMegaVaos.spireGlow, 3, heliosTintWhite);
    }
    setHeliosTransform(-10.0, -8.0, -88.0, 0.08, 0.12, 0.0, 1.72);
    drawHeliosMesh(worldMegaVaos.orbitalArch, 1, heliosTintTitanium);
    setHeliosTransform(18.0, -10.0, 82.0, -0.06, Math.PI * 0.58, 0.0, 1.56);
    drawHeliosMesh(worldMegaVaos.orbitalArch, 1, heliosTintTitanium);
    gl.bindVertexArray(null);

    // 2. Build ship orientation quaternion & local-to-world packer
    qAxisAngleXYZWInto(0, 1, 0, shipYaw, tmpQYaw);
    qAxisAngleXYZWInto(1, 0, 0, shipPitch, tmpQPitch);
    qAxisAngleXYZWInto(0, 0, 1, isFootMode ? 0 : shipBankSmooth, tmpQRoll);
    qMulXYZWInto(tmpQYaw, tmpQPitch, tmpQ);
    qMulXYZWInto(tmpQ, tmpQRoll, tmpQShip);

    const packShipPart = (mesh, idx, lx, ly, lz, qLocal, s, col, emissive = 0.0) => {
      qRotateVecXYZWInto(lx, ly, lz, tmpQShip, tmpShipOff);
      const px = renderShipX + tmpShipOff[0];
      const py = shipY + tmpShipOff[1];
      const pz = renderShipZ + tmpShipOff[2];
      if (qLocal) qMulXYZWInto(tmpQShip, qLocal, tmpQPart);
      else { tmpQPart[0] = tmpQShip[0]; tmpQPart[1] = tmpQShip[1]; tmpQPart[2] = tmpQShip[2]; tmpQPart[3] = tmpQShip[3]; }
      packInst(mesh, idx, tmpQPart[0], tmpQPart[1], tmpQPart[2], tmpQPart[3], px, py, pz, s, col[0], col[1], col[2], emissive);
    };

    let hullN = 0, keelN = 0, deckN = 0, cabinN = 0, mastN = 0, yardN = 0, nestN = 0;
    let sailN = 0, sailSmN = 0, wingN = 0, turbN = 0, propN = 0, sCrysN = 0;
    let stackN = 0, domeN = 0, ringN = 0, winN = 0, gemN = 0;

    // Ornate multi-deck Skies of Arcadia Epoch-Invincible!
    // Curved tapered mahogany hull + lower walnut keel + brass bowsprit
    packShipPart(shipHullMesh, hullN++, 0, 0.02, 0.0, null, 1.0, COL_SHIP_MAHOGANY, 0.0);
    packShipPart(shipKeelMesh, keelN++, 0, -0.58, -0.1, null, 1.0, COL_SHIP_WALNUT, 0.0);
    qAxisAngleXYZWInto(1, 0, 0, 0.26, tmpQ2);
    packShipPart(shipKeelMesh, keelN++, 0, 0.44, 3.15, tmpQ2, 0.44, COL_SHIP_TEAK, 0.0);
    // Warm walnut lower & upper decks
    packShipPart(shipDeckMesh, deckN++, 0, 0.42, 0.05, null, 1.0, COL_SHIP_TEAK, 0.0);
    packShipPart(shipDeckMesh, deckN++, 0, 0.72, -1.65, null, 0.62, COL_SHIP_WALNUT, 0.0);
    // Elevated aft captain's cabin + dome cupola + glowing amber stern windows & lanterns
    packShipPart(shipCabinMesh, cabinN++, 0, 1.08, -1.85, null, 0.96, COL_SHIP_CABIN, 0.0);
    packShipPart(shipDomeMesh, domeN++, 0, 1.56, -1.85, null, 0.48, COL_SHIP_BRASS, 0.05);
    packShipPart(shipWindowMesh, winN++, -0.44, 1.08, -2.76, null, 0.92, COL_AMBER_WIN, 1.85);
    packShipPart(shipWindowMesh, winN++,  0.00, 1.12, -2.78, null, 1.08, COL_AMBER_WIN, 2.05);
    packShipPart(shipWindowMesh, winN++,  0.44, 1.08, -2.76, null, 0.92, COL_AMBER_WIN, 1.85);
    packShipPart(brazierGemMesh, gemN++, -0.72, 1.12, -2.78, null, 0.48, COL_AMBER_WIN, 1.65);
    packShipPart(brazierGemMesh, gemN++,  0.72, 1.12, -2.78, null, 0.48, COL_AMBER_WIN, 1.65);

    // Twin tall tapered masts + crow's nests + yardarms + billowing cream sails
    packShipPart(shipMastMesh, mastN++, 0, 2.52, 0.30, null, 1.02, COL_SHIP_MAST, 0.0);
    packShipPart(shipMastMesh, mastN++, 0, 2.08, 1.92, null, 0.80, COL_SHIP_MAST, 0.0);
    packShipPart(shipNestMesh, nestN++, 0, 4.18, 0.30, null, 1.0, COL_SHIP_WALNUT, 0.0);
    packShipPart(shipNestMesh, nestN++, 0, 3.28, 1.92, null, 0.82, COL_SHIP_WALNUT, 0.0);
    qAxisAngleXYZWInto(0, 1, 0, Math.PI * 0.5, tmpQ2);
    packShipPart(shipYardMesh, yardN++, 0, 3.72, 0.40, tmpQ2, 1.0, COL_SHIP_MAST, 0.0);
    packShipPart(shipYardMesh, yardN++, 0, 1.56, 0.40, tmpQ2, 0.92, COL_SHIP_MAST, 0.0);
    packShipPart(shipYardMesh, yardN++, 0, 2.92, 2.00, tmpQ2, 0.72, COL_SHIP_MAST, 0.0);
    // Curved billowing sails breathing slightly in the sky-wind
    const billow = 0.98 + 0.05 * Math.sin(t * 2.1);
    packShipPart(shipSailMesh, sailN++, 0, 2.66, 0.44, null, billow, COL_SHIP_SAIL, 0.04);
    packShipPart(shipSailSmallMesh, sailSmN++, 0, 2.18, 2.04, null, billow, COL_SHIP_SAIL, 0.04);

    // Midship brass boiler drum + smokestack
    qAxisAngleXYZWInto(0, 0, 1, Math.PI * 0.5, tmpQ2);
    packShipPart(shipStackMesh, stackN++, 0, 0.92, -0.62, null, 0.68, COL_SHIP_BRASS, 0.06);
    packShipPart(shipDomeMesh, domeN++, 0, 0.72, -0.62, null, 0.44, COL_SHIP_BRASS, 0.04);

    // Swept brass outrigger wings holding twin nacelles & spinning 4-blade propellers
    packShipPart(shipWingMesh, wingN++, -2.02, 0.16, -0.35, null, 1.02, COL_SHIP_BRASS, 0.06);
    packShipPart(shipWingMesh, wingN++,  2.02, 0.16, -0.35, null, 1.02, COL_SHIP_BRASS, 0.06);
    packShipPart(shipTurbineMesh, turbN++, -3.05, 0.16, -0.38, null, 1.05, COL_SHIP_BRASS, 0.08);
    packShipPart(shipTurbineMesh, turbN++,  3.05, 0.16, -0.38, null, 1.05, COL_SHIP_BRASS, 0.08);
    packShipPart(shipRingMesh, ringN++, -3.05, 0.16, 0.58, null, 0.48, COL_SHIP_BRASS, 0.25);
    packShipPart(shipRingMesh, ringN++,  3.05, 0.16, 0.58, null, 0.48, COL_SHIP_BRASS, 0.25);

    const spin = t * 15.0;
    qAxisAngleXYZWInto(0, 0, 1, spin, tmpQ2);
    qAxisAngleXYZWInto(0, 0, 1, spin + Math.PI * 0.5, tmpQ3);
    packShipPart(shipPropMesh, propN++, -3.05, 0.16, -1.42, tmpQ2, 1.05, COL_SHIP_BRASS, 0.12);
    packShipPart(shipPropMesh, propN++, -3.05, 0.16, -1.42, tmpQ3, 1.05, COL_SHIP_BRASS, 0.12);
    packShipPart(shipPropMesh, propN++,  3.05, 0.16, -1.42, tmpQ2, 1.05, COL_SHIP_BRASS, 0.12);
    packShipPart(shipPropMesh, propN++,  3.05, 0.16, -1.42, tmpQ3, 1.05, COL_SHIP_BRASS, 0.12);

    // Glowing cyan crystal prow ring + spinning core + nacelle thrusters
    const pulse = 1.55 + 0.35 * Math.sin(t * 4.2);
    qAxisAngleXYZWInto(0, 1, 0, t * 1.6, tmpQ2);
    packShipPart(shipCrystalMesh, sCrysN++, 0, 0.24, 3.48, tmpQ2, 0.92, COL_SHIP_PROW, pulse);
    qAxisAngleXYZWInto(0, 0, 1, t * 2.2, tmpQ4);
    packShipPart(shipRingMesh, ringN++, 0, 0.24, 3.48, tmpQ4, 0.78, COL_SHIP_PROW, pulse * 0.95);
    packShipPart(shipCrystalMesh, sCrysN++, -3.05, 0.16, -1.62, null, 0.44, COL_SHIP_PROW, pulse * 0.9);
    packShipPart(shipCrystalMesh, sCrysN++,  3.05, 0.16, -1.62, null, 0.44, COL_SHIP_PROW, pulse * 0.9);

    // Trailing Verlet stern pennants (banners 2 & 3) fluttering in slipstream behind Epoch-Invincible
    let skyBannerSegN = 0;
    qRotateVecXYZWInto(-0.74, 1.54, -2.74, tmpQShip, tmpShipOff);
    skyBannerSegN = packBannerChain(
      2, renderShipX + tmpShipOff[0], shipY + tmpShipOff[1], renderShipZ + tmpShipOff[2],
      tmpQShip, 1.15, COL_BAN_CRIMSON, COL_BAN_GOLD, true, skyBannerSegN,
    );
    qRotateVecXYZWInto(0.74, 1.54, -2.74, tmpQShip, tmpShipOff);
    skyBannerSegN = packBannerChain(
      3, renderShipX + tmpShipOff[0], shipY + tmpShipOff[1], renderShipZ + tmpShipOff[2],
      tmpQShip, 1.15, COL_BAN_COBALT, COL_BAN_GOLD, true, skyBannerSegN,
    );

    // 3. BVH-Culled World Map Forests, Hamlets, Windmills & Ruins + 4 Grounded Miniature 3D Cities + 5 Unique Discoveries + Live Ships!
    let rockN = 0, topN = 0, spireN = 0, towerN = 0, haloN = 0, crysN = 0;
    let wmTrunkN = 0, wmCanopyN = 0, wmHouseN = 0, wmRoofN = 0, wmPipeN = 0, wmMonoN = 0, wmMillN = 0, wmBirdN = 0;
    let wmDomeN = 0, wmWhaleN = 0, wmBellN = 0, wmWinN = 0;
    qXYZWFromEulerInto(-Math.PI * 0.5, 0, 0, tmpQ2);

    // 3a. Live Merchant Airships & Hostile Sky-Pirate Corsairs cruising the World Map!
    const traffic = sim.state.worldTraffic || [];
    for (let i = 0; i < traffic.length; i++) {
      const tr = traffic[i];
      if (hullN >= 9) break;
      const isPirate = tr.kind === 'pirate';
      const sailCol = isPirate ? [0.76, 0.14, 0.18] : [0.96, 0.92, 0.80];
      const hullCol = isPirate ? [0.16, 0.10, 0.14] : COL_SHIP_MAHOGANY;
      const ts = isPirate ? 0.68 : 0.72;
      qAxisAngleXYZWInto(0, 1, 0, tr.yaw || 0, tmpQYaw);
      const pTr = (mesh, arrIdx, lx, ly, lz, scMul, col, em = 0.0) => {
        qRotateVecXYZWInto(lx * ts, ly * ts, lz * ts, tmpQYaw, tmpShipOff);
        packInst(mesh, arrIdx, tmpQYaw[0], tmpQYaw[1], tmpQYaw[2], tmpQYaw[3], tr.x + tmpShipOff[0], tr.y + tmpShipOff[1], tr.z + tmpShipOff[2], ts * scMul, col[0], col[1], col[2], em);
      };
      pTr(shipHullMesh, hullN++, 0, 0, 0, 1.0, hullCol);
      pTr(shipDeckMesh, deckN++, 0, 0.42, 0, 1.0, COL_SHIP_TEAK);
      pTr(shipMastMesh, mastN++, 0, 2.35, 0.25, 1.0, COL_SHIP_MAST);
      pTr(shipSailMesh, sailN++, 0, 2.45, 0.40, 1.0, sailCol, isPirate ? 0.22 : 0.04);
      if (isPirate && haloN < 44) {
        packInst(haloRingMesh, haloN++, tmpQ2[0], tmpQ2[1], tmpQ2[2], tmpQ2[3], tr.x, tr.y + 0.1, tr.z, 2.1, 1.0, 0.22, 0.18, 0.95);
      }
    }

    // 3b. BVH Frustum-Culled Overworld Biome Props with Distance LOD (Pillar 08) & SDF Boulders (Pillar 02)
    const wmCulled = cullBVHFrustum(worldMapBvhCache.bvh, cam.viewProj);
    let wmBldrN = 0;
    let wmLodCount = 0;
    cullStats.totalProps = wmCulled.totalItems;
    cullStats.visibleProps = wmCulled.visibleIndices.length;
    cullStats.culledNodes = wmCulled.culledNodes;
    cullStats.testedNodes = wmCulled.testedNodes;
    const wmProps = worldMapBvhCache.props;
    for (let k = 0; k < wmCulled.visibleIndices.length; k++) {
      const p = wmProps[wmCulled.visibleIndices[k]];
      if (!p) continue;
      const sc = p.scale || 1.0;
      const cdx = p.x - cam.eye[0], cdz = p.z - cam.eye[2];
      const farLod = (cdx * cdx + cdz * cdz) > 3025.0; // >55m -> LOD1 single canopy lobe
      if (farLod) wmLodCount++;
      if (p.kind === 'tree' && wmTrunkN < 240 && wmCanopyN + (farLod ? 1 : 2) <= 620) {
        hexToLinearRgbInto(p.color || '#3c7a35', tmpIslandCol);
        packInst(treeTrunkMesh, wmTrunkN++, 0, 0, 0, 1, p.x, p.y + 1.2 * sc, p.z, sc * 0.9, 0.36, 0.22, 0.12, 0.06);
        packInst(treeCanopyMesh, wmCanopyN++, 0, 0, 0, 1, p.x, p.y + 2.8 * sc, p.z, sc * 1.15, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2], 0.14);
        if (!farLod) {
          packInst(treeCanopyMesh, wmCanopyN++, 0, 0, 0, 1, p.x + 0.4 * sc, p.y + 3.65 * sc, p.z, sc * 0.78, tmpIslandCol[0] * 1.18, tmpIslandCol[1] * 1.18, tmpIslandCol[2] * 1.04, 0.18);
        }
      } else if (p.kind === 'boulder' && wmBldrN < 124) {
        hexToLinearRgbInto(p.color || '#8e887e', tmpIslandCol);
        qAxisAngleXYZWInto(0, 1, 0, p.yaw || 0, tmpQ);
        packInst(sdfBoulderMesh, wmBldrN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, p.y + 0.45 * sc, p.z, sc, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2], 0.04);
      } else if (p.kind === 'house' && wmHouseN < 90 && wmRoofN < 44) {
        hexToLinearRgbInto(p.color || '#efe6d5', tmpIslandCol);
        qAxisAngleXYZWInto(0, 1, 0, p.yaw || 0, tmpQ);
        packInst(houseBodyMesh, wmHouseN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, p.y + 1.3 * sc, p.z, sc * 0.9, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2]);
        packInst(gableRoofMesh, wmRoofN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, p.y + 2.6 * sc, p.z, sc * 0.78, 0.56, 0.30, 0.16);
      } else if (p.kind === 'windmill' && towerN < 16 && wmMillN < 16) {
        packInst(islandTowerMesh, towerN++, 0, 0, 0, 1, p.x, p.y + 1.8 * sc, p.z, sc * 0.85, 0.88, 0.84, 0.74);
        qXYZWFromEulerInto(0, p.yaw || 0, t * 1.4 + (p.phase || 0), tmpQ);
        packInst(windmillBladeMesh, wmMillN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, p.y + 3.0 * sc, p.z + 0.85 * sc, sc * 0.85, 0.94, 0.90, 0.78);
      } else if (p.kind === 'pipe' && wmPipeN < 60) {
        qAxisAngleXYZWInto(0, 1, 0, p.yaw || 0, tmpQ);
        packInst(pipeMesh, wmPipeN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, p.y, p.z, sc, 0.28, 0.38, 0.36);
      } else if (p.kind === 'monolith' && wmMonoN < 76) {
        hexToLinearRgbInto(p.color || '#334155', tmpIslandCol);
        const bob = p.anim === 'float' ? Math.sin(t * 1.5 + (p.phase || 0)) * 0.35 : 0;
        packInst(monolithMesh, wmMonoN++, 0, 0, 0, 1, p.x, p.y + bob, p.z, sc, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2], p.anim === 'float' ? 0.18 : 0.04);
      } else if (p.kind === 'crystal' && crysN < 60) {
        hexToLinearRgbInto(p.color || '#fde047', tmpIslandCol);
        qXYZWFromEulerInto(0.2, t * 1.2 + (p.phase || 0), 0.1, tmpQ);
        packInst(crystalMesh, crysN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, p.y + 1.2, p.z, sc * 1.6, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2], 0.95);
      } else if (p.kind === 'bird' && wmBirdN < 60) {
        const ang = t * 0.28 + (p.phase || 0);
        const bx = Math.cos(ang) * (p.radius || 38);
        const bz = Math.sin(ang) * (p.radius || 38);
        qXYZWFromEulerInto(Math.sin(t * 8.0 + (p.phase || 0)) * 0.22, -ang, 0.2, tmpQ);
        packInst(birdMesh, wmBirdN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], bx, p.y + Math.sin(t * 1.8 + k) * 0.6, bz, sc, 0.96, 0.98, 1.0, 0.42);
      }
    }

    // 3c. 4 Grounded Architectural Miniature Cities sitting flush on their continent harbor pads!
    for (let i = 0; i < SKY_ISLANDS.length; i++) {
      const isl = SKY_ISLANDS[i];
      const iy = Math.max(1.2, sampleWorldHeight(isl.x, isl.z));
      hexToLinearRgbInto(isl.color, tmpIslandCol);
      packInst(haloRingMesh, haloN++, tmpQ2[0], tmpQ2[1], tmpQ2[2], tmpQ2[3], isl.x, iy + 0.35, isl.z, 5.2 + Math.sin(t * 1.6 + i) * 0.2, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2], 1.15);

      if (isl.id === 'zeal_lindblum') {
        // Real miniature Zeal citadel: white marble cathedral, ribbed golden dome, flanking townhouses!
        packInst(houseBodyMesh, wmHouseN++, 0, 0, 0, 1, isl.x, iy + 2.0, isl.z, 1.8, COL_ZEAL_STONE[0], COL_ZEAL_STONE[1], COL_ZEAL_STONE[2]);
        packInst(ribbedDomeMesh, wmDomeN++, 0, 0, 0, 1, isl.x, iy + 4.4, isl.z, 1.25, COL_ZEAL_GOLD[0], COL_ZEAL_GOLD[1], COL_ZEAL_GOLD[2], 0.20);
        packInst(islandSpireMesh, spireN++, 0, 0, 0, 1, isl.x - 4.4, iy + 2.8, isl.z + 1.8, 0.95, COL_ZEAL_STONE[0], COL_ZEAL_STONE[1], COL_ZEAL_STONE[2]);
        packInst(islandSpireMesh, spireN++, 0, 0, 0, 1, isl.x + 4.4, iy + 2.8, isl.z + 1.8, 0.95, COL_ZEAL_STONE[0], COL_ZEAL_STONE[1], COL_ZEAL_STONE[2]);
        for (let hi = 0; hi < 4 && wmHouseN < 94; hi++) {
          const a = (hi / 4) * Math.PI * 2 + 0.78;
          packInst(houseBodyMesh, wmHouseN++, 0, 0, 0, 1, isl.x + Math.cos(a) * 5.8, iy + 1.1, isl.z + Math.sin(a) * 5.4, 0.78, 0.94, 0.90, 0.80);
          packInst(gableRoofMesh, wmRoofN++, 0, 0, 0, 1, isl.x + Math.cos(a) * 5.8, iy + 2.2, isl.z + Math.sin(a) * 5.4, 0.65, 0.62, 0.34, 0.18);
        }
      } else if (isl.id === 'mist_archipelago') {
        packInst(islandTowerMesh, towerN++, 0, 0, 0, 1, isl.x, iy + 3.8, isl.z, 1.45, COL_MIST_SLATE[0], COL_MIST_SLATE[1], COL_MIST_SLATE[2]);
        packInst(islandSpireMesh, spireN++, 0, 0, 0, 1, isl.x, iy + 7.6, isl.z, 1.1, COL_MIST_SLATE[0] * 1.1, COL_MIST_SLATE[1] * 1.1, COL_MIST_SLATE[2] * 1.25);
        packInst(shipWindowMesh, winN++, 0, 0, 0, 1, isl.x, iy + 5.2, isl.z + 1.15, 3.0, COL_MIST_GLOW[0], COL_MIST_GLOW[1], COL_MIST_GLOW[2], 1.85);
        for (let hi = 0; hi < 4 && wmHouseN < 94; hi++) {
          const a = (hi / 4) * Math.PI * 2 + 0.4;
          packInst(houseBodyMesh, wmHouseN++, 0, 0, 0, 1, isl.x + Math.cos(a) * 5.2, iy + 1.1, isl.z + Math.sin(a) * 4.8, 0.76, 0.36, 0.42, 0.50);
          packInst(gableRoofMesh, wmRoofN++, 0, 0, 0, 1, isl.x + Math.cos(a) * 5.2, iy + 2.2, isl.z + Math.sin(a) * 4.8, 0.64, 0.16, 0.20, 0.28);
        }
      } else if (isl.id === 'spire_of_ash') {
        packInst(islandTopMesh, topN++, 0, 0, 0, 1, isl.x, iy + 0.8, isl.z, 1.8, COL_SPIRE_IRON[0], COL_SPIRE_IRON[1], COL_SPIRE_IRON[2]);
        packInst(shipStackMesh, stackN++, 0, 0, 0, 1, isl.x - 2.6, iy + 4.2, isl.z - 1.2, 2.8, COL_SPIRE_IRON[0] * 1.2, COL_SPIRE_IRON[1] * 1.2, COL_SPIRE_IRON[2] * 1.3);
        packInst(shipStackMesh, stackN++, 0, 0, 0, 1, isl.x + 2.6, iy + 3.6, isl.z - 1.5, 2.2, COL_SPIRE_IRON[0] * 1.2, COL_SPIRE_IRON[1] * 1.2, COL_SPIRE_IRON[2] * 1.3);
        packInst(shipRingMesh, ringN++, tmpQ2[0], tmpQ2[1], tmpQ2[2], tmpQ2[3], isl.x, iy + 3.2, isl.z + 0.5, 3.6 + Math.sin(t * 2.5) * 0.15, COL_SPIRE_TEAL[0], COL_SPIRE_TEAL[1], COL_SPIRE_TEAL[2], 1.75);
        packInst(shipCrystalMesh, sCrysN++, 0, 0, 0, 1, isl.x, iy + 3.2, isl.z + 0.5, 1.8, COL_SPIRE_TEAL[0], COL_SPIRE_TEAL[1], COL_SPIRE_TEAL[2], 1.85);
      } else {
        packInst(islandTopMesh, topN++, 0, 0, 0, 1, isl.x, iy + 0.8, isl.z, 1.75, COL_FARP_OBSIDIAN[0], COL_FARP_OBSIDIAN[1], COL_FARP_OBSIDIAN[2]);
        packInst(islandSpireMesh, spireN++, 0, 0, 0, 1, isl.x, iy + 3.2, isl.z, 1.15, COL_FARP_OBSIDIAN[0] * 1.4, COL_FARP_OBSIDIAN[1] * 1.3, COL_FARP_OBSIDIAN[2] * 1.6, 0.18);
        qXYZWFromEulerInto(0.32, t * 0.42, -t * 0.35, tmpQ3);
        packInst(shipRingMesh, ringN++, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3], isl.x, iy + 6.4, isl.z, 4.8, COL_FARP_GOLD[0], COL_FARP_GOLD[1], COL_FARP_GOLD[2], 1.55);
        qXYZWFromEulerInto(-0.48, -t * 0.56, t * 0.44, tmpQ4);
        packInst(shipRingMesh, ringN++, tmpQ4[0], tmpQ4[1], tmpQ4[2], tmpQ4[3], isl.x, iy + 6.4, isl.z, 3.6, COL_WAKE_CYAN[0], COL_WAKE_CYAN[1], COL_WAKE_CYAN[2], 1.35);
      }
    }

    // 3d. 5 Unique Sculpted 3D Overworld Discoveries!
    for (let i = 0; i < SKY_DISCOVERIES.length; i++) {
      const d = SKY_DISCOVERIES[i];
      const found = isSkyDiscovered(sim, d.id);
      const bob = Math.sin(t * 1.8 + i * 1.3) * 0.45;
      const col = found ? COL_HALO_CYAN : COL_SUMMON_GOLD;
      const baseH = Math.max(0.2, sampleWorldHeight(d.x, d.z));

      if (d.landmarkKind === 'whale' && wmWhaleN < 4) {
        const swimAng = t * 0.45;
        qXYZWFromEulerInto(Math.sin(t * 1.1) * 0.08, swimAng + Math.PI * 0.5, 0.12, tmpQ);
        packInst(skyWhaleMesh, wmWhaleN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], d.x + Math.cos(swimAng) * 3.8, 3.8 + bob * 1.4, d.z + Math.sin(swimAng) * 2.4, 1.35, 0.62, 0.78, 0.94, 0.22);
      } else if (d.landmarkKind === 'bell' && wmBellN < 6) {
        qXYZWFromEulerInto(Math.sin(t * 1.9) * 0.18, 0, 0, tmpQ);
        packInst(bellMesh, wmBellN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], d.x, 2.2, d.z, 1.75, 0.88, 0.66, 0.26, 0.18);
      } else if (d.landmarkKind === 'wreck' && hullN < 10) {
        qXYZWFromEulerInto(0.28, 0.8, 0.22, tmpQ);
        packInst(shipHullMesh, hullN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], d.x, 0.2, d.z, 1.55, 0.24, 0.22, 0.24, 0.02);
      } else if (d.landmarkKind === 'waterfall' && rockN < 16) {
        qXYZWFromEulerInto(Math.PI, t * 0.18, 0.1, tmpQ);
        packInst(islandRockMesh, rockN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], d.x, 5.2 + bob, d.z, 1.25, 0.36, 0.44, 0.54);
      } else if (d.landmarkKind === 'lighthouse' && towerN < 16 && wmDomeN < 8) {
        packInst(islandTowerMesh, towerN++, 0, 0, 0, 1, d.x, baseH + 3.4, d.z, 1.45, COL_ZEAL_STONE[0], COL_ZEAL_STONE[1], COL_ZEAL_STONE[2]);
        packInst(ribbedDomeMesh, wmDomeN++, 0, 0, 0, 1, d.x, baseH + 6.4, d.z, 0.68, COL_ZEAL_GOLD[0], COL_ZEAL_GOLD[1], COL_ZEAL_GOLD[2], 0.45);
        packInst(shipCrystalMesh, sCrysN++, 0, 0, 0, 1, d.x, baseH + 7.2, d.z, 1.1, COL_SUMMON_GOLD[0], COL_SUMMON_GOLD[1], COL_SUMMON_GOLD[2], 2.2);
      }
      qXYZWFromEulerInto(-Math.PI * 0.5, 0, t * 0.8 + i, tmpQ3);
      packInst(haloRingMesh, haloN++, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3], d.x, Math.max(0.8, baseH + 0.5), d.z, found ? 1.1 : (2.2 + Math.sin(t * 2.6 + i) * 0.25), col[0], col[1], col[2], found ? 0.45 : 1.35);
    }

    // Upload & draw ornate airship + landmark floating islands
    if (hullN > 0) shipHullMesh.upload(hullN);
    if (keelN > 0) shipKeelMesh.upload(keelN);
    if (deckN > 0) shipDeckMesh.upload(deckN);
    if (cabinN > 0) shipCabinMesh.upload(cabinN);
    if (mastN > 0) shipMastMesh.upload(mastN);
    if (yardN > 0) shipYardMesh.upload(yardN);
    if (nestN > 0) shipNestMesh.upload(nestN);
    if (sailN > 0) shipSailMesh.upload(sailN);
    if (sailSmN > 0) shipSailSmallMesh.upload(sailSmN);
    if (wingN > 0) shipWingMesh.upload(wingN);
    if (turbN > 0) shipTurbineMesh.upload(turbN);
    if (propN > 0) shipPropMesh.upload(propN);
    if (sCrysN > 0) shipCrystalMesh.upload(sCrysN);
    if (stackN > 0) shipStackMesh.upload(stackN);
    if (domeN > 0) shipDomeMesh.upload(domeN);
    if (ringN > 0) shipRingMesh.upload(ringN);
    if (winN > 0) shipWindowMesh.upload(winN);
    if (rockN > 0) islandRockMesh.upload(rockN);
    if (topN > 0) islandTopMesh.upload(topN);
    if (spireN > 0) islandSpireMesh.upload(spireN);
    if (towerN > 0) islandTowerMesh.upload(towerN);
    if (gemN > 0) brazierGemMesh.upload(gemN);
    if (haloN > 0) haloRingMesh.upload(haloN);
    if (crysN > 0) crystalMesh.upload(crysN);
    cullStats.lodReduced = wmLodCount;
    if (wmTrunkN > 0) treeTrunkMesh.upload(wmTrunkN);
    if (wmCanopyN > 0) treeCanopyMesh.upload(wmCanopyN);
    if (wmBldrN > 0) sdfBoulderMesh.upload(wmBldrN);
    if (wmHouseN > 0) houseBodyMesh.upload(wmHouseN);
    if (wmRoofN > 0) gableRoofMesh.upload(wmRoofN);
    if (wmPipeN > 0) pipeMesh.upload(wmPipeN);
    if (wmMonoN > 0) monolithMesh.upload(wmMonoN);
    if (wmMillN > 0) windmillBladeMesh.upload(wmMillN);
    if (wmBirdN > 0) birdMesh.upload(wmBirdN);
    if (wmDomeN > 0) ribbedDomeMesh.upload(wmDomeN);
    if (wmWhaleN > 0) skyWhaleMesh.upload(wmWhaleN);
    if (wmBellN > 0) bellMesh.upload(wmBellN);
    if (wmWinN > 0) houseWinMesh.upload(wmWinN);
    if (skyBannerSegN > 0) verletBannerMesh.upload(skyBannerSegN);

    tmpPl1Pos[0] = renderShipX; tmpPl1Pos[1] = shipY + 1.5; tmpPl1Pos[2] = renderShipZ;
    tmpPl1Col[0] = 1.6; tmpPl1Col[1] = 2.1; tmpPl1Col[2] = 2.6;
    for (let i = 0; i < skyInstMeshes.length; i++) {
      skyInstMeshes[i].setPointLight(tmpPl1Pos, tmpPl1Col);
    }
    for (let i = 0; i < zonePropMeshes.length; i++) {
      zonePropMeshes[i].setPointLight(tmpPl1Pos, tmpPl1Col);
    }

    if (hullN > 0) { shipHullMesh.draw(hullN, cam, t); frameDrawCalls++; frameTris += hullN * 240; }
    if (keelN > 0) { shipKeelMesh.draw(keelN, cam, t); frameDrawCalls++; frameTris += keelN * 44; }
    if (deckN > 0) { shipDeckMesh.draw(deckN, cam, t); frameDrawCalls++; frameTris += deckN * 44; }
    if (cabinN > 0) { shipCabinMesh.draw(cabinN, cam, t); frameDrawCalls++; frameTris += cabinN * 44; }
    if (mastN > 0) { shipMastMesh.draw(mastN, cam, t); frameDrawCalls++; frameTris += mastN * 40; }
    if (yardN > 0) { shipYardMesh.draw(yardN, cam, t); frameDrawCalls++; frameTris += yardN * 32; }
    if (nestN > 0) { shipNestMesh.draw(nestN, cam, t); frameDrawCalls++; frameTris += nestN * 48; }
    if (sailN > 0) { shipSailMesh.draw(sailN, cam, t); frameDrawCalls++; frameTris += sailN * 320; }
    if (sailSmN > 0) { shipSailSmallMesh.draw(sailSmN, cam, t); frameDrawCalls++; frameTris += sailSmN * 192; }
    if (wingN > 0) { shipWingMesh.draw(wingN, cam, t); frameDrawCalls++; frameTris += wingN * 44; }
    if (turbN > 0) { shipTurbineMesh.draw(turbN, cam, t); frameDrawCalls++; frameTris += turbN * 56; }
    if (propN > 0) { shipPropMesh.draw(propN, cam, t); frameDrawCalls++; frameTris += propN * 44; }
    if (sCrysN > 0) { shipCrystalMesh.draw(sCrysN, cam, t); frameDrawCalls++; frameTris += sCrysN * 8; }
    if (stackN > 0) { shipStackMesh.draw(stackN, cam, t); frameDrawCalls++; frameTris += stackN * 48; }
    if (domeN > 0) { shipDomeMesh.draw(domeN, cam, t); frameDrawCalls++; frameTris += domeN * 448; }
    if (ringN > 0) { shipRingMesh.draw(ringN, cam, t); frameDrawCalls++; frameTris += ringN * 512; }
    if (winN > 0) { shipWindowMesh.draw(winN, cam, t); frameDrawCalls++; frameTris += winN * 44; }
    if (rockN > 0) { islandRockMesh.draw(rockN, cam, t); frameDrawCalls++; frameTris += rockN * 8; }
    if (topN > 0) { islandTopMesh.draw(topN, cam, t); frameDrawCalls++; frameTris += topN * 48; }
    if (spireN > 0) { islandSpireMesh.draw(spireN, cam, t); frameDrawCalls++; frameTris += spireN * 40; }
    if (towerN > 0) { islandTowerMesh.draw(towerN, cam, t); frameDrawCalls++; frameTris += towerN * 44; }
    if (haloN > 0) { haloRingMesh.draw(haloN, cam, t); frameDrawCalls++; frameTris += haloN * 960; }
    if (gemN > 0) { brazierGemMesh.draw(gemN, cam, t); frameDrawCalls++; frameTris += gemN * 280; }
    if (crysN > 0) { crystalMesh.draw(crysN, cam, t); frameDrawCalls++; frameTris += crysN * 8; }
    if (wmTrunkN > 0) { treeTrunkMesh.draw(wmTrunkN, cam, t); frameDrawCalls++; frameTris += wmTrunkN * 40; }
    if (wmCanopyN > 0) { treeCanopyMesh.draw(wmCanopyN, cam, t); frameDrawCalls++; frameTris += wmCanopyN * 160; }
    if (wmBldrN > 0) { sdfBoulderMesh.draw(wmBldrN, cam, t); frameDrawCalls++; frameTris += wmBldrN * 320; }
    if (wmHouseN > 0) { houseBodyMesh.draw(wmHouseN, cam, t); frameDrawCalls++; frameTris += wmHouseN * 44; }
    if (wmRoofN > 0) { gableRoofMesh.draw(wmRoofN, cam, t); frameDrawCalls++; frameTris += wmRoofN * 36; }
    if (wmPipeN > 0) { pipeMesh.draw(wmPipeN, cam, t); frameDrawCalls++; frameTris += wmPipeN * 160; }
    if (wmMonoN > 0) { monolithMesh.draw(wmMonoN, cam, t); frameDrawCalls++; frameTris += wmMonoN * 44; }
    if (wmMillN > 0) { windmillBladeMesh.draw(wmMillN, cam, t); frameDrawCalls++; frameTris += wmMillN * 96; }
    if (wmBirdN > 0) { birdMesh.draw(wmBirdN, cam, t); frameDrawCalls++; frameTris += wmBirdN * 4; }
    if (wmDomeN > 0) { ribbedDomeMesh.draw(wmDomeN, cam, t); frameDrawCalls++; frameTris += wmDomeN * 340; }
    if (wmWhaleN > 0) { skyWhaleMesh.draw(wmWhaleN, cam, t); frameDrawCalls++; frameTris += wmWhaleN * 420; }
    if (wmBellN > 0) { bellMesh.draw(wmBellN, cam, t); frameDrawCalls++; frameTris += wmBellN * 140; }
    if (wmWinN > 0) { houseWinMesh.draw(wmWinN, cam, t); frameDrawCalls++; frameTris += wmWinN * 44; }
    if (skyBannerSegN > 0) { verletBannerMesh.draw(skyBannerSegN, cam, t); frameDrawCalls++; frameTris += skyBannerSegN * VERLET_BANNER_SEG_TRIS; }

    // 3e. When landed ON FOOT on the 3D World Map, render the 3-hero party walking on terrain!
    if (isFootMode) {
      const actIds = sim.state.activeIds || ['cael', 'lyra', 'vivi'];
      const walkClip = sim.state.moving ? 'walk' : 'idle';
      const footTheme = FLOOR_THEME['1000'];
      for (let hi = actIds.length - 1; hi >= 0; hi--) {
        const hid = actIds[hi];
        const entry = actors[hid];
        if (!entry) continue;
        const off = hi * 1.25;
        const px = shipX - Math.sin(shipYaw) * off + (hi === 1 ? Math.cos(shipYaw) * 0.72 : hi === 2 ? -Math.cos(shipYaw) * 0.72 : 0);
        const pz = shipZ - Math.cos(shipYaw) * off + (hi === 1 ? -Math.sin(shipYaw) * 0.72 : hi === 2 ? Math.sin(shipYaw) * 0.72 : 0);
        const py = Math.max(0.18, sampleWorldHeight(px, pz));
        const rx = Math.cos(shipYaw) * 0.28, rz = -Math.sin(shipYaw) * 0.28;
        drawActorEntry(entry, hid, walkClip, t + hi * 0.4, px, py, pz, shipYaw, 1.0, '1000', footTheme, false, 0.0, false, {
          slotKey: `wm_${hid}`,
          x: px,
          z: pz,
          yaw: shipYaw,
          isBattle: false,
          isTitle: false,
          isSprinting: Boolean(sim.state.sprinting),
          moving: Boolean(sim.state.moving),
          leftH: sampleWorldHeight(px - rx, pz - rz),
          rightH: sampleWorldHeight(px + rx, pz + rz),
          centerH: py,
        });
      }
    }

    // 4. Streaming glowing cyan-gold airship wake ribbons (only while airborne!)
    if (!isFootMode) {
      const wakeSway = Math.sin(t * 3.8) * 0.16;
      const drawWake = (lx, ly, lz, w, len, col, inten) => {
        qRotateVecXYZWInto(lx - w, ly, lz, tmpQShip, tmpWakeA);
        qRotateVecXYZWInto(lx + w, ly, lz, tmpQShip, tmpWakeB);
        qRotateVecXYZWInto(lx + w * 0.18 + wakeSway, ly - 0.18, lz - len, tmpQShip, tmpWakeC);
        qRotateVecXYZWInto(lx - w * 0.18 + wakeSway, ly - 0.18, lz - len, tmpQShip, tmpWakeD);
        drawSaberQuad(
          renderShipX + tmpWakeA[0], shipY + tmpWakeA[1], renderShipZ + tmpWakeA[2],
          renderShipX + tmpWakeB[0], shipY + tmpWakeB[1], renderShipZ + tmpWakeB[2],
          renderShipX + tmpWakeC[0], shipY + tmpWakeC[1], renderShipZ + tmpWakeC[2],
          renderShipX + tmpWakeD[0], shipY + tmpWakeD[1], renderShipZ + tmpWakeD[2],
          col, COL_WHITE, inten, true, t,
        );
      };
      drawWake(-3.05, 0.16, -1.68, 0.34, 8.2, COL_WAKE_CYAN, 0.92);
      drawWake( 3.05, 0.16, -1.68, 0.34, 8.2, COL_WAKE_CYAN, 0.92);
      drawWake( 0.00, -0.32, -2.95, 0.56, 6.4, COL_WAKE_GOLD, 0.54);
    }

    // 5. Towering light beacons above cities + Inverted Waterfall + Astral Lighthouse searchlight!
    for (let i = 0; i < SKY_ISLANDS.length; i++) {
      const isl = SKY_ISLANDS[i];
      hexToLinearRgbInto(isl.color, tmpIslandCol);
      drawLightCone(isl.x, 26.0, isl.z, 0.55, 3.6, 26.0, tmpIslandCol, 0.28, t);
      if (isl.id === 'spire_of_ash') {
        drawLightCone(isl.x, 16.0, isl.z + 0.5, 1.5, 0.7, 13.0, COL_SPIRE_TEAL, 0.22, t);
      }
    }
    for (let i = 0; i < SKY_DISCOVERIES.length; i++) {
      const d = SKY_DISCOVERIES[i];
      if (d.landmarkKind === 'waterfall') {
        drawLightCone(d.x, 5.8, d.z, 0.8, 3.2, 6.4, COL_ZEAL_MIST, 0.42, t);
      } else if (d.landmarkKind === 'lighthouse') {
        drawLightCone(d.x, 24.0, d.z, 0.35, 2.8, 16.0, COL_SUMMON_GOLD, 0.34, t);
      } else if (!isSkyDiscovered(sim, d.id)) {
        drawLightCone(d.x, 16.0, d.z, 0.2, 1.6, 16.0, COL_SUMMON_GOLD, 0.26, t);
      }
    }

    drawWeatherPass(t);

    // 6. Crisp Skies-of-Arcadia golden-hour PostFX resolve + optional transition flash
    const hsSky = sim.state?.hitstopRemaining || 0;
    const hsSkyPulse = hsSky > 0 ? clamp(hsSky / 0.14, 0, 1) : 0;
    const skyImp = sim.state?.lastImpactKind || 'none';
    postEndOpts.ao.enabled = qCfg.ao;
    postEndOpts.fog.enabled = false;
    postEndOpts.dof.enabled = false;
    postEndOpts.exposure = clamp(mood.exposure + 0.02 + hsSkyPulse * (skyImp === 'parry' || skyImp === 'stagger' ? 0.10 : 0.05), 0.90, 1.32);
    postEndOpts.bloomTight = qCfg.bloomTight * 0.9;
    postEndOpts.bloomWide = qCfg.bloomWide * 0.85;
    postEndOpts.ca = 0.0006 + hsSkyPulse * (skyImp === 'parry' ? 0.0020 : 0.0012);
    postEndOpts.grade = COLOR_GRADE_MODES[colorGradeMode] || COLOR_GRADE_MODES.agx;
    post.end(postEndOpts);
    drawTransitionPass(t);
  }

  function render(sim, swarmOut) {
    if (!assetsReady || disposed) return;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const frameDt = lastFrameTs > 0 ? clamp((nowMs - lastFrameTs) * 0.001, 0.001, 0.05) : (1 / 60);
    if (lastFrameTs > 0) {
      const rawDtMs = Math.max(0.5, nowMs - lastFrameTs);
      frameMsSmooth = frameMsSmooth === 16.6 ? rawDtMs : (frameMsSmooth * 0.85 + rawDtMs * 0.15);
      fpsSmooth = 1000 / Math.max(0.5, frameMsSmooth);
      if (battleTransitionTimer > 0) {
        battleTransitionTimer = Math.max(0, battleTransitionTimer - Math.min(0.1, rawDtMs * 0.001));
      }
    }
    lastFrameTs = nowMs;
    frameDrawCalls = 0;
    frameTris = 0;

    const t = sim.state.time;
    const isSkyMap = sim.state.mode === 'sky_map';
    const isBattle = sim.state.mode === 'battle' || sim.state.mode === 'victory';
    const isVictory = sim.state.mode === 'victory';
    const isTitle = sim.state.mode === 'title';
    const isExplore = !isBattle && !isTitle && !isSkyMap;
    const zone = isExplore ? getActiveZone(sim) : null;
    const isFixedZone = isExplore && Boolean(zone && zone.fixedCamera);

    // Real-time FX updates (zero heap allocs): interactive 48x48 ripples, Verlet banners & Kelvin era lighting
    const fxEraId = (zone && zone.eraId) ? zone.eraId : (sim.state.eraId || '1000');
    const fxEraKey = (fxEraId === 'inf' && (sim.state.ruinMix || 0) > 0.45) ? 'ruin' : fxEraId;
    updateEraLightCache(isSkyMap ? '1000' : fxEraKey, t);

    let drainedRipples = 0;
    if (typeof sim.drainRippleEvents === 'function') {
      drainedRipples = sim.drainRippleEvents(onRippleEvent) || 0;
    }
    if (drainedRipples > 0) rippleDirty = true;
    rippleEnergy = fxSim.stepRipples(frameDt);
    if (rippleTex && (rippleDirty || rippleEnergy > 1e-4)) {
      fxSim.packRippleRGBA(rippleBuf);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, rippleTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, rippleSize, rippleSize, gl.RGBA, gl.UNSIGNED_BYTE, rippleBuf);
      gl.activeTexture(gl.TEXTURE0);
      rippleDirty = false;
    }
    rippleStrength = rippleEnergy > 1e-4 ? clamp(0.65 + rippleEnergy * 0.9, 0.0, 1.35) : 0.0;

    const windGust = weatherMode === 'wind' ? 1.85 : (weatherMode === 'rain' ? 1.35 : 0.85);
    const windSpeed = isSkyMap
      ? (sim.state.worldTravelMode === 'foot' ? 1.2 : (sim.state.moving ? (sim.state.sprinting ? 10.5 : 5.8) : 2.2))
      : (zone?.id === 'epoch_deck' ? 5.2 : 0.4);
    latestBannerFrame = fxSim.stepBanners(
      frameDt,
      (0.75 + 0.35 * Math.sin(t * 0.6)) * windGust,
      (0.28 + 0.22 * Math.cos(t * 0.45)) * windGust,
      windSpeed,
    );

    updateCamFromSim(sim);

    // Begin Linear HDR Frame via VÆKTOR createPostFX
    post.begin(width, height);
    gl.clearColor(0.02, 0.03, 0.06, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    if (isSkyMap) {
      renderSkyMap(sim, swarmOut, t);
      return;
    }

    const eraId = (zone && zone.eraId) ? zone.eraId : sim.state.eraId;
    const era = ERAS[eraId] || ERAS['1000'];
    const palette = sim.getActivePalette();
    const theme = FLOOR_THEME[eraId] || FLOOR_THEME['1000'];
    const ruin = sim.state.ruinMix || 0;
    const mood = ATMOS_MOODS[atmosMoodKey] || ATMOS_MOODS['storm-gold'];
    const isEpochDeck = isExplore && Boolean(zone && zone.skyMode === 'sky_sea');
    const isHeliosScene = !isFixedZone && !isEpochDeck;
    const hsActive = sim.state?.hitstopRemaining || 0;
    const coreSurge = clamp(
      (sim.state.summonTimer > 0 ? 0.95 : 0.0)
      + ((sim.state.spellVortexTimer || 0) > 0 ? 0.65 : 0.0)
      + (hsActive > 0 ? 0.72 : 0.0)
      + ((sim.state.wingBreakBurstTimer || 0) > 0 ? 0.85 : 0.0)
      + (sim.state.flash || 0) * 0.6,
      0.0, 1.35
    );
    const hasHeliosCore = isHeliosScene;
    const coreBaseX = 0.0;
    const coreBaseZ = isTitle ? -6.6 : (isBattle ? -8.6 : (zone?.id === 'zeal_plaza' ? -1.0 : -10.0));
    const corePedScale = isTitle ? 0.94 : (isBattle ? 0.96 : 1.0);
    const coreCenterY = isTitle ? 3.18 : (isBattle ? 3.25 : (zone?.id === 'zeal_plaza' ? 3.15 : 3.20));
    heliosCorePosBuf[0] = coreBaseX;
    heliosCorePosBuf[1] = coreCenterY;
    heliosCorePosBuf[2] = coreBaseZ;

    // On-demand lazy streaming whenever zone scene / era / ruin isn't cached yet
    if (zone && zone.bgUrl && !zoneBgTex[zone.id]) ensureZoneBg(zone.id);
    if (!bgTex[eraId]) ensureEraBg(eraId);
    if (eraId === 'inf' && ruin > 0.02 && !bgTex.ruin) ensureEraBg('ruin');

    const panoParallaxX = isFixedZone ? 0.0 : clamp(cam.eye[0] * 0.0045, -0.09, 0.09);
    const panoParallaxY = isFixedZone ? 0.0 : clamp((cam.eye[1] - 3.6) * 0.008, -0.06, 0.06);
    const panoExposure = isFixedZone ? 1.0 : (eraId === '1000' ? 0.94 : 1.04);
    const activeBgA = (isFixedZone && zoneBgTex[zone.id])
      ? zoneBgTex[zone.id]
      : (bgTex[eraId] || zoneBgTex.zeal_plaza || bgTex['1000'] || bgTex[Object.keys(bgTex)[0]] || zoneBgTex[Object.keys(zoneBgTex)[0]]);
    const activeBgB = bgTex.ruin || bgTex.inf || activeBgA;
    const bgMix = (!isFixedZone && eraId === 'inf' && bgTex.ruin) ? ruin : 0.0;

    // 1. Helios-IX Orbital Planet Sky Dome (all main scenes) OR Mood-Synced Sky-Sea (epoch_deck) OR Pre-Rendered Bg (fixed zones)
    if (isEpochDeck) {
      gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.CULL_FACE);
      gl.useProgram(pSkySea.prog);
      if (pSkySea.u.uTime) gl.uniform1f(pSkySea.u.uTime, t);
      if (pSkySea.u.uShipYaw) gl.uniform1f(pSkySea.u.uShipYaw, 0.0);
      if (pSkySea.u.uShipPos) {
        skyShipPosBuf[0] = 0.0; skyShipPosBuf[1] = t * 2.6;
        gl.uniform2fv(pSkySea.u.uShipPos, skyShipPosBuf);
      }
      if (pSkySea.u.uCamPos) gl.uniform3fv(pSkySea.u.uCamPos, cam.eye);
      if (pSkySea.u.uInvViewProj) gl.uniformMatrix4fv(pSkySea.u.uInvViewProj, false, cam.invViewProj);
      if (pSkySea.u.uMoodId) gl.uniform1f(pSkySea.u.uMoodId, mood.id);
      if (pSkySea.u.uCoreCol) gl.uniform3fv(pSkySea.u.uCoreCol, mood.coreCol);
      if (pSkySea.u.uSkyHorizon) gl.uniform3fv(pSkySea.u.uSkyHorizon, mood.horizon);
      if (pSkySea.u.uKeyCol) gl.uniform3fv(pSkySea.u.uKeyCol, mood.keyCol);
      if (pSkySea.u.uHeliosAmt) gl.uniform1f(pSkySea.u.uHeliosAmt, 1.0);
      gl.bindVertexArray(emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      frameDrawCalls++; frameTris += 1;
    } else if (isHeliosScene) {
      gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.CULL_FACE);
      gl.useProgram(pHeliosSky.prog);
      if (pHeliosSky.u.uInvViewProj) gl.uniformMatrix4fv(pHeliosSky.u.uInvViewProj, false, cam.invViewProj);
      if (pHeliosSky.u.uTime) gl.uniform1f(pHeliosSky.u.uTime, t);
      if (pHeliosSky.u.uSkyZenith) gl.uniform3fv(pHeliosSky.u.uSkyZenith, mood.zenith);
      if (pHeliosSky.u.uSkyHorizon) gl.uniform3fv(pHeliosSky.u.uSkyHorizon, mood.horizon);
      if (pHeliosSky.u.uLightDir) gl.uniform3fv(pHeliosSky.u.uLightDir, mood.lightDir);
      if (pHeliosSky.u.uKeyCol) gl.uniform3fv(pHeliosSky.u.uKeyCol, mood.keyCol);
      if (pHeliosSky.u.uCoreCol) gl.uniform3fv(pHeliosSky.u.uCoreCol, mood.coreCol);
      if (pHeliosSky.u.uStormAmt) gl.uniform1f(pHeliosSky.u.uStormAmt, mood.storm);
      if (pHeliosSky.u.uMoodId) gl.uniform1f(pHeliosSky.u.uMoodId, mood.id);
      gl.bindVertexArray(emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      frameDrawCalls++; frameTris += 1;
    } else if (activeBgA) {
      gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.CULL_FACE);
      gl.useProgram(pPano.prog);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, activeBgA);
      if (pPano.u.uTexA) gl.uniform1i(pPano.u.uTexA, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, activeBgB);
      if (pPano.u.uTexB) gl.uniform1i(pPano.u.uTexB, 1);
      if (pPano.u.uMix) gl.uniform1f(pPano.u.uMix, bgMix);
      if (pPano.u.uParallaxX) gl.uniform1f(pPano.u.uParallaxX, panoParallaxX);
      if (pPano.u.uParallaxY) gl.uniform1f(pPano.u.uParallaxY, panoParallaxY);
      if (pPano.u.uExposure) gl.uniform1f(pPano.u.uExposure, panoExposure);
      if (pPano.u.uTint) gl.uniform3fv(pPano.u.uTint, panoTintBuf);
      if (pPano.u.uFogColor) gl.uniform3fv(pPano.u.uFogColor, palette.fogColor);
      if (pPano.u.uTime) gl.uniform1f(pPano.u.uTime, t);
      if (pPano.u.uMistAmt) gl.uniform1f(pPano.u.uMistAmt, isFixedZone ? 0.0 : 1.0);
      if (pPano.u.uZoom) gl.uniform1f(pPano.u.uZoom, isFixedZone ? 1.0 : 0.0);
      gl.bindVertexArray(emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      frameDrawCalls++; frameTris += 1;
    }

    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);

    // Actor placements (zero allocations via hoisted slot arrays)
    const cael = sim.getHeroById('cael');
    const bladeRgb = sim.getWeaponMateriaRgb(cael);
    const summonTimer = sim.state.summonTimer || 0;
    const summonOn = summonTimer > 0;
    const wingBreakTimer = sim.state.wingBreakBurstTimer || 0;
    const brokenSide = sim.state.brokenWingSide || null;

    if (summonOn && !actors.bahamut) ensureActor('bahamut');

    let heroCount = 0;
    if (isTitle) {
      for (let i = 0; i < HERO_TITLE_SLOTS.length; i++) {
        const [id, x, z, yaw] = HERO_TITLE_SLOTS[i];
        const s = heroSlotsBuf[heroCount++];
        s.id = id; s.x = x; s.z = z; s.yaw = yaw; s.clip = 'idle'; s.hero = sim.getHeroById(id);
      }
    } else if (isBattle) {
      const ids = sim.state.activeIds;
      for (let i = 0; i < ids.length && i < 3; i++) {
        const id = ids[i];
        const h = sim.getHeroById(id);
        const lunge = h.atkAnim > 0 ? Math.sin(h.atkAnim * Math.PI * 1.8) * 1.35 : 0;
        const [bx, bz] = HERO_BATTLE_SLOTS[i];
        const s = heroSlotsBuf[heroCount++];
        s.id = id; s.x = bx; s.z = bz - lunge;
        s.yaw = Math.atan2(0 - bx, -3.5 - bz);
        s.clip = h.atkAnim > 0 ? 'combat' : 'idle'; s.hero = h;
      }
    } else {
      const ids = sim.state.activeIds;
      const trail = sim.state.trail;
      const leadYaw = sim.state.playerYaw;
      const rightX = Math.cos(leadYaw), rightZ = -Math.sin(leadYaw);
      const fwdX = Math.sin(leadYaw), fwdZ = Math.cos(leadYaw);
      for (let i = 0; i < ids.length && i < 3; i++) {
        const id = ids[i];
        const h = sim.getHeroById(id);
        const tr = trail[Math.min(trail.length - 1, i * 4)];
        const s = heroSlotsBuf[heroCount++];
        s.id = id;
        if (i === 0) {
          s.x = tr ? tr.x : sim.state.playerX;
          s.z = tr ? tr.z : sim.state.playerZ;
          s.yaw = tr ? tr.yaw : leadYaw;
        } else {
          // Staggered classic JRPG V-formation so followers never stack or clip!
          const side = i === 1 ? -1.05 : 1.05;
          const back = i === 1 ? 1.30 : 1.50;
          s.x = sim.state.playerX + rightX * side - fwdX * back;
          s.z = sim.state.playerZ + rightZ * side - fwdZ * back;
          s.yaw = tr ? tr.yaw : leadYaw;
        }
        s.clip = sim.state.moving ? 'walk' : 'idle'; s.hero = h;
      }
    }

    let enemyCount = 0;
    let brkLeft = false, brkRight = false, brkHalo = false;
    if (isBattle && sim.state.battle) {
      const ens = sim.state.battle.enemies;
      for (let i = 0; i < ens.length && enemyCount < 6; i++) {
        const en = ens[i];
        if (en.hp <= 0) continue;
        if (en.kind === 'boss' && en.parts) {
          for (let j = 0; j < en.parts.length; j++) {
            const part = en.parts[j];
            const brk = Boolean(part.broken || part.hp <= 0);
            if (part.id === 'wing_magitek') brkLeft = brk;
            else if (part.id === 'wing_chrono') brkRight = brk;
            else if (part.id === 'halo_crown') brkHalo = brk;
          }
        }
        const es = enemySlotsBuf[enemyCount++];
        es.actorId = resolveEnemyActorId(en, zone?.enemyActor);
        es.x = en.x; es.z = en.z + 1.0;
        es.y = en.kind === 'boss' ? 0.28 + Math.sin(t * 1.45) * 0.14 : (es.actorId === 'wraith' ? 0.16 + Math.sin(t * 1.8) * 0.08 : 0.0);
        es.yaw = 0.0;
        es.scaleMul = en.kind === 'boss' ? 1.0 : (Number.isFinite(en.scale) ? clamp(en.scale * 0.88, 0.82, 1.15) : 0.94);
        es.clip = en.atkAnim > 0 ? 'combat' : 'idle'; es.en = en;
      }
    }

    fieldEnemyBuf.active = false;
    const activeEncId = zone ? zone.encounterId : era.encounterId;
    const activeEncPos = zone ? zone.enemyPos : era.encounterPos;
    if (isExplore && activeEncId && activeEncPos && !sim.state.defeatedEncounters?.has(activeEncId)) {
      const eRt = sim.state.enemyRuntime;
      const fx = eRt ? eRt.x : activeEncPos[0];
      const fz = eRt ? eRt.z : activeEncPos[1];
      const isBossEra = eraId === 'inf' && (!zone || zone.enemyActor === 'lavos');
      const eActor = resolveEnemyActorId(null, zone?.enemyActor || (isBossEra ? 'lavos' : 'magitek'));
      fieldEnemyBuf.active = true;
      fieldEnemyBuf.actorId = eActor;
      fieldEnemyBuf.x = fx; fieldEnemyBuf.z = fz;
      fieldEnemyBuf.y = eActor === 'lavos' ? 0.34 + Math.sin(t * 1.55) * 0.15 : (eActor === 'wraith' ? 0.12 + Math.sin(t * 1.9) * 0.08 : 0.0);
      fieldEnemyBuf.yaw = eRt ? eRt.yaw : Math.atan2(sim.state.playerX - fx, sim.state.playerZ - fz);
      fieldEnemyBuf.scaleMul = eActor === 'lavos' ? 0.92 : 0.96;
      fieldEnemyBuf.clip = (eRt?.moving && eActor !== 'lavos' && eActor !== 'wraith') ? 'walk' : 'idle';
      fieldEnemyBuf.isBossEra = eActor === 'lavos';
    }

    const exploreNpcs = isExplore ? (zone ? (zone.npcs || []) : (NPCS_BY_ERA[eraId] || [])) : null;
    const exploreChests = isExplore ? (zone ? (zone.chests || []) : null) : null;
    const exploreDraws = isExplore ? (zone ? (zone.drawPoints || []) : null) : null;
    const exploreExits = isExplore ? (zone ? (zone.exits || []) : null) : null;
    const legacyInteractables = (isExplore && !zone) ? (INTERACTABLES_BY_ERA[eraId] || []) : null;

    // Populate multi-lobe contact shadows (16 max) & luminous interactive ground pools (8 max)
    shadowsBuf.fill(0);
    poolsBuf.fill(0);
    poolColsBuf.fill(0);
    let si = 0, pi = 0;
    const pushShadow = (x, z, r, a) => {
      if (si >= 20) return;
      const o = si * 4;
      shadowsBuf[o] = x; shadowsBuf[o + 1] = z; shadowsBuf[o + 2] = r; shadowsBuf[o + 3] = a;
      si++;
    };
    const pushPool = (x, z, r, intensity, cr, cg, cb) => {
      if (pi >= 8) return;
      const o = pi * 4, co = pi * 3;
      poolsBuf[o] = x; poolsBuf[o + 1] = z; poolsBuf[o + 2] = r; poolsBuf[o + 3] = intensity;
      poolColsBuf[co] = cr; poolColsBuf[co + 1] = cg; poolColsBuf[co + 2] = cb;
      pi++;
    };

    for (let i = 0; i < heroCount; i++) pushShadow(heroSlotsBuf[i].x, heroSlotsBuf[i].z, 0.78, 0.90);
    for (let i = 0; i < enemyCount; i++) {
      const ep = enemySlotsBuf[i];
      pushShadow(ep.x, ep.z, ep.actorId === 'lavos' ? 2.35 : 1.05, 0.92);
    }
    if (fieldEnemyBuf.active) {
      pushShadow(fieldEnemyBuf.x, fieldEnemyBuf.z, fieldEnemyBuf.isBossEra ? 2.1 : 1.05, 0.90);
      if (isFixedZone) pushPool(fieldEnemyBuf.x, fieldEnemyBuf.z, 1.05, 0.65, 1.0, 0.28, 0.22);
    }
    if (exploreNpcs) {
      for (let i = 0; i < exploreNpcs.length; i++) {
        const npc = exploreNpcs[i];
        const nRt = sim.state.npcRuntime?.[npc.id];
        const nx = nRt ? nRt.x : npc.x;
        const nz = nRt ? nRt.z : npc.z;
        pushShadow(nx, nz, npc.id === 'mog' ? 0.56 : 0.74, 0.85);
      }
    }
    if (exploreChests) {
      for (let i = 0; i < exploreChests.length; i++) {
        const ch = exploreChests[i];
        const opened = Boolean(sim.state.openedChests?.has(ch.id));
        pushShadow(ch.x, ch.z, 0.48, opened ? 0.36 : 0.68);
        if (isFixedZone && !opened) pushPool(ch.x, ch.z, 0.62, 0.44, 0.96, 0.74, 0.26);
      }
    }
    if (exploreDraws) {
      for (let i = 0; i < exploreDraws.length; i++) {
        const dp = exploreDraws[i];
        if (isFixedZone && !sim.state.drainedPoints?.has(dp.id)) {
          const dc = DRAW_SPELL_COLORS[dp.spell] || COL_HALO_CYAN;
          pushPool(dp.x, dp.z, 0.66, 0.48, dc[0], dc[1], dc[2]);
        }
      }
    }
    if (exploreExits && isFixedZone) {
      for (let i = 0; i < exploreExits.length; i++) {
        const ex = exploreExits[i];
        const isSky = ex.kind === 'sky';
        pushPool(ex.x, ex.z, 0.85, 0.52, isSky ? 1.0 : 0.22, isSky ? 0.82 : 0.88, isSky ? 0.24 : 1.0);
      }
    }
    if (legacyInteractables) {
      for (let i = 0; i < legacyInteractables.length; i++) {
        const it = legacyInteractables[i];
        if (it.kind === 'chest') pushShadow(it.x, it.z, 0.68, sim.state.openedChests?.has(it.id) ? 0.45 : 0.78);
      }
    }

    // Active elemental spell VFX tint
    const spellEl = sim.state.lastSpellElement || null;
    const elFx = ELEMENT_VFX[spellEl] || null;
    const vortexActive = (sim.state.spellVortexTimer || 0) > 0;
    if (summonOn) {
      scorchColorBuf[0] = 0.25; scorchColorBuf[1] = 0.88; scorchColorBuf[2] = 1.0;
    } else if (elFx) {
      if (elFx.style === 'aether') {
        scorchColorBuf[0] = 0.55 + 0.45 * Math.sin(t * 5.0);
        scorchColorBuf[1] = 0.55 + 0.45 * Math.sin(t * 5.0 + 2.094);
        scorchColorBuf[2] = 0.55 + 0.45 * Math.sin(t * 5.0 + 4.188);
      } else {
        scorchColorBuf[0] = elFx.primary[0]; scorchColorBuf[1] = elFx.primary[1]; scorchColorBuf[2] = elFx.primary[2];
      }
    } else {
      const vc = sim.state.spellVortexColor;
      scorchColorBuf[0] = vc ? vc[0] : 1.0;
      scorchColorBuf[1] = vc ? vc[1] : 0.85;
      scorchColorBuf[2] = vc ? vc[2] : 0.35;
    }

    // 4 dynamic point lights (hero blade, center summon/spell, Chrono-Gate, rim)
    const [gx, gz] = era.gatePos || [0, -10.5];
    const h0 = heroSlotsBuf[0];
    pLightPosBuf[0] = h0 ? h0.x : 0; pLightPosBuf[1] = 1.8; pLightPosBuf[2] = h0 ? h0.z : 1.8;
    pLightPosBuf[3] = 0.0; pLightPosBuf[4] = summonOn ? 3.2 : 2.2; pLightPosBuf[5] = summonOn ? -2.2 : -2.5;
    pLightPosBuf[6] = isExplore ? gx : -5.5; pLightPosBuf[7] = isExplore ? 2.6 : 2.8; pLightPosBuf[8] = isExplore ? gz : -5.5;
    pLightPosBuf[9] = 5.5; pLightPosBuf[10] = 2.8; pLightPosBuf[11] = -5.5;

    pLightColBuf[0] = bladeRgb[0] * 1.45; pLightColBuf[1] = bladeRgb[1] * 1.45; pLightColBuf[2] = bladeRgb[2] * 1.45;
    if (summonOn) {
      pLightColBuf[3] = 2.6; pLightColBuf[4] = 4.5; pLightColBuf[5] = 5.0;
    } else if (vortexActive) {
      pLightColBuf[3] = scorchColorBuf[0] * 3.1; pLightColBuf[4] = scorchColorBuf[1] * 3.1; pLightColBuf[5] = scorchColorBuf[2] * 3.1;
    } else {
      pLightColBuf[3] = palette.pyreflyAlt[0] * 0.9; pLightColBuf[4] = palette.pyreflyAlt[1] * 0.9; pLightColBuf[5] = palette.pyreflyAlt[2] * 0.9;
    }
    pLightColBuf[6] = isExplore ? 0.92 : palette.pyreflyColor[0] * 0.85;
    pLightColBuf[7] = isExplore ? 1.88 : palette.pyreflyColor[1] * 0.85;
    pLightColBuf[8] = isExplore ? 2.20 : palette.pyreflyColor[2] * 0.85;
    pLightColBuf[9] = palette.pyreflyAlt[0] * 0.72; pLightColBuf[10] = palette.pyreflyAlt[1] * 0.72; pLightColBuf[11] = palette.pyreflyAlt[2] * 0.72;

    brazierPosBuf.fill(0);
    brazierColBuf.fill(0);
    let activeBrazierCount = 0;
    const isZoneWorld = isExplore && Boolean(zone && zoneBvhCache[zone.id]);
    if (!isZoneWorld) {
      for (let i = 0; i < RING_COORDS.length; i++) {
        const [px, pz] = RING_COORDS[i];
        const flk = 0.84 + 0.11 * Math.sin(t * 13.7 + px * 3.1) + 0.05 * Math.sin(t * 29.3 + pz * 2.3);
        const o = activeBrazierCount * 3;
        brazierPosBuf[o] = px; brazierPosBuf[o + 1] = 4.95; brazierPosBuf[o + 2] = pz;
        brazierColBuf[o] = 3.85 * flk;
        brazierColBuf[o + 1] = 1.65 * flk;
        brazierColBuf[o + 2] = 0.44 * flk;
        activeBrazierCount++;
      }
    } else {
      const zProps = zoneBvhCache[zone.id].props;
      for (let i = 0; i < zProps.length && activeBrazierCount < 12; i++) {
        const p = zProps[i];
        if (p.kind !== 'brazier') continue;
        const flk = 0.82 + 0.12 * Math.sin(t * 12.1 + p.x * 2.3) + 0.06 * Math.sin(t * 26.5 + p.z * 1.9);
        const o = activeBrazierCount * 3;
        brazierPosBuf[o] = p.x; brazierPosBuf[o + 1] = 2.6; brazierPosBuf[o + 2] = p.z;
        brazierColBuf[o] = (eraId === '1999' ? 2.2 : 3.6) * flk;
        brazierColBuf[o + 1] = (eraId === '1999' ? 2.4 : 1.75) * flk;
        brazierColBuf[o + 2] = (eraId === '1999' ? 1.4 : 0.48) * flk;
        activeBrazierCount++;
      }
    }

    scorchesBuf.fill(0);
    if (vortexActive) {
      scorchesBuf[0] = 0.0; scorchesBuf[1] = -3.0;
      scorchesBuf[2] = 2.6 + (1.0 - Math.min(1, sim.state.spellVortexTimer * 0.5)) * 1.8;
      scorchesBuf[3] = Math.min(1, sim.state.spellVortexTimer);
    }
    if (summonOn) {
      const sp = 1.0 - clamp(summonTimer / 3.2, 0, 1);
      const sSin = Math.sin(sp * Math.PI);
      scorchesBuf[4] = 0.0; scorchesBuf[5] = -2.2;
      scorchesBuf[6] = 2.4 + sSin * 5.2; scorchesBuf[7] = sSin * 0.9;
    }

    // 2. Ground Pass: Transparent shadow-catcher on fixed-camera zones OR full travertine terrace
    screenSizeBuf[0] = width; screenSizeBuf[1] = height;
    if (isFixedZone) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false); gl.disable(gl.CULL_FACE);
      gl.useProgram(pShadowCatch.prog);
      if (pShadowCatch.u.uViewProj) gl.uniformMatrix4fv(pShadowCatch.u.uViewProj, false, cam.viewProj);
      if (pShadowCatch.u.uShadows) gl.uniform4fv(pShadowCatch.u.uShadows, shadowsBuf);
      if (pShadowCatch.u.uPools) gl.uniform4fv(pShadowCatch.u.uPools, poolsBuf);
      if (pShadowCatch.u.uPoolCols) gl.uniform3fv(pShadowCatch.u.uPoolCols, poolColsBuf);
      if (pShadowCatch.u.uTime) gl.uniform1f(pShadowCatch.u.uTime, t);
      gl.bindVertexArray(shadowCatchVao);
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
      frameDrawCalls++; frameTris += 2;
      gl.enable(gl.CULL_FACE); gl.depthMask(true); gl.disable(gl.BLEND);
    } else {
      const gStyle = isExplore && zone ? (GROUND_STYLE_MAP[zone.groundStyle] ?? 0) : (eraId === 'inf' ? 7 : 0);
      const wb = zone?.walkBounds;
      const maxAbsW = wb ? Math.max(Math.abs(wb.xMin), Math.abs(wb.xMax), Math.abs(wb.zMin), Math.abs(wb.zMax)) : 12;
      const zRad = isExplore ? Math.max(23.5, maxAbsW + 6.0) : 12.85;
      walkBoundsBuf[0] = wb ? wb.xMin : -12;
      walkBoundsBuf[1] = wb ? wb.xMax : 12;
      walkBoundsBuf[2] = wb ? wb.zMin : -12;
      walkBoundsBuf[3] = wb ? wb.zMax : 12;
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(pFloor.prog);
      if (pFloor.u.uViewProj) gl.uniformMatrix4fv(pFloor.u.uViewProj, false, cam.viewProj);
      if (pFloor.u.uCamPos) gl.uniform3fv(pFloor.u.uCamPos, cam.eye);
      if (pFloor.u.uBaseColor) gl.uniform3fv(pFloor.u.uBaseColor, theme.base);
      if (pFloor.u.uAccentColor) gl.uniform3fv(pFloor.u.uAccentColor, theme.accent);
      if (pFloor.u.uFogColor) gl.uniform3fv(pFloor.u.uFogColor, isHeliosScene ? mood.fogCol : palette.fogColor);
      if (pFloor.u.uFogDensity) gl.uniform1f(pFloor.u.uFogDensity, isHeliosScene ? (mood.fogDensity * 1.15) : (palette.fogDensity * (isExplore ? 0.92 : 1.35)));
      if (pFloor.u.uTime) gl.uniform1f(pFloor.u.uTime, t);
      if (pFloor.u.uRuinMix) gl.uniform1f(pFloor.u.uRuinMix, ruin);
      if (pFloor.u.uWetness) gl.uniform1f(pFloor.u.uWetness, theme.wet);
      if (pFloor.u.uGroundStyle) gl.uniform1i(pFloor.u.uGroundStyle, gStyle);
      if (pFloor.u.uZoneRadius) gl.uniform1f(pFloor.u.uZoneRadius, zRad);
      if (pFloor.u.uWalkBounds) gl.uniform4fv(pFloor.u.uWalkBounds, walkBoundsBuf);
      if (pFloor.u.uLightPos) gl.uniform3fv(pFloor.u.uLightPos, pLightPosBuf);
      if (pFloor.u.uLightCol) gl.uniform3fv(pFloor.u.uLightCol, pLightColBuf);
      if (pFloor.u.uBrazierPos) gl.uniform3fv(pFloor.u.uBrazierPos, brazierPosBuf);
      if (pFloor.u.uBrazierCol) gl.uniform3fv(pFloor.u.uBrazierCol, brazierColBuf);
      if (pFloor.u.uShadows) gl.uniform4fv(pFloor.u.uShadows, shadowsBuf);
      if (pFloor.u.uScorches) gl.uniform4fv(pFloor.u.uScorches, scorchesBuf);
      if (pFloor.u.uScorchColor) gl.uniform3fv(pFloor.u.uScorchColor, scorchColorBuf);
      if (pFloor.u.uCircleBoost) gl.uniform1f(pFloor.u.uCircleBoost, summonOn ? 1.05 : (vortexActive ? 0.78 : 0.0));
      if (activeBgA) {
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, activeBgA);
        if (pFloor.u.uBgTexA) gl.uniform1i(pFloor.u.uBgTexA, 0);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, activeBgB);
        if (pFloor.u.uBgTexB) gl.uniform1i(pFloor.u.uBgTexB, 1);
      }
      if (pFloor.u.uBgMix) gl.uniform1f(pFloor.u.uBgMix, bgMix);
      if (pFloor.u.uBgExposure) gl.uniform1f(pFloor.u.uBgExposure, isHeliosScene ? 0.14 : panoExposure);
      if (pFloor.u.uBgParallaxX) gl.uniform1f(pFloor.u.uBgParallaxX, panoParallaxX);
      if (pFloor.u.uBgParallaxY) gl.uniform1f(pFloor.u.uBgParallaxY, panoParallaxY);
      if (pFloor.u.uScreenSize) gl.uniform2fv(pFloor.u.uScreenSize, screenSizeBuf);
      if (pFloor.u.uRainStrength) gl.uniform1f(pFloor.u.uRainStrength, isHeliosScene ? mood.rain : (weatherMode === 'rain' ? 0.85 : 0.0));
      if (pFloor.u.uCorePos) gl.uniform3fv(pFloor.u.uCorePos, heliosCorePosBuf);
      if (pFloor.u.uCoreCol) gl.uniform3fv(pFloor.u.uCoreCol, mood.coreCol);
      if (pFloor.u.uCoreSurge) gl.uniform1f(pFloor.u.uCoreSurge, coreSurge);
      if (pFloor.u.uHeliosAmt) gl.uniform1f(pFloor.u.uHeliosAmt, isHeliosScene ? 1.0 : 0.0);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, rippleTex);
      if (pFloor.u.uRippleTex) gl.uniform1i(pFloor.u.uRippleTex, 2);
      if (pFloor.u.uRippleStrength) gl.uniform1f(pFloor.u.uRippleStrength, rippleStrength);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindVertexArray(floorVao);
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
      frameDrawCalls++; frameTris += 2;
      gl.disable(gl.BLEND);
    }

    // 3. INT8 Quantized BVH Frustum Culling + Living Zone World OR Classic Sanctuary
    const cache = isZoneWorld ? zoneBvhCache[zone.id] : eraBvhCache[eraId];
    const culled = cullBVHFrustum(cache.bvh, cam.viewProj);
    cullStats.totalProps = culled.totalItems;
    cullStats.visibleProps = culled.visibleIndices.length;
    cullStats.culledNodes = culled.culledNodes;
    cullStats.testedNodes = culled.testedNodes;

    let zPilN = 0, zBaseN = 0, zStepN = 0, zCapN = 0, zPlinN = 0, zBowlN = 0;
    let zArchN = 0, zTrunkN = 0, zCanopyN = 0, zBldrN = 0, zHouseN = 0, zRoofN = 0, zWinN = 0;
    let zCrateDebN = 0, zStoneDebN = 0;
    let zGableN = 0, zPedN = 0, zDomeN = 0, zStairN = 0, zAwnN = 0, zMillN = 0, zBridgeN = 0;
    let zBanPoleN = 0, zBanClothN = 0, zGearN = 0, zPipeN = 0, zPostN = 0, zRailN = 0;
    let zFntN = 0, zMonoN = 0, zBirdN = 0;
    let zShipHullN = 0, zShipKeelN = 0, zShipDeckN = 0, zShipCabN = 0;
    let zShipMastN = 0, zShipYardN = 0, zShipNestN = 0, zShipSailN = 0, zShipSailSmN = 0;
    let zShipWingN = 0, zShipTurbN = 0, zShipPropN = 0, zShipCrysN = 0;
    let gemN = 0, haloN = 0, chBaseN = 0, chLidN = 0, crysN = 0;
    const fountainCones = [];

    if (!isZoneWorld) {
      if (!isHeliosScene) {
        const archKey = `${eraId}:${isExplore ? 1 : 0}`;
        if (archKey !== uploadedArchKey) {
          uploadStaticArchitecture(eraId, isExplore, gx, gz, theme);
        }
        for (let i = 0; i < RING_COORDS.length; i++) {
          const [px, pz] = RING_COORDS[i];
          const flk = 0.84 + 0.11 * Math.sin(t * 13.7 + px * 3.1) + 0.05 * Math.sin(t * 29.3 + pz * 2.3);
          const bob = Math.sin(t * 7.2 + px) * 0.035;
          packInst(brazierGemMesh, gemN++, 0, 0, 0, 1, px, 5.48 + bob, pz, 0.86 + flk * 0.22, 1.0, 0.44 * flk, 0.08, 1.75 * flk);
        }
      }
    } else {
      uploadedArchKey = '';
      const stoneRgb = isHeliosScene ? [0.13, 0.15, 0.20] : (eraId === 'inf' ? COL_COL_INF : eraId === '1999' ? COL_COL_1999 : COL_COL_LIGHT);
      const winCol = (isHeliosScene && mood.id === 1) ? [0.18, 0.90, 1.0] : (eraId === '1999' ? [0.22, 0.96, 0.64] : COL_AMBER_WIN);
      const roofCol = isHeliosScene ? [0.075, 0.088, 0.125] : (zone.id === 'mist_village' ? [0.16, 0.20, 0.28] : eraId === '1999' ? [0.20, 0.24, 0.26] : [0.58, 0.34, 0.18]);
      const vis = culled.visibleIndices;
      const zProps = cache.props;

      for (let k = 0; k < vis.length; k++) {
        const p = zProps[vis[k]];
        if (!p) continue;
        const sc = p.scale || 1.0;
        const ph = p.phase || 0;
        if (p.kind === 'pillar' && zPilN < 48) {
          packInst(basePlinthMesh, zBaseN++, 0, 0, 0, 1, p.x, 0.14 * sc, p.z, sc, stoneRgb[0] * 0.94, stoneRgb[1] * 0.94, stoneRgb[2] * 0.94);
          packInst(stepBaseMesh, zStepN++, 0, 0, 0, 1, p.x, 0.39 * sc, p.z, sc, stoneRgb[0] * 1.02, stoneRgb[1] * 1.02, stoneRgb[2] * 1.02);
          packInst(pillarMesh, zPilN++, 0, 0, 0, 1, p.x, 2.58 * sc, p.z, sc, stoneRgb[0], stoneRgb[1], stoneRgb[2]);
          packInst(capitalRingMesh, zCapN++, 0, 0, 0, 1, p.x, 4.78 * sc, p.z, sc, stoneRgb[0] * 1.04, stoneRgb[1] * 1.04, stoneRgb[2] * 1.04);
          packInst(plinthMesh, zPlinN++, 0, 0, 0, 1, p.x, 5.04 * sc, p.z, sc, stoneRgb[0] * 0.96, stoneRgb[1] * 0.96, stoneRgb[2] * 0.96);
        } else if (p.kind === 'arch' && zArchN < 16 && zPilN + 2 <= 48) {
          qAxisAngleXYZWInto(0, 1, 0, p.yaw || 0, tmpQ);
          rotYVecInto(-2.25 * sc, 0, 0, p.yaw || 0, tmpArcA);
          rotYVecInto(2.25 * sc, 0, 0, p.yaw || 0, tmpArcB);
          packInst(pillarMesh, zPilN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x + tmpArcA[0], 2.15 * sc, p.z + tmpArcA[2], sc * 1.04, stoneRgb[0], stoneRgb[1], stoneRgb[2]);
          packInst(pillarMesh, zPilN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x + tmpArcB[0], 2.15 * sc, p.z + tmpArcB[2], sc * 1.04, stoneRgb[0], stoneRgb[1], stoneRgb[2]);
          packInst(archLintelMesh, zArchN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, 4.45 * sc, p.z, sc, stoneRgb[0] * 1.04, stoneRgb[1] * 1.04, stoneRgb[2] * 1.02);
        } else if (p.kind === 'brazier' && zBowlN < 32 && gemN < 48 && zPostN < 96) {
          const flk = 0.84 + 0.11 * Math.sin(t * 13.7 + ph * 3.1) + 0.05 * Math.sin(t * 29.3 + ph * 1.7);
          const bob = Math.sin(t * 7.2 + ph) * 0.035;
          packInst(postMesh, zPostN++, 0, 0, 0, 1, p.x, 0.95 * sc, p.z, sc * 1.65, COL_BRONZE_BOWL[0] * 0.65, COL_BRONZE_BOWL[1] * 0.65, COL_BRONZE_BOWL[2] * 0.65);
          packInst(brazierBowlMesh, zBowlN++, 0, 0, 0, 1, p.x, 1.98 * sc, p.z, sc, COL_BRONZE_BOWL[0], COL_BRONZE_BOWL[1], COL_BRONZE_BOWL[2]);
          packInst(brazierGemMesh, gemN++, 0, 0, 0, 1, p.x, 2.22 * sc + bob, p.z, (0.76 + flk * 0.24) * sc, eraId === '1999' ? 0.55 : 1.0, eraId === '1999' ? 0.96 : 0.48 * flk, eraId === '1999' ? 0.42 : 0.10, 1.75 * flk);
        } else if (p.kind === 'boulder' && zBldrN < 124) {
          hexToLinearRgbInto(p.color || '#bfb8aa', tmpIslandCol);
          qAxisAngleXYZWInto(0, 1, 0, p.yaw || 0, tmpQ);
          packInst(sdfBoulderMesh, zBldrN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, p.y, p.z, sc, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2], 0.02);
        } else if (p.kind === 'tree' && zTrunkN < 48 && zCanopyN + 4 <= 128) {
          hexToLinearRgbInto(p.color || '#48823c', tmpIslandCol);
          const sway = Math.sin(t * 1.4 + ph) * 0.045;
          qXYZWFromEulerInto(sway * 0.6, p.yaw || 0, sway, tmpQ);
          packInst(treeTrunkMesh, zTrunkN++, 0, 0, 0, 1, p.x, 1.38 * sc, p.z, sc, 0.28, 0.17, 0.09);
          packInst(treeCanopyMesh, zCanopyN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, 3.05 * sc, p.z, 1.02 * sc, tmpIslandCol[0] * 0.94, tmpIslandCol[1] * 0.96, tmpIslandCol[2] * 0.88);
          packInst(treeCanopyMesh, zCanopyN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x + 0.58 * sc, 3.92 * sc, p.z + 0.30 * sc, 0.78 * sc, tmpIslandCol[0] * 1.18, tmpIslandCol[1] * 1.18, tmpIslandCol[2] * 1.02);
          packInst(treeCanopyMesh, zCanopyN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x - 0.54 * sc, 3.68 * sc, p.z - 0.36 * sc, 0.70 * sc, tmpIslandCol[0] * 0.84, tmpIslandCol[1] * 0.90, tmpIslandCol[2] * 0.84);
          packInst(treeCanopyMesh, zCanopyN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x + 0.08 * sc, 4.78 * sc, p.z - 0.08 * sc, 0.54 * sc, tmpIslandCol[0] * 1.24, tmpIslandCol[1] * 1.22, tmpIslandCol[2] * 0.96);
        } else if (p.kind === 'cathedral' && zHouseN + 4 <= 96 && zDomeN < 8 && zPedN < 12 && zStairN < 12 && zPilN + 6 <= 96) {
          // Monumental REAL 3D Classical Cathedral (stepped podium + grand stair + 6-col portico + pediment + dome + twin bell towers!)
          const yaw = p.yaw || 0;
          qAxisAngleXYZWInto(0, 1, 0, yaw, tmpQ);
          packInst(houseBodyMesh, zHouseN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, 0.5 * sc, p.z, 3.6 * sc, stoneRgb[0] * 0.88, stoneRgb[1] * 0.86, stoneRgb[2] * 0.80);
          packInst(houseBodyMesh, zHouseN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, 4.4 * sc, p.z - 2.2 * sc, 2.5 * sc, stoneRgb[0], stoneRgb[1], stoneRgb[2]);
          // Twin flanking bell towers
          packInst(houseBodyMesh, zHouseN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x - 7.8 * sc, 5.2 * sc, p.z + 2.5 * sc, 1.08 * sc, stoneRgb[0] * 0.96, stoneRgb[1] * 0.95, stoneRgb[2] * 0.90);
          packInst(houseBodyMesh, zHouseN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x + 7.8 * sc, 5.2 * sc, p.z + 2.5 * sc, 1.08 * sc, stoneRgb[0] * 0.96, stoneRgb[1] * 0.95, stoneRgb[2] * 0.90);
          if (zRoofN + 2 <= 64) {
            qXYZWFromEulerInto(0, yaw + Math.PI * 0.25, 0, tmpQ3);
            packInst(houseRoofMesh, zRoofN++, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3], p.x - 7.8 * sc, 7.6 * sc, p.z + 2.5 * sc, 0.95 * sc, COL_ZEAL_GOLD[0], COL_ZEAL_GOLD[1], COL_ZEAL_GOLD[2]);
            packInst(houseRoofMesh, zRoofN++, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3], p.x + 7.8 * sc, 7.6 * sc, p.z + 2.5 * sc, 0.95 * sc, COL_ZEAL_GOLD[0], COL_ZEAL_GOLD[1], COL_ZEAL_GOLD[2]);
          }
          // 6 fluted portico columns + classical triangular pediment + ribbed golden dome + grand staircase!
          for (let ci = -2.5; ci <= 2.5; ci += 1.0) {
            packInst(pillarMesh, zPilN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x + ci * 1.45 * sc, 3.3 * sc, p.z + 3.4 * sc, sc * 1.25, stoneRgb[0] * 1.04, stoneRgb[1] * 1.02, stoneRgb[2] * 0.96);
          }
          packInst(pedimentMesh, zPedN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, 6.0 * sc, p.z + 3.4 * sc, sc * 1.28, stoneRgb[0] * 1.02, stoneRgb[1] * 1.00, stoneRgb[2] * 0.94);
          packInst(ribbedDomeMesh, zDomeN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, 8.2 * sc, p.z - 2.0 * sc, sc * 1.35, COL_ZEAL_GOLD[0], COL_ZEAL_GOLD[1], COL_ZEAL_GOLD[2], 0.16);
          packInst(staircaseMesh, zStairN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, 0.0, p.z + 5.6 * sc, sc * 1.25, stoneRgb[0] * 0.92, stoneRgb[1] * 0.90, stoneRgb[2] * 0.84);
          // Warm cathedral stained-glass lancet windows
          for (let wi = -1; wi <= 1; wi++) {
            if (zWinN < 176) packInst(houseWinMesh, zWinN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x + wi * 2.2 * sc, 3.4 * sc, p.z + 2.15 * sc, sc * 1.45, 0.96, 0.78, 0.34, 0.92);
          }
        } else if ((p.kind === 'townhouse' || p.kind === 'shop_building') && zHouseN + 2 <= 96 && zGableN < 48) {
          // Real 2-story JRPG townhouse / Forge / Inn / Apothecary with overhanging timber upper story, balcony, windows, door, pitched gable roof & awning!
          hexToLinearRgbInto(p.color || '#e8decb', tmpIslandCol);
          hexToLinearRgbInto(p.roofColor || '#6d3b20', tmpWakeA);
          const yaw = p.yaw || 0;
          qAxisAngleXYZWInto(0, 1, 0, yaw, tmpQ);
          // Ground stone floor & slightly overhanging cantilevered 2nd story
          packInst(houseBodyMesh, zHouseN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, 1.50 * sc, p.z, sc, tmpIslandCol[0] * 0.84, tmpIslandCol[1] * 0.82, tmpIslandCol[2] * 0.80);
          packInst(houseBodyMesh, zHouseN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, 4.15 * sc, p.z, sc * 1.08, tmpIslandCol[0] * 1.05, tmpIslandCol[1] * 1.04, tmpIslandCol[2] * 1.02);
          packInst(gableRoofMesh, zGableN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, 5.72 * sc, p.z, sc * 1.02, tmpWakeA[0], tmpWakeA[1], tmpWakeA[2]);
          // Front door + glowing multi-pane ground & upper windows
          if (zWinN < 176) {
            rotYVecInto(0, 0.82 * sc, 1.82 * sc, yaw, tmpArcA);
            packInst(houseWinMesh, zWinN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x + tmpArcA[0], tmpArcA[1], p.z + tmpArcA[2], sc * 1.38, 0.20, 0.11, 0.06, 0.0);
          }
          for (let fl = 0; fl < 2; fl++) {
            const wy = (fl === 0 ? 1.85 : 4.25) * sc;
            const wz = (fl === 0 ? 1.82 : 1.98) * sc;
            for (let wi = -1; wi <= 1; wi += 2) {
              if (zWinN < 176) {
                rotYVecInto(wi * 1.02 * sc, wy, wz, yaw, tmpArcA);
                packInst(houseWinMesh, zWinN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x + tmpArcA[0], tmpArcA[1], p.z + tmpArcA[2], sc * 0.92, winCol[0], winCol[1], winCol[2], 0.88);
              }
            }
          }
          // Striped awning & wooden porch rail for functional Forge / Inn / Shop doors!
          if (p.kind === 'shop_building' && zAwnN < 24) {
            hexToLinearRgbInto(p.awningColor || '#b91c1c', tmpWakeB);
            rotYVecInto(0, 2.25 * sc, 2.38 * sc, yaw, tmpArcA);
            packInst(awningMesh, zAwnN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x + tmpArcA[0], tmpArcA[1], p.z + tmpArcA[2], sc * 1.05, tmpWakeB[0], tmpWakeB[1], tmpWakeB[2], 0.04);
          }
        } else if (p.kind === 'clocktower' && zHouseN + 3 <= 96 && zGearN < 24) {
          // Real 4-story Gothic Clocktower — solidly overlapped masonry tiers, glowing amber dial & rotating clock gear!
          hexToLinearRgbInto(p.color || '#475569', tmpIslandCol);
          packInst(houseBodyMesh, zHouseN++, 0, 0, 0, 1, p.x, 1.95 * sc, p.z, 1.32 * sc, tmpIslandCol[0] * 0.9, tmpIslandCol[1] * 0.9, tmpIslandCol[2]);
          packInst(houseBodyMesh, zHouseN++, 0, 0, 0, 1, p.x, 5.25 * sc, p.z, 1.10 * sc, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2] * 1.05);
          packInst(houseBodyMesh, zHouseN++, 0, 0, 0, 1, p.x, 8.05 * sc, p.z, 0.90 * sc, tmpIslandCol[0] * 1.05, tmpIslandCol[1] * 1.05, tmpIslandCol[2] * 1.1);
          if (zRoofN < 64) {
            qXYZWFromEulerInto(0, Math.PI * 0.25, 0, tmpQ3);
            packInst(houseRoofMesh, zRoofN++, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3], p.x, 10.45 * sc, p.z, 1.18 * sc, 0.14, 0.18, 0.28);
          }
          qXYZWFromEulerInto(0, 0, t * 0.18, tmpQ);
          packInst(gearMesh, zGearN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, 7.65 * sc, p.z + 1.88 * sc, 0.58 * sc, 0.92, 0.72, 0.24, 0.45);
          if (zWinN < 176) packInst(houseWinMesh, zWinN++, 0, 0, 0, 1, p.x, 7.65 * sc, p.z + 1.72 * sc, 2.0 * sc, 1.0, 0.78, 0.34, 1.15);
        } else if (p.kind === 'refinery' && zHouseN + 2 <= 96 && zPipeN + 2 <= 64) {
          // Multi-tier industrial steel refinery tower with glowing emerald Mako silos!
          hexToLinearRgbInto(p.color || '#334155', tmpIslandCol);
          packInst(houseBodyMesh, zHouseN++, 0, 0, 0, 1, p.x, 2.6 * sc, p.z, 1.38 * sc, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2]);
          packInst(houseBodyMesh, zHouseN++, 0, 0, 0, 1, p.x, 6.2 * sc, p.z, 1.08 * sc, tmpIslandCol[0] * 0.9, tmpIslandCol[1] * 0.95, tmpIslandCol[2]);
          packInst(pipeMesh, zPipeN++, 0, 0, 0, 1, p.x - 2.6 * sc, 0.0, p.z + 1.2 * sc, sc * 1.4, 0.22, 0.32, 0.30);
          packInst(pipeMesh, zPipeN++, 0, 0, 0, 1, p.x + 2.6 * sc, 0.0, p.z - 0.8 * sc, sc * 1.6, 0.22, 0.32, 0.30);
          if (gemN < 60) packInst(brazierGemMesh, gemN++, 0, 0, 0, 1, p.x, 8.6 * sc, p.z, 1.8 * sc, 0.14, 0.96, 0.62, 1.45);
        } else if (p.kind === 'market_stall' && zAwnN < 24 && zPostN + 2 <= 160 && zHouseN < 96) {
          const yaw = p.yaw || 0;
          qAxisAngleXYZWInto(0, 1, 0, yaw, tmpQ);
          hexToLinearRgbInto(p.awningColor || '#0284c7', tmpIslandCol);
          packInst(houseBodyMesh, zHouseN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, 0.45 * sc, p.z, 0.56 * sc, 0.34, 0.20, 0.10);
          rotYVecInto(-1.15 * sc, 0, 0, yaw, tmpArcA);
          rotYVecInto(1.15 * sc, 0, 0, yaw, tmpArcB);
          packInst(postMesh, zPostN++, 0, 0, 0, 1, p.x + tmpArcA[0], 1.15 * sc, p.z + tmpArcA[2], sc * 1.7, 0.28, 0.17, 0.09);
          packInst(postMesh, zPostN++, 0, 0, 0, 1, p.x + tmpArcB[0], 1.15 * sc, p.z + tmpArcB[2], sc * 1.7, 0.28, 0.17, 0.09);
          packInst(awningMesh, zAwnN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, 2.25 * sc, p.z, sc * 1.15, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2], 0.06);
        } else if (p.kind === 'windmill' && zHouseN < 96 && zMillN < 16) {
          hexToLinearRgbInto(p.color || '#ebe2d0', tmpIslandCol);
          const yaw = p.yaw || 0;
          qAxisAngleXYZWInto(0, 1, 0, yaw, tmpQ);
          packInst(houseBodyMesh, zHouseN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, 3.2 * sc, p.z, 0.92 * sc, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2]);
          qXYZWFromEulerInto(0, yaw, t * 1.25 + ph, tmpQ3);
          rotYVecInto(0, 4.8 * sc, 1.9 * sc, yaw, tmpArcA);
          packInst(windmillBladeMesh, zMillN++, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3], p.x + tmpArcA[0], tmpArcA[1], p.z + tmpArcA[2], sc * 1.15, 0.92, 0.88, 0.78);
        } else if (p.kind === 'stone_bridge' && zBridgeN < 8) {
          hexToLinearRgbInto(p.color || '#ddd4c4', tmpIslandCol);
          qAxisAngleXYZWInto(0, 1, 0, p.yaw || 0, tmpQ);
          packInst(stoneBridgeMesh, zBridgeN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, p.y - 0.24, p.z, sc, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2]);
        } else if (p.kind === 'citizen') {
          // Primitive cylinder+sphere citizens removed (use articulated RigMesh-3D actors only)
        } else if (p.kind === 'house' && zHouseN < 96 && zRoofN < 64) {
          hexToLinearRgbInto(p.color || '#64748b', tmpIslandCol);
          qAxisAngleXYZWInto(0, 1, 0, p.yaw || 0, tmpQ);
          qXYZWFromEulerInto(0, (p.yaw || 0) + Math.PI * 0.25, 0, tmpQ3);
          if (zBaseN < 48) {
            packInst(basePlinthMesh, zBaseN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, 0.16 * sc, p.z, sc * 2.65, stoneRgb[0] * 0.62, stoneRgb[1] * 0.60, stoneRgb[2] * 0.56);
          }
          packInst(houseBodyMesh, zHouseN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, 1.56 * sc, p.z, sc, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2]);
          packInst(houseRoofMesh, zRoofN++, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3], p.x, 3.82 * sc, p.z, sc * 1.16, roofCol[0], roofCol[1], roofCol[2]);
          for (let wi = -1; wi <= 1; wi += 2) {
            if (zWinN < 80) {
              rotYVecInto(wi * 0.96 * sc, 1.92 * sc, 1.72 * sc, p.yaw || 0, tmpArcA);
              packInst(houseWinMesh, zWinN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x + tmpArcA[0], tmpArcA[1], p.z + tmpArcA[2], sc * 0.88, winCol[0], winCol[1], winCol[2], 0.72);
            }
          }
          if (zWinN < 80) {
            rotYVecInto(0, 0.78 * sc, 1.72 * sc, p.yaw || 0, tmpArcA);
            packInst(houseWinMesh, zWinN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x + tmpArcA[0], tmpArcA[1], p.z + tmpArcA[2], sc * 1.25, 0.18, 0.11, 0.06, 0.0);
          }
        } else if (p.kind === 'banner' && zBanPoleN < 32 && zBanClothN < 32) {
          hexToLinearRgbInto(p.color || '#fbbf24', tmpIslandCol);
          const wave = Math.sin(t * 3.2 + ph) * 0.14;
          qAxisAngleXYZWInto(0, 1, 0, p.yaw || 0, tmpQ);
          qXYZWFromEulerInto(wave, p.yaw || 0, wave * 0.4, tmpQ3);
          packInst(bannerPoleMesh, zBanPoleN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, 2.2 * sc, p.z, sc, COL_BRONZE_BOWL[0], COL_BRONZE_BOWL[1], COL_BRONZE_BOWL[2]);
          rotYVecInto(0, 3.05 * sc, 0.35 * sc, p.yaw || 0, tmpArcA);
          packInst(bannerClothMesh, zBanClothN++, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3], p.x + tmpArcA[0], tmpArcA[1], p.z + tmpArcA[2], sc, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2], 0.08);
        } else if (p.kind === 'gear' && zGearN < 16) {
          hexToLinearRgbInto(p.color || '#d97706', tmpIslandCol);
          qXYZWFromEulerInto(0, p.yaw || 0, t * (0.28 + (k % 3) * 0.12) * (k % 2 ? -1 : 1), tmpQ);
          packInst(gearMesh, zGearN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, p.y, p.z, sc, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2], 0.08);
        } else if (p.kind === 'pipe' && zPipeN < 24) {
          hexToLinearRgbInto(p.color || '#34d399', tmpIslandCol);
          qAxisAngleXYZWInto(0, 1, 0, p.yaw || 0, tmpQ);
          packInst(pipeMesh, zPipeN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, p.y, p.z, sc, 0.28, 0.36, 0.38, 0.04);
          if (gemN < 48) packInst(brazierGemMesh, gemN++, 0, 0, 0, 1, p.x, 3.9 * sc, p.z, 0.65 * sc, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2], 1.35);
        } else if (p.kind === 'railing' && zRailN < 96 && zPostN + 2 <= 96) {
          qAxisAngleXYZWInto(0, 1, 0, p.yaw || 0, tmpQ);
          rotYVecInto(-1.45 * sc, 0, 0, p.yaw || 0, tmpArcA);
          rotYVecInto(1.45 * sc, 0, 0, p.yaw || 0, tmpArcB);
          packInst(postMesh, zPostN++, 0, 0, 0, 1, p.x + tmpArcA[0], 0.56 * sc, p.z + tmpArcA[2], sc, stoneRgb[0] * 0.85, stoneRgb[1] * 0.85, stoneRgb[2] * 0.85);
          packInst(postMesh, zPostN++, 0, 0, 0, 1, p.x + tmpArcB[0], 0.56 * sc, p.z + tmpArcB[2], sc, stoneRgb[0] * 0.85, stoneRgb[1] * 0.85, stoneRgb[2] * 0.85);
          packInst(railBeamMesh, zRailN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, 1.04 * sc, p.z, sc, stoneRgb[0] * 0.96, stoneRgb[1] * 0.94, stoneRgb[2] * 0.88);
        } else if (p.kind === 'fountain' && zFntN + 2 <= 12 && haloN < 40) {
          if (isHeliosScene && p.id === 'zp_fountain') continue;
          hexToLinearRgbInto(p.color || '#38bdf8', tmpIslandCol);
          packInst(fountainBasinMesh, zFntN++, 0, 0, 0, 1, p.x, 0.24 * sc, p.z, sc, stoneRgb[0] * 0.78, stoneRgb[1] * 0.74, stoneRgb[2] * 0.68);
          packInst(fountainBasinMesh, zFntN++, 0, 0, 0, 1, p.x, 0.44 * sc, p.z, sc * 0.80, tmpIslandCol[0] * 0.72, tmpIslandCol[1] * 0.86, tmpIslandCol[2] * 0.94, 0.18);
          if (zStepN < 48) {
            packInst(stepBaseMesh, zStepN++, 0, 0, 0, 1, p.x, 0.72 * sc, p.z, sc * 1.15, COL_BRONZE_BOWL[0] * 0.82, COL_BRONZE_BOWL[1] * 0.78, COL_BRONZE_BOWL[2] * 0.72);
          }
          if (zPostN < 96) {
            packInst(postMesh, zPostN++, 0, 0, 0, 1, p.x, 1.25 * sc, p.z, sc * 1.35, COL_BRONZE_BOWL[0], COL_BRONZE_BOWL[1], COL_BRONZE_BOWL[2]);
          }
          qXYZWFromEulerInto(0.28, t * 0.72, -t * 0.44, tmpQ);
          packInst(haloRingMesh, haloN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, 2.25 * sc, p.z, 0.64 * sc, COL_HALO_GOLD[0], COL_HALO_GOLD[1], COL_HALO_GOLD[2], 0.48);
          if (crysN < 64) {
            qXYZWFromEulerInto(0.2, t * 1.4, 0.1, tmpQ3);
            packInst(crystalMesh, crysN++, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3], p.x, 2.25 * sc + Math.sin(t * 2.2) * 0.16, p.z, 1.05 * sc, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2], 0.95);
          }
          fountainCones.push([p.x, 5.2 * sc, p.z, 0.24 * sc, 1.85 * sc, 5.2 * sc, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2]]);
        } else if (p.kind === 'monolith' && zMonoN < 24) {
          hexToLinearRgbInto(p.color || '#312e81', tmpIslandCol);
          const bob = p.anim === 'float' ? Math.sin(t * 1.6 + ph) * 0.34 : 0;
          const spin = p.anim === 'float' ? t * 0.24 : 0;
          qAxisAngleXYZWInto(0, 1, 0, (p.yaw || 0) + spin, tmpQ);
          packInst(monolithMesh, zMonoN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, p.y + bob, p.z, sc, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2], p.anim === 'float' ? 0.18 : 0.04);
        } else if (p.kind === 'crystal' && crysN < 64) {
          hexToLinearRgbInto(p.color || '#38bdf8', tmpIslandCol);
          const bob = Math.sin(t * 2.2 + ph) * 0.24;
          qXYZWFromEulerInto(0.2, t * 1.1 + ph, 0.15, tmpQ);
          packInst(crystalMesh, crysN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], p.x, p.y + 1.4 + bob, p.z, 1.55 * sc, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2], 0.95);
        } else if (p.kind === 'airship' && zShipHullN < 4) {
          const ay = p.y + Math.sin(t * 1.25 + ph) * 0.35;
          qAxisAngleXYZWInto(0, 1, 0, p.yaw || 0, tmpQShip);
          const pShip = (mesh, arrIdx, lx, ly, lz, qLoc, sMul, col, em = 0.0) => {
            qRotateVecXYZWInto(lx * sc, ly * sc, lz * sc, tmpQShip, tmpShipOff);
            if (qLoc) qMulXYZWInto(tmpQShip, qLoc, tmpQPart);
            else { tmpQPart[0] = tmpQShip[0]; tmpQPart[1] = tmpQShip[1]; tmpQPart[2] = tmpQShip[2]; tmpQPart[3] = tmpQShip[3]; }
            packInst(mesh, arrIdx, tmpQPart[0], tmpQPart[1], tmpQPart[2], tmpQPart[3], p.x + tmpShipOff[0], ay + tmpShipOff[1], p.z + tmpShipOff[2], sc * sMul, col[0], col[1], col[2], em);
          };
          pShip(shipHullMesh, zShipHullN++, 0, 0, 0, null, 1.0, COL_SHIP_MAHOGANY);
          pShip(shipKeelMesh, zShipKeelN++, 0, -0.58, 0, null, 1.0, COL_SHIP_WALNUT);
          pShip(shipDeckMesh, zShipDeckN++, 0, 0.42, 0, null, 1.0, COL_SHIP_TEAK);
          pShip(shipCabinMesh, zShipCabN++, 0, 1.08, -1.8, null, 0.95, COL_SHIP_CABIN);
          pShip(shipMastMesh, zShipMastN++, 0, 2.45, 0.3, null, 1.0, COL_SHIP_MAST);
          pShip(shipSailMesh, zShipSailN++, 0, 2.6, 0.44, null, 0.98 + 0.04 * Math.sin(t * 2.0), COL_SHIP_SAIL, 0.04);
          if (zShipWingN + 2 <= 8 && zShipTurbN + 2 <= 8 && zShipPropN + 2 <= 12) {
            pShip(shipWingMesh, zShipWingN++, -2.0, 0.16, -0.35, null, 1.0, COL_SHIP_BRASS);
            pShip(shipWingMesh, zShipWingN++, 2.0, 0.16, -0.35, null, 1.0, COL_SHIP_BRASS);
            pShip(shipTurbineMesh, zShipTurbN++, -3.05, 0.16, -0.38, null, 1.0, COL_SHIP_BRASS);
            pShip(shipTurbineMesh, zShipTurbN++, 3.05, 0.16, -0.38, null, 1.0, COL_SHIP_BRASS);
            qAxisAngleXYZWInto(0, 0, 1, t * 11.0, tmpQ2);
            pShip(shipPropMesh, zShipPropN++, -3.05, 0.16, -1.42, tmpQ2, 1.0, COL_SHIP_BRASS);
            pShip(shipPropMesh, zShipPropN++, 3.05, 0.16, -1.42, tmpQ2, 1.0, COL_SHIP_BRASS);
          }
        } else if (p.kind === 'mast' && zShipMastN < 12 && zShipSailN < 6 && zShipYardN < 12 && zShipNestN < 8) {
          const billow = 1.0 + 0.06 * Math.sin(t * 2.4 + ph);
          packInst(shipMastMesh, zShipMastN++, 0, 0, 0, 1, p.x, 2.75 * sc, p.z, sc, COL_SHIP_MAST[0], COL_SHIP_MAST[1], COL_SHIP_MAST[2]);
          packInst(shipNestMesh, zShipNestN++, 0, 0, 0, 1, p.x, 4.95 * sc, p.z, sc, COL_SHIP_WALNUT[0], COL_SHIP_WALNUT[1], COL_SHIP_WALNUT[2]);
          qAxisAngleXYZWInto(0, 1, 0, Math.PI * 0.5, tmpQ2);
          packInst(shipYardMesh, zShipYardN++, tmpQ2[0], tmpQ2[1], tmpQ2[2], tmpQ2[3], p.x, 4.25 * sc, p.z - 0.15, sc * 1.15, COL_SHIP_MAST[0], COL_SHIP_MAST[1], COL_SHIP_MAST[2]);
          packInst(shipSailMesh, zShipSailN++, 0, 0, 0, 1, p.x, 3.05 * sc, p.z - 0.25, sc * billow, COL_SHIP_SAIL[0], COL_SHIP_SAIL[1], COL_SHIP_SAIL[2], 0.04);
        } else if (p.kind === 'turbine' && zShipTurbN < 8 && zShipPropN + 2 <= 12 && zShipCrysN < 6) {
          packInst(shipTurbineMesh, zShipTurbN++, 0, 0, 0, 1, p.x, p.y, p.z, sc, COL_SHIP_BRASS[0], COL_SHIP_BRASS[1], COL_SHIP_BRASS[2], 0.12);
          qAxisAngleXYZWInto(0, 0, 1, t * 14.0 + ph, tmpQ2);
          qAxisAngleXYZWInto(0, 0, 1, t * 14.0 + ph + Math.PI * 0.5, tmpQ3);
          packInst(shipPropMesh, zShipPropN++, tmpQ2[0], tmpQ2[1], tmpQ2[2], tmpQ2[3], p.x, p.y, p.z + 1.25, sc, COL_SHIP_BRASS[0], COL_SHIP_BRASS[1], COL_SHIP_BRASS[2], 0.12);
          packInst(shipPropMesh, zShipPropN++, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3], p.x, p.y, p.z + 1.25, sc, COL_SHIP_BRASS[0], COL_SHIP_BRASS[1], COL_SHIP_BRASS[2], 0.12);
          packInst(shipCrystalMesh, zShipCrysN++, 0, 0, 0, 1, p.x, p.y, p.z + 1.48, sc * 0.55, COL_SHIP_PROW[0], COL_SHIP_PROW[1], COL_SHIP_PROW[2], 1.65);
        } else if (p.kind === 'bird' && zBirdN < 48) {
          hexToLinearRgbInto(p.color || '#f8fafc', tmpIslandCol);
          const ang = t * (0.42 + (k % 3) * 0.08) + ph;
          const rad = (p.radius || 16) * (0.75 + 0.25 * Math.sin(t * 0.3 + ph));
          const bx = Math.cos(ang) * rad;
          const bz = Math.sin(ang) * rad;
          const by = p.y + Math.sin(t * 1.9 + ph * 2.0) * 0.75;
          qXYZWFromEulerInto(Math.sin(t * 9.0 + ph) * 0.22, -ang, 0.24, tmpQ);
          packInst(birdMesh, zBirdN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], bx, by, bz, sc, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2], 0.38);
        }
      }

      if (zBaseN > 0) basePlinthMesh.upload(zBaseN);
      if (zStepN > 0) stepBaseMesh.upload(zStepN);
      if (zPilN > 0) pillarMesh.upload(zPilN);
      if (zCapN > 0) capitalRingMesh.upload(zCapN);
      if (zPlinN > 0) plinthMesh.upload(zPlinN);
      if (zBowlN > 0) brazierBowlMesh.upload(zBowlN);
      if (zArchN > 0) archLintelMesh.upload(zArchN);
      if (zTrunkN > 0) treeTrunkMesh.upload(zTrunkN);
      if (zCanopyN > 0) treeCanopyMesh.upload(zCanopyN);
      if (zBldrN > 0) sdfBoulderMesh.upload(zBldrN);

      // Pillar 07: Render intact destructible blocks, tumbling falling blocks & debris shards!
      const dWorld = sim.state.destructibles;
      if (dWorld) {
        for (let i = 0; i < dWorld.blocks.length; i++) {
          const b = dWorld.blocks[i];
          if (!b.intact) continue;
          hexToLinearRgbInto(b.color || '#8b5a2b', tmpIslandCol);
          const em = b.kind === 'mako' ? 0.55 : 0.02;
          const bsc = (b.sx + b.sy + b.sz) / 3.0;
          if (b.kind === 'crate' && zCrateDebN < 190) {
            if (!simreadyMeshes.crate_plywood) {
              packInst(crateDebrisMesh, zCrateDebN++, b.q[0], b.q[1], b.q[2], b.q[3], b.x, b.y, b.z, bsc, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2], em);
            }
          } else if (zStoneDebN < 190) {
            packInst(stoneDebrisMesh, zStoneDebN++, b.q[0], b.q[1], b.q[2], b.q[3], b.x, b.y, b.z, bsc, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2], em);
          }
        }
        for (let i = 0; i < dWorld.debris.length; i++) {
          const f = dWorld.debris[i];
          hexToLinearRgbInto(f.color || '#8b5a2b', tmpIslandCol);
          const em = f.kind === 'mako' ? 0.65 : 0.02;
          if (f.kind === 'crate' && zCrateDebN < 190) {
            packInst(crateDebrisMesh, zCrateDebN++, f.q[0], f.q[1], f.q[2], f.q[3], f.x, f.y, f.z, f.scale, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2], em);
          } else if (zStoneDebN < 190) {
            packInst(stoneDebrisMesh, zStoneDebN++, f.q[0], f.q[1], f.q[2], f.q[3], f.x, f.y, f.z, f.scale, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2], em);
          }
        }
        if (zCrateDebN > 0) crateDebrisMesh.upload(zCrateDebN);
        if (zStoneDebN > 0) stoneDebrisMesh.upload(zStoneDebN);
      }
      if (zHouseN > 0) houseBodyMesh.upload(zHouseN);
      if (zRoofN > 0) houseRoofMesh.upload(zRoofN);
      if (zWinN > 0) houseWinMesh.upload(zWinN);
      if (zGableN > 0) gableRoofMesh.upload(zGableN);
      if (zPedN > 0) pedimentMesh.upload(zPedN);
      if (zDomeN > 0) ribbedDomeMesh.upload(zDomeN);
      if (zStairN > 0) staircaseMesh.upload(zStairN);
      if (zAwnN > 0) awningMesh.upload(zAwnN);
      if (zMillN > 0) windmillBladeMesh.upload(zMillN);
      if (zBridgeN > 0) stoneBridgeMesh.upload(zBridgeN);
      if (zBanPoleN > 0) bannerPoleMesh.upload(zBanPoleN);
      if (zBanClothN > 0) bannerClothMesh.upload(zBanClothN);
      if (zGearN > 0) gearMesh.upload(zGearN);
      if (zPipeN > 0) pipeMesh.upload(zPipeN);
      if (zPostN > 0) postMesh.upload(zPostN);
      if (zRailN > 0) railBeamMesh.upload(zRailN);
      if (zFntN > 0) fountainBasinMesh.upload(zFntN);
      if (zMonoN > 0) monolithMesh.upload(zMonoN);
      if (zBirdN > 0) birdMesh.upload(zBirdN);
      if (zShipHullN > 0) shipHullMesh.upload(zShipHullN);
      if (zShipKeelN > 0) shipKeelMesh.upload(zShipKeelN);
      if (zShipDeckN > 0) shipDeckMesh.upload(zShipDeckN);
      if (zShipCabN > 0) shipCabinMesh.upload(zShipCabN);
      if (zShipMastN > 0) shipMastMesh.upload(zShipMastN);
      if (zShipYardN > 0) shipYardMesh.upload(zShipYardN);
      if (zShipNestN > 0) shipNestMesh.upload(zShipNestN);
      if (zShipSailN > 0) shipSailMesh.upload(zShipSailN);
      if (zShipSailSmN > 0) shipSailSmallMesh.upload(zShipSailSmN);
      if (zShipWingN > 0) shipWingMesh.upload(zShipWingN);
      if (zShipTurbN > 0) shipTurbineMesh.upload(zShipTurbN);
      if (zShipPropN > 0) shipPropMesh.upload(zShipPropN);
      if (zShipCrysN > 0) shipCrystalMesh.upload(zShipCrysN);
    }

    qXYZWFromEulerInto(-Math.PI * 0.5, 0, 0, tmpQ2);

    // Boss Seraphic Halo Rings (only full 3D sanctuary / battle / end_of_time)
    if (!isFixedZone && (eraId === 'inf' || isBattle)) {
      const mainRgb = brkHalo ? COL_HALO_DIM : (ruin > 0.3 ? COL_HALO_RUIN : COL_HALO_GOLD);
      qXYZWFromEulerInto(0, 0, t * (brkHalo ? 0.02 : 0.20), tmpQ);
      packInst(haloRingMesh, haloN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], 0, 2.95, -5.8, 1.45, mainRgb[0], mainRgb[1], mainRgb[2], brkHalo ? 0.04 : 0.78);

      const rightCol = brkRight ? COL_HALO_DIM : COL_HALO_CYAN;
      qXYZWFromEulerInto(0.32, t * (brkRight ? 0.02 : 0.18), -t * 0.28, tmpQ);
      packInst(haloRingMesh, haloN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], 0, 2.95, -5.8, 1.12, rightCol[0], rightCol[1], rightCol[2], brkRight ? 0.02 : 0.65);

      if (eraId === 'inf') {
        const lCol = brkLeft ? COL_HALO_DIM : COL_HALO_MINT;
        qXYZWFromEulerInto(-0.28, brkLeft ? 0 : -t * 0.20, brkLeft ? 0.4 : t * 0.24, tmpQ);
        packInst(haloRingMesh, haloN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], -1.6, 2.85, -5.6, 0.62, lCol[0], lCol[1], lCol[2], brkLeft ? 0.02 : 0.62);
      }
    }

    if (isExplore && !isZoneWorld) {
      if (!isFixedZone) {
        const gateYaw = eraId === 'inf' ? Math.PI : 0;
        qXYZWFromEulerInto(0, gateYaw, t * 0.58, tmpQ);
        packInst(haloRingMesh, haloN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], gx, 2.35, gz, 1.08, 1.0, 0.80, 0.24, 1.25);
        qXYZWFromEulerInto(0.24, gateYaw + t * 0.52, -t * 0.80, tmpQ);
        packInst(haloRingMesh, haloN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], gx, 2.35, gz, 0.86, 0.22, 0.92, 1.0, 1.15);
        qXYZWFromEulerInto(-0.32, gateYaw - t * 0.46, t * 0.98, tmpQ);
        packInst(haloRingMesh, haloN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], gx, 2.35, gz, 0.64, 0.78, 0.42, 1.0, 1.05);
      }
    }
    if (isExplore) {
      if (isZoneWorld && exploreExits) {
        for (let i = 0; i < exploreExits.length; i++) {
          const ex = exploreExits[i];
          if (Math.hypot(ex.x - cam.eye[0], ex.z - cam.eye[2]) < 5.5) continue;
          const isSky = ex.kind === 'sky';
          const ey = isSky ? 2.15 : 2.35;
          const eYaw = Math.atan2(cam.eye[0] - ex.x, cam.eye[2] - ex.z);
          if (haloN + 2 <= 40) {
            qXYZWFromEulerInto(0, eYaw, t * 0.75, tmpQ);
            packInst(haloRingMesh, haloN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], ex.x, ey, ex.z, 0.92, isSky ? 1.0 : 0.22, isSky ? 0.82 : 0.92, isSky ? 0.24 : 1.0, 1.25);
            qXYZWFromEulerInto(-Math.PI * 0.5, 0, t * 0.55, tmpQ2);
            packInst(haloRingMesh, haloN++, tmpQ2[0], tmpQ2[1], tmpQ2[2], tmpQ2[3], ex.x, 0.08, ex.z, 1.05, isSky ? 1.0 : 0.22, isSky ? 0.82 : 0.92, isSky ? 0.24 : 1.0, 0.85);
            qXYZWFromEulerInto(-Math.PI * 0.5, 0, 0, tmpQ2);
          }
        }
      }

      // Grounded 3D Treasure Chests (both fixed-camera zones & legacy eras)
      const chestList = exploreChests || (legacyInteractables ? legacyInteractables.filter((x) => x.kind === 'chest') : null);
      if (chestList) {
        for (let i = 0; i < chestList.length; i++) {
          const it = chestList[i];
          const opened = Boolean(sim.state.openedChests?.has(it.id));
          const yaw = Math.atan2(sim.state.playerX - it.x, sim.state.playerZ - it.z);
          qXYZWFromEulerInto(0, yaw, 0, tmpQ);
          const bc = opened ? COL_CHEST_OPEN : COL_CHEST_SHUT;
          const lc = opened ? COL_LID_OPEN : COL_LID_SHUT;
          qXYZWFromEulerInto(opened ? -0.95 : 0.0, yaw, 0, tmpQ3);
          const openBack = opened ? 0.14 : 0.0;
          packInst(chestBaseMesh, chBaseN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], it.x, 0.154, it.z, 0.56, bc[0], bc[1], bc[2], 0.0);
          packInst(chestLidMesh, chLidN++, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3], it.x - Math.sin(yaw) * openBack, opened ? 0.34 : 0.277, it.z - Math.cos(yaw) * openBack, 0.56, lc[0], lc[1], lc[2], opened ? 0.0 : 0.04);
          if (!opened && !isFixedZone) {
            packInst(haloRingMesh, haloN++, tmpQ2[0], tmpQ2[1], tmpQ2[2], tmpQ2[3], it.x, 0.04, it.z, 0.42 + Math.sin(t * 2.4) * 0.02, 0.98, 0.80, 0.28, 0.72);
          }
        }
      }

      // Spinning floating Draw Crystals (refined faceted jewels!)
      const drawList = exploreDraws || (legacyInteractables ? legacyInteractables.filter((x) => x.kind === 'draw') : null);
      if (drawList) {
        for (let i = 0; i < drawList.length; i++) {
          const it = drawList[i];
          if (sim.state.drainedPoints?.has(it.id)) continue;
          const dc = DRAW_SPELL_COLORS[it.spell] || COL_HALO_CYAN;
          const bob = Math.sin(t * 2.6 + it.x) * 0.10;
          qXYZWFromEulerInto(0.25, t * 1.4, 0.15, tmpQ);
          packInst(crystalMesh, crysN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], it.x, 0.86 + bob, it.z, 0.46, dc[0], dc[1], dc[2], 0.58);
          qXYZWFromEulerInto(-0.3, -t * 1.9, 0.4, tmpQ);
          packInst(crystalMesh, crysN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], it.x + Math.cos(t * 1.8) * 0.22, 0.72 - bob * 0.5, it.z + Math.sin(t * 1.8) * 0.22, 0.20, 0.88, 0.96, 1.0, 0.48);
          qXYZWFromEulerInto(0.4, t * 2.1, -0.35, tmpQ);
          packInst(crystalMesh, crysN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], it.x - Math.cos(t * 1.8) * 0.22, 0.98 - bob * 0.5, it.z - Math.sin(t * 1.8) * 0.22, 0.20, dc[0], dc[1], dc[2], 0.48);
          if (!isFixedZone) packInst(haloRingMesh, haloN++, tmpQ2[0], tmpQ2[1], tmpQ2[2], tmpQ2[3], it.x, 0.04, it.z, 0.38 + Math.sin(t * 3.1) * 0.03, dc[0], dc[1], dc[2], 0.80);
        }
      }

      // Delicate shadow-catcher pools handle fixed-zone exits & field enemies cleanly without giant 3D torus rings!
      if (fieldEnemyBuf.active && !isFixedZone) {
        const wc = fieldEnemyBuf.isBossEra ? COL_WARN_BOSS : COL_WARN_MOB;
        packInst(haloRingMesh, haloN++, tmpQ2[0], tmpQ2[1], tmpQ2[2], tmpQ2[3], fieldEnemyBuf.x, 0.05, fieldEnemyBuf.z, fieldEnemyBuf.isBossEra ? 1.15 : 0.68, wc[0], wc[1], wc[2], 0.85);
      }
    }

    if (summonOn) {
      const sp = 1.0 - clamp(summonTimer / 3.2, 0, 1);
      const flare = Math.sin(sp * Math.PI);
      qXYZWFromEulerInto(0, 0, t * 0.9, tmpQ);
      packInst(haloRingMesh, haloN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], 0, 3.6, -4.4, 1.75 + flare * 0.55, 0.24, 0.92, 1.0, 1.55 * flare);
      qXYZWFromEulerInto(0.35, t * 0.6, -t * 1.15, tmpQ);
      packInst(haloRingMesh, haloN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], 0, 3.6, -4.4, 1.25 + flare * 0.35, 1.0, 0.82, 0.28, 1.38 * flare);
    }

    if (wingBreakTimer > 0) {
      const bp = 1.0 - clamp(wingBreakTimer / 1.6, 0, 1);
      const ox = brokenSide === 'left' ? -2.8 : brokenSide === 'right' ? 2.8 : 0.0;
      const oy = brokenSide === 'halo' ? 4.2 : 2.5;
      const oz = -3.2;
      const dirX = brokenSide === 'left' ? -1 : brokenSide === 'right' ? 1 : 0;
      const col = brokenSide === 'left' ? COL_BREAK_L : brokenSide === 'right' ? COL_BREAK_R : COL_BREAK_H;
      for (let i = 0; i < 12 && crysN < 48; i++) {
        const speed = 2.4 + hash01(i * 11.7) * 4.2;
        const vx = (dirX * 0.8 + (hash01(i * 3.1) - 0.5) * 1.6) * speed;
        const vy = (0.45 + hash01(i * 5.7) * 1.15) * speed;
        const vz = (hash01(i * 7.3) - 0.2) * speed * 0.8;
        qXYZWFromEulerInto(t * 7 + i, t * 5 + i * 2, i, tmpQ);
        packInst(crystalMesh, crysN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], ox + vx * bp, Math.max(0.15, oy + vy * bp - 4.8 * bp * bp), oz + vz * bp, 0.42 * (1.0 - bp * 0.65), col[0], col[1], col[2], 2.0 * (1.0 - bp * 0.5));
      }
    }

    // Fluttering Verlet Cloth Banners (0 & 1: royal sanctuary standards, 2 & 3: Epoch-Invincible deck pennants)
    let vBanSegN = 0;
    let vBanPoleN = 0;
    let vBanBarN = 0;
    if (!isFixedZone) {
      const banMainCol = eraId === '600'
        ? COL_BAN_CRIMSON
        : eraId === '1999'
        ? COL_BAN_TEAL
        : eraId === 'inf'
        ? (ruin > 0.30 ? COL_BAN_CRIMSON : COL_BAN_INDIGO)
        : COL_BAN_COBALT;
      if (!isZoneWorld || zone?.id === 'zeal_plaza') {
        const bx = isZoneWorld ? 4.8 : 6.3;
        const bz = isZoneWorld ? -7.2 : -5.0;
        qAxisAngleXYZWInto(0, 1, 0, Math.PI * 0.5, tmpQ2);
        packInst(heroBannerPoleMesh, vBanPoleN++, 0, 0, 0, 1, -bx, 2.22, bz, 1.0, COL_BRONZE_BOWL[0], COL_BRONZE_BOWL[1], COL_BRONZE_BOWL[2]);
        packInst(heroBannerPoleMesh, vBanPoleN++, 0, 0, 0, 1,  bx, 2.22, bz, 1.0, COL_BRONZE_BOWL[0], COL_BRONZE_BOWL[1], COL_BRONZE_BOWL[2]);
        packInst(heroBannerBarMesh, vBanBarN++, tmpQ2[0], tmpQ2[1], tmpQ2[2], tmpQ2[3], -bx, 4.16, bz, 1.0, COL_BAN_GOLD[0], COL_BAN_GOLD[1], COL_BAN_GOLD[2], 0.12);
        packInst(heroBannerBarMesh, vBanBarN++, tmpQ2[0], tmpQ2[1], tmpQ2[2], tmpQ2[3],  bx, 4.16, bz, 1.0, COL_BAN_GOLD[0], COL_BAN_GOLD[1], COL_BAN_GOLD[2], 0.12);
        vBanSegN = packBannerChain(0, -bx, 4.15, bz, null, 1.0, banMainCol, COL_BAN_GOLD, false, vBanSegN);
        vBanSegN = packBannerChain(1,  bx, 4.15, bz, null, 1.0, banMainCol, COL_BAN_GOLD, false, vBanSegN);
      } else if (zone?.id === 'epoch_deck') {
        vBanSegN = packBannerChain(2, -2.75, 5.55, -8.65, null, 1.15, COL_BAN_CRIMSON, COL_BAN_GOLD, true, vBanSegN);
        vBanSegN = packBannerChain(3,  2.75, 5.55, -8.65, null, 1.15, COL_BAN_COBALT, COL_BAN_GOLD, true, vBanSegN);
      }
    }

    if (gemN > 0) brazierGemMesh.upload(gemN);
    if (haloN > 0) haloRingMesh.upload(haloN);
    if (chBaseN > 0) chestBaseMesh.upload(chBaseN);
    if (chLidN > 0) chestLidMesh.upload(chLidN);
    if (crysN > 0) crystalMesh.upload(crysN);
    if (vBanPoleN > 0) heroBannerPoleMesh.upload(vBanPoleN);
    if (vBanBarN > 0) heroBannerBarMesh.upload(vBanBarN);
    if (vBanSegN > 0) verletBannerMesh.upload(vBanSegN);

    tmpPl1Pos[0] = pLightPosBuf[0]; tmpPl1Pos[1] = pLightPosBuf[1]; tmpPl1Pos[2] = pLightPosBuf[2];
    tmpPl1Col[0] = pLightColBuf[0]; tmpPl1Col[1] = pLightColBuf[1]; tmpPl1Col[2] = pLightColBuf[2];
    tmpPl2Pos[0] = brazierPosBuf[0]; tmpPl2Pos[1] = brazierPosBuf[1]; tmpPl2Pos[2] = brazierPosBuf[2];
    tmpPl2Col[0] = brazierColBuf[0]; tmpPl2Col[1] = brazierColBuf[1]; tmpPl2Col[2] = brazierColBuf[2];
    for (let i = 0; i < allInstMeshes.length; i++) {
      allInstMeshes[i].setPointLight(tmpPl1Pos, tmpPl1Col);
      allInstMeshes[i].setPointLight2(tmpPl2Pos, tmpPl2Col);
    }
    for (let i = 0; i < heroWeaponMeshes.length; i++) {
      heroWeaponMeshes[i].setPointLight(tmpPl1Pos, tmpPl1Col);
      heroWeaponMeshes[i].setPointLight2(tmpPl2Pos, tmpPl2Col);
    }

    if (isZoneWorld) {
      if (zBaseN > 0) { basePlinthMesh.draw(zBaseN, cam, t); frameDrawCalls++; frameTris += zBaseN * 44; }
      if (zStepN > 0) { stepBaseMesh.draw(zStepN, cam, t); frameDrawCalls++; frameTris += zStepN * 72; }
      if (zPilN > 0) { pillarMesh.draw(zPilN, cam, t); frameDrawCalls++; frameTris += zPilN * 512; }
      if (zCapN > 0) { capitalRingMesh.draw(zCapN, cam, t); frameDrawCalls++; frameTris += zCapN * 72; }
      if (zPlinN > 0) { plinthMesh.draw(zPlinN, cam, t); frameDrawCalls++; frameTris += zPlinN * 44; }
      if (zBowlN > 0) { brazierBowlMesh.draw(zBowlN, cam, t); frameDrawCalls++; frameTris += zBowlN * 72; }
      if (zArchN > 0) { archLintelMesh.draw(zArchN, cam, t); frameDrawCalls++; frameTris += zArchN * 44; }
      if (zTrunkN > 0) { treeTrunkMesh.draw(zTrunkN, cam, t); frameDrawCalls++; frameTris += zTrunkN * 40; }
      if (zCanopyN > 0) { treeCanopyMesh.draw(zCanopyN, cam, t); frameDrawCalls++; frameTris += zCanopyN * 240; }
      if (zBldrN > 0) { sdfBoulderMesh.draw(zBldrN, cam, t); frameDrawCalls++; frameTris += zBldrN * 320; }
      if (zCrateDebN > 0) { crateDebrisMesh.draw(zCrateDebN, cam, t); frameDrawCalls++; frameTris += zCrateDebN * 44; }
      if (zStoneDebN > 0) { stoneDebrisMesh.draw(zStoneDebN, cam, t); frameDrawCalls++; frameTris += zStoneDebN * 44; }
      if (zHouseN > 0) { houseBodyMesh.draw(zHouseN, cam, t); frameDrawCalls++; frameTris += zHouseN * 44; }
      if (zRoofN > 0) { houseRoofMesh.draw(zRoofN, cam, t); frameDrawCalls++; frameTris += zRoofN * 16; }
      if (zWinN > 0) { houseWinMesh.draw(zWinN, cam, t); frameDrawCalls++; frameTris += zWinN * 44; }
      if (zGableN > 0) { gableRoofMesh.draw(zGableN, cam, t); frameDrawCalls++; frameTris += zGableN * 36; }
      if (zPedN > 0) { pedimentMesh.draw(zPedN, cam, t); frameDrawCalls++; frameTris += zPedN * 44; }
      if (zDomeN > 0) { ribbedDomeMesh.draw(zDomeN, cam, t); frameDrawCalls++; frameTris += zDomeN * 896; }
      if (zStairN > 0) { staircaseMesh.draw(zStairN, cam, t); frameDrawCalls++; frameTris += zStairN * 108; }
      if (zAwnN > 0) { awningMesh.draw(zAwnN, cam, t); frameDrawCalls++; frameTris += zAwnN * 48; }
      if (zMillN > 0) { windmillBladeMesh.draw(zMillN, cam, t); frameDrawCalls++; frameTris += zMillN * 96; }
      if (zBridgeN > 0) { stoneBridgeMesh.draw(zBridgeN, cam, t); frameDrawCalls++; frameTris += zBridgeN * 360; }
      if (zBanPoleN > 0) { bannerPoleMesh.draw(zBanPoleN, cam, t); frameDrawCalls++; frameTris += zBanPoleN * 32; }
      if (zBanClothN > 0) { bannerClothMesh.draw(zBanClothN, cam, t); frameDrawCalls++; frameTris += zBanClothN * 44; }
      if (zGearN > 0) { gearMesh.draw(zGearN, cam, t); frameDrawCalls++; frameTris += zGearN * 420; }
      if (zPipeN > 0) { pipeMesh.draw(zPipeN, cam, t); frameDrawCalls++; frameTris += zPipeN * 160; }
      if (zPostN > 0) { postMesh.draw(zPostN, cam, t); frameDrawCalls++; frameTris += zPostN * 32; }
      if (zRailN > 0) { railBeamMesh.draw(zRailN, cam, t); frameDrawCalls++; frameTris += zRailN * 44; }
      if (zFntN > 0) { fountainBasinMesh.draw(zFntN, cam, t); frameDrawCalls++; frameTris += zFntN * 96; }
      if (zMonoN > 0) { monolithMesh.draw(zMonoN, cam, t); frameDrawCalls++; frameTris += zMonoN * 44; }
      if (zBirdN > 0) { birdMesh.draw(zBirdN, cam, t); frameDrawCalls++; frameTris += zBirdN * 4; }
      for (let i = 0; i < skyInstMeshes.length; i++) {
        skyInstMeshes[i].setPointLight(tmpPl1Pos, tmpPl1Col);
      }
      if (zShipHullN > 0) { shipHullMesh.draw(zShipHullN, cam, t); frameDrawCalls++; frameTris += zShipHullN * 240; }
      if (zShipKeelN > 0) { shipKeelMesh.draw(zShipKeelN, cam, t); frameDrawCalls++; frameTris += zShipKeelN * 44; }
      if (zShipDeckN > 0) { shipDeckMesh.draw(zShipDeckN, cam, t); frameDrawCalls++; frameTris += zShipDeckN * 44; }
      if (zShipCabN > 0) { shipCabinMesh.draw(zShipCabN, cam, t); frameDrawCalls++; frameTris += zShipCabN * 44; }
      if (zShipMastN > 0) { shipMastMesh.draw(zShipMastN, cam, t); frameDrawCalls++; frameTris += zShipMastN * 40; }
      if (zShipYardN > 0) { shipYardMesh.draw(zShipYardN, cam, t); frameDrawCalls++; frameTris += zShipYardN * 32; }
      if (zShipNestN > 0) { shipNestMesh.draw(zShipNestN, cam, t); frameDrawCalls++; frameTris += zShipNestN * 48; }
      if (zShipSailN > 0) { shipSailMesh.draw(zShipSailN, cam, t); frameDrawCalls++; frameTris += zShipSailN * 320; }
      if (zShipSailSmN > 0) { shipSailSmallMesh.draw(zShipSailSmN, cam, t); frameDrawCalls++; frameTris += zShipSailSmN * 192; }
      if (zShipWingN > 0) { shipWingMesh.draw(zShipWingN, cam, t); frameDrawCalls++; frameTris += zShipWingN * 44; }
      if (zShipTurbN > 0) { shipTurbineMesh.draw(zShipTurbN, cam, t); frameDrawCalls++; frameTris += zShipTurbN * 56; }
      if (zShipPropN > 0) { shipPropMesh.draw(zShipPropN, cam, t); frameDrawCalls++; frameTris += zShipPropN * 44; }
      if (zShipCrysN > 0) { shipCrystalMesh.draw(zShipCrysN, cam, t); frameDrawCalls++; frameTris += zShipCrysN * 8; }

      // CC-BY-4.0 NVIDIA SimReady static PBR props + destructible wooden crates upgraded to real glTF 2.0
      if (zone) {
        const srCrate = simreadyMeshes.crate_plywood;
        const dW = sim.state.destructibles;
        if (srCrate && dW) {
          const cb = srCrate.bounds;
          const bw = Math.max(cb.width, 1e-4), bh = Math.max(cb.height, 1e-4), bd = Math.max(cb.depth, 1e-4);
          for (let i = 0; i < dW.blocks.length; i++) {
            const b = dW.blocks[i];
            if (!b.intact || b.kind !== 'crate') continue;
            // Convert [qx,qy,qz,qw] -> [qw,qx,qy,qz] and rotate grounded bottom offset around COM
            const qx = b.q[0], qy = b.q[1], qz = b.q[2], qw = b.q[3];
            const hy = -0.5 * b.sy;
            const tx0 = -2.0 * (qz * hy);
            const ty0 = 0.0;
            const tz0 = 2.0 * (qx * hy);
            const ox = qw * tx0 + (qy * tz0 - qz * ty0);
            const oy = hy + qw * ty0 + (qz * tx0 - qx * tz0);
            const oz = qw * tz0 + (qx * ty0 - qy * tx0);
            srPose7[0] = qw; srPose7[1] = qx; srPose7[2] = qy; srPose7[3] = qz;
            srPose7[4] = b.x + ox; srPose7[5] = b.y + oy; srPose7[6] = b.z + oz;
            srScale3[0] = b.sx / bw; srScale3[1] = b.sy / bh; srScale3[2] = b.sz / bd;
            drawSimReadyProp(srCrate, srPose7, srScale3, eraId, theme, null);
          }
        }
        const props = zone.simreadyProps;
        if (props && props.length > 0) {
          for (let i = 0; i < props.length; i++) {
            const p = props[i];
            const entry = simreadyMeshes[p.id];
            if (!entry) continue;
            const yaw = p.yaw || 0;
            const half = yaw * 0.5;
            srPose7[0] = Math.cos(half); srPose7[1] = 0; srPose7[2] = Math.sin(half); srPose7[3] = 0;
            srPose7[4] = p.x; srPose7[5] = p.y || 0; srPose7[6] = p.z;
            const s = (p.targetH || 1.0) / Math.max(entry.bounds.height, 1e-4);
            srScale3[0] = s * (p.sx || 1);
            srScale3[1] = s * (p.sy || 1);
            srScale3[2] = s * (p.sz || 1);
            const isCandle = p.id === 'decor_candle' || p.id === 'altar_candles';
            drawSimReadyProp(entry, srPose7, srScale3, eraId, theme, p.tint || null, isCandle ? 0.08 : 0, isCandle ? 0.05 : 0, isCandle ? 0.02 : 0);
          }
        }
      }
    } else if (!isFixedZone && !isHeliosScene) {
      if (cachedBaseN > 0) { basePlinthMesh.draw(cachedBaseN, cam, t); frameDrawCalls++; frameTris += cachedBaseN * 44; }
      if (cachedStepN > 0) { stepBaseMesh.draw(cachedStepN, cam, t); frameDrawCalls++; frameTris += cachedStepN * 72; }
      if (cachedPilN > 0) { pillarMesh.draw(cachedPilN, cam, t); frameDrawCalls++; frameTris += cachedPilN * 512; }
      if (cachedCapN > 0) { capitalRingMesh.draw(cachedCapN, cam, t); frameDrawCalls++; frameTris += cachedCapN * 72; }
      if (cachedPlinN > 0) { plinthMesh.draw(cachedPlinN, cam, t); frameDrawCalls++; frameTris += cachedPlinN * 44; }
      if (cachedBowlN > 0) { brazierBowlMesh.draw(cachedBowlN, cam, t); frameDrawCalls++; frameTris += cachedBowlN * 72; }
    }
    if (isHeliosScene) {
      const cathScale = isExplore ? 1.42 : 1.0;
      const cathZOff = isExplore ? -2.0 : 0.0;
      gl.enable(gl.CULL_FACE);
      beginHeliosPbrPass(mood, t, coreSurge, isExplore ? 0.78 : 0.92);
      // Monumental ribbed Cathedral-Foundry nave, overhead catwalks & rear 12-sided orbital bulkhead aperture
      setHeliosTransform(0.0, 0.0, cathZOff, 0, 0, 0, cathScale);
      drawHeliosMesh(cathedralVaos.shell, 1, heliosTintWhite);
      drawHeliosMesh(cathedralVaos.titanium, 0, heliosTintTitanium);
      drawHeliosMesh(cathedralVaos.gold, 2, heliosTintGold);
      drawHeliosMesh(cathedralVaos.lights, 5, heliosTintWhite);
      // Recessed Chrono-Core emitter well & bollards
      if (hasHeliosCore) {
        const coreScale = isTitle ? 0.86 : (isBattle ? 0.92 : (zone?.id === 'zeal_plaza' ? 0.90 : 0.92));
        const spinMul = 1.0 + coreSurge * 1.45;
        const bob = Math.sin(t * 1.35) * 0.09;
        setHeliosTransform(coreBaseX, 0.0, coreBaseZ, 0, 0, 0, corePedScale);
        drawHeliosMesh(pedestalVaos.steel, 1, heliosTintWhite);
        drawHeliosMesh(pedestalVaos.titanium, 0, heliosTintTitanium);
        drawHeliosMesh(pedestalVaos.gold, 2, heliosTintGold);
        drawHeliosMesh(pedestalVaos.glow, 5, heliosTintWhite);
        // Inner swirling blackbody plasma Chrono-Core + plasma containment lattice
        setHeliosTransform(coreBaseX, coreCenterY + bob, coreBaseZ, t * 0.22 * spinMul, t * 0.42 * spinMul, 0, coreScale);
        drawHeliosMesh(coreAssemblyVaos.coreInner, 4, heliosTintWhite);
        setHeliosTransform(coreBaseX, coreCenterY + bob, coreBaseZ, -t * 0.16 * spinMul, -t * 0.28 * spinMul, t * 0.11 * spinMul, coreScale);
        drawHeliosMesh(coreAssemblyVaos.coreShell, 4, heliosTintWhite);
        // 3 counter-rotating gyroscopic stabilizer rings
        setHeliosTransform(coreBaseX, coreCenterY + bob, coreBaseZ, 0.48 + t * 0.56 * spinMul, t * 0.34 * spinMul, 0.18, coreScale);
        drawHeliosMesh(coreAssemblyVaos.gimbalRingA, 0, heliosTintTitanium);
        setHeliosTransform(coreBaseX, coreCenterY + bob, coreBaseZ, -0.36 + t * 0.18 * spinMul, -t * 0.42 * spinMul, 0.62 - t * 0.38 * spinMul, coreScale);
        drawHeliosMesh(coreAssemblyVaos.gimbalRingB, 2, heliosTintGold);
        setHeliosTransform(coreBaseX, coreCenterY + bob, coreBaseZ, 0.22 - t * 0.24 * spinMul, t * 0.20 * spinMul, -0.44 + t * 0.26 * spinMul, coreScale);
        drawHeliosMesh(coreAssemblyVaos.gimbalRingC, 1, heliosTintWhite);
      }
      gl.bindVertexArray(null);
    }
    if (haloN > 0) { haloRingMesh.draw(haloN, cam, t); frameDrawCalls++; frameTris += haloN * 960; }
    if (gemN > 0) { brazierGemMesh.draw(gemN, cam, t); frameDrawCalls++; frameTris += gemN * 280; }
    if (chBaseN > 0) { chestBaseMesh.draw(chBaseN, cam, t); frameDrawCalls++; frameTris += chBaseN * 192; }
    if (chLidN > 0) { chestLidMesh.draw(chLidN, cam, t); frameDrawCalls++; frameTris += chLidN * 112; }
    if (crysN > 0) { crystalMesh.draw(crysN, cam, t); frameDrawCalls++; frameTris += crysN * 8; }
    if (vBanPoleN > 0) { heroBannerPoleMesh.draw(vBanPoleN, cam, t); frameDrawCalls++; frameTris += vBanPoleN * 40; }
    if (vBanBarN > 0) { heroBannerBarMesh.draw(vBanBarN, cam, t); frameDrawCalls++; frameTris += vBanBarN * 32; }
    if (vBanSegN > 0) { verletBannerMesh.draw(vBanSegN, cam, t); frameDrawCalls++; frameTris += vBanSegN * VERLET_BANNER_SEG_TRIS; }

    // 4. Articulated GPU-DQS Party Heroes with Coherent 1H & 2H IK Weapon Grips (ALL Modes!)
    let bladeDrawn = false;
    const computeCoherentAxis = (bonePositions, hx, hy, hz, yaw, scale, isRight, fallbackX, fallbackY, fallbackZ, w2H, outDir) => {
      const handIdx = isRight ? 12 : 8;
      const foreIdx = isRight ? 11 : 7;
      boneWorldPosInto(bonePositions, handIdx, hx, hy, hz, yaw, scale, isRight ? tmpHand : tmpHandL);
      boneWorldPosInto(bonePositions, foreIdx, hx, hy, hz, yaw, scale, isRight ? tmpFore : tmpForeL);
      const hPos = isRight ? tmpHand : tmpHandL;
      const fPos = isRight ? tmpFore : tmpForeL;
      // 1H direction follows actual forearm motion blended with natural wrist cant
      rotYVecInto(fallbackX, fallbackY, fallbackZ, yaw, outDir);
      const fx = hPos[0] - fPos[0], fy = hPos[1] - fPos[1], fz = hPos[2] - fPos[2];
      const fl = Math.hypot(fx, fy, fz) || 1;
      outDir[0] = (fx / fl) * 0.48 + outDir[0] * 0.52;
      outDir[1] = (fy / fl) * 0.48 + outDir[1] * 0.52;
      outDir[2] = (fz / fl) * 0.48 + outDir[2] * 0.52;
      norm3Into(outDir[0], outDir[1], outDir[2], outDir);
      // 2H direction locks cleanly along the vector between BOTH palm bones!
      if (w2H > 0.05) {
        boneWorldPosInto(bonePositions, 12, hx, hy, hz, yaw, scale, tmpHand);
        boneWorldPosInto(bonePositions, 8, hx, hy, hz, yaw, scale, tmpHandL);
        tmpDir2H[0] = tmpHand[0] - tmpHandL[0];
        tmpDir2H[1] = tmpHand[1] - tmpHandL[1];
        tmpDir2H[2] = tmpHand[2] - tmpHandL[2];
        const l2h = Math.hypot(tmpDir2H[0], tmpDir2H[1], tmpDir2H[2]);
        if (l2h > 0.08) {
          tmpDir2H[0] /= l2h; tmpDir2H[1] /= l2h; tmpDir2H[2] /= l2h;
          outDir[0] += (tmpDir2H[0] - outDir[0]) * w2H;
          outDir[1] += (tmpDir2H[1] - outDir[1]) * w2H;
          outDir[2] += (tmpDir2H[2] - outDir[2]) * w2H;
          norm3Into(outDir[0], outDir[1], outDir[2], outDir);
        }
      }
      return outDir;
    };

    const dlgGesture = sim.state?.dialogueGesture;
    const dlgActive = Boolean(dlgGesture?.active);
    const dlgMood = dlgGesture?.mood || 'explain';
    const dlgSpeaker = dlgGesture?.speakerId || '';

    for (let i = 0; i < heroCount; i++) {
      const hp = heroSlotsBuf[i];
      const entry = actors[hp.id];
      if (!entry) { ensureActor(hp.id); continue; }
      heroAnimCtx.slotKey = `hero:${hp.id}`;
      heroAnimCtx.x = hp.x;
      heroAnimCtx.z = hp.z;
      heroAnimCtx.yaw = hp.yaw;
      heroAnimCtx.isBattle = isBattle;
      heroAnimCtx.isTitle = isTitle;
      heroAnimCtx.isVictory = isVictory;
      heroAnimCtx.isSprinting = Boolean(isExplore && sim.state.sprinting);
      heroAnimCtx.isEnemy = false;
      heroAnimCtx.atkAnim = hp.hero?.atkAnim || 0;
      heroAnimCtx.dialogueActive = dlgActive;
      heroAnimCtx.dialogueMood = dlgMood;
      const pose = drawActorEntry(entry, hp.id, hp.clip, t + i * 0.17, hp.x, 0.0, hp.z, hp.yaw, 1.0, eraId, theme, summonOn, 0.0, false, heroAnimCtx);
      if (!pose) continue;
      const w2H = pose.twoHandWeight || 0;

      if (hp.id === 'cael') {
        const atkBoost = hp.hero.atkAnim > 0 ? 1.0 : 0.0;
        computeCoherentAxis(pose.bonePositions, hp.x, entry.groundY, hp.z, hp.yaw, entry.scale, true,
          isBattle ? (0.36 + atkBoost * 0.24) : 0.26,
          isBattle ? (0.12 - atkBoost * 0.18) : -0.46,
          isBattle ? 0.88 : 0.72,
          w2H, tmpDir);
        kBladeS[0] = tmpHand[0] + tmpDir[0] * 0.14; kBladeS[1] = tmpHand[1] + tmpDir[1] * 0.14; kBladeS[2] = tmpHand[2] + tmpDir[2] * 0.14;
        kBladeE[0] = tmpHand[0] + tmpDir[0] * 1.16; kBladeE[1] = tmpHand[1] + tmpDir[1] * 1.16; kBladeE[2] = tmpHand[2] + tmpDir[2] * 1.16;
        qXYZWFromZToDirInto(tmpDir[0], tmpDir[1], tmpDir[2], tmpQ3);
        packInst(hiltMesh, 0, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3],
          tmpHand[0] - tmpDir[0] * 0.11, tmpHand[1] - tmpDir[1] * 0.11, tmpHand[2] - tmpDir[2] * 0.11,
          1.0, COL_HILT[0], COL_HILT[1], COL_HILT[2]);
        hiltMesh.upload(1); hiltMesh.draw(1, cam, t);
        packInst(gunbladeGuardMesh, 0, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3],
          tmpHand[0] + tmpDir[0] * 0.06, tmpHand[1] + tmpDir[1] * 0.06, tmpHand[2] + tmpDir[2] * 0.06,
          1.0, COL_GB_GUARD[0], COL_GB_GUARD[1], COL_GB_GUARD[2]);
        gunbladeGuardMesh.upload(1); gunbladeGuardMesh.draw(1, cam, t);
        packInst(gunbladeCylMesh, 0, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3],
          tmpHand[0] + tmpDir[0] * 0.08, tmpHand[1] + tmpDir[1] * 0.08, tmpHand[2] + tmpDir[2] * 0.08,
          1.0, COL_GB_CYL[0], COL_GB_CYL[1], COL_GB_CYL[2]);
        gunbladeCylMesh.upload(1); gunbladeCylMesh.draw(1, cam, t);
        packInst(gunbladeCoreMesh, 0, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3],
          tmpHand[0] + tmpDir[0] * 0.15, tmpHand[1] + tmpDir[1] * 0.15, tmpHand[2] + tmpDir[2] * 0.15,
          1.0, bladeRgb[0], bladeRgb[1], bladeRgb[2], 1.15);
        gunbladeCoreMesh.upload(1); gunbladeCoreMesh.draw(1, cam, t);
        packInst(gunbladeBladeMesh, 0, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3],
          tmpHand[0] + tmpDir[0] * 0.12, tmpHand[1] + tmpDir[1] * 0.12, tmpHand[2] + tmpDir[2] * 0.12,
          1.0, COL_GB_BLADE[0], COL_GB_BLADE[1], COL_GB_BLADE[2]);
        gunbladeBladeMesh.upload(1); gunbladeBladeMesh.draw(1, cam, t);
        frameDrawCalls += 5; frameTris += 196;
        bladeDrawn = true;
      } else if (hp.id === 'lyra') {
        // Lyra: Ivory-Gold Armillary Crystal Summoner Staff (2H in idle/title/battle, 1H walk carry!)
        const atkLift = hp.hero.atkAnim > 0 ? 0.35 : 0.0;
        computeCoherentAxis(pose.bonePositions, hp.x, entry.groundY, hp.z, hp.yaw, entry.scale, true,
          0.22, 0.92 + atkLift * 0.15, 0.24 + atkLift * 0.22,
          w2H, tmpDir);
        qXYZWFromZToDirInto(tmpDir[0], tmpDir[1], tmpDir[2], tmpQ3);
        const anchorOff = 0.22 - w2H * 0.14;
        packInst(lyraStaffMesh, 0, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3],
          tmpHand[0] + tmpDir[0] * anchorOff, tmpHand[1] + tmpDir[1] * anchorOff, tmpHand[2] + tmpDir[2] * anchorOff,
          1.0, COL_LYRA_IVORY[0], COL_LYRA_IVORY[1], COL_LYRA_IVORY[2], 0.04);
        lyraStaffMesh.upload(1); lyraStaffMesh.draw(1, cam, t);
        const tipD = 1.06 - w2H * 0.14;
        const hx = tmpHand[0] + tmpDir[0] * tipD, hy = tmpHand[1] + tmpDir[1] * tipD, hz = tmpHand[2] + tmpDir[2] * tipD;
        qAxisAngleXYZWInto(0, 1, 0, t * 0.9, tmpQ4);
        qMulXYZWInto(tmpQ3, tmpQ4, tmpQ2);
        packInst(lyraCollarMesh, 0, tmpQ2[0], tmpQ2[1], tmpQ2[2], tmpQ2[3], hx, hy, hz,
          1.0, COL_LYRA_GOLD[0], COL_LYRA_GOLD[1], COL_LYRA_GOLD[2], 0.14);
        qAxisAngleXYZWInto(1, 0, 0, Math.PI * 0.5, tmpQ);
        qMulXYZWInto(tmpQ2, tmpQ, tmpQ4);
        packInst(lyraCollarMesh, 1, tmpQ4[0], tmpQ4[1], tmpQ4[2], tmpQ4[3], hx, hy, hz,
          0.68, COL_LYRA_GOLD[0], COL_LYRA_GOLD[1], COL_LYRA_GOLD[2], 0.16);
        lyraCollarMesh.upload(2); lyraCollarMesh.draw(2, cam, t);
        qAxisAngleXYZWInto(0, 1, 0, t * 2.2, tmpQ4);
        packInst(lyraOrbMesh, 0, tmpQ4[0], tmpQ4[1], tmpQ4[2], tmpQ4[3],
          hx, hy + Math.sin(t * 3.0) * 0.015, hz,
          1.0 + atkLift * 0.35, COL_LYRA_ORB[0], COL_LYRA_ORB[1], COL_LYRA_ORB[2], 0.85 + atkLift * 0.7);
        lyraOrbMesh.upload(1); lyraOrbMesh.draw(1, cam, t);
        frameDrawCalls += 3; frameTris += 520;
      } else if (hp.id === 'vivi') {
        // Vivi: Antique-Bronze Clockwork Arcane Rod (2H in battle, 1H carry in explore/title!)
        const castLift = hp.hero.atkAnim > 0 ? 0.42 : 0.0;
        computeCoherentAxis(pose.bonePositions, hp.x, entry.groundY, hp.z, hp.yaw, entry.scale, true,
          -0.16, 0.90 + castLift * 0.15, 0.32 + castLift * 0.25,
          w2H, tmpDir);
        qXYZWFromZToDirInto(tmpDir[0], tmpDir[1], tmpDir[2], tmpQ3);
        const anchorOff = 0.20 - w2H * 0.12;
        packInst(viviRodMesh, 0, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3],
          tmpHand[0] + tmpDir[0] * anchorOff, tmpHand[1] + tmpDir[1] * anchorOff, tmpHand[2] + tmpDir[2] * anchorOff,
          1.0, COL_VIVI_WOOD[0], COL_VIVI_WOOD[1], COL_VIVI_WOOD[2], 0.0);
        viviRodMesh.upload(1); viviRodMesh.draw(1, cam, t);
        const tipD = 0.94 - w2H * 0.12;
        const vx = tmpHand[0] + tmpDir[0] * tipD, vy = tmpHand[1] + tmpDir[1] * tipD, vz = tmpHand[2] + tmpDir[2] * tipD;
        qAxisAngleXYZWInto(0, 0, 1, t * 1.4, tmpQ4);
        qMulXYZWInto(tmpQ3, tmpQ4, tmpQ2);
        packInst(viviGearMesh, 0, tmpQ2[0], tmpQ2[1], tmpQ2[2], tmpQ2[3], vx, vy, vz,
          1.0, COL_VIVI_BRASS[0], COL_VIVI_BRASS[1], COL_VIVI_BRASS[2], 0.14);
        qAxisAngleXYZWInto(0, 1, 0, Math.PI * 0.5 - t * 1.8, tmpQ);
        qMulXYZWInto(tmpQ3, tmpQ, tmpQ4);
        packInst(viviGearMesh, 1, tmpQ4[0], tmpQ4[1], tmpQ4[2], tmpQ4[3], vx, vy, vz,
          0.66, COL_VIVI_BRASS[0], COL_VIVI_BRASS[1], COL_VIVI_BRASS[2], 0.16);
        viviGearMesh.upload(2); viviGearMesh.draw(2, cam, t);
        qAxisAngleXYZWInto(0, 1, 0, t * 2.0, tmpQ4);
        packInst(viviGemMesh, 0, tmpQ4[0], tmpQ4[1], tmpQ4[2], tmpQ4[3], vx, vy, vz,
          1.0 + castLift * 0.3, COL_VIVI_GEM[0], COL_VIVI_GEM[1], COL_VIVI_GEM[2], 0.92 + castLift * 0.65);
        viviGemMesh.upload(1); viviGemMesh.draw(1, cam, t);
        frameDrawCalls += 3; frameTris += 340;
      } else if (hp.id === 'garnet') {
        // Garnet: Twin Curved Sky-Pirate Daggers coherently locked to BOTH forearms in all modes!
        const slash = hp.hero.atkAnim > 0 ? 1.0 : 0.0;
        const em = slash > 0 ? 0.65 : 0.04;
        computeCoherentAxis(pose.bonePositions, hp.x, entry.groundY, hp.z, hp.yaw, entry.scale, true,
          0.38, -0.18 + slash * 0.45, 0.88, 0.0, tmpDir);
        qXYZWFromZToDirInto(tmpDir[0], tmpDir[1], tmpDir[2], tmpQ3);
        computeCoherentAxis(pose.bonePositions, hp.x, entry.groundY, hp.z, hp.yaw, entry.scale, false,
          -0.42, -0.14 + slash * 0.35, 0.86, 0.0, tmpDirL);
        qXYZWFromZToDirInto(tmpDirL[0], tmpDirL[1], tmpDirL[2], tmpQ4);

        packInst(daggerHiltMesh, 0, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3], tmpHand[0], tmpHand[1], tmpHand[2], 1.0, COL_DAGGER_GRIP[0], COL_DAGGER_GRIP[1], COL_DAGGER_GRIP[2]);
        packInst(daggerHiltMesh, 1, tmpQ4[0], tmpQ4[1], tmpQ4[2], tmpQ4[3], tmpHandL[0], tmpHandL[1], tmpHandL[2], 1.0, COL_DAGGER_GRIP[0], COL_DAGGER_GRIP[1], COL_DAGGER_GRIP[2]);
        daggerHiltMesh.upload(2); daggerHiltMesh.draw(2, cam, t);
        packInst(daggerGuardMesh, 0, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3], tmpHand[0] + tmpDir[0] * 0.08, tmpHand[1] + tmpDir[1] * 0.08, tmpHand[2] + tmpDir[2] * 0.08, 1.0, COL_VIVI_BRASS[0], COL_VIVI_BRASS[1], COL_VIVI_BRASS[2]);
        packInst(daggerGuardMesh, 1, tmpQ4[0], tmpQ4[1], tmpQ4[2], tmpQ4[3], tmpHandL[0] + tmpDirL[0] * 0.08, tmpHandL[1] + tmpDirL[1] * 0.08, tmpHandL[2] + tmpDirL[2] * 0.08, 1.0, COL_VIVI_BRASS[0], COL_VIVI_BRASS[1], COL_VIVI_BRASS[2]);
        daggerGuardMesh.upload(2); daggerGuardMesh.draw(2, cam, t);
        packInst(daggerBladeMesh, 0, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3], tmpHand[0] + tmpDir[0] * 0.10, tmpHand[1] + tmpDir[1] * 0.10, tmpHand[2] + tmpDir[2] * 0.10, 1.0, slash > 0 ? COL_DAGGER_EMERALD[0] : COL_DAGGER_STEEL[0], slash > 0 ? COL_DAGGER_EMERALD[1] : COL_DAGGER_STEEL[1], slash > 0 ? COL_DAGGER_EMERALD[2] : COL_DAGGER_STEEL[2], em);
        packInst(daggerBladeMesh, 1, tmpQ4[0], tmpQ4[1], tmpQ4[2], tmpQ4[3], tmpHandL[0] + tmpDirL[0] * 0.10, tmpHandL[1] + tmpDirL[1] * 0.10, tmpHandL[2] + tmpDirL[2] * 0.10, 1.0, slash > 0 ? COL_DAGGER_EMERALD[0] : COL_DAGGER_STEEL[0], slash > 0 ? COL_DAGGER_EMERALD[1] : COL_DAGGER_STEEL[1], slash > 0 ? COL_DAGGER_EMERALD[2] : COL_DAGGER_STEEL[2], em);
        daggerBladeMesh.upload(2); daggerBladeMesh.draw(2, cam, t);
        frameDrawCalls += 3; frameTris += 240;
      }
    }

    // 4b. Bespoke RigMesh-3D Zone NPCs (live patrol positions & velocity-coupled walk animations!)
    if (exploreNpcs) {
      const activeIds = sim.state.activeIds || [];
      for (let i = 0; i < exploreNpcs.length; i++) {
        const npc = exploreNpcs[i];
        const actorId = resolveNpcActorId(npc);
        if (activeIds.includes(actorId)) continue;
        const entry = actors[actorId];
        if (!entry) { ensureActor(actorId); continue; }
        const nRt = sim.state.npcRuntime?.[npc.id];
        const nx = nRt ? nRt.x : npc.x;
        const nz = nRt ? nRt.z : npc.z;
        const nyaw = nRt ? nRt.yaw : Math.atan2(sim.state.playerX - nx, sim.state.playerZ - nz);
        const nClip = nRt?.moving ? 'walk' : 'idle';
        const npcDistSq = (nx - sim.state.playerX) * (nx - sim.state.playerX) + (nz - sim.state.playerZ) * (nz - sim.state.playerZ);
        const isDlgNpc = dlgActive && (
          npcDistSq < 25.0 ||
          (dlgSpeaker !== '' && (actorId === dlgSpeaker || npc.id === dlgSpeaker || dlgSpeaker.indexOf(actorId) >= 0))
        );
        npcAnimCtx.slotKey = `npc:${npc.id || i}`;
        npcAnimCtx.x = nx; npcAnimCtx.z = nz; npcAnimCtx.yaw = nyaw;
        npcAnimCtx.isBattle = false; npcAnimCtx.isTitle = false; npcAnimCtx.isVictory = false;
        npcAnimCtx.isSprinting = false; npcAnimCtx.isEnemy = false; npcAnimCtx.atkAnim = 0;
        npcAnimCtx.dialogueActive = isDlgNpc; npcAnimCtx.dialogueMood = dlgMood;
        drawActorEntry(entry, actorId, nClip, t + i * 0.7, nx, 0.0, nz, nyaw, 1.0, eraId, theme, false, 0.0, false, npcAnimCtx);
      }
    }

    // 4c. Battle Enemies & 26-Bone Celestial Winged Boss LAVOS-SIN
    for (let i = 0; i < enemyCount; i++) {
      const ep = enemySlotsBuf[i];
      const entry = actors[ep.actorId];
      if (!entry) { ensureActor(ep.actorId); continue; }
      const ruinTint = ep.actorId === 'lavos' ? ruin : 0.0;
      npcAnimCtx.slotKey = `battleEnemy:${i}:${ep.actorId}`;
      npcAnimCtx.x = ep.x; npcAnimCtx.z = ep.z; npcAnimCtx.yaw = ep.yaw;
      npcAnimCtx.isBattle = true; npcAnimCtx.isTitle = false; npcAnimCtx.isVictory = false;
      npcAnimCtx.isSprinting = false; npcAnimCtx.isEnemy = true; npcAnimCtx.atkAnim = ep.en?.atkAnim || 0;
      npcAnimCtx.dialogueActive = false; npcAnimCtx.dialogueMood = 'none';
      drawActorEntry(entry, ep.actorId, ep.clip, t * 0.85, ep.x, ep.y, ep.z, ep.yaw, ep.scaleMul, eraId, theme, summonOn, ruinTint, true, npcAnimCtx);
    }

    // 4d. Patrolling Exploration Field Enemy (sentinel / wraith / magitek / lavos)
    if (fieldEnemyBuf.active) {
      const entry = actors[fieldEnemyBuf.actorId];
      if (!entry) ensureActor(fieldEnemyBuf.actorId);
      else {
        npcAnimCtx.slotKey = `fieldEnemy:${fieldEnemyBuf.actorId}`;
        npcAnimCtx.x = fieldEnemyBuf.x; npcAnimCtx.z = fieldEnemyBuf.z; npcAnimCtx.yaw = fieldEnemyBuf.yaw;
        npcAnimCtx.isBattle = false; npcAnimCtx.isTitle = false; npcAnimCtx.isVictory = false;
        npcAnimCtx.isSprinting = false; npcAnimCtx.isEnemy = true; npcAnimCtx.atkAnim = 0;
        npcAnimCtx.dialogueActive = false; npcAnimCtx.dialogueMood = 'none';
        drawActorEntry(entry, fieldEnemyBuf.actorId, fieldEnemyBuf.clip, t * 0.9, fieldEnemyBuf.x, fieldEnemyBuf.y, fieldEnemyBuf.z, fieldEnemyBuf.yaw, fieldEnemyBuf.scaleMul, eraId, theme, false, 0.0, true, npcAnimCtx);
      }
    }

    // Colossal 26-Bone Winged Summon: BAHAMUT-CHRONOS
    if (summonOn && actors.bahamut) {
      const entry = actors.bahamut;
      const sp = 1.0 - clamp(summonTimer / 3.2, 0, 1);
      const diveIn = Math.sin(clamp(sp * 2.1, 0, 1) * Math.PI * 0.5);
      const liftOut = sp > 0.78 ? (sp - 0.78) / 0.22 : 0.0;
      const bx = Math.sin(sp * Math.PI) * -0.55;
      const by = 5.4 - diveIn * 3.15 + liftOut * 4.4 + Math.sin(t * 2.8) * 0.18;
      const bz = -3.8 + Math.sin(sp * Math.PI) * 1.95;
      const pose = sampleHeroicPose(entry, 'bahamut', sp > 0.32 && sp < 0.78 ? 'combat' : 'idle', t * 1.35);
      qWXYZFromYawInto(Math.sin(sp * Math.PI * 2) * 0.18, tmpQ);
      poseBuf7[0] = tmpQ[0]; poseBuf7[1] = tmpQ[1]; poseBuf7[2] = tmpQ[2]; poseBuf7[3] = tmpQ[3];
      poseBuf7[4] = bx; poseBuf7[5] = by; poseBuf7[6] = bz;
      keyPosBuf[0] = bx + 2.5; keyPosBuf[1] = by + 3.2; keyPosBuf[2] = bz + 3.8;
      keyColBuf[0] = 2.75; keyColBuf[1] = 2.38; keyColBuf[2] = 1.72;
      fillPosBuf[0] = bx - 3.0; fillPosBuf[1] = by + 1.8; fillPosBuf[2] = bz + 2.4;
      fillColBuf[0] = 0.72; fillColBuf[1] = 1.22; fillColBuf[2] = 1.68;
      rimColBuf[0] = 0.26; rimColBuf[1] = 0.94; rimColBuf[2] = 1.0;
      drawStateOpts.scale = entry.scale * (0.72 + Math.sin(sp * Math.PI) * 0.36);
      drawStateOpts.normalScale = 0.72;
      drawStateOpts.sss = 0.0;
      drawStateOpts.sheen = 0.16;
      drawStateOpts.emissiveScale = 1.65;
      entry.skinned.draw(cam, pose.skinDualQuats, entry.texBundle, drawStateOpts);
      frameDrawCalls++; frameTris += entry.tris;
    }

    // 5. Volumetric God-Ray Cones & Chrono-Gate Time Portal
    if (!isFixedZone) {
      const coneSrc = ruin > 0.25 ? COL_CONE_RUIN : (eraId === '1000' ? COL_CONE_1000 : theme.accent);
      coneColBuf[0] = coneSrc[0]; coneColBuf[1] = coneSrc[1]; coneColBuf[2] = coneSrc[2];
      drawLightCone(0, 9.2, -3.0, 0.45, 4.2, 9.5, coneColBuf, 0.12, t);
      drawLightCone(-2.2, 8.6, 2.0, 0.35, 2.8, 8.8, COL_CONE_SKY, 0.08, t);
    }

    if (isExplore) {
      for (let i = 0; i < fountainCones.length; i++) {
        const fc = fountainCones[i];
        coneColBuf[0] = fc[6]; coneColBuf[1] = fc[7]; coneColBuf[2] = fc[8];
        drawLightCone(fc[0], fc[1], fc[2], fc[3], fc[4], fc[5], coneColBuf, 0.10, t);
      }
      if (isZoneWorld && exploreExits) {
        for (let i = 0; i < exploreExits.length; i++) {
          const ex = exploreExits[i];
          if (Math.hypot(ex.x - cam.eye[0], ex.z - cam.eye[2]) < 5.5) continue;
          const isSky = ex.kind === 'sky';
          const eYaw = Math.atan2(cam.eye[0] - ex.x, cam.eye[2] - ex.z);
          drawPortalDisc(ex.x, isSky ? 2.15 : 2.35, ex.z, eYaw, 1.62, isSky ? COL_SUMMON_GOLD : COL_PORTAL_A, isSky ? COL_PORTAL_A : COL_PORTAL_B, 1.0, t);
          drawLightCone(ex.x, 9.2, ex.z, 0.35, 2.25, 9.4, isSky ? COL_SUMMON_GOLD : COL_SUMMON_CYAN, 0.14, t);
        }
      } else if (!isFixedZone) {
        drawPortalDisc(gx, 2.35, gz, eraId === 'inf' ? Math.PI : 0, 1.98, COL_PORTAL_A, COL_PORTAL_B, 1.0, t);
        drawLightCone(gx, 10.6, gz, 0.55, 2.65, 10.8, COL_SUMMON_CYAN, 0.14, t);
      } else if (exploreExits) {
        for (let i = 0; i < exploreExits.length; i++) {
          const ex = exploreExits[i];
          const isSky = ex.kind === 'sky';
          drawLightCone(ex.x, 4.2, ex.z, 0.14, 0.95, 4.2, isSky ? COL_SUMMON_GOLD : COL_SUMMON_CYAN, 0.16, t);
        }
      }
      const dList = exploreDraws || (legacyInteractables ? legacyInteractables.filter((x) => x.kind === 'draw') : null);
      if (dList) {
        for (let i = 0; i < dList.length; i++) {
          const it = dList[i];
          if (!sim.state.drainedPoints?.has(it.id)) {
            drawLightCone(it.x, 4.6, it.z, 0.12, 0.72, 4.6, DRAW_SPELL_COLORS[it.spell] || COL_HALO_CYAN, 0.14, t);
          }
        }
      }
      const cList = exploreChests || (legacyInteractables ? legacyInteractables.filter((x) => x.kind === 'chest') : null);
      if (cList) {
        for (let i = 0; i < cList.length; i++) {
          const it = cList[i];
          if (!sim.state.openedChests?.has(it.id)) {
            drawLightCone(it.x, 3.4, it.z, 0.10, 0.62, 3.4, COL_SUMMON_GOLD, 0.11, t);
          }
        }
      }
    }
    if (summonOn) {
      const sp = 1.0 - clamp(summonTimer / 3.2, 0, 1);
      const flare = Math.sin(sp * Math.PI);
      drawLightCone(0, 12.2, -2.5, 0.85, 5.2, 12.4, COL_SUMMON_CYAN, 0.38 * flare, t);
      drawLightCone(0, 11.4, -2.5, 0.42, 2.4, 11.6, COL_SUMMON_GOLD, 0.32 * flare, t);
    }

    // 6. Subtle Materia Edge Sheen + Attack Swing Motion Trail over sculpted metallic Gunblade
    if (bladeDrawn) {
      const attacking = cael.atkAnim > 0.05;
      if (hasPrevBlade && attacking) {
        drawSaberQuad(
          kBladeS[0], kBladeS[1], kBladeS[2],
          kBladeE[0], kBladeE[1], kBladeE[2],
          prevBladeEnd[0], prevBladeEnd[1], prevBladeEnd[2],
          prevBladeStart[0], prevBladeStart[1], prevBladeStart[2],
          bladeRgb, COL_WHITE, 0.86, true, t,
        );
      }
      if (attacking) {
        drawSaberBlade(kBladeS, kBladeE, bladeRgb, 0.11, 0.95, t);
      } else {
        drawSaberBlade(kBladeS, kBladeE, bladeRgb, 0.018, 0.16, t);
      }
      prevBladeStart[0] = kBladeS[0]; prevBladeStart[1] = kBladeS[1]; prevBladeStart[2] = kBladeS[2];
      prevBladeEnd[0] = kBladeE[0]; prevBladeEnd[1] = kBladeE[1]; prevBladeEnd[2] = kBladeE[2];
      hasPrevBlade = true;
    }

    // 6b. 3D Sweeping Cyan-Gold Crescent Energy Arc VFX during active [Q] Field Slash!
    const fsv = sim.state.fieldSlashVfx;
    if (fsv && fsv.timer > 0) {
      const k = clamp(fsv.timer / Math.max(0.01, fsv.maxTimer || 0.34), 0, 1);
      const rIn = 1.45;
      const rOut = 2.45 + (1 - k) * 0.35;
      const segs = 3;
      const a0 = fsv.yaw - 1.13; // -65 deg
      const a1 = fsv.yaw + 1.13; // +65 deg
      const arcCol = [0.35, 0.92, 1.0];
      const coreGold = [1.0, 0.88, 0.35];
      for (let s = 0; s < segs; s++) {
        const u0 = s / segs;
        const u1 = (s + 1) / segs;
        const ang0 = a0 + (a1 - a0) * u0;
        const ang1 = a0 + (a1 - a0) * u1;
        const y0 = 0.95 + u0 * 0.30;
        const y1 = 0.95 + u1 * 0.30;
        drawSaberQuad(
          fsv.x + Math.sin(ang0) * rIn,  y0, fsv.z + Math.cos(ang0) * rIn,
          fsv.x + Math.sin(ang0) * rOut, y0 + 0.14, fsv.z + Math.cos(ang0) * rOut,
          fsv.x + Math.sin(ang1) * rOut, y1 + 0.14, fsv.z + Math.cos(ang1) * rOut,
          fsv.x + Math.sin(ang1) * rIn,  y1, fsv.z + Math.cos(ang1) * rIn,
          arcCol, coreGold, 1.25 * k, true, t,
        );
      }
      frameDrawCalls += segs;
      frameTris += segs * 2;
    }

    // 7. Elemental Spell Vortex, Megaflare Beams & Wing-Break Spark Bursts
    let needLines = false;
    if (vortexActive) {
      const fx = elFx || ELEMENT_VFX.chrono;
      const prim = fx.style === 'aether' ? scorchColorBuf : fx.primary;
      const sec = fx.style === 'aether' ? COL_SUMMON_CYAN : fx.secondary;
      const str = Math.min(1, sim.state.spellVortexTimer);
      const seed = Math.floor(t * 24.0);
      const prog = 1.0 - Math.min(1, sim.state.spellVortexTimer * 0.5);

      for (let i = 0; i < fx.arcCount; i++) {
        const a = (i / fx.arcCount) * Math.PI * 2 + t * (fx.style === 'chrono' ? 1.2 : 2.1);
        const col = (i & 1) ? sec : prim;
        if (fx.style === 'holy') {
          lines.seg(Math.cos(a) * 2.8, 0.15, -2.5 + Math.sin(a) * 2.4, Math.cos(a) * 2.8, 6.4, -2.5 + Math.sin(a) * 2.4, col[0], col[1], col[2], str * 1.15);
        } else {
          addLightning(0, 0.2, -2.5, Math.cos(a) * 3.8, 2.2 + Math.sin(a * 2) * 1.4, -2.5 + Math.sin(a) * 3.0, seed + i * 19, col, str, fx.arcSegs, fx.arcAmp);
        }
      }
      const swR = 1.0 + prog * 6.5;
      if (fx.style === 'chrono') {
        addShockRing(0, 0.22, -2.4, swR, 36, prim, str * 0.95, 0, t * 0.8);
        addShockRing(0, 0.34, -2.4, swR * 0.72, 24, sec, str * 0.90, 0, -t * 1.2);
      } else if (fx.style === 'ice') {
        addShockRing(0, 0.20, -2.4, swR, 6, prim, str, 0, t * 0.4);
        addShockRing(0, 0.35, -2.4, swR * 0.86, 6, sec, str * 0.9, 0, t * 0.4 + Math.PI / 6);
      } else {
        addShockRing(0, 0.18, -2.4, swR, fx.ringSegs, prim, str * 0.95, fx.style === 'lightning' ? 0.26 : 0, t * 0.5);
        addShockRing(0, 0.28, -2.4, swR * 0.72, fx.ringSegs, sec, str * 0.82, 0, -t * 0.7);
      }
      needLines = true;
    }

    if (summonOn) {
      const sp = 1.0 - clamp(summonTimer / 3.2, 0, 1);
      const flare = Math.sin(sp * Math.PI);
      const seed = Math.floor(t * 30.0);
      addShockRing(0, 0.22, -2.4, 1.5 + sp * 7.8, 36, COL_SUMMON_CYAN, flare * 1.15, 0, t);
      addShockRing(0, 0.42, -2.4, 1.0 + sp * 5.6, 24, COL_SUMMON_GOLD, flare * 1.05, 0, -t * 1.3);
      if (sp > 0.28 && sp < 0.86) {
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + t * 2.4;
          addLightning(0, 3.2, -2.4, Math.cos(a) * 4.4, 0.25, -2.6 + Math.sin(a) * 3.0, seed + i * 23, i % 2 ? COL_SUMMON_GOLD : COL_SUMMON_CYAN, flare * 1.25, 9, 0.38);
        }
      }
      needLines = true;
    }

    if (wingBreakTimer > 0) {
      const bp = 1.0 - clamp(wingBreakTimer / 1.6, 0, 1);
      const intensity = (1.0 - bp * 0.75) * 1.4;
      const ox = brokenSide === 'left' ? -2.8 : brokenSide === 'right' ? 2.8 : 0.0;
      const oy = brokenSide === 'halo' ? 4.2 : 2.5;
      const oz = -3.2;
      const dirX = brokenSide === 'left' ? -1 : brokenSide === 'right' ? 1 : 0;
      const primary = brokenSide === 'left' ? COL_BREAK_L : brokenSide === 'right' ? COL_BREAK_R : COL_BREAK_H;
      for (let i = 0; i < 36; i++) {
        const speed = 3.2 + hash01(i * 9.7 + 1.3) * 5.8;
        const vx = (dirX * 0.95 + (hash01(i * 3.7) - 0.5) * 1.7) * speed;
        const vy = (0.35 + hash01(i * 6.1) * 1.3) * speed;
        const vz = (hash01(i * 8.9) - 0.3) * speed * 0.9;
        const t0 = Math.max(0, bp - 0.09);
        const col = (i % 3 === 0) ? COL_SPARK_HOT : primary;
        lines.seg(
          ox + vx * t0, Math.max(0.12, oy + vy * t0 - 5.2 * t0 * t0), oz + vz * t0,
          ox + vx * bp, Math.max(0.12, oy + vy * bp - 5.2 * bp * bp), oz + vz * bp,
          col[0], col[1], col[2], intensity,
        );
      }
      addShockRing(ox, oy, oz, 0.6 + bp * 4.4, 24, primary, intensity * 0.85, 0.14, t * 2.2);
      needLines = true;
    }

    if (needLines) { lines.draw(cam, true); frameDrawCalls++; }

    // 8. Soft Optical Camera-Facing Bokeh Light Motes (Pyreflies / Cinema Dust)
    if (swarmOut && swarmOut.length >= 8) {
      const count = Math.min(sim.swarmCount, Math.floor(swarmOut.length / 8));
      if (count > 0) {
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        gl.depthMask(false); gl.disable(gl.CULL_FACE);
        gl.useProgram(pSwarm.prog);
        gl.uniformMatrix4fv(pSwarm.u.uViewProj, false, cam.viewProj);
        gl.uniform3fv(pSwarm.u.uCamRight, camRightBuf);
        gl.uniform3fv(pSwarm.u.uCamUp, camUpBuf);
        gl.uniform3fv(pSwarm.u.uCamPos, cam.eye);
        gl.uniform1f(pSwarm.u.uSizeMul, (vortexActive || summonOn) ? 0.105 : (isFixedZone ? 0.044 : 0.056));
        gl.uniform3fv(pSwarm.u.uColorA, summonOn ? COL_SUMMON_CYAN : (vortexActive ? scorchColorBuf : palette.pyreflyColor));
        gl.uniform3fv(pSwarm.u.uColorB, summonOn ? COL_SUMMON_GOLD : (vortexActive && elFx ? elFx.secondary : palette.pyreflyAlt));
        gl.uniform1f(pSwarm.u.uTime, t);
        gl.uniform1f(pSwarm.u.uBoost, (vortexActive || summonOn) ? 1.25 : 0.54);
        gl.bindBuffer(gl.ARRAY_BUFFER, swarmInstBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, swarmOut.subarray(0, count * 8));
        gl.bindVertexArray(swarmVao);
        gl.drawElementsInstanced(gl.TRIANGLES, swarmIdxCount, gl.UNSIGNED_SHORT, 0, count);
        frameDrawCalls++; frameTris += count * 2;
        gl.depthMask(true); gl.disable(gl.BLEND);
      }
    }

    // 9. Horizontal Anamorphic Cinema Lens Flare
    if (sim.state.flash > 0.08 || vortexActive || summonOn || wingBreakTimer > 0.5) {
      const rx = camRightBuf[0], ry = camRightBuf[1], rz = camRightBuf[2];
      const ux = camUpBuf[0], uy = camUpBuf[1], uz = camUpBuf[2];
      const fw = summonOn ? 6.2 : 4.2;
      flareMatBuf[0] = rx * fw; flareMatBuf[1] = ry * fw; flareMatBuf[2] = rz * fw; flareMatBuf[3] = 0;
      flareMatBuf[4] = ux * 0.92; flareMatBuf[5] = uy * 0.92; flareMatBuf[6] = uz * 0.92; flareMatBuf[7] = 0;
      flareMatBuf[8] = 0; flareMatBuf[9] = 0; flareMatBuf[10] = 1; flareMatBuf[11] = 0;
      flareMatBuf[12] = 0; flareMatBuf[13] = summonOn ? 3.2 : (wingBreakTimer > 0.5 ? 2.8 : 2.1); flareMatBuf[14] = -2.5; flareMatBuf[15] = 1;
      const flareCol = summonOn ? COL_SUMMON_CYAN : (vortexActive ? scorchColorBuf : (sim.state.flashColor || COL_FLARE_DEF));
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false); gl.disable(gl.CULL_FACE);
      gl.useProgram(pFlare.prog);
      gl.uniformMatrix4fv(pFlare.u.uViewProj, false, cam.viewProj);
      gl.uniformMatrix4fv(pFlare.u.uModel, false, flareMatBuf);
      gl.uniform3fv(pFlare.u.uTint, flareCol);
      gl.uniform1f(pFlare.u.uIntensity, Math.min(1.0, (sim.state.flash || 0) * 1.05 + (vortexActive ? 0.50 : 0) + (summonOn ? 0.68 : 0)));
      gl.bindVertexArray(flareVao);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      frameDrawCalls++; frameTris += 2;
      gl.depthMask(true); gl.disable(gl.BLEND);
    }

    // 9b. Volumetric Helios-IX floor mist swirling softly around the Chrono-Core
    if (isHeliosScene) {
      drawHeliosMistPlumes(mood, t, qualityKey === 'ultra' ? 28 : 16);
    }

    // 10. Adaptive Quality 35mm Filmic PostFX Resolve (agx / aces / astral + era Kelvin harmony + hitstop pulse)
    const lCol = summonOn ? COL_SUMMON_CYAN : (isHeliosScene ? mood.coreCol : coneColBuf);
    const hsRem = sim.state?.hitstopRemaining || 0;
    const hsPulse = hsRem > 0 ? clamp(hsRem / 0.14, 0, 1) : 0;
    const impactKind = sim.state?.lastImpactKind || 'none';
    const camRecoil = sim.state?.cameraRecoil || 0;
    postEndOpts.ao.enabled = qCfg.ao && !isFixedZone;
    postEndOpts.fog.enabled = qCfg.fog && !isFixedZone;
    postEndOpts.fog.lightColor[0] = lCol[0]; postEndOpts.fog.lightColor[1] = lCol[1]; postEndOpts.fog.lightColor[2] = lCol[2];
    if (isHeliosScene) {
      postEndOpts.fog.color[0] = mood.fogCol[0];
      postEndOpts.fog.color[1] = mood.fogCol[1];
      postEndOpts.fog.color[2] = mood.fogCol[2];
      postEndOpts.fog.density = mood.fogDensity * 0.45;
      postEndOpts.fog.shafts = summonOn ? 0.42 : 0.28;
    } else {
      postEndOpts.fog.color[0] = palette.fogColor[0] * 0.82 + eraLightCache.horR * 0.18;
      postEndOpts.fog.color[1] = palette.fogColor[1] * 0.82 + eraLightCache.horG * 0.18;
      postEndOpts.fog.color[2] = palette.fogColor[2] * 0.82 + eraLightCache.horB * 0.18;
      postEndOpts.fog.density = (eraId === '1000' ? 0.008 : 0.015) * 0.78 + eraLightCache.fogDensity * 0.16;
      postEndOpts.fog.shafts = summonOn ? 0.40 : 0.24;
    }
    postEndOpts.fog.time = t;
    postEndOpts.dof.enabled = qCfg.dof && (isTitle || isBattle) && cameraMode === 'director';
    postEndOpts.dof.focusDist = summonOn ? 10.6 : 8.5;
    postEndOpts.dof.aperture = isTitle ? 0.22 : 0.45;
    postEndOpts.dof.maxBlur = 0.65;
    const baseExp = isFixedZone ? 1.02 : (isHeliosScene ? mood.exposure : (eraId === '1000' ? 1.05 : 1.10));
    const eraExpShift = isHeliosScene ? 0.0 : clamp((eraLightCache.exposure - 0.87) * 0.16, -0.06, 0.06);
    const hsExpBoost = hsPulse * (impactKind === 'parry' || impactKind === 'stagger' ? 0.12 : 0.06);
    postEndOpts.exposure = clamp(baseExp + eraExpShift + hsExpBoost, 0.90, 1.32);
    postEndOpts.bloomTight = isFixedZone ? qCfg.bloomTight * 0.72 : qCfg.bloomTight;
    postEndOpts.bloomWide = isFixedZone ? qCfg.bloomWide * 0.65 : qCfg.bloomWide;
    const lDir = palette.sunDir || era.sunDir || [0.46, 0.68, 0.56];
    const csLen = Math.hypot(lDir[0], lDir[1], lDir[2]) || 1;
    csSunDirBuf[0] = lDir[0] / csLen;
    csSunDirBuf[1] = Math.max(0.15, lDir[1] / csLen);
    csSunDirBuf[2] = lDir[2] / csLen;
    postEndOpts.contactShadows = {
      enabled: qualityKey !== 'perf',
      sunDir: csSunDirBuf,
      maxDist: 0.62,
      thickness: 0.016,
      strength: qualityKey === 'ultra' ? 0.44 : 0.34,
      bias: 0.0008,
    };
    drawWeatherPass(t);
    postEndOpts.ca = (isFixedZone ? 0.0004 : 0.0010)
      + (sim.state.flash || 0) * 0.0018
      + (wingBreakTimer > 0 ? 0.0014 : 0)
      + hsPulse * (impactKind === 'parry' ? 0.0022 : 0.0014)
      + clamp(camRecoil, 0, 1) * 0.0008;
    postEndOpts.grade = COLOR_GRADE_MODES[colorGradeMode] || COLOR_GRADE_MODES.agx;
    post.end(postEndOpts);
    drawTransitionPass(t);
  }

  function projectToScreen(x, y, z) {
    const m = cam.viewProj;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (cw <= 0.1) return null;
    return {
      x: ((cx / cw) * 0.5 + 0.5) * (canvas.clientWidth || width),
      y: (-(cy / cw) * 0.5 + 0.5) * (canvas.clientHeight || height),
    };
  }

  function projectWorldPoints(sim) {
    const out = [];
    if (!sim || !sim.state) return out;
    const mode = sim.state.mode;

    if (mode === 'sky_map') {
      for (let i = 0; i < SKY_ISLANDS.length; i++) {
        const isl = SKY_ISLANDS[i];
        const p = projectToScreen(isl.x, 5.8, isl.z);
        if (p) {
          out.push({
            id: isl.id, kind: 'island', label: isl.name, sub: isl.year,
            color: isl.color, x: p.x, y: p.y, worldX: isl.x, worldY: 5.8, worldZ: isl.z,
          });
        }
      }
      for (let i = 0; i < SKY_DISCOVERIES.length; i++) {
        const d = SKY_DISCOVERIES[i];
        const found = isSkyDiscovered(sim, d.id);
        const p = projectToScreen(d.x, 2.75, d.z);
        if (p) {
          out.push({
            id: d.id, kind: 'discovery', label: found ? d.name : '??? Signal', sub: found ? 'Charted' : 'Discovery',
            discovered: found, color: found ? '#38bdf8' : '#fde047',
            x: p.x, y: p.y, worldX: d.x, worldY: 2.75, worldZ: d.z,
          });
        }
      }
      return out;
    }

    if (mode !== 'explore') return out;
    const zone = getActiveZone(sim);
    const eraId = (zone && zone.eraId) ? zone.eraId : sim.state.eraId;
    const era = ERAS[eraId] || ERAS['1000'];

    const npcs = zone ? (zone.npcs || []) : (NPCS_BY_ERA[eraId] || []);
    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i];
      const actorId = resolveNpcActorId(npc);
      const hy = actorId === 'mog' ? 1.48 : 2.18;
      const p = projectToScreen(npc.x, hy, npc.z);
      if (p) {
        out.push({
          id: npc.id, kind: 'npc', label: npc.name, sub: npc.role || '',
          color: npc.color || '#fde047', x: p.x, y: p.y, worldX: npc.x, worldY: hy, worldZ: npc.z,
        });
      }
    }

    const chests = zone ? (zone.chests || []) : (INTERACTABLES_BY_ERA[eraId] || []).filter((x) => x.kind === 'chest');
    for (let i = 0; i < chests.length; i++) {
      const ch = chests[i];
      if (sim.state.openedChests?.has(ch.id)) continue;
      const p = projectToScreen(ch.x, 1.18, ch.z);
      if (p) {
        out.push({
          id: ch.id, kind: 'chest', label: ch.label, sub: 'Relic Chest',
          color: '#fbbf24', x: p.x, y: p.y, worldX: ch.x, worldY: 1.18, worldZ: ch.z,
        });
      }
    }

    const draws = zone ? (zone.drawPoints || []) : (INTERACTABLES_BY_ERA[eraId] || []).filter((x) => x.kind === 'draw');
    for (let i = 0; i < draws.length; i++) {
      const dp = draws[i];
      if (sim.state.drainedPoints?.has(dp.id)) continue;
      const p = projectToScreen(dp.x, 1.88, dp.z);
      if (p) {
        out.push({
          id: dp.id, kind: 'draw', label: dp.label, sub: 'Draw Point',
          color: '#38bdf8', x: p.x, y: p.y, worldX: dp.x, worldY: 1.88, worldZ: dp.z,
        });
      }
    }

    const exits = zone ? (zone.exits || []) : [];
    for (let i = 0; i < exits.length; i++) {
      const ex = exits[i];
      const p = projectToScreen(ex.x, 1.45, ex.z);
      if (p) {
        out.push({
          id: ex.id, kind: 'exit', label: ex.label, sub: ex.kind === 'sky' ? 'Airship' : 'Exit',
          color: ex.kind === 'sky' ? '#fbbf24' : '#38bdf8', x: p.x, y: p.y, worldX: ex.x, worldY: 1.45, worldZ: ex.z,
        });
      }
    }

    const encId = zone ? zone.encounterId : era.encounterId;
    const encPos = zone ? zone.enemyPos : era.encounterPos;
    if (encId && encPos && !sim.state.defeatedEncounters?.has(encId)) {
      const ex = fieldEnemyBuf.active ? fieldEnemyBuf.x : encPos[0];
      const ez = fieldEnemyBuf.active ? fieldEnemyBuf.z : encPos[1];
      const ey = (zone?.enemyActor === 'lavos' || eraId === 'inf') ? 3.2 : 2.45;
      const p = projectToScreen(ex, ey, ez);
      if (p) {
        out.push({
          id: encId, kind: 'enemy', label: ENCOUNTERS[encId]?.name || 'Encounter', sub: 'Battle',
          color: '#fb7185', x: p.x, y: p.y, worldX: ex, worldY: ey, worldZ: ez,
        });
      }
    }

    return out;
  }

  let oracleRawBuf = null;
  let oracleFlipBuf = null;
  function runVisualOracle(sim, swarmOut) {
    render(sim, swarmOut);
    gl.finish();
    const w = gl.drawingBufferWidth || width;
    const h = gl.drawingBufferHeight || height;
    const byteLen = w * h * 4;
    if (!oracleRawBuf || oracleRawBuf.length !== byteLen) {
      oracleRawBuf = new Uint8Array(byteLen);
      oracleFlipBuf = new Uint8Array(byteLen);
    }
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, oracleRawBuf);
    const glErr = gl.getError();
    const stride = w * 4;
    for (let y = 0; y < h; y++) {
      const srcOff = (h - 1 - y) * stride;
      oracleFlipBuf.set(oracleRawBuf.subarray(srcOff, srcOff + stride), y * stride);
    }
    const res = evaluateVisualOracle({ rgba: oracleFlipBuf, width: w, height: h });
    return { width: w, height: h, glError: glErr, ...res };
  }

  function dispose() {
    disposed = true;
    activePointers.clear();
    if (streamTimer) { clearTimeout(streamTimer); streamTimer = null; }
    for (let i = 0; i < rigWorkers.length; i++) {
      const slot = rigWorkers[i];
      slot.dead = true;
      for (const entry of slot.pending.values()) entry.reject(new Error('Renderer disposed'));
      slot.pending.clear();
      try { slot.worker.terminate(); } catch { /* ignore */ }
    }
    rigWorkers = [];
    rigWorkerActive = false;
    for (const k of Object.keys(simreadyMeshes)) {
      try { simreadyMeshes[k].dispose(); } catch { /* ignore */ }
      delete simreadyMeshes[k];
    }
    for (let i = 0; i < heliosVaos.length; i++) {
      try { heliosVaos[i].dispose(); } catch { /* ignore */ }
    }
    heliosVaos.length = 0;
    if (rippleTex) {
      try { gl.deleteTexture(rippleTex); } catch { /* ignore */ }
      rippleTex = null;
    }
    if (typeof verletBannerMesh.dispose === 'function') {
      try { verletBannerMesh.dispose(); } catch { /* ignore */ }
    }
    if (typeof heroBannerPoleMesh.dispose === 'function') {
      try { heroBannerPoleMesh.dispose(); } catch { /* ignore */ }
    }
    if (typeof heroBannerBarMesh.dispose === 'function') {
      try { heroBannerBarMesh.dispose(); } catch { /* ignore */ }
    }
    canvas.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    canvas.removeEventListener('wheel', onWheel);
    post.dispose();
  }

  return {
    initAssets,
    ensureActor,
    ensureEraBg,
    ensureZoneBg,
    resize,
    render,
    runVisualOracle,
    projectToScreen,
    projectWorldPoints,
    setCameraMode,
    getCameraMode,
    setQuality,
    getQuality,
    setWeatherMode,
    setColorGrade,
    getColorGrade,
    setAtmosphereMood,
    getAtmosphereMood,
    triggerBattleTransition,
    getMotionAudit: () => motionDirector.getAuditSummary(),
    exportHeroBvh: (clipName = 'victory_flourish', opts = {}) => motionDirector.exportClipBVH(clipName, opts),
    getFxState: () => ({ ...fxSim.getFxState(), colorGrade: colorGradeMode, atmosphereMood: atmosMoodKey, heliosActive: true }),
    getPerfStats,
    getCullStats: () => ({ ...cullStats }),
    getActorSummary: () => Object.fromEntries(Object.entries(actors).map(([k, v]) => [k, { dualView: v.dualView, bones: v.rig.boneCount, tris: v.tris }])),
    isXlActive: () => xlActive,
    isReady: () => assetsReady,
    dispose,
  };
}
