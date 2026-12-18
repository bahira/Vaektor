// VAEKTOR motion demo: software-rasterized SE(3) screw motion driven by the engine.
// Every frame pose comes from the shipped VAEKTOR exp() kernel.
import {createRequire} from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const {exp} = require('../release/index.cjs');

const TAU = Math.PI * 2;
const W = 1280, H = 720, SS = 2, RW = W * SS, RH = H * SS;
const FPS = 30, SECONDS = 12, FRAMES = FPS * SECONDS;

const norm3 = a => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// ---------------------------------------------------------------- engine-driven motion
const AXIS = norm3([0.28, 0.42, 0.86]);
const DRIFT = [0.65, -0.30, 0.20];
function poseAt(t) {
  const theta = TAU * t;
  const s = Math.sin(theta) * 0.9;
  return exp(Float64Array.of(DRIFT[0] * s, DRIFT[1] * s, DRIFT[2] * s,
    AXIS[0] * theta, AXIS[1] * theta, AXIS[2] * theta)); // [qw,qx,qy,qz,tx,ty,tz]
}
function rotateQ(q, p, out) {
  const w = q[0], x = q[1], y = q[2], z = q[3];
  const cx = y * p[2] - z * p[1], cy = z * p[0] - x * p[2], cz = x * p[1] - y * p[0];
  out[0] = p[0] + 2 * (w * cx + (y * cz - z * cy));
  out[1] = p[1] + 2 * (w * cy + (z * cx - x * cz));
  out[2] = p[2] + 2 * (w * cz + (x * cy - y * cx));
  return out;
}

// ---------------------------------------------------------------- camera
const EYE = [0, -5.4, 2.3], TARGET = [0, 0, 0], UP = [0, 0, 1];
const FWD = norm3([TARGET[0] - EYE[0], TARGET[1] - EYE[1], TARGET[2] - EYE[2]]);
const RIGHT = norm3(cross3(FWD, UP));
const UP2 = cross3(RIGHT, FWD);
const FOCAL = (RH / 2) / Math.tan(42 * Math.PI / 360);

function project(p, out) {
  const dx = p[0] - EYE[0], dy = p[1] - EYE[1], dz = p[2] - EYE[2];
  const cx = dx * RIGHT[0] + dy * RIGHT[1] + dz * RIGHT[2];
  const cy = dx * UP2[0] + dy * UP2[1] + dz * UP2[2];
  const cz = dx * FWD[0] + dy * FWD[1] + dz * FWD[2];
  if (cz < 0.15) return false;
  out[0] = RW / 2 + cx / cz * FOCAL;
  out[1] = RH / 2 - cy / cz * FOCAL;
  out[2] = cz;
  return true;
}

// ---------------------------------------------------------------- knot tube mesh
function buildKnot() {
  const P = 2, Q = 3, R = 1, r = 0.36, SEG = 360, RING = 10;
  const curve = t => [(R + r * Math.cos(Q * t)) * Math.cos(P * t), (R + r * Math.cos(Q * t)) * Math.sin(P * t), r * Math.sin(Q * t)];
  const pos = [], nrm = [], idx = [];
  let prevN = null;
  for (let s = 0; s <= SEG; s++) {
    const t = s / SEG * TAU;
    const c = curve(t), c1 = curve(t + 1e-4), c0 = curve(t - 1e-4);
    const T = norm3([c1[0] - c0[0], c1[1] - c0[1], c1[2] - c0[2]]);
    let N;
    if (!prevN) N = norm3(cross3(T, [0, 0, 1]));
    else { const d = dot3(prevN, T); N = norm3([prevN[0] - T[0] * d, prevN[1] - T[1] * d, prevN[2] - T[2] * d]); }
    prevN = N;
    const B = cross3(T, N);
    for (let k = 0; k < RING; k++) {
      const a = k / RING * TAU, ca = Math.cos(a), sa = Math.sin(a);
      const n = [ca * N[0] + sa * B[0], ca * N[1] + sa * B[1], ca * N[2] + sa * B[2]];
      pos.push(c[0] + r * n[0], c[1] + r * n[1], c[2] + r * n[2]);
      nrm.push(n[0], n[1], n[2]);
    }
  }
  for (let s = 0; s < SEG; s++) for (let k = 0; k < RING; k++) {
    const a = s * RING + k, b = s * RING + (k + 1) % RING;
    const c = (s + 1) * RING + k, d = (s + 1) * RING + (k + 1) % RING;
    idx.push(a, b, c, b, d, c);
  }
  return {pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), idx: Uint32Array.from(idx), nv: pos.length / 3};
}
const KNOT = buildKnot();

