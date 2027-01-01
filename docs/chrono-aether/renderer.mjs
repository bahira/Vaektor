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
  loadHoloStackXl,
} from '../engine/img-to-vaektor.mjs';
import { evaluateRig } from '../engine/skeletal-rig.mjs';
import { buildQuantizedBVH, cullBVHFrustum } from '../engine/frustum-cull.mjs';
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
} from './shaders.mjs';
import {
  ERAS,
  ZONES,
  SKY_ISLANDS,
  SKY_DISCOVERIES,
  ENCOUNTERS,
  NPCS_BY_ERA,
  INTERACTABLES_BY_ERA,
  getEraProps,
} from './story-data.mjs';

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
//   - Skin/cloth: roughness 0.70–0.78, metallic 0.04–0.07, natural skin SSS 0.12
//   - Brushed boss/magitek metal: roughness 0.36–0.40, metallic 0.60–0.64
const CHAR_DEFS = [
  {
    id: 'cael', name: 'Cael', url: './assets/ca-cael-front.png', backUrl: './assets/ca-cael-back.png',
    skeletonType: 'humanoid', targetH: 1.92, res: 96,
    roughness: 0.72, metallic: 0.06, depthRatio: 0.72, maxChordRatio: 0.22, depthScale: 0.36, thickness: 0.14, normalStrength: 0.65,
    rimCol: [0.22, 0.36, 0.56], sss: 0.0, sssCol: [0.95, 0.44, 0.30], sheen: 0.08,
  },
  {
    id: 'lyra', name: 'Lyra', url: './assets/ca-lyra-front.png', backUrl: './assets/ca-lyra-back.png',
    skeletonType: 'humanoid', targetH: 1.82, res: 92,
    roughness: 0.74, metallic: 0.04, depthRatio: 0.72, maxChordRatio: 0.22, depthScale: 0.34, thickness: 0.14, normalStrength: 0.65,
    rimCol: [0.26, 0.48, 0.52], sss: 0.0, sssCol: [0.96, 0.46, 0.34], sheen: 0.12,
  },
  {
    id: 'vivi', name: 'Vivi-Lucca', url: './assets/ca-vivi-front.png', backUrl: './assets/ca-vivi-back.png',
    skeletonType: 'humanoid', targetH: 1.62, res: 92,
    roughness: 0.78, metallic: 0.05, depthRatio: 0.72, maxChordRatio: 0.22, depthScale: 0.38, thickness: 0.15, normalStrength: 0.65,
    rimCol: [0.54, 0.38, 0.16], sss: 0.0, sssCol: [0.90, 0.58, 0.24], sheen: 0.12,
  },
  {
    id: 'garnet', name: 'Garnet-Locke', url: './assets/ca-garnet-front.png', backUrl: './assets/ca-garnet-back.png',
    skeletonType: 'humanoid', targetH: 1.86, res: 86,
    roughness: 0.70, metallic: 0.07, depthRatio: 0.72, maxChordRatio: 0.22, depthScale: 0.35, thickness: 0.14, normalStrength: 0.65,
    rimCol: [0.22, 0.44, 0.36], sss: 0.0, sssCol: [0.94, 0.44, 0.30], sheen: 0.08,
  },
  {
    id: 'magitek', name: 'Magitek Vanguard', url: './assets/ca-magitek-front.png', backUrl: './assets/ca-magitek-back.png',
    skeletonType: 'humanoid', targetH: 2.38, res: 88,
    roughness: 0.40, metallic: 0.62, depthRatio: 0.76, maxChordRatio: 0.24, depthScale: 0.42, thickness: 0.16, normalStrength: 1.05,
    rimCol: [0.16, 0.52, 0.42], sss: 0.0, sssCol: [0.2, 0.8, 0.5], sheen: 0.08,
  },
  {
    id: 'lavos', name: 'Lavos-Sin', url: './assets/ca-lavos-front.png', backUrl: './assets/ca-lavos-back.png',
    skeletonType: 'winged', targetH: 3.45, res: 100,
    roughness: 0.38, metallic: 0.60, depthRatio: 0.76, maxChordRatio: 0.22, depthScale: 0.44, thickness: 0.16, normalStrength: 1.05,
    rimCol: [0.68, 0.42, 0.18], sss: 0.0, sssCol: [0.9, 0.3, 0.2], sheen: 0.12,
  },
  {
    id: 'bahamut', name: 'Bahamut-Chronos', url: './assets/ca-bahamut-front.png', backUrl: './assets/ca-bahamut-back.png',
    optional: true,
    skeletonType: 'winged', targetH: 4.85, res: 100,
    roughness: 0.36, metallic: 0.64, depthRatio: 0.76, maxChordRatio: 0.22, depthScale: 0.44, thickness: 0.16, normalStrength: 1.05,
    rimCol: [0.28, 0.86, 1.0], sss: 0.0, sssCol: [0.3, 0.78, 1.0], sheen: 0.14,
  },
  {
    id: 'melchior', name: 'Melchior-Cid', url: './assets/ca-melchior-front.png', backUrl: './assets/ca-melchior-back.png',
    skeletonType: 'humanoid', targetH: 1.94, res: 88,
    roughness: 0.76, metallic: 0.06, depthRatio: 0.72, maxChordRatio: 0.22, depthScale: 0.36, thickness: 0.14, normalStrength: 0.65,
    rimCol: [0.64, 0.44, 0.18], sss: 0.0, sssCol: [0.94, 0.46, 0.30], sheen: 0.10,
  },
  {
    id: 'mog', name: 'MOG-IX', url: './assets/ca-mog-front.png', backUrl: './assets/ca-mog-back.png',
    skeletonType: 'humanoid', targetH: 1.18, res: 84,
    roughness: 0.84, metallic: 0.04, depthRatio: 0.74, maxChordRatio: 0.22, depthScale: 0.38, thickness: 0.16, normalStrength: 0.62,
    rimCol: [0.76, 0.38, 0.62], sss: 0.0, sssCol: [0.98, 0.64, 0.74], sheen: 0.16,
  },
  {
    id: 'sentinel', name: 'Clockwork Sentinel', url: './assets/ca-sentinel-front.png', backUrl: './assets/ca-sentinel-back.png',
    skeletonType: 'humanoid', targetH: 2.28, res: 92,
    roughness: 0.36, metallic: 0.72, depthRatio: 0.76, maxChordRatio: 0.24, depthScale: 0.42, thickness: 0.16, normalStrength: 1.05,
    rimCol: [0.78, 0.56, 0.22], sss: 0.0, sssCol: [0.9, 0.6, 0.2], sheen: 0.08,
  },
  {
    id: 'wraith', name: 'Mist Wraith', url: './assets/ca-wraith-front.png', backUrl: './assets/ca-wraith-back.png',
    skeletonType: 'humanoid', targetH: 2.18, res: 90,
    roughness: 0.68, metallic: 0.24, depthRatio: 0.74, maxChordRatio: 0.23, depthScale: 0.38, thickness: 0.15, normalStrength: 0.85,
    rimCol: [0.50, 0.34, 0.90], sss: 0.0, sssCol: [0.6, 0.4, 0.9], sheen: 0.14,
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
  '1000': { base: [0.42, 0.39, 0.34], accent: [0.88, 0.70, 0.32], wet: 0.72 },
  '600':  { base: [0.22, 0.23, 0.27], accent: [0.34, 0.76, 0.66], wet: 0.82 },
  '1999': { base: [0.18, 0.20, 0.22], accent: [0.28, 0.80, 0.62], wet: 0.86 },
  'inf':  { base: [0.12, 0.11, 0.15], accent: [0.92, 0.72, 0.30], wet: 0.88 },
};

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

  const pPano = compileProg(gl, PANO_VERT, PANO_FRAG, 'pano');
  const pFloor = compileProg(gl, SANCTUARY_FLOOR_VERT, SANCTUARY_FLOOR_FRAG, 'floor');
  const pCone = compileProg(gl, CONE_VERT, CONE_FRAG, 'cone');
  const pSaber = compileProg(gl, SABER_VERT, SABER_FRAG, 'saber');
  const pFlare = compileProg(gl, FLARE_VERT, FLARE_FRAG, 'flare');
  const pPortal = compileProg(gl, PORTAL_VERT, PORTAL_FRAG, 'portal');
  const pSwarm = compileProg(gl, SWARM_VERT, SWARM_FRAG, 'swarm');
  const pShadowCatch = compileProg(gl, SHADOW_CATCHER_VERT, SHADOW_CATCHER_FRAG, 'shadowCatch');
  const pSkySea = compileProg(gl, SKY_SEA_VERT, SKY_SEA_FRAG, 'skySea');
  const pTransition = compileProg(gl, TRANSITION_VERT, TRANSITION_FRAG, 'transition');
  const pWeather = compileProg(gl, WEATHER_VERT, WEATHER_FRAG, 'weather');
  const emptyVao = gl.createVertexArray();

  // Floor quad VAO spanning flush circular travertine terrace + mist apron
  const floorGeo = new Float32Array([
    -15.6, 0, -16.4, 0, 1, 0, 0, 0,
     15.6, 0, -16.4, 0, 1, 0, 1, 0,
     15.6, 0,  14.8, 0, 1, 0, 1, 1,
    -15.6, 0,  14.8, 0, 1, 0, 0, 1,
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
  const pillarMesh = createInstancedMesh(gl, geoFlutedColumn(0.31, 0.39, 4.15, 16, 4), 12, { ...ARCH_BASE, detailMode: 6, metalness: 0.06, roughness: 0.56 });
  const basePlinthMesh = createInstancedMesh(gl, geoChamferBox(1.52, 0.28, 1.52, 0.06), 12, { ...ARCH_BASE, detailMode: 6, metalness: 0.10, roughness: 0.54 });
  const stepBaseMesh = createInstancedMesh(gl, geoCylinderY(0.46, 0.58, 0.24, 18, true, 0), 12, { ...ARCH_BASE, detailMode: 6, metalness: 0.14, roughness: 0.50 });
  const capitalRingMesh = createInstancedMesh(gl, geoCylinderY(0.56, 0.33, 0.32, 18, true, 0), 12, { ...ARCH_BASE, detailMode: 6, metalness: 0.18, roughness: 0.46 });
  const plinthMesh = createInstancedMesh(gl, geoChamferBox(1.22, 0.26, 1.22, 0.05), 16, { ...ARCH_BASE, detailMode: 6, metalness: 0.20, roughness: 0.44 });
  const brazierBowlMesh = createInstancedMesh(gl, geoBrazierBowl(0.42, 0.18, 0.28, 18), 10, { ...ARCH_BASE, detailMode: 0, metalness: 0.80, roughness: 0.28 });
  const brazierGemMesh = createInstancedMesh(gl, geoSphere(0.18, 10, 14), 24, { ...ARCH_BASE, detailMode: 5, metalness: 0.0, roughness: 0.1 });
  const haloRingMesh = createInstancedMesh(gl, geoTorusRing(1.85, 0.048, 48, 10), 28, { ...ARCH_BASE, detailMode: 5, metalness: 0.35, roughness: 0.18 });
  const hiltMesh = createInstancedMesh(gl, geoCylinder(0.022, 0.028, 0.28, 12, true, 0.0), 2, { ...ARCH_BASE, detailMode: 0, metalness: 0.80, roughness: 0.34 });
  const gunbladeCylMesh = createInstancedMesh(gl, geoCylinder(0.044, 0.044, 0.11, 12, true, 0.0), 2, { ...ARCH_BASE, detailMode: 0, metalness: 0.90, roughness: 0.22 });
  const gunbladeGuardMesh = createInstancedMesh(gl, geoChamferBox(0.068, 0.145, 0.17, 0.012), 2, { ...ARCH_BASE, detailMode: 0, metalness: 0.88, roughness: 0.22 });
  const gunbladeBladeMesh = createInstancedMesh(gl, geoGunbladeBlade(1.24, 0.115, 0.026), 2, { ...ARCH_BASE, detailMode: 0, metalness: 0.94, roughness: 0.15 });
  const gunbladeCoreMesh = createInstancedMesh(gl, geoOctaCore(0.028), 2, { ...ARCH_BASE, detailMode: 5, metalness: 0.15, roughness: 0.10 });
  // Lyra: Ivory-Gold Crystal Summoner Staff
  const lyraStaffMesh = createInstancedMesh(gl, geoCylinder(0.018, 0.022, 1.66, 10, true, 0.0), 2, { ...ARCH_BASE, detailMode: 0, metalness: 0.18, roughness: 0.42 });
  const lyraCollarMesh = createInstancedMesh(gl, geoTorusRing(0.125, 0.022, 22, 8), 2, { ...ARCH_BASE, detailMode: 0, metalness: 0.90, roughness: 0.22 });
  const lyraOrbMesh = createInstancedMesh(gl, geoOctaCore(0.072), 2, { ...ARCH_BASE, detailMode: 5, metalness: 0.12, roughness: 0.08 });
  // Vivi: Brass-Tipped Arcane Clockwork Rod
  const viviRodMesh = createInstancedMesh(gl, geoCylinder(0.020, 0.026, 1.44, 10, true, 0.0), 2, { ...ARCH_BASE, detailMode: 0, metalness: 0.24, roughness: 0.46 });
  const viviGearMesh = createInstancedMesh(gl, geoTorusRing(0.105, 0.022, 14, 6), 2, { ...ARCH_BASE, detailMode: 0, metalness: 0.92, roughness: 0.24 });
  const viviGemMesh = createInstancedMesh(gl, geoOctaCore(0.068), 2, { ...ARCH_BASE, detailMode: 5, metalness: 0.10, roughness: 0.10 });
  // Garnet: Twin Curved Sky-Pirate Daggers
  const daggerHiltMesh = createInstancedMesh(gl, geoCylinder(0.016, 0.020, 0.16, 10, true, 0.0), 2, { ...ARCH_BASE, detailMode: 0, metalness: 0.72, roughness: 0.36 });
  const daggerGuardMesh = createInstancedMesh(gl, geoChamferBox(0.044, 0.095, 0.036, 0.008), 2, { ...ARCH_BASE, detailMode: 0, metalness: 0.88, roughness: 0.24 });
  const daggerBladeMesh = createInstancedMesh(gl, geoDaggerBlade(0.58, 0.082, 0.085, 0.018), 2, { ...ARCH_BASE, detailMode: 0, metalness: 0.95, roughness: 0.14 });
  const chestBaseMesh = createInstancedMesh(gl, geoChamferBox(0.92, 0.48, 0.62, 0.05), 8, { ...ARCH_BASE, detailMode: 1, metalness: 0.44, roughness: 0.38 });
  const chestLidMesh = createInstancedMesh(gl, geoChamferBox(0.96, 0.22, 0.66, 0.06), 8, { ...ARCH_BASE, detailMode: 1, metalness: 0.70, roughness: 0.26 });
  const crystalMesh = createInstancedMesh(gl, geoOctaCore(0.32), 48, { ...ARCH_BASE, detailMode: 0, metalness: 0.24, roughness: 0.12 });

  // Procedural Skies-of-Arcadia Ornate Multi-Deck Epoch-Invincible & 4 Architectural Floating Islands
  const SHIP_BASE = {
    colored: true, hdr: true, envMode: 3,
    sunCol: [1.95, 1.72, 1.38], keyDir: [0.46, 0.56, -0.68],
    fillCol: [0.60, 0.82, 1.18], fillDir: [-0.46, 0.36, 0.62],
    fogCol: [0.84, 0.88, 0.96], fogDensity: 0.0038,
  };
  const shipHullMesh = createInstancedMesh(gl, geoAirshipHull(6.6, 2.25, 1.18, 12, 10), 2, { ...SHIP_BASE, detailMode: 1, metalness: 0.10, roughness: 0.54 });
  const shipKeelMesh = createInstancedMesh(gl, geoChamferBox(0.92, 0.42, 6.8, 0.14), 4, { ...SHIP_BASE, detailMode: 1, metalness: 0.14, roughness: 0.60 });
  const shipDeckMesh = createInstancedMesh(gl, geoChamferBox(1.86, 0.14, 5.1, 0.04), 4, { ...SHIP_BASE, detailMode: 1, metalness: 0.06, roughness: 0.64 });
  const shipCabinMesh = createInstancedMesh(gl, geoChamferBox(1.56, 0.92, 1.92, 0.10), 4, { ...SHIP_BASE, detailMode: 1, metalness: 0.12, roughness: 0.50 });
  const shipMastMesh = createInstancedMesh(gl, geoCylinderY(0.065, 0.115, 4.35, 10, true, 0), 6, { ...SHIP_BASE, detailMode: 0, metalness: 0.22, roughness: 0.52 });
  const shipYardMesh = createInstancedMesh(gl, geoCylinder(0.045, 0.045, 3.85, 8, true, 0), 6, { ...SHIP_BASE, detailMode: 0, metalness: 0.26, roughness: 0.48 });
  const shipNestMesh = createInstancedMesh(gl, geoCylinderY(0.32, 0.22, 0.28, 12, true, 0), 4, { ...SHIP_BASE, detailMode: 0, metalness: 0.34, roughness: 0.46 });
  const shipSailMesh = createInstancedMesh(gl, geoBillowSail(3.65, 2.18, 0.58, 10, 8), 2, { ...SHIP_BASE, detailMode: 0, metalness: 0.02, roughness: 0.84 });
  const shipSailSmallMesh = createInstancedMesh(gl, geoBillowSail(2.55, 1.48, 0.42, 8, 6), 2, { ...SHIP_BASE, detailMode: 0, metalness: 0.02, roughness: 0.84 });
  const shipWingMesh = createInstancedMesh(gl, geoChamferBox(2.55, 0.14, 1.18, 0.04), 4, { ...SHIP_BASE, detailMode: 0, metalness: 0.58, roughness: 0.32 });
  const shipTurbineMesh = createInstancedMesh(gl, geoCylinder(0.38, 0.46, 1.92, 14, true, 0), 4, { ...SHIP_BASE, detailMode: 0, metalness: 0.86, roughness: 0.24 });
  const shipPropMesh = createInstancedMesh(gl, geoChamferBox(1.56, 0.15, 0.06, 0.02), 4, { ...SHIP_BASE, detailMode: 0, metalness: 0.88, roughness: 0.20 });
  const shipCrystalMesh = createInstancedMesh(gl, geoOctaCore(0.56), 6, { ...SHIP_BASE, detailMode: 5, metalness: 0.18, roughness: 0.08 });
  const shipStackMesh = createInstancedMesh(gl, geoCylinderY(0.28, 0.36, 1.85, 12, true, 0), 8, { ...SHIP_BASE, detailMode: 0, metalness: 0.72, roughness: 0.34 });
  const shipDomeMesh = createInstancedMesh(gl, geoSphere(1.0, 14, 16), 8, { ...SHIP_BASE, detailMode: 1, metalness: 0.68, roughness: 0.26 });
  const shipRingMesh = createInstancedMesh(gl, geoTorusRing(1.0, 0.085, 32, 8), 16, { ...SHIP_BASE, detailMode: 5, metalness: 0.62, roughness: 0.22 });
  const shipWindowMesh = createInstancedMesh(gl, geoChamferBox(0.30, 0.28, 0.08, 0.02), 8, { ...SHIP_BASE, detailMode: 5, metalness: 0.10, roughness: 0.10 });
  const islandRockMesh = createInstancedMesh(gl, geoOctaCore(3.8), 14, { ...SHIP_BASE, detailMode: 0, metalness: 0.06, roughness: 0.84 });
  const islandTopMesh = createInstancedMesh(gl, geoCylinderY(4.4, 3.5, 1.15, 12, true, 0), 6, { ...SHIP_BASE, detailMode: 0, metalness: 0.04, roughness: 0.78 });
  const islandSpireMesh = createInstancedMesh(gl, geoCylinderY(0.28, 1.05, 3.6, 10, true, 0), 10, { ...SHIP_BASE, detailMode: 0, metalness: 0.24, roughness: 0.48 });
  const islandTowerMesh = createInstancedMesh(gl, geoChamferBox(1.42, 4.4, 1.42, 0.08), 8, { ...SHIP_BASE, detailMode: 0, metalness: 0.10, roughness: 0.72 });

  const staticArchMeshes = [pillarMesh, basePlinthMesh, stepBaseMesh, capitalRingMesh, plinthMesh, brazierBowlMesh];
  const allInstMeshes = [...staticArchMeshes, brazierGemMesh, haloRingMesh, chestBaseMesh, chestLidMesh, crystalMesh];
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
    islandRockMesh, islandTopMesh, islandSpireMesh, islandTowerMesh,
  ];

  // Pre-build INT8 Quantized BVH per Era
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
  const orbit = { yaw: 0.22, pitch: 0.26, dist: 9.0, dragging: false, lastX: 0, lastY: 0, pointerId: null };

  function onPointerDown(e) {
    if (cameraMode !== 'orbit') return;
    orbit.dragging = true; orbit.lastX = e.clientX; orbit.lastY = e.clientY; orbit.pointerId = e.pointerId;
    canvas.style.cursor = 'grabbing';
    try { canvas.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
  }
  function onPointerMove(e) {
    if (cameraMode !== 'orbit' || !orbit.dragging) return;
    const dx = e.clientX - orbit.lastX;
    const dy = e.clientY - orbit.lastY;
    orbit.lastX = e.clientX; orbit.lastY = e.clientY;
    orbit.yaw -= dx * 0.0085;
    orbit.pitch = clamp(orbit.pitch + dy * 0.0065, 0.06, 1.38);
  }
  function onPointerUp() {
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
  const shadowsBuf = new Float32Array(64);
  const poolsBuf = new Float32Array(32);
  const poolColsBuf = new Float32Array(24);
  const pLightPosBuf = new Float32Array(12);
  const pLightColBuf = new Float32Array(12);
  const brazierPosBuf = new Float32Array(18);
  const brazierColBuf = new Float32Array(18);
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
  const tmpHand = new Float32Array(3);
  const tmpHandL = new Float32Array(3);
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
    normalScale: 0.42, sss: 0, sssCol: [0.95, 0.44, 0.30], sheen: 0.1,
    emissiveScale: 1.35, ambientSky: new Float32Array([0.62, 0.70, 0.84]),
    ambientGround: new Float32Array([0.36, 0.30, 0.24]), ambientStrength: 0.85,
  };

  // Constant static colors (warm sunlit classical travertine / marble!)
  const COL_COL_LIGHT = [0.88, 0.84, 0.76];
  const COL_COL_1999 = [0.54, 0.56, 0.60];
  const COL_COL_INF = [0.44, 0.42, 0.52];
  const COL_BRONZE_BOWL = [0.64, 0.48, 0.24];
  const COL_GATE_PILLAR = [0.84, 0.80, 0.72];
  const COL_HILT = [0.18, 0.16, 0.16];
  const COL_GB_CYL = [0.56, 0.58, 0.64];
  const COL_GB_GUARD = [0.74, 0.58, 0.30];
  const COL_GB_BLADE = [0.88, 0.92, 0.96];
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
  const COL_LYRA_IVORY = [0.92, 0.88, 0.78];
  const COL_LYRA_GOLD = [0.94, 0.76, 0.30];
  const COL_LYRA_ORB = [0.34, 0.94, 1.0];
  const COL_VIVI_WOOD = [0.30, 0.16, 0.08];
  const COL_VIVI_BRASS = [0.84, 0.62, 0.22];
  const COL_VIVI_GEM = [0.98, 0.68, 0.20];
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
  const WEATHER_MODES = { clear: 0, rain: 1, embers: 2, pyreflies: 3 };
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
      const workerUrl = new URL('./rig-worker.mjs', import.meta.url);
      for (let i = 0; i < RIG_POOL_SIZE; i++) {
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
  const cullStats = { visibleProps: 0, totalProps: 0, culledNodes: 0, testedNodes: 0 };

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
            const frontRgba = imageSourceToRGBA(frontEl, 512);
            const backRgba = backEl ? imageSourceToRGBA(backEl, 512) : null;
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
          const rgba = imageSourceToRGBA(frontEl, 512);
          const backRgba = backEl ? imageSourceToRGBA(backEl, 512) : null;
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

    // Queue remaining scenes, era panoramas & RigMesh-3D cast in silky 28ms background slices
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
      workerActive: Boolean(rigWorkerActive && rigWorkers.some((w) => !w.dead)),
      actorsRigMsAvg: rigCount > 0 ? Math.round((rigTotalMs / rigCount) * 10) / 10 : 0,
    };
  }

  // Natural heroic character poses & live 26-bone celestial wing flapping (ZERO allocations!)
  function sampleHeroicPose(entry, actorId, clip, t) {
    const ov = entry.poseOv;
    const n = entry.rig.boneCount;
    const sway = Math.sin(t * 1.45 + actorId.charCodeAt(0) * 0.7);
    const breath = Math.sin(t * 2.2 + actorId.charCodeAt(0));

    if (clip === 'idle') {
      if (actorId === 'cael') {
        // Relaxed heroic swordsman Gunblade guard (sampleArticulatedPose already lowers arms!)
        ov.headYaw = -0.05 + sway * 0.03;
        ov.torsoTwist = 0.12;
        ov.rArmRaise = 0.0;
        ov.lArmRaise = 0.0;
        ov.legStride = 0.10;
      } else if (actorId === 'lyra') {
        ov.headYaw = 0.08 + sway * 0.04;
        ov.torsoTwist = -0.08;
        ov.rArmRaise = 0.0;
        ov.lArmRaise = 0.0;
        ov.legStride = -0.06;
      } else if (actorId === 'vivi') {
        ov.headYaw = -0.10 + Math.sin(t * 1.9) * 0.08;
        ov.torsoTwist = 0.06;
        ov.rArmRaise = 0.0;
        ov.lArmRaise = 0.0;
        ov.legStride = 0.08;
      } else if (actorId === 'garnet') {
        ov.headYaw = 0.06 + sway * 0.04;
        ov.torsoTwist = -0.10;
        ov.rArmRaise = 0.0;
        ov.lArmRaise = 0.0;
        ov.legStride = 0.14;
      } else if (actorId === 'magitek') {
        ov.headYaw = Math.sin(t * 0.8) * 0.08;
        ov.torsoTwist = -0.05;
        ov.rArmRaise = 0.0;
        ov.lArmRaise = 0.0;
        ov.legStride = 0.06;
      } else if (actorId === 'melchior') {
        ov.headYaw = Math.sin(t * 1.1) * 0.07;
        ov.torsoTwist = 0.04;
        ov.rArmRaise = 0.0;
        ov.lArmRaise = 0.0;
        ov.legStride = 0.04;
      } else if (actorId === 'mog') {
        ov.headYaw = Math.sin(t * 2.4) * 0.14;
        ov.torsoTwist = Math.sin(t * 2.0) * 0.08;
        ov.rArmRaise = 0.0;
        ov.lArmRaise = 0.0;
        ov.legStride = 0.04;
      } else if (actorId === 'sentinel') {
        ov.headYaw = Math.sin(t * 0.9) * 0.10;
        ov.torsoTwist = -0.06;
        ov.rArmRaise = 0.0;
        ov.lArmRaise = 0.0;
        ov.legStride = 0.08;
      } else if (actorId === 'wraith') {
        ov.headYaw = Math.sin(t * 1.2) * 0.12;
        ov.torsoTwist = Math.sin(t * 0.9) * 0.08;
        ov.rArmRaise = 0.0;
        ov.lArmRaise = 0.0;
        ov.legStride = 0.0;
      } else {
        ov.headYaw = Math.sin(t * 0.75) * 0.08;
        ov.torsoTwist = Math.sin(t * 0.55) * 0.05;
        ov.rArmRaise = 0.0;
        ov.lArmRaise = 0.0;
        ov.legStride = 0.0;
      }
    } else {
      ov.headYaw = 0; ov.torsoTwist = 0;
      ov.rArmRaise = 0; ov.lArmRaise = 0; ov.legStride = 0;
    }

    const basePose = sampleArticulatedPose(entry.rig, clip, t, ov, entry.scratch);
    const tw = entry.scratch.twists;

    // Fine anatomical joint polish (complementing relaxed base arms — ZERO torso clipping!)
    if (clip === 'idle') {
      if (actorId === 'cael') {
        addBoneTrans(tw, 0, 0, -0.014, 0, n);
        addBoneRot(tw, 0, 0.02, 0, -0.02, n);
        addBoneRot(tw, 1, 0.04, 0.04, 0.015, n);
        addBoneRot(tw, 6, -0.12 + breath * 0.02, 0, -0.04, n);
        addBoneRot(tw, 7, -0.26 - breath * 0.02, 0, 0, n);
        addBoneRot(tw, 10, -0.22, -0.05, -0.10, n);
        addBoneRot(tw, 11, -0.32 + breath * 0.02, 0, 0, n);
        addBoneRot(tw, 14, 0.08, 0, 0, n);
        addBoneRot(tw, 17, 0.10, 0, 0, n);
      } else if (actorId === 'lyra') {
        addBoneRot(tw, 4, -0.02, 0, -0.025 + sway * 0.018, n);
        addBoneRot(tw, 6, -0.18, 0, -0.04, n);
        addBoneRot(tw, 7, -0.34 + breath * 0.03, 0, 0, n);
        addBoneRot(tw, 10, -0.16, 0, 0.04, n);
        addBoneRot(tw, 11, -0.28 - breath * 0.02, 0, 0, n);
      } else if (actorId === 'vivi') {
        addBoneRot(tw, 1, 0.04, 0, 0, n);
        addBoneRot(tw, 2, 0.03, 0, sway * 0.025, n);
        addBoneRot(tw, 6, -0.16 + breath * 0.03, 0, -0.02, n);
        addBoneRot(tw, 7, -0.36, 0, 0, n);
        addBoneRot(tw, 10, -0.22 - breath * 0.03, 0, 0.02, n);
        addBoneRot(tw, 11, -0.40, 0, 0, n);
      } else if (actorId === 'garnet') {
        addBoneTrans(tw, 0, 0, -0.02, 0, n);
        addBoneRot(tw, 1, 0.05, 0, 0, n);
        addBoneRot(tw, 6, -0.22, 0, -0.04, n);
        addBoneRot(tw, 7, -0.42, 0, 0, n);
        addBoneRot(tw, 10, -0.20, 0, 0.04, n);
        addBoneRot(tw, 11, -0.38, 0, 0, n);
        addBoneRot(tw, 14, 0.14, 0, 0, n);
        addBoneRot(tw, 17, 0.12, 0, 0, n);
      } else if (actorId === 'magitek') {
        addBoneRot(tw, 6, -0.10, 0, -0.04, n);
        addBoneRot(tw, 7, -0.24, 0, 0, n);
        addBoneRot(tw, 10, -0.10, 0, 0.04, n);
        addBoneRot(tw, 11, -0.24, 0, 0, n);
      } else if (actorId === 'melchior') {
        addBoneRot(tw, 1, 0.04, 0, 0, n);
        addBoneRot(tw, 6, -0.14 + breath * 0.02, 0, -0.04, n);
        addBoneRot(tw, 7, -0.28, 0, 0, n);
        addBoneRot(tw, 10, -0.14 - breath * 0.02, 0, 0.04, n);
        addBoneRot(tw, 11, -0.28, 0, 0, n);
      } else if (actorId === 'mog') {
        addBoneTrans(tw, 0, 0, Math.abs(Math.sin(t * 3.1)) * 0.032, 0, n);
        addBoneRot(tw, 6, -0.20, 0, -0.10 + Math.sin(t * 3.1) * 0.08, n);
        addBoneRot(tw, 10, -0.20, 0, 0.10 - Math.sin(t * 3.1) * 0.08, n);
      } else if (actorId === 'sentinel') {
        addBoneRot(tw, 6, -0.12, 0, -0.04, n);
        addBoneRot(tw, 7, -0.28, 0, 0, n);
        addBoneRot(tw, 10, -0.12, 0, 0.04, n);
        addBoneRot(tw, 11, -0.28, 0, 0, n);
      } else if (actorId === 'wraith') {
        addBoneTrans(tw, 0, 0, Math.sin(t * 1.9) * 0.055, 0, n);
        addBoneRot(tw, 1, 0.05, 0, Math.sin(t * 1.3) * 0.04, n);
        addBoneRot(tw, 6, -0.18 + breath * 0.04, 0, -0.06, n);
        addBoneRot(tw, 10, -0.18 - breath * 0.04, 0, 0.06, n);
      }
    } else if (clip === 'walk' && (actorId === 'lyra' || actorId === 'vivi')) {
      // Moderate hip swing for skirt/robe wearers so fabric glides smoothly
      tw[13 * 6 + 3] *= 0.58;
      tw[16 * 6 + 3] *= 0.58;
      tw[14 * 6 + 3] *= 0.72;
      tw[17 * 6 + 3] *= 0.72;
    }

    // Majestic undulating wing-flap enhancement for 26-bone winged bosses/summons
    if (entry.def.skeletonType === 'winged' && n >= 26) {
      const speed = actorId === 'bahamut' ? 2.4 : 1.55;
      const amp = actorId === 'bahamut' ? 0.28 : 0.20;
      const wPh = t * speed;
      const w0 = Math.sin(wPh);
      const w1 = Math.sin(wPh - 0.65);
      const w2 = Math.sin(wPh - 1.25);
      const sweep = Math.cos(wPh) * 0.11;
      // Left wing (+X): +rz lifts up; Right wing (-X): -rz lifts up
      addBoneRot(tw, 20, 0, -0.06 + sweep, 0.08 + w0 * amp, n);
      addBoneRot(tw, 21, 0, sweep * 0.7, w1 * amp * 0.85, n);
      addBoneRot(tw, 22, 0, sweep * 0.45, w2 * amp * 1.05, n);
      addBoneRot(tw, 23, 0, 0.06 - sweep, -0.08 - w0 * amp, n);
      addBoneRot(tw, 24, 0, -sweep * 0.7, -w1 * amp * 0.85, n);
      addBoneRot(tw, 25, 0, -sweep * 0.45, -w2 * amp * 1.05, n);
    }

    const ev = evaluateRig(entry.rig.skeleton, tw, entry.evalScratch);
    const bp = entry.scratch.bonePositions;
    const wp = ev.worldPoses;
    for (let i = 0; i < n; i++) {
      bp[i * 3] = wp[i * 7 + 4];
      bp[i * 3 + 1] = wp[i * 7 + 5];
      bp[i * 3 + 2] = wp[i * 7 + 6];
    }
    return { skinDualQuats: ev.skinDualQuats, bonePositions: bp };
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
      const fx = Math.sin(shipYaw), fz = Math.cos(shipYaw);
      tmpEye[0] = shipX - fx * 16.0;
      tmpEye[1] = 9.0;
      tmpEye[2] = shipZ - fz * 16.0;
      tmpTarget[0] = shipX + fx * 3.8;
      tmpTarget[1] = 0.9;
      tmpTarget[2] = shipZ + fz * 3.8;
      fovDeg = 48;
    } else if (sim.state.replaying && sim.state.cameraPose && sim.state.cameraPose.length >= 7) {
      const cp = sim.state.cameraPose;
      const qw = cp[0], qx = cp[1], qy = cp[2], qz = cp[3];
      const fx = -2 * (qx * qz + qw * qy);
      const fy = -2 * (qy * qz - qw * qx);
      const fz = -(1 - 2 * (qx * qx + qy * qy));
      tmpEye[0] = cp[4]; tmpEye[1] = Math.max(0.8, cp[5]); tmpEye[2] = cp[6];
      tmpTarget[0] = cp[4] + fx * 9.0; tmpTarget[1] = Math.max(0.5, cp[5] + fy * 9.0); tmpTarget[2] = cp[6] + fz * 9.0;
    } else if (isTitle) {
      tmpEye[0] = Math.sin(t * 0.16) * 1.4; tmpEye[1] = 2.28; tmpEye[2] = 8.4;
      tmpTarget[0] = 0; tmpTarget[1] = 1.38; tmpTarget[2] = -0.8;
    } else if (isBattle) {
      if (summonOn) {
        const sp = 1.0 - clamp(sim.state.summonTimer / 3.2, 0, 1);
        tmpEye[0] = Math.sin(sp * Math.PI) * 1.45; tmpEye[1] = 2.15; tmpEye[2] = 10.6;
        tmpTarget[0] = 0; tmpTarget[1] = 2.45; tmpTarget[2] = -2.0;
      } else {
        // Dramatic off-axis 3/4 JRPG battle camera showing heroes squared up to the boss!
        tmpEye[0] = 3.6 + Math.sin(t * 0.28) * 0.35; tmpEye[1] = 2.25; tmpEye[2] = 7.2;
        tmpTarget[0] = -0.2; tmpTarget[1] = 1.65; tmpTarget[2] = -1.2;
      }
    } else if (fixedCam) {
      // Calibrated FFVII/VIII/IX/X fixed-camera pre-rendered scene view
      tmpEye[0] = fixedCam.eye[0]; tmpEye[1] = fixedCam.eye[1]; tmpEye[2] = fixedCam.eye[2];
      tmpTarget[0] = fixedCam.target[0]; tmpTarget[1] = fixedCam.target[1]; tmpTarget[2] = fixedCam.target[2];
      fovDeg = fixedCam.fov || 44;
    } else {
      tmpEye[0] = sim.state.playerX * 0.42; tmpEye[1] = 3.25; tmpEye[2] = sim.state.playerZ + 6.95;
      tmpTarget[0] = sim.state.playerX * 0.72; tmpTarget[1] = 1.30; tmpTarget[2] = sim.state.playerZ - 1.6;
    }

    cam.eye[0] = tmpEye[0] + sx; cam.eye[1] = tmpEye[1] + sy; cam.eye[2] = tmpEye[2];
    cam.target[0] = tmpTarget[0] + sx * 0.3; cam.target[1] = tmpTarget[1] + sy * 0.3; cam.target[2] = tmpTarget[2];

    const asp = width / Math.max(1, height);
    mat4LookAt(cam.eye, cam.target, [0, 1, 0], cam.view);
    mat4Perspective((fovDeg * Math.PI) / 180, asp, cam.near, cam.far, cam.proj);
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
      ? (qualityKey === 'ultra' ? 360 : qualityKey === 'high' ? 240 : 140)
      : (qualityKey === 'ultra' ? 180 : qualityKey === 'high' ? 120 : 70);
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
  function drawActorEntry(entry, actorId, clip, animTime, wx, wy, wz, yaw, scaleMul, eraId, theme, summonOn, ruinTint = 0.0, isEnemy = false) {
    if (!entry) return;
    const pose = sampleHeroicPose(entry, actorId, clip, animTime);
    qWXYZFromYawInto(yaw, tmpQ);
    poseBuf7[0] = tmpQ[0]; poseBuf7[1] = tmpQ[1]; poseBuf7[2] = tmpQ[2]; poseBuf7[3] = tmpQ[3];
    poseBuf7[4] = wx; poseBuf7[5] = wy + entry.groundY * scaleMul; poseBuf7[6] = wz;

    keyPosBuf[0] = wx + (isEnemy ? 2.0 : -2.2);
    keyPosBuf[1] = isEnemy ? 4.4 : 3.8;
    keyPosBuf[2] = wz + 3.2;

    if (isEnemy) {
      keyColBuf[0] = 2.60 + ruinTint * 0.85;
      keyColBuf[1] = 2.22 - ruinTint * 0.55;
      keyColBuf[2] = 1.90 - ruinTint * 0.65;
      fillPosBuf[0] = wx - 2.6; fillPosBuf[1] = 2.8; fillPosBuf[2] = wz + 1.4;
      fillColBuf[0] = 0.82 + ruinTint * 0.60;
      fillColBuf[1] = 1.05 - ruinTint * 0.30;
      fillColBuf[2] = 1.42 - ruinTint * 0.55;
      drawStateOpts.ambientSky[0] = 0.56; drawStateOpts.ambientSky[1] = 0.56; drawStateOpts.ambientSky[2] = 0.82;
      drawStateOpts.ambientGround[0] = 0.30; drawStateOpts.ambientGround[1] = 0.24; drawStateOpts.ambientGround[2] = 0.38;
      drawStateOpts.ambientStrength = 0.82;
      drawStateOpts.normalScale = 0.72;
      drawStateOpts.emissiveScale = 1.50;
    } else {
      if (eraId === '1000') {
        keyColBuf[0] = 2.40; keyColBuf[1] = 2.15; keyColBuf[2] = 1.85;
        drawStateOpts.ambientSky[0] = 0.62; drawStateOpts.ambientSky[1] = 0.70; drawStateOpts.ambientSky[2] = 0.84;
        drawStateOpts.ambientGround[0] = 0.36; drawStateOpts.ambientGround[1] = 0.30; drawStateOpts.ambientGround[2] = 0.24;
        drawStateOpts.ambientStrength = 0.85;
      } else if (eraId === 'inf') {
        keyColBuf[0] = 2.25; keyColBuf[1] = 1.98; keyColBuf[2] = 1.78;
        drawStateOpts.ambientSky[0] = 0.46; drawStateOpts.ambientSky[1] = 0.48; drawStateOpts.ambientSky[2] = 0.72;
        drawStateOpts.ambientGround[0] = 0.28; drawStateOpts.ambientGround[1] = 0.22; drawStateOpts.ambientGround[2] = 0.36;
        drawStateOpts.ambientStrength = 0.75;
      } else {
        keyColBuf[0] = 2.15; keyColBuf[1] = 2.02; keyColBuf[2] = 1.88;
        drawStateOpts.ambientSky[0] = 0.48; drawStateOpts.ambientSky[1] = 0.56; drawStateOpts.ambientSky[2] = 0.68;
        drawStateOpts.ambientGround[0] = 0.26; drawStateOpts.ambientGround[1] = 0.24; drawStateOpts.ambientGround[2] = 0.26;
        drawStateOpts.ambientStrength = 0.70;
      }
      fillPosBuf[0] = wx + 2.4; fillPosBuf[1] = 2.6; fillPosBuf[2] = wz - 1.8;
      fillColBuf[0] = 0.85 + theme.accent[0] * 0.22;
      fillColBuf[1] = 1.02 + theme.accent[1] * 0.22;
      fillColBuf[2] = 1.28 + theme.accent[2] * 0.22;
      drawStateOpts.normalScale = 0.42;
      drawStateOpts.emissiveScale = 1.35;
    }

    if (ruinTint > 0.2) { rimColBuf[0] = 1.0; rimColBuf[1] = 0.28; rimColBuf[2] = 0.14; }
    else if (summonOn && !isEnemy) { rimColBuf[0] = 0.34; rimColBuf[1] = 0.88; rimColBuf[2] = 1.0; }
    else { rimColBuf[0] = entry.def.rimCol[0]; rimColBuf[1] = entry.def.rimCol[1]; rimColBuf[2] = entry.def.rimCol[2]; }

    drawStateOpts.scale = entry.scale * scaleMul;
    drawStateOpts.sss = 0.0;
    drawStateOpts.sssCol = entry.def.sssCol;
    drawStateOpts.sheen = entry.def.sheen;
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

    const shipY = 0.25 + Math.sin(t * 1.45) * 0.24;
    const shipPitch = Math.sin(t * 0.92) * 0.035;

    // 1. Endless golden-azure cloud ocean sky dome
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
    gl.bindVertexArray(emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    frameDrawCalls++; frameTris += 1;

    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.enable(gl.CULL_FACE);

    // 2. Build ship orientation quaternion & local-to-world packer
    qAxisAngleXYZWInto(0, 1, 0, shipYaw, tmpQYaw);
    qAxisAngleXYZWInto(1, 0, 0, shipPitch, tmpQPitch);
    qAxisAngleXYZWInto(0, 0, 1, shipBankSmooth, tmpQRoll);
    qMulXYZWInto(tmpQYaw, tmpQPitch, tmpQ);
    qMulXYZWInto(tmpQ, tmpQRoll, tmpQShip);

    const packShipPart = (mesh, idx, lx, ly, lz, qLocal, s, col, emissive = 0.0) => {
      qRotateVecXYZWInto(lx, ly, lz, tmpQShip, tmpShipOff);
      const px = shipX + tmpShipOff[0];
      const py = shipY + tmpShipOff[1];
      const pz = shipZ + tmpShipOff[2];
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

    // 3. 4 Distinct Architectural Floating Sky-Islands + 5 Shimmering Discoveries
    let rockN = 0, topN = 0, spireN = 0, towerN = 0, haloN = 0, crysN = 0;
    qXYZWFromEulerInto(-Math.PI * 0.5, 0, 0, tmpQ2);

    for (let i = 0; i < SKY_ISLANDS.length; i++) {
      const isl = SKY_ISLANDS[i];
      const iy = -0.8 + Math.sin(t * 0.72 + i * 1.7) * 0.25;
      hexToLinearRgbInto(isl.color, tmpIslandCol);

      // Multi-tiered sculpted floating rock underbelly
      qXYZWFromEulerInto(Math.PI, i * 0.9, 0.08, tmpQ);
      packInst(islandRockMesh, rockN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], isl.x, iy - 2.35, isl.z, 1.08, COL_ISLAND_ROCK[0], COL_ISLAND_ROCK[1], COL_ISLAND_ROCK[2], 0.0);
      qXYZWFromEulerInto(Math.PI, i * 1.7 + 0.5, -0.05, tmpQ);
      packInst(islandRockMesh, rockN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], isl.x + 1.8, iy - 3.6, isl.z - 1.1, 0.52, COL_ISLAND_ROCK[0] * 0.9, COL_ISLAND_ROCK[1] * 0.9, COL_ISLAND_ROCK[2] * 0.95, 0.0);
      packInst(haloRingMesh, haloN++, tmpQ2[0], tmpQ2[1], tmpQ2[2], tmpQ2[3], isl.x, iy + 0.62, isl.z, 2.75 + Math.sin(t * 1.8 + i) * 0.14, tmpIslandCol[0], tmpIslandCol[1], tmpIslandCol[2], 1.10);

      if (isl.id === 'zeal_lindblum') {
        // Zeal: lush sunlit terrace + golden domed observatory + brass telescope ring + waterfall mist cone
        qXYZWFromEulerInto(0, i * 0.65, 0, tmpQ);
        packInst(islandTopMesh, topN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], isl.x, iy, isl.z, 1.04, COL_ISLAND_MOSS[0], COL_ISLAND_MOSS[1], COL_ISLAND_MOSS[2], 0.02);
        packInst(islandSpireMesh, spireN++, 0, 0, 0, 1, isl.x, iy + 1.8, isl.z, 0.85, COL_ZEAL_STONE[0], COL_ZEAL_STONE[1], COL_ZEAL_STONE[2], 0.04);
        packInst(shipDomeMesh, domeN++, 0, 0, 0, 1, isl.x, iy + 3.25, isl.z, 1.85, COL_ZEAL_GOLD[0], COL_ZEAL_GOLD[1], COL_ZEAL_GOLD[2], 0.18);
        qXYZWFromEulerInto(0.45, t * 0.35, 0.25, tmpQ3);
        packInst(shipRingMesh, ringN++, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3], isl.x, iy + 3.45, isl.z, 2.65, COL_ZEAL_GOLD[0], COL_ZEAL_GOLD[1], COL_ZEAL_GOLD[2], 0.65);
        packInst(islandSpireMesh, spireN++, 0, 0, 0, 1, isl.x + 2.1, iy + 1.4, isl.z + 1.2, 0.50, COL_ZEAL_STONE[0], COL_ZEAL_STONE[1], COL_ZEAL_STONE[2], 0.05);
      } else if (isl.id === 'mist_archipelago') {
        // Mist: gothic ruined clocktower + glowing amber clock face + tall belfry spire
        qXYZWFromEulerInto(0, 0.4, 0, tmpQ);
        packInst(islandTopMesh, topN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], isl.x, iy, isl.z, 0.98, 0.22, 0.28, 0.30, 0.01);
        packInst(islandTowerMesh, towerN++, 0, 0, 0, 1, isl.x, iy + 2.55, isl.z, 1.08, COL_MIST_SLATE[0], COL_MIST_SLATE[1], COL_MIST_SLATE[2], 0.02);
        packInst(islandSpireMesh, spireN++, 0, 0, 0, 1, isl.x, iy + 5.75, isl.z, 0.88, COL_MIST_SLATE[0] * 1.1, COL_MIST_SLATE[1] * 1.1, COL_MIST_SLATE[2] * 1.2, 0.06);
        packInst(shipWindowMesh, winN++, 0, 0, 0, 1, isl.x, iy + 3.85, isl.z + 0.82, 2.4, COL_MIST_GLOW[0], COL_MIST_GLOW[1], COL_MIST_GLOW[2], 1.75);
        packInst(shipWindowMesh, winN++, 0, 0, 0, 1, isl.x, iy + 3.85, isl.z - 0.82, 2.4, COL_MIST_GLOW[0], COL_MIST_GLOW[1], COL_MIST_GLOW[2], 1.75);
        packInst(islandTowerMesh, towerN++, 0, 0, 0, 1, isl.x - 2.1, iy + 1.5, isl.z + 1.0, 0.56, COL_MIST_SLATE[0], COL_MIST_SLATE[1], COL_MIST_SLATE[2], 0.02);
      } else if (isl.id === 'spire_of_ash') {
        // Spire: industrial Mako iron plate + twin smokestacks + glowing teal reactor ring
        qXYZWFromEulerInto(0, 0.15, 0, tmpQ);
        packInst(islandTopMesh, topN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], isl.x, iy, isl.z, 1.02, COL_SPIRE_IRON[0], COL_SPIRE_IRON[1], COL_SPIRE_IRON[2], 0.02);
        packInst(shipStackMesh, stackN++, 0, 0, 0, 1, isl.x - 1.45, iy + 2.65, isl.z - 0.6, 1.85, COL_SPIRE_IRON[0] * 1.2, COL_SPIRE_IRON[1] * 1.2, COL_SPIRE_IRON[2] * 1.3, 0.04);
        packInst(shipStackMesh, stackN++, 0, 0, 0, 1, isl.x + 1.55, iy + 2.15, isl.z - 0.9, 1.45, COL_SPIRE_IRON[0] * 1.2, COL_SPIRE_IRON[1] * 1.2, COL_SPIRE_IRON[2] * 1.3, 0.04);
        packInst(shipRingMesh, ringN++, tmpQ2[0], tmpQ2[1], tmpQ2[2], tmpQ2[3], isl.x, iy + 1.95, isl.z + 0.35, 2.35 + Math.sin(t * 2.5) * 0.12, COL_SPIRE_TEAL[0], COL_SPIRE_TEAL[1], COL_SPIRE_TEAL[2], 1.65);
        packInst(shipCrystalMesh, sCrysN++, 0, 0, 0, 1, isl.x, iy + 1.95, isl.z + 0.35, 1.15, COL_SPIRE_TEAL[0], COL_SPIRE_TEAL[1], COL_SPIRE_TEAL[2], 1.75);
      } else {
        // Farplane: twilight obsidian sanctum + celestial counter-rotating golden astrolabe rings
        qXYZWFromEulerInto(0, 0.8, 0, tmpQ);
        packInst(islandTopMesh, topN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], isl.x, iy, isl.z, 1.05, COL_FARP_OBSIDIAN[0], COL_FARP_OBSIDIAN[1], COL_FARP_OBSIDIAN[2], 0.04);
        packInst(islandSpireMesh, spireN++, 0, 0, 0, 1, isl.x, iy + 2.15, isl.z, 0.72, COL_FARP_OBSIDIAN[0] * 1.4, COL_FARP_OBSIDIAN[1] * 1.3, COL_FARP_OBSIDIAN[2] * 1.6, 0.14);
        qXYZWFromEulerInto(0.32, t * 0.42, -t * 0.35, tmpQ3);
        packInst(shipRingMesh, ringN++, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3], isl.x, iy + 4.35, isl.z, 3.05, COL_FARP_GOLD[0], COL_FARP_GOLD[1], COL_FARP_GOLD[2], 1.45);
        qXYZWFromEulerInto(-0.48, -t * 0.56, t * 0.44, tmpQ4);
        packInst(shipRingMesh, ringN++, tmpQ4[0], tmpQ4[1], tmpQ4[2], tmpQ4[3], isl.x, iy + 4.35, isl.z, 2.25, COL_WAKE_CYAN[0], COL_WAKE_CYAN[1], COL_WAKE_CYAN[2], 1.25);
        packInst(shipCrystalMesh, sCrysN++, 0, 0, 0, 1, isl.x, iy + 4.35, isl.z, 1.20, COL_FARP_GOLD[0], COL_FARP_GOLD[1], COL_FARP_GOLD[2], 1.85);
      }
    }

    for (let i = 0; i < SKY_DISCOVERIES.length; i++) {
      const d = SKY_DISCOVERIES[i];
      const found = isSkyDiscovered(sim, d.id);
      const bob = Math.sin(t * 2.4 + i * 1.3) * 0.35;
      const col = found ? COL_HALO_CYAN : COL_SUMMON_GOLD;
      qXYZWFromEulerInto(0.35, t * 1.9 + i, 0.2, tmpQ);
      packInst(crystalMesh, crysN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], d.x, 1.15 + bob, d.z, found ? 1.15 : 1.95, col[0], col[1], col[2], found ? 0.65 : 1.95);
      qXYZWFromEulerInto(-Math.PI * 0.5, 0, t * 0.8 + i, tmpQ3);
      packInst(haloRingMesh, haloN++, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3], d.x, 0.6 + bob * 0.3, d.z, found ? 0.72 : (1.18 + Math.sin(t * 3.0 + i) * 0.16), col[0], col[1], col[2], found ? 0.45 : 1.35);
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

    tmpPl1Pos[0] = shipX; tmpPl1Pos[1] = shipY + 1.5; tmpPl1Pos[2] = shipZ;
    tmpPl1Col[0] = 1.6; tmpPl1Col[1] = 2.1; tmpPl1Col[2] = 2.6;
    for (let i = 0; i < skyInstMeshes.length; i++) {
      skyInstMeshes[i].setPointLight(tmpPl1Pos, tmpPl1Col);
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

    // 4. Streaming glowing cyan-gold airship wake ribbons behind twin nacelles & stern keel
    const wakeSway = Math.sin(t * 3.8) * 0.16;
    const drawWake = (lx, ly, lz, w, len, col, inten) => {
      qRotateVecXYZWInto(lx - w, ly, lz, tmpQShip, tmpWakeA);
      qRotateVecXYZWInto(lx + w, ly, lz, tmpQShip, tmpWakeB);
      qRotateVecXYZWInto(lx + w * 0.18 + wakeSway, ly - 0.18, lz - len, tmpQShip, tmpWakeC);
      qRotateVecXYZWInto(lx - w * 0.18 + wakeSway, ly - 0.18, lz - len, tmpQShip, tmpWakeD);
      drawSaberQuad(
        shipX + tmpWakeA[0], shipY + tmpWakeA[1], shipZ + tmpWakeA[2],
        shipX + tmpWakeB[0], shipY + tmpWakeB[1], shipZ + tmpWakeB[2],
        shipX + tmpWakeC[0], shipY + tmpWakeC[1], shipZ + tmpWakeC[2],
        shipX + tmpWakeD[0], shipY + tmpWakeD[1], shipZ + tmpWakeD[2],
        col, COL_WHITE, inten, true, t,
      );
    };
    drawWake(-3.05, 0.16, -1.68, 0.34, 8.2, COL_WAKE_CYAN, 0.92);
    drawWake( 3.05, 0.16, -1.68, 0.34, 8.2, COL_WAKE_CYAN, 0.92);
    drawWake( 0.00, -0.32, -2.95, 0.56, 6.4, COL_WAKE_GOLD, 0.54);

    // 5. Towering light beacons above islands + Zeal waterfall mist cone + Spire teal plume
    for (let i = 0; i < SKY_ISLANDS.length; i++) {
      const isl = SKY_ISLANDS[i];
      hexToLinearRgbInto(isl.color, tmpIslandCol);
      drawLightCone(isl.x, 22.0, isl.z, 0.45, 2.8, 23.0, tmpIslandCol, 0.34, t);
      if (isl.id === 'zeal_lindblum') {
        drawLightCone(isl.x + 2.8, -0.8, isl.z + 2.2, 0.55, 2.6, 10.5, COL_ZEAL_MIST, 0.24, t);
      } else if (isl.id === 'spire_of_ash') {
        drawLightCone(isl.x, 12.2, isl.z + 0.35, 1.35, 0.65, 10.2, COL_SPIRE_TEAL, 0.22, t);
      }
    }
    for (let i = 0; i < SKY_DISCOVERIES.length; i++) {
      const d = SKY_DISCOVERIES[i];
      if (!isSkyDiscovered(sim, d.id)) {
        drawLightCone(d.x, 12.5, d.z, 0.14, 1.35, 12.5, COL_SUMMON_GOLD, 0.28, t);
      }
    }

    drawWeatherPass(t);

    // 6. Crisp Skies-of-Arcadia golden-hour PostFX resolve + optional transition flash
    postEndOpts.ao.enabled = qCfg.ao;
    postEndOpts.fog.enabled = false;
    postEndOpts.dof.enabled = false;
    postEndOpts.exposure = 1.04;
    postEndOpts.bloomTight = qCfg.bloomTight * 0.9;
    postEndOpts.bloomWide = qCfg.bloomWide * 0.85;
    postEndOpts.ca = 0.0006;
    post.end(postEndOpts);
    drawTransitionPass(t);
  }

  function render(sim, swarmOut) {
    if (!assetsReady || disposed) return;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (lastFrameTs > 0) {
      const dtMs = Math.min(250, Math.max(0.5, nowMs - lastFrameTs));
      frameMsSmooth = frameMsSmooth * 0.88 + dtMs * 0.12;
      fpsSmooth = fpsSmooth * 0.88 + (1000 / dtMs) * 0.12;
      if (battleTransitionTimer > 0) {
        battleTransitionTimer = Math.max(0, battleTransitionTimer - Math.min(0.1, dtMs * 0.001));
      }
    }
    lastFrameTs = nowMs;
    frameDrawCalls = 0;
    frameTris = 0;

    const t = sim.state.time;
    const isSkyMap = sim.state.mode === 'sky_map';
    const isBattle = sim.state.mode === 'battle' || sim.state.mode === 'victory';
    const isTitle = sim.state.mode === 'title';
    const isExplore = !isBattle && !isTitle && !isSkyMap;
    const zone = isExplore ? getActiveZone(sim) : null;
    const isFixedZone = isExplore && Boolean(zone && zone.fixedCamera);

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

    // On-demand lazy streaming whenever zone scene / era / ruin isn't cached yet
    if (zone && zone.bgUrl && !zoneBgTex[zone.id]) ensureZoneBg(zone.id);
    if (!bgTex[eraId]) ensureEraBg(eraId);
    if (eraId === 'inf' && ruin > 0.02 && !bgTex.ruin) ensureEraBg('ruin');

    const panoParallaxX = isFixedZone ? 0.0 : cam.eye[0] * 0.012;
    const panoParallaxY = isFixedZone ? 0.0 : (cam.eye[1] - 2.35) * 0.010;
    const panoExposure = isFixedZone ? 1.0 : (eraId === '1000' ? 0.94 : 1.04);
    const activeBgA = (isFixedZone && zoneBgTex[zone.id])
      ? zoneBgTex[zone.id]
      : (bgTex[eraId] || zoneBgTex.zeal_plaza || bgTex['1000'] || bgTex[Object.keys(bgTex)[0]] || zoneBgTex[Object.keys(zoneBgTex)[0]]);
    const activeBgB = bgTex.ruin || bgTex.inf || activeBgA;
    const bgMix = (!isFixedZone && eraId === 'inf' && bgTex.ruin) ? ruin : 0.0;

    // 1. Panoramic Painted Era Cyclorama (OR 100% razor-sharp distortion-free pre-rendered zone!)
    if (activeBgA) {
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
      const [ex, ez] = activeEncPos;
      const isBossEra = eraId === 'inf' && (!zone || zone.enemyActor === 'lavos');
      const eActor = resolveEnemyActorId(null, zone?.enemyActor || (isBossEra ? 'lavos' : 'magitek'));
      const patAng = t * (isBossEra ? 0.42 : 0.65);
      const radX = isFixedZone ? 0.52 : (isBossEra ? 1.15 : 1.35);
      const radZ = isFixedZone ? 0.34 : (isBossEra ? 0.55 : 0.95);
      const fx = ex + Math.sin(patAng) * radX;
      const fz = ez + Math.sin(patAng * 2.0) * radZ * 0.5;
      fieldEnemyBuf.active = true;
      fieldEnemyBuf.actorId = eActor;
      fieldEnemyBuf.x = fx; fieldEnemyBuf.z = fz;
      fieldEnemyBuf.y = eActor === 'lavos' ? 0.34 + Math.sin(t * 1.55) * 0.15 : (eActor === 'wraith' ? 0.12 + Math.sin(t * 1.9) * 0.08 : 0.0);
      fieldEnemyBuf.yaw = Math.atan2(sim.state.playerX - fx, sim.state.playerZ - fz) * (eActor === 'lavos' ? 0.35 : 0.72);
      fieldEnemyBuf.scaleMul = eActor === 'lavos' ? 0.92 : 0.94;
      fieldEnemyBuf.clip = eActor === 'lavos' ? 'idle' : 'idle';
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
      if (si >= 16) return;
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
        pushShadow(npc.x, npc.z, npc.id === 'mog' ? 0.56 : 0.74, 0.85);
        if (isFixedZone) {
          hexToLinearRgbInto(npc.color, tmpNpcCol);
          pushPool(npc.x, npc.z, 0.64, 0.34, tmpNpcCol[0], tmpNpcCol[1], tmpNpcCol[2]);
        }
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

    for (let i = 0; i < RING_COORDS.length; i++) {
      const [px, pz] = RING_COORDS[i];
      const flk = 0.84 + 0.11 * Math.sin(t * 13.7 + px * 3.1) + 0.05 * Math.sin(t * 29.3 + pz * 2.3);
      const o = i * 3;
      brazierPosBuf[o] = px; brazierPosBuf[o + 1] = 4.95; brazierPosBuf[o + 2] = pz;
      brazierColBuf[o] = 3.85 * flk;
      brazierColBuf[o + 1] = 1.65 * flk;
      brazierColBuf[o + 2] = 0.44 * flk;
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
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(pFloor.prog);
      if (pFloor.u.uViewProj) gl.uniformMatrix4fv(pFloor.u.uViewProj, false, cam.viewProj);
      if (pFloor.u.uCamPos) gl.uniform3fv(pFloor.u.uCamPos, cam.eye);
      if (pFloor.u.uBaseColor) gl.uniform3fv(pFloor.u.uBaseColor, theme.base);
      if (pFloor.u.uAccentColor) gl.uniform3fv(pFloor.u.uAccentColor, theme.accent);
      if (pFloor.u.uFogColor) gl.uniform3fv(pFloor.u.uFogColor, palette.fogColor);
      if (pFloor.u.uFogDensity) gl.uniform1f(pFloor.u.uFogDensity, palette.fogDensity * 1.35);
      if (pFloor.u.uTime) gl.uniform1f(pFloor.u.uTime, t);
      if (pFloor.u.uRuinMix) gl.uniform1f(pFloor.u.uRuinMix, ruin);
      if (pFloor.u.uWetness) gl.uniform1f(pFloor.u.uWetness, theme.wet);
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
      if (pFloor.u.uBgExposure) gl.uniform1f(pFloor.u.uBgExposure, panoExposure);
      if (pFloor.u.uBgParallaxX) gl.uniform1f(pFloor.u.uBgParallaxX, panoParallaxX);
      if (pFloor.u.uBgParallaxY) gl.uniform1f(pFloor.u.uBgParallaxY, panoParallaxY);
      if (pFloor.u.uScreenSize) gl.uniform2fv(pFloor.u.uScreenSize, screenSizeBuf);
      gl.bindVertexArray(floorVao);
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
      frameDrawCalls++; frameTris += 2;
      gl.disable(gl.BLEND);
    }

    // 3. INT8 Quantized BVH Frustum Culling + Static Architecture (SKIPPED on fixed-camera pre-rendered zones!)
    const cache = eraBvhCache[eraId];
    const culled = cullBVHFrustum(cache.bvh, cam.viewProj);
    cullStats.totalProps = culled.totalItems;
    cullStats.visibleProps = culled.visibleIndices.length;
    cullStats.culledNodes = culled.culledNodes;
    cullStats.testedNodes = culled.testedNodes;

    if (!isFixedZone) {
      const archKey = `${eraId}:${isExplore ? 1 : 0}`;
      if (archKey !== uploadedArchKey) {
        uploadStaticArchitecture(eraId, isExplore, gx, gz, theme);
      }
    }

    let gemN = 0, haloN = 0, chBaseN = 0, chLidN = 0, crysN = 0;

    if (!isFixedZone) {
      for (let i = 0; i < RING_COORDS.length; i++) {
        const [px, pz] = RING_COORDS[i];
        const flk = 0.84 + 0.11 * Math.sin(t * 13.7 + px * 3.1) + 0.05 * Math.sin(t * 29.3 + pz * 2.3);
        const bob = Math.sin(t * 7.2 + px) * 0.035;
        packInst(brazierGemMesh, gemN++, 0, 0, 0, 1, px, 5.48 + bob, pz, 0.86 + flk * 0.22, 1.0, 0.44 * flk, 0.08, 1.75 * flk);
      }
      if (!isBattle) {
        for (let k = 0; k < culled.visibleIndices.length; k++) {
          const prop = cache.props[culled.visibleIndices[k]];
          if (!prop || prop.kind !== 'lantern') continue;
          if (gemN < 24) {
            packInst(brazierGemMesh, gemN++, 0, 0, 0, 1, prop.x, 2.15 + Math.sin(t * 2.8 + k) * 0.09, prop.z, 0.52, 1.0, 0.55, 0.18, 1.05);
          }
        }
      }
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

    if (isExplore) {
      if (!isFixedZone) {
        const gateYaw = eraId === 'inf' ? Math.PI : 0;
        qXYZWFromEulerInto(0, gateYaw, t * 0.58, tmpQ);
        packInst(haloRingMesh, haloN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], gx, 2.35, gz, 1.08, 1.0, 0.80, 0.24, 1.25);
        qXYZWFromEulerInto(0.24, gateYaw + t * 0.52, -t * 0.80, tmpQ);
        packInst(haloRingMesh, haloN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], gx, 2.35, gz, 0.86, 0.22, 0.92, 1.0, 1.15);
        qXYZWFromEulerInto(-0.32, gateYaw - t * 0.46, t * 0.98, tmpQ);
        packInst(haloRingMesh, haloN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], gx, 2.35, gz, 0.64, 0.78, 0.42, 1.0, 1.05);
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
          packInst(chestBaseMesh, chBaseN++, tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], it.x, 0.135, it.z, 0.56, bc[0], bc[1], bc[2], 0.0);
          packInst(chestLidMesh, chLidN++, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3], it.x, opened ? 0.36 : 0.30, it.z - (opened ? 0.09 : 0), 0.56, lc[0], lc[1], lc[2], opened ? 0.0 : 0.04);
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

    if (gemN > 0) brazierGemMesh.upload(gemN);
    if (haloN > 0) haloRingMesh.upload(haloN);
    if (chBaseN > 0) chestBaseMesh.upload(chBaseN);
    if (chLidN > 0) chestLidMesh.upload(chLidN);
    if (crysN > 0) crystalMesh.upload(crysN);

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

    if (!isFixedZone) {
      if (cachedBaseN > 0) { basePlinthMesh.draw(cachedBaseN, cam, t); frameDrawCalls++; frameTris += cachedBaseN * 44; }
      if (cachedStepN > 0) { stepBaseMesh.draw(cachedStepN, cam, t); frameDrawCalls++; frameTris += cachedStepN * 72; }
      if (cachedPilN > 0) { pillarMesh.draw(cachedPilN, cam, t); frameDrawCalls++; frameTris += cachedPilN * 512; }
      if (cachedCapN > 0) { capitalRingMesh.draw(cachedCapN, cam, t); frameDrawCalls++; frameTris += cachedCapN * 72; }
      if (cachedPlinN > 0) { plinthMesh.draw(cachedPlinN, cam, t); frameDrawCalls++; frameTris += cachedPlinN * 44; }
      if (cachedBowlN > 0) { brazierBowlMesh.draw(cachedBowlN, cam, t); frameDrawCalls++; frameTris += cachedBowlN * 72; }
    }
    if (haloN > 0) { haloRingMesh.draw(haloN, cam, t); frameDrawCalls++; frameTris += haloN * 960; }
    if (gemN > 0) { brazierGemMesh.draw(gemN, cam, t); frameDrawCalls++; frameTris += gemN * 280; }
    if (chBaseN > 0) { chestBaseMesh.draw(chBaseN, cam, t); frameDrawCalls++; frameTris += chBaseN * 44; }
    if (chLidN > 0) { chestLidMesh.draw(chLidN, cam, t); frameDrawCalls++; frameTris += chLidN * 44; }
    if (crysN > 0) { crystalMesh.draw(crysN, cam, t); frameDrawCalls++; frameTris += crysN * 8; }

    // 4. Articulated GPU-DQS Party Heroes (ZERO placeholders!)
    let bladeDrawn = false;
    for (let i = 0; i < heroCount; i++) {
      const hp = heroSlotsBuf[i];
      const entry = actors[hp.id];
      if (!entry) { ensureActor(hp.id); continue; }
      const pose = drawActorEntry(entry, hp.id, hp.clip, t + hp.x * 0.25, hp.x, 0.0, hp.z, hp.yaw, 1.0, eraId, theme, summonOn, 0.0, false);

      if (hp.id === 'cael' && pose) {
        boneWorldPosInto(pose.bonePositions, 12, hp.x, entry.groundY, hp.z, hp.yaw, entry.scale, tmpHand);
        const atkBoost = hp.hero.atkAnim > 0 ? 1.0 : 0.0;
        // Frame Gunblade slightly outward on idle/title so it never crosses Cael's face
        rotYVecInto(0.42 + atkBoost * 0.28, 0.10 - atkBoost * 0.18, 0.88 + atkBoost * 0.10, hp.yaw, tmpDir);
        norm3Into(tmpDir[0], tmpDir[1], tmpDir[2], tmpDir);
        kBladeS[0] = tmpHand[0] + tmpDir[0] * 0.22; kBladeS[1] = tmpHand[1] + tmpDir[1] * 0.22; kBladeS[2] = tmpHand[2] + tmpDir[2] * 0.22;
        kBladeE[0] = tmpHand[0] + tmpDir[0] * 1.40; kBladeE[1] = tmpHand[1] + tmpDir[1] * 1.40; kBladeE[2] = tmpHand[2] + tmpDir[2] * 1.40;
        qXYZWFromZToDirInto(tmpDir[0], tmpDir[1], tmpDir[2], tmpQ3);
        packInst(hiltMesh, 0, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3],
          tmpHand[0] - tmpDir[0] * 0.06, tmpHand[1] - tmpDir[1] * 0.06, tmpHand[2] - tmpDir[2] * 0.06,
          1.0, COL_HILT[0], COL_HILT[1], COL_HILT[2]);
        hiltMesh.upload(1); hiltMesh.draw(1, cam, t);
        packInst(gunbladeGuardMesh, 0, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3],
          tmpHand[0] + tmpDir[0] * 0.11, tmpHand[1] + tmpDir[1] * 0.11, tmpHand[2] + tmpDir[2] * 0.11,
          1.0, COL_GB_GUARD[0], COL_GB_GUARD[1], COL_GB_GUARD[2]);
        gunbladeGuardMesh.upload(1); gunbladeGuardMesh.draw(1, cam, t);
        packInst(gunbladeCylMesh, 0, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3],
          tmpHand[0] + tmpDir[0] * 0.13, tmpHand[1] + tmpDir[1] * 0.13, tmpHand[2] + tmpDir[2] * 0.13,
          1.0, COL_GB_CYL[0], COL_GB_CYL[1], COL_GB_CYL[2]);
        gunbladeCylMesh.upload(1); gunbladeCylMesh.draw(1, cam, t);
        packInst(gunbladeCoreMesh, 0, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3],
          tmpHand[0] + tmpDir[0] * 0.21, tmpHand[1] + tmpDir[1] * 0.21, tmpHand[2] + tmpDir[2] * 0.21,
          1.0, bladeRgb[0], bladeRgb[1], bladeRgb[2], 1.45);
        gunbladeCoreMesh.upload(1); gunbladeCoreMesh.draw(1, cam, t);
        packInst(gunbladeBladeMesh, 0, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3],
          tmpHand[0] + tmpDir[0] * 0.18, tmpHand[1] + tmpDir[1] * 0.18, tmpHand[2] + tmpDir[2] * 0.18,
          1.0, COL_GB_BLADE[0], COL_GB_BLADE[1], COL_GB_BLADE[2]);
        gunbladeBladeMesh.upload(1); gunbladeBladeMesh.draw(1, cam, t);
        frameDrawCalls += 5; frameTris += 196;
        bladeDrawn = true;
      } else if (hp.id === 'lyra' && pose && (isBattle || isTitle)) {
        // Lyra: Ivory-Gold Crystal Summoner Staff attached to bone 12 (rHand)
        boneWorldPosInto(pose.bonePositions, 12, hp.x, entry.groundY, hp.z, hp.yaw, entry.scale, tmpHand);
        const atkLift = hp.hero.atkAnim > 0 ? 0.35 : 0.0;
        rotYVecInto(0.24, 0.94 + atkLift * 0.2, 0.22 + atkLift * 0.3, hp.yaw, tmpDir);
        norm3Into(tmpDir[0], tmpDir[1], tmpDir[2], tmpDir);
        qXYZWFromZToDirInto(tmpDir[0], tmpDir[1], tmpDir[2], tmpQ3);
        packInst(lyraStaffMesh, 0, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3],
          tmpHand[0] + tmpDir[0] * 0.28, tmpHand[1] + tmpDir[1] * 0.28, tmpHand[2] + tmpDir[2] * 0.28,
          1.0, COL_LYRA_IVORY[0], COL_LYRA_IVORY[1], COL_LYRA_IVORY[2], 0.04);
        lyraStaffMesh.upload(1); lyraStaffMesh.draw(1, cam, t);
        packInst(lyraCollarMesh, 0, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3],
          tmpHand[0] + tmpDir[0] * 1.12, tmpHand[1] + tmpDir[1] * 1.12, tmpHand[2] + tmpDir[2] * 1.12,
          1.0, COL_LYRA_GOLD[0], COL_LYRA_GOLD[1], COL_LYRA_GOLD[2], 0.35);
        lyraCollarMesh.upload(1); lyraCollarMesh.draw(1, cam, t);
        qAxisAngleXYZWInto(0, 1, 0, t * 2.2, tmpQ4);
        packInst(lyraOrbMesh, 0, tmpQ4[0], tmpQ4[1], tmpQ4[2], tmpQ4[3],
          tmpHand[0] + tmpDir[0] * 1.14, tmpHand[1] + tmpDir[1] * 1.14 + Math.sin(t * 3.0) * 0.02, tmpHand[2] + tmpDir[2] * 1.14,
          1.0 + atkLift * 0.35, COL_LYRA_ORB[0], COL_LYRA_ORB[1], COL_LYRA_ORB[2], 1.55 + atkLift * 0.9);
        lyraOrbMesh.upload(1); lyraOrbMesh.draw(1, cam, t);
        frameDrawCalls += 3; frameTris += 380;
      } else if (hp.id === 'vivi' && pose && (isBattle || isTitle)) {
        // Vivi: Brass-Tipped Arcane Clockwork Rod attached to bone 12 (rHand)
        boneWorldPosInto(pose.bonePositions, 12, hp.x, entry.groundY, hp.z, hp.yaw, entry.scale, tmpHand);
        const castLift = hp.hero.atkAnim > 0 ? 0.42 : 0.0;
        rotYVecInto(-0.18, 0.92 + castLift * 0.15, 0.32 + castLift * 0.35, hp.yaw, tmpDir);
        norm3Into(tmpDir[0], tmpDir[1], tmpDir[2], tmpDir);
        qXYZWFromZToDirInto(tmpDir[0], tmpDir[1], tmpDir[2], tmpQ3);
        packInst(viviRodMesh, 0, tmpQ3[0], tmpQ3[1], tmpQ3[2], tmpQ3[3],
          tmpHand[0] + tmpDir[0] * 0.24, tmpHand[1] + tmpDir[1] * 0.24, tmpHand[2] + tmpDir[2] * 0.24,
          1.0, COL_VIVI_WOOD[0], COL_VIVI_WOOD[1], COL_VIVI_WOOD[2], 0.0);
        viviRodMesh.upload(1); viviRodMesh.draw(1, cam, t);
        qAxisAngleXYZWInto(0, 0, 1, t * 1.4, tmpQ4);
        qMulXYZWInto(tmpQ3, tmpQ4, tmpQ2);
        packInst(viviGearMesh, 0, tmpQ2[0], tmpQ2[1], tmpQ2[2], tmpQ2[3],
          tmpHand[0] + tmpDir[0] * 0.98, tmpHand[1] + tmpDir[1] * 0.98, tmpHand[2] + tmpDir[2] * 0.98,
          1.0, COL_VIVI_BRASS[0], COL_VIVI_BRASS[1], COL_VIVI_BRASS[2], 0.28);
        viviGearMesh.upload(1); viviGearMesh.draw(1, cam, t);
        packInst(viviGemMesh, 0, tmpQ4[0], tmpQ4[1], tmpQ4[2], tmpQ4[3],
          tmpHand[0] + tmpDir[0] * 0.98, tmpHand[1] + tmpDir[1] * 0.98, tmpHand[2] + tmpDir[2] * 0.98,
          1.0 + castLift * 0.3, COL_VIVI_GEM[0], COL_VIVI_GEM[1], COL_VIVI_GEM[2], 1.65 + castLift * 0.8);
        viviGemMesh.upload(1); viviGemMesh.draw(1, cam, t);
        frameDrawCalls += 3; frameTris += 204;
      } else if (hp.id === 'garnet' && pose && (isBattle || isTitle)) {
        // Garnet: Twin Curved Sky-Pirate Daggers attached to bone 12 (rHand) & bone 8 (lHand)
        const slash = hp.hero.atkAnim > 0 ? 1.0 : 0.0;
        const em = slash > 0 ? 0.65 : 0.04;
        boneWorldPosInto(pose.bonePositions, 12, hp.x, entry.groundY, hp.z, hp.yaw, entry.scale, tmpHand);
        rotYVecInto(0.38, -0.18 + slash * 0.45, 0.88, hp.yaw, tmpDir);
        norm3Into(tmpDir[0], tmpDir[1], tmpDir[2], tmpDir);
        qXYZWFromZToDirInto(tmpDir[0], tmpDir[1], tmpDir[2], tmpQ3);
        boneWorldPosInto(pose.bonePositions, 8, hp.x, entry.groundY, hp.z, hp.yaw, entry.scale, tmpHandL);
        rotYVecInto(-0.42, -0.14 + slash * 0.35, 0.86, hp.yaw, tmpDirL);
        norm3Into(tmpDirL[0], tmpDirL[1], tmpDirL[2], tmpDirL);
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

    // 4b. Bespoke RigMesh-3D Zone NPCs (ZERO cone-and-sphere placeholders & ZERO duplicate party clones!)
    if (exploreNpcs) {
      const activeIds = sim.state.activeIds || [];
      for (let i = 0; i < exploreNpcs.length; i++) {
        const npc = exploreNpcs[i];
        const actorId = resolveNpcActorId(npc);
        if (activeIds.includes(actorId)) continue;
        const entry = actors[actorId];
        if (!entry) { ensureActor(actorId); continue; }
        const yaw = Math.atan2(sim.state.playerX - npc.x, sim.state.playerZ - npc.z);
        drawActorEntry(entry, actorId, 'idle', t + npc.x * 0.37, npc.x, 0.0, npc.z, yaw, 1.0, eraId, theme, false, 0.0, false);
      }
    }

    // 4c. Battle Enemies & 26-Bone Celestial Winged Boss LAVOS-SIN
    for (let i = 0; i < enemyCount; i++) {
      const ep = enemySlotsBuf[i];
      const entry = actors[ep.actorId];
      if (!entry) { ensureActor(ep.actorId); continue; }
      const ruinTint = ep.actorId === 'lavos' ? ruin : 0.0;
      drawActorEntry(entry, ep.actorId, ep.clip, t * 0.85, ep.x, ep.y, ep.z, ep.yaw, ep.scaleMul, eraId, theme, summonOn, ruinTint, true);
    }

    // 4d. Patrolling Exploration Field Enemy (sentinel / wraith / magitek / lavos)
    if (fieldEnemyBuf.active) {
      const entry = actors[fieldEnemyBuf.actorId];
      if (!entry) ensureActor(fieldEnemyBuf.actorId);
      else {
        drawActorEntry(entry, fieldEnemyBuf.actorId, fieldEnemyBuf.clip, t * 0.9, fieldEnemyBuf.x, fieldEnemyBuf.y, fieldEnemyBuf.z, fieldEnemyBuf.yaw, fieldEnemyBuf.scaleMul, eraId, theme, false, 0.0, true);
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
      if (!isFixedZone) {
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
        gl.uniform1f(pSwarm.u.uSizeMul, (vortexActive || summonOn) ? 0.24 : (isFixedZone ? 0.085 : 0.15));
        gl.uniform3fv(pSwarm.u.uColorA, summonOn ? COL_SUMMON_CYAN : (vortexActive ? scorchColorBuf : palette.pyreflyColor));
        gl.uniform3fv(pSwarm.u.uColorB, summonOn ? COL_SUMMON_GOLD : (vortexActive && elFx ? elFx.secondary : palette.pyreflyAlt));
        gl.uniform1f(pSwarm.u.uTime, t);
        gl.uniform1f(pSwarm.u.uBoost, (vortexActive || summonOn) ? 1.55 : 0.82);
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

    // 10. Adaptive Quality 35mm Filmic ACES PostFX Resolve
    const lCol = summonOn ? COL_SUMMON_CYAN : coneColBuf;
    postEndOpts.ao.enabled = qCfg.ao && !isFixedZone;
    postEndOpts.fog.enabled = qCfg.fog && !isFixedZone;
    postEndOpts.fog.lightColor[0] = lCol[0]; postEndOpts.fog.lightColor[1] = lCol[1]; postEndOpts.fog.lightColor[2] = lCol[2];
    postEndOpts.fog.color[0] = palette.fogColor[0]; postEndOpts.fog.color[1] = palette.fogColor[1]; postEndOpts.fog.color[2] = palette.fogColor[2];
    postEndOpts.fog.density = eraId === '1000' ? 0.008 : 0.015;
    postEndOpts.fog.shafts = summonOn ? 0.40 : 0.24;
    postEndOpts.fog.time = t;
    postEndOpts.dof.enabled = qCfg.dof && (isTitle || isBattle) && cameraMode === 'director';
    postEndOpts.dof.focusDist = summonOn ? 10.6 : 8.5;
    postEndOpts.dof.aperture = isTitle ? 0.22 : 0.45;
    postEndOpts.dof.maxBlur = 0.65;
    postEndOpts.exposure = isFixedZone ? 1.02 : (eraId === '1000' ? 1.05 : 1.10);
    postEndOpts.bloomTight = isFixedZone ? qCfg.bloomTight * 0.72 : qCfg.bloomTight;
    postEndOpts.bloomWide = isFixedZone ? qCfg.bloomWide * 0.65 : qCfg.bloomWide;
    drawWeatherPass(t);
    postEndOpts.ca = isFixedZone ? 0.0004 : (0.0010 + (sim.state.flash || 0) * 0.0018 + (wingBreakTimer > 0 ? 0.0014 : 0));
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

  function dispose() {
    disposed = true;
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
    projectToScreen,
    projectWorldPoints,
    setCameraMode,
    getCameraMode,
    setQuality,
    getQuality,
    setWeatherMode,
    triggerBattleTransition,
    getPerfStats,
    getCullStats: () => ({ ...cullStats }),
    getActorSummary: () => Object.fromEntries(Object.entries(actors).map(([k, v]) => [k, { dualView: v.dualView, bones: v.rig.boneCount, tris: v.tris }])),
    isXlActive: () => xlActive,
    isReady: () => assetsReady,
    dispose,
  };
}