// ---------------------------------------------------------------- framebuffers
const color = new Float32Array(RW * RH * 3);
const depth = new Float32Array(RW * RH);
const BG = new Float32Array(RW * RH * 3);
(function makeBackground() {
  const glowC = [RW * 0.5, RH * 0.42], glowR = RH * 0.75;
  for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) {
    const i = (y * RW + x) * 3;
    const fy = y / RH, dx = x - glowC[0], dy = y - glowC[1];
    const g = Math.exp(-(dx * dx + dy * dy) / (glowR * glowR)) * 0.16;
    BG[i] = 0.016 + 0.010 * (1 - fy) + g * 0.10;
    BG[i + 1] = 0.018 + 0.008 * (1 - fy) + g * 0.16;
    BG[i + 2] = 0.042 + 0.012 * (1 - fy) + g * 0.22;
  }
})();

const V = new Float64Array(KNOT.nv * 6);   // world pos + normal
const S = new Float64Array(KNOT.nv * 3);   // screen x, y, 1/z
const LIGHT = norm3([-0.45, -0.6, 0.75]);

function drawFrame(t) {
  color.set(BG);
  depth.fill(0);
  const pose = poseAt(t);
  const q = [pose[0], pose[1], pose[2], pose[3]];
  const tmp = [0, 0, 0], sp = [0, 0, 0];

  for (let i = 0; i < KNOT.nv; i++) {
    const o3 = i * 3, o6 = i * 6;
    tmp[0] = KNOT.pos[o3]; tmp[1] = KNOT.pos[o3 + 1]; tmp[2] = KNOT.pos[o3 + 2];
    rotateQ(q, tmp, tmp);
    V[o6] = tmp[0] + pose[4]; V[o6 + 1] = tmp[1] + pose[5]; V[o6 + 2] = tmp[2] + pose[6];
    tmp[0] = KNOT.nrm[o3]; tmp[1] = KNOT.nrm[o3 + 1]; tmp[2] = KNOT.nrm[o3 + 2];
    rotateQ(q, tmp, tmp);
    V[o6 + 3] = tmp[0]; V[o6 + 4] = tmp[1]; V[o6 + 5] = tmp[2];
    if (!project([V[o6], V[o6 + 1], V[o6 + 2]], sp)) { S[i * 3 + 2] = 0; continue; }
    S[i * 3] = sp[0]; S[i * 3 + 1] = sp[1]; S[i * 3 + 2] = 1 / sp[2];
  }

  drawTrail(t);

  for (let i = 0; i < KNOT.idx.length; i += 3) {
    const a = KNOT.idx[i], b = KNOT.idx[i + 1], c = KNOT.idx[i + 2];
    if (S[a * 3 + 2] <= 0 || S[b * 3 + 2] <= 0 || S[c * 3 + 2] <= 0) continue;
    // Backface cull with the outward world normal (winding-independent).
    const e1x = V[b * 6] - V[a * 6], e1y = V[b * 6 + 1] - V[a * 6 + 1], e1z = V[b * 6 + 2] - V[a * 6 + 2];
    const e2x = V[c * 6] - V[a * 6], e2y = V[c * 6 + 1] - V[a * 6 + 1], e2z = V[c * 6 + 2] - V[a * 6 + 2];
    const fx = e1y * e2z - e1z * e2y, fy = e1z * e2x - e1x * e2z, fz = e1x * e2y - e1y * e2x;
    if (fx * (EYE[0] - V[a * 6]) + fy * (EYE[1] - V[a * 6 + 1]) + fz * (EYE[2] - V[a * 6 + 2]) <= 0) continue;
    rasterTri(a, b, c);
  }
}

// Past part of the trajectory, brighter near the current time.
function drawTrail(t) {
  const N = 180, sp = [0, 0, 0];
  let prev = null;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const p = poseAt(u);
    const ok = project([p[4], p[5], p[6]], sp);
    if (!ok) { prev = null; continue; }
    if (prev) {
      const age = (t - u + 1) % 1; // 0 = now
      const glow = Math.max(0, 1 - age * 2.2) * 0.9;
      if (glow > 0.01) line(prev[0], prev[1], sp[0], sp[1], 0.15 * glow, 0.55 * glow, 0.75 * glow);
    }
    prev = [sp[0], sp[1]];
  }
}

function line(x0, y0, x1, y1, r, g, b) {
  let dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
  for (let guard = 0; guard < 4000; guard++) {
    if (x0 >= 0 && x0 < RW && y0 >= 0 && y0 < RH) {
      const i = (y0 * RW + x0) * 3;
      color[i] += r; color[i + 1] += g; color[i + 2] += b;
    }
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

function rasterTri(a, b, c) {
  const ax = S[a * 3], ay = S[a * 3 + 1], az = S[a * 3 + 2];
  const bx = S[b * 3], by = S[b * 3 + 1], bz = S[b * 3 + 2];
  const cx = S[c * 3], cy = S[c * 3 + 1], cz = S[c * 3 + 2];
  const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (Math.abs(area) < 1e-9) return;
  const inv = 1 / area;
  let minX = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
  let maxX = Math.min(RW - 1, Math.ceil(Math.max(ax, bx, cx)));
  let minY = Math.max(0, Math.floor(Math.min(ay, by, cy)));
  let maxY = Math.min(RH - 1, Math.ceil(Math.max(ay, by, cy)));
  if (minX > maxX || minY > maxY) return;
  const a6 = a * 6, b6 = b * 6, c6 = c * 6;
  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5;
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5;
      const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) * inv;
      const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) * inv;
      const w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const invz = w0 * az + w1 * bz + w2 * cz;
      const di = y * RW + x;
      if (invz <= depth[di]) continue;
      depth[di] = invz;
      const iz = 1 / invz;
      let nx = (w0 * az * V[a6 + 3] + w1 * bz * V[b6 + 3] + w2 * cz * V[c6 + 3]) * iz;
      let ny = (w0 * az * V[a6 + 4] + w1 * bz * V[b6 + 4] + w2 * cz * V[c6 + 4]) * iz;
      let nz = (w0 * az * V[a6 + 5] + w1 * bz * V[b6 + 5] + w2 * cz * V[c6 + 5]) * iz;
      let px3 = (w0 * az * V[a6] + w1 * bz * V[b6] + w2 * cz * V[c6]) * iz;
      let py3 = (w0 * az * V[a6 + 1] + w1 * bz * V[b6 + 1] + w2 * cz * V[c6 + 1]) * iz;
      let pz3 = (w0 * az * V[a6 + 2] + w1 * bz * V[b6 + 2] + w2 * cz * V[c6 + 2]) * iz;
      const nl = 1 / Math.hypot(nx, ny, nz); nx *= nl; ny *= nl; nz *= nl;
      const vx = EYE[0] - px3, vy = EYE[1] - py3, vz = EYE[2] - pz3;
      const vl = 1 / Math.hypot(vx, vy, vz);
      const vdx = vx * vl, vdy = vy * vl, vdz = vz * vl;
      const diff = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
      const fres = Math.pow(1 - Math.abs(nx * vdx + ny * vdy + nz * vdz), 2.4);
      const hx = LIGHT[0] + vdx, hy = LIGHT[1] + vdy, hz = LIGHT[2] + vdz;
      const hl = 1 / Math.hypot(hx, hy, hz);
      const spec = Math.pow(Math.max(0, (nx * hx + ny * hy + nz * hz) * hl), 56) * 0.8;
      const R = 0.16 + (0.72 - 0.16) * fres, G = 0.78 + (0.28 - 0.78) * fres, B = 0.94 + (0.96 - 0.94) * fres;
      const shade = 0.16 + 0.9 * diff;
      const fog = Math.exp(-(invz ? 1 / invz : 0) * 0.11);
      const ci = di * 3;
      color[ci] = color[ci] * (1 - fog) + (R * shade + spec) * fog;
      color[ci + 1] = color[ci + 1] * (1 - fog) + (G * shade + spec) * fog;
      color[ci + 2] = color[ci + 2] * (1 - fog) + (B * shade + spec) * fog;
    }
  }
}

// ---------------------------------------------------------------- output
function downsampleTo(buf) {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0;
    for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++) {
      const i = ((y * SS + dy) * RW + x * SS + dx) * 3;
      r += color[i]; g += color[i + 1]; b += color[i + 2];
    }
    const n = SS * SS, o = (y * W + x) * 3;
    buf[o] = Math.min(255, Math.max(0, Math.round(Math.sqrt(Math.min(1, r / n)) * 255)));
    buf[o + 1] = Math.min(255, Math.max(0, Math.round(Math.sqrt(Math.min(1, g / n)) * 255)));
    buf[o + 2] = Math.min(255, Math.max(0, Math.round(Math.sqrt(Math.min(1, b / n)) * 255)));
  }
}

function writePPM(file, buf) {
  const head = Buffer.from(`P6\n${W} ${H}\n255\n`);
  fs.writeFileSync(file, Buffer.concat([head, buf]));
}

const args = process.argv.slice(2);
const out = Buffer.alloc(W * H * 3);
if (args[0] === '--still') {
  const t = parseFloat(args[1]), file = args[2] || 'still.ppm';
  drawFrame(t); downsampleTo(out); writePPM(file, out);
  let lit = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let br = 0, bg = 0, bb = 0;
    for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++) {
      const i = ((y * SS + dy) * RW + x * SS + dx) * 3;
      br += BG[i]; bg += BG[i + 1]; bb += BG[i + 2];
    }
    const n = SS * SS, o = (y * W + x) * 3;
    const d = Math.max(Math.abs(out[o] - Math.sqrt(Math.min(1, br / n)) * 255),
      Math.abs(out[o + 1] - Math.sqrt(Math.min(1, bg / n)) * 255),
      Math.abs(out[o + 2] - Math.sqrt(Math.min(1, bb / n)) * 255));
    if (d > 10) lit++;
  }
  console.log(JSON.stringify({file, t, litPixels: lit, coverage: +(lit / (W * H) * 100).toFixed(1)}));
} else if (args[0] === '--frames') {
  const dir = args[1];
  fs.mkdirSync(dir, {recursive: true});
  const t0 = Date.now();
  for (let f = 0; f < FRAMES; f++) {
    drawFrame(f / FRAMES);
    downsampleTo(out);
    writePPM(path.join(dir, `f_${String(f).padStart(4, '0')}.ppm`), out);
    if (f % 30 === 0) console.log(`frame ${f}/${FRAMES} ${((Date.now() - t0) / (f + 1)).toFixed(0)} ms/frame`);
  }
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
} else {
  console.log('usage: node render_screw.mjs --still <t> [out.ppm] | --frames <dir>');
}
